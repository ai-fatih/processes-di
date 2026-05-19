const fs = require('fs');
const path = require('path');

const STRUCTURED_DIR = path.resolve(__dirname, '../content/structured');
const PROCESSES_DIR = path.resolve(__dirname, '../content/processes-json');
const TITLES_DIR = path.resolve(__dirname, '../content/processes-list-titles');

fs.mkdirSync(PROCESSES_DIR, { recursive: true });
fs.mkdirSync(TITLES_DIR, { recursive: true });

function slugify(text) {
  return text.toLowerCase()
    .replace(/[^а-яa-z0-9ё\s]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function convertOldToNew(item, sourceFile) {
  const slug = slugify(item.title || 'untitled');
  const fileName = path.basename(sourceFile, '.json').replace(/^instructions?-/, '');

  return {
    meta: {
      title: item.title || '',
      description: item.description || '',
      level: item.level || 'basic',
      software: {
        productId: 'storehouse',
        versionIds: [],
        categoryIds: [fileName]
      },
      completionChecklist: [],
      status: 'draft',
      featured: false,
      archived: false,
      estimatedDuration: 0,
      category: fileName
    },
    search: {
      tags: item.tags || [],
      keywords: [item.title || '']
    },
    canonicalId: `storehouse.${fileName}.${slug}`,
    programId: 'storehouse',
    entityIds: [],
    problemIds: [],
    entryTriggers: [],
    blockingConditions: [],
    searchableTerms: [],
    aiQuestions: [],
    priority: 'P3',
    relatedProcessIds: [],
    cards: (item.cards || []).map((card, i) => ({
      order: i + 1,
      title: card.title,
      description: card.description,
      icon: card.icon || 'FileText',
      color: card.color || 'blue',
      required: true,
      completionRequired: i === item.cards.length - 1,
      zones: {
        blocks: (card.blocks || []).map(block => {
          if (block.type === 'checklist') return { type: 'checklist', items: block.items || [] };
          if (block.type === 'warning') return { type: 'warning', title: block.title, description: block.description, severity: 'warning' };
          if (block.type === 'text') return { type: 'text', title: block.title, description: block.description };
          return { type: 'text', title: block.title, description: block.description || '' };
        })
      }
    }))
  };
}

const files = fs.readdirSync(STRUCTURED_DIR).filter(f => f.endsWith('.json'));
const titles = [];

for (const file of files) {
  const raw = JSON.parse(fs.readFileSync(path.join(STRUCTURED_DIR, file), 'utf8'));
  const items = Array.isArray(raw) ? raw : [raw];
  const isNewFormat = raw.meta !== undefined;

  for (const item of items) {
    const converted = isNewFormat ? item : convertOldToNew(item, file);
    const slug = slugify(converted.meta.title || 'untitled');
    const outName = slug + '.json';
    fs.writeFileSync(path.join(PROCESSES_DIR, outName), JSON.stringify(converted, null, 2));
    titles.push({
      id: converted.canonicalId || slug,
      title: converted.meta.title,
      slug,
      file: outName,
      level: converted.meta.level,
      category: converted.meta.category || '',
      tags: (converted.search?.tags || []).slice(0, 5),
      cardsCount: converted.cards?.length || 0,
      sourceFile: file
    });
    console.log(`✓ ${converted.meta.title} → ${outName}`);
  }
}

fs.writeFileSync(path.join(TITLES_DIR, 'processes.json'), JSON.stringify(titles, null, 2));
console.log(`\nСохранено: ${titles.length} процессов в ${PROCESSES_DIR}`);
console.log(`Список заголовков: ${TITLES_DIR}/processes.json`);
