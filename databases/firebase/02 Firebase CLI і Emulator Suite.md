# Firebase CLI і Emulator Suite

Firebase CLI (`firebase-tools`) — інструмент командного рядка, яким створюють конфігурацію проєкту, запускають локальні емулятори, деплоять правила, індекси, функції й хостинг. Emulator Suite — набір локальних копій сервісів Firebase: Authentication, Firestore, Realtime Database, Storage, Functions, Hosting та інших. Нотатка пояснює, як влаштовані `firebase.json` і `.firebaserc`, як CLI вибирає проєкт, як запускати емулятори через `emulators:start` і `emulators:exec`, які змінні оточення вони виставляють, як підключити до них клієнтський SDK і Admin SDK, як зберігати й відновлювати дані, як очищати їх між тестами через REST, що робить демо-проєкт, і як усе це запускається в CI.

Пов'язані нотатки: [[01 Firebase як платформа|Firebase як платформа]], [[09 Тестування правил|Тестування правил]], [[12 Cloud Functions|Cloud Functions]], [[13 Hosting і App Hosting|Hosting і App Hosting]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти емулятори

### Емулятор — справжній сервер на своєму комп'ютері

Емулятор Firestore — це Java-процес, що реалізує той самий протокол, що й хмарний Firestore: gRPC для SDK, REST для HTTP. SDK не знає, що говорить з емулятором, — йому лише дали іншу адресу. Тому код, перевірений на емуляторі, без змін працює з хмарою.

### Емулятор — пісочниця, яку можна зламати

На емуляторі можна стерти всі дані одним HTTP-запитом, створити тисячу користувачів за секунду, переписати правила й одразу перевірити їх. Нічого не коштує, нічого не зачіпає продакшн. Навчання, налагодження правил, інтеграційні тести в CI — його територія.

### Емулятор — не точна копія хмари

Емулятор не моделює квоти, затримки мережі, обмеження частоти записів в один документ, вартість і масштаб. Індекси він не вимагає: складений запит, що в хмарі впаде з вимогою створити індекс, на емуляторі пройде. Тому емулятор відповідає на питання «чи правильна логіка», а не «чи витримає продакшн».

### Ключовий приклад чотирма способами

Один і той самий скрипт `env.mjs` запускається всередині `emulators:exec`. Він виводить змінні оточення, які CLI виставив для дочірнього процесу. Конфіг — окрема тека `ci/` з іншими портами, щоб не заважати емуляторам, що вже працюють.

```json
{
  "firestore": { "rules": "firestore.rules" },
  "emulators": {
    "auth": { "port": 9198 },
    "firestore": { "port": 8180 },
    "hub": { "port": 4410 },
    "logging": { "port": 4510 },
    "ui": { "enabled": false }
  }
}
```

```js
const keys = Object.keys(process.env).filter(k => /EMULATOR|GCLOUD_PROJECT|FIREBASE_CONFIG/.test(k)).sort();
for (const key of keys) console.log(`${key}=${process.env[key]}`);
```

```bash
npx firebase emulators:exec --project demo-ci "node env.mjs" 2>&1 | grep -v Stopping
```

```text
i  emulators: Starting emulators: auth, firestore
i  emulators: Detected demo project ID "demo-ci", emulated services will use a demo configuration and attempts to access non-emulated services for this project will fail.
i  firestore: Firestore Emulator logging to firestore-debug.log
✔  firestore: Firestore Emulator was started in standard edition.
✔  firestore: Firestore Emulator UI websocket is running on 9151.
i  Running script: node env.mjs
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9198
FIREBASE_CONFIG={"projectId":"demo-ci","storageBucket":"demo-ci.appspot.com","databaseURL":"https://demo-ci.firebaseio.com"}
FIREBASE_EMULATOR_HUB=127.0.0.1:4410
FIREBASE_FIRESTORE_EMULATOR_ADDRESS=127.0.0.1:8180
FIRESTORE_EMULATOR_HOST=127.0.0.1:8180
GCLOUD_PROJECT=demo-ci
✔  Script exited successfully (code 0)
i  emulators: Shutting down emulators.
```

Чотири погляди на те, що сталося:

1. **Процес.** CLI запустив емулятори Auth і Firestore, дочекався готовності, виконав скрипт, зупинив емулятори й повернув код виходу скрипту.
2. **Змінні оточення.** `FIRESTORE_EMULATOR_HOST` і `FIREBASE_AUTH_EMULATOR_HOST` — ті самі змінні, які читає Admin SDK: серверний код автоматично піде в емулятор. `GCLOUD_PROJECT` і `FIREBASE_CONFIG` дають `initializeApp()` без аргументів знати проєкт.
3. **Проєкт.** `demo-ci` — демо-проєкт: облікових даних не треба, звернення до неемульованих сервісів відхиляються.
4. **Хаб.** `FIREBASE_EMULATOR_HUB` — адреса центрального процесу, що знає про всі запущені емулятори. Через нього працюють `emulators:export` і бібліотека `@firebase/rules-unit-testing`.

