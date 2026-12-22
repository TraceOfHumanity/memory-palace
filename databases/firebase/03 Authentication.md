# Authentication

Firebase Authentication — сервіс користувачів: реєстрація, вхід паролем, посиланням на пошту, через Google, Apple, GitHub та інших провайдерів, телефоном, анонімно і власними токенами. Після входу клієнт отримує ID-токен — підписаний JWT, за яким кожен сервіс Firebase і ваш сервер знають, хто робить запит. Нотатка пояснює модель користувача і провайдерів, життєвий цикл сесії і `onAuthStateChanged`, будову ID-токена і refresh-токена, коди помилок і захист від перебору адрес, анонімних користувачів і прив'язку облікових записів, custom claims для ролей, Admin SDK: створення, пошук, блокування користувачів, перевірку токенів, відкликання сесій, власні токени і cookie сесій.

Пов'язані нотатки: [[01 Firebase як платформа|Firebase як платформа]], [[02 Firebase CLI і Emulator Suite|Firebase CLI і Emulator Suite]], [[08 Security Rules|Security Rules]], [[12 Cloud Functions|Cloud Functions]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти Authentication

### Authentication — паспортний стіл

Authentication перевіряє, хто ви (пароль, Google, код з SMS), і видає «паспорт» — ID-токен. Сам паспорт нічого не дозволяє: що можна власнику паспорта, вирішують правила безпеки й сервер, які лише читають з нього `uid`, пошту й ролі.

### Authentication — генератор підписаних токенів

ID-токен — JWT, підписаний ключем Google, з терміном дії одна година. Будь-хто може перевірити підпис публічними ключами і довіряти вмісту без запиту до бази. Refresh-токен — довгоживучий секрет клієнта, яким SDK тихо отримує новий ID-токен щогодини.

### Authentication — один користувач, багато способів увійти

Користувач — запис з `uid`. До нього прив'язано провайдерів: пароль, Google, телефон. Анонімний користувач — запис без провайдерів. Прив'язати пароль до анонімного — означає зберегти той самий `uid` і всі його дані, змінивши лише спосіб входу.

### Ключовий приклад чотирма способами

Правило лабораторії дозволяє писати в `users/{userId}` лише власнику:

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

Один вхід паролем видно з чотирьох боків: клієнт, токен, сервер, правила.

```js
import { auth, db } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';

const { user } = await createUserWithEmailAndPassword(auth, 'ann@example.com', 'secret123');
console.log('client:', user.uid.length, user.email, user.providerData.map(p => p.providerId));

const token = await user.getIdToken();
const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
console.log('token:', payload.sub === user.uid, payload.email, payload.firebase.sign_in_provider, payload.exp - payload.iat);

const decoded = await adminAuth.verifyIdToken(token);
console.log('server:', decoded.uid === user.uid, decoded.email_verified);

await setDoc(doc(db, 'users', user.uid), { name: 'Ann' });
console.log('rules: own doc written');
try {
  await setDoc(doc(db, 'users', 'someone-else'), { name: 'Eve' });
} catch (e) {
  console.log('rules: other doc', e.code);
}
```

```text
client: 28 ann@example.com [ 'password' ]
token: true ann@example.com password 3600
server: true false
rules: own doc written
rules: other doc permission-denied
```

1. **Клієнт** бачить об'єкт `User`: `uid` з 28 символів, пошту, список провайдерів.
2. **Токен** — JWT: `sub` дорівнює `uid`, `firebase.sign_in_provider` — спосіб входу, термін дії 3600 секунд.
3. **Сервер** перевіряє токен `verifyIdToken` і отримує ті самі поля, не звертаючись до клієнта.
4. **Правила** отримують розшифрований токен у `request.auth`: свій документ можна записати, чужий — ні.

## 2. Користувач і провайдери

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'bob@example.com', 'secret123');
await updateProfile(user, { displayName: 'Bob', photoURL: 'https://example.com/bob.png' });
console.log({
  uid: user.uid.length,
  email: user.email,
  emailVerified: user.emailVerified,
  displayName: user.displayName,
  isAnonymous: user.isAnonymous,
  providers: user.providerData.map(p => p.providerId),
  created: typeof user.metadata.creationTime,
});
```

```text
{
  uid: 28,
  email: 'bob@example.com',
  emailVerified: false,
  displayName: 'Bob',
  isAnonymous: false,
  providers: [ 'password' ],
  created: 'string'
}
```

| Поле | Що це |
|---|---|
| `uid` | Незмінний ідентифікатор, первинний ключ для ваших даних |
| `email`, `emailVerified` | Пошта і чи підтверджено її |
| `displayName`, `photoURL` | Профіль; змінюється `updateProfile` |
| `phoneNumber` | Для входу телефоном |
| `isAnonymous` | Немає жодного провайдера |
| `providerData` | Прив'язані провайдери: `password`, `google.com`, `phone`, … |
| `metadata` | `creationTime`, `lastSignInTime` |

Провайдери вмикають у консолі (Authentication → Sign-in method). В емуляторі ввімкнено всі.

| Провайдер | Клієнтський виклик |
|---|---|
| Пошта і пароль | `createUserWithEmailAndPassword`, `signInWithEmailAndPassword` |
| Посилання на пошту | `sendSignInLinkToEmail`, `signInWithEmailLink` |
| Google, Apple, GitHub, Microsoft… | `signInWithPopup(auth, new GoogleAuthProvider())`, `signInWithRedirect` |
| Телефон | `signInWithPhoneNumber(auth, phone, recaptchaVerifier)` |
| Анонімно | `signInAnonymously` |
| Власний бекенд | `signInWithCustomToken(auth, token)` |

Профіль у `User` — це дані Authentication, а не вашої бази. Для всього іншого (налаштування, роль у команді, адреса) заводять документ `users/{uid}` у Firestore.

## 3. Сесія і `onAuthStateChanged`

```js
import { auth } from './client.mjs';
import { onAuthStateChanged, createUserWithEmailAndPassword, signOut, signInWithEmailAndPassword } from 'firebase/auth';

