# PostgreSQL з Node.js

Драйвер `pg` дає простий доступ: рядок запиту, масив параметрів, рядки у відповідь. Складність — навколо: пул з'єднань, транзакції, типи, помилки, повтори, потоки. Нотатка показує надійний шар доступу до бази на чистому `pg`, роботу через PgBouncer і типізований Drizzle, а також тести зі справжньою базою.

Пов'язані нотатки: [[14 Транзакції, MVCC і блокування|Транзакції, MVCC і блокування]], [[20 Безпека і ролі|Безпека і ролі]], [[10 Зміна даних|Зміна даних]], [[24 Практика|Практика]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти роботу з базою

### Таксопарк

З'єднання — машина з водієм: викликати нову довго й дорого. Пул — стоянка: взяв, поїхав, повернув. Не повернув — стоянка порожня.

### Бланк із пропусками

Запит — бланк, параметри — вписані значення. Бланк неможливо переписати через пропуск: тому немає ін'єкцій.

### Телефонна розмова

Транзакція — одна розмова з одним співрозмовником. Кожен `pool.query` може потрапити до **іншого** — тому транзакція потребує одного клієнта.

### Перекладач на кордоні

Між SQL і JavaScript стоїть перекладач типів. `bigint` і `numeric` він віддає рядками, бо число в JavaScript їх не вмістить точно.

### Ключовий приклад чотирма способами

```js
import pg from 'pg';

const pool = new pg.Pool({ max: 5 });
await pool.query('CREATE TABLE users (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, balance numeric(10, 2) NOT NULL)');

const { rows } = await pool.query('INSERT INTO users (name, balance) VALUES ($1, $2), ($3, $4) RETURNING *', ['Anna', 100, "O'Brien", '50.10']);
console.log(rows);

const evil = "x' OR '1'='1";
console.log((await pool.query('SELECT * FROM users WHERE name = $1', [evil])).rowCount);
console.log({ total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount });
await pool.end();
```

```text
[
  { id: '1', name: 'Anna', balance: '100.00' },
  { id: '2', name: "O'Brien", balance: '50.10' }
]
0
{ total: 1, idle: 1, waiting: 0 }
```

1. **Таксопарк**: три запити обслужило одне з'єднання.
2. **Бланк**: лапка в імені й спроба ін'єкції — просто текст.
3. **Розмова**: тут транзакції немає, тому вистачило `pool.query`.
4. **Перекладач**: `id` і `balance` — рядки.

## 2. Пул

```js
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
  maxLifetimeSeconds: 1_800,
  statement_timeout: 15_000,
  application_name: 'shop-api',
});
pool.on('error', (error) => logger.error({ error }, 'idle client failed'));
```

- **Один пул на процес**, створений під час запуску.
- Без обробника `error` розрив незайнятого з'єднання зупинить процес.
- `max` × кількість процесів ≤ `max_connections` із запасом. Більше з'єднань не означає швидше: база на 8 ядер ефективно виконує близько 20 запитів водночас.
- `connectionTimeoutMillis` обов'язковий: типово запит чекає вільного з'єднання вічно.
- Під час зупинки: перестати приймати запити → `await pool.end()`.

```js
import pg from 'pg';

const pool = new pg.Pool({ max: 1, connectionTimeoutMillis: 200 });
const leaked = await pool.connect();
await pool.query('SELECT 1').catch((error) => console.log(error.message));
leaked.release();
console.log((await pool.query('SELECT 1 AS ok')).rows);
await pool.end();
```

```text
timeout exceeded when trying to connect
[ { ok: 1 } ]
```

Забутий `release()` — найчастіша причина «сайт завис через годину».

## 3. Параметри

```js
import pg from 'pg';

const pool = new pg.Pool();
await pool.query('CREATE TABLE products (id int PRIMARY KEY, name text, tags text[], meta jsonb)');
await pool.query('INSERT INTO products VALUES ($1, $2, $3, $4)', [1, 'Lamp', ['light', 'home'], { color: 'red' }]);
await pool.query('INSERT INTO products VALUES (2, $1, $2, $3)', ['Desk', [], JSON.stringify([1, 2])]);

console.log((await pool.query('SELECT name FROM products WHERE id = ANY($1)', [[1, 2, 3]])).rows);

const items = [{ id: 3, name: 'Chair' }, { id: 4, name: 'Shelf' }];
const inserted = await pool.query(
  'INSERT INTO products (id, name) SELECT * FROM unnest($1::int[], $2::text[]) RETURNING id',
  [items.map((i) => i.id), items.map((i) => i.name)],
);
console.log(inserted.rows);
console.log((await pool.query('SELECT meta, tags FROM products WHERE id <= 2 ORDER BY id')).rows);
await pool.end();
```

