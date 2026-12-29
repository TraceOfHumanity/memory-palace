# `useMemo`: не рахувати те саме вдруге

Компонент викликають знову й знову — і все в його тілі обчислюється знову. Здебільшого це мізер. Але іноді обчислення справді дороге, а іноді важливо, щоб результат був **тим самим об'єктом**. `useMemo` пам'ятає останній результат і повертає його, доки не зміняться залежності.

```js
const visible = useMemo(() => filter(items, query), [items, query]);
```

Це **оптимізація**, а не логіка: приберіть `useMemo` — програма має працювати так само, лише повільніше.

Пов'язані нотатки: [09-useCallback.md](09-useCallback.md), [05-useEffect.md](05-useEffect.md), [Persistent.md](../../common/data-structures/Persistent/Persistent.md).

## 1. Пам'ять на одне значення

```jsx
const App = ({ items, theme }) => {
  const total = useMemo(() => {
    console.log("  counting");
    return items.reduce((sum, x) => sum + x, 0);
  }, [items]);
  return <p className={theme}>{total}</p>;
};
const a = [1, 2, 3];
const b = [10];
for (const [name, items] of [
  ["a", a],
  ["a again", a],
  ["b", b],
  ["back to a", a],
]) {
  console.log(name);
  await render(<App items={items} theme={name} />);
}
```

```text
a
  counting
a again
b
  counting
back to a
  counting
```

Повернення до `a` порахувало **знову**: пам'ятається лише останній результат, а не всі. Потрібно більше — свій кеш на `Map` ([LRU-cache.md](../../common/data-structures/LRU-cache/LRU-cache.md)).

Усередині — та сама комірка, що в [01-rules-of-hooks.md](01-rules-of-hooks.md): `{ value, deps }` і порівняння через `Object.is`.

## 2. Причина перша: дороге обчислення

Не вгадуйте — міряйте:

```jsx
const measure = (name, work) => {
  const start = performance.now();
  work();
  const spent = performance.now() - start;
  console.log(
    name.padEnd(28),
    spent < 1 ? "under 1 ms" : spent < 16 ? "fits in a frame" : "worth remembering",
  );
};
const small = Array.from({ length: 200 }, (_, i) => `item ${i}`);
const large = Array.from({ length: 400_000 }, (_, i) => `item ${(i * 7919) % 400_000}`);
measure("filter 200 strings", () => small.filter((item) => item.includes("9")));
measure("sort 400 000 with a locale", () => large.toSorted(new Intl.Collator("en").compare));
```

```text
filter 200 strings           under 1 ms
sort 400 000 with a locale   worth remembering
```

На сторінці з двомастами рядками `useMemo` нічого не дасть. Орієнтир: понад мілісекунду — подумайте; перевіряйте на **слабкому** пристрої й у робочій збірці.

## 3. Причина друга: те саме посилання

`memo` пропускає рендер дитини, якщо **всі** пропси рівні за `Object.is`. Новий масив щорендеру зводить це нанівець:

```jsx
let renders = 0;
const List = memo(({ items }) => {
  renders++;
  return <p>{items.join()}</p>;
});
const all = ["tea", "mug", "jam"];
const Plain = () => {
  const [n, setN] = useState(0);
  const items = all.filter((item) => item !== "mug");
  return (
    <>
      <List items={items} />
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
    </>
  );
};
const Remembered = () => {
  const [n, setN] = useState(0);
  const items = useMemo(() => all.filter((item) => item !== "mug"), []);
  return (
    <>
      <List items={items} />
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
    </>
  );
};
for (const App of [Plain, Remembered]) {
  renders = 0;
  await render(<App />);
  await click("n0");
  await click("n1");
  console.log(App.name, "list renders:", renders);
}
```

```text
Plain list renders: 3
Remembered list renders: 1
```

Посилання важливе у трьох місцях:

1. пропс компонента в `memo`;
2. залежність іншого хука;
3. значення контексту ([10-useContext.md](10-useContext.md)).

