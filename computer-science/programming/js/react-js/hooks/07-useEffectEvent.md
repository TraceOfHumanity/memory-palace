# `useEffectEvent`: прочитати свіже, не реагуючи

Чат під'єднується до кімнати й, коли з'єднання готове, показує сповіщення у вибраній темі. Ефект **читає** тему — отже, лінтер вимагає вписати її в залежності. Але тоді зміна теми **розриває з'єднання**. Не впишете — сповіщення буде у старій темі.

Суперечність справжня: на кімнату треба **реагувати**, а тему — лише **дізнатися в потрібну мить**. `useEffectEvent` дозволяє сказати саме це.

```js
const onConnected = useEffectEvent(() => notify("Connected", theme));
useEffect(() => {
  const connection = connect(roomId, onConnected);
  return () => connection.close();
}, [roomId]);
```

Пов'язані нотатки: [05-useEffect.md](05-useEffect.md), [04-useRef.md](04-useRef.md), [20-custom-hooks.md](20-custom-hooks.md).

## 1. Проблема й розв'язок поруч

```jsx
const connect = (room, onReady) => {
  console.log("  connect", room);
  const id = setTimeout(onReady, 100);
  return () => {
    console.log("  disconnect", room);
    clearTimeout(id);
  };
};
const Reactive = ({ room, theme }) => {
  useEffect(() => connect(room, () => console.log("  ready in", theme)), [room, theme]);
  return null;
};
const Separated = ({ room, theme }) => {
  const onReady = useEffectEvent(() => console.log("  ready in", theme));
  useEffect(() => connect(room, () => onReady()), [room]);
  return null;
};
for (const App of [Reactive, Separated]) {
  console.log(App.name);
  await render(<App room="tea" theme="light" />);
  await render(<App room="tea" theme="dark" />);
  await sleep(150);
  await unmount();
}
```

```text
Reactive
  connect tea
  disconnect tea
  connect tea
  ready in dark
  disconnect tea
Separated
  connect tea
  ready in dark
  disconnect tea
```

Другий під'єднався раз і все ж повідомив у **новій** темі.

## 2. Дві природи коду

| | Реактивний код | Подія |
|---|---|---|
| питання | «поки значення таке — має бути так» | «коли це сталося — зроби» |
| зміна значення | повторює роботу | нічого не запускає |
| де | тіло ефекту | обробник, `useEffectEvent` |
| які значення бачить | свого рендеру | **останнього** рендеру |

Обробник кліку — подія, яку спричинив користувач. **Подія ефекту** — подія, яку спричинив ефект: з'єдналося, минув час, прийшло повідомлення.

Щоб розділити, спитайте про кожне значення: «якщо зміниться **лише воно**, чи треба все почати спочатку?» Так — залежність. Ні — подія.

## 3. Аргументи — про що подія

Значення, що **стосується самої події**, краще передати аргументом:

```jsx
const Page = ({ url, cart }) => {
  const onVisit = useEffectEvent((visited) => console.log("visit", visited, "now at", url, "with", cart));
  useEffect(() => {
    const id = setTimeout(() => onVisit(url), 100);
    return () => clearTimeout(id);
  }, [url]);
  return null;
};
await render(<Page url="/tea" cart={0} />);
await render(<Page url="/tea" cart={2} />);
await sleep(150);
```

```text
visit /tea now at /tea with 2
```

`visited` — сторінка, **про яку** подія: значення прив'язане до ефекту. `cart` — довідка про поточний стан справ. Якби аналітика відправлялася із затримкою без прибирання, `url` усередині події показав би вже іншу сторінку, а аргумент — правильну.

## 4. Правила

1. Викликати **лише з ефектів** (або інших подій ефекту), не з рендеру й не з обробників.
2. **Не передавати** іншим компонентам і чужим хукам.
3. **Не вписувати** в залежності.
4. Не ховати нею справжню залежність.

Під час рендеру — помилка:

```jsx
class Boundary extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}
const App = () => {
  const read = useEffectEvent(() => 5);
  return <p>{read()}</p>;
};
await render(
  <Boundary>
    <App />
  </Boundary>,
);
console.log(text());
```

```text
error: Error: A function wrapped in useEffectEvent can't be called during rendering.
A function wrapped in useEffectEvent can't be called during rendering.
```

А чому «не вписувати»? Функція **навмисно нова** щорендеру, щоб помилка була помітною:

```jsx
const seen = new Set();
let runs = 0;
const App = () => {
  const event = useEffectEvent(() => {});
  seen.add(event);
  useEffect(() => {
    runs++;
  }, [event]);
  return null;
};
await render(<App />);
await render(<App />);
await render(<App />);
console.log("different functions:", seen.size, "effect runs:", runs);
```

```text
different functions: 3 effect runs: 3
```

## 5. Усередині власних хуків

Найбільша користь — у хуках, що приймають колбек. Користувач хука не мусить нічого загортати в `useCallback`:

```jsx
let subscriptions = 0;
const useInterval = (callback, delay) => {
  const onTick = useEffectEvent(callback);
  useEffect(() => {
    if (delay === null) return;
    subscriptions++;
    const id = setInterval(() => onTick(), delay);
    return () => clearInterval(id);
  }, [delay]);
};
const Counter = ({ step }) => {
  const [n, setN] = useState(0);
  useInterval(() => setN(n + step), 10);
  return <p>{n}</p>;
};
await render(<Counter step={1} />);
await sleep(100);
await render(<Counter step={1000} />);
await sleep(100);
console.log(Number(text()) > 1000, "intervals started:", subscriptions);
```

```text
true intervals started: 1
```

Зверніть увагу: `setN(n + step)` тут **не** застаріває, хоч і читає `n`: подія завжди остання.

## 6. Що було раніше

До React 19.2 те саме робили коробкою:

```jsx
const useLatest = (value) => {
  const box = useRef(value);
  useInsertionEffect(() => {
    box.current = value;
  });
  return box;
};
const App = ({ theme }) => {
  const latest = useLatest(theme);
  useEffect(() => {
    const id = setTimeout(() => console.log("theme:", latest.current), 100);
    return () => clearTimeout(id);
  }, []);
  return null;
};
await render(<App theme="light" />);
await render(<App theme="dark" />);
await sleep(150);
```

```text
theme: dark
```

Працює, але: лінтер не бачить, що ви свідомо прибрали залежність; легко прочитати коробку в рендері; кожен пише по-своєму. Хук робить намір явним.

## 7. Не для приховування

Спокуса: загорнути весь ефект у подію, і лінтер замовкне. Але тоді ефект **перестане реагувати**:

```jsx
const load = (id) => console.log("  load", id);
const Hidden = ({ id }) => {
  const run = useEffectEvent(() => load(id));
  useEffect(() => run(), []);
  return null;
};
const Honest = ({ id }) => {
  useEffect(() => load(id), [id]);
  return null;
};
for (const App of [Hidden, Honest]) {
  console.log(App.name);
  await render(<App id={1} />);
  await render(<App id={2} />);
}
```

```text
Hidden
  load 1
Honest
  load 1
  load 2
```

Другий користувач так і не завантажився. Подія — для значень, на які реагувати **не треба**, а не для тих, на які **не хочеться**.

## Кілька способів зрозуміти

**1. Як охоронець і годинник.** Охоронець чергує, поки об'єкт той самий (залежність). О котрій приїхав гість, він дивиться на годиннику **в ту мить** (подія). Від того, що стрілка рухається, чергування не починають заново.

**2. Як телефон довідкової.** Номер постійний, а відповідає завжди поточний черговий.

**3. Як обробник, якого викликає не користувач.** Клік бачить свіжий стан, бо React щоразу ставить новий обробник. Подія ефекту дає те саме подіям ззовні.

### Ключовий приклад: «зберегти за секунду тиші» — трьома способами

Зберігати після паузи у введенні. `onSave` батько передає щоразу новий.

