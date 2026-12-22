# Firestore — транзакції і пакетні записи

Коли одна дія користувача змінює кілька документів або рішення залежить від поточного значення, звичайних `setDoc` і `updateDoc` замало: інший клієнт може втрутитися між читанням і записом, а збій посередині лишить дані напівзміненими. Firestore має для цього два інструменти: пакетний запис (`writeBatch`) — кілька записів, що застосовуються всі або жоден, і транзакцію (`runTransaction`) — читання і записи, що виконуються так, ніби ніхто інший у цей час базу не чіпав. Нотатка пояснює загублене оновлення, атомарність пакета, оптимістичні транзакції клієнтського SDK і повтори, правило «спершу читання, потім записи», транзакції Admin SDK, вибір між `increment`, пакетом і транзакцією, розподілені лічильники, `BulkWriter` для масових записів і межі.

Пов'язані нотатки: [[04 Firestore — модель даних і запис|Firestore — модель даних і запис]], [[07 Firestore — реальний час і офлайн|Firestore — реальний час і офлайн]], [[08 Security Rules|Security Rules]], [[15 Моделювання даних і вартість|Моделювання даних і вартість]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти транзакції

### Транзакція — «читаю і пишу, ніби я один»

Без транзакції двоє клієнтів читають баланс 100, кожен віднімає 30 і записує 70: одне списання загубилося. Транзакція гарантує: якщо хоч один документ, прочитаний усередині неї, змінився до запису, запис не відбудеться, а функцію транзакції буде виконано знову з новими даними.

### Пакет — «все або нічого» без читання

Пакетний запис не читає даних, він лише збирає операції і надсилає їх одним запитом. Сервер застосовує або всі, або жодну. Пакет захищає від напівзміненого стану (замовлення створено, а товар не списано), але не від гонки: значення в ньому обчислено заздалегідь.

### `increment` — транзакція, яку виконує сервер

Багато «читай-зміни-пиши» насправді є «додай число» або «додай елемент». `increment`, `arrayUnion`, `serverTimestamp` виконуються на сервері атомарно, без читання на клієнті, без повторів і без конфліктів. Транзакція потрібна лише тоді, коли рішення залежить від прочитаного: «спиши, якщо вистачає коштів».

### Ключовий приклад чотирма способами

Два перекази по 30 з рахунку `a` (баланс 100) на `b` відбуваються одночасно. Після обох має бути `a = 40`, `b = 60`.

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';

export const a = doc(db, 'accounts', 'a');
export const b = doc(db, 'accounts', 'b');

export async function reset() {
  await setDoc(a, { balance: 100 });
  await setDoc(b, { balance: 0 });
}

export async function balances() {
  return `a=${(await getDoc(a)).get('balance')} b=${(await getDoc(b)).get('balance')}`;
}
```

```js
import { db } from './client.mjs';
import { a, b, reset, balances } from './bank.mjs';
import { getDoc, updateDoc, writeBatch, runTransaction, increment } from 'firebase/firestore';

async function naive(amount) {
  const from = (await getDoc(a)).get('balance');
  const to = (await getDoc(b)).get('balance');
  await updateDoc(a, { balance: from - amount });
  await updateDoc(b, { balance: to + amount });
}

async function batched(amount) {
  const batch = writeBatch(db);
  batch.update(a, { balance: increment(-amount) });
  batch.update(b, { balance: increment(amount) });
  await batch.commit();
}

async function transactional(amount) {
  await runTransaction(db, async tx => {
    const from = (await tx.get(a)).get('balance');
    if (from < amount) throw new Error('insufficient funds');
    tx.update(a, { balance: from - amount });
    tx.update(b, { balance: increment(amount) });
  });
}

for (const [label, transfer] of [['naive', naive], ['batch+increment', batched], ['transaction', transactional]]) {
  await reset();
  await Promise.all([transfer(30), transfer(30)]);
  console.log(label.padEnd(16), await balances());
}

await reset();
const results = await Promise.allSettled([transactional(60), transactional(60)]);
console.log('overdraft'.padEnd(16), await balances(), results.map(r => r.status === 'fulfilled' ? 'ok' : r.reason.message));
```

```text
naive            a=70 b=30
batch+increment  a=40 b=60
transaction      a=40 b=60
overdraft        a=40 b=60 [ 'insufficient funds', 'ok' ]
```

1. **Наївний код** прочитав однакові 100 і 0 в обох переказах і записав однаковий результат: одне списання загублено.
2. **Пакет з `increment`** правильний арифметично й атомарний, але не може перевірити, чи вистачає коштів: значення ніхто не читає.
3. **Транзакція** правильна: другий переказ побачив конфлікт, повторився з новим балансом.
4. **Овердрафт**: два перекази по 60 з балансу 100 — один пройшов, другий після повтору побачив 40 і відмовив. Перевірку, що залежить від даних, дає лише транзакція.

## 2. Пакетний запис

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc, serverTimestamp, increment, setDoc } from 'firebase/firestore';

await setDoc(doc(db, 'products/lamp'), { stock: 5 });

const order = doc(db, 'orders', 'o1');
const batch = writeBatch(db);
batch.set(order, { product: 'lamp', qty: 2, createdAt: serverTimestamp() });
batch.update(doc(db, 'products/lamp'), { stock: increment(-2) });
batch.set(doc(db, 'stats/orders'), { count: increment(1) }, { merge: true });
await batch.commit();

console.log((await getDoc(order)).get('qty'), (await getDoc(doc(db, 'products/lamp'))).get('stock'), (await getDoc(doc(db, 'stats/orders'))).get('count'));
```

```text
2 3 1
```

Пакет приймає `set`, `update`, `delete`. Помилка в одній операції скасовує всі:

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc } from 'firebase/firestore';

