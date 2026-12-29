# AVL-дерево — самобалансоване дерево пошуку

**AVL-дерево** (Адельсон-Вельський і Ландіс, 1962) — перше самобалансоване двійкове дерево пошуку. Воно підтримує простий інваріант: **для кожного вузла висоти лівого й правого піддерев відрізняються не більше ніж на 1**. Після кожної вставки чи видалення дерево перевіряє цей інваріант на шляху від зміненого місця до кореня і, якщо десь він порушився, відновлює його **обертаннями** — локальними перестановками трьох вузлів, що зберігають порядок ключів. Результат — висота не більша за `1.44 · log₂ n`, а отже пошук, вставка й видалення гарантовано O(log n), навіть якщо ключі надходять відсортованими. Звичайні BST, обходи й видалення розібрано в [BinaryTree.md](BinaryTree.md); альтернативне балансування — у [BinaryTree-RedBlack.md](BinaryTree-RedBlack.md).

Пов'язані нотатки: [BinaryTree.md](BinaryTree.md), [BinaryTree-RedBlack.md](BinaryTree-RedBlack.md), [B-Tree.md](../B-Tree/B-Tree.md), [SkipList.md](../SkipList/SkipList.md), [tree-traversals.md](../../../../../algorithms/trees/tree-traversals.md).

## 1. Висота і баланс-фактор

Кожен вузол зберігає **висоту** свого піддерева (лист — 1, порожнє піддерево — 0; у цій нотатці висота рахується у вузлах, а не в ребрах — так зручніше в коді). **Баланс-фактор** вузла:

```text
bf(n) = height(n.left) − height(n.right)
```

AVL-інваріант: `bf ∈ {−1, 0, +1}` для кожного вузла. Значення `+2` означає «лівий бік надто високий», `−2` — «правий». Інших значень після однієї вставки чи видалення не буває, бо висота піддерева змінюється не більше ніж на 1.

```js
const h = (n) => (n ? n.h : 0);
const make = (key, left = null, right = null) => ({ key, left, right, h: 1 + Math.max(h(left), h(right)) });
const bf = (n) => h(n.left) - h(n.right);
const leaf = (k) => make(k);
const balanced = make(5, make(3, leaf(1)), leaf(8));
const unbalanced = make(5, make(3, make(2, leaf(1))), leaf(8));
console.log(balanced.h, bf(balanced), unbalanced.h, bf(unbalanced), bf(unbalanced.left));
```

```text
▶ 3 1 4 2 2
```

## 2. Чому висота O(log n)

Нехай `N(h)` — найменша кількість вузлів AVL-дерева висоти h. Найрозрідженіше дерево висоти h має корінь, одне піддерево висоти h − 1 і друге висоти h − 2 (менше не дозволяє інваріант):

```text
N(h) = 1 + N(h − 1) + N(h − 2),   N(1) = 1, N(2) = 2
```

Це майже числа Фібоначчі: `N(h) = F(h + 2) − 1`, а вони ростуть як `φ^h`, де φ ≈ 1.618. Отже `h ≤ log_φ(n) ≈ 1.44 · log₂ n`. Такі найрозрідженіші дерева називають **деревами Фібоначчі**.

```js
const minNodes = [0, 1, 2];
for (let hh = 3; hh <= 20; hh++) minNodes[hh] = 1 + minNodes[hh - 1] + minNodes[hh - 2];
const maxHeightFor = (n) => minNodes.findLastIndex((m) => m <= n);
console.log(minNodes.slice(1, 11), maxHeightFor(1000), (1.44 * Math.log2(1000)).toFixed(1), Math.ceil(Math.log2(1001)));
```

```text
▶ [
▶    1,  2,  4,  7,  12,
▶   20, 33, 54, 88, 143
▶ ] 14 14.4 10
```

Для мільйона ключів висота AVL-дерева не перевищить 28, тоді як для звичайного BST з відсортованою вставкою вона дорівнює мільйону.

## 3. Обертання

Обертання — перестановка посилань між вузлом і його дитиною, що змінює висоти піддерев, але **зберігає порядок ключів** (симетричний обхід не змінюється).

```text
правий поворот навколо y                 лівий поворот навколо x

        y                x                    x                  y
       / \              / \                  / \                / \
      x   C    ──▶     A   y                A   y     ──▶      x   C
     / \                  / \                  / \            / \
    A   B                B   C                B   C          A   B
```

Порядок `A < x < B < y < C` зберігається: піддерево B просто «переїжджає» до іншого батька.

```js
const h = (n) => (n ? n.h : 0);
const update = (n) => {
  n.h = 1 + Math.max(h(n.left), h(n.right));
  return n;
};
const rotateRight = (y) => {
  const x = y.left;
  y.left = x.right;
  x.right = y;
  update(y);
  return update(x);
};
const rotateLeft = (x) => {
  const y = x.right;
  x.right = y.left;
  y.left = x;
  update(x);
  return update(y);
};
```

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const keys = (n) => (n ? [...keys(n.left), n.key, ...keys(n.right)] : []);
const y = update({ key: "y", left: update({ key: "x", left: leaf("A"), right: leaf("B"), h: 0 }), right: leaf("C"), h: 0 });
const before = keys(y);
const x = rotateRight(y);
console.log(before.join(""), keys(x).join(""), x.key, x.right.key, x.right.left.key, x.h, x.right.h);
```

```text
▶ AxByC AxByC x y B 3 2
```

### Чотири випадки дисбалансу

Після вставки вузол `z` з баланс-фактором ±2 визначає випадок за тим, куди пішла вставка:

| Випадок | Ознака | Виправлення |
|---|---|---|
| LL (ліво-ліво) | `bf(z) = +2`, `bf(z.left) ≥ 0` | правий поворот навколо z |
| RR (право-право) | `bf(z) = −2`, `bf(z.right) ≤ 0` | лівий поворот навколо z |
| LR (ліво-право) | `bf(z) = +2`, `bf(z.left) < 0` | лівий поворот навколо z.left, потім правий навколо z |
| RL (право-ліво) | `bf(z) = −2`, `bf(z.right) > 0` | правий поворот навколо z.right, потім лівий навколо z |

```text
LR: вставка в праве піддерево лівого сина

      z                 z                  y
     /                 /                 /   \
    x       ──▶       y        ──▶      x     z
     \               /
      y             x
