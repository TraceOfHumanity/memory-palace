# CTE і рекурсія

`WITH` дає підзапиту ім'я, а `WITH RECURSIVE` дозволяє запитові звертатися до власного результату. Перше робить довгі запити читабельними, друге — обходить дерева, графи й генерує ряди. У SQLite рекурсія ще й замінює цикли, яких немає без збережених процедур.

Пов'язані нотатки: [[06 З'єднання і підзапити у SQLite|З'єднання і підзапити]], [[08 Віконні функції у SQLite|Віконні функції]], [[10 Зміна даних у SQLite|Зміна даних]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти WITH

### Проміжні змінні

`const paid = ...; const totals = ...;` — кроки обчислення з назвами. CTE робить те саме в SQL.

### Черга завдань

Рекурсія — черга: поклали перший рядок; беремо рядок із черги, породжуємо нові, кладемо назад; порожня черга — кінець.

### Хвиля по дереву

Крок 0 — корінь, крок 1 — його діти, крок 2 — онуки. Кожна хвиля народжується з попередньої.

### Цикл while

Початкова частина — ініціалізація, рекурсивна — тіло, `WHERE` — умова виходу. Забули умову — цикл нескінченний.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE categories (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES categories, name TEXT NOT NULL) STRICT;
INSERT INTO categories VALUES (1, NULL, 'Home'), (2, 1, 'Kitchen'), (3, 1, 'Light'), (4, 2, 'Cups'), (5, 2, 'Knives'), (6, 4, 'Espresso'), (7, NULL, 'Garden');
```

```sql
WITH RECURSIVE branch(id, name, depth) AS (
  SELECT id, name, 0 FROM categories WHERE id = 1
  UNION ALL
  SELECT c.id, c.name, b.depth + 1 FROM branch b JOIN categories c ON c.parent_id = b.id
)
SELECT * FROM branch;
```

```text
╭────┬──────────┬───────╮
│ id │   name   │ depth │
╞════╪══════════╪═══════╡
│  1 │ Home     │     0 │
│  2 │ Kitchen  │     1 │
│  3 │ Light    │     1 │
│  4 │ Cups     │     2 │
│  5 │ Knives   │     2 │
│  6 │ Espresso │     3 │
╰────┴──────────┴───────╯
```

1. **Змінна**: `branch` — ім'я для всієї гілки.
2. **Черга**: `Home` породив `Kitchen` і `Light`, ті — своїх дітей.
3. **Хвиля**: `depth` — номер хвилі.
4. **Цикл**: дітей немає — рядків немає — кінець.

## 2. Звичайний WITH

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
WITH paid AS (SELECT id, customer_id FROM orders WHERE status = 'paid'),
totals AS (SELECT p.customer_id, sum(i.qty * i.price) AS spent FROM paid p JOIN order_items i ON i.order_id = p.id GROUP BY p.customer_id)
SELECT c.name, coalesce(t.spent, 0) AS spent FROM customers c LEFT JOIN totals t ON t.customer_id = c.id ORDER BY spent DESC, c.id;
```

```text
╭───────┬───────╮
│ name  │ spent │
╞═══════╪═══════╡
│ Carol │   540 │
│ Bob   │   256 │
│ Anna  │   100 │
│ Dan   │     0 │
│ Eve   │     0 │
╰───────┴───────╯
```

Пізніші частини бачать попередні. CTE живе лише в одній команді; потрібна довше — тимчасова таблиця або подання.

### Чи обчислюється двічі

CTE, використана **один раз**, вбудовується в запит, як підзапит: фільтр проникає всередину. Використана двічі — зазвичай обчислюється один раз і зберігається. Керувати можна явно (3.35+):

```sql
EXPLAIN QUERY PLAN WITH t AS NOT MATERIALIZED (SELECT * FROM orders) SELECT * FROM t WHERE id = 101;
EXPLAIN QUERY PLAN WITH t AS MATERIALIZED (SELECT * FROM orders) SELECT * FROM t WHERE id = 101;
```

