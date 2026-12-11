# Купа і черга з пріоритетом

**Купа** (heap) — дерево, у якому кожен батько «не гірший» за своїх дітей: у **мінімальній** купі батько не більший за дітей, у **максимальній** — не менший. Звідси головна властивість: найменший (або найбільший) елемент завжди в корені й доступний за O(1), а додавання й видалення кореня — O(log n). Купа не впорядковує елементи повністю — лише настільки, щоб швидко віддавати екстремум, — тому вона дешевша за відсортований масив чи дерево пошуку. Двійкова купа зберігається в звичайному масиві без жодних вказівників. На купі будують **чергу з пріоритетом**: Дейкстра й A*, планувальники задач і таймери, злиття k відсортованих потоків, top-k, медіана потоку, кодування Хаффмана, пірамідальне сортування. У JavaScript вбудованої купи немає, тож її пишуть самостійно — і це варто вміти робити впевнено.

Пов'язані нотатки: [Queue.md](../Queue/Queue.md), [Array.md](../Array/Array.md), [BinaryTree.md](../BinaryTree/BinaryTree.md), [Graph.md](../Graph/Graph.md), [heap-sort.md](../../../../computer-science/algorithms/sorting/heap-sort.md), [dijkstra.md](../../../../computer-science/algorithms/graphs/dijkstra.md), [huffman-coding.md](../../../../computer-science/algorithms/greedy/huffman-coding.md), [quickselect.md](../../../../computer-science/algorithms/searching/quickselect.md).

## 1. Властивість купи

```text
            1                      індекси:          0
        /       \                               /       \
       3         2                             1         2
     /   \     /   \                         /   \     /   \
    7     4   5     8                       3     4   5     6
   / \
  9   10                                   7     8

масив: [1, 3, 2, 7, 4, 5, 8, 9, 10]
```

- **Властивість купи**: `heap[parent] <= heap[child]` для кожної пари (мінімальна купа).
- **Форма**: повне двійкове дерево — усі рівні заповнені, крім останнього, який заповнюється зліва направо. Тому висота — `⌊log₂ n⌋`, і дерево ідеально лягає в масив.
- Брати й «кузени» між собою **не впорядковані**: `3` і `2` на одному рівні, але `2` правіше. Купа — не дерево пошуку.

### Дерево в масиві

Для вузла з індексом `i`:

| | формула |
|---|---|
| батько | `(i - 1) >> 1` |
| лівий син | `2 * i + 1` |
| правий син | `2 * i + 2` |
| останній внутрішній вузол | `(n >> 1) - 1` |

```js
const heap = [1, 3, 2, 7, 4, 5, 8, 9, 10];
const parent = (i) => (i - 1) >> 1;
const children = (i) => [2 * i + 1, 2 * i + 2].filter((c) => c < heap.length);
const isMinHeap = (a) => a.every((x, i) => i === 0 || a[parent(i)] <= x);
console.log(parent(7), children(1).map((c) => heap[c]), children(3).map((c) => heap[c]), isMinHeap(heap), isMinHeap([1, 3, 2, 0]));
```

```text
▶ 3 [ 7, 4 ] [ 9, 10 ] true false
```

## 2. Операції

### Просіювання вгору (sift up) — вставка

Новий елемент кладемо в кінець масиву (наступне місце в повному дереві) і, поки він менший за батька, міняємо їх місцями. Максимум `log n` обмінів.

### Просіювання вниз (sift down) — видалення кореня

Корінь (мінімум) запам'ятовуємо, на його місце ставимо **останній** елемент масиву, а потім, поки він більший за меншого з дітей, міняємо його з цим сином. Знову максимум `log n` кроків, по два порівняння на рівень.

```js
class MinHeap {
  #a = [];

  get size() {
    return this.#a.length;
  }

  peek() {
    return this.#a[0];
  }

  push(x) {
    const a = this.#a;
    a.push(x);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= a[i]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  pop() {
    const a = this.#a;
    if (a.length === 0) return undefined;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l] < a[m]) m = l;
        if (r < a.length && a[r] < a[m]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }

  toArray() {
    return [...this.#a];
  }
}

const h = new MinHeap();
for (const x of [5, 3, 8, 1, 9, 2]) h.push(x);
console.log(h.toArray(), h.peek(), h.size);
const out = [];
while (h.size) out.push(h.pop());
console.log(out);
```

```text
▶ [ 1, 3, 2, 5, 9, 8 ] 1 6
▶ [ 1, 2, 3, 5, 8, 9 ]
```

Типова помилка в `pop` — забути випадок, коли купа мала один елемент: `a.pop()` повертає саме його, і ставити його назад у `a[0]` не можна.

### Побудова купи з масиву за O(n)

Наївно — `n` вставок, O(n log n). Краще — **heapify** (алгоритм Флойда): викликати просіювання вниз для всіх внутрішніх вузлів від останнього до кореня. Більшість вузлів — біля листя й просіюються на 0–1 рівень, тому загальна робота — сума `n/2^(h+1) · h` = O(n).

```js
const siftDown = (a, i, n = a.length) => {
  let swaps = 0;
  for (;;) {
    const l = 2 * i + 1;
    const r = l + 1;
    let m = i;
    if (l < n && a[l] < a[m]) m = l;
    if (r < n && a[r] < a[m]) m = r;
    if (m === i) return swaps;
    [a[i], a[m]] = [a[m], a[i]];
    swaps++;
    i = m;
  }
};
const heapify = (a) => {
  let swaps = 0;
  for (let i = (a.length >> 1) - 1; i >= 0; i--) swaps += siftDown(a, i);
  return swaps;
};
const data = [9, 8, 7, 6, 5, 4, 3, 2, 1];
const swaps = heapify(data);
console.log(data, swaps);
const big = Array.from({ length: 1 << 16 }, (_, i) => (1 << 16) - i);
console.log(heapify(big) < big.length);
```

```text
▶ [
▶   1, 2, 3, 6, 5,
▶   4, 7, 8, 9
▶ ] 7
▶ true
```

## 3. Черга з пріоритетом з компаратором

Узагальнена купа приймає функцію порівняння, як `Array.prototype.sort`: `compare(a, b) < 0` означає «`a` пріоритетніший». Так одна реалізація стає і мінімальною, і максимальною купою, і чергою об'єктів за довільним полем.

```js
class PriorityQueue {
  #a = [];
  #cmp;

  constructor(compare = (a, b) => a - b, items = []) {
    this.#cmp = compare;
    this.#a = [...items];
    for (let i = (this.#a.length >> 1) - 1; i >= 0; i--) this.#down(i);
  }

  get size() {
    return this.#a.length;
  }

  isEmpty() {
    return this.#a.length === 0;
  }

  peek() {
    return this.#a[0];
  }

  push(...items) {
    for (const x of items) {
      this.#a.push(x);
      this.#up(this.#a.length - 1);
    }
    return this;
  }

  pop() {
    const a = this.#a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      this.#down(0);
    }
    return top;
  }

  pushPop(x) {
    if (this.#a.length && this.#cmp(this.#a[0], x) < 0) {
      [x, this.#a[0]] = [this.#a[0], x];
      this.#down(0);
    }
    return x;
  }

  #up(i) {
    const a = this.#a;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.#cmp(a[i], a[p]) >= 0) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }

  #down(i) {
    const a = this.#a;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < a.length && this.#cmp(a[l], a[m]) < 0) m = l;
      if (r < a.length && this.#cmp(a[r], a[m]) < 0) m = r;
      if (m === i) return;
      [a[i], a[m]] = [a[m], a[i]];
      i = m;
    }
  }

  *drain() {
    while (this.#a.length) yield this.pop();
  }
}
```