const batch = writeBatch(db);
batch.set(doc(db, 'x/created'), { ok: true });
batch.update(doc(db, 'x/missing'), { ok: true });
try {
  await batch.commit();
} catch (e) {
  console.log(e.code, 'created exists:', (await getDoc(doc(db, 'x/created'))).exists());
}
try {
  await batch.commit();
} catch (e) {
  console.log(e.code);
}
```

```text
not-found created exists: false
failed-precondition
```

- Після `commit()` пакет не можна використати знову — `failed-precondition`.
- Операції над одним документом застосовуються в порядку додавання.
- Пакет працює офлайн: він стає в чергу і відправляється, коли з'явиться мережа. Атомарність зберігається.
- Правила безпеки перевіряють кожну операцію пакета; відмова однієї скасовує весь пакет.

## 3. Транзакція клієнтського SDK

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, increment, runTransaction, getDoc } from 'firebase/firestore';

const ref = doc(db, 'counters/c');
await setDoc(ref, { n: 0 });

let attempts = 0;
const slow = runTransaction(db, async tx => {
  attempts++;
  const n = (await tx.get(ref)).get('n');
  await new Promise(resolve => setTimeout(resolve, 300));
  tx.update(ref, { n: n + 1 });
  return n + 1;
});

await new Promise(resolve => setTimeout(resolve, 100));
await updateDoc(ref, { n: increment(10) });

console.log('returned:', await slow, 'attempts:', attempts, 'stored:', (await getDoc(ref)).get('n'));
```

```text
returned: 11 attempts: 2 stored: 11
```

Як це працює:

1. `tx.get` читає документи з сервера, а SDK запам'ятовує версію кожного.
2. Записи `tx.set`, `tx.update`, `tx.delete` лише збираються.
3. Коли функція завершилась, SDK надсилає записи разом з версіями прочитаних документів.
4. Якщо хоч одна версія змінилася, сервер відхиляє коміт, і SDK запускає функцію знову — за замовчуванням до 5 спроб (`maxAttempts`).

Тому функція транзакції може виконатися кілька разів: усередині не можна робити побічних дій (змінювати стан застосунку, надсилати запити, показувати повідомлення). Результат повертають через `return`, а побічні дії — після `await runTransaction`.

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, increment, runTransaction } from 'firebase/firestore';

const ref = doc(db, 'counters/c');
await setDoc(ref, { n: 0 });

const once = runTransaction(db, async tx => {
  const n = (await tx.get(ref)).get('n');
  await new Promise(resolve => setTimeout(resolve, 200));
  tx.update(ref, { n: n + 1 });
}, { maxAttempts: 1 });
await new Promise(resolve => setTimeout(resolve, 50));
await updateDoc(ref, { n: increment(5) });

try { await once; } catch (e) { console.log(e.code); }
```

```text
failed-precondition
```

### Правила транзакції

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, runTransaction } from 'firebase/firestore';

const ref = doc(db, 'accounts/a');
await setDoc(ref, { balance: 100 });

async function attempt(label, fn) {
  try { console.log(label.padEnd(16), await runTransaction(db, fn)); } catch (e) { console.log(label.padEnd(16), e.code ?? e.message); }
}

await attempt('write then read', async tx => { tx.update(ref, { balance: 0 }); await tx.get(ref); });
await attempt('read missing', async tx => (await tx.get(doc(db, 'accounts/none'))).exists());
await attempt('update missing', async tx => { tx.update(doc(db, 'accounts/none'), { balance: 1 }); });
await attempt('throw', async tx => { tx.update(ref, { balance: 0 }); throw new Error('cancelled'); });
console.log('balance after:', (await getDoc(ref)).get('balance'));
```

```text
write then read  invalid-argument
read missing     false
update missing   not-found
throw            cancelled
balance after: 100
```

- Усі читання — до першого запису, інакше `invalid-argument`.
- Виняток у функції скасовує транзакцію: жоден запис не застосовано, повторів немає, а `runTransaction` відхиляє проміс тим самим винятком.
- `tx.get` приймає лише посилання на документ. Запитів (`query`) у клієнтській транзакції немає — потрібні ID документів наперед.
- Транзакція не працює офлайн: їй потрібна відповідь сервера.
- Записувати можна й документи, які не читали.

## 4. Транзакції Admin SDK

```js
import { adminDb } from './admin.mjs';
import { FieldValue } from 'firebase-admin/firestore';

await adminDb.doc('seats/s1').set({ taken: false });
await adminDb.doc('seats/s2').set({ taken: true });

const free = await adminDb.runTransaction(async tx => {
  const snap = await tx.get(adminDb.collection('seats').where('taken', '==', false));
  for (const d of snap.docs) tx.update(d.ref, { taken: true, takenAt: FieldValue.serverTimestamp() });
  return snap.docs.map(d => d.id);
});
console.log('reserved:', free);

try {
  await adminDb.runTransaction(async tx => {
    tx.update(adminDb.doc('seats/s1'), { taken: false });
    await tx.get(adminDb.doc('seats/s2'));
  });
} catch (e) {
  console.log(e.message);
}
```

```text
reserved: [ 's1' ]
Firestore transactions require all reads to be executed before all writes.
```

| | Клієнтський SDK | Admin SDK |
|---|---|---|
| Модель конфліктів | Оптимістична: перевірка версій при коміті, повтор | Песимістична: сервер блокує прочитані документи до коміту |
| Запити в транзакції | Ні | Так, `tx.get(query)` і агрегації |
| `getAll` | Ні | `tx.getAll(ref1, ref2, ...)` |
| Лише читання | — | `runTransaction(fn, { readOnly: true })` — без блокувань |
| Правила безпеки | Діють | Не діють |

Песимістичні блокування означають: довга транзакція на сервері тримає документи, і інші записи в них чекають. Транзакції роблять короткими, без мережевих викликів усередині.

