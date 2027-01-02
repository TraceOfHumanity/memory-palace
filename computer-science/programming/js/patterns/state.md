# State — патерн «поведінка залежить від стану»

Покупець двічі натиснув «Оплатити», і гроші списано двічі. Скасоване замовлення поїхало до клієнта. Форма показує водночас і помилку, і «успішно надіслано». У всіх трьох випадках код дозволив **стан, якого не буває**. State — про те, як описати стани так, щоб неможливе не можна було навіть записати.

Пов'язані нотатки: [strategy](strategy.md), [command](command.md), [[01 Функціональне мислення]] (варіанти), [Generator](../common/data-structures/Generator/Generator.md) (генератори як автомати), [[07 Функціональний стиль у проєкті]], [[Патерни — зміст]].

---

## 1. Що таке State

State — поведінковий патерн: об'єкт поводиться по-різному залежно від внутрішнього стану, а кожен стан описано **окремо** — що він дозволяє і куди з нього можна перейти.

За патерном стоїть стара точна ідея — **скінченний автомат**. У нього чотири складники: скінченний набір станів, початковий стан, набір подій і функція переходу «стан і подія → новий стан». Усе, що робить патерн State, — записує цю функцію кодом так, щоб її можна було прочитати.

Слово «стан» тут вужче за «усі дані об'єкта». Сума замовлення — дані. «Оплачено» — стан, бо від нього залежить, **які дії взагалі мають сенс**. Добра перевірка: якщо про значення кажуть «поки не …, не можна …», це стан.

## 2. Проблема: прапорці й перевірки всюди

```js
class Order {
  paid = false;
  shipped = false;
  cancelled = false;
  pay() { if (!this.paid && !this.cancelled) this.paid = true; }
  ship() { if (this.paid) this.shipped = true; }
  cancel() { if (!this.shipped) this.cancelled = true; }
}
const order = new Order();
order.pay();
order.cancel();
order.ship();
console.log({ ...order });
```

```text
{ paid: true, shipped: true, cancelled: true }
```

Скасоване замовлення відправлено: у `ship` забули одну перевірку. Три прапорці дають вісім поєднань, і кожен метод мусить пам'ятати всі.

Подивімося, скільки з восьми поєднань мають сенс. «Нове», «оплачене», «відправлене», «скасоване», «оплачене й скасоване» — п'ять. Решта три (відправлене без оплати, відправлене й скасоване двох видів) — брехня, яку тип дозволяє. Кожен новий прапорець **подвоює** число поєднань, а справжніх станів додає один-два. Тому розрив між «можна записати» і «буває» росте дуже швидко.

## 3. Класична форма: стан — об'єкт

```js
class OrderState {
  pay() { this.#refuse("pay"); }
  ship() { this.#refuse("ship"); }
  cancel() { this.#refuse("cancel"); }
  get name() { return this.constructor.name; }
  #refuse(action) { throw new Error(`cannot ${action} when ${this.name}`); }
}
class Created extends OrderState {
  pay() { return new Paid(); }
  cancel() { return new Cancelled(); }
}
class Paid extends OrderState {
  ship() { return new Shipped(); }
  cancel() { return new Cancelled({ refund: true }); }
}
class Shipped extends OrderState {}
class Cancelled extends OrderState {
  constructor({ refund = false } = {}) {
    super();
    this.refund = refund;
  }
}
class Order {
  #state = new Created();
  get status() { return this.#state.name; }
  pay() { this.#state = this.#state.pay(); }
  ship() { this.#state = this.#state.ship(); }
  cancel() { this.#state = this.#state.cancel(); }
}
const order = new Order();
order.pay();
order.cancel();
console.log(order.status);
try {
  order.ship();
} catch (e) {
  console.log(e.message);
}
```

```text
Cancelled
cannot ship when Cancelled
```

Заборонено все, чого не дозволено явно. Забути перевірку більше не можна: її немає де забути.

Механізм простий: `Order` не вирішує нічого, він передає виклик поточному об'єктові й кладе на його місце те, що повернули. «Змінити поведінку» означає замінити об'єкт у полі. Базовий клас відмовляє в усьому, а кожен стан перевизначає лише дозволене — це і є правило «заборонено, поки не дозволено».

