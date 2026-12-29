# Швидкість: спершу виміряти

«React повільний, треба все в `memo`» — і код обростає обгортками, а сторінка так само гальмує, бо причина була у світлині на п'ять мегабайтів. Швидкість — це **три різні питання**: чи скоро з'явилося, чи скоро відгукується, чи не смикається. Кожне має свої ліки.

Пов'язані нотатки: [04-rendering.md](04-rendering.md), [08-useMemo.md](hooks/08-useMemo.md), [12-useTransition.md](hooks/12-useTransition.md), [Продуктивність JavaScript — зміст](../performance/Продуктивність%20JavaScript%20—%20зміст.md).

## 1. Що саме повільно

| Відчуття | Метрика | Добре | Звичайна причина |
|---|---|---|---|
| довго порожньо | **LCP** | ≤ 2,5 с | багато коду, водоспад запитів, важкі зображення |
| клацаю — мовчить | **INP** | ≤ 200 мс | довгий рендер або обробник |
| усе стрибає | **CLS** | ≤ 0,1 | зображення без розмірів, пізні вставки |

Міряйте **робочу збірку** на **слабкому** пристрої: режим розробки в кілька разів повільніший, а ваш ноутбук — у кілька разів швидший за телефон покупця.

## 2. Знайти винного

1. **DevTools → Performance**: запис кліку, шукаємо довгі смуги. React додає власні доріжки: що рендерилося й чому.
2. **React DevTools → Profiler**: які компоненти, скільки мілісекунд, «Why did this render?».
3. **`<Profiler>`** — міряти в коді:

```jsx
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Heavy = () => {
  slow(40);
  return null;
};
const Light = () => null;
const report = {};
const App = () => {
  const [n, setN] = useState(0);
  const onRender = (id, phase, actual) => (report[id] = `${phase}, ${actual > 30 ? "slow" : "fast"}`);
  return (
    <>
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
      <Profiler id="heavy" onRender={onRender}>
        <Heavy />
      </Profiler>
      <Profiler id="light" onRender={onRender}>
        <Light />
      </Profiler>
    </>
  );
};
await render(<App />);
await click("n0");
console.log(report);
```

```text
{ heavy: "update, slow", light: "update, fast" }
```

Сам по собі зайвий рендер — не біда. Біда — рендер, що **довгий** або стається **щокадру**.

## 3. Рендер: чотири ліки за порядком

**1. Опустити стан.** Найдешевше: `setState` рендерить лише свій компонент і нижче.

**2. Передати `children`.** Готовий елемент не рендериться разом з обгорткою.

**3. `memo` + стабільні пропси.** Коли будову змінити не вдалося.

**4. Зробити менше.** Віртуальний список, сторінки, `content-visibility`.

```jsx
let cost = 0;
const Table = () => {
  cost++;
  return <table />;
};
const MemoTable = memo(Table);
const variants = {
  "state on top": () => {
    const [query, setQuery] = useState("");
    return (
      <>
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
        <Table />
      </>
    );
  },
  "state moved down": () => (
    <>
      <Field />
      <Table />
    </>
  ),
  "table as children": () => (
    <Panel>
      <Table />
    </Panel>
  ),
  memo: () => {
    const [query, setQuery] = useState("");
    return (
      <>
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
        <MemoTable />
      </>
    );
  },
};
const Field = () => {
  const [query, setQuery] = useState("");
  return <input value={query} onChange={(event) => setQuery(event.target.value)} />;
};
const Panel = ({ children }) => {
  const [query, setQuery] = useState("");
  return (
    <section data-query={query}>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      {children}
    </section>
  );
};
for (const [name, App] of Object.entries(variants)) {
  await render(<App key={name} />);
  cost = 0;
  for (const value of ["t", "te", "tea"]) await type(value);
  console.log(name.padEnd(18), "table renders for 3 letters:", cost);
}
```

```text
state on top       table renders for 3 letters: 3
state moved down   table renders for 3 letters: 0
table as children  table renders for 3 letters: 0
memo               table renders for 3 letters: 0
```

Коли робота **неминуче** довга — не скоротити, а поступитися: [`useTransition`](hooks/12-useTransition.md), [`useDeferredValue`](hooks/13-useDeferredValue.md), Web Worker для обчислень.

