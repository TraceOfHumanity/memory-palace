# CSP і Trusted Types

Хтось колись забуде екранувати. Питання — що буде далі. `Content-Security-Policy` каже браузеру: «виконуй лише скрипти, які я назвав». Вставлений чужий тег є на сторінці, але мовчить. А `Trusted Types` іде далі й не дає навіть вставити рядок у небезпечне місце.

Пов'язані нотатки: [[02 XSS]], [[06 Вікна, рамки і чужі сторінки]], [[09 Залежності, секрети й чужий код]], [HTTP і HTTPS](../../../networks/http-https.md).

---

## 1. Заголовок, що вимикає чуже

Сервер додає до сторінки заголовок. Тут `headers.json` показує, з якими заголовками її віддано:

`headers.json`

```json
{ "index.html": { "Content-Security-Policy": "script-src 'self'" } }
```

```html
<div id="box"></div>
<script>window.inline = "ran";</script>
```

```js
document.addEventListener("securitypolicyviolation", (e) => console.log("blocked", e.effectiveDirective, e.blockedURI));
box.innerHTML = '<img src="x" onerror="window.handler = 1">';
await new Promise((r) => setTimeout(r, 100));
console.log(window.inline, window.handler);
try {
  new Function("return 1")();
} catch (e) {
  console.log(e.name);
}
```

```text
blocked script-src-attr inline
undefined undefined
EvalError
blocked script-src eval
```

Файл `main.js` зі свого сервера працює, а все вбудоване — ні: ні `<script>…</script>`, ні `onerror`, ні `eval`.

CSP — **другий** рубіж. Він не лагодить дірку, а не дає нею скористатися.

## 2. Директиви

| Директива | Керує |
|---|---|
| `default-src` | усім, що не названо окремо |
| `script-src`, `style-src`, `img-src`, `font-src` | звідки брати |
| `connect-src` | куди `fetch`, WebSocket: заважає **винести** дані |
| `frame-src` | кого вбудовуєте ви |
| `frame-ancestors` | хто вбудовує **вас** |
| `form-action` | куди можна надсилати форми |
| `base-uri` | чи можна підмінити `<base>` |
| `object-src` | старі плагіни: завжди `'none'` |

`base-uri`, `form-action` і `frame-ancestors` **не** беруть значення з `default-src`: пишіть їх окремо.

| Джерело | Зміст |
|---|---|
| `'self'` | свій домен |
| `'none'` | ніхто |
| `'nonce-…'` | тег із цим одноразовим числом |
| `'sha256-…'` | скрипт саме з таким вмістом |
| `'strict-dynamic'` | довіряти тому, кого підвантажив довірений |
| `'unsafe-inline'`, `'unsafe-eval'` | вимкнути захист |

## 3. Одноразове число

Список доменів зазвичай дірявий: на великому CDN лежить і стара бібліотека, якою обійдуть захист. Надійніша **сувора політика**: довіряють не місцю, а тегу.

`headers.json`

```json
{ "index.html": { "Content-Security-Policy": "script-src 'nonce-r4nd0m' 'self'; object-src 'none'; base-uri 'none'" } }
```

```html
<script nonce="r4nd0m">window.mine = 1;</script>
<script>window.injected = 1;</script>
<script nonce="guess">window.guessed = 1;</script>
```

```js
console.log(window.mine, window.injected, window.guessed);
console.log(JSON.stringify(document.querySelector("script").getAttribute("nonce")));
```

```text
1 undefined undefined
""
```

Браузер ховає число від читання зі сторінки. Воно має бути **новим для кожної відповіді** й непередбачуваним:

```js
import { randomBytes } from "node:crypto";
const page = (body) => {
  const nonce = randomBytes(16).toString("base64");
  const policy = [
    `script-src 'nonce-${nonce}' 'strict-dynamic'`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
  ].join("; ");
  return { headers: { "Content-Security-Policy": policy }, html: `<script nonce="${nonce}" src="/app.js"></script>${body}` };
};
const [a, b] = [page(""), page("")];
console.log(a.headers["Content-Security-Policy"] !== b.headers["Content-Security-Policy"], a.html.length === b.html.length);
```

