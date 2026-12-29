# Старий код: класи й усе, що замінили

Хуки з'явилися 2019 року, а код пишуть з 2013-го. На роботі ви відкриєте файл із `componentDidMount`, `connect(mapState)` і `this.setState` — і його треба буде зрозуміти, полагодити, інколи переписати. Нового так не пишуть, крім одного випадку: меж помилок.

Пов'язані нотатки: [08-suspense-and-errors.md](08-suspense-and-errors.md), [05-useEffect.md](hooks/05-useEffect.md), [this.md](../common/this.md).

## 1. Клас

```jsx
class Counter extends Component {
  state = { n: this.props.start ?? 0 };
  add = () => this.setState((state) => ({ n: state.n + 1 }));
  render() {
    return <button onClick={this.add}>{`${this.props.name} ${this.state.n}`}</button>;
  }
}
await render(<Counter name="tea" start={5} />);
await click("tea 5");
console.log(text());
```

```text
tea 6
```

| Клас | Функція |
|---|---|
| `this.props.name` | параметр |
| `this.state` — один об'єкт | кілька `useState` |
| `this.setState({ a })` **зливає** з рештою | `setA` **замінює** |
| `render()` | тіло функції |
| поле `this.timer` | `useRef` |
| `createRef()` | `useRef(null)` |

**Злиття** — головна відмінність під час перекладу:

```jsx
class Merge extends Component {
  state = { a: 1, b: 2 };
  render() {
    return <button onClick={() => this.setState({ a: 9 })}>{JSON.stringify(this.state)}</button>;
  }
}
const Replace = () => {
  const [state, setState] = useState({ a: 1, b: 2 });
  return <button onClick={() => setState({ a: 9 })}>{JSON.stringify(state)}</button>;
};
for (const App of [Merge, Replace]) {
  await render(<App />);
  await click('{"a":1,"b":2}');
  console.log(App.name, text());
}
```

```text
Merge {"a":9,"b":2}
Replace {"a":9}
```

## 2. `this`, що губиться

```jsx
class Broken extends Component {
  state = { n: 0 };
  add() {
    this.setState({ n: 1 });
  }
  render() {
    return <button onClick={this.add}>go</button>;
  }
}
await render(<Broken />);
await click("go");
```

```text
uncaught: Cannot read properties of undefined (reading 'setState')
```

Метод передано без об'єкта. Тому в старому коді всюди `this.add = this.add.bind(this)` у конструкторі, поля-стрілки або `onClick={() => this.add()}`.

## 3. Життєвий цикл

```jsx
class Life extends Component {
  constructor(props) {
    super(props);
    console.log("constructor");
  }
  componentDidMount() {
    console.log("didMount");
  }
  componentDidUpdate(previous) {
    console.log("didUpdate", previous.id, "→", this.props.id);
  }
  componentWillUnmount() {
    console.log("willUnmount");
  }
  render() {
    console.log("render", this.props.id);
    return null;
  }
}
await render(<Life id={1} />);
await render(<Life id={2} />);
await render(null);
```

```text
constructor
render 1
didMount
render 2
didUpdate 1 → 2
willUnmount
```

| Метод | Хук |
|---|---|
| `componentDidMount` | `useEffect(…, [])` |
| `componentDidUpdate` з порівнянням | `useEffect(…, [id])` |
| `componentWillUnmount` | функція прибирання |
| `shouldComponentUpdate`, `PureComponent` | `memo` |
| `getSnapshotBeforeUpdate` | немає точного; `useLayoutEffect` |
| `getDerivedStateFromError`, `componentDidCatch` | **немає** — лишаємо клас |

Перекладати слід **не методи, а задачі**. В одному `componentDidMount` лежать три непов'язані справи, а кожна з них розірвана на три методи. З хуками справа живе цілком — почати й припинити поруч.

## 4. Свіже чи своє

Функція бачить пропси **свого** рендеру, клас — через `this` — **останні**. Інколи це ламає класи, а переклад на функції — лагодить:

```jsx
class Follow extends Component {
  later = () => setTimeout(() => console.log("class: followed", this.props.user), 150);
  render() {
    return <button onClick={this.later}>follow</button>;
  }
}
const FollowFn = ({ user }) => (
  <button onClick={() => setTimeout(() => console.log("function: followed", user), 150)}>follow</button>
);
for (const App of [Follow, FollowFn]) {
  await render(<App user="ann" />);
  await click("follow");
  await render(<App user="bob" />);
  await sleep(200);
}
```

```text
class: followed bob
function: followed ann
```

Підписатися натиснули на Анну. Клас підписав на Боба.

## 5. Словник археолога

