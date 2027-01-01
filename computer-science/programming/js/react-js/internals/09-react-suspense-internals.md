# Suspense зсередини

Компонент читає дані, яких ще немає, і не повертає нічого — а React показує заглушку й потім повертається до того самого місця. У JavaScript функцію не можна призупинити й продовжити. Тож як?

Пов'язані нотатки: [08-suspense-and-errors.md](../08-suspense-and-errors.md), [14-use.md](../hooks/14-use.md), [05-react-lanes.md](05-react-lanes.md), [[React зсередини — зміст]].

---

## 1. Кинути й почати спочатку

Ніяк: функцію **не** продовжують. Її кидають винятком і згодом викликають **заново**. Якщо тепер дані є — вона дійде до кінця.

```jsx
const wait = (read) => {
  const attempt = async () => {
    try {
      return read();
    } catch (thrown) {
      if (!(thrown instanceof Promise)) throw thrown;
      console.log("fallback...");
      await thrown;
      return attempt();
    }
  };
  return attempt();
};
let calls = 0;
const box = {};
const load = () => {
  calls++;
  if ("value" in box) return box.value;
  throw (box.promise ??= sleep(20).then(() => void (box.value = "tea")));
};
console.log(await wait(() => `I drink ${load()}`), "| calls:", calls);
```

```text
fallback...
I drink tea | calls: 2
```

Ось і весь `Suspense`: межа ловить, показує заглушку, чекає на проміс, пробує знову. Тому рендер має бути чистим і **дешевим у повторі**, а проміс — тим самим між спробами.

## 2. `use` і позначки на промісі

Проміс не можна прочитати синхронно. React дописує на нього поля:

```jsx
const promise = sleep(200).then(() => "tea");
let calls = 0;
const Drink = () => {
  calls++;
  return <b>{use(promise)}</b>;
};
console.log("before:", promise.status);
await render(<Suspense fallback="..."><Drink /></Suspense>);
console.log("waiting:", promise.status, "|", text());
await sleep(600);
console.log("after:", promise.status, promise.value, "|", text(), "| called more than once:", calls > 1);
```

```text
before: undefined
waiting: pending | ...
after: fulfilled tea | tea | called more than once: true
```

`status: "fulfilled"` — наступний `use` поверне значення негайно. Бібліотека кешу може поставити ці поля сама — і тоді жодної заглушки:

```jsx
const shown = [];
const ready = Object.assign(Promise.resolve("instant"), { status: "fulfilled", value: "instant" });
const Show = () => <b>{use(ready)}</b>;
const Fallback = () => {
  shown.push("fallback");
  return "...";
};
await render(<Suspense fallback={<Fallback />}><Show /></Suspense>);
console.log(text(), shown);
```

```text
instant []
```

## 3. Чому не можна створити проміс у рендері

Кожна спроба створила б новий, ще не готовий — і так без кінця. React це помічає:

```jsx
const warnings = new Set();
console.error = (message) => warnings.add(String(message).split(". ")[0]);
let attempts = 0;
const Bad = ({ ms }) => {
  attempts++;
  return <b>{use(ms ? sleep(ms).then(() => "x") : Promise.resolve("x"))}</b>;
};
await render(<Suspense key="slow" fallback="..."><Bad ms={20} /></Suspense>);
await sleep(500);
console.log(text(), "| over 5 attempts:", attempts > 5);
await render(<Suspense key="fast" fallback="..."><Bad /></Suspense>);
console.log([...warnings][0]);
```

```text
... | over 5 attempts: true
A component was suspended by an uncached promise
```

Проміс має народитися **до** рендеру: в обробнику, у завантажувачі маршруту, у серверному компоненті, у кеші.

## 4. Де живе стан призупиненого

Компонент, що **ще не з'являвся**, призупинився → його волокно викидають разом зі станом: `useState(() => …)` виконається знову. `useMemo` — теж.

