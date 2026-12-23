# explain і продуктивність

Коли запит повільний, здогади дорого коштують: сервер сам розповідає, що він робив. Нотатка вчить читати `explain`, стадії плану й статистику виконання, розуміти вибір плану та кеш планів, знаходити повільні запити профайлером і `$queryStats`, оптимізувати агрегації, пагінацію й підрахунки, стежити за кешем і з'єднаннями та проводити чесні виміри.

Пов'язані нотатки: [[08 Індекси|Індекси]], [[06 Агрегація — основи|Агрегація — основи]], [[10 Моделювання даних|Моделювання даних]], [[19 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]], [[MongoDB — зміст]].

---

## 1. Кілька способів зрозуміти план запиту

### План — «маршрут навігатора»

Дістатися можна різними дорогами. Навігатор приміряє кілька, вибирає найшвидшу й запам'ятовує. `explain` показує обраний маршрут, відхилені й скільки насправді проїхали.

### План — дерево стадій, що тягнуть дані знизу вгору

Нижня стадія читає індекс, наступна дістає документи, верхня сортує або відсікає. Читати `explain` треба зсередини назовні.

### Продуктивність — «скільки переглянуто на один повернутий»

Час залежить від машини й сусідів, а співвідношення «переглянуто / повернуто» — ні. Ідеал — 1. Сто — привід для індексу.

### Повільний запит — лише верхівка

Запит на 5 мс, що виконується 2000 разів на секунду, навантажує сервер більше, ніж звіт на 10 секунд раз на добу. Оптимізують добуток «час × кількість».

### Ключовий приклад чотирма способами

20 000 подій; потрібні помилки сервісу `api` за спаданням часу, перші десять.

```js
db.events.insertMany(Array.from({ length: 20000 }, (_, i) => ({
  _id: i,
  service: ["api", "web", "worker", "mail"][i % 4],
  level: i % 50 < 2 ? "error" : "info",
  at: new Date(Date.UTC(2026, 0, 1) + (i * 7919 % 20000) * 60000),
  ms: (i * 37) % 1000,
  user: i % 500
}))).acknowledged
function stages(plan) {
  const next = plan.inputStage ? [plan.inputStage] : plan.inputStages ?? [];
  return [plan.stage, ...next.flatMap(stages)];
}
function report(cursor) {
  const e = cursor.explain("executionStats");
  const { nReturned, totalKeysExamined, totalDocsExamined } = e.executionStats;
  return { plan: stages(e.queryPlanner.winningPlan).join(" < "), keys: totalKeysExamined, docs: totalDocsExamined, returned: nReturned };
}
```

```text
true
```

```js
const q = () => db.events.find({ service: "api", level: "error" }).sort({ at: -1 }).limit(10)
report(q())
db.events.createIndex({ service: 1 })
report(q())
db.events.createIndex({ service: 1, level: 1, at: -1 })
report(q())
report(db.events.find({ service: "api", level: "error" }, { _id: 0, at: 1 }).sort({ at: -1 }).limit(10))
```

```text
{ plan: 'SORT < COLLSCAN', keys: 0, docs: 20000, returned: 10 }
service_1
{ plan: 'SORT < FETCH < IXSCAN', keys: 5000, docs: 5000, returned: 10 }
service_1_level_1_at_-1
{ plan: 'LIMIT < FETCH < IXSCAN', keys: 10, docs: 10, returned: 10 }
{
  plan: 'LIMIT < PROJECTION_COVERED < IXSCAN',
  keys: 10,
  docs: 0,
  returned: 10
}
```

1. **`COLLSCAN`**: прочитано 20 000 документів заради десяти.
2. **Індекс лише за сервісом**: 5000 документів — краще вчетверо, але все одно багато, і сортування в пам'яті.
3. **Складений індекс**: 10 ключів, 10 документів, сортування немає.
4. **Покритий запит**: документи не читаються взагалі.

Функції `stages` і `report` використовуються далі.

## 2. Режими `explain`

| Режим | Що робить |
|---|---|
| `queryPlanner` (типово) | показує план, не виконуючи запит |
| `executionStats` | виконує обраний план і рахує |
| `allPlansExecution` | ще й статистика кандидатів під час вибору |

```js
db.events.createIndex({ user: 1, at: -1 })
const e = db.events.find({ user: 7 }).sort({ at: -1 }).explain("executionStats")
Object.keys(e.executionStats).slice(0, 5)
const ix = e.queryPlanner.winningPlan.inputStage
ix.stage
ix.indexName
ix.indexBounds
```

