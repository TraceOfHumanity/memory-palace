# Таблиці й обмеження у SQLite

Обмеження — правила, які база перевіряє сама, хоч би хто писав: застосунок, скрипт чи людина в консолі. У SQLite вони мають свої особливості: `INTEGER PRIMARY KEY` є самою адресою рядка, `NULL` дозволено в інших первинних ключах, зовнішні ключі треба вмикати, а `ALTER TABLE` вміє не все. Ця нотатка розбирає будову таблиць, ключі, перевірки та зміну структури.

Пов'язані нотатки: [[03 Типи й спорідненість|Типи й спорідненість]], [[10 Зміна даних у SQLite|Зміна даних]], [[17 Формат файлу і зберігання|Формат файлу і зберігання]], [[20 Проєктування схеми і міграції|Проєктування схеми і міграції]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти обмеження

### Паспортний контроль

Обмеження стоїть на кордоні таблиці. Застосунок може забути перевірити, контроль — ні.

### Договір

`NOT NULL`, `UNIQUE`, `REFERENCES` — пункти договору між базою і кодом: коли рядок уже в таблиці, ці властивості можна не перевіряти знову.

### Адреса будинку

`rowid` — номер будинку на вулиці. `INTEGER PRIMARY KEY` просто дає цьому номерові ім'я: шукати за ним найшвидше. Будь-який інший ключ — запис у довіднику, що веде до номера.

### Повідець

Зовнішній ключ — повідець між дитиною і батьком: батька не відпустять, поки є діти, або підуть усі разом (`CASCADE`).

### Ключовий приклад чотирма способами

```sql
PRAGMA foreign_keys = ON;
CREATE TABLE authors (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE books (
  id INTEGER PRIMARY KEY,
  author_id INTEGER NOT NULL REFERENCES authors ON DELETE CASCADE,
  title TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0)
) STRICT;
INSERT INTO authors VALUES (1, 'anna@example.com');
INSERT INTO books (author_id, title, price) VALUES (1, 'SQL', 300);
INSERT INTO books (author_id, title, price) VALUES (9, 'Ghost', 300);
INSERT INTO books (author_id, title, price) VALUES (1, 'Free', 0);
INSERT INTO authors (email) VALUES ('anna@example.com');
DELETE FROM authors WHERE id = 1;
SELECT count(*) AS books_left FROM books;
```

```text
Error: FOREIGN KEY constraint failed
Error: CHECK constraint failed: price > 0
Error: UNIQUE constraint failed: authors.email
╭────────────╮
│ books_left │
╞════════════╡
│          0 │
╰────────────╯
```

1. **Контроль**: три хибні рядки не пройшли.
2. **Договір**: запит звіту може не перевіряти, чи є в книги автор.
3. **Адреса**: `id` видано автоматично — це `rowid`.
4. **Повідець**: разом з автором зникли його книги.

## 2. rowid та INTEGER PRIMARY KEY

Звичайна таблиця — дерево, впорядковане за прихованим 64-бітним `rowid`. Стовпець, оголошений **саме** `INTEGER PRIMARY KEY`, стає його іменем:

```sql
CREATE TABLE a (id INTEGER PRIMARY KEY, v TEXT);
CREATE TABLE b (id INT PRIMARY KEY, v TEXT);
INSERT INTO a (v) VALUES ('x'), ('y');
INSERT INTO b (v) VALUES ('x'), ('y');
SELECT rowid, id, v FROM a;
SELECT rowid, id, v FROM b;
SELECT name, tbl_name FROM sqlite_schema WHERE type = 'index';
```

```text
╭────┬────┬───╮
│ id │ id │ v │
╞════╪════╪═══╡
│  1 │  1 │ x │
│  2 │  2 │ y │
╰────┴────┴───╯
╭───────┬──────┬───╮
│ rowid │  id  │ v │
╞═══════╪══════╪═══╡
│     1 │ NULL │ x │
│     2 │ NULL │ y │
╰───────┴──────┴───╯
╭──────────────────────┬──────────╮
│         name         │ tbl_name │
╞══════════════════════╪══════════╡
│ sqlite_autoindex_b_1 │ b        │
╰──────────────────────┴──────────╯
```

`INT PRIMARY KEY` — вже інше: окремий індекс, номер не видається, а `NULL` дозволено! Це давня помилка, залишена заради сумісності. У `STRICT` і `WITHOUT ROWID` вона не діє: там первинний ключ не приймає `NULL`.

