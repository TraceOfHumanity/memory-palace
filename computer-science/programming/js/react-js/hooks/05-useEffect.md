# `useEffect`: узгодити React зі світом поза ним

React знає про пропси й стан і вміє перетворити їх на DOM. Але він не знає про чат-сервер, `document.title`, таймери, карту стороннього виробника. **Ефект** — місток: «ось стан React — зроби, щоб зовнішнє йому **відповідало**».

```js
useEffect(() => {
  const connection = connect(roomId);
  return () => connection.close();
}, [roomId]);
```

Не читайте це як «виконай після монтування». Читайте так: **поки `roomId` такий — бути під'єднаним до нього**. Від цієї різниці залежить, чи будуть у вас помилки.

Пов'язані нотатки: [01-rules-of-hooks.md](01-rules-of-hooks.md), [06-useLayoutEffect.md](06-useLayoutEffect.md), [07-useEffectEvent.md](07-useEffectEvent.md), [11-useSyncExternalStore.md](11-useSyncExternalStore.md), [14-use.md](14-use.md).

## 1. Почати й припинити

```jsx
const Room = ({ id, theme }) => {
  useEffect(() => {
    console.log("connect", id);
    return () => console.log("disconnect", id);
  }, [id]);
  return <p className={theme}>{id}</p>;
};
await render(<Room id="tea" theme="light" />);
console.log("- theme changed");
await render(<Room id="tea" theme="dark" />);
console.log("- room changed");
await render(<Room id="mug" theme="dark" />);
console.log("- closed");
await unmount();
```

```text
connect tea
- theme changed
- room changed
disconnect tea
connect mug
- closed
disconnect mug
```

Три частини:

1. **Дія** — почати синхронізацію.
2. **Прибирання** (повернена функція) — припинити її.
3. **Залежності** — для яких значень це треба повторити.

Зміна кімнати — це «припинити старе, почати нове». Зауважте: `disconnect tea` друкує **стару** кімнату. Прибирання належить тому рендеру, який створив ефект, і бачить його знімок.

## 2. Залежності — не вибір, а перелік

| Другий аргумент | Коли повторюється |
|---|---|
| `[a, b]` | коли змінилося `a` або `b` |
| `[]` | ніколи: ефект не читає нічого змінного |
| немає | після кожного рендеру |

Список **описує код**: туди входить усе з компонента, що ефект читає, — пропси, стан, функції. Не можна «не хотіти» залежності; можна **змінити код**, щоб він її не потребував.

Що буде, якщо збрехати:

```jsx
const Counter = () => {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN(n + 1), 10);
    return () => clearInterval(id);
  }, []);
  return <p>{n}</p>;
};
await render(<Counter />);
await sleep(120);
console.log("lied about n:", text());
await unmount();

const Honest = () => {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), 10);
    return () => clearInterval(id);
  }, []);
  return <p>{n}</p>;
};
await render(<Honest />);
await sleep(120);
console.log("no longer reads n:", Number(text()) > 1);
```

```text
lied about n: 1
no longer reads n: true
```

Перший назавжди застряг у знімку `n = 0`. Другий не бреше: він **справді** не читає `n`.

### Як прибрати залежність чесно

| Читаєте | Заміна |
|---|---|
| попередній стан | `setN((x) => x + 1)` |
| об'єкт, створений у рендері | створити всередині ефекту або залежати від його полів |
| функцію, створену в рендері | перенести в ефект або за межі компонента |
| свіже значення, на яке не треба реагувати | [`useEffectEvent`](07-useEffectEvent.md) |

Порівняння — `Object.is`, тож новий об'єкт завжди «інший»:

```jsx
const Room = ({ id, tick }) => {
  const options = { id, secure: true };
  useEffect(() => console.log(tick, "whole object"), [options]);
  useEffect(() => console.log(tick, "only id"), [options.id]);
  return null;
};
await render(<Room id={1} tick="first" />);
await render(<Room id={1} tick="second" />);
```

```text
first whole object
first only id
second whole object
```

## 3. Чому все двічі

У суворому режимі React після першого показу **навмисно** припиняє ефект і починає знову. Це перевірка: чи вміє ваш ефект прибирати за собою?

