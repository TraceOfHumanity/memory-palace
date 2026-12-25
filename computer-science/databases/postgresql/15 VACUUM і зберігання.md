# VACUUM і зберігання

Кожен `UPDATE` лишає по собі стару версію рядка. Без прибирання таблиці ростуть, індекси пухнуть, а лічильник транзакцій наближається до межі. Ця нотатка пояснює, як дані лежать на сторінках, що робить `VACUUM`, як налаштувати autovacuum, коли потрібне повне перебудування і що таке TOAST, HOT та fillfactor.

Пов'язані нотатки: [[14 Транзакції, MVCC і блокування|Транзакції, MVCC і блокування]], [[12 Індекси|Індекси]], [[18 Партиціонування|Партиціонування]], [[22 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти VACUUM

### Прибиральник у бібліотеці

Старі видання лежать на полицях, доки хтось може їх читати. Прибиральник забирає лише ті, які вже ніхто не попросить, і полиця знову вільна. Сама шафа меншою не стає.

### Збирач сміття

Як у мовах програмування: об'єкт прибирають, коли на нього немає посилань. «Посилання» тут — знімки активних транзакцій.

### Каталог вільних місць

`VACUUM` складає карту: де є простір для нових рядків і які сторінки повністю видимі всім. Без карт вставки й Index Only Scan працюють гірше.

### Обнулення одометра

Номери транзакцій скінченні — близько чотирьох мільярдів по колу. `VACUUM` позначає давні рядки «дійсними завжди», щоб старі номери можна було вжити знову.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE t (id int PRIMARY KEY, v int, pad text) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT g, 0, repeat('x', 100) FROM generate_series(1, 20000) g;
SELECT pg_relation_size('t') AS size0 \gset
UPDATE t SET v = v + 1;
SELECT round(pg_relation_size('t')::numeric / :size0, 1) AS after_update;
VACUUM t;
SELECT round(pg_relation_size('t')::numeric / :size0, 1) AS after_vacuum;
UPDATE t SET v = v + 1;
SELECT round(pg_relation_size('t')::numeric / :size0, 1) AS second_update;
VACUUM FULL t;
SELECT round(pg_relation_size('t')::numeric / :size0, 1) AS after_full;
```

```text
 after_update
--------------
          2.0
(1 row)

 after_vacuum
--------------
          2.0
(1 row)

 second_update
---------------
           2.0
(1 row)

 after_full
------------
        1.0
(1 row)
```

1. **Бібліотека**: після прибирання файл не зменшився, але полиці вільні.
2. **Збирач сміття**: старі версії вже нікому не потрібні.
3. **Каталог**: друге оновлення зайняло звільнені місця, і таблиця не виросла.
4. **Одометр**: заразом позначено давні рядки.

## 2. Сторінки і рядки

Таблиця — файл зі сторінок по 8 КБ, поділений на частини по 1 ГБ. На сторінці: заголовок, масив указівників, вільне місце, рядки з кінця. Адреса рядка `ctid` = (сторінка, номер указівника).

```sql
CREATE EXTENSION pageinspect;
CREATE TABLE p (id int, v text) WITH (autovacuum_enabled = off);
INSERT INTO p VALUES (1, 'a'), (2, 'b');
UPDATE p SET v = 'A' WHERE id = 1;
DELETE FROM p WHERE id = 2;
SELECT lp, t_ctid, t_xmax <> 0 AS dead, lp_len FROM heap_page_items(get_raw_page('p', 0));
SELECT ctid, * FROM p;
```

```text
 lp | t_ctid | dead | lp_len
----+--------+------+--------
  1 | (0,3)  | t    |     30
  2 | (0,2)  | t    |     30
  3 | (0,3)  | f    |     30
(3 rows)

 ctid  | id | v
-------+----+---
 (0,3) |  1 | A
