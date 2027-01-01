# Власний рендерер

React малює в DOM, у нативні екрани, у PDF, у термінал, у тривимірну сцену. Узгоджувач скрізь той самий; відрізняється невеликий набір функцій: «створи вузол», «додай дитину», «зміни пропси». Напишемо їх — і матимемо React для чого завгодно.

Пов'язані нотатки: [01-react-internals-map.md](01-react-internals-map.md), [08-react-commit-phase.md](08-react-commit-phase.md), [[React зсередини — зміст]].

---

## 1. Хто що робить

| Рендерер | Вузол господаря |
|---|---|
| `react-dom` | елемент DOM |
| React Native | нативний вигляд |
| `react-three-fiber` | об'єкт Three.js |
| Ink | прямокутник у терміналі |
| `@react-pdf/renderer` | блок сторінки |
| React Email | той самий `react-dom/server` із листовими тегами |

Пакет `react-reconciler` приймає **опис господаря** (host config). Він не стабільний: між версіями React міняються назви й набір функцій.

## 2. Найменший господар

Малюємо в звичайні об'єкти JavaScript:

`host.js`

```js
import createReconciler from "react-reconciler";
import { DefaultEventPriority, NoEventPriority } from "react-reconciler/constants.js";
import { createContext } from "react";

export const log = [];
let priority = NoEventPriority;
const nothing = () => {};
const remove = (parent, child) => parent.children.splice(parent.children.indexOf(child), 1);
const put = (parent, child, before) => {
  if (parent.children.includes(child)) remove(parent, child);
  parent.children.splice(before ? parent.children.indexOf(before) : parent.children.length, 0, child);
};

const reconciler = createReconciler({
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: true,
  supportsMicrotasks: true,
  scheduleMicrotask: queueMicrotask,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  noTimeout: -1,

  getRootHostContext: () => ({}),
  getChildHostContext: (context) => context,
  getPublicInstance: (node) => node,

  createInstance: (type, { children, ...props }) => (log.push(`create ${type}`), { type, props, children: [] }),
  createTextInstance: (text) => (log.push(`create "${text}"`), { type: "#text", text }),
  appendInitialChild: (parent, child) => parent.children.push(child),
  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,

  prepareForCommit: () => null,
  resetAfterCommit: (container) => container.onCommit?.(),
  clearContainer: (container) => void (container.children.length = 0),

  appendChild: (parent, child) => (log.push("append"), put(parent, child)),
  appendChildToContainer: (container, child) => (log.push("append to root"), put(container, child)),
  insertBefore: (parent, child, before) => (log.push("insert before"), put(parent, child, before)),
  insertInContainerBefore: put,
  removeChild: (parent, child) => (log.push("remove"), remove(parent, child)),
  removeChildFromContainer: remove,
  commitUpdate: (node, type, before, { children, ...props }) => (log.push(`update ${type}`), void (node.props = props)),
  commitTextUpdate: (node, before, text) => (log.push(`text "${before}" → "${text}"`), void (node.text = text)),

  hideInstance: (node) => void (node.hidden = true),
  unhideInstance: (node) => void (node.hidden = false),
  hideTextInstance: (node) => void (node.hidden = true),
  unhideTextInstance: (node) => void (node.hidden = false),

  setCurrentUpdatePriority: (next) => void (priority = next),
  getCurrentUpdatePriority: () => priority,
  resolveUpdatePriority: () => priority || DefaultEventPriority,
  shouldAttemptEagerTransition: () => false,
  trackSchedulerEvent: nothing,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  detachDeletedInstance: nothing,
  preparePortalMount: nothing,
  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur: nothing,
  afterActiveInstanceBlur: nothing,
  prepareScopeUpdate: nothing,
  getInstanceFromScope: () => null,
  requestPostPaintCallback: nothing,
  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => null,
  suspendInstance: nothing,
  waitForCommitToBeReady: () => null,
  getSuspendedCommitReason: () => null,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null),
  resetFormInstance: nothing,
});

export const createRoot = (onCommit) => {
  const container = { type: "root", children: [], onCommit };
  const fail = (error) => console.error(error.message);
  const root = reconciler.createContainer(container, 1, null, false, null, "", fail, fail, fail, nothing);
  return {
    container,
    render: (element) => {
      reconciler.updateContainerSync(element, root, null);
      reconciler.flushSyncWork();
      reconciler.flushPassiveEffects();
    },
  };
};
```

Більшість рядків — порожні відповіді на «чи вмієш ти?». Суть — десяток функцій посередині.

