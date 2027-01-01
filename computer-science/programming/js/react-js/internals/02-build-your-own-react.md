# React власноруч

Найкоротший шлях зрозуміти React — написати маленький. Тут — близько 150 рядків: елементи, волокна, робота шматками, порівняння за ключами, `useState`, `useEffect`. Решта нотаток показує, чим справжній відрізняється від цього.

Пов'язані нотатки: [01-react-internals-map.md](01-react-internals-map.md), [03-react-fiber-tree.md](03-react-fiber-tree.md), [01-rules-of-hooks.md](../hooks/01-rules-of-hooks.md), [[React зсередини — зміст]].

---

## 1. Наївно: рекурсія

```jsx
const h = (type, props, ...children) => ({ type, props: { ...props, children } });
const draw = (element, parent) => {
  if (typeof element !== "object") return parent.append(element);
  if (typeof element.type === "function") return draw(element.type(element.props), parent);
  const node = document.createElement(element.type);
  for (const [name, value] of Object.entries(element.props)) if (name !== "children") node[name] = value;
  for (const child of element.props.children) draw(child, node);
  parent.append(node);
};
const Hi = ({ name }) => h("p", { className: "hi" }, "Hi, ", h("b", null, name));
const box = document.createElement("div");
draw(h(Hi, { name: "Ann" }), box);
console.log(box.innerHTML);
```

```text
<p class="hi">Hi, <b>Ann</b></p>
```

Працює — і має три вади:

1. Кожне оновлення створює все заново: пропадають фокус, прокрутка, введене.
2. Рекурсію не спинити: велике дерево заморозить сторінку.
3. Стану ніде жити.

Ліки від усіх трьох — зберігати дерево **своїх** об'єктів і ходити ним циклом.

## 2. Уся бібліотека

`mini-react.js`