Зверніть увагу на `refund`: скасоване до оплати й після неї — той самий стан із різними **даними**. Дані, що мають сенс лише в одному стані, живуть у ньому, а не в `Order` з приміткою «заповнено, якщо скасовано».

## 4. Форма JavaScript: таблиця переходів

Коли станам потрібні лише переходи, таблиця коротша й видна вся одразу:

```js
const transitions = {
  created: { pay: "paid", cancel: "cancelled" },
  paid: { ship: "shipped", cancel: "cancelled" },
  shipped: { deliver: "delivered" },
  delivered: {},
  cancelled: {},
};
const next = (state, event) => {
  const to = transitions[state][event];
  if (!to) throw new Error(`cannot ${event} when ${state}`);
  return to;
};
const allowed = (state) => Object.keys(transitions[state]);
console.log(["pay", "ship", "deliver"].reduce(next, "created"), allowed("paid"), allowed("cancelled"));
```

```text
delivered [ 'ship', 'cancel' ] []
```

`allowed` — подарунок: інтерфейс питає, які кнопки показати, замість дублювати правила.

Таблицю можна й **перевірити**: чи досяжний кожен стан і чи немає глухих кутів.

```js
const transitions = {
  created: { pay: "paid", cancel: "cancelled" },
  paid: { ship: "shipped" },
  shipped: {},
  cancelled: {},
  onHold: { resume: "paid" },
};
const reachable = (start) => {
  const seen = new Set([start]);
  for (const s of seen) Object.values(transitions[s]).forEach((t) => seen.add(t));
  return seen;
};
const all = new Set(Object.keys(transitions));
console.log(all.difference(reachable("created")));
console.log([...all].filter((s) => !Object.keys(transitions[s]).length));
```

```text
Set(1) { 'onHold' }
[ 'shipped', 'cancelled' ]
```

## 5. Дані, умови, дії

Справжній автомат має ще три речі: **дані** стану, **умову** переходу й **дію** при ньому. Хай перехід поверне нове значення і список дій, а виконає їх оболонка:

```js
const machine = {
  idle: { submit: (s, e) => [{ name: "sending", card: e.card, attempt: 1 }, ["charge"]] },
  sending: {
    ok: (s, e) => [{ name: "done", receipt: e.receipt }, ["showReceipt"]],
    fail: (s, e) =>
      s.attempt < 3
        ? [{ ...s, attempt: s.attempt + 1 }, ["charge"]]
        : [{ name: "failed", reason: e.reason }, []],
  },
  failed: { submit: (s, e) => machine.idle.submit(s, e) },
  done: {},
};
const step = (state, event) => machine[state.name][event.type]?.(state, event) ?? [state, []];
let state = { name: "idle" };
for (const e of [
  { type: "submit", card: "4242" },
  { type: "submit", card: "4242" },
  { type: "fail", reason: "net" },
  { type: "ok", receipt: "r1" },
]) {
  const [nextState, actions] = step(state, e);
  console.log(e.type, "→", nextState, actions);
  state = nextState;
}
```

```text
submit → { name: 'sending', card: '4242', attempt: 1 } [ 'charge' ]
submit → { name: 'sending', card: '4242', attempt: 1 } []
fail → { name: 'sending', card: '4242', attempt: 2 } [ 'charge' ]
ok → { name: 'done', receipt: 'r1' } [ 'showReceipt' ]
```

Друге натискання «Оплатити» нічого не зробило: у `sending` події `submit` просто немає. Подвійне списання зникло не через перевірку, а через форму.

**Зайва подія — помилка чи тиша?** На сервері зазвичай помилка (`409`). В інтерфейсі часто тиша: відповідь на вже закрите вікно — звична справа.

## 6. Події, що приходять невчасно

Найбільше помилок автомати виловлюють там, де є час. Запит пішов, користувач закрив вікно, відповідь повернулася. Форма пошуку: набрали `ca`, потім `cat`, а відповідь на `ca` прийшла **другою** і затерла правильну.

Автомат вирішує це без прапорців, якщо стан пам'ятає, **на що саме** він чекає:

```js
const reduce = (state, event) => {
  switch (event.type) {
    case "typed": return { name: "loading", id: event.id, query: event.query };
    case "loaded":
    case "failed":
      if (state.name !== "loading" || state.id !== event.id) return state;
      return event.type === "loaded"
        ? { name: "ready", query: state.query, items: event.items }
        : { name: "error", query: state.query, message: event.message };
    case "closed": return { name: "idle" };
    default: throw new Error(`unknown event ${event.type}`);
  }
};
const events = [
  { type: "typed", id: 1, query: "ca" },
  { type: "typed", id: 2, query: "cat" },
  { type: "loaded", id: 2, items: ["cat", "catalog"] },
  { type: "loaded", id: 1, items: ["car", "cat"] },
  { type: "closed" },
  { type: "failed", id: 2, message: "late" },
];
let state = { name: "idle" };
for (const e of events) {
  const before = state;
  state = reduce(state, e);
  console.log(e.type, e.id ?? "", "→", state.name, state === before ? "(ignored)" : "");
}
```

```text
typed 1 → loading 
typed 2 → loading 
loaded 2 → ready 
loaded 1 → ready (ignored)
closed  → idle 
failed 2 → idle (ignored)
```

Запізніла відповідь не підходить до стану, тож її відкинуто. Не «перевірили, чи не закрито», а **немає такого переходу**.

## 7. Вхід, вихід і перебування

Багато дій належать не переходу, а **станові**: поки триває `playing`, іде таймер; увійшли в `loading` — показали коло, вийшли — сховали. Якщо писати це в кожному переході, одного разу забудуть. Тому стани мають дії на вхід і вихід:

```js
const createMachine = (config, log) => {
  let name = config.initial;
  let leave = config.states[name].enter?.(log);
  return {
    get state() { return name; },
    send(event) {
      const to = config.states[name].on?.[event];
      if (!to) return false;
      leave?.();
      name = to;
      leave = config.states[name].enter?.(log);
      return true;
    },
  };
};
const log = [];
const player = createMachine({
  initial: "stopped",
  states: {
    stopped: { on: { play: "playing" } },
    playing: {
      enter: (out) => { out.push("timer on"); return () => out.push("timer off"); },
      on: { pause: "paused", stop: "stopped", end: "stopped" },
    },
    paused: { on: { play: "playing", stop: "stopped" } },
  },
}, log);
console.log(["play", "pause", "pause", "play", "end"].map((e) => player.send(e)), player.state);
console.log(log);
```

```text
[ true, true, false, true, true ] stopped
[ 'timer on', 'timer off', 'timer on', 'timer off' ]
```

`enter` повертає функцію прибирання — та сама угода, що в `useEffect` у React. Таймер зупиниться, **хоч би яким** шляхом вийшли з `playing`: паузою, зупинкою чи кінцем запису. Додасте новий вихід — прибирання вже там.

## 8. Коли станів стає забагато

Плоский автомат має ту саму хворобу, що й прапорці, тільки пізніше. Редактор: текст жирний чи ні, курсив чи ні, підкреслений чи ні — незалежно. Плоско це 2 · 2 · 2 = 8 станів і переходи між усіма. Діаграми станів (їх запропонував Девід Гарел 1987 року) додають два засоби.

**Паралельні області.** Кілька незалежних автоматів поряд; кожен отримує ту саму подію. Замість добутку станів — сума.

**Вкладені стани.** У стану є підстани, і подія, якої не знає підстан, піднімається до батьківського. «Вихід» описують один раз на рівні «увійшов», а не в кожному з десяти підстанів.

```js
const parallel = (machines) => ({
  initial: Object.fromEntries(Object.entries(machines).map(([k, m]) => [k, m.initial])),
  next: (state, event) =>
    Object.fromEntries(
      Object.entries(machines).map(([k, m]) => [k, m.on[state[k]]?.[event] ?? state[k]]),
    ),
});
const toggle = (event) => ({
  initial: "off",
  on: { off: { [event]: "on" }, on: { [event]: "off" } },
});
const style = parallel({ bold: toggle("B"), italic: toggle("I"), underline: toggle("U") });
console.log(["B", "I", "B", "U"].reduce(style.next, style.initial));

const tree = {
  signedOut: { on: { signIn: "signedIn.home" } },
  signedIn: {
    on: { signOut: "signedOut" },
    children: {
      home: { on: { open: "signedIn.profile" } },
      profile: { on: { back: "signedIn.home" } },
    },
  },
};
const next = (path, event) => {
  const [top, child] = path.split(".");
  return tree[top].children?.[child]?.on[event] ?? tree[top].on[event] ?? path;
};
const path = ["signedOut"];
for (const e of ["signIn", "open", "signOut"]) path.push(next(path.at(-1), e));
console.log(path.join(" → "));
```

