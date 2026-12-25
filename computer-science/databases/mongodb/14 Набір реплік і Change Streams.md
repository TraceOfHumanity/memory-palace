# Набір реплік і Change Streams

Один сервер рано чи пізно вимкнеться. Набір реплік тримає кілька копій даних, сам обирає нового головного й дає змогу оновлювати сервери без зупинки. Той самий журнал, яким репліки обмінюються змінами, доступний і застосунку через change streams. Нотатка розбирає будову набору, oplog, вибори й перемикання, відставання, види вузлів, відкат, а також підписку на зміни, відновлення після збою та типові застосування.

Пов'язані нотатки: [[13 Транзакції і узгодженість|Транзакції і узгодженість]], [[15 Шардинг|Шардинг]], [[19 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]], [[02 Сервер, mongosh і підключення|Сервер, mongosh і підключення]], [[MongoDB — зміст]].

---

## 1. Кілька способів зрозуміти реплікацію

### Набір реплік — «головний писар і переписувачі»

Усі розпорядження записує один писар (primary). Решта (secondary) переписують його книгу рядок за рядком. Захворів писар — переписувачі голосують, хто його замінить.

### Набір реплік — спільний журнал подій

Кожна зміна потрапляє в oplog — упорядкований список операцій. Хто застосує той самий список у тому самому порядку, отримає ті самі дані.

### Набір реплік — система, що рахує голоси

Рішення ухвалює більшість: з трьох вузлів — два, з п'яти — три. Меншість, відрізана мережею, не може обрати свого головного, тому двох одночасно чинних головних не буває.

### Change stream — «стрічка новин бази»

Той самий журнал, але в зручному вигляді: застосунок підписується й отримує кожну зміну, а після перерви продовжує з місця, де зупинився.

### Ключовий приклад чотирма способами

Треба дізнатися, що замовлення змінилося.

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
const orders = db.collection('orders');
await orders.insertOne({ _id: 1, status: 'new', updatedAt: new Date(0) });

const stream = orders.watch();
const streamed = [];
stream.on('change', c => streamed.push(c.updateDescription.updatedFields.status));
await sleep(300);

const polled = new Set();
let last = new Date(0);
for (const status of ['paid', 'packed', 'shipped']) {
  await orders.updateOne({ _id: 1 }, { $set: { status, updatedAt: new Date() } });
  await sleep(5);
}
for (const d of await orders.find({ updatedAt: { $gt: last } }).toArray()) polled.add(d.status);

const oplog = await client.db('local').collection('oplog.rs').countDocuments({ ns: 'shop.orders', op: 'u' });
await sleep(300);
console.log('poll:', [...polled]);
console.log('change stream:', streamed);
console.log('oplog updates >= 3:', oplog >= 3);
await stream.close();
await client.close();
```

```text
poll: [ 'shipped' ]
change stream: [ 'paid', 'packed', 'shipped' ]
oplog updates >= 3: true
```

1. **Опитування** за `updatedAt` бачить лише останній стан: проміжні загублено, видалення не помітити взагалі.
2. **Change stream** віддав кожну зміну по порядку.
3. **Oplog** містить те саме, але його формат внутрішній; читати його напряму не слід.
4. **Виклик у коді** після кожного запису теж можливий, проте не спрацює для змін з інших застосунків і загубиться при збої між записом і викликом.

## 2. Набір із трьох вузлів

```bash
mkdir -p rsdata
for i in 1 2 3; do
  nc -z 127.0.0.1 2720$i 2> /dev/null && continue
  mkdir -p rsdata/n$i
  nohup mongod --replSet rs1 --dbpath rsdata/n$i --port 2720$i --bind_ip 127.0.0.1 \
    --wiredTigerCacheSizeGB 0.25 > rsdata/n$i.log 2>&1 &
  echo $! > rsdata/n$i.pid
