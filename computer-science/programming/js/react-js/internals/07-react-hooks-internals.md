# Хуки зсередини

`useState(0)` не отримує ні імені, ні номера. Звідки React знає, **який** це стан? Відповідь пояснює всі правила хуків одразу, а заразом — чому `setState` з тим самим значенням інколи все-таки викликає компонент.

Пов'язані нотатки: [01-rules-of-hooks.md](../hooks/01-rules-of-hooks.md), [02-useState.md](../hooks/02-useState.md), [05-react-lanes.md](05-react-lanes.md), [[React зсередини — зміст]].

---

## 1. Зв'язний список

На волокні — `memoizedState`: перший хук. У кожного — `next`.

```jsx
import { fiberOf } from "./fiber.js";

const Theme = createContext(null);
const App = () => {
  const [n] = useState(7);
  const ref = useRef("box");
  const double = useMemo(() => n * 2, [n]);
  useEffect(() => () => {}, [n]);
  useContext(Theme);
  const say = useCallback(() => {}, []);
  return <p>{double}</p>;
};
await render(<App />);
for (let hook = fiberOf($("p")).return.memoizedState, i = 1; hook; hook = hook.next, i++) {
  const s = hook.memoizedState;
  console.log(i, s?.deps && s.inst ? `effect deps=${s.deps} cleanup=${typeof s.inst.destroy}` : s);
}
```

```text
1 7
2 { current: "box" }
3 [14, [7]]
4 effect deps=7 cleanup=function
5 [[Function], []]
```

| Хук | Що лежить у `memoizedState` |
|---|---|
| `useState`, `useReducer` | значення; поруч `queue`, `baseState`, `baseQueue` |
| `useRef` | `{ current }` — той самий об'єкт назавжди |
| `useMemo` | `[значення, залежності]` |
| `useCallback` | `[функція, залежності]` |
| `useEffect` | `{ tag, create, deps, inst, next }` |
| `useContext` | **нічого**: хук не займає місця в списку |

`useContext` і `use` читають напряму — тому `use` і дозволено в умові.

## 2. Поява й оновлення

Під час появи `mountState` **додає** хук у кінець. Під час оновлення `updateState` бере **наступний** зі старого списку. Відповідність — лише за порядком.

```jsx
console.error = () => {};
const App = () => {
  const [odd, setOdd] = useState(false);
  if (odd) useRef("extra");
  const [name] = useState("Ann");
  return <button onClick={() => setOdd(true)}>{String(name)}</button>;
};
class Guard extends Component {
  state = { message: null };
  static getDerivedStateFromError = (error) => ({ message: error.message.split(".")[0] });
  render = () => this.state.message ?? this.props.children;
}
await render(<Guard><App /></Guard>);
$("button").click();
await settle();
console.log(text());
```

```text
Rendered more hooks than during the previous render
```

Другому місцю в списку відповідав стан, а попросили `ref`. Тут кількість не збіглася, і React помітив. Якби хтось просто поміняв два `useState` місцями, помилки не було б — лише чужі значення.

## 3. Черга оновлень

`setN(x)` створює оновлення `{ lane, action, next }` і додає в **кільцевий** список `queue.pending` (вказівник на останній; `last.next` — перший: обидва кінці за один крок). Рендер:

1. Приєднує `pending` до `baseQueue`.
2. Іде чергою: чий лейн у `renderLanes` — застосувати, решту — відкласти ([05-react-lanes.md](05-react-lanes.md)).
3. Новий стан відрізняється (`Object.is`) → позначити, що компонент отримав оновлення.

Стан обчислюється **під час рендеру**, а не в `setN`.

```jsx
const log = [];
const App = () => {
  log.push("render start");
  const [n, setN] = useState(0);
  log.push(`got ${n}`);
  return (
    <button
      onClick={() => {
        setN((x) => (log.push("updater 1"), x + 1));
        setN((x) => (log.push("updater 2"), x + 1));
        log.push("handler end");
      }}
    >
      go
    </button>
  );
};
await render(<App />);
log.length = 0;
await click("go");
console.log(log);
```

```text
["updater 1", "handler end", "render start", "updater 2", "got 2"]
```

Перша функція виконалася **до** кінця обробника, друга — в рендері. Чому — далі.

## 4. Швидкий шлях

Якщо черга порожня, React може порахувати новий стан одразу в `setN`. Той самий — рендеру не буде взагалі.

