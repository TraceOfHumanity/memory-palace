# `useLayoutEffect` і `useInsertionEffect`: до того, як побачить око

Підказка з'являється над кнопкою. Щоб поставити її точно, треба знати її **висоту**, а висота відома лише тоді, коли вона вже в DOM. Якщо виміряти в `useEffect`, користувач на мить побачить підказку не там. `useLayoutEffect` виконується **після зміни DOM, але до малювання**: виміряли, виправили, і око бачить лише готове.

Ціна — браузер чекає. Тому це виняток, а не звичайний вибір.

Пов'язані нотатки: [05-useEffect.md](05-useEffect.md), [04-useRef.md](04-useRef.md), [01-rules-of-hooks.md](01-rules-of-hooks.md).

## 1. Місце в черзі

```jsx
const App = ({ n }) => {
  const box = useRef(null);
  console.log("render");
  useInsertionEffect(() => console.log("insertion, ref:", box.current));
  useLayoutEffect(() => console.log("layout, ref:", box.current));
  useEffect(() => console.log("effect"));
  return <p ref={box}>{n}</p>;
};
await render(<App n={1} />);
```

```text
render
insertion, ref: null
layout, ref: <p>
effect
```

| Хук | Коли | Для чого |
|---|---|---|
| `useInsertionEffect` | поки змінюється DOM, `ref` ще не готові | вставити `<style>` |
| `useLayoutEffect` | DOM готовий, кадру ще немає | виміряти й поправити |
| `useEffect` | зазвичай після кадру | усе інше |

## 2. Чи встиг користувач побачити?

`requestAnimationFrame` спрацьовує безпосередньо перед малюванням кадру. Підгляньмо, що було на екрані:

```jsx
const Tooltip = () => {
  const [height, setHeight] = useState(0);
  const box = useRef(null);
  useLayoutEffect(() => {
    setHeight(box.current.offsetHeight);
  }, []);
  console.log("render", height);
  return (
    <div ref={box} style={{ height: 40 }}>
      {height}
    </div>
  );
};
const frames = new Set();
const look = () => {
  const node = document.querySelector("main div");
  if (node) frames.add(node.textContent);
  requestAnimationFrame(look);
};
look();
await render(<Tooltip />);
console.log("seen on screen:", [...frames]);
```

```text
render 0
render 40
seen on screen: ["40"]
```

`setHeight` у `useLayoutEffect` запускає **ще один рендер негайно**, до кадру. Проміжного `0` на екрані не було жодного разу. З `useEffect` він **міг би** з'явитися — залежно від того, чи встигне React до кадру. «Залежно» — і є мерехтіння, яке бачать лише деякі користувачі.

## 3. Підказка повністю

```jsx
const Tooltip = ({ anchor, children }) => {
  const box = useRef(null);
  const [place, setPlace] = useState({ top: 0, side: "?" });
  useLayoutEffect(() => {
    const { height } = box.current.getBoundingClientRect();
    const fits = anchor.top - height >= 0;
    setPlace({ top: fits ? anchor.top - height : anchor.bottom, side: fits ? "above" : "below" });
  }, [anchor]);
  return (
    <div ref={box} style={{ position: "fixed", top: place.top, height: 30 }}>
      {children} {place.side} {place.top}
    </div>
  );
};
await render(<Tooltip anchor={{ top: 100, bottom: 120 }}>hint</Tooltip>);
console.log(text());
await render(<Tooltip anchor={{ top: 10, bottom: 30 }}>hint</Tooltip>);
console.log(text());
```

```text
hint above 70
hint below 30
```

Сучасний CSS (`anchor-name`, `position-try`) уміє це без JavaScript. Перш ніж міряти, спитайте, чи не впорається стиль.

## 4. Блокує — і це видно