```text
QUERY PLAN
`--SEARCH orders USING INTEGER PRIMARY KEY (rowid=?)
QUERY PLAN
|--MATERIALIZE t
|  `--SCAN orders
`--SCAN t
```

`MATERIALIZED` — бар'єр: спершу все, потім фільтр. Корисно, коли підзапит дорогий і потрібен кілька разів.

## 3. Генерація рядів

```sql
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5) SELECT group_concat(i) AS numbers FROM n;
WITH RECURSIVE d(day) AS (SELECT '2026-02-27' UNION ALL SELECT date(day, '+1 day') FROM d WHERE day < '2026-03-02') SELECT day FROM d;
WITH RECURSIVE f(a, b) AS (SELECT 0, 1 UNION ALL SELECT b, a + b FROM f LIMIT 10) SELECT group_concat(a, ' ') AS fibonacci FROM f;
```

```text
╭───────────╮
│  numbers  │
╞═══════════╡
│ 1,2,3,4,5 │
╰───────────╯
╭────────────╮
│    day     │
╞════════════╡
│ 2026-02-27 │
│ 2026-02-28 │
│ 2026-03-01 │
│ 2026-03-02 │
╰────────────╯
╭────────────────────────╮
│       fibonacci        │
╞════════════════════════╡
│ 0 1 1 2 3 5 8 13 21 34 │
╰────────────────────────╯
```

`LIMIT` усередині рекурсивної частини обриває її — добрий запобіжник під час налагодження.

### Розбити рядок

```sql
WITH RECURSIVE parts(word, rest) AS (
  SELECT NULL, 'red,green,,blue' || ','
  UNION ALL
  SELECT substr(rest, 1, instr(rest, ',') - 1), substr(rest, instr(rest, ',') + 1) FROM parts WHERE rest <> ''
)
SELECT quote(word) AS word FROM parts WHERE word IS NOT NULL;
```

```text
╭─────────╮
│  word   │
╞═════════╡
│ 'red'   │
│ 'green' │
│ ''      │
│ 'blue'  │
╰─────────╯
```

Якщо значення прості, коротше через JSON: `json_each('["' || replace(s, ',', '","') || '"]')`.

## 4. Дерева

### Шлях, сортування, відступи

```sql
WITH RECURSIVE t(id, name, depth, path) AS (
  SELECT id, name, 0, name FROM categories WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.name, t.depth + 1, t.path || ' / ' || c.name FROM t JOIN categories c ON c.parent_id = t.id
)
SELECT printf('%.*c', depth * 2, ' ') || name AS tree, path FROM t ORDER BY path;
```

```text
╭────────────────┬──────────────────────────────────╮
│      tree      │               path               │
╞════════════════╪══════════════════════════════════╡
│  Garden        │ Garden                           │
│  Home          │ Home                             │
│   Kitchen      │ Home / Kitchen                   │
│     Cups       │ Home / Kitchen / Cups            │
│       Espresso │ Home / Kitchen / Cups / Espresso │
│     Knives     │ Home / Kitchen / Knives          │
│   Light        │ Home / Light                     │
╰────────────────┴──────────────────────────────────╯
```

### Обхід углиб і вшир

`ORDER BY` **усередині** рекурсивної частини керує чергою: який рядок узяти наступним.

```sql
WITH RECURSIVE t(id, name, depth) AS (
  SELECT id, name, 0 FROM categories WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.name, t.depth + 1 FROM t JOIN categories c ON c.parent_id = t.id ORDER BY 3 DESC, 2
) SELECT group_concat(name, ' > ') AS depth_first FROM t;
WITH RECURSIVE t(id, name, depth) AS (
  SELECT id, name, 0 FROM categories WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.name, t.depth + 1 FROM t JOIN categories c ON c.parent_id = t.id ORDER BY 3, 2
) SELECT group_concat(name, ' > ') AS breadth_first FROM t;
```

```text
╭────────────────────────────────────────────────────────────╮
│                        depth_first                         │
╞════════════════════════════════════════════════════════════╡
│ Garden > Home > Kitchen > Cups > Espresso > Knives > Light │
╰────────────────────────────────────────────────────────────╯
╭────────────────────────────────────────────────────────────╮
│                       breadth_first                        │
╞════════════════════════════════════════════════════════════╡
│ Garden > Home > Kitchen > Light > Cups > Knives > Espresso │
╰────────────────────────────────────────────────────────────╯
```

Глибина за спаданням — спершу вглиб; за зростанням — рівнями.

### Угору, до предків

```sql
WITH RECURSIVE up(id, parent_id, name, step) AS (
  SELECT id, parent_id, name, 0 FROM categories WHERE id = 6
  UNION ALL
  SELECT c.id, c.parent_id, c.name, step + 1 FROM up JOIN categories c ON c.id = up.parent_id
)
SELECT group_concat(name, ' / ' ORDER BY step DESC) AS breadcrumbs FROM up;
```

```text
╭──────────────────────────────────╮
│           breadcrumbs            │
╞══════════════════════════════════╡
│ Home / Kitchen / Cups / Espresso │
╰──────────────────────────────────╯
```

### Підсумки по гілках

```sql
CREATE TABLE goods (id INTEGER PRIMARY KEY, category_id INTEGER, qty INTEGER);
INSERT INTO goods VALUES (1, 4, 5), (2, 5, 2), (3, 6, 7), (4, 3, 1);
WITH RECURSIVE under(root, id) AS (
  SELECT id, id FROM categories
  UNION ALL
  SELECT u.root, c.id FROM under u JOIN categories c ON c.parent_id = u.id
)
SELECT c.name, coalesce(sum(g.qty), 0) AS qty FROM categories c JOIN under u ON u.root = c.id LEFT JOIN goods g ON g.category_id = u.id GROUP BY c.id;
```

```text
╭──────────┬─────╮
│   name   │ qty │
╞══════════╪═════╡
│ Home     │  15 │
│ Kitchen  │  14 │
│ Light    │   1 │
│ Cups     │  12 │
│ Knives   │   2 │
│ Espresso │   7 │
│ Garden   │   0 │
╰──────────┴─────╯
```

Без індексу на `parent_id` кожен крок читає всю таблицю.

## 5. Графи і цикли

У графі до вершини ведуть кілька шляхів, а цикли роблять рекурсію нескінченною. `UNION` замість `UNION ALL` відкидає вже бачені **рядки**:

```sql
CREATE TABLE follows (a TEXT, b TEXT, PRIMARY KEY (a, b)) STRICT, WITHOUT ROWID;
INSERT INTO follows VALUES ('Anna', 'Bob'), ('Bob', 'Carol'), ('Carol', 'Anna'), ('Carol', 'Dan'), ('Eve', 'Anna');
WITH RECURSIVE reach(who) AS (SELECT 'Anna' UNION SELECT b FROM reach JOIN follows ON a = who)
SELECT group_concat(who, ', ') AS reachable FROM reach;
```

```text
╭───────────────────────╮
│       reachable       │
╞═══════════════════════╡
│ Anna, Bob, Carol, Dan │
╰───────────────────────╯
```

Щойно в рядку з'являється глибина чи шлях, він щоразу новий, і `UNION` не рятує. Тоді перевіряють шлях або обмежують глибину:

```sql
CREATE TABLE roads (a TEXT, b TEXT, km INTEGER);
INSERT INTO roads VALUES ('Kyiv', 'Lviv', 540), ('Kyiv', 'Odesa', 475), ('Odesa', 'Lviv', 800), ('Lviv', 'Kyiv', 540), ('Lviv', 'Uzhhorod', 260);
WITH RECURSIVE trip(city, km, path) AS (
  SELECT 'Kyiv', 0, '/Kyiv/'
  UNION ALL
  SELECT r.b, trip.km + r.km, path || r.b || '/' FROM trip JOIN roads r ON r.a = trip.city WHERE instr(path, '/' || r.b || '/') = 0
)
SELECT city, min(km) AS km, path FROM trip GROUP BY city ORDER BY km;
```

```text
╭──────────┬─────┬──────────────────────╮
│   city   │ km  │         path         │
╞══════════╪═════╪══════════════════════╡
│ Kyiv     │   0 │ /Kyiv/               │
│ Odesa    │ 475 │ /Kyiv/Odesa/         │
│ Lviv     │ 540 │ /Kyiv/Lviv/          │
│ Uzhhorod │ 800 │ /Kyiv/Lviv/Uzhhorod/ │
╰──────────┴─────┴──────────────────────╯
```

Перебір усіх шляхів зростає вибухово: на великому графі — алгоритм Дейкстри в застосунку.

## 6. Правила рекурсивної частини

- Рекурсивна таблиця згадується у `FROM` рівно один раз на кожен `SELECT` і не в підзапиті.
- У рекурсивній частині заборонені агрегати й віконні функції; підсумок — зовні.
- Можна мати кілька початкових і кілька рекурсивних `SELECT` (з 3.34).
- Рядки обробляються **по одному**, а не цілою хвилею: на відміну від PostgreSQL, немає «поточного рівня», лише черга.
- `SEARCH` і `CYCLE` зі стандарту відсутні: їх замінюють `ORDER BY` і шлях.
- Рекурсивність визначається змістом: слово `RECURSIVE` можна пропустити, але воно пояснює намір.

## 7. WITH і зміна даних

`WITH` може стояти перед `INSERT`, `UPDATE`, `DELETE`:

```sql
WITH RECURSIVE branch(id) AS (SELECT 2 UNION ALL SELECT c.id FROM branch JOIN categories c ON c.parent_id = branch.id)
DELETE FROM categories WHERE id IN (SELECT id FROM branch) RETURNING id, name;
SELECT group_concat(name) AS left FROM categories;
```

```text
╭────┬──────────╮
│ id │   name   │
╞════╪══════════╡
│  2 │ Kitchen  │
│  4 │ Cups     │
│  5 │ Knives   │
│  6 │ Espresso │
╰────┴──────────╯
╭───────────────────╮
│       left        │
╞═══════════════════╡
│ Home,Light,Garden │
╰───────────────────╯
```

А от зміна **всередині** `WITH`, як у PostgreSQL (`WITH moved AS (DELETE ... RETURNING *) INSERT ...`), не підтримується: пишуть дві команди в одній транзакції.

```sql
CREATE TABLE test_users (id INTEGER PRIMARY KEY, name TEXT, age INTEGER) STRICT;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000)
INSERT INTO test_users (name, age) SELECT 'user' || i, 18 + i % 60 FROM n;
SELECT count(*) AS n, min(age) AS min, max(age) AS max FROM test_users;
```

```text
╭────────┬─────┬─────╮
│   n    │ min │ max │
╞════════╪═════╪═════╡
│ 100000 │  18 │  77 │
╰────────┴─────┴─────╯
```

Генерація тестових даних — найчастіше застосування рекурсії в щоденній роботі.

## 8. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «CTE завжди повільніша за підзапит» | Одноразова вбудовується |
| «CTE завжди кешується» | Лише якщо її використано кілька разів або `MATERIALIZED` |
| «`UNION` захистить від циклів» | Поки в рядку немає лічильника чи шляху |
| «Рекурсія сама зупиниться» | Лише коли нових рядків немає |
| «`ORDER BY` усередині сортує результат» | Керує чергою обходу |
| «Можна рахувати `sum` у рекурсії» | Лише накопичувати в стовпці |
| «`DELETE` у `WITH` працює» | Ні, дві команди |
| «Дерево — завжди рекурсія» | Іноді краще збережений шлях або таблиця предків |

## 9. Шпаргалка

| Потреба | Запис |
|---|---|
| Числа 1..N | `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < :n)` |
| Нащадки | початок — корінь, крок — `ON c.parent_id = t.id` |
| Предки | крок — `ON c.id = t.parent_id` |
| Досяжні в графі | `UNION` |
| Обхід углиб | `ORDER BY depth DESC` усередині |
| Запобіжник | `LIMIT` або `WHERE depth < 20` |
| Обчислити раз | `AS MATERIALIZED (...)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що дає `WITH`?

