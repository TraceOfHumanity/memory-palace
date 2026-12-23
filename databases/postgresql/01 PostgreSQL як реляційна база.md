# PostgreSQL як реляційна база

PostgreSQL — об'єктно-реляційна система керування базами даних з відкритим кодом. Дані лежать у таблицях із суворими типами, зв'язки й правила перевіряє сам сервер, а запити описують бажаний результат мовою SQL, не вказуючи, як його шукати. Ця нотатка пояснює реляційну модель, будову сервера, шлях запиту й запису, версії та межі, — основу, на яку спираються всі наступні.

Пов'язані нотатки: [[02 Сервер, psql і підключення|Сервер, psql і підключення]], [[04 Таблиці й обмеження|Таблиці й обмеження]], [[14 Транзакції, MVCC і блокування|Транзакції, MVCC і блокування]], [[01 MongoDB як документна база|MongoDB як документна база]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти PostgreSQL

### Набір тверджень — «кожен рядок є фактом»

Рядок `(7, 'Anna', 'Kyiv')` у таблиці `customers` — твердження «клієнтка 7 на ім'я Anna живе в Києві». Таблиця — множина істинних тверджень однієї форми, а запит виводить із них нові.

### Замовлення в ресторані — «що, а не як»

SQL каже: «дай суму замовлень за містами». Який індекс узяти й у якому порядку з'єднати таблиці, вирішує планувальник, як кухар вирішує, на якій плиті смажити.

### Суворий бухгалтер — «неправильне не запишеш»

Типи, ключі й обмеження діють для кожного застосунку, скрипта й людини. Помилковий запис відхиляється на вході, а не знаходиться через пів року.

### Конструктор — «базу можна розширити»

Типи, оператори, функції, види індексів — об'єкти, які можна додавати. Тому пошук за вектором чи геоданими з'являється одним `CREATE EXTENSION`, а не новою базою.

### Ключовий приклад чотирма способами

Питання: скільки витратив кожен клієнт?

```sql
CREATE TABLE customers (
  id   int PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE orders (
  id          int PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers,
  total       numeric(10, 2) NOT NULL CHECK (total > 0)
);
INSERT INTO customers VALUES (1, 'Anna'), (2, 'Bob'), (3, 'Carol');
INSERT INTO orders VALUES (10, 1, 40), (11, 1, 60), (12, 2, 25);

SELECT c.name, coalesce(sum(o.total), 0) AS spent
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id
ORDER BY spent DESC;
```

```text
 name  | spent
-------+--------
 Anna  | 100.00
 Bob   |  25.00
 Carol |      0
(3 rows)
```

1. **Твердження**: з фактів «є клієнт» і «є замовлення» виведено новий — «клієнт витратив стільки».
2. **Ресторан**: у запиті немає жодного слова про цикли чи індекси.
3. **Бухгалтер**: замовлення неіснуючого клієнта сюди потрапити не могло.
4. **Конструктор**: `sum` і `coalesce` — звичайні функції каталогу; поруч можна покласти свою.

Правило бухгалтера в дії:

```sql
INSERT INTO orders VALUES (13, 99, 10);
INSERT INTO orders VALUES (13, 1, -5);
INSERT INTO orders VALUES (13, 1, 'ten');
```

```text
ERROR:  insert or update on table "orders" violates foreign key constraint "orders_customer_id_fkey"
DETAIL:  Key (customer_id)=(99) is not present in table "customers".
ERROR:  new row for relation "orders" violates check constraint "orders_total_check"
DETAIL:  Failing row contains (13, 1, -5.00).
ERROR:  invalid input syntax for type numeric: "ten"
LINE 1: INSERT INTO orders VALUES (13, 1, 'ten');
                                          ^
```

## 2. Реляційна модель

| Термін моделі | У PostgreSQL | Зміст |
|---|---|---|
| відношення | таблиця | множина рядків однієї форми |
| кортеж | рядок | один факт |
| атрибут | стовпець | властивість із типом |
| домен | тип даних | допустимі значення |
| ключ | `PRIMARY KEY`, `UNIQUE` | що вирізняє рядок |
| посилання | `FOREIGN KEY` | зв'язок між фактами |

Два наслідки, про які часто забувають:

- **Рядки не мають порядку.** Без `ORDER BY` сервер повертає їх так, як зручно зараз.
- **Зв'язок — це збіг значень**, а не вказівник. Таблиці з'єднують за будь-якою умовою, навіть якщо ніхто цього не передбачив у схемі.

Результат будь-якого запиту — теж таблиця. Тому запити вкладаються один в один:

```sql
SELECT count(*) AS big_spenders
FROM (
  SELECT customer_id FROM orders GROUP BY customer_id HAVING sum(total) > 50
) AS t;
```

```text
 big_spenders
--------------
            1
(1 row)
```

## 3. Ієрархія об'єктів

```text
кластер (один сервер, один каталог даних, один порт)
├── ролі і табличні простори — спільні для всіх баз
└── бази даних — ізольовані одна від одної
    └── схеми — простори імен (public за замовчуванням)
        └── таблиці, індекси, подання, функції, типи, послідовності
```

Слово «кластер» тут означає один сервер з усіма його базами, а не групу машин. З'єднання завжди належить одній базі; запит між базами потребує `postgres_fdw`. Тому частини одного застосунку розділяють **схемами**, а не базами.

```sql
CREATE SCHEMA billing;
CREATE TABLE billing.invoices (id int);
CREATE TABLE invoices (id int);
SHOW search_path;
SELECT schemaname, tablename FROM pg_tables WHERE tablename = 'invoices' ORDER BY 1;
SET search_path = billing, public;
SELECT 'invoices'::regclass, 'public.invoices'::regclass;
```

```text
   search_path
-----------------
 "$user", public
(1 row)

 schemaname | tablename
------------+-----------
 billing    | invoices
 public     | invoices
(2 rows)

 regclass |    regclass
----------+-----------------
 invoices | public.invoices
(1 row)
```

Ім'я без схеми шукається за `search_path` зліва направо.

Опис усіх об'єктів — теж таблиці: системний каталог `pg_catalog` і стандартні подання `information_schema`.

```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'orders' ORDER BY ordinal_position;
```

```text
 column_name | data_type | is_nullable
-------------+-----------+-------------
 id          | integer   | NO
 customer_id | integer   | NO
 total       | numeric   | NO
(3 rows)
```

## 4. Будова сервера

PostgreSQL — набір процесів зі спільною пам'яттю.

| Процес | Робота |
|---|---|
| `postmaster` | приймає з'єднання, запускає решту |
| backend | обслуговує одне з'єднання |
| checkpointer | скидає змінені сторінки на диск у контрольних точках |
| background writer | потроху пише змінені сторінки наперед |
| walwriter | записує журнал WAL |
| autovacuum | прибирає старі версії рядків, оновлює статистику |
| io worker | асинхронне читання |

```sql
SELECT backend_type, count(*) FROM pg_stat_activity
WHERE backend_type IN ('checkpointer', 'background writer', 'walwriter', 'autovacuum launcher')
GROUP BY 1 ORDER BY 1;
```

```text
    backend_type     | count
---------------------+-------
 autovacuum launcher |     1
 background writer   |     1
 checkpointer        |     1
 walwriter           |     1
(4 rows)
```

**Процес на з'єднання** — головна особливість. Збій одного запиту не псує пам'ять іншого, зате кожне з'єднання коштує кілька мегабайтів і час на створення. Тисячі клієнтів обслуговують через пул: [[23 PostgreSQL з Node.js|PostgreSQL з Node.js]].

Пам'ять:

- `shared_buffers` — спільний кеш сторінок по 8 КБ;
- `work_mem` — на кожне сортування чи хеш-таблицю кожного запиту;
- кеш операційної системи — решта пам'яті, теж працює на базу.

## 5. Шлях запиту

```text
текст SQL → розбір → перевірка імен і типів → переписування (подання, правила) → планувальник → виконавець → рядки
```

Планувальник оцінює вартість різних способів за статистикою і бере найдешевший. План видно через `EXPLAIN`:

```sql
EXPLAIN (COSTS OFF)
SELECT c.name, o.total FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.id = 10;
```

```text
                      QUERY PLAN
------------------------------------------------------
 Nested Loop
   ->  Index Scan using orders_pkey on orders o
         Index Cond: (id = 10)
   ->  Index Scan using customers_pkey on customers c
         Index Cond: (id = o.customer_id)
(5 rows)
```

Докладно — [[13 EXPLAIN і продуктивність|EXPLAIN і продуктивність]].

