# Червоно-чорне дерево

**Червоно-чорне дерево** — самобалансоване двійкове дерево пошуку, у якому кожен вузол має один додатковий біт — **колір**. П'ять простих правил про кольори гарантують, що найдовший шлях від кореня до листа щонайбільше вдвічі довший за найкоротший, тож висота не перевищує `2 · log₂(n + 1)`. Баланс у червоно-чорному дереві слабший, ніж в AVL ([BinaryTree-AVL.md](BinaryTree-AVL.md)), зате вставка виконує не більше двох обертань, а видалення — не більше трьох; усе інше — перефарбування. Тому саме червоно-чорні дерева стоять за `std::map` і `std::set` у C++, `TreeMap` і `TreeSet` у Java, бакетами `HashMap` у Java 8+ при колізіях, планувальником CFS та картами пам'яті в ядрі Linux. Базові операції BST розібрано в [BinaryTree.md](BinaryTree.md).

Пов'язані нотатки: [BinaryTree.md](BinaryTree.md), [BinaryTree-AVL.md](BinaryTree-AVL.md), [B-Tree.md](../B-Tree/B-Tree.md), [HashTable.md](../HashTable/HashTable.md), [SkipList.md](../SkipList/SkipList.md), [Map.md](../Map/Map.md).

## 1. П'ять правил

1. Кожен вузол червоний або чорний.
2. Корінь чорний.
3. Усі листи — `NIL`-вузли (порожні посилання) — чорні.
4. Червоний вузол не має червоних дітей (два червоні поспіль заборонено).
5. Для кожного вузла всі шляхи від нього вниз до листів `NIL` містять однакову кількість чорних вузлів — **чорну висоту** `bh`.

```text
                 13B
              /       \
            8R         17R
           /  \       /   \
         1B    11B  15B    25B
           \               /  \
           6R            22R  27R
```

Тут чорна висота кореня — 2 (не рахуючи сам вузол, рахуючи `NIL`): будь-який шлях вниз проходить два чорні вузли й `NIL`.

## 2. Чому висота O(log n)

- Піддерево з чорною висотою `bh` містить щонайменше `2^bh − 1` внутрішніх вузлів (індукція: обидва піддерева мають чорну висоту не менше `bh − 1`).
- Через правило 4 на будь-якому шляху хоча б половина вузлів чорна, тож `bh ≥ h / 2`.
- Отже `n ≥ 2^(h/2) − 1`, тобто `h ≤ 2 · log₂(n + 1)`.

Найдовший шлях — чергування червоних і чорних, найкоротший — лише чорні; відношення не перевищує 2. AVL обмежує висоту суворіше (`1.44 · log₂ n`), але платить за це частішими обертаннями.

## 3. Реалізація

Класична реалізація з підручника Кормена (CLRS) використовує один спільний **вузол-вартовий** `NIL` замість `null`: у нього є колір (чорний) і поле `parent`, тож у коді не треба перевіряти «а чи є дитина». Вузли зберігають посилання на батька — виправлення після вставки й видалення йдуть знизу вгору.

```js
class RBTree {
  NIL = { key: undefined, color: "B", left: null, right: null, parent: null };
  root = this.NIL;
  size = 0;
  rotations = 0;

  #rotateLeft(x) {
    const y = x.right;
    x.right = y.left;
    if (y.left !== this.NIL) y.left.parent = x;
    y.parent = x.parent;
    if (x.parent === this.NIL) this.root = y;
    else if (x === x.parent.left) x.parent.left = y;
    else x.parent.right = y;
    y.left = x;
    x.parent = y;
    this.rotations++;
  }

  #rotateRight(x) {
    const y = x.left;
    x.left = y.right;
    if (y.right !== this.NIL) y.right.parent = x;
    y.parent = x.parent;
    if (x.parent === this.NIL) this.root = y;
    else if (x === x.parent.right) x.parent.right = y;
    else x.parent.left = y;
    y.right = x;
    x.parent = y;
    this.rotations++;
  }

  find(key) {
    let n = this.root;
    while (n !== this.NIL && n.key !== key) n = key < n.key ? n.left : n.right;
    return n === this.NIL ? null : n;
  }

  has(key) {
    return this.find(key) !== null;
  }

  insert(key) {
    let parent = this.NIL;
    let cur = this.root;
    while (cur !== this.NIL) {
      parent = cur;
      if (key === cur.key) return false;
      cur = key < cur.key ? cur.left : cur.right;
    }
    const z = { key, color: "R", left: this.NIL, right: this.NIL, parent };
    if (parent === this.NIL) this.root = z;
    else if (key < parent.key) parent.left = z;
    else parent.right = z;
    this.size++;
    this.#insertFix(z);
    return true;
  }

  #insertFix(z) {
    while (z.parent.color === "R") {
      const gp = z.parent.parent;
      if (z.parent === gp.left) {
        const uncle = gp.right;
        if (uncle.color === "R") {
          z.parent.color = "B";
          uncle.color = "B";
          gp.color = "R";
          z = gp;
        } else {
          if (z === z.parent.right) {
            z = z.parent;
            this.#rotateLeft(z);
          }
          z.parent.color = "B";
          z.parent.parent.color = "R";
          this.#rotateRight(z.parent.parent);
        }
      } else {
        const uncle = gp.left;
        if (uncle.color === "R") {
          z.parent.color = "B";
          uncle.color = "B";
          gp.color = "R";
          z = gp;
        } else {
          if (z === z.parent.left) {
            z = z.parent;
            this.#rotateRight(z);
          }
          z.parent.color = "B";
          z.parent.parent.color = "R";
          this.#rotateLeft(z.parent.parent);
        }
      }
    }
    this.root.color = "B";
  }

  #transplant(u, v) {
    if (u.parent === this.NIL) this.root = v;
    else if (u === u.parent.left) u.parent.left = v;
    else u.parent.right = v;
    v.parent = u.parent;
  }

  delete(key) {
    const z = this.find(key);
    if (!z) return false;
    let y = z;
    let yColor = y.color;
    let x;
    if (z.left === this.NIL) {
      x = z.right;
      this.#transplant(z, z.right);
    } else if (z.right === this.NIL) {
      x = z.left;
      this.#transplant(z, z.left);
    } else {
      y = z.right;
      while (y.left !== this.NIL) y = y.left;
      yColor = y.color;
      x = y.right;
      if (y.parent === z) x.parent = y;
      else {
        this.#transplant(y, y.right);
        y.right = z.right;
        y.right.parent = y;
      }
      this.#transplant(z, y);
      y.left = z.left;
      y.left.parent = y;
      y.color = z.color;
    }
    this.size--;
    if (yColor === "B") this.#deleteFix(x);
    return true;
  }

  #deleteFix(x) {
    while (x !== this.root && x.color === "B") {
      if (x === x.parent.left) {
        let w = x.parent.right;
        if (w.color === "R") {
          w.color = "B";
          x.parent.color = "R";
          this.#rotateLeft(x.parent);
          w = x.parent.right;
        }
        if (w.left.color === "B" && w.right.color === "B") {
          w.color = "R";
          x = x.parent;
        } else {
          if (w.right.color === "B") {
            w.left.color = "B";
            w.color = "R";
            this.#rotateRight(w);
            w = x.parent.right;
          }
          w.color = x.parent.color;
          x.parent.color = "B";
          w.right.color = "B";
          this.#rotateLeft(x.parent);
          x = this.root;
        }
      } else {
        let w = x.parent.left;
        if (w.color === "R") {
          w.color = "B";
          x.parent.color = "R";
          this.#rotateRight(x.parent);
          w = x.parent.left;
        }
        if (w.right.color === "B" && w.left.color === "B") {
          w.color = "R";
          x = x.parent;
        } else {
          if (w.left.color === "B") {
            w.right.color = "B";
            w.color = "R";
            this.#rotateLeft(w);
            w = x.parent.left;
          }
          w.color = x.parent.color;
          x.parent.color = "B";
          w.left.color = "B";
          this.#rotateRight(x.parent);
          x = this.root;
        }
      }
    }
    x.color = "B";
  }

  *[Symbol.iterator]() {
    const stack = [];
    let n = this.root;
    while (n !== this.NIL || stack.length) {
      while (n !== this.NIL) {
        stack.push(n);
        n = n.left;
      }
      n = stack.pop();
      yield n.key;
      n = n.right;
    }
  }

  get height() {
    const h = (n) => (n === this.NIL ? 0 : 1 + Math.max(h(n.left), h(n.right)));
    return h(this.root);
  }

  validate() {
    if (this.root.color !== "B") return "red root";
    const check = (n, lo, hi) => {
      if (n === this.NIL) return 1;
      if (!((lo === null || lo < n.key) && (hi === null || n.key < hi))) throw new Error(`order at ${n.key}`);
      if (n.color === "R" && (n.left.color === "R" || n.right.color === "R")) throw new Error(`red-red at ${n.key}`);
      if (n.left !== this.NIL && n.left.parent !== n) throw new Error(`parent at ${n.left.key}`);
      if (n.right !== this.NIL && n.right.parent !== n) throw new Error(`parent at ${n.right.key}`);
      const l = check(n.left, lo, n.key);
      const r = check(n.right, n.key, hi);
      if (l !== r) throw new Error(`black height at ${n.key}`);
      return l + (n.color === "B" ? 1 : 0);
    };
    try {
      return `ok bh=${check(this.root, null, null) - 1}`;
    } catch (e) {
      return e.message;
    }
  }

  show() {
    const out = [];
    let level = this.root === this.NIL ? [] : [this.root];
    while (level.length) {
      out.push(level.map((n) => `${n.key}${n.color}`).join(" "));
      level = level.flatMap((n) => [n.left, n.right].filter((c) => c !== this.NIL));
    }
    return out;
  }
}
const rb = (keys) => {
  const t = new RBTree();
  for (const k of keys) t.insert(k);
  return t;
};
```

