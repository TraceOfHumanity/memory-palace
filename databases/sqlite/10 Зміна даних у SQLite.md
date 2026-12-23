# Зміна даних у SQLite

`INSERT`, `UPDATE` і `DELETE` прості на вигляд, але саме тут губляться оновлення, з'являються дублікати й зникають зайві рядки. Ця нотатка — про вставку пакетами, «встав або онови», повернення змінених рядків, зміну за іншою таблицею, порції та черги.

Пов'язані нотатки: [[04 Таблиці й обмеження у SQLite|Таблиці й обмеження]], [[15 Транзакції і блокування|Транзакції і блокування]], [[18 Тригери, подання й розширення|Тригери]], [[23 SQLite з Node.js|SQLite з Node.js]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти зміну

### Одна дія над множиною

`UPDATE` — не цикл по рядках, а твердження «для всіх рядків, де..., зробити так». Одна команда виконується цілком або ніяк.

### Правка в журналі

База не міняє клітинку на місці безслідно: старий вміст сторінки спершу потрапляє в журнал. Тому скасування можливе, а запис має ціну.

### Умова — частина запису

«Перевірив, потім записав» — дві дії з проміжком. «Запиши, якщо умова істинна» — одна. Умова в самому `UPDATE` закриває проміжок.

### Квитанція

Зміна повертає квитанцію: скільки рядків змінено (`changes()`) і які саме (`RETURNING`). Код, що не читає квитанцій, не знає, чи щось сталося.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, stock INTEGER NOT NULL CHECK (stock >= 0), price INTEGER NOT NULL) STRICT;
INSERT INTO products VALUES (1, 'Lamp', 3, 40), (2, 'Bulb', 100, 5), (3, 'Desk', 1, 200);
```

```sql
UPDATE products SET stock = stock - 2 WHERE id = 1 AND stock >= 2 RETURNING stock;
UPDATE products SET stock = stock - 2 WHERE id = 1 AND stock >= 2 RETURNING stock;
SELECT changes() AS changed;
```

```text
╭───────╮
│ stock │
╞═══════╡
│     1 │
╰───────╯
╭───────╮
│ stock │
╘═══════╛
╭─────────╮
│ changed │
╞═════════╡
│       0 │
╰─────────╯
```

1. **Множина**: команда описує рядки умовою.
2. **Журнал**: якби обмеження порушилося, рядок повернувся б до попереднього стану.
3. **Умова в записі**: друга покупка не пройшла, і жодного `if` не знадобилося.
4. **Квитанція**: порожній результат означає «не вистачило».

## 2. INSERT

```sql
INSERT INTO products (name, stock, price) VALUES ('Mug', 10, 12), ('Chair', 4, 90) RETURNING id, name;
SELECT last_insert_rowid() AS last_id;
INSERT INTO products (name, stock, price) SELECT name || ' XL', 0, price * 2 FROM products WHERE price > 50 RETURNING name, price;
```

```text
╭────┬───────╮
│ id │ name  │
╞════╪═══════╡
│  4 │ Mug   │
│  5 │ Chair │
╰────┴───────╯
╭─────────╮
│ last_id │
╞═════════╡
│       5 │
╰─────────╯
╭──────────┬───────╮
│   name   │ price │
╞══════════╪═══════╡
│ Desk XL  │   400 │
│ Chair XL │   180 │
╰──────────┴───────╯
```

- Завжди перелічуйте стовпці: порядок у таблиці може змінитися.
- `last_insert_rowid()` — останній номер **цього з'єднання**. `RETURNING` точніший: він про цю команду.
- Порядок рядків у `RETURNING` не гарантовано.

### Багато рядків

Швидкість визначає не довжина `VALUES`, а кількість транзакцій:

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('bulk.db');
db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, a TEXT, b INTEGER) STRICT');
const insert = db.prepare('INSERT INTO t (a, b) VALUES (?, ?)');
const measure = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
const many = measure(() => { for (let i = 0; i < 500; i++) insert.run('row', i); }) / 500;
const one = measure(() => { db.exec('BEGIN'); for (let i = 0; i < 100000; i++) insert.run('row', i); db.exec('COMMIT'); }) / 100000;
console.log('rows:', db.prepare('SELECT count(*) AS n FROM t').get().n);
console.log('a shared transaction is at least 20 times faster per row:', many / one > 20);
```

