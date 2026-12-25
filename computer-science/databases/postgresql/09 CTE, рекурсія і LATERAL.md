# CTE, рекурсія і LATERAL

Коли запит стає довгим, його розбивають на іменовані кроки за допомогою `WITH`. Рекурсивний варіант обходить дерева й графи, а `LATERAL` дозволяє для кожного рядка виконати власний підзапит. Ця нотатка показує, як будувати складні запити з простих частин, як не потрапити в нескінченну рекурсію і коли сервер виконує крок окремо, а коли вбудовує його.

Пов'язані нотатки: [[06 З'єднання і підзапити|З'єднання і підзапити]], [[08 Віконні функції|Віконні функції]], [[10 Зміна даних|Зміна даних]], [[13 EXPLAIN і продуктивність|EXPLAIN і продуктивність]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти WITH

### Змінні в коді — «дати крокові ім'я»

`WITH paid AS (...)` — як `const paid = ...`: далі читач бачить ім'я, а не десять рядків.

### Рецепт — «спершу соус, потім паста»

Кроки йдуть згори вниз, кожен користується попередніми. Вкладені підзапити читають зсередини назовні, `WITH` — по порядку.

### Хвиля по воді — рекурсія

Кинули камінь: перше коло — початкові рядки, кожне наступне — сусіди попереднього. Хвиля згасає, коли нових рядків немає.

### Цикл `for` — LATERAL

«Для кожного клієнта виконай цей запит з його номером»: правий бік бачить лівий рядок.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE staff (id int PRIMARY KEY, name text NOT NULL, boss_id int REFERENCES staff, salary int NOT NULL);
INSERT INTO staff VALUES (1, 'Olha', NULL, 900), (2, 'Max', 1, 600), (3, 'Ira', 1, 650), (4, 'Leo', 2, 400), (5, 'Mia', 2, 420), (6, 'Sam', 4, 300);

WITH RECURSIVE tree AS (
  SELECT id, name, 0 AS depth, name AS path FROM staff WHERE boss_id IS NULL
  UNION ALL
  SELECT s.id, s.name, t.depth + 1, t.path || ' > ' || s.name
  FROM staff s JOIN tree t ON s.boss_id = t.id
)
SELECT repeat('  ', depth) || name AS name, path FROM tree ORDER BY path;
```

```text
   name    |          path
-----------+------------------------
 Olha      | Olha
   Ira     | Olha > Ira
   Max     | Olha > Max
     Leo   | Olha > Max > Leo
       Sam | Olha > Max > Leo > Sam
     Mia   | Olha > Max > Mia
(6 rows)
```

1. **Змінна**: `tree` — ім'я для всього обходу.
2. **Рецепт**: спершу корінь, потім крок, потім показ.
3. **Хвиля**: коло 0 — Olha, коло 1 — Max та Ira, далі їхні люди.
4. **Цикл**: на кожному колі для знайдених шукають підлеглих.

## 2. Кроки запиту

```sql
CREATE TABLE orders (id int, customer text, total int, status text);
INSERT INTO orders VALUES (1, 'Anna', 100, 'paid'), (2, 'Anna', 300, 'paid'), (3, 'Bob', 50, 'paid'), (4, 'Bob', 500, 'new');
WITH paid AS (
  SELECT * FROM orders WHERE status = 'paid'
), per_customer AS (
  SELECT customer, sum(total) AS spent FROM paid GROUP BY customer
)
SELECT customer, spent, spent > (SELECT avg(spent) FROM per_customer) AS above_average
FROM per_customer ORDER BY spent DESC;
```

```text
 customer | spent | above_average
----------+-------+---------------
 Anna     |   400 | t
 Bob      |    50 | f
(2 rows)
```

- Крок бачить усі попередні.
- `per_customer` використано двічі, написано один раз.
- Для налагодження замініть останній `SELECT` на `SELECT * FROM paid`.

## 3. Вбудовування і матеріалізація

Крок, використаний **один раз**, сервер вбудовує в запит, і зовнішні фільтри доходять до індексів. Використаний кілька разів — обчислює окремо й запам'ятовує.

```sql
CREATE TABLE e AS SELECT g AS id, g % 100 AS k FROM generate_series(1, 100000) g;
CREATE UNIQUE INDEX ON e (id); ANALYZE e;
EXPLAIN (COSTS OFF) WITH x AS (SELECT * FROM e) SELECT * FROM x WHERE id = 5;
EXPLAIN (COSTS OFF) WITH x AS MATERIALIZED (SELECT * FROM e) SELECT * FROM x WHERE id = 5;
```

```text
           QUERY PLAN