```jsx
let open = 0;
const Leaky = () => {
  useEffect(() => {
    open++;
  }, []);
  return null;
};
const Clean = () => {
  useEffect(() => {
    open++;
    return () => {
      open--;
    };
  }, []);
  return null;
};
for (const App of [Leaky, Clean]) {
  open = 0;
  await render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  console.log(App.name, "open connections:", open);
  await unmount();
  console.log(App.name, "after closing:", open);
}
```

```text
Leaky open connections: 2
Leaky after closing: 2
Clean open connections: 1
Clean after closing: 0
```

Правильне питання — не «як запустити ефект один раз», а «як зробити, щоб **почав → припинив → почав** нічим не відрізнялося від **почав**». Якщо виходить — зміна кімнати, повернення на сторінку й `<Activity>` теж працюватимуть.

## 4. Запити й перегони

Користувач швидко перемкнув профіль. Відповіді прийшли не в тому порядку:

```jsx
const delays = { ann: 80, bob: 20 };
const load = async (id) => {
  await sleep(delays[id]);
  return `profile of ${id}`;
};
const Racy = ({ id }) => {
  const [data, setData] = useState("...");
  useEffect(() => {
    load(id).then(setData);
  }, [id]);
  return <p>{data}</p>;
};
const Safe = ({ id }) => {
  const [data, setData] = useState("...");
  useEffect(() => {
    let current = true;
    load(id).then((result) => {
      if (current) setData(result);
    });
    return () => {
      current = false;
    };
  }, [id]);
  return <p>{data}</p>;
};
for (const App of [Racy, Safe]) {
  await render(<App id="ann" />);
  await render(<App id="bob" />);
  await sleep(130);
  console.log(App.name, "wants bob, shows:", text());
}
```

```text
Racy wants bob, shows: profile of ann
Safe wants bob, shows: profile of bob
```

Прибирання робить стару відповідь недійсною. Справжній запит краще ще й **скасувати**: `const c = new AbortController(); fetch(url, { signal: c.signal }); return () => c.abort();`

Функція ефекту не може бути `async`: вона повернула б проміс замість прибирання. Оголосіть `async` функцію всередині й викличте її.

Чесно кажучи, ручні запити в ефектах мають ще вади: водоспади (дитина починає, лише коли батько закінчив), немає кешу. У застосунку краще — завантаження у маршрутизаторі, бібліотека на зразок TanStack Query або [`use`](14-use.md) з кешем.

## 5. Коли саме

```jsx
const Child = () => {
  useLayoutEffect(() => {
    console.log("child layout");
    return () => console.log("child layout cleanup");
  });
  useEffect(() => {
    console.log("child effect");
    return () => console.log("child cleanup");
  });
  return null;
};
const Parent = ({ n }) => {
  console.log("render", n);
  useEffect(() => {
    console.log("parent effect");
    return () => console.log("parent cleanup");
  });
  return <Child />;
};
await render(<Parent n={1} />);
await render(<Parent n={2} />);
```

```text
render 1
child layout
child effect
parent effect
render 2
child layout cleanup
child layout
child cleanup
parent cleanup
child effect
parent effect
```

- Діти раніше за батьків.
- Під час оновлення спершу **всі** прибирання, потім **усі** нові дії.
- Зазвичай ефект іде **після** малювання: не гальмує показ. Якщо оновлення спричинив клік, React може виконати його й раніше — розраховувати на «точно після кадру» не варто.
- На сервері ефекти не виконуються взагалі.

## 6. Коли ефект не потрібен

Половина ефектів у чужому коді — зайві. Ефект — для **зовнішнього**. Якщо обидва кінці всередині React, містка не треба.

**Обчислити з наявного** — у рендері:

```jsx
let renders = 0;
const WithEffect = ({ items }) => {
  renders++;
  const [total, setTotal] = useState(0);
  useEffect(() => setTotal(items.reduce((sum, x) => sum + x, 0)), [items]);
  console.log("  shows", total);
  return <p>{total}</p>;
};
const Computed = ({ items }) => {
  renders++;
  const total = items.reduce((sum, x) => sum + x, 0);
  console.log("  shows", total);
  return <p>{total}</p>;
};
for (const App of [WithEffect, Computed]) {
  renders = 0;
  const items = [1, 2, 3];
  await render(<App items={items} />);
  console.log(App.name, "renders:", renders);
}
```

