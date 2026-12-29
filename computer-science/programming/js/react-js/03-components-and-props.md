# Компоненти й пропси: будувати з деталей

**Компонент** — функція, що отримує один об'єкт (**пропси**) і повертає опис вигляду. Інтерфейс збирають із них, як програму з функцій. Уміння тут одне: знайти межі так, щоб кожну деталь можна було зрозуміти, не читаючи решти.

Пов'язані нотатки: [02-jsx.md](02-jsx.md), [06-state-and-data-flow.md](06-state-and-data-flow.md), [20-custom-hooks.md](hooks/20-custom-hooks.md).

## 1. Пропси — аргументи

```jsx
const Price = ({ value, currency = "UAH", ...rest }) => (
  <data value={value} {...rest}>
    {value} {currency}
  </data>
);
await render(
  <>
    <Price value={50} /> <Price value={9} currency="EUR" title="tea" /> <Price value={1} currency={null} />
  </>,
);
console.log(html());
```

```text
<data value="50">50 UAH</data> <data value="9" title="tea">9 EUR</data> <data value="1">1 </data>
```

Типове значення спрацьовує для `undefined`, але **не** для `null`.

Пропси **лише для читання**. Змінити їх — зіпсувати дані батька:

```jsx
const Sorted = ({ items }) => <p>{items.sort().join()}</p>;
const Polite = ({ items }) => <p>{items.toSorted().join()}</p>;
for (const Show of [Sorted, Polite]) {
  const items = ["c", "a", "b"];
  await render(<Show items={items} />);
  console.log(Show.name, text(), "| the parent's list:", items.join());
}
```

```text
Sorted a,b,c | the parent's list: a,b,c
Polite a,b,c | the parent's list: c,a,b
```

## 2. `children`: коробка з отвором

Усе між тегами приходить у `children`. Компонент дає **рамку**, вміст обирає той, хто вживає:

```jsx
const Card = ({ title, actions, children }) => (
  <section>
    <h2>{title}</h2>
    {children}
    {actions && <footer>{actions}</footer>}
  </section>
);
await render(
  <Card title="Tea" actions={<button>buy</button>}>
    <p>green</p>
  </Card>,
);
console.log(html());
```

```text
<section><h2>Tea</h2><p>green</p><footer><button>buy</button></footer></section>
```

Кілька «отворів» — звичайні пропси з елементами: `title`, `actions`.

## 3. Композиція замість налаштувань

Компонент обростає пропсами: `showIcon`, `iconPosition`, `hasFooter`, `footerText`, `onFooterClick`… Кожна забаганка — ще один прапорець і ще одна гілка. Дайте скласти:

```jsx
<Dialog title="Delete?" text="…" confirmText="Delete" isDanger hasIcon icon="trash" onConfirm={…} />
```

```jsx
<Dialog>
  <Dialog.Title>Delete?</Dialog.Title>
  <p>…</p>
  <Button tone="danger" onClick={…}><TrashIcon /> Delete</Button>
</Dialog>
```

Ознака: пропс описує **вміст** (`footerText`) — замість нього отвір. Пропс описує **поведінку або різновид** (`tone`, `isOpen`) — хай лишається.

Спільний стан частин такого компонента передають контекстом: [10-useContext.md](hooks/10-useContext.md).

## 4. Дані вниз, події вгору

```jsx
const Item = ({ name, onRemove }) => <button onClick={() => onRemove(name)}>{`x ${name}`}</button>;
const List = () => {
  const [names, setNames] = useState(["tea", "mug"]);
  return names.map((name) => (
    <Item key={name} name={name} onRemove={(gone) => setNames(names.filter((n) => n !== gone))} />
  ));
};
await render(<List />);
await click("x tea");
console.log(text());
```

```text
x mug
```

`Item` не знає, **що** станеться: він лише повідомляє. Тому його можна вжити деінде.

Назви: пропс — `onRemove` (подія), функція — `handleRemove` або за змістом (`removeItem`). Викликайте з **даними** (`onRemove(id)`), а не з подією браузера: батькові не цікаво, що це був клік.

## 5. Не оголошуйте компонент у компоненті

Нова функція щорендеру — для React **інший тип**. Старий знищується разом зі станом:

```jsx
const Outer = () => {
  const [n, setN] = useState(0);
  const Inner = () => <input />;
  return (
    <>
      <Inner />
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
    </>
  );
};
await render(<Outer />);
await type("tea");
await click("n0");
console.log(JSON.stringify($("input").value));

const Steady = () => <input />;
const Fixed = () => {
  const [n, setN] = useState(0);
  return (
    <>
      <Steady />
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
    </>
  );
};
await render(<Fixed />);
await type("tea");
await click("n0");
console.log(JSON.stringify($("input").value));
```

```text
""
"tea"
```

Введене зникло, фокус — теж. Компоненти — на рівні модуля; потрібні дані — пропсами.

## 6. Поліморфізм: `as` і обгортки над HTML

Своя кнопка має вміти все, що й справжня. Тому решту пропсів — далі, `ref` теж:

```jsx
const Button = ({ as: Tag = "button", tone = "plain", className = "", ...rest }) => (
  <Tag className={`btn btn-${tone} ${className}`.trim()} {...rest} />
);
await render(
  <>
    <Button tone="danger" aria-label="delete" disabled>
      x
    </Button>
    <Button as="a" href="/help">
      help
    </Button>
  </>,
);
console.log(html());
```

```text
<button class="btn btn-danger" aria-label="delete" disabled="">x</button><a class="btn btn-plain" href="/help">help</a>
```

У React 19 `ref` — звичайний пропс і потрапляє в `rest`; `forwardRef` більше не потрібен.

## 7. Поділитися логікою

| Спосіб | Приклад | Сьогодні |
|---|---|---|
| **власний хук** | `useToggle()` | перший вибір |
| **компонент-обгортка** | `<RequireUser>…</RequireUser>` | коли треба вирішити, **чи** малювати |
| **функція-пропс** | `<List render={(x) => …} />` | коли вигляд рядка обирає той, хто вживає |
| **компонент вищого порядку** | `withRouter(Page)` | у старому коді |

```jsx
const List = ({ items, renderItem, empty = "empty" }) =>
  items.length ? (
    <ul>
      {items.map((x) => (
        <li key={x.id}>{renderItem(x)}</li>
      ))}
    </ul>
  ) : (
    empty
  );
const RequireUser = ({ user, children }) => (user ? children : <a>sign in</a>);
const books = [{ id: 1, name: "Kobzar" }];
await render(
  <RequireUser user="Ann">
    <List items={books} renderItem={(book) => <em>{book.name}</em>} />
  </RequireUser>,
);
console.log(html());
await render(<RequireUser>secret</RequireUser>);
console.log(text());
```

```text
<ul><li><em>Kobzar</em></li></ul>
sign in
```

## 8. Де провести межу

Виносити, коли:

- частина має **власний стан** — він перестане перемальовувати сусідів;
- вона **повторюється** з тим самим змістом (а не лише виглядом);
- їй легко дати **назву**: `CartSummary`, а не `CartBottomPart`;
- файл не вміщується в голові.

Не виносити «про запас»: дев'ять компонентів по три рядки читати важче, ніж один на двадцять сім. Дублювання дешевше за хибну абстракцію — почекайте третього вжитку.

**Чистий і розумний.** Корисно відділити «дістати дані» від «показати дані»: `OrdersPage` завантажує, `OrderTable` малює з пропсів. Друге легко перевірити й ужити ще раз.

## 9. Пропс чи стан

| | Пропс | Стан |
|---|---|---|
| хто володіє | батько | сам компонент |
| хто змінює | батько | компонент через `set…` |
| після зміни | рендер | рендер |

**Копія пропса у стані застигає** на першому значенні:

```jsx
const Copy = ({ name }) => {
  const [value] = useState(name);
  return <p>{value}</p>;
};
await render(<Copy name="Ann" />);
await render(<Copy name="Bob" />);
console.log(text());
await render(<Copy name="Bob" key="bob" />);
console.log(text());
```

```text
Ann
Bob
```

Або вживайте пропс прямо, або назвіть його `initialName` і скидайте через `key`.

## Кілька способів зрозуміти

**1. Як функції.** Пропси — аргументи, розмітка — результат. Добра функція має мало аргументів і зрозумілу назву; добрий компонент — теж.

**2. Як LEGO.** Деталь не знає, де опиниться. Вона має шипи (пропси) й отвір (`children`).

**3. Як договір.** Батько обіцяє дані, дитина — сповіщати про події. Нутрощі кожного — приватна справа.

### Ключовий приклад: панель зі згортанням — трьома способами

Потрібні: звичайна; з лічильником у заголовку; з кнопкою, що **не** згортає.

