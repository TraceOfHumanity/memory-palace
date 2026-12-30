# Персистентні структури: старе лишається живим

Звичайна зміна **стирає** минуле: після `list[0] = 5` колишнього значення вже нема. **Персистентна** структура на кожну зміну повертає **нову версію**, а стара далі працює. Наївно це дорого — копіювати все. Хитрість у тому, що нова версія майже цілком складається зі **старих частин**.

Навіщо це потрібно: скасування дій, порівняння «чи змінилося» за одне `===`, безпечне читання, поки хтось пише, історія версій у Git і знімки в базах даних.

(Слово «персистентний» тут не про збереження на диск, а про те, що версії **не зникають**.)

Пов'язані нотатки: [LinkedList-variants.md](../LinkedList/LinkedList-variants.md), [Object.md](../Object/Object.md), [Map.md](../Map/Map.md), [HashTable.md](../HashTable/HashTable.md), [BinaryTree-RedBlack.md](../BinaryTree/BinaryTree-RedBlack.md), [Proxy.md](../Proxy/Proxy.md), [B-Tree.md](../B-Tree/B-Tree.md).

## 1. Копіювання шляху

У дереві вузол знає лише своїх дітей, а не батьків. Тож щоб «змінити» один листок, досить створити нові вузли **на шляху до кореня**. Усе збоку від шляху — спільне.

```js
const node = (key, left = null, right = null) => ({ key, left, right });
const insert = (n, key) => {
  if (!n) return node(key);
  if (key < n.key) return node(n.key, insert(n.left, key), n.right);
  if (key > n.key) return node(n.key, n.left, insert(n.right, key));
  return n;
};
const keys = (n) => (n ? [...keys(n.left), n.key, ...keys(n.right)] : []);
const nodes = (n, out = new Set()) => {
  if (n) {
    out.add(n);
    nodes(n.left, out);
    nodes(n.right, out);
  }
  return out;
};
const v1 = [50, 25, 75, 10, 30, 60, 90].reduce(insert, null);
const v2 = insert(v1, 65);
console.log(keys(v1).join(" "), "|", keys(v2).join(" "));
console.log("new nodes:", nodes(v2).difference(nodes(v1)).size, "shared:", nodes(v2).intersection(nodes(v1)).size);
console.log(v1.left === v2.left, v1.right === v2.right);
```

```text
▶ 10 25 30 50 60 75 90 | 10 25 30 50 60 65 75 90
▶ new nodes: 4 shared: 4
▶ true false
```

Чотири нові вузли: `50`, `75`, `60` — шлях, і сам `65`. Для збалансованого дерева на мільйон ключів це близько двадцяти вузлів із мільйона.

Спільні частини безпечні лише тому, що їх **ніхто не змінює**. Одна прихована мутація — і зіпсуються всі версії відразу.

## 2. Незмінний масив: широке дерево

Масив теж можна подати деревом: індекс у двійковому записі — це **маршрут**. Беремо по 5 бітів на рівень, отже, 32 гілки. Для мільйона елементів досить чотирьох рівнів. Для наочності спершу 2 біти:

```js
const createVectorType = (BITS) => {
  const WIDTH = 1 << BITS;
  const MASK = WIDTH - 1;
  let copies = 0;
  class Vector {
    constructor(size = 0, shift = 0, root = []) {
      this.size = size;
      this.shift = shift;
      this.root = root;
      Object.freeze(this);
    }
    static get copies() {
      return copies;
    }
    get(index) {
      if (index < 0 || index >= this.size) return undefined;
      let node = this.root;
      for (let level = this.shift; level > 0; level -= BITS) node = node[(index >>> level) & MASK];
      return node[index & MASK];
    }
    #put(node, level, index, value) {
      copies++;
      const copy = node ? [...node] : [];
      const slot = (index >>> level) & MASK;
      copy[slot] = level === 0 ? value : this.#put(copy[slot], level - BITS, index, value);
      return copy;
    }
    with(index, value) {
      if (index < 0 || index >= this.size) throw new RangeError(`Index ${index} is out of range`);
      return new Vector(this.size, this.shift, this.#put(this.root, this.shift, index, value));
    }
    push(value) {
      const full = this.size === WIDTH << this.shift;
      const shift = full ? this.shift + BITS : this.shift;
      return new Vector(this.size + 1, shift, this.#put(full ? [this.root] : this.root, shift, this.size, value));
    }
    *[Symbol.iterator]() {
      for (let i = 0; i < this.size; i++) yield this.get(i);
    }
  }
  return Vector;
};
const Small = createVectorType(2);
let small = new Small();
for (let i = 0; i < 6; i++) small = small.push(i * 10);
console.log(JSON.stringify(small.root), "levels:", small.shift / 2 + 1);
const changed = small.with(5, 99);
console.log([...small].join(" "), "|", [...changed].join(" "), "|", changed.root[0] === small.root[0]);

const Vector = createVectorType(5);
let big = new Vector();
for (let i = 0; i < 100_000; i++) big = big.push(i);
const before = Vector.copies;
const next = big.with(77_777, -1);
console.log("levels:", big.shift / 5 + 1, "node copies per change:", Vector.copies - before, big.get(77_777), next.get(77_777));
```

```text
▶ [[0,10,20,30],[40,50]] levels: 2
▶ 0 10 20 30 40 50 | 0 10 20 30 40 99 | true
▶ levels: 4 node copies per change: 4 77777 -1
```

