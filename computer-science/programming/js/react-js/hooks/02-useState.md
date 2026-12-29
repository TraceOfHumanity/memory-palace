# `useState`: пам'ять, яка перемальовує

Кнопка рахує кліки. `let n = 0; n++` нічого не покаже: змінна зникне після виклику функції, а React і не знатиме, що щось змінилося. `useState` розв'язує обидві проблеми: **зберігає** значення між рендерами і, коли його змінюють, **просить перемалювати**.

```js
const [count, setCount] = useState(0);
```

Найважливіше речення цієї нотатки: `setCount` **не змінює** `count`. Він просить React викликати компонент ще раз — і вже **той** виклик побачить нове значення.

Пов'язані нотатки: [01-rules-of-hooks.md](01-rules-of-hooks.md), [03-useReducer.md](03-useReducer.md), [04-useRef.md](04-useRef.md), [Persistent.md](../../common/data-structures/Persistent/Persistent.md).

## 1. Стан — це знімок

Кожен рендер — окремий виклик функції зі своїми константами. Обробник, створений у ньому, бачить **їх**, скільки б часу не минуло:

```jsx
const Counter = () => {
  const [count, setCount] = useState(0);
  console.log("render", count);
  const handle = () => {
    setCount(count + 1);
    console.log("after set:", count);
    setTimeout(() => console.log("half a second later:", count), 50);
  };
  return <button onClick={handle}>add</button>;
};
await render(<Counter />);
await click("add");
await sleep(80);
```

```text
render 0
after set: 0
render 1
half a second later: 0
```

На екрані вже `1`, а таймер друкує `0` — і це **правильно**: він належить першому рендеру. Уявіть повідомлення, відправлене Анні: якщо за секунду ви перемкнули чат на Боба, листа має отримати Анна.

Потрібне нове значення відразу? Обчисліть його самі: `const next = count + 1; setCount(next); save(next);`

## 2. Черга й функція-оновлювач

```jsx
const Counter = () => {
  const [count, setCount] = useState(0);
  const byValue = () => {
    setCount(count + 1);
    setCount(count + 1);
    setCount(count + 1);
  };
  const byUpdater = () => {
    setCount((n) => n + 1);
    setCount((n) => n + 1);
    setCount((n) => n + 1);
  };
  return (
    <>
      <output>{count}</output>
      <button onClick={byValue}>value</button>
      <button onClick={byUpdater}>updater</button>
    </>
  );
};
await render(<Counter />);
await click("value");
console.log($("output").textContent);
await click("updater");
console.log($("output").textContent);
```

```text
1
4
```

`setCount` кладе запис у **чергу**. Під час наступного рендеру React проходить її по порядку: значення — «замінити на», функція — «застосувати до того, що вийшло». Перші три записи — «1, 1, 1», другі — «+1, +1, +1».

Змоделюймо чергу повністю:

```jsx
const process = (state, queue) =>
  queue.reduce((value, item) => (typeof item === "function" ? item(value) : item), state);
const add = (n) => n + 1;
console.log(process(0, [5, add, add]));
console.log(process(0, [add, add, 5]));
console.log(process(0, [add, 5, add]));
```

```text
7
5
6
```

**Правило:** нове значення залежить від старого — передавайте функцію. Вона мусить бути **чистою**: у суворому режимі її викличуть двічі.

## 3. Пакетування

Кілька змін — один рендер. І не лише в обробниках, а й після `await`, у таймерах:

```jsx
let renders = 0;
const Form = () => {
  renders++;
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  const both = () => {
    setName("Ann");
    setSaved(true);
  };
  const later = async () => {
    await null;
    setName("Bob");
    setSaved(false);
  };
  const forced = () => {
    flushSync(() => setName("Eve"));
    console.log("  dom already has", $("output").textContent);
    flushSync(() => setSaved(true));
  };
  return (
    <>
      <output>{`${name} ${saved}`}</output>
      <button onClick={both}>both</button>
      <button onClick={later}>later</button>
      <button onClick={forced}>forced</button>
    </>
  );
};
await render(<Form />);
for (const name of ["both", "later", "forced"]) {
  renders = 0;
  await click(name);
  console.log(name, renders, $("output").textContent);
}
```

