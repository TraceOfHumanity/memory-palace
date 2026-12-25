# Групування й агрегати у SQLite

Агрегат стискає багато рядків до одного числа: скільки, скільки всього, найбільше. `GROUP BY` робить це окремо для кожної групи. SQLite додає до звичного набору власну особливість — «голі» стовпці — і має прості замінники для можливостей, яких бракує. Ця нотатка охоплює все потрібне для звітів.

Пов'язані нотатки: [[06 З'єднання і підзапити у SQLite|З'єднання і підзапити]], [[08 Віконні функції у SQLite|Віконні функції]], [[11 Дата і час|Дата і час]], [[12 JSON|JSON]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти групування

### Кошики

`GROUP BY` розкладає рядки по кошиках з однаковим ключем. Агрегат описує вміст кошика одним числом.

### Згортання дерева

Рядки замовлень → замовлення → клієнт → місто: кожне групування піднімає на рівень вище й губить подробиці.

### Зведена таблиця

Те саме, що зведена таблиця в редакторі: поле рядків, поле значень, функція.

### Ущільнення циклу

`total += row.price` у циклі з масивом лічильників. База робить це, не передаючи рядків у застосунок.

### Ключовий приклад чотирма способами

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
SELECT category, count(*) AS products, sum(price) AS total, round(avg(price), 1) AS average, max(price) AS top
FROM products GROUP BY category ORDER BY total DESC;
```

```text
╭───────────┬──────────┬───────┬─────────┬─────╮
│ category  │ products │ total │ average │ top │
╞═══════════╪══════════╪═══════╪═════════╪═════╡
│ furniture │        2 │   290 │   145.0 │ 200 │
│ light     │        2 │    45 │    22.5 │  40 │
│ kitchen   │        1 │    12 │    12.0 │  12 │
╰───────────┴──────────┴───────┴─────────┴─────╯
```

1. **Кошики**: три категорії — три рядки.
2. **Згортання**: назви товарів зникли.
3. **Зведена таблиця**: рядки — категорії, значення — ціни.
4. **Цикл**: п'ять рядків прочитано, три віддано.

## 2. Агрегатні функції

| Функція | Результат |
|---|---|
| `count(*)`, `count(x)` | рядки; рядки, де `x` не `NULL` |
| `sum(x)`, `total(x)` | сума; сума завжди дробова й ніколи не `NULL` |
| `avg(x)` | середнє |
| `min(x)`, `max(x)` | крайні |
| `group_concat(x, sep)`, `string_agg` | з'єднаний рядок |
| `json_group_array`, `json_group_object` | JSON |
| `median`, `percentile` | медіана; є в консолі, у бібліотеках — за збіркою |

```sql
CREATE TABLE t (v INTEGER);
INSERT INTO t VALUES (10), (20), (NULL), (20);
SELECT count(*) AS stars, count(v) AS filled, count(DISTINCT v) AS uniq, sum(v) AS s, avg(v) AS a, total(v) AS t FROM t;
SELECT count(*) AS stars, sum(v) AS s, avg(v) AS a, total(v) AS t, max(v) AS m FROM t WHERE v > 100;
```

```text
╭───────┬────────┬──────┬────┬────────────────────┬──────╮
│ stars │ filled │ uniq │ s  │         a          │  t   │
╞═══════╪════════╪══════╪════╪════════════════════╪══════╡
│     4 │      3 │    2 │ 50 │ 16.666666666666668 │ 50.0 │
╰───────┴────────┴──────┴────┴────────────────────┴──────╯
╭───────┬──────┬──────┬─────┬──────╮
│ stars │  s   │  a   │  t  │  m   │
╞═══════╪══════╪══════╪═════╪══════╡
│     0 │ NULL │ NULL │ 0.0 │ NULL │
╰───────┴──────┴──────┴─────┴──────╯
```

- `NULL` пропускається: середнє — від трьох значень, а не чотирьох.
- Запит без `GROUP BY` завжди повертає один рядок; сума порожнього — `NULL`. Ліки — `coalesce(sum(v), 0)` або `total`.
- `max(a, b)` із двома аргументами — вже не агрегат, а більше з двох; якщо один з них `NULL`, результат `NULL`.

### Порядок усередині

```sql
SELECT category, group_concat(name, ', ' ORDER BY price DESC) AS names, json_group_array(name ORDER BY name) AS js FROM products GROUP BY category;
```

```text
╭───────────┬─────────────┬──────────────────╮
│ category  │    names    │        js        │
╞═══════════╪═════════════╪══════════════════╡
│ furniture │ Desk, Chair │ ["Chair","Desk"] │
│ kitchen   │ Mug         │ ["Mug"]          │
│ light     │ Lamp, Bulb  │ ["Bulb","Lamp"]  │
╰───────────┴─────────────┴──────────────────╯
```

`ORDER BY` в агрегаті — з 3.44. У старіших версіях упорядковують підзапит: `FROM (SELECT ... ORDER BY ...)`.

## 3. HAVING і FILTER

```sql
SELECT customer_id, count(*) AS orders FROM orders WHERE status <> 'cancelled' GROUP BY customer_id HAVING count(*) > 1;
SELECT strftime('%Y-%m', created_on) AS month,
  count(*) AS all_orders,
  count(*) FILTER (WHERE status = 'paid') AS paid,
  sum(status = 'cancelled') AS cancelled
