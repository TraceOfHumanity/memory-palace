# `useId`: номер, однаковий на сервері й у браузері

`<label htmlFor="email">` має вказати на `<input id="email">`. Та варто показати форму двічі на сторінці — і два елементи матимуть **однаковий** `id`: клік по другому підпису поставить курсор у перше поле. `useId` дає кожному екземпляру компонента власний номер.

```js
const id = useId();
```

Пов'язані нотатки: [04-useRef.md](04-useRef.md), [10-useContext.md](10-useContext.md), [18-useImperativeHandle.md](18-useImperativeHandle.md).

## 1. Поле з підписом

```jsx
const Field = ({ label }) => {
  const id = useId();
  return (
    <p>
      <label htmlFor={id}>{label}</label>
      <input id={id} />
    </p>
  );
};
await render(
  <>
    <Field label="name" />
    <Field label="email" />
  </>,
);
const ids = [...document.querySelectorAll("main input")].map((field) => field.id);
console.log("different:", new Set(ids).size === 2);
document.querySelectorAll("main label")[1].click();
console.log("focused the second:", document.activeElement.id === ids[1]);
```

```text
different: true
focused the second: true
```

Номер **сталий**: не змінюється між рендерами цього екземпляра.

## 2. Один номер на компонент

Викликати `useId` для кожного елемента не треба — додавайте закінчення:

```jsx
const Password = ({ error }) => {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>Password</label>
      <input
        id={id}
        type="password"
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint ${id}-error`}
      />
      <small id={`${id}-hint`}>8 characters or more</small>
      <strong id={`${id}-error`}>{error}</strong>
    </>
  );
};
await render(<Password error="too short" />);
const described = $("input")
  .getAttribute("aria-describedby")
  .split(" ")
  .map((id) => document.getElementById(id).textContent);
console.log(described);
```

```text
["8 characters or more", "too short"]
```

Саме заради доступності хук і потрібен: `aria-describedby`, `aria-labelledby`, `aria-controls` зв'язують елементи лише через `id`.

## 3. Чому не лічильник і не випадкове число

На сервері лічильник один на всіх відвідувачів, у браузері — починається з нуля. Розмітка не збігається:

```jsx
let counter = 0;
const useCounterId = () => useState(() => `id-${counter++}`)[0];
const Field = ({ useAnyId }) => <input id={useAnyId()} />;
const check = async (name, useAnyId) => {
  counter = 40;
  const box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = renderToString(<Field useAnyId={useAnyId} />);
  const before = box.firstChild.id;
  counter = 0;
  const seen = [];
  const useSpied = () => {
    const id = useAnyId();
    seen.push(id);
    return id;
  };
  hydrateRoot(box, <Field useAnyId={useSpied} />, { onRecoverableError: () => {} });
  await settle();
  console.log(name.padEnd(8), "same in the browser:", seen.at(-1) === before);
};
console.error = () => {};
await check("counter", useCounterId);
await check("random", () => useState(() => crypto.randomUUID())[0]);
await check("useId", useId);
```

```text
counter  same in the browser: false
random   same in the browser: false
useId    same in the browser: true
```

На сервері `useId` виводить номер із **місця компонента в дереві**, і браузер під час гідратації знаходить те саме місце. Компоненти, що з'явилися вже в браузері, отримують наступний вільний номер.

## 4. Для чого він не годиться

**Не `key` у списку.** Ключ — це ідентичність **даних**: він має прийти з ними. До того ж хук не можна викликати в циклі.

**Не ключ кешу і не `id` запису.** Компонент закрили й відкрили — місце те саме, а зміст інший; або навпаки.

**Не CSS-селектор без захисту.** Вигляд номера — подробиця React; для пошуку є `ref`. Якщо селектор таки потрібен — `CSS.escape(id)`.

```jsx
const App = ({ show }) => (show ? <Box /> : null);
const ids = [];
const Box = () => {
  ids.push(useId());
  return null;
};
await render(<App show />);
await render(<App show={false} />);
await render(<App show />);
console.log("a new instance, a new id:", ids[0] !== ids.at(-1));
```

```text
a new instance, a new id: true
```

## 5. Кілька застосунків на сторінці

Два застосунки, намальовані на сервері окремо, рахують місця кожен від свого кореня — і номери збігаються. Дайте кожному префікс (у браузері `hydrateRoot` отримує той самий):

```jsx
const Show = () => <i>{useId()}</i>;
const server = (options) => renderToString(<Show />, options);
console.log("without a prefix:", server() === server() ? "collide" : "differ");
const shop = server({ identifierPrefix: "shop-" });
const blog = server({ identifierPrefix: "blog-" });
console.log("with prefixes:", shop === blog ? "collide" : "differ");
```

```text
without a prefix: collide
with prefixes: differ
```

## Кілька способів зрозуміти

**1. Як номер місця в залі.** Ряд 5, місце 7 — обчислюється з розташування. Хоч хто друкував квиток, номер той самий.

**2. Як приватне ім'я.** Компонент каже «поле», а на сторінці воно зветься «поле **цієї** форми».

### Ключовий приклад: дві однакові форми — трьома способами

```jsx
const check = async (name, Field) => {
  await render(
    <section key={name}>
      <Field />
      <Field />
    </section>,
  );
  document.querySelectorAll("main label")[1].click();
  const fields = [...document.querySelectorAll("main input")];
  console.log(name.padEnd(6), "second label focuses field", fields.indexOf(document.activeElement) + 1);
};

