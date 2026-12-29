# Портали, `<Activity>`, `<ViewTransition>`: поза звичайним деревом

Діалог має лежати над усім, хоча народився глибоко в картці. Вкладка має зникнути з очей, але не забути введеного. Картка має плавно перетекти у сторінку. Три вбудовані засоби для випадків, коли «є в дереві — видно на екрані» замало.

Пов'язані нотатки: [04-rendering.md](04-rendering.md), [12-useTransition.md](hooks/12-useTransition.md), [06-useLayoutEffect.md](hooks/06-useLayoutEffect.md).

## 1. Портал: намалювати в іншому місці

```jsx
const Theme = createContext("light");
const Tip = ({ children }) =>
  createPortal(<aside className={useContext(Theme)}>{children}</aside>, document.body);
await render(
  <Theme value="dark">
    <div style={{ overflow: "hidden" }}>
      card <Tip>hint</Tip>
    </div>
  </Theme>,
);
const tip = document.querySelector("aside");
console.log("parent in the DOM:", tip.parentElement.localName, "| context:", tip.className);
console.log(html());
```

```text
parent in the DOM: body | context: dark
<div style="overflow: hidden;">card </div>
```

Вузол — у `body`, а в **дереві React** він лишився на місці: контекст видно, події спливають до компонентів-батьків, помилки — до їхніх меж.

Навіщо: батько з `overflow: hidden`, `transform` чи власним `z-index` обрізає або накриває вміст. Портал виводить із нього.

## 2. Спершу — засоби браузера

Для діалогів і підказок портал часто вже не потрібен: є **верхній шар**, над усім, без `z-index`.

```jsx
const Dialog = ({ isOpen, onClose, children }) => {
  const dialog = useRef(null);
  useEffect(() => {
    if (!isOpen) return;
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, [isOpen]);
  return (
    <dialog ref={dialog} onCancel={(event) => (event.preventDefault(), onClose())}>
      {children}
    </dialog>
  );
};
const App = () => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>open</button>
      <Dialog isOpen={isOpen} onClose={() => setIsOpen(false)}>
        <button onClick={() => setIsOpen(false)}>ok</button>
      </Dialog>
    </>
  );
};
await render(<App />);
$("button").focus();
await click("open");
console.log("open:", $("dialog").open, "| focus:", document.activeElement.textContent);
await click("ok");
console.log("open:", $("dialog").open, "| focus:", document.activeElement.textContent);
```

```text
open: true | focus: ok
open: false | focus: open
```

`showModal()` дає безкоштовно: пастку фокуса, `Escape`, недоступність решти сторінки, повернення фокуса. Для меню й підказок — атрибут `popover`.

## 3. `<Activity>`: сховати, а не знищити

```jsx
const Notes = () => {
  useEffect(() => {
    console.log("  effect on");
    return () => console.log("  effect off");
  }, []);
  return <textarea />;
};
const Tabs = ({ tab }) => (
  <Activity mode={tab === "notes" ? "visible" : "hidden"}>
    <Notes />
  </Activity>
);
await render(<Tabs tab="notes" />);
await type("draft");
console.log("hide");
await render(<Tabs tab="other" />);
await sleep(60);
console.log("display:", $("textarea").style.display);
console.log("show");
await render(<Tabs tab="notes" />);
await sleep(60);
console.log("text:", $("textarea").value);
```

```text
  effect on
hide
  effect off
display: none
show
  effect on
text: draft
```

| | `{on && <X />}` | `hidden` / CSS | `<Activity>` |
|---|---|---|---|
| стан і DOM | зникають | лишаються | лишаються |
| ефекти, поки сховано | немає | **працюють** | вимкнені |
| рендер, поки сховано | немає | звичайний | з найнижчим пріоритетом |

Два вжитки: **повернутися туди, де був** (вкладки, «назад») і **підготувати наперед** ймовірну наступну сторінку.

Стережіться того, що живе в самому DOM: сховане `<video>` грає далі — зупиніть його в прибиранні ефекту.

## 4. `<ViewTransition>`: зміна стає рухом

Браузер уміє зняти «до» й «після» і плавно перетекти між ними (View Transitions API). React вмикає це сам, якщо зміна сталася в **переході** (`startTransition`, `Suspense`, `useDeferredValue`):

```jsx
const Page = ({ id }) => (
  <ViewTransition>{id ? <Details id={id} /> : <List />}</ViewTransition>
);
startTransition(() => setId(7));
```

Чотири приводи: **enter** — з'явився, **exit** — зник, **update** — змінився всередині, **share** — той самий `name` зник тут і з'явився там.

