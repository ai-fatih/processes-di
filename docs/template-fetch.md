# Template: Fetch документации из Confluence (R-Keeper)

## Использование

1. Скопировать `fetch-template.js` в новый файл, например `fetch-section.js`
2. Изменить `pageId` на ID нужной страницы
3. Запустить: `node fetch-section.js`

---

## Скрипт fetch-template.js

```javascript
const axios = require('axios');
const TurndownService = require('turndown');
const fs = require('fs');
const path = require('path');

const baseUrl = 'https://docs.rkeeper.ru';
const td = new TurndownService({ headingStyle: 'atx' });

// === НАСТРОЙКИ ===
const PAGE_ID = '9799430';   // ID страницы (из URL: ...pageId=9799430)
const FOLDER_NAME = 'output'; // Папка для сохранения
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
  const filePath = path.join('docs', folder, fileName);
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
```

---

## Как получить pageId

Из URL страницы: `https://docs.rkeeper.ru/sh5/slovar-tovary-9799430.html`

- pageId = `9799430`

---

## Основные страницы (ID)

| Раздел | URL | pageId |
|--------|-----|--------|
| Калькуляция и складской учет | ...kal-kulyatsiya... | 9798993 |
| Словарь Товары | ...slovar-tovary... | 9799430 |
| Словарь Товарные группы | ...slovar-tovarnye-gruppy... | 9799446 |
| Словарь Комплекты | ...slovar-komplekty... | 9768010 |
| Словарь Взаимозаменяемые товары | ...vzaimozamena... | 9768044 |
| Словарь Единицы измерения | ...edinicy-izmereniya... | 9768081 |

---

## Команды

```bash
# Установить зависимости (если нет)
npm install axios turndown

# Запустить скрипт
node fetch-template.js
```

---

## Структура вывода

```
docs/
├── output/
│   ├── название-раздела.md
│   ├── название-раздела/
│   │   ├── подраздел-1.md
│   │   └── подраздел-2.md
```

## Ограничения

- Без авторизации: нет доступа к версиям, вложениям, полному поиску
- Лимит CQL-поиска: ~3 результата
- Rate limit: ~1-2 запроса в секунду