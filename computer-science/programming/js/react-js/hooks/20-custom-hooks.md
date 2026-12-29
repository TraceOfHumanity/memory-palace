# Власні хуки: винести логіку, а не розмітку

Два компоненти стежать за шириною вікна. Скопіювати `useState` + `useEffect` — отримати дві копії тих самих помилок. **Власний хук** — звичайна функція з назвою на `use`, що викликає інші хуки. Ні реєстрації, ні магії.

```js
const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);
```

Пов'язані нотатки: [01-rules-of-hooks.md](01-rules-of-hooks.md), [05-useEffect.md](05-useEffect.md), [07-useEffectEvent.md](07-useEffectEvent.md), [19-useDebugValue.md](19-useDebugValue.md).

## 1. Спільна логіка, окремий стан

```jsx
const useToggle = (initial = false) => {
  const [on, setOn] = useState(initial);
  const toggle = useCallback(() => setOn((x) => !x), []);
  return [on, toggle];
};
const Switch = ({ name }) => {
  const [on, toggle] = useToggle();
  return <button onClick={toggle}>{`${name} ${on}`}</button>;
};
await render(
  <>
    <Switch name="sound" /> <Switch name="light" />
  </>,
);
await click("sound false");
console.log(text());
```

```text
sound true light false
```

Кожен виклик — **власні комірки**, ніби код вписали на місце виклику. Хук не «спільний стан»: для спільного — підняти стан, [контекст](10-useContext.md) або [сховище](11-useSyncExternalStore.md).

Хук виконується з **кожним** рендером свого компонента і бачить свіжі аргументи.

## 2. Навіщо насправді

Не лише щоб не повторюватися. Хук ховає **як** і лишає **що**:

```jsx
const useDebounced = (value, ms) => {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setLate(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return late;
};
const App = () => {
  const [query, setQuery] = useState("");
  const late = useDebounced(query, 200);
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <output>{late || "-"}</output>
    </>
  );
};
await render(<App />);
await type("t");
await type("tea");
console.log("now:", $("output").textContent);
await sleep(300);
console.log("later:", $("output").textContent);
```

```text
now: -
later: tea
```

`App` читається як опис: «запит; той самий запит із затримкою». Ефект заховано, і замінити його — справа одного файла.

## 3. Що повертати

| Форма | Коли |
|---|---|
| одне значення | `useOnline()` |
| масив | два значення, яким дадуть різні імена: `[on, toggle]` |
| об'єкт | три й більше; можна взяти лише потрібне |

Функції — стабільні (`useCallback`), бо ви не знаєте, чи потраплять вони в залежності.

```jsx
const useList = (initial = []) => {
  const [items, setItems] = useState(initial);
  const actions = useMemo(
    () => ({
      add: (item) => setItems((old) => [...old, item]),
      removeAt: (index) => setItems((old) => old.toSpliced(index, 1)),
      clear: () => setItems([]),
    }),
    [],
  );
  return { items, ...actions };
};
const App = () => {
  const { items, add, removeAt } = useList(["tea"]);
  return (
    <>
      <output>{items.join()}</output>
      <button onClick={() => add("mug")}>add</button>
      <button onClick={() => removeAt(0)}>remove first</button>
    </>
  );
};
await render(<App />);
await click("add");
await click("remove first");
console.log($("output").textContent);
```

```text
mug
```

## 4. Функції на вході

Отриманий колбек не повинен перезапускати ефект:

```jsx
let subscriptions = 0;
const useKey = (key, handler) => {
  const onKey = useEffectEvent(handler);
  useEffect(() => {
    subscriptions++;
    const listen = (event) => event.key === key && onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [key]);
};
const App = () => {
  const [n, setN] = useState(0);
  useKey("ArrowUp", () => setN(n + 1));
  return <p>{n}</p>;
};
await render(<App />);
for (let i = 0; i < 3; i++) {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
  await settle();
}
console.log(text(), "subscriptions:", subscriptions);
```

```text
3 subscriptions: 1
```

Користувач хука пише звичайну стрілку й не думає про `useCallback`.

## 5. Хуки з хуків

