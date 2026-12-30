# Adapter — патерн «перехідник»

## 1. Що таке Adapter

Adapter — структурний патерн: обгортка, що перетворює **чужу** форму виклику на ту, якої чекає ваш код. Сама роботи не робить, лише перекладає.

Коли корисно: бібліотека чи сервіс говорять «не вашою мовою»; є кілька постачальників однієї послуги; стару частину замінюють поступово.

Пов'язані нотатки: [facade](facade.md), [decorator](decorator.md), [proxy](proxy.md), [dependency injection](dependency-injection.md), [[03 Option і Result]], [[Патерни — зміст]].

## 2. Проблема: чужа форма розповзається

Платіжний сервіс приймає копійки, повертає `snake_case` і код помилки числом. Якщо викликати його напряму з двадцяти місць, то всі двадцять знають про копійки. Новий постачальник — двадцять змін, і десь гроші помножать на 100 двічі.

## 3. Спершу своя угода, тоді перехідник

```js
const stripeLike = { createCharge: async ({ amount_minor, currency_code }) => ({ charge_id: "ch_1", amount_minor, currency_code, state: "succeeded" }) };
const payLike = { pay: (sum, cur, done) => done(null, { ref: 77, ok: 1 }) };

const viaStripe = (client) => ({
  async charge({ amount, currency }) {
    const r = await client.createCharge({ amount_minor: Math.round(amount * 100), currency_code: currency.toLowerCase() });
    return { id: r.charge_id, paid: r.state === "succeeded" };
  },
});
const viaPay = (client) => ({
  charge: ({ amount, currency }) => new Promise((resolve, reject) => {
    client.pay(amount.toFixed(2), currency, (e, r) => (e ? reject(e) : resolve({ id: String(r.ref), paid: r.ok === 1 })));
  }),
});
for (const payments of [viaStripe(stripeLike), viaPay(payLike)]) {
  console.log(await payments.charge({ amount: 19.99, currency: "UAH" }));
}
```

```text
{ id: 'ch_1', paid: true }
{ id: '77', paid: true }
```

Угоду `charge({ amount, currency }) → { id, paid }` диктує **ваш** застосунок, а не перший постачальник. Інакше другий доведеться прикидати під перший.

Перекладати треба чотири речі: **назви**, **одиниці** (копійки, секунди), **спосіб** (колбек, проміс, події) і **помилки**.

## 4. Помилки теж перекладають

```js
class PaymentDeclined extends Error {
  name = "PaymentDeclined";
}
const codes = { 402: "card declined", 51: "insufficient funds" };
const adapt = (client) => ({
  async charge(order) {
    try {
      return await client.send(order);
    } catch (e) {
      if (Object.hasOwn(codes, e.code)) throw new PaymentDeclined(codes[e.code], { cause: e });
      throw new Error("payment provider failed", { cause: e });
    }
  },
});
const failing = (code) => ({ send: async () => { throw Object.assign(new Error("raw"), { code }); } });
for (const code of [51, 500]) {
  await adapt(failing(code)).charge({}).catch((e) => console.log(e.name, "|", e.message, "|", e.cause.code));
}
```

```text
PaymentDeclined | insufficient funds | 51
Error | payment provider failed | 500
```

Якщо назовні вилітає `AxiosError`, ваш код знов залежить від чужої бібліотеки, просто непомітно.

## 5. Перехідники в самій мові

| З чого | На що | Засіб |
|---|---|---|
| колбек | проміс | `util.promisify` |
| потік Node | потік Web | `Readable.toWeb`, `fromWeb` |
| події | асинхронний цикл | `events.on` |
| псевдомасив, ітератор | масив | `Array.from` |
| будь-що | для `for…of` | `[Symbol.iterator]` |

Останній — найвиразніший: додати метод, і чужа структура працює з `...`, `for…of`, `Array.from`, `new Set`:

```js
const node = (value, next = null) => ({ value, next });
const legacyList = { head: node(1, node(2, node(3))) };
const iterable = (list) => ({
  *[Symbol.iterator]() {
    for (let n = list.head; n; n = n.next) yield n.value;
  },
});
console.log([...iterable(legacyList)], Math.max(...iterable(legacyList)));
```

```text
[ 1, 2, 3 ] 3
```

## 6. Перехідник на межі даних

Відповідь сервера — теж чужа форма. Один перехід на вході:

```js
const toUser = (raw) => ({
  id: String(raw.user_id),
  name: [raw.first_name, raw.last_name].filter(Boolean).join(" "),
  createdAt: new Date(raw.created_ts * 1000),
  active: raw.status === "A",
});
console.log(toUser({ user_id: 5, first_name: "Ann", last_name: null, created_ts: 0, status: "A" }));
```

```text
{
  id: '5',
  name: 'Ann',
  createdAt: 1970-01-01T00:00:00.000Z,
  active: true
}
```

Сервер перейменував поле — міняєте один рядок. У великих системах це звуть **антикорупційним шаром**.

## 7. Adapter і схожі

