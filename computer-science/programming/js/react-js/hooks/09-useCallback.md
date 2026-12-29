# `useCallback`: та сама функція

Кожен рендер створює **нову** функцію `() => …`. Саме по собі це майже безкоштовно. Проблема з'являється, коли хтось порівнює: `memo` бачить «новий» пропс, ефект — «нову» залежність. `useCallback` повертає **попередню** функцію, доки не зміняться залежності.

```js
const add = useCallback((id) => setCart((old) => [...old, id]), []);
```

Це буквально `useMemo(() => fn, deps)`. Усе сказане в [08-useMemo.md](08-useMemo.md) про ціну й доцільність діє і тут.

Пов'язані нотатки: [08-useMemo.md](08-useMemo.md), [07-useEffectEvent.md](07-useEffectEvent.md), [callbacks.md](../../common/callbacks/callbacks.md).

## 1. Що саме він запам'ятовує

Не виклик і не результат, а **саму функцію** — разом зі знімком, у якому вона створена:

```jsx
const made = new Set();
const kept = new Set();
const App = ({ step }) => {
  const plain = () => step;
  const remembered = useCallback(() => step, [step]);
  made.add(plain);
  kept.add(remembered);
  return null;
};
for (const step of [1, 1, 1, 2]) await render(<App step={step} />);
console.log("plain functions:", made.size, "| remembered:", kept.size);
```

```text
plain functions: 4 | remembered: 2
```

Стрілка `() => step` усе одно **створюється** щорендеру — `useCallback` просто відкидає нову й віддає стару. Економії на створенні немає.

## 2. Навіщо: дитина в `memo`

```jsx
let renders = 0;
const Row = ({ name, onRemove }) => {
  renders++;
  return <button onClick={() => onRemove(name)}>{name}</button>;
};
const MemoRow = memo(Row);
const start = ["a", "b", "c", "d"];
const variants = {
  nothing: { Item: Row, stable: false },
  "only memo": { Item: MemoRow, stable: false },
  "only useCallback": { Item: Row, stable: true },
  both: { Item: MemoRow, stable: true },
};
const List = ({ Item, stable }) => {
  const [names, setNames] = useState(start);
  const remembered = useCallback((name) => setNames((old) => old.filter((x) => x !== name)), []);
  const plain = (name) => setNames(names.filter((x) => x !== name));
  return names.map((name) => <Item key={name} name={name} onRemove={stable ? remembered : plain} />);
};
for (const [title, props] of Object.entries(variants)) {
  await render(<List key={title} {...props} />);
  renders = 0;
  await click("b");
  console.log(title.padEnd(17), "rows rendered:", renders);
}
```

```text
nothing           rows rendered: 3
only memo         rows rendered: 3
only useCallback  rows rendered: 3
both              rows rendered: 0
```

Поодинці — нуль користі. **`memo` без стабільних пропсів і `useCallback` без `memo` — обидва марні.**

Для чотирьох кнопок різниці не помітить ніхто; для тисячі рядків таблиці — так.

## 3. Менше залежностей — стабільніша функція

```jsx
const count = async (title, useAdd) => {
  const seen = new Set();
  const App = () => {
    const [items, setItems] = useState([]);
    const add = useAdd(items, setItems);
    seen.add(add);
    return <button onClick={() => add("x")}>add</button>;
  };
  await render(<App key={title} />);
  for (let i = 0; i < 3; i++) await click("add");
  console.log(title.padEnd(12), "functions:", seen.size);
};
await count("reads items", (items, setItems) =>
  useCallback((x) => setItems([...items, x]), [items, setItems]),
);
await count("updater", (items, setItems) => useCallback((x) => setItems((old) => [...old, x]), [setItems]));
```

```text
reads items  functions: 4
updater      functions: 1
```

Перша змінюється з кожною зміною списку — тобто саме тоді, коли стабільність потрібна. Способи прибрати залежність:

- `setX((old) => …)` замість читання `x`;
- `dispatch` із [`useReducer`](03-useReducer.md) — стабільний завжди;
- передати дані аргументом: `onRemove(id)`, а не нова функція на кожен `id`.

## 4. Пастка: порожній масив, що бреше

