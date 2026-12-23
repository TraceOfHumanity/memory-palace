# JSON

SQLite вміє читати, шукати, змінювати й складати JSON просто в запиті. Це зручно для полів, склад яких наперед невідомий: налаштувань, відповідей чужих API, подій. Ця нотатка — про два вигляди зберігання, шляхи, перетворення в таблицю й назад, індекси та межу, за якою стовпець кращий.

Пов'язані нотатки: [[03 Типи й спорідненість|Типи й спорідненість]], [[10 Зміна даних у SQLite|Зміна даних]], [[13 Індекси|Індекси]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти JSON у базі

### Конверт у клітинці

Стовпець — клітинка, JSON — конверт у ній. База вміє зазирнути всередину, але сортує конверти, а не аркуші, доки ви не дасте індекс.

### Шлях у теці

`$.address.city` — як шлях до файлу: від кореня вглиб. `$[0]` — перший елемент.

### Двосторонній перекладач

`json_each` розгортає масив у рядки, `json_group_array` згортає рядки в масив. Між ними — звичайний SQL.

### Текст чи розібраний

Текстовий JSON щоразу читають із початку. JSONB — той самий вміст із покажчиками довжин: розбирати не треба.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL CHECK (json_valid(data))) STRICT;
INSERT INTO users VALUES
  (1, 'Anna', '{"city":"Kyiv","tags":["admin","dev"],"age":30,"address":{"zip":"01001"}}'),
  (2, 'Bob', '{"city":"Lviv","tags":["dev"],"age":null}'),
  (3, 'Carol', '{"tags":[],"active":true}');
