# Події й форми: користувач відповідає

React показує дані — користувач відповідає кліком і введенням. Події в React майже такі самі, як у браузері, а з формами є два шляхи: **нехай поле пам'ятає саме** або **нехай пам'ятає React**. Половина клопоту — від того, що їх змішали.

Пов'язані нотатки: [15-useActionState.md](hooks/15-useActionState.md), [06-state-and-data-flow.md](06-state-and-data-flow.md), [13-security-and-accessibility.md](13-security-and-accessibility.md).

## 1. Обробник

```jsx
const App = () => {
  const [log, setLog] = useState([]);
  const add = (name) => setLog((old) => [...old, name]);
  return (
    <div onClick={() => add("div")}>
      <button onClick={() => add("a")}>a</button>
      <button
        onClick={(event) => {
          event.stopPropagation();
          add("b");
        }}
      >
        b
      </button>
      <output>{log.join()}</output>
    </div>
  );
};
await render(<App />);
await click("a");
await click("b");
console.log($("output").textContent);
```

```text
a,div,b
```

- Передаємо **функцію**, а не виклик: `onClick={save}` або `onClick={() => save(id)}`.
- Подія **спливає** до батьків; `stopPropagation()` зупиняє, `preventDefault()` скасовує дію браузера — це різні речі.
- Фаза занурення — `onClickCapture`.
- Обробник може все, чого не можна рендеру: запити, `set…`, навігація.

## 2. Що React додає від себе

React вішає **один** слухач кожного типу на корінь і сам розносить подію деревом компонентів. Об'єкт події — обгортка; справжня — `event.nativeEvent`.

```jsx
const log = [];
const App = () => {
  const box = useRef(null);
  useEffect(() => {
    const node = box.current;
    const listen = () => log.push("native on the div");
    node.addEventListener("click", listen);
    return () => node.removeEventListener("click", listen);
  }, []);
  return (
    <div ref={box} onClick={() => log.push("react on the div")}>
      <button onClick={() => log.push("react on the button")}>go</button>
    </div>
  );
};
await render(<App />);
await click("go");
console.log(log);
```

```text
["native on the div", "react on the button", "react on the div"]
```

Рідний слухач спрацював **першим**, хоч і стоїть вище: до React подія дійшла лише на корені. Тому не змішуйте обидва способи в одному місці.

Відмінності від DOM:

| | Браузер | React |
|---|---|---|
| `onChange` поля | після втрати фокуса | **кожна літера** (як `input`) |
| `onFocus`, `onBlur` | не спливають | спливають |
| `onScroll` | — | не спливає |
| крізь портал | — | спливає за деревом **React** |

## 3. Два види полів

**Некероване** — значення зберігає DOM. Читаємо, коли треба:

```jsx
const Form = () => {
  const submit = (event) => {
    event.preventDefault();
    console.log(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <form onSubmit={submit}>
      <input name="email" defaultValue="ann@" />
      <select name="size" defaultValue="m">
        <option>s</option>
        <option>m</option>
      </select>
      <input type="checkbox" name="news" defaultChecked />
      <button>send</button>
    </form>
  );
};
await render(<Form />);
await type("ann@tea.com", "input[name=email]");
await click("send");
```

```text
{ email: "ann@tea.com", size: "m", news: "on" }
```

**Кероване** — значення диктує React. Без `onChange` поле «замерзне»:

```jsx
const Phone = () => {
  const [digits, setDigits] = useState("");
  const change = (event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 10));
  return <input value={digits} onChange={change} />;
};
await render(<Phone />);
await type("+38 (050) 123");
console.log($("input").value);
await render(<input value="fixed" readOnly />);
await type("other");
console.log($("input").value);
```

```text
38050123
fixed
```

| Потрібно | Вид |
|---|---|
| прочитати під час надсилання | некероване |
| перевірка після надсилання | некероване |
| відповідь на **кожну** літеру: пошук, лічильник, маска | кероване |
| поля залежать одне від одного | кероване |
| файл | лише некероване |

**Не перемикайте.** `value={undefined}` — некероване; згодом рядок — кероване, і React попередить. Порожнє — це `""`.

```jsx
await render(<input value={undefined} onChange={() => {}} />);
await render(<input value="now" onChange={() => {}} />);
```

```text
error: A component is changing an uncontrolled input to be controlled. This is likely caused by the value changing from undefined to a defined value, which should not happen. Decide between using a controlled or uncontrolled input element for the lifetime of the component. More info: https://react.dev/link/controlled-components
```

## 4. Усі види полів

