# Сервер, psql і підключення

Перш ніж писати запити, треба запустити сервер, під'єднатися й почуватися впевнено в `psql` — стандартному клієнті, який є всюди, де є PostgreSQL. Ця нотатка охоплює встановлення, рядок підключення, команди `psql`, змінні й скрипти, налаштування сервера та першу діагностику, коли «не під'єднується» або «все зависло».

Пов'язані нотатки: [[01 PostgreSQL як реляційна база|PostgreSQL як реляційна база]], [[20 Безпека і ролі|Безпека і ролі]], [[22 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти підключення

### Телефонна розмова — «з'єднання має стан»

Клієнт дзвонить, представляється, і йому виділяють співрозмовника — окремий процес. Усе, що сказано `SET`, тимчасові таблиці й незавершена транзакція живуть до кінця розмови.

### Адреса — «п'ять частин»

Хост, порт, база, користувач, пароль. Майже кожна помилка підключення — це хибна одна з п'яти, і текст помилки каже, яка саме.

### Пульт і телевізор — «psql — лише пульт»

Команди з `\` виконує `psql`, решту — сервер. `\d` не є SQL: під ним — звичайні запити до каталогу.

### Шари налаштувань — «ближче перемагає»

Файл сервера → база → роль → сесія → транзакція. Ближчий до запиту шар перекриває дальший.

### Ключовий приклад чотирма способами

```bash
psql "postgresql://postgres@localhost:5432/shop?application_name=demo" -X -c "SELECT current_user, current_database(), current_setting('application_name') AS app" -c "SET work_mem = '64MB'" -c "SHOW work_mem"
psql "postgresql://postgres@localhost:5432/shop" -X -At -c "SHOW work_mem"
```

```text
 current_user | current_database | app
--------------+------------------+------
 postgres     | shop             | demo
(1 row)

SET
 work_mem
----------
 64MB
(1 row)

4MB
```

1. **Розмова**: `work_mem` змінено лише в першій; друга почалася зі звичайного значення.
2. **Адреса**: усі частини — в одному рядку.
3. **Пульт**: `-X`, `-c`, `-At` — параметри клієнта, сервер про них не знає.
4. **Шари**: `SET` сесії перекрив значення файлу.

## 2. Встановлення і запуск

| Середовище | Команда |
|---|---|
| macOS | `brew install postgresql@19`, потім `brew services start postgresql@19` |
| Debian, Ubuntu | пакет `postgresql-19` зі сховища `apt.postgresql.org` |
| Контейнер | образ `postgres:19` |

```bash
docker run --name pg -e POSTGRES_PASSWORD=dev -p 5432:5432 -v pgdata:/var/lib/postgresql -d postgres:19
```

Том потрібен завжди: без нього дані зникнуть разом із контейнером. З версії 18 його приєднують до `/var/lib/postgresql`, а не до підкаталогу `data`.

Сервер можна підняти й уручну — корисно для дослідів:

```bash
initdb -D lab -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 > init.log
pg_ctl -D lab -o "-p 5499 -k /tmp" -l lab.log -w start | tail -1
psql -X -p 5499 -d postgres -At -c "SELECT datname FROM pg_database ORDER BY 1"
pg_ctl -D lab -m fast -w stop | tail -1
```

```text
server started
postgres
template0
template1
server stopped
```

- `initdb` створює кластер, `pg_ctl` запускає та зупиняє.
- `trust` означає «без пароля» — лише для власного комп'ютера.
- Режими зупинки: `smart` чекає, доки всі підуть; `fast` (за замовчуванням) скасовує транзакції; `immediate` — як аварія, з відтворенням журналу.

Бази в новому кластері: `postgres` — для службових під'єднань, `template1` — зразок, з якого копіюються нові бази, `template0` — недоторканий зразок.

## 3. Рядок підключення

```text
postgresql://user:password@host:5432/dbname?sslmode=verify-full&connect_timeout=5&application_name=api
```

| Параметр | Навіщо |
|---|---|
| `sslmode` | `verify-full` перевіряє сертифікат та ім'я; `require` лише шифрує |
| `connect_timeout` | не чекати вічно |
| `application_name` | видно у `pg_stat_activity` і журналі |
| `target_session_attrs=read-write` | з кількох хостів узяти головний |
| `options` | передати налаштування сесії |

Спеціальні символи пароля кодують: `p@ss` → `p%40ss`.

Те саме змінними оточення: `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, `PGSSLMODE`. Пароль для `psql` зберігають у файлі `~/.pgpass` з правами `0600`, рядками `host:port:db:user:password`: у команді його побачить кожен через список процесів та історію.

