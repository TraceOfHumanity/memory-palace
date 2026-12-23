# EXPLAIN QUERY PLAN і продуктивність

План показує, що SQLite робитиме з запитом: де шукатиме, де читатиме все, де сортуватиме. Ця нотатка вчить читати плани, розуміти, чому планувальник помиляється, виправляти це статистикою й формою запиту та чесно міряти час.

Пов'язані нотатки: [[13 Індекси|Індекси]], [[06 З'єднання і підзапити у SQLite|З'єднання]], [[16 Журнал і WAL|Журнал і WAL]], [[17 Формат файлу і зберігання|Формат файлу]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти план

### Маршрут навігатора

Кінцева точка — ваш запит, маршрут — план. Навігатор вибирає за картою (статистикою); стара карта — поганий маршрут.

### Вкладені цикли словами

Кожен рядок `SCAN` чи `SEARCH` — цикл `for`. Нижчий рядок виконується стільки разів, скільки рядків дав вищий.

### Рахунок за роботу

Час ≈ прочитані сторінки + сортування. План показує статті витрат, а не суму.

### Програма для VDBE

`EXPLAIN QUERY PLAN` — короткий зміст, `EXPLAIN` — повний текст програми. Для щоденної роботи досить змісту.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE customers (id INTEGER PRIMARY KEY, city TEXT NOT NULL) STRICT;
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, status TEXT NOT NULL, total INTEGER NOT NULL, at INTEGER NOT NULL) STRICT;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000) INSERT INTO customers SELECT i, 'city' || (i % 50) FROM n;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60000) INSERT INTO orders SELECT i, i * 7 % 5000 + 1, iif(i % 20 = 0, 'new', 'paid'), i % 500, i FROM n;
```

```sql
EXPLAIN QUERY PLAN SELECT c.id, sum(o.total) FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.city = 'city7' GROUP BY c.id ORDER BY 2 DESC;
CREATE INDEX orders_customer ON orders (customer_id, total);
CREATE INDEX customers_city ON customers (city);
EXPLAIN QUERY PLAN SELECT c.id, sum(o.total) FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.city = 'city7' GROUP BY c.id ORDER BY 2 DESC;
```

```text
QUERY PLAN
|--SCAN o
|--SEARCH c USING INTEGER PRIMARY KEY (rowid=?)
|--USE TEMP B-TREE FOR GROUP BY
`--USE TEMP B-TREE FOR ORDER BY
QUERY PLAN
|--SEARCH c USING COVERING INDEX customers_city (city=?)
|--SEARCH o USING COVERING INDEX orders_customer (customer_id=?)
`--USE TEMP B-TREE FOR ORDER BY
```

1. **Маршрут**: з індексами шлях інший, запит той самий.
2. **Цикли**: 100 клієнтів міста, для кожного — пошук замовлень.
3. **Рахунок**: замість 60 000 замовлень — лише 1 200 записів індексу.
4. **Програма**: `COVERING` — до таблиці замовлень не звертаються.

## 2. Словник плану

| Рядок | Значення | Ставлення |
|---|---|---|
| `SCAN t` | прочитати всю таблицю | добре для малих і для звітів |
| `SCAN t USING COVERING INDEX i` | прочитати весь індекс | дешевше за таблицю |
| `SEARCH t USING INTEGER PRIMARY KEY (rowid=?)` | один рядок за номером | найкраще |
| `SEARCH t USING INDEX i (a=? AND b>?)` | частина індексу | у дужках — що саме звужує |
| `USE TEMP B-TREE FOR ORDER BY` | сортування | дорого на великих |
| `USE TEMP B-TREE FOR GROUP BY`, `DISTINCT` | групування в пам'яті | індекс прибирає |
| `AUTOMATIC COVERING INDEX` | тимчасовий індекс | створіть справжній |
| `CORRELATED SCALAR SUBQUERY` | підзапит на кожен рядок | нормально, якщо всередині `SEARCH` |
| `MATERIALIZE x` | підзапит обчислено окремо | раз |
| `CO-ROUTINE x` | підзапит віддає рядки на льоту | дешево |
| `BLOOM FILTER ON x` | швидке відсіювання | добре |
| `MULTI-INDEX OR` | кожна частина `OR` — своїм індексом | добре |

Чого план **не каже**: скільки рядків очікувалося й скільки було насправді. Для цього в консолі є статистика виконання:

```bash
sqlite3 a.db "CREATE TABLE t (id INTEGER PRIMARY KEY, k INTEGER)" "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000) INSERT INTO t SELECT i, i % 10 FROM n"
sqlite3 a.db ".stats on" "SELECT count(*) FROM t WHERE k = 3" | grep -E "Fullscan|Sort|Autoindex|Virtual Machine"
```

```text
Fullscan Steps:                      9999
Sort Operations:                     0
Autoindex Inserts:                   0
```

`Fullscan Steps` — рядки, прочитані повним проходом, `Sort Operations` — сортування, `Autoindex Inserts` — рядки тимчасового індексу. Ті самі лічильники є в C API, отже їх можна збирати й у застосунку.

## 3. Читання з'єднань

```sql
CREATE INDEX orders_customer ON orders (customer_id);
EXPLAIN QUERY PLAN SELECT c.city, o.total FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'new';
EXPLAIN QUERY PLAN SELECT id, (SELECT max(total) FROM orders WHERE customer_id = c.id) AS top FROM customers c;
```

```text
QUERY PLAN
|--SCAN o
`--SEARCH c USING INTEGER PRIMARY KEY (rowid=?)
QUERY PLAN
|--SCAN c
`--CORRELATED SCALAR SUBQUERY 1
   `--SEARCH orders USING INDEX orders_customer (customer_id=?)
```

