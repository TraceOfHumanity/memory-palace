# Ітератори й протокол ітерації

Ітератор — уніфікований спосіб **по одному видавати елементи** будь-якої послідовності: масиву, рядка, `Map`, дерева, файлу, відповіді сервера чи нескінченного ряду чисел. Замість того щоб кожна структура мала свій спосіб обходу, JavaScript визначає два маленькі протоколи — **iterable** і **iterator** — і весь синтаксис мови (`for...of`, spread, деструктуризація, `Array.from`, `new Map(...)`, `Promise.all`, `yield*`) працює з будь-яким об'єктом, що їх реалізує. Ітератори ліниві: наступний елемент обчислюється лише тоді, коли його попросили, тому можна працювати з нескінченними й дуже великими послідовностями без масивів у пам'яті.

Пов'язані нотатки: [Generator.md](../Generator/Generator.md), [Symbol.md](../Symbol/Symbol.md), [Array.md](../Array/Array.md), [Map.md](../Map/Map.md), [Set.md](../Set/Set.md), [String.md](../String/String.md), [LinkedList.md](../LinkedList/LinkedList.md).

## 1. Два протоколи

| Протокол | Вимога | Приклад |
|---|---|---|
| **iterable** | метод `[Symbol.iterator]()`, що повертає ітератор | масив, рядок, `Map`, `Set` |
| **iterator** | метод `next()`, що повертає `{ value, done }` | `arr.values()`, `map.entries()` |
| необов'язково | `return(value)` — дострокове закриття | ітератори з ресурсами |
| необов'язково | `throw(error)` — передати помилку всередину | генератори |

Об'єкт-результат `{ value, done }` називається **IteratorResult**. `done: true` означає, що послідовність скінчилася; `value` при цьому — «значення повернення» (зазвичай `undefined`), яке `for...of` і spread ігнорують.

```js
const letters = ["a", "b"];
const it = letters[Symbol.iterator]();
console.log(it.next(), it.next(), it.next(), it.next());
console.log(typeof letters[Symbol.iterator], typeof it.next, it[Symbol.iterator]() === it);
```

```text
▶ { value: 'a', done: false } { value: 'b', done: false } { value: undefined, done: true } { value: undefined, done: true }
▶ function function true
```

Вбудовані ітератори самі є iterable: їхній `[Symbol.iterator]()` повертає `this`. Тому ітератор можна передати в `for...of` чи spread — він продовжить з того місця, де зупинився.

## 2. Власний iterable: клас з ітератором

Найпряміша реалізація — об'єкт-ітератор зі станом у замиканні чи полях.

```js
class Countdown {
  constructor(from) {
    this.from = from;
  }
  [Symbol.iterator]() {
    let current = this.from;
    return {
      next: () => (current > 0 ? { value: current--, done: false } : { value: undefined, done: true }),
      [Symbol.iterator]() {
        return this;
      },
    };
  }
}
const c = new Countdown(3);
console.log([...c], [...c], Array.from(c, (x) => x * 10));
for (const n of c) console.log("tick", n);
```

```text
▶ [ 3, 2, 1 ] [ 3, 2, 1 ] [ 30, 20, 10 ]
▶ tick 3
▶ tick 2
▶ tick 1
```

Кожен виклик `[Symbol.iterator]()` створює **новий** ітератор зі своїм станом, тому `Countdown` можна обходити багато разів. Найкоротший спосіб написати таку функцію — генератор `*[Symbol.iterator]() { ... }`, який автоматично реалізує обидва протоколи, `return` і `throw` ([Generator.md](../Generator/Generator.md)).

### Делегування

Якщо структура зберігає дані в масиві чи `Map`, достатньо повернути їхній ітератор:

```js
class Playlist {
  #songs = [];
  add(...songs) {
    this.#songs.push(...songs);
    return this;
  }
  [Symbol.iterator]() {
    return this.#songs.values();
  }
}
const list = new Playlist().add("intro", "theme", "outro");
console.log([...list], Object.keys(list));
```

```text
▶ [ 'intro', 'theme', 'outro' ] []
```

## 3. Хто споживає iterable

| Конструкція | Що робить з ітератором |
|---|---|
| `for (const x of it)` | викликає `next` до `done`, `return` при `break`/`return`/`throw` |
| `[...it]`, `f(...it)` | вичерпує повністю |
| `const [a, b] = it` | бере стільки, скільки змінних, потім викликає `return` |
| `Array.from(it, fn)` | вичерпує, застосовує `fn` |
| `new Map(it)`, `new Set(it)`, `new WeakMap(it)` | вичерпує |
| `Object.fromEntries(it)` | вичерпує пари |
| `Promise.all(it)`, `race`, `allSettled`, `any` | вичерпує |
| `yield* it` у генераторі | делегує |
| `Array.fromAsync(it)`, `for await` | асинхронно, приймає і синхронні iterable |

```js
const pairs = new Map([
  ["x", 1],
  ["y", 2],
]);
const [[firstKey], ...others] = pairs;
console.log(firstKey, others, Object.fromEntries(pairs), new Set("hello").size, Math.max(..."31415".split("").map(Number)));
console.log(await Promise.all(new Set([Promise.resolve(1), 2])));
```

```text
▶ x [ [ 'y', 2 ] ] { x: 1, y: 2 } 4 5
▶ [ 1, 2 ]
```

## 4. Вбудовані iterable

| Тип | `[Symbol.iterator]` повертає | Інші ітератори |
|---|---|---|
| `Array`, `TypedArray` | `values()` | `keys()`, `entries()` |
| `String` | кодові точки (не UTF-16 одиниці) | — |
| `Map` | `entries()` | `keys()`, `values()` |
| `Set` | `values()` | `keys()` (те саме), `entries()` (`[v, v]`) |
| `arguments`, `NodeList` | значення | — |
| `Segmenter.segment()` | сегменти (графеми, слова) | — |
| звичайний об'єкт | **не iterable** | `Object.keys/values/entries` повертають масиви |

```js
console.log([..."a😀b"].length, "a😀b".length, [...["x", "y"].entries()], [...new Set(["v"]).entries()]);
try {
  for (const x of { a: 1 }) console.log(x);
} catch (e) {
  console.log(e.name, e.message);
}
console.log([...Object.entries({ a: 1, b: 2 })]);
```

```text
▶ 3 4 [ [ 0, 'x' ], [ 1, 'y' ] ] [ [ 'v', 'v' ] ]
▶ TypeError {(intermediate value)} is not iterable
▶ [ [ 'a', 1 ], [ 'b', 2 ] ]
```

Ітератори масивів **живі** й ідуть за індексом: вони бачать зміни масиву під час обходу. Додані в кінець елементи будуть відвідані, видалення зсуває індекси — тому зміна масиву в циклі `for...of` приводить до пропусків.

```js
const nums = [1, 2, 3, 4];
for (const n of nums) {
  if (n === 2) nums.splice(0, 1);
  if (n === 4) nums.push(5);
  if (nums.length > 6) break;
  console.log(n);
}
console.log(nums);
```

```text
▶ 1
▶ 2
▶ 4
▶ 5
▶ [ 2, 3, 4, 5 ]
```

## 5. Одноразові ітератори й багаторазові iterable

Ітератор зберігає позицію й **вичерпується**: після `done: true` він завжди повертає `done: true`. Iterable (масив, `Map`, клас з методом-фабрикою) видає новий ітератор щоразу. Типова помилка — зберегти ітератор у змінну й обійти двічі.

```js
const source = [1, 2, 3];
const iterator = source.values();
console.log([...iterator], [...iterator], [...source], [...source]);

const partial = source.values();
partial.next();
console.log([...partial]);
```

```text
▶ [ 1, 2, 3 ] [] [ 1, 2, 3 ] [ 1, 2, 3 ]
▶ [ 2, 3 ]
```

Функція, що приймає «щось ітероване» й обходить його двічі (наприклад, рахує довжину, а потім обробляє), зламається на ітераторі. Якщо потрібно кілька проходів — матеріалізуйте в масив: `const items = [...input]`.

## 6. Закриття: `return()`

