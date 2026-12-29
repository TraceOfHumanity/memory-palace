# `useSyncExternalStore`: показати те, чим володіє не React

Чи є мережа? Яка ширина екрана? Що в сховищі Redux? Ці значення живуть **поза** React: вони змінюються, коли схочуть, і React про це не знає. Цей хук каже йому дві речі: **як довідатися про зміну** і **як прочитати поточне**.

```js
const online = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
```

Пов'язані нотатки: [05-useEffect.md](05-useEffect.md), [10-useContext.md](10-useContext.md), [12-useTransition.md](12-useTransition.md).

## 1. Дві функції

```jsx
const createStore = (value) => {
  const listeners = new Set();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((notify) => notify());
    },
    subscribe: (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    size: () => listeners.size,
  };
};
const cart = createStore(0);
const Badge = () => <b>{useSyncExternalStore(cart.subscribe, cart.get)}</b>;
await render(
  <>
    <Badge />
    <Badge />
  </>,
);
cart.set(3);
await settle();
console.log(text(), "listeners:", cart.size());
await unmount();
console.log("after closing:", cart.size());
```

```text
33 listeners: 2
after closing: 0
```

- **`subscribe(notify)`** — підписатися; повернути функцію відписки. `notify` дає React, а **викликає** сховище, коли щось змінилося.
- **`getSnapshot()`** — поточне значення. React порівнює його з попереднім через `Object.is`; різне — рендер.

Двадцять рядків — і у вас справжнє сховище стану: його можна змінювати звідки завгодно, навіть не з React.

## 2. Події браузера

```jsx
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
const App = () => <p>{useMedia("(min-width: 100px)") ? "wide" : "narrow"}</p>;
await render(<App />);
console.log(text());

const onlineStore = {
  subscribe: (notify) => {
    const controller = new AbortController();
    for (const name of ["online", "offline"])
      window.addEventListener(name, notify, { signal: controller.signal });
    return () => controller.abort();
  },
  get: () => navigator.onLine,
};
const Status = () => (
  <p>{useSyncExternalStore(onlineStore.subscribe, onlineStore.get) ? "online" : "offline"}</p>
);
await render(<Status />);
console.log(text());
```

```text
wide
online
```

## 3. Головна пастка: новий знімок щоразу

