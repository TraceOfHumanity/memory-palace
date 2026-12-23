# Транзакції, MVCC і блокування

Транзакція об'єднує кілька змін в одну дію: або всі, або жодної. А коли транзакцій багато одночасно, постає питання, що кожна з них бачить і хто на кого чекає. Ця нотатка пояснює версії рядків, рівні ізоляції з їхніми аномаліями, рядкові й табличні блокування, взаємні блокування та прийоми, якими пишуть правильний паралельний код.

Пов'язані нотатки: [[10 Зміна даних|Зміна даних]], [[15 VACUUM і зберігання|VACUUM і зберігання]], [[04 Таблиці й обмеження|Таблиці й обмеження]], [[23 PostgreSQL з Node.js|PostgreSQL з Node.js]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти транзакції

### Чернетка — «поки не підписав, ніхто не бачить»

Зміни до `COMMIT` — чернетка: видно лише автору. `ROLLBACK` — зім'яти аркуш.

### Фотографія

Запит дивиться не на живу таблицю, а на знімок підтвердженого стану. Поки він читає, інші змінюють, але фотографія не рухається.

### Стос версій

Рядок — не клітинка, а стос аркушів із датами «дійсний від» і «дійсний до». Кожна транзакція бере той аркуш, що відповідає її знімкові.

### Ключ від кімнати

Змінюєш рядок — береш ключ до кінця транзакції. Інший охочий змінити чекає під дверима; той, хто лише дивиться, заходить вільно.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE accounts (id int PRIMARY KEY, owner text NOT NULL, balance int NOT NULL CHECK (balance >= 0));
INSERT INTO accounts VALUES (1, 'Anna', 100), (2, 'Bob', 50);
```

```text
A=> BEGIN;
A   BEGIN
A=> UPDATE accounts SET balance = balance - 30 WHERE id = 1;
A   UPDATE 1
B=> SELECT sum(balance) FROM accounts;
B    sum
B   -----
B    150
B   (1 row)
B=> UPDATE accounts SET balance = balance + 5 WHERE id = 1;
B   … waiting
A=> UPDATE accounts SET balance = balance + 30 WHERE id = 2;
A   UPDATE 1
A=> COMMIT;
A   COMMIT
B   UPDATE 1
B=> SELECT * FROM accounts ORDER BY id;
B    id | owner | balance
B   ----+-------+---------
B     1 | Anna  |      75
B     2 | Bob   |      80
B   (2 rows)
```

1. **Чернетка**: `B` не побачив зниклих 30, сума лишилася 150.
2. **Фотографія**: читання не чекало.
3. **Стос**: рахунок 1 мав одночасно дві версії.
4. **Ключ**: запис чекав, а потім додав 5 до вже нового значення.

## 2. ACID

| Властивість | Що обіцяє | Чим забезпечено |
|---|---|---|
| Атомарність | усе або нічого | версії рядків, стан транзакції |
| Узгодженість | обмеження не порушено | ключі, `CHECK`, тригери |
| Ізоляція | паралельні не заважають | знімки, блокування |
| Довговічність | підтверджене не зникне | WAL |

### Помилка і точки збереження

```sql
BEGIN;
UPDATE accounts SET balance = 0 WHERE id = 1;
SAVEPOINT before_risky;
UPDATE accounts SET balance = -1 WHERE id = 2;
ROLLBACK TO before_risky;
UPDATE accounts SET balance = 51 WHERE id = 2;
COMMIT;
SELECT * FROM accounts ORDER BY id;
```

```text
ERROR:  new row for relation "accounts" violates check constraint "accounts_balance_check"
DETAIL:  Failing row contains (2, Bob, -1).
 id | owner | balance
----+-------+---------
  1 | Anna  |       0
  2 | Bob   |      51
(2 rows)
```

Без точки збереження помилка робить транзакцію приреченою. `SAVEPOINT` дозволяє відступити й продовжити. Тисячі їх в одній транзакції сповільнюють сервер.

## 3. Як влаштовано MVCC

Кожна версія рядка має приховані поля: `xmin` — хто створив, `xmax` — хто видалив чи заблокував.

```sql
SELECT ctid, xmin = pg_current_xact_id()::xid AS mine, xmax, balance FROM accounts WHERE id = 1;
BEGIN;
UPDATE accounts SET balance = 90 WHERE id = 1;
SELECT ctid, xmin = pg_current_xact_id()::xid AS mine, xmax, balance FROM accounts WHERE id = 1;
ROLLBACK;
SELECT ctid, xmax <> 0 AS touched, balance FROM accounts WHERE id = 1;
```

```text
 ctid  | mine | xmax | balance
