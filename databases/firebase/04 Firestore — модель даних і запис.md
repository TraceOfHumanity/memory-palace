# Firestore — модель даних і запис

Cloud Firestore — документна NoSQL-база: дані лежать у документах, документи — у колекціях, у документів можуть бути підколекції. Кожен документ має адресу-шлях, набір типізованих полів і обмеження в 1 МіБ. Нотатка пояснює ієрархію колекцій і документів, шляхи й посилання, типи даних, ідентифікатори, різницю між `setDoc`, `setDoc` з `merge`, `updateDoc` і `addDoc`, вкладені поля і шляхи з крапками, спеціальні значення `serverTimestamp`, `increment`, `arrayUnion`, `arrayRemove`, `deleteField`, читання одного документа, конвертери, видалення і долю підколекцій, межі бази, а також відмінності Admin SDK.

Пов'язані нотатки: [[01 Firebase як платформа|Firebase як платформа]], [[05 Firestore — запити й індекси|Firestore — запити й індекси]], [[06 Firestore — транзакції і пакетні записи|Firestore — транзакції і пакетні записи]], [[15 Моделювання даних і вартість|Моделювання даних і вартість]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти модель Firestore

### Firestore — файлова система з JSON-файлами

Колекція — тека, документ — файл, поля документа — JSON усередині файлу, підколекція — тека всередині «файлу». Шлях `users/ann/orders/o1` читається як «тека users, файл ann, у ньому тека orders, файл o1». Порожніх тек не буває: колекція існує, поки в ній є хоч один документ.

### Firestore — величезна хеш-таблиця шляхів

Під капотом кожен документ — запис за ключем-шляхом. Ієрархія — лише спосіб іменувати ключі: батьківський документ і підколекція зберігаються незалежно. Тому видалення документа не видаляє його підколекцій, а документ `users/ann/orders/o1` може існувати, коли `users/ann` немає.

### Firestore — об'єкти з типами, а не рядки таблиці

Документ — набір полів, кожне з власним типом: рядок, число, мітка часу, масив, вкладений об'єкт, посилання. Схеми немає: два документи однієї колекції можуть мати різні поля. Структуру тримає ваш код і правила безпеки, а не база.

### Ключовий приклад чотирма способами

Документ профілю `users/ann` = `{ name: 'Ann', address: { city: 'Kyiv', zip: '01001' } }`. Чотири способи «змінити місто на Lviv» дають різні результати:

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc } from 'firebase/firestore';

const initial = { name: 'Ann', address: { city: 'Kyiv', zip: '01001' } };
const ref = doc(db, 'users', 'ann');
const show = async label => console.log(label.padEnd(14), JSON.stringify((await getDoc(ref)).data()));

await setDoc(ref, initial);
await setDoc(ref, { address: { city: 'Lviv' } });
await show('set:');

await setDoc(ref, initial);
await setDoc(ref, { address: { city: 'Lviv' } }, { merge: true });
await show('set merge:');

await setDoc(ref, initial);
await updateDoc(ref, { 'address.city': 'Lviv' });
await show('update path:');

await setDoc(ref, initial);
await updateDoc(ref, { address: { city: 'Lviv' } });
await show('update map:');
```

```text
set:           {"address":{"city":"Lviv"}}
set merge:     {"name":"Ann","address":{"city":"Lviv","zip":"01001"}}
update path:   {"name":"Ann","address":{"city":"Lviv","zip":"01001"}}
update map:    {"name":"Ann","address":{"city":"Lviv"}}
```

1. **`setDoc`** замінює документ повністю: `name` і `zip` зникли.
2. **`setDoc` з `merge: true`** зливає глибоко: змінено лише `address.city`, решта лишилася.
3. **`updateDoc` зі шляхом `'address.city'`** змінює одне вкладене поле — те саме, що merge, але документ мусить існувати.
4. **`updateDoc` з об'єктом** замінює поле `address` цілком: `zip` зник, а `name` лишився. `updateDoc` зливає лише верхній рівень.

## 2. Ієрархія і шляхи

```text
users                         колекція
├── ann                       документ  users/ann
│   ├── name: 'Ann'           поле
│   └── orders                підколекція  users/ann/orders
│       ├── o1                документ  users/ann/orders/o1
│       └── o2
└── bob
products
└── lamp
```

Шлях чергує колекції й документи: непарна кількість сегментів — колекція, парна — документ.

```js
import { db } from './client.mjs';
import { doc, collection } from 'firebase/firestore';

const order = doc(db, 'users', 'ann', 'orders', 'o1');
console.log(order.path, order.id, order.parent.path, order.parent.parent.path);
console.log(doc(db, 'users/ann/orders/o1').path === order.path);
console.log(collection(db, 'users', 'ann', 'orders').path);

for (const make of [() => doc(db, 'users'), () => collection(db, 'users/ann')]) {
  try { make(); } catch (e) { console.log(e.code); }
}
```

```text
users/ann/orders/o1 o1 users/ann/orders users/ann
true
users/ann/orders
invalid-argument
invalid-argument
```

`doc` і `collection` лише будують посилання — запиту до сервера немає. `ref.parent` — колекція, `ref.parent.parent` — батьківський документ (`null` для кореневої колекції).

| Варіант структури | Коли |
|---|---|
| Коренева колекція `orders` з полем `userId` | Замовлення шукають і за користувачем, і загалом (адмінка, звіти) |
| Підколекція `users/{uid}/orders` | Замовлення завжди читають у контексті користувача; правила простіші |
| Масив або map усередині документа | Мало елементів, читаються завжди разом з батьком, ростуть обмежено |

Детально про вибір — у [[15 Моделювання даних і вартість|Моделювання даних і вартість]].

## 3. Типи даних

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, Timestamp, GeoPoint, Bytes } from 'firebase/firestore';

await setDoc(doc(db, 'types/all'), {
  text: 'hello',
  int: 42,
  float: 3.14,
  bool: true,
  nothing: null,
  date: new Date('2026-01-01T00:00:00Z'),
  geo: new GeoPoint(50.45, 30.52),
  bytes: Bytes.fromUint8Array(new Uint8Array([1, 2, 3])),
  ref: doc(db, 'users/ann'),
  list: [1, 'two', null],
  map: { nested: { deep: true } },
});

const data = (await getDoc(doc(db, 'types/all'))).data();
for (const [key, value] of Object.entries(data)) console.log(key.padEnd(8), value === null ? 'null' : value.constructor.name);
console.log(data.date.toDate().toISOString(), data.ref.path);
```

