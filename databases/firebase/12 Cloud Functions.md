# Cloud Functions

Cloud Functions for Firebase — серверний код, який запускається у відповідь на подію: HTTP-запит, виклик із застосунку, зміну документа, завантаження файлу, створення користувача, розклад. Свого сервера немає: Google запускає екземпляри функції, коли приходять події, і масштабує їх. Нотатка пояснює структуру проєкту функцій, HTTP- і callable-функції, тригери Firestore, Realtime Database, Storage і Auth, блокувальні функції, параметри й секрети, налаштування екземплярів, повторні доставки й ідемпотентність, нескінченні цикли тригерів і локальну розробку з емулятором.

Пов'язані нотатки: [[02 Firebase CLI і Emulator Suite|Firebase CLI і Emulator Suite]], [[03 Authentication|Authentication]], [[06 Firestore — транзакції і пакетні записи|Firestore — транзакції і пакетні записи]], [[11 Cloud Storage|Cloud Storage]], [[13 Hosting і App Hosting|Hosting і App Hosting]], [[14 FCM, Remote Config і App Check|FCM, Remote Config і App Check]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти Cloud Functions

### Функція — обробник події

Кожна функція — відповідь на одну подію: «створено документ у `posts`», «надійшов HTTP-запит», «завантажено файл». Функція отримує опис події, робить роботу і завершується. Між викликами вона нічого не пам'ятає: стан — у базі.

### Функція — довірений код

Клієнтському коду не можна довіряти: його можна змінити, а правила безпеки не вміють рахувати, надсилати листи чи звертатися до платіжних систем. Функція виконується на сервері з Admin SDK, в обхід правил, і має доступ до секретів. Усе, що не можна доручити клієнту, — у функцію.

### Функція — контейнер, що з'являється на вимогу

Під капотом v2-функція — сервіс Cloud Run. Немає запитів — немає екземплярів (і оплати), приходять запити — запускаються нові екземпляри. Перший запуск екземпляра — «холодний старт» із завантаженням коду. Глобальні змінні живуть, поки живе екземпляр, тож їх використовують як кеш, а не як сховище.

### Ключовий приклад чотирма способами

Лічильник постів і callable-функція, що його читає.

```js
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) initializeApp();
const db = getFirestore();

export const hello = onRequest((req, res) => {
  res.json({ greeting: `Hello, ${req.query.name ?? 'world'}`, method: req.method });
});

export const postStats = onCall(async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const snap = await db.doc('stats/posts').get();
  return { count: snap.get('count') ?? 0, askedBy: request.auth.uid };
});
```

```js
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { initializeApp, getApps } from 'firebase-admin/app';

if (!getApps().length) initializeApp();
const db = getFirestore();

export const countPost = onDocumentCreated('posts/{postId}', async event => {
  await db.doc('stats/posts').set({ count: FieldValue.increment(1) }, { merge: true });
  await event.data.ref.update({ counted: true });
});
```

```js
import { app } from './client.mjs';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
export const fns = getFunctions(app);
connectFunctionsEmulator(fns, '127.0.0.1', 5001);
export const call = (name, data) => httpsCallable(fns, name)(data).then(r => r.data);
export const url = name => `http://127.0.0.1:5001/demo-lab/us-central1/${name}`;
export const settle = (ms = 3000) => new Promise(r => setTimeout(r, ms));
```

```js
import { auth, db } from './client.mjs';
import { call, url, settle } from './fns.mjs';
import { signInAnonymously } from 'firebase/auth';
import { addDoc, collection, getDoc } from 'firebase/firestore';

console.log(await fetch(url('hello') + '?name=Ann').then(r => r.json()));

await signInAnonymously(auth);
const post = await addDoc(collection(db, 'posts'), { title: 'First' });
await addDoc(collection(db, 'posts'), { title: 'Second' });
await settle();

console.log((await getDoc(post)).data());
const stats = await call('postStats', {});
console.log(stats.count, stats.askedBy === auth.currentUser.uid);
```

```text
{ greeting: 'Hello, Ann', method: 'GET' }
{ title: 'First', counted: true }
2 true
```

1. **Обробник події**: `countPost` спрацював на кожне створення документа в `posts`, `hello` — на HTTP-запит, `postStats` — на виклик із застосунку.
2. **Довірений код**: функція пише в `stats/posts` через Admin SDK — правила можуть повністю заборонити клієнтам запис туди, і лічильник неможливо підробити.
3. **Контейнер на вимогу**: між подіями екземпляра може не бути; стан (`count`) живе у Firestore, а не в змінній функції.
4. **Асинхронність тригерів**: клієнт записав пост і одразу отримав відповідь; `counted: true` з'явилося пізніше, коли відпрацював тригер. Тригер — фонова реакція, а не частина запису.

## 2. Проєкт функцій

```text
firebase.json        { "functions": { "source": "functions" } }
functions/
  package.json       { "type": "module", "main": "index.js", "engines": { "node": "24" } }
  index.js           export * from './http.js'; ...
  .env               PARAM=value
  .env.local         значення лише для емулятора
  .secret.local      секрети лише для емулятора
```

| Команда | Що робить |
|---|---|
| `firebase init functions` | Створює теку з `package.json`, `index.js`, налаштуваннями TypeScript або JavaScript |
| `firebase emulators:start --only functions,firestore` | Локальний запуск; зміни коду підхоплюються автоматично |
| `firebase deploy --only functions` | Деплой усіх функцій |
| `firebase deploy --only functions:countPost,functions:hello` | Деплой вибраних |
| `firebase functions:delete name` | Видалити функцію в хмарі |
| `firebase functions:log` | Журнали з хмари |
| `firebase functions:secrets:set NAME` | Створити секрет у Secret Manager |

- Кожен експорт `index.js` — окрема функція з власним URL або тригером, власними екземплярами й налаштуваннями. Ім'я експорту — ім'я функції.
- Імпорти: v2 — `firebase-functions/v2/https`, `/v2/firestore`, `/v2/storage`, `/v2/database`, `/v2/scheduler`, `/v2/identity`; v1 — `firebase-functions/v1` (потрібен для тригерів Auth `onCreate`/`onDelete`).
- `initializeApp()` без аргументів: у хмарі й емуляторі конфігурація береться з оточення. Емулятор сам спрямовує Admin SDK на запущені емулятори Firestore, Auth, Database і Storage.
- Код верхнього рівня виконується при кожному холодному старті: важкі імпорти й ініціалізацію тримають мінімальними.

## 3. HTTP-функції

```js
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { onValueCreated } from 'firebase-functions/v2/database';
import { onObjectFinalized } from 'firebase-functions/v2/storage';
import { beforeUserCreated } from 'firebase-functions/v2/identity';
import { defineString, defineInt } from 'firebase-functions/params';
import * as v1 from 'firebase-functions/v1';
import { logger } from 'firebase-functions';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

if (!getApps().length) initializeApp();
const db = getFirestore();

const greeting = defineString('GREETING', { default: 'Hi' });
const maxItems = defineInt('MAX_ITEMS', { default: 3 });