```text
both 1 Ann true
later 1 Bob false
  dom already has Eve false
forced 2 Eve true
```

`flushSync` змушує оновити DOM **негайно**. Чесна потреба одна: треба відразу прочитати чи прокрутити DOM. Ціна — зайві рендери.

## 4. Те саме значення — без рендеру

React порівнює через `Object.is`. Рівне — роботи немає. Звідси й головна пастка об'єктів:

```jsx
let renders = 0;
const App = () => {
  renders++;
  const [user, setUser] = useState({ name: "Ann", tags: ["a"] });
  const mutate = () => {
    user.name = "Bob";
    setUser(user);
  };
  const replace = () => setUser({ ...user, name: "Eve" });
  const copy = () => setUser({ ...user });
  return (
    <>
      <output>{user.name}</output>
      <button onClick={mutate}>mutate</button>
      <button onClick={copy}>copy</button>
      <button onClick={replace}>replace</button>
    </>
  );
};
await render(<App />);
for (const name of ["mutate", "copy", "replace"]) {
  renders = 0;
  await click(name);
  console.log(name, "renders:", renders, "screen:", $("output").textContent);
}
```

```text
mutate renders: 0 screen: Ann
copy renders: 1 screen: Bob
replace renders: 1 screen: Eve
```

`mutate` змінив об'єкт, але посилання те саме — екран **бреше**. Гірше: зміна вилізла пізніше, з чужим оновленням. Тому стан — **лише для читання**:

| Дія | Замість | Пишіть |
|---|---|---|
| поле | `user.age = 5` | `{ ...user, age: 5 }` |
| вкладене поле | `user.address.city = c` | `{ ...user, address: { ...user.address, city: c } }` |
| додати | `list.push(x)` | `[...list, x]` |
| прибрати | `list.splice(i, 1)` | `list.filter((x) => x.id !== id)` |
| змінити елемент | `list[i].done = true` | `list.map((x) => (x.id === id ? { ...x, done: true } : x))` |
| за номером | `list[i] = v` | `list.with(i, v)` |
| впорядкувати | `list.sort(f)` | `list.toSorted(f)` |
| `Map`, `Set` | `map.set(k, v)` | `new Map(map).set(k, v)` |

## 5. Початкове значення

Аргумент потрібен лише першому рендеру, але **обчислюється** щоразу. Дороге — передавайте функцією:

```jsx
let eager = 0;
let lazyRuns = 0;
const read = () => {
  eager++;
  return 1;
};
const App = () => {
  const [a] = useState(read());
  const [b, setB] = useState(() => {
    lazyRuns++;
    return 1;
  });
  return <button onClick={() => setB(b + 1)}>{`b${a + b}`}</button>;
};
await render(<App />);
await click("b2");
await click("b3");
console.log({ eager, lazyRuns });
```

```text
{ eager: 3, lazyRuns: 1 }
```

Початковий стан із пропса — теж лише **початковий**. Змінився пропс — стан не помітить:

```jsx
const Editor = ({ user }) => {
  const [draft, setDraft] = useState(user.name);
  return <input value={draft} onChange={(event) => setDraft(event.target.value)} />;
};
await render(<Editor user={{ id: 1, name: "Ann" }} />);
await type("Annie");
await render(<Editor user={{ id: 2, name: "Bob" }} />);
console.log("same place:", $("input").value);
await render(<Editor key={2} user={{ id: 2, name: "Bob" }} />);
console.log("with a key:", $("input").value);
```

```text
same place: Annie
with a key: Bob
```

`key={user.id}` каже: «це **інший** редактор». Стан створюється заново — і чернетка Анни не потрапить до Боба.

## 6. Функція як значення

`setX(функція)` — завжди оновлювач. Щоб **зберегти** функцію, загорніть її:

```jsx
const App = () => {
  const [format, setFormat] = useState(() => (n) => `$${n}`);
  return (
    <>
      <output>{typeof format === "function" ? format(5) : `not a function: ${typeof format}`}</output>
      <button onClick={() => setFormat(() => (n) => `${n} EUR`)}>wrapped</button>
      <button onClick={() => setFormat((n) => `${n} UAH`)}>bare</button>
    </>
  );
};
await render(<App />);
await click("wrapped");
console.log($("output").textContent);
await click("bare");
console.log($("output").textContent);
```