```text
rows: 100500
a shared transaction is at least 20 times faster per row: true
```

Для великого первинного завантаження: спершу дані, потім індекси; рядки — у порядку первинного ключа.

## 3. UPSERT

```sql
CREATE TABLE counters (page TEXT PRIMARY KEY, views INTEGER NOT NULL, last_at TEXT) STRICT;
INSERT INTO counters VALUES ('/home', 1, '10:00') ON CONFLICT (page) DO UPDATE SET views = views + 1, last_at = excluded.last_at RETURNING *;
INSERT INTO counters VALUES ('/home', 1, '10:05') ON CONFLICT (page) DO UPDATE SET views = views + 1, last_at = excluded.last_at RETURNING *;
INSERT INTO counters VALUES ('/home', 1, '10:06') ON CONFLICT (page) DO NOTHING RETURNING *;
```

```text
╭───────┬───────┬─────────╮
│ page  │ views │ last_at │
╞═══════╪═══════╪═════════╡
│ /home │     1 │ 10:00   │
╰───────┴───────┴─────────╯
╭───────┬───────┬─────────╮
│ page  │ views │ last_at │
╞═══════╪═══════╪═════════╡
│ /home │     2 │ 10:05   │
╰───────┴───────┴─────────╯
╭──────┬───────┬─────────╮
│ page │ views │ last_at │
╘══════╧═══════╧═════════╛
```

- `excluded` — рядок, який намагалися вставити.
- Ціль `(page)` мусить мати `UNIQUE` або первинний ключ; для часткового індексу додають і його умову.
- `DO NOTHING` не повертає рядка в `RETURNING`: наявний треба прочитати окремо.
- `WHERE` наприкінці дозволяє оновлювати не завжди.

```sql
CREATE TABLE devices (id TEXT PRIMARY KEY, temp INTEGER, seen_at INTEGER) STRICT;
INSERT INTO devices VALUES ('d1', 20, 100);
INSERT INTO devices VALUES ('d1', 99, 50) ON CONFLICT (id) DO UPDATE SET temp = excluded.temp, seen_at = excluded.seen_at WHERE excluded.seen_at > devices.seen_at;
INSERT INTO devices VALUES ('d1', 21, 150) ON CONFLICT (id) DO UPDATE SET temp = excluded.temp, seen_at = excluded.seen_at WHERE excluded.seen_at > devices.seen_at;
SELECT * FROM devices;
```

```text
╭────┬──────┬─────────╮
│ id │ temp │ seen_at │
╞════╪══════╪═════════╡
│ d1 │   21 │     150 │
╰────┴──────┴─────────╯
```

Запізніле повідомлення (час 50) не затерло новішого.

### Пастка з SELECT

```sql
INSERT INTO products (name, stock, price) SELECT name, 5, price FROM products ON CONFLICT (name) DO UPDATE SET stock = stock + 5;
INSERT INTO products (name, stock, price) SELECT name, 5, price FROM products WHERE true ON CONFLICT (name) DO UPDATE SET stock = stock + 5;
SELECT name, stock FROM products;
```

```text
Parse error: near "DO": syntax error
  T name, 5, price FROM products ON CONFLICT (name) DO UPDATE SET stock = stock
                                      error here ---^
╭──────┬───────╮
│ name │ stock │
╞══════╪═══════╡
│ Lamp │     8 │
│ Bulb │   105 │
│ Desk │     6 │
╰──────┴───────╯
```

Без `WHERE` парсер вважає `ON` умовою з'єднання. `WHERE true` знімає двозначність.

### Чому не REPLACE

`INSERT OR REPLACE` видаляє старий рядок: змінюється номер, зникають не вказані поля, спрацьовує `ON DELETE CASCADE`. Він прийнятний лише для таблиць на кшталт кешу, де рядок завжди записують повністю.

## 4. UPDATE

```sql
UPDATE products SET price = price * 2, stock = price WHERE id = 1 RETURNING price, stock;
UPDATE products SET price = CASE WHEN price < 50 THEN price + 1 ELSE price - 10 END RETURNING name, price;
```