```js
export const h = (type, props, ...children) => ({
  type,
  props: {
    ...props,
    children: children
      .flat()
      .filter((child) => child != null && child !== false)
      .map((child) => (typeof child === "object" ? child : { type: "#text", props: { nodeValue: String(child), children: [] } })),
  },
});

let current = null;
let wip = null;
let next = null;
let removed = [];
let component = null;
let hookIndex = 0;
export const stats = { slices: 0, units: 0 };

export const render = (element, container) => start({ dom: container, props: { children: [element] } });

const start = ({ dom, props }) => {
  wip = { dom, props, hooks: [], alternate: current };
  next = wip;
  removed = [];
  request();
};

const channel = new MessageChannel();
let requested = false;
const request = () => {
  if (requested) return;
  requested = true;
  channel.port2.postMessage(null);
};
channel.port1.onmessage = () => {
  requested = false;
  stats.slices++;
  const deadline = performance.now() + 5;
  while (next && performance.now() < deadline) next = perform(next);
  if (next) request();
  else if (wip) commit();
};

const perform = (fiber) => {
  stats.units++;
  if (typeof fiber.type === "function") {
    component = fiber;
    hookIndex = 0;
    reconcile(fiber, [fiber.type(fiber.props)].flat().filter(Boolean));
    component = null;
  } else {
    fiber.dom ??= fiber.type === "#text" ? document.createTextNode("") : document.createElement(fiber.type);
    reconcile(fiber, fiber.props.children);
  }
  if (fiber.child) return fiber.child;
  for (let f = fiber; f; f = f.parent) if (f.sibling) return f.sibling;
  return null;
};

const reconcile = (parent, elements) => {
  const old = new Map();
  let index = 0;
  for (let f = parent.alternate?.child; f; f = f.sibling) old.set(f.props.key ?? index++, f);
  let previous = null;
  index = 0;
  for (const { type, props } of elements) {
    const key = props.key ?? index++;
    const was = old.get(key)?.type === type ? old.get(key) : null;
    if (was) old.delete(key);
    const fiber = { type, props, parent, hooks: [], alternate: was, dom: was?.dom ?? null };
    if (previous) previous.sibling = fiber;
    else parent.child = fiber;
    previous = fiber;
  }
  removed.push(...old.values());
};

const commit = () => {
  removed.forEach(remove);
  place(wip.child, wip.dom, wip.dom.firstChild);
  const effects = [];
  walk(wip, (fiber) => {
    for (const hook of fiber.hooks) {
      hook.queue?.splice(0, hook.done);
      if (hook.changed) effects.unshift(hook);
    }
    if (fiber.alternate) fiber.alternate.alternate = null;
  });
  current = wip;
  wip = null;
  setTimeout(() => {
    for (const hook of effects) hook.cell.cleanup?.();
    for (const hook of effects) {
      hook.cell.cleanup = hook.effect();
      hook.changed = false;
    }
  });
};

const walk = (fiber, visit) => {
  visit(fiber);
  for (let f = fiber.child; f; f = f.sibling) walk(f, visit);
};

const place = (first, parent, cursor) => {
  for (let f = first; f; f = f.sibling) {
    if (!f.dom) {
      cursor = place(f.child, parent, cursor);
      continue;
    }
    patch(f.dom, f.alternate?.props ?? {}, f.props);
    if (f.dom === cursor) cursor = cursor.nextSibling;
    else parent.insertBefore(f.dom, cursor);
    place(f.child, f.dom, f.dom.firstChild);
  }
  return cursor;
};

const patch = (dom, before, after) => {
  for (const name of Object.keys({ ...before, ...after })) {
    if (name === "children" || name === "key" || before[name] === after[name]) continue;
    if (name.startsWith("on")) {
      const event = name.slice(2).toLowerCase();
      if (before[name]) dom.removeEventListener(event, before[name]);
      if (after[name]) dom.addEventListener(event, after[name]);
    } else {
      dom[name] = after[name] ?? "";
    }
  }
};

const remove = (fiber) => {
  walk(fiber, (f) => f.hooks.forEach((hook) => hook.cell?.cleanup?.()));
  const nodes = (f) => (f.dom ? [f.dom] : childrenOf(f).flatMap(nodes));
  nodes(fiber).forEach((node) => node.remove());
};

const childrenOf = (fiber) => {
  const list = [];
  for (let f = fiber.child; f; f = f.sibling) list.push(f);
  return list;
};

export const useState = (initial) => {
  const old = component.alternate?.hooks[hookIndex++];
  const queue = old?.queue ?? [];
  const state = queue.reduce((s, action) => (typeof action === "function" ? action(s) : action), old ? old.state : initial);
  const set =
    old?.set ??
    ((action) => {
      queue.push(action);
      start(current);
    });
  component.hooks.push({ state, queue, done: queue.length, set });
  return [state, set];
};

export const useEffect = (effect, deps) => {
  const old = component.alternate?.hooks[hookIndex++];
  const changed = !old || !deps || deps.some((value, i) => !Object.is(value, old.deps[i]));
  component.hooks.push({ effect, deps, changed, cell: old?.cell ?? {} });
};
```

Читайте в такому порядку: `h` → `start` → цикл у `onmessage` → `perform` → `reconcile` → `commit`.

## 3. Запустити

```jsx
import { h, render, useState, useEffect } from "./mini-react.js";

const box = document.body.appendChild(document.createElement("div"));
const Clock = ({ n }) => {
  useEffect(() => {
    console.log("effect", n);
    return () => console.log("cleanup", n);
  }, [n]);
  return h("i", null, n);
};
const App = () => {
  const [n, setN] = useState(0);
  return h(
    "div",
    null,
    h("button", { onclick: () => { setN((x) => x + 1); setN((x) => x + 1); } }, "add"),
    n < 4 && h(Clock, { n }),
  );
};
render(h(App), box);
await sleep(40);
const button = box.querySelector("button");
for (let i = 0; i < 2; i++) {
  button.click();
  await sleep(40);
  console.log(box.innerHTML);
}
console.log("same button:", button === box.querySelector("button"));
```

