# DOM: дерево і пошук

Сторінка для JavaScript — дерево об'єктів. Кожен тег, кожен шматок тексту, навіть пробіл між тегами — вузол. Половина помилок початківця звідси: `firstChild` виявився переносом рядка, список сам змінився посеред циклу, `getAttribute("value")` показав не те, що набрала людина.

Пов'язані нотатки: [[01 Як браузер показує сторінку]], [[03 Зміна DOM]], [[04 Події]], [прототипи](../common/prototypal-inheritance.md), [[Цикли у JavaScript — зміст]].

---

## 1. Вузли й елементи

**Вузол** (`Node`) — будь-що в дереві. **Елемент** (`Element`) — лише теги.

| `nodeType` | Що |
|---|---|
| 1 | елемент |
| 3 | текст |
| 8 | HTML-пояснення `<!-- -->` |
| 9 | `document` |
| 11 | фрагмент |

```html
<ul id="list">
  <li>one</li>
  <li>two</li>
</ul>
```

```js
const list = document.querySelector("#list");
console.log(list.childNodes.length, list.children.length);
console.log(list.firstChild, list.firstElementChild);
let proto = Object.getPrototypeOf(list);
const chain = [];
while (proto) {
  chain.push(proto.constructor.name);
  proto = Object.getPrototypeOf(proto);
}
console.log(chain.join(" → "));
```

```text
5 2
#text "\n  " <li>
HTMLUListElement → HTMLElement → Element → Node → EventTarget → Object
```

П'ять дітей проти двох: переноси рядків — теж вузли. Ланцюжок прототипів пояснює, звідки в елемента методи: `addEventListener` від `EventTarget`, `appendChild` від `Node`, `querySelector` від `Element`, `click()` від `HTMLElement`.

## 2. Рух деревом

| Лише елементи | Усі вузли |
|---|---|
| `parentElement` | `parentNode` |
| `children` | `childNodes` |
| `firstElementChild`, `lastElementChild` | `firstChild`, `lastChild` |
| `nextElementSibling`, `previousElementSibling` | `nextSibling`, `previousSibling` |

Майже завжди потрібна ліва колонка.

`closest(selector)` іде **вгору** від самого елемента, `matches(selector)` перевіряє його, `contains(node)` питає, чи він усередині (і чи це він сам).

```html
<article class="card" data-id="7"><header><button><b>Delete</b></button></header></article>
```

```js
const b = document.querySelector("b");
console.log(b.closest("button"), b.closest(".card").dataset.id, b.closest(".none"));
console.log(b.matches("button > b"), document.querySelector(".card").contains(b), b.contains(b));
```

```text
<button> 7 null
true true true
```

## 3. Пошук

```html
<form><input name="a"><input name="b" disabled></form>
<ul><li class="x">1</li><li>2</li><li class="x">3</li></ul>
```

```js
console.log(document.querySelector("li.x"), document.querySelector(".none"));
console.log([...document.querySelectorAll("li.x")].map((li) => li.textContent));
console.log(document.querySelectorAll("input:not(:disabled)").length, document.querySelectorAll("li:nth-child(2)")[0].textContent);
console.log(document.querySelectorAll("ul:has(.x)").length);
try {
  document.querySelector("#1a");
} catch (e) {
  console.log(e.name);
}
console.log(CSS.escape("1a"));
```

```text
<li.x> null
[ '1', '3' ]
1 2
1
SyntaxError
\31 a
```

- `querySelector` — перший або `null`. `querySelectorAll` — усі, можливо жодного, але ніколи не `null`.
- Селектор будь-який, що є в CSS, разом із `:has()`.
- Чужий `id` у селекторі пропускайте через `CSS.escape`, або беріть `getElementById`: він приймає рядок, а не селектор.
- Селектор від елемента все одно рахується від кореня документа. Щоб прив'язати до себе, пишуть `:scope`:

```html
<div id="outer"><div id="inner"><p>text</p></div></div>
```

```js
const inner = document.querySelector("#inner");
console.log(inner.querySelectorAll("#outer p").length, inner.querySelectorAll(":scope > p").length);
```

```text
1 1
```