export const echo = onRequest({ cors: true }, (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).send('Use POST');
    return;
  }
  res.status(201).json({ got: req.body, type: req.get('content-type') });
});

export const config = onRequest((req, res) => {
  res.json({ greeting: greeting.value(), maxItems: maxItems.value(), typeofMax: typeof maxItems.value() });
});

export const divide = onCall(request => {
  const { a, b } = request.data ?? {};
  if (typeof a !== 'number' || typeof b !== 'number') {
    throw new HttpsError('invalid-argument', 'a and b must be numbers', { got: { a: typeof a, b: typeof b } });
  }
  if (b === 0) throw new Error('division by zero');
  return { result: a / b };
});

export const whoAmI = onCall(request => ({
  uid: request.auth?.uid ?? null,
  provider: request.auth?.token.firebase.sign_in_provider ?? null,
  admin: request.auth?.token.admin === true,
}));

export const lastMessage = onValueCreated({ ref: '/rooms/{roomId}/messages/{msgId}', instance: 'demo-lab' }, async event => {
  await event.data.ref.root.child(`rooms/${event.params.roomId}/last`).set(event.data.val());
});

export const fileIndex = onObjectFinalized(async event => {
  const { name, size, contentType } = event.data;
  await db.doc(`files/${name.replaceAll('/', '_')}`).set({ name, size: Number(size), contentType: contentType ?? null });
});

export const welcome = v1.auth.user().onCreate(async user => {
  await db.doc(`profiles/${user.uid}`).set({ email: user.email ?? null, createdAt: FieldValue.serverTimestamp() });
});

export const onlyCompany = beforeUserCreated(event => {
  const email = event.data?.email ?? '';
  if (email && !email.endsWith('@example.com')) {
    throw new HttpsError('permission-denied', 'Only example.com accounts');
  }
  logger.info('user allowed', { email });
  return { customClaims: { team: 'core' } };
});
```

```js
import { url } from './fns.mjs';

const post = await fetch(url('echo'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 1 }) });
console.log(post.status, await post.json());

const get = await fetch(url('echo'));
console.log(get.status, await get.text());

const form = await fetch(url('echo'), { method: 'POST', body: new URLSearchParams({ x: '1' }) });
console.log(form.status, JSON.stringify(await form.json()));

const preflight = await fetch(url('echo'), { method: 'OPTIONS', headers: { Origin: 'https://app.example.com', 'Access-Control-Request-Method': 'POST' } });
console.log(preflight.status, preflight.headers.get('access-control-allow-origin'));
```

```text
201 { got: { a: 1 }, type: 'application/json' }
405 Use POST
201 {"got":{"x":"1"},"type":"application/x-www-form-urlencoded;charset=UTF-8"}
204 https://app.example.com
```

- `onRequest((req, res) => ...)` — об'єкти Express: `req.method`, `req.query`, `req.body` (JSON і форми вже розібрано), `req.get(header)`, `res.status().json()`, `res.send()`. Можна передати цілий застосунок Express: `onRequest(app)`.
- Функція має завершити відповідь (`send`, `json`, `end`). Робота після відповіді не гарантується: екземпляр можуть заморозити.
- `cors: true` відповідає на preflight `OPTIONS` і додає заголовки CORS; замість `true` — список дозволених джерел.
- Аутентифікація не вбудована: HTTP-функцію може викликати будь-хто, хто знає URL. Токен користувача перевіряють вручну (`adminAuth.verifyIdToken` із заголовка `Authorization: Bearer`) — або використовують callable-функцію.
- URL в емуляторі: `http://127.0.0.1:5001/<project>/<region>/<name>`; у хмарі для v2 — адреса Cloud Run і `https://<region>-<project>.cloudfunctions.net/<name>`.

## 4. Callable-функції

```js
import { auth } from './client.mjs';
import { call } from './fns.mjs';
import { signInAnonymously } from 'firebase/auth';

console.log(await call('whoAmI', {}));
console.log(await call('divide', { a: 7, b: 2 }));

for (const data of [{ a: '7', b: 2 }, { a: 1, b: 0 }]) {
  try {
    await call('divide', data);
  } catch (e) {
    console.log(e.code, '|', e.message, '|', JSON.stringify(e.details));
  }
}

await signInAnonymously(auth);
console.log(await call('whoAmI', {}));
```

```text
{ uid: null, provider: null, admin: false }
{ result: 3.5 }
functions/invalid-argument | a and b must be numbers [400] | {"got":{"a":"string","b":"number"}}
functions/internal | INTERNAL [500] | undefined
{
  uid: 'e0YztqAabqoOpWShOVzQ9BkqCg6z',
  provider: 'anonymous',
  admin: false
}
```

```js
import { url } from './fns.mjs';

const ok = await fetch(url('divide'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { a: 1, b: 4 } }) });
console.log(ok.status, await ok.text());
const bad = await fetch(url('divide'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: {} }) });
console.log(bad.status, await bad.text());
```

```text
200 {"result":{"result":0.25}}
400 {"error":{"details":{"got":{"a":"undefined","b":"undefined"}},"message":"a and b must be numbers","status":"INVALID_ARGUMENT"}}
```

| Що | Як |
|---|---|
| Сервер | `onCall(request => result)`: `request.data`, `request.auth` (`uid`, `token`), `request.app` (App Check), `request.rawRequest` |
| Клієнт | `httpsCallable(functions, 'name')(data)` → `{ data }` |
| Протокол | `POST` з тілом `{ "data": ... }`; відповідь `{ "result": ... }` або `{ "error": { message, status, details } }` |
| Помилки для клієнта | `throw new HttpsError(code, message, details)` |
| Інші винятки | Клієнт бачить лише `internal` / `INTERNAL`, без подробиць |

Коди `HttpsError`: `invalid-argument`, `unauthenticated`, `permission-denied`, `not-found`, `already-exists`, `failed-precondition`, `resource-exhausted`, `unavailable`, `internal` та інші — вони відповідають HTTP-статусам (400, 401, 403, 404, 409, 400, 429, 503, 500). Справжній текст звичайної помилки потрапляє лише в журнал функції, тож внутрішні деталі не витікають до клієнта.

Callable проти HTTP: callable сама перевіряє ID-токен Firebase Auth і App Check, розбирає й серіалізує дані, а клієнтський SDK додає токени автоматично. HTTP потрібна для вебхуків, публічних API і всього, що викликає не застосунок Firebase.

## 5. Тригери Firestore

