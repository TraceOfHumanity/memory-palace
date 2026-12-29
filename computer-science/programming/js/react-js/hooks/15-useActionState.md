# `useActionState` і `useFormStatus`: форма як редуктор

Надіслати форму — це завжди те саме: заблокувати кнопку, дочекатися сервера, показати помилку або результат, не заплутатися у двох натисканнях. Чотири `useState` і `try/finally` у кожній формі. `useActionState` пакує це в одне: **стан, який змінює асинхронна функція**.

```js
const [state, formAction, isPending] = useActionState(action, initialState);
<form action={formAction}>
```

Це [`useReducer`](03-useReducer.md), чий редуктор може чекати й робити запити.

Пов'язані нотатки: [03-useReducer.md](03-useReducer.md), [12-useTransition.md](12-useTransition.md), [16-useOptimistic.md](16-useOptimistic.md).

## 1. Перша форма

```jsx
const subscribe = async (previous, data) => {
  const email = data.get("email");
  await sleep(80);
  if (!email.includes("@")) return { ok: false, message: `"${email}" is not an email` };
  return { ok: true, message: `Subscribed ${email}` };
};
const Form = () => {
  const [state, action, isPending] = useActionState(subscribe, null);
  return (
    <form action={action}>
      <input name="email" />
      <button disabled={isPending}>{isPending ? "sending" : "send"}</button>
      <output>{state?.message}</output>
    </form>
  );
};
await render(<Form />);
await type("ann");
await click("send");
console.log($("button").textContent, $("button").disabled);
await sleep(150);
console.log($("output").textContent, "| field:", JSON.stringify($("input").value));
await type("ann@tea.com");
await click("send");
await sleep(150);
console.log($("output").textContent);
```

```text
sending true
"ann" is not an email | field: ""
Subscribed ann@tea.com
```

Дія отримує `(попередній стан, FormData)` і повертає **новий стан**. Жодного `onChange`, `preventDefault`, `setLoading`: поля читаються з `FormData` за атрибутом `name`.

## 2. Форма очищується

Помітили порожнє поле? Після успішного завершення дії React **скидає** некеровані поля — навіть якщо «успішно» означало повернену помилку перевірки. Поверніть введене у стані:

```jsx
const save = async (previous, data) => {
  const name = data.get("name");
  await sleep(10);
  return name.length < 3 ? { error: "too short", name } : { error: null, name: "" };
};
const Form = () => {
  const [state, action] = useActionState(save, { error: null, name: "" });
  return (
    <form action={action}>
      <input name="name" defaultValue={state.name} />
      <button>save</button>
      <output>{state.error}</output>
    </form>
  );
};
await render(<Form />);
await type("al");
await click("save");
await sleep(60);
console.log($("output").textContent, "| field:", $("input").value);
```

```text
too short | field: al
```

## 3. Черга

Дії однієї форми виконуються **по одній**, і кожна отримує результат попередньої. Перегонів немає:

```jsx
const order = [];
const add = async (total, { value, ms }) => {
  order.push(`start ${value}`);
  await sleep(ms);
  order.push(`end ${value}`);
  return total + value;
};
const App = () => {
  const [total, dispatch, isPending] = useActionState(add, 0);
  const both = () =>
    startTransition(() => {
      dispatch({ value: 1, ms: 80 });
      dispatch({ value: 10, ms: 10 });
    });
  return <button onClick={both}>{`${total}${isPending ? "*" : ""}`}</button>;
};
await render(<App />);
await click("0");
await sleep(200);
console.log(order, text());
```

```text
["start 1", "end 1", "start 10", "end 10"] 11
```

Друга швидша, але чекала. Порівняйте з [12-useTransition.md](12-useTransition.md), де перемогла б та, що закінчилася пізніше.

Зворотний бік: десять натискань — десять запитів **один за одним**. Там, де важить лише останнє (пошук), це не той хук.

## 4. Без форми

`dispatch` можна викликати будь-де, але **в переході** — інакше `isPending` не працюватиме:

```jsx
const App = () => {
  const [n, dispatch, isPending] = useActionState(async (n) => n + 1, 0);
  return <button onClick={() => dispatch()}>{`${n} ${isPending}`}</button>;
};
await render(<App />);
await click("0 false");
```

```text
error: An async function with useActionState was called outside of a transition. This is likely not what you intended (for example, isPending will not update correctly). Either call the returned function inside startTransition, or pass it to an `action` or `formAction` prop.
```

`<form action>` і `<button formAction>` роблять перехід самі.

