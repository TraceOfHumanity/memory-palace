# `useImperativeHandle`: що побачить той, хто взяв `ref`

Батько взяв `ref` на ваше поле й отримав **увесь** DOM-вузол: може змінити стиль, видалити, прочитати що завгодно. Або взяв `ref` на програвач, де вузлів три, — котрий давати? `useImperativeHandle` дозволяє віддати **свій об'єкт**: рівно ті команди, які ви підтримуєте.

```js
useImperativeHandle(ref, () => ({ focus, clear }), []);
```

Пов'язані нотатки: [04-useRef.md](04-useRef.md), [06-useLayoutEffect.md](06-useLayoutEffect.md), [17-useId.md](17-useId.md).

## 1. Своя ручка

```jsx
const SearchField = ({ ref }) => {
  const [value, setValue] = useState("");
  const input = useRef(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => input.current.focus(),
      clear: () => {
        setValue("");
        input.current.focus();
      },
    }),
    [],
  );
  return <input ref={input} value={value} onChange={(event) => setValue(event.target.value)} />;
};
const App = () => {
  const field = useRef(null);
  const reset = () => {
    console.log(Object.keys(field.current), "style" in field.current);
    field.current.clear();
  };
  return (
    <>
      <SearchField ref={field} />
      <button onClick={reset}>reset</button>
    </>
  );
};
await render(<App />);
await type("tea");
await click("reset");
console.log(JSON.stringify($("input").value), document.activeElement === $("input"));
```

```text
["focus", "clear"] false
"" true
```

Два `ref`: **внутрішній** (`input`) — на вузол, **зовнішній** — від батька. У React 19 `ref` приходить звичайним пропсом; `forwardRef` потрібен лише для старих версій.

## 2. Спершу — пропси

Команда доречна, коли це справді **дія**, а не стан:

| Команда (ручка) | Стан (пропс) |
|---|---|
| поставити курсор, виділити текст | `value`, `disabled` |
| прокрутити до повідомлення | відкрите вікно: `isOpen` |
| програти, перемотати | гучність: `volume` |
| запустити анімацію «помилка» | є помилка: `error` |

Ознака зайвої ручки: `open()` і `close()`. Це стан — керуйте пропсом:

```jsx
const Dialog = ({ isOpen, children }) => {
  const dialog = useRef(null);
  useEffect(() => {
    if (!isOpen) return;
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, [isOpen]);
  return <dialog ref={dialog}>{children}</dialog>;
};
const App = () => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>open</button>
      <Dialog isOpen={isOpen}>hello</Dialog>
    </>
  );
};
await render(<App />);
console.log($("dialog").open);
await click("open");
console.log($("dialog").open);
```

```text
false
true
```

## 3. Коли створюється

Перед ефектами розкладки батька — тож у них ручка вже є. Із залежностями — перестворюється, коли вони змінилися:

```jsx
const Child = ({ ref, step }) => {
  useImperativeHandle(ref, () => ({ step }), [step]);
  return null;
};
const handles = new Set();
const Parent = ({ step, tick }) => {
  const child = useRef(null);
  useLayoutEffect(() => {
    handles.add(child.current);
    console.log("step in the handle:", child.current.step);
  });
  return <Child ref={child} step={step} />;
};
await render(<Parent step={1} tick={1} />);
await render(<Parent step={1} tick={2} />);
await render(<Parent step={2} tick={3} />);
console.log("handles made:", handles.size);
await unmount();
```

```text
step in the handle: 1
step in the handle: 1
step in the handle: 2
handles made: 2
```

Без масиву — новий об'єкт щорендеру. Забули залежність — застаріле значення, як в ефекті.

Після закриття дитини `ref.current` стає `null`.

## 4. Кілька вузлів — одна ручка

