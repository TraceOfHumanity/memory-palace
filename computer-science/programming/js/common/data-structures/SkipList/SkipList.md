# Список із пропусками (skip list)

**Список із пропусками** (Вільям Пу, 1990) — впорядкована структура з пошуком, вставкою й видаленням за O(log n) **в середньому**, побудована не на дереві, а на кількох рівнях зв'язних списків. Нижній рівень — звичайний відсортований зв'язний список з усіма елементами. Кожен вищий рівень — «експрес-лінія», що містить приблизно половину вузлів рівня нижче, вибраних **випадково** (підкиданням монетки). Пошук іде верхньою лінією, доки наступний вузол не перестрибне ціль, потім спускається на рівень нижче — як пересадка з експреса на приміський потяг. Баланс забезпечує не складна логіка обертань, а теорія ймовірностей, тож код у рази простіший за червоно-чорне дерево. Skip list лежить в основі відсортованих множин Redis (`ZSET`), MemTable у LevelDB і RocksDB, `ConcurrentSkipListMap` у Java, індексів у MemSQL — особливо там, де важлива **конкурентність**: зміни локальні й не перебудовують структуру.

Пов'язані нотатки: [LinkedList.md](../LinkedList/LinkedList.md), [BinaryTree.md](../BinaryTree/BinaryTree.md), [BinaryTree-RedBlack.md](../BinaryTree/BinaryTree-RedBlack.md), [B-Tree.md](../B-Tree/B-Tree.md), [HashTable.md](../HashTable/HashTable.md), [BloomFilter.md](../BloomFilter/BloomFilter.md), [binary-search.md](../../../../../algorithms/searching/binary-search.md).

## 1. Ідея

```text
рівень 3: head ─────────────────────────────▶ 50 ──────────────────▶ nil
рівень 2: head ─────────▶ 20 ───────────────▶ 50 ──────────────────▶ nil
рівень 1: head ─▶ 10 ───▶ 20 ───────▶ 40 ───▶ 50 ───────▶ 70 ──────▶ nil
рівень 0: head ─▶ 10 ─▶ 15 ─▶ 20 ─▶ 30 ─▶ 40 ─▶ 50 ─▶ 60 ─▶ 70 ─▶ 80 ─▶ nil
```

Пошук 60: на рівні 3 від `head` до 50 (наступний — nil), спуск; рівень 2 — від 50 далі нікуди, спуск; рівень 1 — 70 > 60, спуск; рівень 0 — 60. Замість 6 кроків по нижньому списку — кілька стрибків.

Якби рівні будувалися **детерміновано** (кожен другий вузол на рівні 1, кожен четвертий на рівні 2…), пошук був би точним бінарним пошуком — але вставка в середину зламала б усю схему. Тому висоту нового вузла обирають **випадково**: з імовірністю `p` (зазвичай 1/2 або 1/4) вузол піднімається ще на рівень. Тоді в середньому:

- на рівні `i` — `n · p^i` вузлів, рівнів `log_{1/p} n`;
- очікувана кількість кроків пошуку — `log_{1/p} n / p`, тобто O(log n);
- середня кількість посилань на вузол — `1 / (1 − p)`: 2 для `p = 1/2`, 1.33 для `p = 1/4`.

## 2. Реалізація

Для відтворюваних прикладів генератор випадкових чисел передається в конструктор.

```js
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

class SkipList {
  static MAX_LEVEL = 16;
  #head = { key: -Infinity, value: undefined, next: new Array(SkipList.MAX_LEVEL).fill(null) };
  #level = 1;
  #size = 0;

  constructor({ p = 0.5, random = Math.random, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0) } = {}) {
    this.p = p;
    this.random = random;
    this.compare = compare;
    this.steps = 0;
  }

  #randomLevel() {
    let lvl = 1;
    while (lvl < SkipList.MAX_LEVEL && this.random() < this.p) lvl++;
    return lvl;
  }

  #findPredecessors(key) {
    const update = new Array(SkipList.MAX_LEVEL).fill(this.#head);
    let x = this.#head;
    for (let i = this.#level - 1; i >= 0; i--) {
      while (x.next[i] && this.compare(x.next[i].key, key) < 0) {
        x = x.next[i];
        this.steps++;
      }
      update[i] = x;
    }
    return update;
  }

  get(key) {
    const x = this.#findPredecessors(key)[0].next[0];
    return x && this.compare(x.key, key) === 0 ? x.value : undefined;
  }

  has(key) {
    const x = this.#findPredecessors(key)[0].next[0];
    return !!x && this.compare(x.key, key) === 0;
  }

  set(key, value = key) {
    const update = this.#findPredecessors(key);
    const found = update[0].next[0];
    if (found && this.compare(found.key, key) === 0) {
      found.value = value;
      return this;
    }
    const lvl = this.#randomLevel();
    if (lvl > this.#level) this.#level = lvl;
    const node = { key, value, next: new Array(lvl).fill(null) };
    for (let i = 0; i < lvl; i++) {
      node.next[i] = update[i].next[i];
      update[i].next[i] = node;
    }
    this.#size++;
    return this;
  }

  delete(key) {
    const update = this.#findPredecessors(key);
    const x = update[0].next[0];
    if (!x || this.compare(x.key, key) !== 0) return false;
    for (let i = 0; i < x.next.length; i++) update[i].next[i] = x.next[i];
    while (this.#level > 1 && !this.#head.next[this.#level - 1]) this.#level--;
    this.#size--;
    return true;
  }

  *range(lo, hi) {
    let x = this.#findPredecessors(lo)[0].next[0];
    while (x && this.compare(x.key, hi) <= 0) {
      yield [x.key, x.value];
      x = x.next[0];
    }
  }

  *[Symbol.iterator]() {
    for (let x = this.#head.next[0]; x; x = x.next[0]) yield x.key;
  }

  get size() {
    return this.#size;
  }

  get level() {
    return this.#level;
  }

  first() {
    return this.#head.next[0]?.key;
  }

  levels() {
    const out = [];
    for (let i = this.#level - 1; i >= 0; i--) {
      const keys = [];
      for (let x = this.#head.next[i]; x; x = x.next[i]) keys.push(x.key);
      out.push(`L${i}: ${keys.join(" ")}`);
    }
    return out;
  }

  heights() {
    const out = {};
    for (let x = this.#head.next[0]; x; x = x.next[0]) out[x.key] = x.next.length;
    return out;
  }
}
const sl = (keys, seed = 1, p = 0.5) => {
  const s = new SkipList({ p, random: rng(seed) });
  for (const k of keys) s.set(k);
  return s;
};
```

Масив `update` — це «останній вузол перед ключем» на кожному рівні: саме в цих місцях треба вставити або вирізати посилання. Вставка й видалення змінюють лише `висота вузла` посилань — локально, без перебудови решти структури.

```js
const s = sl([30, 10, 50, 20, 40, 70, 60, 80, 15], 7);
console.log(s.levels(), [...s], s.size, s.level);
console.log(s.has(40), s.has(45), s.get(70), s.heights());
```

```text
▶ [ 'L2: 10', 'L1: 10 20 30', 'L0: 10 15 20 30 40 50 60 70 80' ] [
▶   10, 15, 20, 30, 40,
▶   50, 60, 70, 80
▶ ] 9 3
▶ true false 70 {
▶   '10': 3,
▶   '15': 1,
▶   '20': 2,
▶   '30': 2,
▶   '40': 1,
▶   '50': 1,
▶   '60': 1,
▶   '70': 1,
▶   '80': 1
▶ }
```