Коли споживач зупиняється **до кінця** послідовності — `break`, `return` чи `throw` у тілі `for...of`, деструктуризація з меншою кількістю змінних, помилка в `Array.from` — рушій викликає `iterator.return()`, якщо метод є. Це дає ітератору шанс звільнити ресурси: закрити файл, з'єднання, відписатися від подій. Якщо ітератор вичерпано природно, `return` **не** викликається.

```js
const log = [];
const resource = {
  [Symbol.iterator]() {
    let i = 0;
    log.push("open");
    return {
      next: () => ({ value: i, done: i++ >= 3 }),
      return: () => {
        log.push("close");
        return { done: true };
      },
    };
  },
};
for (const x of resource) if (x === 1) break;
const [first] = resource;
[...resource];
try {
  for (const x of resource) throw new Error("fail");
} catch {}
console.log(log, first);
```

```text
▶ [
▶   'open',  'close',
▶   'open',  'close',
▶   'open',  'open',
▶   'close'
▶ ] 0
```

Генератори реалізують `return` автоматично: він виконує блоки `finally` всередині генератора.

## 7. Лінивість і нескінченні послідовності

Ітератор не обчислює все наперед — лише наступний елемент на запит. Це дозволяє описувати нескінченні послідовності й будувати конвеєри, де кожен елемент проходить усі етапи, перш ніж почнеться наступний.

```js
const naturals = {
  *[Symbol.iterator]() {
    for (let n = 1; ; n++) yield n;
  },
};
const steps = [];
const result = Iterator.from(naturals)
  .map((n) => (steps.push(`map ${n}`), n * n))
  .filter((n) => (steps.push(`filter ${n}`), n % 2 === 1))
  .take(2)
  .toArray();
console.log(result, steps);
```

```text
▶ [ 1, 9 ] [ 'map 1', 'filter 1', 'map 2', 'filter 4', 'map 3', 'filter 9' ]
```

Порівняйте з масивами: `arr.map(...).filter(...).slice(0, 2)` спочатку перетворює **всі** елементи, створюючи проміжні масиви, а ітераторний конвеєр зупиняється, щойно набрав два результати.

## 8. Iterator helpers (ES2025)

Усі вбудовані ітератори успадковують від `Iterator.prototype`, де є ліниві методи:

| Метод | Повертає | Лінивий |
|---|---|---|
| `map(fn)`, `filter(fn)`, `flatMap(fn)` | ітератор | так |
| `take(n)`, `drop(n)` | ітератор | так |
| `reduce(fn, init)`, `toArray()`, `forEach(fn)` | значення | вичерпує |
| `some(fn)`, `every(fn)`, `find(fn)` | значення | зупиняється рано і закриває джерело |
| `Iterator.from(obj)` | обгортка з helpers для будь-якого ітератора чи iterable | — |

```js
const words = new Map([
  ["apple", 3],
  ["kiwi", 0],
  ["plum", 7],
]);
console.log(
  words
    .entries()
    .filter(([, qty]) => qty > 0)
    .map(([name]) => name.toUpperCase())
    .toArray(),
);
console.log(words.values().reduce((a, b) => a + b, 0), words.keys().some((k) => k.startsWith("k")), words.keys().drop(1).take(1).toArray());

const handMade = { i: 0, next() { return { value: this.i++, done: this.i > 3 }; } };
console.log(Iterator.from(handMade).map((x) => x * 10).toArray());
try {
  [1].values().take(-1);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ [ 'APPLE', 'PLUM' ]
▶ 10 true [ 'kiwi' ]
▶ [ 0, 10, 20 ]
▶ RangeError -1 must be positive
```

Особливості:

- callback-и `map`/`filter` отримують `(value, counter)` — лічильник, а не індекс масиву;
- helpers повертають **ітератори**, а не масиви: результат можна обійти лише раз;
- `flatMap` вимагає, щоб callback повертав iterable-об'єкт чи ітератор; примітиви, навіть рядки, дають `TypeError`, тому рядок розгортають як `[...s]`;
- `Iterator.from` повертає сам об'єкт, якщо той уже успадковує від `Iterator.prototype`.

## 9. Асинхронні ітератори

Для джерел, де наступний елемент з'являється не одразу (мережа, файли, потоки подій), існує асинхронний протокол: метод `[Symbol.asyncIterator]()` повертає ітератор, чий `next()` повертає **проміс** `{ value, done }`. Споживачі — `for await...of` і `Array.fromAsync`.

```js
const delays = {
  async *[Symbol.asyncIterator]() {
    for (const ms of [3, 1, 2]) {
      await new Promise((r) => setTimeout(r, ms));
      yield ms;
    }
  },
};
const received = [];
for await (const ms of delays) received.push(ms);
console.log(received, await Array.fromAsync(delays, (x) => x * 100));

const promises = [Promise.resolve("a"), "b", Promise.resolve("c")];
const awaited = [];
for await (const v of promises) awaited.push(v);
console.log(awaited);
```

```text
▶ [ 3, 1, 2 ] [ 300, 100, 200 ]
▶ [ 'a', 'b', 'c' ]
```

`for await` працює і зі звичайними iterable: кожен елемент чекається через `await`. Це зручно для масиву промісів, але обробляє їх **послідовно**, а не паралельно: для паралельного очікування — `Promise.all`. Потоки Node (`Readable`), `ReadableStream`, `fs.promises.opendir`, `readline` — асинхронні iterable. Детально про асинхронні генератори — у [Generator.md](../Generator/Generator.md).

## 10. Продуктивність

- V8 спеціально оптимізує `for...of`, spread і деструктуризацію для масивів, рядків, `Map` і `Set`, якщо `Array.prototype[Symbol.iterator]` і `%ArrayIteratorPrototype%.next` не змінено: такі цикли компілюються майже як звичайний `for` за індексом.
- Для власних ітераторів кожен `next()` створює об'єкт `{ value, done }`; оптимізуючий компілятор часто прибирає ці алокації (escape analysis), але в «холодному» коді вони коштують.
- Iterator helpers ліниві й не створюють проміжних масивів, проте кожен етап — окремий об'єкт-обгортка з викликом callback-а. Для невеликих масивів, які все одно потрібні повністю, ланцюжок методів масиву часто швидший; для великих чи нескінченних джерел і раннього виходу — ітератори.
- Spread великого iterable у виклик функції (`Math.max(...huge)`) може переповнити стек аргументів: використовуйте `reduce` чи цикл.

```js
const big = Array.from({ length: 200_000 }, (_, i) => i);
try {
  Math.max(...big.concat(big, big, big, big, big));
} catch (e) {
  console.log(e.name, e.message);
}
console.log(big.values().reduce((m, x) => (x > m ? x : m), -Infinity));
```

```text
▶ RangeError Maximum call stack size exceeded
▶ 199999
```

## 11. `for...of` по кроках: коли саме викликається `return`

Розгорнімо цикл у те, що робить рушій. Найцікавіше — помилки:

```js
const forOf = (iterable, body) => {
  const iterator = iterable[Symbol.iterator]();
  while (true) {
    const { value, done } = iterator.next();
    if (done) return;
    let verdict;
    try {
      verdict = body(value);
    } catch (error) {
      try {
        iterator.return?.();
      } catch {}
      throw error;
    }
    if (verdict === "break") {
      const result = iterator.return?.();
      if (result !== undefined && Object(result) !== result) throw new TypeError("return() must give an object");
      return;
    }
  }
};

const source = (log, { failAt = Infinity, failOnReturn = false } = {}) => ({
  [Symbol.iterator]() {
    let i = 0;
    return {
      next() {
        log.push(`next ${++i}`);
        if (i === failAt) throw new Error("next failed");
        return { value: i, done: i > 3 };
      },
      return() {
        log.push("return");
        if (failOnReturn) throw new Error("return failed");
        return {};
      },
    };
  },
});
const attempt = (run) => {
  const log = [];
  try {
    run(log);
  } catch (error) {
    log.push(error.message);
  }
  return log.join(", ");
};
const cases = {
  finished: [{}, () => {}],
  broken: [{}, () => "break"],
  bodyThrows: [{}, () => { throw new Error("body failed"); }],
  nextThrows: [{ failAt: 2 }, () => {}],
  bothThrow: [{ failOnReturn: true }, () => { throw new Error("body failed"); }],
};
for (const [name, [options, body]] of Object.entries(cases)) {
  const mine = attempt((log) => forOf(source(log, options), body));
  const real = attempt((log) => {
    for (const value of source(log, options)) if (body(value) === "break") break;
  });
  console.log(name.padEnd(11), mine === real, mine);
}
```