Перший рядок — зовнішній цикл. Запитуйте: скільки рядків він дасть і чи має внутрішній `SEARCH`. Внутрішній `SCAN` під зовнішнім `SCAN` — множення розмірів, головна причина «запит завис».

## 4. Статистика: ANALYZE

Без статистики планувальник вважає, що кожна рівність за індексом дає близько десяти рядків. `ANALYZE` записує справжні числа:

```sql
CREATE INDEX orders_customer ON orders (customer_id);
CREATE INDEX orders_status ON orders (status);
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE status = 'paid' AND customer_id = 5;
ANALYZE;
SELECT tbl, idx, stat FROM sqlite_stat1 WHERE tbl = 'orders' ORDER BY idx;
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE status = 'paid' AND customer_id = 5;
```

```text
QUERY PLAN
`--SEARCH orders USING INDEX orders_customer (customer_id=?)
╭────────┬─────────────────┬─────────────╮
│  tbl   │       idx       │    stat     │
╞════════╪═════════════════╪═════════════╡
│ orders │ orders_customer │ 60000 12    │
│ orders │ orders_status   │ 60000 30000 │
╰────────┴─────────────────┴─────────────╯
QUERY PLAN
`--SEARCH orders USING INDEX orders_customer (customer_id=?)
```

`60000 12` — 60 000 рядків, у середньому 12 на одне значення `customer_id`. Для `status` — 30 000: індекс майже марний. Без цих чисел обидва індекси здавалися однаковими, і вдалий вибір був випадковим.

Статистика каже про **середнє**, а не про перекіс: `new` рідкісний, `paid` масовий, планувальник бачить однакове. Частковий індекс вирішує це краще за будь-які підказки.

### PRAGMA optimize

```sql
CREATE INDEX orders_customer ON orders (customer_id);
PRAGMA optimize = 0x10002;
SELECT count(*) AS stat_rows FROM sqlite_stat1;
```

```text
╭──────────╮
│ optimize │
╘══════════╛
╭───────────╮
│ stat_rows │
╞═══════════╡
│         2 │
╰───────────╯
```

- Довгоживучі застосунки: `PRAGMA optimize = 0x10002` після відкриття й `PRAGMA optimize` раз на добу.
- Короткі сеанси: `PRAGMA optimize` перед закриттям.
- Команда сама вирішує, що застаріло, й обмежує обсяг читання (з 3.46).

## 5. Типові ліки

| Симптом | Ліки |
|---|---|
| внутрішній `SCAN` | індекс на стовпці з'єднання |
| `TEMP B-TREE FOR ORDER BY` + `LIMIT` | індекс «рівність, сортування» |
| багато `SEARCH` без `COVERING` | дописати стовпці |
| функція в умові | індекс на виразі або проміжок |
| великий `OFFSET` | сторінки за ключем |
| `count(*)` щоразу | лічильник |
| запит у циклі застосунку | `json_each(?)` або `JOIN` |
| повільний запис | одна транзакція, менше індексів |

