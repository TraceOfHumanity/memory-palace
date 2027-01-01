# Система подій

На сторінці тисяча кнопок з `onClick`. Скільки обробників додав React? Жодного — на кнопки. Він слухає **корінь** і сам вирішує, кому сказати. Звідси і дивацтва: `stopPropagation`, що «не спрацював», `onScroll`, що не спливає, портал, який бачить чужі кліки.

Пов'язані нотатки: [07-events-and-forms.md](../07-events-and-forms.md), [09-portals-activity-transitions.md](../09-portals-activity-transitions.md), [05-react-lanes.md](05-react-lanes.md), [[React зсередини — зміст]].

---

## 1. Один слухач на корінь

`createRoot(box)` додає на `box` слухачі всіх відомих подій — по одному на спливання й на занурення.

```jsx
const added = [];
const original = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function (type, ...rest) {
  if (type === "click") added.push(this.tagName?.toLowerCase() ?? this.constructor.name);
  return original.call(this, type, ...rest);
};
await render(<div>{Array.from({ length: 1000 }, (_, i) => <button key={i} onClick={() => {}}>{i}</button>)}</div>);
console.log(added);
```

```text
["main", "main"]
```

Двічі `main` — контейнер: спливання й занурення. Тисяча кнопок — нуль слухачів.

## 2. Шлях кліку

1. Браузер доносить подію до кореня.
2. React бере `event.target` → волокно за `__reactFiber$…`.
3. Іде `return` угору й збирає `onClick` із пропсів кожного **вузла DOM**.
4. Створює одну синтетичну подію й викликає зібране: `onClickCapture` згори вниз, `onClick` знизу вгору.

Пропси беруться **на мить події** — тому нову функцію щорендеру не треба «перепідключати», і це нічого не коштує.

```jsx
const log = [];
const App = () => (
  <section onClickCapture={() => log.push("section capture")} onClick={() => log.push("section")}>
    <button onClickCapture={() => log.push("button capture")} onClick={() => log.push("button")}>go</button>
  </section>
);
await render(<App />);
document.body.addEventListener("click", () => log.push("native body"), { once: true });
$("button").addEventListener("click", () => log.push("native button"));
$("button").click();
console.log(log);
```

```text
["section capture", "button capture", "native button", "button", "section", "native body"]
```

Власний слухач на кнопці спрацював **раніше** за всі обробники спливання React: подія ще не дійшла до кореня.

## 3. `stopPropagation`

`event.stopPropagation()` у React спиняє й подальший збір React, і природну подію — але та вже на корені. Отже:

- слухачі на вузлах **між** кнопкою й коренем уже виконалися;
- слухачі **вище** кореня (`document`) не отримають.

```jsx
const log = [];
const App = () => (
  <section ref={(node) => void node?.addEventListener("click", () => log.push("native section"))} onClick={() => log.push("react section")}>
    <button onClick={(event) => { log.push("react button"); event.stopPropagation(); }}>go</button>
  </section>
);
await render(<App />);
document.addEventListener("click", () => log.push("document"), { once: true });
$("button").click();
console.log(log);
```

```text
["native section", "react button"]
```

Не мішайте власні слухачі з React на одному шляху. «Закрити меню кліком повз» пишіть слухачем на `document`, а не через `stopPropagation`.

## 4. Синтетична подія

Обгортка з тими самими полями, що в природної (`nativeEvent`). Навіщо тепер, коли браузери схожі?

- `onChange` спрацьовує на кожну літеру — природний `change` лише при втраті фокуса.
- `onFocus` і `onBlur` спливають (React слухає `focusin`, `focusout`).
- `onMouseEnter` рахується за деревом React.
- `currentTarget` — вузол поточного обробника.

```jsx
const log = [];
const App = () => (
  <form onFocus={(event) => log.push(`focus seen by form: ${event.target.name}, native: ${event.nativeEvent.type}`)}>
    <input name="city" onChange={(event) => log.push(`change: ${event.target.value}, native: ${event.nativeEvent.type}`)} />
  </form>
);
await render(<App />);
$("input").focus();
await type("K");
await type("Ky");
console.log(log.join("\n"));
```

