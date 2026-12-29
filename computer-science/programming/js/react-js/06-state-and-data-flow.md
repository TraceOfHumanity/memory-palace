# Стан і потік даних: де що живе

Синтаксис `useState` вивчають за п'ять хвилин. Складне інше: **який** стан завести і **де** його тримати. Помилка тут не дає червоного напису — вона дає застосунок, у якому кожна зміна щось ламає.

Пов'язані нотатки: [02-useState.md](hooks/02-useState.md), [03-useReducer.md](hooks/03-useReducer.md), [10-useContext.md](hooks/10-useContext.md), [03-components-and-props.md](03-components-and-props.md).

## 1. П'ять кроків від макета до коду

1. **Розбити макет на компоненти.** Одна справа — один компонент.
2. **Зібрати нерухому версію** з пропсів, без стану.
3. **Знайти найменший стан.**
4. **Вирішити, хто ним володіє.**
5. **Додати зворотний потік** — функції, якими дитина просить про зміну.

Крок 3 — головний. Про кожне значення спитайте:

- Не змінюється з часом? — не стан.
- Приходить від батька? — не стан.
- Можна **обчислити** з іншого? — точно не стан.

## 2. Обчислюйте, а не зберігайте

```jsx
const goods = [
  { id: 1, name: "tea", price: 50, inStock: true },
  { id: 2, name: "mug", price: 120, inStock: false },
  { id: 3, name: "teapot", price: 300, inStock: true },
];
const Shop = () => {
  const [query, setQuery] = useState("");
  const [onlyInStock, setOnlyInStock] = useState(false);
  const found = goods.filter((item) => item.name.includes(query) && (!onlyInStock || item.inStock));
  const total = found.reduce((sum, item) => sum + item.price, 0);
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <button onClick={() => setOnlyInStock(!onlyInStock)}>in stock</button>
      <output>
        {found.length === 0 ? "nothing" : `${found.map((item) => item.name).join()} = ${total}`}
      </output>
    </>
  );
};
await render(<Shop />);
await type("tea");
console.log($("output").textContent);
await click("in stock");
await type("mug");
console.log($("output").textContent);
```

```text
tea,teapot = 350
nothing
```

Стан — два значення. Знайдене, сума, «нічого» — наслідки, і застаріти не можуть.

## 3. П'ять правил будови стану

| Правило | Погано | Добре |
|---|---|---|
| разом змінюється — разом лежить | `x`, `y` окремо | `position` |
| без суперечностей | `isLoading`, `isError`, `isDone` | `status` |
| без зайвого | `fullName` у стані | обчислити |
| без копій | `selectedItem` | `selectedId` |
| неглибоко | дерево об'єктів | `Map`/об'єкт за `id` + порядок |

```jsx
const start = [{ id: 1, name: "tea" }];
const View = ({ byId }) => {
  const [items, setItems] = useState(start);
  const [selected, setSelected] = useState(byId ? 1 : start[0]);
  const item = byId ? items.find((x) => x.id === selected) : selected;
  return (
    <>
      <output>{item.name}</output>
      <button onClick={() => setItems([{ id: 1, name: "green tea" }])}>rename</button>
    </>
  );
};
for (const byId of [false, true]) {
  await render(<View key={byId} byId={byId} />);
  await click("rename");
  console.log(byId ? "selected id:  " : "selected copy:", $("output").textContent);
}
```

```text
selected copy: tea
selected id:   green tea
```

Неможливі стани робіть **неможливими**: `status: "idle" | "loading" | "error" | "done"` має чотири значення, три прапорці — вісім, з них чотири безглузді.

## 4. Хто володіє

Стан кладуть у **найближчого спільного предка** всіх, кому він потрібен, — **не вище**.

```jsx
const toC = (f) => ((f - 32) * 5) / 9;
const toF = (c) => (c * 9) / 5 + 32;
const Field = ({ label, value, onChange }) => (
  <label>
    {label}
    <input id={label} value={value} onChange={(event) => onChange(event.target.value)} />
  </label>
);
const convert = (text, fn) =>
  text === "" || Number.isNaN(Number(text)) ? "" : String(Math.round(fn(Number(text)) * 10) / 10);
const Temperature = () => {
  const [{ scale, text }, set] = useState({ scale: "c", text: "" });
  return (
    <>
      <Field
        label="c"
        value={scale === "c" ? text : convert(text, toC)}
        onChange={(text) => set({ scale: "c", text })}
      />
      <Field
        label="f"
        value={scale === "f" ? text : convert(text, toF)}
        onChange={(text) => set({ scale: "f", text })}
      />
    </>
  );
};
await render(<Temperature />);
await type("100", "#c");
console.log($("#c").value, $("#f").value);
await type("32", "#f");
console.log($("#c").value, $("#f").value);
```

