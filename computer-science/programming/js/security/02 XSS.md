# XSS

Коментар на вашому сайті виконався як програма. Відтепер він — це **ви**: читає сторінку, натискає кнопки, шле запити від імені кожного, хто відкрив. Міжсайтовий скриптинг не зникає тридцять років, бо HTML не розрізняє «текст» і «розмітку»: це мусите робити ви.

Пов'язані нотатки: [[01 Межа довіри і перевірка даних]], [[03 CSP і Trusted Types]], [[03 Зміна DOM]], [JSON](../common/json.md), [безпека в React](../react-js/13-security-and-accessibility.md).

---

## 1. Як текст стає кодом

```html
<div id="bad"></div><div id="good"></div>
```

```js
const comment = '<img src="x" onerror="window.hacked = true">Nice!';
good.textContent = comment;
bad.innerHTML = comment;
await new Promise((r) => setTimeout(r, 100));
console.log(window.hacked, bad.children.length, good.children.length);
```

```text
true 1 0
```

`innerHTML` запустив парсер, і той побачив тег. `textContent` парсера не кличе: будь-які символи лишаються символами.

`<script>`, вставлений через `innerHTML`, справді не виконується. На цьому хибно заспокоюються: обробників подій, `javascript:`-адрес і `srcdoc` вистачає.

| Вид | Шлях |
|---|---|
| Збережений | база → сторінка кожного відвідувача |
| Відбитий | адреса → відповідь сервера |
| DOM | `location.hash`, `postMessage` → `innerHTML`; сервер нічого не бачить |

**Що може скрипт:** усе, що може людина в цій вкладці. `HttpOnly` не дасть **винести** cookie, але запит звідси піде з нею.

## 2. Небезпечні входи

Назвемо їх **стоками**: сюди текст потрапляє як код.

| Стік | Замість нього |
|---|---|
| `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` | `textContent`, `append`, шаблон |
| `eval`, `new Function`, `setTimeout("рядок")` | функція, `JSON.parse` |
| `el.setAttribute("onclick", …)` | `addEventListener` |
| `a.href`, `location`, `iframe.src`, `form.action` | перевірити протокол |
| `iframe.srcdoc`, `script.src` | не давати чужого |
| `dangerouslySetInnerHTML`, `v-html`, `$.html()` | звичайне зв'язування |

Шукати XSS — це йти від **джерела** (що чуже) до стоку й питати, чи є дорогою захист.

## 3. Екранування залежить від місця

Один і той самий рядок безпечний у тексті й небезпечний в атрибуті без лапок:

```html
<div id="box"></div>
```

```js
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const name = "x onmouseover=run()";
box.innerHTML = `<p title=${escape(name)}>a</p><p title="${escape(name)}">b</p>`;
console.log([...box.children].map((p) => p.getAttributeNames()));
```

```text
[ [ 'title', 'onmouseover' ], [ 'title' ] ]
```

Без лапок пробіл закінчив значення, і з'явився **новий атрибут**, хоч усі п'ять символів екрановано.

| Місце | Правило |
|---|---|
| `<p>…</p>` | `& <` → коди |
| `title="…"` | завжди в лапках, плюс `"` |
| `href="…"` | спершу перевірити протокол, потім екранувати |
| `?q=…` | `encodeURIComponent` або `URLSearchParams` |
| `<script>` | не вставляти; дані — через JSON, де `<` стало `\u003c` |
| `onclick="…"`, `<style>` | не вставляти чужого зовсім |

Тому не екранують руками, а беруть шаблонізатор, що знає місце: React, Vue, Svelte, Lit роблять це самі.

## 4. Адреси

```js
const bad = (s) => !s.startsWith("javascript:");
const safeUrl = (s) => {
  const url = URL.parse(s, "https://shop.example/");
  return url && ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : "about:blank";
};
for (const s of ["https://a.example/", "/cart", " JavaScript:run()", "java\nscript:run()", "data:text/html,x"]) console.log(JSON.stringify(s), bad(s), safeUrl(s));
```

```text
"https://a.example/" true https://a.example/
"/cart" true https://shop.example/cart
" JavaScript:run()" true about:blank
"java\nscript:run()" true about:blank
"data:text/html,x" true about:blank
```

Браузер пропускає пробіли спереду, переноси рядків і зважає не на регістр. Наївна перевірка пропустила обидва варіанти, а `URL` розбирає так само, як браузер.

React блокує `javascript:` у `href` лише від версії 19; Vue — ні.

## 5. Коли чужий HTML справді потрібен

Редактор, пошта, Markdown. Тоді — **очищення**: розібрати справжнім парсером і лишити дозволене. Регулярним виразом цього не зробити:

```js
const strip = (html) => html.replace(/<script.*?>.*?<\/script>/gi, "");
console.log(strip("<scr<script></script>ipt>run()</scr<script></script>ipt>"));
console.log(strip("<img src=x onerror=run()>"));
```

```text
<script>run()</script>
<img src=x onerror=run()>
```

Вирізане **склалося** в новий тег.

- **DOMPurify** — перевірений роками, працює всюди (на сервері — з `jsdom`).
- **`element.setHTML(html)`** — вбудований у нові браузери: завжди прибирає скрипти й обробники.

```html
<div id="box"></div>
```

```js
const html = '<p onclick="run()">Hi <b>there</b></p><script>run()<\/script><a href="javascript:run()">x</a>';
if ("setHTML" in box) {
  box.setHTML(html);
  console.log(box.innerHTML);
} else {
  console.log("use DOMPurify");
}
```

```text
<p>Hi <b>there</b></p><a>x</a>
```

Очищайте **під час виводу** або зберігайте й оригінал: правила оновлюються, а базу старими правилами вже зіпсовано. І **не змінюйте рядок після очищення**: склеювання може повернути небезпеку.

Markdown теж дозволяє сирий HTML і `[x](javascript:…)`: очищайте результат.

## 6. Дані для скрипта на сторінці

```js
const data = { note: "</script><script>run()</script>" };
console.log(`<script>const d = ${JSON.stringify(data)}</script>`);
const embed = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
console.log(`<script type="application/json" id="data">${embed(data)}</script>`);
```

```text
<script>const d = {"note":"</script><script>run()</script>"}</script>
<script type="application/json" id="data">{"note":"\u003c/script>\u003cscript>run()\u003c/script>"}</script>
```

Парсер HTML шукає `</script` ще до того, як JavaScript прочитає лапки. Серверний рендеринг ламається тут найчастіше.

## 7. Затирання DOM

Елемент із `id` стає глобальною змінною. Навіть **очищений** HTML без жодного скрипта може підмінити налаштування:

```html
<a id="appConfig" href="https://other.example/x.js"></a>
```

```js
const config = window.appConfig || { script: "/safe.js" };
console.log(String(config));
const safe = window.appConfig instanceof Element ? { script: "/safe.js" } : window.appConfig;
console.log(safe);
```

```text
https://other.example/x.js
{ script: '/safe.js' }
```

Не читайте налаштувань із `window`: модулі й `const` такого не допускають.

## Ключовий приклад: «Привіт, {ім'я}» з адреси

**Спосіб 1.** `` el.innerHTML = `Привіт, ${name}` `` — DOM XSS через посилання.

**Спосіб 2.** Екранувати самому. Працює в цьому місці; хтось скопіює в атрибут.

**Спосіб 3.** Не викликати парсер:

```html
<h1>Привіт, <b id="name"></b></h1>
```

```js
const params = new URLSearchParams("?name=<img src=x onerror=run()>");
document.querySelector("#name").textContent = params.get("name");
console.log(document.querySelector("h1").textContent);
console.log(document.querySelector("h1").innerHTML);
```

```text
Привіт, <img src=x onerror=run()>
Привіт, <b id="name">&lt;img src=x onerror=run()&gt;</b>
```

Розмітка — ваша, дані — текст.

**Урок:** не «очистіть дані», а «не давайте даним стати кодом».

## Кілька способів зрозуміти

- **Диктування.** Ви диктуєте секретарю: «напиши: крапка». Він ставить `.` чи слово? Екранування каже: пиши буквально.
- **Труба.** Джерело, труба, стік. Перекрити можна будь-де, але надійніше — біля стоку, бо джерел багато.
- **Самозванець у вашому халаті.** Скрипт не ламає сервера, він приходить із вашою перепусткою.

## Передбачте

```html
<div id="a"></div>
```

```js
a.innerHTML = "<script>window.one = 1<\/script>";
const s = document.createElement("script");
s.textContent = "window.two = 2";
a.append(s);
console.log(window.one, window.two);
```

```text
undefined 2
```

*Міркування:* скрипт від парсера `innerHTML` позначено як «не виконувати». Створений руками — звичайний скрипт.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| «`<script>` не виконається» | `onerror` виконається | `textContent` |
| Регулярка для очищення | оминають | DOMPurify, `setHTML` |
| Екранувати під час запису | `&amp;amp;`, не те місце | під час виводу |
| `href={user.site}` | `javascript:` | перевірити протокол |
| SVG від користувача зі свого домену | скрипт усередині | інший домен, `attachment` |
| Токен у `localStorage` | винесуть | `HttpOnly` cookie |

## Шпаргалка

