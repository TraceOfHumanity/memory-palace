# B-дерево і B+-дерево

**B-дерево** — збалансоване дерево пошуку, у якому вузол зберігає не один ключ, а **багато** — десятки чи сотні, і має на одного більше дітей. Через це дерево дуже широке й дуже низьке: мільярд ключів уміщується в дерево висоти 4–5. Його придумали Байєр і Маккрейт (1970) для дисків, де дорого не порівняння, а **читання блоку**: один вузол = одна сторінка диска (4–16 КБ), і пошук читає лише h сторінок. B-дерева й особливо їхній різновид **B+-дерево** — основа індексів майже всіх баз даних (PostgreSQL, MySQL InnoDB, SQLite, Oracle), файлових систем (NTFS, HFS+, APFS, Btrfs, ext4 для каталогів) і сховищ ключ-значення. Двійкові збалансовані дерева розібрано в [BinaryTree-AVL.md](../BinaryTree/BinaryTree-AVL.md) і [BinaryTree-RedBlack.md](../BinaryTree/BinaryTree-RedBlack.md); червоно-чорне дерево — це двійкове кодування B-дерева порядку 4.

Пов'язані нотатки: [BinaryTree.md](../BinaryTree/BinaryTree.md), [BinaryTree-RedBlack.md](../BinaryTree/BinaryTree-RedBlack.md), [BinaryTree-AVL.md](../BinaryTree/BinaryTree-AVL.md), [SkipList.md](../SkipList/SkipList.md), [HashTable.md](../HashTable/HashTable.md), [LRU-cache.md](../LRU-cache/LRU-cache.md), [Array.md](../Array/Array.md), [binary-search.md](../../../../../algorithms/searching/binary-search.md).

## 1. Властивості

B-дерево **мінімального ступеня** `t ≥ 2` (позначення Кормена):

1. Ключі у вузлі впорядковані: `keys[0] < keys[1] < … `.
2. Внутрішній вузол з `k` ключами має `k + 1` дітей; ключі розділяють діапазони дітей: усе в `children[i]` лежить між `keys[i − 1]` і `keys[i]`.
3. Кожен вузол, крім кореня, має від `t − 1` до `2t − 1` ключів; корінь непорожнього дерева — від 1 до `2t − 1`.
4. Усі листи на **одній глибині** — дерево ідеально збалансоване за висотою.

```text
t = 2 (2-3-4 дерево): 1–3 ключі, 2–4 дітей

                    [ 20  40 ]
                  /     |     \
         [ 5 10 ]   [ 25 30 35 ]   [ 50 60 ]
```

Інша поширена термінологія — **порядок m** (максимальна кількість дітей): B-дерево порядку m має від `⌈m/2⌉` до m дітей. `t = 2` відповідає порядку 4 (2-3-4 дерево), 2-3 дерево — порядок 3.

**Висота.** Найменше ключів у дереві висоти h (корінь на висоті 0): корінь має 1 ключ, а кожен наступний рівень — щонайменше `2t^(i−1)` вузлів по `t − 1` ключів, тож `n ≥ 2t^h − 1`, тобто `h ≤ log_t((n + 1) / 2)`.

```js
const maxHeight = (n, t) => Math.floor(Math.log((n + 1) / 2) / Math.log(t));
console.log([2, 16, 128, 512].map((t) => [t, maxHeight(1e9, t)]), Math.ceil(Math.log2(1e9)));
```

```text
▶ [ [ 2, 28 ], [ 16, 7 ], [ 128, 4 ], [ 512, 3 ] ] 30
```

Двійкове дерево для мільярда ключів має висоту щонайменше 30; B-дерево з `t = 512` — не більше 3, тобто 4 рівні, і корінь та другий рівень зазвичай лежать у кеші.

## 2. Реалізація

```js
class BTree {
  root = { keys: [], children: [] };
  splits = 0;
  merges = 0;

  constructor(t = 2) {
    if (t < 2) throw new RangeError("t must be >= 2");
    this.t = t;
  }

  static #leaf(n) {
    return n.children.length === 0;
  }

  static #lowerBound(keys, k) {
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[mid] < k) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  search(k, visited = []) {
    let n = this.root;
    for (;;) {
      visited.push(n.keys.join(" "));
      const i = BTree.#lowerBound(n.keys, k);
      if (i < n.keys.length && n.keys[i] === k) return { node: n, index: i };
      if (BTree.#leaf(n)) return null;
      n = n.children[i];
    }
  }

  has(k) {
    return this.search(k) !== null;
  }

  #split(x, i) {
    const t = this.t;
    const y = x.children[i];
    const z = { keys: y.keys.splice(t), children: BTree.#leaf(y) ? [] : y.children.splice(t) };
    const mid = y.keys.pop();
    x.keys.splice(i, 0, mid);
    x.children.splice(i + 1, 0, z);
    this.splits++;
  }

  insert(k) {
    if (this.has(k)) return false;
    const full = 2 * this.t - 1;
    if (this.root.keys.length === full) {
      const s = { keys: [], children: [this.root] };
      this.root = s;
      this.#split(s, 0);
    }
    let x = this.root;
    while (!BTree.#leaf(x)) {
      let i = BTree.#lowerBound(x.keys, k);
      if (x.children[i].keys.length === full) {
        this.#split(x, i);
        if (k > x.keys[i]) i++;
      }
      x = x.children[i];
    }
    x.keys.splice(BTree.#lowerBound(x.keys, k), 0, k);
    return true;
  }

  #merge(x, i) {
    const y = x.children[i];
    const z = x.children[i + 1];
    y.keys.push(x.keys[i], ...z.keys);
    y.children.push(...z.children);
    x.keys.splice(i, 1);
    x.children.splice(i + 1, 1);
    this.merges++;
  }

  #fill(x, i) {
    const t = this.t;
    const c = x.children[i];
    const left = x.children[i - 1];
    const right = x.children[i + 1];
    if (left && left.keys.length >= t) {
      c.keys.unshift(x.keys[i - 1]);
      x.keys[i - 1] = left.keys.pop();
      if (!BTree.#leaf(left)) c.children.unshift(left.children.pop());
      return i;
    }
    if (right && right.keys.length >= t) {
      c.keys.push(x.keys[i]);
      x.keys[i] = right.keys.shift();
      if (!BTree.#leaf(right)) c.children.push(right.children.shift());
      return i;
    }
    if (right) {
      this.#merge(x, i);
      return i;
    }
    this.#merge(x, i - 1);
    return i - 1;
  }

  #delete(x, k) {
    const t = this.t;
    let i = BTree.#lowerBound(x.keys, k);
    if (i < x.keys.length && x.keys[i] === k) {
      if (BTree.#leaf(x)) {
        x.keys.splice(i, 1);
        return true;
      }
      const y = x.children[i];
      const z = x.children[i + 1];
      if (y.keys.length >= t) {
        let p = y;
        while (!BTree.#leaf(p)) p = p.children.at(-1);
        const pred = p.keys.at(-1);
        x.keys[i] = pred;
        return this.#delete(y, pred);
      }
      if (z.keys.length >= t) {
        let s = z;
        while (!BTree.#leaf(s)) s = s.children[0];
        const succ = s.keys[0];
        x.keys[i] = succ;
        return this.#delete(z, succ);
      }
      this.#merge(x, i);
      return this.#delete(y, k);
    }
    if (BTree.#leaf(x)) return false;
    if (x.children[i].keys.length === t - 1) i = this.#fill(x, i);
    return this.#delete(x.children[i], k);
  }

  delete(k) {
    const removed = this.#delete(this.root, k);
    if (this.root.keys.length === 0 && !BTree.#leaf(this.root)) this.root = this.root.children[0];
    return removed;
  }

  *[Symbol.iterator]() {
    function* walk(n) {
      for (let i = 0; i < n.keys.length; i++) {
        if (n.children.length) yield* walk(n.children[i]);
        yield n.keys[i];
      }
      if (n.children.length) yield* walk(n.children.at(-1));
    }
    yield* walk(this.root);
  }

  get height() {
    let h = 0;
    for (let n = this.root; n.children.length; n = n.children[0]) h++;
    return h;
  }

  get nodeCount() {
    let count = 0;
    const stack = [this.root];
    while (stack.length) {
      const n = stack.pop();
      count++;
      stack.push(...n.children);
    }
    return count;
  }

  show() {
    const out = [];
    let level = [this.root];
    while (level.length) {
      out.push(level.map((n) => `[${n.keys.join(" ")}]`).join(" "));
      level = level.flatMap((n) => n.children);
    }
    return out;
  }

  validate() {
    const t = this.t;
    const leafDepths = new Set();
    const check = (n, lo, hi, depth, isRoot) => {
      const k = n.keys.length;
      if (!isRoot && (k < t - 1 || k > 2 * t - 1)) throw new Error(`size ${k} at [${n.keys}]`);
      if (isRoot && k > 2 * t - 1) throw new Error("root overflow");
      for (let i = 0; i < k; i++) {
        if (i > 0 && !(n.keys[i - 1] < n.keys[i])) throw new Error(`unsorted [${n.keys}]`);
        if ((lo !== null && !(lo < n.keys[i])) || (hi !== null && !(n.keys[i] < hi))) throw new Error(`range at ${n.keys[i]}`);
      }
      if (n.children.length === 0) {
        leafDepths.add(depth);
        return;
      }
      if (n.children.length !== k + 1) throw new Error(`children ${n.children.length} at [${n.keys}]`);
      n.children.forEach((c, i) => check(c, i === 0 ? lo : n.keys[i - 1], i === k ? hi : n.keys[i], depth + 1, false));
    };
    try {
      check(this.root, null, null, 0, true);
      if (leafDepths.size > 1) throw new Error(`leaf depths ${[...leafDepths]}`);
      return "ok";
    } catch (e) {
      return e.message;
    }
  }
}
const bt = (keys, t = 2) => {
  const tree = new BTree(t);
  for (const k of keys) tree.insert(k);
  return tree;
};
```

