# Дерево волокон: два дерева, прапорці, пропуск

Сторінка на п'ять тисяч компонентів, а натиснули лічильник у кутку. React не обходить усі п'ять тисяч: він іде рівно туди, де щось змінилося. Як він це знає, не зазирнувши всюди?

Пов'язані нотатки: [02-build-your-own-react.md](02-build-your-own-react.md), [05-react-lanes.md](05-react-lanes.md), [11-performance.md](../11-performance.md), [[React зсередини — зміст]].

---

## 1. Що у волокні

| Поле | Що це |
|---|---|
| `tag` | вид: функція 0, клас 1, корінь 3, вузол 5, текст 6, `Suspense` 13… |
| `type`, `key` | тотожність |
| `stateNode` | вузол DOM, екземпляр класу або корінь |
| `return`, `child`, `sibling`, `index` | місце в дереві |
| `pendingProps`, `memoizedProps` | нові й торішні пропси |
| `memoizedState` | список хуків (функція) або стан |
| `updateQueue` | ефекти, оновлення |
| `lanes`, `childLanes` | чи є робота тут; чи є нижче |
| `flags`, `subtreeFlags`, `deletions` | що зробити у фіксації: тут; нижче; кого прибрати |
| `alternate` | близнюк в іншому дереві |

Три пари «тут / нижче» — і є відповідь на питання з початку.

## 2. Два дерева

Далі `fiberOf` і `rootOf` — ті самі помічники з [01-react-internals-map.md](01-react-internals-map.md).

```jsx
import { fiberOf, rootOf } from "./fiber.js";

let setN;
const App = () => {
  const [n, set] = useState(0);
  setN = set;
  return <p>{n}</p>;
};
await render(<App />);
const root = rootOf(fiberOf($("p"))).stateNode;
const seen = [];
for (let i = 1; i <= 4; i++) {
  seen.push(root.current);
  setN(i);
  await settle();
}
console.log(seen.map((fiber) => seen.indexOf(fiber)));
console.log(root.current.alternate.alternate === root.current);
```

```text
[0, 1, 0, 1]
true
```

Корінь (`root.current`) показує то на одне дерево, то на інше: 0, 1, 0, 1. Робоче дерево збирають із волокон **позаминулого** разу — нових об'єктів майже не створюють. Фіксація — це одне присвоєння `root.current = finishedWork`.

## 3. Вниз і вгору

`performUnitOfWork` для кожного волокна:

- **`beginWork`** (вниз): чи можна пропустити? Ні — викликати компонент, порівняти дітей, повернути першу дитину.
- **`completeWork`** (вгору, коли дітей більше немає): створити вузол DOM, приєднати до нього готових дітей, зібрати `subtreeFlags`.

```jsx
const order = [];
const Box = ({ name, children }) => {
  order.push(`begin ${name}`);
  return <div data-n={name} ref={() => void order.push(`attach ${name}`)}>{children}</div>;
};
await render(
  <Box name="a">
    <Box name="b"><Box name="c" /></Box>
    <Box name="d" />
  </Box>,
);
console.log(order.join(", "));
```

```text
begin a, begin b, begin c, begin d, attach c, attach b, attach d, attach a
```

Початок — згори, приєднання — знизу. Нове піддерево збирається **поза сторінкою** й вставляється одним `appendChild`.

## 4. Пропуск (bailout)

`setState` позначає лейном своє волокно й `childLanes` усіх батьків аж до кореня. Рендер іде від кореня й у кожному волокні питає:

1. Пропси **ті самі за посиланням**, контекст не змінився, `lanes` порожні? → компонент не викликати.
2. Ще й `childLanes` порожні? → усю гілку пропустити, навіть не заходячи.

