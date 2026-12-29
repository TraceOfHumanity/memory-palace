# Map — словник з ключами будь-якого типу

`Map` — вбудована хеш-таблиця JavaScript: колекція пар «ключ → значення», де ключем може бути що завгодно — рядок, число, об'єкт, функція, `NaN`. Вона зберігає порядок додавання, знає свій розмір за O(1), напряму ітерується й оптимізована для частих вставок і видалень. Там, де об'єкт — це **запис** з відомими полями, `Map` — це **словник** з довільними динамічними ключами: кеші, індекси за id, лічильники, графи, зв'язки між об'єктами.

Пов'язані нотатки: [Object.md](../Object/Object.md), [Set.md](../Set/Set.md), [WeakMap.md](../WeakMap/WeakMap.md), [HashTable.md](../HashTable/HashTable.md), [iterator.md](../iterator/iterator.md), [LinkedList-variants.md](../LinkedList/LinkedList-variants.md).

## 1. API

| Операція | Повертає | Складність |
|---|---|---|
| `new Map(iterable)` | нову мапу з пар `[key, value]` | O(n) |
| `map.set(key, value)` | саму мапу (ланцюжок) | O(1) в середньому |
| `map.get(key)` | значення або `undefined` | O(1) в середньому |
| `map.has(key)` | `boolean` | O(1) в середньому |
| `map.delete(key)` | `true`, якщо ключ був | O(1) в середньому |
| `map.clear()` | `undefined` | O(n) |
| `map.size` | кількість пар | O(1) |
| `keys()`, `values()`, `entries()`, `[Symbol.iterator]` | ітератор | O(1) створення |
| `forEach((value, key, map) => ...)` | `undefined` | O(n) |
| `Map.groupBy(iterable, fn)` | `Map` груп | O(n) |

```js
const users = new Map();
users.set(1, "Ann").set(2, "Bob").set(1, "Anna");
console.log(users, users.size, users.get(1), users.get(3), users.has(2));
console.log(users.delete(2), users.delete(2), [...users]);
users.clear();
console.log(users.size);
```

```text
▶ Map(2) { 1 => 'Anna', 2 => 'Bob' } 2 Anna undefined true
▶ true false [ [ 1, 'Anna' ] ]
▶ 0
```

`set` з наявним ключем оновлює значення, але **не змінює позицію** ключа в порядку ітерації. Щоб перемістити ключ у кінець, його видаляють і додають знову — на цьому побудований LRU-кеш.

## 2. Рівність ключів: SameValueZero

Ключі порівнюються алгоритмом **SameValueZero**: як `===`, але `NaN` дорівнює `NaN`, а `+0` і `-0` вважаються одним ключем (`-0` нормалізується до `+0`). Об'єкти — за посиланням.

```js
const m = new Map();
m.set(NaN, "not a number").set(-0, "zero").set("1", "string one").set(1, "number one");
console.log(m.get(NaN), m.get(0), m.get(+0), Object.is([...m.keys()][1], -0));
console.log(m.get(1), m.get("1"), m.size);

const keyA = { id: 1 };
const byObject = new Map([[keyA, "A"]]);
console.log(byObject.get(keyA), byObject.get({ id: 1 }));
```

```text
▶ not a number zero zero false
▶ number one string one 4
▶ A undefined
```

Наслідок: ключем не може бути «значення об'єкта» — лише конкретний об'єкт. Для складених ключів (координати, пари id) використовують рядок (`` `${x},${y}` ``), вкладені мапи або канонічні об'єкти з реєстру.

Мутація об'єкта-ключа не впливає на мапу: ключ — це посилання, а не вміст.

```js
const point = { x: 1 };
const labels = new Map([[point, "P"]]);
point.x = 99;
console.log(labels.get(point), [...labels.keys()][0]);
```

```text
▶ P { x: 99 }
```

## 3. Порядок і ітерація