```js
const maxHeap = new PriorityQueue((a, b) => b - a, [3, 1, 4, 1, 5, 9, 2, 6]);
const tasks = new PriorityQueue((a, b) => a.priority - b.priority || a.seq - b.seq);
let seq = 0;
for (const [name, priority] of [["email", 3], ["deploy", 1], ["lunch", 5], ["hotfix", 1], ["review", 3]]) tasks.push({ name, priority, seq: seq++ });
console.log([...maxHeap.drain()], [...tasks.drain()].map((t) => t.name));
```

```text
▶ [
▶   9, 6, 5, 4,
▶   3, 2, 1, 1
▶ ] [ 'deploy', 'hotfix', 'email', 'review', 'lunch' ]
```

Купа **не стабільна**: елементи з однаковим пріоритетом виходять у довільному порядку. Щоб зберегти порядок надходження (FIFO серед рівних), до ключа додають лічильник `seq` — як у прикладі.

## 4. Класичні застосування

### Top-k за O(n log k)

Щоб знайти k найбільших елементів потоку, тримаємо **мінімальну** купу розміру k: корінь — найменший з поточних k найкращих; новий елемент, більший за корінь, замінює його. Пам'ять O(k), працює для нескінченних потоків.

```js
const topK = (iterable, k) => {
  const pq = new PriorityQueue((a, b) => a - b);
  for (const x of iterable) {
    if (pq.size < k) pq.push(x);
    else if (x > pq.peek()) pq.pushPop(x);
  }
  return [...pq.drain()].reverse();
};
console.log(topK([5, 1, 9, 3, 7, 2, 8, 6], 3), topK([1, 2], 5));
```

```text
▶ [ 9, 8, 7 ] [ 2, 1 ]
```

### Злиття k відсортованих послідовностей

Купа зберігає по одному поточному елементу з кожної послідовності; виймаємо мінімальний, додаємо наступний з тієї ж послідовності. O(N log k). Так працює зовнішнє сортування великих файлів і злиття логів з кількох серверів.

```js
const mergeSorted = (arrays) => {
  const pq = new PriorityQueue((a, b) => a.value - b.value);
  arrays.forEach((arr, i) => arr.length && pq.push({ value: arr[0], i, j: 0 }));
  const out = [];
  while (pq.size) {
    const { value, i, j } = pq.pop();
    out.push(value);
    if (j + 1 < arrays[i].length) pq.push({ value: arrays[i][j + 1], i, j: j + 1 });
  }
  return out;
};
console.log(mergeSorted([[1, 4, 9], [2, 3, 10], [], [0, 5]]));
```

```text
▶ [
▶   0, 1, 2,  3,
▶   4, 5, 9, 10
▶ ]
```

### Медіана потоку

Дві купи: максимальна для меншої половини, мінімальна — для більшої. Розміри відрізняються не більше ніж на 1, тож медіана — корінь більшої купи або середнє двох коренів. Кожне додавання — O(log n), запит медіани — O(1).

```js
const runningMedian = (stream) => {
  const low = new PriorityQueue((a, b) => b - a);
  const high = new PriorityQueue((a, b) => a - b);
  return stream.map((x) => {
    if (!low.size || x <= low.peek()) low.push(x);
    else high.push(x);
    if (low.size > high.size + 1) high.push(low.pop());
    else if (high.size > low.size) low.push(high.pop());
    return low.size > high.size ? low.peek() : (low.peek() + high.peek()) / 2;
  });
};
console.log(runningMedian([5, 15, 1, 3, 8, 7, 9, 10]));
```

```text
▶ [
▶   5, 10, 5,   4,
▶   5,  6, 7, 7.5
▶ ]
```

### Дейкстра

Черга з пріоритетом за поточною відстанню віддає найближчу необроблену вершину. Без операції «зменшити ключ» просто додають новий запис, а застарілі записи пропускають при вийманні («ліниве видалення»). O((V + E) log V). Детально — у [dijkstra.md](../../../../computer-science/algorithms/graphs/dijkstra.md).

```js
const dijkstra = (graph, source) => {
  const dist = { [source]: 0 };
  const pq = new PriorityQueue((a, b) => a[0] - b[0], [[0, source]]);
  while (pq.size) {
    const [d, u] = pq.pop();
    if (d > dist[u]) continue;
    for (const [v, w] of graph[u]) {
      if (d + w < (dist[v] ?? Infinity)) {
        dist[v] = d + w;
        pq.push([d + w, v]);
      }
    }
  }
  return dist;
};
console.log(dijkstra({ A: [["B", 4], ["C", 1]], B: [["D", 1]], C: [["B", 2], ["D", 5]], D: [] }, "A"));
```

```text
▶ { A: 0, B: 3, C: 1, D: 4 }
```

### Пірамідальне сортування

Побудувати **максимальну** купу на місці за O(n), потім n разів міняти корінь з останнім елементом незасортованої частини й просіювати вниз. O(n log n) гарантовано, O(1) пам'яті, але нестабільне й гірше використовує кеш, ніж швидке сортування. Детально — у [heap-sort.md](../../../../computer-science/algorithms/sorting/heap-sort.md).

```js
const heapSort = (a) => {
  const down = (i, n) => {
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < n && a[l] > a[m]) m = l;
      if (r < n && a[r] > a[m]) m = r;
      if (m === i) return;
      [a[i], a[m]] = [a[m], a[i]];
      i = m;
    }
  };
  for (let i = (a.length >> 1) - 1; i >= 0; i--) down(i, a.length);
  for (let end = a.length - 1; end > 0; end--) {
    [a[0], a[end]] = [a[end], a[0]];
    down(0, end);
  }
  return a;
};
console.log(heapSort([5, 2, 9, 1, 5, 6, 0]));
```

```text
▶ [
▶   0, 1, 2, 5,
▶   5, 6, 9
▶ ]
```

## 5. Зміна пріоритету і видалення довільного елемента

Стандартна купа вміє лише `push` і `pop` кореня. Для «зменшити ключ» (decrease-key) чи видалення довільного елемента потрібно знати, **де** елемент лежить у масиві: тримають `Map` елемент → індекс і оновлюють її при кожному обміні. Тоді змінений елемент просіюють вгору або вниз за O(log n). Альтернатива без індексів — ліниве видалення: позначити запис застарілим і пропускати при вийманні.

