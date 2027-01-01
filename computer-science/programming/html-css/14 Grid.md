# Grid

Flex питає дітей, скільки вони хочуть, і ділить. Grid робить навпаки: спершу креслить **лінії**, а тоді розставляє в клітинках. Тому картки стають рівно одна під одною, шапка тягнеться на всю ширину, а цілий макет сторінки читається з коду як креслення. Одне запитання лишається загадкою найдовше — що таке `fr` і чому `1fr` часом ширше за іншу `1fr`.

Пов'язані нотатки: [[13 Flexbox]], [[15 Розміри, переповнення й прокрутка]], [[16 Адаптивність]], [[10 Блокова модель і потік]], [[HTML і CSS — зміст]].

---

## 1. Слова

**Лінії** нумерують від 1; між сусідніми — **доріжка** (стовпець або рядок); перетин доріжок — **клітинка**; прямокутник клітинок — **ділянка**. Лінії мають і від'ємні номери з кінця: `1 / -1` — від краю до краю.

```html
<style>
  .g { display: grid; grid-template-columns: 100px 1fr 2fr; gap: 10px; width: 520px; }
  .wide { grid-column: 1 / -1; } .two { grid-column: span 2; }
</style>
<div class="g"><i class="wide">A</i><i>B</i><i class="two">C</i><i>D</i></div>
```

```js
console.log("columns:", getComputedStyle($(".g")).gridTemplateColumns);
console.log($$("i").map((i) => `${i.textContent}: x ${i.offsetLeft - 8}, width ${i.offsetWidth}`).join(" | "));
```

```text
columns: 100px 133.328px 266.672px
A: x 0, width 520 | B: x 0, width 100 | C: x 110, width 410 | D: x 0, width 100
```

520 − 100 − 20 = 400 → 133,3 і 266,7. `gap` враховано: з відсотками (`33% 67%`) вийшло б за край.

## 2. Що таке `fr`

`fr` — частка **вільного** місця після сталих доріжок і проміжків. Але `1fr` — це насправді `minmax(auto, 1fr)`: не менше за вміст. Довге слово — і рівність зникла:

```html
<style>.g { display: grid; width: 400px; font: 16px monospace; } #a { grid-template-columns: 1fr 1fr; } #b { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }</style>
<div class="g" id="a"><i>x</i><i>averyveryverylongwordwithoutspaces</i></div>
<div class="g" id="b"><i>x</i><i>averyveryverylongwordwithoutspaces</i></div>
```

```js
for (const g of $$(".g")) console.log(g.id, getComputedStyle(g).gridTemplateColumns);
```

```text
a 72.4844px 327.516px
b 200px 200px
```

Та сама пастка, що у flex, і ті самі ліки: `minmax(0, 1fr)` або `min-width: 0` на дитині.

## 3. Як рахують доріжки

Спрощений хід алгоритму:

1. **Початок.** Кожна доріжка дістає основу (нижню межу) і стелю (верхню).
2. **Вміст.** `auto`, `min-content`, `max-content`, `fit-content()` міряють дітей, що займають лише цю доріжку; потім — тих, що кілька.
3. **Розширення.** Вільне місце додають порівну доріжкам до їхніх стель.
4. **`fr`.** Решту ділять за частками.
5. **`stretch`.** Якщо `fr` нема, залишок розходиться між `auto`.

| Розмір | Значення |
|---|---|
| `200px`, `20%` | сталий |
| `auto` | між найменшим і найбільшим вмістом; бере залишок, якщо нема `fr` |
| `min-content` | найдовше слово |
| `max-content` | без жодного переносу |
| `fit-content(300px)` | за вмістом, але не більше 300 |
| `minmax(a, b)` | від a до b |

```html
<style>.g { display: grid; width: 600px; font: 10px/1 monospace; grid-template-columns: min-content max-content fit-content(60px) auto; }</style>
<div class="g"><i>aaa bbbbb</i><i>aaa bbbbb</i><i>aaa bbbbb ccccc</i><i>rest</i></div>
```

```js
console.log(getComputedStyle($(".g")).gridTemplateColumns);
```