| Патерн | Виклик | Навіщо |
|---|---|---|
| **Adapter** | **інший** | сумісність |
| [Decorator](decorator.md) | той самий | додати поведінку |
| [Proxy](proxy.md) | той самий | контролювати доступ |
| [Facade](facade.md) | новий, простіший | сховати багато частин |

**Не треба**, коли бібліотека вже дає зручну форму й змінювати її не збираються. Обгортка `get = (url) => axios.get(url)` нічого не перекладає, а лише ховає документацію.

## Підсумок

- Угоду диктує ваш код; постачальників підганяють під неї.
- Перекладайте назви, одиниці, спосіб виклику й помилки.
- Чужі типи й винятки не мають просочуватися.
- У тестах — справжній перехідник проти записаних відповідей, а решта коду — проти простої підробки за своєю угодою.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи робить перехідник якусь роботу?

**2.** Хто визначає форму угоди?

**3.** Чому `setTimeout` незручний для `await` і чим його адаптовано?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
console.log(["10", "10", "10"].map(parseInt));
console.log(["10", "10", "10"].map((s) => parseInt(s, 10)));
```

**5.** Перехідник до сховища має метод `getRawClient()`. Чим це погано?

**6.** Чому `Math.round(amount * 100)`, а не просто `amount * 100`?

```js
console.log(19.99 * 100, Math.round(19.99 * 100));
```

**7.** Два постачальники: один уміє часткове повернення, інший — ні. Як записати в угоді?

### Рівень 3. Написати

**8.** Перетворити функцію з колбеком на проміс без `promisify`.

**9.** Одна угода сховища для `Map` і для «localStorage».

**10.** Події → асинхронний ітератор із чергою.

### Відповіді

1. Лише перекладає. Якщо з'явилися правила (знижки, повтори), їх місце — поза ним.

2. Код, який користується: лише те, що йому справді потрібно.

3. Він приймає колбек. `node:timers/promises` дає `setTimeout(ms)`, що повертає проміс.

4. Вивід:

   ```text
   [ 10, NaN, 2 ]
   [ 10, 10, 10 ]
   ```

   `map` передає ще й індекс, а `parseInt` приймає його за основу. Стрілка — крихітний перехідник між двома формами виклику.

5. Діра: хтось візьме справжній клієнт, і замінити постачальника знов не вийде.

6. `1998.9999999999998 1999` — дробові числа неточні. Ще краще тримати гроші цілими копійками всюди.

7. Чесно: `supports: { partialRefund: false }` або окрема угода. Метод, що кидає «не підтримується», — пастка для того, хто викликає.

8. Один з розв'язків:

   ```js
   const promisify = (f) => (...args) => new Promise((resolve, reject) => f(...args, (e, v) => (e ? reject(e) : resolve(v))));
   const divide = (a, b, done) => (b ? done(null, a / b) : done(new Error("zero")));
   const p = promisify(divide);
   console.log(await p(6, 3), await p(1, 0).catch((e) => e.message));
   ```

   ```text
   2 zero
   ```

9. Один з розв'язків:

   ```js
   const memory = (map = new Map()) => ({
     get: async (k) => structuredClone(map.get(k)),
     set: async (k, v) => void map.set(k, structuredClone(v)),
   });
   const web = (storage) => ({
     get: async (k) => {
       const s = storage.getItem(k);
       return s === null ? undefined : JSON.parse(s);
     },
     set: async (k, v) => storage.setItem(k, JSON.stringify(v)),
   });
   const fakeStorage = () => {
     const d = {};
     return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); } };
   };
   const contract = async (store) => {
     const value = { a: [1] };
     await store.set("k", value);
     value.a.push(2);
     return [await store.get("k"), await store.get("none")];
   };
   console.log(await contract(memory()), await contract(web(fakeStorage())));
   ```

   ```text
   [ { a: [ 1 ] }, undefined ] [ { a: [ 1 ] }, undefined ]
   ```
   Без `structuredClone` перша реалізація віддала б змінений об'єкт, а друга — ні: угода включає й поведінку.

10. Один з розв'язків:

   ```js
   import { EventEmitter } from "node:events";
   const stream = (emitter, name, end) => {
     const queue = [];
     let wake = null;
     let ended = false;
     const push = (v) => { queue.push(v); wake?.(); };
     const finish = () => { ended = true; wake?.(); };
     emitter.on(name, push);
     emitter.once(end, finish);
     return (async function* () {
       try {
         while (true) {
           while (queue.length) yield queue.shift();
           if (ended) return;
           await new Promise((r) => { wake = r; });
           wake = null;
         }
       } finally {
         emitter.off(name, push);
         emitter.off(end, finish);
       }
     })();
   };
   const e = new EventEmitter();
   const items = stream(e, "data", "end");
   e.emit("data", 1);
   setTimeout(() => { e.emit("data", 2); e.emit("end"); }, 5);
   console.log(await Array.fromAsync(items), e.listenerCount("data"));
   ```

   ```text
   [ 1, 2 ] 0
   ```
   Підписка почалася одразу, тож першу подію не загублено.
