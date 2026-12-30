# Черга і дек — перший прийшов, перший пішов

Черга — абстрактний тип даних з дисципліною **FIFO** (first in, first out): елементи додаються в **хвіст** (`enqueue`), а забираються з **голови** (`dequeue`). Як черга в магазині: хто першим став, той першим і обслуговується. **Дек** (deque, double-ended queue) — узагальнення, де додавати й забирати можна з обох кінців; він одночасно і стек, і черга. Черги лежать в основі event loop JavaScript (черги задач і мікрозадач), обходу в ширину (BFS), буферизації потоків, планувальників задач, черг повідомлень (BullMQ, RabbitMQ, Kafka), обмеження швидкості та «ковзного вікна». У JavaScript немає вбудованої черги, а очевидне рішення — масив з `shift` — має пастку продуктивності, тому реалізації черги варто знати добре.

Пов'язані нотатки: [Stack.md](../Stack/Stack.md), [Array.md](../Array/Array.md), [TypedArray.md](../Array/TypedArray.md), [LinkedList.md](../LinkedList/LinkedList.md), [Heap.md](../Heap/Heap.md), [Graph.md](../Graph/Graph.md), [bfs.md](../../../../../algorithms/graphs/bfs.md), [sliding-window.md](../../../../../algorithms/techniques/sliding-window.md), [12.4-events-scheduling-and-queues.md](../../../node/nest/12.4-events-scheduling-and-queues.md).

## 1. Інтерфейс

| Операція | Опис | Цільова складність |
|---|---|---|
| `enqueue(x)` / `push` / `offer` | додати в хвіст | O(1) |
| `dequeue()` / `shift` / `poll` | забрати з голови | O(1) |
| `peek()` / `front()` | подивитися голову | O(1) |
| `size`, `isEmpty()` | розмір | O(1) |

Для дека додаються `pushFront`, `pushBack`, `popFront`, `popBack`, `peekFront`, `peekBack` — усі O(1).

```js
const queue = [];
queue.push("a");
queue.push("b", "c");
console.log(queue.shift(), queue[0], queue.shift(), queue.length, queue.shift(), queue.shift());
```

```text
▶ a b b 1 c undefined
```

## 2. Чому `Array.prototype.shift` — пастка

`shift` видаляє перший елемент і **зсуває** всі інші на одну позицію вліво — O(n). Черга з n елементів, яку повністю обробили через `shift`, коштує O(n²). Для десятків елементів це непомітно, для сотень тисяч — секунди. (V8 має оптимізацію «left-trimming», яка іноді робить `shift` дешевшим для малих масивів, але покладатися на неї не можна: для великих масивів і масивів з «дірками» вона не працює.)

```js
const N = 100_000;
const time = (fn) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};
const tShift = time(() => {
  const q = Array.from({ length: N }, (_, i) => i);
  while (q.length) q.shift();
});
const tIndex = time(() => {
  const q = Array.from({ length: N }, (_, i) => i);
  let head = 0;
  while (head < q.length) q[head++];
});
console.log(tShift > tIndex);
```

```text
▶ true
```

## 3. Реалізації

### Масив з індексом голови

Замість зсуву — індекс `head`, що просто рухається вперед. Щоб пам'ять не росла безмежно, коли голова «відстала» далеко, масив періодично ущільнюють (`slice(head)`), — амортизовано O(1).

```js
class ArrayQueue {
  #items = [];
  #head = 0;

  enqueue(x) {
    this.#items.push(x);
  }

  dequeue() {
    if (this.#head === this.#items.length) return undefined;
    const value = this.#items[this.#head];
    this.#items[this.#head++] = undefined;
    if (this.#head > 1024 && this.#head * 2 > this.#items.length) {
      this.#items = this.#items.slice(this.#head);
      this.#head = 0;
    }
    return value;
  }

  peek() {
    return this.#items[this.#head];
  }

  get size() {
    return this.#items.length - this.#head;
  }
}
const aq = new ArrayQueue();
for (let i = 0; i < 5000; i++) aq.enqueue(i);
let last;
for (let i = 0; i < 4000; i++) last = aq.dequeue();
console.log(last, aq.peek(), aq.size);
```

```text
▶ 3999 4000 1000
```

Запис `undefined` на місце забраного елемента звільняє посилання для збирача сміття ще до ущільнення.

### Зв'язний список

Тримаємо посилання на голову й хвіст. `enqueue` чіпляє новий вузол до хвоста, `dequeue` переносить голову на наступний вузол. Кожна операція строго O(1), черга не має межі ємності, але кожен елемент — окремий об'єкт.

```js
class LinkedQueue {
  #head = null;
  #tail = null;
  #size = 0;

  enqueue(value) {
    const node = { value, next: null };
    if (this.#tail) this.#tail.next = node;
    else this.#head = node;
    this.#tail = node;
    this.#size++;
  }

  dequeue() {
    if (!this.#head) return undefined;
    const { value } = this.#head;
    this.#head = this.#head.next;
    if (!this.#head) this.#tail = null;
    this.#size--;
    return value;
  }

  get size() {
    return this.#size;
  }

  *[Symbol.iterator]() {
    for (let n = this.#head; n; n = n.next) yield n.value;
  }
}
const lq = new LinkedQueue();
["a", "b", "c"].forEach((x) => lq.enqueue(x));
console.log(lq.dequeue(), [...lq], lq.size, lq.dequeue(), lq.dequeue(), lq.dequeue(), lq.size);
```

```text
▶ a [ 'b', 'c' ] 2 b c undefined 0
```

Типова помилка — забути обнулити `tail`, коли черга спорожніла: наступний `enqueue` причепить вузол до «мертвого» хвоста, і голова його не побачить.

### Кільцевий буфер

Масив фіксованої ємності, у якому голова й хвіст рухаються по колу: індекс `(head + size) % capacity`. Немає ні зсувів, ні виділення пам'яті під час роботи — ідеально для потокових даних, аудіо, логів «останні N подій», черг у системах реального часу. Коли буфер заповнений, або відмовляють у записі, або **перезаписують найстаріший** елемент.

```js
class RingBuffer {
  #data;
  #head = 0;
  #size = 0;

  constructor(capacity) {
    this.#data = new Array(capacity);
  }

  push(x) {
    const cap = this.#data.length;
    this.#data[(this.#head + this.#size) % cap] = x;
    if (this.#size < cap) this.#size++;
    else this.#head = (this.#head + 1) % cap;
  }

  shift() {
    if (this.#size === 0) return undefined;
    const x = this.#data[this.#head];
    this.#head = (this.#head + 1) % this.#data.length;
    this.#size--;
    return x;
  }

  toArray() {
    return Array.from({ length: this.#size }, (_, i) => this.#data[(this.#head + i) % this.#data.length]);
  }
}
const lastThree = new RingBuffer(3);
for (const e of ["e1", "e2", "e3", "e4", "e5"]) lastThree.push(e);
console.log(lastThree.toArray(), lastThree.shift(), lastThree.toArray());
```

```text
▶ [ 'e3', 'e4', 'e5' ] e3 [ 'e4', 'e5' ]
```

Якщо ємність — степінь двійки, `% cap` замінюють на `& (cap - 1)`, а для чисел беруть `Float64Array`/`Int32Array`.

### Черга з двох стеків

Вхідний стек приймає `enqueue`; коли треба `dequeue`, а вихідний стек порожній, усі елементи перекладаються з вхідного у вихідний — порядок перевертається, і найстаріший опиняється на вершині. Кожен елемент перекладається рівно раз, тому амортизовано O(1). Ця конструкція важлива в функціональному програмуванні (черга з двох незмінних списків) і як класична задача на співбесідах.

```js
class TwoStackQueue {
  #in = [];
  #out = [];
  moves = 0;
  enqueue(x) {
    this.#in.push(x);
  }
  dequeue() {
    if (!this.#out.length) {
      while (this.#in.length) {
        this.#out.push(this.#in.pop());
        this.moves++;
      }
    }
    return this.#out.pop();
  }
}
const tq = new TwoStackQueue();
[1, 2, 3].forEach((x) => tq.enqueue(x));
const got = [tq.dequeue()];
tq.enqueue(4);
got.push(tq.dequeue(), tq.dequeue(), tq.dequeue(), tq.dequeue());
console.log(got, tq.moves);
```

```text
▶ [ 1, 2, 3, 4, undefined ] 4
```

| Реалізація | enqueue | dequeue | Пам'ять | Коли |
|---|---|---|---|---|
| масив + `shift` | O(1) | O(n) | компактно | лише малі черги |
| масив + індекс голови | O(1) амортизовано | O(1) амортизовано | компактно, з ущільненням | універсально |
| зв'язний список | O(1) | O(1) | об'єкт на елемент | необмежені черги, строгі гарантії |
| кільцевий буфер | O(1) | O(1) | фіксована | потоки, «останні N», реальний час |
| два стеки | O(1) | O(1) амортизовано | два масиви | незмінні структури, співбесіди |