```text
[ { name: 'Lamp' }, { name: 'Desk' } ]
[ { id: 3 }, { id: 4 } ]
[
  { meta: { color: 'red' }, tags: [ 'light', 'home' ] },
  { meta: [ 1, 2 ], tags: [] }
]
```

- Список — `= ANY($1)` з масивом, а не `IN ($1, $2, ...)`.
- Багато рядків — `unnest` кількох масивів: один текст запиту для будь-якої кількості.
- Масив JavaScript стає **масивом PostgreSQL**; для `jsonb` з масивом потрібен `JSON.stringify`.
- `undefined` і `null` стають `NULL`.
- Імена стовпців параметром не передати: дозволений перелік.

```js
const sortable = { name: 'name', newest: 'created_at DESC' };
const orderBy = sortable[req.query.sort] ?? 'id';
```

## 4. Типи

| PostgreSQL | JavaScript | Порада |
|---|---|---|
| `int`, `float8` | `number` | |
| `bigint`, `count(*)` | `string` | `BigInt` або `::int`, якщо вміщується |
| `numeric` | `string` | десяткова бібліотека або цілі копійки |
| `timestamptz` | `Date` | до мілісекунд: мікросекунди губляться |
| `date` | `Date` опівночі **місцевого** часу | залиште рядком |
| `jsonb` | об'єкт | |

```js
import pg from 'pg';

const types = { getTypeParser: (oid, format) => {
  if (oid === pg.types.builtins.DATE) return (value) => value;
  if (oid === pg.types.builtins.INT8) return BigInt;
  return pg.types.getTypeParser(oid, format);
} };
const pool = new pg.Pool({ types });
const sql = "SELECT count(*) AS n, 9007199254740993::bigint AS big, 0.1::numeric + 0.2 AS exact, date '2026-12-23' AS day, timestamptz '2026-12-23 10:00:00.123456+00' AS at";
console.log((await pool.query(sql)).rows[0]);
await pool.end();
```

```text
{
  n: 1n,
  big: 9007199254740993n,
  exact: '0.3',
  day: '2026-12-23',
  at: 2026-12-23T10:00:00.123Z
}
```

## 5. Транзакції

```js
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

export const pool = new pg.Pool({ max: 10 });
pool.on('error', (error) => console.error('idle client:', error.message));

const RETRYABLE = new Set(['40001', '40P01']);

export async function transaction(work, { isolation = 'READ COMMITTED', attempts = 5 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const client = await pool.connect();
    let broken;
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch((e) => { broken = e; });
      if (!RETRYABLE.has(error.code) || attempt >= attempts) throw error;
    } finally {
      client.release(broken);
    }
    await sleep(Math.random() * 20 * 2 ** attempt);
  }
}
```

```js
import { pool, transaction } from './db.mjs';

await pool.query('CREATE TABLE accounts (id int PRIMARY KEY, balance int NOT NULL CHECK (balance >= 0))');
await pool.query('INSERT INTO accounts VALUES (1, 100), (2, 0)');

let runs = 0;
const move = () => transaction(async (tx) => {
  runs++;
  const { rows } = await tx.query('SELECT balance FROM accounts WHERE id = 1');
  await tx.query('UPDATE accounts SET balance = $1 WHERE id = 1', [rows[0].balance - 10]);
  await tx.query('UPDATE accounts SET balance = balance + 10 WHERE id = 2');
}, { isolation: 'SERIALIZABLE', attempts: 20 });

await Promise.all(Array.from({ length: 5 }, move));
console.log((await pool.query('SELECT * FROM accounts ORDER BY id')).rows, { retried: runs > 5 });

await transaction((tx) => tx.query('UPDATE accounts SET balance = balance - 1000 WHERE id = 1'))
  .catch((error) => console.log(error.code, error.constraint));
console.log(pool.idleCount === pool.totalCount);
await pool.end();
```