## 2. Встановлення і вхід

```bash
npm i -D firebase-tools
npx firebase --version
npx firebase login
npx firebase login:ci
```

| Спосіб | Коли |
|---|---|
| `npm i -g firebase-tools` | Один CLI на машині |
| `npm i -D firebase-tools` + `npx firebase` | Версія закріплена в проєкті, однакова в команди й CI |
| Автономний бінарник (`curl -sL firebase.tools \| bash`) | Машина без Node |

`firebase login` відкриває браузер і зберігає токен користувача. Для емуляторів з демо-проєктом вхід не потрібен. Для деплою з CI замість застарілого `login:ci` використовують сервісний акаунт: змінна `GOOGLE_APPLICATION_CREDENTIALS` з шляхом до ключа або Workload Identity Federation у GitHub Actions.

Емулятори Firestore, Realtime Database і Storage написано на Java: `firebase-tools` 16 вимагає JDK 25 або новішої. Самі емулятори CLI завантажує при першому запуску в `~/.cache/firebase/emulators/`.

```bash
npx firebase --version
```

```text
16.0.1
```

## 3. `firebase.json` і `.firebaserc`

`firebase init` інтерактивно питає, які продукти потрібні, і створює файли. Результат — звичайний JSON, який можна писати руками:

```json
{
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "database": { "rules": "database.rules.json" },
  "storage": { "rules": "storage.rules" },
  "functions": [{ "source": "functions", "codebase": "default", "runtime": "nodejs24" }],
  "hosting": {
    "public": "dist",
    "rewrites": [{ "source": "**", "destination": "/index.html" }]
  },
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "database": { "port": 9000 },
    "storage": { "port": 9199 },
    "functions": { "port": 5001 },
    "hosting": { "port": 5050 },
    "ui": { "enabled": true, "port": 4000 },
    "singleProjectMode": true
  }
}
```

| Ключ | Що описує |
|---|---|
| `firestore.rules`, `firestore.indexes` | Файли правил і індексів для деплою і для емулятора |
| `database.rules` | Правила Realtime Database |
| `storage.rules` | Правила Cloud Storage |
| `functions` | Де код функцій, середовище виконання, кілька кодових баз |
| `hosting` | Тека статики, переписування адрес, заголовки |
| `emulators.*.port` | Порти; `host` — інтерфейс (`0.0.0.0` для контейнерів) |
| `emulators.ui` | Emulator UI — вебпанель з даними й логами |
| `emulators.singleProjectMode` | Попереджати, якщо клієнт ходить в інший `projectId` |

`.firebaserc` зберігає псевдоніми проєктів:

```json
{
  "projects": {
    "default": "shop-dev-1a2b3",
    "staging": "shop-staging-4c5d6",
    "prod": "shop-prod-7e8f9"
  }
}
```

Як CLI вибирає проєкт, від найсильнішого:

1. Прапорець `--project <id або псевдонім>` (`-P`).
2. Активний проєкт теки, вибраний `firebase use <псевдонім>`.
3. Псевдонім `default` з `.firebaserc`.

Порт 5000, стандартний для Hosting, на macOS зайнятий AirPlay Receiver, тому в лабораторії Hosting слухає 5050.

## 4. `emulators:start` і `emulators:exec`

```bash
npx firebase emulators:start --project demo-lab
npx firebase emulators:start --only auth,firestore --project demo-lab
npx firebase emulators:start --import=./seed --export-on-exit --project demo-lab
npx firebase emulators:exec --only firestore --project demo-lab "npm test"
npx firebase emulators:export ./snapshot --project demo-lab
```

| Команда | Що робить |
|---|---|
| `emulators:start` | Запускає емулятори й чекає `Ctrl+C`. Для розробки |
| `emulators:exec "cmd"` | Запускає, виконує команду, зупиняє, повертає код виходу команди. Для тестів і CI |
| `--only a,b` | Лише вказані емулятори; без прапорця — усі, описані в `firebase.json` |
| `--import=dir` | Завантажити дані з теки експорту |
| `--export-on-exit[=dir]` | Зберегти дані при зупинці |
| `emulators:export dir` | Зберегти дані з запущених емуляторів, не зупиняючи |
| `--inspect-functions` | Налагоджувач Node для емулятора Functions |
| `--log-verbosity=QUIET` | Менше повідомлень |

Код виходу `emulators:exec` — код виходу команди. Тому `emulators:exec "npm test"` у CI падає, коли падають тести:

```bash
npx firebase emulators:exec --only firestore --project demo-ci "node -e 'process.exit(3)'" > /dev/null 2>&1
echo "exit code: $?"
```

```text
exit code: 3
```