**2.** З яких частин складається рекурсивний запит?

**3.** Коли рекурсія зупиняється?

**4.** Чим `UNION` корисний у графі?

**5.** Що робить `MATERIALIZED`?

**6.** Скільки живе CTE?

**7.** Як обійти дерево вглиб?

**8.** Чи дозволено агрегат у рекурсивній частині?

**9.** Навіщо індекс на `parent_id`?

**10.** Чим обмежити нескінченну рекурсію?

### Рівень 2. Передбачте

**11.**

```sql
WITH RECURSIVE n(i) AS (SELECT 10 UNION ALL SELECT i - 3 FROM n WHERE i > 0) SELECT group_concat(i) AS v FROM n;
```

**12.**

```sql
WITH a AS (SELECT 1 AS x), b AS (SELECT x + 1 AS y FROM a), c AS (SELECT x + y AS z FROM a, b) SELECT * FROM c;
```

**13.**

```sql
WITH RECURSIVE n(i) AS (SELECT 1 UNION SELECT (i * 2) % 7 FROM n) SELECT group_concat(i) AS v FROM n;
```

**14.**

```sql
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT i FROM n LIMIT 3;
```

**15.**

```sql
WITH RECURSIVE t(id) AS (SELECT 4 UNION ALL SELECT c.id FROM t JOIN categories c ON c.parent_id = t.id) SELECT count(*) AS n FROM t;
```

