# Security Rules

Клієнт Firebase звертається до бази й сховища напряму, тому захист живе не в коді застосунку, а в правилах безпеки — декларативній мові, яку сервер виконує для кожного запиту. Правила вирішують, хто може читати й писати який документ, і перевіряють форму даних, що записуються. Нотатка пояснює будову файлу правил, блоки `match` і шаблони шляхів, операції `get`, `list`, `create`, `update`, `delete`, об'єкти `request` і `resource`, як правила поєднуються через «або», чому помилка в правилі означає відмову, перевірку даних і змінених полів, функції, `get()` і `exists()` для перевірок за іншими документами, ролі через custom claims, чому правила — не фільтри, і типові дірки.

Пов'язані нотатки: [[03 Authentication|Authentication]], [[05 Firestore — запити й індекси|Firestore — запити й індекси]], [[09 Тестування правил|Тестування правил]], [[11 Cloud Storage|Cloud Storage]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти правила

### Правила — охоронець на вході до бази

Кожен запит клієнтського SDK проходить через правила раніше, ніж торкнеться даних. Охоронець знає, хто прийшов (`request.auth`), що він хоче зробити (операція і шлях), що вже лежить у базі (`resource`) і що клієнт хоче записати (`request.resource`). Якщо жодне правило не сказало «можна» — відмова.

### Правила — серверна валідація без сервера

У класичному бекенді обробник перевіряє тіло запиту: обов'язкові поля, типи, довжини, хто власник. У Firebase цю роботу виконують правила: `request.resource.data.title is string && request.resource.data.title.size() <= 100`. Клієнтська валідація — для зручності користувача, правила — для безпеки.

### Правила — не фільтр, а перевірка запиту

Правила не відкидають «зайві» документи з результату. Вони перевіряють, чи **може** запит повернути щось заборонене. Запит усієї колекції, де частина документів чужа, буде відхилено цілком, навіть якщо ваших документів там більшість. Запит мусить сам обмежити себе умовою, яку правила можуть довести.

### Ключовий приклад чотирма способами

Лабораторія для правил — `rules.mjs` на основі `@firebase/rules-unit-testing`: кожен приклад завантажує свої правила в окремий демо-проєкт емулятора і виконує операції від імені різних користувачів.

```js
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { setLogLevel } from 'firebase/firestore';

setLogLevel('silent');

export async function rulesLab(rules, seed) {
  const env = await initializeTestEnvironment({
    projectId: `demo-rules-${Date.now()}`,
    firestore: { rules, host: '127.0.0.1', port: 8080 },
  });
  if (seed) await env.withSecurityRulesDisabled(ctx => seed(ctx.firestore()));
  const as = (uid, claims) => (uid ? env.authenticatedContext(uid, claims) : env.unauthenticatedContext()).firestore();
  return { env, as };
}

export async function attempt(label, action) {
  try {
    await action();
    console.log('ALLOW', label);
  } catch (e) {
    console.log(e.code === 'permission-denied' ? 'DENY ' : `ERROR ${e.code}`, label);
  }
}
```

`npm i -D @firebase/rules-unit-testing`. Детально про цю бібліотеку — у [[09 Тестування правил|Тестування правил]].

Правило для постів: читати опубліковані може будь-хто, неопубліковані — лише автор; створювати — лише від свого імені; змінювати можна лише заголовок.

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc, getDocs, updateDoc, collection, query, where } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /posts/{postId} {
      allow read: if resource.data.published == true
                  || request.auth.uid == resource.data.owner;
      allow create: if request.auth.uid == request.resource.data.owner;
      allow update: if request.auth.uid == resource.data.owner
                    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['title']);
    }
  }
}`, async db => {
  await setDoc(doc(db, 'posts/public'), { owner: 'ann', published: true, title: 'Hello' });
  await setDoc(doc(db, 'posts/draft'), { owner: 'ann', published: false, title: 'Draft' });
});

const ann = as('ann');
const bob = as('bob');

await attempt('who: bob reads public', () => getDoc(doc(bob, 'posts/public')));
await attempt('who: bob reads draft', () => getDoc(doc(bob, 'posts/draft')));
await attempt('who: ann reads draft', () => getDoc(doc(ann, 'posts/draft')));
await attempt('data: bob creates post as ann', () => setDoc(doc(bob, 'posts/fake'), { owner: 'ann', published: true }));
await attempt('data: bob creates own post', () => setDoc(doc(bob, 'posts/mine'), { owner: 'bob', published: false }));
await attempt('change: ann edits title', () => updateDoc(doc(ann, 'posts/draft'), { title: 'New' }));
await attempt('change: ann publishes', () => updateDoc(doc(ann, 'posts/draft'), { published: true }));
await attempt('query: bob lists all posts', () => getDocs(collection(bob, 'posts')));
await attempt('query: bob lists published', () => getDocs(query(collection(bob, 'posts'), where('published', '==', true))));
```

```text
ALLOW who: bob reads public
DENY  who: bob reads draft
ALLOW who: ann reads draft
DENY  data: bob creates post as ann
ALLOW data: bob creates own post
ALLOW change: ann edits title
DENY  change: ann publishes
DENY  query: bob lists all posts
ALLOW query: bob lists published
```

1. **Хто**: правило порівнює `request.auth.uid` з власником документа — Боб читає лише опублікований пост.
2. **Що записується**: `request.resource.data` — документ, яким він стане після запису; Боб не може створити пост від імені Ані.
3. **Що змінюється**: `diff().affectedKeys()` дозволяє лише заголовок; публікація через це правило заборонена навіть автору.
4. **Запит**: список усіх постів відхилено, бо в ньому могли б бути чернетки. Запит з `where('published', '==', true)` доводить правилам, що чернеток у результаті не буде.

## 2. Будова файлу правил

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() {
      return request.auth != null;
    }
    match /users/{userId} {
      allow read: if signedIn();
      allow write: if request.auth.uid == userId;
      match /private/{docId} {
        allow read, write: if request.auth.uid == userId;
      }
    }
  }
}
```

| Елемент | Що означає |
|---|---|
| `rules_version = '2'` | Сучасна версія: рекурсивні шаблони поводяться передбачувано, працюють групи колекцій. Писати завжди |
| `service cloud.firestore` | Правила Firestore; для Storage — `service firebase.storage` |
| `match /databases/{database}/documents` | Корінь документів будь-якої бази проєкту |
| `match /users/{userId}` | Документи колекції `users`; ID потрапляє у змінну `userId` |
| `match` усередині `match` | Шлях продовжує зовнішній: `/users/{userId}/private/{docId}` |
| `allow <операції>: if <умова>` | Дозвіл |
| `function` | Повторно використовувана умова |

Правила `match /users/{userId}` не діють на підколекцію `users/ann/private/x` — для неї потрібен власний `match`. Підколекції не успадковують правил батька.

### Операції

| Операція | Що охоплює |
|---|---|
| `read` | `get` + `list` |
| `get` | Читання одного документа: `getDoc`, слухач документа |
| `list` | Запити й слухачі запитів |
| `write` | `create` + `update` + `delete` |
| `create` | Запис у документ, якого немає |
| `update` | Запис у наявний документ |
| `delete` | Видалення |

`setDoc` на неіснуючий документ — `create`, на наявний — `update`. Окремі `get` і `list` дозволяють читати документ за прямим посиланням, але не перелічувати колекцію.

### Шаблони шляхів

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /single/{id} {
      allow read: if true;
    }
    match /deep/{rest=**} {
      allow read: if rest[0] != 'hidden';
    }
  }
}`);

