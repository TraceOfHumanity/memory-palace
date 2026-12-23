# З'єднання і підзапити у SQLite

Дані розкладено по таблицях, а питання охоплюють кілька одразу. З'єднання складає рядки за умовою, підзапит підставляє результат одного запиту в інший. Ця нотатка пояснює види з'єднань, розмноження рядків, пошук відсутнього та те, як SQLite виконує все це єдиним способом — вкладеними циклами.

Пов'язані нотатки: [[05 Вибірка даних у SQLite|Вибірка даних]], [[07 Групування й агрегати у SQLite|Групування й агрегати]], [[13 Індекси|Індекси]], [[14 EXPLAIN QUERY PLAN і продуктивність|EXPLAIN QUERY PLAN]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти з'єднання

### Усі пари, потім відбір

`JOIN` — усі можливі пари рядків двох таблиць, з яких лишили ті, де умова істинна.

### Вкладений цикл

«Для кожного замовлення знайди його клієнта». SQLite саме так і працює, інших алгоритмів не має.

### Пошук у довіднику

Є номер — відкриваємо довідник на потрібній сторінці. Індекс — алфавіт довідника; без нього гортаємо весь щоразу.

### Фільтр із запитанням

`EXISTS` нічого не додає до рядка, а лише питає: «чи є хоч один?».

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
SELECT o.id, c.name, o.status FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' ORDER BY o.id;
EXPLAIN QUERY PLAN SELECT o.id, c.name, o.status FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = 'paid' ORDER BY o.id;
```

```text
╭─────┬───────┬────────╮
│ id  │ name  │ status │
╞═════╪═══════╪════════╡
│ 101 │ Anna  │ paid   │
│ 102 │ Bob   │ paid   │
│ 105 │ Bob   │ paid   │
│ 106 │ Carol │ paid   │
╰─────┴───────┴────────╯
QUERY PLAN
|--SCAN o
`--SEARCH c USING INTEGER PRIMARY KEY (rowid=?)
```

1. **Пари**: 6 × 5 = 30 пар, з них 6 підходять за ключем, 4 оплачені.
2. **Цикл**: у плані два рядки — зовнішній `SCAN o`, внутрішній `SEARCH c`.
3. **Довідник**: клієнта знайдено за `rowid`, без читання всієї таблиці.
4. **Запитання**: якби імена не були потрібні, вистачило б `EXISTS`.

## 2. Види з'єднань

```sql
SELECT c.name, o.id AS order_id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id ORDER BY c.id, o.id;
SELECT c.name, o.id AS order_id FROM customers c FULL JOIN orders o ON o.customer_id = c.id AND o.status = 'new' WHERE c.id IS NULL OR o.id IS NULL ORDER BY c.id NULLS LAST, o.id;
```

```text
╭───────┬──────────╮
│ name  │ order_id │
╞═══════╪══════════╡
│ Anna  │      101 │
│ Anna  │      103 │
│ Bob   │      102 │
│ Bob   │      105 │
│ Carol │      106 │
│ Dan   │      104 │
│ Eve   │ NULL     │
╰───────┴──────────╯
╭───────┬──────────╮
│ name  │ order_id │
╞═══════╪══════════╡
│ Bob   │ NULL     │
│ Carol │ NULL     │
│ Dan   │ NULL     │
│ Eve   │ NULL     │
│ NULL  │      101 │
│ NULL  │      102 │
│ NULL  │      104 │
│ NULL  │      105 │
│ NULL  │      106 │
╰───────┴──────────╯
```

| Вид | Рядки без пари |
|---|---|
| `JOIN` | зникають |
| `LEFT JOIN` | лишаються ліві, праворуч `NULL` |
| `RIGHT JOIN` (3.39+) | лишаються праві |
| `FULL JOIN` (3.39+) | лишаються всі |
| `CROSS JOIN` | усі пари |

`CROSS JOIN` у SQLite має побічне значення: **забороняє міняти порядок таблиць**. Ліва завжди буде зовнішнім циклом — інструмент ручного керування планом.

`USING (id)` з'єднує за однойменним стовпцем і показує його один раз. `NATURAL JOIN` бере всі збіжні імена: додали обом таблицям `created_at` — і запит мовчки зламався. Не вживайте.

### ON проти WHERE

```sql
SELECT c.name, o.id AS paid_order FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid' ORDER BY c.id, o.id;
SELECT c.name, o.id AS paid_order FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status = 'paid' ORDER BY c.id, o.id;
```