```

```sql
SELECT name, data ->> '$.city' AS city, data ->> 'age' AS age, data -> '$.tags' AS tags FROM users;
SELECT name, t.value AS tag FROM users, json_each(users.data, '$.tags') AS t;
SELECT json_group_array(name) AS names FROM users WHERE data ->> 'city' IS NOT NULL;
```

```text
╭───────┬──────┬──────┬─────────────────╮
│ name  │ city │ age  │      tags       │
╞═══════╪══════╪══════╪═════════════════╡
│ Anna  │ Kyiv │   30 │ ["admin","dev"] │
│ Bob   │ Lviv │ NULL │ ["dev"]         │
│ Carol │ NULL │ NULL │ []              │
╰───────┴──────┴──────┴─────────────────╯
╭──────┬───────╮
│ name │  tag  │
╞══════╪═══════╡
│ Anna │ admin │
│ Anna │ dev   │
│ Bob  │ dev   │
╰──────┴───────╯
╭────────────────╮
│     names      │
╞════════════════╡
│ ["Anna","Bob"] │
╰────────────────╯
```

1. **Конверт**: таблиця має три стовпці, а поля — всередині.
2. **Шлях**: `$.city` або коротко `city`.
3. **Перекладач**: масив міток став рядками, імена — масивом.
4. **Текст**: кожен `->>` знову читав рядок; для великих документів це помітно.

## 2. Читання

| Запис | Повертає |
|---|---|
| `data -> '$.a'` | JSON-текст: рядок у лапках, `'null'` |
| `data ->> '$.a'` | значення SQL: текст, число, `NULL` |
| `json_extract(data, '$.a')` | те саме, що `->>`; кілька шляхів — масив |
| `json_type(data, '$.a')` | назва типу або `NULL`, якщо поля немає |
| `json_array_length(data, '$.a')` | довжина масиву |

```sql
SELECT name, data -> 'age' AS arrow, data ->> 'age' AS double_arrow, json_type(data, '$.age') AS type, typeof(data ->> 'age') AS sql_type FROM users;
SELECT data ->> '$.tags[0]' AS first, data ->> '$.tags[#-1]' AS last, data ->> '$.address.zip' AS zip, json_array_length(data, '$.tags') AS n FROM users WHERE id = 1;
SELECT data ->> 'active' AS active, typeof(data ->> 'active') AS t FROM users WHERE id = 3;
```

```text
╭───────┬───────┬──────────────┬─────────┬──────────╮
│ name  │ arrow │ double_arrow │  type   │ sql_type │
╞═══════╪═══════╪══════════════╪═════════╪══════════╡
│ Anna  │ 30    │           30 │ integer │ integer  │
│ Bob   │ null  │ NULL         │ null    │ null     │
│ Carol │ NULL  │ NULL         │ NULL    │ null     │
╰───────┴───────┴──────────────┴─────────┴──────────╯
╭───────┬──────┬───────┬───╮
│ first │ last │  zip  │ n │
╞═══════╪══════╪═══════╪═══╡
│ admin │ dev  │ 01001 │ 2 │
╰───────┴──────┴───────┴───╯
╭────────┬─────────╮
│ active │    t    │
╞════════╪═════════╡
│      1 │ integer │
╰────────┴─────────╯
```

- «Поля немає» і «поле дорівнює `null`» через `->>` однакові: розрізняє `json_type`.
- `true` і `false` стають 1 і 0.
- Ключ із крапкою або пробілом беруть у лапки: `'$."first name"'`.
- Права частина `->>` без `$` — ім'я ключа або номер елемента: `data ->> 0`. Від'ємний номер — з кінця (3.47+).

### Пастка порівняння

```sql
SELECT count(*) AS arrow FROM users WHERE data -> 'city' = 'Kyiv';
SELECT count(*) AS double_arrow FROM users WHERE data ->> 'city' = 'Kyiv';
SELECT count(*) AS num_as_text FROM users WHERE data ->> 'age' = '30';
SELECT count(*) AS num FROM users WHERE data ->> 'age' = 30;
```

```text
╭───────╮
│ arrow │
╞═══════╡
│     0 │
╰───────╯
╭──────────────╮
│ double_arrow │
╞══════════════╡
│            1 │
╰──────────────╯
╭─────────────╮
│ num_as_text │
╞═════════════╡
│           0 │
╰─────────────╯
╭─────╮
│ num │
╞═════╡
│   1 │
╰─────╯
```

`->` повернув `"Kyiv"` з лапками, а число 30 не рівне тексту `'30'`: вираз не має спорідненості.

## 3. Розгортання: json_each і json_tree

```sql
SELECT key, value, type, atom, fullkey FROM json_each('{"a":1,"b":[2,3],"c":"x"}');
SELECT fullkey, type, atom FROM json_tree('{"a":{"b":[10,20]}}') WHERE atom IS NOT NULL;
SELECT DISTINCT name FROM users, json_each(data, '$.tags') WHERE value = 'dev';
```

```text
╭─────┬───────┬─────────┬──────┬─────────╮
│ key │ value │  type   │ atom │ fullkey │
╞═════╪═══════╪═════════╪══════╪═════════╡
│ a   │     1 │ integer │    1 │ $.a     │
│ b   │ [2,3] │ array   │ NULL │ $.b     │
│ c   │ x     │ text    │ x    │ $.c     │
╰─────┴───────┴─────────┴──────┴─────────╯
╭──────────┬─────────┬──────╮
│ fullkey  │  type   │ atom │
╞══════════╪═════════╪══════╡
│ $.a.b[0] │ integer │   10 │
│ $.a.b[1] │ integer │   20 │
╰──────────┴─────────┴──────╯
╭──────╮
│ name │
╞══════╡
│ Anna │
│ Bob  │
╰──────╯
```

- `json_each` — лише верхній рівень, `json_tree` — уся глибина.
- Порожній масив рядків не дає: `Carol` зникла б зі звіту. Зберегти — `LEFT JOIN json_each(...)`.

Які ключі взагалі трапляються:

```sql
SELECT key, type, count(*) AS n FROM users, json_each(data) GROUP BY key, type ORDER BY key;
```

```text
╭─────────┬─────────┬───╮
│   key   │  type   │ n │
╞═════════╪═════════╪═══╡
│ active  │ true    │ 1 │
│ address │ object  │ 1 │
│ age     │ integer │ 1 │
│ age     │ null    │ 1 │
│ city    │ text    │ 2 │
│ tags    │ array   │ 3 │
╰─────────┴─────────┴───╯
```

### Пакет одним параметром

```sql
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL) STRICT;
INSERT INTO products (name, price)
SELECT value ->> 'name', value ->> 'price' FROM json_each('[{"name":"Lamp","price":40},{"name":"Mug","price":12}]');
SELECT * FROM products WHERE id IN (SELECT value FROM json_each('[2,7]'));
```

```text
╭────┬──────┬───────╮
│ id │ name │ price │
╞════╪══════╪═══════╡
│  2 │ Mug  │    12 │
╰────┴──────┴───────╯
```

Один підготовлений запит приймає пакет будь-якого розміру.

## 4. Побудова

```sql
SELECT json_object('id', id, 'name', name, 'tags', data -> '$.tags') AS js FROM users WHERE id = 1;
SELECT json_array(1, 'a', NULL, json('[2]'), '[2]') AS arr;
SELECT json_group_object(name, data ->> 'city') AS cities FROM users;
```

```text
╭───────────────────────────────────────────────╮
│                      js                       │
╞═══════════════════════════════════════════════╡
│ {"id":1,"name":"Anna","tags":["admin","dev"]} │
╰───────────────────────────────────────────────╯
╭────────────────────────╮
│          arr           │
╞════════════════════════╡
│ [1,"a",null,[2],"[2]"] │
╰────────────────────────╯
╭───────────────────────────────────────────╮
│                  cities                   │
╞═══════════════════════════════════════════╡
│ {"Anna":"Kyiv","Bob":"Lviv","Carol":null} │
╰───────────────────────────────────────────╯
```

Останній елемент другого запиту — **рядок**, а не масив: текст треба обгорнути `json(...)`. Результати самих JSON-функцій і `->` вбудовуються як JSON.

### Вкладена відповідь одним запитом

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

```sql
SELECT json_pretty(json_object(
  'id', o.id, 'status', o.status,
  'customer', json_object('id', c.id, 'name', c.name),
  'items', json((SELECT json_group_array(json_object('product', p.name, 'qty', i.qty) ORDER BY p.id) FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = o.id))
)) AS js
FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = 101;
```

```text
╭────────────────────────────────╮
│               js               │
╞════════════════════════════════╡
│ {                              │
│     "id": 101,                 │
│     "status": "paid",          │
│     "customer": {              │
│         "id": 1,               │
│         "name": "Anna"         │
│     },                         │
│     "items": [                 │
│         {                      │
│             "product": "Lamp", │
│             "qty": 2           │
│         },                     │
│         {                      │
│             "product": "Bulb", │
│             "qty": 4           │
│         }                      │
│     ]                          │
│ }                              │
╰────────────────────────────────╯
```

Дерево для API зібрано без розмноження рядків. Обгортка `json(...)` навколо підзапиту обов'язкова: на межі підзапиту значення втрачає позначку JSON і стає звичайним текстом у лапках. `json_pretty` — з 3.46.

## 5. Зміна

| Функція | Поле є | Поля немає |
|---|---|---|
| `json_set` | замінює | створює |
| `json_insert` | не чіпає | створює |
| `json_replace` | замінює | не чіпає |
| `json_remove` | видаляє | — |
| `json_patch` | зливає об'єкт, `null` видаляє | створює |

```sql
WITH d(j) AS (VALUES ('{"a":1,"list":[1,2]}'))
SELECT json_set(j, '$.a', 9, '$.b', 2) AS set_, json_insert(j, '$.a', 9, '$.b', 2) AS insert_, json_replace(j, '$.a', 9, '$.b', 2) AS replace_ FROM d;
WITH d(j) AS (VALUES ('{"a":1,"list":[1,2]}'))
SELECT json_insert(j, '$.list[#]', 3) AS appended, json_remove(j, '$.list[0]') AS removed, json_patch(j, '{"a":null,"c":{"x":1}}') AS patched FROM d;
SELECT json_set('{}', '$.x', '[1]') AS text_value, json_set('{}', '$.x', json('[1]')) AS json_value, json_set('{}', '$.ok', json('true')) AS bool;
```

```text
╭────────────────────────────┬────────────────────────────┬──────────────────────╮
│            set_            │          insert_           │       replace_       │
╞════════════════════════════╪════════════════════════════╪══════════════════════╡
│ {"a":9,"list":[1,2],"b":2} │ {"a":1,"list":[1,2],"b":2} │ {"a":9,"list":[1,2]} │
╰────────────────────────────┴────────────────────────────┴──────────────────────╯
╭────────────────────────┬────────────────────┬────────────────────────────╮
│        appended        │      removed       │          patched           │
╞════════════════════════╪════════════════════╪════════════════════════════╡
│ {"a":1,"list":[1,2,3]} │ {"a":1,"list":[2]} │ {"list":[1,2],"c":{"x":1}} │
╰────────────────────────┴────────────────────┴────────────────────────────╯
╭─────────────┬────────────┬─────────────╮
│ text_value  │ json_value │    bool     │
╞═════════════╪════════════╪═════════════╡
│ {"x":"[1]"} │ {"x":[1]}  │ {"ok":true} │
╰─────────────┴────────────┴─────────────╯
```

```sql
UPDATE users SET data = json_set(data, '$.city', 'Odesa', '$.visits', coalesce(data ->> 'visits', 0) + 1) WHERE id = 3 RETURNING data;
```

```text
╭─────────────────────────────────────────────────────╮
│                        data                         │
╞═════════════════════════════════════════════════════╡
│ {"tags":[],"active":true,"city":"Odesa","visits":1} │
╰─────────────────────────────────────────────────────╯
```

База переписує **весь** рядок, навіть коли змінено одне поле. Лічильник у великому документі — поганий задум.

## 6. JSONB

З версії 3.45 є двійковий вигляд. Функції з префіксом `jsonb_` повертають `BLOB`, а читають обидва вигляди всі функції.

```sql
CREATE TABLE d (id INTEGER PRIMARY KEY, j BLOB NOT NULL CHECK (json_valid(j, 8))) STRICT;
INSERT INTO d (j) VALUES (jsonb('{"a": 1, "b": [1, 2]}'));
SELECT typeof(j) AS type, length(j) AS bytes, j ->> '$.b[1]' AS v, json(j) AS text FROM d;
UPDATE d SET j = jsonb_set(j, '$.a', 5) RETURNING json(j) AS text;
```

```text
╭──────┬───────┬───┬───────────────────╮
│ type │ bytes │ v │       text        │
╞══════╪═══════╪═══╪═══════════════════╡
│ blob │    12 │ 2 │ {"a":1,"b":[1,2]} │
╰──────┴───────┴───┴───────────────────╯
╭───────────────────╮
│       text        │
╞═══════════════════╡
│ {"a":5,"b":[1,2]} │
╰───────────────────╯
```

- JSONB у SQLite й у PostgreSQL — **різні формати**; назовні віддають тільки `json(j)`.
- Виграш — на великих документах і частому читанні. Для коротких різниця непомітна, а текст видно в консолі.
- `json_valid(x)` перевіряє текст, `json_valid(x, 8)` — строго JSONB, `json_valid(x, 6)` — текст із послабленнями JSON5 або JSONB.

## 7. Індекси

```sql
EXPLAIN QUERY PLAN SELECT name FROM users WHERE data ->> '$.city' = 'Kyiv';
CREATE INDEX users_city ON users (data ->> '$.city');
EXPLAIN QUERY PLAN SELECT name FROM users WHERE data ->> '$.city' = 'Kyiv';
EXPLAIN QUERY PLAN SELECT name FROM users WHERE json_extract(data, '$.city') = 'Kyiv';
EXPLAIN QUERY PLAN SELECT name FROM users WHERE data ->> 'city' = 'Kyiv';
```

```text
QUERY PLAN
`--SCAN users
QUERY PLAN
`--SEARCH users USING INDEX users_city (<expr>=?)
QUERY PLAN
`--SCAN users
QUERY PLAN
`--SCAN users
```

Вираз у запиті має збігатися з індексом **дослівно**: інша форма шляху — і знову повне читання. Надійніше сховати його в обчислюваний стовпець:

```sql
ALTER TABLE users ADD COLUMN city TEXT AS (data ->> '$.city');
CREATE INDEX users_city ON users (city);
EXPLAIN QUERY PLAN SELECT name FROM users WHERE city = 'Kyiv';
SELECT name, city FROM users WHERE city = 'Kyiv';
```

```text
QUERY PLAN
`--SEARCH users USING INDEX users_city (city=?)
╭──────┬──────╮
│ name │ city │
╞══════╪══════╡
│ Anna │ Kyiv │
╰──────┴──────╯
```