### AUTOINCREMENT

```sql
CREATE TABLE plain (id INTEGER PRIMARY KEY, v);
CREATE TABLE auto (id INTEGER PRIMARY KEY AUTOINCREMENT, v);
INSERT INTO plain (v) VALUES (1), (2), (3);
INSERT INTO auto (v) VALUES (1), (2), (3);
DELETE FROM plain WHERE id = 3;
DELETE FROM auto WHERE id = 3;
INSERT INTO plain (v) VALUES ('new') RETURNING id;
INSERT INTO auto (v) VALUES ('new') RETURNING id;
SELECT * FROM sqlite_sequence;
```

```text
╭────╮
│ id │
╞════╡
│  3 │
╰────╯
╭────╮
│ id │
╞════╡
│  4 │
╰────╯
╭──────┬─────╮
│ name │ seq │
╞══════╪═════╡
│ auto │   4 │
╰──────┴─────╯
```

Без `AUTOINCREMENT` новий номер — найбільший наявний плюс один, тож номер видаленого **останнього** рядка повертається. `AUTOINCREMENT` веде окремий лічильник: номери не повторюються, вставка трохи дорожча. Він потрібен, коли старий номер могли зберегти деінде: у посиланні, журналі, іншій системі.

### WITHOUT ROWID

Таблиця, впорядкована за власним первинним ключем, без прихованого номера:

```sql
CREATE TABLE tags_a (note_id INTEGER, tag TEXT, PRIMARY KEY (note_id, tag)) STRICT;
CREATE TABLE tags_b (note_id INTEGER, tag TEXT, PRIMARY KEY (note_id, tag)) STRICT, WITHOUT ROWID;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50000) INSERT INTO tags_a SELECT i, 'tag-number-' || (i % 7) FROM n;
INSERT INTO tags_b SELECT * FROM tags_a;
SELECT CASE WHEN name GLOB '*tags_a*' THEN 'rowid table + index' ELSE 'without rowid' END AS kind, sum(pgsize) / 1024 AS kib FROM dbstat WHERE name <> 'sqlite_schema' GROUP BY 1;
```

```text
╭─────────────────────┬──────╮
│        kind         │ kib  │
╞═════════════════════╪══════╡
│ rowid table + index │ 2472 │
│ without rowid       │ 1144 │
╰─────────────────────┴──────╯
```

Ключ зберігається один раз, а не двічі. Пасує для складених і текстових ключів із **короткими** рядками: зв'язки «багато до багатьох», словники, налаштування. Для довгих рядків звичайна таблиця краща.