```text
  shows 0
  shows 6
WithEffect renders: 2
  shows 6
Computed renders: 1
```

Ефект показав **хибне** число, а тоді перемалював.

**Реакція на дію користувача** — в обробнику. Ефект не знає, **чому** змінився стан:

```jsx
const Shop = ({ initial }) => {
  const [cart, setCart] = useState(initial);
  useEffect(() => {
    if (cart > 0) console.log("effect: added to cart!");
  }, [cart]);
  const add = () => {
    setCart(cart + 1);
    console.log("handler: added to cart!");
  };
  return <button onClick={add}>add</button>;
};
console.log("- page opened with a saved cart");
await render(<Shop initial={1} />);
console.log("- click");
await click("add");
```

```text
- page opened with a saved cart
effect: added to cart!
- click
handler: added to cart!
effect: added to cart!
```

Сторінку лише відкрили, а ефект уже вітає з покупкою.

| Хочу | Замість ефекту |
|---|---|
| похідне значення | обчислити в рендері, дороге — `useMemo` |
| скинути стан, коли змінився пропс | `key` |
| відповісти на клік | обробник |
| повідомити батька | викликати його колбек у тому ж обробнику |
| ланцюжок «змінилося A → зміни B → зміни C» | порахувати все в одному обробнику |
| підписка на сховище | [`useSyncExternalStore`](11-useSyncExternalStore.md) |
| один раз на застосунок | код на рівні модуля |

## 7. Що лишається ефектам

З'єднання, підписки на події `window`, спостерігачі, сторонні віджети, `document.title`, аналітика показу, таймери. У всіх є пара «почати — припинити»:

| Почати | Припинити |
|---|---|
| `addEventListener` | `removeEventListener` або `abort()` |
| `setInterval` | `clearInterval` |
| `observer.observe` | `observer.disconnect` |
| `new Widget(node)` | `widget.destroy()` |
| `dialog.showModal()` | `dialog.close()` |
| запит | `abort()` або прапорець |

Один ефект — одна справа. Дві незалежні речі в одному ефекті перезапускатимуть одна одну.

## 8. Сховане піддерево: `<Activity>`

`<Activity mode="hidden">` ховає вміст, зберігаючи **стан**, але **припиняє ефекти**. Ось де окупається правильне прибирання:

```jsx
const Video = () => {
  const [time, setTime] = useState(0);
  useEffect(() => {
    console.log("play");
    return () => console.log("pause");
  }, []);
  return <button onClick={() => setTime(time + 10)}>{`t${time}`}</button>;
};
const App = ({ shown }) => (
  <Activity mode={shown ? "visible" : "hidden"}>
    <Video />
  </Activity>
);
await render(<App shown />);
await click("t0");
await render(<App shown={false} />);
console.log("still in the page:", $("button").textContent, $("button").style.display);
await render(<App shown />);
console.log(text());
```

```text
play
pause
still in the page: t10 none
play
t10
```

## Кілька способів зрозуміти

**1. Як термостат.** Ви не наказуєте «увімкни о восьмій». Ви кажете «має бути 21°», а він сам вмикає й вимикає. Залежність — потрібна температура.

**2. Як оренда.** Узяли — поверніть. Нова квартира — спершу здайте ключі від старої.

**3. Як пара дужок.** Кожна дія — `(`, кожне прибирання — `)`. Історія компонента: `( ) ( ) ( )` — завжди збалансована й ніколи не вкладена.

### Ключовий приклад: ширина вікна — трьома способами