(1 row)
```

Три фізичні версії, одна видима. `t_ctid` старої версії показує на новішу.

Кожен рядок має щонайменше 23 байти заголовка (24 з вирівнюванням) та 4 байти вказівника: таблиця з мільярда рядків по одному `int` займе понад 30 ГБ.

## 3. Що робить VACUUM

1. Знаходить версії, невидимі жодній транзакції.
2. Прибирає посилання на них з усіх індексів.
3. Позначає місце вільним (**карта вільного простору**).
4. Позначає повністю видимі сторінки (**карта видимості**).
5. Заморожує давні рядки.
6. Віддає системі порожні сторінки в кінці файлу, якщо вдасться.

```sql
CREATE EXTENSION pgstattuple;
CREATE TABLE t (id int PRIMARY KEY, v int) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT g, 0 FROM generate_series(1, 10000) g;
DELETE FROM t WHERE id % 2 = 0;
SELECT tuple_count, dead_tuple_count, round(free_percent) AS free_pct FROM pgstattuple('t');
VACUUM t;
SELECT tuple_count, dead_tuple_count, round(free_percent) AS free_pct FROM pgstattuple('t');
```

```text
 tuple_count | dead_tuple_count | free_pct
-------------+------------------+----------
        5000 |             5000 |        2
(1 row)

 tuple_count | dead_tuple_count | free_pct
-------------+------------------+----------
        5000 |                0 |       46
(1 row)
```

| Команда | Блокує | Повертає місце диску |
|---|---|---|
| `VACUUM` | нікого | зазвичай ні |
| `VACUUM FULL` | усіх, навіть читання | так |
| `REPACK` | усіх | так |
| `REPACK (CONCURRENTLY)` | лише на мить наприкінці | так |

## 4. Чому не прибирається

`VACUUM` не чіпає версій, які ще може побачити **найстаріша** транзакція сервера:

```text
A=> CREATE TABLE t (id int) WITH (autovacuum_enabled = off);
A   CREATE TABLE
A=> INSERT INTO t SELECT generate_series(1, 1000);
A   INSERT 0 1000
B=> BEGIN ISOLATION LEVEL REPEATABLE READ;
B   BEGIN
B=> SELECT count(*) FROM t;
B    count
B   -------
B     1000
B   (1 row)
A=> DELETE FROM t;
A   DELETE 1000
A=> VACUUM t;
A   VACUUM
A=> CREATE EXTENSION pgstattuple;
A   CREATE EXTENSION
A=> SELECT dead_tuple_count FROM pgstattuple('t');
A    dead_tuple_count
A   ------------------
A                1000
A   (1 row)
B=> COMMIT;
B   COMMIT
A=> VACUUM t;
A   VACUUM
A=> SELECT dead_tuple_count FROM pgstattuple('t');
A    dead_tuple_count
A   ------------------
A                   0
A   (1 row)
```

Хто тримає прибирання:

- довга або забута транзакція (`backend_xmin` у `pg_stat_activity`);
- покинутий слот реплікації (`pg_replication_slots`);
- підготовлена транзакція (`pg_prepared_xacts`);
- репліка з `hot_standby_feedback` і довгим запитом.

## 5. Autovacuum

Процес сам обходить таблиці. Умова запуску:

```text
мертвих рядків > autovacuum_vacuum_threshold (50) + autovacuum_vacuum_scale_factor (0.2) × рядків
```

20% від мільярда — 200 мільйонів мертвих рядків до першого прибирання. Для великих таблиць частку зменшують:

```sql
CREATE TABLE big_table (id bigint);
ALTER TABLE big_table SET (autovacuum_vacuum_scale_factor = 0.01, autovacuum_vacuum_threshold = 1000, autovacuum_analyze_scale_factor = 0.02);
SELECT reloptions FROM pg_class WHERE relname = 'big_table';
```

```text
                                                 reloptions
-------------------------------------------------------------------------------------------------------------
 {autovacuum_vacuum_scale_factor=0.01,autovacuum_vacuum_threshold=1000,autovacuum_analyze_scale_factor=0.02}
(1 row)
```

З версії 18 є ще й верхня межа `autovacuum_vacuum_max_threshold` (100 млн рядків).

| Параметр | Порада |
|---|---|
| `autovacuum_max_workers` | 3–6 |
| `autovacuum_vacuum_cost_limit` | 1000–2000 на SSD: типові 200 надто обережні |
| `autovacuum_naptime` | 15–60 с |
| `maintenance_work_mem` | 1 ГБ |
| `log_autovacuum_min_duration` | `1min` — бачити довгі |

**Ніколи не вимикайте autovacuum.** Якщо він заважає, причина — що він працює рідко й багато; хай працює часто й потроху.

Стан таблиць:

```sql
CREATE TABLE t (id int) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT generate_series(1, 1000);
DELETE FROM t WHERE id <= 300;
SELECT pg_stat_force_next_flush();
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum IS NULL AS never_vacuumed FROM pg_stat_user_tables;
```

```text
 pg_stat_force_next_flush