```text
effect 0
cleanup 0
effect 2
<div><button>add</button><i>2</i></div>
cleanup 2
<div><button>add</button></div>
same button: true
```

Два `setN` — одна зміна на двійку. Кнопка та сама. Прибирання — і під час зміни, і під час зникнення.

## 4. Що робить кожна частина

**Волокно** — звичайний об'єкт із `child`, `sibling`, `parent`. Обхід — цикл: дитина, інакше сусід, інакше сусід батька. Тому роботу можна спинити між будь-якими двома волокнами: усе, що треба пам'ятати, — змінна `next`.

**`alternate`** — те саме місце в попередньому дереві. Звідти беруть вузол DOM і хуки.

**`reconcile`** — зіставити нові елементи зі старими волокнами. Той самий ключ і той самий тип — той самий екземпляр.

**`commit`** — єдине місце, що торкається екрана. Працює суцільно.

**Хуки** — масив на волокні й лічильник. Умовний хук зсунув би лічильник: ось звідки правила хуків.

## 5. Робота шматками

```jsx
import { h, render, stats } from "./mini-react.js";

const box = document.createElement("div");
const Row = ({ i }) => {
  const end = performance.now() + 1;
  while (performance.now() < end);
  return h("li", null, i);
};
let ticks = 0;
const timer = setInterval(() => ticks++, 4);
render(h("ul", null, Array.from({ length: 60 }, (_, i) => h(Row, { i }))), box);
while (!box.firstChild) await sleep(1);
clearInterval(timer);
console.log("rows:", box.querySelectorAll("li").length);
console.log("many slices:", stats.slices >= 8, "| timers ran in between:", ticks >= 4);
```

```text
rows: 60
many slices: true | timers ran in between: true
```

60 рядків по мілісекунді — 60 мс роботи. Вона розбита на шматки по 5 мс, і між ними працюють таймери, введення, анімація. А в DOM усе з'являється разом.

## 6. Чим справжній React відрізняється

| Тут | У React |
|---|---|
| кожне оновлення обходить усе дерево | пропускає гілки без змін: [03-react-fiber-tree.md](03-react-fiber-tree.md) |
| оновлення почало рендер із початку | пріоритети: [05-react-lanes.md](05-react-lanes.md) |
| нове волокно щоразу | пара волокон, що міняються ролями |
| порядок вузлів перевіряється під час фіксації | позначка «перемістити» з рендеру: [06-react-reconciliation.md](06-react-reconciliation.md) |
| обробник на кожному вузлі | один на корінь: [10-react-event-system.md](10-react-event-system.md) |
| немає меж помилок, контексту, `Suspense` | є |

## 7. Чому саме такі структури даних

Код вище короткий, бо структури вибрано вдало. Розгляньмо вибір, а не лише результат.

**Чому діти — зв'язний список (`child`, `sibling`), а не масив.** Обхід мусить уміти спинитися й продовжити. З масивом довелося б пам'ятати ще й індекс у кожному батькові, тобто знову тримати стек. У списку «де я» — це рівно один вказівник: поточне волокно. Звідси він веде і вниз, і вбік, і вгору.

**Чому потрібен `return`.** Закінчивши гілку, треба знати, куди повернутися. У рекурсії це робив стек викликів; тут — поле. Назва невипадкова: це «адреса повернення».

**Чому старе дерево не змінюється, а посилаються через `alternate`.** Доки новий варіант не готовий, на екрані живе старий, і обробники читають саме його. Якби ми правили волокно на місці, то клік посеред рендеру побачив би стан, якого ще немає на екрані.

**Чому хуки — масив за номером, а не словник за ім'ям.** Ім'я довелося б писати руками (`useState("count", 0)`), і два власні хуки з однаковим іменем зіткнулися б. Номер виклику дає кожному місцю в коді власну комірку задарма, а в обмін вимагає сталого порядку.

**Чому ефекти виконуються після змін DOM.** Ефект — «узгодь зовнішнє з тим, що на екрані». До змін на екрані ще старе.