## 6. Шлях запису

1. Зміна робиться в сторінці спільного кешу; старий рядок не стирається — поруч з'являється нова **версія**.
2. Опис зміни йде в журнал **WAL** (write-ahead log).
3. `COMMIT` чекає, поки WAL потрапить на диск. Відтепер зміну не втратити.
4. Самі файли таблиць оновить контрольна точка пізніше.

Після збою сервер відтворює WAL від останньої контрольної точки. Той самий журнал живить реплікацію та відновлення на момент часу: одна ідея — три можливості.

Версії рядків дають **MVCC**: читач бачить знімок і не чекає на записувача.

```text
A=> BEGIN;
A   BEGIN
A=> UPDATE orders SET total = 99 WHERE id = 10;
A   UPDATE 1
B=> SELECT total FROM orders WHERE id = 10;
B    total
B   -------
B    40.00
B   (1 row)
A=> COMMIT;
A   COMMIT
B=> SELECT total FROM orders WHERE id = 10;
B    total
B   -------
B    99.00
B   (1 row)
```

`B` не чекав: доки `A` не підтвердив зміну, він бачив попередню версію. Ціна — старі версії треба прибирати: [[15 VACUUM і зберігання|VACUUM і зберігання]].

## 7. Транзакції охоплюють і схему

```sql
BEGIN;
ALTER TABLE orders ADD COLUMN note text;
DROP TABLE customers CASCADE;
ROLLBACK;
SELECT count(*) FROM customers;
```

```text
NOTICE:  drop cascades to constraint orders_customer_id_fkey on table orders
 count
-------
     3
(1 row)
```

Зміну структури можна скасувати нарівні зі зміною даних, тому міграція або застосовується вся, або не лишає слідів. Так уміють не всі бази.

## 8. Походження, версії, ліцензія

Проєкт POSTGRES почав Майкл Стоунбрейкер у Берклі 1986 року з ідеєю розширюваних типів. SQL з'явився в Postgres95, нинішня назва — 1996 року. Базу розвиває спільнота, ліцензія дозвільна, близька до BSD: можна використовувати, змінювати й продавати без оплати.

- Нова **основна** версія виходить щороку восени: 17, 18, 19. Формат файлів між ними різний, потрібне оновлення.
- **Дрібні** (19.1, 19.2) — лише виправлення; досить замінити програму й перезапустити.
- Основну версію підтримують п'ять років.

Новинки останніх версій, що трапляються в серії:

| Версія | Що додала |
|---|---|
| 17 | `JSON_TABLE`, `MERGE ... RETURNING`, інкрементні копії |
| 18 | `uuidv7()`, `OLD` і `NEW` у `RETURNING`, віртуальні обчислювані стовпці, `WITHOUT OVERLAPS`, skip scan, асинхронне читання |
| 19 | `REPACK CONCURRENTLY`, `ON CONFLICT DO SELECT`, `IGNORE NULLS` у віконних функціях, `COPY` у JSON, JIT вимкнено за замовчуванням |

## 9. Коли обирати PostgreSQL

**Добре підходить**: застосунки зі зв'язаними сутностями, гроші й облік, складні звіти, поєднання таблиць із JSON, геодані, вектори поруч зі звичайними даними.

**Зважити інше**:

| Потреба | Альтернатива |
|---|---|
| база всередині мобільного чи настільного застосунку | [[SQLite — зміст]] |
| кеш і лічильники з мікросекундною відповіддю | Redis |
| звіти за мільярдами рядків | стовпцева база: ClickHouse, DuckDB |
| запис, що не вміщується на одну машину | шардинг: Citus, або база, розподілена від початку |
| документи без спільної форми | [[MongoDB — зміст\|MongoDB]] чи `jsonb` |

Типовий вибір для нового серверного застосунку: почати з PostgreSQL і відступати від нього, коли є виміряна причина.

## 10. Межі

| Що | Скільки |
|---|---|
| таблиця | 32 ТБ (з розділами більше) |
| стовпців у таблиці | 1600, менше для широких типів |
| одне значення | 1 ГБ |
| довжина імені | 63 байти |
| параметрів у запиті | 65 535 |

```sql
CREATE TABLE a_very_long_table_name_that_goes_far_beyond_the_sixty_three_byte_limit (id int);
SELECT relname, length(relname) FROM pg_class WHERE relname LIKE 'a_very%';
```