done
for i in 1 2 3; do until nc -z 127.0.0.1 2720$i 2> /dev/null; do sleep 0.1; done; done
```

```bash
bash start.sh
mongosh --quiet --port 27201 --eval '
rs.initiate({
  _id: "rs1",
  settings: { electionTimeoutMillis: 2000 },
  members: [
    { _id: 0, host: "127.0.0.1:27201", priority: 2 },
    { _id: 1, host: "127.0.0.1:27202" },
    { _id: 2, host: "127.0.0.1:27203" }
  ]
}).ok'
until mongosh --quiet --port 27201 --eval 'db.hello().isWritablePrimary' | grep -q true; do sleep 0.3; done
```

```text
1
```

```js
while (rs.status().members.filter(m => m.stateStr === "SECONDARY").length < 2) sleep(200)
rs.status().members.map(m => [m.name, m.stateStr, m.health])
db.hello().primary
rs.conf().members.map(m => [m.host, m.priority, m.votes])
db.items.insertOne({ _id: 1, n: 1 }, { writeConcern: { w: 3, wtimeout: 5000 } }).acknowledged
```

```text
[
  [ '127.0.0.1:27201', 'PRIMARY', 1 ],
  [ '127.0.0.1:27202', 'SECONDARY', 1 ],
  [ '127.0.0.1:27203', 'SECONDARY', 1 ]
]
127.0.0.1:27201
[
  [ '127.0.0.1:27201', 2, 1 ],
  [ '127.0.0.1:27202', 1, 1 ],
  [ '127.0.0.1:27203', 1, 1 ]
]
true
```

`w: 3` тепер підтверджено: запис є на всіх трьох.

Рядок підключення перелічує кілька вузлів і назву набору: `mongodb://a:27017,b:27017,c:27017/shop?replicaSet=rs1`. Драйвер сам дізнається, хто головний, і стежить за змінами.

### Читання з вторинного

```js
db.hello().secondary
db.items.findOne()
db.items.insertOne({ _id: 2 })
```

```text
true
{ _id: 1, n: 1 }
Uncaught MongoServerError[NotWritablePrimary]: not primary
```

Писати можна лише в первинний.

## 3. Oplog

```js
db.items.updateOne({ _id: 1 }, { $inc: { n: 5 } }).modifiedCount
db.items.updateMany({}, { $set: { seen: true } }).modifiedCount
db.getSiblingDB("local").oplog.rs.find({ ns: "shop.items" }, { _id: 0, op: 1, o: 1, o2: 1 }).sort({ $natural: 1 }).toArray().map(e => [e.op, e.o.diff ?? e.o])
db.getReplicationInfo().logSizeMB > 0
```

```text
1
1
[
  [ 'i', { _id: 1, n: 1 } ],
  [ 'u', { u: { n: 6 } } ],
  [ 'u', { i: { seen: true } } ]
]
true
```

- `$inc: 5` записано як `n: 6`: журнал містить **результат**, а не команду. Тому повторне застосування безпечне.
- `updateMany` розкладається на операцію для кожного документа; масове видалення сервер групує в записи `applyOps`, але всередині так само по одній операції на документ.
- Oplog — обмежена колекція. **Вікно oplog** — час, за який він заповнюється; вузол, що був відсутній довше, мусить копіювати всі дані наново (initial sync).
- Вікно має перевищувати найдовший простій; мінімум — доба, краще кілька. Збільшують `replSetResizeOplog` або `oplogMinRetentionHours`.

## 4. Перемикання

Коли вторинні не чують головного довше за `electionTimeoutMillis` (типово 10 секунд), один із них висувається. Перемагає той, хто має більшість голосів і не відстає від виборців.

```js
import fs from 'node:fs';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://127.0.0.1:27201,127.0.0.1:27202,127.0.0.1:27203/?replicaSet=rs1');
const log = client.db('shop').collection('log');
const primary = async () => (await client.db('admin').command({ hello: 1 })).primary;
await log.insertOne({ _id: -1 });
console.log('primary:', await primary());

let failed = 0, slowest = 0;
for (let i = 0; i < 40; i++) {
  if (i === 10) process.kill(Number(fs.readFileSync('rsdata/n1.pid', 'utf8')));
  const t = performance.now();
  await log.insertOne({ _id: i }).catch(() => failed++);
  slowest = Math.max(slowest, performance.now() - t);
}
console.log('failed writes:', failed, 'stored:', await log.countDocuments({ _id: { $gte: 0 } }));
console.log('slowest write under 10 s:', slowest < 10000);
console.log('primary changed:', await primary() !== '127.0.0.1:27201');
await client.close();
```