```jsx
import { fiberOf } from "./fiber.js";

const log = [];
const Leaf = ({ name }) => {
  const [n, setN] = useState(0);
  log.push(name);
  return <button onClick={() => setN(n + 1)}>{name}</button>;
};
const Side = () => {
  log.push("Side");
  return <section><Leaf name="x" /><Leaf name="y" /></section>;
};
const App = () => {
  log.push("App");
  return <main id="app"><Side /><aside><Leaf name="z" /></aside></main>;
};
await render(<App />);
const before = fiberOf($("aside")).child;
log.length = 0;
await click("x");
console.log(log);
console.log("aside's child fiber untouched:", before === fiberOf($("aside")).child);
```

```text
["x"]
aside's child fiber untouched: true
```

Працював лише `x`. `App` і `Side` React **відвідав** (їхні `childLanes` не порожні), але не викликав. У гілку `aside` не заходив узагалі.

## 5. «Ті самі пропси» — за посиланням

```jsx
const count = {};
const Child = ({ id }) => {
  count[id] = (count[id] ?? 0) + 1;
  return null;
};
const Memo = memo(Child);
const constant = <Child id="constant" />;
const Parent = ({ children }) => {
  const [n, setN] = useState(0);
  return (
    <button onClick={() => setN(n + 1)}>
      go
      <Child id="inline" />
      <Memo id="memo" />
      {constant}
      {children}
    </button>
  );
};
await render(<Parent><Child id="children" /></Parent>);
await click("go");
await click("go");
console.log(count);
```

```text
{ inline: 3, memo: 1, constant: 1, children: 1 }
```

`<Child id="inline" />` щоразу створює **новий** об'єкт пропсів — навіть із тим самим вмістом. Решта троє — той самий елемент або `memo`, що порівнює поля. Тому «стан донизу, вміст — через `children`» працює без жодного `memo`.

## 6. Прапорці

Рендер нічого не змінює в DOM — лише ставить біти: `Placement` 2, `Update` 4, `ChildDeletion` 16, `Ref` 512, `Passive` 2048… Після `completeWork` батько має `subtreeFlags` — об'єднання всіх бітів знизу. Фіксація спускається лише туди, де там не нуль.

```jsx
const bits = { Placement: 2, Update: 4, ChildDeletion: 16, Snapshot: 1024, Passive: 2048 };
const merge = (fiber) => fiber.children.reduce((all, child) => all | child.flags | merge(child), 0);
const fiber = (flags, ...children) => ({ flags, children });
const tree = fiber(0, fiber(0, fiber(bits.Update)), fiber(0, fiber(0)));
const names = (mask) => Object.keys(bits).filter((name) => mask & bits[name]);
console.log(names(merge(tree)), names(merge(tree.children[0])), names(merge(tree.children[1])));
```

```text
["Update"] ["Update"] []
```

Бітові маски тут не заради економії пам'яті: «чи є нижче щось із цього набору» — одна операція `&`.

## 7. Ціна обходу: що від чого залежить

Тепер можна відповісти кількісно. Нехай на сторінці N волокон, оновлення сталося в одному компоненті на глибині d, а його піддерево має k волокон, які не вдалося пропустити.

- **Позначити** шлях угору: d кроків.
- **Спуститися** до місця: d волокон, і в кожного — перегляд прямих дітей (їх треба клонувати в робоче дерево, щоб мати куди вказати).
- **Виконати**: k викликів компонентів.
- **Зафіксувати**: лише волокна з прапорцями.

N у формулі немає. Ось чому «великий застосунок» сам собою не повільний, а «стан високо в дереві» — повільний: k стає майже N. Це й є вся теорія оптимізації React в одному рядку: **зменшуйте k**. Засобів три, і вони випливають із розділів вище:

1. Опустити стан — k менше, бо менше піддерево.
2. Передати незмінне через `children` — елементи ті самі, пропуск спрацює.
3. `memo` чи компілятор — пропуск там, де елементи створюють наново.