```jsx
let inits = 0;
const cache = {};
const data = (key) => (cache[key] ??= sleep(30).then(() => key));
const Card = ({ id }) => {
  const [n] = useState(() => ++inits);
  return <b>{n}:{use(data(id))}</b>;
};
const App = ({ id }) => <Suspense fallback="..."><Card id={id} /></Suspense>;
await render(<App id="a" />);
await sleep(500);
console.log(text(), "| inits over 1:", inits > 1);
const settled = inits;
await render(<App id="b" />);
await sleep(500);
console.log(text().endsWith("b"), "| more inits:", inits - settled);
```

```text
3:a | inits over 1: true
true | more inits: 0
```

Компонент, що **вже був** на екрані, свого стану не втрачає.

## 5. Сховати, а не знищити

Якщо вміст уже показували, а він призупинився знову, React ховає його (`display: none !important`) і ставить поряд заглушку. Усередині `Suspense` завжди є невидиме волокно `Offscreen` — той самий механізм, що в `<Activity>`.

Layout-ефекти при цьому прибирають (вимірювати сховане немає сенсу), а пасивні лишаються:

```jsx
const log = [];
const cache = { a: Promise.resolve("a") };
const data = (key) => (cache[key] ??= sleep(40).then(() => key));
const Box = ({ id }) => {
  const value = use(data(id));
  return <i>{value}</i>;
};
const Stable = () => {
  useLayoutEffect(() => {
    log.push("layout on");
    return () => log.push("layout off");
  }, []);
  useEffect(() => {
    log.push("effect on");
    return () => log.push("effect off");
  }, []);
  return <input />;
};
const App = ({ id }) => <Suspense fallback={<u>wait</u>}><Stable /><Box id={id} /></Suspense>;
await render(<App id="a" />);
await sleep(400);
const input = $("input");
input.value = "typed";
log.length = 0;
await render(<App id="b" />);
console.log(html());
await sleep(500);
console.log(html(), "| same input:", input === $("input"), input.value);
console.log(log);
```

```text
<input style="display: none !important;"><i style="display: none !important;">a</i><u>wait</u>
<input style=""><i style="">b</i> | same input: true typed
["layout off", "layout on"]
```

## 6. Перехід не показує заглушки

Той самий крок у `startTransition`: React бачить, що видимий вміст змінився б на заглушку, — і **не фіксує**. Лейн іде в `suspendedLanes`; коли дані прийдуть («ping»), спробує знову. Старий екран живий увесь час.

```jsx
const cache = { a: Promise.resolve("a") };
const data = (key) => (cache[key] ??= sleep(60).then(() => key));
const Box = ({ id }) => <i>{use(data(id))}</i>;
const App = () => {
  const [id, setId] = useState("a");
  const [pending, start] = useTransition();
  return (
    <>
      <button onClick={() => start(() => setId("b"))}>go</button>
      <Suspense fallback={<u>wait</u>}><Box id={id} /></Suspense>
      {pending && " (loading)"}
    </>
  );
};
await render(<App />);
await sleep(400);
await click("go");
console.log(text());
await sleep(300);
console.log(text());
```

```text
goa (loading)
gob
```

Виняток: **нова** межа (її ще не було або змінився `key`) заглушку покаже — ховати там нічого.

## 7. Сусіди

Два сусіди чекають на різні дані. Колись React після першого призупинення йшов далі сусідами; тепер він спершу швидко показує заглушку, а **потім** пробує сусідів про запас — щоб їхні запити почалися, не чекаючи першого.

```jsx
const log = [];
const cache = {};
const start = performance.now();
const load = (key, ms) =>
  (cache[key] ??= (log.push(`${key} starts ${performance.now() - start < 60 ? "early" : "late"}`), sleep(ms).then(() => key)));
const Item = ({ id }) => <i>{use(load(id, 150))}</i>;
await render(<Suspense fallback="..."><Item id="a" /><Item id="b" /></Suspense>);
await sleep(600);
console.log(log, text());
```