## 3. NOT NULL, DEFAULT, UNIQUE, CHECK

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  phone TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  starts_on TEXT, ends_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CONSTRAINT valid_period CHECK (ends_on > starts_on)
) STRICT;
INSERT INTO users (email) VALUES ('a@x.com'), ('b@x.com');
INSERT INTO users (email) VALUES ('A@X.COM');
INSERT INTO users (email, role) VALUES ('c@x.com', 'root');
INSERT INTO users (email, starts_on, ends_on) VALUES ('d@x.com', '2026-02-01', '2026-01-01');
INSERT INTO users (email, starts_on) VALUES ('e@x.com', '2026-02-01');
SELECT id, email, phone, role, ends_on, created_at IS NOT NULL AS dated FROM users;
```

```text
Error: UNIQUE constraint failed: users.email
Error: CHECK constraint failed: role IN ('user', 'admin')
Error: CHECK constraint failed: valid_period
╭────┬─────────┬───────┬──────┬─────────┬───────╮
│ id │  email  │ phone │ role │ ends_on │ dated │
╞════╪═════════╪═══════╪══════╪═════════╪═══════╡
│  1 │ a@x.com │ NULL  │ user │ NULL    │     1 │
│  2 │ b@x.com │ NULL  │ user │ NULL    │     1 │
│  3 │ e@x.com │ NULL  │ user │ NULL    │     1 │
╰────┴─────────┴───────┴──────┴─────────┴───────╯
```

- `UNIQUE` пропускає скільки завгодно `NULL` (стовпець `phone`).
- `CHECK` пропускає `NULL`: невідоме — не порушення. Рядок `e` пройшов.
- Вираз у `DEFAULT` пишуть у дужках.
- У `CHECK` не можна підзапитів і непостійних функцій (`random`, `date('now')`): правило між рядками виконує унікальний індекс або тригер.
- Ім'я `CONSTRAINT` потрапляє в текст помилки — застосунок може його розпізнати.

### Унікальність за умовою

```sql
CREATE TABLE addresses (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, city TEXT NOT NULL, is_main INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE UNIQUE INDEX one_main ON addresses (user_id) WHERE is_main = 1;
INSERT INTO addresses (user_id, city, is_main) VALUES (1, 'Kyiv', 1), (1, 'Lviv', 0), (1, 'Odesa', 0);
INSERT INTO addresses (user_id, city, is_main) VALUES (1, 'Dnipro', 1);
```

```text
Error: UNIQUE constraint failed: addresses.user_id
```

Частковий унікальний індекс — «не більш як одна основна адреса на користувача».

## 4. Зовнішні ключі

```sql
CREATE TABLE parent (id INTEGER PRIMARY KEY) STRICT;
CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent) STRICT;
PRAGMA foreign_keys;
INSERT INTO child VALUES (1, 77);
PRAGMA foreign_keys = ON;
INSERT INTO child VALUES (2, 78);
PRAGMA foreign_key_check;
```

```text
╭──────────────╮
│ foreign_keys │
╞══════════════╡
│            0 │
╰──────────────╯
Error: FOREIGN KEY constraint failed
╭───────┬───────┬────────┬──────╮
│ table │ rowid │ parent │ fkid │
╞═══════╪═══════╪════════╪══════╡
│ child │     1 │ parent │    0 │
╰───────┴───────┴────────┴──────╯
```

- Вимкнено за замовчуванням, діє на одне з'єднання, усередині транзакції не перемикається (мовчки).
- Увімкнення **не перевіряє наявне**: сироту `77` показує лише `foreign_key_check`.
- Деякі бібліотеки вмикають їх самі: так роблять `node:sqlite` і `better-sqlite3`. Консоль — ні.

### Дії

| Дія | Коли видаляють батька |
|---|---|
| `NO ACTION` (типово) | помилка наприкінці команди |
| `RESTRICT` | помилка негайно |
| `CASCADE` | видалити дітей |
| `SET NULL` | обірвати зв'язок |
| `SET DEFAULT` | поставити типове значення |

**Індекс на стовпці-посиланні SQLite не створює.** Без нього кожне видалення батька читає всю таблицю дітей:

```sql
PRAGMA foreign_keys = ON;
CREATE TABLE parent (id INTEGER PRIMARY KEY) STRICT;
CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent) STRICT;
EXPLAIN QUERY PLAN SELECT 1 FROM child WHERE parent_id = 1;
CREATE INDEX child_parent ON child (parent_id);
EXPLAIN QUERY PLAN SELECT 1 FROM child WHERE parent_id = 1;
```

```text
QUERY PLAN
`--SCAN child
QUERY PLAN
`--SEARCH child USING COVERING INDEX child_parent (parent_id=?)
```

Команда консолі `.lint fkey-indexes` перелічує забуті індекси.

### Відкладена перевірка

```sql
PRAGMA foreign_keys = ON;
CREATE TABLE teams (id INTEGER PRIMARY KEY, captain_id INTEGER NOT NULL REFERENCES players DEFERRABLE INITIALLY DEFERRED) STRICT;
CREATE TABLE players (id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL REFERENCES teams) STRICT;
BEGIN;
INSERT INTO teams VALUES (1, 10);
INSERT INTO players VALUES (10, 1);
COMMIT;
SELECT * FROM teams JOIN players ON players.id = captain_id;
```

```text
╭────┬────────────┬────┬─────────╮
│ id │ captain_id │ id │ team_id │
╞════╪════════════╪════╪═════════╡
│  1 │         10 │ 10 │       1 │
╰────┴────────────┴────┴─────────╯
```

Перевірку відкладено до `COMMIT`, тому два рядки можуть посилатися один на одного. Для разового випадку — `PRAGMA defer_foreign_keys = ON`.

## 5. Що робити з порушенням

SQLite має власне розширення — реакцію на порушення `UNIQUE`, `NOT NULL`, `CHECK` і первинного ключа:

| Варіант | Поведінка |
|---|---|
| `ABORT` (типово) | скасувати команду, транзакція живе |
| `FAIL` | зупинитися, зроблене командою лишити |
| `ROLLBACK` | скасувати всю транзакцію |
| `IGNORE` | пропустити рядок |
| `REPLACE` | **видалити** рядки, що заважають, і вставити новий |

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, code TEXT UNIQUE, note TEXT DEFAULT 'none') STRICT;
INSERT INTO t VALUES (1, 'a', 'first'), (2, 'b', 'second');
INSERT OR IGNORE INTO t (code) VALUES ('a'), ('c');
INSERT OR REPLACE INTO t (code) VALUES ('b');
SELECT * FROM t;
```

