const fs = require('fs');
const path = require('path');

const RAW_DIR = path.resolve(__dirname, '../content/raw');
const STRUCTURED_DIR = path.resolve(__dirname, '../content/structured');

// === Глаголы ===
const VERBS = [
  { verb: 'создать', pattern: /созда(ть|й|ем|ете|ется|ются|л[аио]?|в|вши)/gi },
  { verb: 'редактировать', pattern: /редактирова(ть|т[аo]?|в|вши|ние)/gi },
  { verb: 'удалить', pattern: /удал(ить|яем|яете|яется|яются|ил[аио]?|ив|яв)/gi },
  { verb: 'заполнить', pattern: /заполн(ить|яем|яете|яется|ил[аио]?|ив|яв|ение)/gi },
  { verb: 'открыть', pattern: /откры(ть|т[аo]?|в|вши|тие)/gi },
  { verb: 'сохранить', pattern: /сохран(ить|яем|яете|яется|ил[аио]?|ив|ение)/gi },
  { verb: 'обработать', pattern: /обработа(ть|т[аo]?|в|вши|нн)/gi },
  { verb: 'запустить', pattern: /запуст(ить|каем|каете|ил[аио]?|ск)/gi },
  { verb: 'проверить', pattern: /провер(ить|яем|яете|яется|ил[аио]?|к[ауи]?)/gi },
  { verb: 'настроить', pattern: /настро(ить|яем|яете|яется|ил[аио]?|йк[ауи]?)/gi },
  { verb: 'выбрать', pattern: /выбра(ть|т[аo]?|в|вши|нн)/gi },
  { verb: 'указать', pattern: /указа(ть|т[аo]?|в|вши|нн)/gi },
  { verb: 'сформировать', pattern: /сформирова(ть|т[аo]?|в|вши|ние)|формирова(ть|т[аo]?|в|вши|ние)/gi },
  { verb: 'напечатать', pattern: /печата(ть|т[аo]?|в|вши)/gi },
  { verb: 'активировать', pattern: /актив(ировать|н[ауы]?|ость)/gi },
  { verb: 'импортировать', pattern: /импорт(ировать|н[ауы]?)/gi },
  { verb: 'экспортировать', pattern: /экспорт(ировать|н[ауы]?)/gi },
  { verb: 'переместить', pattern: /переме(стить|щаем|щаете|стил[аио]?|щение)/gi },
  { verb: 'списать', pattern: /списа(ть|т[аo]?|в|вши|ние|нн)/gi },
  { verb: 'провести', pattern: /провес(ти|т[аo]?|в|вши|ден)/gi },
  { verb: 'отменить', pattern: /отмен(ить|яем|яете|ил[аио]?|ен)/gi },
  { verb: 'закрыть', pattern: /закры(ть|т[аo]?|в|вши|тие)/gi },
  { verb: 'искать', pattern: /иска(ть|т[аo]?|в|вши)/gi },
  { verb: 'фильтровать', pattern: /фильтр(овать|уем|уете|аци)/gi },
  { verb: 'клонировать', pattern: /клон(ировать|ируем|ируете)/gi },
  { verb: 'группировать', pattern: /групп(ировать|ируем|ируете)/gi },
  { verb: 'назначить', pattern: /назнач(ить|аем|аете|ил[аио]?|ение)/gi },
  { verb: 'отгрузить', pattern: /отгруз(ить|или|ив|к[ауи]?)/gi },
  { verb: 'принять', pattern: /прин(ять|имаем|имаете|ял[аио]?|ятие)/gi },
  { verb: 'распределить', pattern: /распредел(ить|яем|яете|ил[аио]?|ение)/gi },
  { verb: 'пересчитать', pattern: /пересчит(ать|аем|аете|ал[аио]?|ыва)/gi },
  { verb: 'просмотреть', pattern: /просмотр(еть|им|ите|ел[аио]?)/gi },
  { verb: 'добавить', pattern: /добав(ить|ляем|ляете|ил[аио]?|ление)/gi },
  { verb: 'изменить', pattern: /измен(ить|яем|яете|ил[аио]?|ение)/gi },
  { verb: 'найти', pattern: /на(йти|йт[иы]|шед)/gi },
  { verb: 'получить', pattern: /получ(ить|аем|аете|ил[аио]?|ение)/gi },
];

function extractVerbs(text) {
  const found = {};
  for (const { verb, pattern } of VERBS) {
    const matches = text.match(pattern);
    if (matches) found[verb] = matches.length;
  }
  return found;
}

