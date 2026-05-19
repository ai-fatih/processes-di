# Engine: Поисково-маршрутизирующий двигатель для модуля Заявки

## 1. Зачем это нужно

Сейчас есть:
- 18 процессов с 4-интентной матрицей (info, howto, blocking, error)
- ~180 entry points, разложенных по stage × intent
- Дашборд, показывающий покрытие

**Чего нет:** механизма, который берёт сырой вопрос пользователя и возвращает конкретный блок контента.

Пользователь пишет:
> «почему не списывается товар»

Должно произойти:
1. Определить интент → `error`
2. Найти процесс → `обработка-заявок`
3. Найти stage → `process`
4. Вернуть контент → `problem_card` с troubleshooting

---

## 2. Что такое «двигатель»

Это слой между пользователем и JSON-процессами:

```
Вопрос пользователя
       ↓
  [Intent Classifier]  ← определяет: info / howto / blocking / error
       ↓
  [Stage Matcher]      ← ищет entryPoints по схожести запроса
       ↓
  [Process Resolver]   ← определяет какой процесс, какой stage
       ↓
  [Content Fetcher]    ← достаёт нужные блоки из cards[].zones.blocks[]
       ↓
Ответ пользователю
```

### Компоненты

| Компонент | Вход | Выход |
|---|---|---|
| **Intent Classifier** | Сырой вопрос | intent (info|howto|blocking|error), confidence |
| **Stage Matcher** | Вопрос + intent | stage_id, process_slug, score |
| **Content Resolver** | process + stage + intent | blocks[] с контентом |
| **Context Builder** | blocks[] | Отформатированный ответ |
| **Feedback Loop** | Ответ пользователя | Сигнал для улучшения |

---

## 3. Как это работает

### 3.1. Intent Classification

**Правила** (Rule-based, Phase 1):
- `"что такое", "что значит", "определение", "назначение"` → **info**
- `"как", "создать", "сделать", "заполнить", "списать"` → **howto**
- `"не могу", "не получается", "не работает", "почему не"` → **blocking**
- `"ошибка", "не списывается", "красным", "проблема", "exception"` → **error**
- `"где", "как найти", "список", "открыть"` → **info + location modifier**

**ML-based (Phase 2)**: fine-tune классификатора на entryPoints[].query.

### 3.2. Stage Matching

Каждый entry point = пара `(intent, query, stage)`. После определения intent, ищем entry points с этим intent, ранжируем по text similarity (TF-IDF или cosine similarity с эмбеддингами):

```javascript
function matchStage(query, intent) {
  const candidates = allEntryPoints.filter(ep => ep.intent === intent);
  return candidates
    .map(ep => ({ ...ep, score: textSimilarity(query, ep.query) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
```

### 3.3. Content Resolution

Зная `process_slug + stage_id + intent`, находим блоки в карточках процесса:

```javascript
function resolveContent(process, stageId, intent) {
  // Ищем карточки, связанные с этим stage
  // (пока нет прямой связи card ↔ stage — см. Вопрос 3)
  // Пока: отдаём все blocks первой карточки процесса

  const card = process.cards[0]; // Временное решение
  return {
    text: card.zones.blocks.filter(b => b.type === 'text'),
    checklists: card.zones.blocks.filter(b => b.type === 'checklist'),
    problems: card.zones.blocks.filter(b => b.type === 'problem_card'),
    warnings: card.zones.blocks.filter(b => b.type === 'warning')
  };
}
```

### 3.4. Пример прохода

