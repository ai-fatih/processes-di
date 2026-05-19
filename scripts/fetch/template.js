const axios = require('axios');
const TurndownService = require('turndown');
const fs = require('fs');
const path = require('path');

const baseUrl = 'https://docs.rkeeper.ru';
const td = new TurndownService({ headingStyle: 'atx' });

// === НАСТРОЙКИ ===
const PAGE_ID = '9799430';
const FOLDER_NAME = 'slovar-tovary';
// =================

function cleanMarkdown(md) {
  return md.replace(/\\&/g, '&').replace(/\*_/g, '').replace(/_\*/g, '').trim();
}

async function getPageContent(pageId) {
  const r = await axios.get(`${baseUrl}/rest/api/content/${pageId}`, {
    params: { expand: 'body.storage,version,children.page' }
  });
  return r.data;
}

async function getChildPages(parentId) {
  try {
    const r = await axios.get(`${baseUrl}/rest/api/content/${parentId}/child/page`, {
      params: { limit: 50 }
    });
    return r.data.results || [];
  } catch {
    return [];
  }
}

function slugify(text) {
  return text.toLowerCase().replace(/[^а-яa-z0-9ё]/g, '-').replace(/-+/g, '-').slice(0, 50);
}

function saveMarkdown(title, content, folder) {
  const fileName = slugify(title) + '.md';
  const filePath = path.join(__dirname, '../../content/raw', folder, fileName);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  console.log(`✓ ${title} → ${filePath}`);
  return filePath;
}

async function processPage(pageId, folder = '') {
  const data = await getPageContent(pageId);
  const title = data.title;
  const html = data.body.storage.value;
  const markdown = cleanMarkdown(td.turndown(html));

  const content = `# ${title}\n\n${markdown}`;
  saveMarkdown(title, content, folder);

  const children = await getChildPages(pageId);
  return children;
}

async function fetchSection() {
  console.log(`=== Fetch: ${PAGE_ID} ===\n`);
  const children = await processPage(PAGE_ID, FOLDER_NAME);

  for (const child of children) {
    await processPage(child.id, `${FOLDER_NAME}/${slugify(child.title)}`);
  }

  console.log('\n=== Готово ===');
}

fetchSection().catch(console.error);