```text
[ { id: 1, balance: 50 }, { id: 2, balance: 50 } ] { retried: true }
23514 accounts_balance_check
true
```

- Усі запити транзакції — через **той самий** `tx`. Один `pool.query` усередині вийде за її межі.
- `work` може виконатися кілька разів: жодних листів і платежів усередині.
- Зламане з'єднання (`release(error)`) не повертається в пул.

## 6. Помилки

```js
import pg from 'pg';

const pool = new pg.Pool();
await pool.query('CREATE TABLE users (id int PRIMARY KEY, email text NOT NULL CONSTRAINT users_email_key UNIQUE)');
await pool.query("INSERT INTO users VALUES (1, 'a@x.ua')");

class Conflict extends Error { constructor(message) { super(message); this.status = 409; } }

async function register(id, email) {
  try {
    await pool.query('INSERT INTO users VALUES ($1, $2)', [id, email]);
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'users_email_key') throw new Conflict('email is taken');
    throw error;
  }
}
await register(2, 'a@x.ua').catch((e) => console.log(e.status, e.message));
await register(2, null).catch((e) => console.log(e.code, e.column));
await pool.end();
```

```text
409 email is taken
23502 email
```

| Код | Зміст | Відповідь |
|---|---|---|
| `23505` | дублікат | 409 |
| `23503` | немає посилання | 404 або 409 |
| `23502`, `23514` | `NULL`, `CHECK` | 400 |
| `40001`, `40P01` | конфлікт | повтор |
| `57014` | скасовано за часом | 503 |
| `08*`, `57P01`, `ECONNRESET` | з'єднання | повтор, якщо дія безпечна |

Текст помилки бази користувачеві не показують: у ньому назви таблиць і значення.

## 7. Великі результати

`pool.query` тримає всі рядки в пам'яті. Для мільйонів — потік або курсор; для імпорту — `COPY`.

```js
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import pg from 'pg';
import QueryStream from 'pg-query-stream';
import { from as copyFrom } from 'pg-copy-streams';

const pool = new pg.Pool();
await pool.query('CREATE TABLE points (id int, v int)');
const client = await pool.connect();
try {
  const lines = Readable.from((function* () { for (let i = 1; i <= 100_000; i++) yield `${i}\t${i % 7}\n`; })());
  await pipeline(lines, client.query(copyFrom('COPY points FROM STDIN')));

  let sum = 0, count = 0;
  for await (const row of client.query(new QueryStream('SELECT v FROM points', [], { batchSize: 1000 }))) { sum += row.v; count++; }
  console.log({ count, sum });
} finally {
  client.release();
}
await pool.end();
```

```text
{ count: 100000, sum: 300000 }
```

`COPY` у 5–20 разів швидший за окремі вставки. Потік тримає з'єднання весь час: обмежте кількість водночас.

## 8. LISTEN / NOTIFY

```js
import { once } from 'node:events';
import pg from 'pg';

const listener = new pg.Client();
await listener.connect();
await listener.query('LISTEN jobs');

const pool = new pg.Pool();
const received = once(listener, 'notification');
await pool.query('SELECT pg_notify($1, $2)', ['jobs', JSON.stringify({ id: 7 })]);
const [message] = await received;
console.log(message.channel, JSON.parse(message.payload));
await listener.end();
await pool.end();
```

```text
jobs { id: 7 }
```

- Окреме постійне з'єднання, не з пулу.
- Повідомлення не зберігаються: хто не слухав, той пропустив. Це лише дзвінок «перевір таблицю», а правда — в таблиці.
- До 8000 байтів: передавайте `id`.

## 9. PgBouncer

Зовнішній пул для багатьох процесів і безсерверних функцій: тисячі клієнтів на десятки справжніх з'єднань.

| Режим | З'єднання належить клієнту |
|---|---|
| `session` | до від'єднання |
| `transaction` | на час транзакції — **типовий вибір** |
| `statement` | на один запит |