```text
true true
```

Тому сторінку з числом **не можна кешувати** на CDN. Для статичної беруть геш:

```js
import { createHash } from "node:crypto";
const inline = "window.theme = 'dark';";
console.log(`script-src 'sha256-${createHash("sha256").update(inline).digest("base64")}'`);
```

```text
script-src 'sha256-H5oQ4v8Ug60Gqi3rP6PFIGpsCAz2tWKtuUeDmzjW8G0='
```

Зміните пробіл — геш інший, і скрипт замовкне.

## 4. Увімкнути й не зламати

1. `Content-Security-Policy-Report-Only`: браузер лише **повідомляє**.
2. Збирати звіти (`report-to`), прибрати вбудовані обробники, вписати потрібне.
3. Перейти на справжній заголовок. Нову суворішу політику знову пробувати поруч у режимі звіту.

`headers.json`

```json
{ "index.html": { "Content-Security-Policy-Report-Only": "script-src 'self'" } }
```

```html
<script>window.inline = "ran";</script>
```

```js
console.log(window.inline);
document.addEventListener("securitypolicyviolation", (e) => console.log(e.disposition, e.blockedURI));
const s = document.createElement("script");
s.textContent = "window.second = 1";
document.body.append(s);
await new Promise((r) => setTimeout(r, 50));
console.log(window.second);
```

```text
ran
report inline
1
```

У звітах буде багато шуму від розширень браузера: це не напад.

Без сервера політику можна дати тегом `<meta http-equiv="Content-Security-Policy">`, але `frame-ancestors` і звіти там не діють.

## 5. Trusted Types

CSP зупиняє **виконання**. Trusted Types зупиняє **вставку**: стік приймає не рядок, а особливий об'єкт, який може створити лише ваша політика.

`headers.json`

```json
{ "index.html": { "Content-Security-Policy": "require-trusted-types-for 'script'; trusted-types app" } }
```

```html
<div id="box"></div>
```

```js
try {
  box.innerHTML = "<b>hi</b>";
} catch (e) {
  console.log(e.name);
}
const policy = trustedTypes.createPolicy("app", {
  createHTML: (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"),
});
box.innerHTML = policy.createHTML("<b>hi</b>");
console.log(box.innerHTML);
try {
  trustedTypes.createPolicy("other", {});
} catch (e) {
  console.log(e.name);
}
box.textContent = "<i>";
console.log(box.innerHTML);
```

```text
TypeError
&lt;b&gt;hi&lt;/b&gt;
TypeError
&lt;i&gt;
```

Тепер перевіряти треба не тисячу файлів, а одну політику. У справжньому проєкті в ній стоїть DOMPurify. Забутий `innerHTML` падає ще на машині розробника.

Політика з назвою `default` викликається для всіх рядків сама: спосіб перевести старий код поступово.

## 6. Інші корисні заголовки

| Заголовок | Дія |
|---|---|
| `Strict-Transport-Security: max-age=31536000` | лише HTTPS |
| `X-Content-Type-Options: nosniff` | не вгадувати тип: текст не стане скриптом |
| `Referrer-Policy: strict-origin-when-cross-origin` | не показувати чужим повну адресу |
| `Permissions-Policy: camera=(), geolocation=()` | вимкнути зайві можливості |
| `Cross-Origin-Opener-Policy: same-origin` | [[06 Вікна, рамки і чужі сторінки]] |

`X-XSS-Protection` — застарілий, не ставте. HSTS вмикайте з малого `max-age`: швидко скасувати не вдасться.

## Ключовий приклад: сайт, де є вбудований `onclick` і лічильник відвідувань

**Спосіб 1. `'unsafe-inline'`.** Сайт працює, заголовок є, захисту немає.

