# Рендер: що React робить між `setState` і екраном

«Чому компонент рендериться двічі?», «чому зник введений текст?», «чому стан не оновився?» — усе це питання про одне: **як React переходить від одного кадру до наступного**. Зрозумійте чотири кроки — і відповіді стануть очевидними.

Пов'язані нотатки: [05-lists-and-keys.md](05-lists-and-keys.md), [11-performance.md](11-performance.md), [02-useState.md](hooks/02-useState.md), [04-reactivity.md (Vue)](../vue-js/04-reactivity.md).

## 1. Рендер — не малювання

| Крок | Що відбувається | Скільки разів |
|---|---|---|
| **запит** | `set…`, перший `render` | — |
| **рендер** | React **викликає** ваші функції, збирає нове дерево | може початися й бути кинутим |
| **фіксація** | зміни в DOM, `ref`, ефекти розкладки | рівно раз |
| **малювання** | браузер показує пікселі; далі — ефекти | справа браузера |

«Компонент відрендерився» означає лише «функцію викликано». DOM міг і не змінитися:

```jsx
const log = [];
const Child = () => {
  log.push("render child");
  return <i>same</i>;
};
const App = () => {
  const [n, setN] = useState(0);
  log.push("render app");
  useLayoutEffect(() => {
    log.push("commit");
  });
  return (
    <>
      <Child />
      <button onClick={() => setN(n + 1)}>go</button>
    </>
  );
};
await render(<App />);
const node = $("i");
let changes = 0;
new MutationObserver((records) => (changes += records.length)).observe(document.body, {
  subtree: true,
  childList: true,
  characterData: true,
});
log.length = 0;
await click("go");
console.log(log, "| DOM changes:", changes, "| same node:", node === $("i"));
```

```text
["render app", "render child", "commit"] | DOM changes: 0 | same node: true
```

## 2. Хто рендериться

Компонент рендериться з трьох причин:

1. змінився **його стан**;
2. рендериться **батько**;
3. змінився **контекст**, який він читає.

«Змінилися пропси» — **не** причина. Пропси змінюються, бо батько рендериться, — а він рендерить дітей у будь-якому разі:

```jsx
const renders = {};
const count = (name) => (renders[name] = (renders[name] ?? 0) + 1);
const Plain = () => {
  count("plain child");
  return null;
};
const Memo = memo(() => {
  count("memo child");
  return null;
});
const Holder = ({ children }) => {
  const [n, setN] = useState(0);
  count("holder");
  return (
    <>
      <button onClick={() => setN(n + 1)}>{`n${n}`}</button>
      <Plain />
      <Memo />
      {children}
    </>
  );
};
const Passed = () => {
  count("passed as children");
  return null;
};
await render(
  <Holder>
    <Passed />
  </Holder>,
);
await click("n0");
await click("n1");
console.log(renders);
```

```text
{ holder: 3, "plain child": 3, "memo child": 1, "passed as children": 1 }
```

Два винятки: `memo` — «пропусти, якщо пропси ті самі», і **той самий елемент** (`children`, створені вище). Це нормальна поведінка, а не біда: рендер зазвичай коштує мікросекунди. Коли таки біда — [11-performance.md](11-performance.md).

## 3. Стан — знімок, оновлення — запит

```jsx
const App = () => {
  const [n, setN] = useState(0);
  const add = () => {
    setN(n + 1);
    setN(n + 1);
    console.log("n is still", n);
    setN((x) => x + 1);
  };
  return <button onClick={add}>{`n${n}`}</button>;
};
await render(<App />);
await click("n0");
console.log(text());
```

```text
n is still 0
n2
```

`n` — константа цього рендеру. Перші дві команди сказали «зроби 1», третя — «додай один до того, що в черзі». Усі три дали **один** рендер: React збирає оновлення й виконує разом, зокрема й у таймерах та після `await`:

```jsx
let renders = 0;
const App = () => {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  renders++;
  const later = async () => {
    await sleep(10);
    setA(1);
    setB(1);
  };
  return <button onClick={later}>go{a + b}</button>;
};
await render(<App />);
renders = 0;
await click("go0");
await sleep(60);
console.log(text(), "renders:", renders);
```

```text
go2 renders: 1
```

Потрібен DOM **негайно** — `flushSync(() => setN(1))`: рідкісний випадок, як-от прокрутка до щойно доданого.

## 4. Те саме значення — без оновлення

Порівняння — `Object.is`. Звідси головна вимога до стану:

```jsx
const App = () => {
  const [items, setItems] = useState(["a"]);
  const mutate = () => {
    items.push("b");
    setItems(items);
  };
  return (
    <>
      <output>{items.join()}</output>
      <button onClick={mutate}>mutate</button>
      <button onClick={() => setItems([...items, "c"])}>copy</button>
    </>
  );
};
await render(<App />);
await click("mutate");
console.log($("output").textContent);
await click("copy");
console.log($("output").textContent);
```

```text
a
a,b,c
```

Масив змінився, а посилання — ні, і React нічого не побачив. Після `copy` раптом з'явилися **обидві** літери — ось чому такі помилки важко шукати.

Інколи після `set` тим самим значенням React усе ж викличе функцію ще раз, щоб переконатися, і зупиниться. Не рахуйте на точну кількість рендерів.

## 5. Порівняння дерев

Повне порівняння двох дерев надто дороге. React вірить двом припущенням:

**Інший тип — інше дерево.** `<div>` став `<section>`, `Login` став `Profile` — старе знищується **цілком** зі станом і вузлами, нове будується з нуля.

**Той самий тип на тому самому місці — той самий екземпляр.** Стан лишається, оновлюються пропси.

```jsx
const Field = ({ label }) => (
  <label>
    {label} <input />
  </label>
);
const typed = async (before, after) => {
  await unmount();
  await render(before);
  await type("tea");
  await render(after);
  return JSON.stringify($("input").value);
};
await render(<p />);
console.log("same type, new props:  ", await typed(<Field label="name" />, <Field label="email" />));
console.log(
  "other type around:     ",
  await typed(
    <div>
      <Field />
    </div>,
    <section>
      <Field />
    </section>,
  ),
);
console.log("other key:             ", await typed(<Field key="1" />, <Field key="2" />));
console.log(
  "null before stays put: ",
  await typed(
    <>
      {null}
      <Field />
    </>,
    <>
      {<b>!</b>}
      <Field />
    </>,
  ),
);
```

```text
same type, new props:   "tea"
other type around:      ""
other key:              ""
null before stays put:  "tea"
```

Останнє важливе: `{condition && <b/>}` лишає `false` на своєму місці, тож сусіди не зсуваються.

**Місце** — це місце в **дереві React**, а не рядок у коді:

```jsx
const Counter = ({ who }) => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`${who} ${n}`}</button>;
};
const Game = ({ isAnn, keyed }) =>
  isAnn ? (
    <Counter key={keyed ? "ann" : undefined} who="ann" />
  ) : (
    <Counter key={keyed ? "bob" : undefined} who="bob" />
  );
for (const keyed of [false, true]) {
  await render(<Game key={keyed} isAnn keyed={keyed} />);
  await click("ann 0");
  await render(<Game key={keyed} isAnn={false} keyed={keyed} />);
  console.log(keyed ? "with keys:" : "no keys:  ", text());
}
```

```text
no keys:   bob 1
with keys: bob 0
```

Два різні рядки коду, а для React — той самий `Counter` на тому самому місці: Боб успадкував рахунок Анни. `key` каже «це інший».

## 6. Скидання через `key`

Найпростіший спосіб «почати заново», коли відкрили іншого користувача:

```jsx
<ProfileForm key={user.id} user={user} />
```

