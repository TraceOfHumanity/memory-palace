# Facade — патерн «просте обличчя складної системи»

Щоб завести автомобіль, водій повертає ключ. За цим — насос, свічки, стартер, перевірка датчиків у точному порядку. Якби кожен водій мусив робити це сам, більшість забувала б один крок. Ключ запалювання — фасад. У програмі ним стає функція `publish(post)`, за якою ховаються завантаження зображення, запис у базу, очищення кешу й сповіщення.

Пов'язані нотатки: [adapter](adapter.md), [mediator](mediator.md), [template method](template-method.md), [[06 Як проєктувати функції]], [[04 Межі — модулі й сервіси]], [[Патерни — зміст]].

---

## 1. Що таке Facade

Facade — структурний патерн: один простий вхід до підсистеми з багатьох частин. Він знає, кого, в якому порядку й з якими параметрами покликати, а той, хто користується, — лише чого хоче.

Фасад нічого не вміє сам і нічого не змінює в частинах. Його цінність — у **знанні**: послідовність, замовчування, що робити, якщо третій крок упав. Без фасаду це знання розкопійоване в кожному місці виклику, і кожна копія трохи інша.

## 2. Проблема: кожен збирає сам

```js
const files = { read: (n) => `raw:${n}` };
const decoder = { decode: (raw) => ({ frames: raw.length }) };
const filters = { denoise: (v) => ({ ...v, clean: true }), resize: (v, w) => ({ ...v, width: w }) };
const encoder = { encode: (v, format) => `${format}(${v.width}px, clean=${v.clean ?? false})` };

const video = decoder.decode(files.read("cat.mov"));
console.log(encoder.encode(filters.resize(filters.denoise(video), 720), "mp4"));
const other = decoder.decode(files.read("dog.mov"));
console.log(encoder.encode(filters.resize(other, 720), "mp4"));
```

```text
mp4(720px, clean=true)
mp4(720px, clean=false)
```

Другий раз забули прибрати шум. Порядок і склад кроків — знання, і воно має жити в одному місці.

## 3. Реалізація

У JavaScript фасад — зазвичай **функція** або **модуль**, а не клас:

```js
const createConverter = ({ files, decoder, filters, encoder }) => ({
  convert(name, { width = 1080, format = "mp4", denoise = true } = {}) {
    let video = decoder.decode(files.read(name));
    if (denoise) video = filters.denoise(video);
    return encoder.encode(filters.resize(video, width), format);
  },
});
const converter = createConverter({
  files: { read: (n) => `raw:${n}` },
  decoder: { decode: (raw) => ({ frames: raw.length }) },
  filters: { denoise: (v) => ({ ...v, clean: true }), resize: (v, w) => ({ ...v, width: w }) },
  encoder: { encode: (v, f) => `${f}(${v.width}px, clean=${v.clean ?? false})` },
});
console.log(converter.convert("cat.mov"), converter.convert("dog.mov", { width: 720, denoise: false }));
```

```text
mp4(1080px, clean=true) mp4(720px, clean=false)
```

Добрий фасад:

- має **розумні замовчування**: найчастіший випадок — без параметрів;
- говорить мовою завдання (`convert`), а не частин (`decodeAndFilter`);
- **не забороняє** дістатися частин тому, кому потрібно більше.

Залежності тут передано параметром, а не створено всередині. Фасад, який сам робить `new Decoder()`, неможливо перевірити без справжнього декодера. Про це — [dependency injection](dependency-injection.md).

## 4. Глибокий і мілкий фасад

Чи вартий фасад свого місця, видно з простого порівняння: **скільки він ховає** проти **скільки треба вивчити**, щоб ним користуватися. Джон Остергаут називає модулі з малим входом і великим умістом *глибокими*, а з великим входом і малим умістом — *мілкими*.

| | Вхід | Сховано |
|---|---|---|
| `fs.readFile(path)` | один рядок | відкриття, розмір, буфери, часткове читання, закриття при помилці |
| `getUser = (id) => api.get("/users/" + id)` | один рядок | один рядок |
| `convert(name, 11 параметрів)` | одинадцять рішень | ті самі одинадцять рішень |

Другий не шкодить, але й не ховає нічого. Третій — найгірший: додав шар і не забрав жодного рішення. Параметр, який просто передають далі, — ознака, що фасад не вирішив, а переклав вибір на вас.

