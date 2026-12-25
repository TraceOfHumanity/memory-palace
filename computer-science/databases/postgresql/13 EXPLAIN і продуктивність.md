# EXPLAIN і продуктивність

Повільний запит не вгадують, а вимірюють: `EXPLAIN` показує, що сервер збирається зробити, а `EXPLAIN ANALYZE` — що зробив насправді. Уміння прочитати план перетворює «база гальмує» на конкретну причину: немає індексу, хибна оцінка, сортування на диску, забагато кругів. Ця нотатка вчить читати плани, розуміти статистику, знаходити найдорожчі запити та виправляти їх.

Пов'язані нотатки: [[12 Індекси|Індекси]], [[06 З'єднання і підзапити|З'єднання і підзапити]], [[15 VACUUM і зберігання|VACUUM і зберігання]], [[22 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти план

### Маршрут навігатора

`EXPLAIN` — запланований маршрут з оцінкою часу. `ANALYZE` — запис поїздки. Якщо прогноз розійшовся з дійсністю в сто разів, карта застаріла.

### Дерево операцій

Кожен вузол бере рядки в дітей і віддає батькові. Читають від найглибшого відступу догори.

### Кошторис

Вартість — умовні одиниці: прочитати сторінку — 1, перевірити рядок — 0.01. Планувальник складає кошторис багатьох способів і бере найдешевший.

### Лійка

Рядки звужуються знизу догори. Добрий план звужує одразу, поганий тягне мільйон, щоб наприкінці лишити десять.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE users (id int PRIMARY KEY, name text NOT NULL, country text NOT NULL);
CREATE TABLE orders (id int PRIMARY KEY, user_id int NOT NULL, status text NOT NULL, total int NOT NULL, created_at date NOT NULL);
INSERT INTO users SELECT g, 'user ' || g, CASE WHEN g % 50 = 0 THEN 'PL' ELSE 'UA' END FROM generate_series(1, 10000) g;
INSERT INTO orders SELECT g, 1 + g * 7919 % 10000, CASE WHEN g % 100 = 0 THEN 'new' ELSE 'paid' END, g % 500, date '2026-01-01' + g % 300 FROM generate_series(1, 200000) g;
VACUUM ANALYZE users, orders;
SET max_parallel_workers_per_gather = 0;
```

```sql
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT u.name, o.total FROM users u JOIN orders o ON o.user_id = u.id WHERE u.id = 77 AND o.status = 'paid';
```

```text
                                                 QUERY PLAN
------------------------------------------------------------------------------------------------------------
 Nested Loop  (cost=0.29..4282.50 rows=20 width=13) (actual rows=20.00 loops=1)
   Buffers: shared hit=1277
   ->  Index Scan using users_pkey on users u  (cost=0.29..8.30 rows=1 width=13) (actual rows=1.00 loops=1)
         Index Cond: (id = 77)
         Index Searches: 1
         Buffers: shared hit=3
   ->  Seq Scan on orders o  (cost=0.00..4274.00 rows=20 width=8) (actual rows=20.00 loops=1)
         Filter: ((user_id = 77) AND (status = 'paid'::text))
         Rows Removed by Filter: 199980
         Buffers: shared hit=1274
 Planning:
   Buffers: shared hit=107 read=5
(12 rows)
```

1. **Маршрут**: `rows=20` заплановано і стільки ж пройдено — карта точна.
2. **Дерево**: два читання внизу, з'єднання вгорі.
3. **Кошторис**: майже вся вартість — у читанні `orders`.
4. **Лійка**: `Rows Removed by Filter` — майже 200 тисяч рядків прочитано даремно. Ось і причина.

```sql
CREATE INDEX ON orders (user_id);
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT u.name, o.total FROM users u JOIN orders o ON o.user_id = u.id WHERE u.id = 77 AND o.status = 'paid';
```

```text
                                                     QUERY PLAN
--------------------------------------------------------------------------------------------------------------------
 Nested Loop  (cost=4.74..85.73 rows=20 width=13) (actual rows=20.00 loops=1)
   Buffers: shared hit=23 read=2
   ->  Index Scan using users_pkey on users u  (cost=0.29..8.30 rows=1 width=13) (actual rows=1.00 loops=1)
         Index Cond: (id = 77)
         Index Searches: 1
         Buffers: shared hit=3
   ->  Bitmap Heap Scan on orders o  (cost=4.45..77.23 rows=20 width=8) (actual rows=20.00 loops=1)
         Recheck Cond: (user_id = 77)
         Filter: (status = 'paid'::text)
         Heap Blocks: exact=20
         Buffers: shared hit=20 read=2
         ->  Bitmap Index Scan on orders_user_id_idx  (cost=0.00..4.45 rows=20 width=0) (actual rows=20.00 loops=1)
               Index Cond: (user_id = 77)
               Index Searches: 1
               Buffers: shared read=2
 Planning:
   Buffers: shared hit=86 read=6