Без хоста клієнт іде через **сокет Unix**, з `localhost` — через TCP. Правила доступу для них окремі, тому одне може працювати, а інше ні.

## 4. Робота в psql

| Команда | Дія |
|---|---|
| `\l`, `\c db` | бази; перейти до іншої |
| `\dn`, `\dt`, `\di`, `\dv`, `\df`, `\du` | схеми, таблиці, індекси, подання, функції, ролі |
| `\d orders` | опис таблиці |
| `\d+`, `\dt+` | ще й розміри та описи |
| `\sf name` | текст функції |
| `\x auto` | широкі рядки — стовпчиком |
| `\timing on` | час виконання |
| `\e` | відкрити запит у редакторі |
| `\i file.sql` | виконати файл |
| `\watch 2` | повторювати запит щодві секунди |
| `\? `, `\h ALTER TABLE` | довідка `psql`; довідка SQL |
| `\q` | вийти |

```sql
\d orders
```

```text
                               Table "public.orders"
   Column    |     Type      | Collation | Nullable |           Default
-------------+---------------+-----------+----------+------------------------------
 id          | integer       |           | not null | generated always as identity
 customer_id | integer       |           | not null |
 total       | numeric(10,2) |           | not null |
Indexes:
    "orders_pkey" PRIMARY KEY, btree (id)
    "orders_customer_idx" btree (customer_id)
Foreign-key constraints:
    "orders_customer_id_fkey" FOREIGN KEY (customer_id) REFERENCES customers(id)
```

`\d` показує все важливе: типи, `NOT NULL`, індекси, посилання.

Подивитися, які запити стоять за командами, можна з `\set ECHO_HIDDEN on`: це найкращий спосіб вивчити каталог.

Запрошення теж інформативне: `shop=#` — готовий; `shop-#` — чекає продовження (забули `;`); `shop'#` — не закрито лапку; `shop=*#` — відкрита транзакція; `shop=!#` — транзакція з помилкою. Символ `#` означає суперкористувача, `>` — звичайну роль.

### Вигляд результату

```sql
\pset null '·'
SELECT * FROM customers;
\x on
SELECT * FROM customers WHERE id = 1;
\x off
\pset format csv
SELECT * FROM orders WHERE id = 1;
```

```text
 id | name | city
----+------+------
  1 | Anna | Kyiv
  2 | Bob  | ·
(2 rows)

-[ RECORD 1 ]
id   | 1
name | Anna
city | Kyiv

id,customer_id,total
1,1,40.00
```

За замовчуванням `NULL` виглядає як порожній рядок; `\pset null '·'` рятує від плутанини. Улюблені налаштування кладуть у `~/.psqlrc`:

```text
\set QUIET on
\pset null '·'
\x auto
\timing on
\set HISTSIZE 10000
\set ON_ERROR_ROLLBACK interactive
\set QUIET off
```

`ON_ERROR_ROLLBACK interactive` дозволяє продовжити транзакцію після друкарської помилки.

### Змінні

```sql
\set city Kyiv
\set col name
SELECT :"col" FROM customers WHERE city = :'city';

SELECT count(*) AS n, max(total) AS top FROM orders \gset
\echo orders: :n, max: :top

SELECT format('SELECT count(*) AS %I FROM %I', tablename, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename \gexec
```

```text
 name
------
 Anna
(1 row)

orders: 3, max: 60.00
 customers
-----------
         2
(1 row)

 orders
--------
      3
(1 row)
```

- `:'x'` — значення в лапках, `:"x"` — ім'я, `:x` — як є.
- `\gset` зберігає результат у змінні.
- `\gexec` виконує кожну клітинку результату як команду: запит пише запити.

