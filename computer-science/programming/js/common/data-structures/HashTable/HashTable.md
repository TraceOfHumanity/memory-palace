# Хеш-таблиця — ключ → значення за O(1)

Хеш-таблиця зберігає пари «ключ → значення» і знаходить значення за ключем у середньому за O(1), незалежно від кількості записів. Ідея: **хеш-функція** перетворює ключ на число, а число — на номер комірки (**кошика**, bucket) масиву; шукати треба лише в одному кошику, а не в усій колекції. Різні ключі іноді потрапляють в один кошик — це **колізії**, і спосіб їх розв'язання (ланцюжки чи відкрита адресація) визначає реалізацію. На хеш-таблицях побудовані `Map`, `Set`, звичайні об'єкти JavaScript (у словниковому режимі), індекси баз даних, кеші, дедуплікація, підрахунок частот і половина задач на співбесідах. У JavaScript власну хеш-таблицю писати майже ніколи не треба — є `Map` і `Set`, — але розуміння її устрою пояснює, чому вони швидкі, коли вони повільні, чому ключі-об'єкти порівнюються за посиланням і як атакують сервери через колізії.

Пов'язані нотатки: [Map.md](../Map/Map.md), [Set.md](../Set/Set.md), [Object.md](../Object/Object.md), [WeakMap.md](../WeakMap/WeakMap.md), [LinkedList.md](../LinkedList/LinkedList.md), [BloomFilter.md](../BloomFilter/BloomFilter.md), [LRU-cache.md](../LRU-cache/LRU-cache.md), [rabin-karp.md](../../../../../algorithms/strings/rabin-karp.md).

## 1. Ідея

Масив дає доступ за індексом за O(1). Якщо перетворити ключ на індекс, отримаємо доступ за ключем за O(1):

```text
"apple" ──hash──▶ 93_029_210 ──mod 8──▶ 2 ──▶ buckets[2] = [["apple", 3]]
```

Три складники:

1. **Хеш-функція** `hash(key) → ціле число`: детермінована (той самий ключ — те саме число), швидка, рівномірно розподіляє ключі.
2. **Відображення в індекс** `index = hash mod capacity` (або `hash & (capacity - 1)`, якщо ємність — степінь двійки).
3. **Стратегія колізій**: що робити, коли два ключі отримали один індекс.

```js
const capacity = 8;
const hash = (str) => {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
};
for (const key of ["apple", "banana", "cherry", "date", "fig"]) console.log(key, hash(key), hash(key) % capacity);
```

```text
▶ apple 93029210 2
▶ banana 2898612069 5
▶ cherry 2933454233 1
▶ date 3076014 6
▶ fig 101380 4
```

## 2. Хеш-функції

### Вимоги

- **Детермінованість**: `a` дорівнює `b` ⇒ `hash(a) === hash(b)`. Обернене не обов'язкове: різні ключі можуть мати однаковий хеш.
- **Рівномірність**: ключі розподіляються по кошиках рівно, навіть якщо самі ключі схожі (`user1`, `user2`, ...).
- **Лавинний ефект**: зміна одного біта ключа змінює приблизно половину бітів хешу — тоді схожі ключі не збираються в одних кошиках.
- **Швидкість**: хеш рахується при кожній операції.

Для хеш-таблиць не потрібна криптографічна стійкість (SHA-256 занадто повільна), але потрібен захист від навмисних колізій — див. розділ 7.

### Поліноміальний хеш і FNV-1a

Класичний рядковий хеш — поліном від кодів символів: `h = h * 31 + code` (Java `String.hashCode`). FNV-1a — XOR з байтом, потім множення на просте число; добре перемішує біти й простий у реалізації. `Math.imul` множить як 32-бітні цілі (без втрати точності, яка буває в звичайному `*` для великих чисел), а `>>> 0` робить результат беззнаковим.

```js
const poly31 = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h >>> 0;
};
const fnv1a = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};
console.log(poly31("abc"), poly31("abd"), fnv1a("abc"), fnv1a("abd"));
console.log((fnv1a("abc") ^ fnv1a("abd")).toString(2).replace(/0/g, "").length);
console.log(poly31("Aa") === poly31("BB"), fnv1a("Aa") === fnv1a("BB"));
```

```text
▶ 96354 96355 440920331 524808426
▶ 9
▶ true false
```

Останній рядок — відома колізія поліноміального хешу: `"Aa"` і `"BB"` дають однаковий `hashCode` (бо `65·31 + 97 = 66·31 + 66`). Тому з них можна скласти скільки завгодно рядків з однаковим хешем — основа атак на хеш-таблиці.

### Рівномірність на практиці

```js
const fnv1a = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
};
const sumCodes = (s) => [...s].reduce((h, c) => h + c.charCodeAt(0), 0);
const spread = (hashFn, buckets = 16) => {
  const counts = new Array(buckets).fill(0);
  for (let i = 0; i < 1600; i++) counts[hashFn(`user${i}`) % buckets]++;
  return [Math.min(...counts), Math.max(...counts)];
};
console.log("fnv1a:", spread(fnv1a), "sum of codes:", spread(sumCodes));
```

```text
▶ fnv1a: [ 94, 104 ] sum of codes: [ 74, 126 ]
```

Сума кодів — погана хеш-функція: перестановки символів дають той самий хеш (`"ab"` і `"ba"`), а схожі ключі групуються.

### Хешування чисел і складених ключів

