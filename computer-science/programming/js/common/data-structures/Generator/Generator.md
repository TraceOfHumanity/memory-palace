# Генератори — функції, що вміють призупинятися

Генератор — функція, оголошена через `function*`, яка при виклику не виконує тіло, а повертає **об'єкт-генератор**: ітератор, що запускає тіло частинами. Кожен `yield` призупиняє виконання, зберігаючи всі локальні змінні й місце в коді, і віддає значення назовні; наступний `next()` продовжує роботу з того самого місця. Це робить генератор найкоротшим способом написати ітератор, а також **співпрограмою** (coroutine): двобічним каналом, у який можна передавати значення, помилки й команду завершення. На генераторах побудовані ліниві послідовності, обходи дерев, парсери, скінченні автомати, `redux-saga`, а історично — і сама ідея `async/await`.

Пов'язані нотатки: [iterator.md](../iterator/iterator.md), [Symbol.md](../Symbol/Symbol.md), [LinkedList.md](../LinkedList/LinkedList.md), [BinaryTree.md](../BinaryTree/BinaryTree.md), [Graph.md](../Graph/Graph.md).

## 1. Синтаксис і перший запуск

| Форма | Приклад |
|---|---|
| оголошення | `function* gen() {}` |
| вираз | `const gen = function* () {}` |
| метод об'єкта чи класу | `*items() {}`, `*[Symbol.iterator]() {}` |
| статичний метод | `static *range() {}` |
| асинхронний | `async function* gen() {}`, `async *[Symbol.asyncIterator]() {}` |
| стрілкова функція | **неможливо** |

```js
function* greet() {
  console.log("start");
  yield "hello";
  console.log("resumed");
  yield "world";
  console.log("finishing");
  return "done";
}
const g = greet();
console.log("created, nothing ran yet");
console.log(g.next());
console.log(g.next());
console.log(g.next());
console.log(g.next());
```

```text
▶ created, nothing ran yet
▶ start
▶ { value: 'hello', done: false }
▶ resumed
▶ { value: 'world', done: false }
▶ finishing
▶ { value: 'done', done: true }
▶ { value: undefined, done: true }
```

Виклик `greet()` лише створює об'єкт; тіло починає виконуватися з першим `next()`. Значення `return` з'являється один раз — у результаті з `done: true`; далі генератор назавжди повертає `{ value: undefined, done: true }`. `for...of` і spread значення `return` **ігнорують**.

```js
function* withReturn() {
  yield 1;
  return 2;
}
console.log([...withReturn()], Array.from(withReturn()));
const it = withReturn();
console.log(it.next(), it.next(), it[Symbol.iterator]() === it, Object.prototype.toString.call(it));
try {
  new withReturn();
} catch (e) {
  console.log(e.message);
}
```

```text
▶ [ 1 ] [ 1 ]
▶ { value: 1, done: false } { value: 2, done: true } true [object Generator]
▶ withReturn is not a constructor
```

## 2. Стан генератора

| Стан | Як потрапити | Що робить `next(v)` |
|---|---|---|
| suspendedStart | щойно створено | починає тіло, `v` ігнорується |
| suspendedYield | зупинено на `yield` | `yield` повертає `v`, виконання продовжується |
| executing | тіло виконується | виклик `next` зсередини — `TypeError: Generator is already running` |
| completed | `return`, кінець тіла, необроблений виняток, `return()` ззовні | `{ value: undefined, done: true }` |

## 3. Двобічний зв'язок: `next(value)`

`yield` — це **вираз**: його результат — аргумент наступного `next()`. Перший `next()` лише запускає генератор до першого `yield`, тому його аргумент нікуди не потрапляє.

```js
function* conversation() {
  const name = yield "What is your name?";
  const age = yield `Hello, ${name}! How old are you?`;
  return `${name} is ${age}`;
}
const chat = conversation();
console.log(chat.next("ignored").value);
console.log(chat.next("Ann").value);
console.log(chat.next(30));
```

```text
▶ What is your name?
▶ Hello, Ann! How old are you?
▶ { value: 'Ann is 30', done: true }
```

Так генератор стає **співпрограмою**: зовнішній код і генератор по черзі передають керування одне одному, обмінюючись значеннями. Генератор не знає, хто й коли його продовжить, — він лише описує послідовність кроків.

## 4. `return()` і `throw()`: керування ззовні

| Метод | Ефект |
|---|---|
| `gen.return(value)` | ніби в місці зупинки виконався `return value`: спрацьовують `finally`, генератор завершується |
| `gen.throw(error)` | ніби в місці зупинки кинули `error`: його може перехопити `try/catch` у генераторі |

```js
function* worker() {
  try {
    while (true) {
      try {
        const task = yield "ready";
        console.log("processing", task);
      } catch (e) {
        console.log("recovered from", e.message);
      }
    }
  } finally {
    console.log("cleanup");
  }
}
const w = worker();
w.next();
w.next("job-1");
w.throw(new Error("bad input"));
w.next("job-2");
console.log(w.return("stopped"), w.next());
```

```text
▶ processing job-1
▶ recovered from bad input
▶ processing job-2
▶ cleanup
▶ { value: 'stopped', done: true } { value: undefined, done: true }
```

- `throw` на **щойно створеному** генераторі не потрапляє в його `try` — тіло ще не почалося; помилка вилітає назовні, генератор завершується.
- `return` на щойно створеному генераторі завершує його без виконання тіла (і без `finally`).
- `finally` може «скасувати» `return`: якщо в ньому є `yield`, генератор зупиниться там; якщо `return` — значення замінить передане.

```js
function* stubborn() {
  try {
    yield 1;
  } finally {
    yield "cleanup step";
    console.log("finally done");
  }
}
const s = stubborn();
s.next();
console.log(s.return("early"), s.next(), s.next());

const fresh = stubborn();
try {
  fresh.throw(new Error("too early"));
} catch (e) {
  console.log(e.message, fresh.next());
}
```

```text
▶ finally done
▶ { value: 'cleanup step', done: false } { value: 'early', done: true } { value: undefined, done: true }
▶ too early { value: undefined, done: true }
```

Саме `return()` викликає `for...of` при `break` — тому `finally` в генераторі є надійним місцем для звільнення ресурсів ([iterator.md](../iterator/iterator.md)).

## 5. Делегування: `yield*`

`yield* iterable` по черзі видає всі елементи будь-якого iterable (масиву, рядка, іншого генератора). Делегування прозоре: `next(v)`, `throw` і `return` передаються внутрішньому ітератору, а **результатом виразу** `yield*` є значення `return` вкладеного генератора.

```js
function* inner() {
  const got = yield "inner-1";
  yield `inner got ${got}`;
  return "inner result";
}
function* outer() {
  yield "outer-start";
  const result = yield* inner();
  yield `outer received: ${result}`;
  yield* ["x", "y"];
}
const o = outer();
console.log(o.next().value, o.next().value, o.next("hey").value, o.next().value, [...o]);
```

```text
▶ outer-start inner-1 inner got hey outer received: inner result [ 'x', 'y' ]
```

`yield*` робить рекурсивні обходи природними: генератор обходу дерева викликає себе для кожного піддерева.

```js
function* walk(node, depth = 0) {
  yield `${"  ".repeat(depth)}${node.name}`;
  for (const child of node.children ?? []) yield* walk(child, depth + 1);
}
const fs = { name: "src", children: [{ name: "app.js" }, { name: "lib", children: [{ name: "util.js" }] }] };
console.log([...walk(fs)].join("\n"));
```

```text
▶ src
▶   app.js
▶   lib
▶     util.js
```