const db = as('ann');
await attempt('single/a', () => getDoc(doc(db, 'single/a')));
await attempt('single/a/sub/b', () => getDoc(doc(db, 'single/a/sub/b')));
await attempt('deep/a', () => getDoc(doc(db, 'deep/a')));
await attempt('deep/a/b/c', () => getDoc(doc(db, 'deep/a/b/c')));
await attempt('deep/hidden', () => getDoc(doc(db, 'deep/hidden')));
await attempt('deep/hidden/b/c', () => getDoc(doc(db, 'deep/hidden/b/c')));
```

```text
ALLOW single/a
DENY  single/a/sub/b
ALLOW deep/a
ALLOW deep/a/b/c
DENY  deep/hidden
DENY  deep/hidden/b/c
```

- `{id}` — один сегмент.
- `{rest=**}` — будь-яка кількість сегментів (у версії 2 — нуль і більше); змінна має тип `path`, `rest[0]` — її перший сегмент.
- `match /{path=**}/comments/{id}` — усі колекції `comments` на будь-якій глибині; потрібне для `collectionGroup`.

## 3. `request` і `resource`

| Вираз | Що містить |
|---|---|
| `request.auth` | `null` для анонімного запиту; інакше `uid` і `token` |
| `request.auth.uid` | Ідентифікатор користувача |
| `request.auth.token` | Поля ID-токена: `email`, `email_verified`, `firebase.sign_in_provider`, custom claims |
| `request.time` | Час запиту на сервері (`timestamp`) |
| `request.method` | `get`, `list`, `create`, `update`, `delete` |
| `request.path` | Шлях документа |
| `request.query` | Для `list`: `limit`, `offset`, `orderBy` |
| `request.resource.data` | Документ **після** запису: старі поля + нові |
| `resource.data` | Документ **до** запису; `resource` — `null`, якщо документа немає |

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /items/{id} {
      allow create: if request.resource.data.price > 0;
      allow update: if request.resource.data.price > 0
                    && request.resource.data.price <= resource.data.price * 2;
    }
  }
}`, db => setDoc(doc(db, 'items/lamp'), { price: 10, name: 'Lamp' }));

const db = as('ann');
await attempt('create price 5', () => setDoc(doc(db, 'items/pen'), { price: 5 }));
await attempt('create price 0', () => setDoc(doc(db, 'items/free'), { price: 0 }));
await attempt('update name only', () => updateDoc(doc(db, 'items/lamp'), { name: 'Desk lamp' }));
await attempt('update price 15', () => updateDoc(doc(db, 'items/lamp'), { price: 15 }));
await attempt('update price 40', () => updateDoc(doc(db, 'items/lamp'), { price: 40 }));
```

```text
ALLOW create price 5
DENY  create price 0
ALLOW update name only
ALLOW update price 15
DENY  update price 40
```

`update name only` пройшов, хоча ціни в запиті немає: `request.resource.data` — це документ після злиття, у ньому лишилася стара ціна 10. Ціна 15 не більша за подвійні 10, а 40 — більша за подвійні 15.

## 4. Як поєднуються правила і що дає помилка

### Дозволи поєднуються через «або»

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /notes/{id} {
      allow read: if false;
    }
    match /{document=**} {
      allow read: if request.auth != null;
    }
  }
}`, db => setDoc(doc(db, 'notes/n1'), { text: 'secret' }));

await attempt('signed in reads notes/n1', () => getDoc(doc(as('ann'), 'notes/n1')));
await attempt('anonymous reads notes/n1', () => getDoc(doc(as(), 'notes/n1')));
```

```text
ALLOW signed in reads notes/n1
DENY  anonymous reads notes/n1
```

`allow read: if false` нічого не забороняє: заборон у правилах немає взагалі, є лише дозволи. Якщо будь-який `match`, що підходить під шлях, дає `true`, доступ відкрито. Тому широке `match /{document=**}` з дозволом — небезпечне: воно відкриває все, що не відкрито точніше. Розв'язок — не писати загальних дозволів, а для кожної колекції — свій `match`.

### Помилка обчислення — це відмова

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /docs/{id} {
      allow get: if resource.data.public == true || request.auth.uid == resource.data.owner;
    }
  }
}`, async db => {
  await setDoc(doc(db, 'docs/open'), { public: true, owner: 'ann' });
  await setDoc(doc(db, 'docs/closed'), { public: false, owner: 'ann' });
});

await attempt('anonymous gets open', () => getDoc(doc(as(), 'docs/open')));
await attempt('anonymous gets closed', () => getDoc(doc(as(), 'docs/closed')));
await attempt('ann gets missing', () => getDoc(doc(as('ann'), 'docs/missing')));
```

```text
ALLOW anonymous gets open
DENY  anonymous gets closed
DENY  ann gets missing
```

- Анонімний запит до `closed`: `request.auth` — `null`, звертання `request.auth.uid` — помилка, а права частина `||` — `false`. Помилка, що дійшла до результату, означає відмову.
- Відкритий документ анонім прочитав: ліва частина `true`. Оператори правил поглинають помилку, якщо результат визначено іншим операндом: `помилка || true` — `true`, `помилка && false` — `false`. В усіх інших випадках помилка — відмова.
- Неіснуючий документ: `resource` — `null`, `resource.data.public` — помилка, відмова. Якщо треба дозволити перевірку існування, умову пишуть так, щоб вона не торкалася `resource` для `null`: `resource == null || ...`.

## 5. Перевірка даних

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function validComment(data) {
      return data.keys().hasAll(['text', 'author', 'createdAt'])
          && data.keys().hasOnly(['text', 'author', 'createdAt', 'replyTo'])
          && data.text is string
          && data.text.size() > 0 && data.text.size() <= 280
          && data.author == request.auth.uid
          && data.createdAt == request.time
          && (!('replyTo' in data) || data.replyTo is string);
    }
    match /comments/{id} {
      allow create: if request.auth != null && validComment(request.resource.data);
    }
  }
}`);

const db = as('ann');
const base = { text: 'Nice post', author: 'ann', createdAt: serverTimestamp() };
await attempt('valid', () => setDoc(doc(db, 'comments/1'), base));
await attempt('with replyTo', () => setDoc(doc(db, 'comments/2'), { ...base, replyTo: 'c1' }));
await attempt('extra field', () => setDoc(doc(db, 'comments/3'), { ...base, likes: 1000 }));
await attempt('missing createdAt', () => setDoc(doc(db, 'comments/4'), { text: 'x', author: 'ann' }));
await attempt('client time', () => setDoc(doc(db, 'comments/5'), { ...base, createdAt: Timestamp.now() }));
await attempt('too long', () => setDoc(doc(db, 'comments/6'), { ...base, text: 'x'.repeat(281) }));
await attempt('wrong type', () => setDoc(doc(db, 'comments/7'), { ...base, text: 42 }));
await attempt('as someone else', () => setDoc(doc(db, 'comments/8'), { ...base, author: 'bob' }));
```

```text
ALLOW valid
ALLOW with replyTo
DENY  extra field
DENY  missing createdAt
DENY  client time
DENY  too long
DENY  wrong type
DENY  as someone else
```

| Перевірка | Вираз |
|---|---|
| Обов'язкові поля | `data.keys().hasAll(['a', 'b'])` |
| Лише дозволені поля | `data.keys().hasOnly(['a', 'b', 'c'])` |
| Тип | `data.a is string`, `is int`, `is float`, `is number`, `is bool`, `is timestamp`, `is list`, `is map`, `is path`, `is latlng` |
| Довжина | `data.a.size() <= 100` (рядки, списки, map) |
| Регулярний вираз | `data.slug.matches('^[a-z0-9-]+$')` |
| Час сервера | `data.createdAt == request.time` — приймає лише `serverTimestamp()` |
| Значення зі списку | `data.status in ['draft', 'published']` |
| Необов'язкове поле | `!('a' in data) \|\| data.a is string` |
| Поле map з типовим | `data.get('tags', []).size() <= 10` |

`hasOnly` — найважливіша з перевірок: без неї клієнт допише будь-яке поле — `role: 'admin'`, `verified: true`, `balance: 1000000`.

### Що змінилося при оновленні

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, updateDoc, increment } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /posts/{id} {
      function changed() {
        return request.resource.data.diff(resource.data).affectedKeys();
      }
      allow update: if
        (request.auth.uid == resource.data.owner && changed().hasOnly(['title', 'body']))
        || (changed().hasOnly(['likes']) && request.resource.data.likes == resource.data.likes + 1);
    }
  }
}`, db => setDoc(doc(db, 'posts/p1'), { owner: 'ann', title: 'T', body: 'B', likes: 0 }));