onAuthStateChanged(auth, user => console.log('state:', user ? user.email : null));

await createUserWithEmailAndPassword(auth, 'cat@example.com', 'secret123');
await signOut(auth);
await signInWithEmailAndPassword(auth, 'cat@example.com', 'secret123');
console.log('current:', auth.currentUser.email);
```

```text
state: null
state: cat@example.com
state: null
state: cat@example.com
current: cat@example.com
```

1. Перший виклик слухача — завжди: SDK відновив сесію (або визначив, що її немає) і повідомляє стан. До цього моменту `auth.currentUser` — `null`, навіть якщо користувач увійшов учора.
2. Кожен вхід і вихід — новий виклик.
3. `onIdTokenChanged` додатково спрацьовує при оновленні токена щогодини.

Тому застосунок не читає `auth.currentUser` при старті, а чекає першого `onAuthStateChanged` (або `await auth.authStateReady()`).

| Збереження сесії | Де | Коли |
|---|---|---|
| `browserLocalPersistence` | IndexedDB | За замовчуванням у браузері: сесія переживає закриття вкладки |
| `browserSessionPersistence` | `sessionStorage` | До закриття вкладки |
| `inMemoryPersistence` | Пам'ять | До перезавантаження сторінки; за замовчуванням у Node |

```js
await setPersistence(auth, browserSessionPersistence);
```

## 4. ID-токен і refresh-токен

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'dan@example.com', 'secret123');
const result = await user.getIdTokenResult();
console.log(result.signInProvider, Object.keys(result.claims).sort());
console.log(typeof user.refreshToken, user.refreshToken.length > 10);
```

```text
password [
  'aud',     'auth_time',
  'email',   'email_verified',
  'exp',     'firebase',
  'iat',     'iss',
  'sub',     'team',
  'user_id'
]
string true
```

| Поле токена | Значення |
|---|---|
| `iss` | `https://securetoken.google.com/<projectId>` |
| `aud` | `projectId` |
| `sub`, `user_id` | `uid` |
| `iat`, `exp` | Видано, діє до — рівно година |
| `auth_time` | Коли користувач увійшов (не коли оновлено токен) |
| `email`, `email_verified` | Пошта |
| `firebase.sign_in_provider` | `password`, `google.com`, `anonymous`, `custom` |
| Ваші поля | Custom claims, наприклад `admin: true` |

ID-токен передають на свій сервер у заголовку `Authorization: Bearer <token>`. Сервер перевіряє підпис, `aud`, `iss` і `exp` — це робить `verifyIdToken`. Токени емулятора не підписані (`alg: none`), і Admin SDK приймає їх лише тоді, коли сам налаштований на емулятор.

Refresh-токен не має терміну дії. Він перестає працювати, коли користувача видалено або заблоковано, змінено пароль чи пошту, або сесії відкликано через `revokeRefreshTokens`.

## 5. Помилки і захист від перебору адрес

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';

async function attempt(label, fn) {
  try { await fn(); console.log(label, 'ok'); } catch (e) { console.log(label, e.code); }
}

await createUserWithEmailAndPassword(auth, 'eve@example.com', 'secret123');
await signOut(auth);
await attempt('duplicate', () => createUserWithEmailAndPassword(auth, 'eve@example.com', 'secret123'));
await attempt('bad email', () => createUserWithEmailAndPassword(auth, 'not-an-email', 'secret123'));
await attempt('short password', () => createUserWithEmailAndPassword(auth, 'new@example.com', '123'));
await attempt('wrong password', () => signInWithEmailAndPassword(auth, 'eve@example.com', 'wrong'));
await attempt('no user', () => signInWithEmailAndPassword(auth, 'ghost@example.com', 'secret123'));
```

```text
duplicate auth/email-already-in-use
bad email auth/invalid-email
short password auth/weak-password
wrong password auth/wrong-password
no user auth/user-not-found
```

Коди `wrong-password` і `user-not-found` дозволяють зловмиснику перевіряти, чи зареєстровано адресу. **Захист від перебору адрес** (email enumeration protection) замінює обидва на один `auth/invalid-credential`. У нових хмарних проєктах він увімкнений за замовчуванням, в емуляторі — вимкнений. Увімкнути його в емуляторі можна через конфіг:

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';

await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/config', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ emailPrivacyConfig: { enableImprovedEmailPrivacy: true } }),
});

await createUserWithEmailAndPassword(auth, 'fay@example.com', 'secret123');
await signOut(auth);
for (const email of ['fay@example.com', 'ghost@example.com']) {
  try { await signInWithEmailAndPassword(auth, email, 'wrong'); } catch (e) { console.log(email, e.code); }
}
```

```text
fay@example.com auth/invalid-credential
ghost@example.com auth/invalid-credential
```

Тому код інтерфейсу не має покладатися на `user-not-found`: повідомлення «Невірна пошта або пароль» однакове для обох випадків.

| Код | Коли |
|---|---|
| `auth/email-already-in-use` | Реєстрація з зайнятою адресою |
| `auth/invalid-email` | Адреса не схожа на пошту |
| `auth/weak-password` | Пароль коротший за 6 символів (або не відповідає політиці паролів) |
| `auth/invalid-credential` | Невірна пара пошта–пароль при ввімкненому захисті |
| `auth/user-disabled` | Обліковий запис заблоковано |
| `auth/too-many-requests` | Забагато спроб; тимчасове блокування |
| `auth/requires-recent-login` | Чутлива дія (зміна пароля, видалення) після давнього входу |
| `auth/credential-already-in-use` | Прив'язка облікового запису, що вже належить іншому користувачу |

## 6. Підтвердження пошти, скидання пароля, вхід посиланням

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';

const email = `gus-${Date.now()}@example.com`;
const { user } = await createUserWithEmailAndPassword(auth, email, 'secret123');
await sendEmailVerification(user);
await sendPasswordResetEmail(auth, email);