```text
╭───────┬───────╮
│ price │ stock │
╞═══════╪═══════╡
│    80 │    40 │
╰───────┴───────╯
╭──────┬───────╮
│ name │ price │
╞══════╪═══════╡
│ Lamp │    70 │
│ Bulb │     6 │
│ Desk │   190 │
╰──────┴───────╯
```

Праворуч завжди **старі** значення: `stock = price` отримав ціну до подвоєння. Тож `SET a = b, b = a` міняє стовпці місцями.

### За іншою таблицею

```sql
CREATE TABLE new_prices (name TEXT, price INTEGER);
INSERT INTO new_prices VALUES ('Lamp', 45), ('Desk', 190), ('Ghost', 1);
UPDATE products AS p SET price = n.price FROM new_prices n WHERE n.name = p.name AND n.price <> p.price RETURNING name, products.price;
```

```text
╭──────┬───────╮
│ name │ price │
╞══════╪═══════╡
│ Lamp │    45 │
│ Desk │   190 │
╰──────┴───────╯
```

`UPDATE ... FROM` — з 3.33. У `RETURNING` видно лише таблицю, яку змінюють, і без її псевдоніма. Якщо для рядка є кілька пар, візьметься довільна. Умова `n.price <> p.price` прибирає порожню роботу: SQLite записує рядок, навіть якщо значення те саме.

`RETURNING` віддає **нові** значення; старих, як у PostgreSQL 18+, отримати не можна.

## 5. DELETE

```sql
DELETE FROM products WHERE price < 50 RETURNING id, name;
SELECT count(*) AS left FROM products;
```

```text
╭────┬──────╮
│ id │ name │
╞════╪══════╡
│  1 │ Lamp │
│  2 │ Bulb │
╰────┴──────╯
╭──────╮
│ left │
╞══════╡
│    1 │
╰──────╯
```

- `DELETE FROM t` без умови SQLite виконує швидко: звільняє сторінки цілком (*truncate optimization*), якщо немає тригерів, `RETURNING` і посилань. Окремої команди `TRUNCATE` немає.
- Файл не зменшується: звільнені сторінки підуть під нові дані ([[17 Формат файлу і зберігання|нотатка 17]]).
- Перед небезпечною командою — `SELECT` із тією ж умовою або `BEGIN`, перевірка, `COMMIT`.

### Порціями

Видалення мільйона рядків однією командою надовго займе єдине місце для запису. Порції дають іншим вклинитися:

```js
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as pause } from 'node:timers/promises';
const db = new DatabaseSync('logs.db');
db.exec(`CREATE TABLE logs (id INTEGER PRIMARY KEY, at INTEGER NOT NULL) STRICT;
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 12000) INSERT INTO logs (at) SELECT i FROM n`);
const purge = db.prepare('DELETE FROM logs WHERE id IN (SELECT id FROM logs WHERE at <= ? ORDER BY id LIMIT 5000)');
let batches = 0;
while (purge.run(11000).changes > 0) { batches++; await pause(5); }
console.log({ batches, left: db.prepare('SELECT count(*) AS n FROM logs').get().n });
```

```text
{ batches: 3, left: 1000 }
```

`DELETE ... LIMIT` існує лише у спеціальних збірках, тому межу ставлять у підзапиті.

## 6. RETURNING: особливості

- Рядки накопичуються до кінця команди: усі зміни вже зроблено, коли прийшов перший.
- Тригери `AFTER` спрацьовують, але їхні правки цих рядків у `RETURNING` не видно.
- У підзапиті чи `WITH` його використати не можна.
- Команду з `RETURNING` треба **дочитати**: у драйверах це `all()` або `get()`, а не `run()`.

## 7. Лічильники, черга, ідемпотентність

### Узяти завдання з черги