```jsx
const useStored = (key, initial) => {
  const [value, setValue] = useState(() => JSON.parse(localStorage.getItem(key)) ?? initial);
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
};
const useMedia = (query) => {
  const subscribe = useCallback(
    (notify) => {
      const list = matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
};
const useTheme = () => {
  const [choice, setChoice] = useStored("theme", "system");
  const systemDark = useMedia("(prefers-color-scheme: dark)");
  const theme = choice === "system" ? (systemDark ? "dark" : "light") : choice;
  return { theme, choice, setChoice };
};
const App = () => {
  const { theme, choice, setChoice } = useTheme();
  return (
    <>
      <output>{`${choice} → ${theme}`}</output>
      <button onClick={() => setChoice("dark")}>dark</button>
    </>
  );
};
await render(<App />);
console.log($("output").textContent);
await click("dark");
console.log($("output").textContent, localStorage.getItem("theme"));
```

```text
system → light
dark → dark "dark"
```

`useTheme` не знає ні про `localStorage`, ні про `matchMedia`. Кожен шар можна перевірити окремо.

## 6. Коли хук не потрібен

- **Немає хуків усередині** — це звичайна функція. `useFormatDate(date)` → `formatDate(date)`: її можна викликати і в циклі, і в умові.
- **Обгортка над ефектом узагалі**: `useMount(fn)`, `useUpdateEffect(fn)`. Вони ховають залежності від лінтера, а з ними — помилки. Називайте хук за **призначенням**: `useChatRoom`, `useAnalytics`.
- **Уживається раз і короткий** — лишіть на місці.

```jsx
const useMount = (fn) => {
  useEffect(() => {
    fn();
  }, []);
};
const Room = ({ id }) => {
  useMount(() => console.log("connect to", id));
  return null;
};
await render(<Room id="tea" />);
await render(<Room id="mugs" />);
console.log("nobody connected to mugs");
```

```text
connect to tea
nobody connected to mugs
```

## 7. Перевірити хук

Тестувальна бібліотека дає `renderHook`. Усередині — крихітний компонент:

```jsx
const renderHook = async (useHook, initial) => {
  const result = { current: null };
  const Probe = ({ value }) => {
    const current = useHook(value);
    useLayoutEffect(() => {
      result.current = current;
    });
    return null;
  };
  await render(<Probe value={initial} />);
  return { result, rerender: (value) => render(<Probe value={value} />) };
};
const usePrevious = (value) => {
  const [pair, setPair] = useState({ now: value, before: undefined });
  if (pair.now !== value) setPair({ now: value, before: pair.now });
  return pair.now === value ? pair.before : pair.now;
};
const { result, rerender } = await renderHook(usePrevious, 1);
console.log(result.current);
await rerender(2);
console.log(result.current);
await rerender(2);
console.log(result.current);
await rerender(5);
console.log(result.current);
```

```text
undefined
1
1
2
```

Перевіряйте поведінку (що повернув після зміни), а не кількість рендерів.

## 8. Набір, який варто вміти написати

| Хук | Основа |
|---|---|
| `useToggle`, `useList`, `useStep` | `useState` |
| `useDebounced`, `useInterval`, `useTimeout` | `useEffect` + `useEffectEvent` |
| `useMedia`, `useOnline`, `useStore` | `useSyncExternalStore` |
| `useEventListener`, `useOutsideClick` | `useEffect` + `useEffectEvent` |
| `useSize`, `useIntersection` | функція-`ref` з прибиранням |
| `usePrevious` | `useState` у рендері |

```jsx
const useSize = () => {
  const [size, setSize] = useState(null);
  const ref = useCallback((node) => {
    const observer = new ResizeObserver(([entry]) => setSize(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
};
const App = ({ width }) => {
  const [ref, size] = useSize();
  return (
    <div ref={ref} style={{ width }}>
      {size}
    </div>
  );
};
await render(<App width={120} />);
await sleep(60);
console.log(text());
await render(<App width={300} />);
await sleep(60);
console.log(text());
```

```text
120
300
```

## Кілька способів зрозуміти

**1. Як рецепт соусу.** Кожен кухар варить свою порцію за тим самим рецептом. Рецепт спільний, соус — ні.

**2. Як вставка коду.** Подумки замініть виклик тілом хука — і зрозумієте все: порядок комірок, залежності, рендери.

**3. Як межа між «що» і «як».** Компонент каже «я хочу знати ширину», хук знає, як її дізнатися.

### Ключовий приклад: закрити меню кліком повз — трьома способами