const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
const mine = oobCodes.filter(c => c.email === email);
console.log(mine.map(c => c.requestType));

await fetch(mine[0].oobLink);
await user.reload();
console.log('verified:', user.emailVerified);
```

```text
[ 'VERIFY_EMAIL', 'PASSWORD_RESET' ]
verified: true
```

`emailVerified` у локальному об'єкті не оновиться сам: після підтвердження потрібен `user.reload()`, а для правил — новий токен (`getIdToken(true)`), бо `email_verified` лежить у токені.

Вхід посиланням без пароля:

```js
import { auth } from './client.mjs';
import { sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';

const email = `link-${Date.now()}@example.com`;
await sendSignInLinkToEmail(auth, email, { url: 'http://localhost:5173/finish', handleCodeInApp: true });
const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
const link = oobCodes.find(c => c.email === email).oobLink;

console.log(isSignInWithEmailLink(auth, link));
const { user } = await signInWithEmailLink(auth, email, link);
console.log(user.email === email, user.emailVerified);
```

```text
true
true true
```

Вхід посиланням одразу підтверджує пошту: користувач довів, що має до неї доступ. У браузері адресу зберігають у `localStorage` перед відправкою листа, щоб на сторінці `/finish` передати її в `signInWithEmailLink`.

## 7. OAuth-провайдери

У браузері вхід через Google — це `signInWithPopup(auth, new GoogleAuthProvider())`: спливне вікно на `authDomain`, згода користувача, повернення з обліковими даними. Емулятор показує замість Google власну сторінку з вибором фіктивного акаунта. У Node спливного вікна немає, тому емулятор приймає «ID-токен Google» у вигляді JSON:

```js
import { auth } from './client.mjs';
import { signInWithCredential, GoogleAuthProvider, getAdditionalUserInfo } from 'firebase/auth';

const credential = GoogleAuthProvider.credential(JSON.stringify({
  sub: 'google-123', email: 'gail@example.com', email_verified: true, name: 'Gail',
}));
const result = await signInWithCredential(auth, credential);
console.log(result.user.email, result.user.displayName, result.user.providerData[0].providerId);
console.log('new user:', getAdditionalUserInfo(result).isNewUser);
```

```text
gail@example.com Gail google.com
new user: true
```

| Що | Popup | Redirect |
|---|---|---|
| Як | Нове вікно, сторінка лишається | Перехід на провайдера і назад |
| Результат | Повертає `signInWithPopup` | `getRedirectResult` після повернення |
| Мобільні браузери | Блокувальники вікон заважають | Надійніше |
| Сторонні cookies | Не потрібні | Потрібні, якщо `authDomain` не збігається з доменом сайту |

Сайт на Firebase Hosting з `authDomain` на тому ж домені обходить проблему сторонніх cookies для redirect.

## 8. Анонімні користувачі і прив'язка

```js
import { auth } from './client.mjs';
import { signInAnonymously, linkWithCredential, EmailAuthProvider } from 'firebase/auth';

const anon = await signInAnonymously(auth);
console.log('anonymous:', anon.user.isAnonymous, anon.user.providerData.length);

const credential = EmailAuthProvider.credential('hal@example.com', 'secret123');
const linked = await linkWithCredential(anon.user, credential);
console.log('linked:', linked.user.uid === anon.user.uid, linked.user.isAnonymous, linked.operationType);
console.log(linked.user.providerData.map(p => p.providerId));
```

```text
anonymous: true 0
linked: true false link
[ 'password' ]
```

Анонімний вхід дає `uid` одразу: користувач наповнює кошик, пише чернетки, а правила вже працюють за його `uid`. При реєстрації `linkWithCredential` зберігає той самий `uid`, тож дані не треба переносити. Якщо обліковий запис з такими даними вже існує, прив'язка падає з `auth/credential-already-in-use` (для пошти — `auth/email-already-in-use`): тоді входять в існуючий запис і переносять дані функцією.

Анонімні користувачі накопичуються. Їх прибирають автоматичним очищенням (Identity Platform) або функцією за розкладом.

## 9. Custom claims і ролі

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'ida@example.com', 'secret123');
await adminAuth.setCustomUserClaims(user.uid, { role: 'editor', teams: ['red'] });

console.log('cached token:', (await user.getIdTokenResult()).claims.role);
console.log('fresh token:', (await user.getIdTokenResult(true)).claims.role);
console.log('stored:', (await adminAuth.getUser(user.uid)).customClaims);
```

```text
cached token: undefined
fresh token: editor
stored: { role: 'editor', teams: [ 'red' ] }
```

Custom claims — поля, які Admin SDK додає до кожного наступного токена користувача. Ставить їх лише сервер, тому їм можна довіряти в правилах (`request.auth.token.role == 'editor'`) і на сервері.

- Нові claims потрапляють у токен лише при його оновленні: щогодини або примусово `getIdToken(true)`. Сервер після зміни ролі зазвичай пише мітку в Firestore, клієнт слухає її і оновлює токен.
- `setCustomUserClaims` **замінює** весь об'єкт: щоб додати поле, треба прочитати `customClaims` і злити.
- Обсяг — до 1000 байтів JSON. Зарезервовані імена (`sub`, `iss`, `aud`, `exp`, `firebase` та інші) заборонені.

```js
import { adminAuth } from './admin.mjs';

const user = await adminAuth.createUser({ email: 'jo@example.com' });
for (const claims of [{ note: 'x'.repeat(1001) }, { sub: 'other' }]) {
  try { await adminAuth.setCustomUserClaims(user.uid, claims); } catch (e) { console.log(e.code); }
}
```

```text
auth/claims-too-large
auth/reserved-claim
```

Claims — для ролей і прапорців, що змінюються рідко. Членство в сотні команд чи список дозволів на документи кладуть у Firestore і перевіряють у правилах через `get()`.

## 10. Admin SDK: керування користувачами

```js
import { adminAuth } from './admin.mjs';

const created = await adminAuth.createUser({ uid: 'kim', email: 'kim@example.com', password: 'secret123', displayName: 'Kim' });
console.log(created.uid, created.email, created.disabled);

const byEmail = await adminAuth.getUserByEmail('kim@example.com');
console.log(byEmail.uid);

await adminAuth.updateUser('kim', { disabled: true, emailVerified: true });
console.log((await adminAuth.getUser('kim')).disabled);

await adminAuth.createUser({ email: 'lu@example.com' });
const page = await adminAuth.listUsers(1);
console.log(page.users.length, typeof page.pageToken);

await adminAuth.deleteUser('kim');
try { await adminAuth.getUser('kim'); } catch (e) { console.log(e.code); }
```

```text
kim kim@example.com false
kim
true
1 string
auth/user-not-found
```

| Метод | Що робить |
|---|---|
| `createUser({ uid?, email, password, ... })` | Створити; `uid` можна задати свій |
| `getUser(uid)`, `getUserByEmail`, `getUserByPhoneNumber` | Знайти |
| `getUsers([{ uid }, { email }])` | Кількох за раз, до 100 |
| `updateUser(uid, { ... })` | Змінити пошту, пароль, `disabled`, `emailVerified` |
| `deleteUser(uid)`, `deleteUsers([...])` | Видалити; дані в Firestore лишаються |
| `listUsers(max, pageToken)` | Посторінково, до 1000 за раз |
| `importUsers([...], { hash })` | Перенести користувачів з хешами паролів з іншої системи |
| `generatePasswordResetLink`, `generateEmailVerificationLink` | Посилання для власних листів |

Блокування (`disabled: true`) не дає увійти знову і зупиняє оновлення токена, але вже виданий ID-токен лишається дійсним до години. Щоб відрізати одразу — `revokeRefreshTokens` і перевірка відкликання на сервері.

## 11. Перевірка токенів і відкликання

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'max@example.com', 'secret123');
const token = await user.getIdToken();
console.log('before:', (await adminAuth.verifyIdToken(token)).uid === user.uid);