```text
focus seen by form: city, native: focusin
change: K, native: input
change: Ky, native: input
```

Раніше події перевикористовували, і треба було `event.persist()`. З React 17 — ні.

Виняток зі спливання — `onScroll`: спливати він не буде, як і в DOM.

## 5. Портал

Подія спливає деревом **React**, а не DOM: шлях — `fiber.return`.

```jsx
const log = [];
const modal = document.body.appendChild(document.createElement("aside"));
const App = () => (
  <div onClick={() => log.push("outer div")}>
    {createPortal(<button onClick={() => log.push("in portal")}>ok</button>, modal)}
  </div>
);
await render(<App />);
modal.querySelector("button").click();
console.log(log, "| is the button inside div:", $("div").contains(modal));
```

```text
["in portal", "outer div"] | is the button inside div: false
```

## 6. Подія задає пріоритет

Обгортка кореня — одна з трьох:

| Події | Пріоритет | Лейн |
|---|---|---|
| `click`, `keydown`, `input`, `submit`, `focus` | дискретна | Sync |
| `mousemove`, `scroll`, `drag`, `pointermove` | неперервна | InputContinuous |
| решта (`load`, `error`, `message`) | звичайна | Default |

Кожен дискретний клік бачить наслідки попереднього: React фіксує синхронний лейн до наступної події. Тому швидкий подвійний клік по «Надіслати», де перший зробив кнопку `disabled`, другого обробника не викличе.

```jsx
let sent = 0;
const App = () => {
  const [busy, setBusy] = useState(false);
  return <button disabled={busy} onClick={() => { sent++; setBusy(true); }}>send</button>;
};
await render(<App />);
const button = $("button");
button.click();
await null;
button.click();
console.log(sent);
```

```text
1
```

## 7. Пасивні слухачі

`touchstart`, `touchmove`, `wheel` React чіпляє як `passive`: прокрутка не чекатиме на ваш код. Тому `preventDefault()` в `onWheel` **не працює** — потрібен власний слухач:

```jsx
console.error = () => {};
const Zoom = ({ own }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (!own) return;
    const node = ref.current;
    const stop = (event) => event.preventDefault();
    node.addEventListener("wheel", stop, { passive: false });
    return () => node.removeEventListener("wheel", stop);
  }, [own]);
  return <div ref={ref} onWheel={own ? undefined : (event) => event.preventDefault()} />;
};
for (const own of [false, true]) {
  await render(<Zoom own={own} />);
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true });
  $("div").dispatchEvent(event);
  console.log(own ? "own listener" : "onWheel", event.defaultPrevented);
}
```

```text
onWheel false
own listener true
```

## 8. Керовані поля

Користувач натиснув літеру → браузер **уже** змінив `value`. Якщо після обробника стан не змінився, React повертає вузлу старе значення — так поле «не дає» друкувати. Це відбувається наприкінці обробки події, суцільно.

## 9. Чому делегувати взагалі

Делегування старше за React: його популяризував jQuery. Причин було три, і не всі ще чинні.

- **Пам'ять і час.** Тисяча слухачів — тисяча викликів `addEventListener` на появі й стільки ж на зникненні. Для великих списків це досі помітно.
- **Нові елементи.** Рядок, доданий згодом, працює сам: слухає корінь.
- **Однакова поведінка.** Один код нормалізує події для всіх браузерів. Сьогодні різниці майже немає.

Для React є четверта, найважливіша: **керування**. Через один вхід він знає про початок і кінець кожної події, тож може встановити пріоритет, згрупувати оновлення, відтворити клік на ще не гідратованій частині. Із розсипаними слухачами жодне з цього не було б можливим.

Чому не всі бібліотеки так роблять? Svelte й Solid делегують лише частину подій, Vue чіпляє слухачі напряму. Без переривного рендеру четверта причина зникає, а перші дві рідко вирішальні.

## 10. Події, які React не покриває

