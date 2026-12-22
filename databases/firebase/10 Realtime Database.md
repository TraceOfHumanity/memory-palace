# Realtime Database

Realtime Database — перша база Firebase: одне велике JSON-дерево, яке клієнти читають і змінюють за шляхами й отримують зміни через постійне з'єднання за мілісекунди. Порівняно з Firestore у неї простіша модель і менша затримка, але слабші запити й інша модель ціни. Нотатка пояснює дерево й шляхи, запис (`set`, `update`, `push`, `remove`), читання й слухачі, запити й індекси, транзакції й атомарні багатошляхові оновлення, присутність через `onDisconnect`, правила безпеки з `.read`, `.write`, `.validate`, денормалізацію і вибір між Realtime Database і Firestore.

Пов'язані нотатки: [[04 Firestore — модель даних і запис|Firestore — модель даних і запис]], [[07 Firestore — реальний час і офлайн|Firestore — реальний час і офлайн]], [[08 Security Rules|Security Rules]], [[09 Тестування правил|Тестування правил]], [[15 Моделювання даних і вартість|Моделювання даних і вартість]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти Realtime Database

### Realtime Database — один великий JSON

Уся база — один JSON-об'єкт. Немає колекцій і документів: кожен вузол має шлях (`users/ann/name`) і значення — рядок, число, булеве або вкладений об'єкт. Читання вузла повертає все піддерево під ним.

### Realtime Database — синхронізована змінна

Клієнт підписується на шлях і завжди має його актуальне значення: будь-хто змінив вузол — за мить змінюється і копія в усіх підписаних клієнтах. База поводиться як спільна змінна для всіх пристроїв.

### Realtime Database — файлова система

Шлях — як шлях до файлу, вузол — тека або файл. Права (правила) задаються на теки і діють на все всередині. Видалити теку — видалити все під нею.

### Ключовий приклад чотирма способами

Таблиця рекордів гри.

```js
import { rtdb } from './client.mjs';
import { ref, set, get, update, push, onValue } from 'firebase/database';

await set(ref(rtdb, 'games/g1'), { title: 'Snake', players: { ann: { score: 10 }, bob: { score: 7 } } });

const unsubscribe = onValue(ref(rtdb, 'games/g1/players'), snap => console.log('players:', JSON.stringify(snap.val())));
await new Promise(r => setTimeout(r, 200));

await update(ref(rtdb, 'games/g1/players/bob'), { score: 12 });
const id = push(ref(rtdb, 'games/g1/log')).key;
await set(ref(rtdb, `games/g1/log/${id}`), 'bob scored');

console.log('whole game:', JSON.stringify((await get(ref(rtdb, 'games/g1'))).val()));
unsubscribe();
```

```text
players: {"ann":{"score":10},"bob":{"score":7}}
players: {"ann":{"score":10},"bob":{"score":12}}
whole game: {"log":{"-P9Tl5pGjvZiloqvr5QP":"bob scored"},"players":{"ann":{"score":10},"bob":{"score":12}},"title":"Snake"}
```

1. **JSON**: гра — вузол `games/g1` з вкладеними `players` і `log`; `get` повертає все піддерево.
2. **Синхронізована змінна**: слухач на `players` спрацював одразу з поточним значенням і ще раз після `update`.
3. **Файлова система**: `update` за шляхом `players/bob` змінив лише одне поле, не чіпаючи `ann`; `log` — «тека» з автоключами від `push`.
4. **Ціна**: слухач на `players` отримує все піддерево гравців, а не лише змінене поле, — тож розмір вузлів, на які підписуються, прямо визначає трафік.

## 2. Дерево, шляхи і ключі

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';

await set(ref(rtdb, 'demo'), { list: { 0: 'a', 1: 'b', 2: 'c' }, sparse: { 0: 'a', 5: 'b' }, empty: {}, gone: null, n: 1.5, flag: true });
console.log(JSON.stringify((await get(ref(rtdb, 'demo'))).val()));

const keys = [];
await set(ref(rtdb, 'order'), { b: 1, a: 1, 10: 1, 9: 1, '-x': 1 });
(await get(ref(rtdb, 'order'))).forEach(child => { keys.push(child.key); });
console.log(keys.join(' '));

try { await set(ref(rtdb, 'bad.key'), 1); } catch (e) { console.log(e.message.split(' = ')[0]); }
```

```text
{"flag":true,"list":["a","b","c"],"n":1.5,"sparse":{"0":"a","5":"b"}}
9 10 -x a b
child failed: path argument was an invalid path
```

| Правило | Що означає |
|---|---|
| Типи значень | Рядок, число, булеве, об'єкт. Немає дат, масивів і `null` як значення |
| `null` і `{}` | Запис `null` або порожнього об'єкта видаляє вузол — його просто немає |
| Масиви | Зберігаються як об'єкти з ключами `0, 1, 2`; SDK повертає масив, якщо ключі — щільні числа |
| Ключі | До 768 байтів, без `.`, `$`, `#`, `[`, `]`, `/` і керівних символів |
| Глибина | До 32 рівнів вкладеності |
| Порядок ключів | Ключі, що виглядають як цілі числа, — за зростанням числа, потім рядки за абеткою |

Масиви в Realtime Database — пастка: два клієнти, що одночасно додають елемент з індексом `3`, перезапишуть один одного. Для списків використовують `push()`.

## 3. Запис: `set`, `update`, `push`, `remove`

```js
import { rtdb } from './client.mjs';
import { ref, set, get, update, push, remove, serverTimestamp } from 'firebase/database';

const user = ref(rtdb, 'users/ann');
await set(user, { name: 'Ann', city: 'Kyiv', tags: { a: true } });
await update(user, { city: 'Lviv', 'tags/b': true });
console.log(JSON.stringify((await get(user)).val()));

await update(user, { tags: { c: true } });
console.log(JSON.stringify((await get(user)).val().tags));

const postRef = push(ref(rtdb, 'posts'));
await set(postRef, { text: 'hi', at: serverTimestamp() });
console.log(postRef.key.length, typeof (await get(postRef)).val().at);

await remove(ref(rtdb, 'users/ann/tags'));
console.log(JSON.stringify((await get(user)).val()));
```

```text
{"city":"Lviv","name":"Ann","tags":{"a":true,"b":true}}
{"c":true}
20 number
{"city":"Lviv","name":"Ann"}
```

| Операція | Що робить |
|---|---|
| `set(ref, value)` | Замінює вузол цілком; `set(ref, null)` видаляє |
| `update(ref, { a: 1, 'b/c': 2 })` | Змінює лише перелічені дочірні шляхи; значення-об'єкт замінює свій вузол цілком |
| `push(ref)` | Створює дочірній вузол з унікальним хронологічним ключем |
| `push(ref, value)` | Те саме з одразу записаним значенням |
| `remove(ref)` | Видаляє вузол і все під ним |
| `serverTimestamp()` | Мітка часу сервера в мілісекундах, число |
| `increment(n)` | Атомарне додавання до числа на сервері |