Порти, які займає набір: самі емулятори, хаб (`4400`), логування (`4500`), вебсокети Firestore і UI (`9150`). Якщо порт зайнятий, CLI не стартує з повідомленням «port taken».

## 5. Підключення SDK

### Клієнтський SDK

```js
connectAuthEmulator(auth, 'http://127.0.0.1:9099');
connectFirestoreEmulator(db, '127.0.0.1', 8080);
connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
connectStorageEmulator(storage, '127.0.0.1', 9199);
connectFunctionsEmulator(functions, '127.0.0.1', 5001);
```

Підключення має відбутися до першої операції з сервісом. Після першого запиту змінити адресу вже не можна:

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, getDoc } from 'firebase/firestore';

const db = getFirestore(initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' }));
connectFirestoreEmulator(db, '127.0.0.1', 8080);
await getDoc(doc(db, 'notes/a'));

connectFirestoreEmulator(db, '127.0.0.1', 8080);
console.log('same address: ok');

try {
  connectFirestoreEmulator(db, '127.0.0.1', 8081);
} catch (e) {
  console.log(e.code);
}
```

```text
same address: ok
[2026-12-22T17:28:12.616Z]  @firebase/firestore: Firestore (13.5.0): Host has been set in both settings() and connectFirestoreEmulator(), emulator host will be used.
failed-precondition
```

Повторний виклик з тією ж адресою нічого не робить — це зручно при гарячому перезавантаженні. Інша адреса після старту — `failed-precondition`.

Якщо емулятор не підключено, демо-проєкт піде в хмару і отримає відмову:

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

const db = getFirestore(initializeApp({ projectId: 'demo-lab', apiKey: 'demo-key' }));
try {
  await getDoc(doc(db, 'notes/a'));
} catch (e) {
  console.log('code:', e.code);
}
```

```text
[2026-12-22T17:28:13.641Z]  @firebase/firestore: Firestore (13.5.0): GrpcConnection RPC 'Listen' stream 0x638a6645 error. Code: 7 Message: 7 PERMISSION_DENIED: Permission denied on the service.
[2026-12-22T17:28:13.642Z]  @firebase/firestore: Firestore (13.5.0): Could not reach Cloud Firestore backend. Connection failed 1 times. Most recent error: FirebaseError: [code=permission-denied]: 7 PERMISSION_DENIED: Permission denied on the service.
This typically indicates that your device does not have a healthy Internet connection at the moment. The client will operate in offline mode until it is able to successfully connect to the backend.
code: unavailable
```

Клієнт вирішив, що мережі немає, і перейшов у режим офлайн: `getDoc` без кешу закінчується `unavailable`. Це типова картина забутого `connectFirestoreEmulator`.

### Admin SDK

Admin SDK не має функцій `connect…`: він читає змінні оточення при створенні сервісу.

| Змінна | Сервіс |
|---|---|
| `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` | Firestore |
| `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` | Authentication |
| `FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000` | Realtime Database |
| `FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199` | Storage |

`emulators:exec` і емулятор Functions виставляють їх самі. Змінну треба задати до `getFirestore()` — тому в `lab/admin.mjs` вона стоїть перед ініціалізацією.

## 6. Дані емуляторів

### Експорт і імпорт

```js
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const db = getFirestore(initializeApp());
await db.doc('notes/a').set({ title: 'Seeded' });
console.log('seeded');
```

```js
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const db = getFirestore(initializeApp());
console.log((await db.doc('notes/a').get()).data());
```

```bash
rm -rf data
npx firebase emulators:exec --only firestore --project demo-ci --export-on-exit=./data "node seed.mjs" 2>&1 | grep -E "seeded|Export complete"
ls data data/firestore_export
npx firebase emulators:exec --only firestore --project demo-ci --import=./data "node read.mjs" 2>&1 | grep -E "Importing|Seeded"
```

```text
seeded
✔  emulators: Export complete.
✔  Export complete
data:
firebase-export-metadata.json
firestore_export

data/firestore_export:
all_namespaces
firestore_export.overall_export_metadata
i  firestore: Importing data from ./ci/data/firestore_export/firestore_export.overall_export_metadata
{ title: 'Seeded' }
```

Експорт — тека з метаданими і даними кожного емулятора. Її комітять у репозиторій як початкові дані для розробки, або генерують скриптом-сідером перед тестами. Імпорт при запуску плюс `--export-on-exit` дають «постійну» локальну базу між перезапусками.

### Очищення через REST

Між тестами дані стирають HTTP-запитами до самих емуляторів:

| Емулятор | Запит |
|---|---|
| Firestore | `DELETE http://127.0.0.1:8080/emulator/v1/projects/{p}/databases/(default)/documents` |
| Auth | `DELETE http://127.0.0.1:9099/emulator/v1/projects/{p}/accounts` |
| Realtime Database | `PUT http://127.0.0.1:9000/.json?ns={p}` з тілом `null` і `Authorization: Bearer owner` |
| Storage | `POST http://127.0.0.1:9199/internal/reset` |

```js
import { adminDb, adminAuth } from './admin.mjs';

await adminDb.doc('notes/x').set({ title: 'temp' });
await adminAuth.createUser({ email: 'temp@example.com', password: 'secret123' });

await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-lab/databases/(default)/documents', { method: 'DELETE' });
await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/accounts', { method: 'DELETE' });

const notes = await adminDb.collection('notes').get();
const users = await adminAuth.listUsers();
console.log(notes.size, users.users.length);
```

```text
0 0
```

### Інші службові адреси

| Адреса | Що дає |
|---|---|
| `GET :4400/emulators` | Хаб: які емулятори запущено і де |
| `GET :9099/emulator/v1/projects/{p}/oobCodes` | Листи підтвердження й скидання пароля, які «надіслав» Auth. Очищення акаунтів їх не стирає — фільтруйте за `email` |
| `GET :9099/emulator/v1/projects/{p}/verificationCodes` | SMS-коди для входу телефоном |
| Заголовок `Authorization: Bearer owner` | Запит до Firestore чи RTDB в обхід правил |

```js
const hub = await fetch('http://127.0.0.1:4400/emulators').then(r => r.json());
for (const [name, info] of Object.entries(hub)) console.log(name, info.port);
```

```text
hub 4400
logging 4500
extensions 5001
auth 9099
functions 5001
firestore 8080
database 9000
hosting 5050
storage 9199
eventarc 9299
tasks 9499
```

## 7. Правила на емуляторі

Емулятор Firestore стежить за файлом правил з `firebase.json` і перезавантажує їх при зміні — у лозі з'являється «Rules updated». Помилка правил повертається клієнту з номером рядка, що відмовив:

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

```js
import { db } from './client.mjs';
import { doc, getDoc } from 'firebase/firestore';

try {
  await getDoc(doc(db, 'notes/a'));
} catch (e) {
  console.log(e.code);
  console.log(e.message.trim());
}
```

```text

```

`false for 'get' @ L5` — правило в рядку 5 дало `false` для операції `get`. На хмарі деталей немає: лише `Missing or insufficient permissions`. Повний розбір правил — у [[08 Security Rules|Security Rules]].

## 8. Емулятори в CI

```yaml
name: test
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 24
          cache: npm
      - uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: 25
      - uses: actions/cache@v4
        with:
          path: ~/.cache/firebase/emulators
          key: emulators-${{ hashFiles('package-lock.json') }}
      - run: npm ci
      - run: npx firebase emulators:exec --project demo-ci "npm test"
```

Що тут важливо:

- `demo-ci` — облікові дані не потрібні, секрети в CI не потрібні.
- Java ставиться окремо: на чистому раннері її версії може бути недостатньо.
- Кешування `~/.cache/firebase/emulators` економить завантаження JAR-файлів.
- `emulators:exec` повертає код виходу тестів, тож крок падає разом з ними.

## 9. Деплой

```bash
npx firebase deploy
npx firebase deploy --only firestore:rules
npx firebase deploy --only firestore:indexes,storage
npx firebase deploy --only functions:createOrder
npx firebase deploy --only hosting --project prod
npx firebase hosting:channel:deploy preview-42
```

`deploy` без `--only` розгортає все, що описано в `firebase.json`. На практиці майже завжди вказують `--only`: правила, індекси, функції й хостинг мають різні ризики й різних власників. Перед деплоєм правил їх перевіряють тестами на емуляторі ([[09 Тестування правил|Тестування правил]]).

## 10. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Емулятор вимагає ті самі індекси, що й хмара | Емулятор виконує складені запити без індексів; вимогу індексу видно лише в хмарі |
| `connectFirestoreEmulator` можна викликати будь-коли | Лише до першої операції; інша адреса після старту — `failed-precondition` |
| Admin SDK треба явно підключати функцією | Admin SDK читає змінні `*_EMULATOR_HOST` при створенні сервісу |
| Дані емулятора зберігаються між запусками | Лише з `--export-on-exit` і `--import` |
| `emulators:exec` завжди завершується успіхом | Повертає код виходу команди |
| Для емуляторів потрібен вхід у Google | З `demo-*` — ні |
| Емулятор моделює ліміти й вартість | Не моделює квоти, затримки, ліміти записів і масштаб |
| Забутий емулятор дасть зрозумілу помилку | Клієнт іде в хмару, отримує відмову і переходить в офлайн: `unavailable` |
| `firebase deploy` — безпечно розгорнути «все, що змінилося» | Розгортає все з `firebase.json`; потрібен `--only` |
| Порт 5000 для Hosting вільний | На macOS його займає AirPlay Receiver |

## 11. Шпаргалка

| Що | Як |
|---|---|
| Версія | `npx firebase --version` |
| Створити конфіг | `npx firebase init` |
| Вибрати проєкт | `--project <id>`, `firebase use <alias>` |
| Запустити емулятори | `npx firebase emulators:start --project demo-lab` |
| Тільки деякі | `--only auth,firestore` |
| Тести з емуляторами | `npx firebase emulators:exec --project demo-ci "npm test"` |
| Зберегти дані | `--export-on-exit=./seed`, `emulators:export ./seed` |
| Відновити дані | `--import=./seed` |
| Очистити Firestore | `DELETE :8080/emulator/v1/projects/{p}/databases/(default)/documents` |
| Очистити Auth | `DELETE :9099/emulator/v1/projects/{p}/accounts` |
| Листи Auth | `GET :9099/emulator/v1/projects/{p}/oobCodes` |
| Хаб | `GET :4400/emulators` |
| Обійти правила | `Authorization: Bearer owner` |
| Деплой частини | `npx firebase deploy --only firestore:rules` |

## Задачі для закріплення

Фрагменти коду — файли в `lab/` (емулятори запущено командою `emulators:start`), команди з `emulators:exec` — у теці `lab/ci/` з конфігом з розділу 1. Дані перед кожним запуском очищено.

### Рівень 1. Основи

**1.** Чим `emulators:start` відрізняється від `emulators:exec`?

**2.** Що виведе команда (у теці `ci/`)?

```bash
npx firebase emulators:exec --only firestore --project demo-ci "node -e 'console.log(process.env.FIRESTORE_EMULATOR_HOST)'" 2>&1 | grep 127
```

**3.** Чому для лабораторії вибрано `projectId` з префіксом `demo-`?

**4.** Що виведе команда?

```bash
npx firebase emulators:exec --only firestore --project demo-ci "node -e 'console.log(process.env.GCLOUD_PROJECT)'" 2>&1 | grep demo
```

**5.** Де CLI зберігає завантажені JAR-файли емуляторів?

**6.** Що виведе скрипт?

```js
const hub = await fetch('http://127.0.0.1:4400/emulators').then(r => r.json());
console.log(Object.keys(hub).includes('firestore'), hub.firestore.port);
```

**7.** Навіщо `firebase-tools` ставити як залежність розробки проєкту, а не глобально?

**8.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await adminDb.doc('notes/a').set({ title: 'A' });
await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-lab/databases/(default)/documents', { method: 'DELETE' });
console.log((await adminDb.doc('notes/a').get()).exists);
```

**9.** Яка мова потрібна для емуляторів Firestore, RTDB і Storage, і якої версії?

**10.** Що станеться з даними емулятора після `Ctrl+C`, якщо його запустили без прапорців?

### Рівень 2. Конфігурація

**11.** У `firebase.json` описано `firestore` і `auth` в `emulators`, а в `.firebaserc` є `default`. Який проєкт використає `npx firebase emulators:start --project demo-lab`?

**12.** Що виведе команда?

```bash
npx firebase emulators:exec --project demo-ci "node -e 'console.log(process.env.FIREBASE_AUTH_EMULATOR_HOST)'" 2>&1 | grep 127
```

**13.** Що виведе команда? У `ci/firebase.json` немає секції `database`.

```bash
npx firebase emulators:exec --project demo-ci "node -e 'console.log(String(process.env.FIREBASE_DATABASE_EMULATOR_HOST))'" 2>&1 | grep -E "^(undefined|127)"
```

**14.** Як змінити порт емулятора Firestore на 8181?

**15.** Що виведе команда?

```bash
npx firebase emulators:exec --only firestore --project demo-ci "node -e 'console.log(JSON.parse(process.env.FIREBASE_CONFIG).projectId)'" 2>&1 | grep demo
```

**16.** Навіщо `"host": "0.0.0.0"` в налаштуваннях емулятора при запуску в Docker?

**17.** Що робить `singleProjectMode`?

**18.** У `.firebaserc` є псевдоніми `default`, `staging`, `prod`. Як задеплоїти лише правила Firestore на staging?

**19.** Що виведе команда?

```bash
npx firebase emulators:exec --only firestore --project demo-ci "node -e 'process.exit(0)'" > /dev/null 2>&1; echo $?
npx firebase emulators:exec --only firestore --project demo-ci "node -e 'process.exit(2)'" > /dev/null 2>&1; echo $?
```

**20.** Чому в CI зручніше `emulators:exec`, ніж `emulators:start &` у фоні і потім тести?

### Рівень 3. Підключення SDK

**21.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const db = getFirestore(initializeApp({ projectId: 'demo-lab', apiKey: 'k' }));
getDoc(doc(db, 'notes/early')).catch(() => {});
try {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  console.log('connected');
} catch (e) {
  console.log(e.code);
}
process.exit(0);
```

**22.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, setDoc } from 'firebase/firestore';
const db = getFirestore(initializeApp({ projectId: 'demo-lab', apiKey: 'k' }));
connectFirestoreEmulator(db, '127.0.0.1', 8080);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
await setDoc(doc(db, 'notes/twice'), { ok: true });
console.log('written');
```

**23.** Що виведе скрипт?

```js
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
const { initializeApp } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore(initializeApp({ projectId: 'demo-lab' }));
await db.doc('notes/env').set({ via: 'env' });
const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/notes/env', { headers: { Authorization: 'Bearer owner' } });
console.log(r.status, (await r.json()).fields.via.stringValue);
```

**24.** У Vite-застосунку `connectFirestoreEmulator` викликано в модулі, який при гарячому перезавантаженні виконується знову. Чи буде помилка? Чому?

**25.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
const cred = await createUserWithEmailAndPassword(auth, 'kate@example.com', 'secret123');
const { adminAuth } = await import('./admin.mjs');
const { users } = await adminAuth.listUsers();
console.log(cred.user.email, users.length, users[0].uid === cred.user.uid);
```

