# `useReducer`: зміни, зібрані в одному місці

У кошику шість кнопок, і кожна по-своєму викликає `setItems`. Щоб дізнатися, як може змінитися кошик, треба прочитати всі шість. `useReducer` перевертає це: кнопки лише **повідомляють, що сталося**, а єдина функція вирішує, **яким стане стан**.

```js
const [state, dispatch] = useReducer(reducer, initialState);
dispatch({ type: "added", id: 7 });
```

**Редуктор** — чиста функція `(стан, подія) → новий стан`. Назва — від `reduce`: стан — це згортка всіх подій.

Пов'язані нотатки: [02-useState.md](02-useState.md), [10-useContext.md](10-useContext.md), [05-polymorphism.md](../../common/OOP/05-polymorphism.md).

## 1. Перший редуктор

```jsx
const reducer = (cart, event) => {
  switch (event.type) {
    case "added":
      return { ...cart, [event.name]: (cart[event.name] ?? 0) + 1 };
    case "removed": {
      const { [event.name]: _, ...rest } = cart;
      return rest;
    }
    case "cleared":
      return {};
    default:
      throw new Error(`Unknown event: ${event.type}`);
  }
};
const Cart = () => {
  const [cart, dispatch] = useReducer(reducer, {});
  return (
    <>
      <output>{JSON.stringify(cart)}</output>
      <button onClick={() => dispatch({ type: "added", name: "tea" })}>tea</button>
      <button onClick={() => dispatch({ type: "added", name: "mug" })}>mug</button>
      <button onClick={() => dispatch({ type: "removed", name: "tea" })}>no tea</button>
    </>
  );
};
await render(<Cart />);
for (const name of ["tea", "tea", "mug", "no tea"]) {
  await click(name);
  console.log(name.padEnd(6), $("output").textContent);
}
```

```text
tea    {"tea":1}
tea    {"tea":2}
mug    {"tea":2,"mug":1}
no tea {"mug":1}
```

- **Подія** описує, **що сталося**, а не що зробити: `"added"`, а не `"setCart"`. Тоді одна подія може змінити кілька полів, і кнопка про це не знає.
- **`default` кидає помилку** — друкарська помилка в назві не стане мовчазним «нічого не сталося».

## 2. Редуктор перевіряють без React

Він — звичайна функція. Уся історія — `reduce`:

```jsx
const reducer = (state, event) => {
  if (event.type === "deposited") return { ...state, balance: state.balance + event.amount };
  if (event.type === "withdrawn")
    return event.amount > state.balance
      ? { ...state, error: "not enough" }
      : { balance: state.balance - event.amount, error: null };
  throw new Error(`Unknown event: ${event.type}`);
};
const events = [
  { type: "deposited", amount: 100 },
  { type: "withdrawn", amount: 30 },
  { type: "withdrawn", amount: 500 },
];
const start = { balance: 0, error: null };
console.log(events.reduce(reducer, start));
events.reduce((state, event) => {
  const next = reducer(state, event);
  console.log(event.type, event.amount, "→", next.balance, next.error);
  return next;
}, start);
```

```text
{ balance: 70, error: "not enough" }
deposited 100 → 100 null
withdrawn 30 → 70 null
withdrawn 500 → 70 not enough
```

Ні рендеру, ні кліків. Список подій відтворює помилку користувача крок за кроком.

## 3. Як це працює всередині

`useState` — це `useReducer` з редуктором «взяти нове». Тому правила спільні: знімок, черга, пакетування, `Object.is`.

```jsx
const useStateLike = (initial) =>
  useReducer((state, next) => (typeof next === "function" ? next(state) : next), initial);
let renders = 0;
const App = () => {
  renders++;
  const [n, setN] = useStateLike(1);
  const go = () => {
    setN((x) => x + 1);
    setN((x) => x * 10);
    console.log("in the handler:", n);
  };
  return <button onClick={go}>{`n${n}`}</button>;
};
await render(<App />);
await click("n1");
console.log(text(), "renders:", renders);
```

```text
in the handler: 1
n20 renders: 2
```

`dispatch` стабільний: та сама функція в усіх рендерах. Діти, загорнуті в `memo`, не перемальовуються через нього, а з ефектів його можна викликати без залежностей.

