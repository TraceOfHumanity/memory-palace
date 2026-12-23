# Драйвер Node.js

Офіційний пакет `mongodb` — тонкий і швидкий шар між застосунком і сервером. Більшість проблем із ним виникає не від запитів, а від життєвого циклу: зайві клієнти, вичерпаний пул, загублені курсори, неперевірені помилки. Нотатка розбирає підключення й пул, типізацію, операції та курсори, пакетні записи, часові межі, помилки, моніторинг, файли GridFS, організацію коду й тестування.

Пов'язані нотатки: [[04 Вставка і запити|Вставка і запити]], [[13 Транзакції і узгодженість|Транзакції і узгодженість]], [[17 Mongoose|Mongoose]], [[18 Безпека|Безпека]], [[MongoDB — зміст]].

---

## 1. Кілька способів зрозуміти драйвер

### Клієнт — «диспетчерська таксі»

`MongoClient` тримає парк з'єднань. Запит бере вільну машину й повертає її. Відкривати нову диспетчерську на кожну поїздку — безглуздо: клієнт один на весь процес.

### Драйвер — перекладач

Об'єкти JavaScript перетворюються на BSON і назад. На межі втрачаються чи змінюються типи: `undefined`, дати, великі числа.

### Курсор — «кран, а не відро»

`find` нічого не завантажує. Дані течуть порціями, поки їх читають. `toArray()` набирає повне відро — і воно має вміститися в пам'ять.

### Кожен виклик — мережева подорож

Мілісекунда на запит непомітна, тисяча послідовних — секунда. Тому групують, розпаралелюють і не просять зайвого.

### Ключовий приклад чотирма способами

Тисяча вставок.

```js
import { MongoClient } from 'mongodb';

const uri = 'mongodb://localhost:27017/?replicaSet=rs0';
const client = new MongoClient(uri, { maxPoolSize: 20 });
const c = client.db('shop').collection('items');
await c.insertOne({ warm: true });
const docs = () => Array.from({ length: 1000 }, (_, i) => ({ i }));

async function time(fn) {
  const t = performance.now();
  await fn();
  return performance.now() - t;
}

const perClient = await time(async () => {
  for (const d of docs().slice(0, 50)) {
    const own = new MongoClient(uri);
    await own.db('shop').collection('items').insertOne(d);
    await own.close();
  }
}) * 20;
const sequential = await time(async () => { for (const d of docs()) await c.insertOne(d); });
const parallel = await time(() => Promise.all(docs().map(d => c.insertOne(d))));
const batch = await time(() => c.insertMany(docs()));

console.log('new client is slowest:', perClient > sequential);
console.log('parallel beats sequential:', parallel < sequential);
console.log('insertMany is fastest:', batch < parallel);
await client.close();
```

```text
new client is slowest: true
parallel beats sequential: true
insertMany is fastest: true
```

1. **Клієнт на кожен запит**: щоразу нове з'єднання, знайомство з набором, автентифікація.
2. **Послідовно**: кожен чекає попереднього.
3. **Паралельно**: до двадцяти одночасно, решта в черзі пулу.
4. **`insertMany`**: одна команда замість тисячі.

## 2. Підключення й пул

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0', {
  appName: 'shop-api',
  maxPoolSize: 50,
  minPoolSize: 2,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
  waitQueueTimeoutMS: 2000
});
await client.connect();
console.log(await client.db('admin').command({ ping: 1 }).then(r => r.ok));
console.log(client.options.maxPoolSize, client.options.retryWrites);
await client.close();
```

```text
1
50 true
```

| Параметр | Типово | Значення |
|---|---|---|
| `maxPoolSize` | 100 | з'єднань на кожен вузол |
| `minPoolSize` | 0 | тримати готовими |
| `maxIdleTimeMS` | без межі | закривати бездіяльні |
| `waitQueueTimeoutMS` | без межі | скільки чекати вільного з'єднання |
| `serverSelectionTimeoutMS` | 30000 | скільки шукати придатний сервер |
| `retryWrites`, `retryReads` | `true` | один повтор після збою |

- `connect()` необов'язковий: перша операція підключить сама. Явний виклик показує помилку під час запуску, а не на першому запиті користувача.
- Загальна кількість з'єднань = процеси × пул. Десять контейнерів по 100 — тисяча з'єднань на первинному.
- У безсерверних функціях клієнт створюють поза обробником, щоб теплі виклики використовували його повторно, і зменшують пул.

### Один клієнт на процес

```ts
import { MongoClient, type Collection, type ObjectId } from 'mongodb';

export interface User {
  _id: ObjectId;
  email: string;
  name: string;
  age?: number;
  createdAt: Date;
}

export const client = new MongoClient(process.env.MONGO_URL ?? 'mongodb://localhost:27017/?replicaSet=rs0');
export const users: Collection<User> = client.db('shop').collection<User>('users');

export async function start() {
  await client.connect();
  await users.createIndex({ email: 1 }, { unique: true });
}
```

```ts
import { ObjectId } from 'mongodb';
import { client, start, users } from './db.ts';