Жодних ефектів, що очищають десять полів. Зворотне — «зберегти стан, коли сховали» — роблять піднятим станом або `<Activity>` ([09-portals-activity-transitions.md](09-portals-activity-transitions.md)).

## 7. Під капотом: Fiber

Коротко; докладно — у курсі [[React зсередини — зміст]].

Коротко; докладно — у курсі [[React зсередини — зміст]].

Для кожного місця в дереві React тримає об'єкт — **волокно** (fiber): тип, `key`, пропси, список комірок хуків, посилання на батька, дитину, сусіда.

- **Два дерева**: поточне (на екрані) і робоче. Рендер будує робоче; фіксація просто міняє їх ролями.
- **Зв'язний список, а не рекурсія**: роботу можна спинити після будь-якого волокна й продовжити.
- **Пріоритети** (lanes): клік і введення — термінові; `startTransition` — ні, його можна перервати.

Звідси вимога чистоти: рендер могли **почати й кинути**. Якщо він устиг щось змінити зовні — зміна лишилася, а екрана не було.

```jsx
const slow = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const started = [];
const shown = [];
const Row = () => {
  slow(10);
  return null;
};
const Page = memo(({ name }) => {
  started.push(name);
  useEffect(() => {
    shown.push(name);
  }, [name]);
  return Array.from({ length: 20 }, (_, i) => <Row key={name + i} />);
});
const App = () => {
  const [page, setPage] = useState("home");
  const [, startTransition] = useTransition();
  return (
    <>
      {["big", "last"].map((name) => (
        <button key={name} onClick={() => startTransition(() => setPage(name))}>
          {name}
        </button>
      ))}
      <Page name={page} />
    </>
  );
};
await render(<App />);
const [big, last] = document.querySelectorAll("main button");
big.click();
await sleep(50);
last.click();
await sleep(700);
console.log("started:", new Set(started).size, "| shown:", shown);
```

```text
started: 3 | shown: ["home", "last"]
```

## 8. React і Vue: дві відповіді

| | React | Vue |
|---|---|---|
| як довідується про зміну | `set…` каже сам | `Proxy` перехоплює запис |
| стан | незмінний знімок | змінюваний об'єкт |
| що перераховує | компонент і піддерево | лише залежне від поля |
| похідні дані | вираз у рендері, `useMemo` | `computed` |
| побічні дії | `useEffect` із переліком залежностей | `watch`, залежності самі |
| типові пастки | мутація, застаріле замикання, зайві рендери | загублена реактивність після деструктуризації |
| ціна | повторні виклики функцій | обгортки й облік залежностей |

Третя відповідь — **сигнали** (Solid, Svelte, Preact Signals): компонент виконується раз, а оновлюються окремі вузли, прив'язані до значень.

React тим часом зближує відстань з іншого боку: **React Compiler** під час збірки сам вставляє запам'ятовування, і зайві рендери зникають без `memo` у коді.

## Кілька способів зрозуміти

**1. Як ресторан.** Замовлення (запит) → кухар готує (рендер) → офіціант ставить на стіл (фіксація) → ви бачите страву (малювання). Кухар може викинути недоварене; зі столу вже не забирають.

**2. Як `git diff`.** Нова версія файла пишеться цілком, а в сховище йде різниця.

**3. Як перекличка.** React іде місцями: «на третьому місці досі `Counter`? — той самий». Прізвищ (`key`) не спитає, якщо їх не дали.

### Ключовий приклад: чернетка чужого листа — трьома способами

Почали писати Анні, перемкнулися на Боба. Чернетка має зникнути.

