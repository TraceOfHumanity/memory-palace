# Списки й ключі: хто є хто

Список переставили — і текст, введений у поле Анни, опинився біля Боба. Дані правильні, порядок правильний, а **стан** поїхав. Причина — `key`: єдиний спосіб сказати React, котрий рядок **той самий**, що й минулого разу.

Пов'язані нотатки: [04-rendering.md](04-rendering.md), [02-jsx.md](02-jsx.md), [11-performance.md](11-performance.md).

## 1. Масив елементів

```jsx
const goods = [
  { id: "t1", name: "tea", price: 50 },
  { id: "m1", name: "mug", price: 120 },
  { id: "j1", name: "jam", price: 80 },
];
const App = () => (
  <ul>
    {goods
      .filter((item) => item.price < 100)
      .toSorted((a, b) => b.price - a.price)
      .map((item) => (
        <li key={item.id}>{item.name}</li>
      ))}
  </ul>
);
await render(<App />);
console.log(html());
```

```text
<ul><li>jam</li><li>tea</li></ul>
```

`filter` → `toSorted` → `map` — звичайний JavaScript. `sort()` на місці зіпсував би дані.

`key` ставлять на **найзовніший** елемент, що повертає `map`, а не всередину нього.

## 2. Що дає ключ

Без ключів React порівнює **за місцем**: перший з першим. З ключами — **за ім'ям**:

```jsx
const Row = ({ name }) => (
  <p>
    {name}: <input />
  </p>
);
const show = () =>
  [...document.querySelectorAll("main p")].map(
    (row) => `${row.textContent}${row.querySelector("input").value || "-"}`,
  );
const names = ["ann", "bob", "eve"];
for (const [title, keyOf] of [
  ["index", (name, i) => i],
  ["name", (name) => name],
]) {
  const List = ({ order }) => order.map((name, i) => <Row key={keyOf(name, i)} name={name} />);
  await render(<List order={names} />);
  await type("likes tea");
  await render(<List order={["zoe", ...names]} />);
  console.log(`key = ${title}:`, show());
}
```

```text
key = index: ["zoe: likes tea", "ann: -", "bob: -", "eve: -"]
key = name: ["zoe: -", "ann: likes tea", "bob: -", "eve: -"]
```

З ключем-номером новий рядок угорі «став» першим, і чуже введення дісталося Зої. З ключем-іменем React **вставив** рядок, а решту не чіпав.

Те саме з будь-яким станом рядка: розгорнуто, вибрано, програється, фокус, анімація.

## 3. Правила

1. **Унікальний серед сусідів** — не на всій сторінці.
2. **Сталий**: той самий запис — той самий ключ у кожному рендері.
3. **Прийшов із даними**: `id` з бази, адреса, артикул.

| Ключ | Оцінка |
|---|---|
| `item.id` | ✓ |
| `item.email`, якщо унікальний і не редагується | ✓ |
| `` `${order.id}-${product.id}` `` | ✓ складений |
| індекс | лише якщо список **ніколи** не переставляється, не фільтрується, не має стану |
| `Math.random()`, `crypto.randomUUID()` у рендері | ✗ щоразу все нове |
| `useId()` | ✗ не про дані |

Немає `id`? Дайте його, коли запис **створюється**: в обробнику «додати» або відразу після завантаження.

```jsx
let mounts = 0;
const Row = () => {
  useEffect(() => {
    mounts++;
  }, []);
  return <input />;
};
const Bad = () => [1, 2, 3].map((x) => <Row key={Math.random()} />);
await render(<Bad />);
await type("tea");
await render(<Bad />);
console.log("mounts:", mounts, "| typed text:", JSON.stringify($("input").value));
```

```text
mounts: 6 | typed text: ""
```

## 4. Повторений ключ

```jsx
const Tags = ({ tags }) => tags.map((tag) => <i key={tag}>{tag} </i>);
await render(<Tags tags={["a", "b", "a"]} />);
await render(<Tags tags={["b"]} />);
console.log(text());
```

```text
error: Encountered two children with the same key, `a`. Keys should be unique so that components maintain their identity across updates. Non-unique keys may cause children to be duplicated and/or omitted — the behavior is unsupported and could change in a future version.
a b 
```

