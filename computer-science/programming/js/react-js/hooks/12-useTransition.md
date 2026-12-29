# `useTransition`: важливе — зараз, важке — коли зможеш

Клік по вкладці, а сторінка завмерла на пів секунди: React малює нову вкладку й нікого не слухає. **Перехід** — позначка на оновленні: «це не терміново». Таке оновлення React рендерить шматками, **перериває** заради введення й кліків, а доки воно не готове, лишає на екрані старе.

```js
const [isPending, startTransition] = useTransition();
startTransition(() => setTab("posts"));
```

Перехід **не пришвидшує** роботи. Він не дає їй заступити дорогу.

Пов'язані нотатки: [13-useDeferredValue.md](13-useDeferredValue.md), [14-use.md](14-use.md), [15-useActionState.md](15-useActionState.md), [02-useState.md](02-useState.md).

## 1. Перервати й почати знову

```jsx
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Item = () => {
  slow(10);
  return null;
};
const Page = memo(({ name }) => (
  <>
    <h1>{name}</h1>
    {Array.from({ length: 30 }, (_, i) => (
      <Item key={i} name={name} />
    ))}
  </>
));
const shown = [];
const App = ({ urgent }) => {
  const [page, setPage] = useState("home");
  const [isPending, startTransition] = useTransition();
  const go = (name) => (urgent ? setPage(name) : startTransition(() => setPage(name)));
  useLayoutEffect(() => {
    shown.push(`${page}${isPending ? " (pending)" : ""}`);
  }, [page, isPending]);
  return (
    <>
      <button onClick={() => go("heavy")}>heavy</button>
      <button onClick={() => go("light")}>light</button>
      <Page name={page} />
    </>
  );
};
for (const urgent of [true, false]) {
  shown.length = 0;
  await render(<App key={urgent} urgent={urgent} />);
  const [first, second] = document.querySelectorAll("main button");
  first.click();
  await sleep(60);
  second.click();
  await sleep(1200);
  console.log(urgent ? "urgent:    " : "transition:", shown);
}
```

```text
urgent:     ["home", "heavy", "light"]
transition: ["home", "home (pending)", "light"]
```

Термінове оновлення дочекалося кінця важкої сторінки й показало її — хоча користувач уже передумав. Перехід **кинув** недороблену `heavy` і взявся за `light`; `heavy` ніхто не побачив.

Перериває **термінове**: клік, клавіша. Оновлення з таймера чи відповіді мережі зачекає, доки перехід домалюється.

React може зупинитися лише **між компонентами**. Один компонент, що рахує 300 мс, перервати неможливо — роздрібніть його.

## 2. Що бачить користувач

- **`isPending`** стає `true` **терміновим** рендером: старий вміст можна притушити.
- Старе лишається **живим**: його можна клацати.
- Коли новий вигляд готовий, усе замінюється разом.

```jsx
const App = () => {
  const [tab, setTab] = useState("about");
  const [isPending, startTransition] = useTransition();
  console.log("render", tab, isPending);
  return <button onClick={() => startTransition(() => setTab("posts"))}>posts</button>;
};
await render(<App />);
await click("posts");
```

```text
render about false
render about true
render posts false
```

Два рендери: терміновий (старе + `isPending`) і перехідний (нове).

## 3. Функція виконується одразу

`startTransition` — не `setTimeout`. Функція викликається **негайно**; позначаються `set…`, викликані під час неї:

```jsx
const App = () => {
  const [n, setN] = useState(0);
  const [, startTransition] = useTransition();
  const go = () => {
    console.log("1");
    startTransition(() => {
      console.log("2");
      setN(1);
    });
    console.log("3");
  };
  return <button onClick={go}>go{n}</button>;
};
await render(<App />);
await click("go0");
```

```text
1
2
3
```

## 4. Не для полів введення

Кероване поле мусить оновитися негайно — інакше React поверне старий текст. Розділіть: поле — терміново, результат — переходом:

```jsx
const App = () => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [isPending, startTransition] = useTransition();
  const change = ({ target }) => {
    setQuery(target.value);
    startTransition(() => setFilter(target.value));
  };
  console.log(`query=${query} filter=${filter} pending=${isPending}`);
  return <input value={query} onChange={change} />;
};
await render(<App />);
await type("te");
```

```text
query= filter= pending=false
query=te filter= pending=true
query=te filter=te pending=false
```

Дві комірки — зате введення миттєве. Коли значення приходить іззовні, те саме робить [`useDeferredValue`](13-useDeferredValue.md).

## 5. Дії: асинхронна функція

Функція може бути `async`. `isPending` тоді лишається `true`, **доки проміс не завершиться**:

```jsx
const save = async (name) => {
  await sleep(80);
  return name.toUpperCase();
};
const App = () => {
  const [name, setName] = useState("ann");
  const [isPending, startTransition] = useTransition();
  const submit = () =>
    startTransition(async () => {
      const saved = await save("bob");
      startTransition(() => setName(saved));
    });
  return (
    <button onClick={submit} disabled={isPending}>
      {isPending ? "saving..." : name}
    </button>
  );
};
await render(<App />);
await click("ann");
console.log(text(), $("button").disabled);
await sleep(120);
console.log(text(), $("button").disabled);
```

```text
saving... true
BOB false
```

Таку функцію звуть **дією** (Action). Не треба окремого стану `isSaving` і `finally`.

**Після `await`** загортайте `set…` у `startTransition` ще раз: JavaScript не дає React дізнатися, що код після паузи належить тому самому переходу. Коли з'явиться `AsyncContext`, це зникне.

**Помилка** в дії потрапляє в найближчу межу помилок:

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ? `caught: ${this.state.message}` : this.props.children;
  }
}
const App = () => {
  const [, startTransition] = useTransition();
  const fail = () =>
    startTransition(async () => {
      await sleep(10);
      throw new Error("no network");
    });
  return <button onClick={fail}>go</button>;
};
console.error = () => {};
await render(
  <Boundary>
    <App />
  </Boundary>,
);
await click("go");
await sleep(50);
console.log(text());
```

```text
caught: no network
```

**Порядок не гарантовано.** Дві дії поспіль можуть завершитися навпаки, як і будь-які запити. Черговість дає [`useActionState`](15-useActionState.md).

```jsx
const App = () => {
  const [value, setValue] = useState("-");
  const [, startTransition] = useTransition();
  const save = (name, ms) =>
    startTransition(async () => {
      await sleep(ms);
      startTransition(() => setValue(name));
    });
  const both = () => {
    save("first", 80);
    save("second", 20);
  };
  return (
    <>
      <output>{value}</output>
      <button onClick={both}>go</button>
    </>
  );
};
await render(<App />);
await click("go");
await sleep(150);
console.log($("output").textContent);
```

```text
first
```

## 6. Разом із Suspense

Без переходу вкладка, що чекає на дані, **ховає** старий вміст за заглушкою. З переходом — старе лишається:

```jsx
const cache = new Map();
const load = (name) => {
  if (!cache.has(name))
    cache.set(
      name,
      sleep(150).then(() => `data of ${name}`),
    );
  return cache.get(name);
};
const Tab = ({ name }) => <p>{use(load(name))}</p>;
const App = ({ smooth }) => {
  const [tab, setTab] = useState("a");
  const [isPending, startTransition] = useTransition();
  const next = `b${smooth}`;
  const go = () => (smooth ? startTransition(() => setTab(next)) : setTab(next));
  return (
    <>
      <Suspense fallback={<p>spinner</p>}>
        <Tab name={tab} />
      </Suspense>
      <output>{isPending ? " dimmed" : ""}</output>
      <button onClick={go}>go</button>
    </>
  );
};
for (const smooth of [false, true]) {
  await render(<App key={smooth} smooth={smooth} />);
  await sleep(500);
  await click("go");
  const visible = [...document.querySelectorAll("main p")].find((node) => node.style.display !== "none");
  console.log(smooth ? "transition:" : "urgent:    ", visible.textContent + $("output").textContent);
}
```

```text
urgent:     spinner
transition: data of a dimmed
```

Правило: **уже показане** не ховати. Заглушка лишається для зовсім нового вмісту — нової межі `Suspense` або межі з іншим `key`.

## 7. `startTransition` без хука

Коли `isPending` не потрібен або код поза компонентом (маршрутизатор, сховище), є функція з пакета: `import { startTransition } from "react"`. Дії та помилки працюють так само.

Переходи також запускають анімацію `<ViewTransition>`: React бачить «вигляд змінюється плавно» саме за цією позначкою.

## Кілька способів зрозуміти

**1. Як кухар і офіціант.** Важка страва готується, та щойно хтось просить води — кухар відкладає ніж і подає воду. Замовлення змінили — недорізане викидають.

**2. Як гілка в Git.** Новий вигляд готують окремо. Головна гілка живе, приймає термінові виправлення. Готово — злили одним рухом.

**3. Як смуги на дорозі.** Швидка їде своєю. Вантажівка доїде пізніше, але не заступить.

### Ключовий приклад: важкий список за введенням — трьома способами

Міряємо, скільки щонайбільше чекає літера.

```jsx
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Row = memo(() => {
  slow(5);
  return null;
});
const List = memo(({ query }) => Array.from({ length: 40 }, (_, i) => <Row key={i + query} />));
const check = async (App) => {
  await render(<App key={App.name} />);
  await sleep(400);
  const field = $("input");
  const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  let worst = 0;
  for (const value of ["t", "te", "tea"]) {
    const start = performance.now();
    set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(0);
    worst = Math.max(worst, performance.now() - start);
  }
  await sleep(700);
  console.log(
    App.name.padEnd(10),
    worst > 100 ? "a letter freezes" : "letters are smooth",
    "| list for:",
    $("output").textContent,
  );
};
const Urgent = () => {
  const [query, setQuery] = useState("");
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <output>{query}</output>
      <List query={query} />
    </>
  );
};
await check(Urgent);