Параметри без склеювання рядків — `\bind`:

```sql
SELECT name FROM customers WHERE id = $1 \bind 1 \g
```

```text
 name
------
 Anna
(1 row)
```

## 5. Скрипти

```bash
cat > migrate.sql <<'SQL'
CREATE TABLE a (id int);
INSERT INTO a VALUES ('oops');
CREATE TABLE b (id int);
SQL
psql -Xq -f migrate.sql; echo "exit: $?"
psql -XAt -c "SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_tables WHERE schemaname = 'public'"
psql -Xq -c "DROP TABLE a, b"
psql -Xq -v ON_ERROR_STOP=1 --single-transaction -f migrate.sql; echo "exit: $?"
psql -XAt -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'"
```

```text
psql:migrate.sql:2: ERROR:  invalid input syntax for type integer: "oops"
LINE 1: INSERT INTO a VALUES ('oops');
                              ^
exit: 0
a,b
psql:migrate.sql:2: ERROR:  invalid input syntax for type integer: "oops"
LINE 1: INSERT INTO a VALUES ('oops');
                              ^
exit: 3
0
```

За замовчуванням `psql` **продовжує після помилки** і повертає 0. Для скриптів обов'язкові:

- `-v ON_ERROR_STOP=1` — зупинитися й повернути код 3;
- `--single-transaction` — усе або нічого;
- `-X` — не читати чужий `~/.psqlrc`;
- `-At` — лише значення, без рамок; зручно для змінних оболонки.

## 6. Імпорт та експорт

`\copy` працює з файлами клієнта, SQL-команда `COPY` — з файлами сервера.

```bash
cat > people.csv <<'CSV'
name,city
Anna,Kyiv
Bob,
"Lee, Jr.",Lviv
CSV
psql -Xq <<'SQL'
CREATE TABLE people (id int GENERATED ALWAYS AS IDENTITY, name text NOT NULL, city text);
\copy people (name, city) FROM 'people.csv' WITH (FORMAT csv, HEADER match)
\pset null '·'
SELECT * FROM people;
\copy (SELECT name FROM people WHERE city IS NOT NULL ORDER BY name) TO 'out.csv' WITH (FORMAT csv, HEADER)
SQL
cat out.csv
```

```text
 id |   name   | city
----+----------+------
  1 | Anna     | Kyiv
  2 | Bob      | ·
  3 | Lee, Jr. | Lviv
(3 rows)

name
Anna
"Lee, Jr."
```

- `HEADER match` перевіряє, що заголовок збігається з переліком стовпців.
- Порожнє поле без лапок у CSV стає `NULL`, а `""` — порожнім рядком.
- `ON_ERROR ignore` пропускає рядки з хибними типами.

Версія 19 вміє вивантажувати JSON:

```bash
psql -Xq -c "COPY (SELECT g AS id, 'item ' || g AS name FROM generate_series(1, 2) g) TO STDOUT WITH (FORMAT json)"
psql -Xq -c "COPY (SELECT g AS id FROM generate_series(1, 2) g) TO STDOUT WITH (FORMAT json, FORCE_ARRAY)"
```

```text
{"id":1,"name":"item 1"}
{"id":2,"name":"item 2"}
[
 {"id":1}
,{"id":2}
]
```

## 7. Налаштування сервера

Параметрів кілька сотень. Де їх змінюють:

| Рівень | Команда | Діє |
|---|---|---|
| файл | `postgresql.conf` | на всіх |
| сервер | `ALTER SYSTEM SET ...` | на всіх, пишеться в `postgresql.auto.conf` |
| база | `ALTER DATABASE shop SET ...` | нові сесії бази |
| роль | `ALTER ROLE api SET ...` | нові сесії ролі |
| сесія | `SET ...` | до кінця з'єднання |
| транзакція | `SET LOCAL ...` | до `COMMIT` |

```sql
SELECT name, setting, unit, context FROM pg_settings
WHERE name IN ('work_mem', 'max_connections', 'log_min_duration_statement', 'shared_buffers') ORDER BY name;
```

