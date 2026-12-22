# Cloud Storage

Cloud Storage for Firebase — сховище файлів: зображення, відео, документи, резервні копії. Під капотом це бакет Google Cloud Storage, а Firebase додає клієнтський SDK з відновлюваним завантаженням, правила безпеки за користувачем і посилання для завантаження. Нотатка пояснює посилання й шляхи, завантаження на сервер (`uploadBytes`, `uploadString`, відновлюване завантаження з прогресом), отримання файлів і посилань, метадані, перелік і видалення, правила безпеки з перевіркою розміру й типу та зверненням до Firestore, роботу з Admin SDK, підписані посилання і типові схеми: аватари, приватні файли, обробка після завантаження.

Пов'язані нотатки: [[03 Authentication|Authentication]], [[08 Security Rules|Security Rules]], [[09 Тестування правил|Тестування правил]], [[12 Cloud Functions|Cloud Functions]], [[15 Моделювання даних і вартість|Моделювання даних і вартість]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти Cloud Storage

### Cloud Storage — словник «шлях → байти»

Тек насправді немає: бакет зберігає об'єкти з іменами на кшталт `users/ann/avatar.png`. Скісні риски в імені — лише домовленість, яку SDK показує як теки (`prefixes`). Кожен об'єкт — байти плюс метадані: тип, розмір, власні поля.

### Cloud Storage — файли поруч із базою

Файли не кладуть у Firestore: документ має межу в 1 МіБ і платиться за читання цілком. У базі зберігають шлях або посилання на файл, а сам файл — у Storage. Документ «пост» містить `imagePath: 'posts/p1/cover.jpg'`.

### Cloud Storage — сервер з правилами на кожен файл

Клієнт завантажує й читає файли напряму, без власного бекенда. Що можна завантажити, хто може читати — вирішують правила Storage: ті самі принципи, що в [[08 Security Rules|Security Rules]] Firestore, плюс перевірки розміру й типу файлу.

### Ключовий приклад чотирма способами

Аватар користувача.

```js
import { storage } from './client.mjs';
import { ref, uploadBytes, getDownloadURL, getMetadata } from 'firebase/storage';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
const avatar = ref(storage, 'users/ann/avatar.png');
const result = await uploadBytes(avatar, png, { contentType: 'image/png', customMetadata: { uploadedBy: 'ann' } });
console.log(result.metadata.fullPath, result.metadata.size, result.metadata.contentType);

const url = await getDownloadURL(avatar);
console.log(url.replace(/token=[\w-]+/, 'token=<token>'));
const meta = await getMetadata(avatar);
console.log(meta.customMetadata);
```

```text
users/ann/avatar.png 8 image/png
http://127.0.0.1:9199/v0/b/demo-lab.appspot.com/o/users%2Fann%2Favatar.png?alt=media&token=<token>
{ uploadedBy: 'ann' }
```

1. **Словник**: ключ `users/ann/avatar.png`, значення — 8 байтів із типом `image/png`.
2. **Поруч із базою**: у профілі зберігають `users/ann/avatar.png` або посилання, а не байти.
3. **Правила**: хто може писати в `users/ann/` і які файли там дозволені — вирішують правила Storage (розділ 6).
4. **Посилання**: `getDownloadURL` дає адресу з токеном, за якою файл відкривається будь-ким, хто має посилання, — без перевірки правил.

## 2. Посилання і шляхи

```js
import { storage } from './client.mjs';
import { ref } from 'firebase/storage';

const r = ref(storage, 'users/ann/photos/cat.jpg');
console.log(r.fullPath, '|', r.name, '|', r.parent.fullPath, '|', r.root.fullPath === '', '|', r.bucket);
console.log(ref(r.parent, 'dog.jpg').fullPath);
console.log(ref(storage, 'gs://demo-lab.appspot.com/a/b.txt').fullPath);
console.log(r.toString());
```

```text
users/ann/photos/cat.jpg | cat.jpg | users/ann/photos | true | demo-lab.appspot.com
users/ann/photos/dog.jpg
a/b.txt
gs://demo-lab.appspot.com/users/ann/photos/cat.jpg
```

| Властивість | Значення |
|---|---|
| `fullPath` | Повний шлях об'єкта в бакеті |
| `name` | Остання частина шляху |
| `parent`, `root` | Посилання на «теку» вище і корінь бакета |
| `bucket` | Ім'я бакета |
| `ref(parentRef, 'child')` | Дочірнє посилання |
| `ref(storage, 'gs://bucket/path')` | Посилання з `gs://`-адреси |

Створення посилання нічого не завантажує й не перевіряє існування — це лише адреса.

## 3. Завантаження на сервер

```js
import { storage } from './client.mjs';
import { ref, uploadBytes, uploadString, uploadBytesResumable, getBytes } from 'firebase/storage';

await uploadString(ref(storage, 'notes/raw.txt'), 'hello', 'raw', { contentType: 'text/plain' });
await uploadString(ref(storage, 'notes/b64.txt'), btoa('hi from base64'), 'base64');
await uploadString(ref(storage, 'notes/data.txt'), 'data:text/plain;base64,' + btoa('data url'), 'data_url');
const plain = await uploadBytes(ref(storage, 'notes/bin'), new Uint8Array([1, 2, 3]));
console.log(plain.metadata.contentType);

for (const name of ['raw.txt', 'b64.txt', 'data.txt']) {
  console.log(name, new TextDecoder().decode(await getBytes(ref(storage, `notes/${name}`))));
}

const task = uploadBytesResumable(ref(storage, 'videos/clip.bin'), new Uint8Array(700 * 1024), { contentType: 'video/mp4' });
const progress = [];
task.on('state_changed', snap => progress.push(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)));
const done = await task;
console.log(progress.join(' -> '), done.metadata.size);
```

```text
application/octet-stream
raw.txt hello
b64.txt hi from base64
data.txt data url
0 -> 37 -> 100 716800
```

| Функція | Коли |
|---|---|
| `uploadBytes(ref, data, meta?)` | `Blob`, `File`, `Uint8Array`, `ArrayBuffer`; один запит |
| `uploadString(ref, s, format, meta?)` | Рядок у форматі `raw`, `base64`, `base64url`, `data_url` |
| `uploadBytesResumable(ref, data, meta?)` | Великі файли: частинами, з прогресом, паузою й відновленням |