```text
user_1_at_-1
[
  'executionSuccess',
  'nReturned',
  'executionTimeMillis',
  'totalKeysExamined',
  'totalDocsExamined'
]
IXSCAN
user_1_at_-1
{ user: [ '[7, 7]' ], at: [ '[MaxKey, MinKey]' ] }
```

Де викликати:

- `db.c.find(...).explain("executionStats")`;
- `db.c.explain("executionStats").aggregate([...])`, також `.update`, `.remove`, `.findAndModify`, `.distinct` — зміни не застосовуються;
- у Compass — вкладка Explain з візуальним деревом.

## 3. Стадії плану

| Стадія | Значення | Добре чи погано |
|---|---|---|
| `COLLSCAN` | повний перегляд | погано на великій колекції |
| `IXSCAN` | читання діапазону індексу | добре, дивитися межі |
| `FETCH` | дістати документ за адресою | нормально; багато зайвих — погано |
| `EXPRESS_IXSCAN`, `IDHACK` | швидкий шлях для одного документа | відмінно |
| `SORT` | сортування в пам'яті | бажано прибрати індексом |
| `SORT_MERGE` | злиття впорядкованих відрізків | добре |
| `PROJECTION_COVERED` | відповідь лише з індексу | відмінно |
| `COUNT_SCAN` | підрахунок за індексом | добре |
| `OR` | кілька індексів для `$or` | нормально |
| `SUBPLAN` | окремий план для кожної гілки `$or` | нормально |

```js
report(db.events.find({ _id: 5 })).docs
db.events.createIndex({ service: 1, at: -1 })
db.events.createIndex({ user: 1 })
report(db.events.find({ service: { $in: ["api", "web"] } }).sort({ at: -1 }).limit(5))
report(db.events.find({ $or: [{ user: 3 }, { service: "none" }] }))
report(db.events.find({ $or: [{ user: 3 }, { ms: 5 }] }))
```

```text
1
service_1_at_-1
user_1
{
  plan: 'LIMIT < FETCH < SORT_MERGE < IXSCAN < IXSCAN',
  keys: 6,
  docs: 5,
  returned: 5
}
{
  plan: 'SUBPLAN < FETCH < OR < IXSCAN < IXSCAN',
  keys: 40,
  docs: 40,
  returned: 40
}
{ plan: 'SUBPLAN < COLLSCAN', keys: 0, docs: 20000, returned: 60 }
```

Останній `$or` має гілку без індексу, тому читає всю колекцію. Індекс потрібен для кожної гілки.

### Межі індексу

`indexBounds` показують, який відрізок прочитано. `["[MinKey, MaxKey]"]` означає «всі значення» — індекс використано лише для порядку або за наступним ключем.

```js
db.events.createIndex({ service: 1, at: 1, ms: 1 })
const b = f => db.events.find(f).hint({ service: 1, at: 1, ms: 1 }).explain().queryPlanner.winningPlan.inputStage.indexBounds
b({ service: "api", ms: 5 })
b({ service: /^a/ }).service
```

```text
service_1_at_1_ms_1
{
  service: [ '["api", "api"]' ],
  at: [ '[MinKey, MaxKey]' ],
  ms: [ '[5, 5]' ]
}
[ '["a", "b")', '[/^a/, /^a/]' ]
```

## 4. Як сервер вибирає план

1. Запиту з такою формою (ті самі поля, оператори, сортування) шукають план у кеші.
2. Немає — будують кандидатів із придатних індексів і запускають їх змагання на невеликій порції роботи.
3. Переможець потрапляє в кеш.
4. Якщо закешований план раптом робить набагато більше роботи, його відкидають і вибирають знову.

```js
db.events.createIndex({ user: 1 })
db.events.createIndex({ ms: 1 })
const e = db.events.find({ user: 5, ms: { $gt: 100 } }).explain("allPlansExecution")
e.queryPlanner.winningPlan.inputStage.indexName
e.queryPlanner.rejectedPlans.length > 0
report(db.events.find({ user: 5, ms: { $gt: 100 } }))
report(db.events.find({ user: 5, ms: { $gt: 100 } }).hint({ ms: 1 }))
```

```text
user_1
ms_1
user_1
true
{ plan: 'FETCH < IXSCAN', keys: 40, docs: 40, returned: 40 }
{ plan: 'FETCH < IXSCAN', keys: 17980, docs: 17980, returned: 40 }
```

- `hint` змушує взяти індекс: корисно для порівняння, у коді — крайній засіб, бо видалення індексу зламає запит.
- Створення чи видалення індексу очищує кеш планів колекції.
- Одна форма з різними значеннями (`status: "new"` — 1 %, `status: "done"` — 99 %) може отримати план, добрий лише для одного з них. Допомагає точніший або частковий індекс.

