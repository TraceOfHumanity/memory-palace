# Як працюють хуки

Компонент — це функція. Функція після `return` забуває все. Звідки ж вона «пам'ятає» лічильник? Пам'ять тримає не вона, а **React**, а **хук** — це дзвінок до нього: «дай мені те, що я в тебе лишив».

Уся решта — правила, дивні помилки, порядок викликів — випливає з одного питання: **як React дізнається, про яку саме комірку пам'яті ви питаєте?**

Пов'язані нотатки: [02-useState.md](02-useState.md), [05-useEffect.md](05-useEffect.md), [20-custom-hooks.md](20-custom-hooks.md), [04-rendering.md](../04-rendering.md).

## 1. Комірки за порядком виклику

У виклику `useState(0)` немає імені. React розрізняє комірки за **порядком**: перший виклик — перша комірка, другий — друга. Напишемо крихітний React, щоб це побачити:

```jsx
const cells = [];
let cursor = 0;
const tinyUseState = (initial) => {
  const index = cursor++;
  if (!(index in cells)) cells[index] = initial;
  const set = (value) => {
    cells[index] = value;
    draw();
  };
  return [cells[index], set];
};
const Profile = () => {
  const [name, setName] = tinyUseState("Ann");
  const [age, setAge] = tinyUseState(30);
  return { view: `${name}, ${age}`, setName, setAge };
};
let screen;
const draw = () => {
  cursor = 0;
  screen = Profile();
  console.log(screen.view, cells);
};
draw();
screen.setAge(31);
screen.setName("Bob");
```

```text
Ann, 30 ["Ann", 30]
Ann, 31 ["Ann", 31]
Bob, 31 ["Bob", 31]
```

Це справді вся ідея. У React комірки зберігаються не в глобальному масиві, а в **списку при конкретному екземплярі** компонента — у вузлі дерева, який називають **fiber**. Тому два лічильники на екрані мають окрему пам'ять.

## 2. Чому не можна в `if`

Зламаймо власну версію: другий хук викликається не завжди.

```jsx
const cells = ["Ann", 30, "dark"];
const read = (withAge) => {
  let cursor = 0;
  const next = () => cells[cursor++];
  const name = next();
  const age = withAge ? next() : null;
  const theme = next();
  return { name, age, theme };
};
console.log(read(true));
console.log(read(false));
```

```text
{ name: "Ann", age: 30, theme: "dark" }
{ name: "Ann", age: null, theme: 30 }
```

Вік пропустили — і тема отримала значення `30`. Ніякої помилки, лише **чужі дані**. Щоб до цього не доходило, React у режимі розробки порівнює порядок і кричить:

```jsx
const Card = ({ open }) => {
  const [name] = useState("Ann");
  if (open) useEffect(() => {});
  const label = useMemo(() => name.toUpperCase(), [name]);
  return <p>{label}</p>;
};
await render(<Card open={false} />);
await render(<Card open />);
```

```text
error: React has detected a change in the order of Hooks called by Card. This will lead to bugs and errors if not fixed. For more information, read the Rules of Hooks: https://react.dev/link/rules-of-hooks
uncaught: Rendered more hooks than during the previous render.
```

Звідси **перше правило: викликати хуки лише на верхньому рівні** — не в умовах, циклах, після раннього `return`, у колбеках чи `try`. Тоді порядок однаковий у кожному рендері.

Виняток один — `use` ([14-use.md](14-use.md)): він не має комірки за порядком, тому дозволений в умовах.

## 3. Як обійтися без умовного хука

Умову переносять **усередину** хука або в **окремий компонент**:

```jsx
const useTitle = (title) => {
  useEffect(() => {
    if (title === null) return;
    document.title = title;
    console.log("title:", title);
  }, [title]);
};
const Editor = ({ user }) => {
  const [draft, setDraft] = useState(`Hi, ${user}`);
  return <button onClick={() => setDraft("edited")}>{draft}</button>;
};
const Page = ({ user }) => {
  useTitle(user ? `Page of ${user}` : null);
  if (!user) return <p>sign in</p>;
  return <Editor key={user} user={user} />;
};
await render(<Page user={null} />);
console.log(text());
await render(<Page user="Ann" />);
console.log(text());
```

```text
sign in
title: Page of Ann
Hi, Ann
```