```text
NOTICE:  identifier "a_very_long_table_name_that_goes_far_beyond_the_sixty_three_byte_limit" will be truncated to "a_very_long_table_name_that_goes_far_beyond_the_sixty_three_byt"
                             relname                             | length
-----------------------------------------------------------------+--------
 a_very_long_table_name_that_goes_far_beyond_the_sixty_three_byt |     63
(1 row)
```

Довге ім'я обрізається з повідомленням, а не з помилкою.

## 11. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Рядки йдуть у порядку вставки» | Порядку немає без `ORDER BY` |
| «Кластер — кілька серверів» | Один сервер з усіма базами |
| «Перевірок у застосунку досить» | Паралельні запити й скрипти їх обходять |
| «Більше з'єднань — швидше» | Кожне є процесом; понад кілька на ядро лише заважають |
| «MVCC означає без блокувань» | Читач не чекає на запис, але два записи одного рядка чекають один на одного |
| «PostgreSQL не для JSON» | `jsonb` має індекси й багатий набір операторів |
| «Реляційна база не масштабується» | Одна машина обслуговує тисячі транзакцій за секунду; далі репліки й розділи |

## 12. Шпаргалка

| Поняття | Коротко |
|---|---|
| кластер → база → схема → таблиця | ієрархія |
| `search_path` | де шукати імена без схеми |
| backend | процес одного з'єднання |
| `shared_buffers` | кеш сторінок |
| WAL | журнал; `COMMIT` чекає на нього |
| MVCC | версії рядків, читання зі знімка |
| `pg_catalog` | опис бази у вигляді таблиць |
| `EXPLAIN` | план запиту |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим таблиця відрізняється від файлу CSV? Назвіть три речі.

**2.** Що означає «декларативна мова»?

**3.** Чому `SELECT * FROM orders` може повернути рядки в різному порядку?

**4.** Розташуйте від більшого до меншого: таблиця, база, схема, кластер.

**5.** Що станеться при вставці тексту в стовпець `int`?

**6.** Навіщо зовнішній ключ, якщо застосунок сам перевіряє клієнта?

**7.** Який процес обслуговує ваше з'єднання?

**8.** Що таке WAL?

**9.** Чи чекає `SELECT` на незавершений `UPDATE` того самого рядка?

**10.** Чим відрізняються 18 → 19 і 19.0 → 19.1?

### Рівень 2. Перші запити

**11.** Виведіть імена клієнтів без замовлень (дані розділу 1).

**12.** Знайдіть найбільше замовлення та ім'я клієнта.

**13.** Створіть схему `archive` з таблицею `orders` і покажіть обидві таблиці `orders`.

**14.** Що виведе запит?

```sql
SELECT count(*), count(DISTINCT customer_id), sum(total) FROM orders;
```

**15.** Дізнайтеся розмір сторінки сервера.

**16.** Дізнайтеся, скільки з'єднань дозволено.

**17.** Виведіть імена всіх таблиць схеми `public` через каталог.

**18.** Що виведе запит?

```sql
CREATE TABLE t (id int);
BEGIN;
INSERT INTO t VALUES (1);
ROLLBACK;
SELECT count(*) FROM t;
```

**19.** Перевірте, чи існує таблиця, не отримуючи помилки.

**20.** Дізнайтеся номер версії числом, придатним для порівняння.

### Рівень 3. Передбачення

**21.** Чи помилка? Чому?

```sql
DELETE FROM customers WHERE id = 1;
```

**22.** Що виведе запит?

```sql
SELECT name FROM customers WHERE id IN (SELECT customer_id FROM orders WHERE total > 30);
```

**23.** Скільки рядків у результаті?

```sql
SELECT count(*) FROM customers, orders;
```

**24.** Що буде з другим `INSERT`?

```sql
CREATE TABLE t (id int PRIMARY KEY);
BEGIN;
INSERT INTO t VALUES (1);
INSERT INTO t VALUES (1);
INSERT INTO t VALUES (2);
COMMIT;
SELECT count(*) FROM t;
```

**25.** Яку таблицю прочитає запит?

```sql
CREATE SCHEMA a; CREATE SCHEMA b;
CREATE TABLE a.t AS SELECT 'from a' AS v;
CREATE TABLE b.t AS SELECT 'from b' AS v;
SET search_path = b, a;
SELECT v FROM t;
```