`show()` повертає рядки за рівнями (`13B` — ключ 13, чорний), `validate()` — `ok bh=…` або опис першого порушення.

```js
const t = rb([13, 8, 17, 1, 11, 15, 25, 6, 22, 27]);
console.log(t.show(), t.validate(), t.height, t.rotations);
```

```text
▶ [ '13B', '8R 17R', '1B 11B 15B 25B', '6R 22R 27R' ] ok bh=2 4 0
```

## 4. Вставка

Новий вузол вставляється як у звичайний BST і фарбується в **червоний** — так чорна висота не змінюється (правило 5 не порушується), а порушитися може лише правило 4 (червоний батько) або 2 (новий вузол — корінь). Виправлення залежить від кольору **дядька** — брата батька:

| Випадок | Умова | Дія |
|---|---|---|
| 1 | дядько червоний | перефарбувати батька й дядька в чорний, діда — в червоний; продовжити з діда |
| 2 | дядько чорний, вузол — «внутрішній» онук (трикутник) | поворот навколо батька, перетворює на випадок 3 |
| 3 | дядько чорний, вузол — «зовнішній» онук (лінія) | батько → чорний, дід → червоний, поворот навколо діда; кінець |

Випадок 1 може підніматися до кореня (O(log n) перефарбувань), але обертань загалом щонайбільше два: випадки 2 і 3 завершують виправлення. Наприкінці корінь завжди перефарбовується в чорний.

```js
const t = new RBTree();
const trace = [];
for (const k of [10, 20, 30, 15, 25, 5, 1]) {
  t.insert(k);
  trace.push(`${k}: ${t.show().join(" | ")} (rot ${t.rotations})`);
}
console.log(trace.join("\n"));
```

```text
▶ 10: 10B (rot 0)
▶ 20: 10B | 20R (rot 0)
▶ 30: 20B | 10R 30R (rot 1)
▶ 15: 20B | 10B 30B | 15R (rot 1)
▶ 25: 20B | 10B 30B | 15R 25R (rot 1)
▶ 5: 20B | 10B 30B | 5R 15R 25R (rot 1)
▶ 1: 20B | 10R 30B | 5B 15B 25R | 1R (rot 1)
```

- `10` — корінь, перефарбовується в чорний.
- `20` — червоний син чорного: нічого робити.
- `30` — батько 20 червоний, дядько (`NIL`) чорний, лінія праворуч → лівий поворот навколо 10.
- `15` — дядько 30 червоний → перефарбування, 20 стає червоним, але це корінь → знову чорний.
- `25` і `5` — їхні батьки (30 і 10) чорні: нічого робити.
- `1` — батько 5 червоний, дядько 15 теж червоний → перефарбування: 5 і 15 стають чорними, 10 — червоним; батько 10 (корінь 20) чорний, тож виправлення завершено без обертань.

Трикутник (два обертання) видно на вставці `30, 10, 20`: 20 — правий син лівого сина, тож спершу лівий поворот навколо 10, потім правий навколо 30.

## 5. Видалення

Видалення складніше. Спершу звичайне видалення BST: вузол з двома дітьми замінюється наступником. Якщо фізично прибраний вузол (`y`) був **червоним**, жодне правило не порушується. Якщо **чорним** — на шляху через його місце бракує одного чорного вузла; вузол `x`, що зайняв місце, вважається «подвійно чорним», і виправлення розглядає його **брата** `w`:

| Випадок | Умова | Дія |
|---|---|---|
| 1 | брат червоний | перефарбувати і повернути навколо батька — зводиться до випадків 2–4 |
| 2 | брат чорний, обидва його сини чорні | брат → червоний, «подвійна чорнота» піднімається до батька |
| 3 | брат чорний, ближній син червоний, дальній чорний | поворот навколо брата — зводиться до випадку 4 |
| 4 | брат чорний, дальній син червоний | перефарбувати, поворот навколо батька; кінець |

Обертань щонайбільше три (1, 3, 4); випадок 2 може підніматися до кореня, але лише перефарбовує.

```js
const t = rb([10, 5, 15, 1, 7, 12, 20, 6]);
const steps = [t.show().join(" | ")];
for (const k of [1, 10, 15]) {
  t.delete(k);
  steps.push(`-${k}: ${t.show().join(" | ")} ${t.validate()}`);
}
console.log(steps.join("\n"));
```

```text
▶ 10B | 5R 15B | 1B 7B 12R 20R | 6R
▶ -1: 10B | 6R 15B | 5B 7B 12R 20R ok bh=2
▶ -10: 12B | 6R 15B | 5B 7B 20R ok bh=2
▶ -15: 12B | 6R 20B | 5B 7B ok bh=2
```

## 6. Зв'язок з 2-3-4 і 2-3 деревами

Червоно-чорне дерево — це **двійкове кодування 2-3-4 дерева** (B-дерева порядку 4, [B-Tree.md](../B-Tree/B-Tree.md)). Чорний вузол разом з його червоними дітьми — один вузол 2-3-4 дерева з 1, 2 або 3 ключами. Тоді:

- правило 4 означає, що «великий» вузол має не більше трьох ключів;
- правило 5 означає, що всі листи 2-3-4 дерева на однаковій глибині — а 2-3-4 дерево завжди ідеально збалансоване за висотою;
- випадок 1 вставки (перефарбування) — розщеплення переповненого вузла з підняттям середнього ключа вгору;
- обертання — перестановка ключів усередині одного «великого» вузла.

**Ліворуч-орієнтоване червоно-чорне дерево** (LLRB, Седжвік, 2008) додає правило «червоні посилання лише ліворуч». Тоді воно відповідає 2-3 дереву і вставка вміщується в кілька рядків:

```js
const isRed = (n) => n !== null && n.red;
const rotL = (h) => {
  const x = h.right;
  h.right = x.left;
  x.left = h;
  x.red = h.red;
  h.red = true;
  return x;
};
const rotR = (h) => {
  const x = h.left;
  h.left = x.right;
  x.right = h;
  x.red = h.red;
  h.red = true;
  return x;
};
const flip = (h) => {
  h.red = !h.red;
  h.left.red = !h.left.red;
  h.right.red = !h.right.red;
};
const llrbInsert = (root, key) => {
  const ins = (h) => {
    if (!h) return { key, red: true, left: null, right: null };
    if (key < h.key) h.left = ins(h.left);
    else if (key > h.key) h.right = ins(h.right);
    if (isRed(h.right) && !isRed(h.left)) h = rotL(h);
    if (isRed(h.left) && isRed(h.left.left)) h = rotR(h);
    if (isRed(h.left) && isRed(h.right)) flip(h);
    return h;
  };
  const r = ins(root);
  r.red = false;
  return r;
};
const llrbShow = (root) => {
  const out = [];
  let level = root ? [root] : [];
  while (level.length) {
    out.push(level.map((n) => `${n.key}${n.red ? "R" : "B"}`).join(" "));
    level = level.flatMap((n) => [n.left, n.right].filter(Boolean));
  }
  return out;
};
```