(17 rows)
```

## 2. Як читати рядок плану

```text
Index Scan using orders_pkey on orders  (cost=0.42..8.44 rows=1 width=21) (actual time=0.031..0.032 rows=1.00 loops=1)
  Index Cond: (id = 5)
  Buffers: shared hit=4
```

| Поле | Зміст |
|---|---|
| `cost=0.42..8.44` | до першого рядка .. до останнього, умовні одиниці |
| `rows=1` | оцінка кількості |
| `actual time` | мілісекунди, на **один** прохід |
| `loops` | скільки разів вузол виконано: множте час і рядки |
| `Index Cond` | умова, що звузила пошук в індексі |
| `Filter` | перевірено після читання; поруч — скільки відкинуто |
| `Buffers: hit` / `read` | сторінки з кешу / поза ним |

Порядок читання:

1. Де найбільша різниця між оцінкою й дійсністю? Там починаються хибні рішення.
2. Де найбільше сторінок (`Buffers`) чи часу?
3. Чи є великий `Rows Removed by Filter`?
4. Чи немає `loops` у тисячах?

Увага: `ANALYZE` **виконує** запит. Для `UPDATE` чи `DELETE` — усередині `BEGIN ... ROLLBACK`.

Корисний набір: `EXPLAIN (ANALYZE, BUFFERS, SETTINGS, WAL)`. `BUFFERS` з версії 18 увімкнено разом з `ANALYZE`.

## 3. Способи читання

| Вузол | Коли |
|---|---|
| Seq Scan | потрібна значна частка таблиці або вона мала |
| Index Scan | небагато рядків: індекс → таблиця для кожного |
| Index Only Scan | усе є в індексі |
| Bitmap Index + Heap Scan | середня кількість: спершу список сторінок, потім читання по порядку |

```sql
CREATE INDEX ON orders (created_at);
EXPLAIN SELECT * FROM orders WHERE created_at = '2026-02-01' AND id = 31;
EXPLAIN SELECT * FROM orders WHERE created_at = '2026-02-01';
EXPLAIN SELECT * FROM orders WHERE created_at > '2026-02-01';
```

```text
                                QUERY PLAN
---------------------------------------------------------------------------
 Index Scan using orders_pkey on orders  (cost=0.42..8.44 rows=1 width=20)
   Index Cond: (id = 31)
   Filter: (created_at = '2026-02-01'::date)
(3 rows)

                                      QUERY PLAN
--------------------------------------------------------------------------------------
 Bitmap Heap Scan on orders  (cost=9.44..1108.90 rows=664 width=20)
   Recheck Cond: (created_at = '2026-02-01'::date)
   ->  Bitmap Index Scan on orders_created_at_idx  (cost=0.00..9.28 rows=664 width=0)
         Index Cond: (created_at = '2026-02-01'::date)
(4 rows)

                          QUERY PLAN
---------------------------------------------------------------
 Seq Scan on orders  (cost=0.00..3774.00 rows=178594 width=20)
   Filter: (created_at > '2026-02-01'::date)
(2 rows)
```

Той самий стовпець і три різні плани: планувальник зважує кількість рядків.

## 4. Статистика

`ANALYZE` бере зразок (30 тисяч рядків) і записує для кожного стовпця найчастіші значення, гістограму, кількість різних.

```sql
SELECT attname, n_distinct, most_common_vals, most_common_freqs FROM pg_stats WHERE tablename = 'orders' AND attname = 'status';
EXPLAIN SELECT * FROM orders WHERE status = 'new';
```

```text
 attname | n_distinct | most_common_vals | most_common_freqs
---------+------------+------------------+-------------------
 status  |          2 | {paid,new}       | {0.9893,0.0107}
(1 row)

                         QUERY PLAN
-------------------------------------------------------------
 Seq Scan on orders  (cost=0.00..3774.00 rows=2140 width=20)
   Filter: (status = 'new'::text)
(2 rows)
```

### Коли оцінка хибна

**Свіжі дані без статистики** — після масового завантаження запускайте `ANALYZE`.

**Залежні стовпці.** Планувальник множить імовірності, ніби умови незалежні:

```sql
CREATE TABLE places AS SELECT 'city' || g % 100 AS city, 'country' || g % 100 / 10 AS country FROM generate_series(1, 100000) g;
ANALYZE places;
EXPLAIN SELECT * FROM places WHERE city = 'city5' AND country = 'country0';
CREATE STATISTICS places_dep (dependencies, ndistinct, mcv) ON city, country FROM places;
ANALYZE places;
EXPLAIN SELECT * FROM places WHERE city = 'city5' AND country = 'country0';
```

```text
                             QUERY PLAN
