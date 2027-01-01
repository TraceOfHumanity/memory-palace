# React Compiler

Роками порада була: обгорни в `useMemo`, не забудь `useCallback`, не зламай `memo` новим об'єктом. Робота механічна — отже, для машини. Компілятор читає компонент під час збірки й сам запам'ятовує все, що можна. Але довіряє він лише коду, що дотримується правил.

Пов'язані нотатки: [11-performance.md](../11-performance.md), [08-useMemo.md](../hooks/08-useMemo.md), [03-react-fiber-tree.md](03-react-fiber-tree.md), [[React зсередини — зміст]].

---

## 1. У що перетворюється

`compile.js`

```js
import { transformSync } from "@babel/core";

export const compile = (code, options = {}) =>
  transformSync(code, {
    filename: "App.jsx",
    babelrc: false,
    configFile: false,
    plugins: [["babel-plugin-react-compiler", options]],
    parserOpts: { plugins: ["jsx"] },
  }).code;
```

```jsx
import { compile } from "./compile.js";

console.log(compile(`
const Price = ({ value, tax }) => {
  const total = value * (1 + tax);
  return <b title="total">{total}</b>;
};
`));
```

```text
import { c as _c } from "react/compiler-runtime";
const Price = t0 => {
  const $ = _c(2);
  const {
    value,
    tax
  } = t0;
  const total = value * (1 + tax);
  let t1;
  if ($[0] !== total) {
    t1 = <b title="total">{total}</b>;
    $[0] = total;
    $[1] = t1;
  } else {
    t1 = $[1];
  }
  return t1;
};
```

- `_c(2)` — хук: масив на дві комірки, що живе у волокні.
- Кожна група значень має умову «змінилося те, від чого вона залежить?». Тут це `total`: інша ціна з тим самим підсумком нічого не перемалює.
- Саме множення не запам'ятовують: воно дешевше за перевірку.
- Повертається **той самий елемент** — а отже, React пропустить усю гілку.

Останнє — головне: компілятор робить те, що `memo` + `useMemo` + `useCallback` разом, але точніше: окремо кожен шматок розмітки.

## 2. Що запам'ятовано окремо

```jsx
import { compile } from "./compile.js";

const out = compile(`
const Page = ({ user, onSave }) => {
  const style = { color: user.color };
  const save = () => onSave(user.id);
  return <main><Header /><Form style={style} onSave={save} /></main>;
};
`);
console.log("cells:", out.match(/_c\((\d+)\)/)[1]);
console.log(out.match(/if \(.*\{/g).join("\n"));
```

```text
cells: 9
if ($[0] !== user.color) {
if ($[2] !== onSave || $[3] !== user.id) {
if ($[5] === Symbol.for("react.memo_cache_sentinel")) {
if ($[6] !== save || $[7] !== style) {
```

Об'єкт `style` залежить лише від `user.color`, функція — від `user.id` та `onSave`. `<Header />` не залежить ні від чого: створено раз — на все життя (`Symbol.for("react.memo_cache_sentinel")` — мітка порожньої комірки).

Руками ви написали б `[user]`; компілятор бачить поля.

## 3. Подивитися на користь

Той самий компонент — як є й скомпільований:

```jsx
import { writeFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { JSDOM } from "jsdom";
import { compile } from "./compile.js";

const source = `
import { useState } from "react";
export const calls = { Child: 0 };
const Child = ({ items }) => {
  calls.Child++;
  return items.length;
};
export const App = ({ items }) => {
  const [n, setN] = useState(0);
  const cheap = items.filter((item) => item.price < 10);
  return <button onClick={() => setN(n + 1)}>{n} <Child items={cheap} /></button>;
};
`;
const build = (code) => transformSync(code, { loader: "jsx", jsx: "automatic" }).code;
writeFileSync("plain.mjs", build(source));
writeFileSync("compiled.mjs", build(compile(source)));

const { window } = new JSDOM("<main></main>");
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import("react-dom/client");
const { act, createElement } = await import("react");
for (const name of ["plain", "compiled"]) {
  const { App, calls } = await import(`${process.cwd()}/${name}.mjs`);
  const box = document.createElement("div");
  document.body.append(box);
  const root = createRoot(box);
  await act(() => root.render(createElement(App, { items: [{ price: 5 }, { price: 50 }] })));
  for (let i = 0; i < 3; i++) await act(() => box.firstChild.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
  console.log(name.padEnd(8), box.textContent, "| Child called:", calls.Child);
}
```