```js
let root = null;
for (let k = 1; k <= 7; k++) root = llrbInsert(root, k);
console.log(llrbShow(root), rb([1, 2, 3, 4, 5, 6, 7]).show());
```

```text
▶ [ '4B', '2B 6B', '1B 3B 5B 7B' ] [ '2B', '1B 4R', '3B 6B', '5R 7R' ]
```

Три рядки балансування: «червоне праворуч → поворот ліворуч», «два червоні поспіль ліворуч → поворот праворуч», «обидва сини червоні → перефарбувати» (розщеплення 4-вузла).

## 7. Порівняння

| | Червоно-чорне | AVL | B-дерево | Skip list |
|---|---|---|---|---|
| висота | ≤ 2 log₂(n+1) | ≤ 1.44 log₂ n | log_t n | O(log n) очікувано |
| обертань на вставку | ≤ 2 | ≤ 2 | — (розщеплення) | — |
| обертань на видалення | ≤ 3 | до O(log n) | — (злиття) | — |
| додаткова пам'ять | 1 біт | висота | — | у середньому 1 посилання |
| де | `std::map`, `TreeMap`, Linux | словники для читання | диски, бази даних | Redis, LevelDB, конкурентні структури |

Обидва збалансовані дерева мають O(log n) на пошук, вставку й видалення; червоно-чорне — менше роботи на зміну, AVL — коротший пошук. У JavaScript немає вбудованого впорядкованого словника: `Map` і `Set` — хеш-таблиці з порядком вставки ([Map.md](../Map/Map.md)), тож для впорядкованих даних беруть бібліотеку або пишуть дерево самі.

## 8. Вставка на десять рядків: функційна версія

Класичний код має шість дзеркальних випадків. Кріс Окасакі помітив: якщо не змінювати вузли, а **будувати нові**, усі чотири погані конфігурації перетворюються на **одну** добру.

```js
const make = (color, left, key, right) => ({ color, left, key, right });
const red = (n) => n?.color === "R";
const balance = (color, left, key, right) => {
  if (color === "B") {
    if (red(left) && red(left.left)) return make("R", make("B", left.left.left, left.left.key, left.left.right), left.key, make("B", left.right, key, right));
    if (red(left) && red(left.right)) return make("R", make("B", left.left, left.key, left.right.left), left.right.key, make("B", left.right.right, key, right));
    if (red(right) && red(right.left)) return make("R", make("B", left, key, right.left.left), right.left.key, make("B", right.left.right, right.key, right.right));
    if (red(right) && red(right.right)) return make("R", make("B", left, key, right.left), right.key, make("B", right.right.left, right.right.key, right.right.right));
  }
  return make(color, left, key, right);
};
const insert = (root, key) => {
  const go = (n) => {
    if (!n) return make("R", null, key, null);
    if (key < n.key) return balance(n.color, go(n.left), n.key, n.right);
    if (key > n.key) return balance(n.color, n.left, n.key, go(n.right));
    return n;
  };
  const { left, key: top, right } = go(root);
  return make("B", left, top, right);
};
const show = (n) => (n ? `(${show(n.left)}${n.key}${n.color === "R" ? "*" : ""}${show(n.right)})` : "");
const blackHeight = (n) => {
  if (!n) return 1;
  const a = blackHeight(n.left);
  const b = blackHeight(n.right);
  if (a !== b || a === 0 || (red(n) && (red(n.left) || red(n.right)))) return 0;
  return a + (n.color === "B" ? 1 : 0);
};
const versions = [null];
for (const key of [1, 2, 3, 4, 5, 6, 7, 8]) versions.push(insert(versions.at(-1), key));
for (const i of [3, 5, 8]) console.log(show(versions[i]));
let big = null;
for (let i = 0; i < 10_000; i++) big = insert(big, i);
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);
console.log("black height", blackHeight(big), "height", height(big), "limit", Math.floor(2 * Math.log2(10_001)));
```

```text
▶ ((1)2(3))
▶ ((1)2((3)4*(5)))
▶ (((1)2(3))4((5)6(7(8*))))
▶ black height 14 height 18 limit 26
```

Прочитайте чотири гілки так: «чорний дід, червоний син, червоний онук» — три ключі `a < b < c` і чотири піддерева між ними. Результат завжди той самий: **`b` червоний нагорі, `a` і `c` чорні обабіч**. Червоне піднялося на рівень вище, і там розберуться з ним знову.

А ще всі дев'ять версій дерева живі: старі вузли ніхто не змінював. Це **персистентна** структура ([Persistent.md](../Persistent/Persistent.md)).

## 9. Звідки взялися кольори: вставка у 2-3-4 дерево

Щоб правила не здавалися вигадкою, подивімося на дерево, з якого вони вийшли. Вузол має 1–3 ключі, усі листи на одній глибині. Чорний вузол разом зі своїми червоними дітьми — це **один** такий вузол:

```js
const insert234 = (root, key) => {
  const split = ({ keys, children }) => ({
    keys: [keys[1]],
    children: [{ keys: [keys[0]], children: children.slice(0, 2) }, { keys: [keys[2]], children: children.slice(2) }],
  });
  if (root.keys.length === 3) root = split(root);
  let node = root;
  while (node.children.length) {
    let i = node.keys.filter((k) => k < key).length;
    if (node.children[i].keys.length === 3) {
      const { keys, children } = split(node.children[i]);
      node.keys.splice(i, 0, keys[0]);
      node.children.splice(i, 1, ...children);
      if (key > node.keys[i]) i++;
    }
    node = node.children[i];
  }
  node.keys.push(key);
  node.keys.sort((a, b) => a - b);
  return root;
};
const show = ({ keys, children }) => (children.length ? `[${children.flatMap((child, i) => (i ? [keys[i - 1], show(child)] : [show(child)])).join(" ")}]` : keys.join("·"));
const toRedBlack = ({ keys, children }) => {
  const kids = children.map(toRedBlack);
  const at = (i) => kids[i] ?? "";
  if (keys.length === 1) return `(${at(0)}${keys[0]}${at(1)})`;
  if (keys.length === 2) return `((${at(0)}${keys[0]}*${at(1)})${keys[1]}${at(2)})`;
  return `((${at(0)}${keys[0]}*${at(1)})${keys[1]}(${at(2)}${keys[2]}*${at(3)}))`;
};
let root = { keys: [], children: [] };
for (let key = 1; key <= 10; key++) root = insert234(root, key);
console.log(show(root));
console.log(toRedBlack(root));
```

```text
▶ [[1 2 3] 4 [5 6 7 8 9·10]]
▶ (((1)2(3))4(((5)6*(7))8((9*)10)))
```

| 2-3-4 дерево | Червоно-чорне |
|---|---|
| у вузлі до трьох ключів | червоний не має червоних дітей |
| усі листи на одній глибині | однакова кількість чорних на шляхах |
| розщепити повний вузол | перефарбувати батька й дядька |
| у вузлі ще є місце | обертання |

Дерево росте **від кореня**, а не від листя: глибина збільшується, лише коли розщеплюється корінь. Тому вона для всіх однакова.

## 10. Найвище можливе дерево

Чи досяжна межа `2·log₂(n + 1)`? Побудуймо найгірше: один шлях чергує кольори, усе решта — лише чорне й мінімальне.

```js
const perfect = (h) => (h === 0 ? null : { color: "B", left: perfect(h - 1), right: perfect(h - 1) });
const tallest = (black) => {
  if (black === 0) return null;
  const redChild = { color: "R", left: perfect(black - 1), right: tallest(black - 1) };
  return { color: "B", left: perfect(black - 1), right: redChild };
};
const size = (n) => (n ? 1 + size(n.left) + size(n.right) : 0);
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);
for (const black of [2, 4, 8, 12]) {
  const tree = tallest(black);
  console.log(`n=${size(tree)} height=${height(tree)} limit=${(2 * Math.log2(size(tree) + 1)).toFixed(1)} ideal=${Math.ceil(Math.log2(size(tree) + 1))}`);
}
```