## 4. Дек

Дек дозволяє `push`/`pop` з обох кінців за O(1). Масив з `unshift` для цього не годиться (O(n)), тому дек будують на кільцевому буфері, що росте (подвоюється при заповненні), або на двозв'язному списку.

```js
class Deque {
  #data = new Array(4);
  #head = 0;
  #size = 0;

  #grow() {
    const old = this.#data;
    this.#data = new Array(old.length * 2);
    for (let i = 0; i < this.#size; i++) this.#data[i] = old[(this.#head + i) % old.length];
    this.#head = 0;
  }

  pushBack(x) {
    if (this.#size === this.#data.length) this.#grow();
    this.#data[(this.#head + this.#size++) % this.#data.length] = x;
  }

  pushFront(x) {
    if (this.#size === this.#data.length) this.#grow();
    this.#head = (this.#head - 1 + this.#data.length) % this.#data.length;
    this.#data[this.#head] = x;
    this.#size++;
  }

  popFront() {
    if (!this.#size) return undefined;
    const x = this.#data[this.#head];
    this.#data[this.#head] = undefined;
    this.#head = (this.#head + 1) % this.#data.length;
    this.#size--;
    return x;
  }

  popBack() {
    if (!this.#size) return undefined;
    const i = (this.#head + --this.#size) % this.#data.length;
    const x = this.#data[i];
    this.#data[i] = undefined;
    return x;
  }

  get size() {
    return this.#size;
  }

  *[Symbol.iterator]() {
    for (let i = 0; i < this.#size; i++) yield this.#data[(this.#head + i) % this.#data.length];
  }
}
const d = new Deque();
for (let i = 1; i <= 5; i++) (i % 2 ? d.pushBack(i) : d.pushFront(i));
console.log([...d], d.popFront(), d.popBack(), [...d], d.size);
```

```text
▶ [ 4, 2, 1, 3, 5 ] 4 5 [ 2, 1, 3 ] 3
```

### Монотонний дек і ковзне вікно

Класичне застосування дека — максимум у ковзному вікні за O(n): дек зберігає індекси з **спадними** значеннями; новий елемент виштовхує з хвоста всі менші, а голова, що вийшла за межі вікна, знімається з голови.

```js
const slidingMax = (nums, k) => {
  const dq = [];
  let head = 0;
  const out = [];
  nums.forEach((x, i) => {
    while (dq.length > head && nums[dq.at(-1)] <= x) dq.pop();
    dq.push(i);
    if (dq[head] <= i - k) head++;
    if (i >= k - 1) out.push(nums[dq[head]]);
  });
  return out;
};
console.log(slidingMax([1, 3, -1, -3, 5, 3, 6, 7], 3));
```

```text
▶ [ 3, 3, 5, 5, 6, 7 ]
```

## 5. Черги в JavaScript-рушії

Event loop — це кілька черг:

- **черга макрозадач** (task queue): колбеки `setTimeout`, `setInterval`, I/O, події DOM;
- **черга мікрозадач**: `.then`/`await`, `queueMicrotask`, `MutationObserver`; вона спорожнюється повністю після кожної макрозадачі;
- у Node.js ще `process.nextTick` і фази libuv (таймери, poll, check для `setImmediate`).

Порядок усередині кожної черги — FIFO. Черга `nextTick` обробляється перед мікрозадачами, коли завершується синхронний код у CommonJS-модулі. Але тіло ES-модуля (`.mjs`, `"type": "module"`) саме виконується як частина асинхронного обчислення модуля, тому мікрозадачі, поставлені в ньому, встигають виконатися до `nextTick`; у прикладі нижче (ES-модуль) `tick` стоїть після мікрозадач, а в CommonJS був би одразу після `sync`.

```js
const order = [];
setTimeout(() => order.push("timeout 1"));
setTimeout(() => order.push("timeout 2"));
queueMicrotask(() => order.push("micro 1"));
Promise.resolve().then(() => order.push("micro 2"));
process.nextTick(() => order.push("tick"));
order.push("sync");
setTimeout(() => console.log(order), 5);
```

```text
▶ [ 'sync', 'micro 1', 'micro 2', 'tick', 'timeout 1', 'timeout 2' ]
```

## 6. Застосування

### Обхід у ширину

BFS обробляє вершини в порядку віддалення від старту, тому дає найкоротші шляхи в незваженому графі. Детально — у [bfs.md](../../../../../algorithms/graphs/bfs.md).

```js
const grid = ["S..#", ".#..", "...E"];
const bfs = () => {
  const queue = [[0, 0, 0]];
  const seen = new Set(["0,0"]);
  for (let head = 0; head < queue.length; head++) {
    const [r, c, dist] = queue[head];
    if (grid[r][c] === "E") return dist;
    for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (grid[nr]?.[nc] && grid[nr][nc] !== "#" && !seen.has(`${nr},${nc}`)) {
        seen.add(`${nr},${nc}`);
        queue.push([nr, nc, dist + 1]);
      }
    }
  }
  return -1;
};
console.log(bfs());
```

```text
▶ 5
```

Прийом `for (let head = 0; head < queue.length; head++)` — черга на масиві з індексом голови без окремого класу: найпростіший і найшвидший спосіб написати BFS у JavaScript.

### Обмеження паралельності

Черга задач з пулом виконавців: одночасно працює не більше `limit` задач, решта чекає в черзі. Так обмежують кількість одночасних HTTP-запитів чи з'єднань з базою.

```js
const createLimiter = (limit) => {
  const waiting = [];
  let active = 0;
  const next = () => {
    if (active >= limit || !waiting.length) return;
    active++;
    const { task, resolve, reject } = waiting.shift();
    task()
      .then(resolve, reject)
      .finally(() => {
        active--;
        next();
      });
  };
  return (task) =>
    new Promise((resolve, reject) => {
      waiting.push({ task, resolve, reject });
      next();
    });
};
const limit = createLimiter(2);
const log = [];
let running = 0;
const job = (name, ms) => async () => {
  running++;
  log.push(`${name} start (${running})`);
  await new Promise((r) => setTimeout(r, ms));
  running--;
  return name;
};
const results = await Promise.all([limit(job("a", 30)), limit(job("b", 10)), limit(job("c", 10)), limit(job("d", 10))]);
console.log(results, log);
```

```text
▶ [ 'a', 'b', 'c', 'd' ] [ 'a start (1)', 'b start (2)', 'c start (2)', 'd start (2)' ]
```

### Інші застосування

- **Буферизація**: потоки Node.js (`Readable` має внутрішню чергу чанків і `highWaterMark`), черги повідомлень між сервісами.
- **Планувальники**: черги задач з повторними спробами (BullMQ на Redis), round-robin у планувальниках ОС.
- **Обмеження швидкості**: ковзне вікно часових міток запитів.
- **Черга з пріоритетом** — не FIFO, а «найважливіший першим»; реалізується купою ([Heap.md](../Heap/Heap.md)).

## 7. Черга між потоками: кільце без замків

Один потік пише, інший читає. Якщо кожен індекс змінює **лише одна** сторона, замок не потрібен:

```js
import { Worker } from "node:worker_threads";

const CAPACITY = 1024;
const memory = new SharedArrayBuffer(8 + CAPACITY * 4);
const producer = `
  const { workerData: { memory, CAPACITY, TOTAL } } = require("node:worker_threads");
  const index = new Int32Array(memory, 0, 2);
  const data = new Int32Array(memory, 8);
  for (let value = 1; value <= TOTAL; value++) {
    const tail = Atomics.load(index, 1);
    let head = Atomics.load(index, 0);
    while (tail - head === CAPACITY) {
      Atomics.wait(index, 0, head);
      head = Atomics.load(index, 0);
    }
    data[tail & (CAPACITY - 1)] = value;
    Atomics.store(index, 1, tail + 1);
    Atomics.notify(index, 1);
  }
`;
const TOTAL = 100_000;
const worker = new Worker(producer, { eval: true, workerData: { memory, CAPACITY, TOTAL } });
const index = new Int32Array(memory, 0, 2);
const data = new Int32Array(memory, 8);
let sum = 0;
let ordered = true;
let last = 0;
while (last < TOTAL) {
  const head = Atomics.load(index, 0);
  if (Atomics.load(index, 1) === head) {
    await Atomics.waitAsync(index, 1, head).value;
    continue;
  }
  const value = data[head & (CAPACITY - 1)];
  ordered &&= value === last + 1;
  last = value;
  sum += value;
  Atomics.store(index, 0, head + 1);
  Atomics.notify(index, 0);
}
await worker.terminate();
console.log(sum === (TOTAL * (TOTAL + 1)) / 2, ordered);
```

```text
▶ true true
```