Цілі числа часто хешують «перемішуванням бітів» (наприклад, множенням на велике непарне число й зсувом — мультиплікативне хешування). Складений ключ (`[x, y]`, об'єкт з полями) хешують, комбінуючи хеші полів: `h = h * 31 + hash(field)`. Важливо, щоб хеш залежав від **усіх** полів, які беруть участь у порівнянні на рівність.

```js
const hashPoint = (x, y) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
console.log(hashPoint(1, 2), hashPoint(2, 1), hashPoint(1, 2) === hashPoint(1, 2));
```

```text
▶ 103314787 166373413 true
```

## 3. Колізії

Колізії неминучі: ключів незліченно, кошиків скінченно (принцип Діріхле). Більше того, вони з'являються набагато раніше, ніж здається: за **парадоксом днів народження** серед лише 23 людей ймовірність збігу днів народження — понад 50%. Для таблиці з `m` кошиками перша колізія очікується вже після приблизно `√(πm/2)` ключів.

```js
const firstCollision = (m, trials = 2000) => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) % m;
  let total = 0;
  for (let t = 0; t < trials; t++) {
    const seen = new Set();
    let k = 0;
    for (;;) {
      k++;
      const b = rand();
      if (seen.has(b)) break;
      seen.add(b);
    }
    total += k;
  }
  return Math.round(total / trials);
};
console.log(firstCollision(365), Math.round(Math.sqrt((Math.PI * 365) / 2)) + 1, firstCollision(1_000_000) < 2000);
```

```text
▶ 25 25 true
```

### Ланцюжки (separate chaining)

Кожен кошик — список (зв'язний список або масив) пар з однаковим індексом. Пошук: обчислити індекс і пройти коротенький список. Просто реалізувати, видалення тривіальне, таблиця працює навіть при коефіцієнті заповнення більше 1, але кожен запис — окремий вузол (пам'ять, локальність кешу).

```js
class ChainedHashMap {
  #buckets;
  #size = 0;

  constructor(capacity = 8) {
    this.#buckets = Array.from({ length: capacity }, () => []);
  }

  #hash(key) {
    const s = String(key);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return (h >>> 0) % this.#buckets.length;
  }

  set(key, value) {
    const bucket = this.#buckets[this.#hash(key)];
    const entry = bucket.find((e) => e[0] === key);
    if (entry) entry[1] = value;
    else {
      bucket.push([key, value]);
      this.#size++;
      if (this.#size / this.#buckets.length > 0.75) this.#resize(this.#buckets.length * 2);
    }
    return this;
  }

  get(key) {
    return this.#buckets[this.#hash(key)].find((e) => e[0] === key)?.[1];
  }

  has(key) {
    return this.#buckets[this.#hash(key)].some((e) => e[0] === key);
  }

  delete(key) {
    const bucket = this.#buckets[this.#hash(key)];
    const i = bucket.findIndex((e) => e[0] === key);
    if (i < 0) return false;
    bucket[i] = bucket.at(-1);
    bucket.pop();
    this.#size--;
    return true;
  }

  #resize(capacity) {
    const old = this.#buckets;
    this.#buckets = Array.from({ length: capacity }, () => []);
    for (const bucket of old) for (const [k, v] of bucket) this.#buckets[this.#hash(k)].push([k, v]);
  }

  get size() {
    return this.#size;
  }

  get capacity() {
    return this.#buckets.length;
  }

  get longestChain() {
    return Math.max(...this.#buckets.map((b) => b.length));
  }
}

const cm = new ChainedHashMap(4);
for (let i = 0; i < 20; i++) cm.set(`key${i}`, i);
cm.set("key3", 333);
console.log(cm.get("key3"), cm.get("nope"), cm.has("key19"), cm.delete("key0"), cm.delete("key0"), cm.size, cm.capacity, cm.longestChain <= 4);
```

```text
▶ 333 undefined true true false 19 32 true
```

Зверніть увагу на `resize`: при зміні ємності змінюються індекси **всіх** ключів (`hash mod capacity`), тому всі записи перехешовуються — O(n). Але завдяки подвоєнню ємності це трапляється рідко, і амортизована вартість вставки лишається O(1).

### Відкрита адресація

Усі записи лежать прямо в масиві. Якщо кошик зайнятий іншим ключем, шукаємо наступний вільний за правилом **зондування**:

- **лінійне**: `i, i+1, i+2, ...` — найкраща локальність кешу, але утворюються **кластери**: суцільні зайняті ділянки ростуть і подовжують пошук;
- **квадратичне**: `i, i+1, i+4, i+9, ...` — менше первинної кластеризації;
- **подвійне хешування**: крок = `hash2(key)` — ключі з однаковим першим хешем ідуть різними шляхами.

Пошук іде, поки не знайдемо ключ або **порожню** комірку. Тому видалення не може просто очистити комірку — це розірвало б ланцюжок зондування для ключів, що лежать далі. Замість цього ставлять **надгробок** (tombstone): комірка вважається вільною для вставки, але не зупиняє пошук. Надгробки накопичуються, тож таблицю періодично перебудовують.

```js
const TOMBSTONE = Symbol("tombstone");
class LinearProbingMap {
  #keys;
  #values;
  #size = 0;
  #used = 0;
  probes = 0;

  constructor(capacity = 8) {
    this.#keys = new Array(capacity);
    this.#values = new Array(capacity);
  }

  #hash(key) {
    const s = String(key);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return (h >>> 0) & (this.#keys.length - 1);
  }

  #find(key) {
    const mask = this.#keys.length - 1;
    let firstFree = -1;
    for (let i = this.#hash(key); ; i = (i + 1) & mask) {
      this.probes++;
      const k = this.#keys[i];
      if (k === undefined) return [false, firstFree >= 0 ? firstFree : i];
      if (k === TOMBSTONE) {
        if (firstFree < 0) firstFree = i;
      } else if (k === key) return [true, i];
    }
  }

  set(key, value) {
    const [found, i] = this.#find(key);
    if (!found) {
      if (this.#keys[i] === undefined) this.#used++;
      this.#keys[i] = key;
      this.#size++;
    }
    this.#values[i] = value;
    if (this.#used / this.#keys.length > 0.5) this.#rebuild(this.#size * 4 > this.#keys.length ? this.#keys.length * 2 : this.#keys.length);
    return this;
  }

  get(key) {
    const [found, i] = this.#find(key);
    return found ? this.#values[i] : undefined;
  }

  delete(key) {
    const [found, i] = this.#find(key);
    if (!found) return false;
    this.#keys[i] = TOMBSTONE;
    this.#values[i] = undefined;
    this.#size--;
    return true;
  }

  #rebuild(capacity) {
    const keys = this.#keys;
    const values = this.#values;
    this.#keys = new Array(capacity);
    this.#values = new Array(capacity);
    this.#size = this.#used = 0;
    keys.forEach((k, i) => {
      if (k !== undefined && k !== TOMBSTONE) this.set(k, values[i]);
    });
  }

  get size() {
    return this.#size;
  }

  get capacity() {
    return this.#keys.length;
  }
}

const lp = new LinearProbingMap();
for (let i = 0; i < 10; i++) lp.set(i, i * i);
lp.delete(3);
lp.delete(4);
console.log(lp.get(9), lp.get(3), lp.size, lp.capacity, lp.set(3, "again").get(3), lp.size);
```

```text
▶ 81 undefined 8 32 again 9
```

### Ланцюжки проти відкритої адресації

| | Ланцюжки | Відкрита адресація |
|---|---|---|
| пам'ять | вузол на запис | лише масив, без вузлів |
| кеш процесора | гірше (стрибки по вузлах) | краще (сусідні комірки) |
| коефіцієнт заповнення | може бути > 1 | має бути < 1 (зазвичай ≤ 0.5–0.7) |
| видалення | просте | надгробки або зсув записів |
| деградація | довгі ланцюжки | кластери, різке падіння при α → 1 |
| де | Java `HashMap` (ланцюжки, з деревами при переповненні) | V8 `Map`/`Set`/словники, Python `dict`, Rust `HashMap` (SwissTable), Go |

## 4. Коефіцієнт заповнення і зміна розміру

**Коефіцієнт заповнення** (load factor) α = кількість записів / кількість кошиків. Від нього залежить середня довжина пошуку:

- ланцюжки: успішний пошук ≈ `1 + α/2`, невдалий ≈ `α` перевірок;
- лінійне зондування: успішний ≈ `½(1 + 1/(1 − α))`, невдалий ≈ `½(1 + 1/(1 − α)²)` — при α = 0.9 невдалий пошук займає вже ~50 перевірок.

Тому таблиця при перевищенні порогу (0.75 для ланцюжків у Java, близько 0.5–0.875 для відкритої адресації) **подвоює** ємність і перехешовує все. Подвоєння дає амортизовану O(1) вставку, як у динамічного масиву. Деякі таблиці також **зменшуються**, коли α стає замалим, щоб не тримати порожню пам'ять.

```js
const expectedProbes = (alpha) => [0.5 * (1 + 1 / (1 - alpha)), 0.5 * (1 + 1 / (1 - alpha) ** 2)].map((x) => +x.toFixed(1));
console.log([0.25, 0.5, 0.75, 0.9, 0.99].map((a) => [a, ...expectedProbes(a)]));
```

```text
▶ [
▶   [ 0.25, 1.2, 1.4 ],
▶   [ 0.5, 1.5, 2.5 ],
▶   [ 0.75, 2.5, 8.5 ],
▶   [ 0.9, 5.5, 50.5 ],
▶   [ 0.99, 50.5, 5000.5 ]
▶ ]
```

## 5. Рівність ключів

Хеш-таблиці потрібні дві узгоджені операції: **хеш** і **рівність**. Правило: рівні ключі мусять мати рівні хеші. `Map` і `Set` у JavaScript використовують рівність **SameValueZero**: як `===`, але `NaN` дорівнює `NaN`, а `+0` і `-0` — один ключ. Об'єкти порівнюються **за посиланням**: два різні об'єкти з однаковим вмістом — різні ключі, бо хешем об'єкта є його «ідентичність» (V8 зберігає випадковий хеш-код у прихованому полі об'єкта при першому використанні як ключа).

```js
const m = new Map();
m.set(NaN, "nan").set(0, "zero").set([1, 2], "array");
console.log(m.get(NaN), m.get(-0), m.get([1, 2]), m.size);
const key = [1, 2];
m.set(key, "same ref");
console.log(m.get(key), m.size);
const byValue = new Map();
const pointKey = (p) => `${p.x},${p.y}`;
byValue.set(pointKey({ x: 1, y: 2 }), "A");
console.log(byValue.get(pointKey({ x: 1, y: 2 })));
```

```text
▶ nan zero undefined 3
▶ same ref 4
▶ A
```

Щоб використовувати складені ключі за значенням, їх **серіалізують** у рядок (`"1,2"`, `JSON.stringify` з контрольованим порядком полів) або використовують вкладені `Map` (`map.get(x).get(y)`), або власну таблицю з хешем і рівністю за полями. Головна небезпека — **змінювати ключ після вставки**: його хеш зміниться, і запис стане недосяжним у старому кошику.

## 6. Хеш-таблиці в JavaScript

- **`Map` і `Set`** у V8 — детерміновані хеш-таблиці (схема Тайлера Клоуза): записи зберігаються в масиві в порядку вставки, а кошики містять ланцюжки індексів у цей масив. Звідси гарантований порядок ітерації за вставкою і O(1) операції.
- **Звичайні об'єкти** мають два режими: «швидкі» властивості з прихованими класами (масив значень + опис форми) для об'єктів зі сталою формою і «словниковий» режим (хеш-таблиця) для об'єктів, у які часто додають і видаляють довільні ключі. `delete` або сотні динамічних ключів переводять об'єкт у словниковий режим.
- **`WeakMap`** — хеш-таблиця з ефемеронами: ключ не утримує запис від збирача сміття.
- Для частот, дедуплікації, групування, кешів — `Map`/`Set`, а не об'єкти: немає проблем з прототипом (`"__proto__"`, `"constructor"`), ключі будь-якого типу, швидкі вставка й видалення, `size`.

```js
const counts = {};
for (const w of ["constructor", "a", "__proto__", "a"]) counts[w] = (counts[w] ?? 0) + 1;
console.log(counts.a, typeof counts.constructor, Object.keys(counts));
const safe = new Map();
for (const w of ["constructor", "a", "__proto__", "a"]) safe.set(w, (safe.get(w) ?? 0) + 1);
console.log([...safe]);
```

```text
▶ 2 string [ 'constructor', 'a' ]
▶ [ [ 'constructor', 1 ], [ 'a', 2 ], [ '__proto__', 1 ] ]
```

У звичайному об'єкті `counts.constructor` спершу знаходить успадковану функцію `Object`, тож `+ 1` склеює її текст з одиницею в рядок, а присвоєння `counts.__proto__ = 1` взагалі ігнорується (сетер прототипу приймає лише об'єкти й `null`). `Map` таких сюрпризів не має.

## 7. Атаки на колізії (hash flooding)

Якщо зловмисник знає хеш-функцію, він може надіслати тисячі ключів з однаковим хешем (наприклад, у JSON-тілі запиту чи параметрах URL). Тоді всі вони потрапляють в один кошик, кожна вставка стає O(n), а n вставок — O(n²): сервер витрачає секунди CPU на один запит. Так у 2011 році «поклали» PHP, Java, Python, Ruby і Node.js. Захист:

- **випадкове зерно** (seed) хеш-функції, що обирається при старті процесу (V8 хешує рядки з випадковим зерном; SipHash у Python, Rust);
- обмеження розміру тіла й кількості полів запиту;
- **деревовидні кошики**: Java `HashMap` перетворює довгий ланцюжок на червоно-чорне дерево, і найгірший випадок стає O(log n).

```js
const weakHash = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h >>> 0;
};
const colliding = (n) => {
  let words = [""];
  while (words.length < n) words = words.flatMap((w) => [w + "Aa", w + "BB"]);
  return words.slice(0, n);
};
const keys = colliding(1024);
console.log(new Set(keys).size, new Set(keys.map(weakHash)).size);
```

```text
▶ 1024 1
```

1024 різні рядки — один хеш. Таблиця з цим хешем перетворюється на список.

## 8. Складність

| Операція | Середня | Найгірша |
|---|---|---|
| вставка, пошук, видалення | O(1) | O(n) — усі ключі в одному кошику |
| зміна розміру | O(n), рідко | — |
| вставка (амортизовано) | O(1) | — |
| ітерація | O(n + capacity) | — |
| пам'ять | O(n) | — |

Хеш-таблиця **не впорядкована за ключем**: знайти мінімальний ключ, k-й за порядком або всі ключі в діапазоні можна лише перебором. Для таких запитів потрібні збалансовані дерева пошуку ([BinaryTree.md](../BinaryTree/BinaryTree.md)) або списки з пропусками ([SkipList.md](../SkipList/SkipList.md)).

## 9. Застосування