## 4. Ледачий початок

Третій аргумент — функція, що зробить стан із другого. Вона ж придасться для скидання:

```jsx
const init = (names) => {
  console.log("init");
  return names.map((name) => ({ name, done: false }));
};
const reducer = (tasks, event) => {
  if (event.type === "done")
    return tasks.map((task) => (task.name === event.name ? { ...task, done: true } : task));
  if (event.type === "reset") return init(event.names);
  throw new Error(event.type);
};
const names = ["wash", "cook"];
const App = () => {
  const [tasks, dispatch] = useReducer(reducer, names, init);
  return (
    <>
      <output>{tasks.map((task) => `${task.name}:${task.done}`).join(" ")}</output>
      <button onClick={() => dispatch({ type: "done", name: "cook" })}>done</button>
      <button onClick={() => dispatch({ type: "reset", names })}>reset</button>
    </>
  );
};
await render(<App />);
await click("done");
console.log($("output").textContent);
await click("reset");
console.log($("output").textContent);
```

```text
init
wash:false cook:true
init
wash:false cook:false
```

## 5. Чистота

Редуктор виконується **під час рендеру**, і в суворому режимі — двічі. Запит, таймер, `Math.random()`, `Date.now()` там не місце:

```jsx
const log = [];
const reducer = (list, event) => {
  log.push("saved to server");
  return [...list, event.text];
};
const App = () => {
  const [list, dispatch] = useReducer(reducer, []);
  return <button onClick={() => dispatch({ text: "hi" })}>{`len${list.length}`}</button>;
};
await render(
  <StrictMode>
    <App />
  </StrictMode>,
);
await click("len0");
console.log(text(), log);
```

```text
len1 ["saved to server", "saved to server"]
```

Запис у список один, а «збережень» два. Випадкове й поточний час обчислюйте в **обробнику** й кладіть у подію: `dispatch({ type: "added", id: crypto.randomUUID() })`. Запит — теж в обробнику чи в ефекті.

## 6. Скінченний автомат

Редуктор уміє те, чого не вміє купа `useState`: сказати, що подія **зараз неможлива**.

```jsx
const transitions = {
  idle: { submit: "sending" },
  sending: { success: "done", failure: "failed" },
  failed: { submit: "sending" },
  done: {},
};
const reducer = (state, event) => {
  const status = transitions[state.status][event.type];
  if (!status) return state;
  return { status, attempts: state.attempts + (status === "sending" ? 1 : 0), error: event.message ?? null };
};
const start = { status: "idle", attempts: 0, error: null };
const story = ["submit", "submit", { type: "failure", message: "timeout" }, "submit", "success", "submit"];
story.reduce((state, item) => {
  const event = typeof item === "string" ? { type: item } : item;
  const next = reducer(state, event);
  console.log(event.type.padEnd(8), next === state ? "ignored" : JSON.stringify(next));
  return next;
}, start);
```

```text
submit   {"status":"sending","attempts":1,"error":null}
submit   ignored
failure  {"status":"failed","attempts":1,"error":"timeout"}
submit   {"status":"sending","attempts":2,"error":null}
success  {"status":"done","attempts":2,"error":null}
submit   ignored
```

Подвійне натискання «надіслати» нічого не зламало: у стані `sending` події `submit` немає. Повернули **той самий** об'єкт — React не малюватиме.

## 7. Редуктор, що кидає помилку

Помилка в редукторі — помилка рендеру: її ловить **межа помилок**, а не `try` навколо `dispatch`.

```jsx
class Boundary extends Component {
  state = { message: null };
  static getDerivedStateFromError(error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ? <p>{`caught: ${this.state.message}`}</p> : this.props.children;
  }
}
const App = () => {
  const [n, dispatch] = useReducer((state, event) => {
    if (event !== "add") throw new Error(`Unknown event: ${event}`);
    return state + 1;
  }, 0);
  const wrong = () => {
    try {
      dispatch("ad");
      console.log("dispatch did not throw");
    } catch {
      console.log("never here");
    }
  };
  return <button onClick={wrong}>{`n${n}`}</button>;
};
await render(
  <Boundary>
    <App />
  </Boundary>,
);
await click("n0");
console.log(text());
```