- **Індекси лише ростуть**, місце — `index & (CAPACITY − 1)`. Тоді «порожньо» — рівні, «повно» — різниця дорівнює місткості, і плутанини між ними немає.
- **Порядок записів — уся суть**: спершу дані, потім індекс. `Atomics.store` гарантує, що читач, побачивши новий індекс, побачить і дані.
- Так передають звук в `AudioWorklet`: там чекати на замок не можна зовсім.

## 8. Протитиск: коли виробник швидший

Якщо задачі надходять швидше, ніж виконуються, черга росте без кінця — це не «тимчасово», це неминуче. Канал із межею змушує виробника **чекати**:

```js
const createChannel = (capacity) => {
  const items = [];
  const takers = [];
  const putters = [];
  let closed = false;
  return {
    put(value) {
      if (closed) return Promise.reject(new Error("Closed"));
      if (takers.length) {
        takers.shift()({ value, done: false });
        return Promise.resolve();
      }
      if (items.length < capacity) {
        items.push(value);
        return Promise.resolve();
      }
      return new Promise((resolve) => putters.push({ value, resolve }));
    },
    next() {
      if (items.length || putters.length) {
        const waiting = putters.shift();
        if (waiting) {
          items.push(waiting.value);
          waiting.resolve();
        }
        return Promise.resolve({ value: items.shift(), done: false });
      }
      if (closed) return Promise.resolve({ value: undefined, done: true });
      return new Promise((resolve) => takers.push(resolve));
    },
    close() {
      closed = true;
      for (const take of takers.splice(0)) take({ value: undefined, done: true });
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };
};
const channel = createChannel(2);
const log = [];
const produce = async () => {
  for (let i = 1; i <= 5; i++) {
    await channel.put(i);
    log.push(`+${i}`);
  }
  channel.close();
};
const consume = async () => {
  for await (const value of channel) {
    log.push(`-${value}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};
await Promise.all([produce(), consume()]);
console.log(log.join(" "));
```

```text
▶ +1 -1 +2 +3 +4 -2 +5 -3 -4 -5
```

Після розгону вставки йдуть **у темпі споживача**. Потоки Node (`write` повертає `false`), мережевий протокол TCP і `ReadableStream` роблять те саме.

| Що робити, коли повно | Коли доречно |
|---|---|
| чекати | обробка файлів, імпорт: нічого не можна втратити |
| відкинути нове | сервер під навалою: краще відмовити, ніж впасти |
| відкинути найстаріше | живі дані: курс валют, координати миші |
| злити однакові | «перемалювати екран» двічі не треба |

## 9. Скільки чекатимуть: закон Літтла й ціна завантаження

**Закон Літтла:** середня кількість у системі = інтенсивність × середній час перебування. Надходить 50 запитів за секунду, кожен живе 0,2 с — усередині завжди близько десяти. Закон не залежить від розподілів.

Друга істина менш очевидна: очікування вибухає ще **до** повного завантаження.

```js
let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const exponential = (mean) => -mean * Math.log(1 - random());
const simulate = (load, jobs = 200_000) => {
  let arrival = 0;
  let free = 0;
  let waited = 0;
  for (let i = 0; i < jobs; i++) {
    arrival += exponential(1 / load);
    const start = Math.max(arrival, free);
    waited += start - arrival;
    free = start + exponential(1);
  }
  return waited / jobs;
};
for (const load of [0.5, 0.8, 0.9]) {
  const theory = load / (1 - load);
  console.log(`load ${load}: theory ${theory.toFixed(1)}, close: ${Math.abs(simulate(load) - theory) / theory < 0.15}`);
}
```

```text
▶ load 0.5: theory 1.0, close: true
▶ load 0.8: theory 4.0, close: true
▶ load 0.9: theory 9.0, close: true
```

За завантаження 50 % чекають одну тривалість роботи, за 90 % — дев'ять. Тому сервери не планують на 100 %: запас — це не марнотратство, а час відповіді.

## 10. Дек для графа з вагами 0 і 1

Звичайний BFS працює, коли всі кроки коштують однаково. Якщо крок коштує 0 або 1, досить дека: дешевий крок — **на початок**, дорогий — у кінець.

```js
const maze = ["S.#.E", "..#..", "###..", "....."];
const height = maze.length;
const width = maze[0].length;
const best = Array.from({ length: height }, () => Array(width).fill(Infinity));
best[0][0] = 0;
const layers = [[[0, 0]], []];
let cost = 0;
while (layers[0].length || layers[1].length) {
  if (layers[0].length === 0) {
    layers.push([]);
    layers.shift();
    cost++;
    continue;
  }
  const [y, x] = layers[0].pop();
  if (best[y][x] < cost) continue;
  for (const [dy, dx] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const cell = maze[y + dy]?.[x + dx];
    if (cell === undefined) continue;
    const step = cell === "#" ? 1 : 0;
    if (cost + step >= best[y + dy][x + dx]) continue;
    best[y + dy][x + dx] = cost + step;
    layers[step].push([y + dy, x + dx]);
  }
}
console.log("walls to break:", best[0][4]);
```

```text
▶ walls to break: 1
```

Тут дек розкладено на два стоси: «ціна зараз» і «ціна плюс один» — інших у деку й не буває. Час O(V + E), без купи й без логарифма Дейкстри.

## 11. Крадіжка роботи: у кожного своя черга

Одна спільна черга на всіх працівників — вузьке місце: усі борються за один кінець. Планувальники потоків (Go, Tokio, ForkJoinPool у Java) дають кожному **власний дек**. Свою роботу працівник бере з кінця, а коли скінчилася — краде з **початку** чужої.

```js
const simulate = (queues, steal) => {
  let ticks = 0;
  let stolen = 0;
  while (queues.some((q) => q.length)) {
    ticks++;
    queues.forEach((own) => {
      if (own.length) return own.pop();
      if (!steal) return;
      const victim = queues.reduce((a, b) => (b.length > a.length ? b : a));
      if (victim.length > 1) {
        victim.shift();
        stolen++;
      }
    });
  }
  return { ticks, stolen };
};
const load = () => [Array(12).fill("task"), [], [], ["task"]];
console.log(simulate(load(), false), simulate(load(), true));
```

```text
▶ { ticks: 12, stolen: 0 } { ticks: 4, stolen: 8 }
```

Чому з різних кінців:

- власник і злодій майже ніколи не торкаються того самого елемента, тож замок потрібен рідко;
- у кінці лежить щойно створена робота, її дані ще в кеші процесора власника;
- на початку — найстаріша, зазвичай найбільша: крадуть рідше, але помногу.

## Кілька способів зрозуміти

**1. Як черга в магазині.** Нові стають у хвіст, обслуговують з голови; ніхто не проходить без черги. Тому порядок виходу збігається з порядком входу — це і є «справедливість» черги.

**2. Як буфер між виробником і споживачем.** Одна сторона кладе дані швидше чи повільніше, ніж інша забирає; черга згладжує різницю темпів і зберігає порядок. Так працюють потоки, мережеві буфери, черги повідомлень і event loop.

**3. Як «хвиля» в обході.** BFS — це хвиля, що розходиться від старту: у черзі завжди лежать вершини поточної відстані, а за ними — наступної. Черга гарантує, що ближчі вершини обробляються раніше дальших.

**4. Як дві вказівки на масив.** Будь-яку чергу можна уявити як масив з двома індексами — голова і хвіст, що рухаються вперед. Різні реалізації відрізняються лише тим, що роблять з пам'яттю позаду голови: зсувають (`shift`), ущільнюють, перевикористовують по колу (кільцевий буфер) або взагалі не мають масиву (зв'язний список).

### Ключовий приклад: пошукові запити під час набору — трьома способами

Користувач набирає `t`, `te`, `tea`; кожен запит іде 10–30 мс, і відповіді можуть обігнати одна одну.

```js
const delays = { t: 30, te: 20, tea: 10 };
const search = (text) => new Promise((resolve) => setTimeout(resolve, delays[text], `results for ${text}`));
const type = async (handler) => {
  const shown = [];
  await Promise.all(["t", "te", "tea"].map((text) => handler(text, (result) => shown.push(result))));
  return shown;
};

console.log("no queue:", (await type(async (text, show) => show(await search(text)))).at(-1));

let tail = Promise.resolve();
console.log("queue:   ", await type((text, show) => (tail = tail.then(async () => show(await search(text))))));

