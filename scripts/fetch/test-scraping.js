const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');

async function fetchDoc() {
  const url = 'https://docs.rkeeper.ru/sh5/kal-kulyatsiya-i-skladskoj-uchet-9798993.html';

  const { data: html } = await axios.get(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  });

  const $ = cheerio.load(html);

  const title = $('h1').text().trim() || 'Калькуляция и складской учет';

  const mainContent = $('#main-content');

  const paragraphs = [];
  mainContent.find('p').each((i, el) => {
    let text = $(el).text().trim();
    text = text.replace(/\s*×\s*$/, '').trim();
    if (text) paragraphs.push(text);
  });

  mainContent.find('ul li').each((i, el) => {
    let text = $(el).text().trim();
    if (text) paragraphs.push('- ' + text);
  });

  mainContent.find('ol li').each((i, el) => {
    let text = $(el).text().trim();
    if (text) paragraphs.push('1. ' + text);
  });

  const headings = [];
  mainContent.find('h2, h3, h4').each((i, el) => {
    let text = $(el).text().trim();
    if (text) headings.push('## ' + text);
  });

  let markdown = `# ${title}\n\n`;
  markdown += headings.join('\n\n');
  if (headings.length > 0) markdown += '\n\n';
  markdown += paragraphs.join('\n\n');

  fs.writeFileSync(path.resolve(__dirname, '../../content/raw/content.md'), markdown);

  console.log('Сохранено:', markdown.length, 'символов,', paragraphs.length, 'абзацев');
  return { title, paragraphs, headings };
}

fetchDoc().catch(console.error);