```text
text     String
int      Number
float    Number
bool     Boolean
nothing  null
date     Timestamp
geo      GeoPoint
bytes    Bytes
ref      DocumentReference
list     Array
map      Object
2026-01-01T00:00:00.000Z users/ann
```

| Тип Firestore | JS | Зауваження |
|---|---|---|
| string | `string` | До 1 МіБ мінус службове; UTF-8 |
| integer | `number` (ціле) | 64-бітне; з JS точне лише до 2^53 |
| double | `number` (дробове), `NaN`, `Infinity` | 64-бітне |
| boolean | `boolean` | |
| null | `null` | `undefined` заборонено |
| timestamp | `Date` при записі, `Timestamp` при читанні | Мікросекундна точність |
| geopoint | `GeoPoint` | Широта й довгота; гео-запитів немає, лише геохеші |
| bytes | `Bytes` | До 1 МіБ |
| reference | `DocumentReference` | Посилання на інший документ; не завантажується автоматично |
| array | `Array` | Масиви в масивах заборонені |
| map | об'єкт | Вкладеність до 20 рівнів |

`Date` при читанні повертається як `Timestamp`: `toDate()`, `toMillis()`, `seconds`, `nanoseconds`. `undefined` у даних — помилка, якщо не ввімкнути `ignoreUndefinedProperties` при `initializeFirestore`. Класи (`new Book()`) не приймаються напряму — лише звичайні об'єкти або конвертер.

## 4. Ідентифікатори документів

```js
import { db } from './client.mjs';
import { addDoc, collection, doc, setDoc } from 'firebase/firestore';

const added = await addDoc(collection(db, 'posts'), { title: 'Auto' });
const prepared = doc(collection(db, 'posts'));
console.log(added.id.length, prepared.id.length, /^[A-Za-z0-9]+$/.test(added.id));

for (const id of ['..', '__secret__']) {
  try { await setDoc(doc(db, 'posts', id), {}); } catch (e) { console.log(id, e.code); }
}
console.log(doc(db, 'posts', 'a/b/c').path);
```

```text
20 20 true
.. invalid-argument
__secret__ invalid-argument
posts/a/b/c
```

| Що | Правило |
|---|---|
| Автоматичний ID | 20 символів з `[A-Za-z0-9]`, випадкові, генеруються на клієнті |
| `doc(collection(...))` | Посилання з новим ID без запису: ID відомий до збереження |
| Власний ID | Будь-який рядок до 1500 байтів, без `/` |
| Заборонено | `.`, `..`, `__.*__` |
| `/` в ID | Розбивається на сегменти шляху: `doc(db, 'posts', 'a/b/c')` — документ `posts/a/b/c` |

Власний ID обирають, коли він природний і унікальний: `uid` користувача для `users/{uid}`, `${userId}_${postId}` для лайка — так один користувач фізично не може лайкнути двічі. Послідовні ID (`1`, `2`, `3`, дати) у великих колекціях створюють гарячу точку запису, тому для потоку нових документів краще автоматичні.

## 5. Запис: `setDoc`, `updateDoc`, `addDoc`, `deleteDoc`

| Операція | Документа немає | Документ є | Вкладені об'єкти |
|---|---|---|---|
| `setDoc(ref, data)` | Створює | Замінює повністю | Замінюються |
| `setDoc(ref, data, { merge: true })` | Створює | Зливає | Зливаються глибоко |
| `setDoc(ref, data, { mergeFields: ['a', 'b.c'] })` | Створює | Пише лише перелічені поля | За шляхами |
| `updateDoc(ref, data)` | Помилка `not-found` | Змінює перелічені поля верхнього рівня | Замінюються, якщо не шлях з крапкою |
| `addDoc(collectionRef, data)` | Створює з автоматичним ID | — | — |
| `deleteDoc(ref)` | Нічого, без помилки | Видаляє | — |

```js
import { db } from './client.mjs';
import { doc, updateDoc, deleteDoc, setDoc, getDoc, FieldPath } from 'firebase/firestore';

try { await updateDoc(doc(db, 'items/none'), { qty: 1 }); } catch (e) { console.log('update missing:', e.code); }
await deleteDoc(doc(db, 'items/none'));
console.log('delete missing: ok');

await setDoc(doc(db, 'items/a'), { 'price.usd': 10, price: { usd: 12 } });
await updateDoc(doc(db, 'items/a'), 'price.usd', 15);
await updateDoc(doc(db, 'items/a'), new FieldPath('price.usd'), 20);
console.log((await getDoc(doc(db, 'items/a'))).data());
```

```text
update missing: not-found
delete missing: ok
{ 'price.usd': 20, price: { usd: 15 } }
```

Крапка в ключі `updateDoc` означає шлях у вкладеному об'єкті. У `setDoc` крапка — частина імені поля. Щоб у `updateDoc` звернутися до поля з крапкою в імені, потрібен `FieldPath`. Назви полів з крапками й пробілами краще не вводити зовсім.