| Поле | Кероване | `event.target` |
|---|---|---|
| текст, `<textarea>` | `value` | `.value` |
| прапорець | `checked` | `.checked` |
| перемикачі | `checked={size === "m"}` | `.value` |
| `<select>` | `value` на `<select>` | `.value` |
| кілька значень | `multiple value={[…]}` | `.selectedOptions` |
| число | `value` | `.valueAsNumber`, може бути `NaN` |
| файл | — | `.files` |

У `<textarea>` і `<select>` значення — в атрибуті, а не в дітях чи `selected`.

Одна функція на багато полів:

```jsx
const App = () => {
  const [form, setForm] = useState({ name: "", agree: false });
  const change = ({ target }) =>
    setForm((old) => ({ ...old, [target.name]: target.type === "checkbox" ? target.checked : target.value }));
  return (
    <>
      <input name="name" value={form.name} onChange={change} />
      <input type="checkbox" name="agree" checked={form.agree} onChange={change} />
      <output>{JSON.stringify(form)}</output>
    </>
  );
};
await render(<App />);
await type("Ann");
$("[type=checkbox]").click();
await settle();
console.log($("output").textContent);
```

```text
{"name":"Ann","agree":true}
```

## 5. Перевірка

Три шари, від дешевого до обов'язкового:

1. **Браузер**: `required`, `type="email"`, `minLength`, `pattern`. Безкоштовно, з перекладом і доступністю.
2. **Свій код** — для правил між полями. Показуйте помилку, коли поле **покинули**, а не на першій літері.
3. **Сервер** — завжди. Клієнтську перевірку можна обійти.

```jsx
const rules = {
  email: (value) => (value.includes("@") ? "" : "need an @"),
  password: (value) => (value.length >= 8 ? "" : "8 characters or more"),
};
const Field = ({ name }) => {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const error = rules[name](value);
  return (
    <>
      <input
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => setTouched(true)}
        aria-invalid={touched && error !== ""}
      />
      <em>{touched && error}</em>
    </>
  );
};
await render(<Field name="email" />);
const field = $("input");
field.focus();
await type("ann");
console.log("typing:", JSON.stringify($("em").textContent));
field.blur();
await settle();
console.log("left:  ", JSON.stringify($("em").textContent));
await type("ann@tea");
console.log("fixed: ", JSON.stringify($("em").textContent));
```

```text
typing: ""
left:   "need an @"
fixed:  ""
```

`error` — обчислене, у стані лише `value` і `touched`.

Для великих форм — React Hook Form; для опису правил, спільних із сервером, — Zod.

## 6. Надсилання

Сучасний шлях — `action`: React сам скасує перезавантаження, дасть `FormData`, веде очікування й помилки.

```jsx
const Form = () => {
  const [state, action, isPending] = useActionState(async (previous, data) => {
    await sleep(80);
    return data.get("name") ? { message: `hi, ${data.get("name")}` } : { message: "name?" };
  }, {});
  return (
    <form action={action}>
      <input name="name" />
      <button disabled={isPending}>send</button>
      <output>{state.message}</output>
    </form>
  );
};
await render(<Form />);
await type("Ann");
await click("send");
console.log("disabled:", $("button").disabled);
await sleep(150);
console.log($("output").textContent);
```

```text
disabled: true
hi, Ann
```

Подробиці й пастки (поля скидаються, черга дій) — [15-useActionState.md](hooks/15-useActionState.md).

Обробник вішайте на **форму**, а не на кнопку: `Enter` у полі теж надсилає.

## 7. Клавіатура, вказівник, файли

```jsx
const Upload = () => {
  const [names, setNames] = useState([]);
  const take = (files) => setNames([...files].map((file) => `${file.name} ${file.size}B`));
  return (
    <label
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => (event.preventDefault(), take(event.dataTransfer.files))}
    >
      <input type="file" multiple onChange={(event) => take(event.target.files)} />
      <output>{names.join()}</output>
    </label>
  );
};
await render(<Upload />);
const data = new DataTransfer();
data.items.add(new File(["hello"], "a.txt"));
$("label").dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: data }));
await settle();
console.log($("output").textContent);

const Keys = () => (
  <input
    onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && console.log("send")}
  />
);
await render(<Keys />);
$("input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
```

```text
a.txt 5B
send
```

- Без `preventDefault` у `onDragOver` скинути файл не вдасться.
- `isComposing` — людина ще складає ієрогліф: `Enter` тут не «надіслати».
- `onPointer…` охоплює мишу, палець і перо разом.
- Відгук на натискання й наведення — CSS (`:hover`, `:active`), а не стан.