```text
╭────┬──────┬───────╮
│ id │ code │ note  │
╞════╪══════╪═══════╡
│  1 │ a    │ first │
│  3 │ c    │ none  │
│  4 │ b    │ none  │
╰────┴──────┴───────╯
```

`REPLACE` створив **новий** рядок: інший `id`, примітка втрачена, а з увімкненими ключами спрацював би `CASCADE`. Замість нього — `ON CONFLICT ... DO UPDATE` ([[10 Зміна даних у SQLite|нотатка 10]]).

`OR IGNORE` ковтає і `NOT NULL`, і `CHECK`, тобто ховає справжні помилки даних. Точніше — `ON CONFLICT (code) DO NOTHING`.

## 6. Обчислювані стовпці

```sql
CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  qty INTEGER NOT NULL, price INTEGER NOT NULL,
  total INTEGER GENERATED ALWAYS AS (qty * price) STORED,
  label TEXT AS (format('%d x %d', qty, price)) VIRTUAL
) STRICT;
INSERT INTO items (qty, price) VALUES (3, 40);
UPDATE items SET qty = 5;
SELECT * FROM items;
INSERT INTO items (qty, price, total) VALUES (1, 1, 1);
```

```text
╭────┬─────┬───────┬───────┬────────╮
│ id │ qty │ price │ total │ label  │
╞════╪═════╪═══════╪═══════╪════════╡
│  1 │   5 │    40 │   200 │ 5 x 40 │
╰────┴─────┴───────┴───────┴────────╯
Parse error: cannot INSERT into generated column "total"
```

`VIRTUAL` рахується під час читання (типово), `STORED` — під час запису й займає місце. На обидва можна поставити індекс. Через `ALTER TABLE` додають лише `VIRTUAL`.

## 7. Зміна таблиці

| Дія | Команда |
|---|---|
| перейменувати таблицю | `ALTER TABLE t RENAME TO t2` |
| перейменувати стовпець | `ALTER TABLE t RENAME COLUMN a TO b` (3.25+) |
| додати стовпець | `ALTER TABLE t ADD COLUMN c TEXT` |
| видалити стовпець | `ALTER TABLE t DROP COLUMN c` (3.35+) |
| змінити `NOT NULL` чи `CHECK` | `ALTER COLUMN`, `ADD CONSTRAINT`, `DROP CONSTRAINT` (3.53+) |
| інше: тип, ключі, `STRICT` | перебудова таблиці |

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, a TEXT UNIQUE, b TEXT) STRICT;
INSERT INTO t VALUES (1, 'x', NULL);
ALTER TABLE t ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
ALTER TABLE t ADD COLUMN must TEXT NOT NULL;
ALTER TABLE t ADD COLUMN made TEXT DEFAULT (datetime('now'));
ALTER TABLE t DROP COLUMN a;
ALTER TABLE t DROP COLUMN b;
SELECT * FROM t;
```

```text
Error: Cannot add a NOT NULL column with default value NULL
Error: Cannot add a column with non-constant default
Parse error: cannot drop UNIQUE column: "a"
╭────┬───┬────────╮
│ id │ a │ status │
╞════╪═══╪════════╡
│  1 │ x │ new    │
╰────┴───┴────────╯
```

- `ADD COLUMN` миттєвий: змінюється лише опис схеми. Старі рядки отримують типове значення під час читання, тому воно мусить бути сталим.
- `NOT NULL` вимагає типового значення.
- Стовпець з `UNIQUE`, `PRIMARY KEY`, індексом чи посиланням не видалити напряму.
- `DROP COLUMN` переписує таблицю.

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, age INTEGER) STRICT;
INSERT INTO t VALUES (1, 'Anna', 30), (2, 'Bob', -5);
ALTER TABLE t ALTER COLUMN name SET NOT NULL;
ALTER TABLE t ADD CONSTRAINT valid_age CHECK (age >= 0);
UPDATE t SET age = 5 WHERE id = 2;
ALTER TABLE t ADD CONSTRAINT valid_age CHECK (age >= 0);
.schema t
ALTER TABLE t DROP CONSTRAINT valid_age;
.schema t
```