| Побачили | Що це | Тепер |
|---|---|---|
| `React.createClass`, міксини | до 2016 | функції й хуки |
| `PropTypes`, `defaultProps` у функцій | перевірка під час роботи; React 19 ігнорує | TypeScript, типові значення |
| `ref="name"`, `this.refs.name` | рядкові посилання; вилучено | `useRef` |
| `contextTypes` | старий контекст; вилучено | `createContext` |
| `<Ctx.Provider>`, `<Ctx.Consumer>` | працює | `<Ctx value>`, `useContext` |
| `forwardRef` | працює | `ref` — звичайний пропс |
| `ReactDOM.render` | до 18; вилучено | `createRoot` |
| `ReactDOM.findDOMNode` | вилучено | `ref` |
| `componentWillMount`, `UNSAFE_…` | небезпечні для переривного рендеру | ефект, обчислення в рендері |
| `connect(mapState, mapDispatch)(X)` | Redux до хуків | `useSelector`, `useDispatch` |
| `withRouter(X)` | React Router до 5.1 | `useNavigate`, `useParams` |
| `recompose`, ланцюги `compose(…)` | обгортки | власні хуки |
| Create React App | покинуто 2025 | Vite або каркас |
| Enzyme | не підтримує нових версій | Testing Library |

## 6. Як читати компонент-клас

1. `render()` — що показує.
2. `state` — що пам'ятає.
3. Хто викликає `setState` — які події.
4. Для кожної справи в `componentDidMount` знайдіть її пару в `componentWillUnmount`. **Немає пари — знайшли витік.**
5. `componentDidUpdate`: на які пропси реагує. Не реагує на жоден, хоч `didMount` їх читає, — друга типова помилка.

```jsx
const connect = (id) => (console.log("  connect", id), () => console.log("  disconnect", id));
class Room extends Component {
  componentDidMount() {
    this.stop = connect(this.props.id);
  }
  componentWillUnmount() {
    this.stop();
  }
  render() {
    return null;
  }
}
const RoomFn = ({ id }) => {
  useEffect(() => connect(id), [id]);
  return null;
};
for (const App of [Room, RoomFn]) {
  console.log(App.name);
  await render(<App id="tea" />);
  await render(<App id="mug" />);
  await render(null);
}
```

```text
Room
  connect tea
  disconnect tea
RoomFn
  connect tea
  disconnect tea
  connect mug
  disconnect mug
```

Клас лишився в кімнаті `tea`. Функція з чесними залежностями — перейшла.

## 7. Чи переписувати

Класи підтримуються й зникати не збираються. Переписуйте, коли:

- компонент і так треба суттєво змінити;
- логіку треба поділити з іншими (хук у клас не вставиш);
- у ньому помилка життєвого циклу.

Порядок: спершу **тест на поведінку** → потім переклад → потім поліпшення. Не все одразу: клас і функція чудово живуть поруч.

Оновлення версії: спершу остання у вашій гілці з усіма попередженнями, `npx codemod` для механічних замін, потім стрибок. React 18.3 друкує саме те, що зламається в 19.

## Кілька способів зрозуміти

**1. Клас — як посадова інструкція за годинами.** «О дев'ятій: пошта, кава, сервер. О шостій: вимкнути сервер». **Хуки — за справами:** «сервер: увімкнути вранці, вимкнути ввечері».

**2. Клас — об'єкт, що живе й змінюється; функція — кадр.** Звідси вся різниця зі «свіжим» `this`.

### Ключовий приклад: заголовок і ширина — трьома способами

Компонент показує ширину вікна й ставить назву сторінки.

```jsx
const check = async (App) => {
  await render(<App key={App.name} title="tea" />);
  await render(<App key={App.name} title="mug" />);
  window.dispatchEvent(new Event("resize"));
  await settle();
  const seen = `${document.title}, ${text() === String(innerWidth)}`;
  let calls = 0;
  const real = window.removeEventListener;
  window.removeEventListener = (...args) => (args[0] === "resize" && calls++, real.apply(window, args));
  await render(null);
  window.removeEventListener = real;
  console.log(App.name.padEnd(8), "title, width:", seen, "| cleaned up:", calls === 1);
};

class Careless extends Component {
  state = { width: innerWidth };
  componentDidMount() {
    document.title = this.props.title;
    window.addEventListener("resize", () => this.setState({ width: innerWidth }));
  }
  render() {
    return this.state.width;
  }
}
await check(Careless);

class Careful extends Component {
  state = { width: innerWidth };
  measure = () => this.setState({ width: innerWidth });
  componentDidMount() {
    document.title = this.props.title;
    window.addEventListener("resize", this.measure);
  }
  componentDidUpdate(previous) {
    if (previous.title !== this.props.title) document.title = this.props.title;
  }
  componentWillUnmount() {
    window.removeEventListener("resize", this.measure);
  }
  render() {
    return this.state.width;
  }
}
await check(Careful);

const useWidth = () => {
  const [width, setWidth] = useState(innerWidth);
  useEffect(() => {
    const measure = () => setWidth(innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return width;
};
const Hooks = ({ title }) => (
  <>
    <title>{title}</title>
    {useWidth()}
  </>
);
await check(Hooks);
```

```text
Careless title, width: tea, true | cleaned up: false
Careful  title, width: mug, true | cleaned up: true
Hooks    title, width: mug, true | cleaned up: true
```