## Кілька способів зрозуміти

**1. Як зошит і вчитель.** Некероване: учень пише сам, учитель забирає зошит наприкінці. Кероване: учень диктує, пише вчитель — і може не записати.

**2. Як дзеркало.** У керованому полі ви бачите не те, що натиснули, а **стан**, що відбився назад.

### Ключовий приклад: форма реєстрації — трьома способами

```jsx
let renders = 0;
const check = async (App) => {
  renders = 0;
  await render(<App key={App.name} />);
  for (const [name, value] of [
    ["name", "Ann"],
    ["email", "a"],
    ["email", "a@b"],
  ])
    await type(value, `input[name=${name}]`);
  await click("send");
  await sleep(40);
  console.log(App.name.padEnd(12), "sent:", $("output").textContent, "| renders:", renders);
};
const names = ["name", "email"];

const Controlled = () => {
  renders++;
  const [values, setValues] = useState({ name: "", email: "" });
  const [sent, setSent] = useState("");
  const submit = (event) => {
    event.preventDefault();
    setSent(JSON.stringify(values));
  };
  return (
    <form onSubmit={submit}>
      {names.map((name) => (
        <input
          key={name}
          name={name}
          value={values[name]}
          onChange={(event) => setValues({ ...values, [name]: event.target.value })}
        />
      ))}
      <button>send</button>
      <output>{sent}</output>
    </form>
  );
};
await check(Controlled);

const Uncontrolled = () => {
  renders++;
  const [sent, setSent] = useState("");
  const submit = (event) => {
    event.preventDefault();
    setSent(JSON.stringify(Object.fromEntries(new FormData(event.target))));
  };
  return (
    <form onSubmit={submit}>
      {names.map((name) => (
        <input key={name} name={name} />
      ))}
      <button>send</button>
      <output>{sent}</output>
    </form>
  );
};
await check(Uncontrolled);

const Action = () => {
  renders++;
  const [sent, action] = useActionState((previous, data) => JSON.stringify(Object.fromEntries(data)), "");
  return (
    <form action={action}>
      {names.map((name) => (
        <input key={name} name={name} />
      ))}
      <button>send</button>
      <output>{sent}</output>
    </form>
  );
};
await check(Action);
```

```text
Controlled   sent: {"name":"Ann","email":"a@b"} | renders: 5
Uncontrolled sent: {"name":"Ann","email":"a@b"} | renders: 2
Action       sent: {"name":"Ann","email":"a@b"} | renders: 3
```

- **Кероване** ✓ — рендер на кожну літеру; виправдано, коли на літеру треба відповісти.
- **Некероване** ✓ — рендер лише за надсиланням.
- **Дія** ✓ — те саме без `preventDefault`, з готовим очікуванням.

**Урок:** починайте з некерованої форми. Робіть поле керованим, коли з'явиться причина.

### Передбачте

1. `onClick={() => save}` — що станеться? 2. `<input value="x" />` без `onChange`. 3. Кнопка без `type` усередині форми.

*Міркування:* 1 — нічого: функцію повернуто, а не викликано. 2 — попередження, редагувати не можна. 3 — вона `submit` і надішле форму.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `onClick={save()}` | виклик у рендері | `onClick={save}` |
| `value` без `onChange` | поле не змінюється | `defaultValue` або обробник |
| `value={undefined}` → рядок | попередження | `?? ""` |
| `Number(value)` на кожну літеру | не ввести `1.` | рядок у стані, число — під час вжитку |
| `<div onClick>` | немає клавіатури | `<button type="button">` |
| обробник на кнопці замість форми | `Enter` не працює | `onSubmit` / `action` |
| тільки клієнтська перевірка | обходять | і сервер |

## Шпаргалка

```jsx
<form action={formAction}>  <input name="email" type="email" required defaultValue="" />
кероване:    value={x}  onChange={(e) => setX(e.target.value)}     checked + e.target.checked
некероване:  defaultValue / defaultChecked,  new FormData(form)
preventDefault — дія браузера;   stopPropagation — батьки
onChange = кожна літера;   onBlur — час показати помилку
```

## Задачі для закріплення

### Рівень 1. Події

**1.** Порядок виклику.

```jsx
const l = [];
const A = () => (
  <div onClickCapture={() => l.push("cap")} onClick={() => l.push("div")}>
    <button onClick={() => l.push("btn")}>go</button>
  </div>
);
await render(<A />);
await click("go");
console.log(l);
```

**2.** Передайте `id` і подію.