Індекс `5` — це `01 01`: перша гілка, у ній перше місце. Доступ — `log₃₂ n` кроків. Це не O(1), але для будь-яких реальних розмірів не більше семи.

| Ширина | Рівнів на мільйон | Копіюємо на зміну |
|---|---|---|
| 2 | 20 | 20 × 2 |
| 32 | 4 | 4 × 32 |
| 1000 | 2 | 2 × 1000 |

Тридцять два — компроміс: мало стрибків пам'яттю й недорого копіювати.

## 3. Незмінний словник: HAMT

Той самий прийом для ключів: беремо **хеш** і йдемо за ним по 5 бітів. Але в масиві на 32 місця майже всі були б порожні. Тому вузол тримає **бітову карту** зайнятих місць і щільний масив лише для них:

```js
const popcount = (x) => {
  let n = 0;
  for (; x !== 0; x &= x - 1) n++;
  return n;
};
const hashOf = (key) => {
  const text = `${typeof key}:${key}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};
const EMPTY = { bitmap: 0, items: [] };
const slotOf = (hash, level) => {
  const bit = 1 << ((hash >>> level) & 31);
  return bit;
};
const place = (node, bit) => popcount(node.bitmap & (bit - 1));

const find = (node, hash, key, level = 0) => {
  if (level > 30) return node.items.find((entry) => Object.is(entry.key, key));
  const bit = slotOf(hash, level);
  if ((node.bitmap & bit) === 0) return undefined;
  const item = node.items[place(node, bit)];
  if (item.items) return find(item, hash, key, level + 5);
  return Object.is(item.key, key) ? item : undefined;
};
const put = (node, entry, level = 0) => {
  if (level > 30) {
    const at = node.items.findIndex((other) => Object.is(other.key, entry.key));
    return { bitmap: 0, items: at === -1 ? [...node.items, entry] : node.items.with(at, entry) };
  }
  const bit = slotOf(entry.hash, level);
  const at = place(node, bit);
  if ((node.bitmap & bit) === 0) return { bitmap: node.bitmap | bit, items: node.items.toSpliced(at, 0, entry) };
  const item = node.items[at];
  if (!item.items && Object.is(item.key, entry.key)) {
    return Object.is(item.value, entry.value) ? node : { bitmap: node.bitmap, items: node.items.with(at, entry) };
  }
  const child = put(item.items ? item : put(EMPTY, item, level + 5), entry, level + 5);
  return child === item ? node : { bitmap: node.bitmap, items: node.items.with(at, child) };
};
const drop = (node, hash, key, level = 0) => {
  if (level > 30) return { bitmap: 0, items: node.items.filter((entry) => !Object.is(entry.key, key)) };
  const bit = slotOf(hash, level);
  if ((node.bitmap & bit) === 0) return node;
  const at = place(node, bit);
  const item = node.items[at];
  if (!item.items) return Object.is(item.key, key) ? { bitmap: node.bitmap & ~bit, items: node.items.toSpliced(at, 1) } : node;
  const child = drop(item, hash, key, level + 5);
  if (child === item) return node;
  if (child.items.length === 0) return { bitmap: node.bitmap & ~bit, items: node.items.toSpliced(at, 1) };
  const only = child.items.length === 1 && !child.items[0].items;
  return { bitmap: node.bitmap, items: node.items.with(at, only ? child.items[0] : child) };
};
class HashMap {
  constructor(root = EMPTY) {
    this.root = root;
  }
  get = (key) => find(this.root, hashOf(key), key)?.value;
  has = (key) => find(this.root, hashOf(key), key) !== undefined;
  #next = (root) => (root === this.root ? this : new HashMap(root));
  set = (key, value) => this.#next(put(this.root, { key, value, hash: hashOf(key) }));
  delete = (key) => this.#next(drop(this.root, hashOf(key), key));
  *[Symbol.iterator]() {
    const walk = function* (node) {
      for (const item of node.items) if (item.items) yield* walk(item);
      else yield [item.key, item.value];
    };
    yield* walk(this.root);
  }
}
const a = new HashMap().set("tea", 40).set("mug", 90);
const b = a.set("tea", 45);
console.log(a.get("tea"), b.get("tea"), a.set("tea", 40) === a, b.delete("none") === b);