```js
const s = sl([30, 10, 50, 20, 40, 70, 60, 80, 15], 7);
s.delete(20);
s.delete(80);
s.set(50, "fifty");
console.log(s.levels(), s.get(50), s.delete(999), [...s.range(15, 60)].map(([k]) => k));
```

```text
▶ [ 'L2: 10', 'L1: 10 30', 'L0: 10 15 30 40 50 60 70' ] fifty false [ 15, 30, 40, 50, 60 ]
```

## 3. Чому O(log n) — і чому лише в середньому

Розглянемо шлях пошуку **у зворотному напрямку** — від знайденого вузла назад угору й ліворуч. На кожному кроці ми або піднімаємося на рівень (з імовірністю `p` поточний вузол має вищий рівень), або йдемо ліворуч (з імовірністю `1 − p`). Щоб піднятися на `L = log_{1/p} n` рівнів, у середньому потрібно `L / p` кроків. Отже, очікувана довжина пошуку — `O(log n / p)`.

Гарантії найгіршого випадку немає: теоретично всі вузли можуть отримати висоту 1, і список виродиться в звичайний. Але ймовірність того, що пошук буде помітно довшим за середній, спадає експоненційно, і на практиці skip list стабільний. Важливо, що випадковість іде від **генератора**, а не від даних: жоден порядок вставки (навіть відсортований) не зробить список поганим, на відміну від простого BST.

```js
const n = 10000;
const keys = Array.from({ length: n }, (_, i) => i);
const s = sl(keys, 42);
s.steps = 0;
for (let i = 0; i < 1000; i++) s.has((i * 7919) % n);
const avgSteps = s.steps / 1000;
const counts = Object.values(s.heights()).reduce((acc, h) => ((acc[h] = (acc[h] ?? 0) + 1), acc), {});
console.log(s.level, avgSteps < 2 * Math.log2(n), Object.entries(counts).slice(0, 5));
```

```text
▶ 15 true [
▶   [ '1', 4988 ],
▶   [ '2', 2520 ],
▶   [ '3', 1217 ],
▶   [ '4', 642 ],
▶   [ '5', 287 ]
▶ ]
```

## 4. Варіанти й застосування

**Індексований skip list.** Якщо в кожному посиланні зберігати **ширину** — скільки вузлів нижнього рівня воно перестрибує, — то пошук k-го елемента і ранг ключа працюють за O(log n), як у дереві з розмірами піддерев. Саме так Redis реалізує `ZRANK` і `ZRANGE` за позиціями.

**Redis `ZSET`.** Відсортована множина — хеш-таблиця (член → бал) плюс skip list за `(бал, член)`. Хеш дає `ZSCORE` за O(1), skip list — діапазони за балами (`ZRANGEBYSCORE`), ранги й таблиці лідерів. Redis використовує `p = 1/4` і максимум 32 рівні.

**LSM-дерева (LevelDB, RocksDB, Cassandra).** Нові записи спершу йдуть у MemTable — skip list у пам'яті; коли він заповнюється, його вміст уже відсортований і скидається на диск послідовно.

**Конкурентність.** Вставка змінює кілька сусідніх посилань знизу вгору; нижній рівень — «джерело істини», верхні — лише прискорення. Тому існують lock-free skip lists на атомарних операціях `compare-and-swap` (Java `ConcurrentSkipListMap`), тоді як lock-free збалансовані дерева значно складніші через обертання, що зачіпають багато вузлів.

| | Skip list | Червоно-чорне дерево | B-дерево |
|---|---|---|---|
| пошук, вставка, видалення | O(log n) очікувано | O(log n) гарантовано | O(log n) гарантовано |
| складність коду | низька | висока | середня |
| пам'ять на елемент | ~1.33–2 посилання | 2 посилання + колір + батько | масиви, мало посилань |
| діапазони, наступник | прохід нижнім рівнем | обхід з поверненнями | B+: прохід листами |
| конкурентність | lock-free реалізації | складно | блокування сторінок |
| локальність кешу | погана | погана | добра |

## 5. Складність

| Операція | Очікувано | Найгірше |
|---|---|---|
| пошук, `has`, `get` | O(log n) | O(n) |
| вставка, видалення | O(log n) | O(n) |
| мінімум | O(1) | O(1) |
| діапазон з k елементів | O(log n + k) | O(n) |
| обхід у порядку | O(n) | O(n) |
| пам'ять | O(n) — `n / (1 − p)` посилань | O(n · MAX_LEVEL) |

## 6. Виміряймо: чи справді логарифм

Обіцянка «O(log n) в середньому» перевіряється лічильником кроків. Порівняємо з теорією — близько `log₂ n / p` кроків униз і праворуч:

```js
const createList = (p, random) => {
  const head = { key: -Infinity, next: [] };
  const list = { height: 1, steps: 0, links: 0 };
  list.insert = (key) => {
    let height = 1;
    while (random() < p && height < 32) height++;
    const node = { key, next: new Array(height).fill(null) };
    list.links += height;
    let at = head;
    for (let level = Math.max(list.height, height) - 1; level >= 0; level--) {
      while (at.next[level] && at.next[level].key < key) at = at.next[level];
      if (level < height) {
        node.next[level] = at.next[level] ?? null;
        at.next[level] = node;
      }
    }
    list.height = Math.max(list.height, height);
  };
  list.has = (key) => {
    let at = head;
    for (let level = list.height - 1; level >= 0; level--) {
      list.steps++;
      while (at.next[level] && at.next[level].key < key) {
        at = at.next[level];
        list.steps++;
      }
    }
    return at.next[0]?.key === key;
  };
  return list;
};
const createRandom = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
for (const n of [1000, 10_000, 100_000]) {
  const row = [n];
  for (const p of [1 / 2, 1 / 4]) {
    const list = createList(p, createRandom(7));
    for (let i = 0; i < n; i++) list.insert((i * 7919) % n);
    let found = 0;
    for (let i = 0; i < 1000; i++) found += list.has((i * 31) % n);
    const theory = Math.log(n) / Math.log(1 / p) / p;
    row.push(`p=${p}: ${(list.links / n).toFixed(1)} links, steps/theory ${(list.steps / 1000 / theory).toFixed(1)}, ${found === 1000}`);
  }
  console.log(row.join(" | "));
}
```

```text
▶ 1000 | p=0.5: 2.1 links, steps/theory 1.0, true | p=0.25: 1.4 links, steps/theory 0.9, true
▶ 10000 | p=0.5: 2.0 links, steps/theory 1.0, true | p=0.25: 1.3 links, steps/theory 1.0, true
▶ 100000 | p=0.5: 2.0 links, steps/theory 0.9, true | p=0.25: 1.3 links, steps/theory 0.9, true
```

Кількість кроків росте разом із логарифмом: відношення до теорії лишається близьким до одиниці, хоч `n` збільшилося в сто разів. А `p = 1/4` заощаджує третину посилань майже без втрати швидкості: `log₄ n · 4 = log₂ n · 2` — ті самі кроки. Тому Redis обрав саме чверть.

## 7. Той самий жереб у дереві: декартове дерево

Випадкова висота — не єдиний спосіб уникнути правил балансування. Дамо кожному ключеві **випадковий пріоритет** і вимагатимемо двох порядків відразу: за ключами — дерево пошуку, за пріоритетами — купа. Форма такого дерева **єдина** й така сама, як у звичайного дерева з випадковим порядком вставок:

```js
let seed = 17;
const random = () => (seed = (seed * 48271) % 2147483647);
const split = (node, key) => {
  if (!node) return [null, null];
  if (node.key < key) {
    const [left, right] = split(node.right, key);
    return [{ ...node, right: left }, right];
  }
  const [left, right] = split(node.left, key);
  return [left, { ...node, left: right }];
};
const merge = (a, b) => {
  if (!a || !b) return a ?? b;
  return a.priority > b.priority ? { ...a, right: merge(a.right, b) } : { ...b, left: merge(a, b.left) };
};
const insert = (root, key) => {
  const [left, right] = split(root, key);
  return merge(merge(left, { key, priority: random(), left: null, right: null }), right);
};
const removeRange = (root, from, to) => {
  const [left, rest] = split(root, from);
  return merge(left, split(rest, to)[1]);
};
const height = (node) => (node ? 1 + Math.max(height(node.left), height(node.right)) : 0);
const keys = (node) => (node ? [...keys(node.left), node.key, ...keys(node.right)] : []);

let root = null;
for (let i = 0; i < 4096; i++) root = insert(root, i);
console.log("height below 40:", height(root) < 40);
const smaller = removeRange(root, 5, 4090);
console.log(keys(smaller).join(" "), keys(root).length);
```

```text
▶ height below 40: true
▶ 0 1 2 3 4 4090 4091 4092 4093 4094 4095 4096
```

Ключі йшли **за зростанням** — найгірший випадок для простого дерева, — а висота лишилася логарифмічною. Усе виведено з двох дій: `split` (розрізати за ключем) і `merge` (склеїти). Видалення цілого діапазону — два розрізи й одна склейка, O(log n), хоч скільки там ключів. А копіювання вузлів замість зміни зберегло й стару версію.

## 8. Для чого це базам: журнал зі злиттям

LevelDB, RocksDB, Cassandra швидко пишуть, бо **ніколи не міняють старого**. Запис іде в упорядковану структуру в пам'яті (там skip list), повна — скидається у незмінний відсортований файл, а файли час від часу зливають:

```js
const DELETED = Symbol("deleted");
class LsmStore {
  #memory = new Map();
  #tables = [];
  reads = 0;
  constructor(limit) {
    this.limit = limit;
  }
  set(key, value) {
    this.#memory.set(key, value);
    if (this.#memory.size === this.limit) {
      this.#tables.unshift([...this.#memory].sort(([a], [b]) => (a < b ? -1 : 1)));
      this.#memory = new Map();
    }
  }
  delete(key) {
    this.set(key, DELETED);
  }
  get(key) {
    this.reads = 0;
    const visible = (value) => (value === DELETED ? undefined : value);
    if (this.#memory.has(key)) return visible(this.#memory.get(key));
    for (const table of this.#tables) {
      this.reads++;
      let low = 0;
      let high = table.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (table[middle][0] < key) low = middle + 1;
        else high = middle;
      }
      if (table[low]?.[0] === key) return visible(table[low][1]);
    }
    return undefined;
  }
  compact() {
    const merged = [];
    const cursors = this.#tables.map(() => 0);
    while (true) {
      let winner = -1;
      this.#tables.forEach((table, i) => {
        if (cursors[i] < table.length && (winner === -1 || table[cursors[i]][0] < this.#tables[winner][cursors[winner]][0])) winner = i;
      });
      if (winner === -1) break;
      const [key, value] = this.#tables[winner][cursors[winner]];
      this.#tables.forEach((table, i) => {
        if (table[cursors[i]]?.[0] === key) cursors[i]++;
      });
      if (value !== DELETED) merged.push([key, value]);
    }
    this.#tables = [merged];
  }
  get shape() {
    return `${this.#memory.size} in memory, tables ${this.#tables.map((t) => t.length).join("+")}`;
  }
}
const store = new LsmStore(3);
for (const [key, value] of [["b", 1], ["a", 1], ["c", 1], ["a", 2], ["d", 1], ["e", 1]]) store.set(key, value);
store.delete("b");
store.set("f", 1);
console.log(store.shape, "|", store.get("a"), store.reads, "|", store.get("b"), store.reads, "|", store.get("zzz"), store.reads);
store.set("g", 1);
console.log(store.shape);
store.compact();
console.log(store.shape, "|", store.get("a"), store.get("b"), store.reads);
```

```text
▶ 2 in memory, tables 3+3 | 2 1 | undefined 0 | undefined 2
▶ 0 in memory, tables 3+3+3
▶ 0 in memory, tables 6 | 2 undefined 1
```

- Видалення — теж **запис**: надгробок ховає старі значення глибше.
- Новіша таблиця завжди попереду, тож перше знайдене — правильне.
- Відсутній ключ змушує зазирнути в **кожну** таблицю. Тому біля кожної кладуть фільтр Блума ([BloomFilter.md](../BloomFilter/BloomFilter.md)).
- Злиття прибирає старе. Це плата, відкладена на потім: дешевий запис, дорожче читання.

## Кілька способів зрозуміти

**1. Як експрес-лінії метро.** Нижній рівень — потяг, що зупиняється на кожній станції; верхні — експреси з рідшими зупинками. Їдеш найшвидшим експресом, доки він не проскочить ціль, пересаджуєшся на повільніший. Кількість пересадок — кількість рівнів, кількість перегонів на кожному — у середньому стала.

**2. Як рандомізоване дерево.** Якщо подивитися на skip list збоку, вузли верхніх рівнів — «корені», що ділять діапазон на частини, а нижні — їхні «піддерева». Це майже ідеальне дерево пошуку, але форма визначається монеткою, а не порядком вставки. Той самий принцип — у декартовому дереві (treap) з випадковими пріоритетами.

**3. Як бінарний пошук у зв'язному списку.** Зв'язний список не підтримує бінарний пошук, бо немає доступу за індексом. Skip list додає «посилання на середину», «на чверть» і так далі — але не точні, а випадкові, щоб їх не довелося перераховувати при кожній вставці.

**4. Як компроміс «простота за гарантію».** Збалансовані дерева гарантують O(log n), але платять складним кодом. Skip list відмовляється від гарантії найгіршого випадку на користь очікуваної оцінки з експоненційно малою ймовірністю відхилень — і отримує код на кілька десятків рядків і природну конкурентність.

### Ключовий приклад: таблиця рекордів — трьома способами

Потрібно оновити бал гравця й показати трійку найкращих.

```js
const events = [["ann", 50], ["bob", 70], ["cat", 60], ["ann", 90], ["dan", 65], ["bob", 10]];

const scores = new Map();
for (const [name, score] of events) scores.set(name, score);
const bySort = [...scores].sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log("sort on read: ", bySort.map(([name]) => name).join(" "));

const board = [];
for (const [name, score] of events) {
  const old = board.findIndex((row) => row.name === name);
  if (old !== -1) board.splice(old, 1);
  let low = 0;
  let high = board.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (board[middle].score > score) low = middle + 1;
    else high = middle;
  }
  board.splice(low, 0, { name, score });
}
console.log("sorted array: ", board.slice(0, 3).map((row) => row.name).join(" "));

