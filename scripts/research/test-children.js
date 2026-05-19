const axios = require('axios');

const baseUrl = 'https://docs.rkeeper.ru';

async function testChildren() {
  // Получим дочерние страницы для "Калькуляция и складской учет"
  const r = await axios.get(`${baseUrl}/rest/api/content/9798993/child/page`, {
    params: { limit: 20 }
  });

  console.log('=== Дочерние страницы (17 шт) ===\n');

  const pages = r.data.results.map(p => ({
    id: p.id,
    title: p.title,
    type: p.type,
    status: p.status
  }));

  pages.forEach((p, i) => console.log(`${i+1}. ${p.title} [${p.id}]`));

  return pages;
}

testChildren().catch(console.error);