```jsx
const added = { count: 0 };
const original = document.addEventListener.bind(document);
document.addEventListener = (type, ...rest) => {
  if (type === "pointerdown") added.count++;
  original(type, ...rest);
};
const press = async (target) => {
  target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await settle();
};
const check = async (App) => {
  added.count = 0;
  await render(<App key={App.name} />);
  await press($("menu"));
  const inside = Boolean($("menu"));
  await click("tick0");
  await click("tick1");
  await press(document.body);
  console.log(
    App.name.padEnd(8),
    "inside keeps:",
    inside,
    "| outside closes:",
    !$("menu"),
    "| listeners:",
    added.count,
  );
};
const Tick = ({ n, setN }) => <button onClick={() => setN(n + 1)}>{`tick${n}`}</button>;

const Inline = () => {
  const [open, setOpen] = useState(true);
  const [n, setN] = useState(0);
  const menu = useRef(null);
  useEffect(() => {
    if (!open) return;
    const listen = (event) => !menu.current.contains(event.target) && setOpen(false);
    document.addEventListener("pointerdown", listen);
    return () => document.removeEventListener("pointerdown", listen);
  }, [open]);
  return (
    <>
      {open && <menu ref={menu}>items</menu>}
      <Tick n={n} setN={setN} />
    </>
  );
};
await check(Inline);

const useOutsideNaive = (ref, handler) => {
  useEffect(() => {
    const listen = (event) => ref.current && !ref.current.contains(event.target) && handler(event);
    document.addEventListener("pointerdown", listen);
    return () => document.removeEventListener("pointerdown", listen);
  }, [ref, handler]);
};
const Naive = () => {
  const [open, setOpen] = useState(true);
  const [n, setN] = useState(0);
  const menu = useRef(null);
  useOutsideNaive(menu, () => setOpen(false));
  return (
    <>
      {open && <menu ref={menu}>items</menu>}
      <Tick n={n} setN={setN} />
    </>
  );
};
await check(Naive);

const useOutsideStable = (ref, isActive, handler) => {
  const onOutside = useEffectEvent(handler);
  useEffect(() => {
    if (!isActive) return;
    const listen = (event) => !ref.current?.contains(event.target) && onOutside(event);
    document.addEventListener("pointerdown", listen);
    return () => document.removeEventListener("pointerdown", listen);
  }, [ref, isActive]);
};
const Stable = () => {
  const [open, setOpen] = useState(true);
  const [n, setN] = useState(0);
  const menu = useRef(null);
  useOutsideStable(menu, open, () => setOpen(false));
  return (
    <>
      {open && <menu ref={menu}>items</menu>}
      <Tick n={n} setN={setN} />
    </>
  );
};
await check(Stable);
```

```text
Inline   inside keeps: true | outside closes: true | listeners: 1
Naive    inside keeps: true | outside closes: true | listeners: 4
Stable   inside keeps: true | outside closes: true | listeners: 1
```

- **На місці** ✓ — для одного меню досить.
- **Наївний хук** — працює, але перепідписується щорендеру: користувач передав звичайну стрілку.
- **Хук із подією ефекту** ✓ — одна підписка, і лише поки меню відкрите.

**Урок:** добрий хук прощає користувачеві звичайний код. Якщо в описі доводиться писати «загорніть обробник у `useCallback`» — виправте хук.

### Передбачте

1. Два компоненти викликали `useToggle()`. Один перемкнули. Інший? 2. Хук повертає `{ value, set }` — новий об'єкт щоразу. Коли це шкодить? 3. Чи можна викликати власний хук в `if`?

*Міркування:* 1 — без змін. 2 — коли об'єкт цілим кладуть у залежності або передають у `memo`. 3 — ні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| чекати спільного стану | у кожного свій | контекст, сховище |
| назва без `use` | лінтер не перевіряє правил | `use…` |
| `use…` без хуків усередині | зайві обмеження | звичайна функція |
| `useMount`, `useUpdateEffect` | приховані залежності | хук за призначенням |
| нестабільні функції назовні | зайві ефекти в користувача | `useCallback` |
| колбек у залежностях | перепідписки | `useEffectEvent` |
| хук на 200 рядків із 15 параметрами | не прочитати | кілька малих |

## Шпаргалка

```js
const useX = (args) => { …хуки…; return value | [a, setA] | { … }; };
логіка спільна, стан окремий;   виклик ≈ вписати тіло на місце
назовні: стабільні функції      на вході: useEffectEvent(handler)
назва — про призначення (useChatRoom), не про механізм (useMount)
немає хуків усередині → звичайна функція
```