**26.** Як зробити, щоб застосунок підключався до емуляторів лише в розробці?

**27.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
const email = `lee-${Date.now()}@example.com`;
const cred = await createUserWithEmailAndPassword(auth, email, 'secret123');
await sendEmailVerification(cred.user);
const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
const mine = oobCodes.filter(c => c.email === email);
console.log(mine.length, mine[0].requestType, mine[0].oobLink.includes('mode=verifyEmail'));
```

**28.** Чому змінну `FIRESTORE_EMULATOR_HOST` у `admin.mjs` задано до `getFirestore`?

**29.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
await adminAuth.createUser({ uid: 'u1', email: 'u1@example.com' });
await adminAuth.createUser({ uid: 'u2', email: 'u2@example.com' });
await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/accounts', { method: 'DELETE' });
console.log((await adminAuth.listUsers()).users.length);
```

**30.** Клієнт показує дані з учорашнього тесту, хоча емулятор перезапущено без `--import`. Де шукати причину?

### Рівень 4. Дані й правила

**31.** Що виведе команда?

```bash
rm -rf snap
npx firebase emulators:exec --only firestore --project demo-ci --export-on-exit=./snap "node seed.mjs" > /dev/null 2>&1
ls snap
```

**32.** Що виведе команда (після задачі 31)?