```text
            name            | setting | unit |  context
----------------------------+---------+------+------------
 log_min_duration_statement | -1      | ms   | superuser
 max_connections            | 100     |      | postmaster
 shared_buffers             | 16384   | 8kB  | postmaster
 work_mem                   | 4096    | kB   | user
(4 rows)
```

`context` показує, що потрібно для зміни: `user` — будь-коли; `superuser` — права; `sighup` — перечитати файл (`SELECT pg_reload_conf()`); `postmaster` — перезапуск.

```sql
BEGIN;
SET LOCAL statement_timeout = '50ms';
SELECT pg_sleep(1);
ROLLBACK;
SHOW statement_timeout;
```

```text
ERROR:  canceling statement due to statement timeout
 statement_timeout
-------------------
 0
(1 row)
```

Перші параметри, які варто змінити на своєму сервері:

| Параметр | Орієнтир |
|---|---|
| `shared_buffers` | чверть пам'яті |
| `effective_cache_size` | половина — три чверті; лише підказка планувальнику |
| `work_mem` | 16–64 МБ; пам'ятати про множення на кількість операцій |
| `maintenance_work_mem` | 512 МБ – 2 ГБ |
| `random_page_cost` | 1.1 для SSD |
| `max_wal_size` | 4–16 ГБ |
| `log_min_duration_statement` | `500ms` — журнал повільних запитів |
| `idle_in_transaction_session_timeout` | `1min` — рятує від забутих транзакцій |

## 8. Перша діагностика

### Не під'єднується

```bash
pg_isready -h localhost -p 5432
pg_isready -h localhost -p 5999
psql -X "postgresql://postgres@localhost:5999/shop" -c "SELECT 1" 2>&1 | head -2
psql -X "postgresql://postgres@localhost:5432/nope" -c "SELECT 1" 2>&1
psql -X "postgresql://ghost@localhost:5432/shop" -c "SELECT 1" 2>&1
```

```text
localhost:5432 - accepting connections
localhost:5999 - no response
psql: error: connection to server at "localhost" (::1), port 5999 failed: Connection refused
	Is the server running on that host and accepting TCP/IP connections?
psql: error: connection to server at "localhost" (::1), port 5432 failed: FATAL:  database "nope" does not exist
psql: error: connection to server at "localhost" (::1), port 5432 failed: FATAL:  role "ghost" does not exist
```

| Повідомлення | Причина |
|---|---|
| `Connection refused` | сервер не працює або інший порт |
| `could not translate host name` | хибне ім'я хоста |
| `timeout expired` | мережа, міжмережевий екран |
| `password authentication failed` | пароль або роль |
| `no pg_hba.conf entry for host` | правила доступу не дозволяють цю адресу |
| `database "x" does not exist` | адресу пройдено, база хибна |
| `sorry, too many clients already` | вичерпано `max_connections` |

### Усе зависло

```sql
SELECT pid, state, wait_event_type, left(query, 40) AS query
FROM pg_stat_activity
WHERE datname = current_database() AND pid = pg_backend_pid();
```

```text
  pid  | state  | wait_event_type |                  query
-------+--------+-----------------+------------------------------------------
 48340 | active |                 | SELECT pid, state, wait_event_type, left
(1 row)
```

Стани: `active` — працює; `idle` — чекає на команду; `idle in transaction` — **небезпечно**: транзакція відкрита, а застосунок мовчить.

- `pg_cancel_backend(pid)` — зупинити запит;
- `pg_terminate_backend(pid)` — розірвати з'єднання;
- `kill -9` — ніколи: сервер вважатиме пам'ять пошкодженою й перезапустить усі з'єднання.

## 9. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`\dt` — це SQL» | Команда клієнта; у коді застосунку не працює |
| «Скрипт повернув 0, отже виконався» | Без `ON_ERROR_STOP` помилки не змінюють коду |
| «`SET` діє назавжди» | До кінця сесії; далі — `ALTER ROLE` чи файл |
| «`localhost` і порожній хост однакові» | TCP і сокет, правила різні |
| «Таблиць немає — дані зникли» | Найчастіше це інша база або `search_path` |
| «`work_mem = 1GB` прискорить усе» | Помножиться на операції та з'єднання й вичерпає пам'ять |
| «`COPY` прочитає мій файл» | `COPY` читає файл на сервері; для свого — `\copy` |