---------------------------------------------------------------------
 Seq Scan on places  (cost=0.00..2076.00 rows=91 width=15)
   Filter: ((city = 'city5'::text) AND (country = 'country0'::text))
(2 rows)

                             QUERY PLAN
---------------------------------------------------------------------
 Seq Scan on places  (cost=0.00..2076.00 rows=990 width=15)
   Filter: ((city = 'city5'::text) AND (country = 'country0'::text))
(2 rows)
```

Спершу оцінка вдесятеро менша за справжню тисячу, після розширеної статистики — точна.

**Нерівномірні дані**: `ALTER TABLE t ALTER c SET STATISTICS 1000` збільшує деталізацію.

**Вираз**: `WHERE lower(x) = ...` без індексу за виразом оцінюється навмання — 0.5%. Допоможе `CREATE STATISTICS ON (lower(x)) FROM t`.

## 5. З'єднання та їхні пастки

Хибна оцінка «1 рядок» призводить до Nested Loop, що насправді виконується сто тисяч разів:

```sql
CREATE INDEX ON orders (user_id);
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM users u JOIN orders o ON o.user_id = u.id WHERE u.country = 'PL';
SET enable_hashjoin = off; SET enable_mergejoin = off;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM users u JOIN orders o ON o.user_id = u.id WHERE u.country = 'PL';
```

```text
                                           QUERY PLAN
------------------------------------------------------------------------------------------------
 Aggregate (actual rows=1.00 loops=1)
   Buffers: shared hit=277 read=187
   ->  Nested Loop (actual rows=4000.00 loops=1)
         Buffers: shared hit=277 read=187
         ->  Seq Scan on users u (actual rows=200.00 loops=1)
               Filter: (country = 'PL'::text)
               Rows Removed by Filter: 9800
               Buffers: shared hit=63
         ->  Index Only Scan using orders_user_id_idx on orders o (actual rows=20.00 loops=200)
               Index Cond: (user_id = u.id)
               Heap Fetches: 0
               Index Searches: 200
               Buffers: shared hit=214 read=187
 Planning:
   Buffers: shared hit=107 read=10
(15 rows)

                                           QUERY PLAN
------------------------------------------------------------------------------------------------
 Aggregate (actual rows=1.00 loops=1)
   Buffers: shared hit=464
   ->  Nested Loop (actual rows=4000.00 loops=1)
         Buffers: shared hit=464
         ->  Seq Scan on users u (actual rows=200.00 loops=1)
               Filter: (country = 'PL'::text)
               Rows Removed by Filter: 9800
               Buffers: shared hit=63
         ->  Index Only Scan using orders_user_id_idx on orders o (actual rows=20.00 loops=200)
               Index Cond: (user_id = u.id)
               Heap Fetches: 0
               Index Searches: 200
               Buffers: shared hit=401
(13 rows)
```

`enable_*` — не ліки, а спосіб побачити другий варіант і порівняти. Справжнє виправлення — статистика, індекс або переписаний запит.

## 6. Пам'ять: сортування і хеші

```sql
SET work_mem = '1MB';
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT * FROM orders ORDER BY total, id;
SET work_mem = '64MB';
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT * FROM orders ORDER BY total, id;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT * FROM orders ORDER BY total, id LIMIT 10;
```

```text
                        QUERY PLAN
----------------------------------------------------------
 Sort (actual rows=200000.00 loops=1)
   Sort Key: total, id
   Sort Method: external merge  Disk: 6656kB
   ->  Seq Scan on orders (actual rows=200000.00 loops=1)
(4 rows)

                        QUERY PLAN
----------------------------------------------------------
 Sort (actual rows=200000.00 loops=1)
   Sort Key: total, id
   Sort Method: quicksort  Memory: 13957kB
   ->  Seq Scan on orders (actual rows=200000.00 loops=1)
(4 rows)

                           QUERY PLAN
----------------------------------------------------------------
 Limit (actual rows=10.00 loops=1)
   ->  Sort (actual rows=10.00 loops=1)
         Sort Key: total, id
         Sort Method: top-N heapsort  Memory: 25kB
         ->  Seq Scan on orders (actual rows=200000.00 loops=1)