**Спосіб 2. Список доменів:** `script-src 'self' https://cdn.example`. Краще, але довіряєте **всьому**, що лежить на тому домені.

**Спосіб 3. Число і `'strict-dynamic'`,** `onclick` замінити на `addEventListener`. Лічильник із числом сам підвантажить свої частини.

```js
const audit = (policy) => {
  const map = new Map(policy.split(";").map((d) => d.trim().split(/\s+/)).filter(([n]) => n).map(([n, ...v]) => [n, v]));
  const script = map.get("script-src") ?? map.get("default-src") ?? ["*"];
  const strict = script.some((s) => /^'(nonce|sha\d+)-/.test(s));
  const problems = [];
  if (script.includes("'unsafe-inline'") && !strict) problems.push("inline scripts allowed");
  if (script.some((s) => ["*", "https:", "data:"].includes(s)) && !script.includes("'strict-dynamic'")) problems.push("any host");
  for (const d of ["base-uri", "frame-ancestors"]) if (!map.has(d)) problems.push(`no ${d}`);
  if (!map.has("object-src") && !map.has("default-src")) problems.push("no object-src");
  return problems;
};
console.log(audit("default-src 'self'; script-src 'self' 'unsafe-inline'"));
console.log(audit("script-src 'nonce-abc' 'strict-dynamic' 'unsafe-inline' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"));
```

```text
[ 'inline scripts allowed', 'no base-uri', 'no frame-ancestors' ]
[]
```

У другій політиці `'unsafe-inline'` і `https:` — для дуже старих браузерів: новий, побачивши число та `'strict-dynamic'`, їх **ігнорує**.

**Урок:** політика має називати ваші скрипти, а не місця, де вони лежать.

## Кілька способів зрозуміти

- **Печатка на перепустці.** Число — сьогоднішня печатка. Учорашня не діє, а підробити її, не бачивши, не можна.
- **Пасок і подушка.** Екранування — пасок, CSP — подушка. Подушка не замінює паска.
- **Розетка особливої форми.** Trusted Types робить так, що звичайний рядок просто не вставляється.

## Передбачте

`headers.json`

```json
{ "index.html": { "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' 'nonce-abc'" } }
```

```html
<script>window.a = 1;</script>
<script nonce="abc">window.b = 1;</script>
```

```js
console.log(window.a, window.b);
```

```text
undefined 1
```

*Міркування:* коли є число або геш, `'unsafe-inline'` перестає діяти. Інакше число не мало б сенсу.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `'unsafe-inline'` без числа | політика марна | число, геш |
| Те саме число завжди | його прочитають | нове для кожної відповіді |
| Сторінка з числом у кеші CDN | число спільне | геш або без кешу |
| Забули `base-uri` | підміна `<base>` | `'none'` |
| Одразу ввімкнули | зламаний сайт | спершу звіт |
| CSP замість екранування | інші шкоди лишаються | обидва |

## Шпаргалка

| Треба | Запис |
|---|---|
| Сувора основа | `script-src 'nonce-X' 'strict-dynamic'; object-src 'none'; base-uri 'none'` |
| Заборонити рамки | `frame-ancestors 'none'` |
| Спробувати | `Content-Security-Policy-Report-Only` |
| Заборонити рядки у стоках | `require-trusted-types-for 'script'` |
| Дозволити WebAssembly | `'wasm-unsafe-eval'` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи виправляє CSP уразливість XSS?

**2.** Навіщо `connect-src`?

**3.** Чи пропустить `default-src 'self'` чужу сторінку, що вбудовує вас у рамку?

**4.** Що дає `nosniff`?

### Рівень 2. Розібратися

**5.** Після ввімкнення `script-src 'self'` перестали працювати кнопки з `onclick="save()"`. Чому?

**6.** Чи виконається стиль?

`headers.json`

```json
{ "index.html": { "Content-Security-Policy": "style-src 'self'" } }
```

```html
<p id="p" style="color: red">x</p>
```