```sql
CREATE TABLE jobs (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ready', run_at INTEGER NOT NULL DEFAULT 0, lease_until INTEGER, attempts INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE INDEX jobs_ready ON jobs (run_at, id) WHERE state <> 'done';
INSERT INTO jobs (payload) VALUES ('a'), ('b');
UPDATE jobs SET state = 'running', lease_until = 1030, attempts = attempts + 1
WHERE id = (SELECT id FROM jobs WHERE state = 'ready' AND run_at <= 1000 OR state = 'running' AND lease_until < 1000 ORDER BY run_at, id LIMIT 1)
RETURNING id, payload, attempts;
UPDATE jobs SET state = 'running', lease_until = 1030, attempts = attempts + 1
WHERE id = (SELECT id FROM jobs WHERE state = 'ready' AND run_at <= 1000 OR state = 'running' AND lease_until < 1000 ORDER BY run_at, id LIMIT 1)
RETURNING id, payload, attempts;
```

```text
╭────┬─────────┬──────────╮
│ id │ payload │ attempts │
╞════╪═════════╪══════════╡
│  1 │ a       │        1 │
╰────┴─────────┴──────────╯
╭────┬─────────┬──────────╮
│ id │ payload │ attempts │
╞════╪═════════╪══════════╡
│  2 │ b       │        1 │
╰────┴─────────┴──────────╯
```

`FOR UPDATE SKIP LOCKED` тут не потрібен: записувач один, тож дві команди не можуть узяти той самий рядок. `lease_until` повертає в чергу завдання робітника, що впав.

### Повтор без дубля

```sql
CREATE TABLE payments (id INTEGER PRIMARY KEY, request_key TEXT NOT NULL UNIQUE, amount INTEGER NOT NULL) STRICT;
INSERT INTO payments (request_key, amount) VALUES ('k-1', 500) ON CONFLICT (request_key) DO NOTHING RETURNING id;
INSERT INTO payments (request_key, amount) VALUES ('k-1', 500) ON CONFLICT (request_key) DO NOTHING RETURNING id;
SELECT id, amount FROM payments WHERE request_key = 'k-1';
```

```text
╭────╮
│ id │
╞════╡
│  1 │
╰────╯
╭────╮
│ id │
╘════╛
╭────┬────────╮
│ id │ amount │
╞════╪════════╡
│  1 │    500 │
╰────┴────────╯
```

Порожній `RETURNING` означає «вже було»: далі читаємо наявний запис і відповідаємо тим самим.

## 8. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`UPDATE` без збігів — помилка» | Успіх із нулем рядків |
| «Прочитав залишок — можна списувати» | Між читанням і записом інший процес |
| «`REPLACE` — це upsert» | Видалення і вставка |
| «`DO NOTHING RETURNING` дасть наявний рядок» | Порожньо |
| «`DELETE` зменшить файл» | Лише `VACUUM` |
| «Оновлення тим самим значенням безкоштовне» | Рядок і журнал пишуться |
| «Довгий `VALUES` — головне для швидкості» | Головне — одна транзакція |
| «`last_insert_rowid()` спільний» | Для кожного з'єднання свій |

## 9. Шпаргалка

| Потреба | Запис |
|---|---|
| Вставити й отримати номер | `INSERT ... RETURNING id` |
| Встав або онови | `ON CONFLICT (k) DO UPDATE SET x = excluded.x` |
| Встав, якщо немає | `ON CONFLICT (k) DO NOTHING` |
| Атомарне списання | `UPDATE ... SET n = n - ? WHERE id = ? AND n >= ?` |
| За іншою таблицею | `UPDATE t SET ... FROM s WHERE ...` |
| Видалити порцію | `WHERE id IN (SELECT id ... LIMIT 5000)` |
| Скільки змінено | `changes()`, `total_changes()` |
| Перемкнути прапорець | `SET done = NOT done` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що повертає `RETURNING`?

**2.** Що таке `excluded`?

**3.** Чим `DO NOTHING` відрізняється від `OR IGNORE`?

**4.** Які значення видно праворуч у `SET`?

**5.** Чому пакет в одній транзакції швидкий?

**6.** Що показує `changes()`?

**7.** Чому `DELETE` не зменшує файл?

**8.** Навіщо `WHERE true` перед `ON CONFLICT`?

**9.** Чому черзі не потрібен `SKIP LOCKED`?

**10.** Чим небезпечний `REPLACE`?

### Рівень 2. Передбачте

**11.**

