# WeakSet — множина позначок на об'єктах

`WeakSet` — множина об'єктів (і незареєстрованих символів), яка тримає свої елементи **слабко**: перебування в множині не заважає збирачу сміття видалити об'єкт. Відповідає лише на одне питання — «чи позначено цей об'єкт?» — і тому служить **позначкою**: «вже оброблено», «створено нашим класом», «зараз у процесі обходу», «заблоковано». Усе, що стосується `WeakMap` (ефемерони, недетермінованість GC, заборона ітерації), справедливо й тут — `WeakSet` фактично є `WeakMap` без значень.

Пов'язані нотатки: [WeakMap.md](../WeakMap/WeakMap.md), [Set.md](../Set/Set.md), [WeakRef.md](../WeakRef/WeakRef.md), [Proxy.md](../Proxy/Proxy.md), [Object.md](../Object/Object.md).

## 1. API

| Метод | Повертає | Складність |
|---|---|---|
| `new WeakSet(iterable)` | множину з об'єктів | O(n) |
| `ws.add(value)` | саму множину | O(1) в середньому |
| `ws.has(value)` | `boolean` | O(1) в середньому |
| `ws.delete(value)` | `true`, якщо елемент був | O(1) в середньому |

Немає `size`, `clear`, `values`, `forEach`, ітерації й методів алгебри множин (`union`, `intersection` тощо).

```js
const processed = new WeakSet();
const job = { id: 1 };
processed.add(job).add(job);
console.log(processed.has(job), processed.has({ id: 1 }), processed.delete(job), processed.has(job));
console.log(processed.size, typeof processed.values, typeof processed.union, processed);
```

```text
▶ true false true false
▶ undefined undefined undefined WeakSet { <items unknown> }
```

Допустимі елементи — ті самі, що й ключі `WeakMap`: об'єкти, масиви, функції, проксі, `Symbol("x")`. Примітиви й `Symbol.for("x")` — `TypeError`.

```js
const ws = new WeakSet();
for (const v of [42, "text", null, Symbol.for("global")]) {
  try {
    ws.add(v);
  } catch (e) {
    console.log(String(v), e.message);
  }
}
ws.add(Symbol("local")).add([]).add(Math.max);
console.log(ws.has(Math.max), ws.has([]));
```

```text
▶ 42 Invalid value used in weak set
▶ text Invalid value used in weak set
▶ null Invalid value used in weak set
▶ Symbol(global) Invalid value used in weak set
▶ true false
```

## 2. Слабкість на практиці

Поки об'єкт досяжний деінде, він у множині; щойно стає недосяжним — його збирають, і він зникає з `WeakSet`. Ви ніколи не побачите момент зникнення: щоб спитати `has(obj)`, потрібен сам `obj`, а отже він живий.

```js
const seen = new WeakSet();
const strongSeen = new Set();
const collected = [];
const registry = new FinalizationRegistry((label) => collected.push(label));

let a = { label: "in WeakSet" };
let b = { label: "in Set" };
seen.add(a);
strongSeen.add(b);
registry.register(a, "a");
registry.register(b, "b");
a = b = null;

await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(collected, strongSeen.size);
```

```text
▶ [ 'a' ] 1
```

## 3. Застосування

### Брендування екземплярів

Перевірка «цей об'єкт справді створено моїм конструктором» надійніша за `instanceof`: прототип можна підробити через `Object.create` чи `Object.setPrototypeOf`, а потрапити у `WeakSet` можна лише з конструктора. До появи `#x in obj` це був стандартний прийом для методів, що мають працювати тільки зі справжніми екземплярами.

```js
const brand = new WeakSet();

class Token {
  constructor(value) {
    this.value = value;
    brand.add(this);
  }
  static isToken(obj) {
    return brand.has(obj);
  }
  reveal() {
    if (!brand.has(this)) throw new TypeError("reveal called on non-Token");
    return this.value;
  }
}

const real = new Token("abc");
const fake = Object.create(Token.prototype);
console.log(Token.isToken(real), Token.isToken(fake), fake instanceof Token, real.reveal());
try {
  fake.reveal();
} catch (e) {
  console.log(e.message);
}
```

```text
▶ true false true abc
▶ reveal called on non-Token
```

Сучасна альтернатива для власного класу — приватне поле й перевірка `#brand in obj`. `WeakSet` залишається корисним, коли бренд треба перевіряти поза класом (у кількох модулях) або для об'єктів, які створює фабрика, а не клас.

### Захист від повторної обробки

Обробник подій, ініціалізація віджета, міграція об'єкта — дії, які не можна виконати двічі для того самого об'єкта. `WeakSet` пам'ятає, що вже зроблено, і не тримає об'єкти після того, як застосунок про них забув.

```js
const initialized = new WeakSet();
const log = [];
function initWidget(el) {
  if (initialized.has(el)) return false;
  initialized.add(el);
  log.push(`init ${el.id}`);
  return true;
}
const el1 = { id: "chart" };
const el2 = { id: "table" };
console.log(initWidget(el1), initWidget(el1), initWidget(el2), log);
```

```text
▶ true false true [ 'init chart', 'init table' ]
```

### Виявлення циклів при обході

Рекурсивний обхід графа об'єктів (серіалізація, глибоке заморожування, підрахунок розміру) зациклиться на циклічних посиланнях. `WeakSet` «відвіданих» або «зараз на стеку» об'єктів це запобігає.

```js
function safeStringify(value) {
  const stack = new WeakSet();
  return JSON.stringify(value, function (key, v) {
    if (typeof v !== "object" || v === null) return v;
    if (stack.has(v)) return "[Circular]";
    stack.add(v);
    return v;
  });
}
const node = { name: "root", children: [] };
node.children.push({ name: "child", parent: node });
console.log(safeStringify(node));
try {
  JSON.stringify(node);
} catch (e) {
  console.log(e.name, e.message.split("\n")[0]);
}
```

```text
▶ {"name":"root","children":[{"name":"child","parent":"[Circular]"}]}
▶ TypeError Converting circular structure to JSON
```

У цьому спрощеному варіанті спільний (не циклічний) об'єкт, що трапляється двічі, теж позначиться як `[Circular]`, бо об'єкти не видаляються з множини при виході з гілки. Точна версія видаляє об'єкт після обробки його дітей — дивіться задачі.

### Позначки для проксі й обгорток