--------------------------------
 Index Scan using e_id_idx on e
   Index Cond: (id = 5)
(2 rows)

      QUERY PLAN
-----------------------
 CTE Scan on x
   Filter: (id = 5)
   CTE x
     ->  Seq Scan on e
(4 rows)
```

- `MATERIALIZED` — обчислити окремо: корисно для дорогої функції або щоб примусити порядок.
- `NOT MATERIALIZED` — вбудувати навіть за кількох використань.

Другий план прочитав усю таблицю заради одного рядка. До версії 12 так було завжди — звідси старі поради «CTE повільні».

## 4. Рекурсія

Будова: початкова частина, `UNION ALL`, крок, що посилається на себе. Сервер повторює крок, доки той дає рядки.

```sql
WITH RECURSIVE f(n, a, b) AS (
  VALUES (1, 0, 1)
  UNION ALL
  SELECT n + 1, b, a + b FROM f WHERE n < 10
)
SELECT string_agg(a::text, ' ' ORDER BY n) FROM f;
```

```text
       string_agg
------------------------
 0 1 1 2 3 5 8 13 21 34
(1 row)
```

Важлива деталь: у кроці `f` містить лише рядки **попереднього кола**, а не все накопичене.

### Дерева

Усі підлеглі та їхні витрати:

```sql
WITH RECURSIVE sub AS (
  SELECT id AS root, id, salary FROM staff
  UNION ALL
  SELECT sub.root, s.id, s.salary FROM staff s JOIN sub ON s.boss_id = sub.id
)
SELECT r.name, count(*) - 1 AS people, sum(sub.salary) AS payroll
FROM sub JOIN staff r ON r.id = sub.root GROUP BY r.id ORDER BY payroll DESC;
```

```text
 name | people | payroll
------+--------+---------
 Olha |      5 |    3270
 Max  |      3 |    1720
 Leo  |      1 |     700
 Ira  |      0 |     650
 Mia  |      0 |     420
 Sam  |      0 |     300
(6 rows)
```

Шлях угору — від вузла до кореня:

```sql
WITH RECURSIVE up AS (
  SELECT id, name, boss_id, 1 AS step FROM staff WHERE name = 'Sam'
  UNION ALL
  SELECT s.id, s.name, s.boss_id, up.step + 1 FROM staff s JOIN up ON s.id = up.boss_id
)
SELECT string_agg(name, ' → ' ORDER BY step) FROM up;
```

```text
       string_agg
------------------------
 Sam → Leo → Max → Olha
(1 row)
```

Потрібен індекс на `boss_id`: крок шукає дітей на кожному колі.

### Порядок обходу

```sql
WITH RECURSIVE t AS (
  SELECT id, name, boss_id FROM staff WHERE boss_id IS NULL
  UNION ALL
  SELECT s.id, s.name, s.boss_id FROM staff s JOIN t ON s.boss_id = t.id
) SEARCH DEPTH FIRST BY id SET ord
SELECT string_agg(name, ' ' ORDER BY ord) AS depth_first FROM t;
```

```text
       depth_first
--------------------------
 Olha Max Leo Sam Mia Ira
(1 row)
```

`SEARCH BREADTH FIRST` дає порядок за рівнями.

### Графи й цикли

У графі можна ходити по колу вічно. `CYCLE` зупиняє гілку, що повернулася:

```sql
CREATE TABLE roads (a text, b text, km int);
INSERT INTO roads VALUES ('Kyiv', 'Lviv', 540), ('Lviv', 'Odesa', 790), ('Odesa', 'Kyiv', 475), ('Odesa', 'Kherson', 200);
WITH RECURSIVE trip AS (
  SELECT 'Kyiv' AS city, 0 AS km
  UNION ALL
  SELECT r.b, t.km + r.km FROM trip t JOIN roads r ON r.a = t.city
) CYCLE city SET looped USING path
SELECT city, km, looped FROM trip ORDER BY km;
```

```text
  city   |  km  | looped