```
Вопрос: "почему не списывается товар"

1. Intent Classifier
   → error (confidence: 0.92)
   → blocking (confidence: 0.08)

2. Stage Matcher (intent=error)
   → обработка-заявок / process / "почему не списывается товар" (score: 0.95)
   → обработка-заявок / activate / "активация: ошибка" (score: 0.21)
   → обработка-заявок / close / "закрытие: ошибка" (score: 0.15)

3. Content Resolver (process="обработка-заявок", stage="process", intent="error")
   → problem_card: "Отрицательный остаток"
   → faq: "Почему не формируется накладная?"
   → warning: "Проверьте остатки"

4. Context Builder
   → "Ошибка обработки: отрицательный остаток.
      Проверьте: товара нет на складе.
      Решение: пополните остатки или удалите товар из заявки."
```

---

## 4. API дизайн

### POST /api/engine/ask

```json
// Request
{
  "query": "почему не списывается товар",
  "module": "requests",
  "limit": 3
}

// Response
{
  "query": "почему не списывается товар",
  "classification": {
    "intent": "error",
    "confidence": 0.92,
    "alternatives": [{ "intent": "blocking", "confidence": 0.08 }]
  },
  "results": [
    {
      "process": {
        "slug": "обработка-заявок",
        "title": "Обработка заявок",
        "canonicalId": "storehouse.requests.process"
      },
      "stage": { "id": "process", "title": "Обработка" },
      "intent": "error",
      "match": { "query": "почему не списывается товар", "score": 0.95 },
      "blocks": [
        { "type": "problem_card", "title": "Отрицательный остаток", "symptoms": ["Красная подсветка", "Ошибка при списании"] },
        { "type": "faq", "items": [{ "question": "Что делать если минус?", "answer": "Проверить остатки и комплект" }] }
      ],
      "blockingConditions": [],
      "problemIds": ["problem-negative-stock"]
    }
  ]
}
```

### GET /api/engine/intents

```json
{
  "intents": ["info", "howto", "blocking", "error"],
  "coverage": {
    "info": { "total": 35, "processes": 18 },
    "howto": { "total": 38, "processes": 18 },
    "blocking": { "total": 33, "processes": 18 },
    "error": { "total": 31, "processes": 18 }
  },
  "stages": ["overview", "list", "create", "fill", "edit", "delete", "clone", "import", "activate", "process", "close", "report", "plan", "child", "tree", "return", "error"]
}
```

---

## 5. Архитектура хранения для engine

### Вариант A: Наивный поиск по JSON на лету

```javascript
// Загружаем все 18 JSON при старте → индексируем в Map
const index = new Map(); // key: `${intent}::${query}` → { processSlug, stageId }

app.post('/api/engine/ask', (req, res) => {
  const { intent } = classify(req.body.query);
  const matches = searchIndex(req.body.query, intent);
  const blocks = resolveContent(matches[0]);
  res.json({ ... });
});
```

**Плюсы:** просто, не требует новой БД.
**Минусы:** нет эмбеддингов, только точное совпадение по словам.

### Вариант B: Векторный индекс (эмбеддинги)

```
entryPoints[].query → эмбеддинги (768d)
При запросе → эмбеддинг вопроса → cosine similarity по интенту
```

**Плюсы:** семантический поиск, синонимы.
**Минусы:** нужен эмбеддинг-сервер (или встроенная модель).

### Вариант C: Elasticsearch / Typesense

Проиндексировать entry points + blocks. Полнотекстовый поиск с бустингом по интенту.

---

## 6. Связь engine с дашбордом

Дашборд должен показывать не только статику (сколько entry points), но и **динамику** (какие вопросы задают, какие интенты срабатывают, где пусто):

| Метрика | Источник |
|---|---|
| Всего запросов | `app.get /api/engine/stats` |
| Распределение по интентам | Логи engine |
| Top unanswered queries | `где score < threshold` |
| Coverage heatmap | Процесс × stage × intent + процент запросов |
| Feedback score | Лайки/дизлайки от пользователей |

---

## 7. План внедрения

| Фаза | Что делаем | Результат |
|---|---|---|
| **P0** | Rule-based classifier + поиск по entryPoints | MVP за 1 день |
| **P1** | Content resolver (карточки → блоки) | Ответы с контентом |
| **P2** | Векторный поиск (эмбеддинги) | Семантические match'и |
| **P3** | Feedback loop | Самообучение |
| **P4** | ML-классификатор | Точность >90% |

