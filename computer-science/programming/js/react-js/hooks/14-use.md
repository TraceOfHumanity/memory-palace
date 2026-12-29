# `use`: прочитати проміс або контекст

`const user = use(userPromise)` — і в `user` уже **дані**, без `await`, без `isLoading`, без ефекту. Якщо проміс ще не готовий, компонент просто **не показується**: замість нього — заглушка найближчої межі `<Suspense>`. Коли дані прийдуть, React викличе його знову.

Єдиний із хуків, якому дозволено стояти в `if`, у циклі й після `return`: він не має комірки, бо ресурс отримує аргументом.

Пов'язані нотатки: [05-useEffect.md](05-useEffect.md), [10-useContext.md](10-useContext.md), [12-useTransition.md](12-useTransition.md), [01-rules-of-hooks.md](01-rules-of-hooks.md).

## 1. Проміс

```jsx
const loadUser = async (id) => {
  await sleep(100);
  return { id, name: "Ann" };
};
const User = ({ promise }) => {
  console.log("render User");
  const user = use(promise);
  console.log("have", user.name);
  return <p>{user.name}</p>;
};
const promise = loadUser(1);
await render(
  <Suspense fallback={<p>loading</p>}>
    <User promise={promise} />
  </Suspense>,
);
console.log(text());
await sleep(400);
console.log(text());
```

```text
render User
render User
loading
render User
have Ann
Ann
```

`use` **перервав** рендер (усередині він кидає спеціальний виняток), React показав заглушку, а коли проміс завершився — почав компонент **спочатку**. Рядок `have Ann` виконався лише в останній спробі.

Звідси вимога чистоти: код **до** `use` виконується кілька разів.

## 2. Проміс не можна створювати в рендері

Кожна спроба створила б **новий** проміс — і чекала б уже на нього:

```jsx
let requests = 0;
const load = () => {
  requests++;
  return sleep(10).then(() => "data");
};
const Broken = () => <p>{use(load())}</p>;
await render(
  <Suspense fallback={<p>loading</p>}>
    <Broken />
  </Suspense>,
);
await sleep(300);
console.log("requests keep coming:", requests > 3, "| screen:", text());
await unmount();
```

```text
requests keep coming: true | screen: loading
```

Проміс має прийти з місця, яке **переживає** невдалий рендер:

| Звідки | Приклад |
|---|---|
| серверний компонент | `<User promise={db.user(id)} />` |
| кеш поза React | `Map` за ключем, TanStack Query |
| обробник чи маршрутизатор | створили за кліком, поклали в стан |

```jsx
const cache = new Map();
const cached = (key, load) => {
  if (!cache.has(key)) cache.set(key, load(key));
  return cache.get(key);
};
let requests = 0;
const load = async (id) => {
  requests++;
  await sleep(30);
  return `user ${id}`;
};
const User = ({ id }) => <i>{use(cached(id, load))} </i>;
await render(
  <Suspense fallback="loading">
    <User id={1} />
    <User id={1} />
    <User id={2} />
  </Suspense>,
);
await sleep(400);
console.log(text(), "| requests:", requests);
```

```text
user 1 user 1 user 2  | requests: 2
```

Два компоненти з тим самим ключем — один запит. Справжньому кешеві потрібні ще скидання застарілого й межа розміру — тому беріть готовий.

## 3. Помилка

Відхилений проміс — помилка рендеру. Її ловить **межа помилок**, а не `try`:

```jsx
class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const retry = () => {
      this.props.onRetry();
      this.setState({ error: null });
    };
    return <button onClick={retry}>{`${error.message}, retry`}</button>;
  }
}
console.error = () => {};
let attempt = 0;
const load = async () => {
  await sleep(10);
  if (attempt++ === 0) throw new Error("offline");
  return "data";
};
const Data = ({ promise }) => <p>{use(promise)}</p>;
const App = () => {
  const [promise, setPromise] = useState(load);
  return (
    <Boundary onRetry={() => setPromise(load())}>
      <Suspense fallback={<p>loading</p>}>
        <Data promise={promise} />
      </Suspense>
    </Boundary>
  );
};
await render(<App />);
await sleep(400);
console.log(text());
await click("offline, retry");
await sleep(400);
console.log(text());
```

```text
offline, retry
data
```

Для повторної спроби потрібен **новий** проміс: старий назавжди відхилений.

Якщо помилка — звичайний випадок, перетворіть її на значення: `use(promise.catch(() => null))` — але сам `.catch(…)` теж створюйте поза рендером, бо він дає новий проміс.