---------+------+--------
 Kyiv    |    0 | f
 Lviv    |  540 | f
 Odesa   | 1330 | f
 Kherson | 1530 | f
 Kyiv    | 1805 | t
(5 rows)
```

Інші запобіжники:

- `UNION` замість `UNION ALL` відкидає вже бачені **повні** рядки: допомагає, коли в рядку лише вузол, а не відстань.
- Межа глибини: `WHERE depth < 20`.
- `statement_timeout`.

## 5. LATERAL

Підзапит у `FROM` зазвичай не бачить сусідів. `LATERAL` дозволяє:

```sql
CREATE TABLE customers (id int PRIMARY KEY, name text);
CREATE TABLE orders (id int PRIMARY KEY, customer_id int, total int);
INSERT INTO customers VALUES (1, 'Anna'), (2, 'Bob'), (3, 'Eve');
INSERT INTO orders VALUES (1, 1, 10), (2, 1, 30), (3, 1, 20), (4, 2, 5);
SELECT c.name, o.id, o.total
FROM customers c
CROSS JOIN LATERAL (SELECT * FROM orders WHERE customer_id = c.id ORDER BY total DESC LIMIT 2) o
ORDER BY c.id, o.total DESC;
SELECT c.name, s.n, s.best
FROM customers c
LEFT JOIN LATERAL (SELECT count(*) AS n, max(total) AS best FROM orders WHERE customer_id = c.id) s ON true
ORDER BY c.id;
```

```text
 name | id | total
------+----+-------
 Anna |  2 |    30
 Anna |  3 |    20
 Bob  |  4 |     5
(3 rows)

 name | n | best
------+---+------
 Anna | 3 |   30
 Bob  | 1 |    5
 Eve  | 0 |
(3 rows)
```

- `CROSS JOIN LATERAL` губить рядки без результату, `LEFT JOIN LATERAL ... ON true` зберігає.
- На відміну від скалярного підзапиту, повертає кілька стовпців і рядків.
- З індексом `(customer_id, total DESC)` — ідеальний спосіб для «N останніх у кожного».

Функції, що повертають набір, у `FROM` латеральні самі:

```sql
SELECT id, tag FROM (VALUES (1, 'a,b'), (2, 'c')) t(id, tags), unnest(string_to_array(tags, ',')) AS tag;
```

```text
 id | tag
----+-----
  1 | a
  1 | b
  2 | c
(3 rows)
```

Ще одне застосування — дати ім'я проміжному виразу:

```sql
SELECT p, net, tax, net + tax AS gross
FROM (VALUES (100), (250)) t(p)
CROSS JOIN LATERAL (SELECT p * 0.9 AS net) a
CROSS JOIN LATERAL (SELECT net * 0.2 AS tax) b;
```

```text
  p  |  net  |  tax  | gross
-----+-------+-------+--------
 100 |  90.0 | 18.00 | 108.00
 250 | 225.0 | 45.00 | 270.00
(2 rows)
```

## 6. WITH і зміна даних

`INSERT`, `UPDATE`, `DELETE`, `MERGE` з `RETURNING` теж можуть бути кроками:

```sql
CREATE TABLE tasks (id int PRIMARY KEY, done boolean);
CREATE TABLE archive (id int, moved_on date);
INSERT INTO tasks VALUES (1, true), (2, false), (3, true);
WITH moved AS (DELETE FROM tasks WHERE done RETURNING id)
INSERT INTO archive SELECT id, date '2026-07-01' FROM moved RETURNING *;
SELECT * FROM tasks;
```

```text
 id |  moved_on
----+------------
  1 | 2026-07-01
  3 | 2026-07-01
(2 rows)

 id | done
----+------
  2 | f
(1 row)
```

Усі частини бачать **один знімок** — стан до запиту:

```sql
CREATE TABLE t (v int); INSERT INTO t VALUES (1);
WITH u AS (UPDATE t SET v = 2 RETURNING v) SELECT (SELECT v FROM t) AS from_table, (SELECT v FROM u) AS from_returning;
```

```text
 from_table | from_returning
------------+----------------
          1 |              2