Перше число дивує: `#outer` лежить **поза** `inner`, а селектор його врахував.

## 4. Живі й застиглі списки

```html
<div><i class="a"></i><i class="a"></i><i class="a"></i></div>
```

```js
const live = document.getElementsByClassName("a");
const frozen = document.querySelectorAll(".a");
for (let i = 0; i < live.length; i++) live[i].className = "";
console.log(live.length, frozen.length);
console.log(document.querySelectorAll(".a").length);
```

```text
1 3
1
```

`live` сам скоротився, щойно клас зняли, і цикл перескочив через один. **Живі:** `getElementsBy…`, `children`, `childNodes`. **Застиглий:** результат `querySelectorAll`.

Обидва — не масиви. `forEach` є в `NodeList`, у `HTMLCollection` немає. Для `map` і `filter` розкладіть: `[...list]`. Копія ж убезпечить від змін.

## 5. Атрибут і властивість

**Атрибут** написано в HTML, це завжди рядок. **Властивість** — поле об'єкта. Вони пов'язані по-різному.

```html
<input id="i" value="start" checked type="checkbox"><input id="t" value="start"><a href="/about">x</a>
```

```js
const t = document.querySelector("#t");
t.value = "typed";
console.log(t.getAttribute("value"), t.value, t.defaultValue);
const i = document.querySelector("#i");
i.checked = false;
console.log(i.hasAttribute("checked"), i.checked);
const a = document.querySelector("a");
console.log(a.getAttribute("href"), a.href);
```

```text
start typed start
true false
/about http://localhost/about
```

- `value` і `checked`: атрибут — **початкове** значення, властивість — **поточне**. Кнопка `reset` повертає до атрибута.
- `href`, `src`: властивість дає повну адресу.
- `id`, `title`, `className` ↔ `class`: ідуть разом в обидва боки.
- Логічний атрибут діє **самою присутністю**: `disabled="false"` вимикає. Пишіть `el.disabled = false` або `toggleAttribute("disabled", on)`.

## 6. `class`, `data-*`, стиль

```html
<div id="d" class="card" data-user-id="5" data-open style="color: red"></div>
```

```js
const d = document.querySelector("#d");
d.classList.add("big", "new");
d.classList.remove("card");
console.log(d.classList.toggle("open"), d.classList.toggle("open", true), d.classList.contains("new"), d.className);
console.log(d.dataset.userId, typeof d.dataset.userId, d.dataset.open === "", { ...d.dataset });
d.dataset.lastSeen = 1;
console.log(d.getAttribute("data-last-seen"));
d.style.marginTop = "5px";
d.style.setProperty("--gap", "8px");
console.log(d.style.cssText);
console.log(getComputedStyle(d).color, d.style.display === "", getComputedStyle(d).display);
```

```text
true true true big new open
5 string true { userId: '5', open: '' }
1
color: red; margin-top: 5px; --gap: 8px;
rgb(255, 0, 0) true block
```

- `dataset` перетворює `data-user-id` на `userId`; значення — рядок.
- `el.style` бачить **лише** атрибут `style`. Що діє насправді, каже `getComputedStyle`, але він може змусити браузер порахувати макет: [[07.2-dom-layout-thrashing]].
- Вигляд міняйте класом, а не десятком `style`: правила лишаються в CSS.
- Число без одиниць, `style.width = 5`, мовчки не спрацює.

## 7. Текст

| | Що дає |
|---|---|
| `textContent` | увесь текст, разом зі схованим і `<script>`; швидко |
| `innerText` | як бачить людина; рахує макет |
| `innerHTML` | розмітка рядком |

```html
<p id="p">Hello <span hidden>secret</span> <b>world</b></p>
```

```js
const p = document.querySelector("#p");
console.log([p.textContent, p.innerText, p.innerHTML]);
```

```text
[ 'Hello secret world', 'Hello world', 'Hello <span hidden="">secret</span> <b>world</b>' ]
```

## 8. Обхід дерева

`TreeWalker` проходить вузли потрібного виду без рекурсії:

```html
<article>One <b>two</b> <i>three <u>four</u></i></article>
```