Ключі `push()` — 20 символів, перші 8 кодують час створення: сортування за ключем дає хронологічний порядок, а ключі, згенеровані офлайн на різних пристроях, не конфліктують.

## 4. Читання і слухачі

```js
import { rtdb } from './client.mjs';
import { ref, set, push, get, onValue, onChildAdded, onChildChanged, onChildRemoved, update, remove } from 'firebase/database';

await set(ref(rtdb, 'chat'), { m1: { text: 'hello' } });
const chat = ref(rtdb, 'chat');
const events = [];
const offs = [
  onChildAdded(chat, s => events.push(`added ${s.key}`)),
  onChildChanged(chat, s => events.push(`changed ${s.key}=${s.val().text}`)),
  onChildRemoved(chat, s => events.push(`removed ${s.key}`)),
  onValue(chat, s => events.push(`value size=${s.size}`)),
];
await new Promise(r => setTimeout(r, 200));
await set(ref(rtdb, 'chat/m2'), { text: 'new' });
await update(ref(rtdb, 'chat/m1'), { text: 'edited' });
await remove(ref(rtdb, 'chat/m2'));
await new Promise(r => setTimeout(r, 200));
offs.forEach(off => off());
console.log(events.join('\n'));
```

```text
added m1
value size=1
added m2
value size=2
changed m1=edited
value size=2
removed m2
value size=1
```

| Подія | Коли |
|---|---|
| `onValue` | Одразу з поточним значенням і після кожної зміни будь-де в піддереві |
| `onChildAdded` | Для кожної наявної дитини одразу, потім для кожної нової |
| `onChildChanged` | Змінилося піддерево дитини |
| `onChildRemoved` | Дитину видалено |
| `onChildMoved` | Дитина змінила позицію в упорядкованому запиті |
| `get(ref)` | Одноразове читання з сервера |
| `onValue(ref, cb, { onlyOnce: true })` | Одноразове читання, що спершу дивиться в локальний кеш |

Слухачі `onChild*` для списків ефективніші за `onValue`: клієнт отримує лише змінену дитину, а не весь список щоразу. Функція, яку повертає підписка, знімає її.

## 5. Запити й індекси

Запит — одне впорядкування і необов'язкові межі:

```js
import { rtdb } from './client.mjs';
import { ref, set } from 'firebase/database';
await set(ref(rtdb, 'scores'), {
  ann: { score: 10, city: 'Kyiv' },
  bob: { score: 5, city: 'Lviv' },
  cat: { score: 10, city: 'Lviv' },
  dan: { score: 20, city: 'Kyiv' },
  eve: { city: 'Odesa' },
});
```

```js
import './scores-seed.mjs';
import { rtdb } from './client.mjs';
import { ref, get, query, orderByChild, equalTo, limitToLast, startAt } from 'firebase/database';

const keysOf = snap => { const keys = []; snap.forEach(c => { keys.push(c.key); }); return keys.join(','); };
const scores = ref(rtdb, 'scores');
try {
  await get(query(scores, orderByChild('score')));
} catch (e) {
  console.log(e.message);
}

await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=demo-lab', {
  method: 'PUT',
  headers: { Authorization: 'Bearer owner' },
  body: JSON.stringify({ rules: { '.read': true, '.write': true, scores: { '.indexOn': ['score', 'city'] } } }),
});
console.log('ordered:', keysOf(await get(query(scores, orderByChild('score')))));
console.log('top 2:', keysOf(await get(query(scores, orderByChild('score'), limitToLast(2)))));
console.log('score 10:', keysOf(await get(query(scores, orderByChild('score'), equalTo(10)))));
console.log('from 10:', keysOf(await get(query(scores, orderByChild('score'), startAt(10)))));
console.log('Lviv:', keysOf(await get(query(scores, orderByChild('city'), equalTo('Lviv')))));
```

```text
Index not defined, add ".indexOn": "score", for path "/scores", to the rules
ordered: eve,bob,ann,cat,dan
top 2: cat,dan
score 10: ann,cat
from 10: ann,cat,dan
Lviv: bob,cat
```

| Впорядкування | За чим |
|---|---|
| `orderByChild('score')` | За значенням дочірнього поля, можна шлях `'stats/score'` |
| `orderByKey()` | За ключем |
| `orderByValue()` | За значенням самої дитини (для `{ ann: 10, bob: 5 }`) |

| Межі | Що робить |
|---|---|
| `startAt(v)`, `endAt(v)` | Включні межі за значенням впорядкування |
| `startAfter(v)`, `endBefore(v)` | Виключні межі |
| `equalTo(v)` | Лише рівні значенню |
| `limitToFirst(n)`, `limitToLast(n)` | Перші або останні n у порядку |

Головні обмеження:

- **Одне впорядкування на запит.** Фільтр за містом і сортування за балами одночасно неможливі. Рішення — складений ключ (`city_score: 'Kyiv_0010'`) або окремий вузол-індекс.
- **Порядок значень**: спершу дитина без поля (`null`), потім `false`, `true`, числа за зростанням, рядки, об'єкти; однакові — за ключем.
- **Індекси** `.indexOn` задаються в правилах. Без індексу сервер відмовляє одноразовому `get` з впорядкуванням за полем; слухач тоді отримує весь вузол і фільтрує на клієнті — повільно і дорого для великих списків.
- `limitToLast(2)` повертає два останні в порядку зростання: найбільший — останній у `forEach`.

## 6. Транзакції і багатошляхові оновлення

```js
import { rtdb } from './client.mjs';
import { ref, set, get, runTransaction, update, increment } from 'firebase/database';

await set(ref(rtdb, 'stock/apple'), 3);
const buy = () => runTransaction(ref(rtdb, 'stock/apple'), current => {
  if (current === null) return current;
  if (current <= 0) return;
  return current - 1;
});
const results = await Promise.all([buy(), buy(), buy(), buy(), buy()]);
console.log(results.map(r => r.committed).join(','), (await get(ref(rtdb, 'stock/apple'))).val());

await set(ref(rtdb, 'likes'), 0);
await Promise.all(Array.from({ length: 10 }, () => set(ref(rtdb, 'likes'), increment(1))));
console.log((await get(ref(rtdb, 'likes'))).val());

await update(ref(rtdb), {
  'posts/p1': { title: 'Hello', author: 'ann' },
  'user-posts/ann/p1': true,
  'stats/posts': increment(1),
});
console.log(JSON.stringify((await get(ref(rtdb))).val(), ['posts', 'user-posts', 'stats', 'p1', 'ann', 'title', 'author']));
```

```text
true,true,true,false,false 0
10
{"posts":{"p1":{"title":"Hello","author":"ann"}},"user-posts":{"ann":{"p1":true}},"stats":{"posts":1}}
```