let versions = new HashMap();
const model = new Map();
let seed = 3;
for (let i = 0; i < 20_000; i++) {
  seed = (seed * 48271) % 2147483647;
  const key = seed % 5000;
  if (seed % 3 === 0) {
    versions = versions.delete(key);
    model.delete(key);
  } else {
    versions = versions.set(key, i);
    model.set(key, i);
  }
}
const contents = [...versions];
console.log(contents.length === model.size, contents.every(([key, value]) => model.get(key) === value));
const depth = (node) => 1 + Math.max(0, ...node.items.map((item) => (item.items ? depth(item) : 0)));
console.log("levels:", depth(versions.root));
```

```text
▶ 40 45 true true
▶ true true
▶ levels: 5
```

- **`popcount`** рахує одиниці **нижче** потрібного біта — це й є місце в щільному масиві.
- **Запис без змін повертає ту саму мапу.** Тож `===` каже правду: «нічого не змінилося».
- Після видалення одинокий сусід **піднімається** на рівень вище. Завдяки цьому форма майже не залежить від історії змін.
- Коли всі 32 біти хеша використано, лишається звичайний список збігів.

Порядок обходу — за хешем, а не за вставкою. `Map` його обіцяє, HAMT — ні.

## 4. Тимчасова змінюваність

Побудувати мапу на сто тисяч ключів через сто тисяч незмінних `set` марнотратно: проміжні версії нікому не потрібні. **Перехідний режим** дозволяє змінювати вузли, які створив **цей самий** сеанс, — решта світу їх ще не бачила:

```js
let copies = 0;
const edit = (node, owner) => {
  if (node?.owner === owner) return node;
  copies++;
  return { owner, slots: node ? [...node.slots] : [] };
};
const put = (node, level, index, value, owner) => {
  const mine = edit(node, owner);
  const slot = (index >>> level) & 31;
  mine.slots[slot] = level === 0 ? value : put(mine.slots[slot], level - 5, index, value, owner);
  return mine;
};
const get = (node, level, index) => {
  for (; level > 0; level -= 5) node = node.slots[(index >>> level) & 31];
  return node.slots[index & 31];
};
const N = 30_000;
let slow = null;
for (let i = 0; i < N; i++) slow = put(slow, 10, i, i, {});
console.log("a version per step:", copies);
copies = 0;
const session = {};
let fast = null;
for (let i = 0; i < N; i++) fast = put(fast, 10, i, i, session);
console.log("one session:", copies);
const frozen = fast;
const changed = put(frozen, 10, 5, "new", {});
console.log(get(frozen, 10, 5), get(changed, 10, 5));
```

```text
▶ a version per step: 90000
▶ one session: 969
▶ 5 new
```

Дев'яносто тисяч копій проти тисячі. Перепустка — унікальний об'єкт `session`: щойно сеанс закінчено, його ніхто більше не має, і вузли стають незмінними назавжди. Так працюють `withMutations` в Immutable.js і перехідні колекції Clojure.

## 5. Різниця версій за посиланнями

Дві версії поділяють усе незмінене. Тож порівнюючи їх, спускаємося **лише там, де посилання різні**:

```js
let compared = 0;
const diff = function* (before, after, path = []) {
  compared++;
  if (Object.is(before, after)) return;
  const isObject = (x) => typeof x === "object" && x !== null;
  if (!isObject(before) || !isObject(after)) {
    yield { path: path.join("."), before, after };
    return;
  }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) yield* diff(before[key], after[key], [...path, key]);
};
const section = (s) => Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`item${i}`, { count: i, tag: s }]));
const state = Object.fromEntries(Array.from({ length: 100 }, (_, s) => [`section${s}`, section(s)]));
const next = { ...state, section7: { ...state.section7, item3: { ...state.section7.item3, count: 999 } } };
console.log([...diff(state, next)], "compared:", compared);
compared = 0;
console.log([...diff(state, structuredClone(next))].length, "compared:", compared);
```

```text
▶ [ { path: 'section7.item3.count', before: 3, after: 999 } ] compared: 203
▶ 1 compared: 30101
```

Двадцять тисяч полів, а порівнянь — двісті. Глибока копія дала ту саму відповідь, та зруйнувала спільність — і довелося обійти все. Ось чому `structuredClone` стану перед кожною зміною шкодить: і React, і селектори вважатимуть усе новим.

## 6. Хеш замість посилання: дерево Меркла

У різних процесах посилання не порівняти. Замінімо «той самий об'єкт» на «**той самий хеш вмісту**», а хеш вузла порахуймо з хешів дітей:

```js
import { createHash } from "node:crypto";
const objects = new Map();
const save = (kind, body) => {
  const id = createHash("sha256").update(`${kind}\n${body}`).digest("hex").slice(0, 8);
  objects.set(id, { kind, body });
  return id;
};
const store = (entry) => {
  if (typeof entry === "string") return save("file", entry);
  const lines = Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : 1));
  return save("folder", lines.map(([name, child]) => `${name} ${store(child)}`).join("\n"));
};
const children = (id) => new Map(objects.get(id).body.split("\n").map((line) => line.split(" ")));
const changes = function* (a, b, path = "") {
  if (a === b) return;
  if (!a || !b || objects.get(a).kind === "file" || objects.get(b).kind === "file") {
    yield path;
    return;
  }
  const [old, fresh] = [children(a), children(b)];
  for (const name of new Set([...old.keys(), ...fresh.keys()])) yield* changes(old.get(name), fresh.get(name), `${path}/${name}`);
};
const first = store({ src: { "app.js": "v1", "util.js": "x" }, docs: { "readme.md": "hello" } });
const before = objects.size;
const second = store({ src: { "app.js": "v2", "util.js": "x" }, docs: { "readme.md": "hello" } });
console.log(first === second, "new objects:", objects.size - before, "of", before);
console.log([...changes(first, second)]);
console.log(store({ docs: { "readme.md": "hello" }, src: { "util.js": "x", "app.js": "v1" } }) === first);
```

```text
▶ false new objects: 3 of 6
▶ [ '/src/app.js' ]
▶ true
```

Це майже точна модель **Git**: файл — вміст, тека — перелік хешів, коміт — хеш кореня плюс батько. Той самий вміст зберігається один раз, хоч у скількох комітах він є. Зміна одного файла створила три об'єкти: файл, теку, корінь — **копіювання шляху**, лише на диску.

Два сервери так само швидко знаходять розбіжність: порівнюють корені й спускаються лише в різні гілки.

## 7. Складність

| Структура | читання | зміна | додати | нова пам'ять на зміну |
|---|---|---|---|---|
| повна копія масиву | O(1) | O(n) | O(n) | O(n) |
| список | O(n) | O(n) | O(1) спереду | O(місця) |
| збалансоване дерево | O(log₂ n) | O(log₂ n) | O(log₂ n) | O(log₂ n) вузлів |
| вектор на 32 гілки | O(log₃₂ n) | O(log₃₂ n) | O(log₃₂ n) | до 32 · log₃₂ n посилань |
| HAMT | O(log₃₂ n) | O(log₃₂ n) | O(log₃₂ n) | те саме |

**Коли не варто:** дані малі (до сотень елементів — звичайне `{ ...state }` чи `with` простіше й часто швидше); стара версія не потрібна; гарячий числовий цикл.

## 8. Товсті вузли й гнучкі вектори

**Товстий вузол** — інша відповідь на питання «як зберегти всі версії». Замість копіювати шлях, вузол тримає список змін із номерами версій, а читання шукає в ньому двійковим пошуком.

```js
class FatCell {
  #log = [];
  set(version, value) {
    this.#log.push([version, value]);
  }
  get(version) {
    let lo = 0;
    let hi = this.#log.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.#log[mid][0] <= version) lo = mid + 1;
      else hi = mid;
    }
    return lo ? this.#log[lo - 1][1] : undefined;
  }
}
const price = new FatCell();
price.set(1, 100);
price.set(5, 120);
price.set(9, 90);
console.log([0, 1, 4, 5, 100].map((v) => price.get(v)));
```

```text
▶ [ undefined, 100, 100, 120, 90 ]
```

| | Копіювання шляху | Товстий вузол |
|---|---|---|
| Запис | O(log n) нової пам'яті | O(1) |
| Читання версії | без доплати | додатковий log від кількості змін |
| Старі версії змінювати | можна, вийде гілка | ні, лише читати |

Так живуть бази з MVCC: рядок має кілька версій, а запит бачить ту, що була на його початку.

**RRB-вектор.** Звичайний вектор на 32 гілки знаходить елемент арифметикою, бо всі вузли повні. Через це склеїти два вектори — O(n). RRB-дерево дозволяє неповні вузли й тримає в них таблицю накопичених розмірів: індексація трохи повільніша, зате склеювання й розрізання — O(log n).

## Кілька способів зрозуміти

**1. Як збірка з кубиків.** Нова вежа — це стара, у якій замінили кілька кубиків, а решту **взяли ті самі**. Це можливо, лише доки ніхто не перефарбовує кубики.

**2. Як Git.** Кожен коміт — ніби повна копія проєкту, але насправді — корінь, що показує на переважно старі файли.

**3. Як покажчик у книжці.** Замість передрукувати книжку друкують нову сторінку й новий зміст, де один рядок указує на неї.

**4. Як значення.** Число `5` не «стає» шісткою: `5 + 1` — інше число. Персистентна мапа поводиться так само, і тому з нею легко міркувати: ніхто не змінить її за вашою спиною.

### Ключовий приклад: скасування в редакторі дошки — трьома способами

```js
const moves = [["a", 1], ["b", 2], ["a", 3]];
const start = { a: 0, b: 0, c: 0 };