```text
primary: 127.0.0.1:27201
failed writes: 0 stored: 40
slowest write under 10 s: true
primary changed: true
```

Головний вузол вимкнено посеред записів, а застосунок не отримав жодної помилки: драйвер почекав на нового й повторив запис (`retryWrites`). Один запис лише тривав довше.

### Немає більшості — немає записів

```bash
kill $(cat rsdata/n2.pid)
until ! nc -z 127.0.0.1 27202 2> /dev/null; do sleep 0.2; done
until mongosh --quiet --port 27203 --eval 'db.hello().secondary' | grep -q true; do sleep 0.3; done
mongosh --quiet --port 27203 shop --eval 'print("primary:", db.hello().primary)'
mongosh --quiet "mongodb://127.0.0.1:27203/shop?replicaSet=rs1&readPreference=secondaryPreferred&serverSelectionTimeoutMS=1500" --eval 'db.log.countDocuments()'
mongosh --quiet "mongodb://127.0.0.1:27203/shop?replicaSet=rs1&serverSelectionTimeoutMS=1500" --eval 'db.log.insertOne({})'
```

```text
primary:
41
MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27201
```

З трьох вузлів лишився один: він не має більшості, стає вторинним, читати з нього можна, писати — ні. Це захист від двох головних у розірваній мережі.

### Повернення вузлів

```bash
bash start.sh
until mongosh --quiet --port 27201 --eval 'db.hello().isWritablePrimary' | grep -q true; do sleep 0.3; done
mongosh --quiet "mongodb://127.0.0.1:27201/shop?replicaSet=rs1" --eval '
while (rs.status().members.filter(m => m.stateStr === "SECONDARY").length < 2) sleep(200);
print(rs.status().members.map(m => m.stateStr));
print(db.log.countDocuments({ _id: { $gte: 0 } }))'
```

```text
[ 'PRIMARY', 'SECONDARY', 'SECONDARY' ]
40
```

Вузли наздогнали пропущене за oplog, а перший, з вищим `priority`, знову став головним.

### Планове перемикання

`rs.stepDown()` передає роль без аварії. Оновлення без зупинки: по черзі оновити вторинні, потім `rs.stepDown()` і оновити колишній головний.

## 5. Види вузлів

| Налаштування | Навіщо |
|---|---|
| `priority: 0` | ніколи не стане головним: далекий центр даних, слабша машина |
| `hidden: true` | невидимий застосунку: звіти, резервні копії |
| `secondaryDelaySecs: 3600` | навмисне відстає на годину: порятунок від помилкового видалення |
| `votes: 0` | не голосує; для наборів понад 7 голосів |
| `arbiterOnly: true` | голосує, але не має даних |
| `tags: { region: "eu" }` | читання й підтвердження за місцем |

- Кількість голосів має бути непарною: чотири вузли витримують стільки ж відмов, скільки три.

| Вузлів із голосом | Більшість | Витримує відмов |
|---|---|---|
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

- **Арбітр** здається дешевим третім, але коли один із двох вузлів із даними впаде, `w: "majority"` підтвердити нікому. Краще три вузли з даними.
- Вузли розміщують у різних зонах доступності: дві машини в одній стійці впадуть разом.

### Відставання

```js
rs.printSecondaryReplicationInfo()
```

Причини: слабший диск, важкі запити на вторинному, масові записи, мережа. Наслідки: застарілі читання, повільне `majority`, більший ризик відкату. Коли підтвердження більшості відстає, первинний сам сповільнює записи (flow control).

### Відкат (rollback)

Головний прийняв запис із `w: 1` і впав, не передавши його. Обрано нового; старий повертається й бачить операцію, якої ніхто не знає. Він її **скасовує**, зберігаючи документи в теці `rollback` у файлах BSON. З `w: "majority"` такий запис не був би підтверджений застосунку.

## 6. Change streams

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const orders = client.db('shop').collection('orders');
await orders.insertOne({ _id: 0 });

