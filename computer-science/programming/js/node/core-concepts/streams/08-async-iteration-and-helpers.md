# Потоки як ітератори

`for await (const chunk of stream)` читається як звичайний цикл — і саме в цьому сила. Пауза — це `await`, прибирання — це вихід із циклу, помилка — це `catch`, стан — це змінна перед циклом. Усе, для чого раніше було по події, стало синтаксисом. Розберемо, що під ним, як будувати з генераторів цілі конвеєри, і де ця зручність має ціну.

Пов'язані нотатки: [02-readable-streams.md](02-readable-streams.md), [05-duplex-and-transform.md](05-duplex-and-transform.md), [asynchronous.md](../../../common/asynchronous/asynchronous.md), [iterator.md](../../../common/data-structures/iterator/iterator.md), [[Потоки Node.js — зміст]].

---

## 1. Що робить цикл

`Readable` має метод `[Symbol.asyncIterator]`. Цикл працює в режимі «на вимогу»: прочитати, що є; немає — чекати на `readable`; кінець — вийти; помилка — кинути.

```js
import { Readable } from "node:stream";

const iterate = async function* (stream) {
  let wake = () => {};
  const signal = () => wake();
  for (const event of ["readable", "end", "error", "close"]) stream.on(event, signal);
  try {
    while (true) {
      const waiting = new Promise((done) => (wake = done));
      const chunk = stream.destroyed ? null : stream.read();
      if (chunk !== null) yield chunk;
      else if (stream.errored) throw stream.errored;
      else if (stream.readableEnded) return;
      else if (stream.destroyed) throw new Error("premature close");
      else await waiting;
    }
  } finally {
    stream.destroy();
  }
};
const collect = async (source) => {
  const items = [];
  try {
    for await (const item of source) items.push(item);
  } catch (error) {
    items.push(error.message);
  }
  return items;
};
console.log(await collect(iterate(Readable.from([1, 2, 3]))));
console.log(await collect(iterate(Readable.from((function* () { yield 1; throw new Error("broke"); })()))));
```

```text
[ 1, 2, 3 ]
[ 1, 'broke' ]
```

Двадцять рядків, і в них усе: чому цикл не губить даних (тягне сам), чому протитиск є (поки тіло працює, `read` не кличуть, буфер повний, джерело стоїть), чому `break` закриває файл (`finally`).

Тонке місце — `const waiting` створено **до** `read()`. Навпаки було б гонитвою: подія між «прочитав `null`» і «почав чекати» загубилася б, і цикл завис би назавжди.

## 2. Генератор як ланка

Асинхронний генератор, що приймає ітероване й видає ітероване, — це повноцінний `Transform`:

| `Transform` | генератор |
|---|---|
| поле для стану | змінна перед циклом |
| `push(x)` | `yield x` |
| `done()` | наступний виток |
| `_flush` | код після циклу |
| `done(error)` | `throw` |
| `_destroy` | `finally` |

```js
import { pipeline } from "node:stream/promises";

const map = (f) => async function* (source) { for await (const x of source) yield f(x); };
const filter = (test) => async function* (source) { for await (const x of source) if (test(x)) yield x; };
const batch = (size) =>
  async function* (source) {
    let items = [];
    for await (const x of source) {
      items.push(x);
      if (items.length < size) continue;
      yield items;
      items = [];
    }
    if (items.length) yield items;
  };
const take = (count) =>
  async function* (source) {
    let left = count;
    if (!left) return;
    for await (const x of source) {
      yield x;
      if (--left === 0) return;
    }
  };
const naturals = function* () { for (let i = 1; ; i++) yield i; };
console.log(await pipeline(naturals, filter((x) => x % 3 === 0), map((x) => x * x), take(7), batch(3), (rows) => Array.fromAsync(rows)));
```

```text
[ [ 9, 36, 81 ], [ 144, 225, 324 ], [ 441 ] ]
```

Джерело нескінченне, а програма завершилася: `take` вийшов, його `return` закрив попередній генератор, той — попередній. Закриття йде **назад**, як у трубі Unix, коли `head` пішов.

Генератор має ще одну перевагу над `Transform`: зупиняється на **кожному** `yield`, а не лише між вхідними шматками ([05-duplex-and-transform.md](05-duplex-and-transform.md), §10).

