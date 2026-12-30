# Двійкові дерева і дерева пошуку

**Дерево** — ієрархічна структура з вузлів: один **корінь**, кожен інший вузол має рівно одного **батька**, циклів немає. У **двійковому** дереві кожен вузол має не більше двох дітей — лівого й правого. **Двійкове дерево пошуку** (BST, binary search tree) додає порядок: усі ключі лівого піддерева менші за ключ вузла, усі ключі правого — більші. Завдяки цьому пошук, вставка й видалення йдуть одним шляхом від кореня і займають O(h), де h — висота; у збалансованому дереві h = O(log n). На відміну від хеш-таблиці, BST зберігає порядок: мінімум і максимум, наступник, діапазони, k-й елемент. Дерева — це DOM і AST, файлові системи й JSON, індекси баз даних (B-дерева), `TreeMap`/`std::map` (червоно-чорні дерева), дерева рішень і розбору виразів. Збалансовані дерева розібрано в [BinaryTree-AVL.md](BinaryTree-AVL.md) і [BinaryTree-RedBlack.md](BinaryTree-RedBlack.md).

Пов'язані нотатки: [tree-traversals.md](../../../../../algorithms/trees/tree-traversals.md), [lca.md](../../../../../algorithms/trees/lca.md), [Heap.md](../Heap/Heap.md), [Stack.md](../Stack/Stack.md), [Queue.md](../Queue/Queue.md), [Graph.md](../Graph/Graph.md), [B-Tree.md](../B-Tree/B-Tree.md), [trie.md](../../../../../algorithms/strings/trie.md), [binary-search.md](../../../../../algorithms/searching/binary-search.md).

Допоміжна функція для прикладів будує дерево з масиву за рівнями (`null` — відсутній вузол), як у задачах LeetCode:

```js
const node = (value, left = null, right = null) => ({ value, left, right });
const fromLevels = (arr) => {
  if (!arr.length || arr[0] == null) return null;
  const root = node(arr[0]);
  const queue = [root];
  let i = 1;
  for (let h = 0; h < queue.length && i < arr.length; h++) {
    const cur = queue[h];
    for (const side of ["left", "right"]) {
      if (i < arr.length && arr[i] != null) {
        cur[side] = node(arr[i]);
        queue.push(cur[side]);
      }
      i++;
    }
  }
  return root;
};
```

## 1. Термінологія

```text
              8            ← корінь, глибина 0
            /   \
           3     10        ← глибина 1
          / \      \
         1   6      14     ← глибина 2
            / \     /
           4   7   13      ← листя, глибина 3
```

| Термін | Значення |
|---|---|
| корінь | вузол без батька (`8`) |
| лист | вузол без дітей (`1`, `4`, `7`, `13`) |
| внутрішній вузол | має хоча б одну дитину |
| глибина вузла | кількість ребер від кореня до вузла |
| висота дерева | найбільша глибина листа (тут 3); порожнє дерево має висоту −1, дерево з одного вузла — 0 |
| піддерево | вузол разом з усіма нащадками |
| повне (full) | кожен вузол має 0 або 2 дітей |
| завершене (complete) | усі рівні заповнені, крім останнього, заповненого зліва (як купа) |
| ідеальне (perfect) | усі рівні заповнені повністю: `2^(h+1) − 1` вузлів |
| збалансоване | висоти піддерев кожного вузла відрізняються не більше ніж на 1 (у AVL-сенсі) |

Для n вузлів висота лежить між `⌊log₂ n⌋` (ідеально збалансоване) і `n − 1` (дерево-«паличка»).

## 2. Представлення

**Вузли з посиланнями** `{ value, left, right }` — основне представлення; іноді додають `parent` для руху вгору. **Масив** за рівнями (як у купі: діти `2i + 1`, `2i + 2`) підходить лише для завершених дерев — для розріджених витрачає пам'ять на «дірки».

```js
const root = fromLevels([8, 3, 10, 1, 6, null, 14, null, null, 4, 7, 13]);
const size = (n) => (n ? 1 + size(n.left) + size(n.right) : 0);
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : -1);
const leaves = (n) => (!n ? [] : !n.left && !n.right ? [n.value] : [...leaves(n.left), ...leaves(n.right)]);
console.log(size(root), height(root), leaves(root), root.left.right.value);
```

```text
▶ 9 3 [ 1, 4, 7, 13 ] 6
```

Майже всі функції над деревом мають цю форму: «результат для порожнього дерева» + «поєднати результат вузла з результатами піддерев». Це рекурсія за структурою, і вона природна для дерев.

## 3. Обходи

| Обхід | Порядок | Застосування |
|---|---|---|
| прямий (preorder) | вузол, ліве, праве | копіювання, серіалізація, префіксний запис виразів |
| симетричний (inorder) | ліве, вузол, праве | BST → відсортована послідовність |
| зворотний (postorder) | ліве, праве, вузол | видалення, обчислення розмірів і висот, постфіксний запис |
| у ширину (level order) | рівень за рівнем | найкоротша глибина, вигляд дерева по рівнях |

```js
const root = fromLevels([8, 3, 10, 1, 6, null, 14, null, null, 4, 7, 13]);
function* preorder(n) {
  if (!n) return;
  yield n.value;
  yield* preorder(n.left);
  yield* preorder(n.right);
}
function* inorder(n) {
  if (!n) return;
  yield* inorder(n.left);
  yield n.value;
  yield* inorder(n.right);
}
function* postorder(n) {
  if (!n) return;
  yield* postorder(n.left);
  yield* postorder(n.right);
  yield n.value;
}
const levelOrder = (root) => {
  const levels = [];
  let level = root ? [root] : [];
  while (level.length) {
    levels.push(level.map((n) => n.value));
    level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
  }
  return levels;
};
console.log([...preorder(root)], [...inorder(root)], [...postorder(root)], levelOrder(root));
```

```text
▶ [
▶   8,  3,  1,  6, 4,
▶   7, 10, 14, 13
▶ ] [
▶   1,  3,  4,  6, 7,
▶   8, 10, 13, 14
▶ ] [
▶    1,  4,  7, 6, 3,
▶   13, 14, 10, 8
▶ ] [ [ 8 ], [ 3, 10 ], [ 1, 6, 14 ], [ 4, 7, 13 ] ]
```

Рекурсивні обходи використовують стек викликів глибини h — для виродженого дерева з сотень тисяч вузлів це переповнення. Ітеративні версії з явним стеком розібрано в [Stack.md](../Stack/Stack.md) і [tree-traversals.md](../../../../../algorithms/trees/tree-traversals.md).

## 4. Двійкове дерево пошуку

**Інваріант**: для кожного вузла всі ключі лівого піддерева менші, а правого — більші за ключ вузла. Не лише безпосередні діти — **усе піддерево**. Тому симетричний обхід BST дає ключі у зростаючому порядку.

```js
class BST {
  root = null;
  size = 0;

  constructor(compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    this.compare = compare;
  }

  insert(key, value = key) {
    if (!this.root) {
      this.root = { key, value, left: null, right: null };
      this.size++;
      return this;
    }
    let cur = this.root;
    for (;;) {
      const c = this.compare(key, cur.key);
      if (c === 0) {
        cur.value = value;
        return this;
      }
      const side = c < 0 ? "left" : "right";
      if (!cur[side]) {
        cur[side] = { key, value, left: null, right: null };
        this.size++;
        return this;
      }
      cur = cur[side];
    }
  }

  find(key) {
    let cur = this.root;
    while (cur) {
      const c = this.compare(key, cur.key);
      if (c === 0) return cur;
      cur = c < 0 ? cur.left : cur.right;
    }
    return null;
  }

  get(key) {
    return this.find(key)?.value;
  }

  has(key) {
    return this.find(key) !== null;
  }

  min(n = this.root) {
    while (n?.left) n = n.left;
    return n?.key;
  }

  max(n = this.root) {
    while (n?.right) n = n.right;
    return n?.key;
  }

  delete(key) {
    const before = this.size;
    this.root = this.#delete(this.root, key);
    return this.size < before;
  }

  #delete(n, key) {
    if (!n) return null;
    const c = this.compare(key, n.key);
    if (c < 0) n.left = this.#delete(n.left, key);
    else if (c > 0) n.right = this.#delete(n.right, key);
    else {
      if (!n.left || !n.right) {
        this.size--;
        return n.left ?? n.right;
      }
      let succ = n.right;
      while (succ.left) succ = succ.left;
      n.key = succ.key;
      n.value = succ.value;
      n.right = this.#delete(n.right, succ.key);
    }
    return n;
  }

  *[Symbol.iterator]() {
    const stack = [];
    let cur = this.root;
    while (cur || stack.length) {
      while (cur) {
        stack.push(cur);
        cur = cur.left;
      }
      cur = stack.pop();
      yield cur.key;
      cur = cur.right;
    }
  }

  get height() {
    const h = (n) => (n ? 1 + Math.max(h(n.left), h(n.right)) : -1);
    return h(this.root);
  }
}
```

```js
const t = new BST();
for (const k of [8, 3, 10, 1, 6, 14, 4, 7, 13]) t.insert(k);
console.log([...t], t.size, t.height, t.min(), t.max(), t.has(6), t.has(5));
console.log(t.delete(3), t.delete(3), [...t], t.root.left.key, t.size);
```

```text
▶ [
▶   1,  3,  4,  6, 7,
▶   8, 10, 13, 14
▶ ] 9 3 1 14 true false
▶ true false [
▶   1,  4,  6,  7,
▶   8, 10, 13, 14
▶ ] 4 8
```

