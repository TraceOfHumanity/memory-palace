# FCM, Remote Config і App Check

Три сервіси, що доповнюють базу й функції. **Firebase Cloud Messaging** доставляє пуш-сповіщення і дані на Android, iOS і в браузер. **Remote Config** змінює поведінку й вигляд застосунку без нового релізу: значення параметрів, умови для груп користувачів, поступове вмикання функцій. **App Check** підтверджує, що запит до Firebase прийшов із справжнього застосунку, а не зі скрипта, що вкрав конфігурацію. Нотатка пояснює токени й повідомлення FCM, теми й умови, надсилання з Admin SDK і обмеження payload, модель Remote Config з параметрами, умовами й відсотковими розгортаннями, серверні шаблони, провайдерів App Check, примусову перевірку в сервісах і функціях, токени одноразового використання і налагодження.

Пов'язані нотатки: [[01 Firebase як платформа|Firebase як платформа]], [[03 Authentication|Authentication]], [[08 Security Rules|Security Rules]], [[12 Cloud Functions|Cloud Functions]], [[16 Практика|Практика]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти ці сервіси

### FCM — поштова служба до пристроїв

Кожен екземпляр застосунку отримує **реєстраційний токен** — адресу пристрою. Сервер надсилає повідомлення на токен, тему або умову з тем, а FCM доставляє його через APNs (iOS), Google Play Services (Android) або Web Push (браузер), навіть коли застосунок закритий.

### Remote Config — словник значень із сервера

Застосунок питає не «яке значення в коді», а «яке значення зараз для мене»: `welcome_text`, `max_upload_mb`, `new_checkout_enabled`. Значення задаються в консолі, з умовами (країна, версія, відсоток користувачів) і змінюються без релізу.

### App Check — пропуск для застосунку

Auth відповідає на питання «хто користувач», App Check — «який застосунок». Застосунок отримує від провайдера атестації (Play Integrity, App Attest, reCAPTCHA Enterprise) підписаний токен і додає його до кожного запиту. Сервіс із примусовою перевіркою відкидає запити без валідного токена — навіть з правильним `apiKey`.

### Ключовий приклад чотирма способами

Функція «новий інтерфейс оформлення замовлення»: вмикається Remote Config для 20% користувачів, про неї сповіщають через FCM, а callable-функція оплати приймає лише запити з App Check.

```js
import { initializeApp } from 'firebase-admin/app';
import { getRemoteConfig } from 'firebase-admin/remote-config';
import { getMessaging } from 'firebase-admin/messaging';

const app = initializeApp({ projectId: 'demo-lab' }, 'key-example');
const rollout = { percent: { percentOperator: 'BETWEEN', seed: 'new-checkout', microPercentRange: { microPercentLowerBound: 0, microPercentUpperBound: 20_000_000 } } };
const template = getRemoteConfig(app).initServerTemplate({
  template: {
    conditions: [{ name: 'checkout_rollout', condition: { orCondition: { conditions: [{ andCondition: { conditions: [rollout] } }] } } }],
    parameters: { new_checkout: { defaultValue: { value: 'false' }, conditionalValues: { checkout_rollout: { value: 'true' } }, valueType: 'BOOLEAN' } },
    etag: 'demo',
  },
});

let enabled = 0;
for (let i = 0; i < 10_000; i++) if (template.evaluate({ randomizationId: `user-${i}` }).getBoolean('new_checkout')) enabled++;
console.log('enabled for', (enabled / 100).toFixed(1) + '%');
console.log('stable:', template.evaluate({ randomizationId: 'user-7' }).getBoolean('new_checkout') === template.evaluate({ randomizationId: 'user-7' }).getBoolean('new_checkout'));

try {
  await getMessaging(app).send({ topic: 'beta', notification: { title: 'New checkout' }, data: { screen: 'checkout', version: 2 } });
} catch (e) {
  console.log(e.code, '|', e.message);
}
```

```text
enabled for 21.6%
stable: true
messaging/invalid-payload | data must only contain string values
```

```js
import { onCall, HttpsError } from 'firebase-functions/v2/https';

export const pay = onCall({ enforceAppCheck: true }, request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  return { ok: true, appChecked: request.app !== undefined };
});

export const guarded = onCall({ enforceAppCheck: true }, request => ({ appId: request.app?.appId ?? null, alreadyConsumed: request.app?.alreadyConsumed ?? null }));

export const consumeOnce = onCall({ enforceAppCheck: true, consumeAppCheckToken: true }, request => ({ alreadyConsumed: request.app?.alreadyConsumed ?? null }));
```

```js
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, CustomProvider } from 'firebase/app-check';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

let n = 0;
export function client({ appCheckToken } = {}) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-lab', appId: '1:123:web:abc' }, `client-${n++}`);
  if (appCheckToken) {
    initializeAppCheck(app, {
      provider: new CustomProvider({ getToken: async () => ({ token: appCheckToken, expireTimeMillis: Date.now() + 60 * 60 * 1000 }) }),
      isTokenAutoRefreshEnabled: false,
    });
  }
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const fns = getFunctions(app);
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  return { app, auth, call: (name, data = {}) => httpsCallable(fns, name)(data).then(r => r.data) };
}
```

```js
import { client } from './appcheck.mjs';
import { signInAnonymously } from 'firebase/auth';

const stolen = client();
await signInAnonymously(stolen.auth);
try { await stolen.call('pay'); } catch (e) { console.log('without App Check:', e.code); }

const real = client({ appCheckToken: 'attested-token' });
await signInAnonymously(real.auth);
console.log('with App Check:', await real.call('pay'));
```

```text
without App Check: functions/unauthenticated
with App Check: { ok: true, appChecked: true }
```

1. **Remote Config**: параметр `new_checkout` увімкнувся приблизно для 20% користувачів, і для того самого `randomizationId` результат стабільний — користувач не «блимає» між версіями.
2. **FCM**: Admin SDK перевіряє повідомлення ще до надсилання — значення `data` мають бути рядками, і `version: 2` відхилено локально.
3. **App Check**: той самий користувач без токена App Check отримав відмову, із токеном — доступ.
4. **Шари захисту**: `pay` вимагає і App Check (справжній застосунок), і Auth (відомий користувач); жоден не замінює іншого, а правила й перевірки даних лишаються обов'язковими.

## 2. FCM: токени, повідомлення, адресати

Клієнт отримує токен і передає його серверу:

```js
import { getMessaging, getToken, onMessage } from 'firebase/messaging';

const messaging = getMessaging(app);
const token = await getToken(messaging, { vapidKey: VAPID_PUBLIC_KEY, serviceWorkerRegistration: registration });
await setDoc(doc(db, `users/${uid}/devices/${token}`), { platform: 'web', updatedAt: serverTimestamp() });
onMessage(messaging, payload => showToast(payload.notification?.title));
```