```js
import { onDocumentCreated, onDocumentUpdated, onDocumentDeleted, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

if (!getApps().length) initializeApp();
const db = getFirestore();

export const auditOrder = onDocumentWritten('orders/{orderId}', async event => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after.exists ? event.data.after.data() : null;
  const kind = !before ? 'create' : !after ? 'delete' : 'update';
  await db.collection('audit').add({ orderId: event.params.orderId, kind, eventId: event.id, at: FieldValue.serverTimestamp() });
});

export const statusChanged = onDocumentUpdated('orders/{orderId}', async event => {
  const before = event.data.before.data();
  const after = event.data.after.data();
  if (before.status === after.status) return;
  await db.collection('notifications').add({ orderId: event.params.orderId, from: before.status, to: after.status });
});

export const cleanupOrder = onDocumentDeleted('orders/{orderId}', async event => {
  const items = await db.collection(`orders/${event.params.orderId}/items`).get();
  const batch = db.batch();
  items.forEach(d => batch.delete(d.ref));
  await batch.commit();
});

export const normalizeName = onDocumentWritten('people/{id}', async event => {
  if (!event.data.after.exists) return;
  const name = event.data.after.get('name');
  const normalized = name.trim().toLowerCase();
  if (event.data.after.get('nameLower') === normalized) return;
  await event.data.after.ref.update({ nameLower: normalized });
});

export const onceOnly = onDocumentCreated('payments/{id}', async event => {
  const marker = db.doc(`processedEvents/${event.id}`);
  await db.runTransaction(async tx => {
    if ((await tx.get(marker)).exists) return;
    tx.set(marker, { at: FieldValue.serverTimestamp() });
    tx.set(db.doc('stats/payments'), { total: FieldValue.increment(event.data.get('amount')) }, { merge: true });
  });
});
```

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';

const order = adminDb.doc('orders/o1');
await order.set({ status: 'new' });
await order.collection('items').doc('i1').set({ sku: 'A' });
await settle(1500);
await order.update({ status: 'paid' });
await settle(1500);
await order.update({ note: 'gift' });
await settle(1500);
await order.delete();
await settle();

const audit = await adminDb.collection('audit').get();
console.log(audit.docs.map(d => d.get('kind')).sort().join(','));
const notes = await adminDb.collection('notifications').get();
console.log(notes.docs.map(d => `${d.get('from')}->${d.get('to')}`).join(','));
console.log((await order.collection('items').get()).size);

await adminDb.doc('people/p1').set({ name: '  Ann Smith ' });
await settle();
console.log((await adminDb.doc('people/p1').get()).data());
```

```text
create,delete,update,update
new->paid
0
{ name: '  Ann Smith ', nameLower: 'ann smith' }
```

| Тригер | Коли | `event.data` |
|---|---|---|
| `onDocumentCreated(path)` | Документ створено | Знімок нового документа |
| `onDocumentUpdated(path)` | Документ змінено | `{ before, after }` |
| `onDocumentDeleted(path)` | Документ видалено | Знімок видаленого документа |
| `onDocumentWritten(path)` | Будь-що з трьох | `{ before, after }`; `exists` показує, що сталося |

- Шлях — шаблон документа з параметрами: `'orders/{orderId}'`, `'rooms/{roomId}/messages/{msgId}'`. Значення — у `event.params`. Шаблон колекції (`'orders'`) — помилка: тригер завжди на документ.
- `event.id` — унікальний ID події; при повторній доставці той самий.
- Тригери **асинхронні**: клієнт не чекає на них, а порядок обробки двох швидких змін не гарантовано.
- Видалення документа не видаляє підколекцій — це роблять тригером `onDocumentDeleted` (як `cleanupOrder`) або серверним рекурсивним видаленням.

### Нескінченні цикли

`normalizeName` пише в той самий документ, на який підписана. Без перевірки `nameLower === normalized` кожен запис запускав би новий тригер — нескінченний цикл, що спалює квоту й гроші. Правило: тригер, що пише туди, де слухає, має умову виходу — порівнює `before` і `after` або перевіряє, що потрібне значення вже стоїть.

### Повторні доставки й ідемпотентність

Доставка подій — «щонайменше один раз»: рідко, але подія може прийти двічі. За замовчуванням функція, що впала, не повторюється; з опцією `retry: true` подія повторюється до успіху (до 7 днів) — тоді обробник обов'язково має бути ідемпотентним. Прийоми:

- Писати результат за детермінованим ID (`set` замість `add`): повтор перезапише той самий документ.
- Запам'ятовувати оброблені `event.id` у транзакції разом з результатом, як `onceOnly`.
- Не надсилати листів і не списувати грошей без такої перевірки.

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';

await adminDb.doc('payments/x1').set({ amount: 30 });
await adminDb.doc('payments/x2').set({ amount: 12 });
await settle();
console.log((await adminDb.doc('stats/payments').get()).data(), (await adminDb.collection('processedEvents').get()).size);
```

```text
{ total: 42 } 2
```

## 6. Інші тригери

```js
import { auth, rtdb, storage } from './client.mjs';
import { adminDb, adminAuth } from './admin.mjs';
import { settle } from './fns.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { ref, push, get } from 'firebase/database';
import { ref as fileRef, uploadBytes } from 'firebase/storage';

await push(ref(rtdb, 'rooms/r1/messages'), { from: 'ann', text: 'hi' });
await uploadBytes(fileRef(storage, 'uploads/a.png'), new Uint8Array(42), { contentType: 'image/png' });

const stamp = Date.now();
const { user } = await createUserWithEmailAndPassword(auth, `dev-${stamp}@example.com`, 'secret123');
try {
  await createUserWithEmailAndPassword(auth, `dev-${stamp}@other.org`, 'secret123');
} catch (e) {
  console.log('blocked:', e.code, e.message.includes('Only example.com accounts'));
}
await settle();

console.log('rtdb:', JSON.stringify((await get(ref(rtdb, 'rooms/r1/last'))).val()));
console.log('storage:', JSON.stringify((await adminDb.doc('files/uploads_a.png').get()).data()));
console.log('auth onCreate:', (await adminDb.doc(`profiles/${user.uid}`).get()).get('email') === user.email);
console.log('claims:', (await adminAuth.getUser(user.uid)).customClaims);
```

```text
blocked: auth/internal-error true
rtdb: {"from":"ann","text":"hi"}
storage: {"name":"uploads/a.png","size":42,"contentType":"image/png"}
auth onCreate: true
claims: { team: 'core' }
```

| Подія | Функція |
|---|---|
| Realtime Database | `onValueCreated`, `onValueUpdated`, `onValueDeleted`, `onValueWritten` з `{ ref: '/path/{id}' }` |
| Storage | `onObjectFinalized` (файл завантажено або перезаписано), `onObjectDeleted`, `onObjectMetadataUpdated` |
| Auth (v1) | `v1.auth.user().onCreate`, `onDelete` — після створення/видалення користувача |
| Блокувальні Auth | `beforeUserCreated`, `beforeUserSignedIn` (`/v2/identity`) — до створення чи входу, можуть заборонити або додати claims |
| Розклад | `onSchedule('every 5 minutes' \| '0 3 * * *', handler)` |
| Черга задач | `onTaskDispatched` — відкладені задачі з повторами й обмеженням швидкості |
| Pub/Sub, Eventarc | `onMessagePublished`, `onCustomEventPublished` |