### Видалення — три випадки

1. **Лист** — просто прибрати.
2. **Одна дитина** — дитина займає місце вузла.
3. **Дві дитини** — замінити ключ вузла **наступником** (мінімумом правого піддерева) і видалити наступника з правого піддерева; наступник має не більше однієї дитини (лівої в нього немає), тож його видалення зводиться до випадків 1–2. Симетрично можна брати попередника — максимум лівого піддерева.

У прикладі вище `3` мав двох дітей (`1` і `6`); його наступник — `4`, тому на місці `3` тепер `4`.

### Впорядковані запити

BST вміє те, чого не вміє хеш-таблиця:

```js
const t = new BST();
for (const k of [20, 10, 30, 5, 15, 25, 35, 12, 17]) t.insert(k);
const floor = (key) => {
  let cur = t.root;
  let best;
  while (cur) {
    if (cur.key === key) return key;
    if (cur.key < key) {
      best = cur.key;
      cur = cur.right;
    } else cur = cur.left;
  }
  return best;
};
const ceil = (key) => {
  let cur = t.root;
  let best;
  while (cur) {
    if (cur.key === key) return key;
    if (cur.key > key) {
      best = cur.key;
      cur = cur.left;
    } else cur = cur.right;
  }
  return best;
};
const range = (lo, hi, n = t.root, out = []) => {
  if (!n) return out;
  if (lo < n.key) range(lo, hi, n.left, out);
  if (lo <= n.key && n.key <= hi) out.push(n.key);
  if (n.key < hi) range(lo, hi, n.right, out);
  return out;
};
const kth = (k) => {
  let i = 0;
  for (const key of t) if (++i === k) return key;
};
console.log(floor(16), ceil(16), floor(4), ceil(36), range(11, 26), kth(1), kth(5));
```

```text
▶ 15 17 undefined undefined [ 12, 15, 17, 20, 25 ] 5 17
```

`range` заходить лише в ті піддерева, що можуть містити ключі діапазону: складність O(h + k), де k — кількість знайдених ключів.

## 5. Виродження і баланс

Порядок вставки визначає форму BST. Відсортовані ключі дають «паличку» висоти n − 1, і всі операції стають O(n) — дерево перетворюється на зв'язний список. Випадковий порядок дає середню висоту близько `2.99 · log₂ n`. Гарантію O(log n) дають **самобалансовані** дерева: AVL ([BinaryTree-AVL.md](BinaryTree-AVL.md)), червоно-чорні ([BinaryTree-RedBlack.md](BinaryTree-RedBlack.md)), декартові (treap), splay-дерева, B-дерева ([B-Tree.md](../B-Tree/B-Tree.md)).

```js
const sorted = new BST();
const shuffled = new BST();
const n = 1000;
let seed = 1;
const keys = Array.from({ length: n }, (_, i) => i);
for (let i = n - 1; i > 0; i--) {
  seed = (seed * 16807) % 2147483647;
  const j = seed % (i + 1);
  [keys[i], keys[j]] = [keys[j], keys[i]];
}
for (let i = 0; i < n; i++) sorted.insert(i);
keys.forEach((k) => shuffled.insert(k));
console.log(sorted.height, shuffled.height < 40, Math.floor(Math.log2(n)));
```

```text
▶ 999 true 9
```

Якщо всі ключі відомі заздалегідь, ідеально збалансоване дерево будується з відсортованого масиву: корінь — середній елемент, ліве й праве піддерева — рекурсивно з половин.

```js
const build = (arr, lo = 0, hi = arr.length - 1) => {
  if (lo > hi) return null;
  const mid = (lo + hi) >> 1;
  return { value: arr[mid], left: build(arr, lo, mid - 1), right: build(arr, mid + 1, hi) };
};
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : -1);
const balanced = build(Array.from({ length: 1000 }, (_, i) => i));
console.log(balanced.value, height(balanced));
```

```text
▶ 499 9
```

## 6. Складність

| Операція | BST, середня (випадковий порядок) | BST, найгірша | Збалансоване дерево |
|---|---|---|---|
| пошук, вставка, видалення | O(log n) | O(n) | O(log n) |
| мінімум, максимум | O(log n) | O(n) | O(log n) |
| наступник, floor, ceil | O(log n) | O(n) | O(log n) |
| діапазон з k результатів | O(log n + k) | O(n) | O(log n + k) |
| обхід | O(n) | O(n) | O(n) |
| побудова з відсортованого масиву | O(n) | — | O(n) |

## 7. Дерева в JavaScript-світі

- **DOM** — дерево вузлів; `querySelector`, `closest`, обходи `TreeWalker` — обходи дерева.
- **AST**: Babel, ESLint, TypeScript, Prettier розбирають код у дерево й обходять його відвідувачами (visitor) — зазвичай у прямому порядку з виходом (enter/exit).
- **JSON** — дерево об'єктів і масивів; `JSON.stringify` — прямий обхід, `structuredClone` — копіювання дерева (і графа).
- **Віртуальний DOM** у React — дерево, порівняння двох дерев (reconciliation).
- **Файлові системи**, меню, коментарі з відповідями, організаційні структури — дерева з довільною кількістю дітей.

```js
const ast = { type: "Binary", op: "+", left: { type: "Num", value: 2 }, right: { type: "Binary", op: "*", left: { type: "Num", value: 3 }, right: { type: "Num", value: 4 } } };
const evaluate = (n) => (n.type === "Num" ? n.value : n.op === "+" ? evaluate(n.left) + evaluate(n.right) : evaluate(n.left) * evaluate(n.right));
const toInfix = (n) => (n.type === "Num" ? String(n.value) : `(${toInfix(n.left)} ${n.op} ${toInfix(n.right)})`);
const toPostfix = (n) => (n.type === "Num" ? String(n.value) : `${toPostfix(n.left)} ${toPostfix(n.right)} ${n.op}`);
console.log(evaluate(ast), toInfix(ast), toPostfix(ast));
```

```text
▶ 14 (2 + (3 * 4)) 2 3 4 * +
```

## 8. Обхід без стека й рекурсії: метод Морріса

Кожному обходу треба пам'ятати дорогу назад — O(висоти). А що, як записати її **в саме дерево**? У листків є порожні праві посилання; тимчасово спрямуймо їх на наступника:

```js
const node = (key, left = null, right = null) => ({ key, left, right });
const morris = function* (root) {
  let at = root;
  while (at) {
    if (!at.left) {
      yield at.key;
      at = at.right;
      continue;
    }
    let previous = at.left;
    while (previous.right && previous.right !== at) previous = previous.right;
    if (!previous.right) {
      previous.right = at;
      at = at.left;
    } else {
      previous.right = null;
      yield at.key;
      at = at.right;
    }
  }
};
const tree = node(4, node(2, node(1), node(3)), node(6, node(5), node(7)));
const before = JSON.stringify(tree);
console.log([...morris(tree)].join(" "), JSON.stringify(tree) === before);
```

```text
▶ 1 2 3 4 5 6 7 true
```

Прийшли до вузла вперше — протягнули нитку від його попередника й пішли ліворуч. Прийшли вдруге **по нитці** — прибрали її, видали вузол, пішли праворуч. Кожне ребро проходять щонайбільше тричі, тож час O(n), а пам'ять O(1).

Є й пастка: якщо обхід **обірвати** посередині, нитки лишаться, і в дереві буде цикл. Для ітератора, з якого можуть вийти через `break`, цей метод не годиться.

## 9. Відновити дерево з обходів

Чи визначає обхід дерево? Один — ні: `1 2` може бути і лівим, і правим сином. А прямий **разом** із симетричним — так: перший у прямому — корінь, а його місце в симетричному ділить решту на ліве й праве.

```js
const node = (key, left = null, right = null) => ({ key, left, right });
const rebuild = (preorder, inorder) => {
  const place = new Map(inorder.map((key, i) => [key, i]));
  let next = 0;
  const build = (from, to) => {
    if (from > to) return null;
    const key = preorder[next++];
    const middle = place.get(key);
    return node(key, build(from, middle - 1), build(middle + 1, to));
  };
  return build(0, inorder.length - 1);
};
const pre = (n) => (n ? [n.key, ...pre(n.left), ...pre(n.right)] : []);
const mid = (n) => (n ? [...mid(n.left), n.key, ...mid(n.right)] : []);
const post = (n) => (n ? [...post(n.left), ...post(n.right), n.key] : []);
const tree = rebuild([..."FBADCEGIH"], [..."ABCDEFGHI"]);
console.log(post(tree).join(""), pre(tree).join("") === "FBADCEGIH", mid(tree).join("") === "ABCDEFGHI");

const fromPreorder = (keys) => {
  let next = 0;
  const build = (limit) => {
    if (next === keys.length || keys[next] > limit) return null;
    const key = keys[next++];
    return node(key, build(key), build(limit));
  };
  return build(Infinity);
};
console.log(mid(fromPreorder([8, 3, 1, 6, 10, 14])));

const count = (n) => (n < 2 ? 1 : Array.from({ length: n }, (_, i) => count(i) * count(n - 1 - i)).reduce((a, b) => a + b, 0));
console.log(Array.from({ length: 8 }, (_, n) => count(n)).join(" "));
```

```text
▶ ACEDBHIGF true true
▶ [ 1, 3, 6, 8, 10, 14 ]
▶ 1 1 2 5 14 42 132 429
```

Для **дерева пошуку** досить самого прямого обходу: симетричний і так відомий — це відсортовані ключі. Останній рядок — скільки різних форм має дерево з `n` вузлів: **числа Каталана**.

