# Фільтр Блума

**Фільтр Блума** (Бертон Блум, 1970) — **ймовірнісна** структура для перевірки належності до множини, що займає в десятки разів менше пам'яті, ніж `Set`. Ціна — можливі **хибнопозитивні** відповіді: на питання «чи є елемент?» фільтр відповідає або «**точно немає**», або «**можливо, є**». Хибнонегативних відповідей не буває: доданий елемент завжди знаходиться. Фільтр не зберігає самих елементів — лише масив бітів, у якому кожен елемент встановлює кілька бітів, обраних хеш-функціями. Тому з нього не можна отримати список елементів і (у класичному варіанті) не можна видаляти. Застосування — там, де дорога перевірка (диск, мережа, база даних) і більшість відповідей «немає»: LSM-сховища (LevelDB, RocksDB, Cassandra, HBase) перевіряють фільтром, чи варто читати SSTable з диска; браузери колись перевіряли шкідливі URL; CDN і проксі вирішують, чи кешувати об'єкт; бази даних використовують фільтри в з'єднаннях таблиць.

Пов'язані нотатки: [HashTable.md](../HashTable/HashTable.md), [Set.md](../Set/Set.md), [TypedArray.md](../Array/TypedArray.md), [LRU-cache.md](../LRU-cache/LRU-cache.md), [SkipList.md](../SkipList/SkipList.md), [B-Tree.md](../B-Tree/B-Tree.md), [String.md](../String/String.md).

## 1. Як це працює

- Масив з `m` бітів, спочатку нулі, і `k` незалежних хеш-функцій, що відображають елемент у позиції `0..m−1`.
- **Додавання**: обчислити `k` позицій і встановити біти в 1.
- **Перевірка**: обчислити ті самі `k` позицій; якщо хоч один біт 0 — елемента **точно немає**; якщо всі 1 — **можливо, є** (ці біти могли встановити інші елементи).

```text
m = 16, k = 3
add("cat") → позиції 2, 7, 11     0010000100010000
add("dog") → позиції 4, 7, 14     0010100100010010
has("cow") → позиції 2, 9, 14     біт 9 = 0 → точно немає
has("fox") → позиції 4, 11, 2     усі 1 → «можливо, є», хоча fox не додавали
```

## 2. Хеш-функції

Потрібні `k` швидких, добре перемішуючих (не криптографічних) хешів. Замість `k` різних функцій використовують **подвійне хешування** (Кірш і Міценмахер): дві незалежні функції `h1`, `h2`, а `i`-та позиція — `(h1 + i · h2) mod m`. Це дає ту саму якість фільтра.

Нижче — FNV-1a (32-бітний) з двома різними початковими значеннями і `Math.imul` для множення без втрати точності. Наприкінці результат проходить через «фіналізатор» з MurmurHash3 (зсуви й множення), бо сам FNV-1a для схожих рядків (`user-1`, `user-2`) дає корельовані значення, і без перемішування позиції різних елементів частіше збігаються, ніж мали б. Рядки переводяться в байти UTF-8, щоб символи поза ASCII хешувалися правильно.

```js
const encoder = new TextEncoder();
const fnv1a = (str, seed = 0x811c9dc5) => {
  let h = seed >>> 0;
  for (const byte of encoder.encode(str)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
};

class BloomFilter {
  constructor(m, k) {
    this.m = m;
    this.k = k;
    this.bits = new Uint8Array(Math.ceil(m / 8));
    this.count = 0;
  }

  static optimal(n, p) {
    const m = Math.ceil((-n * Math.log(p)) / Math.LN2 ** 2);
    const k = Math.max(1, Math.round((m / n) * Math.LN2));
    return new BloomFilter(m, k);
  }

  positions(item) {
    const s = String(item);
    const h1 = fnv1a(s);
    const h2 = fnv1a(s, 0x9747b28c) | 1;
    const out = [];
    for (let i = 0; i < this.k; i++) out.push(((h1 + Math.imul(i, h2)) >>> 0) % this.m);
    return out;
  }

  #get(i) {
    return (this.bits[i >> 3] >> (i & 7)) & 1;
  }

  #set(i) {
    this.bits[i >> 3] |= 1 << (i & 7);
  }

  add(item) {
    for (const i of this.positions(item)) this.#set(i);
    this.count++;
    return this;
  }

  has(item) {
    return this.positions(item).every((i) => this.#get(i) === 1);
  }

  get fillRatio() {
    let ones = 0;
    for (let i = 0; i < this.m; i++) ones += this.#get(i);
    return ones / this.m;
  }

  get expectedFalsePositiveRate() {
    return (1 - Math.exp((-this.k * this.count) / this.m)) ** this.k;
  }

  toString() {
    let s = "";
    for (let i = 0; i < this.m; i++) s += this.#get(i);
    return s;
  }
}
```

```js
const f = new BloomFilter(32, 3);
f.add("cat").add("dog");
console.log(f.positions("cat"), f.positions("dog"), f.toString());
console.log(f.has("cat"), f.has("dog"), f.has("cow"), f.has("mouse"), f.count);
```

```text
▶ [ 28, 29, 30 ] [ 7, 16, 25 ] 00000001000000001000000001001110
▶ true true false false 2
```

Біти зберігаються в `Uint8Array` по 8 на байт ([TypedArray.md](../Array/TypedArray.md)): `i >> 3` — номер байта, `i & 7` — номер біта в ньому.

## 3. Математика: розмір, кількість хешів, похибка

Після додавання `n` елементів імовірність, що конкретний біт досі 0, — `(1 − 1/m)^(kn) ≈ e^(−kn/m)`. Хибнопозитивна відповідь — коли всі `k` бітів випадково одиниці:

```text
p ≈ (1 − e^(−kn/m))^k
```

- Оптимальна кількість хешів для заданих `m` і `n`: `k = (m/n) · ln 2` — тоді рівно половина бітів одиниці.
- Потрібний розмір для `n` елементів і похибки `p`: `m = −n · ln p / (ln 2)²`, тобто приблизно **9.6 біта на елемент для 1%** і 14.4 біта для 0.1% — **незалежно від розміру самих елементів**.
- Кожне зменшення похибки вдесятеро коштує ~4.8 біта на елемент.

```js
const table = [0.1, 0.01, 0.001, 0.0001].map((p) => {
  const f = BloomFilter.optimal(1_000_000, p);
  return { p, bitsPerItem: (f.m / 1_000_000).toFixed(1), k: f.k, kib: Math.round(f.m / 8 / 1024) };
});
console.log(table);
```

```text
▶ [
▶   { p: 0.1, bitsPerItem: '4.8', k: 3, kib: 585 },
▶   { p: 0.01, bitsPerItem: '9.6', k: 7, kib: 1170 },
▶   { p: 0.001, bitsPerItem: '14.4', k: 10, kib: 1755 },
▶   { p: 0.0001, bitsPerItem: '19.2', k: 13, kib: 2340 }
▶ ]
```

Мільйон URL у `Set` займають десятки мегабайтів (самі рядки плюс хеш-таблиця); фільтр Блума з похибкою 1% — близько 1.2 МБ.

```js
const f = BloomFilter.optimal(10000, 0.01);
for (let i = 0; i < 10000; i++) f.add(`user-${i}`);
let fp = 0;
for (let i = 0; i < 100000; i++) if (f.has(`guest-${i}`)) fp++;
const missed = Array.from({ length: 10000 }, (_, i) => `user-${i}`).filter((x) => !f.has(x)).length;
console.log(f.m, f.k, f.fillRatio.toFixed(2), (fp / 100000).toFixed(4), f.expectedFalsePositiveRate.toFixed(4), missed);
```

```text
▶ 95851 7 0.52 0.0100 0.0100 0
```