```jsx
let listeners = 0;
const target = new EventTarget();
const add = target.addEventListener.bind(target);
const remove = target.removeEventListener.bind(target);
target.addEventListener = (...args) => (listeners++, add(...args));
target.removeEventListener = (...args) => (listeners--, remove(...args));
let width = 1000;
const resize = async (value) => {
  width = value;
  target.dispatchEvent(new Event("resize"));
  await settle();
};
const check = async (App) => {
  await render(<App key={App.name} />);
  await resize(800);
  await resize(500);
  console.log(App.name.padEnd(8), text(), "listeners:", listeners);
  await unmount();
  console.log("".padEnd(8), "after closing:", listeners);
  listeners = 0;
  width = 1000;
};

const Careless = () => {
  const [w, setW] = useState(width);
  useEffect(() => {
    target.addEventListener("resize", () => setW(width));
  });
  return <p>{w}</p>;
};
await check(Careless);

const Paired = () => {
  const [w, setW] = useState(width);
  useEffect(() => {
    const update = () => setW(width);
    update();
    target.addEventListener("resize", update);
    return () => target.removeEventListener("resize", update);
  }, []);
  return <p>{w}</p>;
};
await check(Paired);

const subscribe = (notify) => {
  target.addEventListener("resize", notify);
  return () => target.removeEventListener("resize", notify);
};
const Store = () => <p>{useSyncExternalStore(subscribe, () => width)}</p>;
await check(Store);
```

```text
Careless 500 listeners: 3
         after closing: 3
Paired   500 listeners: 1
         after closing: 0
Store    500 listeners: 1
         after closing: 0
```

- **Недбалий** — на екрані все правильно! Але слухачі множаться, і жоден не знято.
- **Парний** ✓ — почав і припинив. `update()` на початку ловить зміну, що сталася між рендером та ефектом.
- **`useSyncExternalStore`** ✓ — те саме, коли зовнішнє — **значення, яке показують**; без окремого стану й проміжних станів.

**Урок:** «працює на екрані» нічого не каже про ефект. Перевіряйте **після закриття**.

### Передбачте

1. `useEffect(f)` без масиву, рендерів 4. Скільки разів спрацює прибирання, доки компонент на екрані? 2. Скільки разів у розробці зі StrictMode спрацює ефект із `[]`? 3. `[user]`, а батько щоразу передає новий `{ id: 1 }`. Скільки перезапусків?

*Міркування:* 1 — тричі: перед кожним, крім першого. 2 — двічі. 3 — на кожен рендер; залежіть від `user.id`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| вимкнути перевірку залежностей | застарілі значення | змінити код, а не список |
| немає прибирання | витоки, подвійні події | повертати протилежну дію |
| `setState` в ефекті без умови | нескінченний цикл | умова або обчислення в рендері |
| `useEffect(async () => …)` | попередження, немає прибирання | `async` функція всередині |
| запит без захисту від перегонів | показ чужих даних | прапорець або `abort` |
| ефект замість обробника | спрацьовує без дії | обробник |
| ланцюжок ефектів | кілька рендерів, мерехтіння | одне обчислення |
| `if (mounted.current)` проти подвійного запуску | ховає справжню ваду | виправити прибирання |

## Шпаргалка

```js
useEffect(() => { почати; return () => припинити; }, [усе, що читає]);
«поки deps такі — хай зовнішнє відповідає»
прибирання бачить СТАРІ значення;   спершу всі прибирання, потім усі дії
обидва кінці в React? → ефект не потрібен
причина — клік? → обробник;   причина — показ? → ефект
```

## Задачі для закріплення

### Рівень 1. Запуск і прибирання

**1.** Порядок виводу?

```jsx
const A = ({ x }) => {
  useEffect(() => {
    console.log("on", x);
    return () => console.log("off", x);
  }, [x]);
  return null;
};
await render(<A x={1} />);
await render(<A x={1} />);
await render(<A x={2} />);
```

**2.** Без масиву залежностей.

```jsx
const A = ({ x }) => {
  useEffect(() => {
    console.log("on", x);
    return () => console.log("off", x);
  });
  return null;
};
await render(<A x={1} />);
await render(<A x={1} />);
```

**3.** Скільки разів ефект спрацює за двох залежностей?

```jsx
let n = 0;
const A = ({ a, b }) => {
  useEffect(() => {
    n++;
  }, [a, b]);
  return null;
};
await render(<A a={1} b={1} />);
await render(<A a={1} b={2} />);
await render(<A a={2} b={3} />);
await render(<A a={2} b={3} />);
console.log(n);
```

**4.** `NaN` у залежностях: чи перезапускатиметься щоразу?

```jsx
let n = 0;
const A = () => {
  useEffect(() => {
    n++;
  }, [NaN]);
  return null;
};
await render(<A />);
await render(<A />);
console.log(n);
```

**5.** Напишіть ефект для заголовка сторінки з поверненням старого.