- Блокувальна функція виконується **синхронно** в процесі реєстрації: виняток `HttpsError` скасовує створення користувача, повернений `customClaims` потрапляє в перший же токен. Вона має бути швидкою (межа — 7 секунд). Клієнт отримує `auth/internal-error`, у тексті якого є повідомлення з `HttpsError`.
- Емулятор Auth підключає блокувальні функції під час старту емуляторів: нову блокувальну функцію, додану в коді на ходу, він не викличе до перезапуску.
- `onObjectFinalized` спрацьовує і на файли, які пише сама функція: обробник мініатюр перевіряє префікс (`thumbs/`) і виходить, щоб не зациклитися.
- Функції за розкладом в емуляторі без емулятора Pub/Sub ігноруються; їх перевіряють, викликаючи логіку окремою функцією або через `firebase functions:shell`.

## 7. Параметри й секрети

```js
import { url } from './fns.mjs';
console.log(await fetch(url('config')).then(r => r.json()));
```

```text
{ greeting: 'Hello', maxItems: 3, typeofMax: 'number' }
```

```js
import { defineString, defineInt, defineBoolean, defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';

const apiUrl = defineString('API_URL');
const stripeKey = defineSecret('STRIPE_KEY');

export const charge = onRequest({ secrets: [stripeKey] }, async (req, res) => {
  res.json({ api: apiUrl.value(), keyLength: stripeKey.value().length });
});
```

| Джерело | Для чого |
|---|---|
| `functions/.env` | Значення параметрів для всіх середовищ, комітиться |
| `functions/.env.<projectId>` | Значення для конкретного проєкту (staging, prod) |
| `functions/.env.local` | Лише для емулятора |
| `functions/.secret.local` | Секрети лише для емулятора, не комітиться |
| `firebase functions:secrets:set NAME` | Секрет у Secret Manager для хмари |

- `defineString`, `defineInt`, `defineBoolean`, `defineFloat`, `defineList` — типізовані параметри; `.value()` читається **під час виконання**, не на верхньому рівні модуля.
- Параметр без значення CLI запитує при деплої (в емуляторі — бере `default` і записує в `.env.local`).
- Секрет потрапляє лише у функції, що перелічили його в `secrets: [...]`; в коді — `secret.value()`. Секрети не кладуть у `.env` і не повертають клієнту.
- Старий `functions.config()` з v1 вилучено; замість нього — параметри.

## 8. Налаштування екземплярів

```js
import { setGlobalOptions } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';

setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

export const report = onRequest(
  { memory: '1GiB', timeoutSeconds: 300, minInstances: 0, concurrency: 40, cpu: 1 },
  async (req, res) => { res.send('ok'); },
);
```

| Опція | Що регулює |
|---|---|
| `region` | Де працює функція; ближче до бази й користувачів — менша затримка |
| `memory`, `cpu` | Ресурси екземпляра; більше пам'яті — дорожче за секунду |
| `timeoutSeconds` | Межа часу виклику: до 540 с для подій, до 3600 с для HTTP |
| `minInstances` | Тримати «теплі» екземпляри: менше холодних стартів, але оплата і без запитів |
| `maxInstances` | Стеля масштабування; захищає бюджет і бази від лавини |
| `concurrency` | Скільки запитів одночасно обробляє один екземпляр (v2, до 1000) |
| `retry` | Повторювати подієві функції після помилки |
| `enforceAppCheck` | Для callable: відхиляти запити без валідного токена App Check |

Холодний старт зменшують: мінімум коду на верхньому рівні, ліниві імпорти важких бібліотек усередині обробника, повторне використання клієнтів (Admin SDK, HTTP-агентів) через глобальні змінні, `minInstances` для критичних функцій.

## 9. Як тестувати функції

- **Інтеграційно на емуляторах**: запустити `emulators:exec --only functions,firestore,auth`, викликати функцію (HTTP, `httpsCallable`, запис документа для тригера) і перевірити наслідки в базі — як у прикладах цієї нотатки. Тригери асинхронні, тож тест чекає на результат (опитування з тайм-аутом, а не фіксована пауза).
- **Модульно**: винести логіку в чисті функції (`computeTotal(order)`) і тестувати їх звичайним раннером без Firebase; обробник лише читає подію, викликає логіку і пише результат.
- **Пакет `firebase-functions-test`**: обгортає обробник і дає фіктивні події та знімки без емулятора — для швидких тестів окремих тригерів.

## 10. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Тригер — частина запису клієнта | Виконується асинхронно після запису; клієнт не чекає й не бачить помилок тригера |
| Подія приходить рівно один раз | Щонайменше один раз; обробник має бути ідемпотентним |
| Тригер на документ, у який сам пише, — нормально | Без умови виходу — нескінченний цикл |
| HTTP-функція захищена Firebase Auth | Ні, токен перевіряють вручну; callable перевіряє сама |
| Текст будь-якої помилки callable дійде до клієнта | Лише `HttpsError`; інше стає `internal` |
| Глобальні змінні — сховище | Живуть лише в одному екземплярі до його зупинки |
| Можна працювати після `res.send()` | Екземпляр можуть заморозити; фонову роботу завершують до відповіді або виносять у чергу |
| Видалення документа видаляє підколекції | Ні, це окрема робота |
| `onObjectFinalized` спрацьовує лише на завантаження клієнтів | І на файли, які пише функція |
| Блокувальна функція захищає будь-яке створення користувача | Admin SDK її обходить |
| Параметр можна читати на верхньому рівні | `.value()` — лише під час виконання |
| Секрети — у `.env` | У Secret Manager, `.secret.local` — для емулятора |

## 11. Шпаргалка

| Що | Як |
|---|---|
| HTTP | `onRequest({ cors: true }, (req, res) => res.json(...))` |
| Callable | `onCall(request => ...)`, клієнт — `httpsCallable(fns, 'name')(data)` |
| Помилка клієнту | `throw new HttpsError('invalid-argument', 'msg', details)` |
| Емулятор у клієнті | `connectFunctionsEmulator(fns, '127.0.0.1', 5001)` |
| Документ створено | `onDocumentCreated('col/{id}', e => e.data.data())` |
| Будь-яка зміна | `onDocumentWritten('col/{id}', e => e.data.before / e.data.after)` |
| Параметри шляху | `event.params.id` |
| ID події | `event.id` |
| RTDB | `onValueCreated({ ref: '/a/{id}' }, ...)` |
| Storage | `onObjectFinalized(e => e.data.name)` |
| Новий користувач | `v1.auth.user().onCreate(user => ...)` |
| Блокувати реєстрацію | `beforeUserCreated(e => { throw new HttpsError(...) })` |
| Розклад | `onSchedule('every 5 minutes', ...)` |
| Параметр | `defineString('NAME').value()` |
| Секрет | `defineSecret('KEY')`, `{ secrets: [key] }` |
| Глобальні опції | `setGlobalOptions({ region, maxInstances })` |
| Деплой однієї | `firebase deploy --only functions:name` |

## Задачі для закріплення

Функції з розділів 1–6 вже працюють в емуляторі; задачі 21–40 додають свої у `functions/tasks.js`. Перед кожним фрагментом бази очищуються. Відповідь — що виведе скрипт.

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { url } from './fns.mjs';
const r = await fetch(url('hello') + '?name=Bob', { method: 'PUT' });
console.log(r.status, JSON.stringify(await r.json()));
```

**2.** Що виведе скрипт?

```js
import { call } from './fns.mjs';
try {
  await call('postStats', {});
} catch (e) {
  console.log(e.code, e.message);
}
```

**3.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { call } from './fns.mjs';
import { signInAnonymously } from 'firebase/auth';
await signInAnonymously(auth);
console.log(JSON.stringify(await call('postStats', {})).includes('"count":0'));
```

