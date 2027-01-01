# Flexbox

Три стовпці з `flex: 1` вийшли різної ширини. Довгий заголовок виштовхнув кнопку за екран. `flex-shrink` «не працює». Flex здається набором заклинань, доки не побачиш, що за ним — коротка бухгалтерія: скільки місця є, скільки попросили, як поділити різницю. Порахуємо її самі — і число збігатиметься з браузером до пікселя.

Пов'язані нотатки: [[10 Блокова модель і потік]], [[14 Grid]], [[15 Розміри, переповнення й прокрутка]], [[16 Адаптивність]], [[HTML і CSS — зміст]].

---

## 1. Яку проблему розв'язує

Потік кладе блоки один під одним, рядки — слова поспіль. Ні той, ні той не вміє: «кнопка праворуч, назва займає решту», «усі однакової висоти», «відцентруй». Flex — розкладка **вздовж однієї осі**, де діти ділять вільне місце.

Дві осі: **головна** (`flex-direction`: `row` чи `column`) і **поперечна**. Усе решта називають відносно них, а не «горизонтально / вертикально».

| Властивість | Вісь | Що ділить |
|---|---|---|
| `justify-content` | головна | залишок між дітьми |
| `align-items` / `align-self` | поперечна | місце дитини в рядку |
| `align-content` | поперечна | залишок між **рядками** (`wrap`) |
| `gap` | обидві | сталий проміжок |
| `margin: auto` на дитині | обидві | забирає **весь** залишок собі |

Останнє — найзручніше «відсунути решту праворуч».

```html
<style>nav { display: flex; gap: 10px; width: 600px; } a { width: 50px; height: 20px; } .push { margin-left: auto; }</style>
<nav><a>1</a><a>2</a><a class="push">3</a><a>4</a></nav>
<nav style="justify-content: space-between"><a>1</a><a>2</a><a>3</a><a>4</a></nav>
```

```js
for (const n of $$("nav")) console.log($$("a", n).map((a) => Math.round(a.offsetLeft - n.offsetLeft)).join(", "));
```

```text
0, 60, 490, 550
0, 183, 367, 550
```

## 2. Бухгалтерія

Три числа на кожній дитині: `flex: grow shrink basis`.

1. **Основа** (`flex-basis`) — скільки просить. `auto` = `width`, а як і його нема — розмір вмісту.
2. **Залишок** = контейнер − проміжки − сума основ.
3. Залишок додатний — ділять пропорційно до **`grow`**. Від'ємний — відбирають пропорційно до **`shrink` × основа**.
4. Хто впав нижче свого мінімуму чи вище максимуму — **замерзає** на ньому, решту ділять знову.

Чому стискання зважене основою? Інакше маленький елемент зник би раніше за великий.

Напишімо це:

```html
<style>
  section { display: flex; gap: 10px; width: 700px; margin-bottom: 5px; }
  i { height: 20px; min-width: 0; box-sizing: border-box; }
</style>
<section><i style="flex: 1 1 100px"></i><i style="flex: 2 1 100px"></i><i style="flex: 0 1 200px"></i></section>
<section><i style="flex: 1 1 400px"></i><i style="flex: 1 1 600px"></i><i style="flex: 1 0 100px"></i></section>
<section><i style="flex: 1 1 0; max-width: 100px"></i><i style="flex: 1 1 0"></i><i style="flex: 1 1 0; min-width: 400px"></i></section>
```

```js
const distribute = (container, gap, items) => {
  const live = new Set(items);
  const space = container - gap * (items.length - 1);
  const growing = items.reduce((s, i) => s + i.basis, 0) < space;
  for (const i of items) i.size = i.basis;
  while (live.size) {
    const taken = items.reduce((s, i) => s + (live.has(i) ? i.basis : i.size), 0);
    const free = space - taken;
    const weight = (i) => (growing ? i.grow : i.shrink * i.basis);
    const total = [...live].reduce((s, i) => s + weight(i), 0);
    let violation = 0;
    for (const i of live) {
      const wish = i.basis + (total ? (free * weight(i)) / total : 0);
      i.size = Math.min(Math.max(wish, i.min ?? 0), i.max ?? Infinity);
      i.off = i.size - wish;
      violation += i.off;
    }
    for (const i of [...live]) if (violation === 0 || (violation > 0 ? i.off > 0 : i.off < 0)) live.delete(i);
  }
  return items.map((i) => Math.round(i.size * 10) / 10);
};
const models = [
  [{ grow: 1, shrink: 1, basis: 100 }, { grow: 2, shrink: 1, basis: 100 }, { grow: 0, shrink: 1, basis: 200 }],
  [{ grow: 1, shrink: 1, basis: 400 }, { grow: 1, shrink: 1, basis: 600 }, { grow: 1, shrink: 0, basis: 100 }],
  [{ grow: 1, shrink: 1, basis: 0, max: 100 }, { grow: 1, shrink: 1, basis: 0 }, { grow: 1, shrink: 1, basis: 0, min: 400 }],
];
$$("section").forEach((s, n) => {
  const real = $$("i", s).map((i) => Math.round(i.getBoundingClientRect().width * 10) / 10);
  console.log("browser:", real.join(" / "), "| ours:", distribute(700, 10, models[n]).join(" / "));
});
```