-------+------+------+---------
 (0,1) | f    |    0 |     100
(1 row)

 ctid  | mine | xmax | balance
-------+------+------+---------
 (0,3) | t    |    0 |      90
(1 row)

 ctid  | touched | balance
-------+---------+---------
 (0,1) | t       |     100
(1 row)
```

- Скасування миттєве: нічого не треба повертати, версія просто лишається невидимою.
- Старі версії займають місце, доки їх не прибере `VACUUM`.
- **Довга транзакція тримає всі версії**, які ще міг би побачити її знімок: таблиці пухнуть по всій базі.

## 4. Рівні ізоляції

| Рівень | Знімок | Неповторне читання | Фантоми | Аномалія запису |
|---|---|---|---|---|
| Read Committed (типовий) | на кожен запит | можливе | можливі | можлива |
| Repeatable Read | на транзакцію | ні | ні | можлива |
| Serializable | на транзакцію + стеження | ні | ні | ні |

Read Uncommitted приймається, але діє як Read Committed: незавершеного ніхто не бачить.

### Read Committed: кожен запит — новий знімок

```text
A=> BEGIN;
A   BEGIN
A=> SELECT balance FROM accounts WHERE id = 1;
A    balance
A   ---------
A        100
A   (1 row)
B=> UPDATE accounts SET balance = 10 WHERE id = 1;
B   UPDATE 1
A=> SELECT balance FROM accounts WHERE id = 1;
A    balance
A   ---------
A         10
A   (1 row)
A=> COMMIT;
A   COMMIT
```

Два однакові запити в одній транзакції дали різне. Для більшості застосунків це прийнятно, якщо рішення й запис — одна команда.

### Repeatable Read: один знімок

```text
A=> BEGIN ISOLATION LEVEL REPEATABLE READ;
A   BEGIN
A=> SELECT balance FROM accounts WHERE id = 1;
A    balance
A   ---------
A        100
A   (1 row)
B=> UPDATE accounts SET balance = 10 WHERE id = 1;
B   UPDATE 1
A=> SELECT balance FROM accounts WHERE id = 1;
A    balance
A   ---------
A        100
A   (1 row)
A=> UPDATE accounts SET balance = balance + 1 WHERE id = 1;
A   ERROR:  could not serialize access due to concurrent update
A=> ROLLBACK;
A   ROLLBACK
```

Читання стале, але спроба змінити рядок, змінений після знімка, дає помилку `40001`. Застосунок має **повторити всю транзакцію**.

Добре пасує звітам: усі числа — на один момент.

### Аномалія запису і Serializable

Правило: на чергуванні має лишитися хоч один лікар. Обидва перевіряють і йдуть.

```text
A=> CREATE TABLE doctors (name text PRIMARY KEY, on_call boolean);
A   CREATE TABLE
A=> INSERT INTO doctors VALUES ('Anna', true), ('Bob', true);
A   INSERT 0 2
A=> BEGIN ISOLATION LEVEL REPEATABLE READ;
A   BEGIN
B=> BEGIN ISOLATION LEVEL REPEATABLE READ;
B   BEGIN
A=> SELECT count(*) FROM doctors WHERE on_call;
A    count
A   -------
A        2
A   (1 row)
B=> SELECT count(*) FROM doctors WHERE on_call;
B    count
B   -------
B        2
B   (1 row)
A=> UPDATE doctors SET on_call = false WHERE name = 'Anna';
A   UPDATE 1
B=> UPDATE doctors SET on_call = false WHERE name = 'Bob';
B   UPDATE 1
A=> COMMIT;
A   COMMIT
B=> COMMIT;
B   COMMIT
A=> SELECT count(*) FROM doctors WHERE on_call;
A    count
A   -------
A        0
A   (1 row)
```

Рядки різні, конфлікту немає, а правило порушено. Той самий сценарій із `SERIALIZABLE`:

```text
A=> CREATE TABLE doctors (name text PRIMARY KEY, on_call boolean);
A   CREATE TABLE
A=> INSERT INTO doctors VALUES ('Anna', true), ('Bob', true);
A   INSERT 0 2
A=> BEGIN ISOLATION LEVEL SERIALIZABLE;
A   BEGIN
B=> BEGIN ISOLATION LEVEL SERIALIZABLE;
B   BEGIN
A=> SELECT count(*) FROM doctors WHERE on_call;
A    count
A   -------
A        2
A   (1 row)
B=> SELECT count(*) FROM doctors WHERE on_call;
B    count
B   -------
B        2
B   (1 row)
A=> UPDATE doctors SET on_call = false WHERE name = 'Anna';
A   UPDATE 1
B=> UPDATE doctors SET on_call = false WHERE name = 'Bob';
B   UPDATE 1
A=> COMMIT;
A   COMMIT
B=> COMMIT;
B   ERROR:  could not serialize access due to read/write dependencies among transactions
B   DETAIL:  Reason code: Canceled on identification as a pivot, during commit attempt.
B   HINT:  The transaction might succeed if retried.
```

`SERIALIZABLE` гарантує: результат такий, ніби транзакції йшли одна за одною. Ціна — повтори та стеження за прочитаним. Захист діє, лише коли **всі** учасники мають цей рівень.

## 5. Блокування рядків

| Команда | Кого зупиняє |
|---|---|
| `SELECT` | нікого |
| `FOR KEY SHARE` | видалення та зміну ключа (так діють зовнішні ключі) |
| `FOR SHARE` | будь-яку зміну |
| `FOR NO KEY UPDATE` | зміни й `FOR SHARE`; так діє звичайний `UPDATE` |
| `FOR UPDATE` | усе, крім звичайного читання |

«Прочитати, подумати, записати» з блокуванням:

```text
A=> BEGIN;
A   BEGIN
A=> SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;
A    balance
A   ---------
A        100
A   (1 row)
B=> BEGIN;
B   BEGIN
B=> SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;
B   … waiting
A=> UPDATE accounts SET balance = 20 WHERE id = 1;
A   UPDATE 1
A=> COMMIT;
A   COMMIT
B    balance
B   ---------
B         20
B   (1 row)
B=> ROLLBACK;
B   ROLLBACK
```

`B` дочекався й побачив уже 20. Варіанти очікування:

- `NOWAIT` — одразу помилка `55P03`;
- `SKIP LOCKED` — пропустити зайняті: черги;
- `SET LOCAL lock_timeout = '2s'` — чекати не довше.

## 6. Чотири способи не втратити зміну

| Спосіб | Коли |
|---|---|
| одна команда з умовою | обчислення вміщується в SQL — **перший вибір** |
| `SELECT ... FOR UPDATE` | логіка в коді, конфлікти часті |
| стовпець `version` | між читанням і записом — людина з формою |
| `SERIALIZABLE` і повтор | правило охоплює багато рядків |

Оптимістичне блокування:

```sql
CREATE TABLE docs (id int PRIMARY KEY, body text, version int NOT NULL DEFAULT 1);
INSERT INTO docs VALUES (1, 'draft');
UPDATE docs SET body = 'from Anna', version = version + 1 WHERE id = 1 AND version = 1 RETURNING version;
UPDATE docs SET body = 'from Bob', version = version + 1 WHERE id = 1 AND version = 1 RETURNING version;
SELECT * FROM docs;
```

```text
 version