**4.** Чому лічильник постів рахують функцією, а не клієнтом?

**5.** Що виведе скрипт?

```js
import { url } from './fns.mjs';
const r = await fetch(url('noSuchFunction'));
console.log(r.status);
```

**6.** Чим ім'я функції пов'язане з кодом?

**7.** Що виведе скрипт?

```js
import { url } from './fns.mjs';
const r = await fetch(url('echo'), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'plain text' });
console.log(r.status, JSON.stringify(await r.json()));
```

**8.** Яку команду виконати, щоб задеплоїти лише `countPost` і `hello`?

**9.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { settle } from './fns.mjs';
import { addDoc, collection, getDoc } from 'firebase/firestore';
const p = await addDoc(collection(db, 'posts'), { title: 'x' });
console.log('right after:', (await getDoc(p)).get('counted'));
await settle();
console.log('later:', (await getDoc(p)).get('counted'));
```

**10.** Що таке холодний старт і від чого залежить його тривалість?

### Рівень 2. HTTP і callable

**11.** Що виведе скрипт?

```js
import { call } from './fns.mjs';
console.log(JSON.stringify(await call('divide', { a: 10, b: 4 })));
```

**12.** Що виведе скрипт?

```js
import { call } from './fns.mjs';
try { await call('divide', { a: 1 }); } catch (e) { console.log(e.code, JSON.stringify(e.details)); }
```

**13.** Що виведе скрипт?

```js
import { call } from './fns.mjs';
try { await call('divide', { a: 1, b: 0 }); } catch (e) { console.log(e.code, e.message); }
```

**14.** Чому клієнт у задачі 13 не бачить тексту `division by zero`?

**15.** Що виведе скрипт?

```js
import { url } from './fns.mjs';
const r = await fetch(url('divide'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 1, b: 2 }) });
console.log(r.status, await r.text());
```

**16.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { call } from './fns.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
await createUserWithEmailAndPassword(auth, `who-${Date.now()}@example.com`, 'secret123');
await auth.currentUser.getIdToken(true);
const me = await call('whoAmI', {});
console.log(me.provider, me.admin, me.uid === auth.currentUser.uid);
```

**17.** Як у HTTP-функції перевірити, що запит надіслав користувач, який увійшов?

**18.** Що виведе скрипт?

```js
import { url } from './fns.mjs';
const r = await fetch(url('echo'), { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
console.log(r.status, r.headers.get('access-control-allow-origin'));
```

**19.** Як обмежити CORS функції `echo` двома доменами?

**20.** Що виведе скрипт?

```js
import { url } from './fns.mjs';
const r = await fetch(url('config'));
const body = await r.json();
console.log(body.greeting, body.maxItems + 1);
```

### Рівень 3. Тригери Firestore

**21.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
await adminDb.doc('orders/a').set({ status: 'new' });
await settle(1500);
await adminDb.doc('orders/a').set({ status: 'new', note: 'x' });
await settle();
const kinds = (await adminDb.collection('audit').get()).docs.map(d => d.get('kind')).sort();
console.log(kinds.join(','), (await adminDb.collection('notifications').get()).size);
```

**22.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
await adminDb.doc('people/p').set({ name: 'BOB' });
await settle();
await adminDb.doc('people/p').update({ name: 'bob' });
await settle();
const audit = await adminDb.doc('people/p').get();
console.log(JSON.stringify(audit.data()));
```

**23.** Що станеться, якщо з `normalizeName` прибрати рядок з перевіркою `nameLower === normalized`?

**24.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
const o = adminDb.doc('orders/b');
await o.set({ status: 'new' });
await o.collection('items').doc('1').set({ q: 1 });
await o.collection('items').doc('2').set({ q: 2 });
await settle(1500);
await o.delete();
console.log('right after delete:', (await o.collection('items').get()).size);
await settle();
console.log('after trigger:', (await o.collection('items').get()).size);
```

**25.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
await adminDb.doc('orders/c').set({ status: 'new' });
await settle(1500);
await adminDb.doc('orders/c').update({ status: 'paid' });
await adminDb.doc('orders/c').update({ status: 'shipped' });
await settle(4000);
const n = (await adminDb.collection('notifications').get()).docs.map(d => `${d.get('from')}->${d.get('to')}`).sort();
console.log(n.join(','));
```

**26.** Чому не можна покладатися на порядок, у якому тригер обробить дві швидкі зміни?

**27.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
await adminDb.doc('payments/p1').set({ amount: 5 });
await settle();
const ids = (await adminDb.collection('processedEvents').get()).docs.map(d => d.id);
console.log(ids.length, ids[0].length > 0);
```

**28.** Як `onceOnly` захищає від повторної доставки події, і чому перевірка й запис мають бути в одній транзакції?

**29.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
await adminDb.doc('orders/d').set({ status: 'new' });
await settle();
const eventIds = (await adminDb.collection('audit').get()).docs.map(d => d.get('eventId'));
await adminDb.doc('orders/d').update({ status: 'paid' });
await settle();
const all = (await adminDb.collection('audit').get()).docs.map(d => d.get('eventId'));
console.log(eventIds.length, all.length, new Set(all).size);
```

**30.** Чому `onDocumentWritten` на `orders/{id}` не спрацьовує на запис в `orders/{id}/items/{itemId}`?

### Рівень 4. Інші тригери, параметри, опції

**31.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { settle } from './fns.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'rooms/r2/messages/m1'), 'first');
await settle(2000);
await set(ref(rtdb, 'rooms/r2/messages/m1'), 'edited');
await settle();
console.log((await get(ref(rtdb, 'rooms/r2/last'))).val());
```

**32.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';
import { ref, uploadBytes } from 'firebase/storage';
await uploadBytes(ref(storage, 'a/b.txt'), new Uint8Array(3));
await settle(2000);
await uploadBytes(ref(storage, 'a/b.txt'), new Uint8Array(7), { contentType: 'text/plain' });
await settle();
console.log(JSON.stringify((await adminDb.doc('files/a_b.txt').get()).data()));
```

**33.** Функція створює мініатюру в `onObjectFinalized` і пише її в той самий бакет. Що піде не так і як це виправити?

**34.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
try {
  await adminAuth.createUser({ email: `admin-${Date.now()}@other.org`, password: 'secret123' });
  console.log('created');
} catch (e) {
  console.log(e.code);
}
```

**35.** Чим `beforeUserCreated` відрізняється від `v1.auth.user().onCreate`?

**36.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
const { user } = await createUserWithEmailAndPassword(auth, `claims-${Date.now()}@example.com`, 'secret123');
const token = await user.getIdTokenResult();
console.log(token.claims.team);
```