--------------------------

(1 row)

 relname | n_live_tup | n_dead_tup | never_vacuumed
---------+------------+------------+----------------
 t       |        700 |        300 | t
(1 row)
```

## 6. Роздуття і перебудова

Роздуття — порожнє місце, якого більше, ніж потрібно для нових рядків. Трохи (20–30%) — нормально. Запити читають порожні сторінки, кеш заповнюється повітрям.

```sql
CREATE EXTENSION pgstattuple;
CREATE TABLE t (id int PRIMARY KEY, pad text) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT g, repeat('x', 100) FROM generate_series(1, 50000) g;
DELETE FROM t WHERE id % 10 <> 0;
VACUUM t;
SELECT round(free_percent) AS free_pct, pg_size_pretty(pg_relation_size('t')) FROM pgstattuple('t');
REPACK t;
SELECT round(free_percent) AS free_pct, pg_size_pretty(pg_relation_size('t')) FROM pgstattuple('t');
```

```text
 free_pct | pg_size_pretty
----------+----------------
       87 | 6904 kB
(1 row)

 free_pct | pg_size_pretty
----------+----------------
        1 | 696 kB
(1 row)
```

- `REPACK` з'явився у версії 19 і замінює `VACUUM FULL` та `CLUSTER`; `REPACK t USING INDEX i` ще й упорядковує рядки за індексом.
- `REPACK (CONCURRENTLY)` не блокує роботи, але потребує вільного місця на другу копію та вільного слота реплікації.
- У старших версіях — розширення `pg_repack`.
- Лише індекси: `REINDEX INDEX CONCURRENTLY`.

## 7. HOT і fillfactor

Звичайне оновлення додає запис у **кожен** індекс, бо рядок переїхав. **HOT-оновлення** обходить це, якщо:

1. не змінився жоден індексований стовпець;
2. на тій самій сторінці є місце.

```sql
CREATE TABLE packed (id int PRIMARY KEY, n int, pad text) WITH (autovacuum_enabled = off);
CREATE TABLE roomy (id int PRIMARY KEY, n int, pad text) WITH (autovacuum_enabled = off, fillfactor = 50);
INSERT INTO packed SELECT g, 0, repeat('x', 100) FROM generate_series(1, 5000) g;
INSERT INTO roomy SELECT * FROM packed;
UPDATE packed SET n = 1; UPDATE roomy SET n = 1;
SELECT pg_stat_force_next_flush();
SELECT relname, n_tup_upd, round(100.0 * n_tup_hot_upd / n_tup_upd) AS hot_pct FROM pg_stat_user_tables ORDER BY 1;
CREATE INDEX ON roomy (n);
VACUUM roomy;
UPDATE roomy SET n = 2;
SELECT pg_stat_force_next_flush();
SELECT relname, n_tup_upd, round(100.0 * n_tup_hot_upd / n_tup_upd) AS hot_pct FROM pg_stat_user_tables WHERE relname = 'roomy';
```

```text
 pg_stat_force_next_flush
--------------------------

(1 row)

 relname | n_tup_upd | hot_pct
---------+-----------+---------
 packed  |      5000 |       0
 roomy   |      5000 |     100
(2 rows)

 pg_stat_force_next_flush
--------------------------

(1 row)

 relname | n_tup_upd | hot_pct
---------+-----------+---------
 roomy   |     10000 |      50
