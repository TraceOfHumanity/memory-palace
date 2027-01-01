# EventEmitter

Сервер каже «прийшов запит», потік — «є дані», процес — «мене просять завершитися». Майже все в Node говорить подіями, і говорить через один клас. Він простий, але має дві особливості, що кладуть сервери: подія `error` без слухача вбиває процес, а слухачі, яких не прибрали, з'їдають пам'ять.

Пов'язані нотатки: [патерн Observer](../../patterns/observer.md), [[01 Як влаштований Node]], [потоки](streams/01-streams-overview.md), [помилки](../../common/errors.md), [[04 Події]].

---

## 1. Основи

```js
import { EventEmitter } from "node:events";
const orders = new EventEmitter();
orders.on("created", (id, sum) => console.log("mail", id, sum));
orders.once("created", (id) => console.log("first order", id));
orders.prependListener("created", () => console.log("log"));
console.log(orders.emit("created", 1, 50));
console.log(orders.emit("created", 2, 70));
console.log(orders.emit("nobody"));
```

```text
log
mail 1 50
first order 1
true
log
mail 2 70
true
false
```

- `emit` викликає слухачів **синхронно**, по черзі додавання. Повернеться, коли скінчать усі.
- Результат `emit` — чи був хоч один слухач.
- `once` — раз. `off(name, f)` — прибрати ту саму функцію.
- Той самий слухач, доданий двічі, спрацює **двічі** (у DOM — ні).
- Ім'я — рядок або `Symbol`.

## 2. Чим відрізняється від DOM

| | `EventEmitter` | `EventTarget` |
|---|---|---|
| Дані | скільки завгодно аргументів | об'єкт `Event` |
| Спливання, скасування | немає | є |
| Помилка в слухачі | **летить до того, хто кликав `emit`** | повідомляється окремо |
| `error` без слухача | кидає | звичайна подія |

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
e.on("x", () => { throw new Error("broken listener"); });
e.on("x", () => console.log("never"));
try {
  e.emit("x");
} catch (error) {
  console.log(error.message);
}
```

```text
broken listener
```

Слухач, що впав, зупинив решту й повалив відправника. Не покладайтеся на чужих: ризиковане обгортайте.

## 3. Подія `error`

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
e.on("error", (error) => console.log("handled", error.message));
e.emit("error", new Error("one"));
const naked = new EventEmitter();
naked.emit("error", new Error("nobody listens"));
```

```text
handled one
Uncaught Error: nobody listens
```

Без слухача `emit("error")` **кидає**, і процес гине. Тому сокет, потік, сервер, дочірній процес без `.on("error", …)` — бомба: клієнт обірвав з'єднання, і сервер упав.

`try/catch` навколо `createReadStream(...)` не допоможе: подія прийде пізніше, коли блок уже скінчився.

`events.errorMonitor` дозволяє **підглянути** помилку для журналу, не вважаючись обробником.

## 4. Асинхронні слухачі

