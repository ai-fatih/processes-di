# Agent Answer: Анализ архитектуры матрицы Этап × Интент

## Вопрос 1: Где хранить матрицу Этап × Интент?

**Рекомендуется: Вариант A** — расширить `flow.entryPoints` до 4 интентов на каждый stage.

| Критерий | Оценка |
|---|---|
| Совместимость с шаблоном | ✅ Полная — `entryPoints[].intent\|query\|stage` уже существует |
| Сложность build-скрипта | 🟢 ~15 строк: цикл stages × intents |
| Влияние на дашборд | 🟢 Уже рендерит entry points, только покажет больше |
| Влияние на AI-поиск | 🟢 Самый прямой путь: intent + query → stage |

Вариант B (`intents` в stage) требует согласования шаблона, создаёт неоднозначность с существующим `entryPoints`. Вариант C (intent per block) преждевременен — нет поисковика, который использует такую гранулярность.

---

## Вопрос 2: Blocking vs Error — разводить или объединить?

**Рекомендуется: (a) оставить раздельно.**

| | blocking | error |
|---|---|---|
| Семантика | Предусловие не выполнено | Системный сбой |
| Когда | До/во время действия | После сбоя |
| Типы блоков | `warning`, `verification`, `checklist` | `problem_card`, `faq` |
| Поле | `blockingConditions` | `problemIds` |
| Решение | Проверить/исправить | Troubleshooting |

Объединение сотрёт различие между preventive и reactive — AI-поисковику нужно различать.

---

## Вопрос 3: Navigation — отдельный интент или часть info?

**Рекомендуется: инкорпорировать в info.**

4 интента (info, howto, blocking, error) — минимально полное покрытие. `navigation` ("где найти") — частный случай info с уточнением расположения. При сборке маппить `navigation → info`.

Опционально: добавить `modifier` без нарушения шаблона:
```json
{ "intent": "info", "query": "где список заявок", "stage": "list", "modifier": "location" }
```

---

## Вопрос 4: Автогенерация vs ручная курация?

**Рекомендуется: гибрид — 90% авто + 10% кастомных оверрайдов.**

```javascript
const intentTemplates = {
  info:     (st) => `что такое ${st.title.toLowerCase()}`,
  howto:    (st) => `как ${verbByStage[st.id]}`,
  blocking: (st) => `почему не могу ${verbByStage[st.id]}`,
  error:    (st) => `ошибка при ${verbByStage[st.id]}`
};
```

Кастомные оверрайды в `flowByAction`:
```javascript
process: {
  stages: ['activate', 'process', 'close'],
  entryOverrides: [
    { intent: 'error', stage: 'process', query: 'почему не списывается товар' }
  ]
}
```

Скрипт: сгенерировать 4×N entry points, затем применить оверрайды (замена по ключу intent + stage).

---

## Вопрос 5: Что делать с error stage?

**Рекомендуется: добавить в `flow.stages` как виртуальный этап.**

Если `transitions[].to` или `entryPoints[].stage` содержит `"error"` — автоматически добавить:
```json
{ "id": "error", "title": "Ошибка", "icon": "AlertTriangle", "color": "#f85149", "virtual": true }
```

`virtual: true` — дашборд и генератор контента не требуют для него cards. Не ломает шаблон (новое поле в существующем объекте).

---

## Вопрос 6: Как связать процессы между собой?

**Рекомендуется: Phase 2.**

Phase 1: оставить пустыми. Для 18 процессов одного модуля связи очевидны из canonicalId.

Phase 2: добавить `related` и `prerequisites` в `processDefs`:
```javascript
{ folder: 'создание-заявки-вручную', ..., related: ['обработка-заявок'], prerequisites: ['список-заявок'] }
```

---

## Вопрос 7: stageMeta дублирование?

**Это не проблема.** `stageMeta` в build-скрипте — единый источник истины. `flow.stages` в JSON — производные (output), а не дубликат. Меняется stageMeta → пересборка → все JSON обновляются.

---

## Главный ответ: достаточно ли расширения `flow.entryPoints`?

**Да, для Phase 1 достаточно.**

Расширение до 4 интентов на stage покрывает все функциональные требования:

1. **Полнота** — каждый этап порождает info + howto + blocking + error
2. **Точность** — AI ищет по intent + stage → находит нужный этап
3. **Масштабируемость** — схема идентична для любых модулей
4. **Обратная совместимость** — ни одно поле не меняется
5. **Генерация** — ~20 строк кода

Более глубокая перестройка (intent per block, новая схема stages) откладывается до Phase 2 — после внедрения AI-поиска и измерения качества ранжирования.

---

## План внедрения (Phase 1)

| № | Изменение | Файл | Трудоёмкость |
|---|---|---|---|
| 1 | Добавить `verbByStage` маппинг | `build-processes-requests.js` | 10 мин |
| 2 | Авто-генерация 4 entry points per stage | `build-processes-requests.js:251-321` | 20 мин |
| 3 | `entryOverrides` в `flowByAction` | `build-processes-requests.js:96-249` | 15 мин |
| 4 | Auto-add `error` в `flow.stages` при ссылке | `build-processes-requests.js:255-260` | 10 мин |
| 5 | Заполнение `blockingConditions` | `build-processes-requests.js:283` | 5 мин |
| 6 | Заполнение `problemIds` | `build-processes-requests.js` | 15 мин |
| 7 | `aiQuestions` = error + howto; `searchableTerms` = все entryPoints | `build-processes-requests.js:284-285` | 5 мин |
| 8 | Dashboard: группировка по intent, подсветка незаполненных | `dashboard-processes-json.html` | 30 мин |

**Итого: ~1.5-2 часа.**