```text
╭───────┬────────────╮
│ name  │ paid_order │
╞═══════╪════════════╡
│ Anna  │        101 │
│ Bob   │        102 │
│ Bob   │        105 │
│ Carol │        106 │
│ Dan   │ NULL       │
│ Eve   │ NULL       │
╰───────┴────────────╯
╭───────┬────────────╮
│ name  │ paid_order │
╞═══════╪════════════╡
│ Anna  │        101 │
│ Bob   │        102 │
│ Bob   │        105 │
│ Carol │        106 │
╰───────┴────────────╯
```

Умова на праву таблицю у `WHERE` відкидає `NULL`-рядки й перетворює `LEFT JOIN` на звичайний. Умови правої таблиці — в `ON`, лівої — у `WHERE`.

## 3. Розмноження рядків

З'єднання «один до багатьох» повторює ліву частину. Суми після двох таких з'єднань хибні:

```sql
CREATE TABLE posts (id INTEGER PRIMARY KEY, title TEXT);
CREATE TABLE likes (post_id INTEGER, user_id INTEGER);
CREATE TABLE comments (post_id INTEGER, body TEXT);
INSERT INTO posts VALUES (1, 'A'), (2, 'B');
INSERT INTO likes VALUES (1, 10), (1, 11), (1, 12);
INSERT INTO comments VALUES (1, 'x'), (1, 'y');
SELECT p.title, count(l.user_id) AS likes, count(c.body) AS comments FROM posts p LEFT JOIN likes l ON l.post_id = p.id LEFT JOIN comments c ON c.post_id = p.id GROUP BY p.id;
SELECT p.title, (SELECT count(*) FROM likes WHERE post_id = p.id) AS likes, (SELECT count(*) FROM comments WHERE post_id = p.id) AS comments FROM posts p;
```

```text
╭───────┬───────┬──────────╮
│ title │ likes │ comments │
╞═══════╪═══════╪══════════╡
│ A     │     6 │        6 │
│ B     │     0 │        0 │
╰───────┴───────┴──────────╯
╭───────┬───────┬──────────╮
│ title │ likes │ comments │
╞═══════╪═══════╪══════════╡
│ A     │     3 │        2 │
│ B     │     0 │        0 │
╰───────┴───────┴──────────╯
```

3 вподобання × 2 коментарі = 6 рядків. Ліки: підзапит на кожну величину або попереднє групування кожної таблиці. `count(DISTINCT ...)` рятує лічильники, але не суми.

## 4. Пошук відсутнього й наявного

```sql
SELECT name FROM customers c WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.status = 'paid');
SELECT name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
SELECT name FROM products WHERE id NOT IN (SELECT product_id FROM order_items);
SELECT name FROM customers WHERE id NOT IN (SELECT referred_by FROM customers);
```

```text
╭───────╮
│ name  │
╞═══════╡
│ Anna  │
│ Bob   │
│ Carol │
╰───────╯
╭──────╮
│ name │
╞══════╡
│ Eve  │
╰──────╯
╭──────╮
│ name │
╘══════╛
╭──────╮
│ name │
╘══════╛
```

Третій результат порожній чесно: кожен товар хоч раз купували. А четвертий — помилково: у `referred_by` є `NULL`, а `NOT IN` з `NULL` ніколи не істинне. Для «немає пари» беріть `NOT EXISTS`: він не розмножує рядків і не боїться `NULL`.

## 5. Самоз'єднання та умови без рівності

```sql
SELECT c.name, r.name AS referred_by FROM customers c LEFT JOIN customers r ON r.id = c.referred_by ORDER BY c.id;
SELECT a.name AS first, b.name AS second FROM customers a JOIN customers b ON a.city = b.city AND a.id < b.id;
```

```text
╭───────┬─────────────╮
│ name  │ referred_by │
╞═══════╪═════════════╡
│ Anna  │ NULL        │
│ Bob   │ Anna        │
│ Carol │ Anna        │
│ Dan   │ Bob         │
│ Eve   │ NULL        │
╰───────┴─────────────╯
╭───────┬────────╮
│ first │ second │
╞═══════╪════════╡
│ Anna  │ Dan    │
╰───────┴────────╯
```

`a.id < b.id` прибирає пару з собою і дзеркальні повтори.

```sql
WITH bands(label, low, high) AS (VALUES ('cheap', 0, 20), ('normal', 20, 100), ('expensive', 100, 1000000))
SELECT b.label, count(p.id) AS products FROM bands b LEFT JOIN products p ON p.price >= b.low AND p.price < b.high GROUP BY b.label ORDER BY b.low;
```