```text
browser: 193.3 / 286.7 / 200 | ours: 193.3 / 286.7 / 200
browser: 232 / 348 / 100 | ours: 232 / 348 / 100
browser: 100 / 180 / 400 | ours: 100 / 180 / 400
```

Тридцять рядків — і модель збігається. Перший рядок руками: залишок 700 − 20 − 400 = 280; частки 1 : 2 → 93,3 і 186,7.

## 3. Скорочення `flex`

| Запис | Означає | Коли |
|---|---|---|
| типове | `0 1 auto` | за вмістом, може стиснутися |
| `flex: 1` | `1 1 0%` | **рівні частки** — вміст не важить |
| `flex: auto` | `1 1 auto` | за вмістом + порівну **залишок** |
| `flex: none` | `0 0 auto` | не чіпати |

Звідси загадка «різних стовпців»: `flex-grow: 1` **без** скорочення лишає основу `auto` — ділять порівну лише **надлишок**.

```html
<style>div { display: flex; width: 600px; font: 16px monospace; } .a i { flex-grow: 1; } .b i { flex: 1; }</style>
<div class="a"><i>a</i><i>a long text here</i></div><div class="b"><i>a</i><i>a long text here</i></div>
```

```js
console.log($$("div").map((d) => `${d.className}: ${$$("i", d).map((i) => Math.round(i.offsetWidth)).join(" / ")}`).join(" | "));
```

```text
a: 228 / 372 | b: 300 / 300
```

## 4. Головна пастка: `min-width: auto`

Дитина flex за замовчуванням **не стискається менше за свій найдовший неподільний шматок**. Стандарт захищає вміст від сплющення. Але довга адреса чи таблиця так виштовхує сусідів за край:

```html
<style>div { display: flex; width: 300px; font: 16px monospace; } p { margin: 0; flex: 1; overflow-wrap: normal; } .fix p { min-width: 0; overflow: hidden; text-overflow: ellipsis; } button { flex: none; width: 60px; }</style>
<div><p>https://shop.example/very/long/address/of/a/page</p><button>Copy</button></div>
<div class="fix"><p>https://shop.example/very/long/address/of/a/page</p><button>Copy</button></div>
```

```js
for (const d of $$("div")) console.log(d.className || "as is", "| text:", $("p", d).offsetWidth, "| the button ends at", $("button", d).getBoundingClientRect().right - d.getBoundingClientRect().left, "of 300");
```

```text
as is | text: 462 | the button ends at 522.375 of 300
fix | text: 240 | the button ends at 300 of 300
```

`min-width: 0` каже «можеш бути меншим». У стовпчику — те саме з `min-height: 0`: саме вона потрібна, щоб усередині з'явилася прокрутка ([[15 Розміри, переповнення й прокрутка]]). І якщо вкладено кілька flex — на **кожному** рівні.

## 5. Поперек

`align-items: stretch` (типове) — усі однієї висоти: те, заради чого колись писали таблиці. Картинка теж розтягнеться й спотвориться: `align-items: start` або `align-self`.

`baseline` — вирівняти за базовою лінією тексту: назва великим і ціна малим поруч.

```html
<style>div { display: flex; gap: 10px; } b { font-size: 40px; } span { font-size: 16px; } .base { align-items: baseline; } .mid { align-items: center; }</style>
<div class="base"><b>42</b><span>euro</span></div><div class="mid"><b>42</b><span>euro</span></div>
```

```js
const line = (e) => {
  const mark = Object.assign(document.createElement("i"), { style: "display:inline-block;width:0;height:0" });
  e.append(mark);
  const y = mark.getBoundingClientRect().bottom;
  mark.remove();
  return y;
};
for (const d of $$("div")) console.log(d.className, "| difference of the baselines:", Math.round(Math.abs(line($("b", d)) - line($("span", d)))));
```