```text
{ bold: 'off', italic: 'on', underline: 'on' }
signedOut → signedIn.home → signedIn.profile → signedOut
```

`signOut` працює з `profile`, хоча там його не записано: спитали батька. Коли до цього додаються таймери, історія й виклики сервісів, беруть готову бібліотеку (XState) — і разом із нею намальовану діаграму.

## 9. Стан у базі

Два запити одночасно читають `paid` і обидва відправляють. Перехід має бути **неподільним**:

`UPDATE orders SET status = 'shipped' WHERE id = 1 AND status = 'paid'`

Змінено нуль рядків — хтось встиг раніше. Перевірка в пам'яті цього не помітить.

Корисно мати й **журнал** переходів: окремий рядок «хто, коли, з якого в який». Поточний стан каже, де замовлення зараз, а журнал — як воно туди потрапило. Саме це питають, коли щось пішло не так.

## 10. Типи: неможливе не записати

У TypeScript стан описують об'єднанням варіантів із полем-міткою. Дані кожного варіанта — лише в ньому:

`order.ts`

```ts
type Order =
  | { name: "created"; sum: number }
  | { name: "paid"; sum: number; receipt: string }
  | { name: "cancelled"; refund: boolean };

const receiptOf = (order: Order) => order.receipt;

const label = (order: Order): string => {
  switch (order.name) {
    case "created": return `to pay: ${order.sum}`;
    case "paid": return `paid, ${order.receipt}`;
  }
};
```

Компілятор заперечує двічі: `Property 'receipt' does not exist on type …` — чек є не в кожного замовлення, і `Function lacks ending return statement …` — забули `cancelled`. Порівняйте з `{ paid: boolean; receipt?: string }`, де компілятор нічого не підкаже: оплачене без чека теж «правильне».

## 11. Коли досить простого, а коли треба більше

| Ситуація | Засіб |
|---|---|
| Два стани | `boolean` |
| Кілька станів, прості переходи | таблиця |
| У стану багато своєї поведінки | класи |
| Вкладені й паралельні стани, таймери | XState, діаграми станів |

## Ключовий приклад: форма, що надсилає дані

Форма може бути порожня, надсилати, показувати успіх або помилку. Після успіху її можна відкрити знову.

**Спосіб 1. Прапорці.**

```js
const form = { isLoading: false, isError: false, isSuccess: false };
const submit = () => { form.isLoading = true; };
const fail = () => { form.isLoading = false; form.isError = true; };
const succeed = () => { form.isLoading = false; form.isSuccess = true; };
submit(); fail(); submit(); succeed();
console.log(form);
```

```text
{ isLoading: false, isError: true, isSuccess: true }
```

Помилка й успіх разом: у `submit` забули скинути `isError`. Виправити можна, але наступний прапорець принесе наступне «забули».

**Спосіб 2. Одне поле й таблиця.**

```js
const table = {
  idle: { submit: "loading" },
  loading: { ok: "success", fail: "error" },
  error: { submit: "loading" },
  success: { reset: "idle" },
};
const send = (state, event) => table[state][event] ?? state;
console.log(
  ["submit", "submit", "fail", "submit", "ok"]
    .reduce((path, e) => [...path, send(path.at(-1), e)], ["idle"])
    .join(" → "),
);
```

```text
idle → loading → loading → error → loading → success
```

Суперечність неможлива: поле одне. Друге `submit` нічого не зробило. Але тексту помилки покласти нікуди.

**Спосіб 3. Варіанти з даними.**

