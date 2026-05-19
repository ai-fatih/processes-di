const axios = require('axios');
const cheerio = require('cheerio');
const TurndownService = require('turndown');
const fs = require('fs');
const path = require('path');

async function fetchPageAsMarkdown(pageId, title) {
  const baseUrl = 'https://docs.rkeeper.ru';

  const response = await axios.get(`${baseUrl}/rest/api/content/${pageId}`, {
    params: { expand: 'body.storage,version' },
    headers: { 'User-Agent': 'Mozilla/5.0' }
  });

  const html = response.data.body.storage.value;
  const turndown = new TurndownService({ headingStyle: 'atx' });
  let markdown = turndown.turndown(html);

  markdown = markdown
    .replace(/\\&/g, '&')
    .replace(/\*_/g, '')
    .replace(/_\*/g, '')
    .trim();

  return `# ${response.data.title}\n\n${markdown}`;
}

async function main() {
  console.log('=== Тест получения страницы через API ===\n');

  const markdown = await fetchPageAsMarkdown('9798993', 'Калькуляция и складской учет');

  const outPath = path.resolve(__dirname, '../../content/artifacts/content-api.md');
  fs.writeFileSync(outPath, markdown);

  console.log('Сохранено в ' + outPath);
  console.log('\n=== Первые 500 символов ===');
  console.log(markdown.substring(0, 500));
}

main().catch(console.error);