```jsx
const useTitle = (t) => {
  useEffect(() => {
    const old = document.title;
    document.title = t;
    return () => {
      document.title = old;
    };
  }, [t]);
};
document.title = "Home";
const A = () => {
  useTitle("Cart");
  return null;
};
await render(<A />);
const open = document.title;
await unmount();
console.log(open, document.title);
```

**6.** Закрити меню кліком поза ним.

```jsx
const Menu = () => {
  const [on, set] = useState(true);
  const box = useRef(null);
  useEffect(() => {
    if (!on) return;
    const f = (e) => !box.current.contains(e.target) && set(false);
    document.addEventListener("pointerdown", f);
    return () => document.removeEventListener("pointerdown", f);
  }, [on]);
  return (
    <>
      <div ref={box}>
        <i>in</i>
      </div>
      <output>{String(on)}</output>
    </>
  );
};
await render(<Menu />);
const press = async (n) => {
  n.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  await settle();
  return $("output").textContent;
};
console.log(await press($("i")), await press(document.body));
```

**7.** Знайдіть помилку: `useEffect(() => { window.addEventListener("resize", () => f()); return () => window.removeEventListener("resize", () => f()); }, [])`.

**8.** Перепишіть попереднє з `AbortController`.

```jsx
const t = new EventTarget();
const A = () => {
  useEffect(() => {
    const c = new AbortController();
    t.addEventListener("x", () => console.log("x"), { signal: c.signal });
    t.addEventListener("y", () => console.log("y"), { signal: c.signal });
    return () => c.abort();
  }, []);
  return null;
};
await render(<A />);
t.dispatchEvent(new Event("x"));
t.dispatchEvent(new Event("y"));
await unmount();
t.dispatchEvent(new Event("x"));
console.log("quiet");
```

### Рівень 2. Залежності

**9.** Чому ефект запускається щоразу, хоч `id` той самий?

```jsx
let n = 0;
const A = ({ id }) => {
  const load = () => id;
  useEffect(() => {
    load();
    n++;
  }, [load]);
  return null;
};
await render(<A id={1} />);
await render(<A id={1} />);
console.log(n);
```

**10.** Нескінченний цикл? Поясніть.

```jsx
let n = 0;
const A = () => {
  const [list, set] = useState([]);
  useEffect(() => {
    if (++n < 5) set([]);
  }, [list]);
  return null;
};
await render(<A />);
console.log(n);
```

**11.** Чи треба вписувати `setN` і `ref`?

**12.** Два незалежні запити в одному ефекті. Чим погано?

```jsx
let log = [];
const A = ({ user, city }) => {
  useEffect(() => {
    log.push(`user ${user}`, `city ${city}`);
  }, [user, city]);
  return null;
};
await render(<A user={1} city="a" />);
await render(<A user={1} city="b" />);
console.log(log);
```

**13.** Ефект читає `messages.length` для сповіщення й залежить від кімнати. Як не під'єднуватися на кожне повідомлення?

**14.** Об'єкт у пропсах: залежіть від полів.

```jsx
let n = 0;
const A = ({ user }) => {
  const { id } = user;
  useEffect(() => {
    n++;
  }, [id]);
  return null;
};
await render(<A user={{ id: 1 }} />);
await render(<A user={{ id: 1 }} />);
console.log(n);
```

**15.** Чи можна написати `[isOpen && user]`?

```jsx
let n = 0;
const A = ({ open, id }) => {
  const key = open ? id : null;
  useEffect(() => {
    if (key !== null) n++;
  }, [key]);
  return null;
};
await render(<A open={false} id={1} />);
await render(<A open={false} id={2} />);
await render(<A open id={2} />);
console.log(n);
```

### Рівень 3. Асинхронне

**16.** Напишіть `useFetch` зі станами.

```jsx
const useFetch = (load, id) => {
  const [s, set] = useState({ id: null });
  useEffect(() => {
    let on = true;
    load(id).then(
      (data) => on && set({ id, data }),
      (error) => on && set({ id, error: error.message }),
    );
    return () => {
      on = false;
    };
  }, [id, load]);
  return s.id === id ? s : { id, loading: true };
};
const load = async (id) => {
  await sleep(10 * id);
  if (id === 3) throw new Error("no");
  return `d${id}`;
};
const A = ({ id }) => <p>{JSON.stringify(useFetch(load, id))}</p>;
await render(<A id={1} />);
await sleep(40);
console.log(text());
$("p");
await render(<A id={3} />);
await sleep(60);
console.log(text());
```

