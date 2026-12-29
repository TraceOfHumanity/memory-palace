# Межі: `Suspense` і межі помилок

Частина сторінки ще не готова. Частина сторінки зламалася. У звичайному коді кожен компонент дбає про це сам: `if (loading)`, `if (error)`, і так двадцять разів. React пропонує **межі**: компонент просто каже «я чекаю» або «я впав», а **хтось вище** вирішує, що показати натомість.

Пов'язані нотатки: [14-use.md](hooks/14-use.md), [12-useTransition.md](hooks/12-useTransition.md), [10-server.md](10-server.md).

## 1. `Suspense`: заглушка для того, хто чекає

```jsx
const load = (value, ms) => sleep(ms).then(() => value);
const Show = ({ promise }) => <p>{use(promise)}</p>;
const profile = load("Ann", 50);
await render(
  <main>
    <h1>Page</h1>
    <Suspense fallback={<p>loading…</p>}>
      <Show promise={profile} />
    </Suspense>
  </main>,
);
console.log(text());
await sleep(500);
console.log(text());
```

```text
Pageloading…
PageAnn
```

Чекати вміють: `use(promise)`, `lazy`, каркаси й бібліотеки запитів із підтримкою `Suspense`. **Не** вмикають межу запит у `useEffect` і звичайний `setState`.

## 2. Де ставити межі

Межа — це рішення **дизайну**: що з'являється разом.

```jsx
const load = (value, ms) => sleep(ms).then(() => value);
const Show = ({ promise }) => <i>{use(promise)} </i>;
const page = () => ({ menu: load("menu", 20), feed: load("feed", 900) });
const One = ({ menu, feed }) => (
  <Suspense fallback="[page]">
    <Show promise={menu} />
    <Show promise={feed} />
  </Suspense>
);
const Two = ({ menu, feed }) => (
  <Suspense fallback="[page]">
    <Show promise={menu} />
    <Suspense fallback="[feed]">
      <Show promise={feed} />
    </Suspense>
  </Suspense>
);
for (const Layout of [One, Two]) {
  await render(<Layout key={Layout.name} {...page()} />);
  await sleep(500);
  const early = text();
  await sleep(900);
  console.log(Layout.name, "early:", early, "| later:", text());
}
```

```text
One early: [page] | later: menu feed 
Two early: menu [feed] | later: menu feed 
```

- Замало меж — швидке чекає на повільне.
- Забагато — двадцять спінерів, сторінка стрибає.
- Орієнтир: каркас сторінки одразу, далі — по межі на **змістовний блок**.

Заглушка має займати стільки ж місця, скільки вміст: сірі прямокутники, а не спінер, після якого все зсунеться.

**Уже показане не ховати**: зміна вкладки в `startTransition` лишить старий вигляд, доки новий готується.

## 3. `lazy`: код за потреби

```jsx
const files = {
  "./Chart.jsx": async () => (await sleep(60), { default: ({ name }) => <b>chart of {name}</b> }),
};
const importFile = (path) => {
  console.log("download", path);
  return files[path]();
};
const Chart = lazy(() => importFile("./Chart.jsx"));
const App = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(!open)}>toggle</button>
      {open && (
        <Suspense fallback="loading">
          <Chart name="sales" />
        </Suspense>
      )}
    </>
  );
};
await render(<App />);
console.log("page shown");
await click("toggle");
console.log(text());
await sleep(500);
console.log(text());
await click("toggle");
await click("toggle");
console.log(text());
```

```text
page shown
download ./Chart.jsx
toggleloading
togglechart of sales
togglechart of sales
```

У справжньому коді — `lazy(() => import("./Chart.jsx"))`; збирач винесе файл окремо. Потрібен експорт за замовчуванням. Оголошуйте `lazy` **на рівні модуля**: у компоненті він щоразу новий.

Що ділити: сторінки (робить маршрутизатор), редактор, графік, мапа — важке й не одразу потрібне. Щоб не чекати після кліку, почніть завантаження під час наведення: той самий `import()` удруге не вантажить.

## 4. Межа помилок

