# `useRef`: пам'ять, яка мовчить

Таймер запустили — номер треба десь зберегти, щоб потім зупинити. У стан? Тоді кожен запуск перемалює екран, хоча на екрані нічого не змінилося. У змінну? Вона зникне. `useRef` дає третє: **коробку, яка живе між рендерами й нікого не сповіщає**.

```js
const box = useRef(0);
box.current = 5;
```

Друге її застосування — дістати справжній DOM-елемент: `<input ref={box} />`.

Пов'язані нотатки: [02-useState.md](02-useState.md), [05-useEffect.md](05-useEffect.md), [18-useImperativeHandle.md](18-useImperativeHandle.md).

## 1. Три види пам'яті

```jsx
let shared = 0;
const App = () => {
  let local = 0;
  const box = useRef(0);
  const [state, setState] = useState(0);
  const go = () => {
    local++;
    box.current++;
    shared++;
  };
  return (
    <>
      <output>{`local ${local}, ref ${box.current}, state ${state}`}</output>
      <button onClick={go}>quiet</button>
      <button onClick={() => setState(state + 1)}>state</button>
    </>
  );
};
await render(<App />);
await click("quiet");
await click("quiet");
console.log($("output").textContent);
await click("state");
console.log($("output").textContent, "| shared", shared);
```

```text
local 0, ref 0, state 0
local 0, ref 2, state 1 | shared 2
```

Два тихі кліки не змінили екрана. Коли прийшов рендер з **іншої причини**, коробка показала `2`, а локальна змінна почала спочатку.

| | звичайна змінна | `useRef` | `useState` | змінна модуля |
|---|---|---|---|---|
| переживає рендер | ні | так | так | так |
| перемальовує | ні | ні | **так** | ні |
| своя в кожного екземпляра | так | так | так | **ні, спільна** |
| значення відразу після запису | нове | нове | старе (знімок) | нове |

`useRef(x)` — це майже `useState({ current: x })[0]`: той самий об'єкт щоразу.

## 2. Що кладуть у коробку

**Номери й ресурси**, про які екран не знає: таймери, `AbortController`, екземпляр карти.

```jsx
const Search = () => {
  const [query, setQuery] = useState("");
  const timer = useRef(null);
  const change = ({ target }) => {
    setQuery(target.value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => console.log("search:", target.value), 120);
  };
  return <input value={query} onChange={change} />;
};
await render(<Search />);
for (const value of ["t", "te", "tea"]) await type(value);
await sleep(200);
```

```text
search: tea
```

**Останнє значення** для асинхронного коду. Знімок пам'ятає минуле, коробка — теперішнє:

```jsx
const Chat = () => {
  const [draft, setDraft] = useState("");
  const latest = useRef("");
  useEffect(() => {
    latest.current = draft;
  });
  const later = () => setTimeout(() => console.log({ snapshot: draft, latest: latest.current }), 100);
  return (
    <>
      <input value={draft} onChange={(event) => setDraft(event.target.value)} />
      <button onClick={later}>later</button>
    </>
  );
};
await render(<Chat />);
await type("hel");
await click("later");
await type("hello");
await sleep(150);
```

```text
{ snapshot: "hel", latest: "hello" }
```

Питайте себе, чого хоче користувач: «надіслати те, що **було**» — знімок; «зберегти те, що **є**» — коробка.

## 3. Не читати й не писати під час рендеру

Рендер має залежати лише від пропсів і стану. Коробка може змінитися будь-коли, і React про це не дізнається:

```jsx
const App = () => {
  const renders = useRef(0);
  renders.current++;
  const [, force] = useState(0);
  return <button onClick={() => force((n) => n + 1)}>{`r${renders.current}`}</button>;
};
await render(
  <StrictMode>
    <App />
  </StrictMode>,
);
console.log("after the first showing:", text());
```

```text
after the first showing: r2
```

Показ перший, а рахунок уже `2`. Пишіть у коробку в **обробниках** та **ефектах**.

Виняток — одноразове ледаче створення. Воно безпечне, бо результат завжди той самий:

```jsx
let created = 0;
class Player {
  constructor() {
    created++;
  }
}
const Eager = () => {
  const player = useRef(new Player());
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`n${n}`}</button>;
};
const Lazy = () => {
  const player = useRef(null);
  if (player.current === null) player.current = new Player();
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`n${n}`}</button>;
};
for (const App of [Eager, Lazy]) {
  created = 0;
  await render(<App />);
  await click("n0");
  await click("n1");
  console.log(App.name, "created", created);
}
```

```text
Eager created 3
Lazy created 1
```