Стовпець `VIRTUAL` не займає місця, додається миттєво, а запит читається як звичайний.

### Масиви

Індексу «містить елемент», як GIN у PostgreSQL, немає. Мітки, за якими шукають, — окрема таблиця:

```sql
CREATE TABLE user_tags (tag TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (tag, user_id)) STRICT, WITHOUT ROWID;
INSERT INTO user_tags SELECT value, users.id FROM users, json_each(data, '$.tags');
EXPLAIN QUERY PLAN SELECT user_id FROM user_tags WHERE tag = 'dev';
```

```text
QUERY PLAN
`--SEARCH user_tags USING PRIMARY KEY (tag=?)
```

## 8. Коли стовпець, коли JSON

| Стовпець | JSON |
|---|---|
| поле є майже завжди | набір полів різний |
| фільтр, сортування, звіт | читають цілим документом |
| потрібні тип і обмеження | формат визначає хтось інший |
| часто змінюється окремо | записується раз |
| посилання на іншу таблицю | дерево налаштувань |

Поширений підхід — гібрид: ключі, стани, суми й дати у стовпцях, решта — в одному полі JSON.

Перевіряти склад можна обмеженням:

```sql
CREATE TABLE settings (
  user_id INTEGER PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_type(data) = 'object' AND json_type(data, '$.theme') IS 'text' AND data ->> '$.theme' IN ('light', 'dark'))
) STRICT;
INSERT INTO settings VALUES (1, '{"theme":"dark"}');
INSERT INTO settings VALUES (2, '{"theme":"pink"}');
INSERT INTO settings VALUES (3, '{}');
SELECT * FROM settings;
```

```text
Error: CHECK constraint failed: json_type(data) = 'object' AND json_type(data, '$.theme') IS 'text' AND data ->> '$.theme' IN ('light', 'dark')
Error: CHECK constraint failed: json_type(data) = 'object' AND json_type(data, '$.theme') IS 'text' AND data ->> '$.theme' IN ('light', 'dark')
╭─────────┬──────────────────╮
│ user_id │       data       │
╞═════════╪══════════════════╡
│       1 │ {"theme":"dark"} │
╰─────────┴──────────────────╯
```

`IS` замість `=` відхиляє й відсутнє поле: з `=` вийшло б `NULL`, а `CHECK` його пропускає.

## 9. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`->` і `->>` однакові» | Перша лишає лапки |
| «`json` — тип стовпця» | Це `TEXT` або `BLOB` |
| «Хибний JSON не збережеться» | Лише з `CHECK (json_valid(...))` |
| «`null` і відсутнє поле різні для `->>`» | Обидва `NULL` |
| «Індекс знайде будь-який запис шляху» | Лише той самий вираз |
| «`json_set` міняє таблицю» | Повертає нове значення |
| «Оновлення одного поля дешеве» | Переписується рядок |
| «JSONB можна віддати клієнтові» | Спершу `json(...)` |

## 10. Шпаргалка

| Потреба | Запис |
|---|---|
| Поле | `data ->> '$.a.b'` |
| Останній елемент | `data ->> '$.list[#-1]'` |
| Поле є? | `json_type(data, '$.a') IS NOT NULL` |
| Масив → рядки | `FROM t, json_each(t.data, '$.list')` |
| Рядки → масив | `json_group_array(json_object(...))` |
| Записати поле | `json_set(data, '$.a', ?)` |
| Дописати в масив | `json_insert(data, '$.list[#]', ?)` |
| Злити зміни | `json_patch(data, ?)` |
| Індекс | обчислюваний стовпець і `CREATE INDEX` |
| Гарний вигляд | `json_pretty(data)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим `->` відрізняється від `->>`?