```jsx
import { createRoot, log } from "./host.js";

const List = ({ items }) => <list size={items.length}>{items.map((item) => <row key={item}>{item}</row>)}</list>;
const root = createRoot();
root.render(<List items={["tea", "jam"]} />);
console.log(log.splice(0).join(", "));
root.render(<List items={["jam", "ice", "tea"]} />);
console.log(log.splice(0).join(", "));
root.render(<List items={["jam", "ice", "tea"]} />);
console.log(log.length, "operations for the same list");
console.log(JSON.stringify(root.container.children[0].children.map((row) => row.children[0].text)));
```

```text
create "tea", create row, create "jam", create row, create list, append to root
create "ice", create row, update row, append, append, update row, update list
4 operations for the same list
["jam","ice","tea"]
```

Кожна операція — те, що узгоджувач вирішив сам: що створити, де вставити, що не чіпати. `<list>` і `<row>` — наші власні теги: господар сам вирішує, що вони означають.

Третій `render` цікавий: нічого не змінилося, а оновлень — чотири. Елементи створено наново, тож об'єкти пропсів інші, і узгоджувач чесно каже господареві: «перевір». **Що саме** відрізняється, порівнює вже господар: `react-dom` у `commitUpdate` іде пропс за пропсом і чіпає лише інші. Наш просто замінює.

## 3. Малюємо в термінал

Дерево об'єктів → рядки. Розкладка: `box` — рамка, `row` — в рядок, решта — в стовпець.

`terminal.js`

```js
import { createRoot } from "./host.js";

const beside = (blocks) => {
  const height = Math.max(0, ...blocks.map((block) => block.length));
  return Array.from({ length: height }, (_, i) => blocks.map((block) => (block[i] ?? "").padEnd(block[0]?.length ?? 0)).join(" "));
};

const draw = (node) => {
  if (node.hidden) return [];
  if (node.type === "#text") return [node.text];
  const blocks = node.children.map(draw);
  if (node.type === "row") return beside(blocks);
  if (node.type === "line") return [blocks.flat().join("")];
  const lines = blocks.flat();
  if (node.type !== "box") return lines;
  const width = Math.max(...lines.map((line) => line.length));
  return [`┌${"─".repeat(width)}┐`, ...lines.map((line) => `│${line.padEnd(width)}│`), `└${"─".repeat(width)}┘`];
};

export const renderToTerminal = (element, write = console.log) => {
  const root = createRoot(() => write(root.container.children.flatMap(draw).join("\n")));
  root.render(element);
  return root;
};
```

```jsx
import { useEffect, useState } from "react";
import { renderToTerminal } from "./terminal.js";

const Bar = ({ value }) => <line>{"█".repeat(value)}{"░".repeat(10 - value)}</line>;
const Download = ({ name, speed }) => {
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (done >= 10) return;
    const timer = setTimeout(() => setDone(Math.min(10, done + speed)), 20);
    return () => clearTimeout(timer);
  }, [done]);
  return <box><line>{name}</line><Bar value={done} /></box>;
};
const frames = [];
renderToTerminal(<row><Download name="tea.zip" speed={5} /><Download name="jam.zip" speed={10} /></row>, (frame) => frames.push(frame));
await new Promise((done) => setTimeout(done, 200));
console.log(frames[0]);
console.log(frames.at(-1));
```

```text
┌──────────┐ ┌──────────┐
│tea.zip   │ │jam.zip   │
│░░░░░░░░░░│ │░░░░░░░░░░│
└──────────┘ └──────────┘
┌──────────┐ ┌──────────┐
│tea.zip   │ │jam.zip   │
│██████████│ │██████████│
└──────────┘ └──────────┘
```

Стан, ефекти, компоненти — усе працює, хоча браузера немає. Саме так влаштовано Ink, на якому пишуть інструменти командного рядка.

## 4. Контекст господаря

`getChildHostContext` передає вниз те, що залежить від місця: у `react-dom` це простір імен SVG чи MathML (тому `<a>` всередині `<svg>` — інший елемент). У нашому терміналі так можна було б заборонити `box` усередині `line`.

## 5. Дві моделі змін

- **Мутація** (`supportsMutation`): міняти вузли на місці. DOM, Three.js.
- **Стійка** (`supportsPersistence`): щоразу клонувати змінену гілку й підмінити корінь. React Native (Fabric): незмінне дерево можна читати з іншого потоку.

## 6. Події, `ref`, вихід назовні

