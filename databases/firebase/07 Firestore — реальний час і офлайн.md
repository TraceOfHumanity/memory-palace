# Firestore — реальний час і офлайн

Головна відмінність Firestore від звичайної бази — слухачі: клієнт підписується на документ чи запит і отримує новий знімок щоразу, коли змінюються дані, без опитування сервера. Друга відмінність — локальний кеш: записи застосовуються локально миттєво, інтерфейс оновлюється до відповіді сервера, а без мережі застосунок продовжує читати й писати. Нотатка пояснює `onSnapshot` для документа і запиту, `docChanges` з типами змін і індексами, метадані `hasPendingWrites` і `fromCache`, компенсацію затримки, слухачі метаданих, помилки й відписку, офлайн-режим, `disableNetwork`, читання з кешу чи сервера, постійний кеш у браузері і багатовкладковий режим, вартість слухачів.

Пов'язані нотатки: [[04 Firestore — модель даних і запис|Firestore — модель даних і запис]], [[05 Firestore — запити й індекси|Firestore — запити й індекси]], [[06 Firestore — транзакції і пакетні записи|Firestore — транзакції і пакетні записи]], [[10 Realtime Database|Realtime Database]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти слухачі

### Слухач — підписка на результат запиту

`onSnapshot(query, callback)` означає: «тримай мені актуальний результат цього запиту». Сервер пам'ятає підписку і надсилає лише різницю: документ додано, змінено, вийшов з умови запиту. SDK застосовує різницю до локальної копії і віддає повний новий знімок плюс список змін.

### Слухач — локальна база, що синхронізується

У клієнтському SDK живе невелика локальна база: кеш документів і черга записів, ще не підтверджених сервером. Слухачі читають саме її. Запис спершу потрапляє в локальну базу — і слухачі одразу бачать його з позначкою `hasPendingWrites`, — потім іде на сервер. Відповідь сервера підтверджує або відкочує запис.

### Слухач — постійна вартість

Кожен документ, що потрапив у початковий знімок, — одне читання; кожна подальша зміна документа в результаті — ще одне. Слухач на колекцію з тисячі документів коштує тисячу читань при кожному відкритті сторінки. Тому слухачі завжди обмежують (`where`, `limit`) і відписують, коли екран закрито.

### Ключовий приклад чотирма способами

Слухач на список невиконаних задач з `includeMetadataChanges`; зміни роблять клієнт і сервер (Admin SDK).

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { collection, doc, setDoc, query, where, orderBy, onSnapshot } from 'firebase/firestore';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
await adminDb.doc('tasks/t1').set({ title: 'Buy milk', done: false, priority: 1 });
await adminDb.doc('tasks/t2').set({ title: 'Call Ann', done: false, priority: 2 });

const open = query(collection(db, 'tasks'), where('done', '==', false), orderBy('priority'));
const unsubscribe = onSnapshot(open, { includeMetadataChanges: true }, snap => {
  const changes = snap.docChanges({ includeMetadataChanges: true }).map(c => `${c.type}:${c.doc.id}`).join(' ') || '(metadata only)';
  console.log(`size=${snap.size} pending=${snap.metadata.hasPendingWrites} cache=${snap.metadata.fromCache} | ${changes}`);
});
await sleep(300);

console.log('-- client adds t3');
await setDoc(doc(db, 'tasks/t3'), { title: 'Write note', done: false, priority: 0 });
await sleep(300);

console.log('-- server changes t1');
await adminDb.doc('tasks/t1').update({ priority: 5 });
await sleep(300);

console.log('-- server completes t2');
await adminDb.doc('tasks/t2').update({ done: true });
await sleep(300);
unsubscribe();
```

```text
size=2 pending=false cache=false | added:t1 added:t2
-- client adds t3
size=3 pending=true cache=false | added:t3
size=3 pending=false cache=false | modified:t3
-- server changes t1
size=3 pending=false cache=false | modified:t1
-- server completes t2
size=3 pending=false cache=true | (metadata only)
size=2 pending=false cache=false | removed:t2
```

1. **Початковий знімок**: дві задачі, обидві `added`. Кеш порожній, тому перший знімок прийшов з сервера.
2. **Власний запис клієнта**: слухач спрацював двічі. Спершу миттєво з `pending=true` — це компенсація затримки, інтерфейс уже показує нову задачу. Потім, коли сервер підтвердив, — та сама задача з `pending=false` (`modified` лише в метаданих).
3. **Зміна з сервера** прийшла як `modified`: інший клієнт (тут — Admin SDK) змінив поле.
4. **Документ вийшов з умови запиту**: `done: true` — і для цього слухача задача `removed`, хоча документ не видалено. Знімок лише з метаданими перед ним — SDK на мить позначив результат як непідтверджений (`cache=true`), поки сервер синхронізував зміну запиту.

## 2. `onSnapshot` для документа

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, deleteDoc, onSnapshot } from 'firebase/firestore';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ref = doc(db, 'profiles/ann');

const unsubscribe = onSnapshot(ref, snap => {
  console.log(snap.exists() ? snap.data() : 'missing', snap.metadata.hasPendingWrites);
});
await sleep(200);
await setDoc(ref, { name: 'Ann', city: 'Kyiv' });
await sleep(200);
await updateDoc(ref, { city: 'Lviv' });
await sleep(200);
await deleteDoc(ref);
await sleep(200);
unsubscribe();
await setDoc(ref, { name: 'After unsubscribe' });
```