Немає жодного — `useMemo` заради посилання нічого не дає.

**Ланцюг рветься в найслабшому місці.** Один пропс-об'єкт, створений у рендері, — і `memo` марний, хоч би решту дбайливо запам'ятали.

## 4. Спершу — без мемоізації

Часто досить змінити **будову**:

**Опустити стан** туди, де він потрібен:

```jsx
let heavy = 0;
const Heavy = () => {
  heavy++;
  return <p>heavy</p>;
};
const Together = () => {
  const [text, setText] = useState("");
  return (
    <>
      <input value={text} onChange={(event) => setText(event.target.value)} />
      <Heavy />
    </>
  );
};
const Field = () => {
  const [text, setText] = useState("");
  return <input value={text} onChange={(event) => setText(event.target.value)} />;
};
const Apart = () => (
  <>
    <Field />
    <Heavy />
  </>
);
const Panel = ({ children }) => {
  const [color, setColor] = useState("");
  return (
    <section style={{ color }}>
      <input value={color} onChange={(event) => setColor(event.target.value)} />
      {children}
    </section>
  );
};
const AsChildren = () => (
  <Panel>
    <Heavy />
  </Panel>
);
for (const App of [Together, Apart, AsChildren]) {
  await render(<App />);
  heavy = 0;
  await type("re");
  await type("red");
  console.log(App.name, "heavy renders:", heavy);
}
```

```text
Together heavy renders: 2
Apart heavy renders: 0
AsChildren heavy renders: 0
```

Останній варіант дивує: `Heavy` лежить **усередині** компонента, що перемальовується. Але елемент `<Heavy />` створив `AsChildren`, який не рендерився, — посилання те саме, і React проходить повз. Діти через `children` — безкоштовний `memo`.

Перевага: такий код правильний без жодного списку залежностей.

## 5. Не гарантія

React має право **забути** запам'ятоване: наприклад, для компонента, що ще не показався, або після правки файла в розробці. Тому:

- не покладайтеся на «рівно один раз» — для цього `useState(() => …)` або `useRef`;
- функція має бути чистою — у суворому режимі її викликають двічі.

```jsx
let calls = 0;
const App = () => {
  const id = useMemo(() => ++calls, []);
  return <p>{id}</p>;
};
await render(
  <StrictMode>
    <App />
  </StrictMode>,
);
console.log("calls:", calls);
```

```text
calls: 2
```

## 6. Ціна

Кожен `useMemo` — це функція, масив, порівняння, пам'ять і рядок, який хтось мусить читати й підтримувати. Для `a + b` усе це дорожче за саме додавання:

```jsx
const total = 3_000_000;
const time = (work) => {
  let best = Infinity;
  for (let round = 0; round < 5; round++) {
    const start = performance.now();
    work();
    best = Math.min(best, performance.now() - start);
  }
  return best;
};
let sink = 0;
let cell = { value: 0, deps: [0, 0] };
const remember = (compute, deps) => {
  if (deps.every((d, i) => Object.is(d, cell.deps[i]))) return cell.value;
  cell = { value: compute(), deps };
  return cell.value;
};
const plain = time(() => {
  for (let i = 0; i < total; i++) sink += i + 1;
});
const remembered = time(() => {
  for (let i = 0; i < total; i++) sink += remember(() => 1 + 2, [1, 2]);
});
console.log("remembering an addition is slower:", remembered > plain);
```

```text
remembering an addition is slower: true
```

## 7. React Compiler

Окремий інструмент збірки, що **сам** вставляє запам'ятовування: значень, функцій і навіть JSX — точніше, ніж рука. З ним нові `useMemo` здебільшого не потрібні; лишається випадок, коли посилання — залежність ефекту й ви хочете це гарантувати.

Умова — компоненти мають дотримуватися правил React (чистий рендер, незмінний стан). Код, що їх порушує, компілятор пропускає або — якщо порушення приховане — може зламати.