## 4. Паралельно, а не водоспадом

```jsx
const measure = async (name, App) => {
  const start = performance.now();
  await render(
    <Suspense key={name} fallback="loading">
      <App />
    </Suspense>,
  );
  while (text() === "loading") await sleep(5);
  return performance.now() - start;
};
const cache = new Map();
const load = (key) => {
  if (!cache.has(key))
    cache.set(
      key,
      sleep(400).then(() => key),
    );
  return cache.get(key);
};
const Waterfall = () => {
  const user = use(load("user"));
  const posts = use(load(`posts of ${user}`));
  return `${user}, ${posts}`;
};
const Parallel = () => {
  const user = load("user2");
  const posts = load("posts2");
  return `${use(user)}, ${use(posts)}`;
};
const slow = await measure("waterfall", Waterfall);
const fast = await measure("parallel", Parallel);
console.log("parallel is faster:", fast < slow - 200);
```

```text
parallel is faster: true
```

Спершу **почніть усе**, потім читайте. Перший `use` зупиняє компонент, і запит, що стоїть нижче, навіть не вирушить.

Межі `<Suspense>` визначають, **що з'являється разом**: одна на все — усе одразу; окрема на повільне — швидке не чекатиме.

## 5. Контекст, та ще й за умовою

```jsx
const Theme = createContext("light");
const Line = ({ show }) => {
  if (!show) return null;
  const theme = use(Theme);
  return <hr className={theme} />;
};
await render(
  <Theme value="dark">
    <Line show={false} />
  </Theme>,
);
await render(
  <Theme value="dark">
    <Line show />
  </Theme>,
);
console.log(html());
```

```text
<hr class="dark">
```

Те саме, що `useContext`, але після раннього `return`. Для нового коду — рівноцінна заміна.

## 6. Чому не в `try` і не в обробнику

`use` повідомляє React про очікування **винятком**. `try/catch` перехопив би його:

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message.slice(0, 57) };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
console.error = () => {};
const promise = sleep(50).then(() => "data");
const Wrapped = () => {
  try {
    return use(promise);
  } catch (error) {
    return `swallowed: ${error.message.slice(0, 39)}`;
  }
};
await render(
  <Boundary>
    <Suspense fallback="loading">
      <Wrapped />
    </Suspense>
  </Boundary>,
);
console.log(text());
```

```text
swallowed: Suspense Exception: This is not a real 
```

А в обробнику чи ефекті рендеру немає — там звичайний `await`.

## 7. Оновлення даних

Змінився проміс — старий вміст зникне за заглушкою. Щоб лишити його, міняйте проміс у **переході**:

```jsx
const load = async (page) => {
  await sleep(150);
  return `page ${page}`;
};
const Data = ({ promise }) => <p>{use(promise)}</p>;
const App = ({ start }) => {
  const [state, setState] = useState({ page: 1, promise: start });
  const [isPending, startTransition] = useTransition();
  const next = () => {
    const page = state.page + 1;
    startTransition(() => setState({ page, promise: load(page) }));
  };
  return (
    <>
      <Suspense fallback={<p>loading</p>}>
        <Data promise={state.promise} />
      </Suspense>
      <output>{isPending ? "refreshing" : "ready"}</output>
      <button onClick={next}>next</button>
    </>
  );
};
await render(<App start={load(1)} />);
await sleep(500);
await click("next");
console.log($("p").textContent, $("output").textContent);
await sleep(500);
console.log($("p").textContent, $("output").textContent);
```

```text
page 1 refreshing
page 2 ready
```

## 8. Проти `await` і ефекту

| | `use(promise)` | `await` | ефект + стан |
|---|---|---|---|
| де | компонент, рендер | `async` функція, серверний компонент | клієнтський компонент |
| завантаження | `<Suspense>` | `<Suspense>` | свій `if (loading)` |
| помилка | межа помилок | `try/catch` або межа | свій `if (error)` |
| перегони відповідей | немає: проміс прив'язаний до пропса | немає | треба прапорець |
| хто починає запит | хтось **до** рендеру | сама функція | компонент **після** рендеру |

У серверному компоненті беріть `await`; у клієнтському, що отримав проміс, — `use`.

## Кілька способів зрозуміти

**1. Як закладка «повернуся».** Читач дійшов до сторінки, якої ще не надрукували. Відклав книжку, поставив табличку. Надрукували — читає розділ **від початку**.

**2. Як `throw`, що не помилка.** Компонент каже «зараз не можу», найближча межа ловить і показує заглушку.

**3. Як розпакування.** `Promise<User>` → `User`. Проміс — коробка; хто її замовив — інша справа, і точно не той, хто відкриває.

### Ключовий приклад: профіль за `id` — трьома способами

```jsx
const delays = { ann: 150, bob: 20 };
const fetchUser = async (id) => {
  await sleep(delays[id]);
  return `${id}!`;
};
const check = async (App) => {
  await render(<App key={App.name} id="ann" />);
  await render(<App key={App.name} id="bob" />);
  await sleep(600);
  console.log(App.name.padEnd(8), "want bob, see", text());
};

