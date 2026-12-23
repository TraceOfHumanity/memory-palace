# Віконні функції у SQLite

Групування стискає рядки, а віконна функція залишає кожен рядок на місці й дописує до нього число, пораховане по сусідах: номер, попереднє значення, наростний підсумок, частку. SQLite підтримує віконні функції з версії 3.25 майже в повному обсязі стандарту. Ця нотатка — про вікна, рамки та типові задачі.

Пов'язані нотатки: [[07 Групування й агрегати у SQLite|Групування й агрегати]], [[09 CTE і рекурсія|CTE і рекурсія]], [[13 Індекси|Індекси]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти вікно

### Погляд убік

Рядок стоїть у шерензі й бачить сусідів ліворуч і праворуч. `OVER` описує, хто стоїть у шерензі та скільки з них видно.

### Стовпець, дописаний наприкінці

Результат готовий, лишилося додати обчислений стовпець, як у табличному редакторі. Рядків не менше й не більше.

### Лист із віконцем

Проріз у картоні, що ковзає таблицею: крізь нього видно частину рядків, і функція рахує лише видиме.

### Цикл із пам'яттю

`running += row.amount` під час проходу. Вікно робить це без циклу в застосунку.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE sales (id INTEGER PRIMARY KEY, seller TEXT NOT NULL, day TEXT NOT NULL, amount INTEGER NOT NULL) STRICT;
INSERT INTO sales (seller, day, amount) VALUES
  ('Anna', '2026-06-01', 50), ('Anna', '2026-06-02', 30), ('Anna', '2026-06-04', 70),
  ('Bob', '2026-06-01', 40), ('Bob', '2026-06-02', 40), ('Bob', '2026-06-03', 10);
```

```sql
SELECT seller, day, amount,
  sum(amount) OVER (PARTITION BY seller) AS seller_total,
  sum(amount) OVER (PARTITION BY seller ORDER BY day) AS running,
  lag(amount) OVER (PARTITION BY seller ORDER BY day) AS previous
FROM sales ORDER BY seller, day;
```

```text
╭────────┬────────────┬────────┬──────────────┬─────────┬──────────╮
│ seller │    day     │ amount │ seller_total │ running │ previous │
╞════════╪════════════╪════════╪══════════════╪═════════╪══════════╡
│ Anna   │ 2026-06-01 │     50 │          150 │      50 │ NULL     │
│ Anna   │ 2026-06-02 │     30 │          150 │      80 │       50 │
│ Anna   │ 2026-06-04 │     70 │          150 │     150 │       30 │
│ Bob    │ 2026-06-01 │     40 │           90 │      40 │ NULL     │
│ Bob    │ 2026-06-02 │     40 │           90 │      80 │       40 │
│ Bob    │ 2026-06-03 │     10 │           90 │      90 │       40 │
╰────────┴────────────┴────────┴──────────────┴─────────┴──────────╯
```

1. **Погляд убік**: `previous` — сусід ліворуч.
2. **Дописаний стовпець**: шість рядків лишилися шістьма.
3. **Проріз**: `seller_total` бачить усю групу, `running` — від початку до себе.
4. **Цикл**: `running` накопичується та починається знову для Bob.

## 2. Будова OVER

```text
функція(...) OVER (
  PARTITION BY ключ      поділ на незалежні групи
  ORDER BY порядок       хто за ким
  ROWS BETWEEN ... AND ...   рамка: скільки сусідів видно
)
```

- Вікна рахуються **після** `WHERE`, `GROUP BY` і `HAVING`, перед `ORDER BY` запиту. Тому відфільтрувати за результатом вікна можна лише ззовні.
- Однакове вікно називають: `WINDOW w AS (PARTITION BY seller ORDER BY day)` і пишуть `OVER w`.

```sql
SELECT * FROM (SELECT seller, day, amount, row_number() OVER w AS n FROM sales WINDOW w AS (PARTITION BY seller ORDER BY amount DESC, day)) WHERE n = 1;
```

```text
╭────────┬────────────┬────────┬───╮
│ seller │    day     │ amount │ n │
╞════════╪════════════╪════════╪═══╡
│ Anna   │ 2026-06-04 │     70 │ 1 │
│ Bob    │ 2026-06-01 │     40 │ 1 │
╰────────┴────────────┴────────┴───╯
```

Поділ із номером і фільтр — головний прийом «N найкращих у групі».

## 3. Нумерація і рейтинги

```sql
SELECT seller, amount,
  row_number() OVER w AS row_number, rank() OVER w AS rank, dense_rank() OVER w AS dense_rank,
  ntile(3) OVER w AS third, round(percent_rank() OVER w, 2) AS percent_rank, round(cume_dist() OVER w, 2) AS cume_dist