- **`runTransaction(ref, fn)`** — оптимістична транзакція над одним вузлом: `fn` отримує поточне значення і повертає нове; при конфлікті `fn` викликається знову. Повернення `undefined` скасовує транзакцію (`committed: false`).
- Перший виклик `fn` часто отримує `null` — локальне значення, якого клієнт ще не знає. Тому з `null` повертають `null` (або значення за замовчуванням), а не скасовують: сервер відхилить невірне припущення, і `fn` запуститься з справжнім значенням.
- **`increment(n)`** — простіше за транзакцію для лічильників, без повторних спроб.
- **`update(ref(db), { 'a/b': ..., 'c/d': ... })`** — атомарний запис у кілька шляхів: або всі, або жоден. Це головний інструмент денормалізації.

## 7. Присутність і `onDisconnect`

```js
import { rtdb } from './client.mjs';
import { initializeApp } from 'firebase/app';
import { getDatabase, connectDatabaseEmulator, ref, set, get, onValue, onDisconnect, goOffline, serverTimestamp } from 'firebase/database';

const phone = getDatabase(initializeApp({ projectId: 'demo-lab', databaseURL: 'http://127.0.0.1:9000?ns=demo-lab' }, 'phone'));
connectDatabaseEmulator(phone, '127.0.0.1', 9000);

onValue(ref(phone, '.info/connected'), async snap => {
  if (snap.val() !== true) return;
  const status = ref(phone, 'status/ann');
  await onDisconnect(status).set({ state: 'offline', lastSeen: serverTimestamp() });
  await set(status, { state: 'online' });
});
await new Promise(r => setTimeout(r, 400));
console.log('seen by others:', (await get(ref(rtdb, 'status/ann'))).val().state);

goOffline(phone);
await new Promise(r => setTimeout(r, 400));
const after = (await get(ref(rtdb, 'status/ann'))).val();
console.log('after disconnect:', after.state, typeof after.lastSeen);
```

```text
seen by others: online
after disconnect: offline number
```

- `onDisconnect(ref).set(...)` реєструє запис **на сервері**: сервер виконає його, коли з'єднання клієнта обірветься — закрита вкладка, втрачена мережа, вбитий процес.
- `.info/connected` — локальний вузол стану з'єднання. Обробник ставить `onDisconnect` при кожному перепідключенні, бо після розриву зареєстровані операції вже виконано.
- Порядок важливий: спершу `onDisconnect`, потім `online` — інакше обрив між двома записами залишить вічний `online`.
- Firestore такого механізму не має; типовий прийом — присутність у Realtime Database, а Cloud Function копіює її у Firestore.

## 8. Правила безпеки

Правила Realtime Database — JSON, що повторює форму дерева:

```json
{
  "rules": {
    "users": {
      "$uid": {
        ".read": "auth != null",
        ".write": "auth != null && auth.uid === $uid",
        "name": { ".validate": "newData.isString() && newData.val().length <= 50" },
        "age": { ".validate": "newData.isNumber() && newData.val() >= 0" },
        "$other": { ".validate": false }
      }
    },
    "scores": { ".indexOn": ["score"] }
  }
}
```

| Елемент | Значення |
|---|---|
| `.read`, `.write` | Вираз доступу; **каскадний**: дозвіл на вузлі діє на все піддерево і не може бути скасований глибше |
| `.validate` | Перевірка даних; не каскадна, перевіряється для кожного записуваного вузла; не діє на видалення |
| `.indexOn` | Індекси для запитів |
| `$uid` | Змінна шляху, як `{uid}` у Firestore |
| `auth` | `null` або `{ uid, token }` |
| `data`, `newData` | Значення до і після запису (`data.val()`, `newData.child('name').val()`) |
| `root` | Корінь бази до запису; `newData.parent()` — після |
| `now` | Час сервера в мілісекундах |

```js
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, set, get, update } from 'firebase/database';
import { setLogLevel } from 'firebase/app';
setLogLevel('silent');

const env = await initializeTestEnvironment({
  projectId: 'demo-rtdb-rules',
  database: { host: '127.0.0.1', port: 9000, rules: JSON.stringify({ rules: {
    '.read': false,
    users: { $uid: {
      '.read': 'auth != null',
      '.write': 'auth != null && auth.uid === $uid',
      name: { '.validate': 'newData.isString() && newData.val().length <= 50' },
      $other: { '.validate': false },
    } },
    public: { '.read': true, secret: { '.read': false } },
  } }) },
});
const ann = env.authenticatedContext('ann').database();
const check = async (label, promise, expect) => {
  try { await (expect ? assertSucceeds : assertFails)(promise); console.log('ok  ', label); }
  catch { console.log('FAIL', label); }
};
await env.withSecurityRulesDisabled(ctx => set(ref(ctx.database(), 'public'), { info: 'x', secret: { pin: 1 } }));
await check('own name', set(ref(ann, 'users/ann/name'), 'Ann'), true);
await check('long name', set(ref(ann, 'users/ann/name'), 'x'.repeat(51)), false);
await check('unknown field', update(ref(ann, 'users/ann'), { role: 'admin' }), false);
await check('other user', set(ref(ann, 'users/bob/name'), 'Bob'), false);
await check('root read', get(ref(ann)), false);
await check('cascade: public/secret', get(ref(ann, 'public/secret')), true);
await env.cleanup();
```

```text
ok   own name
ok   long name
ok   unknown field
ok   other user
ok   root read
ok   cascade: public/secret
```

Останній рядок — головна відмінність від Firestore: `.read: true` на `public` відкрив усе піддерево, і `.read: false` на `secret` нічого не закрив. Секрети не кладуть під відкритий вузол. Друга відмінність: правила — не фільтри і тут — читати `users` цілком не можна, якщо `.read` стоїть лише на `$uid`; запит має бути на вузол, де читання дозволено, або з умовою, що перевіряється `query.orderByChild` і `query.equalTo`.

## 9. Моделювання даних

Дерево плоске й денормалізоване:

```text
users/ann            { name, city }
rooms/r1             { title, lastMessage }
room-members/r1/ann  true
user-rooms/ann/r1    true
messages/r1/-Nx...   { from, text, at }
```

- **Не вкладати велике в мале**: `rooms/r1/messages` всередині кімнати означає, що читання списку кімнат тягне всі повідомлення. Повідомлення — окремий корінь `messages/{roomId}`.
- **Зв'язки багато-до-багатьох** — два індекси (`room-members`, `user-rooms`) зі значенням `true`; записуються одним багатошляховим `update`.
- **Денормалізовані поля** (`lastMessage` у кімнаті) оновлюються тим самим `update`, що й саме повідомлення.
- **Шлях — запит**: читати можна лише вузол, тож дерево проєктують під екрани застосунку.

## 10. Realtime Database чи Firestore