await attempt('owner edits body', () => updateDoc(doc(as('ann'), 'posts/p1'), { body: 'New' }));
await attempt('owner sets likes', () => updateDoc(doc(as('ann'), 'posts/p1'), { likes: 100 }));
await attempt('bob likes +1', () => updateDoc(doc(as('bob'), 'posts/p1'), { likes: increment(1) }));
await attempt('bob likes +5', () => updateDoc(doc(as('bob'), 'posts/p1'), { likes: increment(5) }));
await attempt('bob edits title', () => updateDoc(doc(as('bob'), 'posts/p1'), { title: 'Hacked' }));
```

```text
ALLOW owner edits body
DENY  owner sets likes
ALLOW bob likes +1
DENY  bob likes +5
DENY  bob edits title
```

`diff(old).affectedKeys()` — поля, що додано, видалено або змінено. Також є `addedKeys()`, `removedKeys()`, `changedKeys()`, `unchangedKeys()`. Без цієї перевірки правило «оновлювати може власник» дозволяє власнику змінити і `owner`, передавши документ іншому, і будь-які службові поля.

## 6. `get()` і `exists()`: перевірки за іншими документами

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc, updateDoc } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function member(teamId) {
      return exists(/databases/$(database)/documents/teams/$(teamId)/members/$(request.auth.uid));
    }
    function role(teamId) {
      return get(/databases/$(database)/documents/teams/$(teamId)/members/$(request.auth.uid)).data.role;
    }
    match /teams/{teamId}/docs/{docId} {
      allow read: if member(teamId);
      allow update: if role(teamId) in ['editor', 'owner'];
    }
  }
}`, async db => {
  await setDoc(doc(db, 'teams/red/members/ann'), { role: 'owner' });
  await setDoc(doc(db, 'teams/red/members/bob'), { role: 'viewer' });
  await setDoc(doc(db, 'teams/red/docs/plan'), { text: 'v1' });
});

await attempt('ann reads', () => getDoc(doc(as('ann'), 'teams/red/docs/plan')));
await attempt('bob reads', () => getDoc(doc(as('bob'), 'teams/red/docs/plan')));
await attempt('eve reads', () => getDoc(doc(as('eve'), 'teams/red/docs/plan')));
await attempt('ann updates', () => updateDoc(doc(as('ann'), 'teams/red/docs/plan'), { text: 'v2' }));
await attempt('bob updates', () => updateDoc(doc(as('bob'), 'teams/red/docs/plan'), { text: 'v3' }));
```

```text
ALLOW ann reads
ALLOW bob reads
DENY  eve reads
ALLOW ann updates
DENY  bob updates
```

- Шлях у `get` і `exists` — повний, з `$(змінна)` для підстановки.
- `get()` неіснуючого документа — помилка (відмова), `exists()` — `false`.
- Кожен `get`/`exists` — оплачуване читання. Межа — 10 викликів на запит одного документа і 20 на пакет, транзакцію або запит-список. Однакові виклики в межах запиту кешуються.
- `getAfter()` — документ у стані **після** поточного пакета чи транзакції: так правило перевіряє, що разом з постом створено й лічильник.

## 7. Ролі через custom claims

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /articles/{id} {
      allow delete: if request.auth.token.admin == true;
      allow update: if request.auth.token.get('role', '') == 'editor' && request.auth.token.email_verified == true;
    }
  }
}`, async db => {
  await setDoc(doc(db, 'articles/a1'), { title: 'One' });
  await setDoc(doc(db, 'articles/a2'), { title: 'Two' });
});

await attempt('admin deletes', () => deleteDoc(doc(as('root', { admin: true }), 'articles/a1')));
await attempt('user deletes', () => deleteDoc(doc(as('ann'), 'articles/a2')));
await attempt('editor, unverified', () => setDoc(doc(as('ed', { role: 'editor' }), 'articles/a2'), { title: 'X' }));
await attempt('editor, verified', () => setDoc(doc(as('ed', { role: 'editor', email_verified: true }), 'articles/a2'), { title: 'X' }));
```

```text
ALLOW admin deletes
DENY  user deletes
DENY  editor, unverified
ALLOW editor, verified
```

`request.auth.token.admin` для користувача без такого claim — помилка звертання до відсутнього поля; результат той самий — відмова. Безпечніше `request.auth.token.get('role', '')`. Claims ставить лише Admin SDK, тож підробити їх клієнт не може ([[03 Authentication|Authentication]]).

## 8. Правила — не фільтри

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDocs, collection, query, where, orderBy, limit, collectionGroup } from 'firebase/firestore';

const { as } = await rulesLab(`
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /orders/{id} {
      allow list: if request.auth.uid == resource.data.userId && request.query.limit <= 20;
    }
    match /{path=**}/reviews/{id} {
      allow list: if resource.data.visible == true;
    }
  }
}`, async db => {
  await setDoc(doc(db, 'orders/o1'), { userId: 'ann', total: 5 });
  await setDoc(doc(db, 'orders/o2'), { userId: 'bob', total: 9 });
  await setDoc(doc(db, 'products/lamp/reviews/r1'), { visible: true });
});

const ann = as('ann');
const orders = collection(ann, 'orders');
await attempt('all orders', () => getDocs(orders));
await attempt('own orders, no limit', () => getDocs(query(orders, where('userId', '==', 'ann'))));
await attempt('own orders, limit 10', () => getDocs(query(orders, where('userId', '==', 'ann'), limit(10))));
await attempt('own orders, limit 50', () => getDocs(query(orders, where('userId', '==', 'ann'), limit(50))));
await attempt('reviews group, visible', () => getDocs(query(collectionGroup(ann, 'reviews'), where('visible', '==', true))));
await attempt('reviews group, all', () => getDocs(collectionGroup(ann, 'reviews')));
```

```text
DENY  all orders
DENY  own orders, no limit
ALLOW own orders, limit 10
DENY  own orders, limit 50
ALLOW reviews group, visible
DENY  reviews group, all
```

Для `list` сервер не перевіряє кожен документ — він доводить, що **будь-який** документ, який поверне запит, задовольнить правило. Доказ будується з умов запиту: `where('userId', '==', 'ann')` гарантує `resource.data.userId == 'ann'`. Звідси правило: кожна умова на `resource.data` в `list` мусить мати відповідний фільтр у запиті. `request.query.limit` обмежує розмір сторінки, а без `limit` у запиті умова не виконується.