FROM orders GROUP BY month ORDER BY month;
```

```text
╭─────────────┬────────╮
│ customer_id │ orders │
╞═════════════╪════════╡
│           1 │      2 │
│           2 │      2 │
╰─────────────┴────────╯
╭─────────┬────────────┬──────┬───────────╮
│  month  │ all_orders │ paid │ cancelled │
╞═════════╪════════════╪══════╪═══════════╡
│ 2026-05 │          2 │    2 │         0 │
│ 2026-06 │          3 │    1 │         1 │
│ 2026-07 │          1 │    1 │         0 │
╰─────────┴────────────┴──────┴───────────╯
```

- `WHERE` діє до групування, `HAVING` — після.
- `FILTER` дає кілька показників за один прохід.
- Порівняння повертає 0 або 1, тож `sum(status = 'paid')` теж рахує.

## 4. «Голі» стовпці

SQLite дозволяє вибрати стовпець, якого немає ні в `GROUP BY`, ні в агрегаті. Значення береться з **довільного** рядка групи — крім одного випадку: якщо в запиті рівно один `min()` або `max()`, значення беруться **з того самого рядка**.

```sql
SELECT category, max(price) AS top, name FROM products GROUP BY category;
SELECT customer_id, max(created_on) AS last_date, id AS last_order, status FROM orders GROUP BY customer_id;
```

```text
╭───────────┬─────┬──────╮
│ category  │ top │ name │
╞═══════════╪═════╪══════╡
│ furniture │ 200 │ Desk │
│ kitchen   │  12 │ Mug  │
│ light     │  40 │ Lamp │
╰───────────┴─────┴──────╯
╭─────────────┬────────────┬────────────┬───────────╮
│ customer_id │ last_date  │ last_order │  status   │
╞═════════════╪════════════╪════════════╪═══════════╡
│           1 │ 2026-06-01 │        103 │ new       │
│           2 │ 2026-06-15 │        105 │ paid      │
│           3 │ 2026-07-02 │        106 │ paid      │
│           4 │ 2026-06-11 │        104 │ cancelled │
╰─────────────┴────────────┴────────────┴───────────╯
```

Це найкоротший спосіб узяти «найновіший для кожного». Обмеження: за однакових максимумів рядок довільний; з `count(*)` поруч гарантія лишається, а з другим `max` чи `min` — ні; інші бази відхилять такий запит.

## 5. Підсумкові рядки

`ROLLUP`, `CUBE` і `GROUPING SETS` у SQLite немає. Замінює їх `UNION ALL`:

```sql
WITH sales AS (SELECT p.category, p.name, i.qty * i.price AS amount FROM order_items i JOIN products p ON p.id = i.product_id JOIN orders o ON o.id = i.order_id WHERE o.status = 'paid')
SELECT category, name, total FROM (
  SELECT 0 AS level, category, name, sum(amount) AS total FROM sales GROUP BY category, name
  UNION ALL SELECT 1, category, '= all', sum(amount) FROM sales GROUP BY category
  UNION ALL SELECT 2, '= all', NULL, sum(amount) FROM sales
) ORDER BY level = 2, category, level, name;
```

```text
╭───────────┬───────┬───────╮
│ category  │ name  │ total │
╞═══════════╪═══════╪═══════╡
│ furniture │ Chair │   340 │
│ furniture │ Desk  │   380 │
│ furniture │ = all │   720 │
│ kitchen   │ Mug   │    36 │
│ kitchen   │ = all │    36 │
│ light     │ Bulb  │    60 │
│ light     │ Lamp  │    80 │
│ light     │ = all │   140 │
│ = all     │ NULL  │   896 │
╰───────────┴───────┴───────╯
```

## 6. Зведення рядків у стовпці

```sql
SELECT c.name,
  count(*) FILTER (WHERE o.status = 'paid') AS paid,
  count(*) FILTER (WHERE o.status = 'new') AS new,
  count(*) FILTER (WHERE o.status = 'cancelled') AS cancelled
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id;
```

```text
╭───────┬──────┬─────┬───────────╮
│ name  │ paid │ new │ cancelled │
╞═══════╪══════╪═════╪═══════════╡
│ Anna  │    1 │   1 │         0 │
│ Bob   │    2 │   0 │         0 │
│ Carol │    1 │   0 │         0 │
│ Dan   │    0 │   0 │         1 │
│ Eve   │    0 │   0 │         0 │
╰───────┴──────┴─────┴───────────╯
```

Перелік стовпців мусить бути відомий наперед. Динамічний будують у застосунку: спершу запит переліку значень, потім — текст запиту.

## 7. Дірки у звіті

Місяць без продажів просто не з'явиться. Потрібен повний ряд дат і `LEFT JOIN`:

```sql
WITH RECURSIVE months(m) AS (SELECT '2026-04-01' UNION ALL SELECT date(m, '+1 month') FROM months WHERE m < '2026-08-01')
SELECT strftime('%Y-%m', m) AS month, count(o.id) AS orders FROM months LEFT JOIN orders o ON o.created_on >= m AND o.created_on < date(m, '+1 month') GROUP BY m;
```

```text
╭─────────┬────────╮
│  month  │ orders │
╞═════════╪════════╡
│ 2026-04 │      0 │
│ 2026-05 │      2 │
│ 2026-06 │      3 │
│ 2026-07 │      1 │
│ 2026-08 │      0 │
╰─────────┴────────╯
```

## 8. Медіана, частки, пастки середніх

```sql
SELECT median(price) AS median, avg(price) AS mean, percentile(price, 75) AS p75 FROM products;
WITH s AS (SELECT price, row_number() OVER (ORDER BY price) AS rn, count(*) OVER () AS n FROM products)
SELECT avg(price) AS median_anywhere FROM s WHERE rn IN ((n + 1) / 2, (n + 2) / 2);
SELECT category, round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct FROM products GROUP BY category;
```

```text
╭────────┬──────┬──────╮
│ median │ mean │ p75  │
╞════════╪══════╪══════╡
│   40.0 │ 69.4 │ 90.0 │
╰────────┴──────┴──────╯
╭─────────────────╮
│ median_anywhere │
╞═════════════════╡
│            40.0 │
╰─────────────────╯
╭───────────┬──────╮
│ category  │ pct  │
╞═══════════╪══════╡
│ furniture │ 40.0 │
│ kitchen   │ 20.0 │
│ light     │ 40.0 │
╰───────────┴──────╯
```

Другий запит працює в будь-якій збірці. Середнє чутливе до викидів, тож поруч показують медіану.

**Середнє середніх** — помилка: середній чек по містах не можна усереднити ще раз, бо міста мають різну кількість замовлень. Зберігайте суму й кількість, діліть наприкінці.

## 9. Скільки це коштує

```sql
EXPLAIN QUERY PLAN SELECT status, count(*) FROM orders GROUP BY status;
CREATE INDEX orders_status ON orders (status, created_on);
EXPLAIN QUERY PLAN SELECT status, count(*) FROM orders GROUP BY status;
EXPLAIN QUERY PLAN SELECT max(created_on) FROM orders WHERE status = 'paid';
```

```text
QUERY PLAN
|--SCAN orders
`--USE TEMP B-TREE FOR GROUP BY
QUERY PLAN
`--SCAN orders USING COVERING INDEX orders_status
QUERY PLAN
`--SEARCH orders USING COVERING INDEX orders_status (status=?)
```