```text
Error: constraint failed
CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER, CONSTRAINT valid_age CHECK (age >= 0)) STRICT;
CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER) STRICT;
```

Нове обмеження перевіряє наявні рядки. Перебудову таблиці для решти змін розібрано в [[20 Проєктування схеми і міграції|нотатці 20]].

## 8. Імена, тимчасові таблиці, схема

- Ім'я в подвійних лапках — ідентифікатор, в одинарних — рядок. Старі збірки приймали `"текст"` за рядок, якщо такого стовпця немає, — тиха помилка; нові консолі це вимикають (`DQS=0`), а багато бібліотек — ні.
- `CREATE TABLE IF NOT EXISTS` не порівнює структуру: стара таблиця лишиться старою.
- `CREATE TABLE new AS SELECT ...` копіює дані без ключів, обмежень та індексів.
- `CREATE TEMP TABLE` існує лише в цьому з'єднанні.

```sql
CREATE TABLE src (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE copy AS SELECT * FROM src;
.schema copy
```

```text
CREATE TABLE copy(id INT,email TEXT);
```

## 9. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`REFERENCES` одразу діє» | Лише з `PRAGMA foreign_keys = ON` |
| «`INT PRIMARY KEY` — те саме, що `INTEGER`» | Окремий індекс і без автономера |
| «Без `AUTOINCREMENT` номерів не буде» | Будуть; він лише не дає їх повторювати |
| «Первинний ключ завжди `NOT NULL`» | У звичайних таблицях — ні |
| «`INSERT OR REPLACE` оновлює» | Видаляє і вставляє |
| «Зовнішній ключ має індекс» | Створюйте самі |
| «`CHECK` відхилить `NULL`» | Невідоме проходить |
| «`WITHOUT ROWID` завжди швидше» | Лише для коротких рядків зі складеним чи текстовим ключем |

## 10. Шпаргалка

| Потреба | Запис |
|---|---|
| Номер рядка | `id INTEGER PRIMARY KEY` |
| Без повторення номерів | `... AUTOINCREMENT` |
| Таблиця зв'язків | `PRIMARY KEY (a_id, b_id)) STRICT, WITHOUT ROWID` |
| Увімкнути ключі | `PRAGMA foreign_keys = ON` |
| Знайти сиріт | `PRAGMA foreign_key_check` |
| Один активний на групу | `CREATE UNIQUE INDEX ... WHERE active = 1` |
| Перевірка | `CONSTRAINT name CHECK (...)` |
| Обчислюваний | `total INTEGER AS (qty * price)` |
| Стовпці таблиці | `PRAGMA table_info(t)`, `table_xinfo` — з обчислюваними |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що таке `rowid`?

**2.** Чим `INTEGER PRIMARY KEY` кращий за `INT PRIMARY KEY`?

**3.** Навіщо `AUTOINCREMENT`?

**4.** Як увімкнути зовнішні ключі?

**5.** Чи дозволяє `UNIQUE` кілька `NULL`?

**6.** Що робить `ON DELETE SET NULL`?

**7.** Коли пасує `WITHOUT ROWID`?

**8.** Чим `STORED` відрізняється від `VIRTUAL`?

**9.** Чому `ADD COLUMN` миттєвий?

**10.** Що робить `PRAGMA foreign_key_check`?

### Рівень 2. Передбачте