## 10. Шпаргалка

| Потреба | Команда |
|---|---|
| Під'єднатися | `psql "postgresql://user@host/db"` |
| Опис таблиці | `\d name` |
| Значення в скрипт | `psql -XAt -c "..."` |
| Безпечний скрипт | `psql -X -v ON_ERROR_STOP=1 --single-transaction -f x.sql` |
| Імпорт CSV | `\copy t FROM 'f.csv' WITH (FORMAT csv, HEADER match)` |
| Хто під'єднаний | `SELECT * FROM pg_stat_activity` |
| Зупинити запит | `SELECT pg_cancel_backend(pid)` |
| Перечитати налаштування | `SELECT pg_reload_conf()` |
| Чи живий сервер | `pg_isready` |

---

## Задачі для закріплення

### Рівень 1. Підключення

**1.** Розберіть на частини: `postgresql://api:s3@db.local:6432/shop?sslmode=require`.

**2.** Як записати пароль `a/b@c` у рядку підключення?

**3.** Чому пароль не передають у команді `psql`?

**4.** Що таке `template1`?

**5.** Помилка `Connection refused` — що перевірити?

**6.** Помилка `no pg_hba.conf entry` — що перевірити?

**7.** Чим `pg_ctl stop -m fast` відрізняється від `immediate`?

**8.** Навіщо `application_name`?

**9.** Чому контейнер без тому — погана ідея?

**10.** Що означає запрошення `shop-#`?

### Рівень 2. psql

**11.** Покажіть усі таблиці з розмірами.

**12.** Перегляньте довідку з синтаксису `CREATE INDEX`.

**13.** Виведіть лише число замовлень, без рамок, з оболонки.

**14.** Збережіть кількість клієнтів у змінну `psql` і надрукуйте.

**15.** Зробіть так, щоб `NULL` було видно.

**16.** Чим `:x`, `:'x'` та `:"x"` різняться?

```sql
\set x name
SELECT :'x' AS literal, 1 AS :"x";
```

**17.** Виведіть рядок стовпчиком лише для одного запиту.

**18.** Як дізнатися, який SQL виконує `\dt`?

**19.** Повторюйте запит щосекунди.

**20.** Створіть одним запитом три таблиці `log_1`, `log_2`, `log_3`.

### Рівень 3. Скрипти й дані

**21.** Скрипт має зупинитися на першій помилці й нічого не змінити. Параметри?

**22.** Завантажте CSV із крапкою з комою як роздільником.

**23.** Вивантажте результат запиту в CSV із заголовком.

**24.** Завантажте файл, у якому деякі рядки мають хибне число, пропустивши їх.

**25.** Що виведе `echo $?`?

```bash
psql -Xq -c "SELECT 1/0" 2>/dev/null; echo $?
echo "SELECT 1/0;" | psql -Xq 2>/dev/null; echo $?
echo "SELECT 1/0;" | psql -Xq -v ON_ERROR_STOP=1 2>/dev/null; echo $?
```

**26.** Передайте в скрипт параметр із командного рядка безпечно.

**27.** Скопіюйте таблицю з однієї бази в іншу одним рядком.

**28.** Порівняйте порожнє поле та `""` у CSV.

**29.** Очікуйте готовності сервера в скрипті.

**30.** Вивантажте рядки як JSON по одному на рядок.

### Рівень 4. Налаштування

**31.** Які параметри змінено порівняно з типовими?

**32.** Задайте `statement_timeout` 5 секунд лише для ролі `api`.

**33.** Що потрібно, щоб змінити `shared_buffers`?

**34.** Скасуйте зміну, зроблену `ALTER SYSTEM`.

**35.** Що виведе запит?

```sql
SET work_mem = '10MB';
BEGIN;
SET LOCAL work_mem = '20MB';
SHOW work_mem;
COMMIT;
SHOW work_mem;
RESET work_mem;
SHOW work_mem;
```

