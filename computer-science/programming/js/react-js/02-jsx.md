# JSX: розмітка, що стає викликами функцій

JSX схожий на HTML, але браузер його не розуміє й ніколи не побачить. Це **запис**, який збирач перетворює на звичайний JavaScript. Щойно ви бачите за `<p>` виклик функції, зникають усі запитання: чому `className`, чому не можна `if`, чому один корінь.

Пов'язані нотатки: [01-what-is-react.md](01-what-is-react.md), [03-components-and-props.md](03-components-and-props.md), [05-lists-and-keys.md](05-lists-and-keys.md).

## 1. У що він перетворюється

```jsx
<p className="big">Hi, {name}</p>
```

стає

```js
import { jsxs } from "react/jsx-runtime";
jsxs("p", { className: "big", children: ["Hi, ", name] });
```

А результат — об'єкт:

```jsx
const element = (
  <p className="big" key="k1">
    Hi, {"Ann"}
  </p>
);
console.log(element.type, element.key, element.props.className, element.props.children);
console.log(isValidElement(element), isValidElement("text"));
const same = createElement("p", { className: "big", key: "k1" }, "Hi, ", "Ann");
console.log(same.type, same.key, same.props.className, same.props.children);
```

```text
p k1 big ["Hi, ", "Ann"]
true false
p k1 big ["Hi, ", "Ann"]
```

`key` — особливий: його забирає React, у `props` його немає.

Тому JSX можна покласти в змінну, масив, передати аргументом, повернути з функції — це **значення**.

## 2. Велика літера вирішує

```jsx
const Card = () => <i>component</i>;
const parts = { Card };
const chosen = "h2";
const Tag = chosen;
await render(
  <>
    <Card />
    <parts.Card />
    <Tag>dynamic</Tag>
  </>,
);
console.log(html());
```

```text
<i>component</i><i>component</i><h2>dynamic</h2>
```

Мала літера — рядок `"card"`, тобто тег HTML. Велика або крапка — змінна. Динамічний тег спершу кладуть у змінну з великої.

## 3. У фігурних дужках — вираз

Не інструкція: `if`, `for`, `const` там не стають. Усе, що має **значення**, — стає.

| Вставили | На екрані |
|---|---|
| рядок, число | текст |
| `true`, `false`, `null`, `undefined` | нічого |
| елемент | елемент |
| масив | усе по черзі |
| **об'єкт** | помилка |
| функція | нічого й попередження |

```jsx
await render(
  <p>
    {1}
    {"a"}
    {true}
    {null}
    {undefined}
    {["b", "c"]}
    {0}
    {""}
    {NaN}
  </p>,
);
console.log(text());
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message.slice(0, 39) };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
console.error = () => {};
await render(
  <Boundary>
    <p>{new Date(0)}</p>
  </Boundary>,
);
console.log(text());
```

```text
1abc0NaN
Objects are not valid as a React child 
```

Дату чи об'єкт перетворіть самі: `date.toLocaleDateString("uk")`, `JSON.stringify(x)`.

## 4. Умови

```jsx
const Inbox = ({ user, count }) => {
  if (!user) return <p>sign in</p>;
  return (
    <p>
      {user}: {count > 0 ? `${count} new` : "empty"}
      {count > 9 && <strong> many!</strong>}
    </p>
  );
};
for (const props of [{}, { user: "Ann", count: 0 }, { user: "Ann", count: 12 }]) {
  await render(<Inbox {...props} />);
  console.log(text());
}
```

```text
sign in
Ann: empty
Ann: 12 new many!
```

- різний вигляд цілого компонента — **ранній `return`**;
- один із двох — `? :`;
- є чи немає — `&&`;
- багато варіантів — об'єкт `{ loading: <Spinner />, … }[status]` або окрема змінна вище.

**Пастка `&&`.** Ліворуч число `0` — і на екрані нуль:

```jsx
const messages = [];
await render(<p>{messages.length && <b>list</b>}</p>);
console.log("length &&:", JSON.stringify(text()));
await render(<p>{messages.length > 0 && <b>list</b>}</p>);
console.log("length > 0 &&:", JSON.stringify(text()));
```