**11.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, v);
INSERT INTO t (v) VALUES ('a');
INSERT INTO t VALUES (100, 'b');
INSERT INTO t (v) VALUES ('c');
SELECT * FROM t;
```

**12.**

```sql
CREATE TABLE t (code TEXT PRIMARY KEY);
INSERT INTO t VALUES (NULL), (NULL);
SELECT count(*) FROM t;
```

**13.**

```sql
CREATE TABLE t (n INTEGER CHECK (n > 0)) STRICT;
INSERT INTO t VALUES (NULL);
INSERT INTO t VALUES (0);
SELECT quote(n) AS n FROM t;
```

**14.**

```sql
CREATE TABLE t (a UNIQUE, b DEFAULT 'none');
INSERT INTO t VALUES (1, 'x');
REPLACE INTO t (a) VALUES (1);
SELECT rowid, * FROM t;
```

**15.**

```sql
CREATE TABLE p (id INTEGER PRIMARY KEY);
CREATE TABLE c (p_id INTEGER REFERENCES p ON DELETE SET NULL);
PRAGMA foreign_keys = ON;
INSERT INTO p VALUES (1);
INSERT INTO c VALUES (1), (NULL);
DELETE FROM p;
SELECT quote(p_id) AS p_id FROM c;
```

**16.**

```sql
CREATE TABLE p (id INTEGER PRIMARY KEY);
CREATE TABLE c (p_id INTEGER REFERENCES p);
BEGIN;
PRAGMA foreign_keys = ON;
INSERT INTO c VALUES (5);
COMMIT;
SELECT count(*) FROM c;
```

**17.**

```sql
CREATE TABLE t (n INTEGER UNIQUE);
INSERT INTO t VALUES (1);
INSERT INTO t VALUES (2), (1), (3);
INSERT OR IGNORE INTO t VALUES (4), (1), (5);
SELECT group_concat(n) AS n FROM t;
```

**18.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, a, b AS (a * 2));
INSERT INTO t (a) VALUES (4);
SELECT * FROM t;
UPDATE t SET b = 10;
```

**19.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY);
INSERT INTO t VALUES (1);
ALTER TABLE t ADD COLUMN n INTEGER NOT NULL DEFAULT 7;
INSERT INTO t (id) VALUES (2);
SELECT * FROM t;
```

**20.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, n INTEGER UNIQUE);
INSERT INTO t VALUES (1, 1), (2, 2), (3, 3);
UPDATE t SET n = n + 1;
SELECT group_concat(n) AS n FROM t;
```

### Рівень 3. Напишіть

**21.** Таблиці студентів, курсів і записів на курс з оцінкою 0–100.

**22.** Не більш як одне активне бронювання на місце.

**23.** Таблиця налаштувань «ключ — значення».

**24.** Перелік усіх зовнішніх ключів бази.

**25.** Таблиця, де рівно одне з полів `email` і `phone` заповнене.

**26.** Обчислюваний домен з адреси пошти й індекс на ньому.

**27.** Таблиця рівно з одним рядком.

**28.** Дерево категорій із забороною бути власним батьком.

**29.** Знайти всі порушення зовнішніх ключів після імпорту.

**30.** Зробити стовпець `NOT NULL` у версії 3.53 та в старішій.

### Рівень 4. Діагноз

**31.** Після видалення клієнта з консолі його замовлення залишилися, а через застосунок — зникають.

**32.** Нове замовлення отримало номер торік видаленого, і в архіві два різні під одним номером.

**33.** Після `INSERT OR REPLACE INTO users` зникли всі коментарі користувачів.

**34.** Видалення категорії триває секунди.

**35.** `Cannot add a NOT NULL column with default value NULL`.

**36.** `UPDATE t SET n = n + 1` падає на `UNIQUE`.

**37.** `foreign key mismatch`.

**38.** Імпорт із `OR IGNORE` «успішний», а рядків удвічі менше.

**39.** У новій таблиці, зробленій через `CREATE TABLE AS`, з'явилися дублікати.

**40.** `WHERE status = "paid"` на одному сервері працює, на іншому — `no such column: paid`.

### Рівень 5. Рішення

**41.** Правила перевіряти в застосунку чи в базі?

**42.** `CASCADE` чи заборона видалення для замовлень клієнта?

**43.** Природний ключ (пошта) чи сурогатний?

**44.** Чи ставити `AUTOINCREMENT` всюди?

**45.** Перелік станів: `CHECK` чи довідкова таблиця?

**46.** Вимкнути зовнішні ключі на час великого імпорту?

**47.** Обчислюваний стовпець чи подання?

**48.** `WITHOUT ROWID` для таблиці статей із UUID?

**49.** М'яке видалення й унікальна пошта. Як поєднати?

**50.** Складіть перелік перевірок для огляду нової таблиці.

### Відповіді

**1.** Прихований 64-бітний номер рядка, за яким упорядковано таблицю.

**2.** Він і є `rowid`: без зайвого індексу, номер видається сам, `NULL` неможливий.

**3.** Щоб номери видалених рядків не поверталися.

**4.** `PRAGMA foreign_keys = ON` на кожному з'єднанні.