**2.** У якому типі стовпця зберігають JSON?

**3.** Як перевірити, що значення — правильний JSON?

**4.** Що робить `json_each`?

**5.** Чим `json_set` відрізняється від `json_insert`?

**6.** Як узяти останній елемент масиву?

**7.** Що таке JSONB у SQLite?

**8.** Як зробити пошук за полем швидким?

**9.** Чим `json_tree` відрізняється від `json_each`?

**10.** Як `json_patch` видаляє поле?

### Рівень 2. Передбачте

**11.**

```sql
SELECT '{"a":"x"}' -> 'a' AS one, '{"a":"x"}' ->> 'a' AS two, '{"a":"x"}' ->> 'b' AS three;
```

**12.**

```sql
SELECT json_array(1, '1', '[1]', json('[1]')) AS v;
```

**13.**

```sql
SELECT count(*) AS n FROM json_each('[1,[2,3],{"a":4}]');
```

**14.**

```sql
SELECT json_set('{"a":1}', '$.b.c', 2) AS x, json_set('{"a":1}', '$.a.c', 2) AS y;
```

**15.**

```sql
SELECT '{"n":5}' ->> 'n' = '5' AS a, '{"n":5}' ->> 'n' = 5 AS b, '{"n":"5"}' ->> 'n' = 5 AS c;
```