FROM sales WINDOW w AS (ORDER BY amount DESC);
```

```text
╭────────┬────────┬────────────┬──────┬────────────┬───────┬──────────────┬───────────╮
│ seller │ amount │ row_number │ rank │ dense_rank │ third │ percent_rank │ cume_dist │
╞════════╪════════╪════════════╪══════╪════════════╪═══════╪══════════════╪═══════════╡
│ Anna   │     70 │          1 │    1 │          1 │     1 │          0.0 │      0.17 │
│ Anna   │     50 │          2 │    2 │          2 │     1 │          0.2 │      0.33 │
│ Bob    │     40 │          3 │    3 │          3 │     2 │          0.4 │      0.67 │
│ Bob    │     40 │          4 │    3 │          3 │     2 │          0.4 │      0.67 │
│ Anna   │     30 │          5 │    5 │          4 │     3 │          0.8 │      0.83 │
│ Bob    │     10 │          6 │    6 │          5 │     3 │          1.0 │       1.0 │
╰────────┴────────┴────────────┴──────┴────────────┴───────┴──────────────┴───────────╯
```

| Функція | Однакові значення |
|---|---|
| `row_number()` | різні номери, порядок між ними довільний |
| `rank()` | однакові, далі пропуск |
| `dense_rank()` | однакові, без пропуску |
| `ntile(n)` | ділить на `n` приблизно рівних частин |

Для відтворюваного `row_number` додавайте до порядку унікальний стовпець.

## 4. Сусіди: lag, lead, first, last

```sql
SELECT seller, day, amount,
  amount - lag(amount) OVER w AS change,
  lead(day, 1, 'none') OVER w AS next_day,
  first_value(amount) OVER w AS first,
  last_value(amount) OVER (PARTITION BY seller ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS last
FROM sales WINDOW w AS (PARTITION BY seller ORDER BY day);
```

```text
╭────────┬────────────┬────────┬────────┬────────────┬───────┬──────╮
│ seller │    day     │ amount │ change │  next_day  │ first │ last │
╞════════╪════════════╪════════╪════════╪════════════╪═══════╪══════╡
│ Anna   │ 2026-06-01 │     50 │ NULL   │ 2026-06-02 │    50 │   70 │
│ Anna   │ 2026-06-02 │     30 │    -20 │ 2026-06-04 │    50 │   70 │
│ Anna   │ 2026-06-04 │     70 │     40 │ none       │    50 │   70 │
│ Bob    │ 2026-06-01 │     40 │ NULL   │ 2026-06-02 │    40 │   10 │
│ Bob    │ 2026-06-02 │     40 │      0 │ 2026-06-03 │    40 │   10 │
│ Bob    │ 2026-06-03 │     10 │    -30 │ none       │    40 │   10 │
╰────────┴────────────┴────────┴────────┴────────────┴───────┴──────╯
```

`last_value` без явної рамки поверне **поточний** рядок: типова рамка закінчується на ньому. `IGNORE NULLS` у SQLite немає.

## 5. Рамки

| Рамка | Що видно |
|---|---|
| без `ORDER BY` | уся група |
| з `ORDER BY` (типово) | `RANGE UNBOUNDED PRECEDING`: від початку до поточного **разом із рівними** |
| `ROWS BETWEEN 2 PRECEDING AND CURRENT ROW` | три рядки |
| `RANGE BETWEEN 6 PRECEDING AND CURRENT ROW` | за значенням ключа |
| `GROUPS BETWEEN 1 PRECEDING AND CURRENT ROW` | групами рівних |

Різниця `RANGE` і `ROWS` видна на однакових значеннях:

```sql
SELECT day, seller, amount,
  sum(amount) OVER (ORDER BY day) AS by_range,
  sum(amount) OVER (ORDER BY day ROWS UNBOUNDED PRECEDING) AS by_rows
FROM sales ORDER BY day, id;
```

```text
╭────────────┬────────┬────────┬──────────┬─────────╮
│    day     │ seller │ amount │ by_range │ by_rows │
╞════════════╪════════╪════════╪══════════╪═════════╡
│ 2026-06-01 │ Anna   │     50 │       90 │      50 │
│ 2026-06-01 │ Bob    │     40 │       90 │      90 │
│ 2026-06-02 │ Anna   │     30 │      160 │     120 │
│ 2026-06-02 │ Bob    │     40 │      160 │     160 │
│ 2026-06-03 │ Bob    │     10 │      170 │     170 │
│ 2026-06-04 │ Anna   │     70 │      240 │     240 │
╰────────────┴────────┴────────┴──────────┴─────────╯
```

`RANGE` додав обох продавців одного дня відразу. Для наростного підсумку «по рядках» — `ROWS` і унікальний порядок.

### Ковзне середнє за календарем

`ROWS 2 PRECEDING` — три **рядки**, а не три дні: пропущений день зсуне вікно. `RANGE` рахує за числом, тому дату перетворюють:

```sql
SELECT day, amount,
  round(avg(amount) OVER (ORDER BY day ROWS BETWEEN 1 PRECEDING AND CURRENT ROW), 1) AS two_rows,
  round(avg(amount) OVER (ORDER BY julianday(day) RANGE BETWEEN 1 PRECEDING AND CURRENT ROW), 1) AS two_days
FROM sales WHERE seller = 'Anna';
```

```text
╭────────────┬────────┬──────────┬──────────╮
│    day     │ amount │ two_rows │ two_days │
╞════════════╪════════╪══════════╪══════════╡
│ 2026-06-01 │     50 │     50.0 │     50.0 │
│ 2026-06-02 │     30 │     40.0 │     40.0 │
│ 2026-06-04 │     70 │     50.0 │     70.0 │
╰────────────┴────────┴──────────┴──────────╯
```

`EXCLUDE CURRENT ROW` прибирає з рамки сам рядок: «середнє всіх інших».

## 6. Частки і порівняння

```sql
SELECT seller, sum(amount) AS total,
  round(100.0 * sum(amount) / sum(sum(amount)) OVER (), 1) AS pct,
  rank() OVER (ORDER BY sum(amount) DESC) AS place
FROM sales GROUP BY seller;
```

```text
╭────────┬───────┬──────┬───────╮
│ seller │ total │ pct  │ place │
╞════════╪═══════╪══════╪═══════╡
│ Anna   │   150 │ 62.5 │     1 │
│ Bob    │    90 │ 37.5 │     2 │
╰────────┴───────┴──────┴───────╯
```

`sum(sum(amount)) OVER ()` — внутрішня сума групує, зовнішня йде по готових групах.

`FILTER` теж працює: `count(*) FILTER (WHERE amount > 40) OVER (PARTITION BY seller)`. `DISTINCT` у віконних агрегатах заборонено.

## 7. Острови та прогалини

Послідовні дні однієї людини — «острів». Прийом: номер дня мінус номер рядка сталий усередині острова.

```sql
CREATE TABLE visits (user_id INTEGER, day TEXT, PRIMARY KEY (user_id, day)) STRICT, WITHOUT ROWID;
INSERT INTO visits VALUES (1, '2026-06-01'), (1, '2026-06-02'), (1, '2026-06-03'), (1, '2026-06-07'), (1, '2026-06-08'), (2, '2026-06-05');
WITH marked AS (SELECT user_id, day, julianday(day) - row_number() OVER (PARTITION BY user_id ORDER BY day) AS island FROM visits)
SELECT user_id, min(day) AS starts, max(day) AS ends, count(*) AS days FROM marked GROUP BY user_id, island ORDER BY user_id, starts;
```

```text
╭─────────┬────────────┬────────────┬──────╮
│ user_id │   starts   │    ends    │ days │
╞═════════╪════════════╪════════════╪══════╡
│       1 │ 2026-06-01 │ 2026-06-03 │    3 │
│       1 │ 2026-06-07 │ 2026-06-08 │    2 │
│       2 │ 2026-06-05 │ 2026-06-05 │    1 │
╰─────────┴────────────┴────────────┴──────╯
```

### Сеанси за паузою

Другий прийом: позначити початок нового сеансу й накопичити позначки.

```sql
CREATE TABLE clicks (at INTEGER PRIMARY KEY);
INSERT INTO clicks VALUES (100), (130), (200), (2500), (2520), (9000);
WITH flagged AS (SELECT at, at - lag(at, 1, -1e9) OVER (ORDER BY at) > 1800 AS is_new FROM clicks),
numbered AS (SELECT at, sum(is_new) OVER (ORDER BY at) AS session FROM flagged)
SELECT session, min(at) AS starts, max(at) - min(at) AS seconds, count(*) AS clicks FROM numbered GROUP BY session;
```

```text
╭─────────┬────────┬─────────┬────────╮
│ session │ starts │ seconds │ clicks │
╞═════════╪════════╪═════════╪════════╡
│       1 │    100 │     100 │      3 │
│       2 │   2500 │      20 │      2 │
│       3 │   9000 │       0 │      1 │
╰─────────┴────────┴─────────┴────────╯
```

## 8. Прибирання дублікатів

```sql
CREATE TABLE contacts (id INTEGER PRIMARY KEY, email TEXT, updated_on TEXT) STRICT;
INSERT INTO contacts (email, updated_on) VALUES ('a@x.com', '2026-01-01'), ('a@x.com', '2026-03-01'), ('b@x.com', '2026-02-01'), ('a@x.com', '2026-02-01');
DELETE FROM contacts WHERE id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY email ORDER BY updated_on DESC, id DESC) AS n FROM contacts) WHERE n > 1) RETURNING id;
SELECT * FROM contacts;
CREATE UNIQUE INDEX contacts_email ON contacts (email);
```

```text
╭────╮
│ id │
╞════╡
│  1 │
│  4 │
╰────╯
╭────┬─────────┬────────────╮
│ id │  email  │ updated_on │
╞════╪═════════╪════════════╡
│  2 │ a@x.com │ 2026-03-01 │
│  3 │ b@x.com │ 2026-02-01 │
╰────┴─────────┴────────────╯
```

Прибрати — і відразу заборонити повторення унікальним індексом.

## 9. Швидкість

```sql
EXPLAIN QUERY PLAN SELECT seller, sum(amount) OVER (PARTITION BY seller ORDER BY day) FROM sales;
CREATE INDEX sales_seller_day ON sales (seller, day, amount);
EXPLAIN QUERY PLAN SELECT seller, sum(amount) OVER (PARTITION BY seller ORDER BY day) FROM sales;
```

```text
QUERY PLAN
|--CO-ROUTINE (subquery-2)
|  |--SCAN sales
|  `--USE TEMP B-TREE FOR ORDER BY
`--SCAN (subquery-2)
QUERY PLAN
|--CO-ROUTINE (subquery-2)
|  `--SCAN sales USING COVERING INDEX sales_seller_day
`--SCAN (subquery-2)
```

- Індекс у порядку `PARTITION BY`, `ORDER BY` знімає сортування.
- Різні вікна в одному запиті сортують дані кілька разів: зводьте до одного.
- «Останній рядок групи» за небагатьох груп і довгої історії швидше дасть корельований підзапит з індексом: він перестрибує, а вікно читає все.

## 10. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Вікно зменшує кількість рядків» | Ніколи |
| «Можна `WHERE row_number() = 1`» | Лише у зовнішньому запиті |
| «`last_value` — останній у групі» | Поточний, доки не розширити рамку |
| «`ORDER BY` у вікні впорядкує результат» | Потрібен окремий `ORDER BY` |
| «Наростний підсумок іде по рядках» | Типово `RANGE`: рівні разом |
| «`ROWS 6 PRECEDING` — тиждень» | Сім рядків, а не днів |
| «`rank` дає номери підряд» | Після рівних — пропуск |
| «`lag` першого рядка — 0» | `NULL`, якщо не задати третій аргумент |

## 11. Шпаргалка

| Потреба | Запис |
|---|---|
| N найкращих у групі | `row_number() OVER (PARTITION BY g ORDER BY x DESC)`, зовні `n <= N` |
| Зміна до попереднього | `x - lag(x) OVER (ORDER BY d)` |
| Наростний підсумок | `sum(x) OVER (ORDER BY d, id ROWS UNBOUNDED PRECEDING)` |
| Частка | `x * 100.0 / sum(x) OVER ()` |
| Ковзне за 7 днів | `RANGE BETWEEN 6 PRECEDING AND CURRENT ROW` за `julianday(d)` |
| Острови | `julianday(d) - row_number() OVER (ORDER BY d)` |
| Спільне вікно | `WINDOW w AS (...)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим віконна функція відрізняється від `GROUP BY`?

