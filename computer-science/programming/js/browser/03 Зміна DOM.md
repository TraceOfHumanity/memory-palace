# Зміна DOM

Будь-який інтерфейс, хай на React, хай на чистому JavaScript, врешті зводиться до трьох дій: створити вузол, вставити, прибрати. Зробити їх просто. Зробити так, щоб чужий текст не став кодом, а поле не втратило набраного, — уже ремесло.

Пов'язані нотатки: [[02 DOM — дерево і пошук]], [[04 Події]], [[03 Функція як об'єкт і теговані шаблони]], [[07.2-dom-layout-thrashing]], [замикання](../common/closures.md).

---

## 1. Створити й вставити

```html
<ul id="list"><li>two</li></ul>
```

```js
const list = document.querySelector("#list");
const li = document.createElement("li");
li.textContent = "three";
li.className = "new";
list.append(li);
list.prepend(Object.assign(document.createElement("li"), { textContent: "one" }));
list.before("before ");
list.lastElementChild.after("text", document.createElement("hr"));
console.log(document.body.innerHTML.split("<script")[0]);
```

```text
before <ul id="list"><li>one</li><li>two</li><li class="new">three</li>text<hr></ul>
```

| Метод | Куди |
|---|---|
| `parent.append(...)` / `prepend(...)` | у кінець / на початок |
| `el.before(...)` / `after(...)` | поруч |
| `el.replaceWith(...)` | замість |
| `el.remove()` | прибрати |
| `parent.replaceChildren(...)` | замінити весь вміст; без аргументів — очистити |

Усі приймають кілька вузлів і рядки; рядок стає **текстом**, а не розміткою. Старі `appendChild`, `insertBefore`, `removeChild` роблять те саме, але беруть по одному вузлу.

**Вузол живе в одному місці.** Вставили вдруге — він переїхав:

```html
<div id="a"><b>x</b></div><div id="b"></div>
```

```js
const [a, b] = [document.querySelector("#a"), document.querySelector("#b")];
b.append(a.firstElementChild);
console.log(a.innerHTML === "", b.innerHTML);
b.append(b.firstElementChild.cloneNode(true));
console.log(b.innerHTML);
```

```text
true <b>x</b>
<b>x</b><b>x</b>
```

`cloneNode(true)` копіює з нащадками, але **без слухачів**, доданих через `addEventListener`. Однаковий `id` теж скопіюється, і його треба змінити.

## 2. `innerHTML`: швидко, але небезпечно

Рядок розбирають як HTML. Якщо в ньому є чужий текст, він стане розміткою і **кодом**. Це XSS.

```js
const name = '<img src=x onerror="window.hacked = true">';
const box = document.createElement("div");
document.body.append(box);
box.innerHTML = `Hello, ${name}`;
await new Promise((r) => setTimeout(r, 100));
console.log(window.hacked, box.children.length);
window.hacked = false;
box.textContent = `Hello, ${name}`;
await new Promise((r) => setTimeout(r, 100));
console.log(window.hacked, box.children.length);
```

```text
true 1
false 0
```

`<script>`, вставлений через `innerHTML`, не виконається, але `onerror` — так. Тож «я ж скриптів не вставляю» не захист.

**Правила:**

1. Текст — через `textContent` або `append(string)`.
2. Розмітка у вашому коді, стала, — `innerHTML` дозволено.
3. Чужа розмітка (наприклад, із редактора) — лише через очищення: бібліотека DOMPurify або вбудований `setHTML()`, де він є.
4. Адреси в `href` перевіряйте: `javascript:alert(1)` — теж код.

Друга вада: `box.innerHTML += "…"` **знищує й створює** всіх дітей. Зникають слухачі, набраний текст, фокус:

```html
<div id="box"><input></div>
```

```js
const box = document.querySelector("#box");
const input = box.firstElementChild;
input.value = "typed";
box.innerHTML += "<p>new</p>";
console.log([box.querySelector("input").value], input.isConnected);
```

```text
[ '' ] false
```

Щоб додати розмітку, не чіпаючи решти: `box.insertAdjacentHTML("beforeend", html)`. Правила безпеки ті самі.