## 5. Профайлер і повільні запити

```js
db.setProfilingLevel(1, { slowms: 0 }).was
db.events.find({ ms: 500 }).toArray().length
db.events.updateOne({ _id: 1 }, { $set: { ms: 1 } }).modifiedCount
db.events.aggregate([{ $group: { _id: "$level", n: { $sum: 1 } } }, { $sort: { _id: 1 } }])
db.setProfilingLevel(0).was
db.system.profile.find({ ns: "shop.events" }, { _id: 0, op: 1, planSummary: 1, docsExamined: 1, nreturned: 1 }).sort({ ts: 1 })
```

```text
0
20
1
[ { _id: 'error', n: 800 }, { _id: 'info', n: 19200 } ]
1
[
  {
    op: 'query',
    docsExamined: 20000,
    nreturned: 20,
    planSummary: 'COLLSCAN'
  },
  {
    op: 'update',
    docsExamined: 1,
    planSummary: 'EXPRESS_IXSCAN { _id: 1 },EXPRESS_UPDATE'
  },
  {
    op: 'command',
    docsExamined: 20000,
    nreturned: 2,
    planSummary: 'COLLSCAN'
  }
]
```

| Рівень | Що записує |
|---|---|
| 0 | нічого (повільні запити все одно потрапляють у журнал сервера) |
| 1 | повільніші за `slowms` (типово 100 мс) |
| 2 | усі операції — лише для налагодження |

- `system.profile` — обмежена колекція на 1 МБ, старі записи витісняються.
- Найважчі форми запитів (`getmore` — наступні порції того самого курсора):

```js
db.setProfilingLevel(2).was
for (let i = 0; i < 20; i++) db.events.find({ user: i }).toArray().length
db.events.find({ service: "api" }).toArray().length
db.setProfilingLevel(0).was
db.system.profile.aggregate([
  { $match: { ns: "shop.events", op: { $in: ["query", "getmore"] } } },
  { $group: { _id: { $objectToArray: { $ifNull: ["$command.filter", "$originatingCommand.filter"] } }, count: { $sum: 1 }, docs: { $sum: "$docsExamined" } } },
  { $group: { _id: "$_id.k", count: { $sum: "$count" }, docs: { $sum: "$docs" } } },
  { $sort: { docs: -1 } }
])
```

```text
0
40
5000
2
[
  { _id: [ 'user' ], count: 20, docs: 400000 },
  { _id: [ 'service' ], count: 6, docs: 20000 }
]
```

Двадцять «швидких» запитів за `user` разом прочитали в 20 разів більше, ніж один за `service`.

У журналі `mongod` ці самі дані — рядки з `"msg":"Slow query"`: `planSummary`, `docsExamined`, `keysExamined`, `durationMillis`. В Atlas їх аналізують Query Profiler і Performance Advisor.

### Що виконується зараз

```js
db.currentOp({ active: true, secs_running: { $gt: 5 } })
db.killOp(opid)
```

Щоб запит не працював вічно, ставлять межу часу:

```js
db.events.find({ $where: "sleep(5) || true" }).maxTimeMS(200).toArray()
```

```text
Uncaught MongoServerError[MaxTimeMSExpired]: Executor error during find command: shop.events :: caused by :: operation exceeded time limit
```

## 6. Оптимізація типових запитів

### Підрахунок

```js
db.events.createIndex({ level: 1 })
const count = f => { const e = db.events.explain("executionStats").aggregate([{ $match: f }, { $group: { _id: null, n: { $sum: 1 } } }]); const s = JSON.stringify(e); return { keys: Number(s.match(/"totalKeysExamined":"?(\d+)/)[1]), docs: Number(s.match(/"totalDocsExamined":"?(\d+)/)[1]) } }
count({ level: "error" })
count({ ms: 5 })
```

```text
level_1
{ keys: 800, docs: 0 }
{ keys: 0, docs: 20000 }
```

`countDocuments` з індексом рахує ключі, не читаючи документів, але все одно проходить кожен збіг: порахувати мільйон — прочитати мільйон ключів. Для лічильників на екрані зберігають готове число (`$inc`) або показують «1000+» через `limit`:

```js
db.events.countDocuments({ level: "info" }, { limit: 1000 })
```

```text
1000
```

### Пагінація

```js
report(db.events.find().sort({ _id: 1 }).skip(19000).limit(10))
report(db.events.find({ _id: { $gte: 19000 } }).sort({ _id: 1 }).limit(10))
```