## 5. Що вибрати

| Задача | Інструмент |
|---|---|
| Збільшити лічильник, додати тег | `updateDoc` з `increment` / `arrayUnion` |
| Створити замовлення і списати товар без перевірки | Пакет з `increment` |
| Списати, лише якщо вистачає | Транзакція |
| Унікальність (нікнейм, місце, слот) | Транзакція: прочитати `usernames/{name}`, створити, якщо немає |
| Перенести документ (створити новий, видалити старий) | Пакет |
| Оновити 100 000 документів | `BulkWriter` або порції пакетів — не одна атомарна операція |
| Перевірка, яку не можна довіряти клієнту | Транзакція в Cloud Function |

Транзакція на клієнті перевіряє лише цілісність даних, а не наміри користувача: зловмисник може написати власний код без перевірки. Тому межі (баланс не менше нуля, нікнейм не зайнятий) мусять бути і в правилах безпеки, або операцію виконує лише сервер.

### Унікальність через транзакцію

```js
import { db } from './client.mjs';
import { doc, runTransaction, getDoc } from 'firebase/firestore';

async function claimUsername(uid, name) {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'usernames', name.toLowerCase());
    if ((await tx.get(ref)).exists()) throw new Error(`${name} is taken`);
    tx.set(ref, { uid });
    tx.set(doc(db, 'users', uid), { username: name }, { merge: true });
  });
}

const results = await Promise.allSettled([claimUsername('ann', 'Neo'), claimUsername('bob', 'neo')]);
console.log(results.map(r => r.status === 'fulfilled' ? 'ok' : r.reason.message));
console.log((await getDoc(doc(db, 'usernames/neo'))).data());
```

```text
[ 'Neo is taken', 'ok' ]
{ uid: 'bob' }
```

## 6. Розподілені лічильники

Один документ витримує близько одного запису на секунду тривалого навантаження. Лічильник лайків вірусного поста в одному документі впирається в цю межу: затримки, конфлікти транзакцій, помилки `aborted` або `resource-exhausted`. Рішення — розкласти лічильник на N шардів і сумувати при читанні.

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, increment, getDocs, getAggregateFromServer, sum } from 'firebase/firestore';

const SHARDS = 10;
const shards = collection(db, 'posts/p1/likeShards');

for (let i = 0; i < SHARDS; i++) await setDoc(doc(shards, String(i)), { count: 0 });

const like = () => updateDoc(doc(shards, String(Math.floor(Math.random() * SHARDS))), { count: increment(1) });
await Promise.all(Array.from({ length: 250 }, like));

const viaDocs = (await getDocs(shards)).docs.reduce((acc, d) => acc + d.get('count'), 0);
const viaAgg = (await getAggregateFromServer(shards, { total: sum('count') })).data().total;
console.log(viaDocs, viaAgg);
```

```text
250 250
```

| | Один документ | N шардів |
|---|---|---|
| Записів на секунду | ~1 | ~N |
| Читання значення | 1 читання | N читань або одна агрегація |
| Точність у реальному часі | Так | Так, але слухати треба N документів |

Альтернатива — писати кожну подію окремим документом, а лічильник оновлювати функцією за розкладом або тригером з агрегацією.

## 7. `BulkWriter` і масові записи

```js
import { adminDb } from './admin.mjs';

const writer = adminDb.bulkWriter();
let ok = 0;
let failed = 0;
writer.onWriteResult(() => { ok++; });
writer.onWriteError(error => { failed++; return false; });

for (let i = 0; i < 1200; i++) writer.set(adminDb.doc(`imports/${i}`), { i });
writer.update(adminDb.doc('imports/missing'), { i: -1 }).catch(() => {});
await writer.close();

console.log(ok, failed, (await adminDb.collection('imports').count().get()).data().count);
```

```text
1200 1 1200
```

`BulkWriter` — для міграцій і імпортів: паралельні записи з автоматичним обмеженням швидкості (починає з 500 операцій на секунду й нарощує на 50% кожні 5 хвилин — правило «500/50/5»), повтором тимчасових помилок і зворотними викликами на кожен запис. Атомарності немає: кожен запис — окремий, частина може не вдатися. `onWriteError` повертає `true`, щоб повторити, `false` — щоб здатися.

## 8. Межі

| Що | Межа |
|---|---|
| Операцій у пакеті чи транзакції | 500 у хмарі; емулятор цього не перевіряє |
| Розмір запиту | 10 МіБ |
| Спроб клієнтської транзакції | 5 за замовчуванням, `maxAttempts` |
| Тривалість транзакції | 270 секунд, без активності — 60 секунд |
| Записи в один документ | Близько одного на секунду тривало |

```js
import { db } from './client.mjs';
import { doc, writeBatch, getCountFromServer, collection } from 'firebase/firestore';