await new Promise(resolve => setTimeout(resolve, 1100));
await adminAuth.revokeRefreshTokens(user.uid);
try {
  await adminAuth.verifyIdToken(token, true);
} catch (e) {
  console.log('after revoke:', e.code);
}
console.log('valid since:', typeof (await adminAuth.getUser(user.uid)).tokensValidAfterTime);
```

```text
before: true
after revoke: auth/id-token-revoked
valid since: string
```

`revokeRefreshTokens` записує час `tokensValidAfterTime`. Токен, виданий раніше, вважається відкликаним — але лише для того, хто це перевіряє: `verifyIdToken(token, true)` робить додатковий запит до Auth. Без другого аргументу хмарний Admin SDK перевіряє лише підпис і термін; в режимі емулятора він перевіряє відкликання завжди. Час має секундну точність, тому в прикладі пауза: токен з тієї ж секунди ще вважався б дійсним. У правилах безпеки відкликання видно через збережену мітку часу в Firestore і порівняння з `request.auth.token.auth_time`.

| Перевірка | Що ловить | Ціна |
|---|---|---|
| `verifyIdToken(token)` | Підробку, прострочення, чужий проєкт | Локально, ключі кешуються |
| `verifyIdToken(token, true)` | Плюс відкликання й блокування | Запит до Auth на кожну перевірку |

## 12. Власні токени і cookie сесій

**Власний токен** (custom token) — коли користувачів перевіряє ваша система (корпоративний LDAP, старий бекенд), а Firebase потрібен для даних і правил:

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { signInWithCustomToken } from 'firebase/auth';

const customToken = await adminAuth.createCustomToken('employee-42', { department: 'sales' });
const { user } = await signInWithCustomToken(auth, customToken);
const result = await user.getIdTokenResult();
console.log(user.uid, result.signInProvider, result.claims.department);
```

```text
employee-42 custom sales
```

Сервер підписує токен ключем сервісного акаунта, клієнт обмінює його на звичайну сесію Firebase. Claims з другого аргументу потрапляють у кожен ID-токен цієї сесії.