const stream = orders.watch([], { fullDocument: 'updateLookup' });
const seen = [];
stream.on('change', e => seen.push(e));
await sleep(300);

await orders.insertOne({ _id: 1, status: 'new', total: 40 });
await orders.updateOne({ _id: 1 }, { $set: { status: 'paid' }, $unset: { total: 1 } });
await orders.replaceOne({ _id: 1 }, { status: 'done' });
await orders.deleteOne({ _id: 1 });
await sleep(300);

for (const e of seen) console.log(e.operationType, e.documentKey, JSON.stringify(e.updateDescription ?? e.fullDocument ?? null));
await stream.close();
await client.close();
```

```text
insert { _id: 1 } {"_id":1,"status":"new","total":40}
update { _id: 1 } {"updatedFields":{"status":"paid"},"removedFields":["total"],"truncatedArrays":[]}
replace { _id: 1 } {"_id":1,"status":"done"}
delete { _id: 1 } null
```

| Поле події | Зміст |
|---|---|
| `_id` | мітка продовження (resume token) |
| `operationType` | `insert`, `update`, `replace`, `delete`, `drop`, `invalidate` та інші |
| `documentKey` | `_id` документа |
| `updateDescription` | змінені й видалені поля |
| `fullDocument` | документ: для `insert` і `replace` завжди, для `update` — за опцією |
| `wallTime`, `clusterTime` | час зміни |

- Приходять лише зміни, підтверджені більшістю, у порядку журналу.
- `updateLookup` дочитує документ **зараз**, а не на момент зміни: він може бути новішим або вже `null`.

### Фільтр

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const orders = client.db('shop').collection('orders');
await orders.insertMany([{ _id: 1, status: 'new' }, { _id: 2, status: 'new' }]);

const stream = orders.watch([
  { $match: { operationType: 'update', 'updateDescription.updatedFields.status': 'paid' } },
  { $project: { documentKey: 1 } }
]);
const seen = [];
stream.on('change', e => seen.push(e.documentKey._id));
await sleep(300);
await orders.updateOne({ _id: 1 }, { $set: { note: 'x' } });
await orders.updateOne({ _id: 2 }, { $set: { status: 'paid' } });
await sleep(300);
console.log(seen);
await stream.close();
await client.close();
```

```text
[ 2 ]
```

Фільтр виконує сервер, тож зайве не йде мережею. Поле `_id` події прибирати не можна: без нього не продовжити. Стежити можна за колекцією, базою (`db.watch`) або всім набором (`client.watch`).

### Стан до зміни

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
await db.createCollection('prices', { changeStreamPreAndPostImages: { enabled: true } });
const prices = db.collection('prices');
await prices.insertOne({ _id: 'lamp', price: 40 });

const stream = prices.watch([], { fullDocument: 'whenAvailable', fullDocumentBeforeChange: 'whenAvailable' });
const seen = [];
stream.on('change', e => seen.push([e.operationType, e.fullDocumentBeforeChange?.price, e.fullDocument?.price]));
await sleep(300);
await prices.updateOne({ _id: 'lamp' }, { $set: { price: 35 } });
await prices.deleteOne({ _id: 'lamp' });
await sleep(300);
console.log(seen);
await stream.close();
await client.close();
```

```text
[ [ 'update', 40, 35 ], [ 'delete', 35, undefined ] ]
```

Знімки до й після зміни займають додаткове місце; строк їх зберігання задає `changeStreamOptions.preAndPostImages.expireAfterSeconds`.

### Продовження після збою

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
const orders = db.collection('orders'), tokens = db.collection('tokens');
await orders.insertOne({ _id: 0 });
await db.createCollection('tokens');

async function worker(max) {
  const saved = await tokens.findOne({ _id: 'worker' });
  const stream = orders.watch([], saved ? { resumeAfter: saved.token } : {});
  const handled = [];
  if (!saved) {
    await stream.tryNext();
    await orders.insertMany([{ _id: 1 }, { _id: 2 }, { _id: 3 }]);
  }
  while (handled.length < max) {
    const e = await stream.next();
    handled.push(e.documentKey._id);
    await tokens.updateOne({ _id: 'worker' }, { $set: { token: e._id } }, { upsert: true });
  }
  await stream.close();
  return handled;
}

console.log('first run:', await worker(1));
await orders.insertOne({ _id: 4 });
console.log('after restart:', await worker(3));
await client.close();
```

