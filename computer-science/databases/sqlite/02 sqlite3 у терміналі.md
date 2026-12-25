# sqlite3 у терміналі

`sqlite3` — консольна програма для роботи з файлами баз. Вона виконує SQL і власні команди, що починаються з крапки: показати схему, змінити вигляд, імпортувати CSV, зробити копію. Ця нотатка — про щоденну роботу в консолі та про скрипти, які не псують дані мовчки.

Пов'язані нотатки: [[01 SQLite як вбудована база|SQLite як вбудована база]], [[14 EXPLAIN QUERY PLAN і продуктивність|EXPLAIN QUERY PLAN і продуктивність]], [[22 Експлуатація — копії й відновлення|Експлуатація]], [[Bash — зміст]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти консоль

### Два співрозмовники

Рядок без крапки читає **база** (SQL, закінчується `;`). Рядок із крапкою читає **програма** (команда, закінчується кінцем рядка). Плутанина між ними — половина помилок новачка.

### Переглядач файлу

`sqlite3 app.db` — як `less` для бази: відкрив, подивився, вийшов. Ніякого підключення не існує.

### Ланка конвеєра

Консоль читає стандартний ввід і пише у вивід, тож стає між `curl`, `jq` та `awk` як звичайна утиліта.

### Калькулятор для таблиць

З базою в пам'яті це інструмент для разових питань: завантажив CSV, спитав SQL, закрив.

### Ключовий приклад чотирма способами

```bash
cat > sales.csv <<'EOF'
city,amount
Kyiv,120
Lviv,80
Kyiv,45
EOF
sqlite3 :memory: ".import --csv sales.csv sales" "SELECT city, sum(amount) AS total FROM sales GROUP BY city ORDER BY total DESC"
```

```text
Kyiv|165
Lviv|80
```

1. **Два співрозмовники**: `.import` виконала програма, `SELECT` — база.
2. **Переглядач**: нічого не встановлювали й не створювали.
3. **Конвеєр**: результат пішов у стандартний вивід простими рядками.
4. **Калькулятор**: база зникла разом із процесом.

## 2. Встановлення та вхід

На macOS `sqlite3` уже є, у Linux — пакет `sqlite3`, для Windows — архів із sqlite.org. Новіша версія на macOS: `brew install sqlite`; Homebrew не ставить її в `PATH`, щоб не сперечатися із системною.

```text
sqlite3 app.db              відкрити або створити
sqlite3 -readonly app.db    лише читати
sqlite3 --ifexists app.db   не створювати, якщо файлу немає
sqlite3                     база в пам'яті
```

Вийти — `.quit` або Ctrl+D. Рядок `...>` замість запрошення означає, що запит не завершено: бракує `;` або лапки.

Дві версії на одному комп'ютері можуть поводитися по-різному: системна на macOS зібрана Apple зі своїми параметрами. Перевірка — `which sqlite3` і `sqlite3 --version`.

## 3. Команди, що потрібні щодня

| Команда | Дія |
|---|---|
| `.help [слово]` | довідка |
| `.tables [шаблон]` | таблиці та подання |
| `.schema [таблиця]` | команди створення; `--indent` — з відступами |
| `.indexes [шаблон]` | індекси |
| `.databases` | відкриті файли |
| `.open файл` | перейти до іншої бази |
| `.mode вигляд` | формат виводу |
| `.nullvalue NULL` | показувати `NULL` явно |
| `.headers on` | імена стовпців |
| `.timer on` | час кожного запиту |
| `.eqp on` | план перед результатом |
| `.changes on` | скільки рядків змінено |
| `.read файл.sql` | виконати файл |
| `.once файл` | наступний результат — у файл |
| `.shell команда` | команда термінала |

```sql
.tables
.schema orders
.indexes
```