## 9. Типові дірки

| Дірка | Правило | Наслідок | Як виправити |
|---|---|---|---|
| Тестовий режим у продакшні | `allow read, write: if true` або `if request.time < timestamp.date(...)` | Будь-хто читає й стирає все | Правила для кожної колекції |
| «Достатньо увійти» | `allow write: if request.auth != null` | Будь-який користувач змінює чужі дані | Перевіряти власника |
| Без `hasOnly` | `allow update: if request.auth.uid == userId` на `users/{userId}` | Користувач ставить собі `role: 'admin'` | `hasOnly` / `affectedKeys` |
| Широкий `match` | `match /{document=**} { allow read: if request.auth != null }` | Відкриває все, включно з майбутніми колекціями | Без загальних дозволів |
| Власник з даних | `allow create: if request.resource.data.owner != null` | Створення від чужого імені | `== request.auth.uid` |
| Довіра до клієнтського часу | Поле `createdAt` без перевірки | Довільні дати, обхід обмежень за часом | `== request.time` |
| Ролі в документі користувача | `get(.../users/$(uid)).data.admin` без захисту поля `admin` | Користувач сам себе робить адміном | Ролі в claims або в колекції, закритій на запис |

Нові проєкти Firebase створюють правила, що забороняють усе або діють 30 днів у тестовому режимі. Консоль надсилає листи про небезпечні правила, але не виправляє їх.

## 10. Розгортання і межі

```bash
npx firebase deploy --only firestore:rules
```

| Що | Межа |
|---|---|
| Розмір файлу правил | 256 КБ |
| `get`/`exists` на запит одного документа | 10 |
| `get`/`exists` на пакет, транзакцію, список | 20 |
| Глибина виклику функцій | 20 |
| Вирази на запит | 1000 |
| Набуття чинності | До хвилини для нових запитів, до 10 хвилин для активних слухачів |

Admin SDK, консоль і REST з токеном сервісного акаунта правила обходять — правила захищають лише від клієнтських SDK.

## 11. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| `allow read: if false` у вужчому `match` закриває доступ | Заборон немає; будь-який дозвіл із тих, що підходять, відкриває |
| Правила батьківського документа діють на підколекції | Кожна підколекція потребує свого `match` (або `=**`) |
| Правила відфільтрують чужі документи з запиту | Запит з потенційно чужими документами відхиляється цілком |
| Помилка в умові ігнорується | Помилка — відмова, якщо її не поглинув інший операнд (`помилка \|\| true`, `помилка && false`) |
| `request.resource.data` — лише надіслані поля | Документ після запису, разом зі старими полями |
| `resource` завжди є | `null` для неіснуючого документа |
| `write` достатньо для перевірки створення | `create` і `update` мають різні `resource`; часто потрібні окремі правила |
| `get()` у правилах безкоштовний | Кожен — читання; межа 10 або 20 |
| Admin SDK теж перевіряється | Обходить правила |
| Валідація на клієнті замінює правила | Клієнт можна обійти будь-яким HTTP-клієнтом |
| Правила застосовуються миттєво | До хвилини, для слухачів — до 10 хвилин |

## 12. Шпаргалка

| Що | Як |
|---|---|
| Каркас | `rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { ... } }` |
| Колекція | `match /posts/{postId} { allow read: if ...; }` |
| Усе нижче | `match /docs/{rest=**}` |
| Група колекцій | `match /{path=**}/comments/{id}` |
| Увійшов | `request.auth != null` |
| Власник | `request.auth.uid == userId` / `== resource.data.owner` |
| Створення від себе | `request.resource.data.owner == request.auth.uid` |
| Поля | `keys().hasAll([...])`, `keys().hasOnly([...])` |
| Тип і розмір | `x is string && x.size() <= 100` |
| Змінені поля | `request.resource.data.diff(resource.data).affectedKeys().hasOnly([...])` |
| Час сервера | `data.createdAt == request.time` |
| Інший документ | `get(/databases/$(database)/documents/x/$(id)).data.f`, `exists(...)` |
| Після пакета | `getAfter(...)` |
| Роль | `request.auth.token.admin == true`, `token.get('role', '')` |
| Обмеження запиту | `request.query.limit <= 20` |
| Деплой | `npx firebase deploy --only firestore:rules` |

## Задачі для закріплення

Фрагменти — файли в `lab/`, `rules.mjs` — з розділу 1. Кожен фрагмент завантажує свої правила в окремий демо-проєкт. Відповідь — рядки `ALLOW` / `DENY`, що виведе скрипт.

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /news/{id} {
      allow read: if true;
    }
  }
}`);
await attempt('anon reads news', () => getDoc(doc(as(), 'news/a')));
await attempt('anon reads users', () => getDoc(doc(as(), 'users/a')));
```

**2.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}`);
await attempt('ann writes own', () => setDoc(doc(as('ann'), 'users/ann'), { n: 1 }));
await attempt('ann writes bob', () => setDoc(doc(as('ann'), 'users/bob'), { n: 1 }));
await attempt('anon reads ann', () => getDoc(doc(as(), 'users/ann')));
```

**3.** Чому правила, а не код застосунку, мають перевіряти власника документа?

**4.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read: if request.auth.uid == userId;
    }
  }
}`);
await attempt('ann reads users/ann', () => getDoc(doc(as('ann'), 'users/ann')));
await attempt('ann reads users/ann/notes/1', () => getDoc(doc(as('ann'), 'users/ann/notes/1')));
```

**5.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc, getDocs, collection } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /codes/{id} {
      allow get: if true;
    }
  }
}`);
await attempt('get one', () => getDoc(doc(as(), 'codes/abc')));
await attempt('list all', () => getDocs(collection(as(), 'codes')));
```

**6.** Для чого може знадобитися дозволити `get`, але заборонити `list`?

**7.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /logs/{id} {
      allow create: if request.auth != null;
    }
  }
}`, db => setDoc(doc(db, 'logs/old'), { v: 1 }));
const db = as('ann');
await attempt('create new', () => setDoc(doc(db, 'logs/new'), { v: 1 }));
await attempt('overwrite old', () => setDoc(doc(db, 'logs/old'), { v: 2 }));
await attempt('delete old', () => deleteDoc(doc(db, 'logs/old')));
```

**8.** Чим `request.resource` відрізняється від `resource`?

**9.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read: if request.auth != null;
    }
  }
}`);
await attempt('ann reads secrets/x', () => getDoc(doc(as('ann'), 'secrets/x')));
await attempt('ann reads a/b/c/d', () => getDoc(doc(as('ann'), 'a/b/c/d')));
await attempt('anon reads secrets/x', () => getDoc(doc(as(), 'secrets/x')));
```

**10.** Чому правило з задачі 9 небезпечне навіть для застосунку, де всі користувачі довірені?

### Рівень 2. Поєднання і помилки

**11.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /admin/{id} {
      allow read: if false;
    }
    match /{collection}/{id} {
      allow read: if true;
    }
  }
}`);
await attempt('read admin/x', () => getDoc(doc(as(), 'admin/x')));
```

**12.** Як переписати задачу 11, щоб `admin` справді був закритий, а інші колекції — відкриті?

**13.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /files/{id} {
      allow get: if request.auth.uid == resource.data.owner || resource.data.shared == true;
    }
  }
}`, db => setDoc(doc(db, 'files/f1'), { owner: 'ann', shared: true }));
await attempt('anon gets shared', () => getDoc(doc(as(), 'files/f1')));
```

**14.** Поясніть результат задачі 13: ліва частина для аноніма — помилка. Чому доступ все одно дали?