---------
       2
(1 row)

 version
---------
(0 rows)

 id |   body    | version
----+-----------+---------
  1 | from Anna |       2
(1 row)
```

Bob отримав нуль рядків: дані змінилися, треба перечитати.

## 7. Взаємне блокування

```text
A=> BEGIN;
A   BEGIN
A=> UPDATE accounts SET balance = balance - 1 WHERE id = 1;
A   UPDATE 1
B=> BEGIN;
B   BEGIN
B=> UPDATE accounts SET balance = balance - 1 WHERE id = 2;
B   UPDATE 1
A=> UPDATE accounts SET balance = balance + 1 WHERE id = 2;
A   … waiting
B=> UPDATE accounts SET balance = balance + 1 WHERE id = 1;
B   … waiting
A   ERROR:  deadlock detected
A   DETAIL:  Process 54302 waits for ShareLock on transaction 2415; blocked by process 54314.
A   Process 54314 waits for ShareLock on transaction 2414; blocked by process 54302.
A   HINT:  See server log for query details.
A   CONTEXT:  while updating tuple (0,2) in relation "accounts"
A=> ROLLBACK;
A   ROLLBACK
B   UPDATE 1
B=> COMMIT;
B   COMMIT
```

Через секунду (`deadlock_timeout`) сервер помічає коло й скасовує одну з транзакцій з кодом `40P01`.

Профілактика:

- брати рядки в **сталому порядку**: `ORDER BY id FOR UPDATE`;
- короткі транзакції без зовнішніх викликів;
- повтор за `40P01`, як і за `40001`.

## 8. Блокування таблиць

| Режим | Хто бере | З чим конфліктує |
|---|---|---|
| ACCESS SHARE | `SELECT` | лише ACCESS EXCLUSIVE |
| ROW EXCLUSIVE | `INSERT`, `UPDATE`, `DELETE` | з SHARE і сильнішими |
| SHARE UPDATE EXCLUSIVE | `VACUUM`, `CREATE INDEX CONCURRENTLY`, `VALIDATE` | сам із собою та DDL |
| SHARE | `CREATE INDEX` | із записом |
| ACCESS EXCLUSIVE | `DROP`, `TRUNCATE`, більшість `ALTER TABLE` | з усім |

Небезпека — **черга**: `ALTER TABLE` чекає на довгий `SELECT`, а всі наступні запити чекають на `ALTER`.

```text
A=> BEGIN;
A   BEGIN
A=> SELECT count(*) FROM accounts;
A    count
A   -------
A        2
A   (1 row)
B=> ALTER TABLE accounts ADD COLUMN note text;
B   … waiting
C=> SELECT count(*) FROM accounts;
C   … waiting
A=> COMMIT;
A   COMMIT
B   ALTER TABLE
C    count
C   -------
C        2
C   (1 row)
```

Тому в міграціях: `SET lock_timeout = '2s'` і кілька спроб.

## 9. Хто кого тримає

```text
A=> BEGIN;
A   BEGIN
A=> UPDATE accounts SET balance = 1 WHERE id = 1;
A   UPDATE 1
B=> UPDATE accounts SET balance = 2 WHERE id = 1;
B   … waiting
C=> SELECT application_name, state, wait_event_type, cardinality(pg_blocking_pids(pid)) AS blocked_by, left(query, 44) AS query
    FROM pg_stat_activity WHERE datname = 'shop' AND pid <> pg_backend_pid() ORDER BY 1;