**16.**

```sql
WITH RECURSIVE f(n, v) AS (SELECT 1, 1 UNION ALL SELECT n + 1, v * (n + 1) FROM f WHERE n < 6) SELECT max(v) AS v FROM f;
```

**17.**

```sql
WITH t(a) AS (VALUES (1), (2)), t2 AS (SELECT a * 10 AS a FROM t) SELECT * FROM t UNION ALL SELECT * FROM t2;
```

**18.**

```sql
WITH RECURSIVE s(t, r) AS (SELECT 'abc', '' UNION ALL SELECT substr(t, 2), substr(t, 1, 1) || r FROM s WHERE t <> '') SELECT r FROM s WHERE t = '';
```

**19.**

```sql
WITH RECURSIVE t(id, d) AS (SELECT id, 1 FROM categories WHERE parent_id IS NULL UNION ALL SELECT c.id, d + 1 FROM t JOIN categories c ON c.parent_id = t.id) SELECT d, count(*) AS n FROM t GROUP BY d;
```

**20.**

```sql
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT max(i) + 1 FROM n WHERE i < 3) SELECT * FROM n;
```

### Рівень 3. Напишіть

**21.** Усі дні червня 2026 року.

**22.** Усі нащадки категорії з іменем `Kitchen`.

**23.** Листя дерева (категорії без дітей).