(5 rows)
```

- `external merge  Disk` — пам'яті не вистачило, писали тимчасові файли.
- `quicksort  Memory` — вмістилося.
- `top-N heapsort` — з `LIMIT` досить пам'ятати десять найкращих.

Збільшуйте `work_mem` для конкретного запиту (`SET LOCAL`), а не для всіх. `log_temp_files = 0` запише в журнал кожен випадок.

## 7. Паралельність

```sql
SET max_parallel_workers_per_gather = 2; SET min_parallel_table_scan_size = '1MB'; SET parallel_setup_cost = 10;
EXPLAIN (COSTS OFF) SELECT status, count(*) FROM orders GROUP BY status;
```

```text
                     QUERY PLAN
-----------------------------------------------------
 Finalize GroupAggregate
   Group Key: status
   ->  Gather Merge
         Workers Planned: 2
         ->  Sort
               Sort Key: status
               ->  Partial HashAggregate
                     Group Key: status
                     ->  Parallel Seq Scan on orders
(9 rows)
```

Працівники читають свої частини, лідер збирає. Корисно для звітів, а не для коротких запитів: запуск процесів теж коштує. JIT-компіляцію у версії 19 типово вимкнено: оцінка її вигоди була ненадійною.

## 8. Підготовлені запити

Перші п'ять виконань сервер планує з урахуванням значень, далі може перейти на **загальний план**. Для нерівномірних даних він буває невдалим:

```sql
CREATE INDEX ON orders (status);
PREPARE q(text) AS SELECT * FROM orders WHERE status = $1;
EXPLAIN EXECUTE q('new');
EXPLAIN EXECUTE q('paid');
SET plan_cache_mode = force_generic_plan;
EXPLAIN EXECUTE q('new');
```

```text
                                      QUERY PLAN
--------------------------------------------------------------------------------------
 Index Scan using orders_status_idx on orders  (cost=0.29..225.47 rows=1913 width=20)
   Index Cond: (status = 'new'::text)
(2 rows)

                          QUERY PLAN
---------------------------------------------------------------
 Seq Scan on orders  (cost=0.00..3774.00 rows=198087 width=20)
   Filter: (status = 'paid'::text)
(2 rows)

                                       QUERY PLAN
-----------------------------------------------------------------------------------------
 Index Scan using orders_status_idx on orders  (cost=0.29..2901.84 rows=100000 width=20)
   Index Cond: (status = $1)
(2 rows)
```

Загальний план знає лише кількість різних значень, тому очікує половину таблиці для будь-якого статусу, хоча нових — один відсоток. У складнішому запиті така похибка веде до невдалого з'єднання.

`plan_cache_mode = force_custom_plan` для ролі чи транзакції вимикає загальні плани.

## 9. Знайти найдорожчі запити

`pg_stat_statements` накопичує час усіх запитів, об'єднуючи однакові з різними значеннями. Потребує `shared_preload_libraries = 'pg_stat_statements'` і перезапуску.

```sql
CREATE EXTENSION pg_stat_statements;
SELECT pg_stat_statements_reset() IS NOT NULL AS reset;
SELECT count(*) FROM orders WHERE user_id = 5;
SELECT count(*) FROM orders WHERE user_id = 6;
SELECT name FROM users WHERE id = 1;
SELECT left(query, 60) AS query, calls, rows, shared_blks_hit + shared_blks_read > 1000 AS heavy
FROM pg_stat_statements WHERE query LIKE 'SELECT % FROM orders%' OR query LIKE 'SELECT name%' ORDER BY total_exec_time DESC;
```

```text
 reset
-------
 t
(1 row)

 count
-------
    20
(1 row)

 count
-------
    20
(1 row)

  name
--------
 user 1
(1 row)

                     query                      | calls | rows | heavy
------------------------------------------------+-------+------+-------
 SELECT count(*) FROM orders WHERE user_id = $1 |     2 |    2 | t
 SELECT name FROM users WHERE id = $1           |     1 |    1 | f