let running = null;
let waiting = null;
const latestOnly = async (text, show) => {
  waiting = { text, show };
  running ??= (async () => {
    while (waiting) {
      const current = waiting;
      waiting = null;
      current.show(await search(current.text));
    }
    running = null;
  })();
  return running;
};
console.log("latest:  ", await type(latestOnly));
```

```text
▶ no queue: results for t
▶ queue:    [ 'results for t', 'results for te', 'results for tea' ]
▶ latest:   [ 'results for t', 'results for tea' ]
```

- **Без черги** — на екрані лишилася відповідь на `t`: вона прийшла останньою. Це вада, а не спосіб.
- **Черга** ✓ — порядок правильний, нічого не втрачено. Доречно для збереження змін, а для пошуку довго.
- **Черга на одне місце** ✓ — чекає лише найсвіжіший запит, проміжні викинуто.

(Третій справжній спосіб для пошуку — скасовувати попередній запит через `AbortController`.) **Урок:** черга — це завжди рішення про те, **що робити із зайвим**. Не вирішили ви — вирішить пам'ять сервера.

### Передбачте

1. Кільце на 4 місця, вставили 6 елементів із перезаписом. Що лишилося? 2. `head === tail` — порожньо чи повно? 3. Споживач робить 10 задач за секунду, виробник — 11. Скільки накопичиться за годину?

*Міркування:* 1 — чотири останні. 2 — невідомо, якщо індекси беруть за модулем; тому тримають розмір, лишають порожнє місце або індекси не обертають. 3 — 3600.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| велика черга на `shift` | O(n²) на обробку всієї черги | індекс голови, кільцевий буфер, список |
| дек на `unshift` | O(n) на кожне додавання спереду | кільцевий буфер або двозв'язний список |
| не обнулити `tail` у списку, коли черга спорожніла | нові елементи «губляться» | `if (!head) tail = null` |
| індекс голови без ущільнення | пам'ять росте без меж | періодичний `slice(head)` або кільцевий буфер |
| забраний елемент лишається в масиві | витік пам'яті | записати `undefined` на його місце |
| `(head - 1) % cap` для від'ємного індексу | у JS `%` повертає від'ємне число | `(head - 1 + cap) % cap` |
| позначати вершину відвіданою при вийманні з черги в BFS | одна вершина потрапляє в чергу багато разів | позначати при додаванні |
| плутати чергу з пріоритетною чергою | порядок FIFO замість «найменший першим» | купа |
| `Promise.all` без обмеження для тисяч запитів | вичерпання з'єднань і лімітів API | черга з пулом виконавців |

## Шпаргалка

```js
масив + індекс: for (let head = 0; head < q.length; head++) { const x = q[head]; ...; q.push(next) }
список: enqueue → tail.next = node; tail = node   dequeue → head = head.next; if (!head) tail = null
кільцевий буфер: write (head + size) % cap; read head; head = (head + 1) % cap
дек: pushFront → head = (head - 1 + cap) % cap; ріст подвоєнням
два стеки: in.push; out порожній → перекласти все з in; out.pop
ковзний максимум: монотонний дек індексів зі спадними значеннями
event loop: sync → nextTick (CommonJS) → мікрозадачі → макрозадачі, кожна черга FIFO; у тілі ESM мікрозадачі раніше за nextTick
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const q = [];
q.push(1);
q.push(2);
q.shift();
q.push(3);
q.push(4);
console.log(q.shift(), q.shift(), q.shift(), q.shift(), q.length);
```

**2.** Що виведе код?

```js
const q = ["a", "b", "c"];
const s = ["a", "b", "c"];
console.log(q.shift(), s.pop(), q, s);
```

**3.** Що виведе код?

```js
const q = [];
const out = [];
for (const x of [1, 2, 3, 4, 5, 6]) {
  q.push(x);
  if (x % 3 === 0) out.push(q.shift());
}
console.log(out, q);
```

**4.** Що виведе код?

```js
const q = [1, 2, 3, 4, 5];
for (let i = 0; i < 2; i++) q.push(q.shift());
console.log(q);
```

**5.** Що виведе код?

```js
const queue = [10, 20, 30];
let head = 0;
const a = queue[head++];
queue.push(40);
const b = queue[head++];
console.log(a, b, queue.length - head, queue.slice(head), queue);
```

**6.** Що виведе код?

```js
const people = ["Ann", "Bob", "Cid", "Dan", "Eve"];
const q = [...people];
const out = [];
while (q.length > 1) {
  q.push(q.shift());
  out.push(q.shift());
}
console.log(out, q[0]);
```

**7.** Що виведе код?

```js
const q = [];
q.unshift(1);
q.unshift(2);
q.push(3);
console.log(q, q.pop(), q.shift(), q);
```

**8.** Що виведе код?

```js
const make = () => {
  const items = [];
  return {
    enqueue: (x) => items.push(x),
    dequeue: () => items.shift(),
    get size() {
      return items.length;
    },
  };
};
const q = make();
console.log(q.enqueue("x"), q.enqueue("y"), q.size, q.dequeue(), q.size);
```

**9.** Що виведе код?

```js
const ring = new Array(3);
let head = 0;
let size = 0;
const push = (x) => {
  ring[(head + size) % 3] = x;
  if (size < 3) size++;
  else head = (head + 1) % 3;
};
[1, 2, 3, 4].forEach(push);
console.log(ring, head, size, Array.from({ length: size }, (_, i) => ring[(head + i) % 3]));
```

**10.** Що виведе код?

```js
console.log(-1 % 4, (0 - 1) % 4, (0 - 1 + 4) % 4, 5 % 4, 5 & 3);
```

### Рівень 2. Реалізації

**11.** Що виведе код?

```js
let head = null;
let tail = null;
const enqueue = (value) => {
  const node = { value, next: null };
  if (tail) tail.next = node;
  else head = node;
  tail = node;
};
const dequeue = () => {
  const v = head.value;
  head = head.next;
  return v;
};
enqueue(1);
console.log(dequeue());
enqueue(2);
console.log(head, tail.value);
```

**12.** Що виведе код?

```js
const inbox = [];
const outbox = [];
const enqueue = (x) => inbox.push(x);
const dequeue = () => {
  if (!outbox.length) while (inbox.length) outbox.push(inbox.pop());
  return outbox.pop();
};
enqueue(1);
enqueue(2);
console.log(dequeue(), inbox, outbox);
enqueue(3);
console.log(dequeue(), dequeue(), inbox, outbox);
```

**13.** Що виведе код?

```js
const cap = 4;
const data = new Array(cap);
let head = 0;
let size = 0;
const pushFront = (x) => {
  head = (head - 1 + cap) % cap;
  data[head] = x;
  size++;
};
const pushBack = (x) => {
  data[(head + size) % cap] = x;
  size++;
};
pushBack("b");
pushFront("a");
pushBack("c");
pushFront("z");
console.log(data, head, Array.from({ length: size }, (_, i) => data[(head + i) % cap]));
```

**14.** Що виведе код?

```js
const q = Array.from({ length: 6 }, (_, i) => i);
let head = 0;
while (head < 4) {
  q[head] = undefined;
  head++;
}
const compacted = q.slice(head);
console.log(q, compacted, compacted.length);
```

**15.** Що виведе код?

```js
const buf = new Int16Array(4);
let w = 0;
for (const x of [1, 2, 3, 4, 5, 6]) buf[w++ & 3] = x;
console.log([...buf], w, w & 3);
```

**16.** Що виведе код?

```js
class Queue {
  #items = [];
  enqueue(...xs) {
    this.#items.push(...xs);
    return this;
  }
  *[Symbol.iterator]() {
    while (this.#items.length) yield this.#items.shift();
  }
}
const q = new Queue().enqueue(1, 2, 3);
const first = [...q];
const second = [...q];
console.log(first, second);
```

**17.** Що виведе код?

```js
const N = 60_000;
const time = (fn) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};
const viaShift = time(() => {
  const q = [];
  for (let i = 0; i < N; i++) q.push(i);
  let s = 0;
  while (q.length) s += q.shift();
});
const viaUnshift = time(() => {
  const q = [];
  for (let i = 0; i < N; i++) q.unshift(i);
});
const viaHead = time(() => {
  const q = [];
  for (let i = 0; i < N; i++) q.push(i);
  let s = 0;
  for (let h = 0; h < q.length; h++) s += q[h];
});
console.log(viaUnshift > viaHead, viaShift >= 0);
```

### Рівень 3. Event loop

**18.** Що виведе код?

```js
const order = [];
setTimeout(() => order.push("T1"));
Promise.resolve().then(() => order.push("P1"));
queueMicrotask(() => order.push("M1"));
setTimeout(() => order.push("T2"));
Promise.resolve().then(() => order.push("P2"));
order.push("S");
setTimeout(() => console.log(order.join(" ")), 5);
```

**19.** Що виведе код?

```js
const order = [];
setTimeout(() => {
  order.push("T1");
  Promise.resolve().then(() => order.push("T1-micro"));
});
setTimeout(() => order.push("T2"));
Promise.resolve().then(() => {
  order.push("P1");
  setTimeout(() => order.push("P1-timeout"));
  queueMicrotask(() => order.push("P1-micro"));
});
setTimeout(() => console.log(order.join(" ")), 10);
```

**20.** Що виведе код?

```js
const order = [];
Promise.resolve().then(() => order.push("promise"));
process.nextTick(() => order.push("tick 1"));
setImmediate(() => order.push("immediate"));
process.nextTick(() => order.push("tick 2"));
setTimeout(() => console.log(order.join(" ")), 10);
```

**21.** Що виведе код?

```js
const order = [];
const a = async () => {
  order.push("a1");
  await null;
  order.push("a2");
  await null;
  order.push("a3");
};
const b = async () => {
  order.push("b1");
  await null;
  order.push("b2");
};
a();
b();
order.push("sync");
setTimeout(() => console.log(order.join(" ")), 5);
```

### Рівень 4. Застосування

**22.** Що виведе код?

```js
const graph = { A: ["B", "C"], B: ["D"], C: ["D", "E"], D: ["F"], E: ["F"], F: [] };
const bfs = (start) => {
  const dist = { [start]: 0 };
  const queue = [start];
  for (let h = 0; h < queue.length; h++) {
    const node = queue[h];
    for (const next of graph[node]) {
      if (!(next in dist)) {
        dist[next] = dist[node] + 1;
        queue.push(next);
      }
    }
  }
  return [queue, dist];
};
console.log(bfs("A"));
```

**23.** Що виведе код?

```js
const tree = { v: 1, kids: [{ v: 2, kids: [{ v: 4, kids: [] }] }, { v: 3, kids: [{ v: 5, kids: [] }, { v: 6, kids: [] }] }] };
const levels = [];
let level = [tree];
while (level.length) {
  levels.push(level.map((n) => n.v));
  level = level.flatMap((n) => n.kids);
}
console.log(levels);
```

**24.** Що виведе код?

```js
const hits = [];
const allow = (t, limit = 3, windowMs = 1000) => {
  while (hits.length && hits[0] <= t - windowMs) hits.shift();
  if (hits.length >= limit) return false;
  hits.push(t);
  return true;
};
console.log([0, 100, 200, 300, 1000, 1050, 1150, 1200, 2300].map((t) => allow(t)));
```

**25.** Що виведе код?

```js
const tasks = [
  ["A", 3],
  ["B", 1],
  ["C", 2],
];
const quantum = 1;
const queue = tasks.map(([name, left]) => ({ name, left }));
const timeline = [];
while (queue.length) {
  const t = queue.shift();
  timeline.push(t.name);
  t.left -= quantum;
  if (t.left > 0) queue.push(t);
}
console.log(timeline.join(""));
```

**26.** Що виведе код?

```js
const movingAverage = (size) => {
  const win = [];
  let sum = 0;
  return (x) => {
    win.push(x);
    sum += x;
    if (win.length > size) sum -= win.shift();
    return sum / win.length;
  };
};
const avg = movingAverage(3);
console.log([1, 10, 3, 5, 8].map(avg));
```

**27.** Що виведе код?

```js
const grid = ["2110", "1100", "0011"];
const rotten = [];
const fresh = new Set();
grid.forEach((row, r) => [...row].forEach((ch, c) => (ch === "2" ? rotten.push([r, c, 0]) : ch === "1" && fresh.add(`${r},${c}`))));
let minutes = 0;
for (let h = 0; h < rotten.length; h++) {
  const [r, c, t] = rotten[h];
  minutes = Math.max(minutes, t);
  for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const key = `${r + dr},${c + dc}`;
    if (fresh.delete(key)) rotten.push([r + dr, c + dc, t + 1]);
  }
}
console.log(fresh.size ? -1 : minutes, [...fresh]);
```

**28.** Що виведе код?

```js
const dq = [];
const nums = [4, 2, 12, 3, 8, 1];
const k = 2;
const mins = [];
nums.forEach((x, i) => {
  while (dq.length && nums[dq.at(-1)] >= x) dq.pop();
  dq.push(i);
  if (dq[0] <= i - k) dq.shift();
  if (i >= k - 1) mins.push(nums[dq[0]]);
});
console.log(mins);
```

**29.** Що виведе код?

```js
const isPal = (s) => {
  const d = [...s.toLowerCase()].filter((c) => /[a-z0-9]/.test(c));
  while (d.length > 1) if (d.shift() !== d.pop()) return false;
  return true;
};
console.log(isPal("Never odd or even"), isPal("Queue"), isPal("a"));
```

**30.** Що виведе код?

```js
const reverseFirstK = (q, k) => {
  const st = q.slice(0, k);
  const rest = q.slice(k);
  const out = [];
  while (st.length) out.push(st.pop());
  return [...out, ...rest];
};
console.log(reverseFirstK([1, 2, 3, 4, 5], 3), reverseFirstK([1, 2], 2));
```

**31.** Що виведе код?

```js
const firstUnique = (stream) => {
  const counts = new Map();
  const queue = [];
  let head = 0;
  const out = [];
  for (const ch of stream) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
    queue.push(ch);
    while (head < queue.length && counts.get(queue[head]) > 1) head++;
    out.push(head < queue.length ? queue[head] : "#");
  }
  return out.join("");
};
console.log(firstUnique("aabcbcd"), firstUnique("abba"));
```

**32.** Що виведе код?

```js
const binaries = (n) => {
  const q = ["1"];
  const out = [];
  while (out.length < n) {
    const x = q.shift();
    out.push(x);
    q.push(x + "0", x + "1");
  }
  return out;
};
console.log(binaries(7));
```

**33.** Що виведе код?

```js
const order = [];
const producer = [];
const consume = () => order.push(`consume ${producer.shift() ?? "none"}`);
const produce = (x) => {
  producer.push(x);
  order.push(`produce ${x}`);
};
produce(1);
produce(2);
consume();
produce(3);
consume();
consume();
consume();
console.log(order);
```

**34.** Що виведе код?

```js
const minStepsToOne = (n) => {
  const queue = [[n, 0]];
  const seen = new Set([n]);
  for (let h = 0; h < queue.length; h++) {
    const [x, steps] = queue[h];
    if (x === 1) return steps;
    for (const next of [x - 1, x % 2 ? null : x / 2, x % 3 ? null : x / 3]) {
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push([next, steps + 1]);
      }
    }
  }
};
console.log(minStepsToOne(10), minStepsToOne(1), minStepsToOne(27));
```

### Рівень 5. Питання

**35.** Чому черга на `Array.prototype.shift` погана для великих обсягів і які є альтернативи?

**36.** Як працює кільцевий буфер і де він застосовується?

**37.** Чому черга з двох стеків працює за амортизовану O(1)?

**38.** Що таке дек і як за його допомогою знайти максимум у ковзному вікні за O(n)?

**39.** Які черги існують в event loop JavaScript і в якому порядку вони обробляються?

**40.** Чим черга відрізняється від черги з пріоритетом і коли потрібна кожна?

### Рівень 6. Практика

**41.** Реалізуйте клас `Queue` на зв'язному списку з методами `enqueue`, `dequeue`, `peek`, `size`, `isEmpty`, `clear`, ітератором, що не змінює чергу, і статичним методом `from(iterable)`. Перевірте граничні випадки (спорожнення й повторне заповнення).

**42.** Реалізуйте `CircularQueue(capacity)` з методами `enqueue` (повертає `false`, якщо повна), `dequeue`, `front`, `rear`, `isFull`, `isEmpty` на `Int32Array`.

**43.** Реалізуйте `Deque` на двозв'язному списку з методами `pushFront`, `pushBack`, `popFront`, `popBack`, `peekFront`, `peekBack`, `size` і ітератором. Перевірте, що його можна використовувати і як стек, і як чергу.

**44.** Напишіть `shortestPath(grid)` — найкоротший шлях з `S` в `E` у сітці (`#` — стіна) через BFS із відновленням маршруту. Поверніть довжину й список клітинок шляху або `null`.