**15.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /files/{id} {
      allow get: if resource == null || resource.data.owner == request.auth.uid;
    }
  }
}`);
await attempt('ann gets missing', () => getDoc(doc(as('ann'), 'files/none')));
```

**16.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /profiles/{uid} {
      allow write: if request.auth.uid == uid;
    }
  }
}`, db => setDoc(doc(db, 'profiles/ann'), { name: 'Ann', role: 'user' }));
await attempt('ann becomes admin', () => setDoc(doc(as('ann'), 'profiles/ann'), { role: 'admin' }, { merge: true }));
```

**17.** Виправте правило з задачі 16 так, щоб `role` не можна було змінити.

**18.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /items/{id} {
      allow create: if request.resource.data.qty is int && request.resource.data.qty > 0;
    }
  }
}`);
const db = as('ann');
await attempt('qty 3', () => setDoc(doc(db, 'items/a'), { qty: 3 }));
await attempt('qty 2.5', () => setDoc(doc(db, 'items/b'), { qty: 2.5 }));
await attempt('qty "3"', () => setDoc(doc(db, 'items/c'), { qty: '3' }));
await attempt('no qty', () => setDoc(doc(db, 'items/d'), { name: 'x' }));
```

**19.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /slugs/{slug} {
      allow create: if slug.matches('^[a-z0-9-]{3,30}$');
    }
  }
}`);
const db = as('ann');
for (const id of ['my-post', 'My-Post', 'ab', 'post_1']) await attempt(id, () => setDoc(doc(db, 'slugs', id), { v: 1 }));
```

**20.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /a/{x}/{rest=**} {
      allow read: if x == 'open' || rest[0] == 'public';
    }
  }
}`);
await attempt('a/open/b/c', () => getDoc(doc(as(), 'a/open/b/c')));
await attempt('a/closed/public/c', () => getDoc(doc(as(), 'a/closed/public/c')));
await attempt('a/closed/b/c', () => getDoc(doc(as(), 'a/closed/b/c')));
```

### Рівень 3. Дані й зміни

**21.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /tasks/{id} {
      allow create: if request.resource.data.keys().hasOnly(['title', 'done'])
                    && request.resource.data.keys().hasAll(['title']);
    }
  }
}`);
const db = as('ann');
await attempt('title', () => setDoc(doc(db, 'tasks/1'), { title: 'A' }));
await attempt('title+done', () => setDoc(doc(db, 'tasks/2'), { title: 'A', done: false }));
await attempt('done only', () => setDoc(doc(db, 'tasks/3'), { done: true }));
await attempt('title+owner', () => setDoc(doc(db, 'tasks/4'), { title: 'A', owner: 'x' }));
```

**22.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /events/{id} {
      allow create: if request.resource.data.at == request.time;
    }
  }
}`);
const db = as('ann');
await attempt('serverTimestamp', () => setDoc(doc(db, 'events/1'), { at: serverTimestamp() }));
await attempt('new Date()', () => setDoc(doc(db, 'events/2'), { at: new Date() }));
```

**23.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, updateDoc, deleteField } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /p/{id} {
      allow update: if request.resource.data.diff(resource.data).affectedKeys().hasOnly(['bio']);
    }
  }
}`, db => setDoc(doc(db, 'p/1'), { bio: 'x', name: 'Ann', temp: 1 }));
const db = as('ann');
await attempt('change bio', () => updateDoc(doc(db, 'p/1'), { bio: 'y' }));
await attempt('same name', () => updateDoc(doc(db, 'p/1'), { name: 'Ann' }));
await attempt('delete temp', () => updateDoc(doc(db, 'p/1'), { temp: deleteField() }));
```

**24.** Чому `same name` у задачі 23 дозволено, хоча `name` немає в списку?

**25.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /events/{id} {
      allow update: if request.resource.data.diff(resource.data).affectedKeys().hasOnly(['attendees'])
                    && request.resource.data.attendees.size() == resource.data.attendees.size() + 1
                    && request.auth.uid in request.resource.data.attendees
                    && !(request.auth.uid in resource.data.attendees);
    }
  }
}`, db => setDoc(doc(db, 'events/e1'), { title: 'Meetup', attendees: ['ann'] }));
await attempt('bob joins', () => updateDoc(doc(as('bob'), 'events/e1'), { attendees: arrayUnion('bob') }));
await attempt('cat adds dan', () => updateDoc(doc(as('cat'), 'events/e1'), { attendees: arrayUnion('dan') }));
await attempt('ann joins again', () => updateDoc(doc(as('ann'), 'events/e1'), { attendees: arrayUnion('ann') }));
```

**26.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /orders/{id} {
      allow update: if resource.data.status == 'new' && request.resource.data.status in ['paid', 'cancelled']
                    || resource.data.status == 'paid' && request.resource.data.status == 'shipped';
    }
  }
}`, async db => {
  await setDoc(doc(db, 'orders/a'), { status: 'new' });
  await setDoc(doc(db, 'orders/b'), { status: 'shipped' });
});
const db = as('ann');
await attempt('new -> paid', () => updateDoc(doc(db, 'orders/a'), { status: 'paid' }));
await attempt('paid -> shipped', () => updateDoc(doc(db, 'orders/a'), { status: 'shipped' }));
await attempt('shipped -> new', () => updateDoc(doc(db, 'orders/b'), { status: 'new' }));
```

**27.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /posts/{id} {
      allow create: if request.resource.data.get('tags', []).size() <= 3;
    }
  }
}`);
const db = as('ann');
await attempt('no tags', () => setDoc(doc(db, 'posts/1'), { t: 'x' }));
await attempt('3 tags', () => setDoc(doc(db, 'posts/2'), { tags: ['a', 'b', 'c'] }));
await attempt('4 tags', () => setDoc(doc(db, 'posts/3'), { tags: ['a', 'b', 'c', 'd'] }));
```

**28.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /notes/{id} {
      allow write: if request.auth.uid == request.resource.data.owner;
    }
  }
}`, db => setDoc(doc(db, 'notes/n1'), { owner: 'ann' }));
await attempt('ann deletes own', () => deleteDoc(doc(as('ann'), 'notes/n1')));
```

**29.** Поясніть задачу 28 і перепишіть правило.

**30.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /reviews/{id} {
      allow create: if request.resource.data.rating is int
                    && request.resource.data.rating >= 1 && request.resource.data.rating <= 5
                    && id == request.auth.uid + '_' + request.resource.data.productId;
    }
  }
}`);
const db = as('ann');
await attempt('ann_lamp', () => setDoc(doc(db, 'reviews/ann_lamp'), { rating: 5, productId: 'lamp' }));
await attempt('bob_lamp', () => setDoc(doc(db, 'reviews/bob_lamp'), { rating: 5, productId: 'lamp' }));
await attempt('rating 6', () => setDoc(doc(db, 'reviews/ann_desk'), { rating: 6, productId: 'desk' }));
```

### Рівень 4. Інші документи, ролі, запити

**31.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /premium/{id} {
      allow read: if get(/databases/$(database)/documents/users/$(request.auth.uid)).data.plan == 'pro';
    }
  }
}`, async db => {
  await setDoc(doc(db, 'users/ann'), { plan: 'pro' });
  await setDoc(doc(db, 'users/bob'), { plan: 'free' });
});
await attempt('ann', () => getDoc(doc(as('ann'), 'premium/x')));
await attempt('bob', () => getDoc(doc(as('bob'), 'premium/x')));
await attempt('eve (no user doc)', () => getDoc(doc(as('eve'), 'premium/x')));
```