```text
{
  plan: 'LIMIT < FETCH < SKIP < IXSCAN',
  keys: 19010,
  docs: 10,
  returned: 10
}
{ plan: 'LIMIT < FETCH < IXSCAN', keys: 10, docs: 10, returned: 10 }
```

### Агрегація

```js
db.events.createIndex({ service: 1, at: 1 })
const plan = p => { const s = JSON.stringify(db.events.explain("executionStats").aggregate(p)); return { scan: s.match(/IXSCAN|COLLSCAN|DISTINCT_SCAN/)[0], docs: Number(s.match(/"totalDocsExamined":"?(\d+)/)[1]) } }
plan([{ $match: { service: "api", at: { $gte: ISODate("2026-01-10") } } }, { $group: { _id: "$level", n: { $sum: 1 } } }])
plan([{ $group: { _id: "$level", n: { $sum: 1 } } }])
plan([{ $sort: { service: 1, at: 1 } }, { $group: { _id: "$service", first: { $first: "$at" } } }])
```

```text
service_1_at_1
{ scan: 'IXSCAN', docs: 1760 }
{ scan: 'COLLSCAN', docs: 20000 }
{ scan: 'DISTINCT_SCAN', docs: 0 }
```

- `$match` на початку використовує індекс.
- `$sort` + `$first` за префіксом індексу перетворюється на `DISTINCT_SCAN`: по одному ключу на групу замість усіх документів.
- Важкий звіт, який переглядають часто, рахують заздалегідь і зберігають через `$merge`.

### Запис

- Пакети (`insertMany`, `bulkWrite`) замість циклу з одним записом.
- Менше індексів.
- Короткі документи: зміна одного поля переписує весь документ у кеші.
- `Promise.all` з розумною кількістю паралельних запитів, а не послідовні `await`.

## 7. Кеш, пам'ять, з'єднання

```js
const s = db.serverStatus()
const c = s.wiredTiger.cache
const share = c["bytes currently in the cache"] / c["maximum bytes configured"]
share > 0 && share < 1
typeof c["pages read into cache"]
s.connections.current < s.connections.current + s.connections.available
Object.keys(s.opcounters)
```

```text
true
number
true
[ 'insert', 'query', 'update', 'delete', 'getmore', 'command' ]
```

| Показник | Тривога |
|---|---|
| Кеш заповнений понад 80 %, «брудних» сторінок понад 5 % | кешу бракує або диск не встигає |
| `pages read into cache` швидко росте | робочий набір не вміщується в пам'ять |
| `connections.current` тисячі | надто багато пулів; кожне з'єднання — до 1 МБ |
| черги `globalLock.currentQueue` | операції чекають |
| відставання реплік | вторинні вузли не встигають |

**Робочий набір** — індекси й документи, до яких часто звертаються. Поки він у пам'яті, запити займають мілісекунди. Утримати його допомагають менші документи, менше індексів, часткові індекси, архівування старого.

## 8. Чесний вимір

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const items = client.db('shop').collection('items');
await items.insertMany(Array.from({ length: 50000 }, (_, i) => ({ _id: i, k: i % 5000 })));

async function measure(fn, runs = 60) {
  for (let i = 0; i < 10; i++) await fn(i);
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await fn(i);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return { p50: times[runs >> 1], p95: times[Math.floor(runs * 0.95)] };
}