```jsx
let calls = 0;
let children = 0;
const Child = () => {
  children++;
  return null;
};
let set;
const App = () => {
  const [n, setN] = useState(0);
  set = setN;
  calls++;
  return <p>{n}<Child /></p>;
};
await render(<App />);
const step = async (value) => {
  calls = children = 0;
  set(value);
  await settle();
  console.log(`set(${value})`, "App:", calls, "Child:", children);
};
await step(0);
await step(1);
await step(1);
await step(1);
```

```text
set(0) App: 0 Child: 0
set(1) App: 1 Child: 1
set(1) App: 1 Child: 0
set(1) App: 0 Child: 0
```

Третій рядок — відома дивина: стан не змінився, а `App` викликано. «Черга порожня» React перевіряє за `lanes` обох близнюків, а після попереднього оновлення на старому ще лишився біт. Тож викликає, бачить, що стан той самий, і спиняється, не йдучи до дітей. Наступного разу обидва чисті.

Висновок: «той самий стан → компонент не викличуть» — **не гарантія**. Гарантія — діти й ефекти не постраждають.

## 5. `setState` під час рендеру

Дозволено, але лише для **свого** стану: React одразу запускає цей компонент ще раз, нічого не показавши.

```jsx
const log = [];
const Steps = ({ items }) => {
  const [previous, setPrevious] = useState(items);
  const [picked, setPicked] = useState(0);
  log.push(`${items.length} items, picked ${picked}`);
  if (items !== previous) {
    setPrevious(items);
    setPicked(0);
  }
  return <button onClick={() => setPicked(2)}>{picked}</button>;
};
await render(<Steps items={[1, 2, 3]} />);
$("button").click();
await settle();
log.length = 0;
await render(<Steps items={[9]} />);
console.log(log, "| on screen:", text());
```

```text
["1 items, picked 2", "1 items, picked 0"] | on screen: 0
```

Користувач не бачив «1 item, picked 2». Без умови вийшов би нескінченний цикл: після 25 кіл React кине «Too many re-renders».

## 6. Ефекти

`useEffect` кладе у два місця: у список хуків (щоб порівняти залежності) і в `updateQueue` волокна (щоб фіксація знайшла швидко). `tag` каже вид — layout чи passive — і чи є потреба виконати (`HasEffect`). Залежності ті самі → об'єкт створюють, але без `HasEffect`.

Функцію прибирання зберігають в `inst.destroy` — спільній комірці для старого й нового дерева.

```jsx
const compare = (next, previous) => next.every((value, i) => Object.is(value, previous[i]));
console.log(compare([NaN], [NaN]), compare([0], [-0]), compare([{}], [{}]), compare([], []));
```

```text
true false false true
```

Порожній масив завжди «той самий», бо `every` на порожньому — істина. Ось і весь секрет `[]`.

## 7. Чому `setN` і `dispatch` сталі

Їх створено раз, під час появи: `dispatchSetState.bind(null, fiber, queue)`. Тому їх не пишуть у залежності.

`fiber` у зв'язці — той, з яким хук з'явився; поточним він може бути, а може й ні. React перевіряє обох близнюків — ще одна причина дивини з розділу 4.

## 8. Чому порядок, а не імена: розглянуті альтернативи

Обмеження «хуки — лише на верхньому рівні» дратує, тож варто знати, що було натомість на столі.

- **Ключ-рядок:** `useState("count", 0)`. Два власні хуки, що обидва взяли ключ `"value"`, зіткнуться — і помилка буде в **поєднанні** двох бездоганних частин. Саме це вбиває повторне використання.
- **Ключ-символ** на рівні модуля: зіткнень немає, але той самий хук двічі в одному компоненті (`useField()` для імені й пошти) знову потребує розрізнення.
- **Об'єкт стану один на компонент**, як у класах: власний хук не має куди покласти своє, не знаючи про решту.
- **Генератори:** `yield` на кожен хук — можна було б спинятися, але синтаксис важчий, а повтор рендеру складніший.

Порядок викликів розв'язує зіткнення повністю: де викликав, там і твоє. Вартість — правило, яке перевіряє лінтер. Виняток `use` підтверджує причину: він **не має комірки**, його стан живе на самому промісі чи контексті, — тому його можна викликати в умові.

## 9. Скільки коштує хук