```text
╭───────────┬──────────╮
│   label   │ products │
╞═══════════╪══════════╡
│ cheap     │        2 │
│ normal    │        2 │
│ expensive │        1 │
╰───────────┴──────────╯
```

Напіввідкритий проміжок `[low, high)` не дає граничному значенню потрапити у дві смуги.

## 6. Підзапити

| Місце | Повертає | Приклад |
|---|---|---|
| у виразі | одне значення | `price > (SELECT avg(price) FROM products)` |
| в `IN` | стовпець | `id IN (SELECT ...)` |
| у `FROM` | таблицю | `FROM (SELECT ...) t` |
| в `EXISTS` | так чи ні | `EXISTS (SELECT 1 ...)` |

```sql
SELECT name, price, price - (SELECT avg(price) FROM products p2 WHERE p2.category = p.category) AS vs_category FROM products p ORDER BY id;
SELECT (SELECT name FROM products WHERE price > 1000) AS no_rows, (SELECT name FROM products ORDER BY id) AS several;
```

```text
╭───────┬───────┬─────────────╮
│ name  │ price │ vs_category │
╞═══════╪═══════╪═════════════╡
│ Lamp  │    40 │        17.5 │
│ Bulb  │     5 │       -17.5 │
│ Desk  │   200 │        55.0 │
│ Chair │    90 │       -55.0 │
│ Mug   │    12 │         0.0 │
╰───────┴───────┴─────────────╯
╭─────────┬─────────╮
│ no_rows │ several │
╞═════════╪═════════╡
│ NULL    │ Lamp    │
╰─────────┴─────────╯
```

Скалярний підзапит без рядків — `NULL`, з кількома — SQLite **мовчки бере перший**, тоді як PostgreSQL дала б помилку. Ставте `LIMIT 1` з `ORDER BY` свідомо або перевіряйте унікальність.

**Корельований** підзапит виконується для кожного зовнішнього рядка. З індексом це дешево: у SQLite корельовані підзапити — звичайний, а не заборонений прийом.

`LATERAL` у SQLite немає. «Найновіше для кожного» пишуть через віконну функцію або корельований підзапит:

```sql
SELECT c.name, o.id, o.created_on FROM customers c JOIN orders o ON o.id = (SELECT id FROM orders WHERE customer_id = c.id ORDER BY created_on DESC, id DESC LIMIT 1) ORDER BY c.id;
```

```text
╭───────┬─────┬────────────╮
│ name  │ id  │ created_on │
╞═══════╪═════╪════════════╡
│ Anna  │ 103 │ 2026-06-01 │
│ Bob   │ 105 │ 2026-06-15 │
│ Carol │ 106 │ 2026-07-02 │
│ Dan   │ 104 │ 2026-06-11 │
╰───────┴─────┴────────────╯
```

## 7. Як SQLite виконує з'єднання

Алгоритм один — **вкладені цикли**. Тому все вирішує індекс на внутрішній таблиці.

```sql
EXPLAIN QUERY PLAN SELECT c.name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id;
CREATE INDEX orders_customer ON orders (customer_id);
EXPLAIN QUERY PLAN SELECT c.name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.city = 'Kyiv';
```

```text
QUERY PLAN
|--SCAN o
`--SEARCH c USING INTEGER PRIMARY KEY (rowid=?)
QUERY PLAN
|--SCAN c
`--SEARCH o USING COVERING INDEX orders_customer (customer_id=?)
```

Планувальник сам обирає, що зовні. Коли індексу немає, а таблиці великі, він будує тимчасовий на час запиту — у плані `AUTOMATIC COVERING INDEX`:

```sql
CREATE TABLE a (id INTEGER PRIMARY KEY, k INTEGER);
CREATE TABLE b (k INTEGER, v TEXT);
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20000) INSERT INTO a SELECT i, i FROM n;
INSERT INTO b SELECT k, 'v' FROM a;
ANALYZE;
EXPLAIN QUERY PLAN SELECT count(*) FROM a JOIN b ON b.k = a.k WHERE b.v = 'v';
```