(1 row)
```

Результати між кроками передають лише через `RETURNING`. Двічі змінювати той самий рядок в одному запиті не можна.

## 7. Чи завжди WITH

| Засіб | Коли |
|---|---|
| підзапит у `FROM` | один короткий крок |
| `WITH` | кілька кроків, повторне використання, рекурсія |
| подання | той самий крок потрібен багатьом запитам |
| тимчасова таблиця | великий проміжний результат, потрібні індекс і статистика |
| кілька запитів у коді | кроки незалежні |

```sql
CREATE TEMP TABLE big_step AS SELECT g AS id, g % 7 AS k FROM generate_series(1, 10000) g;
CREATE INDEX ON big_step (k);
ANALYZE big_step;
SELECT count(*) FROM big_step WHERE k = 3;
```

```text
 count
-------
  1429
(1 row)
```

`ANALYZE` обов'язковий: автоматичне збирання статистики не бачить тимчасових таблиць.

## 8. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «CTE завжди повільний» | З версії 12 одноразовий крок вбудовується |
| «CTE завжди вбудовується» | Використаний двічі — обчислюється окремо |
| «У кроці рекурсії видно все накопичене» | Лише попереднє коло |
| «`UNION` врятує від будь-якого циклу» | Не врятує, якщо рядок містить лічильник чи відстань |
| «Крок зі зміною видно в таблиці далі» | Знімок один; лише `RETURNING` |
| «`LATERAL` — рідкісна екзотика» | Найшвидший спосіб для N останніх у групі |
| «Рекурсія дешева» | Без індексу кожне коло читає таблицю |

## 9. Шпаргалка

| Потреба | Запис |
|---|---|
| Кроки | `WITH a AS (...), b AS (...) SELECT ...` |
| Дерево вниз | `JOIN t ON child.parent_id = t.id` |
| Угору | `JOIN t ON parent.id = t.parent_id` |
| Захист від циклу | `CYCLE id SET looped USING path` |
| Порядок дерева | `SEARCH DEPTH FIRST BY id SET ord` |
| N у кожного | `CROSS JOIN LATERAL (... LIMIT n)` |
| Перенести рядки | `WITH d AS (DELETE ... RETURNING *) INSERT ...` |
| Окремо обчислити | `AS MATERIALIZED` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Перепишіть із `WITH`: `SELECT * FROM (SELECT name, salary FROM staff WHERE salary > 400) t ORDER BY salary`.

**2.** З яких двох частин складається рекурсивний запит?

**3.** Коли рекурсія зупиняється?

**4.** Числа від 1 до 5 рекурсивно.

**5.** Що дозволяє `LATERAL`?

**6.** Чим `CROSS JOIN LATERAL` відрізняється від `LEFT JOIN LATERAL ... ON true`?

**7.** Навіщо `MATERIALIZED`?

**8.** Скільки живе CTE?

**9.** Чи можна використати крок у `DELETE`?

**10.** Прямі підлеглі Max.

### Рівень 2. Передбачте

**11.**

```sql
WITH a AS (SELECT 1 AS x), b AS (SELECT x + 1 AS x FROM a) SELECT a.x, b.x FROM a, b;
```

**12.**

```sql
WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n * 2 FROM t WHERE n < 20) SELECT max(n), count(*) FROM t;
```

**13.**

```sql
WITH RECURSIVE t(n) AS (SELECT 1 UNION SELECT (n + 1) % 4 FROM t) SELECT count(*) FROM t;
```

**14.**

```sql
CREATE TABLE t (id int); INSERT INTO t VALUES (1), (2);
WITH d AS (DELETE FROM t RETURNING id) SELECT (SELECT count(*) FROM t) AS in_table, count(*) AS deleted FROM d;
```

**15.**

```sql
SELECT x, y FROM generate_series(1, 3) x CROSS JOIN LATERAL generate_series(1, x) y WHERE x > 1;
```

**16.**

```sql
SELECT x, s FROM (VALUES (1), (2)) t(x) LEFT JOIN LATERAL (SELECT x AS s WHERE x > 1) q ON true;
```

**17.**

```sql
SELECT * FROM (VALUES (1)) t(x), (SELECT x + 1) AS q;
```

**18.**

```sql
WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t) SELECT n FROM t LIMIT 3;
```

**19.**

```sql
WITH RECURSIVE t AS (SELECT id, 1 AS lvl FROM staff WHERE id = 2 UNION ALL SELECT s.id, lvl + 1 FROM staff s JOIN t ON s.boss_id = t.id) SELECT lvl, count(*) FROM t GROUP BY lvl ORDER BY lvl;
```

**20.**

```sql
WITH x AS MATERIALIZED (SELECT random() AS r) SELECT a.r = b.r AS same FROM x a, x b;
```

### Рівень 3. Напишіть

**21.** Глибина кожного працівника.

**22.** Найдовший ланцюг підпорядкування.

**23.** Працівники без підлеглих.

**24.** Керівник вищого рівня (під Olha) для кожного.

**25.** Факторіал чисел від 1 до 6.

**26.** Два останні замовлення кожного клієнта.

**27.** Розгорніть діапазон дат у рядки.

**28.** Перенесіть старі журнали в архів одним запитом.

**29.** Вставте замовлення та його позиції одним запитом.

**30.** Дерево категорій із відступами.

### Рівень 4. Графи й дерева

**31.** Найкоротший шлях Kyiv → Kherson.

**32.** Усі міста, досяжні з Lviv.

**33.** Перевірте, чи створить нове посилання цикл у дереві.

**34.** Вартість виробу з вкладених деталей.

**35.** Видаліть гілку дерева.

**36.** Коментарі з відповідями у порядку обговорення.

**37.** Друзі друзів, які ще не друзі.

**38.** Порівняйте способи зберігання дерев.

**39.** Знайдіть цикли, що вже є в даних.

**40.** Пошук вузлів на глибині рівно 2.

### Рівень 5. Рішення

**41.** Запит із `WITH` раптом став повільним після додавання другого посилання на крок. Чому?

**42.** N останніх повідомлень для 50 чатів. Запит та індекс.

**43.** Коли `LATERAL` гірший за вікно?

**44.** Як обмежити рекурсію, щоб помилка в даних не поклала базу?

**45.** Чому кроки зі зміною даних не гарантують порядок?

**46.** Візьміть 10 задач із черги й позначте їх одним запитом.

**47.** Знайдіть клієнтів, у яких сума двох останніх замовлень більша за 1000.

**48.** Перепишіть 200-рядковий запит: з чого почати?

**49.** Побудуйте календар робочих днів місяця.

**50.** Дерево на 5 млн вузлів, сторінка показує «хлібні крихти» й кількість нащадків. Рішення?

### Відповіді

**1.** `WITH t AS (SELECT name, salary FROM staff WHERE salary > 400) SELECT * FROM t ORDER BY salary`.

**2.** Початкова та рекурсивна, з'єднані `UNION [ALL]`.

**3.** Коли крок не повернув нових рядків.

**4.** `WITH RECURSIVE t(n) AS (VALUES (1) UNION ALL SELECT n + 1 FROM t WHERE n < 5) SELECT * FROM t`.

**5.** Підзапитові у `FROM` звертатися до попередніх таблиць того самого `FROM`.

**6.** Другий лишає ліві рядки без пари.

**7.** Обчислити крок окремо один раз, не вбудовувати.

**8.** Один запит.

**9.** Так: `WITH old AS (...) DELETE FROM t USING old WHERE t.id = old.id`.

**10.** `SELECT name FROM staff WHERE boss_id = 2`: рекурсія не потрібна.

**11.**

```text
 x | x