**2.** Що робить `PARTITION BY`?

**3.** Чим `rank` відрізняється від `dense_rank`?

**4.** Що повертає `lag` для першого рядка?

**5.** Яка типова рамка за наявності `ORDER BY`?

**6.** Чим `ROWS` відрізняється від `RANGE`?

**7.** Чому не можна фільтрувати вікно у `WHERE`?

**8.** Навіщо `WINDOW w AS`?

**9.** Що робить `ntile(4)`?

**10.** Який індекс допомагає вікну?

### Рівень 2. Передбачте

**11.**

```sql
WITH t(v) AS (VALUES (10), (20), (20), (30))
SELECT v, row_number() OVER (ORDER BY v) AS rn, rank() OVER (ORDER BY v) AS r, dense_rank() OVER (ORDER BY v) AS dr FROM t;
```

**12.**

```sql
WITH t(v) AS (VALUES (1), (2), (2), (3))
SELECT v, sum(v) OVER (ORDER BY v) AS a, sum(v) OVER (ORDER BY v ROWS UNBOUNDED PRECEDING) AS b FROM t;
```

**13.**

```sql
WITH t(v) AS (VALUES (5), (7), (6))
SELECT v, last_value(v) OVER (ORDER BY v) AS last, max(v) OVER () AS top FROM t;
```