const live = structuredClone(start);
const snapshots = [];
for (const [key, value] of moves) {
  snapshots.push(structuredClone(live));
  live[key] = value;
}
console.log("full copies: ", snapshots.at(-1), "values stored:", snapshots.length * 3);

const board = { ...start };
const inverse = [];
for (const [key, value] of moves) {
  inverse.push([key, board[key]]);
  board[key] = value;
}
const [key, value] = inverse.pop();
board[key] = value;
console.log("inverse ops: ", board, "values stored:", moves.length);

let current = start;
const history = [];
for (const [name, x] of moves) {
  history.push(current);
  current = { ...current, [name]: x };
}
console.log("persistent:  ", history.at(-1), "undo is one assignment:", history[0] === start);
```

```text
▶ full copies:  { a: 1, b: 2, c: 0 } values stored: 9
▶ inverse ops:  { a: 1, b: 2, c: 0 } values stored: 3
▶ persistent:   { a: 1, b: 2, c: 0 } undo is one assignment: true
```

- **Повні копії** ✓ для малих даних: не помилишся.
- **Зворотні дії** ✓ — найменше пам'яті, але до **кожної** дії треба написати правильну протилежну; одна помилка — і стан поплив.
- **Персистентні версії** ✓ — скасування просто бере попереднє посилання, а сховище ділить незмінене.

**Урок:** складність нікуди не зникає, її можна лише **перемістити**. Персистентна структура забирає її з логіки скасування у бібліотеку колекцій.

### Передбачте

1. `const b = [...a]`, де `a` — масив об'єктів. Чи персистентна це версія? 2. Дерево з мільярда ключів по 32 гілки. Скільки рівнів? 3. Версія `v2` зроблена з `v1`, `v1` більше ніхто не тримає. Що звільнить збирач?

*Міркування:* 1 — лише сам масив; об'єкти всередині спільні, і зміна одного видна в обох. 2 — шість: `32⁶ ≈ 1,07·10⁹`. 3 — вузли старого шляху; спільні лишаться, бо їх тримає `v2`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| змінити вкладений об'єкт після `{ ...state }` | псуються всі версії | копіювати весь шлях |
| `structuredClone` перед кожною зміною | усе «нове», порівняння й перемальовування марні | ділити незмінене |
| повертати нову версію, коли нічого не змінилося | зайві оновлення | повертати той самий об'єкт |
| чекати порядку вставки від HAMT | порядок за хешем | окремий вектор ключів або `Map` |
| тисячі `{ ...big }` у циклі | O(n²) | перехідний режим або звичайна змінна, а незмінність — наприкінці |
| заморожувати глибоко в гарячому коді | повільно | заморожувати під час розробки |
| порівнювати версії з різних процесів через `===` | завжди різні | хеш вмісту |

## Шпаргалка

```js
зміна = нові вузли на шляху до кореня + решта спільна
вектор:  slot = (index >>> level) & 31;   level -= 5
HAMT:    bit = 1 << ((hash >>> level) & 31);   місце = popcount(bitmap & (bit - 1))
нічого не змінилося → повернути ТОЙ САМИЙ об'єкт
багато змін поспіль → перехідний режим із власником
різниця версій: a === b → не спускатися
між процесами: хеш вмісту (дерево Меркла, Git)
```

## Задачі для закріплення

### Рівень 1. Спільне й нове

**1.** Що виведе код?

```js
const a = { x: { n: 1 }, y: { n: 2 } };
const b = { ...a, x: { ...a.x, n: 5 } };
console.log(a.x.n, b.x.n, a.y === b.y, a.x === b.x);
```

**2.** Що виведе код?

```js
const a = [{ n: 1 }];
const b = [...a];
b[0].n = 9;
console.log(a[0].n, a === b, a[0] === b[0]);
```

**3.** Що виведе код?

```js
const list = [1, 2, 3];
console.log(
  list.with(1, 9),
  list,
  list.toSpliced(0, 1),
  list.toSorted((x, y) => y - x),
);
```

**4.** Що виведе код?

```js
const s = { a: 1 };
const same = { ...s, a: 1 };
console.log(same === s, JSON.stringify(same) === JSON.stringify(s));
```

**5.** Чому `with` на масиві з мільйона елементів — не персистентна структура в доброму сенсі?

**6.** Скільки нових об'єктів створить зміна `state.a.b.c.d` за допомогою розгортань?

```js
const state = { a: { b: { c: { d: 1 } } }, z: {} };
const next = { ...state, a: { ...state.a, b: { ...state.a.b, c: { ...state.a.b.c, d: 2 } } } };
console.log(next.a.b.c.d, state.a.b.c.d, next.z === state.z);
```

**7.** Чи можна безпечно ділити частини, якщо хтось має право їх змінювати?

**8.** Що виведе код?

```js
const cons = (v, n = null) => ({ v, n });
const a = cons(2, cons(1));
const b = cons(3, a);
const c = cons(4, a);
console.log(b.n === c.n, b.n.n.v, a.v);
```

### Рівень 2. Маршрут за бітами

**9.** Маршрут індексу 77 777 у дереві на 32 гілки з чотирма рівнями.

```js
const path = (i) => [15, 10, 5, 0].map((level) => (i >>> level) & 31);
console.log(path(77_777), path(0), path(31), path(32));
```

**10.** Скільки рівнів треба для тисячі, мільйона, мільярда?

```js
console.log([1e3, 1e6, 1e9].map((n) => Math.ceil(Math.log2(n) / 5)));
```

**11.** Порахуйте місце в щільному масиві.

```js
const popcount = (x) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};
const bitmap = 0b1010_0110;
console.log([1, 2, 5, 7].map((slot) => popcount(bitmap & ((1 << slot) - 1))));
```

**12.** Чи зайняте місце 31? Обережно зі знаком.

```js
const bitmap = 1 << 31;
console.log(bitmap, (bitmap & (1 << 31)) !== 0, (bitmap & (1 << 31)) > 0);
```

**13.** Чому `popcount` вище працює й для від'ємних чисел?

```js
const popcount = (x) => {
  let n = 0;
  for (; x !== 0; x &= x - 1) n++;
  return n;
};
console.log(popcount(-1), popcount(1 << 31));
```

**14.** Чому беруть 32 гілки, а не 2?

**15.** А чому не 1024?

**16.** Скільки пам'яті (посилань) створює одна зміна у векторі на мільйон елементів?

```js
console.log(Math.ceil(Math.log2(1e6) / 5) * 32);
```

**17.** Що станеться з вектором на 32 елементи після `push`?

### Рівень 3. Напишіть самі

**18.** `setIn` за шляхом, що повертає той самий об'єкт без зміни.

```js
const setIn = (o, [k, ...rest], v) => {
  const next = rest.length ? setIn(o[k] ?? {}, rest, v) : v;
  return Object.is(next, o[k]) ? o : Array.isArray(o) ? o.with(k, next) : { ...o, [k]: next };
};
const s = { a: { b: [1, 2] } };
console.log(JSON.stringify(setIn(s, ["a", "b", 1], 5)), setIn(s, ["a", "b", 1], 2) === s, JSON.stringify(s));
```

**19.** Незмінний стек із `push`, `pop`, `peek`, `size`.

```js
class Stack {
  constructor(top = null, size = 0) {
    this.top = top;
    this.size = size;
  }
  push(v) {
    return new Stack({ v, next: this.top }, this.size + 1);
  }
  pop() {
    return this.top ? new Stack(this.top.next, this.size - 1) : this;
  }
  peek() {
    return this.top?.v;
  }
}
const a = new Stack().push(1).push(2);
const b = a.pop().push(3);
console.log(a.peek(), b.peek(), a.size, b.size, a.top.next === b.top.next);
```

**20.** Незмінна черга з двох списків.

```js
const cons = (v, n) => ({ v, n });
const flip = (l) => {
  let out = null;
  for (; l; l = l.n) out = cons(l.v, out);
  return out;
};
const queue = (front = null, back = null) => ({
  push: (v) => (front ? queue(front, cons(v, back)) : queue(cons(v, null), null)),
  pop: () => [front?.v, front?.n ? queue(front.n, back) : queue(flip(back), null)],
});
const q = queue().push(1).push(2).push(3);
const [x, q1] = q.pop(),
  [y, q2] = q1.pop();