- **Підрахунок частот, групування, дедуплікація** — `Map`/`Set`.
- **Пошук пар і доповнень** («two sum»): для кожного елемента перевірити, чи бачили `target - x`.
- **Префіксні суми з хеш-таблицею**: кількість підмасивів з сумою k.
- **Кеші й мемоізація**: ключ — аргументи, значення — результат; LRU-кеш — хеш-таблиця + двозв'язний список ([LRU-cache.md](../LRU-cache/LRU-cache.md)).
- **Індекси**: хеш-індекси в базах даних (PostgreSQL `HASH`, Redis), хеш-з'єднання (hash join).
- **Множини рядків із ковзним хешем**: алгоритм Рабіна — Карпа ([rabin-karp.md](../../../../../algorithms/strings/rabin-karp.md)).
- **Розподіл даних між серверами**: консистентне хешування — при додаванні сервера переїжджає лише частина ключів.
- **Ймовірнісні структури**: фільтр Блума, Count-Min Sketch, HyperLogLog ([BloomFilter.md](../BloomFilter/BloomFilter.md)).

```js
const twoSum = (nums, target) => {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return null;
};
const subarraysWithSum = (nums, k) => {
  const prefixCount = new Map([[0, 1]]);
  let sum = 0;
  let count = 0;
  for (const x of nums) {
    sum += x;
    count += prefixCount.get(sum - k) ?? 0;
    prefixCount.set(sum, (prefixCount.get(sum) ?? 0) + 1);
  }
  return count;
};
console.log(twoSum([2, 7, 11, 15], 9), twoSum([3, 3], 6), subarraysWithSum([1, 1, 1], 2), subarraysWithSum([1, 2, 3, -3, 3], 3));
```

```text
▶ [ 0, 1 ] [ 0, 1 ] 2 5
```

## 10. Robin Hood: забрати в багатих, віддати бідним

У лінійному зондуванні одні ключі лежать на своєму місці, інші — за двадцять кроків від нього. Середнє терпиме, найгірше — ні. Ідея Робін Гуда: під час вставки **порівнюємо відстані**, і хто далі від дому, той займає місце.

```js
const mix = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
};
class RobinHood {
  constructor(capacity, { fair = true } = {}) {
    this.slots = new Array(capacity).fill(null);
    this.fair = fair;
  }
  #distance(slot, at) {
    return (at - (mix(slot.key) % this.slots.length) + this.slots.length) % this.slots.length;
  }
  set(key, value) {
    let entry = { key, value };
    let at = mix(key) % this.slots.length;
    for (let distance = 0; ; distance++, at = (at + 1) % this.slots.length) {
      const slot = this.slots[at];
      if (slot === null) {
        this.slots[at] = entry;
        return;
      }
      if (slot.key === entry.key) {
        slot.value = entry.value;
        return;
      }
      const theirs = this.#distance(slot, at);
      if (this.fair && theirs < distance) {
        this.slots[at] = entry;
        entry = slot;
        distance = theirs;
      }
    }
  }
  #find(key) {
    let at = mix(key) % this.slots.length;
    for (let distance = 0; ; distance++, at = (at + 1) % this.slots.length) {
      const slot = this.slots[at];
      if (slot === null || (this.fair && this.#distance(slot, at) < distance)) return -1;
      if (slot.key === key) return at;
    }
  }
  get(key) {
    return this.slots[this.#find(key)]?.value;
  }
  delete(key) {
    let at = this.#find(key);
    if (at === -1) return false;
    while (true) {
      const next = (at + 1) % this.slots.length;
      const slot = this.slots[next];
      if (slot === null || this.#distance(slot, next) === 0) break;
      this.slots[at] = slot;
      at = next;
    }
    this.slots[at] = null;
    return true;
  }
  stats() {
    const distances = this.slots.flatMap((slot, at) => (slot ? [this.#distance(slot, at)] : []));
    return { average: (distances.reduce((a, b) => a + b, 0) / distances.length).toFixed(2), worst: Math.max(...distances) };
  }
}
for (const fair of [false, true]) {
  const table = new RobinHood(10_000, { fair });
  for (let key = 0; key < 9000; key++) table.set(key, key * 2);
  console.log(fair ? "robin hood:" : "linear:    ", table.stats());
}
const table = new RobinHood(64);
for (let key = 0; key < 50; key++) table.set(key, key);
for (let key = 0; key < 50; key += 2) table.delete(key);
console.log(table.get(7), table.get(8), table.delete(8), table.slots.filter(Boolean).length);
```

```text
▶ linear:     { average: '4.28', worst: 327 }
▶ robin hood: { average: '4.28', worst: 30 }
▶ 7 undefined false 25
```

**Середнє не змінилося** — сума відстаней від перестановок та сама. Зменшилося **найгірше**. А пошук відсутнього ключа зупиняється раніше: якщо тут сидить хтось ближчий до дому, ніж були б ми, — нас точно немає.

Видалення теж краще за надгробки: сусідів **зсувають на крок ближче до дому**, і таблиця виглядає так, ніби ключа ніколи не було.

## 11. Перехешування частинами

Вставка в середньому O(1), але одна з них переносить мільйон записів — і сервер завмирає. Redis тримає **дві таблиці** й переносить по одному кошику за кожну дію:

```js
class IncrementalMap {
  #tables = [this.#create(4)];
  #moved = 0;
  size = 0;
  worst = 0;
  #work = 0;
  #create(n) {
    return Array.from({ length: n }, () => []);
  }
  #bucket(table, key) {
    return table[(Math.imul(key, 0x9e3779b1) >>> 0) % table.length];
  }
  #step() {
    if (this.#tables.length === 1) return;
    const [old, fresh] = this.#tables;
    for (let i = 0; i < 2 && this.#moved < old.length; i++, this.#moved++) {
      for (const entry of old[this.#moved]) {
        this.#bucket(fresh, entry[0]).push(entry);
        this.#work++;
      }
      old[this.#moved] = [];
    }
    if (this.#moved === old.length) {
      this.#tables.shift();
      this.#moved = 0;
    }
  }
  set(key, value) {
    this.#work = 1;
    this.#step();
    for (const table of this.#tables) {
      const found = this.#bucket(table, key).find((entry) => entry[0] === key);
      if (found) {
        found[1] = value;
        return;
      }
    }
    this.#bucket(this.#tables.at(-1), key).push([key, value]);
    this.size++;
    if (this.#tables.length === 1 && this.size > this.#tables[0].length) this.#tables.push(this.#create(this.#tables[0].length * 2));
    this.worst = Math.max(this.worst, this.#work);
  }
  get(key) {
    for (const table of this.#tables) {
      const found = this.#bucket(table, key).find((entry) => entry[0] === key);
      if (found) return found[1];
    }
    return undefined;
  }
}
const map = new IncrementalMap();
for (let i = 0; i < 100_000; i++) map.set(i, -i);
let correct = true;
for (let i = 0; i < 100_000; i++) correct &&= map.get(i) === -i;
console.log(map.size, correct, "entries moved in the worst single call:", map.worst);
```

```text
▶ 100000 true entries moved in the worst single call: 4
```

Найгірша вставка торкається кількох записів замість ста тисяч. Ціна: під час переїзду шукати треба у двох таблицях, а пам'ять на цей час подвоєна. (Створення нового масиву кошиків усе ще O(n), але це один дешевий крок.)

Загальна думка: **амортизоване O(1)** годиться для пропускної здатності, а для **часу відповіді** роботу розмазують.

## 12. Універсальне хешування: випадок на нашому боці

Для будь-якої **сталої** функції існують погані ключі. Тож виберімо функцію **випадково** з родини, де будь-які два різні ключі стикаються з імовірністю не більшою за `1/m`. Класична родина: `h(x) = ((a·x + b) mod p) mod m`.

```js
const P = 1_000_003;
let seed = 9;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const createHash = (m) => {
  const a = 1 + random(P - 1);
  const b = random(P);
  return (x) => ((a * x + b) % P) % m;
};
const M = 100;
const collisionRate = (x, y, trials = 20_000) => {
  let hits = 0;
  for (let i = 0; i < trials; i++) {
    const hash = createHash(M);
    if (hash(x) === hash(y)) hits++;
  }
  return hits / trials;
};
console.log([[1, 2], [100, 200], [5, 5 + M]].map(([x, y]) => collisionRate(x, y) < 0.013));

const attack = Array.from({ length: 1000 }, (_, i) => i * M);
const longest = (hash) => Math.max(...Map.groupBy(attack, hash).values().map((keys) => keys.length));
console.log("fixed x % 100:", longest((x) => x % M));
console.log("random hashes below 60:", Array.from({ length: 20 }, () => longest(createHash(M))).every((n) => n < 60));
```

```text
▶ [ true, true, true ]
▶ fixed x % 100: 1000
▶ random hashes below 60: true
```

Ключі нападника кладуть просту функцію в один кошик, а випадково вибрану — ні: він не знає `a` і `b`. Імовірність тут — від **нашого** вибору, а не від «удачних даних». Саме тому рушії беруть випадкове зерно під час запуску.

## 13. Досконалий хеш: без жодної колізії

Якщо набір ключів **відомий наперед** (ключові слова мови, коди країн), можна підібрати функцію, у якої колізій немає взагалі. Два рівні: спершу розкласти по кошиках, далі кожному кошику знайти власний зсув.

```js
const hash = (text, seed) => {
  let h = seed ^ 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h ^= h >>> 15;
  return Math.imul(h, 0x2c1b3c6d) >>> 0;
};
const buildPerfect = (keys) => {
  const n = keys.length;
  const seeds = new Uint16Array(n);
  const table = new Array(n).fill(null);
  const buckets = [...Map.groupBy(keys, (key) => hash(key, 0) % n)].sort((a, b) => b[1].length - a[1].length);
  for (const [bucket, group] of buckets) {
    for (let seed = 1; ; seed++) {
      const places = group.map((key) => hash(key, seed) % n);
      if (new Set(places).size !== group.length || places.some((place) => table[place] !== null)) continue;
      seeds[bucket] = seed;
      group.forEach((key, i) => (table[places[i]] = key));
      break;
    }
  }
  return { has: (key) => table[hash(key, seeds[hash(key, 0) % n]) % n] === key, table, seeds };
};
const words = "break case catch class const continue default delete do else export extends finally for function if import in new return super switch this throw try typeof var void while with yield".split(" ");
const keywords = buildPerfect(words);
console.log(words.length, keywords.table.includes(null), words.every(keywords.has), ["let", "classy", ""].some(keywords.has));
```