- Без `contentType` у метаданих тип визначається з `File`/`Blob` або стає `application/octet-stream`. Браузер віддаватиме такий файл як завантаження, а не показуватиме зображення, — тип краще задавати явно.
- Завантаження за тим самим шляхом **перезаписує** об'єкт. Для незмінних файлів у шлях додають унікальний ID.
- `uploadBytesResumable` повертає `UploadTask`: подія `state_changed` з `bytesTransferred`, `totalBytes`, `state`; методи `pause()`, `resume()`, `cancel()`; сам task — проміс.

```js
import { storage } from './client.mjs';
import { ref, uploadBytesResumable } from 'firebase/storage';

const task = uploadBytesResumable(ref(storage, 'videos/cancelled.bin'), new Uint8Array(2 * 1024 * 1024));
task.on('state_changed', () => task.cancel());
try {
  await task;
} catch (e) {
  console.log(e.code);
}
```

```text
storage/canceled
```

## 4. Читання: посилання й байти

```js
import { storage } from './client.mjs';
import { ref, uploadString, getDownloadURL, getBytes } from 'firebase/storage';

const r = ref(storage, 'public/hello.txt');
await uploadString(r, 'Hello, Storage', 'raw', { contentType: 'text/plain' });

const url = await getDownloadURL(r);
const viaFetch = await fetch(url).then(res => res.text());
const bytes = await getBytes(r);
console.log(viaFetch, '|', bytes.byteLength);

const limited = await getBytes(r, 5);
console.log(new TextDecoder().decode(limited));
```

```text
Hello, Storage | 14
Hello
```

| Спосіб | Що дає | Правила |
|---|---|---|
| `getDownloadURL(ref)` | Постійне посилання з токеном доступу | Перевіряються лише при отриманні посилання |
| `getBytes(ref, max?)` | `ArrayBuffer` | Перевіряються при кожному читанні |
| `getBlob(ref)` | `Blob`; лише в браузері, у Node кидає помилку | Перевіряються |
| `getStream(ref)` | Потік (Node) | Перевіряються |

Посилання з `getDownloadURL` — «ключ від дверей»: будь-хто з посиланням читає файл без входу, навіть після зміни правил. Токен можна відкликати лише в консолі або через Admin SDK (зміною `firebaseStorageDownloadTokens`). Для приватних файлів посилання не поширюють, а читають через `getBytes` з перевіркою правил або видають короткі підписані посилання з сервера.

## 5. Метадані, перелік, видалення

```js
import { storage } from './client.mjs';
import { ref, uploadString, updateMetadata, getMetadata, list, listAll, deleteObject } from 'firebase/storage';

for (const name of ['a.txt', 'b.txt', 'c.txt', 'sub/d.txt', 'sub/deep/e.txt']) {
  await uploadString(ref(storage, `docs/${name}`), name);
}

const meta = await updateMetadata(ref(storage, 'docs/a.txt'), {
  contentType: 'text/plain',
  cacheControl: 'public, max-age=3600',
  customMetadata: { owner: 'ann', reviewed: 'true' },
});
console.log(meta.contentType, '|', meta.cacheControl, '|', JSON.stringify(meta.customMetadata));
const cleared = await updateMetadata(ref(storage, 'docs/a.txt'), { customMetadata: { reviewed: null } });
console.log(JSON.stringify(cleared.customMetadata));

const all = await listAll(ref(storage, 'docs'));
console.log('items:', all.items.map(i => i.name).join(','), '| prefixes:', all.prefixes.map(p => p.fullPath).join(','));

const first = await list(ref(storage, 'docs'), { maxResults: 2 });
const second = await list(ref(storage, 'docs'), { maxResults: 2, pageToken: first.nextPageToken });
console.log(first.items.map(i => i.name).join(','), '|', second.items.map(i => i.name).join(','), '|', second.nextPageToken === undefined);

await deleteObject(ref(storage, 'docs/b.txt'));
try {
  await getMetadata(ref(storage, 'docs/b.txt'));
} catch (e) {
  console.log(e.code);
}
```

```text
text/plain | public, max-age=3600 | {"owner":"ann","reviewed":"true"}
{"owner":"ann"}
items: a.txt,b.txt,c.txt | prefixes: docs/sub
a.txt,b.txt | c.txt | true
storage/object-not-found
```

- **Метадані**: `contentType`, `cacheControl`, `contentDisposition`, `contentEncoding`, `contentLanguage` і `customMetadata` — рядкові пари ключ-значення. Значення `null` видаляє ключ. `size`, `timeCreated`, `updated`, `md5Hash` — лише для читання.
- **`listAll`** повертає об'єкти «теки» і підтеки (`prefixes`) одного рівня; глибше — окремими викликами. Для великих тек — `list` з `maxResults` і `pageToken`.
- **Видалення** — по одному об'єкту. «Теку» видаляють, перелічивши й видаливши всі об'єкти; з сервера — `bucket.deleteFiles({ prefix })`.

## 6. Правила безпеки Storage

```text
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{uid}/{fileName} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == uid
                   && request.resource.size < 5 * 1024 * 1024
                   && request.resource.contentType.matches('image/.*');
      allow delete: if request.auth.uid == uid;
    }
  }
}
```

| Об'єкт | Поля |
|---|---|
| `request.auth` | Той самий, що у Firestore: `uid`, `token` |
| `request.resource` | Файл, що завантажується: `size`, `contentType`, `metadata`, `name`, `md5Hash` |
| `resource` | Наявний файл: ті самі поля плюс `timeCreated`, `updated` |
| `request.time` | Час запиту |

Операції: `read` (`get`, `list`), `write` (`create`, `update`, `delete`). Оновлення метаданих — `update`. Видалення — окрема операція `delete`, в якій `request.resource` немає, тож умову на розмір файлу пишуть лише для `create`/`update`.

```js
import { initializeTestEnvironment, assertSucceeds } from '@firebase/rules-unit-testing';
import { adminDb } from './admin.mjs';

export async function storageLab(rules, { firestoreSeed } = {}) {
  const env = await initializeTestEnvironment({
    projectId: `demo-storage-${Date.now()}`,
    storage: { host: '127.0.0.1', port: 9199, rules },
  });
  if (firestoreSeed) await firestoreSeed(adminDb);
  const as = (uid, claims) => (uid ? env.authenticatedContext(uid, claims) : env.unauthenticatedContext()).storage();
  const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.storage()));
  return { env, as, seed };
}

export async function attempt(label, action) {
  try { await assertSucceeds(action); console.log(`ALLOW ${label}`); }
  catch { console.log(`DENY  ${label}`); }
}
```

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes, deleteObject, getBytes, updateMetadata } from 'firebase/storage';