```js
const on = {
  idle: { submit: (_, { data }) => ({ name: "loading", data }) },
  loading: {
    ok: (_, { id }) => ({ name: "success", id }),
    fail: (s, { message }) => ({ name: "error", message, data: s.data }),
  },
  error: { submit: (s) => ({ name: "loading", data: s.data }) },
  success: { reset: () => ({ name: "idle" }) },
};
const send = (state, event) => on[state.name][event.type]?.(state, event) ?? state;
const view = {
  idle: () => "[Send]",
  loading: () => "sending…",
  error: (s) => `${s.message} [Retry]`,
  success: (s) => `saved as #${s.id}`,
};
let state = { name: "idle" };
for (const e of [
  { type: "submit", data: "hi" },
  { type: "fail", message: "no network" },
  { type: "submit" },
  { type: "ok", id: 7 },
]) {
  state = send(state, e);
  console.log(view[state.name](state));
}
```

```text
sending…
no network [Retry]
sending…
saved as #7
```

Повтор пам'ятає введене, бо `data` переходить зі стану в стан. Кожен вигляд читає лише поля свого стану.

**Урок:** прапорці описують, **що колись сталося**, а стан — **де ми зараз**. Перейдіть на одне поле, щойно з'явився другий прапорець про те саме; дані додавайте до станів, яким вони належать.

## Кілька способів зрозуміти

- **Карта метро.** Станції — стани, лінії — переходи. Поза лінією не проїхати.
- **Настільна гра.** Правила кажуть, які ходи дозволено з цієї клітинки, а не перелічують усе заборонене.
- **Функція двох змінних.** `(стан, подія) → стан`; увесь автомат — таблиця її значень.
- **Згортка.** `events.reduce(next, initial)`: поточний стан — підсумок усіх подій. Тому журнал подій дозволяє відтворити все.
- **Strategy, що міняє себе сама.** Той самий прийом — об'єкт у полі, але заміну робить не зовнішній код, а сам перехід.

## Передбачте

**1.** У системі чотири незалежні перемикачі. Скільки станів у плоского автомата? А в чотирьох паралельних областях?

*Міркування:* 2⁴ = 16 проти 2 · 4 = 8 описаних станів. Кожен новий перемикач плоский автомат подвоює, а до областей додає два.

**2.** Сервер упав між «гроші списано» й «статус змінено на paid». Що покаже замовлення?

*Міркування:* `created`, хоча гроші пішли. Автомат у пам'яті тут не рятує. Потрібен проміжний стан `paying`, записаний **до** списання, і звірка таких замовлень із платіжним сервісом.

**3.** Таблиця переходів не має жодного переходу в `cancelled`. Це помилка?

*Міркування:* так, стан недосяжний. Його знайде перевірка досяжності з розділу про таблицю — запустіть її в тестах.

## Типові помилки

- **Порівнювати рядок стану по всьому коду**: `if (order.status === "paid" || order.status === "shipped")`. Питайте про дозвіл: `can(order, "refund")`.
- **Змінювати стан прямим присвоєнням** повз переходи: одна така стрічка скасовує всі гарантії.
- **Робити станом дані.** `price_0`, `price_100` — це число, а не стани.
- **Один автомат на дві незалежні речі** (оплата й доставка): стани перемножуються. Розділіть на два.
- **Дія всередині переходу**: перехід уже «відбувся» в пам'яті, а запит упав. Повертайте список дій, виконуйте окремо.
- **Мовчки ігнорувати все.** В інтерфейсі доречно, на сервері ховає помилки.

## Шпаргалка

- Стан один, з іменем, а не набір прапорців.
- Кожен стан знає лише свої події; решта заборонена.
- Таблицю можна показати, намалювати й перевірити.
- Дії при переході — список, який виконують окремо.
- У базі — умова в самому `UPDATE`.

| Складник | Запис |
|---|---|
| стан | `{ name, ...дані }` |
| перехід | `on[state.name][event.type]` |
| умова | `if` у переході, що повертає той самий стан |
| дія | список поруч із новим станом |
| прибирання | функція, яку повернув вхід |
| незалежні частини | паралельні автомати |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим `State` відрізняється від `Strategy`?

**2.** Скільки поєднань дають прапорці `open`, `locked`, `broken`? Скільки станів мають сенс у дверей?

**3.** Як інтерфейсу дізнатися, чи показувати «Скасувати»?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const t = { a: { go: "b" }, b: {} };
const next = (s, e) => t[s][e] ?? s;
console.log(next("a", "constructor") === Object, next("b", "go"));
```