**37.** Чому `defineInt('MAX_ITEMS').value()` не можна викликати на верхньому рівні модуля?

**38.** Як передати функції секретний ключ API і перевірити її локально?

**39.** Яку опцію задати, щоб функція звітів не масштабувалася далі 5 екземплярів, і навіщо?

**40.** Коли варто ставити `minInstances: 1`, а коли — ні?

### Рівень 5. Практика

**41.** Напишіть callable-функцію `createInvite`, що дозволена лише адмінам (custom claim `admin`), перевіряє email і створює документ запрошення; перевірте відмову для звичайного користувача.

**42.** Напишіть тригер, що підтримує денормалізоване поле `authorName` у постах, коли користувач змінює ім'я у `users/{uid}`.

**43.** Напишіть HTTP-функцію-вебхук, що приймає лише запити з правильним заголовком `X-Signature` (HMAC-SHA256 тіла з секретом).

**44.** Напишіть тригер видалення користувача `v1.auth.user().onDelete`, що видаляє його профіль і файли.

**45.** Напишіть callable `transfer(to, amount)`, що в транзакції переказує бали між користувачами і кидає `failed-precondition`, якщо балів не вистачає.

**46.** Напишіть тригер з лічильником лайків, ідемпотентний щодо повторних подій.

**47.** Напишіть тест, що чекає на результат тригера опитуванням з тайм-аутом замість фіксованої паузи.

**48.** Опишіть, як розбити проєкт з 40 функціями на файли й групи для деплою.

**49.** Опишіть, як зменшити вартість функції, що викликається на кожен перегляд сторінки.

**50.** Складіть чек-лист рев'ю нової функції з п'яти пунктів.

### Відповіді

**1.**

```text
200 {"greeting":"Hello, Bob","method":"PUT"}
```

Функція не перевіряє метод, тож `PUT` оброблено так само, як `GET`.

**2.**

```text
functions/unauthenticated Sign in first [401]
```

**3.**

```text
true
```

**4.** Клієнт може не збільшити лічильник (закрив вкладку, помилка мережі), збільшити двічі або записати довільне число — правила не вміють надійно перевірити «рівно +1 на кожен новий пост». Тригер виконується на сервері на кожне створення документа, пише через Admin SDK, а клієнтам запис у `stats` можна повністю заборонити.

**5.**

```text
404
```

**6.** Ім'я функції — ім'я експорту з `index.js` (через `export * from` — експорту з будь-якого файлу). Перейменування експорту означає для деплою нову функцію і видалення старої (CLI попросить підтвердження), а URL і тригер старої перестають існувати.

**7.**

```text
201 {"got":"plain text","type":"text/plain"}
```

**8.** `firebase deploy --only functions:countPost,functions:hello`.

**9.**

```text
right after: undefined
later: true
```

**10.** Перший запит до нового екземпляра чекає, поки запуститься контейнер, завантажиться Node і виконається весь код верхнього рівня (імпорти, ініціалізація клієнтів). Тривалість залежить від розміру залежностей, важкості імпортів і роботи при ініціалізації; зменшують лінивими імпортами, меншими пакетами і `minInstances`.

**11.**

```text
{"result":2.5}
```

**12.**

```text
functions/invalid-argument {"got":{"a":"number","b":"undefined"}}
```

**13.**

```text
functions/internal INTERNAL [500]
```

**14.** Звичайний `Error` у callable-функції перетворюється на `internal` з повідомленням `INTERNAL`: справжній текст пишеться лише в журнал функції. Так внутрішні подробиці (запити, шляхи, стеки) не витікають до клієнта. Щоб клієнт отримав зрозумілу помилку, кидають `HttpsError('invalid-argument', 'b must not be 0')`.

**15.**

```text
400 {"error":{"message":"Bad Request","status":"INVALID_ARGUMENT"}}
```

Тіло callable-запиту має бути обгорнуте в `{ "data": ... }`; без обгортки протокол порушено.

**16.**

```text
password false true
```

`admin: false`, бо claim `admin` не встановлено; `team` додає блокувальна функція, але `whoAmI` його не повертає.

**17.** Клієнт надсилає ID-токен у заголовку `Authorization: Bearer <token>` (`await auth.currentUser.getIdToken()`), а функція перевіряє його: `const decoded = await getAuth().verifyIdToken(token)`, і відповідає `401`, якщо заголовка немає або перевірка впала. Простіше — callable-функція, що робить це сама.

**18.**

```text
204 https://evil.example
```

`cors: true` дозволяє будь-яке джерело і повертає його ж у заголовку.

**19.** `onRequest({ cors: ['https://app.example.com', 'https://admin.example.com'] }, handler)` — дозволені лише перелічені джерела; можна передати і регулярний вираз.

**20.**

```text
Hello 4
```

`defineInt` повертає число, тож `+ 1` — арифметика, а не склеювання рядків.

**21.**

```text
create,update 0
```

Другий `set` змінив документ (додав `note`), але `status` той самий — `statusChanged` вийшов без запису.

**22.**

```text
{"nameLower":"bob","name":"bob"}
```

**23.** Функція записала б `nameLower`, цей запис знову запустив би `normalizeName` (він слухає будь-яку зміну документа), той знову записав би — і так нескінченно. У хмарі це тисячі викликів за хвилини і відповідний рахунок.

**24.**

```text
right after delete: 2
after trigger: 0
```

**25.**

```text
new->paid,paid->shipped
```

**26.** Події доставляються незалежно, можуть оброблятися різними екземплярами паралельно й повторюватися. Друга зміна може бути оброблена раніше за першу. Логіку пишуть так, щоб вона залежала від `before`/`after` конкретної події або від поточного стану документа, прочитаного в транзакції, а не від порядку подій.

**27.**

```text
1 true
```

**28.** Маркер `processedEvents/{event.id}` записується разом зі збільшенням суми. Якщо подія прийде вдруге, транзакція побачить маркер і нічого не змінить. Без транзакції два одночасні повтори могли б обидва не побачити маркер і обидва збільшити суму; транзакція робить «перевірити і записати» атомарним.

**29.**

```text
1 2 2
```

Кожна зміна — окрема подія з власним `event.id`.

**30.** Тригер на документ спрацьовує лише на зміни цього документа. Підколекція — окремі документи з іншими шляхами; для них потрібен тригер `'orders/{orderId}/items/{itemId}'`.

**31.**

```text
first
```

`onValueCreated` спрацьовує лише на створення вузла, редагування не оновлює `last`.

**32.**

```text
{"name":"a/b.txt","size":7,"contentType":"text/plain"}
```

Перезапис файлу — новий `finalize`, тож запис оновився.

**33.** Запис мініатюри теж викликає `onObjectFinalized`: функція почне робити мініатюру мініатюри, і так у циклі. Виправлення — на початку обробника виходити для файлів з префіксом `thumbs/` (або з власним полем метаданих), або писати мініатюри в окремий бакет.

**34.**

```text
created
```

Блокувальні функції спрацьовують лише на реєстрацію і вхід через клієнтські API Auth. Створення користувача через Admin SDK їх обходить, тож серверний код сам відповідає за перевірки, які робить блокувальна функція.