`Map` перебирається в порядку **першого додавання** ключів — для будь-яких типів (на відміну від об'єкта, де цілі ключі йдуть першими).

```js
const order = new Map([
  ["b", 1],
  [2, "two"],
  ["a", 3],
  [1, "one"],
]);
console.log([...order.keys()]);
const asObject = Object.fromEntries(order);
console.log(Object.keys(asObject));
```

```text
▶ [ 'b', 2, 'a', 1 ]
▶ [ '1', '2', 'b', 'a' ]
```

Способи обходу:

```js
const scores = new Map([
  ["Ann", 90],
  ["Bob", 72],
]);
for (const [name, score] of scores) console.log(name, score);
scores.forEach((score, name) => console.log(`${name}=${score}`));
console.log([...scores.keys()], [...scores.values()], [...scores.entries()]);
console.log(Array.from(scores, ([n, s]) => `${n}:${s}`));
```

```text
▶ Ann 90
▶ Bob 72
▶ Ann=90
▶ Bob=72
▶ [ 'Ann', 'Bob' ] [ 90, 72 ] [ [ 'Ann', 90 ], [ 'Bob', 72 ] ]
▶ [ 'Ann:90', 'Bob:72' ]
```

`forEach` передає `(value, key)` — значення першим, на відміну від `entries()`.

### Зміна під час обходу

Ітератори `Map` **живі**: вони бачать зміни, зроблені під час обходу. Видалений ще не відвіданий ключ не буде відвіданий, доданий під час обходу — буде, оновлення значення відвіданого ключа не повертає його в обхід. Обхід не кидає помилок через зміну, але додавання в циклі може зробити його нескінченним.

```js
const live = new Map([
  [1, "a"],
  [2, "b"],
  [3, "c"],
]);
for (const [k] of live) {
  if (k === 1) {
    live.delete(2);
    live.set(4, "d");
    live.set(1, "A");
  }
  console.log(k);
}
console.log([...live]);

const it = live.keys();
live.clear();
live.set(9, "z");
console.log([...it]);
```

```text
▶ 1
▶ 3
▶ 4
▶ [ [ 1, 'A' ], [ 3, 'c' ], [ 4, 'd' ] ]
▶ [ 9 ]
```

Ітератори — одноразові: після вичерпання вони завжди повертають `done: true`. Щоб пройти мапу двічі, викликайте `keys()` знову.

## 4. Перетворення

| З | У | Як |
|---|---|---|
| об'єкт | `Map` | `new Map(Object.entries(obj))` |
| `Map` | об'єкт | `Object.fromEntries(map)` (ключі стануть рядками) |
| масив пар | `Map` | `new Map(pairs)` |
| `Map` | масив пар | `[...map]`, `Array.from(map)` |
| масив об'єктів | індекс за полем | `new Map(arr.map((o) => [o.id, o]))` |
| `Map` | JSON | `JSON.stringify([...map])` або через `Object.fromEntries` |

```js
const config = new Map(Object.entries({ host: "localhost", port: 8080 }));
console.log(config.get("port"), Object.fromEntries(config));

const withObjectKey = new Map([[{ id: 1 }, "x"], [2, "y"]]);
console.log(Object.fromEntries(withObjectKey), JSON.stringify(withObjectKey), JSON.stringify([...withObjectKey]));

const restored = new Map(JSON.parse(JSON.stringify([...new Map([[1, { a: 1 }]])])));
console.log(restored.get(1), restored.has("1"));
console.log(structuredClone(new Map([[1, new Map([[2, 3]])]])));
```

```text
▶ 8080 { host: 'localhost', port: 8080 }
▶ { '2': 'y', '[object Object]': 'x' } {} [[{"id":1},"x"],[2,"y"]]
▶ { a: 1 } false
▶ Map(1) { 1 => Map(1) { 2 => 3 } }
```

`JSON.stringify(map)` дає `{}`: у мапи немає власних enumerable-властивостей. Серіалізуйте масив пар. `structuredClone` копіює мапи глибоко, разом з вкладеними мапами й об'єктами-ключами.

`new Map(iterable)` вимагає, щоб кожен елемент був об'єктом (беруться його `[0]` і `[1]`); примітив кидає `TypeError`.

```js
try {
  new Map([1, 2]);
} catch (e) {
  console.log(e.name, e.message);
}
console.log(new Map([[1]]), new Map([{ 0: "key", 1: "value", length: 2 }]));
```

```text
▶ TypeError Iterator value 1 is not an entry object
▶ Map(1) { 1 => undefined } Map(1) { 'key' => 'value' }
```

## 5. Групування й агрегування

`Map.groupBy(iterable, keyFn)` групує в `Map`, і ключ групи може бути будь-яким значенням (на відміну від `Object.groupBy`, де ключ стає рядком).

```js
const orders = [
  { id: 1, customer: { name: "Ann" }, total: 30 },
  { id: 2, customer: { name: "Bob" }, total: 10 },
  { id: 3, customer: null, total: 5 },
];
orders[1].customer = orders[0].customer;
const byCustomer = Map.groupBy(orders, (o) => o.customer);
console.log(byCustomer.size, byCustomer.get(orders[0].customer).map((o) => o.id), byCustomer.get(null).length);

const totals = new Map();
for (const o of orders) totals.set(o.customer?.name ?? "guest", (totals.get(o.customer?.name ?? "guest") ?? 0) + o.total);
console.log(totals);
```

```text
▶ 2 [ 1, 2 ] 1
▶ Map(2) { 'Ann' => 40, 'guest' => 5 }
```

Прийом «отримати або створити» (у майбутньому — `getOrInsert`, поки що вручну):

```js
const graph = new Map();
const neighbors = (node) => {
  let list = graph.get(node);
  if (!list) graph.set(node, (list = []));
  return list;
};
for (const [a, b] of [["A", "B"], ["A", "C"], ["B", "C"]]) {
  neighbors(a).push(b);
  neighbors(b).push(a);
}
console.log(graph);
```

```text
▶ Map(3) {
▶   'A' => [ 'B', 'C' ],
▶   'B' => [ 'A', 'C' ],
▶   'C' => [ 'A', 'B' ]
▶ }
```

## 6. `Map` чи `Object`

| Критерій | `Map` | `Object` |
|---|---|---|
| типи ключів | будь-які | рядки й символи |
| успадковані ключі | немає | є, якщо не `Object.create(null)` |
| порядок | порядок вставки | цілі ключі спочатку |
| розмір | `size` за O(1) | `Object.keys(o).length` за O(n) |
| ітерація | напряму | через `Object.entries` |
| часті `set`/`delete` | швидко | повільно після `delete` (режим словника) |
| JSON | вручну | напряму |
| деструктуризація, `?.`, літерал | ні | так |
| поля з відомою схемою | незручно | ідеально (форми V8) |

```js
const counts = {};
const counts2 = new Map();
for (const w of ["constructor", "a", "__proto__", "a"]) {
  counts[w] = (counts[w] ?? 0) + 1;
  counts2.set(w, (counts2.get(w) ?? 0) + 1);
}
console.log(typeof counts.constructor, Object.keys(counts));
console.log(counts2);
```

```text
▶ string [ 'constructor', 'a' ]
▶ Map(3) { 'constructor' => 1, 'a' => 2, '__proto__' => 1 }
```

Для довільних ключів з даних користувача `Map` безпечніша: тут немає `__proto__`, `constructor` і prototype pollution.

## 7. Як `Map` влаштована всередині

Специфікація вимагає, щоб операції `Map` в середньому були швидшими за лінійні, і задає порядок ітерації. V8 реалізує це **детермінованою хеш-таблицею** (OrderedHashMap): записи лежать у масиві в порядку додавання, а окремий масив «кошиків» зберігає ланцюжки індексів записів з однаковим хешем.

- **Хеш ключа**: для рядків — хеш вмісту (обчислюється один раз і кешується в рядку), для чисел — від значення, для об'єктів — випадковий «ідентифікаційний хеш», що зберігається в об'єкті при першому використанні як ключа.
- **Видалення** лише позначає запис як порожній; ітератори пропускають такі записи, тому обхід стабільний при зміні.
- **Перебудова**: коли записів (включно з видаленими) стає забагато, таблиця перевиділяється вдвічі більшою (або меншою після масових видалень) з ущільненням — амортизовано O(1) на операцію.

Пам'ять: `Map` займає більше, ніж об'єкт з тими самими полями (кожен запис — ключ, значення й посилання в ланцюжку), але на великих динамічних словниках виграє в швидкості. Детальніше про хеш-таблиці загалом — у [HashTable.md](../HashTable/HashTable.md).

`Map` тримає ключі **сильно**: поки мапа жива, ключі-об'єкти не можуть бути зібрані. Для метаданих, прив'язаних до часу життя об'єкта, існує [WeakMap.md](../WeakMap/WeakMap.md).

```js
const cache = new Map();
let obj = { big: new Array(1e6).fill(0) };
cache.set(obj, "meta");
obj = null;
globalThis.gc();
console.log(cache.size, [...cache.keys()][0].big.length);
```

```text
▶ 1 1000000
```

## 8. Підкласи й обгортки

`Map` можна наслідувати, щоб додати поведінку: значення за замовчуванням, обмеження розміру, валідацію ключів. Конструктор `Map` викликає **`this.set`** для кожної початкової пари, тож перевизначений `set` спрацює й на початкових даних.

```js
class DefaultMap extends Map {
  constructor(factory, entries) {
    super(entries);
    this.factory = factory;
  }
  get(key) {
    if (!this.has(key)) this.set(key, this.factory(key));
    return super.get(key);
  }
}
const multi = new DefaultMap(() => []);
multi.get("fruits").push("apple");
multi.get("fruits").push("pear");
console.log(multi, multi instanceof Map);

class UpperKeys extends Map {
  set(key, value) {
    return super.set(String(key).toUpperCase(), value);
  }
}
console.log(new UpperKeys([["a", 1]]));
```

```text
▶ DefaultMap(1) {
▶   'fruits' => [ 'apple', 'pear' ],
▶   factory: [Function (anonymous)]
▶ } true
▶ UpperKeys(1) [Map] { 'A' => 1 }
```

## 9. Типові застосування

- **Індекс за ідентифікатором**: `new Map(items.map((i) => [i.id, i]))` — пошук за O(1) замість `find` за O(n).
- **Кеш і мемоізація**: ключ — аргумент (або серіалізований набір аргументів), значення — результат; для обмеження розміру — LRU через порядок вставки.
- **Лічильник частот**: `map.set(x, (map.get(x) ?? 0) + 1)`.
- **Мультимапа**: ключ → масив чи `Set` значень (граф, індекс тегів).
- **Двобічна мапа**: дві `Map` для пошуку в обидва боки.
- **Метадані до об'єктів**, коли вони мають жити довше за об'єкт (інакше — `WeakMap`).
- **Стан у бібліотеках**: реєстри обробників, підписок, з'єднань за ключем.

LRU-кеш на одній `Map` — прийом, що спирається на порядок вставки й O(1) видалення:

```js
class LRU {
  #map = new Map();
  constructor(limit) {
    this.limit = limit;
  }
  get(key) {
    if (!this.#map.has(key)) return undefined;
    const value = this.#map.get(key);
    this.#map.delete(key);
    this.#map.set(key, value);
    return value;
  }
  set(key, value) {
    this.#map.delete(key);
    this.#map.set(key, value);
    if (this.#map.size > this.limit) this.#map.delete(this.#map.keys().next().value);
    return this;
  }
  keys() {
    return [...this.#map.keys()];
  }
}
const lru = new LRU(2);
lru.set("a", 1).set("b", 2);
lru.get("a");
lru.set("c", 3);
console.log(lru.keys());
```

```text
▶ [ 'a', 'c' ]
```

## 10. Упорядкована хеш-таблиця власноруч

Дві обіцянки `Map` сперечаються: швидкий пошук потребує розкидати ключі, а порядок вставки — тримати їх поспіль. Розв'язок — **два масиви**: записи лежать підряд, а кошики зберігають лише номери записів.

```js
class OrderedMap {
  #buckets = new Array(4).fill(-1);
  #entries = [];
  #size = 0;
  rebuilds = 0;

  static #hash(key) {
    const text = `${typeof key}:${key}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 0;
  }
  #find(key) {
    const bucket = OrderedMap.#hash(key) % this.#buckets.length;
    for (let i = this.#buckets[bucket]; i !== -1; i = this.#entries[i].next) {
      const entry = this.#entries[i];
      if (!entry.deleted && Object.is(entry.key, key)) return entry;
    }
    return undefined;
  }
  get size() {
    return this.#size;
  }
  get(key) {
    return this.#find(key)?.value;
  }
  set(key, value) {
    const found = this.#find(key);
    if (found) {
      found.value = value;
      return this;
    }
    if (this.#entries.length === this.#buckets.length * 2) this.#rebuild();
    this.#append(key, value);
    this.#size++;
    return this;
  }
  delete(key) {
    const found = this.#find(key);
    if (!found) return false;
    found.deleted = true;
    found.key = found.value = undefined;
    this.#size--;
    return true;
  }
  #append(key, value) {
    const bucket = OrderedMap.#hash(key) % this.#buckets.length;
    this.#entries.push({ key, value, deleted: false, next: this.#buckets[bucket] });
    this.#buckets[bucket] = this.#entries.length - 1;
  }
  #rebuild() {
    this.rebuilds++;
    const alive = this.#entries.filter((entry) => !entry.deleted);
    const capacity = alive.length > this.#buckets.length ? this.#buckets.length * 2 : this.#buckets.length;
    this.#buckets = new Array(capacity).fill(-1);
    this.#entries = [];
    for (const { key, value } of alive) this.#append(key, value);
  }
  *[Symbol.iterator]() {
    for (let i = 0; i < this.#entries.length; i++) {
      const entry = this.#entries[i];
      if (!entry.deleted) yield [entry.key, entry.value];
    }
  }
}