**36.** Звідки взялося поточне значення параметра?

**37.** Збільшіть `work_mem` для одного важкого звіту.

**38.** Чим небезпечний `work_mem = '512MB'` для 200 з'єднань?

**39.** Де лежать файл налаштувань і каталог даних?

**40.** Як увімкнути журнал запитів, довших за секунду, без перезапуску?

### Рівень 5. Діагностика

**41.** Знайдіть з'єднання, що тримають транзакцію понад хвилину.

**42.** Покажіть скасування запиту з іншої сесії.

**43.** Знайдіть, скільки з'єднань зайнято кожним застосунком.

**44.** `too many clients already`. План дій?

**45.** Застосунок каже «таблиці немає», а в `psql` вона є. Причини?

**46.** Під'єднання триває 5 секунд, а запити швидкі. Де шукати?

**47.** Як під'єднатися до бази, доступної лише з сервера через SSH?

**48.** Дізнайтеся, коли запущено сервер.

**49.** Забезпечте, щоб забута транзакція закривалася сама.

**50.** Складіть `~/.psqlrc`, який змінює запрошення для робочої бази.

### Відповіді

**1.** Користувач `api`, пароль `s3`, хост `db.local`, порт 6432 (схоже на PgBouncer), база `shop`, з'єднання шифроване без перевірки сертифіката.

**2.** `a%2Fb%40c`.

**3.** Його видно у списку процесів та в історії оболонки. Краще `~/.pgpass` або `PGPASSWORD` зі сховища секретів.

**4.** Зразок: `CREATE DATABASE` копіює його. Розширення, додане в `template1`, буде в усіх нових базах.

**5.** Чи працює сервер, порт, `listen_addresses`: за замовчуванням сервер слухає лише `localhost`.

**6.** Рядок у `pg_hba.conf` для цієї адреси, бази та ролі, потім `pg_reload_conf()`.

**7.** `fast` скасовує транзакції й закриває файли чисто; `immediate` кидає все, і наступний запуск відтворює журнал.

**8.** Видно, який сервіс тримає з'єднання чи виконує повільний запит.

**9.** Видалення контейнера видалить базу.

**10.** Команда не закінчена: бракує `;`.

**11.** `\dt+`.

**12.** `\h CREATE INDEX`.

**13.**

```bash
psql -XAt -c "SELECT count(*) FROM generate_series(1, 3)"
```

```text
3
```

**14.**

```sql
SELECT count(*) AS customers FROM customers \gset
\echo :customers
```

```text
2
```

**15.** `\pset null '·'`.

**16.** `:x` — підставити як є, `:'x'` — рядок із екрануванням, `:"x"` — ідентифікатор.

```text
 literal | name
---------+------
 name    |    1
(1 row)
```

**17.** Закінчити запит `\gx` замість `;`:

```sql
SELECT * FROM orders WHERE id = 1 \gx
```

```text
-[ RECORD 1 ]------
id          | 1
customer_id | 1
total       | 40.00
```

**18.** `psql -E` або `\set ECHO_HIDDEN on`.

**19.** `SELECT count(*) FROM orders \watch 1`.

**20.**

```sql
SELECT format('CREATE TABLE log_%s (id int)', g) FROM generate_series(1, 3) g \gexec
\dt
```

```text
          List of tables
 Schema | Name  | Type  |  Owner
--------+-------+-------+----------
 public | log_1 | table | postgres
 public | log_2 | table | postgres
 public | log_3 | table | postgres
(3 rows)
```

**21.** `psql -X -v ON_ERROR_STOP=1 --single-transaction -f script.sql`.

**22.** `\copy t FROM 'f.csv' WITH (FORMAT csv, HEADER, DELIMITER ';')`.

**23.** `\copy (SELECT ...) TO 'out.csv' WITH (FORMAT csv, HEADER)`, або `psql --csv -c "..." > out.csv`.

**24.**

```bash
printf '1\ntwo\n3\n' > n.csv
psql -X -c "CREATE TABLE n (v int)" -c "\copy n FROM 'n.csv' WITH (FORMAT csv, ON_ERROR ignore)" -c "SELECT * FROM n"
```