| Критерій | Realtime Database | Firestore |
|---|---|---|
| Модель | Одне JSON-дерево | Колекції й документи |
| Запити | Одне впорядкування, один фільтр | Складені фільтри, сортування, агрегації |
| Затримка | Дуже мала, підходить для курсорів, ігор | Мала |
| Масштаб | Шардування вручну (кілька баз) | Автоматичний |
| Ціна | Обсяг збереження і завантажений трафік | Кількість операцій читання, запису, видалення |
| Офлайн | Web — лише в пам'яті; мобільні — диск | Web і мобільні — диск |
| Присутність | `onDisconnect` | Немає |
| Правила | JSON, каскадні | Окрема мова, не каскадні |
| Транзакції | Один вузол | Багато документів |

Типове рішення: основні дані у Firestore, «гарячі» дрібні стани (присутність, курсори, лічильники онлайну, ігрові кімнати) — у Realtime Database.

## 11. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| `update` злиє вкладений об'єкт | Значення-об'єкт замінює свій вузол; для злиття — шляхи `'tags/b'` |
| Можна зберегти порожній об'єкт або `null` | Вузол без значення не існує |
| Масиви — нормальний спосіб зберігати списки | Індекси конфліктують між клієнтами; списки — через `push()` |
| `.read: false` глибше закриває вузол | Правила `.read`/`.write` каскадні: дозвіл вище діє на все піддерево |
| `.validate` перевіряє видалення | `.validate` не виконується для `null` |
| Можна фільтрувати і сортувати за різними полями | Одне впорядкування на запит |
| Запити працюють без індексу | `get` з впорядкуванням за полем без `.indexOn` — помилка, слухач фільтрує на клієнті |
| Читання вузла повертає лише його поля | Повертає все піддерево |
| `runTransaction` блокує вузол | Оптимістична: функція повторюється, перший виклик часто з `null` |
| `onDisconnect` — клієнтський код | Операція виконується сервером після обриву з'єднання |

## 12. Шпаргалка

| Що | Як |
|---|---|
| Емулятор | `connectDatabaseEmulator(db, '127.0.0.1', 9000)`, `databaseURL: 'http://127.0.0.1:9000?ns=<project>'` |
| Записати | `set(ref(db, 'a/b'), value)` |
| Змінити поля | `update(ref(db, 'a'), { x: 1, 'y/z': 2 })` |
| Багато шляхів атомарно | `update(ref(db), { 'a/1': v, 'b/1': true })` |
| Додати до списку | `push(ref(db, 'list'), value)` |
| Видалити | `remove(ref)` або `set(ref, null)` |
| Прочитати | `(await get(ref)).val()` |
| Слухати | `onValue`, `onChildAdded`, `onChildChanged`, `onChildRemoved` |
| Запит | `query(ref, orderByChild('score'), limitToLast(10))` |
| Індекс | `".indexOn": ["score"]` у правилах |
| Транзакція | `runTransaction(ref, v => (v ?? 0) + 1)` |
| Лічильник | `set(ref, increment(1))` |
| Присутність | `onDisconnect(ref).set({ state: 'offline' })` |
| З'єднання | `onValue(ref(db, '.info/connected'), ...)` |

## Задачі для закріплення

Фрагменти — файли в `lab/`; база очищується перед кожним, правила відкриті. Відповідь — що виведе скрипт.

### Рівень 1. Дерево і запис

**1.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'a'), { b: { c: 1 }, d: 2 });
console.log(JSON.stringify((await get(ref(rtdb, 'a/b'))).val()), (await get(ref(rtdb, 'a/b/c'))).val());
```

**2.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'u'), { name: 'Ann', age: 30 });
await set(ref(rtdb, 'u'), { name: 'Bob' });
console.log(JSON.stringify((await get(ref(rtdb, 'u'))).val()));
```

**3.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, update, get } from 'firebase/database';
await set(ref(rtdb, 'u'), { name: 'Ann', age: 30 });
await update(ref(rtdb, 'u'), { name: 'Bob' });
console.log(JSON.stringify((await get(ref(rtdb, 'u'))).val()));
```

**4.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'x'), { a: {}, b: null, c: 0, d: '' });
const snap = await get(ref(rtdb, 'x'));
console.log(JSON.stringify(snap.val()), snap.hasChild('a'), snap.hasChild('c'));
```

**5.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'arr'), ['a', 'b', 'c']);
await set(ref(rtdb, 'arr/1'), null);
console.log(JSON.stringify((await get(ref(rtdb, 'arr'))).val()));
```

**6.** Чому для списку повідомлень використовують `push()`, а не масив?

**7.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, push } from 'firebase/database';
const a = push(ref(rtdb, 'l')).key;
const b = push(ref(rtdb, 'l')).key;
console.log(a.length, a < b, a.slice(0, 8) === b.slice(0, 8));
```

**8.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
const snap = await get(ref(rtdb, 'nothing/here'));
console.log(snap.exists(), snap.val(), snap.size, snap.key);
```

**9.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get, serverTimestamp } from 'firebase/database';
await set(ref(rtdb, 't'), serverTimestamp());
const v = (await get(ref(rtdb, 't'))).val();
console.log(typeof v, Math.abs(v - Date.now()) < 5000);
```

**10.** Які символи заборонені в ключах і що зробити, якщо ключ — email?

### Рівень 2. Оновлення і слухачі

**11.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, update, get } from 'firebase/database';
await set(ref(rtdb, 'p'), { tags: { a: true, b: true }, title: 'T' });
await update(ref(rtdb, 'p'), { tags: { c: true } });
console.log(JSON.stringify((await get(ref(rtdb, 'p'))).val()));
```

**12.** Перепишіть оновлення задачі 11 так, щоб додати тег `c`, не втративши `a` і `b`.

**13.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, update, get } from 'firebase/database';
await set(ref(rtdb, 'p'), { a: 1, b: 2 });
await update(ref(rtdb, 'p'), { a: null, c: 3 });
console.log(JSON.stringify((await get(ref(rtdb, 'p'))).val()));
```

**14.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, onValue } from 'firebase/database';
await set(ref(rtdb, 'room'), { title: 'A', count: 1 });
const seen = [];
const off = onValue(ref(rtdb, 'room'), s => seen.push(JSON.stringify(s.val())));
await new Promise(r => setTimeout(r, 200));
await set(ref(rtdb, 'room/count'), 2);
await set(ref(rtdb, 'other'), 1);
await new Promise(r => setTimeout(r, 200));
off();
console.log(seen.join('\n'));
```

**15.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, push, onChildAdded } from 'firebase/database';
await set(ref(rtdb, 'msgs'), { m1: 'a', m2: 'b' });
const seen = [];
const off = onChildAdded(ref(rtdb, 'msgs'), s => seen.push(s.key));
await new Promise(r => setTimeout(r, 200));
await set(ref(rtdb, 'msgs/m3'), 'c');
await new Promise(r => setTimeout(r, 200));
off();
console.log(seen.join(','));
```

**16.** Чим відрізняються `onValue` і `onChildAdded` для чату з тисячею повідомлень?