Звідси практичне правило: **починайте з виклику**. Напишіть рядок, який хотіли б бачити в коді (`await publish(post)`), і лише потім робіть так, щоб він спрацював. Якщо почати з частин, фасад вийде переліком частин.

## 5. Модуль як фасад

Файл `index.js` — фасад теки: назовні лише те, що обіцяно, решта — внутрішня справа.

`main.mjs`

```js
import { signIn } from "./auth/index.js";
console.log(signIn("ann", "secret"));
```

`auth/index.js`

```js
export { signIn } from "./sign-in.js";
```

`auth/sign-in.js`

```js
import { check } from "./password.js";
import { create } from "./session.js";
export const signIn = (name, password) => (check(name, password) ? create(name) : null);
```

`auth/password.js`

```js
export const check = (name, password) => password === "secret";
```

`auth/session.js`

```js
export const create = (name) => ({ user: name, token: `t-${name}` });
```

```bash
node main.mjs
```

```text
{ user: 'ann', token: 't-ann' }
```

У пакеті межу тримає поле `exports` у `package.json`: чужий код фізично не імпортує `auth/session.js`. Усередині проєкту — правило лінтера.

Обережно з `index.js`, що перевивозить **усе** з десятків файлів: збирач і тести тягнуть зайве, легко виникає коло імпортів. Фасад показує мало.

## 6. Фасади довкола вас

| Фасад | Що ховає |
|---|---|
| `fetch` | з'єднання, TLS, перенаправлення, кеш |
| `fs.promises.readFile` | відкрити, прочитати частинами, закрити |
| jQuery `$` | різницю старих браузерів |
| `docker run` | завантажити, створити, під'єднати, запустити |
| сервер для інтерфейсу (BFF) | десяток внутрішніх сервісів |

`readFile` показовий: для звичайного файла — один рядок, а для гігантського є `createReadStream`. Простий вхід не скасовує повного.

Спільне в них усіх: під простим входом лежить повний, і до нього **можна спуститися**. `fetch` віддає `response.body` потоком, `docker run` складається з `pull`, `create`, `start`, які є й окремо. Якщо спуску немає, один незвичний випадок змусить або відмовитися від фасаду зовсім, або додавати йому дванадцятий параметр.

## 7. Дірявий фасад

Спрощення ховає складність, але не знищує. Якщо `getUserPage(id)` робить дев'ять запитів, той, хто викликає його в циклі, здивується. Тому:

- назва й опис мають чесно казати про дороге: `loadReport`, а не `report`;
- помилки мають пояснювати, **який** крок упав.

```js
const step = async (name, f) => {
  try {
    return await f();
  } catch (e) {
    throw new Error(`publish: ${name} failed`, { cause: e });
  }
};
const publish = async (post, { images, db, cache }) => {
  const url = await step("upload image", () => images.upload(post.image));
  const saved = await step("save post", () => db.save({ ...post, image: url }));
  await step("clear cache", () => cache.clear("posts"));
  return saved;
};
const deps = {
  images: { upload: async () => "/1.png" },
  db: {
    save: async () => {
      throw new Error("timeout");
    },
  },
  cache: { clear: async () => {} },
};
await publish({ image: "x" }, deps).catch((e) => console.log(e.message, "←", e.cause.message));
```

```text
publish: save post failed ← timeout
```

Джоел Спольскі назвав це **законом дірявих абстракцій**: усяка нетривіальна абстракція десь протікає. Мережа зникає, диск закінчується, порядок стає важливим. Тому добрий фасад не вдає, що складності немає, а **обирає**, що показати: повільність — назвою й промісом, можливу відмову — видимою помилкою, скасування — параметром `signal`.

## 8. Усе або нічого

Фасад, що робить кілька кроків, мусить мати відповідь на питання: що лишиться, якщо впаде середній? У прикладі вище зображення вже завантажено, а допису немає. Є чотири чесні відповіді.

| Підхід | Коли |
|---|---|
| усе в одній транзакції | усі кроки в одній базі |
| скасувати зроблене | кроки оборотні |
| упорядкувати: небезпечне наприкінці | часто досить просто цього |
| лишити сміття й прибирати згодом | сміття дешеве (зайвий файл) |

Скасування вручну — це вкладені `try`. Чистіше накопичувати прибирання на ходу:

```js
const withCleanup = async (work) => {
  const cleanups = [];
  try {
    return await work((f) => cleanups.push(f));
  } catch (e) {
    for (const f of cleanups.reverse()) await f().catch(() => {});
    throw e;
  }
};
const files = new Set();
const images = {
  upload: async (n) => {
    files.add(n);
    return n;
  },
  remove: async (n) => {
    files.delete(n);
  },
};
const publish = (post, db) =>
  withCleanup(async (onFail) => {
    const url = await images.upload(post.image);
    onFail(() => images.remove(url));
    return db.save({ ...post, image: url });
  });
await publish({ image: "ok.png" }, { save: async (p) => p });
await publish(
  { image: "bad.png" },
  {
    save: async () => {
      throw new Error("db down");
    },
  },
).catch((e) => console.log(e.message));
console.log([...files]);
```

```text
db down
[ 'ok.png' ]
```

Крок і його скасування записані поруч, тож додати новий крок і забути про прибирання важче. У мові для цього є й `AsyncDisposableStack`, а як бути між кількома сервісами — у [[18 Саги, outbox та ідемпотентність]].

## 9. Фасад над старим кодом

Найцінніше застосування, про яке рідко кажуть: **перегородка перед переробкою**. Є модуль, якого всі бояться: сорок експортів, глобальний стан. Переписати відразу не можна.

1. З'ясовуєте, що ним **насправді** роблять: зазвичай чотири-п'ять речей.
2. Пишете фасад рівно на них; усередині — виклики старого.
3. Переводите виклики на фасад, по одному.
4. Коли повз фасад не ходить ніхто, міняєте нутрощі як завгодно.

```js
const legacy = {
  state: null,
  init(mode) {
    this.state = { mode, rows: [] };
  },
  addRow(a, b, c) {
    this.state.rows.push([a, b, c]);
  },
  calc() {
    return this.state.rows.reduce((s, [, q, p]) => s + q * p, 0);
  },
};
const viaLegacy = {
  invoiceTotal(items) {
    legacy.init(2);
    items.forEach((i) => legacy.addRow(i.name, i.count, i.price));
    return legacy.calc();
  },
};
const modern = { invoiceTotal: (items) => items.reduce((s, i) => s + i.count * i.price, 0) };
const compared = (a, b, report) => ({
  invoiceTotal(items) {
    const [x, y] = [a.invoiceTotal(items), b.invoiceTotal(items)];
    if (x !== y) report({ items, x, y });
    return x;
  },
});
const problems = [];
const invoices = compared(viaLegacy, modern, (p) => problems.push(p));
console.log(
  invoices.invoiceTotal([
    { name: "Tea", count: 2, price: 45 },
    { name: "Cup", count: 1, price: 40 },
  ]),
  problems.length,
);
```

```text
130 0
```

`compared` працює, бо обидві реалізації мають однаковий вхід: відповідає стара, нова рахує поруч, розбіжності йдуть у журнал. Коли журнал мовчить місяць, стару видаляють. Такий поступовий перехід звуть «деревом-душителем» (strangler fig).

## 10. Бог-об'єкт

Фасад росте непомітно: спершу `convert`, потім `login`, `sendEmail`, `getStats`… Ознаки біди: понад десяток методів, усі від нього залежать, у ньому з'явилися **правила**. Діліть за завданнями: `billing`, `catalog`, `auth`.

| | Facade | [Adapter](adapter.md) | [Mediator](mediator.md) |
|---|---|---|---|
| Мета | простіше | сумісно | роз'єднати частини |
| Частини знають про нього | ні | ні | **так** |
| Напрям | назовні → всередину | назовні → всередину | між частинами |

## Ключовий приклад: реєстрація користувача

Треба перевірити пошту, зберегти користувача, створити сеанс, надіслати лист.

```js
const users = new Map();
const mails = [];
const parts = {
  checkEmail: (email) => {
    if (!email.includes("@")) throw new Error("bad email");
    return email.trim().toLowerCase();
  },
  saveUser: async (email) => {
    if (users.has(email)) throw new Error("already registered");
    users.set(email, { email });
    return users.get(email);
  },
  openSession: async (user) => `session-of-${user.email}`,
  sendMail: async (to) => {
    mails.push(to);
  },
};
```

**Спосіб 1. Обробник робить усе сам.**