```text
customers     order_items     orders     products
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers, status TEXT NOT NULL, created_on TEXT NOT NULL) STRICT;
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

Схему видно й через SQL — це звичайна таблиця:

```sql
SELECT type, name, tbl_name FROM sqlite_schema ORDER BY name;
SELECT name, type, "notnull", pk FROM pragma_table_info('customers');
```

```text
╭───────┬─────────────┬─────────────╮
│ type  │    name     │  tbl_name   │
╞═══════╪═════════════╪═════════════╡
│ table │ customers   │ customers   │
│ table │ order_items │ order_items │
│ table │ orders      │ orders      │
│ table │ products    │ products    │
╰───────┴─────────────┴─────────────╯
╭─────────────┬─────────┬─────────┬────╮
│    name     │  type   │ notnull │ pk │
╞═════════════╪═════════╪═════════╪════╡
│ id          │ INTEGER │       0 │  1 │
│ name        │ TEXT    │       1 │  0 │
│ city        │ TEXT    │       0 │  0 │
│ referred_by │ INTEGER │       0 │  0 │
╰─────────────┴─────────┴─────────┴────╯
```

Будь-який `PRAGMA`, що читає, має табличну форму `pragma_ім'я(...)`: її можна фільтрувати й з'єднувати.

## 4. Вигляд результату

За ручної роботи версії від 3.53 типово малюють рамки, а в скриптах лишився старий вигляд `list` — стовпці через `|`.

```sql
.mode list
SELECT id, name, city FROM customers LIMIT 2;
.mode column
SELECT id, name, city FROM customers LIMIT 2;
.mode markdown
SELECT id, name, city FROM customers LIMIT 2;
.mode json
SELECT id, name, city FROM customers LIMIT 2;
.mode csv
SELECT id, name, city FROM customers LIMIT 2;
.mode insert people
SELECT id, name, city FROM customers LIMIT 2;
.mode line
SELECT id, name, city FROM customers LIMIT 1;
```

```text
1|Anna|Kyiv
2|Bob|Lviv
id  name  city
--  ----  ----
 1  Anna  Kyiv
 2  Bob   Lviv
| id | name | city |
|----|------|------|
|  1 | Anna | Kyiv |
|  2 | Bob  | Lviv |
[{"id":1,"name":"Anna","city":"Kyiv"},
{"id":2,"name":"Bob","city":"Lviv"}]
1,Anna,Kyiv
2,Bob,Lviv
INSERT INTO people VALUES(1,'Anna','Kyiv');
INSERT INTO people VALUES(2,'Bob','Lviv');
  id: 1
name: Anna
city: Kyiv
```

| Вигляд | Для чого |
|---|---|
| `box`, `table`, `column` | читати очима |
| `line` | широкі рядки, кожне поле окремо |
| `json` | передати в `jq` чи код |
| `csv`, `tabs` | таблиці та інші програми |
| `insert` | перенести кілька рядків |
| `markdown` | вставити в документ |
| `quote` | побачити точні значення й типи |

`NULL` і порожній рядок типово виглядають однаково. Команда `.nullvalue NULL` прибирає цю пастку.

### Постійні налаштування

Файл `~/.sqliterc` виконується на старті кожного сеансу:

```text
.mode box
.nullvalue NULL
.timer on
.changes on
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

У скриптах додавайте `-noinit` (з новіших версій) або `-init /dev/null`, щоб чужі налаштування не змінили формат.

## 5. Імпорт і експорт

### CSV до таблиці

```bash
cat > people.csv <<'EOF'
id,name,age
1,Anna,30
2,Bob,
3,"Carol, Jr.",41
EOF
sqlite3 app.db <<'EOF'
.import --csv people.csv raw_people
.mode quote
SELECT * FROM raw_people;
.schema raw_people
EOF
```

```text
'1','Anna','30'
'2','Bob',''
'3','Carol, Jr.','41'
CREATE TABLE "raw_people"(
"id", "name", "age");
```

Без готової таблиці всі стовпці стають текстом, а порожнє поле — порожнім рядком, не `NULL`. Тому надійний імпорт — двоступеневий: спершу сира таблиця, потім перетворення.

```bash
printf 'id,name,age\n1,Anna,30\n2,Bob,\n3,Carol,x1\n' > people.csv
sqlite3 app.db <<'EOF'
CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER) STRICT;
.import --csv people.csv raw_people
SELECT 'bad row: ' || id || ' ' || age FROM raw_people WHERE age <> '' AND age GLOB '*[^0-9]*';
INSERT INTO people SELECT id, name, nullif(age, '') FROM raw_people WHERE age = '' OR age NOT GLOB '*[^0-9]*';
DROP TABLE raw_people;
.nullvalue NULL
SELECT * FROM people;
EOF
```

```text
bad row: 3 x1
1|Anna|30
2|Bob|NULL
```

В наявну таблицю `.import` теж уміє писати, але тоді перший рядок файлу — дані: заголовок пропускають параметром `--skip 1`.

### Експорт

```bash
sqlite3 -csv -header shop.db "SELECT id, name, price FROM products WHERE price > 50" > expensive.csv
cat expensive.csv
sqlite3 -json shop.db "SELECT name, price FROM products WHERE category = 'light'"
```

```text
id,name,price
3,Desk,200
4,Chair,90
[{"name":"Lamp","price":40},
{"name":"Bulb","price":5}]
```

### Копія у вигляді SQL

```bash
sqlite3 app.db "CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)" "INSERT INTO t VALUES (1, 'it''s'), (2, NULL)"
sqlite3 app.db .dump
sqlite3 app.db .dump | sqlite3 copy.db
sqlite3 copy.db "SELECT count(*) FROM t"
```

```text
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT);
INSERT INTO t VALUES(1,'it''s');
INSERT INTO t VALUES(2,NULL);
COMMIT;
2
```

`.dump` дає текст, придатний для порівняння й перенесення між версіями. Для копії працюючої бази зручніші `.backup` і `VACUUM INTO`.

## 6. Параметри в консолі

```sql
.parameter init
.parameter set :city 'Kyiv'
.parameter set :min 50
SELECT name FROM customers WHERE city = :city;
SELECT name, price FROM products WHERE price >= :min ORDER BY price;
.parameter list
```

```text
╭──────╮
│ name │
╞══════╡
│ Anna │
│ Dan  │
╰──────╯
╭───────┬───────╮
│ name  │ price │
╞═══════╪═══════╡
│ Chair │    90 │
│ Desk  │   200 │
╰───────┴───────╯
:city 'Kyiv'
:min  50
```

Так можна налагодити запит у тому самому вигляді, у якому він стоїть у коді, без підставляння значень руками.

## 7. Скрипти

### Зупинка на помилці

Консоль у режимі стандартного вводу після помилки **йде далі**:

```bash
cat > job.sql <<'EOF'
CREATE TABLE t (n INTEGER) STRICT;
INSERT INTO t VALUES ('oops');
INSERT INTO t VALUES (2);
SELECT count(*) FROM t;
EOF
sqlite3 a.db < job.sql; echo "exit: $?"
echo "--- with -bail"
sqlite3 -bail b.db < job.sql; echo "exit: $?"
```

```text
Error: cannot store TEXT value in INTEGER column t.n
1
exit: 1
--- with -bail
Error: cannot store TEXT value in INTEGER column t.n
exit: 1
```

Але `-bail` лише зупиняє: `CREATE TABLE` уже записано. Щоб було «все або нічого», потрібна транзакція:

```bash
cat > job.sql <<'EOF'
.bail on
BEGIN;
CREATE TABLE t (n INTEGER) STRICT;
INSERT INTO t VALUES ('oops');
COMMIT;
EOF
sqlite3 a.db < job.sql; echo "exit: $?"
echo "tables: $(sqlite3 a.db "SELECT count(*) FROM sqlite_schema")"
```

```text
Error: cannot store TEXT value in INTEGER column t.n
exit: 1
tables: 0
```

Процес завершився без `COMMIT` — незакінчену транзакцію скасовано.

### Кілька команд і змінні

```bash
total=$(sqlite3 shop.db "SELECT sum(qty * price) FROM order_items")
echo "total: $total"
sqlite3 -separator ' ' shop.db "SELECT id, name FROM customers LIMIT 2" | while read -r id name; do echo "customer $id is $name"; done
```

```text
total: 1116
customer 1 is Anna
customer 2 is Bob
```

Підставляти змінну оболонки просто в SQL — ін'єкція. Для чужих значень — `.parameter set` або функція `quote()`, а для серйозного — мова програмування.

### Замок бази

```bash
sqlite3 a.db "PRAGMA journal_mode = WAL" "CREATE TABLE t (n)"
sqlite3 -cmd ".timeout 5000" a.db "INSERT INTO t VALUES (1)" "SELECT count(*) FROM t"
```

```text
wal
1
```

Без `.timeout` скрипт поруч із живим застосунком падає з `database is locked` за першої ж зустрічі.

## 8. Інструменти поруч

| Програма | Дія |
|---|---|
| `sqldiff a.db b.db` | різниця двох баз як SQL |
| `sqlite3_rsync` | копіювання змін на іншу машину |
| DB Browser for SQLite, DBeaver, TablePlus | графічні переглядачі |
| Datasette | перегляд бази у браузері |

```bash
sqlite3 a.db "CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)" "INSERT INTO t VALUES (1, 'x'), (2, 'y')"
cp a.db b.db
sqlite3 b.db "UPDATE t SET v = 'z' WHERE id = 2" "INSERT INTO t VALUES (3, 'new')"
sqldiff a.db b.db
```

```text
UPDATE t SET v='z' WHERE id=2;
INSERT INTO t(id,v) VALUES(3,'new');
```

Інші корисні команди консолі: `.expert` радить індекси, `.recover` витягає дані з пошкодженого файлу, `.archive` пакує файли в базу, `.backup` і `.restore` роблять копію та повертають її.

### Скільки що важить

```sql
SELECT name, sum(pgsize) AS bytes FROM dbstat GROUP BY name ORDER BY bytes DESC LIMIT 3;
```

```text
╭───────────────┬───────╮
│     name      │ bytes │
╞═══════════════╪═══════╡
│ sqlite_schema │  4096 │
│ products      │  4096 │
│ orders        │  4096 │
╰───────────────┴───────╯
```

## 9. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Команда з крапкою потребує `;`» | Вона закінчується кінцем рядка |
| «Консоль зупиниться на помилці» | Без `-bail` піде далі |
| «`-bail` скасує зроблене» | Скасовує лише транзакція |
| «Порожнє — отже, `NULL`» | За замовчуванням їх не розрізнити |
| «Імпорт сам визначить типи» | Усе стає текстом |
| «Команди з крапкою працюють у коді» | Це можливості програми `sqlite3`, не бази |
| «Опечатка в імені файлу дасть помилку» | З'явиться нова порожня база |
| «`.dump` — найкраща копія» | Для великої живої бази краще `VACUUM INTO` |

## 10. Шпаргалка

| Потреба | Запис |
|---|---|
| Таблиці, схема | `.tables`, `.schema t` |
| Стовпці | `PRAGMA table_info(t)` |
| Гарний вигляд | `.mode box` |
| CSV → таблиця | `.import --csv f.csv t` |
| Запит → CSV | `sqlite3 -csv -header app.db "..."` |
| Запит → JSON | `sqlite3 -json app.db "..."` |
| Скрипт | `sqlite3 -bail app.db < job.sql` |
| Копія | `.backup copy.db` |
| Час і план | `.timer on`, `.eqp on` |
| Різниця баз | `sqldiff a.db b.db` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим команда `.tables` відрізняється від `SELECT`?

**2.** Що означає `...>`?

**3.** Як показати структуру таблиці?

**4.** Як вийти?

**5.** Що робить `.nullvalue NULL`?

**6.** Навіщо `~/.sqliterc`?

**7.** Який вигляд придатний для `jq`?

**8.** Що робить `-bail`?

**9.** Де зберігається схема бази?

**10.** Що робить `.once`?

### Рівень 2. Передбачте

**11.**

```bash
printf 'a,b\n1,2\n' > f.csv
sqlite3 :memory: ".import --csv f.csv t" "SELECT typeof(a), a + b FROM t"
```

**12.**

```bash
printf 'a,b\n1,\n' > f.csv
sqlite3 :memory: ".import --csv f.csv t" "SELECT b IS NULL, length(b) FROM t"
```

**13.**

```bash
printf 'CREATE TABLE t (n UNIQUE);\nINSERT INTO t VALUES (1);\nINSERT INTO t VALUES (1);\nINSERT INTO t VALUES (2);\n' | sqlite3 a.db
sqlite3 a.db "SELECT group_concat(n) FROM t"
```

**14.**

```bash
printf 'n\n1\n2\n' > f.csv
sqlite3 :memory: "CREATE TABLE t (n INTEGER)" ".import --csv f.csv t" "SELECT n, typeof(n) FROM t"
```

**15.**

```sql
.mode quote
SELECT 1, '1', 1.0, NULL, x'0102';
```

**16.**

```bash
sqlite3 a.db "CREATE TABLE t (n)" "INSERT INTO t VALUES (1)"
sqlite3 a.bd "SELECT count(*) FROM t"
ls a.*
```

**17.**

```bash
sqlite3 -json :memory: "SELECT 1 AS id, NULL AS note, 'a\"b' AS q"
```

**18.**

```sql
SELECT 'one'
, 'two';
.separator ' / '
SELECT 'one', 'two';
```

**19.**

```bash
sqlite3 :memory: "SELECT count(*) FROM pragma_table_info('nope')" "PRAGMA no_such_pragma" "SELECT 'done'"
```

**20.**

```bash
printf 'BEGIN;\nCREATE TABLE t (n);\nINSERT INTO t VALUES (1);\n' | sqlite3 a.db
sqlite3 a.db "SELECT count(*) FROM sqlite_schema"
```

### Рівень 3. Напишіть

**21.** Перелік таблиць із кількістю стовпців у кожній.

**22.** Експорт замовлень у CSV із заголовком.

**23.** Порахувати рядки CSV за містом без створення файлу бази.

**24.** Імпорт CSV із крапкою з комою як роздільником.

**25.** Скрипт, що або виконується весь, або нічого не змінює.

**26.** Перенести одну таблицю в іншу базу через `.dump`.

**27.** Показати час і план запиту.

**28.** Зберегти BLOB у файл.

**29.** Порівняти схеми двох баз.

**30.** Перевірити, чи цілий файл бази, і повернути ненульовий код у разі біди.

### Рівень 4. Діагноз

**31.** `Error: no such table: users`, хоча таблиця точно є.

**32.** Після імпорту `ORDER BY age` ставить 100 перед 20.

**33.** Нічний імпорт «відпрацював», але половини рядків немає.

**34.** У CI формат виводу інший, ніж на вашому комп'ютері.

**35.** `near ".": syntax error` у застосунку на рядку `.tables`.

**36.** Вставка з термінала поруч із сайтом: `database is locked`.

**37.** Перший рядок таблиці після імпорту — `id,name`.

**38.** `SELECT` нічого не повертає, запрошення змінилося на `...>`.

**39.** `Parse error: near "STRICT"` на сервері.

**40.** Скрипт із `$name` упав на прізвищі `O'Brien`.

