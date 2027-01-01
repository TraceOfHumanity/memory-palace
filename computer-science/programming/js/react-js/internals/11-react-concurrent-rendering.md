# Конкурентний рендер і його пастки

Рендер можуть почати, кинути, почати знову — і виконати іншу роботу посередині. Більшість коду цього не помічає. Не помічає, доки правила чистоти дотримано. Тут — що саме ламається, коли ні.

Пов'язані нотатки: [05-react-lanes.md](05-react-lanes.md), [11-useSyncExternalStore.md](../hooks/11-useSyncExternalStore.md), [01-rules-of-hooks.md](../hooks/01-rules-of-hooks.md), [[React зсередини — зміст]].

---

## 1. Що нового для вашого коду

| Раніше | Тепер |
|---|---|
| почав рендер — закінчив | можуть кинути |
| між компонентами одного рендеру нічого не сталося | міг пройти клік, таймер |
| один рендер → одна фіксація | кілька рендерів → одна або жодної |

Вмикається це не саме: потрібен перехід, `useDeferredValue` або `Suspense`. Звичайний клік рендериться суцільно, як завжди.

## 2. Розрив

Якщо компоненти читають **зовнішню** змінну, а вона змінилася посеред рендеру, частина покаже старе, частина — нове. Це **розрив** (tearing).

```jsx
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const store = { value: 0 };
const Cell = ({ read }) => {
  busy(3);
  return <i>{read()}</i>;
};
const Grid = ({ read }) => Array.from({ length: 30 }, (_, i) => <Cell key={i} read={read} />);
const tear = async (name, useValue) => {
  store.value = 0;
  const App = () => {
    const [show, setShow] = useState(false);
    const read = useValue();
    return <><button onClick={() => startTransition(() => setShow(true))}>go</button>{show && <Grid read={read} />}</>;
  };
  await render(<App key={name} />);
  $("button").click();
  await sleep(40);
  store.value = 1;
  await sleep(250);
  const values = new Set([...document.querySelectorAll("i")].map((node) => node.textContent));
  console.log(name.padEnd(9), "different values on one screen:", values.size);
};
await tear("outside", () => () => store.value);
await tear("snapshot", () => {
  const [value] = useState(() => store.value);
  return () => value;
});
```

```text
outside   different values on one screen: 2
snapshot  different values on one screen: 1
```

Стан React розриву не має: його знімок робиться на весь рендер.

## 3. `useSyncExternalStore`

Ліки для зовнішніх сховищ. Що він робить усередині:

1. Читає знімок у рендері.
2. Перед фіксацією конкурентного рендеру **перевіряє** всі прочитані знімки. Змінився хоч один — рендерить наново, суцільно.
3. Оновлення від сховища — завжди Sync: їх не зробити переходом.

Останнє — ціна: сховище поза React не отримає переривного рендеру.

```jsx
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
let value = 0;
const listeners = new Set();
const store = {
  get: () => value,
  set: (next) => {
    value = next;
    listeners.forEach((listener) => listener());
  },
  subscribe: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
};
const Cell = () => {
  busy(3);
  return <i>{useSyncExternalStore(store.subscribe, store.get)}</i>;
};
const App = () => {
  const [show, setShow] = useState(false);
  return <><button onClick={() => startTransition(() => setShow(true))}>go</button>{show && Array.from({ length: 30 }, (_, i) => <Cell key={i} />)}</>;
};
await render(<App />);
$("button").click();
await sleep(40);
store.set(1);
await sleep(300);
console.log(new Set([...document.querySelectorAll("i")].map((node) => node.textContent)));
```

```text
Set(1) {"1"}
```

## 4. Знімок має бути сталим

`getSnapshot` порівнюють через `Object.is`. Новий об'єкт щоразу — «завжди змінилося»:

```jsx
console.error = (message) => seen.add(String(message).split(".")[0]);
const seen = new Set();
const todos = [{ done: true }, { done: false }];
const Bad = () => useSyncExternalStore(() => () => {}, () => todos.filter((todo) => todo.done)).length;
class Guard extends Component {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? "crashed" : this.props.children);
}
await render(<Guard><Bad /></Guard>);
console.log(text(), "|", [...seen][0]);
const Good = () => {
  const all = useSyncExternalStore(() => () => {}, () => todos);
  return all.filter((todo) => todo.done).length;
};
await render(<Good />);
console.log(text());
```

```text
crashed | The result of getSnapshot should be cached to avoid an infinite loop
1
```

## 5. Нечистий рендер

Покинутий рендер не має лишати слідів. Ось типовий слід — запис у `ref` під час рендеру:

```jsx
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Slow = () => {
  busy(3);
  return null;
};
const problems = [];
const App = () => {
  const [page, setPage] = useState("a");
  const [, poke] = useState(0);
  const inRender = useRef(page);
  const inEffect = useRef(page);
  inRender.current = page;
  useEffect(() => {
    inEffect.current = page;
  });
  const check = () => problems.push({ screen: $("p").textContent, inRender: inRender.current, inEffect: inEffect.current });
  return (
    <div>
      <button onClick={() => startTransition(() => setPage("b"))}>go</button>
      <button onClick={check}>check</button>
      <p>{page}</p>
      {page === "b" && Array.from({ length: 40 }, (_, i) => <Slow key={i} />)}
    </div>
  );
};
await render(<App />);
const [go, check] = document.querySelectorAll("button");
go.click();
await sleep(40);
check.click();
await sleep(300);
console.log(problems[0]);
```