```text
▶ n=6 height=4 limit=5.6 ideal=3
▶ n=30 height=8 limit=9.9 ideal=5
▶ n=510 height=16 limit=18.0 ideal=9
▶ n=8190 height=24 limit=26.0 ideal=13
```

Удвічі вище за ідеальне — і вище не буває. На практиці, з випадковими ключами, середній шлях близький до `1,0·log₂ n`: найгірший випадок треба будувати навмисно.

## Кілька способів зрозуміти

**1. Як правило про шляхи.** Чорні вузли задають «справжню» висоту — вона однакова на всіх шляхах. Червоні вузли — «вставки», що дозволяють шляху бути довшим, але не більше ніж удвічі, бо два червоні поспіль заборонені. Дерево балансується не за висотою, а за чорною висотою.

**2. Як закодоване 2-3-4 дерево.** Чорний вузол з червоними дітьми — один вузол з кількома ключами. 2-3-4 дерево завжди ідеально збалансоване; червоно-чорне — лише спосіб зберігати його в двійкових вузлах. Перефарбування — розщеплення, обертання — переупорядкування всередині вузла.

**3. Як ліниве балансування.** AVL відновлює майже ідеальний баланс після кожної зміни, червоно-чорне — лише стільки, скільки треба для гарантії ×2. Менше роботи на вставку й видалення — трохи довший пошук.

**4. Як скінченний автомат випадків.** Виправлення після вставки — три випадки за кольором дядька і формою (лінія чи трикутник), після видалення — чотири за кольором брата і його синів. Кожен випадок або завершує роботу обертанням, або перефарбовує й піднімає проблему на рівень вище.

### Ключовий приклад: найближчий більший ключ — трьома способами

Тарифи за вагою: до 1, 5, 10, 30 кг. Який підходить для 7?

```js
const tariffs = new Map([[10, 90], [1, 40], [30, 150], [5, 60]]);

const scan = (weight) => {
  let best = null;
  for (const limit of tariffs.keys()) if (limit >= weight && (best === null || limit < best)) best = limit;
  return best;
};

const limits = [...tariffs.keys()].sort((a, b) => a - b);
const binary = (weight) => {
  let low = 0;
  let high = limits.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (limits[middle] < weight) low = middle + 1;
    else high = middle;
  }
  return limits[low] ?? null;
};

const node = (key, color, left = null, right = null) => ({ key, color, left, right });
const root = node(5, "B", node(1, "B"), node(10, "B", null, node(30, "R")));
const inTree = (weight) => {
  let best = null;
  for (let n = root; n; ) {
    if (n.key >= weight) {
      best = n.key;
      n = n.left;
    } else n = n.right;
  }
  return best;
};
for (const find of [scan, binary, inTree]) console.log(find.name.padEnd(7), [7, 5, 0, 31].map((w) => tariffs.get(find(w)) ?? "none").join(" "));
```

```text
▶ scan    90 60 40 none
▶ binary  90 60 40 none
▶ inTree  90 60 40 none
```

- **Перебір `Map`** ✓ для чотирьох тарифів. Хеш-таблиця порядку не знає, тож O(n).
- **Впорядкований масив** ✓ — коли змінюють рідко, а питають часто.
- **Збалансоване дерево** ✓ — коли змінюють **і** питають часто; так працює `ceilingKey` у Java.

У пошуку «найменший не менший» кольори **не беруть участі**: дерево читають як звичайне. **Урок:** балансування потрібне лише тим, хто пише. Читач про нього не знає.

### Передбачте

1. Червоний вузол має рівно одного непорожнього сина. Чи можливо це? 2. Усі вузли чорні. Яка це форма? 3. Перефарбували корінь із червоного на чорний. Що сталося з чорною висотою?

*Міркування:* 1 — ні: син мусить бути чорним, тоді чорні висоти сторін різні. 2 — ідеальне дерево. 3 — зросла на одиницю на **всіх** шляхах одразу, тож правило не порушено.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| фарбувати новий вузол у чорний | порушується чорна висота на всьому шляху | новий вузол червоний |
| забути перефарбувати корінь у чорний | червоний корінь після випадку 1 | `root.color = "B"` наприкінці |
| `null` замість `NIL`-вартового з кольором | `TypeError` при читанні `.color` у випадках видалення | спільний чорний `NIL` або перевірки `isRed(n)` |
| не оновлювати `parent` в обертаннях | виправлення йде не тим шляхом | оновлювати `parent` трьох вузлів і посилання діда |
| плутати лінію й трикутник | одинарне обертання ламає порядок або колір | трикутник спершу перетворити на лінію |
| виправляти після видалення червоного вузла | зайві обертання, можливі помилки | виправлення лише якщо прибраний вузол чорний |
| перевіряти лише відсутність червоних пар | дерево з різною чорною висотою вважається коректним | перевіряти всі п'ять правил |
| очікувати `Map` у JS упорядкованим за ключами | порядок вставки, а не ключів | дерево або сортування ключів |

## Шпаргалка

```js
правила: корінь чорний; NIL чорні; немає червоних пар; однакова чорна висота на всіх шляхах
h ≤ 2 log₂(n + 1); піддерево з bh має ≥ 2^bh − 1 вузлів
вставка: BST-вставка червоного вузла; поки батько червоний:
  дядько червоний → батько, дядько = B, дід = R, z = дід
  дядько чорний → (трикутник: поворот навколо батька) → батько = B, дід = R, поворот навколо діда
  root.color = B
видалення: BST-видалення; якщо прибраний вузол чорний → fix(x) за братом w:
  w червоний → поворот; w і його сини чорні → w = R, вгору; ближній червоний → поворот w; дальній червоний → поворот батька, кінець
LLRB: red right → rotL; red left-left → rotR; обидва червоні → flip
```

## Задачі для закріплення

У задачах доступні `RBTree` (методи `insert`, `delete`, `has`, `find`, ітератор, `size`, `height`, `rotations`, `validate()`, `show()`), `rb(keys)` — дерево з ключів, LLRB-функції `llrbInsert(root, key)`, `llrbShow(root)`, `isRed`, а також `N(key, color, left, right)` для ручної побудови вузлів (`null` — `NIL`) і `rbCheck(node)` для перевірки правил на такому дереві.

### Рівень 1. Правила і чорна висота

**1.** Що виведе код?

```js
const valid = N(10, "B", N(5, "R", N(1, "B"), N(7, "B")), N(20, "B"));
const redRoot = N(10, "R", N(5, "B"), N(20, "B"));
const redRed = N(10, "B", N(5, "R", N(1, "R")), N(20, "R"));
const unequal = N(10, "B", N(5, "B", N(1, "B")), N(20, "B"));
console.log([valid, redRoot, redRed, unequal].map(rbCheck));
```

**2.** Що виведе код?

```js
console.log(rbCheck(null), rbCheck(N(1, "B")), rbCheck(N(2, "B", N(1, "R"), N(3, "R"))), rbCheck(N(2, "B", N(1, "B"), N(3, "B"))), rbCheck(N(2, "B", N(1, "B"))));
```

**3.** Що виведе код?

```js
const minNodes = Array.from({ length: 6 }, (_, bh) => 2 ** bh - 1);
const maxHeight = [1, 10, 100, 1000, 1_000_000].map((n) => Math.floor(2 * Math.log2(n + 1)));
console.log(minNodes, maxHeight);
```

**4.** Що виведе код?

```js
const t = rb([1, 2, 3, 4, 5, 6, 7]);
console.log(t.show(), t.validate(), t.height);
```

**5.** Що виведе код?

```js
const t = rb(Array.from({ length: 15 }, (_, i) => i + 1));
const colors = { R: 0, B: 0 };
const walk = (n) => {
  if (n === t.NIL) return;
  colors[n.color]++;
  walk(n.left);
  walk(n.right);
};
walk(t.root);
console.log(colors, t.validate(), t.height);
```