**17.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'k'), { b: 1, a: 2, 2: 3, 10: 4, '01': 5 });
const keys = [];
(await get(ref(rtdb, 'k'))).forEach(c => { keys.push(c.key); });
console.log(keys.join(' '));
```

**18.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get, remove } from 'firebase/database';
await set(ref(rtdb, 'a/b/c'), 1);
await remove(ref(rtdb, 'a/b/c'));
console.log((await get(ref(rtdb, 'a'))).exists());
```

**19.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get } from 'firebase/database';
await set(ref(rtdb, 'n'), { x: 1 });
const snap = await get(ref(rtdb, 'n'));
console.log(snap.child('x').val(), snap.child('y').exists(), snap.child('y').val(), snap.ref.toString().endsWith('/n'));
```

**20.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get, increment } from 'firebase/database';
await set(ref(rtdb, 'c'), increment(3));
await set(ref(rtdb, 'c'), increment(-1));
await set(ref(rtdb, 's'), 'text');
await set(ref(rtdb, 's'), increment(1));
console.log((await get(ref(rtdb, 'c'))).val(), (await get(ref(rtdb, 's'))).val());
```

### Рівень 3. Запити й транзакції

Задачі 21–27 використовують `scores-seed.mjs` з розділу 5 і індекси на `score` і `city`.

```js
import './scores-seed.mjs';
import { rtdb } from './client.mjs';
import { ref } from 'firebase/database';
await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=demo-lab', {
  method: 'PUT',
  headers: { Authorization: 'Bearer owner' },
  body: JSON.stringify({ rules: { '.read': true, '.write': true, scores: { '.indexOn': ['score', 'city'] } } }),
});
export const scores = ref(rtdb, 'scores');
export const keysOf = snap => { const keys = []; snap.forEach(c => { keys.push(c.key); }); return keys.join(','); };
```

**21.** Що виведе скрипт?

```js
import { scores, keysOf } from './scores-q.mjs';
import { get, query, orderByChild, limitToFirst } from 'firebase/database';
console.log(keysOf(await get(query(scores, orderByChild('score'), limitToFirst(3)))));
```

**22.** Що виведе скрипт?

```js
import { scores, keysOf } from './scores-q.mjs';
import { get, query, orderByChild, startAt, endAt } from 'firebase/database';
console.log(keysOf(await get(query(scores, orderByChild('score'), startAt(6), endAt(15)))));
```

**23.** Що виведе скрипт?

```js
import { scores, keysOf } from './scores-q.mjs';
import { get, query, orderByChild, limitToLast } from 'firebase/database';
const snap = await get(query(scores, orderByChild('score'), limitToLast(3)));
console.log(keysOf(snap), Object.keys(snap.val()).join(','));
```

**24.** Чому `keysOf` і `Object.keys(snap.val())` у задачі 23 можуть дати різний порядок?

**25.** Що виведе скрипт?

```js
import { scores } from './scores-q.mjs';
import { query, orderByChild, orderByKey } from 'firebase/database';
try {
  query(scores, orderByChild('score'), orderByKey());
} catch (e) {
  console.log(e.message);
}
```

**26.** Як отримати гравців з Києва, відсортованих за балами, якщо дозволено лише одне впорядкування?

**27.** Що виведе скрипт?

```js
import { scores, keysOf } from './scores-q.mjs';
import { get, query, orderByKey, startAt, limitToFirst } from 'firebase/database';
console.log(keysOf(await get(query(scores, orderByKey(), startAt('c'), limitToFirst(2)))));
```

**28.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get, runTransaction } from 'firebase/database';
await set(ref(rtdb, 'seats'), 2);
const take = () => runTransaction(ref(rtdb, 'seats'), n => (n === null ? n : n > 0 ? n - 1 : undefined));
const r = await Promise.all([take(), take(), take()]);
console.log(r.map(x => x.committed).sort().join(','), (await get(ref(rtdb, 'seats'))).val());
```

**29.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, get, runTransaction } from 'firebase/database';
const calls = [];
const r = await runTransaction(ref(rtdb, 'fresh'), v => { calls.push(v); return (v ?? 0) + 1; });
console.log(JSON.stringify(calls), r.committed, r.snapshot.val());
```

**30.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { ref, set, get, update } from 'firebase/database';
await set(ref(rtdb, 'a'), 1);
try {
  await update(ref(rtdb), { 'a': 2, 'a/b': 3 });
} catch (e) {
  console.log(e.message);
}
console.log((await get(ref(rtdb, 'a'))).val());
```

### Рівень 4. Правила, присутність, моделювання

Задачі 31–37 використовують хелпер:

```js
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { setLogLevel } from 'firebase/app';
setLogLevel('silent');

export async function rulesLab(rules, seed = {}) {
  const env = await initializeTestEnvironment({
    projectId: `demo-rtdb-${Date.now()}`,
    database: { host: '127.0.0.1', port: 9000, rules: JSON.stringify({ rules }) },
  });
  const { ref, set } = await import('firebase/database');
  await env.withSecurityRulesDisabled(ctx => set(ref(ctx.database()), seed));
  const as = (uid, claims) => (uid ? env.authenticatedContext(uid, claims) : env.unauthenticatedContext()).database();
  return { env, as };
}

export async function attempt(label, action) {
  try { await assertSucceeds(action); console.log(`ALLOW ${label}`); }
  catch { console.log(`DENY  ${label}`); }
}
```

**31.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, get } from 'firebase/database';
const { env, as } = await rulesLab({ docs: { '.read': 'auth != null', private: { '.read': false } } }, { docs: { a: 1, private: { b: 2 } } });
await attempt('docs', get(ref(as('ann'), 'docs')));
await attempt('docs/private', get(ref(as('ann'), 'docs/private')));
await attempt('anonymous docs', get(ref(as(null), 'docs')));
await env.cleanup();
```

**32.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, get } from 'firebase/database';
const { env, as } = await rulesLab({ users: { $uid: { '.read': 'auth.uid === $uid' } } }, { users: { ann: { n: 1 }, bob: { n: 2 } } });
await attempt('users/ann', get(ref(as('ann'), 'users/ann')));
await attempt('users', get(ref(as('ann'), 'users')));
await env.cleanup();
```

**33.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, set, remove } from 'firebase/database';
const { env, as } = await rulesLab({ items: { $id: { '.write': true, '.validate': 'newData.isNumber()' } } }, { items: { a: 1 } });
await attempt('write number', set(ref(as('ann'), 'items/b'), 2));
await attempt('write string', set(ref(as('ann'), 'items/c'), 'x'));
await attempt('delete', remove(ref(as('ann'), 'items/a')));
await env.cleanup();
```