const batch = writeBatch(db);
for (let i = 0; i < 501; i++) batch.set(doc(db, 'many', String(i)), { i });
await batch.commit();
console.log((await getCountFromServer(collection(db, 'many'))).data().count);
```

```text
501
```

На емуляторі пакет з 501 операції пройшов; у хмарі той самий код упаде з `invalid-argument`. Тому великі пакети розбивають на порції по 500, а тести межі пишуть окремо проти dev-проєкту.

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Пакет захищає від гонки | Лише від напівзміненого стану; значення обчислено до коміту |
| Функція транзакції виконується один раз | До 5 разів при конфліктах; побічні дії — поза нею |
| Можна читати після запису в транзакції | Усі читання — до першого запису |
| Клієнтська транзакція може виконати запит | Лише `tx.get(docRef)`; запити — в Admin SDK |
| Транзакція працює офлайн | Потрібен сервер; офлайн працюють лише пакети і звичайні записи |
| Для лічильника потрібна транзакція | `increment` атомарний і дешевший |
| Перевірка балансу в клієнтській транзакції захищає гроші | Зловмисник обійде клієнтський код; потрібні правила або сервер |
| `BulkWriter` атомарний | Кожен запис окремий |
| Емулятор перевіряє межу в 500 операцій | Не перевіряє |
| Admin-транзакція повторюється так само, як клієнтська | Admin блокує документи; довга транзакція гальмує інших |

## 10. Шпаргалка

| Що | Як |
|---|---|
| Пакет | `const b = writeBatch(db); b.set/update/delete(...); await b.commit()` |
| Транзакція | `await runTransaction(db, async tx => { const s = await tx.get(ref); tx.update(ref, ...); return x; })` |
| Менше спроб | `runTransaction(db, fn, { maxAttempts: 1 })` |
| Скасувати | `throw` усередині функції |
| Admin: запит у транзакції | `tx.get(adminDb.collection('c').where(...))` |
| Admin: кілька документів | `tx.getAll(r1, r2)` |
| Атомарне число | `increment(n)` |
| Лічильник під навантаженням | N шардів + `sum('count')` |
| Масовий запис | `adminDb.bulkWriter()` + `close()` |
| Порції | По 500 операцій на пакет |

## Задачі для закріплення

Фрагменти — файли в `lab/`, дані перед кожним запуском очищено. `bank.mjs` — з розділу 1.

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc } from 'firebase/firestore';
const batch = writeBatch(db);
batch.set(doc(db, 'a/1'), { v: 1 });
batch.set(doc(db, 'a/2'), { v: 2 });
console.log((await getDoc(doc(db, 'a/1'))).exists());
await batch.commit();
console.log((await getDoc(doc(db, 'a/1'))).exists());
```

**2.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, runTransaction } from 'firebase/firestore';
await setDoc(doc(db, 'c/x'), { n: 41 });
const result = await runTransaction(db, async tx => {
  const n = (await tx.get(doc(db, 'c/x'))).get('n');
  tx.update(doc(db, 'c/x'), { n: n + 1 });
  return n + 1;
});
console.log(result);
```

**3.** Чим пакетний запис відрізняється від транзакції?

**4.** Що виведе скрипт?

```js
import { reset, balances, a } from './bank.mjs';
import { getDoc, updateDoc } from 'firebase/firestore';
await reset();
const debit = async () => { const v = (await getDoc(a)).get('balance'); await updateDoc(a, { balance: v - 10 }); };
await Promise.all([debit(), debit(), debit()]);
console.log(await balances());
```

**5.** Що виведе скрипт?

```js
import { reset, balances, a } from './bank.mjs';
import { updateDoc, increment } from 'firebase/firestore';
await reset();
await Promise.all([1, 2, 3].map(() => updateDoc(a, { balance: increment(-10) })));
console.log(await balances());
```

**6.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc } from 'firebase/firestore';
const batch = writeBatch(db);
batch.set(doc(db, 'p/1'), { a: 1 });
batch.update(doc(db, 'p/1'), { b: 2 });
batch.set(doc(db, 'p/1'), { c: 3 }, { merge: true });
await batch.commit();
console.log((await getDoc(doc(db, 'p/1'))).data());
```

**7.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc } from 'firebase/firestore';
const batch = writeBatch(db);
batch.set(doc(db, 'p/1'), { a: 1 });
batch.delete(doc(db, 'p/1'));
await batch.commit();
console.log((await getDoc(doc(db, 'p/1'))).exists());
```

**8.** Чому функція транзакції не повинна показувати повідомлення «Оплату виконано»?

**9.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch } from 'firebase/firestore';
const batch = writeBatch(db);
batch.set(doc(db, 'p/1'), { a: 1 });
await batch.commit();
try {
  batch.set(doc(db, 'p/2'), { a: 2 });
} catch (e) {
  console.log(e.code);
}
```

**10.** Яка межа операцій у пакеті в хмарному Firestore?

### Рівень 2. Атомарність і помилки

**11.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc } from 'firebase/firestore';
const batch = writeBatch(db);
batch.set(doc(db, 'o/1'), { status: 'new' });
batch.update(doc(db, 'stock/none'), { qty: 1 });
await batch.commit().catch(e => console.log(e.code));
console.log((await getDoc(doc(db, 'o/1'))).exists());
```

**12.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, runTransaction } from 'firebase/firestore';
await setDoc(doc(db, 'c/x'), { n: 1 });
try {
  await runTransaction(db, async tx => {
    tx.update(doc(db, 'c/x'), { n: 100 });
    throw new Error('validation failed');
  });
} catch (e) {
  console.log(e.message);
}
console.log((await getDoc(doc(db, 'c/x'))).get('n'));
```

**13.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, runTransaction } from 'firebase/firestore';
try {
  await runTransaction(db, async tx => {
    tx.set(doc(db, 'c/y'), { n: 1 });
    await tx.get(doc(db, 'c/y'));
  });
} catch (e) {
  console.log(e.code);
}
```

**14.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, runTransaction, getDoc } from 'firebase/firestore';
await runTransaction(db, async tx => {
  const snap = await tx.get(doc(db, 'c/new'));
  if (!snap.exists()) tx.set(doc(db, 'c/new'), { n: 1 });
});
console.log((await getDoc(doc(db, 'c/new'))).data());
```

**15.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, runTransaction, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'c/x'), { n: 1 });
await runTransaction(db, async tx => {
  tx.update(doc(db, 'c/x'), { n: 2 });
  tx.update(doc(db, 'c/x'), { m: 3 });
  tx.delete(doc(db, 'c/z'));
});
console.log((await getDoc(doc(db, 'c/x'))).data());
```

**16.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, runTransaction } from 'firebase/firestore';
try {
  await runTransaction(db, async tx => { tx.update(doc(db, 'c/ghost'), { n: 1 }); });
} catch (e) {
  console.log(e.code);
}
```