### Рівень 5. Рішення

**41.** Щотижневий звіт із трьох CSV по 200 МБ. Інструмент?

**42.** Колега править робочу базу в графічному переглядачі. Які ризики?

**43.** `.dump` чи `VACUUM INTO` для нічної копії?

**44.** Що покласти в `~/.sqliterc` розробника?

**45.** Чи зберігати файл бази в Git?

**46.** Скрипти міграцій: консоль чи код застосунку?

**47.** Як безпечно дати аналітикові доступ до робочої бази?

**48.** Обмін даними з партнером: CSV, JSON чи файл SQLite?

**49.** Як перевірити, що скрипт імпорту можна запускати двічі?

**50.** Навчіть новачка трьом командам, які варто виконати в незнайомій базі.

### Відповіді

**1.** `.tables` виконує програма, `SELECT` — база; у коді застосунку команд із крапкою немає.

**2.** Запит не завершено: бракує `;`, дужки чи лапки.

**3.** `.schema t` або `PRAGMA table_info(t)`.

**4.** `.quit` або Ctrl+D.

**5.** Друкує `NULL` замість порожнього місця.

**6.** Команди, що виконуються на старті сеансу.

**7.** `json`.

**8.** Зупиняє скрипт на першій помилці.

**9.** У таблиці `sqlite_schema` на першій сторінці файлу.