У `useRef` немає ледачої форми, як у `useState(() => …)`.

## 4. Доступ до DOM

React керує DOM сам, але фокус, прокрутка, вимірювання, відео — **команди**, а не вигляд. Для них потрібен вузол:

```jsx
const Form = () => {
  const input = useRef(null);
  console.log("render:", input.current);
  useEffect(() => console.log("effect:", input.current), []);
  return (
    <>
      <input ref={input} defaultValue="hello" />
      <button onClick={() => (input.current.focus(), input.current.select())}>edit</button>
    </>
  );
};
await render(<Form />);
await click("edit");
console.log(document.activeElement === $("input"), getSelection().toString());
await unmount();
```

```text
render: null
effect: <input>
true hello
```

React записує вузол під час **фіксації** — перед `useLayoutEffect` — і повертає `null`, коли вузол зникає.

**Межа:** не змінюйте вузлів, якими керує React: видалений вручну елемент він потім не знайде. Безпечно — фокус, прокрутка, вимір, порожній `<div>` для сторонньої бібліотеки.

## 5. Функція замість коробки

У `ref` можна передати **функцію**. React викличе її з вузлом, а повернуту функцію — під час прибирання:

```jsx
const Box = ({ show }) => {
  const attach = useCallback((node) => {
    console.log("attached", node.textContent);
    return () => console.log("detached");
  }, []);
  return show && <p ref={attach}>hi</p>;
};
await render(<Box show />);
await render(<Box show />);
await render(<Box show={false} />);
```

```text
attached hi
detached
```

Це найточніший момент «вузол з'явився», навіть коли він з'являється **пізніше** за сам компонент — чого `useEffect(…, [])` не помітить. Без `useCallback` функція щоразу нова, і React відчіплював би й чіпляв її на кожен рендер.

Для **списку** вузлів одна коробка з `Map`:

```jsx
const List = ({ names }) => {
  const nodes = useRef(new Map());
  const keep = (name) => (node) => {
    nodes.current.set(name, node);
    return () => nodes.current.delete(name);
  };
  return (
    <>
      {names.map((name) => (
        <li key={name} ref={keep(name)}>
          {name}
        </li>
      ))}
      <button
        onClick={() => console.log([...nodes.current].map(([name, node]) => `${name}=${node.textContent}`))}
      >
        show
      </button>
    </>
  );
};
await render(<List names={["a", "b", "c"]} />);
await render(<List names={["a", "c"]} />);
await click("show");
```

```text
["a=a", "c=c"]
```

## 6. `ref` як пропс

З React 19 `ref` — звичайний пропс. `forwardRef` потрібен лише старому коду:

```jsx
const Field = ({ label, ref }) => (
  <label>
    {label}
    <input ref={ref} />
  </label>
);
const App = () => {
  const name = useRef(null);
  return (
    <>
      <Field label="Name" ref={name} />
      <button onClick={() => name.current.focus()}>focus</button>
    </>
  );
};
await render(<App />);
await click("focus");
console.log(document.activeElement.tagName);
```

```text
INPUT
```

Віддаючи вузол, ви відкриваєте **все** нутро. Щоб дати лише кілька команд — [`useImperativeHandle`](18-useImperativeHandle.md).

Коробку на **групу** сусідів без зайвого `<div>` дає `<Fragment ref={…}>`:

```jsx
const App = () => {
  const group = useRef(null);
  return (
    <>
      <Fragment ref={group}>
        <input id="first" />
        <input id="second" />
      </Fragment>
      <button onClick={() => group.current.focusLast()}>last</button>
    </>
  );
};
await render(<App />);
await click("last");
console.log(document.activeElement.id);
```

```text
second
```

## 7. `flushSync`: прокрутити до щойно доданого

Після `setItems` нового рядка в DOM ще немає. Коли він потрібен відразу:

```jsx
const Chat = () => {
  const [items, setItems] = useState(["a"]);
  const list = useRef(null);
  const add = (instant) => () => {
    const push = () => setItems((old) => [...old, `m${old.length}`]);
    if (instant) flushSync(push);
    else push();
    console.log(instant ? "flushSync:" : "plain:", list.current.lastElementChild.textContent);
  };
  return (
    <>
      <ul ref={list}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <button onClick={add(false)}>plain</button>
      <button onClick={add(true)}>instant</button>
    </>
  );
};
await render(<Chat />);
await click("plain");
await click("instant");
```

```text
plain: a
flushSync: m2
```

Простий варіант побачив передостанній рядок. Інший шлях — прокручувати в `useLayoutEffect` із залежністю `items.length`.

## Кілька способів зрозуміти