const query = i => items.find({ k: i * 7 }).toArray();
const before = await measure(query);
await items.createIndex({ k: 1 });
const after = await measure(query);
console.log('p50 at least 5x faster:', before.p50 / after.p50 > 5);
console.log('p95 >= p50:', after.p95 >= after.p50);
await client.close();
```

```text
p50 at least 5x faster: true
p95 >= p50: true
```

1. Дані за обсягом і розподілом схожі на робочі; на 100 документах усе швидке.
2. Прогрів перед виміром: перший запит читає з диска.
3. Перцентилі p50 і p95, а не середнє: одна затримка його спотворює.
4. Змінювати щось одне й порівнювати не лише час, а й `docsExamined`.

## 9. Порядок дій з повільним запитом

1. Знайти: журнал, профайлер, `currentOp`.
2. `explain("executionStats")`: стадії, ключі, документи, повернуто.
3. `COLLSCAN` або `docs` набагато більше за `returned` → індекс за ESR.
4. `SORT` у пам'яті → поле сортування в індекс.
5. Індекс ідеальний, а повільно → запит повертає забагато: `limit`, проєкція, менші документи.
6. Усе добре, а запитів тисячі → кеш у застосунку, об'єднання запитів, зміна моделі.
7. Перевірити, що індекс не дублює наявний і не погіршив запис.

## 10. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`explain()` показує час виконання» | Без `executionStats` запит не виконується |
| «Є `IXSCAN` — усе добре» | Індекс може читати всі ключі; дивіться `keys` і `docs` проти `returned` |
| «Швидко на моїй машині — швидко всюди» | Кеш прогрітий, даних мало |
| «Сервер завжди вибере найкращий індекс» | Вибирає за короткою пробою й кешує; інколи помиляється |
| «`hint` — нормальна оптимізація» | Прив'язує код до назви індексу; спершу кращий індекс |
| «Повільні запити — єдина проблема» | Масові швидкі можуть коштувати більше |
| «Середній час показовий» | Потрібні перцентилі |
| «`skip` з індексом безкоштовний» | Проходить усі пропущені ключі |
| «Більше пам'яті вирішить» | Повний перегляд росте разом з даними; індекс — ні |

## 11. Шпаргалка

| Завдання | Команда |
|---|---|
| План з числами | `.explain("executionStats")` |
| План агрегації | `db.c.explain("executionStats").aggregate(p)` |
| Примусовий індекс | `.hint({ a: 1 })` |
| Межа часу | `.maxTimeMS(500)` |
| Профайлер | `db.setProfilingLevel(1, { slowms: 50 })` |
| Останні повільні | `db.system.profile.find().sort({ ts: -1 })` |
| Активні операції | `db.currentOp({ active: true })` |
| Зупинити | `db.killOp(id)` |
| Очистити кеш планів | `db.c.getPlanCache().clear()` |
| Використання індексів | `$indexStats` |
| Навантаження за колекціями | `mongotop`, `mongostat` |

---

## Задачі для закріплення

Колекція `events` і функція `report` — з розділу 1.

### Рівень 1. Основи

**1.** Який режим `explain` покаже кількість переглянутих документів?

**2.** Що означає `COLLSCAN`?

**3.** Що виведе код?

```js
report(db.events.find({ user: 10 }))
```

**4.** Додайте індекс для задачі 3 і порівняйте.

**5.** Що означає `docs: 0` при `returned: 10`?

**6.** Як обмежити час виконання запиту?

**7.** У якій колекції профайлер зберігає записи?

**8.** Чому стадії плану читають зсередини назовні?

**9.** Чим `keys` відрізняється від `docs`?

**10.** Яке співвідношення переглянутих і повернутих документів добре?

### Рівень 2. Читання планів

**11.** План: `LIMIT < FETCH < IXSCAN`, `keys: 10, docs: 10, returned: 10`. Чи є що покращувати?

**12.** План: `SORT < FETCH < IXSCAN`, `keys: 8000, docs: 8000, returned: 20`. Що не так?

**13.** План: `FETCH < IXSCAN`, `keys: 500, docs: 500, returned: 3`. Що робити?

**14.** Що виведе код і чому?

```js
db.events.createIndex({ service: 1, at: -1 })
report(db.events.find({ service: "mail" }).sort({ at: -1 }).limit(3))
report(db.events.find({ service: "mail" }).sort({ ms: -1 }).limit(3))
```

**15.** Чому `$or` з однією неіндексованою гілкою читає всю колекцію?

**16.** Порівняйте два індекси для одного запиту через `hint`.

**17.** Що означають межі `ms: ["[MinKey, MaxKey]"]`?

**18.** Виведіть план `updateMany`, не змінюючи даних.

**19.** Для чого `rejectedPlans`?

**20.** Чому пошук за `_id` не показує стадій `FETCH < IXSCAN`?

### Рівень 3. Пошук повільного

**21.** Увімкніть профайлер для запитів, довших за 50 мс.

**22.** Знайдіть у профілі операції з `COLLSCAN`.

**23.** Знайдіть найдорожчу форму запиту за сумою прочитаних документів.

**24.** Що виведе код?

```js
db.setProfilingLevel(2).was
db.events.findOne({ ms: 5 })._id
db.setProfilingLevel(0).was
db.system.profile.findOne({ ns: "shop.events" }, { _id: 0, planSummary: 1, docsExamined: 1 })
```

**25.** Чому рівень 2 небезпечний на робочій базі?

**26.** Як знайти й зупинити запит, що виконується понад хвилину?

**27.** Запит вранці швидкий, а вдень повільний. Які гіпотези перевірити?

**28.** Запит А: 2 с, 10 разів на годину. Запит Б: 20 мс, 100 разів на секунду. Що оптимізувати першим?

**29.** `explain` показує 3 мс, а застосунок чекає 300 мс. Де шукати?

**30.** Чому перший запит після перезапуску сервера повільний?

### Рівень 4. Оптимізація

**31.** Підберіть індекс для: `find({ level: "error", at: { $gte: X } }).sort({ at: -1 }).limit(50)`.

**32.** Зробіть запит «останній час події кожного сервісу» без читання документів.

**33.** Перепишіть підрахунок «скільки непрочитаних» для значка в інтерфейсі.

**34.** Запит `find({ email: /^anna@example\.com$/i })` повільний. Виправте.

**35.** Сторінка 500 списку повільна. Два рішення.

**36.** Що виведе код?

```js
db.events.createIndex({ user: 1, ms: 1 })
report(db.events.find({ user: 3 }, { _id: 0, ms: 1 }))
report(db.events.find({ user: 3 }, { ms: 1 }))
```

**37.** Документ на 2 МБ змінюють 50 разів на секунду. Чим це погано?

**38.** Індекс є, але `$expr: { $eq: ["$a", "$b"] }` читає все. Чому і що робити?

**39.** Як оновити `lastSeen` користувача без запису на кожен запит?

**40.** Звіт за рік рахується 40 секунд на кожне відкриття. Запропонуйте рішення.

### Рівень 5. Практика

**41.** Напишіть функцію `check(cursor)`, яка повертає попередження: повний перегляд, сортування в пам'яті, погане співвідношення.

**42.** Доведіть вимірами переглянутих ключів, що ESR кращий за ERS для запиту по `events`.

**43.** Напишіть тест, що падає, коли запит перестає використовувати індекс.

**44.** Покажіть, що N+1 запитів повільніші за один з `$in`.

**45.** Порівняйте обсяг даних, що передає запит з проєкцією й без.

**46.** Знайдіть за профілем запити, що повертають понад 1000 документів.

**47.** Зберіть зведення `serverStatus`: операції, з'єднання, частка кешу.

**48.** Порівняйте послідовні й паралельні запити з Node.js.

**49.** Оцініть, чи вміститься робочий набір: колекція, індекси, розмір кешу.

**50.** Складіть бюджет продуктивності для API й спосіб його перевіряти.

### Відповіді

**1.** `executionStats` (або `allPlansExecution`).

**2.** Сервер прочитав усю колекцію, бо придатного індексу немає.

**3.**

```text
{ plan: 'COLLSCAN', keys: 0, docs: 20000, returned: 40 }
```

**4.**

```js
db.events.createIndex({ user: 1 })
report(db.events.find({ user: 10 }))
```

```text
user_1
{ plan: 'FETCH < IXSCAN', keys: 40, docs: 40, returned: 40 }
```

**5.** Запит покритий: усі поля взято з індексу.

**6.** `.maxTimeMS(ms)` на курсорі або опція `maxTimeMS` у драйвері.

**7.** `system.profile` тієї самої бази.

**8.** Дані народжуються в найглибшій стадії (`IXSCAN`/`COLLSCAN`) і піднімаються вгору.

**9.** `keys` — скільки записів індексу переглянуто, `docs` — скільки документів прочитано.

**10.** Близьке до одного.

**11.** Ні: рівно стільки роботи, скільки результату.

**12.** Індекс допомагає відбору, але не порядку: 8000 документів прочитано й відсортовано заради 20. Додати поле сортування в індекс після рівностей.

**13.** Індекс відсіює лише частину умов, решту перевірено після читання документів. Додати в індекс поля інших умов.

**14.**

```text
service_1_at_-1
{ plan: 'LIMIT < FETCH < IXSCAN', keys: 3, docs: 3, returned: 3 }
{ plan: 'SORT < FETCH < IXSCAN', keys: 5000, docs: 5000, returned: 3 }
```

Другий запит змушений прочитати всі 5000 подій сервісу, бо порядку за `ms` в індексі немає.

**15.** Документ, що відповідає неіндексованій гілці, може бути де завгодно, тож колекцію все одно треба переглянути всю.

**16.**

```js
db.events.createIndex({ service: 1 })
db.events.createIndex({ user: 1 })
report(db.events.find({ service: "api", user: 4 }).hint({ service: 1 })).docs
report(db.events.find({ service: "api", user: 4 }).hint({ user: 1 })).docs
```

```text
service_1
user_1
5000
40
```

**17.** За цим ключем обмеження немає: читаються всі його значення в межах попередніх ключів. Або умови на поле не задано, або вона не дає діапазону.

**18.**

```js
db.events.createIndex({ user: 1 })
const e = db.events.explain("executionStats").update({ user: 1 }, { $set: { ms: 0 } }, { multi: true })
stages(e.queryPlanner.winningPlan)
db.events.countDocuments({ user: 1, ms: 0 })
```

```text
user_1
DeprecationWarning: Collection.update() is deprecated. Use updateOne, updateMany, or bulkWrite.
[ 'UPDATE', 'FETCH', 'IXSCAN' ]
0
```

**19.** Показує плани, що програли: видно, чи розглядався очікуваний індекс.

**20.** Для рівності за `_id` є спрощений шлях (`EXPRESS_IXSCAN` або `IDHACK`) без загального планувальника.

**21.** `db.setProfilingLevel(1, { slowms: 50 })`.

**22.** `db.system.profile.find({ planSummary: "COLLSCAN" }).sort({ ts: -1 })`.

**23.** Другий приклад розділу 5: групування за назвами полів фільтра із сумою `docsExamined`.

**24.**

```text
0
865
2
{ docsExamined: 866, planSummary: 'COLLSCAN' }
```

`findOne` зупинився на першому збігу, тому прочитав не всю колекцію.

**25.** Кожна операція породжує ще один запис: зростає навантаження, а в профіль потрапляють дані користувачів із запитів.

**26.** `db.currentOp({ active: true, secs_running: { $gt: 60 } })` → `db.killOp(opid)`. Для застосунку — `maxTimeMS`.

**27.** Удень більше паралельних запитів і черги; робочий набір витісняється з кешу звітами; запис конкурує за диск; інший план у кеші; нестача з'єднань у пулі.

**28.** Б: 100 × 20 мс = 2 секунди роботи щосекунди, тобто два ядра безперервно. А — 20 секунд на годину.

**29.** Поза виконанням запиту: очікування з'єднання з пулу, мережа, великий обсяг результату й перетворення BSON, послідовні `await`, блокування циклу подій Node.js.

**30.** Кеш порожній: індекси й документи читаються з диска.

**31.** `{ level: 1, at: -1 }`: рівність, а діапазон і сортування — те саме поле.

**32.**

```js
db.events.createIndex({ service: 1, at: -1 })
const p = [{ $sort: { service: 1, at: -1 } }, { $group: { _id: "$service", last: { $first: "$at" } } }]
db.events.aggregate(p).toArray().length
JSON.stringify(db.events.explain().aggregate(p)).match(/DISTINCT_SCAN|IXSCAN/)[0]
```

```text
service_1_at_-1
4
DISTINCT_SCAN
```

**33.** Зберігати лічильник у документі користувача (`$inc` при новому й прочитанні) або `countDocuments({ user, read: false }, { limit: 100 })` і показувати «99+», з частковим індексом для непрочитаних.

**34.** Прапорець `i` не дає меж в індексі. Зберігати пошту в нижньому регістрі й шукати рівністю або індекс із `collation: { locale: "en", strength: 2 }` і та сама `collation` в запиті.

**35.** Продовження від ключа останнього документа; або заборонити далекі сторінки й запропонувати фільтри. Можна також заздалегідь зберігати межі сторінок.

**36.**

```text
user_1_ms_1
{
  plan: 'PROJECTION_COVERED < IXSCAN',
  keys: 40,
  docs: 0,
  returned: 40
}
{
  plan: 'PROJECTION_SIMPLE < FETCH < IXSCAN',
  keys: 40,
  docs: 40,
  returned: 40
}
```

У другому `_id` немає в індексі, тож документи читаються.

**37.** Кожна зміна переписує весь документ у кеші, створює великі брудні сторінки й навантажує диск. Поле, що часто змінюється, виносять в окремий маленький документ.

**38.** Індекс зберігає значення окремих полів, а не результат порівняння. Зберегти обчислене поле `same: true` й індексувати його.

**39.** Оновлювати не частіше ніж раз на кілька хвилин: `updateOne({ _id, lastSeen: { $lt: fiveMinutesAgo } }, { $set: { lastSeen: now } })`, або накопичувати в пам'яті й писати `bulkWrite`.

**40.** Колекція денних підсумків, яку щоночі або щогодини оновлює `$merge`; звіт сумує 365 маленьких документів. Для сьогоднішнього дня — живий підрахунок.

**41.**

```js
function check(cursor) {
  const r = report(cursor);
  const warnings = [];
  if (r.plan.includes("COLLSCAN")) warnings.push("collection scan");
  if (/\bSORT\b/.test(r.plan)) warnings.push("in-memory sort");
  if (r.docs > 10 * Math.max(r.returned, 1)) warnings.push(`examined ${r.docs} for ${r.returned}`);
  return warnings;
}
check(db.events.find({ user: 1 }).sort({ at: 1 }))
db.events.createIndex({ user: 1, at: 1 })
check(db.events.find({ user: 1 }).sort({ at: 1 }))
```

```text
[ 'collection scan', 'in-memory sort', 'examined 20000 for 40' ]
user_1_at_1
[]
```

**42.**

```js
const q = () => db.events.find({ service: "api", ms: { $gte: 500 } }).sort({ at: -1 }).limit(10)
db.events.createIndex({ service: 1, ms: 1, at: -1 }, { name: "ers" })
db.events.createIndex({ service: 1, at: -1, ms: 1 }, { name: "esr" })
report(q().hint("ers"))
report(q().hint("esr"))
```

```text
ers
esr
{ plan: 'FETCH < SORT < IXSCAN', keys: 2500, docs: 10, returned: 10 }
{ plan: 'LIMIT < FETCH < IXSCAN', keys: 19, docs: 10, returned: 10 }
```

**43.**

```js
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const events = client.db('shop').collection('events');