```

Одинарний поворот у випадку LR не допомагає — він лише переносить дисбаланс на інший бік. Тому спочатку «випрямляють» зламаний шлях поворотом сина, перетворюючи LR на LL.

```js
const bf = (n) => h(n.left) - h(n.right);
const rebalance = (n) => {
  update(n);
  const b = bf(n);
  if (b > 1) {
    if (bf(n.left) < 0) n.left = rotateLeft(n.left);
    return rotateRight(n);
  }
  if (b < -1) {
    if (bf(n.right) > 0) n.right = rotateRight(n.right);
    return rotateLeft(n);
  }
  return n;
};
```

## 4. Вставка

Звичайна вставка в BST, а на зворотному шляху рекурсії — `rebalance` для кожного предка. Після вставки достатньо **одного** (одинарного або подвійного) обертання: воно повертає піддереву висоту, яку воно мало до вставки, тож вище дисбалансу вже немає.

```js
const insert = (n, key, stats) => {
  if (!n) return { key, left: null, right: null, h: 1 };
  if (key < n.key) n.left = insert(n.left, key, stats);
  else if (key > n.key) n.right = insert(n.right, key, stats);
  else return n;
  const before = n;
  const res = rebalance(n);
  if (stats && res !== before) stats.rotations++;
  return res;
};
const inorderKeys = (n, out = []) => {
  if (n) {
    inorderKeys(n.left, out);
    out.push(n.key);
    inorderKeys(n.right, out);
  }
  return out;
};
const levels = (root) => {
  const out = [];
  let level = root ? [root] : [];
  while (level.length) {
    out.push(level.map((n) => n.key));
    level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
  }
  return out;
};
```

```js
let root = null;
const stats = { rotations: 0 };
for (const k of [10, 20, 30, 40, 50, 25]) root = insert(root, k, stats);
console.log(levels(root), root.h, stats.rotations, inorderKeys(root));
```

```text
▶ [ [ 30 ], [ 20, 40 ], [ 10, 25, 50 ] ] 3 3 [ 10, 20, 25, 30, 40, 50 ]
```

Покроково: `10, 20, 30` — випадок RR у вузлі 10, лівий поворот → корінь 20. `40, 50` — RR у вузлі 30 → піддерево з коренем 40. `25` — RL у корені 20 (вставка в ліве піддерево правого сина 40): правий поворот навколо 40, потім лівий навколо 20 → корінь 30.

```js
let sorted = null;
const s = { rotations: 0 };
for (let i = 1; i <= 1023; i++) sorted = insert(sorted, i, s);
console.log(sorted.h, sorted.key, s.rotations);
```

```text
▶ 10 512 1013
```

1023 відсортовані ключі — ідеальне дерево висоти 10, хоча звичайний BST мав би висоту 1023.

## 5. Видалення

Видалення як у BST (лист, одна дитина, дві дитини — заміна наступником), а потім `rebalance` на всьому шляху вгору. На відміну від вставки, обертання може **зменшити** висоту піддерева, і тоді дисбаланс з'являється вище — тому після видалення буває до O(log n) обертань. У випадку видалення можливий `bf(n.left) = 0` при `bf(n) = +2` — це LL-випадок (одинарний поворот), і умова `bf(n.left) < 0` для LR це враховує.

```js
const remove = (n, key) => {
  if (!n) return null;
  if (key < n.key) n.left = remove(n.left, key);
  else if (key > n.key) n.right = remove(n.right, key);
  else {
    if (!n.left || !n.right) return n.left ?? n.right;
    let s = n.right;
    while (s.left) s = s.left;
    n.key = s.key;
    n.right = remove(n.right, s.key);
  }
  return rebalance(n);
};
const isAVL = (n) => {
  if (!n) return { ok: true, h: 0 };
  const l = isAVL(n.left);
  const r = isAVL(n.right);
  const ok = l.ok && r.ok && Math.abs(l.h - r.h) <= 1 && n.h === 1 + Math.max(l.h, r.h) && (!n.left || n.left.key < n.key) && (!n.right || n.right.key > n.key);
  return { ok, h: 1 + Math.max(l.h, r.h) };
};
```

```js
let root = null;
for (const k of [50, 30, 70, 20, 40, 60, 80, 10]) root = insert(root, k);
root = remove(root, 60);
root = remove(root, 70);
console.log(levels(root), isAVL(root).ok);
root = remove(root, 80);
console.log(levels(root), isAVL(root).ok, inorderKeys(root));
```

```text
▶ [ [ 30 ], [ 20, 50 ], [ 10, 40, 80 ] ] true
▶ [ [ 30 ], [ 20, 50 ], [ 10, 40 ] ] true [ 10, 20, 30, 40, 50 ]
```

## 6. Складність і порівняння

| | AVL | Червоно-чорне | Простий BST |
|---|---|---|---|
| висота | ≤ 1.44 log n | ≤ 2 log n | до n |
| пошук | O(log n), найшвидший | O(log n) | O(n) у найгіршому |
| вставка | O(log n), ≤ 2 обертання | O(log n), ≤ 2 обертання | O(n) |
| видалення | O(log n), до O(log n) обертань | O(log n), ≤ 3 обертання | O(n) |
| додаткова пам'ять на вузол | висота (або bf, 2 біти) | колір (1 біт) | — |

AVL суворіше збалансоване, тому **пошук** у ньому трохи швидший; червоно-чорне дерево робить менше обертань при змінах, тому його частіше обирають для структур з інтенсивними вставками й видаленнями (`std::map`, Java `TreeMap`, ядро Linux). AVL популярне там, де читань значно більше, ніж записів: словники, таблиці маршрутизації, індекси в пам'яті.

## 7. Доповнення вузлів

AVL-дерево легко **доповнювати** (augment) полями, що обчислюються з дітей, — так само, як висота: розмір піддерева (k-й елемент і ранг за O(log n)), сума чи мінімум значень (діапазонні агрегати), максимальний кінець інтервалу (дерево інтервалів). Головне правило: поле перераховується в `update`, а `update` викликається для кожного вузла, у якого змінилися діти, — і в обертаннях теж.

```js
const sz = (n) => (n ? n.size : 0);
const upd = (n) => {
  n.h = 1 + Math.max(h(n.left), h(n.right));
  n.size = 1 + sz(n.left) + sz(n.right);
  return n;
};
const rotR = (y) => {
  const x = y.left;
  y.left = x.right;
  x.right = y;
  upd(y);
  return upd(x);
};
const rotL = (x) => {
  const y = x.right;
  x.right = y.left;
  y.left = x;
  upd(x);
  return upd(y);
};
const bal = (n) => {
  upd(n);
  const b = h(n.left) - h(n.right);
  if (b > 1) {
    if (h(n.left.left) < h(n.left.right)) n.left = rotL(n.left);
    return rotR(n);
  }
  if (b < -1) {
    if (h(n.right.right) < h(n.right.left)) n.right = rotR(n.right);
    return rotL(n);
  }
  return n;
};
const ins = (n, k) => (!n ? { key: k, left: null, right: null, h: 1, size: 1 } : (k < n.key ? (n.left = ins(n.left, k)) : (n.right = ins(n.right, k)), bal(n)));
const select = (n, i) => (i < sz(n.left) ? select(n.left, i) : i === sz(n.left) ? n.key : select(n.right, i - sz(n.left) - 1));
let t = null;
for (const k of [42, 7, 19, 88, 3, 56, 21]) t = ins(t, k);
console.log(t.size, [0, 1, 2, 3, 6].map((i) => select(t, i)));
```

```text
▶ 7 [ 3, 7, 19, 21, 88 ]
```

## 8. Скільки обертань насправді

Після вставки обертають **щонайбільше один вузол** (одинарне чи подвійне обертання), і далі вгору йти не треба: піддерево повернулося до попередньої висоти. Після видалення обертання може знизити висоту — і хвиля йде далі. Виміряймо:

```js
const height = (n) => (n ? n.height : 0);
let rotations = 0;
const make = (key, left, right) => ({ key, left, right, height: 1 + Math.max(height(left), height(right)) });
const rotateRight = (n) => (rotations++, make(n.left.key, n.left.left, make(n.key, n.left.right, n.right)));
const rotateLeft = (n) => (rotations++, make(n.right.key, make(n.key, n.left, n.right.left), n.right.right));
const balance = (n) => {
  const tilt = height(n.left) - height(n.right);
  if (tilt > 1) return rotateRight(height(n.left.left) >= height(n.left.right) ? n : make(n.key, rotateLeft(n.left), n.right));
  if (tilt < -1) return rotateLeft(height(n.right.right) >= height(n.right.left) ? n : make(n.key, n.left, rotateRight(n.right)));
  return n;
};
const insert = (n, key) => {
  if (!n) return make(key, null, null);
  if (key === n.key) return n;
  return balance(key < n.key ? make(n.key, insert(n.left, key), n.right) : make(n.key, n.left, insert(n.right, key)));
};
const least = (n) => (n.left ? least(n.left) : n.key);
const remove = (n, key) => {
  if (!n) return null;
  if (key < n.key) return balance(make(n.key, remove(n.left, key), n.right));
  if (key > n.key) return balance(make(n.key, n.left, remove(n.right, key)));
  if (!n.left || !n.right) return n.left ?? n.right;
  const next = least(n.right);
  return balance(make(next, n.left, remove(n.right, next)));
};
let seed = 6;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const N = 20_000;
let root = null;
let worst = 0;
for (let i = 0; i < N; i++) {
  const before = rotations;
  root = insert(root, random(1e9));
  worst = Math.max(worst, rotations - before);
}
console.log("insert: average", (rotations / N).toFixed(2), "worst", worst, "| height", root.height);