## 10. Яким виростає випадкове дерево

Найгірший випадок — палиця, найкращий — `log₂ n`. А звичайний? Порахуємо:

```js
let seed = 13;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const shape = (keys) => {
  const root = { key: keys[0], left: null, right: null };
  let height = 1;
  let total = 1;
  for (const key of keys.slice(1)) {
    let at = root;
    let depth = 1;
    while (true) {
      depth++;
      const side = key < at.key ? "left" : "right";
      if (!at[side]) {
        at[side] = { key, left: null, right: null };
        break;
      }
      at = at[side];
    }
    height = Math.max(height, depth);
    total += depth;
  }
  return { height, average: total / keys.length };
};
const shuffled = (n) => {
  const list = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = random(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};
for (const n of [1000, 10_000, 100_000]) {
  const { height, average } = shape(shuffled(n));
  console.log(n, "ideal", Math.ceil(Math.log2(n + 1)), "| average depth / log2 n:", (average / Math.log2(n)).toFixed(1), "| height / log2 n:", (height / Math.log2(n)).toFixed(1));
}
```

```text
▶ 1000 ideal 10 | average depth / log2 n: 1.2 | height / log2 n: 2.1
▶ 10000 ideal 14 | average depth / log2 n: 1.3 | height / log2 n: 2.3
▶ 100000 ideal 17 | average depth / log2 n: 1.3 | height / log2 n: 2.4
```

Теорія обіцяє середню глибину `1,39·log₂ n`, і вимірювання підходять до неї знизу: випадкове дерево лише на третину гірше за ідеальне. Це той самий множник, що й у швидкого сортування, і не випадково: корінь — це опорний елемент, а піддерева — дві частини.

Чому ж тоді балансують? Бо справжні дані **не випадкові**: дати, номери, імена за абеткою приходять упорядкованими.

## 11. Дерево як відрізок масиву

Пронумеруймо вузли в порядку входу. Тоді **кожне піддерево — суцільний відрізок** номерів, і питання про піддерево стають питаннями про масив:

```js
const staff = { name: "ceo", pay: 9, team: [{ name: "cto", pay: 7, team: [{ name: "dev", pay: 5, team: [] }, { name: "qa", pay: 4, team: [] }] }, { name: "cfo", pay: 6, team: [{ name: "acc", pay: 3, team: [] }] }] };
const enter = new Map();
const leave = new Map();
const pays = [];
const number = (person) => {
  enter.set(person.name, pays.length);
  pays.push(person.pay);
  person.team.forEach(number);
  leave.set(person.name, pays.length);
};
number(staff);
const prefix = [0];
for (const pay of pays) prefix.push(prefix.at(-1) + pay);
const teamPay = (name) => prefix[leave.get(name)] - prefix[enter.get(name)];
const isBoss = (boss, person) => enter.get(boss) <= enter.get(person) && leave.get(person) <= leave.get(boss);
console.log(teamPay("ceo"), teamPay("cto"), teamPay("cfo"));
console.log(isBoss("cto", "qa"), isBoss("cto", "acc"), isBoss("ceo", "acc"));
```

```text
▶ 34 16 9
▶ true false true
```

«Чи є A начальником B?» — два порівняння замість підйому деревом. Якщо суми змінюються, замість префіксів беруть [fenwick-tree.md](../../../../../algorithms/trees/fenwick-tree.md). У базах даних цей прийом зветься **вкладеними множинами**.

## 12. Дерево як відрізок: час входу й виходу

Обійдімо дерево вглиб і запишімо для кожного вузла, коли в нього ввійшли й коли вийшли. Усе піддерево вузла потрапляє в **суцільний** відрізок. Питання про піддерева стають питаннями про масив.

```js
const tree = { 1: [2, 3], 2: [4, 5], 3: [6], 4: [], 5: [], 6: [] };
const salary = { 1: 10, 2: 7, 3: 8, 4: 3, 5: 4, 6: 5 };
const enter = {};
const leave = {};
const order = [];
const walk = (v) => {
  enter[v] = order.length;
  order.push(v);
  tree[v].forEach(walk);
  leave[v] = order.length;
};
walk(1);

const isAncestor = (a, b) => enter[a] <= enter[b] && leave[b] <= leave[a];
const prefix = [0];
for (const v of order) prefix.push(prefix.at(-1) + salary[v]);
const subtreeSum = (v) => prefix[leave[v]] - prefix[enter[v]];
console.log(order, isAncestor(2, 5), isAncestor(3, 5), subtreeSum(2), subtreeSum(1));
```

```text
▶ [ 1, 2, 4, 5, 3, 6 ] true false 14 37
```

Перевірка «чи є A начальником B» і сума за підрозділом — за O(1) після одного обходу. Якщо зарплати змінюються, замість префіксних сум беруть [дерево Фенвіка](../../../../../algorithms/trees/fenwick-tree.md). У базах даних той самий прийом називається nested sets.

## Кілька способів зрозуміти

**1. Як рекурсивне визначення.** Дерево — це або порожнеча, або вузол з двома деревами. Тому функція над деревом — це відповідь для порожнечі плюс правило, як скласти відповідь вузла з відповідей піддерев. Розмір, висота, сума, перевірка BST, дзеркальне відображення — один шаблон.

**2. Як бінарний пошук, застиглий у структурі.** Бінарний пошук у відсортованому масиві щоразу ділить діапазон навпіл; BST — це записані наперед усі можливі «середини»: корінь — середина всього діапазону, його діти — середини половин. На відміну від масиву, дерево дозволяє вставляти й видаляти без зсуву елементів.

**3. Як ієрархія рішень.** Кожен вузол BST відповідає на питання «менше чи більше?», і шлях від кореня — послідовність відповідей. Висота — кількість питань у найгіршому випадку. Збалансованість означає, що кожне питання відсікає приблизно половину кандидатів.

**4. Як граф без циклів.** Дерево з n вузлів — зв'язний граф з n − 1 ребром без циклів; між будь-якими двома вузлами рівно один шлях. Тому обходи дерева — окремі випадки DFS і BFS, але без масиву відвіданих: повторно в той самий вузол не потрапити ([Graph.md](../Graph/Graph.md)).

### Ключовий приклад: чи справді це дерево пошуку — трьома способами

```js
const node = (key, left = null, right = null) => ({ key, left, right });
const good = node(5, node(3, node(1), node(4)), node(8));
const tricky = node(5, node(3, node(1), node(6)), node(8));

const childrenOnly = (n) => !n || ((!n.left || n.left.key < n.key) && (!n.right || n.right.key > n.key) && childrenOnly(n.left) && childrenOnly(n.right));
console.log("children only:", childrenOnly(good), childrenOnly(tricky));

const bounded = (n, low = -Infinity, high = Infinity) => !n || (low < n.key && n.key < high && bounded(n.left, low, n.key) && bounded(n.right, n.key, high));
console.log("bounds:       ", bounded(good), bounded(tricky));

const ordered = (root) => {
  let last = -Infinity;
  const visit = (n) => {
    if (!n) return true;
    if (!visit(n.left) || n.key <= last) return false;
    last = n.key;
    return visit(n.right);
  };
  return visit(root);
};
console.log("inorder:      ", ordered(good), ordered(tricky));

const summary = (n) => {
  if (!n) return { ok: true, min: Infinity, max: -Infinity };
  const a = summary(n.left);
  const b = summary(n.right);
  return { ok: a.ok && b.ok && a.max < n.key && n.key < b.min, min: Math.min(a.min, n.key), max: Math.max(b.max, n.key) };
};
console.log("summary:      ", summary(good).ok, summary(tricky).ok);
```

```text
▶ children only: true true
▶ bounds:        true false
▶ inorder:       true false
▶ summary:       true false
```

- **Лише діти** — помилка, яку роблять майже всі: `6` більша за `3`, але лежить ліворуч від `5`.
- **Межі згори** ✓ — кожен вузол отримує дозволений проміжок.
- **Обхід за порядком** ✓ — має зростати.
- **Підсумок знизу** ✓ — піддерево повідомляє свій мінімум і максимум; так само обчислюють будь-яку властивість піддерев.

**Урок:** умова дерева пошуку — про **всіх нащадків**, а не про дітей. Перевіряючи правило, перечитайте, для кого воно сформульоване.

### Передбачте

1. Скільки вузлів щонайбільше у дереві висоти 3 (4 рівні)? 2. Чи зміниться симетричний обхід після видалення кореня, крім самого кореня? 3. Прямий обхід дерева пошуку — `5 3 4 8`. Де `4`?

*Міркування:* 1 — 15. 2 — ні: порядок решти ключів той самий. 3 — правий син `3`.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| перевіряти BST лише порівнянням з безпосередніми дітьми | «правильне» локально дерево порушує інваріант глибше | передавати межі `(min, max)` або перевіряти inorder |
| видаляти вузол з двома дітьми, просто «підвісивши» одне піддерево | порядок порушено або вузли втрачено | замінити наступником і видалити наступника |
| вставляти відсортовані дані в простий BST | висота n, усі операції O(n) | збалансоване дерево або побудова з середини |
| рекурсія на глибокому дереві | `RangeError: Maximum call stack size exceeded` | ітеративні обходи з явним стеком |
| висота порожнього дерева 0 замість −1 (або плутати вузли й ребра) | зсув на 1 у формулах балансу | обрати одну конвенцію |
| змінювати ключ вузла на місці | дерево перестає бути BST | видалити й вставити заново |
| дублікати без чіткої політики | ключ «губиться» в будь-якому з піддерев | оновлювати значення або зберігати лічильник |
| порівнювати рядки-числа | `"10" < "9"` | компаратор, що порівнює числа |
| плутати «завершене» і «повне» дерево | неправильні оцінки | завершене — як купа, повне — 0 або 2 дітей |

