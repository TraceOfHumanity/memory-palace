# Екосистема й устрій застосунку

React дає компоненти й стан. Адреси, запити, стилі, форми, перевірка, теки — ваш вибір, і бібліотек на кожен пункт десятки. Добра новина: рішень насправді з десяток, і більшість можна відкласти, доки не заболить.

Пов'язані нотатки: [06-state-and-data-flow.md](06-state-and-data-flow.md), [10-server.md](10-server.md), [Vitest — зміст](../../testing/vitest/Vitest%20—%20зміст.md).

## 1. Каркас чи збирач

| | Vite + бібліотеки | Каркас: Next.js, React Router |
|---|---|---|
| сервер, пошукові системи | ні | так |
| маршрути, дані, збірка | складаєте самі | готові й узгоджені |
| розміщення | будь-який файловий сервер | Node або платформа |
| коли | кабінет, інструмент, віджет | публічний сайт, магазин |

Create React App покинуто — не починайте з нього.

## 2. Типовий набір

| Потреба | Перший вибір | Коли інше |
|---|---|---|
| маршрути | React Router, TanStack Router | вбудовані в каркас |
| дані сервера | **TanStack Query** | серверні компоненти; GraphQL — Apollo |
| спільний стан | контекст → **Zustand** | велика команда, журнал дій — Redux Toolkit; атоми — Jotai |
| форми | `useActionState` | довгі — React Hook Form |
| схеми | Zod, Valibot | |
| стилі | CSS Modules, Tailwind | |
| складні віджети | Radix, React Aria, Base UI; shadcn/ui | |
| таблиці, довгі списки | TanStack Table, Virtual | |
| рух | CSS, `<ViewTransition>`, Motion | |
| тести | Vitest, Testing Library, Playwright | |

Перш ніж ставити пакет: чи вміє це **платформа** (`<dialog>`, `Intl`, `fetch`, CSS)? Скільки важить? Чи живий? Чи легко буде викинути?

## 3. Навіщо бібліотека запитів

`useEffect` + `fetch` здається простим, доки не згадати: перегони, повтор, кеш, один запит на п'ять компонентів, оновлення після зміни, повернення на вкладку. Ядро ідеї — **кеш за ключем із підпискою**:

```jsx
const createClient = () => {
  const entries = new Map();
  const entry = (key) => {
    if (!entries.has(key))
      entries.set(key, { state: { status: "pending" }, listeners: new Set(), promise: null });
    return entries.get(key);
  };
  const fetchKey = (key, load) => {
    const e = entry(key);
    e.promise ??= load()
      .then(
        (data) => ({ status: "success", data }),
        (error) => ({ status: "error", error }),
      )
      .then((state) => {
        e.state = state;
        e.promise = null;
        e.listeners.forEach((notify) => notify());
      });
    return e.promise;
  };
  return { entry, fetchKey };
};
const client = createClient();
const useQuery = (key, load) => {
  const { subscribe, get } = useMemo(() => {
    const e = client.entry(key);
    return {
      subscribe: (notify) => (e.listeners.add(notify), () => e.listeners.delete(notify)),
      get: () => e.state,
    };
  }, [key]);
  const start = useEffectEvent(() => client.fetchKey(key, load));
  useEffect(() => {
    if (client.entry(key).state.status === "pending") start();
  }, [key]);
  return useSyncExternalStore(subscribe, get);
};
let requests = 0;
let price = 50;
const loadTea = async () => {
  requests++;
  await sleep(20);
  return { price };
};
const Price = () => {
  const { status, data } = useQuery("tea", loadTea);
  return <b>{status === "success" ? data.price : "…"} </b>;
};
await render(
  <>
    <Price />
    <Price />
    <Price />
  </>,
);
await sleep(60);
console.log(text(), "| requests:", requests);
price = 45;
await client.fetchKey("tea", loadTea);
await settle();
console.log(text(), "| requests:", requests);
```

```text
50 50 50  | requests: 1
45 45 45  | requests: 2
```

Три компоненти, один запит; оновили ключ — оновилися всі. Справжня бібліотека додає термін придатності, повтори, скасування, прибирання.

У TanStack Query це `useQuery({ queryKey: ["tea"], queryFn })` і `queryClient.invalidateQueries({ queryKey: ["tea"] })` після зміни.

## 4. Маршрутизатор зсередини