console.log(x, y, q2.pop()[0], q.pop()[0]);
```

**21.** Історія з `undo`, `redo` й межею довжини.

```js
const history = (limit, past, now, future = []) => ({
  now,
  set: (v) => history(limit, [...past, now].slice(-limit), v),
  undo: () =>
    past.length
      ? history(limit, past.slice(0, -1), past.at(-1), [now, ...future])
      : history(limit, past, now, future),
  redo: () =>
    future.length
      ? history(limit, [...past, now], future[0], future.slice(1))
      : history(limit, past, now, future),
});
let h = history(2, [], "a").set("b").set("c").set("d");
console.log(h.undo().now, h.undo().undo().undo().now, h.undo().redo().now, h.undo().set("x").redo().now);
```

**22.** Копія шляху для дерева коментарів: змінити текст за `id`.

```js
const edit = (list, id, text) => {
  let changed = false;
  const next = list.map((c) => {
    if (c.id === id) {
      changed = true;
      return { ...c, text };
    }
    const replies = edit(c.replies, id, text);
    if (replies === c.replies) return c;
    changed = true;
    return { ...c, replies };
  });
  return changed ? next : list;
};
const tree = [
  { id: 1, text: "a", replies: [{ id: 2, text: "b", replies: [] }] },
  { id: 3, text: "c", replies: [] },
];
const next = edit(tree, 2, "B");
console.log(
  next[0].replies[0].text,
  tree[0].replies[0].text,
  next[1] === tree[1],
  edit(tree, 9, "?") === tree,
);
```

**23.** Перевірте, що функція не змінює аргумент (через глибоке заморожування).

```js
const freeze = (o) => {
  Object.values(o).forEach((v) => typeof v === "object" && v && freeze(v));
  return Object.freeze(o);
};
const pure = (f, arg) => {
  try {
    f(freeze(structuredClone(arg)));
    return true;
  } catch {
    return false;
  }
};
console.log(
  pure((s) => ({ ...s, n: 2 }), { n: 1 }),
  pure(
    (s) => {
      s.list.push(1);
    },
    { list: [] },
  ),
);
```

**24.** Різниця двох незмінних станів — лише змінені ключі верхнього рівня.

```js
const changed = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);
const s = { user: {}, cart: {}, ui: {} };
console.log(changed(s, { ...s, cart: { n: 1 } }));
```

**25.** Мемоізований селектор на посиланнях.

```js
const select = (input, compute) => {
  let last,
    result,
    runs = 0;
  const f = (s) => {
    const x = input(s);
    if (x !== last || runs === 0) {
      last = x;
      result = compute(x);
      runs++;
    }
    return result;
  };
  f.runs = () => runs;
  return f;
};
const total = select(
  (s) => s.cart,
  (cart) => cart.reduce((a, b) => a + b, 0),
);
const s = { cart: [1, 2], ui: 0 };
total(s);
total({ ...s, ui: 1 });
total({ ...s, cart: [1, 2, 3] });
console.log(total.runs());
```

**26.** Знайдіть кількість спільних вузлів двох версій дерева.

```js
const add = (n, k) => (!n ? { k } : k < n.k ? { ...n, l: add(n.l, k) } : { ...n, r: add(n.r, k) });
const all = (n, s = new Set()) => {
  if (n) {
    s.add(n);
    all(n.l, s);
    all(n.r, s);
  }
  return s;
};
const a = [4, 2, 6, 1, 3, 5, 7].reduce(add, null);
const b = add(a, 8);
console.log(all(a).intersection(all(b)).size, all(b).size);
```

### Рівень 4. Хеші й версії

**27.** Дві теки з однаковим вмістом — скільки об'єктів збереже сховище за хешем?

```js
const store = new Map();
const save = (x) => {
  const id = JSON.stringify(x);
  store.set(id, x);
  return id;
};
const folder = (files) => save(Object.entries(files).map(([n, t]) => [n, save(t)]));
folder({ a: "x", b: "y" });
folder({ a: "x", b: "y" });
console.log(store.size);
```

**28.** Чому ім'я файла в Git лежить у теці, а не в самому файлі?

**29.** Скільки хешів порівнюють два сервери з мільйоном записів і однією відмінністю, якщо в дереві по 16 гілок?

```js
console.log(Math.ceil(Math.log(1e6) / Math.log(16)) * 16);
```

**30.** Доведіть, що запис належить дереву, не показуючи інших.

```js
import { createHash } from "node:crypto";
const h = (s) => createHash("sha256").update(s).digest("hex").slice(0, 6);
const leaves = ["a", "b", "c", "d"].map(h);
const left = h(leaves[0] + leaves[1]),
  right = h(leaves[2] + leaves[3]),
  root = h(left + right);