## 3. `<template>` і фрагмент

`template` — розмітка, яку розібрали, але не показали. Картинки в ній не вантажаться, скрипти сплять.

```html
<template id="card"><article><h3></h3><p></p></article></template><main></main>
```

```js
const template = document.querySelector("#card");
const card = ({ title, text }) => {
  const copy = template.content.cloneNode(true);
  copy.querySelector("h3").textContent = title;
  copy.querySelector("p").textContent = text;
  return copy;
};
document.querySelector("main").append(...[{ title: "Tea", text: "<b>hot</b>" }, { title: "Ice", text: "cold" }].map(card));
console.log(document.querySelector("main").innerHTML);
```

```text
<article><h3>Tea</h3><p>&lt;b&gt;hot&lt;/b&gt;</p></article><article><h3>Ice</h3><p>cold</p></article>
```

Розмітка лишається в HTML, дані безпечні. `template.content` — **фрагмент** (`DocumentFragment`): невидима коробка. Вставляють коробку — усередину потрапляють її діти, а сама вона порожніє.

```js
const fragment = document.createDocumentFragment();
for (let i = 0; i < 3; i++) fragment.append(document.createElement("i"));
document.body.append(fragment);
console.log(document.querySelectorAll("i").length, fragment.childNodes.length);
```

```text
3 0
```

Чи швидше це за вставку по одному? Майже ні: браузер і так рахує макет раз, після вашого коду. Гальмує інше: читати розміри **між** змінами.

## 4. Маленька функція замість бібліотеки

```js
const h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
};
const user = { name: "<Ann>", admin: true };
const view = h("div", { className: "user", dataset: { id: 1 } }, h("b", {}, user.name), user.admin && " admin", ["!"], h("button", { onClick: () => console.log("clicked"), "aria-label": "Close" }, "×"));
console.log(view.outerHTML);
view.querySelector("button").click();
```

```text
<div class="user" data-id="1"><b>&lt;Ann&gt;</b> admin!<button aria-label="Close">×</button></div>
clicked
```

Рядки вставляє `append`, тож розмітка з даних не виконається. Саме це робить `createElement` у React, лише замість вузлів будує [описи](../react-js/04-rendering.md).

## 5. Оновити, а не перебудувати

Перемалювати список цілком просто: `list.replaceChildren(...items.map(view))`. Але фокус, прокрутка й набране зникнуть. **Звірка за ключем** використовує вузли повторно:

```html
<ul></ul>
```

```js
const ul = document.querySelector("ul");
const nodes = new Map();
const render = (items) => {
  const keep = new Set(items.map((x) => x.id));
  for (const [id, node] of nodes) if (!keep.has(id)) {
    node.remove();
    nodes.delete(id);
  }
  items.forEach((item, i) => {
    let node = nodes.get(item.id);
    if (!node) nodes.set(item.id, (node = document.createElement("li")));
    if (node.textContent !== item.text) node.textContent = item.text;
    if (ul.children[i] !== node) ul.insertBefore(node, ul.children[i] ?? null);
  });
};
render([{ id: 1, text: "a" }, { id: 2, text: "b" }]);
const first = ul.children[0];
render([{ id: 3, text: "c" }, { id: 1, text: "A" }]);
console.log(ul.textContent, ul.children[1] === first);
```

```text
cA true
```

Вузол `1` змінив місце й текст, але лишився тим самим. Ось навіщо `key` у React і Vue.

Переміщення через `insertBefore` скидає стан: рамка перезавантажиться, анімація почнеться спочатку. Новіший `parent.moveBefore(node, ref)` пересуває без цього.

## 6. Прибирання

Вузол, вийнятий з дерева, зникне з пам'яті, якщо на нього **ніхто не посилається**. Утримують його змінні, `Map`, замикання таймерів і слухачів на `window`.

```js
const cache = new WeakMap();
const el = document.createElement("div");
cache.set(el, { clicks: 0 });
console.log(cache.get(el), el.isConnected);
```

```text
{ clicks: 0 } false
```

Дані про вузли тримайте у `WeakMap`: зникне вузол — зникнуть і вони. Слухачі самого вузла прибирати не треба, а от `window.addEventListener` і `setInterval` — обов'язково.