`show()` повертає рівні дерева (кожен вузол у квадратних дужках), `validate()` — `ok` або перше порушення. Вузол — `{ keys, children }`; у листа `children` порожній.

### Пошук

У кожному вузлі — бінарний пошук серед ключів (або лінійний, коли вузол малий: послідовний прохід по масиву в кеші процесора швидкий), потім спуск у відповідну дитину. Порівнянь O(log n) загалом (`log₂ t` на вузол × `log_t n` вузлів), але звернень до вузлів лише O(log_t n).

```js
const tree = bt([20, 40, 5, 10, 25, 30, 35, 50, 60]);
const path = [];
console.log(tree.show(), tree.search(35, path)?.index, path, tree.search(33), tree.validate());
```

```text
▶ [ '[20 30 40]', '[5 10] [25] [35] [50 60]' ] 0 [ '20 30 40', '35' ] null ok
```

### Вставка

Ключ завжди вставляється в **лист**. Якщо лист переповнений (`2t − 1` ключів), його **розщеплюють**: середній ключ піднімається до батька, ліва й права половини стають двома вузлами по `t − 1` ключів. Розщеплення батька може знадобитися теж — аж до кореня. Коли розщеплюється корінь, з'являється новий корінь з одним ключем, і **висота росте на 1 зверху**, а не знизу, — тому всі листи завжди на одній глибині.

Реалізація вище розщеплює **превентивно**: на шляху вниз кожен повний вузол розщеплюється заздалегідь, тож батько завжди має місце для піднятого ключа, і повертатися вгору не треба (один прохід).

```js
const tree = new BTree(2);
const log = [];
for (const k of [10, 20, 30, 40, 50, 60, 70]) {
  tree.insert(k);
  log.push(`${k}: ${tree.show().join(" / ")}`);
}
console.log(log.join("\n"), tree.splits);
```

```text
▶ 10: [10]
▶ 20: [10 20]
▶ 30: [10 20 30]
▶ 40: [20] / [10] [30 40]
▶ 50: [20] / [10] [30 40 50]
▶ 60: [20 40] / [10] [30] [50 60]
▶ 70: [20 40] / [10] [30] [50 60 70] 2
```

### Видалення

Видалення симетричне: вузол не може мати менше `t − 1` ключів. Реалізація теж однопрохідна — перед спуском у дитину з мінімумом ключів її **поповнюють**:

| Ситуація | Дія |
|---|---|
| ключ у листі | просто видалити |
| ключ у внутрішньому вузлі, ліва дитина має ≥ t ключів | замінити попередником, видалити його з лівої дитини |
| … права дитина має ≥ t ключів | замінити наступником, видалити його з правої |
| … обидві мають t − 1 | злити ліву дитину, ключ і праву дитину в один вузол (2t − 1 ключів), видалити звідти |
| спуск у дитину з t − 1 ключами, брат має ≥ t | **позичити** ключ через батька (обертання) |
| … обидва брати мають t − 1 | **злити** дитину з братом і ключем батька |

Якщо після злиття корінь залишився без ключів, його єдина дитина стає коренем — **висота зменшується зверху**. Оскільки поповнення відбувається на спуску, однопрохідне видалення може перебудувати вузли на шляху навіть тоді, коли ключа в дереві немає, — дерево лишається коректним, але його форма змінюється.

```js
const tree = bt([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
const log = [tree.show().join(" / ")];
for (const k of [6, 7, 8, 4]) {
  tree.delete(k);
  log.push(`-${k}: ${tree.show().join(" / ")} ${tree.validate()}`);
}
console.log(log.join("\n"), tree.merges);
```

```text
▶ [4] / [2] [6 8] / [1] [3] [5] [7] [9 10]
▶ -6: [4] / [2] [8] / [1] [3] [5 7] [9 10] ok
▶ -7: [2 4 8] / [1] [3] [5] [9 10] ok
▶ -8: [2 4 9] / [1] [3] [5] [10] ok
▶ -4: [2 9] / [1] [3 5] [10] ok 3
```

## 3. B+-дерево

На практиці бази даних використовують **B+-дерево**:

- усі **значення** (або посилання на рядки) зберігаються лише в **листах**;
- внутрішні вузли містять лише ключі-роздільники для навігації — копії ключів з листів, тож у сторінку вміщується більше роздільників і дерево ще нижче;
- листи зв'язані в **список** (часто двозв'язний), тож діапазонний запит `WHERE id BETWEEN 100 AND 200` — один спуск до першого листа й послідовний прохід по листах;
- повне сканування таблиці в порядку ключа — прохід по списку листів без обходу дерева.

```text
                     [ 30 | 60 ]
                  /       |       \
   [10 20] → [30 40 50] → [60 70 80 90]      ← листи з даними, зв'язані
```

```js
const leaves = [
  { keys: [10, 20], values: ["a", "b"], next: null },
  { keys: [30, 40, 50], values: ["c", "d", "e"], next: null },
  { keys: [60, 70, 80, 90], values: ["f", "g", "h", "i"], next: null },
];
leaves[0].next = leaves[1];
leaves[1].next = leaves[2];
const root = { keys: [30, 60], children: leaves };
const range = (lo, hi) => {
  let i = 0;
  while (i < root.keys.length && lo >= root.keys[i]) i++;
  const out = [];
  for (let leaf = root.children[i]; leaf; leaf = leaf.next) {
    for (let j = 0; j < leaf.keys.length; j++) {
      if (leaf.keys[j] > hi) return out;
      if (leaf.keys[j] >= lo) out.push(leaf.values[j]);
    }
  }
  return out;
};
console.log(range(25, 75), range(0, 15), range(95, 100));
```

```text
▶ [ 'c', 'd', 'e', 'f', 'g' ] [ 'a' ] []
```

| | B-дерево | B+-дерево |
|---|---|---|
| де дані | у всіх вузлах | лише в листах |
| ключі у внутрішніх вузлах | унікальні, з даними | копії-роздільники |
| пошук | може закінчитися вище листа | завжди до листа |
| діапазон | обхід дерева | спуск + прохід по списку листів |
| розгалуження | менше (дані займають місце) | більше |

## 4. Чому саме так: пам'ять і диск

Час доступу до даних різниться на порядки: регістр і L1-кеш — наносекунда, оперативна пам'ять — ~100 нс, SSD — ~100 мкс, жорсткий диск — ~10 мс. Диск і пам'ять читаються **блоками** (сторінки 4–16 КБ, кеш-лінії 64 Б), тож прочитати один ключ чи тисячу з однієї сторінки — майже однаково. B-дерево мінімізує кількість прочитаних блоків: розгалуження підбирають так, щоб вузол займав рівно сторінку.

```js
const page = 16 * 1024;
const keyBytes = 8;
const pointerBytes = 6;
const fanout = Math.floor(page / (keyBytes + pointerBytes));
const rows = 1e9;
const levels = Math.ceil(Math.log(rows) / Math.log(fanout));
console.log(fanout, levels, fanout ** 2, fanout ** 3 > rows);
```

```text
▶ 1170 3 1368900 true
```

З розгалуженням ~1 170 три рівні охоплюють понад мільярд записів: пошук рядка за первинним ключем у великій таблиці — 3–4 читання сторінок, і верхні рівні майже завжди в буферному кеші.

Ті самі міркування працюють і в оперативній пам'яті: двійкове дерево розкидає вузли по пам'яті, і кожен крок — промах кешу; B-дерево з невеликими вузлами (кілька кеш-ліній) робить менше промахів. Тому впорядковані контейнери в Rust (`BTreeMap`) і багатьох базах даних у пам'яті — B-дерева, а не червоно-чорні.