const map = new OrderedMap();
for (const word of ["pear", "fig", "kiwi", "plum"]) map.set(word, word.length);
map.set("fig", 100).delete("kiwi");
map.set(1, "number").set("1", "string");
console.log([...map].join(" | "), map.size);

const mine = new OrderedMap();
const real = new Map();
let seed = 5;
for (let i = 0; i < 5000; i++) {
  seed = (seed * 48271) % 2147483647;
  const key = seed % 300;
  if (seed % 5 === 0) {
    mine.delete(key);
    real.delete(key);
  } else {
    mine.set(key, i);
    real.set(key, i);
  }
}
console.log(JSON.stringify([...mine]) === JSON.stringify([...real]), mine.size === real.size, mine.rebuilds > 0);
```

```text
▶ pear,4 | fig,100 | plum,4 | 1,number | 1,string 5
▶ true true true
```

П'ять тисяч випадкових дій дали той самий вміст **і той самий порядок**, що й справжня `Map`. На що звернути увагу:

- **Ланцюжок — це числа**, `next` вказує на попередній запис у тому ж кошику. Окремих об'єктів-списків немає.
- **Видалення лишає могилку.** Зсунути записи не можна: зламалися б номери в кошиках і живі ітератори. Могилки прибирає перебудова.
- **Перебудова не завжди росте.** Якщо половина записів — могилки, досить ущільнити в тому самому розмірі.
- Обхід читає `entries` за номером, тому бачить додане під час обходу. (Цей спрощений ітератор ламається, якщо перебудова станеться посеред обходу; справжній рушій переводить ітератори на нову таблицю.)

## 11. Складені ключі

`map.get([1, 2])` нічого не знайде: новий масив — новий ключ. Три способи:

```js
const byString = new Map([[JSON.stringify([1, "2"]), "a"]]);
console.log(byString.get(JSON.stringify([1, "2"])), byString.get(JSON.stringify([1, 2])));
console.log(`${"a|b"}|${"c"}` === `${"a"}|${"b|c"}`);