`setDoc` з `merge` і `updateDoc` зі шляхом схожі, але:

- `updateDoc` гарантує, що документ уже існує — помилка замість тихого створення напівпорожнього документа;
- `merge` зручний для «створити або доповнити» (upsert): налаштування користувача, лічильники;
- правила безпеки бачать їх по-різному: `setDoc` на неіснуючий документ — `create`, на існуючий — `update`.

## 6. Спеціальні значення

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, serverTimestamp, increment, arrayUnion, arrayRemove, deleteField } from 'firebase/firestore';

const ref = doc(db, 'posts/p1');
await setDoc(ref, { title: 'Hi', likes: 0, tags: ['a'], draft: true, createdAt: serverTimestamp() });

await updateDoc(ref, {
  likes: increment(2),
  tags: arrayUnion('b', 'a', 'c'),
  draft: deleteField(),
  updatedAt: serverTimestamp(),
});
await updateDoc(ref, { tags: arrayRemove('a'), likes: increment(-1) });

const data = (await getDoc(ref)).data();
console.log(data.likes, data.tags, 'draft' in data, data.createdAt.constructor.name);
```

```text
1 [ 'b', 'c' ] false Timestamp
```

| Значення | Що робить | Навіщо |
|---|---|---|
| `serverTimestamp()` | Час сервера в момент запису | Годинник клієнта неточний і підробний |
| `increment(n)` | Додає `n` на сервері; відсутнє чи нечислове поле стає `n` | Лічильник без читання і без транзакції |
| `arrayUnion(...v)` | Додає елементи, яких ще немає | Множина тегів, учасників |
| `arrayRemove(...v)` | Видаляє всі входження | |
| `deleteField()` | Видаляє поле | `updateDoc` або `setDoc` з `merge` |

Усі вони виконуються на сервері атомарно, тому два клієнти, що одночасно роблять `increment(1)`, дадуть +2, а не +1. `arrayUnion` порівнює елементи цілком: для масиву об'єктів `{ id: 1, qty: 2 }` і `{ id: 1, qty: 3 }` — різні елементи, і замість оновлення вийде дубль.

### Мітка часу до відповіді сервера

```js
import { db } from './client.mjs';
import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';

const ref = doc(db, 'events/e1');
const unsubscribe = onSnapshot(ref, snap => {
  if (!snap.exists()) return;
  console.log(
    'pending:', snap.metadata.hasPendingWrites,
    '| none:', snap.get('at'),
    '| estimate:', snap.data({ serverTimestamps: 'estimate' }).at.constructor.name,
  );
});
await setDoc(ref, { at: serverTimestamp() });
await new Promise(resolve => setTimeout(resolve, 300));
unsubscribe();
```

```text
pending: true | none: null | estimate: Timestamp
pending: false | none: Timestamp { seconds: 1797960601, nanoseconds: 989000000 } | estimate: Timestamp
```

Поки сервер не підтвердив запис, локальний знімок має `null` на місці мітки. `serverTimestamps: 'estimate'` дає локальну оцінку, `'previous'` — попереднє значення. Інтерфейс, що сортує за `createdAt`, без цього на мить побачить `null`.

## 7. Читання одного документа

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';

await setDoc(doc(db, 'products/lamp'), { name: 'Lamp', price: { usd: 25 }, stock: 3 });
const snap = await getDoc(doc(db, 'products/lamp'));
console.log(snap.exists(), snap.id, snap.ref.path);
console.log(snap.get('price.usd'), snap.get('missing'), snap.data());
console.log(snap.metadata.fromCache, snap.metadata.hasPendingWrites);
```

```text
true lamp products/lamp
25 undefined { name: 'Lamp', price: { usd: 25 }, stock: 3 }
false false
```

`getDoc` завжди повертає знімок: для неіснуючого документа `exists()` — `false`, `data()` — `undefined`. Документ читається цілком: прочитати одне поле з великого документа неможливо (клієнтський SDK не має проєкцій), тому великі рідко потрібні частини виносять в окремі документи.

### Конвертери

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';

class Book {
  constructor(title, year) { this.title = title; this.year = year; }
  get age() { return 2026 - this.year; }
}

const bookConverter = {
  toFirestore: book => ({ title: book.title, year: book.year }),
  fromFirestore: (snapshot, options) => {
    const data = snapshot.data(options);
    return new Book(data.title, data.year);
  },
};

const ref = doc(db, 'books/dune').withConverter(bookConverter);
await setDoc(ref, new Book('Dune', 1965));
const book = (await getDoc(ref)).data();
console.log(book instanceof Book, book.title, book.age);

try { await setDoc(doc(db, 'books/x'), new Book('Raw', 2000)); } catch (e) { console.log(e.code); }
```

```text
true Dune 61
invalid-argument
```

Конвертер — місце для перетворення типів: `Timestamp` → `Date`, класи доменної моделі, значення за замовчуванням для старих документів без нових полів. У TypeScript `withConverter<Book>` дає типізовані `data()` і `setDoc`.

## 8. Видалення і підколекції

```js
import { db } from './client.mjs';
import { doc, setDoc, deleteDoc, getDoc, getDocs, collection } from 'firebase/firestore';

await setDoc(doc(db, 'users/bob'), { name: 'Bob' });
await setDoc(doc(db, 'users/bob/orders/o1'), { total: 10 });
await setDoc(doc(db, 'users/bob/orders/o2'), { total: 20 });