## Шпаргалка

```js
size(n) = n ? 1 + size(l) + size(r) : 0;  height(n) = n ? 1 + max(h(l), h(r)) : -1
preorder: вузол, ліве, праве; inorder: ліве, вузол, праве; postorder: ліве, праве, вузол
level order: level = level.flatMap(n => [n.left, n.right].filter(Boolean))
BST пошук: while (cur) cur = key < cur.key ? cur.left : cur.right
BST видалення: лист → null; одна дитина → дитина; дві → ключ наступника + видалити наступника справа
isBST: check(n, lo, hi) = !n || (lo < n.key && n.key < hi && check(l, lo, n.key) && check(r, n.key, hi))
floor/ceil: йти вниз, запам'ятовуючи найкращого кандидата
збалансоване з відсортованого: mid = (lo + hi) >> 1, рекурсивно половини
```

## Задачі для закріплення

У задачах доступні `node(value, left, right)`, `fromLevels(array)` (дерево за рівнями, `null` — відсутній вузол) і `inorder(root)` (масив значень у симетричному порядку).

### Рівень 1. Будова і обходи

**1.** Що виведе код?

```js
const root = fromLevels([1, 2, 3, null, 4]);
console.log(root.left.right.value, root.right.left, inorder(root));
```

**2.** Що виведе код?

```js
const root = fromLevels([1, 2, 3, 4, 5, 6, 7]);
const pre = (n) => (n ? [n.value, ...pre(n.left), ...pre(n.right)] : []);
const post = (n) => (n ? [...post(n.left), ...post(n.right), n.value] : []);
console.log(pre(root).join(""), inorder(root).join(""), post(root).join(""));
```

**3.** Що виведе код?

```js
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : -1);
const size = (n) => (n ? 1 + size(n.left) + size(n.right) : 0);
console.log(height(null), height(node(1)), height(fromLevels([1, 2, null, 3, null, 4])), size(fromLevels([1, 2, 3, null, null, 4, 5])));
```

**4.** Що виведе код?

```js
const root = fromLevels([3, 9, 20, null, null, 15, 7]);
const levels = [];
let level = [root];
while (level.length) {
  levels.push(level.map((n) => n.value));
  level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
}
console.log(levels, levels.map((l) => l.at(-1)), levels.map((l) => l.reduce((a, b) => a + b, 0) / l.length));
```

**5.** Що виведе код?

```js
const minDepth = (n) => {
  if (!n) return 0;
  if (!n.left) return 1 + minDepth(n.right);
  if (!n.right) return 1 + minDepth(n.left);
  return 1 + Math.min(minDepth(n.left), minDepth(n.right));
};
const naive = (n) => (n ? 1 + Math.min(naive(n.left), naive(n.right)) : 0);
const t = fromLevels([1, 2, null, 3]);
console.log(minDepth(t), naive(t), minDepth(fromLevels([3, 9, 20, null, null, 15, 7])));
```

**6.** Що виведе код?

```js
const mirror = (n) => (n ? node(n.value, mirror(n.right), mirror(n.left)) : null);
const t = fromLevels([4, 2, 7, 1, 3, 6, 9]);
console.log(inorder(mirror(t)), inorder(t));
```

**7.** Що виведе код?

```js
const same = (a, b) => (!a || !b ? a === b : a.value === b.value && same(a.left, b.left) && same(a.right, b.right));
const symmetric = (t) => {
  const mirrorEq = (a, b) => (!a || !b ? a === b : a.value === b.value && mirrorEq(a.left, b.right) && mirrorEq(a.right, b.left));
  return !t || mirrorEq(t.left, t.right);
};
console.log(same(fromLevels([1, 2, 3]), fromLevels([1, 2, 3])), same(fromLevels([1, 2]), fromLevels([1, null, 2])), symmetric(fromLevels([1, 2, 2, 3, 4, 4, 3])), symmetric(fromLevels([1, 2, 2, null, 3, null, 3])));
```

**8.** Що виведе код?

```js
let best = 0;
const depth = (n) => {
  if (!n) return 0;
  const l = depth(n.left);
  const r = depth(n.right);
  best = Math.max(best, l + r);
  return 1 + Math.max(l, r);
};
depth(fromLevels([1, 2, 3, 4, 5]));
const d1 = best;
best = 0;
depth(fromLevels([1, 2, null, 3, 4, 5, null, null, 6]));
console.log(d1, best);
```

**9.** Що виведе код?

```js
const paths = (n, prefix = []) => {
  if (!n) return [];
  const here = [...prefix, n.value];
  if (!n.left && !n.right) return [here.join("->")];
  return [...paths(n.left, here), ...paths(n.right, here)];
};
const hasPathSum = (n, target) => !!n && (!n.left && !n.right ? n.value === target : hasPathSum(n.left, target - n.value) || hasPathSum(n.right, target - n.value));
const t = fromLevels([5, 4, 8, 11, null, 13, 4, 7, 2]);
console.log(paths(t), hasPathSum(t, 22), hasPathSum(t, 26), hasPathSum(t, 18));
```

**10.** Що виведе код?

```js
const t = fromLevels([1, 2, 3, 4, 5, 6, 7]);
const zigzag = [];
let level = [t];
let leftToRight = true;
while (level.length) {
  const values = level.map((n) => n.value);
  zigzag.push(leftToRight ? values : values.reverse());
  leftToRight = !leftToRight;
  level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
}
console.log(zigzag);
```

**11.** Що виведе код?

```js
const build = (pre, ino) => {
  if (!pre.length) return null;
  const rootVal = pre[0];
  const k = ino.indexOf(rootVal);
  return node(rootVal, build(pre.slice(1, k + 1), ino.slice(0, k)), build(pre.slice(k + 1), ino.slice(k + 1)));
};
const t = build([3, 9, 20, 15, 7], [9, 3, 15, 20, 7]);
const post = (n) => (n ? [...post(n.left), ...post(n.right), n.value] : []);
console.log(post(t), t.right.left.value);
```

**12.** Що виведе код?

```js
const serialize = (n) => (n ? `${n.value},${serialize(n.left)},${serialize(n.right)}` : "#");
const deserialize = (str) => {
  const tokens = str.split(",");
  let i = 0;
  const read = () => {
    const t = tokens[i++];
    return t === "#" ? null : node(Number(t), read(), read());
  };
  return read();
};
const s = serialize(fromLevels([1, 2, 3, null, null, 4, 5]));
console.log(s, inorder(deserialize(s)), serialize(deserialize(s)) === s);
```

**13.** Що виведе код?

```js
const lca = (n, a, b) => {
  if (!n || n.value === a || n.value === b) return n;
  const l = lca(n.left, a, b);
  const r = lca(n.right, a, b);
  return l && r ? n : l ?? r;
};
const t = fromLevels([3, 5, 1, 6, 2, 0, 8, null, null, 7, 4]);
console.log(lca(t, 5, 1).value, lca(t, 7, 4).value, lca(t, 5, 4).value, lca(t, 6, 8).value);
```

### Рівень 2. Двійкові дерева пошуку

**14.** Що виведе код?

```js
const insert = (n, v) => (!n ? node(v) : v < n.value ? ((n.left = insert(n.left, v)), n) : ((n.right = insert(n.right, v)), n));
let root = null;
for (const v of [5, 3, 8, 1, 4, 9]) root = insert(root, v);
console.log(inorder(root), root.left.right.value, root.right.left);
```

**15.** Що виведе код?

```js
const insert = (n, v) => (!n ? node(v) : v < n.value ? ((n.left = insert(n.left, v)), n) : ((n.right = insert(n.right, v)), n));
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : -1);
const shapes = [[1, 2, 3, 4, 5], [3, 1, 4, 2, 5], [3, 2, 4, 1, 5], [5, 4, 3, 2, 1]].map((order) => {
  let root = null;
  for (const v of order) root = insert(root, v);
  return height(root);
});
console.log(shapes);
```

**16.** Що виведе код?

```js
const t = fromLevels([5, 1, 7, null, null, 4, 8]);
const naiveCheck = (n) => !n || ((!n.left || n.left.value < n.value) && (!n.right || n.right.value > n.value) && naiveCheck(n.left) && naiveCheck(n.right));
const check = (n, lo = -Infinity, hi = Infinity) => !n || (lo < n.value && n.value < hi && check(n.left, lo, n.value) && check(n.right, n.value, hi));
console.log(naiveCheck(t), check(t), inorder(t));
```

**17.** Що виведе код?

```js
const search = (n, v, path = []) => {
  if (!n) return [false, path];
  path.push(n.value);
  if (v === n.value) return [true, path];
  return search(v < n.value ? n.left : n.right, v, path);
};
const t = fromLevels([8, 3, 10, 1, 6, null, 14, null, null, 4, 7, 13]);
console.log(search(t, 7), search(t, 13), search(t, 5));
```

**18.** Що виведе код?

```js
const t = fromLevels([20, 10, 30, 5, 15, 25, 35]);
const successor = (root, v) => {
  let cur = root;
  let best = null;
  while (cur) {
    if (cur.value > v) {
      best = cur.value;
      cur = cur.left;
    } else cur = cur.right;
  }
  return best;
};
console.log(successor(t, 15), successor(t, 20), successor(t, 35), successor(t, 0), successor(t, 22));
```