## 5. Складність

| Операція | Звернень до вузлів | Порівнянь |
|---|---|---|
| пошук | O(log_t n) | O(log n) з бінарним пошуком у вузлі |
| вставка | O(log_t n) | O(t · log_t n) через зсув ключів у масиві |
| видалення | O(log_t n) | O(t · log_t n) |
| діапазон з k результатів (B+) | O(log_t n + k / t) | O(log n + k) |
| обхід | O(n / t) вузлів | O(n) |

Амортизовано на одну вставку припадає O(1) розщеплень: кожне розщеплення створює вузол, а вузлів O(n / t).

## 6. Чому випадкові ключі роблять індекс товстим

Однакові мільйон рядків, а індекс різного розміру. Річ у тім, **куди** падають нові ключі. Змоделюймо листи-сторінки:

```js
const PAGE = 100;
const insertAll = (keys, { smart }) => {
  const pages = [[]];
  let splits = 0;
  const touched = [];
  for (const key of keys) {
    let low = 0;
    let high = pages.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (pages[middle][0] <= key) low = middle;
      else high = middle - 1;
    }
    const page = pages[low];
    touched.push(page);
    let at = page.length;
    while (at > 0 && page[at - 1] > key) at--;
    page.splice(at, 0, key);
    if (page.length <= PAGE) continue;
    const isLast = smart && low === pages.length - 1 && at === page.length - 1;
    pages.splice(low + 1, 0, page.splice(isLast ? PAGE : PAGE >> 1));
    splits++;
  }
  const recent = new Set(touched.slice(-1000)).size;
  return { pages: pages.length, fill: `${Math.round((keys.length / (pages.length * PAGE)) * 100)}%`, splits, "pages for last 1000": recent };
};
let seed = 5;
const random = () => (seed = (seed * 48271) % 2147483647);
const N = 50_000;
const growing = Array.from({ length: N }, (_, i) => i);
const scattered = Array.from({ length: N }, random);
console.table({
  "growing, split in half": insertAll(growing, { smart: false }),
  "growing, smart split": insertAll(growing, { smart: true }),
  "random keys": insertAll(scattered, { smart: true }),
});
```

```text
▶ ┌────────────────────────┬───────┬────────┬────────┬─────────────────────┐
▶ │ (index)                │ pages │ fill   │ splits │ pages for last 1000 │
▶ ├────────────────────────┼───────┼────────┼────────┼─────────────────────┤
▶ │ growing, split in half │ 999   │ '50%'  │ 998    │ 21                  │
▶ │ growing, smart split   │ 500   │ '100%' │ 499    │ 11                  │
▶ │ random keys            │ 717   │ '70%'  │ 716    │ 528                 │
▶ └────────────────────────┴───────┴────────┴────────┴─────────────────────┘
```

- **Зростаючі ключі** пишуть завжди в останню сторінку: вона в пам'яті, решту не чіпають. Розумне розщеплення лишає стару сторінку повною.
- **Випадкові** (наприклад, UUID четвертої версії) заповнюють сторінки приблизно на 70 % і торкаються **сотень різних** сторінок. Коли індекс не вміщається в пам'ять, кожна — звернення до диска.

Тому придумали UUID сьомої версії: спершу час, потім випадкові біти. Унікальність та сама, а ключі майже зростають.

## 7. Складений ключ і правило лівого краю

Індекс за `(місто, вік)` — це дерево, впорядковане спершу за містом, а **всередині міста** за віком. Як телефонна книга за прізвищем та ім'ям:

```js
let seed = 2;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const cities = ["Dnipro", "Kyiv", "Lviv", "Odesa"];
const rows = Array.from({ length: 10_000 }, (_, id) => ({ id, city: cities[random(4)], age: random(80) }));
const compare = (a, b) => (a.city < b.city ? -1 : a.city > b.city ? 1 : a.age - b.age);
const index = rows.toSorted(compare);
const lowerBound = (city, age) => {
  let low = 0;
  let high = index.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (compare(index[middle], { city, age }) < 0) low = middle + 1;
    else high = middle;
  }
  return low;
};
const report = (name, from, to, test) => {
  const scanned = index.slice(from, to);
  const found = scanned.filter(test);
  console.log(name.padEnd(28), "read", String(scanned.length).padStart(5), "kept", String(found.length).padStart(4), found.length === rows.filter(test).length);
};
report("city = Kyiv, age = 30", lowerBound("Kyiv", 30), lowerBound("Kyiv", 31), (r) => r.city === "Kyiv" && r.age === 30);
report("city = Kyiv, age 30..39", lowerBound("Kyiv", 30), lowerBound("Kyiv", 40), (r) => r.city === "Kyiv" && r.age >= 30 && r.age < 40);
report("city = Kyiv", lowerBound("Kyiv", -1), lowerBound("Kyiv", 999), (r) => r.city === "Kyiv");
report("age = 30", 0, index.length, (r) => r.age === 30);
report("city >= Kyiv, age = 30", lowerBound("Kyiv", 30), index.length, (r) => r.city >= "Kyiv" && r.age === 30);
```

```text
▶ city = Kyiv, age = 30        read    33 kept   33 true
▶ city = Kyiv, age 30..39      read   294 kept  294 true
▶ city = Kyiv                  read  2483 kept 2483 true
▶ age = 30                     read 10000 kept  112 true
▶ city >= Kyiv, age = 30       read  6516 kept   85 true
```

- Рівність на перших полях і діапазон на наступному — індекс читає **рівно потрібне**.
- Без першого поля порядок марний: тридцятирічні розкидані по всіх містах.
- Після **діапазону** наступні поля вже не звужують пошук. Звідси порада: спершу поля з рівністю, потім одне з діапазоном.

## 8. Запис, що переживе збій: копія шляху

Розщеплення змінює кілька сторінок. Якщо живлення зникне посередині, дерево зламане. Один розв'язок — журнал наперед; інший — **ніколи не міняти сторінок**: записати нові копії шляху, а насамкінець одним рухом перемкнути номер кореня.

```js
class PagedStore {
  pages = [];
  root = null;
  writes = 0;
  save(page) {
    this.writes++;
    return this.pages.push(Object.freeze(page)) - 1;
  }
  read(id) {
    return this.pages[id];
  }
}
const ORDER = 4;
const insert = (store, key, crashAfter = Infinity) => {
  const budget = store.writes + crashAfter;
  const save = (page) => {
    if (store.writes >= budget) throw new Error("Power failure");
    return store.save(page);
  };
  const cut = (keys, children) => {
    if (keys.length < ORDER) return [save({ keys, children })];
    const middle = keys.length >> 1;
    return [
      save({ keys: keys.slice(0, middle), children: children && children.slice(0, middle + 1) }),
      keys[middle],
      save({ keys: keys.slice(middle + 1), children: children && children.slice(middle + 1) }),
    ];
  };
  const go = (id) => {
    const { keys, children } = store.read(id);
    const at = keys.filter((k) => k < key).length;
    if (keys[at] === key) return [id];
    if (!children) return cut(keys.toSpliced(at, 0, key), null);
    const [left, promoted, right] = go(children[at]);
    if (promoted === undefined) return cut(keys, children.with(at, left));
    return cut(keys.toSpliced(at, 0, promoted), children.toSpliced(at, 1, left, right));
  };
  if (store.root === null) {
    store.root = save({ keys: [key], children: null });
    return;
  }
  const [left, promoted, right] = go(store.root);
  store.root = promoted === undefined ? left : save({ keys: [promoted], children: [left, right] });
};
const keysOf = (store, id = store.root) => {
  const { keys, children } = store.read(id);
  return children ? children.flatMap((child, i) => [...keysOf(store, child), ...keys.slice(i, i + 1)]) : keys;
};
const store = new PagedStore();
for (let key = 1; key <= 9; key++) insert(store, key);
const snapshot = store.root;
console.log(keysOf(store).join(" "));
try {
  insert(store, 10, 1);
} catch (error) {
  console.log(error.message, "|", keysOf(store).join(" "));
}
insert(store, 10);
console.log(keysOf(store).at(-1), "| snapshot:", keysOf(store, snapshot).length, "| current:", keysOf(store).length);
```

```text
▶ 1 2 3 4 5 6 7 8 9
▶ Power failure | 1 2 3 4 5 6 7 8 9
▶ 10 | snapshot: 9 | current: 10
```

Збій посеред вставки нічого не зіпсував: корінь показує на старі, цілі сторінки. А читач, що запам'ятав старий корінь, бачить **незмінний знімок**, хоч інші й пишуть. Так працюють LMDB і файлові системи Btrfs та ZFS. Ціна — кожна зміна переписує весь шлях, а старі сторінки колись треба прибрати.

## Кілька способів зрозуміти