**17.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, runTransaction } from 'firebase/firestore';
await setDoc(doc(db, 'c/x'), { n: 1 });
let calls = 0;
await runTransaction(db, async tx => {
  calls++;
  const n = (await tx.get(doc(db, 'c/x'))).get('n');
  tx.update(doc(db, 'c/x'), { n: n * 2 });
});
console.log(calls);
```

**18.** Чому `throw` у функції транзакції не призводить до повтору?

**19.** Що виведе скрипт?

```js
import { reset, balances, a, b } from './bank.mjs';
import { db } from './client.mjs';
import { writeBatch, increment } from 'firebase/firestore';
await reset();
const batch = writeBatch(db);
batch.update(a, { balance: increment(-150) });
batch.update(b, { balance: increment(150) });
await batch.commit();
console.log(await balances());
```

**20.** Як не допустити від'ємного балансу з задачі 19, якщо клієнт може надіслати будь-який пакет?

### Рівень 3. Конфлікти і повтори

**21.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, runTransaction } from 'firebase/firestore';
const ref = doc(db, 'c/x');
await setDoc(ref, { n: 0 });
const inc = () => runTransaction(db, async tx => { const n = (await tx.get(ref)).get('n'); tx.update(ref, { n: n + 1 }); });
await Promise.all(Array.from({ length: 5 }, inc));
console.log((await getDoc(ref)).get('n'));
```

**22.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, increment, runTransaction } from 'firebase/firestore';
const ref = doc(db, 'c/x');
await setDoc(ref, { n: 0 });
let attempts = 0;
const tx = runTransaction(db, async t => {
  attempts++;
  const n = (await t.get(ref)).get('n');
  await new Promise(r => setTimeout(r, 250));
  t.update(ref, { n: n + 1 });
  return n + 1;
});
await new Promise(r => setTimeout(r, 80));
await updateDoc(ref, { n: increment(100) });
console.log(await tx, attempts);
```

**23.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, runTransaction } from 'firebase/firestore';
await setDoc(doc(db, 'c/read'), { n: 1 });
await setDoc(doc(db, 'c/write'), { n: 0 });
let attempts = 0;
const tx = runTransaction(db, async t => {
  attempts++;
  const n = (await t.get(doc(db, 'c/read'))).get('n');
  await new Promise(r => setTimeout(r, 250));
  t.update(doc(db, 'c/write'), { n });
});
await new Promise(r => setTimeout(r, 80));
await updateDoc(doc(db, 'c/read'), { n: 7 });
await tx;
console.log(attempts, (await getDoc(doc(db, 'c/write'))).get('n'));
```

**24.** Чому в задачі 23 транзакція повторилася, хоча документ `c/read` вона не змінювала?

**25.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, runTransaction } from 'firebase/firestore';
await setDoc(doc(db, 'c/read'), { n: 1 });
await setDoc(doc(db, 'c/other'), { n: 0 });
let attempts = 0;
const tx = runTransaction(db, async t => {
  attempts++;
  const n = (await t.get(doc(db, 'c/read'))).get('n');
  await new Promise(r => setTimeout(r, 250));
  t.set(doc(db, 'c/out'), { n });
});
await new Promise(r => setTimeout(r, 80));
await updateDoc(doc(db, 'c/other'), { n: 7 });
await tx;
console.log(attempts, (await getDoc(doc(db, 'c/out'))).get('n'));
```

**26.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, increment, runTransaction } from 'firebase/firestore';
const ref = doc(db, 'c/x');
await setDoc(ref, { n: 0 });
const tx = runTransaction(db, async t => {
  const n = (await t.get(ref)).get('n');
  await new Promise(r => setTimeout(r, 250));
  t.update(ref, { n: n + 1 });
}, { maxAttempts: 1 });
await new Promise(r => setTimeout(r, 80));
await updateDoc(ref, { n: increment(1) });
await tx.catch(e => console.log(e.code));
```

**27.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { a, b, reset, balances } from './bank.mjs';
import { runTransaction, increment } from 'firebase/firestore';
await reset();
const transfer = amount => runTransaction(db, async tx => {
  const from = (await tx.get(a)).get('balance');
  if (from < amount) throw new Error(`cannot send ${amount}`);
  tx.update(a, { balance: from - amount });
  tx.update(b, { balance: increment(amount) });
});
const r = await Promise.allSettled([transfer(50), transfer(40), transfer(30)]);
console.log(await balances(), r.filter(x => x.status === 'rejected').length);
```

**28.** Чому в задачі 27 не можна заздалегідь сказати, який з переказів буде відхилено?

**29.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await adminDb.doc('c/x').set({ n: 5 });
const result = await adminDb.runTransaction(async tx => (await tx.get(adminDb.doc('c/x'))).get('n'), { readOnly: true });
console.log(result);
```

**30.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
for (const id of ['t1', 't2', 't3']) await adminDb.doc(`tickets/${id}`).set({ sold: id === 't2' });
const sold = await adminDb.runTransaction(async tx => {
  const free = await tx.get(adminDb.collection('tickets').where('sold', '==', false).limit(1));
  if (free.empty) throw new Error('sold out');
  tx.update(free.docs[0].ref, { sold: true });
  return free.docs[0].id;
});
console.log(sold, (await adminDb.collection('tickets').where('sold', '==', true).count().get()).data().count);
```

### Рівень 4. Шаблони

**31.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, runTransaction } from 'firebase/firestore';
const claim = (uid, name) => runTransaction(db, async tx => {
  const ref = doc(db, 'usernames', name);
  if ((await tx.get(ref)).exists()) throw new Error('taken');
  tx.set(ref, { uid });
});
await claim('u1', 'neo');
await claim('u2', 'neo').catch(e => console.log(e.message));
await claim('u2', 'trinity');
console.log('done');
```