```text
5 EUR
not a function: string
```

Те саме з класами й компонентами. Часто краще зберігати **назву** (`"eur"`), а функцію брати з таблиці.

## 7. Чого не треба зберігати

Кожна зайва комірка — ще одна можливість розійтися. Перед `useState` спитайте:

1. **Чи обчислюється це з іншого?** Повне ім'я, кількість, відфільтрований список — обчислюйте в рендері.
2. **Чи змінюється?** Ні — константа поза компонентом.
3. **Чи впливає на екран?** Ні — [`useRef`](04-useRef.md).
4. **Чи не дублює інше?** Зберігайте `selectedId`, а не копію вибраного об'єкта.
5. **Чи не буває неможливих поєднань?** `loading && error` — одне поле `status`.

```jsx
const products = [
  { id: 1, name: "tea", price: 40 },
  { id: 2, name: "mug", price: 90 },
];
const Shop = () => {
  const [items, setItems] = useState(products);
  const [copy] = useState(products[0]);
  const [selectedId] = useState(1);
  const selected = items.find((item) => item.id === selectedId);
  const total = items.reduce((sum, item) => sum + item.price, 0);
  const discount = () => setItems(items.map((item) => ({ ...item, price: item.price / 2 })));
  return <button onClick={discount}>{`copy ${copy.price}, by id ${selected.price}, total ${total}`}</button>;
};
await render(<Shop />);
await click(text());
console.log(text());
```

```text
copy 40, by id 20, total 65
```

Копія застаріла; вибір за номером і сума — ні.

## 8. Стан під час рендеру

Рідкісний, але дозволений прийом: змінити **власний** стан просто в рендері, якщо змінився пропс. React викине цей результат і відразу повторить, не показавши проміжного:

```jsx
const List = ({ items }) => {
  const [page, setPage] = useState(1);
  const [previous, setPrevious] = useState(items);
  if (items !== previous) {
    setPrevious(items);
    setPage(1);
  }
  console.log("render page", page, "of", items.join());
  return <button onClick={() => setPage(page + 1)}>next</button>;
};
const first = ["a", "b"];
await render(<List items={first} />);
await click("next");
await render(<List items={["c"]} />);
```

```text
render page 1 of a,b
render page 2 of a,b
render page 2 of c
render page 1 of c
```

Умова обов'язкова, інакше — нескінченне коло. Спершу спробуйте `key` або обчислення: зазвичай вистачає.

## 9. Як це влаштовано

У вузлі компонента — список комірок; у комірці — значення та черга. `setCount`:

1. кладе запис у чергу з позначкою **терміновості** (клік — терміново, перехід — ні);
2. позначає вузол і всіх предків «тут є робота»;
3. просить планувальник розпочати рендер (для кліку — наприкінці поточної мікрозадачі).

`setCount` — **та сама функція** в усіх рендерах. Тому її не треба вписувати в залежності, і можна сміливо передавати дітям.

```jsx
const seen = new Set();
const App = () => {
  const [n, setN] = useState(0);
  seen.add(setN);
  return <button onClick={() => setN(n + 1)}>{`n${n}`}</button>;
};
await render(<App />);
await click("n0");
await click("n1");
console.log("different setters:", seen.size);
```

```text
different setters: 1
```

## Кілька способів зрозуміти

**1. Як фотографія.** Рендер — знімок. Обробник тримає в руках фото, а не вікно на вулицю. Щоб побачити зміни, треба новий знімок.

**2. Як замовлення в кафе.** `setCount` — не «налий», а записка на кухню. Кухар прочитає всі записки разом і принесе одну страву.

**3. Як формула.** `екран = f(стан)`. Ви ніколи не правите екран: змінюєте вхід, а формулу обчислюють знову.

### Ключовий приклад: «вибрати все» — трьома способами