**26.** Чи зникне таблиця?

```sql
CREATE TABLE keep_me (id int);
BEGIN;
DROP TABLE keep_me;
ROLLBACK;
SELECT to_regclass('keep_me');
```

**27.** Що поверне?

```sql
SELECT 'Orders'::name = 'orders'::name AS same, to_regclass('pg_catalog.pg_class') AS found;
```

**28.** Одна сесія змінила рядок і не підтвердила. Скільки рядків побачить інша?

```text
A=> CREATE TABLE t (id int);
A=> BEGIN;
A=> INSERT INTO t VALUES (1);
B=> SELECT count(*) FROM t;
A=> COMMIT;
B=> SELECT count(*) FROM t;
```

**29.** Два записувачі одного рядка. Хто чекає?

```text
A=> BEGIN;
A=> UPDATE orders SET total = total + 1 WHERE id = 10;
B=> UPDATE orders SET total = total + 1 WHERE id = 10;
A=> COMMIT;
B=> SELECT total FROM orders WHERE id = 10;
```

**30.** Чому `SELECT` нижче дає помилку?

```sql
CREATE TABLE "Users" (id int);
SELECT * FROM Users;
```

### Рівень 4. Вибір і пояснення

**31.** Інтернет-магазин: PostgreSQL чи документна база? Аргументуйте.

**32.** Чому краще одна база з двома схемами, ніж дві бази, для модулів одного застосунку?

**33.** 5 000 мобільних клієнтів відкривають з'єднання напряму. Що станеться?

**34.** Сервер вимкнувся під час `COMMIT`. Які два стани можливі?

**35.** Чому запис у WAL швидший за запис у файли таблиць?

**36.** Навіщо контрольні точки, якщо є WAL?

**37.** Колега пропонує вимкнути `fsync` «для швидкості». Відповідь?

**38.** Коли обмеження в базі дублюють перевірку у формі — це зайве?

**39.** Для звітів за 2 млрд подій запит триває хвилини. Варіанти?

**40.** Чому «таблиця — множина», але дублікати рядків у ній можливі?

### Рівень 5. Дослідження

**41.** Покажіть залежність планувальника від статистики: план малої та великої таблиці.

**42.** Покажіть, що каталог змінюється транзакційно.

**43.** Знайдіть, скільки місця займає порожня таблиця і таблиця на 10 000 рядків.

**44.** Знайдіть файл таблиці на диску.

**45.** Покажіть, що `UPDATE` створює нову версію рядка.

**46.** Скільки функцій у чистій базі?

**47.** Виведіть усі доступні розширення з літерою `h` на початку.

**48.** Доведіть, що база ізольована: спробуйте звернутися до таблиці іншої бази.

**49.** Виміряйте обсяг WAL, записаний вставкою 10 000 рядків.

**50.** Складіть план вивчення: які нотатки потрібні розробнику застосунку, а які — адміністратору?

### Відповіді

**1.** Типи й обмеження перевіряє сервер; доступ кількох клієнтів одразу з транзакціями; запити з індексами й з'єднаннями замість читання всього файлу.

**2.** Запит описує результат, а спосіб обирає система.

**3.** Порядок залежить від розташування версій на диску, плану й паралельності; після `UPDATE` рядок переїжджає.

**4.** Кластер, база, схема, таблиця.

**5.** Помилка `invalid input syntax for type integer`; рядок не запишеться. Текст, що є числом, як-от `'42'`, перетвориться.

**6.** Між перевіркою і вставкою клієнта може видалити інший запит; скрипти й інші сервіси перевірку оминають.

**7.** Окремий backend; його номер — `pg_backend_pid()`.

**8.** Журнал змін, що пишеться раніше за файли таблиць; з нього відновлюють базу після збою.

**9.** Ні, він бачить попередню підтверджену версію.

**10.** Перше — нова основна версія з іншим форматом файлів і новими можливостями; друге — лише виправлення.

**11.**

```sql
SELECT name FROM customers c WHERE NOT EXISTS (SELECT FROM orders o WHERE o.customer_id = c.id);
```

```text
 name
-------
 Carol
(1 row)
```

**12.**

```sql
SELECT c.name, o.total FROM orders o JOIN customers c ON c.id = o.customer_id ORDER BY o.total DESC LIMIT 1;
```