Кожне з цих рішень можна замінити іншим, і тоді вийде інша бібліотека. Preact тримає дітей масивом і править дерево на місці — вона менша й у простих випадках швидша, але перервати рендер не може.

## 8. Вправа для розуміння: зламати навмисно

Найкраще правило видно, коли його порушити. Спробуйте у своєму екземплярі:

| Що змінити | Що зламається | Яке правило пояснює |
|---|---|---|
| виклик хука загорнути в `if` | стан переїде до сусіднього хука | порядок хуків |
| прибрати порівняння `type` | поле введення «успадкує» чужий DOM | тип — частина тотожності |
| виконувати ефекти до `commit` | ефект читатиме старий DOM | порядок фіксації |
| міняти DOM під час обходу | між шматками видно половину сторінки | дві фази |
| не зберігати `alternate` | стан губиться щорендеру | звідки береться пам'ять |

Якщо можете наперед сказати, що станеться в кожному рядку, — модель засвоєно. Якщо ні, поверніться до розділу, який її пояснює, і перевірте запуском.

## Ключовий приклад: зберегти введене

Поле вводу в списку, який переставляють.

**Спосіб 1 — намалювати заново** (`innerHTML`, розділ 1): текст зникне.

**Спосіб 2 — порівняти за місцем** (без ключа): вузли лишаться, але введене дістанеться сусідові.

**Спосіб 3 — за ключем:** вузол поїде разом зі своїм рядком.

```jsx
import { h, render } from "./mini-react.js";

const box = document.createElement("div");
const list = (names) => h("ul", null, names.map((name) => h("li", null, name, h("input"))));
render(list(["tea", "jam"]), box);
await sleep(30);
box.querySelector("input").value = "typed near tea";
render(list(["jam", "tea"]), box);
await sleep(30);
console.log([...box.querySelectorAll("li")].map((li) => `${li.textContent}: ${li.querySelector("input").value || "—"}`));
```

```text
["jam: typed near tea", "tea: —"]
```

І з ключем:

```jsx
import { h, render } from "./mini-react.js";

const box = document.createElement("div");
const list = (names) => h("ul", null, names.map((name) => h("li", { key: name }, name, h("input"))));
render(list(["tea", "jam"]), box);
await sleep(30);
box.querySelector("input").value = "typed near tea";
render(list(["jam", "tea"]), box);
await sleep(30);
console.log([...box.querySelectorAll("li")].map((li) => `${li.textContent}: ${li.querySelector("input").value || "—"}`));
```

```text
["jam: —", "tea: typed near tea"]
```

**Урок:** ключ відповідає на питання «хто це», і все інше — наслідки.

## Кілька способів зрозуміти

- **Чернетка й чистовик.** Чернетку пишуть уривками, чистовик міняють за одну мить.
- **Генератор.** Якби рендер був `function*` і робив `yield` після кожного вузла, вийшло б те саме. Волокна — це стек викликів, переписаний у купу, щоб його можна було відкласти.
- **Інвентаризація.** Є список того, що має бути, й список того, що є. Робота — різниця.

## Передбачте

1. Що станеться, якщо викликати `useState` в `onclick` нашої бібліотеки?

*Міркування:* `component` — `null`: помилка читання `alternate`. Це і є «Invalid hook call».

2. Оновлення прийшло посеред рендеру. Що з наполовину готовим деревом?

*Міркування:* `start` починає нове; старе просто забуто. Черга ціла: її чистить лише `commit`.

3. Чому `done`, а не просто `queue.length = 0` під час рендеру?

*Міркування:* рендер можуть кинути, і оновлення пропало б.

## Типові помилки

| Помилка в саморобному React | Наслідок | Як у нас |
|---|---|---|
| міняти DOM під час рендеру | напівготовий екран | лише в `commit` |
| чистити чергу в рендері | загублені оновлення | після фіксації |
| новий `set` щоразу | зайві ефекти | зберігаємо перший |
| не рвати `alternate` старого дерева | пам'ять росте з кожним рендером | `alternate.alternate = null` |