`getSnapshot` має повертати **те саме**, доки нічого не змінилося. Новий масив чи об'єкт — «знову змінилося», і так без кінця:

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message.slice(0, 29) };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
const todos = [
  { text: "tea", done: true },
  { text: "mug", done: false },
];
const subscribe = () => () => {};
const Broken = () => useSyncExternalStore(subscribe, () => todos.filter((todo) => todo.done)).length;
await render(
  <Boundary key="1">
    <Broken />
  </Boundary>,
);
console.log(text());
const Fixed = () => {
  const all = useSyncExternalStore(subscribe, () => todos);
  const done = useMemo(() => all.filter((todo) => todo.done), [all]);
  return done.length;
};
await render(
  <Boundary key="2">
    <Fixed />
  </Boundary>,
);
console.log(text());
```

```text
error: The result of getSnapshot should be cached to avoid an infinite loop
error: Error: Maximum update depth exceeded. This can happen when a component repeatedly calls setState inside componentWillUpdate or componentDidUpdate. React limits the number of nested updates to prevent infinite loops.
Maximum update depth exceeded
1
```

Правило: знімок — **саме сховище або просте значення з нього**; похідне рахуйте в рендері.

Зворотна помилка — змінювати дані **на місці**: посилання те саме, і React нічого не помітить. Сховище має бути незмінним, як і стан.

## 4. Вибірка

Просте значення дає вибіркову підписку: компонент оновлюється, лише коли змінилося **його** поле:

```jsx
const createStore = (state) => {
  const listeners = new Set();
  return {
    get: () => state,
    set: (part) => {
      state = { ...state, ...part };
      listeners.forEach((notify) => notify());
    },
    subscribe: (notify) => (listeners.add(notify), () => listeners.delete(notify)),
  };
};
const store = createStore({ user: "Ann", clicks: 0 });
const useStore = (select) => useSyncExternalStore(store.subscribe, () => select(store.get()));
const renders = { user: 0, clicks: 0 };
const User = () => {
  renders.user++;
  return useStore((state) => state.user);
};
const Clicks = () => {
  renders.clicks++;
  return useStore((state) => state.clicks);
};
await render(
  <>
    <User /> <Clicks />
  </>,
);
for (let i = 1; i <= 3; i++) {
  store.set({ clicks: i });
  await settle();
}
console.log(text(), renders);
```

```text
Ann 3 { user: 1, clicks: 4 }
```

Це майже вся бібліотека **Zustand**.

## 5. Нестабільна `subscribe`

Функція, оголошена в компоненті, щорендеру нова — React перепідписується:

```jsx
let subscriptions = 0;
const outside = () => {
  subscriptions++;
  return () => {};
};
const Inside = ({ n }) => {
  useSyncExternalStore(
    (notify) => outside(notify),
    () => 1,
  );
  return n;
};
const Outside = ({ n }) => {
  useSyncExternalStore(outside, () => 1);
  return n;
};
for (const App of [Inside, Outside]) {
  subscriptions = 0;
  for (const n of [1, 2, 3]) await render(<App n={n} />);
  console.log(App.name, "subscriptions:", subscriptions);
}
```

```text
Inside subscriptions: 3
Outside subscriptions: 1
```

Оголошуйте `subscribe` за межами компонента; залежить від пропса — `useCallback`.

## 6. Чому не `useState` + `useEffect`

Три причини:

1. **Прогалина.** Між першим рендером і підпискою значення могло змінитися. Хук перевіряє знімок ще раз після підписки.
2. **Розрив** (tearing). Конкурентний рендер можна призупинити. Якщо сховище зміниться посеред нього, верх сторінки покаже старе, а низ — нове. Хук помічає це й перемальовує все **синхронно**.
3. **Сервер** — є місце для серверного знімка.

```jsx
const makeStore = () => {
  let value = "old";
  const listeners = new Set();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((notify) => notify());
    },
    subscribe: (notify) => (listeners.add(notify), () => listeners.delete(notify)),
  };
};
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const torn = async (title, useValue) => {
  const store = makeStore();
  const views = new Set();
  const Cell = () => {
    slow(15);
    return <i>{useValue(store)}</i>;
  };
  const App = () => {
    const [shown, setShown] = useState(false);
    useLayoutEffect(() => {
      const cells = [...document.querySelectorAll("main i")].map((node) => node.textContent);
      if (cells.length) views.add(new Set(cells).size === 1 ? "consistent" : "torn");
    });
    return (
      <>
        <button onClick={() => startTransition(() => setShown(true))}>show</button>
        {shown && Array.from({ length: 12 }, (_, i) => <Cell key={i} />)}
      </>
    );
  };
  await render(<App key={title} />);
  $("button").click();
  await sleep(60);
  store.set("new");
  await sleep(700);
  console.log(title.padEnd(20), [...views]);
};
await torn("effect + state", (store) => {
  const [value, setValue] = useState(store.get);
  useEffect(() => {
    setValue(store.get());
    return store.subscribe(() => setValue(store.get()));
  }, [store]);
  return value;
});
await torn("useSyncExternalStore", (store) => useSyncExternalStore(store.subscribe, store.get));
```

```text
effect + state       ["torn"]
useSyncExternalStore ["consistent"]
```

У першому варіанті на екрані на мить стояли `old` і `new` поруч.

**Ціна:** оновлення зовнішнього сховища завжди термінове. Загорнути його в `startTransition` можна, але перерваним воно не буде.

## 7. Сервер і гідратація

На сервері немає `window`. Третій аргумент каже, що показати там **і під час першого рендеру в браузері** — щоб розмітка збіглася:

```jsx
localStorage.setItem("theme", "dark");
const subscribe = (notify) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
const useTheme = () =>
  useSyncExternalStore(
    subscribe,
    () => localStorage.getItem("theme"),
    () => "light",
  );
const seen = [];
const App = () => {
  const theme = useTheme();
  seen.push(theme);
  return <p>{theme}</p>;
};
const box = document.body.appendChild(document.createElement("div"));
box.innerHTML = renderToString(<App />);
console.log("server:", box.innerHTML);
seen.length = 0;
hydrateRoot(box, <App />);
await settle();
console.log("browser:", seen, box.innerHTML);
```

```text
server: <p>light</p>
browser: ["light", "dark"] <p>dark</p>
```

Без третього аргументу `renderToString` кине помилку.

## Кілька способів зрозуміти

**1. Як газета.** `subscribe` — «кладіть у скриньку, коли вийде номер». `getSnapshot` — прочитати поточний. Дзвінок поштаря не каже **що** нового — лише «подивіться».

**2. Як перекладач на кордоні.** З одного боку світ, що змінюється коли завгодно; з іншого — React зі знімками. Хук робить зі змінного — знімок.

**3. Як ефект із гарантіями.** Підписка, відписка, перевірка прогалини, захист від розриву, сервер — усе, що ви писали б в ефекті, і те, що забули б.

### Ключовий приклад: тема у двох вкладках — трьома способами

Подія `storage` приходить лише в **інші** вкладки. У своїй — треба сповістити самому.

```jsx
const check = async (App) => {
  localStorage.setItem("theme", "light");
  await render(<App key={App.name} />);
  await click("dark");
  const own = $("output").textContent;
  localStorage.setItem("theme", "blue");
  window.dispatchEvent(new StorageEvent("storage", { key: "theme" }));
  await settle();
  console.log(App.name.padEnd(8), "own change:", own, "| other tab:", $("output").textContent);
};
const View = ({ themes, set }) => (
  <>
    <output>{themes.join()}</output>
    <button onClick={() => set("dark")}>dark</button>
  </>
);

