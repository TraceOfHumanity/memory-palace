# `useContext`: значення просто з повітря

Тему вибрали нагорі, а потрібна вона кнопці на десятому рівні. Передавати її пропсом крізь дев'ять компонентів, яким вона ні до чого, — нудно й крихко. **Контекст** — труба: зверху налили (`<Theme value="dark">`), внизу відкрили кран (`useContext(Theme)`).

```js
const Theme = createContext("light");
const theme = useContext(Theme);
```

Контекст **не зберігає** стану й не керує ним. Він лише **доставляє** те, що дали.

Пов'язані нотатки: [03-useReducer.md](03-useReducer.md), [08-useMemo.md](08-useMemo.md), [11-useSyncExternalStore.md](11-useSyncExternalStore.md), [14-use.md](14-use.md).

## 1. Найближчий предок

```jsx
const Level = createContext(0);
const Section = ({ children }) => {
  const level = useContext(Level);
  return <Level value={level + 1}>{children}</Level>;
};
const Heading = ({ children }) => {
  const level = useContext(Level);
  return createElement(`h${level}`, null, children);
};
await render(
  <Section>
    <Heading>Shop</Heading>
    <Section>
      <Heading>Tea</Heading>
      <Section>
        <Heading>Green</Heading>
      </Section>
    </Section>
    <Heading>About</Heading>
  </Section>,
);
console.log(html());
```

```text
<h1>Shop</h1><h2>Tea</h2><h3>Green</h3><h1>About</h1>
```

`useContext` іде **вгору** від компонента до найближчого постачальника. `Section` читає значення згори й дає дітям на одиницю більше — кожен заголовок сам знає свій рівень.

`<Level value={…}>` — запис React 19; раніше писали `<Level.Provider value={…}>`.

Постачальник у **тому самому** компоненті не допоможе: він стоїть нижче за виклик.

```jsx
const Theme = createContext("default");
const App = () => {
  const theme = useContext(Theme);
  return <Theme value="dark">{theme}</Theme>;
};
await render(<App />);
console.log(text());
```

```text
default
```

## 2. Хто перемальовується

Коли змінилося `value` (за `Object.is`), React рендерить **усіх, хто читає**, навіть крізь `memo` посередині:

```jsx
const Theme = createContext("light");
const log = [];
const Reader = () => {
  log.push("reader");
  return <i>{useContext(Theme)}</i>;
};
const Middle = memo(() => {
  log.push("middle");
  return <Reader />;
});
const App = ({ theme }) => {
  log.push("app");
  return (
    <Theme value={theme}>
      <Middle />
    </Theme>
  );
};
await render(<App theme="light" />);
log.length = 0;
await render(<App theme="dark" />);
console.log(log, text());
```

```text
["app", "reader"] dark
```

`Middle` пропущено, а `Reader` оновлено.

## 3. Пастка: новий об'єкт щоразу

```jsx
const Session = createContext(null);
let reads = 0;
const Reader = memo(() => {
  reads++;
  return <i>{useContext(Session).user}</i>;
});
const Unstable = ({ children }) => {
  const [user] = useState("Ann");
  return <Session value={{ user }}>{children}</Session>;
};
const Stable = ({ children }) => {
  const [user] = useState("Ann");
  const value = useMemo(() => ({ user }), [user]);
  return <Session value={value}>{children}</Session>;
};
for (const Provider of [Unstable, Stable]) {
  const App = ({ tick }) => (
    <Provider>
      <Reader />
    </Provider>
  );
  await render(<App tick={1} />);
  reads = 0;
  await render(<App tick={2} />);
  await render(<App tick={3} />);
  console.log(Provider.name, "extra reads:", reads);
}
```

```text
Unstable extra reads: 2
Stable extra reads: 0
```

`{{ user }}` — новий об'єкт, отже «змінилося». Запам'ятайте його або передайте просте значення.

## 4. Розділити: дані окремо, дії окремо

Хто лише **змінює**, не мусить оновлюватися, коли дані змінилися:

```jsx
const Tasks = createContext(null);
const Dispatch = createContext(null);
const log = [];
const reducer = (tasks, text) => [...tasks, text];
const TasksProvider = ({ children }) => {
  const [tasks, dispatch] = useReducer(reducer, []);
  return (
    <Dispatch value={dispatch}>
      <Tasks value={tasks}>{children}</Tasks>
    </Dispatch>
  );
};
const AddButton = () => {
  log.push("button");
  const dispatch = useContext(Dispatch);
  return <button onClick={() => dispatch("tea")}>add</button>;
};
const Count = () => {
  log.push("count");
  return <output>{useContext(Tasks).length}</output>;
};
await render(
  <TasksProvider>
    <AddButton />
    <Count />
  </TasksProvider>,
);
log.length = 0;
await click("add");
console.log(log, $("output").textContent);
```