```bash
cat > pgbouncer.ini <<'INI'
[databases]
shop = host=localhost port=5432 user=postgres
[pgbouncer]
listen_addr = 127.0.0.1
listen_port = 6543
unix_socket_dir =
auth_type = any
pool_mode = transaction
default_pool_size = 2
max_client_conn = 500
max_prepared_statements = 100
logfile = pgbouncer.log
pidfile = pgbouncer.pid
INI
pgbouncer -q -d pgbouncer.ini
sleep 0.5
cat > many.mjs <<'JS'
import pg from 'pg';
const clients = await Promise.all(Array.from({ length: 50 }, async () => { const c = new pg.Client({ port: 6543 }); await c.connect(); return c; }));
const pids = await Promise.all(clients.map((c) => c.query('SELECT pg_backend_pid() AS pid, pg_sleep(0.005)')));
console.log('clients:', clients.length, 'server connections:', new Set(pids.map((r) => r.rows[0].pid)).size);
await Promise.all(clients.map((c) => c.end()));
JS
node many.mjs
kill $(cat pgbouncer.pid)
```

```text
clients: 50 server connections: 2
```

У режимі `transaction` **не працює** стан сесії: `SET` (лише `SET LOCAL`), `LISTEN`, сесійні дорадчі замки, тимчасові таблиці. Іменовані підготовлені запити працюють за `max_prepared_statements > 0`.

## 10. Drizzle: типи без зайвої магії

```ts
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, desc, eq, sql, sum } from 'drizzle-orm';
import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import pg from 'pg';

const users = pgTable('users', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
});
const orders = pgTable('orders', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer('user_id').notNull().references(() => users.id),
  total: integer().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

const pool = new pg.Pool();
const db = drizzle({ client: pool });
await db.execute(sql`CREATE TABLE users (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL)`);
await db.execute(sql`CREATE TABLE orders (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id int NOT NULL REFERENCES users, total int NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);

const [anna] = await db.insert(users).values({ name: 'Anna' }).returning();
await db.transaction(async (tx) => {
  await tx.insert(orders).values([{ userId: anna.id, total: 40 }, { userId: anna.id, total: 60 }]);
});

const query = db.select({ name: users.name, spent: sum(orders.total).mapWith(Number) })
  .from(users).innerJoin(orders, eq(orders.userId, users.id)).where(and(eq(users.id, anna.id))).groupBy(users.id).orderBy(desc(users.name));
console.log(query.toSQL());
console.log(await query);
await pool.end();
```

```text
{
  sql: 'select "users"."name", sum("orders"."total") from "users" inner join "orders" on "orders"."user_id" = "users"."id" where "users"."id" = $1 group by "users"."id" order by "users"."name" desc',
  params: [ 1 ]
}
[ { name: 'Anna', spent: 100 } ]
```

| Інструмент | Коли |
|---|---|
| `pg` | повний контроль, мало залежностей |
| Drizzle, Kysely | типи + запити, схожі на SQL |
| Prisma | швидкий старт, власна мова схеми |
| `pgtyped`, `sqlc` | типи з вашого SQL |

Який би не був вибір: дивіться на справжній SQL, стережіться N+1 і пишіть складні звіти чистим SQL.

## 11. Тести

Справжній PostgreSQL, а не заміна: Testcontainers або локальний сервер. Ізоляція — на вибір:

- **транзакція з `ROLLBACK`** на тест: найшвидше, але не для коду з власними транзакціями;
- `TRUNCATE` перед кожним тестом;
- **база з шаблону** для кожного файла: `CREATE DATABASE test_1 TEMPLATE app_template`.

```js
import assert from 'node:assert/strict';
import pg from 'pg';

const admin = new pg.Client();
await admin.connect();
await admin.query('CREATE DATABASE template_app');
const setup = new pg.Client({ database: 'template_app' });
await setup.connect();
await setup.query('CREATE TABLE stock (id int PRIMARY KEY, qty int NOT NULL); INSERT INTO stock VALUES (1, 3)');
await setup.end();