```jsx
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const App = ({ hook: useHook }) => {
  useHook(() => slow(150), []);
  return <p>content</p>;
};
const paintedAfter = async (hook) => {
  const start = performance.now();
  flushSync(() => {
    root.render(<App hook={hook} />);
  });
  return performance.now() - start;
};
const root = createRoot(document.body.appendChild(document.createElement("div")));
console.log("layout effect delays the page:", (await paintedAfter(useLayoutEffect)) > 100);
```

```text
layout effect delays the page: true
```

Поки працює `useLayoutEffect`, кадр не з'явиться. Тому тут лише читання розмірів і короткі правки: без запитів, важких обчислень і побудови графіків.

## 5. Зберегти прокрутку

Старі повідомлення додаються **зверху**, а користувач має лишитися на тому самому місці. Висоту «до» запам'ятовуємо, різницю компенсуємо до кадру:

```jsx
const Chat = () => {
  const [items, setItems] = useState([4, 5, 6]);
  const list = useRef(null);
  const before = useRef(null);
  useLayoutEffect(() => {
    if (before.current === null) return;
    list.current.scrollTop += list.current.scrollHeight - before.current;
    before.current = null;
  }, [items]);
  const older = () => {
    before.current = list.current.scrollHeight;
    setItems((old) => [1, 2, 3, ...old]);
  };
  return (
    <>
      <div ref={list} style={{ height: 50, overflow: "auto", overflowAnchor: "none" }}>
        {items.map((item) => (
          <p key={item} style={{ height: 40, margin: 0 }}>
            {item}
          </p>
        ))}
      </div>
      <button onClick={older}>older</button>
    </>
  );
};
await render(<Chat />);
$("div").scrollTop = 40;
await click("older");
console.log("scroll:", $("div").scrollTop);
```

```text
scroll: 160
```

Було 40, згори додалося 120 — стало 160: око бачить те саме повідомлення.

## 6. Анімація переміщення

Прийом **FLIP**: елемент переїхав у DOM миттєво. До кадру повертаємо його на старе місце зсувом — і плавно відпускаємо:

```jsx
const useMoves = (order) => {
  const nodes = useRef(new Map());
  const last = useRef(new Map());
  useLayoutEffect(() => {
    for (const [name, node] of nodes.current) {
      const top = node.offsetTop;
      const old = last.current.get(name);
      if (old !== undefined && old !== top) {
        console.log(name, "came from", old - top);
        node.animate([{ transform: `translateY(${old - top}px)` }, { transform: "none" }], 200);
      }
      last.current.set(name, top);
    }
  }, [order]);
  return (name) => (node) => {
    nodes.current.set(name, node);
    return () => nodes.current.delete(name);
  };
};
const List = ({ order }) => {
  const track = useMoves(order);
  return order.map((name) => (
    <p key={name} ref={track(name)} style={{ height: 20, margin: 0 }}>
      {name}
    </p>
  ));
};
await render(<List order={["a", "b", "c"]} />);
await render(<List order={["c", "a", "b"]} />);
```

```text
c came from 40
a came from -20
b came from -20
```

У React 19.3 для цього є готовий `<ViewTransition>`; власний код потрібен, коли анімацією треба керувати точно.

## 7. На сервері

Ефекти на сервері не виконуються — **жодні**. Сторінка прийде з початковим станом, і підказка до завантаження коду стоятиме не там.

```jsx
const Sized = () => {
  const [width, setWidth] = useState("unknown");
  useLayoutEffect(() => setWidth("measured"), []);
  return <p>{width}</p>;
};
console.log("server:", renderToString(<Sized />));
await render(<Sized />);
console.log("browser:", html());
```

```text
server: <p>unknown</p>
browser: <p>measured</p>
```

Те, що залежить від вимірювання, не малюйте на сервері взагалі: покажіть заглушку або сам елемент лише після взаємодії.

## 8. `useInsertionEffect`

Він для авторів бібліотек CSS-in-JS. Стилі треба вставити **раніше**, ніж хтось у `useLayoutEffect` почне міряти, — інакше виміряють неоформлене:

```jsx
const added = new Set();
const useCss = (name, rule) => {
  useInsertionEffect(() => {
    if (added.has(name)) return;
    added.add(name);
    const style = document.createElement("style");
    style.textContent = `.${name} { ${rule} }`;
    document.head.append(style);
  }, [name, rule]);
  return name;
};
const Box = () => {
  const box = useRef(null);
  const className = useCss("tall", "height: 77px");
  useLayoutEffect(() => console.log("measured:", box.current.offsetHeight), []);
  return <div ref={box} className={className} />;
};
await render(
  <>
    <Box />
    <Box />
  </>,
);
console.log("style tags:", document.querySelectorAll("style").length);
```

```text
measured: 77
measured: 77
style tags: 1
```

Обмеження: `ref` ще не приєднані, стан змінювати не можна. У звичайному застосунку цей хук не потрібен.

## Кілька способів зрозуміти

**1. Як театр.** Рендер — репетиція. Фіксація — робітники ставлять декорації за завісою. `useLayoutEffect` — останній погляд перед підняттям завіси. `useEffect` — коли глядачі вже дивляться.

**2. Як лінійка.** Потрібна лінійка? Лише тоді `useLayoutEffect`. Для запиту, підписки, запису лінійка не потрібна.

**3. Як платня.** `useEffect` працює у свій час, `useLayoutEffect` — у час глядача.

### Ключовий приклад: поле, що росте за текстом, — трьома способами

```jsx
const long = Array.from({ length: 6 }, (_, i) => `line ${i}`).join("\n");
const fits = () => $("textarea").scrollHeight <= $("textarea").clientHeight;
const style = { font: "16px/20px monospace", padding: 0, border: 0 };

const ByEvent = ({ initial }) => {
  const grow = ({ target }) => {
    target.style.height = "0px";
    target.style.height = `${target.scrollHeight}px`;
  };
  return <textarea defaultValue={initial} onInput={grow} rows={1} style={style} />;
};
await render(<ByEvent initial={long} />);
console.log("handler:       at start", fits());
await type(`${long}\nmore`);
console.log("handler:       typing", fits());

const ByLayout = ({ initial }) => {
  const [value, setValue] = useState(initial);
  const field = useRef(null);
  useLayoutEffect(() => {
    field.current.style.height = "0px";
    field.current.style.height = `${field.current.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={field}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      rows={1}
      style={style}
    />
  );
};
await render(<ByLayout initial={long} />);
console.log("layout effect: at start", fits());
await type(`${long}\nmore`);
console.log("layout effect: typing", fits());