```text
["a starts early", "b starts early"] ab
```

Вкладені — інша річ: дитини React не бачить, доки батько не дочекався. Це **водоспад**, і його лікують, починаючи запити вище.

```jsx
const log = [];
const cache = {};
let start;
const load = (key, ms) =>
  (cache[key] ??= (log.push(`${key} starts ${performance.now() - start < 60 ? "early" : "late"}`), sleep(ms).then(() => key)));
const Child = () => <i>{use(load("child", 100))}</i>;
const Parent = () => <b>{use(load("parent", 100))}<Child /></b>;
const run = async (before) => {
  delete cache.child;
  delete cache.parent;
  log.length = 0;
  start = performance.now();
  before?.();
  await render(<Suspense key={String(before)} fallback="..."><Parent /></Suspense>);
  await sleep(700);
  console.log(log);
};
await run();
await run(() => {
  load("parent", 100);
  load("child", 100);
});
```

```text
["parent starts early", "child starts late"]
["parent starts early", "child starts early"]
```

## 8. Не миготіти

Якщо заглушка щойно з'явилася, React не замінить її на вміст раніше, ніж за ~300 мс від **попередньої** появи: краще показати дві картки разом, ніж смикати екран. Звідси паузи у прикладах вище — і відчуття «дані вже є, а React чекає».

## 9. Чому кидати, а не чекати

Вибір «кинути й виконати знову» дивує: робота марнується. Розглянемо альтернативи.

- **`async`-компоненти на клієнті.** `await` справді призупиняє функцію. Але що робити, коли під час чекання прийшли нові пропси? Призупинена функція тримає старі. Довелося б мати кілька призупинених екземплярів одного компонента й вирішувати, чий результат дійсний. До того ж навіть готовий проміс через `await` відкладається на мікрозадачу — кожен рендер став би асинхронним.
- **Генератори.** Можна спинитися й продовжити, але та сама проблема зі старими пропсами, плюс увесь код компонентів міняє вигляд.
- **Потоки виконання** (як у Go чи через `Worker`). У JavaScript немає спільного DOM між потоками.

«Кинути й повторити» працює тому, що компонент — **чиста** функція: повторний виклик нічого не псує, а завжди бере **свіжі** пропси. Марна праця невелика: від початку компонента до місця чекання. Тому `use` варто ставити вгорі, до важких обчислень.

Технічно кинуте — особливий об'єкт, а не сам проміс: так чуже `try/catch` у вашому коді видно одразу. Звідси й правило: **не обгортайте `use` у `try/catch`**. Помилку проміса ловить межа помилок, або її обробляють у самому промісі через `.catch`.

## 10. Хто має володіти промісом

Головне питання дизайну з `Suspense` — не «де межа», а «де створено проміс». Він мусить пережити повторні спроби, отже, створювати його треба **поза** компонентом, що чекає:

| Власник | Коли | Як довго живе |
|---|---|---|
| обробник події | клацнули вкладку | до наступного стану |
| завантажувач маршруту | перехід | поки відкрито сторінку |
| серверний компонент | рендер на сервері | один показ |
| кеш бібліотеки | перший, хто спитав | за правилами кешу |

Перший варіант недооцінений: запит починається в мить кліку, а не після рендеру. Це звуть «рендер під час завантаження» — на відміну від «спершу намалюю, тоді почну вантажити».

```jsx
let clicked = 0;
const load = async (what) => {
  console.log(what.padEnd(5), "request starts", performance.now() - clicked < 50 ? "with the click" : "later");
  await sleep(50);
  return what;
};
const Show = ({ promise }) => <p>{use(promise)}</p>;
const LateButton = () => {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) sleep(100).then(() => load("late")).then(setData);
  }, [open]);
  return <><button onClick={() => setOpen(true)}>late</button>{data && <p>{data}</p>}</>;
};
const EarlyButton = () => {
  const [promise, setPromise] = useState(null);
  return <><button onClick={() => setPromise(load("early"))}>early</button>{promise && <Suspense fallback="..."><Show promise={promise} /></Suspense>}</>;
};
for (const [name, Button] of Object.entries({ late: LateButton, early: EarlyButton })) {
  await render(<Button key={name} />);
  clicked = performance.now();
  $("button").click();
  await sleep(500);
  console.log(text());
}
```