Цей код працює лише в браузері з сервіс-воркером `firebase-messaging-sw.js`, дозволом на сповіщення і ключем VAPID з консолі. У Node підтримки немає:

```js
import { isSupported } from 'firebase/messaging';
console.log(await isSupported());
```

```text
false
```

| Поняття | Що означає |
|---|---|
| Реєстраційний токен | Адреса екземпляра застосунку; змінюється при перевстановленні, очищенні даних, оновленні |
| `notification` | Заголовок і текст; система показує сама, якщо застосунок у фоні |
| `data` | Пари рядок-рядок для коду застосунку; до 4 КБ разом з `notification` |
| Тема | Іменований канал (`news`, `team-42`); пристрої підписуються, сервер надсилає на тему |
| Умова | Вираз над темами: `"'sports' in topics && ('ua' in topics \|\| 'pl' in topics)"`, до 5 тем |
| `android`, `apns`, `webpush` | Налаштування для платформи: пріоритет, TTL, звук, бейдж, посилання |

Види повідомлень:

- **Сповіщення** (`notification`) — у фоні показує операційна система, у передньому плані його отримує код (`onMessage`).
- **Дані** (`data`) — завжди обробляє код застосунку; підходять для «тихих» оновлень.
- Змішані — обидва поля; у фоні система показує сповіщення, а `data` передається при натисканні.

## 3. Надсилання з Admin SDK

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

const messaging = getMessaging(initializeApp({ projectId: 'demo-lab' }, 'fcm'));
const attempts = {
  'token and topic': { token: 'abc', topic: 'news' },
  'no target': { notification: { title: 'Hi' } },
  'number in data': { topic: 'news', data: { count: 3 } },
  'negative ttl': { token: 'abc', android: { ttl: -1 } },
  'bad topic name': { topic: 'news & sport' },
  'valid message': { topic: 'news', notification: { title: 'Hi', body: 'Text' }, data: { postId: '42' }, android: { priority: 'high', ttl: 3600 * 1000 }, apns: { payload: { aps: { badge: 1 } } } },
};
for (const [label, message] of Object.entries(attempts)) {
  try {
    await messaging.send(message, true);
    console.log(label, '-> sent');
  } catch (e) {
    console.log(label, '->', e.code, '|', e.message.split('.')[0]);
  }
}
```

```text
token and topic -> messaging/invalid-payload | Exactly one of fid, topic, token or condition is required
no target -> messaging/invalid-payload | Exactly one of fid, topic, token or condition is required
number in data -> messaging/invalid-payload | data must only contain string values
negative ttl -> messaging/invalid-payload | TTL must be a non-negative duration in milliseconds
bad topic name -> messaging/invalid-payload | Malformed topic name
valid message -> app/invalid-credential | Credential implementation provided to initializeApp() via the "credential" property failed to fetch a valid Google OAuth2 access token with the following error: "Could not load the default credentials
```

Перші п'ять повідомлень відхилено локально, до мережі. Шосте пройшло перевірку і впало лише на отриманні облікових даних: демо-проєкт без облікового запису Google не може надсилати. В справжньому проєкті Admin SDK у Cloud Functions бере облікові дані з оточення.

| Метод | Що робить |
|---|---|
| `send(message, dryRun?)` | Одне повідомлення на токен, тему або умову; `dryRun: true` лише перевіряє на сервері |
| `sendEach(messages)` | До 500 різних повідомлень, результат по кожному |
| `sendEachForMulticast({ tokens, ... })` | Одне повідомлення на до 500 токенів |
| `subscribeToTopic(tokens, topic)` | Підписати до 1000 токенів на тему |
| `unsubscribeFromTopic(tokens, topic)` | Відписати |

Відповідь `sendEach*` містить `responses[i].error`. Помилки `messaging/registration-token-not-registered` і `messaging/invalid-registration-token` означають, що токен мертвий: його видаляють з бази, інакше список пристроїв росте нескінченно.

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

const messaging = getMessaging(initializeApp({ projectId: 'demo-lab' }, 'fcm-batch'));
for (const [label, run] of [
  ['501 tokens', () => messaging.sendEachForMulticast({ tokens: Array.from({ length: 501 }, (_, i) => `t${i}`), data: { a: '1' } })],
  ['empty tokens', () => messaging.sendEachForMulticast({ tokens: [], data: { a: '1' } })],
  ['1001 subscribers', () => messaging.subscribeToTopic(Array.from({ length: 1001 }, (_, i) => `t${i}`), 'news')],
  ['bad topic', () => messaging.subscribeToTopic(['t1'], 'bad topic')],
]) {
  try { await run(); console.log(label, '-> ok'); } catch (e) { console.log(label, '->', e.code, '|', e.message.split('.')[0]); }
}
```

```text
501 tokens -> messaging/invalid-argument | The total number of tokens and fids must not exceed 500
empty tokens -> messaging/invalid-argument | Either tokens or fids must be a non-empty array
1001 subscribers -> messaging/invalid-argument | Too many registration tokens provided in a single request to subscribeToTopic()
bad topic -> messaging/invalid-argument | Topic provided to subscribeToTopic() must be a string which matches the format "/topics/[a-zA-Z0-9-_
```

## 4. Remote Config: модель

| Поняття | Що означає |
|---|---|
| Параметр | Ключ із значенням за замовчуванням і типом: рядок, число, булеве, JSON |
| Умова | Правило вибору групи: платформа, версія застосунку, країна, мова, аудиторія Analytics, власний сигнал, випадковий відсоток |
| Умовне значення | Значення параметра для умови; перемагає перша умова за порядком у шаблоні |
| Шаблон | Усі параметри й умови разом; має версію (`etag`), історію і відкат |
| Значення в застосунку | Вбудовані значення за замовчуванням — на випадок, коли сервер недоступний |
| Розгортання | Відсоткова умова з насінням (`seed`): стабільна вибірка користувачів |

Клієнтський цикл (браузер, Android, iOS):

```js
import { getRemoteConfig, fetchAndActivate, getValue } from 'firebase/remote-config';

const rc = getRemoteConfig(app);
rc.settings.minimumFetchIntervalMillis = 60 * 60 * 1000;
rc.defaultConfig = { welcome_text: 'Hello', new_checkout: false };
await fetchAndActivate(rc);
const enabled = getValue(rc, 'new_checkout').asBoolean();
```

