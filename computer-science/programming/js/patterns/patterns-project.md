# Проєкт — редактор схем на патернах

Дошка, на якій малюють прямокутники, групують їх, пересувають, скасовують помилки, зберігають і вивантажують у SVG. Таку програму патерни з книги описували ще 1994 року, і досі це найкраще місце побачити їх **разом**: тут кожен з'являється не тому, що його вивчають, а тому, що без нього наступний крок був би болючим. Ми будуємо ядро без екрана — його можна запустити в Node і перевірити цілком.

Пов'язані нотатки: [command](command.md), [composite](composite.md), [state](state.md), [visitor](visitor.md), [observer](observer.md), [plugin](plugin.md), [choosing patterns](choosing-patterns.md), [[02 Незмінні дані й лінзи]], [[Патерни — зміст]].

---

## 1. Що треба зробити й що з цього випливає

Вимоги й сили, які вони створюють:

| Вимога | Сила | Рішення |
|---|---|---|
| групи з груп | частина й ціле однакові | дерево (composite) |
| скасувати й повторити | дію треба зберігати | команди зі зворотною дією |
| перетягування мишею | той самий рух миші означає різне | автомат (state) |
| SVG, розміри, пошук | операцій більшає, видів мало | функції над деревом (visitor) |
| екран і панель дивляться на те саме | хто дивиться — невідомо | сховище зі сповіщенням (observer) |
| нові фігури від інших | види додають сторонні | реєстр видів (plugin, factory) |

Головне рішення прийнято ще до патернів: документ — **незмінні дані**. Зміна дає новий документ, старий лишається цілим. Завдяки цьому скасування, порівняння й збереження виходять майже задарма.

## 2. Документ: дерево з даних

Вузол — фігура або група. Група має `children`, решта — ні. Дерево змінюють трьома функціями, кожна повертає нове, не чіпаючи старого:

```js
const mapNode = (node, id, f) => {
  if (node.id === id) return f(node);
  if (!node.children) return node;
  const children = node.children.map((c) => mapNode(c, id, f));
  return children.every((c, i) => c === node.children[i]) ? node : { ...node, children };
};
const findNode = (node, id) =>
  node.id === id
    ? node
    : (node.children ?? []).reduce((found, c) => found ?? findNode(c, id), null);
const parentOf = (node, id) =>
  (node.children ?? []).reduce((found, c) => found ?? (c.id === id ? node : parentOf(c, id)), null);
const need = (root, id) =>
  findNode(root, id) ??
  (() => {
    throw new Error(`no node "${id}"`);
  })();

const insert = (root, parentId, node, index = Infinity) => {
  if (findNode(root, node.id)) throw new Error(`"${node.id}" already exists`);
  if (!need(root, parentId).children) throw new Error(`"${parentId}" is not a group`);
  return mapNode(root, parentId, (p) => ({ ...p, children: p.children.toSpliced(index, 0, node) }));
};
const remove = (root, id) => {
  const parent = parentOf(root, id);
  if (!parent) throw new Error(`cannot remove "${id}"`);
  return mapNode(root, parent.id, (p) => ({
    ...p,
    children: p.children.filter((c) => c.id !== id),
  }));
};
const emptyDoc = () => ({ id: "root", type: "group", x: 0, y: 0, children: [] });
```

```js
const rect = (id, x) => ({ id, type: "rect", x, y: 0, w: 10, h: 10 });
let doc = emptyDoc();
doc = insert(doc, "root", { id: "g1", type: "group", x: 0, y: 0, children: [] });
doc = insert(doc, "root", { id: "g2", type: "group", x: 0, y: 0, children: [rect("b", 50)] });
const next = insert(doc, "g1", rect("a", 5));
console.log(findNode(next, "a").x, findNode(doc, "a"), next.children[1] === doc.children[1]);
```

```text
5 null true
```

Остання правда — найцінніша: група `g2` не змінилася, тож це **той самий об'єкт**. Екран порівняє посилання й не перемальовуватиме її. `mapNode` спеціально повертає старий вузол, якщо серед дітей нічого не змінилося.

## 3. Команди: зміна, яку можна повернути

Кожну дію подамо даними, а таблиця каже, як її виконати **і як скасувати**. Скасування — теж команда, обчислена з документа **до** зміни:

```js
const handlers = {
  add: {
    run: (doc, { parent, node, index }) => insert(doc, parent, node, index),
    inverse: (doc, { node }) => ({ type: "remove", id: node.id }),
  },
  remove: {
    run: (doc, { id }) => remove(doc, id),
    inverse: (doc, { id }) => {
      const p = parentOf(doc, id);
      return {
        type: "add",
        parent: p.id,
        node: findNode(doc, id),
        index: p.children.findIndex((c) => c.id === id),
      };
    },
  },
  set: {
    run: (doc, { id, patch }) => {
      need(doc, id);
      return mapNode(doc, id, (n) => ({ ...n, ...patch }));
    },
    inverse: (doc, { id, patch }) => {
      const n = need(doc, id);
      return {
        type: "set",
        id,
        patch: Object.fromEntries(Object.keys(patch).map((k) => [k, n[k]])),
      };
    },
  },
  batch: {
    run: (doc, { commands }) => commands.reduce(execute, doc),
    inverse: (doc, { commands }) => {
      const back = [];
      commands.reduce((d, c) => {
        const after = execute(d, c);
        back.unshift(handlers[c.type].inverse(d, c));
        return after;
      }, doc);
      return { type: "batch", commands: back };
    },
  },
};
const execute = (doc, command) => {
  const handler = Object.hasOwn(handlers, command.type) ? handlers[command.type] : null;
  if (!handler) throw new Error(`unknown command "${command.type}"`);
  return handler.run(doc, command);
};
const inverse = (doc, command) => handlers[command.type].inverse(doc, command);
```

```js
const rect = (id, x) => ({ id, type: "rect", x, y: 0, w: 10, h: 10 });
const doc = { ...emptyDoc(), children: [rect("a", 0), rect("b", 20), rect("c", 40)] };
const group = {
  type: "batch",
  commands: [
    { type: "add", parent: "root", node: { id: "g", type: "group", x: 0, y: 0, children: [] } },
    ...["a", "b"].flatMap((id) => [
      { type: "remove", id },
      { type: "add", parent: "g", node: findNode(doc, id) },
    ]),
  ],
};
const grouped = execute(doc, group);
const back = execute(grouped, inverse(doc, group));
console.log(
  grouped.children.map((c) => c.id),
  findNode(grouped, "g").children.map((c) => c.id),
);
console.log(
  back.children.map((c) => c.id),
  JSON.stringify(back) === JSON.stringify(doc),
);
```

```text
[ 'c', 'g' ] [ 'a', 'b' ]
[ 'a', 'b', 'c' ] true
```

Чому не зберігати просто старі документи, якщо вони незмінні? Можна, і для однієї людини це навіть простіше ([memento](memento.md)). Команди дають більше: підпис в історії («пересунути»), злиття дрібних рухів, надсилання іншим учасникам. Тут ми беремо команди, а незмінність лишаємо як страховку: упала третя команда з пачки — документ не зіпсовано, бо старий цілий.

Дві деталі, на яких ламаються всі перші версії. `remove` мусить пам'ятати **місце**, інакше фігура повернеться на верх стосу. А зворотні команди пачки йдуть **у зворотному порядку**, і кожну обчислено зі свого проміжного стану.

## 4. Сховище з історією

Сховище з'єднує все: виконує, пам'ятає, сповіщає.

```js
const createStore = (
  initial,
  {
    limit = 100,
    onError = (e) =>
      queueMicrotask(() => {
        throw e;
      }),
  } = {},
) => {
  let doc = initial;
  let past = [];
  let future = [];
  const listeners = new Set();
  const publish = (next) => {
    if (next === doc) return;
    doc = next;
    for (const f of [...listeners])
      try {
        f(doc);
      } catch (e) {
        onError(e);
      }
  };
  return {
    get: () => doc,
    subscribe(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    dispatch(command, { label = command.type, merge = null } = {}) {
      const back = inverse(doc, command);
      const next = execute(doc, command);
      const last = past.at(-1);
      if (merge && last?.merge === merge && !future.length)
        past = [
          ...past.slice(0, -1),
          { ...last, redo: { type: "batch", commands: [last.redo, command] } },
        ];
      else past = [...past, { label, merge, redo: command, undo: back }].slice(-limit);
      future = [];
      publish(next);
    },
    undo() {
      const step = past.at(-1);
      if (!step) return false;
      past = past.slice(0, -1);
      future = [step, ...future];
      publish(execute(doc, step.undo));
      return true;
    },
    redo() {
      const step = future[0];
      if (!step) return false;
      future = future.slice(1);
      past = [...past, step];
      publish(execute(doc, step.redo));
      return true;
    },
    history: () => past.map((s) => s.label),
  };
};
```