(1 row)
```

- `fillfactor = 50` лишив половину сторінки для майбутніх версій. На практиці для часто оновлюваних таблиць — 70–90.
- Індекс за `n` вбив HOT: друге оновлення не дало жодного нового. Ще одна причина не індексувати мінливе без потреби.

## 8. TOAST: великі значення

Рядок не може перевищити сторінку. Довгі значення (рядок понад ~2 КБ) стискаються, а якщо не досить — виносяться в окрему таблицю TOAST частинами.

```sql
CREATE TABLE docs (id int, body text);
INSERT INTO docs SELECT 1, repeat('abc', 100000);
INSERT INTO docs SELECT 2, string_agg(md5(g::text), '') FROM generate_series(1, 10000) g;
SELECT id, length(body), pg_column_size(body) AS stored, pg_column_compression(body) AS method FROM docs;
SELECT pg_relation_size('docs') AS main, pg_table_size('docs') > 200000 AS with_toast_is_bigger;
```

```text
 id | length | stored | method
----+--------+--------+--------
  1 | 300000 |   1197 | lz4
  2 | 320000 | 320000 |
(2 rows)

 main | with_toast_is_bigger
------+----------------------
 8192 | t
(1 row)
```

- Запит без стовпця `body` великих значень не читає — ще одна причина не писати `SELECT *`.
- Оновлення інших стовпців не копіює TOAST; зміна частини великого значення переписує його цілком.
- Типове стиснення у версії 19 — `lz4`.

## 9. Переповнення лічильника транзакцій

Номер транзакції — 32 біти. Рядок, старший за два мільярди транзакцій, раптом став би «майбутнім». Тому давні рядки **заморожують**.

```sql
SELECT datname, age(datfrozenxid) < 200000000 AS healthy FROM pg_database WHERE datname = 'shop';
SHOW autovacuum_freeze_max_age;
```

```text
 datname | healthy
---------+---------
 shop    | t
(1 row)

 autovacuum_freeze_max_age
---------------------------
 200000000
(1 row)
```

| Вік | Що відбувається |
|---|---|
| 200 млн | примусовий autovacuum, навіть якщо вимкнений |
| 1.6 млрд | аварійний режим без обмежень швидкості |
| ~2.1 млрд | сервер відмовляється видавати нові номери: запис стоїть |

До катастрофи доходять бази, де місяцями щось тримало прибирання. Стежте за `max(age(datfrozenxid))`, тривога — з 500 млн.

## 10. Куди поділося місце

```sql
CREATE TABLE t (id int PRIMARY KEY, v text);
INSERT INTO t SELECT g, md5(g::text) FROM generate_series(1, 20000) g;
CREATE INDEX ON t (v);
SELECT pg_size_pretty(pg_relation_size('t')) AS "table", pg_size_pretty(pg_indexes_size('t')) AS indexes, pg_size_pretty(pg_total_relation_size('t')) AS total;
SELECT c.relname, c.relkind, pg_size_pretty(pg_relation_size(c.oid)) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' ORDER BY pg_relation_size(c.oid) DESC;
```

```text
  table  | indexes |  total
---------+---------+---------
 1336 kB | 1632 kB | 3000 kB
(1 row)

 relname | relkind | pg_size_pretty
---------+---------+----------------
 t       | r       | 1336 kB
 t_v_idx | i       | 1176 kB
 t_pkey  | i       | 456 kB
(3 rows)
```

Поза таблицями місце з'їдають: WAL через покинутий слот, тимчасові файли, журнал сервера, старі копії.

## 11. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`VACUUM` зменшує файл» | Звільняє місце всередині; файл — лише `REPACK` чи `VACUUM FULL` |
| «`VACUUM FULL` — регулярне обслуговування» | Блокує таблицю; крайній захід |
| «Autovacuum заважає, вимкну» | Далі — роздуття й аварія з номерами |
| «`DELETE` прискорить запити» | До прибирання мертві рядки теж читаються |
| «Роздуття — завжди погано» | 20–30% вільного корисні для HOT |
| «`VACUUM` оновлює статистику» | Це `ANALYZE`; разом — `VACUUM ANALYZE` |
| «Читальна транзакція нікому не заважає» | Зупиняє прибирання всієї бази |
| «`TRUNCATE` — швидкий `DELETE`» | Замінює файл: місце вільне одразу, мертвих рядків немає |

## 12. Шпаргалка

| Потреба | Команда |
|---|---|
| Прибрати й оновити статистику | `VACUUM (ANALYZE, VERBOSE) t` |
| Повернути диск без простою | `REPACK (CONCURRENTLY) t` |
| Мертві рядки | `n_dead_tup` у `pg_stat_user_tables` |
| Точна міра | `pgstattuple('t')` |
| Хто тримає | `ORDER BY age(backend_xmin) DESC` у `pg_stat_activity` |
| Частіше для великої | `autovacuum_vacuum_scale_factor = 0.01` |
| Місце для HOT | `fillfactor = 80` |
| Розміри | `pg_total_relation_size('t')` |
| Вік номерів | `age(datfrozenxid)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Звідки беруться мертві рядки?