```text
["count"] 1
```

Постачальник зі станом і `children` — ще одна вигода: `children` створено зовні, тож оновлення стану не чіпає їх, лише читачів.

## 5. Безпечний контекст

Типове значення з `createContext(x)` дістається тим, над ким **немає постачальника**. Для теми це зручно. Для сеансу — приховує помилку. Краще сказати вголос:

```jsx
const createSafeContext = (name) => {
  const Context = createContext(undefined);
  Context.displayName = name;
  const useSafe = () => {
    const value = useContext(Context);
    if (value === undefined) throw new Error(`use${name} must be used inside <${name}>`);
    return value;
  };
  return [Context, useSafe];
};
const [Session, useSession] = createSafeContext("Session");
const Name = () => <i>{useSession().user}</i>;
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
await render(
  <Session value={{ user: "Ann" }}>
    <Name />
  </Session>,
);
console.log(text());
console.error = () => {};
await render(
  <Boundary>
    <Name />
  </Boundary>,
);
console.log(text());
```

```text
Ann
useSession must be used inside <Session>
```

Зверніть увагу: `value={undefined}` — це **не** «немає постачальника»; типове значення тоді не береться.

## 6. Складені компоненти

Контекст зв'язує частини однієї деталі, не примушуючи користувача передавати пропси:

```jsx
const TabsContext = createContext(null);
const Tabs = ({ start, children }) => {
  const [active, setActive] = useState(start);
  const value = useMemo(() => ({ active, setActive }), [active]);
  return <TabsContext value={value}>{children}</TabsContext>;
};
const Tab = ({ name }) => {
  const { active, setActive } = useContext(TabsContext);
  return (
    <button role="tab" aria-selected={active === name} onClick={() => setActive(name)}>
      {name}
    </button>
  );
};
const Panel = ({ name, children }) => useContext(TabsContext).active === name && <p>{children}</p>;
await render(
  <Tabs start="tea">
    <div>
      <Tab name="tea" />
      <Tab name="mug" />
    </div>
    <Panel name="tea">green and black</Panel>
    <Panel name="mug">white and blue</Panel>
  </Tabs>,
);
console.log($("p").textContent);
await click("mug");
console.log($("p").textContent);
```

```text
green and black
white and blue
```

## 7. Чи потрібен контекст

Перш ніж заводити:

1. **Два-три рівні пропсів — нормально.** Їх видно, їх легко простежити.
2. **Передайте готовий елемент.** Замість `<Layout user={user}>`, який передасть `user` далі, — `<Layout header={<Header user={user} />}>`.
3. **Чи це не часта зміна?** Координати миші в контексті оновлять усіх читачів 60 разів на секунду. Для такого — [`useSyncExternalStore`](11-useSyncExternalStore.md) або сховище з вибірковою підпискою.

Добре лягає: тема, мова, користувач, налаштування, зв'язок частин одного компонента.

**Вибіркової підписки немає:** читач `{ user, theme }` оновиться і через тему, навіть якщо бере лише `user`. Тому — кілька дрібних контекстів.

## Кілька способів зрозуміти

**1. Як Wi-Fi.** Точка доступу роздає, будь-хто в зоні ловить найближчу. Не треба тягнути кабель крізь кожну кімнату. Пароль змінили — перепідключилися всі.

**2. Як область видимості.** Функція бачить змінну найближчої зовнішньої області. Контекст — те саме, але за **деревом компонентів**, а не за вкладеністю коду.

**3. Як CSS-змінна.** `--color` діє вниз, поки хтось нижче не перевизначить.

### Ключовий приклад: двісті читачів і одне значення — трьома способами

```jsx
let renders = 0;
const cells = Array.from({ length: 200 }, (_, i) => i);
const check = async (title, App) => {
  await render(<App key={title} />);
  renders = 0;
  await click("5");
  console.log(title.padEnd(9), "cells rendered:", renders, "active:", $("[data-on=true]").textContent);
};
const Button = ({ id, on, pick }) => {
  renders++;
  return (
    <button data-on={on} onClick={() => pick(id)}>
      {id}
    </button>
  );
};

const Active = createContext(null);
const Cell = memo(({ id }) => {
  const { active, pick } = useContext(Active);
  return <Button id={id} on={active === id} pick={pick} />;
});
const OneContext = () => {
  const [active, pick] = useState(0);
  const value = useMemo(() => ({ active, pick }), [active]);
  return (
    <Active value={value}>
      {cells.map((id) => (
        <Cell key={id} id={id} />
      ))}
    </Active>
  );
};
await check("context", OneContext);

const PropCell = memo(Button);
const Props = () => {
  const [active, pick] = useState(0);
  return cells.map((id) => <PropCell key={id} id={id} on={active === id} pick={pick} />);
};
await check("props", Props);

const createStore = (value) => {
  const listeners = new Set();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((notify) => notify());
    },
    subscribe: (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
};
const StoreContext = createContext(null);
const StoreCell = memo(({ id }) => {
  const store = useContext(StoreContext);
  const on = useSyncExternalStore(store.subscribe, () => store.get() === id);
  return <Button id={id} on={on} pick={store.set} />;
});
const Store = () => {
  const [store] = useState(() => createStore(0));
  return (
    <StoreContext value={store}>
      {cells.map((id) => (
        <StoreCell key={id} id={id} />
      ))}
    </StoreContext>
  );
};
await check("store", Store);
```