**24.** Глибина дерева.

**25.** Чи є категорія 6 нащадком категорії 2?

**26.** Друзі друзів на відстані рівно 2.

**27.** Таблиця множення 3×3 одним запитом.

**28.** Перевірка на цикл у таблиці категорій.

**29.** 1 000 тестових замовлень із випадковими датами за рік.

**30.** Двійковий запис числа 37.

### Рівень 4. Діагноз

**31.** Запит виконується нескінченно, пам'ять росте.

**32.** Обхід дерева на 200 000 вузлів триває хвилини.

**33.** `circular reference: t`.

**34.** Після рефакторингу на CTE запит читає всю таблицю.

**35.** `UNION` у рекурсії не зупинив цикл.

**36.** У рядку генерації дат є зайвий останній день.

**37.** `recursive aggregate queries not supported`.

**38.** Дерево виводиться рівнями, а треба гілками.

**39.** `near "DELETE": syntax error` у `WITH moved AS (DELETE ...)`.

**40.** Та сама CTE з `random()` дає різні значення у двох місцях.

### Рівень 5. Рішення

**41.** Список суміжності, збережений шлях чи таблиця предків?

**42.** CTE чи тимчасова таблиця?

**43.** Коментарі з відповідями: як читати дерево сторінками?

**44.** Найкоротший шлях на карті міста: SQL чи код?

