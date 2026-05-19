const fs = require('fs');
const path = require('path');

const RAW_DIR = path.resolve(__dirname, '../content/raw/заявки');
const OUT_DIR = path.resolve(__dirname, '../content/processes-json');
const TEMPLATE_PATH = path.resolve(__dirname, '../content/process-template-json/process-template-json.json');
const LIST_FILE = path.resolve(__dirname, '../content/processes-list-titles/processes.json');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(LIST_FILE), { recursive: true });

const template = JSON.parse(fs.readFileSync(TEMPLATE_PATH, 'utf8'));
const example = template.example[0];

function slugify(text) {
  return text.toLowerCase()
    .replace(/[^а-яa-z0-9ё\s]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function cleanMD(md) {
  return md
    .replace(/^# .+\n?/, '')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*{1,2}/g, '')
    .replace(/_/g, '')
    .replace(/\|/g, ',')
    .replace(/-{2,}/g, '')
    .trim();
}

function extractSections(content) {
  const lines = content.split('\n');
  const sections = [];
  let current = { title: '', description: '', listItems: [], warnings: [] };

  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (current.title) sections.push(current);
      current = { title: line.replace('## ', '').trim(), description: '', listItems: [], warnings: [] };
    } else if (line.trim() && !line.startsWith('#') && !line.startsWith('![') && !line.startsWith('[')) {
      const text = line.replace(/^[-•*]\s*/, '').replace(/^\d+\.\s*/, '').trim();
      if (line.match(/^\d+\.\s/) || line.match(/^[-•*]\s/)) {
        current.listItems.push(text);
      } else if (text.length > 20) {
        if (!current.description) current.description = text.slice(0, 200);
        else if (text.toLowerCase().includes('важно') || text.toLowerCase().includes('внимание')) {
          current.warnings.push(text.slice(0, 100));
        }
      }
    }
  }
  if (current.title) sections.push(current);
  return sections;
}

const ACTION_PATTERN = /воспользуйтесь пункт|выберите пункт|контекстн(ое|ого) меню|главн(ое|ого) меню/i;

function parseSubfileIntoCard(subfile, stages) {
  const lines = subfile.content.split('\n');
  const nameTitle = subfile.name.replace(/[-_]/g, ' ');
  const title = nameTitle.charAt(0).toUpperCase() + nameTitle.slice(1);
  const blocks = [];

  let currentText = null;
  let stepItems = [];
  let checkItems = [];
  let foundFirstHeading = false;

  function flushSteps() {
    if (stepItems.length > 0) {
      blocks.push({ type: 'steps', steps: stepItems, intent: 'howto' });
      stepItems = [];
    }
  }
  function flushChecks() {
    if (checkItems.length > 0) {
      blocks.push({ type: 'checklist', items: checkItems.map(text => ({ text, checked: false })), intent: 'info' });
      checkItems = [];
    }
  }
  function flushAll() { flushSteps(); flushChecks(); }

  function pushTextBlock() {
    if (currentText) {
      if (currentText.title || currentText.description) blocks.push(currentText);
      currentText = null;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) { flushAll(); continue; }

    if (i === 0 && line.startsWith('# ')) { foundFirstHeading = true; continue; }

    if ((line.startsWith('## ') || (line.startsWith('# ') && foundFirstHeading))) {
      flushAll(); pushTextBlock();
      currentText = { type: 'text', title: line.replace(/^#{1,2}\s+/, '').trim(), description: '', intent: 'info' };
      continue;
    }

    if (/важно|внимание|не рекомендуется/i.test(line) && line.length > 8) {
      flushAll(); pushTextBlock();
      blocks.push({ type: 'warning', title: 'Важно', description: cleanMD(line).slice(0, 200), severity: 'warning', intent: 'blocking' });
      continue;
    }

    if (line.match(/^\d+[.)]\s/)) {
      flushChecks();
      const text = cleanMD(line.replace(/^\d+[.)]\s*/, '')).slice(0, 200);
      if (text) stepItems.push({ id: 'step-' + stepItems.length, title: text, description: '' });
      continue;
    }

      if (line.match(/^[-•*]\s/)) {
        flushSteps();
        const text = cleanMD(line.replace(/^[-•*]\s*/, '')).slice(0, 200);
        if (text) checkItems.push(text);
        continue;
      }

    if (line.length > 15 && !line.startsWith('![') && !line.startsWith('[') && !line.startsWith('<')) {
      const cleaned = cleanMD(line).slice(0, 200);
      if (!cleaned) continue;

      if (ACTION_PATTERN.test(cleaned) && cleaned.length < 120) {
        flushAll(); pushTextBlock();
        blocks.push({ type: 'storehouse_action', action: cleaned, details: '', intent: 'howto' });
        continue;
      }

      if (currentText) {
        if (!currentText.description) currentText.description = cleaned;
      } else {
        currentText = { type: 'text', description: cleaned, intent: 'info' };
      }
    }
  }

  flushAll(); pushTextBlock();

  if (blocks.length === 0) {
    blocks.push({ type: 'text', title, description: cleanMD(lines.slice(1, 4).join(' ')) || `${nameTitle}.`, intent: 'info' });
  }

  const firstText = blocks.find(b => b.type === 'text');
  return {
    title,
    description: firstText?.description || blocks[0]?.description || '',
    blocks,
    stage: inferCardStage(title, stages)
  };
}

function extractChecklist(content) {
  const items = [];
  const lines = content.split('\n');
  for (const line of lines) {
    const match = line.match(/^\d+\.\s+(.+)/);
    if (match) items.push(match[1].trim());
  }
  return items.slice(0, 10);
}

const ICONS = ['FileText', 'ClipboardList', 'Play', 'CheckCircle', 'Settings', 'SearchCheck', 'GitBranch', 'List', 'AlertTriangle', 'ScrollText', 'FileSpreadsheet', 'Package', 'HelpCircle', 'PlusCircle', 'Trash2'];
const COLORS = ['blue', 'indigo', 'green', 'violet', 'amber', 'emerald', 'cyan', 'orange', 'purple', 'pink'];

// Stage metadata for flow diagrams
const stageMeta = {
  overview: { title: 'Обзор', icon: 'Info', color: '#58a6ff' },
  list: { title: 'Список', icon: 'List', color: '#79c0ff' },
  create: { title: 'Создание', icon: 'PlusCircle', color: '#3fb950' },
  fill: { title: 'Заполнение', icon: 'FileText', color: '#a371f7' },
  edit: { title: 'Редактирование', icon: 'Edit', color: '#d29922' },
  delete: { title: 'Удаление', icon: 'Trash2', color: '#f85149' },
  clone: { title: 'Клонирование', icon: 'Copy', color: '#bc8cff' },
  import: { title: 'Импорт', icon: 'Download', color: '#58a6ff' },
  activate: { title: 'Активация', icon: 'ToggleRight', color: '#a371f7' },
  process: { title: 'Обработка', icon: 'Play', color: '#f0883e' },
  error: { title: 'Ошибка', icon: 'AlertTriangle', color: '#f85149' },
  close: { title: 'Закрытие', icon: 'CheckCircle', color: '#3fb950' },
  report: { title: 'Отчёт', icon: 'BarChart3', color: '#7ee787' },
  plan: { title: 'Планирование', icon: 'Calendar', color: '#56d4dd' },
  child: { title: 'Дочерняя', icon: 'GitBranch', color: '#f778ba' },
  tree: { title: 'Дерево', icon: 'GitMerge', color: '#79c0ff' },
  return: { title: 'Возврат', icon: 'Undo2', color: '#f0883e' }
};

// Verb mapping for auto-generated entry point queries
const verbByStage = {
  overview: 'просмотреть общие сведения',
  list: 'открыть список заявок',
  create: 'создать заявку',
  fill: 'заполнить заявку',
  edit: 'редактировать заявку',
  delete: 'удалить заявку',
  clone: 'клонировать заявку',
  import: 'импортировать заявку',
  activate: 'активировать заявку',
  process: 'обработать заявку',
  error: 'исправить ошибку',
  close: 'закрыть',
  report: 'сформировать отчёт',
  plan: 'спланировать',
  child: 'создать дочернюю заявку',
  tree: 'построить дерево заявок',
  return: 'оформить возврат'
};

const intentTemplates = {
  info:     (st) => `что такое ${st.title.toLowerCase()}`,
  howto:    (st) => `как ${verbByStage[st.id] || st.title.toLowerCase()}`,
  blocking: (st) => `почему не могу ${verbByStage[st.id] || st.title.toLowerCase()}`,
  error:    (st) => `${st.title.toLowerCase()}: ошибка`
};

// Infer stage for a card based on its title and available stages
function inferCardStage(cardTitle, stages) {
  const title = cardTitle.toLowerCase();
  // Direct match by stage title
  for (const stage of stages) {
    const st = stage.title.toLowerCase();
    if (title.includes(st) && st.length > 3) return stage.id;
  }
  // Keyword matching
  const kw = {
    'ошибк': 'error', 'проблем': 'error', 'егис': 'error',
    'созда': 'create', 'заполн': 'fill',
    'актив': 'activate', 'обработ': 'process',
    'удалени': 'delete', 'редактирова': 'edit',
    'спис': 'process', 'закрыт': 'close',
    'наклад': 'process', 'достаточн': 'blocking',
    'эконом': 'process', 'комплект': 'process',
    'взаимозамен': 'process', 'приход': 'fill',
    'копирова': 'clone', 'истор': 'report',
    'калорий': 'report', 'план': 'plan',
    'возврат': 'return', 'дерев': 'tree',
    'дочер': 'child', 'импорт': 'import'
  };
  for (const [word, stageId] of Object.entries(kw)) {
    if (title.includes(word)) {
      if (stages.some(s => s.id === stageId)) return stageId;
    }
  }
  return null;
}

// Infer intent for a block based on its type and context
function inferBlockIntent(block, sectionTitle) {
  const title = (sectionTitle + ' ' + (block.title || '') + ' ' + (block.description || '')).toLowerCase();

  // Type-based inference
  if (block.type === 'warning' || block.type === 'verification') return 'blocking';
  if (block.type === 'problem_card' || block.type === 'faq') return 'error';
  if (block.type === 'steps' || block.type === 'storehouse_action') return 'howto';
  if (block.type === 'note' || block.type === 'info' || block.type === 'success') return 'info';

  // Title/description keyword inference
  if (/ошибк|проблем|не списывается/i.test(title)) return 'error';
  if (/как|созда|заполн|активирова|обработ/i.test(title)) return 'howto';
  if (/что такое|назначени/i.test(title)) return 'info';
  if (/недостаточн|не может|заблокиров/i.test(title)) return 'blocking';

  return 'info';
}

// Flow definitions for each process action
// entryOverrides — кастомные фразы, заменяющие авто-генерацию
// problemIds — известные проблемы для этого процесса
const flowByAction = {
  overview: {
    stages: ['overview'],
    transitions: [],
    entryOverrides: [
      { intent: 'info', stage: 'overview', query: 'что такое заявки' }
    ]
  },
  list: {
    stages: ['list', 'overview'],
    transitions: [{ from: 'list', to: 'overview', on: 'выбор заявки' }],
    entryOverrides: [
      { intent: 'info', stage: 'list', query: 'где список заявок' }
    ]
  },
  edit: {
    stages: ['edit'],
    transitions: []
  },
  delete: {
    stages: ['delete'],
    transitions: []
  },
  clone: {
    stages: ['create', 'clone'],
    transitions: [{ from: 'create', to: 'clone', on: 'исходная заявка выбрана' }]
  },
  process: {
    stages: ['activate', 'process', 'close'],
    transitions: [
      { from: 'activate', to: 'process', on: 'заявка активна' },
      { from: 'process', to: 'close', on: 'списание успешно' },
      { from: 'process', to: 'error', on: 'ошибка списания' }
    ],
    entryOverrides: [
      { intent: 'error', stage: 'process', query: 'почему не списывается товар' }
    ],
    problemIds: ['problem-negative-stock', 'problem-invoice-error', 'problem-egais-error']
  },
  import: {
    stages: ['import', 'process'],
    transitions: [{ from: 'import', to: 'process', on: 'модификаторы обработаны' }],
    entryOverrides: [
      { intent: 'blocking', stage: 'import', query: 'почему не импортируются модификаторы' },
      { intent: 'error', stage: 'process', query: 'ошибка сумм и ставок налогов импортированной заявки' },
      { intent: 'error', stage: 'import', query: 'ошибка импорта услуги или комплекта' }
    ],
    problemIds: ['problem-import-error', 'problem-modifier-error', 'problem-tax-error']
  },
  create: {
    stages: ['create', 'fill'],
    transitions: [{ from: 'create', to: 'fill', on: 'черновик сохранён' }],
    entryOverrides: [
      { intent: 'blocking', stage: 'create', query: 'почему не могу создать заявку через меню Заявки' },
      { intent: 'error', stage: 'fill', query: 'ошибка заполнения сумм или налогов в заявке' }
    ],
    problemIds: ['problem-create-error', 'problem-fill-error']
  },
  child: {
    stages: ['create', 'child', 'process'],
    transitions: [
      { from: 'create', to: 'child', on: 'родительская заявка выбрана' },
      { from: 'child', to: 'process', on: 'дочерняя создана' }
    ]
  },
  tree: {
    stages: ['create', 'tree', 'activate', 'process'],
    transitions: [
      { from: 'create', to: 'tree', on: 'корневая заявка создана' },
      { from: 'tree', to: 'activate', on: 'дерево построено' },
      { from: 'activate', to: 'process', on: 'все активны' }
    ]
  },
  plan: {
    stages: ['plan', 'process'],
    transitions: [{ from: 'plan', to: 'process', on: 'план рассчитан' }]
  },
  internal: {
    stages: ['create', 'fill', 'process', 'close'],
    transitions: [
      { from: 'create', to: 'fill', on: 'черновик сохранён' },
      { from: 'fill', to: 'process', on: 'внутренняя заявка готова' },
      { from: 'process', to: 'close', on: 'перемещение завершено' }
    ],
    entryOverrides: [
      { intent: 'info', stage: 'create', query: 'что такое внутренняя заявка' }
    ]
  },
  return: {
    stages: ['create', 'return', 'close'],
    transitions: [
      { from: 'create', to: 'return', on: 'возврат оформлен' },
      { from: 'return', to: 'close', on: 'возврат проведён' }
    ]
  },
  'calculate-needs': {
    stages: ['plan', 'report'],
    transitions: [{ from: 'plan', to: 'report', on: 'расчёт выполнен' }]
  },
  'production-semi': {
    stages: ['create', 'process', 'close'],
    transitions: [
      { from: 'create', to: 'process', on: 'заявка создана' },
      { from: 'process', to: 'close', on: 'полуфабрикат списан' }
    ]
  },
  'plan-request': {
    stages: ['plan', 'create', 'process'],
    transitions: [
      { from: 'plan', to: 'create', on: 'план сформирован' },
      { from: 'create', to: 'process', on: 'заявка создана' }
    ]
  },
  history: {
    stages: ['report'],
    transitions: [],
    entryOverrides: [
      { intent: 'info', stage: 'report', query: 'как посмотреть историю заявки' }
    ]
  },
  'calorie-report': {
    stages: ['report'],
    transitions: []
  }
};

function buildProcess(mdContent, title, description, tags, level, canonicalModule, canonicalAction, entityIds, problemIds, flowDef, subMds, goal) {
  let sections = extractSections(mdContent);
  const slug = slugify(title);

  // Build stages with metadata
  let stageIds = flowDef.stages || [];
  const stages = stageIds.map(id => ({
    id,
    title: stageMeta[id]?.title || id,
    icon: stageMeta[id]?.icon || 'Circle',
    color: stageMeta[id]?.color || '#8b949e'
  }));

  // Auto-add error stage if referenced in transitions or overrides
  const refsError = (flowDef.transitions || []).some(t => t.to === 'error')
    || (flowDef.entryOverrides || []).some(e => e.stage === 'error' && e.intent === 'error');
  if (refsError && !stageIds.includes('error')) {
    stages.push({ id: 'error', title: 'Ошибка', icon: 'AlertTriangle', color: '#f85149', virtual: true });
  }

  // Auto-generate 4 entry points per stage
  const allIntents = ['info', 'howto', 'blocking', 'error'];
  const entryPoints = [];
  for (const st of stages) {
    for (const intent of allIntents) {
      // error stage has no error intent (infinite loop), no blocking
      if (st.id === 'error' && (intent === 'error' || intent === 'blocking')) continue;
      entryPoints.push({
        intent,
        query: intentTemplates[intent](st),
        stage: st.id
      });
    }
  }

  // Apply overrides (replace by intent + stage match)
  const overrides = flowDef.entryOverrides || [];
  for (const ov of overrides) {
    let intent = ov.intent;
    // Map navigation → info
    if (intent === 'navigation') intent = 'info';
    const idx = entryPoints.findIndex(ep => ep.intent === intent && ep.stage === ov.stage);
    if (idx >= 0) {
      entryPoints[idx] = { ...entryPoints[idx], ...ov, intent };
    } else {
      entryPoints.push({ ...ov, intent });
    }
  }

  const process = {
    meta: {
      title,
      description,
      level: level || 'basic',
      software: { productId: 'storehouse', versionIds: [], categoryIds: ['requests'] },
      completionChecklist: goal ? [goal] : extractChecklist(mdContent),
      status: 'draft'
    },
    search: {
      tags: tags || [],
      keywords: [title],
      semantic: []
    },
    canonicalId: `storehouse.${canonicalModule || 'requests'}.${canonicalAction || slug}`,
    programId: 'storehouse',
    goalId: 'goal-requests',
    subgoalId: `subgoal-${canonicalAction || slug}`,
    entityIds: entityIds || ['request'],
    problemIds: problemIds || [],
    entryTriggers: entryPoints.filter(ep => ep.intent === 'howto').map(ep => ep.query),
    blockingConditions: entryPoints.filter(ep => ep.intent === 'blocking').map(ep => ep.query),
    searchableTerms: entryPoints.map(ep => ep.query),
    aiQuestions: [
      ...entryPoints.filter(ep => ep.intent === 'error').map(ep => ep.query),
      ...entryPoints.filter(ep => ep.intent === 'howto').slice(0, 2).map(ep => ep.query)
    ],
    priority: 'P2',
    relatedProcessIds: [],
    flow: {
      stages,
      transitions: flowDef.transitions || [],
      entryPoints
    },
    cards: (subMds && subMds.length > 0)
      ? subMds.map((sm, i) => {
          const card = parseSubfileIntoCard(sm, stages);
          const enhancedBlocks = card.blocks.map(b => {
            if (b.type === 'checklist' && b.intent === 'howto') return { ...b, intents: ['howto', 'blocking'] };
            return b;
          });
          return {
            order: i + 1,
            title: card.title,
            description: card.description.slice(0, 200),
            stage: card.stage || (stages.length > 0 ? stages[Math.min(i, stages.length - 1)].id : null),
            icon: ICONS[i % ICONS.length],
            color: COLORS[i % COLORS.length],
            required: true,
            completionRequired: i === subMds.length - 1,
            zones: { blocks: enhancedBlocks }
          };
        })
      : sections.length > 0 ? sections.map((sec, i) => {
      const blocks = [
        { type: 'text', title: sec.title, description: sec.description || description },
        ...(sec.listItems.length > 0 ? [{ type: 'checklist', items: sec.listItems.map(t => ({ text: t, checked: false })) }] : []),
        ...(sec.warnings.length > 0 ? sec.warnings.map(w => ({ type: 'warning', title: 'Важно', description: w, severity: 'warning' })) : [])
      ].map(b => ({ ...b, intent: inferBlockIntent(b, sec.title) }));
      const enhancedBlocks = blocks.map(b => {
        if (b.type === 'checklist' && b.intent === 'howto') return { ...b, intents: ['howto', 'blocking'] };
        return b;
      });
      return {
        order: i + 1,
        title: sec.title,
        description: sec.description.slice(0, 200),
        stage: inferCardStage(sec.title, stages) || (stages.length > 0 ? stages[Math.min(i, stages.length - 1)].id : null),
        icon: ICONS[i % ICONS.length],
        color: COLORS[i % COLORS.length],
        required: true,
        completionRequired: i === sections.length - 1,
        zones: { blocks: enhancedBlocks }
      };
    }) : [{
      order: 1,
      title: 'Общая информация',
      description: description,
      stage: stages.length > 0 ? stages[0].id : null,
      icon: 'FileText',
      color: 'blue',
      required: true,
      completionRequired: true,
      zones: { blocks: [{ type: 'text', title, description, intent: 'info' }] }
    }]
  };

  return process;
}

function parseMD(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

// === MAIN ===

const groups = [];
const mainFiles = fs.readdirSync(RAW_DIR, { withFileTypes: true });

for (const entry of mainFiles) {
  const name = entry.name.replace(/\.md$/, '');
  const fullPath = path.join(RAW_DIR, entry.name);

  if (entry.isDirectory()) {
    const subFiles = fs.readdirSync(fullPath).filter(f => f.endsWith('.md')).map(f => path.join(fullPath, f));
    const subMds = subFiles.map(f => ({ name: path.basename(f, '.md'), content: parseMD(f) }));
    const mainMd = path.join(RAW_DIR, name + '.md');
    const mainContent = fs.existsSync(mainMd) ? parseMD(mainMd) : '';
    groups.push({ folder: name, mainContent, subMds, isGroup: true });
  } else if (entry.name.endsWith('.md')) {
    const hasFolder = mainFiles.some(e => e.isDirectory() && e.name === name);
    if (!hasFolder) {
      groups.push({ folder: name, mainContent: parseMD(fullPath), subMds: [], isGroup: false });
    }
  }
}

const processDefs = [
  { folder: 'заявки', title: 'Заявки — обзор', desc: 'Общее описание модуля заявок: назначение, основные понятия, типы заявок.', tags: ['заявки', 'обзор'], level: 'basic', action: 'overview', entities: ['request'] },
  { folder: 'список-заявок', title: 'Список заявок', desc: 'Работа со списком заявок: просмотр, фильтрация, содержание, поиск.', tags: ['заявки', 'список', 'фильтр'], level: 'basic', action: 'list', entities: ['request'] },
  { folder: 'создание-заявки-вручную', title: 'Создание заявки вручную', desc: 'Создание новой заявки, заполнение полей, контекстное меню.', tags: ['заявки', 'создание', 'вручную'], level: 'basic', action: 'create', entities: ['request', 'product', 'department'], goal: 'Заявка создана: заголовок заполнен, товары добавлены, документ сохранён' },
  { folder: 'редактирование-заявки', title: 'Редактирование заявки', desc: 'Изменение существующей заявки: заголовок, состав, параметры.', tags: ['заявки', 'редактирование'], level: 'basic', action: 'edit', entities: ['request'] },
  { folder: 'удаление-заявки', title: 'Удаление заявки', desc: 'Порядок удаления заявок, ограничения, восстановление.', tags: ['заявки', 'удаление'], level: 'basic', action: 'delete', entities: ['request'] },
  { folder: 'клонирование-заявки', title: 'Клонирование заявки', desc: 'Копирование заявок: одиночное и групповое клонирование.', tags: ['заявки', 'клонирование'], level: 'intermediate', action: 'clone', entities: ['request'] },
  { folder: 'обработка-заявок', title: 'Обработка заявок', desc: 'Полный цикл обработки: списание, создание накладных, автоматическое и онлайн-списание.', tags: ['заявки', 'обработка', 'списание'], level: 'intermediate', action: 'process', entities: ['request', 'product', 'invoice_expense', 'department', 'batch'], goal: 'Заявка успешно обработана: накладные созданы, остатки корректны, ошибки исправлены' },
  { folder: 'импортированные-заявки', title: 'Импортированные заявки', desc: 'Работа с заявками из R-Keeper: модификаторы, суммы, подразделение списания.', tags: ['заявки', 'импорт', 'r-keeper'], level: 'intermediate', action: 'import', entities: ['request', 'product', 'department', 'modifier', 'contractor'], goal: 'Импортированные заявки обработаны: модификаторы учтены, подразделение списания заполнено, накладные созданы' },
  { folder: 'дочерняя-заявка', title: 'Дочерняя заявка', desc: 'Создание и обработка дочерних заявок в рамках родительской.', tags: ['заявки', 'дочерняя'], level: 'intermediate', action: 'child', entities: ['request', 'product'] },
  { folder: 'работа-с-деревом-заявок', title: 'Работа с деревом заявок', desc: 'Иерархическая структура заявок: создание дерева, накладные, активация.', tags: ['заявки', 'дерево', 'иерархия'], level: 'advanced', action: 'tree', entities: ['request', 'product', 'invoice_expense'] },
  { folder: 'план-производства-снабжения', title: 'План производства и снабжения', desc: 'Планирование производства: расчёт необходимых товаров, создание накладных.', tags: ['заявки', 'план', 'производство', 'снабжение'], level: 'advanced', action: 'plan', entities: ['request', 'product', 'department'] },
  { folder: 'внутренняя-заявка', title: 'Внутренняя заявка', desc: 'Создание и обработка внутренних заявок между подразделениями.', tags: ['заявки', 'внутренняя'], level: 'intermediate', action: 'internal', entities: ['request', 'department', 'product'] },
  { folder: 'возврат', title: 'Возврат по заявке', desc: 'Оформление возврата товаров через заявку поставщику или от покупателя.', tags: ['заявки', 'возврат'], level: 'intermediate', action: 'return', entities: ['request', 'product', 'contractor'] },
  { folder: 'рассчитать-необходимый-приход-для-группы-заявок', title: 'Расчёт необходимого прихода', desc: 'Групповой расчёт потребности в товарах на основе заявок.', tags: ['заявки', 'расчёт', 'приход'], level: 'advanced', action: 'calculate-needs', entities: ['request', 'product'] },
  { folder: 'производство-и-списание-полуфабрикатов', title: 'Производство и списание полуфабрикатов', desc: 'Учёт производства и списания полуфабрикатов через заявки.', tags: ['заявки', 'производство', 'полуфабрикаты'], level: 'expert', action: 'production-semi', entities: ['request', 'product', 'kit'] },
  { folder: 'заявка-для-плана-производства', title: 'Заявка для плана производства', desc: 'Формирование заявки на основе плана производства.', tags: ['заявки', 'план', 'производство'], level: 'expert', action: 'plan-request', entities: ['request', 'product'] },
  { folder: 'история-по-заявке', title: 'История по заявке', desc: 'Просмотр истории операций и изменений по заявке.', tags: ['заявки', 'история'], level: 'basic', action: 'history', entities: ['request'] },
  { folder: 'отчет-калорийность-заявки', title: 'Отчёт Калорийность заявки', desc: 'Формирование и анализ отчёта калорийности по заявке.', tags: ['заявки', 'отчёт', 'калорийность'], level: 'expert', action: 'calorie-report', entities: ['request', 'product'] },
];

const processes = [];

for (const def of processDefs) {
  const group = groups.find(g => g.folder === def.folder);
  if (!group) {
    console.log(`⚠  Группа не найдена: ${def.folder}`);
    continue;
  }

  let allContent = group.mainContent;
  for (const sub of group.subMds) {
    allContent += '\n' + sub.content;
  }

  const flowDef = flowByAction[def.action] || { stages: [], transitions: [] };
  const process = buildProcess(allContent, def.title, def.desc, def.tags, def.level, 'requests', def.action, def.entities, flowDef.problemIds || [], flowDef, group.subMds || [], def.goal);
  processes.push(process);
}

// Save
const list = [];
for (const process of processes) {
  const slug = slugify(process.meta.title);
  const fileName = slug + '.json';
  fs.writeFileSync(path.join(OUT_DIR, fileName), JSON.stringify(process, null, 2));
  list.push({
    id: process.canonicalId || slug,
    title: process.meta.title,
    slug,
    file: fileName,
    level: process.meta.level,
    category: 'requests',
    tags: (process.search?.tags || []).slice(0, 5),
    cardsCount: process.cards?.length || 0,
    entityCount: process.entityIds?.length || 0,
    sourceFile: 'заявки'
  });
  console.log(`✓ ${process.meta.title} → ${fileName}`);
}

fs.writeFileSync(LIST_FILE, JSON.stringify(list, null, 2));
console.log(`\nСохранено: ${processes.length} процессов в ${OUT_DIR}`);
console.log(`Список: ${LIST_FILE}`);