await start();
const { insertedId } = await users.insertOne({ _id: new ObjectId(), email: 'anna@example.com', name: 'Anna', createdAt: new Date() });
const user = await users.findOne({ _id: insertedId }, { projection: { name: 1, email: 1 } });
console.log(user?.name, user?.email);
await client.close();
```

```text
Anna anna@example.com
```

Під час зупинки процесу закривають сервер HTTP, потім клієнта: `process.on("SIGTERM", async () => { server.close(); await client.close(); })`.

## 3. Типи TypeScript

- `collection<User>()` типізує фільтри, зміни й результат. Перевірки під час виконання немає: у базі може лежати що завгодно.
- `WithId<T>` — документ із `_id`, `OptionalId<T>` — для вставки, `Filter<T>` і `UpdateFilter<T>` — для функцій-обгорток.
- Проєкція не змінює тип результату сама: його вказують явно.

```ts
import { ObjectId, type Filter } from 'mongodb';
import { client, users, type User } from './db.ts';

await users.insertMany(['Bob', 'Carl'].map((name, i) => ({ _id: new ObjectId(), email: `${name}@example.com`.toLowerCase(), name, age: 20 + i * 20, createdAt: new Date() })));

function byAge(min?: number): Filter<User> {
  return min === undefined ? {} : { age: { $gte: min } };
}