const { env, as, seed } = await storageLab(`rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{uid}/{fileName} {
      allow read: if request.auth != null;
      allow create, update: if request.auth != null && request.auth.uid == uid
                            && request.resource.size < 1024 * 1024
                            && request.resource.contentType.matches('image/.*');
      allow delete: if request.auth.uid == uid;
    }
  }
}`);
const img = { contentType: 'image/png' };
await seed(st => uploadBytes(ref(st, 'users/ann/a.png'), new Uint8Array(10), img));

await attempt('own image', uploadBytes(ref(as('ann'), 'users/ann/b.png'), new Uint8Array(10), img));
await attempt('pdf', uploadBytes(ref(as('ann'), 'users/ann/c.pdf'), new Uint8Array(10), { contentType: 'application/pdf' }));
await attempt('too big', uploadBytes(ref(as('ann'), 'users/ann/d.png'), new Uint8Array(1024 * 1024), img));
await attempt('foreign folder', uploadBytes(ref(as('bob'), 'users/ann/e.png'), new Uint8Array(10), img));
await attempt('bob reads', getBytes(ref(as('bob'), 'users/ann/a.png')));
await attempt('anonymous reads', getBytes(ref(as(null), 'users/ann/a.png')));
await attempt('own metadata', updateMetadata(ref(as('ann'), 'users/ann/a.png'), { contentType: 'image/png', customMetadata: { alt: 'me' } }));
await attempt('bob deletes', deleteObject(ref(as('bob'), 'users/ann/a.png')));
await attempt('ann deletes', deleteObject(ref(as('ann'), 'users/ann/a.png')));
await env.cleanup();
```

```text
ALLOW own image
DENY  pdf
DENY  too big
DENY  foreign folder
ALLOW bob reads
DENY  anonymous reads
ALLOW own metadata
DENY  bob deletes
ALLOW ann deletes
```

### Звернення до Firestore з правил Storage

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes, getBytes } from 'firebase/storage';

const { env, as, seed } = await storageLab(`rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /projects/{projectId}/{fileName} {
      allow read, write: if request.auth != null
        && request.auth.uid in firestore.get(/databases/(default)/documents/projects/$(projectId)).data.members;
    }
  }
}`, {
  firestoreSeed: db => db.doc('projects/p1').set({ members: ['ann', 'bob'] }),
});

await attempt('member uploads', uploadBytes(ref(as('ann'), 'projects/p1/spec.txt'), new Uint8Array([1])));
await seed(st => uploadBytes(ref(st, 'projects/p1/plan.txt'), new Uint8Array([2])));
await attempt('member reads', getBytes(ref(as('bob'), 'projects/p1/plan.txt')));
await attempt('stranger reads', getBytes(ref(as('eve'), 'projects/p1/plan.txt')));
await env.cleanup();
```

```text
ALLOW member uploads
ALLOW member reads
DENY  stranger reads
```

- `firestore.get(path)` і `firestore.exists(path)` читають документ Firestore того самого проєкту в обхід правил Firestore.
- В емуляторі «той самий проєкт» — проєкт, для якого запущено емулятори (`--project demo-lab`), а не `projectId` тестового середовища, тож дані для таких правил наповнюють через Admin SDK цього проєкту. Емулятор Storage також тримає **один** набір правил на всі проєкти: `initializeTestEnvironment` з правилами Storage замінює правила для всіх, і паралельні набори тестів Storage заважають один одному. Шлях пишеться без `$(database)`: `/databases/(default)/documents/...`.
- Кожне звернення — платне читання Firestore і додаткова затримка; у хмарі для цього потрібен дозвіл сервісу Storage на читання Firestore (консоль пропонує його при першому деплої таких правил).
- Як і у Firestore, дані в метаданих файлу, які завантажує клієнт, не можна вважати довіреними: роль, власник, оплата — з `request.auth.token` або з Firestore.

## 7. Admin SDK

Admin SDK працює з бакетом через бібліотеку Google Cloud Storage, в обхід правил:

```js
import { adminStorage } from './admin.mjs';

const bucket = adminStorage.bucket();
console.log(bucket.name);
await bucket.file('reports/2026-12.json').save(JSON.stringify({ total: 42 }), { contentType: 'application/json', metadata: { metadata: { source: 'cron' } } });
await bucket.file('reports/2026-11.json').save('{"total":40}', { contentType: 'application/json' });

const [files] = await bucket.getFiles({ prefix: 'reports/' });
console.log(files.map(f => f.name).join(','));
const [content] = await bucket.file('reports/2026-12.json').download();
const [meta] = await bucket.file('reports/2026-12.json').getMetadata();
console.log(content.toString(), meta.contentType, meta.size, meta.metadata.source);

await bucket.file('reports/2026-12.json').copy('archive/2026-12.json');
await bucket.deleteFiles({ prefix: 'reports/' });
const [left] = await bucket.getFiles();
console.log(left.map(f => f.name).join(','));

try {
  await bucket.file('archive/2026-12.json').getSignedUrl({ action: 'read', expires: Date.now() + 15 * 60 * 1000 });
} catch (e) {
  console.log(e.message.split('.')[0]);
}
```

```text
demo-lab.appspot.com
reports/2026-11.json,reports/2026-12.json
{"total":42} application/json 12 cron
archive/2026-12.json
Could not load the default credentials
```

| Метод | Що робить |
|---|---|
| `bucket.file(path).save(data, opts)` | Записати |
| `file.download()` | Прочитати в `Buffer` |
| `file.getMetadata()`, `file.setMetadata()` | Метадані; власні поля — в `metadata.metadata` |
| `bucket.getFiles({ prefix })` | Перелік з усіма вкладеними |
| `file.copy()`, `file.move()`, `file.delete()` | Копіювання, переміщення, видалення |
| `bucket.deleteFiles({ prefix })` | Видалити «теку» |
| `file.getSignedUrl({ action, expires })` | Тимчасове підписане посилання |