## Ключовий приклад: список коментарів від користувачів

**Спосіб 1. `innerHTML` із шаблонним рядком.** Коротко, і перший же `<img onerror>` краде сесію.

**Спосіб 2. `createElement` і `textContent`.** Безпечно, але за чотирма рівнями вкладеності не видно структури.

**Спосіб 3. `template` або `h`.** Структуру видно, дані йдуть текстом:

```html
<template><li><b></b>: <span></span></li></template><ol></ol>
```

```js
const { content } = document.querySelector("template");
const comment = ({ author, text }) => {
  const li = content.cloneNode(true);
  li.querySelector("b").textContent = author;
  li.querySelector("span").textContent = text;
  return li;
};
document.querySelector("ol").append(comment({ author: "Bo", text: "<script>steal()<\/script>" }));
console.log(document.querySelector("span").textContent, document.querySelectorAll("ol script").length);
```

```text
<script>steal()</script> 0
```

**Урок:** безпеку дає не пильність, а спосіб: дані не проходять через розбирач HTML.

## Кілька способів зрозуміти

- **Меблі.** `append` тієї самої шафи в іншу кімнату — переїзд, а не друга шафа. `cloneNode` — купити таку ж.
- **Диктант і креслення.** `textContent` записує почуте літерами. `innerHTML` виконує як інструкцію.
- **Ремонт.** `replaceChildren` — знести й збудувати. Звірка — переставити стіл.

## Передбачте

```js
const p = document.createElement("p");
p.append("a", null, "b", undefined, 1);
console.log(p.textContent, p.childNodes.length);
```

```text
anullbundefined1 5
```

*Міркування:* усе, що не вузол, перетворюється на рядок. `null` не зникає, тож умовні шматки треба відфільтрувати.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Дані в `innerHTML` | XSS | `textContent` |
| `innerHTML +=` | втрачено слухачі й поля | `append`, `insertAdjacentHTML` |
| Чекати слухачів у клона | кнопка мертва | делегування |
| Клон з `id` | два однакові | прибрати або змінити |
| Фрагмент вставити двічі | вдруге порожній | клонувати |
| `append(cond && el)` | текст `false` | відфільтрувати |
| Дані вузлів у `Map` | витік | `WeakMap` |

## Шпаргалка

| Треба | Запис |
|---|---|
| Створити | `document.createElement("li")` |
| Вставити | `append`, `prepend`, `before`, `after` |
| Очистити | `el.replaceChildren()` |
| Розмітка в кінець | `insertAdjacentHTML("beforeend", html)` |
| Копія шаблону | `template.content.cloneNode(true)` |
| Чи на сторінці | `el.isConnected` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```html
<p id="p">a</p>
```

```js
const p = document.querySelector("#p");
p.append("<b>x</b>");
console.log(p.innerHTML);
```

**2.** Скільки `li` буде?

```html
<ul></ul>
```

```js
const li = document.createElement("li");
const ul = document.querySelector("ul");
ul.append(li);
ul.append(li);
ul.append(li);
console.log(ul.children.length);
```

**3.** Чому слухач не спрацює?

```js
const b = document.createElement("button");
b.addEventListener("click", () => console.log("original"));
const copy = b.cloneNode(true);
copy.click();
b.click();
```

**4.** Як очистити елемент?

**5.** Чим `remove()` відрізняється від `hidden = true`?

### Рівень 2. Безпека і втрати

**6.** Чи небезпечно: `el.innerHTML = "<p>" + Number(input) + "</p>"`?

**7.** Чому `a.href = userUrl` — теж ризик?

**8.** Напишіть безпечне посилання.

**9.** Що сталося з першим полем?

```html
<form><input id="x"></form>
```

```js
const form = document.querySelector("form");
document.querySelector("#x").value = "hi";
form.insertAdjacentHTML("beforeend", "<input id='y'>");
console.log(document.querySelector("#x").value);
```

**10.** Чому `<script>` через `innerHTML` не виконався, а через `createElement` — так?