- `fetch` завантажує шаблон, `activate` застосовує його; між ними значення не змінюються, тож інтерфейс не перемикається посеред екрана.
- `minimumFetchIntervalMillis` — кеш: за замовчуванням 12 годин, частіші запити повертають кешоване. У розробці ставлять менше, у production — не частіше разу на кілька хвилин.
- Реальний час: `onConfigUpdate` отримує сигнал про новий шаблон без опитування.
- У Node клієнтський SDK Remote Config не підтримується; сервер використовує Admin SDK:

```js
import { isSupported } from 'firebase/remote-config';
console.log(await isSupported());
```

```text
false
```

## 5. Серверні шаблони Remote Config

Admin SDK завантажує шаблон для сервера і обчислює значення локально, для кожного запиту:

```js
import { initializeApp } from 'firebase-admin/app';
import { getRemoteConfig } from 'firebase-admin/remote-config';

const any = c => ({ orCondition: { conditions: [{ andCondition: { conditions: [c] } }] } });
export const percent = (seed, from, to) => ({ percent: { percentOperator: 'BETWEEN', seed, microPercentRange: { microPercentLowerBound: from * 1_000_000, microPercentUpperBound: to * 1_000_000 } } });
export const signal = (key, values, op = 'STRING_EXACTLY_MATCHES') => ({ customSignal: { customSignalOperator: op, customSignalKey: key, targetCustomSignalValues: values } });

export function makeTemplate({ conditions = {}, parameters = {}, defaultConfig = {} }) {
  const app = initializeApp({ projectId: 'demo-lab' }, `rc-${Math.random()}`);
  return getRemoteConfig(app).initServerTemplate({
    template: {
      conditions: Object.entries(conditions).map(([name, c]) => ({ name, condition: any(c) })),
      parameters,
      etag: 'local',
    },
    defaultConfig,
  });
}
```

```js
import { makeTemplate, signal } from './rc-template.mjs';

const template = makeTemplate({
  conditions: { ukraine: signal('country', ['UA']), premium: signal('plan', ['pro', 'team']) },
  parameters: {
    welcome: { defaultValue: { value: 'Hello' }, conditionalValues: { ukraine: { value: 'Привіт' } }, valueType: 'STRING' },
    upload_mb: { defaultValue: { value: '10' }, conditionalValues: { premium: { value: '500' } }, valueType: 'NUMBER' },
    theme: { defaultValue: { useInAppDefault: true }, valueType: 'STRING' },
  },
  defaultConfig: { theme: 'light', support_email: 'help@example.com' },
});

for (const ctx of [{ country: 'UA', plan: 'free' }, { country: 'PL', plan: 'pro' }]) {
  const config = template.evaluate({ randomizationId: 'user-1', ...ctx });
  console.log(config.getString('welcome'), config.getNumber('upload_mb'), config.getString('theme'), config.getString('support_email'));
}

const config = template.evaluate({ randomizationId: 'user-1' });
for (const key of ['welcome', 'theme', 'support_email', 'unknown']) {
  console.log(key, '->', JSON.stringify(config.getString(key)), config.getValue(key).getSource());
}
```

```text
Привіт 10 light help@example.com
Hello 500 light help@example.com
welcome -> "Hello" remote
theme -> "light" default
support_email -> "help@example.com" default
unknown -> "" static
```

| Метод | Що робить |
|---|---|
| `getServerTemplate({ defaultConfig })` | Завантажити серверний шаблон проєкту |
| `initServerTemplate({ template, defaultConfig })` | Створити з наявного JSON (кеш, тести) |
| `template.load()` | Оновити з сервера |
| `template.evaluate(context)` | Обчислити значення для контексту: `randomizationId` і власні сигнали |
| `config.getString/getNumber/getBoolean(key)` | Значення з перетворенням типу |
| `config.getValue(key).getSource()` | `remote` (з шаблону), `default` (з `defaultConfig`), `static` (ніде немає) |

Серверні шаблони — окремий тип шаблону, без умов, що залежать від пристрою (платформа, версія застосунку); замість них — **власні сигнали** в контексті. Типові застосування: параметри моделі ШІ, ліміти API, перемикачі серверних функцій.

## 6. Відсоткові розгортання й експерименти

```js
import { makeTemplate, percent } from './rc-template.mjs';

const template = makeTemplate({
  conditions: { canary: percent('search-v2', 0, 5), half: percent('pricing', 0, 50) },
  parameters: {
    search_v2: { defaultValue: { value: 'false' }, conditionalValues: { canary: { value: 'true' } }, valueType: 'BOOLEAN' },
    price_variant: { defaultValue: { value: 'A' }, conditionalValues: { half: { value: 'B' } }, valueType: 'STRING' },
  },
});

const users = Array.from({ length: 20_000 }, (_, i) => `u${i}`);
const share = fn => (users.filter(fn).length / users.length * 100).toFixed(1) + '%';
console.log('search_v2:', share(u => template.evaluate({ randomizationId: u }).getBoolean('search_v2')));
console.log('variant B:', share(u => template.evaluate({ randomizationId: u }).getString('price_variant') === 'B'));
const both = share(u => {
  const c = template.evaluate({ randomizationId: u });
  return c.getBoolean('search_v2') && c.getString('price_variant') === 'B';
});
console.log('both:', both);
```

```text
search_v2: 5.2%
variant B: 50.1%
both: 2.5%
```

- Користувач потрапляє в відсоток за хешем `seed` і `randomizationId` (на клієнті — ID установки). Той самий користувач — той самий результат при кожному обчисленні.
- Різні `seed` дають незалежні вибірки: учасники канарки `search_v2` розподілені між варіантами ціни так само, як усі (5% × 50% ≈ 2.5%).
- Розширення розгортання з 5% до 20% (той самий `seed`, більший діапазон) лишає перші 5% увімкненими і додає нових.
- **A/B Testing** у консолі будує експеримент поверх Remote Config і Analytics: розподіл, метрики, статистична значущість.
- **Перемикач аварійного вимкнення** (kill switch): параметр `feature_enabled` зі значенням за замовчуванням `true`, який вимикають у консолі при проблемах — швидше за реліз.

## 7. App Check

| Платформа | Провайдер |
|---|---|
| Android | Play Integrity |
| iOS | App Attest, DeviceCheck |
| Web | reCAPTCHA Enterprise, reCAPTCHA v3 |
| Розробка, CI, емулятори | Debug-провайдер з токеном налагодження |
| Власний бекенд атестації | `CustomProvider` |

```js
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});
```

Клієнтські SDK (Firestore, Storage, Functions, Realtime Database, Auth) після `initializeAppCheck` самі додають токен до запитів. Токен живе від 30 хвилин до 7 днів (налаштовується) і оновлюється автоматично.