// === Collect all MD files with folder ===
function collectMDFiles(dir, baseDir) {
  const results = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) results.push(...collectMDFiles(full, baseDir || dir));
    else if (e.name.endsWith('.md')) {
      const content = fs.readFileSync(full, 'utf8');
      const relPath = path.relative(baseDir || dir, full);
      const folder = path.dirname(relPath);
      const lines = content.split('\n');
      const h2s = lines.filter(l => l.startsWith('## ')).map(l => l.replace('## ', '').trim());
      const listItems = lines.filter(l => l.match(/^\d+\.\s/) || l.match(/^[-•*]\s/)).map(l => l.replace(/^\d+\.\s|^[-•*]\s/, '').trim());
      const verbs = extractVerbs(content);
      const wordCount = content.split(/\s+/).length;
      results.push({ file: relPath, folder: folder === '.' ? '' : folder, title: lines[0]?.replace(/^#\s*/, '').trim() || '', h2s, listItems, verbs, wordCount, content });
    }
  }
  return results;
}

console.log('========================================');
console.log('  ИССЛЕДОВАНИЕ КОНТЕНТА');
console.log('========================================\n');

const mdFiles = collectMDFiles(RAW_DIR);
console.log(`Всего MD-файлов: ${mdFiles.length}\n`);

// --- Группировка по папкам ---
const byFolder = {};
for (const f of mdFiles) {
  const key = f.folder.split('/')[0] || '(корень)';
  byFolder[key] = (byFolder[key] || 0) + 1;
}
console.log('--- Папки / словари ---');
for (const [folder, count] of Object.entries(byFolder).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${folder}: ${count} MD`);
}

// --- Глаголы общие ---
console.log('\n--- Глаголы (по всем MD, топ-25) ---');
const allVerbs = {};
for (const f of mdFiles) {
  for (const [v, count] of Object.entries(f.verbs)) allVerbs[v] = (allVerbs[v] || 0) + count;
}
const sortedVerbs = Object.entries(allVerbs).sort((a, b) => b[1] - a[1]);
for (const [v, count] of sortedVerbs) {
  console.log(`  ${v}: ${count}`);
}

// --- Глаголы по категориям ---
console.log('\n--- Глаголы по категориям (топ-7 глаголов в каждой) ---');
for (const [folder, count] of Object.entries(byFolder).sort((a, b) => b[1] - a[1])) {
  const files = mdFiles.filter(f => f.folder.startsWith(folder));
  const verbs = {};
  for (const f of files) {
    for (const [v, c] of Object.entries(f.verbs)) verbs[v] = (verbs[v] || 0) + c;
  }
  const top = Object.entries(verbs).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([v, c]) => `${v}(${c})`);
  console.log(`  ${folder}: ${top.join(', ')}`);
}

// --- Заголовки H2 ---
console.log('\n--- Заголовки H2 (топ-30) ---');
const allH2 = {};
for (const f of mdFiles) {
  for (const h2 of f.h2s) allH2[h2] = (allH2[h2] || 0) + 1;
}
for (const [h2, count] of Object.entries(allH2).sort((a, b) => b[1] - a[1]).slice(0, 30)) {
  console.log(`  [${count}] ${h2}`);
}

// --- Первые слова из списков ---
console.log('\n--- Первые слова из списков (топ-20) ---');
const firstWords = {};
for (const f of mdFiles) {
  for (const item of f.listItems) {
    const first = item.split(/[\s,]+/)[0]?.replace(/[^а-яa-zё]/gi, '').toLowerCase();
    if (first && first.length > 2) firstWords[first] = (firstWords[first] || 0) + 1;
  }
}
for (const [word, count] of Object.entries(firstWords).sort((a, b) => b[1] - a[1]).slice(0, 20)) {
  console.log(`  ${word}: ${count}`);
}

// --- MD с наибольшим кол-вом глаголов ---
console.log('\n--- Топ-20 MD по количеству глаголов (кандидаты на декомпозицию) ---');
const byVerbCount = [...mdFiles].sort((a, b) => Object.values(b.verbs).reduce((s, v) => s + v, 0) - Object.values(a.verbs).reduce((s, v) => s + v, 0));
for (const f of byVerbCount.slice(0, 20)) {
  const total = Object.values(f.verbs).reduce((s, v) => s + v, 0);
  const topVerbs = Object.entries(f.verbs).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([v, c]) => `${v}(${c})`);
  console.log(`  [${total}] ${f.file} — ${topVerbs.join(', ')}`);
}

// --- Анализ structured JSON ---
console.log('\n=== АНАЛИЗ STRUCTURED JSON ===\n');
const jsonFiles = fs.readdirSync(STRUCTURED_DIR).filter(f => f.endsWith('.json') && f !== 'instructions.json');
for (const f of jsonFiles) {
  const raw = JSON.parse(fs.readFileSync(path.join(STRUCTURED_DIR, f), 'utf8'));
  const items = Array.isArray(raw) ? raw : [raw];
  const isNew = !Array.isArray(raw) && raw.meta;
  for (const item of items) {
    const cards = item.cards || [];
    const totalBlocks = cards.reduce((s, c) => s + (c.blocks || c.zones?.blocks || []).length, 0);
    console.log(`\n  ${item.title || item.meta?.title} (${f})`);
    console.log(`    Формат: ${item.meta ? 'новый' : 'старый'} | Карточек: ${cards.length} | Блоков: ${totalBlocks}`);
    if (item.meta) {
      console.log(`    completionChecklist: ${(item.meta.completionChecklist || []).length} шт`);
      console.log(`    commonMistakes: ${(item.meta.commonMistakes || []).length} шт`);
    }
    if (item.search) {
      console.log(`    tags: ${(item.search.tags || item.tags || []).length}`);
      console.log(`    keywords: ${(item.search.keywords || []).length}`);
      console.log(`    semantic: ${(item.search.semantic || []).length}`);
    }
    if (item.canonicalId) {
      console.log(`    canonicalId: ${item.canonicalId}`);
      console.log(`    goalId: ${item.goalId || '-'} | subgoalId: ${item.subgoalId || '-'}`);
      console.log(`    entityIds (${(item.entityIds || []).length}): ${(item.entityIds || []).join(', ') || '-'}`);
      console.log(`    problemIds (${(item.problemIds || []).length}): ${(item.problemIds || []).join(', ') || '-'}`);
      console.log(`    entryTriggers: ${(item.entryTriggers || []).length} шт`);
      console.log(`    blockingConditions: ${(item.blockingConditions || []).length} шт`);
      console.log(`    searchableTerms: ${(item.searchableTerms || []).length} шт`);
      console.log(`    aiQuestions: ${(item.aiQuestions || []).length} шт`);
    }
  }
}

// --- Сущности (entityIds) ---
console.log('\n=== СУЩНОСТИ (entityIds) ===');
const allEntities = {};
for (const f of jsonFiles) {
  const raw = JSON.parse(fs.readFileSync(path.join(STRUCTURED_DIR, f), 'utf8'));
  if (raw.entityIds) {
    for (const e of raw.entityIds) allEntities[e] = (allEntities[e] || 0) + 1;
  }
}
for (const [e, count] of Object.entries(allEntities).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${e}: ${count}`);
}