C    application_name |        state        | wait_event_type | blocked_by |                    query
C   ------------------+---------------------+-----------------+------------+----------------------------------------------
C    sessA            | idle in transaction | Client          |          0 | UPDATE accounts SET balance = 1 WHERE id = 1
C    sessB            | active              | Lock            |          1 | UPDATE accounts SET balance = 2 WHERE id = 1
C   (2 rows)
A=> COMMIT;
A   COMMIT
B   UPDATE 1
```

`idle in transaction` у того, хто тримає, — класична картина: застосунок відкрив транзакцію й пішов робити щось інше. Захист: `idle_in_transaction_session_timeout`, `transaction_timeout`.

## 10. Дорадчі блокування

Замок на довільне число, не прив'язаний до рядків:

```text
A=> SELECT pg_try_advisory_lock(42) AS got;
A    got
A   -----
A    t
A   (1 row)
B=> SELECT pg_try_advisory_lock(42) AS got;
B    got
B   -----
B    f
B   (1 row)
A=> SELECT pg_advisory_unlock(42) AS released;
A    released
A   ----------
A    t
A   (1 row)
B=> SELECT pg_try_advisory_lock(42) AS got;
B    got
B   -----
B    t
B   (1 row)
```

Застосування: одна копія планувальника, одна міграція водночас, «один імпорт на клієнта»: `pg_advisory_xact_lock(hashtext('import:' || $1))`. Варіант `xact` знімається сам наприкінці транзакції — він безпечніший і працює через PgBouncer.

## 11. Правила транзакцій у застосунку

1. Коротко: лише запити, без HTTP-викликів і роздумів.
2. Дані збирають і перевіряють **до** `BEGIN`.
3. Помилка — завжди `ROLLBACK`, і з'єднання повертається в пул чистим.
4. Повтор за `40001` і `40P01`: уся функція, з паузою та межею спроб.
5. Дії назовні (лист, платіж) — після `COMMIT` або через outbox.
6. Відповідь на `COMMIT` може не дійти: повтор мусить бути безпечним.

## 12. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Транзакція сама захищає від гонок» | У Read Committed «прочитав і записав» губить зміни |
| «Repeatable Read = Serializable» | Аномалія запису лишається |
| «Читання блокує запис» | Ні, крім `FOR SHARE`/`FOR UPDATE` |
| «`SELECT` теж чекатиме на рядок» | Він бачить попередню версію |
| «Блокування знімається після `UPDATE`» | Лише після `COMMIT` чи `ROLLBACK` |
| «Deadlock — помилка бази» | Різний порядок у коді; база його розв'язала |
| «Відкрита без діла транзакція нешкідлива» | Тримає блокування й не дає прибирати |
| «`ROLLBACK` повертає номер послідовності» | Ні |

## 13. Шпаргалка

| Потреба | Запис |
|---|---|
| Усе або нічого | `BEGIN; ... COMMIT;` |
| Відступити | `SAVEPOINT s; ... ROLLBACK TO s;` |
| Стабільний звіт | `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;` |
| Суворо | `ISOLATION LEVEL SERIALIZABLE` + повтор |
| Взяти рядок | `SELECT ... FOR UPDATE` |
| Черга | `FOR UPDATE SKIP LOCKED` |
| Хто блокує | `pg_blocking_pids(pid)` |
| Не чекати вічно | `SET LOCAL lock_timeout = '2s'` |
| Один виконавець | `pg_try_advisory_lock(n)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Розшифруйте ACID.