Помилка під час рендеру без межі **знімає весь застосунок** — порожній екран. Межа обмежує втрати:

```jsx
class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.log(
      "report:",
      error.message,
      "| in:",
      info.componentStack.trim().split("\n")[0].trim().split(" ")[1],
    );
  }
  render() {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}
console.error = () => {};
const Broken = () => {
  throw new Error("no data");
};
await render(
  <>
    <h1>Shop</h1>
    <Boundary fallback={<p>ads are away</p>}>
      <Broken />
    </Boundary>
    <p>goods</p>
  </>,
);
console.log(text());
```

```text
report: no data | in: Broken
Shopads are awaygoods
```

Це єдине, для чого досі потрібен **клас**: хука немає. Зазвичай беруть пакет `react-error-boundary` — або цей клас раз на проєкт.

- `getDerivedStateFromError` — що показати;
- `componentDidCatch` — кому повідомити (Sentry тощо).

## 5. Чого межа не ловить

| Помилка | Ловить? |
|---|---|
| у рендері, ефекті, `use` відхиленого проміса | так |
| у дії (`startTransition`, `<form action>`) | так |
| в обробнику події | **ні** → `try/catch` |
| у `setTimeout`, звичайному `async` | **ні** |
| у самій межі | ні — ловить вища |

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: `boundary: ${error.message}` };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
console.error = () => {};
const Save = () => {
  const [error, setError] = useState(null);
  const [, startTransition] = useTransition();
  const fail = async () => {
    throw new Error("offline");
  };
  const shown = () => fail().catch((e) => setError(e.message));
  return (
    <>
      <button onClick={shown}>show here</button>
      <button onClick={() => startTransition(fail)}>send up</button>
      <output>{error}</output>
    </>
  );
};
await render(
  <Boundary>
    <Save />
  </Boundary>,
);
await click("show here");
console.log($("output").textContent);
await click("send up");
console.log(text());
```

```text
offline
boundary: offline
```

Правило: **очікувана** невдача (мережа, перевірка) — повідомлення на місці. **Несподівана** — у межу.

## 6. Спробувати ще раз

```jsx
class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return <button onClick={this.props.onReset}>retry</button>;
  }
}
console.error = () => {};
let isUp = false;
const Data = () => {
  if (!isUp) throw new Error("down");
  return <p>data</p>;
};
const App = () => {
  const [attempt, setAttempt] = useState(0);
  return (
    <Boundary resetKey={attempt} onReset={() => setAttempt(attempt + 1)}>
      <Data />
    </Boundary>
  );
};
await render(<App />);
console.log(text());
await click("retry");
console.log(text());
isUp = true;
await click("retry");
console.log(text());
```

```text
retry
retry
data
```

Простіше — `key` на межі: `<Boundary key={pathname}>` сам скидає її під час переходу на іншу сторінку. Без цього помилка однієї сторінки «прилипне» до всіх.

Якщо падав запит, скиньте і **кеш**: інакше прочитаєте той самий відхилений проміс.

## 7. Рівні меж

1. **Корінь** — «щось пішло не так, перезавантажте». Щоб ніколи не було порожнього екрана.
2. **Сторінка** — меню лишається живим.
3. **Необов'язковий блок** — реклама, порада, графік: зник — і нехай.

Межі зі смислом: якщо впав кошик, не показуйте кнопку «оплатити» поруч.

`createRoot(node, { onCaughtError, onUncaughtError, onRecoverableError })` — одне місце, щоб звітувати про всі помилки.

## Кілька способів зрозуміти

**1. Як `try/catch` для дерева.** Помилка летить угору до найближчого `catch`. «Чекаю» — теж летить, до найближчого `Suspense`.

**2. Як запобіжники в щитку.** Коротке замикання в кухні не гасить увесь дім — якщо кухня на своєму автоматі.

### Ключовий приклад: сторінка з ненадійною порадою — трьома способами

Порада спершу вантажиться, а потім падає.

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
console.error = () => {};
const fail = () => sleep(60).then(() => Promise.reject(new Error("tips are down")));
const Tip = ({ promise }) => <i>{use(promise)}</i>;
const Manual = ({ promise }) => {
  const [tip, setTip] = useState("…");
  useEffect(() => {
    let current = true;
    promise.then(
      (next) => current && setTip(next),
      () => current && setTip(""),
    );
    return () => {
      current = false;
    };
  }, [promise]);
  return (
    <>
      <h1>Shop </h1>
      {tip}
    </>
  );
};
const views = {
  "one for all": (promise) => (
    <Boundary fallback="Oops">
      <Suspense fallback="…">
        <h1>Shop </h1>
        <Tip promise={promise} />
      </Suspense>
    </Boundary>
  ),
  "by hand": (promise) => <Manual promise={promise} />,
  "own bounds": (promise) => (
    <>
      <h1>Shop </h1>
      <Boundary fallback="">
        <Suspense fallback="…">
          <Tip promise={promise} />
        </Suspense>
      </Boundary>
    </>
  ),
};
for (const [name, view] of Object.entries(views)) {
  await render(<div key={name}>{view(fail())}</div>);
  const early = text();
  await sleep(500);
  console.log(name.padEnd(12), "early:", JSON.stringify(early), "| later:", JSON.stringify(text()));
}
```