---

## 8. Глубинная роль `zones.blocks` — фундамент контента

### 8.1. Что такое blocks сейчас

Каждый процесс содержит `cards[]`, внутри которых `zones.blocks[]`. Это **атомарные единицы контента**.

**Текущее состояние (на 18 процессов):**

```
Всего блоков: ~86
Используемые типы: text, checklist, warning  (из 14 доступных в шаблоне)
Неиспользуемые: steps, faq, table, note, success, info, question, media,
                storehouse_action, verification, problem_card
```

Каждый блок — это **структурированный кусок инструкции**:

```json
{
  "type": "text",
  "title": "Проверка активности",
  "description": "Убедитесь, что установлен флаг «Активная» в заголовке заявки."
}
```

```json
{
  "type": "checklist",
  "items": [
    { "text": "Заявка активна", "checked": false },
    { "text": "Подразделение заполнено", "checked": false }
  ]
}
```

**Проблема:** blocks — это просто «куски текста с типом». Они не знают:
- К какому `stage` относятся
- Какой `intent` покрывают (info/howto/blocking/error)
- Для какой аудитории (новичок/эксперт)
- В каком формате их отдавать (текст/UI-действие/таблица)

### 8.2. Потенциал blocks — что это может быть

#### 8.2.1. Semantic blocks (блоки со смыслом)

Каждый блок маркируется интентом и этапом:

```json
{
  "type": "steps",
  "intent": "howto",
  "stage": "activate",
  "title": "Активация заявки",
  "steps": [
    { "id": "s1", "title": "Открыть заявку", "description": "Найти в списке" },
    { "id": "s2", "title": "Установить флаг", "description": "Поставить «Активная»" }
  ]
}
```

```json
{
  "type": "problem_card",
  "intent": "error",
  "stage": "process",
  "problemId": "problem-negative-stock",
  "title": "Отрицательный остаток",
  "symptoms": ["Красная подсветка", "Ошибка при списании"],
  "solution": "Пополнить остатки или удалить товар из заявки"
}
```

**Зачем:** engine может фильтровать blocks по `(stage, intent)` и возвращать **только релевантные** — ни одного лишнего куска текста.

#### 8.2.2. Action blocks (блоки-действия)

Блок, который UI может превратить в кнопку/ссылку:

```json
{
  "type": "storehouse_action",
  "intent": "howto",
  "action": "Провести документ",
  "details": "Активировать созданные накладные",
  "route": "/documents/invoices/activate",
  "params": { "ids": ["{invoiceId}"] }
}
```

**Зачем:** ответ engine может содержать не только текст, но и **интерактивную кнопку**, ведущую прямо в нужный раздел StoreHouse.

#### 8.2.3. Multi-format blocks (адаптивный вывод)

Один блок — несколько форматов:

```json
{
  "type": "text",
  "intent": "info",
  "title": "Активация заявки",
  "short": "Флаг «Активная» в заголовке",          // для быстрых ответов
  "full": "Убедитесь, что установлен флаг «Активная» в заголовке заявки. Только активные заявки подлежат обработке.",  // для развёрнутых
  "tooltip": "Активация разрешает списание",        // для подсказок
  "image": "https://docs.rkeeper.ru/img/activate.png"
}
```

**Зачем:** engine выбирает формат под контекст — быстрый ответ в чате vs полная инструкция в документации.

#### 8.2.4. Conditional blocks (условный показ)

Блок виден только при определённых условиях:

```json
{
  "type": "warning",
  "intent": "blocking",
  "condition": "request.status === 'inactive'",
  "title": "Заявка не активна",
  "description": "Активируйте заявку перед обработкой"
}
```

**Зачем:** engine учитывает состояние системы пользователя и показывает только релевантные предупреждения.