```text
missing false
{ name: 'Ann', city: 'Kyiv' } true
{ name: 'Ann', city: 'Lviv' } true
missing false
```

- Слухач викликається одразу з поточним станом, навіть якщо документа немає.
- Без `includeMetadataChanges` знімок лише з метаданими (підтвердження сервером) не приходить: тут кожен запис дав один виклик з `pending=true`.
- `onSnapshot` повертає функцію відписки. Після неї викликів немає.

Сигнатури:

```js
onSnapshot(ref, snap => {});
onSnapshot(ref, snap => {}, error => {});
onSnapshot(ref, { includeMetadataChanges: true }, snap => {});
onSnapshot(ref, { next: snap => {}, error: e => {}, complete: () => {} });
```

## 3. `docChanges`: що саме змінилося

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, deleteDoc, query, orderBy, onSnapshot } from 'firebase/firestore';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const col = collection(db, 'board');
await setDoc(doc(col, 'a'), { score: 10 });
await setDoc(doc(col, 'b'), { score: 20 });

const unsubscribe = onSnapshot(query(col, orderBy('score', 'desc')), snap => {
  console.log(snap.docChanges().map(c => `${c.type} ${c.doc.id} ${c.oldIndex}->${c.newIndex}`).join(' | '));
});
await sleep(200);
await updateDoc(doc(col, 'a'), { score: 30 });
await sleep(200);
await setDoc(doc(col, 'c'), { score: 25 });
await sleep(200);
await deleteDoc(doc(col, 'b'));
await sleep(200);
unsubscribe();
```

```text
added b -1->0 | added a -1->1
modified a 1->0
added c -1->1
removed b 2->-1
```

| `type` | `oldIndex` | `newIndex` | Коли |
|---|---|---|---|
| `added` | `-1` | позиція | Документ з'явився в результаті: створено або почав відповідати умові |
| `modified` | стара позиція | нова позиція | Змінився, лишився в результаті; позиція могла змінитися |
| `removed` | стара позиція | `-1` | Зник з результату: видалено або перестав відповідати умові |

Індекси дозволяють оновлювати список у DOM точково, без перемальовування. Для React і подібних простіше брати `snap.docs` цілком, а `docChanges` — для анімацій, сповіщень «нове повідомлення», інкрементальних структур.

## 4. Компенсація затримки і метадані

| `hasPendingWrites` | `fromCache` | Що означає |
|---|---|---|
| `true` | будь-яке | У знімку є локальні записи, ще не підтверджені сервером |
| `false` | `false` | Знімок актуальний: збігається з сервером |
| `false` | `true` | Дані з кешу; сервер ще не відповів або мережі немає |

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ref = doc(db, 'messages/m1');
const unsubscribe = onSnapshot(ref, { includeMetadataChanges: true }, snap => {
  if (!snap.exists()) return;
  console.log('pending:', snap.metadata.hasPendingWrites, 'sentAt:', snap.get('sentAt') === null ? null : 'Timestamp');
});
await setDoc(ref, { text: 'Hi', sentAt: serverTimestamp() });
await sleep(300);
unsubscribe();
```

```text
pending: true sentAt: null
pending: true sentAt: null
pending: false sentAt: Timestamp
```

Інтерфейс чату використовує це прямо: повідомлення з `hasPendingWrites` показують сірим з годинником, після підтвердження — звичайним. `serverTimestamp` до підтвердження — `null`, тому сортування за ним у локальному знімку потребує `serverTimestamps: 'estimate'`.

## 5. Помилки і відписка

Правила відкривають усе, крім колекції `private`. Окремий `match /private/{id}` з `allow read: if false` не допоміг би: дозволи різних `match` об'єднуються через «або», і загальне правило все одно дало б доступ.

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{collection}/{document=**} {
      allow read, write: if collection != 'private';
    }
  }
}
```

```js
import { db } from './client.mjs';
import { doc, onSnapshot } from 'firebase/firestore';

const unsubscribe = onSnapshot(doc(db, 'private/secret'), () => console.log('data'), error => console.log('listener error:', error.code));
```

```text
listener error: permission-denied
```

- Після помилки слухач зупинено назавжди: нових викликів не буде, навіть якщо правила змінять. Потрібно підписатися знову.
- Без колбека помилки вона потрапить у консоль, а застосунок про неї не дізнається — завжди передавайте `error`.
- Типова причина `permission-denied` у слухачі — запит, ширший за правила: правила перевіряють запит цілком, а не кожен документ ([[08 Security Rules|Security Rules]]).

Відписка обов'язкова: кожен слухач — відкритий потік і оплачувані зміни.

```js
useEffect(() => {
  const unsubscribe = onSnapshot(query(...), snap => setItems(snap.docs.map(d => d.data())));
  return unsubscribe;
}, []);
```

## 6. Офлайн

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, setDoc, getDoc, getDocFromServer, getDocFromCache, disableNetwork, enableNetwork, waitForPendingWrites } from 'firebase/firestore';

await setDoc(doc(db, 'notes/known'), { title: 'Cached' });
await disableNetwork(db);

const pending = setDoc(doc(db, 'notes/offline'), { title: 'Written offline' });
const local = await getDoc(doc(db, 'notes/offline'));
console.log('local read:', local.data().title, local.metadata.hasPendingWrites, local.metadata.fromCache);
console.log('from cache:', (await getDocFromCache(doc(db, 'notes/known'))).get('title'));
try { await getDocFromServer(doc(db, 'notes/known')); } catch (e) { console.log('from server:', e.code); }
try { await getDocFromCache(doc(db, 'notes/never')); } catch (e) { console.log('never cached:', e.code); }
console.log('server has it:', (await adminDb.doc('notes/offline').get()).exists);

await enableNetwork(db);
await pending;
await waitForPendingWrites(db);
console.log('server has it:', (await adminDb.doc('notes/offline').get()).exists);
```