```text
late  request starts later
latelate
early request starts with the click
earlyearly
```

(Затримка 100 мс у першому варіанті — час, за який у справжній сторінці завантажився б код розділу: ефект не почне запиту, доки компонента немає.)

## 11. Помилки проєктування меж

**Одна межа на все.** Найповільніше тримає найшвидше. Але й **межа на кожен рядок** погана: вміст вистрибує двадцятьма порціями. Правило: одна межа — одна думка користувача. «Профіль» з'являється цілим.

**Заглушка іншої висоти.** Коли вона зникає, текст нижче стрибає, і людина натискає не туди. Скелет мусить займати місце вмісту.

**Забутий перехід.** Без нього зміна вкладки ховає вже показане під заглушку. З ним — старе лишається, доки нове готується, а `isPending` дозволяє його пригасити.

**Межа помилок забута.** Проміс може не лише запізнитися, а й відхилитися. Поруч із кожною значущою `Suspense` має стояти межа помилок із кнопкою «спробувати ще» — і ця кнопка мусить створити **новий** проміс, бо старий відхилено назавжди.

## Ключовий приклад: сторінка з трьох повільних частин

Заголовок 50 мс, ціна 100, відгуки 400.

**Спосіб 1 — одна межа.** Чекати найповільнішого.

**Спосіб 2 — межа на кожного.** Три заглушки, сторінка стрибає тричі.

**Спосіб 3 — за змістом:** головне разом, другорядне окремо.

```jsx
const page = async (name, build) => {
  const cache = {};
  const load = (key, ms) => (cache[key] ??= sleep(ms).then(() => key));
  const Part = ({ id, ms }) => <i>{use(load(id, ms))} </i>;
  const states = [];
  const observer = new MutationObserver(() => {
    const now = Array.from($("div").childNodes).filter((node) => node.style?.display !== "none").map((node) => node.textContent).join("").trim();
    if (states.at(-1) !== now) states.push(now);
  });
  await render(<div key={name} />);
  observer.observe(document.querySelector("main"), { childList: true, subtree: true, attributes: true });
  await render(<div key={name}>{build(Part)}</div>);
  await sleep(1100);
  observer.disconnect();
  console.log(name.padEnd(11), states);
};
const title = (Part) => <Part id="title" ms={50} />;
const price = (Part) => <Part id="price" ms={100} />;
const reviews = (Part) => <Part id="reviews" ms={400} />;
await page("one", (P) => <Suspense fallback="[...]">{title(P)}{price(P)}{reviews(P)}</Suspense>);
await page("by meaning", (P) => <Suspense fallback="[...]">{title(P)}{price(P)}<Suspense fallback="[reviews...]">{reviews(P)}</Suspense></Suspense>);
```

```text
one         ["[...]", "title price reviews"]
by meaning  ["[...]", "title price [reviews...]", "title price reviews"]
```

**Урок:** межа `Suspense` — це рішення дизайнера «що має з'являтися разом», а не технічна дрібниця.

## Кілька способів зрозуміти

- **Кухар без солі.** Не стоїть і не чекає: вимикає плиту, йде; принесли сіль — готує страву **спочатку**. Тому інгредієнти мають лежати в холодильнику (кеш), а не купуватися щоразу.
- **`try / catch` для часу.** Межа помилок ловить «не вийде», `Suspense` — «ще не зараз».

## Передбачте

1. `useEffect(() => { fetch… })` у дитині активує `Suspense`?

*Міркування:* ні: про нього React нічого не знає.

2. Призупинився компонент без жодної межі вгорі під час першого `root.render`.