class TupleMap {
  static #VALUE = Symbol("value");
  #root = new Map();
  set(keys, value) {
    let node = this.#root;
    for (const key of keys) {
      if (!node.has(key)) node.set(key, new Map());
      node = node.get(key);
    }
    node.set(TupleMap.#VALUE, value);
    return this;
  }
  get(keys) {
    let node = this.#root;
    for (const key of keys) {
      node = node.get(key);
      if (node === undefined) return undefined;
    }
    return node.get(TupleMap.#VALUE);
  }
}
const user = { name: "Ann" };
const prices = new TupleMap().set([user, "tea"], 40).set([user], "any");
console.log(prices.get([user, "tea"]), prices.get([user]), prices.get([{ name: "Ann" }, "tea"]));

const WIDTH = 1000;
const cell = (x, y) => y * WIDTH + x;
console.log(new Map([[cell(3, 2), "wall"]]).get(cell(3, 2)));
```

```text
▶ a undefined
▶ true
▶ 40 any undefined
▶ wall
```

| Спосіб | Коли | Пастка |
|---|---|---|
| Рядок | примітиви | роздільник усередині даних: `a\|b` + `c` = `a` + `b\|c`; `JSON.stringify` від цього захищений |
| Дерево з `Map` | є об'єкти, різна довжина | гілки самі не зникають |
| Одне число | малі цілі з відомою межею | вихід за межу дає чужу клітинку |

## 12. Різновиди словників

```js
class Counter extends Map {
  add(key, n = 1) {
    return this.set(key, (this.get(key) ?? 0) + n);
  }
  top(k) {
    return [...this].sort((a, b) => b[1] - a[1]).slice(0, k);
  }
}
const counter = new Counter();
for (const word of "to be or not to be to".split(" ")) counter.add(word);
console.log(counter.top(2));

class BiMap {
  #forward = new Map();
  #back = new Map();
  set(key, value) {
    if (this.#forward.has(key)) this.#back.delete(this.#forward.get(key));
    if (this.#back.has(value)) this.#forward.delete(this.#back.get(value));
    this.#forward.set(key, value);
    this.#back.set(value, key);
    return this;
  }
  get = (key) => this.#forward.get(key);
  keyOf = (value) => this.#back.get(value);
  get size() {
    return this.#forward.size;
  }
}
const seats = new BiMap().set("Ann", 1).set("Bob", 2).set("Ann", 2);
console.log(seats.get("Ann"), seats.keyOf(2), seats.get("Bob"), seats.keyOf(1), seats.size);

class ExpiringMap {
  #items = new Map();
  constructor(ttl, now = Date.now) {
    this.ttl = ttl;
    this.now = now;
  }
  set(key, value) {
    this.#items.delete(key);
    this.#items.set(key, { value, until: this.now() + this.ttl });
    for (const [oldKey, { until }] of this.#items) {
      if (until > this.now()) break;
      this.#items.delete(oldKey);
    }
    return this;
  }
  get(key) {
    const item = this.#items.get(key);
    return item && item.until > this.now() ? item.value : undefined;
  }
  get stored() {
    return this.#items.size;
  }
}
let time = 0;
const cache = new ExpiringMap(10, () => time);
cache.set("a", 1);
time = 6;
cache.set("b", 2);
time = 12;
console.log(cache.get("a"), cache.get("b"), cache.stored, cache.set("c", 3).stored);
```

```text
▶ [ [ 'to', 3 ], [ 'be', 2 ] ]
▶ 2 Ann undefined undefined 1
▶ undefined 2 2 2
```

- **Двобічна мапа** береже інваріант «одне до одного». Пересадили Ann на місце Bob — застаріли **обидва** старі зв'язки, і забути один із них — типова вада.
- **Мапа зі строком** не потребує таймерів. Строк однаковий для всіх, тож порядок вставки збігається з порядком застарівання: старі завжди спереду, і прибирання зупиняється на першому свіжому.

## 13. З'єднання таблиць

Замовлення з одного запиту, користувачі з іншого. Цикл у циклі — O(n·m). База даних робить інакше — **хеш-з'єднання**: побудувати словник за меншою стороною, пройти більшу.

```js
const users = Array.from({ length: 1000 }, (_, id) => ({ id, name: `u${id}` }));
const orders = Array.from({ length: 5000 }, (_, i) => ({ id: i, userId: (i * 7) % 1200 }));

let steps = 0;
const nested = orders.flatMap((order) => {
  const user = users.find((u) => (steps++, u.id === order.userId));
  return user ? [`${order.id}:${user.name}`] : [];
});
console.log("nested:", steps);

steps = 0;
const byId = new Map(users.map((user) => (steps++, [user.id, user])));
const joined = orders.flatMap((order) => {
  steps++;
  const user = byId.get(order.userId);
  return user ? [`${order.id}:${user.name}`] : [];
});
console.log("hash:", steps, joined.join() === nested.join(), orders.length - joined.length);
```

```text
▶ nested: 2905000
▶ hash: 6000 true 829
```

Мільйони кроків проти шести тисяч за однакової відповіді. Замовлення без користувача зникли — це внутрішнє з'єднання; щоб лишити їх, повертайте `null` замість пропуску (ліве з'єднання).

## Кілька способів зрозуміти

**1. Як телефонна книга.** Ключ — ім'я, значення — номер; пошук за ім'ям миттєвий, незалежно від розміру книги. Тільки в цій книзі «іменем» може бути будь-що: об'єкт користувача, DOM-вузол, функція.

**2. Як хеш-таблиця з пам'яттю порядку.** Усередині — масив записів у порядку додавання плюс таблиця хешів для швидкого пошуку. Ця модель пояснює O(1) операції, детермінований порядок, «живі» ітератори й те, чому видалення не ламає обхід.

**3. Як «правильний словник» замість об'єкта.** Об'єкт тягне за собою прототип, перетворює ключі на рядки, сортує цілі ключі й сповільнюється від `delete`. `Map` позбавлена всього цього: ключі такі, як ви їх поклали, без сюрпризів.

**4. Як відображення між двома світами.** `Map` описує функцію «ключ → значення», задану таблицею: індекс `id → запис`, граф `вершина → сусіди`, кеш `аргумент → результат`. Коли в коді з'являється `arr.find((x) => x.id === id)` у циклі, це сигнал, що бракує саме такого відображення.

### Ключовий приклад: дві покупки на рівно 100 — трьома способами

```js
const prices = [15, 70, 40, 85, 30];

const nested = (list, target) => {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i] + list[j] === target) return [i, j];
  return null;
};
const pointers = (list, target) => {
  const order = list.map((price, index) => ({ price, index })).sort((a, b) => a.price - b.price);
  let left = 0;
  let right = order.length - 1;
  while (left < right) {
    const sum = order[left].price + order[right].price;
    if (sum === target) return [order[left].index, order[right].index].sort((a, b) => a - b);
    if (sum < target) left++;
    else right--;
  }
  return null;
};
const withMap = (list, target) => {
  const seen = new Map();
  for (const [i, price] of list.entries()) {
    if (seen.has(target - price)) return [seen.get(target - price), i];
    seen.set(price, i);
  }
  return null;
};
console.log(nested(prices, 100), pointers(prices, 100), withMap(prices, 100));
console.log(withMap([50], 100), withMap([50, 50], 100));
```

```text
▶ [ 0, 3 ] [ 0, 3 ] [ 0, 3 ]
▶ null [ 0, 1 ]
```

- **Цикл у циклі** ✓ — O(n²), для десятка елементів найпростіше.
- **Сортування й два вказівники** ✓ — O(n log n), майже без пам'яті, якщо вже впорядковано.
- **`Map`** ✓ — O(n): замість «чи є пара?» питаємо «**чи бачив я вже те, чого бракує?**»

Відповіді тут можуть різнитися, якщо пар кілька: `15 + 85` і `70 + 30` обидві правильні. **Урок:** словник міняє пам'ять на час. Щойно всередині циклу щось шукають — спитайте, чи не можна це запам'ятати.

### Передбачте

1. `new Map([[NaN, 1]]).get(0 / 0)`. 2. У циклі по мапі видаляємо поточний ключ. Чи пропустимо наступний? 3. `map.set("a", 1).set("b", 2).set("a", 3)`. Який ключ перший?

*Міркування:* 1 — `1`: `NaN` дорівнює собі. 2 — ні, на відміну від `splice` у масиві: запис стає могилкою, номери не зсуваються. 3 — `"a"`: оновлення не змінює місця.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `map[key] = value` | створюється звичайна властивість об'єкта, мапа порожня | `map.set(key, value)` |
| `map.get({ id: 1 })` | інший об'єкт — інший ключ, `undefined` | зберігати посилання або рядковий ключ |
| `JSON.stringify(map)` | `"{}"` | `JSON.stringify([...map])` |
| `map.length` | `undefined` | `map.size` |
| `new Map(obj)` | `TypeError`: об'єкт не iterable | `new Map(Object.entries(obj))` |
| `Object.fromEntries(map)` з ключами-об'єктами | усі стають `"[object Object]"` | залишити `Map` або серіалізувати пари |
| `forEach((key, value) => ...)` | аргументи навпаки | `(value, key) => ...` |
| `set` у циклі `for...of` по тій самій мапі | можливий нескінченний цикл | збирати зміни окремо |
| `map.get(k) \|\| def` | `0`, `""` і `false` замінюються | `map.has(k) ? map.get(k) : def` або `??` |
| `Map` для кешу об'єктів з обмеженим життям | витік пам'яті | `WeakMap` або LRU з лімітом |
| складений ключ масивом `[x, y]` | щоразу новий масив, кеш не працює | рядок `` `${x},${y}` `` або вкладені мапи |
| `Map` для запису з фіксованими полями | гірша читабельність і пам'ять | звичайний об'єкт чи клас |

## Шпаргалка

```js
new Map([[k, v], ...])  new Map(Object.entries(obj))  Object.fromEntries(map)  [...map]
map.set(k, v).set(k2, v2)  map.get(k)  map.has(k)  map.delete(k)  map.clear()  map.size
for (const [k, v] of map)  map.forEach((v, k) => ...)  map.keys() / values() / entries()
Map.groupBy(items, fn)  map.set(k, (map.get(k) ?? 0) + 1)  map.get(k) ?? (map.set(k, []), map.get(k))
ключі: SameValueZero (NaN = NaN, -0 = +0, об'єкти за посиланням)  порядок: перша вставка
JSON.stringify([...map])  new Map(JSON.parse(json))  structuredClone(map)
LRU: delete + set переносить у кінець, map.keys().next().value — найстаріший
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const m = new Map();
console.log(m.set("a", 1) === m, m.set("a", 2).get("a"), m.size, m.get("b"), m.has("a"));
```

**2.** Що виведе код?

```js
const m = new Map([[1, "number"], ["1", "string"], [true, "bool"], [null, "null"], [undefined, "undef"]]);
console.log(m.size, m.get(1), m.get("1"), m.get(null), m.get(undefined), m.get());
```

**3.** Що виведе код?

```js
const m = new Map([[NaN, "nan"], [0, "zero"]]);
console.log(m.get(NaN), m.get(-0), m.has(Number("abc")), m.size);
m.set(-0, "minus zero");
console.log(m.size, m.get(0));
```

**4.** Що виведе код?

```js
const a = { id: 1 };
const m = new Map([[a, "A"]]);
console.log(m.get(a), m.get({ id: 1 }), m.has(a));
a.id = 2;
console.log(m.get(a));
```

**5.** Що виведе код?

```js
const m = new Map();
m["x"] = 1;
m.set("y", 2);
console.log(m.size, m.get("x"), m.x, Object.keys(m), [...m.keys()]);
```

**6.** Що виведе код?

```js
const m = new Map([["a", 1], ["b", 2]]);
console.log(m.delete("a"), m.delete("a"), m.size, m.clear(), m.size);
```

**7.** Що виведе код?

```js
const m = new Map([["z", 1], [2, "two"], ["a", 3], [1, "one"]]);
console.log([...m.keys()], Object.keys(Object.fromEntries(m)));
```

**8.** Що виведе код?

```js
const m = new Map([["x", 10], ["y", 20]]);
m.forEach((a, b) => console.log(a, b));
console.log([...m.entries()][1], [...m.values()]);
```

**9.** Що виведе код?

```js
const m = new Map([["a", 1]]);
m.set("b", 2);
m.set("a", 3);
console.log([...m]);
m.delete("a");
m.set("a", 4);
console.log([...m]);
```

**10.** Що виведе код?

```js
const m = new Map([["count", 0], ["name", ""]]);
console.log(m.get("count") || 10, m.get("count") ?? 10, JSON.stringify(m.get("name") ?? "anon"), m.get("missing") ?? "default");
```

### Рівень 2. Перетворення та ітерація

**11.** Що виведе код?

```js
const m = new Map([[1, { a: 1 }], [{ k: 1 }, "obj"]]);
console.log(JSON.stringify(m), JSON.stringify([...m]), JSON.stringify(Object.fromEntries(m)));
```

**12.** Що виведе код?

```js
const obj = { a: 1, b: 2 };
const m = new Map(Object.entries(obj));
m.set("c", 3);
console.log(m.get("a"), Object.fromEntries(m), obj);
new Map(obj);
```

**13.** Що виведе код?

```js
console.log(new Map([[1]]).get(1), new Map([[1, 2, 3]]).get(1), new Map([{ 0: "k", 1: "v" }]).get("k"));
new Map(["ab"]);
```

**14.** Що виведе код?

```js
const m = new Map([[1, "a"], [2, "b"], [3, "c"]]);
for (const [k] of m) {
  if (k === 1) {
    m.delete(3);
    m.set(4, "d");
  }
  console.log(k);
}
```

**15.** Що виведе код?

```js
const m = new Map([[1, "a"]]);
const it = m.entries();
console.log(it.next(), it.next());
m.set(2, "b");
console.log(it.next(), [...m.entries()].length);
```

**16.** Що виведе код?

```js
const m = new Map([["a", 1], ["b", 2], ["c", 3]]);
const doubled = new Map([...m].map(([k, v]) => [k, v * 2]));
const filtered = new Map([...m].filter(([, v]) => v !== 2));
console.log(doubled, filtered, m.get("b"));
```

**17.** Що виведе код?

```js
const items = [
  { id: 7, name: "pen" },
  { id: 3, name: "cup" },
  { id: 7, name: "pencil" },
];
const byId = new Map(items.map((i) => [i.id, i]));
console.log(byId.size, byId.get(7).name, [...byId.keys()]);
```

**18.** Що виведе код?

```js
const g = Map.groupBy([1, 2, 3, 4, 5, 6], (n) => (n % 3 === 0 ? "fizz" : n % 2 === 0));
console.log(g, g.get(true), g.get("true"));
```

**19.** Що виведе код?

```js
const inner = new Map([["x", 1]]);
const outer = new Map([[inner, inner]]);
const c = structuredClone(outer);
const [k, v] = [...c][0];
console.log(k === v, k === inner, k.get("x"), c.get(inner));
```

**20.** Що виведе код?

```js
const m = new Map([[1, "a"], [2, "b"]]);
const [first] = m;
const [[k2, v2]] = [...m].slice(-1);
console.log(first, k2, v2, m.keys().next().value, Math.max(...m.keys()));
```

### Рівень 3. Поведінка й порівняння з Object

**21.** Що виведе код?

```js
const words = ["toString", "x", "__proto__", "x"];
const o = {};
const m = new Map();
for (const w of words) {
  o[w] = (o[w] ?? 0) + 1;
  m.set(w, (m.get(w) ?? 0) + 1);
}
console.log(Object.keys(o), typeof o.toString);
console.log([...m]);
```

**22.** Що виведе код?

```js
const memo = new Map();
const slowSquare = (n) => {
  if (memo.has(n)) return memo.get(n) + " (cached)";
  memo.set(n, n * n);
  return memo.get(n);
};
console.log(slowSquare(4), slowSquare(4), slowSquare("4"), memo.size);
```

**23.** Що виведе код?

```js
const cache = new Map();
const key1 = [1, 2];
cache.set(key1, "sum=3");
console.log(cache.get([1, 2]), cache.get(key1), cache.get(String([1, 2])));
const byString = new Map([[String([1, 2]), "sum=3"]]);
console.log(byString.get(`${1},${2}`));
```

**24.** Що виведе код?

```js
class CountingMap extends Map {
  sets = 0;
  set(k, v) {
    this.sets = (this.sets ?? 0) + 1;
    return super.set(k, v);
  }
}
const cm = new CountingMap([["a", 1], ["b", 2]]);
cm.set("c", 3);
console.log(cm.size, cm.sets, cm instanceof Map);
```

**25.** Що виведе код?

```js
const m = new Map([["a", 1]]);
const copy = new Map(m);
copy.set("a", 99);
const sameRef = m;
sameRef.set("b", 2);
console.log(m.get("a"), copy.get("a"), m.size, copy.size, m === copy);
```

**26.** Що виведе код?

```js
const m = new Map([[{ n: 1 }, "a"]]);
const [[key]] = m;
key.n = 2;
const keyCopy = structuredClone(key);
console.log(m.get(key), m.get(keyCopy), [...m.keys()][0].n);
```

**27.** Що виведе код?

```js
const m = new Map();
const fn = () => 1;
m.set(fn, "function").set(Symbol.for("s"), "symbol").set(10n, "bigint").set(globalThis.document?.body ?? "no-dom", "fallback");
console.log(m.get(fn), m.get(Symbol.for("s")), m.get(10n), m.get(BigInt(10)), m.size);
```

**28.** Що виведе код?

```js
const visits = ["home", "about", "home", "blog", "home", "about"];
const counts = new Map();
for (const page of visits) counts.set(page, (counts.get(page) ?? 0) + 1);
const top = [...counts].sort((a, b) => b[1] - a[1]);
console.log(top, top[0][0]);
```

**29.** Що виведе код?

```js
const m = new Map([[1, "a"]]);
console.log(m.has("1"), m.get(1.0), m.get(Number("1")), m.has(1n), m.get(0.5 + 0.5));
m.size = 10;
```

**30.** Що виведе код?

```js
const m = new Map();
m.set("a", 1).set("b", 2).set("c", 3);
const removed = [];
for (const [k, v] of m) if (v % 2) removed.push(k);
removed.forEach((k) => m.delete(k));
console.log([...m], removed);
```

### Рівень 4. Питання

**31.** Коли використовувати `Map`, а коли звичайний об'єкт?

**32.** Що таке SameValueZero і чим він відрізняється від `===` та `Object.is`?

**33.** Як поводяться ітератори `Map`, якщо змінювати мапу під час обходу?

**34.** Як влаштована `Map` у V8 і чому всі основні операції в середньому O(1)?

**35.** Чому `Map` може спричинити витік пам'яті і чим тут допомагає `WeakMap`?

**36.** Як зробити складений ключ (наприклад, пару координат чи набір аргументів функції) для `Map`?

### Рівень 5. Практика

**37.** Напишіть `memoize(fn)` для функцій з кількома аргументами будь-якого типу (включно з об'єктами) через дерево вкладених `Map`. Виведіть кількість реальних викликів.

**38.** Реалізуйте `LRUCache` на одній `Map` з методами `get`, `set`, `has` і лімітом розміру. Покажіть порядок витіснення.

**39.** Напишіть клас `BiMap` — двобічну мапу з методами `set(key, value)`, `getByKey`, `getByValue`, `deleteByKey`. Значення мають бути унікальними: при встановленні значення, що вже належить іншому ключу, старий зв'язок видаляється.

**40.** Напишіть `MultiMap` (ключ → `Set` значень) з методами `add`, `get` (повертає масив), `delete(key, value)` (видаляє ключ, коли множина спорожніла) і `size` — кількість усіх пар.

**41.** Напишіть `twoSum(nums, target)`, що за O(n) повертає індекси двох різних елементів із сумою `target` (або `null`), використовуючи `Map` «значення → індекс».

**42.** Напишіть `groupAnagrams(words)`, що групує слова-анаграми (ключ — відсортовані літери в нижньому регістрі) і повертає масив груп у порядку першої появи групи.

**43.** Напишіть `firstUnique(str)`, що повертає перший символ (кодову точку), який трапляється в рядку рівно один раз, або `null`, за O(n), спираючись на порядок вставки `Map`.

**44.** Напишіть `topK(items, k)`, що повертає `k` найчастіших значень з їхніми частотами (при рівності — у порядку першої появи), використовуючи `Map` і стабільне сортування.

**45.** Напишіть `subarraySumCount(nums, k)` — кількість суцільних підмасивів із сумою `k` за O(n) через `Map` префіксних сум.

**46.** Напишіть `TTLMap`, де кожен запис має час життя: `set(key, value, ttlMs)`, `get(key)` (протерміновані видаляються й дають `undefined`), `size` рахує лише живі записи. Використайте ручний годинник `now()` для детермінованої перевірки.

**47.** Напишіть `buildGraph(edges)` для неорієнтованого графа (`Map` вершина → `Set` сусідів) і `bfsDistances(graph, start)`, що повертає `Map` відстаней у кількості ребер у порядку обходу.

**48.** Напишіть `sameFrequencies(a, b)`, що перевіряє, чи містять два масиви ті самі значення з тими самими частотами (порядок не важливий), за O(n) однією `Map` з лічильниками.

**49.** Напишіть `serializeMap(map)` і `deserializeMap(json)`, що зберігають `Map` з вкладеними `Map` і `Date` у JSON за допомогою `replacer` і `reviver` (теги `{ $map: [...] }` і `{ $date: "..." }`). Перевірте круговий обмін.

**50.** Порівняйте швидкість пошуку за id: 2000 пошуків через `Array.prototype.find` у масиві з 20 000 об'єктів і через `Map`. Виведіть, чи результати однакові, і чи `Map` швидша хоча б у 20 разів.

### Рівень 6. Глибше

**51.** Навіщо `Map` тримає записи окремо від кошиків?

**52.** Чому видалений запис не вирізають одразу?

**53.** Отримати або створити: один прохід замість двох методів.

```js
const groups = new Map();
const upsert = (map, key, create) => {
  let v = map.get(key);
  if (v === undefined && !map.has(key)) map.set(key, (v = create()));
  return v;
};
for (const w of ["fig", "kiwi", "pea"]) upsert(groups, w.length, () => []).push(w);
console.log(groups);
```

**54.** Перша літера, що не повторюється.

```js
const first = (s) => {
  const n = new Map();
  for (const c of s) n.set(c, (n.get(c) ?? 0) + 1);
  for (const [c, k] of n) if (k === 1) return c;
  return null;
};
console.log(first("swiss"), first("aabb"));
```

**55.** Скільки підмасивів мають суму `k`?

```js
const count = (list, k) => {
  const seen = new Map([[0, 1]]);
  let sum = 0,
    n = 0;
  for (const x of list) {
    sum += x;
    n += seen.get(sum - k) ?? 0;
    seen.set(sum, (seen.get(sum) ?? 0) + 1);
  }
  return n;
};
console.log(count([1, 1, 1], 2), count([3, -3, 3], 3), count([1, 2, 3], 7));
```

**56.** Групуйте анаграми.

```js
const g = Map.groupBy(["eat", "tea", "tan", "ate", "nat"], (w) => [...w].sort().join(""));
console.log([...g.values()]);
```

**57.** Чи ізоморфні слова: літери замінено взаємно однозначно?

```js
const iso = (a, b) => {
  const f = new Map(),
    r = new Map();
  return (
    a.length === b.length &&
    [...a].every((x, i) => {
      const y = b[i];
      if (!f.has(x) && !r.has(y)) {
        f.set(x, y);
        r.set(y, x);
      }
      return f.get(x) === y && r.get(y) === x;
    })
  );
};
console.log(iso("egg", "add"), iso("foo", "bar"), iso("ab", "aa"));
```

**58.** Ліве з'єднання: лишіть замовлення без користувача.

```js
const users = new Map([[1, "Ann"]]);
console.log(
  [
    { id: "a", user: 1 },
    { id: "b", user: 2 },
  ].map((o) => ({ ...o, name: users.get(o.user) ?? null })),
);
```

**59.** Обернений індекс: слово → документи.

```js
const docs = ["red tea", "green tea", "red car"];
const index = new Map();
docs.forEach((text, id) => {
  for (const w of text.split(" ")) index.set(w, [...(index.get(w) ?? []), id]);
});
console.log(index.get("red"), index.get("tea"), index.get("none") ?? []);
```

**60.** Мемоізація функції з двома аргументами-об'єктами без витоку.

```js
const memo2 = (f) => {
  const outer = new WeakMap();
  return (a, b) => {
    if (!outer.has(a)) outer.set(a, new WeakMap());
    const inner = outer.get(a);
    if (!inner.has(b)) inner.set(b, f(a, b));
    return inner.get(b);
  };
};
let calls = 0;
const f = memo2((a, b) => (calls++, a.n + b.n));
const a = { n: 1 },
  b = { n: 2 };
console.log(f(a, b), f(a, b), calls);
```

### Відповіді

1. `▶ true 2 1 undefined true`

2. `▶ 5 number string null undef undef`

3. Результат:

   ```text
   ▶ nan zero true 2
   ▶ 2 minus zero
   ```

4. Результат:

   ```text
   ▶ A undefined true
   ▶ A
   ```

5. `▶ 1 undefined 1 [ 'x' ] [ 'y' ]`

6. `▶ true false 1 undefined 0`

7. `▶ [ 'z', 2, 'a', 1 ] [ '1', '2', 'z', 'a' ]`

8. Результат:

   ```text
   ▶ 10 x
   ▶ 20 y
   ▶ [ 'y', 20 ] [ 10, 20 ]
   ```

9. Результат:

   ```text
   ▶ [ [ 'a', 3 ], [ 'b', 2 ] ]
   ▶ [ [ 'b', 2 ], [ 'a', 4 ] ]
   ```

10. `▶ 10 0 "" default`

11. `▶ {} [[1,{"a":1}],[{"k":1},"obj"]] {"1":{"a":1},"[object Object]":"obj"}`

12. Результат:

   ```text
   ▶ 1 { a: 1, b: 2, c: 3 } { a: 1, b: 2 }
   💥 TypeError: object is not iterable (cannot read property Symbol(Symbol.iterator))
   ```

13. Результат:

   ```text
   ▶ undefined 2 v
   💥 TypeError: Iterator value ab is not an entry object
   ```

14. Результат:

   ```text
   ▶ 1
   ▶ 2
   ▶ 4
   ```

15. Результат:

   ```text
   ▶ { value: [ 1, 'a' ], done: false } { value: undefined, done: true }
   ▶ { value: undefined, done: true } 2
   ```

16. `▶ Map(3) { 'a' => 2, 'b' => 4, 'c' => 6 } Map(2) { 'a' => 1, 'c' => 3 } 2`

17. `▶ 2 pencil [ 7, 3 ]`

18. `▶ Map(3) { false => [ 1, 5 ], true => [ 2, 4 ], 'fizz' => [ 3, 6 ] } [ 2, 4 ] undefined`

19. `▶ true false 1 undefined`

20. `▶ [ 1, 'a' ] 2 b 1 2`

21. Результат:

   ```text
   ▶ [ 'toString', 'x' ] string
   ▶ [ [ 'toString', 1 ], [ 'x', 2 ], [ '__proto__', 1 ] ]
   ```

22. `▶ 16 16 (cached) 16 2`

23. Результат:

   ```text
   ▶ undefined sum=3 undefined
   ▶ sum=3
   ```

24. `▶ 3 1 true`. Конструктор `Map` викликає перевизначений `set` для кожної початкової пари ще всередині `super()`, коли поле `sets` не існує. Поля класу ініціалізуються після повернення з `super()`, тож `sets = 0` затирає лічильник, і рахується лише третій виклик.

25. `▶ 1 99 2 1 false`

26. `▶ a undefined 2`

27. `▶ function symbol bigint bigint 4`

28. `▶ [ [ 'home', 3 ], [ 'about', 2 ], [ 'blog', 1 ] ] home`

29. Результат:

   ```text
   ▶ false a a false a
   💥 TypeError: Cannot set property size of #<Map> which has only a getter
   ```

30. `▶ [ [ 'b', 2 ] ] [ 'a', 'c' ]`

31. Об'єкт — для записів зі схемою: набір відомих наперед полів (користувач, налаштування, DTO, відповідь API), з якими зручно працювати через `obj.field`, деструктуризацію й JSON, а V8 оптимізує їх формами. `Map` — для словників, де ключі визначаються даними: індекси за id, кеші, лічильники, графи, зв'язки з об'єктами. `Map` приймає ключі будь-якого типу без перетворення на рядок, не має успадкованих ключів (немає проблем з `constructor`, `__proto__` і prototype pollution), зберігає порядок вставки для всіх ключів, знає `size` за O(1) і швидко працює при частих додаваннях і видаленнях. Ціна — відсутність прямої серіалізації в JSON і трохи більша пам'ять.

32. SameValueZero — алгоритм порівняння ключів у `Map`, елементів у `Set` і в `Array.prototype.includes`. Він збігається з `===` для всього, крім `NaN`: `NaN` вважається рівним `NaN`, тому `NaN` можна використати як ключ. На відміну від `Object.is`, він не розрізняє `+0` і `-0` (вони вважаються одним ключем, а збережений ключ нормалізується до `+0`). Об'єкти, масиви й функції порівнюються за посиланням, тому два різні об'єкти з однаковим вмістом — різні ключі, а рядок `"1"` і число `1` — теж різні.

33. Ітератори `Map` живі: вони йдуть по внутрішньому масиву записів у порядку вставки й перевіряють поточний стан. Ключ, видалений до того, як обхід до нього дійшов, пропускається; ключ, доданий під час обходу, буде відвіданий (додавання в кінець), тому `set` нових ключів у циклі може зробити обхід нескінченним; оновлення значення наявного ключа не змінює його позицію; після `clear` ітератор продовжить з нових записів. Помилки на кшталт «колекцію змінено під час ітерації», як у Java чи C#, не буде. Надійний прийом — спершу зібрати зміни в окремий масив і застосувати після обходу.

34. V8 використовує детерміновану хеш-таблицю: записи (ключ, значення, посилання на наступний запис ланцюжка) лежать у масиві в порядку додавання, а окремий масив кошиків за хешем ключа вказує на перший запис ланцюжка. Пошук — обчислити хеш (для рядка він кешується в самому рядку, для об'єкта — випадковий ідентифікаційний хеш, що зберігається в об'єкті), взяти кошик і пройти короткий ланцюжок. Видалення лише позначає запис порожнім, тому ітерація стабільна. Коли таблиця заповнюється (з урахуванням видалених записів), вона перебудовується в масив удвічі більший з ущільненням. Через рівномірні хеші й перебудови з подвоєнням очікувана довжина ланцюжка обмежена константою, тож `get`, `set`, `has`, `delete` — O(1) в середньому й амортизовано.

35. `Map` тримає ключі сильними посиланнями: поки мапа досяжна, жоден її ключ-об'єкт не може бути зібраний, навіть якщо в решті програми посилань на нього не залишилося. Глобальний кеш `Map` з ключами-об'єктами (DOM-вузли, запити, сесії) росте без обмежень. `WeakMap` тримає ключі слабко: запис зникає разом з ключем, коли той стає недосяжним. Ціна — `WeakMap` не можна перебрати, у неї немає `size` і `clear`, а ключами можуть бути лише об'єкти та незареєстровані символи. Альтернатива для `Map` — явне обмеження розміру (LRU) або видалення записів при завершенні життя об'єкта.

36. Масив `[x, y]` не підходить: кожен вираз `[x, y]` створює новий об'єкт, а `Map` порівнює об'єкти за посиланням, тому `get` ніколи не знайде запис. Варіанти: рядковий ключ (`` `${x},${y}` `` чи `JSON.stringify(args)`) — простий, але треба гарантувати однозначне кодування (роздільник, який не трапляється в даних, і стабільний порядок полів); вкладені мапи (`map.get(x)?.get(y)`) — без серіалізації, працює з об'єктами й не плутає типи, саме так будують мемоізацію багатоаргументних функцій; реєстр канонічних об'єктів (інтернування), що повертає той самий об'єкт для того самого вмісту. Для чисел у фіксованих межах можна обчислити одне число, наприклад `y * width + x`.

37. Один з розв'язків:

   ```js
   function memoize(fn) {
     const root = new Map();
     const RESULT = Symbol("result");
     return (...args) => {
       let node = root;
       for (const arg of args) {
         if (!node.has(arg)) node.set(arg, new Map());
         node = node.get(arg);
       }
       if (!node.has(RESULT)) node.set(RESULT, fn(...args));
       return node.get(RESULT);
     };
   }

   let calls = 0;
   const area = memoize((shape, scale) => {
     calls++;
     return shape.w * shape.h * scale;
   });
   const box = { w: 2, h: 3 };
   console.log(area(box, 2), area(box, 2), area(box, 3), area({ w: 2, h: 3 }, 2), calls);
   ```

   Перевірка:

   ```text
   ▶ 12 12 18 12 3
   ```

38. Один з розв'язків:

   ```js
   class LRUCache {
     #map = new Map();

     constructor(limit) {
       if (limit < 1) throw new RangeError("limit must be >= 1");
       this.limit = limit;
     }

     has(key) {
       return this.#map.has(key);
     }

     get(key) {
       if (!this.#map.has(key)) return undefined;
       const value = this.#map.get(key);
       this.#map.delete(key);
       this.#map.set(key, value);
       return value;
     }

     set(key, value) {
       if (this.#map.has(key)) this.#map.delete(key);
       else if (this.#map.size >= this.limit) this.#map.delete(this.#map.keys().next().value);
       this.#map.set(key, value);
       return this;
     }

     get keys() {
       return [...this.#map.keys()];
     }
   }

   const cache = new LRUCache(3);
   cache.set("a", 1).set("b", 2).set("c", 3);
   cache.get("a");
   cache.set("d", 4);
   console.log(cache.keys, cache.has("b"));
   cache.set("c", 30).set("e", 5);
   console.log(cache.keys, cache.get("c"));
   ```

   Перевірка:

   ```text
   ▶ [ 'c', 'a', 'd' ] false
   ▶ [ 'd', 'c', 'e' ] 30
   ```

39. Один з розв'язків:

   ```js
   class BiMap {
     #forward = new Map();
     #backward = new Map();

     set(key, value) {
       if (this.#forward.has(key)) this.#backward.delete(this.#forward.get(key));
       if (this.#backward.has(value)) this.#forward.delete(this.#backward.get(value));
       this.#forward.set(key, value);
       this.#backward.set(value, key);
       return this;
     }

     getByKey(key) {
       return this.#forward.get(key);
     }

     getByValue(value) {
       return this.#backward.get(value);
     }

     deleteByKey(key) {
       if (!this.#forward.has(key)) return false;
       this.#backward.delete(this.#forward.get(key));
       return this.#forward.delete(key);
     }

     get size() {
       return this.#forward.size;
     }
   }

   const codes = new BiMap();
   codes.set("UA", 380).set("PL", 48).set("XX", 380);
   console.log(codes.getByKey("UA"), codes.getByValue(380), codes.size);
   codes.set("PL", 49);
   console.log(codes.getByValue(48), codes.getByValue(49), codes.deleteByKey("PL"), codes.getByValue(49), codes.size);
   ```

   Перевірка:

   ```text
   ▶ undefined XX 2
   ▶ undefined PL true undefined 1
   ```

40. Один з розв'язків:

   ```js
   class MultiMap {
     #map = new Map();
     #pairs = 0;

     add(key, value) {
       let set = this.#map.get(key);
       if (!set) this.#map.set(key, (set = new Set()));
       if (!set.has(value)) {
         set.add(value);
         this.#pairs++;
       }
       return this;
     }

     get(key) {
       return [...(this.#map.get(key) ?? [])];
     }

     delete(key, value) {
       const set = this.#map.get(key);
       if (!set?.delete(value)) return false;
       this.#pairs--;
       if (set.size === 0) this.#map.delete(key);
       return true;
     }

     get size() {
       return this.#pairs;
     }

     get keyCount() {
       return this.#map.size;
     }
   }

   const tags = new MultiMap();
   tags.add("post1", "js").add("post1", "node").add("post1", "js").add("post2", "css");
   console.log(tags.get("post1"), tags.size, tags.keyCount);
   console.log(tags.delete("post2", "css"), tags.delete("post2", "css"), tags.keyCount, tags.get("post2"));
   ```

   Перевірка:

   ```text
   ▶ [ 'js', 'node' ] 3 2
   ▶ true false 1 []
   ```

41. Один з розв'язків:

   ```js
   function twoSum(nums, target) {
     const seen = new Map();
     for (let i = 0; i < nums.length; i++) {
       const need = target - nums[i];
       if (seen.has(need)) return [seen.get(need), i];
       if (!seen.has(nums[i])) seen.set(nums[i], i);
     }
     return null;
   }

   console.log(twoSum([2, 7, 11, 15], 9), twoSum([3, 3], 6), twoSum([1, 2, 3], 7), twoSum([-1, 5, 0, 5], 4));
   ```

   Перевірка:

   ```text
   ▶ [ 0, 1 ] [ 0, 1 ] null [ 0, 1 ]
   ```

42. Один з розв'язків:

   ```js
   function groupAnagrams(words) {
     const groups = new Map();
     for (const w of words) {
       const key = [...w.toLowerCase()].sort().join("");
       if (!groups.has(key)) groups.set(key, []);
       groups.get(key).push(w);
     }
     return [...groups.values()];
   }

   console.log(groupAnagrams(["listen", "Silent", "enlist", "google", "gooegl", "cat", "act", "tac", "dog"]));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   [ 'listen', 'Silent', 'enlist' ],
   ▶   [ 'google', 'gooegl' ],
   ▶   [ 'cat', 'act', 'tac' ],
   ▶   [ 'dog' ]
   ▶ ]
   ```

43. Один з розв'язків:

   ```js
   function firstUnique(str) {
     const counts = new Map();
     for (const ch of str) counts.set(ch, (counts.get(ch) ?? 0) + 1);
     for (const [ch, n] of counts) if (n === 1) return ch;
     return null;
   }

   console.log(firstUnique("swiss"), firstUnique("😀a😀"), firstUnique("aabb"), firstUnique("level up"));
   ```

   Перевірка:

   ```text
   ▶ w a null v
   ```

44. Один з розв'язків:

   ```js
   function topK(items, k) {
     const counts = new Map();
     for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
     return [...counts].sort((a, b) => b[1] - a[1]).slice(0, k);
   }

   console.log(topK(["b", "a", "c", "a", "b", "d", "a", "c"], 2), topK([1, 2, 3], 2), topK([], 3));
   ```

   Перевірка:

   ```text
   ▶ [ [ 'a', 3 ], [ 'b', 2 ] ] [ [ 1, 1 ], [ 2, 1 ] ] []
   ```

45. Один з розв'язків:

   ```js
   function subarraySumCount(nums, k) {
     const prefixCounts = new Map([[0, 1]]);
     let sum = 0;
     let count = 0;
     for (const n of nums) {
       sum += n;
       count += prefixCounts.get(sum - k) ?? 0;
       prefixCounts.set(sum, (prefixCounts.get(sum) ?? 0) + 1);
     }
     return count;
   }

   console.log(subarraySumCount([1, 1, 1], 2), subarraySumCount([1, 2, 3], 3), subarraySumCount([1, -1, 0], 0), subarraySumCount([], 0));
   ```

   Перевірка:

   ```text
   ▶ 2 2 3 0
   ```

46. Один з розв'язків:

   ```js
   class TTLMap {
     #map = new Map();

     constructor(now = Date.now) {
       this.now = now;
     }

     set(key, value, ttlMs) {
       this.#map.set(key, { value, expires: this.now() + ttlMs });
       return this;
     }

     get(key) {
       const entry = this.#map.get(key);
       if (!entry) return undefined;
       if (entry.expires <= this.now()) {
         this.#map.delete(key);
         return undefined;
       }
       return entry.value;
     }

     get size() {
       for (const [key, entry] of this.#map) if (entry.expires <= this.now()) this.#map.delete(key);
       return this.#map.size;
     }
   }

   let time = 0;
   const sessions = new TTLMap(() => time);
   sessions.set("a", "Ann", 100).set("b", "Bob", 300);
   time = 150;
   console.log(sessions.get("a"), sessions.get("b"), sessions.size);
   time = 300;
   console.log(sessions.get("b"), sessions.size);
   ```

   Перевірка:

   ```text
   ▶ undefined Bob 1
   ▶ undefined 0
   ```

47. Один з розв'язків:

   ```js
   function buildGraph(edges) {
     const g = new Map();
     const link = (a, b) => {
       if (!g.has(a)) g.set(a, new Set());
       g.get(a).add(b);
     };
     for (const [a, b] of edges) {
       link(a, b);
       link(b, a);
     }
     return g;
   }

   function bfsDistances(graph, start) {
     const dist = new Map([[start, 0]]);
     const queue = [start];
     for (let head = 0; head < queue.length; head++) {
       const node = queue[head];
       for (const next of graph.get(node) ?? []) {
         if (dist.has(next)) continue;
         dist.set(next, dist.get(node) + 1);
         queue.push(next);
       }
     }
     return dist;
   }

   const g = buildGraph([["A", "B"], ["A", "C"], ["B", "D"], ["C", "D"], ["D", "E"], ["X", "Y"]]);
   console.log(bfsDistances(g, "A"), g.get("D"));
   ```

   Перевірка:

   ```text
   ▶ Map(5) { 'A' => 0, 'B' => 1, 'C' => 1, 'D' => 2, 'E' => 3 } Set(3) { 'B', 'C', 'E' }
   ```

48. Один з розв'язків:

   ```js
   function sameFrequencies(a, b) {
     if (a.length !== b.length) return false;
     const counts = new Map();
     for (const x of a) counts.set(x, (counts.get(x) ?? 0) + 1);
     for (const x of b) {
       const n = counts.get(x);
       if (!n) return false;
       if (n === 1) counts.delete(x);
       else counts.set(x, n - 1);
     }
     return counts.size === 0;
   }

   console.log(sameFrequencies([1, 2, 2, NaN], [2, NaN, 1, 2]), sameFrequencies([1, 1, 2], [1, 2, 2]), sameFrequencies(["1"], [1]), sameFrequencies([], []));
   ```

   Перевірка:

   ```text
   ▶ true false false true
   ```

49. Один з розв'язків:

   ```js
   function serializeMap(map) {
     return JSON.stringify(map, function (key, value) {
       const raw = this[key];
       if (raw instanceof Map) return { $map: [...raw] };
       if (raw instanceof Date) return { $date: raw.toISOString() };
       return value;
     });
   }

   function deserializeMap(json) {
     return JSON.parse(json, (key, value) => {
       if (value && typeof value === "object" && "$map" in value) return new Map(value.$map);
       if (value && typeof value === "object" && "$date" in value) return new Date(value.$date);
       return value;
     });
   }

   const original = new Map([["user", new Map([["created", new Date(Date.UTC(2026, 0, 1))], ["roles", ["admin"]]])], [42, "answer"]]);
   const json = serializeMap(original);
   const restored = deserializeMap(json);
   console.log(json);
   console.log(restored.get("user").get("created") instanceof Date, restored.get(42), restored.get("user").get("roles"));
   ```

   Перевірка:

   ```text
   ▶ {"$map":[["user",{"$map":[["created",{"$date":"2026-01-01T00:00:00.000Z"}],["roles",["admin"]]]}],[42,"answer"]]}
   ▶ true answer [ 'admin' ]
   ```

50. Один з розв'язків:

   ```js
   const items = Array.from({ length: 20_000 }, (_, i) => ({ id: `id${i}`, value: i }));
   const index = new Map(items.map((item) => [item.id, item]));
   const lookups = Array.from({ length: 2000 }, (_, i) => `id${(i * 7919) % 20_000}`);

   let t = performance.now();
   const viaFind = lookups.map((id) => items.find((item) => item.id === id).value);
   const findMs = performance.now() - t;

   t = performance.now();
   const viaMap = lookups.map((id) => index.get(id).value);
   const mapMs = performance.now() - t;

   console.log(viaFind.every((v, i) => v === viaMap[i]), findMs / mapMs > 20);
   ```

   Перевірка:

   ```text
   ▶ true true
   ```

51. Записи поспіль дають порядок вставки й швидкий обхід, кошики — швидкий пошук. Кошик зберігає лише номер запису, тож під час росту перебудовують дешеві номери.

52. Зсув змінив би номери решти записів, на які посилаються кошики й живі ітератори. Могилка коштує O(1), а прибирання розподілено між багатьма діями під час перебудови.

53. `▶ Map(2) { 3 => [ 'fig', 'pea' ], 4 => [ 'kiwi' ] }`

54. `▶ w null`

   Порядок вставки `Map` дає саме першу.

55. `▶ 2 3 0`

   Сума відрізка — різниця двох префіксів. Для кожного префікса питаємо, скільки було префіксів `sum - k`.

56. `▶ [ [ 'eat', 'tea', 'ate' ], [ 'tan', 'nat' ] ]`

57. `▶ true false false`

58. `▶ [ { id: 'a', user: 1, name: 'Ann' }, { id: 'b', user: 2, name: null } ]`

59. `▶ [ 0, 2 ] [ 0, 1 ] []`

   Так працює пошук: запит із двох слів — перетин двох списків.

60. `▶ 3 3 1`