```text
▶ 31 false true false
```

Таблиця заповнена **на 100 %**, а пошук — рівно два хеші й одне порівняння. Великі кошики розставляють першими, поки місця багато. Так влаштовані таблиці ключових слів у компіляторах і незмінні словники (`gperf`).

## 14. Хешування зозулі: не більше двох спроб

Дві таблиці й дві хеш-функції. Ключ живе **або** в одному гнізді, **або** в іншому, тож пошук — щонайбільше два звертання навіть у найгіршому випадку. Ціна — вставка: якщо гніздо зайняте, новий ключ виганяє мешканця, як зозуля, і той летить у своє друге гніздо, виганяючи наступного.

```js
class Cuckoo {
  #size;
  #tables;
  constructor(size = 8) {
    this.#size = size;
    this.#tables = [Array(size), Array(size)];
  }
  #slot(which, key) {
    const mixed = Math.imul(key + 1, which ? 2654435761 : 2246822519) >>> 0;
    return (mixed >>> 16) % this.#size;
  }
  has(key) {
    return this.#tables.some((t, w) => t[this.#slot(w, key)] === key);
  }
  add(key) {
    if (this.has(key)) return this;
    let which = 0;
    for (let i = 0; i < this.#size * 2; i++) {
      const slot = this.#slot(which, key);
      const evicted = this.#tables[which][slot];
      this.#tables[which][slot] = key;
      if (evicted === undefined) return this;
      key = evicted;
      which ^= 1;
    }
    return this.#grow().add(key);
  }
  #grow() {
    const keys = this.#tables.flatMap((t) => t.filter((k) => k !== undefined));
    this.#size *= 2;
    this.#tables = [Array(this.#size), Array(this.#size)];
    for (const k of keys) this.add(k);
    return this;
  }
  get size() {
    return this.#size;
  }
}
const set = new Cuckoo();
for (let i = 0; i < 100; i++) set.add(i * 3);
console.log(Array.from({ length: 300 }, (_, i) => set.has(i)).every((found, i) => found === (i % 3 === 0)), set.size >= 64);
```

```text
▶ true true
```

Вигнання може зациклитися: три ключі на два спільні гнізда не вмістяться ніколи. Тому кількість кроків обмежено, а після межі таблиця росте. Дві таблиці надійно працюють до заповнення близько 50%; чотири комірки в гнізді піднімають межу до 95%. Той самий прийом із короткими відбитками замість ключів дає [фільтр зозулі](../BloomFilter/BloomFilter.md).

## Кілька способів зрозуміти

**1. Як гардероб з номерками.** Гардеробник не шукає ваше пальто серед усіх — номерок (хеш) одразу каже, на якому гачку дивитися. Якщо на один гачок повісили два пальта (колізія), доведеться перебрати лише їх.

**2. Як масив з обчислюваним індексом.** Хеш-таблиця — це масив, де індекс не задається, а обчислюється з ключа. Уся складність — у тому, що обчислений індекс не унікальний, тому до масиву додається механізм розв'язання колізій.

**3. Як компроміс «пам'ять за швидкість».** Таблиця свідомо тримає порожні кошики (α < 1), щоб колізій було мало. Чим більше вільного місця, тим ближче пошук до однієї перевірки; чим щільніше заповнення, тим довші ланцюжки чи зондування.

**4. Як імовірнісна гарантія.** O(1) — це середнє за «добрих» ключів і рівномірної хеш-функції, а не гарантія. Найгірший випадок — O(n), і зловмисник, що знає хеш-функцію, може його спровокувати. Тому справжні реалізації використовують випадкові зерна, обмеження й деревовидні кошики.

### Ключовий приклад: порахувати літери — трьома способами

```js
const text = "hash tables are tables";

const direct = new Uint32Array(26);
for (let i = 0; i < text.length; i++) {
  const code = text.charCodeAt(i) - 97;
  if (code >= 0 && code < 26) direct[code]++;
}
console.log("array:", [...direct].flatMap((n, i) => (n > 2 ? [`${String.fromCharCode(97 + i)}${n}`] : [])).join(" "));

const sorted = text.replaceAll(" ", "").split("").sort().join("");
console.log("sort: ", [...sorted.matchAll(/(.)\1{2,}/g)].map(([run, c]) => c + run.length).join(" "));

const counts = new Map();
for (const c of text) if (c !== " ") counts.set(c, (counts.get(c) ?? 0) + 1);
console.log("map:  ", [...counts].filter(([, n]) => n > 2).sort().map(([c, n]) => c + n).join(" "));
```

```text
▶ array: a4 e3 s3
▶ sort:  a4 e3 s3
▶ map:   a4 e3 s3
```

- **Масив за номером** ✓ — коли ключ **уже є** малим числом. Це хеш-таблиця, де хеш — сам ключ, а колізій не буває.
- **Сортування** ✓ — коли потрібен порядок або пам'ять обмежена: однакові стають поруч.
- **`Map`** ✓ — для будь-яких ключів і будь-якої абетки.

**Урок:** хешування — лише спосіб перетворити довільний ключ на індекс. Якщо індекс і так під рукою, хеш зайвий.

### Передбачте

1. Таблиця на 8 кошиків, ключі 8, 16, 24, хеш `x % 8`. Скільки кошиків зайнято? 2. Скільки людей треба, щоб збіг днів народження був імовірніший за розбіжність? 3. Дві різні функції дали однаковий хеш для `"a"`. Це колізія?

*Міркування:* 1 — один. 2 — 23: пар уже 253. 3 — ні: колізія — два **ключі** з однаковим хешем від **однієї** функції.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| об'єкт як ключ «за значенням» у `Map` | `get` з новим таким самим об'єктом — `undefined` | серіалізувати ключ або тримати посилання |
| змінити ключ-об'єкт власної таблиці після вставки | запис недосяжний | незмінні ключі |
| хеш не враховує всі поля, що беруть участь у рівності | рівні ключі в різних кошиках | хешувати рівно ті поля, що порівнюються |
| хеш-функція — сума кодів | перестановки й схожі ключі колізують | FNV-1a, поліном з перемішуванням |
| видаляти у відкритій адресації очищенням комірки | ключі після неї «зникають» | надгробки або зворотний зсув |
| не збільшувати таблицю | ланцюжки ростуть, O(1) → O(n) | подвоєння при α > порогу |
| `hash % capacity` з від'ємним хешем | від'ємний індекс | `>>> 0` або `& (capacity - 1)` |
| об'єкт як словник для довільних ключів | `__proto__`, `constructor`, повільний словниковий режим | `Map` |
| розраховувати на порядок за ключем | хеш-таблиця не впорядкована | дерево пошуку або сортування |
| фіксована відома хеш-функція для даних з мережі | hash flooding | випадкове зерно, ліміти, дерева в кошиках |

## Шпаргалка

```js
FNV-1a: h = 0x811c9dc5; h = Math.imul(h ^ code, 0x01000193); return h >>> 0
індекс: hash % capacity або hash & (capacity - 1) для степеня двійки
ланцюжки: buckets[i] = [[k, v], ...]; resize ×2 при α > 0.75, перехешувати все
відкрита адресація: i = (i + 1) & mask до ключа або порожньої; видалення → надгробок; α ≤ 0.5–0.7
рівні ключі ⇒ рівні хеші; Map/Set: SameValueZero, об'єкти за посиланням
складений ключ: `${x},${y}` або вкладені Map
twoSum: seen.has(target - x); префіксні суми: count += prefix.get(sum - k)
```

## Задачі для закріплення

### Рівень 1. Хеш-функції

**1.** Що виведе код?

```js
const hash = (s) => [...s].reduce((h, c) => h + c.charCodeAt(0), 0);
console.log(hash("abc"), hash("cba"), hash("bca") % 10, hash("") % 10);
```

**2.** Що виведе код?

```js
const h31 = (s) => {
  let h = 0;
  for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return h;
};
console.log(h31("a"), h31("ab"), h31("Aa") === h31("BB"), h31("AaAa") === h31("BBBB"), h31("AaBB") === h31("BBAa"));
```

**3.** Що виведе код?

```js
const big = 0x01000193 * 0x811c9dc5;
console.log(Number.isSafeInteger(big), Math.imul(0x01000193, 0x811c9dc5), Math.imul(0x01000193, 0x811c9dc5) >>> 0);
```

**4.** Що виведе код?

```js
const h = -7;
console.log(h % 8, (h >>> 0) % 8, h & 7, (h % 8 + 8) % 8);
```

**5.** Що виведе код?

```js
const capacity = 16;
console.log(100 % capacity, 100 & (capacity - 1), 31 & 15, 32 & 15, (capacity & (capacity - 1)) === 0, (12 & 11) === 0);
```

**6.** Що виведе код?

```js
const hashPoint = (x, y) => (x * 31 + y) >>> 0;
const xorPoint = (x, y) => (x ^ y) >>> 0;
console.log(hashPoint(1, 2) === hashPoint(2, 1), xorPoint(1, 2) === xorPoint(2, 1), xorPoint(5, 5), xorPoint(7, 7));
```

**7.** Що виведе код?

```js
const rolling = (s, base = 256, mod = 101) => [...s].reduce((h, c) => (h * base + c.charCodeAt(0)) % mod, 0);
const text = "abcab";
const window = 3;
const hashes = [];
for (let i = 0; i + window <= text.length; i++) hashes.push(rolling(text.slice(i, i + window)));
console.log(hashes, rolling("abc") === hashes[0], hashes[0] === hashes[2]);
```

**8.** Що виведе код?

```js
const birthday = (n, days = 365) => {
  let pNoMatch = 1;
  for (let i = 0; i < n; i++) pNoMatch *= (days - i) / days;
  return +(1 - pNoMatch).toFixed(3);
};
console.log(birthday(10), birthday(23), birthday(50), birthday(70));
```

### Рівень 2. Ланцюжки й відкрита адресація

**9.** Що виведе код?

```js
const buckets = Array.from({ length: 4 }, () => []);
const put = (k) => buckets[k % 4].push(k);
[1, 5, 9, 2, 6, 3].forEach(put);
console.log(buckets, Math.max(...buckets.map((b) => b.length)));
```