```js
class IndexedMinPQ {
  #heap = [];
  #pos = new Map();
  #key = new Map();

  #swap(i, j) {
    const h = this.#heap;
    [h[i], h[j]] = [h[j], h[i]];
    this.#pos.set(h[i], i).set(h[j], j);
  }

  #less(i, j) {
    return this.#key.get(this.#heap[i]) < this.#key.get(this.#heap[j]);
  }

  #up(i) {
    while (i > 0 && this.#less(i, (i - 1) >> 1)) {
      this.#swap(i, (i - 1) >> 1);
      i = (i - 1) >> 1;
    }
  }

  #down(i) {
    const n = this.#heap.length;
    for (;;) {
      let m = i;
      for (const c of [2 * i + 1, 2 * i + 2]) if (c < n && this.#less(c, m)) m = c;
      if (m === i) return;
      this.#swap(i, m);
      i = m;
    }
  }

  upsert(item, key) {
    if (!this.#pos.has(item)) {
      this.#heap.push(item);
      this.#pos.set(item, this.#heap.length - 1);
      this.#key.set(item, key);
      this.#up(this.#heap.length - 1);
      return;
    }
    const old = this.#key.get(item);
    this.#key.set(item, key);
    const i = this.#pos.get(item);
    if (key < old) this.#up(i);
    else this.#down(i);
  }

  remove(item) {
    const i = this.#pos.get(item);
    if (i === undefined) return false;
    const last = this.#heap.length - 1;
    this.#swap(i, last);
    this.#heap.pop();
    this.#pos.delete(item);
    this.#key.delete(item);
    if (i < this.#heap.length) {
      this.#up(i);
      this.#down(i);
    }
    return true;
  }

  pop() {
    const top = this.#heap[0];
    if (top !== undefined) this.remove(top);
    return top;
  }

  get size() {
    return this.#heap.length;
  }
}

const ipq = new IndexedMinPQ();
for (const [item, key] of [["a", 5], ["b", 3], ["c", 8], ["d", 1]]) ipq.upsert(item, key);
ipq.upsert("c", 0);
ipq.upsert("d", 10);
ipq.remove("b");
const order = [];
while (ipq.size) order.push(ipq.pop());
console.log(order);
```

```text
▶ [ 'c', 'a', 'd' ]
```

## 6. Складність і порівняння

| Операція | Двійкова купа | Відсортований масив | Збалансоване дерево |
|---|---|---|---|
| мінімум | O(1) | O(1) | O(log n) або O(1) з кешем |
| вставка | O(log n) | O(n) | O(log n) |
| видалити мінімум | O(log n) | O(1) з кінця | O(log n) |
| побудова з n елементів | O(n) | O(n log n) | O(n log n) |
| пошук довільного | O(n) | O(log n) | O(log n) |
| k-й за порядком, діапазони | ні | так | так |
| пам'ять | масив, без вказівників | масив | вузли з вказівниками |

Варіанти: **d-арна купа** (кожен вузол має d дітей) — нижче дерево, швидші `push` і decrease-key, повільніший `pop`; корисна в Дейкстрі на щільних графах. **Біноміальна** і **фібоначчієва** купи підтримують злиття куп і decrease-key за O(1) амортизовано, але на практиці рідко швидші за двійкову. **Купа на `TypedArray`** для чисел — без об'єктів і з чудовою локальністю.

## Кілька способів зрозуміти

**1. Як турнірна сітка.** У кожному «матчі» батько — переможець серед себе й дітей; чемпіон — у корені. Коли чемпіон іде, на його місце ставлять когось знизу, і той «програє» матчі, поки не опуститься на своє місце; новачок, навпаки, «виграє» матчі, піднімаючись угору.

**2. Як ледаче сортування.** Повне сортування впорядковує все, хоча часто потрібен лише наступний мінімум. Купа підтримує рівно стільки порядку, скільки треба для O(1) доступу до мінімуму, і доплачує O(log n) лише за кожен вийнятий елемент. Вийміть усі — отримаєте сортування.

**3. Як дерево, що живе в масиві.** Повне двійкове дерево однозначно нумерується по рівнях, тому батьки й діти знаходяться арифметикою індексів. Немає вказівників, немає виділень пам'яті на вузол, сусіди лежать поруч — звідси швидкість купи на практиці.

**4. Як «черга з VIP-обслуговуванням».** Звичайна черга видає за часом надходження, черга з пріоритетом — за важливістю. Додайте до пріоритету час надходження як другий ключ, і отримаєте справедливу чергу серед рівних.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| у `pop` ставити останній елемент у корінь, коли він був єдиним | вийнятий елемент повертається в купу | перевірити `a.length` після `a.pop()` |
| просіювати вниз, порівнюючи лише з лівим сином | порушення властивості купи | обирати меншого з двох синів |
| `Math.floor(i / 2)` як батько при індексації з 0 | неправильні батьки | `(i - 1) >> 1` |
| будувати купу n вставками | O(n log n) замість O(n) | heapify знизу вгору |
| для top-k найбільших брати максимальну купу всіх елементів | O(n) пам'яті | мінімальна купа розміру k |
| очікувати стабільність | рівні пріоритети в довільному порядку | лічильник надходження як другий ключ |
| змінити пріоритет об'єкта, що вже в купі | купа «тихо» зламана | decrease-key з індексами або ліниве видалення |
| вважати, що масив купи відсортований | лише корінь гарантовано мінімальний | виймати через `pop` |
| компаратор, що повертає `boolean` | `true`/`false` → 1/0, ніколи не від'ємне | повертати число: `a - b` |
| шукати довільний елемент у купі | O(n) | `Map` індексів або інша структура |

## Шпаргалка

```js
parent = (i - 1) >> 1; left = 2 * i + 1; right = 2 * i + 2; last internal = (n >> 1) - 1
push: a.push(x); while (i > 0 && cmp(a[i], a[parent]) < 0) swap, i = parent
pop: top = a[0]; last = a.pop(); if (a.length) { a[0] = last; siftDown(0) }
siftDown: m = менший з (i, l, r); if (m === i) stop; swap(i, m); i = m
heapify: for (i = (n >> 1) - 1; i >= 0; i--) siftDown(i)  — O(n)
top-k найбільших: min-heap розміру k; x > peek → pushPop(x)
медіана: max-heap (нижня половина) + min-heap (верхня), розміри ±1
стабільність: (a, b) => a.p - b.p || a.seq - b.seq
Дейкстра без decrease-key: push дублікати, if (d > dist[u]) continue
```

## Задачі для закріплення

У задачах рівнів 2–4 використовується клас `PriorityQueue` з розділу 3 (з додатковим методом `toArray()`, що повертає копію внутрішнього масиву).

### Рівень 1. Масив як дерево

**1.** Що виведе код?

```js
const parent = (i) => (i - 1) >> 1;
const left = (i) => 2 * i + 1;
console.log(parent(1), parent(2), parent(5), parent(6), left(0), left(3), parent(0));
```

**2.** Що виведе код?

```js
const isMinHeap = (a) => a.every((x, i) => i === 0 || a[(i - 1) >> 1] <= x);
console.log(isMinHeap([1, 2, 3, 4, 5]), isMinHeap([1, 3, 2, 4]), isMinHeap([2, 1]), isMinHeap([]), isMinHeap([1, 1, 1]), isMinHeap([1, 5, 2, 6, 7, 3, 4]));
```

**3.** Що виведе код?

```js
const heights = [1, 2, 3, 7, 8, 15, 16, 1000].map((n) => Math.floor(Math.log2(n)));
console.log(heights);
```

**4.** Що виведе код?

```js
const heap = [10, 20, 15, 40, 50, 30];
const leaves = heap.filter((_, i) => 2 * i + 1 >= heap.length);
const internal = heap.slice(0, heap.length >> 1);
console.log(leaves, internal, (heap.length >> 1) - 1);
```

**5.** Що виведе код?

```js
const a = [2, 5, 3, 9, 6, 4];
a.push(1);
let i = a.length - 1;
const path = [];
while (i > 0 && a[(i - 1) >> 1] > a[i]) {
  const p = (i - 1) >> 1;
  [a[p], a[i]] = [a[i], a[p]];
  path.push(p);
  i = p;
}
console.log(a, path);
```

**6.** Що виведе код?