```text
30.0938px 54.1875px 60px 455.719px
```

## 4. Картки без `@media`

```css
grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
```

Читається: «скільки влізе стовпців не вужчих за 250, і розтягни порівну». `min(100%, …)` рятує вузькі екрани, де й одна не влазить.

`auto-fill` лишає порожні стовпці, `auto-fit` їх згортає — різниця видна, коли карток мало:

```html
<style>.g { display: grid; gap: 20px; width: 1000px; } #fill { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); } #fit { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }</style>
<div class="g" id="fill"><i>1</i><i>2</i></div><div class="g" id="fit"><i>1</i><i>2</i></div>
```

```js
for (const g of $$(".g")) console.log(g.id.padEnd(4), "| tracks:", getComputedStyle(g).gridTemplateColumns, "| card:", $("i", g).offsetWidth);
const count = (width, min, gap) => Math.floor((width + gap) / (min + gap));
console.log("columns by the formula:", count(1000, 200, 20));
```

```text
fill | tracks: 235px 235px 235px 235px | card: 235
fit  | tracks: 490px 490px 0px 0px | card: 490
columns by the formula: 4
```

Формула: n·200 + (n − 1)·20 ≤ 1000. Чому `(ширина + gap) / (мінімум + gap)`? Бо кожен стовпець, крім останнього, приносить свій проміжок; домалювавши один зайвий, рахуємо однакові пари.

## 5. Розставляння

Дітей без адреси кладе **автоматичне розставляння**: рядок за рядком, у перше місце після попереднього. Широкий не влазить — дірка лишається. `grid-auto-flow: dense` повертається заповнювати дірки — і ламає порядок читання.

```html
<style>.g { display: grid; grid-template-columns: repeat(3, 30px); grid-auto-rows: 20px; } .w { grid-column: span 2; } #d { grid-auto-flow: dense; }</style>
<div class="g" id="s"><i>1</i><i>2</i><i class="w">3</i><i>4</i><i>5</i></div>
<div class="g" id="d"><i>1</i><i>2</i><i class="w">3</i><i>4</i><i>5</i></div>
```

```js
for (const g of $$(".g")) {
  const o = g.getBoundingClientRect();
  const rows = Array.from({ length: Math.round(o.height / 20) }, () => [".", ".", "."]);
  for (const i of $$("i", g)) {
    const r = i.getBoundingClientRect();
    for (let x = 0; x < Math.round(r.width / 30); x++) rows[Math.round((r.top - o.top) / 20)][Math.round((r.left - o.left) / 30) + x] = i.textContent;
  }
  console.log(g.id, rows.map((r) => r.join(" ")).join("  /  "));
}
```

```text
s 1 2 .  /  3 3 4  /  5 . .
d 1 2 4  /  3 3 5
```

Рядки, яких не описали, — **неявні**: їхню висоту задає `grid-auto-rows`.

Ділянки можуть **перекриватися** — і це зручно: напис на картинці без `absolute`. Обох кладуть в одну клітинку `grid-area: 1 / 1`; висоту дає більший. Так само центрують накладку чи завантажувач.

## 6. Іменовані ділянки

```html
<style>
  body { margin: 0; }
  .page {
    display: grid; min-height: 100vh;
    grid-template: "head head" 60px "side main" 1fr "foot foot" 40px / 200px 1fr;
  }
  header { grid-area: head; } aside { grid-area: side; } main { grid-area: main; } footer { grid-area: foot; }
  @media (width < 600px) { .page { grid-template: "head" 60px "main" 1fr "side" auto "foot" 40px / 1fr; } }
</style>
<div class="page"><header>h</header><main>m</main><aside>s</aside><footer>f</footer></div>
```

```js
function map() {
  return $$(".page > *").map((e) => `${e.tagName.toLowerCase()} ${e.offsetLeft},${e.offsetTop} ${e.offsetWidth}×${e.offsetHeight}`).join(" | ");
}
console.log(map());
```

```text
header 0,0 800×60 | main 200,60 600×500 | aside 0,60 200×500 | footer 0,560 800×40
```