**10.** Спрямовує результат лише наступного запиту у файл.

**11.** Імпортовано текст, а `+` перетворює на числа.

```text
text|3
```

**12.**

```text
0|0
```

**13.** Дублікат відхилено, решта пройшла.

```text
Error: UNIQUE constraint failed: t.n
1,2
```

**14.** Для наявної таблиці перший рядок — теж дані.

```text
n|text
1|integer
2|integer
```

**15.** `quote` показує значення так, як їх писати в SQL.

```text
1,'1',1.0,NULL,x'0102'
```

**16.** Помилка в імені створила новий файл.

```text
Parse error in 2nd command line argument: no such table: t
a.bd
a.db
```

**17.**

```text
[{"id":1,"note":null,"q":"a\"b"}]
```

**18.** SQL може займати кілька рядків.

```text
one|two
one / two
```

**19.** Невідомий `PRAGMA` мовчки ігнорується — друкарська помилка лишиться непоміченою.

```text
0
done
```

**20.** Без `COMMIT` транзакцію скасовано.

```text
0
```

**21.**

```sql
SELECT s.name, count(*) AS columns FROM sqlite_schema s, pragma_table_info(s.name) WHERE s.type = 'table' GROUP BY s.name;
```

```text
╭─────────────┬─────────╮
│    name     │ columns │
╞═════════════╪═════════╡
│ customers   │       4 │
│ order_items │       4 │
│ orders      │       4 │
│ products    │       4 │
╰─────────────┴─────────╯
```