const verify = (item, proof) =>
  proof.reduce((x, [side, y]) => (side === "L" ? h(y + x) : h(x + y)), h(item)) === root;
console.log(
  verify("c", [
    ["R", leaves[3]],
    ["L", left],
  ]),
  verify("x", [
    ["R", leaves[3]],
    ["L", left],
  ]),
);
```

**31.** Чому зміна одного байта у файлі змінює хеш коміту?

**32.** Чи звільняється пам'ять старих версій?

### Рівень 5. Вибір і пастки

**33.** Стан — об'єкт із десятьма полями. HAMT чи розгортання?

**34.** Таблиця на 50 тисяч рядків, часто міняють один. Що обрати?

**35.** Що не так: `const next = produce(state, d => { external = d.user; })`?

**36.** Чому виділення в циклі `state = { ...state, [k]: v }` — O(n²)?

```js
let work = 0;
let state = {};
for (let i = 0; i < 1000; i++) {
  work += Object.keys(state).length;
  state = { ...state, [i]: i };
}
console.log(work);
```

**37.** Чи рятує незмінність від гонки «прочитав — змінив — записав»?

```js
let shared = { n: 0 };
const inc = async () => {
  const seen = shared;
  await null;
  shared = { n: seen.n + 1 };
};
await Promise.all([inc(), inc()]);
console.log(shared.n);
```

**38.** Виправте попередню задачу повторною спробою.

```js
let shared = { n: 0 };
const swap = (old, next) => (shared === old ? ((shared = next), true) : false);
const inc = async () => {
  for (;;) {
    const seen = shared;
    await null;
    if (swap(seen, { n: seen.n + 1 })) return;
  }
};
await Promise.all([inc(), inc(), inc()]);
console.log(shared.n);
```

**39.** Чому React просить не змінювати стан, навіть якщо перемалювання все одно відбудеться?

**40.** Злийте дві версії, що розійшлися від спільного предка (по полях).

```js
const merge = (base, a, b) => {
  const out = {};
  const conflicts = [];
  for (const k of Object.keys({ ...base, ...a, ...b })) {
    if (a[k] === b[k] || b[k] === base[k]) out[k] = a[k];
    else if (a[k] === base[k]) out[k] = b[k];
    else conflicts.push(k);
  }
  return { out, conflicts };
};
console.log(merge({ x: 1, y: 1, z: 1 }, { x: 2, y: 1, z: 5 }, { x: 1, y: 3, z: 6 }));
```

### Рівень 6. Складніші

**41.** Скільки різних версій дерева ви отримаєте, якщо від однієї версії зробити дві різні вставки?

**42.** Персистентний масив різниць: нова версія пам'ятає лише «що змінилося відносно старої». Реалізуйте читання.

```js
const base = [1, 2, 3];
const patch = (from, i, v) => ({ from, i, v });
const get = (a, i) => {
  while (!Array.isArray(a)) {
    if (a.i === i) return a.v;
    a = a.from;
  }
  return a[i];
};
const v1 = patch(base, 0, 9),
  v2 = patch(v1, 2, 7);
