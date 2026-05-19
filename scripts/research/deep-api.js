const axios = require('axios');

const baseUrl = 'https://docs.rkeeper.ru';

async function deepResearch() {
  console.log('=== Глубокое исследование API ===\n');

  const tests = [];

  // 1. Разные форматы body
  console.log('1. Форматы body:');
  const formats = ['storage', 'view', 'export_view', 'styled_view', 'dynamic'];
  for (const format of formats) {
    try {
      const r = await axios.get(`${baseUrl}/rest/api/content/9798993`, {
        params: { expand: `body.${format}` }
      });
      const len = r.data.body?.[format]?.value?.length || 0;
      console.log(`  ✓ ${format}: ${len} символов`);
      tests.push({ format, length: len, success: true });
    } catch (e) {
      console.log(`  ✗ ${format}: ${e.message}`);
      tests.push({ format, success: false, error: e.message });
    }
  }

  // 2. Children types
  console.log('\n2. Children (дочерние элементы):');
  const childTypes = ['page', 'attachment', 'comment'];
  for (const type of childTypes) {
    try {
      const r = await axios.get(`${baseUrl}/rest/api/content/9798993/child/${type}`);
      const count = r.data.results?.length || 0;
      console.log(`  ✓ ${type}: ${count} шт`);
    } catch (e) {
      console.log(`  ✗ ${type}: ${e.message}`);
    }
  }

  // 3. Ограничения
  console.log('\n3. Ограничения (rate limits):');
  const requests = [];
  for (let i = 0; i < 5; i++) {
    const start = Date.now();
    await axios.get(`${baseUrl}/rest/api/content/9798993`);
    requests.push(Date.now() - start);
  }
  console.log(`  Время отклика: ${requests.join('ms, ')}ms`);

  // 4. Родительская структура
  console.log('\n4. Ancestors (иерархия):');
  try {
    const r = await axios.get(`${baseUrl}/rest/api/content/9798993`, {
      params: { expand: 'ancestors' }
    });
    console.log(`  Родительские страницы:`);
    r.data.ancestors?.forEach(a => console.log(`    - ${a.title}`));
  } catch (e) {
    console.log(`  ✗ ${e.message}`);
  }

  // 5. Labels (теги)
  console.log('\n5. Labels (теги):');
  try {
    const r = await axios.get(`${baseUrl}/rest/api/content/9798993/label`);
    console.log(`  Теги: ${JSON.stringify(r.data.results)}`);
  } catch (e) {
    console.log(`  ✗ ${e.message}`);
  }

  // 6. CQL поиск с разными параметрами
  console.log('\n6. CQL поиск:');
  const queries = [
    'type=page',
    'space=SH5',
    'type=page and space=SH5',
    'parent=1146986'
  ];
  for (const cql of queries) {
    try {
      const r = await axios.get(`${baseUrl}/rest/api/search`, {
        params: { cql, limit: 3 }
      });
      console.log(`  "${cql}" => ${r.data.results?.length} рез.`);
    } catch (e) {
      console.log(`  "${cql}" => ошибка: ${e.message.slice(0,50)}`);
    }
  }

  // 7. Проверка что ещё можно получить
  console.log('\n7. Expandable поля:');
  const r = await axios.get(`${baseUrl}/rest/api/content/9798993`);
  console.log(`  ${JSON.stringify(r.data._expandable)}`);

  console.log('\n=== Готово ===');
}

deepResearch().catch(console.error);