### До і після

```sql
EXPLAIN QUERY PLAN SELECT id, total FROM orders WHERE status = 'new' ORDER BY at DESC LIMIT 20;
CREATE INDEX orders_new ON orders (at, total) WHERE status = 'new';
EXPLAIN QUERY PLAN SELECT id, total FROM orders WHERE status = 'new' ORDER BY at DESC LIMIT 20;
```

```text
QUERY PLAN
|--SCAN orders
`--USE TEMP B-TREE FOR ORDER BY
QUERY PLAN
`--SCAN orders USING COVERING INDEX orders_new
```

Замість 60 000 рядків і сортування — 20 перших записів індексу.

## 6. Керування планувальником

Від м'якого до грубого:

1. `ANALYZE`.
2. Кращий індекс.
3. `likelihood(x, 0.01)`, `unlikely(x)` — підказка про частку рядків.
4. Унарний `+` — не використовувати індекс для цього стовпця чи цієї умови.
5. `CROSS JOIN` — закріпити порядок.
6. `INDEXED BY i` — лише цей індекс, хоч би як невигідно, а якщо його немає — помилка; `NOT INDEXED` — жодного.

```sql
CREATE INDEX orders_status ON orders (status);
CREATE INDEX orders_at ON orders (at);
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE status = 'paid' ORDER BY at LIMIT 10;
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE +status = 'paid' ORDER BY at LIMIT 10;
```

```text
QUERY PLAN
|--SEARCH orders USING INDEX orders_status (status=?)
`--USE TEMP B-TREE FOR ORDER BY
QUERY PLAN
`--SCAN orders USING INDEX orders_at
```

Другий план іде вже впорядкованим індексом і зупиняється на десятому збігу — для масового `paid` це краще.

## 7. Пам'ять і читання з диска

| Налаштування | Що дає |
|---|---|
| `cache_size = -65536` | 64 МіБ кешу сторінок на з'єднання (типово 2 МБ) |
| `mmap_size = 268435456` | читання через відображення файлу в пам'ять |
| `temp_store = MEMORY` | тимчасові дерева не йдуть на диск |
| `journal_mode = WAL` | читання не чекає на запис |
| `synchronous = NORMAL` | менше синхронізацій диска у WAL |

Кеш операційної системи вже тримає гарячі сторінки, тож збільшення `cache_size` прискорює помірно. Спершу індекси, потім налаштування.

## 8. Чесний вимір

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, total INTEGER);
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200000) INSERT INTO orders SELECT i, i % 5000, i FROM n`);
function bench(sql, param, runs = 30) {
  const statement = db.prepare(sql);
  for (let i = 0; i < 5; i++) statement.all(param);
  const times = [];
  for (let i = 0; i < runs; i++) { const t0 = performance.now(); statement.all(param); times.push(performance.now() - t0); }
  times.sort((a, b) => a - b);
  return { median: times[runs >> 1], p95: times[Math.floor(runs * 0.95)] };
}
const sql = 'SELECT sum(total) AS s FROM orders WHERE customer_id = ?';
const before = bench(sql, 42);
db.exec('CREATE INDEX orders_customer ON orders (customer_id)');
const after = bench(sql, 42);
console.log('at least 20 times faster:', before.median / after.median > 20);
```

```text
at least 20 times faster: true
```

- Дані схожі на справжні за **кількістю й розподілом**.
- Прогрів, багато повторів, медіана й 95-й відсоток.
- Читати **всі** рядки: SQLite віддає їх по одному, `prepare` і перший рядок не показують ціни.
- `.timer on` у консолі — для швидкої оцінки; вивід на екран теж займає час.
- Змінюйте одне за раз.

### Як знайти повільні запити

Журналу повільних запитів немає: бібліотека живе у вашому процесі. Обгорніть виконання в застосунку: час, текст, кількість рядків, поріг 50 мс. План додавайте в журнал через `EXPLAIN QUERY PLAN` того самого тексту.