**1. Як кишеня.** Стан — табло на стіні: зміните — усі озирнуться. Коробка — кишеня: поклали ключі, і ніхто не помітив.

**2. Як `this.field` у класі.** Екземпляр один, поля живуть із ним, запис у поле рендеру не викликає.

**3. Як вікно крізь знімки.** Рендери — фотографії. `ref.current` — вікно: дивишся завжди на теперішнє.

### Ключовий приклад: секундомір — трьома способами

```jsx
const play = async (App) => {
  await render(<App key={App.name} />);
  await click("start");
  await click("start");
  await sleep(100);
  await click("stop");
  const frozen = $("output").textContent;
  await sleep(100);
  console.log(App.name.padEnd(8), "stopped:", frozen === $("output").textContent);
};
const Buttons = ({ start, stop, children }) => (
  <>
    <output>{children}</output>
    <button onClick={start}>start</button>
    <button onClick={stop}>stop</button>
  </>
);

const Variable = () => {
  const [n, setN] = useState(0);
  let id;
  const start = () => {
    clearInterval(id);
    id = setInterval(() => setN((x) => x + 1), 10);
  };
  return (
    <Buttons start={start} stop={() => clearInterval(id)}>
      {n}
    </Buttons>
  );
};
await play(Variable);

const Ref = () => {
  const [n, setN] = useState(0);
  const id = useRef(null);
  const start = () => {
    clearInterval(id.current);
    id.current = setInterval(() => setN((x) => x + 1), 10);
  };
  return (
    <Buttons start={start} stop={() => clearInterval(id.current)}>
      {n}
    </Buttons>
  );
};
await play(Ref);

const Effect = () => {
  const [n, setN] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setN((x) => x + 1), 10);
    return () => clearInterval(id);
  }, [on]);
  return (
    <Buttons start={() => setOn(true)} stop={() => setOn(false)}>
      {n}
    </Buttons>
  );
};
await play(Effect);
```

```text
Variable stopped: false
Ref      stopped: true
Effect   stopped: true
```

- **Змінна** — номер губиться з наступним рендером, і таймер не зупинити.
- **Коробка** ✓ — працює; та якщо компонент зникне, таймер лишиться. Треба ще ефект-прибиральник.
- **Стан `on` та ефект** ✓ — «таймер іде» справді **видиме** (кнопка могла б змінити напис), а прибирання вбудоване.

**Урок:** коробка — для того, чого немає на екрані. Якщо поруч з'являється «а ще треба перемалювати» — це був стан.

### Передбачте

1. `box.current = 5` в обробнику. Скільки рендерів? 2. `useEffect(…, [box.current])` — чи спрацює після зміни? 3. Два екземпляри компонента — одна коробка чи дві?

*Міркування:* 1 — нуль. 2 — лише якщо рендер станеться з іншої причини; покладатися не можна. 3 — дві.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| показувати `ref.current` на екрані | застаріле | стан |
| `ref.current` у залежностях | ефект не помітить зміни | функція-`ref` або стан |
| читати вузол під час рендеру | `null` | обробник, ефект |
| `useRef(new Heavy())` | створюється щоразу | перевірка на `null` |
| змінна модуля замість коробки | спільна на всі екземпляри | `useRef` |
| `useRef()` у циклі | порушення правил | коробка з `Map` |
| правити DOM, яким керує React | помилки під час оновлення | стан або порожній контейнер |

## Шпаргалка

```js
const box = useRef(initial);   box.current   — тихий запис
видно на екрані → useState;   ні → useRef
писати: обробники, ефекти.   Рендер: лише ледаче створення
<input ref={box} />            вузол є після фіксації, null після зникнення
<p ref={(node) => { …; return () => … }} />   момент появи й зникнення
```

## Задачі для закріплення

### Рівень 1. Коробка

**1.** Що на екрані?

```jsx
const A = () => {
  const n = useRef(0);
  return <button onClick={() => n.current++}>go{n.current}</button>;
};
await render(<A />);
await click("go0");
await click("go0");
console.log(text());
```

**2.** Чи той самий об'єкт у кожному рендері?

```jsx
const seen = new Set();
const A = () => {
  seen.add(useRef(0));
  return null;
};
await render(<A />);
await render(<A />);
await render(<A />);
console.log(seen.size);
```

**3.** Стан чи коробка: номер таймера; текст поля; чи відкрите меню; попередня координата миші; екземпляр карти?

**4.** Що надрукує обробник: `setN(5); box.current = 5; console.log(n, box.current)`?