```text
length &&: "0"
length > 0 &&: ""
```

## 5. Атрибути

| HTML | JSX | Чому |
|---|---|---|
| `class` | `className` | `class` — слово мови |
| `for` | `htmlFor` | теж |
| `tabindex`, `readonly` | `tabIndex`, `readOnly` | імена властивостей DOM |
| `onclick="f()"` | `onClick={f}` | функція, а не рядок |
| `style="color: red"` | `style={{ color: "red" }}` | об'єкт |
| `aria-label`, `data-id` | так само | виняток: з дефісом |

```jsx
await render(
  <input
    disabled
    className="a b"
    data-id={7}
    aria-label="name"
    aria-hidden={false}
    title={undefined}
    style={{ width: 20, opacity: 0.5, "--gap": "4px", backgroundColor: "red" }}
  />,
);
console.log(html());
```

```text
<input disabled="" class="a b" data-id="7" aria-label="name" aria-hidden="false" style="width: 20px; opacity: 0.5; --gap: 4px; background-color: red;">
```

- Лише назва — це `true`.
- `undefined` і `null` — атрибута немає; `false` теж, **крім** `aria-…` і `data-…`, де важить слово `"false"`.
- Число у `style` отримує `px`, окрім безрозмірних (`opacity`, `zIndex`, `lineHeight`).

Подвійні дужки `{{ }}` — не особливий синтаксис: зовнішні — «вираз», внутрішні — об'єкт.

## 6. Один корінь і `Fragment`

Функція повертає **одне** значення, тож два теги поруч — два вирази — не вийде. Зайвий `<div>` ламає таблиці й сітки; фрагмент групує без вузла:

```jsx
const Cells = () => (
  <>
    <td>1</td>
    <td>2</td>
  </>
);
await render(
  <table>
    <tbody>
      <tr>
        <Cells />
      </tr>
    </tbody>
  </table>,
);
console.log(html());
```

```text
<table><tbody><tr><td>1</td><td>2</td></tr></tbody></table>
```

Коли потрібен `key`, пишуть повну форму: `<Fragment key={id}>`.

## 7. Пробіли

Новий рядок із відступом **зникає**; пробіл у межах рядка лишається:

```jsx
await render(
  <p>
    <b>one</b>
    <b>two</b> <b>three</b> <b>four</b>
  </p>,
);
console.log(text());
```

```text
onetwo three four
```

## 8. Екранування

Текст завжди лишається текстом:

```jsx
const comment = `<img src=x onerror="alert(1)">`;
await render(<p>{comment}</p>);
console.log(html());
console.log($("img"));
```

```text
<p>&lt;img src=x onerror="alert(1)"&gt;</p>
null
```

Тому вставити чужий HTML випадково неможливо. Навмисно — `dangerouslySetInnerHTML`; назва не жартує: [13-security-and-accessibility.md](13-security-and-accessibility.md).

## 9. Коментарі та розгортання

Коментар — вираз у дужках: `{/* … */}`.

`{...props}` розгортає об'єкт в атрибути. **Порядок важить**: правіше перемагає.

```jsx
const Button = ({ className, ...rest }) => (
  <button type="button" {...rest} className={`btn ${className ?? ""}`.trim()} />
);
await render(
  <Button className="big" type="submit" disabled>
    send
  </Button>,
);
console.log(html());
```

```text
<button type="submit" disabled="" class="btn big">send</button>
```

`type` за замовчуванням стоїть **перед** `{...rest}` — його можна перевизначити; `className` **після** — не загубиться.

## 10. Метадані документа

`<title>`, `<meta>`, `<link>` можна писати в будь-якому компоненті — React підніме їх у `<head>`:

```jsx
const Article = ({ name }) => (
  <article>
    <title>{`${name} — shop`}</title>
    <meta name="description" content={name} />
    <h1>{name}</h1>
  </article>
);
await render(<Article name="Tea" />);
console.log(html(), "|", document.title, "|", document.head.querySelector("meta[name=description]").content);
```