const fibonacci = (h, base = 0) => {
  if (h <= 0) return null;
  const size = (k) => (k <= 0 ? 0 : 1 + size(k - 1) + size(k - 2));
  const key = base + size(h - 1);
  return make(key, fibonacci(h - 1, base), fibonacci(h - 2, key + 1));
};
const sparse = fibonacci(12);
const rightmost = (n) => (n.right ? rightmost(n.right) : n.key);
rotations = 0;
const smaller = remove(sparse, rightmost(sparse));
console.log("delete from the sparsest tree:", rotations, "rotations, height", sparse.height, "->", smaller.height);
```

```text
▶ insert: average 0.70 worst 2 | height 17
▶ delete from the sparsest tree: 5 rotations, height 12 -> 11
```

Найрідше дерево — «дерево Фібоначчі»: кожен вузол уже нахилений на межі дозволеного. Одне видалення з короткого боку пускає хвилю обертань до самого кореня.

## 9. Дерево інтервалів: хто перетинається з моїм часом

Є тисячі бронювань, треба знайти всі, що перетинають `[a, b]`. Дерево за **початком** відповідає лише наполовину. Допишемо у вузол **найпізніший кінець** у всьому піддереві — і зможемо відкидати цілі гілки:

```js
const height = (n) => (n ? n.height : 0);
const latest = (n) => (n ? n.latest : -Infinity);
const make = (item, left, right) => ({ item, left, right, height: 1 + Math.max(height(left), height(right)), latest: Math.max(item.end, latest(left), latest(right)) });
const rotateRight = (n) => make(n.left.item, n.left.left, make(n.item, n.left.right, n.right));
const rotateLeft = (n) => make(n.right.item, make(n.item, n.left, n.right.left), n.right.right);
const balance = (n) => {
  const tilt = height(n.left) - height(n.right);
  if (tilt > 1) return rotateRight(height(n.left.left) >= height(n.left.right) ? n : make(n.item, rotateLeft(n.left), n.right));
  if (tilt < -1) return rotateLeft(height(n.right.right) >= height(n.right.left) ? n : make(n.item, n.left, rotateRight(n.right)));
  return n;
};
const insert = (n, item) => {
  if (!n) return make(item, null, null);
  return balance(item.start < n.item.start ? make(n.item, insert(n.left, item), n.right) : make(n.item, n.left, insert(n.right, item)));
};
let visited = 0;
const overlapping = function* (n, start, end) {
  if (!n || n.latest <= start) return;
  visited++;
  yield* overlapping(n.left, start, end);
  if (n.item.start < end && start < n.item.end) yield n.item;
  if (n.item.start < end) yield* overlapping(n.right, start, end);
};
let root = null;
for (const [name, start, end] of [["yoga", 7, 8], ["standup", 9, 10], ["review", 9, 12], ["lunch", 13, 14], ["demo", 15, 16]]) root = insert(root, { name, start, end });
console.log([...overlapping(root, 9.5, 13)].map((x) => x.name));

let seed = 3;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const items = Array.from({ length: 5000 }, () => {
  const start = random(1_000_000);
  return { start, end: start + 1 + random(200) };
});
const big = items.reduce(insert, null);
visited = 0;
const found = [...overlapping(big, 500_000, 500_500)];
console.log(found.length === items.filter((x) => x.start < 500_500 && 500_000 < x.end).length, "visited below 60 of 5000:", visited < 60);
```

```text
▶ [ 'standup', 'review' ]
▶ true visited below 60 of 5000: true
```

Дві відсічки: «у цьому піддереві все закінчилося раніше» (`latest`) і «праворуч усе почнеться пізніше» (`start`). Порожніх відвідин — O(log n), решта — знайдені.

**Загальне правило доповнення:** поле можна додати, якщо воно обчислюється з **самого вузла й двох дітей**. Тоді обертання оновлює його саме — тут це робить `make`.

## 10. Склеїти й розрізати

Дерева можна з'єднувати цілими. `join(ліве, ключ, праве)` спускається вищим деревом, доки висоти не зрівняються, і вставляє там:

```js
const height = (n) => (n ? n.height : 0);
const make = (key, left, right) => ({ key, left, right, height: 1 + Math.max(height(left), height(right)) });
const rotateRight = (n) => make(n.left.key, n.left.left, make(n.key, n.left.right, n.right));
const rotateLeft = (n) => make(n.right.key, make(n.key, n.left, n.right.left), n.right.right);
const balance = (n) => {
  const tilt = height(n.left) - height(n.right);
  if (tilt > 1) return rotateRight(height(n.left.left) >= height(n.left.right) ? n : make(n.key, rotateLeft(n.left), n.right));
  if (tilt < -1) return rotateLeft(height(n.right.right) >= height(n.right.left) ? n : make(n.key, n.left, rotateRight(n.right)));
  return n;
};
const join = (left, key, right) => {
  if (height(left) > height(right) + 1) return balance(make(left.key, left.left, join(left.right, key, right)));
  if (height(right) > height(left) + 1) return balance(make(right.key, join(left, key, right.left), right.right));
  return make(key, left, right);
};
const split = (n, key) => {
  if (!n) return [null, false, null];
  if (key === n.key) return [n.left, true, n.right];
  if (key < n.key) {
    const [a, found, b] = split(n.left, key);
    return [a, found, join(b, n.key, n.right)];
  }
  const [a, found, b] = split(n.right, key);
  return [join(n.left, n.key, a), found, b];
};
const union = (a, b) => {
  if (!a || !b) return a ?? b;
  const [left, , right] = split(b, a.key);
  return join(union(a.left, left), a.key, union(a.right, right));
};
const insert = (root, key) => {
  const [left, , right] = split(root, key);
  return join(left, key, right);
};
const keys = (n) => (n ? [...keys(n.left), n.key, ...keys(n.right)] : []);
const valid = (n) => !n || (Math.abs(height(n.left) - height(n.right)) <= 1 && valid(n.left) && valid(n.right));
const from = (list) => list.reduce(insert, null);

const odd = from([1, 3, 5, 7, 9]);
const small = from([1, 2, 3, 4]);
console.log(keys(union(odd, small)).join(" "));
const wide = from(Array.from({ length: 1000 }, (_, i) => i * 3));
const both = union(wide, from(Array.from({ length: 1000 }, (_, i) => i * 5)));
console.log(valid(both), keys(both).length, both.height);
const [low, exact, high] = split(both, 1500);
console.log(keys(low).at(-1), exact, keys(high)[0], valid(low) && valid(high));
```

```text
▶ 1 2 3 4 5 7 9
▶ true 1800 12
▶ 1497 true 1503 true
```

Вставка, видалення, об'єднання, перетин, видалення діапазону — усе через `split` і `join`. Об'єднання множин розміром `m` і `n` (де `m ≤ n`) коштує O(m·log(n/m + 1)) — краще і за поелементну вставку, і за повне злиття. До того ж дві гілки `union` незалежні: їх можна рахувати паралельно.

## Кілька способів зрозуміти

**1. Як «майже ідеальна» форма.** Ідеально збалансоване дерево після кожної вставки довелося б перебудовувати повністю. AVL дозволяє невеликий перекіс — різницю висот 1 — і саме ця свобода робить відновлення локальним і дешевим, а висоту лишає логарифмічною.

**2. Як перестановка трьох вузлів.** Будь-яке AVL-виправлення можна описати як «взяти три вузли на зламаному шляху (z, його сина і онука), упорядкувати їх і поставити середній у корінь, менший — ліворуч, більший — праворуч», підвісивши чотири піддерева в порядку. Це так звана реструктуризація «трійки» (trinode restructuring), і чотири випадки LL, RR, LR, RL — лише різні способи її досягти.

**3. Як дерево Фібоначчі.** Найгірше AVL-дерево — дерево Фібоначчі, у якого кожен вузол має піддерева висот h − 1 і h − 2. Кількість вузлів у ньому росте як числа Фібоначчі, тобто експоненційно від висоти, а значить висота логарифмічна від кількості вузлів.

**4. Як рекурсія з «післяобробкою».** Вставка й видалення — звичайна рекурсія BST, а балансування — те, що робиться на виході з кожного рекурсивного виклику: оновити висоту, перевірити баланс, за потреби повернути. Корінь піддерева може змінитися, тому кожен виклик повертає новий корінь, а батько перепризначає `n.left = ...` чи `n.right = ...`.

### Ключовий приклад: перше вільне місце після заданого — трьома способами

Зайняті місця 1–8 із пропусками; знайти найменше вільне, не менше за `x`.

```js
const taken = [1, 2, 3, 5, 6, 8];

const inSet = new Set(taken);
const withSet = (x) => {
  while (inSet.has(x)) x++;
  return x;
};

const withArray = (x) => {
  const from = taken.findIndex((seat) => seat >= x);
  if (from === -1) return x;
  let low = from;
  let high = taken.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (taken[middle] - (middle - from) === x) low = middle + 1;
    else high = middle;
  }
  return x + (low - from);
};