## 5. Помилки: очікувані й ні

**Очікувану** (погана адреса, зайняте ім'я) — **поверніть** у стані. **Неочікувану** (сервер упав) — киньте: її зловить межа помилок, а решту черги буде скасовано.

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ? `boundary: ${this.state.message}` : this.props.children;
  }
}
console.error = () => {};
const App = () => {
  const [state, action] = useActionState(async (previous, data) => {
    if (data.get("name") === "taken") return "name is taken";
    throw new Error("server is down");
  }, "");
  return (
    <form action={action}>
      <input name="name" />
      <button>save</button>
      <output>{state}</output>
    </form>
  );
};
await render(
  <Boundary>
    <App />
  </Boundary>,
);
await type("taken");
await click("save");
console.log($("output").textContent);
await type("other");
await click("save");
console.log(text());
```

```text
name is taken
boundary: server is down
```

## 6. `useFormStatus`: кнопка, що знає про форму

Кнопка в бібліотеці компонентів не отримує `isPending`. Вона може **спитати** форму, всередині якої стоїть:

```jsx
const SubmitButton = ({ children }) => {
  const { pending, data } = useFormStatus();
  return <button disabled={pending}>{pending ? `sending ${data.get("name")}` : children}</button>;
};
const Wrong = () => {
  const { pending } = useFormStatus();
  return (
    <form action={() => sleep(80)}>
      <input name="name" />
      <SubmitButton>send</SubmitButton>
      <output>{`same component: ${pending}`}</output>
    </form>
  );
};
await render(<Wrong />);
await type("Ann");
await click("send");
console.log($("button").textContent, "|", $("output").textContent);
```

```text
sending Ann | same component: false
```

Імпорт — із `react-dom`. Читає **батьківську** форму: у компоненті, що сам малює `<form>`, завжди `false`.

## 7. Кілька дій в одній формі

```jsx
const App = () => {
  const [log, dispatch] = useActionState(
    async (log, data) => [...log, `${data.get("intent")}: ${data.get("title")}`],
    [],
  );
  return (
    <form action={dispatch}>
      <input name="title" />
      <button name="intent" value="draft">
        draft
      </button>
      <button name="intent" value="publish">
        publish
      </button>
      <output>{log.join("; ")}</output>
    </form>
  );
};
await render(<App />);
await type("Tea");
await click("draft");
await type("Mugs");
await click("publish");
console.log($("output").textContent);
```

```text
draft: Tea; publish: Mugs
```

`FormData` містить кнопку, якою надіслали. Інший спосіб — `formAction={…}` на кнопці.

## 8. Прогресивне поліпшення

Із серверними функціями (`"use server"`) форма працює ще **до** завантаження JavaScript: браузер надішле її звичайним способом. Третій аргумент `useActionState(action, initial, permalink)` — адреса, куди тоді повернутися.

Сервер мусить перевіряти все сам: дані форми надсилає хто завгодно.

## Кілька способів зрозуміти

**1. Як віконце в установі.** Подали заяву — чекаєте. Наступну розглянуть після цієї. Відповідь — або документ, або «виправте тут», і вона завжди на тому самому віконці.

**2. Як `reduce` з `await`.** `state = await action(state, data)` — і так для кожного надсилання.

**3. Як функція замість автомата.** Замість станів «чекаю / помилка / успіх», розкиданих по обробниках, — одна функція: вхід → вихід.

### Ключовий приклад: вхід у систему — трьома способами

Користувач двічі швидко натиснув «увійти».

```jsx
let requests = 0;
const login = async (name) => {
  requests++;
  await sleep(100);
  if (name !== "ann") throw new Error("unknown user");
  return `hello, ${name}`;
};
const check = async (App) => {
  requests = 0;
  await render(<App key={App.name} />);
  await type("ann");
  $("button").click();
  $("button").click();
  await sleep(400);
  console.log(App.name.padEnd(15), $("output").textContent, "| requests:", requests);
};

const Manual = () => {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    try {
      setMessage(await login(name));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <input value={name} onChange={(event) => setName(event.target.value)} />
      <button disabled={loading}>login</button>
      <output>{message}</output>
    </form>
  );
};
await check(Manual);

const WithTransition = () => {
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const submit = (event) => {
    event.preventDefault();
    const name = new FormData(event.target).get("name");
    startTransition(async () => {
      const next = await login(name).catch((error) => error.message);
      startTransition(() => setMessage(next));
    });
  };
  return (
    <form onSubmit={submit}>
      <input name="name" />
      <button disabled={isPending}>login</button>
      <output>{message}</output>
    </form>
  );
};
await check(WithTransition);