## 9. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`SCAN` — завжди погано» | Для малих таблиць і звітів нормально |
| «План сталий» | Залежить від індексів, статистики, версії |
| «`EXPLAIN QUERY PLAN` виконує запит» | Лише готує |
| «`ANALYZE` сам оновлюється» | Запускайте `PRAGMA optimize` |
| «Більший кеш вилікує» | Без індексу читатиметься стільки ж |
| «Час першого рядка = час запиту» | Рядки обчислюються поступово |
| «База в пам'яті покаже справжню швидкість» | Немає ціни запису на диск |
| «Планувальник знає про рідкісні значення» | Лише середнє, доки немає `STAT4` |

## 10. Шпаргалка

| Потреба | Запис |
|---|---|
| План | `EXPLAIN QUERY PLAN ...` або `.eqp on` |
| Байткод | `EXPLAIN ...` |
| Час | `.timer on` |
| Лічильники | `.stats on` |
| Статистика | `ANALYZE`, `PRAGMA optimize` |
| Порада щодо індексу | `.expert` |
| Вимкнути індекс | `+column` |
| Закріпити порядок | `CROSS JOIN` |
| Кеш 64 МіБ | `PRAGMA cache_size = -65536` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим `EXPLAIN` відрізняється від `EXPLAIN QUERY PLAN`?

**2.** Що означає `SCAN`?

**3.** Що показують дужки після імені індексу?

**4.** Що таке `USE TEMP B-TREE FOR ORDER BY`?

**5.** Навіщо `ANALYZE`?

**6.** Де лежить статистика?

**7.** Що робить унарний `+` перед стовпцем?

**8.** Який рядок плану — зовнішній цикл?

**9.** Що таке `CO-ROUTINE`?

**10.** Чому міряють медіану, а не один запуск?

### Рівень 2. Передбачте

**11.**

```sql
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE id = 5;
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE id > 5 AND id < 10;
```

**12.**

```sql
EXPLAIN QUERY PLAN SELECT DISTINCT status FROM orders;
CREATE INDEX orders_status ON orders (status);
EXPLAIN QUERY PLAN SELECT DISTINCT status FROM orders;
```

**13.**

```sql
EXPLAIN QUERY PLAN SELECT * FROM orders ORDER BY id DESC LIMIT 3;
EXPLAIN QUERY PLAN SELECT * FROM orders ORDER BY total LIMIT 3;
```

**14.**

```sql
EXPLAIN QUERY PLAN SELECT * FROM customers WHERE id IN (SELECT customer_id FROM orders WHERE status = 'new');
```

**15.**