const Naive = ({ id }) => {
  const [user, setUser] = useState(null);
  useEffect(() => {
    fetchUser(id).then(setUser);
  }, [id]);
  return user ?? "loading";
};
await check(Naive);

const Careful = ({ id }) => {
  const [state, setState] = useState({ id: null });
  useEffect(() => {
    let current = true;
    fetchUser(id).then(
      (user) => current && setState({ id, user }),
      (error) => current && setState({ id, error }),
    );
    return () => {
      current = false;
    };
  }, [id]);
  if (state.id !== id) return "loading";
  return state.error ? "failed" : state.user;
};
await check(Careful);

const cache = new Map();
const userPromise = (id) => cache.get(id) ?? cache.set(id, fetchUser(id)).get(id);
const Profile = ({ id }) => use(userPromise(id));
const WithUse = ({ id }) => (
  <Suspense fallback="loading">
    <Profile id={id} />
  </Suspense>
);
await check(WithUse);
```

```text
Naive    want bob, see ann!
Careful  want bob, see bob!
WithUse  want bob, see bob!
```

- **Наївний ефект** — показав Анну: її відповідь прийшла пізніше.
- **Ретельний ефект** ✓ — правильно, але п'ятнадцять рядків на кожен запит.
- **`use` + кеш** ✓ — перегонів немає **за будовою**: для `bob` читається лише проміс `bob`.

**Урок:** перегони виникають, коли відповідь кладуть у спільне місце «останнього результату». Прив'яжіть результат до ключа — і нема чого переганяти.

### Передбачте

1. `use(Promise.resolve(1))` у рендері. 2. Немає жодної межі `Suspense`. Що буде під час першого показу? 3. Проміс уже завершився й прочитаний раніше. Чи блимне заглушка?

*Міркування:* 1 — новий проміс щоразу; React попередить. 2 — нічого не з'явиться, доки дані не прийдуть. 3 — ні: React запам'ятав результат на самому промісі.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `use(fetch(…))` у рендері | нескінченні запити | кеш, стан, серверний компонент |
| `use` у `try/catch` | зламана заглушка | межа помилок |
| два `use` підряд із запитами на місці | водоспад | почати всі, потім читати |
| проміс у `useState(load())` | запит щорендеру | `useState(load)` або `useState(() => load(id))` |
| зміна проміса без переходу | блимає заглушка | `startTransition` |
| `use` в обробнику | помилка | `await` |

## Шпаргалка

```js
use(promise)   чекає → <Suspense fallback>;   помилка → межа помилок
use(Context)   = useContext, але можна за умовою
проміс створювати ПОЗА рендером, один на ключ
почати всі запити → потім use, use, use
новий проміс → у переході, щоб не ховати старе
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки разів виконається рядок до `use`?

```jsx
let n = 0;
const p = sleep(20).then(() => 1);
const A = () => {
  n++;
  return use(p);
};
await render(
  <Suspense>
    <A />
  </Suspense>,
);
await sleep(300);
console.log(n > 1, text());
```

**2.** Дві межі: що видно спершу?

```jsx
const fast = sleep(20).then(() => "fast"),
  slow = sleep(900).then(() => "slow");
const A = ({ p }) => use(p);
await render(
  <>
    <Suspense fallback="1">
      <A p={fast} />
    </Suspense>
    |
    <Suspense fallback="2">
      <A p={slow} />
    </Suspense>
  </>,
);
await sleep(450);
console.log(text());
```

**3.** Одна межа на обох.

```jsx
const fast = sleep(20).then(() => "fast"),
  slow = sleep(900).then(() => "slow");
const A = ({ p }) => use(p);
await render(
  <Suspense fallback="wait">
    <A p={fast} />|<A p={slow} />
  </Suspense>,
);
await sleep(450);
console.log(text());
```

