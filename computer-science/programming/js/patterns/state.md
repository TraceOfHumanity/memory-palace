# State — патерн «поведінка залежить від стану»

## 1. Що таке State

State — поведінковий патерн: об'єкт поводиться по-різному залежно від внутрішнього стану, а кожен стан описано **окремо** — що він дозволяє і куди з нього можна перейти.

Коли корисно: замовлення, оплата, плеєр, з'єднання, майстер із кроками — усе, про що кажуть «поки не оплачено, не можна…».

Пов'язані нотатки: [strategy](strategy.md), [[01 Функціональне мислення]] (варіанти), [Generator](../common/data-structures/Generator/Generator.md) (генератори як автомати), [[Патерни — зміст]].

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
const transitions = { created: { pay: "paid", cancel: "cancelled" }, paid: { ship: "shipped" }, shipped: {}, cancelled: {}, onHold: { resume: "paid" } };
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
    fail: (s, e) => (s.attempt < 3 ? [{ ...s, attempt: s.attempt + 1 }, ["charge"]] : [{ name: "failed", reason: e.reason }, []]),
  },
  failed: { submit: (s, e) => machine.idle.submit(s, e) },
  done: {},
};
const step = (state, event) => machine[state.name][event.type]?.(state, event) ?? [state, []];
let state = { name: "idle" };
for (const e of [{ type: "submit", card: "4242" }, { type: "submit", card: "4242" }, { type: "fail", reason: "net" }, { type: "ok", receipt: "r1" }]) {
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

## 6. Стан у базі

Два запити одночасно читають `paid` і обидва відправляють. Перехід має бути **неподільним**:

`UPDATE orders SET status = 'shipped' WHERE id = 1 AND status = 'paid'`

Змінено нуль рядків — хтось встиг раніше. Перевірка в пам'яті цього не помітить.

## 7. Коли досить простого, а коли треба більше

| Ситуація | Засіб |
|---|---|
| Два стани | `boolean` |
| Кілька станів, прості переходи | таблиця |
| У стану багато своєї поведінки | класи |
| Вкладені й паралельні стани, таймери | XState, діаграми станів |

## Підсумок

- Стан один, з іменем, а не набір прапорців.
- Кожен стан знає лише свої події; решта заборонена.
- Таблицю можна показати, намалювати й перевірити.
- Дії при переході — список, який виконують окремо.
- У базі — умова в самому `UPDATE`.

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
   const lights = { green: { ms: 30, next: "yellow" }, yellow: { ms: 5, next: "red" }, red: { ms: 25, next: "green" } };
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
   const toMermaid = (table, start) => ["stateDiagram-v2", `  [*] --> ${start}`, ...Object.entries(table).flatMap(([from, events]) => Object.entries(events).map(([e, to]) => `  ${from} --> ${to}: ${e}`))].join("\n");
   console.log(toMermaid({ created: { pay: "paid", cancel: "cancelled" }, paid: { ship: "shipped" }, shipped: {}, cancelled: {} }, "created"));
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
         state = failures >= limit ? { name: "open", until: now() + coolMs } : { name: "closed", failures };
         throw e;
       }
     };
   };
   let time = 0;
   let healthy = false;
   let calls = 0;
   const get = breaker(async () => { calls++; if (!healthy) throw new Error("503"); return "ok"; }, { limit: 3, coolMs: 100, now: () => time });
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