(2 rows)
```

Сортуйте за `total_exec_time`: запит на 2 мс, що виконується мільйон разів, важливіший за звіт на 10 секунд раз на добу.

Інші джерела:

- `log_min_duration_statement = '500ms'` — повільні запити в журналі;
- `auto_explain` — план повільного запиту одразу в журнал;
- `pg_stat_activity` — що виконується зараз.

## 10. Типові ліки

| Ознака | Причина | Дія |
|---|---|---|
| Seq Scan, великий `Rows Removed` | немає індексу | індекс під умову |
| `Filter` замість `Index Cond` | вираз над стовпцем, невдалий порядок | переписати умову, інший індекс |
| Оцінка й дійсність різняться в сотні разів | статистика | `ANALYZE`, `CREATE STATISTICS` |
| `external merge Disk` | `work_mem` | індекс під сортування або пам'ять |
| Багато `loops` | Nested Loop за хибної оцінки | статистика, індекс |
| Швидкий запит, повільна сторінка | сотні запитів (N+1) | один запит, `= ANY($1)` |
| `OFFSET 100000` | читання відкинутого | пагінація за ключем |
| `Heap Fetches` великий | давно не було `VACUUM` | autovacuum |
| Планування довше за виконання | багато з'єднань чи розділів | підготовлені запити |
| Повільно лише інколи | блокування, контрольна точка | `pg_stat_activity`, `pg_locks` |

### Переписування

```sql
EXPLAIN (COSTS OFF) SELECT * FROM orders WHERE extract(year FROM created_at) = 2026 AND id < 100;
CREATE INDEX ON orders (user_id, created_at DESC);
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT u.id, o.created_at FROM users u
CROSS JOIN LATERAL (SELECT created_at FROM orders WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) o
WHERE u.country = 'PL';
```

```text
                         QUERY PLAN
-------------------------------------------------------------
 Index Scan using orders_pkey on orders
   Index Cond: (id < 100)
   Filter: (EXTRACT(year FROM created_at) = '2026'::numeric)
(3 rows)

                                               QUERY PLAN
--------------------------------------------------------------------------------------------------------
 Nested Loop (actual rows=200.00 loops=1)
   Buffers: shared hit=263 read=201
   ->  Seq Scan on users u (actual rows=200.00 loops=1)
         Filter: (country = 'PL'::text)
         Rows Removed by Filter: 9800
         Buffers: shared hit=63
   ->  Limit (actual rows=1.00 loops=200)
         Buffers: shared hit=200 read=201
         ->  Index Only Scan using orders_user_id_created_at_idx on orders (actual rows=1.00 loops=200)
               Index Cond: (user_id = u.id)
               Heap Fetches: 0
               Index Searches: 200
               Buffers: shared hit=200 read=201
 Planning:
   Buffers: shared hit=123 read=4