Попередження — не формальність: зі списку `["b"]` на екрані лишилося зайве. React загубив одного з двійників.

## 5. Без ключа

React попередить і візьме індекс:

```jsx
await render(
  <ul>
    {["a", "b"].map((x) => (
      <li>{x}</li>
    ))}
  </ul>,
);
```

```text
error: Each child in a list should have a unique "key" prop.
```

Діти, написані в JSX поруч, ключів не потребують: їхні місця сталі.

## 6. Порожньо, вантажиться, помилка

У справжнього списку чотири обличчя. Найчастіше забувають друге:

```jsx
const List = ({ status, items = [] }) => {
  if (status === "loading") return <p aria-busy>loading</p>;
  if (status === "error") return <p role="alert">could not load</p>;
  if (items.length === 0) return <p>nothing here yet</p>;
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
};
for (const props of [
  { status: "loading" },
  { status: "error" },
  { status: "ok" },
  { status: "ok", items: ["tea"] },
]) {
  await render(<List {...props} />);
  console.log(text());
}
```

```text
loading
could not load
nothing here yet
tea
```

## 7. Змінити елемент списку

```jsx
const start = [
  { id: 1, text: "tea", done: false },
  { id: 2, text: "mug", done: false },
];
const add = (list, text) => [...list, { id: 3, text, done: false }];
const toggle = (list, id) => list.map((item) => (item.id === id ? { ...item, done: !item.done } : item));
const remove = (list, id) => list.filter((item) => item.id !== id);
const move = (list, from, to) => list.toSpliced(from, 1).toSpliced(to, 0, list[from]);
const show = (list) => list.map((item) => item.text + (item.done ? "✓" : "")).join(" ");
console.log(show(add(start, "jam")));
console.log(show(toggle(start, 2)));
console.log(show(remove(start, 1)));
console.log(show(move(add(start, "jam"), 2, 0)));
console.log("untouched:", show(start), "| shared:", toggle(start, 2)[0] === start[0]);
```

```text
tea mug jam
tea mug✓
mug
jam tea mug
untouched: tea mug | shared: true
```

Незмінені рядки лишилися **тими самими об'єктами** — тож рядок у `memo` не рендериться.

У стані вибору тримайте `selectedId`, а не сам об'єкт: копія застаріє після редагування.

## 8. Довгі списки

Тисячі рядків гальмують не через React, а через тисячі вузлів. **Віртуальний список** малює лише видиме:

```jsx
const Virtual = ({ count, rowHeight, height }) => {
  const [top, setTop] = useState(0);
  const first = Math.max(0, Math.floor(top / rowHeight) - 2);
  const last = Math.min(count, Math.ceil((top + height) / rowHeight) + 2);
  return (
    <div
      id="view"
      style={{ height, overflow: "auto" }}
      onScroll={(event) => setTop(event.currentTarget.scrollTop)}
    >
      <div style={{ height: count * rowHeight, position: "relative" }}>
        {Array.from({ length: last - first }, (_, i) => first + i).map((row) => (
          <p key={row} style={{ position: "absolute", top: row * rowHeight, height: rowHeight, margin: 0 }}>
            row {row}
          </p>
        ))}
      </div>
    </div>
  );
};
await render(<Virtual count={100000} rowHeight={20} height={200} />);
const rows = () => [...document.querySelectorAll("main p")].map((row) => row.textContent);
console.log(rows().length, "nodes:", rows()[0], "…", rows().at(-1));
$("#view").scrollTop = 1000000;
await settle();
console.log(rows().length, "nodes:", rows()[0], "…", rows().at(-1));
```

```text
12 nodes: row 0 … row 11
14 nodes: row 49998 … row 50011
```

У роботі беріть готове (TanStack Virtual): змінна висота, клавіатура, читачі екрана. А спершу спробуйте сторінки по 50 рядків або `content-visibility: auto` у CSS.

## Кілька способів зрозуміти

**1. Як бейджі на конференції.** Люди пересіли. Без бейджів «той, хто на третьому стільці» — інша людина, а нотатки лежать на столі.