```jsx
let calls = 0;
const Node = ({ depth }) => {
  calls++;
  return depth ? <><Node depth={depth - 1} /><Node depth={depth - 1} /></> : null;
};
const Counter = ({ children }) => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}{children}</button>;
};
const High = () => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}<Node depth={9} /></button>;
};
const measure = async (name, element) => {
  await render(element);
  calls = 0;
  $("button").click();
  await settle();
  console.log(name.padEnd(18), calls);
};
await measure("state above", <High key="a" />);
await measure("state beside", <Counter key="b"><Node depth={9} /></Counter>);
```

```text
state above        1023
state beside       0
```

Дерево те саме — 1023 компоненти. Різниця лише в тому, хто створив елемент `<Node>`.

## 8. Пам'ять: чому волокна не накопичуються

Двох дерев бояться через пам'ять. Насправді їх завжди щонайбільше два: `alternate` перевикористовується, а не створюється. Волокно без змін узагалі не має пари, доки його вперше не відвідають під час оновлення. Видалене волокно React від'єднує (`detachFiber`): обнуляє `return`, `child`, `memoizedState`, `stateNode`, — щоб випадкове посилання на один вузол DOM не втримало в пам'яті всю стару сторінку.

Витоки в застосунках на React майже завжди з іншого: ефект без прибирання тримає слухача, слухач — замикання, замикання — дані старого екрана. У знімку пам'яті браузера такий ланцюг починається зі слова `EventListener` або `Timeout`, а не з `FiberNode`.

## 9. Подивитися на власні очі

- **React DevTools → Components**: дерево волокон без вузлів DOM; праворуч — `memoizedProps` і список хуків за порядком.
- **Profiler → «Why did this render»**: пояснює словами те, що ви тепер можете назвати причинами: пропси, стан, контекст, батько.
- У консолі: виділіть елемент, тоді `$0[Object.keys($0).find((key) => key.startsWith("__reactFiber$"))]` — і ходіть полями `return`, `memoizedState`. Для навчання чудово, для коду — ніколи: назви змінюються без попередження.

## Ключовий приклад: важкий вміст під частим станом

Кольоровий заголовок міняється на кожен рух повзунка, а під ним — важка таблиця.

**Спосіб 1 — спустити стан** у маленький компонент. Таблиці в ньому немає.

**Спосіб 2 — таблиця через `children`.** Елемент створив батько, який не перемальовується.

**Спосіб 3 — `memo`.** Порівняння пропсів щоразу; легко зламати новим об'єктом.

```jsx
let heavy = 0;
const Heavy = () => {
  heavy++;
  return <table />;
};
const measure = async (name, App) => {
  await render(<App key={name} />);
  heavy = 0;
  for (let i = 0; i < 3; i++) await click("paint");
  console.log(name.padEnd(9), heavy);
};
const Paint = ({ children }) => {
  const [hue, setHue] = useState(0);
  return <div style={{ color: `hsl(${hue} 50% 50%)` }}><button onClick={() => setHue(hue + 9)}>paint</button>{children}</div>;
};
await measure("naive", () => {
  const [hue, setHue] = useState(0);
  return <div style={{ color: `hsl(${hue} 50% 50%)` }}><button onClick={() => setHue(hue + 9)}>paint</button><Heavy /></div>;
});
await measure("moved", () => <><Paint /><Heavy /></>);
await measure("children", () => <Paint><Heavy /></Paint>);
const Fast = memo(Heavy);
await measure("memo", () => {
  const [hue, setHue] = useState(0);
  return <div style={{ color: `hsl(${hue} 50% 50%)` }}><button onClick={() => setHue(hue + 9)}>paint</button><Fast /></div>;
});
```

```text
naive     3
moved     0
children  0
memo      0
```

**Урок:** перші два способи прибирають причину: елемент лишається тим самим об'єктом. `memo` лікує наслідок.

## Кілька способів зрозуміти

- **Поштар.** `childLanes` — позначка на під'їзді «є листи». Немає позначки — можна не заходити.
- **Два полотна.** Мультиплікатор малює на другому аркуші, поки глядач бачить перший; потім аркуші міняють місцями.
- **Git.** `current` — гілка `main`. Робоче дерево — ваша гілка. Злиття — пересунути вказівник.