**2.** Який рівень ізоляції типовий?

**3.** Що видно іншим до `COMMIT`?

**4.** Чи блокує `SELECT` рядок?

**5.** Коли знімається блокування рядка?

**6.** Що таке `SAVEPOINT`?

**7.** Чим `FOR UPDATE` відрізняється від `UPDATE`?

**8.** Код помилки серіалізації та взаємного блокування?

**9.** Навіщо `SKIP LOCKED`?

**10.** Чому довга транзакція шкідлива, навіть якщо лише читає?

### Рівень 2. Передбачте

**11.**

```text
A=> BEGIN;
A=> DELETE FROM accounts WHERE id = 1;
B=> SELECT count(*) FROM accounts;
A=> ROLLBACK;
B=> SELECT count(*) FROM accounts;
```

**12.**

```text
A=> BEGIN ISOLATION LEVEL REPEATABLE READ;
B=> UPDATE accounts SET balance = 7 WHERE id = 1;
A=> SELECT balance FROM accounts WHERE id = 1;
A=> COMMIT;
```

**13.**

```text
A=> BEGIN;
A=> UPDATE accounts SET balance = 60 WHERE id = 1;
B=> UPDATE accounts SET owner = 'X' WHERE balance = 100;
A=> COMMIT;
B=> SELECT owner, balance FROM accounts ORDER BY id;
```

**14.**

```text
A=> BEGIN;
A=> SELECT id FROM accounts WHERE id = 1 FOR UPDATE;
B=> SELECT id FROM accounts WHERE id = 1 FOR UPDATE NOWAIT;
B=> SELECT id FROM accounts ORDER BY id FOR UPDATE SKIP LOCKED;
A=> COMMIT;
```

**15.**

```sql
BEGIN;
INSERT INTO accounts VALUES (1, 'Dup', 0);
SELECT count(*) FROM accounts;
COMMIT;
SELECT count(*) FROM accounts;
```

**16.**

```sql
BEGIN;
UPDATE accounts SET balance = 1 WHERE id = 1;
SAVEPOINT a;
UPDATE accounts SET balance = 2 WHERE id = 1;
SAVEPOINT b;
UPDATE accounts SET balance = 3 WHERE id = 1;
ROLLBACK TO a;
COMMIT;
SELECT balance FROM accounts WHERE id = 1;
```

**17.**

```text
A=> CREATE TABLE p (id int PRIMARY KEY); CREATE TABLE c (p_id int REFERENCES p);
A=> INSERT INTO p VALUES (1);
A=> BEGIN;
A=> INSERT INTO c VALUES (1);
B=> UPDATE p SET id = id WHERE id = 1;
B=> DELETE FROM p WHERE id = 1;
A=> COMMIT;
```