await deleteDoc(doc(db, 'users/bob'));
console.log('parent:', (await getDoc(doc(db, 'users/bob'))).exists());
console.log('orders:', (await getDocs(collection(db, 'users/bob/orders'))).size);
```

```text
parent: false
orders: 2
```

Підколекції пережили видалення батька. У консолі такий батько виглядає як курсивний ID без полів. Повне видалення дерева:

- Admin SDK: `adminDb.recursiveDelete(ref)`;
- CLI: `firebase firestore:delete users/bob --recursive`;
- розширення «Delete User Data» — видалення даних при видаленні користувача.

Клієнтський SDK рекурсивного видалення не має: доведеться перелічити й видалити документи по одному.

## 9. Admin SDK: та сама модель, інший стиль

```js
import { adminDb } from './admin.mjs';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

const ref = adminDb.collection('accounts').doc('a1');
await ref.create({ balance: 100 });
try { await ref.create({ balance: 0 }); } catch (e) { console.log('create again:', e.code); }

const snap = await ref.get();
await ref.update({ balance: FieldValue.increment(-30) }, { lastUpdateTime: snap.updateTime });
try {
  await ref.update({ balance: 0 }, { lastUpdateTime: snap.updateTime });
} catch (e) {
  console.log('stale update:', e.code);
}
const result = await ref.set({ closedAt: FieldValue.serverTimestamp() }, { merge: true });
console.log((await ref.get()).data().balance, result.writeTime instanceof Timestamp);
```

```text
create again: 6
stale update: 9
70 true
```

| Клієнтський SDK | Admin SDK |
|---|---|
| `doc(db, 'a/b')` | `db.doc('a/b')`, `db.collection('a').doc('b')` |
| `setDoc`, `updateDoc`, `deleteDoc`, `addDoc` | `ref.set`, `ref.update`, `ref.delete`, `col.add` |
| — | `ref.create(data)` — лише якщо документа немає |
| — | Передумови `{ lastUpdateTime }`, `{ exists }` |
| `snap.exists()` | `snap.exists` — властивість |
| `serverTimestamp()` | `FieldValue.serverTimestamp()` |
| Коди помилок рядками: `not-found` | Числові коди gRPC: `5`, `6` (`ALREADY_EXISTS`), `9` (`FAILED_PRECONDITION`) |
| Правила перевіряються | Правила не діють |

`create` і передумова `lastUpdateTime` — оптимістичне блокування без транзакції: запис пройде, лише якщо документ не змінився з моменту читання.

## 10. Межі

| Що | Межа |
|---|---|
| Розмір документа | 1 МіБ (1 048 576 байтів) разом з іменами полів і шляхом |
| Вкладеність map | 20 рівнів |
| Глибина підколекцій | 100 рівнів |
| Ідентифікатор | 1500 байтів |
| Індексні записи на документ | 40 000 |
| Записи в один документ | Близько одного на секунду тривалого навантаження |
| Операцій в одному атомарному записі | 500 (пакет або транзакція) |

```js
import { db } from './client.mjs';
import { doc, setDoc } from 'firebase/firestore';

try {
  await setDoc(doc(db, 'big/one'), { text: 'x'.repeat(1_048_577) });
} catch (e) {
  console.log(e.code);
}
```

```text
invalid-argument
```

Межа «запис на секунду» — не жорстка помилка, а рівень, вище якого зростають затримки й конфлікти. Лічильник переглядів популярної сторінки в одному документі впирається саме в неї — рішення в [[06 Firestore — транзакції і пакетні записи|Firestore — транзакції і пакетні записи]].

## 11. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| `setDoc` змінює лише передані поля | Замінює документ; для злиття — `merge: true` |
| `updateDoc({ address: { city } })` змінить лише місто | Замінить увесь `address`; потрібен шлях `'address.city'` |
| `updateDoc` створить документ, якщо його немає | `not-found` |
| Видалення документа видаляє підколекції | Підколекції лишаються |
| Колекцію треба створити перед записом | Колекції створюються першим документом і зникають з останнім |
| `undefined` у полі просто пропуститься | Помилка, якщо не ввімкнути `ignoreUndefinedProperties` |
| `getDoc` неіснуючого документа кидає помилку | Повертає знімок з `exists() === false` |
| Можна прочитати одне поле документа | Документ читається цілком |
| `arrayUnion` оновить об'єкт у масиві за `id` | Порівнює елементи цілком; інший об'єкт — новий елемент |
| `serverTimestamp()` одразу дасть час | До підтвердження сервера локально `null` |
| `reference` автоматично підтягує документ | Лише зберігає шлях; читати треба окремо |
| Крапка в `setDoc` — шлях до вкладеного поля | У `setDoc` — частина імені поля |

## 12. Шпаргалка

| Що | Як |
|---|---|
| Посилання | `doc(db, 'col', 'id')`, `collection(db, 'col')`, `doc(collection(db, 'col'))` |
| Створити або замінити | `setDoc(ref, data)` |
| Злити | `setDoc(ref, data, { merge: true })` |
| Змінити існуючий | `updateDoc(ref, { 'a.b': 1 })` |
| Додати з авто-ID | `addDoc(col, data)` |
| Видалити | `deleteDoc(ref)`; дерево — `adminDb.recursiveDelete(ref)` |
| Прочитати | `const s = await getDoc(ref); s.exists(); s.data(); s.get('a.b')` |
| Лічильник | `increment(1)` |
| Множина | `arrayUnion(x)`, `arrayRemove(x)` |
| Видалити поле | `deleteField()` |
| Час сервера | `serverTimestamp()`; локально — `data({ serverTimestamps: 'estimate' })` |
| Типи | `Timestamp`, `GeoPoint`, `Bytes`, `DocumentReference` |
| Конвертер | `ref.withConverter({ toFirestore, fromFirestore })` |
| Admin: лише створити | `ref.create(data)` |
| Admin: оптимістичне блокування | `ref.update(data, { lastUpdateTime })` |

## Задачі для закріплення

Фрагменти — файли в `lab/`, правила відкриті, дані перед кожним запуском очищено. Відповідь — що виведе `node file.mjs`.

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc } from 'firebase/firestore';
const ref = doc(db, 'shops', 's1', 'items', 'i1');
console.log(ref.id, ref.parent.id, ref.parent.parent.id, ref.path);
```