Підписане посилання підписується ключем сервісного облікового запису, тож без облікових даних Google (як в емуляторі з демо-проєктом) воно не створюється. У хмарі в Cloud Functions воно працює за наявності ролі «Service Account Token Creator». На відміну від посилання з `getDownloadURL`, підписане має термін дії і не потребує токена в метаданих — це спосіб видати приватний файл на кілька хвилин.

## 8. Типові схеми

| Задача | Схема |
|---|---|
| Аватар | `users/{uid}/avatar.jpg`, перезапис за тим самим шляхом; у профілі — шлях і `updatedAt` для скидання кешу |
| Вкладення до постів | `posts/{postId}/{fileId}`; правила читання повторюють доступ до поста через `firestore.get` |
| Приватні документи | Без `getDownloadURL`; читання через `getBytes` або підписане посилання з функції |
| Мініатюри | Cloud Function на `onObjectFinalized` створює `thumbs/...`; клієнт не має права писати в `thumbs/` |
| Великі файли | `uploadBytesResumable` з прогресом; ліміт розміру в правилах |
| Прибирання | Видалення документа запускає функцію, що видаляє файли за префіксом |

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Теки — справжні об'єкти | Є лише імена з `/`; «тека» існує, поки в ній є файл |
| `getDownloadURL` захищений правилами | Правила перевіряються, лише коли посилання видають; далі воно публічне |
| Тип файлу визначиться сам | Без `contentType` рядок і `Uint8Array` стають `application/octet-stream`; тип береться лише з `Blob`/`File` |
| Завантаження за наявним шляхом дасть помилку | Перезапише об'єкт |
| `listAll` повертає все дерево | Лише один рівень: `items` і `prefixes` |
| Видалення «теки» одним викликом на клієнті | Лише по одному об'єкту; на сервері — `deleteFiles({ prefix })` |
| Файли можна зберігати у Firestore як base64 | Ліміт 1 МіБ на документ і оплата за кожне читання цілком |
| `customMetadata` — довірені дані | Їх задає клієнт, правила мають їх перевіряти |
| Підписане посилання працює в емуляторі з демо-проєктом | Потрібні облікові дані сервісного облікового запису |
| Admin SDK підкоряється правилам | Обходить їх |

## 10. Шпаргалка

| Що | Як |
|---|---|
| Емулятор | `connectStorageEmulator(storage, '127.0.0.1', 9199)` |
| Посилання | `ref(storage, 'users/ann/a.png')` |
| Завантажити | `uploadBytes(ref, data, { contentType })` |
| Рядок | `uploadString(ref, s, 'raw' \| 'base64' \| 'data_url')` |
| Великий файл | `uploadBytesResumable(ref, data).on('state_changed', ...)` |
| Посилання для завантаження | `getDownloadURL(ref)` |
| Байти | `getBytes(ref)`, `getBlob(ref)` |
| Метадані | `getMetadata(ref)`, `updateMetadata(ref, { customMetadata })` |
| Перелік | `listAll(ref)`, `list(ref, { maxResults, pageToken })` |
| Видалити | `deleteObject(ref)` |
| Правило розміру | `request.resource.size < 5 * 1024 * 1024` |
| Правило типу | `request.resource.contentType.matches('image/.*')` |
| Firestore з правил | `firestore.get(/databases/(default)/documents/...)` |
| Admin | `getStorage().bucket().file(path).save(...)` |

## Задачі для закріплення

Фрагменти — файли в `lab/`; бакет очищується перед кожним. Задачі з правилами використовують `storage-rules.mjs` з розділу 6. Відповідь — що виведе скрипт.

### Рівень 1. Посилання й завантаження

**1.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref } from 'firebase/storage';
const r = ref(storage, 'a/b/c.txt');
console.log(r.name, r.parent.name, r.parent.parent.fullPath, r.parent.parent.parent.fullPath === '', r.root.parent);
```

**2.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, getBytes } from 'firebase/storage';
await uploadString(ref(storage, 'x.txt'), 'first');
await uploadString(ref(storage, 'x.txt'), 'second');
console.log(new TextDecoder().decode(await getBytes(ref(storage, 'x.txt'))));
```

**3.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, uploadBytes } from 'firebase/storage';
const a = await uploadString(ref(storage, 'a.txt'), 'text');
const b = await uploadBytes(ref(storage, 'b'), new Uint8Array([1]));
const c = await uploadBytes(ref(storage, 'c'), new Blob(['<p>hi</p>'], { type: 'text/html' }));
console.log(a.metadata.contentType, '|', b.metadata.contentType, '|', c.metadata.contentType);
```

**4.** Чому зображення без `contentType` браузер може запропонувати завантажити, а не показати?

**5.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, getBytes } from 'firebase/storage';
await uploadString(ref(storage, 'enc.txt'), 'aGVsbG8=', 'base64');
console.log(new TextDecoder().decode(await getBytes(ref(storage, 'enc.txt'))));
```

**6.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, getBytes } from 'firebase/storage';
try {
  await getBytes(ref(storage, 'missing.txt'));
} catch (e) {
  console.log(e.code);
}
```

**7.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString } from 'firebase/storage';
try {
  await uploadString(ref(storage, 'bad.txt'), 'not base64!', 'base64');
} catch (e) {
  console.log(e.code);
}
```

**8.** Чому файли не зберігають у Firestore як base64-рядки?

**9.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytes } from 'firebase/storage';
const r = await uploadBytes(ref(storage, 'm.bin'), new Uint8Array(1234), { customMetadata: { a: '1' } });
console.log(r.metadata.size, r.metadata.name, r.metadata.customMetadata.a, typeof r.metadata.timeCreated);
```

**10.** Що станеться з посиланням `getDownloadURL`, якщо після його отримання правила закриють читання файлу?

### Рівень 2. Читання, метадані, перелік

**11.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, getBytes } from 'firebase/storage';
await uploadString(ref(storage, 'long.txt'), 'abcdefghij');
const part = await getBytes(ref(storage, 'long.txt'), 4);
console.log(part.byteLength, new TextDecoder().decode(part));
```