**45.** Напишіть `createTaskQueue({ concurrency, retries })` — асинхронну чергу задач, що виконує не більше `concurrency` задач одночасно, повторює невдалі задачі до `retries` разів (ставлячи їх у кінець черги) і має метод `onIdle()`, що повертає проміс, який виконується, коли черга порожня і нічого не виконується.

**46.** Напишіть `slidingWindowMax(nums, k)` на власному деку з індексом голови (без `shift`) і перевірте його на випадковому масиві з 2 000 елементів проти наївного розв'язку O(n·k).

**47.** Напишіть `createRateLimiter(limit, windowMs)`, що використовує кільцевий буфер з `limit` часових міток (`Float64Array`): запит дозволено, якщо в буфері ще є місце або найстаріша мітка старша за вікно. Час передається явно.

**48.** Напишіть асинхронну чергу `AsyncQueue` з методами `push(value)`, `close()` і асинхронним ітератором: споживач `for await` чекає нових елементів, поки черга не закрита. Продемонструйте виробника, що пише з затримкою, і споживача.

**49.** Напишіть `wallsAndGates(grid)` — мультиджерельний BFS: для кожної порожньої клітинки (`Infinity`) запишіть відстань до найближчих «воріт» (`0`); `-1` — стіна. Усі ворота кладуться в чергу одночасно.