const useLocal = () => {
  const [theme, setTheme] = useState(() => localStorage.getItem("theme"));
  return [theme, (next) => (localStorage.setItem("theme", next), setTheme(next))];
};
const State = () => {
  const [a, set] = useLocal();
  const [b] = useLocal();
  return <View themes={[a, b]} set={set} />;
};
await check(State);

const useEffectful = () => {
  const [theme, setTheme] = useLocal();
  useEffect(() => {
    const update = () => setTheme(localStorage.getItem("theme"));
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);
  return [theme, setTheme];
};
const Effect = () => {
  const [a, set] = useEffectful();
  const [b] = useEffectful();
  return <View themes={[a, b]} set={set} />;
};
await check(Effect);

const listeners = new Set();
const subscribe = (notify) => {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
};
const setStored = (next) => {
  localStorage.setItem("theme", next);
  listeners.forEach((notify) => notify());
};
const useStored = () => [useSyncExternalStore(subscribe, () => localStorage.getItem("theme")), setStored];
const Store = () => {
  const [a, set] = useStored();
  const [b] = useStored();
  return <View themes={[a, b]} set={set} />;
};
await check(Store);
```

```text
State    own change: dark,light | other tab: dark,light
Effect   own change: dark,light | other tab: blue,blue
Store    own change: dark,dark | other tab: blue,blue
```

- **Стан** — кожен виклик хука має **власну копію**: змінили одну, друга не знає.
- **Ефект зі `storage`** — інші вкладки чує, а сусіда в своїй — ні.
- **Одне сховище** ✓ — правда одна (`localStorage`), копій немає.

**Урок:** помилка перших двох — **копія**. Не копіюйте зовнішнє у стан — читайте його.

### Передбачте

1. `getSnapshot: () => [...list]`. 2. `store.items.push(x)` і сповістили. Чи оновиться? 3. `getSnapshot: () => Date.now()`.

*Міркування:* 1 — нескінченний цикл. 2 — ні: посилання те саме. 3 — теж цикл: щоразу інше; округліть і підпишіться на `setInterval`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| новий об'єкт у `getSnapshot` | нескінченні рендери | повертати збережене |
| зміна сховища на місці | екран не оновився | незмінні оновлення |
| `subscribe` у компоненті | перепідписка щорендеру | за межами або `useCallback` |
| `subscribe` без відписки | витік | повертати функцію |
| немає серверного знімка | помилка на сервері | третій аргумент |
| для звичайного стану React | складніше без користі | `useState` |

## Шпаргалка

```js
useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot?)
subscribe(notify) → функція відписки;   стабільна
getSnapshot() → ТЕ САМЕ, доки не змінилося;   просте значення або посилання
вибірка:  () => store.get().user    похідне: useMemo у рендері
зовнішнє оновлення завжди термінове
```

## Задачі для закріплення

### Рівень 1. Підписка

**1.** Видимість вкладки.

```jsx
const useVisible = () =>
  useSyncExternalStore(
    (n) => {
      document.addEventListener("visibilitychange", n);
      return () => document.removeEventListener("visibilitychange", n);
    },
    () => document.visibilityState,
  );
await render(<p>{createElement(() => useVisible())}</p>);
console.log(text());
```

**2.** Знайдіть помилку: `subscribe: (n) => listeners.add(n)`.

**3.** Хеш адреси.

```jsx
const useHash = () =>
  useSyncExternalStore(
    (n) => {
      addEventListener("hashchange", n);
      return () => removeEventListener("hashchange", n);
    },
    () => location.hash,
  );
const A = () => <p>{useHash() || "none"}</p>;
await render(<A />);
const a = text();
location.hash = "tea";
await sleep(50);
console.log(a, text());
```

**4.** Годинник, що оновлюється раз на секунду, без циклу.

```jsx
const useSeconds = () =>
  useSyncExternalStore(
    (n) => {
      const t = setInterval(n, 200);
      return () => clearInterval(t);
    },
    () => Math.floor(Date.now() / 1000),
  );
