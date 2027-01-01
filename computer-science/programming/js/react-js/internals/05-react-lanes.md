# Лейни: що терміново, а що зачекає

Користувач друкує, а на кожну літеру фільтрується величезний список. Поле мусить відгукнутися негайно, список — коли встигне. Для цього React мусить уміти **відкласти частину** змін, не загубивши й не переплутавши порядок. Механізм — 31 біт.

Пов'язані нотатки: [04-react-scheduler.md](04-react-scheduler.md), [12-useTransition.md](../hooks/12-useTransition.md), [13-useDeferredValue.md](../hooks/13-useDeferredValue.md), [[React зсередини — зміст]].

---

## 1. Смуги

Кожне оновлення отримує **лейн** — один біт. Менший біт — важливіше.

| Біт | Лейн | Звідки |
|---|---|---|
| 2 | Sync | клік, введення, `flushSync` |
| 8 | InputContinuous | `mousemove`, `scroll`, `drag` |
| 32 | Default | таймер, `fetch`, перший рендер |
| 256 … 131072 | Transition (10 смуг) | `startTransition` |
| 262144 … | відкладені переходи | `useDeferredValue` |
| 4194304 … | Retry | дані для `Suspense` прийшли |
| 268435456 | Idle | непомітна робота |
| 536870912 | Offscreen | прихований `<Activity>` |

Між ними — ще смуги для гідратації того самого рівня.

Подивитися, який лейн отримало оновлення:

```jsx
import { fiberOf } from "./fiber.js";

const lanes = () => {
  const fiber = fiberOf($("p")).return;
  return fiber.lanes | (fiber.alternate?.lanes ?? 0);
};
let set;
const App = () => {
  const [n, setN] = useState(0);
  set = () => {
    const before = lanes();
    setN((x) => x + 1);
    return lanes() & ~before;
  };
  return <p onClick={() => report("click")} onMouseMove={() => report("mousemove")}>{n}</p>;
};
const report = (name) => console.log(name.padEnd(12), set());
await render(<App />);
$("p").click();
await settle();
$("p").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
await settle();
setTimeout(() => report("timer"));
await settle();
startTransition(() => report("transition"));
await settle();
flushSync(() => report("flushSync"));
```

```text
click        2
mousemove    8
timer        32
transition   256
flushSync    2
```

React дізнається пріоритет із `window.event`: яка подія зараз триває. У таймері події немає — Default.

## 2. Чому біти, а не число

Одне число каже «наскільки важливо». А React треба знати «**які саме** оновлення входять у цей рендер». Це множина, і операції над нею — по одній інструкції:

```jsx
const Sync = 2;
const Default = 32;
const T1 = 256;
const T2 = 512;
const show = (lanes) => lanes.toString(2).padStart(10, "0");

let pending = 0;
pending |= Default;
pending |= T1;
pending |= Sync;
const next = pending & -pending;
console.log(show(pending), "→ most urgent:", show(next));
pending &= ~next;
console.log("after commit:", show(pending));
console.log("is T2 in the set:", (pending & T2) !== 0, "| is T1 a subset:", (pending & T1) === T1);
```

```text
0100100010 → most urgent: 0000000010
after commit: 0100100000
is T2 in the set: false | is T1 a subset: true
```

`x & -x` — наймолодший одиничний біт. `getNextLanes` робить саме це, з поправками: пропустити призупинені, додати «розбуджені» й зчеплені.

## 3. Життя оновлення

1. `setState` → лейн оновлення; той самий біт — у `fiber.lanes`, у `childLanes` батьків, у `root.pendingLanes`.
2. Мікрозадача: `getNextLanes(root)`. Sync — рендер тут-таки; решта — завдання планувальникові.
3. Рендер із набором `renderLanes`. Хук застосовує лише ті оновлення, чий лейн у наборі.
4. Фіксація: `pendingLanes &= ~finished`. Лишилося щось — знову до кроку 2.

Усі оновлення одного лейна потрапляють в один рендер — звідси **групування**: не список обробників, а спільний біт.

```jsx
const renders = [];
const App = () => {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  renders.push(`a${a}b${b}`);
  return <button onClick={() => { startTransition(() => setB(1)); setA(1); }}>go</button>;
};
await render(<App />);
renders.length = 0;
await click("go");
console.log(renders);
```

```text
["a1b0", "a1b1"]
```

Один обробник — два лейни — два рендери. Терміновий не чекав.

## 4. Пропустити й не загубити

Найтонше місце. Черга: `+10` (перехід), `×2` (термінове). Почали з 1. Що показати спершу, і що — врешті?