```text
{ screen: "a", inRender: "b", inEffect: "a" }
```

На екрані `a`, а `ref`, записаний у рендері, уже каже `b`. Пишіть у `ref` в ефекті або обробнику; для «останньої версії функції» є [`useEffectEvent`](../hooks/07-useEffectEvent.md).

Дозволений виняток — одноразове `if (ref.current === null) ref.current = create()`.

## 6. Чого `StrictMode` шукає

У розробці він викликає двічі: тіло компонента, функції оновлення, `useMemo`, `useState(() => …)`. Чистій функції байдуже; нечиста видає себе.

```jsx
const list = ["tea"];
const Impure = () => {
  list.push("jam");
  return <p>{list.join()}</p>;
};
await render(<Impure />);
console.log("plain: ", text());
list.length = 1;
await render(<StrictMode><Impure /></StrictMode>);
console.log("strict:", text());
```

```text
plain:  tea,jam
strict: tea,jam,jam
```

Без `StrictMode` помилка чекала б на перший перерваний рендер — у користувача.

## 7. Мутація старого стану

```jsx
const App = ({ sortInPlace }) => {
  const [items] = useState(["b", "c", "a"]);
  const [, poke] = useState(0);
  const view = sortInPlace ? items.sort() : items.toSorted();
  return <button onClick={() => poke((n) => n + 1)}>{view.join("")}|{items.join("")}</button>;
};
await render(<App key="1" sortInPlace />);
console.log(text());
await render(<App key="2" />);
console.log(text());
```

```text
abc|abc
abc|bca
```

`sort()` у рендері змінив сам стан — і поточне дерево, і робоче бачать той самий масив. Покинутий рендер «упорядкував» би те, що ще на екрані. `toSorted`, `toReversed`, `with` — без сліду.

## 8. Чого саме вимагає «чистий рендер»

Слово «чистий» часто розуміють надто суворо або надто вільно. Точна вимога складається з трьох:

1. **Той самий вхід — той самий вихід.** Вхід — пропси, стан, контекст. Не час, не випадок, не змінна модуля.
2. **Нічого, що існувало до рендеру, не змінено.** Ні пропсів, ні стану, ні `ref`, ні глобального.
3. **Повторити чи покинути — безпечно.**

Чого вона **не** забороняє: створювати й міняти **власні** нові об'єкти. `const rows = []; for (…) rows.push(…)` — чисто: масив народився тут і нікому ще не відомий. Це звуть локальною мутацією. Компілятор React розрізняє це саме так.

Сумнівні випадки:

| Код у рендері | Чи можна | Чому |
|---|---|---|
| `cache.get(k) ?? cache.set(k, make(k))` | так, якщо `make` чиста | повтор дає те саме |
| `console.log` | так | ніхто не залежить |
| `performance.mark` | так | те саме |
| `new Date()` | ні | вхід, якого немає в списку |
| `items.sort()` | ні | змінено чуже |
| `throw` | так | передбачена відповідь |

## 9. Чи не можна було зробити знімок усього світу

Розрив виникає, бо React фотографує лише **свій** стан. Чи можна було б сфотографувати й чужий? Є три підходи, і кожен чимось платить:

- **Заборонити переривання**, якщо є зовнішнє сховище. Це `useSyncExternalStore`: просто й правильно, але перехід стає звичайним оновленням.
- **Незмінний стан у сховищі плюс версії**: рендер тримає посилання на стан, який бачив на початку. Вимагає, щоб сховище вміло жити у двох версіях. Так чинить Relay.
- **Тримати дані в стані React**: тоді знімок задарма. Платимо тим, що сховище поза деревом недоступне.

У базах даних та сама проблема має ту саму назву — ізоляція знімка — і ті самі відповіді: замок, багатоверсійність, оптимістична перевірка перед записом. `useSyncExternalStore` — третє.

## 10. Міграція наявного застосунку

Якщо код писали до React 18, паралельні можливості вмикають не «перемикачем», а поступово — і безпечно, бо типово все й так суцільне:

1. **`createRoot`** замість `ReactDOM.render`. Зміниться групування: оновлення після `await` тепер теж зливаються. Код, що читав DOM одразу після `setState` у таймері, зламається: там потрібен `flushSync` або ефект.
2. **`<StrictMode>`** — спершу навколо одного розділу. Кожне «подвійне» — знайдена вада: підписка без прибирання, мутація.
3. **Бібліотеки стану** — версії, що вже на `useSyncExternalStore`.
4. Лише тоді — перший `startTransition`, у місці, де справді гальмує.

Зупинитися можна на будь-якому кроці: кожен корисний сам собою.

## Ключовий приклад: глобальний кошик

Кошик потрібен скрізь, його міняють і поза React.

