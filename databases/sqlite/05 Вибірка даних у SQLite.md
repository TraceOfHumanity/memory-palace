# Вибірка даних у SQLite

`SELECT` описує, які рядки й стовпці потрібні, а не як їх шукати. Ця нотатка проходить шлях запиту від `FROM` до `LIMIT`: фільтри, шаблони, сортування, сторінки, `CASE`, операції над множинами та подання, з увагою до того, де SQLite поводиться по-своєму.

Пов'язані нотатки: [[03 Типи й спорідненість|Типи й спорідненість]], [[06 З'єднання і підзапити у SQLite|З'єднання і підзапити]], [[07 Групування й агрегати у SQLite|Групування й агрегати]], [[13 Індекси|Індекси]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти SELECT

### Конвеєр

Рядки їдуть стрічкою: взяти з таблиці → відсіяти → згрупувати → вибрати стовпці → упорядкувати → відрізати. Кожна станція бачить лише те, що дала попередня.

### Опис, а не наказ

Ви кажете «дай дорогі товари за спаданням ціни». Чи читати всю таблицю, чи йти індексом, вирішує планувальник.

### Функція над таблицею

Кожен `SELECT` отримує таблиці й повертає таблицю, тому запити вкладаються один в один.

### Подвійний цикл

Під капотом SQLite справді виконує цикли: «для кожного рядка перевір умову». Рядки віддаються по одному, щойно готові: перший може прийти до того, як знайдено останній.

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
SELECT name, price, price * 40 AS uah
FROM products
WHERE category <> 'kitchen'
ORDER BY price DESC
LIMIT 3;
```

```text
╭───────┬───────┬──────╮
│ name  │ price │ uah  │
╞═══════╪═══════╪══════╡
│ Desk  │   200 │ 8000 │
│ Chair │    90 │ 3600 │
│ Lamp  │    40 │ 1600 │
╰───────┴───────┴──────╯
```

1. **Конвеєр**: 5 рядків → 4 після фільтра → сортування → 3.
2. **Опис**: про порядок читання не сказано нічого.
3. **Функція**: результат — теж таблиця з трьома стовпцями.
4. **Цикл**: через сортування перший рядок з'явиться лише після читання всіх.

## 2. Логічний порядок

| Крок | Частина | Що робить |
|---|---|---|
| 1 | `FROM`, `JOIN` | складає джерело |
| 2 | `WHERE` | відсіює рядки |
| 3 | `GROUP BY` | групує |
| 4 | `HAVING` | відсіює групи |
| 5 | `SELECT` | обчислює стовпці |
| 6 | `DISTINCT` | прибирає повтори |
| 7 | `ORDER BY` | упорядковує |
| 8 | `LIMIT`, `OFFSET` | обрізає |

За стандартом псевдонім зі `SELECT` видно лише в `ORDER BY`. SQLite поблажливіша — дозволяє його і в `WHERE`, `GROUP BY`, `HAVING`:

```sql
SELECT name, price * 40 AS uah FROM products WHERE uah > 3000;
```

```text
╭───────┬──────╮
│ name  │ uah  │
╞═══════╪══════╡
│ Desk  │ 8000 │
│ Chair │ 3600 │
╰───────┴──────╯
```

Зручно, але не переноситься на інші бази. Якщо ім'я збігається зі стовпцем таблиці, у `WHERE` перемагає **стовпець**.

`SELECT *` добрий у консолі. У коді перелічуйте стовпці: додане поле не поламає застосунок, а індекс зможе відповісти без читання таблиці.

## 3. Фільтри

```sql
SELECT name FROM products WHERE price BETWEEN 10 AND 100 AND category IN ('light', 'kitchen');
SELECT name, city FROM customers WHERE city IS NULL OR city = 'Lviv';
SELECT name FROM customers WHERE city <> 'Kyiv';
SELECT name FROM customers WHERE city IS NOT 'Kyiv';
```

```text
╭──────╮
│ name │
╞══════╡
│ Lamp │
│ Mug  │
╰──────╯
╭───────┬──────╮
│ name  │ city │
╞═══════╪══════╡
│ Bob   │ Lviv │
│ Carol │ NULL │
╰───────┴──────╯
╭──────╮
│ name │
╞══════╡
│ Bob  │
│ Eve  │
╰──────╯
╭───────╮
│ name  │
╞═══════╡
│ Bob   │
│ Carol │
│ Eve   │
╰───────╯
```

`city <> 'Kyiv'` загубило Carol: її місто невідоме. `IS NOT` порівнює і з `NULL`.

`AND` міцніший за `OR`: змішуєте — ставте дужки.

### Кортежі

```sql
SELECT order_id, product_id FROM order_items WHERE (order_id, product_id) > (104, 1) ORDER BY order_id, product_id LIMIT 3;
SELECT id, name FROM products WHERE (category, price) IN (VALUES ('light', 5), ('kitchen', 12));
```

```text
╭──────────┬────────────╮
│ order_id │ product_id │
╞══════════╪════════════╡
│      105 │          2 │
│      105 │          5 │
│      106 │          3 │
╰──────────┴────────────╯
╭────┬──────╮
│ id │ name │
╞════╪══════╡
│  2 │ Bulb │
│  5 │ Mug  │
╰────┴──────╯
```

## 4. Шаблони

| Засіб | Регістр | Знаки | Індекс |
|---|---|---|---|
| `LIKE` | не розрізняє A–Z | `%`, `_` | лише з `NOCASE`-індексом |
| `GLOB` | розрізняє | `*`, `?`, `[a-z]` | так, для сталого початку |
| `REGEXP` | залежить | вирази | ні; функція є в консолі, у бібліотеці її додають |

```sql
SELECT name FROM products WHERE name LIKE 'l%';
SELECT name FROM products WHERE name GLOB '[A-D]*';
SELECT '50%' LIKE '%\%' ESCAPE '\' AS literal_percent, 'Київ' LIKE 'київ' AS cyrillic;
SELECT name FROM products WHERE name REGEXP '^.u';
```

```text
╭──────╮
│ name │
╞══════╡
│ Lamp │
╰──────╯
╭───────╮
│ name  │
╞═══════╡
│ Bulb  │
│ Desk  │
│ Chair │
╰───────╯
╭─────────────────┬──────────╮
│ literal_percent │ cyrillic │
╞═════════════════╪══════════╡
│               1 │        0 │
╰─────────────────┴──────────╯
╭──────╮
│ name │
╞══════╡
│ Bulb │
│ Mug  │
╰──────╯
```

`LIKE '%word%'` завжди читає все. Пошук слів у текстах — FTS5 ([[19 Пошук — FTS5, вектори, R-Tree|нотатка 19]]).

## 5. Сортування

Без `ORDER BY` порядок **не гарантовано**, навіть якщо сьогодні він збігається з номерами: новий індекс або `ANALYZE` його змінить.

```sql
SELECT name, city FROM customers ORDER BY city, name;
SELECT name, city FROM customers ORDER BY city DESC NULLS LAST, name;
SELECT name, status FROM orders JOIN customers ON customers.id = customer_id ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'paid' THEN 1 ELSE 2 END, orders.id;
```

```text
╭───────┬───────╮
│ name  │ city  │
╞═══════╪═══════╡
│ Carol │ NULL  │
│ Anna  │ Kyiv  │
│ Dan   │ Kyiv  │
│ Bob   │ Lviv  │
│ Eve   │ Odesa │
╰───────┴───────╯
╭───────┬───────╮
│ name  │ city  │
╞═══════╪═══════╡
│ Eve   │ Odesa │
│ Bob   │ Lviv  │
│ Anna  │ Kyiv  │
│ Dan   │ Kyiv  │
│ Carol │ NULL  │
╰───────┴───────╯
╭───────┬───────────╮
│ name  │  status   │
╞═══════╪═══════════╡
│ Anna  │ new       │
│ Anna  │ paid      │
│ Bob   │ paid      │
│ Bob   │ paid      │
│ Carol │ paid      │
│ Dan   │ cancelled │
╰───────┴───────────╯
```

- `NULL` вважається найменшим: за зростанням іде першим.
- Перевірка на прихований порядок: `PRAGMA reverse_unordered_selects = ON` перевертає вибірки без `ORDER BY` — тести, що на нього сподівалися, впадуть.

```sql
PRAGMA reverse_unordered_selects = ON;
SELECT name FROM products;
```

```text
╭───────╮
│ name  │
╞═══════╡
│ Mug   │
│ Chair │
│ Desk  │
│ Bulb  │
│ Lamp  │
╰───────╯
```

## 6. LIMIT і сторінки

```sql
SELECT id, name FROM products ORDER BY id LIMIT 2 OFFSET 2;
SELECT id, name FROM products WHERE id > 2 ORDER BY id LIMIT 2;
```

```text
╭────┬───────╮
│ id │ name  │
╞════╪═══════╡
│  3 │ Desk  │
│  4 │ Chair │
╰────┴───────╯
╭────┬───────╮
│ id │ name  │
╞════╪═══════╡
│  3 │ Desk  │
│  4 │ Chair │
╰────┴───────╯
```

`OFFSET 100000` прочитає й викине 100 000 рядків. Сторінка **за ключем** починає одразу з потрібного місця, а нові рядки не зсувають наступних сторінок. Для сортування не за унікальним полем додають `id`:

```sql
CREATE INDEX products_price ON products (price DESC, id DESC);
SELECT id, name, price FROM products WHERE (price, id) < (90, 4) ORDER BY price DESC, id DESC LIMIT 2;
EXPLAIN QUERY PLAN SELECT id, name, price FROM products WHERE (price, id) < (90, 4) ORDER BY price DESC, id DESC LIMIT 2;
```

```text
╭────┬──────┬───────╮
│ id │ name │ price │
╞════╪══════╪═══════╡
│  1 │ Lamp │    40 │
│  5 │ Mug  │    12 │
╰────┴──────┴───────╯
QUERY PLAN
`--SEARCH products USING INDEX products_price (price<?)
```