**5.** Замовлення скасували, поки йшов запит на оплату. Відповідь «оплачено» прийшла після. Що робити?

**6.** Чому дії краще повертати списком, а не виконувати в переході?

### Рівень 3. Написати

**7.** Світлофор із часом у кожному стані.

**8.** Намалювати автомат діаграмою Mermaid з таблиці.

**9.** Запобіжник (circuit breaker): після трьох невдач не турбувати сервіс певний час.

### Відповіді

1. Стан змінюється сам, з подій, і знає наступні. Стратегію вибирають зовні, вони незалежні.

2. Вісім; сенс мають, скажімо, `open`, `closed`, `locked`, `broken`. Відчинені й замкнені водночас — нісенітниця.

3. Спитати автомат: `allowed(state).includes("cancel")`.

4. `true b` — у звичайного об'єкта є успадкований `constructor`. Події ззовні шукайте через `Object.hasOwn` або `Map`.

5. Стан `cancelled` має знати подію `paid`: запустити повернення коштів. Мовчки проігнорувати — загубити гроші клієнта.

6. Перехід лишається чистим: його перевіряють порівнянням, а історію подій можна програти без повторних листів.

7. Один з розв'язків:

   ```js
   const lights = {
     green: { ms: 30, next: "yellow" },
     yellow: { ms: 5, next: "red" },
     red: { ms: 25, next: "green" },
   };
   const at = (time, state = "green") => {
     let left = time % Object.values(lights).reduce((s, l) => s + l.ms, 0);
     while (left >= lights[state].ms) {
       left -= lights[state].ms;
       state = lights[state].next;
     }
     return { state, left: lights[state].ms - left };
   };
   console.log(at(0), at(31), at(59), at(60));
   ```

   ```text
   { state: 'green', left: 30 } { state: 'yellow', left: 4 } { state: 'red', left: 1 } { state: 'green', left: 30 }
   ```

8. Один з розв'язків:

   ```js
   const toMermaid = (table, start) =>
     [
       "stateDiagram-v2",
       `  [*] --> ${start}`,
       ...Object.entries(table).flatMap(([from, events]) =>
         Object.entries(events).map(([e, to]) => `  ${from} --> ${to}: ${e}`),
       ),
     ].join("\n");
   console.log(
     toMermaid(
       {
         created: { pay: "paid", cancel: "cancelled" },
         paid: { ship: "shipped" },
         shipped: {},
         cancelled: {},
       },
       "created",
     ),
   );
   ```

   ```text
   stateDiagram-v2
     [*] --> created
     created --> paid: pay
     created --> cancelled: cancel
     paid --> shipped: ship
   ```
   Документація, що не може застаріти.

9. Один з розв'язків:

   ```js
   const breaker = (task, { limit, coolMs, now }) => {
     let state = { name: "closed", failures: 0 };
     return async () => {
       if (state.name === "open") {
         if (now() < state.until) throw new Error("circuit open");
         state = { name: "half", failures: limit - 1 };
       }
       try {
         const value = await task();
         state = { name: "closed", failures: 0 };
         return value;
       } catch (e) {
         const failures = state.failures + 1;
         state =
           failures >= limit ? { name: "open", until: now() + coolMs } : { name: "closed", failures };
         throw e;
       }
     };
   };
   let time = 0;
   let healthy = false;
   let calls = 0;
   const get = breaker(
     async () => {
       calls++;
       if (!healthy) throw new Error("503");
       return "ok";
     },
     { limit: 3, coolMs: 100, now: () => time },
   );
   const log = [];
   for (let i = 0; i < 5; i++) log.push(await get().catch((e) => e.message));
   time = 150;
   healthy = true;
   log.push(await get());
   console.log(log, calls);
   ```

   ```text
   [ '503', '503', '503', 'circuit open', 'circuit open', 'ok' ] 4
   ```
   Два запити з п'яти до хворого сервісу не дійшли.