```jsx
const App = () => {
  const [n, setN] = useState(0);
  const report = useCallback(() => console.log("n is", n), []);
  return (
    <>
      <button onClick={() => setN(n + 1)}>add</button>
      <button onClick={report}>report</button>
    </>
  );
};
await render(<App />);
await click("add");
await click("add");
await click("report");
```

```text
n is 0
```

Функція з першого рендеру назавжди бачить `0`. Залежності описують те, що функція **читає**, — як і в ефекті.

## 5. Функція як залежність ефекту

```jsx
const useLoader = (id, stable) => {
  const remembered = useCallback(() => console.log("  load", id), [id]);
  const plain = () => console.log("  load", id);
  const load = stable ? remembered : plain;
  useEffect(() => load(), [load]);
};
const App = ({ id, stable }) => {
  useLoader(id, stable);
  return null;
};
for (const stable of [false, true]) {
  console.log("stable:", stable);
  await render(<App key={stable} id={1} stable={stable} />);
  await render(<App key={stable} id={1} stable={stable} />);
  await render(<App key={stable} id={2} stable={stable} />);
}
```

```text
stable: false
  load 1
  load 1
  load 2
stable: true
  load 1
  load 2
```

Простіше за `useCallback`: оголосити `load` **усередині** ефекту. Запам'ятовувати функцію варто, лише коли вона потрібна й в іншому місці.

## 6. Власні хуки

Хук-бібліотека не знає, як ужиють її функції, тож віддає стабільні:

```jsx
const useToggle = (initial = false) => {
  const [on, setOn] = useState(initial);
  const toggle = useCallback(() => setOn((x) => !x), []);
  const open = useCallback(() => setOn(true), []);
  const close = useCallback(() => setOn(false), []);
  return { on, toggle, open, close };
};
const seen = new Set();
const App = () => {
  const { on, toggle } = useToggle();
  seen.add(toggle);
  return <button onClick={toggle}>{String(on)}</button>;
};
await render(<App />);
await click("false");
await click("true");
console.log("toggle functions:", seen.size);
```

```text
toggle functions: 1
```

А колбек, який хук **отримує**, загортайте у [`useEffectEvent`](07-useEffectEvent.md) — не змушуйте всіх писати `useCallback`.

## 7. Затримка й `useCallback`

`debounce(fn)` створює об'єкт із таймером. У тілі компонента він щоразу новий — затримка не працює:

```jsx
const debounce = (fn, ms) => {
  let id;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
};
const App = ({ stable }) => {
  const [query, setQuery] = useState("");
  const [once] = useState(() => debounce((q) => console.log("  ask", q), 200));
  const each = debounce((q) => console.log("  ask", q), 200);
  const change = ({ target }) => {
    setQuery(target.value);
    (stable ? once : each)(target.value);
  };
  return <input value={query} onChange={change} />;
};
for (const stable of [false, true]) {
  console.log("stable:", stable);
  await render(<App key={stable} stable={stable} />);
  for (const value of ["t", "te"]) await type(value);
  await sleep(300);
}
```

```text
stable: false
  ask t
  ask te
stable: true
  ask te
```

`useState(() => …)` тут надійніший за `useCallback(debounce(…), [])`: `useCallback` викликав би `debounce` щорендеру, а React має право колись забути результат.

## Кілька способів зрозуміти

**1. Як візитівка.** Щоранку друкувати нову з тим самим номером — партнер щоразу вноситиме «новий контакт». `useCallback` — роздавати ту саму картку, доки номер не змінився.

**2. Як `useMemo`.** Значенням може бути число, масив — або функція.

**3. Як лист із датою.** Запам'ятована функція пам'ятає день, коли її написали. Змінилися факти — напишіть нового листа (залежність).

### Ключовий приклад: тисяча рядків і вибір — трьома способами