| Треба | Засіб |
|---|---|
| Текст | `textContent`, `append(text)` |
| Чужа розмітка | `DOMPurify.sanitize(html)`, `el.setHTML(html)` |
| Адреса | `URL.parse(s)` і список протоколів |
| Дані в сторінку | `JSON.stringify(x).replace(/</g, "\\u003c")` |
| Другий рубіж | [[03 CSP і Trusted Types]] |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `textContent` безпечний для будь-якого рядка?

**2.** Чим DOM XSS відрізняється від відбитого?

**3.** Чи рятує `HttpOnly` від XSS?

**4.** Чи безпечно в React `<p>{comment}</p>`? А `<a href={site}>`?

### Рівень 2. Знайдіть діру

**5.** `` list.innerHTML += `<li>${item.name}</li>` ``

**6.** `setTimeout("show('" + name + "')", 100)`

**7.** Що виведе код?

```html
<p id="p"></p>
```

```js
p.innerHTML = "&lt;b&gt;x&lt;/b&gt;";
console.log(p.children.length);
p.innerHTML = p.textContent;
console.log(p.children.length);
```

**8.** Підсвічування пошуку: `text.replace(query, "<mark>$&</mark>")` через `innerHTML`. Що не так?

### Рівень 3. Написати

**9.** Тегований шаблон `html`, що екранує всі підстановки, окрім уже готових фрагментів.

**10.** Підсвітити збіги без `innerHTML`.

**11.** Зробити посилання з адрес у тексті, лишивши решту текстом.

### Відповіді

1. Він створює текстовий вузол і не запускає парсер HTML.

2. Небезпечна вставка відбувається в скрипті сторінки. Частину після `#` сервер навіть не отримує, тож у журналі порожньо.

3. Лише від викрадення cookie. Діяти від імені людини скрипт може прямо зі сторінки.

4. Перше — так. Друге потребує перевірки протоколу: React 19 блокує лише `javascript:`.

5. Збережений XSS. До того ж увесь список розбирається заново. `const li = document.createElement("li"); li.textContent = item.name; list.append(li)`.

6. Рядок виконується як код. Передайте функцію: `setTimeout(() => show(name), 100)`.

7. Вивід:

   ```text
   0
   1
   ```

   `textContent` **розекранував** рядок, а повторне розбирання зробило з нього тег.

8. І `text`, і `query` чужі й потрапляють у розмітку. Поділіть текст і вставте вузли `<mark>` окремо.

9. Один з розв'язків:

   ```js
   class Html {
     constructor(text) { this.text = text; }
     toString() { return this.text; }
   }
   const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
   const part = (v) => (Array.isArray(v) ? v.map(part).join("") : v instanceof Html ? v.text : escape(v ?? ""));
   const html = (strings, ...values) => new Html(strings.reduce((out, s, i) => out + part(values[i - 1]) + s));
   const items = ["tea", "<b>ice</b>"];
   console.log(String(html`<ul>${items.map((i) => html`<li>${i}</li>`)}</ul>`));
   ```

   ```text
   <ul><li>tea</li><li>&#60;b&#62;ice&#60;/b&#62;</li></ul>
   ```
   Безпечне за замовчуванням, небезпечне — лише явно через клас, який не прийде з JSON.

10. Один з розв'язків:

   ```html
   <p id="p"></p>
   ```
   ```js
   const highlight = (el, text, query) => {
     const nodes = [];
     let from = 0;
     const lower = text.toLowerCase();
     for (let i; query && (i = lower.indexOf(query.toLowerCase(), from)) !== -1; from = i + query.length) {
       const mark = document.createElement("mark");
       mark.textContent = text.slice(i, i + query.length);
       nodes.push(text.slice(from, i), mark);
     }
     el.replaceChildren(...nodes, text.slice(from));
   };
   highlight(p, "Tea <b> and iced tea", "tea");
   console.log(p.innerHTML);
   ```

   ```text
   <mark>Tea</mark> &lt;b&gt; and iced <mark>tea</mark>
   ```

11. Один з розв'язків:

   ```html
   <p id="p"></p>
   ```
   ```js
   const linkify = (el, text) => {
     const parts = text.split(/(https?:\/\/[^\s<>"']+)/);
     el.replaceChildren(...parts.map((part, i) => {
       const url = i % 2 ? URL.parse(part) : null;
       if (!url) return part;
       const a = document.createElement("a");
       a.href = url.href;
       a.rel = "noopener nofollow ugc";
       a.textContent = part;
       return a;
     }));
   };
   linkify(p, "See https://a.example/x?a=1&b=2 <i>");
   console.log(p.innerHTML);
   ```

   ```text
   See <a href="https://a.example/x?a=1&amp;b=2" rel="noopener nofollow ugc">https://a.example/x?a=1&amp;b=2</a> &lt;i&gt;
   ```