```jsx
const renders = [];
const App = () => {
  const [n, setN] = useState(1);
  renders.push(n);
  return <button onClick={() => { startTransition(() => setN((x) => x + 10)); setN((x) => x * 2); }}>go</button>;
};
await render(<App />);
renders.length = 0;
await click("go");
console.log(renders);
```

```text
[2, 22]
```

Спершу 1 × 2 = 2: термінове без перехідного. Потім (1 + 10) × 2 = 22: **обидва, у початковому порядку**. Не 2 + 10 = 12.

Правило: щойно якесь оновлення пропущено, воно **й усі наступні** лишаються в базовій черзі, а `baseState` — стан до нього. Термінове виконається двічі: зараз і ще раз потім. Ось чому функція оновлення мусить бути чистою.

```jsx
const process = (baseState, queue, renderLanes) => {
  let state = baseState;
  let newBase = null;
  const left = [];
  for (const update of queue) {
    const included = (renderLanes & update.lane) === update.lane;
    if (!included && newBase === null) newBase = state;
    if (included) state = update.action(state);
    if (newBase !== null) left.push(included ? { ...update, lane: 0 } : update);
  }
  return { shown: state, baseState: newBase ?? state, left };
};
const queue = [
  { lane: 256, action: (x) => x + 10 },
  { lane: 2, action: (x) => x * 2 },
];
const first = process(1, queue, 2);
console.log(first.shown, first.baseState, first.left.length);
const second = process(first.baseState, first.left, 256);
console.log(second.shown, second.left.length);
```

```text
2 1 2
22 0
```

Виконане оновлення лишається з лейном 0: нуль входить у будь-який набір, тож удруге його вже не пропустять.

## 5. Перервати

Рендер переходу йде шматками. Між шматками прийшов клік: `getNextLanes` каже «Sync важливіший» — робоче дерево **викидають** і починають із термінового.

```jsx
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const log = [];
const Row = () => {
  busy(3);
  return null;
};
const App = () => {
  const [page, setPage] = useState("a");
  const [likes, setLikes] = useState(0);
  log.push(`${page}${likes}`);
  useEffect(() => void log.push(`[shown ${page}${likes}]`));
  return (
    <div>
      <button onClick={() => startTransition(() => setPage("b"))}>page</button>
      <button onClick={() => setLikes((n) => n + 1)}>like</button>
      {page === "b" && Array.from({ length: 30 }, (_, i) => <Row key={i} />)}
    </div>
  );
};
await render(<App />);
log.length = 0;
const [page, like] = document.querySelectorAll("button");
page.click();
await sleep(30);
like.click();
await sleep(250);
console.log(log);
```

```text
["b0", "a1", "[shown a1]", "b1", "[shown b1]"]
```

`b0` почали — кинули; `a1` намалювали одразу; `b1` — з початку, вже з лайком.

## 6. Строк придатності

Якби користувач клацав без упину, перехід ніколи б не закінчився. Тому кожен лейн має строк: 250 мс для введення, 5 с для Default і переходів. Минув — лейн стає `expiredLanes`, і React малює його **суцільно**, не віддаючи керування.

## 7. Зчеплення

Два переходи змінюють **той самий** стан: пошук `t`, потім `te`. Показати проміжне `t` немає сенсу — і небезпечно, бо порядок порушиться. React зчеплює їхні лейни: рендерити лише разом.

```jsx
const cache = new Map();
const search = (query) => {
  const [ms, text] = { "": [0, "—"], t: [60, "tea, toast"], te: [150, "tea"] }[query];
  if (!cache.has(query)) cache.set(query, sleep(ms).then(() => text));
  return cache.get(query);
};
const shown = [];
const Results = ({ query }) => {
  const text = use(search(query));
  useEffect(() => void shown.push(text), [text]);
  return <p>{text}</p>;
};
let setQuery;
const App = () => {
  const [query, set] = useState("");
  setQuery = (q) => startTransition(() => set(q));
  return <Suspense fallback="..."><Results query={query} /></Suspense>;
};
await render(<App />);
await sleep(400);
setQuery("t");
await sleep(10);
setQuery("te");
await sleep(600);
console.log(shown);
```

```text
["—", "tea"]
```

Відповідь на `t` прийшла першою, та на екран не потрапила. Гонка запитів зникла сама.

## 8. Як React вибирає наступну роботу

Зберімо правила `getNextLanes` в одну послідовність, бо саме вона відповідає на «чому намалювалося в такому порядку»:

1. Є прострочені? Їх — першими, суцільно.
2. З непризупинених — найтерміновіша група.
3. Усі призупинені? Тоді ті, чиї дані вже приїхали («розбуджені», `pingedLanes`).
4. Уже щось рендеримо? Перервати варто, лише якщо нова група **терміновіша**. Рівна не перериває: інакше два переходи вічно збивали б один одного.
5. Додати зчеплені лейни.

Останній крок фіксації знову викликає цю послідовність — і так, доки `pendingLanes` не порожній. Отже, «черга оновлень» — не список, а кілька чисел на корені, що їх перераховують після кожного кроку.

## 9. Звідки береться лейн

Не з компонента й не з `setState`, а з **обставин виклику**:

| Де викликали `setState` | Лейн |
|---|---|
| обробник `onClick`, `onInput` | Sync |
| обробник `onScroll`, `onMouseMove` | InputContinuous |
| усередині `startTransition` | наступний із десяти перехідних |
| `setTimeout`, відповідь `fetch`, `MessagePort` | Default |
| `useDeferredValue` — відкладена частина | відкладений перехідний |
| повторна спроба після `Suspense` | Retry |
| рендер схованого в `<Activity>` | Offscreen |

Звідси практична пастка: після `await` «обставини» вже інші. `startTransition(async () => { await save(); setPage(2); })` — другий `setState` виконується в новому завданні, коли глобальна позначка «ми в переході» знята. Тому його обгортають у `startTransition` ще раз. Це обмеження мови, а не задум: сучасний JavaScript поки не вміє переносити контекст через `await` (пропозиція `AsyncContext`).

Чому Sync і Default розділено, хоча обидва «звичайні»? Клік — намір людини, вона дивиться й чекає. Відповідь сервера — подія, якої ніхто не засікав. Обидва малюються без переривання, але клік — у найближчій мікрозадачі, а Default — через планувальник, пропустивши вперед введення.

## 10. Що це дає в щоденній роботі

**Вибір між `useTransition` і `useDeferredValue`** стає очевидним: перше позначає **причину** (ви володієте `setState`), друге — **наслідок** (вам прийшло готове значення). Механізм один: ще один рендер у перехідному лейні.

**«Чому `isPending` стає `true` негайно?»** Бо `startTransition` робить два оновлення: `isPending = true` у терміновому лейні й усе ваше — у перехідному. Два лейни — два рендери.

**«Чому проміжні стани зникли?»** Десять швидких переходів на той самий стан зчепилися: намальовано лише останній. Для пошуку це добре. Для журналу «користувач пройшов через 3, 4, 5» рендер — не місце: пишіть у обробнику.

**«Чому перехід не прискорив?»** Він і не мав: загальна робота навіть більша. Змінилося лише те, хто чекає.

## Ключовий приклад: введення й важкий список

**Спосіб 1 — усе терміново.** Кожна літера чекає на список.

**Спосіб 2 — `debounce`.** Список завжди запізнюється на 300 мс, навіть на швидкому комп'ютері; а коли почне — усе одно заблокує.

**Спосіб 3 — два лейни:** поле — Sync, список — перехід або `useDeferredValue`. Затримки немає, нова літера перериває старий список.

```jsx
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Row = () => {
  busy(2);
  return null;
};
const List = memo(({ query }) => Array.from({ length: 40 }, (_, i) => <Row key={i + query} />));
const measure = async (App) => {
  await render(<App />);
  await sleep(150);
  let worst = 0;
  for (const text of ["t", "te", "tea"]) {
    const start = performance.now();
    const input = $("input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((done) => setTimeout(done));
    worst = Math.max(worst, performance.now() - start);
  }
  await sleep(250);
  return worst;
};
const Urgent = () => {
  const [query, setQuery] = useState("");
  return <><input value={query} onChange={(e) => setQuery(e.target.value)} /><List query={query} /></>;
};
const Deferred = () => {
  const [query, setQuery] = useState("");
  const later = useDeferredValue(query);
  return <><input value={query} onChange={(e) => setQuery(e.target.value)} /><List query={later} /></>;
};
console.log("urgent: a keystroke takes over 60 ms:", (await measure(Urgent)) > 60);
console.log("deferred: under 30 ms:", (await measure(Deferred)) < 30);
```

```text
urgent: a keystroke takes over 60 ms: true
deferred: under 30 ms: true
```

**Урок:** `debounce` відкладає **початок** роботи, лейни роблять її **переривною**. Для запитів у мережу `debounce` лишається доречним: там економлять запити.