```text
context   cells rendered: 200 active: 5
props     cells rendered: 2 active: 5
store     cells rendered: 2 active: 5
```

- **Контекст зі станом** ✓ — найкоротший, але оновлюються всі читачі.
- **Пропси з `memo`** ✓ — дві комірки. Працює, поки батько поруч.
- **Сховище в контексті** ✓ — дві комірки на будь-якій глибині. Контекст несе **стабільний об'єкт**, а зміни приходять підпискою. Так улаштовані Redux і Zustand із контекстом.

**Урок:** контекст — засіб доставки. Доставляйте ним **рідко змінне** або **сховище**, а не потік змін.

### Передбачте

1. Два вкладені постачальники, `dark` усередині `light`. Що прочитає дитина? 2. Постачальник є, `value` не змінилося, батько рендериться. Чи рендеряться читачі в `memo`? 3. Чи можна прочитати контекст в обробнику кліку?

*Міркування:* 1 — `dark`. 2 — ні. 3 — `useContext` — ні; прочитайте в рендері й скористайтеся змінною.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `value={{ a, b }}` | усі читачі щоразу | `useMemo` або окремі контексти |
| один контекст на все | зайві рендери | розділити за частотою змін |
| читати в тому ж компоненті, що й постачальник | значення згори | винести читача в дитину |
| мовчазне типове значення | помилку видно не там | `throw` у власному хуку |
| часті зміни в контексті | гальма | сховище з підпискою |
| контекст замість двох рівнів пропсів | приховані залежності | пропси або `children` |
| дві копії модуля з контекстом | «немає постачальника» | один модуль |

## Шпаргалка

```js
const Ctx = createContext(default);    <Ctx value={v}>…</Ctx>    useContext(Ctx)
найближчий предок;   default — лише коли постачальника немає
value змінилося (Object.is) → рендер УСІХ читачів, крізь memo
об'єкт → useMemo;   дані й dispatch → два контексти;   часте → сховище
```

## Задачі для закріплення

### Рівень 1. Доставка

**1.** Що надрукується?

```jsx
const C = createContext("x");
const R = () => useContext(C);
await render(
  <>
    <R />-
    <C value="a">
      <R />-
      <C value="b">
        <R />
      </C>
      -<R />
    </C>
  </>,
);
console.log(text());
```

**2.** `value={undefined}` чи типове?

```jsx
const C = createContext("default");
const R = () => String(useContext(C));
await render(
  <C value={undefined}>
    <R />
  </C>,
);
console.log(text());
```

**3.** Тема з перемикачем.

```jsx
const T = createContext(null);
const B = () => {
  const { t, flip } = useContext(T);
  return <button onClick={flip}>{t}</button>;
};
const P = ({ children }) => {
  const [t, set] = useState("light");
  const v = useMemo(() => ({ t, flip: () => set((x) => (x === "light" ? "dark" : "light")) }), [t]);
  return <T value={v}>{children}</T>;
};
await render(
  <P>
    <B />
  </P>,
);
await click("light");
console.log(text());
```

**4.** Перевизначте частину налаштувань нижче деревом.

```jsx
const S = createContext({ size: "m", lang: "uk" });
const Set = ({ children, ...part }) => <S value={{ ...useContext(S), ...part }}>{children}</S>;
const R = () => JSON.stringify(useContext(S));
await render(
  <Set size="l">
    <Set lang="en">
      <R />
    </Set>
  </Set>,
);
console.log(text());
```

**5.** Чи дійде контекст крізь портал?

```jsx
const C = createContext("-");
const R = () => <b id="p">{useContext(C)}</b>;
await render(<C value="yes">{createPortal(<R />, document.body)}</C>);
console.log(document.querySelector("#p").textContent);
```

**6.** Чи може читач змінити контекст напряму?

### Рівень 2. Рендери

**7.** Скільки рендерів читача?

```jsx
const C = createContext(null);
let r = 0;
const R = memo(() => {
  r++;
  return useContext(C).x;
});
const P = ({ t }) => (
  <C value={{ x: 1 }}>
    <R />
  </C>
);
await render(<P t={1} />);
await render(<P t={2} />);
console.log(r);
```