```text
local read: Written offline true true
from cache: Cached
from server: unavailable
never cached: unavailable
server has it: false
server has it: true
```

- `disableNetwork` імітує відсутність мережі: SDK працює лише з локальною базою.
- Записи офлайн стають у чергу; проміс `setDoc` виконається лише після підтвердження сервером, тому в офлайн-коді його не чекають (`await`) перед оновленням інтерфейсу.
- `getDoc` офлайн повертає кеш (`fromCache: true`), якщо документ там є; `getDocFromServer` падає з `unavailable`; `getDocFromCache` для документа, якого в кеші немає, теж `unavailable`.
- `waitForPendingWrites` — проміс, що виконується, коли черга записів порожня.
- Пакетні записи стають у чергу так само, як звичайні. Транзакції — ні: кожна йде на сервер окремим запитом. `disableNetwork` зупиняє лише потоки слухачів і черги записів, тому транзакція після нього все одно дійде до сервера, а при справжній відсутності зв'язку після повторів упаде з `unavailable`.

| Функція | Звідки | Без мережі |
|---|---|---|
| `getDoc`, `getDocs` | Сервер, при невдачі — кеш | Кеш |
| `getDocFromServer`, `getDocsFromServer` | Лише сервер | `unavailable` |
| `getDocFromCache`, `getDocsFromCache` | Лише кеш | Кеш або `unavailable` |
| `onSnapshot` | Кеш одразу, потім сервер | Кеш з `fromCache: true` |

## 7. Кеш: пам'ять і IndexedDB

```js
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache } from 'firebase/firestore';

const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
```

| Кеш | Де | Переживає перезавантаження | За замовчуванням |
|---|---|---|---|
| `memoryLocalCache()` | Пам'ять | Ні | Веб, Node |
| `persistentLocalCache()` | IndexedDB | Так: сторінка відкривається з даними без мережі | Android, iOS — так; веб — треба ввімкнути |
| `persistentMultipleTabManager()` | IndexedDB, спільний для вкладок | Так | Для кількох вкладок одного сайту |

`initializeFirestore` замість `getFirestore` — бо налаштування кешу задають до першого використання. У Node немає IndexedDB:

```js
import { initializeApp } from 'firebase/app';
import { initializeFirestore, persistentLocalCache, connectFirestoreEmulator, doc, setDoc } from 'firebase/firestore';

const app = initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
const db = initializeFirestore(app, { localCache: persistentLocalCache() });
connectFirestoreEmulator(db, '127.0.0.1', 8080);
await setDoc(doc(db, 'z/1'), { ok: true });
console.log('works with memory cache');
```

```text
[2026-12-22T17:35:34.497Z]  @firebase/firestore: Firestore (13.5.0): Error using user provided cache. Falling back to memory cache: FirebaseError: [code=unimplemented]: This platform is either missing IndexedDB or is known to have an incomplete implementation. Offline persistence has been disabled.
works with memory cache
```

SDK попередив і перейшов на кеш у пам'яті. З постійним кешем слухач у браузері спершу віддає знімок з IndexedDB (`fromCache: true`), а потім серверний — сторінка показує дані миттєво. Ціна: дані користувача лишаються на диску після виходу. На спільних комп'ютерах при виході викликають `terminate(db)` і `clearIndexedDbPersistence(db)`.

## 8. Вартість і межі слухачів

| Подія | Читань |
|---|---|
| Початковий знімок | По одному на кожен документ результату |
| Документ додано, змінено, вийшов з результату | Одне |
| Знімок з кешу | Нуль |
| Повторне підключення слухача після розриву понад 30 хвилин | Як новий запит |
| Запит без результатів | Одне |

- Слухач `onSnapshot(collection(db, 'messages'))` без `limit` — найдорожча помилка: уся колекція при кожному відкритті.
- Для чату: `orderBy('sentAt', 'desc'), limit(50)` і курсор для старіших.
- Межа — близько 1 000 000 одночасних з'єднань і 100 слухачів на клієнта як розумна практика; для дуже частих дрібних оновлень (курсори співавторів, «друкує…») краще [[10 Realtime Database|Realtime Database]], де тарифікується трафік, а не операції.
- Агрегації (`count`, `sum`) у слухачах недоступні.

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Слухач спрацює лише на зміни | Перший виклик — одразу, з поточним станом |
| `removed` означає, що документ видалено | Документ вийшов з результату запиту — можливо, просто змінився |
| Власний запис прийде в слухач після відповіді сервера | Одразу, з `hasPendingWrites: true` |
| Підтвердження запису сервером викличе слухача | Лише з `includeMetadataChanges: true` |
| `await setDoc` офлайн виконається одразу | Лише після синхронізації з сервером |
| Помилка слухача тимчасова, він відновиться | Слухач зупинено; потрібно підписатися знову |
| Відписуватися не обов'язково | Слухач тримає потік і оплачує зміни |
| Офлайн-режим у вебі ввімкнено за замовчуванням | Кеш у пам'яті; для IndexedDB — `persistentLocalCache` |
| Транзакції працюють офлайн | Потрібен сервер |
| Знімок з кешу актуальний | `fromCache: true` — дані можуть бути застарілими |