```text
base | difference of the baselines: 0
mid | difference of the baselines: 9
```

Безпечне центрування: `justify-content: safe center`. Звичайне `center` за нестачі місця виштовхує початок за лівий край, куди не можна прокрутити.

## 6. Кілька рядків

`flex-wrap: wrap` переносить, коли **основи** не влазять. Кожен рядок далі рахується окремо. Звідси — останній рядок:

```html
<style>div { display: flex; flex-wrap: wrap; gap: 10px; width: 500px; } i { flex: 1 1 140px; height: 20px; }</style>
<div><i></i><i></i><i></i><i></i><i></i></div>
```

```js
console.log($$("i").map((i) => Math.round(i.offsetWidth)).join(", "));
```

```text
160, 160, 160, 245, 245
```

Двоє внизу ширші за трьох угорі. Для тегів — байдуже; для карток, що мають стояти **стовпцями**, — це робота для Grid.

Корисний наслідок — перемикання без `@media`: `flex: 1 1 300px` стоїть поруч, доки є місце, інакше — під низом.

## 7. Порядок

`order` і `row-reverse` міняють лише **малюнок**. Tab і читач ідуть за DOM — і фокус стрибатиме. Якщо порядок важливий, міняйте розмітку.

```html
<style>div { display: flex; } #c { order: -1; }</style><div><button id="a">A</button><button id="b">B</button><button id="c">C</button></div>
```

```js
const seen = $$("button").sort((x, y) => x.offsetLeft - y.offsetLeft).map((b) => b.id).join(" ");
console.log("on the screen:", seen, "| first Tab:", document.activeElement.id);
```

```text
on the screen: c a b | first Tab: a
```

## 8. Рецепти

- **Шапка:** `display: flex; align-items: center; gap`, пошук — `flex: 1`, меню — `margin-left: auto`.
- **Притиснути низ:** `body { min-height: 100dvh; display: flex; flex-direction: column } main { flex: 1 }`.
- **Об'єкт і текст:** картинка `flex: none`, текст `flex: 1; min-width: 0`.
- **Кнопки картки знизу:** картка — стовпчик, кнопка `margin-top: auto`.

## Ключовий приклад: контейнер 500, діти просять 300 і 400 із `shrink` 1 та 1. Скільки дістануть?

**Спосіб 1 — порівну.** Бракує 200, по 100 з кожного: 200 і 300. Неправильно.

**Спосіб 2 — зважено.** Ваги 300 і 400: відібрати 200 · 3/7 = 85,7 та 114,3 → 214,3 і 285,7.

**Спосіб 3 — пропорцією й перевіркою.** Обоє зменшилися в 500/700 разів: 300 · 5/7 = 214,3.

```html
<style>div { display: flex; width: 500px; } i { height: 10px; }</style><div><i style="flex: 0 1 300px"></i><i style="flex: 0 1 400px"></i></div>
```

```js
console.log($$("i").map((i) => i.getBoundingClientRect().width.toFixed(1)).join(" / "));
```

```text
214.3 / 285.7
```

**Урок:** за однакового `shrink` усі стискаються **в однакову кількість разів**. Зростання ж ділить пікселі, а не рази.

## Кілька способів зрозуміти

- **Бюджет:** кожен назвав суму; надлишок ділять за частками, нестачу — зважено до запиту; хто дійшов до прожиткового мінімуму, того більше не чіпають.
- **Пружини:** `grow` — як охоче розтягується, `shrink` — як стискається, `basis` — довжина в спокої.
- **Потяг:** вагони різної довжини, `auto` у відступі — гармошка, що забирає весь вільний простір.

## Передбачте

1. `flex: 1` у всіх, але один із `padding: 50px`.

*Міркування:* не рівні. Поля — нестискувані: основа вмісту 0, але 100 пікселів полів стоять окремо, і частку залишку додають **до них**. Навіть за `border-box`:

```html
<style>div { display: flex; width: 700px; } i { flex: 1; height: 9px; box-sizing: border-box; }</style><div><i></i><i style="padding: 0 50px"></i><i></i></div>
```

```js
console.log($$("i").map((i) => i.offsetWidth).join(" / "));
```

```text
200 / 300 / 200
```

Поля кладуть на елемент усередині.

2. `justify-content: center` і в дитини `margin-right: auto`.