**14.**

```sql
SELECT seller, count(*) OVER () AS all_rows, count(*) OVER (PARTITION BY seller) AS own FROM sales WHERE amount >= 40;
```

**15.**

```sql
WITH t(v) AS (VALUES (1), (2), (3), (4), (5))
SELECT v, ntile(2) OVER (ORDER BY v) AS half FROM t;
```

**16.**

```sql
WITH t(d, v) AS (VALUES (1, 10), (2, 15), (3, 12))
SELECT d, v - lag(v, 1, 0) OVER (ORDER BY d) AS delta FROM t;
```

**17.**

```sql
WITH t(v) AS (VALUES (1), (2), (3))
SELECT v, sum(v) OVER (ORDER BY v ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) AS s FROM t;
```

**18.**

```sql
WITH t(v) AS (VALUES (2), (4), (9))
SELECT v, avg(v) OVER (ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW) AS others FROM t;
```

**19.**

```sql
SELECT seller, sum(amount) AS s, sum(sum(amount)) OVER () AS total FROM sales GROUP BY seller;
```

**20.**

```sql
SELECT seller FROM sales WHERE row_number() OVER (ORDER BY id) = 1;
```

### Рівень 3. Напишіть

**21.** Два найбільші продажі кожного продавця.

**22.** Зміна денного виторгу у відсотках до попереднього дня.