await check("fixed", () => (
  <>
    <label htmlFor="email">email</label>
    <input id="email" />
  </>
));

await check("nested", () => (
  <label>
    email <input />
  </label>
));

await check("useId", () => {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>email</label>
      <input id={id} />
    </>
  );
});
```

```text
fixed  second label focuses field 1
nested second label focuses field 2
useId  second label focuses field 2
```

- **Сталий `id`** — другий підпис веде до першого поля.
- **Поле всередині `<label>`** ✓ — `id` узагалі не потрібен. Для простого поля — найкоротше.
- **`useId`** ✓ — коли елементи стоять окремо або потрібні `aria-…`.

**Урок:** `id` — глобальна змінна сторінки. У компоненті, який можна вжити двічі, сталих `id` бути не повинно.

### Передбачте

1. Два виклики `useId` в одному компоненті: однакові? 2. Чи зміниться номер після зміни пропсів? 3. Чи можна зберегти його в базі?

*Міркування:* 1 — різні. 2 — ні. 3 — ні: він прив'язаний до дерева, а не до даних.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `key={useId()}` | порушення правил, ключ не про дані | `item.id` |
| `Math.random()` у рендері | новий щорендеру, розбіжність із сервером | `useId` |
| сталий `id` у компоненті | дублікати | `useId` |
| покладатися на вигляд номера | зламається з версією | вважати непрозорим рядком |
| `useId` на кожне поле великої форми | шум | один і закінчення |

## Шпаргалка

```js
const id = useId();       сталий, унікальний, однаковий із сервером
<label htmlFor={id}>  <input id={id} aria-describedby={`${id}-hint`}>
не для key, кешу, бази;   кілька коренів → identifierPrefix
```

## Задачі для закріплення

### Рівень 1

**1.** Чи однаковий номер в усіх рендерах?

```jsx
const s = new Set();
const A = ({ n }) => {
  s.add(useId());
  return n;
};
for (const n of [1, 2, 3]) await render(<A n={n} />);
console.log(s.size);
```

**2.** Скільки різних номерів?

```jsx
const s = new Set();
const A = () => {
  s.add(useId());
  s.add(useId());
  return null;
};
await render(
  <>
    <A />
    <A />
  </>,
);
console.log(s.size);
```

**3.** Поле приймає власний `id` або створює свій.

```jsx
const Input = ({ id: own, ...rest }) => {
  const made = useId();
  return <input id={own ?? made} {...rest} />;
};
await render(
  <>
    <Input id="mine" />
    <Input />
  </>,
);
console.log([...document.querySelectorAll("main input")].map((n) => n.id === "mine"));
```

**4.** Група перемикачів: спільне `name`.

```jsx
const G = () => {
  const name = useId();
  return ["a", "b"].map((v) => <input key={v} type="radio" name={name} value={v} defaultChecked />);
};
await render(
  <>
    <G />
    <G />
  </>,
);
console.log([...document.querySelectorAll("main input:checked")].map((n) => n.value).join());
```

### Рівень 2

**5.** Доступна згортка: `aria-expanded`, `aria-controls`.

```jsx
const D = ({ title, children }) => {
  const id = useId();
  const [o, set] = useState(false);
  return (
    <>
      <button aria-expanded={o} aria-controls={id} onClick={() => set(!o)}>
        {title}
      </button>
      <div id={id} hidden={!o}>
        {children}
      </div>
    </>
  );
};
await render(<D title="more">text</D>);
await click("more");
const b = $("button");
console.log(b.ariaExpanded, document.getElementById(b.getAttribute("aria-controls")).hidden);
```

**6.** Знайдіть елемент за номером через `querySelector` безпечно.

```jsx
const A = () => {
  const id = useId();
  useEffect(() => {
    console.log(document.querySelector(`#${CSS.escape(id)}`).textContent);
  }, [id]);
  return <p id={id}>found</p>;
};
await render(<A />);
```

**7.** Складений компонент `Field` із контекстом.

```jsx
const F = createContext("");
const Field = ({ children }) => <F value={useId()}>{children}</F>;
const Label = (p) => <label htmlFor={useContext(F)} {...p} />;
const Input = (p) => <input id={useContext(F)} {...p} />;
await render(
  <Field>
    <Label>name</Label>
    <Input />
  </Field>,
);
$("label").click();
console.log(document.activeElement === $("input"));
```

**8.** Чому список завдань не може вживати `useId` для нових записів?

**9.** Сервер і браузер намалювали різне дерево (`typeof window`). Що з номерами?

### Відповіді

1. `1`

2. `4`

3. `[true, false]`

   Хук викликано завжди, а не за умовою.

4. `b,b`

   Без різних `name` дві групи злилися б в одну, і вибраним був би лише один перемикач.

5. `true false`

6. `found`

   Але `ref` кращий.

7. `true`

8. Номер належить компоненту, а не запису: усі записи, створені одним компонентом, отримали б однаковий. Для записів — `crypto.randomUUID()` в обробнику.

9. Вони можуть розійтися, бо залежать від місця. Перший рендер у браузері має збігатися з серверним.