```js
console.log(getComputedStyle(p).color);
p.style.color = "blue";
console.log(getComputedStyle(p).color);
```

**7.** Чому дозволити `https://cdn.example` ризиковано?

**8.** Дві політики в двох заголовках. Яка діє?

### Рівень 3. Написати

**9.** Функція, що складає політику з об'єкта й не дозволяє розірвати її крапкою з комою.

**10.** Знайти в HTML вбудовані обробники, що заважають суворій політиці.

**11.** Приймач звітів, що лишає корисне й не дає себе засипати.

### Відповіді

1. Ні, лише заважає скористатися. HTML усе одно вставлено: можна намалювати фальшиву форму.

2. Щоб скрипт, який усе ж виконався, не міг надіслати дані на чужий сервер через `fetch`. Повної гарантії немає: лишаються переходи й інші канали.

3. Так. `frame-ancestors` не наслідує `default-src`.

4. Браузер не виконає файл як скрипт, якщо тип не скриптовий: завантажений «текст» лишиться текстом.

5. Атрибут обробника — вбудований скрипт. Переписати на `addEventListener`.

6. Вивід:

   ```text
   rgb(0, 0, 0)
   rgb(0, 0, 255)
   ```

   Атрибут `style` у розмітці заборонено, а зміна через `el.style` зі скрипта дозволена.

7. Там лежать тисячі файлів, зокрема бібліотеки, що виконують код з розмітки. Нападник підключить дозволений домен.

8. Обидві: має дозволити кожна. Другим заголовком політику можна лише посилити.

9. Один з розв'язків:

   ```js
   const csp = (directives) =>
     Object.entries(directives).map(([name, values]) => {
       if (!/^[a-z-]+$/.test(name)) throw new TypeError(`bad directive ${name}`);
       for (const v of values) if (/[;,\s]/.test(v)) throw new TypeError(`bad source ${JSON.stringify(v)}`);
       return [name, ...values].join(" ");
     }).join("; ");
   console.log(csp({ "script-src": ["'self'"], "object-src": ["'none'"] }));
   try {
     csp({ "img-src": ["a.example; script-src *"] });
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   script-src 'self'; object-src 'none'
   bad source "a.example; script-src *"
   ```

10. Один з розв'язків:

   ```html
   <button onclick="save()">Save</button><a href="javascript:void 0">x</a><script>1</script><script src="x.js"></script>
   ```
   ```js
   const inline = (root) => {
     const found = [];
     for (const el of root.querySelectorAll("*")) {
       for (const { name, value } of el.attributes) if (/^on/i.test(name) || /^\s*javascript:/i.test(value)) found.push(`${el.localName}[${name}]`);
       if (el.localName === "script" && !el.src && !el.nonce) found.push("script");
     }
     return found;
   };
   console.log(inline(document));
   ```

   ```text
   [ 'button[onclick]', 'a[href]', 'script' ]
   ```

11. Один з розв'язків:

   ```js
   const createCollector = (limit) => {
     const counts = new Map();
     return {
       add: (r) => {
         if (/^(chrome|moz|safari-web)-extension:/.test(r.blockedURL ?? "")) return;
         const key = `${r.effectiveDirective} ${URL.parse(r.blockedURL)?.origin ?? r.blockedURL}`.slice(0, 200);
         if (counts.has(key) || counts.size < limit) counts.set(key, (counts.get(key) ?? 0) + 1);
       },
       top: () => [...counts].sort((a, b) => b[1] - a[1]),
     };
   };
   const c = createCollector(100);
   for (const blockedURL of ["inline", "https://a.example/1.js", "https://a.example/2.js", "chrome-extension://x/y"]) c.add({ effectiveDirective: "script-src-elem", blockedURL });
   console.log(c.top());
   ```

   ```text
   [
     [ 'script-src-elem https://a.example', 2 ],
     [ 'script-src-elem inline', 1 ]
   ]
   ```
   Звіти приходять від будь-кого, тож це теж чужі дані.