```jsx
const check = async (App) => {
  await render(<App key={App.name} to="ann" />);
  await type("secret");
  const seen = [];
  const observer = new MutationObserver(() => seen.push($("output").textContent));
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  await render(<App key={App.name} to="bob" />);
  observer.disconnect();
  console.log(
    App.name.padEnd(9),
    "end:",
    $("output").textContent,
    "| bob ever saw it:",
    seen.includes("bob: secret"),
  );
};
const Editor = ({ to, draft, setDraft }) => (
  <>
    <input value={draft} onChange={(event) => setDraft(event.target.value)} />
    <output>{`${to}: ${draft}`}</output>
  </>
);

const Forgot = ({ to }) => {
  const [draft, setDraft] = useState("");
  return <Editor to={to} draft={draft} setDraft={setDraft} />;
};
await check(Forgot);

const ByEffect = ({ to }) => {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDraft(""));
    return () => clearTimeout(id);
  }, [to]);
  return <Editor to={to} draft={draft} setDraft={setDraft} />;
};
await check(ByEffect);

const ByKey = ({ to }) => <Forgot key={to} to={to} />;
await check(ByKey);
```

```text
Forgot    end: bob: secret | bob ever saw it: true
ByEffect  end: bob:  | bob ever saw it: true
ByKey     end: bob:  | bob ever saw it: false
```

- **Нічого не робити** — таємниця Анни пішла Бобові.
- **Очистити після** — зрештою правильно, але кадр із чужою чернеткою таки був.
- **`key`** ✓ — інший адресат — інший редактор; старого стану просто не існує.

**Урок:** питання «як скинути стан?» здебільшого означає «це той самий об'єкт чи інший?». Інший — дайте інший `key`.

### Передбачте

1. Батько рендериться, пропси дитини ті самі. Чи рендериться дитина? 2. `setN(n + 1); setN(n + 1);` — на скільки зросте? 3. `{isA ? <Input /> : <Input />}` — чи збережеться введене?

*Міркування:* 1 — так, без `memo`. 2 — на один. 3 — так: той самий тип, те саме місце.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| мутація стану | екран не оновився | копія |
| читати стан одразу після `set` | старе значення | змінна або оновлювач |
| `set…` прямо в тілі рендеру | нескінченний цикл | обробник; рідко — за умовою |
| `key={Math.random()}` | усе створюється заново | сталий `id` |
| побічна дія в рендері | виконується кілька разів | обробник, ефект |
| боротися з кожним рендером | складний код | спершу виміряти |

## Шпаргалка

```text
запит → рендер (виклик функцій) → фіксація (DOM) → малювання → ефекти
рендерить: свій стан · батько · контекст           пропускає: memo, той самий елемент
той самий тип + місце + key → стан лишається;   інакше — з нуля
стан = знімок;   set = запит;   кілька set → один рендер
порівняння — Object.is → нові об'єкти замість змінених
```

## Задачі для закріплення

### Рівень 1. Черга й знімок

**1.** Що покаже?

```jsx
const A = () => {
  const [n, set] = useState(1);
  return (
    <button
      onClick={() => {
        set(n + 5);
        set((x) => x * 2);
        set((x) => x - 1);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n1");
console.log(text());
```

**2.** А якщо останнім стоїть значення?

```jsx
const A = () => {
  const [n, set] = useState(1);
  return (
    <button
      onClick={() => {
        set((x) => x + 1);
        set(42);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n1");
console.log(text());
```

**3.** Затриманий журнал: яке число?

```jsx
const A = () => {
  const [n, set] = useState(0);
  return (
    <button
      onClick={() => {
        set(n + 1);
        setTimeout(() => console.log(n), 60);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n0");
await sleep(80);
```

**4.** Прочитайте DOM відразу після оновлення.

```jsx
const A = () => {
  const [n, set] = useState(0);
  return (
    <button
      onClick={(e) => {
        const b = e.currentTarget;
        set(1);
        const x = b.textContent;
        flushSync(() => set(2));
        console.log(x, b.textContent);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n0");
```

**5.** Змінили вкладене поле на місці. Що на екрані?

```jsx
const A = () => {
  const [u, set] = useState({ a: { b: 1 } });
  return (
    <>
      <output>{u.a.b}</output>
      <button
        onClick={() => {
          u.a.b = 2;
          set(u);
        }}
      >
        bad
      </button>
      <button onClick={() => set({ ...u, a: { ...u.a, b: 3 } })}>good</button>
    </>
  );
};
await render(<A />);
await click("bad");
const x = $("output").textContent;
await click("good");
console.log(x, $("output").textContent);
```