**10.** Що виведе код?

```js
const table = new Array(8).fill(null);
const insert = (k) => {
  let i = k % 8;
  let probes = 1;
  while (table[i] !== null) {
    i = (i + 1) % 8;
    probes++;
  }
  table[i] = k;
  return probes;
};
console.log([3, 11, 19, 4, 7, 15].map(insert), table);
```

**11.** Що виведе код?

```js
const table = [null, null, 2, 10, 18, null, null, null];
const find = (k) => {
  for (let i = k % 8; table[i] !== null; i = (i + 1) % 8) if (table[i] === k) return i;
  return -1;
};
console.log(find(18));
table[3] = null;
console.log(find(18), find(10));
```

**12.** Що виведе код?

```js
const DEAD = "†";
const table = [null, null, 2, 10, 18, null, null, null];
const find = (k) => {
  for (let i = k % 8; table[i] !== null; i = (i + 1) % 8) if (table[i] === k) return i;
  return -1;
};
const insert = (k) => {
  let i = k % 8;
  while (table[i] !== null && table[i] !== DEAD) i = (i + 1) % 8;
  table[i] = k;
};
table[3] = DEAD;
console.log(find(18), find(10));
insert(26);
console.log(table, find(26));
```

**13.** Що виведе код?

```js
const quadratic = (start, m) => Array.from({ length: 6 }, (_, i) => (start + i * i) % m);
const linear = (start, m) => Array.from({ length: 6 }, (_, i) => (start + i) % m);
console.log(linear(5, 8), quadratic(5, 8), new Set(quadratic(0, 8)).size);
```

**14.** Що виведе код?

```js
const doubleHash = (k, m) => {
  const h1 = k % m;
  const h2 = 1 + (k % (m - 1));
  return Array.from({ length: 4 }, (_, i) => (h1 + i * h2) % m);
};
console.log(doubleHash(14, 11), doubleHash(25, 11));
```

**15.** Що виведе код?

```js
let capacity = 4;
let size = 0;
const log = [];
const add = () => {
  size++;
  if (size / capacity > 0.75) {
    capacity *= 2;
    log.push(`resize to ${capacity} at size ${size}`);
  }
};
for (let i = 0; i < 20; i++) add();
console.log(log, capacity);
```

**16.** Що виведе код?

```js
const keys = [3, 7, 11, 15];
const before = keys.map((k) => k % 4);
const after = keys.map((k) => k % 8);
console.log(before, after);
```

### Рівень 3. Map, Set і рівність ключів

**17.** Що виведе код?

```js
const m = new Map([[1, "number"], ["1", "string"], [true, "bool"]]);
console.log(m.get(1), m.get("1"), m.get(true), m.get(1n), m.size);
```

**18.** Що виведе код?

```js
const s = new Set([NaN, NaN, 0, -0, "0", undefined, null, undefined]);
console.log(s.size, [...s], s.has(-0), Object.is([...s][1], -0));
```

**19.** Що виведе код?

```js
const seen = new Set();
const a = { id: 1 };
seen.add(a).add({ id: 1 }).add(a);
const byId = new Map();
for (const o of [a, { id: 1 }, { id: 2 }]) byId.set(o.id, o);
console.log(seen.size, byId.size, byId.get(1) === a);
```

**20.** Що виведе код?

```js
const grid = new Map();
const key = (x, y) => `${x},${y}`;
grid.set(key(1, 2), "tree");
grid.set(key(12, 3), "rock");
const bad = new Map();
const badKey = (x, y) => `${x}${y}`;
bad.set(badKey(1, 23), "A");
bad.set(badKey(12, 3), "B");
console.log(grid.get(key(1, 2)), grid.size, bad.size, bad.get(badKey(1, 23)));
```

**21.** Що виведе код?

```js
const key = { x: 1 };
const m = new Map([[key, "found"]]);
key.x = 2;
const stringKeyed = new Map([[JSON.stringify(key), "found"]]);
key.x = 3;
console.log(m.get(key), stringKeyed.get(JSON.stringify(key)), stringKeyed.get(JSON.stringify({ x: 2 })));
```

**22.** Що виведе код?

```js
const a = JSON.stringify({ x: 1, y: 2 });
const b = JSON.stringify({ y: 2, x: 1 });
const canonical = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([p], [q]) => (p < q ? -1 : 1))));
console.log(a === b, canonical({ x: 1, y: 2 }) === canonical({ y: 2, x: 1 }));
```

**23.** Що виведе код?

```js
const obj = {};
for (const k of ["toString", "hasOwnProperty", "valueOf"]) obj[k] = (obj[k] ?? 0) + 1;
console.log(typeof obj.toString, obj.hasOwnProperty, String(obj.valueOf).slice(0, 8));
const m = new Map();
for (const k of ["toString", "hasOwnProperty", "valueOf"]) m.set(k, (m.get(k) ?? 0) + 1);
console.log([...m.values()]);
```

**24.** Що виведе код?

```js
const m = new Map();
m.set("b", 1).set("a", 2).set("c", 3);
m.delete("a");
m.set("a", 4);
m.set("b", 5);
console.log([...m.keys()], [...m.values()]);
```

**25.** Що виведе код?

```js
const m = new Map();
const k1 = Symbol("id");
const k2 = Symbol("id");
m.set(k1, 1).set(k2, 2).set(Symbol.for("id"), 3);
console.log(m.size, m.get(k1), m.get(Symbol("id")), m.get(Symbol.for("id")));
```

**26.** Що виведе код?

```js
const m = new Map([[0, "zero"]]);
m.set(-0, "minus zero");
const o = {};
o[0] = "zero";
o[-0] = "minus zero";
o["-0"] = "string";
console.log(m.size, m.get(0), Object.keys(o), o[0]);
```

### Рівень 4. Застосування

**27.** Що виведе код?

```js
const freq = new Map();
for (const ch of "mississippi") freq.set(ch, (freq.get(ch) ?? 0) + 1);
const top = [...freq].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
console.log(top, top[0][0]);
```

**28.** Що виведе код?

```js
const groupAnagrams = (words) => {
  const groups = new Map();
  for (const w of words) {
    const key = [...w].sort().join("");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  }
  return [...groups.values()];
};
console.log(groupAnagrams(["eat", "tea", "tan", "ate", "nat", "bat"]));
```

**29.** Що виведе код?

```js
const firstRepeat = (arr) => {
  const seen = new Set();
  for (const x of arr) {
    if (seen.has(x)) return x;
    seen.add(x);
  }
  return null;
};
console.log(firstRepeat([3, 1, 4, 1, 5, 9, 2, 6, 5]), firstRepeat("abcdefgc"), firstRepeat([1, 2, 3]));
```

**30.** Що виведе код?

```js
const longestConsecutive = (nums) => {
  const set = new Set(nums);
  let best = 0;
  for (const x of set) {
    if (set.has(x - 1)) continue;
    let len = 1;
    while (set.has(x + len)) len++;
    best = Math.max(best, len);
  }
  return best;
};
console.log(longestConsecutive([100, 4, 200, 1, 3, 2]), longestConsecutive([0, 3, 7, 2, 5, 8, 4, 6, 0, 1]), longestConsecutive([]));
```

**31.** Що виведе код?

```js
const isomorphic = (a, b) => {
  if (a.length !== b.length) return false;
  const ab = new Map();
  const ba = new Map();
  for (let i = 0; i < a.length; i++) {
    if ((ab.get(a[i]) ?? b[i]) !== b[i] || (ba.get(b[i]) ?? a[i]) !== a[i]) return false;
    ab.set(a[i], b[i]);
    ba.set(b[i], a[i]);
  }
  return true;
};
console.log(isomorphic("egg", "add"), isomorphic("foo", "bar"), isomorphic("paper", "title"), isomorphic("ab", "aa"));
```

**32.** Що виведе код?

```js
const fib = (() => {
  const memo = new Map();
  let calls = 0;
  const f = (n) => {
    calls++;
    if (n < 2) return n;
    if (memo.has(n)) return memo.get(n);
    const r = f(n - 1) + f(n - 2);
    memo.set(n, r);
    return r;
  };
  return (n) => [f(n), calls, memo.size];
})();
console.log(fib(30), fib(31));
```

**33.** Що виведе код?

```js
const longestUniqueSubstring = (s) => {
  const last = new Map();
  let start = 0;
  let best = "";
  [...s].forEach((ch, i) => {
    if (last.has(ch) && last.get(ch) >= start) start = last.get(ch) + 1;
    last.set(ch, i);
    if (i - start + 1 > best.length) best = s.slice(start, i + 1);
  });
  return best;
};
console.log(longestUniqueSubstring("abcabcbb"), longestUniqueSubstring("bbbbb"), longestUniqueSubstring("pwwkew"), longestUniqueSubstring("abba"));
```

**34.** Що виведе код?

```js
const containsNearbyDuplicate = (nums, k) => {
  const last = new Map();
  for (let i = 0; i < nums.length; i++) {
    if (last.has(nums[i]) && i - last.get(nums[i]) <= k) return true;
    last.set(nums[i], i);
  }
  return false;
};
console.log(containsNearbyDuplicate([1, 2, 3, 1], 3), containsNearbyDuplicate([1, 2, 3, 1], 2), containsNearbyDuplicate([1, 0, 1, 1], 1));
```

**35.** Що виведе код?

```js
const intersect = (a, b) => {
  const counts = new Map();
  for (const x of a) counts.set(x, (counts.get(x) ?? 0) + 1);
  const out = [];
  for (const x of b) {
    if (counts.get(x) > 0) {
      out.push(x);
      counts.set(x, counts.get(x) - 1);
    }
  }
  return out;
};
console.log(intersect([1, 2, 2, 1], [2, 2]), intersect([4, 9, 5], [9, 4, 9, 8, 4]), [...new Set([1, 2, 2, 1]).intersection(new Set([2, 2]))]);
```

**36.** Що виведе код?