```jsx
const play = async (Editor) => {
  let saves = [];
  const App = ({ user }) => <Editor text="hello" onSave={(text) => saves.push(`${user}:${text}`)} />;
  await render(<App user="ann" key={Editor.name} />);
  for (let i = 0; i < 6; i++) {
    await sleep(40);
    await render(<App user="bob" key={Editor.name} />);
  }
  console.log(Editor.name.padEnd(10), saves);
  await unmount();
};
const Restarting = ({ text, onSave }) => {
  useEffect(() => {
    const id = setTimeout(() => onSave(text), 250);
    return () => clearTimeout(id);
  }, [text, onSave]);
  return null;
};
const Stale = ({ text, onSave }) => {
  useEffect(() => {
    const id = setTimeout(() => onSave(text), 250);
    return () => clearTimeout(id);
  }, [text]);
  return null;
};
const WithEvent = ({ text, onSave }) => {
  const save = useEffectEvent(onSave);
  useEffect(() => {
    const id = setTimeout(() => save(text), 250);
    return () => clearTimeout(id);
  }, [text]);
  return null;
};
for (const Editor of [Restarting, Stale, WithEvent]) await play(Editor);
```

```text
Restarting []
Stale      ["ann:hello"]
WithEvent  ["bob:hello"]
```

- **`onSave` у залежностях** (`Restarting`) — кожен рендер батька відкладає збереження. Доки він оновлюється, воно не настане ніколи.
- **Викинути з масиву** (`Stale`) — зберегло для **Анни**, хоч працює вже Боб.
- **Подія** ✓ — вчасно й для того, хто є.

**Урок:** «перезапускати» й «бачити свіже» — два різні бажання. Масив залежностей зв'язував їх, `useEffectEvent` розв'язує.

### Передбачте

1. Подія читає `n`, ефект із `[]` викликає її за годину. Яке `n`? 2. Чи можна передати подію в `onClick`? 3. Чи перезапустить ефект зміна значення, яке читає лише подія?

*Міркування:* 1 — те, що в останньому рендері. 2 — не слід: для кліку досить звичайної функції. 3 — ні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| виклик у рендері | помилка | ефект |
| подія в залежностях | ефект щоразу | не вписувати |
| передати подію дитині | правило порушено, лінтер проти | звичайна функція |
| сховати справжню залежність | ефект не реагує | лишити в масиві |
| читати в події те, що мало бути аргументом | дані не тієї події | передати аргументом |
| вживати замість `useCallback` | не для того | подія — лише для ефектів |

## Шпаргалка

```js
const onX = useEffectEvent((про_що) => { …свіжі пропси й стан… });
useEffect(() => subscribe(id, () => onX(id)), [id]);
«якщо зміниться лише це — починати спочатку?»  так → deps;  ні → подія
лише з ефектів;   не в deps;   не передавати далі
```

## Задачі для закріплення

### Рівень 1. Розпізнати

**1.** Чат: `roomId`, `muted`, `userName` для підпису. Що залежність?

**2.** Аналітика відвідування: `url`, `itemsInCart`.

**3.** Запит за `userId` мовою `locale`. Мова — подія чи залежність?

**4.** Що надрукується?

```jsx
const A = ({ x }) => {
  const e = useEffectEvent(() => console.log(x));
  useEffect(() => {
    const t = setTimeout(() => e(), 60);
    return () => clearTimeout(t);
  }, []);
  return null;
};
await render(<A x={1} />);
await render(<A x={2} />);
await sleep(100);
```

**5.** А без події?

```jsx
const A = ({ x }) => {
  useEffect(() => {
    const t = setTimeout(() => console.log(x), 60);
    return () => clearTimeout(t);
  }, []);
  return null;
};
await render(<A x={1} />);
await render(<A x={2} />);
await sleep(100);
```

### Рівень 2. Написати

**6.** `useWindowEvent(name, handler)` без перепідписок.