```bash
npx firebase emulators:exec --only firestore --project demo-ci "node read.mjs" 2>&1 | grep -E "undefined|Seeded"
npx firebase emulators:exec --only firestore --project demo-ci --import=./snap "node read.mjs" 2>&1 | grep -E "undefined|Seeded"
```

**33.** Чи можна імпортувати експорт, зроблений з проєктом `demo-ci`, у емулятор, запущений з `demo-other`?

**34.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await adminDb.doc('notes/b').set({ title: 'B' });
const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-lab/databases/(default)/documents/notes');
const body = await r.json();
console.log(r.status, body.documents.length);
```

**35.** Чому `false for 'get' @ L5` з'являється лише на емуляторі?

**36.** Емулятор не підхопив нові правила. Які дві причини найімовірніші?

**37.** Як за допомогою емулятора отримати посилання для скидання пароля, не маючи поштового сервера?

**38.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
const email = `max-${Date.now()}@example.com`;
await createUserWithEmailAndPassword(auth, email, 'secret123');
await sendPasswordResetEmail(auth, email);
const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
console.log(oobCodes.filter(c => c.email === email).map(c => c.requestType));
```

**39.** Чому складений запит, що працює на емуляторі, може впасти в хмарі?

**40.** Який заголовок дає запиту до REST API Firestore емулятора повні права?