console.log(
  [0, 1, 2].map((i) => get(v2, i)),
  [0, 1, 2].map((i) => get(v1, i)),
);
```

**43.** Яка версія файла була в момент `t`? Знайдіть двійковим пошуком серед коренів.

```js
const roots = [
  [0, "a"],
  [10, "b"],
  [25, "c"],
];
const at = (t) => roots.findLast(([since]) => since <= t)?.[1] ?? null;
console.log(at(5), at(10), at(100), at(-1));
```

**44.** Порахуйте, скільки разів функція з кешем за посиланням спрацює після глибокої копії.

```js
const memo = new WeakMap();
let runs = 0;
const size = (o) => {
  if (!memo.has(o)) {
    runs++;
    memo.set(o, Object.keys(o).length);
  }
  return memo.get(o);
};
const s = { a: 1 };
size(s);
size(s);
size(structuredClone(s));
size({ ...s });
console.log(runs);
```

**45.** Чому незмінний вектор кращий за список для історії чату?

**46.** Порівняйте два дерева Меркла з різною кількістю дітей.

```js
const leaf = (h) => ({ h });
const tree = (...c) => ({ h: `(${c.map((x) => x.h).join()})`, c });
const diff = (a, b, p = "") =>
  a?.h === b?.h
    ? []
    : a?.c && b?.c
      ? Array.from({ length: Math.max(a.c.length, b.c.length) }, (_, i) =>
          diff(a.c[i], b.c[i], `${p}/${i}`),
        ).flat()
      : [p];
console.log(diff(tree(leaf("a"), tree(leaf("b"))), tree(leaf("a"), tree(leaf("x")), leaf("c"))));
```

**47.** Скільки вузлів створять `n` вставок у персистентне збалансоване дерево загалом?

```js
const total = (n) =>
  Math.round(Array.from({ length: n }, (_, i) => Math.log2(i + 1) + 1).reduce((a, b) => a + b, 0));
