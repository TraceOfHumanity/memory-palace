# `useDeferredValue`: значення, яке може спізнитися

Компонент отримав нове `query` і має намалювати важкий список. Хто змінює `query`, він не знає — воно прийшло пропсом. Обгорнути `setQuery` у перехід не вийде: його тут немає. `useDeferredValue` діє з іншого кінця: дає **стару версію значення**, доки готується новий вигляд.

```js
const deferred = useDeferredValue(query);
```

Пов'язані нотатки: [12-useTransition.md](12-useTransition.md), [08-useMemo.md](08-useMemo.md), [14-use.md](14-use.md).

## 1. Два рендери замість одного

```jsx
const App = ({ query }) => {
  const deferred = useDeferredValue(query);
  console.log(`query=${query} deferred=${deferred}`);
  return null;
};
await render(<App query="t" />);
await render(<App query="te" />);
```

```text
query=t deferred=t
query=te deferred=t
query=te deferred=te
```

1. **Терміновий** рендер: `query` нове, `deferred` ще старе.
2. **Фоновий**: обидва нові. Його можна перервати; прийде ще новіше значення — почнеться спочатку.

## 2. Користь — лише разом із `memo`

Терміновий рендер швидкий тоді, коли важка частина **не рендериться**, бо отримала те саме старе значення:

```jsx
let heavy = [];
const Heavy = ({ query }) => {
  heavy.push(query);
  return null;
};
const MemoHeavy = memo(Heavy);
const App = ({ query, List }) => <List query={useDeferredValue(query)} />;
for (const [name, List] of [
  ["plain", Heavy],
  ["memo", MemoHeavy],
]) {
  await render(<App key={name} query="a" List={List} />);
  heavy = [];
  await render(<App key={name} query="b" List={List} />);
  console.log(name, heavy);
}
```

```text
plain ["a", "b"]
memo ["b"]
```

Без `memo` список намалювався **двічі**: спершу терміново зі старим `a` — і введення однаково чекало.

## 3. Показати, що дані застарілі

```jsx
const cache = new Map();
const search = (query) => {
  if (!cache.has(query))
    cache.set(
      query,
      sleep(query === "" ? 0 : 200).then(() => `results for "${query}"`),
    );
  return cache.get(query);
};
const Results = memo(({ query }) => <p>{use(search(query))}</p>);
const App = () => {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const stale = query !== deferred;
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <Suspense fallback={<p>loading</p>}>
        <section style={{ opacity: stale ? 0.5 : 1 }}>
          <Results query={deferred} />
        </section>
      </Suspense>
    </>
  );
};
const look = () => console.log($("p").textContent, "opacity", $("section").style.opacity);
await render(<App />);
await sleep(400);
look();
await type("tea");
look();
await sleep(400);
look();
```

```text
results for "" opacity 1
results for "" opacity 0.5
results for "tea" opacity 1
```

`query !== deferred` — готовий прапорець «ще старе», окремого стану не треба. І заглушка не блимнула: фоновий рендер, що чекає на дані, не ховає вже показаного.

## 4. Початкове значення

Під час **першого** показу старого значення немає, тож `deferred` дорівнює новому — і важке малюється відразу. Другий аргумент дає легкий початок:

```jsx
const App = () => {
  const text = useDeferredValue("the whole article", "");
  console.log(JSON.stringify(text));
  return null;
};
await render(<App />);
```

```text
""
"the whole article"
```

Спершу легкий каркас, потім повний вміст у фоні.

## 5. Не затримка

| | `useDeferredValue` | debounce |
|---|---|---|
| чекає фіксований час | ні | так, завжди |
| швидкий пристрій | майже миттєво | однаково чекає |
| роботу можна перервати | так | ні |
| зменшує кількість **запитів** | ні | так |
| зменшує кількість **рендерів** списку | так, проміжні кидає | так |

```jsx
const asked = [];
const shown = [];
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Row = () => {
  slow(10);
  return null;
};
const List = memo(({ query }) => {
  asked.push(query);
  useEffect(() => {
    shown.push(query);
  }, [query]);
  return Array.from({ length: 20 }, (_, i) => <Row key={`${query}${i}`} />);
});
const App = () => {
  const [query, setQuery] = useState("");
  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <List query={useDeferredValue(query)} />
    </>
  );
};
await render(<App />);
await sleep(400);
for (const query of ["t", "te", "tea"]) {
  type(query);
  await sleep(50);
}
await sleep(700);
console.log("started:", new Set(asked).size, "| reached the screen:", shown);
```