## 3. Вбудовані помічники

`Readable` має методи, як у масиву: `map`, `filter`, `flatMap`, `take`, `drop`, `forEach`, `some`, `every`, `find`, `reduce`, `toArray`. Вони ліниві: нічого не діється, доки хтось не почне читати.

Найцінніше в них — `concurrency`. Обробляє кілька елементів водночас, а **порядок результатів зберігає**:

```js
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const run = async (concurrency) => {
  let active = 0;
  let peak = 0;
  const finished = [];
  const start = performance.now();
  const result = await Readable.from([60, 20, 40, 20])
    .map(
      async (ms) => {
        peak = Math.max(peak, ++active);
        await sleep(ms);
        active--;
        finished.push(ms);
        return ms;
      },
      { concurrency },
    )
    .toArray();
  return { concurrency, peak, result, finished, about: Math.round((performance.now() - start) / 20) * 20 };
};
console.log(await run(1));
console.log(await run(2));
```

```text
{
  concurrency: 1,
  peak: 1,
  result: [ 60, 20, 40, 20 ],
  finished: [ 60, 20, 40, 20 ],
  about: 160
}
{
  concurrency: 2,
  peak: 2,
  result: [ 60, 20, 40, 20 ],
  finished: [ 20, 60, 40, 20 ],
  about: 80
}
```

Закінчили в іншому порядку, а вийшли в початковому: готовий швидкий чекає на повільного попередника. Це зветься **блокуванням голови черги**: один дуже довгий елемент затримає всіх за ним.

Ці методи позначено як експериментальні: для бібліотеки чи довгого проєкту перевірте стан у документації своєї версії або візьміть власні — вони короткі.

## 4. Паралельність із межею своїми руками

Коли порядок **не** важливий, можна віддавати готове одразу. Це зразок, який варто вміти написати:

```js
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const mapUnordered = (limit, work) =>
  async function* (source) {
    const running = new Set();
    for await (const item of source) {
      const task = Promise.resolve(work(item)).then((value) => ({ task, value }));
      task.catch(() => {});
      running.add(task);
      if (running.size < limit) continue;
      const { task: finished, value } = await Promise.race(running);
      running.delete(finished);
      yield value;
    }
    while (running.size) {
      const { task: finished, value } = await Promise.race(running);
      running.delete(finished);
      yield value;
    }
  };
let pulled = 0;
const source = async function* () {
  for (const ms of [90, 30, 60, 10]) {
    pulled++;
    yield ms;
  }
};
const order = [];
for await (const ms of mapUnordered(2, async (ms) => (await sleep(ms), ms))(Readable.from(source(), { highWaterMark: 1 }))) order.push(ms);
console.log(order, pulled);
```

```text
[ 30, 90, 60, 10 ] 4
```

Межа працює сама: поки місця немає, генератор не бере наступного з джерела — протитиск дійшов до нього. Порівняйте з `Promise.all(items.map(work))`, де меж немає взагалі.

Яку межу ставити? Не «більше — краще», а стільки, скільки витримає **найслабший**: зовнішній сервіс, пул з'єднань бази. Починають із 5–10 і міряють.

## 5. Події як ітератор

`events.on(emitter, name)` перетворює події на асинхронний ітератор. Зручно, але пам'ятайте про буфер: події, що прийшли, поки тіло циклу працює, **накопичуються без межі**.

```js
import { EventEmitter, on } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const sensor = new EventEmitter();
const stop = new AbortController();
const feed = async () => {
  for (let i = 1; i <= 6; i++) {
    sensor.emit("value", i);
    await sleep(5);
  }
  sensor.emit("done");
};
const got = [];
const feeding = feed();
for await (const [value] of on(sensor, "value", { close: ["done"], signal: stop.signal })) {
  got.push(value);
  await sleep(10);
}
await feeding;
console.log(got);
```

```text
[ 2, 3, 4, 5, 6 ]
```

Першої події немає: її випустили до того, як цикл підписався. `on` підписується в мить виклику, не раніше.

Та сама пастка чатує в `readline`. Між `createInterface` і циклом не можна ставити `await`: рядки, що встигнуть прийти, пропадуть.