const build = (low, high) => {
  if (low >= high) return null;
  const middle = (low + high) >> 1;
  const left = build(low, middle);
  const right = build(middle + 1, high);
  return { key: taken[middle], left, right, size: 1 + (left?.size ?? 0) + (right?.size ?? 0) };
};
const root = build(0, taken.length);
const rank = (n, x) => (!n ? 0 : x <= n.key ? rank(n.left, x) : 1 + (n.left?.size ?? 0) + rank(n.right, x));
const withTree = (x) => {
  const before = rank(root, x);
  let answer = x;
  for (let n = root, skipped = 0; n; ) {
    const index = skipped + (n.left?.size ?? 0);
    if (index >= before && n.key - (index - before) === x) {
      answer = n.key + 1;
      skipped = index + 1;
      n = n.right;
    } else if (index < before) {
      skipped = index + 1;
      n = n.right;
    } else n = n.left;
  }
  return answer;
};
for (const find of [withSet, withArray, withTree]) console.log(find.name.padEnd(9), [1, 4, 5, 8, 20].map(find).join(" "));
```

```text
▶ withSet   4 4 7 9 20
▶ withArray 4 4 7 9 20
▶ withTree  4 4 7 9 20
```

- **Множина** ✓ — перше, що варто написати. Погано, лише коли зайнятих поспіль дуже багато.
- **Впорядкований масив** ✓ — O(log n) на пошук, але бронювання коштує O(n) зсувів.
- **Дерево з розмірами** ✓ — O(log n) і на пошук, і на зміну.

**Урок:** `ключ − номер` не змінюється, доки числа йдуть поспіль. Такі **монотонні підказки** і роблять двійковий пошук можливим там, де, здавалося б, треба перебирати.

### Передбачте

1. Вставили у AVL ключі 1, 2, 3. Хто корінь? 2. Чи може AVL-дерево з 4 вузлів мати висоту 4? 3. Після вставки висота дерева зросла. Чи було обертання?

*Міркування:* 1 — `2`. 2 — ні: для висоти 4 треба щонайменше 7. 3 — ні: обертання після вставки повертає висоту піддерева до попередньої.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| оновити висоту батька до висоти дитини в обертанні | неправильні висоти, хибні обертання | спочатку старий корінь (тепер дитина), потім новий корінь |
| не присвоїти результат обертання батьківському посиланню | піддерево «губиться» | `n.left = rotate(...)`, функції повертають новий корінь |
| одинарний поворот у випадку LR/RL | дисбаланс переходить на інший бік | подвійний поворот |
| умова LR як `bf(n.left) <= 0` | при видаленні з `bf = 0` зайвий подвійний поворот ламає баланс | `bf(n.left) < 0` для LR, інакше LL |
| зупинити балансування після першого обертання при видаленні | дисбаланс вище по шляху | `rebalance` для кожного предка |
| висота `null` як −1 в одному місці й 0 в іншому | зсунуті баланс-фактори | одна конвенція |
| забути оновити доповнені поля в обертаннях | неправильні розміри, суми, ранги | перераховувати все в `update` |
| рахувати висоту рекурсивно при кожній перевірці | O(n) на операцію | зберігати висоту у вузлі |

## Шпаргалка

```js
h(null) = 0; update(n): n.h = 1 + max(h(l), h(r)); bf = h(l) − h(r) ∈ {−1, 0, 1}
rotateRight(y): x = y.left; y.left = x.right; x.right = y; update(y); update(x); return x
rotateLeft(x):  y = x.right; x.right = y.left; y.left = x; update(x); update(y); return y
bf > 1:  if (bf(l) < 0) n.left = rotateLeft(l);  return rotateRight(n)
bf < −1: if (bf(r) > 0) n.right = rotateRight(r); return rotateLeft(n)
insert/remove: рекурсія BST + return rebalance(n) на виході
висота ≤ 1.44 log₂ n; N(h) = 1 + N(h−1) + N(h−2)
вставка: ≤ 1 (подвійне) обертання; видалення: до O(log n) обертань
```

## Задачі для закріплення

У задачах доступні функції з розділів 3–5: `h`, `update`, `bf`, `rotateLeft`, `rotateRight`, `rebalance`, `insert(root, key, stats?)` (рахує в `stats.rotations` кількість обертань), `remove`, `inorderKeys`, `levels` (ключі за рівнями), `isAVL` і `build(keys, stats?)`.

### Рівень 1. Висоти й баланс

**1.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const n = update({ key: 5, left: update({ key: 3, left: leaf(1), right: null, h: 0 }), right: null, h: 0 });
console.log(h(null), n.h, bf(n), bf(n.left), isAVL(n).ok);
```

**2.** Що виведе код?

```js
const t = build([2, 1, 3]);
console.log(t.h, bf(t), levels(t));
const chain = { key: 1, left: null, right: { key: 2, left: null, right: { key: 3, left: null, right: null, h: 1 }, h: 2 }, h: 3 };
console.log(bf(chain), bf(chain.right), isAVL(chain).ok);
```

**3.** Що виведе код?

```js
const N = [0, 1];
for (let i = 2; i <= 12; i++) N[i] = 1 + N[i - 1] + N[i - 2];
const fib = [0, 1];
for (let i = 2; i <= 14; i++) fib[i] = fib[i - 1] + fib[i - 2];
console.log(N.slice(1), N.slice(1).every((v, i) => v === fib[i + 3] - 1));
```

**4.** Що виведе код?

```js
const maxH = (n) => {
  const N = [0, 1];
  while (N.at(-1) <= n) N.push(1 + N.at(-1) + N.at(-2));
  return N.length - 2;
};
console.log([1, 2, 4, 7, 12, 20, 1000, 1_000_000].map(maxH));
```

**5.** Що виведе код?

```js
const fibTree = (height, next = { v: 1 }) => {
  if (height === 0) return null;
  if (height === 1) return { key: next.v++, left: null, right: null, h: 1 };
  const left = fibTree(height - 1, next);
  const key = next.v++;
  const right = fibTree(height - 2, next);
  return update({ key, left, right, h: 0 });
};
const t = fibTree(5);
const count = (n) => (n ? 1 + count(n.left) + count(n.right) : 0);
console.log(count(t), t.h, isAVL(t).ok, bf(t));
```

**6.** Що виведе код?

```js
const t = build([4, 2, 6, 1, 3, 5, 7]);
const factors = [];
const walk = (n) => {
  if (!n) return;
  factors.push(`${n.key}:${bf(n)}`);
  walk(n.left);
  walk(n.right);
};
walk(t);
console.log(factors.join(" "), t.h);
```

**7.** Що виведе код?

```js
const t = build([1, 2, 3, 4]);
const factors = [];
for (const lvl of levels(t)) factors.push(lvl.join(","));
console.log(factors, bf(t), bf(t.right));
```

**8.** Що виведе код?

```js
const heights = [1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16].map((n) => build(Array.from({ length: n }, (_, i) => i)).h);
console.log(heights);
```

### Рівень 2. Обертання

**9.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const y = update({ key: 3, left: update({ key: 2, left: leaf(1), right: null, h: 0 }), right: null, h: 0 });
const r = rotateRight(y);
console.log(levels(r), r.h, r.right.h, inorderKeys(r));
```

**10.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const x = update({ key: "x", left: leaf("a"), right: update({ key: "y", left: leaf("b"), right: leaf("c"), h: 0 }), h: 0 });
const before = inorderKeys(x).join("");
const y = rotateLeft(x);
console.log(before, inorderKeys(y).join(""), y.key, y.left.key, y.left.right.key, levels(y));
```

**11.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const t = update({ key: 30, left: update({ key: 10, left: null, right: leaf(20), h: 0 }), right: null, h: 0 });
const single = rotateRight({ ...t, left: { ...t.left, right: { ...t.left.right } } });
const double = rebalance(t);
console.log(levels(single), bf(single), levels(double), bf(double));
```

**12.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const t = rotateLeft(rotateRight(update({ key: 2, left: leaf(1), right: leaf(3), h: 0 })));
console.log(levels(t), t.h);
```

**13.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const y = update({ key: 5, left: update({ key: 3, left: leaf(1), right: leaf(4), h: 0 }), right: leaf(8), h: 0 });
const buggyRotateRight = (n) => {
  const x = n.left;
  n.left = x.right;
  x.right = n;
  update(x);
  update(n);
  return x;
};
const r = buggyRotateRight(y);
console.log(r.h, isAVL(r).ok, r.right.h);
```

**14.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const parent = update({ key: 10, left: null, right: update({ key: 20, left: null, right: update({ key: 30, left: null, right: leaf(40), h: 0 }), h: 0 }), h: 0 });
rotateLeft(parent.right);
const lost = inorderKeys(parent);
parent.right = rebalance(parent.right);
console.log(lost, inorderKeys(parent));
```