**2. Як первинний ключ у базі.** Номер рядка на екрані — не ключ: він зміниться від сортування.

### Ключовий приклад: видалити перший рядок — трьома способами

У кожному рядку є стан «розгорнуто». Розгорнули **bob**, видалили **ann**.

```jsx
const Row = ({ name, onRemove }) => {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button onClick={() => setOpen(!open)}>{name}</button>
      {open && <b>{name}</b>}
      <button onClick={onRemove}>{`del ${name}`}</button>
    </li>
  );
};
const check = async (title, keyOf) => {
  const List = () => {
    const [people, setPeople] = useState([
      { id: 7, name: "ann" },
      { id: 8, name: "bob" },
      { id: 9, name: "eve" },
    ]);
    return people.map((person, i) => (
      <Row
        key={keyOf(person, i)}
        name={person.name}
        onRemove={() => setPeople(people.filter((p) => p !== person))}
      />
    ));
  };
  await render(<List key={title} />);
  await click("bob");
  await click("del ann");
  console.log(
    title.padEnd(7),
    "open:",
    [...document.querySelectorAll("main b")].map((node) => node.textContent).join() || "nobody",
  );
};
await check("index", (person, i) => i);
await check("random", () => crypto.randomUUID());
await check("id", (person) => person.id);
```

```text
index   open: eve
random  open: nobody
id      open: bob
```

- **Індекс** — розгорнулася Єва: стан лишився на **другому місці**.
- **Випадковий** — усі рядки народилися заново, розгорнуте згорнулося.
- **`id`** ✓ — Боб лишився собою.

**Урок:** ключ відповідає на питання «**хто** це?», а не «**де** це?».

### Передбачте

1. Два різні списки на сторінці з однаковими ключами. Проблема? 2. Список лише для читання, ніколи не змінюється. Чи можна індекс? 3. `key` стоїть на `<li>` усередині компонента `Row`. Чи досить?

*Міркування:* 1 — ні. 2 — так. 3 — ні: ключ потрібен там, де масив, — на `<Row key>`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| індекс у змінному списку | стан у чужого рядка | `id` |
| випадковий ключ | втрата стану, повільно | `id` під час створення |
| `<>…</>` у `map` | нікуди поставити ключ | `<Fragment key>` |
| `list.sort()` у рендері | псує дані | `toSorted` |
| `{ … }` у `map` без `return` | порожній список | `( … )` |
| вибраний **об'єкт** у стані | застаріла копія | `selectedId` |

## Шпаргалка

```jsx
{items.map((item) => <Row key={item.id} {...item} />)}
key: унікальний серед сусідів · сталий · із даних
додати  [...list, x]        видалити  list.filter((x) => x.id !== id)
змінити list.map((x) => (x.id === id ? { ...x, done: true } : x))
порожній список — теж вигляд;   тисячі рядків — віртуальний список
```

## Задачі для закріплення

### Рівень 1. Ключі

**1.** Згрупуйте за першою літерою.

```jsx
const w = ["tea", "toy", "mug"];
await render(
  <>
    {Object.entries(Object.groupBy(w, (x) => x[0])).map(([l, xs]) => (
      <section key={l}>
        <h2>{l}</h2>
        {xs.map((x) => (
          <i key={x}>{x} </i>
        ))}
      </section>
    ))}
  </>,
);
console.log(html());
```

**2.** Чому список порожній?

```jsx
await render(
  <ul>
    {["a", "b"].map((x) => {
      <li key={x}>{x}</li>;
    })}
  </ul>,
);
console.log(JSON.stringify(html()));
```

**3.** Де поставити ключ: `xs.map((x) => <div><Row key={x} /></div>)`?

**4.** Чи зберігся вузол після перестановки?

```jsx
const L = ({ xs }) =>
  xs.map((x) => (
    <p key={x} id={x}>
      {x}
    </p>
  ));
await render(<L xs={["a", "b"]} />);
const a = $("#a");
await render(<L xs={["b", "a"]} />);
console.log(a === $("#a"), text());
```

**5.** Скільки рядків у `memo` рендериться після зміни одного?