```jsx
let subs = 0;
const useWindowEvent = (name, handler) => {
  const on = useEffectEvent(handler);
  useEffect(() => {
    subs++;
    const f = (e) => on(e);
    window.addEventListener(name, f);
    return () => window.removeEventListener(name, f);
  }, [name]);
};
const A = () => {
  const [n, set] = useState(0);
  useWindowEvent("ping", () => set(n + 1));
  return <p>{n}</p>;
};
await render(<A />);
for (let i = 0; i < 3; i++) {
  window.dispatchEvent(new Event("ping"));
  await settle();
}
console.log(text(), subs);
```

**7.** `useTimeout(fn, ms)`, що скасовується через `null`.

```jsx
const useTimeout = (fn, ms) => {
  const on = useEffectEvent(fn);
  useEffect(() => {
    if (ms === null) return;
    const t = setTimeout(() => on(), ms);
    return () => clearTimeout(t);
  }, [ms]);
};
const A = ({ ms }) => {
  useTimeout(() => console.log("fired"), ms);
  return null;
};
await render(<A ms={100} />);
await render(<A ms={null} />);
await sleep(150);
console.log("cancelled");
```

**8.** Гаряча клавіша, що бачить свіжий стан.

```jsx
const A = () => {
  const [n, set] = useState(0);
  const save = useEffectEvent(() => console.log("save", n));
  useEffect(() => {
    const f = (e) => e.key === "s" && save();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  return <button onClick={() => set(n + 1)}>go{n}</button>;
};
await render(<A />);
await click("go0");
await click("go1");
window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" }));
```

**9.** Виконати дію, коли `status` став `"done"`, з довідкою про `user`.

```jsx
const A = ({ status, user }) => {
  const done = useEffectEvent(() => console.log("done for", user));
  useEffect(() => {
    if (status === "done") done();
  }, [status]);
  return null;
};
await render(<A status="run" user="a" />);
await render(<A status="done" user="b" />);
await render(<A status="done" user="c" />);
```

### Рівень 3. Подумати

**10.** Чому функція від `useEffectEvent` не стабільна навмисно?

**11.** Коли подія бачить нові значення: під час рендеру чи після?

```jsx
const A = ({ x }) => {
  const e = useEffectEvent(() => x);
  useLayoutEffect(() => console.log("layout sees", e()));
  return null;
};
await render(<A x={1} />);
await render(<A x={2} />);
```

**12.** Двічі `await` в ефекті: чи свіже значення після паузи?

```jsx
const A = ({ x }) => {
  const read = useEffectEvent(() => x);
  useEffect(() => {
    (async () => {
      console.log(read());
      await sleep(80);
      console.log(read());
    })();
  }, []);
  return null;
};
await render(<A x="a" />);
await render(<A x="b" />);
await sleep(120);
```

**13.** Чим подія відрізняється від `useCallback(fn, [])`?

**14.** Чому не зробити `useEffectEvent` для всього, що читає ефект?

### Відповіді

1. `roomId`. `muted` впливає лише на те, чи грати звук, коли прийшло повідомлення; `userName` — лише на підпис.

2. `url` — залежність (нова сторінка — нове відвідування). Кількість товарів — свіжа довідка, читати в події.

3. Залежність: зі зміною мови дані на екрані мають оновитися.

4. `2`

5. `1`

6. `3 1`

7. `cancelled`

8. `save 2`

9. `done for b`

   Зміна користувача після завершення не повторює повідомлення.

10. Стабільну можна було б непомітно передати далі чи вписати в залежності, і вона всюди «працювала» б, ховаючи помилки. Нова щоразу швидко видає неправильне вживання.

11. Результат:

   ```text
   layout sees 1
   layout sees 2
   ```

   Після фіксації, ще до `useLayoutEffect`. Рендер, який React кинув, події не змінить.

12. Результат:

   ```text
   a
   b
   ```

13. `useCallback(fn, [])` запам'ятовує функцію **першого** рендеру разом із застарілими значеннями. Подія завжди викликає останню.

14. Ефект перестане бути синхронізацією: зміни, на які він мав відповісти, пройдуть повз.