**23.** Наростний виторг по днях.

**24.** День, коли наростний виторг уперше сягнув 150.

**25.** Продажі, більші за середнє свого продавця.

**26.** Найдовша серія днів поспіль.

**27.** Пропуски в нумерації рахунків.

**28.** Ковзна сума за 7 календарних днів.

**29.** Поділити клієнтів на чотири групи за витратами.

**30.** Час між сусідніми замовленнями клієнта.

### Рівень 4. Діагноз

**31.** Наростний підсумок «стрибає» на два рядки одразу.

**32.** `last_value` завжди дорівнює поточному значенню.

**33.** `misuse of window function`.

**34.** «Топ-3» повертає щоразу різні рядки.

**35.** Середнє за 7 рядків на графіку відвідувань не збігається з календарним.

**36.** Запит із п'ятьма різними вікнами вдесятеро повільніший.

**37.** Частка в сумі дає 0 для всіх.

**38.** Після `JOIN` із позиціями наростний виторг завищений.

**39.** `lag` показав попереднє значення іншого клієнта.

**40.** Результат вікна правильний, але рядки на екрані в дивному порядку.

### Рівень 5. Рішення

**41.** Вікно чи корельований підзапит для останнього замовлення?

**42.** `max()` з «голим» стовпцем чи `row_number()`?