```jsx
let r = 0;
const Row = memo(({ item }) => {
  r++;
  return item.n;
});
const L = ({ xs }) => xs.map((x) => <Row key={x.id} item={x} />);
const xs = [1, 2, 3, 4].map((id) => ({ id, n: 0 }));
await render(<L xs={xs} />);
r = 0;
await render(<L xs={xs.map((x) => (x.id === 3 ? { ...x, n: 1 } : x))} />);
console.log(r);
```

### Рівень 2. Операції

**6.** Пересунути елемент угору на один.

```jsx
const up = (l, i) => (i === 0 ? l : l.with(i - 1, l[i]).with(i, l[i - 1]));
console.log(up(["a", "b", "c"], 2), up(["a", "b"], 0));
```

**7.** Вибір кількох рядків.

```jsx
const A = () => {
  const [s, set] = useState(new Set());
  const t = (id) => set((o) => o.symmetricDifference(new Set([id])));
  return (
    <>
      {[1, 2, 3].map((id) => (
        <button key={id} aria-pressed={s.has(id)} onClick={() => t(id)}>
          {id}
        </button>
      ))}
      <output>{[...s].join()}</output>
    </>
  );
};
await render(<A />);
await click("1");
await click("3");
await click("1");
console.log($("output").textContent);
```

**8.** Сторінки по два.

```jsx
const A = ({ xs, size = 2 }) => {
  const [p, set] = useState(0);
  const n = Math.ceil(xs.length / size);
  return (
    <>
      <output>
        {xs.slice(p * size, p * size + size).join()} {p + 1}/{n}
      </output>
      <button disabled={p + 1 >= n} onClick={() => set(p + 1)}>
        next
      </button>
    </>
  );
};
await render(<A xs={["a", "b", "c", "d", "e"]} />);
await click("next");
await click("next");
console.log($("output").textContent, $("button").disabled);
```

**9.** Фільтр звузив список, а сторінка лишилася сьомою. Що робити?

**10.** Сортування за клацанням заголовка.

```jsx
const A = ({ rows }) => {
  const [s, set] = useState({ by: "name", dir: 1 });
  const sorted = rows.toSorted((a, b) => (a[s.by] > b[s.by] ? 1 : -1) * s.dir);
  const c = (by) => set((o) => ({ by, dir: o.by === by ? -o.dir : 1 }));
  return (
    <>
      <button onClick={() => c("age")}>age</button>
      <output>{sorted.map((r) => r.name).join()}</output>
    </>
  );
};
await render(
  <A
    rows={[
      { name: "ann", age: 30 },
      { name: "bob", age: 20 },
    ]}
  />,
);
await click("age");
const x = $("output").textContent;
await click("age");
console.log(x, $("output").textContent);
```

### Рівень 3. Міркування

**11.** Сервер не дає `id`. Що взяти?

**12.** Новий запис створено на клієнті, сервер поверне інший `id`. Що буде з рядком?

**13.** Чому індекс безпечний для списку, де додають лише в кінець?

**14.** Коли віртуальний список шкодить?

### Відповіді

1. `<section><h2>t</h2><i>tea </i><i>toy </i></section><section><h2>m</h2><i>mug </i></section>`

2. `"<ul></ul>"`

   Тіло у фігурних дужках без `return`.

3. На `<div>`: він — елемент масиву.

4. `true ba`

5. `1`

6. `["a", "c", "b"] ["a", "b"]`

7. `3`

8. `e 3/3 true`

9. Обмежити в рендері: `Math.min(page, last)`, або скидати сторінку в тому ж обробнику, що міняє фільтр.

10. `bob,ann ann,bob`

11. Природний унікальний набір полів. Якщо немає — присвоїти номер **раз**, після завантаження, і зберігати разом із даними.

12. Зміна ключа перестворить його. Лишайте клієнтський `id` або зберігайте обидва: `key={item.clientId ?? item.id}`.

13. Місця наявних не змінюються, тож «де» збігається з «хто». Але варто колись додати видалення — і помилка з'явиться мовчки.

14. Пошук браузера на сторінці, друк, читачі екрана бачать лише частину. Для кількох сотень простих рядків він зайвий.