**12.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, updateMetadata } from 'firebase/storage';
await uploadString(ref(storage, 'm.txt'), 'x', 'raw', { customMetadata: { a: '1', b: '2' } });
const m = await updateMetadata(ref(storage, 'm.txt'), { customMetadata: { b: null, c: '3' } });
console.log(JSON.stringify(m.customMetadata));
```

**13.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, updateMetadata } from 'firebase/storage';
await uploadString(ref(storage, 'n.txt'), 'x');
const m = await updateMetadata(ref(storage, 'n.txt'), { customMetadata: { count: 5 } });
console.log(typeof m.customMetadata.count, m.customMetadata.count);
```

**14.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, listAll } from 'firebase/storage';
for (const p of ['p/1.txt', 'p/2.txt', 'p/q/3.txt', 'p/q/r/4.txt', 'other.txt']) await uploadString(ref(storage, p), p);
const res = await listAll(ref(storage, 'p'));
console.log(res.items.map(i => i.fullPath).join(','), '|', res.prefixes.map(x => x.fullPath).join(','));
```

**15.** Напишіть рекурсивну функцію, що збирає всі файли під префіксом через `listAll`.

**16.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, list } from 'firebase/storage';
for (const n of ['a', 'b', 'c', 'd', 'e']) await uploadString(ref(storage, `l/${n}`), n);
let token;
const pages = [];
do {
  const page = await list(ref(storage, 'l'), { maxResults: 2, pageToken: token });
  pages.push(page.items.map(i => i.name).join(''));
  token = page.nextPageToken;
} while (token);
console.log(pages.join('|'));
```

**17.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, deleteObject, listAll } from 'firebase/storage';
await uploadString(ref(storage, 'tmp/only.txt'), 'x');
await deleteObject(ref(storage, 'tmp/only.txt'));
console.log((await listAll(ref(storage, ''))).prefixes.map(p => p.name).join(',') || 'none');
```

**18.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, deleteObject } from 'firebase/storage';
try {
  await deleteObject(ref(storage, 'ghost.txt'));
} catch (e) {
  console.log(e.code);
}
```

**19.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
await uploadString(ref(storage, 'dir/my file.txt'), 'x');
const url = await getDownloadURL(ref(storage, 'dir/my file.txt'));
console.log(new URL(url).pathname);
```

**20.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadString, getMetadata, updateMetadata } from 'firebase/storage';
await uploadString(ref(storage, 'c.txt'), 'x');
await updateMetadata(ref(storage, 'c.txt'), { cacheControl: 'no-store', contentDisposition: 'attachment; filename="report.txt"' });
const m = await getMetadata(ref(storage, 'c.txt'));
console.log(m.cacheControl, '|', m.contentDisposition);
```

### Рівень 3. Відновлюване завантаження

**21.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytesResumable } from 'firebase/storage';
const task = uploadBytesResumable(ref(storage, 'r.bin'), new Uint8Array(10));
const snap = await task;
console.log(snap.state, snap.bytesTransferred, snap.totalBytes, snap.ref.fullPath);
```

**22.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytesResumable } from 'firebase/storage';
const task = uploadBytesResumable(ref(storage, 'pause.bin'), new Uint8Array(1024 * 1024));
const states = new Set();
let paused = false;
task.on('state_changed', snap => {
  states.add(snap.state);
  if (!paused && snap.state === 'running') { paused = true; task.pause(); setTimeout(() => task.resume(), 100); }
});
const done = await task;
console.log([...states].sort().join(','), done.state);
```

**23.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytesResumable } from 'firebase/storage';
const task = uploadBytesResumable(ref(storage, 'cb.bin'), new Uint8Array(100));
await new Promise(resolve => task.on('state_changed', null, e => console.log('error', e.code), () => { console.log('complete', task.snapshot.state); resolve(); }));
```

**24.** Як показати прогрес у відсотках і чому `totalBytes` може бути відомим ще до першого байта?

**25.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytesResumable, getMetadata } from 'firebase/storage';
const task = uploadBytesResumable(ref(storage, 'never.bin'), new Uint8Array(3 * 1024 * 1024));
task.cancel();
try { await task; } catch (e) { console.log(e.code); }
try { await getMetadata(ref(storage, 'never.bin')); } catch (e) { console.log(e.code); }
```

**26.** Чому для відео на 200 МБ обирають `uploadBytesResumable`, а не `uploadBytes`?

**27.** Як зробити шлях файлу унікальним, щоб завантаження не перезаписували одне одного?