**32.** Яку дірку відкриває правило з задачі 31, якщо `users/{uid}` користувач може писати сам?

**33.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /rooms/{roomId}/messages/{id} {
      allow read: if exists(/databases/$(database)/documents/rooms/$(roomId)/members/$(request.auth.uid));
    }
  }
}`, db => setDoc(doc(db, 'rooms/r1/members/ann'), {}));
await attempt('ann', () => getDoc(doc(as('ann'), 'rooms/r1/messages/m1')));
await attempt('bob', () => getDoc(doc(as('bob'), 'rooms/r1/messages/m1')));
```

**34.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDocs, collection, query, where } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /tickets/{id} {
      allow list: if resource.data.assignee == request.auth.uid;
    }
  }
}`, async db => {
  await setDoc(doc(db, 'tickets/t1'), { assignee: 'ann', status: 'open' });
  await setDoc(doc(db, 'tickets/t2'), { assignee: 'ann', status: 'done' });
});
const t = collection(as('ann'), 'tickets');
await attempt('by status', () => getDocs(query(t, where('status', '==', 'open'))));
await attempt('by assignee', () => getDocs(query(t, where('assignee', '==', 'ann'))));
await attempt('by assignee+status', () => getDocs(query(t, where('assignee', '==', 'ann'), where('status', '==', 'open'))));
```

**35.** Чому `by status` у задачі 34 відхилено, хоча обидва квитки належать Ані?

**36.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /config/{id} {
      allow write: if request.auth.token.admin == true;
    }
  }
}`);
await attempt('admin', () => setDoc(doc(as('root', { admin: true }), 'config/app'), { v: 1 }));
await attempt('admin false', () => setDoc(doc(as('ann', { admin: false }), 'config/app'), { v: 2 }));
await attempt('no claim', () => setDoc(doc(as('bob'), 'config/app'), { v: 3 }));
await attempt('anonymous', () => setDoc(doc(as(), 'config/app'), { v: 4 }));
```

**37.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDocs, collection, query, where, limit, orderBy } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /feed/{id} {
      allow list: if request.query.limit <= 10;
    }
  }
}`, db => setDoc(doc(db, 'feed/a'), { t: 1 }));
const f = collection(as('ann'), 'feed');
await attempt('limit 10', () => getDocs(query(f, limit(10))));
await attempt('limit 11', () => getDocs(query(f, limit(11))));
await attempt('no limit', () => getDocs(f));
```

**38.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDocs, collectionGroup, query, where } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /posts/{postId}/comments/{id} {
      allow read: if true;
    }
  }
}`, db => setDoc(doc(db, 'posts/p1/comments/c1'), { author: 'ann' }));
await attempt('collectionGroup comments', () => getDocs(query(collectionGroup(as('ann'), 'comments'), where('author', '==', 'ann'))));
```

**39.** Виправте правило з задачі 38, щоб запит до групи колекцій проходив.

**40.** Що виведе скрипт?

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, writeBatch } from 'firebase/firestore';
const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /posts/{id} {
      allow create: if getAfter(/databases/$(database)/documents/stats/$(id)).data.views == 0;
    }
    match /stats/{id} {
      allow create: if true;
    }
  }
}`);
const db = as('ann');
const ok = writeBatch(db);
ok.set(doc(db, 'posts/p1'), { title: 'A' });
ok.set(doc(db, 'stats/p1'), { views: 0 });
await attempt('post with stats', () => ok.commit());
await attempt('post alone', () => setDoc(doc(db, 'posts/p2'), { title: 'B' }));
```

### Рівень 5. Практика

**41.** Напишіть правила для `users/{uid}`: читати — будь-хто з тих, хто увійшов; створювати — лише себе, з полями `name` (рядок 1–50) і `createdAt == request.time`; оновлювати — лише себе і лише `name`, `bio` (до 500); видаляти — ніхто. Перевірте шістьма спробами.

**42.** Напишіть правила для чату `rooms/{roomId}/messages/{msgId}`: читати й писати — лише учасники з `rooms/{roomId}.members` (масив `uid`), повідомлення — `text` до 1000 символів, `author == uid`, `sentAt == request.time`, редагувати — лише автору протягом 5 хвилин.

**43.** Напишіть правила, за якими лайк `likes/{uid}_{postId}` може створити й видалити лише користувач, чий `uid` стоїть у префіксі ID.

**44.** Напишіть правила для «замовлення лише сервером»: клієнт читає свої `orders` (з фільтром), не може їх ні створювати, ні змінювати. Перевірте, що Admin-подібний контекст (`withSecurityRulesDisabled`) пише.

**45.** Знайдіть і виправте дірки в правилах:

```text
match /users/{uid} {
  allow read, write: if request.auth != null;
}
match /posts/{id} {
  allow create: if request.auth != null;
  allow update, delete: if request.auth.uid == resource.data.author;
}
```

**46.** Напишіть функцію правил `isOwner()`, `isAdmin()`, `validPost(data)` і зберіть з них правило постів з ролями: автор редагує свої, адмін — будь-які.

**47.** Напишіть правило, що обмежує створення не частіше одного документа на хвилину на користувача через документ `rate/{uid}` з полем `last`, який оновлюється в тому ж пакеті.

**48.** Чим відрізняються ролі в custom claims і ролі в документі Firestore з погляду правил: вартість, швидкість зміни, безпека?

**49.** Напишіть правила для документа, що можуть читати лише користувачі з підтвердженою поштою на домені `example.com`.

**50.** Опишіть процес зміни правил у команді: де вони зберігаються, як перевіряються перед деплоєм, як відкотити.

### Відповіді

**1.**

```text
ALLOW anon reads news
DENY  anon reads users
```

Колекції без `match` закриті: дозволу немає.

**2.**

```text
ALLOW ann writes own
DENY  ann writes bob
DENY  anon reads ann
```

**3.** Код застосунку виконується в браузері зловмисника: його можна змінити або обійти, надіславши запит напряму до API Firestore з тим самим конфігом. Правила виконує сервер, і їх обійти неможливо.

**4.**

```text
ALLOW ann reads users/ann
DENY  ann reads users/ann/notes/1
```

**5.**

```text
ALLOW get one
DENY  list all
```

**6.** Для «секретних посилань»: документ можна прочитати, знаючи його довгий випадковий ID (запрошення, код доступу, публічний профіль за посиланням), але не можна перелічити всі документи колекції й дізнатися чужі ID.

**7.**

```text
ALLOW create new
DENY  overwrite old
DENY  delete old
```

`setDoc` на наявний документ — `update`, а дозволено лише `create`.

**8.** `resource` — документ у базі до операції (або `null`). `request.resource` — документ, яким він стане після запису (для `create`/`update`): старі поля плюс змінені.

**9.**

```text
ALLOW ann reads secrets/x
ALLOW ann reads a/b/c/d
DENY  anon reads secrets/x
```

**10.** Воно відкриває кожну колекцію, включно з майбутніми, і дозволяє читати чужі дані будь-кому, хто зареєструвався, — а зареєструватися може будь-хто. Будь-яка нова колекція з чутливими даними відразу виявиться відкритою.

**11.**

```text
ALLOW read admin/x
```

**12.** Не писати загального дозволу, а виключити `admin` умовою: `match /{collection}/{id} { allow read: if collection != 'admin'; }`, або перелічити відкриті колекції окремими `match`.

**13.**

```text
ALLOW anon gets shared
```