**5.** Так.

**6.** Обнуляє посилання в дітей.

**7.** Короткі рядки зі складеним або текстовим ключем.

**8.** Записаний у файл проти обчисленого під час читання.

**9.** Змінюється лише текст схеми, рядки не чіпаються.

**10.** Шукає рядки з посиланням у нікуди.

**11.** Наступний номер — найбільший плюс один.

```text
╭─────┬───╮
│ id  │ v │
╞═════╪═══╡
│   1 │ a │
│ 100 │ b │
│ 101 │ c │
╰─────┴───╯
```

**12.** Ключ не `INTEGER` і таблиця не `STRICT`: `NULL` дозволено, ще й двічі.

```text
╭──────────╮
│ count(*) │
╞══════════╡
│        2 │
╰──────────╯
```

**13.**

```text
Error: CHECK constraint failed: n > 0
╭──────╮
│  n   │
╞══════╡
│ NULL │
╰──────╯
```

**14.** Старий рядок видалено, новий має свій номер і типове `b`.

```text
╭───────┬───┬──────╮
│ rowid │ a │  b   │
╞═══════╪═══╪══════╡
│     2 │ 1 │ none │
╰───────┴───┴──────╯
```

**15.**

```text
╭──────╮
│ p_id │
╞══════╡
│ NULL │
│ NULL │
╰──────╯
```

**16.** Усередині транзакції перемикач не діє.

```text
╭──────────╮
│ count(*) │
╞══════════╡
│        1 │
╰──────────╯
```

**17.** Перша багаторядкова вставка скасована цілком, друга пропустила лише дублікат.

```text
Error: UNIQUE constraint failed: t.n
╭───────╮
│   n   │
╞═══════╡
│ 1,4,5 │
╰───────╯
```

**18.**

```text
╭────┬───┬───╮
│ id │ a │ b │
╞════╪═══╪═══╡
│  1 │ 4 │ 8 │
╰────┴───┴───╯
Parse error: cannot UPDATE generated column "b"
```

**19.** Старий рядок теж отримав 7.

```text
╭────┬───╮
│ id │ n │
╞════╪═══╡
│  1 │ 7 │
│  2 │ 7 │
╰────┴───╯
```

**20.** Унікальність перевіряється після кожного рядка: 1 → 2 зіткнулося з наявною 2.

```text
Error: UNIQUE constraint failed: t.n
╭───────╮
│   n   │
╞═══════╡
│ 1,2,3 │
╰───────╯
```

**21.**

```sql
CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE enrollments (
  student_id INTEGER NOT NULL REFERENCES students ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses,
  grade INTEGER CHECK (grade BETWEEN 0 AND 100),
  PRIMARY KEY (student_id, course_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX enrollments_course ON enrollments (course_id);
```

**22.** `CREATE UNIQUE INDEX one_active ON bookings (seat_id) WHERE status = 'active'`.

**23.** `CREATE TABLE settings (key TEXT PRIMARY KEY, value ANY) STRICT, WITHOUT ROWID`.

**24.**

```sql
SELECT s.name AS child, f."from" AS col, f."table" AS parent, f.on_delete FROM sqlite_schema s, pragma_foreign_key_list(s.name) f WHERE s.type = 'table';
```

```text
╭─────────────┬─────────────┬───────────┬───────────╮
│    child    │     col     │  parent   │ on_delete │
╞═════════════╪═════════════╪═══════════╪═══════════╡
│ customers   │ referred_by │ customers │ NO ACTION │
│ orders      │ customer_id │ customers │ NO ACTION │
│ order_items │ product_id  │ products  │ NO ACTION │
│ order_items │ order_id    │ orders    │ NO ACTION │
╰─────────────┴─────────────┴───────────┴───────────╯
```