```jsx
const Flags = ({ title, text, count, showButton, buttonText, onButton }) => {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <button onClick={() => setOpen(!open)}>
        {title}
        {count !== undefined && ` (${count})`}
      </button>
      {showButton && <button onClick={onButton}>{buttonText}</button>}
      {open && <p>{text}</p>}
    </section>
  );
};

const Slots = ({ title, extra, children }) => {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <button onClick={() => setOpen(!open)}>{title}</button>
      {extra}
      {open && children}
    </section>
  );
};

const useOpen = () => {
  const [open, setOpen] = useState(true);
  return { open, button: { onClick: () => setOpen((x) => !x), "aria-expanded": open } };
};
const ByHook = () => {
  const { open, button } = useOpen();
  return (
    <section>
      <button {...button}>Tea (3)</button>
      <button onClick={() => console.log("  add")}>add</button>
      {open && <p>list</p>}
    </section>
  );
};
const add = () => console.log("  add");
const variants = {
  flags: <Flags title="Tea" count={3} text="list" showButton buttonText="add" onButton={add} />,
  slots: (
    <Slots title="Tea (3)" extra={<button onClick={add}>add</button>}>
      <p>list</p>
    </Slots>
  ),
  hook: <ByHook />,
};
for (const [name, element] of Object.entries(variants)) {
  console.log(name);
  await render(element);
  await click("add");
  const kept = Boolean($("p"));
  await click("Tea (3)");
  console.log("  kept after add:", kept, "| closed by title:", !$("p"));
}
```

```text
flags
  add
  kept after add: true | closed by title: true
slots
  add
  kept after add: true | closed by title: true
hook
  add
  kept after add: true | closed by title: true
```

- **Прапорці** — шість пропсів, і завтра попросять іконку.
- **Отвори** ✓ — три пропси на всі випадки: панель відповідає лише за згортання.
- **Хук** ✓ — коли розмітка щоразу інша, а спільна лише поведінка.

**Урок:** спитайте, що **справді** спільне: рамка — тоді отвори; поведінка — тоді хук; нічого, крім схожості, — тоді нехай будуть два компоненти.

### Передбачте

1. `<A b />` — чому дорівнює `b`? 2. Чи можна викликати `onSave` з пропсів під час рендеру? 3. Чи отримає дитина `key` у пропсах?

*Міркування:* 1 — `true`. 2 — ні: рендер чистий, подія — у відповідь на дію. 3 — ні; потрібен — передайте ще й `id`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| компонент у компоненті | губиться стан і фокус | рівень модуля |
| зміна пропса | псує батька | копія |
| `useState(props.x)` і чекати оновлень | застигло | пропс прямо або `key` |
| десять булевих пропсів | гілки, що суперечать | отвори, один `variant` |
| `defaultProps` у функції | React 19 ігнорує | типове значення параметра |
| не передати `...rest` | немає `aria-…`, `disabled` | розгорнути |

## Шпаргалка

```jsx
const Card = ({ title, tone = "plain", children, ...rest }) => ( … );
<Card title={<b>Hi</b>} onClose={close}>…</Card>
дані вниз (пропси), події вгору (onSomething(data))
вміст → отвори;   різновид → один пропс;   поведінка → хук
```

## Задачі для закріплення

### Рівень 1. Пропси

**1.** Що отримає компонент?

```jsx
const Show = (p) => <p>{JSON.stringify(p)}</p>;
await render(
  <Show a b="1" c={2} key="k">
    x
  </Show>,
);
console.log(text());
```

**2.** Типове значення й `null`.

```jsx
const A = ({ n = 5 }) => <i>{String(n)} </i>;
await render(
  <>
    <A />
    <A n={undefined} />
    <A n={null} />
    <A n={0} />
  </>,
);
console.log(text());
```

**3.** `defaultProps` у функції: чи діє?

```jsx
const A = ({ x }) => String(x);
A.defaultProps = { x: 1 };
await render(<A />);
console.log(text());
```

**4.** Скільки дітей побачить компонент?

```jsx
const C = ({ children }) => <p>{Array.isArray(children) ? children.length : typeof children}</p>;
await render(
  <>
    <C>a</C>
    <C>a {1}</C>
    <C>
      <i />
      <i />
    </C>
    <C />
  </>,
);
console.log([...document.querySelectorAll("main > p")].map((n) => n.textContent));
```

**5.** Аватар із запасними ініціалами.

