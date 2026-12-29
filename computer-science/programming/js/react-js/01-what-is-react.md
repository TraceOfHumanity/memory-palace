# React: інтерфейс як функція від стану

Є сторінка з кошиком. Натиснули «додати» — треба змінити лічильник у шапці, рядок у списку, суму, сховати напис «порожньо», увімкнути кнопку «оплатити». П'ять місць, і забути одне з них дуже легко. React пропонує інше: **опишіть, як виглядає сторінка для даного стану**, а змінити її — вже його робота.

```text
UI = f(state)
```

Пов'язані нотатки: [02-jsx.md](02-jsx.md), [04-rendering.md](04-rendering.md), [Хуки React — зміст](hooks/Хуки%20React%20—%20зміст.md).

## 1. Два способи мислити

**Імперативно** — перелічити кроки: знайди вузол, зміни текст, додай клас. Кожна подія мусить знати про всі місця, яких вона торкається.

**Декларативно** — описати результат. Подія міняє лише дані:

```jsx
const App = () => {
  const [items, setItems] = useState([]);
  return (
    <>
      <h1>Cart: {items.length}</h1>
      {items.length === 0 ? (
        <p>empty</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      <button disabled={items.length === 0}>pay</button>
      <button onClick={() => setItems([...items, `tea ${items.length + 1}`])}>add</button>
    </>
  );
};
await render(<App />);
console.log(html());
await click("add");
console.log(html());
```

```text
<h1>Cart: 0</h1><p>empty</p><button disabled="">pay</button><button>add</button>
<h1>Cart: 1</h1><ul><li>tea 1</li></ul><button>pay</button><button>add</button>
```

Один `setItems` — і чотири місця сторінки узгоджені. Їх не «оновили»: їх **описали заново**, а React знайшов різницю.

## 2. Три дійові особи

| Що | Приклад | Природа |
|---|---|---|
| **компонент** | `Cart` | функція |
| **елемент** | `<Cart />` | звичайний об'єкт — опис «тут має бути Cart» |
| **вузол DOM** | `<div>` на сторінці | справжній об'єкт браузера |

```jsx
const Hello = ({ name }) => <b>{name}</b>;
const element = <Hello name="Ann" />;
console.log(typeof Hello, "|", typeof element, element.type === Hello, element.props);
await render(element);
console.log($("b") instanceof HTMLElement, html());
```

```text
function | object true { name: "Ann" }
true <b>Ann</b>
```

Написати `<Hello />` — **не** викликати функцію. Це замовлення; викличе її React, коли вирішить малювати.

## 3. Що відбувається після `setState`

1. **Запит.** `setItems(next)` ставить оновлення в чергу.
2. **Рендер.** React викликає компонент і отримує нове дерево елементів.
3. **Порівняння.** Нове дерево звіряється з попереднім.
4. **Фіксація.** У DOM вносяться лише відмінності.

```jsx
const App = () => {
  const [n, setN] = useState(0);
  return (
    <>
      <h1>title</h1>
      <p>{n}</p>
      <button onClick={() => setN(n + 1)}>add</button>
    </>
  );
};
await render(<App />);
const changes = [];
const observer = new MutationObserver((records) =>
  changes.push(...records.map((r) => `${r.type} in <${r.target.parentNode.localName}>`)),
);
observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
await click("add");
console.log(changes);
```

```text
["characterData in <p>"]
```

Описали три елементи — змінився один текстовий вузол. Докладно — [04-rendering.md](04-rendering.md).

## 4. Чотири правила, з яких випливає решта

1. **Рендер чистий.** Ті самі пропси й стан — той самий опис; нічого зовні не змінюємо. Запити, таймери, запис у сховище — в [обробниках](07-events-and-forms.md) та [ефектах](hooks/05-useEffect.md).
2. **Стан незмінний.** Не правимо об'єкт, а даємо новий: так React бачить зміну.
3. **Дані течуть униз.** Батько передає пропси дитині; дитина повідомляє вгору викликом функції.
4. **Хуки — лише на верхньому рівні** компонента чи іншого хука ([01-rules-of-hooks.md](hooks/01-rules-of-hooks.md)).