## Передбачте

1. `setN(n)` з тим самим значенням. Чи викличе React компонент?

*Міркування:* зазвичай ні. Інколи — раз, без дітей: див. [07-react-hooks-internals.md](07-react-hooks-internals.md).

2. Змінився контекст, а проміжний компонент обгорнуто в `memo`. Чи дійде зміна до читача?

*Міркування:* так: React сам позначає волокна, що читають контекст.

3. Чи вивільняє React пам'ять старого дерева відразу?

*Міркування:* ні, воно стане робочим наступного разу. Тому екземпляр може тримати ще один старий набір пропсів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `memo`, а в пропсах `style={{}}` | порівняння марне | сталий об'єкт або React Compiler |
| Стан високо «про всяк випадок» | велика гілка працює | ближче до місця вжитку |
| Вимірювати кількість рендерів замість часу | оптимізація дешевого | Profiler |
| Компонент усередині компонента | новий `type` щоразу → екземпляр знищено | винести назовні |

## Шпаргалка

- `beginWork` ↓, `completeWork` ↑, `current` ⇄ `alternate`.
- Пропуск: ті самі `props` (===), немає лейнів, контекст той самий.
- `childLanes`, `subtreeFlags` — «чи є щось нижче».
- Сталий елемент — найдешевший `memo`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що означає `lanes === 0`, а `childLanes !== 0`?

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів викличеться `Child`?

```jsx
let calls = 0;
const Child = () => {
  calls++;
  return null;
};
const child = <Child />;
const App = () => {
  const [n, setN] = useState(0);
  return <div><button onClick={() => setN(n + 1)}>go</button>{n % 2 ? <p>{child}</p> : <p>{child}</p>}</div>;
};
await render(<App />);
await click("go");
await click("go");
console.log(calls);
```

**3.** А якщо одну з гілок замінити на `<section>{child}</section>`?

```jsx
let calls = 0;
const Child = () => {
  calls++;
  return null;
};
const child = <Child />;
const App = () => {
  const [n, setN] = useState(0);
  return <div><button onClick={() => setN(n + 1)}>go</button>{n % 2 ? <section>{child}</section> : <p>{child}</p>}</div>;
};
await render(<App />);
await click("go");
await click("go");
console.log(calls);
```

### Рівень 3. Написати

**4.** За волокном кореня порахуйте, скільки компонентів-функцій на сторінці, без рекурсії.

### Рівень 4. Глибше

**5.** Чому React перемальовує дітей за замовчуванням, а не порівнює пропси скрізь?

### Відповіді

1. Сам компонент чистий, але десь нижче є робота: зайти, не викликаючи.

2. `1`. Обидві гілки дають `<p>` на тому самому місці, а дитина — той самий об'єкт.

3. `3`. Інший тип батька — нове піддерево; сталий елемент не рятує екземпляра.

4. Один з розв'язків:

   ```jsx
   import { fiberOf, rootOf } from "./fiber.js";

   const countComponents = (root) => {
     let count = 0;
     let f = root;
     while (true) {
       if (typeof f.type === "function") count++;
       if (f.child) {
         f = f.child;
         continue;
       }
       while (!f.sibling) {
         if (f === root || !f.return) return count;
         f = f.return;
       }
       f = f.sibling;
     }
   };
   const Dot = () => <i />;
   const Row = () => <p><Dot /><Dot /></p>;
   await render(<><Row /><Row /></>);
   console.log(countComponents(rootOf(fiberOf($("p")))));
   ```

   ```text
   6
   ```
   Це той самий обхід, що в `performUnitOfWork` і `completeUnitOfWork`.

5. Поверхове порівняння коштує на **кожному** компоненті, а користь є лише там, де пропси справді ті самі; новий об'єкт чи функція в пропсах робить його марним. І він приховував би мутації: код, що працював би випадково. React Compiler розв'язує це інакше: робить сталими самі елементи під час збірки ([13-react-compiler.md](13-react-compiler.md)).