(15 rows)
```

Замість сортування 200 тисяч рядків — 200 точкових пошуків.

## 11. Чесний вимір

- Обсяг і розподіл даних — як у робочій базі. На тисячі рядків усі плани миттєві.
- Перший запуск читає з диска, другий — з кешу. Міряйте кілька разів, дивіться на `Buffers`.
- `EXPLAIN ANALYZE` сам додає витрати на вимірювання часу; `TIMING OFF` їх зменшує.
- `EXPLAIN ANALYZE` не передає рядків клієнту: мегабайти результату він не покаже. Для цього є `SERIALIZE`.
- Навантаження перевіряє `pgbench` зі своїм сценарієм:

```bash
psql -Xq -c "CREATE TABLE t AS SELECT g AS id, g AS v FROM generate_series(1, 10000) g" -c "ALTER TABLE t ADD PRIMARY KEY (id)"
cat > read.sql <<'SQL'
\set id random(1, 10000)
SELECT v FROM t WHERE id = :id;
SQL
pgbench -n -f read.sql -c 4 -j 2 -t 500 -M prepared shop | grep -E "number of (clients|transactions actually)|failed"
```

```text
number of clients: 4
number of transactions actually processed: 2000/2000
number of failed transactions: 0 (0.000%)
```

Додатково `pgbench` друкує середню затримку й `tps`.

## 12. Стабільність планів

План може змінитися після `ANALYZE`, оновлення версії чи росту даних. Захист: точна статистика, прості запити, спостереження за `pg_stat_statements`. У версії 19 з'явився модуль `pg_plan_advice`: він описує план словами порад і дозволяє зафіксувати рішення. Це крайній засіб — спершу з'ясуйте, чому планувальник помилився.

## 13. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Seq Scan завжди поганий» | Для малої таблиці чи великої частки — найкращий |
| «`cost` — мілісекунди» | Умовні одиниці, порівнюють лише між собою |
| «`actual time` вузла — весь його час» | На один прохід: множте на `loops`; включає дітей |
| «`EXPLAIN ANALYZE DELETE` безпечний» | Він видалить |
| «Збільшу пам'ять сервера — усе прискориться» | Хибний план так не виправити |
| «На моїй машині швидко» | Інші дані — інший план |
| «Найповільніший запит — головна проблема» | Дивіться на сумарний час |

## 14. Шпаргалка

| Потреба | Команда |
|---|---|
| План без виконання | `EXPLAIN SELECT ...` |
| Дійсність | `EXPLAIN (ANALYZE, BUFFERS)` |
| Зміна безпечно | `BEGIN; EXPLAIN ANALYZE UPDATE ...; ROLLBACK;` |
| Оновити статистику | `ANALYZE table` |
| Залежні стовпці | `CREATE STATISTICS s ON a, b FROM t` |
| Найдорожчі | `pg_stat_statements ORDER BY total_exec_time DESC` |
| Повільні в журнал | `log_min_duration_statement` |
| Більше пам'яті одному | `SET LOCAL work_mem = '256MB'` |
| Порівняти варіант | `SET enable_seqscan = off` |

---

## Задачі для закріплення

### Рівень 1. Читання

**1.** Чим `EXPLAIN` відрізняється від `EXPLAIN ANALYZE`?

**2.** Що означають два числа в `cost`?

**3.** Що таке `loops`?

**4.** `Index Cond` проти `Filter`?

**5.** `Buffers: shared hit=5 read=100` — що це?

**6.** З якого вузла починають читати?

**7.** Коли з'являється Bitmap Heap Scan?

**8.** Що означає `external merge Disk: 25MB`?

**9.** Що робить `ANALYZE` таблиці?

**10.** Навіщо `width`?

### Рівень 2. Передбачте

**11.** Який спосіб читання?

```sql
CREATE TABLE t AS SELECT g AS id FROM generate_series(1, 50) g; CREATE INDEX ON t (id); ANALYZE t;
EXPLAIN (COSTS OFF) SELECT * FROM t WHERE id = 7;
```

**12.** Скільки рядків очікує сервер?

```sql
CREATE TABLE t AS SELECT g % 4 AS k FROM generate_series(1, 10000) g; ANALYZE t;
EXPLAIN SELECT * FROM t WHERE k = 1;
```

**13.** Чи прочитає сервер таблицю?

```sql
CREATE TABLE t (id int NOT NULL); 
EXPLAIN (COSTS OFF) SELECT * FROM t WHERE false;
EXPLAIN (COSTS OFF) SELECT * FROM t WHERE id IS NULL;
```

**14.** Що обере для `LIMIT 1` без сортування?

```sql
CREATE TABLE t AS SELECT g AS id FROM generate_series(1, 10000) g; ANALYZE t;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT * FROM t LIMIT 1;
```

**15.** Який метод сортування?

```sql
CREATE TABLE t AS SELECT g AS id FROM generate_series(1, 10000) g; ANALYZE t;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT * FROM t ORDER BY -id LIMIT 3;
```

**16.** Оцінка для невідомого виразу:

```sql
CREATE TABLE t AS SELECT 'n' || g AS name FROM generate_series(1, 10000) g; ANALYZE t;
EXPLAIN SELECT * FROM t WHERE upper(name) = 'N5';
```

**17.** Чи зникне з'єднання?

```sql
CREATE TABLE a (id int PRIMARY KEY); CREATE TABLE b (id int PRIMARY KEY, a_id int);
EXPLAIN (COSTS OFF) SELECT b.id FROM b LEFT JOIN a ON a.id = b.a_id;
```

**18.** Чи виконає `EXPLAIN` вставку?

```sql
CREATE TABLE t (id int);
EXPLAIN (COSTS OFF) INSERT INTO t VALUES (1);
SELECT count(*) FROM t;
```

**19.** А з `ANALYZE` і `ROLLBACK`?

```sql
CREATE TABLE t (id int);
BEGIN;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) INSERT INTO t VALUES (1);
ROLLBACK;
SELECT count(*) FROM t;
```

**20.** Що означає `never executed`?

```sql
CREATE TABLE a (id int); CREATE TABLE b (id int); INSERT INTO b SELECT generate_series(1, 5); ANALYZE;
SET enable_hashjoin = off; SET enable_mergejoin = off;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) SELECT * FROM a CROSS JOIN LATERAL (SELECT * FROM b WHERE b.id > a.id OFFSET 0) x;
```

### Рівень 3. Діагноз

**21.** `Seq Scan on orders ... Rows Removed by Filter: 4999990`.

**22.** `rows=1` очікувано, `rows=250000` насправді.

**23.** `Nested Loop (loops=1) -> Index Scan (actual time=0.05..0.06 rows=1 loops=300000)`. Скільки часу внизу?

**24.** `Sort Method: external merge Disk: 900MB`.

**25.** `Index Scan using t_at_idx ... Filter: (user_id = 5) Rows Removed by Filter: 800000`.

**26.** `Planning Time: 180 ms, Execution Time: 0.4 ms`.

**27.** `Index Only Scan ... Heap Fetches: 90000`.

**28.** Запит 2 мс у `psql`, 800 мс у застосунку.

**29.** Запит то 5 мс, то 3 с за однакового плану.

**30.** Після масового завантаження всі запити стали повільними.

### Рівень 4. Виправлення

**31.** `WHERE date(created_at) = '2026-07-01'`.

**32.** `WHERE user_id = 5 ORDER BY created_at DESC LIMIT 10`, повільний.

**33.** `SELECT count(*) FROM orders WHERE status = 'new'` раз на секунду.

**34.** `WHERE a = 1 OR b = 2` читає все.

**35.** `WHERE name ILIKE '%lamp%'`.

**36.** Сторінка робить 201 запит.

**37.** `WHERE id IN (список із 20 тисяч чисел)`.

**38.** Звіт сортує 5 ГБ.

**39.** `NOT IN (SELECT ...)` на великих таблицях.

**40.** Запит швидкий для більшості клієнтів і повільний для найбільшого.

### Рівень 5. Система

**41.** Побудуйте порядок дій на скаргу «сайт повільний».

**42.** Які показники тримати на панелі?

**43.** Як довести, що новий індекс допоміг?

**44.** Як відтворити план робочої бази на копії без даних?

**45.** Два однакові сервери, різні плани. Чому?

**46.** Навіщо зменшувати `random_page_cost`?

**47.** Як поводитися, якщо планувальник уперто обирає гірше?

**48.** Коли кеш застосунку доречніший за оптимізацію?

**49.** Напишіть тест, що ламається, коли запит перестає користуватися індексом.

**50.** Поясніть керівнику, чому «більший сервер» не вирішив проблеми.

### Відповіді

**1.** Перший лише планує; другий виконує й показує справжні числа.

**2.** Вартість до першого рядка та повна.

**3.** Кількість виконань вузла; час і рядки вказано в середньому на одне.

**4.** `Index Cond` звужує читання індексу; `Filter` відкидає вже прочитане.

**5.** 5 сторінок узято зі спільного кешу, 100 прочитано поза ним: 800 КБ.

**6.** З найглибшого.

**7.** Рядків забагато для окремих стрибків і замало для читання всього.

**8.** Сортування не вмістилося в `work_mem` і писало 25 МБ тимчасових файлів.

**9.** Оновлює статистику розподілу для планувальника.

**10.** Середній розмір рядка в байтах: впливає на пам'ять сортувань і хешів.

**11.** Одна сторінка — індекс не потрібен.

```text
     QUERY PLAN
