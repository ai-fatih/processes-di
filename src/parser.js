const fs = require('fs');
const path = require('path');
const TurndownService = require('turndown');

const td = new TurndownService();

const LEVELS = {
  'базовый': 'basic',
  'начальный': 'basic',
  'простой': 'basic',
  'основы': 'basic',
  'введение': 'basic',
  'средний': 'intermediate',
  'продвинутый': 'advanced',
  'эксперт': 'expert'
};

const ICONS = [
  'List', 'FileText', 'ClipboardList', 'Image', 'AlertTriangle',
  'HelpCircle', 'Settings', 'Lightbulb', 'BarChart', 'Target',
  'CheckCircle', 'Star', 'BookOpen', 'Clock', 'Users',
  'Package', 'Database', 'Printer', 'DollarSign', 'CreditCard', 'ShoppingCart'
];

const COLORS = [
  'slate', 'gray', 'zinc', 'blue', 'indigo', 'violet', 'purple',
  'fuchsia', 'pink', 'rose', 'red', 'orange', 'amber', 'yellow',
  'lime', 'green', 'emerald', 'teal', 'cyan', 'sky'
];

function parseMdToStructure(mdPath) {
  const content = fs.readFileSync(mdPath, 'utf8');
  const lines = content.split('\n');

  const structure = {
    title: '',
    description: '',
    sections: [],
    tags: [],
    level: 'basic'
  };

  let currentSection = null;
  let currentBlock = null;
  let inList = false;
  let listItems = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (i === 0 && line.startsWith('# ')) {
      structure.title = line.replace('# ', '').trim();
      continue;
    }

    if (!structure.description && line.length > 20 && !line.startsWith('#')) {
      structure.description = line.slice(0, 200);
    }

    if (line.startsWith('## ')) {
      if (currentSection) {
        if (listItems.length > 0 && currentBlock) {
          currentBlock.items = listItems.map(t => ({ text: t, checked: false }));
          currentSection.blocks.push(currentBlock);
        }
        structure.sections.push(currentSection);
      }

      currentSection = {
        title: line.replace('## ', '').trim(),
        description: '',
        icon: ICONS[structure.sections.length % ICONS.length],
        color: COLORS[structure.sections.length % COLORS.length],
        blocks: []
      };
      currentBlock = null;
      inList = false;
      listItems = [];
      continue;
    }

    if (line.match(/^\d+\.\s/) || line.match(/^[-•*]\s/)) {
      if (!currentBlock) {
        currentBlock = { type: 'text', title: 'Шаг', description: '' };
      }
      listItems.push(line.replace(/^\d+\.\s|^[-•*]\s/, '').trim());
      inList = true;
      continue;
    }

    if (line.toLowerCase().includes('важно') || line.toLowerCase().includes('внимание')) {
      if (currentBlock && listItems.length > 0) {
        currentBlock.items = listItems.map(t => ({ text: t, checked: false }));
        currentSection.blocks.push(currentBlock);
        listItems = [];
      }
      currentBlock = { type: 'warning', title: line.slice(0, 50), description: '' };
      inList = false;
      continue;
    }

    if (line.startsWith('[') && line.includes('](http')) {
      if (!currentBlock) currentBlock = { type: 'text', title: '', description: '' };
      const match = line.match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (match) {
        currentBlock.type = 'media';
        currentBlock.url = match[2];
        currentBlock.caption = match[1];
      }
      if (currentSection) currentSection.blocks.push(currentBlock);
      currentBlock = null;
      continue;
    }

    if (inList && !line) {
      if (currentBlock && listItems.length > 0) {
        currentBlock.items = listItems.map(t => ({ text: t, checked: false }));
        currentSection.blocks.push(currentBlock);
      }
      currentBlock = null;
      inList = false;
      listItems = [];
    }
  }

  if (currentBlock) {
    if (listItems.length > 0) {
      currentBlock.items = listItems.map(t => ({ text: t, checked: false }));
    }
    if (currentSection) currentSection.blocks.push(currentBlock);
  }

  if (currentSection) {
    structure.sections.push(currentSection);
  }

  const pathParts = mdPath.split(path.sep);
  if (pathParts[1]) {
    structure.tags = [pathParts[1].replace(/-/g, ' ')];
  }

  const levelMatch = content.toLowerCase().match(/уровень[:\s]*(базовый|средний|продвинутый|эксперт)/i);
  if (levelMatch) {
    structure.level = LEVELS[levelMatch[1].toLowerCase()] || 'basic';
  }

  return structure;
}

function convertToTemplate(structure) {
  const instructions = [];

  if (structure.sections.length === 0) {
    return [{
      title: structure.title || 'Инструкция',
      description: structure.description || '',
      tags: structure.tags || [],
      level: structure.level || 'basic',
      cards: [{
        title: 'Описание',
        description: structure.description || '',
        icon: 'List',
        color: 'blue',
        blocks: [{
          type: 'text',
          title: structure.title || '',
          description: structure.description || ''
        }]
      }]
    }];
  }

  const cards = structure.sections.map((section, idx) => ({
    title: section.title,
    description: section.description || '',
    icon: section.icon || ICONS[idx % ICONS.length],
    color: section.color || COLORS[idx % COLORS.length],
    blocks: section.blocks.length > 0 ? section.blocks : [{
      type: 'text',
      title: section.title,
      description: ''
    }]
  }));

  instructions.push({
    title: structure.title,
    description: structure.description,
    tags: structure.tags,
    level: structure.level,
    cards
  });

  return instructions;
}

function scanDocsFolder(basePath = 'content/raw') {
  const results = [];
  const entries = fs.readdirSync(basePath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(basePath, entry.name);

    if (entry.isDirectory()) {
      const subResults = scanDocsFolder(fullPath);
      results.push(...subResults);
    } else if (entry.name.endsWith('.md')) {
      results.push(fullPath);
    }
  }

  return results;
}

function processAllDocs() {
  console.log('=== Сканирование content/raw ===\n');
  const files = scanDocsFolder();
  console.log(`Найдено файлов: ${files.length}\n`);

  const allInstructions = [];

  for (const file of files) {
    try {
      const structure = parseMdToStructure(file);
      const instructions = convertToTemplate(structure);
      allInstructions.push(...instructions);
      console.log(`✓ ${file} → ${instructions.length} инструкций`);
    } catch (e) {
      console.log(`✗ ${file}: ${e.message}`);
    }
  }

  fs.writeFileSync('content/structured/instructions.json', JSON.stringify(allInstructions, null, 2));
  console.log(`\nСохранено: content/structured/instructions.json (${allInstructions.length} инструкций)`);

  return allInstructions;
}

if (require.main === module) {
  processAllDocs();
}

module.exports = { parseMdToStructure, convertToTemplate, scanDocsFolder, processAllDocs };