## 8. Запам'ятати елемент

JSX — теж значення:

```jsx
let renders = 0;
const Chart = ({ data }) => {
  renders++;
  return <p>{data.length}</p>;
};
const App = ({ data }) => {
  const [n, setN] = useState(0);
  const chart = useMemo(() => <Chart data={data} />, [data]);
  return (
    <>
      {chart}
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
    </>
  );
};
await render(<App data={[1, 2]} />);
await click("n0");
await click("n1");
console.log("chart renders:", renders);
```

```text
chart renders: 1
```

Той самий елемент — React не заходить усередину. Те саме, що `memo`, лише для **одного** місця вжитку.

## Кілька способів зрозуміти

**1. Як закладка з відповіддю.** На сторінці завдання — листок «відповідь для цих чисел». Числа ті самі — читаємо. Інші — рахуємо й **замінюємо** листок.

**2. Як підпис на конверті.** `memo` не читає листа, а дивиться, чи той самий конверт. Переписаний слово в слово лист — новий конверт.

**3. Як страховка.** Платите щодня потроху, щоб не платити багато колись. Страхувати ґудзик невигідно.

### Ключовий приклад: пошук у великому списку — трьома способами

```jsx
let work = 0;
const items = Array.from({ length: 5000 }, (_, i) => `item ${i}`);
const search = (query) => {
  work += items.length;
  return items.filter((item) => item.includes(query));
};
const check = async (App) => {
  await render(<App key={App.name} />);
  work = 0;
  await click("like0");
  await click("like1");
  const likes = work;
  await type("42");
  console.log(App.name.padEnd(13), "work for two likes:", likes, "| for typing:", work - likes);
};
const Like = () => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`like${n}`}</button>;
};

const Direct = () => {
  const [query, setQuery] = useState("");
  const [n, setN] = useState(0);
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <button onClick={() => setN(n + 1)}>{`like${n}`}</button>
      <output>{search(query).length}</output>
    </>
  );
};
await check(Direct);

const Remembered = () => {
  const [query, setQuery] = useState("");
  const [n, setN] = useState(0);
  const found = useMemo(() => search(query), [query]);
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <button onClick={() => setN(n + 1)}>{`like${n}`}</button>
      <output>{found.length}</output>
    </>
  );
};
await check(Remembered);

const Restructured = () => {
  const [query, setQuery] = useState("");
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <Like />
      <output>{search(query).length}</output>
    </>
  );
};
await check(Restructured);
```

```text
Direct        work for two likes: 10000 | for typing: 5000
Remembered    work for two likes: 0 | for typing: 5000
Restructured  work for two likes: 0 | for typing: 5000
```

- **Напряму** ✓ доки список малий. Вподобайка чомусь шукає по всьому списку.
- **`useMemo`** ✓ — вподобайка безкоштовна, введення коштує стільки само. **Жоден `useMemo` не пришвидшить перше обчислення.**
- **Будова** ✓ — той самий виграш без залежностей.

**Урок:** спитайте не «як запам'ятати», а «чому це взагалі рахується знову».

### Передбачте

1. `useMemo(() => x * 2)` без масиву. Скільки обчислень? 2. `[{ id: 1 }]` у залежностях. 3. `memo(Child)` отримує `onClick={() => …}`. Чи пропустить рендер?

*Міркування:* 1 — щорендеру. 2 — щорендеру: новий об'єкт. 3 — ні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `useMemo` на кожному рядку | шум і повільніше | виміряти |
| залежність — об'єкт із рендеру | ніколи не влучає | поля або теж запам'ятати |
| `useMemo` без `memo` у дитини | нічого не дає | обидва або жодного |
| `() => { x: 1 }` | `undefined` | `() => ({ x: 1 })` |
| змінити запам'ятоване (`list.sort()`) | псує наступні рендери | `toSorted` |
| логіка, що залежить від «один раз» | колись зламається | `useState(() => …)`, `useRef` |
| запит усередині | подвійний, під час рендеру | ефект, бібліотека |