Бібліотеки, що обгортають об'єкти в `Proxy`, тримають `WeakSet` створених проксі, щоб не обгорнути вдруге й відрізнити «сирий» об'єкт від обгортки.

```js
const proxies = new WeakSet();
const readonly = (target) => {
  if (proxies.has(target)) return target;
  const p = new Proxy(target, {
    set() {
      return false;
    },
  });
  proxies.add(p);
  return p;
};
const ro = readonly({ x: 1 });
console.log(readonly(ro) === ro, proxies.has(ro), Reflect.set(ro, "x", 2), ro.x);
```

```text
▶ true true false 1
```

## 4. `WeakSet` чи `Set`, `WeakMap`, `#private`

| Потреба | Інструмент |
|---|---|
| знати, чи об'єкт позначено, без впливу на його життя | `WeakSet` |
| позначка плюс дані (лічильник, час, контекст) | `WeakMap` |
| перелічити позначені, порахувати, очистити | `Set` |
| позначити примітиви (id, рядки) | `Set` |
| бренд власного класу | `#brand in obj` або `WeakSet` |
| тимчасові «відвідані» в межах одного виклику | `WeakSet` або `Set` — обидва звільняться разом з функцією |

Головне правило: `WeakSet` потрібен, коли множина **живе довше**, ніж об'єкти в ній (модульна змінна, кеш бібліотеки, глобальний реєстр). Якщо множина створюється й відкидається в межах одного виклику, слабкість нічого не дає, і `Set` теж підійде — вибір між ними тоді лише про намір.

## 5. Реалізація

У V8 `WeakSet` — це та сама хеш-таблиця ефемеронів, що й у `WeakMap`, де значення кожного запису — `true`. Ключі хешуються ідентифікаційним хешем об'єкта, мертві записи видаляються після фази позначення GC. Звідси:

- `add`, `has`, `delete` — O(1) в середньому;
- велика кількість записів трохи збільшує роботу GC;
- записи зникають не одразу, а при наступному збиранні відповідного покоління.

## 6. Печатка: передати таємницю через чужі руки

`WeakSet` чи `WeakMap` дають змогу зробити «запечатаний конверт»: будь-хто може його носити, але відкрити — лише власник.

```js
const createSealer = () => {
  const contents = new WeakMap();
  return {
    seal(value) {
      const box = Object.freeze({});
      contents.set(box, value);
      return box;
    },
    unseal(box) {
      if (!contents.has(box)) throw new TypeError("Not my seal");
      return contents.get(box);
    },
  };
};
const bank = createSealer();
const thief = createSealer();
const envelope = bank.seal({ pin: "test-pin" });
console.log(JSON.stringify(envelope), Reflect.ownKeys(envelope).length, bank.unseal(envelope).pin);
for (const fake of [{}, { ...envelope }, thief.seal(1)]) {
  try {
    bank.unseal(fake);
  } catch (error) {
    console.log(error.message);
  }
}
```

```text
▶ {} 0 test-pin
▶ Not my seal
▶ Not my seal
▶ Not my seal
```

Підробити конверт неможливо: копія — інший об'єкт. Це основа **безпеки на можливостях**: право — не запис «Ann може», а сам предмет, який або є в руках, або ні.

## 7. Одноразові предмети

Деякі речі можна використати лише раз: квиток, маркер форми, буфер, переданий іншому потокові. `WeakSet` пам'ятає використані й нічого не тримає:

```js
const issued = new WeakSet();
const used = new WeakSet();
const issue = (seat) => {
  const ticket = Object.freeze({ seat });
  issued.add(ticket);
  return ticket;
};
const enter = (ticket) => {
  if (!issued.has(ticket)) return "forged";
  if (used.has(ticket)) return "already used";
  used.add(ticket);
  return `seat ${ticket.seat}`;
};
const ticket = issue(12);
console.log(enter(ticket), "|", enter(ticket), "|", enter({ seat: 12 }), "|", enter(structuredClone(ticket)));
```

```text
▶ seat 12 | already used | forged | forged
```

Позначку не записано на самому квитку, тому він може бути замороженим. Працює, доки обидва боки в **одному процесі**: через мережу тотожність об'єкта не передати, там потрібен підписаний рядок.

## 8. Захист від повторного входу

Метод викликає колбек, а той — знову метод того самого об'єкта. Стан наполовину змінений, і все ламається:

```js
const busy = new WeakSet();
const exclusive = (method) =>
  function (...args) {
    if (busy.has(this)) throw new Error("Re-entrant call");
    busy.add(this);
    try {
      return method.apply(this, args);
    } finally {
      busy.delete(this);
    }
  };
class Wallet {
  constructor(amount) {
    this.amount = amount;
  }
  withdraw(sum, notify) {
    if (this.amount < sum) return "not enough";
    notify(this);
    this.amount -= sum;
    return this.amount;
  }
}
const greedy = new Wallet(10);
let depth = 0;
greedy.withdraw(10, (wallet) => {
  if (depth++ < 1) wallet.withdraw(10, () => {});
});
console.log("unprotected:", greedy.amount);

class SafeWallet extends Wallet {
  withdraw = exclusive(super.withdraw);
}
const first = new SafeWallet(10);
const second = new SafeWallet(5);
try {
  first.withdraw(10, (wallet) => wallet.withdraw(10, () => {}));
} catch (error) {
  console.log(error.message, first.amount);
}
console.log(first.withdraw(10, () => second.withdraw(5, () => {})), second.amount);
```

```text
▶ unprotected: -10
▶ Re-entrant call 10
▶ 0 0
```

Без захисту зняли двадцять із десяти. Позначка стосується **одного** гаманця: із колбека можна знімати з іншого. (Кращий перший захист — спершу змінити стан, а потім сповіщати.)

## Кілька способів зрозуміти

**1. Як штамп на руці.** На вході в клуб ставлять штамп: охоронцю досить подивитися на руку, щоб знати, чи людина вже проходила. Список відвідувачів ніхто не веде, і штамп зникає разом з людиною.

**2. Як `Set` з тими самими обмеженнями, що у `WeakMap`.** Множина без переліку, розміру й очищення, з елементами-об'єктами, яка не тримає свої елементи. Усі правила `WeakMap` переносяться без змін.

