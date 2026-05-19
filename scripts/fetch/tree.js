const axios = require('axios');
const TurndownService = require('turndown');
const fs = require('fs');
const path = require('path');

const baseUrl = 'https://docs.rkeeper.ru';
const td = new TurndownService({ headingStyle: 'atx' });

function cleanMarkdown(md) {
  return md.replace(/\\&/g, '&').replace(/\*_/g, '').replace(/_\*/g, '').trim();
}

async function getPageContent(pageId) {
  const r = await axios.get(`${baseUrl}/rest/api/content/${pageId}`, {
    params: { expand: 'body.storage,version,ancestors,children.page' }
  });
  return r.data;
}

async function getChildPages(parentId) {
  const r = await axios.get(`${baseUrl}/rest/api/content/${parentId}/child/page`, {
    params: { limit: 50 }
  });
  return r.data.results || [];
}

function slugify(text) {
  return text.toLowerCase().replace(/[^а-яa-z0-9ё]/g, '-').replace(/-+/g, '-');
}

function saveMarkdown(title, content, folder) {
  const fileName = slugify(title) + '.md';
  const filePath = path.join(__dirname, '../../content/raw', folder, fileName);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  return filePath;
}

async function processPage(pageId, folder = '') {
  console.log(`Обработка: ${pageId}`);

  const data = await getPageContent(pageId);
  const title = data.title;
  const html = data.body.storage.value;
  const markdown = cleanMarkdown(td.turndown(html));

  const content = `# ${title}\n\n${markdown}`;
  const filePath = saveMarkdown(title, content, folder);
  console.log(`  → сохранено: ${filePath}`);

  const children = await getChildPages(pageId);
  console.log(`  → дочерних: ${children.length}`);

  return { title, filePath, children };
}

async function fetchAll() {
  console.log('=== Сбор документации: Словарь Товары ===\n');

  const rootId = '9799430';
  const root = await processPage(rootId, 'slovar-tovary');

  for (const child of root.children) {
    await processPage(child.id, `slovar-tovary/${slugify(root.title)}`);
  }

  console.log('\n=== Готово ===');
}

fetchAll().catch(console.error);