```js
const wordPattern = (pattern, s) => {
  const words = s.split(" ");
  if (words.length !== pattern.length) return false;
  const p2w = new Map();
  const w2p = new Map();
  return [...pattern].every((p, i) => {
    const w = words[i];
    if ((p2w.has(p) && p2w.get(p) !== w) || (w2p.has(w) && w2p.get(w) !== p)) return false;
    p2w.set(p, w);
    w2p.set(w, p);
    return true;
  });
};
console.log(wordPattern("abba", "dog cat cat dog"), wordPattern("abba", "dog cat cat fish"), wordPattern("aaaa", "dog cat cat dog"), wordPattern("abba", "dog dog dog dog"));
```

**37.** Що виведе код?

```js
const topK = (words, k) => {
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  const buckets = [];
  for (const [w, c] of freq) (buckets[c] ??= []).push(w);
  const out = [];
  for (let c = buckets.length - 1; c > 0 && out.length < k; c--) if (buckets[c]) out.push(...buckets[c].sort());
  return out.slice(0, k);
};
console.log(topK(["i", "love", "code", "i", "love", "js"], 2), topK(["a", "b", "c", "a", "b", "a"], 3));
```

### Рівень 5. Питання

**38.** Чому хеш-таблиця дає O(1) у середньому, але O(n) у найгіршому випадку?

**39.** Чим відрізняються ланцюжки й відкрита адресація?

**40.** Що таке коефіцієнт заповнення і навіщо таблиця змінює розмір?

**41.** Чому об'єкти в `Map` і `Set` порівнюються за посиланням і як працювати зі складеними ключами?

**42.** Що таке атака hash flooding і як від неї захищаються?

**43.** Коли хеш-таблиця — неправильний вибір?

### Рівень 6. Практика

**44.** Реалізуйте `HashMap` з ланцюжками на власних зв'язних списках (`{ key, value, next }`), з FNV-1a для рядків і `String(key)` для інших примітивів, подвоєнням при α > 0.75, зменшенням удвічі при α < 0.1 (але не менше 8 кошиків), ітератором у порядку кошиків і методом `stats()` (ємність, розмір, найдовший ланцюжок).

**45.** Реалізуйте `HashSet` з відкритою адресацією та лінійним зондуванням на `Int32Array` для цілих невід'ємних чисел (порожня комірка — `-1`, надгробок — `-2`), з подвоєнням при заповненні понад 50% (рахуючи надгробки) і методом `probesFor(x)`. Перевірте проти вбудованого `Set` на випадкових операціях.

**46.** Напишіть `CompositeKeyMap` — словник із ключами-масивами за значенням (`[x, y]`, `["user", 7]`), реалізований вкладеними `Map` (дерево за компонентами), з методами `set`, `get`, `has`, `delete` (з прибиранням порожніх гілок) і `size`. Ключі різної довжини не повинні конфліктувати.

**47.** Напишіть `findDuplicateFiles(files)` — групування файлів з однаковим вмістом: спершу групувати за розміром, потім за швидким хешем (FNV-1a перших 4 символів), і лише в групах з однаковим швидким хешем — за повним вмістом. Поверніть групи шляхів і кількість повних порівнянь.

**48.** Реалізуйте консистентне хешування: кільце з віртуальними вузлами (кожен сервер — 100 точок на кільці, відсортований масив хешів), метод `nodeFor(key)` з бінарним пошуком, `addNode` і `removeNode`. Покажіть, що при додаванні четвертого сервера переїжджає приблизно чверть ключів, а при наївному `hash % n` — більшість.

**49.** Продемонструйте атаку hash flooding на власну таблицю з ланцюжками та слабким хешем `h * 31 + code`: вставте 4096 рядків-колізій (комбінації `"Aa"`/`"BB"`) і 4096 звичайних рядків, порахуйте кількість порівнянь ключів. Потім захистіть таблицю випадковим зерном (FNV-1a з зерном, змішаним у початковий стан) і покажіть, що колізії зникли.

**50.** Порівняйте `Map`, звичайний об'єкт і об'єкт без прототипу (`Object.create(null)`) як словник для 200 000 рядкових ключів: запис, читання й видалення половини ключів. Виведіть, чи результати (кількість ключів, сума значень) однакові, і чи `Map` швидший за об'єкт у сценарії з видаленнями.

### Рівень 7. Глибше

**51.** Чому в Робін Гуді середня відстань така сама, як у звичайному зондуванні?

**52.** Скільки в середньому кошиків порожні, якщо `n` ключів упали в `n` кошиків?

```js
let seed = 1;
const r = (n) => (seed = (seed * 48271) % 2147483647) % n;
const used = new Set(Array.from({ length: 10_000 }, () => r(10_000)));
console.log((1 - used.size / 10_000).toFixed(2), (1 / Math.E).toFixed(2));
```

**53.** Скільки випадкових 32-бітних хешів дадуть збіг з імовірністю 50 %?

```js
console.log(Math.round(1.1774 * Math.sqrt(2 ** 32)));
```

**54.** Чому не можна змінювати об'єкт, який є ключем за вмістом?

```js
const key = (p) => `${p.x},${p.y}`;
const p = { x: 1, y: 2 };
const set = new Map([[key(p), p]]);
p.x = 5;
console.log(set.has(key(p)), set.get("1,2") === p);
```

**55.** Однакові рядки таблиці, незалежно від порядку клітинок у рядку.

```js
const sig = (row) => row.toSorted().join("\u0000");
console.log(
  [
    ...Map.groupBy(
      [
        ["a", "b"],
        ["b", "a"],
        ["a", "c"],
      ],
      sig,
    ).values(),
  ].map((g) => g.length),
);
```

**56.** Хеш множини, що не залежить від порядку.

```js
const h = (s) => {
  let x = 0x811c9dc5;
  for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 0x01000193);
  return x >>> 0;
};
const setHash = (list) => list.reduce((a, s) => (a + h(s)) >>> 0, 0);
console.log(
  setHash(["a", "b", "c"]) === setHash(["c", "a", "b"]),
  setHash(["a", "b"]) === setHash(["a", "c"]),
);
```

**57.** Скільки операцій коштує вставка `n` ключів, якщо таблиця росте на сталу `k` замість подвоєння?

```js
const cost = (n, grow) => {
  let cap = 8,
    work = 0;
  for (let i = 0; i < n; i++) {
    if (i === cap) {
      work += cap;
      cap = grow(cap);
    }
    work++;
  }
  return work;
};
console.log(
  cost(10_000, (c) => c * 2),
  cost(10_000, (c) => c + 100),
);
```

**58.** Чи допоможе ємність — просте число, якщо хеш поганий?

```js
const spread = (keys, m) => new Set(keys.map((x) => x % m)).size;
const keys = Array.from({ length: 64 }, (_, i) => i * 64);
console.log(spread(keys, 64), spread(keys, 67));
```

**59.** Чому в хешуванні зозулі пошук має найгірший випадок O(1), а вставка — ні?

### Відповіді

1. `▶ 294 294 4 0`

2. `▶ 97 3105 true true true`

3. `▶ false 84696351 84696351`

4. `▶ -7 1 1 1`

5. `▶ 4 4 15 0 true false`

6. `▶ false true 0 0`

7. `▶ [ 90, 28, 9 ] true false`

8. `▶ 0.117 0.507 0.97 0.999`

9. `▶ [ [], [ 1, 5, 9 ], [ 2, 6 ], [ 3 ] ] 3`

10. Результат:

   ```text
   ▶ [ 1, 2, 3, 3, 1, 2 ] [
   ▶   15, null, null, 3,
   ▶   11, 19,   4,    7
   ▶ ]
   ```

11. Результат:

   ```text
   ▶ 4
   ▶ -1 -1
   ```

12. Результат:

   ```text
   ▶ 4 -1
   ▶ [
   ▶   null, null, 2,
   ▶   26,   18,   null,
   ▶   null, null
   ▶ ] 3
   ```

13. `▶ [ 5, 6, 7, 0, 1, 2 ] [ 5, 6, 1, 6, 5, 6 ] 3`

14. `▶ [ 3, 8, 2, 7 ] [ 3, 9, 4, 10 ]`

15. Результат:

   ```text
   ▶ [
   ▶   'resize to 8 at size 4',
   ▶   'resize to 16 at size 7',
   ▶   'resize to 32 at size 13'
   ▶ ] 32
   ```

16. `▶ [ 3, 3, 3, 3 ] [ 3, 7, 3, 7 ]`

17. `▶ number string bool undefined 3`

18. `▶ 5 [ NaN, 0, '0', undefined, null ] true false`

19. `▶ 2 2 false`

20. `▶ tree 2 1 B`

21. `▶ found undefined found`

22. `▶ false true`

23. Результат:

   ```text
   ▶ string function hasOwnProperty() { [native code] }1 function
   ▶ [ 1, 1, 1 ]
   ```

24. `▶ [ 'b', 'c', 'a' ] [ 5, 3, 4 ]`

25. `▶ 3 1 undefined 3`

26. `▶ 1 minus zero [ '0', '-0' ] minus zero`

27. `▶ [ [ 'i', 4 ], [ 's', 4 ], [ 'p', 2 ], [ 'm', 1 ] ] i`

28. `▶ [ [ 'eat', 'tea', 'ate' ], [ 'tan', 'nat' ], [ 'bat' ] ]`

29. `▶ 1 c null`

30. `▶ 4 9 0`

31. `▶ true false true false`

32. `▶ [ 832040, 59, 29 ] [ 1346269, 62, 30 ]`

33. `▶ abc b wke ab`

34. `▶ true false true`

35. `▶ [ 2, 2 ] [ 9, 4 ] [ 2 ]`

36. `▶ true false false false`

37. `▶ [ 'i', 'love' ] [ 'a', 'b', 'c' ]`

38. Хеш-функція одразу вказує кошик, у якому може лежати ключ, тож пошук перевіряє не всю колекцію, а лише записи цього кошика. Якщо хеш-функція розподіляє ключі рівномірно, а коефіцієнт заповнення α = n / capacity тримається сталим (таблиця подвоюється при перевищенні порогу), середня кількість записів у кошику — O(α) = O(1), тому вставка, пошук і видалення в середньому O(1), а вставка з урахуванням рідкісних перехешувань — O(1) амортизовано. Але це середнє за припущення «добрих» ключів. Якщо всі ключі потрапили в один кошик — через погану хеш-функцію, неудалий набір даних чи навмисну атаку — таблиця вироджується в список, і кожна операція стає O(n). Тому справжні реалізації використовують якісні хеш-функції з випадковим зерном, а Java ще й перетворює довгі ланцюжки на дерева, обмежуючи найгірший випадок до O(log n).