```text
dispatch did not throw
error: Error: Unknown event: ad
caught: Unknown event: ad
```

## 8. Коли що

| | `useState` | `useReducer` |
|---|---|---|
| незалежні прості значення | ✓ | зайве |
| кілька полів змінюються разом | ризик забути одне | ✓ |
| наступний стан залежить від попереднього складно | розкидано по обробниках | ✓ в одному місці |
| багато дітей змінюють стан | передавати купу функцій | один `dispatch` |
| перевірка логіки | через компонент | чиста функція |
| кількість коду | менше | більше |

Почніть із `useState`. Переходьте, коли помилки виникають у тому, **як** змінюється стан.

## Кілька способів зрозуміти

**1. Як бухгалтер.** Відділи не правлять баланс самі — вони приносять чеки. Одна людина за одними правилами вносить їх у книгу.

**2. Як шахова партія.** Дошка — згортка ходів. Маєте запис партії — маєте будь-яку позицію.

**3. Як `reduce`, розтягнутий у часі.** Масив подій ще не закінчився, а поточна сума вже на екрані.

### Ключовий приклад: таймер із паузою — трьома способами

Правило: скидання зупиняє таймер; на паузі секунди не йдуть.

```jsx
const play = async (name, App) => {
  await render(<App key={name} />);
  for (const button of ["start", "tick", "tick", "pause", "tick"]) await click(button);
  console.log(name.padEnd(13), $("output").textContent);
};
const View = ({ children, actions }) => (
  <>
    <output>{children}</output>
    {Object.entries(actions).map(([name, run]) => (
      <button key={name} onClick={run}>
        {name}
      </button>
    ))}
  </>
);

const TwoStates = () => {
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const actions = {
    start: () => setRunning(true),
    pause: () => setRunning(false),
    tick: () => running && setSeconds((n) => n + 1),
    reset: () => {
      setSeconds(0);
      setRunning(false);
    },
  };
  return <View actions={actions}>{`${seconds} ${running}`}</View>;
};
await play("two states", TwoStates);

const OneObject = () => {
  const [timer, setTimer] = useState({ seconds: 0, running: false });
  const actions = {
    start: () => setTimer((t) => ({ ...t, running: true })),
    pause: () => setTimer((t) => ({ ...t, running: false })),
    tick: () => setTimer((t) => (t.running ? { ...t, seconds: t.seconds + 1 } : t)),
    reset: () => setTimer({ seconds: 0, running: false }),
  };
  return <View actions={actions}>{`${timer.seconds} ${timer.running}`}</View>;
};
await play("one object", OneObject);

const start = { seconds: 0, running: false };
const reducer = (timer, type) => {
  if (type === "start") return { ...timer, running: true };
  if (type === "pause") return { ...timer, running: false };
  if (type === "tick") return timer.running ? { ...timer, seconds: timer.seconds + 1 } : timer;
  if (type === "reset") return start;
  throw new Error(type);
};
const Reduced = () => {
  const [timer, dispatch] = useReducer(reducer, start);
  const actions = Object.fromEntries(
    ["start", "pause", "tick", "reset"].map((type) => [type, () => dispatch(type)]),
  );
  return <View actions={actions}>{`${timer.seconds} ${timer.running}`}</View>;
};
await play("reducer", Reduced);
console.log(["start", "tick", "tick", "pause", "tick"].reduce(reducer, start));
```

```text
two states    2 false
one object    2 false
reducer       2 false
{ seconds: 2, running: false }
```

- **Дві комірки** — працює, але `tick` читає `running` зі **знімка**: у справжньому `setInterval` він побачив би застаріле значення.
- **Один об'єкт з оновлювачами** ✓ — застарілого немає; правила досі всередині компонента.
- **Редуктор** ✓ — ті самі правила, та перевіряються одним рядком без екрана.

**Урок:** перехід до редуктора — не інша магія, а **винесення оновлювачів за межі компонента**.

### Передбачте

1. Редуктор повернув `state` без змін. Чи буде новий вигляд? 2. Два `dispatch` поспіль: чи бачить другий результат першого? 3. Чи треба вписувати `dispatch` у залежності ефекту?