`emit` їх **не чекає**, а відхилений проміс стане `unhandledRejection` і завершить процес.

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter({ captureRejections: true });
e.on("error", (error) => console.log("caught", error.message));
e.on("save", async () => {
  await null;
  throw new Error("db is down");
});
e.emit("save");
console.log("emit returned");
```

```text
emit returned
caught db is down
```

`captureRejections` перенаправляє відмову в `error`. Якщо треба **дочекатися** слухачів, події — не той засіб. Викличте функції самі:

```js
const hooks = [async () => "a", async () => { throw new Error("b"); }];
const results = await Promise.allSettled(hooks.map((h) => h()));
console.log(results.map((r) => r.status));
```

```text
[ 'fulfilled', 'rejected' ]
```

## 5. Події й проміси

```js
import { EventEmitter, once, on } from "node:events";
const e = new EventEmitter();
setTimeout(() => e.emit("ready", 1, 2), 5);
console.log(await once(e, "ready"));
setTimeout(() => e.emit("error", new Error("failed")), 5);
console.log(await once(e, "ready").catch((error) => error.message));
const controller = new AbortController();
setTimeout(() => controller.abort(), 5);
console.log(await once(e, "ready", { signal: controller.signal }).catch((error) => error.name));
setTimeout(() => { for (const n of [1, 2, 3]) e.emit("item", n); }, 5);
for await (const [n] of on(e, "item")) {
  console.log(n);
  if (n === 3) break;
}
```

```text
[ 1, 2 ]
failed
AbortError
1
2
3
```

- `once(e, name)` — проміс із **масивом** аргументів; відхилиться, якщо раніше прийде `error`.
- `on(e, name)` — асинхронний обхід. Події, що прийшли, поки ви зайняті, **накопичуються** без межі.
- Підпишіться **до** дії, що спричинить подію: інакше `once` чекатиме вічно.

## 6. Витік слухачів

```js
import { EventEmitter } from "node:events";
const bus = new EventEmitter();
process.on("warning", (w) => console.log(w.name, w.count));
for (let i = 0; i < 11; i++) bus.on("tick", () => {});
await new Promise(setImmediate);
console.log(bus.listenerCount("tick"));
```

```text
MaxListenersExceededWarning 11
11
```

Понад десять слухачів однієї події — попередження, а не заборона. Майже завжди воно означає підписку в обробнику запиту без відписки: кожен запит додає слухача, а слухач тримає весь запит. Піднімати `setMaxListeners` варто, лише коли знаєте, чому їх багато.

```js
import { EventEmitter, once } from "node:events";
const bus = new EventEmitter();
const handle = async (id) => {
  const listener = () => {};
  bus.on("config", listener);
  try {
    await null;
    return id;
  } finally {
    bus.off("config", listener);
  }
};
await Promise.all([1, 2, 3].map(handle));
console.log(bus.listenerCount("config"));
```

```text
0
```

## 7. Свій клас: успадкувати чи вкласти

```js
import { EventEmitter } from "node:events";
class Cart {
  #events = new EventEmitter();
  #items = [];
  onChange(listener) {
    this.#events.on("change", listener);
    return () => this.#events.off("change", listener);
  }
  add(item) {
    this.#items.push(item);
    this.#events.emit("change", [...this.#items]);
  }
}
const cart = new Cart();
const off = cart.onChange((items) => console.log(items));
cart.add("tea");
off();
cart.add("ice");
```

```text
[ 'tea' ]
```

`class Cart extends EventEmitter` коротше, але тоді **будь-хто** ззовні може зробити `cart.emit("change")`. Вкладений об'єкт лишає це право класу, а повернута функція відписки не дає забути.

**Подавати подію одразу в конструкторі — марно:** ніхто ще не встиг підписатися. Відкладіть через `process.nextTick`.

## Ключовий приклад: після реєстрації надіслати лист, записати статистику, привітати

**Спосіб 1. Прямі виклики.** `await sendMail(); await track();` Видно порядок і помилки. Але реєстрація знає про всіх.

**Спосіб 2. Подія `registered`.** Реєстрація не знає про нікого. Та якщо лист не пішов, про це не дізнається і вона:

```js
import { EventEmitter } from "node:events";
const app = new EventEmitter({ captureRejections: true });
app.on("error", (e) => console.log("log:", e.message));
app.on("registered", async () => { throw new Error("smtp down"); });
app.on("registered", ({ name }) => console.log("stats", name));
const register = (name) => {
  app.emit("registered", { name });
  return "ok";
};
console.log(register("Ann"));
```

```text
stats Ann
ok
log: smtp down
```

**Спосіб 3. Черга або таблиця завдань.** Подію записано в базу разом із користувачем, окремий робітник надсилає й повторює. Переживе падіння процесу.

**Урок:** подія в пам'яті — для «цікаво, але не критично». Що мусить статися напевно, записують.

## Кілька способів зрозуміти

- **Гучномовець.** Оголосили — почули ті, хто в залі. Хто зайшов пізніше, не почує.
- **Масив функцій.** `emit` — це `for (const f of list) f(...args)`, і більше нічого.
- **Пожежна сигналізація.** `error` без слухача — сирена, на яку ніхто не вийшов, тож зачиняють усю будівлю.

## Передбачте

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
e.on("a", () => {
  console.log("1");
  e.on("a", () => console.log("added"));
});
e.emit("a");
console.log("---");
e.emit("a");
```

```text
1
---
1
added
```

*Міркування:* `emit` бере **знімок** списку, тож доданий під час виклику чекає наступного разу.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає слухача `error` | процес гине | завжди додавати |
| Чекати на `async`-слухача | `emit` не чекає | функції й `Promise.all` |
| Підписка в обробнику без `off` | витік | `finally`, `once`, `signal` |
| `off` з новою стрілкою | нічого | зберегти функцію |
| `emit` у конструкторі | ніхто не чує | `nextTick` |
| `setMaxListeners(0)` проти попередження | сховали витік | знайти причину |

## Шпаргалка

| Треба | Запис |
|---|---|
| Раз | `e.once(name, f)`, `await once(e, name)` |
| Обхід подій | `for await (const [x] of on(e, name))` |
| Скільки слухачів | `e.listenerCount(name)` |
| Прибрати всіх | `e.removeAllListeners(name)` |
| Відмови промісів у `error` | `{ captureRejections: true }` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
e.on("x", () => console.log("a"));
console.log("before");
e.emit("x");
console.log("after");
```

**2.** Скільки разів?

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
const f = () => console.log("f");
e.on("x", f);
e.on("x", f);
e.emit("x");
e.off("x", f);
console.log(e.listenerCount("x"));
```