39. При ланцюжках кожен кошик містить список записів з однаковим індексом; колізії просто додаються в список, видалення тривіальне, коефіцієнт заповнення може перевищувати 1, але кожен запис — окремий вузол, що коштує пам'яті й погіршує локальність кешу. При відкритій адресації всі записи лежать безпосередньо в масиві; при колізії шукається інша комірка за правилом зондування (лінійне, квадратичне, подвійне хешування). Це компактніше і швидше на сучасних процесорах завдяки послідовному доступу до пам'яті, але таблиця мусить мати достатньо вільних комірок (α зазвичай ≤ 0.5–0.875), бо при наближенні до 1 довжина зондування різко зростає, а видалення вимагає надгробків або зсуву записів, щоб не розірвати ланцюжки зондування. Лінійне зондування ще й утворює кластери. Більшість сучасних реалізацій (V8, Python, Rust SwissTable, Go) використовують варіанти відкритої адресації або гібриди; Java `HashMap` — ланцюжки з деревами.

40. Коефіцієнт заповнення α — відношення кількості записів до кількості кошиків. Від нього напряму залежить середня кількість перевірок: при ланцюжках середня довжина ланцюжка дорівнює α, при лінійному зондуванні невдалий пошук займає близько ½(1 + 1/(1 − α)²) перевірок, тобто при α = 0.9 — десятки. Щоб операції лишалися O(1), таблиця при перевищенні порогу (наприклад, 0.75) створює вдвічі більший масив кошиків і перехешовує всі записи, бо індекс `hash mod capacity` залежить від ємності. Перехешування коштує O(n), але завдяки подвоєнню трапляється все рідше, і сумарна вартість n вставок — O(n), тобто амортизовано O(1) на вставку. Деякі таблиці також зменшуються при малому α, щоб звільнити пам'ять, а відкрита адресація ще перебудовується, коли накопичилося багато надгробків.