#### 8.2.5. Composite blocks (сборные блоки)

Блок, собирающий другие блоки по правилам:

```json
{
  "type": "composite",
  "intent": "howto",
  "strategy": "ordered",
  "blocks": ["block-activate-step1", "block-activate-step2", "block-activate-warning"]
}
```

**Зачем:** динамическая сборка ответа из переиспользуемых фрагментов.

### 8.3. Как engine использует blocks

```
POST /api/engine/ask
  ↓
classify("почему не списывается товар") → intent: "error"
  ↓
matchStage("почему не списывается товар", "error")
  → process: "обработка-заявок", stage: "process"
  ↓
resolveContent("обработка-заявок", "process", "error")
  → фильтрует б locks по { stage: "process", intent: "error" }
  → возвращает:
    - problem_card: "Отрицательный остаток"
    - faq: "Почему не формируется накладная?"
  ↓
formatResponse(blocks)
  → пользователь видит только проблему и её решение
```

**Ключевой принцип:** blocks — это не статичный текст, а **семантические единицы**, которые engine собирает и компонует под конкретный вопрос.

### 8.4. Расширяемость blocks

| Сценарий | Как blocks это поддерживают |
|---|---|
| Новый тип контента (видео, GIF) | Добавить тип `media` — уже есть в шаблоне |
| Новый интент | Добавить `intent` в схему блока |
| Локализация | Добавить `i18n` в блок |
| A/B тестирование | Добавить `variant` в блок (control/test) |
| Персонализация | Добавить `audience: beginner/expert/admin` в блок |
| Версионирование контента | Добавить `version` в блок |
| Интеграция с UI | `storehouse_action` уже содержит route + params |
| AI-генерация | Блоки размеченные по intent питают тренировку модели |

### 8.5. Что нужно сделать с блоками прямо сейчас

**Минимальное (P0):**
1. Добавить `intent` в блоки существующих процессов (автоматически, по контексту карточки)
2. Научить engine фильтровать blocks по `intent`

**Среднее (P1):**
3. Добавить `stageId` в карточки
4. Использовать все 14 типов блоков (не только text/checklist/warning)
5. `storehouse_action` блоки — для прямых действий в UI

**Максимальное (P2+):**
6. Composite blocks — переиспользование
7. Conditional blocks — умный показ
8. Адаптивный формат (short/full/tooltip)

### 8.6. Связка: entryPoints → blocks

Сейчас entry points ведут к stage. Blocks ведут в никуда.

**Цель:** entry point → stage → intent → blocks:

```
entryPoint { intent: "error", query: "почему не списывается", stage: "process" }
  ↓
stage "process"
  ↓
card.stageId === "process"
  ↓
block.intent === "error" && block.stage === "process"
  ↓
problem_card, faq, warning — только то, что нужно
```

---

## 9. Открытые вопросы

### Вопрос 1: Как связать card ↔ stage?

Сейчас `cards[]` не знают, к какому `flow.stage` относятся. Entry points знают stage, но blocks — нет.

**Варианты:**
- (a) Добавить `stageId` на карточку: `cards[].stage = "process"`
- (b) Маркировать каждый блок: `blocks[].stage = "process"`
- (c) Не связывать — отдавать все карточки процесса, пусть клиент фильтрует

### Вопрос 2: Intent Classifier — где живёт?

- (a) На бэкенде (Node.js) — Rule-based + простой TF-IDF
- (b) На клиенте (JS в дашборде) — для демо/теста
- (c) Внешний AI (LLM) — точнее, но дороже и медленнее

### Вопрос 3: Что возвращать при блокировке?

Если intent = `blocking`, пользователь не может выполнить действие. Что показать:
- (a) Только `blockingConditions` (предусловия)
- (b) `blockingConditions` + как исправить (checklist)
- (c) `blockingConditions` + ссылку на предыдущий stage