```text
CREATE TABLE
NOTICE:  1 row was skipped due to data type incompatibility
COPY 2
 v
---
 1
 3
(2 rows)
```

**25.** З `-c` помилка дає 1; зі скрипта — 0, а з `ON_ERROR_STOP` — 3.

```text
1
0
3
```

**26.**

```bash
echo "SELECT upper(:'who');" | psql -XAt -v who="O'Brien"
```

```text
O'BRIEN
```

`:'who'` сам екранує лапку.

**27.** `pg_dump -t orders src | psql -X -v ON_ERROR_STOP=1 dst`.

**28.** Без лапок — `NULL`, з лапками — порожній рядок; змінюється параметром `NULL ''` чи `FORCE_NULL`.

**29.** `until pg_isready -q -h db; do sleep 1; done` — з обмеженням кількості спроб.

**30.** `COPY (...) TO STDOUT WITH (FORMAT json)` у версії 19; раніше — `SELECT row_to_json(t) FROM t` з `-At`.

**31.** `SELECT name, setting, source FROM pg_settings WHERE source NOT IN ('default', 'override')`; у `psql` — `\dconfig`.

**32.**

```sql
CREATE ROLE api LOGIN;
ALTER ROLE api SET statement_timeout = '5s';
\c shop api
SHOW statement_timeout;
```

```text
 statement_timeout
-------------------
 5s
(1 row)
```

**33.** Змінити файл або `ALTER SYSTEM` і перезапустити сервер.

**34.** `ALTER SYSTEM RESET work_mem; SELECT pg_reload_conf();`.

**35.**

```text
 work_mem
----------
 20MB
(1 row)

 work_mem
----------
 10MB
(1 row)

 work_mem
----------
 4MB
(1 row)
```

**36.** `SELECT source, sourcefile, sourceline FROM pg_settings WHERE name = 'work_mem'`.

**37.** `BEGIN; SET LOCAL work_mem = '256MB'; ...звіт...; COMMIT;`.

**38.** Кілька сортувань у кожному запиті: 200 × 3 × 512 МБ — сотні гігабайтів; операційна система вб'є процеси.

**39.** `SHOW config_file; SHOW data_directory;`.

**40.** `ALTER SYSTEM SET log_min_duration_statement = '1s'; SELECT pg_reload_conf();`.

**41.** `SELECT pid, now() - xact_start AS age, state, query FROM pg_stat_activity WHERE xact_start < now() - interval '1 minute' ORDER BY age DESC`.

**42.**

```bash
PGAPPNAME=victim psql -Xq -c "SELECT pg_sleep(30)" &
sleep 0.5
psql -XAt -c "SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE application_name = 'victim'"
wait
```

```text
t
ERROR:  canceling statement due to user request
```

**43.** `SELECT application_name, state, count(*) FROM pg_stat_activity WHERE backend_type = 'client backend' GROUP BY 1, 2 ORDER BY 3 DESC`.

**44.** Під'єднатися суперкористувачем (для нього є запас `superuser_reserved_connections`) → знайти, хто тримає з'єднання → закрити зайві `idle` → виправити витік або розмір пулів → поставити PgBouncer. Просто підняти ліміт — лише відкласти проблему.

**45.** Інша база, інший `search_path`, регістр в імені, роль без прав на схему, репліка з відставанням.

**46.** Визначення імені хоста (DNS), TLS, автентифікація через зовнішню службу. Порівняти під'єднання за IP; для застосунку — тримати пул.

**47.** `ssh -L 5433:localhost:5432 user@server`, потім `psql -h localhost -p 5433`.

**48.** `SELECT pg_postmaster_start_time();`.

**49.** `idle_in_transaction_session_timeout = '1min'` для ролі застосунку.

**50.** Запрошення з назвою хоста й бази та станом транзакції: `\set PROMPT1 '%[%033[1;31m%]%M %/%[%033[0m%]%R%x%# '`. Червоний колір робочої бази рятує від `DELETE` не в тому вікні.