```js
console.log(map());
```

```text
header 0,0 400×60 | main 0,60 400×482 | aside 0,542 400×18 | footer 0,560 400×40
```

Малюнок у коді: уся зміна макета — один рядок. Зміст у DOM іде **перед** бічною смугою: читачеві — найважливіше раніше.

## 7. `subgrid`

Картки поруч: назви різної довжини, і ціни стрибають. Кожна картка — окрема сітка й про сусідів не знає. `subgrid` **позичає** лінії батька:

```html
<style>
  .list { display: grid; grid-template-columns: repeat(2, 150px); gap: 10px; }
  .card { display: grid; }
  .sub .card { grid-row: span 3; grid-template-rows: subgrid; row-gap: 4px; }
  p, h3 { margin: 0; font-size: 16px; }
</style>
<div class="list"><div class="card"><h3>Cap</h3><p>Red</p><b>5</b></div><div class="card"><h3>A very warm winter cap with ears</h3><p>Blue</p><b>9</b></div></div>
<div class="list sub"><div class="card"><h3>Cap</h3><p>Red</p><b>5</b></div><div class="card"><h3>A very warm winter cap with ears</h3><p>Blue</p><b>9</b></div></div>
```

```js
for (const l of $$(".list")) {
  const [a, b] = $$("p", l).map((p) => p.getBoundingClientRect().top);
  console.log(l.className, "| second lines are level:", a === b, Math.round(Math.abs(a - b)), "px");
}
```

```text
list | second lines are level: false 12 px
list sub | second lines are level: true 0 px
```

Три рядки картки належать списку, і висоту першого визначає найдовша назва. Те саме — для форм: стовпець підписів однакової ширини в усіх рядків.

## 8. Вирівнювання

- `justify-*` — уздовж рядка, `align-*` — по висоті, `place-*` — обидва.
- `*-items` — дитина **у клітинці**; `*-content` — уся сітка **в контейнері**, коли доріжки не заповнюють; `*-self` — одна дитина.

`place-items: center` — найкоротше центрування.

## 9. Flex чи Grid

| Питання | Flex | Grid |
|---|---|---|
| Хто диктує | вміст | лінії |
| Вимірів | один | два |
| Ряди мають збігатися стовпцями | ні | так |
| Приклад | меню, кнопки, теги | картки, макет, форма |

Вони живуть разом: сітка — для карток, flex — у картці.

Кладка «як цегла» різної висоти (masonry) у стандарті лише складається; нині або стовпці `columns` (порядок згори вниз), або скрипт.

## 10. Рахуємо `fr` самі

Крок 4 простий на словах — «поділити залишок», — але є умова: доріжка не менша за свій найвужчий вміст. Тому шукають **розмір однієї частки**: ділять; якщо комусь вийшло менше за його мінімум, він стає сталим, а решта ділиться знову.

```html
<style>.g { display: grid; gap: 10px; width: 620px; margin-bottom: 4px; } b { display: block; height: 9px; }</style>
<div class="g" style="grid-template-columns: 1fr 1fr 1fr"><b></b><b></b><b><b style="width: 300px"></b></b></div>
<div class="g" style="grid-template-columns: 100px 1fr 3fr"><b></b><b><b style="width: 200px"></b></b><b></b></div>
<div class="g" style="grid-template-columns: 0.2fr 0.3fr"><b></b><b></b></div>
```

```js
const tracks = (width, gap, list) => {
  const space = width - gap * (list.length - 1);
  const fixed = new Map(list.flatMap((t, i) => (t.px === undefined ? [] : [[i, t.px]])));
  while (true) {
    const flexible = list.map((t, i) => [t, i]).filter(([, i]) => !fixed.has(i));
    const left = space - [...fixed.values()].reduce((a, b) => a + b, 0);
    const share = left / Math.max(1, flexible.reduce((s, [t]) => s + t.fr, 0));
    const tight = flexible.filter(([t]) => (t.min ?? 0) > share * t.fr);
    if (!tight.length) return list.map((t, i) => Math.round(fixed.get(i) ?? share * t.fr));
    for (const [t, i] of tight) fixed.set(i, t.min);
  }
};
const models = [[{ fr: 1 }, { fr: 1 }, { fr: 1, min: 300 }], [{ px: 100 }, { fr: 1, min: 200 }, { fr: 3 }], [{ fr: 0.2 }, { fr: 0.3 }]];
$$(".g").forEach((g, i) => console.log("browser:", getComputedStyle(g).gridTemplateColumns.split(" ").map((x) => Math.round(parseFloat(x))).join(" / "), "| ours:", tracks(620, 10, models[i]).join(" / ")));
```