**Cookie сесії** — для серверного рендерингу: сервер обмінює ID-токен на cookie з терміном до двох тижнів і перевіряє її на кожен запит:

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'ned@example.com', 'secret123');
const idToken = await user.getIdToken();
const cookie = await adminAuth.createSessionCookie(idToken, { expiresIn: 5 * 24 * 60 * 60 * 1000 });
const decoded = await adminAuth.verifySessionCookie(cookie, true);
console.log(decoded.uid === user.uid, decoded.email);
```

```text
true ned@example.com
```

Cookie ставлять з `HttpOnly`, `Secure`, `SameSite=Lax`, а обмін токена на cookie роблять одразу після входу, поки `auth_time` свіжий.

## 13. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| `auth.currentUser` при старті показує, чи увійшов користувач | Спершу `null`; стан відомий після першого `onAuthStateChanged` або `authStateReady()` |
| Новий custom claim одразу є в токені | Лише після оновлення токена: щогодини або `getIdToken(true)` |
| `setCustomUserClaims` додає поле | Замінює весь об'єкт claims |
| Блокування користувача миттєво обриває сесію | Виданий ID-токен діє до години; потрібні відкликання і перевірка |
| `verifyIdToken` перевіряє відкликання | Лише з другим аргументом `true` |
| `user-not-found` — надійний спосіб сказати «зареєструйтеся» | З захистом від перебору адрес код однаковий: `invalid-credential` |
| `uid` можна брати з тіла запиту від клієнта | Лише з перевіреного токена |
| Видалення користувача видаляє його дані | Документи в Firestore й файли в Storage лишаються; потрібна функція або розширення |
| Анонімний вхід — «без користувача» | Справжній користувач з `uid`; при реєстрації його прив'язують, зберігаючи `uid` |
| `displayName` — місце для ролі чи налаштувань | Ролі — claims, дані — документ `users/{uid}` |
| `emailVerified` оновиться сам після кліку в листі | Потрібні `reload()` і новий токен |

## 14. Шпаргалка

| Що | Як |
|---|---|
| Реєстрація | `createUserWithEmailAndPassword(auth, email, password)` |
| Вхід | `signInWithEmailAndPassword`, `signInWithPopup(auth, new GoogleAuthProvider())` |
| Анонімно | `signInAnonymously(auth)` |
| Вихід | `signOut(auth)` |
| Стан | `onAuthStateChanged(auth, cb)`, `await auth.authStateReady()` |
| Профіль | `updateProfile(user, { displayName })` |
| Лист підтвердження | `sendEmailVerification(user)`, потім `user.reload()` |
| Скидання пароля | `sendPasswordResetEmail(auth, email)` |
| Прив'язка | `linkWithCredential(user, EmailAuthProvider.credential(email, pass))` |
| Токен | `user.getIdToken()`, `user.getIdTokenResult(true)` |
| Перевірка на сервері | `adminAuth.verifyIdToken(token, true)` |
| Ролі | `adminAuth.setCustomUserClaims(uid, { role })` |
| Відкликати | `adminAuth.revokeRefreshTokens(uid)` |
| Власний токен | `adminAuth.createCustomToken(uid, claims)` → `signInWithCustomToken` |
| Cookie сесії | `createSessionCookie(idToken, { expiresIn })`, `verifySessionCookie(cookie, true)` |
| Листи в емуляторі | `GET :9099/emulator/v1/projects/{p}/oobCodes` |

## Задачі для закріплення

Фрагменти — файли в `lab/`. Правила Firestore — з розділу 1: `users/{userId}` пише й читає лише власник, решта закрита. Дані перед кожним запуском очищено, захист від перебору адрес вимкнено.

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
const { user } = await createUserWithEmailAndPassword(auth, 'a1@example.com', 'secret123');
console.log(user.email, user.isAnonymous, user.emailVerified);
```

**2.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { signInAnonymously } from 'firebase/auth';
const { user } = await signInAnonymously(auth);
console.log(user.isAnonymous, user.email, user.providerData.length);
```

**3.** Чим ID-токен відрізняється від refresh-токена?

**4.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
console.log(auth.currentUser);
await auth.authStateReady();
console.log(auth.currentUser);
```

**5.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
await createUserWithEmailAndPassword(auth, 'a5@example.com', 'secret123');
try {
  await createUserWithEmailAndPassword(auth, 'a5@example.com', 'other123');
} catch (e) {
  console.log(e.code);
}
```

**6.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
try {
  await createUserWithEmailAndPassword(auth, 'a6@example.com', '12345');
} catch (e) {
  console.log(e.code);
}
```

**7.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { onAuthStateChanged, signInAnonymously, signOut } from 'firebase/auth';
const events = [];
onAuthStateChanged(auth, user => events.push(user ? 'in' : 'out'));
await signInAnonymously(auth);
await signOut(auth);
await new Promise(r => setTimeout(r, 100));
console.log(events.join(' '));
```

**8.** Чому `uid` для запису в Firestore беруть з `request.auth`, а не з поля документа, яке надіслав клієнт?

**9.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
const { user } = await createUserWithEmailAndPassword(auth, 'a9@example.com', 'secret123');
const payload = JSON.parse(Buffer.from((await user.getIdToken()).split('.')[1], 'base64url'));
console.log(payload.exp - payload.iat, payload.aud, payload.firebase.sign_in_provider);
```

**10.** Що виведе скрипт?

```js
import { auth, db } from './client.mjs';
import { signInAnonymously } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
const { user } = await signInAnonymously(auth);
await setDoc(doc(db, 'users', user.uid), { cart: [] });
console.log('ok');
```

### Рівень 2. Сесія, помилки, листи

**11.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, signOut, signInWithEmailAndPassword } from 'firebase/auth';
await createUserWithEmailAndPassword(auth, 'b1@example.com', 'secret123');
await signOut(auth);
for (const [email, password] of [['b1@example.com', 'nope'], ['b0@example.com', 'secret123']]) {
  try { await signInWithEmailAndPassword(auth, email, password); } catch (e) { console.log(e.code); }
}
```

**12.** Як зміниться вивід задачі 11 у хмарному проєкті з увімкненим захистом від перебору адрес?

**13.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
const first = await createUserWithEmailAndPassword(auth, 'b3@example.com', 'secret123');
const second = await signInWithEmailAndPassword(auth, 'b3@example.com', 'secret123');
console.log(first.operationType, second.operationType, first.user.uid === second.user.uid);
```

**14.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
const email = `b4-${Date.now()}@example.com`;
const { user } = await createUserWithEmailAndPassword(auth, email, 'secret123');
await sendEmailVerification(user);
const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
await fetch(oobCodes.find(c => c.email === email).oobLink);
console.log(user.emailVerified);
await user.reload();
console.log(user.emailVerified);
```

**15.** Після підтвердження пошти і `reload()` правило `request.auth.token.email_verified == true` все ще відмовляє. Чому?

**16.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
const { user } = await createUserWithEmailAndPassword(auth, 'b6@example.com', 'secret123');
await updateProfile(user, { displayName: 'Bea' });
console.log(user.displayName, (await user.getIdTokenResult(true)).claims.name);
```