Глибока рекурсія через `yield*` має вартість: кожен рівень — окремий генератор, і видача одного елемента проходить через усі рівні вкладеності (O(глибина) на елемент). Для дуже глибоких структур (зв'язний список як дерево, тисячі рівнів) краще ітеративний обхід з явним стеком.

## 6. Генератори як ітератори

Генератор автоматично реалізує обидва протоколи ітерації, `return` і `throw`, тому будь-яку структуру даних роблять ітерованою методом-генератором.

```js
class Grid {
  constructor(width, height) {
    Object.assign(this, { width, height });
  }
  *cells() {
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) yield [x, y];
  }
  *neighbors(x, y) {
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < this.width && ny < this.height) yield [nx, ny];
    }
  }
  [Symbol.iterator]() {
    return this.cells();
  }
}
const grid = new Grid(3, 2);
console.log([...grid].length, [...grid.neighbors(0, 0)], grid.cells().filter(([x, y]) => x === y).toArray());
```

```text
▶ 6 [ [ 1, 0 ], [ 0, 1 ] ] [ [ 0, 0 ], [ 1, 1 ] ]
```

### Лінивість і нескінченні послідовності

```js
function* primes() {
  const found = [];
  for (let n = 2; ; n++) {
    if (found.every((p) => p * p > n || n % p !== 0)) {
      found.push(n);
      yield n;
    }
  }
}
console.log(primes().take(10).toArray(), primes().find((p) => p > 1000), primes().drop(99).next().value);
```

```text
▶ [
▶    2,  3,  5,  7, 11,
▶   13, 17, 19, 23, 29
▶ ] 1009 541
```

## 7. Генератори як скінченні автомати

Позиція в коді генератора **і є** станом: не потрібні змінна `state` і `switch` — перехід до наступного стану відбувається, коли виконання доходить до наступного `yield`.

```js
function* trafficLight() {
  while (true) {
    yield "green";
    yield "yellow";
    yield "red";
    yield "red+yellow";
  }
}
const light = trafficLight();
console.log(Array.from({ length: 6 }, () => light.next().value));

function* tokenizer() {
  let token = "";
  const tokens = [];
  while (true) {
    const ch = yield;
    if (ch === null) {
      if (token) tokens.push(token);
      return tokens;
    }
    if (/\s/.test(ch)) {
      if (token) tokens.push(token);
      token = "";
    } else token += ch;
  }
}
const lexer = tokenizer();
lexer.next();
for (const ch of "let  x = 42") lexer.next(ch);
console.log(lexer.next(null).value);
```

```text
▶ [ 'green', 'yellow', 'red', 'red+yellow', 'green', 'yellow' ]
▶ [ 'let', 'x', '=', '42' ]
```

Другий приклад — «push-парсер»: дані надходять по одному символу (наприклад, частинами з мережі), а генератор накопичує стан між порціями без жодних явних змінних стану.

## 8. Генератори й асинхронність

До появи `async/await` асинхронний код писали через генератори з «запускачем» (бібліотека `co`): генератор робить `yield проміс`, запускач чекає на проміс і повертає результат через `next(result)`, а помилку — через `throw(error)`. `async function` — це по суті вбудована версія цього механізму.

```js
function run(genFn, ...args) {
  return new Promise((resolve, reject) => {
    const gen = genFn(...args);
    const step = (method, arg) => {
      let result;
      try {
        result = gen[method](arg);
      } catch (e) {
        return reject(e);
      }
      if (result.done) return resolve(result.value);
      Promise.resolve(result.value).then(
        (v) => step("next", v),
        (e) => step("throw", e),
      );
    };
    step("next");
  });
}
const delay = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const total = await run(function* (base) {
  const a = yield delay(5, base);
  const b = yield delay(5, a * 2);
  try {
    yield Promise.reject(new Error("network"));
  } catch (e) {
    return `${a + b} (after ${e.message} error)`;
  }
}, 10);
console.log(total);
```

```text
▶ 30 (after network error)
```

Ця ідея досі жива: `redux-saga` описує побічні ефекти генераторами, що видають **описи** ефектів (`call`, `put`), а не самі проміси — такий код легко тестувати, крок за кроком перевіряючи, що генератор видає.

### Асинхронні генератори

`async function*` поєднує обидва світи: усередині можна використовувати `await`, а `yield` видає значення асинхронному ітератору. Споживається через `for await...of` або `Array.fromAsync`. Асинхронний генератор природно реалізує **зворотний тиск** (backpressure): наступна порція не запитується, поки споживач не обробив попередню.

```js
async function* readPages(fetchPage) {
  for (let page = 1; ; page++) {
    const { items, next } = await fetchPage(page);
    yield* items;
    if (!next) return;
  }
}
const calls = [];
const api = async (page) => (calls.push(page), { items: [`${page}a`, `${page}b`], next: page < 3 });
const firstThree = [];
for await (const item of readPages(api)) {
  firstThree.push(item);
  if (firstThree.length === 3) break;
}
const firstRunCalls = [...calls];
console.log(firstThree, firstRunCalls, await Array.fromAsync(readPages(api)));
```

```text
▶ [ '1a', '1b', '2a' ] [ 1, 2 ] [ '1a', '1b', '2a', '2b', '3a', '3b' ]
```

## 9. Продуктивність і обмеження

- Генератор — об'єкт, що зберігає кадр функції (локальні змінні, позицію). Виклик генераторної функції алокує цей об'єкт, кожен `next()` — відновлення кадру й об'єкт результату. V8 оптимізує генератори, але ручний ітератор чи звичайний цикл у гарячому коді швидші.
- `yield` можна писати лише безпосередньо в тілі генератора — **не** всередині вкладених звичайних функцій і callback-ів (`forEach((x) => yield x)` — синтаксична помилка). Використовуйте `for...of` або `yield*`.
- Генератор не можна «перемотати» чи скопіювати: щоб пройти послідовність знову, викличте генераторну функцію ще раз.
- Рекурсивний `yield*` на глибоких структурах дає O(глибина) накладних витрат на кожен елемент і може переповнити стек.

```js
function* deepChain(n) {
  if (n > 0) yield* deepChain(n - 1);
  yield n;
}
console.log(deepChain(100).take(3).toArray());
try {
  deepChain(20_000).next();
} catch (e) {
  console.log(e.name);
}
```

```text
▶ [ 0, 1, 2 ]
▶ RangeError
```

## 10. Генератор власноруч: автомат, у який його компілюють

Старі браузери генераторів не знали, і Babel перетворював їх на звичайні функції. Зробімо це руками — і «магія зупинки» зникне:

```js
function* original(limit) {
  let sum = 0;
  for (let i = 1; i <= limit; i++) {
    sum += (yield i) ?? 0;
  }
  return sum;
}

const compiled = (limit) => {
  let label = "start";
  let sum = 0;
  let i = 0;
  return {
    next(sent) {
      while (true) {
        switch (label) {
          case "start":
            i = 1;
            label = "check";
            break;
          case "check":
            if (i > limit) {
              label = "end";
              return { value: sum, done: true };
            }
            label = "resumed";
            return { value: i, done: false };
          case "resumed":
            sum += sent ?? 0;
            i++;
            label = "check";
            break;
          default:
            return { value: undefined, done: true };
        }
      }
    },
  };
};
const drive = (generator) => [undefined, 10, 20, 30, 40].map((sent) => JSON.stringify(generator.next(sent))).join(" ");
console.log(drive(original(3)) === drive(compiled(3)));
console.log(drive(compiled(3)));
```

```text
▶ true
▶ {"value":1,"done":false} {"value":2,"done":false} {"value":3,"done":false} {"value":60,"done":true} {"done":true}
```

Три перетворення: локальні змінні переїхали в замикання (вони мусять пережити зупинку); кожен `yield` став `return` плюс міткою «звідки продовжити»; цикл розпався на стрибки між мітками. `async/await` компілюють так само, лише `next` кличе проміс.

## 11. Обробники ефектів: опис замість дії

Генератор може не **робити** щось, а **попросити**. Що саме зробити — вирішує той, хто його виконує:

```js
const ask = (name) => ({ type: "ask", name });
const tell = (text) => ({ type: "tell", text });
const get = (url) => ({ type: "get", url });

function* greetUser() {
  const id = yield ask("userId");
  const user = yield get(`/users/${id}`);
  if (!user) {
    yield tell("Nobody here");
    return false;
  }
  yield tell(`Hello, ${user.name}`);
  return true;
}

const runSync = (generator, handlers) => {
  let step = generator.next();
  while (!step.done) {
    try {
      step = generator.next(handlers[step.value.type](step.value));
    } catch (error) {
      step = generator.throw(error);
    }
  }
  return step.value;
};
const runAsync = async (generator, handlers) => {
  let step = generator.next();
  while (!step.done) step = generator.next(await handlers[step.value.type](step.value));
  return step.value;
};

const printed = [];
const testHandlers = { ask: () => 7, get: ({ url }) => (url === "/users/7" ? { name: "Ann" } : null), tell: ({ text }) => void printed.push(text) };
console.log(runSync(greetUser(), testHandlers), printed);

const realHandlers = { ask: async () => 8, get: async () => null, tell: async ({ text }) => void printed.push(text) };
console.log(await runAsync(greetUser(), realHandlers), printed);
```

```text
▶ true [ 'Hello, Ann' ]
▶ false [ 'Hello, Ann', 'Nobody here' ]
```

Та сама логіка пройшла і **синхронно в тесті**, і **асинхронно**. Жодних моків: ефекти — звичайні дані. Так влаштовані `redux-saga` й `Effect`; у `async`-функції такого не зробити, бо `await` завжди чекає проміс і завжди відкладає.

## 12. Конвеєр, що проштовхує

Звичайно генератор **витягують**. Та завдяки `next(value)` його можна й **годувати**, і тоді ланцюжок працює у зворотний бік:

```js
const consumer = (generatorFunction) => (...args) => {
  const generator = generatorFunction(...args);
  generator.next();
  return generator;
};
const filterTo = consumer(function* (test, target) {
  try {
    while (true) {
      const value = yield;
      if (test(value)) target.next(value);
    }
  } finally {
    target.return();
  }
});
const batchTo = consumer(function* (size, target) {
  let batch = [];
  try {
    while (true) {
      batch.push(yield);
      if (batch.length === size) {
        target.next(batch);
        batch = [];
      }
    }
  } finally {
    if (batch.length) target.next(batch);
    target.return();
  }
});
const collectTo = consumer(function* (out) {
  try {
    while (true) out.push(yield);
  } finally {
    out.push("end");
  }
});
const received = [];
const pipeline = filterTo((x) => x % 2 === 1, batchTo(2, collectTo(received)));
for (let i = 1; i <= 9; i++) pipeline.next(i);
pipeline.return();
console.log(JSON.stringify(received));
```

```text
▶ [[1,3],[5,7],[9],"end"]
```

`return()` прокотився ланцюжком, і `batchTo` встиг віддати неповну пачку. Обгортка `consumer` робить перший `next()` за вас: інакше перше значення пропало б.

## 13. Пошук із поверненням

Генератор чудово описує **перебір**: `yield` на знайденому, а рекурсія `yield*` пробує далі.

```js
const queens = function* (n, row = 0, columns = 0, left = 0, right = 0, placed = []) {
  if (row === n) {
    yield [...placed];
    return;
  }
  for (let free = ~(columns | left | right) & ((1 << n) - 1); free !== 0; free &= free - 1) {
    const bit = free & -free;
    placed.push(31 - Math.clz32(bit));
    yield* queens(n, row + 1, columns | bit, (left | bit) << 1, (right | bit) >> 1, placed);
    placed.pop();
  }
};
const [first] = queens(8);
console.log(first, queens(8).reduce((n) => n + 1, 0));
console.log(first.map((c) => ".".repeat(c) + "Q" + ".".repeat(7 - c)).slice(0, 3).join("\n"));
```

```text
▶ [
▶   0, 4, 7, 5,
▶   2, 6, 1, 3
▶ ] 92
▶ Q.......
▶ ....Q...
▶ .......Q
```

Та сама функція дає і **перший** розв'язок (решту не обчислено), і **кількість** усіх, і **перебір** по одному. Зі звичайною рекурсією це були б три різні функції або параметр-колбек. Зайняті стовпці й діагоналі лежать у бітах: діагональ на наступному рядку просто зсувається.

## 14. Генератор і `using`: ресурс на час обходу

`finally` у генераторі спрацьовує і після повного обходу, і після `break`. Оголошення `using` робить те саме без `try`, а кілька ресурсів закриває у зворотному порядку:

```js
const open = (name) => ({ name, [Symbol.dispose]: () => console.log("close", name) });

function* lines() {
  using file = open("file");
  using lock = open("lock");
  yield `${file.name} line 1`;
  yield `${lock.name} line 2`;
}

for (const line of lines()) {
  console.log(line);
  break;
}
```

```text
▶ file line 1
▶ close lock
▶ close file
```

Тонкість: ресурси відкриваються лише після **першого** `next()`. Генератор, який створили й не почали обходити, нічого не відкрив і нічого не закриє:

```js
const make = function* () {
  try {
    yield 1;
  } finally {
    console.log("cleanup");
  }
};
const untouched = make();
console.log(untouched.return("x"), untouched.next());
const started = make();
started.next();
console.log(started.return("y"));
```

```text
▶ { value: 'x', done: true } { value: undefined, done: true }
▶ cleanup
▶ { value: 'y', done: true }
```

## Кілька способів зрозуміти

**1. Як функція з закладкою.** Звичайна функція виконується від початку до кінця за один виклик. Генератор — як книга із закладкою: `next()` читає до наступного `yield`, кладе закладку, і наступного разу продовжує з того самого місця з тими самими локальними змінними.

**2. Як фабрика ітераторів.** `function*` — найкоротший спосіб написати ітератор: не треба вручну зберігати стан, писати `next`, `return` і `[Symbol.iterator]`. Цикл з `yield` усередині — це опис послідовності, а не її обчислення.

**3. Як співпрограма.** Генератор і викликач — дві «нитки» виконання, що добровільно передають керування одна одній через `yield` і `next`, обмінюючись значеннями в обидва боки. Немає паралельності — лише чергування, тому немає й гонок даних.

**4. Як скінченний автомат без змінної стану.** Місце, де зупинився генератор, і є поточним станом; код між `yield` — переходи. Звідси природність генераторів для парсерів, протоколів, діалогів і анімацій, які інакше вимагали б громіздкого `switch (state)`.

### Ключовий приклад: усі ключі вкладеного об'єкта — трьома способами

```js
const config = { db: { host: "x", port: 1 }, log: { level: "info", file: { path: "a" } }, debug: true };

const collect = (node, prefix = "") => Object.entries(node).flatMap(([k, v]) => (Object(v) === v ? collect(v, `${prefix}${k}.`) : [prefix + k]));
console.log("array:", collect(config));

const visit = (node, callback, prefix = "") => {
  for (const [k, v] of Object.entries(node)) {
    if (Object(v) === v) visit(v, callback, `${prefix}${k}.`);
    else callback(prefix + k);
  }
};
let count = 0;
visit(config, () => count++);
console.log("callback:", count);

const paths = function* (node, prefix = "") {
  for (const [k, v] of Object.entries(node)) {
    if (Object(v) === v) yield* paths(v, `${prefix}${k}.`);
    else yield prefix + k;
  }
};
console.log("generator:", paths(config).find((path) => path.startsWith("log")), [...paths(config)].length);
```

```text
▶ array: [ 'db.host', 'db.port', 'log.level', 'log.file.path', 'debug' ]
▶ callback: 5
▶ generator: log.level 5
```

- **Масив** ✓ — найпростіше, якщо потрібні всі.
- **Колбек** ✓ — без проміжних масивів, найшвидше; але зупинитися посередині можна лише винятком або домовленістю про `return false`.
- **Генератор** ✓ — споживач сам вирішує, скільки взяти, і користується `find`, `take`, `for...of`.

**Урок:** генератор відділяє **«як обійти»** від **«що зробити й коли спинитися»**. Якщо спинятися не треба й дані малі, виграшу немає.

### Передбачте

1. `function* g() { return 1; }` — `[...g()]`. 2. `function* g() { const x = yield 1; yield x; }`, `[...g()]`. 3. `[1, 2].forEach((x) => { yield x; })` у генераторі.

*Міркування:* 1 — `[]`: значення `return` розгортання відкидає. 2 — `[1, undefined]`: розгортання кличе `next()` без аргументу. 3 — `SyntaxError`: `yield` усередині звичайної функції заборонений.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| очікувати, що виклик генератора виконає тіло | нічого не відбувається | викликати `next()` або обійти `for...of` |
| передавати дані в перший `next(value)` | значення губиться | перший `next()` — запуск; дані — з другого |
| `yield` у callback (`forEach`, `map`) | `SyntaxError` | `for...of` або `yield*` |
| стрілковий генератор `*() => {}` | `SyntaxError` | `function*` або метод `*name() {}` |
| `new genFn()` | `TypeError: not a constructor` | звичайний виклик |
| обійти той самий генератор двічі | другий прохід порожній | викликати функцію знову |
| очікувати значення `return` у `for...of` | ігнорується | `yield` його або ручний `next` |
| ресурс без `try/finally` у генераторі | не звільняється при `break` | `finally` з прибиранням |
| `gen.next()` зсередини самого генератора | `TypeError: Generator is already running` | рекурсія через новий генератор або `yield*` |
| `[...infinite()]` | зависання | `take(n)` перед матеріалізацією |
| глибокий рекурсивний `yield*` | повільно й `RangeError` | явний стек |
| `yield` у `finally` | `return()` не завершує генератор одразу | не робити `yield` у `finally` |

## Шпаргалка

```js
function* gen() { const x = yield value; yield* iterable; return result; }
const g = gen()  g.next(v) → { value, done }  g.return(v)  g.throw(err)  [...g]  for (const x of g)
перший next(v): v ігнорується; yield-вираз отримує аргумент наступного next
result = yield* other() — отримує return вкладеного; next/throw/return передаються всередину
*[Symbol.iterator]() { ... }  async *[Symbol.asyncIterator]() { ... }  for await (const x of asyncGen())
try { ... } finally { cleanup }  — виконується при break / return() / throw()
стани: suspendedStart → suspendedYield ⇄ executing → completed
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const log = [];
function* g() {
  log.push("start");
  yield 1;
  log.push("end");
}
const it = g();
log.push("created");
it.next();
console.log(log);
```

**2.** Що виведе код?

```js
function* g() {
  yield "a";
  return "b";
}
const it = g();
console.log(it.next(), it.next(), it.next(), [...g()]);
```

**3.** Що виведе код?

```js
function* g() {
  const x = yield 1;
  const y = yield x * 2;
  return x + y;
}
const it = g();
console.log(it.next(100).value, it.next(5).value, it.next(7));
```

**4.** Що виведе код?

```js
function* g() {
  const x = yield;
  console.log("x =", x);
}
const it = g();
it.next();
it.next();
console.log(it.next());
```

**5.** Що виведе код?

```js
function* count() {
  let i = 0;
  while (true) yield i++;
}
const a = count();
const b = count();
a.next();
a.next();
console.log(a.next().value, b.next().value, count().take(3).toArray());
```

**6.** Що виведе код?

```js
function* g() {
  yield 1;
}
console.log(typeof g, typeof g(), g.constructor.name, g()[Symbol.iterator]().next());
new g();
```

**7.** Що виведе код?

```js
const obj = {
  *items() {
    yield* [1, 2];
  },
  *[Symbol.iterator]() {
    yield "x";
  },
};
class C {
  static *range(n) {
    for (let i = 0; i < n; i++) yield i;
  }
}
console.log([...obj.items()], [...obj], [...C.range(3)]);
```

**8.** Що виведе код?

```js
function* g() {
  yield 1;
  yield 2;
  yield 3;
}
const it = g();
for (const x of it) {
  if (x === 2) break;
}
console.log(it.next(), [...it]);
```

**9.** Що виведе код?

```js
function* g() {
  yield 1;
  yield 2;
}
const it = g();
const [first] = it;
console.log(first, it.next());
```

**10.** Що виведе код?

```js
function* letters() {
  yield* "ab";
  yield* ["c"];
  yield* new Set(["d", "d"]);
}
console.log([...letters()].join(""), Array.from(letters(), (l) => l.toUpperCase()));
```

### Рівень 2. return, throw, finally

**11.** Що виведе код?

```js
function* g() {
  try {
    yield 1;
    yield 2;
  } finally {
    console.log("finally");
  }
}
const it = g();
it.next();
console.log(it.return(42), it.next());
```

**12.** Що виведе код?

```js
function* g() {
  try {
    yield 1;
  } finally {
    console.log("cleanup");
  }
}
const fresh = g();
console.log(fresh.return("x"), fresh.next());
```

**13.** Що виведе код?

```js
function* g() {
  while (true) {
    try {
      yield "waiting";
    } catch (e) {
      console.log("caught", e);
    }
  }
}
const it = g();
it.next();
console.log(it.throw("oops"), it.throw("again").value);
```

**14.** Що виведе код?

```js
function* g() {
  try {
    yield 1;
  } catch (e) {
    console.log("inside catch");
  }
}
const it = g();
console.log("before throw");
it.throw(new Error("not started"));
```

**15.** Що виведе код?

```js
function* g() {
  yield 1;
  yield 2;
}
const it = g();
it.next();
try {
  it.throw(new Error("boom"));
} catch (e) {
  console.log("outside:", e.message);
}
console.log(it.next());
```

**16.** Що виведе код?

```js
function* g() {
  try {
    yield 1;
  } finally {
    return "from finally";
  }
}
const it = g();
it.next();
console.log(it.return("requested"));
```

**17.** Що виведе код?

```js
function* g() {
  try {
    yield 1;
  } finally {
    yield "finally yield";
  }
}
const it = g();
it.next();
console.log(it.return("r"), it.next(), it.next());
```

**18.** Що виведе код?

```js
const log = [];
function* resource(name) {
  log.push(`open ${name}`);
  try {
    yield* [1, 2, 3];
  } finally {
    log.push(`close ${name}`);
  }
}
for (const x of resource("A")) if (x === 2) break;
[...resource("B")];
const [one] = resource("C");
console.log(log, one);
```

**19.** Що виведе код?

```js
function* g() {
  it.next();
}
const it = g();
it.next();
```

**20.** Що виведе код?

```js
function* g() {
  let received = [];
  try {
    while (true) received.push(yield received.length);
  } finally {
    console.log("received:", received);
  }
}
const it = g();
it.next();
it.next("a");
it.next("b");
console.log(it.return().done);
```

### Рівень 3. yield* і делегування

**21.** Що виведе код?

```js
function* inner() {
  yield "i1";
  return "inner-result";
}
function* outer() {
  const r = yield* inner();
  yield r;
}
console.log([...outer()], [...inner()]);
```

**22.** Що виведе код?

```js
function* inner() {
  const a = yield "first";
  return a.toUpperCase();
}
function* outer() {
  const result = yield* inner();
  return `outer: ${result}`;
}
const it = outer();
console.log(it.next().value, it.next("sent"));
```

**23.** Що виведе код?

```js
function* inner() {
  try {
    yield 1;
  } catch (e) {
    yield `inner caught ${e}`;
  }
}
function* outer() {
  yield* inner();
  yield "outer continues";
}
const it = outer();
it.next();
console.log(it.throw("E").value, it.next().value, it.next().done);
```

**24.** Що виведе код?

```js
const log = [];
function* inner() {
  try {
    yield 1;
    yield 2;
  } finally {
    log.push("inner finally");
  }
}
function* outer() {
  try {
    yield* inner();
  } finally {
    log.push("outer finally");
  }
}
for (const x of outer()) break;
console.log(log);
```

**25.** Що виведе код?

```js
function* flatten(arr) {
  for (const x of arr) {
    if (Array.isArray(x)) yield* flatten(x);
    else yield x;
  }
}
console.log([...flatten([1, [2, [3, [4]], 5], [[6]]])]);
```

**26.** Що виведе код?

```js
function* a() {
  yield 1;
  return "A";
}
function* b() {
  yield 2;
  return "B";
}
function* both() {
  const results = [yield* a(), yield* b()];
  return results;
}
const it = both();
console.log(it.next(), it.next(), it.next());
```

### Рівень 4. Застосування

**27.** Що виведе код?

```js
function* fib() {
  let [a, b] = [0, 1];
  while (true) {
    yield a;
    [a, b] = [b, a + b];
  }
}
console.log(fib().take(10).toArray(), fib().find((n) => n > 1000), fib().drop(20).next().value);
```

**28.** Що виведе код?

```js
function* cycle(items) {
  while (true) yield* items;
}
const colors = cycle(["red", "green"]);
console.log(Array.from({ length: 5 }, () => colors.next().value), cycle([]).take(0).toArray());
```

**29.** Що виведе код?

```js
function* idGenerator(prefix) {
  let id = 1;
  while (true) {
    const reset = yield `${prefix}-${id}`;
    id = reset ? 1 : id + 1;
  }
}
const ids = idGenerator("user");
console.log(ids.next().value, ids.next().value, ids.next(true).value, ids.next().value);
```

**30.** Що виведе код?

```js
function* average() {
  let sum = 0;
  let count = 0;
  let avg;
  while (true) {
    const value = yield avg;
    sum += value;
    count++;
    avg = sum / count;
  }
}
const avg = average();
avg.next();
console.log([10, 20, 60].map((v) => avg.next(v).value));
```

**31.** Що виведе код?

```js
const order = [];
async function* ticks() {
  for (let i = 1; i <= 3; i++) {
    await null;
    order.push(`produce ${i}`);
    yield i;
  }
}
for await (const t of ticks()) {
  order.push(`consume ${t}`);
  if (t === 2) break;
}
console.log(order);
```

**32.** Що виведе код?

```js
async function* source() {
  try {
    yield "a";
    yield "b";
  } finally {
    console.log("source closed");
  }
}
const it = source();
console.log(await it.next(), await it.return("stop"), await it.next());
```

### Рівень 5. Питання

**33.** Що відбувається при виклику генераторної функції і в якому порядку виконується її тіло?

**34.** Чому аргумент першого `next()` ігнорується і як це обійти, якщо генератору потрібні початкові дані?

**35.** Як працюють `return()` і `throw()` генератора і яку роль у них відіграє `finally`?

**36.** Чим `yield*` відрізняється від циклу `for (const x of inner) yield x`?

**37.** Як генератори пов'язані з `async/await` і де генератори досі корисні в асинхронному коді?

**38.** Які обмеження й витрати мають генератори і коли краще написати ітератор вручну?

### Рівень 6. Практика

**39.** Напишіть генератори `map`, `filter`, `takeWhile` і `enumerate`, що працюють з будь-яким iterable, і складіть з них конвеєр: пари `[index, word]` для слів, коротших за 6 літер, з тексту, доки не трапиться слово `"stop"`.

**40.** Реалізуйте бінарне дерево пошуку з методом `insert` і генераторами `inorder()` (рекурсивно через `yield*`) та `inorderIterative()` (з явним стеком). Перевірте, що обидва дають однаковий результат, і що ітеративний варіант працює на виродженому дереві з 20 000 вузлів.

**41.** Напишіть `permutations(items)` і `combinations(items, k)` як генератори (рекурсивно, з `yield*`), і виведіть кількість перестановок 5 елементів, перші три комбінації з 5 по 3 та перевірку, що генератор не створює всі результати наперед (через `take`).

**42.** Реалізуйте запускач `run(genFn)` для «async через генератори»: генератор робить `yield` промісів або масивів промісів (масив чекається паралельно), запускач повертає проміс результату й прокидає помилки всередину генератора через `throw`.

**43.** Напишіть генератор-парсер CSV `csvParser()`, що отримує рядок файлу частинами (`next(chunk)`, `next(null)` для кінця) і видає (`yield`) масиви полів для кожного завершеного рядка. Дані можуть розриватися посеред рядка.

**44.** Напишіть генератор `retry(task, { attempts, delays })` для використання з `for...of`: кожна ітерація — спроба, генератор видає `{ attempt, wait }`, а споживач повідомляє результат через `next(success)`. Покажіть журнал для задачі, що вдається з третьої спроби.

**45.** Напишіть асинхронний генератор `batch(source, size)`, що групує елементи асинхронного джерела в пакети по `size` і видає неповний пакет при завершенні джерела. Перевірте на джерелі з 7 елементами й `size = 3`.

**46.** Реалізуйте кооперативний планувальник `schedule(...tasks)`: кожна задача — генератор, що робить `yield` після кожного кроку; планувальник виконує задачі по черзі (round-robin), поки всі не завершаться, і повертає журнал кроків.

**47.** Напишіть генератор `walkObject(obj)`, що обходить вкладені об'єкти й масиви та видає `[path, value]` для кожного листа (примітива), і використайте його з Iterator helpers, щоб знайти всі шляхи до чисел, більших за 10.

**48.** Напишіть генератор `slidingSum(iterable, k)`, що видає суми кожного вікна довжини `k` за O(1) на крок (тримаючи чергу останніх k елементів), і застосуйте його до нескінченної послідовності квадратів.

**49.** Напишіть асинхронний генератор `withTimeout(source, ms)`, що пропускає елементи асинхронного джерела, але завершується (і закриває джерело через `return()`), якщо наступний елемент не надійшов за `ms` мілісекунд.

**50.** Порівняйте швидкість обходу 2 000 000 чисел трьома способами: звичайний `for`, ручний ітератор-об'єкт і генератор. Виведіть, чи суми однакові, і чи звичайний цикл швидший за генератор.

### Рівень 7. Глибше

**51.** Перепишіть генератор `a, b, a, b…` без `yield`.

```js
const toggle = () => {
  let on = false;
  return {
    next: () => ({ value: (on = !on) ? "a" : "b", done: false }),
    [Symbol.iterator]() {
      return this;
    },
  };
};
console.log(Iterator.from(toggle()).take(4).toArray());
```

**52.** Що виведе `finally` з `yield` під час `break`?

```js
const g = function* () {
  try {
    yield 1;
    yield 2;
  } finally {
    yield "extra";
  }
};
const it = g();
for (const x of it) {
  console.log(x);
  break;
}
console.log(it.next(), it.next());
```

**53.** Перевірте кроки ефектів без виконавця.

```js
const flow = function* () {
  const id = yield { ask: "id" };
  yield { tell: `got ${id}` };
};
const it = flow();
console.log(it.next().value, it.next(5).value, it.next().done);
```

**54.** Розв'яжіть «монети»: усі способи набрати суму.

```js
const ways = function* (sum, coins, chosen = []) {
  if (sum === 0) return void (yield [...chosen]);
  for (const [i, c] of coins.entries()) if (c <= sum) yield* ways(sum - c, coins.slice(i), [...chosen, c]);
};
console.log(JSON.stringify([...ways(5, [5, 2, 1])]));
```

**55.** Нескінченна послідовність Коллатца до одиниці — довжина для 27.

```js
const collatz = function* (n) {
  while (n !== 1) {
    yield n;
    n = n % 2 ? 3 * n + 1 : n / 2;
  }
  yield 1;
};
console.log(
  collatz(27).reduce((c) => c + 1, 0),
  collatz(6).toArray().join(" "),
);
```

**56.** Напишіть `interleave`: по одному з кожного джерела, доки є хоч одне.

```js
const interleave = function* (...its) {
  let live = its.map((i) => i[Symbol.iterator]());
  while (live.length) {
    const next = [];
    for (const i of live) {
      const r = i.next();
      if (!r.done) {
        yield r.value;
        next.push(i);
      }
    }
    live = next;
  }
};
console.log([...interleave("abc", [1], "xy")].join(""));
```

**57.** Чому рекурсивний `yield*` на глибині `h` коштує O(h) на елемент і як зробити O(1)?

```js
const inorder = function* (root) {
  const stack = [];
  for (let n = root; n || stack.length; n = n.right) {
    for (; n; n = n.left) stack.push(n);
    n = stack.pop();
    yield n.v;
  }
};
console.log([...inorder({ v: 2, left: { v: 1 }, right: { v: 3 } })]);
```

**58.** Генератор-ідентифікатор, що вміє скидатися повідомленням.

```js
const ids = function* () {
  let n = 1;
  while (true) n = (yield n) === "reset" ? 1 : n + 1;
};
const it = ids();
console.log(it.next().value, it.next().value, it.next("reset").value, it.next().value);
```

**59.** Що виведе код?

```js
function* g() {
  try { yield 1; } finally { yield 2; }
}
const it = g();
it.next();
console.log(it.return(9), it.next(), it.next());
```

### Відповіді

1. `▶ [ 'created', 'start' ]`

2. `▶ { value: 'a', done: false } { value: 'b', done: true } { value: undefined, done: true } [ 'a' ]`

3. `▶ 1 10 { value: 12, done: true }`

4. Результат:

   ```text
   ▶ x = undefined
   ▶ { value: undefined, done: true }
   ```

5. `▶ 2 0 [ 0, 1, 2 ]`

6. Результат:

   ```text
   ▶ function object GeneratorFunction { value: 1, done: false }
   💥 TypeError: g is not a constructor
   ```

7. `▶ [ 1, 2 ] [ 'x' ] [ 0, 1, 2 ]`

8. `▶ { value: undefined, done: true } []`

9. `▶ 1 { value: undefined, done: true }`

10. `▶ abcd [ 'A', 'B', 'C', 'D' ]`

11. Результат:

   ```text
   ▶ finally
   ▶ { value: 42, done: true } { value: undefined, done: true }
   ```

12. `▶ { value: 'x', done: true } { value: undefined, done: true }`

13. Результат:

   ```text
   ▶ caught oops
   ▶ caught again
   ▶ { value: 'waiting', done: false } waiting
   ```

14. Результат:

   ```text
   ▶ before throw
   💥 Error: not started
   ```

15. Результат:

   ```text
   ▶ outside: boom
   ▶ { value: undefined, done: true }
   ```

16. `▶ { value: 'from finally', done: true }`

17. `▶ { value: 'finally yield', done: false } { value: 'r', done: true } { value: undefined, done: true }`

18. `▶ [ 'open A', 'close A', 'open B', 'close B', 'open C', 'close C' ] 1`

19. `💥 TypeError: Generator is already running`

20. Результат:

   ```text
   ▶ received: [ 'a', 'b' ]
   ▶ true
   ```

21. `▶ [ 'i1', 'inner-result' ] [ 'i1' ]`

22. `▶ first { value: 'outer: SENT', done: true }`

23. `▶ inner caught E outer continues true`

24. `▶ [ 'inner finally', 'outer finally' ]`

25. `▶ [ 1, 2, 3, 4, 5, 6 ]`

26. `▶ { value: 1, done: false } { value: 2, done: false } { value: [ 'A', 'B' ], done: true }`

27. Результат:

   ```text
   ▶ [
   ▶   0, 1,  1,  2,  3,
   ▶   5, 8, 13, 21, 34
   ▶ ] 1597 6765
   ```

28. `▶ [ 'red', 'green', 'red', 'green', 'red' ] []`

29. `▶ user-1 user-2 user-1 user-2`

30. `▶ [ 10, 15, 30 ]`

31. `▶ [ 'produce 1', 'consume 1', 'produce 2', 'consume 2' ]`

32. Результат:

   ```text
   ▶ source closed
   ▶ { value: 'a', done: false } { value: 'stop', done: true } { value: undefined, done: true }
   ```

33. Виклик генераторної функції не виконує жодного рядка тіла: він створює об'єкт-генератор у стані «призупинено на початку» з власною копією аргументів і локальних змінних. Тіло починає виконуватися з першим викликом `next()` і йде до першого `yield`: значення після `yield` повертається як `{ value, done: false }`, а виконання завмирає разом з усіма локальними змінними й позицією. Наступний `next(v)` продовжує з того самого місця, причому вираз `yield` отримує значення `v`. Коли тіло доходить до `return` або кінця, генератор повертає `{ value: returnValue, done: true }` і переходить у завершений стан, у якому кожен `next()` повертає `{ value: undefined, done: true }`. Кожен виклик функції створює незалежний генератор.

34. Значення, передане в `next(v)`, стає результатом того `yield`, на якому генератор зараз стоїть. Перед першим `next()` генератор ще не дійшов до жодного `yield` — він стоїть на початку тіла, — тож значення просто нікуди передати, і специфікація його відкидає. Початкові дані передають аргументами генераторної функції (`gen(config)`), а для співпрограм, що отримують потік значень, роблять «праймінг»: викликають `next()` один раз, щоб дійти до першого `yield`, і лише потім надсилають дані. Часто цей крок ховають в обгортку, яка створює генератор, одразу викликає `next()` і повертає його.

35. `gen.return(value)` діє так, ніби в місці поточного `yield` виконався оператор `return value`: управління проходить через усі вкладені блоки `finally`, після чого генератор завершується з `{ value, done: true }`. `gen.throw(error)` діє так, ніби в місці `yield` було кинуто `error`: якщо навколо є `try/catch`, генератор його перехоплює й продовжує до наступного `yield`, значення якого і повертає `throw`; якщо ні — помилка вилітає з виклику `throw`, а генератор завершується. Якщо генератор ще не стартував, обидва методи завершують його без виконання тіла (`throw` при цьому кидає помилку назовні). `finally` гарантує прибирання ресурсів при `break` у `for...of`, `return()` ззовні чи помилці; проте `yield` чи `return` усередині `finally` змінюють результат — генератор може зупинитися ще раз або повернути інше значення.

36. Обидва видають ті самі елементи, але `yield*` — повне делегування протоколу: значення з `next(v)` передаються у вкладений генератор (у циклі вони б потрапили в зовнішній `yield` і загубилися), `throw(e)` передається всередину, і вкладений генератор може його перехопити, `return()` закриває вкладений генератор, виконуючи його `finally`. Крім того, вираз `yield*` повертає значення `return` вкладеного генератора, тоді як `for...of` це значення ігнорує. Тому для композиції співпрограм, рекурсивних обходів і будь-якого коду, де важлива двобічна комунікація чи прибирання, використовують `yield*`; цикл підходить, коли треба трансформувати чи фільтрувати елементи по дорозі.

37. `async function` — по суті вбудована версія схеми «генератор + запускач»: генератор робить `yield promise`, запускач чекає на проміс і продовжує генератор через `next(result)` або `throw(error)`. Бібліотека `co` і Koa 1 працювали саме так, а `async/await` зробив це частиною мови з кращою продуктивністю й стеками викликів. Генератори досі корисні там, де потрібен контроль над кожним кроком: `redux-saga` видає описи ефектів (`call(api)`, `put(action)`), які інтерпретує middleware, що дає скасування, гонки й тести без моків (перевіряють послідовність видаваних ефектів); анімації й ігрові скрипти, що виконуються покроково між кадрами; планувальники кооперативної багатозадачності. Асинхронні генератори (`async function*`) — стандартний спосіб описати потік даних зі зворотним тиском.

38. Генератор — окремий об'єкт з власним кадром виконання: виклик алокує його, кожен `next()` відновлює кадр і створює об'єкт результату, тому в гарячих циклах генератори повільніші за звичайні цикли й ручні ітератори, хоча V8 їх оптимізує. `yield` дозволений лише безпосередньо в тілі генератора, не в callback-ах; генератор одноразовий і не копіюється; рекурсивний `yield*` додає O(глибина) роботи на кожен елемент і може переповнити стек на глибоких структурах. Ручний ітератор (об'єкт з `next`) варто писати для вбудовуваних структур даних з дуже частою ітерацією, коли потрібен максимальний контроль над алокаціями, для дуже глибоких обходів (з явним стеком) і коли ітератор має додаткові методи чи стан, доступний ззовні. У решті випадків генератор виграє читабельністю й автоматичною підтримкою `return`/`throw`/`finally`.

39. Один з розв'язків:

   ```js
   function* map(iterable, fn) {
     for (const x of iterable) yield fn(x);
   }

   function* filter(iterable, pred) {
     for (const x of iterable) if (pred(x)) yield x;
   }

   function* takeWhile(iterable, pred) {
     for (const x of iterable) {
       if (!pred(x)) return;
       yield x;
     }
   }

   function* enumerate(iterable, start = 0) {
     let i = start;
     for (const x of iterable) yield [i++, x];
   }

   const text = "Generators make lazy pipelines simple stop never reached";
   const words = map(text.split(" "), (w) => w.toLowerCase());
   const result = enumerate(filter(takeWhile(words, (w) => w !== "stop"), (w) => w.length < 6), 1);
   console.log([...result]);
   ```

   Перевірка:

   ```text
   ▶ [ [ 1, 'make' ], [ 2, 'lazy' ] ]
   ```

40. Один з розв'язків:

   ```js
   class BST {
     root = null;

     insert(value) {
       const node = { value, left: null, right: null };
       if (!this.root) {
         this.root = node;
         return this;
       }
       let cur = this.root;
       while (true) {
         const side = value < cur.value ? "left" : "right";
         if (!cur[side]) {
           cur[side] = node;
           return this;
         }
         cur = cur[side];
       }
     }

     *inorder(node = this.root) {
       if (!node) return;
       yield* this.inorder(node.left);
       yield node.value;
       yield* this.inorder(node.right);
     }

     *inorderIterative() {
       const stack = [];
       let cur = this.root;
       while (cur || stack.length) {
         while (cur) {
           stack.push(cur);
           cur = cur.left;
         }
         cur = stack.pop();
         yield cur.value;
         cur = cur.right;
       }
     }
   }

   const tree = new BST();
   [5, 3, 8, 1, 4, 9, 7].forEach((v) => tree.insert(v));
   console.log([...tree.inorder()], [...tree.inorderIterative()].join() === [...tree.inorder()].join());

   const chain = new BST();
   for (let i = 0; i < 20_000; i++) chain.insert(i);
   console.log(chain.inorderIterative().reduce((a, b) => a + b, 0));
   try {
     chain.inorder().reduce((a, b) => a + b, 0);
   } catch (e) {
     console.log("recursive:", e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   1, 3, 4, 5,
   ▶   7, 8, 9
   ▶ ] true
   ▶ 199990000
   ▶ recursive: RangeError
   ```

41. Один з розв'язків:

   ```js
   function* permutations(items) {
     if (items.length <= 1) {
       yield [...items];
       return;
     }
     for (let i = 0; i < items.length; i++) {
       const rest = [...items.slice(0, i), ...items.slice(i + 1)];
       for (const perm of permutations(rest)) yield [items[i], ...perm];
     }
   }

   function* combinations(items, k, start = 0, prefix = []) {
     if (prefix.length === k) {
       yield prefix;
       return;
     }
     for (let i = start; i < items.length; i++) yield* combinations(items, k, i + 1, [...prefix, items[i]]);
   }

   let produced = 0;
   const counted = (function* () {
     for (const p of permutations([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])) {
       produced++;
       yield p;
     }
   })();
   console.log([...permutations("abcde")].length, combinations([..."abcde"], 3).take(3).map((c) => c.join("")).toArray(), counted.take(2).toArray().length, produced);
   ```

   Перевірка:

   ```text
   ▶ 120 [ 'abc', 'abd', 'abe' ] 2 2
   ```

42. Один з розв'язків:

   ```js
   function run(genFn) {
     return new Promise((resolve, reject) => {
       const gen = genFn();
       const step = (method, arg) => {
         let r;
         try {
           r = gen[method](arg);
         } catch (e) {
           reject(e);
           return;
         }
         if (r.done) {
           resolve(r.value);
           return;
         }
         const awaited = Array.isArray(r.value) ? Promise.all(r.value) : Promise.resolve(r.value);
         awaited.then(
           (v) => step("next", v),
           (e) => step("throw", e),
         );
       };
       step("next");
     });
   }

   const delay = (ms, v, fail) => new Promise((res, rej) => setTimeout(() => (fail ? rej(new Error(v)) : res(v)), ms));
   const result = await run(function* () {
     const user = yield delay(5, "ann");
     const [posts, likes] = yield [delay(10, 3), delay(5, 7)];
     let profile;
     try {
       profile = yield delay(1, "profile service down", true);
     } catch (e) {
       profile = `fallback (${e.message})`;
     }
     return { user, posts, likes, profile };
   });
   console.log(result);
   await run(function* () {
     yield delay(1, "fatal", true);
   }).catch((e) => console.log("rejected:", e.message));
   ```

   Перевірка:

   ```text
   ▶ {
   ▶   user: 'ann',
   ▶   posts: 3,
   ▶   likes: 7,
   ▶   profile: 'fallback (profile service down)'
   ▶ }
   ▶ rejected: fatal
   ```

43. Один з розв'язків:

   ```js
   function* csvParser() {
     let buffer = "";
     let ready = [];
     while (true) {
       const chunk = yield ready;
       ready = [];
       if (chunk === null) {
         if (buffer) ready.push(buffer.split(","));
         buffer = "";
         yield ready;
         return;
       }
       buffer += chunk;
       const lines = buffer.split("\n");
       buffer = lines.pop();
       for (const line of lines) if (line) ready.push(line.split(","));
     }
   }

   const parser = csvParser();
   parser.next();
   const rows = [];
   for (const chunk of ["name,age\nAn", "n,30\nBo", "b,2", "5\nCid,4", "0", null]) rows.push(...parser.next(chunk).value);
   console.log(rows);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   [ 'name', 'age' ],
   ▶   [ 'Ann', '30' ],
   ▶   [ 'Bob', '25' ],
   ▶   [ 'Cid', '40' ]
   ▶ ]
   ```

44. Один з розв'язків:

   ```js
   function* retry(attempts, delays) {
     for (let attempt = 1; attempt <= attempts; attempt++) {
       const wait = attempt === 1 ? 0 : delays[Math.min(attempt - 2, delays.length - 1)];
       const success = yield { attempt, wait };
       if (success) return `succeeded on attempt ${attempt}`;
     }
     return "gave up";
   }

   function simulate(succeedOn, attempts) {
     const log = [];
     const r = retry(attempts, [100, 200, 400]);
     let step = r.next();
     while (!step.done) {
       const { attempt, wait } = step.value;
       const ok = attempt === succeedOn;
       log.push(`#${attempt} after ${wait}ms: ${ok ? "ok" : "fail"}`);
       step = r.next(ok);
     }
     return [log, step.value];
   }

   console.log(simulate(3, 5));
   console.log(simulate(99, 4)[1]);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   [
   ▶     '#1 after 0ms: fail',
   ▶     '#2 after 100ms: fail',
   ▶     '#3 after 200ms: ok'
   ▶   ],
   ▶   'succeeded on attempt 3'
   ▶ ]
   ▶ gave up
   ```

45. Один з розв'язків:

   ```js
   async function* batch(source, size) {
     let current = [];
     for await (const item of source) {
       current.push(item);
       if (current.length === size) {
         yield current;
         current = [];
       }
     }
     if (current.length) yield current;
   }

   async function* events(n) {
     for (let i = 1; i <= n; i++) {
       await new Promise((r) => setTimeout(r, 1));
       yield `e${i}`;
     }
   }

   console.log(await Array.fromAsync(batch(events(7), 3)), await Array.fromAsync(batch(events(0), 3)));
   ```

   Перевірка:

   ```text
   ▶ [ [ 'e1', 'e2', 'e3' ], [ 'e4', 'e5', 'e6' ], [ 'e7' ] ] []
   ```

46. Один з розв'язків:

   ```js
   function schedule(...tasks) {
     const log = [];
     const queue = tasks.map(([name, gen]) => ({ name, gen }));
     while (queue.length) {
       const task = queue.shift();
       const { value, done } = task.gen.next();
       if (done) {
         log.push(`${task.name} done${value !== undefined ? ` (${value})` : ""}`);
         continue;
       }
       log.push(`${task.name}: ${value}`);
       queue.push(task);
     }
     return log;
   }

   function* download(files) {
     for (const f of files) yield `download ${f}`;
     return files.length;
   }

   function* countdown(n) {
     while (n > 0) yield n--;
   }

   console.log(schedule(["dl", download(["a", "b", "c"])], ["cd", countdown(2)]));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'dl: download a',
   ▶   'cd: 2',
   ▶   'dl: download b',
   ▶   'cd: 1',
   ▶   'dl: download c',
   ▶   'cd done',
   ▶   'dl done (3)'
   ▶ ]
   ```

47. Один з розв'язків:

   ```js
   function* walkObject(value, path = []) {
     if (value !== null && typeof value === "object") {
       for (const [key, child] of Object.entries(value)) yield* walkObject(child, [...path, key]);
     } else {
       yield [path.join("."), value];
     }
   }

   const data = { a: 5, b: { c: 20, d: [1, 30, { e: 11 }] }, f: "text", g: null };
   console.log(walkObject(data).filter(([, v]) => typeof v === "number" && v > 10).map(([p]) => p).toArray(), walkObject(data).toArray().length);
   ```

   Перевірка:

   ```text
   ▶ [ 'b.c', 'b.d.1', 'b.d.2.e' ] 7
   ```

48. Один з розв'язків:

   ```js
   function* slidingSum(iterable, k) {
     const window = [];
     let head = 0;
     let sum = 0;
     for (const x of iterable) {
       window.push(x);
       sum += x;
       if (window.length - head > k) sum -= window[head++];
       if (window.length - head === k) yield sum;
       if (head > 1024) {
         window.splice(0, head);
         head = 0;
       }
     }
   }

   function* squares() {
     for (let n = 1; ; n++) yield n * n;
   }

   console.log([...slidingSum([1, 2, 3, 4, 5], 2)], slidingSum(squares(), 3).take(4).toArray(), slidingSum(squares(), 2).drop(5000).next().value);
   ```

   Перевірка:

   ```text
   ▶ [ 3, 5, 7, 9 ] [ 14, 29, 50, 77 ] 50030005
   ```

49. Один з розв'язків:

   ```js
   async function* withTimeout(source, ms) {
     const it = source[Symbol.asyncIterator]();
     try {
       while (true) {
         let timer;
         const timeout = new Promise((resolve) => {
           timer = setTimeout(() => resolve({ timedOut: true }), ms);
         });
         const result = await Promise.race([it.next(), timeout]);
         clearTimeout(timer);
         if (result.timedOut || result.done) return;
         yield result.value;
       }
     } finally {
       await it.return?.();
     }
   }

   const log = [];
   async function* slowSource() {
     try {
       for (const [value, ms] of [["fast-1", 2], ["fast-2", 2], ["slow", 50], ["never", 1]]) {
         await new Promise((r) => setTimeout(r, ms));
         yield value;
       }
     } finally {
       log.push("source closed");
     }
   }

   const got = await Array.fromAsync(withTimeout(slowSource(), 20));
   await new Promise((r) => setTimeout(r, 60));
   console.log(got, log);
   ```

   Перевірка:

   ```text
   ▶ [ 'fast-1', 'fast-2' ] [ 'source closed' ]
   ```

50. Один з розв'язків:

   ```js
   const N = 2_000_000;

   function* genRange(n) {
     for (let i = 0; i < n; i++) yield i;
   }

   const manualRange = (n) => ({
     [Symbol.iterator]() {
       let i = 0;
       return { next: () => (i < n ? { value: i++, done: false } : { value: undefined, done: true }) };
     },
   });

   const time = (fn) => {
     const t = performance.now();
     const result = fn();
     return [result, performance.now() - t];
   };

   const [s1, tLoop] = time(() => {
     let s = 0;
     for (let i = 0; i < N; i++) s += i;
     return s;
   });
   const [s2] = time(() => {
     let s = 0;
     for (const x of manualRange(N)) s += x;
     return s;
   });
   const [s3, tGen] = time(() => {
     let s = 0;
     for (const x of genRange(N)) s += x;
     return s;
   });
   console.log(s1 === s2 && s2 === s3, tLoop < tGen);
   ```

   Перевірка:

   ```text
   ▶ true true
   ```

51. `▶ [ 'a', 'b', 'a', 'b' ]`

52. Результат:

   ```text
   ▶ 1
   ▶ { value: undefined, done: true } { value: undefined, done: true }
   ```

   `break` викликав `return`, але генератор зупинився на `yield` у `finally` і лишився живим. Тому `yield` у `finally` — пастка.

53. `▶ { ask: 'id' } { tell: 'got 5' } true`

54. `▶ [[5],[2,2,1],[2,1,1,1],[1,1,1,1,1]]`

   `coins.slice(i)` забороняє повертатися до попередніх монет, тож `2+1` і `1+2` не повторюються.

55. `▶ 112 6 3 10 5 16 8 4 2 1`

56. `▶ a1xbyc`

57. `▶ [ 1, 2, 3 ]`

   Кожне значення піднімається крізь усі вкладені генератори. Явний стек тримає один генератор.

58. `▶ 1 2 1 2`

59. `▶ { value: 2, done: false } { value: 9, done: true } { value: undefined, done: true }`

   `yield` усередині `finally` відклав завершення: спершу 2, потім значення з `return`. Через таке закриття може й не відбутися, тому `yield` у `finally` не пишуть.