```sql
CREATE TABLE t (a, b);
INSERT INTO t VALUES (1, 2);
UPDATE t SET a = b, b = a RETURNING a, b;
```

**12.**

```sql
UPDATE products SET stock = stock - 5 WHERE name IN ('Bulb', 'Desk');
SELECT name, stock FROM products;
```

**13.**

```sql
CREATE TABLE t (k TEXT PRIMARY KEY, n INTEGER DEFAULT 1);
INSERT INTO t (k) VALUES ('a'), ('b'), ('a') ON CONFLICT (k) DO UPDATE SET n = n + 10;
SELECT * FROM t;
```

**14.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, v);
INSERT INTO t (v) VALUES ('x') RETURNING id;
INSERT INTO t (v) SELECT 'y' WHERE 0 RETURNING id;
SELECT last_insert_rowid() AS last;
```

**15.**

```sql
UPDATE products SET price = 1 WHERE id = 999;
SELECT changes() AS c;
UPDATE products SET price = price;
SELECT changes() AS c;
```

**16.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, a UNIQUE, b UNIQUE);
INSERT INTO t VALUES (1, 'x', 'p'), (2, 'y', 'q');
INSERT OR REPLACE INTO t VALUES (3, 'x', 'q');
SELECT * FROM t;
```

**17.**

```sql
CREATE TABLE t (n INTEGER);
INSERT INTO t VALUES (1), (2), (3), (4);
DELETE FROM t WHERE n > (SELECT avg(n) FROM t);
SELECT group_concat(n) AS n FROM t;
```

