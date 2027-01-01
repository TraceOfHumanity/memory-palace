# Фіксація: коли що виконується

`useLayoutEffect` чи `useEffect`? Чи є вже `ref`? Чому прибирання бачить старі пропси? Усе це — питання про порядок усередині однієї короткої суцільної миті: фіксації.

Пов'язані нотатки: [05-useEffect.md](../hooks/05-useEffect.md), [06-useLayoutEffect.md](../hooks/06-useLayoutEffect.md), [04-useRef.md](../hooks/04-useRef.md), [03-react-fiber-tree.md](03-react-fiber-tree.md), [[React зсередини — зміст]].

---

## 1. Чотири кроки

| Крок | Що робить | Ваш код |
|---|---|---|
| до змін | прочитати DOM, доки старий | `getSnapshotBeforeUpdate` |
| зміни | видалити, вставити, оновити атрибути | прибирання layout-ефектів, `ref` → `null` |
| — | `root.current = finishedWork` | |
| після змін | DOM новий, екран ще старий | layout-ефекти, `componentDidMount`, `ref` ← вузол |
| пасивний | зазвичай після малювання | прибирання, потім `useEffect` |

Між другим і третім кроком дерева міняються ролями. Тому `componentWillUnmount` ще бачить старе дерево поточним, а `componentDidMount` — уже нове.

```jsx
const log = (...a) => console.log(...a);
const dom = () => $("p")?.textContent ?? "none";
class Snap extends Component {
  getSnapshotBeforeUpdate() {
    log("snapshot       DOM:", dom());
    return null;
  }
  componentDidUpdate() {}
  render() {
    return null;
  }
}
const Child = ({ n }) => {
  useLayoutEffect(() => {
    log(`layout ${n}       DOM:`, dom());
    return () => log(`layout cleanup ${n} DOM:`, dom());
  }, [n]);
  useEffect(() => {
    log(`effect ${n}       DOM:`, dom());
    return () => log(`effect cleanup ${n} DOM:`, dom());
  }, [n]);
  const attach = (node) => {
    log(`ref ${n} attach`);
    return () => log(`ref ${n} detach`);
  };
  return <p ref={attach}>{n}</p>;
};
const App = ({ n }) => <><Snap n={n} /><Child n={n} /></>;
await render(<App n={1} />);
log("--- update");
await render(<App n={2} />);
```

```text
ref 1 attach
layout 1       DOM: 1
effect 1       DOM: 1
--- update
snapshot       DOM: 1
ref 1 detach
layout cleanup 1 DOM: 2
ref 2 attach
layout 2       DOM: 2
effect cleanup 1 DOM: 2
effect 2       DOM: 2
```

Прибирання бачить **свої** `n` — замикання того рендеру. А DOM — такий, який є на цю мить: layout-прибирання йде впереміш зі змінами, знизу вгору, тож текст дитини тут уже новий.

## 2. Усі прибирання — до всіх ефектів

У межах одного виду: спершу прибирання **всього** дерева, потім ефекти всього дерева. Тому ефект одного компонента ніколи не натрапить на неприбраний слід іншого.

```jsx
const log = [];
const Part = ({ name, n }) => {
  useEffect(() => {
    log.push(`+${name}${n}`);
    return () => log.push(`-${name}${n}`);
  }, [n]);
  return null;
};
const App = ({ n }) => <><Part name="a" n={n} /><Part name="b" n={n} /></>;
await render(<App n={1} />);
await render(<App n={2} />);
console.log(log);
```

```text
["+a1", "+b1", "-a1", "-b1", "+a2", "+b2"]
```

## 3. Видалення йде згори

Ефекти під час появи й оновлення — знизу вгору. А під час **видалення** — згори вниз:

```jsx
const log = [];
const Node = ({ name, children }) => {
  useEffect(() => {
    log.push(`+${name}`);
    return () => log.push(`-${name}`);
  }, []);
  return children ?? null;
};
await render(<Node name="parent"><Node name="child"><Node name="grandchild" /></Node></Node>);
await render(null);
console.log(log);
```

```text
["+grandchild", "+child", "+parent", "-parent", "-child", "-grandchild"]
```

Не будуйте логіки на тому, що дитина «ще жива», коли прибирає батько.

## 4. Коли саме пасивні

- Після **кліку** чи введення — наприкінці тієї ж фіксації, ще до малювання: наступна подія має бачити наслідки цієї.
- Після звичайних оновлень і переходів — окремим завданням, після кадру.