**3. Як `WeakMap<object, true>`.** Будь-який код з `WeakSet` переписується на `WeakMap`, де значення завжди `true`. Ця модель підказує, коли переходити на `WeakMap`: щойно до позначки треба додати хоч якісь дані.

**4. Як прихований булевий прапорець.** `ws.add(obj)` — це `obj[secretFlag] = true`, яке не видно в `Object.keys`, не змінює форму об'єкта, працює для заморожених об'єктів і читається лише тим, хто має доступ до множини.

### Ключовий приклад: чи цей об'єкт створили ми — трьома способами

```js
class Order {
  #brand = true;
  static #created = new WeakSet();
  constructor(id) {
    this.id = id;
    Order.#created.add(this);
  }
  static isBranded = (value) => Object(value) === value && #brand in value;
  static isCreated = (value) => Order.#created.has(value);
}
const candidates = {
  real: new Order(1),
  plain: { id: 1 },
  forged: Object.create(Order.prototype, { id: { value: 1 } }),
  proxied: new Proxy(new Order(1), {}),
  primitive: 1,
};
for (const [name, value] of Object.entries(candidates)) {
  console.log(name.padEnd(9), "instanceof", value instanceof Order, "| #brand", Order.isBranded(value), "| WeakSet", Order.isCreated(value));
}
```

```text
▶ real      instanceof true | #brand true | WeakSet true
▶ plain     instanceof false | #brand false | WeakSet false
▶ forged    instanceof true | #brand false | WeakSet false
▶ proxied   instanceof true | #brand false | WeakSet false
▶ primitive instanceof false | #brand false | WeakSet false
```

- **`instanceof`** ✓ для звичайного коду: питає про прототип, а не про походження. Підробку й проксі пропустив.
- **`#brand in value`** ✓ — якщо перевірка живе всередині класу.
- **`WeakSet`** ✓ — для фабрик без класу або коли бренд перевіряє інший модуль.

**Урок:** «схожий на» й «створений нами» — різні питання. Для даних досить першого, для прав доступу — лише друге.

### Передбачте

1. `new WeakSet([1])`. 2. `const ws = new WeakSet(); ws.add({}); ws.has({})`. 3. `ws.has(1)` — помилка?

*Міркування:* 1 — `TypeError`. 2 — `false`: два різні об'єкти. 3 — ні, просто `false`: лише `add` вимагає об'єкта.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| додавати рядки чи числа | `TypeError: Invalid value used in weak set` | `Set` |
| очікувати `size` чи `for...of` | `undefined` / `TypeError` | `Set`, якщо потрібен перелік |
| `instanceof` замість бренду | підробка через `Object.create` проходить перевірку | `WeakSet` або `#brand in obj` |
| позначати «відвідане» без зняття позначки при виході | спільні об'єкти вважаються циклом | `delete` після обробки гілки |
| позначка, до якої згодом знадобилися дані | доводиться заводити паралельну структуру | одразу `WeakMap` |
| тримати той самий об'єкт ще й у `Set` чи масиві | об'єкт не звільниться | прибрати сильне посилання |
| залежати від моменту зникнення елемента | недетерміновано | не будувати логіку на GC |

## Шпаргалка

```js
new WeakSet([obj1, obj2])  ws.add(obj)  ws.has(obj)  ws.delete(obj)
елементи: об'єкти, функції, масиви, проксі, Symbol("x")   не можна: примітиви, Symbol.for
немає: size, clear, values, forEach, for...of, union/intersection, JSON
бренд: brand.add(this) у конструкторі, brand.has(obj) у методах
одноразова дія: if (done.has(x)) return; done.add(x)   цикли: stack.add(v) ... stack.delete(v)
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const ws = new WeakSet();
const a = {};
console.log(ws.add(a) === ws, ws.has(a), ws.has({}), ws.size, ws.delete(a), ws.delete(a));
```

**2.** Що виведе код?

```js
const ws = new WeakSet([[], {}, () => {}]);
console.log("created");
ws.add(1);
```

**3.** Що виведе код?

```js
const ws = new WeakSet();
console.log(ws.has("x"), ws.delete(5), ws.has(null));
new WeakSet([{}, "str"]);
```

**4.** Що виведе код?

```js
const ws = new WeakSet();
const obj = { n: 1 };
ws.add(obj).add(obj).add({ n: 1 });
obj.n = 2;
console.log(ws.has(obj), ws.has({ n: 1 }), ws.has({ n: 2 }));
```

**5.** Що виведе код?

```js
const ws = new WeakSet([{}]);
console.log(Object.keys(ws), JSON.stringify(ws), String(ws), typeof ws.clear);
[...ws];
```

**6.** Що виведе код?

```js
const s = Symbol("mark");
const ws = new WeakSet([s]);
console.log(ws.has(s), ws.has(Symbol("mark")), ws.has(s.description));
```

**7.** Що виведе код?

```js
const frozen = Object.freeze({ x: 1 });
const ws = new WeakSet();
ws.add(frozen);
console.log(ws.has(frozen), Object.isFrozen(frozen), Object.keys(frozen));
```

**8.** Що виведе код?

```js
const arr = [1, 2];
const ws = new WeakSet([arr]);
const copy = [...arr];
console.log(ws.has(arr), ws.has(copy), ws.has(arr.slice()), ws.has(arr.reverse()));
```

**9.** Що виведе код?

```js
const ws = new WeakSet();
const p = new Proxy({}, {});
const target = {};
const p2 = new Proxy(target, {});
ws.add(p).add(target);
console.log(ws.has(p), ws.has(p2), ws.has(target));
```

**10.** Що виведе код?

```js
class MarkedSet extends WeakSet {
  add(v) {
    MarkedSet.count = (MarkedSet.count ?? 0) + 1;
    return super.add(v);
  }
}
const k = {};
const m = new MarkedSet([k, k, {}]);
console.log(m.has(k), MarkedSet.count, m instanceof WeakSet);
```

### Рівень 2. GC і поведінка

**11.** Що виведе код?

```js
let item = { id: 1 };
const ws = new WeakSet([item]);
const ref = new WeakRef(item);
item = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref());
```

**12.** Що виведе код?

```js
let item = { id: 1 };
const ws = new WeakSet([item]);
const list = [item];
const ref = new WeakRef(item);
item = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref(), ws.has(list[0]));
```

**13.** Що виведе код?