**35.** `beforeUserCreated` виконується синхронно до створення: може скасувати реєстрацію (`HttpsError`) і додати `customClaims`, які потраплять у перший токен, але має завершитися швидко. `onCreate` — асинхронний тригер після створення: скасувати нічого не може, подія може прийти із затримкою, зате підходить для довгої роботи (профіль, лист привітання).

**36.**

```text
core
```

**37.** Значення параметрів підставляються в оточення лише під час виконання функції. На верхньому рівні модуля, який CLI також завантажує при аналізі коду для деплою, значення може бути недоступне. Тому `.value()` викликають в обробнику, а на верхньому рівні передають сам параметр в опції (`{ maxInstances: maxItems }`).

**38.** `const key = defineSecret('API_KEY')`, функція з опцією `{ secrets: [key] }`, у коді — `key.value()`. Для хмари — `firebase functions:secrets:set API_KEY`. Локально — рядок `API_KEY=...` у `functions/.secret.local`, який не комітиться.

**39.** `maxInstances: 5`. Звіти важкі: без стелі лавина запитів запустила б сотні екземплярів, які одночасно навантажать Firestore (і рахунок). Зі стелею зайві запити чекають або отримують `429`.

**40.** `minInstances: 1` — для функцій на критичному шляху користувача, де холодний старт помітний (оформлення замовлення, вхід з блокувальною функцією). Не варто — для фонових тригерів, рідкісних функцій і dev-проєктів: теплий екземпляр оплачується цілодобово.

**41.**

```js
import { onDocumentCreated, onDocumentUpdated, onDocumentDeleted, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

if (!getApps().length) initializeApp();
const db = getFirestore();

export const auditOrder = onDocumentWritten('orders/{orderId}', async event => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after.exists ? event.data.after.data() : null;
  const kind = !before ? 'create' : !after ? 'delete' : 'update';
  await db.collection('audit').add({ orderId: event.params.orderId, kind, eventId: event.id, at: FieldValue.serverTimestamp() });
});

export const statusChanged = onDocumentUpdated('orders/{orderId}', async event => {
  const before = event.data.before.data();
  const after = event.data.after.data();
  if (before.status === after.status) return;
  await db.collection('notifications').add({ orderId: event.params.orderId, from: before.status, to: after.status });
});

export const cleanupOrder = onDocumentDeleted('orders/{orderId}', async event => {
  const items = await db.collection(`orders/${event.params.orderId}/items`).get();
  const batch = db.batch();
  items.forEach(d => batch.delete(d.ref));
  await batch.commit();
});

export const normalizeName = onDocumentWritten('people/{id}', async event => {
  if (!event.data.after.exists) return;
  const name = event.data.after.get('name');
  const normalized = name.trim().toLowerCase();
  if (event.data.after.get('nameLower') === normalized) return;
  await event.data.after.ref.update({ nameLower: normalized });
});

export const onceOnly = onDocumentCreated('payments/{id}', async event => {
  const marker = db.doc(`processedEvents/${event.id}`);
  await db.runTransaction(async tx => {
    if ((await tx.get(marker)).exists) return;
    tx.set(marker, { at: FieldValue.serverTimestamp() });
    tx.set(db.doc('stats/payments'), { total: FieldValue.increment(event.data.get('amount')) }, { merge: true });
  });
});

export const createInvite = onCall(async request => {
  if (request.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'Admins only');
  const email = String(request.data?.email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpsError('invalid-argument', 'Bad email');
  const ref = db.doc(`invites/${email}`);
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) throw new HttpsError('already-exists', 'Already invited');
    tx.set(ref, { email, by: request.auth.uid, at: FieldValue.serverTimestamp() });
  });
  return { id: ref.id };
});

export const syncAuthorName = onDocumentUpdated('users/{uid}', async event => {
  const before = event.data.before.get('name');
  const after = event.data.after.get('name');
  if (before === after) return;
  const posts = await db.collection('posts').where('authorId', '==', event.params.uid).get();
  const writer = db.bulkWriter();
  posts.forEach(p => writer.update(p.ref, { authorName: after }));
  await writer.close();
});

export const transfer = onCall(async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const { to, amount } = request.data ?? {};
  if (!Number.isInteger(amount) || amount <= 0) throw new HttpsError('invalid-argument', 'amount must be a positive integer');
  if (to === request.auth.uid) throw new HttpsError('invalid-argument', 'Cannot transfer to yourself');
  const fromRef = db.doc(`wallets/${request.auth.uid}`);
  const toRef = db.doc(`wallets/${to}`);
  return db.runTransaction(async tx => {
    const [from, target] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
    if (!target.exists) throw new HttpsError('not-found', 'No such wallet');
    const balance = from.get('points') ?? 0;
    if (balance < amount) throw new HttpsError('failed-precondition', 'Not enough points');
    tx.update(fromRef, { points: FieldValue.increment(-amount) });
    tx.update(toRef, { points: FieldValue.increment(amount) });
    return { balance: balance - amount };
  });
});

export const countLike = onDocumentCreated('posts/{postId}/likes/{uid}', async event => {
  const marker = db.doc(`processedEvents/${event.id}`);
  await db.runTransaction(async tx => {
    if ((await tx.get(marker)).exists) return;
    tx.set(marker, { at: FieldValue.serverTimestamp() });
    tx.set(db.doc(`posts/${event.params.postId}`), { likes: FieldValue.increment(1) }, { merge: true });
  });
});
```

```js
import { auth } from './client.mjs';
import { adminAuth, adminDb } from './admin.mjs';
import { call } from './fns.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, `boss-${Date.now()}@example.com`, 'secret123');
try { await call('createInvite', { email: 'new@example.com' }); } catch (e) { console.log('regular user:', e.code); }

await adminAuth.setCustomUserClaims(user.uid, { admin: true });
await user.getIdToken(true);
console.log(await call('createInvite', { email: ' New@Example.com ' }));
try { await call('createInvite', { email: 'new@example.com' }); } catch (e) { console.log('again:', e.code); }
try { await call('createInvite', { email: 'nope' }); } catch (e) { console.log('bad:', e.code); }
console.log((await adminDb.doc('invites/new@example.com').get()).get('by') === user.uid);
```

```text
regular user: functions/permission-denied
{ id: 'new@example.com' }
again: functions/already-exists
bad: functions/invalid-argument
true
```

**42.**

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';

await adminDb.doc('users/u1').set({ name: 'Ann' });
await adminDb.doc('posts/a').set({ authorId: 'u1', authorName: 'Ann' });
await adminDb.doc('posts/b').set({ authorId: 'u1', authorName: 'Ann' });
await adminDb.doc('posts/c').set({ authorId: 'u2', authorName: 'Bob' });
await settle(1500);
await adminDb.doc('users/u1').update({ name: 'Anna' });
await settle();
const posts = await adminDb.collection('posts').orderBy('authorName').get();
console.log(posts.docs.map(d => `${d.id}:${d.get('authorName')}`).join(' '));
```

```text
a:Anna b:Anna c:Bob
```

Функція `syncAuthorName` у `functions/tasks.js` з задачі 41: виходить, якщо ім'я не змінилося, і оновлює пости через `bulkWriter`, який сам розбиває записи на пакети.

**43.**

```js
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createHmac, timingSafeEqual } from 'node:crypto';