Фактична частка хибнопозитивних близька до теоретичної, заповненість — до 50%, а пропущених доданих елементів нуль.

## 4. Переповнення

Фільтр розраховують на певне `n`. Якщо додати більше, частка одиниць росте, і похибка швидко наближається до 100% — фільтр починає відповідати «можливо, є» на все. Тому або оцінюють `n` із запасом, або використовують **масштабований** фільтр (scalable Bloom filter): коли поточний заповнився, додають новий, більший і з суворішою похибкою, а перевірка опитує всі.

```js
const f = BloomFilter.optimal(1000, 0.01);
const rates = [];
let added = 0;
for (const target of [1000, 2000, 5000, 20000]) {
  for (; added < target; added++) f.add(`item-${added}`);
  let fp = 0;
  for (let i = 0; i < 20000; i++) if (f.has(`probe-${i}`)) fp++;
  rates.push([target, (fp / 20000).toFixed(3), f.fillRatio.toFixed(2)]);
}
console.log(rates);
```

```text
▶ [
▶   [ 1000, '0.010', '0.52' ],
▶   [ 2000, '0.152', '0.76' ],
▶   [ 5000, '0.828', '0.97' ],
▶   [ 20000, '1.000', '1.00' ]
▶ ]
```

## 5. Варіанти

| Варіант | Що додає | Ціна |
|---|---|---|
| лічильний фільтр (counting) | лічильник замість біта → **видалення** | 4–8 разів більше пам'яті, переповнення лічильників |
| масштабований (scalable) | ріст без знання `n` | кілька фільтрів, повільніша перевірка |
| фільтр зозулі (cuckoo filter) | видалення, менше пам'яті при малій похибці | складніша вставка, може не вміститися |
| quotient filter, XOR-фільтр, binary fuse | компактність, кращий кеш, статичні набори | складність, деякі лише для статичних множин |
| розділений (blocked) фільтр | усі `k` бітів в одній кеш-лінії | трохи вища похибка, набагато швидше |
| Count-Min Sketch | наближені **частоти** замість належності | завищені оцінки |
| HyperLogLog | наближена **кількість унікальних** | лише оцінка кардинальності |

Об'єднання двох фільтрів з однаковими `m`, `k` і хешами — побітове OR (фільтр множини-об'єднання); побітове AND дає наближення перетину.

## 6. Де фільтр Блума доречний

- **Перед дорогою перевіркою**: «точно немає» дозволяє пропустити читання з диска чи запит у мережу. У LSM-деревах кожна SSTable має фільтр; пошук відсутнього ключа читає лише фільтри в пам'яті, а не файли.
- **«Чи бачили раніше?»** для потоків: краулер не завантажує URL повторно, рекомендації не показують переглянуте, захист від повторних запитів.
- **Кеш одного попадання**: CDN кешує об'єкт лише при **другому** запиті — фільтр запам'ятовує перший, і одноразові об'єкти не витісняють корисні ([LRU-cache.md](../LRU-cache/LRU-cache.md)).
- **Розподілені системи**: обмін компактними «підсумками» вмісту між вузлами замість повних списків.

Недоречний, коли хибнопозитивна відповідь неприйнятна без перевірки (облік грошей, права доступу), коли потрібно отримати самі елементи або коли множина маленька — тоді просто `Set`.

## 7. Складність

| Операція | Час | Пам'ять |
|---|---|---|
| `add` | O(k) | — |
| `has` | O(k) | — |
| усього | — | `m` бітів ≈ `1.44 · n · log₂(1/p)` |
| видалення | неможливе (класичний) / O(k) (лічильний) | лічильний — ×4–8 |
| об'єднання | O(m) | — |

## 8. Звідки формула: перевіримо кожен крок

Не вірте формулам на слово — виміряйте кожну ланку. Кинемо `kn` бітів навмання в масив із `m` і порівняємо:

```js
let seed = 21;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const experiment = (m, n, k) => {
  const bits = new Uint8Array(m);
  for (let i = 0; i < n * k; i++) bits[random(m)] = 1;
  const filled = bits.reduce((a, b) => a + b, 0) / m;
  let wrong = 0;
  const trials = 100_000;
  for (let i = 0; i < trials; i++) {
    let all = true;
    for (let j = 0; j < k && all; j++) all = bits[random(m)] === 1;
    if (all) wrong++;
  }
  const theoryFilled = 1 - Math.exp((-k * n) / m);
  return { k, filled: filled.toFixed(2), theoryFilled: theoryFilled.toFixed(2), wrong: (wrong / trials).toFixed(3), theoryWrong: (theoryFilled ** k).toFixed(3) };
};
console.table([1, 2, 4, 7, 10, 14].map((k) => experiment(10_000, 1000, k)));
```

```text
▶ ┌─────────┬────┬────────┬──────────────┬─────────┬─────────────┐
▶ │ (index) │ k  │ filled │ theoryFilled │ wrong   │ theoryWrong │
▶ ├─────────┼────┼────────┼──────────────┼─────────┼─────────────┤
▶ │ 0       │ 1  │ '0.09' │ '0.10'       │ '0.093' │ '0.095'     │
▶ │ 1       │ 2  │ '0.18' │ '0.18'       │ '0.033' │ '0.033'     │
▶ │ 2       │ 4  │ '0.33' │ '0.33'       │ '0.012' │ '0.012'     │
▶ │ 3       │ 7  │ '0.51' │ '0.50'       │ '0.008' │ '0.008'     │
▶ │ 4       │ 10 │ '0.63' │ '0.63'       │ '0.010' │ '0.010'     │
▶ │ 5       │ 14 │ '0.75' │ '0.75'       │ '0.018' │ '0.019'     │
▶ └─────────┴────┴────────┴──────────────┴─────────┴─────────────┘
```

- **Мало хешів** — кожна перевірка слабка: один випадковий збіг, і помилка.
- **Багато хешів** — масив забивається одиницями, і збігаються всі.
- Найкраще посередині — `k = (m/n)·ln 2 ≈ 7`, і саме тоді **заповнена рівно половина**. Це не збіг: масив, де нулів і одиниць порівну, несе найбільше інформації.

Нижня межа для **будь-якої** такої структури — `log₂(1/p)` бітів на елемент. Блум витрачає в 1,44 раза більше; решту намагаються відіграти новіші фільтри.

## 9. Фільтр зозулі: коротші й з видаленням

Замість бітів зберігаймо **відбитки** — кілька бітів від хеша елемента. У кожного два можливі кошики; якщо обидва повні, новий виштовхує старий, і той летить у свій другий кошик — як зозуленя.

```js
const mix = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
};
class CuckooFilter {
  #slots;
  #mask;
  #seed = 1;
  size = 0;
  constructor(buckets) {
    this.#slots = new Uint16Array(buckets * 4);
    this.#mask = buckets - 1;
  }
  #locate(item) {
    const hash = mix(item);
    const print = (hash >>> 20) || 1;
    const first = hash & this.#mask;
    return [print, first, this.#other(first, print)];
  }
  #other(bucket, print) {
    return (bucket ^ mix(print)) & this.#mask;
  }
  #replace(bucket, from, to) {
    for (let i = bucket * 4; i < bucket * 4 + 4; i++) {
      if (this.#slots[i] !== from) continue;
      this.#slots[i] = to;
      return true;
    }
    return false;
  }
  add(item) {
    let [print, first, second] = this.#locate(item);
    if (this.#replace(first, 0, print) || this.#replace(second, 0, print)) return ++this.size > 0;
    let bucket = first;
    for (let kicks = 0; kicks < 500; kicks++) {
      this.#seed = (this.#seed * 48271) % 2147483647;
      const victim = bucket * 4 + (this.#seed & 3);
      [print, this.#slots[victim]] = [this.#slots[victim], print];
      bucket = this.#other(bucket, print);
      if (this.#replace(bucket, 0, print)) return ++this.size > 0;
    }
    return false;
  }
  has(item) {
    const [print, first, second] = this.#locate(item);
    for (const bucket of [first, second]) for (let i = bucket * 4; i < bucket * 4 + 4; i++) if (this.#slots[i] === print) return true;
    return false;
  }
  delete(item) {
    const [print, first, second] = this.#locate(item);
    if (!this.#replace(first, print, 0) && !this.#replace(second, print, 0)) return false;
    this.size--;
    return true;
  }
}
const filter = new CuckooFilter(4096);
let added = 0;
while (added < 15_000 && filter.add(added)) added++;
let missing = 0;
for (let i = 0; i < added; i++) if (!filter.has(i)) missing++;
let wrong = 0;
for (let i = 1_000_000; i < 1_100_000; i++) if (filter.has(i)) wrong++;
console.log({ added, load: (added / 16384).toFixed(2), missing, errorBelowHalfPercent: wrong / 100_000 < 0.005 });
for (let i = 0; i < 5000; i++) filter.delete(i);
let kept = true;
for (let i = 5000; i < added; i++) kept &&= filter.has(i);
console.log(filter.size, kept);
```