## 10. Шпаргалка

| Що | Як |
|---|---|
| Слухати документ | `const un = onSnapshot(ref, snap => {}, err => {})` |
| Слухати запит | `onSnapshot(query(col, where(...), limit(50)), snap => snap.docs)` |
| Зміни | `snap.docChanges().forEach(c => c.type, c.oldIndex, c.newIndex)` |
| Метадані | `snap.metadata.hasPendingWrites`, `snap.metadata.fromCache` |
| Підтвердження сервером | `{ includeMetadataChanges: true }` |
| Відписатися | `un()` |
| Офлайн вручну | `disableNetwork(db)`, `enableNetwork(db)` |
| Лише кеш / сервер | `getDocFromCache`, `getDocFromServer` |
| Дочекатися черги | `waitForPendingWrites(db)` |
| Постійний кеш | `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })` |
| Очистити кеш | `terminate(db)`, потім `clearIndexedDbPersistence(db)` |

## Задачі для закріплення

Фрагменти — файли в `lab/`, правила відкриті, дані перед кожним запуском очищено. Скрипт завершується через 0,5 секунди після останнього рядка, тож пізніші виклики слухача не виводяться.

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, onSnapshot } from 'firebase/firestore';
onSnapshot(doc(db, 'a/none'), snap => console.log('called', snap.exists()));
```

**2.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
await setDoc(doc(db, 'a/1'), { v: 1 });
onSnapshot(doc(db, 'a/1'), snap => console.log(snap.get('v')));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(db, 'a/1'), { v: 2 });
```

**3.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
const un = onSnapshot(doc(db, 'a/1'), snap => console.log(snap.exists() ? snap.get('v') : 'none'));
await new Promise(r => setTimeout(r, 200));
un();
await setDoc(doc(db, 'a/1'), { v: 1 });
```

**4.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, addDoc, onSnapshot } from 'firebase/firestore';
const col = collection(db, 'chat');
onSnapshot(col, snap => console.log(snap.size, snap.docChanges().map(c => c.type).join(',')));
await new Promise(r => setTimeout(r, 200));
await addDoc(col, { text: 'hi' });
await addDoc(col, { text: 'there' });
```

**5.** Чому слухач у задачі 4 бачить власний запис, хоча сервер ще не відповів?

**6.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
onSnapshot(doc(db, 'a/1'), snap => snap.exists() && console.log('pending', snap.metadata.hasPendingWrites));
await setDoc(doc(db, 'a/1'), { v: 1 });
```

**7.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
onSnapshot(doc(db, 'a/1'), { includeMetadataChanges: true }, snap => snap.exists() && console.log('pending', snap.metadata.hasPendingWrites));
await setDoc(doc(db, 'a/1'), { v: 1 });
```

**8.** Навіщо передавати в `onSnapshot` колбек помилки?

**9.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, onSnapshot } from 'firebase/firestore';
onSnapshot(doc(db, 'a/1'), snap => console.log(snap.exists() ? snap.get('by') : 'none', snap.metadata.hasPendingWrites));
await new Promise(r => setTimeout(r, 200));
await adminDb.doc('a/1').set({ by: 'server' });
```

**10.** Скільки читань коштує відкриття слухача на запит, що повертає 25 документів?

### Рівень 2. `docChanges`

**11.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, onSnapshot, query, where } from 'firebase/firestore';
const col = collection(db, 'todo');
await setDoc(doc(col, 'x'), { done: false });
onSnapshot(query(col, where('done', '==', false)), snap => console.log(snap.docChanges().map(c => `${c.type}:${c.doc.id}`).join(' ')));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(col, 'x'), { done: true });
```

**12.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, onSnapshot, query, orderBy } from 'firebase/firestore';
const col = collection(db, 'rank');
await setDoc(doc(col, 'a'), { s: 1 });
await setDoc(doc(col, 'b'), { s: 2 });
await setDoc(doc(col, 'c'), { s: 3 });
onSnapshot(query(col, orderBy('s')), snap => console.log(snap.docChanges().map(c => `${c.type} ${c.doc.id} ${c.oldIndex}->${c.newIndex}`).join(' | ')));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(col, 'a'), { s: 10 });
```

**13.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
const col = collection(db, 'top');
for (const [id, s] of [['a', 5], ['b', 4], ['c', 3]]) await setDoc(doc(col, id), { s });
onSnapshot(query(col, orderBy('s', 'desc'), limit(2)), snap => console.log(snap.docs.map(d => d.id).join(','), '|', snap.docChanges().map(c => `${c.type}:${c.doc.id}`).join(' ')));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(col, 'c'), { s: 9 });
```