**28.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
await uploadBytes(ref(storage, 'v.txt'), new Uint8Array([1]));
const a = await getDownloadURL(ref(storage, 'v.txt'));
const b = await getDownloadURL(ref(storage, 'v.txt'));
await uploadBytes(ref(storage, 'v.txt'), new Uint8Array([2]));
const c = await getDownloadURL(ref(storage, 'v.txt'));
console.log(a === b, a === c);
```

**29.** Що виведе скрипт?

```js
import { storage } from './client.mjs';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
await uploadBytes(ref(storage, 'old.txt'), new TextEncoder().encode('v1'));
const url = await getDownloadURL(ref(storage, 'old.txt'));
await uploadBytes(ref(storage, 'old.txt'), new TextEncoder().encode('v2'));
console.log(await fetch(url).then(r => r.text()));
```

**30.** Що з задач 28–29 випливає про кешування зображень за посиланням `getDownloadURL`?

### Рівень 4. Правила

**31.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes } from 'firebase/storage';
const { env, as } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /uploads/{file} {
  allow create: if request.resource.size <= 100;
} } }`);
await attempt('100 bytes', uploadBytes(ref(as('ann'), 'uploads/a'), new Uint8Array(100)));
await attempt('101 bytes', uploadBytes(ref(as('ann'), 'uploads/b'), new Uint8Array(101)));
await env.cleanup();
```

**32.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes } from 'firebase/storage';
const { env, as } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /img/{file} {
  allow create: if request.resource.contentType.matches('image/(png|jpeg)') && file.matches('.*[.](png|jpe?g)');
} } }`);
await attempt('png', uploadBytes(ref(as('ann'), 'img/a.png'), new Uint8Array(1), { contentType: 'image/png' }));
await attempt('gif', uploadBytes(ref(as('ann'), 'img/b.gif'), new Uint8Array(1), { contentType: 'image/gif' }));
await attempt('png named .exe', uploadBytes(ref(as('ann'), 'img/c.exe'), new Uint8Array(1), { contentType: 'image/png' }));
await attempt('no type', uploadBytes(ref(as('ann'), 'img/d.png'), new Uint8Array(1)));
await env.cleanup();
```

**33.** Чи доводить `contentType: 'image/png'`, що файл справді PNG?

**34.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes, deleteObject } from 'firebase/storage';
const { env, as, seed } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /f/{file} {
  allow write: if request.resource.size < 10;
} } }`);
await seed(st => uploadBytes(ref(st, 'f/a'), new Uint8Array(1)));
await attempt('delete', deleteObject(ref(as('ann'), 'f/a')));
await env.cleanup();
```

**35.** Виправте правило задачі 34, щоб видалення дозволялося лише власнику з `resource.metadata.owner`.

**36.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes, updateMetadata } from 'firebase/storage';
const { env, as } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /docs/{file} {
  allow create: if request.resource.metadata.owner == request.auth.uid;
  allow update: if resource.metadata.owner == request.auth.uid && request.resource.metadata.owner == resource.metadata.owner;
} } }`);
await attempt('create own', uploadBytes(ref(as('ann'), 'docs/a'), new Uint8Array(1), { customMetadata: { owner: 'ann' } }));
await attempt('create spoofed', uploadBytes(ref(as('bob'), 'docs/b'), new Uint8Array(1), { customMetadata: { owner: 'ann' } }));
await attempt('keep owner', updateMetadata(ref(as('ann'), 'docs/a'), { customMetadata: { note: 'x' } }));
await attempt('hand over', updateMetadata(ref(as('ann'), 'docs/a'), { customMetadata: { owner: 'bob' } }));
await env.cleanup();
```

**37.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, listAll, getBytes, uploadBytes } from 'firebase/storage';
const { env, as, seed } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /shared/{file} {
  allow get: if request.auth != null;
  allow list: if false;
} } }`);
await seed(st => uploadBytes(ref(st, 'shared/a'), new Uint8Array(1)));
await attempt('get', getBytes(ref(as('ann'), 'shared/a')));
await attempt('list', listAll(ref(as('ann'), 'shared')));
await env.cleanup();
```

**38.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes } from 'firebase/storage';
const { env, as } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /premium/{uid}/{file} {
  allow create: if request.auth.uid == uid
    && firestore.get(/databases/(default)/documents/plans/$(uid)).data.tier == 'pro';
} } }`, {
  firestoreSeed: async db => { await db.doc('plans/ann').set({ tier: 'pro' }); await db.doc('plans/bob').set({ tier: 'free' }); },
});
await attempt('pro', uploadBytes(ref(as('ann'), 'premium/ann/a'), new Uint8Array(1)));
await attempt('free', uploadBytes(ref(as('bob'), 'premium/bob/a'), new Uint8Array(1)));
await attempt('no plan', uploadBytes(ref(as('cat'), 'premium/cat/a'), new Uint8Array(1)));
await env.cleanup();
```

**39.** Що виведе скрипт?

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes } from 'firebase/storage';
const { env, as } = await storageLab(`rules_version = '2';
service firebase.storage { match /b/{bucket}/o { match /{allPaths=**} {
  allow write: if request.auth.token.get('admin', false) == true;
} } }`);
await attempt('admin deep', uploadBytes(ref(as('root', { admin: true }), 'a/b/c/d.txt'), new Uint8Array(1)));
await attempt('user', uploadBytes(ref(as('ann'), 'a.txt'), new Uint8Array(1)));
await env.cleanup();
```

**40.** Як не дати клієнту писати в `thumbs/`, куди мініатюри кладе Cloud Function?

### Рівень 5. Практика

**41.** Напишіть функцію `uploadAvatar(uid, bytes, type)`, що завантажує аватар, отримує посилання і записує його в профіль Firestore разом з `updatedAt`.

**42.** Напишіть правила для аватарів: читають усі, пишуть власники, лише зображення до 2 МБ, видаляє власник, і перевірте їх.

**43.** Напишіть функцію `removeFolder(prefix)` на клієнтському SDK, що видаляє всі файли під префіксом разом з вкладеними.

**44.** Напишіть серверну функцію `archiveUserFiles(uid)` на Admin SDK, що переносить `users/{uid}/` в `archive/{uid}/`.

**45.** Напишіть функцію завантаження з прогресом, що повертає проміс і викликає `onProgress(percent)` не частіше, ніж змінюється ціле число відсотків.

**46.** Напишіть правила для вкладень до постів `posts/{postId}/{file}`: читати можуть ті, хто може читати пост (`visibility == 'public'` або автор), писати — лише автор поста.

**47.** Напишіть функцію `quota(uid)` на Admin SDK, що рахує сумарний розмір файлів користувача.

**48.** Чому мініатюри генерують на сервері, а не на клієнті перед завантаженням?

**49.** Опишіть, як роздати приватний PDF-звіт користувачу на 10 хвилин.

**50.** Складіть чек-лист безпеки Storage з п'яти пунктів.

### Відповіді

**1.**

```text
c.txt b a true null
```

**2.**

```text
second
```

**3.**

```text
application/octet-stream | application/octet-stream | text/html
```

**4.** Без типу файл зберігається як `application/octet-stream`, і сервер віддає його з цим заголовком `Content-Type`. Браузер не знає, що це зображення, і пропонує завантажити файл. Тип задають у метаданих при завантаженні або виправляють `updateMetadata`.

**5.**

```text
hello
```

**6.**

```text
storage/object-not-found
```

**7.**

```text
storage/invalid-format
```

Перевірку формату робить SDK ще до запиту.

**8.** Документ Firestore обмежений 1 МіБ, base64 збільшує розмір на третину, і кожне читання документа завантажує весь файл і платиться як читання. Storage дешевший за гігабайт, віддає файли з CDN, підтримує відновлюване завантаження і часткове читання.

**9.**

```text
1234 m.bin 1 string
```

**10.** Нічого: посилання з токеном продовжить працювати, бо читання за ним правилами не перевіряється. Щоб закрити доступ, треба відкликати токен (консоль або зміна `firebaseStorageDownloadTokens` з Admin SDK).

**11.**

```text
4 abcd
```

**12.**

```text
{"a":"1","c":"3"}
```

**13.**

```text
string 5
```

Значення `customMetadata` — рядки: число перетворилося на `'5'`.

**14.**

```text
p/1.txt,p/2.txt | p/q
```

**15.**