**34.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, set } from 'firebase/database';
const { env, as } = await rulesLab({ posts: { $id: {
  '.write': "auth != null && (!data.exists() || data.child('author').val() === auth.uid)",
  '.validate': "newData.child('author').val() === auth.uid",
} } }, { posts: { p1: { author: 'ann', text: 'a' } } });
await attempt('ann edits p1', set(ref(as('ann'), 'posts/p1'), { author: 'ann', text: 'b' }));
await attempt('bob edits p1', set(ref(as('bob'), 'posts/p1'), { author: 'bob', text: 'c' }));
await attempt('bob creates p2', set(ref(as('bob'), 'posts/p2'), { author: 'bob', text: 'd' }));
await attempt('bob creates as ann', set(ref(as('bob'), 'posts/p3'), { author: 'ann', text: 'e' }));
await env.cleanup();
```

**35.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, set } from 'firebase/database';
const { env, as } = await rulesLab({
  admins: { '.read': false },
  config: { '.read': true, '.write': "root.child('admins').child(auth.uid).val() === true" },
}, { admins: { root: true } });
await attempt('root writes', set(ref(as('root'), 'config/theme'), 'dark'));
await attempt('ann writes', set(ref(as('ann'), 'config/theme'), 'light'));
await env.cleanup();
```

**36.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, set } from 'firebase/database';
const { env, as } = await rulesLab({ chat: { $msg: {
  '.write': '!data.exists() && auth != null',
  '.validate': "newData.hasChildren(['text', 'at']) && newData.child('at').val() <= now",
} } });
await attempt('valid', set(ref(as('ann'), 'chat/m1'), { text: 'hi', at: Date.now() - 1000 }));
await attempt('future', set(ref(as('ann'), 'chat/m2'), { text: 'hi', at: Date.now() + 60000 }));
await attempt('missing at', set(ref(as('ann'), 'chat/m3'), { text: 'hi' }));
await attempt('overwrite', set(ref(as('ann'), 'chat/m1'), { text: 'edit', at: Date.now() - 500 }));
await env.cleanup();
```

**37.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, get, query, orderByChild, equalTo } from 'firebase/database';
const { env, as } = await rulesLab({ orders: {
  '.indexOn': ['uid'],
  '.read': "auth != null && query.orderByChild === 'uid' && query.equalTo === auth.uid",
} }, { orders: { o1: { uid: 'ann' }, o2: { uid: 'bob' } } });
const orders = ref(as('ann'), 'orders');
await attempt('own query', get(query(orders, orderByChild('uid'), equalTo('ann'))));
await attempt('foreign query', get(query(orders, orderByChild('uid'), equalTo('bob'))));
await attempt('whole list', get(orders));
await env.cleanup();
```

**38.** Чому в обробнику `.info/connected` спершу реєструють `onDisconnect`, а потім пишуть `online`?

**39.** Що виведе скрипт?

```js
import { rtdb } from './client.mjs';
import { initializeApp } from 'firebase/app';
import { getDatabase, connectDatabaseEmulator, ref, set, get, onDisconnect, goOffline } from 'firebase/database';
const tab = getDatabase(initializeApp({ projectId: 'demo-lab', databaseURL: 'http://127.0.0.1:9000?ns=demo-lab' }, 'tab'));
connectDatabaseEmulator(tab, '127.0.0.1', 9000);
await set(ref(tab, 'typing/ann'), true);
await onDisconnect(ref(tab, 'typing/ann')).remove();
const d = onDisconnect(ref(tab, 'online/ann'));
await set(ref(tab, 'online/ann'), true);
await d.set(false);
await d.cancel();
goOffline(tab);
await new Promise(r => setTimeout(r, 400));
console.log((await get(ref(rtdb, 'typing/ann'))).exists(), (await get(ref(rtdb, 'online/ann'))).val());
```

**40.** Чому `rooms/{id}/messages` всередині кімнати — погана структура, і як її виправити?

### Рівень 5. Практика

**41.** Напишіть функцію `sendMessage(roomId, uid, text)`, що одним атомарним записом додає повідомлення, оновлює `lastMessage` кімнати і збільшує лічильник повідомлень.

**42.** Напишіть функцію `joinRoom(roomId, uid)`, що записує обидва індекси членства, і `leaveRoom`, що прибирає обидва.

**43.** Напишіть правила для `messages/$roomId/$msgId`: читати й писати можуть лише члени кімнати з `room-members`, повідомлення не редагуються, `from` дорівнює `auth.uid`, текст до 500 символів.

**44.** Напишіть систему присутності: `status/{uid}` з `state` і `lastSeen`, що коректно переживає перепідключення.

**45.** Напишіть таблицю лідерів: топ-3 за балами, що оновлюється в реальному часі.

**46.** Напишіть лічильник переглядів, стійкий до одночасних збільшень, і порівняйте `increment` з `runTransaction`.

**47.** Напишіть функцію `claimUsername(uid, name)`, що атомарно резервує унікальне ім'я користувача, і правила, що не дають зайняти чуже.

**48.** Напишіть пагінацію списку повідомлень за ключами `push()`: «наступні 3 після останнього показаного».

**49.** Опишіть, як вирішити, що зберігати в Realtime Database, а що у Firestore для застосунку командних дошок з курсорами учасників.

**50.** Складіть перелік із п'яти правил проєктування дерева Realtime Database.

### Відповіді

**1.**

```text
{"c":1} 1
```

**2.**

```text
{"name":"Bob"}
```

`set` замінив вузол цілком: поле `age` зникло.

**3.**

```text
{"age":30,"name":"Bob"}
```

**4.**

```text
{"c":0,"d":""} false true
```

Порожній об'єкт і `null` не зберігаються; `0` і `''` — звичайні значення.

**5.**

```text
["a",null,"c"]
```

**6.** Індекс масиву визначає клієнт: два клієнти, що одночасно додають «наступний» елемент, обидва запишуть `arr/3` і перезапишуть один одного. Ключі `push()` унікальні, генеруються без звернення до сервера, працюють офлайн і впорядковані за часом.

**7.**

```text
20 true true
```

Ключі, створені в ту саму мілісекунду, мають однаковий часовий префікс, а порядок забезпечує решта ключа.

**8.**

```text
false null 0 here
```

**9.**

```text
number true
```

**10.** `.`, `$`, `#`, `[`, `]`, `/` і керівні символи ASCII. Email містить `.` — його кодують (наприклад, замінюють `.` на `,`, бо кома дозволена й не трапляється в адресах) або використовують як ключ `uid`, а email зберігають значенням.

**11.**

```text
{"tags":{"c":true},"title":"T"}
```

**12.** `await update(ref(rtdb, 'p'), { 'tags/c': true })` — шлях оновлює лише одну дитину.

**13.**

```text
{"b":2,"c":3}
```

**14.**

```text
{"count":1,"title":"A"}
{"count":2,"title":"A"}
```

Запис в `other` не стосується піддерева `room`, тож слухач не спрацював.

**15.**

```text
m1,m2,m3
```

