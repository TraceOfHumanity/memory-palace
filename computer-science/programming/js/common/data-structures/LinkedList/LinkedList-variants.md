# Різновиди зв'язних списків

Базовий однозв'язний список ([LinkedList.md](LinkedList.md)) має дві слабкості: багато окремих випадків для голови й хвоста та `pop` за O(n). Різновиди списків усувають ці слабкості або додають нові властивості: **сторожовий вузол** прибирає окремі випадки, **двозв'язний** список дає O(1) на обох кінцях і видалення довільного вузла, **кільцевий** — нескінченний обхід по колу, **незмінний** — спільні хвости й історію версій, **розгорнутий** — локальність кешу масиву при гнучкості списку. Класичні алгоритми над списками — у [LinkedList-algorithms.md](LinkedList-algorithms.md).

Пов'язані нотатки: [LinkedList.md](LinkedList.md), [Queue.md](../Queue/Queue.md), [Stack.md](../Stack/Stack.md), [LRU-cache.md](../LRU-cache/LRU-cache.md), [SkipList.md](../SkipList/SkipList.md), [Generator.md](../Generator/Generator.md).

## Порівняння

| Різновид | Ідея | Що дає | Ціна |
|---|---|---|---|
| однозв'язний з `head`/`tail` | базова модель | мінімум пам'яті | `pop` O(n), гілки для країв |
| зі сторожем (dummy) | фіктивний вузол перед першим | вставка й видалення без гілок для голови | один зайвий вузол |
| двозв'язний | `prev` + `next` | `pop` O(1), видалення вузла за посиланням O(1), обхід в обидва боки | +1 посилання, більше присвоєнь |
| кільцевий | хвіст вказує на голову | обхід по колу, черга з одним посиланням | ризик нескінченних циклів |
| незмінний (persistent) | вузли не змінюються | спільні хвости, версії, безпечний обмін | зміни в середині копіюють префікс |
| розгорнутий (unrolled) | вузол зберігає масив елементів | локальність кешу, менше об'єктів | складніші вставка й поділ вузлів |

## 1. Сторожовий вузол

Сторож (dummy, sentinel) — фіктивний вузол без значення, що завжди стоїть перед першим реальним вузлом. Тоді **кожен** реальний вузол має попередника, і вставка чи видалення на позиції 0 нічим не відрізняється від будь-якої іншої.

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => {
  const out = [];
  for (; n; n = n.next) out.push(n.value);
  return out;
};

const removeAllWithoutDummy = (head, target) => {
  while (head && head.value === target) head = head.next;
  for (let n = head; n && n.next; ) {
    if (n.next.value === target) n.next = n.next.next;
    else n = n.next;
  }
  return head;
};

const removeAllWithDummy = (head, target) => {
  const dummy = { next: head };
  for (let n = dummy; n.next; ) {
    if (n.next.value === target) n.next = n.next.next;
    else n = n.next;
  }
  return dummy.next;
};

console.log(toArray(removeAllWithoutDummy(fromArray([1, 1, 2, 1, 3]), 1)), toArray(removeAllWithDummy(fromArray([1, 1, 2, 1, 3]), 1)));
```

```text
▶ [ 2, 3 ] [ 2, 3 ]
```

Сторожі особливо зручні в алгоритмах, що будують новий список (злиття, розбиття): `tail = tail.next = node` працює з першого вузла, а результат — `dummy.next`.

### Клас зі сторожем

```js
class SentinelList {
  #dummy = { value: undefined, next: null };
  #tail = this.#dummy;
  length = 0;

  push(value) {
    this.#tail = this.#tail.next = { value, next: null };
    this.length++;
    return this;
  }