```jsx
const names = ["tea", "mug", "jam"];
const check = async (name, App) => {
  await render(<App key={name} />);
  await click("all");
  await click("mug");
  console.log(name.padEnd(9), $("output").textContent);
};

const Duplicated = () => {
  const [picked, setPicked] = useState([]);
  const [all, setAll] = useState(false);
  return (
    <>
      <output>{`${picked.join()} all:${all}`}</output>
      <button onClick={() => (setPicked(names), setAll(true))}>all</button>
      <button onClick={() => setPicked(picked.filter((name) => name !== "mug"))}>mug</button>
    </>
  );
};
await check("two cells", Duplicated);

const Derived = () => {
  const [picked, setPicked] = useState(new Set());
  const all = picked.size === names.length;
  const toggle = (name) => setPicked((old) => old.symmetricDifference(new Set([name])));
  return (
    <>
      <output>{`${[...picked].join()} all:${all}`}</output>
      <button onClick={() => setPicked(new Set(names))}>all</button>
      <button onClick={() => toggle("mug")}>mug</button>
    </>
  );
};
await check("derived", Derived);

const InItems = () => {
  const [items, setItems] = useState(names.map((name) => ({ name, on: false })));
  const set = (test, on) => setItems((old) => old.map((item) => (test(item) ? { ...item, on } : item)));
  return (
    <>
      <output>{`${items.filter((item) => item.on).map((item) => item.name)} all:${items.every((item) => item.on)}`}</output>
      <button onClick={() => set(() => true, true)}>all</button>
      <button onClick={() => set((item) => item.name === "mug", false)}>mug</button>
    </>
  );
};
await check("in items", InItems);
```

```text
two cells tea,jam all:true
derived   tea,jam all:false
in items  tea,jam all:false
```

- **Дві комірки** — брехня: чаю два, а «все» досі ввімкнено. Хтось забув оновити друге.
- **Множина вибраних** ✓ — «все» обчислюється; вибір окремо від товарів, які можуть прийти з сервера.
- **Позначка в елементі** ✓ — зручно, коли список і так ваш.

**Урок:** не синхронізуйте дві комірки — **приберіть одну**. Те, чого немає, не розійдеться.

### Передбачте

1. `setN(n + 1); setN((x) => x * 10)` за `n = 1`. 2. `setUser(user)` після `user.age = 5`. 3. Скільки рендерів дасть обробник із п'ятьма `set…`?

*Міркування:* 1 — `20`. 2 — нічого: те саме посилання. 3 — один.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| читати стан відразу після `set` | старе значення | обчислити `next` самому |
| `setN(n + 1)` у таймері чи кілька разів | втрачені зміни | `setN((x) => x + 1)` |
| змінити об'єкт на місці | екран не оновився | новий об'єкт |
| `useState(heavy())` | обчислюється щоразу | `useState(() => heavy())` |
| `useState(props.value)` і чекати змін | застаріле значення | обчислювати, `key` або підняти стан |
| `onClick={setOpen(true)}` | нескінченні рендери | `onClick={() => setOpen(true)}` |
| похідні дані в стані | розбіжності | рахувати в рендері |
| `useState()` для поля вводу | попередження про некероване поле | `useState("")` |

## Шпаргалка

```js
setX(value)          → у чергу «замінити»;   setX((x) => …) → «застосувати»
у цьому рендері x не зміниться НІКОЛИ
Object.is(old, next) → рендеру немає → завжди новий об'єкт
useState(() => heavy())   перший раз;   setX(() => fn)   зберегти функцію
скинути стан → key;   похідне → обчислити;   не видно на екрані → useRef
```

## Задачі для закріплення

### Рівень 1. Знімок і черга

**1.** Що на екрані після кліку?

```jsx
const A = () => {
  const [n, set] = useState(1);
  return (
    <button
      onClick={() => {
        set(n + 1);
        set((x) => x * 10);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n1");
console.log(text());
```

**2.** А якщо поміняти рядки місцями?

```jsx
const A = () => {
  const [n, set] = useState(1);
  return (
    <button
      onClick={() => {
        set((x) => x * 10);
        set(n + 1);
      }}
    >{`n${n}`}</button>
  );
};
await render(<A />);
await click("n1");
console.log(text());
```

**3.** Що надрукує обробник?

```jsx
const A = () => {
  const [on, set] = useState(false);
  return (
    <button
      onClick={() => {
        set(!on);
        console.log(on);
        set(!on);
        console.log(on);
      }}
    >
      {String(on)}
    </button>
  );
};
await render(<A />);
await click("false");
console.log(text());
```

**4.** Двічі `set((x) => !x)`?