**18.**

```sql
BEGIN;
SELECT now() AS t \gset
SELECT pg_sleep(0.05) IS NOT NULL AS slept;
SELECT now() = :'t' AS same_now, clock_timestamp() > :'t' AS clock_moved;
COMMIT;
```

**19.**

```text
A=> BEGIN;
A=> TRUNCATE accounts;
B=> SELECT count(*) FROM accounts;
A=> ROLLBACK;
```

**20.**

```text
A=> BEGIN;
A=> SELECT pg_advisory_xact_lock(7) IS NOT NULL AS locked;
B=> SELECT pg_try_advisory_xact_lock(7);
A=> COMMIT;
B=> SELECT pg_try_advisory_xact_lock(7);
```

### Рівень 3. Напишіть

**21.** Переказ, що не допускає мінуса й взаємних блокувань.

**22.** Захистіть звіт із п'яти запитів від змін між ними.

**23.** Узяти 10 задач із черги.

**24.** Гарантуйте не більш як 5 активних бронювань на користувача.

**25.** Оптимістичне оновлення профілю.

**26.** Забезпечте, щоб нічну задачу виконував лише один сервер.

**27.** Знайдіть, хто блокує кого, з текстами запитів.

**28.** Псевдокод повтору транзакції.

**29.** Безпечна міграція з `ALTER TABLE`.

**30.** Вставка пакета, де окремі хибні рядки пропускаються.

### Рівень 4. Діагноз

**31.** Раз на тиждень баланс «сам» збільшується. Код: `SELECT balance`, `balance + x`, `UPDATE balance = $1`.

**32.** Після міграції з одним `ADD COLUMN` сайт лежав 4 хвилини.

**33.** `idle in transaction` 40 хвилин.

**34.** Взаємні блокування під час масового оновлення товарів.

**35.** `could not serialize access` сиплеться сотнями.

**36.** Таблиця виросла вдесятеро, хоча рядків стільки ж.

**37.** Два запити, кожен по 5 мс, разом тривають 3 секунди.

**38.** Усі запити до таблиці висять, хоча ніхто нічого не змінює.

**39.** Унікальну пошту перевірили в `SERIALIZABLE`, а отримали `23505`, а не `40001`. Чому?

**40.** Після `ROLLBACK` у номерах замовлень дірка. Помилка?

### Рівень 5. Рішення

**41.** `FOR UPDATE` чи `version` для редактора статей?

**42.** Коли вмикати `SERIALIZABLE` для всього застосунку?

**43.** Списання коштів і виклик платіжної системи: порядок дій.

**44.** Клієнт не отримав відповіді на `COMMIT`. Дії?

**45.** Гарячий рядок: 2 000 оновлень лічильника за секунду.

**46.** Чи потрібна транзакція для одного `SELECT`?

**47.** Як перевірити паралельну поведінку автоматичним тестом?

**48.** Порівняйте замок у Redis і дорадчий замок.

**49.** Транзакція на 2 години для перенесення даних: чим замінити?

**50.** Поясніть новому колезі: «чому `if (stock > 0)` у коді — помилка».

### Відповіді

**1.** Атомарність, узгодженість, ізоляція, довговічність.

**2.** Read Committed.

**3.** Попередні підтверджені версії.

**4.** Ні.

**5.** Наприкінці транзакції.

**6.** Точка всередині транзакції, до якої можна відступити.

**7.** Лише блокує, нічого не змінюючи й не створюючи версії.

**8.** `40001` і `40P01`.

**9.** Паралельні робітники беруть різні рядки, не чекаючи.

**10.** Знімок не дає прибирати версії, видалені після його початку; `ACCESS SHARE` стримує `ALTER`.

**11.**

```text
A=> BEGIN;
A   BEGIN
A=> DELETE FROM accounts WHERE id = 1;
A   DELETE 1
B=> SELECT count(*) FROM accounts;
B    count
B   -------
B        2
B   (1 row)
A=> ROLLBACK;
A   ROLLBACK
B=> SELECT count(*) FROM accounts;
B    count
B   -------
B        2
B   (1 row)
```

**12.** Знімок береться з першим запитом, а не з `BEGIN`: чужа зміна встигла.