```text
▶ finished    true next 1, next 2, next 3, next 4
▶ broken      true next 1, return
▶ bodyThrows  true next 1, return, body failed
▶ nextThrows  true next 1, next 2, next failed
▶ bothThrow   true next 1, return, body failed
```

Три правила, які звідси видно:

1. **Дійшли до кінця — `return` не кличуть.** Джерело закінчилося саме, прибирати має воно.
2. **Впав сам `next` — теж не кличуть.** Рушій вважає зламаний ітератор уже недієздатним.
3. **Впали і тіло, і `return` — перемагає помилка тіла.** Вона сталася першою й важливіша.

## 12. Свої ліниві оператори без витоків

Написати `take` легко. Написати `take`, що **закриває джерело**, — уже треба думати:

```js
const tracked = function* (name, items, log) {
  try {
    yield* items;
  } finally {
    log.push(`${name} closed`);
  }
};

const takeBadly = (iterable, n) => {
  const iterator = iterable[Symbol.iterator]();
  return { [Symbol.iterator]: () => ({ next: () => (n-- > 0 ? iterator.next() : { value: undefined, done: true }) }) };
};
const take = function* (iterable, n) {
  if (n <= 0) return;
  for (const item of iterable) {
    yield item;
    if (--n === 0) return;
  }
};
const zip = function* (...iterables) {
  using stack = new DisposableStack();
  const iterators = iterables.map((iterable) => {
    const iterator = iterable[Symbol.iterator]();
    stack.defer(() => iterator.return?.());
    return iterator;
  });
  while (true) {
    const results = iterators.map((iterator) => iterator.next());
    if (results.some(({ done }) => done)) return;
    yield results.map(({ value }) => value);
  }
};

let log = [];
console.log([...takeBadly(tracked("a", [1, 2, 3], log), 2)], log);
log = [];
console.log([...take(tracked("a", [1, 2, 3], log), 2)], log);
log = [];
console.log([...zip(tracked("a", [1, 2, 3], log), tracked("b", "xy", log))], log);
```

```text
▶ [ 1, 2 ] []
▶ [ 1, 2 ] [ 'a closed' ]
▶ [ [ 1, 'x' ], [ 2, 'y' ] ] [ 'b closed', 'a closed' ]
```

Перший варіант лишив відкритим файл чи з'єднання, що ховалося б за `tracked`. Генератор із `for...of` усередині робить усе сам: `return` ззовні виконує `finally`, а той закриває внутрішній цикл.

`zip` тримає кілька джерел відразу, тож закриває всі. (Виклик `return` на вже завершеному генераторі нічого не робить, тому зайвий виклик безпечний.)

## 13. Розгалуження: `tee` і ціна пам'яті

Ітератор одноразовий. Якщо двом споживачам потрібна та сама послідовність, доводиться **буферизувати різницю** між ними:

```js
const tee = (iterable) => {
  const iterator = iterable[Symbol.iterator]();
  const buffer = [];
  let start = 0;
  const positions = [0, 0];
  const stats = { peak: 0 };
  const branch = function* (me) {
    while (true) {
      if (positions[me] === start + buffer.length) {
        const { value, done } = iterator.next();
        if (done) return;
        buffer.push(value);
        stats.peak = Math.max(stats.peak, buffer.length);
      }
      const value = buffer[positions[me] - start];
      positions[me]++;
      while (start < Math.min(...positions)) {
        buffer.shift();
        start++;
      }
      yield value;
    }
  };
  return [branch(0), branch(1), stats];
};
const numbers = () => Iterator.from([1, 2, 3, 4, 5, 6]);

const [a, b, together] = tee(numbers());
const pairs = [];
for (const x of a) pairs.push(x + b.next().value);
console.log(pairs, together.peak);

const [c, d, apart] = tee(numbers());
console.log([...c].length, [...d].length, apart.peak);
```

```text
▶ [ 2, 4, 6, 8, 10, 12 ] 1
▶ 6 6 6
```

Ідуть нога в ногу — у буфері одне значення. Один вирвався вперед — у буфері **все**, і лінивість зникла. Та сама пастка чекає на `ReadableStream.tee()` у браузері.

Звідси правило: перш ніж розгалужувати, спитайте, чи не можна порахувати обидва результати **за один прохід**.

## 14. Злиття двох упорядкованих джерел

Приклад, де потрібен ручний `next()`: `for...of` тягне лише одне джерело, а тут треба вирішувати, **з якого** брати.

```js
const mergeSorted = function* (left, right, compare = (a, b) => a - b) {
  const a = Iterator.from(left);
  const b = Iterator.from(right);
  try {
    let x = a.next();
    let y = b.next();
    while (!x.done || !y.done) {
      if (y.done || (!x.done && compare(x.value, y.value) <= 0)) {
        yield x.value;
        x = a.next();
      } else {
        yield y.value;
        y = b.next();
      }
    }
  } finally {
    a.return?.();
    b.return?.();
  }
};
const evens = Iterator.from({ next: ((n) => () => ({ value: (n += 2), done: false }))(-2) });
console.log([...mergeSorted(evens, [1, 1, 5]).take(8)]);
console.log([...mergeSorted([], [3]), ...mergeSorted([], [])]);
```

```text
▶ [
▶   0, 1, 1, 2,
▶   4, 5, 6, 8
▶ ]
▶ [ 3 ]
```

Перше джерело нескінченне, і це не заважає. Так зливають журнали з двох серверів і відсортовані шматки, що не влізли в пам'ять.

## 15. З'єднати й спарувати: `concat` і `zip`