```text
first run: [ 1 ]
after restart: [ 2, 3, 4 ]
```

- Мітку зберігають **після** обробки: збій між обробкою й збереженням дасть повтор, а не втрату. Отже, обробка має бути ідемпотентною.
- Короткі збої мережі драйвер долає сам.
- Якщо обробник лежав довше за вікно oplog, продовжити неможливо (`ChangeStreamHistoryLost`): потрібна повна звірка.
- Після `drop` або перейменування колекції приходить `invalidate`; починають з `startAfter`.

### Де застосовують

| Задача | Прийом |
|---|---|
| Оновлення екрана наживо | сервер слухає stream і розсилає через WebSocket або SSE |
| Скидання кешу | за `documentKey` |
| Копії в пошуку чи аналітиці | потік змін із міткою |
| Журнал дій | знімки до й після |
| Оновлення дубльованих полів | [[10 Моделювання даних\|зміна імені автора в дописах]] |

Не відкривають окремий stream на кожного користувача: один на процес сервера, а далі розподіл у пам'яті. Для черги задач із кількома обробниками краща колекція з `findOneAndUpdate`: change stream віддає кожну подію **всім** слухачам.

## 7. Реплікація — не резервна копія

Помилкове `deleteMany({})` за мить повториться на всіх вузлах. Від людських помилок захищають резервні копії та навмисно відсталий вузол: [[19 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]].

## 8. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Репліки прискорюють записи» | Кожен вузол виконує всі записи; масштабує запис лише шардинг |
| «Два вузли надійніші за один» | При відмові одного більшості немає — записів теж |
| «Репліка — це резервна копія» | Видалення реплікується |
| «Під час перемикання застосунок впаде» | Драйвер чекає й повторює; потрібні кілька адрес у рядку |
| «Чотири вузли краще за три» | Витримують ту саму одну відмову |
| «Change stream працює на окремому сервері» | Потрібен набір реплік |
| «`updateLookup` повертає документ на момент зміни» | Поточний стан |
| «Події приходять рівно один раз» | Після збою можливі повтори |
| «Мітку зберігають перед обробкою» | Після, інакше подію буде втрачено |

## 9. Шпаргалка

| Завдання | Команда |
|---|---|
| Створити набір | `rs.initiate({...})` |
| Стан | `rs.status()` |
| Склад | `rs.conf()` |
| Додати / прибрати | `rs.add("host:27017")`, `rs.remove("host:27017")` |
| Змінити склад | `cfg = rs.conf(); ...; rs.reconfig(cfg)` |
| Віддати роль | `rs.stepDown()` |
| Відставання | `rs.printSecondaryReplicationInfo()` |
| Вікно oplog | `rs.printReplicationInfo()` |
| Слухати зміни | `collection.watch(pipeline, options)` |
| Продовжити | `{ resumeAfter: token }` |
| Стан до зміни | `changeStreamPreAndPostImages` + `fullDocumentBeforeChange` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Хто в наборі приймає записи?

**2.** Скільки вузлів має бути живими з п'яти, щоб писати?

**3.** Що таке oplog?

**4.** Чому двох вузлів замало?

**5.** Що робить `rs.stepDown()`?

**6.** Напишіть рядок підключення до набору `rs0` з вузлами `a`, `b`, `c`.

**7.** Що таке change stream?

**8.** Чи працює `watch` на окремому сервері?

**9.** Які поля події оновлення показують, що саме змінилося?

**10.** Чому репліка не замінює резервну копію?

### Рівень 2. Реплікація

**11.** Чому в oplog `$inc` записано як готове значення?

**12.** Одна команда `updateMany` змінила 10 000 документів. Скільки записів в oplog і що з цього випливає?

**13.** Вікно oplog — 6 годин, вузол був вимкнений 8. Що станеться?