--------------------
 Seq Scan on t
   Filter: (id = 7)
(2 rows)
```

**12.** Чверть; число з урахуванням похибки зразка.

```text
                      QUERY PLAN
------------------------------------------------------
 Seq Scan on t  (cost=0.00..189.00 rows=2500 width=4)
   Filter: (k = 1)
(2 rows)
```

**13.** Умову спростовано без читання; для `NOT NULL` — теж.

```text
        QUERY PLAN
--------------------------
 Result
   Replaces: Scan on t
   One-Time Filter: false
(3 rows)

        QUERY PLAN
--------------------------
 Result
   Replaces: Scan on t
   One-Time Filter: false
(3 rows)
```

**14.** Зупиняється після першого рядка.

```text
                   QUERY PLAN
------------------------------------------------
 Limit (actual rows=1.00 loops=1)
   ->  Seq Scan on t (actual rows=1.00 loops=1)
(2 rows)
```

**15.** Пам'ятає лише три найкращі.

```text
                        QUERY PLAN
----------------------------------------------------------
 Limit (actual rows=3.00 loops=1)
   ->  Sort (actual rows=3.00 loops=1)
         Sort Key: ((- id))
         Sort Method: top-N heapsort  Memory: 25kB
         ->  Seq Scan on t (actual rows=10000.00 loops=1)
(5 rows)
```

**16.** Навмання — 0.5%, тобто 50.

```text
                     QUERY PLAN
----------------------------------------------------
 Seq Scan on t  (cost=0.00..214.00 rows=50 width=5)
   Filter: (upper(name) = 'N5'::text)
(2 rows)
```

**17.** Первинний ключ гарантує не більш як одну пару, стовпців `a` не беруть — з'єднання зайве.

```text
  QUERY PLAN
---------------
 Seq Scan on b
(1 row)
```

**18.** Ні.

```text
  QUERY PLAN
--------------
 Insert on t
   ->  Result
(2 rows)

 count
-------
     0
(1 row)
```

**19.** Вставка відбулася і скасована.

```text
               QUERY PLAN