**1. Як двійкове дерево, «склеєне» по рівнях.** Якщо взяти збалансоване двійкове дерево і об'єднати кожні кілька рівнів в один вузол, вийде B-дерево. Порівнянь стільки ж, але переходів між вузлами — у `log₂ t` разів менше. Червоно-чорне дерево — обернена операція для `t = 2`.

**2. Як дерево, що росте вгору.** Двійкові дерева ростуть донизу, додаючи листи, і тому можуть перекошуватися. B-дерево додає ключі в листи, але новий рівень з'являється лише при розщепленні кореня — зверху. Тому всі листи завжди на одній глибині, без жодних обертань.

**3. Як зміст книги.** Корінь — розділи, другий рівень — підрозділи, листи — сторінки. Щоб знайти тему, гортаєш кілька рівнів змісту, а не всю книгу; кожен рівень дає вибір з багатьох варіантів, а не з двох. B+-дерево — це ще й предметний покажчик, де записи йдуть по порядку і можна читати підряд.

**4. Як компроміс між масивом і деревом.** Відсортований масив — ідеальний для читання (бінарний пошук, послідовне сканування), але вставка O(n). Дерево — дешева вставка, але погана локальність. B-дерево — дерево з маленьких відсортованих масивів: вставка зсуває лише O(t) елементів, а читання користується локальністю масиву.

### Ключовий приклад: замовлення за тиждень — трьома способами

Мільйон замовлень, 100 на сторінку. Скільки **сторінок** прочитає кожен спосіб?

```js
const ORDERS = 1_000_000;
const PER_PAGE = 100;
const PER_INDEX_PAGE = 400;
const inRange = 7000;
const depth = Math.ceil(Math.log(ORDERS) / Math.log(PER_INDEX_PAGE));

const fullScan = ORDERS / PER_PAGE;
const looseIndex = depth + Math.ceil(inRange / PER_INDEX_PAGE) + inRange;
const clustered = depth + Math.ceil(inRange / PER_PAGE);
const covering = depth + Math.ceil(inRange / PER_INDEX_PAGE);
console.table({
  "full scan": { pages: fullScan },
  "index + scattered rows": { pages: looseIndex },
  "rows stored in date order": { pages: clustered },
  "index holds all columns": { pages: covering },
});
const breakEven = ORDERS / PER_PAGE / ORDERS;
console.log(`scattered index loses above ${breakEven * 100}% of rows`);
```

```text
▶ ┌───────────────────────────┬───────┐
▶ │ (index)                   │ pages │
▶ ├───────────────────────────┼───────┤
▶ │ full scan                 │ 10000 │
▶ │ index + scattered rows    │ 7021  │
▶ │ rows stored in date order │ 73    │
▶ │ index holds all columns   │ 21    │
▶ └───────────────────────────┴───────┘
▶ scattered index loses above 1% of rows
```

- **Повний прохід** ✓ — коли потрібна помітна частка таблиці. Читання поспіль ще й швидше за вибіркове.
- **Індекс із посиланнями** ✓ — для жменьки рядків. Кожен рядок — можливо, інша сторінка, тож виграш швидко тане.
- **Дані в порядку ключа** ✓ або **індекс з усіма потрібними стовпцями** ✓ — діапазон читається поспіль.

**Урок:** індекс не «прискорює запит», а **зменшує кількість сторінок**. Рахуйте сторінки — і рішення бази не використати ваш індекс перестане дивувати.

### Передбачте

1. Дерево порядку 100 і мільярд ключів. Скільки рівнів? 2. Додали індекс. Що сталося зі швидкістю вставок? 3. Чи допоможе індекс за `name` запитові «ім'я **закінчується** на `ко`»?

*Міркування:* 1 — близько п'яти: `100⁵ = 10¹⁰`, а `100⁴ = 10⁸` замало; за напівпорожніх сторінок — до шести. 2 — сповільнилася: кожна вставка тепер змінює ще одне дерево. 3 — ні: порядок залежить від початку слова.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| плутати мінімальний ступінь t і порядок m | неправильні межі кількості ключів | t: від t − 1 до 2t − 1 ключів; m: до m дітей |
| розщеплювати вузол після вставки без місця в батька | треба повертатися вгору, складна логіка | превентивне розщеплення на спуску або рекурсія з поверненням піднятого ключа |
| забути перенести дітей при розщепленні внутрішнього вузла | діти не відповідають діапазонам | `children.splice(t)` разом з ключами |
| видаляти з вузла з мінімумом ключів | вузол стає «недоповненим», правила порушено | поповнити позиченням або злиттям перед спуском |
| не прибрати порожній корінь після злиття | корінь без ключів з однією дитиною | дитина стає коренем |
| в B+ шукати значення у внутрішніх вузлах | роздільник знайдено, а даних там немає | завжди спускатися до листа |
| вибирати t «що більше, то краще» в пам'яті | вставка зсуває великі масиви, вузол не в кеші | вузол розміром з кілька кеш-ліній чи сторінку |
| перевіряти лише порядок ключів | дерево з листами на різних глибинах | перевіряти розміри вузлів і глибину листів |

## Шпаргалка

```js
вузол: { keys: [k0 < k1 < …], children: [c0, c1, …, ck] }, у листа children = []
межі: t − 1 ≤ keys ≤ 2t − 1 (корінь: від 1); дітей = keys + 1; листи на одній глибині
h ≤ log_t((n + 1) / 2); t = 2 — це 2-3-4 дерево
пошук: i = lowerBound(keys, k); keys[i] === k → знайдено; інакше спуск у children[i]
split(x, i): y = children[i]; z = y.keys.splice(t); mid = y.keys.pop(); x.keys.splice(i, 0, mid); x.children.splice(i + 1, 0, z)
вставка: повний корінь → новий корінь + split; на спуску розщеплювати повних дітей; вставити в лист
видалення: лист → прибрати; внутрішній → попередник/наступник або злиття; перед спуском поповнити дитину (позичити/злити)
B+: дані лише в листах, листи зв'язані, діапазон = спуск + прохід по списку
```

## Задачі для закріплення

У задачах доступні `BTree` (методи `insert`, `delete`, `has`, `search(k, visited)`, ітератор, `height`, `nodeCount`, `splits`, `merges`, `show()`, `validate()`), `bt(keys, t = 2)` і `range(n, start)` — масив `n` послідовних чисел, починаючи зі `start`.

### Рівень 1. Будова

**1.** Що виведе код?

```js
const t = new BTree(3);
console.log(t.t, 2 * t.t - 1, t.t - 1, 2 * t.t, t.show(), t.height, [...t], t.validate());
```

**2.** Що виведе код?

```js
const t = bt([5, 1, 3]);
console.log(t.show(), t.height, t.nodeCount);
t.insert(4);
console.log(t.show(), t.height, t.nodeCount, t.splits);
```

**3.** Що виведе код?

```js
try {
  new BTree(1);
} catch (e) {
  console.log(e.name, e.message);
}
const t = bt([2, 1], 5);
console.log(t.show());
```

**4.** Що виведе код?

```js
const minKeys = (t, h) => 2 * t ** h - 1;
const maxKeys = (t, h) => (2 * t) ** (h + 1) - 1;
console.log([0, 1, 2, 3].map((h) => [minKeys(2, h), maxKeys(2, h)]), minKeys(100, 2), maxKeys(100, 2));
```

**5.** Що виведе код?

```js
const heights = [2, 3, 5, 10, 50].map((t) => bt(range(10000, 0), t).height);
console.log(heights);
```

**6.** Що виведе код?

```js
const t = bt(range(20, 1));
const sizes = [];
const walk = (n, depth) => {
  sizes.push(`${depth}:${n.keys.length}`);
  n.children.forEach((c) => walk(c, depth + 1));
};
walk(t.root, 0);
console.log(t.show(), sizes.join(" "));
```

**7.** Що виведе код?

```js
const t = bt([50, 20, 80, 10, 30, 60, 90, 25]);
t.root.children[0].keys.push(5);
const a = t.validate();
t.root.children[0].keys.pop();
t.root.children[1].keys.unshift(19);
const b = t.validate();
t.root.children[1].keys.shift();
t.root.children.pop();
console.log(a, b, t.validate());
```

**8.** Що виведе код?

```js
const t = bt(range(30, 1), 3);
const leaves = [];
const walk = (n, d) => (n.children.length ? n.children.forEach((c) => walk(c, d + 1)) : leaves.push(d));
walk(t.root, 0);
console.log(new Set(leaves), leaves.length, t.height, t.validate());
```

### Рівень 2. Пошук і вставка

**9.** Що виведе код?

```js
const t = bt(range(15, 1));
const visited = [];
const r = t.search(13, visited);
console.log(t.show(), visited, r.index, r.node.keys);
```

**10.** Що виведе код?