```js
const webHandler = async (body) => {
  const email = parts.checkEmail(body.email);
  const user = await parts.saveUser(email);
  await parts.sendMail(user.email);
  return { status: 201, session: await parts.openSession(user) };
};
const adminHandler = async (body) => {
  const user = await parts.saveUser(body.email);
  return { status: 201, user };
};
await webHandler({ email: "Ann@Example.com" });
await adminHandler({ email: "ANN@example.com" });
console.log([...users.keys()], mails);
```

```text
[ 'ann@example.com', 'ANN@example.com' ] [ 'ann@example.com' ]
```

В адмінці забули перевірку — і та сама людина записана двічі.

**Спосіб 2. Фасад-функція.**

```js
const register = async (rawEmail) => {
  const user = await parts.saveUser(parts.checkEmail(rawEmail));
  await parts.sendMail(user.email);
  return { user, session: await parts.openSession(user) };
};
await register("Ann@Example.com");
await register("ANN@example.com").catch((e) => console.log(e.message));
console.log(users.size, mails);
```

```text
already registered
1 [ 'ann@example.com' ]
```

Правило записано раз. Але якщо пошта лежить, упаде вся реєстрація, хоча користувача вже збережено.

**Спосіб 3. Фасад, що розрізняє обов'язкове й бажане.**

```js
const createRegistration =
  ({ checkEmail, saveUser, openSession, sendMail }, onProblem) =>
  async (rawEmail) => {
    const user = await saveUser(checkEmail(rawEmail));
    const session = await openSession(user);
    const welcome = await sendMail(user.email).then(
      () => "sent",
      (e) => {
        onProblem("welcome mail", e);
        return "delayed";
      },
    );
    return { user, session, welcome };
  };
const problems = [];
const register = createRegistration(
  {
    ...parts,
    sendMail: async () => {
      throw new Error("smtp down");
    },
  },
  (what, e) => problems.push(`${what}: ${e.message}`),
);
console.log(await register("bo@example.com"), problems);
```

```text
{
  user: { email: 'bo@example.com' },
  session: 'session-of-bo@example.com',
  welcome: 'delayed'
} [ 'welcome mail: smtp down' ]
```

**Урок:** фасад — місце, де ухвалюють рішення про **весь сценарій**: порядок, обов'язкове й бажане, що робити зі збоєм. Якщо він лише переставляє виклики, ви отримали коротший запис, але не отримали рішення.

## Кілька способів зрозуміти

- **Рецепція готелю.** Один стіл замість дзвінків прибиральниці, кухареві й охороні. Але піти на кухню вам ніхто не забороняє.
- **Пульт телевізора.** Десять кнопок на тисячу налаштувань.
- **Речення замість абзацу.** `publish(post)` — назва абзацу, який інакше довелося б перечитувати щоразу.
- **Шов.** Лінія, по якій систему можна розрізати й замінити один бік.

## Передбачте

**1.** Фасад має метод `convert(name, options)`, і `options` повністю передається в кодувальник. Кодувальник оновили, параметр перейменовано. Що зламається?

*Міркування:* усі, хто передавав його крізь фасад. Форма частини просочилася назовні: фасад її не сховав, а лише переніс.

**2.** П'ять модулів імпортують `auth/index.js`, а `auth/session.js` імпортує один із них. Що буде?

*Міркування:* коло імпортів. Фасад має залежати від частин, а частини — ніколи від фасаду й тих, хто ним користується.

**3.** Усі кроки фасаду незалежні, кожен по 200 мс, їх п'ять. Скільки триватиме виклик?

*Міркування:* із `await` по черзі — секунду, з `Promise.all` — 200 мс. Виправити досить в одному місці, і це теж користь фасаду.

## Типові помилки

- **Фасад-труба**: кожен метод просто кличе однойменний метод частини.
- **Обов'язковий фасад** без дороги до частин: незвичні випадки ростуть параметрами.
- **Правила у фасаді.** Знижка для постійних — це предметна частина, а не порядок кроків.
- **Один на все**: `AppService` із сорока методами.
- **Проковтнута помилка** заради «простоти»: `return null` замість причини.
- **Частини, що знають про фасад**, — це вже [посередник](mediator.md), і коло залежностей.

## Шпаргалка

- Один простий вхід для типового сценарію.
- Функція або модуль; залежності — параметром.
- Замовчування для більшості, повний доступ для решти.
- Порядок кроків живе в одному місці.
- Не ховайте ціну й причину помилки; не нарощуйте до бог-об'єкта.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи знають частини підсистеми про фасад?

**2.** Чим фасад відрізняється від звичайної допоміжної функції?