**3.** Чому сервер упав, коли клієнт закрив ноутбук?

**4.** Чим `once(e, "x")` з `node:events` відрізняється від `e.once("x", f)`?

### Рівень 2. Розібратися

**5.** Що виведе код?

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
e.once("x", () => {
  console.log("once");
  e.emit("x");
});
e.emit("x");
```

**6.** Чому `this` у стрілці-слухачі — не емітер?

**7.** Програма чекає вічно: `server.listen(0); await doSomething(); await once(server, "listening")`. Чому?

**8.** Коли події гірші за прямий виклик?

### Рівень 3. Написати

**9.** Напишіть власний маленький емітер.

**10.** Емітер, де помилка одного слухача не заважає іншим.

**11.** Дочекатися однієї з двох подій.

**12.** Повторити останню подію новому слухачеві.

### Відповіді

1. Вивід:

   ```text
   before
   a
   after
   ```

   `emit` синхронний.

2. Вивід:

   ```text
   f
   f
   1
   ```

   Дублікати дозволені, а `off` прибирає по одному.

3. Сокет подав `error` (`ECONNRESET`), слухача не було. Для `node:http` є `clientError`, для власних сокетів — `socket.on("error", …)`.

4. Перше повертає проміс і відхиляється на `error`, друге викликає функцію.

5. `once` — `once` прибирає слухача **до** виклику, тож повторного входу немає.

6. `emit` викликає слухачів із `this === emitter`, але стрілка бере `this` з місця створення. Користуйтеся змінною.

7. Подія минула під час `doSomething`. Створіть проміс одразу: `const ready = once(server, "listening")`.

8. Коли важливі результат, порядок, помилка або прочитність: із `emit` не видно, хто відреагує.

9. Один з розв'язків:

   ```js
   class Emitter {
     #map = new Map();
     on(name, f) {
       this.#map.set(name, [...(this.#map.get(name) ?? []), f]);
       return () => this.#map.set(name, this.#map.get(name).filter((x) => x !== f));
     }
     emit(name, ...args) {
       const list = this.#map.get(name) ?? [];
       if (!list.length && name === "error") throw args[0];
       for (const f of list) f(...args);
       return list.length > 0;
     }
   }
   const e = new Emitter();
   const off = e.on("x", (n) => console.log(n));
   console.log(e.emit("x", 1), (off(), e.emit("x", 2)));
   ```

   ```text
   1
   true false
   ```
   Новий масив на кожну зміну й дає «знімок» під час `emit`.

10. Один з розв'язків:

   ```js
   import { EventEmitter } from "node:events";
   const emitSafe = (emitter, name, ...args) => {
     const errors = [];
     for (const f of emitter.rawListeners(name)) {
       try {
         f.apply(emitter, args);
       } catch (error) {
         errors.push(error);
       }
     }
     return errors;
   };
   const e = new EventEmitter();
   e.on("x", () => { throw new Error("bad"); });
   e.on("x", () => console.log("still works"));
   console.log(emitSafe(e, "x").map((x) => x.message));
   ```

   ```text
   still works
   [ 'bad' ]
   ```

11. Один з розв'язків:

   ```js
   import { EventEmitter, once } from "node:events";
   const first = async (emitter, names) => {
     const controller = new AbortController();
     try {
       return await Promise.race(names.map((n) => once(emitter, n, { signal: controller.signal }).then((args) => [n, ...args])));
     } finally {
       controller.abort();
     }
   };
   const e = new EventEmitter();
   setTimeout(() => e.emit("done", 5), 5);
   console.log(await first(e, ["done", "cancel"]), e.listenerCount("cancel"));
   ```

   ```text
   [ 'done', 5 ] 0
   ```
   `abort` прибирає слухача, який не дочекався.

12. Один з розв'язків:

   ```js
   import { EventEmitter } from "node:events";
   class Sticky extends EventEmitter {
     #last = new Map();
     emit(name, ...args) {
       this.#last.set(name, args);
       return super.emit(name, ...args);
     }
     subscribe(name, f) {
       if (this.#last.has(name)) f(...this.#last.get(name));
       return this.on(name, f);
     }
   }
   const s = new Sticky();
   s.emit("config", "v1");
   s.subscribe("config", (v) => console.log(v));
   s.emit("config", "v2");
   ```

   ```text
   v1
   v2
   ```