**14.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, onSnapshot } from 'firebase/firestore';
const col = collection(db, 'm');
await setDoc(doc(col, 'a'), { v: 1 });
onSnapshot(col, snap => console.log(snap.docChanges().length, snap.docChanges().map(c => c.type).join(',')));
await new Promise(r => setTimeout(r, 200));
await updateDoc(doc(col, 'a'), { v: 1 });
await updateDoc(doc(col, 'a'), { v: 2 });
```

**15.** Чому оновлення `v: 1 → 1` у задачі 14 не дало виклику?

**16.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
const col = collection(db, 'd');
await setDoc(doc(col, 'a'), { v: 1 });
await setDoc(doc(col, 'b'), { v: 2 });
onSnapshot(col, snap => console.log(snap.size, snap.docChanges().map(c => `${c.type}:${c.doc.id}:${c.oldIndex}`).join(' ')));
await new Promise(r => setTimeout(r, 200));
await deleteDoc(doc(col, 'a'));
```

**17.** Як за `docChanges` реалізувати сповіщення «нове повідомлення», не показуючи його для повідомлень з початкового знімка?

**18.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, writeBatch, doc, onSnapshot } from 'firebase/firestore';
const col = collection(db, 'b');
onSnapshot(col, snap => console.log(snap.size, snap.docChanges().length));
await new Promise(r => setTimeout(r, 200));
const batch = writeBatch(db);
for (let i = 0; i < 3; i++) batch.set(doc(col, `x${i}`), { i });
await batch.commit();
```

**19.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, onSnapshot } from 'firebase/firestore';
const col = collection(db, 'two');
const log = name => snap => console.log(name, snap.size);
onSnapshot(col, log('first'));
onSnapshot(col, log('second'));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(col, 'a'), { v: 1 });
```

**20.** Два компоненти слухають той самий запит. Скільки разів сервер передасть кожну зміну і скільки читань буде нараховано?

### Рівень 3. Метадані і компенсація затримки

**21.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
onSnapshot(doc(db, 'msg/1'), { includeMetadataChanges: true }, s => s.exists() && console.log(s.get('at') === null ? 'null' : 'time', s.metadata.hasPendingWrites));
await setDoc(doc(db, 'msg/1'), { at: serverTimestamp() });
```

**22.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
onSnapshot(doc(db, 'msg/1'), s => s.exists() && console.log(s.data({ serverTimestamps: 'estimate' }).at.constructor.name, s.metadata.hasPendingWrites));
await setDoc(doc(db, 'msg/1'), { at: serverTimestamp() });
```

**23.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
const events = [];
onSnapshot(doc(db, 'x/1'), { includeMetadataChanges: true }, s => events.push(`${s.exists()}/${s.metadata.hasPendingWrites}/${s.metadata.fromCache}`));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(db, 'x/1'), { a: 1 });
await new Promise(r => setTimeout(r, 200));
console.log(events.join(' '));
```

**24.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot, increment } from 'firebase/firestore';
await setDoc(doc(db, 'c/1'), { n: 1 });
onSnapshot(doc(db, 'c/1'), s => console.log(s.get('n'), s.metadata.hasPendingWrites));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(db, 'c/1'), { n: increment(5) }, { merge: true });
```

**25.** Як показати повідомлення чату сірим, поки сервер його не прийняв?

**26.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, updateDoc, onSnapshot } from 'firebase/firestore';
onSnapshot(doc(db, 'ghost/1'), s => console.log('snap', s.exists()));
await new Promise(r => setTimeout(r, 200));
await updateDoc(doc(db, 'ghost/1'), { v: 1 }).catch(e => console.log(e.code));
```

**27.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, onSnapshot, query, where } from 'firebase/firestore';
const col = collection(db, 'q');
onSnapshot(query(col, where('tag', '==', 'x')), s => console.log(s.size, s.metadata.hasPendingWrites));
await new Promise(r => setTimeout(r, 200));
await setDoc(doc(col, 'a'), { tag: 'y' });
await setDoc(doc(col, 'b'), { tag: 'x' });
```

**28.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const write = setDoc(doc(db, 'w/1'), { v: 1 });
const snap = await getDoc(doc(db, 'w/1'));
console.log(snap.exists(), snap.metadata.hasPendingWrites);
await write;
console.log((await getDoc(doc(db, 'w/1'))).metadata.hasPendingWrites);
```

**29.** Чому в задачі 28 `getDoc` бачить документ ще до завершення `setDoc`?

**30.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, onSnapshot } from 'firebase/firestore';
const un = onSnapshot(doc(db, 'a/1'), { next: s => console.log('next', s.exists()), error: e => console.log('error', e.code) });
console.log(typeof un);
```

### Рівень 4. Офлайн

**31.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, disableNetwork } from 'firebase/firestore';
await setDoc(doc(db, 'n/1'), { v: 1 });
await disableNetwork(db);
const s = await getDoc(doc(db, 'n/1'));
console.log(s.get('v'), s.metadata.fromCache);
```

**32.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, getDoc, disableNetwork } from 'firebase/firestore';
await disableNetwork(db);
try {
  await getDoc(doc(db, 'n/never'));
} catch (e) {
  console.log(e.code);
}
```

**33.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, setDoc, disableNetwork, enableNetwork, waitForPendingWrites } from 'firebase/firestore';
await disableNetwork(db);
setDoc(doc(db, 'n/q'), { v: 'queued' });
console.log((await adminDb.doc('n/q').get()).exists);
await enableNetwork(db);
await waitForPendingWrites(db);
console.log((await adminDb.doc('n/q').get()).get('v'));
```

**34.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, runTransaction, disableNetwork } from 'firebase/firestore';
await setDoc(doc(db, 'n/t'), { v: 1 });
await disableNetwork(db);
const result = await Promise.race([
  runTransaction(db, async tx => {
    const v = (await tx.get(doc(db, 'n/t'))).get('v');
    tx.update(doc(db, 'n/t'), { v: v + 1 });
  }).then(() => 'committed', e => e.code),
  new Promise(r => setTimeout(() => r('still waiting'), 1500)),
]);
console.log(result);
```

