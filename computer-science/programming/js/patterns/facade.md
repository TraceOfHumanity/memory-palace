# Facade — патерн «просте обличчя складної системи»

## 1. Що таке Facade

Facade — структурний патерн: один простий вхід до підсистеми з багатьох частин. Він знає, кого, в якому порядку й з якими параметрами покликати, а той, хто користується, — лише чого хоче.

Коли корисно: типовий сценарій потребує п'яти викликів; підсистема складна, а більшості потрібні 10% її; ви хочете мати одну межу між модулями.

Пов'язані нотатки: [adapter](adapter.md), [mediator](mediator.md), [[06 Як проєктувати функції]], [[Патерни — зміст]].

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

## 4. Модуль як фасад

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

## 5. Фасади довкола вас

| Фасад | Що ховає |
|---|---|
| `fetch` | з'єднання, TLS, перенаправлення, кеш |
| `fs.promises.readFile` | відкрити, прочитати частинами, закрити |
| jQuery `$` | різницю старих браузерів |
| `docker run` | завантажити, створити, під'єднати, запустити |
| сервер для інтерфейсу (BFF) | десяток внутрішніх сервісів |

`readFile` показовий: для звичайного файла — один рядок, а для гігантського є `createReadStream`. Простий вхід не скасовує повного.

## 6. Дірявий фасад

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
const deps = { images: { upload: async () => "/1.png" }, db: { save: async () => { throw new Error("timeout"); } }, cache: { clear: async () => {} } };
await publish({ image: "x" }, deps).catch((e) => console.log(e.message, "←", e.cause.message));
```

```text
publish: save post failed ← timeout
```

## 7. Бог-об'єкт

Фасад росте непомітно: спершу `convert`, потім `login`, `sendEmail`, `getStats`… Ознаки біди: понад десяток методів, усі від нього залежать, у ньому з'явилися **правила**. Діліть за завданнями: `billing`, `catalog`, `auth`.

| | Facade | [Adapter](adapter.md) | [Mediator](mediator.md) |
|---|---|---|---|
| Мета | простіше | сумісно | роз'єднати частини |
| Частини знають про нього | ні | ні | **так** |
| Напрям | назовні → всередину | назовні → всередину | між частинами |

## Підсумок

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
   const scenario = (steps) => async function* (input) {
     let value = input;
     for (const [i, [name, f]] of steps.entries()) {
       yield { step: name, done: i, of: steps.length };
       value = await f(value);
     }
     yield { result: value, done: steps.length, of: steps.length };
   };
   const build = scenario([["compile", async (s) => s.toUpperCase()], ["minify", async (s) => s.replaceAll(" ", "")]]);
   for await (const event of build("a b c")) console.log(event);
   ```

   ```text
   { step: 'compile', done: 0, of: 2 }
   { step: 'minify', done: 1, of: 2 }
   { result: 'ABC', done: 2, of: 2 }
   ```