```jsx
const measure = async (name, trigger) => {
  let effect = false;
  let set;
  const App = () => {
    const [n, setN] = useState(0);
    set = () => setN(1);
    useEffect(() => {
      if (n === 1) effect = true;
    }, [n]);
    return <button onClick={set}>{n}</button>;
  };
  await render(<App key={name} />);
  const atMutation = new Promise((done) => {
    new MutationObserver(() => done(effect)).observe($("button"), { characterData: true, subtree: true, childList: true });
  });
  trigger(() => set());
  console.log(name.padEnd(10), "effect already ran right after the commit:", await atMutation);
  await settle();
};
await measure("click", () => $("button").click());
await measure("timer", (set) => setTimeout(set));
await measure("transition", (set) => setTimeout(() => startTransition(set)));
```

```text
click      effect already ran right after the commit: true
timer      effect already ran right after the commit: false
transition effect already ran right after the commit: false
```

`MutationObserver` спрацьовує мікрозадачею одразу після фіксації.

Якщо новий рендер почнеться раніше, ніж дійшла черга до пасивних, React виконає їх **перед** ним: ефекти ніколи не пропускаються й не міняються місцями.

## 5. Оновлення з layout-ефекту

`setState` у `useLayoutEffect` — ще один рендер і фіксація **до** малювання. Користувач проміжного не бачить — але чекає.

Нескінченний ланцюжок React обриває після 50:

```jsx
console.error = () => {};
let renders = 0;
const Loop = () => {
  const [n, setN] = useState(0);
  renders++;
  useLayoutEffect(() => setN(n + 1));
  return null;
};
class Guard extends Component {
  state = { message: "" };
  static getDerivedStateFromError = (error) => ({ message: error.message.split(".")[0] });
  render = () => this.state.message || this.props.children;
}
await render(<Guard><Loop /></Guard>);
console.log(text(), "| over 50:", renders > 50);
```

```text
Maximum update depth exceeded | over 50: true
```

## 6. Ефекти двічі в `StrictMode`

У розробці після появи React **удає**, що компонент зник і повернувся: прибирання й ефект ще раз. Стан і DOM зберігаються.

```jsx
const log = [];
const Chat = ({ tidy }) => {
  useEffect(() => {
    log.push("connect");
    return tidy ? () => log.push("disconnect") : undefined;
  }, []);
  return null;
};
await render(<StrictMode><Chat tidy /></StrictMode>);
console.log(log);
await render(null);
log.length = 0;
await render(<StrictMode><Chat /></StrictMode>);
console.log(log);
```

```text
["connect", "disconnect", "connect"]
["connect", "connect"]
```

Друге — дві відкриті розмови. Це не вада `StrictMode`, а знахідка: те саме станеться з `<Activity>`, коли вкладку сховають і покажуть.

## 7. Як міняють DOM

- Нове піддерево збирають **у рендері** поза сторінкою; фіксація робить один `appendChild`.
- Атрибути порівнюють у фіксації поле за полем і чіпають лише інші.
- Вставити перед ким? `getHostSibling` шукає найближчий вузол праворуч, який сам не переміщується.
- Фокус і виділення React перед змінами запам'ятовує, а після — повертає.

```jsx
const App = ({ flip }) => {
  const input = <input key="i" defaultValue="hello" />;
  const label = <b key="b">label</b>;
  return <form>{flip ? [label, input] : [input, label]}</form>;
};
await render(<App />);
const field = $("input");
field.focus();
field.setSelectionRange(1, 4);
await render(<App flip />);
console.log(document.activeElement === field, field.selectionStart, field.selectionEnd, html());
```

```text
true 1 4 <form><b>label</b><input value="hello"></form>
```

## 8. Чому фіксація суцільна

Рендер можна різати на шматки — чому не можна фіксацію? Бо її видно. Між двома шматками браузер міг би намалювати сторінку, де ім'я в шапці нове, а в меню старе; обробник прочитав би DOM, що не відповідає жодному стану. Фіксація — **транзакція**: або все, або нічого.

Звідси порада, яку легко пропустити: робота у фіксації — найдорожча за наслідками, бо її не перервати нічим. Усе, що у вас потрапляє всередину, додається до цієї паузи: layout-ефекти, функції `ref`, `componentDidMount`. Сотня рядків, кожен із `useLayoutEffect`, що вимірює себе, — класичний спосіб зробити плавний рендер незграбним.