```text
browser: 150 / 150 / 300 | ours: 150 / 150 / 300
browser: 100 / 200 / 300 | ours: 100 / 200 / 300
browser: 122 / 183 | ours: 122 / 183
```

Третій випадок пояснює `Math.max(1, …)`: сума часток менша за одиницю — і ділять не весь залишок, а лише 20 % і 30 % від нього. Для плавної появи стовпця від `0fr` це саме те, що треба: інакше навіть 0,01fr одразу забрала б усе місце.

Порівняйте з flex: там частки додають **до** основи, тут частка **і є** розміром. Тому `1fr 1fr` рівніші за `flex: auto`, а мінімум діє однаково підступно.

## Ключовий приклад: стаття з полями, а картинки — на всю ширину

**Спосіб 1 — від'ємні відступи.** `margin-inline: calc(50% - 50vw)`: зсувається на ширину смуги прокрутки.

**Спосіб 2 — обгортка навколо кожного абзацу.** Зайва розмітка, якої редактор тексту не дасть.

**Спосіб 3 — іменовані лінії.**

```html
<style>
  body { margin: 0; }
  article { display: grid; grid-template-columns: [full-start] minmax(16px, 1fr) [wide-start] minmax(0, 100px) [text-start] min(400px, 100% - 32px) [text-end] minmax(0, 100px) [wide-end] minmax(16px, 1fr) [full-end]; }
  article > * { grid-column: text; } .wide { grid-column: wide; } .full { grid-column: full; }
</style>
<article><p>Text</p><div class="wide">w</div><div class="full">f</div></article>
```

```js
function widths() {
  return $$("article > *").map((e) => `${e.className || "text"} ${e.offsetLeft}…${e.offsetLeft + e.offsetWidth}`).join(" | ");
}
console.log(innerWidth, widths());
```

```text
800 text 200…600 | wide 100…700 | full 0…800
```

```js
console.log(innerWidth, widths());
```

```text
400 text 16…384 | wide 16…384 | full 0…400
```

**Урок:** лінії з іменами `text-start` і `text-end` самі утворюють ділянку `text`. Додати новий вид вмісту — один рядок, без зміни розмітки.

## Кілька способів зрозуміти

- **Креслення будинку:** спершу стіни, потім меблі. Flex — люди на лаві: сідають, як поміщаються.
- **Електронна таблиця:** адреса клітинок, об'єднання, сталі й гнучкі стовпці.
- **Слюсарна шафа:** `auto-fill` — скільки шухляд влізе, `auto-fit` — порожні прибрати.

## Передбачте

1. `grid-template-columns: 50% 50%; gap: 20px`.

*Міркування:* 100 % + 20 — вилазить. `1fr 1fr`.

2. `height: 100%` на картинці в клітинці з `1fr` рядком.

*Міркування:* картинка спершу диктує мінімум рядку (`auto`), і він росте. `min-height: 0`.

3. `grid-column: 1 / -1`, але стовпці — неявні.

*Міркування:* −1 — кінець **описаної** сітки. Неописані не рахуються, і ділянка не розтягнеться.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `1fr` і довге слово | `minmax(0, 1fr)` |
| відсотки з `gap` | `fr` |
| `auto-fit`, коли картка одна | `auto-fill`: не на весь екран |
| `dense` для важливого порядку | без нього |
| десять `@media` для карток | `repeat(auto-fill, …)` |

## Шпаргалка