```text
 name | total
------+-------
 Anna | 60.00
(1 row)
```

**13.**

```sql
CREATE SCHEMA archive;
CREATE TABLE archive.orders (LIKE public.orders INCLUDING ALL);
SELECT schemaname, tablename FROM pg_tables WHERE tablename = 'orders' ORDER BY 1;
```

```text
 schemaname | tablename
------------+-----------
 archive    | orders
 public     | orders
(2 rows)
```

**14.**

```text
 count | count |  sum
-------+-------+--------
     3 |     2 | 125.00
(1 row)
```

**15.**

```sql
SHOW block_size;
```

```text
 block_size
------------
 8192
(1 row)
```

**16.** `SHOW max_connections;` — за замовчуванням 100.

**17.**

```sql
SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1;
```

```text
 tablename
-----------
 customers
 orders
(2 rows)
```

**18.** Нуль: вставку скасовано.

```text
 count
-------
     0
(1 row)
```

**19.**

```sql
SELECT to_regclass('public.missing') IS NOT NULL AS exists;
```

```text
 exists
--------
 f
(1 row)
```

**20.**

```sql
SELECT current_setting('server_version_num')::int >= 190000 AS is_19;
```

```text
 is_19
-------
 t
(1 row)
```

**21.** Так: на клієнтку посилаються замовлення.

```text
ERROR:  update or delete on table "customers" violates foreign key constraint "orders_customer_id_fkey" on table "orders"
DETAIL:  Key (id)=(1) is still referenced from table "orders".
```

**22.**

```text
 name
------
 Anna
(1 row)
```

**23.** Дев'ять: без умови з'єднуються всі пари, 3 × 3.

```text
 count
-------
     9
(1 row)
```

**24.** Дублікат ключа. Після помилки транзакція приречена: решта команд відхиляється, а `COMMIT` стає `ROLLBACK`.

```text
ERROR:  duplicate key value violates unique constraint "t_pkey"
DETAIL:  Key (id)=(1) already exists.
ERROR:  current transaction is aborted, commands ignored until end of transaction block
 count
-------
     0
(1 row)
```

**25.** Перша схема в `search_path` — `b`.

```text
   v
--------
 from b
(1 row)
```

**26.** Ні, `DROP` скасовано.

```text
 to_regclass
-------------
 keep_me
(1 row)
```

**27.** Рядки різні: регістр у значеннях важливий. Каталог теж лежить у таблицях.

```text
 same |  found
------+----------
 f    | pg_class
(1 row)
```

**28.**

```text
A=> CREATE TABLE t (id int);
A   CREATE TABLE
A=> BEGIN;
A   BEGIN
A=> INSERT INTO t VALUES (1);
A   INSERT 0 1
B=> SELECT count(*) FROM t;
B    count
B   -------
B        0
B   (1 row)
A=> COMMIT;
A   COMMIT
B=> SELECT count(*) FROM t;
B    count
B   -------
B        1
B   (1 row)
```

**29.** Другий чекає на завершення першого, потім додає до вже зміненого значення.

```text
A=> BEGIN;
A   BEGIN
A=> UPDATE orders SET total = total + 1 WHERE id = 10;
A   UPDATE 1
B=> UPDATE orders SET total = total + 1 WHERE id = 10;
B   … waiting
A=> COMMIT;
A   COMMIT
B   UPDATE 1
B=> SELECT total FROM orders WHERE id = 10;
B    total
B   -------
B    42.00
B   (1 row)
```

**30.** Імена без лапок переводяться в нижній регістр: шукається `users`, а таблиця — `Users`. Тому імена пишуть малими літерами з підкресленням.

```text
ERROR:  relation "users" does not exist
LINE 1: SELECT * FROM Users;
                      ^
```

**31.** PostgreSQL: клієнти, замовлення, залишки й оплати тісно зв'язані, потрібні транзакції та звіти. Різні характеристики товарів — у `jsonb`.

**32.** Між схемами діють зовнішні ключі, з'єднання й одна транзакція; між базами — ні.

**33.** Перевищиться `max_connections`; навіть із великим лімітом тисячі процесів з'їдять пам'ять. До того ж база не має бути відкрита клієнтам: потрібні API та пул.