**2.** Чому файл після `DELETE` не зменшується?

**3.** Чим `VACUUM` відрізняється від `VACUUM FULL`?

**4.** Що таке карта видимості та кому вона потрібна?

**5.** Розмір сторінки?

**6.** Що означає `ctid = (3, 7)`?

**7.** Коли запускається autovacuum?

**8.** Що таке TOAST?

**9.** Навіщо заморожувати рядки?

**10.** Що робить `fillfactor`?

### Рівень 2. Передбачте

**11.**

```sql
CREATE TABLE t (id int) WITH (autovacuum_enabled = off);
INSERT INTO t VALUES (1), (2), (3);
DELETE FROM t WHERE id = 2; VACUUM t;
INSERT INTO t VALUES (4);
SELECT ctid, id FROM t;
```

**12.**

```sql
CREATE TABLE t (id int) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT generate_series(1, 10000);
DELETE FROM t WHERE id > 5000; VACUUM t;
SELECT pg_relation_size('t') / 8192 AS pages;
```

**13.**

```sql
CREATE TABLE t (id int) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT generate_series(1, 10000);
DELETE FROM t WHERE id <= 5000; VACUUM t;
SELECT pg_relation_size('t') / 8192 AS pages;
```

**14.**

```sql
CREATE TABLE t (id int);
INSERT INTO t SELECT generate_series(1, 10000);
TRUNCATE t;
SELECT pg_relation_size('t');
```

**15.**

```sql
CREATE TABLE t (id int) WITH (autovacuum_enabled = off);
BEGIN;
INSERT INTO t SELECT generate_series(1, 10000);
ROLLBACK;
SELECT count(*), pg_relation_size('t') > 0 AS has_pages FROM t;
```

**16.**

```sql
BEGIN;
VACUUM;
ROLLBACK;
```

**17.**

```sql
CREATE TABLE t (a int, b int); CREATE INDEX ON t (a);
INSERT INTO t VALUES (1, 1);
UPDATE t SET b = 2; UPDATE t SET a = 2;
SELECT pg_stat_force_next_flush();
SELECT n_tup_upd, n_tup_hot_upd FROM pg_stat_user_tables WHERE relname = 't';
```

**18.**

```sql
CREATE TABLE t (s text); INSERT INTO t VALUES (repeat('a', 1000000));
SELECT octet_length(s), pg_column_size(s) < 10000 AS small FROM t;
```

**19.**

```sql
CREATE TABLE t (id int PRIMARY KEY) WITH (autovacuum_enabled = off);
INSERT INTO t SELECT generate_series(1, 10000);
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT id FROM t WHERE id = 5;
VACUUM t;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT id FROM t WHERE id = 5;
```

**20.**

```sql
CREATE TABLE t (id int, pad text); INSERT INTO t SELECT (g * 7) % 1000, repeat('x', 200) FROM generate_series(1, 1000) g;
CREATE INDEX i ON t (id);
REPACK t USING INDEX i;
SELECT id FROM t LIMIT 3;
```

### Рівень 3. Запити

**21.** Топ-10 таблиць за розміром з індексами.

**22.** Таблиці з часткою мертвих рядків понад 20%.

**23.** Найстаріша транзакція та її запит.

**24.** Таблиці, яких autovacuum не торкався тиждень.

**25.** Вік найстаріших незаморожених таблиць.

**26.** Частка HOT-оновлень за таблицями.

**27.** Хід поточного `VACUUM`.

**28.** Налаштуйте autovacuum для таблиці на 500 млн рядків.

**29.** Скільки рядків уміщується на сторінці?

**30.** Скільки місця займає TOAST таблиці?

### Рівень 4. Діагноз

**31.** Таблиця з 1000 рядків займає 4 ГБ.

**32.** `VACUUM` каже: `10000000 dead tuples cannot be removed yet`.