---+---
 1 | 2
(1 row)
```

**12.** 1, 2, 4, 8, 16, 32: умова перевіряється перед кроком.

```text
 max | count
-----+-------
  32 |     6
(1 row)
```

**13.** 1, 2, 3, 0, далі 1 уже було.

```text
 count
-------
     4
(1 row)
```

**14.** Таблиця видна такою, якою була до запиту.

```text
 in_table | deleted
----------+---------
        2 |       2
(1 row)
```

**15.**

```text
 x | y
---+---
 2 | 1
 2 | 2
 3 | 1
 3 | 2
 3 | 3
(5 rows)
```

**16.**

```text
 x | s
---+---
 1 |
 2 | 2
(2 rows)
```

**17.** Без `LATERAL` лівий рядок невидимий.

```text
ERROR:  column "x" does not exist
LINE 1: SELECT * FROM (VALUES (1)) t(x), (SELECT x + 1) AS q;
                                                 ^
DETAIL:  There is a column named "x" in table "t", but it cannot be referenced from this part of the query.
HINT:  To reference that column, you must mark this subquery with LATERAL.
```

**18.** `LIMIT` зупинив обчислення, але покладатися на це не варто: сортування чи агрегат зовні зробить запит нескінченним.

```text
 n
---
 1
 2
 3