```text
100 212
0 32
```

Два поля — **одна** правда: що й у якій шкалі ввели. Друге поле обчислене.

**Підняти** стан — коли він знадобився сусідові. **Опустити** — коли ним користується лише одна гілка: тоді решта не рендериться.

**Керований чи самостійний.** Компонент, чий стан веде батько (`value` + `onChange`), гнучкіший; компонент із власним станом простіший у вжитку. Бібліотечні вміють обидва — через `value` і `defaultValue`.

## 5. Шість домівок

| Де | Для чого | Переживе перезавантаження |
|---|---|---|
| змінна в рендері | усе, що обчислюється | — |
| `useState` | справа одного компонента | ні |
| спільний предок | справа кількох сусідів | ні |
| **адреса** (`?q=tea&page=2`) | пошук, фільтри, сторінка, вкладка | **так**, ще й посиланням поділитися |
| контекст або сховище | тема, користувач, кошик | ні |
| **кеш запитів** | дані **сервера** | ні |
| `localStorage` | чернетка, налаштування | так, на цьому пристрої |

**Адреса** — найчастіше забута. Якщо після оновлення сторінки людина чекає побачити те саме — стан має бути в адресі:

```jsx
const read = () => new URLSearchParams(location.search).get("q") ?? "";
const listeners = new Set();
const subscribe = (notify) => {
  listeners.add(notify);
  window.addEventListener("popstate", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("popstate", notify);
  };
};
const setQuery = (q) => {
  history.replaceState(null, "", q ? `?q=${encodeURIComponent(q)}` : location.pathname);
  listeners.forEach((notify) => notify());
};
const Search = () => {
  const query = useSyncExternalStore(subscribe, read);
  return <input value={query} onChange={(event) => setQuery(event.target.value)} />;
};
await render(<Search />);
await type("green tea");
console.log($("input").value, location.search);
```

```text
green tea ?q=green%20tea
```

У застосунку це робить маршрутизатор: `useSearchParams`.

## 6. Дані сервера — не ваш стан

Список замовлень належить **серверу**; у вас — копія, що старіє. Для неї потрібні речі, яких `useState` не дає: кеш за ключем, повторне отримання, один запит на десять компонентів, скасування, перегони. Тому дані сервера ведуть [бібліотекою запитів](15-ecosystem-and-architecture.md) або каркасом, а не складають у глобальне сховище.

Коли їх прибрати, «глобального стану» в типовому застосунку лишається на диво мало: тема, користувач, відкрита панель.

## 7. Контекст чи сховище

| | Пропси | Контекст | Сховище (Zustand, Redux Toolkit, Jotai) |
|---|---|---|---|
| видно, звідки дані | одразу | треба шукати | треба шукати |
| часті зміни | добре | рендер усіх читачів | вибіркова підписка |
| доступ поза React | ні | ні | так |
| засоби налагодження | DevTools | DevTools | журнал дій, повернення в часі |

Порядок: пропси → композиція (`children`) → контекст → сховище. Переходьте далі, коли попереднє **заболіло**.

## 8. Складні переходи — редуктор

Коли одна подія міняє кілька полів або наступний стан залежить від попереднього, правила збирають в одну функцію — [03-useReducer.md](hooks/03-useReducer.md). Її легко перевірити без React:

```jsx
const wizard = (state, event) => {
  switch (`${state.step}:${event.type}`) {
    case "form:submit":
      return event.email.includes("@")
        ? { step: "sending", email: event.email }
        : { ...state, error: "bad email" };
    case "sending:done":
      return { step: "thanks", email: state.email };
    case "sending:fail":
      return { step: "form", error: "try again" };
    default:
      return state;
  }
};
const play = (...events) => events.reduce(wizard, { step: "form" });
console.log(play({ type: "submit", email: "ann" }));
console.log(play({ type: "submit", email: "a@b" }, { type: "submit", email: "c@d" }));
console.log(play({ type: "submit", email: "a@b" }, { type: "fail" }));
```

```text
{ step: "form", error: "bad email" }
{ step: "sending", email: "a@b" }
{ step: "form", error: "try again" }
```

Друге `submit` під час надсилання просто **не існує** як перехід.

## Кілька способів зрозуміти

**1. Як бухгалтерія.** Первинні документи зберігають, підсумки рахують. Записаний окремо підсумок рано чи пізно розійдеться.

**2. Як вода.** Тече згори донизу. Щоб напоїти двох, джерело має бути вище обох. На вершині гори воно теж напоїть — разом з усіма, кому не треба.

**3. Як власність.** У кожного факту один господар. Решта може подивитися або попросити.