**16.**

```sql
SELECT json_patch('{"a":1,"b":{"x":1,"y":2}}', '{"b":{"x":null},"c":3}') AS v;
```

**17.**

```sql
SELECT json_valid('{"a":1}') AS a, json_valid('{a:1}') AS b, json_valid('{a:1}', 6) AS json5, json_valid('5') AS d;
```

**18.**

```sql
SELECT json('{ "b" : 1 , "a" : [ 1 , 2 ] , "b" : 3 }') AS v, '{"b":1,"b":3}' ->> 'b' AS dup;
```

**19.**

```sql
SELECT name, count(t.value) AS tags FROM users LEFT JOIN json_each(data, '$.tags') t GROUP BY users.id;
```

**20.**

```sql
SELECT 'not json' ->> 'a' AS v;
```

### Рівень 3. Напишіть

**21.** Користувачі з міткою `admin`.

**22.** Додати мітку, якщо її ще немає.

**23.** Видалити мітку `dev` у всіх.

**24.** Перейменувати ключ `city` на `town`.

**25.** Середній вік, ураховуючи лише числові значення.

**26.** Вставити масив об'єктів у таблицю з оновленням наявних.

**27.** Категорії з масивом товарів, упорядкованих за ціною.

**28.** Знайти документи, де `age` не число.