**2.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'notes/n1');
await setDoc(ref, { title: 'A', body: 'text' });
await setDoc(ref, { title: 'B' });
console.log((await getDoc(ref)).data());
```

**3.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'notes/n1');
await setDoc(ref, { title: 'A', body: 'text' });
await setDoc(ref, { title: 'B' }, { merge: true });
console.log((await getDoc(ref)).data());
```

**4.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, updateDoc } from 'firebase/firestore';
try {
  await updateDoc(doc(db, 'notes/ghost'), { title: 'B' });
} catch (e) {
  console.log(e.code);
}
```

**5.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { collection, addDoc, getDocs } from 'firebase/firestore';
const a = await addDoc(collection(db, 'logs'), { level: 'info' });
const b = await addDoc(collection(db, 'logs'), { level: 'info' });
console.log(a.id === b.id, a.id.length, (await getDocs(collection(db, 'logs'))).size);
```

**6.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, getDoc } from 'firebase/firestore';
const snap = await getDoc(doc(db, 'notes/none'));
console.log(snap.exists(), snap.data(), snap.id);
```

**7.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, collection } from 'firebase/firestore';
try { doc(db, 'notes'); } catch (e) { console.log('doc:', e.code); }
try { collection(db, 'notes/n1'); } catch (e) { console.log('collection:', e.code); }
console.log(collection(db, 'notes/n1/comments').id);
```

**8.** Чому `doc(db, 'notes', 'x')` не робить запиту до сервера?

**9.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'm/a'), { when: new Date('2026-05-01T10:00:00Z') });
const when = (await getDoc(doc(db, 'm/a'))).data().when;
console.log(when instanceof Date, when.constructor.name, when.toDate().getUTCHours());
```

**10.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc } from 'firebase/firestore';
try {
  await setDoc(doc(db, 'm/b'), { title: 'x', subtitle: undefined });
} catch (e) {
  console.log(e.code);
}
```

### Рівень 2. Злиття, оновлення, шляхи

**11.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'u/a');
await setDoc(ref, { prefs: { theme: 'dark', lang: 'uk' } });
await updateDoc(ref, { prefs: { theme: 'light' } });
console.log((await getDoc(ref)).data());
```

**12.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'u/a');
await setDoc(ref, { prefs: { theme: 'dark', lang: 'uk' } });
await updateDoc(ref, { 'prefs.theme': 'light' });
console.log((await getDoc(ref)).data());
```

**13.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'u/a');
await setDoc(ref, { prefs: { theme: 'dark', lang: 'uk' } });
await setDoc(ref, { 'prefs.theme': 'light' }, { merge: true });
console.log((await getDoc(ref)).data());
```

**14.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'u/a');
await setDoc(ref, { a: 1, b: { c: 2, d: 3 } });
await setDoc(ref, { a: 9, b: { c: 9, e: 9 } }, { mergeFields: ['b.c'] });
console.log((await getDoc(ref)).data());
```

**15.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'u/new');
await setDoc(ref, { visits: 1 }, { merge: true });
console.log((await getDoc(ref)).data());
```

**16.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, deleteField } from 'firebase/firestore';
const ref = doc(db, 'u/a');
await setDoc(ref, { name: 'Ann', temp: 'x', prefs: { beta: true, theme: 'dark' } });
await updateDoc(ref, { temp: deleteField(), 'prefs.beta': deleteField() });
console.log((await getDoc(ref)).data());
```

**17.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, FieldPath } from 'firebase/firestore';
const ref = doc(db, 'u/dots');
await setDoc(ref, { 'v.1': 'old' });
await updateDoc(ref, 'v.1', 'path');
await updateDoc(ref, new FieldPath('v.1'), 'field');
console.log((await getDoc(ref)).data());
```

**18.** Чим `setDoc(..., { merge: true })` небезпечніший за `updateDoc` для зміни профілю за `uid` з URL?

**19.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const ref = doc(db, 'u/a');
await setDoc(ref, { tags: ['a', 'b'] });
await setDoc(ref, { tags: ['c'] }, { merge: true });
console.log((await getDoc(ref)).data());
```

**20.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'u', 'a/b/c'), { x: 1 });
const snap = await getDoc(doc(db, 'u/a/b/c'));
console.log(snap.exists(), snap.ref.parent.path);
```

### Рівень 3. Спеціальні значення і типи

**21.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, increment } from 'firebase/firestore';
const ref = doc(db, 'c/a');
await setDoc(ref, { n: 10 });
await Promise.all([updateDoc(ref, { n: increment(1) }), updateDoc(ref, { n: increment(1) }), updateDoc(ref, { n: increment(-5) })]);
console.log((await getDoc(ref)).data().n);
```

**22.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, increment } from 'firebase/firestore';
const ref = doc(db, 'c/b');
await setDoc(ref, { views: increment(5) }, { merge: true });
await setDoc(ref, { views: increment(5) }, { merge: true });
console.log((await getDoc(ref)).data());
```

**23.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
const ref = doc(db, 'c/t');
await setDoc(ref, { tags: ['x', 'y', 'x'] });
await updateDoc(ref, { tags: arrayUnion('y', 'z') });
await updateDoc(ref, { tags: arrayRemove('x') });
console.log((await getDoc(ref)).data().tags);
```