```js
const store = createStore(emptyDoc());
let paints = 0;
store.subscribe(() => paints++);
store.dispatch(
  { type: "add", parent: "root", node: { id: "a", type: "rect", x: 0, y: 0, w: 10, h: 10 } },
  { label: "draw" },
);
for (const x of [1, 2, 3, 40])
  store.dispatch({ type: "set", id: "a", patch: { x } }, { label: "move", merge: "drag-1" });
console.log(store.history(), paints);
store.undo();
console.log(findNode(store.get(), "a").x);
store.redo();
console.log(findNode(store.get(), "a").x);
store.undo();
store.dispatch({ type: "set", id: "a", patch: { x: 7 } }, { label: "type x" });
console.log(store.redo(), store.history());
```

```text
[ 'draw', 'move' ] 5
0
40
false [ 'draw', 'type x' ]
```

Чотири дрібні рухи стали **одним** кроком історії: зворотна дія лишилася від першого, а повторна складається з усіх. Людина натискає «скасувати» раз — і фігура повертається туди, звідки її взяли. А нова дія після скасування стирає майбутнє: інакше «повторити» застосувало б зміни до іншого документа.

Порядок рядків у `dispatch` теж не випадковий. Спершу все, що може впасти (`inverse`, `execute`), потім зміна стану. Помилка не лишить половини.

## 5. Операції над деревом

Види фігур живуть у реєстрі, де кожен уміє дві речі: сказати свої межі й намалювати себе. Групу ядро обробляє саме, бо групування — його справа:

```js
const escape = (v) =>
  String(v).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const createShapes = () => {
  const kinds = new Map();
  const kindOf = (node) =>
    kinds.get(node.type) ?? {
      bounds: (n) => ({ w: n.w ?? 0, h: n.h ?? 0 }),
      svg: (n, tag) => tag("rect", { width: n.w ?? 0, height: n.h ?? 0, class: "unknown" }),
    };
  const tag = (name, attrs, body = "") =>
    `<${name}${Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${escape(v)}"`)
      .join("")}>${body}</${name}>`;
  const bounds = (node) => {
    if (!node.children) return { x: node.x, y: node.y, ...kindOf(node).bounds(node) };
    if (!node.children.length) return null;
    const boxes = node.children.map(bounds).filter(Boolean);
    if (!boxes.length) return null;
    const [x, y] = ["x", "y"].map((k) => Math.min(...boxes.map((b) => b[k])));
    return {
      x: node.x + x,
      y: node.y + y,
      w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
      h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
    };
  };
  const svg = (node) =>
    tag(
      "g",
      { transform: `translate(${node.x} ${node.y})` },
      node.children ? node.children.map(svg).join("") : kindOf(node).svg(node, tag, escape),
    );
  const hit = (node, x, y) => {
    const box = bounds(node);
    if (!box) return null;
    if (!node.children)
      return x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h ? [node.id] : null;
    for (const child of node.children.toReversed()) {
      const path = hit(child, x - node.x, y - node.y);
      if (path) return [node.id, ...path];
    }
    return null;
  };
  return {
    register(type, kind) {
      if (kinds.has(type)) throw new Error(`shape "${type}" already exists`);
      kinds.set(type, kind);
      return this;
    },
    bounds,
    svg,
    hit,
  };
};
const rectKind = {
  bounds: ({ w, h }) => ({ w, h }),
  svg: ({ w, h }, tag) => tag("rect", { width: w, height: h }),
};
const textKind = {
  bounds: ({ text }) => ({ w: text.length * 8, h: 16 }),
  svg: ({ text }, tag, esc) => tag("text", { y: 12 }, esc(text)),
};
```

```js
const shapes = createShapes().register("rect", rectKind).register("text", textKind);
const doc = {
  ...emptyDoc(),
  children: [
    { id: "a", type: "rect", x: 0, y: 0, w: 30, h: 30 },
    {
      id: "g",
      type: "group",
      x: 10,
      y: 10,
      children: [
        { id: "t", type: "text", x: 5, y: 5, text: "a < b" },
        { id: "s", type: "star", x: 60, y: 0, w: 8, h: 8 },
      ],
    },
  ],
};
console.log(
  shapes.bounds(doc),
  shapes.hit(doc, 16, 16),
  shapes.hit(doc, 2, 2),
  shapes.hit(doc, 200, 2),
);
console.log(shapes.svg(doc).replaceAll("<g", "\n<g"));
```