*Міркування:* `auto` забирає весь залишок раніше; `justify-content` нема що ділити — усе ліворуч.

3. `width: 200px` і `flex-basis: 100px` разом.

*Міркування:* перемагає `flex-basis`. Ширина діє, лише коли основа `auto`.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `flex-grow: 1` для рівних | `flex: 1` |
| довгий текст ламає рядок | `min-width: 0` |
| картинка сплюснута | `align-items: start`, `flex: none` |
| картки через `wrap` | Grid |
| `order` для змісту | порядок у DOM |

## Шпаргалка

- Основа → залишок → частки → межі → знову.
- `1` — рівні, `auto` — за вмістом, `none` — сталі.
- Стискання зважене основою.
- `min-width: 0` на кожному рівні.
- `margin: auto` забирає залишок першим.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Контейнер 400, проміжок 20, двоє з `flex: 1` та `flex: 3`. Ширини?

**2.** Як притиснути останній пункт меню праворуч?

**3.** Що означає `flex: 0 0 200px`?

### Рівень 2. Розуміння

**4.** Чому `flex: 1` дає рівні стовпці, а `flex: auto` — ні?

**5.** Чому `min-width` за замовчуванням `auto`, якщо це стільком заважає?

**6.** Елемент має `max-width`. Куди дінеться невикористана частка?

### Рівень 3. Застосування

**7.** Порахуйте й перевірте: контейнер 600, діти `2 1 100px`, `1 1 200px`, `1 1 100px` з `max-width: 120px`.
```html
<style>div { display: flex; width: 600px; } i { height: 9px; }</style><div><i style="flex: 2 1 100px"></i><i style="flex: 1 1 200px"></i><i style="flex: 1 1 100px; max-width: 120px"></i></div>
```

**8.** Зверстайте чат: повідомлення — скільки займають, але не більше 70 %, свої — праворуч, довге слово не ламає.
```html
<style>
  .chat { display: flex; flex-direction: column; gap: 8px; width: 300px; }
  .chat p { margin: 0; max-width: 70%; align-self: start; overflow-wrap: anywhere; padding: 8px; box-sizing: border-box; }
  .chat .mine { align-self: end; }
</style>
<div class="chat"><p>Hi</p><p class="mine">aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</p></div>
```

**9.** Бічна смуга 250 і зміст; коли змісту лишається менше 60 % — стати стовпчиком. Без `@media`.
```html
<style>.l { display: flex; flex-wrap: wrap; } .l > :first-child { flex: 1 1 250px; } .l > :last-child { flex: 999 1 0; min-width: 60%; }</style>
<div class="l" style="width: 800px"><i>side</i><i>main</i></div><div class="l" style="width: 500px"><i>side</i><i>main</i></div>
```

### Відповіді

1. 380 / 4 = 95 і 285.

2. `margin-left: auto` на ньому.

3. Рівно 200: не росте, не стискається.

4. У першого основа 0: ділять увесь простір. У другого основа — вміст, ділять лише надлишок.

5. Інакше кнопки й слова сплющувалися б до нуля за першої нестачі. Типове захищає вміст; відмову від захисту пишуть свідомо.

6. Він замерзне на максимумі, а залишок поділять знову серед решти.

7. Залишок 200, частки 100, 50, 50 → третій хоче 150, замерзає на 120. Лишилося 600 − 120 − 300 = 180 на частки 2 : 1 → 120 і 60: 220, 260, 120.
   ```js
   console.log($$("i").map((i) => i.getBoundingClientRect().width).join(" / "));
   ```

   ```text
   220 / 260 / 120
   ```

8. Один з розв'язків:

   ```js
   const box = $(".chat").getBoundingClientRect();
   for (const p of $$("p")) {
     const r = p.getBoundingClientRect();
     console.log("from", Math.round(r.left - box.left), "to", Math.round(r.right - box.left), "| overflows:", p.scrollWidth > p.clientWidth);
   }
   ```

   ```text
   from 0 to 32 | overflows: false
   from 90 to 300 | overflows: false
   ```

9. Велика частка 999 забирає весь залишок змістові; `min-width: 60%` змушує перенести, коли не влазить:
   ```js
   for (const l of $$(".l")) console.log(l.style.width, $$("i", l).map((i) => i.offsetWidth).join(" / "), $$("i", l)[0].offsetTop === $$("i", l)[1].offsetTop ? "side by side" : "one under another");
   ```

   ```text
   800px 251 / 549 side by side
   500px 500 / 500 one under another
   ```