```js
const log = [];
const reg = new FinalizationRegistry((name) => log.push(name));
const done = new WeakSet();
let tasks = [{ name: "t1" }, { name: "t2" }, { name: "t3" }];
tasks.forEach((t) => {
  done.add(t);
  reg.register(t, t.name);
});
tasks = tasks.filter((t) => t.name !== "t2");
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(log, tasks.map((t) => done.has(t)));
```

**14.** Що виведе код?

```js
const ws = new WeakSet();
let a = {};
let b = { partner: a };
a.partner = b;
ws.add(a).add(b);
const ra = new WeakRef(a);
a = b = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ra.deref());
```

### Рівень 3. Застосування

**15.** Що виведе код?

```js
const brand = new WeakSet();
class Money {
  constructor(amount) {
    this.amount = amount;
    brand.add(this);
  }
  static add(a, b) {
    if (!brand.has(a) || !brand.has(b)) throw new TypeError("not Money");
    return new Money(a.amount + b.amount);
  }
}
const sum = Money.add(new Money(2), new Money(3));
console.log(sum.amount, brand.has(sum));
try {
  Money.add(new Money(1), { amount: 1, __proto__: Money.prototype });
} catch (e) {
  console.log(e.message);
}
```

**16.** Що виведе код?

```js
const once = new WeakSet();
const handled = [];
const handle = (event) => {
  if (once.has(event)) return "skip";
  once.add(event);
  handled.push(event.type);
  return "ok";
};
const e1 = { type: "click" };
console.log(handle(e1), handle(e1), handle({ type: "click" }), handled);
```

**17.** Що виведе код?

```js
const visiting = new WeakSet();
const depth = (node) => {
  if (visiting.has(node)) return Infinity;
  visiting.add(node);
  const d = 1 + Math.max(0, ...node.children.map(depth));
  visiting.delete(node);
  return d;
};
const leaf = { children: [] };
const tree = { children: [{ children: [leaf] }, leaf] };
console.log(depth(tree));
leaf.children.push(tree);
console.log(depth(tree));
```

**18.** Що виведе код?

```js
const seen = new WeakSet();
const replacer = (key, v) => {
  if (typeof v === "object" && v !== null) {
    if (seen.has(v)) return "[seen]";
    seen.add(v);
  }
  return v;
};
const shared = { x: 1 };
console.log(JSON.stringify({ a: shared, b: shared, c: [shared] }, replacer));
```

**19.** Що виведе код?

```js
const locked = new WeakSet();
const lock = (obj) => locked.add(obj);
const update = (obj, key, value) => {
  if (locked.has(obj)) return false;
  obj[key] = value;
  return true;
};
const doc = { title: "a" };
console.log(update(doc, "title", "b"), lock(doc) instanceof WeakSet, update(doc, "title", "c"), doc.title);
locked.delete(doc);
console.log(update(doc, "title", "d"), doc.title);
```

**20.** Що виведе код?

```js
const wrapped = new WeakSet();
const wrap = (fn) => {
  if (wrapped.has(fn)) return fn;
  const w = (...args) => `[${fn(...args)}]`;
  wrapped.add(w);
  return w;
};
const base = (x) => x * 2;
const once = wrap(base);
const twice = wrap(once);
console.log(once(2), twice(2), once === twice, wrapped.has(base));
```

**21.** Що виведе код?

```js
const ws = new WeakSet();
const items = [{ v: 1 }, { v: 2 }, { v: 3 }];
items.filter((i) => i.v % 2).forEach((i) => ws.add(i));
console.log(items.map((i) => ws.has(i)), items.filter((i) => !ws.has(i)).map((i) => i.v));
```

**22.** Що виведе код?

```js
const pending = new WeakSet();
const results = [];
const run = async (job) => {
  if (pending.has(job)) return "busy";
  pending.add(job);
  await null;
  results.push(job.name);
  pending.delete(job);
  return "done";
};
const job = { name: "sync" };
const p1 = run(job);
const p2 = run(job);
console.log(await p1, await p2, await run(job), results);
```

**23.** Що виведе код?

```js
const marks = new WeakSet();
const nodes = Array.from({ length: 5 }, (_, i) => ({ i }));
nodes.forEach((n, idx) => idx % 2 === 0 && marks.add(n));
const reversed = [...nodes].reverse();
console.log(reversed.filter((n) => marks.has(n)).map((n) => n.i), marks.has(nodes.at(-1)));
```

**24.** Що виведе код?

```js
const trusted = new WeakSet();
const createUser = (name) => {
  const user = Object.freeze({ name });
  trusted.add(user);
  return user;
};
const u = createUser("Ann");
const clone = { ...u };
const parsed = JSON.parse(JSON.stringify(u));
console.log(trusted.has(u), trusted.has(clone), trusted.has(parsed), trusted.has(structuredClone(u)));
```

**25.** Що виведе код?

```js
const visited = new WeakSet();
const graph = { a: { next: [] }, b: { next: [] }, c: { next: [] } };
graph.a.next.push(graph.b, graph.c);
graph.b.next.push(graph.c, graph.a);
const order = [];
const dfs = (name) => {
  const node = graph[name];
  if (visited.has(node)) return;
  visited.add(node);
  order.push(name);
  for (const next of node.next) dfs(Object.keys(graph).find((k) => graph[k] === next));
};
dfs("a");
console.log(order);
```

**26.** Що виведе код?

```js
const disposed = new WeakSet();
class Resource {
  dispose() {
    if (disposed.has(this)) return "already disposed";
    disposed.add(this);
    return "disposed";
  }
  use() {
    return disposed.has(this) ? "error: disposed" : "working";
  }
}
const r = new Resource();
console.log(r.use(), r.dispose(), r.dispose(), r.use(), new Resource().use());
```

**27.** Що виведе код?

```js
const ws = new WeakSet();
const a = {};
ws.add(a);
const b = Object.create(a);
const c = Object.assign({}, a);
console.log(ws.has(a), ws.has(b), ws.has(c), Object.getPrototypeOf(b) === a);
```

**28.** Що виведе код?

```js
const seen = new WeakSet();
const tag = (strings) => {
  const first = !seen.has(strings);
  seen.add(strings);
  return first;
};
const site = () => tag`x`;
console.log(site(), site(), tag`x`, tag`x`, [1, 2].map(() => tag`y`));
```

**29.** Що виведе код?