```text
<article><h1>Tea</h1></article> | Tea — shop | Tea
```

`<title>` приймає **один** рядок, тому шаблонний рядок, а не `{name} — shop`.

## Кілька способів зрозуміти

**1. Як скорочений запис.** `[1, 2]` замість `new Array(1, 2)`; `<p>x</p>` замість `jsx("p", { children: "x" })`.

**2. Як JSON для інтерфейсу.** Дерево об'єктів: тип, властивості, діти. Його можна роздивитися, покласти в змінну, порівняти.

### Ключовий приклад: статус замовлення — трьома способами

```jsx
const check = async (name, View) => {
  const seen = [];
  for (const status of ["new", "sent", "lost", "unknown"]) {
    await render(<View status={status} />);
    seen.push(text() || "(nothing)");
  }
  console.log(name.padEnd(9), seen.join(" | "));
};

await check("chain", ({ status }) => (
  <p>
    {status === "new" ? "packing" : status === "sent" ? "on the way" : status === "lost" ? "sorry" : "ask us"}
  </p>
));

await check("ands", ({ status }) => (
  <p>
    {status === "new" && "packing"}
    {status === "sent" && "on the way"}
    {status === "lost" && "sorry"}
  </p>
));

const views = { new: "packing", sent: "on the way", lost: <strong>sorry</strong> };
await check("table", ({ status }) => <p>{views[status] ?? "ask us"}</p>);
```

```text
chain     packing | on the way | sorry | ask us
ands      packing | on the way | sorry | (nothing)
table     packing | on the way | sorry | ask us
```

- **Ланцюжок `? :`** — правильно, але четверту гілку вже важко прочитати.
- **Низка `&&`** — невідомий статус мовчки зник.
- **Таблиця** ✓ — варіанти поруч, запасний — один `??`.

**Урок:** JSX — це JavaScript. Коли розмітка заплуталася, винесіть вибір у звичайну змінну чи об'єкт **над** `return`.

### Передбачте

1. `<p>{[]}</p>` 2. `<input value={5} disabled="false" />` — чи вимкнене? 3. `<Card.Title />`, де `Card` — функція.

*Міркування:* 1 — порожній абзац. 2 — так: непорожній рядок правдивий; потрібно `{false}`. 3 — працює, якщо `Card.Title` — компонент.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `{count && <X />}` | `0` на екрані | `count > 0 &&` |
| `onClick={save()}` | виклик під час рендеру | `onClick={save}` або `() => save(id)` |
| `class`, `for` | попередження | `className`, `htmlFor` |
| `disabled="false"` | вимкнено | `disabled={false}` |
| `<card />` | невідомий тег | велика літера |
| `{user}` — об'єкт | помилка рендеру | `{user.name}` |
| `return` і розмітка з нового рядка без дужок | `undefined` | `return ( … )` |

## Шпаргалка

```jsx
<Tag attr="text" other={value} flag {...rest}>{expression}</Tag>
<>…</>   <Fragment key={id}>…</Fragment>
{condition ? <A /> : <B />}     {list.length > 0 && <List />}
style={{ width: 20 }}   className   htmlFor   onClick={fn}
```

## Задачі для закріплення

### Рівень 1. Читання

**1.** Що на екрані?

```jsx
await render(
  <p>
    {0 || "none"}
    {null ?? "x"}
    {false}
    {[1, [2, 3]]}
  </p>,
);
console.log(text());
```

**2.** Запишіть без JSX: `<a href="/x">go <b>now</b></a>`.

```jsx
await render(createElement("a", { href: "/x" }, "go ", createElement("b", null, "now")));
console.log(html());
```

**3.** Яка розмітка вийде?

```jsx
await render(
  <label htmlFor="a" className={["x", false, "y"].filter(Boolean).join(" ")}>
    t
  </label>,
);
console.log(html());
```

**4.** Чи з'явиться атрибут?