```text
▶ { added: 15000, load: '0.92', missing: 0, errorBelowHalfPercent: true }
▶ 10000 true
```

Другий кошик рахують із першого **та самого відбитка**: `інший = кошик XOR хеш(відбиток)`. Тому, виштовхуючи, не потрібен сам елемент — а його й немає.

Видаляти можна **лише те, що справді додавали**. Видалення «чужого» елемента з тим самим відбитком знищить справжній запис, і фільтр почне казати «точно немає» на наявне.

## 10. HyperLogLog: порахувати унікальних у кілобайті

Скільки різних відвідувачів? `Set` потребує пам'яті на кожного. Інакше: випадковий хеш починається з `k` нулів приблизно раз на `2ᵏ`. Побачили хеш із двадцятьма нулями — певно, різних було близько мільйона.

Одне спостереження ненадійне, тож розкладаємо потік на 1024 частини й усереднюємо:

```js
const mix = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return (n ^ (n >>> 16)) >>> 0;
};
class HyperLogLog {
  constructor(bits = 10) {
    this.bits = bits;
    this.registers = new Uint8Array(1 << bits);
  }
  add(item) {
    const hash = mix(item);
    const index = hash >>> (32 - this.bits);
    const rank = Math.clz32((hash << this.bits) | (1 << (this.bits - 1))) + 1;
    if (rank > this.registers[index]) this.registers[index] = rank;
  }
  get count() {
    const m = this.registers.length;
    let sum = 0;
    let zeros = 0;
    for (const rank of this.registers) {
      sum += 2 ** -rank;
      if (rank === 0) zeros++;
    }
    const estimate = ((0.7213 / (1 + 1.079 / m)) * m * m) / sum;
    return Math.round(estimate <= 2.5 * m && zeros ? m * Math.log(m / zeros) : estimate);
  }
  merge(other) {
    const result = new HyperLogLog(this.bits);
    result.registers = this.registers.map((rank, i) => Math.max(rank, other.registers[i]));
    return result;
  }
}
const close = (estimate, real) => `${real}: within 8% ${Math.abs(estimate - real) / real < 0.08}`;
for (const real of [100, 10_000, 1_000_000]) {
  const counter = new HyperLogLog();
  for (let i = 0; i < real; i++) counter.add(i);
  for (let i = 0; i < real; i += 3) counter.add(i);
  console.log(close(counter.count, real), counter.registers.byteLength, "bytes");
}
const monday = new HyperLogLog();
const tuesday = new HyperLogLog();
for (let i = 0; i < 60_000; i++) monday.add(i);
for (let i = 30_000; i < 90_000; i++) tuesday.add(i);
console.log("two days", close(monday.merge(tuesday).count, 90_000));
```

```text
▶ 100: within 8% true 1024 bytes
▶ 10000: within 8% true 1024 bytes
▶ 1000000: within 8% true 1024 bytes
▶ two days 90000: within 8% true
```

Кілобайт — на сто відвідувачів і на мільйон. Типова похибка `1,04/√m`, тут близько 3 %. Повтори нічого не змінюють (беремо максимум), а **об'єднання днів** — просто максимум по комірках: спільні відвідувачі не подвоюються. Це вміє `PFCOUNT` у Redis.

## 11. MinHash: наскільки схожі дві множини

Подібність Жаккара — частка спільного: `|A ∩ B| / |A ∪ B|`. Порівняти так мільйон документів між собою неможливо. MinHash стискає множину до кількох десятків чисел: для кожної з `k` хеш-функцій запам'ятовує **найменший** хеш.

Чому це працює: найменший хеш об'єднання з однаковою ймовірністю належить будь-якому його елементу. Мінімуми двох множин збігаються саме тоді, коли цей елемент спільний, тобто з імовірністю, рівною подібності.

```js
const hash = (text, seed) => {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
};
const signature = (set, k) => Array.from({ length: k }, (_, seed) => Math.min(...[...set].map((x) => hash(x, seed * 7919))));
const similarity = (a, b) => a.filter((x, i) => x === b[i]).length / a.length;

const range = (from, to) => new Set(Array.from({ length: to - from }, (_, i) => `w${from + i}`));
const a = range(0, 300);
const b = range(100, 400);
const exact = a.intersection(b).size / a.union(b).size;
const estimate = similarity(signature(a, 400), signature(b, 400));
console.log(exact, Math.abs(estimate - exact) < 0.08);
```

```text
▶ 0.5 true
```

Похибка — близько `1/√k`: 400 чисел дають приблизно ±0,05. Так шукають майже однакові сторінки, новини й плагіат. Щоб не порівнювати всі пари, підписи ріжуть на смуги й порівнюють лише ті, де збіглася хоч одна смуга.

## Кілька способів зрозуміти

**1. Як хеш-таблиця, що забула ключі.** Хеш-таблиця зберігає ключ у кошику, щоб перевірити рівність. Фільтр Блума залишає лише позначку «у цей кошик щось потрапляло» — і в кількох кошиках одразу, щоб випадковий збіг був рідкісним. Без ключів не можна відрізнити «свій» збіг від чужого, звідси хибнопозитивні відповіді.

**2. Як відбитки на снігу.** Кожен перехожий залишає `k` слідів у випадкових місцях. Якщо хоч одного сліду конкретної людини немає — вона точно не проходила. Якщо всі є — можливо, проходила, а можливо, це сліди інших. Чим більше людей пройшло, тим частіше «всі сліди на місці» випадково.

**3. Як компроміс точність — пам'ять.** Точна відповідь на питання належності для довільних елементів вимагає зберігати щось, пропорційне розміру елементів. Дозволивши помилку `p` лише в один бік, отримуємо `1.44 · log₂(1/p)` біта на елемент незалежно від того, URL це чи хеш файлу.

**4. Як фільтр перед дорогими дверима.** Фільтр не замінює перевірку, а відсікає більшість безнадійних запитів. Якщо 99% запитів — до неіснуючих ключів, фільтр з похибкою 1% прибирає майже всі дорогі звернення, а решту перевіряють як звичайно.

### Ключовий приклад: чи бачили ми цю адресу — трьома способами

```js
const hash = (text, seed) => {
  let h = seed ^ 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const COUNT = 20_000;
const url = (i) => `https://site.test/page/${i}`;