```text
QUERY PLAN
|--SCAN b
|--BLOOM FILTER ON a (k=?)
`--SEARCH a USING AUTOMATIC COVERING INDEX (k=?)
```

Побачили `AUTOMATIC` у частому запиті — створіть справжній індекс.

У плані також трапляється `BLOOM FILTER ON`: швидка попередня перевірка «такого ключа точно немає».

## 8. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`LEFT JOIN` завжди зберігає ліві рядки» | Поки `WHERE` не відкине `NULL` |
| «Порядок таблиць у запиті важливий» | Планувальник міняє його сам, крім `CROSS JOIN` і зовнішніх |
| «`NOT IN` = `NOT EXISTS`» | `NULL` у списку робить результат порожнім |
| «Підзапит із кількома рядками впаде» | Візьметься перший |
| «Зовнішній ключ прискорює `JOIN`» | Прискорює індекс, якого він не створює |
| «`DISTINCT` лікує дублікати» | Ховає хибне з'єднання |
| «Є hash join» | Лише цикли та автоматичні індекси |
| «Корельовані підзапити — зло» | З індексом вони такі самі цикли |

## 9. Шпаргалка

| Потреба | Запис |
|---|---|
| Усі ліві | `LEFT JOIN ... ON ... AND r.x = 1` |
| Немає пари | `NOT EXISTS (SELECT 1 ...)` |
| Є пара | `EXISTS (SELECT 1 ...)` |
| Останній для кожного | підзапит з `ORDER BY ... LIMIT 1` |
| Кілька лічильників | окремі підзапити |
| Пари без дзеркальних | `a.id < b.id` |
| Зафіксувати порядок | `a CROSS JOIN b ON ...` |
| Показати план | `EXPLAIN QUERY PLAN ...` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим `LEFT JOIN` відрізняється від `JOIN`?

**2.** Скільки рядків дасть `CROSS JOIN` таблиць на 4 і 5 рядків?

**3.** Що таке корельований підзапит?

**4.** Чому `NOT IN` небезпечний?

**5.** Який алгоритм з'єднання має SQLite?

**6.** Навіщо `a.id < b.id` у самоз'єднанні?

**7.** Що означає `AUTOMATIC INDEX` у плані?

**8.** Чому сума зростає після другого `JOIN`?

**9.** Що повертає скалярний підзапит без рядків?

**10.** Чому не вживають `NATURAL JOIN`?

### Рівень 2. Передбачте

**11.**

```sql
SELECT count(*) AS n FROM customers LEFT JOIN orders ON orders.customer_id = customers.id;
```

**12.**

```sql
SELECT c.name, count(*) AS stars, count(o.id) AS ids FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id;
```

**13.**

```sql
WITH a(x) AS (VALUES (1), (2), (NULL)), b(x) AS (VALUES (2), (NULL), (2))
SELECT a.x AS ax, b.x AS bx FROM a JOIN b ON a.x = b.x;
```

**14.**

```sql
WITH a(x) AS (VALUES (1), (NULL)), b(x) AS (VALUES (1), (NULL))
SELECT count(*) AS n FROM a JOIN b ON a.x IS b.x;
```

**15.**

```sql
SELECT (SELECT name FROM products WHERE category = 'light' ORDER BY price) AS v;
```

**16.**

```sql
SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;
```

**17.**

```sql
SELECT c.name, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND c.city = 'Kyiv' ORDER BY c.id, o.id;
```

**18.**

```sql
WITH t(id, parent) AS (VALUES (1, NULL), (2, 1), (3, 1), (4, 2))
SELECT p.id, count(c.id) AS children FROM t p LEFT JOIN t c ON c.parent = p.id GROUP BY p.id;
```

**19.**

```sql
WITH a(id, v) AS (VALUES (1, 'x')), b(id, w) AS (VALUES (1, 'y'), (2, 'z'))
SELECT * FROM a RIGHT JOIN b USING (id);
```

**20.**

```sql
SELECT count(*) AS n FROM customers c WHERE c.id IN (SELECT customer_id FROM orders);
```

### Рівень 3. Напишіть

**21.** Сума кожного оплаченого замовлення з іменем клієнта.

**22.** Товари, яких не купували.

**23.** Клієнти, що купили і лампу, і лампочку.

**24.** Для кожної категорії — найдорожчий товар.

**25.** Клієнти без оплачених замовлень.

**26.** Клієнти та кількість людей, яких вони привели.

**27.** Замовлення, дорожчі за середнє.

**28.** Пари товарів, куплених разом.

**29.** Знайти рядки таблиці `a`, яких немає в `b`, та навпаки.

**30.** Бронювання, що перетинаються в часі для однієї кімнати.

### Рівень 4. Діагноз

**31.** Виторг у звіті подвоївся після додавання таблиці доставок.

**32.** `LEFT JOIN` поводиться як `JOIN`.

**33.** З'єднання двох таблиць по 100 000 рядків триває хвилини.

**34.** Звіт «без замовлень» порожній, хоча такі клієнти є.

**35.** `ambiguous column name: id`.

**36.** Після `ANALYZE` запит став повільнішим.

**37.** Підзапит повертає «випадкове» ім'я.

**38.** З'єднання за текстовим кодом не знаходить пар, хоча на вигляд вони однакові.

**39.** `NATURAL JOIN` почав повертати порожньо після міграції.

**40.** `SELECT DISTINCT` додали «щоб не було повторів», і запит уповільнився вдесятеро.

### Рівень 5. Рішення

**41.** Один великий запит чи кілька малих у SQLite?

**42.** Коли варто дублювати назву товару в рядку замовлення?

**43.** `JOIN` чи `EXISTS`, якщо потрібен лише факт?

**44.** Як упевнитися, що з'єднання не розмножує рядки?

**45.** Таблиці в різних файлах: `ATTACH` чи з'єднання в коді?

**46.** Чи варто вручну задавати порядок через `CROSS JOIN`?

**47.** ORM робить запит на кожен рядок. Для SQLite це проблема?

**48.** Звіт із десяти таблиць. Як писати, щоб можна було прочитати?

**49.** Коли замість SQLite брати рушій із hash join?

**50.** Поясніть `LEFT JOIN` на прикладі списку гостей.

### Відповіді

**1.** Лишає ліві рядки без пари.

**2.** 20.

**3.** Той, що звертається до рядка зовнішнього запиту.

**4.** Один `NULL` у списку — і результат порожній.

**5.** Вкладені цикли.

**6.** Щоб не було пари з собою та дзеркальних.

**7.** Базі бракує індексу, і вона будує його на час запиту.

**8.** Рядки розмножилися, кожна сума врахована кілька разів.

**9.** `NULL`.

**10.** Умова залежить від збігу імен і змінюється разом зі схемою.

**11.** 6 замовлень і Eve без замовлень.

```text
╭───╮
│ n │
╞═══╡
│ 7 │
╰───╯
```

**12.** `count(*)` рахує й рядок із `NULL`.

```text
╭───────┬───────┬─────╮
│ name  │ stars │ ids │
╞═══════╪═══════╪═════╡
│ Anna  │     2 │   2 │
│ Bob   │     2 │   2 │
│ Carol │     1 │   1 │
│ Dan   │     1 │   1 │
│ Eve   │     1 │   0 │
╰───────┴───────┴─────╯
```

**13.** `NULL` не рівне `NULL`, двійка знайшла двох.

```text
╭────┬────╮
│ ax │ bx │
╞════╪════╡
│  2 │  2 │
│  2 │  2 │
╰────┴────╯
```

**14.** `IS` вважає `NULL` однаковими.

```text
╭───╮
│ n │
╞═══╡
│ 2 │
╰───╯
```

**15.** Узято перший рядок.

```text
╭──────╮
│  v   │
╞══════╡
│ Bulb │
╰──────╯
```

**16.**

```text
╭──────╮
│ name │
╞══════╡
│ Eve  │
╰──────╯
```

**17.** Умова на ліву таблицю в `ON` нікого не прибирає, лише позбавляє пари.

```text
╭───────┬──────╮
│ name  │  id  │
╞═══════╪══════╡
│ Anna  │  101 │
│ Anna  │  103 │
│ Bob   │ NULL │
│ Carol │ NULL │
│ Dan   │  104 │
│ Eve   │ NULL │
╰───────┴──────╯
```

**18.**

```text
╭────┬──────────╮
│ id │ children │
╞════╪══════════╡
│  1 │        2 │
│  2 │        1 │
│  3 │        0 │
│  4 │        0 │
╰────┴──────────╯
```

**19.** `USING` показує спільний ключ один раз.

```text
╭────┬──────┬───╮
│ id │  v   │ w │
╞════╪══════╪═══╡
│  1 │ x    │ y │
│  2 │ NULL │ z │
╰────┴──────┴───╯
```

**20.** `IN` не розмножує.

```text
╭───╮
│ n │
╞═══╡
│ 4 │
╰───╯
```

**21.**

```sql
SELECT o.id, c.name, sum(i.qty * i.price) AS total FROM orders o JOIN customers c ON c.id = o.customer_id JOIN order_items i ON i.order_id = o.id WHERE o.status = 'paid' GROUP BY o.id ORDER BY o.id;
```

```text
╭─────┬───────┬───────╮
│ id  │ name  │ total │
╞═════╪═══════╪═══════╡
│ 101 │ Anna  │   100 │
│ 102 │ Bob   │   180 │
│ 105 │ Bob   │    76 │
│ 106 │ Carol │   540 │
╰─────┴───────┴───────╯
```

**22.** `SELECT name FROM products p WHERE NOT EXISTS (SELECT 1 FROM order_items WHERE product_id = p.id)`.

**23.**

```sql
SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id WHERE p.name IN ('Lamp', 'Bulb') GROUP BY c.id HAVING count(DISTINCT p.id) = 2;
```

```text
╭──────╮
│ name │
╞══════╡
│ Anna │
╰──────╯
```

**24.** `SELECT * FROM products p WHERE price = (SELECT max(price) FROM products WHERE category = p.category)` — за рівності цін дасть обидва.

**25.** `NOT EXISTS (SELECT 1 FROM orders WHERE customer_id = c.id AND status = 'paid')`.

**26.** `SELECT r.name, count(c.id) FROM customers r LEFT JOIN customers c ON c.referred_by = r.id GROUP BY r.id`.

**27.**

```sql
WITH totals AS (SELECT order_id, sum(qty * price) AS total FROM order_items GROUP BY order_id)
SELECT * FROM totals WHERE total > (SELECT avg(total) FROM totals);
```

```text
╭──────────┬───────╮
│ order_id │ total │
╞══════════╪═══════╡
│      106 │   540 │
╰──────────┴───────╯
```

**28.**

```sql
SELECT a.product_id AS p1, b.product_id AS p2, count(*) AS times FROM order_items a JOIN order_items b ON a.order_id = b.order_id AND a.product_id < b.product_id GROUP BY 1, 2;
```

```text
╭────┬────┬───────╮
│ p1 │ p2 │ times │
╞════╪════╪═══════╡
│  1 │  2 │     1 │
│  2 │  5 │     1 │
│  3 │  4 │     1 │
╰────┴────┴───────╯
```

**29.** `SELECT 'a', * FROM (SELECT * FROM a EXCEPT SELECT * FROM b) UNION ALL SELECT 'b', * FROM (SELECT * FROM b EXCEPT SELECT * FROM a)`.

**30.** `... ON a.room_id = b.room_id AND a.id < b.id AND a.starts_at < b.ends_at AND b.starts_at < a.ends_at`.

**31.** Кілька доставок на замовлення розмножили рядки. Згрупувати доставки окремо.

**32.** Умова на праву таблицю у `WHERE`. Перенести в `ON`.

**33.** Немає індексу на стовпці з'єднання.

**34.** `NOT IN` і `NULL`. `NOT EXISTS`.

**35.** Стовпець є в обох таблицях: уточнити псевдонімом.

**36.** Статистика нетипова, обрано інший порядок. Порівняти плани, перевірити індекси; крайній засіб — `CROSS JOIN` або унарний `+`.

**37.** Кілька рядків без `ORDER BY`. Уточнити умову або впорядкувати.

**38.** Різні типи (`15` проти `'15'`), пробіли або регістр. Перевірити `typeof` і `quote`.

**39.** З'явився спільний стовпець, наприклад `updated_at`.

**40.** Прибирається наслідок хибного з'єднання. `EXISTS` замість `JOIN`.

**41.** Обидва прийнятні: немає мережі. Кілька простих запитів у **одній транзакції читання** часто зрозуміліші.

**42.** Коли це історичний факт: назва й ціна на момент купівлі.

**43.** `EXISTS`: не розмножує й зупиняється на першому збігу.

**44.** Порівняти `count(*)` з кількістю рядків лівої таблиці; перевірити унікальність ключа праворуч.

**45.** `ATTACH`, якщо файли на одній машині: одна транзакція читання і планувальник бачить обидва.

**46.** Лише після вимірювання й `ANALYZE`; коментар у тексті запиту й тест плану.

**47.** Рідко: запит коштує мікросекунди. Але під час переходу на сервер база стане вузьким місцем.

**48.** `WITH` із зрозумілими назвами, кожна частина — одне питання, перевірка кількості рядків на кроках.

**49.** Аналітика: з'єднання мільйонів на мільйони без вибіркових умов — DuckDB, PostgreSQL.

**50.** Список гостей — ліва таблиця, подарунки — права. У `LEFT JOIN` гість без подарунка лишається у списку з порожньою клітинкою; у `JOIN` його викреслено.