### Випадкові рядки

`ORDER BY random() LIMIT 1` обчислює й сортує всю таблицю. Для великої: `WHERE id >= abs(random() % (SELECT max(id) FROM t)) + 1 ORDER BY id LIMIT 1` — швидко, але рядки після дірок у номерах випадають частіше.

## 7. CASE та умовні вирази

```sql
SELECT name, price,
  CASE WHEN price < 20 THEN 'cheap' WHEN price < 100 THEN 'normal' ELSE 'expensive' END AS level,
  iif(price > 50, 'free delivery', NULL) AS bonus
FROM products ORDER BY price;
```

```text
╭───────┬───────┬───────────┬───────────────╮
│ name  │ price │   level   │     bonus     │
╞═══════╪═══════╪═══════════╪═══════════════╡
│ Bulb  │     5 │ cheap     │ NULL          │
│ Mug   │    12 │ cheap     │ NULL          │
│ Lamp  │    40 │ normal    │ NULL          │
│ Chair │    90 │ normal    │ free delivery │
│ Desk  │   200 │ expensive │ free delivery │
╰───────┴───────┴───────────┴───────────────╯
```

Перевіряється зверху донизу до першого збігу. Без `ELSE` — `NULL`. `CASE city WHEN NULL` не спрацює ніколи: там порівняння через `=`.