await admin.query('CREATE DATABASE test_1 TEMPLATE template_app');
const pool = new pg.Pool({ database: 'test_1' });
const buy = () => pool.query('UPDATE stock SET qty = qty - 1 WHERE id = 1 AND qty > 0 RETURNING qty');
const results = await Promise.all(Array.from({ length: 20 }, buy));
assert.equal(results.filter((r) => r.rowCount === 1).length, 3);
assert.equal((await pool.query('SELECT qty FROM stock')).rows[0].qty, 0);
console.log('20 buyers, 3 items: ok');
await pool.end();
await admin.query('DROP DATABASE test_1');
await admin.end();
```

```text
20 buyers, 3 items: ok
```

## 12. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Новий `Pool` на кожен запит» | Один на процес |
| «`pool.query('BEGIN')` починає транзакцію» | Наступний запит може піти іншим з'єднанням |
| «`count(*)` — число» | Рядок |
| «Більший пул — швидше» | Черга переїде в базу |
| «`Promise.all` на одному клієнті паралельний» | Один клієнт виконує по черзі |
| «`IN ($1)` з масивом» | `= ANY($1)` |
| «Повторю будь-яку помилку» | Лише серіалізацію, взаємне блокування і безпечні дії |
| «Мок бази в тестах досить» | Він не перевірить ні SQL, ні обмежень |

## 13. Шпаргалка

| Потреба | Код |
|---|---|
| Запит | `pool.query('... $1', [value])` |
| Транзакція | `client = await pool.connect()`, `BEGIN`, `finally release()` |
| Список | `WHERE id = ANY($1)` |
| Масова вставка | `unnest($1::int[], $2::text[])` |
| Імпорт | `pg-copy-streams` |
| Потік | `pg-query-stream` |
| Один рядок або `null` | `rows[0] ?? null` |
| Клієнт для RLS | `SELECT set_config('app.tenant', $1, true)` у транзакції |
| Зупинка | `await pool.end()` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Навіщо пул?

**2.** Чому параметри безпечні?

**3.** Чому `bigint` приходить рядком?

**4.** Чому транзакція потребує одного клієнта?

**5.** Що станеться без `release()`?

**6.** Навіщо `pool.on('error')`?

**7.** Що означає `23505`?

**8.** Режим `transaction` у PgBouncer?

**9.** Коли потрібен `COPY`?

**10.** Чим `LISTEN` ненадійний?

### Рівень 2. Передбачте

**11.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
const { rows } = await c.query('SELECT 1::int + 1 AS a, 1::bigint + 1 AS b, 1::numeric + 1 AS c, true AS d, NULL AS e');
console.log(rows[0]);
await c.end();
```

**12.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
const r = await c.query('SELECT 1 AS id, 2 AS id');
console.log(r.rows);
console.log((await c.query({ text: 'SELECT 1 AS id, 2 AS id', rowMode: 'array' })).rows);
await c.end();
```

**13.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
await c.query('SELECT * FROM (VALUES (1), (2)) t (id) WHERE id IN ($1)', [[1, 2]]).catch((e) => console.log(e.code));
console.log((await c.query('SELECT * FROM (VALUES (1), (2)) t (id) WHERE id = ANY($1)', [[1, 2]])).rowCount);
await c.end();
```

**14.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
await c.query('CREATE TABLE t (id int)');
const r = await c.query('UPDATE t SET id = 1');
console.log(r.rowCount, r.rows, r.command);
await c.end();
```

**15.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
await c.query('BEGIN');
await c.query('SELECT 1 / 0').catch((e) => console.log(e.code, e.message));
await c.query('SELECT 1').catch((e) => console.log(e.code));
await c.query('ROLLBACK');
console.log((await c.query('SELECT 1 AS ok')).rows[0].ok);
await c.end();
```

**16.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
const r = await c.query('SELECT 1 AS a; SELECT 2 AS b');
console.log(Array.isArray(r), r.map((x) => x.rows[0]));
await c.query('SELECT $1::int; SELECT 2', [1]).catch((e) => console.log(e.code));
await c.end();
```

**17.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
const { rows } = await c.query('SELECT $1::jsonb AS a, $2::jsonb AS b', [{ x: undefined, y: null }, JSON.stringify([1, 2])]);
console.log(rows[0]);
await c.end();
```

**18.**

```js
import pg from 'pg';
const c = new pg.Client({ statement_timeout: 50 }); await c.connect();
await c.query('SELECT pg_sleep(1)').catch((e) => console.log(e.code));
await c.end();
```

**19.**