**43.** Рахувати наростний підсумок у базі чи в JavaScript?

**44.** Рейтинг гравців, що оновлюється щосекунди, 1 млн рядків.

**45.** Баланс рахунку: наростна сума чи збережене значення?

**46.** Як тестувати складні вікна?

**47.** Медіана по групах без функції `median`.

**48.** Чи варто розбивати запит із вікнами на `WITH`?

**49.** Порівняння з тим самим днем минулого тижня: `lag(7)`?

**50.** Поясніть `OVER` людині, що знає лише табличний редактор.

### Відповіді

**1.** Не стискає рядки: кожен отримує своє значення.

**2.** Ділить рядки на незалежні групи.

**3.** Після однакових `rank` пропускає номери, `dense_rank` — ні.

**4.** `NULL` або третій аргумент.

**5.** `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`.

**6.** Рахує рядки, а не значення ключа.

**7.** `WHERE` виконується раніше за вікна.

**8.** Дати вікну ім'я й не повторювати.

**9.** Ділить рядки на чотири приблизно рівні частини.

**10.** За стовпцями `PARTITION BY`, далі `ORDER BY`.

**11.**

```text
╭────┬────┬───┬────╮
│ v  │ rn │ r │ dr │
╞════╪════╪═══╪════╡
│ 10 │  1 │ 1 │  1 │
│ 20 │  2 │ 2 │  2 │
│ 20 │  3 │ 2 │  2 │
│ 30 │  4 │ 4 │  3 │
╰────┴────┴───┴────╯
```

**12.** `RANGE` бере обидві двійки разом.

```text
╭───┬───┬───╮
│ v │ a │ b │
╞═══╪═══╪═══╡
│ 1 │ 1 │ 1 │
│ 2 │ 5 │ 3 │
│ 2 │ 5 │ 5 │
│ 3 │ 8 │ 8 │
╰───┴───┴───╯
```

**13.** Рамка закінчується на поточному рядку.

```text
╭───┬──────┬─────╮
│ v │ last │ top │
╞═══╪══════╪═════╡
│ 5 │    5 │   7 │
│ 6 │    6 │   7 │
│ 7 │    7 │   7 │
╰───┴──────┴─────╯
```

**14.** `WHERE` відсіяв рядки ще до вікна.

```text
╭────────┬──────────┬─────╮
│ seller │ all_rows │ own │
╞════════╪══════════╪═════╡
│ Anna   │        4 │   2 │
│ Anna   │        4 │   2 │
│ Bob    │        4 │   2 │
│ Bob    │        4 │   2 │
╰────────┴──────────┴─────╯
```

**15.** Зайвий рядок іде першій групі.

```text
╭───┬──────╮
│ v │ half │
╞═══╪══════╡
│ 1 │    1 │
│ 2 │    1 │
│ 3 │    1 │
│ 4 │    2 │
│ 5 │    2 │
╰───┴──────╯
```

**16.**

```text
╭───┬───────╮
│ d │ delta │
╞═══╪═══════╡
│ 1 │    10 │
│ 2 │     5 │
│ 3 │    -3 │
╰───┴───────╯
```

**17.**

```text
╭───┬───╮
│ v │ s │
╞═══╪═══╡
│ 1 │ 3 │
│ 2 │ 6 │
│ 3 │ 5 │
╰───┴───╯
```

**18.**

```text
╭───┬────────╮
│ v │ others │
╞═══╪════════╡
│ 2 │    6.5 │
│ 4 │    5.5 │
│ 9 │    3.0 │
╰───┴────────╯
```

**19.**

```text
╭────────┬─────┬───────╮
│ seller │  s  │ total │
╞════════╪═════╪═══════╡
│ Anna   │ 150 │   240 │
│ Bob    │  90 │   240 │
╰────────┴─────┴───────╯
```

**20.**

```text
Parse error: misuse of window function row_number()
  SELECT seller FROM sales WHERE row_number() OVER (ORDER BY id) = 1;
                   error here ---^
```

**21.** `row_number() OVER (PARTITION BY seller ORDER BY amount DESC, id)`, зовні `WHERE n <= 2`.

**22.**

```sql
WITH d AS (SELECT day, sum(amount) AS total FROM sales GROUP BY day)
SELECT day, total, round(100.0 * (total - lag(total) OVER (ORDER BY day)) / lag(total) OVER (ORDER BY day), 1) AS pct FROM d;
```