```js
const a = [1, 3, 2, 7, 4, 5];
const top = a[0];
a[0] = a.pop();
let i = 0;
const path = [];
for (;;) {
  const l = 2 * i + 1;
  const r = l + 1;
  let m = i;
  if (l < a.length && a[l] < a[m]) m = l;
  if (r < a.length && a[r] < a[m]) m = r;
  if (m === i) break;
  [a[i], a[m]] = [a[m], a[i]];
  path.push(m);
  i = m;
}
console.log(top, a, path);
```

**7.** Що виведе код?

```js
const a = [1, 3, 2, 7, 4, 5];
a[0] = a.pop();
let i = 0;
for (;;) {
  const l = 2 * i + 1;
  if (l >= a.length || a[l] >= a[i]) break;
  [a[i], a[l]] = [a[l], a[i]];
  i = l;
}
console.log(a, a.every((x, j) => j === 0 || a[(j - 1) >> 1] <= x));
```

**8.** Що виведе код?

```js
const a = [42];
const buggyPop = () => {
  const top = a[0];
  a[0] = a.pop();
  return top;
};
console.log(buggyPop(), a, a.length);
```

**9.** Що виведе код?

```js
const a = [5, 4, 3, 2, 1];
const swaps = [];
for (let i = (a.length >> 1) - 1; i >= 0; i--) {
  let j = i;
  for (;;) {
    const l = 2 * j + 1;
    const r = l + 1;
    let m = j;
    if (l < a.length && a[l] < a[m]) m = l;
    if (r < a.length && a[r] < a[m]) m = r;
    if (m === j) break;
    swaps.push(`${a[j]}<->${a[m]}`);
    [a[j], a[m]] = [a[m], a[j]];
    j = m;
  }
}
console.log(a, swaps);
```

**10.** Що виведе код?

```js
const isMaxHeap = (a) => a.every((x, i) => i === 0 || a[(i - 1) >> 1] >= x);
const sortedDesc = [9, 7, 5, 3, 1];
const sortedAsc = [1, 3, 5, 7, 9];
console.log(isMaxHeap(sortedDesc), isMaxHeap(sortedAsc), isMaxHeap([9, 3, 8, 1, 2, 7]));
```

**11.** Що виведе код?

```js
const levels = (a) => {
  const out = [];
  for (let start = 0, size = 1; start < a.length; start += size, size *= 2) out.push(a.slice(start, start + size));
  return out;
};
console.log(levels([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
```

**12.** Що виведе код?

```js
const kthAncestor = (i, k) => {
  for (let j = 0; j < k && i > 0; j++) i = (i - 1) >> 1;
  return i;
};
const depth = (i) => Math.floor(Math.log2(i + 1));
console.log(kthAncestor(10, 1), kthAncestor(10, 2), kthAncestor(10, 5), depth(0), depth(6), depth(7), depth(10));
```

### Рівень 2. Побудова і порядок

**13.** Що виведе код?

```js
const pq = new PriorityQueue();
pq.push(4, 1, 3, 2);
console.log(pq.toArray(), pq.peek(), pq.size);
```

**14.** Що виведе код?

```js
const built = new PriorityQueue((a, b) => a - b, [4, 1, 3, 2]);
const pushed = new PriorityQueue();
pushed.push(4, 1, 3, 2);
console.log(built.toArray(), pushed.toArray(), [...built.drain()], [...pushed.drain()]);
```

**15.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => b - a, [3, 1, 4, 1, 5]);
console.log(pq.pop(), pq.pop(), pq.toArray(), pq.size);
```

**16.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => a.length - b.length || a.localeCompare(b), ["pear", "fig", "apple", "kiwi", "date"]);
console.log([...pq.drain()]);
```

**17.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => a.p - b.p);
"abcdef".split("").forEach((name, i) => pq.push({ name, p: i % 2 }));
const unstable = [...pq.drain()].map((x) => x.name).join("");
const stable = new PriorityQueue((a, b) => a.p - b.p || a.seq - b.seq);
"abcdef".split("").forEach((name, i) => stable.push({ name, p: i % 2, seq: i }));
console.log(unstable.length, [...stable.drain()].map((x) => x.name).join(""));
```

**18.** Що виведе код?

```js
const bad = new PriorityQueue((a, b) => a > b, [3, 1, 2, 5, 4]);
const good = new PriorityQueue((a, b) => a - b, [3, 1, 2, 5, 4]);
console.log([...bad.drain()], [...good.drain()]);
```

**19.** Що виведе код?

```js
const pq = new PriorityQueue();
console.log(pq.pop(), pq.peek(), pq.size, pq.pushPop(5), pq.size);
pq.push(3);
console.log(pq.pushPop(1), pq.pushPop(10), pq.toArray());
```

**20.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => a.when - b.when);
const job = { name: "report", when: 5 };
pq.push({ name: "backup", when: 3 }, job, { name: "email", when: 4 });
job.when = 1;
console.log(pq.pop().name, pq.pop().name, pq.pop().name);
```

**21.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
pq.push([2, "b"], [1, "z"], [2, "a"], [1, "y"]);
console.log([...pq.drain()].map(([p, s]) => p + s).join(" "));
```

**22.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => Math.abs(a) - Math.abs(b) || a - b, [3, -1, -3, 2, 1, -2]);
console.log([...pq.drain()]);
```

**23.** Що виведе код?

```js
const pq = new PriorityQueue();
pq.push(5, 3, 8);
const gen = pq.drain();
console.log(gen.next().value, pq.size, [...gen], pq.size);
```

**24.** Що виведе код?

```js
const pq = new PriorityQueue((a, b) => b.localeCompare(a), ["b", "a", "c"]);
pq.push("ab");
console.log(pq.peek(), [...pq.drain()].join(","));
```

### Рівень 3. Застосування

**25.** Що виведе код?

```js
const kSmallest = (arr, k) => {
  const pq = new PriorityQueue((a, b) => b - a);
  for (const x of arr) {
    pq.push(x);
    if (pq.size > k) pq.pop();
  }
  return [...pq.drain()].reverse();
};
console.log(kSmallest([7, 10, 4, 3, 20, 15], 3), kSmallest([5, 5, 5, 1], 2));
```

**26.** Що виведе код?

```js
const kthLargest = (nums, k) => {
  const pq = new PriorityQueue();
  for (const x of nums) {
    if (pq.size < k) pq.push(x);
    else pq.pushPop(x);
  }
  return pq.peek();
};
console.log(kthLargest([3, 2, 1, 5, 6, 4], 2), kthLargest([3, 2, 3, 1, 2, 4, 5, 5, 6], 4), kthLargest([1], 1));
```

**27.** Що виведе код?

```js
const lastStone = (stones) => {
  const pq = new PriorityQueue((a, b) => b - a, stones);
  while (pq.size > 1) {
    const y = pq.pop();
    const x = pq.pop();
    if (y !== x) pq.push(y - x);
  }
  return pq.pop() ?? 0;
};
console.log(lastStone([2, 7, 4, 1, 8, 1]), lastStone([1, 1]), lastStone([10]));
```

**28.** Що виведе код?

```js
const minCostRopes = (ropes) => {
  const pq = new PriorityQueue((a, b) => a - b, ropes);
  let cost = 0;
  while (pq.size > 1) {
    const s = pq.pop() + pq.pop();
    cost += s;
    pq.push(s);
  }
  return cost;
};
console.log(minCostRopes([4, 3, 2, 6]), minCostRopes([1, 2, 3, 4, 5]), minCostRopes([7]));
```

**29.** Що виведе код?