**17.** Пошук із затримкою й без перегонів.

```jsx
const useDebounced = (value, ms) => {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(set, ms, value);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
};
const A = () => {
  const [q, set] = useState("");
  const d = useDebounced(q, 120);
  useEffect(() => {
    if (d) console.log("ask", d);
  }, [d]);
  return <input value={q} onChange={(e) => set(e.target.value)} />;
};
await render(<A />);
for (const v of ["t", "te", "tea"]) await type(v);
await sleep(200);
```

**18.** Зворотний відлік, що сам зупиняється.

```jsx
let ticks = 0;
const A = () => {
  const [n, set] = useState(3);
  useEffect(() => {
    if (n === 0) return;
    const t = setTimeout(() => {
      ticks++;
      set(n - 1);
    }, 10);
    return () => clearTimeout(t);
  }, [n]);
  return <p>{n}</p>;
};
await render(<A />);
await sleep(200);
console.log(text(), ticks);
```

**19.** Чому React попереджає про `useEffect(async () => {})`?

```jsx
const A = () => {
  useEffect(async () => {}, []);
  return null;
};
await render(<A />);
```

**20.** Збереження чернетки під час закриття: чи надійно робити це в прибиранні?

**21.** Помилка в ефекті: хто її ловить?

```jsx
class B extends Component {
  state = {};
  static getDerivedStateFromError(e) {
    return { m: e.message };
  }
  render() {
    return this.state.m ?? this.props.children;
  }
}
const A = () => {
  useEffect(() => {
    throw new Error("boom");
  }, []);
  return "ok";
};
await render(
  <B>
    <A />
  </B>,
);
console.log(text());
```

### Рівень 4. Чи потрібен ефект

**22.** Відфільтрований список у стані через ефект. Перепишіть.

```jsx
const A = () => {
  const [q, set] = useState("");
  const shown = ["tea", "mug"].filter((x) => x.includes(q));
  return (
    <>
      <input value={q} onChange={(e) => set(e.target.value)} />
      <output>{shown.join()}</output>
    </>
  );
};
await render(<A />);
await type("m");
console.log($("output").textContent);
```

**23.** Скільки рендерів дає ланцюжок «країна → місто → район» через ефекти?

```jsx
let r = 0;
const A = ({ c }) => {
  r++;
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  useEffect(() => setCity(`${c}-city`), [c]);
  useEffect(() => setArea(`${city}-area`), [city]);
  return <p>{area}</p>;
};
await render(<A c="ua" />);
r = 0;
await render(<A c="pl" />);
console.log(r, text());
```

**24.** Повідомити батька про зміну: де викликати `onChange`?

```jsx
const Toggle = ({ onChange }) => {
  const [on, set] = useState(false);
  const go = () => {
    set(!on);
    onChange(!on);
  };
  return <button onClick={go}>{String(on)}</button>;
};
await render(<Toggle onChange={(v) => console.log("parent", v)} />);
await click("false");
```

**25.** Аналітика показу сторінки — ефект чи обробник?

**26.** Аналітика покупки?

**27.** Ініціалізація бібліотеки раз на застосунок.

```jsx
let ready = false,
  inits = 0;
const A = () => {
  useEffect(() => {
    if (ready) return;
    ready = true;
    inits++;
  }, []);
  return null;
};
await render(
  <StrictMode>
    <A />
  </StrictMode>,
);
await unmount();
await render(
  <StrictMode>
    <A />
  </StrictMode>,
);
console.log(inits);
```

**28.** Сторонній віджет без React.

```jsx
class Chart {
  constructor(n) {
    this.n = n;
    n.textContent = "chart";
  }
  draw(d) {
    this.n.textContent = `chart ${d}`;
  }
  destroy() {
    console.log("destroy");
  }
}
const A = ({ d }) => {
  const box = useRef(null),
    c = useRef(null);
  useEffect(() => {
    c.current = new Chart(box.current);
    return () => c.current.destroy();
  }, []);
  useEffect(() => c.current.draw(d), [d]);
  return <div ref={box} />;
};
await render(<A d={1} />);
await render(<A d={2} />);
console.log(text());
await unmount();
```