### Ключовий приклад: кошик — трьома способами

Лічильник у шапці, список, кнопка в картці товару.

```jsx
const check = async (App) => {
  await render(<App key={App.name} />);
  await click("add tea");
  await click("add tea");
  await click("clear");
  await click("add tea");
  console.log(App.name.padEnd(9), "badge:", $("b").textContent, "| list:", $("output").textContent);
};
const Badge = ({ count }) => <b>{count}</b>;
const total = (cart) => Object.values(cart).reduce((sum, n) => sum + n, 0);
const text = (cart) =>
  Object.entries(cart)
    .map(([name, n]) => `${name}×${n}`)
    .join() || "empty";
const plus = (cart, name) => ({ ...cart, [name]: (cart[name] ?? 0) + 1 });

const OwnList = ({ onAdd }) => {
  const [cart, setCart] = useState({});
  const add = () => {
    setCart(plus(cart, "tea"));
    onAdd();
  };
  return (
    <>
      <output>{text(cart)}</output>
      <button onClick={add}>add tea</button>
      <button onClick={() => setCart({})}>clear</button>
    </>
  );
};
const Mirrors = () => {
  const [badge, setBadge] = useState(0);
  return (
    <>
      <Badge count={badge} />
      <OwnList onAdd={() => setBadge(badge + 1)} />
    </>
  );
};
await check(Mirrors);

const Lifted = () => {
  const [cart, setCart] = useState({});
  return (
    <>
      <Badge count={total(cart)} />
      <output>{text(cart)}</output>
      <button onClick={() => setCart(plus(cart, "tea"))}>add tea</button>
      <button onClick={() => setCart({})}>clear</button>
    </>
  );
};
await check(Lifted);

const CartContext = createContext(null);
const CartProvider = ({ children }) => {
  const [cart, setCart] = useState({});
  const value = useMemo(
    () => ({ cart, add: (name) => setCart((old) => plus(old, name)), clear: () => setCart({}) }),
    [cart],
  );
  return <CartContext value={value}>{children}</CartContext>;
};
const Header = () => <Badge count={total(useContext(CartContext).cart)} />;
const Page = () => {
  const { cart, add, clear } = useContext(CartContext);
  return (
    <>
      <output>{text(cart)}</output>
      <button onClick={() => add("tea")}>add tea</button>
      <button onClick={clear}>clear</button>
    </>
  );
};
const Provided = () => (
  <CartProvider>
    <Header />
    <Page />
  </CartProvider>
);
await check(Provided);
```

```text
Mirrors   badge: 3 | list: tea×1
Lifted    badge: 1 | list: tea×1
Provided  badge: 1 | list: tea×1
```

- **Два дзеркала** — «очистити» забуло про шапку: `3` проти `1`.
- **Піднятий стан** ✓ — одна правда, лічильник обчислено.
- **Постачальник** ✓ — те саме, коли шапка й сторінка далеко одна від одної.

**Урок:** перехід від другого до третього — справа зручності. Перехід від першого до другого — справа **правильності**.

### Передбачте

1. Форма з десяти полів: десять `useState`? 2. Відкрите спливне вікно: стан чи адреса? 3. Прокрутка списку: у стан?

*Міркування:* 1 — один об'єкт або взагалі `FormData`. 2 — адреса, якщо посилання має його відкривати. 3 — ні: `ref` або сам DOM.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| похідне у стані | розходження | обчислити |
| ефект, що копіює стан у стан | зайвий рендер, мигтіння | обчислити або оновити в обробнику |
| усе в глобальному сховищі | все залежить від усього | ближче до місця вжитку |
| відповідь сервера у сховищі | застаріле, ручний кеш | бібліотека запитів |
| фільтри не в адресі | губляться після «назад» | параметри адреси |
| три прапорці замість стану | суперечливі поєднання | `status` |

## Шпаргалка

```text
стан — найменше, з чого обчислюється решта
власник — найближчий спільний предок, не вище
вигляд сторінки → адреса;   дані сервера → кеш запитів
selectedId, а не копія;   status, а не прапорці
пропси → children → контекст → сховище
```

## Задачі для закріплення

### Рівень 1. Що є станом

**1.** Пройдено 3 з 10 запитань тесту. Який стан, що обчислюється?

**2.** Замініть прапорці одним станом.

```jsx
const View = ({ s }) =>
  ({ idle: "start", loading: "...", error: `failed: ${s.message}`, done: `got ${s.data}` })[s.status];
for (const s of [{ status: "idle" }, { status: "error", message: "404" }, { status: "done", data: 5 }]) {
  await render(<View s={s} />);
  console.log(text());
}
```

**3.** «Вибрати все» без окремого стану.