```js
const closest = (points, k) => {
  const pq = new PriorityQueue((a, b) => b.d - a.d);
  for (const [x, y] of points) {
    pq.push({ p: `${x},${y}`, d: x * x + y * y });
    if (pq.size > k) pq.pop();
  }
  return [...pq.drain()].map((e) => e.p).sort();
};
console.log(closest([[1, 3], [-2, 2], [5, 8], [0, 1]], 2));
```

**30.** Що виведе код?

```js
const sortNearlySorted = (arr, k) => {
  const pq = new PriorityQueue();
  const out = [];
  for (const x of arr) {
    pq.push(x);
    if (pq.size > k) out.push(pq.pop());
  }
  return [...out, ...pq.drain()];
};
console.log(sortNearlySorted([6, 5, 3, 2, 8, 10, 9], 3), sortNearlySorted([2, 1, 4, 3, 6, 5], 1));
```

**31.** Що виведе код?

```js
const schedule = (tasks) => {
  const events = new PriorityQueue((a, b) => a.t - b.t || a.id - b.id);
  tasks.forEach(([name, t], id) => events.push({ name, t, id }));
  const log = [];
  let now = 0;
  while (events.size) {
    const e = events.pop();
    now = e.t;
    log.push(`${now}:${e.name}`);
    if (e.name === "tick" && now < 3) events.push({ name: "tick", t: now + 1, id: 100 + now });
  }
  return log.join(" ");
};
console.log(schedule([["start", 0], ["tick", 1], ["save", 2], ["stop", 5]]));
```

**32.** Що виведе код?

```js
const medianStream = (xs) => {
  const lo = new PriorityQueue((a, b) => b - a);
  const hi = new PriorityQueue((a, b) => a - b);
  return xs.map((x) => {
    lo.push(x);
    hi.push(lo.pop());
    if (hi.size > lo.size) lo.push(hi.pop());
    return lo.size > hi.size ? lo.peek() : (lo.peek() + hi.peek()) / 2;
  });
};
console.log(medianStream([2, 1, 5, 7, 2, 0, 5]));
```

**33.** Що виведе код?

```js
const reorganize = (s) => {
  const freq = new Map();
  for (const c of s) freq.set(c, (freq.get(c) ?? 0) + 1);
  const pq = new PriorityQueue((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]), [...freq]);
  let out = "";
  let held = null;
  while (pq.size) {
    const [c, n] = pq.pop();
    out += c;
    if (held) pq.push(held);
    held = n > 1 ? [c, n - 1] : null;
  }
  return held ? "" : out;
};
console.log(["aab", "aaab", "aabbcc"].map(reorganize));
```

**34.** Що виведе код?

```js
const furthestBuilding = (heights, bricks, ladders) => {
  const climbs = new PriorityQueue();
  for (let i = 0; i < heights.length - 1; i++) {
    const d = heights[i + 1] - heights[i];
    if (d <= 0) continue;
    climbs.push(d);
    if (climbs.size > ladders) bricks -= climbs.pop();
    if (bricks < 0) return i;
  }
  return heights.length - 1;
};
console.log(furthestBuilding([4, 2, 7, 6, 9, 14, 12], 5, 1), furthestBuilding([4, 12, 2, 7, 3, 18, 20, 3, 19], 10, 2), furthestBuilding([14, 3, 19, 3], 17, 0));
```

**35.** Що виведе код?

```js
const meetingRooms = (intervals) => {
  const ends = new PriorityQueue();
  for (const [start, end] of intervals.toSorted((a, b) => a[0] - b[0])) {
    if (ends.size && ends.peek() <= start) ends.pop();
    ends.push(end);
  }
  return ends.size;
};
console.log(meetingRooms([[0, 30], [5, 10], [15, 20]]), meetingRooms([[7, 10], [2, 4]]), meetingRooms([[1, 5], [2, 6], [3, 7], [5, 8]]));
```

**36.** Що виведе код?

```js
const nthUgly = (n) => {
  const pq = new PriorityQueue((a, b) => a - b, [1]);
  const seen = new Set([1]);
  let x;
  for (let i = 0; i < n; i++) {
    x = pq.pop();
    for (const f of [2, 3, 5]) {
      if (!seen.has(x * f)) {
        seen.add(x * f);
        pq.push(x * f);
      }
    }
  }
  return x;
};
console.log(Array.from({ length: 10 }, (_, i) => nthUgly(i + 1)), nthUgly(150));
```

**37.** Що виведе код?

```js
const kPairs = (a, b, k) => {
  const pq = new PriorityQueue((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (let i = 0; i < Math.min(a.length, k); i++) pq.push([a[i] + b[0], i, 0]);
  const out = [];
  while (pq.size && out.length < k) {
    const [, i, j] = pq.pop();
    out.push([a[i], b[j]]);
    if (j + 1 < b.length) pq.push([a[i] + b[j + 1], i, j + 1]);
  }
  return out;
};
console.log(kPairs([1, 7, 11], [2, 4, 6], 3), kPairs([1, 1, 2], [1, 2, 3], 2));
```

### Рівень 4. Питання

**38.** Чому двійкову купу зберігають у масиві і як знайти батька й дітей?

**39.** Чому heapify будує купу за O(n), а не за O(n log n)?

**40.** Як знайти k найбільших елементів потоку і чому тут потрібна мінімальна купа?

**41.** Як отримувати медіану потоку чисел за O(log n) на вставку?

**42.** Чим черга з пріоритетом на купі відрізняється від відсортованого масиву і збалансованого дерева пошуку?

**43.** Як змінити пріоритет елемента, що вже лежить у купі?

### Рівень 5. Практика

**44.** Реалізуйте `MaxHeap` на `Float64Array` з фіксованою ємністю і подвоєнням при заповненні, методами `push`, `pop`, `peek`, `size`, статичним `from(array)` з heapify і `heapSort(array)` на місці. Порівняйте результат з `toSorted` на 10 000 випадкових чисел.

**45.** Реалізуйте `Scheduler` таймерів на мінімальній купі: `setTimeout(fn, delay)` повертає id, `clearTimeout(id)` (ліниве видалення), `advance(ms)` перемотує віртуальний час і викликає всі таймери, чий час настав, у порядку часу, а серед рівних — у порядку створення. Таймер може створювати нові таймери.

**46.** Напишіть `kWayMergeIterators(...iterables)` — генератор, що ліниво зливає кілька відсортованих (можливо, нескінченних) ітерованих джерел через купу, тримаючи в пам'яті лише по одному елементу з кожного. Перевірте на трьох нескінченних генераторах кратних 2, 3 і 5, взявши перші 12 значень без дублікатів.

**47.** Реалізуйте алгоритм Дейкстри з відновленням шляху для зваженого графа (список суміжності), використовуючи `PriorityQueue` з лінивим видаленням. Порахуйте, скільки застарілих записів було пропущено, і поверніть найкоротші відстані й шлях до цільової вершини.