```js
const box = document.createElement("div");
document.body.append(box);
box.innerHTML = "<script>console.log('inner')<\/script>";
const s = document.createElement("script");
s.textContent = "console.log('created')";
box.append(s);
```

### Рівень 3. Написати

**11.** `toggleItem(list, text)`: додати рядок, а якщо є — прибрати.

**12.** Відсортувати рядки таблиці за числом у другій клітинці.

**13.** Підсвітити знайдене слово, не використовуючи `innerHTML`.

**14.** Чому таблиця на 50 000 рядків гальмує навіть з ідеальним кодом і що робити?

**15.** Коли звірка за **індексом** замість ключа ламає інтерфейс?

### Відповіді

1. `a&lt;b&gt;x&lt;/b&gt;` — рядок вставлено текстом, а дужки екрановано.

2. `1` — це один і той самий вузол.

3. `original` — `cloneNode` копіює розмітку, а слухачі — ні.

4. `el.replaceChildren()`. `el.innerHTML = ""` теж працює, але перше каже намір прямо.

5. Перше виймає з дерева, друге лише ховає: пошук знаходить, форма надсилає, стан цілий.

6. Ні: `Number` дає число або `NaN`, розмітка звідти не вийде. Небезпечні рядки.

7. Адреса може бути `javascript:…`. Дозвольте лише `http:` і `https:` після `new URL(userUrl)`.

8. Один з розв'язків:

   ```js
   const link = (text, url) => {
     const a = document.createElement("a");
     a.textContent = text;
     const parsed = URL.canParse(url, location.href) ? new URL(url, location.href) : null;
     if (parsed && ["http:", "https:"].includes(parsed.protocol)) a.href = parsed.href;
     return a.outerHTML;
   };
   console.log(link("ok", "https://example.com/a"));
   console.log(link("bad", "javascript:alert(1)"));
   ```

   ```text
   <a href="https://example.com/a">ok</a>
   <a>bad</a>
   ```

9. `hi` — нічого: `insertAdjacentHTML` не чіпає наявних вузлів.

10. `created` — розбирач позначає скрипти з `innerHTML` як уже виконані.

11. Один з розв'язків:

   ```html
   <ul></ul>
   ```
   ```js
   const toggleItem = (list, text) => {
     const found = [...list.children].find((li) => li.textContent === text);
     if (found) return found.remove();
     list.append(Object.assign(document.createElement("li"), { textContent: text }));
   };
   const ul = document.querySelector("ul");
   ["a", "b", "a"].forEach((t) => toggleItem(ul, t));
   console.log(ul.innerHTML);
   ```

   ```text
   <li>b</li>
   ```

12. Один з розв'язків:

   ```html
   <table><tbody><tr><td>a</td><td>10</td></tr><tr><td>b</td><td>9</td></tr></tbody></table>
   ```
   ```js
   const body = document.querySelector("tbody");
   const value = (row) => Number(row.cells[1].textContent);
   body.append(...[...body.rows].sort((x, y) => value(x) - value(y)));
   console.log([...body.rows].map((r) => r.cells[0].textContent));
   ```

   ```text
   [ 'b', 'a' ]
   ```
   `append` наявних рядків їх переставляє.

13. Один з розв'язків:

   ```html
   <p>tea and more tea</p>
   ```
   ```js
   const highlight = (el, word) => {
     const parts = el.textContent.split(word);
     el.replaceChildren(...parts.flatMap((part, i) => (i ? [Object.assign(document.createElement("mark"), { textContent: word }), part] : [part])));
   };
   const p = document.querySelector("p");
   highlight(p, "tea");
   console.log(p.innerHTML);
   ```

   ```text
   <mark>tea</mark> and more <mark>tea</mark>
   ```
   Працює для елемента, де лише текст. Для вкладеного обходять текстові вузли `TreeWalker`.

14. Дорогі самі вузли: стиль, макет, пам'ять. Малюйте лише видимі рядки (віртуалізація), діліть на сторінки або дайте браузеру пропустити невидиме: `content-visibility: auto`.

15. Коли порядок змінюється. Видалили перший рядок — його вузол отримав дані другого, але фокус і набраний текст лишилися старі.