```text
plain    3 1 | Child called: 4
compiled 3 1 | Child called: 1
```

Жодного `memo` чи `useMemo` у коді немає.

## 4. Від чого компілятор відмовляється

Він має **довести**, що запам'ятати безпечно. Порушено правила React — компонент лишають як був (сторінка працює, просто без прискорення), а лінтер каже чому.

```jsx
import { compile } from "./compile.js";

const check = (name, code) => {
  const reasons = [];
  const out = compile(code, {
    panicThreshold: "none",
    logger: { logEvent: (file, event) => event.kind === "CompileError" && reasons.push(event.detail.reason ?? event.detail.options?.reason) },
  });
  console.log(`${name}: ${out.includes("_c(") ? "compiled" : "skipped"}${reasons.length ? ` — ${reasons[0]}` : ""}`);
};
check("clean", `const A = ({ x }) => <p>{x}</p>;`);
check("ref in render", `const A = ({ x }) => { const r = useRef(0); r.current++; return <p>{r.current}{x}</p>; };`);
check("assigns to a prop", `const A = ({ user }) => { user.name = "x"; return <p>{user.name}</p>; };`);
check("calls push on a prop", `const A = ({ list }) => { list.push(1); return <p>{list.length}</p>; };`);
check("conditional hook", `const A = ({ x }) => { if (x) useState(0); return <p>{x}</p>; };`);
check("global write", `let n = 0; const A = ({ x }) => { n = x; return <p>{x}</p>; };`);
check("opted out", `const A = ({ x }) => { "use no memo"; return <p>{x}</p>; };`);
```

```text
clean: compiled
ref in render: skipped — Cannot access refs during render
assigns to a prop: skipped — This value cannot be modified
calls push on a prop: compiled
conditional hook: skipped — Hooks must always be called in a consistent order, and may not be called conditionally. See the Rules of Hooks (https://react.dev/warnings/invalid-hook-call-warning)
global write: skipped — Cannot reassign variables declared outside of the component/hook
opted out: skipped
```

Передостання знахідка — пересторога: `list.push` компілятор пропустив. Він не знає, що `list` — масив, а метод із назвою `push` може бути й безпечним. Отже, «скомпільовано» ще не означає «чисто».

Користь пропорційна чистоті коду. Правила хуків перестають бути стилем і стають швидкістю.

## 5. Як увімкнути

| Де | Як |
|---|---|
| Vite | плагін Babel у `@vitejs/plugin-react` |
| Next.js | `reactCompiler: true` у `next.config.js` |
| будь-де | `babel-plugin-react-compiler` **першим** серед плагінів |
| лінтер | `eslint-plugin-react-hooks`, набір `recommended` |

Поступово: режим `compilationMode: "annotation"` чіпає лише функції з `"use memo"`. Для окремого винятку — `"use no memo"`.

Перевірити: React DevTools показує «Memo ✨» біля компонента.

## 6. Чи потрібні ще `useMemo` й `memo`

- У новому коді — здебільшого ні.
- Старі прибирати поспіхом не варто: компілятор їх поважає, а зникнення може змінити, коли спрацює ефект.
- `useMemo` лишається, коли **тотожність — частина змісту**: залежність ефекту, яку треба контролювати явно.
- Дуже важке обчислення, спільне для багатьох екземплярів, — власний кеш поза компонентом: комірки живуть в одному екземплярі.

Чого він не робить: не прискорює сам алгоритм, не розбиває довгого списку, не зменшує першого показу — навпаки, додає трохи коду й комірок.

## 7. Як компілятор міркує

Він не шукає `useMemo`-подібних місць. Він будує модель функції, крок за кроком:

1. **Проміжне подання.** JSX, деструктуризація й умови розкладаються на прості операції над тимчасовими значеннями; кожна зміна змінної стає новим ім'ям (форма SSA, як у класичних компіляторів, — [[Компілятори — зміст]]).
2. **Що тут реактивне.** Реактивні пропси, стан, контекст — і все, що з них обчислено. Стала `const limit = 10` реактивною не є.
3. **Де що змінюється.** Для кожного об'єкта — проміжок від створення до останньої можливої мутації. `const rows = []; rows.push(…)` — одна неподільна ділянка: запам'ятати масив між створенням і `push` не можна.
4. **Області.** Ділянки, які створюють значення, об'єднуються в області з найменшим набором реактивних входів. Області, що завжди змінюються разом, зливаються, — щоб не перевіряти одне двічі.
5. **Код.** Для кожної області — `if (вхід змінився) { обчислити; зберегти } else { дістати }`.

Третій крок пояснює, навіщо правила. Якщо функція, якій передали об'єкт, **може** його змінити пізніше, межу області провести неможливо. Правило «не міняй після передачі» робить аналіз здійсненним.

## 8. Що змінюється у вашому коді

**Рання умова більше не заважає.** `useMemo` не можна поставити після `return`, бо порядок хуків. Компілятор кешує комірками в одному хуку — може запам'ятати й те, що нижче за `if (!user) return null`.

**Зникають масиви залежностей для обчислень** — і разом із ними помилки «забув додати». Для ефектів масиви лишаються: там залежності — не оптимізація, а **зміст** («коли перепідключатися»).

**Вбудовані обробники й об'єкти** — знову найкращий запис. Можна писати найпростіше.

**Вади чистоти стають помітними.** Компонент, що «випадково» працював завдяки зайвим рендерам — читав змінну модуля, мутований об'єкт, `ref.current`, — перестане оновлюватися. Це не вада компілятора: раніше її приховували.

```jsx
import { compile } from "./compile.js";

const out = compile(`
const Clock = ({ user }) => {
  if (!user) return null;
  const rows = [];
  for (const item of user.items) rows.push(item.name);
  return <ul title={String(Date.now())}>{rows.join()}</ul>;
};
`);
console.log(out.match(/if \(.*\{/g).join("\n"));
console.log("computed once and kept forever:", out.match(/sentinel"\)\) \{\n.*/)[0].split("\n")[1].trim());
```

```text
if (!user) {
if ($[0] !== user.items) {
if ($[2] === Symbol.for("react.memo_cache_sentinel")) {
if ($[3] !== t3) {
computed once and kept forever: t1 = Date.now();
```

Кеш стоїть **після** раннього виходу, масив збирається цілим блоком, а `Date.now()`, що ні від чого не залежить, порахують один раз і не оновлять **ніколи**. Нечисте лишається нечистим — компілятор йому повірив.

## 9. Як уводити в живий проєкт

1. Спершу **лінтер** без компілятора. Кожне зауваження — місце, де компілятор спасує.
2. Увімкнути для однієї теки або в режимі `annotation`.
3. Порівняти Profiler до й після на трьох головних сценаріях, а не «на око».
4. Зламалося — `"use no memo"` на компонент і запис у список боргів: там порушено правило.
5. Ручні `useMemo` прибирати поступово, разом зі змінами, а не одним махом.

Очікування мають бути тверезими. Компілятор лікує **зайві рендери**. Повільну мережу, великий пакет коду, десять тисяч вузлів на сторінці й важку функцію при першому показі він не лікує.

## Ключовий приклад: рядок таблиці з обробником

`<Row item={item} onPick={() => pick(item.id)} />`, тисяча рядків, виділяють один.

**Спосіб 1 — руками:** `memo(Row)`, `useCallback`, передавати `id`, а не функцію.

**Спосіб 2 — структура:** вибраний `id` — в окремому контексті чи сховищі; рядок питає лише «чи я?».

**Спосіб 3 — компілятор.** Але функція в `map` — чи запам'ятає він її окремо для кожного рядка?

```jsx
import { compile } from "./compile.js";

const inMap = compile(`
const List = ({ items, pick, picked }) => <ul>{items.map((item) =>
  <Row key={item.id} item={item} active={item.id === picked} onPick={() => pick(item.id)} />)}</ul>;
`);
const extracted = compile(`
const Line = ({ item, pick, picked }) => <Row item={item} active={item.id === picked} onPick={() => pick(item.id)} />;
const List = ({ items, pick, picked }) => <ul>{items.map((item) => <Line key={item.id} item={item} pick={pick} picked={picked} />)}</ul>;
`);
console.log("inside map, conditions:", inMap.match(/if \(.*\{/g).join(" ; "));
console.log("separate component:", extracted.match(/const Line[\s\S]*?const List/)[0].match(/if \(.*\{/g).join(" ; "));
```