**14.** Для аноніма `request.auth` — `null`, і `request.auth.uid` — помилка. Але права частина `resource.data.shared == true` дала `true`, а `помилка || true` у правилах — `true`. Якби файл не був спільним, вийшло б `помилка || false` — відмова. Покладатися на це поглинання не варто: явне `request.auth != null && ...` читається однозначно.

**15.**

```text
ALLOW ann gets missing
```

**16.**

```text
ALLOW ann becomes admin
```

**17.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /profiles/{uid} {
      allow update: if request.auth.uid == uid
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role']);
    }
  }
}`, db => setDoc(doc(db, 'profiles/ann'), { name: 'Ann', role: 'user' }));
await attempt('ann becomes admin', () => setDoc(doc(as('ann'), 'profiles/ann'), { role: 'admin' }, { merge: true }));
await attempt('ann renames', () => setDoc(doc(as('ann'), 'profiles/ann'), { name: 'Anna' }, { merge: true }));
```

```text
DENY  ann becomes admin
ALLOW ann renames
```

Створення профілю (`create`) потребує окремого правила з `hasOnly` без `role`.

**18.**

```text
ALLOW qty 3
DENY  qty 2.5
DENY  qty "3"
DENY  no qty
```

`no qty`: звертання до відсутнього поля — помилка, відмова.

**19.**

```text
ALLOW my-post
DENY  My-Post
DENY  ab
DENY  post_1
```

**20.**

```text
ALLOW a/open/b/c
ALLOW a/closed/public/c
DENY  a/closed/b/c
```

**21.**

```text
ALLOW title
ALLOW title+done
DENY  done only
DENY  title+owner
```

**22.**

```text
ALLOW serverTimestamp
DENY  new Date()
```

**23.**

```text
ALLOW change bio
ALLOW same name
DENY  delete temp
```

**24.** `affectedKeys` порівнює значення: запис того самого значення не змінює поле, тож воно не потрапляє в список змінених.

**25.**

```text
ALLOW bob joins
DENY  cat adds dan
DENY  ann joins again
```

**26.**

```text
ALLOW new -> paid
ALLOW paid -> shipped
DENY  shipped -> new
```

Оператор `&&` сильніший за `||`, тож умова — дві гілки дозволених переходів.

**27.**

```text
ALLOW no tags
ALLOW 3 tags
DENY  4 tags
```

**28.**

```text
DENY  ann deletes own
```

**29.** Для `delete` `request.resource` — `null`, і `request.resource.data.owner` — помилка. Правило `write` змішує операції з різним станом; краще окремо:

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /notes/{id} {
      allow create: if request.auth.uid == request.resource.data.owner;
      allow update: if request.auth.uid == resource.data.owner && request.resource.data.owner == resource.data.owner;
      allow delete: if request.auth.uid == resource.data.owner;
    }
  }
}`, db => setDoc(doc(db, 'notes/n1'), { owner: 'ann' }));
await attempt('bob deletes', () => deleteDoc(doc(as('bob'), 'notes/n1')));
await attempt('ann deletes own', () => deleteDoc(doc(as('ann'), 'notes/n1')));
```

```text
DENY  bob deletes
ALLOW ann deletes own
```

**30.**

```text
ALLOW ann_lamp
DENY  bob_lamp
DENY  rating 6
```

**31.**

```text
ALLOW ann
DENY  bob
DENY  eve (no user doc)
```

`get` неіснуючого документа — помилка, тож Ева без профілю отримала відмову, а не виняток у правилах.

**32.** Користувач запише собі `plan: 'pro'` і отримає платний вміст. Поле `plan` має бути закрите для запису клієнтом (`hasOnly`/`affectedKeys` без `plan`), а ставити його — лише сервер після оплати. Або тримати план у custom claims.

**33.**

```text
ALLOW ann
DENY  bob
```

**34.**

```text
DENY  by status
ALLOW by assignee
ALLOW by assignee+status
```

**35.** Для `list` сервер не дивиться на конкретні документи — він перевіряє, чи гарантує запит виконання правила. Фільтр за `status` нічого не каже про `assignee`, тож запит теоретично міг би повернути чужі квитки. Потрібен фільтр `where('assignee', '==', uid)`.

**36.**

```text
ALLOW admin
DENY  admin false
DENY  no claim
DENY  anonymous
```

**37.**

```text
ALLOW limit 10
DENY  limit 11
DENY  no limit
```

**38.**

```text
DENY  collectionGroup comments
```

**39.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDocs, collectionGroup, query, where } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{path=**}/comments/{id} {
      allow read: if true;
    }
  }
}`, db => setDoc(doc(db, 'posts/p1/comments/c1'), { author: 'ann' }));
await attempt('collectionGroup comments', () => getDocs(query(collectionGroup(as('ann'), 'comments'), where('author', '==', 'ann'))));
```

```text
ALLOW collectionGroup comments
```

**40.**

```text
ALLOW post with stats
DENY  post alone
```

**41.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      function validName(n) { return n is string && n.size() >= 1 && n.size() <= 50; }
      allow read: if request.auth != null;
      allow create: if request.auth.uid == uid
                    && request.resource.data.keys().hasOnly(['name', 'createdAt'])
                    && validName(request.resource.data.name)
                    && request.resource.data.createdAt == request.time;
      allow update: if request.auth.uid == uid
                    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['name', 'bio'])
                    && validName(request.resource.data.name)
                    && request.resource.data.get('bio', '').size() <= 500;
    }
  }
}`);

const ann = as('ann');
await attempt('create self', () => setDoc(doc(ann, 'users/ann'), { name: 'Ann', createdAt: serverTimestamp() }));
await attempt('create other', () => setDoc(doc(ann, 'users/bob'), { name: 'Bob', createdAt: serverTimestamp() }));
await attempt('anon reads', () => getDoc(doc(as(), 'users/ann')));
await attempt('update bio', () => updateDoc(doc(ann, 'users/ann'), { bio: 'Hi' }));
await attempt('update createdAt', () => updateDoc(doc(ann, 'users/ann'), { createdAt: serverTimestamp() }));
await attempt('delete self', () => deleteDoc(doc(ann, 'users/ann')));
```

```text
ALLOW create self
DENY  create other
DENY  anon reads
ALLOW update bio
DENY  update createdAt
DENY  delete self
```

**42.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDoc, updateDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /rooms/{roomId}/messages/{msgId} {
      function isMember() {
        return request.auth.uid in get(/databases/$(database)/documents/rooms/$(roomId)).data.members;
      }
      allow read: if isMember();
      allow create: if isMember()
                    && request.resource.data.keys().hasOnly(['text', 'author', 'sentAt'])
                    && request.resource.data.text is string
                    && request.resource.data.text.size() <= 1000
                    && request.resource.data.author == request.auth.uid
                    && request.resource.data.sentAt == request.time;
      allow update: if resource.data.author == request.auth.uid
                    && request.time < resource.data.sentAt + duration.value(5, 'm')
                    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['text'])
                    && request.resource.data.text.size() <= 1000;
    }
  }
}`, async db => {
  await setDoc(doc(db, 'rooms/r1'), { members: ['ann', 'bob'] });
  await setDoc(doc(db, 'rooms/r1/messages/old'), { text: 'old', author: 'ann', sentAt: Timestamp.fromMillis(0) });
});

const ann = as('ann');
await attempt('ann sends', () => setDoc(doc(ann, 'rooms/r1/messages/m1'), { text: 'Hi', author: 'ann', sentAt: serverTimestamp() }));
await attempt('eve reads', () => getDoc(doc(as('eve'), 'rooms/r1/messages/m1')));
await attempt('bob reads', () => getDoc(doc(as('bob'), 'rooms/r1/messages/m1')));
await attempt('ann edits fresh', () => updateDoc(doc(ann, 'rooms/r1/messages/m1'), { text: 'Hi!' }));
await attempt('bob edits ann', () => updateDoc(doc(as('bob'), 'rooms/r1/messages/m1'), { text: 'x' }));
await attempt('ann edits old', () => updateDoc(doc(ann, 'rooms/r1/messages/old'), { text: 'x' }));
```