### Рівень 5. Практика

**41.** Напишіть функцію `clearEmulators(projectId)`, яка очищає Firestore, Auth, RTDB і Storage, і перевірте її на Firestore.

**42.** Напишіть скрипт-сідер, що створює трьох користувачів в Auth з фіксованими `uid` і документи `users/{uid}` у Firestore, і виведіть кількість документів.

**43.** Напишіть npm-скрипти `emulators`, `seed` і `test` для проєкту з емуляторами так, щоб `npm test` працював без запущених заздалегідь емуляторів.

**44.** Напишіть скрипт, що через хаб дізнається порт Firestore і робить запит до REST API за цим портом.

**45.** Опишіть, чим відрізняються тести, що використовують `emulators:exec`, і тести, що очікують уже запущених емуляторів, з погляду швидкості локальної розробки.

**46.** Напишіть скрипт, який отримує посилання підтвердження пошти з емулятора і «переходить» за ним `fetch`, після чого перевіряє `emailVerified` через Admin SDK.

**47.** Складіть мінімальний `firebase.json` для проєкту, що використовує лише Authentication і Firestore, з емуляторами на стандартних портах і без UI.

**48.** Чому в CI варто кешувати `~/.cache/firebase/emulators`, і що в ключі кешу?

**49.** Що станеться, якщо в `admin.mjs` прибрати рядок з `FIRESTORE_EMULATOR_HOST` і прочитати документ?