`Editor` має власні хуки, і вони з'являються та зникають **разом із ним**. Це звичайний прийом: «хук за умовою» — майже завжди сигнал, що тут живуть два компоненти.

Для списку те саме: не `items.map(() => useState())`, а компонент `Item` на кожен елемент.

## 4. Де взагалі можна викликати

**Друге правило:** хуки викликають лише з **компонентів** і **власних хуків**. Поза рендером React не знає, чий це дзвінок:

```jsx
const attempt = (name, action) => {
  try {
    action();
  } catch (error) {
    console.log(name, "→", error.message.slice(0, 60));
  }
};
attempt("module level", () => useState(0));
const App = () => <button onClick={() => attempt("in a handler", () => useState(0))}>go</button>;
await render(<App />);
await click("go");
```

```text
error: Invalid hook call. Hooks can only be called inside of the body of a function component. This could happen for one of the following reasons:
module level → Cannot read properties of null (reading 'useState')
in a handler → Invalid hook call. Hooks can only be called inside of the bo
```

Помилка «Invalid hook call» має три причини: виклик не там; компонент викликали як функцію (`App()` замість `<App />`) поза рендером; у збірці **дві копії React** — тоді одна рендерить, а друга порожня.

А чим поганий `Child()` замість `<Child />` усередині рендеру? Хуки `Child` стають хуками **батька**:

```jsx
const Counter = () => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`n${n}`}</button>;
};
const AsElement = ({ show }) => <div>{show && <Counter />}</div>;
const AsCall = ({ show }) => {
  const box = useRef(null);
  return <div ref={box}>{show && Counter()}</div>;
};
await render(<AsElement show />);
await render(<AsElement show={false} />);
console.log("element: fine");
await render(<AsCall show />);
await render(<AsCall show={false} />);
```

```text
element: fine
uncaught: Rendered fewer hooks than expected. This may be caused by an accidental early return statement.
```

## 5. Рендер, фіксація, малювання

Слово «рендер» у React означає **викликати функцію компонента**, а не змінити екран. Оновлення має три етапи:

1. **Рендер.** React викликає компоненти й отримує опис. DOM не чіпають.
2. **Фіксація** (commit). Різницю застосовують до DOM, заповнюють `ref`, виконують `useLayoutEffect`.
3. **Після малювання.** Браузер показує кадр, потім виконуються `useEffect`.

```jsx
const App = ({ value }) => {
  const box = useRef(null);
  console.log("1 render", value, "dom:", box.current?.textContent);
  useLayoutEffect(() => console.log("2 layout", value, "dom:", box.current.textContent));
  useEffect(() => console.log("3 effect", value));
  return <p ref={box}>{value}</p>;
};
await render(<App value="a" />);
await render(<App value="b" />);
```

```text
1 render a dom: undefined
2 layout a dom: a
3 effect a
1 render b dom: a
2 layout b dom: b
3 effect b
```

Під час рендеру `"b"` на екрані ще `"a"`. Перший етап React може **почати, кинути й почати знову**, тому рендер мусить бути чистим: без запитів, підписок, запису в `ref` і зміни зовнішніх змінних.

## 6. Суворий режим

`<StrictMode>` навмисно викликає компонент двічі й двічі запускає ефекти, щоб нечистота стала видною. Лише під час розробки.

```jsx
let visits = 0;
const Impure = () => {
  visits++;
  return <p>{visits}</p>;
};
await render(<Impure />);
console.log("plain:", text());
await unmount();
visits = 0;
await render(
  <StrictMode>
    <Impure />
  </StrictMode>,
);
console.log("strict:", text());
```

```text
plain: 1
strict: 2
```

Чистий компонент подвійного виклику не помітив би. Число `2` — не помилка React, а **виявлена** помилка: компонент змінює зовнішнє під час рендеру.

## 7. Мапа хуків