await render(<textarea defaultValue={long} rows={1} style={{ ...style, fieldSizing: "content" }} />);
console.log("css:           at start", fits());
```

```text
handler:       at start false
handler:       typing true
layout effect: at start true
layout effect: typing true
css:           at start true
```

- **Обробник** — забув про текст, який уже був. Дія прив'язана до введення, а потрібна — до **вигляду**.
- **`useLayoutEffect`** ✓ — завжди, коли змінився текст, і без стрибка.
- **`field-sizing: content`** ✓ — жодного JavaScript, якщо влаштовує підтримка браузерами.

**Урок:** «виміряти й поправити» — остання зупинка. Перед нею — «чи не вміє це CSS».

### Передбачте

1. `setState` у `useLayoutEffect` без залежностей і без умови. Що буде? 2. Чи побачить `useLayoutEffect` батька вузол дитини? 3. Запит даних — який із двох?

*Міркування:* 1 — нескінченний цикл, React зупинить помилкою. 2 — так: увесь DOM уже готовий. 3 — `useEffect`: до кадру відповідь однаково не прийде.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `useLayoutEffect` «про всяк випадок» | повільніший показ | `useEffect` |
| вимірювання в `useEffect` | мерехтіння на частині пристроїв | `useLayoutEffect` |
| читання, запис, читання, запис у циклі | браузер щоразу рахує розкладку | спершу всі читання, потім записи |
| вимірювання до завантаження шрифту чи картинки | хибний розмір | `ResizeObserver` |
| `useInsertionEffect` для вимірювання | `ref` порожній | `useLayoutEffect` |
| покладатися на нього на сервері | не виконується | заглушка |

## Шпаргалка

```js
рендер → insertion → (DOM, ref) → layout → КАДР → effect
виміряти або зсунути до показу → useLayoutEffect
усе інше → useEffect;   стилі бібліотеки → useInsertionEffect
setState у layout → ще один рендер до кадру
спершу: чи не вміє CSS?
```

## Задачі для закріплення

### Рівень 1. Порядок

**1.** Порядок для батька й дитини.

```jsx
const K = () => {
  useLayoutEffect(() => console.log("kid layout"));
  useEffect(() => console.log("kid effect"));
  return null;
};
const P = () => {
  useLayoutEffect(() => console.log("parent layout"));
  useEffect(() => console.log("parent effect"));
  return <K />;
};
await render(<P />);
```

**2.** Порядок під час оновлення.

```jsx
const A = ({ x }) => {
  useLayoutEffect(() => {
    console.log("L", x);
    return () => console.log("L off", x);
  });
  useEffect(() => {
    console.log("E", x);
    return () => console.log("E off", x);
  });
  return null;
};
await render(<A x={1} />);
console.log("-");
await render(<A x={2} />);
```

**3.** Скільки рендерів?

```jsx
let r = 0;
const A = () => {
  r++;
  const [h, set] = useState(0);
  useLayoutEffect(() => set(5), []);
  return h;
};
await render(<A />);
console.log(r, text());
```

**4.** Що покаже DOM усередині `useLayoutEffect` після зміни?

```jsx
const A = ({ x }) => {
  const b = useRef(null);
  useLayoutEffect(() => console.log(b.current.textContent));
  return <p ref={b}>{x}</p>;
};
await render(<A x="old" />);
await render(<A x="new" />);
```

**5.** Чи блокує `useEffect` показ?

### Рівень 2. Вибір хука

**6.** `document.title`; положення підказки; WebSocket; фокус у відкритому вікні; лічильник показів?

**7.** Прокрутити список донизу, коли додано повідомлення.

```jsx
const A = () => {
  const [n, set] = useState(3);
  const b = useRef(null);
  useLayoutEffect(() => {
    b.current.scrollTop = b.current.scrollHeight;
  }, [n]);
  return (
    <>
      <div ref={b} style={{ height: 30, overflow: "auto" }}>
        {Array.from({ length: n }, (_, i) => (
          <p key={i} style={{ height: 20, margin: 0 }}>
            {i}
          </p>
        ))}
      </div>
      <button onClick={() => set(n + 1)}>add</button>
    </>
  );
};
await render(<A />);
const a = $("div").scrollTop;
await click("add");
console.log(a, $("div").scrollTop);
```

**8.** Не прокручуйте, якщо користувач гортає історію.

```jsx
const nearBottom = (n) => n.scrollHeight - n.scrollTop - n.clientHeight < 20;
console.log(
  nearBottom({ scrollHeight: 500, scrollTop: 400, clientHeight: 90 }),
  nearBottom({ scrollHeight: 500, scrollTop: 100, clientHeight: 90 }),
);
```

**9.** Розмір, що змінюється сам. Напишіть `useSize`.

```jsx
const useSize = () => {
  const [s, set] = useState(null);
  const ref = useCallback((n) => {
    const o = new ResizeObserver(() => set(n.offsetWidth));
    set(n.offsetWidth);
    o.observe(n);
    return () => o.disconnect();
  }, []);
  return [ref, s];
};
const A = () => {
  const [ref, w] = useSize();
  return (
    <div ref={ref} style={{ width: 100 }}>
      {w}
    </div>
  );
};
await render(<A />);
const a = text();
$("div").style.width = "60px";
await sleep(80);
console.log(a, text());
```

**10.** Прискорте: сто елементів, для кожного читають висоту й пишуть стиль.

```jsx
const box = document.body.appendChild(document.createElement("div"));
const nodes = Array.from({ length: 5 }, () => box.appendChild(document.createElement("p")));
const heights = nodes.map((n) => n.offsetHeight);
nodes.forEach((n, i) => {
  n.style.height = `${heights[i] * 2}px`;
});
console.log(nodes.every((n, i) => n.offsetHeight === heights[i] * 2));
```

### Рівень 3. Деталі

**11.** Нескінченний цикл: що скаже React?

```jsx
class B extends Component {
  state = {};
  static getDerivedStateFromError(e) {
    return { m: e.message.slice(0, 31) };
  }
  render() {
    return this.state.m ?? this.props.children;
  }
}
const A = () => {
  const [n, set] = useState(0);
  useLayoutEffect(() => set(n + 1));
  return n;
};
await render(
  <B>
    <A />
  </B>,
);
console.log(text());
```

**12.** Чи можна з `useInsertionEffect` змінити стан?

```jsx
const A = () => {
  const [n, set] = useState(0);
  useInsertionEffect(() => set(1), []);
  return <p>{n}</p>;
};
await render(<A />);
```

**13.** Чи виконає сервер `useLayoutEffect`?

```jsx
const A = () => {
  useLayoutEffect(() => console.log("never"));
  return "x";
};
console.log(renderToString(<A />));
```

**14.** Чому `useLayoutEffect` із `fetch` не прибирає спінер?

**15.** `flushSync` чи `useLayoutEffect` для прокрутки після додавання?

**16.** Дитина в `useLayoutEffect` змінює стан батька. Чи побачить користувач проміжне?

```jsx
const K = ({ tell }) => {
  useLayoutEffect(() => tell(42), [tell]);
  return null;
};
let shows = [];
const P = () => {
  const [n, set] = useState(0);
  useEffect(() => {
    shows.push(n);
  });
  return <K tell={set} />;
};
await render(<P />);
console.log(shows);
```

**17.** Навіщо в FLIP зберігати позиції в коробці, а не в стані?

### Відповіді

1. Результат:

   ```text
   kid layout
   parent layout
   kid effect
   parent effect
   ```

2. Результат:

   ```text
   L 1
   E 1
   -
   L off 1
   L 2
   E off 1
   E 2
   ```

3. `2 5`

4. Результат:

   ```text
   old
   new
   ```

5. Зазвичай ні: React дає браузеру намалювати кадр. Але довга робота в ефекті заблокує **наступні** кадри й кліки — потік той самий.

6. `useEffect`; `useLayoutEffect`; `useEffect`; здебільшого `useEffect` або `autoFocus` (якщо видно стрибок — `useLayoutEffect`); `useEffect`.

7. `30 50`

8. `true false`

   Перевіряти треба **до** оновлення, запам'ятавши відповідь у коробці під час прокрутки.

9. `100 60`

10. `true`

   Усі читання, потім усі записи: одне обчислення розкладки замість ста.

11. Результат:

   ```text
   error: Error: Maximum update depth exceeded. This can happen when a component repeatedly calls setState inside componentWillUpdate or componentDidUpdate. React limits the number of nested updates to prevent infinite loops.
   Maximum update depth exceeded. 
   ```

12. `error: useInsertionEffect must not schedule updates.`

13. `x`

14. Відповідь прийде через десятки мілісекунд — кадр давно намальовано. До кадру вміщається лише синхронна робота.

15. `useLayoutEffect` — якщо прокручувати треба після **кожної** зміни списку. `flushSync` в обробнику — якщо лише після цієї конкретної дії.

16. `[0, 42]`

   На екрані — ні: оновлення з `useLayoutEffect` завершується до кадру. Але ефекти першого вигляду React виконує, тому в списку два записи.

17. Вони потрібні лише для обчислення руху й самі нічого не показують. Стан спричинив би ще один рендер після кожного вимірювання.