Дві операції, яких бракувало набору помічників, — `Iterator.concat` (ES2026) і `Iterator.zip` (пропозиція, що вже з'являється в рушіях). У Node 24 і 25 їх немає, але вони короткі, і на них видно, про що дбає специфікація:

```js
function* concat(...sources) {
  for (const source of sources) yield* source;
}

function* zip(sources, { mode = "shortest" } = {}) {
  const its = sources.map((s) => Iterator.from(s));
  const open = new Set(its);
  try {
    while (true) {
      const row = [];
      for (const it of its) {
        const { value, done } = open.has(it) ? it.next() : { done: true };
        if (done) open.delete(it);
        if (done && mode === "shortest") return;
        row.push(value);
      }
      if (open.size === 0) return;
      yield row;
    }
  } finally {
    for (const it of open) it.return?.();
  }
}

console.log([...concat([1], "ab", new Set([9]))]);
console.log([...zip([["x", "y", "z"], [1, 2]])]);
console.log([...zip([["x", "y", "z"], [1, 2]], { mode: "longest" })]);
```

```text
▶ [ 1, 'a', 'b', 9 ]
▶ [ [ 'x', 1 ], [ 'y', 2 ] ]
▶ [ [ 'x', 1 ], [ 'y', 2 ], [ 'z', undefined ] ]
```

`finally` тут — головне. Коли найкоротше джерело скінчилося, інші лишилися відкритими, і їх треба закрити.

## 16. Ітератор як ресурс: `Symbol.dispose`

У сучасних рушіях `Iterator.prototype` має метод `[Symbol.dispose]`, який викликає `return()`. Завдяки цьому ітератор, що його крутять вручну, закриється сам:

```js
function* rows() {
  try {
    yield "header";
    yield "row 1";
  } finally {
    console.log("closed");
  }
}
{
  using it = rows();
  console.log(it.next().value);
}
console.log("after", Object.prototype.toString.call(rows()));
```

```text
▶ header
▶ closed
▶ after [object Generator]
```

Без `using` після одного `next()` файл чи з'єднання лишилися б відкритими: `for...of` закриває ітератор сам, а ручний `next()` — ні. Напис `[object Generator]` дає `Symbol.toStringTag`; у допоміжних ітераторів він `Iterator Helper`.

## Кілька способів зрозуміти

**1. Як курсор.** Ітератор — це закладка в послідовності: `next()` читає наступний елемент і зсуває закладку. Закладка одна, тому ітератор одноразовий; книга (iterable) може видати скільки завгодно нових закладок.

**2. Як контракт між виробником і споживачем.** Виробник (структура даних, генератор, потік) знає, як отримати наступний елемент; споживач (`for...of`, spread, `Array.from`) знає, що з ним робити. Протокол з одного методу `next` дозволяє з'єднати будь-якого виробника з будь-яким споживачем — N + M реалізацій замість N × M.

**3. Як «витягування» (pull).** Споживач сам просить наступне значення тоді, коли готовий. Звідси лінивість, нескінченні послідовності й ранній вихід: якщо ніхто не попросив — нічого не обчислено. Протилежна модель — «проштовхування» (push): події, колбеки, `Observable`.

**4. Як конвеєр на заводі.** Iterator helpers — станції конвеєра: кожен елемент проходить `map`, `filter`, `take` по черзі, і на складі (масив) опиняється лише кінцевий результат. Конвеєр з масивами — навпаки, кожна станція обробляє всю партію й передає її далі.

### Ключовий приклад: перші дві помилки з журналу — трьома способами

```js
const createLog = (reads) => ({
  *[Symbol.iterator]() {
    for (let i = 1; i <= 100_000; i++) {
      reads.count++;
      yield i % 40 === 0 ? `ERROR line ${i}` : `info ${i}`;
    }
  },
});
const isError = (line) => line.startsWith("ERROR");
const numberOf = (line) => Number(line.split(" ").at(-1));

const viaArray = { count: 0 };
console.log([...createLog(viaArray)].filter(isError).map(numberOf).slice(0, 2), viaArray.count);

const viaLoop = { count: 0 };
const found = [];
for (const line of createLog(viaLoop)) {
  if (!isError(line)) continue;
  found.push(numberOf(line));
  if (found.length === 2) break;
}
console.log(found, viaLoop.count);

const viaHelpers = { count: 0 };
console.log(Iterator.from(createLog(viaHelpers)).filter(isError).map(numberOf).take(2).toArray(), viaHelpers.count);
```

```text
▶ [ 40, 80 ] 100000
▶ [ 40, 80 ] 80
▶ [ 40, 80 ] 80
```

- **Масив** ✓ для даних, що вже в пам'яті. Тут прочитано всі сто тисяч.
- **Цикл із `break`** ✓ — читає рівно скільки треба й закриває джерело.
- **Помічники ітераторів** ✓ — той самий порядок слів, що в масивів, а працює як цикл.

**Урок:** `filter().slice()` і `filter().take()` на вигляд — близнюки. Різниця в тому, **хто кого штовхає**: масив проштовхує все вперед, ітератор тягне по одному на вимогу.

### Передбачте

1. `const [first] = generator()`. Що станеться з генератором? 2. `const it = [1, 2, 3].values(); it.next(); [...it]`. 3. `new Set([1, 2]).values().map((x) => x * 2).length`.

*Міркування:* 1 — його закрито: деструктуризація взяла один елемент і викликала `return`. 2 — `[2, 3]`: ітератор продовжує з місця зупинки. 3 — `undefined`: це ітератор, а не масив, довжини він не знає.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `for...of` по звичайному об'єкту | `TypeError: obj is not iterable` | `Object.entries(obj)` |
| обійти той самий ітератор двічі | другий прохід порожній | зберігати iterable або масив |
| `next` повертає значення, а не `{ value, done }` | нескінченний цикл чи `TypeError` | завжди об'єкт-результат |
| забути `return()` в ітераторі з ресурсом | ресурс не звільняється при `break` | реалізувати `return` або генератор з `finally` |
| змінювати масив у `for...of` | пропуски, нескінченний цикл | ітерувати копію або збирати зміни |
| `for...in` замість `for...of` | ключі (рядки індексів), успадковані властивості | `for...of` |
| `[...infinite]` | зависання і вичерпання пам'яті | `take(n)` перед матеріалізацією |
| очікувати масив від `map` ітератора | отримуєте ітератор | `.toArray()` |
| `for await` по масиву промісів для паралельності | послідовне очікування | `Promise.all` |
| `Math.max(...huge)` | `RangeError: Maximum call stack size exceeded` | `reduce` або цикл |
| `str.length` для кількості символів | рахує UTF-16 одиниці | `[...str].length` або `Intl.Segmenter` |

## Шпаргалка

```js
obj[Symbol.iterator]() → { next() → { value, done }, return?(), throw?() }
*[Symbol.iterator]() { yield ... }   [Symbol.iterator]() { return this.#items.values(); }
for (const x of it)  [...it]  const [a, b] = it  Array.from(it, fn)  new Map(it)  Object.fromEntries(it)
it.map(fn).filter(fn).take(n).drop(n).flatMap(fn).toArray()  reduce some every find forEach
Iterator.from(anyIteratorOrIterable)
async *[Symbol.asyncIterator]() {}  for await (const x of it)  Array.fromAsync(it, fn)
return() викликається при break/return/throw/частковій деструктуризації; не при вичерпанні
iterable: багаторазовий; iterator: одноразовий і сам iterable
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const it = ["x", "y"][Symbol.iterator]();
console.log(it.next().value, it.next().done, it.next(), it.next().value);
```

**2.** Що виведе код?

```js
const it = new Set([1, 2, 3]).values();
it.next();
console.log([...it], [...it], it.next());
```

**3.** Що виведе код?

```js
const s = "a😀";
const it = s[Symbol.iterator]();
console.log(it.next().value, it.next().value.length, it.next().done, s.length, [...s].length);
```

**4.** Що виведе код?

```js
const config = { a: 1, b: 2 };
console.log(Object.entries(config).map(([k, v]) => k + v).join());
for (const x of config) console.log(x);
```

**5.** Що виведе код?

```js
const m = new Map([
  ["k1", "v1"],
  ["k2", "v2"],
]);
const [[k], [, v]] = m;
console.log(k, v, [...m.keys()].join("+"), Array.from(m.values(), (x) => x.toUpperCase()));
```

**6.** Що виведе код?

```js
const arr = ["a", "b"];
console.log([...arr.keys()], [...arr.entries()], arr[Symbol.iterator] === arr.values, [..."ab"].entries().next().value);
```

**7.** Що виведе код?

```js
const range = {
  from: 1,
  to: 3,
  [Symbol.iterator]() {
    let cur = this.from;
    const last = this.to;
    return {
      next: () => (cur <= last ? { value: cur++, done: false } : { value: "end", done: true }),
    };
  },
};
console.log([...range], Array.from(range).length, Math.max(...range));
```

**8.** Що виведе код?

```js
const it = [10, 20, 30].values();
for (const x of it) {
  console.log(x);
  break;
}
console.log([...it]);
```

**9.** Що виведе код?

```js
const gen = [1, 2, 3, 4].values();
const [a, b] = gen;
console.log(a, b, gen.next());
```

**10.** Що виведе код?

```js
const holes = [1, , 3];
const viaOf = [];
for (const x of holes) viaOf.push(x);
const viaForEach = [];
holes.forEach((x) => viaForEach.push(x));
console.log(viaOf, viaForEach, [...holes.keys()]);
```

### Рівень 2. Протоколи й закриття

**11.** Що виведе код?

```js
const log = [];
const src = {
  [Symbol.iterator]() {
    let i = 0;
    return {
      next: () => ({ value: i++, done: i > 3 }),
      return: () => (log.push("return"), { done: true }),
    };
  },
};
for (const x of src) if (x === 0) break;
for (const x of src) log.push(x);
const [only] = src;
console.log(log, only);
```

**12.** Що виведе код?

```js
const log = [];
const src = {
  [Symbol.iterator]() {
    return {
      i: 0,
      next() {
        return { value: this.i++, done: this.i > 5 };
      },
      return() {
        log.push("closed");
        return { done: true };
      },
    };
  },
};
function firstEven(iterable) {
  for (const x of iterable) if (x > 0 && x % 2 === 0) return x;
}
console.log(firstEven(src), log, Array.from(src).length, log);
```

**13.** Що виведе код?

```js
const log = [];
const src = {
  [Symbol.iterator]() {
    let i = 0;
    return {
      next: () => ({ value: i++, done: false }),
      return: () => (log.push("cleanup"), { done: true }),
    };
  },
};
try {
  for (const x of src) if (x === 2) throw new Error("stop at 2");
} catch (e) {
  log.push(e.message);
}
console.log(log);
```

**14.** Що виведе код?

```js
const bad = {
  [Symbol.iterator]() {
    return { next: () => 42 };
  },
};
[...bad];
```

**15.** Що виведе код?

```js
const bad = {
  [Symbol.iterator]() {
    return 5;
  },
};
console.log("before");
for (const x of bad) console.log(x);
```

**16.** Що виведе код?

```js
const counter = {
  count: 0,
  next() {
    return this.count < 2 ? { value: ++this.count, done: false } : { done: true };
  },
  [Symbol.iterator]() {
    return this;
  },
};
console.log([...counter], [...counter], counter.count);
```

**17.** Що виведе код?

```js
class Bag {
  #items = ["a", "b", "c"];
  [Symbol.iterator]() {
    return this.#items.values();
  }
}
const bag = new Bag();
const it1 = bag[Symbol.iterator]();
it1.next();
console.log([...bag], [...it1], [...bag].length);
```

**18.** Що виведе код?

```js
const nums = [1, 2, 3];
const seen = [];
for (const n of nums) {
  seen.push(n);
  if (nums.length < 5) nums.push(n * 10);
}
console.log(seen, nums);
```

**19.** Що виведе код?

```js
const list = ["a", "b", "c", "d"];
const visited = [];
for (const x of list) {
  visited.push(x);
  if (x === "b") list.shift();
}
console.log(visited, list);
```

**20.** Що виведе код?

```js
const { 0: first, length } = [..."hey"];
const [x = "default", , z = "zz"] = ["a"];
console.log(first, length, x, z);
```

### Рівень 3. Iterator helpers і лінивість

**21.** Що виведе код?

```js
const it = [1, 2, 3, 4, 5].values().map((x) => x * 2).filter((x) => x > 4);
console.log(Array.isArray(it), it.toArray(), it.toArray());
```

**22.** Що виведе код?

```js
const calls = [];
const result = [1, 2, 3, 4, 5]
  .values()
  .map((x) => (calls.push(x), x * x))
  .find((x) => x > 5);
console.log(result, calls);
```

**23.** Що виведе код?

```js
const calls = [];
const viaArray = [1, 2, 3, 4, 5].map((x) => (calls.push(`m${x}`), x)).filter((x) => (calls.push(`f${x}`), x < 3));
console.log(viaArray, calls.join(" "));
calls.length = 0;
const viaIter = [1, 2, 3, 4, 5].values().map((x) => (calls.push(`m${x}`), x)).filter((x) => (calls.push(`f${x}`), x < 3)).toArray();
console.log(viaIter, calls.join(" "));
```

**24.** Що виведе код?

```js
const it = ["a", "b", "c"].values();
console.log(it.map((v, i) => `${i}${v}`).toArray(), ["a", "b"].values().drop(1).toArray(), ["a"].values().drop(5).toArray());
```

**25.** Що виведе код?

```js
console.log([["x", "y"], ["z"]].values().flatMap((a) => a).toArray(), ["ab", "c"].values().flatMap((s) => [...s]).toArray());
["ab"].values().flatMap((s) => s).toArray();
```

**26.** Що виведе код?

```js
function* naturals() {
  let n = 0;
  while (true) yield n++;
}
console.log(naturals().drop(3).take(3).toArray(), naturals().filter((n) => n % 7 === 6).take(2).toArray(), naturals().some((n) => n > 100));
```

**27.** Що виведе код?

```js
const plain = {
  n: 0,
  next() {
    return { value: this.n++, done: this.n > 4 };
  },
};
const wrapped = Iterator.from(plain);
console.log(typeof plain.map, wrapped.filter((x) => x % 2).toArray(), Iterator.from([5, 6]).toArray(), Iterator.from("hi").toArray());
```

**28.** Що виведе код?

```js
const it = new Map([
  ["a", 1],
  ["b", 2],
  ["c", 3],
]).entries();
console.log(it.reduce((acc, [k, v]) => acc + k.repeat(v), ""), it.next());
```

### Рівень 4. Асинхронна ітерація

**29.** Що виведе код?

```js
const source = {
  async *[Symbol.asyncIterator]() {
    yield 1;
    await null;
    yield 2;
  },
};
const out = [];
for await (const x of source) out.push(x);
console.log(out, typeof source[Symbol.iterator], await Array.fromAsync(source));
```

**30.** Що виведе код?

```js
const order = [];
const wait = (ms, v) => new Promise((r) => setTimeout(() => (order.push(v), r(v)), ms));
const results = [];
for await (const v of [wait(20, "slow"), wait(5, "fast")]) results.push(v);
console.log(results, order);
```

**31.** Що виведе код?

```js
const log = [];
const stream = {
  [Symbol.asyncIterator]() {
    let i = 0;
    return {
      next: async () => ({ value: i++, done: i > 10 }),
      return: async () => (log.push("closed"), { done: true }),
    };
  },
};
for await (const x of stream) {
  log.push(x);
  if (x === 2) break;
}
console.log(log);
```

**32.** Що виведе код?

```js
const pages = {
  async *[Symbol.asyncIterator]() {
    for (let page = 1; page <= 3; page++) yield { page, items: [page * 10, page * 10 + 1] };
  },
};
const all = (await Array.fromAsync(pages)).flatMap((p) => p.items);
console.log(all, await Array.fromAsync([1, Promise.resolve(2)], (x) => x * 3));
```

### Рівень 5. Питання

**33.** Чим iterable відрізняється від iterator і чому вбудовані ітератори є одночасно обома?

**34.** Коли рушій викликає метод `return()` ітератора і навіщо він потрібен?

**35.** У чому переваги лінивих ітераторних конвеєрів над ланцюжками методів масиву і коли масиви все ж кращі?

**36.** Як `for await...of` поводиться з асинхронними і звичайними iterable і чому його не варто використовувати для паралельного очікування?

**37.** Чому змінювати масив під час `for...of` небезпечно і як ітератор масиву визначає наступний елемент?

**38.** Як зробити власну структуру даних (наприклад, зв'язний список чи дерево) ітерованою і які є варіанти реалізації?

### Рівень 6. Практика

**39.** Реалізуйте зв'язний список `LinkedList` з методом `push`, ітератором значень за замовчуванням і методом `entries()`, що повертає ітератор пар `[index, value]` вручну написаним об'єктом (без генераторів), який сам є iterable.

**40.** Напишіть функцію `zip(...iterables)`, що повертає ітератор кортежів і зупиняється на найкоротшому джерелі, коректно закриваючи (`return()`) усі інші ітератори. Перевірте закриття на джерелі з журналом.

**41.** Напишіть `chunk(iterable, size)` — лінивий генератор масивів по `size` елементів (останній може бути коротшим) і `window(iterable, size)` — ковзні вікна. Перевірте на нескінченному джерелі з `take`.

**42.** Реалізуйте клас `Tree` (вузли `{ value, children }`) з ітераторами `depthFirst()` і `breadthFirst()` та ітератором за замовчуванням (DFS). BFS реалізуйте без рекурсії, DFS — через `yield*`.

**43.** Напишіть клас `Paginator` з асинхронним ітератором, що запитує сторінки через передану функцію `fetchPage(n)` (повертає `{ items, hasMore }`) і видає **окремі елементи**, а не сторінки. Перевірте, що при `break` після третього елемента зайві сторінки не запитуються.

**44.** Напишіть `peekable(iterable)` — обгортку з методами `peek()` (подивитися наступне значення, не споживаючи його) і `next()`, сумісну з `for...of`. Використайте її для групування підряд однакових елементів (run-length encoding).

**45.** Напишіть функцію `take(iterable, n)` вручну (без helpers і генераторів): повертає ітератор, що видає не більше `n` елементів і **закриває** джерело, коли ліміт досягнуто. Перевірте з джерелом, що логує `return`.

**46.** Напишіть `merge(...sortedIterables)` — злиття кількох **відсортованих** iterable в один відсортований ітератор (як у merge sort), що читає кожне джерело ліниво, по одному елементу.

**47.** Напишіть клас `Matrix` з ітераторами `rows()`, `columns()` і `cells()` (останній видає `{ r, c, value }`), використовуючи Iterator helpers для обчислення суми діагоналі та максимуму в кожному стовпці.

**48.** Напишіть асинхронний генератор `throttle(source, maxPerTick)` і споживача: джерело — асинхронний iterable подій, `throttle` пропускає не більше `maxPerTick` подій між «тіками» (тік — подія зі значенням `"tick"`), решту відкидає. Виведіть пропущені події.

**49.** Напишіть `range(start, end, step = 1)` як клас-iterable з підтримкою від'ємного кроку, методами `includes(x)` і `length` за O(1) (без обходу) і перевіркою `step !== 0`. Покажіть, що його можна обходити повторно.

**50.** Порівняйте споживання пам'яті й раннє завершення: знайдіть перше число з 1 000 000 перших натуральних, квадрат якого ділиться на 9 973, двома способами — через масив (`Array.from` + `map` + `find`) і через ітераторний конвеєр. Виведіть знайдене число й кількість викликів `map` у кожному способі.

### Рівень 7. Глибше

**51.** Чи викличе рушій `return`, якщо `next` кинув помилку?

**52.** Скільки елементів прочитає `const [a, , b] = source`?

```js
let n = 0;
const source = {
  *[Symbol.iterator]() {
    while (true) yield ++n;
  },
};
const [a, , b] = source;
console.log(a, b, n);
```

**53.** Напишіть лінивий `flatten(depth)` для вкладених масивів.

```js
const flatten = function* (list, depth = Infinity) {
  for (const x of list)
    if (Array.isArray(x) && depth > 0) yield* flatten(x, depth - 1);
    else yield x;
};
console.log([...flatten([1, [2, [3, [4]]]])], [...flatten([1, [2, [3]]], 1)]);
```

**54.** Лінивий `uniqueBy`, що працює з нескінченним джерелом.

```js
const uniqueBy = function* (it, key) {
  const seen = new Set();
  for (const x of it) {
    const k = key(x);
    if (!seen.has(k)) {
      seen.add(k);
      yield x;
    }
  }
};
const counter = function* () {
  for (let i = 0; ; i++) yield i;
};
console.log(
  uniqueBy(counter(), (x) => x % 3)
    .take(3)
    .toArray(),
);
```

**55.** Згрупуйте **сусідні** елементи з однаковим ключем.

```js
const runs = function* (it, key) {
  let group = [],
    last;
  for (const x of it) {
    const k = key(x);
    if (group.length && k !== last) {
      yield [last, group];
      group = [];
    }
    group.push(x);
    last = k;
  }
  if (group.length) yield [last, group];
};
console.log(JSON.stringify([...runs([1, 3, 2, 4, 5], (x) => x % 2)]));
```

**56.** Ітератор із підгляданням на один уперед.

```js
const peekable = (it) => {
  const i = it[Symbol.iterator]();
  let ahead = i.next();
  return {
    peek: () => ahead.value,
    get done() {
      return ahead.done;
    },
    next() {
      const now = ahead;
      if (!now.done) ahead = i.next();
      return now;
    },
    [Symbol.iterator]() {
      return this;
    },
  };
};
const p = peekable("abc");
console.log(p.peek(), p.next().value, p.peek(), [...p], p.done);
```

**57.** Чому `Math.max(...hugeIterator)` небезпечно і чим замінити?

```js
const range = function* (n) {
  for (let i = 0; i < n; i++) yield i;
};
console.log(range(300_000).reduce((a, b) => (a > b ? a : b)));
```

**58.** Прочитайте асинхронне джерело, доки не набереться `n`, і переконайтеся, що воно закрилося.

```js
const log = [];
const src = async function* () {
  try {
    for (let i = 0; ; i++) yield i;
  } finally {
    log.push("closed");
  }
};
const out = [];
for await (const x of src()) {
  out.push(x);
  if (out.length === 3) break;
}
console.log(out, log);
```

**59.** Що виведе код?

```js
function* a() { try { yield 1; yield 2; } finally { console.log("a closed"); } }
const it = a();
const [first] = it;
console.log(first, it.next().done);
```

**60.** Чому `zip` у режимі `shortest` мусить закривати решту джерел?

### Відповіді

1. `▶ x false { value: undefined, done: true } undefined`

2. `▶ [ 2, 3 ] [] { value: undefined, done: true }`

3. `▶ a 2 true 3 2`

4. Результат:

   ```text
   ▶ a1,b2
   💥 TypeError: config is not iterable
   ```

5. `▶ k1 v2 k1+k2 [ 'V1', 'V2' ]`

6. `▶ [ 0, 1 ] [ [ 0, 'a' ], [ 1, 'b' ] ] true [ 0, 'a' ]`

7. `▶ [ 1, 2, 3 ] 3 3`

8. Результат:

   ```text
   ▶ 10
   ▶ [ 20, 30 ]
   ```

9. `▶ 1 2 { value: 3, done: false }`

10. `▶ [ 1, undefined, 3 ] [ 1, 3 ] [ 0, 1, 2 ]`

11. `▶ [ 'return', 0, 1, 2, 'return' ] 0`

12. `▶ 2 [ 'closed' ] 5 [ 'closed' ]`

13. `▶ [ 'cleanup', 'stop at 2' ]`

14. `💥 TypeError: Iterator result 42 is not an object`

15. Результат:

   ```text
   ▶ before
   💥 TypeError: Result of the Symbol.iterator method is not an object
   ```

16. `▶ [ 1, 2 ] [] 2`

17. `▶ [ 'a', 'b', 'c' ] [ 'b', 'c' ] 3`

18. `▶ [ 1, 2, 3, 10, 20 ] [ 1, 2, 3, 10, 20 ]`

19. `▶ [ 'a', 'b', 'd' ] [ 'b', 'c', 'd' ]`

20. `▶ h 3 a zz`

21. `▶ false [ 6, 8, 10 ] []`

22. `▶ 9 [ 1, 2, 3 ]`

23. Результат:

   ```text
   ▶ [ 1, 2 ] m1 m2 m3 m4 m5 f1 f2 f3 f4 f5
   ▶ [ 1, 2 ] m1 f1 m2 f2 m3 f3 m4 f4 m5 f5
   ```

24. `▶ [ '0a', '1b', '2c' ] [ 'b' ] []`

25. Результат:

   ```text
   ▶ [ 'x', 'y', 'z' ] [ 'a', 'b', 'c' ]
   💥 TypeError: Iterator.prototype.flatMap called on non-object
   ```

26. `▶ [ 3, 4, 5 ] [ 6, 13 ] true`

27. `▶ undefined [ 1, 3 ] [ 5, 6 ] [ 'h', 'i' ]`

28. `▶ abbccc { value: undefined, done: true }`

29. `▶ [ 1, 2 ] undefined [ 1, 2 ]`

30. `▶ [ 'slow', 'fast' ] [ 'fast', 'slow' ]`

31. `▶ [ 0, 1, 2, 'closed' ]`

32. `▶ [ 10, 11, 20, 21, 30, 31 ] [ 3, 6 ]`

33. Iterable — об'єкт, що вміє створити ітератор: має метод `[Symbol.iterator]()`. Iterator — об'єкт з методом `next()`, що повертає `{ value, done }` і зберігає поточну позицію. Iterable може видавати нові незалежні ітератори скільки завгодно разів (масив можна обходити багато разів), а ітератор вичерпується. Вбудовані ітератори мають `[Symbol.iterator]() { return this; }`, тобто є iterable, що повертає самого себе: завдяки цьому результат `arr.values()`, `map.entries()` чи генератора можна прямо передати в `for...of`, spread чи `Array.from`, і обхід продовжиться з поточної позиції. Наслідок — такий «iterable» одноразовий: другий spread дасть порожній результат.

34. `return()` викликається, коли споживач завершує роботу з ітератором достроково: `break`, `return` чи виняток у тілі `for...of` (і `for await...of`), деструктуризація, що взяла менше елементів, ніж є, виняток у callback `Array.from` чи в `new Map(...)`, ранній вихід iterator helpers `some`/`every`/`find`/`take`. Якщо ітератор вичерпано природно (`done: true`), `return()` не викликається. Метод дає ітератору шанс звільнити ресурси — закрити файл, з'єднання з базою, курсор, відписатися від подій, — бо інакше вони висіли б, поки ітератор не збере GC. Генератори реалізують `return` автоматично, виконуючи блоки `finally`, тому ресурсні ітератори найзручніше писати генераторами з `try/finally`.

35. Ітераторний конвеєр (`values().map().filter().take()`) обробляє елементи по одному: кожен елемент проходить усі етапи, проміжні масиви не створюються, а `take`, `find`, `some` зупиняють роботу, щойно результат відомий. Це дає роботу з нескінченними й дуже великими джерелами, економію пам'яті й раннє завершення без зайвих обчислень, а також можливість обробляти дані, що надходять поступово. Масиви кращі, коли дані невеликі й однаково потрібні всі: методи масивів сильно оптимізовані, підтримують індекс і довільний доступ, багаторазові проходи, `sort`, `reverse`, `at`, а результат можна обійти кілька разів. Також у масивів callback отримує індекс і сам масив, а в helpers — лише лічильник.

36. Для об'єкта з `[Symbol.asyncIterator]` `for await` викликає `next()`, чекає на проміс результату й обробляє значення, після чого просить наступне — тобто строго послідовно. Якщо асинхронного ітератора немає, береться звичайний `[Symbol.iterator]`, і кожне значення додатково проходить через `await`, тож масив промісів обробляється по черзі. Самі проміси в масиві вже запущені й виконуються паралельно, але цикл чекає їх у порядку масиву: швидкий результат з кінця масиву буде оброблено лише після повільного з початку, а відхилений проміс у кінці може спричинити неперехоплене відхилення, поки цикл чекає першого. Для паралельного очікування з обробкою всіх результатів використовують `Promise.all` чи `Promise.allSettled`, а для обробки в порядку готовності — окремі черги.

37. Ітератор масиву зберігає лише поточний індекс і щоразу читає `array[index]`, перевіряючи `index < array.length` на момент виклику `next()`. Тому він бачить усі зміни: елементи, додані в кінець, будуть відвідані (і цикл з `push` може стати нескінченним), а видалення елементів перед поточною позицією (`shift`, `splice`) зсуває решту вліво, і наступний елемент буде пропущено. Діри повертаються як `undefined`. Безпечні підходи: ітерувати копію (`for (const x of [...arr])`), збирати зміни окремо й застосовувати після циклу, будувати новий масив через `filter`/`map`, або обходити з кінця за індексом, якщо треба видаляти.

38. Потрібно додати метод `[Symbol.iterator]()`, що повертає ітератор. Варіанти: делегувати внутрішньому сховищу (`return this.#items.values()`), якщо дані лежать у масиві чи `Map`; написати об'єкт-ітератор вручну з методом `next()`, станом у замиканні та, за потреби, `return()` — максимальний контроль і продуктивність, але багато коду; реалізувати метод як генератор (`*[Symbol.iterator]() { for (let n = this.head; n; n = n.next) yield n.value; }`) — найкоротше, з автоматичною підтримкою `return`, `throw` і `finally`, а рекурсивні обходи дерев зручно писати через `yield*`. Додатково варто надати іменовані ітератори (`keys()`, `values()`, `entries()`, `inorder()`, `bfs()`) і вирішити, що відбувається при зміні структури під час обходу: живий ітератор, знімок або помилка.

39. Один з розв'язків:

   ```js
   class LinkedList {
     #head = null;
     #tail = null;

     push(...values) {
       for (const value of values) {
         const node = { value, next: null };
         if (this.#tail) this.#tail.next = node;
         else this.#head = node;
         this.#tail = node;
       }
       return this;
     }

     entries() {
       let node = this.#head;
       let index = 0;
       return {
         next() {
           if (!node) return { value: undefined, done: true };
           const value = [index++, node.value];
           node = node.next;
           return { value, done: false };
         },
         [Symbol.iterator]() {
           return this;
         },
       };
     }

     [Symbol.iterator]() {
       const entries = this.entries();
       return {
         next() {
           const r = entries.next();
           return r.done ? r : { value: r.value[1], done: false };
         },
         [Symbol.iterator]() {
           return this;
         },
       };
     }
   }

   const list = new LinkedList().push("a", "b", "c");
   console.log([...list], [...list.entries()], Object.fromEntries(list.entries()), Iterator.from(list).map((s) => s.toUpperCase()).toArray());
   ```

   Перевірка:

   ```text
   ▶ [ 'a', 'b', 'c' ] [ [ 0, 'a' ], [ 1, 'b' ], [ 2, 'c' ] ] { '0': 'a', '1': 'b', '2': 'c' } [ 'A', 'B', 'C' ]
   ```

40. Один з розв'язків:

   ```js
   function zip(...iterables) {
     const iterators = iterables.map((it) => it[Symbol.iterator]());
     let finished = false;
     const closeAll = () => {
       if (finished) return;
       finished = true;
       for (const it of iterators) it.return?.();
     };
     return {
       next() {
         if (finished) return { value: undefined, done: true };
         const results = iterators.map((it) => it.next());
         if (results.some((r) => r.done)) {
           closeAll();
           return { value: undefined, done: true };
         }
         return { value: results.map((r) => r.value), done: false };
       },
       return() {
         closeAll();
         return { value: undefined, done: true };
       },
       [Symbol.iterator]() {
         return this;
       },
     };
   }

   const log = [];
   const tracked = {
     [Symbol.iterator]() {
       let i = 0;
       return { next: () => ({ value: i++, done: false }), return: () => (log.push("tracked closed"), { done: true }) };
     },
   };
   console.log([...zip("abc", [1, 2], tracked)], log);
   const [firstPair] = zip(tracked, "xyz");
   console.log(firstPair, log);
   ```

   Перевірка:

   ```text
   ▶ [ [ 'a', 1, 0 ], [ 'b', 2, 1 ] ] [ 'tracked closed' ]
   ▶ [ 0, 'x' ] [ 'tracked closed', 'tracked closed' ]
   ```

41. Один з розв'язків:

   ```js
   function* chunk(iterable, size) {
     let batch = [];
     for (const x of iterable) {
       batch.push(x);
       if (batch.length === size) {
         yield batch;
         batch = [];
       }
     }
     if (batch.length) yield batch;
   }

   function* window(iterable, size) {
     const buf = [];
     for (const x of iterable) {
       buf.push(x);
       if (buf.length > size) buf.shift();
       if (buf.length === size) yield [...buf];
     }
   }

   function* naturals() {
     for (let n = 1; ; n++) yield n;
   }

   console.log([...chunk([1, 2, 3, 4, 5], 2)], chunk(naturals(), 3).take(2).toArray(), [...window("abcd", 2)], window(naturals(), 3).drop(5).take(1).toArray());
   ```

   Перевірка:

   ```text
   ▶ [ [ 1, 2 ], [ 3, 4 ], [ 5 ] ] [ [ 1, 2, 3 ], [ 4, 5, 6 ] ] [ [ 'a', 'b' ], [ 'b', 'c' ], [ 'c', 'd' ] ] [ [ 6, 7, 8 ] ]
   ```

42. Один з розв'язків:

   ```js
   class Tree {
     constructor(value, children = []) {
       this.value = value;
       this.children = children;
     }

     *depthFirst() {
       yield this.value;
       for (const child of this.children) yield* child.depthFirst();
     }

     *breadthFirst() {
       const queue = [this];
       for (let i = 0; i < queue.length; i++) {
         yield queue[i].value;
         queue.push(...queue[i].children);
       }
     }

     [Symbol.iterator]() {
       return this.depthFirst();
     }
   }

   const t = new Tree("root", [new Tree("a", [new Tree("a1"), new Tree("a2")]), new Tree("b", [new Tree("b1")])]);
   console.log([...t], [...t.breadthFirst()], t.breadthFirst().find((v) => v.startsWith("b")), t.depthFirst().filter((v) => v.length === 2).toArray());
   ```

   Перевірка:

   ```text
   ▶ [ 'root', 'a', 'a1', 'a2', 'b', 'b1' ] [ 'root', 'a', 'b', 'a1', 'a2', 'b1' ] b [ 'a1', 'a2', 'b1' ]
   ```

43. Один з розв'язків:

   ```js
   class Paginator {
     constructor(fetchPage) {
       this.fetchPage = fetchPage;
     }

     async *[Symbol.asyncIterator]() {
       for (let page = 1; ; page++) {
         const { items, hasMore } = await this.fetchPage(page);
         yield* items;
         if (!hasMore) return;
       }
     }
   }

   const requested = [];
   const fakeApi = async (page) => {
     requested.push(page);
     return { items: [`p${page}-1`, `p${page}-2`], hasMore: page < 5 };
   };
   const taken = [];
   for await (const item of new Paginator(fakeApi)) {
     taken.push(item);
     if (taken.length === 3) break;
   }
   const firstRun = [...requested];
   console.log(taken, firstRun, (await Array.fromAsync(new Paginator(fakeApi))).length);
   ```

   Перевірка:

   ```text
   ▶ [ 'p1-1', 'p1-2', 'p2-1' ] [ 1, 2 ] 10
   ```

44. Один з розв'язків:

   ```js
   function peekable(iterable) {
     const it = iterable[Symbol.iterator]();
     let buffered = null;
     return {
       peek() {
         buffered ??= it.next();
         return buffered;
       },
       next() {
         const r = buffered ?? it.next();
         buffered = null;
         return r;
       },
       [Symbol.iterator]() {
         return this;
       },
     };
   }

   function runLength(iterable) {
     const p = peekable(iterable);
     const out = [];
     for (const x of p) {
       let count = 1;
       while (!p.peek().done && p.peek().value === x) {
         p.next();
         count++;
       }
       out.push(`${x}${count}`);
     }
     return out.join("");
   }

   const p = peekable([1, 2]);
   console.log(p.peek().value, p.peek().value, p.next().value, [...p], runLength("aaabccdddd"), runLength([]));
   ```

   Перевірка:

   ```text
   ▶ 1 1 1 [ 2 ] a3b1c2d4
   ```

45. Один з розв'язків:

   ```js
   function take(iterable, n) {
     const source = iterable[Symbol.iterator]();
     let remaining = n;
     return {
       next() {
         if (remaining <= 0) return { value: undefined, done: true };
         const r = source.next();
         if (r.done) {
           remaining = 0;
           return r;
         }
         if (--remaining === 0) source.return?.();
         return r;
       },
       return(value) {
         remaining = 0;
         source.return?.();
         return { value, done: true };
       },
       [Symbol.iterator]() {
         return this;
       },
     };
   }

   const log = [];
   const infinite = {
     [Symbol.iterator]() {
       let i = 0;
       return { next: () => ({ value: i++, done: false }), return: () => (log.push("source closed"), { done: true }) };
     },
   };
   console.log([...take(infinite, 3)], log, [...take([1, 2], 5)], [...take("abc", 0)]);
   ```

   Перевірка:

   ```text
   ▶ [ 0, 1, 2 ] [ 'source closed' ] [ 1, 2 ] []
   ```

46. Один з розв'язків:

   ```js
   function* merge(...sortedIterables) {
     const heads = sortedIterables.map((it) => {
       const iterator = it[Symbol.iterator]();
       return { iterator, current: iterator.next() };
     });
     while (true) {
       let best = null;
       for (const h of heads) if (!h.current.done && (best === null || h.current.value < best.current.value)) best = h;
       if (!best) return;
       yield best.current.value;
       best.current = best.iterator.next();
     }
   }

   function* multiples(k) {
     for (let n = k; ; n += k) yield n;
   }

   console.log([...merge([1, 4, 9], [2, 3, 10], [], [5])], merge(multiples(3), multiples(5)).take(8).toArray());
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   1, 2,  3, 4,
   ▶   5, 9, 10
   ▶ ] [
   ▶    3,  5,  6,  9,
   ▶   10, 12, 15, 15
   ▶ ]
   ```

47. Один з розв'язків:

   ```js
   class Matrix {
     constructor(data) {
       this.data = data;
     }

     *rows() {
       yield* this.data;
     }

     *columns() {
       for (let c = 0; c < this.data[0].length; c++) yield this.data.map((row) => row[c]);
     }

     *cells() {
       for (const [r, row] of this.data.entries()) for (const [c, value] of row.entries()) yield { r, c, value };
     }
   }

   const m = new Matrix([
     [1, 2, 3],
     [4, 5, 6],
     [7, 8, 9],
   ]);
   const diagonal = m.cells().filter(({ r, c }) => r === c).reduce((sum, { value }) => sum + value, 0);
   const colMax = m.columns().map((col) => Math.max(...col)).toArray();
   console.log(diagonal, colMax, m.rows().map((r) => r.join("")).toArray().join("/"), m.cells().find(({ value }) => value > 5));
   ```

   Перевірка:

   ```text
   ▶ 15 [ 7, 8, 9 ] 123/456/789 { r: 1, c: 2, value: 6 }
   ```

48. Один з розв'язків:

   ```js
   async function* throttle(source, maxPerTick) {
     let passed = 0;
     for await (const event of source) {
       if (event === "tick") {
         passed = 0;
         continue;
       }
       if (passed < maxPerTick) {
         passed++;
         yield event;
       }
     }
   }

   async function* events() {
     for (const e of ["a", "b", "c", "tick", "d", "tick", "e", "f", "g", "h"]) {
       await null;
       yield e;
     }
   }

   console.log(await Array.fromAsync(throttle(events(), 2)));
   ```

   Перевірка:

   ```text
   ▶ [ 'a', 'b', 'd', 'e', 'f' ]
   ```

49. Один з розв'язків:

   ```js
   class Range {
     constructor(start, end, step = 1) {
       if (step === 0) throw new RangeError("step must not be 0");
       Object.assign(this, { start, end, step });
     }

     get length() {
       return Math.max(0, Math.ceil((this.end - this.start) / this.step));
     }

     includes(x) {
       const offset = (x - this.start) / this.step;
       return Number.isInteger(offset) && offset >= 0 && offset < this.length;
     }

     *[Symbol.iterator]() {
       for (let i = 0; i < this.length; i++) yield this.start + i * this.step;
     }
   }

   const r = new Range(10, 0, -3);
   console.log([...r], [...r].length, r.length, r.includes(4), r.includes(5), new Range(0, 5).includes(5), [...new Range(1, 1)]);
   try {
     new Range(0, 1, 0);
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ [ 10, 7, 4, 1 ] 4 4 true false false []
   ▶ step must not be 0
   ```

50. Один з розв'язків:

   ```js
   const N = 1_000_000;
   let arrayCalls = 0;
   const viaArray = Array.from({ length: N }, (_, i) => i + 1)
     .map((n) => (arrayCalls++, [n, n * n]))
     .find(([, sq]) => sq % 9973 === 0)[0];

   function* naturals(limit) {
     for (let n = 1; n <= limit; n++) yield n;
   }
   let iterCalls = 0;
   const viaIterator = naturals(N)
     .map((n) => (iterCalls++, [n, n * n]))
     .find(([, sq]) => sq % 9973 === 0)[0];

   console.log(viaArray, viaIterator, arrayCalls, iterCalls);
   ```

   Перевірка:

   ```text
   ▶ 9973 9973 1000000 9973
   ```

51. Ні. Ітератор, що впав, вважається зламаним, і прибрати за собою мусить сам — до того, як кинути.

52. `▶ 1 3 3`

53. `▶ [ 1, 2, 3, 4 ] [ 1, 2, [ 3 ] ]`

54. `▶ [ 0, 1, 2 ]`

   Попросити `take(4)` тут не можна: четвертого унікального немає, і цикл шукатиме вічно.

55. `▶ [[1,[1,3]],[0,[2,4]],[1,[5]]]`

56. `▶ a a b [ 'b', 'c' ] true`

   Основа будь-якого розбирача: вирішити, що робити, не з'ївши символу.

57. `▶ 299999`

   Розгортання кладе всі значення в стек аргументів. `reduce` тримає одне.

58. `▶ [ 0, 1, 2 ] [ 'closed' ]`

59. Вивід:

   ```text
   ▶ a closed
   ▶ 1 true
   ```

   Деструктуризація взяла одне значення й закрила ітератор, тож далі він порожній.

60. Їх уже почали читати, але до кінця не дійшли. Без `return()` не виконаються їхні `finally`: лишаться відкриті файли, з'єднання, підписки.
