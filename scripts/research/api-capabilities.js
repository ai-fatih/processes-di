const axios = require('axios');
const fs = require('fs');
const path = require('path');

const baseUrl = 'https://docs.rkeeper.ru';

async function research() {
  console.log('=== Исследование Confluence REST API ===\n');

  const results = {
    capabilities: {},
    pages: [],
    metadata: {}
  };

  // 1. Тест доступа к разным страницам
  const testPages = [
    { id: '9798993', name: 'Калькуляция и складской учет' },
    { id: '1146986', name: 'StoreHouse Pro' },
    { id: '9798995', name: 'Словари' }
  ];

  console.log('1. Тест доступа к страницам:\n');

  for (const page of testPages) {
    try {
      const r = await axios.get(`${baseUrl}/rest/api/content/${page.id}`, {
        params: { expand: 'body.storage,body.view,version,metadata,children' },
        timeout: 10000
      });

      results.pages.push({
        id: page.id,
        name: page.name,
        title: r.data.title,
        version: r.data.version?.number,
        bodyLength: r.data.body?.storage?.value?.length || 0,
        hasChildren: !!r.data.children?.page,
        links: r.data._links
      });

      console.log(`✓ ${page.name}: ${r.data.title} (v${r.data.version?.number})`);
    } catch (e) {
      console.log(`✗ ${page.name}: ${e.message}`);
    }
  }

  // 2. Метаданные пространства
  console.log('\n2. Метаданные пространства:');
  try {
    const space = await axios.get(`${baseUrl}/rest/api/space/SH5`);
    results.metadata.space = {
      key: space.data.key,
      name: space.data.name,
      type: space.data.type
    };
    console.log(`✓ SH5: ${space.data.name}`);
  } catch (e) {
    console.log(`✗ Ошибка: ${e.message}`);
  }

  // 3. Поиск
  console.log('\n3. Тест поиска:');
  try {
    const search = await axios.get(`${baseUrl}/rest/api/search`, {
      params: { cql: 'text ~ "товар" space=SH5 limit=5' }
    });
    results.metadata.search = {
      query: 'text ~ "товар"',
      resultsCount: search.data.results?.length || 0
    };
    console.log(`✓ Найдено ${search.data.results?.length} страниц по запросу "товар"`);
  } catch (e) {
    console.log(`✗ Ошибка: ${e.message}`);
  }

  // 4. Доступные данные в ответе
  console.log('\n4. Структура ответа API:');
  const samplePage = await axios.get(`${baseUrl}/rest/api/content/9798993`);
  results.capabilities = {
    fields: Object.keys(samplePage.data),
    bodyFormats: Object.keys(samplePage.data.body || {}),
    links: samplePage.data._links
  };
  console.log(JSON.stringify(results.capabilities, null, 2));

  // 5. Проверка вложений
  console.log('\n5. Вложения/attachments:');
  try {
    const attachments = await axios.get(`${baseUrl}/rest/api/content/9798993/child/attachment`);
    results.metadata.attachments = attachments.data.results?.length || 0;
    console.log(`✓ Вложений: ${attachments.data.results?.length || 0}`);
  } catch (e) {
    console.log(`✗ ${e.message}`);
  }

  // 6. История версий
  console.log('\n6. История версий:');
  try {
    const versions = await axios.get(`${baseUrl}/rest/api/content/9798993/version?limit=3`);
    results.metadata.versions = versions.data.results?.map(v => ({
      number: v.number,
      when: v.when,
      message: v.message
    }));
    console.log(`✓ Получено версий: ${versions.data.results?.length}`);
  } catch (e) {
    console.log(`✗ ${e.message}`);
  }

  fs.writeFileSync(path.resolve(__dirname, '../../content/artifacts/research.json'), JSON.stringify(results, null, 2));
  console.log('\nСохранено в content/artifacts/research.json');

  return results;
}

research().catch(console.error);