**50.** Порівняйте швидкість обробки 200 000 елементів чотирма реалізаціями черги: масив з `shift`, масив з індексом голови, зв'язний список, черга з двох стеків. Виведіть, чи всі суми однакові, саму суму і чи `shift` повільніший за індекс голови.

### Рівень 7. Глибше

**51.** Скільки запитів одночасно в системі: 200 за секунду, кожен 150 мс?

```js
console.log(200 * 0.15);
```

**52.** Чому швидший удвічі сервер за завантаження 90 % зменшує очікування більш як удвічі?

```js
const wait = (rate, service) => {
  const load = rate * service;
  return (load / (1 - load)) * service;
};
console.log(wait(0.9, 1).toFixed(2), wait(0.9, 0.5).toFixed(2));
```

**53.** Черга, де однакові задачі зливаються.

```js
class Coalescing {
  #map = new Map();
  push(key, job) {
    this.#map.set(key, job);
  }
  shift() {
    const [first] = this.#map;
    if (first) this.#map.delete(first[0]);
    return first?.[1];
  }
  get size() {
    return this.#map.size;
  }
}
const q = new Coalescing();
q.push("a", 1);
q.push("b", 2);
q.push("a", 3);
console.log(q.size, q.shift(), q.shift(), q.shift());
```

**54.** Справедлива черга: клієнти по черзі, хоч скільки задач надіслав кожен.

```js
const fair = (jobs) => {
  const by = Map.groupBy(jobs, (j) => j.client);
  const out = [];
  while (by.size)
    for (const [c, list] of by) {
      out.push(list.shift().id);
      if (!list.length) by.delete(c);
    }
  return out;
};
console.log(
  fair(
    [
      ["A", 1],
      ["A", 2],
      ["A", 3],
      ["B", 4],
      ["C", 5],
    ].map(([client, id]) => ({ client, id })),
  ),
);
```

**55.** Чому кільце на `2ᵏ` місць зручніше?

```js
const i = 13;
console.log(i % 8, i & 7, -1 & 7);
```

**56.** Перше число потоку, що не повторилося, — після кожного кроку.

```js
const stream = (list) => {
  const n = new Map(),
    q = [];
  let h = 0;
  return list.map((x) => {
    n.set(x, (n.get(x) ?? 0) + 1);
    q.push(x);
    while (h < q.length && n.get(q[h]) > 1) h++;
    return q[h] ?? null;
  });
};
console.log(stream(["a", "b", "a", "c", "b"]));
```

**57.** Відкладена черга: віддати лише те, чий час настав.

```js
const delayed = () => {
  const items = [];
  return {
    add: (at, x) => {
      items.push({ at, x });
      items.sort((a, b) => a.at - b.at);
    },
    due: (now) => {
      const out = [];
      while (items[0]?.at <= now) out.push(items.shift().x);
      return out;
    },
  };
};
const d = delayed();
d.add(30, "c");
d.add(10, "a");
d.add(20, "b");
console.log(d.due(20), d.due(25), d.due(30));
```

**58.** Чи збереже порядок пул із двох виконавців?

**59.** Чому злодій бере завдання з початку чужого дека, а не з кінця?

### Відповіді

1. `▶ 2 3 4 undefined 0`

2. `▶ a c [ 'b', 'c' ] [ 'a', 'b' ]`

3. `▶ [ 1, 2 ] [ 3, 4, 5, 6 ]`

4. `▶ [ 3, 4, 5, 1, 2 ]`

5. `▶ 10 20 2 [ 30, 40 ] [ 10, 20, 30, 40 ]`

6. `▶ [ 'Bob', 'Dan', 'Ann', 'Eve' ] Cid`

7. `▶ [ 1 ] 3 2 [ 1 ]`

8. `▶ 1 2 2 x 1`

9. `▶ [ 4, 2, 3 ] 1 3 [ 2, 3, 4 ]`

10. `▶ -1 -1 3 1 1`

11. Результат:

   ```text
   ▶ 1
   ▶ null 2
   ```

12. Результат:

   ```text
   ▶ 1 [] [ 2 ]
   ▶ 2 3 [] []
   ```

13. `▶ [ 'b', 'c', 'z', 'a' ] 2 [ 'z', 'a', 'b', 'c' ]`

14. `▶ [ undefined, undefined, undefined, undefined, 4, 5 ] [ 4, 5 ] 2`

15. `▶ [ 5, 6, 3, 4 ] 6 2`

16. `▶ [ 1, 2, 3 ] []`

17. `▶ true true`

18. `▶ S P1 M1 P2 T1 T2`

19. `▶ P1 P1-micro T1 T1-micro T2 P1-timeout`

20. `▶ promise tick 1 tick 2 immediate`

21. `▶ a1 b1 sync a2 b2 a3`

22. Результат:

   ```text
   ▶ [
   ▶   [ 'A', 'B', 'C', 'D', 'E', 'F' ],
   ▶   { A: 0, B: 1, C: 1, D: 2, E: 2, F: 3 }
   ▶ ]
   ```

23. `▶ [ [ 1 ], [ 2, 3 ], [ 4, 5, 6 ] ]`

24. Результат:

   ```text
   ▶ [
   ▶   true,  true, true,
   ▶   false, true, false,
   ▶   true,  true, true
   ▶ ]
   ```

25. `▶ ABCACA`

26. `▶ [ 1, 5.5, 4.666666666666667, 6, 5.333333333333333 ]`

27. `▶ -1 [ '2,2', '2,3' ]`

28. `▶ [ 2, 2, 3, 3, 1 ]`

29. `▶ true false true`

30. `▶ [ 3, 2, 1, 4, 5 ] [ 2, 1 ]`

31. `▶ a#bbc#d aaa#`

32. Результат:

   ```text
   ▶ [
   ▶   '1',   '10',
   ▶   '11',  '100',
   ▶   '101', '110',
   ▶   '111'
   ▶ ]
   ```

33. Результат:

   ```text
   ▶ [
   ▶   'produce 1',
   ▶   'produce 2',
   ▶   'consume 1',
   ▶   'produce 3',
   ▶   'consume 2',
   ▶   'consume 3',
   ▶   'consume none'
   ▶ ]
   ```

34. `▶ 3 0 3`