```sql
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT, referred_by INTEGER REFERENCES customers) STRICT;
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL) STRICT;
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers, status TEXT NOT NULL, created_on TEXT NOT NULL) STRICT;
CREATE TABLE order_items (order_id INTEGER REFERENCES orders, product_id INTEGER REFERENCES products, qty INTEGER NOT NULL, price INTEGER NOT NULL, PRIMARY KEY (order_id, product_id)) STRICT, WITHOUT ROWID;

INSERT INTO customers VALUES (1, 'Anna', 'Kyiv', NULL), (2, 'Bob', 'Lviv', 1), (3, 'Carol', NULL, 1), (4, 'Dan', 'Kyiv', 2), (5, 'Eve', 'Odesa', NULL);
INSERT INTO products VALUES (1, 'Lamp', 'light', 40), (2, 'Bulb', 'light', 5), (3, 'Desk', 'furniture', 200), (4, 'Chair', 'furniture', 90), (5, 'Mug', 'kitchen', 12);
INSERT INTO orders VALUES (101, 1, 'paid', '2026-05-03'), (102, 2, 'paid', '2026-05-20'), (103, 1, 'new', '2026-06-01'), (104, 4, 'cancelled', '2026-06-11'), (105, 2, 'paid', '2026-06-15'), (106, 3, 'paid', '2026-07-02');
INSERT INTO order_items VALUES (101, 1, 2, 40), (101, 2, 4, 5), (102, 3, 1, 180), (103, 4, 2, 90), (104, 1, 1, 40), (105, 2, 10, 4), (105, 5, 3, 12), (106, 3, 1, 200), (106, 4, 4, 85);
```

**25.** `CHECK ((email IS NULL) <> (phone IS NULL))`.

**26.**

```sql
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL, domain TEXT AS (substr(email, instr(email, '@') + 1))) STRICT;
CREATE INDEX users_domain ON users (domain);
INSERT INTO users (email) VALUES ('a@x.com'), ('b@y.org');
SELECT domain FROM users WHERE domain = 'y.org';
```

```text
╭────────╮
│ domain │
╞════════╡
│ y.org  │
╰────────╯
```

**27.** `CREATE TABLE app (id INTEGER PRIMARY KEY CHECK (id = 1), ...) STRICT`.

**28.** `parent_id INTEGER REFERENCES categories CHECK (parent_id <> id)`. Довші цикли — тригер або перевірка в коді.

**29.** `PRAGMA foreign_key_check` — таблиця, номер рядка, батько.

**30.** `ALTER TABLE t ALTER COLUMN c SET NOT NULL`; у старішій — перебудова таблиці.

**31.** Консоль не вмикає ключів, драйвер вмикає. Рядок у `~/.sqliterc`.

**32.** Видалено останній рядок, номер повернувся. `AUTOINCREMENT`.

**33.** `REPLACE` видалив користувачів, спрацював `CASCADE`. `ON CONFLICT DO UPDATE`.

**34.** Немає індексу на `category_id` у товарах.

**35.** Старі рядки не мали б значення. Дати `DEFAULT` або додати без `NOT NULL`, заповнити, потім посилити.

**36.** Проміжний збіг. Два кроки: `n = -n`, потім `n = -n + 1`.

**37.** Посилання на стовпці без первинного ключа чи `UNIQUE` або різна кількість стовпців.

**38.** Ігноруються й порушення `NOT NULL` та `CHECK`. `ON CONFLICT (key) DO NOTHING` і звірка кількості.

**39.** Команда не переносить ключів і обмежень.

**40.** Подвійні лапки — ідентифікатор; одна збірка поблажлива, друга ні. Одинарні лапки.

**41.** Обидва: застосунок — для зрозумілого повідомлення, база — для гарантії.

**42.** Заборона або архівування: замовлення — облік. `CASCADE` — для частин цілого (рядки замовлення).

**43.** Сурогатний `id` і `UNIQUE` на пошті: пошта змінюється.

**44.** Ні: лише де номер виходить за межі бази. Ціна — додатковий запис у `sqlite_sequence`.

**45.** Сталий короткий перелік — `CHECK`; перелік із назвами чи правками адміністратора — таблиця.

**46.** Можна, якщо після імпорту виконати `foreign_key_check` і не вмикати застосунок до перевірки. Часто простіше — імпорт у правильному порядку.

**47.** Стовпець — коли потрібен індекс або формула стосується одного рядка; подання — коли з'єднують таблиці.

**48.** Ні: рядки довгі, дерево стане глибоким. Звичайна таблиця з `id INTEGER PRIMARY KEY` та унікальним UUID.

**49.** `CREATE UNIQUE INDEX ... ON users (email) WHERE deleted_at IS NULL`.

**50.** `STRICT`; ключ; `NOT NULL` усюди, де немає підстав для `NULL`; `CHECK` на діапазони й переліки; унікальність бізнес-ключів; посилання з дією та індексом; типи дат і грошей; сталі імена.