**15.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const z = update({ key: "z", left: update({ key: "x", left: leaf("A"), right: update({ key: "y", left: leaf("B"), right: leaf("C"), h: 0 }), h: 0 }), right: leaf("D"), h: 0 });
const r = rebalance(z);
console.log(inorderKeys(z === r ? z : r).join(""), r.key, r.left.key, r.right.key, r.left.right.key, r.right.left.key);
```

**16.** Що виведе код?

```js
const leaf = (key) => ({ key, left: null, right: null, h: 1 });
const t = update({ key: 1, left: null, right: update({ key: 3, left: leaf(2), right: null, h: 0 }), h: 0 });
console.log(bf(t), bf(t.right), levels(rebalance(t)));
```

### Рівень 3. Вставка

**17.** Що виведе код?

```js
const s = { rotations: 0 };
const t = build([1, 2, 3], s);
console.log(levels(t), s.rotations);
```

**18.** Що виведе код?

```js
const s = { rotations: 0 };
const t = build([3, 1, 2], s);
console.log(levels(t), s.rotations);
```

**19.** Що виведе код?

```js
const t = build([5, 2, 8, 1, 4, 3]);
console.log(levels(t), isAVL(t).ok);
```

**20.** Що виведе код?

```js
const s = { rotations: 0 };
const t = build([1, 2, 3, 4, 5, 6, 7], s);
console.log(levels(t), s.rotations, t.h);
```

**21.** Що виведе код?

```js
const s = { rotations: 0 };
const t = build([7, 6, 5, 4, 3, 2, 1, 8], s);
console.log(levels(t), s.rotations);
```

**22.** Що виведе код?

```js
const t = build([10, 5, 15, 5, 10, 15, 20]);
console.log(inorderKeys(t), t.h);
```

**23.** Що виведе код?

```js
const t = build(["m", "c", "x", "a", "e", "b"]);
console.log(levels(t), isAVL(t).ok);
```

**24.** Що виведе код?

```js
const counts = [];
for (const n of [15, 31, 63, 127, 255]) {
  const s = { rotations: 0 };
  const t = build(Array.from({ length: n }, (_, i) => i), s);
  counts.push([t.h, s.rotations]);
}
console.log(counts);
```

**25.** Що виведе код?

```js
let seed = 5;
const keys = Array.from({ length: 1000 }, () => (seed = (seed * 16807) % 2147483647) % 100000);
const t = build(keys);
const bstHeight = (() => {
  let root = null;
  const ins = (n, k) => (!n ? { key: k, left: null, right: null } : k < n.key ? ((n.left = ins(n.left, k)), n) : k > n.key ? ((n.right = ins(n.right, k)), n) : n);
  for (const k of keys) root = ins(root, k);
  const hh = (n) => (n ? 1 + Math.max(hh(n.left), hh(n.right)) : 0);
  return hh(root);
})();
console.log(t.h <= 14, bstHeight > t.h, isAVL(t).ok);
```

**26.** Що виведе код?

```js
const s = { rotations: 0 };
const t = build([50, 25, 75, 10, 30, 60, 80, 5, 15, 27, 55, 1], s);
console.log(levels(t), s.rotations, isAVL(t).ok);
```

**27.** Що виведе код?

```js
const a = build([3, 1, 2, 5, 4]);
const b = build([1, 2, 3, 4, 5]);
console.log(levels(a), levels(b), JSON.stringify(inorderKeys(a)) === JSON.stringify(inorderKeys(b)));
```

**28.** Що виведе код?

```js
const s1 = { rotations: 0 };
const s2 = { rotations: 0 };
build([4, 2, 6, 1, 3, 5, 7], s1);
build([7, 6, 5, 4, 3, 2, 1], s2);
console.log(s1.rotations, s2.rotations);
```

**29.** Що виведе код?

```js
const t = build([8, 4, 12, 2, 6, 10, 14, 1]);
const path = [];
let n = t;
while (n) {
  path.push(`${n.key}(${bf(n)})`);
  n = n.left;
}
console.log(path.join(" → "));
```

### Рівень 4. Видалення

**30.** Що виведе код?

```js
let t = build([2, 1, 3, 4]);
t = remove(t, 1);
console.log(levels(t), isAVL(t).ok);
```

**31.** Що виведе код?

```js
let t = build([20, 10, 30, 5, 15, 25, 40, 35]);
t = remove(t, 20);
console.log(levels(t), isAVL(t).ok);
```

**32.** Що виведе код?

```js
let t = build([5, 3, 8, 2, 4, 7, 10, 1, 6, 9, 11, 12]);
const before = t.h;
for (const k of [1, 2, 4, 3]) t = remove(t, k);
console.log(before, levels(t), isAVL(t).ok);
```

**33.** Що виведе код?

```js
let t = build([2, 1, 4, 3, 5]);
t = remove(t, 1);
console.log(levels(t), bf(t));
```

**34.** Що виведе код?

```js
let t = build([1, 2, 3, 4, 5, 6, 7]);
for (const k of [4, 4, 100]) t = remove(t, k);
console.log(inorderKeys(t), levels(t), isAVL(t).ok);
```

**35.** Що виведе код?

```js
let t = build(Array.from({ length: 100 }, (_, i) => i));
for (let k = 0; k < 100; k += 2) t = remove(t, k);
const keys = inorderKeys(t);
console.log(keys.length, keys.slice(0, 5), t.h, isAVL(t).ok);
for (let k = 1; k < 100; k += 2) t = remove(t, k);
console.log(t);
```

**36.** Що виведе код?

```js
const fibTree = (height, next = { v: 1 }) => {
  if (height === 0) return null;
  if (height === 1) return { key: next.v++, left: null, right: null, h: 1 };
  const left = fibTree(height - 1, next);
  const key = next.v++;
  const right = fibTree(height - 2, next);
  return update({ key, left, right, h: 0 });
};
let rotations = 0;
const countingRemove = (n, key) => {
  if (!n) return null;
  if (key < n.key) n.left = countingRemove(n.left, key);
  else if (key > n.key) n.right = countingRemove(n.right, key);
  else {
    if (!n.left || !n.right) return n.left ?? n.right;
    let s = n.right;
    while (s.left) s = s.left;
    n.key = s.key;
    n.right = countingRemove(n.right, s.key);
  }
  const r = rebalance(n);
  if (r !== n) rotations++;
  return r;
};
let t = fibTree(6);
const maxKey = inorderKeys(t).at(-1);
t = countingRemove(t, maxKey);
console.log(rotations, isAVL(t).ok, t.h);
```

**37.** Що виведе код?

```js
let t = build([4, 2, 6, 1, 3, 5, 7]);
t = remove(t, 4);
console.log(t.key, levels(t), isAVL(t).ok);
```

**38.** Що виведе код?

```js
let t = build([3, 2, 4, 1]);
t = remove(t, 4);
console.log(levels(t), t.h);
```

**39.** Що виведе код?

```js
let t = build([5, 3, 7, 2, 4, 6, 8, 1]);
const removedOrder = [8, 7, 6];
const shapes = [];
for (const k of removedOrder) {
  t = remove(t, k);
  shapes.push(levels(t).map((l) => l.join(",")).join(" | "));
}
console.log(shapes);
```

**40.** Що виведе код?

```js
let t = build(["k", "d", "p", "b", "f", "n", "s"]);
t = remove(t, "k");
t = remove(t, "a");
console.log(t.key, inorderKeys(t).join(""), isAVL(t).ok);
```

### Рівень 5. Питання

**41.** Чому висота AVL-дерева не перевищує приблизно 1.44 log₂ n?

**42.** Що таке обертання і чому воно не порушує порядок ключів?

**43.** Чому у випадках LR і RL потрібні два обертання?

**44.** Чим відрізняється балансування після вставки і після видалення?

**45.** Коли обирати AVL-дерево, а коли червоно-чорне?

**46.** Як доповнити AVL-дерево, щоб знаходити k-й елемент і ранг за O(log n)?

### Рівень 6. Практика

**47.** Реалізуйте клас `AVLTree` з методами `insert`, `delete`, `has`, `min`, `max`, ітератором (без рекурсії), `size`, `height` і перевіркою інваріантів `validate()`. Перевірте проти `Set` на 5 000 випадкових операцій, викликаючи `validate()` кожні 500 кроків.

**48.** Реалізуйте незмінне (персистентне) AVL-дерево: `insert` не змінює наявні вузли, а копіює лише шлях від кореня (і вузли, що беруть участь в обертаннях), повертаючи новий корінь. Покажіть, що старі версії не змінилися, і порахуйте, скільки вузлів нова версія ділить зі старою.

**49.** Реалізуйте `AVLMultiset` — AVL-дерево з лічильником повторів у вузлі та розміром піддерева (з урахуванням повторів), з методами `add(x)`, `remove(x)` (одне входження), `count(x)`, `rank(x)` (кількість елементів < x), `select(k)` (k-й найменший з 0, з повторами) і `median()`. Перевірте на ковзному вікні медіан проти сортування.

**50.** Порівняйте AVL-дерево з простим BST на 20 000 відсортованих вставок і 20 000 пошуків: виведіть висоти, середню кількість порівнянь на пошук для обох і чи AVL робить у сотні разів менше порівнянь. (Простий BST будуйте ітеративно, щоб не переповнити стек.)

### Рівень 7. Глибше

**51.** Найменша кількість вузлів AVL-дерева висоти від 1 до 8?

```js
const n = [0, 1];
for (let h = 2; h <= 8; h++) n.push(n[h - 1] + n[h - 2] + 1);
console.log(n.slice(1).join(" "));
```

**52.** Чи однаковий набір ключів завжди дає те саме AVL-дерево?

**53.** Чи можна доповнити вузол **медіаною** піддерева?

**54.** Доповніть вузол найменшою різницею між сусідніми ключами.

```js
const leaf = { min: Infinity, max: -Infinity, gap: Infinity };
const make = (k, l = leaf, r = leaf) => ({
  min: Math.min(k, l.min),
  max: Math.max(k, r.max),
  gap: Math.min(l.gap, r.gap, k - l.max, r.min - k),
});
console.log(make(10, make(3, leaf, make(7)), make(12, leaf, make(20))).gap);
```

**55.** Скільки найбільше одночасних зустрічей?

```js
const peak = (list) => {
  let now = 0,
    best = 0;
  for (const [, d] of list
    .flatMap(([a, b]) => [
      [a, 1],
      [b, -1],
    ])
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]))
    best = Math.max(best, (now += d));
  return best;
};
console.log(
  peak([
    [9, 11],
    [10, 12],
    [11, 13],
    [10, 11],
  ]),
);
```

**56.** Чому `join` дешевший за вставку всіх ключів меншого дерева?

**57.** Чи збережеться AVL-властивість, якщо кореню дозволити різницю 2?

### Відповіді

1. `▶ 0 3 2 1 false`

2. Результат:

   ```text
   ▶ 2 0 [ [ 2 ], [ 1, 3 ] ]
   ▶ -2 -1 false
   ```

3. Результат:

   ```text
   ▶ [
   ▶     1,   2,  4,  7,  12,
   ▶    20,  33, 54, 88, 143,
   ▶   232, 376
   ▶ ] true
   ```

4. Результат:

   ```text
   ▶ [
   ▶   1, 2,  3,  4,
   ▶   5, 6, 14, 28
   ▶ ]
   ```

5. `▶ 12 5 true 1`

6. `▶ 4:0 2:0 1:0 3:0 6:0 5:0 7:0 3`

7. `▶ [ '2', '1,3', '4' ] -1 -1`

8. Результат:

   ```text
   ▶ [
   ▶   1, 2, 2, 3, 3,
   ▶   3, 3, 4, 4, 4,
   ▶   5
   ▶ ]
   ```

9. `▶ [ [ 2 ], [ 1, 3 ] ] 2 1 [ 1, 2, 3 ]`

10. `▶ axbyc axbyc y x b [ [ 'y' ], [ 'x', 'c' ], [ 'a', 'b' ] ]`

11. `▶ [ [ 10 ], [ 30 ], [ 20 ] ] -2 [ [ 20 ], [ 10, 30 ] ] 0`

12. `▶ [ [ 2 ], [ 1, 3 ] ] 2`

13. `▶ 4 false 2`

14. `▶ [ 10, 20 ] [ 10, 20 ]`

15. `▶ AxByCzD y x z B C`

16. `▶ -2 1 [ [ 2 ], [ 1, 3 ] ]`

17. `▶ [ [ 2 ], [ 1, 3 ] ] 1`

18. `▶ [ [ 2 ], [ 1, 3 ] ] 1`

19. `▶ [ [ 4 ], [ 2, 5 ], [ 1, 3, 8 ] ] true`

20. `▶ [ [ 4 ], [ 2, 6 ], [ 1, 3, 5, 7 ] ] 4 3`

21. `▶ [ [ 4 ], [ 2, 6 ], [ 1, 3, 5, 7 ], [ 8 ] ] 4`

22. `▶ [ 5, 10, 15, 20 ] 3`

23. `▶ [ [ 'c' ], [ 'a', 'm' ], [ 'b', 'e', 'x' ] ] true`

24. `▶ [ [ 4, 11 ], [ 5, 26 ], [ 6, 57 ], [ 7, 120 ], [ 8, 247 ] ]`

25. `▶ true true true`

26. `▶ [ [ 50 ], [ 25, 75 ], [ 10, 30, 60, 80 ], [ 5, 15, 27, 55 ], [ 1 ] ] 0 true`

27. `▶ [ [ 2 ], [ 1, 4 ], [ 3, 5 ] ] [ [ 2 ], [ 1, 4 ], [ 3, 5 ] ] true`

28. `▶ 0 4`

29. `▶ 8(1) → 4(1) → 2(1) → 1(0)`

30. `▶ [ [ 3 ], [ 2, 4 ] ] true`

31. `▶ [ [ 25 ], [ 10, 35 ], [ 5, 15, 30, 40 ] ] true`

32. `▶ 5 [ [ 8 ], [ 6, 10 ], [ 5, 7, 9, 11 ], [ 12 ] ] true`

33. `▶ [ [ 4 ], [ 2, 5 ], [ 3 ] ] 1`

34. `▶ [ 1, 2, 3, 5, 6, 7 ] [ [ 5 ], [ 2, 6 ], [ 1, 3, 7 ] ] true`

35. Результат:

   ```text
   ▶ 50 [ 1, 3, 5, 7, 9 ] 6 true
   ▶ null
   ```

36. `▶ 2 true 5`

37. `▶ 5 [ [ 5 ], [ 2, 6 ], [ 1, 3, 7 ] ] true`

38. `▶ [ [ 2 ], [ 1, 3 ] ] 2`

39. `▶ [ '5 | 3,7 | 2,4,6 | 1', '3 | 2,5 | 1,4,6', '3 | 2,5 | 1,4' ]`

40. `▶ n bdfnps true`

41. Розглянемо найменшу можливу кількість вузлів N(h) в AVL-дереві висоти h. Щоб дерево мало висоту h, хоча б одне піддерево кореня має висоту h − 1, а інваріант дозволяє іншому бути не нижчим за h − 2; найменше вузлів вийде, коли так і є. Тому N(h) = 1 + N(h − 1) + N(h − 2) з N(1) = 1, N(2) = 2, що дає N(h) = F(h + 2) − 1, де F — числа Фібоначчі. Числа Фібоначчі ростуть як φ^h / √5 з φ ≈ 1.618, отже n ≥ N(h) ≈ φ^(h+2) / √5, звідки h ≤ log_φ(n) + const ≈ 1.44 · log₂ n. Тобто навіть найрозрідженіше AVL-дерево (дерево Фібоначчі) має логарифмічну висоту, і пошук, вставка й видалення гарантовано O(log n).

42. Обертання — локальна перестановка посилань між вузлом і його сином. Правий поворот навколо y з лівим сином x робить x коренем піддерева, y — правим сином x, а праве піддерево x (позначимо B) — лівим піддеревом y; лівий поворот симетричний. До повороту порядок ключів такий: усе в A (ліве піддерево x) менше x, x менше всього в B, B менше y, y менше всього в C. Після повороту A лишається лівіше x, B — між x і y (тепер як ліве піддерево y, яке є правим сином x), C — правіше y. Симетричний обхід дає ту саму послідовність A, x, B, y, C, тож властивість дерева пошуку зберігається. Змінюються лише висоти: піддерево A піднімається на рівень, C опускається, B лишається на тій самій глибині. Обертання змінює O(1) посилань, тому коштує O(1); після нього треба оновити висоти спершу нижнього вузла (y), потім верхнього (x).

43. У випадку LR дисбаланс у вузлі z виник через вставку в праве піддерево його лівого сина x, тобто висоту «додав» онук y, що лежить усередині, між x і z за порядком. Якщо виконати лише правий поворот навколо z, x стане коренем, а його праве піддерево (з онуком y) переїде лівим сином до z — висока частина просто перейде на правий бік, і новий корінь матиме баланс-фактор −2. Проблема в тому, що шлях до високого піддерева «зламаний» (ліво, потім право). Тому спочатку лівим поворотом навколо x вирівнюють шлях, перетворюючи LR на LL (тепер y — лівий син z, а x — лівий син y), і вже потім правий поворот навколо z ставить y в корінь, x ліворуч, z праворуч. Еквівалентно: середній за ключем вузол трійки x, y, z стає коренем. RL — дзеркальний випадок.

44. Після вставки висота піддерева, у яке вставили, могла зрости на 1. Перший знизу вузол з баланс-фактором ±2 виправляється одним одинарним або подвійним обертанням, і це обертання повертає піддереву ту саму висоту, яку воно мало до вставки, тому всі предки вище не помічають змін — потрібно не більше одного виправлення. Після видалення висота піддерева могла зменшитися на 1, і обертання, що виправляє дисбаланс, теж може зменшити висоту піддерева ще на 1 (коли син мав баланс-фактор, відмінний від нуля). Тоді дисбаланс може виникнути в батька, потім вище — і так аж до кореня, тож після видалення можливі O(log n) обертань. Крім того, при видаленні можливий випадок, коли син вузла з bf = ±2 має bf = 0; його треба обробляти як LL/RR (одинарний поворот), інакше подвійний поворот порушить баланс. В обох випадках `rebalance` викликають для кожного вузла на шляху вгору.

45. Обидва гарантують O(log n) на всі операції, але з різним компромісом. AVL збалансоване суворіше (висота до 1.44 log n проти 2 log n у червоно-чорного), тому пошук у ньому в середньому проходить коротший шлях — AVL краще для навантажень, де читань значно більше, ніж змін: словники й індекси в пам'яті, таблиці маршрутизації, статичні або рідко змінювані набори. Червоно-чорне дерево допускає більший перекіс, зате при вставці робить не більше двох обертань і при видаленні не більше трьох (решта — перефарбування), тому зміни в ньому дешевші й передбачуваніші — це вибір для інтенсивних вставок і видалень і для бібліотечних контейнерів загального призначення (C++ `std::map`, Java `TreeMap`, планувальник CFS у Linux). На практиці різниця часто невелика, і важливіші інші фактори: локальність пам'яті (B-дерева), простота (treap, skip list) чи конкурентний доступ (skip list).

46. У кожен вузол додають поле `size` — кількість вузлів у піддереві — і перераховують його разом з висотою: `size = 1 + size(left) + size(right)`. Перерахунок потрібен скрізь, де змінюються діти вузла: при вставці й видаленні на шляху вгору і в обох вузлах кожного обертання (спершу нижній, потім верхній). Тоді k-й найменший (з нуля) знаходиться спуском: якщо k менше за розмір лівого піддерева — іти ліворуч; якщо дорівнює — це поточний вузол; інакше відняти розмір лівого піддерева плюс один і йти праворуч. Ранг ключа (скільки ключів менші) рахується так само: при кожному повороті праворуч додавати розмір лівого піддерева плюс один. Обидві операції — один спуск, тобто O(h) = O(log n). Той самий прийом дає суми й мінімуми на діапазонах, дерева інтервалів і впорядковані множини зі статистиками порядку.

47. Один з розв'язків:

   ```js
   class AVLTree {
     #root = null;
     #size = 0;

     static #h(n) {
       return n ? n.h : 0;
     }

     static #fix(n) {
       n.h = 1 + Math.max(AVLTree.#h(n.left), AVLTree.#h(n.right));
       return n;
     }

     static #rotR(y) {
       const x = y.left;
       y.left = x.right;
       x.right = y;
       AVLTree.#fix(y);
       return AVLTree.#fix(x);
     }

     static #rotL(x) {
       const y = x.right;
       x.right = y.left;
       y.left = x;
       AVLTree.#fix(x);
       return AVLTree.#fix(y);
     }

     static #balance(n) {
       AVLTree.#fix(n);
       const b = AVLTree.#h(n.left) - AVLTree.#h(n.right);
       if (b > 1) {
         if (AVLTree.#h(n.left.left) < AVLTree.#h(n.left.right)) n.left = AVLTree.#rotL(n.left);
         return AVLTree.#rotR(n);
       }
       if (b < -1) {
         if (AVLTree.#h(n.right.right) < AVLTree.#h(n.right.left)) n.right = AVLTree.#rotR(n.right);
         return AVLTree.#rotL(n);
       }
       return n;
     }

     insert(key) {
       let added = false;
       const ins = (n) => {
         if (!n) {
           added = true;
           return { key, left: null, right: null, h: 1 };
         }
         if (key < n.key) n.left = ins(n.left);
         else if (key > n.key) n.right = ins(n.right);
         else return n;
         return AVLTree.#balance(n);
       };
       this.#root = ins(this.#root);
       if (added) this.#size++;
       return added;
     }

     delete(key) {
       let removed = false;
       const del = (n, k) => {
         if (!n) return null;
         if (k < n.key) n.left = del(n.left, k);
         else if (k > n.key) n.right = del(n.right, k);
         else {
           removed = true;
           if (!n.left || !n.right) return n.left ?? n.right;
           let s = n.right;
           while (s.left) s = s.left;
           n.key = s.key;
           n.right = del(n.right, s.key);
         }
         return AVLTree.#balance(n);
       };
       this.#root = del(this.#root, key);
       if (removed) this.#size--;
       return removed;
     }

     has(key) {
       let n = this.#root;
       while (n && n.key !== key) n = key < n.key ? n.left : n.right;
       return n !== null;
     }

     min() {
       let n = this.#root;
       while (n?.left) n = n.left;
       return n?.key;
     }

     max() {
       let n = this.#root;
       while (n?.right) n = n.right;
       return n?.key;
     }

     get size() {
       return this.#size;
     }

     get height() {
       return AVLTree.#h(this.#root);
     }

     *[Symbol.iterator]() {
       const stack = [];
       let n = this.#root;
       while (n || stack.length) {
         while (n) {
           stack.push(n);
           n = n.left;
         }
         n = stack.pop();
         yield n.key;
         n = n.right;
       }
     }

     validate() {
       let count = 0;
       const check = (n, lo, hi) => {
         if (!n) return 0;
         count++;
         if (!(lo < n.key && n.key < hi)) throw new Error(`order at ${n.key}`);
         const l = check(n.left, lo, n.key);
         const r = check(n.right, n.key, hi);
         if (Math.abs(l - r) > 1) throw new Error(`balance at ${n.key}`);
         if (n.h !== 1 + Math.max(l, r)) throw new Error(`height at ${n.key}`);
         return n.h;
       };
       check(this.#root, -Infinity, Infinity);
       if (count !== this.#size) throw new Error("size");
       return true;
     }
   }

   let seed = 2024;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const tree = new AVLTree();
   const ref = new Set();
   let ok = true;
   for (let step = 1; step <= 5000; step++) {
     const k = rand(1000);
     const op = rand(3);
     if (op === 0) ok &&= tree.delete(k) === ref.delete(k);
     else if (op === 1) ok &&= tree.has(k) === ref.has(k);
     else {
       const added = !ref.has(k);
       ref.add(k);
       ok &&= tree.insert(k) === added;
     }
     if (step % 500 === 0) ok &&= tree.validate();
   }
   const sorted = [...ref].sort((a, b) => a - b);
   console.log(ok, JSON.stringify([...tree]) === JSON.stringify(sorted), tree.size === ref.size, tree.min() === sorted[0], tree.max() === sorted.at(-1), tree.height <= 1.44 * Math.log2(tree.size + 2));
   ```

   Перевірка:

   ```text
   ▶ true true true true true true
   ```

48. Один з розв'язків:

   ```js
   const H = (n) => (n ? n.h : 0);
   const mk = (key, left, right) => Object.freeze({ key, left, right, h: 1 + Math.max(H(left), H(right)) });
   const rotR = (y) => mk(y.left.key, y.left.left, mk(y.key, y.left.right, y.right));
   const rotL = (x) => mk(x.right.key, mk(x.key, x.left, x.right.left), x.right.right);
   const balance = (key, left, right) => {
     const n = mk(key, left, right);
     const b = H(left) - H(right);
     if (b > 1) return rotR(H(left.left) >= H(left.right) ? n : mk(key, rotL(left), right));
     if (b < -1) return rotL(H(right.right) >= H(right.left) ? n : mk(key, left, rotR(right)));
     return n;
   };
   const pInsert = (n, key) => {
     if (!n) return mk(key, null, null);
     if (key < n.key) return balance(n.key, pInsert(n.left, key), n.right);
     if (key > n.key) return balance(n.key, n.left, pInsert(n.right, key));
     return n;
   };
   const keysOf = (n) => (n ? [...keysOf(n.left), n.key, ...keysOf(n.right)] : []);
   const nodesOf = (n, out = new Set()) => {
     if (n) {
       out.add(n);
       nodesOf(n.left, out);
       nodesOf(n.right, out);
     }
     return out;
   };

   const versions = [null];
   for (const k of [50, 20, 80, 10, 30, 70, 90, 25, 27]) versions.push(pInsert(versions.at(-1), k));
   const v8 = versions[8];
   const v9 = versions[9];
   const old = nodesOf(v8);
   const shared = [...nodesOf(v9)].filter((n) => old.has(n)).length;
   console.log(keysOf(v8), keysOf(v9), versions.map((v) => H(v)), shared, nodesOf(v9).size, Object.isFrozen(v9));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   10, 20, 25, 30,
   ▶   50, 70, 80, 90
   ▶ ] [
   ▶   10, 20, 25, 27, 30,
   ▶   50, 70, 80, 90
   ▶ ] [
   ▶   0, 1, 2, 2, 3,
   ▶   3, 3, 3, 4, 4
   ▶ ] 4 9 true
   ```

49. Один з розв'язків:

   ```js
   class AVLMultiset {
     #root = null;

     static #h(n) {
       return n ? n.h : 0;
     }
     static #s(n) {
       return n ? n.size : 0;
     }
     static #fix(n) {
       n.h = 1 + Math.max(AVLMultiset.#h(n.left), AVLMultiset.#h(n.right));
       n.size = n.cnt + AVLMultiset.#s(n.left) + AVLMultiset.#s(n.right);
       return n;
     }
     static #rotR(y) {
       const x = y.left;
       y.left = x.right;
       x.right = y;
       AVLMultiset.#fix(y);
       return AVLMultiset.#fix(x);
     }
     static #rotL(x) {
       const y = x.right;
       x.right = y.left;
       y.left = x;
       AVLMultiset.#fix(x);
       return AVLMultiset.#fix(y);
     }
     static #bal(n) {
       AVLMultiset.#fix(n);
       const h = AVLMultiset.#h;
       const b = h(n.left) - h(n.right);
       if (b > 1) {
         if (h(n.left.left) < h(n.left.right)) n.left = AVLMultiset.#rotL(n.left);
         return AVLMultiset.#rotR(n);
       }
       if (b < -1) {
         if (h(n.right.right) < h(n.right.left)) n.right = AVLMultiset.#rotR(n.right);
         return AVLMultiset.#rotL(n);
       }
       return n;
     }

     add(x) {
       const ins = (n) => {
         if (!n) return { key: x, cnt: 1, left: null, right: null, h: 1, size: 1 };
         if (x < n.key) n.left = ins(n.left);
         else if (x > n.key) n.right = ins(n.right);
         else n.cnt++;
         return AVLMultiset.#bal(n);
       };
       this.#root = ins(this.#root);
     }

     remove(x) {
       let done = false;
       const del = (n, key, all) => {
         if (!n) return null;
         if (key < n.key) n.left = del(n.left, key, all);
         else if (key > n.key) n.right = del(n.right, key, all);
         else {
           done = true;
           if (!all && n.cnt > 1) {
             n.cnt--;
             return AVLMultiset.#bal(n);
           }
           if (!n.left || !n.right) return n.left ?? n.right;
           let s = n.right;
           while (s.left) s = s.left;
           n.key = s.key;
           n.cnt = s.cnt;
           n.right = del(n.right, s.key, true);
         }
         return AVLMultiset.#bal(n);
       };
       this.#root = del(this.#root, x, false);
       return done;
     }

     count(x) {
       let n = this.#root;
       while (n && n.key !== x) n = x < n.key ? n.left : n.right;
       return n ? n.cnt : 0;
     }

     rank(x) {
       let r = 0;
       let n = this.#root;
       while (n) {
         if (x <= n.key) n = n.left;
         else {
           r += AVLMultiset.#s(n.left) + n.cnt;
           n = n.right;
         }
       }
       return r;
     }

     select(k) {
       let n = this.#root;
       while (n) {
         const ls = AVLMultiset.#s(n.left);
         if (k < ls) n = n.left;
         else if (k < ls + n.cnt) return n.key;
         else {
           k -= ls + n.cnt;
           n = n.right;
         }
       }
       return undefined;
     }

     get size() {
       return AVLMultiset.#s(this.#root);
     }

     median() {
       const n = this.size;
       return n % 2 ? this.select(n >> 1) : (this.select(n / 2 - 1) + this.select(n / 2)) / 2;
     }
   }

   let seed = 8;
   const data = Array.from({ length: 1500 }, () => (seed = (seed * 16807) % 2147483647) % 50);
   const k = 20;
   const ms = new AVLMultiset();
   const medians = [];
   data.forEach((x, i) => {
     ms.add(x);
     if (i >= k) ms.remove(data[i - k]);
     if (i >= k - 1) medians.push(ms.median());
   });
   const naive = Array.from({ length: data.length - k + 1 }, (_, i) => {
     const w = data.slice(i, i + k).sort((a, b) => a - b);
     return (w[k / 2 - 1] + w[k / 2]) / 2;
   });
   const demo = new AVLMultiset();
   [5, 1, 5, 3, 5].forEach((x) => demo.add(x));
   console.log(JSON.stringify(medians) === JSON.stringify(naive), demo.count(5), demo.rank(5), demo.select(3), demo.remove(5), demo.count(5), demo.remove(9), demo.size);
   ```

   Перевірка:

   ```text
   ▶ true 3 2 5 true 2 false 4
   ```

50. Один з розв'язків:

   ```js
   const N = 20_000;
   let cmpAVL = 0;
   let cmpBST = 0;

   let avl = null;
   const t0 = Array.from({ length: N }, (_, i) => i);
   for (const k of t0) avl = insert(avl, k);

   let bst = null;
   for (const k of t0) {
     const nodeNew = { key: k, left: null, right: null };
     if (!bst) bst = nodeNew;
     else {
       let cur = bst;
       for (;;) {
         const side = k < cur.key ? "left" : "right";
         if (!cur[side]) {
           cur[side] = nodeNew;
           break;
         }
         cur = cur[side];
       }
     }
   }

   const search = (root, k, counter) => {
     let n = root;
     while (n) {
       counter.c++;
       if (n.key === k) return true;
       n = k < n.key ? n.left : n.right;
     }
     return false;
   };

   const ca = { c: 0 };
   const cb = { c: 0 };
   for (let i = 0; i < N; i++) {
     search(avl, i, ca);
     search(bst, i, cb);
   }
   cmpAVL = ca.c / N;
   cmpBST = cb.c / N;
   let bstHeight = 0;
   for (let n = bst; n; n = n.right) bstHeight++;
   console.log(avl.h, bstHeight, cmpAVL.toFixed(1), cmpBST.toFixed(1), cmpBST / cmpAVL > 100);
   ```

   Перевірка:

   ```text
   ▶ 15 20000 13.4 10000.5 true
   ```

51. `▶ 1 2 4 7 12 20 33 54`

52. Ні: форма залежить від порядку вставок. `2, 1, 3, 4` і `3, 2, 4, 1` мають різні корені, хоч обидва правильні. Тому порівнювати треба обходи, а не форми.

53. Напряму — ні: медіана не виводиться з медіан дітей. Але можна зберігати **розмір** і знаходити медіану за O(log n) як елемент із номером `size / 2`.

54. `▶ 2`

   Сусіди ключа вузла — максимум лівого й мінімум правого піддерева; усе обчислюється з дітей.

55. `▶ 3`

   Для разового питання досить сортування подій. Дерево інтервалів потрібне, коли бронювання додають і питають упереміш.

56. Він торкається лише шляху, на якому висоти різняться: O(|h₁ − h₂|). Кожна вставка — O(log n), і їх `m`.

57. Висота зросте максимум на одиницю, і межа O(log n) лишиться. Саме такі послаблення (relaxed AVL, WAVL) зменшують кількість обертань під час видалення.