**14.** Чим арбітр гірший за третій вузол із даними?

**15.** Навіщо вузол із затримкою на годину?

**16.** Набір із п'яти: три вузли в центрі А, два в Б. Центр А згорів. Що буде й що робити?

**17.** Опишіть оновлення версії без зупинки.

**18.** Чому запис із `w: 1` може зникнути?

**19.** Що відбувається із застосунком під час виборів?

**20.** Що робить `priority: 0` і де це корисно?

### Рівень 3. Change streams

**21.** Виведіть лише події видалення.

**22.** Стежте за всією базою й виводьте колекцію та вид операції.

**23.** Отримайте попереднє значення поля.

**24.** Що виведе код?

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
await c.insertMany([{ _id: 1, n: 1 }, { _id: 2, n: 1 }]);
const stream = c.watch();
const seen = [];
stream.on('change', e => seen.push(e.operationType + e.documentKey._id));
await sleep(300);
await c.updateMany({}, { $set: { n: 2 } });
await c.updateMany({}, { $set: { n: 2 } });
await sleep(300);
console.log(seen);
await stream.close();
await client.close();
```

**25.** Коли зберігати мітку продовження?

**26.** Чому обробник має бути ідемпотентним?

**27.** Що таке `ChangeStreamHistoryLost` і як діяти?

**28.** Чому не варто відкривати stream на кожного користувача?

**29.** Чи прийдуть події скасованої транзакції? А підтвердженої?

**30.** Чим change stream відрізняється від черги повідомлень?

### Рівень 4. Практика зі змінами

**31.** Скидайте кеш у пам'яті за подіями.

**32.** Підтримуйте лічильник замовлень за статусами в пам'яті за подіями.

**33.** Копіюйте зміни колекції `a` в колекцію `b`.

**34.** Напишіть журнал дій зі станом до й після.

**35.** Зачекайте одну подію з обмеженням часу.

**36.** Прочитайте події як асинхронний ітератор.

**37.** Почніть читання з певного моменту часу.

**38.** Як отримати початковий стан і всі зміни після нього без пропусків?

**39.** Розподіліть події між чотирма обробниками, зберігши порядок для кожного документа.

**40.** Оновлюйте ім'я автора в дописах, коли змінюється користувач.

### Рівень 5. Проєктування

**41.** Спроєктуйте набір для сервісу в одному регіоні з трьома зонами.

**42.** Додайте вузол для звітів, який не впливає на решту.

**43.** Бюджет — дві машини. Що порадите?

**44.** Спроєктуйте оновлення екрана замовлень наживо для 5000 операторів.

**45.** Синхронізація з пошуковим рушієм: опишіть повний цикл.

**46.** Які показники реплікації відстежувати?

**47.** Перевірте кодом, що застосунок переживає перемикання.

**48.** Після аварії знайдено теку `rollback`. Що це і що робити?

**49.** Вторинний відстає на 10 хвилин. План дій.

**50.** Поясніть новачкові, чому набір із трьох вузлів продовжує роботу без одного, але зупиняє записи без двох.

### Відповіді

**1.** Лише первинний (primary).

**2.** Три.

**3.** Обмежена колекція `local.oplog.rs` з усіма змінами по порядку; з неї вторинні відтворюють дані.

**4.** Більшість із двох — два: відмова будь-якого зупиняє записи.

**5.** Головний добровільно віддає роль, і набір обирає нового.

**6.** `mongodb://a:27017,b:27017,c:27017/shop?replicaSet=rs0`.

**7.** Підписка на підтверджені зміни колекції, бази або всього набору.

**8.** Ні, потрібен набір реплік, хоча б з одного вузла.

**9.** `updateDescription.updatedFields` і `updateDescription.removedFields`.

**10.** Помилкове видалення чи псування даних застосунком реплікується на всі вузли.

**11.** Щоб повторне застосування запису давало той самий результат.

**12.** 10 000 змін: великі масові операції з'їдають вікно oplog і створюють відставання. Їх ділять на порції з паузами.

**13.** Потрібних записів уже немає; вузол повинен скопіювати всі дані наново.