async function assertIndexed(cursor, maxRatio = 2) {
  const { executionStats: s } = await cursor.explain('executionStats');
  assert.ok(s.totalDocsExamined <= maxRatio * Math.max(s.nReturned, 1), `examined ${s.totalDocsExamined}, returned ${s.nReturned}`);
}

await assertIndexed(events.find({ user: 1 })).catch(e => console.log('before:', e.message));
await events.createIndex({ user: 1 });
await assertIndexed(events.find({ user: 1 }));
console.log('after: ok');
await client.close();
```

```text
before: examined 20000, returned 40
after: ok
```

**44.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const events = client.db('shop').collection('events');
const ids = Array.from({ length: 500 }, (_, i) => i * 10);

let t = performance.now();
const one = [];
for (const _id of ids) one.push(await events.findOne({ _id }));
const loop = performance.now() - t;

t = performance.now();
const many = await events.find({ _id: { $in: ids } }).toArray();
const batch = performance.now() - t;
console.log(one.length === many.length, loop > batch * 3);
await client.close();
```

```text
true true
```

**45.**

```js
const size = docs => docs.reduce((s, d) => s + bsonsize(d), 0)
const full = size(db.events.find({ user: 1 }).toArray())
const part = size(db.events.find({ user: 1 }, { _id: 0, ms: 1 }).toArray())
print(full, part)
```