41. `Map` і `Set` використовують рівність SameValueZero, а для об'єктів вона означає тотожність посилань: хешем об'єкта слугує його ідентичність (V8 присвоює об'єкту випадковий хеш-код при першому використанні як ключа), а не вміст. Порівнювати об'єкти за вмістом було б дорого (глибоке порівняння), неоднозначно (порядок полів, прототипи, цикли) і небезпечно (вміст змінюється, а хеш мусить лишатися сталим, інакше запис губиться). Тому два різні об'єкти `{ x: 1 }` — різні ключі. Для складених ключів за значенням є кілька підходів: серіалізувати ключ у рядок з однозначним роздільником (`${x},${y}`) або канонічний JSON з відсортованими полями; використовувати вкладені `Map` (`map.get(x)?.get(y)`); інтернувати об'єкти, тобто зберігати один екземпляр для кожного значення і використовувати його як ключ; або написати власну таблицю з функціями хешу й рівності. Ключі при цьому мають бути незмінними.

42. Якщо зловмисник знає хеш-функцію, він може згенерувати багато різних ключів з однаковим хешем, наприклад, комбінуючи пари рядків-колізій на кшталт `"Aa"` і `"BB"` для поліноміального хешу. Надіславши їх як поля JSON, параметри запиту чи заголовки, він змушує сервер покласти всі ключі в один кошик: кожна вставка стає O(n), а обробка одного запиту з n полів — O(n²), що для десятків тисяч полів означає секунди процесорного часу. У 2011 році так атакували PHP, Java, Python, Ruby, Node.js. Захист: хеш-функції з випадковим зерном, яке обирається при старті процесу і невідоме зовні (V8 для рядків, SipHash у Python і Rust); обмеження розміру тіла запиту й кількості полів; перетворення довгих ланцюжків на збалансовані дерева (Java 8+), що обмежує найгірший випадок до O(log n).

43. Хеш-таблиця не зберігає порядок за ключем, тому запити «мінімальний чи максимальний ключ», «k-й за порядком», «усі ключі в діапазоні», «найближчий більший ключ» вимагають повного перебору — для них потрібні збалансовані дерева пошуку, списки з пропусками або відсортовані масиви з бінарним пошуком. Хеш-таблиця погана, коли потрібен гарантований час кожної операції (реальний час): рідкісні перехешування коштують O(n), а найгірший випадок — O(n). Для малої кількості ключів (кілька штук) звичайний масив або об'єкт зі сталою формою швидший. Для ключів, що є щільними малими цілими числами, звичайний масив чи `TypedArray` за індексом швидший і компактніший. Якщо пам'ять дуже обмежена, а допустимі хибнопозитивні відповіді, краще ймовірнісні структури на кшталт фільтра Блума. І якщо ключі змінні, хеш-таблиця небезпечна без копіювання чи заморожування ключів.

44. Один з розв'язків:

   ```js
   class HashMap {
     #buckets;
     #size = 0;

     constructor(capacity = 8) {
       this.#buckets = new Array(capacity).fill(null);
     }

     #index(key, capacity = this.#buckets.length) {
       const s = typeof key + ":" + String(key);
       let h = 0x811c9dc5;
       for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
       return (h >>> 0) % capacity;
     }

     #resize(capacity) {
       const old = this.#buckets;
       this.#buckets = new Array(capacity).fill(null);
       for (let head of old) {
         while (head) {
           const next = head.next;
           const i = this.#index(head.key);
           head.next = this.#buckets[i];
           this.#buckets[i] = head;
           head = next;
         }
       }
     }

     set(key, value) {
       const i = this.#index(key);
       for (let n = this.#buckets[i]; n; n = n.next) {
         if (Object.is(n.key, key)) {
           n.value = value;
           return this;
         }
       }
       this.#buckets[i] = { key, value, next: this.#buckets[i] };
       this.#size++;
       if (this.#size > this.#buckets.length * 0.75) this.#resize(this.#buckets.length * 2);
       return this;
     }

     get(key) {
       for (let n = this.#buckets[this.#index(key)]; n; n = n.next) if (Object.is(n.key, key)) return n.value;
       return undefined;
     }

     has(key) {
       for (let n = this.#buckets[this.#index(key)]; n; n = n.next) if (Object.is(n.key, key)) return true;
       return false;
     }

     delete(key) {
       const i = this.#index(key);
       let prev = null;
       for (let n = this.#buckets[i]; n; prev = n, n = n.next) {
         if (!Object.is(n.key, key)) continue;
         if (prev) prev.next = n.next;
         else this.#buckets[i] = n.next;
         this.#size--;
         if (this.#buckets.length > 8 && this.#size < this.#buckets.length * 0.1) this.#resize(this.#buckets.length / 2);
         return true;
       }
       return false;
     }

     get size() {
       return this.#size;
     }

     *[Symbol.iterator]() {
       for (const head of this.#buckets) for (let n = head; n; n = n.next) yield [n.key, n.value];
     }

     stats() {
       let longest = 0;
       for (const head of this.#buckets) {
         let len = 0;
         for (let n = head; n; n = n.next) len++;
         longest = Math.max(longest, len);
       }
       return { capacity: this.#buckets.length, size: this.#size, longest };
     }
   }

   const hm = new HashMap();
   for (let i = 0; i < 1000; i++) hm.set(`k${i}`, i);
   hm.set(1, "number one").set("1", "string one");
   const grown = hm.stats();
   for (let i = 0; i < 990; i++) hm.delete(`k${i}`);
   const shrunk = hm.stats();
   console.log(grown, shrunk, hm.get(1), hm.get("1"), hm.get("k995"), hm.has("k0"), [...hm].length);
   ```

   Перевірка:

   ```text
   ▶ { capacity: 2048, size: 1002, longest: 5 } { capacity: 64, size: 12, longest: 1 } number one string one 995 false 12
   ```

45. Один з розв'язків:

   ```js
   class IntHashSet {
     static EMPTY = -1;
     static DEAD = -2;
     #table;
     #size = 0;
     #used = 0;

     constructor(capacity = 16) {
       this.#table = new Int32Array(capacity).fill(IntHashSet.EMPTY);
     }

     #hash(x) {
       return Math.imul(x, 0x9e3779b1) >>> 0;
     }

     #slot(x) {
       const t = this.#table;
       const mask = t.length - 1;
       let free = -1;
       let probes = 0;
       for (let i = this.#hash(x) & mask; ; i = (i + 1) & mask) {
         probes++;
         if (t[i] === IntHashSet.EMPTY) return { found: false, i: free >= 0 ? free : i, probes };
         if (t[i] === IntHashSet.DEAD) {
           if (free < 0) free = i;
         } else if (t[i] === x) return { found: true, i, probes };
       }
     }

     add(x) {
       const { found, i } = this.#slot(x);
       if (found) return this;
       if (this.#table[i] === IntHashSet.EMPTY) this.#used++;
       this.#table[i] = x;
       this.#size++;
       if (this.#used * 2 > this.#table.length) this.#rehash(this.#size * 4 > this.#table.length ? this.#table.length * 2 : this.#table.length);
       return this;
     }

     has(x) {
       return this.#slot(x).found;
     }

     delete(x) {
       const { found, i } = this.#slot(x);
       if (!found) return false;
       this.#table[i] = IntHashSet.DEAD;
       this.#size--;
       return true;
     }

     probesFor(x) {
       return this.#slot(x).probes;
     }

     #rehash(capacity) {
       const old = this.#table;
       this.#table = new Int32Array(capacity).fill(IntHashSet.EMPTY);
       this.#size = this.#used = 0;
       for (const x of old) if (x >= 0) this.add(x);
     }

     get size() {
       return this.#size;
     }

     get capacity() {
       return this.#table.length;
     }
   }

   let seed = 9;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const mine = new IntHashSet();
   const ref = new Set();
   let agree = true;
   for (let step = 0; step < 20000; step++) {
     const x = rand(3000);
     const op = rand(3);
     if (op === 0) {
       mine.add(x);
       ref.add(x);
     } else if (op === 1) agree &&= mine.delete(x) === ref.delete(x);
     else agree &&= mine.has(x) === ref.has(x);
   }
   const avgProbes = [...ref].reduce((s, x) => s + mine.probesFor(x), 0) / ref.size;
   console.log(agree, mine.size === ref.size, mine.capacity, avgProbes < 2);
   ```

   Перевірка:

   ```text
   ▶ true true 8192 true
   ```

46. Один з розв'язків:

   ```js
   class CompositeKeyMap {
     #root = new Map();
     #size = 0;
     static #VALUE = Symbol("value");

     #path(key, create) {
       let node = this.#root;
       for (const part of [key.length, ...key]) {
         if (!node.has(part)) {
           if (!create) return null;
           node.set(part, new Map());
         }
         node = node.get(part);
       }
       return node;
     }

     set(key, value) {
       const node = this.#path(key, true);
       if (!node.has(CompositeKeyMap.#VALUE)) this.#size++;
       node.set(CompositeKeyMap.#VALUE, value);
       return this;
     }

     get(key) {
       return this.#path(key, false)?.get(CompositeKeyMap.#VALUE);
     }

     has(key) {
       return this.#path(key, false)?.has(CompositeKeyMap.#VALUE) ?? false;
     }

     delete(key) {
       const parts = [key.length, ...key];
       const stack = [this.#root];
       for (const part of parts) {
         const next = stack.at(-1).get(part);
         if (!next) return false;
         stack.push(next);
       }
       const leaf = stack.at(-1);
       if (!leaf.delete(CompositeKeyMap.#VALUE)) return false;
       for (let i = parts.length - 1; i >= 0 && stack[i + 1].size === 0; i--) stack[i].delete(parts[i]);
       this.#size--;
       return true;
     }

     get size() {
       return this.#size;
     }

     get rootSize() {
       return this.#root.size;
     }
   }

   const ckm = new CompositeKeyMap();
   const obj = { id: 1 };
   ckm.set([1, 2], "point").set(["user", 7], "Ann").set([1], "one").set([1, 2, 3], "triple").set([obj, "x"], "objKey");
   const log = [ckm.get([1, 2]), ckm.get([2, 1]), ckm.get([1]), ckm.get([1, 2, 3]), ckm.get([obj, "x"]), ckm.get([{ id: 1 }, "x"]), ckm.size];
   log.push(ckm.delete([1, 2]), ckm.has([1, 2]), ckm.get([1, 2, 3]), ckm.delete([1, 2]), ckm.size);
   for (const k of [[1], [1, 2, 3], ["user", 7], [obj, "x"]]) ckm.delete(k);
   log.push(ckm.size, ckm.rootSize);
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'point',  undefined,
   ▶   'one',    'triple',
   ▶   'objKey', undefined,
   ▶   5,        true,
   ▶   false,    'triple',
   ▶   false,    4,
   ▶   0,        0
   ▶ ]
   ```

47. Один з розв'язків:

   ```js
   const fnv1a = (s) => {
     let h = 0x811c9dc5;
     for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
     return h >>> 0;
   };

   function groupBy(items, keyFn) {
     const groups = new Map();
     for (const item of items) {
       const key = keyFn(item);
       if (!groups.has(key)) groups.set(key, []);
       groups.get(key).push(item);
     }
     return [...groups.values()];
   }

   function findDuplicateFiles(files) {
     let fullReads = 0;
     const result = [];
     for (const sameSize of groupBy(files, (f) => f.content.length)) {
       if (sameSize.length < 2) continue;
       for (const sameQuick of groupBy(sameSize, (f) => fnv1a(f.content.slice(0, 4)))) {
         if (sameQuick.length < 2) continue;
         for (const same of groupBy(sameQuick, (f) => (fullReads++, f.content))) if (same.length > 1) result.push(same.map((f) => f.path).sort());
       }
     }
     return { groups: result.sort(), fullReads };
   }

   console.log(
     findDuplicateFiles([
       { path: "/a/1.txt", content: "hello world" },
       { path: "/b/2.txt", content: "hello world" },
       { path: "/c/3.txt", content: "hello there" },
       { path: "/d/4.txt", content: "abc" },
       { path: "/e/5.txt", content: "xyz" },
       { path: "/f/6.txt", content: "abc" },
       { path: "/g/7.txt", content: "unique file" },
     ]),
   );
   ```

   Перевірка:

   ```text
   ▶ {
   ▶   groups: [ [ '/a/1.txt', '/b/2.txt' ], [ '/d/4.txt', '/f/6.txt' ] ],
   ▶   fullReads: 5
   ▶ }
   ```

48. Один з розв'язків:

   ```js
   const fnv1a = (s) => {
     let h = 0x811c9dc5;
     for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
     h ^= h >>> 16;
     h = Math.imul(h, 0x85ebca6b);
     h ^= h >>> 13;
     return h >>> 0;
   };

   class ConsistentHashRing {
     #points = [];

     constructor(nodes = [], replicas = 100) {
       this.replicas = replicas;
       nodes.forEach((n) => this.addNode(n));
     }

     addNode(node) {
       for (let r = 0; r < this.replicas; r++) this.#points.push({ hash: fnv1a(`${node}#${r}`), node });
       this.#points.sort((a, b) => a.hash - b.hash);
     }

     removeNode(node) {
       this.#points = this.#points.filter((p) => p.node !== node);
     }

     nodeFor(key) {
       const h = fnv1a(key);
       let lo = 0;
       let hi = this.#points.length;
       while (lo < hi) {
         const mid = (lo + hi) >> 1;
         if (this.#points[mid].hash < h) lo = mid + 1;
         else hi = mid;
       }
       return this.#points[lo % this.#points.length].node;
     }
   }

   const keys = Array.from({ length: 10000 }, (_, i) => `user:${i}`);
   const ring = new ConsistentHashRing(["s1", "s2", "s3"]);
   const before = keys.map((k) => ring.nodeFor(k));
   ring.addNode("s4");
   const after = keys.map((k) => ring.nodeFor(k));
   const movedRing = before.filter((n, i) => n !== after[i]).length / keys.length;
   const naive = (k, n) => `s${(fnv1a(k) % n) + 1}`;
   const movedNaive = keys.filter((k) => naive(k, 3) !== naive(k, 4)).length / keys.length;
   const movedOnlyToNew = before.every((n, i) => n === after[i] || after[i] === "s4");
   ring.removeNode("s4");
   const restored = keys.every((k, i) => ring.nodeFor(k) === before[i]);
   console.log(movedRing > 0.15 && movedRing < 0.35, movedNaive > 0.6, movedOnlyToNew, restored);
   ```

   Перевірка:

   ```text
   ▶ true true true true
   ```

49. Один з розв'язків:

   ```js
   const weak = (s) => {
     let h = 0;
     for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
     return h >>> 0;
   };

   const seeded = (seed) => (s) => {
     let h = 0x811c9dc5 ^ seed;
     for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
     return (h ^ (h >>> 15)) >>> 0;
   };

   const measure = (hash, keys, capacity = 8192) => {
     const buckets = Array.from({ length: capacity }, () => []);
     let comparisons = 0;
     for (const k of keys) {
       const b = buckets[hash(k) % capacity];
       for (const existing of b) {
         comparisons++;
         if (existing === k) break;
       }
       b.push(k);
     }
     return { comparisons, longest: Math.max(...buckets.map((b) => b.length)) };
   };

   let attack = [""];
   while (attack.length < 4096) attack = attack.flatMap((w) => [w + "Aa", w + "BB"]);
   const normal = Array.from({ length: 4096 }, (_, i) => `key-${i}`);
   const weakAttack = measure(weak, attack);
   const weakNormal = measure(weak, normal);
   const defended = measure(seeded(0x5eed1234), attack);
   console.log(weakAttack.longest, weakAttack.comparisons, weakNormal.longest < 10, defended.longest < 10, defended.comparisons < 5000);
   ```

   Перевірка:

   ```text
   ▶ 4096 8386560 true true true
   ```

50. Один з розв'язків:

   ```js
   const N = 200_000;
   const keys = Array.from({ length: N }, (_, i) => `id_${(i * 2654435761) % 1_000_003}`);

   const time = (fn) => {
     const t = performance.now();
     const r = fn();
     return [r, performance.now() - t];
   };

   const runMap = () => {
     const m = new Map();
     keys.forEach((k, i) => m.set(k, i));
     let sum = 0;
     for (const k of keys) sum += m.get(k);
     for (let i = 0; i < N; i += 2) m.delete(keys[i]);
     return [m.size, sum];
   };

   const runObject = (make) => () => {
     const o = make();
     keys.forEach((k, i) => (o[k] = i));
     let sum = 0;
     for (const k of keys) sum += o[k];
     for (let i = 0; i < N; i += 2) delete o[keys[i]];
     return [Object.keys(o).length, sum];
   };

   const [rMap, tMap] = time(runMap);
   const [rObj, tObj] = time(runObject(() => ({})));
   const [rNull, tNull] = time(runObject(() => Object.create(null)));
   console.log(JSON.stringify(rMap) === JSON.stringify(rObj) && JSON.stringify(rObj) === JSON.stringify(rNull), rMap, tMap < tObj);
   ```

   Перевірка:

   ```text
   ▶ true [ 100000, 19999900000 ] true
   ```

51. Зайняті комірки ті самі, змінюється лише, хто в якій. Обмін додає крок одному й віднімає в іншого, тож сума стала. Меншає розкид.

52. `▶ 0.37 0.37`

   `(1 − 1/n)ⁿ → 1/e`: понад третина порожніх за коефіцієнта 1.

53. `▶ 77162`

   Лише близько 77 тисяч. Тому 32-бітний хеш не можна вважати «унікальним номером» файла.

54. `▶ false true`

   Запис лишився в старому кошику, а шукаємо в новому. У Java й Python це класична вада змінюваних ключів.

55. `▶ [ 2, 1 ]`

56. `▶ true false`

   Додавання переставне. XOR теж, але пара однакових елементів у ньому знищилася б.

57. `▶ 26376 505800`

   Подвоєння — O(n), додавання сталої — O(n²/k).

58. `▶ 1 64`

   Для ключів із кроком — так: просте число не має з кроком спільних дільників. За степеня двійки треба перемішувати біти самому.

59. Ключ може бути лише у двох місцях, тож досить двох перевірок. Вставка ж може запустити довгий ланцюг вигнань або перебудову; O(1) вона лише в середньому.