**29.** Обмеження: `data` — об'єкт, `email` — рядок.

**30.** Перетворити стовпець із текстовим JSON на JSONB.

### Рівень 4. Діагноз

**31.** `WHERE data -> 'status' = 'paid'` нічого не знаходить.

**32.** `malformed JSON` у звіті.

**33.** Вкладений масив у відповіді API — рядок із лапками.

**34.** Індекс створено, а план показує `SCAN`.

**35.** Користувачі без міток зникли зі звіту.

**36.** Клієнт отримав незрозумілі байти замість JSON.

**37.** `sum(data ->> 'price')` рахує неправильно.

**38.** Лічильник переглядів у документі на 200 КБ сповільнив базу.

**39.** Після `json_set(data, '$.active', true)` у документі стоїть `1`.

**40.** `CHECK (data ->> '$.email' <> '')` пропускає документ без пошти.

### Рівень 5. Рішення

**41.** Характеристики товарів різних категорій: JSON чи таблиця?

**42.** Відповідь платіжної системи: як зберігати?

**43.** Чи збирати JSON у базі, чи в застосунку?

**44.** Текст чи JSONB?

**45.** Версії структури документа: як жити з ними?

**46.** Чи замінить SQLite з JSON документну базу?

**47.** Фільтр за довільним полем, яке задає користувач.