```js
const ws = new WeakSet();
const fn = function named() {};
const bound = fn.bind(null);
ws.add(fn);
console.log(ws.has(fn), ws.has(bound), bound.name, ws.has(fn.prototype));
```

**30.** Що виведе код?

```js
const ws = new WeakSet();
const objs = [{}, {}, {}];
objs.forEach((o) => ws.add(o));
objs.forEach((o, i) => i === 1 && ws.delete(o));
console.log(objs.map((o) => (ws.has(o) ? 1 : 0)).join(""), objs.filter((o) => ws.has(o)).length);
```

### Рівень 4. Питання

**31.** Чим `WeakSet` відрізняється від `Set` і від `WeakMap`?

**32.** Чому брендування через `WeakSet` надійніше за `instanceof`?

**33.** Коли `WeakSet` дає реальну перевагу над `Set`, а коли різниці немає?

**34.** Як правильно виявляти цикли при рекурсивному обході за допомогою `WeakSet` і чому важливо видаляти об'єкт після обробки?

**35.** Чому неможливо дізнатися, скільки елементів у `WeakSet`, і як бути, якщо кількість потрібна?

**36.** Що станеться з елементом `WeakSet`, якщо об'єкт заморожено, обгорнуто в `Proxy` чи скопійовано?

### Рівень 5. Практика

**37.** Напишіть `deepFreeze(obj)`, що рекурсивно заморожує граф об'єктів з циклами, використовуючи `WeakSet` для відвіданих, і поверніть кількість заморожених об'єктів.

**38.** Напишіть `findCycles(root)`, що повертає масив шляхів (рядків на кшталт `"root.a.b"`), де посилання веде на предка — справжній цикл. Спільні об'єкти без циклу не повинні потрапляти в результат: використовуйте `WeakSet` «на стеку» з видаленням після обробки.

**39.** Напишіть клас `Connection` з методами `open()` і `close()`, де модульний `WeakSet` позначає відкриті з'єднання, а статичний `assertOpen(conn)` кидає `Error` для закритих і підроблених. Покажіть кілька сценаріїв.

**40.** Напишіть `dedupeByIdentity(items)`, що прибирає повтори **тих самих** об'єктів (за посиланням) зі збереженням порядку, використовуючи `WeakSet`, і пропускає примітиви через окремий `Set`.

**41.** Напишіть `createGuard()` — фабрику, що повертає `{ guard, isGuarded }`: `guard(fn)` повертає обгортку, яка запобігає повторному (реентерабельному) входу у функцію для того самого об'єкта-аргументу, повертаючи `"reentry blocked"`. Продемонструйте на функції, що рекурсивно викликає себе через подію.

**42.** Напишіть `markAndSweep(roots, allObjects)` — навчальну модель збирача сміття: позначте всі об'єкти, досяжні з `roots` через поле `refs`, у `WeakSet`, і поверніть імена непозначених («сміття»).

**43.** Напишіть `trackDisposal()`, що повертає `{ create, dispose, isDisposed }` для ресурсів: `dispose` позначає ресурс у `WeakSet` і повторний виклик повертає `false`, `create` створює ресурс-об'єкт з методом `read()`, який кидає помилку після звільнення.

**44.** Перевірте з `--expose-gc`, що `WeakSet` не заважає зібрати оброблені задачі після очищення черги, а `Set` — заважає. Використайте `FinalizationRegistry` для підрахунку зібраних.

**45.** Напишіть `uniqueVisitorsCounter()` для аналітики сесій: `visit(session)` повертає `true` лише при першому візиті сесії й збільшує лічильник унікальних; самі сесії зберігайте у `WeakSet`, а лічильник — окремо (бо `WeakSet` не має `size`).

**46.** Напишіть `traverseDOMLike(root, visit)` — обхід дерева з посиланнями `children` і `parent` (що створюють цикли), який відвідує кожен вузол рівно раз, використовуючи `WeakSet`, і повертає порядок імен у ширину.

**47.** Напишіть `createRegistry()` для плагінів: `register(plugin)` приймає лише об'єкти з методом `install`, позначає їх у `WeakSet` і викликає `install` лише раз; `isRegistered(plugin)` перевіряє позначку. Невалідні плагіни повертають рядок з помилкою.