```jsx
const A = () => {
  const ids = [1, 2, 3];
  const [s, set] = useState([1]);
  const all = s.length === ids.length;
  return (
    <>
      <input type="checkbox" checked={all} onChange={() => set(all ? [] : ids)} />
      <output>{s.join() || "none"}</output>
    </>
  );
};
await render(<A />);
$("input").click();
await settle();
const x = $("output").textContent;
$("input").click();
await settle();
console.log(x, $("output").textContent);
```

**4.** Розкладіть за домівками: тема, текст пошуку, список замовлень, наведений рядок, номер сторінки, чернетка коментаря.

**5.** Чому `const [total] = useState(items.length)` хибне?

```jsx
const A = ({ items }) => {
  const [t] = useState(items.length);
  return (
    <p>
      {t} {items.length}
    </p>
  );
};
await render(<A items={[1]} />);
await render(<A items={[1, 2]} />);
console.log(text());
```

### Рівень 2. Власник

**6.** Акордеон: відкрита лише одна панель.

```jsx
const P = ({ t, open, onOpen }) => (
  <section>
    <button onClick={onOpen}>{t}</button>
    {open && <p>{t}!</p>}
  </section>
);
const A = () => {
  const [o, set] = useState("a");
  return ["a", "b", "c"].map((t) => (
    <P key={t} t={t} open={o === t} onOpen={() => set(o === t ? null : t)} />
  ));
};
await render(<A />);
await click("c");
console.log([...document.querySelectorAll("p")].map((n) => n.textContent));
```

**7.** Компонент, що вміє бути і керованим, і самостійним.

```jsx
const Toggle = ({ value, defaultValue = false, onChange }) => {
  const [own, set] = useState(defaultValue);
  const v = value ?? own;
  return (
    <button
      onClick={() => {
        set(!v);
        onChange?.(!v);
      }}
    >
      {String(v)}
    </button>
  );
};
await render(<Toggle />);
await click("false");
const a = text();
await render(<Toggle key="c" value={false} />);
await click("false");
console.log(a, text());
```

**8.** Введення в одне поле гальмує всю сторінку. Перша думка?

**9.** Зведіть вкладене дерево до плоского: додати дитину вузлу.

```jsx
const t = { root: { name: "r", kids: ["a"] }, a: { name: "a", kids: [] } };
const add = (t, parent, id) => ({
  ...t,
  [id]: { name: id, kids: [] },
  [parent]: { ...t[parent], kids: [...t[parent].kids, id] },
});
const show = (t, id) => {
  const k = t[id].kids;
  return t[id].name + (k.length ? `(${k.map((x) => show(t, x)).join()})` : "");
};
console.log(show(add(add(t, "a", "b"), "root", "c"), "root"));
```

### Рівень 3. Проєктування

**10.** Кошик має пережити перезавантаження і бути однаковим у двох вкладках. План?

**11.** Чому не покласти все у Redux «на виріст»?

**12.** Скасування дії (undo) у редакторі.

```jsx
const h = (s, e) =>
  e.type === "undo"
    ? s.past.length
      ? { past: s.past.slice(0, -1), now: s.past.at(-1) }
      : s
    : { past: [...s.past, s.now], now: s.now + e.text };
console.log(
  [{ text: "a" }, { text: "b" }, { type: "undo" }, { text: "c" }].reduce(h, { past: [], now: "" }).now,
);
```

**13.** Дві вкладки однієї форми: дані губляться під час перемикання. Три виправлення?

### Відповіді

1. Стан: масив відповідей (або номер питання й відповіді). Обчислюється: кількість пройдених, відсоток, бал, «тест завершено».

2. Результат:

   ```text
   start
   failed: 404
   got 5
   ```

3. `1,2,3 none`

4. Контекст + `localStorage`; адреса; кеш запитів; `useState` рядка або CSS `:hover`; адреса; `useState` і, за бажанням, `localStorage`.

5. `1 2`

6. `["c!"]`

7. `true false`

   Керований без `onChange` не зрушить: рішення за батьком.

8. Опустити стан поля в окремий компонент. Якщо значення потрібне лише під час надсилання — читати з `FormData` без стану взагалі.

9. `r(a(b),c)`

10. Сховище з `localStorage` і подією `storage`, прочитане через [`useSyncExternalStore`](hooks/11-useSyncExternalStore.md). Якщо користувач увійшов — кошик на сервері, а тут лише кеш.

11. Кожне поле стає спільним: важко сказати, хто його міняє, важко видалити. Локальний стан зникає разом із компонентом — і це добре.

12. `ac`

13. Підняти стан над вкладками; ховати, а не знімати (`hidden` або `<Activity>`); зберігати чернетку назовні. Перше — звичайний вибір.