Слухачі `window`, `document`, власні події вебкомпонентів, `resize`, `online`, `beforeunload` — усе це ефект із `addEventListener`. Кілька тонкощів, де помиляються:

- **Прибирання мусить отримати ту саму функцію** і ті самі прапорці занурення. Нова стрілка не зніме старої.
- **`AbortSignal`** знімає кілька слухачів одразу: `addEventListener(type, run, { signal })`, у прибиранні — `controller.abort()`.
- **Оновлення з такого слухача** мають звичайний пріоритет за видом події: React дивиться на `window.event`, тож клік, спійманий власним слухачем на `document`, — теж дискретний.
- **Вебкомпоненти**: React 19 сам чіпляє `on` + ім'я для власних елементів (`onmy-event`).

```jsx
const log = [];
const Keys = () => {
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    addEventListener("keydown", (event) => log.push(event.key), options);
    addEventListener("resize", () => log.push("resize"), options);
    return () => controller.abort();
  }, []);
  return null;
};
await render(<Keys />);
dispatchEvent(new KeyboardEvent("keydown", { key: "k" }));
dispatchEvent(new Event("resize"));
await render(null);
dispatchEvent(new KeyboardEvent("keydown", { key: "x" }));
dispatchEvent(new Event("resize"));
console.log(log);
```

```text
["k", "resize"]
```

## 11. Коли обробник повільний

INP — час від дії до наступного малювання — складається з трьох частин: чекання, поки потік звільниться; сам обробник; рендер, фіксація й малювання. Ліки різні:

1. **Чекання** — чиясь довга задача: шукайте її, а не свій обробник.
2. **Обробник** — виконайте зараз лише видиме, решту відкладіть: `await scheduler.yield()` або `setTimeout` після оновлення стану.
3. **Рендер** — розділіть на термінове й перехід.

```jsx
const select = (id) => {
  setSelected(id);
  startTransition(() => setDetails(id));
  setTimeout(() => analytics.track("select", id));
};
```

Рядок підсвітився в найближчому кадрі, деталі домалюються, статистика не заважає нікому.

## Ключовий приклад: закрити меню кліком повз

**Спосіб 1 — обробник на обгортці всієї сторінки.** Не бачить кліків поза коренем і в `stopPropagation`.

**Спосіб 2 — слухач на `document` у фазі занурення.** Бачить усе: фаза занурення передує будь-якому `stopPropagation` нижче.

**Спосіб 3 — `popover` у браузері:** закривається сам, верхній шар, `Esc`.

```jsx
const Menu = ({ capture }) => {
  const [open, setOpen] = useState(true);
  const ref = useRef(null);
  useEffect(() => {
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("click", close, capture);
    return () => document.removeEventListener("click", close, capture);
  }, [capture]);
  return <ul ref={ref}>{open ? <li>item</li> : "closed"}</ul>;
};
const stubborn = document.body.appendChild(document.createElement("button"));
stubborn.addEventListener("click", (event) => event.stopPropagation());
for (const capture of [false, true]) {
  await render(<Menu key={String(capture)} capture={capture} />);
  $("li").click();
  await settle();
  const inside = text();
  stubborn.click();
  await settle();
  console.log(capture ? "capture" : "bubble ", "| after inside:", inside, "| after outside:", text());
}
```

```text
bubble  | after inside: item | after outside: item
capture | after inside: item | after outside: closed
```

**Урок:** глобальне слухають глобально й у фазі занурення. А якщо вміє браузер — нехай робить він.

## Кілька способів зрозуміти

- **Консьєрж.** Листи несуть не в квартири, а йому; він дивиться на план будинку (волокна) й розносить.
- **Два дерева.** DOM доніс подію до кореня, далі вона йде **деревом React**.

## Передбачте

1. Два корені React один в одному. Внутрішній `stopPropagation`.

*Міркування:* зовнішній не отримає: його слухач вище.

2. `onClick` на `<MyButton onClick={…} />`, а компонент його не передав далі.

*Міркування:* нічого: пропс компонента — лише пропс.

3. Чи є сенс у `useCallback` для `onClick` на `<button>`?