```jsx
const A = () => {
  const [n, setN] = useState(0);
  const box = useRef(0);
  return (
    <button
      onClick={() => {
        setN(5);
        box.current = 5;
        console.log(n, box.current);
      }}
    >
      go
    </button>
  );
};
await render(<A />);
await click("go");
```

**5.** Не дайте натиснути двічі, доки триває збереження.

```jsx
let saves = 0;
const A = () => {
  const busy = useRef(false);
  return (
    <button
      onClick={async () => {
        if (busy.current) return;
        busy.current = true;
        saves++;
        await sleep(10);
        busy.current = false;
      }}
    >
      save
    </button>
  );
};
await render(<A />);
$("button").click();
$("button").click();
console.log(saves);
```

**6.** Напишіть `usePrevious` через ефект.

```jsx
const usePrevious = (value) => {
  const box = useRef();
  useEffect(() => {
    box.current = value;
  }, [value]);
  return box.current;
};
const A = ({ x }) => <p>{`${usePrevious(x)} -> ${x}`}</p>;
await render(<A x={1} />);
await render(<A x={2} />);
console.log(text());
```

### Рівень 2. DOM

**7.** Фокус на перше порожнє поле.

```jsx
const A = () => {
  const form = useRef(null);
  return (
    <form ref={form}>
      <input defaultValue="x" />
      <input id="b" />
      <button
        type="button"
        onClick={() => [...form.current.elements].find((e) => e.tagName === "INPUT" && !e.value).focus()}
      >
        go
      </button>
    </form>
  );
};
await render(<A />);
await click("go");
console.log(document.activeElement.id);
```

**8.** Коли `ref.current` стане `null`?

```jsx
let box;
const A = ({ on }) => {
  box = useRef(null);
  return on ? <p ref={box}>x</p> : null;
};
await render(<A on />);
const had = box.current;
await render(<A on={false} />);
console.log(had, box.current);
```

**9.** Чи спрацює ефект, якщо вузол з'явився пізніше?

```jsx
const A = ({ ready }) => {
  const r = useRef(null);
  useEffect(() => console.log("effect", r.current), []);
  return ready ? <p ref={r} /> : <i>wait</i>;
};
await render(<A ready={false} />);
await render(<A ready />);
```

**10.** Те саме з функцією.

```jsx
const A = ({ ready }) =>
  ready ? (
    <p
      ref={(n) => {
        console.log("node", n);
      }}
    />
  ) : (
    <i>wait</i>
  );
await render(<A ready={false} />);
await render(<A ready />);
```

**11.** Виміряйте ширину елемента.

```jsx
const A = () => {
  const [w, setW] = useState(0);
  const measure = useCallback((n) => {
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width));
    o.observe(n);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={measure} style={{ width: 120 }}>
      {w}
    </div>
  );
};
await render(<A />);
await sleep(50);
console.log(text());
```

**12.** Прокрутіть до елемента за ключем.

```jsx
const A = () => {
  const nodes = useRef({});
  return (
    <div id="box" style={{ height: 50, overflow: "auto" }}>
      {["a", "b", "c"].map((k) => (
        <p
          key={k}
          ref={(n) => {
            nodes.current[k] = n;
          }}
          style={{ height: 100, margin: 0 }}
        >
          {k}
        </p>
      ))}
      <button onClick={() => nodes.current.c.scrollIntoView()}>go</button>
    </div>
  );
};
await render(<A />);
await click("go");
console.log($("#box").scrollTop);
```

**13.** Чому не можна зробити `ref.current.remove()`?

**14.** Що отримає `ref` на власному компоненті, який його не приймає?

```jsx
let box;
const Child = () => <p>hi</p>;
const A = () => {
  box = useRef(null);
  return <Child ref={box} />;
};
await render(<A />);
console.log(box.current);
```

### Рівень 3. Останнє й перше

**15.** Інтервал із завжди свіжим колбеком.

```jsx
const useInterval = (fn, ms) => {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    const id = setInterval(() => latest.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
};
let last;
const A = ({ x }) => {
  useInterval(() => {
    last = x;
  }, 10);
  return null;
};
await render(<A x={1} />);
await render(<A x={2} />);
await sleep(50);
console.log(last);
```

**16.** Скасуйте попередній запит.

```jsx
const A = () => {
  const c = useRef(null);
  const load = async (id, ms) => {
    c.current?.abort();
    const { signal } = (c.current = new AbortController());
    await sleep(ms);
    console.log(id, signal.aborted ? "cancelled" : "shown");
  };
  return (
    <button
      onClick={() => {
        load("old", 30);
        load("new", 10);
      }}
    >
      go
    </button>
  );
};
await render(<A />);
await click("go");
await sleep(60);
```