Поява: один об'єкт `{ memoizedState, baseState, baseQueue, queue, next }`, для стану — ще об'єкт черги й замикання `dispatch`. Оновлення: клон цього об'єкта в робоче волокно та обхід черги. Це десятки наносекунд. Тому «забагато `useState`» — питання ладу в коді, а не швидкості.

Дорожчим буває інше: `useMemo` і `useCallback` порівнюють масив залежностей **кожен** рендер і тримають у пам'яті старе значення. Для дешевого обчислення це збиток. Корисні вони, коли результат або дорого рахувати, або його тотожність потрібна далі: для `memo`, для залежностей ефекту.

## 10. Читати замикання як знімки

Майже всі «дивні» випадки з хуками пояснює одна картинка: кожен рендер — окремий кадр зі своїми константами, а обробники й ефекти належать **своєму** кадрові.

```jsx
const seen = [];
const App = () => {
  const [n, setN] = useState(0);
  const latest = useRef(n);
  useEffect(() => void (latest.current = n));
  const later = async () => {
    await sleep(60);
    seen.push({ closure: n, latest: latest.current });
    setN((now) => {
      seen.push({ updater: now });
      return now + 10;
    });
  };
  return <><button onClick={() => setN(n + 1)}>add</button><button onClick={later}>later</button><b>{n}</b></>;
};
await render(<App />);
const [add, later] = document.querySelectorAll("button");
later.click();
add.click();
await settle();
add.click();
await sleep(150);
console.log(seen, $("b").textContent);
```

```text
[{ closure: 0, latest: 2 }, { updater: 2 }] 12
```

Три різні відповіді на питання «скільки зараз»:

| Звідки | Що отримаємо | Коли це потрібно |
|---|---|---|
| замикання | значення **в мить натискання** | «надіслати те, що я бачив» |
| `ref` | останнє зафіксоване | опитування, таймери |
| функція оновлення | останнє в черзі | обчислити нове з поточного |

Жодна не «правильна» сама собою. Кнопка «Купити за 100 ₴» мусить надіслати саме 100 — ціну, яку людина бачила, навіть якщо за мить прийшла нова. Тут «застаріле замикання» — не вада, а вимога.

## Ключовий приклад: стан, що залежить від пропсів

Змінили список — скинути вибір.

**Спосіб 1 — ефект.** Кадр зі старим вибором і новим списком усе ж намалювався б (або принаймні зайвий повний рендер із дітьми).

**Спосіб 2 — `setState` під час рендеру.** Діти не бачать проміжного стану.

**Спосіб 3 — `key`.** Новий список — новий екземпляр; нічого писати.

```jsx
const seen = [];
const Row = ({ items, picked }) => {
  seen.push(items[picked] ?? "nothing");
  return null;
};
const ByEffect = ({ items }) => {
  const [picked, setPicked] = useState(0);
  useEffect(() => setPicked(0), [items]);
  return <><button onClick={() => setPicked(1)}>pick</button><Row items={items} picked={picked} /></>;
};
const InRender = ({ items }) => {
  const [previous, setPrevious] = useState(items);
  const [picked, setPicked] = useState(0);
  if (items !== previous) {
    setPrevious(items);
    setPicked(0);
  }
  return <><button onClick={() => setPicked(1)}>pick</button><Row items={items} picked={picked} /></>;
};
const Plain = ({ items }) => {
  const [picked, setPicked] = useState(0);
  return <><button onClick={() => setPicked(1)}>pick</button><Row items={items} picked={picked} /></>;
};
const one = ["tea", "jam"];
const two = ["ice"];
await render(<ByEffect items={one} />);
await click("pick");
seen.length = 0;
await render(<ByEffect items={two} />);
console.log("effect   ", seen);
await render(<InRender items={one} />);
await click("pick");
seen.length = 0;
await render(<InRender items={two} />);
console.log("in render", seen);
await render(<Plain key="one" items={one} />);
await click("pick");
seen.length = 0;
await render(<Plain key="two" items={two} />);
console.log("key      ", seen);
```

```text
effect    ["nothing", "ice"]
in render ["ice"]
key       ["ice"]
```

**Урок:** ефект запізнюється на один показ. `key` — найпростіше, якщо скинути треба все.

## Кілька способів зрозуміти

- **Камера схову без номерів.** Речі видають у тому порядку, у якому здавали. Пропустили одну — усім дістануться чужі.
- **Магнітна стрічка.** Поява записує, оновлення перемотує на початок і читає.
- **Масив і лічильник** — як у [02-build-your-own-react.md](02-build-your-own-react.md); зв'язний список — те саме, але дешевше дописувати.