- Лінії від 1 і від −1; `span n`.
- `fr` — частка залишку, з мінімумом за вмістом.
- `repeat(auto-fill, minmax(min(100%, X), 1fr))`.
- Одна клітинка для двох — накладання без `absolute`.
- `subgrid` — спільні лінії з батьком.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Ширина 640, `gap: 20px`, `1fr 1fr 2fr`. Ширини?

**2.** Скільки стовпців дасть `repeat(auto-fill, minmax(180px, 1fr))` з проміжком 16 у 800?

**3.** Як розтягнути елемент на перші два рядки?

### Рівень 2. Розуміння

**4.** Чому `1fr 1fr` не завжди рівні?

**5.** Чому в сітці нема злиття відступів?

**6.** Чим небезпечне візуальне переставляння ділянок?

### Рівень 3. Застосування

**7.** Календар місяця: сім стовпців, перше число в середу.
```html
<style>ol { display: grid; grid-template-columns: repeat(7, 1fr); width: 210px; padding: 0; margin: 0; list-style: none; } li:first-child { grid-column: 3; }</style><ol></ol>
```

**8.** Напис унизу поверх картинки без `position`.
```html
<style>figure { display: grid; margin: 0; width: 300px; } figure > * { grid-area: 1 / 1; } figcaption { align-self: end; background: white; }</style>
<figure><img src="/img/300x200.png" alt="" width="300" height="200"><figcaption>River</figcaption></figure>
```

**9.** Форма: підписи ліворуч однакової ширини за найдовшим, поля — решта, на вузькому — стовпчиком.
```html
<style>
  form { display: grid; gap: 8px; grid-template-columns: auto 1fr; } .row { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
  @media (width < 500px) { form { grid-template-columns: 1fr; } .row { grid-template-columns: 1fr; } }
</style>
<form><label class="row"><span>City</span><input></label><label class="row"><span>Full name as in the passport</span><input></label></form>
```

### Відповіді

1. (640 − 40) / 4 = 150: 150, 150, 300.

2. (800 + 16) / 196 = 4,16 → 4.

3. `grid-row: 1 / 3` (або `1 / span 2`): номери — ліній, не рядків.

4. Мінімум доріжки — `auto`, тобто найдовший неподільний вміст. Хто потребує більше, дістає більше, решту ділять.

5. Клітинка — окремий контекст. Відстань задає `gap`, і вгадувати нічого.

6. Порядок Tab і читання — за DOM. Якщо вони розходяться з виглядом, фокус стрибає по екрану.

7. Досить поставити першого, решта стане сама:
   ```js
   $("ol").innerHTML = Array.from({ length: 31 }, (_, i) => `<li>${i + 1}</li>`).join("");
   const rows = Object.values(Object.groupBy($$("li"), (l) => l.offsetTop));
   for (const r of rows) {
     const line = Array(7).fill("  ");
     for (const l of r) line[Math.round((l.offsetLeft - $("ol").offsetLeft) / 30)] = l.textContent.padStart(2);
     console.log(line.join(" ").trimEnd());
   }
   ```

   ```text
          1  2  3  4  5
    6  7  8  9 10 11 12
   13 14 15 16 17 18 19
   20 21 22 23 24 25 26
   27 28 29 30 31
   ```

8. Один з розв'язків:

   ```js
   const i = $("img").getBoundingClientRect();
   const c = $("figcaption").getBoundingClientRect();
   console.log("bottoms meet:", i.bottom === c.bottom, "| caption on top:", document.elementFromPoint(c.x + 5, c.y + 5).tagName);
   ```

   ```text
   bottoms meet: true | caption on top: FIGCAPTION
   ```
   Довгий напис розсуне фігуру, а не вилізе, — перевага над `absolute`.

9. Один з розв'язків:

   ```js
   console.log("fields start at:", $$("input").map((i) => Math.round(i.offsetLeft)).join(" and "));
   ```

   ```text
   fields start at: 195 and 195
   ```
   ```js
   console.log("narrow:", $$("input").map((i) => Math.round(i.offsetLeft)).join(" and "));
   ```

   ```text
   narrow: 8 and 8
   ```