Більшість «дивних» помилок React — порушення одного з чотирьох.

## 5. Бібліотека, а не каркас

React уміє одне: з компонентів і стану зробити інтерфейс. Чого в ньому **немає**:

| Потреба | Чим закривають |
|---|---|
| адреси й сторінки | React Router, TanStack Router, каркас |
| запити й кеш | TanStack Query, SWR, каркас |
| сервер, збірка сторінок | Next.js, React Router у режимі каркаса |
| збірка | Vite |
| стилі | CSS Modules, Tailwind |
| форми зі складною перевіркою | React Hook Form, Zod |

Сам React — це два пакети: `react` (компоненти, стан, хуки) і `react-dom` (малювання у браузер). Замініть другий — і ті самі ідеї малюють мобільний застосунок (React Native) чи відео (Remotion).

Вибір інструментів — [15-ecosystem-and-architecture.md](15-ecosystem-and-architecture.md).

## 6. Почати проєкт

Застосунок без сервера:

```bash
npm create vite@latest my-app -- --template react-ts
```

Точка входу:

```jsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

`createRoot` бере порожній вузол і віддає його React. Усередині цього вузла DOM руками не чіпаємо.

Потрібні сервер, пошукові системи, швидке перше відкриття — почніть із каркаса ([10-server.md](10-server.md)).

## 7. `StrictMode`: навмисна прискіпливість

У розробці він викликає компоненти **двічі** й двічі запускає кожен ефект, щоб нечистий код виявив себе одразу:

```jsx
let visits = 0;
const Impure = () => {
  visits++;
  return <p>visit {visits}</p>;
};
await render(<Impure />);
console.log(text());
visits = 0;
await render(
  <StrictMode>
    <Impure />
  </StrictMode>,
);
console.log(text());
```

```text
visit 1
visit 2
```

Чистий компонент показав би те саме. У готовій збірці подвоєння немає. Не вимикайте `StrictMode`, коли «запит іде двічі», — полагодьте прибирання ефекту.

## 8. Коли React не потрібен

- Сторінка, де майже нічого не змінюється: стаття, візитівка. Вистачить HTML і кількох рядків JavaScript.
- Один віджет на готовій сторінці: інколи простіше без бібліотеки або з меншою.
- Гра чи графіка, що малює щокадру: стан поза React, а React — для меню довкола.

React окупається, коли **багато стану** відбивається в **багатьох місцях**.

## Кілька способів зрозуміти

**1. Як таблиця Excel.** Змінили клітинку — формули перерахувалися. Ви не ходите по аркушу й не правите суми.

**2. Як кіно.** Кожен рендер — нерухомий кадр для одного стану. Рух — це послідовність кадрів, а не зміна кадру.

**3. Як архітектор і будівельники.** Ви віддаєте нове креслення цілком. Бригада порівнює його зі старим і переносить одну стіну, а не зводить будинок наново.

### Ключовий приклад: лічильник вибраного — трьома способами

Рядки з прапорцями, лічильник і кнопка «зняти все».

```jsx
const names = ["tea", "mug", "jam"];
const check = async (title, clear) => {
  const boxes = [...document.querySelectorAll("main input")];
  boxes[0].click();
  boxes[2].click();
  await settle();
  const before = $("output").textContent;
  clear();
  await settle();
  console.log(
    title.padEnd(11),
    before,
    "→",
    $("output").textContent,
    "| ticked:",
    boxes.filter((box) => box.checked).length,
  );
};

const Manual = () => {
  const box = useRef(null);
  useEffect(() => {
    const node = box.current;
    let count = 0;
    node.innerHTML =
      names.map(() => `<input type="checkbox">`).join("") + "<output>0</output><button>clear</button>";
    node.addEventListener("change", (event) => {
      count += event.target.checked ? 1 : -1;
      node.querySelector("output").textContent = count;
    });
    node.querySelector("button").addEventListener("click", () => {
      node.querySelectorAll("input").forEach((input) => (input.checked = false));
    });
  }, []);
  return <div ref={box} />;
};
await render(<Manual />);
await check("by hand", () => $("button").click());