35. `shift` видаляє елемент з початку масиву і зсуває всі інші елементи на одну позицію, тому його складність — O(n), а обробка черги з n елементів коштує O(n²). Для сотень тисяч елементів це секунди замість мілісекунд. Альтернативи: масив з індексом голови (елементи не зсуваються, голова просто рухається вперед, а масив періодично ущільнюється), зв'язний список з посиланнями на голову й хвіст (строго O(1), але об'єкт на кожен елемент), кільцевий буфер фіксованої або подвоюваної ємності (без виділень пам'яті під час роботи) і черга з двох стеків (амортизовано O(1)). Для BFS найпростіше писати `for (let head = 0; head < queue.length; head++)` без окремого класу. Для малих черг (десятки елементів) `shift` прийнятний.

36. Кільцевий буфер — масив фіксованої ємності `cap` з індексом голови `head` і розміром `size`. Запис іде в позицію `(head + size) % cap`, читання — з `head`, після читання `head = (head + 1) % cap`; індекси «загортаються» по колу, тому пам'ять перевикористовується і ні зсувів, ні нових виділень немає. Коли буфер заповнений, можна або відмовити в записі (обмежена черга з тиском назад), або перезаписати найстаріший елемент, зсунувши голову (буфер «останні N»). Для ємності-степеня двійки `% cap` замінюють на `& (cap - 1)`. Застосування: аудіо- й відеопотоки, мережеві буфери, журнали останніх подій, ковзні вікна метрик, черги між потоками в системах реального часу, `SharedArrayBuffer`-черги між воркерами, внутрішня реалізація деків, що ростуть подвоєнням.

37. `enqueue` кладе елемент у вхідний стек — O(1). `dequeue` знімає з вихідного стека; якщо він порожній, усі елементи перекладаються з вхідного у вихідний, і їхній порядок перевертається, тож найстаріший опиняється на вершині. Окреме перекладання може коштувати O(n), але кожен елемент за весь свій час у черзі перекладається рівно один раз: він потрапляє у вхідний стек, раз переходить у вихідний і раз знімається. Тому сумарна робота на n операцій — O(n), тобто в середньому O(1) на операцію. Порядок FIFO зберігається, бо вихідний стек завжди містить старіші елементи, ніж вхідний, і його спорожнюють повністю перед наступним перекладанням.

38. Дек — двостороння черга з операціями додавання й видалення з обох кінців за O(1); будують його на кільцевому буфері, що росте подвоєнням, або на двозв'язному списку. Для ковзного максимуму в деку тримають індекси елементів так, щоб їхні значення спадали від голови до хвоста. Новий елемент спершу виштовхує з хвоста всі індекси з меншими або рівними значеннями — вони вже ніколи не стануть максимумом, бо новий елемент більший і проживе у вікні довше. Потім, якщо індекс у голові вийшов за межі вікна, його знімають з голови. Голова тоді завжди вказує на максимум поточного вікна. Кожен індекс додається й видаляється не більше одного разу, тому загальна складність — O(n) замість O(n·k).

39. Після виконання синхронного коду (поточної макрозадачі) рушій повністю спорожнює чергу мікрозадач: колбеки `.then`/`.catch`/`.finally`, продовження після `await`, `queueMicrotask`, `MutationObserver`; мікрозадачі, додані під час цього, теж виконуються до наступної макрозадачі. Потім береться наступна макрозадача: таймер, подія I/O, подія DOM, повідомлення `postMessage`; у браузері між макрозадачами може відбуватися рендеринг. У Node.js після кожного колбека є ще черга `process.nextTick`, що йде перед мікрозадачами (виняток — тіло ES-модуля, яке саме виконується як асинхронне обчислення, тож його мікрозадачі встигають раніше), а макрозадачі розкладені по фазах libuv: таймери, очікувані колбеки, poll (I/O), check (`setImmediate`), close. У межах кожної черги порядок FIFO. Наслідки: мікрозадачі завжди випереджають таймери, а нескінченний ланцюг мікрозадач блокує таймери, I/O і рендеринг.

40. Звичайна черга видає елементи в порядку надходження (FIFO), усі операції O(1); вона потрібна, коли важлива справедливість і порядок: BFS у незваженому графі, буферизація потоків, обробка запитів і подій у порядку надходження, round-robin планування. Черга з пріоритетом видає першим елемент з найменшим (або найбільшим) ключем незалежно від часу надходження; її реалізують двійковою купою з операціями O(log n). Вона потрібна, коли важливість важливіша за порядок: алгоритм Дейкстри й A*, планувальники задач з пріоритетами й дедлайнами, таймери (найближчий спрацьовує першим), злиття k відсортованих потоків, top-k. Чергу з пріоритетом можна зробити стабільною (FIFO серед рівних пріоритетів), додаючи до ключа лічильник надходження.

41. Один з розв'язків:

   ```js
   class Queue {
     #head = null;
     #tail = null;
     #size = 0;

     static from(iterable) {
       const q = new Queue();
       for (const x of iterable) q.enqueue(x);
       return q;
     }

     enqueue(value) {
       const node = { value, next: null };
       if (this.#tail) this.#tail.next = node;
       else this.#head = node;
       this.#tail = node;
       this.#size++;
       return this;
     }

     dequeue() {
       if (!this.#head) return undefined;
       const { value } = this.#head;
       this.#head = this.#head.next;
       if (!this.#head) this.#tail = null;
       this.#size--;
       return value;
     }

     peek() {
       return this.#head?.value;
     }

     get size() {
       return this.#size;
     }

     isEmpty() {
       return this.#size === 0;
     }

     clear() {
       this.#head = this.#tail = null;
       this.#size = 0;
     }

     *[Symbol.iterator]() {
       for (let n = this.#head; n; n = n.next) yield n.value;
     }
   }

   const q = Queue.from("abc");
   const log = [q.dequeue(), q.dequeue(), q.dequeue(), q.dequeue(), q.isEmpty()];
   q.enqueue("x").enqueue("y");
   log.push([...q], q.peek(), q.size, [...q].length);
   q.clear();
   log.push(q.size, q.peek());
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'a',       'b',
   ▶   'c',       undefined,
   ▶   true,      [ 'x', 'y' ],
   ▶   'x',       2,
   ▶   2,         0,
   ▶   undefined
   ▶ ]
   ```

42. Один з розв'язків:

   ```js
   class CircularQueue {
     #data;
     #head = 0;
     #size = 0;

     constructor(capacity) {
       this.#data = new Int32Array(capacity);
     }

     enqueue(x) {
       if (this.isFull()) return false;
       this.#data[(this.#head + this.#size) % this.#data.length] = x;
       this.#size++;
       return true;
     }

     dequeue() {
       if (this.isEmpty()) return undefined;
       const x = this.#data[this.#head];
       this.#head = (this.#head + 1) % this.#data.length;
       this.#size--;
       return x;
     }

     front() {
       return this.isEmpty() ? -1 : this.#data[this.#head];
     }

     rear() {
       return this.isEmpty() ? -1 : this.#data[(this.#head + this.#size - 1) % this.#data.length];
     }

     isFull() {
       return this.#size === this.#data.length;
     }

     isEmpty() {
       return this.#size === 0;
     }
   }

   const cq = new CircularQueue(3);
   console.log([cq.enqueue(1), cq.enqueue(2), cq.enqueue(3), cq.enqueue(4), cq.rear(), cq.isFull(), cq.dequeue(), cq.enqueue(4), cq.front(), cq.rear(), cq.dequeue(), cq.dequeue(), cq.dequeue(), cq.dequeue(), cq.front()]);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   true,  true,      true,
   ▶   false, 3,         true,
   ▶   1,     true,      2,
   ▶   4,     2,         3,
   ▶   4,     undefined, -1
   ▶ ]
   ```

43. Один з розв'язків:

   ```js
   class Deque {
     #head = null;
     #tail = null;
     #size = 0;

     pushFront(value) {
       const node = { value, prev: null, next: this.#head };
       if (this.#head) this.#head.prev = node;
       else this.#tail = node;
       this.#head = node;
       this.#size++;
     }

     pushBack(value) {
       const node = { value, prev: this.#tail, next: null };
       if (this.#tail) this.#tail.next = node;
       else this.#head = node;
       this.#tail = node;
       this.#size++;
     }

     popFront() {
       const node = this.#head;
       if (!node) return undefined;
       this.#head = node.next;
       if (this.#head) this.#head.prev = null;
       else this.#tail = null;
       this.#size--;
       return node.value;
     }

     popBack() {
       const node = this.#tail;
       if (!node) return undefined;
       this.#tail = node.prev;
       if (this.#tail) this.#tail.next = null;
       else this.#head = null;
       this.#size--;
       return node.value;
     }

     peekFront() {
       return this.#head?.value;
     }

     peekBack() {
       return this.#tail?.value;
     }

     get size() {
       return this.#size;
     }

     *[Symbol.iterator]() {
       for (let n = this.#head; n; n = n.next) yield n.value;
     }
   }

   const asStack = new Deque();
   [1, 2, 3].forEach((x) => asStack.pushBack(x));
   const stackOut = [asStack.popBack(), asStack.popBack(), asStack.popBack()];
   const asQueue = new Deque();
   [1, 2, 3].forEach((x) => asQueue.pushBack(x));
   const queueOut = [asQueue.popFront(), asQueue.popFront(), asQueue.popFront()];
   const mixed = new Deque();
   mixed.pushBack("b");
   mixed.pushFront("a");
   mixed.pushBack("c");
   console.log(stackOut, queueOut, [...mixed], mixed.peekFront(), mixed.peekBack(), mixed.popBack(), mixed.popFront(), [...mixed], mixed.size);
   ```

   Перевірка:

   ```text
   ▶ [ 3, 2, 1 ] [ 1, 2, 3 ] [ 'a', 'b', 'c' ] a c c a [ 'b' ] 1
   ```

44. Один з розв'язків:

   ```js
   function shortestPath(grid) {
     const find = (ch) => {
       for (let r = 0; r < grid.length; r++) {
         const c = grid[r].indexOf(ch);
         if (c >= 0) return [r, c];
       }
     };
     const [sr, sc] = find("S");
     const [er, ec] = find("E");
     const key = (r, c) => `${r},${c}`;
     const parent = new Map([[key(sr, sc), null]]);
     const queue = [[sr, sc]];
     for (let h = 0; h < queue.length; h++) {
       const [r, c] = queue[h];
       if (r === er && c === ec) break;
       for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
         const nr = r + dr;
         const nc = c + dc;
         if (!grid[nr]?.[nc] || grid[nr][nc] === "#" || parent.has(key(nr, nc))) continue;
         parent.set(key(nr, nc), key(r, c));
         queue.push([nr, nc]);
       }
     }
     if (!parent.has(key(er, ec))) return null;
     const path = [];
     for (let k = key(er, ec); k; k = parent.get(k)) path.push(k);
     path.reverse();
     return [path.length - 1, path];
   }

   console.log(shortestPath(["S.#.", "..#E", "#...", "...."]));
   console.log(shortestPath(["S#", "#E"]));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   6,
   ▶   [
   ▶     '0,0', '0,1',
   ▶     '1,1', '2,1',
   ▶     '2,2', '2,3',
   ▶     '1,3'
   ▶   ]
   ▶ ]
   ▶ null
   ```

45. Один з розв'язків:

   ```js
   function createTaskQueue({ concurrency, retries }) {
     const queue = [];
     let active = 0;
     let idleResolvers = [];
     const results = [];

     const checkIdle = () => {
       if (active === 0 && queue.length === 0) {
         idleResolvers.forEach((r) => r(results));
         idleResolvers = [];
       }
     };

     const run = () => {
       while (active < concurrency && queue.length) {
         const item = queue.shift();
         active++;
         item
           .fn(item.attempt)
           .then(
             (value) => results.push(`${item.name}: ${value} (attempt ${item.attempt})`),
             (error) => {
               if (item.attempt < retries + 1) queue.push({ ...item, attempt: item.attempt + 1 });
               else results.push(`${item.name}: failed (${error.message})`);
             },
           )
           .finally(() => {
             active--;
             run();
             checkIdle();
           });
       }
     };

     return {
       add(name, fn) {
         queue.push({ name, fn, attempt: 1 });
         run();
       },
       onIdle: () => new Promise((resolve) => (idleResolvers.push(resolve), checkIdle())),
     };
   }

   const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
   let peak = 0;
   let running = 0;
   const tracked = (fn) => async (attempt) => {
     running++;
     peak = Math.max(peak, running);
     try {
       return await fn(attempt);
     } finally {
       running--;
     }
   };

   const tq = createTaskQueue({ concurrency: 2, retries: 2 });
   tq.add("ok", tracked(async () => (await sleep(10), "done")));
   tq.add("flaky", tracked(async (attempt) => {
     await sleep(5);
     if (attempt < 3) throw new Error("flaky");
     return "recovered";
   }));
   tq.add("broken", tracked(async () => {
     await sleep(5);
     throw new Error("always");
   }));
   tq.add("fast", tracked(async () => "instant"));
   console.log((await tq.onIdle()).toSorted(), peak);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'broken: failed (always)',
   ▶   'fast: instant (attempt 1)',
   ▶   'flaky: recovered (attempt 3)',
   ▶   'ok: done (attempt 1)'
   ▶ ] 2
   ```

46. Один з розв'язків:

   ```js
   function slidingWindowMax(nums, k) {
     const dq = new Int32Array(nums.length);
     let head = 0;
     let tail = 0;
     const out = [];
     for (let i = 0; i < nums.length; i++) {
       while (tail > head && nums[dq[tail - 1]] <= nums[i]) tail--;
       dq[tail++] = i;
       if (dq[head] <= i - k) head++;
       if (i >= k - 1) out.push(nums[dq[head]]);
     }
     return out;
   }

   const naive = (nums, k) => Array.from({ length: nums.length - k + 1 }, (_, i) => Math.max(...nums.slice(i, i + k)));

   let seed = 7;
   const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % 1000;
   const data = Array.from({ length: 2000 }, rand);
   const sameForAll = [1, 2, 5, 50, 2000].every((k) => JSON.stringify(slidingWindowMax(data, k)) === JSON.stringify(naive(data, k)));
   console.log(slidingWindowMax([1, 3, -1, -3, 5, 3, 6, 7], 3), slidingWindowMax([9, 8, 7], 1), sameForAll);
   ```

   Перевірка:

   ```text
   ▶ [ 3, 3, 5, 5, 6, 7 ] [ 9, 8, 7 ] true
   ```

47. Один з розв'язків:

   ```js
   function createRateLimiter(limit, windowMs) {
     const stamps = new Float64Array(limit);
     let head = 0;
     let size = 0;
     return (now) => {
       if (size < limit) {
         stamps[(head + size++) % limit] = now;
         return true;
       }
       if (now - stamps[head] >= windowMs) {
         stamps[head] = now;
         head = (head + 1) % limit;
         return true;
       }
       return false;
     };
   }

   const allow = createRateLimiter(3, 1000);
   console.log([0, 10, 20, 30, 999, 1000, 1005, 1010, 1011, 2500].map((t) => `${t}:${allow(t) ? "Y" : "n"}`).join(" "));
   ```

   Перевірка:

   ```text
   ▶ 0:Y 10:Y 20:Y 30:n 999:n 1000:Y 1005:n 1010:Y 1011:n 2500:Y
   ```

48. Один з розв'язків:

   ```js
   class AsyncQueue {
     #items = [];
     #waiters = [];
     #closed = false;

     push(value) {
       if (this.#closed) throw new Error("queue closed");
       const waiter = this.#waiters.shift();
       if (waiter) waiter({ value, done: false });
       else this.#items.push(value);
     }

     close() {
       this.#closed = true;
       for (const waiter of this.#waiters.splice(0)) waiter({ value: undefined, done: true });
     }

     [Symbol.asyncIterator]() {
       return {
         next: () => {
           if (this.#items.length) return Promise.resolve({ value: this.#items.shift(), done: false });
           if (this.#closed) return Promise.resolve({ value: undefined, done: true });
           return new Promise((resolve) => this.#waiters.push(resolve));
         },
       };
     }
   }

   const q = new AsyncQueue();
   const log = [];
   const consumer = (async () => {
     for await (const msg of q) log.push(`got ${msg}`);
     log.push("consumer done");
   })();
   q.push("a");
   for (const msg of ["b", "c"]) {
     await new Promise((r) => setTimeout(r, 5));
     log.push(`push ${msg}`);
     q.push(msg);
   }
   q.close();
   await consumer;
   try {
     q.push("late");
   } catch (e) {
     log.push(e.message);
   }
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'got a',
   ▶   'push b',
   ▶   'got b',
   ▶   'push c',
   ▶   'got c',
   ▶   'consumer done',
   ▶   'queue closed'
   ▶ ]
   ```

49. Один з розв'язків:

   ```js
   function wallsAndGates(grid) {
     const rooms = grid.map((row) => [...row]);
     const queue = [];
     rooms.forEach((row, r) => row.forEach((v, c) => v === 0 && queue.push([r, c])));
     for (let h = 0; h < queue.length; h++) {
       const [r, c] = queue[h];
       for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
         const nr = r + dr;
         const nc = c + dc;
         if (rooms[nr]?.[nc] === Infinity) {
           rooms[nr][nc] = rooms[r][c] + 1;
           queue.push([nr, nc]);
         }
       }
     }
     return rooms;
   }

   const INF = Infinity;
   const result = wallsAndGates([
     [INF, -1, 0, INF],
     [INF, INF, INF, -1],
     [INF, -1, INF, -1],
     [0, -1, INF, INF],
   ]);
   console.log(result.map((row) => row.map((v) => String(v).padStart(2)).join(" ")).join("\n"));
   ```

   Перевірка:

   ```text
   ▶  3 -1  0  1
   ▶  2  2  1 -1
   ▶  1 -1  2 -1
   ▶  0 -1  3  4
   ```

50. Один з розв'язків:

   ```js
   const N = 200_000;
   const bench = (fn) => {
     const t = performance.now();
     const sum = fn();
     return [sum, performance.now() - t];
   };

   const viaShift = () => {
     const q = [];
     for (let i = 0; i < N; i++) q.push(i);
     let s = 0;
     while (q.length) s += q.shift();
     return s;
   };

   const viaHead = () => {
     const q = [];
     for (let i = 0; i < N; i++) q.push(i);
     let s = 0;
     for (let h = 0; h < q.length; h++) s += q[h];
     return s;
   };

   const viaList = () => {
     let head = null;
     let tail = null;
     for (let i = 0; i < N; i++) {
       const node = { value: i, next: null };
       if (tail) tail.next = node;
       else head = node;
       tail = node;
     }
     let s = 0;
     for (; head; head = head.next) s += head.value;
     return s;
   };

   const viaStacks = () => {
     const input = [];
     const output = [];
     for (let i = 0; i < N; i++) input.push(i);
     let s = 0;
     for (let i = 0; i < N; i++) {
       if (!output.length) while (input.length) output.push(input.pop());
       s += output.pop();
     }
     return s;
   };

   const results = [viaShift, viaHead, viaList, viaStacks].map(bench);
   console.log(results.every(([s]) => s === results[0][0]), results[0][0], results[0][1] > results[1][1]);
   ```

   Перевірка:

   ```text
   ▶ true 19999900000 true
   ```

51. `▶ 30`

   Закон Літтла. Отже, пул із 20 з'єднань за такого навантаження замалий.

52. `▶ 9.00 0.41`

   Завантаження впало до 45 %, і зникла сама черга, а не лише час роботи.

53. `▶ 2 3 2 undefined`

   `a` зберегла місце в черзі, але виконає найсвіжішу роботу.

54. `▶ [ 1, 4, 5, 2, 3 ]`

55. `▶ 5 5 7`

   Остача стає побітовим «і». До того ж воно правильно працює для від'ємних, на відміну від `%`.

56. `▶ [ 'a', 'a', 'b', 'b', 'c' ]`

57. `▶ [ 'a', 'b' ] [] [ 'c' ]`

   Для багатьох задач сортування замінюють купою.

58. Почнуть задачі в порядку черги, а **завершать** — у порядку тривалості. Якщо важливий порядок результатів, зберігайте номер задачі й складайте за ним.

59. Кінець зайнятий власником, там була б боротьба. Крім того, на початку старі, великі шматки роботи: одна крадіжка забезпечує надовго.