**14.** Не має даних: після відмови одного з двох вузлів `majority` не підтвердити, а копія даних лишається одна.

**15.** Щоб повернути дані після помилкового видалення, поки воно туди не дійшло.

**16.** Лишилося два з п'яти — більшості немає, лише читання. Вручну: `rs.reconfig(cfg, { force: true })` з двома вузлами. Краще заздалегідь розподілити на три центри 2 + 2 + 1.

**17.** Оновити вторинні по одному, щоразу чекаючи стану `SECONDARY`; `rs.stepDown()`; оновити колишній головний; після перевірки — `setFeatureCompatibilityVersion`.

**18.** Головний упав, не передавши його; новий головний про нього не знає, і старий відкочує запис.

**19.** Записи чекають кілька секунд, поки драйвер знайде нового головного; повторювані операції завершуються успішно, решта може отримати помилку.

**20.** Вузол не стане головним: далекий регіон, слабка машина, вузол для звітів.

**21.** `collection.watch([{ $match: { operationType: "delete" } }])`.

**22.** `db.watch()` і `e.ns.coll`, `e.operationType`.

**23.** Увімкнути `changeStreamPreAndPostImages` для колекції й відкрити з `fullDocumentBeforeChange: "whenAvailable"`.

**24.**

```text
[ 'update1', 'update2' ]
```

Друга команда нічого не змінила, тому подій немає.

**25.** Після успішної обробки події.

**26.** Збій після обробки, але до збереження мітки призведе до повторного отримання події.

**27.** Мітка старша за вікно oplog. Зробити повну звірку даних, почати новий stream і збільшити oplog.

**28.** Кожен stream — з'єднання й робота сервера; тисячі вичерпають пул. Один на процес із розподілом у пам'яті.

**29.** Скасованої — ні. Підтвердженої — усі разом після `commit`, зі спільними `lsid` і `txnNumber`.

**30.** Подія йде всім слухачам, підтверджень обробки немає, зберігання обмежене вікном oplog. У черзі повідомлення бере один обробник.

**31.**

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const products = client.db('shop').collection('products');
await products.insertOne({ _id: 1, price: 10 });

const cache = new Map();
const get = async id => {
  if (!cache.has(id)) cache.set(id, await products.findOne({ _id: id }));
  return cache.get(id);
};
const stream = products.watch();
stream.on('change', e => cache.delete(e.documentKey._id));
await sleep(300);

console.log((await get(1)).price);
await products.updateOne({ _id: 1 }, { $set: { price: 20 } });
console.log((await get(1)).price);
await sleep(300);
console.log((await get(1)).price);
await stream.close();
await client.close();
```

```text
10
10
20
```

Друге читання встигло повернути старе: між записом і подією є мить.

**32.**

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
await db.createCollection('orders', { changeStreamPreAndPostImages: { enabled: true } });
const orders = db.collection('orders');
const counts = {};
const add = (status, n) => { if (status) counts[status] = (counts[status] ?? 0) + n; };
const stream = orders.watch([], { fullDocument: 'required', fullDocumentBeforeChange: 'whenAvailable' });
stream.on('change', e => { add(e.fullDocumentBeforeChange?.status, -1); add(e.fullDocument?.status, 1); });
await sleep(300);
await orders.insertMany([{ _id: 1, status: 'new' }, { _id: 2, status: 'new' }, { _id: 3, status: 'new' }]);
await orders.updateOne({ _id: 1 }, { $set: { status: 'paid' } });
await orders.deleteOne({ _id: 2 });
await sleep(400);
console.log(counts);
await stream.close();
await client.close();
```

```text
{ new: 1, paid: 1 }
```

**33.**

```js
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const db = client.db('shop');
const a = db.collection('a'), b = db.collection('b');
await a.insertOne({ _id: 0 });
const stream = a.watch([], { fullDocument: 'updateLookup' });
const copy = (async () => {
  for await (const e of stream) {
    const _id = e.documentKey._id;
    if (e.operationType === 'delete' || !e.fullDocument) await b.deleteOne({ _id });
    else await b.replaceOne({ _id }, e.fullDocument, { upsert: true });
  }
})().catch(() => {});
await sleep(300);
await a.insertMany([{ _id: 1, n: 1 }, { _id: 2, n: 1 }]);
await a.updateOne({ _id: 1 }, { $inc: { n: 1 } });
await a.deleteOne({ _id: 2 });
await sleep(400);
console.log(await b.find().toArray());
await stream.close();
await copy;
await client.close();
```