```jsx
let renders = 0;
const A = () => {
  renders++;
  const [on, set] = useState(false);
  return (
    <button
      onClick={() => {
        set((x) => !x);
        set((x) => !x);
      }}
    >
      {String(on)}
    </button>
  );
};
await render(<A />);
await click("false");
console.log(text(), renders);
```

**5.** Три швидкі кліки, а збереження триває. Скільки покаже?

```jsx
const A = () => {
  const [n, set] = useState(0);
  return (
    <button
      onClick={async () => {
        await sleep(20);
        set(n + 1);
      }}
    >
      {"go"}
      {n}
    </button>
  );
};
await render(<A />);
const b = $("button");
b.click();
b.click();
b.click();
await sleep(60);
console.log(text());
```

**6.** Скільки рендерів?

```jsx
let renders = 0;
const A = () => {
  renders++;
  const [, a] = useState(0),
    [, b] = useState(0);
  return (
    <button
      onClick={() => {
        a(1);
        setTimeout(() => {
          a(2);
          b(2);
        });
      }}
    >
      go
    </button>
  );
};
await render(<A />);
renders = 0;
await click("go");
await sleep(20);
console.log(renders);
```

**7.** Чому `setCount(count++)` — помилка?

**8.** Чи можна `await setCount(1)`?

### Рівень 2. Об'єкти й списки

**9.** Змініть місто незмінно.

```jsx
const user = { name: "Ann", address: { city: "Kyiv", zip: 1 } };
const next = { ...user, address: { ...user.address, city: "Lviv" } };
console.log(next, user.address.city);
```

**10.** Перемкніть позначку в списку.

```jsx
const toggle = (list, id) => list.map((x) => (x.id === id ? { ...x, done: !x.done } : x));
const list = [
  { id: 1, done: false },
  { id: 2, done: false },
];
const next = toggle(list, 2);
console.log(next, next[0] === list[0]);
```

**11.** Перемістіть елемент із місця `from` на `to`.

```jsx
const move = (list, from, to) => list.toSpliced(from, 1).toSpliced(to, 0, list[from]);
console.log(move(["a", "b", "c", "d"], 0, 2), move(["a", "b", "c", "d"], 3, 0));
```

**12.** Одна функція для всіх полів форми.

```jsx
const Form = () => {
  const [f, setF] = useState({ name: "", city: "" });
  const change = ({ target }) => setF((old) => ({ ...old, [target.name]: target.value }));
  return (
    <>
      <input name="name" value={f.name} onChange={change} />
      <input name="city" value={f.city} onChange={change} />
      <output>{JSON.stringify(f)}</output>
    </>
  );
};
await render(<Form />);
await type("Ann", "[name=name]");
await type("Lviv", "[name=city]");
console.log(text());
```

**13.** Чому `setUser({ name: "Bob" })` стер вік?

**14.** `Set` у стані: чому не оновлюється?

```jsx
const A = () => {
  const [s, set] = useState(new Set());
  return (
    <>
      <output>{s.size}</output>
      <button
        onClick={() => {
          s.add(1);
          set(s);
        }}
      >
        bad
      </button>
      <button onClick={() => set(new Set(s).add(2))}>good</button>
    </>
  );
};
await render(<A />);
await click("bad");
const bad = $("output").textContent;
await click("good");
console.log(bad, $("output").textContent);
```

**15.** Чи скопіює `[...list]` об'єкти всередині?

```jsx
const list = [{ n: 1 }];
const copy = [...list];
copy[0].n = 5;
console.log(list[0].n);
```

**16.** Додайте на початок не більше трьох останніх.

```jsx
const push = (list, x) => [x, ...list].slice(0, 3);
console.log(["a", "b", "c", "d"].reduce(push, []));
```

### Рівень 3. Де жити стану

**17.** Два поля мають показувати одне значення. Реалізуйте.

```jsx
const Field = ({ value, onChange, id }) => (
  <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
);
const App = () => {
  const [v, set] = useState("");
  return (
    <>
      <Field id="a" value={v} onChange={set} />
      <Field id="b" value={v} onChange={set} />
    </>
  );
};
await render(<App />);
await type("hi", "#a");
console.log($("#b").value);
```

**18.** Градуси Цельсія й Фаренгейта: що зберігати?

