# HTML — як розбирають розмітку

Забудьте закрити дужку в JavaScript — програма не запуститься. Забудьте закрити половину тегів у HTML — сторінка з'явиться, і, можливо, навіть гарна. HTML не має поняття «синтаксична помилка, зупинка»: стандарт описує, що робити з **будь-яким** рядком символів. Зручно — і підступно: між тим, що ви написали, і тим, що побудував браузер, стоїть алгоритм, і стилі, скрипти й читач з екрана мають справу лише з його результатом.

Пов'язані нотатки: [[02 Семантика й будова документа]], [[01 Як браузер показує сторінку]], [[02 DOM — дерево і пошук]], [[04 Захист вебзастосунків]], [[HTML і CSS — зміст]].

---

Приклади тут і далі — сторінка в режимі стандартів, вікно 800 × 600. Код після неї виконують у консолі DevTools: `$` там — це `document.querySelector`, `$$` — масив усіх знайдених.

## 1. Чому помилок «не буває»

У дев'яностих браузери змагалися, хто покаже більше зіпсованих сторінок, і кожен лагодив по-своєму. Та сама розмітка давала різні дерева. Вихід знайшли не в суворості (спробу звали XHTML: одна помилка — і замість сторінки повідомлення), а в **описаному лагодженні**: стандарт HTML тепер задає алгоритм розбору покроково, разом із поводженням на кожній помилці. Тому всі сучасні браузери будують однакове дерево навіть зі сміття.

Отже, валідність перевіряють не тому, що «інакше не покаже», а тому, що лагодження рідко вгадує **ваш** намір.

## 2. Два станки

Розбір іде двома машинами:

1. **Розбивач на лексеми** читає символи й видає: початок тега, кінець тега, текст, коментар, доктип.
2. **Будівник дерева** тримає **стек відкритих елементів** і **режим** («перед head», «у head», «у body», «у таблиці»…). Кожна лексема змінює дерево залежно від режиму.

Перший приклад: майже нічого не написано.

```html
<!doctype html>
<title>Hi</title>
<p>One
<p>Two <b>bold
<li>Lonely
```

```js
console.log(document.documentElement.outerHTML.replaceAll("\n", "⏎"));
```

```text
<html><head><title>Hi</title>⏎</head><body><p>One⏎</p><p>Two <b>bold⏎</b></p><li><b>Lonely⏎</b></li></body></html>
```

Звідки взялися `html`, `head`, `body`? Їхні теги **необов'язкові**: будівник створює елемент, щойно бачить те, що може бути лише всередині. `<title>` — отже, head; `<p>` не може бути в head — отже, head скінчився, почалося body.

Чому перший абзац закрився сам? Абзац містить лише **рядковий** вміст; початок нового `<p>` (або `div`, `ul`, `h2`, `table`…) означає кінець старого. Це правило дало б менше лиха, якби про нього пам'ятали:

```html
<p>Before <div>block</div> after</p>
```

```js
console.log($("body").innerHTML.trim());
```

```text
<p>Before </p><div>block</div> after<p></p>
```

`<div>` закрив абзац. Слово after лишилося просто в body, а самотній `</p>` без відкритого абзацу створив **порожній**. Стиль `p { color: gray }` не дістане ні block, ні after.

Третій нюанс — `<b>`: його не закрили, і він **відкрився знову** в наступному блоці. Елементи оформлення (`b`, `i`, `a`, `strong`, `em`, `code`…) будівник пам'ятає в окремому списку й відновлює. Тому незакритий `<a>` робить посиланням пів сторінки.

## 3. Порожні елементи й коса риска

`br`, `img`, `input`, `hr`, `meta`, `link`, `source`, `track`, `col`, `area`, `base`, `embed`, `wbr` — **порожні**: вмісту не мають, кінцевого тега не пишуть.

У всіх інших коса риска **нічого не означає**:

```html
<div class="a" />
<p>Where am I?</p>
<br />
```

```js
console.log("parent of p:", $("p").parentElement.className || "body");
console.log("br is a sibling of p:", $("br").previousElementSibling === $("p"));
```