## Кілька способів зрозуміти

- **Траса зі смугами.** Швидка їде крайньою лівою; вантажівка не зникає, а з'їжджає на узбіччя.
- **Git rebase.** Термінову правку викотили окремо. Потім гілку переходу «перебазували»: усі коміти застосовано від спільного предка в первісному порядку.
- **Сортування листів.** Конверти з позначками; за раз виймають усі з однаковою.

## Передбачте

1. `setA` у `fetch().then(…)` після кліку. Який лейн?

*Міркування:* Default: подія вже минула.

2. `startTransition(async () => { await x; setN(1) })` — чи перехід `setN`?

*Міркування:* після `await` контекст втрачено; поки що треба ще один `startTransition` навколо `setN`.

3. Чи зробить `startTransition` повільний рендер коротшим?

*Міркування:* ні, навіть трохи довшим.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `startTransition(() => setText(e.target.value))` для поля | літери губляться, курсор стрибає | значення поля — терміново |
| Побічне у функції оновлення | виконається двічі | чиста функція |
| `useDeferredValue` без `memo` на списку | список усе одно малюється двічі й терміново | `memo` або компілятор |
| `flushSync` «щоб напевно» | втрата групування | лише коли треба виміряти DOM |

## Шпаргалка

- Клік 2 · рух 8 · звичайне 32 · перехід 256+.
- `x & -x` — найтерміновіший.
- Пропущене й усе після нього — повторити від `baseState`.
- Минув строк — суцільно.

## Задачі для закріплення

### Рівень 1. Основи

**1.** `pendingLanes = 0b100100010`. Які лейни чекають і який перший?

### Рівень 2. Прокрутіть у голові

**2.** Що покаже список рендерів?

```jsx
const renders = [];
const App = () => {
  const [s, setS] = useState("");
  renders.push(s);
  return (
    <button
      onClick={() => {
        setS((x) => x + "A");
        startTransition(() => setS((x) => x + "B"));
        setS((x) => x + "C");
      }}
    >
      go
    </button>
  );
};
await render(<App />);
renders.length = 0;
await click("go");
console.log(renders);
```

**3.** А якщо замість функцій передати готові значення: `setN(10)` у переході, `setN(2)` терміново?

```jsx
const renders = [];
const App = () => {
  const [n, setN] = useState(1);
  renders.push(n);
  return <button onClick={() => { startTransition(() => setN(10)); setN(2); }}>go</button>;
};
await render(<App />);
renders.length = 0;
await click("go");
console.log(renders);
```

### Рівень 3. Написати

**4.** `lanesToNames(mask)` для таблиці з розділу 1.

**5.** Покажіть, що функцію оновлення справді викликано двічі.

### Рівень 4. Глибше

**6.** Навіщо переходам аж десять смуг, якщо всі вони однаково нетермінові?

### Відповіді

1. 2 (Sync), 32 (Default), 256 (перехід). Перший — Sync.

2. `["AC", "ABC"]`. Термінові A і C; потім від `baseState = "A"`: B, C.

3. `[2, 2]`. Врешті теж 2: у черзі воно **пізніше**. Пріоритет визначає, коли показати, а не хто переміг.

4. Один з розв'язків:

   ```jsx
   const names = [[2, "Sync"], [8, "InputContinuous"], [32, "Default"], [261888, "Transition"], [3932160, "TransitionDeferred"], [62914560, "Retry"], [268435456, "Idle"], [536870912, "Offscreen"]];
   const lanesToNames = (mask) => names.filter(([bits]) => mask & bits).map(([, name]) => name);
   console.log(lanesToNames(2 | 512 | 4194304), lanesToNames(0));
   ```

   ```text
   ["Sync", "Transition", "Retry"] []
   ```
   Група — теж маска: 261888 — це десять смуг переходів разом.

5. Один з розв'язків:

   ```jsx
   let calls = 0;
   const App = () => {
     const [n, setN] = useState(1);
     return <button onClick={() => { startTransition(() => setN((x) => x + 10)); setN((x) => (calls++, x * 2)); }}>{n}</button>;
   };
   await render(<App />);
   $("button").click();
   await settle();
   console.log(text(), calls);
   ```

   ```text
   22 2
   ```

6. Щоб **незалежні** переходи не чекали один на одного. Один призупинився на даних — його смуга в `suspendedLanes`, а інша готова й показується. Якби смуга була одна, повільна вкладка затримала б швидку. Коли смуг бракує, їх беруть по колу — і тоді незалежні справді можуть злитися, що безпечно, лише трохи повільніше.