```text
A=> BEGIN ISOLATION LEVEL REPEATABLE READ;
A   BEGIN
B=> UPDATE accounts SET balance = 7 WHERE id = 1;
B   UPDATE 1
A=> SELECT balance FROM accounts WHERE id = 1;
A    balance
A   ---------
A          7
A   (1 row)
A=> COMMIT;
A   COMMIT
```

**13.** Умову перевірено знову на новій версії: баланс уже 60, рядок не підходить.

```text
A=> BEGIN;
A   BEGIN
A=> UPDATE accounts SET balance = 60 WHERE id = 1;
A   UPDATE 1
B=> UPDATE accounts SET owner = 'X' WHERE balance = 100;
B   … waiting
A=> COMMIT;
A   COMMIT
B   UPDATE 0
B=> SELECT owner, balance FROM accounts ORDER BY id;
B    owner | balance
B   -------+---------
B    Anna  |      60
B    Bob   |      50
B   (2 rows)
```

**14.**

```text
A=> BEGIN;
A   BEGIN
A=> SELECT id FROM accounts WHERE id = 1 FOR UPDATE;
A    id
A   ----
A     1
A   (1 row)
B=> SELECT id FROM accounts WHERE id = 1 FOR UPDATE NOWAIT;
B   ERROR:  could not obtain lock on row in relation "accounts"
B=> SELECT id FROM accounts ORDER BY id FOR UPDATE SKIP LOCKED;
B    id
B   ----
B     2
B   (1 row)
A=> COMMIT;
A   COMMIT
```

**15.** Після помилки все відхиляється, `COMMIT` діє як `ROLLBACK`.

```text
ERROR:  duplicate key value violates unique constraint "accounts_pkey"
DETAIL:  Key (id)=(1) already exists.
ERROR:  current transaction is aborted, commands ignored until end of transaction block
 count
-------
     2
(1 row)
```

**16.** Точка `b` зникла разом із відступом до `a`; лишилося значення 1.

```text
 balance
---------
       1
(1 row)
```

**17.** Посилання бере `FOR KEY SHARE`: звичайному оновленню воно не заважає, видалення чекає, а потім натрапляє на дитину.

```text
A=> CREATE TABLE p (id int PRIMARY KEY); CREATE TABLE c (p_id int REFERENCES p);
A   CREATE TABLE
A   CREATE TABLE
A=> INSERT INTO p VALUES (1);
A   INSERT 0 1
A=> BEGIN;
A   BEGIN
A=> INSERT INTO c VALUES (1);
A   INSERT 0 1
B=> UPDATE p SET id = id WHERE id = 1;
B   UPDATE 1
B=> DELETE FROM p WHERE id = 1;
B   … waiting
A=> COMMIT;
A   COMMIT
B   ERROR:  update or delete on table "p" violates foreign key constraint "c_p_id_fkey" on table "c"
B   DETAIL:  Key (id)=(1) is still referenced from table "c".
```

**18.** `now()` — час початку транзакції.

```text
 slept
-------
 t
(1 row)

 same_now | clock_moved
----------+-------------
 t        | t
(1 row)
```

**19.** `TRUNCATE` бере ACCESS EXCLUSIVE — чекає навіть читання.

```text
A=> BEGIN;
A   BEGIN
A=> TRUNCATE accounts;
A   TRUNCATE TABLE
B=> SELECT count(*) FROM accounts;
B   … waiting
A=> ROLLBACK;
A   ROLLBACK
B    count
B   -------
B        2
B   (1 row)
```

**20.**

```text
A=> BEGIN;
A   BEGIN
A=> SELECT pg_advisory_xact_lock(7) IS NOT NULL AS locked;
A    locked
A   --------
A    t
A   (1 row)
B=> SELECT pg_try_advisory_xact_lock(7);
B    pg_try_advisory_xact_lock
B   ---------------------------
B    f
B   (1 row)
A=> COMMIT;
A   COMMIT
B=> SELECT pg_try_advisory_xact_lock(7);
B    pg_try_advisory_xact_lock
B   ---------------------------
B    t
B   (1 row)
```

**21.**