**29.** Відкрити `<dialog>` за пропсом.

```jsx
const A = ({ open }) => {
  const d = useRef(null);
  useEffect(() => {
    if (!open) return;
    const n = d.current;
    n.showModal();
    return () => n.close();
  }, [open]);
  return <dialog ref={d}>hi</dialog>;
};
await render(<A open />);
const a = $("dialog").open;
await render(<A open={false} />);
console.log(a, $("dialog").open);
```

**30.** Чому прибирання копіює `ref.current` у змінну?

**31.** Стан скидають ефектом: `useEffect(() => setPage(1), [query])`. Чим гірше за альтернативи?

**32.** Ефект читає `localStorage` і кладе в стан. Перепишіть.

```jsx
localStorage.setItem("theme", "dark");
const A = () => {
  const [t] = useState(() => localStorage.getItem("theme") ?? "light");
  return <p>{t}</p>;
};
await render(<A />);
console.log(text());
```

### Відповіді

1. Результат:

   ```text
   on 1
   off 1
   on 2
   ```

2. Результат:

   ```text
   on 1
   off 1
   on 1
   ```

3. `3`

4. `1`

   Ні: `Object.is(NaN, NaN)` — `true`.

5. `Cart Home`

6. `true false`

7. Знімається **інша** функція, ніж додавалася. Збережіть її у змінну або використайте `{ signal }`.

8. Результат:

   ```text
   x
   y
   quiet
   ```

9. `2`

   `load` — нова функція кожного рендеру. Перенесіть її в ефект і залежіть від `id`.

10. `5`

   `[]` щоразу новий масив, тож `list` «змінюється». Без лічильника це не спинилося б.

11. Не обов'язково: React гарантує, що функція `set…` й об'єкт від `useRef` ті самі. Якщо вони прийшли пропсом, лінтер цього не знає й попросить вписати.

12. `["user 1", "city a", "user 1", "city b"]`

   Зміна міста повторила запит користувача. Розділіть на два ефекти.

13. Читання довжини винести в [`useEffectEvent`](07-useEffectEvent.md): під'єднання залежить лише від кімнати, а довжина береться свіжа.

14. `1`

15. `1`

   Вираз у масиві працює, але лінтер його не перевірить. Винесіть у змінну, як тут.

16. Результат:

   ```text
   {"id":1,"data":"d1"}
   {"id":3,"error":"no"}
   ```

   Відповідь зберігається разом із `id`, тож після зміни `id` стара вже не вважається чинною — без зайвого `setState`.

17. `ask tea`

18. `0 3`

19. `error: useEffect must not return anything besides a function, which is used for clean-up.`

20. Ні. Прибирання спрацює й під час перезапуску ефекту, а під час закриття вкладки не спрацює зовсім. Зберігайте після змін (із затримкою) і на `visibilitychange`.

21. Результат:

   ```text
   error: Error: boom
   boom
   ```

   Межа помилок. Але помилку в `setTimeout` чи `await` усередині ефекту вона **не** побачить.

22. `mug`

23. `3 pl-city-area`

   Три замість одного, і двічі показано суперечливі дані.

24. `parent true`

   В обробнику: обидва оновлення потраплять в один рендер. З ефектом було б два.

25. Ефект: причина — показ. У розробці відвідування запишеться двічі; це не варто «лікувати», бо в робочій збірці подвоєння немає.

26. Обробник: причина — дія. В ефекті повернення кнопкою «назад» записало б другу покупку.

27. `1`

   Прапорець на рівні **модуля**. Ще простіше — виконати під час завантаження модуля.

28. Результат:

   ```text
   chart 2
   destroy
   ```

29. `true false`

30. Коли воно виконується, коробка може вже містити `null` або інший вузол. Змінна береже саме той, з яким працював ефект.

31. Один раз намалюється (і, можливо, завантажиться) п'ята сторінка нового запиту. Скидайте в обробнику, який міняє запит, або `key={query}`.

32. `dark`

   Ледачий початок. Якщо сторінку малює сервер, треба ще узгодити перший вигляд — це вміє [`useSyncExternalStore`](11-useSyncExternalStore.md).