```jsx
const App = () => {
  const [t, set] = useState({ value: "0", unit: "c" });
  const c = t.unit === "c" ? t.value : ((t.value - 32) * 5) / 9;
  const f = t.unit === "f" ? t.value : (t.value * 9) / 5 + 32;
  return (
    <>
      <input id="c" value={c} onChange={(e) => set({ value: e.target.value, unit: "c" })} />
      <input id="f" value={f} onChange={(e) => set({ value: e.target.value, unit: "f" })} />
    </>
  );
};
await render(<App />);
await type("100", "#c");
const f = $("#f").value;
await type("50", "#f");
console.log(f, $("#c").value);
```

**19.** Скиньте форму кнопкою, не чіпаючи її коду.

```jsx
const Form = () => {
  const [v, set] = useState("");
  return <input value={v} onChange={(e) => set(e.target.value)} />;
};
const App = () => {
  const [version, set] = useState(0);
  return (
    <>
      <Form key={version} />
      <button onClick={() => set(version + 1)}>reset</button>
    </>
  );
};
await render(<App />);
await type("abc");
await click("reset");
console.log(JSON.stringify($("input").value));
```

**20.** Замість `isLoading`, `isError`, `isDone` — один стан. Навіщо?

**21.** Знайдіть зайве: `items`, `filter`, `filteredItems`, `count`.

**22.** Збережіть попереднє значення пропса без ефекту.

```jsx
const App = ({ price }) => {
  const [s, set] = useState({ now: price, before: null });
  if (s.now !== price) set({ now: price, before: s.now });
  return <p>{`${s.before} -> ${s.now}`}</p>;
};
await render(<App price={10} />);
await render(<App price={12} />);
console.log(text());
```

**23.** Поле обмежує введення трьома символами. Де перевіряти?

```jsx
const App = () => {
  const [v, set] = useState("");
  return <input value={v} onChange={(e) => e.target.value.length <= 3 && set(e.target.value)} />;
};
await render(<App />);
await type("abc");
await type("abcd");
console.log($("input").value);
```

### Рівень 4. Пастки

**24.** Чому виникає нескінченний цикл? Що скаже React?

```jsx
const A = () => {
  const [, set] = useState(0);
  set(Math.random());
  return null;
};
await render(<A />);
```

**25.** `useState(getInitial)` і `useState(getInitial())` — у чому різниця?

```jsx
let a = 0,
  b = 0;
const A = () => {
  useState(() => ++a);
  useState(++b);
  const [n, set] = useState(0);
  return <button onClick={() => set(n + 1)}>{`n${n}`}</button>;
};
await render(<A />);
await click("n0");
console.log(a, b);
```

**26.** Скільки разів викличеться оновлювач у суворому режимі?

```jsx
let calls = 0;
const A = () => {
  const [n, set] = useState(0);
  return (
    <button
      onClick={() =>
        set((x) => {
          calls++;
          return x + 1;
        })
      }
    >{`n${n}`}</button>
  );
};
await render(
  <StrictMode>
    <A />
  </StrictMode>,
);
await click("n0");
console.log(text(), calls);
```

**27.** Що не так: `set((list) => { list.push(1); return list; })`?

```jsx
const A = () => {
  const [l, set] = useState([]);
  return (
    <button
      onClick={() =>
        set((list) => {
          list.push(1);
          return list;
        })
      }
    >{`len${l.length}`}</button>
  );
};
await render(<A />);
await click("len0");
await click("len0");
console.log(text());
```

**28.** Стан після розмонтування: чи буде помилка?

```jsx
let later;
const A = () => {
  const [, set] = useState(0);
  later = () => set(1);
  return null;
};
await render(<A />);
await unmount();
later();
console.log("quiet");
```

**29.** Збережіть у стані компонент-іконку.

```jsx
const Star = () => <b>star</b>,
  Moon = () => <b>moon</b>;
const App = () => {
  const [Icon, set] = useState(() => Star);
  return (
    <>
      <Icon />
      <button onClick={() => set(() => Moon)}>go</button>
    </>
  );
};
await render(<App />);
await click("go");
console.log($("b").textContent);
```

**30.** Чому сортування в рендері `items.sort()` небезпечне, навіть якщо `items` — стан?

**31.** Напишіть `useToggle`.