### Вопрос 4: Как обрабатывать мульти-интентные запросы?

> «как создать заявку и почему не активируется»

Два интента: `howto` + `blocking`. Ответ:
- (a) Выбрать один (most confident)
- (b) Разделить запрос, ответить по обоим
- (c) Определить primary intent, secondary — дополнительно

### Вопрос 5: Нужен ли контекст сессии?

Пользователь спрашивает:
1. «как создать заявку» → howto
2. «а что там с активацией» → следующий вопрос зависит от предыдущего контекста

Нужна сессия (sessionId + conversation history)?

### Вопрос 6: Как питать engine контентом?

Сейчас `cards[]` — это H2-секции из MD. Они не размечены по intent. Чтобы engine возвращал **релевантные** блоки, нужно:
- (a) Разметить blocks вручную (intent per block)
- (b) Сопоставить секции по семантике (авто)
- (c) Пока отдавать всё и фильтровать на клиенте

### Вопрос 7: Обратная связь — где хранить?

- (a) В памяти (Map) — теряется при рестарте
- (b) В JSON-файл (логи) — просто, но не масштабируется
- (c) SQLite / LevelDB — лёгкая БД под Node.js

### Вопрос 8: Intent на блок — где проставлять?

Если blocks должны знать свой intent (info/howto/blocking/error), откуда брать разметку?
- (a) Из build-скрипта — автоматом, по заголовку H2-секции (сейчас блок — это секция из MD)
- (b) Вручную — при редактировании JSON процесса
- (c) Через AI-классификатор — прогнать все blocks через model, проставить intent post-factum

### Вопрос 9: Как быть с блоками, которые покрывают несколько интентов?

Например, `checklist` может быть одновременно и howto («что сделать»), и blocking («что проверить»).
- (a) Массив интентов: `intents: ["howto", "blocking"]`
- (b) Primary intent + fallback
- (c) Не маркировать такие блоки — engine пусть сам решает по контексту

### Вопрос 10: Как проектировать новые блоки?

Нужен ли дизайн-процесс для типов блоков?
- (a) Адженли — любой новый type утверждается через шаблон JSON
- (b) Свободно — engine умеет обрабатывать любой type, неизвестные type игнорирует
- (c) Schema-first — все типы блоков в JSON Schema, валидация при сборке

---

## 10. Предложения агенту

### Предложение 1: Начать с P0 — rule-based engine

```javascript
// intentClassifier.js
const RULES = [
  { intent: 'info',     patterns: [/что такое/i, /что значит/i, /определение/i, /назначение/i] },
  { intent: 'howto',    patterns: [/как/i, /созда(ть|й)/i, /сделать/i, /заполнить/i, /списать/i] },
  { intent: 'blocking', patterns: [/не могу/i, /не (работает|получается)/i, /почему не/i] },
  { intent: 'error',    patterns: [/ошибк/i, /не списывается/i, /проблем/i, /красн/i] }
];

function classify(query) {
  for (const rule of RULES) {
    if (rule.patterns.some(p => p.test(query))) return rule.intent;
  }
  return 'info'; // default
}
```

### Предложение 2: API endpoint + дашборд-виджет

- `POST /api/engine/ask` — основной endpoint
- Дашборд: раздел «🔍 Engine: тест поиска» с формой ввода и выводом

### Предложение 3: Content resolver по stageId

Добавить `stageId` в первую карточку каждого процесса (автоматически, по индексу карточки ≈ порядку stage).

---

## 11. Что дальше

1. Утвердить архитектуру engine (P0 – P4)
2. Выбрать вариант intent classification (rule-based / ML / LLM)
3. Решить, как связывать cards ↔ stages
4. Решить, как маркировать blocks интентами (авто / вручную / AI)
5. Реализовать P0: rule-based + поиск по entryPoints
6. Добавить виджет engine в дашборд
7. Собрать feedback, итеративно улучшать