**32.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, writeBatch } from 'firebase/firestore';
await setDoc(doc(db, 'drafts/d1'), { title: 'Hello' });
const draft = (await getDoc(doc(db, 'drafts/d1'))).data();
const batch = writeBatch(db);
batch.set(doc(db, 'posts/d1'), { ...draft, published: true });
batch.delete(doc(db, 'drafts/d1'));
await batch.commit();
console.log((await getDoc(doc(db, 'drafts/d1'))).exists(), (await getDoc(doc(db, 'posts/d1'))).data());
```

**33.** Що в задачі 32 може піти не так, якщо чернетку одночасно редагують? Як виправити?

**34.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, increment, getAggregateFromServer, sum } from 'firebase/firestore';
const shards = collection(db, 'views');
for (let i = 0; i < 4; i++) await setDoc(doc(shards, `s${i}`), { count: 0 });
await Promise.all(Array.from({ length: 40 }, (_, i) => updateDoc(doc(shards, `s${i % 4}`), { count: increment(1) })));
console.log((await getAggregateFromServer(shards, { total: sum('count') })).data().total);
```

**35.** Скільки читань коштує показ розподіленого лічильника з 10 шардів через `getDocs` і через `sum`?

**36.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
const writer = adminDb.bulkWriter();
const errors = [];
writer.onWriteError(e => { errors.push(e.documentRef.path); return false; });
writer.set(adminDb.doc('m/1'), { a: 1 });
writer.update(adminDb.doc('m/none'), { a: 1 }).catch(() => {});
writer.set(adminDb.doc('m/2'), { a: 2 });
await writer.close();
console.log(errors, (await adminDb.collection('m').count().get()).data().count);
```

**37.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch, getCountFromServer, collection } from 'firebase/firestore';
const ids = Array.from({ length: 1200 }, (_, i) => `d${i}`);
for (let i = 0; i < ids.length; i += 500) {
  const batch = writeBatch(db);
  for (const id of ids.slice(i, i + 500)) batch.set(doc(db, 'chunks', id), { ok: true });
  await batch.commit();
}
console.log((await getCountFromServer(collection(db, 'chunks'))).data().count);
```

**38.** У задачі 37 третя порція впала. Що з першими двома і як зробити імпорт безпечним для повтору?

**39.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
await setDoc(doc(db, 'slots/10-00'), { free: 2 });
const book = uid => runTransaction(db, async tx => {
  const slot = doc(db, 'slots/10-00');
  const free = (await tx.get(slot)).get('free');
  if (free === 0) throw new Error('full');
  tx.update(slot, { free: free - 1 });
  tx.set(doc(db, 'bookings', `${uid}_10-00`), { uid, at: serverTimestamp() });
});
const r = await Promise.allSettled(['u1', 'u2', 'u3', 'u4'].map(book));
console.log(r.map(x => x.status[0]).join(''), (await getDoc(doc(db, 'slots/10-00'))).get('free'));
```

**40.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await adminDb.doc('x/a').set({ v: 1 });
await adminDb.doc('x/b').set({ v: 2 });
const sum = await adminDb.runTransaction(async tx => {
  const [a, b, c] = await tx.getAll(adminDb.doc('x/a'), adminDb.doc('x/b'), adminDb.doc('x/c'));
  return [a.get('v') + b.get('v'), c.exists];
});
console.log(sum);
```

### Рівень 5. Практика

**41.** Напишіть функцію `transfer(fromId, toId, amount)` на транзакції, що відмовляє при недостатньому балансі і при `amount <= 0`, і перевірте на трьох паралельних переказах.

**42.** Напишіть «створення замовлення»: транзакція перевіряє запас кожного з кількох товарів, зменшує запас і створює документ замовлення. Якщо хоч одного товару бракує — нічого не змінюється.

**43.** Напишіть функцію `commitInChunks(writes)`, де `writes` — масив `{ type, ref, data }`, яка розбиває записи на пакети по 500.

**44.** Напишіть розподілений лічильник як клас з методами `init()`, `increment()`, `value()`.

**45.** Поясніть, чому для «прийняти запрошення в команду» (запрошення видаляється, користувач додається в команду, лічильник учасників зростає) пакет достатній, а для «приєднатися, якщо в команді менше 10 учасників» — ні.

**46.** Напишіть транзакцію перейменування нікнейма: звільнити старий `usernames/{old}`, зайняти новий, оновити профіль.

**47.** Напишіть скрипт, що видаляє колекцію з 1200 документів порціями по 500 пакетами.

**48.** Чому довга транзакція в Cloud Function (з HTTP-запитом до платіжного сервісу всередині) — погана ідея? Як переробити?

**49.** Напишіть функцію `getOrCreate(ref, defaults)`, що атомарно повертає наявний документ або створює його з `defaults`.

**50.** Порівняйте три способи вести лічильник переглядів статті (поле з `increment`, шарди, окремі документи подій) за вартістю запису, вартістю читання, межею навантаження і точністю.

### Відповіді

**1.**

```text
false
true
```

**2.**

```text
42
```

**3.** Пакет лише записує: операції надсилаються одним запитом і застосовуються всі або жодна, працює офлайн. Транзакція спершу читає і перевіряє, що прочитане не змінилося до коміту, повторюючи функцію при конфлікті; потребує сервера.

**4.**

```text
a=90 b=0
```

Три читання побачили 100, три записи поставили 90 — два списання загублено.

**5.**

```text
a=70 b=0
```

**6.**

```text
{ a: 1, b: 2, c: 3 }
```

**7.**

```text
false
```