- `getPublicInstance` — що потрапить у `ref`. React Native ховає тут внутрішнє.
- Події — справа господаря: узгоджувач про них не знає, лише просить пріоритет (`resolveUpdatePriority`).
- Портал — `createPortal(children, otherContainer)`: два контейнери одного господаря. Два **різні** рендерери разом поєднують окремим коренем усередині ефекту: контекст тоді не проходить сам.

## 7. Як узгоджувач розмовляє з господарем

Корисно побачити розмову в часі. Для зміни одного списку вона виглядає так:

```text
рендер     resolveUpdatePriority()        «наскільки це терміново?»
           createTextInstance("ice")      «зроби текст, але не показуй»
           createInstance("row")          «зроби рядок»
           appendInitialChild(row, text)  «збери, поки ніхто не бачить»
─────────────────────────────────────────  звідси назад не можна
фіксація   prepareForCommit()             «запам'ятай фокус і виділення»
           insertBefore(list, row, tea)   «вставляй»
           commitUpdate(list, …)          «онови пропси»
           resetAfterCommit()             «поверни фокус; кадр готовий»
```

Риска — та сама межа між фазами, що й усюди в курсі. Господар бачить її прямо: методи зі словом `commit`, `append…`, `insert…`, `remove…` міняють видиме; методи `create…` — лише готують.

`react-dom` у `prepareForCommit` справді запам'ятовує виділений текст і фокус, а ще вимикає події: зміни DOM під час фіксації не повинні запускати ваші обробники `blur`.

## 8. Чому пропси порівнює господар

Узгоджувач не знає, що означає пропс. Для DOM `style={{ color: "red" }}` щоразу новий об'єкт, але сенс той самий; для тривимірної сцени `position={[0, 1, 0]}` — теж новий масив. Лише господар знає, як порівняти й що робити з різницею: `react-dom` іде по ключах стилю, `react-three-fiber` викликає `position.set(0, 1, 0)` на наявному об'єкті.

Звідси відмінність у звичках. У DOM новий об'єкт `style` майже безплатний. У тривимірній сцені `args={[1, 1]}` — аргументи **конструктора**, і новий масив може означати «створи геометрію наново». Читаючи документацію незвичного рендерера, шукайте насамперед: що він вважає зміною, а що — заміною.

## 9. Коли воно того варте

Ознаки, що рендерер окупиться:

- предметна область — **дерево**, що довго живе й міняється частинами (сцена, документ, інтерфейс термінала, карта з шарами);
- у неї є власні вузли з методами «додати», «прибрати», «змінити»;
- поверх неї хочуть писати компоненти зі станом і повторно їх уживати.

Ознаки, що ні: результат будують раз і віддають (тоді досить функції, що обходить елементи); предмет — **потік** кадрів, де міняється все (тоді `requestAnimationFrame` і без React); потрібна лише обгортка над однією бібліотекою (тоді ефект із `ref`).

Поміж ними — середній шлях: компоненти, що самі нічого не малюють, а в ефектах викликають бібліотеку. Так зроблено більшість обгорток над картами. Порядок дітей там утримати складніше, зате не треба стежити за внутрішнім API узгоджувача.

## Ключовий приклад: малюнок на `canvas` із React

**Спосіб 1 — ефект, що перемальовує все.** Один компонент, `useEffect(draw)`. Просто; компонентів усередині малюнка немає.

**Спосіб 2 — компоненти реєструються в контексті:** кожен `<Circle>` в ефекті додає себе до списку. Порядок важко втримати.

**Спосіб 3 — рендерер.** `<circle>` — вузол; порядок, ключі, умови — дарма.

```jsx
import { useState } from "react";
import { createRoot } from "./host.js";

const commands = [];
const paint = (node, x = 0, y = 0) => {
  const { x: dx = 0, y: dy = 0, r } = node.props ?? {};
  if (node.type === "circle") commands.push(`arc(${x + dx}, ${y + dy}, ${r})`);
  node.children?.forEach((child) => paint(child, x + dx, y + dy));
};
const Eye = ({ x }) => <group x={x} y={-10}><circle r={5} /><circle r={2} /></group>;
const Face = ({ wink }) => (
  <group x={100} y={100}>
    <circle r={40} />
    <Eye x={-15} />
    {!wink && <Eye x={15} />}
  </group>
);
const root = createRoot(() => {
  commands.length = 0;
  root.container.children.forEach((node) => paint(node));
});
root.render(<Face />);
console.log(commands.join("\n"));
root.render(<Face wink />);
console.log("after wink:", commands.length);
```

```text
arc(100, 100, 40)
arc(85, 90, 5)
arc(85, 90, 2)
arc(115, 90, 5)
arc(115, 90, 2)
after wink: 3
```