const head = { next: Array(8).fill(null) };
const nodes = new Map();
let seed = 5;
const before = (a, score, name) => a.score > score || (a.score === score && a.name < name);
const path = (score, name) => {
  const found = [];
  let at = head;
  for (let level = 7; level >= 0; level--) {
    while (at.next[level] && before(at.next[level], score, name)) at = at.next[level];
    found[level] = at;
  }
  return found;
};
for (const [name, score] of events) {
  const old = nodes.get(name);
  if (old) path(old.score, name).forEach((at, level) => at.next[level] === old && (at.next[level] = old.next[level]));
  let height = 1;
  while ((seed = (seed * 48271) % 2147483647) % 2 && height < 8) height++;
  const node = { name, score, next: [] };
  path(score, name).slice(0, height).forEach((at, level) => {
    node.next[level] = at.next[level];
    at.next[level] = node;
  });
  nodes.set(name, node);
}
const top = [];
for (let node = head.next[0]; node && top.length < 3; node = node.next[0]) top.push(node.name);
console.log("map+skip list:", top.join(" "));
```

```text
▶ sort on read:  ann dan cat
▶ sorted array:  ann dan cat
▶ map+skip list: ann dan cat
```

- **Сортувати під час читання** ✓ — якщо читають рідко або гравців сотні.
- **Впорядкований масив** ✓ — до десятків тисяч: зсув у пам'яті швидкий.
- **`Map` + skip list** ✓ — O(log n) на все; так зроблено `ZSET` у Redis.

**Урок:** одна структура рідко вміє й «знайти за іменем», і «перелічити за балом». Дві разом — звичне рішення, а ціна — оновлювати обидві **завжди разом**.

### Передбачте

1. Усі вузли випадково отримали висоту 1. Що це за структура? 2. Вставляємо той самий набір ключів у різному порядку. Чи зміниться **очікувана** форма? 3. Який найменший ключ і де він лежить?

*Міркування:* 1 — звичайний список, пошук O(n). 2 — ні: форму визначає жереб, а не порядок. 3 — `head.next[0]`, за O(1).

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| детерміновані рівні (кожен другий) | вставки ламають структуру, треба перебудовувати | випадкова висота при вставці |
| не обмежити максимальний рівень | рідкісні «хмарочоси», зайва пам'ять у `head` | `MAX_LEVEL ≈ log_{1/p} n_max` |
| поганий генератор (той самий seed для всіх) | однакові висоти, вироджений список | якісне джерело випадковості |
| не запам'ятати попередників на кожному рівні | вставка оновлює лише нижній рівень | масив `update` під час спуску |
| не зменшувати поточний рівень після видалення | порожні верхні рівні, зайві кроки | зменшувати, поки `head.next[level − 1]` порожнє |
| дублікати ключів без політики | дубль або в різних місцях, або оновлення | оновлювати значення або дозволяти явно |
| порівнювати рядки-числа через `<` | `"10" < "9"` | компаратор |
| очікувати гарантій найгіршого випадку | рідкісні повільні операції | для жорстких гарантій — збалансоване дерево |

## Шпаргалка

```js
вузол: { key, value, next: [рівень0, рівень1, …] }; head має MAX_LEVEL посилань
висота: lvl = 1; while (random() < p && lvl < MAX) lvl++
пошук: x = head; for i = level−1..0: while (x.next[i].key < key) x = x.next[i]; update[i] = x
вставка: node.next[i] = update[i].next[i]; update[i].next[i] = node для i < lvl
видалення: update[i].next[i] = x.next[i] для i < висоти x; зменшити level
очікування: рівнів log_{1/p} n, кроків log n / p, посилань n / (1 − p)
Redis ZSET = хеш + skip list; LevelDB MemTable = skip list
```

## Задачі для закріплення

У задачах доступні `rng(seed)` (детермінований генератор у `[0, 1)`), `SkipList` (опції `p`, `random`, `compare`; методи `set`, `get`, `has`, `delete`, `range(lo, hi)`, ітератор ключів, `size`, `level`, `first()`, `levels()` — рядки від верхнього рівня, `heights()` — висота кожного вузла, лічильник `steps`), `sl(keys, seed = 1, p = 0.5)` і `range(n, start)`.

### Рівень 1. Будова

**1.** Що виведе код?

```js
const s = sl([5, 1, 3], 3);
console.log([...s], s.size, s.first(), s.levels());
```

**2.** Що виведе код?

```js
const r = rng(1);
const a = [r(), r(), r()].map((x) => x.toFixed(4));
const r2 = rng(1);
console.log(a, r2().toFixed(4) === a[0]);
```

**3.** Що виведе код?

```js
const a = sl(range(8), 5);
const b = sl(range(8), 5);
const c = sl(range(8), 6);
console.log(JSON.stringify(a.heights()) === JSON.stringify(b.heights()), JSON.stringify(a.heights()) === JSON.stringify(c.heights()), a.heights());
```

**4.** Що виведе код?

```js
const s = sl(range(10), 11);
const lines = s.levels();
console.log(lines);
const sizes = lines.map((l) => l.split(" ").length - 1);
console.log(sizes, sizes.every((v, i) => i === 0 || sizes[i - 1] <= v));
```

**5.** Що виведе код?

```js
const s = new SkipList({ p: 0, random: rng(1) });
for (const k of range(6)) s.set(k);
console.log(s.level, s.levels(), Object.values(s.heights()));
```

**6.** Що виведе код?

```js
const s = new SkipList({ p: 1, random: rng(1) });
s.set("a");
s.set("b");
console.log(s.level, s.heights(), SkipList.MAX_LEVEL);
```

**7.** Що виведе код?

```js
const s = sl(range(20000), 3);
const heights = Object.values(s.heights());
const atLeast = (h) => heights.filter((x) => x >= h).length;
const ratios = [2, 3, 4].map((h) => (atLeast(h) / atLeast(h - 1)).toFixed(1));
const avgLinks = heights.reduce((a, b) => a + b, 0) / heights.length;
console.log(ratios, avgLinks.toFixed(1), s.level >= 12 && s.level <= 16);
```

**8.** Що виведе код?

```js
const s = sl(range(20000), 3, 0.25);
const heights = Object.values(s.heights());
const avgLinks = heights.reduce((a, b) => a + b, 0) / heights.length;
console.log(avgLinks.toFixed(2), (1 / (1 - 0.25)).toFixed(2), s.level <= 10);
```

**9.** Що виведе код?

```js
const s = sl(range(16), 2);
const top = s.levels()[0];
const bottom = s.levels().at(-1);
console.log(top.startsWith(`L${s.level - 1}`), bottom.split(" ").length - 1, s.size);
```

**10.** Що виведе код?

```js
const s = sl([], 1);
console.log(s.size, s.level, [...s], s.first(), s.levels(), s.has(1), s.delete(1));
```

### Рівень 2. Пошук, вставка, видалення

**11.** Що виведе код?

```js
const s = sl([10, 20, 30, 40, 50], 9);
console.log(s.has(30), s.has(35), s.get(50), s.get(55), s.has(-Infinity));
```

**12.** Що виведе код?

```js
const s = sl([3, 1, 2], 2);
s.set(2, "two");
s.set(4, "four");
console.log([...s], s.size, s.get(2), s.get(4), s.get(1));
```

**13.** Що виведе код?

```js
const s = sl(range(5, 1), 4);
console.log(s.delete(3), s.delete(3), [...s], s.size, s.delete(1), s.first());
```

**14.** Що виведе код?

```js
const s = sl(range(50), 8);
const top = s.level;
for (const k of range(50)) s.delete(k);
console.log(top > 1, s.level, s.size, [...s], s.first(), s.levels());
```

**15.** Що виведе код?

```js
const s = sl(range(1000), 13);
s.steps = 0;
s.has(999);
const fast = s.steps;
let linear = 0;
for (const k of s) {
  if (k === 999) break;
  linear++;
}
console.log(fast < 40, linear);
```

**16.** Що виведе код?

```js
const s = sl([], 1);
const results = [];
for (const k of [5, 3, 8, 3, 5, 1]) {
  const before = s.size;
  s.set(k);
  results.push(s.size - before);
}
console.log(results, [...s]);
```

**17.** Що виведе код?

```js
const s = sl(range(100), 21);
for (let k = 0; k < 100; k += 2) s.delete(k);
const keys = [...s];
console.log(keys.length, keys.slice(0, 5), s.has(50), s.has(51));
```

**18.** Що виведе код?

```js
const s = sl([], 17);
let ok = true;
const ref = new Set();
const r = rng(99);
for (let i = 0; i < 5000; i++) {
  const k = Math.floor(r() * 500);
  if (r() < 0.5) {
    s.set(k);
    ref.add(k);
  } else ok &&= s.delete(k) === ref.delete(k);
}
console.log(ok, s.size === ref.size, JSON.stringify([...s]) === JSON.stringify([...ref].sort((a, b) => a - b)));
```

**19.** Що виведе код?

```js
const words = new SkipList({ random: rng(4), compare: (a, b) => a.localeCompare(b, "en", { sensitivity: "base" }) });
for (const w of ["banana", "Apple", "cherry", "apple", "Banana"]) words.set(w, w.length);
console.log([...words], words.size, words.get("BANANA"));
```

**20.** Що виведе код?

```js
const plain = sl(["10", "9", "100", "2"], 1);
const numeric = new SkipList({ random: rng(1), compare: (a, b) => Number(a) - Number(b) });
for (const k of ["10", "9", "100", "2"]) numeric.set(k);
console.log([...plain], [...numeric]);
```

**21.** Що виведе код?

```js
const s = sl([10, 20, 30], 3);
s.steps = 0;
s.has(5);
const before = s.steps;
s.steps = 0;
s.has(30);
console.log(before, s.steps >= before);
```

**22.** Що виведе код?

```js
const s = sl(range(5), 1);
for (const k of [4, 3, 2, 1, 0]) s.delete(k);
s.set("x");
console.log([...s], s.size, s.level >= 1);
```

**23.** Що виведе код?

```js
const s = sl([], 9);
const log = [];
for (const k of [3, 1, 2]) {
  s.set(k);
  log.push([...s].join(""));
}
console.log(log);
```

### Рівень 3. Діапазони й порядок

**24.** Що виведе код?

```js
const s = sl([5, 15, 25, 35, 45, 55], 6);
console.log([...s.range(10, 40)].map(([k]) => k), [...s.range(0, 5)].map(([k]) => k), [...s.range(46, 54)], [...s.range(50, 10)]);
```

**25.** Що виведе код?

```js
const s = sl([], 2);
const scores = { alice: 120, bob: 95, carol: 150, dave: 95, eve: 80 };
for (const [name, score] of Object.entries(scores)) s.set(`${String(score).padStart(5, "0")}:${name}`, name);
const top3 = [...s].reverse().slice(0, 3).map((k) => s.get(k));
const between = [...s.range("00090", "00130")].map(([, v]) => v);
console.log(top3, between);
```

**26.** Що виведе код?

```js
const s = sl(range(10, 1), 5);
const floor = (key) => {
  let best;
  for (const [k] of s.range(-Infinity, key)) best = k;
  return best;
};
const ceil = (key) => s.range(key, Infinity).next().value?.[0];
console.log(floor(5.5), ceil(5.5), floor(0), ceil(11), floor(10), ceil(1));
```

**27.** Що виведе код?

```js
const s = sl(range(10), 3);
const it = s[Symbol.iterator]();
const a = it.next().value;
const b = it.next().value;
s.delete(2);
s.set(1.5);
console.log(a, b, it.next().value, it.next().value);
```

**28.** Що виведе код?

```js
const s = sl([], 8);
const events = [["10:30", "standup"], ["09:00", "email"], ["14:00", "review"], ["11:15", "lunch"], ["09:45", "focus"]];
for (const [time, name] of events) s.set(time, name);
const morning = [...s.range("00:00", "11:59")].map(([t, n]) => `${t} ${n}`);
console.log(morning, s.first(), s.get("14:00"));
```

**29.** Що виведе код?

```js
const timestamps = sl([], 5);
for (const t of [100, 105, 110, 180, 185, 300, 305, 306]) timestamps.set(t);
const windowCount = (now, width) => [...timestamps.range(now - width, now)].length;
console.log(windowCount(110, 10), windowCount(190, 60), windowCount(306, 6), windowCount(500, 100));
```

**30.** Що виведе код?

```js
const s = sl(range(100), 4);
const sum = [...s.range(10, 19)].reduce((acc, [k]) => acc + k, 0);
const count = [...s.range(90, 1000)].length;
console.log(sum, count);
```

**31.** Що виведе код?

```js
const s = sl([1, 3, 5, 7, 9], 2);
const gen = s.range(2, 8);
console.log(gen.next().value, [...gen].map(([k]) => k), gen.next().done);
```

### Рівень 4. Нюанси

**32.** Що виведе код?

```js
const s = new SkipList({ random: () => 0.99 });
for (const k of range(1000)) s.set(k);
s.steps = 0;
s.has(999);
console.log(s.level, s.steps);
```

**33.** Що виведе код?

```js
const sorted = sl(range(5000), 31);
const r = rng(5);
const shuffledKeys = range(5000).sort(() => r() - 0.5);
const shuffled = sl(shuffledKeys, 31);
sorted.steps = 0;
shuffled.steps = 0;
for (let i = 0; i < 500; i++) {
  sorted.has(i * 10);
  shuffled.has(i * 10);
}
console.log(sorted.steps / 500 < 30, shuffled.steps / 500 < 30);
```

**34.** Що виведе код?

```js
const s = sl([1, 2, 3], 1);
console.log(s.has(undefined), s.get(null), [...s.range(2, 2)], s.delete(undefined), s.size);
```

**35.** Що виведе код?

```js
const s = sl(range(3), 1);
const heightsBefore = s.heights();
s.set(1, "updated");
console.log(JSON.stringify(s.heights()) === JSON.stringify(heightsBefore), s.get(1), s.size);
```

**36.** Що виведе код?

```js
const s = sl([NaN, 1, 2], 1);
console.log([...s], s.has(NaN), s.size);
```

**37.** Що виведе код?

```js
const counts = [0.5, 0.25].map((p) => {
  const s = sl(range(10000), 7, p);
  s.steps = 0;
  for (let i = 0; i < 1000; i++) s.has((i * 37) % 10000);
  const links = Object.values(s.heights()).reduce((a, b) => a + b, 0);
  return [p, Math.round(s.steps / 1000), links];
});
console.log(counts, counts[1][2] < counts[0][2]);
```

**38.** Що виведе код?

```js
const s = sl([2, 1], 1);
s.set(0, "zero");
console.log(s.first(), s.get(0), [...s].length, Object.keys(s.heights()));
```

**39.** Що виведе код?

```js
const s = new SkipList({ random: rng(3), compare: (a, b) => b - a });
for (const k of [1, 5, 3]) s.set(k);
console.log([...s], [...s.range(5, 2)].map(([k]) => k));
```

**40.** Що виведе код?

```js
const s = sl(range(4), 1);
console.log(Object.keys(s), s instanceof SkipList, typeof s[Symbol.iterator], SkipList.MAX_LEVEL);
```

### Рівень 5. Питання

**41.** Як працює пошук у списку з пропусками і чому він займає O(log n) у середньому?

**42.** Чому висоту вузла обирають випадково, а не детерміновано?

**43.** Що зберігає масив update і навіщо він потрібен при вставці та видаленні?

**44.** Чому Redis і LevelDB використовують skip list, а не збалансоване дерево?

**45.** Як вибір p впливає на список із пропусками?

**46.** Чим skip list гірший за збалансоване дерево або B-дерево?

### Рівень 6. Практика

**47.** Реалізуйте **індексований** skip list: кожне посилання зберігає `span` — скільки вузлів нижнього рівня воно перестрибує. Додайте `rank(key)` (кількість ключів менших за `key`) і `at(index)` (k-й ключ з 0) за очікуваний O(log n) і перевірте проти відсортованого масиву після випадкових вставок (видалення не потрібне).

**48.** Реалізуйте спрощений Redis-подібний `SortedSet`: `Map` член → бал і skip list з ключами `[score, member]` (компаратор спершу за балом, потім за іменем). Методи: `add(member, score)` (оновлення балу переносить члена), `score(member)`, `remove(member)`, `rangeByScore(min, max)`, `top(n)` і `rank(member)`. Перевірте на таблиці лідерів.

**49.** Порівняйте експериментально skip list з `p = 1/2` і `p = 1/4` на 50 000 ключах: середню кількість кроків пошуку, середню кількість посилань на вузол і **розкид** кроків (максимум і 99-й перцентиль) по 5 000 пошуках. Виведіть, які теоретичні оцінки підтвердилися.

**50.** Напишіть `mergeSkipLists(a, b)` — злиття двох skip lists у новий (усі ключі обох, без дублікатів) за O(n + m) очікувано: пройдіть обидва нижні рівні як відсортовані послідовності й будуйте результат, **додаючи вузли в кінець** — для цього тримайте масив «останній вузол на кожному рівні» замість пошуку з голови. Перевірте, що результат відсортований, а кількість кроків пошуку при побудові дорівнює нулю.

### Рівень 7. Глибше

**51.** Імовірність, що вузол матиме висоту щонайменше `h` за `p = 1/2`? Скільки таких серед мільйона для `h = 21`?

```js
console.log(1_000_000 / 2 ** 20);
```

**52.** Чому жереб кидають під час вставки, а не під час пошуку?

**53.** Чи може зловмисник зіпсувати skip list, вибираючи ключі?

**54.** `split` декартового дерева на списку ключів: що ліворуч від 5?

```js
const split = (n, k) => {
  if (!n) return [null, null];
  if (n.k < k) {
    const [a, b] = split(n.r, k);
    return [{ ...n, r: a }, b];
  }
  const [a, b] = split(n.l, k);
  return [a, { ...n, l: b }];
};
const keys = (n) => (n ? [...keys(n.l), n.k, ...keys(n.r)] : []);
const t = { k: 4, l: { k: 2 }, r: { k: 8, l: { k: 6 }, r: { k: 9 } } };
console.log(split(t, 5).map(keys));
```

**55.** Чому читання неіснуючого ключа в журналі зі злиттям — найдорожче?

**56.** Чому надгробок можна викинути лише під час злиття з **найстарішою** таблицею?

**57.** Рахунок усіх у діапазоні балів `[60, 90]` за впорядкованим масивом.

```js
const scores = [10, 50, 60, 65, 70, 90, 95];
const lower = (x) => {
  let a = 0,
    b = scores.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (scores[m] < x) a = m + 1;
    else b = m;
  }
  return a;
};
console.log(lower(91) - lower(60));
```

### Відповіді

1. `▶ [ 1, 3, 5 ] 3 1 [ 'L4: 5', 'L3: 3 5', 'L2: 3 5', 'L1: 3 5', 'L0: 1 3 5' ]`

2. `▶ [ '0.0000', '0.1315', '0.7556' ] true`

3. `▶ true false { '0': 2, '1': 1, '2': 2, '3': 5, '4': 1, '5': 1, '6': 4, '7': 3 }`

4. Результат:

   ```text
   ▶ [
   ▶   'L4: 0 2',
   ▶   'L3: 0 2 5 8',
   ▶   'L2: 0 2 3 5 8 9',
   ▶   'L1: 0 1 2 3 5 8 9',
   ▶   'L0: 0 1 2 3 4 5 6 7 8 9'
   ▶ ]
   ▶ [ 2, 4, 6, 7, 10 ] true
   ```

5. `▶ 1 [ 'L0: 0 1 2 3 4 5' ] [ 1, 1, 1, 1, 1, 1 ]`

6. `▶ 16 { a: 16, b: 16 } 16`

7. `▶ [ '0.5', '0.5', '0.5' ] 2.0 true`

8. `▶ 1.33 1.33 true`

9. `▶ true 16 16`

10. `▶ 0 1 [] undefined [ 'L0: ' ] false false`

11. `▶ true false 50 undefined false`

12. `▶ [ 1, 2, 3, 4 ] 4 two four 1`

13. `▶ true false [ 1, 2, 4, 5 ] 4 true 2`

14. `▶ true 1 0 [] undefined [ 'L0: ' ]`

15. `▶ true 999`

16. `▶ [ 1, 1, 1, 0, 0, 1 ] [ 1, 3, 5, 8 ]`

17. `▶ 50 [ 1, 3, 5, 7, 9 ] false true`

18. `▶ true true true`

19. `▶ [ 'Apple', 'banana', 'cherry' ] 3 6`

20. `▶ [ '10', '100', '2', '9' ] [ '2', '9', '10', '100' ]`

21. `▶ 0 true`

22. `▶ [ 'x' ] 1 true`

23. `▶ [ '3', '13', '123' ]`

24. `▶ [ 15, 25, 35 ] [ 5 ] [] []`

25. `▶ [ 'carol', 'alice', 'dave' ] [ 'bob', 'dave', 'alice' ]`

26. `▶ 5 6 undefined undefined 10 1`

27. `▶ 0 1 1.5 3`

28. `▶ [ '09:00 email', '09:45 focus', '10:30 standup', '11:15 lunch' ] 09:00 review`

29. `▶ 3 2 3 0`

30. `▶ 145 10`

31. `▶ [ 3, 3 ] [ 5, 7 ] true`

32. `▶ 1 999`

33. `▶ true true`

34. `▶ true undefined [ [ 2, 2 ] ] true 2`

35. `▶ true updated 3`

36. `▶ [ NaN ] true 1`

37. `▶ [ [ 0.5, 11, 19965 ], [ 0.25, 18, 13367 ] ] true`

38. `▶ 0 zero 3 [ '0', '1', '2' ]`

39. `▶ [ 5, 3, 1 ] [ 5, 3 ]`

40. `▶ [ 'p', 'random', 'compare', 'steps' ] true function 16`

41. Пошук починається з голови на найвищому рівні й іде вправо, доки наступний вузол на цьому рівні менший за шуканий ключ; коли наступний вузол більший або рівний (чи відсутній), пошук спускається на рівень нижче й продовжує з того самого вузла. На нижньому рівні наступний вузол після зупинки або є шуканим, або ключа немає. Висоти вузлів випадкові: вузол має рівень щонайменше i з імовірністю p^(i−1), тож на рівні i в середньому n · p^i вузлів, і рівнів близько log_{1/p} n. Якщо розглядати шлях пошуку від кінця назад, на кожному кроці з імовірністю p ми піднімаємося на рівень, а з імовірністю 1 − p рухаємося ліворуч; щоб піднятися на всі log_{1/p} n рівнів, у середньому потрібно log_{1/p} n / p кроків. Тому очікувана довжина пошуку — O(log n). Це оцінка в середньому за випадковістю генератора, а не за вхідними даними: будь-який порядок вставки дає ту саму очікувану ефективність.

42. Ідеальна детермінована схема — кожен другий вузол на рівні 1, кожен четвертий на рівні 2 і так далі — дає точний бінарний пошук по зв'язному списку. Але вставка або видалення одного вузла зсуває «парність» усіх наступних, і щоб зберегти схему, довелося б перебудувати висоти великої частини списку, тобто O(n) на зміну. Випадкова висота знімає цю проблему: кожен вузол отримує висоту незалежно від інших, у момент вставки, і більше її не змінює. Структура в середньому має ті самі пропорції (половина вузлів на рівні 1, чверть на рівні 2), але жодна зміна не вимагає перебудови сусідів — вставка й видалення змінюють лише посилання на рівнях самого вузла. Ціна — відсутність гарантії найгіршого випадку, але ймовірність помітного відхилення від середнього спадає експоненційно. Важливо, щоб генератор був якісним і незалежним від даних; детерміновані хеш-функції від ключа як джерело висоти зробили б структуру вразливою до підібраних ключів.

43. Під час спуску від верхнього рівня до нижнього на кожному рівні i пошук зупиняється на останньому вузлі, чий ключ менший за шуканий. Цей вузол записується в update[i]: саме він буде попередником нового вузла на рівні i, або попередником вузла, що видаляється. При вставці новий вузол з висотою lvl вплітається в кожен із нижніх lvl рівнів: node.next[i] = update[i].next[i], update[i].next[i] = node. Якщо висота нового вузла перевищує поточний рівень списку, для нових рівнів попередником є голова, тому update заповнюють головою за замовчуванням. При видаленні для кожного рівня, на якому присутній вузол, update[i].next[i] перенаправляють на x.next[i], вирізаючи вузол. Без update довелося б для кожного рівня окремо шукати попередника знову, а однозв'язні списки не дозволяють піти назад. Це той самий прийом, що й «попередній вузол» при видаленні з однозв'язного списку, лише повторений для кожного рівня.

44. Skip list дає ті самі операції, що й збалансоване дерево пошуку — пошук, вставку, видалення за O(log n), впорядкований обхід, діапазони, наступник — але реалізується значно простіше: немає обертань, перефарбувань і багатьох випадків, які легко зіпсувати. Автор Redis прямо пояснював вибір простотою реалізації й налагодження та тим, що діапазонні операції (`ZRANGEBYSCORE`) — це просто прохід нижнім рівнем після одного пошуку. Додавши до посилань ширини, легко отримати ранги (`ZRANK`) і доступ за позицією. У LevelDB і RocksDB MemTable — skip list, бо він добре підтримує конкурентне читання під час запису: вставка лише додає посилання знизу вгору, і читачі завжди бачать коректний нижній рівень, а вершини — лише прискорення; це дозволяє обходитися без блокувань для читачів. Java `ConcurrentSkipListMap` — lock-free впорядкований словник з тієї самої причини: атомарні `compare-and-swap` по одному посиланню, тоді як обертання дерева зачіпають кілька вузлів одночасно. Мінус — гірша локальність пам'яті й лише ймовірнісні гарантії.

45. Параметр p — імовірність того, що вузол піднімається ще на один рівень. Він визначає компроміс між пам'яттю й часом пошуку. Середня кількість посилань на вузол — 1 / (1 − p): для p = 1/2 це 2 посилання, для p = 1/4 — приблизно 1.33. Кількість рівнів — log_{1/p} n: при p = 1/4 рівнів удвічі менше, ніж при p = 1/2. Очікувана довжина пошуку — log_{1/p} n / p: для p = 1/2 це 2 · log₂ n, для p = 1/4 — 4 · log₄ n = 2 · log₂ n, тобто приблизно стільки ж порівнянь, але при меншій пам'яті й більшій дисперсії часу. Тому p = 1/4 (як у Redis) — популярний практичний вибір, p = 1/2 — класичний і з меншим розкидом. Крайні значення ламають структуру: p = 0 дає звичайний зв'язний список з O(n) пошуком, p, близьке до 1, — майже всі вузли досягають максимального рівня, і пошук знову лінійний, плюс величезна пам'ять. Разом з p вибирають і максимальний рівень — близько log_{1/p} від очікуваної максимальної кількості елементів.

46. По-перше, гарантії лише ймовірнісні: очікувана складність O(log n), але окрема операція може бути довшою, і для систем реального часу з жорсткими межами краще збалансоване дерево. По-друге, якість залежить від генератора випадкових чисел; передбачуваний генератор теоретично дозволяє атаку, а поганий — вироджену структуру. По-третє, локальність пам'яті погана: вузли розкидані, кожен крок — перехід за посиланням і можливий промах кешу, а вузли мають змінну кількість посилань, що ускладнює розподіл пам'яті; B-дерево з масивами ключів у вузлах значно швидше на сучасних процесорах і на диску. По-четверте, однозв'язні рівні не дозволяють ефективно йти назад, тож зворотна ітерація потребує зворотних посилань або повторних пошуків. По-п'яте, для статичних даних простий відсортований масив з бінарним пошуком компактніший і швидший. Skip list виграє там, де важливі простота, конкурентність і часті зміни, а не гарантований найгірший випадок і максимальна швидкість читання.

47. Один з розв'язків:

   ```js
   class IndexedSkipList {
     static MAX = 16;

     constructor(random, p = 0.5) {
       this.random = random;
       this.p = p;
       this.level = 1;
       this.size = 0;
       this.head = { key: -Infinity, next: new Array(IndexedSkipList.MAX).fill(null), span: new Array(IndexedSkipList.MAX).fill(0) };
     }

     #randomLevel() {
       let l = 1;
       while (l < IndexedSkipList.MAX && this.random() < this.p) l++;
       return l;
     }

     insert(key) {
       const update = new Array(IndexedSkipList.MAX);
       const rankAt = new Array(IndexedSkipList.MAX).fill(0);
       let x = this.head;
       for (let i = this.level - 1; i >= 0; i--) {
         rankAt[i] = i === this.level - 1 ? 0 : rankAt[i + 1];
         while (x.next[i] && x.next[i].key < key) {
           rankAt[i] += x.span[i];
           x = x.next[i];
         }
         update[i] = x;
       }
       if (x.next[0]?.key === key) return false;
       const lvl = this.#randomLevel();
       if (lvl > this.level) {
         for (let i = this.level; i < lvl; i++) {
           rankAt[i] = 0;
           update[i] = this.head;
           update[i].span[i] = this.size;
         }
         this.level = lvl;
       }
       const node = { key, next: new Array(lvl).fill(null), span: new Array(lvl).fill(0) };
       for (let i = 0; i < lvl; i++) {
         node.next[i] = update[i].next[i];
         update[i].next[i] = node;
         node.span[i] = update[i].span[i] - (rankAt[0] - rankAt[i]);
         update[i].span[i] = rankAt[0] - rankAt[i] + 1;
       }
       for (let i = lvl; i < this.level; i++) update[i].span[i]++;
       this.size++;
       return true;
     }

     rank(key) {
       let r = 0;
       let x = this.head;
       for (let i = this.level - 1; i >= 0; i--) {
         while (x.next[i] && x.next[i].key < key) {
           r += x.span[i];
           x = x.next[i];
         }
       }
       return r;
     }

     at(index) {
       if (index < 0 || index >= this.size) return undefined;
       let traversed = -1;
       let x = this.head;
       for (let i = this.level - 1; i >= 0; i--) {
         while (x.next[i] && traversed + x.span[i] <= index) {
           traversed += x.span[i];
           x = x.next[i];
         }
         if (traversed === index) return x.key;
       }
       return undefined;
     }
   }

   const r = rng(2024);
   const s = new IndexedSkipList(r);
   const set = new Set();
   for (let i = 0; i < 3000; i++) {
     const k = Math.floor(r() * 10000);
     s.insert(k);
     set.add(k);
   }
   const sorted = [...set].sort((a, b) => a - b);
   const atOk = sorted.every((k, i) => s.at(i) === k);
   const rankOk = [0, 1, 5000, 9999, 10000].every((q) => s.rank(q) === sorted.filter((k) => k < q).length);
   console.log(atOk, rankOk, s.size === sorted.length, s.at(sorted.length), s.at(-1));
   ```

   Перевірка:

   ```text
   ▶ true true true undefined undefined
   ```

48. Один з розв'язків:

   ```js
   class SortedSet {
     #scores = new Map();
     #list;

     constructor(random) {
       this.#list = new SkipList({
         random,
         compare: (a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0),
       });
     }

     add(member, score) {
       const old = this.#scores.get(member);
       if (old !== undefined) this.#list.delete([old, member]);
       this.#scores.set(member, score);
       this.#list.set([score, member], member);
       return old === undefined;
     }

     score(member) {
       return this.#scores.get(member);
     }

     remove(member) {
       const s = this.#scores.get(member);
       if (s === undefined) return false;
       this.#scores.delete(member);
       return this.#list.delete([s, member]);
     }

     rangeByScore(min, max) {
       return [...this.#list.range([min, ""], [max, "￿"])].map(([[score, member]]) => `${member}:${score}`);
     }

     top(n) {
       return [...this.#list].reverse().slice(0, n).map(([score, member]) => `${member}:${score}`);
     }

     rank(member) {
       const s = this.#scores.get(member);
       if (s === undefined) return null;
       let r = 0;
       for (const [score, m] of this.#list) {
         if (score === s && m === member) return r;
         r++;
       }
       return null;
     }

     get size() {
       return this.#scores.size;
     }
   }

   const board = new SortedSet(rng(77));
   for (const [m, s] of [["alice", 120], ["bob", 95], ["carol", 150], ["dave", 95], ["eve", 80]]) board.add(m, s);
   const added = board.add("bob", 160);
   console.log(added, board.top(3), board.rangeByScore(90, 130), board.rank("eve"), board.rank("bob"), board.remove("carol"), board.top(2), board.size, board.score("zed"));
   ```

   Перевірка:

   ```text
   ▶ false [ 'bob:160', 'carol:150', 'alice:120' ] [ 'dave:95', 'alice:120' ] 0 4 true [ 'bob:160', 'alice:120' ] 4 undefined
   ```

49. Один з розв'язків:

   ```js
   function measure(p, n, queries, seed) {
     const s = sl(range(n), seed, p);
     const steps = [];
     const r = rng(seed + 1);
     for (let i = 0; i < queries; i++) {
       const key = Math.floor(r() * n);
       s.steps = 0;
       s.has(key);
       steps.push(s.steps);
     }
     steps.sort((a, b) => a - b);
     const heights = Object.values(s.heights());
     return {
       avg: steps.reduce((a, b) => a + b, 0) / queries,
       p99: steps[Math.floor(queries * 0.99)],
       max: steps.at(-1),
       links: heights.reduce((a, b) => a + b, 0) / n,
       level: s.level,
     };
   }

   const n = 50000;
   const half = measure(0.5, n, 5000, 10);
   const quarter = measure(0.25, n, 5000, 10);
   const theoryLinks = (p) => 1 / (1 - p);
   const theorySteps = (p) => Math.log(n) / Math.log(1 / p) / p;
   console.log(
     [half, quarter].map((m) => `avg=${m.avg.toFixed(1)} p99=${m.p99} max=${m.max} links=${m.links.toFixed(2)} level=${m.level}`),
     Math.abs(half.links - theoryLinks(0.5)) < 0.05,
     Math.abs(quarter.links - theoryLinks(0.25)) < 0.05,
     half.avg < theorySteps(0.5) * 1.2 && quarter.avg < theorySteps(0.25) * 1.2,
     quarter.level < half.level,
   );
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'avg=14.7 p99=28 max=34 links=2.00 level=16',
   ▶   'avg=22.1 p99=45 max=59 links=1.32 level=7'
   ▶ ] true true true true
   ```

50. Один з розв'язків:

   ```js
   class AppendableSkipList extends SkipList {
     #tails = null;
     #headRef = null;

     appendSorted(keys) {
       const r = this.random;
       const max = SkipList.MAX_LEVEL;
       const head = { key: -Infinity, value: undefined, next: new Array(max).fill(null) };
       const tails = new Array(max).fill(head);
       let level = 1;
       let count = 0;
       for (const key of keys) {
         let lvl = 1;
         while (lvl < max && r() < this.p) lvl++;
         const node = { key, value: key, next: new Array(lvl).fill(null) };
         for (let i = 0; i < lvl; i++) {
           tails[i].next[i] = node;
           tails[i] = node;
         }
         level = Math.max(level, lvl);
         count++;
       }
       this.#tails = tails;
       this.#headRef = head;
       return { head, level, count };
     }
   }

   function mergeSkipLists(a, b, random) {
     function* merged() {
       const ia = a[Symbol.iterator]();
       const ib = b[Symbol.iterator]();
       let x = ia.next();
       let y = ib.next();
       while (!x.done || !y.done) {
         if (y.done || (!x.done && x.value < y.value)) {
           yield x.value;
           x = ia.next();
         } else if (x.done || y.value < x.value) {
           yield y.value;
           y = ib.next();
         } else {
           yield x.value;
           x = ia.next();
           y = ib.next();
         }
       }
     }
     const out = new AppendableSkipList({ random });
     const { head, level, count } = out.appendSorted(merged());
     const keys = [];
     for (let n = head.next[0]; n; n = n.next[0]) keys.push(n.key);
     const levelSizes = [];
     for (let i = 0; i < level; i++) {
       let c = 0;
       for (let n = head.next[i]; n; n = n.next[i]) c++;
       levelSizes.push(c);
     }
     return { keys, count, level, levelSizes, steps: out.steps };
   }

   const a = sl([1, 4, 7, 10, 13], 3);
   const b = sl([2, 4, 8, 10, 20, 30], 4);
   const small = mergeSkipLists(a, b, rng(5));
   const big = mergeSkipLists(sl(range(5000, 0).filter((x) => x % 2 === 0), 6), sl(range(5000, 0).filter((x) => x % 3 === 0), 7), rng(8));
   const sortedOk = big.keys.every((k, i) => i === 0 || big.keys[i - 1] < k);
   const expected = range(5000, 0).filter((x) => x % 2 === 0 || x % 3 === 0).length;
   console.log(small.keys, small.count, sortedOk, big.count === expected, big.steps, big.levelSizes.slice(0, 3).map((c, i, arr) => (i ? (c / arr[i - 1]).toFixed(1) : c)));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶    1,  2,  4,  7, 8,
   ▶   10, 13, 20, 30
   ▶ ] 9 true true 0 [ 3333, '0.5', '0.5' ]
   ```

51. `▶ 0.95367431640625`

   `p^(h−1)`. Близько одного — отже, двадцять рівнів саме стільки, скільки треба мільйонові.

52. Висота — частина структури: на ній тримаються посилання. Пошук нічого не змінює, тому його можна робити одночасно з багатьох потоків.

53. Ні, якщо він не знає випадкових чисел: висоти не залежать від ключів. Але якщо він бачить час відповіді й може **видаляти**, то здатен лишити самі низькі вузли.

54. `▶ [ [ 2, 4 ], [ 6, 8, 9 ] ]`

55. Наявний ключ зазвичай знайдеться в одній із перших таблиць, а відсутній змушує перевірити всі. Фільтр Блума майже завжди відповідає «точно немає» без читання.

56. Якщо старіша таблиця ще має значення, без надгробка воно «воскресне».

57. `▶ 4`