**24.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, arrayUnion } from 'firebase/firestore';
const ref = doc(db, 'c/cart');
await setDoc(ref, { items: [{ id: 1, qty: 1 }] });
await updateDoc(ref, { items: arrayUnion({ id: 1, qty: 1 }) });
await updateDoc(ref, { items: arrayUnion({ id: 1, qty: 2 }) });
console.log((await getDoc(ref)).data().items);
```

**25.** Як правильно змінити кількість товару з `id: 1` у масиві `items` задачі 24? Запропонуйте дві структури даних, у яких це просто.

**26.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'c/n'), { a: 1, b: 1.0, c: 1.5, d: 2 ** 53 + 1 });
const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/c/n', { headers: { Authorization: 'Bearer owner' } }).then(r => r.json());
console.log(Object.keys(r.fields.a)[0], Object.keys(r.fields.b)[0], Object.keys(r.fields.c)[0], Object.keys(r.fields.d)[0]);
```

**27.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc } from 'firebase/firestore';
try {
  await setDoc(doc(db, 'c/grid'), { cells: [[1, 2], [3, 4]] });
} catch (e) {
  console.log(e.code);
}
```

**28.** Як зберегти таблицю 2×2 з задачі 27?

**29.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'authors/a1'), { name: 'Le Guin' });
await setDoc(doc(db, 'books/b1'), { title: 'Earthsea', author: doc(db, 'authors/a1') });
const author = (await getDoc(doc(db, 'books/b1'))).data().author;
console.log(author.constructor.name, author.path, (await getDoc(author)).data().name);
```

**30.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
const before = Date.now();
await setDoc(doc(db, 'c/time'), { at: serverTimestamp() });
const at = (await getDoc(doc(db, 'c/time'))).data().at;
console.log(at.constructor.name, at.toMillis() >= before - 1000);
```

### Рівень 4. Підколекції, конвертери, Admin SDK

**31.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, getDocs, collection } from 'firebase/firestore';
await setDoc(doc(db, 'rooms/r1/messages/m1'), { text: 'hi' });
console.log((await getDoc(doc(db, 'rooms/r1'))).exists(), (await getDocs(collection(db, 'rooms'))).size, (await getDocs(collection(db, 'rooms/r1/messages'))).size);
```

**32.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await adminDb.doc('rooms/r1').set({ name: 'General' });
await adminDb.doc('rooms/r1/messages/m1').set({ text: 'hi' });
await adminDb.doc('rooms/r1/messages/m1/reactions/x').set({ emoji: '+1' });
await adminDb.recursiveDelete(adminDb.doc('rooms/r1'));
const left = await adminDb.collectionGroup('reactions').get();
console.log((await adminDb.doc('rooms/r1').get()).exists, left.size);
```

**33.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
const ref = adminDb.doc('users/u1');
await ref.create({ name: 'Ann' });
try {
  await ref.create({ name: 'Eve' });
} catch (e) {
  console.log(e.code, (await ref.get()).data().name);
}
```

**34.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
const ref = adminDb.doc('stock/lamp');
await ref.set({ qty: 5 });
const read = await ref.get();
await ref.update({ qty: 4 });
try {
  await ref.update({ qty: read.get('qty') - 1 }, { lastUpdateTime: read.updateTime });
} catch (e) {
  console.log(e.code);
}
console.log((await ref.get()).get('qty'));
```

**35.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
try {
  await adminDb.doc('x/y').update({ a: 1 });
} catch (e) {
  console.log(e.code);
}
const snap = await adminDb.doc('x/y').get();
console.log(typeof snap.exists, snap.exists);
```

**36.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const converter = {
  toFirestore: ({ title, done }) => ({ title, done: done ?? false }),
  fromFirestore: (s, o) => ({ id: s.id, ...s.data(o), done: s.data(o).done ?? false }),
};
await setDoc(doc(db, 'todos/legacy'), { title: 'Old' });
await setDoc(doc(db, 'todos/new').withConverter(converter), { title: 'New' });
console.log((await getDoc(doc(db, 'todos/legacy').withConverter(converter))).data());
console.log((await getDoc(doc(db, 'todos/new'))).data());
```

**37.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { FieldValue } from 'firebase-admin/firestore';
const ref = adminDb.doc('counters/c');
await ref.set({ n: 0 });
await Promise.all(Array.from({ length: 10 }, () => ref.update({ n: FieldValue.increment(1) })));
console.log((await ref.get()).get('n'));
```

**38.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc } from 'firebase/firestore';
for (const id of ['ok-id', '.', '__name__', 'with space']) {
  try {
    await setDoc(doc(db, 'ids', id), { v: 1 });
    console.log(JSON.stringify(id), 'ok');
  } catch (e) {
    console.log(JSON.stringify(id), e.code);
  }
}
```

**39.** Чому для лайків зручно використати ID документа `${userId}_${postId}`?

**40.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'big/ok'), { text: 'x'.repeat(1_000_000) });
console.log((await getDoc(doc(db, 'big/ok'))).data().text.length);
try {
  await setDoc(doc(db, 'big/fail'), { text: 'x'.repeat(600_000), more: 'y'.repeat(600_000) });
} catch (e) {
  console.log(e.code);
}
```

### Рівень 5. Практика

**41.** Напишіть функцію `upsertProfile(uid, patch)`, що створює документ `users/{uid}` з `createdAt`, якщо його немає, і лише оновлює передані поля та `updatedAt`, якщо є. `createdAt` не має змінюватися при оновленні.

**42.** Напишіть функцію `toggleTag(ref, tag, on)`, яка додає або прибирає тег, не читаючи документ.