```text
{ x: 0, y: 0, w: 78, h: 31 } [ 'root', 'g', 't' ] [ 'root', 'a' ] null

<g transform="translate(0 0)">
<g transform="translate(0 0)"><rect width="30" height="30"></rect></g>
<g transform="translate(10 10)">
<g transform="translate(5 5)"><text y="12">a &lt; b</text></g>
<g transform="translate(60 0)"><rect width="8" height="8" class="unknown"></rect></g></g></g>
```

Тут зустрілося кілька рішень.

**Координати дитини відносні.** Пересунути групу — змінити одне число, а не сто. За це `bounds` і `hit` враховують зсув на кожному рівні: дані течуть і згори вниз, і знизу вгору ([composite](composite.md)).

**Порожня група не має меж** — `null`, а не нульовий прямокутник у нулі, який розтяг би рамку до лівого кута.

**Пошук іде згори стосу**, тому діти перебрано у зворотному порядку. Відповідь — увесь шлях: редактор сам вирішить, виділити групу чи фігуру в ній.

**Невідомий вид** (`star` від плагіна, якого тут немає) малюється заглушкою. Це [null object](null-object.md): документ колеги відкриється, а не впаде, і зірка не загубиться при збереженні.

**Екранування** — в ядрі, а не на совісті плагіна: текст користувача потрапляє в розмітку.

## 6. Миша: автомат

Натиснули, повели, відпустили. Той самий `move` означає три різні речі залежно від того, що було перед ним. Прапорці `isDown`, `isDragging`, `isSelecting` дали б вісім поєднань, більшість неможливих. Автомат дає рівно три стани:

```js
const createSelectTool = ({ store, shapes, threshold = 3 }) => {
  let state = { name: "idle" };
  let selected = null;
  let drags = 0;
  const transitions = {
    idle: {
      down({ x, y }) {
        const path = shapes.hit(store.get(), x, y);
        selected = path?.[1] ?? null;
        return selected ? { name: "pressed", x, y } : { name: "idle" };
      },
    },
    pressed: {
      move({ x, y }) {
        if (Math.hypot(x - state.x, y - state.y) < threshold) return state;
        const node = findNode(store.get(), selected);
        const next = {
          name: "dragging",
          dx: node.x - state.x,
          dy: node.y - state.y,
          from: node,
          key: `drag-${++drags}`,
        };
        drag(next, { x, y });
        return next;
      },
      up: () => ({ name: "idle" }),
    },
    dragging: {
      move(point) {
        drag(state, point);
        return state;
      },
      up: () => ({ name: "idle" }),
      escape() {
        store.undo();
        return { name: "idle" };
      },
    },
  };
  const drag = (s, { x, y }) =>
    store.dispatch(
      { type: "set", id: selected, patch: { x: x + s.dx, y: y + s.dy } },
      { label: `move ${selected}`, merge: s.key },
    );
  return {
    send(event, data = {}) {
      const handler = transitions[state.name][event];
      if (handler) state = handler(data);
      return state.name;
    },
    selected: () => selected,
  };
};
```

```js
const shapes = createShapes().register("rect", rectKind);
const store = createStore({ ...emptyDoc(), children: [{ id: "a", type: "rect", x: 0, y: 0, w: 30, h: 30 }] });
const tool = createSelectTool({ store, shapes });
console.log(tool.send("down", { x: 5, y: 5 }), tool.send("move", { x: 6, y: 5 }), store.history());
for (const x of [20, 30, 45]) tool.send("move", { x, y: 5 });
console.log(tool.send("up"), findNode(store.get(), "a").x, store.history());
tool.send("down", { x: 50, y: 5 });
tool.send("move", { x: 90, y: 5 });
console.log(tool.send("escape"), findNode(store.get(), "a").x, store.history());
console.log(tool.send("move", { x: 1, y: 1 }), tool.send("down", { x: 500, y: 500 }), tool.selected());
```

```text
pressed pressed []
idle 40 [ 'move a' ]
idle 40 [ 'move a' ]
idle idle null
```

Поріг у три точки рятує від випадкового зсуву при звичайному клацанні. Зверніть увагу й на ключ злиття: **новий** на кожне перетягування. З одним сталим ключем два окремі рухи злилися б, і «скасувати» повернуло б обидва.