**16.** `onValue` при кожному новому повідомленні отримує весь вузол з тисячею повідомлень (SDK передає зміни дельтою, але колбек щоразу обробляє весь знімок). `onChildAdded` викликається по одному разу на наявне повідомлення і далі лише для нових — для списків це правильна підписка, разом з `limitToLast(n)`.

**17.**

```text
01 2 10 a b
```

Ключі, що виглядають як цілі числа, сортуються як числа і йдуть першими; SDK вважає числом і `'01'`, тож він стоїть перед `2` як одиниця. Далі — рядки за абеткою.

**18.**

```text
false
```

Видалення останньої дитини видаляє і порожніх батьків.

**19.**

```text
1 false null true
```

**20.**

```text
2 1
```

`increment` для нечислового значення замінює його самим кроком.

**21.**

```text
eve,bob,ann
```

`eve` без поля `score` іде першою (`null` раніше чисел), рівні бали — за ключем.

**22.**

```text
ann,cat
```

**23.**

```text
ann,cat,dan ann,cat,dan
```

**24.** `forEach` іде в порядку запиту, а `val()` повертає звичайний об'єкт JavaScript, де порядок ключів визначають правила JS (рядкові ключі — у порядку вставки), а не впорядкування запиту. Порядок результату беруть лише з `forEach`.

**25.**

```text
orderByKey: You can't combine multiple orderBy calls.
```

**26.** Складене поле `city_score`, наприклад `'Kyiv_00010'` (бали з провідними нулями, щоб рядкове сортування збігалося з числовим), індекс на нього і запит `orderByChild('city_score'), startAt('Kyiv_'), endAt('Kyiv_\uf8ff')`. Інший варіант — окремий вузол `scores-by-city/Kyiv/{uid}: score` з `orderByValue()`.

**27.**

```text
cat,dan
```

**28.**

```text
false,true,true 0
```

**29.**

```text
[null] true 1
```

Перший виклик отримав `null`, бо клієнт ще не знав значення; вузла справді немає, тож сервер прийняв результат з першої спроби.

**30.**

```text
update failed: values argument contains a path /a that is ancestor of another path /a/b
1
```

Шляхи в одному `update` не можуть перетинатися; запис відхилено ще в SDK, значення не змінилося.

**31.**

```text
ALLOW docs
ALLOW docs/private
DENY  anonymous docs
```

Каскад: дозвіл на `docs` відкриває і `docs/private`.

**32.**

```text
ALLOW users/ann
DENY  users
```

Правила — не фільтри: читання `users` перевіряється на вузлі `users`, де правила немає.

**33.**

```text
ALLOW write number
DENY  write string
ALLOW delete
```

Видалення (`newData` — `null`) не перевіряється `.validate`, тож `remove` дозволено правилом `.write: true`.

**34.**

```text
ALLOW ann edits p1
DENY  bob edits p1
ALLOW bob creates p2
DENY  bob creates as ann
```

**35.**

```text
ALLOW root writes
DENY  ann writes
```

**36.**

```text
ALLOW valid
DENY  future
DENY  missing at
DENY  overwrite
```

**37.**

```text
ALLOW own query
DENY  foreign query
DENY  whole list
```

Правило `.read` на списку дозволяє лише запити, параметри яких перевіряються через `query.orderByChild` і `query.equalTo`: так обмежують читання власними записами.

**38.** Якщо спершу записати `online`, а з'єднання обірветься до реєстрації `onDisconnect`, на сервері назавжди залишиться `online`. У правильному порядку обрив до запису `online` нічого не зіпсує, а після — сервер уже знає, що записати.

**39.**

```text
false true
```

`cancel()` скасував усі операції `onDisconnect` для цього вузла, тому `online/ann` лишився `true`. `typing/ann` видалено сервером.

**40.** Будь-яке читання кімнати (наприклад, список кімнат зі заголовками) завантажить усі повідомлення всіх кімнат, а правила на кімнату каскадно відкриють повідомлення. Виправлення — винести повідомлення в окремий корінь `messages/{roomId}/{msgId}`, у кімнаті лишити `title` і денормалізований `lastMessage`.

**41.**

```js
import { rtdb } from './client.mjs';
import { ref, push, update, get, serverTimestamp, increment } from 'firebase/database';

async function sendMessage(roomId, uid, text) {
  const id = push(ref(rtdb, `messages/${roomId}`)).key;
  await update(ref(rtdb), {
    [`messages/${roomId}/${id}`]: { from: uid, text, at: serverTimestamp() },
    [`rooms/${roomId}/lastMessage`]: { from: uid, text },
    [`rooms/${roomId}/messageCount`]: increment(1),
  });
  return id;
}

await sendMessage('r1', 'ann', 'hi');
await sendMessage('r1', 'bob', 'hello');
const room = (await get(ref(rtdb, 'rooms/r1'))).val();
console.log(room.messageCount, room.lastMessage.text, Object.keys((await get(ref(rtdb, 'messages/r1'))).val()).length);
```

```text
2 hello 2
```

**42.**

```js
import { rtdb } from './client.mjs';
import { ref, update, get } from 'firebase/database';

const joinRoom = (roomId, uid) => update(ref(rtdb), { [`room-members/${roomId}/${uid}`]: true, [`user-rooms/${uid}/${roomId}`]: true });
const leaveRoom = (roomId, uid) => update(ref(rtdb), { [`room-members/${roomId}/${uid}`]: null, [`user-rooms/${uid}/${roomId}`]: null });

await joinRoom('r1', 'ann');
await joinRoom('r2', 'ann');
await joinRoom('r1', 'bob');
await leaveRoom('r1', 'ann');
console.log(JSON.stringify((await get(ref(rtdb, 'room-members'))).val()), JSON.stringify((await get(ref(rtdb, 'user-rooms'))).val()));
```

```text
{"r1":{"bob":true},"r2":{"ann":true}} {"ann":{"r2":true},"bob":{"r1":true}}
```

**43.**

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, set, get } from 'firebase/database';

const { env, as } = await rulesLab({
  'room-members': { $roomId: { '.read': "auth != null && data.child(auth.uid).exists()" } },
  messages: { $roomId: {
    '.read': "auth != null && root.child('room-members').child($roomId).child(auth.uid).exists()",
    $msgId: {
      '.write': "auth != null && !data.exists() && root.child('room-members').child($roomId).child(auth.uid).exists()",
      '.validate': "newData.hasChildren(['from', 'text']) && newData.child('from').val() === auth.uid && newData.child('text').isString() && newData.child('text').val().length <= 500",
    },
  } },
}, { 'room-members': { r1: { ann: true } }, messages: { r1: { m0: { from: 'ann', text: 'old' } } } });