```jsx
const RouteContext = createContext(null);
const Router = ({ children }) => {
  const [path, setPath] = useState("/");
  const navigate = useCallback((next) => startTransition(() => setPath(next)), []);
  const value = useMemo(() => ({ path, navigate }), [path, navigate]);
  return <RouteContext value={value}>{children}</RouteContext>;
};
const match = (pattern, path) =>
  new URLPattern({ pathname: pattern }).exec({ pathname: path })?.pathname.groups;
const Routes = ({ table }) => {
  const { path } = useContext(RouteContext);
  for (const [pattern, Page] of Object.entries(table)) {
    const params = match(pattern, path);
    if (params) return <Page {...params} />;
  }
  return <p>not found</p>;
};
const Link = ({ to, children }) => {
  const { navigate } = useContext(RouteContext);
  const go = (event) => {
    if (event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={go}>
      {children}
    </a>
  );
};
await render(
  <Router>
    <Link to="/goods/7">tea</Link>
    <Link to="/nowhere">lost</Link>
    <Routes table={{ "/": () => <p>home</p>, "/goods/:id": ({ id }) => <p>goods {id}</p> }} />
  </Router>,
);
const seen = [$("p").textContent];
for (const label of ["tea", "lost"]) {
  await click(label);
  seen.push($("p").textContent);
}
console.log(seen);
```

```text
["home", "goods 7", "not found"]
```

Справжній ще міняє адресу, пам'ятає прокрутку, вантажить дані й код **до** показу сторінки. Посилання лишається `<a href>`: відкривається в новій вкладці й копіюється.

## 5. Теки

Маленький застосунок: `components/`, `hooks/`, `lib/` — і годі. Коли росте, діліть **за справами**, а не за видом файлів:

```text
src/
  app/            маршрути, постачальники, стилі
  features/
    cart/         Cart.jsx  useCart.js  cart.api.js  cart.test.jsx  index.js
    catalog/
  shared/
    ui/           Button, Dialog — нічого не знають про кошик
    lib/          дати, гроші, fetch
```

- `features` можуть брати зі `shared`, але не навпаки й не одна в одної напряму.
- Зовні видно лише те, що вивозить `index.js`.
- Те, що змінюється разом, лежить поруч — тест, стилі й запити теж.
- Видалити справу = видалити теку. Добра перевірка будови.

## 6. Де межа логіки

Чотири шари, зверху вниз: **сторінка** (що завантажити, що скласти) → **компонент** (що показати) → **хук** (стан і життя) → **звичайні функції** (правила). Чим нижче, тим легше перевірити й перенести. Знижку, податок, перевірку дат React знати не повинен:

```jsx
const cartTotal = (items, { freeFrom = 1000, delivery = 80 } = {}) => {
  const goods = items.reduce((sum, { price, count }) => sum + price * count, 0);
  return { goods, delivery: goods === 0 || goods >= freeFrom ? 0 : delivery };
};
console.log(cartTotal([]), cartTotal([{ price: 50, count: 2 }]), cartTotal([{ price: 500, count: 2 }]));
```

```text
{ goods: 0, delivery: 0 } { goods: 100, delivery: 80 } { goods: 1000, delivery: 0 }
```

Жодного рендеру, щоб перевірити три правила.

## 7. Стилі

| Спосіб | За | Проти |
|---|---|---|
| **CSS Modules** | звичайний CSS, власні імена, нуль коду під час роботи | два файли |
| **Tailwind** | швидко, єдина шкала, малий CSS | довгі рядки класів |
| **CSS-in-JS під час роботи** | динаміка | рендер дорожчий, погано із серверними компонентами |
| `style={{ … }}` | значення, яке знає лише код | без `:hover` і медіазапитів |

Динамічне значення — через змінну: `style={{ "--progress": percent }}`, а решта в CSS.

## 8. Перевірка

- **Функції й редуктори** — звичайні тести.
- **Компоненти** — як користувач: знайти за роллю, натиснути, побачити текст. Не перевіряйте стан і кількість рендерів.
- **Мережу** підміняйте на межі (MSW), а не свої хуки.
- **Головні сценарії** — Playwright: вхід, покупка.

Докладно: [13 Тестування React-компонентів.md](../../testing/vitest/13%20Тестування%20React-компонентів.md).

## 9. Налагодження

| Повідомлення | Причина |
|---|---|
| `Too many re-renders` | `set…` у тілі рендеру або `onClick={save()}` |
| `Maximum update depth exceeded` | ефект міняє власну залежність |
| `Invalid hook call` | хук поза компонентом або **дві копії** React |
| `Rendered fewer/more hooks` | хук за умовою |
| `Objects are not valid as a React child` | об'єкт у `{…}` |
| `Each child in a list should have a unique "key"` | немає ключа на елементі масиву |
| `Hydration failed` | сервер і браузер намалювали різне |
| `… is changing an uncontrolled input` | `undefined` замість `""` |
| `Element type is invalid: … undefined` | помилка в імпорті: `{ X }` чи `X` |