## 4. React Compiler

Інструмент збірки, що сам вставляє запам'ятовування значень, функцій і елементів — точніше за людину. Підключається як додаток до збірки й вимагає лише дотримання правил React.

- Новий проєкт: увімкніть, а `memo`, `useMemo`, `useCallback` пишіть лише там, де заміри показали потребу.
- Старий: вмикайте по теках, спершу полагодивши зауваження `eslint-plugin-react-hooks`.
- Компонент, що ламається, можна тимчасово виключити позначкою `"use no memo"`.

Чого він не зробить: не прибере водоспаду запитів, не зменшить бібліотек, не скоротить списку на 10 000 рядків.

## 5. Завантаження

**Водоспад** — найдорожча помилка: батько чекає дані, потім малює дитину, вона починає свій запит.

```jsx
const get = async (name, log) => {
  log.push(name);
  await sleep(100);
  return name;
};
const timed = async (App) => {
  const log = [];
  const start = performance.now();
  await render(<App key={App.name} log={log} />);
  while (!text().includes("posts!")) await sleep(5);
  return Math.round((performance.now() - start) / 100);
};
const Posts = ({ log }) => {
  const [posts, setPosts] = useState(null);
  useEffect(() => {
    get("posts", log).then(setPosts);
  }, []);
  return posts && `${posts}!`;
};
const Waterfall = ({ log }) => {
  const [user, setUser] = useState(null);
  useEffect(() => {
    get("user", log).then(setUser);
  }, []);
  return user && <Posts log={log} />;
};
const Parallel = ({ log }) => {
  const [data, setData] = useState(null);
  useEffect(() => {
    Promise.all([get("user", log), get("posts", log)]).then(setData);
  }, []);
  return data && `${data[1]}!`;
};
const chain = await timed(Waterfall);
const together = await timed(Parallel);
console.log("parallel is faster:", together < chain);
```

```text
parallel is faster: true
```

Ліки: починати запити **до** рендеру — у завантажувачі маршруту або на сервері; усі разом.

**Код**:

- ділити за сторінками (`lazy`, маршрутизатор);
- подивитися, що всередині: `rollup-plugin-visualizer`; часто пів збірки — одна бібліотека дат чи іконок;
- імпортувати потрібне, а не все;
- відкласти чужі скрипти.

**Зображення**: правильний розмір, `width` і `height`, `loading="lazy"` нижче першого екрана — і **не** на головному зображенні.

React сам уміє підказати браузеру: `preload`, `preinit`, `preconnect` з `react-dom`.

## 6. Дрібниці, що стають великими

| Місце | Чому | Ліки |
|---|---|---|
| контекст, що часто змінюється | рендер усіх читачів | розділити, сховище |
| `setState` на кожен `pointermove`, `scroll` | 60–120 рендерів за секунду | `ref` + стиль, CSS |
| `list.find` у кожному рядку | n² | `Map` перед циклом |
| ефект міняє стан | другий рендер одразу | обчислити в рендері |
| вимір розкладки в циклі | браузер перераховує щоразу | спершу читати все, потім писати |

```jsx
let renders = 0;
const ByState = () => {
  renders++;
  const [x, setX] = useState(0);
  return <div id="pad" onPointerMove={(event) => setX(event.clientX)} style={{ translate: `${x}px` }} />;
};
const ByRef = () => {
  renders++;
  return (
    <div id="pad" onPointerMove={(event) => (event.currentTarget.style.translate = `${event.clientX}px`)} />
  );
};
for (const App of [ByState, ByRef]) {
  await render(<App key={App.name} />);
  renders = 0;
  for (let x = 1; x <= 30; x++) {
    $("#pad").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x }));
    await new Promise(requestAnimationFrame);
  }
  console.log(App.name, "ends at", $("#pad").style.translate, "| many renders:", renders > 20);
}
```

```text
ByState ends at 30px | many renders: true
ByRef ends at 30px | many renders: false
```

## 7. Відчуття швидкості

Інколи не скоротити — але можна не змушувати чекати:

- відгук на натискання одразу (`:active`, `isPending`);
- оптимістичне оновлення ([16-useOptimistic.md](hooks/16-useOptimistic.md));
- каркас замість спінера;
- завантажити наперед під час наведення;
- заглушку для відповіді, швидшої за ~200 мс, не показувати: вона лише блимне.

## Кілька способів зрозуміти

**1. Як лікар.** Спершу аналізи, потім ліки. `memo` на все — антибіотик від переляку.

**2. Як вузьке місце на трасі.** Розширити дорогу після затору — марно. Знайдіть те місце, де стоять.

### Ключовий приклад: сортована таблиця гальмує — трьома способами

```jsx
const rows = Array.from({ length: 300 }, (_, i) => ({ id: i, name: `row ${(i * 7) % 300}`, owner: i % 50 }));
const owners = Array.from({ length: 50 }, (_, id) => ({ id, name: `owner ${id}` }));
let work = { sort: 0, find: 0, row: 0 };
const Row = ({ name, owner }) => {
  work.row++;
  return (
    <li>
      {name} {owner}
    </li>
  );
};
const MemoRow = memo(Row);
const sorted = () => {
  work.sort++;
  return rows.toSorted((a, b) => a.name.localeCompare(b.name));
};
const find = (id) => owners.find((owner) => (work.find++, owner.id === id)).name;
const Clicker = ({ children }) => {
  const [n, setN] = useState(0);
  return (
    <>
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
      {children}
    </>
  );
};
const Naive = () => {
  const [n, setN] = useState(0);
  return (
    <>
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
      {sorted().map((row) => (
        <Row key={row.id} name={row.name} owner={find(row.owner)} />
      ))}
    </>
  );
};
const Memoised = () => {
  const [n, setN] = useState(0);
  const list = useMemo(sorted, []);
  return (
    <>
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
      {list.map((row) => (
        <MemoRow key={row.id} name={row.name} owner={find(row.owner)} />
      ))}
    </>
  );
};
const byId = new Map(owners.map((owner) => [owner.id, owner]));
const List = () =>
  sorted().map((row) => <Row key={row.id} name={row.name} owner={byId.get(row.owner).name} />);
const Rebuilt = () => (
  <Clicker>
    <List />
  </Clicker>
);
for (const App of [Naive, Memoised, Rebuilt]) {
  await render(<App key={App.name} />);
  work = { sort: 0, find: 0, row: 0 };
  await click("n0");
  console.log(App.name.padEnd(9), "one click costs:", work);
}
```

```text
Naive     one click costs: { sort: 1, find: 7650, row: 300 }
Memoised  one click costs: { sort: 0, find: 7650, row: 0 }
Rebuilt   one click costs: { sort: 0, find: 0, row: 0 }
```

- **Як є** — клік по непричетній кнопці сортує й шукає все наново.
- **Мемоізація** ✓ — рядки мовчать, та пошук усередині циклу лишився непоміченим.
- **Будова** ✓ — лічильник відокремлено, пошук — через `Map`. Нуль роботи й жодного `useMemo`.

**Урок:** порядок думок — **не робити** → робити рідше → робити дешевше → запам'ятати.

### Передбачте

1. Компонент рендериться 50 разів за хвилину по 0,1 мс. Оптимізувати? 2. `memo` на компоненті, що отримує `children`. 3. Збірка розробника показує 80 мс. Це багато?

*Міркування:* 1 — ні. 2 — здебільшого марно: `children` щоразу нові. 3 — невідомо, доки не виміряли робочу.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| міряти в режимі розробки | хибні висновки | `vite build && vite preview` |
| `memo` скрізь | шум, а гальма лишилися | спершу Profiler |
| `loading="lazy"` на головному зображенні | гірший LCP | `fetchPriority="high"` |
| запити ланцюжком | секунди очікування | разом, до рендеру |
| увесь `lodash`, усі іконки | мегабайт коду | поіменний імпорт |

## Шпаргалка

```text
виміряти (робоча збірка, слабкий пристрій) → знайти → змінити одне → виміряти
рендер:       опустити стан → children → memo → менше вузлів → перехід
завантаження: паралельні запити → поділ коду → зображення → сервер
кожен кадр:   повз стан — ref, CSS
```

## Задачі для закріплення

### Рівень 1. Діагноз

**1.** Введення в поле пошуку запізнюється. Перші три дії?