*Міркування:* ні: слухача не перепідключають.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `onClick={save()}` | викликано в рендері | `onClick={save}` |
| `preventDefault` в `onWheel` | не діє | слухач із `passive: false` |
| `event.target` замість `currentTarget` | піктограма всередині кнопки | `currentTarget` |
| `stopPropagation` заради меню | ламає інших | `contains` на `document` |

## Шпаргалка

- Слухачі — на контейнері кореня.
- native нижче кореня → React capture/bubble → `document`. (Занурення React — ще раніше.)
- Портал: DOM там, події тут.
- Дискретна подія → фіксація до наступної.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому після `createRoot(document.body)` сторонній віджет із `stopPropagation` на `document` не заважає?

### Рівень 2. Прокрутіть у голові

**2.** Порядок?

```jsx
const log = [];
const App = () => <p onClickCapture={() => log.push("react capture")} onClick={() => log.push("react bubble")}><b>x</b></p>;
await render(<App />);
$("b").addEventListener("click", () => log.push("native"));
$("b").click();
console.log(log);
```

**3.** Скільки разів викличеться обробник?

```jsx
let calls = 0;
const App = () => <label onClick={() => calls++}>name <input type="checkbox" /></label>;
await render(<App />);
$("label").click();
console.log(calls);
```

### Рівень 3. Написати

**4.** Мініатюрна делегація: `delegate(root, "click", handlers)`, де `handlers` — `WeakMap` вузол → функція.

**5.** `useClickOutside(ref, handler)`, що не перепідписується на кожен рендер.

### Рівень 4. Глибше

**6.** До React 17 слухачі висіли на `document`. Чому перенесли на корінь?

### Відповіді

1. Його слухач вище кореня: React уже все зробив.

2. `["react capture", "native", "react bubble"]`. Занурення React відбувається на корені, коли подія йде **вниз**; до `b` вона доходить пізніше.

3. `2`. Двічі: клік по `label` браузер повторює на полі, і той спливає знову. React ні до чого.

4. Один з розв'язків:

   ```jsx
   const delegate = (root, type, handlers) =>
     root.addEventListener(type, (event) => {
       let stopped = false;
       const synthetic = { target: event.target, nativeEvent: event, stop: () => (stopped = true) };
       for (let node = event.target; node && node !== root && !stopped; node = node.parentNode) {
         handlers.get(node)?.({ ...synthetic, currentTarget: node });
       }
     });
   const root = document.createElement("div");
   root.innerHTML = "<ul><li><b>x</b></li></ul>";
   const [ul, li, b] = ["ul", "li", "b"].map((s) => root.querySelector(s));
   const log = [];
   const handlers = new WeakMap([
     [li, (event) => { log.push(`li from ${event.target.tagName}`); event.stop(); }],
     [ul, () => log.push("ul")],
   ]);
   delegate(root, "click", handlers);
   b.click();
   console.log(log);
   ```

   ```text
   ["li from B"]
   ```

5. Один з розв'язків:

   ```jsx
   const useClickOutside = (ref, handler) => {
     const onOutside = useEffectEvent(handler);
     useEffect(() => {
       const listen = (event) => {
         if (!ref.current?.contains(event.target)) onOutside(event);
       };
       document.addEventListener("pointerdown", listen, true);
       return () => document.removeEventListener("pointerdown", listen, true);
     }, [ref]);
   };
   const App = () => {
     const ref = useRef(null);
     const [count, setCount] = useState(0);
     useClickOutside(ref, () => setCount(count + 1));
     return <div ref={ref}><i>{count}</i></div>;
   };
   await render(<App />);
   const press = async (node) => {
     node.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
     await settle();
   };
   await press($("i"));
   await press(document.body);
   await press(document.body);
   console.log(text());
   ```

   ```text
   2
   ```

6. Щоб дві версії React чи React і стара бібліотека могли жити на одній сторінці. На `document` обидві отримували все й одночасно: `stopPropagation` в одній не спиняв іншої, а вкладеність не мала значення. Із коренем порядок збігається з DOM. Це зробило можливим поступове оновлення частинами.