`escape` скасовує рух через ту саму історію. Але в ній є вада: після `undo` рух лишається в «повторити». Її варто виправити в задачі 8.

Автомат нічого не знає про мишу: він приймає слова `down`, `move`, `up`. Перехідник із подій браузера — п'ять рядків, і лише вони потребують екрана.

## 7. Збереження

Файл прийшов ззовні, можливо — від старої версії програми. Тому він має номер, а читання проходить **ланцюг перетворень** до поточного і перевірку:

```js
const current = 3;
const migrations = {
  1: (f) => ({ ...f, version: 2, root: { id: "root", type: "group", children: f.shapes } }),
  2: (f) => {
    const place = (n) => ({
      x: 0,
      y: 0,
      ...n,
      ...(n.children && { children: n.children.map(place) }),
    });
    return { ...f, version: 3, root: place(f.root) };
  },
};
const check = (node, seen = new Set(), depth = 0) => {
  const bad = (m) => {
    throw new Error(`${node?.id ?? "?"}: ${m}`);
  };
  if (depth > 50) bad("nested too deep");
  if (typeof node?.id !== "string" || typeof node.type !== "string") bad("needs an id and a type");
  if (seen.has(node.id)) bad("duplicate id");
  seen.add(node.id);
  if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) bad("bad position");
  if (node.type === "group" && !Array.isArray(node.children)) bad("a group needs children");
  node.children?.forEach((c) => check(c, seen, depth + 1));
  return node;
};
const save = (doc) => JSON.stringify({ version: current, root: doc });
const open = (text) => {
  let file = JSON.parse(text);
  if (!Number.isInteger(file?.version) || file.version < 1) throw new Error("not a drawing");
  if (file.version > current) throw new Error(`made by a newer version (${file.version})`);
  while (file.version < current) file = migrations[file.version](file);
  return check(file.root);
};
```

```js
const old = JSON.stringify({ version: 1, shapes: [{ id: "a", type: "rect", x: 5, w: 10, h: 10 }] });
const doc = open(old);
console.log(JSON.stringify(doc), JSON.stringify(open(save(doc))) === JSON.stringify(doc));
for (const text of [
  '{"version":9}',
  '{"version":3,"root":{"id":"root","type":"group","x":0,"y":0,"children":[{"id":"root","type":"rect","x":1,"y":1}]}}',
  "[]",
]) {
  try {
    open(text);
  } catch (e) {
    console.log(e.message);
  }
}
```

```text
{"x":0,"y":0,"id":"root","type":"group","children":[{"x":5,"y":0,"id":"a","type":"rect","w":10,"h":10}]} true
made by a newer version (9)
root: duplicate id
not a drawing
```

Кожне перетворення знає лише **свій** крок: з першої в другу, з другої в третю. Четверта версія додасть один рядок, а не перегляд усіх попередніх.

## 8. Складання

Нарешті точка, де частини зустрічаються. Саме тут видно, хто від кого залежить, — і більше ніде:

```js
const createEditor = ({ file = null, plugins = [] } = {}) => {
  const shapes = createShapes().register("rect", rectKind).register("text", textKind);
  const menu = [];
  for (const { name, setup } of plugins) {
    try {
      setup({
        addShape: (type, kind) => shapes.register(type, kind),
        addAction: (title, f) =>
          menu.push({ title, run: () => store.dispatch(f(store.get()), { label: title }) }),
      });
    } catch (e) {
      throw new Error(`plugin "${name}" failed`, { cause: e });
    }
  }
  const store = createStore(file ? open(file) : emptyDoc());
  const tool = createSelectTool({ store, shapes });
  return {
    store,
    tool,
    menu,
    save: () => save(store.get()),
    svg: () => shapes.svg(store.get()),
    bounds: () => shapes.bounds(store.get()),
  };
};
const circles = {
  name: "circles",
  setup(api) {
    api.addShape("circle", {
      bounds: ({ r }) => ({ w: 2 * r, h: 2 * r }),
      svg: ({ r }, tag) => tag("circle", { cx: r, cy: r, r }),
    });
    api.addAction("align left", (doc) => ({
      type: "batch",
      commands: doc.children.map((n) => ({ type: "set", id: n.id, patch: { x: 0 } })),
    }));
  },
};
const editor = createEditor({ plugins: [circles] });
const draw = (node) =>
  editor.store.dispatch({ type: "add", parent: "root", node }, { label: `draw ${node.id}` });
draw({ id: "a", type: "rect", x: 10, y: 0, w: 20, h: 20 });
draw({ id: "c", type: "circle", x: 50, y: 40, r: 10 });
editor.tool.send("down", { x: 55, y: 45 });
editor.tool.send("move", { x: 85, y: 45 });
editor.tool.send("up");
editor.menu[0].run();
console.log(editor.store.history(), editor.bounds());
editor.store.undo();
console.log(
  editor.store.get().children.map((n) => n.x),
  editor.svg().length > 0,
);
const reopened = createEditor({ file: editor.save() });
console.log(
  reopened.store.get().children.map((n) => n.type),
  reopened.bounds(),
);
```