```js
import { client } from './appcheck.mjs';
import { getToken, getLimitedUseToken } from 'firebase/app-check';
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, CustomProvider } from 'firebase/app-check';

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-lab', appId: '1:123:web:abc' }, 'tokens');
let issued = 0;
const appCheck = initializeAppCheck(app, {
  provider: new CustomProvider({ getToken: async () => ({ token: `token-${++issued}`, expireTimeMillis: Date.now() + 60 * 60 * 1000 }) }),
  isTokenAutoRefreshEnabled: false,
});
console.log((await getToken(appCheck)).token, (await getToken(appCheck)).token, (await getToken(appCheck, true)).token);
console.log((await getLimitedUseToken(appCheck)).token);

const c = client({ appCheckToken: 'any-string' });
console.log(await c.call('guarded'));
console.log(await c.call('consumeOnce'));
```

```text
token-1 token-1 token-2
token-3
{ appId: null, alreadyConsumed: null }
{ alreadyConsumed: false }
```

- `getToken` кешує токен до закінчення строку; `getToken(appCheck, true)` примусово отримує новий.
- `getLimitedUseToken` — токен для одного використання: функція з `consumeAppCheckToken: true` позначає його використаним, і повтор того самого токена буде видно через `request.app.alreadyConsumed`. Це захист від повторного відтворення для чутливих операцій (оплата, реєстрація).
- Емулятор Functions не перевіряє підпис токена App Check: будь-який рядок проходить, `appId` — `null`, а `alreadyConsumed` для одноразових — `false`. Перевіряється лише наявність токена. Справжня перевірка — у хмарі, тож App Check тестують на staging-проєкті з debug-провайдером.

### Примусова перевірка

| Де | Як увімкнути |
|---|---|
| Firestore, Realtime Database, Storage, Auth | Консоль → App Check → сервіс → «Enforce» |
| Callable-функції | `onCall({ enforceAppCheck: true }, ...)` |
| HTTP-функції, власний бекенд | Заголовок `X-Firebase-AppCheck`, перевірка `getAppCheck().verifyToken(token)` |
| Правила безпеки | Окремої умови немає: примусова перевірка діє на рівні сервісу до правил |

Порядок впровадження: увімкнути App Check у клієнтах, випустити оновлення, стежити в консолі за метриками «перевірені / неперевірені запити», і лише коли старі версії застосунку майже зникли — вмикати примусову перевірку. Інакше користувачі старих версій втратять доступ.

### Налагодження

- Debug-провайдер: `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` у браузері перед `initializeAppCheck` друкує в консоль токен налагодження; його реєструють у консолі App Check, і цей браузер чи CI проходить перевірку.
- Токени налагодження — секрети: з ними будь-хто проходить App Check. Їх зберігають у секретах CI і видаляють, коли не потрібні.

## 8. Чого App Check не робить

- Не автентифікує користувачів: зловмисник з модифікованим справжнім застосунком на справжньому пристрої може отримати токен.
- Не замінює правил безпеки: правила вирішують, що можна конкретному користувачу; App Check лише відсікає сторонніх клієнтів.
- Не захищає від зловживань справжнім застосунком (спам, перебір): для цього — обмеження частоти у функціях, квоти, перевірки в правилах.
- Не прибирає секретів із застосунку: ключі сторонніх API тримають на сервері, а не в коді клієнта.

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Токен FCM постійний | Змінюється; зберігають з датою оновлення, мертві видаляють за помилками надсилання |
| `data` може містити числа й об'єкти | Лише рядки; об'єкти — `JSON.stringify` |
| Сповіщення завжди обробляє код | У фоні `notification` показує система; код отримує лише `data` |
| Тема — приватний канал | На тему може підписатися будь-хто, хто знає ім'я; персональне — на токени |
| Remote Config — для секретів | Шаблон отримує кожен клієнт; секрети — у Secret Manager |
| `fetch` одразу змінює значення | Лише після `activate` |
| Часті `fetchAndActivate` дають свіжі значення | Кеш `minimumFetchIntervalMillis`; для реального часу — `onConfigUpdate` |
| Відсоток випадковий при кожному запуску | Стабільний для `randomizationId` і `seed` |
| App Check — автентифікація | Атестація застосунку; користувача підтверджує Auth |
| Примусову перевірку вмикають одразу | Після того, як більшість клієнтів шле токени, інакше старі версії зламаються |
| Емулятор перевіряє токени App Check | Лише наявність, не підпис |

## 10. Шпаргалка

| Що | Як |
|---|---|
| Токен FCM (web) | `getToken(messaging, { vapidKey, serviceWorkerRegistration })` |
| Повідомлення в передньому плані | `onMessage(messaging, cb)` |
| Надіслати | `getMessaging().send({ token \| topic \| condition, notification, data })` |
| Багатьом | `sendEachForMulticast({ tokens, ... })` — до 500 |
| Тема | `subscribeToTopic(tokens, 'news')` |
| Мертвий токен | `messaging/registration-token-not-registered` → видалити |
| Remote Config (клієнт) | `fetchAndActivate(rc)`, `getValue(rc, key).asBoolean()` |
| Значення за замовчуванням | `rc.defaultConfig = { ... }` |
| Серверний шаблон | `getRemoteConfig().getServerTemplate()`, `template.evaluate(ctx)` |
| Відсоток | Умова `percent` з `seed` і діапазоном у мікровідсотках |
| App Check (web) | `initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(key) })` |
| Callable з App Check | `onCall({ enforceAppCheck: true }, ...)` |
| Одноразовий токен | `getLimitedUseToken`, `consumeAppCheckToken: true` |
| Власний бекенд | `getAppCheck().verifyToken(req.get('X-Firebase-AppCheck'))` |

## Задачі для закріплення

Фрагменти — файли в `lab/`. Задачі з Remote Config використовують `rc-template.mjs` з розділу 5, з App Check — `appcheck.mjs` з розділу 1. Відповідь — що виведе скрипт.

### Рівень 1. FCM

**1.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't1'));
try { await m.send({ condition: "'a' in topics", topic: 'b' }); } catch (e) { console.log(e.code); }
```

**2.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't2'));
try { await m.send({ token: 'abc', data: { user: { id: 1 } } }); } catch (e) { console.log(e.message); }
```

**3.** Як передати в `data` об'єкт `{ id: 1, tags: ['a'] }`?

**4.** Чим повідомлення-сповіщення відрізняється від повідомлення з даними, коли застосунок у фоні?

**5.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't5'));
for (const topic of ['news', '/topics/news', 'news-2026', 'новини']) {
  try { await m.send({ topic, data: { a: '1' } }, true); console.log(topic, 'ok'); } catch (e) { console.log(topic, e.code); }
}
```

**6.** Чому персональні сповіщення не надсилають на тему з `uid` користувача в назві?

**7.** Коли токен FCM змінюється і що з цього випливає для бази?

**8.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't8'));
try { await m.sendEach([]); } catch (e) { console.log(e.code, '|', e.message); }
```