```jsx
await render(<i hidden={false} title="" aria-busy={false} data-x={null} />);
console.log(html());
```

**5.** Скільки пробілів між словами?

```jsx
await render(<p>one two three</p>);
console.log(JSON.stringify(text()));
```

### Рівень 2. Виправлення

**6.** `{items.length && <List />}` показує `0`. Виправте двома способами.

```jsx
const items = [];
await render(
  <p>
    {items.length > 0 && "list"}
    {items.length ? "list" : null}
  </p>,
);
console.log(JSON.stringify(text()));
```

**7.** Обробник спрацьовує сам під час рендеру. Чому?

```jsx
const log = [];
const save = (id) => {
  log.push(id);
};
const A = () => <button onClick={save(1)}>a</button>;
const B = () => <button onClick={() => save(2)}>b</button>;
await render(
  <>
    <A />
    <B />
  </>,
);
console.log(log);
await click("b");
console.log(log);
```

**8.** Рівень заголовка — з пропса.

```jsx
const H = ({ level, ...rest }) => {
  const Tag = `h${level}`;
  return <Tag {...rest} />;
};
await render(
  <H level={3} id="x">
    t
  </H>,
);
console.log(html());
```

**9.** Список визначень: пари `<dt>`/`<dd>` без обгорток.

```jsx
const d = { tea: "hot", ice: "cold" };
await render(
  <dl>
    {Object.entries(d).map(([k, v]) => (
      <Fragment key={k}>
        <dt>{k}</dt>
        <dd>{v}</dd>
      </Fragment>
    ))}
  </dl>,
);
console.log(html());
```

**10.** Що переможе?

```jsx
const p = { id: "a", title: "x" };
await render(
  <>
    <i id="b" {...p} />
    <i {...p} id="b" />
  </>,
);
console.log([...document.querySelectorAll("i")].map((n) => n.id));
```

### Рівень 3. Глибше

**11.** Обійдіть дерево елементів і зберіть текст, не малюючи.

```jsx
const textOf = (n) =>
  n == null || typeof n === "boolean"
    ? ""
    : Array.isArray(n)
      ? n.map(textOf).join("")
      : typeof n === "object"
        ? textOf(n.props.children)
        : String(n);
console.log(
  textOf(
    <p>
      a
      <b>
        {1}
        {[<i key="1">c</i>, false]}
      </b>
    </p>,
  ),
);
```

**12.** Чому JSX не дозволяє `if` усередині розмітки?

**13.** Власний `createElement` у п'ять рядків, що дає HTML.

```jsx
const h = (type, props, ...children) => {
  const { children: c = children, ...a } = props ?? {};
  return typeof type === "function"
    ? type({ ...a, children: c })
    : `<${type}${Object.entries(a)
        .map(([k, v]) => ` ${k}="${v}"`)
        .join("")}>${[c].flat(9).join("")}</${type}>`;
};
const Card = ({ title }) => h("p", { id: "c" }, h("b", null, title));
console.log(h(Card, { title: "tea" }));
```

### Відповіді

1. `nonex123`

2. `<a href="/x">go <b>now</b></a>`

3. `<label for="a" class="x y">t</label>`

4. `<i title="" aria-busy="false"></i>`

   `hidden={false}` та `null` зникли; порожній рядок і `aria-busy="false"` лишилися.

5. `"one two three"`

6. `""`

7. Результат:

   ```text
   [1]
   [1, 2]
   ```

   `save(1)` — виклик, у `onClick` потрапив його результат.

8. `<h3 id="x">t</h3>`

9. `<dl><dt>tea</dt><dd>hot</dd><dt>ice</dt><dd>cold</dd></dl>`

10. `["a", "b"]`

11. `a1c`

   Усередину **компонентів** так не зайти: їх ще не викликано.

12. Він стає аргументами виклику функції, а аргумент — вираз. `if` — інструкція без значення.

13. `<p id="c"><b>tea</b></p>`

   Це майже весь серверний рендер; React додає екранування, хуки, потік.