*Міркування:* 1 — ні. 2 — так: редуктор отримує стан після попередньої події. 3 — не обов'язково: він стабільний, і лінтер це знає.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `state.items.push(x); return state` | екран не змінився | новий об'єкт |
| забути `return` у гілці | стан `undefined` | `default: throw` і типи |
| запит у редукторі | виконається двічі або даремно | обробник чи ефект |
| подія `{ type: "setX", value }` на кожне поле | `useState` довшим шляхом | події про те, що сталося |
| `useReducer(r, init())` | обчислюється щоразу | третій аргумент |
| читати `state` після `dispatch` | старий знімок | `reducer(state, event)` самому |
| `const` у `case` без дужок | конфлікт імен | `case "x": { … }` |

## Шпаргалка

```js
const [state, dispatch] = useReducer(reducer, arg, init?);
reducer(state, event) → новий стан;   чистий;   невідома подія → throw
неможлива подія → повернути той самий state
випадкове, час, id → у події, а не в редукторі
перевірка: events.reduce(reducer, start)
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що на екрані після трьох кліків?

```jsx
const A = () => {
  const [n, go] = useReducer((x) => x + 2, 1);
  return <button onClick={go}>add{n}</button>;
};
await render(<A />);
await click("add1");
await click("add3");
await click("add5");
console.log(text());
```

**2.** Перемикач в один рядок.

```jsx
const A = () => {
  const [on, toggle] = useReducer((x) => !x, false);
  return <button onClick={toggle}>{String(on)}</button>;
};
await render(<A />);
await click("false");
console.log(text());
```

**3.** Що побачить третій `dispatch`?

```jsx
const r = (n, e) => {
  console.log(n, e);
  return n + e;
};
const A = () => {
  const [n, d] = useReducer(r, 0);
  return (
    <button
      onClick={() => {
        d(1);
        d(2);
        d(3);
      }}
    >
      go{n}
    </button>
  );
};
await render(<A />);
await click("go0");
console.log(text());
```

**4.** Знайдіть помилку: `case "add": state.count++; return { ...state };`

**5.** Доведіть попередню відповідь.

```jsx
const r = (s) => {
  s.count++;
  return { ...s };
};
const A = () => {
  const [s, d] = useReducer(r, null, () => ({ count: 0 }));
  return <button onClick={d}>{`c${s.count}`}</button>;
};
await render(
  <StrictMode>
    <A />
  </StrictMode>,
);
await click("c0");
console.log(text());
```

**6.** Об'єднайте оновлення полів: `dispatch({ name: "Ann" })`.

```jsx
const A = () => {
  const [s, patch] = useReducer((old, part) => ({ ...old, ...part }), { name: "", age: 5 });
  return <button onClick={() => patch({ name: "Ann" })}>{JSON.stringify(s)}</button>;
};
await render(<A />);
await click(text());
console.log(text());
```

**7.** Чи потрібен `useReducer` для лічильника з однією кнопкою?

### Рівень 2. Редуктори

**8.** Список справ: `added`, `toggled`, `removed`.

```jsx
const r = (list, e) =>
  ({
    added: () => [...list, { id: e.id, text: e.text, done: false }],
    toggled: () => list.map((t) => (t.id === e.id ? { ...t, done: !t.done } : t)),
    removed: () => list.filter((t) => t.id !== e.id),
  })[e.type]();