```js
import pg from 'pg';
const pool = new pg.Pool({ max: 3 });
const pids = await Promise.all([1, 2, 3, 4, 5, 6].map(() => pool.query('SELECT pg_backend_pid() AS pid, pg_sleep(0.02)')));
console.log(new Set(pids.map((r) => r.rows[0].pid)).size);
await pool.end();
```

**20.**

```js
import pg from 'pg';
const c = new pg.Client(); await c.connect();
const at = '2026-12-23T10:00:00.123456Z';
const { rows } = await c.query('SELECT $1::timestamptz AS d', [at]);
console.log(rows[0].d.toISOString(), (await c.query('SELECT $1::timestamptz = $2::timestamptz AS same', [at, rows[0].d])).rows[0].same);
await c.end();
```

### Рівень 3. Напишіть

**21.** Функцію `one(sql, params)`, що повертає рядок або `null`, а на двох падає.

**22.** Сторінку за ключем із курсором у вигляді рядка.

**23.** Обробник `PATCH` із довільним набором дозволених полів.

**24.** Обгортку, що задає клієнта для RLS.

**25.** Робітника черги з `SKIP LOCKED`.

**26.** Вивантаження таблиці в HTTP-відповідь потоком.

**27.** Коректну зупинку сервера.

**28.** Перевірку стану `/health`.

**29.** Завантаження пов'язаних даних без N+1.

**30.** Журналювання повільних запитів.

### Рівень 4. Діагноз

**31.** `timeout exceeded when trying to connect` під навантаженням.

**32.** `sorry, too many clients already`.

**33.** Процес падає з `Connection terminated unexpectedly`.

**34.** Дата народження на день менша.

**35.** Частина змін лишилася після `ROLLBACK`.

**36.** `prepared statement "x" does not exist` через PgBouncer.

**37.** Пам'ять зростає до падіння під час звіту.

**38.** `could not determine data type of parameter $1`.

**39.** `invalid input syntax for type json` для масиву.

**40.** Безсерверні функції вичерпують з'єднання.

### Рівень 5. Рішення

**41.** Розмір пулу для 6 процесів і бази на 8 ядер?

**42.** ORM чи чистий SQL?

**43.** Де зберігати SQL?

**44.** Чи кешувати підготовлені запити?

**45.** Повтор після втрати з'єднання на `COMMIT`.

**46.** Як тестувати міграції?

**47.** Репліки для читання в коді?

**48.** `LISTEN/NOTIFY` чи брокер повідомлень?

**49.** Як перевіряти дані з бази в TypeScript?

**50.** Спроєктуйте шар доступу до даних для середнього сервісу.

### Відповіді

**1.** Відкриття з'єднання коштує мілісекунди й процес на сервері; пул використовує їх повторно.

**2.** Значення передаються окремо від тексту й ніколи не розбираються як SQL.

**3.** Число JavaScript точне лише до 2⁵³.

**4.** Транзакція прив'язана до з'єднання.

**5.** Пул вичерпається, запити чекатимуть.

**6.** Незайняте з'єднання може обірватися; без обробника процес зупиниться.

**7.** Порушено унікальність.

**8.** Серверне з'єднання належить клієнту лише на час транзакції.

**9.** Для масового завантаження.

**10.** Повідомлення не зберігаються для відсутніх.

**11.**

```text
{ a: 2, b: '2', c: '2', d: true, e: null }
```

**12.** Однакові імена перезаписуються: давайте псевдоніми.

```text
[ { id: 2 } ]
[ [ 1, 2 ] ]
```

**13.** Масив не є цілим числом.

```text
22P02
2
```

**14.**

```text
0 [] UPDATE
```

**15.** Після помилки транзакція приречена.

```text
22012 division by zero
25P02
1
```

**16.** Кілька запитів можливі лише без параметрів.

```text
true [ { a: 1 }, { b: 2 } ]
42601
```

**17.** `undefined` зникає, `null` лишається.

```text
{ a: { y: null }, b: [ 1, 2 ] }
```

**18.**

```text
57014
```

**19.** Не більше за `max`.

```text
3
```

**20.** `Date` має лише мілісекунди: для порівнянь передавайте вихідний рядок.

```text
2026-12-23T10:00:00.123Z false
```

**21.** `const { rows } = await db.query(sql, params); if (rows.length > 1) throw new Error('expected one row'); return rows[0] ?? null`.