```jsx
const Avatar = ({ name, src }) =>
  src ? (
    <img src={src} alt={name} />
  ) : (
    <span>
      {name
        .split(" ")
        .map((w) => w[0])
        .join("")}
    </span>
  );
await render(<Avatar name="Lesia Ukrainka" />);
console.log(text());
```

### Рівень 2. Композиція

**6.** Сітка сторінки з трьома отворами.

```jsx
const Layout = ({ header, side, children }) => (
  <>
    <header>{header}</header>
    <aside>{side}</aside>
    <main>{children}</main>
  </>
);
await render(
  <Layout header="H" side={<nav>N</nav>}>
    body
  </Layout>,
);
console.log(html());
```

**7.** Обгортка поля з підписом і помилкою.

```jsx
const Field = ({ label, error, children }) => (
  <label>
    {label}
    {children}
    {error && <em>{error}</em>}
  </label>
);
await render(
  <Field label="Age" error="too young">
    <input type="number" />
  </Field>,
);
console.log(html());
```

**8.** Приберіть прапорці: `<Button isPrimary isDanger isLink />`.

**9.** Чому стан зникає після перемикання?

```jsx
const Form = () => <input />;
const A = ({ wide }) =>
  wide ? (
    <section>
      <Form />
    </section>
  ) : (
    <Form />
  );
await render(<A wide={false} />);
await type("x");
await render(<A wide />);
console.log(JSON.stringify($("input").value));
```

**10.** Дитина повідомляє про вибір, батько вирішує.

```jsx
const Pick = ({ options, onPick }) =>
  options.map((o) => (
    <button key={o} onClick={() => onPick(o)}>
      {o}
    </button>
  ));
const A = () => {
  const [v, set] = useState("-");
  return (
    <>
      <output>{v}</output>
      <Pick options={["a", "b"]} onPick={set} />
    </>
  );
};
await render(<A />);
await click("b");
console.log($("output").textContent);
```

### Рівень 3. Проєктування

**11.** Обгорніть компонент журналом показів (вищий порядок).

```jsx
const withLog = (C) => {
  const W = (p) => {
    useEffect(() => {
      console.log("shown", C.name);
    }, []);
    return <C {...p} />;
  };
  W.displayName = `withLog(${C.name})`;
  return W;
};
const Page = ({ t }) => <p>{t}</p>;
const Logged = withLog(Page);
await render(<Logged t="hi" />);
console.log(text(), Logged.displayName);
```

**12.** Розбийте сторінку товару на компоненти й розподіліть відповідальність.

**13.** Чи варто робити компонент `<Text size="14" color="#333">`?

**14.** Двоє компонентів схожі на 80 %. Об'єднувати?

**15.** Функція-пропс `children`: лічильник показує інший вигляд у кожного споживача.

```jsx
const Counter = ({ children }) => {
  const [n, set] = useState(0);
  return children({ n, add: () => set(n + 1) });
};
await render(<Counter>{({ n, add }) => <button onClick={add}>{"*".repeat(n) || "none"}</button>}</Counter>);
await click("none");
await click("*");
console.log(text());
```

### Відповіді

1. `{"a":true,"b":"1","c":2,"children":"x"}`

2. `5 5 null 0 `

3. `undefined`

4. `["string", "2", "2", "undefined"]`

   `children` буває чим завгодно: рядком, масивом, `undefined`. Не розраховуйте на масив.

5. `LU`

6. `<header>H</header><aside><nav>N</nav></aside><main>body</main>`

7. `<label>Age<input type="number"><em>too young</em></label>`

8. Один пропс `tone="primary" | "danger" | "link"`: суперечливе поєднання стає неможливим.

9. `""`

   Змінилося місце в дереві. Докладно — [04-rendering.md](04-rendering.md).

10. `b`

11. Результат:

   ```text
   shown Page
   hi withLog(Page)
   ```

   Створюйте обгортку поза рендером. У новому коді — хук `useShown("Page")`.

12. `ProductPage` (дані) → `Gallery` (стан: вибране фото), `ProductInfo` (лише пропси), `BuyForm` (стан: кількість; подія `onBuy`), `Reviews` (власне завантаження). Стан — там, де ним користуються.

13. Лише як частину системи з обмеженим набором значень (`tone="muted"`). Довільні розмір і колір — це той самий CSS, тільки довший.

14. Дивіться на причину змін. Якщо їх змінюють різні люди з різних причин — ні: спільний код обросте гілками.

15. `**`