**9.** Скільки тем може містити умова і як надіслати повідомлення тим, хто підписаний на `sport` і на `ua` або `pl`?

**10.** Чому `isSupported()` з `firebase/messaging` повертає `false` у Node і що тоді використовує сервер?

### Рівень 2. Надсилання і токени

**11.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't11'));
const msg = { token: 'abc', notification: { title: 'Hi', imageUrl: 'not a url' } };
try { await m.send(msg); } catch (e) { console.log(e.code, '|', e.message); }
```

**12.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't12'));
try { await m.send({ token: 'abc', android: { priority: 'urgent' } }); } catch (e) { console.log(e.code); }
```

**13.** Напишіть функцію `cleanupTokens(response, tokens)`, що за відповіддю `sendEachForMulticast` повертає токени для видалення.

**14.** Як зберігати токени пристроїв користувача у Firestore і чому ID документа — сам токен?

**15.** Що таке TTL повідомлення і коли його задавати коротким?

**16.** Як надіслати сповіщення всім учасникам чату, крім автора, з Cloud Function?

**17.** Чим `send(message, true)` відрізняється від звичайного `send`?

**18.** Чому повідомлення для iOS у фоні може не дійти, якщо надіслати лише `data`?

**19.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
const m = getMessaging(initializeApp({ projectId: 'demo-lab' }, 't19'));
try { await m.unsubscribeFromTopic([], 'news'); } catch (e) { console.log(e.code, '|', e.message); }
```

**20.** Як обмежити частоту сповіщень одному користувачу?

### Рівень 3. Remote Config

**21.** Що виведе скрипт?

```js
import { makeTemplate, signal } from './rc-template.mjs';
const t = makeTemplate({
  conditions: { a: signal('tier', ['gold']), b: signal('country', ['UA']) },
  parameters: { banner: { defaultValue: { value: 'none' }, conditionalValues: { a: { value: 'gold' }, b: { value: 'ua' } }, valueType: 'STRING' } },
});
console.log(t.evaluate({ tier: 'gold', country: 'UA' }).getString('banner'), t.evaluate({ country: 'UA' }).getString('banner'));
```

**22.** Чому в задачі 21 користувач з `gold` і `UA` отримав саме це значення?

**23.** Що виведе скрипт?

```js
import { makeTemplate } from './rc-template.mjs';
const t = makeTemplate({
  parameters: { limit: { defaultValue: { value: 'ten' }, valueType: 'STRING' }, on: { defaultValue: { value: 'yes' }, valueType: 'STRING' } },
});
const c = t.evaluate({});
console.log(c.getNumber('limit'), c.getBoolean('on'), c.getString('limit'));
```

**24.** Що виведе скрипт?

```js
import { makeTemplate } from './rc-template.mjs';
const t = makeTemplate({ parameters: {}, defaultConfig: { retries: 3, debug: true } });
const c = t.evaluate({});
console.log(c.getNumber('retries'), c.getBoolean('debug'), c.getValue('retries').getSource(), c.getNumber('nothing'), c.getBoolean('nothing'));
```

**25.** Що виведе скрипт?

```js
import { makeTemplate, signal } from './rc-template.mjs';
const t = makeTemplate({
  conditions: { new_app: signal('build', ['200'], 'NUMERIC_GREATER_EQUAL') },
  parameters: { feature: { defaultValue: { value: 'off' }, conditionalValues: { new_app: { value: 'on' } }, valueType: 'STRING' } },
});
console.log(['150', '200', '250'].map(build => t.evaluate({ build }).getString('feature')).join(','));
```

**26.** Чому значення за замовчуванням у застосунку обов'язкові навіть з Remote Config?

**27.** Чим `fetch` відрізняється від `activate` і навіщо їх розділено?

**28.** Що виведе скрипт?

```js
import { makeTemplate, percent } from './rc-template.mjs';
const t = makeTemplate({
  conditions: { p: percent('exp', 0, 30) },
  parameters: { x: { defaultValue: { value: 'off' }, conditionalValues: { p: { value: 'on' } }, valueType: 'STRING' } },
});
const ids = Array.from({ length: 5000 }, (_, i) => `id${i}`);
const on = ids.filter(id => t.evaluate({ randomizationId: id }).getString('x') === 'on').length;
console.log(Math.round(on / 50));
```

**29.** Що виведе скрипт?

```js
import { makeTemplate, percent } from './rc-template.mjs';
const make = upper => makeTemplate({
  conditions: { p: percent('rollout', 0, upper) },
  parameters: { f: { defaultValue: { value: 'false' }, conditionalValues: { p: { value: 'true' } }, valueType: 'BOOLEAN' } },
});
const small = make(10), big = make(40);
const ids = Array.from({ length: 5000 }, (_, i) => `user${i}`);
const inSmall = ids.filter(id => small.evaluate({ randomizationId: id }).getBoolean('f'));
const stillOn = inSmall.filter(id => big.evaluate({ randomizationId: id }).getBoolean('f')).length;
console.log(inSmall.length > 0, stillOn === inSmall.length);
```

**30.** Що станеться з розподілом, якщо при розширенні розгортання змінити `seed`?

### Рівень 4. App Check

**31.** Що виведе скрипт?

```js
import { client } from './appcheck.mjs';
try { await client().call('guarded'); } catch (e) { console.log(e.code, e.message); }
```

**32.** Що виведе скрипт?

```js
import { client } from './appcheck.mjs';
console.log(JSON.stringify(await client({ appCheckToken: 'whatever' }).call('guarded')));
```

**33.** Чому результат задачі 32 не доводить, що App Check налаштовано правильно?

**34.** Що виведе скрипт?

```js
import { client } from './appcheck.mjs';
const c = client({ appCheckToken: 'x' });
try { await c.call('pay'); } catch (e) { console.log(e.code, e.message); }
```

**35.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, CustomProvider, getToken } from 'firebase/app-check';
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-lab', appId: '1:1:web:1' }, 't35');
let calls = 0;
const ac = initializeAppCheck(app, { provider: new CustomProvider({ getToken: async () => ({ token: `t${++calls}`, expireTimeMillis: Date.now() + 1000 }) }), isTokenAutoRefreshEnabled: false });
const a = (await getToken(ac)).token;
await new Promise(r => setTimeout(r, 1200));
const b = (await getToken(ac)).token;
console.log(a, b, calls);
```

**36.** Що виведе скрипт?