**45.** Чи замінювати всі підзапити на `WITH`?

**46.** Склад виробу з деталей (*bill of materials*) із кількостями.

**47.** Як захистити застосунок від зациклених даних?

**48.** Дерево на 30 вузлів для меню. Рекурсія чи читання всього?

**49.** Довгий звіт із восьми CTE повільний. План дій?

**50.** Поясніть рекурсію в SQL без слова «рекурсія».

### Відповіді

**1.** Ім'я для підзапиту в межах команди.

**2.** Початкова, `UNION ALL`, рекурсивна.

**3.** Коли черга порожня або спрацював `LIMIT`.

**4.** Відкидає вже отримані рядки.

**5.** Обчислює підзапит окремо й один раз.

**6.** Одну команду.

**7.** `ORDER BY depth DESC` у рекурсивній частині.

**8.** Ні.

**9.** Кожен крок шукає дітей.

**10.** `LIMIT` або умова на глибину.

**11.** Умова перевіряє попереднє значення: з 1 ще народжується −2.

```text
╭─────────────╮
│      v      │
╞═════════════╡
│ 10,7,4,1,-2 │
╰─────────────╯
```

**12.**

```text
╭───╮
│ z │
╞═══╡
│ 3 │
╰───╯
```

**13.** 1, 2, 4, а далі знову 1 — повтор відкинуто.

```text
╭───────╮
│   v   │
╞═══════╡
│ 1,2,4 │
╰───────╯
```

**14.** Рядки видаються по одному: зовнішній `LIMIT` зупинив нескінченний ряд.

```text
╭───╮
│ i │
╞═══╡
│ 1 │
│ 2 │
│ 3 │
╰───╯
```

**15.**

```text
╭───╮
│ n │
╞═══╡
│ 2 │
╰───╯
```

**16.** Факторіал шести.

```text
╭─────╮
│  v  │
╞═════╡
│ 720 │
╰─────╯
```

**17.**

```text
╭────╮
│ a  │
╞════╡
│  1 │
│  2 │
│ 10 │
│ 20 │
╰────╯
```

**18.** Рядок навпаки.

```text
╭─────╮
│  r  │
╞═════╡
│ cba │
╰─────╯
```

**19.**

```text
╭───┬───╮
│ d │ n │
╞═══╪═══╡
│ 1 │ 2 │
│ 2 │ 2 │
│ 3 │ 2 │
│ 4 │ 1 │
╰───┴───╯
```

**20.**

```text
Parse error: recursive aggregate queries not supported
```

**21.** Початок `'2026-06-01'`, крок `date(day, '+1 day')`, умова `day < '2026-06-30'`.

**22.** Початок `SELECT id, name FROM categories WHERE name = 'Kitchen'`, далі як у розділі 1.

**23.**

```sql
SELECT name FROM categories c WHERE NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = c.id);
```

```text
╭──────────╮
│   name   │
╞══════════╡
│ Light    │
│ Knives   │
│ Espresso │
│ Garden   │
╰──────────╯
```

**24.** Обхід із `depth` і `SELECT max(depth) + 1`.