**8.** Функцію може бути виконано кілька разів при конфліктах, а останню спробу — ще й відхилено. Повідомлення з'явиться двічі або навіть тоді, коли транзакція врешті не вдалася. Показувати треба після `await runTransaction(...)`.

**9.**

```text
failed-precondition
```

**10.** 500 операцій і 10 МіБ на запит.

**11.**

```text
not-found
false
```

**12.**

```text
validation failed
1
```

**13.**

```text
invalid-argument
```

**14.**

```text
{ n: 1 }
```

**15.**

```text
{ n: 2, m: 3 }
```

Видалення неіснуючого документа в транзакції — не помилка.

**16.**

```text
not-found
```

**17.**

```text
1
```

**18.** Повтор — реакція на конфлікт версій, який виявив сервер. Виняток з вашого коду означає свідому відмову (перевірка не пройшла), тому SDK одразу скасовує транзакцію і передає виняток далі.

**19.**

```text
a=-50 b=150
```

**20.** Правило безпеки на `accounts/{id}`: `allow update: if request.resource.data.balance >= 0 && ...` — тоді пакет з від'ємним результатом відхилить сервер. Надійніше — переказ лише через Cloud Function з транзакцією, а прямі записи балансів клієнтом заборонити.

**21.**

```text
5
```

**22.**

```text
101 2
```

Перша спроба прочитала 0, але до коміту документ став 100; друга прочитала 100 і записала 101.

**23.**

```text
2 7
```

**24.** Транзакція гарантує, що все прочитане лишилося незмінним до коміту, — інакше записане значення обчислено зі застарілих даних. Змінився прочитаний документ, тож перша спроба відхилена, хоча писала транзакція в інший.

**25.**

```text
1 1
```

Змінено документ, якого транзакція не читала, — конфлікту немає.

**26.**

```text
failed-precondition
```

**27.**

```text
a=20 b=80 1
```

**28.** Порядок, у якому транзакції дійдуть до сервера і повторяться, залежить від мережі й планувальника. Гарантовано лише, що сума списань не перевищить балансу: 100 вистачає на будь-які два з трьох (50+40, 50+30, 40+30), але не на всі три.

**29.**

```text
5
```

**30.**

```text
t1 2
```

**31.**

```text
taken
done
```

**32.**

```text
false { title: 'Hello', published: true }
```

**33.** Чернетку прочитано до пакета: якщо між `getDoc` і `commit` хтось змінив її, опублікується стара версія, а нова зникне з видаленням. Виправлення — транзакція: прочитати чернетку через `tx.get`, створити пост і видалити чернетку в тій самій транзакції.

**34.**

```text
40
```

**35.** `getDocs` — 10 читань (по одному на шард). `sum` — одне читання (до 1000 записів індексу).

**36.**

```text
[ 'm/none' ] 2
```

**37.**

```text
1200
```

**38.** Перші дві порції вже застосовані — пакети незалежні між собою, атомарний лише кожен окремо. Імпорт роблять ідемпотентним: детерміновані ID документів (`set` того самого ID двічі дає той самий результат), і повторюють весь імпорт або продовжують з порції, що впала.

**39.**

```text
rfrf 0
```

Два бронювання пройшли (`f` — fulfilled), два відхилено (`r` — rejected), вільних місць 0. Порядок букв залежить від того, які транзакції першими дійшли до сервера.

**40.**

```text
[ 3, false ]
```

`getAll` повертає знімок і для неіснуючого `x/c` — з `exists === false`.

**41.**

```js
import { db } from './client.mjs';
import { a, b, reset, balances } from './bank.mjs';
import { runTransaction, increment } from 'firebase/firestore';

async function transfer(from, to, amount) {
  if (!(amount > 0)) throw new Error('amount must be positive');
  return runTransaction(db, async tx => {
    const balance = (await tx.get(from)).get('balance');
    if (balance < amount) throw new Error(`insufficient funds for ${amount}`);
    tx.update(from, { balance: balance - amount });
    tx.update(to, { balance: increment(amount) });
  });
}

await reset();
const results = await Promise.allSettled([transfer(a, b, 60), transfer(a, b, 30), transfer(a, b, 20), transfer(a, b, -5)]);
console.log(await balances(), results.filter(r => r.status === 'rejected').map(r => r.reason.message).sort());
```

```text
a=50 b=50 [ 'amount must be positive', 'insufficient funds for 60' ]
```

Яка саме сума відхилиться, залежить від порядку, але баланс ніколи не стане від'ємним.

**42.**

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, runTransaction, serverTimestamp, collection } from 'firebase/firestore';

await setDoc(doc(db, 'stock/lamp'), { qty: 5 });
await setDoc(doc(db, 'stock/desk'), { qty: 1 });

async function placeOrder(items) {
  return runTransaction(db, async tx => {
    const refs = items.map(i => doc(db, 'stock', i.id));
    const snaps = await Promise.all(refs.map(r => tx.get(r)));
    snaps.forEach((s, k) => {
      if (!s.exists() || s.get('qty') < items[k].qty) throw new Error(`not enough ${items[k].id}`);
    });
    snaps.forEach((s, k) => tx.update(refs[k], { qty: s.get('qty') - items[k].qty }));
    const order = doc(collection(db, 'orders'));
    tx.set(order, { items, createdAt: serverTimestamp() });
    return order.id;
  });
}

console.log(typeof await placeOrder([{ id: 'lamp', qty: 2 }, { id: 'desk', qty: 1 }]));
await placeOrder([{ id: 'lamp', qty: 1 }, { id: 'desk', qty: 1 }]).catch(e => console.log(e.message));
console.log((await getDoc(doc(db, 'stock/lamp'))).get('qty'), (await getDoc(doc(db, 'stock/desk'))).get('qty'));
```

```text
string
not enough desk
3 0
```

**43.**

```js
import { db } from './client.mjs';
import { doc, writeBatch, collection, getCountFromServer } from 'firebase/firestore';