**43.** Напишіть функцію `deleteCollection(colRef)` на клієнтському SDK, що видаляє всі документи колекції (без підколекцій), і перевірте її на 5 документах.

**44.** Напишіть конвертер для `Order` з полем `createdAt: Date` у JavaScript і `Timestamp` у базі.

**45.** Документ статті має поле `body` на 800 КБ, а в списку статей показують лише заголовок і дату. Що не так і як переробити?

**46.** Напишіть скрипт, що показує: документ `users/ann/orders/o1` можна прочитати й записати, хоча документа `users/ann` немає.

**47.** Напишіть функцію `renameField(ref, from, to)`, яка переносить значення поля під нову назву і видаляє стару, одним записом.

**48.** Чому для події «користувач переглянув сторінку» краще `addDoc` у колекцію подій або `increment`, ніж читання-зміна-запис лічильника?

**49.** Напишіть скрипт, що за допомогою `doc(collection(...))` отримує ID нового документа, використовує його в іншому документі як посилання, і лише потім обидва зберігає.

**50.** Опишіть модель даних для блогу: автори, статті, коментарі, теги. Для кожної сутності вкажіть: коренева колекція чи підколекція, ID власний чи автоматичний, які поля денормалізовано.

### Відповіді

**1.**

```text
i1 items s1 shops/s1/items/i1
```

**2.**

```text
{ title: 'B' }
```

**3.**

```text
{ title: 'B', body: 'text' }
```

**4.**

```text
not-found
```

**5.**

```text
false 20 2
```

**6.**

```text
false undefined none
```

**7.**

```text
doc: invalid-argument
collection: invalid-argument
comments
```

**8.** `doc` лише будує об'єкт-посилання з шляхом — як рядок адреси. Сервер потрібен тільки для операцій: `getDoc`, `setDoc`, `onSnapshot`.

**9.**

```text
false Timestamp 10
```

**10.**

```text
invalid-argument
```

**11.**

```text
{ prefs: { theme: 'light' } }
```

**12.**

```text
{ prefs: { theme: 'light', lang: 'uk' } }
```

**13.**

```text
{ prefs: { theme: 'dark', lang: 'uk' }, 'prefs.theme': 'light' }
```

У `setDoc` крапка — частина імені поля, тож з'явилося нове поле `'prefs.theme'`.

**14.**

```text
{ a: 1, b: { c: 9, d: 3 } }
```

**15.**

```text
{ visits: 1 }
```

**16.**

```text
{ name: 'Ann', prefs: { theme: 'dark' } }
```

**17.**

```text
{ 'v.1': 'field', v: { '1': 'path' } }
```

**18.** Якщо `uid` у URL помилковий або документ видалено, `setDoc` з `merge` тихо створить новий напівпорожній документ. `updateDoc` впаде з `not-found` і помилку буде видно.

**19.**

```text
{ tags: [ 'c' ] }
```

`merge` зливає об'єкти, але масиви замінює цілком.

**20.**

```text
true u/a/b
```

**21.**

```text
7
```

**22.**

```text
{ views: 10 }
```

**23.**

```text
[ 'y', 'z' ]
```

`arrayUnion` не прибирає вже наявних дублікатів, а `arrayRemove` прибирає всі входження.

**24.**

```text
[ { id: 1, qty: 1 }, { id: 1, qty: 2 } ]
```

**25.** Масив об'єктів так не змінити: треба прочитати масив, змінити елемент і записати весь масив (у транзакції). Простіші структури: map за ідентифікатором `items: { '1': { qty: 2 } }` і `updateDoc(ref, { 'items.1.qty': 2 })` або `increment`; або підколекція `cart/{uid}/items/{productId}` з окремим документом на товар.

**26.**

```text
integerValue integerValue doubleValue doubleValue
```

`1.0` у JavaScript — те саме число, що й `1`, тому записане як ціле. `2 ** 53 + 1` не представимо в `number` і округлилося до `2 ** 53`, а це вже не безпечне ціле (`Number.isSafeInteger` — `false`), тому SDK записав його як double.

**27.**

```text
invalid-argument
```

**28.** Масив map-ів: `rows: [{ cells: [1, 2] }, { cells: [3, 4] }]`, або map з ключами-рядками `{ '0': [1, 2], '1': [3, 4] }`, або плоский масив з шириною `{ width: 2, cells: [1, 2, 3, 4] }`.

**29.**

```text
DocumentReference authors/a1 Le Guin
```

**30.**

```text
Timestamp true
```

**31.**

```text
false 0 1
```

Документ `rooms/r1` не існує, тому коренева колекція `rooms` порожня, хоча підколекція має повідомлення.

**32.**

```text
false 0
```

**33.**

```text
6 Ann
```

**34.**

```text
9
4
```

Між читанням і оновленням документ змінився, тож передумова не виконалась і застаріле значення не перезаписало нове.

**35.**

```text
5
boolean false
```

**36.**

```text
{ id: 'legacy', title: 'Old', done: false }
{ title: 'New', done: false }
```

**37.**

```text
10
```

**38.**

```text
"ok-id" ok
"." invalid-argument
"__name__" invalid-argument
"with space" ok
```

**39.** Такий ID детермінований: той самий користувач і пост дають той самий документ. Подвійний лайк перезапише той самий документ замість створення дубля, перевірка «чи лайкнув» — один `getDoc` без запиту, а правила можуть перевірити, що ID починається з `request.auth.uid`.

**40.**

```text
1000000
invalid-argument
```

Межа рахує весь документ, а не окреме поле.

**41.**