**25.** Піти вгору від 6 і перевірити `SELECT EXISTS (SELECT 1 FROM up WHERE id = 2)`: шлях угору короткий.

**26.** `SELECT DISTINCT f2.b FROM follows f1 JOIN follows f2 ON f2.a = f1.b WHERE f1.a = 'Anna' AND f2.b <> 'Anna' AND f2.b NOT IN (SELECT b FROM follows WHERE a = 'Anna')`.

**27.**

```sql
WITH n(i) AS (VALUES (1), (2), (3)) SELECT a.i, group_concat(a.i * b.i, ' ' ORDER BY b.i) AS line FROM n a, n b GROUP BY a.i;
```

```text
╭───┬───────╮
│ i │ line  │
╞═══╪═══════╡
│ 1 │ 1 2 3 │
│ 2 │ 2 4 6 │
│ 3 │ 3 6 9 │
╰───┴───────╯
```

**28.**

```sql
UPDATE categories SET parent_id = 6 WHERE id = 2;
WITH RECURSIVE up(start, id) AS (SELECT id, parent_id FROM categories UNION SELECT start, c.parent_id FROM up JOIN categories c ON c.id = up.id)
SELECT start AS in_cycle FROM up WHERE start = id;
```

```text
╭──────────╮
│ in_cycle │
╞══════════╡
│        2 │
│        4 │
│        6 │
╰──────────╯
```

**29.** `INSERT INTO orders (created_on) SELECT date('2026-01-01', '+' || abs(random() % 365) || ' days') FROM n`.

**30.**

```sql
WITH RECURSIVE b(n, s) AS (SELECT 37, '' UNION ALL SELECT n / 2, (n % 2) || s FROM b WHERE n > 0) SELECT s FROM b WHERE n = 0;
```

```text
╭────────╮
│   s    │
╞════════╡
│ 100101 │
╰────────╯
```

**31.** Немає умови виходу або цикл у даних. Перервати, додати глибину чи `UNION`.

**32.** Немає індексу на `parent_id`.

**33.** Дві CTE посилаються одна на одну або вкладено хибно. Взаємної рекурсії немає.

**34.** CTE використано двічі — її матеріалізовано. `NOT MATERIALIZED` або перенести фільтр усередину.

**35.** У рядку є глибина чи шлях, тож рядки різні.

**36.** Умова перевіряє попередній день: `<`, а не `<=`.

**37.** Агрегат у рекурсивній частині. Винести назовні.

**38.** Обхід ушир. `ORDER BY` за глибиною вниз або сортування за шляхом.

**39.** Не підтримується. Дві команди в транзакції, `DELETE ... RETURNING` у застосунку.

**40.** Вбудована двічі. `MATERIALIZED`.

**41.** Суміжність — проста й достатня з рекурсією. Шлях — швидке читання гілки, дороге перенесення. Таблиця предків — швидкі запити в обидва боки, більше рядків під час запису.

**42.** Тимчасова — коли результат потрібен кільком запитам або вартий індексу.

**43.** Сторінки — за кореневими коментарями; для кожного — гілка з обмеженням глибини й кількості, решта на вимогу.

**44.** Код: черга з пріоритетом не робить повного перебору. SQL — для невеликих графів.

**45.** Лише довгі й багаторівневі. Короткий `EXISTS` читається краще на місці.

**46.** Рекурсія з множенням: `qty * parent.qty`, зовні `sum` за деталлю.

**47.** Заборона циклу під час запису (перевірка предків у транзакції) і межа глибини під час читання.

**48.** Прочитати все одним запитом і скласти дерево в коді.

**49.** Виконувати частини окремо з кількістю рядків, дивитися план, шукати матеріалізацію й розмноження, індекси для `SCAN`.

**50.** Є список справ. Беремо першу, виконуємо; якщо вона породила нові — дописуємо їх у кінець. Коли список порожній — готово.