const Transition = () => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const change = ({ target }) => {
    setQuery(target.value);
    startTransition(() => setFilter(target.value));
  };
  return (
    <>
      <input value={query} onChange={change} />
      <output>{filter}</output>
      <List query={filter} />
    </>
  );
};
await check(Transition);

const Delayed = () => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setFilter(query), 300);
    return () => clearTimeout(id);
  }, [query]);
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <output>{filter}</output>
      <List query={filter} />
    </>
  );
};
await check(Delayed);
```

```text
Urgent     a letter freezes | list for: tea
Transition letters are smooth | list for: tea
Delayed    letters are smooth | list for: tea
```

- **Терміново** — кожна літера платить за весь список.
- **Перехід** ✓ — літери миттєві, список приходить, щойно зможе; на швидкому комп'ютері — без жодної затримки.
- **Таймер** — літери теж плавні, але чекають 300 мс **усі**, навіть власники швидких комп'ютерів, а коли таймер спрацює, рендер знов блокує.

**Урок:** затримка вгадує, **коли** працювати. Перехід змінює те, **чи можна перервати**. Затримка лишається для **мережі**: перехід не зменшує кількості запитів.

### Передбачте

1. `startTransition(() => { setTimeout(() => setX(1), 0); })`. Чи буде `setX` переходом? 2. Скільки рендерів щонайменше дає перехід через `useTransition`? 3. Чи стабільна функція `startTransition`?

*Міркування:* 1 — ні: викликається вже після неї. 2 — два. 3 — так.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| перехід для значення поля | введення не працює | термінове для поля |
| `set…` після `await` без обгортки | звичайне термінове | ще раз `startTransition` |
| один величезний компонент | немає де перервати | дрібніші компоненти |
| дитина без `memo` | терміновий рендер теж важкий | `memo` для важкої частини |
| чекати порядку від дій | старе поверх нового | `useActionState` або скасування |
| перехід замість затримки запитів | запит на кожну літеру | затримка або скасування |

## Шпаргалка

```js
const [isPending, startTransition] = useTransition();
startTransition(() => setX(…))          нетермінове, переривне, без заглушки
startTransition(async () => { await …; startTransition(() => setX(…)); })
функція виконується ОДРАЗУ;   isPending — терміновим рендером
поле введення — ніколи;   важка дитина — у memo
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Послідовність рендерів?

```jsx
const log = [];
const A = () => {
  const [n, set] = useState(0);
  const [p, start] = useTransition();
  log.push(`${n}${p ? "*" : ""}`);
  return (
    <button
      onClick={() => {
        set((x) => x + 1);
        start(() => set((x) => x + 10));
      }}
    >
      go
    </button>
  );
};
await render(<A />);
await click("go");
console.log(log);
```

**2.** Що термінове, а що перехід: текст у полі; результати пошуку; відкриття меню; зміна сторінки; позиція повзунка?

**3.** Чи працює `startTransition` з пакета?

```jsx
const A = () => {
  const [n, set] = useState(0);
  return <button onClick={() => startTransition(() => set(5))}>go{n}</button>;
};
await render(<A />);
await click("go0");
console.log(text());
```

**4.** Чи правильно: `startTransition(setTab("posts"))`?

**5.** Притуште старий вміст, доки готується новий.

```jsx
const A = () => {
  const [t, set] = useState("a");
  const [p, start] = useTransition();
  return (
    <>
      <p style={{ opacity: p ? 0.5 : 1 }}>{t}</p>
      <button
        onClick={() =>
          start(async () => {
            await sleep(100);
            start(() => set("b"));
          })
        }
      >
        go
      </button>
    </>
  );
};
await render(<A />);
await click("go");
const a = $("p").style.opacity;
await sleep(150);
console.log(a, $("p").style.opacity, $("p").textContent);
```

### Рівень 2. Дії

**6.** Кнопка, що сама блокується на час дії.

