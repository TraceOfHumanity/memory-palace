# Firebase як платформа

Firebase — платформа Google, що дає застосунку готовий бекенд: автентифікацію, дві бази даних, сховище файлів, серверні функції, хостинг, push-сповіщення, віддалену конфігурацію і захист від підроблених клієнтів. Клієнт (браузер, мобільний застосунок) звертається до цих сервісів напряму, без власного сервера посередині, а захист тримають декларативні правила безпеки. Нотатка пояснює, з чого складається платформа, як влаштовані проєкт, застосунки й конфігурація, чим клієнтський SDK відрізняється від Admin SDK, як працює `initializeApp` і кілька застосунків в одному процесі, що таке тарифи Spark і Blaze, чому для навчання достатньо демо-проєкту з емуляторами, і коли Firebase — добрий вибір, а коли ні.

Пов'язані нотатки: [[02 Firebase CLI і Emulator Suite|Firebase CLI і Emulator Suite]], [[03 Authentication|Authentication]], [[04 Firestore — модель даних і запис|Firestore — модель даних і запис]], [[08 Security Rules|Security Rules]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти Firebase

### Firebase — бекенд, який не треба писати

У класичному застосунку між клієнтом і базою стоїть сервер: він приймає запит, перевіряє користувача, ходить у базу, повертає відповідь. Firebase прибирає цей шар для типових задач. Клієнт сам читає й пише документи, а сервер Firebase перевіряє кожну операцію за правилами. Власний код на сервері лишається там, де без нього не обійтися: платежі, листи, агрегації, інтеграції — і він живе в Cloud Functions.

### Firebase — набір окремих сервісів з одним проєктом

Firebase — не одна база, а десяток продуктів, що мають спільний **проєкт** (project), спільних користувачів з Authentication і спільну мову правил. Можна взяти лише Authentication і Hosting, а дані тримати в PostgreSQL. Можна взяти лише Firestore з Admin SDK на власному сервері. Продукти незалежні, об'єднує їх проєкт Google Cloud, у якому вони живуть.

### Firebase — база, до якої клієнт підключається напряму

Головний зсув мислення: браузер користувача — повноцінний клієнт бази даних. Тому все, що клієнт може зробити, може зробити й зловмисник з тим самим конфігом. Захист — не в прихованості конфігурації, а в правилах безпеки, які сервер перевіряє для кожного запиту. Конфіг Firebase не секрет, секрет — лише ключі сервісного акаунта Admin SDK.

### Ключовий приклад чотирма способами

Один документ `notes/a` у Firestore прочитано чотирма способами: клієнтським SDK, Admin SDK, REST API з адміністративним токеном емулятора і REST API без токена. Правила лабораторії відкриті, тому всі чотири читання дозволені.

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';

await setDoc(doc(db, 'notes', 'a'), { title: 'Hello', likes: 3 });

const clientSnap = await getDoc(doc(db, 'notes', 'a'));
console.log('client:', clientSnap.id, clientSnap.data());

const adminSnap = await adminDb.doc('notes/a').get();
console.log('admin:', adminSnap.id, adminSnap.data());

const url = 'http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/notes/a';
const asOwner = await fetch(url, { headers: { Authorization: 'Bearer owner' } }).then(r => r.json());
console.log('rest owner:', asOwner.fields);

const anonymous = await fetch(url);
console.log('rest anonymous:', anonymous.status);
```

```text
client: a { title: 'Hello', likes: 3 }
admin: a { title: 'Hello', likes: 3 }
rest owner: { title: { stringValue: 'Hello' }, likes: { integerValue: '3' } }
rest anonymous: 200
```

Що видно з прикладу:

1. **Клієнтський SDK** (`firebase/firestore`) — те, що працює в браузері. Кожен запит перевіряють правила безпеки.
2. **Admin SDK** (`firebase-admin/firestore`) — серверна бібліотека з повними правами. Правила її не стосуються.
3. **REST API** — під обома SDK лежить звичайний HTTP (і gRPC). Значення в REST мають явні типи: `stringValue`, `integerValue` — число 3 прийшло рядком, бо 64-бітне ціле не влазить у JSON-число без втрат.
4. **Анонімний REST-запит** теж дозволено, бо правила лабораторії відкриті. Із закритими правилами той самий запит отримав би 403 — у [[08 Security Rules|Security Rules]] це буде видно.

## 2. Лабораторія

Усі приклади серії виконуються проти **Firebase Emulator Suite** — локальних копій сервісів. Проєкт називається `demo-lab`: префікс `demo-` означає, що такого проєкту в хмарі немає, і жоден запит не піде до Google. Повний розбір емуляторів — у [[02 Firebase CLI і Emulator Suite|Firebase CLI і Emulator Suite]]. Мінімум для старту:

```bash
mkdir lab && cd lab
npm init -y
npm i firebase firebase-admin
npm i -D firebase-tools
npx firebase emulators:start --project demo-lab
```

Емуляторам Firestore, Realtime Database і Storage потрібна Java 25 або новіша.

`lab/client.mjs` — клієнтський SDK, підключений до емуляторів:

```js
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, setLogLevel } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';
import { getStorage, connectStorageEmulator } from 'firebase/storage';