Порядок пошуку: прочитати повідомлення цілком → React DevTools: які **пропси й стан** справді → звузити (прибирайте половину) → перевірити, чи дані **незмінні** → `StrictMode` увімкнено? → лінтер мовчить?

Лінтер `eslint-plugin-react-hooks` обов'язковий: він знає правила хуків, залежності й застереження компілятора. Вимкнений рядок — позика під відсотки.

## 10. Перед випуском

- Коренева межа помилок і звіт про них.
- Порожній, завантажувальний і хибний вигляд у кожного списку.
- `Tab` крізь головний сценарій.
- Розмір збірки, LCP на телефоні.
- Кнопка «назад», оновлення сторінки, повільна мережа, подвійний клік.
- Секретів у клієнті немає.
- Стара вкладка після нового розгортання не падає.

## Кілька способів зрозуміти

**1. Як кухня.** React — плита. Ножі й каструлі купуєте потроху, коли зрозуміли, що готуєте. Повний набір «на всякий випадок» лише захаращує.

**2. Як місто.** Квартали за справами (кошик, каталог), спільні дороги (`shared`). Місто, де всі двері в одному кварталі, а вікна в іншому, — це поділ за видом файлів.

### Ключовий приклад: «спільний» код — трьома способами

Картка товару й картка статті схожі. Статті додають дату, товарам — знижку.

```jsx
const show = async (name, goods, article) => {
  await render(
    <div key={name}>
      {goods}|{article}
    </div>,
  );
  console.log(name.padEnd(9), text());
};
const Universal = ({ type, title, price, discount, date }) => (
  <section>
    <h3>{title}</h3>
    {type === "goods" && price && <p>{discount ? price * (1 - discount) : price}</p>}
    {type === "article" && date && <time>{date}</time>}
  </section>
);
await show(
  "universal",
  <Universal type="goods" title="Tea" price={100} discount={0.2} />,
  <Universal type="article" title="News" date="May 5" />,
);

const GoodsCopy = ({ title, price, discount = 0 }) => (
  <section>
    <h3>{title}</h3>
    <p>{price * (1 - discount)}</p>
  </section>
);
const ArticleCopy = ({ title, date }) => (
  <section>
    <h3>{title}</h3>
    <time>{date}</time>
  </section>
);
await show(
  "copies",
  <GoodsCopy title="Tea" price={100} discount={0.2} />,
  <ArticleCopy title="News" date="May 5" />,
);

const Card = ({ title, children }) => (
  <section>
    <h3>{title}</h3>
    {children}
  </section>
);
const Goods = ({ title, price, discount = 0 }) => (
  <Card title={title}>
    <p>{price * (1 - discount)}</p>
  </Card>
);
const Article = ({ title, date }) => (
  <Card title={title}>
    <time>{date}</time>
  </Card>
);
await show(
  "composed",
  <Goods title="Tea" price={100} discount={0.2} />,
  <Article title="News" date="May 5" />,
);
```

```text
universal Tea80|NewsMay 5
copies    Tea80|NewsMay 5
composed  Tea80|NewsMay 5
```

- **Один на все** — кожна нова картка додає гілку всім.
- **Дві копії** ✓ на початку: незалежні, просто читати.
- **Спільна рамка** ✓ — коли рамка справді однакова й міняється для всіх разом.

**Урок:** екран в усіх трьох **той самий**. Устрій видно лише тоді, коли приходить наступна вимога.

### Передбачте

1. Проєкт на тиждень: чи потрібен Redux? 2. `shared/ui/Button` імпортує `features/cart`. 3. Скільки бібліотек стану може бути в застосунку?

*Міркування:* 1 — ні. 2 — порушення: спільне знає про окреме. 3 — одна для клієнтського стану плюс кеш запитів.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| бібліотека на кожну дрібницю | вага, оновлення, чужі помилки | платформа, свої 10 рядків |
| відповіді сервера в Redux | ручний кеш | бібліотека запитів |
| теки `components/` на 300 файлів | нічого не знайти | за справами |
| правила в JSX | не перевірити | звичайні функції |
| лінтер вимкнено рядком | застарілі дані | виправити причину |
| абстракція з першого разу | гілки й прапорці | третій вжиток |

## Шпаргалка

```text
Vite — застосунок за входом;   каркас — публічний сайт
дані сервера → Query · спільний стан → контекст/Zustand · адреса → маршрутизатор
features/* → shared/*, не навпаки
сторінка → компонент → хук → чиста функція
тест — очима користувача;   лінтер хуків — завжди
```