```jsx
const Post = ({ ref }) => {
  const list = useRef(null);
  const input = useRef(null);
  useImperativeHandle(
    ref,
    () => ({
      reply() {
        list.current.scrollTop = list.current.scrollHeight;
        input.current.focus();
      },
    }),
    [],
  );
  return (
    <>
      <div ref={list} style={{ height: 40, overflow: "auto" }}>
        <div style={{ height: 300 }}>comments</div>
      </div>
      <input ref={input} />
    </>
  );
};
const App = () => {
  const post = useRef(null);
  return (
    <>
      <button onClick={() => post.current.reply()}>reply</button>
      <Post ref={post} />
    </>
  );
};
await render(<App />);
await click("reply");
console.log("scrolled:", $("div").scrollTop, "| focused:", document.activeElement === $("input"));
```

```text
scrolled: 260 | focused: true
```

Батько не знає про будову `Post`. Завтра список замінять — `reply()` лишиться.

## 5. Без хука

Коли назовні треба віддати **сам вузол**, хук зайвий: `<input ref={ref} />`. Коли вузол потрібен і вам, і батькові — функція-`ref`, що заповнює обидва:

```jsx
const Field = ({ ref }) => {
  const own = useRef(null);
  const both = useCallback(
    (node) => {
      own.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );
  useEffect(() => console.log("inside:", own.current.tagName), []);
  return <input ref={both} />;
};
const App = () => {
  const field = useRef(null);
  useEffect(() => console.log("outside:", field.current.tagName), []);
  return <Field ref={field} />;
};
await render(<App />);
```

```text
inside: INPUT
outside: INPUT
```

## Кілька способів зрозуміти

**1. Як пульт.** Телевізор складний, а назовні — п'ять кнопок. Нутрощі можна замінити, пульт лишиться.

**2. Як публічні методи класу.** Усе приватне, крім перелічених.

### Ключовий приклад: «труснути поле, якщо пароль хибний» — трьома способами

```jsx
let shakes = 0;
const shake = () => {
  shakes++;
};
const check = async (App) => {
  shakes = 0;
  await render(<App key={App.name} />);
  await click("try");
  await click("try");
  console.log(App.name.padEnd(8), "two failures, shakes:", shakes);
};

const FlagField = ({ wrong }) => {
  useEffect(() => {
    if (wrong) shake();
  }, [wrong]);
  return <input />;
};
const Flag = () => {
  const [wrong, setWrong] = useState(false);
  return (
    <>
      <FlagField wrong={wrong} />
      <button onClick={() => setWrong(true)}>try</button>
    </>
  );
};
await check(Flag);

const CountField = ({ failures }) => {
  useEffect(() => {
    if (failures > 0) shake();
  }, [failures]);
  return <input />;
};
const Counter = () => {
  const [failures, setFailures] = useState(0);
  return (
    <>
      <CountField failures={failures} />
      <button onClick={() => setFailures((n) => n + 1)}>try</button>
    </>
  );
};
await check(Counter);

const HandleField = ({ ref }) => {
  useImperativeHandle(ref, () => ({ shake }), []);
  return <input />;
};
const Handle = () => {
  const field = useRef(null);
  return (
    <>
      <HandleField ref={field} />
      <button onClick={() => field.current.shake()}>try</button>
    </>
  );
};
await check(Handle);
```

```text
Flag     two failures, shakes: 1
Counter  two failures, shakes: 2
Handle   two failures, shakes: 2
```

- **Прапорець** — друга невдача нічого не змінила: `true` лишилося `true`.
- **Лічильник** ✓ — працює, але стан вигаданий лише для того, щоб щось «сталося».
- **Ручка** ✓ — подія лишилася подією.

**Урок:** «покажи **що є**» — пропс. «Зроби **зараз**» — ручка.

### Передбачте

1. Батько не передав `ref`. Чи впаде дитина? 2. Чи викликає зміна ручки рендер батька? 3. Чи можна читати `ref.current` під час рендеру батька?