console.log(total(1000), total(10_000));
```

**48.** Чому `Object.freeze` не робить структуру персистентною?

**49.** Знайдіть помилку: `const next = { ...state }; next.items.push(x);`

```js
const state = { items: [1] };
const next = { ...state };
next.items.push(2);
console.log(state.items.length, state.items === next.items);
```

**50.** Чи може персистентна структура мати O(1) на всі дії?

**51.** Чому товстий вузол не дає гілок, а копіювання шляху дає?

### Відповіді

1. `▶ 1 5 true false`

2. `▶ 9 false true`

3. `▶ [ 1, 9, 3 ] [ 1, 2, 3 ] [ 2, 3 ] [ 3, 2, 1 ]`

4. `▶ false true`

5. Стара версія жива, але нова скопіювала весь мільйон посилань. Спільними лишилися самі елементи, а не частини масиву.

6. `▶ 2 1 true`

   Чотири: корінь, `a`, `b`, `c`.

7. Ні. Спільність і змінюваність несумісні: зміна в одній версії проявиться в усіх.

8. `▶ true 1 2`

9. `▶ [ 2, 11, 30, 17 ] [ 0, 0, 0, 0 ] [ 0, 0, 0, 31 ] [ 0, 0, 1, 0 ]`

10. `▶ [ 2, 4, 6 ]`

11. `▶ [ 0, 1, 2, 3 ]`

12. `▶ -2147483648 true false`

   Біт 31 — знаковий. Порівнюйте з нулем через `!==`, а не `>`.

13. `▶ 32 1`

   Умова `x !== 0`, а не `x > 0`; `&` щоразу повертає 32-бітне число й гасить по одному біту.

14. Рівнів у п'ять разів менше, отже, менше стрибків пам'яттю на читання. Копіювати 32 посилання поспіль дешево.

15. Читання стало б трохи швидшим, але кожна зміна копіювала б по тисячі посилань на рівень.

16. `▶ 128`

17. Лист повний, тож дерево росте **вгору**: новий корінь, перша гілка — старе дерево, друга — новий шлях до одного елемента.

18. `▶ {"a":{"b":[1,5]}} true {"a":{"b":[1,2]}}`

19. `▶ 2 3 2 2 true`

20. `▶ 1 2 3 1`

   Стара `q` і далі віддає `1`. Вартість перевертання амортизується, якщо не повторювати `pop` на тій самій старій версії.

21. `▶ c b d x`

22. `▶ B b true true`

23. `▶ true false`

24. `▶ [ 'cart' ]`

25. `▶ 2`

26. `▶ 4 8`

27. `▶ 3`

   Три: два файли й одна тека. Друга цілком збіглася.

28. Щоб перейменування не змінювало хеша вмісту. Той самий вміст під двома іменами зберігається один раз.

29. `▶ 80`

   На кожному рівні — 16 дітей одного вузла.

30. `▶ true false`

   Доказ — сусіди на шляху до кореня: `log₂ n` хешів замість усіх даних.

31. Хеш файла входить у хеш теки, той — у хеш кореня, той — у коміт. Непомітно підмінити щось углибині неможливо.

32. Так, якщо на корінь старої версії ніхто не посилається. Вузли, спільні з живою версією, лишаються. Нескінченна історія скасувань — витік: обмежуйте довжину.

33. Розгортання: десять посилань копіюються миттєво, а код зрозумілий кожному й типізований.

34. `Map` або об'єкт `id → рядок` у незмінному стані копіював би 50 тисяч посилань щоразу. Персистентна мапа — кілька вузлів. Інша можливість — змінювана мапа плюс номер версії.

35. Чернетку винесли назовні. Після завершення вона недійсна (Immer кидає помилку). Виносити можна лише готовий результат.

36. `▶ 499500`

   Кожен крок копіює все накопичене. Зберіть у звичайний об'єкт або `Object.fromEntries`, а незмінним зробіть наприкінці.

37. `▶ 1`

   Ні: самі дані цілі, але друге **посилання** затерло перше. Потрібне порівняння з обміном: записати, лише якщо корінь не змінився.

38. `▶ 3`

39. `memo`, `useMemo` і залежності ефектів порівнюють посилання. Змінений на місці об'єкт для них «той самий», і частина інтерфейсу застаріє.

40. `▶ { out: { x: 2, y: 3 }, conflicts: [ 'z' ] }`

   Тристороннє злиття, як у Git: змінив лише один — беремо його; змінили обидва по-різному — конфлікт.

41. Три: спільний предок і дві гілки. Історія персистентної структури — теж дерево, як гілки в Git.

42. `▶ [ 9, 2, 7 ] [ 9, 2, 3 ]`

   Запис O(1), але читання сповільнюється з довжиною ланцюжка. Час від часу його згортають у новий масив.

43. `▶ a b c null`

44. `▶ 3`

45. Повідомлення додають у кінець і читають за номером (прокрутка). Список додає дешево лише спереду, а до сотого повідомлення треба йти сто кроків.

46. `▶ [ '/1/0', '/2' ]`

47. `▶ 9529 128458`

   O(n log n) вузлів на всі версії разом. Повні копії дали б O(n²).

48. Заморожування лише забороняє зміни. Персистентність — це спосіб дешево отримати **нову** версію; заморожування хіба захищає спільні частини від помилок.

49. `▶ 2 true`

   Скопійовано лише верхній рівень, `items` спільний. Правильно: `{ ...state, items: [...state.items, x] }`.

50. Для стека — так: усе відбувається біля голови. Для довільного доступу зі зміною — ні: відомі структури платять принаймні O(log log n), а на практиці O(log₃₂ n).

51. Журнал у вузлі впорядкований за одним лінійним номером версії. Зміна старої версії створила б другу лінію з тими самими номерами. Копіювання шляху дає новий корінь від будь-якого старого.