**19.** Що виведе код?

```js
const del = (n, v) => {
  if (!n) return null;
  if (v < n.value) n.left = del(n.left, v);
  else if (v > n.value) n.right = del(n.right, v);
  else {
    if (!n.left) return n.right;
    if (!n.right) return n.left;
    let s = n.right;
    while (s.left) s = s.left;
    n.value = s.value;
    n.right = del(n.right, s.value);
  }
  return n;
};
let t = fromLevels([50, 30, 70, 20, 40, 60, 80]);
t = del(t, 20);
t = del(t, 30);
t = del(t, 50);
console.log(t.value, t.left.value, t.right.left, inorder(t));
```

**20.** Що виведе код?

```js
const kthSmallest = (root, k) => {
  const stack = [];
  let cur = root;
  while (cur || stack.length) {
    while (cur) {
      stack.push(cur);
      cur = cur.left;
    }
    cur = stack.pop();
    if (--k === 0) return cur.value;
    cur = cur.right;
  }
};
const t = fromLevels([5, 3, 6, 2, 4, null, null, 1]);
console.log(kthSmallest(t, 1), kthSmallest(t, 3), kthSmallest(t, 6), kthSmallest(t, 7));
```

**21.** Що виведе код?

```js
const rangeSum = (n, lo, hi) => {
  if (!n) return 0;
  if (n.value < lo) return rangeSum(n.right, lo, hi);
  if (n.value > hi) return rangeSum(n.left, lo, hi);
  return n.value + rangeSum(n.left, lo, hi) + rangeSum(n.right, lo, hi);
};
const t = fromLevels([10, 5, 15, 3, 7, null, 18]);
console.log(rangeSum(t, 7, 15), rangeSum(t, 0, 100), rangeSum(t, 16, 17));
```

**22.** Що виведе код?

```js
const lcaBST = (n, a, b) => {
  while (n) {
    if (a < n.value && b < n.value) n = n.left;
    else if (a > n.value && b > n.value) n = n.right;
    else return n.value;
  }
  return null;
};
const t = fromLevels([6, 2, 8, 0, 4, 7, 9, null, null, 3, 5]);
console.log(lcaBST(t, 2, 8), lcaBST(t, 2, 4), lcaBST(t, 3, 5), lcaBST(t, 7, 9), lcaBST(t, 0, 5));
```

**23.** Що виведе код?

```js
const fromSorted = (a, lo = 0, hi = a.length - 1) => {
  if (lo > hi) return null;
  const mid = (lo + hi) >> 1;
  return node(a[mid], fromSorted(a, lo, mid - 1), fromSorted(a, mid + 1, hi));
};
const t = fromSorted([1, 2, 3, 4, 5, 6, 7]);
const levels = [];
let level = [t];
while (level.length) {
  levels.push(level.map((n) => n.value));
  level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
}
console.log(levels, fromSorted([]), fromSorted([1, 2]).value);
```

**24.** Що виведе код?

```js
const insert = (n, v) => (!n ? node(v) : v < n.value ? ((n.left = insert(n.left, v)), n) : ((n.right = insert(n.right, v)), n));
let strings = null;
for (const v of ["10", "9", "100", "2"]) strings = insert(strings, v);
let numbers = null;
for (const v of [10, 9, 100, 2]) numbers = insert(numbers, v);
console.log(inorder(strings), inorder(numbers));
```

**25.** Що виведе код?

```js
const twoSumBST = (root, target) => {
  const seen = new Set();
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (!n) continue;
    if (seen.has(target - n.value)) return [target - n.value, n.value];
    seen.add(n.value);
    stack.push(n.left, n.right);
  }
  return null;
};
const t = fromLevels([5, 3, 6, 2, 4, null, 7]);
console.log(twoSumBST(t, 9), twoSumBST(t, 28), twoSumBST(t, 13));
```

**26.** Що виведе код?

```js
const t = fromLevels([4, 2, 6, 1, 3]);
const minDiff = () => {
  const vals = inorder(t);
  return Math.min(...vals.slice(1).map((v, i) => v - vals[i]));
};
const recoverSwapped = (vals) => {
  const bad = vals.map((v, i) => i).filter((i) => i > 0 && vals[i - 1] > vals[i]);
  return bad.length === 1 ? [vals[bad[0] - 1], vals[bad[0]]] : [vals[bad[0] - 1], vals[bad[1]]];
};
console.log(minDiff(), recoverSwapped([1, 6, 3, 4, 5, 2]), recoverSwapped([1, 3, 2, 4]));
```

### Рівень 3. Ітеративні обходи й глибокі дерева

**27.** Що виведе код?

```js
const preorderIter = (root) => {
  const out = [];
  const stack = root ? [root] : [];
  while (stack.length) {
    const n = stack.pop();
    out.push(n.value);
    if (n.right) stack.push(n.right);
    if (n.left) stack.push(n.left);
  }
  return out;
};
console.log(preorderIter(fromLevels([1, 2, 3, 4, 5, null, 6])), preorderIter(null));
```

**28.** Що виведе код?

```js
let chain = null;
for (let i = 0; i < 50_000; i++) chain = node(i, chain);
const heightRec = (n) => (n ? 1 + Math.max(heightRec(n.left), heightRec(n.right)) : -1);
const heightIter = (root) => {
  let h = -1;
  let level = root ? [root] : [];
  while (level.length) {
    h++;
    level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
  }
  return h;
};
try {
  heightRec(chain);
} catch (e) {
  console.log(e.name);
}
console.log(heightIter(chain));
```

**29.** Що виведе код?

```js
const morrisInorder = (root) => {
  const out = [];
  let cur = root;
  while (cur) {
    if (!cur.left) {
      out.push(cur.value);
      cur = cur.right;
    } else {
      let pre = cur.left;
      while (pre.right && pre.right !== cur) pre = pre.right;
      if (!pre.right) {
        pre.right = cur;
        cur = cur.left;
      } else {
        pre.right = null;
        out.push(cur.value);
        cur = cur.right;
      }
    }
  }
  return out;
};
const t = fromLevels([4, 2, 6, 1, 3, 5, 7]);
console.log(morrisInorder(t), inorder(t), t.left.right.right);
```

**30.** Що виведе код?

```js
const t = fromLevels([1, 2, 3, null, 5, null, 4]);
const rightView = [];
const dfs = (n, depth) => {
  if (!n) return;
  if (depth === rightView.length) rightView.push(n.value);
  dfs(n.right, depth + 1);
  dfs(n.left, depth + 1);
};
dfs(t, 0);
const leftView = [];
const dfs2 = (n, depth) => {
  if (!n) return;
  if (depth === leftView.length) leftView.push(n.value);
  dfs2(n.left, depth + 1);
  dfs2(n.right, depth + 1);
};
dfs2(t, 0);
console.log(rightView, leftView);
```

**31.** Що виведе код?

```js
const flatten = (root) => {
  let cur = root;
  while (cur) {
    if (cur.left) {
      let pre = cur.left;
      while (pre.right) pre = pre.right;
      pre.right = cur.right;
      cur.right = cur.left;
      cur.left = null;
    }
    cur = cur.right;
  }
  const out = [];
  for (let n = root; n; n = n.right) out.push(n.value);
  return out;
};
console.log(flatten(fromLevels([1, 2, 5, 3, 4, null, 6])));
```

**32.** Що виведе код?

```js
const postorderIter = (root) => {
  const out = [];
  const stack = root ? [root] : [];
  while (stack.length) {
    const n = stack.pop();
    out.push(n.value);
    if (n.left) stack.push(n.left);
    if (n.right) stack.push(n.right);
  }
  return out.reverse();
};
console.log(postorderIter(fromLevels([1, 2, 3, 4, 5, 6, 7])));
```

**33.** Що виведе код?

```js
const countNodesComplete = (root) => {
  let calls = 0;
  const count = (n) => {
    calls++;
    if (!n) return 0;
    let lh = 0;
    let rh = 0;
    for (let x = n; x; x = x.left) lh++;
    for (let x = n; x; x = x.right) rh++;
    if (lh === rh) return 2 ** lh - 1;
    return 1 + count(n.left) + count(n.right);
  };
  return [count(root), calls];
};
console.log(countNodesComplete(fromLevels(Array.from({ length: 12 }, (_, i) => i))), countNodesComplete(fromLevels(Array.from({ length: 15 }, (_, i) => i))));
```

**34.** Що виведе код?

```js
const isBalanced = (root) => {
  const h = (n) => {
    if (!n) return 0;
    const l = h(n.left);
    const r = h(n.right);
    if (l < 0 || r < 0 || Math.abs(l - r) > 1) return -1;
    return 1 + Math.max(l, r);
  };
  return h(root) >= 0;
};
console.log(isBalanced(fromLevels([3, 9, 20, null, null, 15, 7])), isBalanced(fromLevels([1, 2, 2, 3, 3, null, null, 4, 4])), isBalanced(null), isBalanced(fromLevels([1, 2, null, 3])));
```

**35.** Що виведе код?

```js
const sumRootToLeaf = (n, acc = 0) => {
  if (!n) return 0;
  const v = acc * 10 + n.value;
  return !n.left && !n.right ? v : sumRootToLeaf(n.left, v) + sumRootToLeaf(n.right, v);
};
console.log(sumRootToLeaf(fromLevels([1, 2, 3])), sumRootToLeaf(fromLevels([4, 9, 0, 5, 1])));
```

**36.** Що виведе код?