## Шпаргалка

- `perform(fiber)` → наступне волокно. Цикл, не рекурсія.
- Дитина → сусід → сусід батька.
- Ключ + тип = той самий екземпляр.
- Черга → стан у рендері; чистка — у фіксації.

## Задачі для закріплення

### Рівень 1. Зрозуміти

**1.** Яка змінна у `mini-react.js` робить можливою паузу?

### Рівень 2. Додати

**2.** Додайте `useRef` і `useMemo` через наявне.

**3.** Додайте `useReducer`.

### Рівень 3. Змінити

**4.** Зробіть контекст: `createContext`, `Provider`, `useContext`, — не змінюючи бібліотеки.

### Рівень 4. Глибше

**5.** Чому волокна — зв'язний список, а не масив дітей?

### Відповіді

1. `next`: наступне волокно. Стек викликів між шматками порожній.

2. Один з розв'язків:

   ```jsx
   import { h, render, useState } from "./mini-react.js";

   const useRef = (initial) => useState({ current: initial })[0];
   const useMemo = (compute, deps) => {
     const box = useRef(null);
     if (!box.current || deps.some((value, i) => !Object.is(value, box.current.deps[i]))) box.current = { value: compute(), deps };
     return box.current.value;
   };
   let computed = 0;
   const App = () => {
     const [n, setN] = useState(0);
     const renders = useRef(0);
     renders.current++;
     const half = useMemo(() => (computed++, Math.floor(n / 2)), [Math.floor(n / 2)]);
     return h("button", { onclick: () => setN(n + 1) }, `n=${n} half=${half} renders=${renders.current}`);
   };
   const box = document.createElement("div");
   render(h(App), box);
   await sleep(30);
   for (let i = 0; i < 3; i++) {
     box.firstChild.click();
     await sleep(30);
   }
   console.log(box.textContent, "| computed:", computed);
   ```

   ```text
   n=3 half=1 renders=4 | computed: 2
   ```
   `useRef` — це `useState`, якому ніколи не кажуть змінитися.

3. Один з розв'язків:

   ```jsx
   import { h, render, useState } from "./mini-react.js";

   const useReducer = (reducer, initial) => {
     const [state, set] = useState(initial);
     return [state, (action) => set((s) => reducer(s, action))];
   };
   const App = () => {
     const [n, send] = useReducer((s, a) => (a === "double" ? s * 2 : s + 1), 1);
     return h("button", { onclick: () => { send("add"); send("double"); } }, n);
   };
   const box = document.createElement("div");
   render(h(App), box);
   await sleep(30);
   box.firstChild.click();
   await sleep(30);
   console.log(box.textContent);
   ```

   ```text
   4
   ```
   У справжньому React навпаки: `useState` побудовано на `useReducer`.

4. Один з розв'язків:

   ```jsx
   import { h, render } from "./mini-react.js";

   const createContext = (initial) => {
     const context = { value: initial };
     context.Provider = ({ value, children }) => {
       context.value = value;
       return children;
     };
     return context;
   };
   const Theme = createContext("light");
   const Label = () => h("i", null, Theme.value);
   const box = document.createElement("div");
   render(h("div", null, h(Label), h(Theme.Provider, { value: "dark" }, h(Label)), h(Label)), box);
   await sleep(30);
   console.log([...box.querySelectorAll("i")].map((i) => i.textContent));
   ```

   ```text
   ["light", "dark", "dark"]
   ```
   Майже: третій `Label` стоїть **поза** `Provider`, а бачить `dark`. Значення треба повертати, коли вийшли з гілки. React тримає для цього стек: `pushProvider` у `beginWork`, `popProvider` у `completeWork`. Ось навіщо рендеру дві половини.

5. Щоб спинитися й продовжити, досить одного вказівника; до наступного — один крок від поточного, без пошуку «який я за ліком у батька». І додати чи пропустити гілку можна, не чіпаючи решти. Масив довелося б супроводжувати стеком індексів — тобто власним стеком викликів.