```js
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const count = async (pause) => {
  const lines = createInterface({ input: Readable.from(["one\ntwo\n", "three\n"], { objectMode: false }) });
  if (pause) await sleep(20);
  let total = 0;
  const reading = (async () => { for await (const _ of lines) total++; })();
  await Promise.race([reading, sleep(50)]);
  return total;
};
console.log("loop at once:", await count(false), "| loop after await:", await count(true));
```

```text
loop at once: 3 | loop after await: 0
```

## 6. Злити кілька джерел

По черзі — це просто `yield*`:

```js
const concat = async function* (...sources) {
  for (const source of sources) yield* source;
};
```

Водночас, хто перший, — як `mapUnordered`, тільки задачами є виклики `next()`:

```js
import { setTimeout as sleep } from "node:timers/promises";

const merge = async function* (...sources) {
  const iterators = sources.map((source) => source[Symbol.asyncIterator]());
  const next = (i) => iterators[i].next().then((step) => ({ i, step }));
  const waiting = new Map(iterators.map((_, i) => [i, next(i)]));
  try {
    while (waiting.size) {
      const { i, step } = await Promise.race(waiting.values());
      if (step.done) waiting.delete(i);
      else {
        waiting.set(i, next(i));
        yield step.value;
      }
    }
  } finally {
    await Promise.allSettled([...waiting.keys()].map((i) => iterators[i].return?.()));
  }
};
const ticks = async function* (name, times) {
  for (const ms of times) {
    await sleep(ms);
    yield name;
  }
};
console.log((await Array.fromAsync(merge(ticks("a", [10, 40, 40]), ticks("b", [30, 40])))).join(""));
```

```text
ababa
```

А якщо обидва джерела **відсортовані**, їх зливають порівнянням голів — сталою пам'яттю. Це серце зовнішнього сортування: файл на 20 ГБ ділять на шматки, що вміщуються, сортують кожен, а тоді зливають.

```js
const mergeSorted = async function* (compare, ...sources) {
  const iterators = sources.map((source) => (source[Symbol.asyncIterator] ?? source[Symbol.iterator]).call(source));
  const heads = await Promise.all(iterators.map((iterator) => iterator.next()));
  while (true) {
    let best = -1;
    for (const [i, head] of heads.entries()) if (!head.done && (best < 0 || compare(head.value, heads[best].value) < 0)) best = i;
    if (best < 0) return;
    yield heads[best].value;
    heads[best] = await iterators[best].next();
  }
};
console.log(await Array.fromAsync(mergeSorted((a, b) => a - b, [1, 4, 9], [2, 3, 10], [5])));
```

```text
[
  1, 2,  3, 4,
  5, 9, 10
]
```

## 7. Ціна зручності

Кожен `yield` і кожен виток `for await` — це проміс, а то й кілька. На шматках по 64 КіБ це непомітно: десяток мікросекунд на шістдесят кілобайтів роботи. На **дрібних** елементах — рядках, об'єктах — накладні витрати стають більшими за саму роботу.

```js
import { pipeline } from "node:stream/promises";

const rows = Array.from({ length: 300_000 }, (_, i) => i);
const batches = Array.from({ length: 300 }, (_, i) => rows.slice(i * 1000, i * 1000 + 1000));
const time = async (run) => {
  const start = performance.now();
  const sum = await run();
  return { sum, ms: performance.now() - start };
};
const single = await time(() =>
  pipeline(rows, async function* (source) { for await (const x of source) yield x + 1; }, async (source) => {
    let sum = 0;
    for await (const x of source) sum += x;
    return sum;
  }),
);
const batched = await time(() =>
  pipeline(batches, async function* (source) { for await (const items of source) yield items.map((x) => x + 1); }, async (source) => {
    let sum = 0;
    for await (const items of source) for (const x of items) sum += x;
    return sum;
  }),
);
console.log("same answer:", single.sum === batched.sum, "| batches at least 5 times faster:", single.ms > batched.ms * 5);
```

```text
same answer: true | batches at least 5 times faster: true
```

Ліки — **пачки**: передавати масиви по сотні-тисячі елементів. Асинхронний крок стає одним на пачку, а всередині — звичайний синхронний цикл. Так роблять і розбирачі рядків у швидких бібліотеках.