export const app = initializeApp({
  apiKey: 'demo-key',
  projectId: 'demo-lab',
  authDomain: 'demo-lab.firebaseapp.com',
  databaseURL: 'http://127.0.0.1:9000?ns=demo-lab',
  storageBucket: 'demo-lab.appspot.com',
});

export const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

export const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
setLogLevel('error');

export const rtdb = getDatabase(app);
connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);

export const storage = getStorage(app);
connectStorageEmulator(storage, '127.0.0.1', 9199);
```

`lab/admin.mjs` — Admin SDK. Змінні оточення `*_EMULATOR_HOST` перемикають його на емулятори:

```js
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getDatabase } from 'firebase-admin/database';
import { getStorage } from 'firebase-admin/storage';

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_DATABASE_EMULATOR_HOST ??= '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';

export const adminApp = initializeApp({
  projectId: 'demo-lab',
  databaseURL: 'http://127.0.0.1:9000?ns=demo-lab',
  storageBucket: 'demo-lab.appspot.com',
}, 'admin');

export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);
export const adminRtdb = getDatabase(adminApp);
export const adminStorage = getStorage(adminApp);
```

`setLogLevel('error')` прибирає з консолі попередження Firestore про відхилені запити: помилку однаково отримує код, що чекає на результат. Кожен приклад — файл у `lab/`, який запускають `node file.mjs`. Перед кожним прикладом дані емуляторів очищено. Клієнтський SDK тримає відкриті з'єднання, тому скрипт зі слухачами сам не завершується — його зупиняють `Ctrl+C` або `process.exit()`.

## 3. Продукти платформи

| Група | Продукт | Для чого | Нотатка |
|---|---|---|---|
| Користувачі | Authentication | Реєстрація, вхід, токени, провайдери | [[03 Authentication\|Authentication]] |
| Дані | Cloud Firestore | Документна база з запитами й індексами | [[04 Firestore — модель даних і запис\|04]]–[[07 Firestore — реальний час і офлайн\|07]] |
| Дані | Realtime Database | Одне JSON-дерево з миттєвою синхронізацією | [[10 Realtime Database\|Realtime Database]] |
| Дані | Data Connect | PostgreSQL (Cloud SQL) з GraphQL-схемою | — |
| Файли | Cloud Storage | Файли користувачів у бакеті Google Cloud Storage | [[11 Cloud Storage\|Cloud Storage]] |
| Код | Cloud Functions | Серверний код за подіями й HTTP | [[12 Cloud Functions\|Cloud Functions]] |
| Код | Hosting, App Hosting | Статика й CDN; повностековий Next.js/Angular | [[13 Hosting і App Hosting\|Hosting і App Hosting]] |
| Захист | Security Rules | Хто що може читати й писати | [[08 Security Rules\|Security Rules]], [[09 Тестування правил\|09]] |
| Захист | App Check | Лише справжні копії застосунку мають доступ | [[14 FCM, Remote Config і App Check\|14]] |
| Взаємодія | Cloud Messaging (FCM) | Push-сповіщення | [[14 FCM, Remote Config і App Check\|14]] |
| Взаємодія | Remote Config | Параметри й прапорці без нового релізу | [[14 FCM, Remote Config і App Check\|14]] |
| Якість | Crashlytics, Performance, Test Lab | Збої, швидкодія, тести на пристроях | — |
| Аналітика | Google Analytics | Події, аудиторії | — |
| ШІ | Firebase AI Logic, Genkit | Виклики моделей з клієнта і сервера | — |

Емулятори є для Authentication, Firestore, Realtime Database, Storage, Functions, Hosting, App Hosting, Data Connect, Pub/Sub і Eventarc. FCM, Remote Config, App Check і Analytics емуляторів не мають.

## 4. Проєкт, застосунки і конфігурація

### Ієрархія

```text
Google Cloud project  (projectId: shop-prod-1a2b3)
└── Firebase project  (те саме: Firebase — шар поверх Cloud-проєкту)
    ├── Web app       (appId: 1:1234567890:web:abc...)
    ├── Android app   (package: com.shop.app)
    ├── iOS app       (bundle: com.shop.app)
    ├── Firestore     (бази: (default), analytics, ...)
    ├── Realtime Database (екземпляри: shop-prod-1a2b3-default-rtdb, ...)
    ├── Storage       (бакети: shop-prod-1a2b3.firebasestorage.app, ...)
    └── Authentication (одна база користувачів на проєкт)