**48.** Журнал подій із різним умістом. Схема таблиці?

**49.** Одночасні правки різних полів одного документа.

**50.** Поясніть колезі, коли поле варто «підняти» з JSON у стовпець.

### Відповіді

**1.** Перша повертає JSON, друга — значення SQL.

**2.** `TEXT` або `BLOB` для JSONB.

**3.** `json_valid(x)`.

**4.** Повертає рядок на кожен елемент верхнього рівня.

**5.** `json_insert` не замінює наявне.

**6.** `'$[#-1]'`.

**7.** Двійковий розібраний вигляд у `BLOB`.

**8.** Індекс на виразі або на обчислюваному стовпці.

**9.** Обходить усю глибину.

**10.** Значенням `null`.

**11.**

```text
╭─────┬─────┬───────╮
│ one │ two │ three │
╞═════╪═════╪═══════╡
│ "x" │ x   │ NULL  │
╰─────┴─────┴───────╯
```

**12.** Рядок лишається рядком, доки його не обгорнуто.

```text
╭───────────────────╮
│         v         │
╞═══════════════════╡
│ [1,"1","[1]",[1]] │
╰───────────────────╯
```

**13.** Лише верхній рівень.

```text
╭───╮
│ n │
╞═══╡
│ 3 │
╰───╯
```

**14.** Проміжний об'єкт створено; у число 1 вкласти нічого.

```text
╭─────────────────────┬─────────╮
│          x          │    y    │
╞═════════════════════╪═════════╡
│ {"a":1,"b":{"c":2}} │ {"a":1} │
╰─────────────────────┴─────────╯
```

**15.** Тип значення зберігається: число не рівне тексту.

```text
╭───┬───┬───╮
│ a │ b │ c │
╞═══╪═══╪═══╡
│ 0 │ 1 │ 0 │
╰───┴───┴───╯
```

**16.**

```text
╭───────────────────────────╮
│             v             │
╞═══════════════════════════╡
│ {"a":1,"b":{"y":2},"c":3} │
╰───────────────────────────╯
```

**17.** Без лапок навколо ключа — це JSON5. Окреме число — теж JSON.

```text
╭───┬───┬───────┬───╮
│ a │ b │ json5 │ d │
╞═══╪═══╪═══════╪═══╡
│ 1 │ 0 │     1 │ 1 │
╰───┴───┴───────┴───╯
```

**18.** `json()` лише прибирає пробіли; з повторених ключів береться перший.

```text
╭─────────────────────────┬─────╮
│            v            │ dup │
╞═════════════════════════╪═════╡
│ {"b":1,"a":[1,2],"b":3} │   1 │
╰─────────────────────────┴─────╯
```

**19.** `LEFT JOIN` зберіг порожній масив.

```text
╭───────┬──────╮
│ name  │ tags │
╞═══════╪══════╡
│ Anna  │    2 │
│ Bob   │    1 │
│ Carol │    0 │
╰───────┴──────╯
```

**20.**

```text
Error: malformed JSON
```

**21.** `SELECT name FROM users WHERE EXISTS (SELECT 1 FROM json_each(data, '$.tags') WHERE value = 'admin')`.

**22.** `UPDATE users SET data = json_insert(data, '$.tags[#]', ?1) WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM json_each(data, '$.tags') WHERE value = ?1)`.

**23.**