**35.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, writeBatch, getDoc, disableNetwork } from 'firebase/firestore';
await disableNetwork(db);
const batch = writeBatch(db);
batch.set(doc(db, 'o/1'), { v: 1 });
batch.set(doc(db, 'o/2'), { v: 2 });
batch.commit();
const [a, b] = await Promise.all([getDoc(doc(db, 'o/1')), getDoc(doc(db, 'o/2'))]);
console.log(a.get('v'), b.get('v'), a.metadata.hasPendingWrites);
```

**36.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, onSnapshot, disableNetwork, enableNetwork } from 'firebase/firestore';
await adminDb.doc('live/1').set({ v: 1 });
onSnapshot(doc(db, 'live/1'), s => console.log(s.get('v'), s.metadata.fromCache));
await new Promise(r => setTimeout(r, 200));
await disableNetwork(db);
await adminDb.doc('live/1').set({ v: 2 });
await new Promise(r => setTimeout(r, 200));
await enableNetwork(db);
await new Promise(r => setTimeout(r, 300));
```

**37.** Чому в задачі 36 слухач не дізнався про `v: 2`, поки мережу було вимкнено?

**38.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { collection, getDocsFromCache, getDocs, query, where } from 'firebase/firestore';
const col = collection(db, 'cq');
await adminDb.doc('cq/a').set({ t: 'x' });
await adminDb.doc('cq/b').set({ t: 'y' });
await getDocs(query(col, where('t', '==', 'x')));
const cached = await getDocsFromCache(query(col));
console.log(cached.size, cached.docs.map(d => d.id));
```

**39.** Офлайн-користувач створив 10 нотаток і закрив вкладку до появи мережі. Що станеться з нотатками з кешем у пам'яті і з `persistentLocalCache`?

**40.** Чому для офлайн-застосунку не пишуть `await setDoc(...)` перед переходом на наступний екран?

### Рівень 5. Практика

**41.** Напишіть функцію `watchList(query, onChange)`, що підтримує масив документів за `docChanges` (вставка, зміна, видалення за індексами) і повертає відписку. Перевірте, що масив збігається з `snap.docs`.

**42.** Напишіть функцію `onceFromServer(ref)`, що чекає першого знімка з `fromCache === false` і відписується.

**43.** Напишіть слухач для чату: останні 3 повідомлення за `sentAt`, нові першими, з позначкою «надсилається» для непідтверджених.

**44.** Напишіть скрипт, що підраховує, скільки разів викликався слухач документа за 5 записів з `includeMetadataChanges` і без.

**45.** Напишіть функцію `subscribeWithRetry(ref, onData)`, що після помилки слухача пробує підписатися знову через затримку (максимум 3 рази).

**46.** Як реалізувати індикатор «немає з'єднання» на основі метаданих знімків?

**47.** Напишіть скрипт, що показує: зміна документа, який не відповідає умові запиту, не викликає слухача цього запиту.

**48.** Сторінка дашборда слухає 20 запитів по 100 документів, і користувачі тримають її відкритою весь день. Що станеться з вартістю і як її зменшити?

**49.** Напишіть «список з живим оновленням і пагінацією»: перша сторінка — слухач на `limit(2)`, наступні — одноразові `getDocs` з курсором.

**50.** Чим відрізняється поведінка `getDoc` і `onSnapshot` для сторінки, що відкривається в браузері з `persistentLocalCache` без мережі?

### Відповіді

**1.**

```text
called false
```

**2.**

```text
1
2
```

**3.**

```text
none
```

**4.**

```text
0 
1 added
2 added
```

**5.** Компенсація затримки: запис спершу застосовується до локальної бази SDK, і слухачі, що читають її, одразу отримують знімок з `hasPendingWrites: true`. Сервер підтвердить або відкотить запис пізніше.

**6.**

```text
pending true
```

**7.**

```text
pending true
pending true
pending false
```

**8.** Слухач з помилкою (відмова правил, відсутній індекс у хмарі) зупиняється назавжди. Без колбека застосунок цього не помітить: дані просто перестануть оновлюватися, а повідомлення буде лише в консолі.

**9.**

```text
none false
server false
```

**10.** 25 читань — по одному на кожен документ початкового знімка.

**11.**

```text
added:x
removed:x
```

**12.**

```text
added a -1->0 | added b -1->1 | added c -1->2
modified a 0->2
```

**13.**

```text
a,b | added:a added:b
c,a | removed:b added:c
```

`c` з рахунком 9 увійшов у топ-2 і витіснив `b`.

**14.**

```text
1 added
1 modified
```

**15.** Запис не змінив даних документа: SDK порівнює знімки і не викликає слухача, якщо результат той самий (метадані без `includeMetadataChanges` не враховуються).

**16.**

```text
2 added:a:-1 added:b:-1
1 removed:a:0
```

**17.** Пропустити перший виклик слухача (початковий знімок) прапорцем, а далі реагувати лише на `change.type === 'added'`. Інший варіант — ігнорувати зміни з `snap.metadata.hasPendingWrites`, щоб не сповіщати про власні повідомлення.

**18.**

```text
0 0
3 3
```

Пакет застосовано локально атомарно: усі три документи з'явилися в одному знімку.

**19.**

```text
first 0
second 0
first 1
second 1
```

**20.** SDK тримає одне серверне підключення на однаковий запит і розсилає знімки обом слухачам локально, тож сервер передає кожну зміну один раз і читання нараховуються один раз.

**21.**

```text
null true
null true
time false
```

**22.**

```text
Timestamp true
Timestamp false
```

**23.**

```text
false/false/false true/true/false true/false/false
```

**24.**

```text
1 false
6 true
```

`increment` застосовано локально до кешованого значення: інтерфейс одразу бачить 6.

**25.** Слухати з `includeMetadataChanges: true` і для кожного документа брати `doc.metadata.hasPendingWrites`: `true` — сірий з годинником, `false` — звичайний.

**26.**

```text
snap false
not-found
```

Сервер відхилив `updateDoc` неіснуючого документа. Локально запис не створив документ, тож відкочувати нічого.

**27.**

```text
0 false
1 true
```

Запис `a` не потрапив під умову, тому не дав виклику.

**28.**

```text
true true
false
```

**29.** `getDoc` читає з локальної бази, якщо там є непідтверджені записи цього документа: SDK показує власні зміни, щоб читання відповідали інтерфейсу.

**30.**

```text
function
next false
```

**31.**

```text
1 true
```

**32.**

```text
unavailable
```

**33.**

```text
false
queued
```

**34.**

```text
committed
```

`disableNetwork` не зачіпає транзакцій: вони не стоять у черзі, а йдуть окремим запитом до сервера, і сервер тут доступний. Якщо сервер справді недоступний, транзакція падає:

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, runTransaction, setLogLevel } from 'firebase/firestore';

setLogLevel('silent');
const db = getFirestore(initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' }));
connectFirestoreEmulator(db, '127.0.0.1', 8099);
try {
  await runTransaction(db, async tx => { tx.set(doc(db, 'n/t'), { v: 1 }); });
} catch (e) {
  console.log(e.code);
}
```