```js
import { storage } from './client.mjs';
import { ref, uploadString, listAll } from 'firebase/storage';

async function listDeep(folder) {
  const { items, prefixes } = await listAll(folder);
  const nested = await Promise.all(prefixes.map(listDeep));
  return [...items.map(i => i.fullPath), ...nested.flat()];
}

for (const p of ['p/1.txt', 'p/q/3.txt', 'p/q/r/4.txt', 'p/s/5.txt']) await uploadString(ref(storage, p), p);
console.log((await listDeep(ref(storage, 'p'))).sort().join(','));
```

```text
p/1.txt,p/q/3.txt,p/q/r/4.txt,p/s/5.txt
```

**16.**

```text
ab|cd|e
```

**17.**

```text
none
```

«Тека» `tmp` зникла разом з останнім файлом.

**18.**

```text
storage/object-not-found
```

**19.**

```text
/v0/b/demo-lab.appspot.com/o/dir%2Fmy%20file.txt
```

Шлях кодується повністю, і `/` теж: об'єкт адресується одним сегментом URL.

**20.**

```text
no-store | attachment; filename="report.txt"
```

**21.**

```text
success 10 10 r.bin
```

**22.**

```text
paused,running success
```

**23.**

```text
complete success
```

**24.** `Math.round(snap.bytesTransferred / snap.totalBytes * 100)` в обробнику `state_changed`. `totalBytes` відомий одразу, бо розмір даних (`Blob`, `Uint8Array`) знає сам клієнт і передає серверу при старті сесії завантаження.

**25.**

```text
storage/canceled
storage/object-not-found
```

Скасоване завантаження не створює об'єкта.

**26.** `uploadBytesResumable` надсилає файл частинами в одній сесії: обрив мережі не змушує починати спочатку, є прогрес для інтерфейсу, пауза і скасування. `uploadBytes` — один запит: на мобільній мережі велика ймовірність, що він обірветься, і всі 200 МБ доведеться надсилати заново.

**27.** Додати в шлях ID: `uploads/${uid}/${crypto.randomUUID()}-${file.name}` або ID документа Firestore, до якого належить файл (`doc(collection(db, 'posts')).id`). Ім'я файлу від користувача без ID не використовують: воно повторюється і може містити небажані символи.

**28.**

```text
true false
```

**29.**

```text
v2
```

**30.** Після перезапису `getDownloadURL` повертає нове посилання (інший токен), але старе продовжує працювати і віддає вже новий вміст. Тож посилання, збережене в профілі, лишається робочим, а браузер і CDN, що закешували відповідь за ним, можуть ще якийсь час показувати стару версію. Для аватарів додають версію до шляху (`avatar-<timestamp>.jpg`) або оновлюють збережене посилання разом з `updatedAt` профілю і виставляють коротший `cacheControl`.

**31.**

```text
ALLOW 100 bytes
DENY  101 bytes
```

**32.**

```text
ALLOW png
DENY  gif
DENY  png named .exe
DENY  no type
```

Без `contentType` тип — `application/octet-stream`, правило відмовляє.

**33.** Ні: `contentType` задає клієнт, і будь-хто може назвати будь-які байти `image/png`. Правила не бачать вмісту файлу. Справжню перевірку робить сервер після завантаження (Cloud Function читає заголовок файлу, перекодовує зображення і видаляє підозрілі файли).

**34.**

```text
DENY  delete
```

Для видалення `request.resource` — `null`, звертання до `size` — помилка, тобто відмова.

**35.**

```text
match /f/{file} {
  allow create, update: if request.resource.size < 10
                        && request.resource.metadata.owner == request.auth.uid;
  allow delete: if resource.metadata.owner == request.auth.uid;
}
```

**36.**

```text
ALLOW create own
DENY  create spoofed
ALLOW keep owner
DENY  hand over
```

`updateMetadata` з `customMetadata: { note }` зливає ключі з наявними, тому `owner` лишився і правило `update` дозволило запис.

**37.**

```text
ALLOW get
DENY  list
```

**38.**

```text
ALLOW pro
DENY  free
DENY  no plan
```

Для `cat` документа немає: `firestore.get` повертає `null`, звертання до `.data` — помилка, відмова.

**39.**

```text
ALLOW admin deep
DENY  user
```

**40.** У правилах не давати жодного `allow write` для `match /thumbs/{path=**}` (лише `allow read`). Cloud Function пише через Admin SDK в обхід правил. Важливо також, щоб жоден ширший `match /{allPaths=**}` з дозволом запису не перекривав цей шлях, бо дозволи об'єднуються через «або».

**41.**

```js
import { storage, db } from './client.mjs';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';

async function uploadAvatar(uid, bytes, type) {
  const avatarRef = ref(storage, `users/${uid}/avatar`);
  await uploadBytes(avatarRef, bytes, { contentType: type, cacheControl: 'public, max-age=300' });
  const url = await getDownloadURL(avatarRef);
  await setDoc(doc(db, 'profiles', uid), { avatarPath: avatarRef.fullPath, avatarUrl: url, avatarUpdatedAt: serverTimestamp() }, { merge: true });
  return url;
}

await uploadAvatar('ann', new Uint8Array([1, 2, 3]), 'image/png');
const profile = (await getDoc(doc(db, 'profiles/ann'))).data();
console.log(profile.avatarPath, profile.avatarUrl.includes('alt=media'), typeof profile.avatarUpdatedAt.toMillis());
```

```text
users/ann/avatar true number
```

**42.**

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const { env, as } = await storageLab(`rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /avatars/{uid}/{file} {
      allow read: if true;
      allow create, update: if request.auth != null && request.auth.uid == uid
                            && request.resource.size <= 2 * 1024 * 1024
                            && request.resource.contentType.matches('image/.*');
      allow delete: if request.auth != null && request.auth.uid == uid;
    }
  }
}`);
const img = { contentType: 'image/webp' };
await attempt('owner uploads', uploadBytes(ref(as('ann'), 'avatars/ann/me.webp'), new Uint8Array(100), img));
await attempt('anonymous reads', getBytes(ref(as(null), 'avatars/ann/me.webp')));
await attempt('other uploads', uploadBytes(ref(as('bob'), 'avatars/ann/x.webp'), new Uint8Array(100), img));
await attempt('too big', uploadBytes(ref(as('ann'), 'avatars/ann/big.webp'), new Uint8Array(2 * 1024 * 1024 + 1), img));
await attempt('not image', uploadBytes(ref(as('ann'), 'avatars/ann/a.txt'), new Uint8Array(1), { contentType: 'text/plain' }));
await attempt('other deletes', deleteObject(ref(as('bob'), 'avatars/ann/me.webp')));
await attempt('owner deletes', deleteObject(ref(as('ann'), 'avatars/ann/me.webp')));
await env.cleanup();
```

```text
ALLOW owner uploads
ALLOW anonymous reads
DENY  other uploads
DENY  too big
DENY  not image
DENY  other deletes
ALLOW owner deletes
```

**43.**

```js
import { storage } from './client.mjs';
import { ref, uploadString, listAll, deleteObject } from 'firebase/storage';