**34.** Якщо запис `COMMIT` потрапив у WAL — транзакція є вся; якщо ні — її немає зовсім. Клієнт не знає, що саме сталося, тож повтор має бути безпечним.

**35.** WAL пишеться послідовно в один файл; сторінки таблиць розкидані по диску. Одне скидання WAL підтверджує кілька транзакцій одразу.

**36.** Без них після збою довелося б відтворювати журнал від початку часів, і журнал не можна було б видаляти.

**37.** Після збою живлення база може виявитися пошкодженою. Якщо можна втратити останні частки секунди — `synchronous_commit = off`: дані цілі, губляться лише щойно підтверджені транзакції.

**38.** Не зайве: форма дає швидку зрозумілу відповідь, база — гарантію.

**39.** Готові підсумки (матеріалізовані подання), розділи за датою, BRIN, репліка для звітів; якщо замало — стовпцева база.

**40.** Без ключа ніщо не забороняє однакові рядки: SQL працює з мультимножинами. Тому кожна таблиця має первинний ключ.

**41.**

```sql
CREATE TABLE small AS SELECT g AS id FROM generate_series(1, 10) g;
CREATE TABLE big AS SELECT g AS id FROM generate_series(1, 100000) g;
CREATE INDEX ON small (id); CREATE INDEX ON big (id);
ANALYZE;
EXPLAIN (COSTS OFF) SELECT * FROM small WHERE id = 5;
EXPLAIN (COSTS OFF) SELECT * FROM big WHERE id = 5;
```

```text
     QUERY PLAN
--------------------
 Seq Scan on small
   Filter: (id = 5)
(2 rows)

               QUERY PLAN
-----------------------------------------
 Index Only Scan using big_id_idx on big
   Index Cond: (id = 5)
(2 rows)
```

Десять рядків лежать в одній сторінці: прочитати її дешевше, ніж спершу індекс.

**42.**

```sql
BEGIN;
CREATE TABLE draft (id int);
SELECT count(*) FROM pg_class WHERE relname = 'draft';
ROLLBACK;
SELECT count(*) FROM pg_class WHERE relname = 'draft';
```

```text
 count
-------
     1
(1 row)

 count
-------
     0
(1 row)
```

**43.**

```sql
CREATE TABLE e (id int);
CREATE TABLE f AS SELECT g AS id FROM generate_series(1, 10000) g;
VACUUM f;
SELECT pg_relation_size('e') AS empty, pg_size_pretty(pg_relation_size('f')) AS full;
```

```text
 empty |  full
-------+--------
     0 | 360 kB
(1 row)
```

`VACUUM` повертає місце, виділене наперед. Приблизно 36 байтів на рядок із чотирибайтовим числом: решта — заголовок версії.

**44.** `SELECT pg_relation_filepath('orders');` — шлях від каталогу даних, наприклад `base/16384/16390`.

**45.** Прихований стовпець `ctid` — місце версії (сторінка, номер):

```sql
SELECT ctid, total FROM orders WHERE id = 10;
UPDATE orders SET total = 41 WHERE id = 10;
SELECT ctid, total FROM orders WHERE id = 10;
```

```text
 ctid  | total
-------+-------
 (0,1) | 40.00
(1 row)

 ctid  | total
-------+-------
 (0,4) | 41.00
(1 row)
```

**46.** `SELECT count(*) FROM pg_proc;` — понад три тисячі.

**47.**

```sql
SELECT name FROM pg_available_extensions WHERE name LIKE 'h%' ORDER BY 1;
```

```text
      name
----------------
 hstore
 hstore_plperl
 hstore_plperlu
(3 rows)
```

**48.**

```sql
SELECT * FROM postgres.public.anything;
```

```text
ERROR:  cross-database references are not implemented: "postgres.public.anything"
LINE 1: SELECT * FROM postgres.public.anything;
                      ^
```

**49.** Різниця позицій журналу:

```sql
CREATE TABLE w (id int);
SELECT pg_current_wal_insert_lsn() AS before \gset
INSERT INTO w SELECT generate_series(1, 10000);
SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(), :'before') / 10000 > 50 AS more_than_50_bytes_per_row;
```

```text
 more_than_50_bytes_per_row
----------------------------
 t
(1 row)
```

**50.** Розробнику: 1–14, 16–17, 20 (ролі й ін'єкції), 23–24. Адміністратору: 1–2, 12–15, 18, 20–22.