```js
import { db } from './client.mjs';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';

async function upsertProfile(uid, patch) {
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, { ...patch, updatedAt: serverTimestamp() });
  } catch (e) {
    if (e.code !== 'not-found') throw e;
    await setDoc(ref, { ...patch, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
}

await upsertProfile('ann', { name: 'Ann' });
const created = (await getDoc(doc(db, 'users/ann'))).data().createdAt;
await new Promise(resolve => setTimeout(resolve, 20));
await upsertProfile('ann', { city: 'Lviv' });
const data = (await getDoc(doc(db, 'users/ann'))).data();
console.log(data.name, data.city, data.createdAt.isEqual(created), data.updatedAt > data.createdAt);
```

```text
Ann Lviv true true
```

Між `updateDoc` і `setDoc` інший клієнт може створити документ; для суворої гарантії — транзакція з [[06 Firestore — транзакції і пакетні записи|наступної нотатки]].

**42.**

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, arrayUnion, arrayRemove } from 'firebase/firestore';

const toggleTag = (ref, tag, on) => updateDoc(ref, { tags: on ? arrayUnion(tag) : arrayRemove(tag) });

const ref = doc(db, 'posts/p');
await setDoc(ref, { tags: ['js'] });
await toggleTag(ref, 'firebase', true);
await toggleTag(ref, 'firebase', true);
await toggleTag(ref, 'js', false);
console.log((await getDoc(ref)).data().tags);
```

```text
[ 'firebase' ]
```

**43.**

```js
import { db } from './client.mjs';
import { collection, addDoc, getDocs, deleteDoc } from 'firebase/firestore';

async function deleteCollection(colRef) {
  const snap = await getDocs(colRef);
  await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
  return snap.size;
}

const col = collection(db, 'tmp');
for (let i = 0; i < 5; i++) await addDoc(col, { i });
console.log(await deleteCollection(col), (await getDocs(col)).size);
```

```text
5 0
```

Для великих колекцій видаляють порціями з `limit` і пакетними записами ([[06 Firestore — транзакції і пакетні записи|06]]).

**44.**

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc, Timestamp } from 'firebase/firestore';

const orderConverter = {
  toFirestore: order => ({ ...order, createdAt: Timestamp.fromDate(order.createdAt) }),
  fromFirestore: (snapshot, options) => {
    const data = snapshot.data(options);
    return { id: snapshot.id, ...data, createdAt: data.createdAt.toDate() };
  },
};

const ref = doc(db, 'orders/o1').withConverter(orderConverter);
await setDoc(ref, { total: 42, createdAt: new Date('2026-03-01T12:00:00Z') });
const order = (await getDoc(ref)).data();
console.log(order.id, order.total, order.createdAt instanceof Date, order.createdAt.toISOString());
```

```text
o1 42 true 2026-03-01T12:00:00.000Z
```

**45.** Список читає документи цілком, тож кожен рядок списку коштує завантаження 800 КБ тексту, і документ близький до межі в 1 МіБ. Переробити: `articles/{id}` з короткими полями (заголовок, дата, автор, анотація), а тіло — в `articles/{id}/content/body` або в Cloud Storage. Сторінка статті читає два документи, список — лише легкі.

**46.**

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';

await setDoc(doc(db, 'users/ann/orders/o1'), { total: 15 });
console.log((await getDoc(doc(db, 'users/ann'))).exists(), (await getDoc(doc(db, 'users/ann/orders/o1'))).data());
```

```text
false { total: 15 }
```

**47.**

```js
import { db } from './client.mjs';
import { doc, setDoc, updateDoc, getDoc, deleteField } from 'firebase/firestore';

async function renameField(ref, from, to) {
  const value = (await getDoc(ref)).get(from);
  if (value === undefined) return;
  await updateDoc(ref, { [to]: value, [from]: deleteField() });
}

const ref = doc(db, 'users/u');
await setDoc(ref, { fullname: 'Ann Lee', age: 30 });
await renameField(ref, 'fullname', 'displayName');
console.log((await getDoc(ref)).data());
```

```text
{ age: 30, displayName: 'Ann Lee' }
```

Читання й запис тут розділені; якщо поле можуть змінювати одночасно — транзакція.

**48.** Читання-зміна-запис з різних клієнтів губить оновлення: двоє прочитали 10, обидва записали 11. Крім того, це читання плюс запис замість одного запису. `increment` атомарний на сервері, а окремий документ на подію взагалі не має конфліктів і дає історію для аналітики.

**49.**

```js
import { db } from './client.mjs';
import { doc, collection, setDoc, getDoc } from 'firebase/firestore';

const invoiceRef = doc(collection(db, 'invoices'));
const orderRef = doc(collection(db, 'orders'));
await setDoc(orderRef, { total: 99, invoice: invoiceRef });
await setDoc(invoiceRef, { order: orderRef, amount: 99 });

const order = (await getDoc(orderRef)).data();
console.log(order.invoice.id === invoiceRef.id, (await getDoc(order.invoice)).data().amount);
```

```text
true 99
```

Обидва записи краще зробити одним пакетом, щоб не лишилося замовлення з посиланням на неіснуючий рахунок.

**50.** `users/{uid}` — коренева, ID = `uid`, поля профілю. `posts/{autoId}` — коренева (статті шукають за тегами, датою й автором), денормалізовано `authorId`, `authorName`, `authorPhoto`, `commentCount`, `tags: [...]`. `posts/{postId}/comments/{autoId}` — підколекція (коментарі читають у контексті статті), денормалізовано `authorName`; для стрічки «останні коментарі користувача» — `collectionGroup('comments')` з полем `authorId`. `tags/{slug}` — коренева, ID = slug, поле `postCount`. Лайки — `likes/{uid}_{postId}`.