**6.** Що виведе код?

```js
const rows = [10, 100, 1000, 10000].map((n) => {
  const t = rb(Array.from({ length: n }, (_, i) => i));
  return [n, t.height, t.validate(), t.height <= 2 * Math.log2(n + 1)];
});
console.log(rows);
```

**7.** Що виведе код?

```js
const longest = (n, NIL) => (n === NIL ? 0 : 1 + Math.max(longest(n.left, NIL), longest(n.right, NIL)));
const shortest = (n, NIL) => (n === NIL ? 0 : 1 + Math.min(shortest(n.left, NIL), shortest(n.right, NIL)));
const t = rb(Array.from({ length: 100 }, (_, i) => i));
console.log(longest(t.root, t.NIL), shortest(t.root, t.NIL), longest(t.root, t.NIL) <= 2 * shortest(t.root, t.NIL));
```

**8.** Що виведе код?

```js
const t = rb([20, 10, 30]);
t.root.left.color = "B";
const a = t.validate();
t.root.left.color = "R";
t.root.color = "R";
const b = t.validate();
t.root.color = "B";
t.root.left.key = 25;
console.log(a, b, t.validate());
```

### Рівень 2. Вставка

**9.** Що виведе код?

```js
const t = rb([10, 20, 30]);
console.log(t.show(), t.rotations);
```

**10.** Що виведе код?

```js
const t = rb([10, 5, 15]);
const before = t.rotations;
t.insert(1);
console.log(t.show(), t.rotations - before, t.validate());
```

**11.** Що виведе код?

```js
const t = rb([30, 10, 20]);
console.log(t.show(), t.rotations);
```

**12.** Що виведе код?

```js
const t = rb([10, 30, 20]);
console.log(t.show(), t.rotations);
```

**13.** Що виведе код?

```js
const t = rb([10, 20]);
console.log(t.show(), t.insert(20), t.insert(15), t.show(), t.size);
```

**14.** Що виведе код?

```js
const t = rb([8, 4, 12, 2, 6, 10, 14]);
const before = t.show();
t.insert(1);
console.log(before, t.show(), t.rotations);
```

**15.** Що виведе код?

```js
const t = rb(["m", "c", "x", "a", "e"]);
console.log(t.show(), [...t].join(""), t.validate());
```

**16.** Що виведе код?

```js
const t = new RBTree();
let maxRot = 0;
let seed = 3;
for (let i = 0; i < 3000; i++) {
  const before = t.rotations;
  t.insert((seed = (seed * 16807) % 2147483647) % 100000);
  maxRot = Math.max(maxRot, t.rotations - before);
}
console.log(maxRot, t.validate().startsWith("ok"), t.size > 2900);
```

**17.** Що виведе код?

```js
const sorted = rb(Array.from({ length: 1000 }, (_, i) => i));
let seed = 11;
const random = rb(Array.from({ length: 1000 }, () => (seed = (seed * 16807) % 2147483647)));
console.log(sorted.height, sorted.rotations, random.height <= 20, random.rotations < sorted.rotations);
```

**18.** Що виведе код?

```js
const t = rb([41, 38, 31, 12, 19, 8]);
console.log(t.show(), t.validate());
```

**19.** Що виведе код?

```js
const t = rb([5, 3, 8, 1, 4, 7, 9]);
const newNode = (() => {
  t.insert(6);
  return t.find(6);
})();
console.log(newNode.color, newNode.parent.key, newNode.parent.color, t.show());
```

**20.** Що виведе код?

```js
const t = new RBTree();
const roots = [];
for (const k of [1, 2, 3, 4, 5, 6, 7, 8]) {
  t.insert(k);
  roots.push(t.root.key);
}
console.log(roots.join(" "), t.show());
```

### Рівень 3. Видалення

**21.** Що виведе код?

```js
const t = rb([10, 5, 15, 1]);
const before = t.rotations;
t.delete(1);
console.log(t.show(), t.rotations - before, t.validate());
```

**22.** Що виведе код?

```js
const t = rb([10, 5, 15, 1, 7]);
t.delete(15);
console.log(t.show(), t.validate());
```

**23.** Що виведе код?

```js
const t = rb([20, 10, 30, 5, 15, 25, 35]);
t.delete(20);
console.log(t.root.key, t.show(), t.validate());
```

**24.** Що виведе код?

```js
const t = rb([1, 2, 3]);
console.log(t.delete(4), t.delete(2), t.show(), t.delete(1), t.delete(3), t.root === t.NIL, t.size, t.show());
```

**25.** Що виведе код?

```js
const t = rb(Array.from({ length: 31 }, (_, i) => i));
const results = [];
for (let k = 0; k < 31; k++) {
  t.delete(k);
  if (!t.validate().startsWith("ok")) results.push(k);
}
console.log(results, t.size, t.root === t.NIL);
```

**26.** Що виведе код?

```js
const t = new RBTree();
let seed = 21;
const rand = () => (seed = (seed * 16807) % 2147483647) % 5000;
for (let i = 0; i < 3000; i++) t.insert(rand());
let maxRot = 0;
for (let i = 0; i < 3000; i++) {
  const before = t.rotations;
  t.delete(rand());
  maxRot = Math.max(maxRot, t.rotations - before);
}
console.log(maxRot, maxRot <= 3, t.validate().startsWith("ok"));
```

**27.** Що виведе код?

```js
const t = rb([10, 5, 20, 15, 25]);
const before = t.show();
t.delete(5);
console.log(before, t.show(), t.validate());
```

**28.** Що виведе код?

```js
const t = rb([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
for (const k of [4, 8, 2]) t.delete(k);
console.log([...t], t.show(), t.validate());
```

**29.** Що виведе код?

```js
const t = rb([3, 1, 5]);
t.delete(1);
t.insert(1);
t.delete(3);
console.log(t.show(), t.validate(), t.NIL.parent?.key);
```

### Рівень 4. LLRB і 2-3-4

**30.** Що виведе код?

```js
let root = null;
for (const k of [1, 2, 3]) root = llrbInsert(root, k);
const a = llrbShow(root);
root = null;
for (const k of [3, 2, 1]) root = llrbInsert(root, k);
console.log(a, llrbShow(root));
```

**31.** Що виведе код?

```js
let root = null;
for (let k = 1; k <= 100; k++) root = llrbInsert(root, k);
let rightRed = 0;
let redRed = 0;
const walk = (n) => {
  if (!n) return;
  if (isRed(n.right)) rightRed++;
  if (isRed(n) && isRed(n.left)) redRed++;
  walk(n.left);
  walk(n.right);
};
walk(root);
const height = (n) => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);
console.log(rightRed, redRed, height(root), root.key);
```

**32.** Що виведе код?

```js
let root = null;
for (const k of ["S", "E", "A", "R", "C", "H"]) root = llrbInsert(root, k);
console.log(llrbShow(root));
```

**33.** Що виведе код?

```js
const t = rb([10, 5, 15, 3, 7, 12, 20, 1]);
const groups = [];
const walk = (n) => {
  if (n === t.NIL) return;
  if (n.color === "B") {
    const keys = [n.left, n, n.right].filter((x) => x === n || x.color === "R").map((x) => x.key);
    groups.push(keys.join(","));
  }
  walk(n.left);
  walk(n.right);
};
walk(t.root);
console.log(t.show(), groups);
```

**34.** Що виведе код?

```js
const h = { key: 2, red: false, left: { key: 1, red: true, left: null, right: null }, right: { key: 3, red: true, left: null, right: null } };
flip(h);
console.log(h.red, h.left.red, h.right.red);
const r = rotL({ key: 1, red: false, left: null, right: { key: 2, red: true, left: null, right: null } });
console.log(r.key, r.red, r.left.key, r.left.red);
```

### Рівень 5. Нюанси

**35.** Що виведе код?

```js
const t = rb([2, 1, 3]);
const leaf = t.find(1);
console.log(leaf.left === t.NIL, leaf.left === t.find(3).right, t.NIL.color, t.find(42));
```

**36.** Що виведе код?

```js
const t = rb([5, 1, 9, 3, 7]);
const m = new Map([[5], [1], [9], [3], [7]]);
console.log([...t], [...m.keys()]);
```