## Передбачте

1. `useState(compute())` проти `useState(compute)`.

*Міркування:* перше рахує щорендеру й викидає; друге — раз.

2. `setF(myFunction)` — що в стані?

*Міркування:* **результат** `myFunction(старий)`: функцію сприйнято як оновлення. Треба `setF(() => myFunction)`.

3. `useMemo` із сотнею різних залежностей по черзі: скільки значень пам'ятає?

*Міркування:* одне, останнє.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Хук після раннього `return` | менше хуків | усі хуки — на початку |
| Рахувати виклики компонента як «рендери на екрані» | зайва тривога | Profiler |
| `setParent` під час рендеру дитини | попередження | подія або ефект |
| Побічне у функції оновлення | двічі у `StrictMode` і під час перебазування | чиста |

## Шпаргалка

- `fiber.memoizedState → hook → next`.
- Порядок = тотожність.
- Оновлення застосовують у рендері; виняток — швидкий шлях.
- `Object.is` — і для стану, і для залежностей.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки місць у списку займають `useState`, `useContext`, `useEffect`, `useContext`, `useRef`?

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів викликано `init`?

```jsx
let calls = 0;
const init = () => {
  calls++;
  return 0;
};
const App = () => {
  const [a, setA] = useState(init);
  const [b] = useState(init());
  return <button onClick={() => setA(a + 1)}>{a}{b}</button>;
};
await render(<App />);
$("button").click();
await settle();
console.log(calls);
```

**3.** Мутували стан і поклали той самий об'єкт. Що на екрані?

```jsx
const App = () => {
  const [cart, setCart] = useState({ n: 1 });
  return <button onClick={() => { cart.n++; setCart(cart); }}>{cart.n}</button>;
};
await render(<App />);
$("button").click();
await settle();
console.log(text());
```

### Рівень 3. Написати

**4.** Реалізуйте кільцеву чергу: `enqueue(queue, update)` і `drain(queue)` — масив від першого.

**5.** Хук `useWhyRender(props)`: які пропси змінилися з минулого разу.

### Рівень 4. Глибше

**6.** Чому React не дає хукам імен, як `useState("count", 0)`?

### Відповіді

1. Три: контексти не займають.

2. `3`. `init` як функція — раз; `init()` — на кожен із двох рендерів.

3. `1`. Швидкий шлях: `Object.is(cart, cart)` — істина, рендеру немає.

4. Один з розв'язків:

   ```jsx
   const enqueue = (queue, update) => {
     if (queue.pending === null) update.next = update;
     else {
       update.next = queue.pending.next;
       queue.pending.next = update;
     }
     queue.pending = update;
   };
   const drain = (queue) => {
     const last = queue.pending;
     queue.pending = null;
     const list = [];
     if (last) {
       let update = last.next;
       do {
         list.push(update.value);
         update = update.next;
       } while (update !== last.next);
     }
     return list;
   };
   const queue = { pending: null };
   for (const value of ["a", "b", "c"]) enqueue(queue, { value });
   console.log(queue.pending.value, queue.pending.next.value, drain(queue), drain(queue));
   ```

   ```text
   c a ["a", "b", "c"] []
   ```
   Один вказівник дає і кінець, і початок; дві черги з'єднують за чотири присвоєння.

5. Один з розв'язків:

   ```jsx
   const useWhyRender = (props) => {
     const previous = useRef(props);
     useEffect(() => {
       const changed = Object.keys({ ...previous.current, ...props }).filter((key) => !Object.is(previous.current[key], props[key]));
       if (changed.length) console.log("changed:", changed);
       previous.current = props;
     });
   };
   const Row = (props) => {
     useWhyRender(props);
     return null;
   };
   await render(<Row id={1} style={{ top: 0 }} />);
   await render(<Row id={1} style={{ top: 0 }} />);
   ```

   ```text
   changed: ["style"]
   ```
   `id` той самий, а `style` — новий об'єкт. Ось чому `memo` не допомагав.

6. Імена зіткнулися б: два виклики одного власного хука в компоненті принесли б однакові. Довелося б складати шляхи, і кожен хук знав би, звідки його кличуть. Порядок викликів унікальний сам собою і нічого не просить від автора — ціна: його не можна міняти.