**50.** Опишіть порядок дій розробника, який уперше відкриває чужий Firebase-проєкт і хоче запустити його локально без доступу до хмари.

### Відповіді

**1.** `emulators:start` запускає емулятори й чекає, доки їх зупинять, — для інтерактивної розробки. `emulators:exec "cmd"` запускає емулятори, виконує команду з виставленими змінними `*_EMULATOR_HOST`, зупиняє емулятори і повертає код виходу команди — для тестів і CI.

**2.**

```text
127.0.0.1:8180
```

**3.** Демо-проєкт не існує в хмарі: не потрібні вхід і облікові дані, а запити до сервісів без емулятора відхиляються, тож лабораторія не може зачепити жодних справжніх даних.

**4.**

```text
i  emulators: Detected demo project ID "demo-ci", emulated services will use a demo configuration and attempts to access non-emulated services for this project will fail.
demo-ci
```

**5.** У `~/.cache/firebase/emulators/`.

**6.**

```text
true 8080
```

**7.** Версія CLI закріплюється в `package-lock.json`: уся команда й CI використовують ту саму версію емуляторів і однакову поведінку правил. Глобальний CLI в кожного свій.

**8.**

```text
false
```

**9.** Java; `firebase-tools` 16 вимагає JDK 25 або новішої.

**10.** Зникнуть: емулятори тримають дані в пам'яті. Зберегти їх можна `--export-on-exit` або `emulators:export`.

**11.** `demo-lab`: прапорець `--project` сильніший за псевдоніми з `.firebaserc`.

**12.**

```text
127.0.0.1:9198
```

**13.**

```text
undefined
```

Змінна з'являється лише для емуляторів, які справді запущено.

**14.** `"emulators": { "firestore": { "port": 8181 } }` у `firebase.json`, і в клієнті — `connectFirestoreEmulator(db, '127.0.0.1', 8181)`.

**15.**

```text
i  emulators: Detected demo project ID "demo-ci", emulated services will use a demo configuration and attempts to access non-emulated services for this project will fail.
demo-ci
```

**16.** За замовчуванням емулятор слухає лише `127.0.0.1` всередині контейнера, і з хоста до нього не дістатися. `0.0.0.0` відкриває всі інтерфейси контейнера.

**17.** Попереджає (у лозі емулятора), коли клієнт звертається з іншим `projectId`, ніж той, з яким запущено емулятори. Це ловить ситуацію, коли застосунок і тести випадково використовують різні проєкти і не бачать даних одне одного.

**18.** `npx firebase deploy --only firestore:rules --project staging`.

**19.**

```text
0
2
```

**20.** `emulators:exec` сам чекає готовності емуляторів, передає змінні оточення, гарантовано зупиняє емулятори і повертає код виходу тестів. З фоновим `start` треба вручну чекати портів, прокидати змінні й прибирати процес.

**21.**

```text
failed-precondition
```

Перша операція `getDoc` запустила клієнт з адресою хмари, навіть не дочекавшись відповіді, тому наступний `connectFirestoreEmulator` кинув помилку.

**22.**

```text
written
```

**23.**

```text
200 env
```

**24.** Ні, якщо адреса та сама: повторний `connectFirestoreEmulator` з тим самим хостом і портом нічого не робить. Помилка буде лише при спробі змінити адресу після першої операції.

**25.**

```text
kate@example.com 1 true
```

**26.** Умова на режим збирача: `if (import.meta.env.DEV) connectFirestoreEmulator(...)` у Vite, або власна змінна `VITE_USE_EMULATORS=true`. На продакшн-збірку виклик не потрапляє.

**27.**

```text
1 VERIFY_EMAIL true
```

**28.** Admin SDK вирішує, куди підключатися, коли створює сервіс. Якщо змінну задати пізніше, `getFirestore` уже налаштовано на хмару.

**29.**

```text
0
```

**30.** Дані тримає не емулятор, а кеш клієнта: браузер з `persistentLocalCache` зберігає документи в IndexedDB і показує їх до відповіді сервера. Очистити сховище сайту в DevTools або `clearIndexedDbPersistence`.

**31.**

```text
firebase-export-metadata.json
firestore_export
```

**32.**

```text
undefined
{ title: 'Seeded' }
```

**33.** Так: експорт не прив'язаний до проєкту. Дані потрапляють у той проєкт, з яким запущено емулятор.

**34.**

```text
200 1
```

Відкриті правила лабораторії дозволяють і запит без токена.