**3.** Які замовчування мав би `createServer()`?

### Рівень 2. Розібратися

**4.** Фасад `api.getAll()` приховує сторінки й збирає всі записи. Що може піти не так?

**5.** Команда вимагає: «звертатися до бази лише через фасад». Чи доречно?

**6.** У фасаді з'явилося `if (user.vip) discount = 10`. Що не так?

**7.** Як тестувати фасад?

### Рівень 3. Написати

**8.** `http` поверх `fetch`: базова адреса, JSON, помилка за статусом, межа часу.

**9.** Фасад кешу: `getOrLoad(key, load)` без одночасного подвійного завантаження.

**10.** Фасад, що показує прогрес довгого сценарію.

### Відповіді

1. Ні. Їх можна використовувати й без нього.

2. Задумом: це **домовлений вхід** до цілої підсистеми, а не скорочення двох рядків.

3. Безпечні й найчастіші: порт із оточення, межа розміру тіла, межі часу, журнал.

4. Мільйон записів у пам'яті. Краще асинхронний ітератор: `for await (const x of api.items())`.

5. Так, якщо це межа модуля. Але тоді фасад має давати все потрібне, інакше його обходитимуть.

6. Це правило предметної області. Фасад координує, а вирішує ядро.

7. Кілька наскрізних сценаріїв із простими підробками частин: чи всі кроки є, порядок, що при збої. Самі частини мають свої тести.

8. Один з розв'язків:

   ```js
   const createHttp = ({ base, fetch = globalThis.fetch, ms = 5000 }) => {
     const send = async (method, path, body) => {
       const r = await fetch(new URL(path, base), {
         method,
         headers: body === undefined ? {} : { "content-type": "application/json" },
         body: body === undefined ? undefined : JSON.stringify(body),
         signal: AbortSignal.timeout(ms),
       });
       if (!r.ok) throw Object.assign(new Error(`${method} ${path}: ${r.status}`), { status: r.status });
       return r.status === 204 ? null : r.json();
     };
     return { get: (p) => send("GET", p), post: (p, b) => send("POST", p, b), delete: (p) => send("DELETE", p) };
   };
   const fake = async (url, { method, body }) => {
     if (url.pathname === "/none") return new Response("", { status: 404 });
     if (method === "DELETE") return new Response(null, { status: 204 });
     return Response.json({ path: url.pathname, body: body ?? null });
   };
   const http = createHttp({ base: "https://api.example.com", fetch: fake });
   console.log(await http.get("/users"), await http.post("/users", { a: 1 }), await http.delete("/users/1"));
   await http.get("/none").catch((e) => console.log(e.message, e.status));
   ```

   ```text
   { path: '/users', body: null } { path: '/users', body: '{"a":1}' } null
   GET /none: 404 404
   ```

9. Один з розв'язків:

   ```js
   const createCache = ({ ms, now = Date.now }) => {
     const items = new Map();
     return {
       getOrLoad(key, load) {
         const hit = items.get(key);
         if (hit && hit.until > now()) return hit.promise;
         const promise = Promise.resolve(load(key));
         items.set(key, { promise, until: now() + ms });
         promise.catch(() => { if (items.get(key)?.promise === promise) items.delete(key); });
         return promise;
       },
     };
   };
   let time = 0;
   let loads = 0;
   const cache = createCache({ ms: 100, now: () => time });
   const load = async (k) => `${k}${++loads}`;
   console.log(await Promise.all([cache.getOrLoad("a", load), cache.getOrLoad("a", load)]));
   time = 101;
   console.log(await cache.getOrLoad("a", load), loads);
   ```

   ```text
   [ 'a1', 'a1' ]
   a2 2
   ```

10. Один з розв'язків:

   ```js
   const scenario = (steps) =>
     async function* (input) {
       let value = input;
       for (const [i, [name, f]] of steps.entries()) {
         yield { step: name, done: i, of: steps.length };
         value = await f(value);
       }
       yield { result: value, done: steps.length, of: steps.length };
     };
   const build = scenario([
     ["compile", async (s) => s.toUpperCase()],
     ["minify", async (s) => s.replaceAll(" ", "")],
   ]);
   for await (const event of build("a b c")) console.log(event);
   ```

   ```text
   { step: 'compile', done: 0, of: 2 }
   { step: 'minify', done: 1, of: 2 }
   { result: 'ABC', done: 2, of: 2 }
   ```