**17.** Пропустіть перший запуск ефекту.

```jsx
const useUpdate = (fn, deps) => {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    return fn();
  }, deps);
};
const A = ({ x }) => {
  useUpdate(() => console.log("changed to", x), [x]);
  return null;
};
await render(<A x={1} />);
await render(<A x={2} />);
```

**18.** Чому попередній хук зламається в суворому режимі?

```jsx
const useUpdate = (fn, deps) => {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    return fn();
  }, deps);
};
const A = ({ x }) => {
  useUpdate(() => console.log("changed to", x), [x]);
  return null;
};
await render(
  <StrictMode>
    <A x={1} />
  </StrictMode>,
);
```

**19.** Одноразове створення без `useRef`.

```jsx
let made = 0;
const A = () => {
  const [player] = useState(() => ({ id: ++made }));
  const [n, s] = useState(0);
  return <button onClick={() => s(n + 1)}>{`p${player.id}`}</button>;
};
await render(<A />);
await click("p1");
await click("p1");
console.log(made);
```

**20.** Об'єднайте дві `ref` на одному вузлі.

```jsx
const merge =
  (...refs) =>
  (node) => {
    const undo = refs.map((r) => {
      if (typeof r === "function") return r(node) ?? (() => r(null));
      r.current = node;
      return () => {
        r.current = null;
      };
    });
    return () => undo.forEach((f) => f());
  };
const box = { current: null };
await render(
  <p
    ref={merge(box, (n) => {
      console.log("fn", n);
      return () => console.log("bye");
    })}
  >
    x
  </p>,
);
console.log(box.current);
await unmount();
console.log(box.current);
```

**21.** Затримка кліку: одинарний чи подвійний?

```jsx
const A = () => {
  const t = useRef(null);
  const go = () => {
    if (t.current) {
      clearTimeout(t.current);
      t.current = null;
      console.log("double");
      return;
    }
    t.current = setTimeout(() => {
      t.current = null;
      console.log("single");
    }, 60);
  };
  return <button onClick={go}>x</button>;
};
await render(<A />);
$("button").click();
$("button").click();
await sleep(100);
$("button").click();
await sleep(100);
```

### Рівень 4. Міркування

**22.** Чому зміна коробки не перемальовує?

**23.** Кероване поле (`value`) чи коробка (`ref`)?

**24.** Чому `useRef` не можна замінити об'єктом `const box = { current: 0 }` у компоненті?

**25.** Коли ефект із `ref` краще переписати функцією-`ref`?

### Відповіді

1. `go0`

2. `1`

3. Коробка; стан; стан; коробка; коробка. Питання одне: чи залежить від цього екран.

4. `0 5`

5. `1`

   Стан `busy` тут запізнився б: обидва кліки бачать той самий знімок. Для вигляду кнопки (`disabled`) додайте ще й стан.

6. `1 -> 2`

   Читає коробку під час рендеру. Поширений прийом, але варіант зі станом ([02-useState.md](02-useState.md)) надійніший.

7. `b`

8. `<p> null`

9. `effect null`

   Ні: він спрацював раз, із `null`. Тут потрібна функція-`ref` або окремий компонент.

10. `node <p>`

11. `120`

12. `200`

13. React вважає, що вузол на місці. Коли він спробує прибрати його сам, отримає помилку DOM. Ховайте умовою в JSX.

14. `null`

   Нічого: `ref` — просто пропс, який `Child` не передав далі.

15. `2`

   Тепер для цього є [`useEffectEvent`](07-useEffectEvent.md).

16. Результат:

   ```text
   new shown
   old cancelled
   ```

17. `changed to 2`

18. `changed to 1`

   Ефект навмисно запускають двічі, а коробка зберігається. Зазвичай краще перенести дію в обробник, який змінив `x`.

19. `1`

   Якщо екземпляр ніколи не замінюють, `useState` з ледачим початком коротший.

20. Результат:

   ```text
   fn <p>
   <p>
   bye
   null
   ```

21. Результат:

   ```text
   double
   single
   ```

22. Це звичайне присвоєння полю звичайного об'єкта. React не стежить за об'єктом і нічого не дізнається.

23. Кероване — коли значення впливає на екран під час введення: перевірка, підказки, форматування. Коробка або `FormData` — коли значення потрібне лише під час надсилання.

24. Новий об'єкт щорендеру. А поза компонентом він спільний для всіх екземплярів і для всіх користувачів на сервері.

25. Коли дія прив'язана до **вузла**, а не до компонента: спостерігач за розміром, сторонній віджет, фокус під час появи. Вузол може з'являтися й зникати незалежно.