console.log(
  [
    { type: "added", id: 1, text: "a" },
    { type: "added", id: 2, text: "b" },
    { type: "toggled", id: 2 },
    { type: "removed", id: 1 },
  ].reduce(r, []),
);
```

**9.** Нормалізований стан: змінити одну з тисячі карток.

```jsx
const r = (s, e) => ({ ...s, byId: { ...s.byId, [e.id]: { ...s.byId[e.id], ...e.patch } } });
const s = { order: [2, 1], byId: { 1: { t: "a" }, 2: { t: "b" } } };
const next = r(s, { id: 1, patch: { t: "A" } });
console.log(
  next.order.map((id) => next.byId[id].t),
  next.byId[2] === s.byId[2],
);
```

**10.** Обгортка «скасування» для будь-якого редуктора.

```jsx
const undoable = (r) => (s, e) => {
  if (e.type === "undo") return s.past.length ? { past: s.past.slice(0, -1), now: s.past.at(-1) } : s;
  const now = r(s.now, e);
  return now === s.now ? s : { past: [...s.past, s.now], now };
};
const r = undoable((n, e) => n + e.by);
console.log([{ by: 1 }, { by: 5 }, { by: 0 }, { type: "undo" }].reduce(r, { past: [], now: 0 }));
```

**11.** Складіть редуктор із менших.

```jsx
const combine = (rs) => (s, e) => {
  const next = Object.fromEntries(Object.entries(rs).map(([k, r]) => [k, r(s[k], e)]));
  return Object.keys(rs).some((k) => next[k] !== s[k]) ? next : s;
};
const r = combine({ n: (n, e) => (e === "add" ? n + 1 : n), log: (l, e) => (e === "add" ? [...l, "+"] : l) });
const s = { n: 0, log: [] };
console.log(r(s, "add"), r(s, "other") === s);
```

**12.** Запишіть усі події для відладки, не чіпаючи редуктора.

```jsx
const logged = (r) => (s, e) => {
  const next = r(s, e);
  console.log(JSON.stringify(e), s, "→", next);
  return next;
};
[1, 2].reduce(
  logged((a, b) => a + b),
  0,
);
```

**13.** Обмежте кількість товару від 0 до 9.

```jsx
const r = (n, by) => Math.min(9, Math.max(0, n + by));
console.log([5, 5, -20, 3].reduce(r, 0));
```

**14.** Кроки анкети: `next`, `back` в межах.

```jsx
const steps = ["name", "address", "pay"];
const r = (i, e) =>
  e === "next" ? Math.min(i + 1, steps.length - 1) : e === "back" ? Math.max(i - 1, 0) : i;