```text
parent of p: a
br is a sibling of p: true
```

`<div />` — це просто `<div>`, який ніхто не закрив. У JSX і Vue інакше, бо там розмітку розбирає **компілятор**, а не браузер. У SVG всередині HTML риска діє: там правила чужого простору імен.

## 4. Таблиця виганяє зайвих

Усередині `<table>` дозволено лише рядки, групи, підпис і стовпці. Решту будівник **виносить перед** таблицю — «усиновлює» батькові (foster parenting). І ще додає пропущений `tbody`:

```html
<table>
  <tr><td>cell</td></tr>
  <p>Loading…</p>
</table>
```

```js
console.log($("body").innerHTML.replace(/\s+/g, " ").trim());
console.log("rows as direct children:", $$("table > tr").length, "| through tbody:", $$("table > tbody > tr").length);
```

```text
<p>Loading…</p><table> <tbody><tr><td>cell</td></tr> </tbody></table>
rows as direct children: 0 | through tbody: 1
```

Звідси дві класичні загадки: повідомлення, що «вистрибнуло» над таблицю, і селектор `table > tr`, який нічого не знаходить. А також помилка гідратації в React: сервер надіслав одне дерево, браузер побудував інше.

## 5. Атрибути

Значення можна писати без лапок, доки в ньому нема пробілу, `"`, `'`, `=`, `<`, `>`, `` ` ``. Повторений атрибут **ігнорують**: перемагає перший. **Логічний** атрибут діє самою присутністю:

```html
<input id="a" disabled="false">
<input id="b" type=checkbox checked="">
<p id="c" class="one" class="two" title=Hello world>text</p>
```

```js
console.log("disabled:", $("#a").disabled, "| checked:", $("#b").checked);
console.log("class:", $("#c").className, "| title:", $("#c").title, "| attributes:", $("#c").getAttributeNames().join(", "));
```

```text
disabled: true | checked: true
class: one | title: Hello | attributes: id, class, title, world
```

`disabled="false"` **вимикає** поле. Слово world стало окремим атрибутом. Тому лапки ставлять завжди.

## 6. Символи, що щось означають

Три знаки треба записувати посиланням: `&lt;` для `<`, `&amp;` для `&`, а в значенні атрибута — `&quot;`. Решту Unicode пишуть просто, якщо файл у UTF-8 і про це сказано: `<meta charset="utf-8">` у **першому кілобайті**. Інакше браузер угадує.

Невинний `&` у посиланні небезпечний: історичні назви впізнаються навіть без крапки з комою.

```html
<p id="a">a &lt b, x &copy y, &copyright</p>
<a id="u" href="?a=1&copy=2&lt=3&section=4">link</a>
```

```js
console.log($("#a").textContent);
console.log($("#u").search);
```

```text
a < b, x © y, ©right
?a=1&copy=2&lt=3&section=4
```

У тексті `&copyright` перетворилося на ©right. В атрибуті правило м'якше: якщо далі `=` чи літера, назву не чіпають, — саме щоб не ламати старі адреси. Покладатися на це не варто: пишіть `&amp;`.

## 7. Текст, який не розмітка

Вміст `script` і `style` розбивач читає **сирим**: шукає лише `</script`. Тому рядок із цим закінченням усередині програми обриває її:

```html
<script>const a = "</script><p id="out">this is page text now</p>
```

```js
console.log("script:", $("script").textContent);
console.log("page:", $("#out").textContent);
```

```text
script: const a = "
page: this is page text now
```

Звідси правило для даних, вставлених у сторінку: в JSON замінюють `<` на `\u003c`. У `textarea` й `title` теги теж не діють, але `&`-посилання діють.

`<template>` розбирають, але вміст лежить окремим деревом: не показують, скриптів не виконують, картинок не вантажать.

## 8. Один рядок — різні контексти

`<b>` у тексті — тег. В атрибуті в лапках — звичайні символи. У `script` — частина програми. Отже, «знешкодити» рядок неможливо **взагалі** — лише для певного місця. Тому безпечні засоби вставляють не розмітку, а готовий текстовий вузол:

```html
<p id="a"></p>
<p id="b"></p>
```

```js
const name = "<i>Ann</i> & Co";
$("#a").textContent = name;
$("#b").innerHTML = name;
console.log($("#a").innerHTML, "| elements inside:", $("#a").children.length);
console.log($("#b").innerHTML, "| elements inside:", $("#b").children.length);
```

```text
&lt;i&gt;Ann&lt;/i&gt; &amp; Co | elements inside: 0
<i>Ann</i> &amp; Co | elements inside: 1
```

Чужий рядок в `innerHTML` проходить увесь алгоритм цієї нотатки й може створити що завгодно ([[04 Захист вебзастосунків]]).

## 9. Режим сумісності

Без `<!doctype html>` першим рядком (чи з дуже старим доктипом) браузер вмикає **quirks mode**: відтворює помилки браузерів 1998 року. Висота у відсотках рахується інакше, таблиці не успадковують розміру шрифту, числа без одиниць у стилях приймаються.

```html
<?raw<style>#box { width: 100 }</style>
<div id="box">no doctype</div>
```

```js
console.log(document.compatMode, $("#box").offsetWidth);
```

```text
BackCompat 100
```

```html
<!doctype html>
<style>#box { width: 100 }</style>
<div id="box">with doctype</div>
```

```js
console.log(document.compatMode, $("#box").offsetWidth);
```

```text
CSS1Compat 784
```

Сам доктип давно нічого не «оголошує»: це просто вимикач.

## 10. Розбір і завантаження

Дерево будується **поступово**, поки йдуть байти: верх сторінки видно раніше, ніж прийшов низ. Звичайний `<script>` розбір зупиняє: програма може викликати `document.write` і дописати розмітку просто під голову. `defer` і `type="module"` відкладають виконання до кінця розбору, `async` — виконує, щойно дійшло. Докладніше — [[01 Як браузер показує сторінку]].

## 11. Побудуймо розбирач самі

Обидва станки поміщаються в сорок рядків, якщо взяти найважливіші правила: порожні елементи, блок закриває абзац, `li` закриває `li`, зайві кінцеві теги пропускають, незакрите закривається в кінці.

```html
<div id="probe"></div>
```

```js
const VOID = new Set(["br", "img", "hr", "input"]);
const BLOCK = new Set(["p", "div", "ul", "ol", "h1", "h2", "table", "section"]);
const tokens = function* (html) {
  let i = 0;
  while (i < html.length) {
    if (html[i] === "<" && /[a-z/]/i.test(html[i + 1] ?? "")) {
      const end = html.indexOf(">", i);
      const [, close, name] = /^<(\/?)([a-z0-9]+)/i.exec(html.slice(i, end + 1));
      yield { type: close ? "end" : "start", name: name.toLowerCase() };
      i = end + 1;
    } else {
      const next = html.indexOf("<", i + 1);
      yield { type: "text", data: html.slice(i, next < 0 ? undefined : next) };
      i = next < 0 ? html.length : next;
    }
  }
};
const build = (html) => {
  const root = { name: "body", children: [] };
  const stack = [root];
  const opened = (name) => stack.some((n) => n.name === name);
  const closeTo = (name) => {
    while (stack.pop().name !== name);
  };
  for (const t of tokens(html)) {
    if (t.type === "text") stack.at(-1).children.push(t.data);
    else if (t.type === "start") {
      if (BLOCK.has(t.name) && opened("p")) closeTo("p");
      if (t.name === "li" && opened("li") && stack.findLastIndex((n) => n.name === "li") > stack.findLastIndex((n) => n.name === "ul")) closeTo("li");
      const node = { name: t.name, children: [] };
      stack.at(-1).children.push(node);
      if (!VOID.has(t.name)) stack.push(node);
    } else if (t.name === "p" && !opened("p")) stack.at(-1).children.push({ name: "p", children: [] });
    else if (opened(t.name)) closeTo(t.name);
  }
  return root;
};
const print = (n) => (typeof n === "string" ? n : VOID.has(n.name) ? `<${n.name}>` : `<${n.name}>${n.children.map(print).join("")}</${n.name}>`);
for (const html of ["<p>one<p>two", "<ul><li>a<li>b<ul><li>c</ul></ul>", "<p>x<div>y</div>z</p>", "<div>a<br>b</i></div>", "<p><b>x<p>y"]) {
  const ours = build(html).children.map(print).join("");
  const real = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  console.log(ours === real ? "same  " : "differ", html, "→", real, ours === real ? "" : `| ours: ${ours}`);
}
```

```text
same   <p>one<p>two → <p>one</p><p>two</p> 
same   <ul><li>a<li>b<ul><li>c</ul></ul> → <ul><li>a</li><li>b<ul><li>c</li></ul></li></ul> 
same   <p>x<div>y</div>z</p> → <p>x</p><div>y</div>z<p></p> 
same   <div>a<br>b</i></div> → <div>a<br>b</div> 
differ <p><b>x<p>y → <p><b>x</b></p><p><b>y</b></p> | ours: <p><b>x</b></p><p>y</p>
```

Чотири з п'яти збіглися. П'ятий — саме те, чого ми не писали: список активних елементів оформлення. Без нього `b` просто закрився разом з абзацом; браузер **відкрив його знову**.

А коли теги оформлення **перехрестилися** (`<b>1<i>2</b>3</i>`), діє окрема процедура з гарною назвою «агентство всиновлення»: вона розриває елемент на частини, щоб дерево лишилося деревом, а вигляд — яким його задумали:

```js
console.log(new DOMParser().parseFromString("<b>1<i>2</b>3</i>", "text/html").body.innerHTML);
```

```text
<b>1<i>2</i></b><i>3</i>
```

## Ключовий приклад: чому посилання «розлилося» на три картки?

```html
<div class="card"><a href="/1"><h2>One</h2></div>
<div class="card"><h2>Two</h2></div>
<div class="card"><a href="/3"><h2>Three</h2></a></div>
```

**Спосіб 1 — очима.** У першій картці нема `</a>`. Здається, `</div>` мав би його закрити.

**Спосіб 2 — алгоритмом.** `</div>` закриває div, але `a` лишається в списку активних елементів оформлення. Наступна картка — відновити `a` всередині неї. І так до нового `<a>` або кінця.

**Спосіб 3 — подивитися дерево, а не код.**

```js
console.table($$(".card").map((c) => ({ title: $("h2", c).textContent, "clicking leads to": $("h2", c).closest("a")?.getAttribute("href") ?? "nowhere" })));
```

```text
┌─────────┬─────────┬───────────────────┐
│ (index) │ title   │ clicking leads to │
├─────────┼─────────┼───────────────────┤
│ 0       │ 'One'   │ '/1'              │
│ 1       │ 'Two'   │ '/1'              │
│ 2       │ 'Three' │ '/3'              │
└─────────┴─────────┴───────────────────┘
```

**Урок:** коли сторінка поводиться дивно, дивіться вкладку Elements, а не файл: у файлі — намір, у дереві — факт. «Переглянути код сторінки» показує файл.

## Кілька способів зрозуміти

- **Перекладач, що не перепитує:** почув нісенітницю — сказав найімовірніше й пішов далі.
- **Стек коробок:** кожен тег відкриває коробку; деякі коробки самі закривають попередні.
- **Програма з повним обробником помилок:** `catch` є на кожен випадок, і жоден не повідомляє вам.

## Передбачте

1. `<ul><li>A<li>B</ul>` — це помилка?

*Міркування:* ні. Кінцевий тег `li` необов'язковий: новий `li` закриває попередній. Дерево таке саме, як із тегами.

2. `<button><a href="/x">Go</a></button>` — що побудує браузер?

*Міркування:* саме це й побудує: будівник не перевіряє правил вкладення інтерактивного. Але натискання клавішею і читач з екрана поводитимуться непевно. Розбір і **валідність** — різні речі.

3. Скрипт у `<head>` шукає кнопку з `<body>` і дістає `null`.

*Міркування:* у ту мить кнопки ще не розібрано. `defer` або модуль.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `<div />` | `<div></div>` |
| блок усередині `<p>` | блок поруч |
| `disabled="false"` | прибрати атрибут |
| рядок у `innerHTML` | `textContent` |
| шукати причину у файлі | дивитися дерево |

## Шпаргалка

- Помилка ніколи не зупиняє — вона **змінює дерево**.
- `p` закривають блоки; `b`, `i`, `a` відновлюються; таблиця виганяє зайвих.
- Порожні елементи — короткий список; коса риска декоративна.
- `&lt;`, `&amp;`, `&quot;` — і UTF-8 для решти.
- Без доктипа — режим 1998 року.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що буде батьком слова Two?
```html
<ul><li>One</li><p>Two</p></ul>
```

**2.** Які з цих тегів потребують закриття: `img`, `span`, `input`, `script`, `li`, `br`?

**3.** Як показати на сторінці текст `<br> & <hr>`?

### Рівень 2. Розуміння

**4.** Чому `table > tr` нічого не знаходить, хоч у файлі `tr` лежить просто в `table`?

**5.** Скільки абзаців побудує браузер і який порожній?
```html
<p><ul><li>x</li></ul></p>
```

**6.** Чому єдиної функції «зробити рядок безпечним для HTML» не існує?

### Рівень 3. Застосування

**7.** Напишіть функцію, що порівнює написане з побудованим і каже, чи браузер щось змінив.

**8.** Безпечно вставте дані в сторінку як JSON, навіть якщо в них є `</script>`.

**9.** Поясніть, чому помилка «Hydration failed» часто з'являється на `<p>{comment}</p>`, коли коментар містить `<div>`.

### Відповіді

1. Елемент `ul`.
   ```js
   console.log($("p").parentElement.tagName);
   ```

   ```text
   UL
   ```
   Будівник дозволяє: `ul` не виганяє зайвих, як таблиця. Але це невалідно, і список читатиметься з «чужим» елементом.

2. `span` і `script` — обов'язково. `li` може обійтися, решта — порожні, їх не закривають ніколи.

3. `&lt;br> &amp; &lt;hr>`. Знак `>` у тексті безпечний, хоча його теж часто замінюють.

4. Будівник додав `tbody`. Селектор працює з деревом, а не з файлом.

5. Два, обидва порожні:
   ```js
   console.log($$("p").length, $$("p").map((p) => p.textContent.length), $("body").innerHTML.trim());
   ```

   ```text
   2 [ 0, 0 ] <p></p><ul><li>x</li></ul><p></p>
   ```
   Перший закрив `<ul>`, другий створив самотній `</p>`.

6. Місця розбираються за різними правилами: текст, атрибут, адреса, сирий `script`. Безпечне в одному діє в іншому. Тому захист прив'язують до місця вставки.

7. Один з розв'язків:

   ```js
   const changed = (html) => {
     const built = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
     return built === html ? "same" : `changed → ${built}`;
   };
   for (const html of ["<p>ok</p>", "<p><div>x</div></p>", "<table><tr><td>1</td></tr></table>", "<b><p>x</b></p>"]) console.log(changed(html));
   ```

   ```text
   same
   changed → <p></p><div>x</div><p></p>
   changed → <table><tbody><tr><td>1</td></tr></tbody></table>
   changed → <b></b><p><b>x</b></p>
   ```
   Останній рядок — перехрещені теги: жирність розщепилася на дві частини.

8. Один з розв'язків:

   ```js
   const data = { note: "</script><img src=x>" };
   const json = JSON.stringify(data).replaceAll("<", "\\u003c");
   const page = new DOMParser().parseFromString(`<script type="application/json">${json}</script>`, "text/html");
   console.log(json, "|", JSON.parse(page.querySelector("script").textContent).note === data.note, "| images:", page.images.length);
   ```

   ```text
   {"note":"\u003c/script>\u003cimg src=x>"} | true | images: 0
   ```
   У JSON запис `\u003c` означає той самий знак, а розбивач HTML його не впізнає.

9. Сервер надіслав рядок `<p><div>…</div></p>`; браузер розібрав його в три вузли: порожній абзац, div, порожній абзац. Бібліотека чекає div **усередині** абзацу й бачить інше дерево. Лікується заміною `p` на `div`.