  #prevOf(index) {
    let n = this.#dummy;
    for (let i = 0; i < index; i++) n = n.next;
    return n;
  }

  insert(index, value) {
    if (index < 0 || index > this.length) throw new RangeError("bad index");
    const prev = this.#prevOf(index);
    prev.next = { value, next: prev.next };
    if (prev === this.#tail) this.#tail = prev.next;
    this.length++;
    return this;
  }

  removeAt(index) {
    if (index < 0 || index >= this.length) return undefined;
    const prev = this.#prevOf(index);
    const removed = prev.next;
    prev.next = removed.next;
    if (removed === this.#tail) this.#tail = prev;
    this.length--;
    return removed.value;
  }

  *[Symbol.iterator]() {
    for (let n = this.#dummy.next; n; n = n.next) yield n.value;
  }
}

const sl = new SentinelList().push("b").push("c");
sl.insert(0, "a").insert(3, "d");
console.log([...sl], sl.removeAt(0), sl.removeAt(2), [...sl], sl.length);
sl.push("e");
console.log([...sl]);
```

```text
▶ [ 'a', 'b', 'c', 'd' ] a d [ 'b', 'c' ] 2
▶ [ 'b', 'c', 'e' ]
```

У `insert` і `removeAt` немає гілки для голови: індекс 0 означає «попередник — сторож».

## 2. Двозв'язний список

Кожен вузол має `prev` і `next`. Два сторожі — `head` перед першим і `tail` після останнього — роблять список **ніколи не порожнім** структурно: у кожного реального вузла завжди є обидва сусіди, тому жодних перевірок на `null`.

```js
class DoublyLinkedList {
  #head = { prev: null, next: null };
  #tail = { prev: null, next: null };
  size = 0;

  constructor() {
    this.#head.next = this.#tail;
    this.#tail.prev = this.#head;
  }

  #link(prev, value) {
    const node = { value, prev, next: prev.next };
    prev.next.prev = node;
    prev.next = node;
    this.size++;
    return node;
  }

  unlink(node) {
    node.prev.next = node.next;
    node.next.prev = node.prev;
    node.prev = node.next = null;
    this.size--;
    return node.value;
  }

  pushFront(value) {
    return this.#link(this.#head, value);
  }

  pushBack(value) {
    return this.#link(this.#tail.prev, value);
  }

  insertAfter(node, value) {
    return this.#link(node, value);
  }

  popFront() {
    return this.size ? this.unlink(this.#head.next) : undefined;
  }

  popBack() {
    return this.size ? this.unlink(this.#tail.prev) : undefined;
  }

  moveToFront(node) {
    this.unlink(node);
    const moved = this.#link(this.#head, node.value);
    return moved;
  }

  *[Symbol.iterator]() {
    for (let n = this.#head.next; n !== this.#tail; n = n.next) yield n.value;
  }

  *reversed() {
    for (let n = this.#tail.prev; n !== this.#head; n = n.prev) yield n.value;
  }
}
```

```js
const dl = new DoublyLinkedList();
dl.pushBack("b");
const c = dl.pushBack("c");
dl.pushFront("a");
dl.insertAfter(c, "d");
console.log([...dl], [...dl.reversed()], dl.size);
dl.unlink(c);
console.log([...dl], dl.popBack(), dl.popFront(), [...dl], dl.size);
```

```text
▶ [ 'a', 'b', 'c', 'd' ] [ 'd', 'c', 'b', 'a' ] 4
▶ [ 'a', 'b', 'd' ] d a [ 'b' ] 1
```

### Вставка й видалення — малюнок

Вставка `node` між `prev` і `next`:

```text
до:     prev ⇄ next
після:  prev ⇄ node ⇄ next
кроки:  node.prev = prev; node.next = prev.next; prev.next.prev = node; prev.next = node
```

Видалення `node`: сусіди дивляться один на одного в обхід нього — `node.prev.next = node.next; node.next.prev = node.prev`. Обнулення посилань самого `node` не обов'язкове, але захищає від випадкового використання «відірваного» вузла й допомагає збирачу сміття.

Головна перевага: **якщо є посилання на вузол, його можна видалити чи перемістити за O(1)** — саме цього потребують LRU-кеш (`Map` ключ → вузол + двозв'язний список порядку використання), планувальники задач, списки слухачів подій із видаленням за дескриптором.

```js
const order = new DoublyLinkedList();
const byKey = new Map();
const touch = (key) => {
  if (byKey.has(key)) order.unlink(byKey.get(key));
  byKey.set(key, order.pushFront(key));
  if (order.size > 3) byKey.delete(order.popBack());
};
for (const k of ["a", "b", "c", "a", "d", "b", "e"]) touch(k);
console.log([...order], [...byKey.keys()].sort());
```

```text
▶ [ 'e', 'b', 'd' ] [ 'b', 'd', 'e' ]
```

## 3. Кільцевий список

Останній вузол вказує не на `null`, а на перший. Обхід «по колу» стає природним: ротація (round-robin), ігри по колу, кільцеві буфери, плейлисти з повтором. Достатньо зберігати одне посилання — на **хвіст**: голова — це `tail.next`, тож додавання і в кінець, і на початок — O(1).

```js
class CircularList {
  tail = null;
  size = 0;

  push(value) {
    const node = { value, next: null };
    if (!this.tail) node.next = node;
    else {
      node.next = this.tail.next;
      this.tail.next = node;
    }
    this.tail = node;
    this.size++;
  }

  rotate() {
    if (this.tail) this.tail = this.tail.next;
  }

  *take(n) {
    let node = this.tail?.next;
    for (let i = 0; i < n && node; i++, node = node.next) yield node.value;
  }
}

const players = new CircularList();
["Ann", "Bob", "Cid"].forEach((p) => players.push(p));
console.log([...players.take(7)]);
players.rotate();
console.log([...players.take(3)], players.tail.next.next.next === players.tail.next);
```

```text
▶ [
▶   'Ann', 'Bob',
▶   'Cid', 'Ann',
▶   'Bob', 'Cid',
▶   'Ann'
▶ ]
▶ [ 'Bob', 'Cid', 'Ann' ] false
```

Обхід кільцевого списку зупиняють не на `null`, а коли повернулися до стартового вузла: `do { ... node = node.next } while (node !== start)`. Звичайний цикл `for (n = head; n; n = n.next)` на кільцевому списку — нескінченний.

### Задача Йосифа

`n` людей стоять по колу, вибуває кожен `k`-й; хто залишиться? Кільцевий список моделює процес прямо: O(n·k).

```js
const josephus = (n, k) => {
  let tail = null;
  for (let i = 1; i <= n; i++) {
    const node = { value: i, next: null };
    if (!tail) node.next = node;
    else {
      node.next = tail.next;
      tail.next = node;
    }
    tail = node;
  }
  const out = [];
  let prev = tail;
  while (prev.next !== prev) {
    for (let i = 1; i < k; i++) prev = prev.next;
    out.push(prev.next.value);
    prev.next = prev.next.next;
  }
  return [out, prev.value];
};
console.log(josephus(7, 3));
```

```text
▶ [ [ 3, 6, 2, 7, 5, 1 ], 4 ]
```

## 4. Незмінний (персистентний) список

Вузли ніколи не змінюються після створення. Додати в голову — створити новий вузол, що вказує на стару голову: O(1), і стара версія лишається недоторканною. Кілька списків можуть **ділити спільний хвіст**. Будь-яка зміна «в середині» копіює вузли перед місцем зміни (префікс), а хвіст після нього використовує спільно.

```js
const cons = (value, next = null) => Object.freeze({ value, next });
const toArray = (n) => {
  const out = [];
  for (; n; n = n.next) out.push(n.value);
  return out;
};
const insertAt = (list, index, value) => {
  if (index === 0) return cons(value, list);
  return cons(list.value, insertAt(list.next, index - 1, value));
};

const v1 = cons(1, cons(2, cons(3, cons(4))));
const v2 = cons(0, v1);
const v3 = insertAt(v1, 2, 2.5);
console.log(toArray(v1), toArray(v2), toArray(v3));
console.log(v2.next === v1, v3.next === v1.next, v3.next.next.next === v1.next.next, Object.isFrozen(v1));
```

```text
▶ [ 1, 2, 3, 4 ] [ 0, 1, 2, 3, 4 ] [ 1, 2, 2.5, 3, 4 ]
▶ true false true true
```

У `v3` скопійовано два вузли (1 і 2), а хвіст `3 -> 4` — спільний з `v1`. Персистентні списки — основа функціональних мов (Lisp, Haskell, Clojure, Elm), історії станів (undo без копіювання всього стану), бектрекінгу (шлях-список, що «розгалужується» без копій) і структурного спільного використання в Immutable.js.

Обмеження: додавання в кінець вимагає копіювання всього списку — O(n); для незмінних послідовностей з довільним доступом використовують дерева (векторні trie в Clojure та Immutable.js).

## 5. Розгорнутий список

Кожен вузол зберігає не одне значення, а **масив** до `capacity` елементів. Обхід читає масиви підряд (добре для кешу), вузлів у `capacity` разів менше (менше роботи для GC), а вставка в середину зсуває лише елементи одного маленького масиву; переповнений вузол ділиться навпіл. Ця ідея — в основі B-дерев ([B-Tree.md](../B-Tree/B-Tree.md)), ропів для текстових редакторів і деяких реалізацій деків.

```js
class UnrolledList {
  head = { items: [], next: null };
  constructor(capacity = 4) {
    this.capacity = capacity;
  }

  insert(index, value) {
    let node = this.head;
    while (index > node.items.length && node.next) {
      index -= node.items.length;
      node = node.next;
    }
    node.items.splice(index, 0, value);
    if (node.items.length > this.capacity) {
      const half = node.items.splice(this.capacity / 2);
      node.next = { items: half, next: node.next };
    }
  }

  nodes() {
    const out = [];
    for (let n = this.head; n; n = n.next) out.push(n.items.join(""));
    return out;
  }
}

const ul = new UnrolledList(4);
for (const ch of "abcdefgh") ul.insert(Infinity, ch);
ul.insert(1, "X");
console.log(ul.nodes());
```

```text
▶ [ 'aXb', 'cd', 'efgh' ]
```

## 6. Інші різновиди

- **Список з пропусками** (skip list) — кілька «рівнів» посилань, пошук за O(log n) в середньому ([SkipList.md](../SkipList/SkipList.md)).
- **Самоорганізовані списки** — при доступі елемент переміщується ближче до голови (move-to-front, transpose); часто вживані елементи знаходяться швидше.
- **XOR-список** — замість `prev` і `next` зберігається `prev XOR next`, економлячи пам'ять; потребує арифметики над адресами, тому в JavaScript неможливий.
- **Інтрузивні списки** — посилання `next`/`prev` зберігаються в самих об'єктах предметної області (як у ядрі Linux), без окремих вузлів-обгорток.

## 7. Танцюючі посилання: видалити й повернути

У двозв'язному списку вирізаний вузол **пам'ятає сусідів**. Тому повернути його — ті самі два рядки навпаки:

```js
const nodes = ["a", "b", "c", "d"].map((name) => ({ name }));
nodes.forEach((node, i) => {
  node.left = nodes.at(i - 1);
  node.right = nodes[(i + 1) % nodes.length];
});
const hide = (node) => {
  node.left.right = node.right;
  node.right.left = node.left;
};
const restore = (node) => {
  node.left.right = node;
  node.right.left = node;
};
const show = (from) => {
  const names = [];
  let node = from;
  do {
    names.push(node.name);
    node = node.right;
  } while (node !== from);
  return names.join("");
};
hide(nodes[1]);
hide(nodes[2]);
console.log(show(nodes[0]));
restore(nodes[2]);
restore(nodes[1]);
console.log(show(nodes[0]));
```

```text
▶ ad
▶ abcd
```

Повертати треба **у зворотному порядку** — як знімали, наче зі стека. Дональд Кнут побудував на цьому найшвидший перебір для «точного покриття»: вибрати рядки так, щоб кожен стовпець був накритий рівно раз. Судоку, пентаміно, розклад — усе це воно:

```js
const exactCover = function* (columnNames, rows) {
  const root = { size: Infinity };
  root.left = root.right = root;
  const columns = new Map();
  for (const name of columnNames) {
    const column = { name, size: 0, left: root.left, right: root };
    column.up = column.down = column;
    root.left.right = column;
    root.left = column;
    columns.set(name, column);
  }
  for (const [label, names] of Object.entries(rows)) {
    let first = null;
    for (const name of names) {
      const column = columns.get(name);
      const node = { label, column, up: column.up, down: column };
      column.up.down = node;
      column.up = node;
      column.size++;
      if (first) {
        node.left = first.left;
        node.right = first;
        first.left.right = node;
        first.left = node;
      } else first = node.left = node.right = node;
    }
  }
  const cover = (column) => {
    column.right.left = column.left;
    column.left.right = column.right;
    for (let row = column.down; row !== column; row = row.down) {
      for (let node = row.right; node !== row; node = node.right) {
        node.down.up = node.up;
        node.up.down = node.down;
        node.column.size--;
      }
    }
  };
  const uncover = (column) => {
    for (let row = column.up; row !== column; row = row.up) {
      for (let node = row.left; node !== row; node = node.left) {
        node.column.size++;
        node.down.up = node;
        node.up.down = node;
      }
    }
    column.right.left = column;
    column.left.right = column;
  };
  const search = function* (chosen) {
    if (root.right === root) {
      yield [...chosen];
      return;
    }
    let column = root.right;
    for (let c = root.right; c !== root; c = c.right) if (c.size < column.size) column = c;
    cover(column);
    for (let row = column.down; row !== column; row = row.down) {
      chosen.push(row.label);
      for (let node = row.right; node !== row; node = node.right) cover(node.column);
      yield* search(chosen);
      for (let node = row.left; node !== row; node = node.left) uncover(node.column);
      chosen.pop();
    }
    uncover(column);
  };
  yield* search([]);
};
const rows = { A: ["1", "4", "7"], B: ["1", "4"], C: ["4", "5", "7"], D: ["3", "5", "6"], E: ["2", "3", "6", "7"], F: ["2", "7"] };
console.log([...exactCover([..."1234567"], rows)]);

const cells = [..."abcdef"];
const dominoes = { ab: ["a", "b"], bc: ["b", "c"], de: ["d", "e"], ef: ["e", "f"], ad: ["a", "d"], be: ["b", "e"], cf: ["c", "f"] };
console.log([...exactCover(cells, dominoes)].map((tiles) => tiles.join(" ")));
```

```text
▶ [ [ 'B', 'D', 'F' ] ]
▶ [ 'ab cf de', 'ad bc ef', 'ad be cf' ]
```

Другий приклад — усі способи вкрити прямокутник 2×3 кісточками доміно; їх три. Жодного копіювання стану: перебір ховає рядки й повертає їх, змінюючи лише посилання. Вибір **найменшого стовпця** — «спершу туди, де найменше варіантів» — скорочує дерево в рази.

## 8. Застібка: список із курсором

Незмінний список уміє швидко міняти лише голову. А курсор у тексті ходить посередині. **Застібка** (zipper) — два списки, що дивляться від курсора в різні боки:

```js
const cons = (value, next) => ({ value, next });
const toArray = (node) => {
  const out = [];
  for (; node; node = node.next) out.push(node.value);
  return out;
};
const zipper = (before = null, after = null) => ({
  insert: (value) => zipper(cons(value, before), after),
  backspace: () => zipper(before?.next ?? null, after),
  left: () => (before ? zipper(before.next, cons(before.value, after)) : zipper(before, after)),
  right: () => (after ? zipper(cons(after.value, before), after.next) : zipper(before, after)),
  toString: () => `${toArray(before).reverse().join("")}|${toArray(after).join("")}`,
});
const typed = [..."helo"].reduce((z, c) => z.insert(c), zipper());
const history = [typed, typed.left(), typed.left().insert("l"), typed.left().insert("l").right().insert("!")];
console.log(history.map(String).join("  "));
console.log(String(history[0]), String(history[3].backspace()));
```

```text
▶ helo|  hel|o  hell|o  hello!|
▶ helo| hello|
```

Кожна дія — O(1), стара версія ціла, тож скасування дістається задарма. Та сама ідея є для дерев: «де я» плюс «шлях назад».

## 9. Ледачий список

Хвіст можна не зберігати, а **обчислити, коли попросять**, — і запам'ятати:

```js
let computed = 0;
const lazy = (value, makeTail) => {
  let tail;
  return {
    value,
    get next() {
      if (makeTail) {
        computed++;
        tail = makeTail();
        makeTail = null;
      }
      return tail;
    },
  };
};
const from = (n) => lazy(n, () => from(n + 1));
const filter = (list, test) => {
  while (!test(list.value)) list = list.next;
  return lazy(list.value, () => filter(list.next, test));
};
const sieve = (list) => lazy(list.value, () => sieve(filter(list.next, (n) => n % list.value !== 0)));
const take = (list, n) => (n === 0 ? [] : [list.value, ...take(list.next, n - 1)]);

const primes = sieve(from(2));
console.log(take(primes, 8));
const before = computed;
console.log(take(primes, 8).length, computed - before);
```

```text
▶ [
▶    2,  3,  5,  7,
▶   11, 13, 17, 19
▶ ]
▶ 8 0
```

На відміну від ітератора, ледачий список можна читати **кілька разів**: другий прохід нічого не обчислив. Ціна та сама, що в будь-якого кеша: доки тримаєте початок, живе все обчислене.

## Кілька способів зрозуміти

**1. Як компроміси між пам'яттю й гнучкістю.** Кожне додаткове посилання (`prev`, кілька рівнів skip list) коштує пам'яті, але відкриває нові операції за O(1) чи O(log n). Вибір різновиду — це вибір, за що платити.

**2. Як усунення окремих випадків.** Сторожові вузли — прийом, що робить структуру «завжди непорожньою»: замість `if (head === null)` маємо вузол, у якого завжди є сусіди. Той самий прийом зустрічається в деревах (NIL-вузли червоно-чорного дерева) і в масивах (сторож у кінці для пошуку без перевірки меж).

**3. Як топологія.** Однозв'язний список — відрізок, двозв'язний — відрізок з рухом в обидва боки, кільцевий — коло, незмінні списки зі спільними хвостами — дерево, де всі гілки сходяться до кореня. Алгоритм обходу визначається топологією: коло вимагає зупинки на старті, дерево зі спільними хвостами — обережності з мутаціями.

**4. Як гібрид масиву й списку.** Розгорнутий список і B-дерево показують, що «масив проти списку» — не бінарний вибір: можна зберігати маленькі масиви у вузлах і отримати і локальність кешу, і дешеві вставки.

### Ключовий приклад: курсор у рядку тексту — трьома способами

```js
const actions = ["h", "i", "<", "o", ">", "!"];

const viaString = actions.reduce(({ text, at }, action) => {
  if (action === "<") return { text, at: Math.max(0, at - 1) };
  if (action === ">") return { text, at: Math.min(text.length, at + 1) };
  return { text: text.slice(0, at) + action + text.slice(at), at: at + 1 };
}, { text: "", at: 0 });
console.log("string: ", viaString.text);

const end = {};
end.previous = end.next = end;
let cursor = end;
for (const action of actions) {
  if (action === "<") cursor = cursor.previous === end ? cursor : cursor.previous;
  else if (action === ">") cursor = cursor === end ? end : cursor.next;
  else {
    const node = { value: action, previous: cursor.previous, next: cursor };
    cursor.previous.next = node;
    cursor.previous = node;
  }
}
let text = "";
for (let node = end.next; node !== end; node = node.next) text += node.value;
console.log("nodes:  ", text);

const before = [];
const after = [];
for (const action of actions) {
  if (action === "<") before.length && after.push(before.pop());
  else if (action === ">") after.length && before.push(after.pop());
  else before.push(action);
}
console.log("stacks: ", [...before, ...after.reverse()].join(""));
```

```text
▶ string:  hoi!
▶ nodes:   hoi!
▶ stacks:  hoi!
```

- **Рядок** ✓ для поля на кількасот символів: кожна вставка копіює, але це непомітно.
- **Двозв'язний список** ✓ — O(1) на будь-яку дію поруч із курсором, але об'єкт на кожен символ.
- **Два стеки** ✓ — та сама застібка на масивах: O(1) і компактно.

Справжні редактори беруть третю ідею в щільнішому вигляді — буфер із проміжком, — або дерево шматків: [Rope.md](../Rope/Rope.md). **Урок:** структуру обирають не за даними, а за тим, **де саме** їх змінюють.

### Передбачте

1. Двозв'язний список зі сторожами порожній. Куди показує `head.next`? 2. Після `unlink(node)` чи можна читати `node.next`? 3. У незмінному списку `b = cons(0, a)`. Скільки вузлів створено?

*Міркування:* 1 — на `tail`: порожніх посилань немає. 2 — так, вузол і далі пам'ятає сусіда; саме на цьому стоять танцюючі посилання (якщо `unlink` не обнуляє). 3 — один.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| у двозв'язному оновити лише `next` | обхід назад показує старі вузли | оновлювати обидва напрямки при кожній зміні |
| неправильний порядок при вставці в двозв'язний | втрачено посилання на сусіда | спершу заповнити `node.prev/next`, потім сусідів |
| повертати сторожа як дані | `undefined` чи службовий вузол у результатах | обхід від `head.next` до `tail` |
| `for (n = head; n; ...)` по кільцевому списку | нескінченний цикл | `do...while (n !== start)` |
| мутувати вузол незмінного списку | змінюються всі версії, що його ділять | `Object.freeze` і створення нових вузлів |
| видаляти вузол двозв'язного списку двічі | `size` псується, сусіди перезаписуються | обнуляти `prev`/`next` і перевіряти |
| розгорнутий список без поділу вузлів | вузли ростуть, вставка стає O(n) | ділити переповнений вузол навпіл |
| двозв'язний список там, де досить однозв'язного | зайва пам'ять і складність | обирати за потрібними операціями |

## Шпаргалка

```js
dummy: const dummy = { next: head }; ...; return dummy.next
doubly link: node = { value, prev, next: prev.next }; prev.next.prev = node; prev.next = node
doubly unlink: node.prev.next = node.next; node.next.prev = node.prev
сторожі: head.next = tail; tail.prev = head; обхід поки n !== tail
кільцевий: зберігати tail; head = tail.next; push → node.next = tail.next; tail.next = node; tail = node
кільцевий обхід: let n = start; do { ...; n = n.next } while (n !== start)
незмінний: cons(v, list) O(1); зміна в середині копіює префікс, хвіст спільний
LRU: Map ключ → вузол + двозв'язний список, moveToFront і popBack за O(1)
```

## Задачі для закріплення

### Рівень 1. Сторожі й однозв'язні

**1.** Що виведе код?

```js
const dummy = { next: null };
let tail = dummy;
for (const x of [3, 1, 2]) tail = tail.next = { value: x, next: null };
const out = [];
for (let n = dummy.next; n; n = n.next) out.push(n.value);
console.log(out, tail.value, dummy.value);
```

**2.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const insertAt = (head, index, value) => {
  const dummy = { next: head };
  let prev = dummy;
  for (let i = 0; i < index && prev.next; i++) prev = prev.next;
  prev.next = { value, next: prev.next };
  return dummy.next;
};
console.log(toArray(insertAt(fromArray([1, 2]), 0, 0)), toArray(insertAt(fromArray([1, 2]), 1, 1.5)), toArray(insertAt(null, 5, "x")));
```

**3.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const mergeSorted = (a, b) => {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    if (a.value <= b.value) {
      tail = tail.next = a;
      a = a.next;
    } else {
      tail = tail.next = b;
      b = b.next;
    }
  }
  tail.next = a ?? b;
  return dummy.next;
};
console.log(toArray(mergeSorted(fromArray([1, 4, 6]), fromArray([2, 3, 7, 8]))), toArray(mergeSorted(null, fromArray([1]))));
```

**4.** Що виведе код?

```js
const dummy = { value: "DUMMY", next: { value: "a", next: { value: "b", next: null } } };
const buggy = [];
for (let n = dummy; n; n = n.next) buggy.push(n.value);
const right = [];
for (let n = dummy.next; n; n = n.next) right.push(n.value);
console.log(buggy, right);
```

**5.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const removeNth = (head, idx) => {
  const dummy = { next: head };
  let prev = dummy;
  for (let i = 0; i < idx; i++) prev = prev.next;
  prev.next = prev.next.next;
  return dummy.next;
};
console.log(toArray(removeNth(fromArray(["a", "b", "c"]), 0)), toArray(removeNth(fromArray(["a", "b", "c"]), 2)), toArray(removeNth(fromArray(["only"]), 0)));
```

**6.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const split = (head, pred) => {
  const yes = { next: null };
  const no = { next: null };
  let y = yes;
  let n = no;
  for (let node = head; node; node = node.next) {
    if (pred(node.value)) y = y.next = node;
    else n = n.next = node;
  }
  y.next = null;
  n.next = null;
  return [toArray(yes.next), toArray(no.next)];
};
console.log(split(fromArray([1, 2, 3, 4, 5]), (x) => x % 2), split(null, Boolean));
```

**7.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const swapPairs = (head) => {
  const dummy = { next: head };
  let prev = dummy;
  while (prev.next && prev.next.next) {
    const a = prev.next;
    const b = a.next;
    a.next = b.next;
    b.next = a;
    prev.next = b;
    prev = a;
  }
  return dummy.next;
};
console.log(toArray(swapPairs(fromArray([1, 2, 3, 4, 5]))), toArray(swapPairs(fromArray([1]))));
```

### Рівень 2. Двозв'язні

**8.** Що виведе код?

```js
const a = { value: "a", prev: null, next: null };
const c = { value: "c", prev: a, next: null };
a.next = c;
const b = { value: "b", prev: a, next: c };
a.next = b;
c.prev = b;
console.log(a.next.value, c.prev.value, b.prev.value, b.next.value, a.next.next === c, c.prev.prev === a);
```

**9.** Що виведе код?

```js
const make = (values) => {
  const head = { prev: null, next: null };
  const tail = { prev: head, next: null };
  head.next = tail;
  for (const value of values) {
    const node = { value, prev: tail.prev, next: tail };
    tail.prev.next = node;
    tail.prev = node;
  }
  return { head, tail };
};
const { head, tail } = make([1, 2, 3]);
const fwd = [];
for (let n = head.next; n !== tail; n = n.next) fwd.push(n.value);
const back = [];
for (let n = tail.prev; n !== head; n = n.prev) back.push(n.value);
console.log(fwd, back, head.next.prev === head, tail.prev.next === tail);
```

**10.** Що виведе код?

```js
const a = { value: "a", prev: null, next: null };
const b = { value: "b", prev: a, next: null };
const c = { value: "c", prev: b, next: null };
a.next = b;
b.next = c;
b.prev.next = b.next;
const fwd = [];
for (let n = a; n; n = n.next) fwd.push(n.value);
const back = [];
for (let n = c; n; n = n.prev) back.push(n.value);
console.log(fwd, back);
```

**11.** Що виведе код?

```js
const nodes = ["a", "b", "c", "d"].map((value) => ({ value, prev: null, next: null }));
nodes.forEach((n, i) => {
  n.prev = nodes[i - 1] ?? null;
  n.next = nodes[i + 1] ?? null;
});
let head = nodes[0];
for (let n = head; n; ) {
  const next = n.next;
  [n.prev, n.next] = [n.next, n.prev];
  if (!next) head = n;
  n = next;
}
const out = [];
for (let n = head; n; n = n.next) out.push(n.value);
console.log(out, head.prev, nodes[0].next);
```

**12.** Що виведе код?

```js
class DLL {
  head = { prev: null, next: null };
  tail = { prev: null, next: null };
  size = 0;
  constructor() {
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }
  push(value) {
    const node = { value, prev: this.tail.prev, next: this.tail };
    this.tail.prev.next = node;
    this.tail.prev = node;
    this.size++;
    return node;
  }
  unlink(node) {
    node.prev.next = node.next;
    node.next.prev = node.prev;
    this.size--;
  }
  values() {
    const out = [];
    for (let n = this.head.next; n !== this.tail; n = n.next) out.push(n.value);
    return out;
  }
}
const l = new DLL();
const x = l.push("x");
l.push("y");
l.unlink(x);
console.log(l.values(), l.size);
l.unlink(x);
console.log(l.values(), l.size);
```

**13.** Що виведе код?

```js
const list = { head: null, tail: null };
const pushBack = (value) => {
  const node = { value, prev: list.tail, next: null };
  if (list.tail) list.tail.next = node;
  else list.head = node;
  list.tail = node;
};
const popBack = () => {
  const node = list.tail;
  list.tail = node.prev;
  if (list.tail) list.tail.next = null;
  else list.head = null;
  return node.value;
};
["a", "b", "c"].forEach(pushBack);
console.log(popBack(), popBack(), list.head === list.tail, popBack(), list.head, list.tail);
```

**14.** Що виведе код?

```js
const capacity = 2;
const map = new Map();
const access = (key) => {
  const hit = map.has(key);
  if (hit) map.delete(key);
  map.set(key, true);
  if (map.size > capacity) map.delete(map.keys().next().value);
  return hit ? "hit" : "miss";
};
console.log(["a", "b", "a", "c", "b", "a"].map(access), [...map.keys()]);
```

**15.** Що виведе код?

```js
const a = { value: "a", prev: null, next: null };
const b = { value: "b", prev: null, next: null };
a.next = b;
const check = (head) => {
  for (let n = head; n && n.next; n = n.next) if (n.next.prev !== n) return `broken at ${n.value}`;
  return "consistent";
};
console.log(check(a));
b.prev = a;
console.log(check(a));
```

**16.** Що виведе код?

```js
const head = { prev: null, next: null };
const tail = { prev: head, next: null };
head.next = tail;
const insertAfter = (prev, value) => {
  const node = { value, prev, next: prev.next };
  prev.next.prev = node;
  prev.next = node;
  return node;
};
const x = insertAfter(head, "x");
const z = insertAfter(x, "z");
insertAfter(x, "y");
const out = [];
for (let n = head.next; n !== tail; n = n.next) out.push(n.value);
console.log(out, z.prev.value, tail.prev === z);
```

### Рівень 3. Кільцеві

**17.** Що виведе код?

```js
const a = { value: 1, next: null };
const b = { value: 2, next: null };
const c = { value: 3, next: a };
a.next = b;
b.next = c;
const out = [];
let n = b;
do {
  out.push(n.value);
  n = n.next;
} while (n !== b);
console.log(out, c.next.next.next === c);
```

**18.** Що виведе код?

```js
let tail = null;
const push = (value) => {
  const node = { value, next: null };
  if (!tail) node.next = node;
  else {
    node.next = tail.next;
    tail.next = node;
  }
  tail = node;
};
const unshift = (value) => {
  push(value);
  let n = tail.next;
  while (n.next !== tail) n = n.next;
  tail = n;
};
push(2);
push(3);
unshift(1);
const out = [];
let n = tail.next;
for (let i = 0; i < 5; i++, n = n.next) out.push(n.value);
console.log(out, tail.value);
```

**19.** Що виведе код?

```js
const ring = ["N", "E", "S", "W"].reduceRight((next, value) => ({ value, next }), null);
let last = ring;
while (last.next) last = last.next;
last.next = ring;
let dir = ring;
const turns = "RRRRRL";
const path = [];
for (const t of turns) {
  if (t === "R") dir = dir.next;
  else for (let i = 0; i < 3; i++) dir = dir.next;
  path.push(dir.value);
}
console.log(path.join(""));
```

**20.** Що виведе код?

```js
const josephus = (n, k) => {
  const people = Array.from({ length: n }, (_, i) => ({ id: i + 1, next: null }));
  people.forEach((p, i) => (p.next = people[(i + 1) % n]));
  let prev = people[n - 1];
  const out = [];
  while (prev.next !== prev) {
    for (let i = 1; i < k; i++) prev = prev.next;
    out.push(prev.next.id);
    prev.next = prev.next.next;
  }
  return `${out.join(",")} | ${prev.id}`;
};
console.log(josephus(5, 2), josephus(6, 1), josephus(1, 3));
```

**21.** Що виведе код?

```js
const josephusFormula = (n, k) => {
  let pos = 0;
  for (let size = 2; size <= n; size++) pos = (pos + k) % size;
  return pos + 1;
};
console.log(josephusFormula(5, 2), josephusFormula(7, 3), josephusFormula(41, 3));
```

**22.** Що виведе код?

```js
const nodes = [1, 2, 3].map((value) => ({ value, next: null }));
nodes.forEach((n, i) => (n.next = nodes[(i + 1) % nodes.length]));
let count = 0;
for (let n = nodes[0]; n && count < 10; n = n.next) count++;
const seen = new Set();
let n = nodes[0];
while (!seen.has(n)) {
  seen.add(n);
  n = n.next;
}
console.log(count, seen.size, n === nodes[0]);
```

**23.** Що виведе код?

```js
const ring = [1, 2, 3, 4, 5].map((value) => ({ value, next: null }));
ring.forEach((n, i) => (n.next = ring[(i + 1) % ring.length]));
const splitRing = (start) => {
  let slow = start;
  let fast = start;
  while (fast.next !== start && fast.next.next !== start) {
    slow = slow.next;
    fast = fast.next.next;
  }
  const second = slow.next;
  const show = (from, to) => {
    const out = [];
    let n = from;
    do {
      out.push(n.value);
      n = n.next;
    } while (n !== to);
    return out;
  };
  return [show(start, second), show(second, start)];
};
console.log(splitRing(ring[0]));
```

### Рівень 4. Незмінні й розгорнуті

**24.** Що виведе код?

```js
const cons = (value, next = null) => Object.freeze({ value, next });
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const base = cons("b", cons("c"));
const x = cons("x", base);
const y = cons("y", base);
console.log(toArray(x), toArray(y), x.next === y.next);
try {
  base.value = "B";
} catch (e) {
  console.log(e.name);
}
console.log(base.value);
```

**25.** Що виведе код?

```js
const cons = (value, next = null) => ({ value, next });
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const shared = cons(2, cons(3));
const a = cons(1, shared);
const b = cons(10, shared);
shared.next.value = 30;
console.log(toArray(a), toArray(b));
```

**26.** Що виведе код?

```js
const cons = (value, next = null) => Object.freeze({ value, next });
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const setAt = (list, i, value) => (i === 0 ? cons(value, list.next) : cons(list.value, setAt(list.next, i - 1, value)));
const v1 = cons(1, cons(2, cons(3, cons(4))));
const v2 = setAt(v1, 1, 20);
let shared = 0;
for (let p = v1, q = v2; p && q; p = p.next, q = q.next) if (p === q) shared++;
console.log(toArray(v1), toArray(v2), shared);
```

**27.** Що виведе код?

```js
const cons = (value, next = null) => ({ value, next });
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const history = [null];
const push = (v) => history.push(cons(v, history.at(-1)));
push("a");
push("b");
push("c");
history.pop();
push("d");
console.log(history.map(toArray), history[3].next === history[2]);
```

**28.** Що виведе код?

```js
const nodes = [{ items: ["a", "b"] }, { items: ["c", "d", "e"] }, { items: ["f"] }];
const at = (index) => {
  for (const node of nodes) {
    if (index < node.items.length) return node.items[index];
    index -= node.items.length;
  }
};
console.log(at(0), at(2), at(4), at(5), at(6));
```

**29.** Що виведе код?

```js
const capacity = 4;
const node = { items: ["a", "b", "c", "d"], next: null };
node.items.splice(2, 0, "X");
if (node.items.length > capacity) {
  const half = node.items.splice(capacity / 2);
  node.next = { items: half, next: node.next };
}
console.log(node.items, node.next.items);
```

**30.** Що виведе код?

```js
const cons = (value, next = null) => Object.freeze({ value, next });
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const reverse = (list) => {
  let out = null;
  for (let n = list; n; n = n.next) out = cons(n.value, out);
  return out;
};
const v1 = cons(1, cons(2, cons(3)));
const r = reverse(v1);
console.log(toArray(r), toArray(v1), r.next.next.next);
```

**31.** Що виведе код?

```js
const cons = (value, next = null) => ({ value, next });
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const paths = [];
const walk = (node, path) => {
  const here = cons(node.name, path);
  if (!node.kids) return paths.push(here);
  node.kids.forEach((k) => walk(k, here));
};
walk({ name: "root", kids: [{ name: "a", kids: [{ name: "x" }, { name: "y" }] }, { name: "b" }] }, null);
console.log(paths.map((p) => toArray(p).reverse().join("/")), paths[0].next === paths[1].next);
```

**32.** Що виведе код?

```js
const cap = 3;
let head = { items: [], next: null };
for (const ch of "abcdefg") {
  let node = head;
  while (node.next) node = node.next;
  if (node.items.length === cap) node = node.next = { items: [], next: null };
  node.items.push(ch);
}
const shape = [];
for (let n = head; n; n = n.next) shape.push(n.items.join(""));
console.log(shape);
```

### Рівень 5. Питання

**33.** Навіщо потрібен сторожовий вузол і які проблеми він усуває?

**34.** Що дає двозв'язний список порівняно з однозв'язним і чим за це платимо?

**35.** Як працює кільцевий список і чому в ньому зручно зберігати посилання саме на хвіст?

**36.** Як незмінний список дозволяє ділити дані між версіями і де це використовують?

**37.** Що таке розгорнутий список і чим він кращий за звичайний?

**38.** Як вибрати різновид списку для конкретної задачі?

### Рівень 6. Практика

**39.** Реалізуйте повний `Deque` на двозв'язному списку зі сторожами: `pushFront`, `pushBack`, `popFront`, `popBack`, `peekFront`, `peekBack`, `size`, ітератор і метод `remove(node)` для видалення за дескриптором, який повертають `push*`. Подвійне видалення того самого вузла має бути безпечним.

**40.** Напишіть `EventEmitter` з методом `on(event, fn)`, що повертає функцію відписки, яка видаляє слухача за O(1) (кожна подія — двозв'язний список слухачів). Відписка під час розсилки не повинна ламати обхід.

**41.** Реалізуйте `Playlist` на кільцевому двозв'язному списку з методами `add(song)`, `next()`, `prev()`, `current`, `remove()` (поточної пісні, переходячи до наступної) і `toArray()` від поточної. Перевірте видалення до порожнього плейлиста.

**42.** Реалізуйте незмінний стек `PStack` з методами `push`, `pop`, `peek`, `size` (O(1), без копіювання) і функцію `undoableCounter`, що зберігає історію станів як `PStack` і підтримує `apply(fn)` та `undo()`. Покажіть, що версії діляться вузлами.

**43.** Реалізуйте самоорганізований список `MoveToFrontList` з методом `access(value)`, що повертає кількість кроків пошуку й переносить знайдений вузол у голову. Порівняйте сумарну кількість кроків зі звичайним пошуком на послідовності запитів, де деякі значення запитують часто.

**44.** Реалізуйте `UnrolledList` з ємністю вузла `cap`: `insert(index, value)` (з поділом переповненого вузла), `get(index)`, `removeAt(index)` (зі злиттям вузла з наступним, якщо разом вони вміщаються в `cap`), `nodeCount` і ітератор. Перевірте проти звичайного масиву на випадкових операціях.

**45.** Напишіть `flatten(head)` для багаторівневого двозв'язного списку, де вузол може мати `child` — голову вкладеного списку. Вкладені списки вставляються одразу після свого вузла (обхід у глибину), `child` обнуляється, а посилання `prev` стають узгодженими. Розв'язок — без рекурсії, зі стеком.

**46.** Напишіть `copyRandomList(head)` — глибоке копіювання однозв'язного списку, де кожен вузол має ще й посилання `random` на довільний вузол списку (або `null`). Використайте `Map` оригінал → копія і перевірте, що копія не містить жодного оригінального вузла.

**47.** Реалізуйте `LRUCache(capacity)` на власному двозв'язному списку зі сторожами й `Map` (не покладаючись на порядок ключів `Map`): `get(key)` за O(1) переносить запис у голову, `put(key, value)` додає або оновлює, витісняючи найдавніше використаний запис. Додайте `keys()` від найсвіжішого.

**48.** Реалізуйте незмінну чергу з двох незмінних списків (front і back): `enqueue` кладе в голову back, `dequeue` бере з front, а коли front порожній — розвертає back. Кожна операція повертає нову чергу; покажіть, що старі версії працюють незалежно.

**49.** Напишіть `reorderList(head)` для двозв'язного списку зі сторожами: переставте вузли в порядку першого, останнього, другого, передостаннього тощо, рухаючись двома вказівниками назустріч (без масивів), і перевірте узгодженість `prev`.

**50.** Порівняйте швидкість видалення 20 000 випадкових елементів за посиланням: двозв'язний список (вузол відомий) проти масиву (`indexOf` + `splice`). Виведіть, чи залишки однакові, і чи список швидший.

### Рівень 7. Глибше

**51.** Чому повертати вузли треба у зворотному порядку?

**52.** Вкрийте 2×4 доміно: скільки способів?

```js
const count = (n) => {
  let [a, b] = [1, 1];
  for (let i = 0; i < n; i++) [a, b] = [b, a + b];
  return a;
};
console.log([1, 2, 3, 4, 5].map(count));
```

**53.** Застібка для слайдів: поточний слайд, вперед, назад.

```js
const show = (past, now, future) => ({
  now,
  next: () => (future.length ? show([...past, now], future[0], future.slice(1)) : show(past, now, future)),
  back: () =>
    past.length ? show(past.slice(0, -1), past.at(-1), [now, ...future]) : show(past, now, future),
});
const s = show([], "a", ["b", "c"]);
console.log(s.next().next().next().now, s.next().back().back().now);
```

**54.** Ледачий список степенів двійки: перші п'ять і перший понад тисячу.

```js
const lazy = (value, make) => ({
  value,
  get next() {
    const next = make();
    Object.defineProperty(this, "next", { value: next });
    return next;
  },
});
const powers = (n) => lazy(n, () => powers(n * 2));
const p = powers(1);
let n = p;
const five = [];
for (let i = 0; i < 5; i++, n = n.next) five.push(n.value);
let big = p;
while (big.value <= 1000) big = big.next;
console.log(five, big.value, p.next === p.next);
```

**55.** XOR-список на номерах: пройти в обидва боки з одним полем зв'язку.

```js
const values = ["a", "b", "c", "d"];
const link = values.map((_, i) => i ^ (i + 2));
const walk = (from) => {
  const out = [];
  let prev = 0,
    at = from;
  while (at) {
    out.push(values[at - 1]);
    [prev, at] = [at, link[at - 1] ^ prev];
  }
  return out.join("");
};
link[values.length - 1] = values.length - 1;
console.log(walk(1), walk(4));
```

**56.** Чому незмінний список ідеальний для стека скасувань, але поганий для журналу подій?

### Відповіді

1. `▶ [ 3, 1, 2 ] 2 undefined`

2. `▶ [ 0, 1, 2 ] [ 1, 1.5, 2 ] [ 'x' ]`

3. Результат:

   ```text
   ▶ [
   ▶   1, 2, 3, 4,
   ▶   6, 7, 8
   ▶ ] [ 1 ]
   ```

4. `▶ [ 'DUMMY', 'a', 'b' ] [ 'a', 'b' ]`

5. `▶ [ 'b', 'c' ] [ 'a', 'b' ] []`

6. `▶ [ [ 1, 3, 5 ], [ 2, 4 ] ] [ [], [] ]`

7. `▶ [ 2, 1, 4, 3, 5 ] [ 1 ]`

8. `▶ b b a c true true`

9. `▶ [ 1, 2, 3 ] [ 3, 2, 1 ] true true`

10. `▶ [ 'a', 'c' ] [ 'c', 'b', 'a' ]`

11. `▶ [ 'd', 'c', 'b', 'a' ] null null`

12. Результат:

   ```text
   ▶ [ 'y' ] 1
   ▶ [ 'y' ] 0
   ```

13. `▶ c b true a null null`

14. `▶ [ 'miss', 'miss', 'hit', 'miss', 'miss', 'miss' ] [ 'b', 'a' ]`

15. Результат:

   ```text
   ▶ broken at a
   ▶ consistent
   ```

16. `▶ [ 'x', 'y', 'z' ] y true`

17. `▶ [ 2, 3, 1 ] true`

18. `▶ [ 1, 2, 3, 1, 2 ] 3`

19. `▶ ESWNEN`

20. `▶ 2,4,1,5 | 3 1,2,3,4,5 | 6  | 1`

21. `▶ 3 4 31`

22. `▶ 10 3 true`

23. `▶ [ [ 1, 2, 3 ], [ 4, 5 ] ]`

24. Результат:

   ```text
   ▶ [ 'x', 'b', 'c' ] [ 'y', 'b', 'c' ] true
   ▶ TypeError
   ▶ b
   ```

25. `▶ [ 1, 2, 30 ] [ 10, 2, 30 ]`

26. `▶ [ 1, 2, 3, 4 ] [ 1, 20, 3, 4 ] 2`

27. `▶ [ [], [ 'a' ], [ 'b', 'a' ], [ 'd', 'b', 'a' ] ] true`

28. `▶ a c e f undefined`

29. `▶ [ 'a', 'b' ] [ 'X', 'c', 'd' ]`

30. `▶ [ 3, 2, 1 ] [ 1, 2, 3 ] null`

31. `▶ [ 'root/a/x', 'root/a/y', 'root/b' ] true`

32. `▶ [ 'abc', 'def', 'g' ]`

33. Сторож — фіктивний вузол без значення, що стоїть перед першим реальним вузлом (у двозв'язному списку — ще й після останнього). Він гарантує, що в кожного реального вузла є попередник, тому вставка й видалення на позиції 0 виконуються тим самим кодом, що й для будь-якої іншої позиції; зникають гілки на кшталт `if (index === 0)` чи `if (!head)`, а з ними і помилки на граничних випадках. В алгоритмах, що будують новий список (злиття, розбиття, видалення елементів), сторож дає місце, до якого можна чіпляти вузли з першого кроку (`tail = tail.next = node`), а відповідь — `dummy.next`. У двозв'язному списку з двома сторожами структура завжди містить принаймні два вузли, тому `node.prev` і `node.next` реального вузла ніколи не дорівнюють `null`. Ціна — один-два зайві вузли й обережність, щоб не повернути сторожа як дані.

34. Посилання `prev` дозволяє знайти попередника за O(1), тому `pop` з кінця — O(1) замість O(n), видалення чи переміщення вузла, на який є посилання, — O(1) без пошуку попередника, обхід можливий в обидва боки, а вставка перед вузлом так само проста, як і після. Саме тому на двозв'язному списку будують деки, LRU-кеші (з `Map` ключ → вузол), списки задач і слухачів з видаленням за дескриптором, курсори в редакторах. Ціна — додаткове посилання в кожному вузлі (більше пам'яті), удвічі більше присвоєнь при кожній вставці й видаленні та більше можливостей для помилок: обидва напрямки треба тримати узгодженими, інакше обхід уперед і назад покаже різні списки.

35. У кільцевому списку останній вузол вказує на перший, тож обхід ніколи не натрапляє на `null` і може йти по колу нескінченно; зупиняються, коли повернулися до стартового вузла (`do...while (n !== start)`). Якщо зберігати лише посилання на хвіст, голова доступна як `tail.next`, тому і додавання в кінець (`node.next = tail.next; tail.next = node; tail = node`), і додавання на початок (те саме, але без зсуву `tail`) — O(1), і видалення голови — O(1); це дає чергу з одним полем. Якщо ж зберігати голову, для додавання в кінець довелося б шукати хвіст. Застосування: round-robin планування, ігри й ротації по колу, задача Йосифа, плейлисти з повтором, кільцеві буфери.

36. У незмінному списку вузли після створення не змінюються. Додавання в голову створює один новий вузол, що посилається на стару голову, тому нова версія — це один вузол плюс уся стара версія, і обидві існують одночасно без копіювання. Зміна в середині копіює лише вузли перед місцем зміни, а хвіст після нього стає спільним. Оскільки ніхто не може змінити спільні вузли, ділити їх безпечно між версіями, потоками й частинами програми. Це основа функціональних мов (Lisp, Haskell, Clojure, Elm), історії станів для undo (кожен стан — новий список зі спільним хвостом), бектрекінгу без копій шляху, бібліотек незмінних структур. Обмеження: додавання в кінець і доступ за індексом — O(n), тому для незмінних послідовностей з довільним доступом використовують дерева на кшталт векторних trie.

37. Розгорнутий список зберігає в кожному вузлі не одне значення, а невеликий масив до певної ємності. Вузлів стає у стільки ж разів менше, тому менше пам'яті на заголовки об'єктів і посилання та менше роботи для збирача сміття; обхід читає елементи масивів підряд, що добре використовує кеш процесора. Вставка в середину знаходить потрібний вузол (O(n / ємність)) і зсуває елементи лише в його масиві; коли масив переповнюється, вузол ділиться навпіл, а коли спорожнює — зливається з сусідом. Це гібрид масиву й списку: доступ і обхід швидші, ніж у звичайному списку, вставки дешевші, ніж у великому масиві. Та сама ідея лежить в основі B-дерев у базах даних і файлових системах, ропів у текстових редакторах і блокових деків.

38. Почати варто з питання, чи потрібен список узагалі: у JavaScript масив швидший для більшості задач з доступом за індексом і додаванням у кінець. Якщо потрібна черга чи стек без перевиділень — однозв'язний список з `head` і `tail`. Якщо алгоритм будує або перебудовує список (злиття, розбиття, видалення за умовою) — однозв'язний зі сторожем, щоб не писати окремі випадки для голови. Якщо потрібні O(1) операції з обох кінців або видалення й переміщення вузла за посиланням (дек, LRU-кеш, списки з дескрипторами) — двозв'язний зі сторожами. Якщо обробка йде по колу (round-robin, ігри, ротація) — кільцевий. Якщо потрібні версії, спільне використання даних і безпечність без копій — незмінний. Якщо даних багато і важлива пам'ять та локальність — розгорнутий список або B-дерево. Якщо потрібен впорядкований пошук за O(log n) — skip list або збалансоване дерево.

39. Один з розв'язків:

   ```js
   class Deque {
     #head = { prev: null, next: null };
     #tail = { prev: null, next: null };
     size = 0;

     constructor() {
       this.#head.next = this.#tail;
       this.#tail.prev = this.#head;
     }

     #link(prev, value) {
       const node = { value, prev, next: prev.next };
       prev.next.prev = node;
       prev.next = node;
       this.size++;
       return node;
     }

     remove(node) {
       if (!node.prev) return false;
       node.prev.next = node.next;
       node.next.prev = node.prev;
       node.prev = node.next = null;
       this.size--;
       return true;
     }

     pushFront(value) {
       return this.#link(this.#head, value);
     }

     pushBack(value) {
       return this.#link(this.#tail.prev, value);
     }

     popFront() {
       const node = this.#head.next;
       return node === this.#tail ? undefined : (this.remove(node), node.value);
     }

     popBack() {
       const node = this.#tail.prev;
       return node === this.#head ? undefined : (this.remove(node), node.value);
     }

     peekFront() {
       return this.size ? this.#head.next.value : undefined;
     }

     peekBack() {
       return this.size ? this.#tail.prev.value : undefined;
     }

     *[Symbol.iterator]() {
       for (let n = this.#head.next; n !== this.#tail; n = n.next) yield n.value;
     }
   }

   const d = new Deque();
   const b = d.pushBack("b");
   d.pushBack("c");
   d.pushFront("a");
   const log = [[...d], d.peekFront(), d.peekBack(), d.remove(b), d.remove(b), [...d], d.size];
   log.push(d.popBack(), d.popFront(), d.popFront(), d.popBack(), d.size, [...d]);
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   [ 'a', 'b', 'c' ], 'a',
   ▶   'c',               true,
   ▶   false,             [ 'a', 'c' ],
   ▶   2,                 'c',
   ▶   'a',               undefined,
   ▶   undefined,         0,
   ▶   []
   ▶ ]
   ```

40. Один з розв'язків:

   ```js
   class EventEmitter {
     #lists = new Map();

     on(event, fn) {
       if (!this.#lists.has(event)) {
         const head = { prev: null, next: null };
         const tail = { prev: head, next: null };
         head.next = tail;
         this.#lists.set(event, { head, tail });
       }
       const { tail } = this.#lists.get(event);
       const node = { fn, prev: tail.prev, next: tail, active: true };
       tail.prev.next = node;
       tail.prev = node;
       return () => {
         if (!node.active) return false;
         node.active = false;
         node.prev.next = node.next;
         node.next.prev = node.prev;
         return true;
       };
     }

     emit(event, ...args) {
       const list = this.#lists.get(event);
       if (!list) return 0;
       let calls = 0;
       for (let n = list.head.next; n !== list.tail; n = n.next) {
         if (!n.active) continue;
         n.fn(...args);
         calls++;
       }
       return calls;
     }
   }

   const em = new EventEmitter();
   const log = [];
   const offA = em.on("tick", (x) => log.push(`A${x}`));
   let offB;
   offB = em.on("tick", (x) => {
     log.push(`B${x}`);
     offB();
   });
   em.on("tick", (x) => log.push(`C${x}`));
   console.log(em.emit("tick", 1), em.emit("tick", 2), offA(), offA(), em.emit("tick", 3), em.emit("none"), log);
   ```

   Перевірка:

   ```text
   ▶ 3 2 true false 1 0 [ 'A1', 'B1', 'C1', 'A2', 'C2', 'C3' ]
   ```

41. Один з розв'язків:

   ```js
   class Playlist {
     #current = null;
     size = 0;

     add(song) {
       const node = { song, prev: null, next: null };
       if (!this.#current) {
         node.prev = node.next = node;
         this.#current = node;
       } else {
         const last = this.#current.prev;
         node.prev = last;
         node.next = this.#current;
         last.next = node;
         this.#current.prev = node;
       }
       this.size++;
       return this;
     }

     get current() {
       return this.#current?.song ?? null;
     }

     next() {
       if (this.#current) this.#current = this.#current.next;
       return this.current;
     }

     prev() {
       if (this.#current) this.#current = this.#current.prev;
       return this.current;
     }

     remove() {
       const node = this.#current;
       if (!node) return null;
       if (node.next === node) this.#current = null;
       else {
         node.prev.next = node.next;
         node.next.prev = node.prev;
         this.#current = node.next;
       }
       this.size--;
       return node.song;
     }

     toArray() {
       const out = [];
       if (!this.#current) return out;
       let n = this.#current;
       do {
         out.push(n.song);
         n = n.next;
       } while (n !== this.#current);
       return out;
     }
   }

   const p = new Playlist().add("A").add("B").add("C");
   const log = [p.current, p.next(), p.next(), p.next(), p.prev(), p.prev(), p.toArray()];
   log.push(p.remove(), p.toArray(), p.remove(), p.remove(), p.remove(), p.current, p.size, p.toArray());
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'A',               'B',
   ▶   'C',               'A',
   ▶   'C',               'B',
   ▶   [ 'B', 'C', 'A' ], 'B',
   ▶   [ 'C', 'A' ],      'C',
   ▶   'A',               null,
   ▶   null,              0,
   ▶   []
   ▶ ]
   ```

42. Один з розв'язків:

   ```js
   class PStack {
     static EMPTY = new PStack(null, 0);
     constructor(node, size) {
       this.node = node;
       this.size = size;
       Object.freeze(this);
     }
     push(value) {
       return new PStack(Object.freeze({ value, next: this.node }), this.size + 1);
     }
     pop() {
       return this.node ? new PStack(this.node.next, this.size - 1) : this;
     }
     peek() {
       return this.node?.value;
     }
   }

   function undoableCounter(initial) {
     let history = PStack.EMPTY.push(initial);
     return {
       get value() {
         return history.peek();
       },
       apply(fn) {
         history = history.push(fn(history.peek()));
         return this;
       },
       undo() {
         if (history.size > 1) history = history.pop();
         return this;
       },
       get history() {
         return history;
       },
     };
   }

   const counter = undoableCounter(0);
   counter.apply((x) => x + 5).apply((x) => x * 2);
   const snapshot = counter.history;
   const log = [counter.value, snapshot.size];
   counter.undo();
   log.push(counter.value);
   counter.apply((x) => x - 1);
   log.push(counter.value, counter.history.node.next === snapshot.node.next, snapshot.peek());
   counter.undo().undo().undo().undo();
   log.push(counter.value, counter.history.size);
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   10,   3,  5, 4,
   ▶   true, 10, 0, 1
   ▶ ]
   ```

43. Один з розв'язків:

   ```js
   class MoveToFrontList {
     head = null;
     constructor(values, moveToFront = true) {
       this.moveToFront = moveToFront;
       for (let i = values.length - 1; i >= 0; i--) this.head = { value: values[i], next: this.head };
     }

     access(value) {
       let prev = null;
       let steps = 1;
       for (let n = this.head; n; prev = n, n = n.next, steps++) {
         if (n.value !== value) continue;
         if (this.moveToFront && prev) {
           prev.next = n.next;
           n.next = this.head;
           this.head = n;
         }
         return steps;
       }
       return -1;
     }

     toArray() {
       const out = [];
       for (let n = this.head; n; n = n.next) out.push(n.value);
       return out;
     }
   }

   const values = Array.from({ length: 20 }, (_, i) => `v${i}`);
   const requests = [];
   for (let i = 0; i < 200; i++) requests.push(i % 10 === 0 ? values[i % 20] : values[19 - (i % 3)]);
   const mtf = new MoveToFrontList(values);
   const plain = new MoveToFrontList(values, false);
   const mtfSteps = requests.reduce((s, r) => s + mtf.access(r), 0);
   const plainSteps = requests.reduce((s, r) => s + plain.access(r), 0);
   console.log(mtfSteps, plainSteps, mtfSteps < plainSteps, mtf.toArray().slice(0, 4), new MoveToFrontList(["a"]).access("z"));
   ```

   Перевірка:

   ```text
   ▶ 713 3540 true [ 'v18', 'v19', 'v17', 'v10' ] -1
   ```

44. Один з розв'язків:

   ```js
   class UnrolledList {
     head = { items: [], next: null };
     length = 0;

     constructor(cap = 8) {
       this.cap = cap;
     }

     #locate(index) {
       let node = this.head;
       while (node.next && index >= node.items.length) {
         index -= node.items.length;
         node = node.next;
       }
       return [node, index];
     }

     insert(index, value) {
       const [node, i] = this.#locate(index);
       node.items.splice(i, 0, value);
       if (node.items.length > this.cap) node.next = { items: node.items.splice(this.cap >> 1), next: node.next };
       this.length++;
     }

     get(index) {
       if (index < 0 || index >= this.length) return undefined;
       const [node, i] = this.#locate(index);
       return node.items[i];
     }

     removeAt(index) {
       if (index < 0 || index >= this.length) return undefined;
       const [node, i] = this.#locate(index);
       const [value] = node.items.splice(i, 1);
       const next = node.next;
       if (next && node.items.length + next.items.length <= this.cap) {
         node.items.push(...next.items);
         node.next = next.next;
       }
       this.length--;
       return value;
     }

     get nodeCount() {
       let k = 0;
       for (let n = this.head; n; n = n.next) k++;
       return k;
     }

     *[Symbol.iterator]() {
       for (let n = this.head; n; n = n.next) yield* n.items;
     }
   }

   let seed = 42;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const ul = new UnrolledList(8);
   const arr = [];
   let ok = true;
   for (let step = 0; step < 3000; step++) {
     if (arr.length && rand(3) === 0) {
       const i = rand(arr.length);
       ok &&= ul.removeAt(i) === arr.splice(i, 1)[0];
     } else {
       const i = rand(arr.length + 1);
       ul.insert(i, step);
       arr.splice(i, 0, step);
     }
   }
   ok &&= JSON.stringify([...ul]) === JSON.stringify(arr) && ul.get(5) === arr[5] && ul.length === arr.length;
   console.log(ok, ul.length, ul.nodeCount < ul.length / 3);
   ```

   Перевірка:

   ```text
   ▶ true 988 true
   ```

45. Один з розв'язків:

   ```js
   const build = (values) => {
     const nodes = values.map((value) => ({ value, prev: null, next: null, child: null }));
     nodes.forEach((n, i) => {
       n.prev = nodes[i - 1] ?? null;
       n.next = nodes[i + 1] ?? null;
     });
     return nodes;
   };

   function flatten(head) {
     const stack = [];
     for (let n = head; n; ) {
       if (n.child) {
         if (n.next) stack.push(n.next);
         n.next = n.child;
         n.child.prev = n;
         n.child = null;
       } else if (!n.next && stack.length) {
         const resume = stack.pop();
         n.next = resume;
         resume.prev = n;
       }
       n = n.next;
     }
     return head;
   }

   const top = build([1, 2, 3, 4]);
   const mid = build([5, 6]);
   const deep = build([7]);
   top[1].child = mid[0];
   mid[0].child = deep[0];
   const head = flatten(top[0]);
   const fwd = [];
   let last = null;
   for (let n = head; n; n = n.next) {
     fwd.push(n.value);
     last = n;
   }
   const back = [];
   for (let n = last; n; n = n.prev) back.push(n.value);
   console.log(fwd, back, top[1].child);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   1, 2, 5, 7,
   ▶   6, 3, 4
   ▶ ] [
   ▶   4, 3, 6, 7,
   ▶   5, 2, 1
   ▶ ] null
   ```

46. Один з розв'язків:

   ```js
   function copyRandomList(head) {
     const copies = new Map();
     for (let n = head; n; n = n.next) copies.set(n, { value: n.value, next: null, random: null });
     for (let n = head; n; n = n.next) {
       const c = copies.get(n);
       c.next = copies.get(n.next) ?? null;
       c.random = copies.get(n.random) ?? null;
     }
     return copies.get(head) ?? null;
   }

   const nodes = ["a", "b", "c"].map((value) => ({ value, next: null, random: null }));
   nodes[0].next = nodes[1];
   nodes[1].next = nodes[2];
   nodes[0].random = nodes[2];
   nodes[1].random = nodes[1];
   const copy = copyRandomList(nodes[0]);
   const originals = new Set(nodes);
   const view = [];
   let independent = true;
   for (let n = copy; n; n = n.next) {
     view.push(`${n.value}->${n.random?.value ?? "null"}`);
     independent &&= !originals.has(n) && !originals.has(n.random);
   }
   console.log(view, independent, copyRandomList(null));
   ```

   Перевірка:

   ```text
   ▶ [ 'a->c', 'b->b', 'c->null' ] true null
   ```

47. Один з розв'язків:

   ```js
   class LRUCache {
     #map = new Map();
     #head = { prev: null, next: null };
     #tail = { prev: null, next: null };

     constructor(capacity) {
       this.capacity = capacity;
       this.#head.next = this.#tail;
       this.#tail.prev = this.#head;
     }

     #unlink(node) {
       node.prev.next = node.next;
       node.next.prev = node.prev;
     }

     #pushFront(node) {
       node.prev = this.#head;
       node.next = this.#head.next;
       this.#head.next.prev = node;
       this.#head.next = node;
     }

     get(key) {
       const node = this.#map.get(key);
       if (!node) return undefined;
       this.#unlink(node);
       this.#pushFront(node);
       return node.value;
     }

     put(key, value) {
       let node = this.#map.get(key);
       if (node) {
         node.value = value;
         this.#unlink(node);
       } else {
         node = { key, value, prev: null, next: null };
         this.#map.set(key, node);
         if (this.#map.size > this.capacity) {
           const lru = this.#tail.prev;
           this.#unlink(lru);
           this.#map.delete(lru.key);
         }
       }
       this.#pushFront(node);
     }

     keys() {
       const out = [];
       for (let n = this.#head.next; n !== this.#tail; n = n.next) out.push(n.key);
       return out;
     }
   }

   const lru = new LRUCache(2);
   lru.put("a", 1);
   lru.put("b", 2);
   const log = [lru.get("a"), lru.keys()];
   lru.put("c", 3);
   log.push(lru.get("b"), lru.keys());
   lru.put("a", 10);
   lru.put("d", 4);
   log.push(lru.get("a"), lru.get("c"), lru.keys());
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   1,
   ▶   [ 'a', 'b' ],
   ▶   undefined,
   ▶   [ 'c', 'a' ],
   ▶   10,
   ▶   undefined,
   ▶   [ 'a', 'd' ]
   ▶ ]
   ```

48. Один з розв'язків:

   ```js
   const cons = (value, next = null) => Object.freeze({ value, next });
   const reverse = (list) => {
     let out = null;
     for (let n = list; n; n = n.next) out = cons(n.value, out);
     return out;
   };

   class PQueue {
     static EMPTY = new PQueue(null, null, 0);
     constructor(front, back, size) {
       this.front = front;
       this.back = back;
       this.size = size;
       Object.freeze(this);
     }
     enqueue(value) {
       return new PQueue(this.front, cons(value, this.back), this.size + 1);
     }
     #normalized() {
       return this.front ? this : new PQueue(reverse(this.back), null, this.size);
     }
     peek() {
       return this.#normalized().front?.value;
     }
     dequeue() {
       const q = this.#normalized();
       if (!q.front) return [undefined, this];
       return [q.front.value, new PQueue(q.front.next, q.back, q.size - 1)];
     }
     toArray() {
       const out = [];
       for (let n = this.front; n; n = n.next) out.push(n.value);
       const back = [];
       for (let n = this.back; n; n = n.next) back.push(n.value);
       return out.concat(back.reverse());
     }
   }

   const q1 = PQueue.EMPTY.enqueue(1).enqueue(2).enqueue(3);
   const [x, q2] = q1.dequeue();
   const q3 = q2.enqueue(4);
   const [y, q4] = q2.dequeue();
   console.log(x, y, q1.toArray(), q2.toArray(), q3.toArray(), q4.toArray(), q1.size, q3.size, PQueue.EMPTY.dequeue()[0]);
   ```

   Перевірка:

   ```text
   ▶ 1 2 [ 1, 2, 3 ] [ 2, 3 ] [ 2, 3, 4 ] [ 3 ] 3 3 undefined
   ```

49. Один з розв'язків:

   ```js
   const make = (values) => {
     const head = { prev: null, next: null };
     const tail = { prev: head, next: null };
     head.next = tail;
     for (const value of values) {
       const node = { value, prev: tail.prev, next: tail };
       tail.prev.next = node;
       tail.prev = node;
     }
     return { head, tail };
   };

   const unlink = (node) => {
     node.prev.next = node.next;
     node.next.prev = node.prev;
   };

   const insertAfter = (prev, node) => {
     node.prev = prev;
     node.next = prev.next;
     prev.next.prev = node;
     prev.next = node;
   };

   function reorderList({ head, tail }) {
     let left = head.next;
     while (left !== tail && left.next !== tail) {
       const last = tail.prev;
       if (last === left.next) break;
       unlink(last);
       insertAfter(left, last);
       left = last.next;
     }
   }

   const show = ({ head, tail }) => {
     const fwd = [];
     for (let n = head.next; n !== tail; n = n.next) fwd.push(n.value);
     const back = [];
     for (let n = tail.prev; n !== head; n = n.prev) back.push(n.value);
     return [fwd.join(""), back.reverse().join("") === fwd.join("")];
   };

   const results = ["12345", "123456", "1", ""].map((str) => {
     const list = make([...str]);
     reorderList(list);
     return show(list);
   });
   console.log(results);
   ```

   Перевірка:

   ```text
   ▶ [ [ '15243', true ], [ '162534', true ], [ '1', true ], [ '', true ] ]
   ```

50. Один з розв'язків:

   ```js
   const N = 20_000;
   let seed = 1;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const order = Array.from({ length: N }, (_, i) => i);
   for (let i = N - 1; i > 0; i--) {
     const j = rand(i + 1);
     [order[i], order[j]] = [order[j], order[i]];
   }
   const toRemove = order.slice(0, N / 2);

   const time = (fn) => {
     const t = performance.now();
     const r = fn();
     return [r, performance.now() - t];
   };

   const [listLeft, tList] = time(() => {
     const head = { prev: null, next: null };
     const tail = { prev: head, next: null };
     head.next = tail;
     const nodes = [];
     for (let i = 0; i < N; i++) {
       const node = { value: i, prev: tail.prev, next: tail };
       tail.prev.next = node;
       tail.prev = node;
       nodes.push(node);
     }
     for (const i of toRemove) {
       const n = nodes[i];
       n.prev.next = n.next;
       n.next.prev = n.prev;
     }
     const out = [];
     for (let n = head.next; n !== tail; n = n.next) out.push(n.value);
     return out;
   });

   const [arrLeft, tArr] = time(() => {
     const arr = Array.from({ length: N }, (_, i) => i);
     for (const v of toRemove) arr.splice(arr.indexOf(v), 1);
     return arr;
   });

   console.log(JSON.stringify(listLeft) === JSON.stringify(arrLeft), listLeft.length, tList < tArr);
   ```

   Перевірка:

   ```text
   ▶ true 10000 true
   ```

51. Вузол пам'ятає сусідів на мить свого вилучення. Повернувши перший раніше за другий, ми причепимо його до вузла, якого ще немає в списку, і зв'язки розійдуться.

52. `▶ [ 1, 2, 3, 5, 8 ]`

   Числа Фібоначчі: або одна вертикальна кісточка й решта `n − 1`, або дві горизонтальні й решта `n − 2`.

53. `▶ c a`

54. `▶ [ 1, 2, 4, 8, 16 ] 1024 true`

55. `▶ abcd dcba`

   Місця нумеруємо з 1, а 0 означає «нікуди». `(ліво ^ право) ^ ліво = право`, тож одного числа досить для обох напрямків. Видалити вузол, не знаючи сусіда, вже не можна.

56. Скасування потребує лише голови: `push` і `pop` ділять хвіст. Журнал дописують у кінець, а це копіює весь список.