async function commitInChunks(writes, size = 500) {
  for (let i = 0; i < writes.length; i += size) {
    const batch = writeBatch(db);
    for (const w of writes.slice(i, i + size)) {
      if (w.type === 'set') batch.set(w.ref, w.data);
      else if (w.type === 'update') batch.update(w.ref, w.data);
      else batch.delete(w.ref);
    }
    await batch.commit();
  }
  return Math.ceil(writes.length / size);
}

const writes = Array.from({ length: 1050 }, (_, i) => ({ type: 'set', ref: doc(db, 'bulk', `b${i}`), data: { i } }));
console.log(await commitInChunks(writes), (await getCountFromServer(collection(db, 'bulk'))).data().count);
```

```text
3 1050
```

**44.**

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, increment, getAggregateFromServer, sum } from 'firebase/firestore';

class ShardedCounter {
  constructor(path, shards = 10) { this.col = collection(db, path); this.shards = shards; }
  async init() { for (let i = 0; i < this.shards; i++) await setDoc(doc(this.col, String(i)), { count: 0 }); }
  increment(by = 1) { return updateDoc(doc(this.col, String(Math.floor(Math.random() * this.shards))), { count: increment(by) }); }
  async value() { return (await getAggregateFromServer(this.col, { total: sum('count') })).data().total; }
}

const counter = new ShardedCounter('pages/home/views', 5);
await counter.init();
await Promise.all(Array.from({ length: 77 }, () => counter.increment()));
console.log(await counter.value());
```

```text
77
```

**45.** У першому випадку всі зміни відомі без читання: видалити `invites/{id}`, додати `teams/{t}/members/{uid}`, `memberCount: increment(1)` — пакет атомарно робить усе або нічого. У другому рішення залежить від поточного `memberCount`: два користувачі одночасно побачать 9 і обидва приєднаються. Потрібна транзакція, яка читає лічильник, або правило, що перевіряє `memberCount < 10` при оновленні.

**46.**

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, runTransaction } from 'firebase/firestore';

await setDoc(doc(db, 'usernames/neo'), { uid: 'u1' });
await setDoc(doc(db, 'users/u1'), { username: 'neo' });
await setDoc(doc(db, 'usernames/morpheus'), { uid: 'u2' });

async function rename(uid, next) {
  await runTransaction(db, async tx => {
    const user = await tx.get(doc(db, 'users', uid));
    const target = await tx.get(doc(db, 'usernames', next));
    if (target.exists()) throw new Error(`${next} is taken`);
    tx.delete(doc(db, 'usernames', user.get('username')));
    tx.set(doc(db, 'usernames', next), { uid });
    tx.update(doc(db, 'users', uid), { username: next });
  });
}

await rename('u1', 'morpheus').catch(e => console.log(e.message));
await rename('u1', 'the-one');
console.log((await getDoc(doc(db, 'usernames/neo'))).exists(), (await getDoc(doc(db, 'usernames/the-one'))).data(), (await getDoc(doc(db, 'users/u1'))).data());
```

```text
morpheus is taken
false { uid: 'u1' } { username: 'the-one' }
```

**47.**

```js
import { db } from './client.mjs';
import { collection, doc, writeBatch, query, limit, getDocs, getCountFromServer } from 'firebase/firestore';

const col = collection(db, 'trash');
for (let i = 0; i < 1200; i += 500) {
  const batch = writeBatch(db);
  for (let j = i; j < Math.min(i + 500, 1200); j++) batch.set(doc(col, `t${j}`), { j });
  await batch.commit();
}

let rounds = 0;
while (true) {
  const snap = await getDocs(query(col, limit(500)));
  if (snap.empty) break;
  const batch = writeBatch(db);
  snap.docs.forEach(d => batch.delete(d.ref));
  await batch.commit();
  rounds++;
}
console.log(rounds, (await getCountFromServer(col)).data().count);
```

```text
3 0
```

**48.** Admin-транзакція блокує прочитані документи, доки не завершиться, а HTTP-запит може тривати секунди і впасти — інші записи в ці документи чекають, транзакція може перевищити час. До того ж при повторі платіж виконається двічі. Переробити: короткою транзакцією зарезервувати (статус `pending`, ідемпотентний ключ), поза транзакцією звернутися до платіжного сервісу, другою короткою транзакцією або вебхуком позначити `paid` чи скасувати резерв.

**49.**

```js
import { db } from './client.mjs';
import { doc, runTransaction } from 'firebase/firestore';

const getOrCreate = (ref, defaults) => runTransaction(db, async tx => {
  const snap = await tx.get(ref);
  if (snap.exists()) return snap.data();
  tx.set(ref, defaults);
  return defaults;
});

const ref = doc(db, 'settings/u1');
const results = await Promise.all([getOrCreate(ref, { theme: 'dark' }), getOrCreate(ref, { theme: 'light' })]);
console.log(results[0].theme === results[1].theme, results[0].theme);
```

```text
true dark
```

Дві паралельні спроби повернули той самий документ: друга транзакція після конфлікту побачила створений першою. Яка тема переможе — визначає порядок.

**50.** Поле з `increment`: запис — один на перегляд, читання — одне, межа — близько одного запису на секунду тривало, точність повна. Шарди: запис — один, читання — N (або одна агрегація), межа — ~N на секунду, точність повна. Події: запис — один документ на перегляд (найдорожче за місцем і індексами), читання — `count()` за тисячу подій або попередньо обчислене значення, межі практично немає, точність повна, плюс історія для аналітики. Для популярних сторінок — шарди або події з періодичним зведенням; для решти — `increment`.