```sql
BEGIN;
SELECT id FROM accounts WHERE id IN (2, 1) ORDER BY id FOR UPDATE;
UPDATE accounts SET balance = balance - 30 WHERE id = 1 AND balance >= 30 RETURNING balance;
UPDATE accounts SET balance = balance + 30 WHERE id = 2 RETURNING balance;
COMMIT;
```

```text
 id
----
  1
  2
(2 rows)

 balance
---------
      70
(1 row)

 balance
---------
      80
(1 row)
```

Код перевіряє, що перший `UPDATE` повернув рядок, інакше `ROLLBACK`.

**22.** `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`.

**23.** `WITH p AS (SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED) UPDATE jobs SET state = 'running' FROM p WHERE jobs.id = p.id RETURNING jobs.*`.

**24.** Заблокувати рядок користувача `FOR UPDATE`, порахувати, вставити. Або лічильник `active <= 5` з `CHECK` у рядку користувача.

**25.** `UPDATE ... SET ..., version = version + 1 WHERE id = $1 AND version = $2`; нуль рядків — конфлікт.

**26.** `pg_try_advisory_lock(номер)` на окремому з'єднанні; не взяв — вийти.

**27.** `SELECT w.pid, w.query, b.pid AS blocker, b.state, b.query FROM pg_stat_activity w JOIN pg_stat_activity b ON b.pid = ANY (pg_blocking_pids(w.pid))`.

**28.** Цикл до 5 спроб: `BEGIN` → функція → `COMMIT`; якщо код `40001` чи `40P01` — `ROLLBACK`, випадкова пауза 20–200 мс, наступна спроба; інші помилки — далі.

**29.** `SET lock_timeout = '2s'`; у циклі з повторами; лише одна швидка зміна; довгі перевірки — `NOT VALID` і `VALIDATE`.

**30.** Проміжна таблиця й перевірка `pg_input_is_valid`, `ON CONFLICT DO NOTHING`; `SAVEPOINT` на рядок — лише для малих пакетів.

**31.** Втрачене оновлення: два процеси прочитали те саме. `SET balance = balance + $1`.

**32.** `ALTER` чекав на довгий запит, решта — за ним у черзі. `lock_timeout`.

**33.** Застосунок не закрив транзакцію: виняток без `ROLLBACK`, очікування зовнішнього сервісу. Обірвати, знайти місце за `application_name` та `query`, задати час очікування.

**34.** Різні процеси оновлюють товари в різному порядку. Сортувати за `id` перед зміною.

**35.** Багато транзакцій на тих самих даних: скоротити, читати менше (індекси), зменшити паралельність, для гарячих місць — `FOR UPDATE`.

**36.** Старі версії не прибираються: довга транзакція, покинутий слот реплікації або вимкнений autovacuum.

**37.** Один чекає на блокування іншого в довгій транзакції: час самого запиту малий.

**38.** У черзі стоїть DDL, що чекає на давній `SELECT`.

**39.** Унікальність перевіряється індексом негайно, раніше за перевірку серіалізації. Обробляти обидва коди.

**40.** Ні, послідовності не відкочуються.

**41.** `version`: людина думає хвилинами, тримати блокування не можна.

**42.** Складні правила між рядками, помірне навантаження, готова обробка повторів. Код стає простішим, але кожна транзакція мусить уміти повторитися.

**43.** Транзакція 1: резерв коштів і запис «платіж створюється» з ключем → виклик ззовні з цим ключем → транзакція 2: підтвердити або повернути. Завислі перевіряє окремий процес.

**44.** Перевірити стан за ключем ідемпотентності або просто повторити ту саму операцію з тим самим ключем.

**45.** Розкласти на кілька рядків, накопичувати й писати пакетом, або вставляти події й згортати.

**46.** Ні: один запит уже має власний знімок.

**47.** Два з'єднання в тесті, кроки по черзі, перевірка результату; для гонок — `Promise.all` на десятки викликів і перевірка інваріанта.

**48.** Дорадчий зникає разом зі з'єднанням і не потребує ще одного сервера, але займає з'єднання. Замок у Redis має строк дії: якщо робота триває довше, виконавців стане двоє.

**49.** Порції по кілька тисяч рядків із `COMMIT`, ключ продовження, повторюваність.

**50.** Між перевіркою і записом інший покупець устиг те саме. Перевірка має бути в самому записі: `UPDATE ... WHERE stock > 0`, а рішення — за кількістю змінених рядків.