```text
started: 4 | reached the screen: ["", "tea"]
```

Проміжні значення починали малювати й кидали; до екрана дійшли перше й останнє.

Щоб не слати запит на кожну літеру, поєднайте: debounce — для мережі, `useDeferredValue` — для рендеру.

## 6. Обережно з об'єктами

Порівняння — `Object.is`. Об'єкт, створений у рендері, щоразу «новий», і фоновий рендер запускатиметься після кожного:

```jsx
let renders = 0;
const App = ({ value }) => {
  renders++;
  useDeferredValue(value);
  return null;
};
const Parent = ({ tick, fresh }) => <App value={fresh ? { id: 1 } : 1} />;
for (const fresh of [true, false]) {
  await render(<Parent key={fresh} tick={0} fresh={fresh} />);
  renders = 0;
  await render(<Parent key={fresh} tick={1} fresh={fresh} />);
  console.log(fresh ? "new object:" : "primitive: ", renders);
}
```

```text
new object: 2
primitive:  1
```

Відкладайте прості значення або об'єкти, створені поза рендером.

## 7. Хук чи перехід

| Питання | Відповідь |
|---|---|
| Є доступ до `set…`? | `useTransition` |
| Значення прийшло пропсом чи з чужого хука? | `useDeferredValue` |
| Потрібен `isPending` дії, що чекає на сервер? | `useTransition` |
| Одне значення: поле термінове, список — ні? | `useDeferredValue` — одна комірка замість двох |

## Кілька способів зрозуміти

**1. Як субтитри.** Актор говорить (термінове), субтитри трохи відстають. Краще відстати, ніж спинити актора. А коли він говорить швидко, проміжні рядки пропускають.

**2. Як тінь.** Рухаєтеся — тінь наздоганяє. Зупинилися — збіглися.

**3. Як перехід навиворіт.** `useTransition` каже «**ця зміна** нетермінова», `useDeferredValue` — «**цей споживач** потерпить».

### Ключовий приклад: пошук, який не можна змінити зсередини, — трьома способами

`SearchResults` — чужий компонент сторінки: отримує `query` і не має доступу до поля.

```jsx
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Row = () => {
  slow(5);
  return null;
};
const Rows = memo(({ query }) => (
  <>
    <output>{query}</output>
    {Array.from({ length: 40 }, (_, i) => (
      <Row key={`${query}${i}`} />
    ))}
  </>
));
const check = async (name, SearchResults) => {
  const Page = () => {
    const [query, setQuery] = useState("");
    return (
      <>
        <button onClick={() => setQuery("tea")}>type</button>
        <b>{query}</b>
        <SearchResults query={query} />
      </>
    );
  };
  await render(<Page key={name} />);
  await sleep(300);
  const start = performance.now();
  $("button").click();
  await sleep(0);
  const freezes = performance.now() - start > 100;
  const field = $("b").textContent;
  await sleep(800);
  console.log(
    name.padEnd(9),
    "field shows:",
    field,
    "| freezes:",
    freezes,
    "| list:",
    $("output").textContent,
  );
};

await check("plain", ({ query }) => <Rows query={query} />);

await check("copied", ({ query }) => {
  const [copy, setCopy] = useState(query);
  useEffect(() => {
    startTransition(() => setCopy(query));
  }, [query]);
  return <Rows query={copy} />;
});

await check("deferred", ({ query }) => <Rows query={useDeferredValue(query)} />);
```

```text
plain     field shows: tea | freezes: true | list: tea
copied    field shows: tea | freezes: false | list: tea
deferred  field shows: tea | freezes: false | list: tea
```

- **Напряму** — поле чекає на список.
- **Копія в стані через ефект** — працює, але це саморобний `useDeferredValue` із зайвою коміркою й ефектом.
- **`useDeferredValue`** ✓ — один рядок.

**Урок:** якщо пишете «копію значення, яка наздоганяє», — хук для цього вже є.

### Передбачте

1. Значення не змінилося. Чи буде фоновий рендер? 2. `useDeferredValue(value)` усередині вже нетермінового рендеру? 3. Чи затримає він відправлення запиту?

*Міркування:* 1 — ні. 2 — нове значення одразу: відкладати нічого. 3 — ні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| без `memo` у важкої частини | двічі та сама робота | `memo` або `useMemo` |
| відкласти значення самого поля | літери з'являються із запізненням | поле отримує `query` |
| новий об'єкт у рендері | фоновий рендер щоразу | просте значення |
| вживати замість debounce для запитів | запит на кожну літеру | поєднати |
| важкий код у **цьому ж** компоненті | гальмує обидва рендери | винести в дитину |