(3 rows)
```

**19.**

```text
 lvl | count
-----+-------
   1 |     1
   2 |     2
   3 |     1
(3 rows)
```

**20.** Крок обчислено один раз.

```text
 same
------
 t
(1 row)
```

**21.** Запит розділу 1, стовпець `depth`.

**22.**

```sql
WITH RECURSIVE t AS (SELECT id, name AS path, 1 AS len FROM staff WHERE boss_id IS NULL UNION ALL SELECT s.id, t.path || ' > ' || s.name, len + 1 FROM staff s JOIN t ON s.boss_id = t.id)
SELECT path, len FROM t ORDER BY len DESC LIMIT 1;
```

```text
          path          | len
------------------------+-----
 Olha > Max > Leo > Sam |   4
(1 row)
```

**23.** `SELECT name FROM staff s WHERE NOT EXISTS (SELECT FROM staff c WHERE c.boss_id = s.id)`.

**24.**

```sql
WITH RECURSIVE t AS (SELECT id, name, name AS branch FROM staff WHERE boss_id = 1 UNION ALL SELECT s.id, s.name, t.branch FROM staff s JOIN t ON s.boss_id = t.id)
SELECT name, branch FROM t ORDER BY branch, id;
```

```text
 name | branch
------+--------
 Ira  | Ira
 Max  | Max
 Leo  | Max
 Mia  | Max
 Sam  | Max
(5 rows)
```

**25.**

```sql
WITH RECURSIVE f(n, v) AS (SELECT 1, 1 UNION ALL SELECT n + 1, v * (n + 1) FROM f WHERE n < 6) SELECT * FROM f;
```

```text
 n |  v
---+-----
 1 |   1
 2 |   2
 3 |   6
 4 |  24
 5 | 120
 6 | 720
(6 rows)
```

**26.** `CROSS JOIN LATERAL (SELECT * FROM orders o WHERE o.customer_id = c.id ORDER BY id DESC LIMIT 2) o`.

**27.**

```sql
SELECT id, d::date FROM (VALUES (1, date '2026-07-01', date '2026-07-03')) b(id, a, z), generate_series(a, z, interval '1 day') d;
```

```text
 id |     d
----+------------
  1 | 2026-07-01
  1 | 2026-07-02
  1 | 2026-07-03
(3 rows)
```

**28.** `WITH d AS (DELETE FROM logs WHERE at < now() - interval '90 days' RETURNING *) INSERT INTO logs_archive SELECT * FROM d` — порціями, якщо рядків мільйони.

**29.**

```sql
CREATE TABLE o (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer text);
CREATE TABLE i (order_id int REFERENCES o, sku text, qty int);
WITH new_order AS (INSERT INTO o (customer) VALUES ('Anna') RETURNING id)
INSERT INTO i SELECT id, sku, qty FROM new_order, (VALUES ('lamp', 1), ('bulb', 4)) v(sku, qty) RETURNING *;
```

```text
 order_id | sku  | qty
----------+------+-----
        1 | lamp |   1
        1 | bulb |   4
(2 rows)
```

**30.** `repeat('  ', depth) || name`, сортування за масивом шляху або `SEARCH DEPTH FIRST`.

**31.**

```sql
CREATE TABLE roads (a text, b text, km int);
INSERT INTO roads VALUES ('Kyiv', 'Lviv', 540), ('Lviv', 'Odesa', 790), ('Kyiv', 'Odesa', 475), ('Odesa', 'Kherson', 200);
WITH RECURSIVE t AS (
  SELECT 'Kyiv' AS city, 0 AS km, ARRAY['Kyiv'] AS path
  UNION ALL
  SELECT b, t.km + r.km, path || b FROM t JOIN roads r ON r.a = t.city WHERE b <> ALL (path)
)
SELECT km, array_to_string(path, ' → ') AS path FROM t WHERE city = 'Kherson' ORDER BY km LIMIT 1;
```

```text
 km  |          path