```js
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, CustomProvider } from 'firebase/app-check';
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-lab', appId: '1:1:web:1' }, 't36');
const provider = new CustomProvider({ getToken: async () => ({ token: 'x', expireTimeMillis: Date.now() + 1000 }) });
initializeAppCheck(app, { provider });
try { initializeAppCheck(app, { provider: new CustomProvider({ getToken: async () => ({ token: 'y', expireTimeMillis: Date.now() + 1000 }) }) }); } catch (e) { console.log(e.code); }
```

**37.** Як перевірити токен App Check у власній HTTP-функції?

**38.** Як безпечно увімкнути примусову перевірку для Firestore в застосунку, яким уже користуються?

**39.** Як тести CI на staging-проєкті проходять App Check?

**40.** Чому App Check не зупинить користувача, який перебирає паролі через справжній застосунок?

### Рівень 5. Практика

**41.** Напишіть Cloud Function, що на новий коментар надсилає сповіщення автору поста на всі його пристрої і видаляє мертві токени.

**42.** Напишіть серверний модуль, що завантажує шаблон Remote Config один раз, оновлює його раз на 5 хвилин і віддає значення для запиту.

**43.** Напишіть функцію `isEnabled(feature, uid, country)` поверх серверного шаблону з kill switch і відсотковим розгортанням, і перевірте її.

**44.** Опишіть план поступового запуску нової функції з Remote Config: етапи, метрики, відкат.

**45.** Напишіть клієнтський код, що не перемикає інтерфейс посеред сесії, але підхоплює нові значення при наступному запуску.

**46.** Напишіть callable-функцію реєстрації промокоду з одноразовим токеном App Check і перевіркою повтору.

**47.** Опишіть, як захистити публічну HTTP-функцію від скриптів: App Check, Auth, обмеження частоти.

**48.** Опишіть, що зберігати в Remote Config, а що — у Firestore, на прикладі налаштувань магазину.

**49.** Опишіть, як надсилати сповіщення за часовим поясом користувача о 9:00 його часу.

**50.** Складіть чек-лист запуску FCM, Remote Config і App Check у production з п'яти пунктів.

### Відповіді

**1.**

```text
messaging/invalid-payload
```

**2.**

```text
data must only contain string values
```

**3.** Серіалізувати: `data: { payload: JSON.stringify({ id: 1, tags: ['a'] }) }`, а в застосунку — `JSON.parse(message.data.payload)`. Загальний розмір `data` і `notification` — до 4 КБ.

**4.** Сповіщення з `notification` у фоні показує операційна система без участі коду; код отримує його лише при натисканні. Повідомлення лише з `data` завжди передається коду (обробник у сервіс-воркері, `onMessageReceived` на Android) — код вирішує, показувати чи оновити дані тихо.

**5.**

```text
news app/invalid-credential
/topics/news app/invalid-credential
news-2026 app/invalid-credential
новини messaging/invalid-payload
```

Перші три назви пройшли локальну перевірку і впали лише на облікових даних демо-проєкту; кирилицю відхилено ще до мережі. Префікс `/topics/` дозволено, назви тем — латиниця, цифри і `-_.~%`.

**6.** На тему може підписатися будь-який клієнт, що знає її назву, — `uid` легко вгадати, і чуже сповіщення прийде стороннім. Персональні повідомлення надсилають на токени пристроїв користувача, які зберігає сервер.

**7.** При перевстановленні застосунку, очищенні даних, відновленні на новому пристрої, а також періодично. Тому клієнт при кожному запуску отримує токен і оновлює запис з `updatedAt`, сервер видаляє токени за помилками надсилання і давно не оновлювані (наприклад, старші за 60 днів).

**8.**

```text
messaging/invalid-argument | messages must be a non-empty array
```

**9.** До 5 тем. `condition: "'sport' in topics && ('ua' in topics || 'pl' in topics)"`.

**10.** Клієнтський SDK FCM потребує браузерних API (сервіс-воркер, Push API, Notification), яких у Node немає. Сервер не отримує повідомлень, а надсилає їх через Admin SDK (`firebase-admin/messaging`) або HTTP v1 API.

**11.**

```text
messaging/invalid-payload | notification.imageUrl must be a valid URL string
```

**12.**

```text
app/invalid-credential
```

Значення `priority` Admin SDK локально не перевіряє: повідомлення дійшло до етапу облікових даних. У справжньому проєкті його відхилив би сервер FCM (`messaging/invalid-argument`); допустимі значення — `normal` і `high`.

**13.**

```js
const DEAD = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

function cleanupTokens(response, tokens) {
  return response.responses.flatMap((r, i) => (!r.success && DEAD.has(r.error?.code) ? [tokens[i]] : []));
}

const response = {
  responses: [
    { success: true, messageId: 'm1' },
    { success: false, error: { code: 'messaging/registration-token-not-registered' } },
    { success: false, error: { code: 'messaging/internal-error' } },
    { success: false, error: { code: 'messaging/invalid-registration-token' } },
  ],
};
console.log(cleanupTokens(response, ['t1', 't2', 't3', 't4']));
```

```text
[ 't2', 't4' ]
```

Тимчасові помилки (`internal-error`, `unavailable`) не означають мертвого токена — їх повторюють пізніше.

**14.** Підколекція `users/{uid}/devices/{token}` з полями `platform`, `updatedAt`. Токен як ID робить запис ідемпотентним: повторна реєстрація того самого пристрою перезаписує документ, а не створює дублікат; видалення мертвого токена — `delete` за відомим шляхом. Правила дозволяють користувачу писати лише у власну підколекцію.

**15.** TTL — скільки FCM зберігає недоставлене повідомлення, поки пристрій офлайн (до 28 днів). Коротким (секунди-хвилини) його роблять для повідомлень, що швидко втрачають сенс: вхідний дзвінок, код входу, «водій прибув». Застаріле повідомлення краще не доставити, ніж доставити пізно.

**16.** Тригер `onDocumentCreated('chats/{chatId}/messages/{msgId}')`: прочитати учасників чату, відкинути `from`, зібрати токени з `users/{uid}/devices` кожного учасника, надіслати `sendEachForMulticast` пакетами по 500 і видалити мертві токени за відповіддю.

**17.** `dryRun: true` надсилає повідомлення на сервер FCM для повної перевірки (адресат, облікові дані, формат), але не доставляє його. Звичайний `send` доставляє. Локальні перевірки формату Admin SDK робить в обох випадках ще до мережі.

**18.** На iOS повідомлення лише з даними — «тихе» пуш-сповіщення з `content-available`: система доставляє його на свій розсуд, з низьким пріоритетом, і може не доставити взагалі, якщо застосунок примусово закрито або мало заряду. Важливі повідомлення надсилають із `notification` (або `apns.payload.aps.alert`).

**19.**

```text
messaging/invalid-argument | Registration token(s) provided to unsubscribeFromTopic() must be a non-empty string or a non-empty array.
```