```text
[ 'draw a', 'draw c', 'move c', 'align left' ] { x: 0, y: 0, w: 20, h: 60 }
[ 10, 80 ] true
[ 'rect', 'circle' ] { x: 10, y: 0, w: 70, h: 40 }
```

Плагін додав коло й дію «вирівняти», і ця дія **скасовується**, хоча автор плагіна про історію не думав: він повернув команду, а решту зробило ядро. Останній рядок показує те, заради чого була заглушка: редактор без плагіна відкрив файл із колом. Коло не зникло, хоча розміру його він не знає.

## Ключовий приклад: «скасувати», зроблене тричі

**Спосіб 1. Знімки всього.**

```js
let past = [];
let doc = { a: 1 };
const change = (patch) => { past.push(doc); doc = { ...doc, ...patch }; };
change({ a: 2 });
change({ b: 5 });
doc = past.pop();
console.log(doc);
```

```text
{ a: 2 }
```

Коротко, і працює для будь-якої зміни. Незмінні дані роблять знімок дешевим.

**Спосіб 2. Зворотні команди.**

```js
let doc = { a: 1 };
const past = [];
const change = (patch) => {
  past.push(Object.fromEntries(Object.keys(patch).map((k) => [k, doc[k]])));
  doc = { ...doc, ...patch };
};
change({ a: 2 });
change({ b: 5 });
doc = { ...doc, ...past.pop() };
console.log(doc, "b" in doc);
```

```text
{ a: 2, b: undefined } true
```

Майже. Поля `b` не було, а тепер воно є зі значенням `undefined`. У нашому редакторі така сама вада: `set` із новим полем не скасується начисто. У файл воно не потрапить, бо `JSON.stringify` пропускає `undefined`, але порівняння документів його помітить.

**Спосіб 3. Знімок усередині команди.**

```js
let doc = { a: 1 };
const past = [];
const change = (label, f) => {
  const before = doc;
  doc = f(doc);
  past.push({
    label,
    undo: () => {
      doc = before;
    },
  });
};
change("set a", (d) => ({ ...d, a: 2 }));
change("add b", (d) => ({ ...d, b: 5 }));
console.log(past.map((s) => s.label));
past.pop().undo();
console.log(doc);
```

```text
[ 'set a', 'add b' ]
{ a: 2 }
```

Підпис є, зворотних дій писати не треба. Втрачено одне: таку дію не надіслати іншому учасникові.

**Урок:** якщо редагує одна людина, третій спосіб простіший і надійніший за наш. Команди-дані виправдає спільна робота. Проєкт узяв складніше, щоб показати його, — у своїй програмі спершу спитайте, чи є ця сила.

## Кілька способів зрозуміти

- **Редуктор зі зворотним ходом.** `execute(doc, command) → doc` — той самий `reduce`, що в Redux.
- **Шари.** Дані → команди → сховище → інструменти → складання. Кожен знає лише нижчі.
- **Дві мови.** Усередині — команди, зовні — миша, меню, плагіни; всі перекладають своє на команди.
- **Журнал.** Історія — список фактів, документ — їхній підсумок ([[19 Журнал подій і черги]]).

## Передбачте

**1.** Фігуру `a` видалили, потім «скасували». Чи це той самий об'єкт?

*Міркування:* так: команда `add` несе сам вузол, а він незмінний. Тому й виділення за `id` працює далі.

**2.** Плагін повернув команду `set` для неіснуючого `id`. Що станеться з історією?

*Міркування:* `inverse` кине виняток до зміни. Ні документ, ні історія не зміняться.

**3.** Підписник викликає `store.dispatch` у відповідь на зміну. Небезпечно?