**22.** `sqlite3 -csv -header shop.db "SELECT * FROM orders" > orders.csv`.

**23.** `sqlite3 :memory: ".import --csv f.csv t" "SELECT city, count(*) FROM t GROUP BY city"`.

**24.**

```bash
printf 'id;name\n1;Anna\n' > f.csv
sqlite3 :memory: ".mode csv" ".separator ';'" ".import f.csv t" "SELECT name FROM t"
```

```text
Anna
```

Лапки навколо `;` потрібні: крапку з комою наприкінці команди консоль відкидає.

**25.** `.bail on`, далі `BEGIN; ... COMMIT;`.

**26.** `sqlite3 a.db ".dump users" | sqlite3 b.db`.

**27.** `.timer on` і `.eqp on`, потім запит.

**28.** `SELECT writefile('photo.png', data) FROM files WHERE id = 1`; прочитати — `readfile('photo.png')`. Обидві функції є лише в консолі.

**29.** `diff <(sqlite3 a.db .schema) <(sqlite3 b.db .schema)` або `sqldiff --schema a.db b.db`.

**30.** `[ "$(sqlite3 app.db 'PRAGMA integrity_check')" = ok ] || exit 1`.

**31.** Відкрито інший файл (опечатка, інша тека) — створилася порожня база. Перевірити `.databases`, відкривати з `--ifexists`.

**32.** Стовпець текстовий: порядок за символами. Створити таблицю з типами й перетворити.

**33.** Під час `.import` або пакета помилки лише друкувалися; після них скрипт пішов далі, а код завершення ніхто не перевірив. `-bail`, транзакція, перевірка коду та звірка кількості рядків.

**34.** Спрацював `~/.sqliterc` або версія інша. `-noinit` і явний формат.

**35.** Команди з крапкою розуміє лише програма. У коді — запит до `sqlite_schema`.

**36.** Застосунок саме пише. `.timeout 5000`.

**37.** Таблиця вже існувала, заголовок пішов як дані. `--skip 1`.

**38.** Не поставлено `;` або не закрито лапку.

**39.** Там SQLite, старіша за 3.37.

**40.** Значення підставлено просто в SQL. Параметри замість склеювання.

**41.** `sqlite3` із `.import` та SQL, скрипт на кілька рядків. Якщо файли на десятки гігабайтів — DuckDB.

**42.** Забута відкрита транзакція блокує сайт, випадкова правка без сліду, інша версія бібліотеки. Працювати на копії.

**43.** `VACUUM INTO`: швидше, точний двійковий знімок. `.dump` — для перенесення та довгого архіву в тексті.

**44.** `.mode box`, `.nullvalue NULL`, `.timer on`, `foreign_keys = ON`, `busy_timeout`.

**45.** Малі довідкові дані — краще як SQL-файл чи CSV: видно різницю. Двійкова база в історії лише росте.

**46.** Код застосунку: та сама версія бібліотеки, номер схеми, журнал. Консоль — для разових дій.

**47.** Дати копію або відкрити `-readonly`; довгі читання на живій базі не дають скоротити WAL.

**48.** Файл SQLite: типи, зв'язки, кілька таблиць, один файл. CSV — якщо отримувач працює в табличному редакторі.

**49.** Запустити двічі й порівняти `sqldiff`: різниці бути не повинно. Для цього — ключі та `ON CONFLICT`.

**50.** `.tables`, `.schema`, `SELECT * FROM t LIMIT 5` — у режимі `-readonly`.