| Питання | Хук |
|---|---|
| запам'ятати й перемалювати | [`useState`](02-useState.md), [`useReducer`](03-useReducer.md) |
| запам'ятати й **не** перемальовувати | [`useRef`](04-useRef.md) |
| синхронізуватися із зовнішнім світом | [`useEffect`](05-useEffect.md), [`useEffectEvent`](07-useEffectEvent.md) |
| виміряти чи поправити до малювання | [`useLayoutEffect`](06-useLayoutEffect.md) |
| не рахувати двічі, зберегти посилання | [`useMemo`](08-useMemo.md), [`useCallback`](09-useCallback.md) |
| дістати значення здалеку | [`useContext`](10-useContext.md), [`use`](14-use.md) |
| читати чуже сховище | [`useSyncExternalStore`](11-useSyncExternalStore.md) |
| не гальмувати введення | [`useTransition`](12-useTransition.md), [`useDeferredValue`](13-useDeferredValue.md) |
| форми й дії | [`useActionState`](15-useActionState.md), [`useOptimistic`](16-useOptimistic.md) |
| зв'язати `label` з полем | [`useId`](17-useId.md) |
| дати батькові команди | [`useImperativeHandle`](18-useImperativeHandle.md) |

## Кілька способів зрозуміти

**1. Як камера схову.** Ви приходите й кажете: «мої комірки, по черзі». Перша, друга, третя. Пропустите одну — і відчините чужу.

**2. Як масив без назв.** `const [a, b, c] = cells`: сенс несе місце. Приберіть середній — і `c` стане `b`.

**3. Як розмова.** Рендер — питання «який вигляд зараз?». Відповідь не змінює світу. Дії відбуваються потім: в обробниках та ефектах.

### Ключовий приклад: запит лише для відкритої панелі — трьома способами

```jsx
const log = (...parts) => console.log(...parts);

const useDetails = (id) => {
  const [details, setDetails] = useState(null);
  useEffect(() => {
    if (id === null) return;
    log("  load", id);
    setDetails(`details of ${id}`);
  }, [id]);
  return details;
};
const Inside = ({ open }) => <p>{useDetails(open ? 7 : null) ?? "closed"}</p>;
await render(<Inside open={false} />);
await render(<Inside open />);
log("condition inside:", text());

const Panel = ({ id }) => <p>{useDetails(id)}</p>;
const Outside = ({ open }) => (open ? <Panel id={7} /> : <p>closed</p>);
await render(<Outside open={false} />);
await render(<Outside open />);
log("own component:", text());

const OnClick = () => {
  const [details, setDetails] = useState("closed");
  const open = () => {
    log("  load", 7);
    setDetails("details of 7");
  };
  return <button onClick={open}>{details}</button>;
};
await render(<OnClick />);
await click("closed");
log("in the handler:", text());
```

```text
  load 7
condition inside: details of 7
  load 7
own component: details of 7
  load 7
in the handler: details of 7
```

- **Умова всередині хука** ✓ — коли панель і так на екрані.
- **Окремий компонент** ✓ — стан зникає із закриттям; зазвичай найчистіше.
- **В обробнику** ✓ — якщо причина запиту — **клік**, ефект узагалі не потрібен.

**Урок:** заборона умовних хуків — не обмеження, а підказка. Спитайте «**чому** це має статися?», і місце для коду знайдеться саме.

### Передбачте

1. У компоненті 3 хуки, на екрані 5 таких компонентів. Скільки комірок? 2. Чи змінює рендер екран? 3. Чи можна поставити `useState` **після** `const x = compute()`?

*Міркування:* 1 — 15. 2 — ні, лише фіксація. 3 — так: важливий порядок хуків між собою, а не те, що стоїть між ними.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| хук після `if (!data) return` | кількість хуків різна | усі хуки до першого `return` |
| хук у циклі | порядок залежить від довжини | компонент на елемент |
| хук в обробнику або `setTimeout` | Invalid hook call | хук угорі, результат — в обробнику |
| `Child()` замість `<Child />` | хуки стають батьківськими | JSX |
| дві копії React | Invalid hook call скрізь | одна версія (`npm ls react`) |
| зміна зовнішньої змінної в рендері | різні результати, видно в StrictMode | стан або ефект |
| вимкнути правило лінтера | тиха помилка пізніше | переписати код |

## Шпаргалка

```js
комірка = порядковий номер виклику хука в ЦЬОМУ екземплярі
лише верхній рівень; лише компоненти й власні хуки; виняток — use
рендер (чистий, може повторитися) → фіксація (DOM, ref, layout) → малювання → effect
хук «за умовою» → умова всередині або окремий компонент
інший key або тип на тому самому місці → нові комірки
```

## Задачі для закріплення

### Рівень 1. Правила

**1.** Чи порушено правила?

```jsx
const A = ({ user }) => {
  const [n] = useState(0);
  if (!user) return <p>none</p>;
  return <p>{user + n}</p>;
};
await render(<A user={null} />);
await render(<A user="Ann" />);
console.log(text());
```