Особливо шкодить чергування запису й читання. Браузер відкладає розкладку до миті, коли хтось спитає розмір; якщо писати й питати по черзі, він рахує її щоразу:

```jsx
const count = 400;
const box = document.body.appendChild(document.createElement("div"));
box.innerHTML = "<p>some text that takes space</p>".repeat(count);
const items = [...box.children];
const time = (run) => {
  const start = performance.now();
  run();
  return performance.now() - start;
};
const mixed = time(() => {
  for (const item of items) item.style.width = `${100 + (item.offsetHeight % 7)}px`;
});
const separate = time(() => {
  const heights = items.map((item) => item.offsetHeight);
  items.forEach((item, i) => (item.style.width = `${200 + (heights[i] % 7)}px`));
});
console.log("read and write in turns is over 3 times slower:", mixed > separate * 3);
```

```text
read and write in turns is over 3 times slower: true
```

Тому один вимір на рівні списку кращий за сто вимірів у рядках.

## 9. Яку мить обрати

Тепер вибір ефекту — не здогад, а читання порядку:

| Потреба | Де | Чому саме там |
|---|---|---|
| виміряти й одразу поправити вигляд | `useLayoutEffect` | DOM новий, ще не намальовано |
| поставити фокус, прокрутити | `useLayoutEffect` або `ref`-функція | людина не повинна побачити «до» |
| підписка, запит, журнал | `useEffect` | вигляд не залежить, показ не затримуємо |
| вставити стилі бібліотеки | `useInsertionEffect` | до того, як хтось виміряє |
| реакція на дію людини | обробник | там відома причина |

Останній рядок — найважливіший. «Після зміни стану надіслати запит» спокусливо покласти в ефект, але ефект не знає, **чому** стан змінився: людина натиснула, сторінку відновлено з адреси чи `StrictMode` викликав двічі.

## 10. Ефект як процес, а не як подія

Найпродуктивніша зміна погляду: ефект — не «зроби це, коли змінилося», а «**доки** на екрані таке значення, тримай зовнішнє узгодженим». Підключення до кімнати триває, поки показано кімнату. Прибирання — кінець цього тривання.

Перевірка проста: чи можна виконати «почати — закінчити — почати» й опинитися там само, де після одного «почати»? Саме це й робить `StrictMode`. Якщо ні — ефект тримає щось, чого прибирання не повертає: забутий таймер, подвоєний запис, змінену глобальну властивість.

## Ключовий приклад: підказка, що не вилазить за край

Треба виміряти висоту вже намальованої підказки й, якщо не влазить, перегорнути.

**Спосіб 1 — `useEffect`.** Після звичайного оновлення перший кадр — на хибному місці: блимає.

**Спосіб 2 — `useLayoutEffect`.** Виміряти й виправити до малювання.

**Спосіб 3 — `ref`-функція.** Викликається на тому ж кроці; зручна, коли вузол з'являється й зникає.

```jsx
const frames = [];
const watch = async (name, Tip) => {
  await render(null);
  frames.length = 0;
  let on = true;
  const tick = () => {
    const tip = document.querySelector(".tip");
    if (tip) frames.push(tip.dataset.side);
    if (on) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setTimeout(() => void render(<Tip />));
  await sleep(120);
  on = false;
  console.log(name.padEnd(7), "sides:", [...new Set(frames)], "| final:", document.querySelector(".tip").dataset.side);
};
const style = { height: 40 };
const fits = (node) => node.getBoundingClientRect().height < 20;
const Layout = () => {
  const ref = useRef(null);
  const [side, setSide] = useState("top");
  useLayoutEffect(() => {
    if (!fits(ref.current)) setSide("bottom");
  }, []);
  return <div ref={ref} className="tip" data-side={side} style={style} />;
};
const ByRef = () => {
  const [side, setSide] = useState("top");
  const measure = useCallback((node) => {
    if (!fits(node)) setSide("bottom");
    return () => {};
  }, []);
  return <div ref={measure} className="tip" data-side={side} style={style} />;
};
await watch("layout", Layout);
await watch("ref", ByRef);
```

```text
layout  sides: ["bottom"] | final: bottom
ref     sides: ["bottom"] | final: bottom
```

Жоден кадр не побачив `top`.

**Урок:** layout-ефект — для «виміряти й виправити». Усе інше — в `useEffect`: він не тримає малювання.

## Кілька способів зрозуміти