## Задачі для закріплення

### Рівень 1. Вибір

**1.** Внутрішній інструмент на п'ятьох людей: таблиця, фільтри, форма. Набір?

**2.** Де лежатиме `formatMoney`? А `useCart`? А `Button`?

**3.** Чи платформа вже вміє: формат дати; діалог; копія об'єкта; плавна прокрутка; відносний час «3 дні тому»?

```jsx
console.log(
  new Intl.DateTimeFormat("en", { month: "long" }).format(new Date(2026, 4, 5)),
  structuredClone({ a: [1] }),
  new Intl.RelativeTimeFormat("en").format(-3, "day"),
);
```

**4.** `Invalid hook call`, хоча правила дотримано. Що перевірити?

**5.** Знайдіть причину: `Too many re-renders`.

### Рівень 2. Устрій

**6.** Винесіть правило з компонента: знижка 10 % від трьох штук.

```jsx
const line = ({ price, count }) => Math.round(price * count * (count >= 3 ? 0.9 : 1));
const Line = (p) => <p>{line(p)}</p>;
await render(<Line price={50} count={3} />);
console.log(text(), line({ price: 50, count: 2 }));
```

**7.** Сховище у стилі Zustand у 10 рядків.

```jsx
const create = (init) => {
  let s;
  const l = new Set();
  const set = (f) => {
    s = { ...s, ...(typeof f === "function" ? f(s) : f) };
    l.forEach((n) => n());
  };
  s = init(set);
  return (pick) =>
    useSyncExternalStore(
      (n) => (l.add(n), () => l.delete(n)),
      () => pick(s),
    );
};
const useCart = create((set) => ({ n: 0, add: () => set((s) => ({ n: s.n + 1 })) }));
const A = () => <button onClick={useCart((s) => s.add)}>{`n${useCart((s) => s.n)}`}</button>;
await render(
  <>
    <A />
    <A />
  </>,
);
await click("n0");
console.log(text());
```

**8.** Зберіть п'ять вкладених постачальників в один компонент.

```jsx
const A = createContext(),
  B = createContext();
const Providers = ({ list, children }) =>
  list.reduceRight((kids, [C, value]) => <C value={value}>{kids}</C>, children);
const Show = () => `${useContext(A)}${useContext(B)}`;
await render(
  <Providers
    list={[
      [A, 1],
      [B, 2],
    ]}
  >
    <Show />
  </Providers>,
);
console.log(text());
```

**9.** Прапорець функції: нова версія кошика для 10 % людей. Де перевіряти?

**10.** Вимкніть кнопку після першого кліку. Чи досить цього від подвійного замовлення?

### Рівень 3. Рішення

**11.** Команда сперечається: Redux чи Zustand. Як вирішити?

**12.** Сторінка на 900 рядків. З чого почати?

**13.** Чому «за видом файлів» перестає працювати?

**14.** Залежність не оновлювали три роки. Лишати?

### Відповіді

1. Vite, TypeScript, React Router, TanStack Query, готові віджети. Без сховища стану й без сервера для рендеру.

2. `shared/lib`; `features/cart`; `shared/ui`.

3. `May { a: [1] } 3 days ago`

   Усе вміє: `Intl`, `<dialog>`, `structuredClone`, `scroll-behavior`, `Intl.RelativeTimeFormat`.

4. Дві копії React: `npm ls react`. Так буває з бібліотекою, що тягне власну, або з локально під'єднаним пакетом.

5. Найчастіше `onClick={setOpen(true)}`: виклик під час рендеру міняє стан, рендер повторюється. Потрібно `() => setOpen(true)`.

6. `135 100`

7. `n1n1`

8. `12`

9. В одному місці — там, де обирають компонент: `isOn("new-cart") ? <NewCart /> : <Cart />`. Не розсипати перевірок по нутрощах.

10. Ні. Запит може повторити мережа чи друга вкладка. Сервер має розпізнати повтор за ключем ідемпотентності.

11. Спершу винести дані сервера в бібліотеку запитів і подивитися, що лишилося. Часто лишається тема й кошик — досить контексту. Потрібен журнал дій і суворий порядок у великій команді — Redux Toolkit.

12. З тесту на головний сценарій. Далі винести чисті функції, потім хуки за справами, потім шматки розмітки з власним станом. Після кожного кроку — запуск тесту.

13. Одна зміна зачіпає п'ять далеких тек, а видалення справи лишає сміття: ніхто не знає, чиє воно.

14. Якщо вона мала, стабільна й без відомих уразливостей — можна. Якщо вона не працює з вашою версією React — замінити або забрати код собі.