**37.** Що виведе код?

```js
const t = rb([4, 2, 6]);
let threw = "";
try {
  const n = { key: 1, color: "R", left: null, right: null };
  console.log(n.left.color);
} catch (e) {
  threw = e.constructor.name;
}
console.log(threw, t.find(2).left.color, t.find(2).left.key);
```

**38.** Що виведе код?

```js
const words = rb(["b", "B", "a", "A", "10", "9"]);
console.log([...words]);
```

**39.** Що виведе код?

```js
const t = rb([1, 2, 3, 4, 5]);
const n = t.find(3);
n.key = 100;
console.log([...t], t.has(100), t.validate());
```

### Рівень 6. Питання

**40.** Чому з п'яти правил випливає висота не більше 2 log₂(n + 1)?

**41.** Чому новий вузол фарбують у червоний і що робить кожен випадок виправлення після вставки?

**42.** Чому видалення складніше за вставку?

**43.** Як червоно-чорне дерево пов'язане з 2-3-4 деревом?

**44.** Чому в бібліотеках частіше обирають червоно-чорне дерево, ніж AVL?

**45.** Що таке NIL-вартовий і навіщо він потрібен?

### Рівень 7. Практика

**46.** Реалізуйте `LLRBMap` — словник на ліворуч-орієнтованому червоно-чорному дереві з методами `set`, `get`, `has`, `size`, `min`, `max`, `floorKey`, ітератором пар і `validate()` (немає червоних правих посилань, немає двох червоних поспіль, однакова чорна висота). Перевірте проти `Map` + сортування на 5 000 вставок і порівняйте висоту з `2 log₂(n + 1)`.

**47.** Перевірте `RBTree` стрес-тестом: 20 000 випадкових вставок і видалень у діапазоні 0..2000 з перевіркою `validate()` кожні 1 000 кроків і порівнянням з `Set` (вміст і розмір). Виведіть, чи все збіглося, і найбільшу кількість обертань за одну вставку й одне видалення.

**48.** Напишіть `to234(tree)` — перетворення `RBTree` на 2-3-4 дерево (вузли `{ keys, children }`, де чорний вузол поглинає своїх червоних дітей). Перевірте, що всі листи 2-3-4 дерева на однаковій глибині, що кількість рівнів дорівнює чорній висоті (з коренем), і порахуйте вузли за кількістю ключів.

**49.** Доповніть червоно-чорне дерево розміром піддерева: напишіть функцію `withSizes(tree)`, яка один раз обчислює `size` у всіх вузлах, і функції `select(tree, k)` та `rank(tree, key)` за O(h). Перевірте на 1 000 випадкових ключах проти відсортованого масиву.

**50.** Порівняйте червоно-чорне дерево з AVL на тих самих 20 000 випадкових ключах: висоти, середня глибина вузла і кількість обертань при вставці всіх ключів. AVL-вставку (з лічильником обертань) напишіть самі.

### Рівень 8. Глибше

**51.** Скільки вузлів щонайменше має дерево з чорною висотою 3 (без порожніх)?

```js
console.log(2 ** 3 - 1);
```

**52.** Чому новий вузол червоний, а не чорний?

**53.** Перевірте розфарбування рядком: чи однакова чорна висота?

```js
const t = { c: "B", l: { c: "R", l: { c: "B" }, r: { c: "B" } }, r: { c: "B" } };
const bh = (n) => {
  if (!n) return 0;
  const a = bh(n.l),
    b = bh(n.r);
  return a === b && a >= 0 ? a + (n.c === "B" ? 1 : 0) : -1;
};
console.log(bh(t), bh({ c: "B", l: { c: "B" } }));
```

**54.** Скільки нових вузлів створює функційна вставка в дерево з мільйона ключів?

**55.** Чому рядок `make("B", …)` наприкінці `insert` безпечний?

**56.** Розкладіть три ключі: усі чотири порядки вставки дають ту саму трійку?

```js
const join = (...k) => {
  const [a, b, c] = k.sort((x, y) => x - y);
  return `(${a})${b}(${c})`;
};
console.log(new Set([join(1, 2, 3), join(1, 3, 2), join(3, 1, 2), join(3, 2, 1)]).size);
```

**57.** Чому червоно-чорне дерево обирають для **незмінних** словників рідше, ніж широкі дерева?

### Відповіді

1. `▶ [ 'ok bh=2', 'red root', 'red-red at 5', 'black height at 5' ]`

2. `▶ ok bh=0 ok bh=1 ok bh=1 ok bh=2 black height at 2`

3. `▶ [ 0, 1, 3, 7, 15, 31 ] [ 2, 6, 13, 19, 39 ]`

4. `▶ [ '2B', '1B 4R', '3B 6B', '5R 7R' ] ok bh=2 4`

5. `▶ { R: 4, B: 11 } ok bh=3 6`

6. Результат:

   ```text
   ▶ [
   ▶   [ 10, 5, 'ok bh=3', true ],
   ▶   [ 100, 11, 'ok bh=6', true ],
   ▶   [ 1000, 17, 'ok bh=9', true ],
   ▶   [ 10000, 24, 'ok bh=12', true ]
   ▶ ]
   ```

7. `▶ 11 6 true`

8. `▶ black height at 20 red root order at 25`

9. `▶ [ '20B', '10R 30R' ] 1`

10. `▶ [ '10B', '5B 15B', '1R' ] 0 ok bh=2`

11. `▶ [ '20B', '10R 30R' ] 2`

12. `▶ [ '20B', '10R 30R' ] 2`

13. `▶ [ '10B', '20R' ] false true [ '15B', '10R 20R' ] 3`

14. `▶ [ '8B', '4B 12B', '2R 6R 10R 14R' ] [ '8B', '4R 12B', '2B 6B 10R 14R', '1R' ] 0`

15. `▶ [ 'mB', 'cB xB', 'aR eR' ] acemx ok bh=2`

16. `▶ 2 true true`

17. `▶ 17 983 true true`

18. `▶ [ '38B', '19R 41B', '12B 31B', '8R' ] ok bh=2`

19. `▶ R 7 B [ '5B', '3B 8R', '1R 4R 7B 9B', '6R' ]`

20. `▶ 1 1 2 2 2 2 2 4 [ '4B', '2R 6R', '1B 3B 5B 7B', '8R' ]`

21. `▶ [ '10B', '5B 15B' ] 0 ok bh=2`

22. `▶ [ '5B', '1B 10B', '7R' ] ok bh=2`

23. `▶ 25 [ '25B', '10B 30B', '5R 15R 35R' ] ok bh=2`

24. `▶ false true [ '3B', '1R' ] true true true 0 []`

25. `▶ [] 0 true`

26. `▶ 3 true true`

27. `▶ [ '10B', '5B 20B', '15R 25R' ] [ '20B', '10B 25B', '15R' ] ok bh=2`

28. Результат:

   ```text
   ▶ [
   ▶   1, 3,  5, 6,
   ▶   7, 9, 10
   ▶ ] [ '5B', '3B 9R', '1R 6B 10B', '7R' ] ok bh=2
   ```

29. `▶ [ '5B', '1R' ] ok bh=1 5`

30. `▶ [ '2B', '1B 3B' ] [ '2B', '1B 3B' ]`

31. `▶ 0 0 7 64`

32. `▶ [ 'RB', 'ER SB', 'CB HB', 'AR' ]`

33. `▶ [ '10B', '5R 15B', '3B 7B 12R 20R', '1R' ] [ '5,10', '1,3', '7', '12,15,20' ]`

34. Результат:

   ```text
   ▶ true false false
   ▶ 2 false 1 true
   ```

35. `▶ true true B null`

36. `▶ [ 1, 3, 5, 7, 9 ] [ 5, 1, 9, 3, 7 ]`

37. `▶ TypeError B undefined`

38. `▶ [ '10', '9', 'A', 'B', 'a', 'b' ]`

39. `▶ [ 1, 2, 100, 4, 5 ] false order at 100`