```

**Проєкт** — межа даних, користувачів, рахунку і прав доступу. Окремі проєкти для `dev`, `staging` і `prod` — стандартна практика: правила, дані й ліміти не змішуються. **Застосунок** (app) — реєстрація клієнта в проєкті: вебсайт, Android- чи iOS-застосунок. Застосунки одного проєкту бачать тих самих користувачів і ті самі дані.

### Конфіг вебзастосунку

```js
const firebaseConfig = {
  apiKey: 'AIzaSy...',
  authDomain: 'shop-prod-1a2b3.firebaseapp.com',
  projectId: 'shop-prod-1a2b3',
  storageBucket: 'shop-prod-1a2b3.firebasestorage.app',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abc123',
  measurementId: 'G-XXXXXXX',
};
```

| Поле | Що означає |
|---|---|
| `apiKey` | Ідентифікатор проєкту для API Google, не пароль. Обмежують його в Google Cloud Console за доменами й API |
| `authDomain` | Домен для сторінок входу через перенаправлення і спливні вікна |
| `projectId` | Ідентифікатор проєкту: без нього Firestore не знає, куди ходити |
| `storageBucket` | Бакет за замовчуванням для `getStorage()` |
| `databaseURL` | Адреса Realtime Database (якщо є) |
| `messagingSenderId`, `appId` | Для FCM і аналітики |
| `measurementId` | Google Analytics |

Конфіг вбудовано в кожну сторінку, тому він публічний за визначенням. Секретом він не є і не має бути: доступ до даних визначають правила безпеки й App Check.

### Модульний SDK

З версії 9 вебSDK — набір функцій, а не об'єктів з методами: `getDoc(doc(db, 'notes', 'a'))` замість `db.collection('notes').doc('a').get()`. Збирач (Vite, webpack, esbuild) викидає функції, які не імпортовано, тому до бандла потрапляє лише використане. Старий стиль живе в пакеті `firebase/compat/*` для міграції.

| Пакет | Де працює | Права |
|---|---|---|
| `firebase` | Браузер, React Native, Node | Як користувач: правила перевіряють кожну операцію |
| `firebase-admin` | Лише сервер (Node, Cloud Functions) | Повні права, правила не діють |
| `firebase-functions` | Cloud Functions | Оголошення функцій і тригерів |
| `firebase-tools` | Термінал, CI | CLI: емулятори, деплой, керування проєктом |
| `@firebase/rules-unit-testing` | Тести | Перевірка правил на емуляторі |

## 5. `initializeApp` і кілька застосунків

`initializeApp(config, name?)` створює об'єкт застосунку — контейнер конфігурації, до якого прив'язуються сервіси: `getFirestore(app)`, `getAuth(app)`. Без імені створюється застосунок `[DEFAULT]`, і сервіси можна брати без аргументу: `getFirestore()`.

```js
import { initializeApp, getApp, getApps, deleteApp } from 'firebase/app';

try { getApp(); } catch (e) { console.log(e.code); }

const main = initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
console.log(main.name, getApps().length);

const again = initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
console.log(again === main);

try { initializeApp({ projectId: 'demo-other', apiKey: 'demo-key' }); } catch (e) { console.log(e.code); }

const second = initializeApp({ projectId: 'demo-other', apiKey: 'demo-key' }, 'second');
console.log(getApps().map(a => a.name));

await deleteApp(second);
console.log(getApps().map(a => a.name), main.options.projectId);
```

```text
app/no-app
[DEFAULT] 1
true
app/duplicate-app
[ '[DEFAULT]', 'second' ]
[ '[DEFAULT]' ] demo-lab
```

Повторний `initializeApp` з тим самим конфігом повертає той самий об'єкт — тому гаряче перезавантаження у Vite не ламає застосунок. З іншим конфігом і тим самим іменем — помилка `app/duplicate-app`. Другий проєкт в одному процесі — це другий застосунок з власним іменем.

Admin SDK працює так само, але ініціалізується обліковими даними сервера:

| Де запущено | Як Admin SDK отримує права |
|---|---|
| Cloud Functions, Cloud Run, App Hosting | Автоматично: сервісний акаунт середовища (Application Default Credentials) |
| Власний сервер | `GOOGLE_APPLICATION_CREDENTIALS=/path/key.json` або `credential: cert(...)` |
| Емулятори | Облікові дані не потрібні: досить `projectId` і змінних `*_EMULATOR_HOST` |

Ключ сервісного акаунта — справжній секрет: з ним можна все. Він не потрапляє в клієнт, у репозиторій і в логи.

## 6. Тарифи і демо-проєкти

| | Spark | Blaze |
|---|---|---|
| Оплата | Безкоштовно | Плата за використання понад безкоштовні квоти |
| Firestore | 50 000 читань, 20 000 записів, 20 000 видалень на добу, 1 ГіБ | Ті самі безкоштовні квоти, далі за операції й гігабайти |
| Cloud Functions | Недоступні | Доступні |
| Cloud Storage | Нові бакети вимагають Blaze | Доступно |
| Зовнішні мережеві запити з функцій | — | Доступні |

Blaze не означає, що одразу треба платити: безкоштовні квоти лишаються. Але відкритий рахунок — це ризик. Обов'язковий захід — **бюджетне сповіщення** в Google Cloud Billing. Сповіщення не зупиняє витрати, воно лише попереджає.

**Демо-проєкт** — будь-який `projectId` з префіксом `demo-`. Емулятори працюють з ним без входу в акаунт, а запити до сервісів без емулятора відхиляються, тож випадково зачепити хмару неможливо. Для навчання й тестів у CI це найкращий вибір.

## 7. Коли Firebase — добрий вибір

| Добре підходить | Варто зважити інше |
|---|---|
| Мобільні й вебзастосунки з мінімальним бекендом | Складні звіти й аналітика поверх реляційних даних |
| Чати, колаборація, дашборди реального часу | Багато зв'язків між сутностями й транзакцій між ними |
| Офлайн-режим на клієнті | Жорсткі вимоги до розміщення даних або self-hosting |
| Прототипи й MVP | Дуже великі обсяги записів в один документ чи вузол |
| Невелика команда без DevOps | Передбачувана фіксована вартість важливіша за швидкість старту |

Firebase і власний бекенд не виключають один одного: Authentication + Firestore для клієнта, а важка логіка — у Cloud Functions або на Cloud Run з Admin SDK.

## 8. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Firebase — це база даних | Платформа з десятком сервісів; бази — лише два-три з них |
| `apiKey` треба ховати | Конфіг публічний за визначенням; захищають правила й App Check |
| Admin SDK можна використати в браузері | Admin SDK має повні права й потребує секретних облікових даних; лише сервер |
| Правила захищають і від Admin SDK | Admin SDK обходить правила повністю |
| Для навчання потрібен справжній проєкт | Демо-проєкт `demo-*` з емуляторами не вимагає ні акаунта, ні мережі |
| `initializeApp` двічі — завжди помилка | З тим самим конфігом повертає той самий застосунок; з іншим — `app/duplicate-app` |
| Blaze — одразу платно | Безкоштовні квоти лишаються, платиш понад них |
| Бюджетне сповіщення зупиняє витрати | Лише надсилає лист |
| Один проєкт на все: dev, staging, prod | Окремі проєкти ізолюють дані, правила й рахунки |
| Firestore — це Realtime Database нової версії | Дві різні бази з різними моделями даних, запитами й правилами |

## 9. Шпаргалка

| Що | Як |
|---|---|
| Застосунок | `initializeApp(config)`, `initializeApp(config, 'name')` |
| Взяти існуючий | `getApp()`, `getApp('name')`, `getApps()` |
| Видалити | `await deleteApp(app)` |
| Сервіс | `getFirestore(app)`, `getAuth(app)`, `getDatabase(app)`, `getStorage(app)` |
| Підключити емулятор | `connectFirestoreEmulator(db, '127.0.0.1', 8080)` та аналоги |
| Admin SDK | `initializeApp()` з `firebase-admin/app`, далі `getFirestore()` з `firebase-admin/firestore` |
| Admin SDK на емуляторі | `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIREBASE_DATABASE_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST` |
| Демо-проєкт | `--project demo-<name>` |
| REST Firestore | `GET /v1/projects/{p}/databases/(default)/documents/{path}` |
| Обійти правила в емуляторі | Заголовок `Authorization: Bearer owner` |

## Задачі для закріплення

Фрагменти коду — файли в `lab/` з розділу 2, емулятори запущено, дані перед кожним запуском очищено. Відповідь — що виведе `node file.mjs` або коротке пояснення.

### Рівень 1. Основи

**1.** Назвіть три сервіси Firebase, які можуть замінити власний сервер у простому застосунку нотаток, і що робить кожен.

**2.** Чому конфіг вебзастосунку Firebase не є секретом?

**3.** Що виведе скрипт?

```js
import { initializeApp, getApps } from 'firebase/app';
const app = initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
console.log(app.name, getApps().length);
```

**4.** Чим клієнтський SDK відрізняється від Admin SDK щодо правил безпеки?

**5.** Що виведе скрипт?

```js
import { getApp } from 'firebase/app';
try {
  getApp();
} catch (e) {
  console.log(e.code);
}
```

**6.** Що означає префікс `demo-` у `projectId`?

**7.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, getDoc } from 'firebase/firestore';
await setDoc(doc(db, 'notes', 'n1'), { title: 'First' });
const snap = await getDoc(doc(db, 'notes', 'n1'));
console.log(snap.exists(), snap.id, snap.data().title);
```

**8.** Для чого в проєкті реєструють окремі «застосунки» (web, Android, iOS)?

**9.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, getDoc } from 'firebase/firestore';
const snap = await getDoc(doc(db, 'notes', 'missing'));
console.log(snap.exists(), snap.data());
```

**10.** Які продукти Firebase не мають емулятора?

### Рівень 2. Застосунки й конфігурація

**11.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
const a = initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
const b = initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
console.log(a === b);
```

**12.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' });
try {
  initializeApp({ projectId: 'demo-lab', apiKey: 'other-key' });
} catch (e) {
  console.log(e.code);
}
```

**13.** Що виведе скрипт?

```js
import { initializeApp, getApps } from 'firebase/app';
initializeApp({ projectId: 'demo-a', apiKey: 'k' });
initializeApp({ projectId: 'demo-b', apiKey: 'k' }, 'b');
initializeApp({ projectId: 'demo-c', apiKey: 'k' }, 'c');
console.log(getApps().map(app => `${app.name}:${app.options.projectId}`).join(' '));
```

**14.** Що виведе скрипт?

```js
import { initializeApp, getApps, deleteApp } from 'firebase/app';
const temp = initializeApp({ projectId: 'demo-temp', apiKey: 'k' }, 'temp');
await deleteApp(temp);
console.log(getApps().length);
try {
  initializeApp({ projectId: 'demo-temp-2', apiKey: 'k' }, 'temp');
  console.log('created again');
} catch (e) {
  console.log(e.code);
}
```

**15.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, doc } from 'firebase/firestore';
const app = initializeApp({ apiKey: 'demo-key' });
try {
  doc(getFirestore(app), 'notes/a');
} catch (e) {
  console.log(e.code);
}
```

**16.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
const app = initializeApp({ projectId: 'demo-lab', apiKey: 'k' });
console.log(getFirestore(app) === getFirestore(app), getFirestore() === getFirestore(app));
```

**17.** Чому `getFirestore()` без аргументу працює лише тоді, коли є застосунок `[DEFAULT]`?

**18.** Чому для `dev`, `staging` і `prod` заводять окремі проєкти, а не окремі колекції в одному?

**19.** Що робить `authDomain` у конфігу і коли він потрібен?

**20.** Чим модульний SDK (v9+) кращий за `firebase/compat` для розміру бандла?

### Рівень 3. Клієнт, сервер, REST

**21.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, setDoc } from 'firebase/firestore';
await setDoc(doc(db, 'users', 'u1'), { name: 'Ann' });
const snap = await adminDb.doc('users/u1').get();
console.log(snap.exists, snap.data());
```

**22.** Що виведе скрипт? Зверніть увагу: в Admin SDK `exists` — властивість, а не метод.

```js
import { adminDb } from './admin.mjs';
await adminDb.collection('users').doc('u2').set({ name: 'Bob', age: 30 });
const snap = await adminDb.collection('users').doc('u2').get();
console.log(typeof snap.exists, snap.get('age'));
```

**23.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await adminDb.doc('items/i1').set({ count: 7, price: 2.5 });
const url = 'http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/items/i1';
const body = await fetch(url, { headers: { Authorization: 'Bearer owner' } }).then(r => r.json());
console.log(body.fields.count, body.fields.price);
```

**24.** Чому в REST-відповіді `integerValue` — рядок, а `doubleValue` — число?

**25.** Що виведе скрипт?

```js
const url = 'http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/items/none';
const response = await fetch(url, { headers: { Authorization: 'Bearer owner' } });
const body = await response.json();
console.log(response.status, body.error.status);
```

**26.** Що виведе скрипт?

```js
const base = 'http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents';
await fetch(`${base}/items?documentId=rest1`, {
  method: 'POST',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { name: { stringValue: 'Pen' }, qty: { integerValue: '4' } } }),
});
const { adminDb } = await import('./admin.mjs');
console.log((await adminDb.doc('items/rest1').get()).data());
```

**27.** Ключ сервісного акаунта потрапив у публічний репозиторій. Що може зробити той, хто його знайшов, і що треба зробити негайно?

**28.** Де Admin SDK бере облікові дані в Cloud Functions, якщо ключ ніде не вказано?

**29.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, getDoc } from 'firebase/firestore';
await adminDb.doc('config/app').set({ version: 2 });
const snap = await getDoc(doc(db, 'config/app'));
console.log(snap.data().version + 1);
```

**30.** Чому `doc(db, 'config/app')` і `doc(db, 'config', 'app')` вказують на один документ?

### Рівень 4. Тарифи, межі, вибір

**31.** Застосунку потрібні Cloud Functions. Який тариф обов'язковий і що це означає для рахунку?

**32.** Бюджетне сповіщення на 10 доларів спрацювало. Що станеться з проєктом?

**33.** Чому безкоштовні квоти Firestore рахують операції, а не запити?

**34.** Стартап хоче чат з офлайн-режимом і push-сповіщеннями, команда — два фронтенд-розробники. Які продукти Firebase знадобляться?

**35.** Бухгалтерський застосунок потребує складних звітів з групуваннями й з'єднаннями десятка таблиць. Чому Firestore тут — слабкий вибір і що можна взяти в екосистемі Firebase?

**36.** Що виведе скрипт?

```js
import { initializeApp as initAdmin, getApps as getAdminApps } from 'firebase-admin/app';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
initAdmin({ projectId: 'demo-lab' });
initAdmin({ projectId: 'demo-lab' }, 'reports');
console.log(getAdminApps().map(app => app.name));
```

**37.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
const first = initializeApp({ projectId: 'demo-lab' });
console.log(initializeApp({ projectId: 'demo-lab' }) === first);
try {
  initializeApp();
} catch (e) {
  console.log(e.code);
}
```

**38.** Порівняйте з задачами 11 і 12: чи відрізняється поведінка повторного `initializeApp` в Admin SDK від клієнтського? Чому `initializeApp()` без аргументів у задачі 37 впав?

**39.** Чому в навчальних і CI-тестах краще `demo-*`, ніж справжній dev-проєкт з емуляторами?

**40.** Назвіть два способи обмежити `apiKey`, хоча він і не секрет.

### Рівень 5. Практика

**41.** Напишіть скрипт, який створює два клієнтські застосунки для проєктів `demo-lab` і `demo-shop`, підключає обидва Firestore до емулятора, записує в кожен документ `meta/info` і показує, що дані проєктів не змішуються.

**42.** Напишіть скрипт, що через REST API емулятора створює документ `notes/r1` з полями `title` (рядок) і `done` (булеве), а читає його клієнтським SDK.

**43.** Поясніть, як змінилася б архітектура застосунку нотаток, якби замість Firebase був власний сервер на Express з PostgreSQL: які шари з'являються, які зникають.

**44.** Напишіть функцію `getServices(config, name)`, яка повертає `{ app, db }` і не падає, якщо застосунок з таким іменем уже створено.

**45.** Перелічіть, що треба зробити перед запуском проєкту на Blaze, щоб випадковий цикл у функції не з'їв бюджет.

**46.** Напишіть скрипт, що через Admin SDK пише документ, а через клієнтський SDK читає його і порівнює `updateTime` з REST-відповіді з тим, що повертає Admin SDK.

**47.** Чим відрізняються три способи звернення до Firestore з серверного коду: Admin SDK, клієнтський SDK у Node, REST API? Коли кожен доречний?

**48.** Напишіть скрипт, що показує: після `deleteApp` сервіс Firestore цього застосунку більше не можна використовувати.

**49.** Команда хоче тримати конфіг Firebase у `.env` і не комітити його. Чи має це сенс для безпеки? Що варто тримати в секреті насправді?

**50.** Опишіть, як розкласти невеликий інтернет-магазин на продукти Firebase: каталог, кошик, замовлення, оплата, листи, адмінка, зображення.

### Відповіді

**1.** Authentication — реєстрація і вхід, видає токен користувача. Cloud Firestore — збереження нотаток, клієнт читає й пише напряму. Security Rules — перевіряють кожну операцію, наприклад «читати нотатку може лише власник». Для розміщення сайту — Hosting.

**2.** Конфіг вбудовано в JavaScript кожної сторінки, і будь-хто бачить його в DevTools. Він лише вказує, до якого проєкту звертатися. Що можна зробити з даними, вирішують правила безпеки, а App Check відсікає запити не від справжнього застосунку.

**3.**

```text
[DEFAULT] 1
```

**4.** Клієнтський SDK діє від імені користувача (або анонімно), і кожну операцію перевіряють правила безпеки. Admin SDK діє від імені сервісного акаунта з повними правами, правила для нього не виконуються взагалі.

**5.**

```text
app/no-app
```

**6.** Проєкт не існує в хмарі. Емулятори працюють з ним без входу й без облікових даних, а звернення до неемульованих сервісів відхиляються — випадково зачепити продакшн неможливо.

**7.**

```text
true n1 First
```

**8.** Кожна реєстрація отримує власний `appId` і налаштування платформи: для Android — пакет і SHA-відбитки, для iOS — bundle ID і APNs, для web — домени. Це потрібно для входу через провайдерів, FCM, App Check і аналітики. Користувачі й дані в усіх застосунків проєкту спільні.

**9.**

```text
false undefined
```

Неіснуючий документ — не помилка: знімок є, `exists()` повертає `false`, `data()` — `undefined`.

**10.** Cloud Messaging, Remote Config, App Check, Analytics, Crashlytics, Performance Monitoring.

**11.**

```text
true
```

**12.**

```text
app/duplicate-app
```

**13.**

```text
[DEFAULT]:demo-a b:demo-b c:demo-c
```

**14.**

```text
0
created again
```

Після `deleteApp` ім'я звільняється.

**15.**

```text
invalid-argument
```

**16.**

```text
true true
```

Сервіс кешується на застосунок: повторний виклик повертає той самий екземпляр. `getFirestore()` без аргументу бере `[DEFAULT]`.

**17.** Без аргументу функції сервісів беруть `getApp()`, а той шукає `[DEFAULT]`. Для іменованих застосунків сервіс треба брати явно: `getFirestore(getApp('b'))`.

**18.** Проєкт — межа правил, користувачів Authentication, квот і рахунку. В одному проєкті тестові правила потрапили б і на продакшн-дані, тестові користувачі змішалися б зі справжніми, а помилкове навантаження з тестів вичерпало б квоти продакшну.

**19.** Домен, на якому працюють сторінки входу Firebase Authentication для `signInWithPopup` і `signInWithRedirect` (обробник `/__/auth/handler`). Для входу паролем або анонімно він не використовується, але для OAuth-провайдерів обов'язковий.

**20.** Модульні функції імпортуються окремо, і збирач викидає невикористані (tree shaking). У compat-SDK усі методи висять на об'єктах, тож до бандла потрапляє весь сервіс.

**21.**

```text
true { name: 'Ann' }
```

**22.**

```text
boolean 30
```

**23.**

```text
{ integerValue: '7' } { doubleValue: 2.5 }
```

**24.** Firestore зберігає цілі як 64-бітні. JSON-число в JavaScript точне лише до 2^53, тому REST передає ціле рядком, щоб не втратити точність. Дробові числа — подвійної точності, як і JSON-числа, тому передаються числом.

**25.**

```text
404 NOT_FOUND
```

**26.**

```text
{ name: 'Pen', qty: 4 }
```

**27.** Отримати повний доступ до всіх сервісів проєкту від імені сервісного акаунта: читати й видаляти будь-які дані, створювати користувачів, деплоїти. Негайно — видалити ключ у Google Cloud Console (IAM → Service Accounts → Keys), створити новий за потреби, перевірити журнали аудиту, вичистити ключ з історії репозиторію.

**28.** З Application Default Credentials: середовище виконання надає токен сервісного акаунта функції через сервер метаданих, і `initializeApp()` без аргументів його підхоплює.

**29.**

```text
3
```

**30.** Шлях документа — це чергування `колекція/документ/колекція/документ`. `doc` приймає шлях одним рядком або сегментами, і склеює їх через `/`.

**31.** Blaze. Безкоштовні квоти лишаються, але все понад них оплачується з прив'язаної платіжної картки, і жорсткої межі витрат за замовчуванням немає.

**32.** Нічого: сповіщення лише надсилає лист. Проєкт працює далі й продовжує витрачати. Щоб зупиняти витрати автоматично, налаштовують Pub/Sub-сповіщення бюджету і функцію, що вимикає білінг або сервіси.

**33.** Тарифікація Firestore залежить від роботи сервера: кожен прочитаний документ — окреме читання. Запит, що повернув 100 документів, — 100 читань. Тому вартість залежить від моделювання даних, а не від кількості викликів.

**34.** Authentication — вхід. Firestore — повідомлення, слухачі реального часу й офлайн-кеш. Security Rules — доступ до кімнат. Cloud Functions — тригер на нове повідомлення, що надсилає push через FCM. Cloud Storage — вкладення. Hosting — вебверсія.

**35.** Firestore не має з'єднань, групувань і довільних агрегацій: кожен звіт довелося б будувати денормалізацією або вивантажувати дані на клієнт. В екосистемі Firebase є Data Connect — PostgreSQL з GraphQL-схемою, або дані можна експортувати з Firestore у BigQuery для аналітики.

**36.**

```text
[ '[DEFAULT]', 'reports' ]
```

**37.**

```text
true
app/invalid-app-options
```

**38.** Не відрізняється: обидва SDK повертають наявний застосунок для того самого конфігу й кидають `app/duplicate-app` для іншого. `initializeApp()` без аргументів, коли `[DEFAULT]` уже створено з явним конфігом, Admin SDK відхиляє з `app/invalid-app-options`: без аргументів він хоче взяти облікові дані й проєкт із середовища, а це суперечить наявному застосунку. У серверному коді, що може ініціалізуватися кілька разів, надійніше `getApps().length ? getApp() : initializeApp()`.

**39.** `demo-*` не потребує облікових даних і акаунта Google, тому працює в будь-якому CI. А головне — запити до сервісів без емулятора не підуть у справжній проєкт: помилка в налаштуванні не зіпсує dev-дані й не витратить квоти.

**40.** У Google Cloud Console → APIs & Services → Credentials: обмежити ключ за HTTP-рефералами (доменами сайту) або за пакетом/bundle ID застосунку, і обмежити список API, до яких ключ дає доступ.

**41.**

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc } from 'firebase/firestore';

function open(projectId) {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, projectId);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return db;
}

const lab = open('demo-lab');
const shop = open('demo-shop');
await setDoc(doc(lab, 'meta/info'), { owner: 'lab' });
await setDoc(doc(shop, 'meta/info'), { owner: 'shop' });
console.log((await getDoc(doc(lab, 'meta/info'))).data(), (await getDoc(doc(shop, 'meta/info'))).data());
```

```text
{ owner: 'lab' } { owner: 'shop' }
```

Один емулятор Firestore тримає дані кожного проєкту окремо.

**42.**

```js
import { db } from './client.mjs';
import { doc, getDoc } from 'firebase/firestore';

const base = 'http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents';
await fetch(`${base}/notes?documentId=r1`, {
  method: 'POST',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { title: { stringValue: 'From REST' }, done: { booleanValue: false } } }),
});
console.log((await getDoc(doc(db, 'notes/r1'))).data());
```

```text
{ title: 'From REST', done: false }
```

**43.** З'являються: сервер з маршрутами, власна автентифікація (сесії або JWT, хешування паролів), шар доступу до бази й міграції, перевірка прав у кожному обробнику, розгортання й масштабування сервера, WebSocket для реального часу. Зникають: правила безпеки як окрема мова, обмеження запитів Firestore (з'являються JOIN і довільні агрегації), тарифікація за документи. Клієнт перестає бути клієнтом бази — він говорить з вашим API.

**44.**

```js
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

function getServices(config, name = '[DEFAULT]') {
  const app = getApps().some(a => a.name === name) ? getApp(name) : initializeApp(config, name);
  return { app, db: getFirestore(app) };
}

const first = getServices({ projectId: 'demo-lab', apiKey: 'k' }, 'main');
const second = getServices({ projectId: 'demo-lab', apiKey: 'k' }, 'main');
console.log(first.app === second.app, first.db === second.db);
```

```text
true true
```

**45.** Бюджет зі сповіщеннями на кількох порогах; за потреби — автоматичне вимкнення білінгу через Pub/Sub і функцію. Обмеження `maxInstances` у функціях. Перевірка, що тригер Firestore не пише в документ, який сам його запускає (або має умову виходу). Квоти API в Cloud Console. Моніторинг кількості викликів і читань у перші дні.

**46.**

```js
import { db } from './client.mjs';
import { adminDb } from './admin.mjs';
import { doc, getDoc } from 'firebase/firestore';

const result = await adminDb.doc('notes/t1').set({ title: 'Timed' });
const viaClient = await getDoc(doc(db, 'notes/t1'));
const viaRest = await fetch('http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/notes/t1', {
  headers: { Authorization: 'Bearer owner' },
}).then(r => r.json());
const viaAdmin = await adminDb.doc('notes/t1').get();
console.log(viaClient.data().title);
console.log(result.writeTime.isEqual(viaAdmin.updateTime));
console.log(viaRest.updateTime.slice(-8), String(viaAdmin.updateTime.nanoseconds).padStart(9, '0'));
```

```text
Timed
true
.776322Z 776322000
```

**47.** Admin SDK — для довіреного серверного коду: повні права, без правил, з обліковими даними сервісного акаунта. Клієнтський SDK у Node — коли сервер діє від імені конкретного користувача і правила мають перевірятися, або для інтеграційних тестів клієнтської логіки. REST API — для середовищ без SDK (інша мова, edge-функції), для налагодження і скриптів на `curl`.

**48.**

```js
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, getDoc } from 'firebase/firestore';

const app = initializeApp({ projectId: 'demo-lab', apiKey: 'k' }, 'short');
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
await deleteApp(app);
try {
  await getDoc(doc(db, 'notes/a'));
} catch (e) {
  console.log(e.code);
}
```

```text
failed-precondition
```

Код `failed-precondition` означає, що клієнт Firestore уже зупинено.

**49.** Для безпеки — ні: конфіг однаково потрапить у бандл і в браузер. `.env` зручний для перемикання між dev/staging/prod. Секретом є ключі сервісного акаунта, токени сторонніх API (платежі, пошта) і секрети функцій — їх тримають у Secret Manager, а не в коді.

**50.** Каталог — Firestore, колекція `products`, читання для всіх. Кошик — підколекція `users/{uid}/cart` або локальний стан. Замовлення — `orders`, створює Cloud Function після оплати, клієнт лише читає свої. Оплата — HTTP-функція для створення платежу і вебхук від платіжного сервісу. Листи — тригер на нове замовлення. Адмінка — окремий застосунок, доступ за custom claim `admin`. Зображення — Cloud Storage, мініатюри робить функція. Вхід — Authentication. Сайт — Hosting або App Hosting.