### Рівень 2. Тотожність

**6.** Чи збережеться стан? `<div><C/></div>` → `<div><b/><C/></div>`.

```jsx
const C = () => <input />;
await render(
  <div>
    <C />
  </div>,
);
await type("x");
await render(
  <div>
    <b />
    <C />
  </div>,
);
console.log(JSON.stringify($("input").value));
```

**7.** Ті самі, але з `key`.

```jsx
const C = () => <input />;
await render(<div>{[<C key="c" />]}</div>);
await type("x");
await render(<div>{[<b key="b" />, <C key="c" />]}</div>);
console.log(JSON.stringify($("input").value));
```

**8.** Скиньте лише таймер гри, а не всю сторінку.

```jsx
const Timer = () => {
  const [t, set] = useState(0);
  return <button onClick={() => set(t + 1)}>{`t${t}`}</button>;
};
const A = () => {
  const [game, set] = useState(1);
  return (
    <>
      <Timer key={game} />
      <button onClick={() => set(game + 1)}>new</button>
      <output>{game}</output>
    </>
  );
};
await render(<A />);
await click("t0");
await click("new");
console.log(text());
```

**9.** Скільки разів змонтується?

```jsx
let m = 0;
const C = () => {
  useEffect(() => {
    m++;
  }, []);
  return null;
};
for (const k of [1, 1, 2, 1]) await render(<C key={k} />);
console.log(m);
```

**10.** Хто рендериться після кліку в `B`? Дерево `A > (B > C) + D`.

```jsx
const log = [];
const C = () => {
  log.push("C");
  return null;
};
const D = () => {
  log.push("D");
  return null;
};
const B = () => {
  const [n, set] = useState(0);
  log.push("B");
  return (
    <>
      <button onClick={() => set(1)}>go</button>
      <C />
    </>
  );
};
const A = () => {
  log.push("A");
  return (
    <>
      <B />
      <D />
    </>
  );
};
await render(<A />);
log.length = 0;
await click("go");
console.log(log);
```

### Рівень 3. Міркування

**11.** Чому рендер мусить бути чистим, якщо «працює й так»?

**12.** Умовний `set` у рендері: коли дозволено?

```jsx
const A = ({ items }) => {
  const [prev, setPrev] = useState(items);
  const [sel, setSel] = useState(1);
  if (items !== prev) {
    setPrev(items);
    setSel(0);
  }
  return <p>{sel}</p>;
};
const a = [],
  b = [];
await render(<A items={a} />);
const x = text();
await render(<A items={b} />);
console.log(x, text());
```

**13.** Дерево з 10 000 вузлів, змінився один листок зі своїм станом. Скільки компонентів рендериться?

**14.** Чим відрізняються «рендер» у React і «рендер» у браузері?

### Відповіді

1. `n11`

2. `n42`

3. `0`

   Число рендеру, в якому створено обробник.

4. `n0 n2`

5. `1 3`

6. `""`

   Ні: на першому місці тепер `<b>`, а `C` зсунувся.

7. `"x"`

8. `t0new2`

9. `3`

   `1 → 2 → 1`: повернення до старого ключа — теж новий екземпляр.

10. `["B", "C"]`

11. Його можуть викликати двічі (`StrictMode`), кинути на півдорозі (перехід), пропустити (`memo`, компілятор). Код, що залежить від кількості викликів, ламається за кожної з цих нагод.

12. `1 0`

   Лише для **свого** стану й під умовою, що стане хибною. Здебільшого `key` простіший.

13. Лише він і його піддерево. До решти React навіть не заходить.

14. У React — виклик функцій і порівняння, без пікселів. У браузері — обчислення стилів, розкладка, малювання. Перше може не спричинити другого.