```js
const widthOfLevels = (root) => {
  let best = 0;
  let level = root ? [[root, 0]] : [];
  while (level.length) {
    const base = level[0][1];
    best = Math.max(best, level.at(-1)[1] - base + 1);
    level = level.flatMap(([n, i]) => [n.left && [n.left, 2 * (i - base)], n.right && [n.right, 2 * (i - base) + 1]].filter(Boolean));
  }
  return best;
};
console.log(widthOfLevels(fromLevels([1, 3, 2, 5, 3, null, 9])), widthOfLevels(fromLevels([1, 3, 2, 5, null, null, 9, 6, null, 7])), widthOfLevels(fromLevels([1])));
```

**37.** Що виведе код?

```js
const goodNodes = (root) => {
  let count = 0;
  const stack = [[root, -Infinity]];
  while (stack.length) {
    const [n, maxSoFar] = stack.pop();
    if (!n) continue;
    if (n.value >= maxSoFar) count++;
    const m = Math.max(maxSoFar, n.value);
    stack.push([n.left, m], [n.right, m]);
  }
  return count;
};
console.log(goodNodes(fromLevels([3, 1, 4, 3, null, 1, 5])), goodNodes(fromLevels([3, 3, null, 4, 2])), goodNodes(fromLevels([1])));
```

### Рівень 4. Питання

**38.** Чому симетричний обхід BST дає відсортовану послідовність і як це використовують?

**39.** Як видалити вузол з BST і чому для вузла з двома дітьми беруть наступника?

**40.** Як перевірити, що двійкове дерево є деревом пошуку, і чому порівняння з дітьми недостатньо?

**41.** Чому простий BST може виродитися і як цьому запобігають?

**42.** Коли обирати дерево пошуку, а коли хеш-таблицю?

**43.** Чим відрізняються обходи в глибину й у ширину і коли який потрібен?

### Рівень 5. Практика

**44.** Реалізуйте `TreeMap` — словник на BST з компаратором: `set`, `get`, `has`, `delete`, `size`, `min`, `max`, `floorKey`, `ceilingKey`, `rangeKeys(lo, hi)`, ітератор пар у порядку ключів (без рекурсії) і `height`. Перевірте проти відсортованого масиву на 3 000 випадкових операцій.

**45.** Напишіть `BSTIterator` з методами `next()` і `hasNext()`, що працює за O(1) амортизовано й O(h) пам'яті (лише стек лівого шляху), та функцію `mergeBSTs(a, b)`, що ліниво зливає два BST у відсортовану послідовність двома такими ітераторами.

**46.** Реалізуйте серіалізацію двійкового дерева у формат за рівнями (`[1,2,3,null,null,4,5]` без зайвих `null` у кінці) і десеріалізацію назад, без рекурсії. Перевірте на кількох деревах, у тому числі виродженому з 10 000 вузлів.

**47.** Напишіть `verticalOrder(root)` — групування вузлів за стовпцями (корінь — стовпець 0, лівий син — стовпець −1, правий — +1) зверху вниз; у межах одного рядка й стовпця — за зростанням значень. Поверніть масив стовпців зліва направо.

**48.** Напишіть `maxPathSum(root)` — максимальна сума значень на шляху між будь-якими двома вузлами (шлях не обов'язково проходить через корінь, значення можуть бути від'ємними) — зворотним обходом без рекурсії.

**49.** Реалізуйте BST з розмірами піддерев (`size` у кожному вузлі) з операціями `insert`, `rank(key)` (кількість ключів, менших за `key`) і `select(k)` (k-й найменший, з 0) за O(h). Перевірте проти відсортованого масиву.

**50.** Напишіть `render(root)` — текстове зображення дерева «збоку» (корінь зліва, праве піддерево вгорі, з відступами й гілками `┌──`, `└──`, вертикальними лініями `│` між братами) і застосуйте його до BST, збудованого вставками.

### Рівень 6. Глибше

**51.** Дзеркально відобразіть дерево. Як зміниться симетричний обхід дерева пошуку?

```js
const mirror = (n) => n && { k: n.k, l: mirror(n.r), r: mirror(n.l) };
const mid = (n) => (n ? [...mid(n.l), n.k, ...mid(n.r)] : []);
console.log(mid(mirror({ k: 2, l: { k: 1 }, r: { k: 3 } })));
```

**52.** Діаметр: найдовший шлях між двома вузлами в ребрах.

```js
const diameter = (root) => {
  let best = 0;
  const h = (n) => {
    if (!n) return 0;
    const a = h(n.l),
      b = h(n.r);
    best = Math.max(best, a + b);
    return 1 + Math.max(a, b);
  };
  h(root);
  return best;
};
console.log(diameter({ l: { l: {}, r: { r: {} } }, r: {} }));
```

**53.** Перетворіть дерево пошуку на двозв'язний список на місці.

```js
const toList = (root) => {
  let head = null,
    last = null;
  const go = (n) => {
    if (!n) return;
    go(n.l);
    const right = n.r;
    n.l = last;
    if (last) last.r = n;
    else head = n;
    last = n;
    go(right);
  };
  go(root);
  return head;
};
const out = [];
for (let n = toList({ k: 2, l: { k: 1 }, r: { k: 3 } }); n; n = n.r) out.push(n.k);
console.log(out);
```

**54.** Найближчий ключ до заданого числа.

```js
const closest = (n, x) => {
  let best = n.k;
  while (n) {
    if (Math.abs(n.k - x) < Math.abs(best - x)) best = n.k;
    n = x < n.k ? n.l : n.r;
  }
  return best;
};
const t = { k: 8, l: { k: 3, r: { k: 6 } }, r: { k: 12 } };
console.log(closest(t, 7.4), closest(t, 5), closest(t, 100));
```

**55.** Чи однакові два дерева за вмістом, хоч форма різна?

```js
const mid = function* (n) {
  if (n) {
    yield* mid(n.l);
    yield n.k;
    yield* mid(n.r);
  }
};
const same = (a, b) => {
  const x = mid(a),
    y = mid(b);
  for (;;) {
    const p = x.next(),
      q = y.next();
    if (p.done || q.done) return p.done && q.done;
    if (p.value !== q.value) return false;
  }
};
console.log(same({ k: 1, r: { k: 2 } }, { k: 2, l: { k: 1 } }), same({ k: 1 }, { k: 2 }));
```

**56.** Чому обрив обходу Морріса небезпечний?

**57.** Скільки форм має дерево пошуку з ключами 1..4?

```js
const c = (n) => (n < 2 ? 1 : [...Array(n).keys()].reduce((s, i) => s + c(i) * c(n - 1 - i), 0));
console.log(c(4));
```

**58.** Вузол має `enter = 4`, `leave = 9`. Скільки вузлів у його піддереві?

### Відповіді

1. `▶ 4 null [ 2, 4, 1, 3 ]`

2. `▶ 1245367 4251637 4526731`

3. `▶ -1 0 3 5`

4. `▶ [ [ 3 ], [ 9, 20 ], [ 15, 7 ] ] [ 3, 20, 7 ] [ 3, 14.5, 11 ]`

5. `▶ 3 1 2`

6. Результат:

   ```text
   ▶ [
   ▶   9, 7, 6, 4,
   ▶   3, 2, 1
   ▶ ] [
   ▶   1, 2, 3, 4,
   ▶   6, 7, 9
   ▶ ]
   ```

7. `▶ true false true false`

8. `▶ 3 4`

9. `▶ [ '5->4->11->7', '5->4->11->2', '5->8->13', '5->8->4' ] true true false`

10. `▶ [ [ 1 ], [ 3, 2 ], [ 4, 5, 6, 7 ] ]`

11. `▶ [ 9, 15, 7, 20, 3 ] 15`

12. `▶ 1,2,#,#,3,4,#,#,5,#,# [ 2, 1, 4, 3, 5 ] true`

13. `▶ 3 2 5 3`

14. `▶ [ 1, 3, 4, 5, 8, 9 ] 4 null`

15. `▶ [ 4, 2, 2, 4 ]`

16. `▶ true false [ 1, 5, 4, 7, 8 ]`

17. `▶ [ true, [ 8, 3, 6, 7 ] ] [ true, [ 8, 10, 14, 13 ] ] [ false, [ 8, 3, 6, 4 ] ]`

18. `▶ 20 25 null 5 25`

19. `▶ 60 40 null [ 40, 60, 70, 80 ]`

20. `▶ 1 3 6 undefined`

21. `▶ 32 58 0`

22. `▶ 6 2 4 8 2`

23. `▶ [ [ 4 ], [ 2, 6 ], [ 1, 3, 5, 7 ] ] null 1`

24. `▶ [ '10', '100', '2', '9' ] [ 2, 9, 10, 100 ]`

25. `▶ [ 6, 3 ] null [ 6, 7 ]`

26. `▶ 1 [ 6, 2 ] [ 3, 2 ]`

27. `▶ [ 1, 2, 4, 5, 3, 6 ] []`

28. Результат:

   ```text
   ▶ RangeError
   ▶ 49999
   ```

29. Результат:

   ```text
   ▶ [
   ▶   1, 2, 3, 4,
   ▶   5, 6, 7
   ▶ ] [
   ▶   1, 2, 3, 4,
   ▶   5, 6, 7
   ▶ ] null
   ```

30. `▶ [ 1, 3, 4 ] [ 1, 2, 5 ]`

31. `▶ [ 1, 2, 3, 4, 5, 6 ]`

32. Результат:

   ```text
   ▶ [
   ▶   4, 5, 2, 6,
   ▶   7, 3, 1
   ▶ ]
   ```