## Шпаргалка

```js
const later = useDeferredValue(value, initial?);
рендер 1 (термінове): later старе  →  рендер 2 (фон, переривний): later нове
value !== later   → «показую старе»
важка дитина у memo отримує later;   поле — value
є доступ до set → useTransition;   немає → useDeferredValue
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує?

```jsx
const A = ({ x }) => {
  const d = useDeferredValue(x);
  console.log(x, d);
  return null;
};
await render(<A x={1} />);
await render(<A x={2} />);
await render(<A x={2} />);
```

**2.** Із початковим значенням.

```jsx
const A = ({ x }) => {
  const d = useDeferredValue(x, 0);
  console.log(x, d);
  return null;
};
await render(<A x={5} />);
```

**3.** Напишіть хук, що повертає значення й прапорець застарілості.

```jsx
const useLagging = (v) => {
  const d = useDeferredValue(v);
  return [d, d !== v];
};
const log = [];
const A = ({ x }) => {
  log.push(useLagging(x));
  return null;
};
await render(<A x="a" />);
await render(<A x="b" />);
console.log(log);
```

**4.** Замість `memo` скористайтеся `useMemo`.

```jsx
let h = 0;
const Heavy = ({ q }) => {
  h++;
  return q;
};
const A = ({ q }) => {
  const d = useDeferredValue(q);
  return useMemo(() => <Heavy q={d} />, [d]);
};
await render(<A q="a" />);
h = 0;
await render(<A q="b" />);
console.log(h, text());
```

### Рівень 2. Вибір

**5.** Повзунок розміру й важка мапа. Що отримає повзунок, а що мапа?

**6.** Запит на сервер за полем пошуку: `useDeferredValue` чи debounce?

**7.** Список на 50 рядків гальмує. З чого почати?

**8.** Чи можна відкласти `children`?

```jsx
let h = 0;
const Slow = () => {
  h++;
  return "x";
};
const Later = ({ children }) => useDeferredValue(children, null);
await render(
  <Later>
    <Slow />
  </Later>,
);
console.log(text(), h);
```

**9.** Чим хук кращий за власну копію через ефект?

### Рівень 3. Глибше

**10.** Скільки разів відрендериться `memo`-дитина за трьох швидких змін, якщо вона легка?

```jsx
let h = 0;
const K = memo(({ x }) => {
  h++;
  return x;
});
const A = ({ x }) => <K x={useDeferredValue(x)} />;
await render(<A x={0} />);
h = 0;
flushSync(() => {
  render(<A x={1} />);
});
flushSync(() => {
  render(<A x={2} />);
});
flushSync(() => {
  render(<A x={3} />);
});
await sleep(100);
console.log(h, text());
```

**11.** Чи працює хук на сервері?

```jsx
const A = () => useDeferredValue("full", "short");
console.log(renderToString(<A />));
```

**12.** Чому відкладений рендер не показує заглушку Suspense?

### Відповіді

1. Результат:

   ```text
   1 1
   2 1
   2 2
   2 2
   ```

2. Результат:

   ```text
   5 0
   5 5
   ```

3. `[["a", false], ["a", true], ["b", false]]`

   Для `NaN` порівняння `!==` дало б хибне «застаріло»; `Object.is` надійніше.

4. `1 b`

5. Повзунок — `size`, мапа в `memo` — `useDeferredValue(size)`. Рух плавний, мапа наздоганяє.

6. Debounce (або обидва). Відкладене значення однаково породить запит, щойно фоновий рендер до нього дійде.

7. Не з цього хука: 50 рядків не мають гальмувати. Знайдіть повільний рядок у Profiler. Для тисяч рядків — віртуальний список.

8. `x 1`

   Так: елемент — теж значення. Перший показ порожній, вміст домалюється у фоні.

9. Немає зайвої комірки, рендер переривний, під час першого показу значення правильне відразу, а прапорець «застаріло» — просте порівняння.

10. `1 3`

   Терміновий рендер щоразу бачив старе значення, а фоновий встиг лише для останнього.

11. `short`

   Так: сервер показує початкове значення, якщо воно є, інакше саме значення.

12. Це фонове оновлення вже видимого вмісту. React чекає з ним, лишаючи старий вигляд, — як і в переході.