```text
ALLOW ann sends
DENY  eve reads
ALLOW bob reads
ALLOW ann edits fresh
DENY  bob edits ann
DENY  ann edits old
```

**43.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /likes/{likeId} {
      function mine(id) { return id.split('_')[0] == request.auth.uid; }
      allow create: if mine(likeId)
                    && request.resource.data.keys().hasOnly(['postId'])
                    && likeId == request.auth.uid + '_' + request.resource.data.postId;
      allow delete: if mine(likeId);
    }
  }
}`, db => setDoc(doc(db, 'likes/bob_p1'), { postId: 'p1' }));

await attempt('ann likes p1', () => setDoc(doc(as('ann'), 'likes/ann_p1'), { postId: 'p1' }));
await attempt('ann fakes bob', () => setDoc(doc(as('ann'), 'likes/bob_p2'), { postId: 'p2' }));
await attempt('ann wrong post', () => setDoc(doc(as('ann'), 'likes/ann_p3'), { postId: 'p9' }));
await attempt('ann unlikes bob', () => deleteDoc(doc(as('ann'), 'likes/bob_p1')));
await attempt('bob unlikes', () => deleteDoc(doc(as('bob'), 'likes/bob_p1')));
```

```text
ALLOW ann likes p1
DENY  ann fakes bob
DENY  ann wrong post
DENY  ann unlikes bob
ALLOW bob unlikes
```

**44.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, getDocs, updateDoc, collection, query, where } from 'firebase/firestore';

const { env, as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /orders/{id} {
      allow read: if request.auth.uid == resource.data.userId;
    }
  }
}`);

await attempt('server writes', () => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'orders/o1'), { userId: 'ann', total: 5 })));
const ann = as('ann');
await attempt('ann lists own', () => getDocs(query(collection(ann, 'orders'), where('userId', '==', 'ann'))));
await attempt('ann creates', () => setDoc(doc(ann, 'orders/o2'), { userId: 'ann', total: 0 }));
await attempt('ann edits total', () => updateDoc(doc(ann, 'orders/o1'), { total: 0 }));
```

```text
ALLOW server writes
ALLOW ann lists own
DENY  ann creates
DENY  ann edits total
```

**45.** `users`: будь-хто з тих, хто увійшов, читає й переписує будь-який профіль — потрібно `request.auth.uid == uid` на запис і `hasOnly` для полів. `posts`: створити можна з будь-яким `author` (від чужого імені) — потрібно `request.resource.data.author == request.auth.uid`; `update` не заборонює змінити `author` — потрібно `request.resource.data.author == resource.data.author` або `affectedKeys().hasOnly([...])`; немає перевірки полів і типів при створенні.

**46.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAdmin() { return request.auth != null && request.auth.token.get('admin', false) == true; }
    match /posts/{id} {
      function isOwner() { return request.auth != null && request.auth.uid == resource.data.author; }
      function validPost(data) {
        return data.keys().hasOnly(['title', 'body', 'author'])
            && data.title is string && data.title.size() <= 120
            && data.body is string;
      }
      allow create: if request.auth != null
                    && request.resource.data.author == request.auth.uid
                    && validPost(request.resource.data);
      allow update: if (isOwner() || isAdmin())
                    && request.resource.data.author == resource.data.author
                    && validPost(request.resource.data);
    }
  }
}`, db => setDoc(doc(db, 'posts/p1'), { title: 'T', body: 'B', author: 'ann' }));

await attempt('owner edits', () => updateDoc(doc(as('ann'), 'posts/p1'), { body: 'New' }));
await attempt('stranger edits', () => updateDoc(doc(as('bob'), 'posts/p1'), { body: 'x' }));
await attempt('admin edits', () => updateDoc(doc(as('root', { admin: true }), 'posts/p1'), { title: 'Fixed' }));
await attempt('admin steals', () => updateDoc(doc(as('root', { admin: true }), 'posts/p1'), { author: 'root' }));
```

```text
ALLOW owner edits
DENY  stranger edits
ALLOW admin edits
DENY  admin steals
```

**47.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, writeBatch, serverTimestamp, Timestamp, setDoc } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /posts/{id} {
      allow create: if getAfter(/databases/$(database)/documents/rate/$(request.auth.uid)).data.last == request.time;
    }
    match /rate/{uid} {
      allow create: if request.auth.uid == uid && request.resource.data.last == request.time;
      allow update: if request.auth.uid == uid
                    && request.resource.data.last == request.time
                    && request.time > resource.data.last + duration.value(1, 'm');
    }
  }
}`, db => setDoc(doc(db, 'rate/bob'), { last: Timestamp.fromMillis(0) }));

async function post(db, uid, id) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'rate', uid), { last: serverTimestamp() });
  batch.set(doc(db, 'posts', id), { text: id });
  await batch.commit();
}

await attempt('ann first post', () => post(as('ann'), 'ann', 'a1'));
await attempt('ann second post', () => post(as('ann'), 'ann', 'a2'));
await attempt('bob after long pause', () => post(as('bob'), 'bob', 'b1'));
```

```text
ALLOW ann first post
DENY  ann second post
ALLOW bob after long pause
```

**48.** Claims: перевірка безкоштовна (в токені), не рахується в межу `get`; змінює лише сервер — безпечно; але до клієнта доходить лише з оновленням токена (до години) і обмежене 1000 байтами — для грубих ролей. Документ: кожна перевірка — оплачуване читання й один з 10/20 викликів; зміна діє миттєво; підходить для ролей на рівні ресурсу (учасник команди, редактор розділу); документ ролей мусить бути закритий для запису клієнтом.

**49.**

```js
import { rulesLab, attempt } from './rules.mjs';
import { doc, getDoc } from 'firebase/firestore';

const { as } = await rulesLab(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /internal/{id} {
      allow read: if request.auth != null
                  && request.auth.token.email_verified == true
                  && request.auth.token.email.matches('.*@example[.]com$');
    }
  }
}`);

await attempt('verified staff', () => getDoc(doc(as('a', { email: 'ann@example.com', email_verified: true }), 'internal/x')));
await attempt('unverified staff', () => getDoc(doc(as('b', { email: 'bob@example.com', email_verified: false }), 'internal/x')));
await attempt('lookalike domain', () => getDoc(doc(as('c', { email: 'cat@example.com.evil.io', email_verified: true }), 'internal/x')));
await attempt('no email', () => getDoc(doc(as('d'), 'internal/x')));
```

```text
ALLOW verified staff
DENY  unverified staff
DENY  lookalike domain
DENY  no email
```

Крапка в регулярному виразі екранована через `[.]`, а `$` не дає пройти домену-підробці.

**50.** Правила лежать у репозиторії (`firestore.rules`), а не редагуються в консолі. Кожна зміна йде через pull request з тестами на емуляторі ([[09 Тестування правил|09]]), CI запускає `emulators:exec "npm test"`. Деплой — `firebase deploy --only firestore:rules` з CI після злиття, спершу на staging-проєкт. Відкат — повторний деплой попередньої версії файлу з git; консоль також зберігає історію випусків правил, з якої можна повернути попередню.