```jsx
let renders = 0;
const ids = Array.from({ length: 1000 }, (_, i) => i);
const check = async (App) => {
  await render(<App key={App.name} />);
  await click("1");
  renders = 0;
  await click("2");
  console.log(App.name.padEnd(10), "rows rendered:", renders);
};

const Row = ({ id, selected, onSelect }) => {
  renders++;
  return (
    <button aria-pressed={selected} onClick={() => onSelect(id)}>
      {id}
    </button>
  );
};
const Simple = () => {
  const [selected, setSelected] = useState(null);
  return ids.map((id) => <Row key={id} id={id} selected={id === selected} onSelect={setSelected} />);
};
await check(Simple);

const FastRow = memo(Row);
const Memoised = () => {
  const [selected, setSelected] = useState(null);
  const select = useCallback((id) => setSelected((old) => (old === id ? null : id)), []);
  return ids.map((id) => <FastRow key={id} id={id} selected={id === selected} onSelect={select} />);
};
await check(Memoised);

const Delegated = () => {
  const [selected, setSelected] = useState(null);
  const rows = useMemo(
    () => ids.map((id) => <FastRow key={id} id={id} selected={false} onSelect={Boolean} />),
    [],
  );
  const pick = (event) => setSelected(Number(event.target.textContent));
  return (
    <section onClick={pick} data-selected={selected}>
      {rows}
    </section>
  );
};
await check(Delegated);
```

```text
Simple     rows rendered: 1000
Memoised   rows rendered: 2
Delegated  rows rendered: 0
```

- **Просто** ✓ для сотні рядків: усе зрозуміло.
- **`memo` + стабільна функція** ✓ — рендеряться два рядки: той, що втратив вибір, і той, що отримав. Зверніть увагу на `selected={id === selected}`: якби передавали сам `selected`, змінилися б **усі**.
- **Один обробник на список** — нуль рендерів, але виділення тепер треба малювати стилем, а не React. Для гігантських сіток.

**Урок:** `useCallback` — половина пари. Друга половина — `memo` і **вузькі пропси**.

### Передбачте

1. `<button onClick={useCallback(f, [])}>`: чи швидше? 2. `useCallback(f)` без масиву. 3. Чи стабільна `setState`?

*Міркування:* 1 — ні: `<button>` не порівнює пропси заради пропуску рендеру. 2 — нова щоразу. 3 — так, і без `useCallback`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `useCallback` без `memo` чи залежності | лише шум | прибрати |
| `[]`, хоча функція читає стан | застаріле значення | оновлювач або залежність |
| `useCallback(() => f(id), [id])` у циклі | порушення правил | `onSelect(id)` аргументом |
| `useCallback(debounce(f), [])` | `debounce` щорендеру | `useState(() => debounce(f))` |
| `memo` і `onClick={() => …}` на місці | `memo` марний | стабільна функція |
| обгорнути все «про запас» | важко читати | виміряти або React Compiler |

## Шпаргалка