```sql
EXPLAIN QUERY PLAN SELECT * FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
CREATE INDEX orders_customer ON orders (customer_id);
EXPLAIN QUERY PLAN SELECT * FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

**16.**

```sql
EXPLAIN QUERY PLAN SELECT id FROM orders UNION ALL SELECT id FROM customers;
EXPLAIN QUERY PLAN SELECT id FROM orders UNION SELECT id FROM customers;
```

**17.**

```sql
EXPLAIN QUERY PLAN SELECT * FROM orders o CROSS JOIN customers c WHERE c.id = o.customer_id AND c.id = 3;
EXPLAIN QUERY PLAN SELECT * FROM orders o JOIN customers c WHERE c.id = o.customer_id AND c.id = 3;
```

**18.**

```sql
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE total = 5 LIMIT 1;
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE 1 = 0;
```

**19.**

```sql
CREATE INDEX orders_total ON orders (total);
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE total * 2 = 10;
EXPLAIN QUERY PLAN SELECT * FROM orders WHERE total = 10 / 2;
```

**20.**

```sql
CREATE INDEX orders_total ON orders (total);
EXPLAIN QUERY PLAN SELECT * FROM orders INDEXED BY orders_total WHERE total = 1;
EXPLAIN QUERY PLAN SELECT * FROM orders INDEXED BY orders_total WHERE status = 'new';
```

### Рівень 3. Напишіть

**21.** Увімкніть показ плану перед кожним запитом у консолі.

**22.** Приберіть сортування з `SELECT * FROM orders WHERE customer_id = ? ORDER BY at DESC LIMIT 10`.

**23.** Функція, що журналює запити, довші за 50 мс.

**24.** Знайдіть таблиці без статистики.

**25.** Перепишіть `WHERE id IN (SELECT ...)`, щоб перевірити обидві форми.

**26.** Порівняйте два варіанти індексу чесним виміром.

**27.** Змусьте планувальник почати з малої таблиці.

**28.** Налаштуйте з'єднання для аналітичних запитів лише для читання.

**29.** Покажіть, скільки рядків прочитано повним проходом.

**30.** Тест, що не дає запитові почати читати всю таблицю.

### Рівень 4. Діагноз

**31.** Запит швидкий на ноутбуці, на сервері — секунди. Дані однакові за схемою, різні за обсягом.

**32.** План із `SCAN a`, `SCAN b`, по 50 000 рядків.

**33.** Після оновлення бібліотеки один запит став повільним.

**34.** `AUTOMATIC COVERING INDEX` у плані частого запиту.

**35.** Перший запуск — 400 мс, наступні — 5 мс.

**36.** Індекс є, `ANALYZE` не виконувався ніколи, обрано не той індекс.

**37.** Запит із `LIMIT 1` читає всю таблицю.

**38.** Сторінка робить 300 запитів по 0,1 мс і відповідає за 40 мс.

**39.** Повільний `SELECT` блокує весь сервер Node.js.

**40.** `ORDER BY` на 5 млн рядків пише гігабайти в тимчасову теку.

### Рівень 5. Рішення

**41.** Коли зупинитися в оптимізації?

**42.** Денормалізувати чи додати індекс?

**43.** Звіт раз на місяць триває 30 секунд. Що робити?

**44.** Чи вмикати `mmap`?

**45.** Кешувати результати в пам'яті застосунку чи покладатися на SQLite?

**46.** Планувальник уперто обирає гірший план. Послідовність дій.

**47.** Чи потрібен рівень «сервісу запитів» із повторним використанням `prepare`?

**48.** Аналітика по стовпцях на 100 млн рядків.

**49.** Перехід на PostgreSQL «заради швидкості». Аргументи?

**50.** Складіть порядок розслідування повільного запиту.

### Відповіді

**1.** Байткод проти короткого опису плану.

**2.** Повне читання таблиці або індексу.

**3.** Стовпці, за якими звужується пошук.

**4.** Окреме сортування рядків.

**5.** Дати планувальникові справжні розміри та вибірковість.

**6.** У таблиці `sqlite_stat1` (і `sqlite_stat4`, якщо зібрано з нею).

**7.** Забороняє індекс для цього стовпця.

**8.** Верхній.

**9.** Підзапит, що віддає рядки по одному без збереження.

**10.** Один запуск випадковий: кеш, інші процеси.

**11.**

```text
QUERY PLAN
`--SEARCH orders USING INTEGER PRIMARY KEY (rowid=?)
QUERY PLAN
`--SEARCH orders USING INTEGER PRIMARY KEY (rowid>? AND rowid<?)
```

**12.**

```text
QUERY PLAN
|--SCAN orders
`--USE TEMP B-TREE FOR DISTINCT
QUERY PLAN
`--SCAN orders USING COVERING INDEX orders_status
```

**13.** За ключем — просто з кінця дерева.

```text
QUERY PLAN
`--SCAN orders
QUERY PLAN
|--SCAN orders
`--USE TEMP B-TREE FOR ORDER BY
```

**14.**

```text
QUERY PLAN
|--SEARCH customers USING INTEGER PRIMARY KEY (rowid=?)
`--LIST SUBQUERY 1
   `--SCAN orders
```

**15.** Без індексу — повний прохід замовлень для кожного з 5 000 клієнтів.

```text
QUERY PLAN
|--SCAN c
`--CORRELATED SCALAR SUBQUERY 1
   `--SCAN o
QUERY PLAN
|--SCAN c
`--CORRELATED SCALAR SUBQUERY 1
   `--SEARCH o USING COVERING INDEX orders_customer (customer_id=?)
```

**16.** `UNION` мусить прибрати повтори.

```text
QUERY PLAN
`--COMPOUND QUERY
   |--LEFT-MOST SUBQUERY
   |  `--SCAN orders
   `--UNION ALL
      `--SCAN customers
QUERY PLAN
`--MERGE (UNION)
   |--LEFT
   |  `--SCAN orders
   `--RIGHT
      `--SCAN customers