**2.** А тут?

```jsx
const A = ({ user }) => {
  if (!user) return <p>none</p>;
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{user + n}</button>;
};
await render(<A user="Ann" />);
await click("Ann0");
await render(<A user={null} />);
await render(<A user="Ann" />);
console.log(text());
```

**3.** Чому `use` можна викликати в `if`, а `useState` — ні?

**4.** Чи можна викликати хук усередині `useMemo`?

**5.** Перепишіть: `items.map((item) => { const [open, setOpen] = useState(false); … })`.

```jsx
const Item = ({ name }) => {
  const [open, setOpen] = useState(false);
  return <button onClick={() => setOpen(!open)}>{name + (open ? "-" : "+")}</button>;
};
const List = ({ items }) => items.map((name) => <Item key={name} name={name} />);
await render(<List items={["a", "b"]} />);
await click("b+");
await render(<List items={["b", "c", "a"]} />);
console.log(text());
```

**6.** Чи можна назвати власний хук `getUser`, якщо всередині `useState`?

**7.** Чи можна викликати хук у класовому компоненті?

### Рівень 2. Пам'ять і місце

**8.** Що надрукує після обміну?

```jsx
const C = ({ name }) => {
  const [first] = useState(name);
  return <i>{`${name}:${first} `}</i>;
};
await render([<C key="a" name="a" />, <C key="b" name="b" />]);
await render([<C key="b" name="b" />, <C key="a" name="a" />]);
console.log(text());
```

**9.** А якщо ключі — номери?

```jsx
const C = ({ name }) => {
  const [first] = useState(name);
  return <i>{`${name}:${first} `}</i>;
};
const L = ({ names }) => names.map((n, i) => <C key={i} name={n} />);
await render(<L names={["a", "b"]} />);
await render(<L names={["b", "a"]} />);
console.log(text());
```

**10.** Чи збережеться стан, якщо компонент загорнути в `div`?

```jsx
const C = () => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`n${n}`}</button>;
};
await render(<C />);
await click("n0");
await render(
  <div>
    <C />
  </div>,
);
console.log(text());
```

**11.** Компонент оголошено всередині компонента. Що станеться зі станом?

```jsx
const App = ({ t }) => {
  const Inner = () => {
    const [n, setN] = useState(0);
    return <button onClick={() => setN(n + 1)}>{`n${n}`}</button>;
  };
  return (
    <div title={t}>
      <Inner />
    </div>
  );
};
await render(<App t="1" />);
await click("n0");
console.log(text());
await render(<App t="2" />);
console.log(text());
```

**12.** Два однакові компоненти за умовою — одна комірка чи дві?

```jsx
const C = ({ who }) => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{who + n}</button>;
};
const App = ({ a }) => (a ? <C who="ann" /> : <C who="bob" />);
await render(<App a />);
await click("ann0");
await render(<App a={false} />);
console.log(text());
```

### Рівень 3. Етапи

**13.** Порядок виводу?

```jsx
const Child = () => {
  console.log("child render");
  useEffect(() => console.log("child effect"));
  return null;
};
const Parent = () => {
  console.log("parent render");
  useEffect(() => console.log("parent effect"));
  return <Child />;
};
await render(<Parent />);
```

**14.** Чи можна прочитати `ref.current` під час першого рендеру?

```jsx
const A = () => {
  const r = useRef(null);
  console.log("render", r.current);
  useEffect(() => console.log("effect", r.current));
  return <hr ref={r} />;
};
await render(<A />);
```

**15.** Скільки рендерів у суворому режимі після одного кліку?

```jsx
let n = 0;
const A = () => {
  n++;
  const [v, set] = useState(0);
  return <button onClick={() => set(v + 1)}>go{v}</button>;
};
await render(
  <StrictMode>
    <A />
  </StrictMode>,
);
const first = n;
await click("go0");
console.log(first, n);
```

**16.** Чому запит під час рендеру — погано, навіть якщо він «лише читає»?

**17.** Чи перерендериться дитина, коли змінився стан батька, а її пропси ті самі?