-----+------------------------
 675 | Kyiv → Odesa → Kherson
(1 row)
```

Перебираються всі шляхи: для великих графів — `pgRouting` або окремий алгоритм.

**32.** Рекурсія лише зі стовпцем міста та `UNION`: повтори зникають, цикл безпечний.

**33.** Піднятися від нового батька до кореня: якщо трапився сам вузол — цикл. Перевіряти в тригері під блокуванням дерева.

**34.** Рекурсія множить кількість: `t.qty * p.qty`, наприкінці `sum(qty * price)` листків.

**35.**

```sql
CREATE TABLE c (id int PRIMARY KEY, parent_id int);
INSERT INTO c VALUES (1, NULL), (2, 1), (3, 2), (4, 1);
WITH RECURSIVE b AS (SELECT id FROM c WHERE id = 2 UNION ALL SELECT c.id FROM c JOIN b ON c.parent_id = b.id)
DELETE FROM c WHERE id IN (SELECT id FROM b);
SELECT array_agg(id) FROM c;
```

```text
 array_agg
-----------
 {1,4}
(1 row)
```

**36.** `SEARCH DEPTH FIRST BY created_at, id SET ord` та `ORDER BY ord`.

**37.**

```sql
CREATE TABLE f (a int, b int); INSERT INTO f VALUES (1, 2), (2, 1), (2, 3), (3, 2), (3, 4), (4, 3);
SELECT DISTINCT y.b FROM f x JOIN f y ON y.a = x.b WHERE x.a = 1 AND y.b <> 1 AND NOT EXISTS (SELECT FROM f WHERE a = 1 AND b = y.b);
```

```text
 b
---
 3
(1 row)
```

**38.** Посилання на батька — простий запис, рекурсивне читання; шлях (`ltree`) — швидкі піддерева, дороге переміщення; таблиця всіх пар предок–нащадок — швидке все, але місце `n × глибина`.

**39.** Рекурсія від кожного вузла з `CYCLE`, вибрати `looped`.

**40.** `WHERE depth < 2` у кроці й `depth = 2` зовні.

**41.** Крок перестав вбудовуватися: обчислюється цілком, зовнішній фільтр до індексу не доходить. `NOT MATERIALIZED` або фільтр усередину.

**42.** `FROM unnest($1::bigint[]) AS chat_id CROSS JOIN LATERAL (SELECT * FROM messages m WHERE m.chat_id = chat_id.chat_id ORDER BY id DESC LIMIT 20)`, індекс `(chat_id, id DESC)`.

**43.** Коли груп багато, а рядків у кожній мало: мільйон точкових пошуків повільніший за один прохід.

**44.** `CYCLE`, межа глибини, `statement_timeout`, обмеження цілісності при записі.

**45.** Вони виконуються паралельно щодо одного знімка; залежність задають лише через `RETURNING`.

**46.**

```sql
CREATE TABLE jobs AS SELECT g AS id, 'ready' AS state FROM generate_series(1, 30) g;
WITH picked AS (SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED)
UPDATE jobs SET state = 'running' FROM picked WHERE jobs.id = picked.id;
SELECT state, count(*) FROM jobs GROUP BY 1 ORDER BY 1;
```

```text
  state  | count
---------+-------
 ready   |    20
 running |    10
(2 rows)
```

**47.** `CROSS JOIN LATERAL (SELECT sum(total) AS s FROM (SELECT total FROM orders WHERE customer_id = c.id ORDER BY id DESC LIMIT 2) x) t WHERE s > 1000`.

**48.** Зафіксувати результат на прикладі → назвати зерно кожного підзапиту → винести кроки у `WITH` → перевіряти кожен окремо → порівняти результат `EXCEPT` в обидва боки → переглянути план.

**49.**

```sql
SELECT count(*) AS workdays FROM generate_series(date '2026-07-01', date '2026-07-31', interval '1 day') d WHERE extract(isodow FROM d) < 6;
```

```text
 workdays
----------
       23
(1 row)
```

**50.** Зберігати шлях (`ltree` або масив) та лічильник нащадків, оновлювані при зміні; рекурсія — лише для рідких переміщень.