```jsx
const Btn = ({ action, children }) => {
  const [p, start] = useTransition();
  return (
    <button disabled={p} onClick={() => start(() => action())}>
      {p ? "..." : children}
    </button>
  );
};
await render(<Btn action={() => sleep(80)}>save</Btn>);
await click("save");
const a = text();
await sleep(120);
console.log(a, text());
```

**7.** `set` після `await` без обгортки: чи буде вигляд оновлено?

```jsx
const A = () => {
  const [v, set] = useState("-");
  const [p, start] = useTransition();
  return (
    <button
      onClick={() =>
        start(async () => {
          await sleep(20);
          set("done");
          await sleep(120);
        })
      }
    >
      {v + (p ? "*" : "")}
    </button>
  );
};
await render(<A />);
$("button").click();
await sleep(90);
const a = text();
await sleep(200);
console.log(a, text());
```

**8.** Послідовні дії: лише остання має перемогти.

```jsx
const A = () => {
  const [v, set] = useState("-");
  const last = useRef(0);
  const save = (name, ms) =>
    startTransition(async () => {
      const id = ++last.current;
      await sleep(ms);
      if (id === last.current) startTransition(() => set(name));
    });
  return (
    <button
      onClick={() => {
        save("old", 60);
        save("new", 10);
      }}
    >
      {v}
    </button>
  );
};
await render(<A />);
await click("-");
await sleep(120);
console.log(text());
```

**9.** Чи потрібен `try/finally` для скидання `isPending`?

### Рівень 3. Глибше

**10.** Чому важку дитину треба загорнути в `memo`?

```jsx
let h = 0;
const Heavy = memo(({ x }) => {
  h++;
  return null;
});
const A = () => {
  const [q, setQ] = useState(0);
  const [d, setD] = useState(0);
  return (
    <>
      <button
        onClick={() => {
          setQ(1);
          startTransition(() => setD(1));
        }}
      >
        go
      </button>
      <Heavy x={d} />
    </>
  );
};
await render(<A />);
h = 0;
await click("go");
console.log(h);
```

**11.** Чи відміняє перехід уже надіслані запити?

**12.** Два різні переходи: чи чекає швидкий на повільний?

```jsx
const cache = new Map();
const wait = (k, ms) =>
  cache.get(k) ??
  cache
    .set(
      k,
      sleep(ms).then(() => k),
    )
    .get(k);
const Box = ({ name, ms }) => {
  const [k, set] = useState(null);
  return (
    <section>
      <button onClick={() => startTransition(() => set(name))}>{name}</button>
      <Suspense>
        <i>{k ? use(wait(k, ms)) : "-"}</i>
      </Suspense>
    </section>
  );
};
await render(
  <>
    <Box name="slow" ms={900} />
    <Box name="fast" ms={60} />
  </>,
);
await click("slow");
await click("fast");
await sleep(350);
console.log([...document.querySelectorAll("i")].map((n) => n.textContent));
await sleep(900);
console.log([...document.querySelectorAll("i")].map((n) => n.textContent));
```

**13.** Маршрутизатор: чому нову сторінку показують переходом?

**14.** Чому перехід не допоможе, якщо гальмує `useEffect` на 200 мс?

### Відповіді

1. `["0", "1*", "11"]`

   Спершу терміновий: `1` з очікуванням; потім перехід: `11`.

2. Термінове; перехід; термінове; перехід; термінове. Пряма відповідь на дотик — терміново.

3. `go5`

4. Ні: `setTab` викличеться терміново, ще до переходу, а `startTransition` отримає `undefined`. Потрібна функція.

5. `0.5 1 b`

6. `... save`

7. `done* done`

   Так, але **негайно**, терміново, поки дія ще триває. Обгорнуте чекало б разом з усім переходом.

8. `new`

9. Ні: `isPending` стане `false`, коли проміс завершиться хоч успіхом, хоч помилкою. `try/catch` потрібен, лише щоб показати помилку на місці, а не в межі помилок.

10. `1`

   Один раз — у переході. Без `memo` терміновий рендер теж пройшов би крізь неї, і введення чекало б.

11. Ні: React кидає **рендер**, але мережа про це не знає. Скасування — `AbortController`.

12. Результат:

   ```text
   ["-", "fast"]
   ["slow", "fast"]
   ```

   Ні: з React 19.3 незалежні переходи рендеряться окремо. Раніше швидкий чекав би на повільний.

13. Стара лишається живою, доки нова завантажується; клік «назад» перериває рендер; заглушки не блимають; можна ввімкнути `<ViewTransition>`.

14. Переривним є **рендер**. Ефект — звичайний синхронний код: розбийте роботу на частини або винесіть у Web Worker.