## Шпаргалка

```js
useMemo(() => value, deps)      — останній результат, Object.is
навіщо: (1) виміряно дорого   (2) посилання для memo / deps / контексту
спершу: опустити стан, передати children
useMemo(() => fn, deps) === useCallback(fn, deps)
прибрати його — програма має працювати так само
```

## Задачі для закріплення

### Рівень 1. Влучає чи ні

**1.** Скільки обчислень?

```jsx
let n = 0;
const A = ({ x }) => {
  useMemo(() => n++, [x % 2]);
  return null;
};
for (const x of [1, 3, 5, 6, 8]) await render(<A x={x} />);
console.log(n);
```

**2.** Чому завжди рахує знову?

```jsx
let n = 0;
const A = () => {
  const o = { page: 1 };
  useMemo(() => n++, [o]);
  return null;
};
await render(<A />);
await render(<A />);
console.log(n);
```

**3.** Що поверне `useMemo(() => { a: 1 }, [])`?

```jsx
const A = () =>
  String(
    useMemo(() => {
      a: 1;
    }, []),
  );
await render(<A />);
console.log(text());
```

**4.** Чи рендериться дитина в `memo`?

```jsx
let r = 0;
const K = memo(({ style }) => {
  r++;
  return null;
});
const P = ({ n }) => <K style={{ color: "red" }} />;
await render(<P n={1} />);
await render(<P n={2} />);
console.log(r);
```

**5.** Сталі пропси: винести чи запам'ятати?

```jsx
let r = 0;
const style = { color: "red" };
const K = memo(({ style }) => {
  r++;
  return null;
});
const P = ({ n }) => <K style={style} />;
await render(<P n={1} />);
await render(<P n={2} />);
console.log(r);
```

**6.** `memo` і `children`: чи спрацює?

```jsx
let r = 0;
const Box = memo(({ children }) => {
  r++;
  return children;
});
const P = ({ n }) => (
  <Box>
    <i>x</i>
  </Box>
);
await render(<P n={1} />);
await render(<P n={2} />);
console.log(r);
```

### Рівень 2. Перепишіть

**7.** Відсортуйте таблицю за стовпцем; порядок рахувати лише коли треба.

```jsx
let n = 0;
const T = ({ rows }) => {
  const [key, set] = useState("name");
  const [on, setOn] = useState(false);
  const s = useMemo(() => {
    n++;
    return rows.toSorted((a, b) => (a[key] < b[key] ? -1 : 1));
  }, [rows, key]);
  return (
    <>
      <output>{s.map((r) => r.name).join()}</output>
      <button onClick={() => set("age")}>age</button>
      <button onClick={() => setOn(!on)}>menu</button>
    </>
  );
};
await render(
  <T
    rows={[
      { name: "bob", age: 3 },
      { name: "ann", age: 9 },
    ]}
  />,
);
const a = $("output").textContent;
await click("menu");
await click("age");
await click("menu");
console.log(a, $("output").textContent, n);
```

**8.** Індекс для швидкого пошуку за `id`.

```jsx
const useById = (list) => useMemo(() => new Map(list.map((x) => [x.id, x])), [list]);
const A = ({ list }) => useById(list).get(2).t;
await render(
  <A
    list={[
      { id: 1, t: "a" },
      { id: 2, t: "b" },
    ]}
  />,
);
console.log(text());
```

**9.** Приберіть зайвий `useMemo`: `const name = useMemo(() => first + " " + last, [first, last])`.

**10.** Залежність-масив, що створюється вище. Полагодьте ланцюг.

```jsx
let n = 0;
const A = ({ items, t }) => {
  const active = useMemo(() => items.filter((x) => x > 1), [items]);
  useMemo(() => n++, [active]);
  return null;
};
const items = [1, 2];
await render(<A items={items} t={1} />);
await render(<A items={items} t={2} />);
console.log(n);
```