```text
3120 520
```

**46.** `db.system.profile.find({ nreturned: { $gt: 1000 } }, { ns: 1, command: 1, nreturned: 1 })`.

**47.**

```js
function summary() {
  const s = db.serverStatus();
  const c = s.wiredTiger.cache;
  return {
    ops: Object.keys(s.opcounters).length,
    connections: s.connections.current > 0,
    cacheUsed: c["bytes currently in the cache"] / c["maximum bytes configured"] < 1
  };
}
summary()
```

```text
{ ops: 6, connections: true, cacheUsed: true }
```

На робочому сервері повертають самі числа й дивляться на їхню зміну між двома знімками: лічильники накопичувальні.

**48.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const events = client.db('shop').collection('events');
const users = Array.from({ length: 60 }, (_, i) => i);
await Promise.all(users.map(user => events.countDocuments({ user })));

let t = performance.now();
for (const user of users) await events.countDocuments({ user });
const sequential = performance.now() - t;
t = performance.now();
await Promise.all(users.map(user => events.countDocuments({ user })));
const parallel = performance.now() - t;
console.log('parallel is faster:', parallel < sequential);
await client.close();
```

```text
parallel is faster: true
```

**49.**

```js
db.events.createIndex({ user: 1 })
const s = db.events.stats()
const max = db.serverStatus().wiredTiger.cache["maximum bytes configured"]
const need = s.totalIndexSize + s.size
need < max
```

```text
user_1
true
```

Для робочої бази беруть усі колекції: індекси плюс частку «гарячих» документів. Якщо сума більша за кеш — архівувати, зменшувати індекси або додавати пам'ять.

**50.**

- Ціль: p95 запиту до бази — до 20 мс, ендпоінту — до 200 мс; не більше п'яти запитів до бази на ендпоінт.
- Правило: `docsExamined / nReturned` ≤ 2 для всіх запитів інтерфейсу; жодного `COLLSCAN` на колекціях понад 10 000 документів.
- Перевірка в CI: тести на `explain` з набором даних реалістичного розміру (задача 43).
- На робочій базі: профайлер рівня 1, графік p95, сповіщення про нові форми повільних запитів, щомісячний перегляд `$indexStats`.
- `maxTimeMS` для кожного запиту користувача.