**33.** Autovacuum працює безперервно, а мертвих рядків більшає.

**34.** Диск переповнений, таблиці малі.

**35.** `VACUUM FULL` поставив сайт. Що замість нього?

**36.** Щоночі `DELETE` 30 млн рядків, зранку все повільно.

**37.** Index Only Scan з великим `Heap Fetches` на таблиці, у яку лише вставляють.

**38.** Попередження про `wraparound`. План?

**39.** Оновлення одного лічильника роздуло таблицю користувачів.

**40.** Індекс удвічі більший за таблицю.

### Рівень 5. Рішення

**41.** Чи запускати `VACUUM` у cron?

**42.** Черга на таблиці: 5 млн задач на добу. Налаштування?

**43.** Зберігати файли в `bytea`?

**44.** Як спланувати `REPACK (CONCURRENTLY)` таблиці на 400 ГБ?

**45.** Коли `fillfactor` менший за 100 шкодить?

**46.** Оновлення масово кожного рядка раз на годину. Альтернатива?

**47.** Чому розділи полегшують прибирання?

**48.** Які тривоги потрібні для цієї теми?

**49.** Чи потрібен `VACUUM` тимчасовій таблиці?

**50.** Поясніть, чому PostgreSQL обрав версії в таблиці, а не окремий журнал скасування.

### Відповіді

**1.** З `UPDATE`, `DELETE` і скасованих транзакцій.

**2.** Рядок лише позначено; навіть після прибирання місце лишається в таблиці для нових рядків.

**3.** Перший позначає місце вільним, нікого не блокуючи; другий переписує таблицю в новий файл під повним блокуванням.

**4.** Перелік сторінок, усі рядки яких видимі кожному: Index Only Scan не ходить у таблицю, `VACUUM` пропускає такі сторінки.

**5.** 8 КБ.

**6.** Сьомий указівник четвертої сторінки: нумерація сторінок з нуля.

**7.** Коли мертвих понад поріг плюс частка; також за кількістю вставок і за віком номерів.

**8.** Окреме сховище для великих значень, стиснених і поділених на частини.

**9.** Щоб давні рядки лишалися видимими після повторного використання номерів транзакцій.

**10.** Лишає частину кожної сторінки вільною для майбутніх версій.

**11.** Новий рядок зайняв звільнене місце.

```text
 ctid  | id
-------+----
 (0,1) |  1
 (0,2) |  4
 (0,3) |  3
(3 rows)
```

**12.** Порожні сторінки були в кінці, тож файл підрізано.

```text
 pages
-------
    23
(1 row)
```

**13.** Порожні — на початку: файл лишився повним.

```text
 pages
-------
    45
(1 row)
```

**14.** Новий порожній файл.

```text
 pg_relation_size
------------------
                0
(1 row)
```

**15.** Скасовані рядки фізично є.

```text
 count | has_pages
-------+-----------
     0 | t
(1 row)
```

**16.**

```text
ERROR:  VACUUM cannot run inside a transaction block
```

**17.** Друге змінило індексований стовпець.

```text
 pg_stat_force_next_flush
--------------------------

(1 row)

 n_tup_upd | n_tup_hot_upd
-----------+---------------
         2 |             1
(1 row)
```

**18.** Повтори добре стискаються.

```text
 octet_length | small
--------------+-------
      1000000 | t
(1 row)
```

**19.** Без карти видимості довелося перевірити таблицю.

```text
                          QUERY PLAN
--------------------------------------------------------------
 Index Only Scan using t_pkey on t (actual rows=1.00 loops=1)
   Index Cond: (id = 5)
   Heap Fetches: 1
   Index Searches: 1
(4 rows)

                          QUERY PLAN
--------------------------------------------------------------
 Index Only Scan using t_pkey on t (actual rows=1.00 loops=1)
   Index Cond: (id = 5)
   Heap Fetches: 0
   Index Searches: 1
(4 rows)
```

**20.** Рядки переписано в порядку індексу; надалі порядок не підтримується.

```text
 id
----
  0
  1
  2
(3 rows)
```

**21.** `SELECT relid::regclass, pg_size_pretty(pg_total_relation_size(relid)) FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 10`.