```jsx
let child = 0;
const Child = () => {
  child++;
  return null;
};
const Same = memo(Child);
const P = ({ C }) => {
  const [v, set] = useState(0);
  return (
    <>
      <button onClick={() => set(v + 1)}>{`b${v}`}</button>
      <C />
    </>
  );
};
await render(<P C={Child} />);
await click("b0");
const plain = child;
child = 0;
await render(<P C={Same} key="2" />);
await click("b0");
console.log(plain, child);
```

**18.** Допишіть власному `useState` функцію-оновлювач.

```jsx
const cells = [];
const useCell = (initial) => {
  if (!cells.length) cells.push(initial);
  return [
    cells[0],
    (next) => {
      cells[0] = typeof next === "function" ? next(cells[0]) : next;
    },
  ];
};
const [, set] = useCell(1);
set((n) => n + 1);
set((n) => n * 10);
console.log(useCell()[0]);
```

**19.** Власний `useMemo` на комірках.

```jsx
const cells = [];
let at = 0;
const memoize = (compute, deps) => {
  const i = at++;
  const old = cells[i];
  if (old && deps.every((d, k) => Object.is(d, old.deps[k]))) return old.value;
  cells[i] = { value: compute(), deps };
  return cells[i].value;
};
let runs = 0;
for (const x of [1, 1, 2]) {
  at = 0;
  memoize(() => runs++, [x]);
}
console.log(runs);
```

**20.** Де виникне помилка, якщо бібліотека компонентів принесла власну копію React?

**21.** Хук викликається в `try`, але без умови. Чому лінтер проти для `use`?

**22.** Чи можна зберегти порядок хуків, викликаючи «порожній» хук в `else`?

```jsx
const useA = (x) => useState(x)[0];
const App = ({ on }) => <p>{on ? useA("yes") : useA("no")}</p>;
await render(<App on />);
await render(<App on={false} />);
console.log(text());
```

### Відповіді

1. `Ann0`

   Ні: усі хуки стоять до раннього `return`.

2. `Ann0`

   Так, і це найпідступніший випадок: хуків стало **нуль**, а таку зміну React не розпізнає. Помилки немає — лічильник просто мовчки зник. Перенесіть `useState` угору.

3. `useState` шукає комірку за порядком. `use` отримує **сам ресурс** (проміс або контекст) аргументом, тож порядок йому не потрібен.

4. Ні: колбек виконується не завжди, тож порядок стане змінним. Хук — угору, його результат — у залежності.

5. `b-c+a+`

   Кожен `Item` має власну комірку, а `key` зберігає її при перестановці.

6. Працюватиме, але лінтер не перевірить правил, а читач не здогадається. Префікс `use` — договір.

7. Ні. Класи мають `this.state` і методи життєвого циклу; логіку з хуком виносять у функційний компонент-обгортку.

8. `b:b a:a `

9. `b:a a:b `

   Комірки лишилися на місцях, а імена переїхали: стан «прилип» до позиції.

10. `n0`

   На тому самому місці став інший тип (`div` замість `C`), усе піддерево створено заново.

11. Результат:

   ```text
   n1
   n0
   ```

   Кожен рендер створює **нову** функцію `Inner`, тобто новий тип. Оголошуйте компоненти на рівні модуля.

12. `bob1`

   Одна: те саме місце й той самий тип. Щоб розділити — різні `key`.

13. Результат:

   ```text
   parent render
   child render
   child effect
   parent effect
   ```

   Рендер іде згори вниз, ефекти — знизу вгору: батьків ефект може розраховувати на готових дітей.

14. Результат:

   ```text
   render null
   effect <hr>
   ```

15. `2 4`

16. Рендерів може бути більше, ніж показів: React повторює й кидає роботу. Запит піде кілька разів, а його результат нікуди покласти без нового рендеру — і коло замкнеться.

17. `2 1`

   Типово — так; `memo` зупиняє, коли пропси рівні.

18. `20`

19. `2`

   Вся «магія» залежностей — порівняння масивів через `Object.is`.

20. У першому ж її хуку: рендерить ваша копія, а хук звертається до внутрішнього стану іншої, де «поточного компонента» немає. Бібліотеки мають оголошувати React у `peerDependencies`.

21. `use` сигналізує про очікування **винятком**. `catch` перехопив би його й зламав Suspense. Помилки промісу ловить межа помилок.

22. `yes`

   Порядок формально той самий, і помилки немає — але комірка **спільна**: друга гілка отримала стан першої. Саме тому правило забороняє умову, а не лише різну кількість.