```sql
UPDATE users SET data = json_set(data, '$.tags', (SELECT json_group_array(value) FROM json_each(data, '$.tags') WHERE value <> 'dev')) RETURNING name, data ->> '$.tags' AS tags;
```

```text
╭───────┬───────────╮
│ name  │   tags    │
╞═══════╪═══════════╡
│ Anna  │ ["admin"] │
│ Bob   │ []        │
│ Carol │ []        │
╰───────┴───────────╯
```

**24.** `UPDATE users SET data = json_remove(json_set(data, '$.town', data -> '$.city'), '$.city') WHERE json_type(data, '$.city') IS NOT NULL`.

**25.** `SELECT avg(data ->> 'age') FROM users WHERE json_type(data, '$.age') IN ('integer', 'real')`.

**26.** `INSERT INTO products (id, name) SELECT value ->> 'id', value ->> 'name' FROM json_each(?) WHERE true ON CONFLICT (id) DO UPDATE SET name = excluded.name`.

**27.**

```sql
SELECT category, json_group_array(json_object('name', name, 'price', price) ORDER BY price) AS items FROM products GROUP BY category;
```

```text
╭───────────┬───────────────────────────────────────────────────────────╮
│ category  │                           items                           │
╞═══════════╪═══════════════════════════════════════════════════════════╡
│ furniture │ [{"name":"Chair","price":90},{"name":"Desk","price":200}] │
│ kitchen   │ [{"name":"Mug","price":12}]                               │
│ light     │ [{"name":"Bulb","price":5},{"name":"Lamp","price":40}]    │
╰───────────┴───────────────────────────────────────────────────────────╯
```

**28.** `WHERE json_type(data, '$.age') NOT IN ('integer', 'real')` — без документів, де поля немає зовсім.

**29.** `CHECK (json_type(data) = 'object' AND json_type(data, '$.email') IS 'text')`.

**30.** Новий стовпець `BLOB`, `UPDATE t SET j = jsonb(data)`, перевірка кількості, заміна в коді, видалення старого.

**31.** `->` повертає `"paid"` з лапками. `->>`.

**32.** Десь лежить хибний текст. Знайти `WHERE NOT json_valid(data)`, додати `CHECK`.

**33.** Масив прийшов із підзапиту чи стовпця, тобто як текст. Обгорнути `json(...)`.

**34.** Вираз у запиті відрізняється: `'city'` проти `'$.city'`. Обчислюваний стовпець.

**35.** Порожній масив не дав рядків. `LEFT JOIN`.

**36.** Віддано JSONB. `json(j)`.

**37.** Частина цін — рядки, `NULL` або з пробілами. Перевірити `json_type`.

**38.** Кожне збільшення переписує весь рядок. Окремий стовпець або таблиця.

**39.** `true` у SQL — це 1. Передати `json('true')`.

**40.** Відсутнє поле дає `NULL`, а `CHECK` його пропускає. Додати `IS NOT NULL` або `json_type(...) IS 'text'`.

**41.** JSON для показу; якщо за характеристиками фільтрують — таблиця «товар, назва, значення» або обчислювані стовпці для головних.

**42.** Повністю, як прийшла, — для розслідувань; потрібні поля — у стовпцях.

**43.** Дерево читання — у базі: один запит. Складне перетворення — у застосунку.

**44.** Текст за замовчуванням; JSONB — для великих документів із частим розбором.

**45.** Поле `version`, перетворення під час читання й поступове оновлення старих записів.

**46.** Для одного застосунку на одній машині — часто так, разом із транзакціями та `JOIN`.

**47.** Шлях як параметр: `data ->> ?1 = ?2`, перелік дозволених полів, без індексу — лише на невеликих наборах.

**48.** Стовпці: час, вид, користувач; `data` — решта; індекси на `(kind, at)`.

**49.** `json_set` з одним шляхом в `UPDATE`: команди йдуть по черзі, поля не губляться. Небезпечний шлях — прочитати документ, змінити в коді, записати цілком.

**50.** Коли за ним фільтрують, сортують, рахують, посилаються або воно є в кожному документі.