**18.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, email TEXT UNIQUE);
INSERT INTO t VALUES (1, 'a');
INSERT INTO t VALUES (1, 'b') ON CONFLICT (email) DO NOTHING;
SELECT * FROM t;
```

**19.**

```sql
BEGIN;
DELETE FROM products;
SELECT count(*) AS n FROM products;
ROLLBACK;
SELECT count(*) AS n FROM products;
```

**20.**

```sql
CREATE TABLE todo (id INTEGER PRIMARY KEY, done INTEGER NOT NULL DEFAULT 0);
INSERT INTO todo DEFAULT VALUES;
UPDATE todo SET done = NOT done;
UPDATE todo SET done = NOT done RETURNING *;
```

### Рівень 3. Напишіть

**21.** Зарахувати бал гравцеві, створивши його за потреби.

**22.** Знизити на 10% ціни товарів із залишком понад 50.

**23.** Перенести старі замовлення в архівну таблицю.

**24.** Поміняти місцями позиції двох елементів списку.

**25.** Синхронізувати таблицю з пакетом: вставити нові, оновити змінені, видалити зайві.

**26.** Зберегти в замовленні загальну суму позицій.

**27.** Забронювати місце, якщо воно вільне.

**28.** Видалити сеанси, старші за 30 днів, порціями.

**29.** Скопіювати рядок шаблону з новою назвою.

**30.** Вставити користувача або повернути номер наявного однією командою.

### Рівень 4. Діагноз

**31.** Залишок іноді від'ємний, хоча код перевіряє `if (stock > 0)`.

**32.** Після «оновлення» через `REPLACE` у профілю зникло фото.

**33.** `near "DO": syntax error` у `INSERT ... SELECT ... ON CONFLICT`.

**34.** `ON CONFLICT clause does not match any PRIMARY KEY or UNIQUE constraint`.

**35.** Лічильник переглядів губить покази.

**36.** Імпорт сповільнюється з кожним мільйоном рядків.

**37.** `UPDATE` без `WHERE` змінив усі рядки. Дії?

**38.** Сайт завмирає щоночі о третій на пів хвилини.

**39.** `RETURNING` повертає старе значення поля, яке змінює тригер.

**40.** Два робітники виконали те саме завдання.

### Рівень 5. Рішення

**41.** Видаляти рядки чи позначати `deleted_at`?

**42.** Лічильник: збільшувати щоразу чи накопичувати в пам'яті?

**43.** Чи виконувати `UPDATE` усіх полів форми або лише змінених?

**44.** Імпорт 5 млн рядків у робочу базу. План.

**45.** Де генерувати ідентифікатори: у базі чи в клієнті?

**46.** Черга на SQLite чи окремий брокер?

**47.** Як зробити історію змін рядка?

**48.** Пакетна вставка: одна помилка скасовує все. Добре це?

**49.** Збереження порядку перетягуваних карток.

**50.** Поясніть, чому `UPDATE ... WHERE stock >= 1` не потребує додаткового замка.

### Відповіді

**1.** Змінені рядки з новими значеннями (для `DELETE` — видалені).

**2.** Рядок, що не вставився через конфлікт.

**3.** Діє лише на вказаний ключ; `OR IGNORE` ховає й порушення `NOT NULL` та `CHECK`.

**4.** Старі.

**5.** Один запис у журнал і одна синхронізація диска.

**6.** Кількість рядків останньої команди зміни.

**7.** Сторінки лишаються у файлі вільними.

**8.** Щоб парсер не прийняв `ON` за умову з'єднання.

**9.** Записувач один: команди йдуть одна за одною.

**10.** Видаляє рядок разом із не вказаними полями та залежними рядками.

**11.**

```text
╭───┬───╮
│ a │ b │
╞═══╪═══╡
│ 2 │ 1 │
╰───┴───╯
```

**12.** `Desk` порушив би `CHECK`, скасовано всю команду.

```text
Error: CHECK constraint failed: stock >= 0
╭──────┬───────╮
│ name │ stock │
╞══════╪═══════╡
│ Lamp │     3 │
│ Bulb │   100 │
│ Desk │     1 │
╰──────┴───────╯
```

**13.** Третій рядок зіткнувся з першим із тієї ж команди.

```text
╭───┬────╮
│ k │ n  │
╞═══╪════╡
│ a │ 11 │
│ b │  1 │
╰───┴────╯
```

**14.** Без рядків `last_insert_rowid()` не змінюється.

```text
╭────╮
│ id │
╞════╡
│  1 │
╰────╯
╭────╮
│ id │
╘════╛
╭──────╮
│ last │
╞══════╡
│    1 │
╰──────╯
```

**15.** Порожня зміна теж рахується.

```text
╭───╮
│ c │
╞═══╡
│ 0 │
╰───╯
╭───╮
│ c │
╞═══╡
│ 3 │
╰───╯
```

**16.** Новий рядок витіснив обидва старі.

```text
╭────┬───┬───╮
│ id │ a │ b │
╞════╪═══╪═══╡
│  3 │ x │ q │
╰────┴───┴───╯
```

**17.** Середнє пораховано до видалення.

```text
╭─────╮
│  n  │
╞═════╡
│ 1,2 │
╰─────╯
```

**18.** Конфлікт був за `id`, а не за `email`.

```text
Error: UNIQUE constraint failed: t.id
╭────┬───────╮
│ id │ email │
╞════╪═══════╡
│  1 │ a     │
╰────┴───────╯
```

**19.**

```text
╭───╮
│ n │
╞═══╡
│ 0 │
╰───╯
╭───╮
│ n │
╞═══╡
│ 3 │
╰───╯
```

**20.**

```text
╭────┬──────╮
│ id │ done │
╞════╪══════╡
│  1 │    0 │
╰────┴──────╯
```

**21.** `INSERT INTO scores VALUES (?, 1) ON CONFLICT (player) DO UPDATE SET points = points + 1`.

**22.** `UPDATE products SET price = price * 9 / 10 WHERE stock > 50`.

**23.** У транзакції: `INSERT INTO archive SELECT * FROM orders WHERE ...`, потім `DELETE` з тією ж умовою. Межу часу зафіксувати параметром.

**24.** `UPDATE items SET pos = CASE id WHEN 1 THEN (SELECT pos FROM items WHERE id = 2) ELSE (SELECT pos FROM items WHERE id = 1) END WHERE id IN (1, 2)`; з `UNIQUE` на `pos` — через тимчасове від'ємне значення.

**25.**

```sql
CREATE TEMP TABLE incoming (name TEXT PRIMARY KEY, stock INTEGER, price INTEGER);
INSERT INTO incoming VALUES ('Lamp', 9, 40), ('Mug', 5, 12);
BEGIN;
INSERT INTO products (name, stock, price) SELECT name, stock, price FROM incoming WHERE true
ON CONFLICT (name) DO UPDATE SET stock = excluded.stock, price = excluded.price WHERE (stock, price) IS NOT (excluded.stock, excluded.price);
DELETE FROM products WHERE name NOT IN (SELECT name FROM incoming);
COMMIT;
SELECT * FROM products;
```

```text
╭────┬──────┬───────┬───────╮
│ id │ name │ stock │ price │
╞════╪══════╪═══════╪═══════╡
│  1 │ Lamp │     9 │    40 │
│  4 │ Mug  │     5 │    12 │
╰────┴──────┴───────┴───────╯
```

**26.** `UPDATE orders SET total = (SELECT coalesce(sum(qty * price), 0) FROM order_items WHERE order_id = orders.id)`.

**27.** `UPDATE seats SET user_id = ? WHERE id = ? AND user_id IS NULL RETURNING id`: порожньо — зайняте.

**28.** Цикл `DELETE ... WHERE id IN (SELECT id FROM sessions WHERE created_at < ? LIMIT 5000)` до нуля змін.

**29.** `INSERT INTO templates (title, body) SELECT 'Copy of ' || title, body FROM templates WHERE id = ? RETURNING id`.

**30.**

```sql
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE);
INSERT INTO users (email) VALUES ('a@x.com') ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id;
INSERT INTO users (email) VALUES ('a@x.com') ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id;
```

```text
╭────╮
│ id │
╞════╡
│  1 │
╰────╯
╭────╮
│ id │
╞════╡
│  1 │
╰────╯
```

Порожнє оновлення змушує `RETURNING` віддати наявний рядок ціною зайвого запису.

**31.** Проміжок між читанням і записом. Умова в `UPDATE` і `CHECK (stock >= 0)`.

**32.** `REPLACE` записав рядок заново без поля фото. `ON CONFLICT DO UPDATE`.

**33.** Бракує `WHERE true`.

**34.** На стовпцях цілі немає унікального індексу або він частковий, а умови не вказано.

**35.** Код читає, додає й записує. `SET views = views + 1`.

**36.** Випадковий ключ та індекси розкидають запис по дереву. Сортувати за ключем, індекси — після.

**37.** Якщо транзакція ще відкрита — `ROLLBACK`; інакше зупинити запис і відновити з копії. Далі — звичка `BEGIN` перед ручними правками.

**38.** Нічне видалення однією транзакцією. Порції.

**39.** `RETURNING` не бачить змін від тригерів `AFTER`. Прочитати окремо.

**40.** Завдання вибирали окремим `SELECT`, або оренда закінчилася раніше за роботу. Одна команда `UPDATE ... RETURNING`, довша оренда, повторювана дія.

**41.** Позначати — коли потрібне відновлення чи історія, з частковими індексами `WHERE deleted_at IS NULL`. Видаляти — для сміття та за вимогою приватності.

**42.** Кілька показів за секунду — щоразу; тисячі — накопичити й записати пакетом, погодившись утратити секунду даних.

**43.** Змінених або всіх, але з перевіркою `version`: повний запис без неї затирає чужі правки.

**44.** Завантажити в окремий файл, перевірити, приєднати через `ATTACH` і переносити порціями з паузами; індекси — наприкінці, копія — перед початком.

**45.** У базі — просто й коротко. У клієнті (UUID) — коли рядки створюють без зв'язку або повтор запиту має бути безпечним.

**46.** SQLite — один сервер, тисячі завдань за хвилину, завдання в тій самій транзакції, що й дані. Брокер — багато машин.

**47.** Тригери `AFTER UPDATE`, що пишуть старі значення в таблицю історії, або запис подій у застосунку в тій самій транзакції.

**48.** Для пов'язаних даних — так. Для незалежних рядків — перевірка наперед чи `SAVEPOINT` на рядок і звіт про хибні.

**49.** Ключ-число з проміжками або дробовий: картка між 10 і 20 отримує 15; зрідка — перенумерація.

**50.** Записує завжди один: поки команда виконується, ніхто не змінить рядка. Перевірка й запис — одна дія.