```js
useCallback(fn, deps) === useMemo(() => fn, deps)
користь лише в парі: memo(дитина) + усі пропси стабільні;  або функція в deps
менше читати → стабільніше:  setX((old) => …),  dispatch,  аргумент
отримали колбек у хуку → useEffectEvent
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки різних функцій?

```jsx
const s = new Set();
const A = ({ x }) => {
  s.add(useCallback(() => {}, [x > 2]));
  return null;
};
for (const x of [1, 2, 3, 4]) await render(<A x={x} />);
console.log(s.size);
```

**2.** Що надрукує кнопка?

```jsx
const A = () => {
  const [n, set] = useState(0);
  const f = useCallback(() => {
    console.log(n);
    set(n + 1);
  }, []);
  return <button onClick={f}>go{n}</button>;
};
await render(<A />);
await click("go0");
await click("go1");
await click("go1");
```

**3.** Виправте попереднє, лишивши порожній масив.

```jsx
const A = () => {
  const [n, set] = useState(0);
  const f = useCallback(() => set((x) => x + 1), []);
  return <button onClick={f}>go{n}</button>;
};
await render(<A />);
await click("go0");
await click("go1");
console.log(text());
```

**4.** Запишіть `useCallback` через `useMemo`.

```jsx
const mine = (fn, deps) => useMemo(() => fn, deps);
const s = new Set();
const A = ({ x }) => {
  s.add(mine(() => x, [x]));
  return null;
};
await render(<A x={1} />);
await render(<A x={1} />);
await render(<A x={2} />);
console.log(s.size);
```

**5.** `memo`-дитина з `onClick={useCallback(…)}` і `style={{…}}`. Чи пропустить рендер?

```jsx
let r = 0;
const K = memo(() => {
  r++;
  return null;
});
const P = () => {
  const f = useCallback(() => {}, []);
  return <K onClick={f} style={{}} />;
};
await render(<P />);
await render(<P />);
console.log(r);
```

**6.** Чи варто обгортати обробник для звичайної `<input>`?

### Рівень 2. Рефакторинг

**7.** Позбудьтеся залежності `cart`: `useCallback((id) => setCart({ ...cart, [id]: 1 }), [cart])`.

**8.** Замініть п'ять колбеків одним.

```jsx
let r = 0;
const Row = memo(({ id, dispatch }) => {
  r++;
  return <button onClick={() => dispatch({ type: "remove", id })}>{id}</button>;
});
const A = () => {
  const [ids, d] = useReducer(
    (s, e) => (e.type === "remove" ? s.filter((x) => x !== e.id) : s),
    ["a", "b", "c"],
  );
  return ids.map((id) => <Row key={id} id={id} dispatch={d} />);
};
await render(<A />);
r = 0;
await click("a");
console.log(text(), r);
```

**9.** Потрібне свіже значення у стабільній функції, яку викликають із кліку.

```jsx
const A = () => {
  const [n, set] = useState(0);
  const box = useRef(n);
  useLayoutEffect(() => {
    box.current = n;
  });
  const say = useCallback(() => console.log(box.current), []);
  return (
    <>
      <button onClick={() => set(n + 1)}>add</button>
      <button onClick={say}>say</button>
    </>
  );
};
await render(<A />);
await click("add");
await click("add");
await click("say");
```

**10.** Стабільний об'єкт дій для контексту.

```jsx
const s = new Set();
const A = () => {
  const [n, set] = useState(0);
  const actions = useMemo(() => ({ add: () => set((x) => x + 1), reset: () => set(0) }), []);
  s.add(actions);
  return <button onClick={actions.add}>{`n${n}`}</button>;
};
await render(<A />);
await click("n0");
await click("n1");
console.log(s.size, text());
```

**11.** Колбек, що залежить від пропса, і `memo`: скільки рядків оновиться при зміні `mode`?

```jsx
let r = 0;
const Row = memo(({ onPick }) => {
  r++;
  return null;
});
const A = ({ mode }) => {
  const f = useCallback(() => mode, [mode]);
  return [1, 2, 3].map((i) => <Row key={i} onPick={f} />);
};
await render(<A mode="a" />);
r = 0;
await render(<A mode="a" />);
const same = r;
await render(<A mode="b" />);
console.log(same, r);
```

### Рівень 3. Міркування

**12.** `useCallback` рятує від повторного створення функцій. Правда?

**13.** Коли дві запам'ятовані функції гірші за жодну?

**14.** Функція-`ref` без `useCallback`: що станеться?

```jsx
let calls = 0;
const A = ({ x }) => (
  <p
    ref={(n) => {
      calls++;
      return () => {};
    }}
  >
    {x}
  </p>
);
await render(<A x={1} />);
await render(<A x={2} />);
console.log(calls);
```

**15.** Чому лінтер не вимагає `dispatch` у залежностях, але вимагає `onChange` з пропсів?

**16.** Чи потрібен `useCallback`, якщо ввімкнено React Compiler?

### Відповіді

1. `2`

2. Результат:

   ```text
   0
   0
   0
   ```

   Завжди `0`, і лічильник застряг на 1.

3. `go2`

4. `2`

5. `2`

   Ні: досить одного нестабільного пропса.

6. Ні. DOM-елементи не мають `memo`, а заміна обробника в React дешева.

7. `useCallback((id) => setCart((old) => ({ ...old, [id]: 1 })), [])`.

8. `bc 0`

9. `2`

   Коробка — запасний вихід. `useEffectEvent` тут не можна: виклик не з ефекту.

10. `1 n2`

11. `0 3`

   Зміна справжньої залежності оновлює всіх — і так має бути.

12. Ні. Функція в аргументі створюється щорендеру. Рятує лише **посилання** для того, хто порівнює.

13. Коли їхні залежності змінюються майже щорендеру: порівняння оплачено, а влучань немає.

14. `2`

   Нова функція — React прибирає стару й викликає нову. Для спостерігачів це зайва робота.

15. Про перший відомо, що він від `useReducer` і стабільний. Другий може бути якою завгодно функцією, тож може й змінитися.

16. Здебільшого ні: він запам'ятовує функції сам і точніше. Наявні обгортки не шкодять, видаляти їх поспіхом не треба.