**4.** Прочитайте контекст у циклі.

```jsx
const A = createContext("a"),
  B = createContext("b");
const R = () => [A, B].map((c) => use(c)).join("+");
await render(
  <B value="x">
    <R />
  </B>,
);
console.log(text());
```

**5.** Чим `useState(load())` гірше за `useState(load)`?

```jsx
let n = 0;
const load = () => (n++, Promise.resolve(1));
const A = () => {
  useState(load());
  const [, set] = useState(0);
  return <button onClick={() => set((x) => x + 1)}>go</button>;
};
await render(<A />);
await click("go");
await click("go");
console.log(n);
```

### Рівень 2. Дані

**6.** Кнопка, що починає завантаження.

```jsx
const A = ({ p }) => <i>{use(p)}</i>;
const App = () => {
  const [p, set] = useState(null);
  return (
    <>
      {p ? (
        <Suspense fallback="...">
          <A p={p} />
        </Suspense>
      ) : (
        "empty"
      )}
      <button onClick={() => set(sleep(100).then(() => "data"))}>load</button>
    </>
  );
};
await render(<App />);
const a = text();
await click("load");
const b = text();
await sleep(500);
console.log(a, b, text());
```

**7.** Помилку — у значення.

```jsx
const p = sleep(5)
  .then(() => {
    throw new Error("x");
  })
  .catch(() => "nothing");
const A = () => use(p);
await render(
  <Suspense>
    <A />
  </Suspense>,
);
await sleep(300);
console.log(text());
```

**8.** Почніть завантаження під час наведення, прочитайте після кліку.

```jsx
let n = 0;
const cache = new Map();
const get = (id) => cache.get(id) ?? cache.set(id, (n++, sleep(30).then(() => `u${id}`))).get(id);
const U = ({ id }) => <b>{use(get(id))}</b>;
const App = () => {
  const [id, set] = useState(null);
  return (
    <>
      <button onMouseEnter={() => get(1)} onClick={() => set(1)}>
        open
      </button>
      <Suspense fallback={<b>wait</b>}>{id && <U id={id} />}</Suspense>
    </>
  );
};
await render(<App />);
get(1);
await sleep(60);
await click("open");
await sleep(20);
console.log($("b").textContent, n);
```

**9.** Скидання кешу після зміни на сервері. Що треба зробити?

**10.** `Promise.all` чи два `use`?

```jsx
const a = sleep(10).then(() => 1),
  b = sleep(20).then(() => 2);
const both = Promise.all([a, b]);
const A = () => {
  const [x, y] = use(both);
  return x + y;
};
await render(
  <Suspense>
    <A />
  </Suspense>,
);
await sleep(300);
console.log(text());
```

### Рівень 3. Міркування

**11.** Чому компонент, що чекає, втрачає `useState`, якщо чекає під час першого показу?

```jsx
let init = 0;
const p = sleep(20).then(() => "x");
const A = () => {
  const [id] = useState(() => ++init);
  return `${use(p)}${id > 1}`;
};
await render(
  <Suspense>
    <A />
  </Suspense>,
);
await sleep(300);
console.log(text());
```

**12.** Чому `use` не порушує правила порядку?

**13.** Серверний компонент передав проміс клієнтському. Навіщо, якщо сервер міг дочекатися?

**14.** Анімація появи: чому заглушка тримається довше, ніж ішов запит?

### Відповіді

1. `true 1`

   Щонайменше двічі: перерваний рендер почався спочатку.

2. `fast|2`

3. `wait`

4. `a+x`

5. `3`

6. `emptyload ...load dataload`

7. `nothing`

8. `wait 1`

9. Вилучити ключ із кешу й у переході змусити читачів узяти новий проміс (змінити стан із номером версії). Це саме та робота, яку краще доручити бібліотеці.

10. `3`

   Рівноцінно, якщо обидва вже **почато**. `Promise.all` теж створюйте поза рендером.

11. `xtrue`

   Його ще не було на екрані, тож незавершений рендер викинуто разом із комірками. Тому кеш у `useState` чи `useRef` **цього ж** компонента не допоможе.

12. Він не зберігає нічого у списку комірок. Проміс чи контекст — аргумент, а результат проміса React тримає на самому промісі.

13. Щоб не затримувати решту сторінки: сервер відразу віддає розмітку із заглушкою, а дані приходять тим самим потоком пізніше.

14. React навмисно не показує межі одну за одною надто часто: близькі появи групуються, щоб сторінка не смикалася.