const exact = new Set();
const prints = new Set();
const bits = new Uint8Array(COUNT * 1.25);
const M = bits.length * 8;
const places = (text) => {
  const a = hash(text, 1);
  const b = hash(text, 2) | 1;
  return Array.from({ length: 7 }, (_, i) => ((a + i * b) >>> 0) % M);
};
for (let i = 0; i < COUNT; i++) {
  exact.add(url(i));
  prints.add(hash(url(i), 1));
  for (const p of places(url(i))) bits[p >> 3] |= 1 << (p & 7);
}
const inBits = (text) => places(text).every((p) => bits[p >> 3] & (1 << (p & 7)));
const errors = (has) => {
  let missed = 0;
  let extra = 0;
  for (let i = 0; i < COUNT; i++) {
    if (!has(url(i))) missed++;
    if (has(url(i + COUNT))) extra++;
  }
  return `missed ${missed}, false alarms below 1.5%: ${extra / COUNT < 0.015}`;
};
console.log("set:   ", errors((text) => exact.has(text)), "| text alone, bytes:", [...exact].reduce((n, text) => n + text.length, 0));
console.log("hashes:", errors((text) => prints.has(hash(text, 1))), "| bytes at least:", COUNT * 4);
console.log("bloom: ", errors(inBits), "| bytes:", bits.length);
```

```text
▶ set:    missed 0, false alarms below 1.5%: true | text alone, bytes: 548890
▶ hashes: missed 0, false alarms below 1.5%: true | bytes at least: 80000
▶ bloom:  missed 0, false alarms below 1.5%: true | bytes: 25000
```

- **`Set` рядків** ✓ — точно; поки вистачає пам'яті, не вигадуйте нічого.
- **`Set` хешів** ✓ — без довгих рядків, помилки дуже рідкісні, можна видаляти.
- **Фільтр Блума** ✓ — найменше пам'яті, відома наперед частка помилок, видаляти не можна.

**Урок:** спершу скажіть, **що станеться через помилку**. Краулер пропустить сторінку — дрібниця. Відмовити людині, бо «пароль уже зламано», — теж терпимо. Списати гроші двічі — ні.

### Передбачте

1. Фільтр каже «немає». Чи варто перевіряти базу? 2. Об'єднали два фільтри через OR. Похибка зросла, спала чи та сама? 3. Додали той самий елемент сто разів. Скільки нових бітів?

*Міркування:* 1 — ні, це єдина точна відповідь. 2 — зросла: одиниць більше. 3 — жодного після першого разу.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| сприймати `has() === true` як точну відповідь | хибні рішення на хибнопозитивах | «можливо, є» → перевірити джерело |
| видаляти, обнуляючи біти | зникають інші елементи (хибнонегативні) | лічильний або cuckoo-фільтр |
| однакова або погана хеш-функція для всіх `k` | `k` позицій збігаються, похибка як для `k = 1` | подвійне хешування з незалежними h1, h2 |
| `h2` рівний 0 або парний при `m` — степені двійки | усі позиції однакові або половина бітів недосяжна | `h2 \| 1`, `m` — не степінь двійки або інша схема |
| `str.charCodeAt` замість байтів UTF-8 | різні рядки з однаковими молодшими байтами | `TextEncoder` або хеш по кодових одиницях повністю |
| множення 32-бітних чисел через `*` | втрата точності за межами 2^53 | `Math.imul` і `>>> 0` |
| додати більше елементів, ніж розраховано | похибка наближається до 100% | запас у `n` або масштабований фільтр |
| `k` «чим більше, тим краще» | біти заповнюються швидше, похибка росте | `k = (m/n) · ln 2` |
| об'єднувати фільтри з різними `m`, `k` чи хешами | безглуздий результат | лише однакові параметри |

## Шпаргалка

```js
add: for i < k: bits[(h1 + i·h2) mod m] = 1
has: усі k бітів 1 → «можливо»; хоч один 0 → «точно ні»; хибнонегативних немає
p ≈ (1 − e^(−kn/m))^k; k* = (m/n)·ln 2; m = −n·ln p / (ln 2)²
1% → 9.6 біта/елемент, k = 7; 0.1% → 14.4 біта, k = 10
біти: bits[i >> 3] & (1 << (i & 7)); хеш: FNV-1a з Math.imul, h2 | 1
видалення — лічильний/cuckoo; ріст — масштабований; об'єднання — OR
```

## Задачі для закріплення

У задачах доступні `fnv1a(str, seed)`, `BloomFilter(m, k)` (статичний `optimal(n, p)`, методи `positions`, `add`, `has`, властивості `count`, `bits`, `fillRatio`, `expectedFalsePositiveRate`, `toString()` — рядок бітів) і `fpRate(filter, probes, prefix)` — частка хибнопозитивних серед `probes` рядків `prefix-i`, яких не додавали.

### Рівень 1. Біти й хеші

**1.** Що виведе код?

```js
const bits = new Uint8Array(2);
const set = (i) => (bits[i >> 3] |= 1 << (i & 7));
const get = (i) => (bits[i >> 3] >> (i & 7)) & 1;
set(0);
set(3);
set(9);
console.log([...bits], get(3), get(4), get(9), bits.length * 8);
```

**2.** Що виведе код?

```js
console.log(fnv1a(""), fnv1a("a"), fnv1a("a") === fnv1a("a"), fnv1a("a") === fnv1a("a", 1), fnv1a("ab") !== fnv1a("ba"));
```

**3.** Що виведе код?

```js
const big = 0x01000193 * 0x811c9dc5;
console.log(big > Number.MAX_SAFE_INTEGER, Math.imul(0x811c9dc5, 0x01000193) >>> 0, (0x811c9dc5 * 0x01000193) >>> 0);
```

**4.** Що виведе код?

```js
console.log([..."ї"].length, "ї".length, encoder.encode("ї").length, [...encoder.encode("ї")], encoder.encode("😀").length);
```

**5.** Що виведе код?

```js
const f = new BloomFilter(10, 4);
const p = f.positions("hello");
console.log(p.length, p.every((i) => i >= 0 && i < 10), JSON.stringify(p) === JSON.stringify(f.positions("hello")), f.positions(42).join() === f.positions("42").join());
```

**6.** Що виведе код?

```js
const f = new BloomFilter(64, 1);
console.log(f.bits.length, f.toString().length, f.fillRatio, f.has("x"), f.expectedFalsePositiveRate);
```

**7.** Що виведе код?

```js
const m = 1024;
const k = 8;
const h1 = 100;
const badH2 = 512;
const goodH2 = 513;
const spread = (h2) => new Set(Array.from({ length: k }, (_, i) => (h1 + i * h2) % m)).size;
console.log(spread(0), spread(badH2), spread(goodH2), spread(256));
```

**8.** Що виведе код?

```js
const f = new BloomFilter(16, 2);
const before = f.toString();
f.add("a");
const ones = f.toString().split("").filter((b) => b === "1").length;
console.log(before, ones >= 1 && ones <= 2, f.has("a"));
```

**9.** Що виведе код?

```js
const f = new BloomFilter(1000, 3);
console.log(f.bits.byteLength, new BloomFilter(1001, 3).bits.byteLength, new BloomFilter(7, 3).bits.byteLength);
```

### Рівень 2. Додавання й перевірка

**10.** Що виведе код?

```js
const f = new BloomFilter(100, 3);
["apple", "banana", "cherry"].forEach((x) => f.add(x));
console.log(f.has("apple"), f.has("banana"), f.has("cherry"), f.count, f.toString().split("").filter((b) => b === "1").length <= 9);
```

**11.** Що виведе код?

```js
const f = new BloomFilter(1000, 5);
for (let i = 0; i < 100; i++) f.add(`word${i}`);
const allFound = Array.from({ length: 100 }, (_, i) => f.has(`word${i}`)).every(Boolean);
console.log(allFound, f.fillRatio < 0.5, fpRate(f, 10000) < 0.05);
```

**12.** Що виведе код?

```js
const f = new BloomFilter(8, 2);
for (const w of ["a", "b", "c", "d", "e", "f", "g", "h"]) f.add(w);
console.log(f.toString(), f.fillRatio, f.has("anything"), f.has("zzz"));
```

**13.** Що виведе код?

```js
const f = new BloomFilter(200, 3);
f.add("x");
const before = f.toString();
f.add("x");
f.add("x");
console.log(before === f.toString(), f.count, f.has("x"));
```

**14.** Що виведе код?

```js
const f = new BloomFilter(50, 3);
f.add(1).add("1").add(true).add(null);
console.log(f.has("true"), f.has("null"), f.has(1), f.has(undefined), f.has({}), f.has("[object Object]"));
```

**15.** Що виведе код?

```js
const f = new BloomFilter(500, 4);
f.add({ id: 1 });
console.log(f.has({ id: 2 }), f.has("[object Object]"));
const g = new BloomFilter(500, 4);
g.add(JSON.stringify({ id: 1 }));
console.log(g.has(JSON.stringify({ id: 2 })), g.has(JSON.stringify({ id: 1 })));
```

**16.** Що виведе код?

```js
const f = new BloomFilter(64, 3);
f.add("cat");
const pos = f.positions("cat");
const other = Array.from({ length: 100 }, (_, i) => `w${i}`).find((w) => f.positions(w).some((i) => pos.includes(i)));
f.add(other);
for (const i of pos) f.bits[i >> 3] &= ~(1 << (i & 7));
console.log(f.has("cat"), f.has(other), f.count);
```

**17.** Що виведе код?

```js
const f = new BloomFilter(300, 4);
const added = ["red", "green", "blue"];
added.forEach((c) => f.add(c));
const probes = ["red", "green", "blue", "yellow", "black"];
console.log(probes.map((c) => (f.has(c) ? "maybe" : "no")));
```

**18.** Що виведе код?

```js
const f = new BloomFilter(100, 3);
for (let i = 0; i < 10; i++) f.add(i);
console.log(f.count, f.expectedFalsePositiveRate.toFixed(4), Array.from({ length: 10 }, (_, i) => f.has(i)).every(Boolean));
```

### Рівень 3. Математика

**19.** Що виведе код?

```js
const f = BloomFilter.optimal(1000, 0.01);
console.log(f.m, f.k, (f.m / 1000).toFixed(2), f.bits.length);
```

**20.** Що виведе код?

```js
const p = (m, n, k) => (1 - Math.exp((-k * n) / m)) ** k;
const m = 10000;
const n = 1000;
const rates = [1, 3, 5, 7, 10, 15, 20].map((k) => [k, p(m, n, k).toFixed(4)]);
const best = Math.round((m / n) * Math.LN2);
console.log(rates, best);
```

**21.** Що виведе код?

```js
const bitsPerItem = (p) => -Math.log(p) / Math.LN2 ** 2;
console.log([0.5, 0.1, 0.01, 0.001].map((p) => bitsPerItem(p).toFixed(2)), (bitsPerItem(0.001) - bitsPerItem(0.01)).toFixed(2));
```

**22.** Що виведе код?

```js
const f = BloomFilter.optimal(5000, 0.02);
for (let i = 0; i < 5000; i++) f.add(`k${i}`);
const actual = fpRate(f, 50000, "q");
console.log(f.fillRatio.toFixed(2), f.expectedFalsePositiveRate.toFixed(3), Math.abs(actual - 0.02) < 0.01);
```

**23.** Що виведе код?

```js
const n = 1_000_000;
const avgUrl = 60;
const setBytes = n * (avgUrl * 2 + 40);
const bloomBytes = BloomFilter.optimal(n, 0.01).m / 8;
console.log((setBytes / 1e6).toFixed(0), (bloomBytes / 1e6).toFixed(2), Math.round(setBytes / bloomBytes));
```

**24.** Що виведе код?

```js
const pZero = (m, kn) => (1 - 1 / m) ** kn;
const approx = (m, kn) => Math.exp(-kn / m);
console.log(pZero(1000, 700).toFixed(4), approx(1000, 700).toFixed(4), (1 - approx(1000, 693)).toFixed(3));
```

**25.** Що виведе код?

```js
const runs = [100, 1000, 10000].map((n) => {
  const f = BloomFilter.optimal(n, 0.05);
  for (let i = 0; i < n; i++) f.add(`v${i}`);
  return [n, f.k, Math.round(f.m / n), Math.abs(fpRate(f, 20000, "w") - 0.05) < 0.02];
});
console.log(runs);
```

**26.** Що виведе код?

```js
const configs = [[1000, 0.1], [1000, 0.01], [100000, 0.01]].map(([n, p]) => {
  const f = BloomFilter.optimal(n, p);
  return `${n}/${p}: m=${f.m} k=${f.k}`;
});
console.log(configs);
```

**27.** Що виведе код?

```js
const f = new BloomFilter(1000, 7);
const rates = [50, 100, 143, 200, 400].map((n) => {
  f.count = n;
  return f.expectedFalsePositiveRate.toFixed(4);
});
console.log(rates);
```

### Рівень 4. Переповнення, об'єднання, застосування

**28.** Що виведе код?

```js
const f = BloomFilter.optimal(100, 0.01);
const snapshots = [];
let added = 0;
for (const n of [100, 300, 1000]) {
  for (; added < n; added++) f.add(`e${added}`);
  snapshots.push([n, f.fillRatio > 0.9, fpRate(f, 5000) > 0.5]);
}
console.log(snapshots);
```

**29.** Що виведе код?

```js
const a = new BloomFilter(256, 3);
const b = new BloomFilter(256, 3);
["x", "y"].forEach((v) => a.add(v));
["y", "z"].forEach((v) => b.add(v));
const union = new BloomFilter(256, 3);
union.bits = a.bits.map((byte, i) => byte | b.bits[i]);
const inter = new BloomFilter(256, 3);
inter.bits = a.bits.map((byte, i) => byte & b.bits[i]);
console.log(["x", "y", "z"].map((v) => union.has(v)), ["x", "y", "z"].map((v) => inter.has(v)));
```

**30.** Що виведе код?

```js
const seen = BloomFilter.optimal(1000, 0.001);
const queue = ["/a", "/b", "/a", "/c", "/b", "/d", "/a"];
const crawled = [];
for (const url of queue) {
  if (seen.has(url)) continue;
  seen.add(url);
  crawled.push(url);
}
console.log(crawled, seen.count);
```

**31.** Що виведе код?

```js
const filter = BloomFilter.optimal(1000, 0.01);
const disk = new Map();
for (let i = 0; i < 1000; i++) {
  disk.set(`key${i}`, i);
  filter.add(`key${i}`);
}
let diskReads = 0;
const get = (k) => {
  if (!filter.has(k)) return undefined;
  diskReads++;
  return disk.get(k);
};
const results = [];
for (let i = 0; i < 2000; i++) results.push(get(i % 2 ? `key${i % 1000}` : `missing${i}`));
console.log(results.filter((r) => r !== undefined).length, diskReads > 1000, diskReads < 1030);
```

**32.** Що виведе код?

```js
const oneHit = BloomFilter.optimal(1000, 0.01);
const cache = new Set();
const requests = ["img1", "img2", "img1", "img3", "img4", "img1", "img2", "img5"];
for (const r of requests) {
  if (cache.has(r)) continue;
  if (oneHit.has(r)) cache.add(r);
  else oneHit.add(r);
}
console.log([...cache], oneHit.count);
```

**33.** Що виведе код?

```js
const filters = [BloomFilter.optimal(100, 0.01)];
const add = (x) => {
  let last = filters.at(-1);
  if (last.count >= 100 * 2 ** (filters.length - 1)) {
    last = BloomFilter.optimal(100 * 2 ** filters.length, 0.01 / 2 ** filters.length);
    filters.push(last);
  }
  last.add(x);
};
const has = (x) => filters.some((f) => f.has(x));
for (let i = 0; i < 1000; i++) add(`s${i}`);
const allFound = Array.from({ length: 1000 }, (_, i) => has(`s${i}`)).every(Boolean);
let fp = 0;
for (let i = 0; i < 10000; i++) if (has(`t${i}`)) fp++;
console.log(filters.length, filters.map((f) => f.count), allFound, fp / 10000 < 0.03);
```

### Рівень 5. Нюанси

**34.** Що виведе код?

```js
const f = new BloomFilter(100, 3);
const words = ["Hello", "hello", "HELLO"];
f.add(words[0]);
console.log(words.map((w) => f.has(w)), f.has(words[0].toLowerCase()));
```

**35.** Що виведе код?

```js
const f = new BloomFilter(100, 3);
f.add("café");
console.log(f.has("café"), f.has("café"), "café" === "café", f.has("café".normalize()));
```

**36.** Що виведе код?

```js
const f = new BloomFilter(100, 3);
f.add(0);
console.log(f.has(-0), f.has("0"), f.has(0n), f.has(NaN), String(-0), String(0n));
```

**37.** Що виведе код?

```js
const f = new BloomFilter(80, 2);
f.add("x");
const copy = new BloomFilter(80, 2);
copy.bits = f.bits;
copy.add("y");
console.log(f.has("y"), f.count, copy.count);
const real = new BloomFilter(80, 2);
real.bits = f.bits.slice();
real.add("z");
console.log(f.has("z") === real.has("z") ? "shared" : "independent");
```

**38.** Що виведе код?

```js
const f = BloomFilter.optimal(10, 0.01);
const json = JSON.stringify({ m: f.m, k: f.k, bits: Buffer.from(f.bits).toString("base64") });
f.add("persist");
const saved = JSON.stringify({ m: f.m, k: f.k, bits: Buffer.from(f.bits).toString("base64") });
const data = JSON.parse(saved);
const restored = new BloomFilter(data.m, data.k);
restored.bits = new Uint8Array(Buffer.from(data.bits, "base64"));
console.log(json === saved, restored.has("persist"), restored.has("other"), data.bits.length);
```

**39.** Що виведе код?

```js
const f = new BloomFilter(100, 3);
f.add(" tag");
console.log(f.has("tag"), f.has(" tag".trim()), f.has(" tag"));
```

**40.** Що виведе код?

```js
const f = new BloomFilter(200, 3);
f.add(["a", "b"]);
console.log(f.has("a,b"), f.has(["a", "b"]), f.has(["a,b"]), String([["a"], "b"]));
```

### Рівень 6. Питання

**41.** Чому фільтр Блума може помилитися лише в один бік?

**42.** Як вибрати розмір фільтра і кількість хеш-функцій?

**43.** Чому в класичному фільтрі Блума не можна видаляти елементи і які є альтернативи?

**44.** Навіщо LSM-сховищам на кшталт LevelDB і RocksDB фільтри Блума?

**45.** Чим фільтр Блума відрізняється від `Set` і хеш-таблиці і коли його використовувати?

**46.** Чому достатньо двох хеш-функцій замість k незалежних?

### Рівень 7. Практика

**47.** Реалізуйте `CountingBloomFilter(m, k)` з 4-бітними лічильниками, упакованими по два в байт (`Uint8Array` довжиною `ceil(m / 2)`), методами `add`, `remove` (повертає `false` і нічого не змінює, якщо елемент точно відсутній), `has` і насиченням лічильника на 15 (не переповнювати). Покажіть, що після видалення елемента інші залишаються, а видалений зникає.

**48.** Порівняйте експериментально фільтри для 20 000 елементів з похибкою 1% при різних `k` (від 1 до 14) і однаковому `m`: виміряйте фактичну частку хибнопозитивних на 100 000 перевірках і заповненість. Знайдіть `k` з мінімальною похибкою і порівняйте з формулою `(m/n) · ln 2`.

**49.** Реалізуйте **розділений** (blocked) фільтр Блума: масив `Uint32Array`, поділений на блоки по 16 слів (512 біт — розмір кеш-лінії); перший хеш вибирає блок, а всі `k` бітів ставляться всередині цього блоку. Порівняйте частку хибнопозитивних з класичним фільтром того самого розміру й кількість різних «кеш-ліній», яких торкається одна перевірка.

**50.** Реалізуйте **Count-Min Sketch** — ймовірнісний підрахунок частот: `depth` рядків по `width` лічильників у `Uint32Array`, кожен рядок зі своїм хешем; `add(item, count = 1)` збільшує по одному лічильнику в кожному рядку, `estimate(item)` повертає мінімум. Перевірте на потоці зі степеневим розподілом: оцінки ніколи не менші за точні частоти, а для популярних елементів відносна похибка мала.

### Рівень 8. Глибше

**51.** Скільки пам'яті фільтр потребує для 10 мільйонів елементів і похибки 0,1 %?

```js
const m = (-1e7 * Math.log(0.001)) / Math.LN2 ** 2;
console.log((m / 8 / 1e6).toFixed(1), "MB,", Math.round((m / 1e7) * Math.LN2), "hashes");
```

**52.** Оцініть кількість елементів за часткою одиниць.

```js
const estimate = (m, k, ones) => Math.round((-m / k) * Math.log(1 - ones / m));
console.log(estimate(10_000, 7, 5034));
```

**53.** Чому не можна зменшити фільтр удвічі, просто відкинувши половину?

**54.** У якій частці запитів фільтр із похибкою 1 % рятує диск, якщо 90 % ключів відсутні?

```js
console.log((0.9 * 0.99).toFixed(3));
```

**55.** Чому послідовність «найдовша серія нулів» не залежить від повторів?

**56.** Приблизний підрахунок частот (Count-Min) на трьох рядках.

```js
const h = (s, r) => {
  let x = r * 7919;
  for (const c of s) x = (x * 31 + c.charCodeAt(0)) % 1_000_003;
  return x % 50;
};
const t = [1, 2, 3].map(() => Array(50).fill(0));
const words = "a b a c a b d a".split(" ");
for (const w of words) t.forEach((row, r) => row[h(w, r + 1)]++);
console.log(["a", "b", "z"].map((w) => Math.min(...t.map((row, r) => row[h(w, r + 1)]))));
```

**57.** Чому видалення невідомого елемента небезпечне для фільтра зозулі?

**58.** У підписах зі 100 чисел збіглося 80. Яка оцінка подібності й похибка?

### Відповіді

1. `▶ [ 9, 2 ] 1 0 1 16`

2. `▶ 2872998923 444641715 true false true`

3. `▶ true 84696351 84696352`

4. `▶ 1 1 2 [ 209, 151 ] 4`

5. `▶ 4 true true true`

6. `▶ 8 64 0 false 0`

7. `▶ 1 2 8 4`

8. `▶ 0000000000000000 true true`

9. `▶ 125 126 1`

10. `▶ true true true 3 true`

11. `▶ true true true`

12. `▶ 11111110 0.875 false true`

13. `▶ true 3 true`

14. `▶ true true true false false false`

15. Результат:

   ```text
   ▶ true true
   ▶ false true
   ```

16. `▶ false false 2`

17. `▶ [ 'maybe', 'maybe', 'maybe', 'no', 'no' ]`

18. `▶ 10 0.0174 true`

19. `▶ 9586 7 9.59 1199`

20. Результат:

   ```text
   ▶ [
   ▶   [ 1, '0.0952' ],
   ▶   [ 3, '0.0174' ],
   ▶   [ 5, '0.0094' ],
   ▶   [ 7, '0.0082' ],
   ▶   [ 10, '0.0102' ],
   ▶   [ 15, '0.0227' ],
   ▶   [ 20, '0.0546' ]
   ▶ ] 7
   ```

21. `▶ [ '1.44', '4.79', '9.59', '14.38' ] 4.79`

22. `▶ 0.52 0.020 true`

23. `▶ 160 1.20 134`

24. `▶ 0.4964 0.4966 0.500`

25. `▶ [ [ 100, 4, 6, true ], [ 1000, 4, 6, true ], [ 10000, 4, 6, true ] ]`

26. Результат:

   ```text
   ▶ [
   ▶   '1000/0.1: m=4793 k=3',
   ▶   '1000/0.01: m=9586 k=7',
   ▶   '100000/0.01: m=958506 k=7'
   ▶ ]
   ```

27. `▶ [ '0.0002', '0.0082', '0.0405', '0.1378', '0.6446' ]`

28. `▶ [ [ 100, false, false ], [ 300, true, false ], [ 1000, true, true ] ]`

29. `▶ [ true, true, true ] [ false, true, false ]`

30. `▶ [ '/a', '/b', '/c', '/d' ] 4`

31. `▶ 1000 true true`

32. `▶ [ 'img1', 'img2' ] 5`

33. `▶ 4 [ 100, 200, 400, 300 ] true true`

34. `▶ [ true, false, false ] false`

35. `▶ true false false true`

36. `▶ true true true false 0 0`

37. Результат:

   ```text
   ▶ true 1 1
   ▶ independent
   ```

38. `▶ false true false 16`

39. `▶ false false true`

40. `▶ true true true a,b`

41. При додаванні елемента всі k бітів, обраних його хеш-функціями, встановлюються в 1, а в класичному фільтрі біти ніколи не скидаються в 0. Тому для доданого елемента всі його біти гарантовано одиниці, і перевірка завжди відповідає «можливо, є» — хибнонегативних відповідей немає. Для недоданого елемента його k позицій могли бути встановлені іншими елементами: кожен біт одиниця з імовірністю приблизно 1 − e^(−kn/m), і якщо випадково одиниці всі k, фільтр відповідає «можливо, є», хоча елемента немає, — це хибнопозитивна відповідь. Якщо ж хоч один біт нуль, елемент точно ніколи не додавали, бо інакше біт був би одиницею. Ця асиметрія і визначає застосування: «ні» від фільтра надійне й дозволяє пропустити дорогу перевірку, а «так» — лише привід цю перевірку виконати. Якщо дозволити скидати біти (наївне видалення), з'являться й хибнонегативні відповіді, і фільтр втратить головну гарантію.

42. Відправна точка — очікувана кількість елементів n і допустима частка хибнопозитивних p. Оптимальний розмір масиву m = −n · ln p / (ln 2)², тобто приблизно 1.44 · log₂(1/p) біта на елемент: 4.8 біта для 10%, 9.6 для 1%, 14.4 для 0.1%; розмір самих елементів значення не має. Оптимальна кількість хеш-функцій k = (m / n) · ln 2: для 1% це 7, для 0.1% — 10. Логіка k така: більше хешів дають більше бітів на перевірку, що зменшує ймовірність випадкового збігу всіх, але й швидше заповнюють масив; оптимум досягається, коли рівно половина бітів одиниці. Якщо k занадто мале, перевірка надто слабка; якщо занадто велике — масив переповнюється, і похибка росте, а кожна операція стає повільнішою. n варто брати із запасом, бо при перевищенні похибка росте дуже швидко; якщо n заздалегідь невідоме, використовують масштабований фільтр.

43. Кожен біт може бути спільним для багатьох елементів: біт став одиницею тому, що на нього відобразився хоча б один із доданих елементів, але фільтр не пам'ятає, який саме і скільки їх. Якщо при видаленні скинути біти елемента в нуль, ті з них, що належали й іншим елементам, теж зникнуть, і для тих елементів фільтр почне відповідати «точно немає» — з'являться хибнонегативні відповіді, а це руйнує головну гарантію. Альтернативи: лічильний фільтр Блума замість бітів зберігає невеликі лічильники (зазвичай 4 біти): додавання збільшує, видалення зменшує, а перевірка дивиться, чи всі лічильники ненульові; ціна — у кілька разів більше пам'яті і ризик переповнення лічильника. Фільтр зозулі зберігає короткі відбитки елементів у таблиці зі зозулиним хешуванням і підтримує видалення при меншій пам'яті для малих похибок. Можна також періодично перебудовувати фільтр з актуальної множини або використовувати два фільтри з ротацією (старий і новий), якщо видалення потрібні лише для старіння.

44. LSM-дерево зберігає дані в кількох відсортованих незмінних файлах (SSTable) на різних рівнях, і пошук ключа в найгіршому випадку мусить заглянути в кожен файл, що може його містити, — а це читання з диска. Більшість таких перевірок марні: ключ лежить лише в одному файлі або його немає взагалі. Тому для кожної SSTable будують фільтр Блума з її ключів і тримають його в пам'яті. Перед читанням файлу перевіряють фільтр: якщо він каже «точно немає», файл пропускають без жодного звернення до диска. При 10 бітах на ключ (похибка близько 1%) пошук відсутнього ключа майже ніколи не читає диск, а пошук наявного — читає зайвий файл лише в 1% випадків на кожен файл. Фільтри компактні (кілька відсотків від розміру даних), а SSTable незмінні, тож видалення з фільтра не потрібне — фільтр будується один раз при записі файлу і відкидається разом з ним після компактизації. Те саме роблять Cassandra, HBase, Bigtable.

45. `Set` і хеш-таблиця зберігають самі елементи (або посилання на них) разом зі службовою структурою, тому відповідають точно, дозволяють видалення й перебір, але займають пам'ять, пропорційну розміру елементів: мільйон URL — десятки мегабайтів. Фільтр Блума зберігає лише масив бітів фіксованого розміру, приблизно 10 бітів на елемент для похибки 1% незалежно від довжини елементів, — це в десятки разів менше. Натомість він відповідає лише «точно немає» або «можливо, є», не дозволяє отримати елементи, порахувати точну кількість унікальних чи видалити елемент (у класичному варіанті). Використовувати його варто, коли множина велика, пам'ять обмежена (зокрема треба тримати в оперативній пам'яті підсумок даних з диска чи передавати по мережі), більшість перевірок дають «ні», а хибнопозитивну відповідь можна дешево перевірити іншим способом або вона не критична. Якщо множина маленька, потрібна точність, видалення чи перелік елементів — краще звичайний `Set`.

46. Кірш і Міценмахер показали, що позиції виду g_i(x) = h1(x) + i · h2(x) mod m для i від 0 до k − 1 дають асимптотично ту саму ймовірність хибнопозитивних відповідей, що й k справді незалежних хеш-функцій, якщо h1 і h2 незалежні й добре перемішують. Це економить обчислення: замість k проходів по елементу потрібні два, а решта позицій — одне множення й додавання. Важливо, щоб h2 не дорівнювала нулю (інакше всі k позицій однакові) і була взаємно простою з m, щоб позиції не зациклювалися на малій підмножині бітів: якщо m — степінь двійки, h2 роблять непарною (h2 | 1), або беруть m простим. Також h1 і h2 мають бути різними функціями чи однією функцією з різними початковими значеннями (seed), а не, наприклад, двома половинами слабкого хешу. На практиці беруть швидкі некриптографічні хеші — MurmurHash3, xxHash, FNV-1a — і отримують обидва значення з одного 64- чи 128-бітного результату.

47. Один з розв'язків:

   ```js
   class CountingBloomFilter {
     constructor(m, k) {
       this.m = m;
       this.k = k;
       this.cells = new Uint8Array(Math.ceil(m / 2));
       this.saturated = 0;
     }

     positions(item) {
       const s = String(item);
       const h1 = fnv1a(s);
       const h2 = fnv1a(s, 0x9747b28c) | 1;
       return Array.from({ length: this.k }, (_, i) => ((h1 + Math.imul(i, h2)) >>> 0) % this.m);
     }

     #get(i) {
       const byte = this.cells[i >> 1];
       return i & 1 ? byte >> 4 : byte & 0x0f;
     }

     #put(i, v) {
       const idx = i >> 1;
       this.cells[idx] = i & 1 ? (this.cells[idx] & 0x0f) | (v << 4) : (this.cells[idx] & 0xf0) | v;
     }

     add(item) {
       for (const i of new Set(this.positions(item))) {
         const v = this.#get(i);
         if (v === 15) this.saturated++;
         else this.#put(i, v + 1);
       }
       return this;
     }

     has(item) {
       return this.positions(item).every((i) => this.#get(i) > 0);
     }

     remove(item) {
       if (!this.has(item)) return false;
       for (const i of new Set(this.positions(item))) {
         const v = this.#get(i);
         if (v < 15) this.#put(i, v - 1);
       }
       return true;
     }
   }

   const f = new CountingBloomFilter(2000, 5);
   const words = Array.from({ length: 150 }, (_, i) => `w${i}`);
   words.forEach((w) => f.add(w));
   const removed = f.remove("w7");
   const othersOk = words.filter((w) => w !== "w7").every((w) => f.has(w));
   const gone = f.has("w7");
   const removeMissing = f.remove("never-added-xyz");
   const hot = new CountingBloomFilter(16, 1);
   for (let i = 0; i < 20; i++) hot.add("same");
   console.log(removed, othersOk, gone, removeMissing, f.cells.length, hot.saturated, hot.has("same"));
   ```

   Перевірка:

   ```text
   ▶ true true false false 1000 5 true
   ```

48. Один з розв'язків:

   ```js
   const n = 20000;
   const m = BloomFilter.optimal(n, 0.01).m;
   const rows = [];
   for (const k of [1, 2, 3, 5, 7, 9, 11, 14]) {
     const f = new BloomFilter(m, k);
     for (let i = 0; i < n; i++) f.add(`item:${i}`);
     rows.push({ k, fp: fpRate(f, 100000, "absent"), fill: f.fillRatio });
   }
   const best = rows.reduce((a, b) => (b.fp < a.fp ? b : a));
   const formulaK = (m / n) * Math.LN2;
   console.log(rows.map((r) => `k=${r.k} fp=${r.fp.toFixed(4)} fill=${r.fill.toFixed(2)}`), best.k, formulaK.toFixed(2), Math.abs(best.k - formulaK) <= 2);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'k=1 fp=0.1008 fill=0.10',
   ▶   'k=2 fp=0.0360 fill=0.19',
   ▶   'k=3 fp=0.0193 fill=0.27',
   ▶   'k=5 fp=0.0109 fill=0.41',
   ▶   'k=7 fp=0.0101 fill=0.52',
   ▶   'k=9 fp=0.0115 fill=0.61',
   ▶   'k=11 fp=0.0147 fill=0.68',
   ▶   'k=14 fp=0.0249 fill=0.77'
   ▶ ] 7 6.64 true
   ```

49. Один з розв'язків:

   ```js
   class BlockedBloomFilter {
     constructor(m, k) {
       this.blocks = Math.max(1, Math.ceil(m / 512));
       this.k = k;
       this.words = new Uint32Array(this.blocks * 16);
     }

     #locate(item) {
       const s = String(item);
       const h1 = fnv1a(s);
       const h2 = fnv1a(s, 0x9747b28c);
       const h3 = fnv1a(s, 0x5bd1e995) | 1;
       const block = h1 % this.blocks;
       const bits = [];
       for (let i = 0; i < this.k; i++) bits.push(((h2 + Math.imul(i, h3)) >>> 0) % 512);
       return { block, bits };
     }

     add(item) {
       const { block, bits } = this.#locate(item);
       for (const b of bits) this.words[block * 16 + (b >> 5)] |= 1 << (b & 31);
     }

     has(item) {
       const { block, bits } = this.#locate(item);
       return bits.every((b) => (this.words[block * 16 + (b >> 5)] >>> (b & 31)) & 1);
     }

     linesTouched() {
       return 1;
     }
   }

   const n = 20000;
   const classic = BloomFilter.optimal(n, 0.01);
   const blocked = new BlockedBloomFilter(classic.m, classic.k);
   for (let i = 0; i < n; i++) {
     classic.add(`id${i}`);
     blocked.add(`id${i}`);
   }
   let fpBlocked = 0;
   for (let i = 0; i < 100000; i++) if (blocked.has(`nope${i}`)) fpBlocked++;
   const fpClassic = fpRate(classic, 100000, "nope");
   const classicLines = new Set(classic.positions("id1").map((p) => p >> 9)).size;
   const allFound = Array.from({ length: n }, (_, i) => blocked.has(`id${i}`)).every(Boolean);
   console.log(fpClassic.toFixed(4), (fpBlocked / 100000).toFixed(4), allFound, classicLines, blocked.linesTouched("id1"), fpBlocked / 100000 < 0.03);
   ```

   Перевірка:

   ```text
   ▶ 0.0106 0.0139 true 7 1 true
   ```

50. Один з розв'язків:

   ```js
   class CountMinSketch {
     constructor(width, depth) {
       this.width = width;
       this.depth = depth;
       this.table = new Uint32Array(width * depth);
     }

     #index(item, row) {
       return row * this.width + (fnv1a(String(item), (0x811c9dc5 + Math.imul(row, 0x9e3779b1)) >>> 0) % this.width);
     }

     add(item, count = 1) {
       for (let r = 0; r < this.depth; r++) this.table[this.#index(item, r)] += count;
     }

     estimate(item) {
       let min = Infinity;
       for (let r = 0; r < this.depth; r++) min = Math.min(min, this.table[this.#index(item, r)]);
       return min;
     }
   }

   let seed = 3;
   const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
   const sketch = new CountMinSketch(1000, 5);
   const exact = new Map();
   for (let i = 0; i < 100000; i++) {
     const item = `page${Math.floor(1 / (rand() * 0.999 + 0.001))}`;
     sketch.add(item);
     exact.set(item, (exact.get(item) ?? 0) + 1);
   }
   const neverUnder = [...exact].every(([item, c]) => sketch.estimate(item) >= c);
   const top = [...exact].sort((a, b) => b[1] - a[1]).slice(0, 5);
   const relErr = top.map(([item, c]) => (sketch.estimate(item) - c) / c);
   console.log(exact.size, neverUnder, top.map(([item, c]) => `${item}:${c}`), relErr.every((e) => e < 0.05), sketch.table.byteLength);
   ```

   Перевірка:

   ```text
   ▶ 464 true [
   ▶   'page1:50114',
   ▶   'page2:16839',
   ▶   'page3:8334',
   ▶   'page4:4949',
   ▶   'page5:3356'
   ▶ ] true 20000
   ```

51. `▶ 18.0 MB, 10 hashes`

52. `▶ 1000`

   З формули заповнення: `ones/m = 1 − e^(−kn/m)`. Тут виходить близько тисячі.

53. Відкинувши біти, загубимо частину елементів. Але **скласти** половини через OR можна, якщо розмір — степінь двійки: остача за `m/2` веде саме туди. Похибка зросте.

54. `▶ 0.891`

55. Той самий елемент дає той самий хеш, а максимум від повторення не змінюється.

56. `▶ [ 4, 2, 0 ]`

   Мінімум по рядках: зіткнення можуть лише завищити, ніколи не занизити.

57. Воно може стерти такий самий відбиток **іншого**, справжнього елемента. З'явиться хибне «немає», чого фільтр обіцяв не робити.

58. Близько 0,8 з похибкою порядку `1/√100 = 0,1`. Точніше стандартне відхилення: `√(0,8·0,2/100) = 0,04`.