```

**17.** `CROSS JOIN` закріпив невигідний порядок.

```text
QUERY PLAN
|--SCAN o
`--SEARCH c USING INTEGER PRIMARY KEY (rowid=?)
QUERY PLAN
|--SEARCH c USING INTEGER PRIMARY KEY (rowid=?)
`--SCAN o
```

**18.** `LIMIT` не змінює способу читання, лише зупиняє раніше.

```text
QUERY PLAN
`--SCAN orders
QUERY PLAN
`--SCAN orders
```

**19.** Обчислювати треба праворуч.

```text
QUERY PLAN
`--SCAN orders
QUERY PLAN
`--SEARCH orders USING INDEX orders_total (total=?)
```

**20.** Наказ виконано буквально: весь індекс і стрибок до таблиці на кожен рядок. Це гірше за звичайний `SCAN`.

```text
QUERY PLAN
`--SEARCH orders USING INDEX orders_total (total=?)
QUERY PLAN
`--SCAN orders USING INDEX orders_total
```

**21.** `.eqp on`; з `.eqp full` — ще й байткод.

**22.** `CREATE INDEX orders_customer_at ON orders (customer_id, at)`.

**23.** Обгортка: `const t0 = performance.now(); const rows = statement.all(...params); const ms = performance.now() - t0; if (ms > 50) log({ sql, ms, rows: rows.length })`.

**24.** `SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' EXCEPT SELECT tbl FROM sqlite_stat1`.

**25.** `EXISTS (SELECT 1 FROM ... WHERE key = outer.id)`; порівняти план і медіану.

**26.** Одна база, один запит: створити перший індекс, виміряти, видалити, створити другий, виміряти; прогрів щоразу.

**27.** `FROM small CROSS JOIN big ON big.small_id = small.id` з індексом на `big.small_id`.

**28.** `readonly`, `cache_size = -262144`, `mmap_size`, `temp_store = MEMORY`; окремий процес або worker.

**29.** `.stats on` і рядок `Fullscan Steps`.

**30.** Тест виконує `EXPLAIN QUERY PLAN` і перевіряє, що в тексті немає `SCAN` імені великої таблиці.

**31.** На малих даних будь-який план швидкий. Згенерувати обсяг, дивитися план.

**32.** 2,5 млрд порівнянь. Індекс на стовпці з'єднання.

**33.** Планувальник змінився. Порівняти плани обох версій, `ANALYZE`, поправити індекс.

**34.** Постійного індексу бракує; кожен виклик платить за побудову.

**35.** Холодний кеш диска. Для користувача важливе й перше; прогрів під час старту або менше читання.

**36.** Планувальник гадає. `ANALYZE`.

**37.** Збіг рідкісний або відсутній, індексу немає; або `ORDER BY` змушує сортувати все.

**38.** Базі потрібні 30 мс — це прийнятно для SQLite, але 300 викликів у циклі легко замінити одним запитом.

**39.** Синхронний виклик у головному потоці. Worker, індекс, менші порції.

**40.** Сортування не вміщується в пам'ять. Індекс у потрібному порядку або `LIMIT`.

**41.** Коли досягнуто мети (наприклад, 95% відповідей до 50 мс) і вузьке місце вже не база.

**42.** Спершу індекс. Денормалізація додає обов'язок тримати копію правильною.

**43.** Нічого, якщо нікому не заважає: запускати вночі на копії.

**44.** Для читання великих баз — часто корисно; виміряти. Помилка диска тоді стає збоєм процесу, а не кодом помилки.

**45.** Спершу SQLite: запит за ключем — мікросекунди. Кеш — для дорогих обчислень, із зрозумілим правилом скидання.

**46.** `ANALYZE` → кращий індекс → інша форма запиту → `unlikely`/`+` → `CROSS JOIN` → `INDEXED BY`; і тест плану.

**47.** Так: підготовка часто дорожча за саме виконання. Зберігати підготовлені запити поруч зі з'єднанням.

**48.** DuckDB або інший стовпцевий рушій; SQLite читає рядки цілком.

**49.** Один запит часто повільніший через мережу. Причина для переходу — багато записувачів, кілька серверів, паралельні великі запити.

**50.** Відтворити з тими самими параметрами → виміряти → план → `SCAN` і сортування → статистика → індекс або форма → виміряти знову → тест плану.