**35.** Емулятор додає діагностику, щоб налагоджувати правила. Хмара повертає лише `Missing or insufficient permissions`, щоб не розкривати структуру правил зловмиснику.

**36.** Файл правил не той, що вказано в `firebase.json` (`firestore.rules` в іншій теці), або синтаксична помилка — у лозі емулятора тоді видно помилку компіляції, і лишаються старі правила.

**37.** Викликати `sendPasswordResetEmail`, а потім узяти `oobLink` з `GET :9099/emulator/v1/projects/{p}/oobCodes`.

**38.**

```text
[ 'PASSWORD_RESET' ]
```

**39.** Емулятор не вимагає складених індексів. У хмарі такий запит падає з `failed-precondition` і посиланням на створення індексу, доки індекс не задеплоєно.

**40.** `Authorization: Bearer owner`.

**41.**

```js
import { adminDb } from './admin.mjs';

async function clearEmulators(projectId) {
  await Promise.all([
    fetch(`http://127.0.0.1:8080/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' }),
    fetch(`http://127.0.0.1:9099/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' }),
    fetch(`http://127.0.0.1:9000/.json?ns=${projectId}`, { method: 'PUT', body: 'null', headers: { Authorization: 'Bearer owner' } }),
    fetch('http://127.0.0.1:9199/internal/reset', { method: 'POST' }),
  ]);
}

await adminDb.doc('notes/a').set({ title: 'A' });
await clearEmulators('demo-lab');
console.log((await adminDb.collection('notes').get()).size);
```

```text
0
```

**42.**

```js
import { adminAuth, adminDb } from './admin.mjs';

const people = [
  { uid: 'ann', email: 'ann@example.com', name: 'Ann' },
  { uid: 'bob', email: 'bob@example.com', name: 'Bob' },
  { uid: 'cat', email: 'cat@example.com', name: 'Cat' },
];

for (const p of people) {
  await adminAuth.createUser({ uid: p.uid, email: p.email, password: 'secret123' });
  await adminDb.doc(`users/${p.uid}`).set({ name: p.name });
}
console.log((await adminDb.collection('users').get()).size, (await adminAuth.listUsers()).users.length);
```

```text
3 3
```

**43.**

```json
{
  "scripts": {
    "emulators": "firebase emulators:start --project demo-lab --import=./seed --export-on-exit",
    "seed": "node scripts/seed.mjs",
    "test": "firebase emulators:exec --project demo-lab \"node --test\""
  }
}
```

**44.**

```js
import { adminDb } from './admin.mjs';

await adminDb.doc('notes/h').set({ title: 'Via hub' });
const hub = await fetch('http://127.0.0.1:4400/emulators').then(r => r.json());
const { host, port } = hub.firestore;
const doc = await fetch(`http://${host}:${port}/v1/projects/demo-lab/databases/(default)/documents/notes/h`).then(r => r.json());
console.log(port, doc.fields.title.stringValue);
```

```text
8080 Via hub
```

**45.** `emulators:exec` щоразу стартує JVM-емулятори — кілька секунд на запуск, зате тест повністю ізольований і самодостатній. Тести проти вже запущених емуляторів стартують миттєво й зручні в режимі спостереження, але залежать від того, що емулятори запущено, і мусять самі чистити дані.

**46.**

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
const email = `ver-${Date.now()}@example.com`;

const cred = await createUserWithEmailAndPassword(auth, email, 'secret123');
await sendEmailVerification(cred.user);
const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
const link = oobCodes.find(c => c.email === email).oobLink;
await fetch(link);
console.log((await adminAuth.getUser(cred.user.uid)).emailVerified);
```

```text
true
```

**47.**

```json
{
  "firestore": { "rules": "firestore.rules", "indexes": "firestore.indexes.json" },
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "ui": { "enabled": false }
  }
}
```

**48.** Кожен чистий раннер інакше завантажує JAR-файли емуляторів (десятки мегабайтів) при кожному запуску. Версії емуляторів визначає версія `firebase-tools`, тому ключ кешу будують з `package-lock.json`: оновлення CLI скине кеш.

**49.** Без змінної Admin SDK звертається до хмарного Firestore і спершу шукає облікові дані через Application Default Credentials. Для `demo-lab` їх немає, тому запит падає з `Could not load the default credentials` — до даних емулятора він не доходить.

**50.** Прочитати `firebase.json`: які продукти й емулятори описано. Встановити залежності й JDK. Запустити `npx firebase emulators:start --project demo-<name>`, щоб не чіпати справжні проєкти з `.firebaserc`. Знайти в коді клієнта, як він вмикає емулятори (змінна оточення чи режим збирача), і підставити той самий `projectId`. Якщо в репозиторії є експорт даних або сідер — імпортувати чи запустити. Задеплоєні правила й індекси вже лежать у файлах, емулятор візьме їх звідти.