```text
[ { _id: 1, n: 2 } ]
```

`replaceOne` з `upsert` ідемпотентний: повтор події не зашкодить.

**34.** Колекція зі знімками; на кожну подію вставка `{ _id: e._id._data, key: e.documentKey, op, before, after, at: e.wallTime }`. Мітка як `_id` не дасть записати подію двічі.

**35.**

```js
import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb://localhost:27017/?replicaSet=rs0');
const c = client.db('shop').collection('t');
await c.insertOne({ _id: 0 });

async function waitFor(stream, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const e = await stream.tryNext();
    if (e) return e.documentKey._id;
  }
  return 'timeout';
}
const stream = c.watch([], { maxAwaitTimeMS: 100 });
console.log(await waitFor(stream, 300));
await c.insertOne({ _id: 1 });
console.log(await waitFor(stream, 2000));
await stream.close();
await client.close();
```

```text
timeout
1
```

**36.** `for await (const event of collection.watch()) { ... }`; завершується `stream.close()` з іншого місця або `break`.

**37.** Опція `startAtOperationTime: Timestamp`; час має бути в межах вікна oplog.

**38.** Відкрити stream і отримати мітку → прочитати всі документи → застосувати події, накопичені з моменту відкриття. Деякі зміни врахуються двічі, тому застосування має бути ідемпотентним (заміна цілого документа).

**39.** Один читач обчислює `hash(documentKey._id) % 4` і кладе подію в чергу відповідного обробника: події одного документа завжди потрапляють до того самого, порядок збережено. Мітку зберігають за найстаршою необробленою подією.

**40.** `users.watch([{ $match: { "updateDescription.updatedFields.name": { $exists: true } } }])` → `posts.updateMany({ "author._id": id }, { $set: { "author.name": name } })` → зберегти мітку.

**41.** Три вузли з даними, по одному в зоні, однакові машини, `w: "majority"`, внутрішні адреси, вікно oplog від доби, щоденна копія.

**42.** Четвертий вузол із `priority: 0, hidden: true, votes: 0`; аналітика підключається до нього напряму з `directConnection=true`.

**43.** Два вузли з даними й третій дуже малий голос в іншому місці — компроміс з обмеженнями арбітра; або керована служба з трьома вузлами. Два вузли без третього голосу — ні.

**44.** Один change stream на процес API з фільтром за потрібними полями; процес тримає WebSocket-з'єднання, групує операторів за складом і розсилає зміни; після перепідключення клієнт перечитує список. Кілька процесів — у кожного свій stream.

**45.** Початкове завантаження з міткою, взятою до читання; потік подій → пакетні оновлення індексу; мітка зберігається після підтвердження пошуковика; видалення обробляються; версія документа не дає старому перекрити нове; щоденна звірка кількості; при `HistoryLost` — повне перезавантаження.

**46.** Відставання кожного вторинного, вікно oplog, стан вузлів, кількість виборів, час підтвердження `majority`, спрацювання flow control.

**47.** Приклад розділу 4: цикл записів, зупинка головного, порівняння кількості збережених документів і помилок.

**48.** Документи, які старий головний прийняв, але не передав. Прочитати `bsondump`, порівняти з поточним станом, потрібне повернути вручну; перейти на `w: "majority"`.

**49.** Перевірити стан і мережу → знайти важкі запити на ньому (`currentOp`) → диск і кеш → чи не було масових записів → порівняти з вікном oplog. Якщо відставання росте й наближається до вікна — збільшити oplog, зменшити записи або повторно скопіювати дані.

**50.** Двоє з трьох знають, що їх більшість, тож можуть обрати головного. Один не знає, чи решта вимкнулася, чи просто мережа розірвалася. Якби він писав сам, а двоє інших — своє, з'явилися б дві різні правди.