```jsx
const events = [];
const Card = ({ name }) => (
  <ViewTransition
    name={name}
    onEnter={() => events.push(`enter ${name}`)}
    onExit={() => events.push(`exit ${name}`)}
    onShare={() => events.push(`share ${name}`)}
  >
    <p>{name}</p>
  </ViewTransition>
);
const App = () => {
  const [view, setView] = useState("list");
  return (
    <>
      <button onClick={() => startTransition(() => setView("page"))}>animate</button>
      <button onClick={() => setView("list")}>jump</button>
      {view === "list" ? <Card key="small" name="tea" /> : <Card key="big" name="tea" />}
      {view === "page" && <Card name="extra" />}
    </>
  );
};
await render(<App />);
await click("animate");
await sleep(700);
console.log(events);
events.length = 0;
await click("jump");
await sleep(500);
console.log("urgent update:", events);
```

```text
["share tea", "enter extra"]
urgent update: []
```

Звичайний `setState` не анімується: клік по прапорцю не повинен чекати.

Вигляд — у CSS, через клас:

```jsx
<ViewTransition enter="slide-up" exit="fade" default="none">
```

```css
::view-transition-new(.slide-up) { animation: slide-up 200ms ease-out; }
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*) { animation-duration: 0s; }
}
```

- `name` має бути **унікальним** на сторінці: `` name={`photo-${id}`} ``.
- `<ViewTransition>` ставлять **безпосередньо над** елементом, що з'являється, — не всередині обгортки `<div>`.
- Браузер не вміє — зміна відбудеться просто без руху.
- Напрям (уперед чи назад) передають через `addTransitionType("back")` усередині переходу.

## 5. `ref` на фрагмент

Потрібно стежити за кількома вузлами, не додаючи обгортки:

```jsx
const Group = ({ children }) => {
  const group = useRef(null);
  useEffect(() => {
    const listen = (event) => console.log("clicked", event.target.textContent);
    const node = group.current;
    node.addEventListener("click", listen);
    return () => node.removeEventListener("click", listen);
  }, []);
  return (
    <>
      <Fragment ref={group}>{children}</Fragment>
      <button onClick={() => group.current.focus()}>focus group</button>
    </>
  );
};
await render(
  <Group>
    <button>a</button>
    <button>b</button>
  </Group>,
);
await click("b");
await click("focus group");
console.log(
  "focused:",
  document.activeElement.textContent,
  "| wrappers:",
  document.querySelectorAll("main div").length,
);
```

```text
clicked b
focused: a | wrappers: 0
```

Об'єкт у `group.current` уміє `focus`, `addEventListener`, `observeUsing`, `getClientRects` — над усіма вузлами верхнього рівня.

## 6. Анімація без React

Більшість рухів React узагалі не потребує: `transition` і `@starting-style` у CSS, `animate()` на вузлі. Рух, що триває щокадру (перетягування, прокрутка), ведіть повз стан: `ref` і `style.transform`, а в стан — лише кінцеве положення. Для складних — бібліотека Motion.

## Кілька способів зрозуміти

**1. Портал — як вікно в іншу кімнату.** Говорите звідси, чути там; рахунок усе одно приходить за вашою адресою.

**2. `<Activity>` — як розкладачка за шафою.** Її не викинули: сховали, скатертину згорнули (ефекти), а подушка лежить, як лежала (стан).

**3. `<ViewTransition>` — як монтаж.** Два нерухомі кадри, а рух між ними домальовує браузер.

### Ключовий приклад: вкладки з чернеткою — трьома способами

```jsx
let ticks = 0;
const Editor = () => {
  useEffect(() => {
    const id = setInterval(() => ticks++, 10);
    return () => clearInterval(id);
  }, []);
  return <textarea />;
};
const check = async (name, view) => {
  await render(<div key={name}>{view(true)}</div>);
  await type("draft");
  await render(<div key={name}>{view(false)}</div>);
  await sleep(60);
  ticks = 0;
  await sleep(200);
  const busy = ticks > 0;
  await render(<div key={name}>{view(true)}</div>);
  console.log(name.padEnd(9), "works while hidden:", busy, "| draft:", JSON.stringify($("textarea").value));
};
await check("condition", (on) => on && <Editor />);
await check("css", (on) => (
  <section hidden={!on}>
    <Editor />
  </section>
));
await check("activity", (on) => (
  <Activity mode={on ? "visible" : "hidden"}>
    <Editor />
  </Activity>
));
```

```text
condition works while hidden: false | draft: ""
css       works while hidden: true | draft: "draft"
activity  works while hidden: false | draft: "draft"
```

- **Умова** — чернетка зникла.
- **CSS** — чернетка ціла, але схований редактор далі працює: таймери, підписки, запити.
- **`<Activity>`** ✓ — чернетка ціла, робота спинена.

**Урок:** «не видно» і «немає» — різні речі. Оберіть свідомо: дешевше знищити, якщо пам'ятати нічого.

### Передбачте