- **Переставити меблі, доки гість вийшов.** Сфотографували, як було; винесли; внесли; поправили криве; впустили. Розставити книжки (пасивні) можна й при гостях.
- **Транзакція.** Усе або нічого, і ніхто не бачить половини.

## Передбачте

1. `ref.current` у тілі компонента під час першого рендеру?

*Міркування:* початкове значення: вузла ще немає.

2. Батьків `useLayoutEffect` читає `ref` на вузол дитини. Чи є він?

*Міркування:* так: приєднання знизу вгору, дитина раніше.

3. `async` у `useLayoutEffect` затримає кадр?

*Міркування:* лише до першого `await`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Важке в `useLayoutEffect` | затримка кадру | `useEffect` |
| Міряти DOM у рендері | старі розміри | layout-ефект |
| `setState` у layout без умови | ланцюжок до 50 | умова |
| Розраховувати, що ефект — завжди після кадру | після кліку — ні | `requestAnimationFrame`, якщо треба саме кадр |

## Шпаргалка

- snapshot → layout cleanup + DOM → перемикання → layout → (кадр) → passive cleanup → passive.
- Прибирання всі, потім ефекти всі.
- Поява ↑, видалення ↓.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Де: а) підписатися на `resize`; б) поставити фокус у діалог; в) виміряти висоту; г) надіслати статистику?

### Рівень 2. Прокрутіть у голові

**2.** Порядок рядків?

```jsx
const log = [];
const Child = () => {
  useEffect(() => void log.push("child effect"), []);
  useLayoutEffect(() => void log.push("child layout"), []);
  return null;
};
const Parent = () => {
  useEffect(() => void log.push("parent effect"), []);
  useLayoutEffect(() => void log.push("parent layout"), []);
  return <Child />;
};
await render(<Parent />);
console.log(log);
```

**3.** А якщо батько з'явився, а в ефекті дитини — `setState` батька?

```jsx
const log = [];
const Child = ({ onReady }) => {
  useEffect(() => {
    log.push("child effect");
    onReady();
  }, []);
  return null;
};
const Parent = () => {
  const [ready, setReady] = useState(false);
  log.push(`render ${ready}`);
  useEffect(() => void log.push(`parent effect ${ready}`), [ready]);
  return <Child onReady={() => setReady(true)} />;
};
await render(<Parent />);
console.log(log);
```

### Рівень 3. Написати

**4.** `useAnimatedHeight`: плавно змінити висоту блока, коли змінюється вміст (прийом FLIP).

### Рівень 4. Глибше

**5.** Чому фіксацію не можна перервати, якщо рендер можна?

### Відповіді

1. а) і г) — `useEffect`; б) і в) — layout: має статися до показу.

2. `["child layout", "parent layout", "child effect", "parent effect"]`. Спершу всі layout, потім усі пасивні; у кожному — дитина раніше.

3. Результат:

   ```text
   ["render false", "child effect", "parent effect false", "render true", "parent effect true"]
   ```

   Черга ефектів доходить до кінця, і лише потім — новий рендер.

4. Один з розв'язків:

   ```jsx
   const useAnimatedHeight = (dependency) => {
     const ref = useRef(null);
     const last = useRef(null);
     useLayoutEffect(() => {
       const node = ref.current;
       const height = node.getBoundingClientRect().height;
       if (last.current !== null && last.current !== height) {
         node.animate([{ height: `${last.current}px` }, { height: `${height}px` }], 80);
       }
       last.current = height;
     }, [dependency]);
     return ref;
   };
   const Box = ({ lines }) => {
     const ref = useAnimatedHeight(lines);
     return <div ref={ref} style={{ overflow: "hidden" }}>{Array.from({ length: lines }, (_, i) => <div key={i} style={{ height: 20 }} />)}</div>;
   };
   await render(<Box lines={1} />);
   await render(<Box lines={5} />);
   const animation = $("div").getAnimations()[0];
   console.log(animation.effect.getKeyframes().map((frame) => frame.height));
   await animation.finished;
   console.log($("div").getBoundingClientRect().height);
   ```

   ```text
   ["20px", "100px"]
   100
   ```
   Старе пам'ятаємо з минулого разу, нове міряємо до кадру.

5. Рендер змінює лише пам'ять React — його результат ніхто не бачить. Фіксація змінює DOM, який бачать усі: зупинившись на середині, вона показала б екран, якого не було в жодному стані. Тому все, що можна, перенесено в рендер, а фіксацію зроблено короткою.