**Урок:** якщо в предметі є дерево зі станом — рендерер окупиться. Якщо малюнок один — вистачить ефекту.

## Кілька способів зрозуміти

- **Режисер і сцена.** Режисер каже: «стілець ліворуч, світло вимкнути». Театр, кіно чи ляльки — виконавці різні, вказівки ті самі.
- **Драйвер принтера.** Програма друкує «сторінку»; драйвер знає про голки чи лазер.

## Передбачте

1. Чи працюватиме `useState` без `react-dom`?

*Міркування:* так: диспетчера ставить узгоджувач.

2. Що буде з `<div>` у нашому терміналі?

*Міркування:* звичайний вузол із типом `div`: намалюється стовпцем. Перевірка тегів — справа господаря.

3. Забули `insertBefore`. Коли помітимо?

*Міркування:* лише коли вставлять у середину або переставлять.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `react-reconciler` не тієї версії | дивні збої під час роботи | пара, що відповідає `react` |
| Не прибрати вузол зі старого місця у `insertBefore` | подвоєння | спершу вилучити |
| Малювати в `commitUpdate` | десятки перемальовувань | раз у `resetAfterCommit` |
| Робити видиме в `createInstance` | сліди покинутих рендерів | лише у фіксації |

## Шпаргалка

- `createInstance`, `appendInitialChild` — у рендері; решта — у фіксації.
- `resetAfterCommit` — намалювати кадр.
- Пріоритет питають у господаря.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `createInstance` не повинен друкувати на екран?

### Рівень 2. Прокрутіть у голові

**2.** Які операції дасть перестановка `a b c` → `c a b`?

```jsx
import { createRoot, log } from "./host.js";

const draw = (keys) => <list>{[...keys].map((key) => <item key={key} />)}</list>;
const root = createRoot();
root.render(draw("abc"));
log.length = 0;
root.render(draw("cab"));
console.log(log.filter((entry) => !entry.startsWith("update")));
```

### Рівень 3. Написати

**3.** Рендерер у рядок HTML через наш `host.js`.

**4.** Тестовий помічник: знайти вузли за типом і «натиснути».

### Рівень 4. Глибше

**5.** Чим малювати інтерфейс у DOM через `react-dom` краще, ніж через свій «DOM-рендерер на 100 рядків»?

### Відповіді

1. Він працює під час рендеру, який можуть кинути. Вузол створять, а показувати його не доведеться.

2. `[ 'append', 'append' ]`. `c` стоїть, `a` і `b` переїжджають у кінець.

3. Один з розв'язків:

   ```jsx
   import { createRoot } from "./host.js";

   const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
   const toHtml = (node) => {
     if (node.type === "#text") return escape(node.text);
     const attributes = Object.entries(node.props).map(([name, value]) => ` ${name}="${escape(String(value))}"`).join("");
     return `<${node.type}${attributes}>${node.children.map(toHtml).join("")}</${node.type}>`;
   };
   const root = createRoot();
   root.render(<p title={'a "b"'}>1 {"<"} 2</p>);
   console.log(root.container.children.map(toHtml).join(""));
   ```

   ```text
   <p title="a &quot;b&quot;">1 &lt; 2</p>
   ```
   На відміну від `renderToString`, тут повний React: стан і ефекти виконалися.

4. Один з розв'язків:

   ```jsx
   import { useState } from "react";
   import { createRoot } from "./host.js";

   const findAll = (node, type) => [...(node.type === type ? [node] : []), ...(node.children ?? []).flatMap((child) => findAll(child, type))];
   const textOf = (node) => node.text ?? node.children.map(textOf).join("");
   const Counter = () => {
     const [n, setN] = useState(0);
     return <button press={() => setN(n + 1)}>{n}</button>;
   };
   const root = createRoot();
   root.render(<Counter />);
   const [button] = findAll(root.container, "button");
   button.props.press();
   await new Promise((done) => setTimeout(done, 10));
   button.props.press();
   await new Promise((done) => setTimeout(done, 10));
   console.log(textOf(button));
   ```

   ```text
   2
   ```
   Після першого натискання `commitUpdate` поклав нову функцію — інакше друге теж дало б 1.

5. Різницею, яку видно не одразу: простори імен, `select` і `textarea`, керовані поля, гідратація, потік, стилі з пріоритетом, `dangerouslySetInnerHTML`, портали й події, сотні особливостей атрибутів. Узгоджувач — найскладніша, але не найбільша частина: решта — знання про господаря.