1. Клік у порталі: чи почує обробник батька в React? 2. `setState` без переходу й `<ViewTransition>`. 3. Чи запуститься ефект у компоненті, що від початку `hidden`?

*Міркування:* 1 — так. 2 — без анімації. 3 — ні, аж поки не стане видимим.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `z-index: 99999` | наступний візьме більше | `<dialog>`, `popover`, портал |
| діалог із `<div>` | немає фокуса й `Escape` | `<dialog>` |
| клік у порталі закриває батька | спливання деревом React | перевірити `target` або `stopPropagation` |
| `<Activity>` для всього | пам'ять | лише куди повернуться |
| однакові `name` | помилка анімації | унікальні з `id` |
| `<ViewTransition>` під `<div>` | немає enter і exit | над елементом |

## Шпаргалка

```jsx
createPortal(<X />, document.body)          інше місце в DOM, те саме в React
<Activity mode={on ? "visible" : "hidden"}>  стан живе, ефекти сплять
<ViewTransition name={id} enter="…" exit="…"> + startTransition(() => set…)
<Fragment ref={group}>                       спільний ref без обгортки
діалог → <dialog>.showModal();   підказка, меню → popover
```

## Задачі для закріплення

### Рівень 1

**1.** Чи зникне вміст порталу разом із компонентом?

```jsx
const P = () => createPortal(<b id="x">hi</b>, document.body);
await render(<P />);
const a = !!document.querySelector("#x");
await render(null);
console.log(a, !!document.querySelector("#x"));
```

**2.** Клік у діалозі-порталі закриває картку. Полагодьте.

```jsx
const l = [];
const A = () => (
  <div
    onClick={(e) => {
      if (e.currentTarget.contains(e.target)) l.push("card");
    }}
  >
    {createPortal(<button id="in">x</button>, document.body)}
    <i>card</i>
  </div>
);
await render(<A />);
document.querySelector("#in").click();
$("i").click();
console.log(l);
```

**3.** Скільки ефектів запустить схований від початку?

```jsx
let n = 0;
const E = () => {
  useEffect(() => {
    n++;
  }, []);
  return <p>x</p>;
};
await render(
  <Activity mode="hidden">
    <E />
  </Activity>,
);
await sleep(80);
const a = n,
  b = !!$("p");
await render(
  <Activity mode="visible">
    <E />
  </Activity>,
);
console.log(a, b, n);
```

**4.** Діалог, портал, `popover` чи нічого: підтвердження видалення; підказка до іконки; сповіщення в кутку; розгорнутий рядок таблиці?

### Рівень 2

**5.** Відео, що стихає, коли вкладку сховано.

```jsx
const l = [];
const V = () => {
  const v = useRef(null);
  useLayoutEffect(() => {
    const n = v.current;
    n.pause = () => l.push("pause");
    return () => n.pause();
  }, []);
  return <video ref={v} />;
};
await render(
  <Activity mode="visible">
    <V />
  </Activity>,
);
await render(
  <Activity mode="hidden">
    <V />
  </Activity>,
);
await sleep(60);
console.log(l);
```

**6.** Сповіщення: черга в порталі.

```jsx
let push;
const Toasts = () => {
  const [l, set] = useState([]);
  push = (t) => set((o) => [...o, t]);
  return createPortal(
    <ul id="t">
      {l.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>,
    document.body,
  );
};
await render(<Toasts />);
push("saved");
push("sent");
await settle();
console.log(document.querySelector("#t").children.length);
```

**7.** Чому список, що сортується, плавно їде, якщо кожен рядок обгорнути у `<ViewTransition key={id}>`?

### Рівень 3

**8.** Чи варто тримати всі відвідані сторінки в `<Activity>`?

**9.** Користувач увімкнув «менше руху». Що зробити?

**10.** Чому підказку до кнопки краще позиціювати в CSS, а не рахувати в ефекті?

### Відповіді

1. `true false`

2. `["card"]`

3. `0 true 1`

   DOM уже готовий, ефекти чекають на появу.

4. `<dialog>`; `popover`; портал або `popover`; нічого особливого — звичайна розмітка.

5. `["pause"]`

6. `2`

7. Кожен рядок отримує власну назву: браузер знає його місце «до» й «після» і веде від одного до другого. Потрібні лише сталі ключі й `startTransition`.

8. Ні: пам'ять і застарілі дані. Дві-три останні — досить для «назад», решту можна відтворити з кешу запитів.

9. У CSS під `prefers-reduced-motion: reduce` скоротити або прибрати анімації. Зміст зміни мусить бути зрозумілим і без руху.

10. CSS Anchor Positioning робить це без вимірювання й зайвого рендеру та саме стежить за прокруткою. Вимір у [`useLayoutEffect`](hooks/06-useLayoutEffect.md) — запасний шлях.