```text
unavailable
```

Порт 8099 ніхто не слухає — так виглядає транзакція без зв'язку.

**35.**

```text
1 2 true
```

**36.**

```text
1 false
2 false
```

**37.** Слухач отримує зміни з сервера лише через мережеве з'єднання. Після `enableNetwork` SDK заново синхронізував запит і прислав нове значення.

**38.**

```text
1 [ 'a' ]
```

Кеш містить лише документи, які вже приходили з сервера або були записані цим клієнтом; про `b` він не знає. Якби `b` записав сам клієнт, він був би в кеші.

**39.** З кешем у пам'яті черга записів зникне разом з вкладкою — нотатки втрачено. З `persistentLocalCache` черга лежить в IndexedDB: при наступному відкритті SDK відправить записи на сервер.

**40.** Проміс `setDoc` виконується лише після підтвердження сервером. Офлайн він висить, доки не з'явиться мережа, і інтерфейс зависне. Запис уже в локальній базі й видимий слухачам — переходити можна одразу, а помилку обробити через `.catch`.

**41.**

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, deleteDoc, query, orderBy, onSnapshot } from 'firebase/firestore';

function watchList(q, onChange) {
  const items = [];
  return onSnapshot(q, snap => {
    for (const c of snap.docChanges()) {
      if (c.type !== 'added') items.splice(c.oldIndex, 1);
      if (c.type !== 'removed') items.splice(c.newIndex, 0, { id: c.doc.id, ...c.doc.data() });
    }
    onChange([...items], snap.docs.map(d => d.id));
  });
}

const col = collection(db, 'list');
for (const [id, s] of [['a', 1], ['b', 2], ['c', 3]]) await setDoc(doc(col, id), { s });
const un = watchList(query(col, orderBy('s')), (items, truth) => console.log(items.map(i => i.id).join(','), items.map(i => i.id).join(',') === truth.join(',')));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await sleep(200);
await updateDoc(doc(col, 'a'), { s: 9 });
await sleep(200);
await deleteDoc(doc(col, 'b'));
await sleep(200);
await setDoc(doc(col, 'd'), { s: 0 });
await sleep(200);
un();
```

```text
a,b,c true
b,c,a true
c,a true
d,c,a true
```

**42.**

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';

function onceFromServer(ref) {
  return new Promise((resolve, reject) => {
    const un = onSnapshot(ref, { includeMetadataChanges: true }, snap => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      un();
      resolve(snap);
    }, reject);
  });
}

await setDoc(doc(db, 'cfg/app'), { version: 3 });
const snap = await onceFromServer(doc(db, 'cfg/app'));
console.log(snap.get('version'), snap.metadata.fromCache);
```

```text
3 false
```

**43.**

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { Timestamp } from 'firebase-admin/firestore';
import { collection, addDoc, query, orderBy, limit, onSnapshot, serverTimestamp } from 'firebase/firestore';

const col = collection(db, 'rooms/r1/messages');
for (const [i, text] of ['one', 'two', 'three', 'four'].entries()) {
  await adminDb.collection('rooms/r1/messages').add({ text, sentAt: Timestamp.fromMillis(1_000_000 + i) });
}