const A = () => <p>{useSeconds() > 1e9 ? "ticking" : "?"}</p>;
await render(<A />);
console.log(text());
```

**5.** Скільки рендерів, якщо сповістили без зміни?

```jsx
const l = new Set();
let r = 0;
const A = () => {
  r++;
  return useSyncExternalStore(
    (n) => (l.add(n), () => l.delete(n)),
    () => 5,
  );
};
await render(<A />);
r = 0;
l.forEach((n) => n());
await settle();
console.log(r);
```

### Рівень 2. Сховище

**6.** Сховище з функцією-оновлювачем.

```jsx
const create = (s) => {
  const l = new Set();
  return {
    get: () => s,
    set: (f) => {
      const n = typeof f === "function" ? f(s) : f;
      if (Object.is(n, s)) return;
      s = n;
      l.forEach((x) => x());
    },
    sub: (n) => (l.add(n), () => l.delete(n)),
  };
};
const c = create(0);
const A = () => (
  <button onClick={() => c.set((x) => x + 1)}>{`n${useSyncExternalStore(c.sub, c.get)}`}</button>
);
await render(<A />);
await click("n0");
await click("n1");
console.log(text(), c.get());
```

**7.** Вибірка об'єкта з кількох полів без циклу.

```jsx
const s = { a: 1, b: 2, c: 3 };
const shallow = (x, y) => Object.keys(x).every((k) => Object.is(x[k], y[k]));
const usePick = (keys) => {
  const last = useRef(null);
  return useSyncExternalStore(
    () => () => {},
    () => {
      const n = Object.fromEntries(keys.map((k) => [k, s[k]]));
      return (last.current = last.current && shallow(n, last.current) ? last.current : n);
    },
  );
};
const A = () => JSON.stringify(usePick(["a", "c"]));
await render(<A />);
console.log(text());
```

**8.** Збереження сховища в `localStorage`.

```jsx
const create = (key, start) => {
  let s = JSON.parse(localStorage.getItem(key)) ?? start;
  const l = new Set();
  return {
    get: () => s,
    set: (n) => {
      s = n;
      localStorage.setItem(key, JSON.stringify(n));
      l.forEach((x) => x());
    },
    sub: (n) => (l.add(n), () => l.delete(n)),
  };
};
create("k", { n: 0 }).set({ n: 5 });
console.log(create("k", { n: 0 }).get());
```

**9.** Чому `getSnapshot: () => JSON.parse(localStorage.getItem("x"))` зациклиться?

**10.** Стан мережі запиту поза React: покажіть в інтерфейсі кількість активних.

```jsx
let n = 0;
const l = new Set();
const bump = (d) => {
  n += d;
  l.forEach((x) => x());
};
const track = async (p) => {
  bump(1);
  try {
    return await p;
  } finally {
    bump(-1);
  }
};
const A = () => (
  <p>
    {useSyncExternalStore(
      (x) => (l.add(x), () => l.delete(x)),
      () => n,
    )}
  </p>
);
await render(<A />);
track(sleep(150));
track(sleep(80));
await settle();
const a = text();
await sleep(200);
console.log(a, text());
```

### Рівень 3. Міркування

**11.** Що кине сервер без третього аргументу?

```jsx
const A = () =>
  useSyncExternalStore(
    () => () => {},
    () => 1,
  );
try {
  renderToString(<A />);
} catch (e) {
  console.log(e.message.slice(0, 41));
}
```

**12.** Коли сховище поза React краще за `useState` нагорі?

**13.** Модульне сховище й серверний рендер: у чому небезпека?

**14.** Чому після зміни сховища React малює синхронно?

**15.** Чи потрібен цей хук для прокрутки, якщо позиція впливає лише на стиль?

### Відповіді

1. `visible`

2. Повертається сама множина, а не функція відписки. Потрібно `(n) => { listeners.add(n); return () => listeners.delete(n); }`.

3. `none #tea`

4. `ticking`

   Опитуємо частіше, але рендер лише тоді, коли змінилося **округлене** число.

5. `0`

6. `n2 2`

7. `{"a":1,"c":3}`

   Повертаємо **попередній** об'єкт, якщо вміст той самий. Простіше — два окремі виклики хука.

8. `{ n: 5 }`

9. Кожен розбір створює новий об'єкт. Повертайте **рядок** і розбирайте в `useMemo`.

10. `2 0`

11. `Missing getServerSnapshot, which is requi`

12. Коли його змінюють і поза React (веб-сокет, інша бібліотека), коли потрібна вибіркова підписка глибоко в дереві, або коли стан має пережити розмонтування всього дерева.

13. Модуль на сервері спільний для **всіх** запитів: дані одного користувача побачить інший. Створюйте сховище на запит і передавайте контекстом.

14. Щоб усі читачі показали ту саму версію. Призупинений рендер міг би прочитати сховище до й після зміни.

15. Ні: рендер на кожну подію дорогий. Досить слухача, що міняє CSS-змінну, або анімації, прив'язаної до прокрутки, у самому CSS.