-----------------------------------------
 Insert on t (actual rows=0.00 loops=1)
   ->  Result (actual rows=1.00 loops=1)
(2 rows)

 count
-------
     0
(1 row)
```

**20.** До вузла не дійшло: зліва не було рядків.

```text
                   QUERY PLAN
------------------------------------------------
 Nested Loop (actual rows=0.00 loops=1)
   ->  Seq Scan on a (actual rows=0.00 loops=1)
   ->  Seq Scan on b (never executed)
         Filter: (id > a.id)
(4 rows)
```

**21.** Немає індексу під умову: прочитано 5 млн, лишилося 10.

**22.** Статистика застаріла, стовпці залежні або вираз без статистики. `ANALYZE`, `CREATE STATISTICS`.

**23.** 0.06 мс × 300 000 = 18 секунд.

**24.** Бракує `work_mem`: індекс під сортування, менше стовпців чи рядків, `SET LOCAL work_mem`.

**25.** Індекс допоміг із порядком, а не з користувачем. Потрібен `(user_id, at)`.

**26.** Багато з'єднань чи розділів: підготовлені запити, спрощення, менше розділів.

**27.** Карта видимості застаріла: `VACUUM`, частіший autovacuum.

**28.** Мережа й обсяг результату, N+1, чекання на вільне з'єднання пулу, перетворення в об'єкти.

**29.** Блокування, холодний кеш, контрольні точки, сусідні навантаження. Дивитися `wait_event`.

**30.** Немає статистики й карти видимості: `VACUUM ANALYZE`.

**31.** `created_at >= '2026-07-01' AND created_at < '2026-07-02'` з індексом за `created_at`.

**32.** Індекс `(user_id, created_at DESC)`.

**33.** Частковий індекс `(id) WHERE status = 'new'`: рахувати мало рядків; або кеш на кілька секунд.

**34.** Індекси на обидва стовпці — `BitmapOr`; або `UNION` двох запитів.

**35.** Триграмний GIN-індекс.

**36.** N+1: один запит із `= ANY($1)` або з'єднання.

**37.** Передати масивом і з'єднати: `JOIN unnest($1::int[]) AS v(id) USING (id)`.

**38.** Підсумовувати до сортування, індекс у порядку сортування, менше стовпців, підсумкова таблиця.

**39.** `NOT EXISTS`: перетвориться на антиз'єднання.

**40.** Нерівномірні дані та загальний план: `plan_cache_mode = force_custom_plan`, більша деталізація статистики.

**41.** Чи всі запити, чи один → `pg_stat_activity`: активні, що чекають, блокування → процесор, диск, пам'ять → `pg_stat_statements` за сумарним часом → план найдорожчого → одна зміна → вимір.

**42.** Час запитів (p95), запити за секунду, з'єднання за станами, влучання в кеш, найстаріша транзакція, блокування, відставання реплік, місце на диску, роздуття.

**43.** Порівняти `Buffers` і час до та після, потім `mean_exec_time` у `pg_stat_statements` за той самий проміжок і `idx_scan`.

**44.** `pg_dump --statistics-only` переносить статистику: план буде такий самий без даних.

**45.** Різна статистика, розмір таблиць через роздуття, налаштування пам'яті й вартостей, версії, інші індекси.

**46.** Типове 4 розраховане на обертові диски; на SSD випадкове читання майже таке ж дешеве, і 1.1 робить індекси привабливішими.

**47.** Точніша статистика → переписати запит → індекс, що робить добрий план очевидним → налаштування вартостей → лише потім поради плану.

**48.** Дані читають у сотні разів частіше, ніж змінюють, і можна терпіти застарілість на секунди. Кеш поверх неправильного запиту лише відкладає проблему.

**49.** Виконати `EXPLAIN (FORMAT JSON)` на базі з достатньою кількістю рядків і перевірити, що в плані немає `Seq Scan` для цієї таблиці.

```sql
SET plan_cache_mode = auto;
CREATE FUNCTION uses_seq_scan(q text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE p jsonb;
BEGIN
  EXECUTE 'EXPLAIN (FORMAT JSON) ' || q INTO p;
  RETURN p @? '$.**."Node Type" ? (@ == "Seq Scan")';
END $$;
SELECT uses_seq_scan('SELECT * FROM orders WHERE id = 5') AS by_key, uses_seq_scan('SELECT * FROM orders WHERE total = 5') AS by_total;
```

```text
 by_key | by_total
--------+----------
 f      | t
(1 row)
```

**50.** Запит читає мільйон рядків, щоб показати десять. Удвічі потужніший сервер зробить це вдвічі швидше, а індекс — у тисячі разів, і дешевше.