33. `▶ [ 12, 7 ] [ 15, 1 ]`

34. `▶ true false true false`

35. `▶ 25 1026`

36. `▶ 4 7 1`

37. `▶ 4 3 1`

38. Симетричний обхід для кожного вузла спочатку повністю обходить ліве піддерево, потім вузол, потім праве. За інваріантом BST усі ключі лівого піддерева менші за ключ вузла, а правого — більші, тож вузол виводиться рівно між меншими й більшими за нього ключами; за індукцією по піддеревах уся послідовність зростає. Це дає кілька прийомів: перевірка, чи дерево є BST (послідовність має строго зростати), знаходження k-го найменшого (зупинитися на k-му кроці ітеративного обходу), мінімальна різниця між ключами (сусіди в обході), відновлення дерева з двома переставленими вузлами (знайти порушення порядку), злиття двох BST (злити дві відсортовані послідовності), ітератор `for...of` по BST у порядку ключів, перетворення BST у відсортований масив чи зв'язний список за O(n).

39. Спочатку вузол знаходять звичайним пошуком. Якщо це лист — його просто прибирають, обнуливши посилання батька. Якщо в нього одна дитина — дитина займає його місце, і порядок не порушується, бо все піддерево дитини лежить по той самий бік від батька, що й видалений вузол. Якщо дітей двоє, на місце вузла потрібен ключ, більший за всі ключі лівого піддерева і менший за всі інші ключі правого. Таким ключем є наступник — мінімум правого піддерева (або симетрично попередник — максимум лівого). Ключ і значення наступника копіюють у вузол, а самого наступника видаляють з правого піддерева. Наступник не має лівої дитини (інакше він не був би мінімумом), тому його видалення зводиться до простого випадку з нулем або однією дитиною. Уся операція — O(h).

