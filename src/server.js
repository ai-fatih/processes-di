const express = require('express');
const axios = require('axios');
const TurndownService = require('turndown');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const td = new TurndownService({ headingStyle: 'atx' });
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));
app.use(express.static('content/raw'));

const BASE_URL = 'https://docs.rkeeper.ru';

function cleanMarkdown(md) {
  return md.replace(/\\&/g, '&').replace(/\*_/g, '').replace(/_\*/g, '').trim();
}

function slugify(text) {
  return text.toLowerCase().replace(/[^а-яa-z0-9ё]/g, '-').replace(/-+/g, '-').slice(0, 50);
}

function extractPageId(url) {
  let match = url.match(/pageId=(\d+)/);
  if (match) return match[1];

  match = url.match(/-(\d+)\.html?$/);
  return match ? match[1] : null;
}

async function getPageContent(pageId) {
  const r = await axios.get(`${BASE_URL}/rest/api/content/${pageId}`, {
    params: { expand: 'body.storage,version,children.page' }
  });
  return r.data;
}

async function getChildPages(parentId) {
  try {
    const r = await axios.get(`${BASE_URL}/rest/api/content/${parentId}/child/page`, {
      params: { limit: 100 }
    });
    return r.data.results || [];
  } catch {
    return [];
  }
}

function saveMarkdown(title, content, folder) {
  const fileName = slugify(title) + '.md';
  const filePath = path.join('content', 'raw', folder, fileName);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  return filePath;
}

const MAX_DEPTH = 5;

async function processPage(pageId, folder = '', depth = 0) {
  const data = await getPageContent(pageId);
  const title = data.title;
  const html = data.body.storage.value;
  const markdown = cleanMarkdown(td.turndown(html));

  const content = `# ${title}\n\n${markdown}`;
  const filePath = saveMarkdown(title, content, folder);

  const results = [{ title, path: filePath }];

  if (depth < MAX_DEPTH) {
    const children = await getChildPages(pageId);
    for (const child of children) {
      const childFolder = folder ? `${folder}/${slugify(title)}` : slugify(title);
      const childResults = await processPage(child.id, childFolder, depth + 1);
      results.push(...childResults);
    }
  }

  return results;
}

app.post('/api/fetch', async (req, res) => {
  try {
    const { url } = req.body;
    const pageId = extractPageId(url);

    if (!pageId) {
      return res.status(400).json({ error: 'Не удалось извлечь pageId из ссылки' });
    }

    console.log(`Fetch: ${pageId} (max depth: ${MAX_DEPTH})`);
    const folder = slugify((await getPageContent(pageId)).title);

    const allResults = await processPage(pageId, folder, 0);

    res.json({ success: true, folder, count: allResults.length, files: allResults });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: e.message });
  }
});

// API для парсинга инструкций
const parser = require('./parser');

app.get('/api/files', (req, res) => {
  const files = parser.scanDocsFolder();
  res.json({ count: files.length, files });
});

app.get('/api/parse', (req, res) => {
  try {
    const instructions = parser.processAllDocs();
    res.json({ success: true, count: instructions.length });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/instructions', (req, res) => {
  try {
    const data = fs.readFileSync('content/structured/instructions.json', 'utf8');
    res.json(JSON.parse(data));
  } catch {
    res.json([]);
  }
});

function scanDir(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    const stat = fs.statSync(fullPath);
    if (entry.isDirectory()) {
      const sub = scanDir(fullPath);
      result.push({
        name: entry.name,
        type: 'dir',
        files: sub.reduce((sum, s) => sum + (s.type === 'file' ? 1 : s.files), 0),
        size: sub.reduce((sum, s) => sum + s.size, 0),
        children: sub
      });
    } else {
      result.push({
        name: entry.name,
        type: 'file',
        size: stat.size,
        ext: path.extname(entry.name)
      });
    }
  }
  return result;
}

