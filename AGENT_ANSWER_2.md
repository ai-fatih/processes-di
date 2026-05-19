# Agent Answer 2: Engine — Поисково-маршрутизирующий двигатель

## Сводка

Предложен слой между пользователем и JSON-процессами из 5 компонентов:
Intent Classifier → Stage Matcher → Content Resolver → Context Builder → Feedback Loop.
API: `POST /api/engine/ask`.

---

## Анализ открытых вопросов

### Вопрос 1: Как связать card ↔ stage?

**Рекомендуется: (a) Добавить `stageId` на карточку.**

```json
{
  "cards": [
    { "order": 1, "title": "Активация", "stage": "activate", "zones": { "blocks": [...] } }
  ]
}
```

Обоснование:
- **Build-скрипт**: карточки из H2-секций MD. Порядок ≈ порядку stage. Привязка по индексу.
- **Шаблон**: новое поле `stage` — additive change, не ломает совместимость.
- **Content Resolver**: зная stage, engine фильтрует карточки → только релевантные blocks.

---

### Вопрос 2: Intent Classifier — где живёт?

**Рекомендуется: (a) На бэкенде (Node.js), Rule-based P0 + эмбеддинги P2.**

P0: 10 regex-правил, 1 день, ~80% точности. P2: cosine similarity по entryPoints, ~95%.
LLM (вариант c) избыточен — 4 класса, дорого и медленно.

---

### Вопрос 3: Что возвращать при блокировке?

**Рекомендуется: (b) `blockingConditions` + checklist «как исправить».**

Пользователю нужно: (1) что заблокировано, (2) что проверить, (3) как исправить.

---

### Вопрос 4: Мульти-интентные запросы?

**Рекомендуется: (b) Разделить запрос, ответить по обоим.**

Определить все интенты в запросе → N параллельных match'ей → объединённый ответ.
Fallback на most confident если запрос не разбивается явно.

---

### Вопрос 5: Нужен ли контекст сессии?

**Рекомендуется: Phase 2.** Phase 1 — stateless.
Phase 2: опциональный `sessionId`, `Map<sessionId, history[]>`. Наследование интента из предыдущего запроса.

---

### Вопрос 6: Как питать engine контентом?

**Рекомендуется: (a) Разметка blocks интентом в build-скрипте.**

```javascript
function inferBlockIntent(block, section) {
  if (block.type === 'warning' || block.type === 'verification') return 'blocking';
  if (block.type === 'problem_card' || block.type === 'faq') return 'error';
  if (block.type === 'steps' || block.type === 'storehouse_action') return 'howto';
  if (/ошибк|проблем/i.test(section.title)) return 'error';
  if (/как|созда|заполн/i.test(section.title)) return 'howto';
  if (/что такое|назначени/i.test(section.title)) return 'info';
  return 'info';
}
```

---

### Вопрос 7: Обратная связь — где хранить?

**Рекомендуется: (b) JSON P0 → (c) SQLite P1.**

P0: `data/engine-feedback.json` (query, intent, selectedResult, thumbs).
P1+: SQLite через `better-sqlite3`. Таблицы: queries, feedback, clicks.

---

### Вопрос 8: Intent на блок — где проставлять?

**Рекомендуется: (a) В build-скрипте, автоматически.**

```javascript
block.intent = inferBlockIntent(block, section);
```

Оверрайды через `blockOverrides` в `flowByAction` если автопределение ошиблось.

---

### Вопрос 9: Блоки, покрывающие несколько интентов?

**Рекомендуется: (a) Массив `intents[]`.**

```json
{ "type": "checklist", "intents": ["howto", "blocking"], "items": [...] }
```

Engine матчит любой из массива.

---

### Вопрос 10: Как проектировать новые блоки?

**Рекомендуется: (c) Schema-first.**

Все типы в `process-template-json.json:field_reference.cards_group.blocks`.
Новый тип → в шаблон → валидация при сборке → engine обрабатывает (unknown пропускает).

---

## Основные архитектурные решения

| Вопрос | Решение |
|---|---|
| Intent classification P0 | Rule-based (10 regex) на бэкенде |
| Intent classification P2 | Эмбеддинги (cosine similarity) |
| Card ↔ stage | `cards[].stageId` в build-скрипте |
| Block ↔ intent | `inferBlockIntent()` в build-скрипте |
| Multi-intent | Разделение запроса |
| Сессия | Phase 2 |
| Хранение фидбека | JSON P0 → SQLite P1 |
| Новые типы блоков | Schema-first |
| Multi-intent blocks | `intents[]` массив |

## План внедрения

| Фаза | Компоненты | Трудозатраты |
|---|---|---|
| **P0** | Rule-based classifier + Stage Matcher + Content Resolver + endpoint | 4-6 ч |
| **P0** | Виджет в дашборде | 1-2 ч |
| **P0** | `stageId` в карточки + `intent` в blocks (build-скрипт) | 45 мин |
| **P1** | Векторный поиск + SQLite feedback | 6-10 ч |
| **P2** | Сессионный контекст + мульти-интент | 4-5 ч |
| **P3** | ML-классификатор | 1-2 дня |
| **P4** | Composite blocks | 4-6 ч |

**P0: ~8 часов (1 рабочий день).**