## Ключовий приклад: сторінки чужого API

Сервіс віддає користувачів сторінками. Знайти перших трьох, що підходять, і не завантажити зайвого.

**Спосіб 1 — зібрати всі сторінки, тоді шукати.** Сто запитів заради трьох записів.

**Спосіб 2 — цикл із умовою виходу.** Ощадливо, але завантаження й пошук сплетені в одну функцію.

**Спосіб 3 — генератор сторінок + звичайний цикл.** Джерело не знає про умову, пошук не знає про сторінки.

```js
let requests = 0;
const api = async (page) => {
  requests++;
  return { users: [1, 2, 3, 4].map((i) => ({ id: page * 4 + i })), next: page < 99 ? page + 1 : null };
};
const fits = (user) => user.id % 3 === 0;

const all = [];
for (let page = 0; page !== null; ) {
  const answer = await api(page);
  all.push(...answer.users);
  page = answer.next;
}
console.log("1.", all.filter(fits).slice(0, 3).map((user) => user.id), "requests:", requests);

requests = 0;
const mixed = [];
for (let page = 0; page !== null && mixed.length < 3; ) {
  const answer = await api(page);
  for (const user of answer.users) if (fits(user) && mixed.length < 3) mixed.push(user.id);
  page = answer.next;
}
console.log("2.", mixed, "requests:", requests);

requests = 0;
const users = async function* () {
  for (let page = 0; page !== null; ) {
    const answer = await api(page);
    yield* answer.users;
    page = answer.next;
  }
};
const found = [];
for await (const user of users()) {
  if (fits(user)) found.push(user.id);
  if (found.length === 3) break;
}
console.log("3.", found, "requests:", requests);
```

```text
1. [ 3, 6, 9 ] requests: 100
2. [ 3, 6, 9 ] requests: 3
3. [ 3, 6, 9 ] requests: 3
```

**Урок:** генератор розділяє «звідки беруться дані» і «скільки їх треба». Лінь з'являється сама.

## Кілька способів зрозуміти

- **Розмова замість гучномовця.** Події — оголошення на вокзалі: прослухали — минуло. Ітератор — «наступний, будь ласка».
- **Ланцюжок відер.** Кожен генератор бере відро, лише коли передав попереднє.
- **Звичайна функція, розтягнута в часі.** `reduce` над потоком — той самий `reduce`, між кроками якого минають секунди.

## Передбачте

1. Два `for await` над одним потоком по черзі.

*Міркування:* перший дочитав і знищив. Другий отримає порожньо.

2. `return` усередині циклу, що читає файл.

*Міркування:* те саме, що `break`: файл закриється до повернення значення.

3. `.map(f, { concurrency: 5 })`, третій елемент кидає помилку.

*Міркування:* результати перших двох вийдуть, далі — помилка; уже розпочаті роботи ніхто не відкотить.

4. Генератор-ланка без `yield`.

*Міркування:* з'їдає вхід і нічого не видає. Законно: лічильник або приймач.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `await` між `createInterface` і циклом | утрачені рядки | цикл одразу |
| `Promise.all` на весь потік | паралельність без меж | `mapUnordered` |
| Обробляти по одному дрібному елементу | повільно | пачки |
| `stream.map(f)` і не прочитати | нічого не сталося | ліниве: потрібен споживач |
| `yield` замість `yield*` | масиви замість елементів | `yield*` |

## Шпаргалка

- Цикл = темп + прибирання + помилки.
- `Transform` ≈ генератор; `flush` ≈ код після циклу.
- Порядок важливий → `map({ concurrency })`; ні → `Promise.race` над множиною.
- Дрібні елементи — пачками.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `for await` сповільнює джерело, якщо тіло циклу довге?

**2.** Що виведе?

```js
import { Readable } from "node:stream";

console.log(await Readable.from([5, 1, 4, 2, 3]).filter((x) => x > 1).map((x) => x * 10).take(2).toArray());
```

**3.** Чим у генераторі замінити `_flush`?

**4.** Запишіть генератор, що нумерує елементи.

```js
const enumerate = async function* (source, start = 1) {
  let i = start;
  for await (const item of source) yield [i++, item];
};
console.log(await Array.fromAsync(enumerate(["a", "b"])));
```