```js
const t = bt(range(1000, 0), 16);
const v1 = [];
const v2 = [];
t.search(999, v1);
t.search(-1, v2);
console.log(t.height, v1.length, v2.length, t.has(500), t.has(1000));
```

**11.** Що виведе код?

```js
const t = new BTree(2);
const log = [];
for (const k of [1, 2, 3, 4]) {
  t.insert(k);
  log.push(t.show().join(" / "));
}
console.log(log);
```

**12.** Що виведе код?

```js
const t = bt([10, 20, 30, 40, 50, 60, 70, 80, 90]);
console.log(t.show(), t.splits, t.nodeCount);
```

**13.** Що виведе код?

```js
const t = bt([90, 80, 70, 60, 50, 40, 30, 20, 10]);
console.log(t.show(), t.splits);
```

**14.** Що виведе код?

```js
const t = bt([5, 5, 5, 3, 3]);
console.log(t.insert(5), t.insert(7), [...t], t.show());
```

**15.** Що виведе код?

```js
const t = new BTree(3);
const heights = [];
for (let k = 1; k <= 60; k++) {
  t.insert(k);
  if (heights.at(-1)?.[1] !== t.height) heights.push([k, t.height]);
}
console.log(heights, t.splits);
```

**16.** Що виведе код?

```js
let seed = 7;
const keys = Array.from({ length: 5000 }, () => (seed = (seed * 16807) % 2147483647) % 100000);
const t = bt(keys, 8);
const unique = [...new Set(keys)].sort((a, b) => a - b);
console.log(t.validate(), JSON.stringify([...t]) === JSON.stringify(unique), t.height, t.splits < t.nodeCount);
```

**17.** Що виведе код?

```js
const t = bt(["pear", "apple", "fig", "kiwi", "banana", "cherry", "date"]);
console.log(t.show(), [...t].join(","));
```

**18.** Що виведе код?

```js
const seq = bt(range(1000, 0), 4);
let seed = 1;
const shuffled = range(1000, 0);
for (let i = shuffled.length - 1; i > 0; i--) {
  seed = (seed * 16807) % 2147483647;
  const j = seed % (i + 1);
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
const rnd = bt(shuffled, 4);
const fill = (t) => (1000 / (t.nodeCount * (2 * t.t - 1))).toFixed(2);
console.log(seq.nodeCount, rnd.nodeCount, fill(seq), fill(rnd));
```

### Рівень 3. Видалення

**19.** Що виведе код?

```js
const t = bt([10, 20, 30, 40]);
console.log(t.show(), t.delete(40), t.show(), t.delete(99), t.validate());
```

**20.** Що виведе код?

```js
const t = bt([10, 20, 30, 40, 50]);
console.log(t.show());
t.delete(20);
console.log(t.show(), t.validate());
```

**21.** Що виведе код?

```js
const t = bt([10, 20, 30, 40, 50, 60]);
console.log(t.show());
t.delete(10);
console.log(t.show(), t.merges, t.validate());
```

**22.** Що виведе код?

```js
const t = bt([10, 20, 30, 40]);
t.delete(40);
console.log(t.show());
t.delete(10);
console.log(t.show(), t.height, t.merges);
```

**23.** Що виведе код?

```js
const t = bt(range(10, 1));
console.log(t.show());
t.delete(4);
console.log(t.show(), t.validate());
```

**24.** Що виведе код?

```js
const t = bt(range(15, 1));
const h0 = t.height;
for (const k of range(12, 1)) t.delete(k);
console.log(h0, t.height, t.show(), t.validate());
```

**25.** Що виведе код?

```js
const t = bt(range(100, 0), 3);
let bad = 0;
for (let k = 0; k < 100; k += 3) {
  t.delete(k);
  if (t.validate() !== "ok") bad++;
}
console.log(bad, [...t].length, [...t].slice(0, 6), t.height);
```

**26.** Що виведе код?

```js
const t = bt(range(7, 1));
for (const k of range(7, 1)) t.delete(k);
console.log(t.show(), t.height, [...t], t.validate(), t.delete(1));
```

**27.** Що виведе код?

```js
let seed = 13;
const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
const t = new BTree(4);
const ref = new Set();
let ok = true;
for (let i = 0; i < 6000; i++) {
  const k = rand(800);
  if (rand(2)) {
    t.insert(k);
    ref.add(k);
  } else ok &&= t.delete(k) === ref.delete(k);
}
console.log(ok, t.validate(), [...t].length === ref.size, t.merges > 0, t.splits > 0);
```

**28.** Що виведе код?

```js
const t = bt([20, 40, 5, 10, 25, 30, 35, 50, 60]);
console.log(t.show());
t.delete(20);
console.log(t.show(), t.validate());
```

**29.** Що виведе код?

```js
const t = bt(range(12, 1));
const before = t.show();
t.delete(12);
t.delete(11);
console.log(before, t.show(), t.merges, t.validate());
```

**30.** Що виведе код?

```js
const t = bt([8, 4, 12, 2, 6, 10, 14, 1, 3, 5, 7, 9, 11, 13, 15], 2);
const inorder = [...t];
console.log(t.show(), inorder.every((k, i) => i === 0 || inorder[i - 1] < k), t.search(7).node.keys);
```

### Рівень 4. B+-дерево і диск

**31.** Що виведе код?

```js
const fanout = (pageBytes, keyBytes, ptrBytes) => Math.floor(pageBytes / (keyBytes + ptrBytes));
const levelsFor = (rows, f) => Math.ceil(Math.log(rows) / Math.log(f));
const f8 = fanout(8192, 8, 8);
const f16 = fanout(16384, 16, 6);
console.log(f8, f16, levelsFor(1e6, f8), levelsFor(1e9, f8), levelsFor(1e9, f16), levelsFor(1e9, 2));
```

**32.** Що виведе код?

```js
const leaves = [[1, 2, 3], [4, 5], [6, 7, 8], [9, 10]].map((keys) => ({ keys, next: null }));
leaves.forEach((l, i) => (l.next = leaves[i + 1] ?? null));
const separators = leaves.slice(1).map((l) => l.keys[0]);
const findLeaf = (k) => leaves[separators.filter((s) => s <= k).length];
const scan = (lo, hi) => {
  const out = [];
  for (let leaf = findLeaf(lo); leaf; leaf = leaf.next) for (const k of leaf.keys) if (k > hi) return out; else if (k >= lo) out.push(k);
  return out;
};
console.log(separators, findLeaf(5).keys, scan(3, 7), scan(9, 100));
```

**33.** Що виведе код?

```js
const t = bt(range(100000, 0), 64);
const reads = [];
for (const k of [0, 50000, 99999]) {
  const v = [];
  t.search(k, v);
  reads.push(v.length);
}
const bstDepth = Math.ceil(Math.log2(100001));
console.log(t.height, reads, bstDepth);
```

**34.** Що виведе код?

```js
const t = bt(range(1000, 1), 8);
const cache = new Set();
let misses = 0;
for (let i = 0; i < 200; i++) {
  const v = [];
  t.search((i * 37) % 1000 + 1, v);
  v.forEach((node, depth) => {
    if (depth < 2) {
      if (!cache.has(node)) {
        misses++;
        cache.add(node);
      }
    }
  });
}
console.log(t.height, cache.size, misses);
```

**35.** Що виведе код?

```js
const t = bt(range(50, 1), 3);
const top = t.root.keys;
const leaves = [];
const walk = (n) => (n.children.length ? n.children.forEach(walk) : leaves.push(n.keys));
walk(t.root);
console.log(top, leaves.length, leaves.flat().length, leaves.flat().includes(top[0]));
```

### Рівень 5. Нюанси

**36.** Що виведе код?

```js
const t = bt([3, 10, 2, 1, 20]);
console.log([...t], t.show());
const s = bt(["3", "10", "2", "1", "20"]);
console.log([...s]);
```

**37.** Що виведе код?

```js
const t = bt(range(9, 1));
const snapshot = JSON.stringify(t.root);
t.delete(100);
const unchanged = JSON.stringify(t.root) === snapshot;
t.delete(5);
console.log(unchanged, JSON.stringify(t.root) === snapshot, t.validate());
```

**38.** Що виведе код?

```js
const t = bt(range(5, 1));
const leaf = t.search(5).node;
leaf.keys.push(4);
console.log(t.validate(), t.has(4), [...t]);
```

**39.** Що виведе код?

```js
const a = bt(range(64, 0), 2);
const b = bt(range(64, 0), 32);
console.log(a.height, a.nodeCount, b.height, b.nodeCount, b.show().length);
```

**40.** Що виведе код?

```js
const t = bt([1, 2, 3, 4, 5, 6, 7, 8]);
const it = t[Symbol.iterator]();
console.log(it.next().value, it.next().value);
t.insert(0);
console.log([...it].length, [...t].slice(0, 3));
```

### Рівень 6. Питання