## 8. DISTINCT і множини

```sql
SELECT DISTINCT city FROM customers ORDER BY city;
SELECT city FROM customers WHERE city IS NOT NULL UNION SELECT 'Dnipro' ORDER BY city;
SELECT id FROM customers EXCEPT SELECT customer_id FROM orders;
SELECT id FROM customers INTERSECT SELECT customer_id FROM orders WHERE status = 'paid';
```

```text
╭───────╮
│ city  │
╞═══════╡
│ NULL  │
│ Kyiv  │
│ Lviv  │
│ Odesa │
╰───────╯
╭────────╮
│  city  │
╞════════╡
│ Dnipro │
│ Kyiv   │
│ Lviv   │
│ Odesa  │
╰────────╯
╭────╮
│ id │
╞════╡
│  5 │
╰────╯
╭────╮
│ id │
╞════╡
│  1 │
│  2 │
│  3 │
╰────╯
```

| Операція | Результат |
|---|---|
| `UNION` | без повторів |
| `UNION ALL` | усе підряд, без зайвої роботи |
| `INTERSECT` | спільне |
| `EXCEPT` | є в першому, немає в другому |

- `NULL` тут рівні між собою.
- `ORDER BY` і `LIMIT` — лише один раз, наприкінці. Щоб обмежити частину, загорніть її: `SELECT * FROM (SELECT ... LIMIT 3)`.
- Операції виконуються зліва направо, без пріоритету `INTERSECT`, на відміну від PostgreSQL.
- `INTERSECT ALL` та `EXCEPT ALL` немає. `DISTINCT ON` теж: заміна — `row_number()` або `max()` з «голим» стовпцем ([[07 Групування й агрегати у SQLite|нотатка 7]]).

## 9. Подання