```jsx
const A = ({ on }) => <button onClick={(e) => on(7, e.type)}>go</button>;
await render(<A on={(...a) => console.log(a)} />);
await click("go");
```

**3.** Посилання, що не переходить.

```jsx
const A = () => (
  <a
    href="#x"
    onClick={(e) => {
      e.preventDefault();
      console.log(e.defaultPrevented);
    }}
  >
    go
  </a>
);
await render(<A />);
await click("go");
console.log(JSON.stringify(location.hash));
```

**4.** Чи спливає крізь портал?

```jsx
const A = () => (
  <div onClick={() => console.log("div heard")}>{createPortal(<button id="p">x</button>, document.body)}</div>
);
await render(<A />);
document.querySelector("#p").click();
```

**5.** `currentTarget` і `target`.

```jsx
const A = () => (
  <button onClick={(e) => console.log(e.target.localName, e.currentTarget.localName)}>
    <b>x</b>
  </button>
);
await render(<A />);
$("b").click();
```

### Рівень 2. Поля

**6.** Лічильник символів із межею.

```jsx
const A = () => {
  const [t, set] = useState("");
  return (
    <>
      <textarea value={t} onChange={(e) => set(e.target.value.slice(0, 5))} />
      <output>{5 - t.length}</output>
    </>
  );
};
await render(<A />);
await type("abcdefgh");
console.log($("textarea").value, $("output").textContent);
```

**7.** Залежні списки: країна → місто; місто скидається.

```jsx
const c = { ua: ["kyiv", "lviv"], pl: ["krakow"] };
const A = () => {
  const [s, set] = useState({ k: "ua", t: "lviv" });
  return (
    <>
      <select value={s.k} onChange={(e) => set({ k: e.target.value, t: c[e.target.value][0] })}>
        {Object.keys(c).map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <output>{s.t}</output>
    </>
  );
};
await render(<A />);
await type("pl");
console.log($("output").textContent);
```

**8.** Сума: поле числа, яке можна стерти.

```jsx
const A = () => {
  const [v, set] = useState("2");
  const n = Number(v);
  return (
    <>
      <input value={v} onChange={(e) => set(e.target.value)} />
      <output>{v === "" || Number.isNaN(n) ? "-" : n * 10}</output>
    </>
  );
};
await render(<A />);
const out = [];
for (const v of ["", "1.", "1.5"]) {
  await type(v);
  out.push($("output").textContent);
}
console.log(out);
```

**9.** Група перемикачів.

```jsx
const A = () => {
  const [v, set] = useState("s");
  return (
    <>
      {["s", "m"].map((x) => (
        <label key={x}>
          <input type="radio" name="z" checked={v === x} onChange={() => set(x)} />
          {x}
        </label>
      ))}
      <output>{v}</output>
    </>
  );
};
await render(<A />);
await click("m");
console.log($("output").textContent);
```

**10.** Очистіть некеровану форму після успіху.

```jsx
const A = () => (
  <form
    onSubmit={(e) => {
      e.preventDefault();
      e.currentTarget.reset();
    }}
  >
    <input name="a" defaultValue="x" />
    <button>go</button>
  </form>
);
await render(<A />);
await type("changed");
await click("go");
console.log($("input").value);
```

### Рівень 3. Міркування

**11.** Форма на 60 полів гальмує під час введення. Що робити?

**12.** Чому не варто блокувати кнопку «Надіслати», доки форма хибна?

**13.** Автозаповнення не працює. Що перевірити?

**14.** `onChange` викликає запит на кожну літеру. Виправлення?

### Відповіді

1. `["cap", "btn", "div"]`

2. `[7, "click"]`

3. Результат:

   ```text
   true
   ""
   ```

4. `div heard`

   Так, за деревом React, хоча в DOM кнопка поза `div`.

5. `b button`

6. `abcde 0`

7. `krakow`

8. `["-", "10", "15"]`

9. `m`

10. `x`

   `reset()` повертає `defaultValue`. З `action` це робиться саме.

11. Некеровані поля (або React Hook Form, що стоїть на них): введення не рендерить форму. Якщо кероване потрібне — стан у кожному полі окремо.

12. Людина не дізнається, що не так. Дозвольте натиснути, покажіть помилки й переведіть фокус на перше хибне поле. Блокувати варто лише на час надсилання.

13. Атрибути `name` і `autoComplete="email"`, `"current-password"`, справжній `<form>`; і чи поле не перестворюється щорендеру.

14. Затримка й скасування попереднього запиту або бібліотека запитів; для важкого списку — ще й [`useDeferredValue`](hooks/13-useDeferredValue.md).