**20.** Зберігати час останнього сповіщення (`users/{uid}.lastNotifiedAt`) і в функції перевіряти його в транзакції; накопичувати події й надсилати дайджест (функція за розкладом); використовувати `collapseKey` / `apns-collapse-id`, щоб нові сповіщення того самого типу замінювали старі на пристрої.

**21.**

```text
gold ua
```

**22.** Умовні значення перевіряються в порядку умов у шаблоні, і перемагає перша, що виконалася. Умова `a` стоїть першою, тож `gold` переміг `ua`; користувач лише з `UA` отримав `ua`.

**23.**

```text
0 true ten
```

Рядок, що не є числом, дає `0`; булеве `true` дають лише `'1'`, `'true'`, `'t'`, `'yes'`, `'y'`, `'on'` (без урахування регістру).

**24.**

```text
3 true default 0 false
```

**25.**

```text
off,on,on
```

**26.** Перший запуск без мережі, недоступний сервер, помилка шаблону — застосунок має працювати зі значеннями, з якими його протестовано. Без значень за замовчуванням параметр стає порожнім рядком, `0` або `false`, що може вимкнути функції або зламати інтерфейс.

**27.** `fetch` завантажує новий шаблон у фоні, `activate` робить його значення поточними. Розділення дає змогу завантажити значення під час однієї сесії, а застосувати при наступному запуску — інтерфейс не перемикається на очах у користувача. `fetchAndActivate` — для випадків, коли значення читаються до показу екрана.

**28.**

```text
29
```

Приблизно 30% — частка користувачів, що потрапили в діапазон.

**29.**

```text
true true
```

**30.** Новий `seed` перемішує користувачів наново: частина тих, хто вже бачив функцію на 10%, її втратить, і з'являться інші. Для розширення розгортання змінюють лише верхню межу діапазону, а `seed` лишають.

**31.**

```text
functions/unauthenticated Unauthenticated [401]
```

**32.**

```text
{"appId":null,"alreadyConsumed":null}
```

**33.** Емулятор Functions перевіряє лише наявність токена, не підпис: будь-який рядок проходить, і `appId` — `null`. Справжність токена (провайдер, реєстрація застосунку, термін) перевіряється лише в хмарі. Налаштування перевіряють на staging-проєкті з debug-провайдером і метриками в консолі App Check.

**34.**

```text
functions/unauthenticated Sign in first [401]
```

App Check пройдено, але функція вимагає ще й Auth.

**35.**

```text
t1 t2 2
```

Кешований токен прострочився, тож SDK отримав новий у провайдера.

**36.**

```text
appCheck/already-initialized
```

**37.** Клієнт надсилає токен у заголовку `X-Firebase-AppCheck` (`(await getToken(appCheck)).token`). Функція: `const token = req.get('X-Firebase-AppCheck'); if (!token) return res.status(401).end(); try { await getAppCheck().verifyToken(token); } catch { return res.status(401).end(); }`, далі звичайна обробка. Для одноразових токенів — `verifyToken(token, { consume: true })` і перевірка `alreadyConsumed`.

**38.** Зареєструвати застосунки й провайдерів у консолі App Check, додати `initializeAppCheck` у клієнти і випустити оновлення. Стежити за метриками запитів (перевірені, неперевірені) у консолі App Check для Firestore. Коли частка неперевірених запитів упаде до прийнятної (старі версії майже не використовуються), увімкнути «Enforce»; за потреби — примусово оновити старі версії через Remote Config.

**39.** Debug-провайдер: у CI задають `FIREBASE_APPCHECK_DEBUG_TOKEN` значенням токена налагодження, зареєстрованого в консолі App Check для staging-застосунку і збереженого в секретах CI. SDK надсилає його замість атестації, і сервіси приймають запити. Production-проєкт токенів налагодження не має.

**40.** Справжній застосунок на справжньому пристрої отримує валідний токен App Check — атестація підтверджує застосунок, а не намір користувача. Від перебору захищають Auth (обмеження спроб, захист від зловживань), reCAPTCHA на вході, обмеження частоти у функціях і моніторинг.

**41.**

```js
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

export const notifyAuthor = onDocumentCreated('posts/{postId}/comments/{commentId}', async event => {
  const db = getFirestore();
  const comment = event.data.data();
  const post = (await db.doc(`posts/${event.params.postId}`).get()).data();
  if (!post || post.authorId === comment.authorId) return;
  const devices = await db.collection(`users/${post.authorId}/devices`).get();
  const tokens = devices.docs.map(d => d.id);
  if (!tokens.length) return;
  const response = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title: 'New comment', body: comment.text.slice(0, 100) },
    data: { postId: event.params.postId },
  });
  const dead = cleanupTokens(response, tokens);
  await Promise.all(dead.map(t => db.doc(`users/${post.authorId}/devices/${t}`).delete()));
});
```

```js
import { adminDb } from './admin.mjs';

const DEAD = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);
const cleanupTokens = (response, tokens) => response.responses.flatMap((r, i) => (!r.success && DEAD.has(r.error?.code) ? [tokens[i]] : []));

async function notifyAuthor(postId, comment, messaging) {
  const post = (await adminDb.doc(`posts/${postId}`).get()).data();
  if (!post || post.authorId === comment.authorId) return 'skipped';
  const tokens = (await adminDb.collection(`users/${post.authorId}/devices`).get()).docs.map(d => d.id);
  if (!tokens.length) return 'no devices';
  const response = await messaging.sendEachForMulticast({ tokens, notification: { title: 'New comment', body: comment.text.slice(0, 100) }, data: { postId } });
  const dead = cleanupTokens(response, tokens);
  await Promise.all(dead.map(t => adminDb.doc(`users/${post.authorId}/devices/${t}`).delete()));
  return `sent ${response.successCount}, removed ${dead.length}`;
}

const fakeMessaging = { sendEachForMulticast: async ({ tokens }) => ({ successCount: tokens.filter(t => t !== 'old').length, responses: tokens.map(t => (t === 'old' ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })) }) };
await adminDb.doc('posts/p1').set({ authorId: 'ann' });
await adminDb.doc('users/ann/devices/phone').set({ platform: 'android' });
await adminDb.doc('users/ann/devices/old').set({ platform: 'web' });
console.log(await notifyAuthor('p1', { authorId: 'bob', text: 'Nice!' }, fakeMessaging));
console.log(await notifyAuthor('p1', { authorId: 'ann', text: 'Self' }, fakeMessaging));
console.log((await adminDb.collection('users/ann/devices').get()).docs.map(d => d.id));
```

```text
sent 1, removed 1
skipped
[ 'phone' ]
```

Логіку перевірено з підставним `messaging`, бо демо-проєкт не може надсилати повідомлення; у функції — справжній `getMessaging()`.