**22.** `WHERE n_dead_tup > 0.2 * (n_live_tup + 1) AND n_dead_tup > 1000`.

**23.** `SELECT pid, state, age(backend_xmin), xact_start, query FROM pg_stat_activity WHERE backend_xmin IS NOT NULL ORDER BY age(backend_xmin) DESC LIMIT 1`.

**24.** `WHERE coalesce(last_autovacuum, '-infinity') < now() - interval '7 days' AND n_dead_tup > 0`.

**25.** `SELECT oid::regclass, age(relfrozenxid) FROM pg_class WHERE relkind IN ('r', 't', 'm') ORDER BY 2 DESC LIMIT 10`.

**26.** `round(100.0 * n_tup_hot_upd / nullif(n_tup_upd, 0), 1)`.

**27.** `SELECT * FROM pg_stat_progress_vacuum`.

**28.** `scale_factor = 0.005–0.01`, вищий `cost_limit`, достатньо `maintenance_work_mem`.

**29.** `SELECT count(*) FILTER (WHERE (ctid::text::point)[0] = 0) FROM t`, або `reltuples / relpages` з `pg_class`.

**30.** `SELECT pg_size_pretty(pg_total_relation_size(reltoastrelid)) FROM pg_class WHERE oid = 't'::regclass`.

**31.** Роздуття: масово оновлювали чи видаляли за заблокованого прибирання. `REPACK`, потім знайти причину.

**32.** Їх ще може бачити стара транзакція, слот або репліка: знайти за `backend_xmin` та `pg_replication_slots`.

**33.** Не встигає через обмеження швидкості чи замало пам'яті: підняти `cost_limit`, працівників, `maintenance_work_mem`; менше індексів. Або прибирання щось тримає.

**34.** `pg_wal`: покинутий слот, збій архівування, великий `wal_keep_size`. Далі — тимчасові файли й журнали.

**35.** `REPACK (CONCURRENTLY)` або `pg_repack`.

**36.** Мертві рядки ще не прибрано, статистика й кеш застарілі. Розділи за датою і `DROP`; або порції та `VACUUM ANALYZE` одразу після.

**37.** Таблицю давно не обробляв `VACUUM`: налаштувати `autovacuum_vacuum_insert_scale_factor`.

**38.** Знайти найстаріші бази й таблиці → прибрати те, що тримає (транзакції, слоти) → `VACUUM (FREEZE, VERBOSE)` найстаріших, з `INDEX_CLEANUP off` для швидкості → підняти пам'ять і обмеження → надалі тривога.

**39.** Кожен приріст копіює весь широкий рядок. Винести лічильник в окрему вузьку таблицю.

**40.** Часті оновлення, випадкові ключі або забагато стовпців. `REINDEX CONCURRENTLY`, переглянути потребу.

**41.** Зазвичай ні. Доречно після великих нічних змін для конкретних таблиць.

**42.** `scale_factor = 0`, `threshold = 5000`, `fillfactor = 70`, частковий індекс готових; або розділи за днем і видалення цілих.

**43.** Малі (до сотень КБ) — можна: транзакційність і спільна копія. Великі — в об'єктне сховище, у базі посилання: інакше ростуть копії, журнал, кеш.

**44.** Вільне місце понад 400 ГБ плюс журнал; вільний слот; поза піком; стежити за `pg_stat_progress_repack` і відставанням реплік; обмежити `lock_timeout` для фінального кроку.

**45.** Таблицю майже не оновлюють: більше сторінок, повільніше читання.

**46.** Зберігати мінливе окремо; обчислювати при читанні; писати нову таблицю й міняти місцями.

**47.** Кожен розділ прибирається окремо й паралельно; старі незмінні заморожуються один раз; видалення — миттєве.

**48.** Вік номерів понад 500 млн; найстаріша транзакція понад 30 хвилин; неактивний слот; частка мертвих; місце на диску; час останнього autovacuum великих таблиць.

**49.** Autovacuum її не бачить. Зазвичай досить `ANALYZE`; за багатьох оновлень — `VACUUM` вручну.

**50.** Скасування миттєве, а читання старої версії не потребує відтворення. Ціна — прибирання й роздуття. Бази з журналом скасування мають дорожчий `ROLLBACK` і свої помилки довгих запитів.