```text
╭────────────┬───────┬───────╮
│    day     │ total │  pct  │
╞════════════╪═══════╪═══════╡
│ 2026-06-01 │    90 │ NULL  │
│ 2026-06-02 │    70 │ -22.2 │
│ 2026-06-03 │    10 │ -85.7 │
│ 2026-06-04 │    70 │ 600.0 │
╰────────────┴───────┴───────╯
```

**23.** `SELECT day, sum(sum(amount)) OVER (ORDER BY day) FROM sales GROUP BY day`.

**24.**

```sql
SELECT day, running FROM (SELECT day, sum(sum(amount)) OVER (ORDER BY day) AS running FROM sales GROUP BY day) WHERE running >= 150 ORDER BY day LIMIT 1;
```

```text
╭────────────┬─────────╮
│    day     │ running │
╞════════════╪═════════╡
│ 2026-06-02 │     160 │
╰────────────┴─────────╯
```

**25.** `SELECT * FROM (SELECT *, avg(amount) OVER (PARTITION BY seller) AS a FROM sales) WHERE amount > a`.

**26.** Острови з розділу 7, потім `ORDER BY days DESC LIMIT 1`.

**27.**

```sql
CREATE TABLE invoices (no INTEGER PRIMARY KEY);
INSERT INTO invoices VALUES (1), (2), (5), (6), (9);
SELECT no + 1 AS gap_from, next_no - 1 AS gap_to FROM (SELECT no, lead(no) OVER (ORDER BY no) AS next_no FROM invoices) WHERE next_no > no + 1;
```

```text
╭──────────┬────────╮
│ gap_from │ gap_to │
╞══════════╪════════╡
│        3 │      4 │
│        7 │      8 │
╰──────────┴────────╯
```

**28.** `sum(total) OVER (ORDER BY julianday(day) RANGE BETWEEN 6 PRECEDING AND CURRENT ROW)`.

**29.** `ntile(4) OVER (ORDER BY spent DESC)`.

**30.** `julianday(created_on) - lag(julianday(created_on)) OVER (PARTITION BY customer_id ORDER BY created_on, id)`.

**31.** Однакові дати й типова `RANGE`. Унікальний порядок і `ROWS`.

**32.** Типова рамка. Розширити до `UNBOUNDED FOLLOWING` або взяти `first_value` зі зворотним порядком.

**33.** Вікно у `WHERE` чи `GROUP BY`. Підзапит.

**34.** Порядок неоднозначний. Додати `id`.

**35.** `ROWS` рахує рядки, а днів бракує. `RANGE` за `julianday` або повний ряд дат.

**36.** П'ять сортувань. Звести вікна, індекс.

**37.** Ділення цілих. `100.0 *`.

**38.** Рядки замовлень розмножено. Спершу згрупувати позиції.

**39.** Забуто `PARTITION BY`.

**40.** Немає `ORDER BY` у самому запиті.

**41.** Для одного клієнта — підзапит чи `LIMIT 1` з індексом. Для всіх одразу — вікно або `max` з «голим» стовпцем.

**42.** `max` коротший, але лише в SQLite й без правила для рівних. Для спільного коду — `row_number`.

**43.** У базі, якщо потрібен усім; у JavaScript, якщо дані вже завантажено для графіка.

**44.** Не рахувати щоразу: місце = `count(*) + 1` з більшим рахунком за індексом, верхівка — `LIMIT 100`.

**45.** Історія операцій — джерело правди; збережений баланс змінюється в тій самій транзакції та періодично звіряється.

**46.** Малий набір із ручним підрахунком: рівні значення, `NULL`, одна група з одним рядком, порожній набір.

**47.** `row_number` і `count(*)` за групою, потім середнє рядків `(n + 1) / 2` та `(n + 2) / 2`.

**48.** Так: крок за кроком, із назвами; планувальник зазвичай об'єднає їх сам.

**49.** Лише якщо дні без пропусків. Надійніше — з'єднання за `date(day, '-7 days')`.

**50.** Це формула в новому стовпці, що посилається на діапазон інших рядків: `PARTITION BY` — який блок таблиці, `ORDER BY` — порядок у ньому, рамка — від якої клітинки до якої.