## Задачі для закріплення

### Рівень 1. Стан

**1.** `useStep(total)`: далі, назад, у межах.

```jsx
const useStep = (total) => {
  const [s, set] = useState(0);
  return {
    step: s,
    next: useCallback(() => set((x) => Math.min(x + 1, total - 1)), [total]),
    back: useCallback(() => set((x) => Math.max(x - 1, 0)), []),
  };
};
const A = () => {
  const { step, next, back } = useStep(3);
  return (
    <>
      <output>{step}</output>
      <button onClick={next}>next</button>
      <button onClick={back}>back</button>
    </>
  );
};
await render(<A />);
for (const l of ["next", "next", "next", "back"]) await click(l);
console.log($("output").textContent);
```

**2.** `useField`: значення й готові пропси для поля.

```jsx
const useField = (init) => {
  const [value, set] = useState(init);
  return { value, props: { value, onChange: (e) => set(e.target.value) } };
};
const A = () => {
  const f = useField("a");
  return (
    <>
      <input {...f.props} />
      <output>{f.value}</output>
    </>
  );
};
await render(<A />);
await type("tea");
console.log($("output").textContent);
```

**3.** `useSet`.

```jsx
const useSet = (init) => {
  const [s, set] = useState(() => new Set(init));
  const toggle = useCallback((x) => set((o) => o.symmetricDifference(new Set([x]))), []);
  return [s, toggle];
};
const A = () => {
  const [s, toggle] = useSet(["a"]);
  return (
    <>
      <output>{[...s].join()}</output>
      <button
        onClick={() => {
          toggle("b");
          toggle("a");
        }}
      >
        go
      </button>
    </>
  );
};
await render(<A />);
await click("go");
console.log($("output").textContent);
```

**4.** Чи хук це: `const useFullName = (u) => u.first + " " + u.last`?

**5.** Скасування й повтор: `useHistory`.

```jsx
const useHistory = (init) => {
  const [h, set] = useState({ past: [], now: init, next: [] });
  return {
    value: h.now,
    push: (v) => set((o) => ({ past: [...o.past, o.now], now: v, next: [] })),
    undo: () =>
      set((o) =>
        o.past.length ? { past: o.past.slice(0, -1), now: o.past.at(-1), next: [o.now, ...o.next] } : o,
      ),
    redo: () =>
      set((o) => (o.next.length ? { past: [...o.past, o.now], now: o.next[0], next: o.next.slice(1) } : o)),
  };
};
const A = () => {
  const h = useHistory("a");
  return (
    <>
      <output>{h.value}</output>
      <button onClick={() => h.push(`${h.value}b`)}>push</button>
      <button onClick={h.undo}>undo</button>
      <button onClick={h.redo}>redo</button>
    </>
  );
};
await render(<A />);
const log = [];
for (const l of ["push", "push", "undo", "undo", "undo", "redo"]) {
  await click(l);
  log.push($("output").textContent);
}
console.log(log.join(" "));
```

### Рівень 2. Світ довкола

**6.** `useInterval` зі свіжим колбеком і паузою.

```jsx
const useInterval = (fn, ms) => {
  const tick = useEffectEvent(fn);
  useEffect(() => {
    if (ms === null) return;
    const t = setInterval(() => tick(), ms);
    return () => clearInterval(t);
  }, [ms]);
};
const A = ({ on }) => {
  const [n, set] = useState(0);
  useInterval(() => set(n + 1), on ? 100 : null);
  return <p>{n > 1 ? "many" : n}</p>;
};
await render(<A on />);
await sleep(450);
console.log(text());
```

**7.** `useTitle(title)`, що повертає попередній заголовок після закриття.

```jsx
document.title = "home";
const useTitle = (t) => {
  useEffect(() => {
    const old = document.title;
    document.title = t;
    return () => {
      document.title = old;
    };
  }, [t]);
};
const A = () => {
  useTitle("cart");
  return null;
};
await render(<A />);
const a = document.title;
await unmount();
console.log(a, document.title);
```

**8.** `useIntersection`: чи видно елемент.