app.get('/api/process/:slug', (req, res) => {
  try {
    const filePath = path.join('content/processes-json', req.params.slug + '.json');
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'not found' });
    res.json(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/content', (req, res) => {
  try {
    res.json({
      raw: scanDir('content/raw'),
      structured: scanDir('content/structured'),
      artifacts: scanDir('content/artifacts'),
      'processes-json': scanDir('content/processes-json'),
      'processes-list-titles': scanDir('content/processes-list-titles')
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Engine: classifier, matcher, resolver ──

const ENGINE_RULES = [
  { intent: 'info',     weight: 1.0, patterns: [/что такое/i, /что значит/i, /определение/i, /назначение/i, /для чего/i] },
  { intent: 'howto',    weight: 0.9, patterns: [/^как /i, /созда(ть|й)/i, /сделать/i, /заполнить/i, /списать/i, /активирова/i, /обработать/i] },
  { intent: 'blocking', weight: 0.8, patterns: [/не могу/i, /не (работает|получается|открывается|загружается)/i, /почему не/i, /заблокирова/i] },
  { intent: 'error',    weight: 0.7, patterns: [/ошибк/i, /не списывается/i, /проблем/i, /красн/i, /exception/i, /fail/i] },
  { intent: 'info',     weight: 0.3, patterns: [/где /i, /как найти/i, /список/i, /показать/i] }
];

function classifyIntent(query) {
  let best = { intent: 'info', confidence: 0, matches: [] };
  for (const rule of ENGINE_RULES) {
    const matches = [];
    for (const p of rule.patterns) {
      const m = query.match(p);
      if (m) matches.push(m[0]);
    }
    if (matches.length > 0) {
      const confidence = Math.min(1.0, matches.length * rule.weight);
      if (confidence > best.confidence) {
        best = { intent: rule.intent, confidence, matches: matches.slice(0, 3) };
      }
    }
  }
  return best;
}

function matchStage(query, intent, allProcesses, limit = 3) {
  const candidates = [];
  for (const p of allProcesses) {
    const eps = p.flow?.entryPoints || [];
    for (const ep of eps) {
      if (ep.intent !== intent) continue;
      const q = ep.query.toLowerCase();
      const qry = query.toLowerCase();
      // Simple word overlap score
      const queryWords = new Set(qry.split(/\s+/).filter(w => w.length > 2));
      const epWords = new Set(q.split(/\s+/).filter(w => w.length > 2));
      let overlap = 0;
      for (const w of queryWords) {
        if (epWords.has(w)) overlap++;
        else if ([...epWords].some(ew => ew.includes(w) || w.includes(ew))) overlap += 0.5;
      }
      const score = queryWords.size > 0 ? overlap / Math.max(queryWords.size, epWords.size) : 0;
      candidates.push({ process: p, entryPoint: ep, score });
    }
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, limit);
}

function resolveContent(process, stageId, intent) {
  const cards = (process.cards || []).filter(c => c.stage === stageId);
  const blocks = [];
  for (const card of cards) {
    for (const block of (card.zones?.blocks || [])) {
      const blockIntent = block.intents || [block.intent || 'info'];
      if (blockIntent.includes(intent)) blocks.push(block);
    }
  }
  // fallback: if no blocks matched by intent, return first card's blocks
  if (blocks.length === 0 && cards.length > 0) {
    for (const block of (cards[0].zones?.blocks || [])) blocks.push(block);
  }
  return blocks.slice(0, 5);
}

function loadAllProcesses() {
  const dir = 'content/processes-json';
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .map(f => {
      try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }
      catch { return null; }
    })
    .filter(Boolean);
}

app.post('/api/engine/ask', (req, res) => {
  try {
    const { query, limit } = req.body;
    if (!query) return res.status(400).json({ error: 'query is required' });

    const start = Date.now();
    const allProcesses = loadAllProcesses();

    // 1. Classify intent
    const classification = classifyIntent(query);

    // 2. Match stage
    const matches = matchStage(query, classification.intent, allProcesses, limit || 3);

    // 3. Resolve content
    const results = matches.map(m => ({
      process: {
        slug: (m.process.meta?.title || '').toLowerCase().replace(/[^а-яa-z0-9ё]/g, '-').replace(/-+/g, '-'),
        title: m.process.meta?.title || '—',
        canonicalId: m.process.canonicalId || ''
      },
      stage: { id: m.entryPoint.stage, title: m.process.flow?.stages?.find(s => s.id === m.entryPoint.stage)?.title || m.entryPoint.stage },
      intent: m.entryPoint.intent,
      match: { query: m.entryPoint.query, score: m.score },
      blocks: resolveContent(m.process, m.entryPoint.stage, m.entryPoint.intent),
      blockingConditions: m.process.blockingConditions || [],
      problemIds: m.process.problemIds || []
    }));

    res.json({
      query,
      processingMs: Date.now() - start,
      classification: {
        intent: classification.intent,
        confidence: classification.confidence,
        matches: classification.matches
      },
      results
    });
  } catch (e) {
    console.error('Engine error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/engine/stats', (req, res) => {
  const allProcesses = loadAllProcesses();
  const byIntent = { info: 0, howto: 0, blocking: 0, error: 0 };
  let total = 0;
  for (const p of allProcesses) {
    for (const ep of (p.flow?.entryPoints || [])) {
      if (byIntent[ep.intent] !== undefined) byIntent[ep.intent]++;
      total++;
    }
  }
  res.json({
    totalProcesses: allProcesses.length,
    totalEntryPoints: total,
    byIntent,
    stages: [...new Set(allProcesses.flatMap(p => (p.flow?.stages || []).map(s => s.id)))]
  });
});

app.listen(PORT, () => {
  console.log(`\n🌐 http://localhost:${PORT}\n`);
});