### Рівень 2. Розуміння

**5.** Десять елементів по 100 мс, `concurrency: 5`, але перший триває 1 с. Коли вийде другий результат?

**6.** Чому в `mapUnordered` потрібне `task.catch(() => {})`, хоча помилку все одно побачить `Promise.race`?

**7.** Чому `break` у циклі над `users()` зупиняє запити, хоча генератор про `break` не знає?

**8.** Чому пачки по 1000 швидші, а по 1 000 000 — знову гірші?

### Рівень 3. Застосування

**9.** Напишіть `batchOrTimeout(size, ms)`: віддати пачку, коли повна **або** коли минув час.

```js
import { setTimeout as sleep } from "node:timers/promises";

const batchOrTimeout = (size, ms) =>
  async function* (source) {
    const iterator = source[Symbol.asyncIterator]();
    let items = [];
    let pending = iterator.next();
    let deadline;
    try {
      while (true) {
        const winner = items.length ? await Promise.race([pending, deadline]) : await pending;
        if (winner === "time") {
          yield items;
          items = [];
          continue;
        }
        if (winner.done) break;
        if (!items.length) deadline = sleep(ms, "time");
        items.push(winner.value);
        pending = iterator.next();
        if (items.length === size) {
          yield items;
          items = [];
        }
      }
      if (items.length) yield items;
    } finally {
      await iterator.return?.();
    }
  };
const source = async function* () {
  for (const [pause, value] of [[0, 1], [0, 2], [0, 3], [0, 4], [100, 5]]) {
    await sleep(pause);
    yield value;
  }
};
console.log(await Array.fromAsync(batchOrTimeout(3, 30)(source())));
```

**10.** Напишіть `groupByKey` для **відсортованого** потоку зі сталою пам'яттю.

```js
const groupSorted = (key) =>
  async function* (source) {
    let group;
    for await (const item of source) {
      const name = key(item);
      if (group && group.name !== name) {
        yield group;
        group = undefined;
      }
      group ??= { name, count: 0 };
      group.count++;
    }
    if (group) yield group;
  };
console.log(await Array.fromAsync(groupSorted((word) => word[0])(["ant", "ape", "bee", "cat", "cow"])));
```

**11.** Чому зовнішнє сортування читає файл лише двічі, хоч би який він великий?

### Відповіді

1. Поки тіло працює, ніхто не кличе `read()`. Буфер доходить до мітки, і `_read` більше не викликають.

2. `[ 50, 40 ]` — `1` відсіяно, далі перші два. Решту потоку навіть не брали.

3. Кодом після циклу `for await`.

4. `[ [ 1, 'a' ], [ 2, 'b' ] ]` — стан — звичайна змінна перед циклом; на кожен виклик своя.

5. Після першого, через секунду: порядок збережено. Якщо порядок не потрібен, `mapUnordered` віддав би другий за 100 мс.

6. Якщо дві роботи впадуть, `race` повідомить про першу, генератор завершиться, а друга лишиться відхиленим промісом без обробника — і процес упаде. Порожній `catch` позначає її як почуту; першу помилку він не ховає.

7. Цикл викликає `iterator.return()`; генератор, що стоїть на `yield`, виходить звідти через `finally` і більше не виконується.

8. Асинхронних кроків менше, але пачка займає пам'ять, затримує перший результат і довго не відпускає цикл подій.

9. `[ [ 1, 2, 3 ], [ 4 ], [ 5 ] ]` — `pending` не скасовують, а доносять до наступного витка, — інакше елемент загубився б. Так надсилають журнали й метрики: великими пачками під навантаженням і без довгого чекання в тиші.

10. Вивід:

   ```text
   [
     { name: 'a', count: 2 },
     { name: 'b', count: 1 },
     { name: 'c', count: 2 }
   ]
   ```

   Відсортованість дає право закрити групу, щойно ключ змінився. Це `uniq -c` після `sort`.

11. Прохід перший: шматки, що вміщуються, сортуємо й пишемо. Другий: зливаємо всі відразу, тримаючи по одному елементу (на ділі — по буферу) від кожного. Третій потрібен, лише коли шматків більше, ніж можна відкрити водночас.