**48.** Побудуйте коди Хаффмана для рядка: частоти символів → купа вузлів-дерев (з детермінованим розв'язанням нічиїх за найменшим символом у піддереві) → коди обходом дерева. Закодуйте й декодуйте рядок, порівняйте довжину в бітах з 8 бітами на символ.

**49.** Реалізуйте d-арну мінімальну купу (параметр `d`) з лічильником порівнянь і порівняйте кількість порівнянь для d = 2, 4, 8 на сценарії «50 000 вставок, потім 50 000 вийнять» і на сценарії, де вставок у 10 разів більше, ніж вийнять. Перевірте, що всі варіанти дають однаковий порядок.

**50.** Напишіть `slidingWindowMedian(nums, k)` на двох купах з лінивим видаленням (лічильник «до видалення» в `Map` і підтримка «реальних» розмірів). Перевірте проти наївного рішення (сортування кожного вікна) на 2 000 випадкових чисел з k = 1, 2, 7, 50.

### Відповіді

1. `▶ 0 0 2 2 1 7 -1`

2. `▶ true true false true true true`

3. Результат:

   ```text
   ▶ [
   ▶   0, 1, 1, 2,
   ▶   3, 3, 4, 9
   ▶ ]
   ```

4. `▶ [ 40, 50, 30 ] [ 10, 20, 15 ] 2`

5. Результат:

   ```text
   ▶ [
   ▶   1, 5, 2, 9,
   ▶   6, 4, 3
   ▶ ] [ 2, 0 ]
   ```

6. `▶ 1 [ 2, 3, 5, 7, 4 ] [ 2 ]`

7. `▶ [ 3, 5, 2, 7, 4 ] false`

8. `▶ 42 [ 42 ] 1`

9. `▶ [ 1, 2, 3, 5, 4 ] [ '4<->1', '5<->1', '5<->2' ]`

10. `▶ true false true`

11. `▶ [ [ 1 ], [ 2, 3 ], [ 4, 5, 6, 7 ], [ 8, 9, 10 ] ]`

12. `▶ 4 1 0 0 2 3 3`

13. `▶ [ 1, 2, 3, 4 ] 1 4`

14. `▶ [ 1, 2, 3, 4 ] [ 1, 2, 3, 4 ] [ 1, 2, 3, 4 ] [ 1, 2, 3, 4 ]`

15. `▶ 5 4 [ 3, 1, 1 ] 3`

16. `▶ [ 'fig', 'date', 'kiwi', 'pear', 'apple' ]`

17. `▶ 6 acebdf`

18. `▶ [ 3, 4, 5, 2, 1 ] [ 1, 2, 3, 4, 5 ]`

19. Результат:

   ```text
   ▶ undefined undefined 0 5 0
   ▶ 1 3 [ 10 ]
   ```

20. `▶ backup report email`

21. `▶ 1y 1z 2a 2b`

22. `▶ [ -1, 1, -2, 2, -3, 3 ]`

23. `▶ 3 2 [ 5, 8 ] 0`

24. `▶ c c,b,ab,a`

25. `▶ [ 3, 4, 7 ] [ 1, 5 ]`

26. `▶ 5 4 1`

27. `▶ 1 0 10`

28. `▶ 29 33 0`

29. `▶ [ '-2,2', '0,1' ]`

30. Результат:

   ```text
   ▶ [
   ▶   2, 3,  5, 6,
   ▶   8, 9, 10
   ▶ ] [ 1, 2, 3, 4, 5, 6 ]
   ```

31. `▶ 0:start 1:tick 2:save 2:tick 3:tick 5:stop`

32. Результат:

   ```text
   ▶ [
   ▶   2, 1.5, 2, 3.5,
   ▶   2,   2, 2
   ▶ ]
   ```

33. `▶ [ 'aba', '', 'abcabc' ]`

34. `▶ 4 7 3`

35. `▶ 2 1 3`

36. Результат:

   ```text
   ▶ [
   ▶   1, 2, 3,  4,  5,
   ▶   6, 8, 9, 10, 12
   ▶ ] 5832
   ```

37. `▶ [ [ 1, 2 ], [ 1, 4 ], [ 1, 6 ] ] [ [ 1, 1 ], [ 1, 1 ] ]`

38. Двійкова купа — повне двійкове дерево: усі рівні заповнені, крім останнього, заповненого зліва направо. Таке дерево однозначно нумерується по рівнях зліва направо без пропусків, тому його можна покласти в масив і обчислювати зв'язки арифметикою: при нумерації з нуля батько вузла `i` — `(i - 1) >> 1`, діти — `2i + 1` і `2i + 2`, останній внутрішній вузол — `(n >> 1) - 1`, а все, що далі, — листя. Це прибирає вказівники й окремі об'єкти для вузлів, економить пам'ять, дає чудову локальність кешу (батьки й діти верхніх рівнів лежать поруч) і робить додавання в кінець дерева простим `push`. Повнота дерева гарантує висоту `⌊log₂ n⌋`, тому просіювання вгору й вниз — O(log n).

39. Heapify викликає просіювання вниз для кожного внутрішнього вузла, починаючи з останнього і рухаючись до кореня. Вартість просіювання пропорційна висоті вузла над листям, а не глибині. У повному дереві приблизно половина вузлів — листя (висота 0, їх не просіюють), чверть — на висоті 1, восьма частина — на висоті 2 і так далі; лише корінь має висоту log n. Сума `Σ n/2^(h+1) · h` за всіма h збігається до `n`, тобто загальна робота — O(n). Натомість n послідовних вставок просіюють угору від листя, і для більшості вставлених елементів шлях може бути довжиною log n, що в найгіршому разі дає O(n log n). Тому якщо всі елементи відомі заздалегідь, купу будують heapify, а не вставками.

40. Тримаємо мінімальну купу розміру не більше k, у якій лежать k найбільших елементів, що трапилися досі. Корінь цієї купи — найменший серед них, тобто «поріг входу». Для кожного нового елемента: якщо купа ще не повна, додаємо; інакше, якщо елемент більший за корінь, замінюємо корінь ним і просіюємо вниз (`pushPop`), а менші за поріг відкидаємо. Мінімальна купа потрібна саме тому, що відкидати треба найменшого з кандидатів, і він має бути доступний за O(1). Складність O(n log k) часу і O(k) пам'яті, що працює для потоків, які не вміщаються в пам'ять. Альтернативи: відсортувати все (O(n log n), O(n) пам'яті), максимальна купа з усіх елементів і k вийнять (O(n + k log n), O(n) пам'яті), quickselect (O(n) у середньому, але потрібен увесь масив).

41. Використовують дві купи: максимальну для меншої половини чисел і мінімальну для більшої. Інваріанти: кожен елемент нижньої купи не більший за будь-який елемент верхньої, а розміри відрізняються не більше ніж на одиницю (наприклад, нижня може бути на один більшою). Нове число кладуть у нижню купу, якщо воно не більше за її корінь, інакше у верхню, а потім балансують: якщо одна купа стала завеликою, переносять її корінь в іншу. Тоді медіана — корінь нижньої купи при непарній кількості або середнє двох коренів при парній, і запит коштує O(1). Кожна вставка — кілька операцій з купами, тобто O(log n). Підхід узагальнюється на будь-який перцентиль зі зміщеним співвідношенням розмірів, а для ковзного вікна до нього додають ліниве видалення застарілих елементів.

42. Купа дає мінімум за O(1), вставку і видалення мінімуму за O(log n), будується з n елементів за O(n) і зберігається компактно в масиві без вказівників, тому на практиці дуже швидка. Але вона знає лише про екстремум: пошук довільного елемента — O(n), немає k-го за порядком, діапазонних запитів, наступника чи попередника, а зміна пріоритету потребує додаткової карти індексів. Відсортований масив дає і мінімум, і максимум, і бінарний пошук, але вставка в середину — O(n). Збалансоване дерево пошуку підтримує все: вставку, видалення будь-якого елемента, мінімум і максимум, наступника, діапазони — за O(log n), але має більшу сталу (вузли з вказівниками, балансування). Тому купа — вибір, коли потрібен лише «наступний найважливіший» (планувальники, Дейкстра, злиття потоків, top-k), а дерево — коли потрібні впорядковані запити.

43. Просто змінити поле об'єкта не можна: купа не дізнається про зміну, елемент опиниться не на своєму місці, і властивість купи буде порушена без помилки. Є два підходи. Перший — індексована купа: поруч із масивом тримають `Map` елемент → поточний індекс і оновлюють його при кожному обміні; щоб змінити пріоритет, знаходять індекс, змінюють ключ і просіюють елемент угору (якщо пріоритет зріс) або вниз (якщо впав) — O(log n); так само видаляють довільний елемент, поставивши на його місце останній. Другий — ліниве видалення: не змінювати наявний запис, а додати новий з новим пріоритетом і позначити старий як недійсний (або перевіряти актуальність при вийманні, як у Дейкстрі: `if (d > dist[u]) continue`). Ліниве видалення простіше, але купа росте за рахунок застарілих записів.

44. Один з розв'язків:

   ```js
   class MaxHeap {
     #a;
     #n = 0;

     constructor(capacity = 16) {
       this.#a = new Float64Array(capacity);
     }

     static from(values) {
       const h = new MaxHeap(Math.max(16, values.length));
       h.#a.set(values);
       h.#n = values.length;
       for (let i = (h.#n >> 1) - 1; i >= 0; i--) MaxHeap.#down(h.#a, i, h.#n);
       return h;
     }

     static #down(a, i, n) {
       for (;;) {
         const l = 2 * i + 1;
         const r = l + 1;
         let m = i;
         if (l < n && a[l] > a[m]) m = l;
         if (r < n && a[r] > a[m]) m = r;
         if (m === i) return;
         const t = a[i];
         a[i] = a[m];
         a[m] = t;
         i = m;
       }
     }

     push(x) {
       if (this.#n === this.#a.length) {
         const bigger = new Float64Array(this.#a.length * 2);
         bigger.set(this.#a);
         this.#a = bigger;
       }
       const a = this.#a;
       let i = this.#n++;
       a[i] = x;
       while (i > 0) {
         const p = (i - 1) >> 1;
         if (a[p] >= a[i]) break;
         const t = a[p];
         a[p] = a[i];
         a[i] = t;
         i = p;
       }
     }

     pop() {
       if (this.#n === 0) return undefined;
       const a = this.#a;
       const top = a[0];
       a[0] = a[--this.#n];
       MaxHeap.#down(a, 0, this.#n);
       return top;
     }

     peek() {
       return this.#n ? this.#a[0] : undefined;
     }

     get size() {
       return this.#n;
     }

     static heapSort(arr) {
       for (let i = (arr.length >> 1) - 1; i >= 0; i--) MaxHeap.#down(arr, i, arr.length);
       for (let end = arr.length - 1; end > 0; end--) {
         const t = arr[0];
         arr[0] = arr[end];
         arr[end] = t;
         MaxHeap.#down(arr, 0, end);
       }
       return arr;
     }
   }

   let seed = 17;
   const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
   const data = Array.from({ length: 10_000 }, rand);
   const sorted = MaxHeap.heapSort([...data]);
   const h = new MaxHeap(2);
   data.forEach((x) => h.push(x));
   const popped = [];
   while (h.size) popped.push(h.pop());
   const ref = data.toSorted((a, b) => a - b);
   const fromArr = MaxHeap.from([3, 9, 1, 7]);
   console.log(sorted.every((x, i) => x === ref[i]), popped.every((x, i) => x === ref[ref.length - 1 - i]), fromArr.peek(), fromArr.pop(), fromArr.pop(), fromArr.size, h.pop());
   ```

   Перевірка:

   ```text
   ▶ true true 9 9 7 2 undefined
   ```

45. Один з розв'язків:

   ```js
   class Scheduler {
     #pq = new PriorityQueue((a, b) => a.at - b.at || a.id - b.id);
     #cancelled = new Set();
     #nextId = 1;
     now = 0;

     setTimeout(fn, delay = 0) {
       const id = this.#nextId++;
       this.#pq.push({ id, at: this.now + delay, fn });
       return id;
     }

     clearTimeout(id) {
       this.#cancelled.add(id);
     }

     advance(ms) {
       const target = this.now + ms;
       while (this.#pq.size && this.#pq.peek().at <= target) {
         const timer = this.#pq.pop();
         if (this.#cancelled.delete(timer.id)) continue;
         this.now = timer.at;
         timer.fn();
       }
       this.now = target;
     }

     get pending() {
       return this.#pq.size - this.#cancelled.size;
     }
   }

   const s = new Scheduler();
   const log = [];
   s.setTimeout(() => log.push(`A@${s.now}`), 100);
   const b = s.setTimeout(() => log.push(`B@${s.now}`), 50);
   s.setTimeout(() => {
     log.push(`C@${s.now}`);
     s.setTimeout(() => log.push(`C2@${s.now}`), 10);
   }, 50);
   s.setTimeout(() => log.push(`D@${s.now}`), 100);
   s.clearTimeout(b);
   s.advance(55);
   log.push(`--${s.now}`);
   s.advance(100);
   console.log(log, s.pending);
   ```

   Перевірка:

   ```text
   ▶ [ 'C@50', '--55', 'C2@60', 'A@100', 'D@100' ] 0
   ```

46. Один з розв'язків:

   ```js
   function* kWayMergeIterators(...iterables) {
     const pq = new PriorityQueue((a, b) => a.value - b.value || a.source - b.source);
     iterables.forEach((it, source) => {
       const iterator = it[Symbol.iterator]();
       const r = iterator.next();
       if (!r.done) pq.push({ value: r.value, source, iterator });
     });
     while (pq.size) {
       const top = pq.pop();
       yield top.value;
       const r = top.iterator.next();
       if (!r.done) pq.push({ ...top, value: r.value });
     }
   }

   function* multiples(k) {
     for (let n = k; ; n += k) yield n;
   }

   function* unique(it) {
     let prev;
     for (const x of it) {
       if (x !== prev) yield x;
       prev = x;
     }
   }

   const first12 = unique(kWayMergeIterators(multiples(2), multiples(3), multiples(5))).take(12).toArray();
   const finite = [...kWayMergeIterators([1, 4, 7], [], new Set([2, 5, 8]), "369")].map(Number);
   console.log(first12, finite);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶    2,  3,  4,  5,  6,
   ▶    8,  9, 10, 12, 14,
   ▶   15, 16
   ▶ ] [
   ▶   1, 2, 3, 4, 5,
   ▶   6, 7, 8, 9
   ▶ ]
   ```

47. Один з розв'язків:

   ```js
   function dijkstra(graph, source, target) {
     const dist = new Map([[source, 0]]);
     const prev = new Map();
     const pq = new PriorityQueue((a, b) => a.d - b.d, [{ d: 0, v: source }]);
     let stale = 0;
     while (pq.size) {
       const { d, v } = pq.pop();
       if (d > dist.get(v)) {
         stale++;
         continue;
       }
       if (v === target) break;
       for (const [to, w] of graph[v] ?? []) {
         const nd = d + w;
         if (nd < (dist.get(to) ?? Infinity)) {
           dist.set(to, nd);
           prev.set(to, v);
           pq.push({ d: nd, v: to });
         }
       }
     }
     if (!dist.has(target)) return { distance: Infinity, path: [], stale };
     const path = [];
     for (let v = target; v !== undefined; v = prev.get(v)) path.push(v);
     return { distance: dist.get(target), path: path.reverse(), stale };
   }

   const graph = {
     A: [["B", 7], ["C", 9], ["F", 14]],
     B: [["A", 7], ["C", 10], ["D", 15]],
     C: [["A", 9], ["B", 10], ["D", 11], ["F", 2]],
     D: [["B", 15], ["C", 11], ["E", 6]],
     E: [["D", 6], ["F", 9]],
     F: [["A", 14], ["C", 2], ["E", 9]],
     G: [],
   };
   console.log(dijkstra(graph, "A", "E"), dijkstra(graph, "A", "G").distance, dijkstra(graph, "A", "A").path);
   ```

   Перевірка:

   ```text
   ▶ { distance: 20, path: [ 'A', 'C', 'F', 'E' ], stale: 1 } Infinity [ 'A' ]
   ```

48. Один з розв'язків:

   ```js
   function huffman(text) {
     const freq = new Map();
     for (const ch of text) freq.set(ch, (freq.get(ch) ?? 0) + 1);
     const pq = new PriorityQueue((a, b) => a.weight - b.weight || (a.min < b.min ? -1 : a.min > b.min ? 1 : 0));
     for (const [ch, weight] of freq) pq.push({ ch, weight, min: ch });
     if (pq.size === 1) {
       const only = pq.pop();
       return { codes: new Map([[only.ch, "0"]]), root: { left: only, right: null } };
     }
     while (pq.size > 1) {
       const left = pq.pop();
       const right = pq.pop();
       pq.push({ left, right, weight: left.weight + right.weight, min: left.min < right.min ? left.min : right.min });
     }
     const root = pq.pop();
     const codes = new Map();
     const stack = [[root, ""]];
     while (stack.length) {
       const [node, code] = stack.pop();
       if (node.ch !== undefined) codes.set(node.ch, code);
       else {
         stack.push([node.right, code + "1"]);
         stack.push([node.left, code + "0"]);
       }
     }
     return { codes, root };
   }

   const decode = (bits, root) => {
     let out = "";
     let node = root;
     for (const b of bits) {
       node = b === "0" ? node.left : node.right;
       if (node.ch !== undefined) {
         out += node.ch;
         node = root;
       }
     }
     return out;
   };

   const text = "abracadabra alakazam";
   const { codes, root } = huffman(text);
   const bits = [...text].map((c) => codes.get(c)).join("");
   const prefixFree = [...codes.values()].every((a) => [...codes.values()].every((b) => a === b || !b.startsWith(a)));
   console.log(Object.fromEntries([...codes].sort()), bits.length, text.length * 8, decode(bits, root) === text, prefixFree);
   ```

   Перевірка:

   ```text
   ▶ {
   ▶   ' ': '11010',
   ▶   a: '0',
   ▶   b: '1110',
   ▶   c: '11011',
   ▶   d: '11110',
   ▶   k: '11111',
   ▶   l: '1000',
   ▶   m: '1001',
   ▶   r: '101',
   ▶   z: '1100'
   ▶ } 55 160 true true
   ```

49. Один з розв'язків:

   ```js
   class DaryHeap {
     #a = [];
     comparisons = 0;
     constructor(d) {
       this.d = d;
     }
     #less(i, j) {
       this.comparisons++;
       return this.#a[i] < this.#a[j];
     }
     push(x) {
       const a = this.#a;
       a.push(x);
       for (let i = a.length - 1; i > 0; ) {
         const p = Math.floor((i - 1) / this.d);
         if (!this.#less(i, p)) break;
         [a[i], a[p]] = [a[p], a[i]];
         i = p;
       }
     }
     pop() {
       const a = this.#a;
       const top = a[0];
       const last = a.pop();
       if (a.length) {
         a[0] = last;
         for (let i = 0; ; ) {
           let m = i;
           const first = this.d * i + 1;
           for (let c = first; c < Math.min(first + this.d, a.length); c++) if (this.#less(c, m)) m = c;
           if (m === i) break;
           [a[i], a[m]] = [a[m], a[i]];
           i = m;
         }
       }
       return top;
     }
     get size() {
       return this.#a.length;
     }
   }

   const run = (d, inserts, pops) => {
     let seed = 23;
     const h = new DaryHeap(d);
     for (let i = 0; i < inserts; i++) h.push((seed = (seed * 16807) % 2147483647));
     const out = [];
     for (let i = 0; i < pops; i++) out.push(h.pop());
     return { cmp: h.comparisons, out };
   };

   const balanced = [2, 4, 8].map((d) => run(d, 50_000, 50_000));
   const pushHeavy = [2, 4, 8].map((d) => run(d, 50_000, 5_000));
   const sameOrder = balanced.every((r) => r.out.every((x, i) => x === balanced[0].out[i]));
   console.log(sameOrder, pushHeavy[1].cmp < pushHeavy[0].cmp, balanced.map((r) => r.cmp).every((c) => c > 0));
   ```

   Перевірка:

   ```text
   ▶ true true true
   ```

50. Один з розв'язків:

   ```js
   function slidingWindowMedian(nums, k) {
     const lo = new PriorityQueue((a, b) => b - a);
     const hi = new PriorityQueue((a, b) => a - b);
     const delayed = new Map();
     let loSize = 0;
     let hiSize = 0;

     const prune = (heap) => {
       while (heap.size && delayed.get(heap.peek())) {
         const x = heap.pop();
         delayed.set(x, delayed.get(x) - 1);
       }
     };

     const balance = () => {
       if (loSize > hiSize + 1) {
         hi.push(lo.pop());
         loSize--;
         hiSize++;
         prune(lo);
       } else if (hiSize > loSize) {
         lo.push(hi.pop());
         hiSize--;
         loSize++;
         prune(hi);
       }
     };

     const add = (x) => {
       if (!lo.size || x <= lo.peek()) {
         lo.push(x);
         loSize++;
       } else {
         hi.push(x);
         hiSize++;
       }
       balance();
     };

     const remove = (x) => {
       delayed.set(x, (delayed.get(x) ?? 0) + 1);
       if (x <= lo.peek()) {
         loSize--;
         if (x === lo.peek()) prune(lo);
       } else {
         hiSize--;
         if (x === hi.peek()) prune(hi);
       }
       balance();
     };

     const median = () => (k % 2 ? lo.peek() : (lo.peek() + hi.peek()) / 2);
     const out = [];
     for (let i = 0; i < nums.length; i++) {
       add(nums[i]);
       if (i >= k) remove(nums[i - k]);
       if (i >= k - 1) out.push(median());
     }
     return out;
   }

   const naive = (nums, k) =>
     Array.from({ length: nums.length - k + 1 }, (_, i) => {
       const w = nums.slice(i, i + k).sort((a, b) => a - b);
       return k % 2 ? w[k >> 1] : (w[k / 2 - 1] + w[k / 2]) / 2;
     });

   let seed = 99;
   const data = Array.from({ length: 2000 }, () => (seed = (seed * 16807) % 2147483647) % 100);
   const ok = [1, 2, 7, 50].every((k) => JSON.stringify(slidingWindowMedian(data, k)) === JSON.stringify(naive(data, k)));
   console.log(slidingWindowMedian([1, 3, -1, -3, 5, 3, 6, 7], 3), ok);
   ```

   Перевірка:

   ```text
   ▶ [ 1, -1, -1, 3, 5, 6 ] true
   ```