**8.** Читач бере лише `name`. Чи оновить його зміна `age`?

```jsx
const C = createContext(null);
let r = 0;
const R = memo(() => {
  r++;
  return useContext(C).name;
});
await render(
  <C value={{ name: "a", age: 1 }}>
    <R />
  </C>,
);
r = 0;
await render(
  <C value={{ name: "a", age: 2 }}>
    <R />
  </C>,
);
console.log(r);
```

**9.** Захистіть важку частину читача.

```jsx
const C = createContext(null);
let h = 0;
const Heavy = memo(({ name }) => {
  h++;
  return name;
});
const R = () => <Heavy name={useContext(C).name} />;
await render(
  <C value={{ name: "a", age: 1 }}>
    <R />
  </C>,
);
await render(
  <C value={{ name: "a", age: 2 }}>
    <R />
  </C>,
);
console.log(h);
```

**10.** `children` і постачальник зі станом: скільки разів рендериться непричетний?

```jsx
const C = createContext(0);
let r = 0;
const Other = () => {
  r++;
  return null;
};
const P = ({ children }) => {
  const [n, set] = useState(0);
  return (
    <C value={n}>
      <button onClick={() => set(n + 1)}>go</button>
      {children}
    </C>
  );
};
await render(
  <P>
    <Other />
  </P>,
);
await click("go");
await click("go");
console.log(r);
```

**11.** Розбийте контекст `{ user, theme, notifications }`.

### Рівень 3. Застосування

**12.** Група перемикачів без пропсів `name` і `checked`.

```jsx
const G = createContext(null);
const Group = ({ value, onChange, children }) => {
  const name = useId();
  return <G value={useMemo(() => ({ name, value, onChange }), [name, value, onChange])}>{children}</G>;
};
const Radio = ({ value }) => {
  const g = useContext(G);
  return (
    <label>
      <input type="radio" name={g.name} checked={g.value === value} onChange={() => g.onChange(value)} />
      {value}
    </label>
  );
};
const A = () => {
  const [v, set] = useState("a");
  return (
    <Group value={v} onChange={set}>
      <Radio value="a" />
      <Radio value="b" />
      <output>{v}</output>
    </Group>
  );
};
await render(<A />);
await click("b");
console.log($("output").textContent);
```

**13.** Переклад: хук `useT`.

```jsx
const L = createContext("en");
const words = { en: { hi: "Hello, {name}" }, de: { hi: "Hallo, {name}" } };
const useT = () => {
  const l = useContext(L);
  return (key, v = {}) => words[l][key].replace(/\{(\w+)\}/g, (_, k) => v[k]);
};
const A = () => useT()("hi", { name: "Ann" });
await render(
  <L value="de">
    <A />
  </L>,
);
console.log(text());
```

**14.** Чи можна замінити пропси композицією? `App → Page → Sidebar → Avatar(user)`.

```jsx
const Avatar = ({ user }) => <b>{user}</b>;
const Page = ({ sidebar }) => <main>{sidebar}</main>;
const App = ({ user }) => <Page sidebar={<Avatar user={user} />} />;
await render(<App user="Ann" />);
console.log(text());
```

**15.** Тестуєте компонент, що читає контекст. Як?

**16.** Чому функцію `logout` не варто брати з контексту, що змінюється щосекунди?

**17.** Коли контекст гірший за модульну змінну зі сховищем?

### Відповіді

1. `x-a-b-a`

2. `undefined`

3. `dark`

4. `{"size":"l","lang":"en"}`

5. `yes`

   Так: важить дерево React, а не DOM.

6. Ні. Він може лише викликати функцію, яку йому передали тим самим контекстом. `ctx.user = …` зіпсує спільний об'єкт і нікого не сповістить.

7. `2`

8. `1`

   Так, вибіркової підписки немає.

9. `1`

   Тонкий читач бере потрібне, а важкий у `memo` отримує вузький пропс.

10. `1`

11. Три контексти: частота змін різна. Сповіщення оновлюються часто, тема — майже ніколи. Кожен читач підпишеться лише на своє.

12. `b`

13. `Hallo, Ann`

14. `Ann`

   `Page` і `Sidebar` нічого не знають про користувача, і контекст не потрібен.

15. Загорнути в постачальник із потрібним значенням. Саме тому приємніше, коли компонент отримує дані пропсом, а читає контекст лише тонка обгортка.

16. Кнопка виходу оновлювалася б щосекунди. Дії — в окремому, стабільному контексті.

17. Коли значення одне на весь застосунок і потрібне поза React. Контекст кращий, коли в різних частинах дерева або в різних запитах на сервері воно має бути **різним**.