**2.** Скільки разів рендериться `Kid`?

```jsx
let r = 0;
const Kid = memo(() => {
  r++;
  return null;
});
const A = () => {
  const [n, set] = useState(0);
  return (
    <>
      <button onClick={() => set(n + 1)}>{`n${n}`}</button>
      <Kid>
        <i />
      </Kid>
    </>
  );
};
await render(<A />);
await click("n0");
await click("n1");
console.log(r);
```

**3.** Приберіть n²: до кожного замовлення — ім'я клієнта.

```jsx
const users = [
    { id: 1, n: "ann" },
    { id: 2, n: "bob" },
  ],
  orders = [{ u: 2 }, { u: 1 }, { u: 2 }];
const by = new Map(users.map((u) => [u.id, u.n]));
console.log(orders.map((o) => by.get(o.u)));
```

**4.** Які з цих змін допоможуть LCP: `memo`; стиснути зображення; поділ коду; `useTransition`; SSR?

**5.** Скільки рендерів дасть ефект, що копіює пропс у стан?

```jsx
let r = 0;
const A = ({ x }) => {
  r++;
  const [d, set] = useState(x * 2);
  useEffect(() => set(x * 2), [x]);
  return d;
};
await render(<A x={1} />);
r = 0;
await render(<A x={2} />);
console.log(r);
```

### Рівень 2. Лікування

**6.** Компас, що крутиться за датчиком 60 разів на секунду. Де тримати кут?

**7.** Оновлюйте екран лише тоді, коли змінився сектор.

```jsx
let r = 0;
const A = () => {
  r++;
  const [s, set] = useState(0);
  return (
    <div id="p" onPointerMove={(e) => set(Math.floor(e.clientX / 100))}>
      {s}
    </div>
  );
};
await render(<A />);
r = 0;
for (let x = 0; x <= 250; x += 10)
  $("#p").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x }));
await settle();
console.log(text(), r <= 6);
```

**8.** Обробник рахує 300 мс, а потім міняє стан. Чи допоможе перехід?

**9.** Кнопка, що завантажує сторінку наперед.

```jsx
let n = 0;
let page;
const preload = () => (page ??= (n++, sleep(30)));
const A = () => (
  <a
    href="#p"
    onPointerEnter={preload}
    onFocus={preload}
    onClick={(e) => {
      e.preventDefault();
      preload();
    }}
  >
    go
  </a>
);
await render(<A />);
$("a").focus();
await click("go");
console.log(n);
```

### Рівень 3. Рішення

**10.** Збірка — 1,8 МБ. План?

**11.** Після оновлення сторінка стала повільнішою на 30 %, ніхто не помітив місяць. Як запобігти?

**12.** Чи варто прибирати всі `useMemo` після ввімкнення компілятора?

**13.** Чому «зайвий рендер» інколи корисніше лишити?

### Відповіді

1. Запис у Performance на робочій збірці; Profiler — хто рендериться від літери; далі опустити стан поля або відкласти важкий список.

2. `3`

   `children` — новий елемент щоразу, `memo` не влучає.

3. `["bob", "ann", "bob"]`

4. Зображення, поділ коду, SSR. `memo` і перехід — про відгук, а не про перше відкриття.

5. `2`

   Два замість одного, і між ними — кадр зі старим числом.

6. У `ref` і стилі вузла (або CSS-змінній). У стан — лише коли потрібен текст «північ», і то лише коли він змінився.

7. `2 true`

8. Ні: переривним є рендер, а не ваш код. Обчислення — частинами або у Worker; відгук показати до нього.

9. `1`

10. Подивитися склад; поділити за маршрутами; важкі віджети — `lazy`; замінити чи звузити найбільші бібліотеки; перевірити дублікати версій; задати межу розміру в CI.

11. Збирати метрики справжніх користувачів (`web-vitals`), бюджет розміру в CI, сповіщення про погіршення.

12. Поспішати нема куди: вони не шкодять. Прибирайте в коді, який усе одно міняєте, і лишайте ті, що тримають залежності ефектів.

13. Кожна обгортка — код і залежності, у яких можна помилитися. Коли рендер коштує частку мілісекунди, виправлення дорожче за хворобу.