```js
const walker = document.createTreeWalker(document.querySelector("article"), NodeFilter.SHOW_TEXT);
const words = [];
while (walker.nextNode()) {
  const text = walker.currentNode.data.trim();
  if (text) words.push(text);
}
console.log(words);
const depth = (el) => 1 + Math.max(0, ...[...el.children].map(depth));
console.log(depth(document.querySelector("article")));
```

```text
[ 'One', 'two', 'three', 'four' ]
3
```

## Ключовий приклад: знайти рядок таблиці за кнопкою в ньому

У кожному рядку є кнопка «видалити», потрібен `id` рядка.

**Спосіб 1. Рахувати батьків.** `button.parentElement.parentElement`. Зламається, щойно кнопку обгорнуть.

**Спосіб 2. Записати `id` на кожну кнопку.** Надійно, але той самий номер повторено всюди.

**Спосіб 3. `closest`.** Описує **що** шукаємо, а не скільки кроків:

```html
<table><tbody><tr data-id="42"><td>Tea</td><td><span><button>×</button></span></td></tr></tbody></table>
```

```js
const button = document.querySelector("button");
console.log(button.closest("tr").dataset.id);
```

```text
42
```

**Урок:** шукайте за змістом (`tr`, `data-id`), а не за формою дерева. Розмітка змінюється частіше за зміст.

## Кілька способів зрозуміти

- **Родинне дерево.** Батьки, діти, сусіди. `closest` питає предків, `querySelector` — нащадків.
- **Бланк.** Атрибут — надруковане на бланку, властивість — те, що дописали ручкою.
- **Вікно й фото.** `children` — вікно на подвір'я, `querySelectorAll` — знімок.

## Передбачте

```html
<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>
```

```js
const ul = document.querySelector("ul");
for (const li of ul.children) li.remove();
console.log(ul.textContent);
```

```text
bd
```

*Міркування:* `children` живий. Видалили перший — другий став першим, а цикл пішов далі. Лишилася половина. Порятунок: `[...ul.children]` або `ul.replaceChildren()`.

## Типові помилки

| Помилка | Чому | Як правильно |
|---|---|---|
| `firstChild` дає текст | перенос рядка — вузол | `firstElementChild` |
| `list.map is not a function` | не масив | `[...list].map` |
| Властивість `null` | нічого не знайдено | перевірити або `?.` |
| `disabled="false"` | важить присутність | `el.disabled = false` |
| `getAttribute("value")` | початкове | `el.value` |
| `el.style.color` порожній | колір з CSS | `getComputedStyle` |
| `data-id` порівняли з числом | це рядок | `Number(...)` |

## Шпаргалка

| Треба | Запис |
|---|---|
| Перший / усі | `querySelector` / `querySelectorAll` |
| Найближчий предок | `closest` |
| Чи підходить | `matches` |
| Лише прямі діти | `:scope > li` |
| Свої дані | `dataset` |
| Справжній стиль | `getComputedStyle(el)` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки вузлів і скільки елементів?

```html
<div id="d">a<b>b</b>c</div>
```

```js
const d = document.querySelector("#d");
console.log(d.childNodes.length, d.children.length);
```

**2.** Що повернуть обидва пошуки, якщо нічого не знайдено?

```js
console.log(document.querySelector(".no"), document.querySelectorAll(".no").length);
```

**3.** Що виведе код?

```html
<button disabled="false">x</button>
```

```js
const b = document.querySelector("button");
console.log(b.disabled);
b.disabled = false;
console.log(b.outerHTML);
```

**4.** Що виведе код?

```html
<p data-max-count="10"></p>
```

```js
const { maxCount } = document.querySelector("p").dataset;
console.log(maxCount + 1, Number(maxCount) + 1);
```

**5.** Чим `closest` відрізняється від `querySelector`?

### Рівень 2. Пастки

**6.** Що виведе код?

```html
<input value="a">
```

```js
const i = document.querySelector("input");
i.setAttribute("value", "b");
console.log(i.value);
i.value = "c";
i.setAttribute("value", "d");
console.log(i.value, i.getAttribute("value"));
```

**7.** Що виведе код?

```html
<div></div>
```