**17.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { signInWithEmailAndPassword } from 'firebase/auth';
await adminAuth.createUser({ email: 'b7@example.com', password: 'secret123', disabled: true });
try {
  await signInWithEmailAndPassword(auth, 'b7@example.com', 'secret123');
} catch (e) {
  console.log(e.code);
}
```

**18.** Чому застосунок має показувати однакове повідомлення для неправильного пароля і неіснуючої пошти?

**19.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { sendSignInLinkToEmail, signInWithEmailLink } from 'firebase/auth';
const email = `b9-${Date.now()}@example.com`;
await sendSignInLinkToEmail(auth, email, { url: 'http://localhost/finish', handleCodeInApp: true });
const { oobCodes } = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-lab/oobCodes').then(r => r.json());
const code = oobCodes.find(c => c.email === email);
const { user } = await signInWithEmailLink(auth, email, code.oobLink);
console.log(code.requestType, user.emailVerified, user.providerData.map(p => p.providerId));
```

**20.** Навіщо в браузері перед `sendSignInLinkToEmail` зберігати адресу в `localStorage`?

### Рівень 3. Анонімні, OAuth, прив'язка

**21.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { signInAnonymously, linkWithCredential, EmailAuthProvider } from 'firebase/auth';
const anon = await signInAnonymously(auth);
const uid = anon.user.uid;
await linkWithCredential(anon.user, EmailAuthProvider.credential('c1@example.com', 'secret123'));
console.log(auth.currentUser.uid === uid, auth.currentUser.isAnonymous, auth.currentUser.email);
```

**22.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { createUserWithEmailAndPassword, signOut, signInAnonymously, linkWithCredential, EmailAuthProvider } from 'firebase/auth';
await createUserWithEmailAndPassword(auth, 'c2@example.com', 'secret123');
await signOut(auth);
const anon = await signInAnonymously(auth);
try {
  await linkWithCredential(anon.user, EmailAuthProvider.credential('c2@example.com', 'secret123'));
} catch (e) {
  console.log(e.code);
}
```

**23.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { signInWithCredential, GoogleAuthProvider, getAdditionalUserInfo, signOut } from 'firebase/auth';
const credential = () => GoogleAuthProvider.credential(JSON.stringify({ sub: 'g-23', email: 'c3@example.com', email_verified: true }));
const first = await signInWithCredential(auth, credential());
await signOut(auth);
const second = await signInWithCredential(auth, credential());
console.log(getAdditionalUserInfo(first).isNewUser, getAdditionalUserInfo(second).isNewUser, first.user.uid === second.user.uid);
```

**24.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'g-24', email: 'c4@example.com', email_verified: true })));
console.log((await user.getIdTokenResult()).signInProvider, user.providerData[0].uid);
```

**25.** Коли `signInWithRedirect` надійніший за `signInWithPopup`?

**26.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { signInAnonymously, signOut } from 'firebase/auth';
const a = await signInAnonymously(auth);
await signOut(auth);
const b = await signInAnonymously(auth);
console.log(a.user.uid === b.user.uid);
```

**27.** Що робити з даними користувача, якщо під час прив'язки виявилося, що такий обліковий запис уже є?

**28.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { signInAnonymously, linkWithCredential, EmailAuthProvider } from 'firebase/auth';
const anon = await signInAnonymously(auth);
const linked = await linkWithCredential(anon.user, EmailAuthProvider.credential('c8@example.com', 'secret123'));
const token = await linked.user.getIdTokenResult(true);
console.log(token.signInProvider, linked.user.providerData.length);
```

**29.** Чому анонімних користувачів треба періодично прибирати?

**30.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { signInAnonymously } from 'firebase/auth';
const { user } = await signInAnonymously(auth);
const record = await adminAuth.getUser(user.uid);
console.log(record.providerData.length, record.email);
```

### Рівень 4. Claims і сервер

**31.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
const { user } = await createUserWithEmailAndPassword(auth, 'd1@example.com', 'secret123');
await adminAuth.setCustomUserClaims(user.uid, { admin: true });
const cached = await user.getIdTokenResult();
const fresh = await user.getIdTokenResult(true);
console.log(cached.claims.admin, fresh.claims.admin);
```

**32.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
const { uid } = await adminAuth.createUser({ email: 'd2@example.com' });
await adminAuth.setCustomUserClaims(uid, { role: 'editor' });
await adminAuth.setCustomUserClaims(uid, { plan: 'pro' });
console.log((await adminAuth.getUser(uid)).customClaims);
```

**33.** Виправте задачу 32 так, щоб лишилися обидва поля.

**34.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
const { uid } = await adminAuth.createUser({ email: 'd4@example.com' });
try {
  await adminAuth.setCustomUserClaims(uid, { firebase: { x: 1 } });
} catch (e) {
  console.log(e.code);
}
```

**35.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { signInWithCustomToken } from 'firebase/auth';
const token = await adminAuth.createCustomToken('svc-35', { tier: 'gold' });
const { user } = await signInWithCustomToken(auth, token);
const result = await user.getIdTokenResult();
console.log(user.uid, result.claims.tier, result.signInProvider, user.isAnonymous);
```

**36.** Що виведе скрипт?

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';
const { user } = await createUserWithEmailAndPassword(auth, 'd6@example.com', 'secret123');
const decoded = await adminAuth.verifyIdToken(await user.getIdToken());
console.log(decoded.uid === user.uid, decoded.firebase.sign_in_provider, typeof decoded.auth_time);
```

**37.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
try {
  await adminAuth.verifyIdToken('not.a.token');
} catch (e) {
  console.log(e.code);
}
```

**38.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
await adminAuth.createUser({ uid: 'u-a', email: 'a@example.com' });
await adminAuth.createUser({ uid: 'u-b', email: 'b@example.com' });
const { users, notFound } = await adminAuth.getUsers([{ uid: 'u-a' }, { email: 'b@example.com' }, { uid: 'u-c' }]);
console.log(users.map(u => u.uid).sort(), notFound);
```

**39.** Що виведе скрипт?

```js
import { adminAuth } from './admin.mjs';
await adminAuth.createUser({ uid: 'd9', email: 'd9@example.com' });
try {
  await adminAuth.createUser({ uid: 'd9', email: 'other@example.com' });
} catch (e) {
  console.log(e.code);
}
try {
  await adminAuth.createUser({ email: 'd9@example.com' });
} catch (e) {
  console.log(e.code);
}
```