if (!getApps().length) initializeApp();
const db = getFirestore();

export const hello = onRequest((req, res) => {
  res.json({ greeting: `Hello, ${req.query.name ?? 'world'}`, method: req.method });
});

export const postStats = onCall(async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const snap = await db.doc('stats/posts').get();
  return { count: snap.get('count') ?? 0, askedBy: request.auth.uid };
});

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'dev-secret';

export const webhook = onRequest(async (req, res) => {
  const given = Buffer.from(req.get('x-signature') ?? '', 'hex');
  const expected = createHmac('sha256', WEBHOOK_SECRET).update(req.rawBody).digest();
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    res.status(401).send('bad signature');
    return;
  }
  await db.collection('webhookEvents').add(req.body);
  res.status(204).end();
});
```

```js
import { createHmac } from 'node:crypto';
import { url } from './fns.mjs';

const body = JSON.stringify({ type: 'paid', id: 42 });
const sign = s => createHmac('sha256', 'dev-secret').update(s).digest('hex');
const send = sig => fetch(url('webhook'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sig }, body });
console.log((await send(sign(body))).status, (await send(sign(body + ' '))).status, (await send('zz')).status);
```

```text
204 401 401
```

Підпис рахують від `req.rawBody` — сирих байтів, а не від повторно серіалізованого `req.body`, бо інакше порядок ключів і пробіли зламають порівняння. `timingSafeEqual` порівнює за сталий час. У хмарі секрет — `defineSecret('WEBHOOK_SECRET')` з `{ secrets: [...] }`.

**44.**

```js
import * as v1 from 'firebase-functions/v1';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export const cleanupUser = v1.auth.user().onDelete(async user => {
  const db = getFirestore();
  await db.recursiveDelete(db.doc(`profiles/${user.uid}`));
  await getStorage().bucket().deleteFiles({ prefix: `users/${user.uid}/` });
});
```

```js
import { adminDb, adminStorage } from './admin.mjs';

async function cleanupUser(user) {
  await adminDb.recursiveDelete(adminDb.doc(`profiles/${user.uid}`));
  await adminStorage.bucket().deleteFiles({ prefix: `users/${user.uid}/` });
}

await adminDb.doc('profiles/u9').set({ name: 'X' });
await adminDb.doc('profiles/u9/settings/main').set({ theme: 'dark' });
await adminStorage.bucket().file('users/u9/a.png').save('x');
await adminStorage.bucket().file('users/u10/b.png').save('y');
await cleanupUser({ uid: 'u9' });
const [left] = await adminStorage.bucket().getFiles();
console.log((await adminDb.doc('profiles/u9/settings/main').get()).exists, left.map(f => f.name).join(','));
```

```text
false users/u10/b.png
```

Логіку обробника перевірено окремо від тригера: `recursiveDelete` прибирає документ разом з підколекціями, `deleteFiles` — усі файли за префіксом.

**45.**

```js
import { auth } from './client.mjs';
import { adminDb } from './admin.mjs';
import { call } from './fns.mjs';
import { signInAnonymously } from 'firebase/auth';

const { user } = await signInAnonymously(auth);
await adminDb.doc(`wallets/${user.uid}`).set({ points: 10 });
await adminDb.doc('wallets/bob').set({ points: 0 });

console.log(await call('transfer', { to: 'bob', amount: 7 }));
for (const data of [{ to: 'bob', amount: 7 }, { to: 'ghost', amount: 1 }, { to: 'bob', amount: -1 }]) {
  try { await call('transfer', data); } catch (e) { console.log(e.code, e.message); }
}
console.log((await adminDb.doc(`wallets/${user.uid}`).get()).get('points'), (await adminDb.doc('wallets/bob').get()).get('points'));
```

```text
{ balance: 3 }
functions/failed-precondition Not enough points [400]
functions/not-found No such wallet [404]
functions/invalid-argument amount must be a positive integer [400]
3 7
```

**46.**

```js
import { adminDb } from './admin.mjs';
import { settle } from './fns.mjs';

await adminDb.doc('posts/p').set({ title: 'T' });
await settle(1500);
for (const uid of ['ann', 'bob', 'cat']) await adminDb.doc(`posts/p/likes/${uid}`).set({ at: Date.now() });
await settle();
console.log((await adminDb.doc('posts/p').get()).get('likes'), (await adminDb.collection('processedEvents').get()).size);
```

```text
3 3
```

Функція `countLike` у `functions/tasks.js` з задачі 41: маркер `processedEvents/{event.id}` і збільшення лічильника записуються в одній транзакції, тож повтор події не додасть другого лайка.

**47.**

```js
import { adminDb } from './admin.mjs';

async function waitFor(check, { timeout = 10000, interval = 200 } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('timed out waiting for trigger');
    await new Promise(r => setTimeout(r, interval));
  }
}

const started = Date.now();
await adminDb.doc('people/w').set({ name: ' Zed ' });
const lower = await waitFor(async () => (await adminDb.doc('people/w').get()).get('nameLower'));
console.log(lower, Date.now() - started < 10000);
try {
  await waitFor(async () => (await adminDb.doc('people/never').get()).exists, { timeout: 500 });
} catch (e) {
  console.log(e.message);
}
```

```text
zed true
timed out waiting for trigger
```

**48.** Файли за доменами (`orders.js`, `users.js`, `billing.js`), `index.js` лише реекспортує. Для груп — вкладені експорти: `export const orders = { onCreate, onUpdate }` дає функції `orders-onCreate`, `orders-onUpdate`, і деплой групи — `firebase deploy --only functions:orders`. Спільний код (ініціалізація Admin SDK, хелпери) — в окремому модулі. Для повністю незалежних частин — кілька кодових баз у `firebase.json` (`"functions": [{ "source": "billing", "codebase": "billing" }, ...]`) з окремими залежностями й деплоєм.

**49.** Прибрати функцію з гарячого шляху: віддавати сторінку з Hosting і CDN-кешу (`Cache-Control: public, max-age, s-maxage`), рахувати перегляди пакетами (клієнт або сервер накопичує й пише раз на N), використовувати `concurrency` в v2, щоб один екземпляр обробляв багато запитів, зменшити пам'ять до потрібної, обмежити `maxInstances` і не ставити `minInstances` без потреби. Іноді перегляд краще писати напряму в базу правилом з `increment`, без функції взагалі.

**50.** Чи перевіряються автентифікація, права й вхідні дані, а помилки для клієнта — `HttpsError`. Чи ідемпотентний тригер і чи немає циклу через запис у той самий шлях. Чи задані регіон, `maxInstances`, тайм-аут і пам'ять під реальне навантаження. Чи секрети — у Secret Manager, а не в коді чи `.env`. Чи є тест на емуляторі, що перевіряє наслідки функції, і чи логує вона достатньо для розбору збоїв без витоку персональних даних.