*Міркування:* React не покаже нічого й чекатиме. Оновлення поза переходом — помилка.

3. `try { use(promise) } catch {}` у компоненті?

*Міркування:* зловите внутрішній виняток React. Не можна.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `use(fetch(…))` у рендері | безкінечні спроби | кеш |
| Зміна вкладки без переходу | вміст блимає заглушкою | `startTransition` |
| Лічильник у тілі компонента | рахує й невдалі спроби | ефект |
| Одна межа на всю сторінку | усе чекає найповільнішого | за змістом |

## Шпаргалка

- Призупинити = кинути; продовжити = викликати знову.
- `promise.status / value` — швидка дорога.
- Був на екрані → сховати; не був → забути.
- Перехід → старий екран, `isPending`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим межа помилок схожа на `Suspense`, а чим ні?

### Рівень 2. Прокрутіть у голові

**2.** Чи з'явиться «wait»?

```jsx
const cache = { a: Promise.resolve("a") };
const data = (key) => (cache[key] ??= sleep(60).then(() => key));
const Box = ({ id }) => <i>{use(data(id))}</i>;
let setId;
const App = () => {
  const [id, set] = useState("a");
  setId = set;
  return <Suspense key={id} fallback={<u>wait</u>}><Box id={id} /></Suspense>;
};
await render(<App />);
await sleep(400);
startTransition(() => setId("b"));
await settle();
console.log(text());
```

### Рівень 3. Написати

**3.** `wrap(promise)` → `{ read() }`: старий протокол «кинь проміс», яким користуються деякі бібліотеки.

**4.** Кеш із межею розміру, придатний для `use`.

### Рівень 4. Глибше

**5.** Чому React не зробить компоненти генераторами, щоб справді призупиняти?

### Відповіді

1. Обидві ловлять кинуте знизу й показують інше. Межа помилок сама не повертається: їй треба `key` або скидання. `Suspense` пробує знову, щойно проміс готовий.

2. `wait`. Так: `key` зробив межу новою, і перехід нікого не береже.

3. Один з розв'язків:

   ```jsx
   const wrap = (promise) => {
     let state = "pending";
     let value;
     const waiting = promise.then(
       (v) => ((state = "done"), (value = v)),
       (e) => ((state = "failed"), (value = e)),
     );
     return {
       read() {
         if (state === "pending") throw waiting;
         if (state === "failed") throw value;
         return value;
       },
     };
   };
   const resource = wrap(sleep(30).then(() => "tea"));
   const Show = () => <b>{resource.read()}</b>;
   await render(<Suspense fallback="..."><Show /></Suspense>);
   console.log(text());
   await sleep(500);
   console.log(text());
   ```

   ```text
   ...
   tea
   ```

4. Один з розв'язків:

   ```jsx
   const createCache = (load, limit) => {
     const entries = new Map();
     return (key) => {
       let promise = entries.get(key);
       entries.delete(key);
       promise ??= load(key).catch((error) => {
         entries.delete(key);
         throw error;
       });
       entries.set(key, promise);
       if (entries.size > limit) entries.delete(entries.keys().next().value);
       return promise;
     };
   };
   let loads = [];
   const get = createCache(async (key) => (loads.push(key), key.toUpperCase()), 2);
   console.log(get("a") === get("a"));
   await Promise.all(["b", "a", "c", "b"].map(get));
   console.log(loads);
   ```

   ```text
   true
   ["a", "b", "c", "b"]
   ```
   `Map` пам'ятає порядок вставки: видалити й вставити — значить «щойно вжито». Невдачу не кешуємо, інакше спроба ще раз неможлива.

5. Обговорювалося. Кожна функція на шляху — власні хуки, помічники — мусила б теж стати генератором. Локальні змінні зафіксувалися б на старих пропсах: доки чекали, пропси чи контекст могли змінитися, і продовжувати стару спробу вже хибно. Повторити з початку простіше й завжди правильно.