```text
one for all  early: "…" | later: "Oops"
by hand      early: "Shop …" | later: "Shop "
own bounds   early: "Shop …" | later: "Shop "
```

- **Одна межа на все** — через пораду зникла крамниця.
- **Вручну** ✓ — правильно, але цей код повторюється в кожному блоці.
- **Власні межі** ✓ — сторінка жива від першої миті, а блок чесно зник.

**Урок:** межа ставиться там, де ви готові **пожертвувати** вмістом. Спитайте про кожен блок: «сторінка без нього має сенс?»

### Передбачте

1. Межа помилок стоїть **у тому ж** компоненті, що падає. Чи врятує? 2. Запит у `useEffect` усередині `Suspense`. Чи буде заглушка? 3. `lazy` усередині компонента?

*Міркування:* 1 — ні: межа має бути вище. 2 — ні. 3 — щорендеру новий тип: стан губиться.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| немає жодної межі помилок | білий екран | хоча б коренева |
| `try { return <Child /> } catch` | не ловить: дитину викличуть потім | межа |
| проміс створено в рендері | вічна заглушка | кеш, стан, сервер |
| спінер замість каркаса | стрибки вигляду | заглушка того ж розміру |
| межа не скидається | помилка прилипла | `key`, `resetKey` |
| помилка схована мовчки | ніхто не дізнався | `componentDidCatch` → звіт |

## Шпаргалка

```jsx
<ErrorBoundary fallback={…}>        впало
  <Suspense fallback={<Skeleton />}> чекає
    <Content />
  </Suspense>
</ErrorBoundary>
const Page = lazy(() => import("./Page.jsx"));      рівень модуля
обробники й таймери межа не ловить → try/catch або дія
```

## Задачі для закріплення

### Рівень 1. Межі

**1.** Яка заглушка з'явиться?

```jsx
const p = sleep(300).then(() => "x");
const A = () => use(p);
await render(
  <Suspense fallback="outer">
    <b>t </b>
    <Suspense fallback="inner">
      <A />
    </Suspense>
  </Suspense>,
);
console.log(text());
```

**2.** Чи змонтується сусід, поки межа чекає?

```jsx
const p = sleep(150).then(() => "x");
const A = () => use(p);
const N = () => {
  useEffect(() => {
    console.log("mounted");
  }, []);
  return "n";
};
await render(
  <Suspense fallback="wait">
    <N />
    <A />
  </Suspense>,
);
console.log(text());
await sleep(400);
console.log(text());
```

**3.** Чи зловить `try/catch` помилку дитини?

```jsx
console.error = () => {};
class B extends Component {
  state = {};
  static getDerivedStateFromError() {
    return { e: 1 };
  }
  render() {
    return this.state.e ? "boundary" : this.props.children;
  }
}
const Bad = () => {
  throw new Error("x");
};
const P = () => {
  try {
    return <Bad />;
  } catch {
    return "caught";
  }
};
await render(
  <B>
    <P />
  </B>,
);
console.log(text());
```