```sql
CREATE VIEW paid_orders (order_id, customer, total) AS
SELECT o.id, c.name, sum(i.qty * i.price) FROM orders o JOIN customers c ON c.id = o.customer_id JOIN order_items i ON i.order_id = o.id WHERE o.status = 'paid' GROUP BY o.id;
SELECT * FROM paid_orders WHERE total > 150 ORDER BY total DESC;
```

```text
╭──────────┬──────────┬───────╮
│ order_id │ customer │ total │
╞══════════╪══════════╪═══════╡
│      106 │ Carol    │   540 │
│      102 │ Bob      │   180 │
╰──────────┴──────────┴───────╯
```

Подання — збережений текст запиту: даних не тримає й нічого не прискорює. Оновлюваним стає лише через тригер `INSTEAD OF`. Матеріалізованих подань немає: їх замінює таблиця, яку перераховують або ведуть тригерами. `CREATE TEMP VIEW` — подання для одного з'єднання.

## 10. Таблиці без таблиць

```sql
SELECT column1 AS id, column2 AS name FROM (VALUES (1, 'one'), (2, 'two'));
SELECT value FROM generate_series(1, 10, 3);
SELECT key, value FROM json_each('["a","b"]');
```

```text
╭────┬──────╮
│ id │ name │
╞════╪══════╡
│  1 │ one  │
│  2 │ two  │
╰────┴──────╯
╭───────╮
│ value │
╞═══════╡
│     1 │
│     4 │
│     7 │
│    10 │
╰───────╯
╭─────┬───────╮
│ key │ value │
╞═════╪═══════╡
│   0 │ a     │
│   1 │ b     │
╰─────┴───────╯
```

`generate_series` є в консолі, але не в кожній бібліотеці; всюди працює рекурсивний `WITH` ([[09 CTE і рекурсія|нотатка 9]]). `json_each` зручний, щоб передати **список** одним параметром: `WHERE id IN (SELECT value FROM json_each(?))`.

## 11. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Рядки йдуть за `id`» | Без `ORDER BY` порядок випадковий |
| «`<>` поверне все інше» | Крім рядків із `NULL` |
| «`LIKE` розрізняє регістр» | Для A–Z ні, для кирилиці так |
| «`= NULL` знайде порожні» | Лише `IS NULL` |
| «`OFFSET` дешевий» | Читає все пропущене |
| «`UNION` просто склеює» | Ще й прибирає повтори |
| «Подання прискорює» | Це лише текст запиту |
| «`LIMIT 1` дасть найновіший» | Тільки разом із `ORDER BY` |

## 12. Шпаргалка