await attempt('member reads', get(ref(as('ann'), 'messages/r1')));
await attempt('stranger reads', get(ref(as('bob'), 'messages/r1')));
await attempt('member writes', set(ref(as('ann'), 'messages/r1/m1'), { from: 'ann', text: 'hi' }));
await attempt('spoofed from', set(ref(as('ann'), 'messages/r1/m2'), { from: 'bob', text: 'hi' }));
await attempt('too long', set(ref(as('ann'), 'messages/r1/m3'), { from: 'ann', text: 'x'.repeat(501) }));
await attempt('edit', set(ref(as('ann'), 'messages/r1/m0'), { from: 'ann', text: 'edited' }));
await env.cleanup();
```

```text
ALLOW member reads
DENY  stranger reads
ALLOW member writes
DENY  spoofed from
DENY  too long
DENY  edit
```

**44.**

```js
import { rtdb } from './client.mjs';
import { initializeApp } from 'firebase/app';
import { getDatabase, connectDatabaseEmulator, ref, set, get, onValue, onDisconnect, goOffline, goOnline, serverTimestamp } from 'firebase/database';

function trackPresence(db, uid) {
  const status = ref(db, `status/${uid}`);
  return onValue(ref(db, '.info/connected'), async snap => {
    if (snap.val() !== true) return;
    await onDisconnect(status).set({ state: 'offline', lastSeen: serverTimestamp() });
    await set(status, { state: 'online', lastSeen: serverTimestamp() });
  });
}

const device = getDatabase(initializeApp({ projectId: 'demo-lab', databaseURL: 'http://127.0.0.1:9000?ns=demo-lab' }, 'device'));
connectDatabaseEmulator(device, '127.0.0.1', 9000);
trackPresence(device, 'ann');
const state = async () => (await get(ref(rtdb, 'status/ann'))).val().state;
const pause = () => new Promise(r => setTimeout(r, 400));

await pause(); console.log('start:', await state());
goOffline(device); await pause(); console.log('dropped:', await state());
goOnline(device); await pause(); console.log('reconnected:', await state());
goOffline(device); await pause(); console.log('dropped again:', await state());
```

```text
start: online
dropped: offline
reconnected: online
dropped again: offline
```

**45.**

```js
import { rtdb } from './client.mjs';
import { ref, set, onValue, query, orderByChild, limitToLast } from 'firebase/database';

await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=demo-lab', { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ rules: { '.read': true, '.write': true, players: { '.indexOn': ['score'] } } }) });
await set(ref(rtdb, 'players'), { ann: { score: 10 }, bob: { score: 30 }, cat: { score: 20 }, dan: { score: 5 } });

const off = onValue(query(ref(rtdb, 'players'), orderByChild('score'), limitToLast(3)), snap => {
  const top = [];
  snap.forEach(c => { top.unshift(`${c.key}:${c.val().score}`); });
  console.log(top.join(' '));
});
await new Promise(r => setTimeout(r, 200));
await set(ref(rtdb, 'players/dan/score'), 25);
await new Promise(r => setTimeout(r, 200));
off();
```

```text
bob:30 cat:20 ann:10
bob:30 dan:25 cat:20
```

**46.**

```js
import { rtdb } from './client.mjs';
import { ref, set, get, increment, runTransaction } from 'firebase/database';

await set(ref(rtdb, 'views'), { a: 0, b: 0 });
await Promise.all(Array.from({ length: 20 }, () => set(ref(rtdb, 'views/a'), increment(1))));
let attempts = 0;
await Promise.all(Array.from({ length: 20 }, () => runTransaction(ref(rtdb, 'views/b'), v => { attempts++; return (v ?? 0) + 1; })));
console.log(JSON.stringify((await get(ref(rtdb, 'views'))).val()), attempts >= 20);
```

```text
{"a":20,"b":20} true
```

Обидва способи дають точний результат. `increment` — одна операція на сервері без повторів; `runTransaction` може викликати функцію кілька разів і потрібна, лише коли нове значення залежить від умови (межа, перевірка стану).

**47.**

```js
import { rulesLab, attempt } from './rtdb-rules.mjs';
import { ref, update, get } from 'firebase/database';

const { env, as } = await rulesLab({
  usernames: { $name: {
    '.read': true,
    '.write': "auth != null && (!data.exists() || data.val() === auth.uid)",
    '.validate': "newData.val() === auth.uid && root.child('users').child(auth.uid).child('username').val() !== $name && newData.parent().parent().child('users').child(auth.uid).child('username').val() === $name",
  } },
  users: { $uid: { '.read': true, '.write': 'auth.uid === $uid' } },
});

const claimUsername = (db, uid, name) => update(ref(db), { [`usernames/${name}`]: uid, [`users/${uid}/username`]: name });

await attempt('ann claims "cat"', claimUsername(as('ann'), 'ann', 'cat'));
await attempt('bob claims "cat"', claimUsername(as('bob'), 'bob', 'cat'));
await attempt('bob claims "dog"', claimUsername(as('bob'), 'bob', 'dog'));
const owner = await get(ref(as('bob'), 'usernames/cat'));
console.log('cat belongs to', owner.val());
await env.cleanup();
```

```text
ALLOW ann claims "cat"
DENY  bob claims "cat"
ALLOW bob claims "dog"
cat belongs to ann
```

Атомарний багатошляховий `update` записує і `usernames/{name}`, і ім'я в профілі: правила `.write` не дають перезаписати зайняте ім'я, а `.validate` через `newData.parent()` вимагає, щоб профіль у тому самому записі вказував на це ім'я.

**48.**

```js
import { rtdb } from './client.mjs';
import { ref, push, get, query, orderByKey, startAfter, limitToFirst } from 'firebase/database';

for (const text of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) await push(ref(rtdb, 'feed'), { text });

async function page(afterKey) {
  const constraints = [orderByKey(), ...(afterKey ? [startAfter(afterKey)] : []), limitToFirst(3)];
  const snap = await get(query(ref(rtdb, 'feed'), ...constraints));
  const items = [];
  snap.forEach(c => { items.push({ key: c.key, text: c.val().text }); });
  return items;
}

let last;
for (let i = 0; i < 3; i++) {
  const items = await page(last);
  console.log(items.map(x => x.text).join(','));
  last = items.at(-1)?.key;
}
```

```text
a,b,c
d,e,f
g
```

**49.** Дошки, картки, коментарі, учасники й історія — у Firestore: багато сутностей, складні запити (картки за статусом і виконавцем), транзакції через кілька документів, офлайн на диску. Позиції курсорів, «хто зараз на дошці» і «хто редагує картку» — у Realtime Database: часті дрібні оновлення з мінімальною затримкою, `onDisconnect` прибирає курсор і присутність при обриві, а ціна залежить від трафіку, а не від кількості записів, що для десятків оновлень на секунду суттєво дешевше.

**50.** Плоске дерево: великі списки — окремі корені, а не вкладені в сутності. Списки — через `push()`, не масиви. Зв'язки — двосторонні індекси з `true`, записані одним `update`. Структура під запити й екрани: що читається разом — лежить разом, що окремо — окремо. Правила й індекси проєктуються одночасно з деревом: каскадний `.read` не дає класти приватне під публічне, а кожне `orderByChild` має свій `.indexOn`.