type Card = Pick<User, 'name'>;
const cards = await users.find(byAge(30)).project<Card>({ _id: 0, name: 1 }).toArray();
console.log(cards);
await client.close();
```

```text
[ { name: 'Carl' } ]
```

### Перетворення типів

| JavaScript | BSON | Зворотно |
|---|---|---|
| ціле `5` | `int` | `number` |
| `5.5` | `double` | `number` |
| `Long`, `BigInt` | `long` | `number`, якщо вміщується, інакше `Long` |
| `Decimal128` | `decimal` | `Decimal128` |
| `Date` | `date` | `Date` |
| `undefined` | `null` | `null` |

```js
import { Decimal128, Long, MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('types');
await c.insertOne({ _id: 1, a: undefined, big: 9007199254740993n, price: Decimal128.fromString('0.10') });
await c.insertOne({ _id: 2, a: undefined }, { ignoreUndefined: true });
console.log(await c.findOne({ _id: 1 }));
console.log(await c.findOne({ _id: 2 }));
console.log((await c.findOne({ _id: 1 }, { useBigInt64: true })).big);
await client.close();
```

```text
{
  _id: 1,
  a: null,
  big: new Long('9007199254740993'),
  price: new Decimal128('0.10')
}
{ _id: 2 }
9007199254740993n
```

`ignoreUndefined: true` варто вмикати для всього клієнта. Небезпека `undefined` у фільтрі:

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('orders');
await c.insertMany([{ _id: 1, userId: 5 }, { _id: 2, userId: 6 }, { _id: 3 }]);
const userId = undefined;
console.log(await c.countDocuments({ userId }));
console.log(await c.countDocuments({ userId }, { ignoreUndefined: true }));
await client.close();
```

```text
1
3
```

У першому разі знайдено документи без поля, у другому фільтр зник і знайдено **все**. Для `deleteMany` це катастрофа: вхідні значення перевіряють до запиту.

## 4. Курсори

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0', { monitorCommands: true });
const c = client.db('shop').collection('nums');
await c.insertMany(Array.from({ length: 2500 }, (_, i) => ({ _id: i, n: i % 7 })));

const commands = [];
client.on('commandStarted', e => commands.push(e.commandName));

let sum = 0;
for await (const doc of c.find({}, { batchSize: 1000 })) sum += doc.n;
console.log(sum, commands);

commands.length = 0;
for await (const doc of c.find().batchSize(100)) if (doc._id === 5) break;
console.log(commands);

console.log(await c.find({ n: 3 }).sort({ _id: -1 }).limit(3).map(d => d._id).toArray());
await client.close();
```

```text
7497 [ 'find', 'getMore', 'getMore' ]
[ 'find', 'killCursors' ]
[ 2495, 2488, 2481 ]
```

- `for await` читає порціями й закриває курсор навіть після `break` (`killCursors`).
- `toArray()` — для завідомо малих результатів із `limit`.
- Перша порція — 101 документ, наступні — до 16 МБ, якщо не задано `batchSize`.
- Курсор, покинутий на 10 хвилин, сервер закриває.

### Потік у відповідь HTTP

```js
import { pipeline } from 'node:stream/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('rows');
await c.insertMany(Array.from({ length: 5000 }, (_, i) => ({ _id: i, name: 'item ' + i })));

let bytes = 0, lines = 0;
await pipeline(
  c.find().stream(),
  async function* (docs) { for await (const d of docs) yield JSON.stringify(d) + '\n'; },
  async function (chunks) { for await (const s of chunks) { bytes += s.length; lines++; } }
);
console.log(lines, bytes > 100000);
await client.close();
```

```text
5000 true
```

Експорт мільйона рядків займає сталу пам'ять: повільний отримувач сам гальмує читання.

## 5. Пакетний запис

```js
import { MongoBulkWriteError, MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('stock');
const r = await c.bulkWrite([
  { insertOne: { document: { _id: 'lamp', qty: 5 } } },
  { updateOne: { filter: { _id: 'desk' }, update: { $inc: { qty: 2 } }, upsert: true } },
  { updateOne: { filter: { _id: 'lamp' }, update: { $inc: { qty: 1 } } } }
]);
console.log(r.insertedCount, r.upsertedCount, r.modifiedCount);

try {
  await c.insertMany([{ _id: 'lamp' }, { _id: 'chair' }, { _id: 'desk' }, { _id: 'sofa' }], { ordered: false });
} catch (e) {
  if (!(e instanceof MongoBulkWriteError)) throw e;
  console.log(e.insertedCount, e.writeErrors.map(w => [w.index, w.code]));
}
await client.close();
```

```text
1 1 1
2 [ [ 0, 11000 ], [ 2, 11000 ] ]
```

З `ordered: false` помилка одного документа не зупиняє решту. Для імпорту файлу дані збирають у порції по 1000 і передають кожну в `bulkWrite`.

## 6. Помилки

```js
import { MongoClient, MongoServerError, ObjectId } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
await db.collection('users').createIndex({ email: 1 }, { unique: true });
await db.collection('users').insertOne({ email: 'a@example.com' });

async function describe(fn) {
  try { await fn(); return 'ok'; } catch (e) { return [e.name, e.code, e.keyValue].filter(Boolean); }
}
console.log(await describe(() => db.collection('users').insertOne({ email: 'a@example.com' })));
console.log(await describe(() => db.collection('users').find({ $bad: 1 }).toArray()));
console.log(await describe(() => new ObjectId('xyz')));
console.log(await describe(() => db.collection('users').find({ $where: 'sleep(500) || true' }, { maxTimeMS: 50 }).toArray()));
const dead = new MongoClient('mongodb://127.0.0.1:1', { serverSelectionTimeoutMS: 200 });
console.log(await describe(() => dead.db('x').command({ ping: 1 })));
console.log(MongoServerError.name);
await client.close();
```

```text
[ 'MongoServerError', 11000, { email: 'a@example.com' } ]
[ 'MongoServerError', 2 ]
[ 'BSONError' ]
[ 'MongoServerError', 50 ]
[ 'MongoServerSelectionError' ]
MongoServerError
```

| Помилка | Код відповіді HTTP |
|---|---|
| `E11000` (11000) | 409 — уже існує |
| `BSONError` від `new ObjectId` | 400 або 404 |
| 121 — валідатор | 400 чи 500 залежно від причини |
| `MaxTimeMSExpired` (50) | 503 або 504 |
| `MongoServerSelectionError` | 503 |
| `MongoNetworkError` | 503; драйвер уже повторив |

```js
import { MongoClient, ObjectId } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const users = client.db('shop').collection('users');
await users.createIndex({ email: 1 }, { unique: true });

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function create(email) {
  try {
    const { insertedId } = await users.insertOne({ email });
    return insertedId.toHexString();
  } catch (e) {
    if (e.code === 11000) throw new HttpError(409, `${Object.keys(e.keyPattern)[0]} already used`);
    throw e;
  }
}

async function get(id) {
  if (!ObjectId.isValid(id)) throw new HttpError(400, 'bad id');
  const user = await users.findOne({ _id: new ObjectId(id) });
  if (!user) throw new HttpError(404, 'not found');
  return user.email;
}

const id = await create('a@example.com');
console.log(await get(id));
for (const fn of [() => create('a@example.com'), () => get('xyz'), () => get('0'.repeat(24))]) await fn().catch(e => console.log(e.status, e.message));
await client.close();
```

```text
a@example.com
409 email already used
400 bad id
404 not found
```

## 7. Часові межі та скасування

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('slow');
await c.insertMany([{ _id: 1 }, { _id: 2 }]);
const slow = { $where: 'sleep(400) || true' };

const name = p => p.then(() => 'ok', e => [e.name, e.code]);
console.log(await name(c.find(slow, { maxTimeMS: 100 }).toArray()));
console.log(await name(c.find(slow, { signal: AbortSignal.timeout(100) }).toArray()));
await client.close();
```

```text
[ 'MongoServerError', 50 ]
[ 'MongoOperationTimeoutError', undefined ]
```

| Межа | Що обмежує |
|---|---|
| `maxTimeMS` | роботу сервера над запитом: сервер сам його зупиняє |
| `signal` | очікування в застосунку: зручно, коли користувач закрив сторінку |
| `waitQueueTimeoutMS` | очікування вільного з'єднання |
| `serverSelectionTimeoutMS` | пошук придатного сервера |

Обмежують обидва боки: `maxTimeMS` для сервера й `signal` для загального часу. Опція `timeoutMS` у драйвері 8 застаріла й **не діє**: приймається без помилки, але нічого не обмежує.

## 8. Спостереження

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0', { monitorCommands: true, maxPoolSize: 5 });
const stats = {};
client.on('commandSucceeded', e => {
  const s = stats[e.commandName] ??= { count: 0, ms: 0 };
  s.count++;
  s.ms += e.duration;
});
let checkedOut = 0, peak = 0;
client.on('connectionCheckedOut', () => { peak = Math.max(peak, ++checkedOut); });
client.on('connectionCheckedIn', () => { checkedOut--; });

const c = client.db('shop').collection('m');
await c.insertOne({ n: 1 });
await Promise.all(Array.from({ length: 40 }, () => c.findOne({ n: 1 })));
console.log(stats.find.count, stats.insert.count, 'at most 5 connections:', peak <= 5);
await client.close();
```

```text
40 1 at most 5 connections: true
```

Сорок паралельних запитів обслужили щонайбільше п'ять з'єднань; решта чекали. Якщо час очікування з'єднання росте — пул замалий або запити задовгі. Події дають змогу надсилати тривалість кожної команди в систему метрик.

## 9. GridFS

Файл понад 16 МіБ не вміститься в документ. GridFS ріже його на шматки по 255 КіБ у колекції `fs.chunks`, а опис зберігає у `fs.files`.

```js
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { GridFSBucket, MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
const bucket = new GridFSBucket(db, { bucketName: 'docs' });
await pipeline(Readable.from([Buffer.alloc(600000, 'a')]), bucket.openUploadStream('report.txt', { metadata: { owner: 7 } }));

const file = await db.collection('docs.files').findOne({ filename: 'report.txt' });
console.log(file.length, file.metadata, await db.collection('docs.chunks').countDocuments());

let size = 0;
for await (const part of bucket.openDownloadStreamByName('report.txt', { start: 0, end: 1000 })) size += part.length;
console.log(size);
await bucket.delete(file._id);
console.log(await db.collection('docs.chunks').countDocuments());
await client.close();
```

```text
600000 { owner: 7 } 3
1000
0
```

Для більшості застосунків кращий вибір — об'єктне сховище (S3 чи подібне) з посиланням у документі. GridFS доречний, коли файли мають реплікуватися й копіюватися разом із базою.

## 10. Організація коду

```ts
import { ObjectId, type Collection } from 'mongodb';
import { client, users, type User } from './db.ts';

class UserRepository {
  private readonly users: Collection<User>;

  constructor(users: Collection<User>) {
    this.users = users;
  }

  async create(input: Pick<User, 'email' | 'name'>) {
    const user: User = { _id: new ObjectId(), ...input, createdAt: new Date() };
    await this.users.insertOne(user);
    return user;
  }

  page(limit: number, after?: ObjectId) {
    return this.users.find(after ? { _id: { $gt: after } } : {}).sort({ _id: 1 }).limit(Math.min(limit, 100)).toArray();
  }
}

const repo = new UserRepository(users);
for (const name of ['Dan', 'Eva', 'Fay']) await repo.create({ name, email: `${name.toLowerCase()}@example.com` });
const first = await repo.page(2);
const second = await repo.page(2, first.at(-1)?._id);
console.log(first.map(u => u.name), second.map(u => u.name));
await client.close();
```

```text
[ 'Dan', 'Eva' ] [ 'Fay' ]
```

Репозиторій ховає назви полів бази й дає місце для перевірок; у тестах його створюють із колекцією тимчасової бази.

### Тести

```js
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');

async function withDb(fn) {
  const db = client.db('test_' + Math.random().toString(36).slice(2));
  try { await fn(db); } finally { await db.dropDatabase(); }
}

await Promise.all([1, 2, 3].map(n => withDb(async db => {
  await db.collection('users').insertMany(Array.from({ length: n }, () => ({})));
  assert.equal(await db.collection('users').countDocuments(), n);
})));
const { databases } = await client.db().admin().listDatabases();
console.log('leftovers:', databases.filter(d => d.name.startsWith('test_')).length);
await client.close();
```

```text
leftovers: 0
```

Окрема база на кожен тест дозволяє запускати їх паралельно. Сервер для тестів дає `mongodb-memory-server` або контейнер: [[02 Сервер, mongosh і підключення|Сервер, mongosh і підключення]]. Підставний об'єкт замість колекції не перевірить ні запитів, ні індексів.

## 11. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Відкрию клієнта в обробнику й закрию» | Один клієнт на процес |
| «`find` повертає масив» | Повертає курсор; `await` на ньому не дасть документів |
| «`toArray()` завжди зручніше» | Завантажує все в пам'ять |
| «Типи TypeScript гарантують форму даних» | Лише під час компіляції |
| «`undefined` у фільтрі нічого не змінить» | Перетвориться на `null` або зникне разом з умовою |
| «Пул більший — швидше» | Сервер отримає більше паралельної роботи; з певної межі повільніше |
| «Після `findOne({ _id: "..." })` знайде» | Рядок не дорівнює `ObjectId` |
| «Помилку мережі треба повторювати самому» | Один повтор уже зроблено; далі — з паузами й ключем ідемпотентності |

## 12. Шпаргалка

| Завдання | Код |
|---|---|
| Клієнт | `new MongoClient(uri, options)` |
| Колекція з типом | `client.db("shop").collection<User>("users")` |
| Один документ | `await c.findOne(filter, { projection })` |
| Перебір | `for await (const d of c.find(filter))` |
| Пакет | `await c.bulkWrite(ops, { ordered: false })` |
| Змінити й отримати | `await c.findOneAndUpdate(f, u, { returnDocument: "after" })` |
| Транзакція | `client.withSession(s => s.withTransaction(fn))` |
| Ідентифікатор з рядка | `ObjectId.isValid(id) && new ObjectId(id)` |
| Дублікат | `e.code === 11000` |
| Межа часу | `{ maxTimeMS: 2000, signal }` |
| Події | `client.on("commandSucceeded", ...)` |
| Закрити | `await client.close()` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки клієнтів має бути в застосунку?

**2.** Що повертає `collection.find()`?

**3.** Що виведе код?

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
await c.insertOne({ _id: 1, name: 'Anna' });
console.log(await c.findOne({ _id: 2 }));
console.log((await c.updateOne({ _id: 1 }, { $set: { name: 'Anna' } })).modifiedCount);
console.log((await c.deleteOne({ _id: 1 })).deletedCount);
await client.close();
```

**4.** Навіщо явно викликати `connect()`?

**5.** Як перетворити рядок з URL на `ObjectId`?

**6.** Який код помилки дубліката?

**7.** Чим `maxPoolSize` відрізняється від кількості клієнтів?

**8.** Як обмежити операцію двома секундами?

**9.** Що станеться з полем `undefined` при вставці?

**10.** Коли потрібен GridFS?

### Рівень 2. Запити

**11.** Виведіть імена користувачів, старших за 30, відсортовані, без `_id`.

**12.** Обробіть мільйон документів зі сталою пам'яттю.

**13.** Оновіть документ і отримайте нову версію.

**14.** Що виведе код?

```js
import { MongoClient, ObjectId } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
const _id = new ObjectId();
await c.insertOne({ _id });
console.log(await c.countDocuments({ _id: _id.toHexString() }));
console.log(await c.countDocuments({ _id: new ObjectId(_id.toHexString()) }));
const same = await c.findOne({ _id });
console.log(same._id === _id, same._id.equals(_id));
await client.close();
```

**15.** Виконайте три незалежні запити паралельно.

**16.** Додайте 500 товарів або оновіть наявні одним викликом.

**17.** Напишіть пагінацію за `_id`.

**18.** Чому `for (const u of users) await posts.find({ userId: u._id })` повільний і як виправити?

**19.** Порахуйте документи за статусом і поверніть об'єкт `{ new: 1, paid: 2 }`.

**20.** Прочитайте лише перші 5 документів і закрийте курсор.

### Рівень 3. Надійність

**21.** Поверніть 409 для дубліката пошти.

**22.** Захистіться від `undefined` у фільтрі видалення.

**23.** Реалізуйте повтор із паузами для тимчасових помилок.

**24.** Зупиніть процес коректно за SIGTERM.

**25.** Чому 20 контейнерів із типовим пулом можуть перевантажити сервер?

**26.** Застосунок зависає на 30 секунд, коли база недоступна. Чому і як зменшити?

**27.** Скасуйте запит, коли клієнт HTTP від'єднався.

**28.** Перевірка здоров'я `/health`: що викликати?

**29.** Чому `e.message.includes("duplicate")` погана перевірка?

**30.** Як не дати користувачеві передати `{ "$gt": "" }` замість пароля?

### Рівень 4. Типи й структура

**31.** Опишіть тип документа та тип для створення.

**32.** Перетворіть документ на відповідь API: `id` рядком, дата у ISO, без хешу пароля.

**33.** Перевірте документ із бази під час читання без бібліотек.

**34.** Збережіть суму 0.1 + 0.2 точно.

**35.** Збережіть і прочитайте `BigInt`.

**36.** Напишіть універсальну функцію `paginate(collection, filter, limit, after)`.

**37.** Напишіть функцію, що створює всі індекси під час запуску.

**38.** Де тримати рядок підключення?

**39.** Як організувати тести з базою паралельно?

**40.** Коли взяти Mongoose замість драйвера?

### Рівень 5. Практика

**41.** Імпортуйте 10 000 рядків порціями по 1000 з `upsert`.

**42.** Виміряйте кількість команд для N+1 та для `$in`.

**43.** Реалізуйте експорт у CSV потоком.

**44.** Зберіть статистику тривалості команд і виведіть найповільнішу.

**45.** Реалізуйте чергу задач із трьома паралельними обробниками.

**46.** Реалізуйте кеш запиту на 1 секунду, що об'єднує однакові одночасні запити.

**47.** Збережіть і прочитайте файл через GridFS із перевіркою хешу.

**48.** Напишіть міграції: функції з номерами, виконані записуються в колекцію.

**49.** Побудуйте HTTP-сервер із `POST /users` і `GET /users/:id` на `node:http`.

**50.** Складіть перевірний список налаштувань клієнта для робочого середовища.

### Відповіді

**1.** Один на процес.

**2.** Курсор `FindCursor`; запит вирушить при першому читанні.

**3.**

```text
null
0
1
```

Значення те саме, тому змін нуль.

**4.** Щоб помилка підключення виявилася під час запуску.

**5.** `ObjectId.isValid(id) ? new ObjectId(id) : null` і обробити `null` як 400 або 404.

**6.** 11000.

**7.** Клієнт один, а пул — кількість з'єднань усередині нього на кожен вузол.

**8.** `{ maxTimeMS: 2000 }` для сервера й `{ signal: AbortSignal.timeout(2000) }` для очікування в застосунку.

**9.** Збережеться `null`; з `ignoreUndefined: true` поле пропускається.

**10.** Файли понад 16 МіБ, які мають жити в базі.

**11.** `users.find({ age: { $gt: 30 } }).project({ _id: 0, name: 1 }).sort({ name: 1 }).toArray()`.

**12.** `for await (const doc of c.find())`.

**13.** `findOneAndUpdate(filter, update, { returnDocument: "after" })`.

**14.**

```text
0
1
false true
```

Два об'єкти `ObjectId` порівнюють через `equals`.

**15.** `const [a, b, c] = await Promise.all([users.findOne(...), orders.countDocuments(...), posts.find(...).limit(5).toArray()])`.

**16.** `c.bulkWrite(items.map(({ _id, ...rest }) => ({ updateOne: { filter: { _id }, update: { $set: rest }, upsert: true } })), { ordered: false })`.

**17.** `find(after ? { _id: { $gt: after } } : {}).sort({ _id: 1 }).limit(20)`; наступний `after` — `_id` останнього.

**18.** N+1 послідовних подорожей. Один запит `posts.find({ userId: { $in: ids } })` і групування через `Map`.

**19.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('orders');
await c.insertMany(['new', 'paid', 'paid'].map(status => ({ status })));
const rows = await c.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray();
console.log(Object.fromEntries(rows.map(r => [r._id, r.n])));
await client.close();
```

```text
{ new: 1, paid: 2 }
```

**20.** `find().limit(5).toArray()`: сервер сам закриє курсор. Або `break` усередині `for await`.

**21.** `catch (e) { if (e.code === 11000) return reply(409); throw e; }`.

**22.** Перевірити вхідні дані до запиту: `if (typeof userId !== "string") throw new Error("userId required")`; не покладатися на `ignoreUndefined`.

**23.**

```js
import { setTimeout as sleep } from 'node:timers/promises';

async function retry(fn, { attempts = 4, base = 10 } = {}) {
  for (let i = 1; ; i++) {
    try { return await fn(i); } catch (e) {
      const temporary = ['MongoNetworkError', 'MongoServerSelectionError'].includes(e.name);
      if (!temporary || i === attempts) throw e;
      await sleep(base * 2 ** i * (0.5 + Math.random() / 2));
    }
  }
}

const flaky = i => {
  if (i < 3) throw Object.assign(new Error('down'), { name: 'MongoNetworkError' });
  return `ok after ${i}`;
};
console.log(await retry(flaky));
console.log(await retry(() => { throw new Error('bug'); }).catch(e => e.message));
```

```text
ok after 3
bug
```

Повторювати можна лише ідемпотентні операції.

**24.** Перестати приймати нові запити (`server.close()`), дочекатися поточних, `await client.close()`, встановити граничний час на все.

**25.** 20 × 100 = 2000 з'єднань; кожне займає пам'ять і потік сервера. Пул 10–20 зазвичай достатній.

**26.** `serverSelectionTimeoutMS` типово 30 секунд. Поставити 2–5 секунд і повертати 503.

**27.** `const ac = new AbortController(); req.on("close", () => ac.abort()); c.find(filter, { signal: ac.signal })`.

**28.** `client.db("admin").command({ ping: 1 }, { signal: AbortSignal.timeout(1000) })`. Перевірка «процес живий» від бази залежати не повинна, інакше збій бази перезапустить усі контейнери.

**29.** Текст повідомлення може змінитися; код стабільний.

**30.** Перевіряти тип: `typeof password === "string"`; валідувати тіло запиту схемою.

**31.** `interface User { _id: ObjectId; email: string; createdAt: Date }` і `type NewUser = Omit<User, "_id" | "createdAt">`.

**32.**

```js
import { ObjectId } from 'mongodb';

const toDto = ({ _id, passwordHash, createdAt, ...rest }) => ({ id: _id.toHexString(), ...rest, createdAt: createdAt.toISOString() });
console.log(toDto({ _id: new ObjectId('65a000000000000000000001'), email: 'a@example.com', passwordHash: 'x', createdAt: new Date(0) }));
```

```text
{
  id: '65a000000000000000000001',
  email: 'a@example.com',
  createdAt: '1970-01-01T00:00:00.000Z'
}
```

Безпечніше перелічити дозволені поля явно.

**33.** Функція-охоронець: `const isUser = d => d && typeof d.email === "string" && d.createdAt instanceof Date`; невідповідні документи — у журнал.

**34.**

```js
import { Decimal128, MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
await c.insertOne({ _id: 1, a: Decimal128.fromString('0.1'), b: Decimal128.fromString('0.2') });
const [r] = await c.aggregate([{ $project: { sum: { $add: ['$a', '$b'] } } }]).toArray();
console.log(r.sum.toString(), 0.1 + 0.2);
await client.close();
```

```text
0.3 0.30000000000000004
```

**35.** Вставити `BigInt` напряму (зберігається як `long`), читати з `{ useBigInt64: true }`, інакше великі значення повернуться об'єктом `Long`.

**36.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
await c.insertMany(Array.from({ length: 7 }, (_, _id) => ({ _id, ok: _id !== 3 })));

async function paginate(collection, filter, limit, after) {
  const where = after === undefined ? filter : { $and: [filter, { _id: { $gt: after } }] };
  const docs = await collection.find(where).sort({ _id: 1 }).limit(limit + 1).toArray();
  const items = docs.slice(0, limit);
  return { ids: items.map(d => d._id), next: docs.length > limit ? items.at(-1)._id : null };
}

let page = await paginate(c, { ok: true }, 4);
console.log(page);
console.log(await paginate(c, { ok: true }, 4, page.next));
await client.close();
```

```text
{ ids: [ 0, 1, 2, 4 ], next: 4 }
{ ids: [ 5, 6 ], next: null }
```

Зайвий документ показує, чи є наступна сторінка, без окремого підрахунку.

**37.** Об'єкт `{ users: [{ key: { email: 1 }, unique: true }], orders: [...] }` і цикл `db.collection(name).createIndexes(list)`: повторний виклик нічого не змінює. Для великих баз — окремою міграцією, а не під час запуску кожного контейнера.

**38.** У змінній середовища або сховищі секретів; не в коді й не в журналі.

**39.** Один сервер на запуск, окрема база з випадковою назвою на файл або тест, видалення після завершення.

**40.** Коли потрібні схеми з перевіркою, значення за замовчуванням, хуки, `populate` і звична модель класів. Драйвер — коли важливі швидкість, агрегації та повний контроль.

**41.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('products');
async function* rows() { for (let i = 0; i < 10000; i++) yield { sku: 'S' + i, price: i % 100 }; }

async function flush(batch) {
  const r = await c.bulkWrite(batch.map(({ sku, ...rest }) => ({ updateOne: { filter: { _id: sku }, update: { $set: rest }, upsert: true } })), { ordered: false });
  return r.upsertedCount;
}
async function load() {
  let batch = [], added = 0;
  for await (const row of rows()) {
    batch.push(row);
    if (batch.length === 1000) { added += await flush(batch); batch = []; }
  }
  if (batch.length) added += await flush(batch);
  return added;
}
console.log(await load(), await load(), await c.countDocuments());
await client.close();
```

```text
10000 0 10000
```

Повторний імпорт нічого не додав.

**42.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0', { monitorCommands: true });
const db = client.db('shop');
await db.collection('users').insertMany(Array.from({ length: 30 }, (_, _id) => ({ _id })));
await db.collection('posts').insertMany(Array.from({ length: 90 }, (_, _id) => ({ _id, userId: _id % 30 })));
let count = 0;
client.on('commandStarted', () => count++);

const users = await db.collection('users').find().toArray();
for (const u of users) u.posts = await db.collection('posts').find({ userId: u._id }).toArray();
console.log('N+1:', count);

count = 0;
const again = await db.collection('users').find().toArray();
const posts = await db.collection('posts').find({ userId: { $in: again.map(u => u._id) } }).toArray();
const byUser = Map.groupBy(posts, p => p.userId);
for (const u of again) u.posts = byUser.get(u._id) ?? [];
console.log('$in:', count, again[5].posts.length);
await client.close();
```

```text
N+1: 31
$in: 2 3
```

**43.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
await c.insertMany([{ _id: 1, name: 'Desk, oak', price: 90 }, { _id: 2, name: 'Lamp "Sun"', price: 40 }]);
const cell = v => /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);

async function* csv(cursor, columns) {
  yield columns.join(',') + '\n';
  for await (const d of cursor) yield columns.map(k => cell(d[k] ?? '')).join(',') + '\n';
}
for await (const line of csv(c.find().sort({ _id: 1 }), ['_id', 'name', 'price'])) process.stdout.write(line);
await client.close();
```

```text
_id,name,price
1,"Desk, oak",90
2,"Lamp ""Sun""",40
```

У сервері: `Readable.from(csv(...)).pipe(res)`.

**44.** Підписатися на `commandSucceeded`, накопичувати `{ count, total, max }` за `commandName`, раз на хвилину надсилати в метрики; `Object.entries(stats).sort((a, b) => b[1].max - a[1].max)[0]`.

**45.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const jobs = client.db('shop').collection('jobs');
await jobs.insertMany(Array.from({ length: 12 }, (_, _id) => ({ _id, state: 'new' })));
const done = [];

async function worker(name) {
  for (;;) {
    const job = await jobs.findOneAndUpdate({ state: 'new' }, { $set: { state: 'work', name } }, { sort: { _id: 1 } });
    if (!job) return;
    done.push(job._id);
    await jobs.updateOne({ _id: job._id }, { $set: { state: 'done' } });
  }
}
await Promise.all(['a', 'b', 'c'].map(worker));
console.log(done.length, new Set(done).size, await jobs.countDocuments({ state: 'done' }));
await client.close();
```

```text
12 12 12
```

**46.**

```js
import { setTimeout as sleep } from 'node:timers/promises';

function cached(fn, ms) {
  const entries = new Map();
  return key => {
    const hit = entries.get(key);
    if (hit && hit.until > Date.now()) return hit.promise;
    const promise = fn(key).catch(e => { entries.delete(key); throw e; });
    entries.set(key, { promise, until: Date.now() + ms });
    return promise;
  };
}

let calls = 0;
const load = cached(async key => { calls++; await sleep(20); return key.toUpperCase(); }, 200);
console.log(await Promise.all([load('a'), load('a'), load('b')]), calls);
await sleep(250);
await load('a');
console.log(calls);
```

```text
[ 'A', 'A', 'B' ] 2
3
```

**47.**

```js
import { createHash, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { GridFSBucket, MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const bucket = new GridFSBucket(client.db('shop'));
const sha = b => createHash('sha256').update(b).digest('hex');
const data = randomBytes(700000);
const upload = bucket.openUploadStream('a.bin', { metadata: { sha256: sha(data) } });
await pipeline(Readable.from([data]), upload);
const file = await bucket.find({ _id: upload.id }).next();
const back = await buffer(bucket.openDownloadStream(upload.id));
console.log(back.length, sha(back) === file.metadata.sha256);
await client.close();
```

```text
700000 true
```

**48.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
const migrations = [
  ['001-index', () => db.collection('users').createIndex({ email: 1 }, { unique: true })],
  ['002-role', () => db.collection('users').updateMany({ role: { $exists: false } }, { $set: { role: 'user' } })]
];

async function migrate() {
  const applied = [];
  for (const [_id, run] of migrations) {
    if (await db.collection('migrations').findOne({ _id })) continue;
    await run();
    await db.collection('migrations').insertOne({ _id, at: new Date() });
    applied.push(_id);
  }
  return applied;
}
await db.collection('users').insertOne({ email: 'a@example.com' });
console.log(await migrate(), await migrate());
console.log((await db.collection('users').findOne()).role);
await client.close();
```

```text
[ '001-index', '002-role' ] []
user
```

Запис робиться після виконання, тож міграції мають бути ідемпотентними. Кілька контейнерів одночасно потребують замка.

**49.**

```js
import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { MongoClient, ObjectId } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const users = client.db('shop').collection('users');
await users.createIndex({ email: 1 }, { unique: true });

const server = createServer(async (req, res) => {
  const reply = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  try {
    const id = req.url.match(/^\/users\/([^/]+)$/)?.[1];
    if (req.method === 'POST' && req.url === '/users') {
      const { email } = await json(req);
      if (typeof email !== 'string') return reply(400, { error: 'email required' });
      const { insertedId } = await users.insertOne({ email });
      return reply(201, { id: insertedId });
    }
    if (req.method === 'GET' && id) {
      const user = ObjectId.isValid(id) && await users.findOne({ _id: new ObjectId(id) });
      return user ? reply(200, { id, email: user.email }) : reply(404, { error: 'not found' });
    }
    reply(404, { error: 'no route' });
  } catch (e) {
    reply(e.code === 11000 ? 409 : 500, { error: e.code === 11000 ? 'exists' : 'internal' });
  }
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/users`;
const post = body => fetch(base, { method: 'POST', body: JSON.stringify(body) });

const created = await post({ email: 'a@example.com' });
const { id } = await created.json();
console.log(created.status, (await post({ email: 'a@example.com' })).status, (await post({ email: { $gt: '' } })).status);
console.log((await fetch(`${base}/${id}`).then(r => r.json())).email, (await fetch(`${base}/zzz`)).status);
server.close();
await client.close();
```

```text
201 409 400
a@example.com 404
```

**50.**

- один клієнт, `appName` для журналу сервера;
- `maxPoolSize` = бюджет з'єднань / кількість процесів;
- `serverSelectionTimeoutMS` 5000, `maxTimeMS` для запитів користувача;
- `retryWrites`, `w: "majority"` — типові, не вимикати;
- кілька адрес і `replicaSet` або `mongodb+srv://`, TLS;
- секрети поза кодом, окремий користувач із мінімальними правами;
- коректне завершення та перевірка `ping`;
- події команд — у метрики.