**22.** `WHERE (created_at, id) < ($1::timestamptz, $2) ORDER BY created_at DESC, id DESC LIMIT $3 + 1`; курсор — `base64url(JSON([created_at::text, id]))`, час рядком, щоб не втратити мікросекунд.

**23.**

```js
const allowed = ['name', 'city', 'phone'];

function buildUpdate(id, body) {
  const fields = allowed.filter((key) => Object.hasOwn(body, key));
  if (!fields.length) return null;
  const set = fields.map((key, i) => `${key} = $${i + 2}`).join(', ');
  return { text: `UPDATE users SET ${set} WHERE id = $1 RETURNING *`, values: [id, ...fields.map((key) => body[key])] };
}
console.log(buildUpdate(7, { city: 'Lviv', phone: null, is_admin: true }));
```

```text
{
  text: 'UPDATE users SET city = $2, phone = $3 WHERE id = $1 RETURNING *',
  values: [ 7, 'Lviv', null ]
}
```

**24.** `withTenant = (tenant, work) => transaction(async (tx) => { await tx.query("SELECT set_config('app.tenant', $1, true)", [tenant]); return work(tx); })`.

**25.** Цикл: у транзакції взяти задачі `FOR UPDATE SKIP LOCKED` → позначити; виконати поза транзакцією; завершити; якщо порожньо — чекати на `NOTIFY` або 5 секунд.

**26.** `await pipeline(client.query(new QueryStream(sql)), toCsv, res)`, `finally client.release()`; якщо клієнт від'єднався, `pipeline` закриє потік.

**27.** `SIGTERM` → `server.close()` → дочекатися активних запитів із межею часу → зупинити робітників → `pool.end()`.

**28.** `SELECT 1` з коротким часом очікування для готовності; для «живості» базу не питати, інакше її збій перезапустить усі процеси.

**29.** Зібрати `id`, один запит `WHERE order_id = ANY($1)`, згрупувати `Map.groupBy`.

**30.** Обгортка навколо `query`: час, назва запиту, `rowCount`; понад 200 мс — попередження. Значення параметрів не писати.

**31.** Пул вичерпано: витік клієнтів, довгі транзакції або повільні запити. Дивитися `waitingCount` і `pg_stat_activity`.

**32.** Сума пулів більша за `max_connections`: зменшити, PgBouncer.

**33.** Немає обробника `error` у пулу або клієнта.

**34.** `date` став `Date` у місцевому поясі, а потім UTC. Залишати рядком.

**35.** Один із запитів пішов через `pool.query`, а не `tx.query`.

**36.** Режим `transaction` без `max_prepared_statements`: оновити й увімкнути або не давати запитам `name`.

**37.** Увесь результат у пам'яті: потік або курсор.

**38.** Базі нізвідки взяти тип: `$1::text`.

**39.** Драйвер перетворив масив на `{1,2}`: `JSON.stringify`.

**40.** Кожен екземпляр має свій пул: `max: 1` і зовнішній пул (PgBouncer, проксі хмари).

**41.** Орієнтир — близько 20–30 активних на базу: по 4–5 на процес.

**42.** Конструктор запитів із типами для звичайного, чистий SQL для складного. Прихований SQL — причина несподіванок.

**43.** Поруч із модулем, що його використовує: репозиторій замовлень, а не один файл на всіх.

**44.** Для дуже частих запитів — так, через `name`: економить розбір. Пам'ятати про загальний план і PgBouncer.

**45.** Результат невідомий: повторювати лише за наявності ключа ідемпотентності.

**46.** У CI: порожня база → усі міграції; копія попередньої версії з даними → нова міграція; порівняння схем.

**47.** Окремий пул для читання, що явно обирають у коді звітів і списків; після запису — головний.

**48.** До сотень подій за секунду й одна база — досить таблиці з `NOTIFY`. Кілька споживачів, повтор історії — брокер.

**49.** База гарантує типи стовпців, але не `jsonb`: його перевіряти схемою (zod). Для решти — типи зі схеми або згенеровані.

**50.** Один пул і `transaction`; репозиторії приймають `db | tx`; помилки бази перетворюються на доменні; `statement_timeout`; міграції окремою роллю; тести на справжній базі; журнал повільних запитів; показники пулу.