const Action = () => {
  const [message, action, isPending] = useActionState(
    async (previous, data) => login(data.get("name")).catch((error) => error.message),
    "",
  );
  return (
    <form action={action}>
      <input name="name" />
      <button disabled={isPending}>login</button>
      <output>{message}</output>
    </form>
  );
};
await check(Action);
```

```text
Manual          hello, ann | requests: 2
WithTransition  hello, ann | requests: 2
Action          hello, ann | requests: 2
```

- **Вручну** ✓ — чотири речі, про які треба пам'ятати, у кожній формі.
- **Перехід** ✓ — без `loading` і `finally`.
- **Дія** ✓ — лишилася сама суть: що надіслати й що показати.

Подивіться на кількість запитів: блокування кнопки встигає не завжди, бо другий клік міг статися до рендеру. **Урок:** захист від подвійної дії — справа **сервера** (ключ ідемпотентності). Блокування кнопки — лише ввічливість.

### Передбачте

1. Дія повернула `undefined`. Який стан? 2. Чи побачить дія свіже значення `useState`, оголошеного поруч? 3. Чи потрібен `useCallback` для `formAction`?

*Міркування:* 1 — `undefined`: повертайте стан завжди. 2 — значення того рендеру, з якого взято функцію дії. 3 — ні, вона стабільна.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| забути перший параметр | `data` — це попередній стан | `(previous, data)` |
| `dispatch` поза переходом | попередження, `isPending` мовчить | `startTransition` або `action` |
| `throw` для помилки перевірки | зникає вся форма | повернути у стані |
| поле без `name` | немає у `FormData` | додати `name` |
| `useFormStatus` поруч із `<form>` | завжди `false` | дитина форми |
| чекати, що введене лишиться | форма скинулася | `defaultValue` зі стану |
| `data.get("age") + 1` | рядок `"51"` | `Number(…)` |

## Шпаргалка

```js
const [state, action, isPending] = useActionState(async (prev, data) => next, initial);
<form action={action}>      data — FormData, поля за name
черга: одна за одною, кожна бачить результат попередньої
очікувана помилка → return;   несподівана → throw → межа помилок
без форми: startTransition(() => action(payload))
useFormStatus() — лише в ДІТЯХ форми, з react-dom
```

## Задачі для закріплення

### Рівень 1. Форма

**1.** Лічильник без `onClick`.

```jsx
const A = () => {
  const [n, act] = useActionState((x) => x + 1, 0);
  return (
    <form action={act}>
      <button>{`n${n}`}</button>
    </form>
  );
};
await render(<A />);
await click("n0");
await click("n1");
console.log(text());
```

**2.** Зберіть усі поля в об'єкт.

```jsx
const A = () => {
  const [s, act] = useActionState((_, d) => ({ ...Object.fromEntries(d), tags: d.getAll("tag") }), null);
  return (
    <form action={act}>
      <input name="name" defaultValue="tea" />
      <input type="checkbox" name="tag" value="a" defaultChecked />
      <input type="checkbox" name="tag" value="b" defaultChecked />
      <button>go</button>
      <output>{JSON.stringify(s)}</output>
    </form>
  );
};
await render(<A />);
await click("go");
console.log($("output").textContent);
```

**3.** Помилки біля полів.

```jsx
const check = (_, d) => {
  const e = {};
  if (!d.get("name")) e.name = "required";
  if (Number(d.get("age")) < 18) e.age = "too young";
  return e;
};
const A = () => {
  const [e, act] = useActionState(check, {});
  return (
    <form action={act}>
      <input name="name" />
      <i>{e.name}</i>
      <input name="age" defaultValue="5" />
      <b>{e.age}</b>
      <button>go</button>
    </form>
  );
};
await render(<A />);
await click("go");
console.log($("i").textContent, "|", $("b").textContent);
```

**4.** Додаткове значення, якого немає в полях.

```jsx
const remove = async (id, prev, d) => `removed ${id}`;
const A = ({ id }) => {
  const [s, act] = useActionState(remove.bind(null, id), "");
  return (
    <form action={act}>
      <button>del</button>
      <output>{s}</output>
    </form>
  );
};
await render(<A id={7} />);
await click("del");
console.log($("output").textContent);
```

**5.** Скиньте стан дії кнопкою.

```jsx
const A = () => {
  const [s, act] = useActionState((p, d) => (d === null ? "" : "error!"), "");
  return (
    <form action={act}>
      <button>go</button>
      <button type="button" onClick={() => startTransition(() => act(null))}>
        clear
      </button>
      <output>{s}</output>
    </form>
  );
};
await render(<A />);
await click("go");
const a = $("output").textContent;
await click("clear");
console.log(a, JSON.stringify($("output").textContent));
```

### Рівень 2. Черга й стан

**6.** Що буде зі станом після трьох швидких дій?

```jsx
const A = () => {
  const [l, act] = useActionState(async (l, x) => {
    await sleep(10);
    return [...l, x];
  }, []);
  return (
    <button
      onClick={() =>
        startTransition(() => {
          act("a");
          act("b");
          act("c");
        })
      }
    >{`l${l.join("")}`}</button>
  );
};
await render(<A />);
await click("l");
await sleep(150);
console.log(text());
```

**7.** Помилка в другій дії: що з третьою?

```jsx
class B extends Component {
  state = {};
  static getDerivedStateFromError(e) {
    return { m: e.message };
  }
  render() {
    return this.state.m ?? this.props.children;
  }
}
console.error = () => {};
const ran = [];
const A = () => {
  const [, act] = useActionState(async (_, x) => {
    ran.push(x);
    if (x === 2) throw new Error("stop");
  }, 0);
  return (
    <button
      onClick={() =>
        startTransition(() => {
          act(1);
          act(2);
          act(3);
        })
      }
    >
      go
    </button>
  );
};
await render(
  <B>
    <A />
  </B>,
);
await click("go");
await sleep(50);
console.log(ran, text());
```

**8.** Кошик на діях `add` і `remove`.

```jsx
const cart = async (s, { type, id }) => {
  await sleep(5);
  return type === "add"
    ? { ...s, [id]: (s[id] ?? 0) + 1 }
    : Object.fromEntries(Object.entries(s).filter(([k]) => k !== id));
};
const A = () => {
  const [s, act] = useActionState(cart, {});
  return (
    <>
      <output>{JSON.stringify(s)}</output>
      <button
        onClick={() =>
          startTransition(() => {
            act({ type: "add", id: "tea" });
            act({ type: "add", id: "mug" });
            act({ type: "remove", id: "tea" });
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
await sleep(120);
console.log($("output").textContent);
```

**9.** Чи виконає дію суворий режим двічі, як редуктор?

```jsx
let n = 0;
const A = () => {
  const [, act] = useActionState(() => {
    n++;
  }, 0);
  return (
    <form action={act}>
      <button>go</button>
    </form>
  );
};
await render(
  <StrictMode>
    <A />
  </StrictMode>,
);
await click("go");
console.log(n);
```

### Рівень 3. Вибір

**10.** `useActionState`, `useReducer` чи `useTransition`: форма реєстрації; складний локальний редактор; кнопка «вподобати»; перемикач вкладок?

**11.** Чому «пошук під час введення» не варто робити цим хуком?

**12.** Кнопка всередині порталу: чи знає `useFormStatus` про форму?

```jsx
const S = () => <b id="s">{String(useFormStatus().pending)}</b>;
await render(
  <form action={() => sleep(150)}>
    <button>go</button>
    {createPortal(<S />, document.body)}
  </form>,
);
await click("go");
console.log(document.querySelector("#s").textContent);
```

**13.** Чому вхідні дані читають із `FormData`, а не зі стану?

**14.** Після успіху треба перейти на іншу сторінку. Де це зробити?

### Відповіді

1. `n2`

   Дія може бути й синхронною.

2. `{"name":"tea","tag":"b","tags":["a","b"]}`

   `Object.fromEntries` лишає останнє з однакових імен; для списків — `getAll`.

3. `required | too young`

4. `removed 7`

   Або приховане поле `<input type="hidden" name="id">`. Обидва користувач може підробити — перевірка на сервері.

5. `error! ""`

6. `labc`

7. `[1, 2] stop`

8. `{"mug":1}`

9. `1`

   Ні: дія не мусить бути чистою, вона виконується поза рендером.

10. `useActionState`; `useReducer`; `useOptimistic` з переходом; `useTransition`.

11. Запити стануть у чергу: відповідь на останню літеру чекатиме всіх попередніх. Там потрібне скасування.

12. `true`

   Так: шукається форма в дереві React.

13. Форма вже зберігає їх сама. Менше рендерів, працює без JavaScript, і дія не залежить від змінних компонента.

14. У самій дії після збереження: `redirect` серверного фреймворку або навігація маршрутизатора. Не в ефекті, що стежить за `state.ok`: повернення «назад» спрацювало б знову.