// --- Проблемы (problemIds) ---
console.log('\n=== ПРОБЛЕМЫ (problemIds) ===');
const allProblems = {};
for (const f of jsonFiles) {
  const raw = JSON.parse(fs.readFileSync(path.join(STRUCTURED_DIR, f), 'utf8'));
  if (raw.problemIds) {
    for (const p of raw.problemIds) allProblems[p] = (allProblems[p] || 0) + 1;
  }
}
for (const [p, count] of Object.entries(allProblems).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${p}: ${count}`);
}

// --- Распределение по категориям ---
console.log('\n=== КАТЕГОРИИ ===');
const catMap = {
  'словарь-товары': 'Словари', 'словарь-товарные-группы': 'Словари',
  'словарь-комплекты': 'Словари', 'словарь-единицы-измерения': 'Словари',
  'словарь-корреспонденты': 'Словари', 'словарь-подразделения': 'Словари',
  'словарь-предприятия': 'Словари', 'словарь-юридические-лица': 'Словари',
  'словарь-взаимозаменяемые-товары': 'Словари',
  'заявки': 'Заявки', 'документы': 'Документы',
  'отчеты': 'Отчеты', '': 'Прочее'
};
const catFiles = {};
for (const f of mdFiles) {
  const cat = catMap[f.folder] || 'Прочее';
  catFiles[cat] = catFiles[cat] || { files: 0, verbs: {}, words: 0 };
  catFiles[cat].files++;
  catFiles[cat].words += f.wordCount;
  for (const [v, c] of Object.entries(f.verbs)) catFiles[cat].verbs[v] = (catFiles[cat].verbs[v] || 0) + c;
}
for (const [cat, data] of Object.entries(catFiles).sort((a, b) => b[1].files - a[1].files)) {
  const topV = Object.entries(data.verbs).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([v, c]) => `${v}(${c})`);
  console.log(`  ${cat}: ${data.files} MD, ${(data.words / 1000).toFixed(0)}k слов`);
  console.log(`    глаголы: ${topV.join(', ')}`);
}

console.log('\n========================================');
console.log('  ВЫВОДЫ ПО ДЕКОМПОЗИЦИИ');
console.log('========================================\n');
console.log('Критерии разделения инструкции на несколько процессов:');
console.log('  1. Если в MD > 5 разных глаголов — кандидат на split');
console.log('  2. Если H2-секции описывают РАЗНЫЕ действия (не этапы одного)');
console.log('  3. Если entityIds содержат >3 сущностей разных типов');
console.log('  4. Если есть несколько entryTriggers разной природы');
console.log('  5. Если completionChecklist покрывает >5 независимых целей');
console.log('');
console.log('Рекомендация: группировать процессы по canonicalId:');
console.log('  storehouse.{module}.{action}');
console.log('  где module = requests|inventory|documents|dictionaries|reports');
console.log('  где action = create|edit|delete|process|report|import|export');
console.log('');
console.log('Одна инструкция = один процесс, если:');
console.log('  - все H2 — этапы одного сквозного действия');
console.log('  - глаголы — вариации одного действия (создать/заполнить/сохранить)');
console.log('  - entityIds — сущности в рамках одной бизнес-операции');
console.log('========================================');