- **Недбалий клас** — назва не оновилася, слухач лишився назавжди.
- **Ретельний клас** ✓ — дві справи розмазано по п'яти місцях.
- **Хуки** ✓ — кожна справа ціла, ширину можна взяти деінде.

**Урок:** класи не «погані» — вони розкладають код за **часом**, а думаємо ми **справами**.

### Передбачте

1. `this.setState({ n: this.state.n + 1 })` двічі поспіль. 2. Чи можна вжити хук у класі? 3. Чи працює клас усередині функції в дереві?

*Міркування:* 1 — плюс один, як і з хуками. 2 — ні; обгорніть функцією. 3 — так, у будь-якому поєднанні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `this.state.n = 1` | екран не оновився | `setState` |
| перекласти `didMount` як `[]` не думаючи | пропущено зміну пропсів | справжні залежності |
| `setState` без `...old` після перекладу | зникли решта полів | окремі стани або копія |
| переписати все одразу | нові помилки без користі | потроху, під тестами |

## Шпаргалка

```text
state зливається   ↔   useState замінює
didMount + didUpdate + willUnmount   ↔   один useEffect на справу
this.props — останні   ↔   пропси функції — свого рендеру
клас потрібен лише для межі помилок
```

## Задачі для закріплення

### Рівень 1. Читання

**1.** Що надрукує?

```jsx
class A extends Component {
  state = { n: 0 };
  go = () => {
    this.setState({ n: this.state.n + 1 });
    this.setState({ n: this.state.n + 1 });
    this.setState((s) => ({ n: s.n + 1 }));
  };
  render() {
    return <button onClick={this.go}>{`n${this.state.n}`}</button>;
  }
}
await render(<A />);
await click("n0");
console.log(text());
```

**2.** Знайдіть витік: `componentDidMount() { this.id = setInterval(this.tick, 1000); }` — і більше нічого.

**3.** `PureComponent`: коли не оновиться?

```jsx
let r = 0;
class P extends PureComponent {
  render() {
    r++;
    return this.props.a.length;
  }
}
const a = [1];
await render(<P a={a} />);
a.push(2);
await render(<P a={a} />);
console.log(r, text());
```

**4.** Прочитайте контекст у класі.

```jsx
const C = createContext("-");
class A extends Component {
  static contextType = C;
  render() {
    return this.context;
  }
}
await render(
  <C value="dark">
    <A />
  </C>,
);
console.log(text());
```

### Рівень 2. Переклад

**5.** Перекладіть на функцію.

```jsx
class Old extends Component {
  state = { open: false };
  render() {
    return (
      <button onClick={() => this.setState({ open: !this.state.open })}>
        {this.state.open ? "hide" : "show"}
      </button>
    );
  }
}
const New = () => {
  const [o, set] = useState(false);
  return <button onClick={() => set(!o)}>{o ? "hide" : "show"}</button>;
};
for (const X of [Old, New]) {
  await render(<X />);
  await click("show");
  console.log(text());
}
```

**6.** `componentDidUpdate(prev) { if (prev.id !== this.props.id) this.load(); }` плюс `didMount() { this.load(); }`.

**7.** Дайте класові значення з хука.

```jsx
const useName = () => useState("Ann")[0];
class Card extends Component {
  render() {
    return this.props.name;
  }
}
const WithName = (p) => <Card {...p} name={useName()} />;
await render(<WithName />);
console.log(text());
```

**8.** Замініть `forwardRef`.

```jsx
const Old = forwardRef((p, ref) => <input ref={ref} {...p} />);
const New = ({ ref, ...p }) => <input ref={ref} {...p} />;
for (const X of [Old, New]) {
  const r = createRef();
  await render(<X key={X === Old} ref={r} />);
  console.log(r.current.localName);
}
```

### Рівень 3. Рішення

**9.** 300 класів, усе працює. Замовник питає, чи переписувати.

**10.** Чому хука-межі помилок досі немає?

**11.** Після переходу на React 18 чи 19 запит у `didMount` пішов двічі. Помилка React?

### Відповіді

1. `n2`

2. Немає `componentWillUnmount() { clearInterval(this.id); }`.

3. `1 1`

   Те саме посилання — пропущено, хоч уміст інший. Як і з `memo`.

4. `dark`

5. Результат:

   ```text
   hide
   hide
   ```

6. `useEffect(() => { … return скасування; }, [id])` — один ефект замість двох методів; скасування ще й прибирає перегони відповідей.

7. `Ann`

8. Результат:

   ```text
   input
   input
   ```

9. Ні як окремий проєкт: користувач не отримає нічого. Нове — функціями; старе — тоді, коли до нього й так торкаєтеся.

10. Межа мусить діяти, коли рендер **не вдався**, а хук — частина самого рендеру. Тому це окрема здатність компонента, а не стан усередині нього.

11. Це `StrictMode` у розробці: показ → зняття → показ. Він викрив відсутнє прибирання або скасування.