async function removeFolder(prefix) {
  const { items, prefixes } = await listAll(ref(storage, prefix));
  await Promise.all(items.map(deleteObject));
  await Promise.all(prefixes.map(p => removeFolder(p.fullPath)));
}

for (const p of ['trash/a', 'trash/b/c', 'trash/b/d/e', 'keep/f']) await uploadString(ref(storage, p), p);
await removeFolder('trash');
const root = await listAll(ref(storage, ''));
console.log(root.prefixes.map(p => p.name).join(','));
```

```text
keep
```

**44.**

```js
import { adminStorage } from './admin.mjs';

async function archiveUserFiles(uid) {
  const bucket = adminStorage.bucket();
  const [files] = await bucket.getFiles({ prefix: `users/${uid}/` });
  await Promise.all(files.map(f => f.move(f.name.replace(`users/${uid}/`, `archive/${uid}/`))));
  return files.length;
}

const bucket = adminStorage.bucket();
for (const p of ['users/ann/a.png', 'users/ann/docs/b.pdf', 'users/bob/c.png']) await bucket.file(p).save('x');
console.log(await archiveUserFiles('ann'));
const [all] = await bucket.getFiles();
console.log(all.map(f => f.name).sort().join(','));
```

```text
2
archive/ann/a.png,archive/ann/docs/b.pdf,users/bob/c.png
```

**45.**

```js
import { storage } from './client.mjs';
import { ref, uploadBytesResumable } from 'firebase/storage';

function uploadWithProgress(path, data, onProgress) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(ref(storage, path), data);
    let last = -1;
    task.on('state_changed', snap => {
      const percent = Math.floor((snap.bytesTransferred / snap.totalBytes) * 100);
      if (percent !== last) { last = percent; onProgress(percent); }
    }, reject, () => resolve(task.snapshot.metadata));
  });
}

const seen = [];
const meta = await uploadWithProgress('big/file.bin', new Uint8Array(1536 * 1024), p => seen.push(p));
console.log(seen.join(' '), meta.size);
```

```text
0 16 50 100 1572864
```

**46.**

```js
import { storageLab, attempt } from './storage-rules.mjs';
import { ref, uploadBytes, getBytes } from 'firebase/storage';

const { env, as, seed } = await storageLab(`rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /posts/{postId}/{file} {
      function post() { return firestore.get(/databases/(default)/documents/posts/$(postId)).data; }
      allow read: if post().visibility == 'public' || request.auth.uid == post().author;
      allow write: if request.auth != null && request.auth.uid == post().author;
    }
  }
}`, {
  firestoreSeed: async db => {
    await db.doc('posts/pub').set({ author: 'ann', visibility: 'public' });
    await db.doc('posts/draft').set({ author: 'ann', visibility: 'draft' });
  },
});
await seed(async st => {
  await uploadBytes(ref(st, 'posts/pub/a.jpg'), new Uint8Array(1));
  await uploadBytes(ref(st, 'posts/draft/b.jpg'), new Uint8Array(1));
});
await attempt('anyone reads public', getBytes(ref(as(null), 'posts/pub/a.jpg')));
await attempt('bob reads draft', getBytes(ref(as('bob'), 'posts/draft/b.jpg')));
await attempt('author reads draft', getBytes(ref(as('ann'), 'posts/draft/b.jpg')));
await attempt('author uploads', uploadBytes(ref(as('ann'), 'posts/pub/c.jpg'), new Uint8Array(1)));
await attempt('bob uploads', uploadBytes(ref(as('bob'), 'posts/pub/d.jpg'), new Uint8Array(1)));
await env.cleanup();
```

```text
ALLOW anyone reads public
DENY  bob reads draft
ALLOW author reads draft
ALLOW author uploads
DENY  bob uploads
```

**47.**

```js
import { adminStorage } from './admin.mjs';

async function quota(uid) {
  const [files] = await adminStorage.bucket().getFiles({ prefix: `users/${uid}/` });
  return files.reduce((sum, f) => sum + Number(f.metadata.size), 0);
}

const bucket = adminStorage.bucket();
await bucket.file('users/ann/a.bin').save(Buffer.alloc(1000));
await bucket.file('users/ann/sub/b.bin').save(Buffer.alloc(2500));
await bucket.file('users/bob/c.bin').save(Buffer.alloc(9999));
console.log(await quota('ann'));
```

```text
3500
```

**48.** Клієнту не можна довіряти: він може завантажити «мініатюру» на 50 МБ або чуже зображення під виглядом мініатюри. Сервер генерує мініатюри з оригіналу однаково для всіх платформ, перевіряє, що файл — справжнє зображення, і пише в шлях, куди клієнт писати не може. До того ж клієнт не витрачає батарею й трафік на два завантаження.

**49.** Звіт лежить у `reports/{uid}/...` з правилами, що не дають читати іншим, і без поширення `getDownloadURL`. Callable Cloud Function перевіряє `request.auth.uid`, що звіт належить користувачу, і повертає `file.getSignedUrl({ action: 'read', expires: Date.now() + 10 * 60 * 1000 })`. Через 10 хвилин посилання перестає працювати; за потреби клієнт просить нове.

**50.** Немає загального `match /{allPaths=**}` з дозволом запису. Кожне `create`/`update` обмежує розмір і тип, а шлях прив'язаний до `request.auth.uid`. `delete` описано окремо, без умов на `request.resource`. Приватні файли не роздаються через `getDownloadURL`. Дані з `customMetadata` не вважаються довіреними, а доступ до спільних файлів перевіряється через Firestore або custom claims.