40. Інваріант BST стосується всього піддерева: кожен ключ лівого піддерева має бути меншим за ключ вузла, кожен ключ правого — більшим. Порівняння вузла лише з безпосередніми дітьми пропускає порушення глибше: наприклад, у дереві з коренем 5, правим сином 7 і онуком 4 (лівим сином 7) кожна пара «батько — дитина» впорядкована, але 4 лежить у правому піддереві 5 і менший за 5. Правильні способи: рекурсивно передавати допустимий інтервал `(lo, hi)` — для лівого сина верхня межа стає ключем батька, для правого — нижня, і кожен вузол має лежати строго всередині свого інтервалу; або виконати симетричний обхід і перевірити, що послідовність строго зростає (досить пам'ятати попередній ключ). Обидва способи — O(n) часу; перший використовує O(h) стека.

41. Форма простого BST повністю визначається порядком вставки: кожен новий ключ стає листом на шляху пошуку. Якщо ключі надходять відсортованими (а в реальних даних це часто: автоінкрементні id, часові мітки, алфавітні списки), кожен новий ключ більший за всі попередні й стає правим сином останнього — дерево перетворюється на «паличку» висоти n − 1, а пошук, вставка й видалення стають O(n), як у зв'язному списку. Запобігають цьому самобалансовані дерева, що після кожної вставки й видалення відновлюють обмеження на висоту обертаннями: AVL-дерева тримають різницю висот піддерев не більше 1 (висота ≤ 1.44 log n), червоно-чорні — правила кольорів (висота ≤ 2 log n), декартові дерева (treap) — випадкові пріоритети, splay-дерева — амортизовано, B-дерева — розщепленням вузлів. Якщо всі ключі відомі заздалегідь, ідеальне дерево можна побудувати з відсортованого масиву, беручи середину як корінь.

42. Хеш-таблиця дає пошук, вставку й видалення за O(1) у середньому, але не знає порядку ключів. Дерево пошуку (збалансоване) дає ті самі операції за O(log n), зате підтримує все, що спирається на порядок: мінімум і максимум, наступник і попередник, floor і ceil (найближчий ключ знизу чи зверху), діапазонні запити за O(log n + k), k-й за порядком (з розмірами піддерев), ітерацію в порядку ключів без сортування, злиття впорядкованих множин. Крім того, дерево має гарантовану оцінку найгіршого випадку O(log n) без періодичних перехешувань і без залежності від якості хеш-функції, а ключам потрібне лише порівняння, а не хешування. Тому хеш-таблиця — для точного пошуку за ключем (словники, кеші, множини), дерево — для впорядкованих даних (індекси баз даних з діапазонними запитами, розклади, таблиці лідерів, інтервали, планувальники за часом).

43. Обходи в глибину (прямий, симетричний, зворотний) ідуть гілкою до листа і повертаються; вони природно пишуться рекурсією або явним стеком і використовують O(h) пам'яті. Прямий обхід обробляє вузол до дітей — для копіювання, серіалізації, побудови шляхів від кореня; симетричний — для впорядкованого виведення BST; зворотний обробляє вузол після дітей — для обчислень «знизу вгору» (розміри, висоти, діаметр, видалення дерева, обчислення виразу). Обхід у ширину йде рівнями за допомогою черги і використовує O(w) пам'яті, де w — найбільша ширина рівня; він потрібен, коли важлива відстань від кореня: мінімальна глибина (можна зупинитися на першому листі), вигляд дерева справа чи зліва, середні значення рівнів, зигзаг-обхід, з'єднання сусідів на рівні, серіалізація за рівнями. Для глибоких вузьких дерев BFS економніший за пам'яттю, для широких неглибоких — DFS.

44. Один з розв'язків:

   ```js
   class TreeMap {
     #root = null;
     #size = 0;

     constructor(compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
       this.cmp = compare;
     }

     set(key, value) {
       let parent = null;
       let cur = this.#root;
       let c = 0;
       while (cur) {
         c = this.cmp(key, cur.key);
         if (c === 0) {
           cur.value = value;
           return this;
         }
         parent = cur;
         cur = c < 0 ? cur.left : cur.right;
       }
       const n = { key, value, left: null, right: null };
       if (!parent) this.#root = n;
       else if (c < 0) parent.left = n;
       else parent.right = n;
       this.#size++;
       return this;
     }

     #node(key) {
       let cur = this.#root;
       while (cur) {
         const c = this.cmp(key, cur.key);
         if (c === 0) return cur;
         cur = c < 0 ? cur.left : cur.right;
       }
       return null;
     }

     get(key) {
       return this.#node(key)?.value;
     }

     has(key) {
       return this.#node(key) !== null;
     }

     delete(key) {
       let parent = null;
       let cur = this.#root;
       while (cur && this.cmp(key, cur.key) !== 0) {
         parent = cur;
         cur = this.cmp(key, cur.key) < 0 ? cur.left : cur.right;
       }
       if (!cur) return false;
       if (cur.left && cur.right) {
         let sp = cur;
         let s = cur.right;
         while (s.left) {
           sp = s;
           s = s.left;
         }
         cur.key = s.key;
         cur.value = s.value;
         parent = sp;
         cur = s;
       }
       const child = cur.left ?? cur.right;
       if (!parent) this.#root = child;
       else if (parent.left === cur) parent.left = child;
       else parent.right = child;
       this.#size--;
       return true;
     }

     get size() {
       return this.#size;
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

     floorKey(key) {
       let cur = this.#root;
       let best;
       while (cur) {
         const c = this.cmp(key, cur.key);
         if (c === 0) return cur.key;
         if (c > 0) {
           best = cur.key;
           cur = cur.right;
         } else cur = cur.left;
       }
       return best;
     }

     ceilingKey(key) {
       let cur = this.#root;
       let best;
       while (cur) {
         const c = this.cmp(key, cur.key);
         if (c === 0) return cur.key;
         if (c < 0) {
           best = cur.key;
           cur = cur.left;
         } else cur = cur.right;
       }
       return best;
     }

     rangeKeys(lo, hi) {
       const out = [];
       const stack = [];
       let cur = this.#root;
       while (cur || stack.length) {
         while (cur) {
           stack.push(cur);
           cur = this.cmp(cur.key, lo) > 0 ? cur.left : null;
         }
         cur = stack.pop();
         if (this.cmp(cur.key, hi) > 0) break;
         if (this.cmp(cur.key, lo) >= 0) out.push(cur.key);
         cur = cur.right;
       }
       return out;
     }

     *[Symbol.iterator]() {
       const stack = [];
       let cur = this.#root;
       while (cur || stack.length) {
         while (cur) {
           stack.push(cur);
           cur = cur.left;
         }
         cur = stack.pop();
         yield [cur.key, cur.value];
         cur = cur.right;
       }
     }

     get height() {
       let h = -1;
       let level = this.#root ? [this.#root] : [];
       while (level.length) {
         h++;
         level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
       }
       return h;
     }
   }

   let seed = 31;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const tm = new TreeMap();
   const ref = new Map();
   let ok = true;
   for (let i = 0; i < 3000; i++) {
     const k = rand(500);
     if (rand(3) === 0) ok &&= tm.delete(k) === ref.delete(k);
     else {
       tm.set(k, i);
       ref.set(k, i);
     }
   }
   const keys = [...ref.keys()].sort((a, b) => a - b);
   ok &&= JSON.stringify([...tm].map(([k]) => k)) === JSON.stringify(keys);
   ok &&= tm.min() === keys[0] && tm.max() === keys.at(-1) && tm.size === ref.size;
   ok &&= tm.floorKey(250) === keys.filter((k) => k <= 250).at(-1) && tm.ceilingKey(250) === keys.find((k) => k >= 250);
   ok &&= JSON.stringify(tm.rangeKeys(100, 140)) === JSON.stringify(keys.filter((k) => k >= 100 && k <= 140));
   const words = new TreeMap((a, b) => a.localeCompare(b));
   for (const w of ["pear", "Apple", "banana", "apple"]) words.set(w, w.length);
   console.log(ok, tm.height < 30, [...words].map(([k]) => k), words.floorKey("c"), words.ceilingKey("c"));
   ```

   Перевірка:

   ```text
   ▶ true true [ 'apple', 'Apple', 'banana', 'pear' ] banana pear
   ```

45. Один з розв'язків:

   ```js
   class BSTIterator {
     #stack = [];
     constructor(root) {
       this.#pushLeft(root);
     }
     #pushLeft(n) {
       for (; n; n = n.left) this.#stack.push(n);
     }
     hasNext() {
       return this.#stack.length > 0;
     }
     peek() {
       return this.#stack.at(-1)?.value;
     }
     next() {
       const n = this.#stack.pop();
       this.#pushLeft(n.right);
       return n.value;
     }
     get stackSize() {
       return this.#stack.length;
     }
   }

   function* mergeBSTs(a, b) {
     const ia = new BSTIterator(a);
     const ib = new BSTIterator(b);
     while (ia.hasNext() || ib.hasNext()) {
       if (!ib.hasNext() || (ia.hasNext() && ia.peek() <= ib.peek())) yield ia.next();
       else yield ib.next();
     }
   }

   const fromSorted = (arr, lo = 0, hi = arr.length - 1) => (lo > hi ? null : node(arr[(lo + hi) >> 1], fromSorted(arr, lo, ((lo + hi) >> 1) - 1), fromSorted(arr, ((lo + hi) >> 1) + 1, hi)));
   const big = fromSorted(Array.from({ length: 1023 }, (_, i) => i));
   const it = new BSTIterator(big);
   let maxStack = 0;
   let count = 0;
   while (it.hasNext()) {
     maxStack = Math.max(maxStack, it.stackSize);
     it.next();
     count++;
   }
   const merged = [...mergeBSTs(fromLevels([4, 2, 6, 1, 3]), fromLevels([5, 0, 8, null, null, 7]))];
   console.log(count, maxStack, merged, [...mergeBSTs(null, fromLevels([1]))]);
   ```

   Перевірка:

   ```text
   ▶ 1023 10 [
   ▶   0, 1, 2, 3, 4,
   ▶   5, 6, 7, 8
   ▶ ] [ 1 ]
   ```

46. Один з розв'язків:

   ```js
   function serialize(root) {
     const out = [];
     const queue = [root];
     for (let h = 0; h < queue.length; h++) {
       const n = queue[h];
       if (n) {
         out.push(n.value);
         queue.push(n.left, n.right);
       } else out.push(null);
     }
     while (out.length && out.at(-1) === null) out.pop();
     return JSON.stringify(out);
   }

   function deserialize(str) {
     return fromLevels(JSON.parse(str));
   }

   const cases = ["[1,2,3,null,null,4,5]", "[]", "[1]", "[5,4,8,11,null,13,4,7,2,null,null,null,1]"];
   const roundTrips = cases.map((c) => serialize(deserialize(c)) === c);
   let chain = null;
   for (let i = 9999; i >= 0; i--) chain = node(i, null, chain);
   const s = serialize(chain);
   const back = deserialize(s);
   let depth = 0;
   for (let n = back; n; n = n.right) depth++;
   console.log(roundTrips, s.length > 10000, depth, serialize(back) === s);
   ```

   Перевірка:

   ```text
   ▶ [ true, true, true, true ] true 10000 true
   ```

47. Один з розв'язків:

   ```js
   function verticalOrder(root) {
     if (!root) return [];
     const entries = [];
     const queue = [[root, 0, 0]];
     for (let h = 0; h < queue.length; h++) {
       const [n, row, col] = queue[h];
       entries.push([col, row, n.value]);
       if (n.left) queue.push([n.left, row + 1, col - 1]);
       if (n.right) queue.push([n.right, row + 1, col + 1]);
     }
     entries.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
     const columns = new Map();
     for (const [col, , value] of entries) {
       if (!columns.has(col)) columns.set(col, []);
       columns.get(col).push(value);
     }
     return [...columns.values()];
   }

   console.log(verticalOrder(fromLevels([3, 9, 20, null, null, 15, 7])), verticalOrder(fromLevels([1, 2, 3, 4, 6, 5, 7])), verticalOrder(null));
   ```

   Перевірка:

   ```text
   ▶ [ [ 9 ], [ 3, 15 ], [ 20 ], [ 7 ] ] [ [ 4 ], [ 2 ], [ 1, 5, 6 ], [ 3 ], [ 7 ] ] []
   ```

48. Один з розв'язків:

   ```js
   function maxPathSum(root) {
     const gain = new Map();
     let best = -Infinity;
     const stack = [[root, false]];
     while (stack.length) {
       const [n, visited] = stack.pop();
       if (!n) continue;
       if (!visited) {
         stack.push([n, true], [n.right, false], [n.left, false]);
         continue;
       }
       const l = Math.max(0, gain.get(n.left) ?? 0);
       const r = Math.max(0, gain.get(n.right) ?? 0);
       best = Math.max(best, n.value + l + r);
       gain.set(n, n.value + Math.max(l, r));
     }
     return best;
   }

   console.log(maxPathSum(fromLevels([1, 2, 3])), maxPathSum(fromLevels([-10, 9, 20, null, null, 15, 7])), maxPathSum(fromLevels([-3])), maxPathSum(fromLevels([2, -1, -2])), maxPathSum(fromLevels([5, 4, 8, 11, null, 13, 4, 7, 2, null, null, null, 1])));
   ```

   Перевірка:

   ```text
   ▶ 6 42 -3 2 48
   ```

49. Один з розв'язків:

   ```js
   class OrderStatisticBST {
     root = null;

     static #size(n) {
       return n ? n.size : 0;
     }

     insert(key) {
       const path = [];
       let cur = this.root;
       while (cur) {
         if (key === cur.key) return false;
         path.push(cur);
         cur = key < cur.key ? cur.left : cur.right;
       }
       const n = { key, left: null, right: null, size: 1 };
       const parent = path.at(-1);
       if (!parent) this.root = n;
       else if (key < parent.key) parent.left = n;
       else parent.right = n;
       for (const p of path) p.size++;
       return true;
     }

     rank(key) {
       let r = 0;
       let cur = this.root;
       while (cur) {
         if (key <= cur.key) cur = cur.left;
         else {
           r += OrderStatisticBST.#size(cur.left) + 1;
           cur = cur.right;
         }
       }
       return r;
     }

     select(k) {
       let cur = this.root;
       while (cur) {
         const leftSize = OrderStatisticBST.#size(cur.left);
         if (k < leftSize) cur = cur.left;
         else if (k === leftSize) return cur.key;
         else {
           k -= leftSize + 1;
           cur = cur.right;
         }
       }
       return undefined;
     }
   }

   let seed = 77;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const t = new OrderStatisticBST();
   const set = new Set();
   for (let i = 0; i < 2000; i++) {
     const k = rand(5000);
     t.insert(k);
     set.add(k);
   }
   const sorted = [...set].sort((a, b) => a - b);
   const selectOk = sorted.every((k, i) => t.select(i) === k);
   const rankOk = [0, 1, 2500, 4999, 5000].every((q) => t.rank(q) === sorted.filter((k) => k < q).length);
   console.log(selectOk, rankOk, t.root.size === sorted.length, t.select(sorted.length), t.select(0) === sorted[0]);
   ```

   Перевірка:

   ```text
   ▶ true true true undefined true
   ```

50. Один з розв'язків:

   ```js
   function render(root) {
     const out = [];
     const walk = (n, prefix, side) => {
       if (!n) return;
       const isRoot = side === null;
       walk(n.right, isRoot ? "" : prefix + (side === "right" ? "    " : "│   "), "right");
       out.push(`${prefix}${isRoot ? "" : side === "right" ? "┌── " : "└── "}${n.value}`);
       walk(n.left, isRoot ? "" : prefix + (side === "right" ? "│   " : "    "), "left");
     };
     walk(root, "", null);
     return out.join("\n");
   }

   const insert = (n, v) => (!n ? node(v) : v < n.value ? ((n.left = insert(n.left, v)), n) : ((n.right = insert(n.right, v)), n));
   let root = null;
   for (const v of [8, 3, 10, 1, 6, 14, 4, 7, 13]) root = insert(root, v);
   console.log(render(root));
   ```

   Перевірка:

   ```text
   ▶     ┌── 14
   ▶     │   └── 13
   ▶ ┌── 10
   ▶ 8
   ▶ │       ┌── 7
   ▶ │   ┌── 6
   ▶ │   │   └── 4
   ▶ └── 3
   ▶     └── 1
   ```

51. `▶ [ 3, 2, 1 ]`

52. `▶ 4`

   Шлях має найвищу точку; у ній він складається з двох найглибших гілок. Одна функція повертає висоту, а відповідь збирає збоку.

53. `▶ [ 1, 2, 3 ]`

54. `▶ 8 6 12`

55. `▶ true false`

56. Нитки — справжні посилання дерева. Не прибрані, вони утворюють цикли, і наступний обхід може не завершитися. Довести обхід до кінця обов'язково.

57. `▶ 14`

   Обираємо корінь: ліворуч `i` ключів, праворуч `n − 1 − i`, форми множаться.

58. П'ять разом із ним: `leave − enter`.