**Спосіб 1 — змінна й `forceUpdate`.** Розриви, пропущені зміни.

**Спосіб 2 — контекст зі станом.** Без розривів, працює з переходами; кожна зміна малює всіх читачів.

**Спосіб 3 — сховище + `useSyncExternalStore` із вибором частини.** Малюється лише той, чия частина змінилася; переходів немає.

```jsx
const createStore = (initial) => {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set: (patch) => {
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    },
    use: (select) =>
      useSyncExternalStore(
        (listener) => (listeners.add(listener), () => listeners.delete(listener)),
        () => select(state),
      ),
  };
};
const cart = createStore({ count: 0, note: "" });
const calls = { count: 0, note: 0 };
const Count = () => {
  calls.count++;
  return <b>{cart.use((s) => s.count)}</b>;
};
const Note = () => {
  calls.note++;
  return <i>{cart.use((s) => s.note)}</i>;
};
await render(<><Count /><Note /></>);
cart.set({ count: 1 });
cart.set({ count: 2 });
await settle();
console.log(text(), calls);
```

```text
2 { count: 2, note: 1 }
```

**Урок:** стан React — коли важлива плавність; сховище — коли важлива вибірковість або життя поза React. Zustand і Redux — третій спосіб із зручностями.

## Кілька способів зрозуміти

- **Фото групи з довгою витримкою.** Хтось ворухнувся — на знімку дві голови. Стан React — миттєвий знімок.
- **Ізоляція в базах даних.** Рендер — транзакція зі знімком. Зовнішня змінна — читання повз неї; `useSyncExternalStore` — оптимістична перевірка перед записом.

## Передбачте

1. `Math.random()` у рендері. Чому погано, якщо екран усе одно один?

*Міркування:* повтор дасть інше, гідратація не збіжиться, `memo` приховає.

2. Запит у тілі компонента під час переходу.

*Міркування:* підуть запити від кожного покинутого рендеру.

3. `console.log` у рендері?

*Міркування:* технічно побічне, але нешкідливе: лише рядків більше, ніж показів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `ref.current = x` у рендері | значення з майбутнього | ефект |
| `array.sort()` над станом | змінено чуже | `toSorted` |
| `getSnapshot` повертає новий об'єкт | цикл | вибрати частину, зберегти результат |
| Зняти `StrictMode`, бо «двічі» | вади лишилися | виправити |

## Шпаргалка

- Рендер = чиста функція від пропсів, стану, контексту.
- Зовнішнє змінне → `useSyncExternalStore`.
- Сліди — лише в ефектах і обробниках.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього можна в рендері: `new Map()`; `cache.set()`; `items.map()`; `localStorage.setItem()`; `setOther()`?

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів `init` у `StrictMode`?

```jsx
let calls = 0;
const App = () => {
  const [n] = useState(() => ++calls);
  return <p>{n}</p>;
};
await render(<StrictMode><App /></StrictMode>);
console.log(calls, text());
```

### Рівень 3. Написати

**3.** `useOnline()` без розривів і з безпечним сервером.

**4.** `usePrevious` без запису в `ref` під час рендеру.

### Рівень 4. Глибше

**5.** Чому оновлення сховища не можна зробити переходом?

### Відповіді

1. Перше й третє. Друге — лише якщо повторне додавання нічого не змінює (кеш за ключем); решта — побічне.

2. `2 1`. Двічі, а взято перше.

3. Один з розв'язків:

   ```jsx
   const useOnline = () =>
     useSyncExternalStore(
       (notify) => {
         addEventListener("online", notify);
         addEventListener("offline", notify);
         return () => {
           removeEventListener("online", notify);
           removeEventListener("offline", notify);
         };
       },
       () => navigator.onLine,
       () => true,
     );
   const Status = () => <b>{useOnline() ? "online" : "offline"}</b>;
   await render(<Status />);
   const first = text();
   Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
   dispatchEvent(new Event("offline"));
   await settle();
   console.log(first, "→", text());
   ```

   ```text
   online → offline
   ```

4. Один з розв'язків:

   ```jsx
   const usePrevious = (value) => {
     const [pair, setPair] = useState({ now: value, before: undefined });
     if (!Object.is(pair.now, value)) setPair({ now: value, before: pair.now });
     return Object.is(pair.now, value) ? pair.before : pair.now;
   };
   const Price = ({ value }) => <p>{String(usePrevious(value))} → {value}</p>;
   for (const value of [10, 12, 12, 9]) {
     await render(<Price value={value} />);
     console.log(text());
   }
   ```

   ```text
   undefined → 10
   10 → 12
   10 → 12
   12 → 9
   ```
   Третій показ — без зміни: «попереднє» лишилося 10. Це «попереднє **інше** значення», чого зазвичай і хочуть.

5. Перехід означає: старий екран живе, а новий готується поруч — потрібні **дві версії** стану водночас. У стану React вони є: старий `memoizedState` і черга. Зовнішнє сховище має лише одну, нову: покажи термінове оновлення поруч — і воно прочитає вже нове. Потрібне було б сховище з версіями; такі спроби є, але стандартного поки немає.