*Міркування:* це вкладене розсилання: наступні підписники почують про другу зміну раніше, ніж про першу. Наше `publish` щоразу передає поточний `doc`, тож вони двічі отримають найновіше й проміжного не побачать. Якби воно передавало `next`, останнім прийшов би **старіший** документ, і екран показав би минуле.

```js
const node = { id: "a", type: "rect", x: 0, y: 0, w: 1, h: 1 };
const store = createStore({ ...emptyDoc(), children: [node] });
store.dispatch({ type: "remove", id: "a" });
store.undo();
console.log(findNode(store.get(), "a") === node);
try {
  store.dispatch({ type: "set", id: "ghost", patch: { x: 1 } });
} catch (e) {
  console.log(e.message, store.history().length);
}
const seen = [];
store.subscribe((d) => {
  if (findNode(d, "a").x === 1) store.dispatch({ type: "set", id: "a", patch: { x: 2 } });
});
store.subscribe((d) => seen.push(findNode(d, "a").x));
store.dispatch({ type: "set", id: "a", patch: { x: 1 } });
console.log(seen);
```

```text
true
no node "ghost" 0
[ 2, 2 ]
```

## Типові помилки

- **Змінювати вузол на місці**: скасування й порівняння тихо ламаються.
- **Крок історії на кожен рух миші.**
- **Не стерти «повторити»** після нової дії.
- **Малювання в командах**: команда змінює дані, а не екран.
- **Виділення в документі**: воно про людину, а не про малюнок, і зберігатися не повинно.
- **Файл без версії.**

## Шпаргалка

- Незмінний документ, `id` у кожного вузла, відносні координати.
- Команда — дані; зворотну обчислюють **до** виконання.
- Злиття за ключем — один жест, один крок.
- Види — в реєстрі, операції — функції над деревом, невідоме — заглушка.
- Жести — автомат, що нічого не знає про мишу.
- Файл: версія, ланцюг перетворень, перевірка.
- Плагін повертає команду, а не міняє документ.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Знайдіть у проєкті composite, command, state, observer, null object, plugin: який рядок чи таблиця?

**2.** Чому `remove` у зворотній дії зберігає `index`?

**3.** Чому виділення живе в інструменті, а не в документі?

### Рівень 2. Розібратися

**4.** Що зміниться, якщо в `batch.inverse` замінити `unshift` на `push`? Наведіть пачку, де це зламає документ.

**5.** Історія обмежена сотнею кроків. Чи звільняється пам'ять від найстаріших?

**6.** Двоє редагують той самий документ і обмінюються командами. Ann видалила `a`, Bo в цю мить пересунув `a`. Що станеться в кожного?

### Рівень 3. Написати

**7.** Дії «згрупувати» й «розгрупувати», щоб фігури не зсувалися на екрані.

**8.** Виправити `escape`: скасований жест не повинен лишатися в «повторити».

**9.** Перевірка властивостями: сто випадкових команд, потім сто «скасувати» — і документ початковий; сто «повторити» — і він кінцевий.

### Відповіді

1. Composite — `children` і `bounds`; command — таблиця `handlers`; state — `transitions`; observer — `subscribe` і `publish`; null object — запасний вид у `kindOf`; plugin — `setup(api)` у `createEditor`.

2. Порядок дітей — це порядок у стосі: без нього повернута фігура опинилася б поверх інших.

3. Це стан людини, а не малюнка: не зберігається, не скасовується, у двох учасників різний.

4. Зворотні команди підуть у прямому порядку. Пачка «додати групу `g`, додати в неї `a`»: першою виконалося б «видалити `g`» (разом з `a`), а далі «видалити `a`» впаде.

5. Так, `slice` відкидає крок, і вузли, на які посилався лише він, прибере збирач. Але крок, що змінив великий вузол, тримає старий вузол, доки сам у списку.

6. В Ann команда Bo впаде: «no node "a"». У Bo спершу пересунеться, потім зникне. Документи врешті однакові, але помилку треба вміти пропустити. Загальний розв'язок — [[15 CRDT]] або спільний порядок команд від сервера.