```text
inside map, conditions: if ($[0] !== items || $[1] !== pick || $[2] !== picked) { ; if ($[4] !== pick || $[5] !== picked) { ; if ($[7] !== t1) {
separate component: if ($[0] !== item.id || $[1] !== pick) { ; if ($[3] !== item || $[4] !== t1 || $[5] !== t2) {
```

Усередині `map` — один кеш на **весь** список: змінився `picked` — створять усі рядки. Окремий компонент має свої комірки на кожен рядок.

**Урок:** компілятор запам'ятовує в межах компонента, а не ітерації циклу. Рядок списку — окремий компонент, як і раніше.

## Кілька способів зрозуміти

- **Таблиця.** Клітинка перераховується, лише коли змінилися ті, на які вона посилається. Компілятор сам проводить стрілки залежностей.
- **Vue й Solid навпаки.** Там залежності відстежують під час **роботи** через сигнали; React — під час **збірки**, лишаючи звичайні функції й значення.

## Передбачте

1. Компонент читає `window.innerWidth` у рендері. Що зробить компілятор?

*Міркування:* запам'ятає: про глобальне він вважає, що воно стале. Ширина застигне. Раніше «працювало випадково».

2. `console.log` у тілі скомпільованого компонента?

*Міркування:* може друкуватися рідше: блок пропущено.

3. Бібліотека з `node_modules` — чи компілюється?

*Міркування:* зазвичай ні: автор мусить скомпілювати сам.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Плагін не перший | бачить уже перетворений код | першим |
| Вимкнути лінтер, бо «багато лаються» | компоненти мовчки пропущені | виправити |
| Мутувати після передачі: `items.push` | React бачить той самий об'єкт | нова копія |
| Чекати дива від компілятора | вузьке місце — дані чи DOM | виміряти |

## Шпаргалка

- `_c(n)` — комірки волокна; умова — на вхідні значення.
- Порушення правил → пропуск, не помилка.
- Рядок списку → окремий компонент.
- `"use memo"`, `"use no memo"`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому компілятор не обгортає `a + b`?

### Рівень 2. Прокрутіть у голові

**2.** Скільки комірок і від чого залежить умова?

```jsx
import { compile } from "./compile.js";

const out = compile(`const A = ({ user }) => <p>{user.name}</p>;`);
console.log(out.match(/_c\((\d+)\)/)[0], out.match(/if \(.*\{/g));
```

### Рівень 3. Написати

**3.** Відтворіть `_c` самі й перепишіть руками компонент `Price` із розділу 1.

### Рівень 4. Глибше

**4.** Чому компілятор не можна було зробити 2015 року?

### Відповіді

1. Порівняти дві залежності й прочитати комірку не дешевше за додавання, а тотожність числа — його значення: `memo` дитини й так спрацює.

2. `_c(2) [ 'if ($[0] !== user.name) {' ]`. Дві: залежність і результат. Лише `user.name`, а не весь `user`.

3. Один з розв'язків:

   ```jsx
   const empty = Symbol("empty");
   const useCells = (size) => useState(() => Array(size).fill(empty))[0];
   const elements = new Set();
   const Price = ({ value }) => {
     const $ = useCells(2);
     if ($[0] !== value) {
       $[0] = value;
       $[1] = <b>{value}</b>;
     }
     elements.add($[1]);
     return $[1];
   };
   await render(<Price value={1} />);
   await render(<Price value={1} />);
   await render(<Price value={2} />);
   console.log(elements.size, text());
   ```

   ```text
   2 2
   ```
   Масив мутують під час рендеру — те, що нам заборонено. Справжній `_c` обережніший: під час переходу працює з копією, щоб покинутий рендер не зіпсував поточного.

4. Він спирається на правила, яких тоді не було: функціональні компоненти з хуками, незмінність, чистий рендер. У класах стан — змінне поле `this`, і довести, що метод не змінює чогось, неможливо. Спершу мова компонентів стала придатною до аналізу, потім з'явився аналіз. Правила хуків виявилися не обмеженням, а контрактом для компілятора.