**41.** Чому B-дерева використовують для індексів баз даних і файлових систем замість двійкових дерев?

**42.** Як вставка зберігає всі листи на одній глибині?

**43.** Що відбувається при видаленні, коли вузол має мінімальну кількість ключів?

**44.** Чим B+-дерево відрізняється від B-дерева і чому бази даних обирають саме його?

**45.** Як вибрати мінімальний ступінь t?

**46.** Чим B-дерево схоже на червоно-чорне дерево і чим відрізняється?

### Рівень 7. Практика

**47.** Реалізуйте `BPlusTree` (максимум `order` ключів у вузлі) з методами `set(key, value)`, `get(key)`, `range(lo, hi)` (пари через зв'язаний список листів) і `height`. Дані лише в листах; при переповненні листа ключ-роздільник (перший ключ правої половини) копіюється в батька, при переповненні внутрішнього вузла середній ключ піднімається. Перевірте на 10 000 випадкових ключах проти `Map`.

**48.** Напишіть `bulkLoad(sortedKeys, t)` — побудову B-дерева знизу вгору з відсортованого масиву за O(n): ключі рівномірно розподіляються між мінімально можливою кількістю листів (між сусідніми листами — один ключ-роздільник), потім з роздільників так само будується кожен наступний рівень, доки не залишиться один корінь. Порівняйте кількість вузлів з послідовними вставками і перевірте `validate()`.

**49.** Реалізуйте `BTreeMap` — обгортку над B-деревом, що зберігає пари ключ-значення (значення в паралельному масиві `values` у кожному вузлі), з методами `set`, `get`, `has`, `size`, ітератором пар і `floorKey(k)`. Достатньо вставки з превентивним розщепленням. Перевірте проти `Map` на 8 000 операцій.

**50.** Змоделюйте «диск»: кожен вузол B-дерева — сторінка, а читання сторінки рахується лише тоді, коли її немає в LRU-кеші на `capacity` сторінок (кеш — `Map` з перевставкою при зверненні). Для 100 000 ключів і 2 000 випадкових пошуків порівняйте середню кількість «читань з диска» для t = 2, 16 і 128 з кешем на 64 сторінки.

### Рівень 8. Глибше

**51.** Скільки ключів уміщає дерево висоти 3 рівні за 400 ключів на сторінку?

```js
console.log((400 ** 3).toLocaleString("en-US"));
```

**52.** Середнє заповнення сторінок за випадкових вставок — звідки 70 %?

```js
console.log(Math.LN2.toFixed(2));
```

**53.** Який індекс для `WHERE status = ? AND created > ? ORDER BY created`?

**54.** Чи працює індекс `(a, b)` для `WHERE b = 5`?

**55.** Скоротіть роздільники: який найкоротший рядок відділяє `"karate"` від `"kayak"`?

```js
const separator = (a, b) => {
  let i = 0;
  while (a[i] === b[i]) i++;
  return b.slice(0, i + 1);
};
console.log(separator("karate", "kayak"), separator("a", "b"));
```

**56.** Чому читачі знімка не заважають письменникові?

**57.** Знайдіть запит за сторінками: зміщення `OFFSET 100000 LIMIT 10` проти умови `id > last`.

```js
const cost = (offset, limit) => ({ offset: offset + limit, keyset: limit });
console.log(cost(100_000, 10));
```

### Відповіді

1. `▶ 3 5 2 6 [ '[]' ] 0 [] ok`

2. Результат:

   ```text
   ▶ [ '[1 3 5]' ] 0 1
   ▶ [ '[3]', '[1] [4 5]' ] 1 3 1
   ```

3. Результат:

   ```text
   ▶ RangeError t must be >= 2
   ▶ [ '[1 2]' ]
   ```

4. `▶ [ [ 1, 3 ], [ 3, 15 ], [ 7, 63 ], [ 15, 255 ] ] 19999 7999999`

5. `▶ [ 12, 7, 5, 3, 2 ]`

6. Результат:

   ```text
   ▶ [
   ▶   '[8]',
   ▶   '[4] [12]',
   ▶   '[2] [6] [10] [14 16 18]',
   ▶   '[1] [3] [5] [7] [9] [11] [13] [15] [17] [19 20]'
   ▶ ] 0:1 1:1 2:1 3:1 3:1 2:1 3:1 3:1 1:1 2:1 3:1 3:1 2:3 3:1 3:1 3:1 3:2
   ```

7. `▶ unsorted [10,5] range at 19 children 2 at [20,50]`

8. `▶ Set(1) { 2 } 10 2 ok`

9. `▶ [ '[4 8]', '[2] [6] [10 12]', '[1] [3] [5] [7] [9] [11] [13 14 15]' ] [ '4 8', '10 12', '13 14 15' ] 0 [ 13, 14, 15 ]`

10. `▶ 2 3 3 true false`

11. `▶ [ '[1]', '[1 2]', '[1 2 3]', '[2] / [1] [3 4]' ]`

12. `▶ [ '[40]', '[20] [60]', '[10] [30] [50] [70 80 90]' ] 4 7`

13. `▶ [ '[60]', '[40] [80]', '[10 20 30] [50] [70] [90]' ] 4`

14. `▶ false true [ 3, 5, 7 ] [ '[3 5 7]' ]`

15. `▶ [ [ 1, 0 ], [ 6, 1 ], [ 19, 2 ], [ 56, 3 ] ] 25`

16. `▶ ok true 3 true`

17. `▶ [ '[banana fig]', '[apple] [cherry date] [kiwi pear]' ] apple,banana,cherry,date,fig,kiwi,pear`

18. `▶ 331 218 0.43 0.66`

19. `▶ [ '[20]', '[10] [30 40]' ] true [ '[20]', '[10] [30]' ] false ok`

20. Результат:

   ```text
   ▶ [ '[20]', '[10] [30 40 50]' ]
   ▶ [ '[30]', '[10] [40 50]' ] ok
   ```

21. Результат:

   ```text
   ▶ [ '[20 40]', '[10] [30] [50 60]' ]
   ▶ [ '[40]', '[20 30] [50 60]' ] 1 ok
   ```

22. Результат:

   ```text
   ▶ [ '[20]', '[10] [30]' ]
   ▶ [ '[20 30]' ] 0 1
   ```

23. Результат:

   ```text
   ▶ [ '[4]', '[2] [6 8]', '[1] [3] [5] [7] [9 10]' ]
   ▶ [ '[5]', '[2] [8]', '[1] [3] [6 7] [9 10]' ] ok
   ```

24. `▶ 2 1 [ '[14]', '[13] [15]' ] ok`

25. `▶ 0 66 [ 1, 2, 4, 5, 7, 8 ] 2`

26. `▶ [ '[]' ] 0 [] ok false`

27. `▶ true ok true true true`

28. Результат:

   ```text
   ▶ [ '[20 30 40]', '[5 10] [25] [35] [50 60]' ]
   ▶ [ '[10 30 40]', '[5] [25] [35] [50 60]' ] ok
   ```

29. `▶ [ '[4]', '[2] [6 8 10]', '[1] [3] [5] [7] [9] [11 12]' ] [ '[4]', '[2] [6 8]', '[1] [3] [5] [7] [9 10]' ] 1 ok`

30. `▶ [ '[8]', '[4] [12]', '[1 2 3] [5 6 7] [9 10 11] [13 14 15]' ] true [ 5, 6, 7 ]`

31. `▶ 512 744 3 4 4 30`

32. `▶ [ 4, 6, 9 ] [ 4, 5 ] [ 3, 4, 5, 6, 7 ] [ 9, 10 ]`

33. `▶ 2 [ 3, 3, 3 ] 17`

34. `▶ 2 16 16`

35. `▶ [ 9, 18, 27, 36 ] 16 35 false`

36. Результат:

   ```text
   ▶ [ 1, 2, 3, 10, 20 ] [ '[3]', '[1 2] [10 20]' ]
   ▶ [ '1', '10', '2', '20', '3' ]
   ```

37. `▶ false false ok`

38. `▶ size 4 at [3,4,5,4] true [ 1, 2, 3, 4, 5, 4 ]`

39. `▶ 4 58 1 3 2`

40. Результат:

   ```text
   ▶ 1 2
   ▶ 1 [ 0, 1, 2 ]
   ```

41. Головна вартість при роботі з диском — не порівняння ключів, а читання блоків: сторінка диска (4–16 КБ) читається цілком, і звернення до неї на порядки повільніше за операції в пам'яті. Двійкове дерево з мільярдом ключів має висоту щонайменше 30, і кожен крок пошуку — окреме читання іншої сторінки. B-дерево кладе в один вузол стільки ключів, скільки вміщує сторінка (сотні чи тисячі), тож розгалуження величезне, і висота для мільярда ключів — 3–4. Верхні рівні до того ж маленькі й постійно лежать у буферному кеші, тож пошук рядка — одне-два фізичні читання. Крім того, B-дерево ідеально збалансоване за висотою без обертань, змінює лише кілька сторінок при вставці й видаленні (зручно для журналу змін і відновлення після збою), а B+-варіант зі зв'язаними листами дає ефективні діапазонні запити й упорядковане сканування. Ті самі аргументи щодо кешу процесора роблять B-дерева кращими за червоно-чорні і в пам'яті (Rust `BTreeMap`).

42. Новий ключ завжди потрапляє в лист, і вузли ніколи не додаються знизу під листами. Якщо лист переповнений (має 2t − 1 ключів), його розщеплюють на два вузли по t − 1 ключів, а середній ключ піднімається в батька — обидві половини залишаються на тій самій глибині. Якщо переповнюється батько, він розщеплюється так само, і процес може дійти до кореня. Коли розщеплюється корінь, створюється новий корінь з одним ключем і двома дітьми — тобто дерево росте на рівень вгору, і глибина всіх листів збільшується одночасно на 1. Тому висота змінюється лише в корені, і листи завжди на однаковій глибині. Превентивний варіант розщеплює кожен повний вузол на шляху вниз ще до вставки, щоб у батька завжди було місце для піднятого ключа і не доводилося повертатися вгору; класичний варіант робить вставку в лист і піднімає розщеплення рекурсією назад.

43. Вузол, крім кореня, не може мати менше t − 1 ключів, тому перед тим, як спуститися в дитину з t − 1 ключами (звідки, можливо, ключ буде видалено), її поповнюють. Якщо сусідній брат має щонайменше t ключів, виконують «позичання»: ключ-роздільник з батька опускається в дитину, а крайній ключ брата піднімається на його місце в батька; якщо вузли внутрішні, разом з ключем переїжджає крайня дитина брата — це аналог обертання. Якщо обидва брати мають лише t − 1 ключів, дитину зливають з братом і роздільником з батька в один вузол з 2t − 1 ключів; батько втрачає ключ, але завдяки попередньому поповненню на шляху вниз у нього їх достатньо. Якщо ключ знайдено у внутрішньому вузлі, його замінюють попередником або наступником з дитини, що має щонайменше t ключів, або зливають обидві дитини, якщо в них по t − 1. Коли корінь після злиття лишається без ключів, його єдина дитина стає новим коренем і висота зменшується на 1 — знову рівномірно для всіх листів.

44. У B-дереві кожен ключ зустрічається рівно один раз і разом з даними може лежати в будь-якому вузлі. У B+-дереві всі записи (значення або посилання на рядки) зберігаються лише в листах, а внутрішні вузли містять тільки ключі-роздільники для навігації, які є копіями ключів з листів. Крім того, листи з'єднані у зв'язний список. Це дає кілька переваг. Внутрішні вузли не витрачають місце на дані, тож розгалуження більше, а дерево нижче. Діапазонний запит — один спуск до першого потрібного листа і послідовний прохід по списку листів, без повернень угору дерева; так само дешеве повне сканування в порядку ключа і `ORDER BY` за індексом. Пошук завжди доходить до листа, тому час передбачуваніший. Кластерні індекси (InnoDB) зберігають рядки таблиці прямо в листах первинного ключа, а вторинні індекси містять у листах первинний ключ. Ціна — дублювання ключів у внутрішніх вузлах і завжди повна висота пошуку.

45. На диску вузол роблять рівним сторінці: t визначається розміром сторінки, ключа й вказівника, наприклад 16 КБ / (8 Б ключ + 6 Б вказівник) дає розгалуження понад тисячу. Більший t означає нижче дерево і менше читань сторінок, а сторінку все одно читають цілком. У пам'яті компроміс інший: великий вузол зменшує висоту і кількість переходів (промахів кешу), але вставка й видалення зсувають елементи масиву O(t), бінарний пошук у великому вузлі теж має промахи кешу, а пусте місце в напівзаповнених вузлах витрачає пам'ять. Тому в пам'яті вибирають вузли на кілька кеш-ліній: наприклад, Rust `BTreeMap` має до 11 ключів у вузлі. Мінімальне значення t = 2 дає 2-3-4 дерево, яке зручно вивчати і яке еквівалентне червоно-чорному. Варто також пам'ятати про заповненість: послідовна вставка з превентивним розщепленням залишає вузли наполовину порожніми, тому бази даних мають спеціальні оптимізації для вставок у кінець індексу (розщеплення не навпіл) і масове завантаження знизу вгору.

46. Червоно-чорне дерево — це двійкове представлення B-дерева з t = 2 (2-3-4 дерева): чорний вузол разом з червоними дітьми утворює один вузол B-дерева з 1–3 ключами, правило однакової чорної висоти відповідає тому, що всі листи B-дерева на одній глибині, перефарбування при вставці — розщепленню переповненого вузла, а обертання — переупорядкуванню ключів усередині одного вузла. Обидва гарантують O(log n) на пошук, вставку й видалення. Відмінність — у представленні та локальності: червоно-чорне дерево має по одному ключу у вузлі, вузли розкидані по пам'яті, кожен крок — новий вузол і можливий промах кешу; B-дерево з великим t зберігає багато ключів поруч у масиві, тож проходить набагато менше вузлів, і саме тому домінує на дисках і часто виграє в пам'яті. Зате червоно-чорне дерево має стабільні вузли: вставка й видалення не переміщують інші ключі між вузлами, тож посилання на вузли й ітератори лишаються дійсними, що важливо для контейнерів на кшталт `std::map`.

47. Один з розв'язків:

   ```js
   class BPlusTree {
     constructor(order = 4) {
       this.order = order;
       this.root = { leaf: true, keys: [], values: [], next: null };
     }

     static #upperBound(keys, k) {
       let lo = 0;
       let hi = keys.length;
       while (lo < hi) {
         const mid = (lo + hi) >> 1;
         if (keys[mid] <= k) lo = mid + 1;
         else hi = mid;
       }
       return lo;
     }

     static #lowerBound(keys, k) {
       let lo = 0;
       let hi = keys.length;
       while (lo < hi) {
         const mid = (lo + hi) >> 1;
         if (keys[mid] < k) lo = mid + 1;
         else hi = mid;
       }
       return lo;
     }

     #findLeaf(k) {
       let n = this.root;
       while (!n.leaf) n = n.children[BPlusTree.#upperBound(n.keys, k)];
       return n;
     }

     get(k) {
       const leaf = this.#findLeaf(k);
       const i = BPlusTree.#lowerBound(leaf.keys, k);
       return leaf.keys[i] === k ? leaf.values[i] : undefined;
     }

     set(k, v) {
       const split = this.#insert(this.root, k, v);
       if (split) this.root = { leaf: false, keys: [split.key], children: [this.root, split.node] };
       return this;
     }

     #insert(n, k, v) {
       if (n.leaf) {
         const i = BPlusTree.#lowerBound(n.keys, k);
         if (n.keys[i] === k) {
           n.values[i] = v;
           return null;
         }
         n.keys.splice(i, 0, k);
         n.values.splice(i, 0, v);
         if (n.keys.length <= this.order) return null;
         const mid = n.keys.length >> 1;
         const right = { leaf: true, keys: n.keys.splice(mid), values: n.values.splice(mid), next: n.next };
         n.next = right;
         return { key: right.keys[0], node: right };
       }
       const i = BPlusTree.#upperBound(n.keys, k);
       const split = this.#insert(n.children[i], k, v);
       if (!split) return null;
       n.keys.splice(i, 0, split.key);
       n.children.splice(i + 1, 0, split.node);
       if (n.keys.length <= this.order) return null;
       const mid = n.keys.length >> 1;
       const up = n.keys[mid];
       const right = { leaf: false, keys: n.keys.splice(mid + 1), children: n.children.splice(mid + 1) };
       n.keys.pop();
       return { key: up, node: right };
     }

     range(lo, hi) {
       const out = [];
       for (let leaf = this.#findLeaf(lo); leaf; leaf = leaf.next) {
         for (let i = 0; i < leaf.keys.length; i++) {
           if (leaf.keys[i] > hi) return out;
           if (leaf.keys[i] >= lo) out.push([leaf.keys[i], leaf.values[i]]);
         }
       }
       return out;
     }

     get height() {
       let h = 0;
       for (let n = this.root; !n.leaf; n = n.children[0]) h++;
       return h;
     }
   }

   let seed = 42;
   const tree = new BPlusTree(8);
   const ref = new Map();
   for (let i = 0; i < 10000; i++) {
     const k = (seed = (seed * 16807) % 2147483647) % 50000;
     tree.set(k, i);
     ref.set(k, i);
   }
   const getsOk = [...ref].every(([k, v]) => tree.get(k) === v) && tree.get(-1) === undefined;
   const expected = [...ref].filter(([k]) => k >= 1000 && k <= 1500).sort((a, b) => a[0] - b[0]);
   const rangeOk = JSON.stringify(tree.range(1000, 1500)) === JSON.stringify(expected);
   let leafCount = 0;
   let total = 0;
   let leaf = tree.root;
   while (!leaf.leaf) leaf = leaf.children[0];
   for (; leaf; leaf = leaf.next) {
     leafCount++;
     total += leaf.keys.length;
   }
   console.log(getsOk, rangeOk, total === ref.size, tree.height, leafCount > 1000);
   ```

   Перевірка:

   ```text
   ▶ true true true 4 true
   ```

48. Один з розв'язків:

   ```js
   function bulkLoad(keys, t) {
     const tree = new BTree(t);
     if (!keys.length) return tree;
     const even = (total, parts) => Array.from({ length: parts }, (_, i) => Math.floor(total / parts) + (i < total % parts ? 1 : 0));
     const leafCount = Math.ceil((keys.length + 1) / (2 * t));
     let nodes = [];
     let seps = [];
     let pos = 0;
     even(keys.length - leafCount + 1, leafCount).forEach((size, i) => {
       nodes.push({ keys: keys.slice(pos, pos + size), children: [] });
       pos += size;
       if (i < leafCount - 1) seps.push(keys[pos++]);
     });
     while (nodes.length > 1) {
       const parentCount = Math.ceil(nodes.length / (2 * t));
       const next = [];
       const nextSeps = [];
       let c = 0;
       even(nodes.length, parentCount).forEach((size, i) => {
         next.push({ keys: seps.slice(c, c + size - 1), children: nodes.slice(c, c + size) });
         c += size;
         if (i < parentCount - 1) nextSeps.push(seps[c - 1]);
       });
       nodes = next;
       seps = nextSeps;
     }
     tree.root = nodes[0];
     return tree;
   }

   const keys = range(10000, 0);
   const loaded = bulkLoad(keys, 4);
   const inserted = bt(keys, 4);
   const small = bulkLoad(range(20, 1), 2);
   console.log(loaded.validate(), JSON.stringify([...loaded]) === JSON.stringify(keys), loaded.nodeCount, inserted.nodeCount, loaded.height, inserted.height, small.validate(), small.show());
   ```

   Перевірка:

   ```text
   ▶ ok true 1432 3331 4 6 ok [
   ▶   '[12]',
   ▶   '[4 8] [15 18]',
   ▶   '[1 2 3] [5 6 7] [9 10 11] [13 14] [16 17] [19 20]'
   ▶ ]
   ```

49. Один з розв'язків:

   ```js
   class BTreeMap {
     #root = { keys: [], values: [], children: [] };
     #size = 0;

     constructor(t = 6) {
       this.t = t;
     }

     static #lb(keys, k) {
       let lo = 0;
       let hi = keys.length;
       while (lo < hi) {
         const m = (lo + hi) >> 1;
         if (keys[m] < k) lo = m + 1;
         else hi = m;
       }
       return lo;
     }

     #split(x, i) {
       const t = this.t;
       const y = x.children[i];
       const z = { keys: y.keys.splice(t), values: y.values.splice(t), children: y.children.length ? y.children.splice(t) : [] };
       x.keys.splice(i, 0, y.keys.pop());
       x.values.splice(i, 0, y.values.pop());
       x.children.splice(i + 1, 0, z);
     }

     #find(k) {
       let n = this.#root;
       for (;;) {
         const i = BTreeMap.#lb(n.keys, k);
         if (n.keys[i] === k) return [n, i];
         if (!n.children.length) return null;
         n = n.children[i];
       }
     }

     get(k) {
       const f = this.#find(k);
       return f ? f[0].values[f[1]] : undefined;
     }

     has(k) {
       return this.#find(k) !== null;
     }

     set(k, v) {
       const f = this.#find(k);
       if (f) {
         f[0].values[f[1]] = v;
         return this;
       }
       const full = 2 * this.t - 1;
       if (this.#root.keys.length === full) {
         this.#root = { keys: [], values: [], children: [this.#root] };
         this.#split(this.#root, 0);
       }
       let x = this.#root;
       while (x.children.length) {
         let i = BTreeMap.#lb(x.keys, k);
         if (x.children[i].keys.length === full) {
           this.#split(x, i);
           if (k > x.keys[i]) i++;
         }
         x = x.children[i];
       }
       const i = BTreeMap.#lb(x.keys, k);
       x.keys.splice(i, 0, k);
       x.values.splice(i, 0, v);
       this.#size++;
       return this;
     }

     get size() {
       return this.#size;
     }

     floorKey(k) {
       let n = this.#root;
       let best;
       for (;;) {
         const i = BTreeMap.#lb(n.keys, k);
         if (n.keys[i] === k) return k;
         if (i > 0) best = n.keys[i - 1];
         if (!n.children.length) return best;
         n = n.children[i];
       }
     }

     *[Symbol.iterator]() {
       function* walk(n) {
         for (let i = 0; i < n.keys.length; i++) {
           if (n.children.length) yield* walk(n.children[i]);
           yield [n.keys[i], n.values[i]];
         }
         if (n.children.length) yield* walk(n.children.at(-1));
       }
       yield* walk(this.#root);
     }
   }

   let seed = 2718;
   const m = new BTreeMap(6);
   const ref = new Map();
   for (let i = 0; i < 8000; i++) {
     const k = (seed = (seed * 16807) % 2147483647) % 30000;
     m.set(k, i);
     ref.set(k, i);
   }
   const sorted = [...ref].sort((a, b) => a[0] - b[0]);
   const keysOnly = sorted.map(([k]) => k);
   const floorOk = [0, 15000, 29999, -5].every((q) => m.floorKey(q) === keysOnly.filter((k) => k <= q).at(-1));
   console.log(JSON.stringify([...m]) === JSON.stringify(sorted), m.size === ref.size, m.get(keysOnly[10]) === ref.get(keysOnly[10]), m.has(-1), floorOk);
   ```

   Перевірка:

   ```text
   ▶ true true true false true
   ```

50. Один з розв'язків:

   ```js
   function diskReads(t, capacity, keys, queries) {
     const tree = bt(keys, t);
     const ids = new Map();
     let nextId = 0;
     const idOf = (node) => {
       if (!ids.has(node)) ids.set(node, nextId++);
       return ids.get(node);
     };
     const cache = new Map();
     let reads = 0;
     const touch = (id) => {
       if (cache.has(id)) {
         cache.delete(id);
         cache.set(id, true);
         return;
       }
       reads++;
       cache.set(id, true);
       if (cache.size > capacity) cache.delete(cache.keys().next().value);
     };
     for (const q of queries) {
       let n = tree.root;
       for (;;) {
         touch(idOf(n));
         let i = 0;
         while (i < n.keys.length && n.keys[i] < q) i++;
         if (n.keys[i] === q || !n.children.length) break;
         n = n.children[i];
       }
     }
     return { height: tree.height, avg: Number((reads / queries.length).toFixed(2)) };
   }

   const keys = range(100000, 0);
   let seed = 9;
   const queries = Array.from({ length: 2000 }, () => (seed = (seed * 16807) % 2147483647) % 100000);
   const results = [2, 16, 128].map((t) => [t, diskReads(t, 64, keys, queries)]);
   console.log(results.map(([t, r]) => `t=${t} h=${r.height} reads=${r.avg}`), results[2][1].avg < results[0][1].avg);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   't=2 h=15 reads=11.97',
   ▶   't=16 h=3 reads=2.22',
   ▶   't=128 h=2 reads=0.93'
   ▶ ] true
   ```

51. `▶ 64,000,000`

   Приблизно (дітей у вузлі на одного більше). Верхні два рівні — 401 сторінка — завжди в пам'яті, тож пошук коштує одне читання диска.

52. `▶ 0.69`

   Одразу після розщеплення сторінка заповнена наполовину, перед ним — цілком. Середнє за час життя виходить `ln 2 ≈ 0,69`.

53. `(status, created)`: рівність першою, діапазон другою. Рядки вийдуть уже впорядкованими, сортувати не треба.

54. Як упорядкований — ні: `b` упорядковане лише всередині кожного `a`. Якщо різних `a` мало, деякі бази «перестрибують» між ними (skip scan).

55. `▶ kay b`

   Внутрішні вузли не мусять містити справжніх ключів. Коротші роздільники — більше гілок — нижче дерево.

56. Письменник ніколи не змінює сторінок, які бачить читач: він створює нові. Спільного змінюваного місця лише одне — номер кореня.

57. `▶ { offset: 100010, keyset: 10 }`

   `OFFSET` мусить пройти й викинути сто тисяч записів. Умова за останнім баченим ключем одразу спускається деревом у потрібне місце.