- Без індексу група збирається в тимчасовому дереві, з індексом — потоком.
- `min` і `max` за індексом — один крок.
- `count(*)` **читає всю таблицю** (або найкоротший індекс): готового лічильника немає. Для частого показу ведіть лічильник тригером.

## 10. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`count(x)` рахує всі рядки» | Без `NULL` |
| «`sum` порожнього — 0» | `NULL`; `total` дає 0.0 |
| «Голий стовпець завжди з рядка максимуму» | Лише за одного `min` чи `max` |
| «`HAVING` замінює `WHERE`» | Він пізніший і дорожчий |
| «`count(*)` миттєвий» | Повне читання |
| «Середнє середніх — середнє» | Ні, потрібні ваги |
| «`max(a, b)` — агрегат» | Скалярна функція |
| «`GROUP BY` упорядкує результат» | Лише `ORDER BY` |

## 11. Шпаргалка

| Потреба | Запис |
|---|---|
| Кілька умов за прохід | `count(*) FILTER (WHERE ...)` |
| Сума без `NULL` | `coalesce(sum(x), 0)` |
| Список | `group_concat(name, ', ' ORDER BY name)` |
| Рядок із максимумом | `SELECT k, max(d), other FROM t GROUP BY k` |
| Частка | `100.0 * count(*) / sum(count(*)) OVER ()` |
| За місяцями | `GROUP BY strftime('%Y-%m', d)` |
| Повний ряд дат | рекурсивний `WITH` + `LEFT JOIN` |
| Підсумок | `UNION ALL SELECT ..., sum(x)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що робить `GROUP BY`?

**2.** Чим `count(*)` відрізняється від `count(x)`?

**3.** Чим `WHERE` відрізняється від `HAVING`?

**4.** Що дає `sum` на порожній множині?

**5.** Що таке «голий» стовпець?

**6.** Навіщо `FILTER`?

**7.** Чим `total` відрізняється від `sum`?

**8.** Чому `count(*)` великої таблиці повільний?

**9.** Чим замінити `ROLLUP`?

**10.** Як `avg` поводиться з `NULL`?

### Рівень 2. Передбачте

**11.**

```sql
WITH t(g, v) AS (VALUES ('a', 1), ('a', NULL), ('b', NULL))
SELECT g, count(*) AS n, count(v) AS c, sum(v) AS s FROM t GROUP BY g;
```

**12.**

```sql
WITH t(g) AS (VALUES (NULL), ('x'), (NULL))
SELECT g, count(*) AS n FROM t GROUP BY g;
```

**13.**

```sql
CREATE TABLE t (v);
SELECT count(*) AS n, max(v) AS m FROM t;
SELECT count(*) AS n, max(v) AS m FROM t GROUP BY v;
```

**14.**

```sql
SELECT category, min(price) AS low, name FROM products GROUP BY category;
```

**15.**

```sql
SELECT max(1, 5, 3) AS a, max(1, NULL) AS b, min('b', 'a') AS c;
```

**16.**

```sql
WITH t(v) AS (VALUES (1), (2), (2))
SELECT sum(v) AS a, sum(DISTINCT v) AS b, avg(v) AS c, group_concat(v, '+') AS d FROM t;
```

**17.**

```sql
SELECT city, count(*) AS n FROM customers GROUP BY city HAVING n > 1;
```

**18.**

```sql
SELECT sum(price > 50) AS a, avg(price > 50) AS b FROM products;
```

**19.**

```sql
SELECT count(DISTINCT category) AS c, count(DISTINCT price > 50) AS p FROM products;
```

**20.**

```sql
WITH t(v) AS (VALUES (1), (2.5)) SELECT typeof(sum(v)) AS s, typeof(count(v)) AS c, typeof(sum(1)) AS i FROM t;
```

### Рівень 3. Напишіть

**21.** Виторг за місяцями лише за оплаченими замовленнями.

**22.** Клієнти, що витратили понад 200.

**23.** Останнє замовлення кожного клієнта.

**24.** Частка кожного товару у виторгу.

**25.** Середній чек.

**26.** Перелік товарів кожного замовлення одним рядком.

**27.** Категорії, де всі товари дешевші за 100.

**28.** Дні тижня з кількістю замовлень.

**29.** Знайти дублікати за містом і вивести їхні номери.

**30.** JSON-об'єкт «категорія → кількість товарів».

### Рівень 4. Діагноз

**31.** Середній чек у звіті більший, ніж у бухгалтерії.

**32.** У звіті немає лютого.

**33.** Поле `status` поруч із `max(created_on)` і `min(created_on)` показує не те.

**34.** `sum(price * qty)` повертає `NULL` для нового клієнта, а сайт показує `null ₴`.

**35.** Відсоток завжди 0.

**36.** Лічильник на головній сторінці займає 300 мс.

**37.** Запит, що працював у SQLite, у PostgreSQL дає `must appear in the GROUP BY clause`.

**38.** `no such function: median` у застосунку, хоча в консолі працює.

**39.** Сума різна на двох запусках у десятому знаку.

**40.** `HAVING city = 'Kyiv'` повільний.

### Рівень 5. Рішення

**41.** Рахувати на льоту чи тримати підсумки в таблиці?

**42.** Групувати в базі чи в коді застосунку?

**43.** Як показувати унікальних відвідувачів за тиждень, маючи денні підсумки?

**44.** Чи покладатися на «голі» стовпці в проєкті?

**45.** Аналітика на 200 млн рядків у SQLite?

**46.** Медіана чи середнє для часу відповіді?

**47.** Лічильник вподобань: стовпець чи `count(*)`?

**48.** Звіт за довільний період: які індекси?

**49.** Як перевірити звіт на правильність?

**50.** Поясніть різницю `count(*)` і `count(phone)` на анкетах.

### Відповіді

**1.** Збирає рядки з однаковим ключем в одну групу.

**2.** Перший рахує рядки, другий — непорожні значення.

**3.** Фільтр рядків до групування проти фільтра груп після.

**4.** `NULL`.

**5.** Стовпець поза `GROUP BY` і агрегатами.

**6.** Умова для окремого агрегата.

**7.** Завжди `REAL`, на порожній множині 0.0.

**8.** Готового лічильника немає, читаються всі сторінки дерева.

**9.** `UNION ALL` із підсумковими запитами.

**10.** Пропускає і в сумі, і в дільнику.

**11.**

```text
╭───┬───┬───┬──────╮
│ g │ n │ c │  s   │
╞═══╪═══╪═══╪══════╡
│ a │ 2 │ 1 │    1 │
│ b │ 1 │ 0 │ NULL │
╰───┴───┴───┴──────╯
```

**12.** `NULL` утворюють одну групу.

```text
╭──────┬───╮
│  g   │ n │
╞══════╪═══╡
│ NULL │ 2 │
│ x    │ 1 │
╰──────┴───╯
```

**13.** Без груп — завжди один рядок, з групами порожньої таблиці — жодного.

```text
╭───┬──────╮
│ n │  m   │
╞═══╪══════╡
│ 0 │ NULL │
╰───┴──────╯
╭───┬───╮
│ n │ m │
╘═══╧═══╛
```

**14.** Назва з рядка мінімуму.

```text
╭───────────┬─────┬───────╮
│ category  │ low │ name  │
╞═══════════╪═════╪═══════╡
│ furniture │  90 │ Chair │
│ kitchen   │  12 │ Mug   │
│ light     │   5 │ Bulb  │
╰───────────┴─────┴───────╯
```

**15.**

```text
╭───┬──────┬───╮
│ a │  b   │ c │
╞═══╪══════╪═══╡
│ 5 │ NULL │ a │
╰───┴──────┴───╯
```

**16.**

```text
╭───┬───┬────────────────────┬───────╮
│ a │ b │         c          │   d   │
╞═══╪═══╪════════════════════╪═══════╡
│ 5 │ 3 │ 1.6666666666666667 │ 1+2+2 │
╰───┴───┴────────────────────┴───────╯
```

**17.** Псевдонім у `HAVING` дозволено.

```text
╭──────┬───╮
│ city │ n │
╞══════╪═══╡
│ Kyiv │ 2 │
╰──────┴───╯
```

**18.** Середнє з нулів та одиниць — частка.

```text
╭───┬─────╮
│ a │  b  │
╞═══╪═════╡
│ 2 │ 0.4 │
╰───┴─────╯
```

**19.** Другий вираз має лише два значення.

```text
╭───┬───╮
│ c │ p │
╞═══╪═══╡
│ 3 │ 2 │
╰───┴───╯
```

**20.**

```text
╭──────┬─────────┬─────────╮
│  s   │    c    │    i    │
╞══════╪═════════╪═════════╡
│ real │ integer │ integer │
╰──────┴─────────┴─────────╯
```

**21.**

```sql
SELECT strftime('%Y-%m', o.created_on) AS month, sum(i.qty * i.price) AS revenue FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.status = 'paid' GROUP BY month ORDER BY month;
```

```text
╭─────────┬─────────╮
│  month  │ revenue │
╞═════════╪═════════╡
│ 2026-05 │     280 │
│ 2026-06 │      76 │
│ 2026-07 │     540 │
╰─────────┴─────────╯
```

**22.** Те саме з'єднання, `GROUP BY o.customer_id HAVING sum(i.qty * i.price) > 200`.

**23.** `SELECT customer_id, id, max(created_on) FROM orders GROUP BY customer_id`.

**24.**

```sql
SELECT p.name, sum(i.qty * i.price) AS amount, round(100.0 * sum(i.qty * i.price) / sum(sum(i.qty * i.price)) OVER (), 1) AS pct FROM order_items i JOIN products p ON p.id = i.product_id JOIN orders o ON o.id = i.order_id AND o.status = 'paid' GROUP BY p.id ORDER BY amount DESC;
```

```text
╭───────┬────────┬──────╮
│ name  │ amount │ pct  │
╞═══════╪════════╪══════╡
│ Desk  │    380 │ 42.4 │
│ Chair │    340 │ 37.9 │
│ Lamp  │     80 │  8.9 │
│ Bulb  │     60 │  6.7 │
│ Mug   │     36 │  4.0 │
╰───────┴────────┴──────╯
```

**25.** `SELECT avg(total) FROM (SELECT sum(qty * price) AS total FROM order_items GROUP BY order_id)`.

**26.** `SELECT i.order_id, group_concat(p.name, ', ' ORDER BY p.name) ... GROUP BY i.order_id`.

**27.** `GROUP BY category HAVING max(price) < 100`.

**28.** `GROUP BY strftime('%u', created_on)` — 1 це понеділок.

**29.** `SELECT city, group_concat(id) FROM customers WHERE city IS NOT NULL GROUP BY city HAVING count(*) > 1`.

**30.**

```sql
SELECT json_group_object(category, n) AS js FROM (SELECT category, count(*) AS n FROM products GROUP BY category);
```

```text
╭───────────────────────────────────────╮
│                  js                   │
╞═══════════════════════════════════════╡
│ {"furniture":2,"kitchen":1,"light":2} │
╰───────────────────────────────────────╯
```

**31.** Усереднено середні по днях або `avg` пропустив `NULL`-замовлення. Ділити загальну суму на загальну кількість.

**32.** Немає рядків — немає групи. Ряд місяців і `LEFT JOIN`.

**33.** Два різні крайні значення: рядок довільний. Віконна функція.

**34.** Сума порожньої множини. `coalesce(..., 0)`.

**35.** Ділення цілих. `100.0 *`.

**36.** Повне читання. Лічильник у таблиці, тригер або наближене значення з `sqlite_stat1`.

**37.** «Голий» стовпець — розширення SQLite. Віконна функція або підзапит.

**38.** Функція є в консолі, а бібліотека застосунку зібрана без неї. Запит через `row_number`.

**39.** Дробові додаються в різному порядку. Рахувати цілі копійки.

**40.** Групуються всі міста, а потім відкидаються. Перенести у `WHERE`.

**41.** На льоту, поки запит швидкий. Підсумкова таблиця — коли показ частий, а дані історичні й незмінні.

**42.** У базі: не треба переносити рядки. У коді — складна логіка, якої в SQL не виразити.

**43.** Денні унікальні не додаються: та сама людина була в різні дні. Рахувати з подій або зберігати множини ідентифікаторів.

**44.** Для `max` і `min` поведінку задокументовано; якщо можливий перехід на іншу базу — `row_number()`.

**45.** Можливо, але повільно: стовпцевий рушій (DuckDB) читає файл SQLite напряму і рахує в рази швидше.

**46.** Медіана й 95-й відсоток: середнє ховає повільні відповіді.

**47.** Стовпець, що змінюється в одній транзакції або тригером, і періодична звірка.

**48.** Індекс за датою з умовою або покривний: `(status, created_on, ...)`.

**49.** Звірити з ручним підрахунком на малій вибірці, контрольна сума без груп, перевірка на розмноження рядків.

**50.** `count(*)` — скільки анкет здано, `count(phone)` — у скількох заповнено телефон.