**40.** Коли варто викликати `verifyIdToken(token, true)`, а коли досить без другого аргументу?

### Рівень 5. Практика

**41.** Напишіть функцію `requireUser(authorizationHeader)` для власного сервера, що повертає `uid` або кидає помилку з кодом 401, і перевірте її з правильним і зіпсованим токеном.

**42.** Напишіть функцію `grantRole(uid, role)`, яка додає роль до масиву `roles` у custom claims, не стираючи інших полів.

**43.** Напишіть сценарій «кошик гостя»: анонімний вхід, запис `users/{uid}` з кошиком, прив'язка пошти, читання кошика вже зареєстрованим користувачем.

**44.** Напишіть скрипт, що блокує користувача, відкликає його сесії і показує, що його старий токен більше не проходить сувору перевірку.

**45.** Напишіть функцію `waitForUser(auth)`, що повертає перший стан автентифікації як проміс, без `authStateReady`.

**46.** Сервер видає ролі через claims, а інтерфейс має одразу побачити нову роль. Опишіть схему з Firestore-міткою і слухачем.

**47.** Напишіть скрипт, що створює 5 користувачів і проходить їх `listUsers` сторінками по 2, рахуючи сторінки.

**48.** Напишіть обмін ID-токена на cookie сесії і перевірку cookie з `checkRevoked`, потім відкличте сесії й покажіть результат.

**49.** Поясніть, чому `createCustomToken` у хмарі потребує сервісного акаунта з правом підпису, а в емуляторі працює без нього.

**50.** Спроєктуйте ролі для застосунку з адміністраторами, редакторами й читачами, де редакторів сотні, а кожен редагує лише свої розділи. Що піде в claims, а що в Firestore?

### Відповіді

**1.**

```text
a1@example.com false false
```

**2.**

```text
true null 0
```

**3.** ID-токен — короткоживучий (година) підписаний JWT з даними користувача; його передають сервісам і серверу як доказ особи. Refresh-токен — довгоживучий секрет клієнта без терміну дії; його використовує лише SDK, щоб отримати новий ID-токен. Відкликаються саме refresh-токени.

**4.**

```text
null
null
```

У Node сесія зберігається в пам'яті, тому після старту процесу користувача немає.

**5.**

```text
auth/email-already-in-use
```

**6.**

```text
auth/weak-password
```

**7.**

```text
out in out
```

Перший `out` — початковий стан до входу.

**8.** Поле документа заповнює клієнт, і зловмисник може вписати чужий `uid`. `request.auth` — розшифрований і перевірений сервером токен: його не підробити без ключа Google.

**9.**

```text
3600 demo-lab password
```

**10.**

```text
ok
```

Анонімний користувач має `uid`, тож правило «власник» його пропускає.

**11.**

```text
auth/wrong-password
auth/user-not-found
```

**12.** Обидва рядки стануть `auth/invalid-credential`.

**13.**

```text
signIn signIn true
```

**14.**

```text
false
true
```

**15.** `email_verified` у правилах береться з ID-токена, а токен було видано до підтвердження. `reload()` оновлює профіль, але не токен. Потрібен `getIdToken(true)`.

**16.**

```text
Bea Bea
```

`displayName` потрапляє в токен як claim `name` після оновлення токена.

**17.**

```text
auth/user-disabled
```

**18.** Різні повідомлення дозволяють перевірити, чи зареєстровано адресу, — це витік і підготовка до фішингу або підбору паролів. Однакове повідомлення не розкриває існування облікового запису.

**19.**

```text
EMAIL_SIGNIN true [ 'password' ]
```

**20.** Користувач відкриває посилання з листа, часто в іншій вкладці. `signInWithEmailLink` потребує адресу, а в посиланні її немає. Якщо адреси в `localStorage` нема (інший пристрій), її просять ввести ще раз — це також захищає від перехоплення посилання.

**21.**

```text
true false c1@example.com
```

**22.**

```text
auth/email-already-in-use
```

**23.**

```text
true false true
```

**24.**

```text
google.com g-24
```

**25.** На мобільних браузерах і у вбудованих WebView, де спливні вікна блокуються, і коли сайт розміщено на тому самому домені, що й `authDomain`, — тоді перенаправлення не залежить від сторонніх cookies.

**26.**

```text
false
```

Кожен `signInAnonymously` після виходу створює нового користувача: попередній анонімний `uid` втрачено.

**27.** Увійти в існуючий обліковий запис (`signInWithCredential`), а дані анонімного перенести: до виходу запам'ятати анонімний `uid`, після входу викликати функцію, яка через Admin SDK скопіює `users/{anonUid}` в `users/{uid}` і видалить анонімного користувача.

**28.**

```text
password 1
```

**29.** Кожен відвідувач, що натиснув «продовжити як гість», — запис в Auth і, можливо, документи в Firestore. Вони займають місце, ускладнюють статистику, а на тарифі Identity Platform впливають на кількість активних користувачів.

**30.**

```text
0 undefined
```

**31.**

```text
undefined true
```

**32.**

```text
{ plan: 'pro' }
```

**33.**

```js
import { adminAuth } from './admin.mjs';

const { uid } = await adminAuth.createUser({ email: 'd3@example.com' });
await adminAuth.setCustomUserClaims(uid, { role: 'editor' });
const current = (await adminAuth.getUser(uid)).customClaims ?? {};
await adminAuth.setCustomUserClaims(uid, { ...current, plan: 'pro' });
console.log((await adminAuth.getUser(uid)).customClaims);
```

```text
{ role: 'editor', plan: 'pro' }
```

**34.**

```text
auth/reserved-claim
```

**35.**

```text
svc-35 gold custom false
```

**36.**

```text
true password number
```

**37.**

```text
auth/argument-error
```

**38.**

```text
[ 'u-a', 'u-b' ] [ { uid: 'u-c' } ]
```

**39.**