const un = onSnapshot(query(col, orderBy('sentAt', 'desc'), limit(3)), { includeMetadataChanges: true }, snap => {
  console.log(snap.docs.map(d => `${d.get('text')}${d.metadata.hasPendingWrites ? ' (sending)' : ''}`).join(' | '));
});
await new Promise(r => setTimeout(r, 200));
await addDoc(col, { text: 'five', sentAt: serverTimestamp() });
await new Promise(r => setTimeout(r, 300));
un();
```

```text
four | three | two
five (sending) | four | three
five | four | three
```

Нове повідомлення одразу стало першим з позначкою «sending»: для сортування локального знімка SDK бере оцінку мітки часу сервера, хоча `get('sentAt')` до підтвердження повертає `null`. Після відповіді сервера позначка зникла, а порядок лишився.

**44.**

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';

let plain = 0;
let withMeta = 0;
const ref = doc(db, 'count/1');
onSnapshot(ref, () => plain++);
onSnapshot(ref, { includeMetadataChanges: true }, () => withMeta++);
await new Promise(r => setTimeout(r, 200));
for (let i = 1; i <= 5; i++) await setDoc(ref, { i });
await new Promise(r => setTimeout(r, 300));
console.log(plain, withMeta);
```

```text
6 11
```

Без метаданих — початковий знімок плюс 5 локальних змін. З метаданими додаються підтвердження сервера.

**45.** З правилами розділу 5, що закривають `private`:

```js
import { db } from './client.mjs';
import { doc, onSnapshot } from 'firebase/firestore';

function subscribeWithRetry(ref, onData, { attempts = 3, delay = 200 } = {}) {
  let unsubscribe = () => {};
  let left = attempts;
  const start = () => {
    unsubscribe = onSnapshot(ref, onData, error => {
      console.log('error', error.code, 'left', left);
      if (left-- > 0) setTimeout(start, delay);
    });
  };
  start();
  return () => unsubscribe();
}

subscribeWithRetry(doc(db, 'private/secret'), () => console.log('data'));
```

```text
error permission-denied left 3
error permission-denied left 2
error permission-denied left 1
error permission-denied left 0
```

Повторювати варто тимчасові помилки (`unavailable`); `permission-denied` після трьох спроб лишиться тим самим — його показують користувачу.

**46.** Слухати важливий запит з `includeMetadataChanges: true` і показувати «немає з'єднання», коли `snap.metadata.fromCache === true` довше за кілька секунд; ховати, коли прийшов знімок з `fromCache === false`. Окремо — `navigator.onLine` і події `online`/`offline` браузера, бо мережа може бути, а сервер недоступний.

**47.**

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, updateDoc, query, where, onSnapshot } from 'firebase/firestore';

const col = collection(db, 'filtered');
await setDoc(doc(col, 'in'), { kind: 'a', v: 0 });
await setDoc(doc(col, 'out'), { kind: 'b', v: 0 });
let calls = 0;
onSnapshot(query(col, where('kind', '==', 'a')), () => calls++);
await new Promise(r => setTimeout(r, 200));
for (let i = 1; i <= 3; i++) await updateDoc(doc(col, 'out'), { v: i });
await new Promise(r => setTimeout(r, 200));
console.log(calls);
```

```text
1
```

**48.** Відкриття — 2000 читань; далі кожна зміна будь-якого з 2000 документів — читання для кожного відкритого дашборда, тож вартість множиться на кількість користувачів і частоту змін. Зменшити: агреговані документи (функція раз на хвилину пише `dashboards/summary`), слухати один документ замість 20 запитів; менші `limit`; відписуватися при прихованій вкладці (`visibilitychange`); для метрик, що змінюються щосекунди, — Realtime Database або періодичне оновлення.

**49.**

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, query, orderBy, limit, startAfter, onSnapshot, getDocs } from 'firebase/firestore';

const col = collection(db, 'feed');
for (const [id, t] of [['p1', 5], ['p2', 4], ['p3', 3], ['p4', 2], ['p5', 1]]) await setDoc(doc(col, id), { t });

const base = query(col, orderBy('t', 'desc'));
let lastOfFirstPage = null;
const un = onSnapshot(query(base, limit(2)), snap => {
  lastOfFirstPage = snap.docs.at(-1);
  console.log('live:', snap.docs.map(d => d.id).join(','));
});
await new Promise(r => setTimeout(r, 200));
const more = await getDocs(query(base, startAfter(lastOfFirstPage), limit(2)));
console.log('page 2:', more.docs.map(d => d.id).join(','));
await setDoc(doc(col, 'p0'), { t: 9 });
await new Promise(r => setTimeout(r, 200));
un();
```

```text
live: p1,p2
page 2: p3,p4
live: p0,p1
```

Новий пост змістив живу першу сторінку, а друга — знімок на момент завантаження. Тому `p2` тепер «випав» з обох; такі розриви прийнятні для стрічки або закриваються, якщо друга сторінка теж слухач з курсором `startAfter` збереженого документа.

**50.** `getDoc` спершу пробує сервер, чекає таймаут з'єднання і лише потім віддає кеш — сторінка помітно «думає». `onSnapshot` віддає знімок з IndexedDB одразу з `fromCache: true`, а серверний — коли з'явиться мережа. Тому для офлайн-першого інтерфейсу дані показують через слухачі.