```jsx
const useSeen = () => {
  const [seen, set] = useState(false);
  const ref = useCallback((n) => {
    const o = new IntersectionObserver(([e]) => set(e.isIntersecting));
    o.observe(n);
    return () => o.disconnect();
  }, []);
  return [ref, seen];
};
const A = () => {
  const [ref, seen] = useSeen();
  return (
    <>
      <b>{String(seen)}</b>
      <div style={{ height: 3000 }} />
      <p ref={ref}>end</p>
    </>
  );
};
await render(<A />);
await sleep(80);
const a = $("b").textContent;
window.scrollTo(0, 5000);
await sleep(120);
console.log(a, $("b").textContent);
```

**9.** `useAsync`: стан проміса без перегонів.

```jsx
const useAsync = (fn, key) => {
  const [s, set] = useState({ key: null });
  const run = useEffectEvent(fn);
  useEffect(() => {
    let on = true;
    run(key).then(
      (data) => on && set({ key, data }),
      (error) => on && set({ key, error }),
    );
    return () => {
      on = false;
    };
  }, [key]);
  return s.key === key ? s : { loading: true };
};
const A = ({ id }) => {
  const s = useAsync(async (id) => {
    await sleep(id === 1 ? 120 : 10);
    return `u${id}`;
  }, id);
  return s.loading ? "loading" : s.data;
};
await render(<A id={1} />);
await render(<A id={2} />);
await sleep(200);
console.log(text());
```

**10.** `useLocalStorage`, узгоджений між двома компонентами.

```jsx
const l = new Set();
const useStored = (k, d) => {
  const raw = useSyncExternalStore(
    (n) => (l.add(n), () => l.delete(n)),
    () => localStorage.getItem(k),
  );
  const value = useMemo(() => (raw === null ? d : JSON.parse(raw)), [raw, d]);
  return [
    value,
    (v) => {
      localStorage.setItem(k, JSON.stringify(v));
      l.forEach((n) => n());
    },
  ];
};
const B = () => {
  const [n, set] = useStored("n", 0);
  return <button onClick={() => set(n + 1)}>{`n${n}`}</button>;
};
await render(
  <>
    <B />
    <B />
  </>,
);
await click("n0");
console.log(text());
```

### Рівень 3. Рев'ю

**11.** Що не так: `const useUser = async () => { const [u] = useState(); … }`?

**12.** Хук повертає 12 полів. Як переробити?

**13.** `useData(url)` із параметром `options = {}`: чому ефект усередині зациклиться?

```jsx
let n = 0;
const useData = (url, options = {}) => {
  const [, set] = useState(0);
  useEffect(() => {
    if (n++ < 5) set((x) => x + 1);
  }, [url, options]);
};
const A = () => {
  useData("/x");
  return null;
};
await render(<A />);
await sleep(100);
console.log(n);
```

**14.** Де має жити перевірка прав: у хуку `useCan(action)` чи в компоненті?

**15.** Перетворіть пропс-функцію `render` на хук: `<Mouse>{({ x }) => …}</Mouse>`.

```jsx
const useMouse = () => {
  const [p, set] = useState({ x: 0 });
  useEffect(() => {
    const c = new AbortController();
    window.addEventListener("pointermove", (e) => set({ x: e.clientX }), { signal: c.signal });
    return () => c.abort();
  }, []);
  return p;
};
const A = () => `x=${useMouse().x}`;
await render(<A />);
window.dispatchEvent(new PointerEvent("pointermove", { clientX: 42 }));
await settle();
console.log(text());
```

### Відповіді

1. `1`

2. `tea`

3. `b`

4. Ні. Перейменуйте на `fullName` — і її можна буде викликати де завгодно.

5. `ab abb ab a a ab`

6. `many`

7. `cart home`

8. `false true`

9. `u2`

   У справжньому застосунку — бібліотека запитів або [`use`](14-use.md).

10. `n1n1`

11. Хук не може бути `async`: після `await` рендер давно скінчився, а компонент отримає проміс замість значення.

12. Розділити за причинами змін (дані, вибір, сторінки) на кілька хуків. Компонент складе потрібні.

13. `6`

   Типове значення `{}` створюється щовиклику. Винесіть сталу за межі функції або беріть окремі поля.

14. Хук добре дає **відповідь** для вигляду (сховати кнопку). Справжня перевірка — на сервері.

15. `x=42`

   До хуків логіку ділили через функції-діти й обгортки. Хук не додає рівнів у дерево.