```text
auth/uid-already-exists
auth/email-already-exists
```

**40.** З `true` — для чутливих дій: зміна пароля, платежі, видалення даних, адміністративні операції, а також після інциденту з відкликанням сесій. Без другого аргументу — для звичайних запитів, де година затримки відкликання прийнятна, а зайвий запит до Auth на кожен виклик дорогий.

**41.**

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function requireUser(authorizationHeader) {
  const match = /^Bearer (.+)$/.exec(authorizationHeader ?? '');
  if (!match) throw new HttpError(401, 'missing token');
  try {
    return (await adminAuth.verifyIdToken(match[1])).uid;
  } catch {
    throw new HttpError(401, 'invalid token');
  }
}

const { user } = await createUserWithEmailAndPassword(auth, 'e1@example.com', 'secret123');
const token = await user.getIdToken();
console.log((await requireUser(`Bearer ${token}`)) === user.uid);
for (const header of [undefined, `Bearer ${token.slice(0, -5)}xxxxx.zzz`]) {
  try { await requireUser(header); } catch (e) { console.log(e.status, e.message); }
}
```

```text
true
401 missing token
401 invalid token
```

**42.**

```js
import { adminAuth } from './admin.mjs';

async function grantRole(uid, role) {
  const claims = (await adminAuth.getUser(uid)).customClaims ?? {};
  const roles = new Set(claims.roles ?? []);
  roles.add(role);
  await adminAuth.setCustomUserClaims(uid, { ...claims, roles: [...roles] });
}

const { uid } = await adminAuth.createUser({ email: 'e2@example.com' });
await adminAuth.setCustomUserClaims(uid, { plan: 'pro' });
await grantRole(uid, 'editor');
await grantRole(uid, 'editor');
await grantRole(uid, 'admin');
console.log((await adminAuth.getUser(uid)).customClaims);
```

```text
{ plan: 'pro', roles: [ 'editor', 'admin' ] }
```

**43.**

```js
import { auth, db } from './client.mjs';
import { signInAnonymously, linkWithCredential, EmailAuthProvider, signOut, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';

const { user: guest } = await signInAnonymously(auth);
await setDoc(doc(db, 'users', guest.uid), { cart: ['lamp', 'desk'] });

await linkWithCredential(guest, EmailAuthProvider.credential('e3@example.com', 'secret123'));
await signOut(auth);

const { user } = await signInWithEmailAndPassword(auth, 'e3@example.com', 'secret123');
console.log(user.uid === guest.uid, (await getDoc(doc(db, 'users', user.uid))).data().cart);
```

```text
true [ 'lamp', 'desk' ]
```

**44.**

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'e4@example.com', 'secret123');
const token = await user.getIdToken();
await new Promise(resolve => setTimeout(resolve, 1100));
await adminAuth.updateUser(user.uid, { disabled: true });
await adminAuth.revokeRefreshTokens(user.uid);
try {
  await adminAuth.verifyIdToken(token, true);
} catch (e) {
  console.log(e.code);
}
```

```text
auth/user-disabled
```

Перевірка спершу дивиться на блокування, тому код — `auth/user-disabled`. Для незаблокованого користувача з відкликаними сесіями було б `auth/id-token-revoked`, як у розділі 11.

**45.**

```js
import { auth } from './client.mjs';
import { onAuthStateChanged } from 'firebase/auth';

function waitForUser(auth) {
  return new Promise(resolve => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      unsubscribe();
      resolve(user);
    });
  });
}

console.log(await waitForUser(auth));
```

```text
null
```

**46.** Сервер після `setCustomUserClaims` пише в `users/{uid}/private/meta` поле `claimsUpdatedAt: serverTimestamp()`. Клієнт тримає `onSnapshot` на цьому документі; коли мітка змінилася, викликає `user.getIdToken(true)` і перерисовує інтерфейс за новими claims. Правила дозволяють читати мітку лише власнику.

**47.**

```js
import { adminAuth } from './admin.mjs';

for (let i = 0; i < 5; i++) await adminAuth.createUser({ email: `p${i}@example.com` });

let pageToken;
let pages = 0;
let total = 0;
do {
  const page = await adminAuth.listUsers(2, pageToken);
  pages++;
  total += page.users.length;
  pageToken = page.pageToken;
} while (pageToken);
console.log(pages, total);
```

```text
3 5
```

**48.**

```js
import { auth } from './client.mjs';
import { adminAuth } from './admin.mjs';
import { createUserWithEmailAndPassword } from 'firebase/auth';

const { user } = await createUserWithEmailAndPassword(auth, 'e8@example.com', 'secret123');
const cookie = await adminAuth.createSessionCookie(await user.getIdToken(), { expiresIn: 24 * 60 * 60 * 1000 });
console.log((await adminAuth.verifySessionCookie(cookie, true)).uid === user.uid);

await new Promise(resolve => setTimeout(resolve, 1100));
await adminAuth.revokeRefreshTokens(user.uid);
try {
  await adminAuth.verifySessionCookie(cookie, true);
} catch (e) {
  console.log(e.code);
}
```

```text
true
auth/session-cookie-revoked
```

**49.** Хмарний Firebase Auth приймає лише власні токени, підписані приватним ключем сервісного акаунта проєкту: Admin SDK підписує їх сам (з ключем) або через IAM `signBlob` (потрібна роль Service Account Token Creator). Емулятор не перевіряє підписів, тож Admin SDK у режимі емулятора створює непідписаний токен.

**50.** У claims — лише грубі ролі, що змінюються рідко: `admin: true`, `editor: true`. Список розділів редактора — у Firestore, наприклад `sections/{sectionId}` з полем `editors: [uid, ...]` або підколекцією. Правило редагування статті: `request.auth.token.editor == true && request.auth.uid in get(/databases/$(database)/documents/sections/$(resource.data.section)).data.editors`. Читачам claims не потрібні: читання відкрите або вимагає лише `request.auth != null`.