40. Спершу індукцією показують, що піддерево з чорною висотою bh містить щонайменше 2^bh − 1 внутрішніх вузлів: лист NIL має bh = 0 і 0 вузлів; у вузла з чорною висотою bh кожне піддерево має чорну висоту щонайменше bh − 1 (якщо дитина чорна — рівно bh − 1, якщо червона — bh), тож вузлів не менше 2 · (2^(bh−1) − 1) + 1 = 2^bh − 1. Далі за правилом 4 червоні вузли не стоять поспіль, тому на будь-якому шляху від кореня до листа щонайменше половина вузлів чорні, тобто чорна висота кореня bh ≥ h / 2. Поєднуючи, n ≥ 2^(h/2) − 1, звідки h ≤ 2 · log₂(n + 1). Інтуїтивно: найкоротший шлях складається лише з чорних вузлів, найдовший чергує чорні й червоні, тож вони відрізняються не більше ніж удвічі.

41. Червоний вузол не змінює кількість чорних вузлів на жодному шляху, тому правило однакової чорної висоти лишається виконаним, і порушитися може лише правило «немає двох червоних поспіль» (якщо батько червоний) або «корінь чорний» (якщо дерево було порожнє). Чорний новий вузол зламав би чорну висоту на всьому шляху, і виправити це значно складніше. Якщо батько червоний, дивляться на дядька. Дядько червоний — батька й дядька фарбують у чорний, діда в червоний: чорна висота не змінюється, а проблема (можливо, червоний дід під червоним прадідом) піднімається на два рівні вгору. Дядько чорний і вузол утворює «трикутник» з батьком і дідом — обертання навколо батька перетворює його на «лінію». Дядько чорний і «лінія» — батька фарбують у чорний, діда в червоний і обертають навколо діда: батько стає коренем піддерева, червоних пар більше немає, виправлення завершено. Наприкінці корінь фарбують у чорний. Тому обертань щонайбільше два, а перефарбувань O(log n).

42. Якщо з дерева фізично прибирається червоний вузол, правила не порушуються. Але якщо прибраний вузол був чорним, на всіх шляхах, що проходили через нього, бракує одного чорного вузла — порушено правило однакової чорної висоти, і це глобальна властивість, яку не виправити простим перефарбуванням одного вузла. Вузол, що зайняв місце прибраного, умовно вважають «подвійно чорним» і намагаються позбутися зайвої чорноти: якщо він червоний — просто фарбують у чорний; інакше розглядають брата. Брат червоний — обертанням роблять брата чорним. Брат і обидва його сини чорні — брата фарбують у червоний, зменшуючи чорну висоту і на його боці, а «подвійну чорноту» піднімають до батька. Дальній син брата червоний — обертанням навколо батька «позичають» чорний вузол з боку брата і завершують; якщо червоний лише ближній, спершу обертають навколо брата. Випадків більше, вони взаємодіють між собою, і потрібен брат з синами, тому NIL-вартовий з кольором і батьківськими посиланнями сильно спрощує код.

43. Якщо кожен чорний вузол об'єднати з його червоними дітьми, отримаємо вузол 2-3-4 дерева з одним, двома або трьома ключами і відповідно двома, трьома або чотирма дітьми. Правило «немає двох червоних поспіль» гарантує, що таких об'єднаних ключів не більше трьох, а правило однакової чорної висоти — що всі листи 2-3-4 дерева лежать на одній глибині, тобто воно ідеально збалансоване. Операції теж відповідають одна одній: вставка червоного вузла — додавання ключа до вузла 2-3-4 дерева; випадок «дядько червоний» з перефарбуванням — розщеплення переповненого 4-вузла і підняття середнього ключа до батька; обертання — зміна того, який ключ усередині 3-вузла вважається «чорним». Ліворуч-орієнтоване червоно-чорне дерево додатково вимагає, щоб червоні посилання були лише лівими; тоді 3-вузол кодується однозначно, і дерево відповідає 2-3 дереву. Це пояснює, звідки беруться правила: червоно-чорне дерево — спосіб зберігати B-дерево порядку 4 у двійкових вузлах.

44. Обидва дають O(log n) на пошук, вставку й видалення, але з різними константами. Червоно-чорне дерево при вставці виконує не більше двох обертань, а при видаленні — не більше трьох; решта роботи — перефарбування, і амортизовано кількість змін структури на операцію O(1). AVL при вставці теж обмежується одним одинарним чи подвійним обертанням, але при видаленні може обертати на кожному рівні, тобто O(log n) разів, і після кожної зміни оновлює висоти на шляху вгору. Для бібліотечного контейнера загального призначення, де невідомо, чи переважатимуть читання чи записи, передбачувано дешеві зміни важливіші, ніж трохи коротший пошук AVL (до 1.44 log n проти 2 log n). Крім того, колір займає один біт, який можна сховати, наприклад, у молодшому біті вказівника, а в персистентних і конкурентних варіантах обмежена кількість структурних змін теж корисна. Тому `std::map`, `TreeMap`, ядро Linux використовують червоно-чорні дерева, а AVL — там, де читань значно більше.

45. NIL-вартовий — один спільний для всього дерева об'єкт, що замінює всі порожні посилання: діти листів, батько кореня. Він має колір (завжди чорний) і поле parent. Завдяки цьому код виправлення може читати `uncle.color`, `w.left.color`, `x.parent` без перевірок на `null` — інакше кожен випадок обростає умовами, і легко отримати `TypeError` при зверненні до властивості `null`. Особливо це важливо при видаленні: вузол x, що зайняв місце прибраного, може бути NIL, і алгоритму потрібно знати його батька — тому `transplant` записує `v.parent = u.parent` навіть для NIL. Цей запис тимчасовий, і NIL.parent може вказувати на будь-який вузол, тож покладатися на нього поза виправленням не можна. Альтернатива — `null` плюс допоміжні функції `isRed(n)` і явна передача батька, як у LLRB; обидва підходи робочі, вартовий просто робить класичний код коротшим.

46. Один з розв'язків:

   ```js
   class LLRBMap {
     #root = null;
     #size = 0;

     static #red(n) {
       return n !== null && n.red;
     }

     static #rotL(h) {
       const x = h.right;
       h.right = x.left;
       x.left = h;
       x.red = h.red;
       h.red = true;
       return x;
     }

     static #rotR(h) {
       const x = h.left;
       h.left = x.right;
       x.right = h;
       x.red = h.red;
       h.red = true;
       return x;
     }

     set(key, value) {
       const ins = (h) => {
         if (!h) {
           this.#size++;
           return { key, value, red: true, left: null, right: null };
         }
         if (key < h.key) h.left = ins(h.left);
         else if (key > h.key) h.right = ins(h.right);
         else h.value = value;
         if (LLRBMap.#red(h.right) && !LLRBMap.#red(h.left)) h = LLRBMap.#rotL(h);
         if (LLRBMap.#red(h.left) && LLRBMap.#red(h.left.left)) h = LLRBMap.#rotR(h);
         if (LLRBMap.#red(h.left) && LLRBMap.#red(h.right)) {
           h.red = !h.red;
           h.left.red = !h.left.red;
           h.right.red = !h.right.red;
         }
         return h;
       };
       this.#root = ins(this.#root);
       this.#root.red = false;
       return this;
     }

     #node(key) {
       let n = this.#root;
       while (n && n.key !== key) n = key < n.key ? n.left : n.right;
       return n;
     }

     get(key) {
       return this.#node(key)?.value;
     }

     has(key) {
       return this.#node(key) !== null;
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
       let n = this.#root;
       let best;
       while (n) {
         if (n.key === key) return key;
         if (n.key < key) {
           best = n.key;
           n = n.right;
         } else n = n.left;
       }
       return best;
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
         yield [n.key, n.value];
         n = n.right;
       }
     }

     get height() {
       const h = (n) => (n ? 1 + Math.max(h(n.left), h(n.right)) : 0);
       return h(this.#root);
     }

     validate() {
       const walk = (n) => {
         if (!n) return 0;
         if (LLRBMap.#red(n.right)) throw new Error(`red right at ${n.key}`);
         if (n.red && LLRBMap.#red(n.left)) throw new Error(`red-red at ${n.key}`);
         const l = walk(n.left);
         const r = walk(n.right);
         if (l !== r) throw new Error(`black height at ${n.key}`);
         return l + (n.red ? 0 : 1);
       };
       walk(this.#root);
       return true;
     }
   }

   let seed = 99;
   const m = new LLRBMap();
   const ref = new Map();
   for (let i = 0; i < 5000; i++) {
     const k = (seed = (seed * 16807) % 2147483647) % 20000;
     m.set(k, i);
     ref.set(k, i);
   }
   const sorted = [...ref.entries()].sort((a, b) => a[0] - b[0]);
   const same = JSON.stringify([...m]) === JSON.stringify(sorted);
   const seq = new LLRBMap();
   for (let i = 0; i < 5000; i++) seq.set(i, i);
   console.log(same, m.validate(), seq.validate(), m.size === ref.size, m.min() === sorted[0][0], m.floorKey(10000) === sorted.filter(([k]) => k <= 10000).at(-1)[0], m.height <= 2 * Math.log2(m.size + 1), seq.height);
   ```

   Перевірка:

   ```text
   ▶ true true true true true true true 13
   ```