```jsx
const useToggle = (initial = false) => {
  const [on, set] = useState(initial);
  return [on, (next) => set((x) => (typeof next === "boolean" ? next : !x))];
};
const A = () => {
  const [on, toggle] = useToggle();
  return <button onClick={toggle}>{String(on)}</button>;
};
await render(<A />);
await click("false");
console.log(text());
```

**32.** Напишіть `useHistory` зі скасуванням.

```jsx
const useHistory = (initial) => {
  const [h, set] = useState({ past: [], now: initial });
  return {
    now: h.now,
    set: (now) => set((o) => ({ past: [...o.past, o.now], now })),
    undo: () => set((o) => (o.past.length ? { past: o.past.slice(0, -1), now: o.past.at(-1) } : o)),
  };
};
const A = () => {
  const h = useHistory("a");
  return (
    <>
      <output>{h.now}</output>
      <button
        onClick={() => {
          h.set("b");
          h.set("c");
        }}
      >
        edit
      </button>
      <button onClick={h.undo}>undo</button>
    </>
  );
};
await render(<A />);
await click("edit");
await click("undo");
const one = $("output").textContent;
await click("undo");
await click("undo");
console.log(one, $("output").textContent);
```

**33.** Стан — номер вибраного рядка. Рядок видалили. Що робити?

**34.** Чи завжди великий об'єкт стану гірший за кілька `useState`?

### Відповіді

1. `n20`

2. `n2`

   Останній запис — «замінити на 2» — стирає попередню роботу.

3. Результат:

   ```text
   false
   false
   true
   ```

   Обидва записи — «замінити на `true`».

4. `false 2`

   Значення повернулося до того самого. React усе ж викликав компонент, щоб пройти чергу, але далі, до дітей, не пішов.

5. `go1`

   Усі три обробники з одного знімка. `set((x) => x + 1)` дав би 3.

6. `2`

7. `count` — константа, буде `TypeError`. А з `let` передалося б **старе** значення. Пишіть `count + 1`.

8. `setCount` повертає `undefined`, чекати нічого. Дія «після оновлення» — в ефекті, або обчисліть нове значення самі.

9. `{ name: "Ann", address: { city: "Lviv", zip: 1 } } Kyiv`

10. `[{ id: 1, done: false }, { id: 2, done: true }] true`

11. `["b", "c", "a", "d"] ["d", "a", "b", "c"]`

12. `{"name":"Ann","city":"Lviv"}`

13. `useState` **замінює** значення, а не зливає, як `this.setState` у класах. Потрібне `{ ...user, name: "Bob" }`.

14. `0 2`

   Друге число — `2`: копія підхопила й раніше тихо доданий елемент.

15. `5`

   Ні, копія поверхнева. Змінюваний елемент теж треба замінити.

16. `["d", "c", "b"]`

17. `hi`

   Підняти стан до спільного батька.

18. `212 10`

   Те, що ввів користувач, і де саме. Друге — обчислення.

19. `""`

20. Три прапорці — вісім поєднань, із них осмислених чотири. `status: "idle" | "loading" | "error" | "done"` не дає сказати нісенітницю.

21. `filteredItems` і `count` обчислюються з перших двох. Якщо дорого — [`useMemo`](08-useMemo.md).

22. `10 -> 12`

23. `abc`

   В обробнику. Поле кероване: React повернув попередній текст.

24. `uncaught: Too many re-renders. React limits the number of renders to prevent an infinite loop.`

25. `1 2`

26. `n1 2`

   Результат правильний, бо функція чиста. Якби вона додавала товар у зовнішній масив, їх стало б два.

27. `len0`

   Посилання те саме, тож React не показує змін, хоча масив росте.

28. `quiet`

29. `moon`

30. Воно змінює стан на місці: попередній знімок зіпсовано, а в суворому режимі сортування йде двічі. `toSorted`.

31. `true`

   Перевірка `typeof` потрібна: `onClick={toggle}` передасть подію.

32. `b a`

33. Зберігати `id`, а не номер, і обчислювати: `items.find(…) ?? null`. Відсутній вибір обробиться сам, без синхронізації.

34. Ні. Те, що змінюється **разом** (`x`, `y` курсора), тримайте разом. Незалежне — окремо: простіше оновлювати й винести у власний хук.