**42.**

```js
import { makeTemplate, signal } from './rc-template.mjs';

function cachedConfig(loadTemplate, ttlMs) {
  let template;
  let loadedAt = 0;
  let loads = 0;
  return async context => {
    if (!template || Date.now() - loadedAt > ttlMs) {
      template = await loadTemplate();
      loadedAt = Date.now();
      loads++;
    }
    return { config: template.evaluate(context), loads };
  };
}

const getConfig = cachedConfig(async () => makeTemplate({
  conditions: { pro: signal('plan', ['pro']) },
  parameters: { rate_limit: { defaultValue: { value: '60' }, conditionalValues: { pro: { value: '600' } }, valueType: 'NUMBER' } },
}), 5 * 60 * 1000);

for (const plan of ['free', 'pro', 'free']) {
  const { config, loads } = await getConfig({ plan });
  console.log(plan, config.getNumber('rate_limit'), 'loads:', loads);
}
```

```text
free 60 loads: 1
pro 600 loads: 1
free 60 loads: 1
```

У production `loadTemplate` — `const t = getRemoteConfig().getServerTemplate({ defaultConfig }); await t.load(); return t;`. Шаблон живе в глобальній змінній екземпляра функції і завантажується не частіше раз на 5 хвилин.

**43.**

```js
import { makeTemplate, percent, signal } from './rc-template.mjs';

const template = makeTemplate({
  conditions: { ua_rollout: { andCondition: { conditions: [signal('country', ['UA']), percent('reviews-v2', 0, 50)] } } },
  parameters: {
    reviews_v2_kill: { defaultValue: { value: 'false' }, valueType: 'BOOLEAN' },
    reviews_v2: { defaultValue: { value: 'false' }, conditionalValues: { ua_rollout: { value: 'true' } }, valueType: 'BOOLEAN' },
  },
});

function isEnabled(feature, uid, country) {
  const config = template.evaluate({ randomizationId: uid, country });
  if (config.getBoolean(`${feature}_kill`)) return false;
  return config.getBoolean(feature);
}

const ids = Array.from({ length: 4000 }, (_, i) => `u${i}`);
const pct = country => Math.round(ids.filter(id => isEnabled('reviews_v2', id, country)).length / 40);
console.log('UA:', pct('UA'), 'PL:', pct('PL'));
```

```text
UA: 49 PL: 0
```

**44.** Етапи: внутрішні користувачі (власний сигнал або аудиторія `staff`) → 1% → 5% → 25% → 50% → 100%, з тим самим `seed`. На кожному етапі — метрики: частота помилок і збоїв (Crashlytics), конверсія, затримка, звернення в підтримку; порівняння з контрольною групою. Перехід далі — лише якщо метрики не гірші за поріг. Відкат — kill switch або повернення діапазону, що діє на наступному `fetch`; через кеш клієнтів відкат займає до `minimumFetchIntervalMillis` або миттєво з `onConfigUpdate`. Після 100% — видалити параметр і стару гілку коду.

**45.**

```js
const rc = getRemoteConfig(app);
rc.defaultConfig = { checkout_v2: false };
await activate(rc);
renderApp({ checkoutV2: getValue(rc, 'checkout_v2').asBoolean() });
fetchConfig(rc);
```

При запуску `activate` застосовує значення, завантажені попередньою сесією, і інтерфейс будується з них; `fetchConfig` у фоні завантажує нові, які стануть активними при наступному запуску. `onConfigUpdate` у такій схемі не викликає `activate` для параметрів інтерфейсу.

**46.**

```js
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const redeemPromo = onCall({ enforceAppCheck: true, consumeAppCheckToken: true }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  if (request.app.alreadyConsumed) throw new HttpsError('permission-denied', 'Replay detected');
  const code = String(request.data?.code ?? '').toUpperCase();
  const db = getFirestore();
  return db.runTransaction(async tx => {
    const promo = db.doc(`promos/${code}`);
    const use = db.doc(`promos/${code}/uses/${request.auth.uid}`);
    const [p, u] = await Promise.all([tx.get(promo), tx.get(use)]);
    if (!p.exists || p.get('left') <= 0) throw new HttpsError('not-found', 'No such promo');
    if (u.exists) throw new HttpsError('already-exists', 'Already used');
    tx.update(promo, { left: FieldValue.increment(-1) });
    tx.set(use, { at: FieldValue.serverTimestamp() });
    return { discount: p.get('discount') };
  });
});
```

Клієнт викликає з `limitedUseAppCheckTokens: true` в опціях `httpsCallable`, щоб SDK надіслав одноразовий токен. В емуляторі токен не перевіряється і `alreadyConsumed` завжди `false`; перевірка повтору працює лише в хмарі.

**47.** App Check з примусовою перевіркою відсікає запити не з ваших застосунків. Auth (ID-токен у заголовку) прив'язує запит до користувача, а для анонімних сценаріїв — анонімний вхід. Обмеження частоти за `uid` і IP: лічильник у Firestore або Realtime Database з вікном часу, відповідь `429`. `maxInstances` обмежує вартість лавини. Для особливо чутливих дій — одноразові токени App Check і reCAPTCHA.

**48.** Remote Config — те, що однакове для груп і змінюється рідко: тексти банерів, прапорці функцій, ліміти, порядок блоків головної, кольори акції. Firestore — дані, що змінюються часто, належать конкретним сутностям або потребують запитів і транзакцій: товари, ціни, залишки, замовлення, налаштування конкретного магазину. Ціни в Remote Config не тримають: шаблон кешується клієнтами годинами, і ціна в кошику розійдеться з ціною в базі.

**49.** Зберігати часовий пояс у профілі (`timeZone: 'Europe/Kyiv'`). Функція за розкладом щогодини: для кожного поясу, де зараз 9:00 (обчислити через `Intl.DateTimeFormat` з `timeZone`), вибрати користувачів цього поясу (`where('timeZone', 'in', zones)`) і надіслати пакети `sendEachForMulticast`. Для великих аудиторій — черга задач `onTaskDispatched` з розбиттям на пакети.

**50.** FCM: токени зберігаються з `updatedAt`, мертві видаляються за помилками надсилання, персональні сповіщення — на токени, не на теми. Remote Config: кожен параметр має значення за замовчуванням у застосунку, секретів у шаблоні немає, розгортання — з фіксованим `seed` і kill switch. App Check: зареєстровано всіх провайдерів, примусову перевірку ввімкнено після метрик, токени налагодження — лише в секретах CI. Callable-функції з чутливими діями — `enforceAppCheck` і перевірка Auth. Моніторинг: метрики App Check, частка доставки FCM, історія і відкат шаблонів Remote Config.