*Міркування:* 1 — ні. 2 — ні. 3 — ні: у перший раз там `null`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| ручка замість пропса (`open`, `setValue`) | дві правди про стан | пропс |
| немає залежності | застаріле значення | перелічити |
| виклик у рендері батька | `null` | обробник, ефект |
| ручка на пів сотні методів | зв'язаність | дві-три дії |
| `forwardRef` у новому коді | зайва обгортка | `ref` як пропс |

## Шпаргалка

```js
const Field = ({ ref }) => {
  const input = useRef(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current.focus() }), []);
  return <input ref={input} />;
};
дія → ручка;   стан → пропс;   просто вузол → <input ref={ref} />
```

## Задачі для закріплення

### Рівень 1

**1.** Ручка лічильника з `reset`.

```jsx
const C = ({ ref }) => {
  const [n, set] = useState(0);
  useImperativeHandle(ref, () => ({ reset: () => set(0) }), []);
  return <button onClick={() => set(n + 1)}>{`n${n}`}</button>;
};
const A = () => {
  const c = useRef(null);
  return (
    <>
      <C ref={c} />
      <button onClick={() => c.current.reset()}>reset</button>
    </>
  );
};
await render(<A />);
await click("n0");
await click("reset");
console.log($("button").textContent);
```

**2.** Що в `ref.current` без хука, якщо дитина не передала `ref` далі?

```jsx
const C = ({ ref }) => null;
const A = () => {
  const c = useRef("start");
  useEffect(() => {
    console.log(c.current);
  }, []);
  return <C ref={c} />;
};
await render(<A />);
```

**3.** Застаріла ручка: знайдіть причину.

```jsx
const C = ({ ref, x }) => {
  useImperativeHandle(ref, () => ({ get: () => x }), []);
  return null;
};
const A = ({ x }) => {
  const c = useRef(null);
  useEffect(() => {
    console.log(c.current.get());
  });
  return <C ref={c} x={x} />;
};
await render(<A x={1} />);
await render(<A x={2} />);
```

**4.** Дія чи стан: `scrollToTop`, `setTheme`, `select`, `hide`, `play`?

### Рівень 2

**5.** Ручка, що працює і як функція-`ref`.

```jsx
const C = ({ ref }) => {
  useImperativeHandle(ref, () => ({ hi: "there" }), []);
  return null;
};
await render(
  <C
    ref={(h) => {
      if (h) console.log(h.hi);
    }}
  />,
);
```

**6.** Форма: перевірити всі поля й перейти до першого хибного.

```jsx
const F = ({ ref, ok }) => {
  const i = useRef(null);
  useImperativeHandle(ref, () => ({ ok, focus: () => i.current.focus() }), [ok]);
  return <input ref={i} data-ok={ok} />;
};
const A = () => {
  const fs = useRef([]);
  const go = () => fs.current.find((f) => !f.ok)?.focus();
  return (
    <>
      {[true, false, false].map((ok, i) => (
        <F
          key={i}
          ok={ok}
          ref={(h) => {
            fs.current[i] = h;
          }}
        />
      ))}
      <button onClick={go}>check</button>
    </>
  );
};
await render(<A />);
await click("check");
console.log([...document.querySelectorAll("main input")].indexOf(document.activeElement));
```

**7.** Чому викликати `ref.current.play()` в обробнику, а не в ефекті, що стежить за станом?

**8.** Прокрутити чат униз після нового повідомлення: ручка чи ефект усередині чату?

### Відповіді

1. `n0`

   Чи варто? Простіше підняти стан або змінити `key`.

2. `start`

3. Результат:

   ```text
   1
   1
   ```

   Порожній масив: ручка з першого рендеру. Потрібно `[x]`.

4. Дії: `scrollToTop`, `select`, `play`. Стан: тема, видимість.

5. `there`

6. `1`

7. Це відповідь на дію людини. Деякі браузерні дозволи (звук, повний екран, копіювання) діють лише в обробнику.

8. Якщо чат завжди має це робити — ефект усередині. Якщо вирішує батько («перейти до непрочитаного») — ручка.