console.log(steps[["next", "next", "next", "back"].reduce(r, 0)]);
```

### Рівень 3. З React

**15.** `dispatch` стабільний? Доведіть.

```jsx
const seen = new Set();
const A = () => {
  const [n, d] = useReducer((x) => x + 1, 0);
  seen.add(d);
  return <button onClick={d}>{`n${n}`}</button>;
};
await render(<A />);
await click("n0");
await click("n1");
console.log(seen.size);
```

**16.** Таймер без залежностей.

```jsx
const A = () => {
  const [s, d] = useReducer(
    (t, e) => (e === "tick" && t.on ? { ...t, n: t.n + 1 } : e === "stop" ? { ...t, on: false } : t),
    { n: 0, on: true },
  );
  useEffect(() => {
    const id = setInterval(() => d("tick"), 10);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <output>{s.n}</output>
      <button onClick={() => d("stop")}>stop</button>
    </>
  );
};
await render(<A />);
await sleep(80);
await click("stop");
const a = $("output").textContent;
await sleep(50);
console.log(Number(a) > 1, a === $("output").textContent);
```

**17.** Чому `await dispatch(...)` не чекає на новий стан?

**18.** Запит із трьома подіями.

```jsx
const r = (s, e) =>
  ({
    start: { status: "loading" },
    ok: { status: "ok", data: e.data },
    fail: { status: "error", error: e.error },
  })[e.type];
const A = () => {
  const [s, d] = useReducer(r, { status: "idle" });
  const load = async () => {
    d({ type: "start" });
    try {
      await sleep(5);
      d({ type: "ok", data: 42 });
    } catch (e) {
      d({ type: "fail", error: e.message });
    }
  };
  return (
    <>
      <output>{JSON.stringify(s)}</output>
      <button onClick={load}>load</button>
    </>
  );
};
await render(<A />);
await click("load");
await sleep(20);
console.log($("output").textContent);
```

**19.** Чи можна редуктор оголосити всередині компонента, щоб читати пропси?

```jsx
const A = ({ step }) => {
  const [n, d] = useReducer((x) => x + step, 0);
  return <button onClick={d}>{`n${n}`}</button>;
};
await render(<A step={1} />);
await click("n0");
await render(<A step={10} />);
await click("n1");
console.log(text());
```

**20.** Роздайте `dispatch` глибоко вкладеним дітям.

```jsx
const D = createContext(null);
const Deep = () => {
  const d = useContext(D);
  return <button onClick={() => d(5)}>deep</button>;
};
const A = () => {
  const [n, d] = useReducer((x, y) => x + y, 0);
  return (
    <D value={d}>
      <output>{n}</output>
      <div>
        <Deep />
      </div>
    </D>
  );
};
await render(<A />);
await click("deep");
console.log($("output").textContent);
```

**21.** Чому `dispatch` кращий за десять колбеків у пропсах?

### Рівень 4. Міркування

**22.** Подія прийшла із запізненням: відповідь на старий запит. Як редуктор її відкине?

```jsx
const r = (s, e) =>
  e.type === "ask" ? { id: e.id, data: null } : e.id === s.id ? { ...s, data: e.data } : s;
console.log(
  [
    { type: "ask", id: 1 },
    { type: "ask", id: 2 },
    { id: 2, data: "new" },
    { id: 1, data: "old" },
  ].reduce(r, {}),
);
```

**23.** Чим `submitted` кращий за `setStatusSending`?

**24.** Чи замінює `useReducer` + контекст бібліотеку стану?

**25.** Перетворіть три `useState` (`items`, `selected`, `editing`) на стан без суперечностей.

**26.** Напишіть редуктор кроків, який неможливо збити подвійним кліком.

```jsx
const r = (s, e) => (e.type === "next" && e.from === s ? s + 1 : s);
console.log(
  [
    { type: "next", from: 0 },
    { type: "next", from: 0 },
    { type: "next", from: 1 },
  ].reduce(r, 0),
);
```

### Відповіді

1. `add7`

   Редуктор може не зважати на подію.

2. `true`

   На відміну від `useState`, сюди можна передати `onClick={toggle}`: подію кліку редуктор пропустить.

3. Результат:

   ```text
   0 1
   1 2
   3 3
   go6
   ```

4. Змінює **старий** стан, перш ніж копіювати. У суворому режимі редуктор викличеться двічі й додасть двічі. Треба `{ ...state, count: state.count + 1 }`.

5. `c2`

6. `{"name":"Ann","age":5}`

   Поводиться як `setState` у класах.

7. Ні, `useState` коротший. Користь з'являється, коли переходів кілька або вони пов'язані.

8. `[{ id: 2, text: "b", done: true }]`

9. `["b", "A"] true`

10. `{ past: [0], now: 1 }`

   Подія `by: 0` нічого не змінила, тож в історію не потрапила.

11. `{ n: 1, log: ["+"] } true`

12. Результат:

   ```text
   1 0 → 1
   2 1 → 3
   ```

13. `3`

   Правило в одному місці: жодна кнопка його не обійде.

14. `address`

15. `1`

16. `true true`

   Редуктор завжди отримує свіжий стан, тому ефектові нічого читати не треба.

17. `dispatch` повертає `undefined`. Потрібен результат — обчисліть `const next = reducer(state, event)` або перенесіть логіку в [`useActionState`](15-useActionState.md), де редуктор може бути асинхронним.

18. `{"status":"ok","data":42}`

19. `n11`

   Можна: React бере редуктор **поточного** рендеру. Але перевірити його окремо вже не вийде; краще передати крок у події.

20. `5`

21. Він один і стабільний: проміжним компонентам і `memo` немає через що оновлюватися, а нова подія не додає нового пропса.

22. `{ id: 2, data: "new" }`

23. Перше — факт, і редуктор сам вирішує, що з нього випливає: статус, лічильник спроб, очищення помилки. Друге — наказ змінити одне поле; решту кнопка мусить пам'ятати сама.

24. Для невеликих застосунків — так. Немає вибіркової підписки (кожен читач контексту оновиться на будь-яку зміну), доступу поза React і готових інструментів відладки.

25. `{ items, mode: { type: "viewing" } | { type: "selected", id } | { type: "editing", id, draft } }`. Редагувати невибране стає неможливо записати.

26. `2`

   Подія каже, **з якого** кроку натиснули. Друга така сама вже нічого не означає.