**4.** Іменований експорт у `lazy`.

```jsx
const mod = async () => ({ Chart: () => "chart" });
const Chart = lazy(async () => ({ default: (await mod()).Chart }));
await render(
  <Suspense>
    <Chart />
  </Suspense>,
);
await sleep(350);
console.log(text());
```

### Рівень 2. Застосування

**5.** Межа, що дає функцію повтору.

```jsx
console.error = () => {};
let n = 0;
class B extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error
      ? this.props.fallback(this.state.error, () => this.setState({ error: null }))
      : this.props.children;
  }
}
const Flaky = () => {
  if (n === 0) throw new Error("x");
  return "ok";
};
await render(
  <B
    fallback={(e, retry) => (
      <button
        onClick={() => {
          n = 1;
          retry();
        }}
      >
        {e.message}
      </button>
    )}
  >
    <Flaky />
  </B>,
);
await click("x");
console.log(text());
```

**6.** Помилку з таймера — у межу.

```jsx
console.error = () => {};
class B extends Component {
  state = {};
  static getDerivedStateFromError(e) {
    return { m: e.message };
  }
  render() {
    return this.state.m ?? this.props.children;
  }
}
const A = () => {
  const [, set] = useState();
  useEffect(() => {
    const t = setTimeout(() => {
      set(() => {
        throw new Error("late");
      });
    }, 20);
    return () => clearTimeout(t);
  }, []);
  return "fine";
};
await render(
  <B>
    <A />
  </B>,
);
await sleep(80);
console.log(text());
```

**7.** Завантажте код заздалегідь під час наведення.

```jsx
let loads = 0;
let cached;
const load = () => (cached ??= (loads++, sleep(20).then(() => ({ default: () => "page" }))));
const Page = lazy(load);
const A = () => {
  const [o, set] = useState(false);
  return (
    <>
      <button onMouseEnter={load} onClick={() => set(true)}>
        open
      </button>
      {o && (
        <Suspense fallback="wait">
          <Page />
        </Suspense>
      )}
    </>
  );
};
await render(<A />);
load();
await sleep(50);
await click("open");
await sleep(350);
console.log(text(), loads);
```

**8.** Скиньте межу під час переходу.

```jsx
console.error = () => {};
class B extends Component {
  state = {};
  static getDerivedStateFromError() {
    return { e: 1 };
  }
  render() {
    return this.state.e ? "error" : this.props.children;
  }
}
const Page = ({ p }) => {
  if (p === "bad") throw new Error("x");
  return p;
};
const A = ({ p }) => (
  <B key={p}>
    <Page p={p} />
  </B>
);
await render(<A p="bad" />);
const x = text();
await render(<A p="home" />);
console.log(x, text());
```

### Рівень 3. Міркування

**9.** Сторінка товару: назва й ціна, відгуки, «схожі товари». Розставте межі.

**10.** Після розгортання нової версії `lazy` падає у старих вкладках. Чому й що робити?

**11.** Чому не показувати користувачеві `error.message`?

**12.** Помилка гідратації — це межа помилок?

### Відповіді

1. `t inner`

2. Результат:

   ```text
   wait
   mounted
   nx
   ```

   Ні: усередині однієї межі — усе або нічого.

3. `boundary`

4. `chart`

5. `ok`

6. `late`

   Помилка всередині оновлювача стається вже під час рендеру. Те саме дає `showBoundary` з пакета.

7. `openpage 1`

8. `error home`

9. Назва й ціна — без окремої заглушки, разом зі сторінкою; відгуки — свій `Suspense` і своя межа з повтором; схожі — `Suspense` і межа, що просто ховає блок.

10. Старі файли зникли з сервера, `import()` дає помилку мережі. Лишати попередні файли на час, а в межі запропонувати перезавантажити сторінку.

11. Там технічні подробиці, інколи з внутрішніми адресами. Людині — що сталося і що робити; подробиці — у звіт.

12. Ні: React сам перемалює цю частину на клієнті й повідомить через `onRecoverableError`. Причина все одно варта виправлення: [10-server.md](10-server.md).