**11.** Опустіть стан, щоб важке не рендерилося.

```jsx
let h = 0;
const Heavy = () => {
  h++;
  return null;
};
const Clock = () => {
  const [t, set] = useState(0);
  return <button onClick={() => set(t + 1)}>{`t${t}`}</button>;
};
await render(
  <>
    <Clock />
    <Heavy />
  </>,
);
await click("t0");
await click("t1");
console.log(h);
```

**12.** Власне порівняння в `memo`.

```jsx
let r = 0;
const Point = memo(
  ({ p }) => {
    r++;
    return null;
  },
  (a, b) => a.p.x === b.p.x && a.p.y === b.p.y,
);
await render(<Point p={{ x: 1, y: 2 }} />);
await render(<Point p={{ x: 1, y: 2 }} />);
console.log(r);
```

### Рівень 3. Глибше

**13.** Кеш на кілька останніх запитів замість одного.

```jsx
let n = 0;
const useCached = (key, compute) => {
  const [cache] = useState(() => new Map());
  if (!cache.has(key)) cache.set(key, compute(key));
  return cache.get(key);
};
const A = ({ q }) =>
  useCached(q, (k) => {
    n++;
    return k.length;
  });
for (const q of ["a", "bb", "a", "bb"]) await render(<A q={q} />);
console.log(n);
```

**14.** Чи пришвидшить `useMemo` перше відкриття сторінки?

**15.** Обчислення триває 300 мс на кожну літеру. Чи допоможе `useMemo`?

**16.** Чому не класти в залежності `items.length` замість `items`?

```jsx
let n = 0;
const A = ({ items }) => useMemo(() => items.join(), [items.length]);
await render(<A items={["a"]} />);
await render(<A items={["b"]} />);
console.log(text());
```

**17.** Чи перерендериться дитина в `memo`, якщо змінився контекст, який вона читає?

```jsx
const C = createContext(0);
let r = 0;
const K = memo(() => {
  r++;
  return useContext(C);
});
const P = ({ v }) => (
  <C value={v}>
    <K />
  </C>
);
await render(<P v={1} />);
await render(<P v={2} />);
console.log(r, text());
```

**18.** Напишіть `memo` через `useMemo`.

```jsx
let r = 0;
const Heavy = ({ x }) => {
  r++;
  return x;
};
const Same = ({ x }) => useMemo(() => <Heavy x={x} />, [x]);
const P = ({ x, t }) => <Same x={x} />;
await render(<P x={1} t={1} />);
await render(<P x={1} t={2} />);
console.log(r);
```

### Відповіді

1. `2`

   Залежність — вираз: 1, 1, 1, 0, 0.

2. `2`

3. `undefined`

   Фігурні дужки — тіло функції, а `a:` — мітка. Потрібні круглі дужки.

4. `2`

   Так: стиль — новий об'єкт. Винесіть сталу за межі компонента.

5. `1`

6. `2`

   Ні: `<i>x</i>` — новий об'єкт-елемент щоразу.

7. `ann,bob bob,ann 2`

8. `b`

9. `const name = `${first} ${last}`;` Рядки порівнюються за значенням, а склеювання дешевше за хук.

10. `1`

   Запам'ятати треба **кожну** ланку або об'єднати обидва кроки в один `useMemo`.

11. `1`

12. `1`

   Легко забути новий пропс — і компонент застаріє. Краще передати `x` та `y` окремо.

13. `2`

   Заповнення кешу в рендері допустиме, бо результат залежить лише від ключа. У справжньому коді обмежте розмір.

14. Ні, ще й трохи сповільнить. Перше обчислення лікують інакше: менше даних, індекс, [`useDeferredValue`](13-useDeferredValue.md), Web Worker, сервер.

15. Ні: кожна літера — нова залежність. Потрібен переривний рендер або менша робота.

16. `a`

   Заміна елемента довжини не змінює — показано старе.

17. `2 2`

   Так: `memo` перевіряє лише пропси.

18. `1`