const Copied = () => {
  const [ticked, setTicked] = useState([]);
  const [count, setCount] = useState(0);
  const toggle = (name) => {
    const isOn = ticked.includes(name);
    setTicked(isOn ? ticked.filter((x) => x !== name) : [...ticked, name]);
    setCount(count + (isOn ? -1 : 1));
  };
  return (
    <>
      {names.map((name) => (
        <input key={name} type="checkbox" checked={ticked.includes(name)} onChange={() => toggle(name)} />
      ))}
      <output>{count}</output>
      <button onClick={() => setTicked([])}>clear</button>
    </>
  );
};
await render(<Copied />);
await check("copied", () => $("button").click());

const Derived = () => {
  const [ticked, setTicked] = useState([]);
  const toggle = (name) =>
    setTicked(ticked.includes(name) ? ticked.filter((x) => x !== name) : [...ticked, name]);
  return (
    <>
      {names.map((name) => (
        <input key={name} type="checkbox" checked={ticked.includes(name)} onChange={() => toggle(name)} />
      ))}
      <output>{ticked.length}</output>
      <button onClick={() => setTicked([])}>clear</button>
    </>
  );
};
await render(<Derived />);
await check("derived", () => $("button").click());
```

```text
by hand     2 → 2 | ticked: 0
copied      2 → 2 | ticked: 0
derived     2 → 0 | ticked: 0
```

- **Руками** — кнопка зняла прапорці, а про лічильник забули.
- **React із двома станами** — та сама помилка в новому одязі: дві правди, які треба узгоджувати.
- **Один стан, решта — обчислена** ✓ — розійтися нічому.

**Урок:** React не рятує сам собою. Рятує думка «**один стан, усе інше з нього випливає**».

### Передбачте

1. `const x = <Heavy />;` — чи виконається `Heavy`? 2. Змінили звичайну змінну `let n` у компоненті. Чи оновиться екран? 3. Чи перемальовує React увесь DOM після `setState`?

*Міркування:* 1 — ні, це лише об'єкт. 2 — ні: React знає тільки про `set…`; до того ж `let` починається заново щорендеру. 3 — ні: лише відмінності.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `Hello()` замість `<Hello />` | хуки дитини стають хуками батька | `<Hello />` |
| `document.querySelector(…).textContent = …` | React перезапише або зламається | стан |
| копія того, що можна обчислити | розходження | рахувати в рендері |
| запит у тілі компонента | запит щорендеру | каркас, бібліотека, ефект |
| вимкнути `StrictMode`, щоб «не було двічі» | помилка лишилася | чистий рендер, прибирання |
| React для статичної сторінки | зайві кілобайти | HTML |

## Шпаргалка

```text
UI = f(state)       описуємо стан екрана, а не кроки його зміни
компонент — функція;   <X /> — об'єкт-опис;   DOM — результат
setState → рендер → порівняння → фіксація
чистий рендер · незмінний стан · дані вниз, події вгору · хуки зверху
react — ідеї,  react-dom — браузер,  решта — екосистема
```

## Задачі для закріплення

### Рівень 1. Модель

**1.** Чи викличеться `Loud`?

```jsx
const Loud = () => {
  console.log("called");
  return null;
};
const element = <Loud />;
console.log("made");
await render(<p>{false && element}</p>);
```

**2.** Звичайна змінна замість стану: що покаже кнопка?

```jsx
const A = () => {
  let n = 0;
  return (
    <button
      onClick={() => {
        n++;
        console.log("n", n);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n0");
await click("n0");
console.log(text());
```

**3.** Скільки разів виконається компонент після двох `set` в одному кліку?

```jsx
let r = 0;
const A = () => {
  r++;
  const [a, sa] = useState(0);
  const [b, sb] = useState(0);
  return (
    <button
      onClick={() => {
        sa(1);
        sb(1);
      }}
    >
      go
    </button>
  );
};
await render(<A />);
r = 0;
await click("go");
console.log(r);
```

**4.** Компонент чи елемент: `App`, `<App />`, `App.name`, `<div />`?

**5.** Чи зміниться вже створений елемент?

```jsx
const e = <p>hi</p>;
try {
  ("use strict");
  e.props.children = "bye";
} catch (x) {
  console.log(x.name);
}
console.log(e.props.children);
```

### Рівень 2. Мислення

**6.** Перелічіть мінімальний стан: список товарів із сервера, текст пошуку, знайдені товари, їх кількість, «нічого не знайдено».

**7.** Перепишіть декларативно: «показати `spinner`, після відповіді сховати, показати `data` або `error`».

```jsx
const View = ({ status, data }) =>
  status === "loading" ? <p>spinner</p> : status === "error" ? <p>failed</p> : <p>{data}</p>;
for (const p of [{ status: "loading" }, { status: "error" }, { status: "ok", data: "tea" }]) {
  await render(<View {...p} />);
  console.log(text());
}
```

**8.** Світлофор: стан і функція від нього.

```jsx
const next = { red: "green", green: "yellow", yellow: "red" };
const A = () => {
  const [c, set] = useState("red");
  return <button onClick={() => set(next[c])}>{c}</button>;
};
await render(<A />);
await click("red");
await click("green");
await click("yellow");
console.log(text());
```

**9.** Дві копії одного компонента: чи спільний стан?

```jsx
const C = () => {
  const [n, set] = useState(0);
  return <button onClick={() => set(n + 1)}>{`n${n}`}</button>;
};
await render(
  <>
    <C />
    <C />
  </>,
);
await click("n0");
console.log(text());
```

**10.** Два корені на одній сторінці: чи можна?

```jsx
const box = document.body.appendChild(document.createElement("div"));
createRoot(box).render(<i>second</i>);
await render(<b>first</b>);
await settle();
console.log(text(), box.textContent);
```

### Рівень 3. Рішення

**11.** Сайт-блог на сто статей, коментарі знизу. Чи потрібен React?

**12.** Колега каже: «віртуальний DOM швидший за справжній». Так?

**13.** Чому React не стежить за полями стану, як Vue?

**14.** Старий віджет карти хоче сам керувати вузлом. Як ужити його в React?

### Відповіді

1. `made`

   Елемент створено, та React його не отримав: `false && …` дало `false`.

2. Результат:

   ```text
   n 1
   n 2
   n0
   ```

   Змінна росте, але React про це не знає.

3. `1`

   Оновлення однієї події об'єднуються.

4. Компонент; елемент; рядок; елемент (його `type` — рядок `"div"`).

5. Результат:

   ```text
   TypeError
   hi
   ```

   Елементи заморожено. Інший вигляд — інший елемент.

6. Дві речі: товари й текст пошуку. Решта обчислюється.

7. Результат:

   ```text
   spinner
   failed
   tea
   ```

8. `red`

9. `n1n0`

   Стан належить місцю в дереві, а не функції.

10. `first second`

   Так — для поступового переходу старої сторінки на React.

11. Статті — готовий HTML (генератор або каркас зі статичною збіркою). React доречний лише для острова з коментарями.

12. Ні. Порівняння — **додаткова** робота; найшвидше — точково змінити потрібний вузол. Виграш у тому, що простий код «опиши все» лишається достатньо швидким.

13. Він обрав простішу модель: виклич функцію знову й порівняй. Ціна — зайві рендери, які інколи треба обмежувати; виграш — звичайні значення JavaScript без обгорток. Порівняння — в [04-rendering.md](04-rendering.md).

14. Дати йому порожній `<div ref>` без дітей, створити в ефекті, знищити у прибиранні. React не чіпає вмісту вузла, про дітей якого не знає.