47. Один з розв'язків:

   ```js
   let seed = 777;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const t = new RBTree();
   const ref = new Set();
   let ok = true;
   let maxIns = 0;
   let maxDel = 0;
   for (let step = 1; step <= 20000; step++) {
     const k = rand(2000);
     const before = t.rotations;
     if (rand(2) === 0) {
       ok &&= t.insert(k) === !ref.has(k);
       ref.add(k);
       maxIns = Math.max(maxIns, t.rotations - before);
     } else {
       ok &&= t.delete(k) === ref.delete(k);
       maxDel = Math.max(maxDel, t.rotations - before);
     }
     if (step % 1000 === 0) ok &&= t.validate().startsWith("ok") && t.size === ref.size;
   }
   const sorted = [...ref].sort((a, b) => a - b);
   console.log(ok, JSON.stringify([...t]) === JSON.stringify(sorted), maxIns, maxDel);
   ```

   Перевірка:

   ```text
   ▶ true true 2 3
   ```

48. Один з розв'язків:

   ```js
   function to234(tree) {
     const NIL = tree.NIL;
     const convert = (n) => {
       if (n === NIL) return null;
       const parts = [];
       for (const c of [n.left, n, n.right]) {
         if (c === n) parts.push({ key: n.key });
         else if (c !== NIL && c.color === "R") parts.push({ red: c });
         else parts.push({ child: c });
       }
       const keys = [];
       const children = [];
       for (const p of parts) {
         if (p.key !== undefined) keys.push(p.key);
         else if (p.child !== undefined) children.push(convert(p.child));
         else {
           children.push(convert(p.red.left));
           keys.push(p.red.key);
           children.push(convert(p.red.right));
         }
       }
       return { keys, children: children.every((c) => c === null) ? [] : children };
     };
     return convert(tree.root);
   }

   let seed = 4;
   const t = rb(Array.from({ length: 200 }, () => (seed = (seed * 16807) % 2147483647) % 1000));
   const root = to234(t);
   const leafDepths = new Set();
   const byKeys = { 1: 0, 2: 0, 3: 0 };
   const allKeys = [];
   const walk = (n, d) => {
     byKeys[n.keys.length]++;
     if (!n.children.length) {
       leafDepths.add(d);
       allKeys.push(...n.keys);
       return;
     }
     n.children.forEach((c, i) => {
       walk(c, d + 1);
       if (i < n.keys.length) allKeys.push(n.keys[i]);
     });
   };
   walk(root, 0);
   const bh = Number(t.validate().split("=")[1]);
   console.log([...leafDepths].map((d) => d + 1), bh, byKeys, allKeys.length === t.size, JSON.stringify(allKeys) === JSON.stringify([...t]));
   ```

   Перевірка:

   ```text
   ▶ [ 5 ] 5 { '1': 38, '2': 36, '3': 23 } true true
   ```

49. Один з розв'язків:

   ```js
   function withSizes(tree) {
     const NIL = tree.NIL;
     NIL.size = 0;
     const go = (n) => {
       if (n === NIL) return 0;
       n.size = 1 + go(n.left) + go(n.right);
       return n.size;
     };
     go(tree.root);
     return tree;
   }

   function select(tree, k) {
     let n = tree.root;
     while (n !== tree.NIL) {
       const ls = n.left.size;
       if (k < ls) n = n.left;
       else if (k === ls) return n.key;
       else {
         k -= ls + 1;
         n = n.right;
       }
     }
     return undefined;
   }

   function rank(tree, key) {
     let r = 0;
     let n = tree.root;
     while (n !== tree.NIL) {
       if (key <= n.key) n = n.left;
       else {
         r += n.left.size + 1;
         n = n.right;
       }
     }
     return r;
   }

   let seed = 123;
   const t = withSizes(rb(Array.from({ length: 1000 }, () => (seed = (seed * 16807) % 2147483647) % 10000)));
   const sorted = [...t];
   const selectOk = sorted.every((k, i) => select(t, i) === k);
   const rankOk = [0, 5000, 9999, 10000].every((q) => rank(t, q) === sorted.filter((k) => k < q).length);
   console.log(selectOk, rankOk, t.root.size === t.size, select(t, t.size));
   ```

   Перевірка:

   ```text
   ▶ true true true undefined
   ```

50. Один з розв'язків:

   ```js
   const H = (n) => (n ? n.h : 0);
   let avlRot = 0;
   const upd = (n) => ((n.h = 1 + Math.max(H(n.left), H(n.right))), n);
   const rR = (y) => {
     const x = y.left;
     y.left = x.right;
     x.right = y;
     upd(y);
     avlRot++;
     return upd(x);
   };
   const rL = (x) => {
     const y = x.right;
     x.right = y.left;
     y.left = x;
     upd(x);
     avlRot++;
     return upd(y);
   };
   const avlInsert = (n, k) => {
     if (!n) return { key: k, left: null, right: null, h: 1 };
     if (k < n.key) n.left = avlInsert(n.left, k);
     else if (k > n.key) n.right = avlInsert(n.right, k);
     else return n;
     upd(n);
     const b = H(n.left) - H(n.right);
     if (b > 1) {
       if (H(n.left.left) < H(n.left.right)) n.left = rL(n.left);
       return rR(n);
     }
     if (b < -1) {
       if (H(n.right.right) < H(n.right.left)) n.right = rR(n.right);
       return rL(n);
     }
     return n;
   };

   let seed = 5;
   const keys = Array.from({ length: 20000 }, () => (seed = (seed * 16807) % 2147483647));
   let avl = null;
   for (const k of keys) avl = avlInsert(avl, k);
   const t = rb(keys);

   const avgDepth = (root, isEmpty) => {
     let total = 0;
     let count = 0;
     let level = [root];
     for (let d = 0; level.length; d++) {
       total += d * level.length;
       count += level.length;
       level = level.flatMap((n) => [n.left, n.right].filter((c) => !isEmpty(c)));
     }
     return total / count;
   };
   const avlDepth = avgDepth(avl, (c) => c === null);
   const rbDepth = avgDepth(t.root, (c) => c === t.NIL);
   console.log(avl.h, t.height, avlDepth.toFixed(2), rbDepth.toFixed(2), avlRot, t.rotations, avlDepth <= rbDepth);
   ```

   Перевірка:

   ```text
   ▶ 17 17 12.59 12.68 14028 11720 true
   ```

51. `▶ 7`

   Найменше — коли червоних немає зовсім: ідеальне дерево з трьох рівнів.

52. Чорний додав би один чорний лише на **одному** шляху й порушив би глобальне правило. Червоний може порушити лише місцеве — «два червоні поспіль», — а це лагодять обертанням поруч.

53. `▶ 2 -1`

54. Лише шлях від кореня: не більше `2·log₂ n ≈ 40` плюс кілька на перебудову. Решта мільйона спільна зі старою версією.

55. Корінь міг стати червоним після піднімання. Перефарбування кореня додає один чорний до **кожного** шляху, тож рівність зберігається.

56. `▶ 1`

   У цьому й полягає `balance`: чотири розташування, одна відповідь — середній нагорі.

57. Глибина 20–40 означає 20–40 нових об'єктів на зміну й стільки ж стрибків пам'яттю на читання. Дерево з 32 гілками має глибину 4 ([Persistent.md](../Persistent/Persistent.md)).