```js
const all = document.getElementsByTagName("div");
const before = all.length;
document.body.append(document.createElement("div"));
console.log(before, all.length);
```

**8.** Чому цей цикл ніколи не скінчиться: `for (const d of document.getElementsByTagName("div")) document.body.append(document.createElement("div"))`?

**9.** Що виведе код?

```js
const d = document.createElement("div");
d.style.width = 100;
console.log([d.style.width]);
d.style.width = "100px";
d.style.color = "nonsense";
console.log([d.style.width, d.style.color]);
```

**10.** Чому `el.className += "active"` — поганий спосіб?

### Рівень 3. Написати

**11.** Функція `siblings(el)`: усі сусіди без самого елемента.

**12.** Прочитати таблицю в масив об'єктів за заголовками.

**13.** Шлях до елемента, як-от `html > body > div`.

**14.** Порахувати, скільки разів кожен тег є на сторінці.

**15.** Знайти найглибшого спільного предка двох елементів.

### Відповіді

1. `3 1`

2. `null 0`

3. Вивід:

   ```text
   true
   <button>x</button>
   ```

   Логічний атрибут або є, або його немає.

4. `101 11`

5. Перший іде вгору і починає з себе, другий — вниз, без себе.

6. Вивід:

   ```text
   b
   c d
   ```

   Поки поле не чіпали, атрибут на нього діє. Після запису у `value` вони живуть окремо.

7. `1 2` — колекція жива.

8. Кожен крок додає елемент у ту саму живу колекцію, і кінець відсувається. Обходьте копію `[...collection]`.

9. Вивід:

   ```text
   [ '' ]
   [ '100px', '' ]
   ```

   Неправильні значення CSS мовчки відкидає.

10. Без пробілу злипнеться з останнім класом, а з пробілом накопичить повтори. `classList.add` робить правильно.

11. Один з розв'язків:

   ```html
   <ul><li>a</li><li id="x">b</li><li>c</li></ul>
   ```
   ```js
   const siblings = (el) => [...el.parentElement.children].filter((x) => x !== el);
   console.log(siblings(document.querySelector("#x")).map((x) => x.textContent));
   ```

   ```text
   [ 'a', 'c' ]
   ```

12. Один з розв'язків:

   ```html
   <table><thead><tr><th>name</th><th>age</th></tr></thead><tbody><tr><td>Ann</td><td>30</td></tr><tr><td>Bo</td><td>25</td></tr></tbody></table>
   ```
   ```js
   const read = (table) => {
     const text = (cells) => [...cells].map((c) => c.textContent.trim());
     const head = text(table.tHead.rows[0].cells);
     return [...table.tBodies[0].rows].map((r) => Object.fromEntries(text(r.cells).map((v, i) => [head[i], v])));
   };
   console.log(read(document.querySelector("table")));
   ```

   ```text
   [ { name: 'Ann', age: '30' }, { name: 'Bo', age: '25' } ]
   ```
   У таблиць є готові `rows`, `cells`, `tHead`, `tBodies`.

13. Один з розв'язків:

   ```html
   <div><p><b></b></p></div>
   ```
   ```js
   const pathOf = (el) => {
     const parts = [];
     for (let x = el; x; x = x.parentElement) parts.unshift(x.localName);
     return parts.join(" > ");
   };
   console.log(pathOf(document.querySelector("b")));
   ```

   ```text
   html > body > div > p > b
   ```

14. Один з розв'язків:

   ```html
   <div><p></p><p></p></div>
   ```
   ```js
   const counts = {};
   for (const { localName } of document.body.querySelectorAll("*")) counts[localName] = (counts[localName] ?? 0) + 1;
   console.log(counts);
   ```

   ```text
   { div: 1, p: 2, script: 1 }
   ```
   `script` тут — сам цей код: він теж елемент сторінки.

15. Один з розв'язків:

   ```html
   <main id="m"><p><b></b></p><i></i></main>
   ```
   ```js
   const common = (a, b) => {
     let x = a;
     while (x && !x.contains(b)) x = x.parentElement;
     return x;
   };
   console.log(common(document.querySelector("b"), document.querySelector("i")));
   ```

   ```text
   <main#m>
   ```