**48.** Напишіть `structuralSharingCheck(before, after)` для незмінних оновлень: зберіть усі об'єкти старого стану у `WeakSet` і поверніть шляхи нового стану, де об'єкти **перевикористані** (той самий об'єкт), щоб показати, які гілки не скопійовано.

**49.** Напишіть `oncePerObject(fn)` — декоратор, що викликає `fn(obj)` лише раз для кожного об'єкта-аргументу, а для повторних викликів повертає `undefined`. На відміну від мемоізації, результат не зберігається.

**50.** Перепишіть брендування класу `Temperature` двома способами — через `WeakSet` і через приватне поле з `#brand in obj` — і покажіть, що обидва однаково відхиляють підроблений об'єкт і приймають справжній.

### Рівень 6. Глибше

**51.** Чи впізнає `WeakSet` об'єкт після `JSON.parse(JSON.stringify(x))`?

```js
const ws = new WeakSet();
const x = { a: 1 };
ws.add(x);
console.log(ws.has(x), ws.has(JSON.parse(JSON.stringify(x))));
```

**52.** Напишіть «попередити один раз» для кожного компонента.

```js
const warned = new WeakSet();
const log = [];
const warn = (component, text) => {
  if (!warned.has(component)) {
    warned.add(component);
    log.push(text);
  }
};
const Button = () => {},
  Link = () => {};
warn(Button, "Button: old prop");
warn(Button, "Button: old prop");
warn(Link, "Link: old prop");
console.log(log);
```

**53.** Чому `exclusive` мусить мати `finally`?

**54.** Чи допоможе `exclusive` від двох **асинхронних** викликів, що перетинаються?

```js
const busy = new WeakSet();
const exclusive = (m) =>
  async function (...a) {
    if (busy.has(this)) return "busy";
    busy.add(this);
    try {
      return await m.apply(this, a);
    } finally {
      busy.delete(this);
    }
  };
const o = {
  save: exclusive(async () => {
    await null;
    return "saved";
  }),
};
console.log(await Promise.all([o.save(), o.save()]), await o.save());
```

**55.** Відкличте квиток, не змінюючи самого об'єкта.

```js
const valid = new WeakSet();
const make = () => {
  const t = Object.freeze({});
  valid.add(t);
  return t;
};
const t = make();
console.log(valid.has(t), valid.delete(t), valid.has(t));
```

**56.** Перевірте, що дерево не містить того самого вузла двічі.

```js
const isTree = (root) => {
  const seen = new WeakSet();
  const go = (n) => {
    if (seen.has(n)) return false;
    seen.add(n);
    return (n.children ?? []).every(go);
  };
  return go(root);
};
const shared = {};
console.log(isTree({ children: [{}, {}] }), isTree({ children: [shared, { children: [shared] }] }));
```

**57.** Чому печатка краща за поле `isTrusted: true`?

### Відповіді

1. `▶ true true false undefined true false`

2. Результат:

   ```text
   ▶ created
   💥 TypeError: Invalid value used in weak set
   ```

3. Результат:

   ```text
   ▶ false false false
   💥 TypeError: Invalid value used in weak set
   ```

4. `▶ true false false`

5. Результат:

   ```text
   ▶ [] {} [object WeakSet] undefined
   💥 TypeError: ws is not iterable
   ```

6. `▶ true false false`

7. `▶ true true [ 'x' ]`

8. `▶ true false false true`

9. `▶ true false true`

10. `▶ true 3 true`

11. `▶ undefined`

12. `▶ { id: 1 } true`

13. `▶ [ 't2' ] [ true, true ]`

14. `▶ undefined`

15. Результат:

   ```text
   ▶ 5 true
   ▶ not Money
   ```

16. `▶ ok skip ok [ 'click', 'click' ]`

17. Результат:

   ```text
   ▶ 3
   ▶ Infinity
   ```

18. `▶ {"a":{"x":1},"b":"[seen]","c":["[seen]"]}`

19. Результат:

   ```text
   ▶ true true false b
   ▶ true d
   ```

20. `▶ [4] [4] true false`

21. `▶ [ true, false, true ] [ 2 ]`

22. `▶ done busy done [ 'sync', 'sync' ]`

23. `▶ [ 4, 2, 0 ] true`

24. `▶ true false false false`

25. `▶ [ 'a', 'b', 'c' ]`

26. `▶ working disposed already disposed error: disposed working`

27. `▶ true false false true`

28. `▶ true false true true [ true, false ]`

29. `▶ true false bound named false`

30. `▶ 101 2`

31. Від `Set` — тим, що зберігає лише об'єкти й незареєстровані символи, тримає їх слабко (не заважає GC) і через це не має `size`, `clear`, ітерації та методів алгебри множин: можна лише `add`, `has`, `delete`. Від `WeakMap` — лише відсутністю значень: `WeakSet` відповідає «чи позначено об'єкт», а `WeakMap` ще й зберігає дані, прив'язані до об'єкта. Внутрішньо в V8 обидві — та сама хеш-таблиця ефемеронів, і `WeakSet` поводиться як `WeakMap<object, true>`. Якщо до позначки потрібні будь-які дані (лічильник, час, контекст), правильний вибір — `WeakMap`.

32. `instanceof` перевіряє лише ланцюжок прототипів: будь-який об'єкт, створений через `Object.create(Class.prototype)`, `{ __proto__: Class.prototype }` чи `Object.setPrototypeOf`, пройде перевірку, хоча конструктор для нього не викликався і внутрішній стан відсутній. Крім того, `Symbol.hasInstance` дозволяє класу перевизначити `instanceof`, а об'єкти з іншого realm (iframe, `vm`) мають інший прототип і не проходять перевірку. Потрапити у `WeakSet`-бренд можна лише через конструктор, який виконує `brand.add(this)`, тому `brand.has(obj)` означає «цей об'єкт справді пройшов ініціалізацію». Сучасна вбудована альтернатива — приватне поле й `#field in obj`.

33. Перевага є, коли множина живе довше за об'єкти, які в неї потрапляють: модульні чи глобальні реєстри «вже ініціалізовано», «вже оброблено», «створено бібліотекою», позначки на DOM-вузлах, запитах, з'єднаннях. Тоді `Set` тримав би кожен об'єкт до кінця життя програми, а `WeakSet` дозволяє зібрати їх. Якщо ж множина створюється всередині функції й відкидається разом з нею (відвідані вузли під час одного обходу), обидві структури звільняться одночасно, і різниці в пам'яті немає. Якщо потрібно перелічити, порахувати чи позначати примітиви, підходить лише `Set`.

34. Під час обходу об'єкт додають у множину «на стеку» перед обробкою дітей, а після завершення обробки гілки видаляють. Тоді множина в кожен момент містить рівно шлях від кореня до поточного вузла, і повторна зустріч об'єкта з множини означає справжній цикл. Якщо не видаляти, множина накопичує всі відвідані вузли, і спільний об'єкт, на який посилаються дві різні гілки (ромбоподібна структура, не цикл), буде хибно позначений як цикл. Для задач, де кожен вузол треба обробити рівно раз (DFS з відвіданими), навпаки, не видаляють. Іноді використовують обидві множини: «відвідані» і «на стеку», як у топологічному сортуванні.

35. Елементи `WeakSet` зникають, коли GC збирає недосяжні об'єкти, а момент збирання недетермінований. Якби існував `size` чи ітерація, програма бачила б, коли саме відпрацював GC, і поводилася б по-різному на різних запусках і рушіях. Тому специфікація залишає лише `has` за відомим об'єктом. Якщо кількість потрібна, варіанти: використати `Set` і явно видаляти елементи, коли об'єкти завершують життя (`dispose`, відписка); вести окремий лічильник поряд з `WeakSet` і зменшувати його в колбеку `FinalizationRegistry` (лише як приблизну статистику, бо колбек може не викликатися); або тримати `Set` з `WeakRef` і очищати мертві посилання при переборі.

36. Заморожування не впливає: `WeakSet` не змінює об'єкт, тож заморожений, запечатаний чи нерозширюваний об'єкт можна додати й перевірити як зазвичай — це перевага над символьною властивістю-позначкою, яку на заморожений об'єкт додати неможливо. `Proxy` — окремий об'єкт з власною ідентичністю: якщо в множині ціль, `has(proxy)` поверне `false`, і навпаки. Будь-яка копія (spread, `structuredClone`, `JSON.parse(JSON.stringify(x))`, `Object.assign({}, x)`) — новий об'єкт, якого в множині немає, тому позначки й бренди не копіюються. Це й робить бренд надійним: його неможливо перенести копіюванням.

37. Один з розв'язків:

   ```js
   function deepFreeze(root) {
     const visited = new WeakSet();
     let count = 0;
     const walk = (value) => {
       if (value === null || (typeof value !== "object" && typeof value !== "function") || visited.has(value)) return;
       visited.add(value);
       for (const key of Reflect.ownKeys(value)) {
         const desc = Object.getOwnPropertyDescriptor(value, key);
         if ("value" in desc) walk(desc.value);
       }
       Object.freeze(value);
       count++;
     };
     walk(root);
     return count;
   }

   const config = { db: { hosts: ["a", "b"] }, cache: {} };
   config.cache.parent = config;
   config.db.shared = config.cache;
   console.log(deepFreeze(config), Object.isFrozen(config.db.hosts), Object.isFrozen(config.cache));
   ```

   Перевірка:

   ```text
   ▶ 4 true true
   ```

38. Один з розв'язків:

   ```js
   function findCycles(root) {
     const onStack = new WeakSet();
     const cycles = [];
     const walk = (value, path) => {
       if (typeof value !== "object" || value === null) return;
       if (onStack.has(value)) {
         cycles.push(path);
         return;
       }
       onStack.add(value);
       for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`);
       onStack.delete(value);
     };
     walk(root, "root");
     return cycles;
   }

   const shared = { v: 1 };
   const data = { a: { shared }, b: { shared }, c: { deep: {} } };
   data.c.deep.back = data.c;
   data.self = data;
   console.log(findCycles(data));
   ```

   Перевірка:

   ```text
   ▶ [ 'root.c.deep.back', 'root.self' ]
   ```

39. Один з розв'язків:

   ```js
   const openConnections = new WeakSet();

   class Connection {
     constructor(url) {
       this.url = url;
     }

     open() {
       openConnections.add(this);
       return this;
     }

     close() {
       openConnections.delete(this);
       return this;
     }

     static assertOpen(conn) {
       if (!openConnections.has(conn)) throw new Error(`connection ${conn?.url ?? "?"} is not open`);
       return true;
     }
   }

   const c = new Connection("db://main").open();
   const results = [];
   for (const candidate of [c, new Connection("db://idle"), Object.assign(Object.create(Connection.prototype), { url: "fake" })]) {
     try {
       results.push(Connection.assertOpen(candidate));
     } catch (e) {
       results.push(e.message);
     }
   }
   c.close();
   try {
     Connection.assertOpen(c);
   } catch (e) {
     results.push(e.message);
   }
   console.log(results);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   true,
   ▶   'connection db://idle is not open',
   ▶   'connection fake is not open',
   ▶   'connection db://main is not open'
   ▶ ]
   ```

40. Один з розв'язків:

   ```js
   function dedupeByIdentity(items) {
     const objects = new WeakSet();
     const primitives = new Set();
     return items.filter((item) => {
       const isObject = (typeof item === "object" && item !== null) || typeof item === "function";
       const store = isObject ? objects : primitives;
       if (store.has(item)) return false;
       store.add(item);
       return true;
     });
   }

   const a = { id: 1 };
   const b = { id: 1 };
   console.log(dedupeByIdentity([a, 1, b, a, "1", 1, null, null, b]));
   ```

   Перевірка:

   ```text
   ▶ [ { id: 1 }, 1, { id: 1 }, '1', null ]
   ```

41. Один з розв'язків:

   ```js
   function createGuard() {
     const active = new WeakSet();
     return {
       guard(fn) {
         return (target, ...args) => {
           if (active.has(target)) return "reentry blocked";
           active.add(target);
           try {
             return fn(target, ...args);
           } finally {
             active.delete(target);
           }
         };
       },
       isGuarded: (target) => active.has(target),
     };
   }

   const { guard, isGuarded } = createGuard();
   const log = [];
   const save = guard((doc) => {
     log.push(`saving ${doc.name}, guarded=${isGuarded(doc)}`);
     log.push(`nested: ${save(doc)}`);
     return "saved";
   });
   const doc = { name: "report" };
   console.log(save(doc), save(doc), isGuarded(doc), log);
   ```

   Перевірка:

   ```text
   ▶ saved saved false [
   ▶   'saving report, guarded=true',
   ▶   'nested: reentry blocked',
   ▶   'saving report, guarded=true',
   ▶   'nested: reentry blocked'
   ▶ ]
   ```

42. Один з розв'язків:

   ```js
   function markAndSweep(roots, allObjects) {
     const marked = new WeakSet();
     const stack = [...roots];
     while (stack.length) {
       const obj = stack.pop();
       if (marked.has(obj)) continue;
       marked.add(obj);
       stack.push(...obj.refs);
     }
     return allObjects.filter((o) => !marked.has(o)).map((o) => o.name);
   }

   const make = (name) => ({ name, refs: [] });
   const [a, b, c, d, e] = ["a", "b", "c", "d", "e"].map(make);
   a.refs.push(b);
   b.refs.push(c, a);
   d.refs.push(e);
   e.refs.push(d);
   console.log(markAndSweep([a], [a, b, c, d, e]), markAndSweep([d], [a, b, c, d, e]), markAndSweep([], [a]));
   ```

   Перевірка:

   ```text
   ▶ [ 'd', 'e' ] [ 'a', 'b', 'c' ] [ 'a' ]
   ```

43. Один з розв'язків:

   ```js
   function trackDisposal() {
     const disposed = new WeakSet();
     const isDisposed = (r) => disposed.has(r);
     return {
       isDisposed,
       create(name) {
         const resource = {
           name,
           read() {
             if (isDisposed(resource)) throw new Error(`${name} is disposed`);
             return `${name} data`;
           },
         };
         return resource;
       },
       dispose(resource) {
         if (disposed.has(resource)) return false;
         disposed.add(resource);
         return true;
       },
     };
   }

   const { create, dispose, isDisposed } = trackDisposal();
   const file = create("file.txt");
   const out = [file.read(), dispose(file), dispose(file), isDisposed(file)];
   try {
     file.read();
   } catch (e) {
     out.push(e.message);
   }
   console.log(out);
   ```

   Перевірка:

   ```text
   ▶ [ 'file.txt data', true, false, true, 'file.txt is disposed' ]
   ```

44. Один з розв'язків:

   ```js
   const collected = { weak: 0, strong: 0 };
   const registry = new FinalizationRegistry((kind) => collected[kind]++);
   const weakDone = new WeakSet();
   const strongDone = new Set();

   let queue = [];
   for (let i = 0; i < 50; i++) {
     const weakTask = { i };
     const strongTask = { i };
     weakDone.add(weakTask);
     strongDone.add(strongTask);
     registry.register(weakTask, "weak");
     registry.register(strongTask, "strong");
     queue.push(weakTask, strongTask);
   }
   queue = [];

   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log(collected.weak > 0, collected.strong, strongDone.size);
   ```

   Перевірка:

   ```text
   ▶ true 0 50
   ```

45. Один з розв'язків:

   ```js
   function uniqueVisitorsCounter() {
     const seen = new WeakSet();
     let unique = 0;
     return {
       visit(session) {
         if (seen.has(session)) return false;
         seen.add(session);
         unique++;
         return true;
       },
       get unique() {
         return unique;
       },
     };
   }

   const counter = uniqueVisitorsCounter();
   const s1 = { user: "ann" };
   const s2 = { user: "bob" };
   const results = [s1, s2, s1, s1, { user: "ann" }].map((s) => counter.visit(s));
   console.log(results, counter.unique);
   ```

   Перевірка:

   ```text
   ▶ [ true, true, false, false, true ] 3
   ```

46. Один з розв'язків:

   ```js
   function traverseDOMLike(root) {
     const seen = new WeakSet([root]);
     const order = [];
     const queue = [root];
     for (let i = 0; i < queue.length; i++) {
       const node = queue[i];
       order.push(node.name);
       for (const next of [...node.children, node.parent]) {
         if (!next || seen.has(next)) continue;
         seen.add(next);
         queue.push(next);
       }
     }
     return order;
   }

   const el = (name, parent = null) => {
     const node = { name, parent, children: [] };
     parent?.children.push(node);
     return node;
   };
   const html = el("html");
   const body = el("body", html);
   el("head", html);
   const main = el("main", body);
   el("p", main);
   el("footer", body);
   console.log(traverseDOMLike(html), traverseDOMLike(main));
   ```

   Перевірка:

   ```text
   ▶ [ 'html', 'body', 'head', 'main', 'footer', 'p' ] [ 'main', 'p', 'body', 'footer', 'html', 'head' ]
   ```

47. Один з розв'язків:

   ```js
   function createRegistry() {
     const registered = new WeakSet();
     const installed = [];
     return {
       register(plugin) {
         if (typeof plugin !== "object" || plugin === null || typeof plugin.install !== "function") return "invalid plugin";
         if (registered.has(plugin)) return "already registered";
         registered.add(plugin);
         installed.push(plugin.install());
         return "ok";
       },
       isRegistered: (plugin) => registered.has(plugin),
       installed,
     };
   }

   const registry = createRegistry();
   const logger = { install: () => "logger" };
   console.log(registry.register(logger), registry.register(logger), registry.register({}), registry.register("x"), registry.isRegistered(logger), registry.installed);
   ```

   Перевірка:

   ```text
   ▶ ok already registered invalid plugin invalid plugin true [ 'logger' ]
   ```

48. Один з розв'язків:

   ```js
   function structuralSharingCheck(before, after) {
     const old = new WeakSet();
     const collect = (v) => {
       if (typeof v !== "object" || v === null || old.has(v)) return;
       old.add(v);
       Object.values(v).forEach(collect);
     };
     collect(before);
     const reused = [];
     const walk = (v, path) => {
       if (typeof v !== "object" || v === null) return;
       if (old.has(v)) {
         reused.push(path);
         return;
       }
       for (const [k, child] of Object.entries(v)) walk(child, `${path}.${k}`);
     };
     walk(after, "state");
     return reused;
   }

   const state = { user: { name: "Ann", prefs: { theme: "dark" } }, cart: { items: [1, 2] } };
   const next = { ...state, user: { ...state.user, name: "Bob" } };
   console.log(structuralSharingCheck(state, next));
   ```

   Перевірка:

   ```text
   ▶ [ 'state.user.prefs', 'state.cart' ]
   ```

49. Один з розв'язків:

   ```js
   function oncePerObject(fn) {
     const called = new WeakSet();
     return (obj) => {
       if (called.has(obj)) return undefined;
       called.add(obj);
       return fn(obj);
     };
   }

   const sendWelcome = oncePerObject((user) => `welcome, ${user.name}`);
   const ann = { name: "Ann" };
   const bob = { name: "Bob" };
   console.log([ann, bob, ann, bob, { name: "Ann" }].map(sendWelcome));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'welcome, Ann',
   ▶   'welcome, Bob',
   ▶   undefined,
   ▶   undefined,
   ▶   'welcome, Ann'
   ▶ ]
   ```

50. Один з розв'язків:

   ```js
   const tempBrand = new WeakSet();

   class TemperatureA {
     constructor(c) {
       this.c = c;
       tempBrand.add(this);
     }
     static is(obj) {
       return tempBrand.has(obj);
     }
   }

   class TemperatureB {
     #brand;
     constructor(c) {
       this.c = c;
     }
     static is(obj) {
       return typeof obj === "object" && obj !== null && #brand in obj;
     }
   }

   const results = [TemperatureA, TemperatureB].map((Cls) => [Cls.is(new Cls(20)), Cls.is(Object.create(Cls.prototype)), Cls.is({ c: 20 }), Cls.is(null)]);
   console.log(results);
   ```

   Перевірка:

   ```text
   ▶ [ [ true, false, false, false ], [ true, false, false, false ] ]
   ```

51. `▶ true false`

   Ні: тотожність не серіалізується.

52. `▶ [ 'Button: old prop', 'Link: old prop' ]`

   Функція — теж об'єкт, тож може бути елементом.

53. Без нього помилка в методі лишила б об'єкт «зайнятим» назавжди, і всі наступні виклики падали б.

54. `▶ [ 'saved', 'busy' ] saved`

   Так, якщо `finally` чекає завершення. Синхронна версія зняла б позначку одразу, ще до кінця роботи.

55. `▶ true true false`

56. `▶ true false`

57. Поле може поставити хто завгодно, і воно копіюється. Належність до закритої множини може надати лише її власник.