| Потреба | Запис |
|---|---|
| Відсутнє | `x IS NULL` |
| Не рівне, враховуючи `NULL` | `x IS NOT 'a'` |
| Починається на | `name GLOB 'ab*'` |
| `NULL` наприкінці | `ORDER BY x NULLS LAST` |
| Сторінка за ключем | `WHERE (a, id) < (?, ?) ORDER BY a DESC, id DESC LIMIT 20` |
| Свій порядок | `ORDER BY CASE ... END` |
| Список одним параметром | `IN (SELECT value FROM json_each(?))` |
| Різниця | `... EXCEPT ...` |
| Чи існує | `SELECT EXISTS (SELECT 1 FROM ...)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що виконується раніше: `WHERE` чи `SELECT`?

**2.** Чи гарантовано порядок без `ORDER BY`?

**3.** Чим `UNION ALL` відрізняється від `UNION`?

**4.** Чим `GLOB` відрізняється від `LIKE`?

**5.** Де стоять `NULL` під час сортування за зростанням?

**6.** Чому `OFFSET` повільний?

**7.** Що таке подання?

**8.** Чому в коді уникають `SELECT *`?

**9.** Що дасть `CASE` без `ELSE`, якщо збігу немає?

**10.** Що робить `EXCEPT`?

### Рівень 2. Передбачте

**11.**

```sql
SELECT count(*) AS n FROM customers WHERE city = 'Kyiv' OR city <> 'Kyiv';
```

**12.**

```sql
SELECT name FROM products WHERE category = 'light' OR category = 'furniture' AND price < 100 ORDER BY id;
```

**13.**

```sql
SELECT 'a_b' LIKE 'a_b' AS x, 'axb' LIKE 'a_b' AS y, 'axb' LIKE 'a\_b' ESCAPE '\' AS z, 'ABC' GLOB 'a*' AS g;
```

**14.**

```sql
SELECT price * 2 AS price FROM products WHERE price > 100;
```

**15.**

```sql
SELECT 1 UNION ALL SELECT 1 UNION SELECT 2;
```

**16.**

```sql
SELECT 1 UNION SELECT 1 UNION ALL SELECT 1;
```

**17.**

```sql
SELECT name, CASE city WHEN NULL THEN 'unknown' WHEN 'Kyiv' THEN 'capital' ELSE 'other' END AS kind FROM customers;
```

**18.**

```sql
SELECT name FROM products ORDER BY category, price DESC LIMIT 2;
```

**19.**

```sql
SELECT NULL AS v UNION SELECT NULL UNION SELECT 0;
```

**20.**

```sql
SELECT name FROM products WHERE id IN (SELECT value FROM json_each('[5, 1, 99]')) ORDER BY name;
```

### Рівень 3. Напишіть

**21.** Клієнти не з Києва, включно з невідомим містом.

**22.** Три найдорожчі товари.

**23.** Друга сторінка замовлень за датою (спочатку нові) по 2 на сторінку, за ключем.

**24.** Замовлення за червень 2026 року.

**25.** Товари, яких ніхто не купував.

**26.** Категорії без повторів із ціною найдешевшого товару.

**27.** Товари, назва яких починається з голосної.

**28.** Клієнти: спочатку без міста, далі за містом.

**29.** Чи є хоч одне скасоване замовлення (0 або 1).

**30.** Пошук товару за частиною назви від користувача, де `%` — звичайний знак.

### Рівень 4. Діагноз

**31.** На сторінці 2 повторюється товар зі сторінки 1.

**32.** Після додавання індексу список в інтерфейсі «перемішався».

**33.** `WHERE city != 'Kyiv'` не показує частину клієнтів.

**34.** Пошук `100%` знаходить усе.

**35.** Сторінка 5 000 відкривається 2 секунди, перша — миттєво.

**36.** `ORDER BY 'price'` нічого не впорядковує.

**37.** Запит з `UNION` на великих таблицях повільний, хоча повторів бути не може.

**38.** `WHERE created_on LIKE '2026-06%'` не користується індексом.

**39.** `LIKE 'івано%'` не знаходить «Іванова».

**40.** Запит із псевдонімом у `WHERE` не працює після переходу на PostgreSQL.

### Рівень 5. Рішення

**41.** Нескінченна стрічка чи нумеровані сторінки?

**42.** Подання чи функція в коді застосунку для складного звіту?

**43.** Як показати «усього 12 345 результатів» поруч зі сторінкою?

**44.** Де сортувати українські назви?

**45.** Фільтр із 12 необов'язкових полів. Як будувати запит?

**46.** Передати 5 000 ідентифікаторів у запит.

**47.** Випадковий товар дня.

**48.** Матеріалізоване подання для панелі показників. Чим замінити?

**49.** Тест порівнює список рядків без `ORDER BY`. Що зробити?

**50.** Поясніть новачкові, чому `= NULL` не працює.

### Відповіді

**1.** `WHERE`.

**2.** Ні.

**3.** Не прибирає повторів і тому дешевший.

**4.** Розрізняє регістр, має знаки `*`, `?`, `[...]`, може користуватися звичайним індексом.

**5.** Першими.

**6.** Пропущені рядки все одно читаються.

**7.** Збережений запит з іменем.

**8.** Зайві дані, залежність від порядку стовпців, неможливість покривного індексу.

**9.** `NULL`.

**10.** Рядки першого запиту, яких немає в другому.

**11.** Carol з `NULL` не потрапила до жодної умови.

```text
╭───╮
│ n │
╞═══╡
│ 4 │
╰───╯
```

**12.** `AND` виконується раніше: усі світильники та дешеві меблі.

```text
╭───────╮
│ name  │
╞═══════╡
│ Lamp  │
│ Bulb  │
│ Chair │
╰───────╯
```

**13.**

```text
╭───┬───┬───┬───╮
│ x │ y │ z │ g │
╞═══╪═══╪═══╪═══╡
│ 1 │ 1 │ 0 │ 0 │
╰───┴───┴───┴───╯
```

**14.** У `WHERE` перемогла справжня ціна.

```text
╭───────╮
│ price │
╞═══════╡
│   400 │
╰───────╯
```

**15.** Останній `UNION` прибирає повтори з усього зібраного.

```text
╭───╮
│ 1 │
╞═══╡
│ 1 │
│ 2 │
╰───╯
```

**16.** Після `UNION ALL` повторів уже не прибирають.

```text
╭───╮
│ 1 │
╞═══╡
│ 1 │
│ 1 │
╰───╯
```

**17.** `NULL = NULL` невідоме, Carol отримала `other`.

```text
╭───────┬─────────╮
│ name  │  kind   │
╞═══════╪═════════╡
│ Anna  │ capital │
│ Bob   │ other   │
│ Carol │ other   │
│ Dan   │ capital │
│ Eve   │ other   │
╰───────┴─────────╯
```

**18.**

```text
╭───────╮
│ name  │
╞═══════╡
│ Desk  │
│ Chair │
╰───────╯
```

**19.** Два `NULL` для `UNION` однакові.

```text
╭──────╮
│  v   │
╞══════╡
│ NULL │
│    0 │
╰──────╯
```

**20.** Рядок без пари просто не знайшовся.

```text
╭──────╮
│ name │
╞══════╡
│ Lamp │
│ Mug  │
╰──────╯
```

**21.** `WHERE city IS NOT 'Kyiv'`.

**22.** `SELECT name, price FROM products ORDER BY price DESC, id LIMIT 3`.

**23.**

```sql
SELECT id, created_on FROM orders WHERE (created_on, id) < ('2026-06-15', 105) ORDER BY created_on DESC, id DESC LIMIT 2;
```

```text
╭─────┬────────────╮
│ id  │ created_on │
╞═════╪════════════╡
│ 104 │ 2026-06-11 │
│ 103 │ 2026-06-01 │
╰─────┴────────────╯
```

**24.** `WHERE created_on >= '2026-06-01' AND created_on < '2026-07-01'`.

**25.** `SELECT id FROM products EXCEPT SELECT product_id FROM order_items` або `NOT EXISTS`.

**26.** `SELECT category, min(price) FROM products GROUP BY category`.

**27.** `WHERE name GLOB '[AEIOUaeiou]*'`.

**28.** `ORDER BY city NULLS FIRST, name` (це й типова поведінка).

**29.** `SELECT EXISTS (SELECT 1 FROM orders WHERE status = 'cancelled')`.

**30.** `WHERE name LIKE '%' || replace(replace(replace(?1, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'`; простіше — `instr(lower(name), lower(?1)) > 0`.

**31.** Сортування за неунікальним полем або нові рядки зсунули `OFFSET`. Додати `id`, перейти на ключ.

**32.** Не було `ORDER BY`; планувальник читає через новий індекс.

**33.** `NULL` не проходить нерівність. `IS NOT`.

**34.** `%` — знак шаблону. Екранувати або `instr`.

**35.** `OFFSET` читає все попереднє. Сторінки за ключем.

**36.** Одинарні лапки — рядок, однаковий для всіх. Прибрати лапки.

**37.** `UNION` порівнює всі рядки. `UNION ALL`.

**38.** `LIKE` без урахування регістру не пасує до звичайного індексу. Діапазон дат або `GLOB '2026-06*'`.

**39.** Регістр кирилиці: «І» і «і» різні. Нормалізований стовпець.

**40.** Це поблажка SQLite. Повторити вираз або підзапит.

**41.** Стрічка — ключ, стала швидкість. Номери — зручні для перегляду каталогу, `OFFSET` прийнятний на кількох тисячах рядків.

**42.** Подання — коли звіт потрібен кільком місцям і в консолі; функція — коли він залежить від багатьох параметрів.

**43.** Окремий `count(*)` з тим самим фільтром; для великих таблиць — межа «понад 1 000» (`SELECT count(*) FROM (SELECT 1 ... LIMIT 1001)`).

**44.** Малий список — у застосунку з `Intl.Collator`; зі сторінками — стовпець із ключем сортування.

**45.** Додавати в текст лише задані умови з параметрами. Варіант `(?1 IS NULL OR city = ?1)` простий, але заважає індексам.

**46.** Масив як JSON і `json_each(?)`, або тимчасова таблиця. Не склеювати текст.

**47.** Вибрати один раз на день (`ORDER BY random() LIMIT 1`) і зберегти номер у таблиці.

**48.** Звичайна таблиця: перерахунок за розкладом або тригери, що ведуть лічильники.

**49.** Додати `ORDER BY` у запит або порівнювати як множини; у тестах увімкнути `reverse_unordered_selects`.

**50.** `NULL` означає «невідомо». «Чи рівне невідоме невідомому?» — теж невідомо, а `WHERE` бере лише істинне.