7. Один із розв'язків:

   ```js
   const shapes = createShapes().register("rect", rectKind);
   const group = (doc, ids, id) => {
     const nodes = doc.children.filter((n) => ids.includes(n.id));
     const box = shapes.bounds({ id: "tmp", type: "group", x: 0, y: 0, children: nodes });
     const index = doc.children.findIndex((n) => ids.includes(n.id));
     return {
       type: "batch",
       commands: [
         ...nodes.map((n) => ({ type: "remove", id: n.id })),
         {
           type: "add",
           parent: "root",
           index,
           node: {
             id,
             type: "group",
             x: box.x,
             y: box.y,
             children: nodes.map((n) => ({ ...n, x: n.x - box.x, y: n.y - box.y })),
           },
         },
       ],
     };
   };
   const ungroup = (doc, id) => {
     const g = need(doc, id);
     const index = doc.children.indexOf(g);
     return {
       type: "batch",
       commands: [
         { type: "remove", id },
         ...g.children.map((n, i) => ({
           type: "add",
           parent: "root",
           index: index + i,
           node: { ...n, x: n.x + g.x, y: n.y + g.y },
         })),
       ],
     };
   };
   const rect = (id, x, y) => ({ id, type: "rect", x, y, w: 10, h: 10 });
   const doc = { ...emptyDoc(), children: [rect("a", 20, 30), rect("b", 50, 40), rect("c", 0, 0)] };
   const grouped = execute(doc, group(doc, ["a", "b"], "g"));
   console.log(
     grouped.children.map((n) => n.id),
     findNode(grouped, "b").x,
     shapes.hit(grouped, 55, 45),
   );
   console.log(JSON.stringify(execute(grouped, ungroup(grouped, "g"))) === JSON.stringify(doc));
   ```

   ```text
   [ 'g', 'c' ] 30 [ 'root', 'g', 'b' ]
   true
   ```

8. Один із розв'язків — окремий метод сховища, що повертає стан і забуває крок:

   ```js
   const createHistory = (initial) => {
     let value = initial;
     let past = [];
     let future = [];
     return {
       get: () => value,
       set(next, key = null) {
         const last = past.at(-1);
         if (!(key && last?.key === key)) past = [...past, { before: value, key }];
         value = next;
         future = [];
       },
       undo() {
         const s = past.at(-1);
         if (!s) return;
         past = past.slice(0, -1);
         future = [{ ...s, after: value }, ...future];
         value = s.before;
       },
       redo() {
         const s = future[0];
         if (!s) return false;
         future = future.slice(1);
         past = [...past, s];
         value = s.after;
         return true;
       },
       cancel(key) {
         const s = past.at(-1);
         if (s?.key !== key) return;
         past = past.slice(0, -1);
         value = s.before;
       },
     };
   };
   const h = createHistory(0);
   h.set(1);
   h.set(5, "drag-1");
   h.set(9, "drag-1");
   h.cancel("drag-1");
   console.log(h.get(), h.redo());
   h.undo();
   console.log(h.get(), h.redo(), h.get());
   ```

   ```text
   1 false
   0 true 1
   ```

   Ключ не дасть випадково скасувати чужий крок, якщо жест ще нічого не змінив.

9. Один із розв'язків:

   ```js
   let seed = 11;
   const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
   const ids = (n) => [n, ...(n.children ?? []).flatMap(ids)];
   let made = 0;
   const random = (doc) => {
     const all = ids(doc);
     const groups = all.filter((n) => n.children);
     const others = all.filter((n) => n.id !== "root");
     const kind = others.length < 3 ? 0 : rnd(4);
     if (kind <= 1) {
       const g = rnd(3) === 0;
       return {
         type: "add",
         parent: groups[rnd(groups.length)].id,
         index: rnd(3),
         node: {
           id: `n${++made}`,
           type: g ? "group" : "rect",
           x: rnd(99),
           y: rnd(99),
           ...(g && { children: [] }),
         },
       };
     }
     const target = others[rnd(others.length)].id;
     return kind === 2
       ? { type: "remove", id: target }
       : { type: "set", id: target, patch: { x: rnd(99) } };
   };
   let good = 0;
   for (let round = 0; round < 50; round++) {
     const start = JSON.stringify(emptyDoc());
     const store = createStore(emptyDoc(), { limit: 200 });
     for (let i = 0; i < 100; i++) store.dispatch(random(store.get()));
     const end = JSON.stringify(store.get());
     while (store.undo());
     const undone = JSON.stringify(store.get()) === start;
     while (store.redo());
     if (undone && JSON.stringify(store.get()) === end) good++;
   }
   console.log(`${good} of 50 histories survive`);
   ```

   ```text
   50 of 50 histories survive
   ```
