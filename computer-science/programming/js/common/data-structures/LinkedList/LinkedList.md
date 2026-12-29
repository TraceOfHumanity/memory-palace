# Зв'язний список — вузли, що вказують один на одного

Зв'язний список — послідовність **вузлів**, кожен з яких зберігає значення й посилання на наступний вузол. На відміну від масиву, елементи не лежать у пам'яті підряд і не мають індексів: щоб дістатися до k-го, треба пройти k посилань від голови. Натомість вставка й видалення в уже знайденому місці — O(1): достатньо переставити посилання, нічого не зсуваючи. Ця нотатка про **однозв'язний** список і базові операції; різновиди (сторожові вузли, двозв'язний, кільцевий, незмінний, розгорнутий) — у [LinkedList-variants.md](LinkedList-variants.md), класичні задачі (розворот, цикли, злиття, повільний і швидкий вказівник) — у [LinkedList-algorithms.md](LinkedList-algorithms.md).

Пов'язані нотатки: [Array.md](../Array/Array.md), [Stack.md](../Stack/Stack.md), [Queue.md](../Queue/Queue.md), [LRU-cache.md](../LRU-cache/LRU-cache.md), [Generator.md](../Generator/Generator.md), [iterator.md](../iterator/iterator.md).

## 1. Модель

```js
const third = { value: "c", next: null };
const second = { value: "b", next: third };
const head = { value: "a", next: second };

const values = [];
for (let node = head; node; node = node.next) values.push(node.value);
console.log(values, head.next.next === third, third.next);
```

```text
▶ [ 'a', 'b', 'c' ] true null
```

- **Вузол** — об'єкт `{ value, next }`.
- **Голова** (`head`) — перший вузол; через неї доступний увесь список. Втратили посилання на голову — втратили список (його забере збирач сміття).
- **Хвіст** (`tail`) — останній вузол, у нього `next === null`. Зберігати посилання на хвіст не обов'язково, але тоді додавання в кінець — O(n).
- Порожній список — `head === null`.

Цикл `for (let node = head; node; node = node.next)` — канонічний обхід, його варто знати напам'ять.

## 2. Масив проти списку

| Операція | Масив | Однозв'язний список (`head` + `tail`) |
|---|---|---|
| доступ за індексом | O(1) | O(n) |
| пошук значення | O(n) | O(n) |
| додати в кінець | O(1) амортизовано | O(1) |
| додати на початок | O(n) | O(1) |
| видалити з початку | O(n) | O(1) |
| видалити з кінця | O(1) | O(n) — треба знайти передостанній |
| вставка/видалення після відомого вузла | O(n) | O(1) |
| пам'ять на елемент | значення | значення + посилання + заголовок об'єкта |
| локальність кешу | висока | низька (вузли розкидані в купі) |

У JavaScript масиви дуже оптимізовані, і на практиці вони швидші за списки майже в усіх сценаріях, де не потрібні часті вставки й видалення в середині або на початку. Список виграє, коли:

- елементи постійно додаються й видаляються **з голови** (стек, черга без перевиділень);
- є посилання на вузол і треба вирізати чи вставити поруч з ним за O(1) (LRU-кеш, списки задач у планувальнику, «фібери» React);
- потрібна незмінність і спільні хвости (персистентні структури);
- треба зливати чи розрізати списки без копіювання.

## 3. Однозв'язний список як клас

```js
class Node {
  constructor(value, next = null) {
    this.value = value;
    this.next = next;
  }
}

class LinkedList {
  head = null;
  tail = null;
  length = 0;

  static from(iterable) {
    const list = new LinkedList();
    for (const x of iterable) list.push(x);
    return list;
  }

  push(value) {
    const node = new Node(value);
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.length++;
    return this;
  }

  unshift(value) {
    this.head = new Node(value, this.head);
    if (!this.tail) this.tail = this.head;
    this.length++;
    return this;
  }

  shift() {
    if (!this.head) return undefined;
    const { value } = this.head;
    this.head = this.head.next;
    if (!this.head) this.tail = null;
    this.length--;
    return value;
  }

  pop() {
    if (!this.head) return undefined;
    if (this.head === this.tail) return this.shift();
    let prev = this.head;
    while (prev.next !== this.tail) prev = prev.next;
    const { value } = this.tail;
    prev.next = null;
    this.tail = prev;
    this.length--;
    return value;
  }

  getNode(index) {
    if (index < 0 || index >= this.length) return null;
    let node = this.head;
    for (let i = 0; i < index; i++) node = node.next;
    return node;
  }

  get(index) {
    return this.getNode(index)?.value;
  }

  insert(index, value) {
    if (index < 0 || index > this.length) throw new RangeError(`index ${index} out of bounds`);
    if (index === 0) return this.unshift(value);
    if (index === this.length) return this.push(value);
    const prev = this.getNode(index - 1);
    prev.next = new Node(value, prev.next);
    this.length++;
    return this;
  }

  removeAt(index) {
    if (index < 0 || index >= this.length) return undefined;
    if (index === 0) return this.shift();
    const prev = this.getNode(index - 1);
    const removed = prev.next;
    prev.next = removed.next;
    if (removed === this.tail) this.tail = prev;
    this.length--;
    return removed.value;
  }

  indexOf(value) {
    let i = 0;
    for (let node = this.head; node; node = node.next, i++) if (Object.is(node.value, value)) return i;
    return -1;
  }

  reverse() {
    let prev = null;
    let node = this.head;
    this.tail = node;
    while (node) {
      const next = node.next;
      node.next = prev;
      prev = node;
      node = next;
    }
    this.head = prev;
    return this;
  }

  *[Symbol.iterator]() {
    for (let node = this.head; node; node = node.next) yield node.value;
  }

  toString() {
    return [...this].join(" -> ") || "(empty)";
  }
}

const list = LinkedList.from([1, 2, 3]);
list.unshift(0).push(4).insert(2, 1.5);
console.log(String(list), list.length, list.get(2), list.indexOf(4));
console.log(list.removeAt(2), list.pop(), list.shift(), String(list), list.tail.value);
console.log(String(list.reverse()), list.head.value, list.tail.value, list.tail.next);
```

```text
▶ 0 -> 1 -> 1.5 -> 2 -> 3 -> 4 6 1.5 5
▶ 1.5 4 0 1 -> 2 -> 3 3
▶ 3 -> 2 -> 1 3 1 null
```

### Розбір ключових операцій

**`push`** — O(1) завдяки `tail`: новий вузол чіпляється до хвоста й сам стає хвостом. Окремий випадок — порожній список: тоді новий вузол — і голова, і хвіст.

**`unshift`** — O(1): новий вузол вказує на стару голову й стає головою.

**`shift`** — O(1): голова переходить на наступний вузол. Якщо список спорожнів — обнуляємо `tail`, інакше він вказуватиме на вилучений вузол.

**`pop`** — O(n): у однозв'язному списку вузол не знає попередника, тому, щоб зробити передостанній вузол новим хвостом, його треба знайти проходом від голови. Двозв'язний список робить `pop` O(1).

**`insert` / `removeAt`** — пошук попередника O(n) і переставлення посилань O(1). Порядок важливий: спочатку новий вузол «бере» `prev.next`, потім `prev.next` вказує на новий вузол — інакше хвіст списку буде втрачено.

**`reverse`** — O(n) часу, O(1) пам'яті: проходимо список, розвертаючи кожне посилання назад; три змінні `prev`, `node`, `next` — класичний патерн.

```js
const a = { value: "a", next: null };
const c = { value: "c", next: null };
a.next = c;
const b = { value: "b", next: null };
b.next = a.next;
a.next = b;
const lost = { value: "x", next: null };
const wrongHead = { value: "a", next: { value: "c", next: null } };
wrongHead.next = lost;
lost.next = wrongHead.next;
const show = (n, limit = 5) => {
  const out = [];
  for (; n && out.length < limit; n = n.next) out.push(n.value);
  return out.join("");
};
console.log(show(a), show(wrongHead));
```

```text
▶ abc axxxx
```

Другий приклад показує помилку порядку: `wrongHead.next = lost` виконано першим, тож вузол `c` втрачено, а `lost.next = wrongHead.next` замкнув вузол сам на себе — вийшов цикл.

## 4. Обхід, ітерація, рекурсія

Список природно обходиться і циклом, і рекурсією («голова + решта списку»). Рекурсивні функції над списком елегантні, але для довгих списків переповнюють стек викликів, тож у JavaScript для довгих списків пишуть цикли.

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const sumRec = (node) => (node ? node.value + sumRec(node.next) : 0);
const sumLoop = (node) => {
  let s = 0;
  for (; node; node = node.next) s += node.value;
  return s;
};
const short = fromArray([1, 2, 3, 4]);
const long = fromArray(Array.from({ length: 200_000 }, () => 1));
console.log(sumRec(short), sumLoop(long));
try {
  sumRec(long);
} catch (e) {
  console.log(e.name);
}
```

```text
▶ 10 200000
▶ RangeError
```

`reduceRight` будує список з масиву за один прохід, починаючи з хвоста — зручний прийом для тестів.

## 5. Пам'ять і продуктивність у JavaScript

Кожен вузол — окремий об'єкт у купі з заголовком (прихований клас, властивості), тому список з мільйона чисел займає в кілька разів більше пам'яті, ніж масив, а обхід стрибає по пам'яті й гірше використовує кеш процесора. Збирач сміття теж працює більше. Щоб вузли були «швидкими» для V8, їх створюють однаковою формою: завжди ті самі властивості в тому самому порядку (клас `Node` або літерал `{ value, next }`).

```js
const N = 300_000;
const time = (fn) => {
  const t = performance.now();
  const r = fn();
  return [r, performance.now() - t];
};
const arr = Array.from({ length: N }, (_, i) => i);
const head = arr.reduceRight((next, value) => ({ value, next }), null);
const [s1, tArr] = time(() => arr.reduce((a, b) => a + b, 0));
const [s2, tList] = time(() => {
  let s = 0;
  for (let n = head; n; n = n.next) s += n.value;
  return s;
});
const [, tUnshiftArr] = time(() => {
  const a = [];
  for (let i = 0; i < 30_000; i++) a.unshift(i);
});
const [, tUnshiftList] = time(() => {
  let h = null;
  for (let i = 0; i < 30_000; i++) h = { value: i, next: h };
});
console.log(s1 === s2, tUnshiftList < tUnshiftArr);
```

```text
▶ true true
```

## 6. Де зв'язні списки в реальному світі

- **LRU-кеш**: двозв'язний список + `Map` дають O(1) на доступ і витіснення ([LRU-cache.md](../LRU-cache/LRU-cache.md)).
- **React Fiber**: дерево компонентів зберігається як вузли з посиланнями `child`, `sibling`, `return`, щоб рендер можна було переривати й продовжувати.
- **Ланцюжок прототипів** у JavaScript — однозв'язний список об'єктів через `[[Prototype]]`.
- **Ланцюжки в хеш-таблицях** (separate chaining) — кожна комірка тримає список колізій ([HashTable.md](../HashTable/HashTable.md)).
- **Списки суміжності** графів, **черги** без меж, **стек** у функціональних мовах.
- **Ядра ОС і аллокатори**: списки вільних блоків пам'яті, черги процесів.
- **Блокчейн** — список блоків, кожен з яких посилається на хеш попереднього.

```js
const proto = { kind: "base" };
const mid = Object.create(proto);
const obj = Object.create(mid);
const chain = [];
for (let p = obj; p; p = Object.getPrototypeOf(p)) chain.push(p === proto ? "proto" : p === mid ? "mid" : p === obj ? "obj" : p === Object.prototype ? "Object.prototype" : "?");
console.log(chain);
```

```text
▶ [ 'obj', 'mid', 'proto', 'Object.prototype' ]
```

## 7. Список у масивах: арена

Список не зобов'язаний складатися з об'єктів. Посилання — це «де лежить наступний», а «де» може бути **номером**:

```js
class ArenaList {
  #values;
  #next;
  #free = 0;
  head = -1;
  size = 0;
  constructor(capacity) {
    this.#values = new Float64Array(capacity);
    this.#next = Int32Array.from({ length: capacity }, (_, i) => (i + 1 < capacity ? i + 1 : -1));
  }
  unshift(value) {
    if (this.#free === -1) throw new RangeError("Arena is full");
    const slot = this.#free;
    this.#free = this.#next[slot];
    this.#values[slot] = value;
    this.#next[slot] = this.head;
    this.head = slot;
    this.size++;
    return slot;
  }
  removeIf(test) {
    let previous = -1;
    for (let slot = this.head; slot !== -1; ) {
      const following = this.#next[slot];
      if (test(this.#values[slot])) {
        if (previous === -1) this.head = following;
        else this.#next[previous] = following;
        this.#next[slot] = this.#free;
        this.#free = slot;
        this.size--;
      } else previous = slot;
      slot = following;
    }
  }
  *[Symbol.iterator]() {
    for (let slot = this.head; slot !== -1; slot = this.#next[slot]) yield this.#values[slot];
  }
  get links() {
    return [...this.#next].join(" ");
  }
}
const list = new ArenaList(6);
for (const x of [1, 2, 3, 4, 5]) list.unshift(x);
console.log([...list], "|", list.links);
list.removeIf((x) => x % 2 === 0);
console.log([...list], "|", list.links);
console.log(list.unshift(9), list.unshift(8), [...list]);
```

```text
▶ [ 5, 4, 3, 2, 1 ] | -1 0 1 2 3 -1
▶ [ 5, 3, 1 ] | -1 3 0 5 2 -1
▶ 1 3 [ 8, 9, 5, 3, 1 ]
```

У тих самих масивах живуть **два** списки: ваш і список вільних місць. Звільнене місце стає першим вільним, тож нові елементи лягають у дірки. Саме так працює виділення пам'яті в операційній системі — `free` просто чіпляє шматок до списку вільних.

Вигода: жодного об'єкта, 12 байтів на елемент, збирачеві нема чого обходити, а цілий список передається іншому потоку одним буфером. Ціна: місткість наперед, лише числа (чи номери), і «висячі номери» замість висячих вказівників.

## 8. Місце, де записано посилання

Вставка й видалення мають незручний випадок — голову. Сторож його прибирає. Є ще глибша ідея: тримати не попередній вузол, а **саме посилання**, яке треба змінити.

```js
const fromArray = (list) => list.reduceRight((next, value) => ({ value, next }), null);
const toArray = (node) => (node ? [node.value, ...toArray(node.next)] : []);

const removeWithLinks = (list, test) => {
  let link = { holder: list, key: "head" };
  while (link.holder[link.key]) {
    const node = link.holder[link.key];
    if (test(node.value)) link.holder[link.key] = node.next;
    else link = { holder: node, key: "next" };
  }
  return list;
};
const list = { head: fromArray([7, 1, 7, 7, 2, 7]) };
console.log(toArray(removeWithLinks(list, (x) => x === 7).head));
console.log(removeWithLinks({ head: fromArray([7, 7]) }, (x) => x === 7).head);
```

```text
▶ [ 1, 2 ]
▶ null
```

`list.head` і `node.next` — однакові за роллю: **комірка, де лежить посилання**. Щойно ви думаєте про комірки, особливого випадку не існує. У C це пишуть одним вказівником на вказівник.

Прочитайте ще раз саме видалення: `комірка = node.next`. Вузол ніхто не «знищує» — на нього просто перестають показувати.

## 9. Перевірка випадковими діями

Список легко написати майже правильно: зіпсувати `tail`, забути `size`. Окремі приклади такого не ловлять. Надійніше — порівняти з **простою моделлю** (масивом) на тисячах випадкових дій і після кожної перевіряти інваріанти:

```js
class LinkedList {
  head = null;
  tail = null;
  size = 0;
  constructor(bug = false) {
    this.bug = bug;
  }
  push(value) {
    const node = { value, next: null };
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.size++;
  }
  shift() {
    if (!this.head) return undefined;
    const { value } = this.head;
    this.head = this.head.next;
    if (!this.head && !this.bug) this.tail = null;
    this.size--;
    return value;
  }
  reverse() {
    let previous = null;
    this.tail = this.head;
    for (let node = this.head; node; ) [node.next, previous, node] = [previous, node, node.next];
    this.head = previous;
  }
  problems() {
    let count = 0;
    let last = null;
    for (let node = this.head; node && count <= this.size; node = node.next) {
      count++;
      last = node;
    }
    if (count !== this.size) return `size ${this.size}, but ${count} nodes`;
    if (last !== this.tail) return "tail is not the last node";
    return "";
  }
}
const replay = (create, actions) => {
  const list = create();
  const model = [];
  for (const [i, action] of actions.entries()) {
    if (action === "push") {
      list.push(i);
      model.push(i);
    } else if (action === "shift") {
      if (list.shift() !== model.shift()) return { problem: "wrong value", length: i + 1 };
    } else {
      list.reverse();
      model.reverse();
    }
    const problem = list.problems();
    if (problem) return { problem, length: i + 1 };
  }
  return null;
};
const check = (create, steps = 3000) => {
  let seed = 11;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  let actions = Array.from({ length: steps }, () => ["push", "push", "shift", "shift", "reverse"][random(5)]);
  let failure = replay(create, actions);
  if (!failure) return "ok";
  actions = actions.slice(0, failure.length);
  const found = actions.length;
  for (let i = 0; i < actions.length; ) {
    const shorter = actions.toSpliced(i, 1);
    if (replay(create, shorter)) actions = shorter;
    else i++;
  }
  failure = replay(create, actions);
  return `${failure.problem}: found with ${found} actions, shrunk to "${actions.join(" ")}"`;
};
console.log(check(() => new LinkedList()));
console.log(check(() => new LinkedList(true)));
```

```text
▶ ok
▶ tail is not the last node: found with 53 actions, shrunk to "push shift"
```

Перевірка сама знайшла історію, що ламає код, а потім **вкоротила** її: викидала дії по одній, доки вада ще відтворюється. Лишилося дві — і причина очевидна. Цей спосіб годиться для **будь-якої** структури з цього розділу: проста повільна модель + випадкові дії + інваріанти.

## Кілька способів зрозуміти

**1. Як полювання за скарбом.** Кожна записка каже, де шукати наступну. Щоб дістатися до п'ятої, треба прочитати чотири попередні; зате вставити нову записку посередині легко — достатньо переписати одну стару.

**2. Як потяг з вагонів.** Вагони зчеплені один з одним; щоб додати вагон між двома іншими, розчіплюємо одне зчеплення й робимо два нових — інші вагони не рухаються. А от щоб знайти десятий вагон, треба пройти від локомотива.

**3. Як рекурсивний тип.** Список — це або порожнеча (`null`), або пара «значення + список». Звідси рекурсивні алгоритми: «обробити голову, а решту — тим самим способом», як у функціональних мовах (`cons`, `car`, `cdr`).

**4. Як граф з вихідним степенем 1.** Кожен вузол має не більше одного вихідного ребра. Тому до списків застосовні ідеї з графів: цикли (алгоритм Флойда), спільні хвости (дві голови можуть «злитися» в один хвіст), обхід як рух по ребрах.

### Ключовий приклад: вставити задачу за пріоритетом — трьома способами

```js
const tasks = [{ name: "fire", p: 1 }, { name: "bug", p: 3 }, { name: "docs", p: 5 }];
const urgent = { name: "leak", p: 2 };
const names = (list) => list.map((task) => task.name).join(" ");

const sorted = [...tasks, urgent].sort((a, b) => a.p - b.p);
console.log("sort:  ", names(sorted));

const array = [...tasks];
const at = array.findIndex((task) => task.p > urgent.p);
array.splice(at === -1 ? array.length : at, 0, urgent);
console.log("splice:", names(array));

const list = { next: tasks.reduceRight((next, value) => ({ value, next }), null) };
let before = list;
while (before.next && before.next.value.p <= urgent.p) before = before.next;
before.next = { value: urgent, next: before.next };
const result = [];
for (let node = list.next; node; node = node.next) result.push(node.value);
console.log("list:  ", names(result));
```

```text
▶ sort:   fire leak bug docs
▶ splice: fire leak bug docs
▶ list:   fire leak bug docs
```

- **Сортування** ✓ — один рядок; для десятків задач найкраще.
- **`splice`** ✓ — двійковий пошук дасть O(log n) на місце, але зсув O(n). На практиці зсув дуже швидкий.
- **Список** ✓ — вставка O(1), та **знайти місце** все одно O(n). Виграє, лише якщо вузол уже в руках.

Коли вставок і вилучень тисячі — жоден із трьох: беріть [Heap.md](../Heap/Heap.md). **Урок:** «вставка в список O(1)» — правда з дрібним шрифтом: рахуйте разом із пошуком місця.

### Передбачте

1. `a.next = b; b.next = a`. Скільки вузлів надрукує звичайний цикл `while (node)`? 2. Список із 5 вузлів, видалили третій, змінивши лише `second.next`. Чи посилається третій на четвертий? 3. `const copy = list.head`. Чи це копія списку?

*Міркування:* 1 — нескінченно: `null` не настане. 2 — так, просто на третій ніхто не посилається. 3 — ні, це ще одне посилання на той самий перший вузол.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| не оновити `tail` після `shift`/`removeAt` останнього вузла | `tail` вказує на вилучений вузол, `push` «губиться» | `if (!head) tail = null`; `if (removed === tail) tail = prev` |
| неправильний порядок присвоєнь при вставці | втрачається хвіст або утворюється цикл | спочатку `node.next = prev.next`, потім `prev.next = node` |
| обхід через `head = head.next` | губиться посилання на голову | окрема змінна `let node = head` |
| обробляти `index === 0` як загальний випадок | немає попередника, `null.next` | окрема гілка або сторожовий вузол |
| рекурсія по довгому списку | `RangeError: Maximum call stack size exceeded` | цикл |
| забути `length++`/`length--` | розмір розходиться з реальністю | оновлювати в кожній мутації |
| порівнювати вузли замість значень | `===` для різних вузлів з однаковим значенням — `false` | порівнювати `node.value` |
| обхід списку з циклом | нескінченний цикл | алгоритм Флойда або `Set` відвіданих |
| використовувати список там, де потрібен доступ за індексом | O(n) на кожне звернення, O(n²) на цикл | масив |

## Шпаргалка

```js
for (let node = head; node; node = node.next) {}
push: tail ? tail.next = node : head = node; tail = node
unshift: head = new Node(v, head); if (!tail) tail = head
shift: head = head.next; if (!head) tail = null
insert after prev: node.next = prev.next; prev.next = node
remove after prev: prev.next = prev.next.next; if (removed === tail) tail = prev
reverse: let prev = null; while (node) { const next = node.next; node.next = prev; prev = node; node = next }
fromArray: arr.reduceRight((next, value) => ({ value, next }), null)
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const c = { value: 3, next: null };
const b = { value: 2, next: c };
const a = { value: 1, next: b };
console.log(a.next.value, a.next.next.value, a.next.next.next, b.next === c);
```

**2.** Що виведе код?

```js
const list = [5, 6, 7].reduceRight((next, value) => ({ value, next }), null);
const out = [];
for (let n = list; n; n = n.next) out.push(n.value);
console.log(out, list.value, list.next.next.next);
```

**3.** Що виведе код?

```js
let head = null;
for (const x of [1, 2, 3]) head = { value: x, next: head };
const out = [];
for (let n = head; n; n = n.next) out.push(n.value);
console.log(out);
```

**4.** Що виведе код?

```js
let head = { value: 1, next: { value: 2, next: { value: 3, next: null } } };
const keep = head;
while (head) head = head.next;
console.log(head, keep.value, keep.next.next.value);
```

**5.** Що виведе код?

```js
const toArray = (n) => {
  const out = [];
  for (; n; n = n.next) out.push(n.value);
  return out;
};
const head = { value: "a", next: { value: "c", next: null } };
head.next = { value: "b", next: head.next };
console.log(toArray(head));
head.next = head.next.next;
console.log(toArray(head));
```

**6.** Що виведе код?

```js
const length = (n) => (n ? 1 + length(n.next) : 0);
const last = (n) => (n.next ? last(n.next) : n.value);
const list = { value: 1, next: { value: 2, next: { value: 3, next: null } } };
console.log(length(list), last(list), length(null));
```

**7.** Що виведе код?

```js
const shared = { value: "x", next: { value: "y", next: null } };
const l1 = { value: 1, next: shared };
const l2 = { value: 2, next: { value: 3, next: shared } };
shared.next.value = "Y";
const toArray = (n) => {
  const out = [];
  for (; n; n = n.next) out.push(n.value);
  return out;
};
console.log(toArray(l1), toArray(l2), l1.next === l2.next.next);
```

**8.** Що виведе код?

```js
const nth = (head, k) => {
  let n = head;
  for (let i = 0; i < k && n; i++) n = n.next;
  return n?.value;
};
const list = { value: "a", next: { value: "b", next: { value: "c", next: null } } };
console.log(nth(list, 0), nth(list, 2), nth(list, 5), nth(null, 0));
```

**9.** Що виведе код?

```js
const a = { value: 1, next: null };
const b = { value: 1, next: null };
const c = a;
console.log(a === b, a === c, a.value === b.value, JSON.stringify(a) === JSON.stringify(b));
```

**10.** Що виведе код?

```js
const node = { value: 1, next: null };
node.next = node;
let steps = 0;
for (let n = node; n && steps < 5; n = n.next) steps++;
console.log(steps, node.next.next.next === node);
try {
  JSON.stringify(node);
} catch (e) {
  console.log(e.name);
}
```

### Рівень 2. Клас LinkedList

У задачах цього рівня використовується клас `LinkedList` з розділу 3.

**11.** Що виведе код?

```js
const l = new LinkedList();
l.push(1).push(2).unshift(0);
console.log(String(l), l.length, l.head.value, l.tail.value);
```

**12.** Що виведе код?

```js
const l = LinkedList.from("ab");
console.log(l.shift(), l.shift(), l.shift(), l.head, l.tail, l.length);
l.push("c");
console.log(String(l), l.head === l.tail);
```

**13.** Що виведе код?

```js
const l = LinkedList.from([1, 2, 3]);
console.log(l.pop(), l.pop(), String(l), l.tail === l.head, l.pop(), l.pop(), String(l));
```

**14.** Що виведе код?

```js
const l = LinkedList.from([10, 20, 30]);
l.insert(1, 15);
l.insert(4, 40);
l.insert(0, 5);
console.log(String(l), l.length, l.tail.value);
try {
  l.insert(10, 0);
} catch (e) {
  console.log(e.message);
}
```

**15.** Що виведе код?

```js
const l = LinkedList.from(["a", "b", "c", "d"]);
console.log(l.removeAt(3), l.tail.value, l.removeAt(0), l.head.value, l.removeAt(5), String(l), l.length);
```

**16.** Що виведе код?

```js
const l = LinkedList.from([1, NaN, -0, 0]);
console.log(l.indexOf(NaN), l.indexOf(0), l.indexOf(-0), l.indexOf(2), l.get(1), l.get(-1), l.get(10));
```

**17.** Що виведе код?

```js
const l = LinkedList.from([1, 2, 3, 4]);
const oldHead = l.head;
l.reverse();
console.log(String(l), l.tail === oldHead, l.tail.next, l.head.next.value);
l.push(0);
console.log(String(l));
```

**18.** Що виведе код?

```js
const l = LinkedList.from([3, 1, 2]);
console.log([...l].sort(), Math.max(...l), Array.from(l, (x) => x * 10), [...l.reverse()]);
const [first, ...rest] = l;
console.log(first, rest);
```

**19.** Що виведе код?

```js
const l = new LinkedList();
console.log(String(l), l.pop(), l.shift(), l.reverse().head, l.length);
l.unshift("x");
console.log(l.head === l.tail, l.pop(), l.head, l.tail);
```

**20.** Що виведе код?

```js
const l = LinkedList.from([1, 2, 3]);
for (const x of l) if (x === 1) l.push(4);
console.log(String(l));
const seen = [];
for (const x of l) {
  seen.push(x);
  if (x === 2) l.removeAt(2);
}
console.log(seen, String(l));
```

**21.** Що виведе код?

```js
const l = LinkedList.from([1, 2, 3]);
const node = l.getNode(1);
node.next = null;
console.log(String(l), l.length, l.tail.value);
l.push(4);
console.log(String(l));
```

**22.** Що виведе код?

```js
const a = LinkedList.from([1, 2]);
const b = LinkedList.from([3, 4]);
a.tail.next = b.head;
a.tail = b.tail;
a.length += b.length;
b.push(5);
console.log(String(a), a.length, String(b));
```

**23.** Що виведе код?

```js
const l = LinkedList.from([5, 1, 4]);
const sorted = LinkedList.from([...l].sort((x, y) => x - y));
console.log(String(sorted), String(l), sorted.head === l.head, Object.keys(l));
```

### Рівень 3. Нюанси

**24.** Що виведе код?

```js
const toArray = (n, limit = 6) => {
  const out = [];
  for (; n && out.length < limit; n = n.next) out.push(n.value);
  return out;
};
const prev = { value: "a", next: { value: "c", next: null } };
const node = { value: "b", next: null };
prev.next = node;
node.next = prev.next;
console.log(toArray(prev));
```

**25.** Що виведе код?

```js
const list = { head: null, tail: null };
const push = (v) => {
  const n = { value: v, next: null };
  if (list.tail) list.tail.next = n;
  else list.head = n;
  list.tail = n;
};
const shiftBuggy = () => {
  const v = list.head.value;
  list.head = list.head.next;
  return v;
};
push(1);
shiftBuggy();
push(2);
console.log(list.head, list.tail.value);
```

**26.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const countRec = (n) => (n ? 1 + countRec(n.next) : 0);
const list = fromArray(Array.from({ length: 100_000 }, (_, i) => i));
try {
  console.log(countRec(list));
} catch (e) {
  console.log(e.name);
}
let count = 0;
for (let n = list; n; n = n.next) count++;
console.log(count);
```

**27.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const a = fromArray([1, 2]);
const b = structuredClone(a);
const c = { ...a };
b.next.value = 20;
c.next.value = 200;
console.log(a.next.value, b.next.value, c.next === a.next);
```

**28.** Що виведе код?

```js
class Node {
  constructor(value, next = null) {
    this.value = value;
    this.next = next;
  }
}
const n = new Node(1, new Node(2));
console.log(n, JSON.stringify(n), Object.keys(n));
```

**29.** Що виведе код?

```js
const build = (n) => {
  let head = null;
  for (let i = n; i > 0; i--) head = { value: i, next: head };
  return head;
};
const list = build(5);
let slow = list;
let fast = list;
while (fast && fast.next) {
  slow = slow.next;
  fast = fast.next.next;
}
console.log(slow.value);
```

**30.** Що виведе код?

```js
const removeAll = (head, target) => {
  while (head && head.value === target) head = head.next;
  for (let n = head; n && n.next; ) {
    if (n.next.value === target) n.next = n.next.next;
    else n = n.next;
  }
  return head;
};
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
console.log(toArray(removeAll(fromArray([7, 7, 1, 7, 7, 2, 7]), 7)), toArray(removeAll(fromArray([7, 7]), 7)));
```

**31.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
const list = fromArray([1, 2, 3]);
const mapList = (n, fn) => (n ? { value: fn(n.value), next: mapList(n.next, fn) } : null);
const doubled = mapList(list, (x) => x * 2);
console.log(toArray(doubled), toArray(list), doubled.next === list.next);
```

**32.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const dedupeSorted = (head) => {
  for (let n = head; n && n.next; ) {
    if (n.value === n.next.value) n.next = n.next.next;
    else n = n.next;
  }
  return head;
};
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
console.log(toArray(dedupeSorted(fromArray([1, 1, 2, 3, 3, 3, 4]))), toArray(dedupeSorted(fromArray([2, 2]))));
```

**33.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const list = fromArray(["a", "b", "c", "d"]);
const deleteNode = (node) => {
  node.value = node.next.value;
  node.next = node.next.next;
};
const c = list.next.next;
deleteNode(list.next);
const out = [];
for (let n = list; n; n = n.next) out.push(n.value);
console.log(out, c === list.next);
```

**34.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const kthFromEnd = (head, k) => {
  let lead = head;
  for (let i = 0; i < k; i++) {
    if (!lead) return undefined;
    lead = lead.next;
  }
  let follow = head;
  while (lead) {
    lead = lead.next;
    follow = follow.next;
  }
  return follow.value;
};
const list = fromArray([10, 20, 30, 40, 50]);
console.log(kthFromEnd(list, 1), kthFromEnd(list, 5), kthFromEnd(list, 6));
```

**35.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const list = fromArray([1, 2, 3, 4, 5, 6]);
const evens = { next: null };
const odds = { next: null };
let e = evens;
let o = odds;
let i = 0;
for (let n = list; n; n = n.next, i++) {
  if (i % 2) e = e.next = n;
  else o = o.next = n;
}
e.next = null;
o.next = evens.next;
const out = [];
for (let n = odds.next; n; n = n.next) out.push(n.value);
console.log(out);
```

**36.** Що виведе код?

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const rotateRight = (head, k) => {
  if (!head) return head;
  let len = 1;
  let tail = head;
  while (tail.next) {
    tail = tail.next;
    len++;
  }
  k %= len;
  if (!k) return head;
  tail.next = head;
  let newTail = head;
  for (let i = 1; i < len - k; i++) newTail = newTail.next;
  const newHead = newTail.next;
  newTail.next = null;
  return newHead;
};
const toArray = (n) => (n ? [n.value, ...toArray(n.next)] : []);
console.log(toArray(rotateRight(fromArray([1, 2, 3, 4, 5]), 2)), toArray(rotateRight(fromArray([0, 1, 2]), 4)), toArray(rotateRight(fromArray([1, 2]), 2)));
```

### Рівень 4. Питання

**37.** Чим зв'язний список відрізняється від масиву за складністю операцій і пам'яттю?

**38.** Чому в однозв'язному списку `pop` — O(n), а `shift` — O(1)?

**39.** Навіщо зберігати посилання на хвіст і які помилки з ним найчастіші?

**40.** Як розвернути однозв'язний список за O(1) додаткової пам'яті?

**41.** Де зв'язні списки використовуються в реальних системах і в самому JavaScript?

**42.** Чому список у JavaScript часто повільніший за масив навіть там, де теоретично має перевагу?

### Рівень 5. Практика

**43.** Додайте до класу `LinkedList` методи `find(predicate)`, `remove(value)` (перше входження, повертає `boolean`), `toArray()` і `clear()`. Перевірте граничні випадки: видалення голови, хвоста, єдиного елемента й відсутнього значення.

**44.** Напишіть функціональні операції над незмінними списками `{ value, next }`: `map`, `filter`, `reduce`, `concat`, `take(n)` — без мутацій і без рекурсії (щоб працювали на довгих списках). Покажіть, що `concat` ділить другий список, а не копіює його.

**45.** Напишіть `insertSorted(head, value)`, що вставляє значення у відсортований список, зберігаючи порядок, і `insertionSortList(head)` — сортування вставками списку без створення нових вузлів (лише переставляючи посилання).

**46.** Напишіть `addNumbers(a, b)` — додавання двох невід'ємних чисел, цифри яких зберігаються у списках у зворотному порядку (`342` → `2 -> 4 -> 3`). Результат — теж список. Перевірте на числах, більших за `Number.MAX_SAFE_INTEGER`, порівнявши з `BigInt`.

**47.** Напишіть `partition(head, x)` — переставте вузли так, щоб усі значення менші за `x` йшли перед значеннями, не меншими за `x`, зберігши відносний порядок у кожній групі (стабільно), без створення нових вузлів зі значеннями (сторожові вузли дозволено).

**48.** Напишіть генератор `chunks(head, size)`, що ліниво віддає масиви по `size` значень зі списку, і функцію `splitAt(head, k)`, що розрізає список на два (повертає дві голови) без копіювання вузлів.

**49.** Реалізуйте `ListMap` — асоціативний масив на однозв'язному списку пар `{ key, value, next }` з методами `set`, `get`, `has`, `delete`, `size` і ітератором пар (порядок вставки). Додайте пересування знайденого ключа в голову при `get` (евристика move-to-front) і покажіть, як змінюється порядок.

**50.** Порівняйте пам'ять масиву й зв'язного списку з 500 000 чисел (запуск з `--expose-gc`). Виведіть округлені мегабайти і чи список займає щонайменше втричі більше.

### Рівень 6. Глибше

**51.** Видаліть вузол, маючи **лише** його самого (не хвіст).

```js
const remove = (node) => {
  node.value = node.next.value;
  node.next = node.next.next;
};
const c = { value: 3, next: null },
  b = { value: 2, next: c },
  a = { value: 1, next: b };
remove(b);
console.log(a.next.value, a.next.next);
```

**52.** Чому арена забороняє вільне місце віддати двічі?

**53.** Надрукуйте список із кінця, не розвертаючи й без рекурсії.

```js
const l = [1, 2, 3].reduceRight((next, value) => ({ value, next }), null);
const stack = [];
for (let n = l; n; n = n.next) stack.push(n.value);
console.log(stack.reverse());
```

**54.** Поміняйте місцями сусідні пари вузлів.

```js
const swap = (head) => {
  const d = { next: head };
  for (let p = d; p.next?.next; p = p.next.next) {
    const a = p.next,
      b = a.next;
    [p.next, a.next, b.next] = [b, b.next, a];
  }
  return d.next;
};
const out = [];
for (let n = swap([1, 2, 3, 4, 5].reduceRight((next, value) => ({ value, next }), null)); n; n = n.next)
  out.push(n.value);
console.log(out);
```

**55.** Розкладіть список на парні й непарні **місця** за один прохід.

```js
const split = (head) => {
  const a = { next: null },
    b = { next: null };
  let x = a,
    y = b,
    odd = true;
  for (let n = head; n; n = n.next) {
    if (odd) x = x.next = n;
    else y = y.next = n;
    odd = !odd;
  }
  y.next = null;
  x.next = b.next;
  return a.next;
};
const out = [];
for (let n = split([1, 2, 3, 4, 5].reduceRight((next, value) => ({ value, next }), null)); n; n = n.next)
  out.push(n.value);
console.log(out);
```

**56.** Яка найкоротша історія дій ловить забуте обнулення `tail`?

**57.** Скільки пам'яті займе арена на мільйон чисел?

```js
console.log((1_000_000 * (Float64Array.BYTES_PER_ELEMENT + Int32Array.BYTES_PER_ELEMENT)) / 1e6, "MB");
```

### Відповіді

1. `▶ 2 3 null true`

2. `▶ [ 5, 6, 7 ] 5 null`

3. `▶ [ 3, 2, 1 ]`

4. `▶ null 1 3`

5. Результат:

   ```text
   ▶ [ 'a', 'b', 'c' ]
   ▶ [ 'a', 'c' ]
   ```

6. `▶ 3 3 0`

7. `▶ [ 1, 'x', 'Y' ] [ 2, 3, 'x', 'Y' ] true`

8. `▶ a c undefined undefined`

9. `▶ false true true true`

10. Результат:

   ```text
   ▶ 5 true
   ▶ TypeError
   ```

11. `▶ 0 -> 1 -> 2 3 0 2`

12. Результат:

   ```text
   ▶ a b undefined null null 0
   ▶ c true
   ```

13. `▶ 3 2 1 true 1 undefined (empty)`

14. Результат:

   ```text
   ▶ 5 -> 10 -> 15 -> 20 -> 30 -> 40 6 40
   ▶ index 10 out of bounds
   ```

15. `▶ d c a b undefined b -> c 2`

16. `▶ 1 3 2 -1 NaN undefined undefined`

17. Результат:

   ```text
   ▶ 4 -> 3 -> 2 -> 1 true null 3
   ▶ 4 -> 3 -> 2 -> 1 -> 0
   ```

18. Результат:

   ```text
   ▶ [ 1, 2, 3 ] 3 [ 30, 10, 20 ] [ 2, 1, 3 ]
   ▶ 2 [ 1, 3 ]
   ```

19. Результат:

   ```text
   ▶ (empty) undefined undefined null 0
   ▶ true x null null
   ```

20. Результат:

   ```text
   ▶ 1 -> 2 -> 3 -> 4
   ▶ [ 1, 2, 4 ] 1 -> 2 -> 4
   ```

21. Результат:

   ```text
   ▶ 1 -> 2 3 3
   ▶ 1 -> 2
   ```

22. `▶ 1 -> 2 -> 3 -> 4 -> 5 4 3 -> 4 -> 5`

23. `▶ 1 -> 4 -> 5 5 -> 1 -> 4 false [ 'head', 'tail', 'length' ]`

24. `▶ [ 'a', 'b', 'b', 'b', 'b', 'b' ]`

25. `▶ null 2`

26. Результат:

   ```text
   ▶ RangeError
   ▶ 100000
   ```

27. `▶ 200 20 true`

28. `▶ Node { value: 1, next: Node { value: 2, next: null } } {"value":1,"next":{"value":2,"next":null}} [ 'value', 'next' ]`

29. `▶ 3`

30. `▶ [ 1, 2 ] []`

31. `▶ [ 2, 4, 6 ] [ 1, 2, 3 ] false`

32. `▶ [ 1, 2, 3, 4 ] [ 2 ]`

33. `▶ [ 'a', 'c', 'd' ] false`

34. `▶ 50 10 undefined`

35. `▶ [ 1, 3, 5, 2, 4, 6 ]`

36. `▶ [ 4, 5, 1, 2, 3 ] [ 2, 0, 1 ] [ 1, 2 ]`

37. Масив зберігає елементи підряд, тому доступ за індексом — O(1), але вставка й видалення на початку чи в середині вимагають зсуву — O(n); додавання в кінець — O(1) амортизовано. Список зберігає вузли окремо, кожен з посиланням на наступний, тому доступ за індексом і пошук — O(n), а вставка чи видалення після відомого вузла — O(1), без зсувів; додавання на початок — O(1), в кінець — O(1) за наявності `tail`, видалення з кінця в однозв'язному — O(n). За пам'яттю масив компактніший: список витрачає на кожен елемент об'єкт з заголовком і посиланням, вузли розкидані по купі, тож обхід гірше використовує кеш процесора, а збирач сміття працює більше. Тому в JavaScript масив — вибір за замовчуванням, а список — для частих вставок/видалень біля відомих вузлів, черг, LRU і незмінних структур.

38. `shift` видаляє голову: досить перенести `head` на `head.next`, це одна операція незалежно від довжини. `pop` видаляє хвіст, але після цього новим хвостом має стати передостанній вузол, і його `next` треба обнулити. Однозв'язний вузол знає лише наступника, не попередника, а посилання `tail` вказує на останній вузол, а не на передостанній, тому передостанній доводиться шукати проходом від голови — O(n). Рішення — двозв'язний список, де кожен вузол має `prev`, і тоді `tail = tail.prev` робить `pop` O(1); ціна — додаткове посилання на кожен вузол і більше присвоєнь при кожній зміні.

39. Без `tail` додавання в кінець вимагає пройти весь список — O(n), а з ним — O(1), що робить список придатним як чергу. Ціна — підтримувати `tail` у правильному стані в кожній мутації. Типові помилки: після видалення останнього вузла (через `shift` чи `removeAt`) не обнулити або не перевести `tail`, і тоді він вказує на вилучений вузол, а наступний `push` чіпляє новий вузол до «мертвого» вузла, недосяжного з голови; при `push` у порожній список не встановити `head`; при `reverse` забути, що стара голова стає новим хвостом; при вставці в кінець через `insert` не оновити `tail`. Корисний інваріант для тестів: або обидва `head` і `tail` дорівнюють `null`, або `tail.next === null` і `tail` досяжний з `head`.

40. Проходимо список, тримаючи три посилання: `prev` (уже розвернута частина, спочатку `null`), `node` (поточний вузол) і `next` (решта списку). На кожному кроці запам'ятовуємо `next = node.next`, розвертаємо посилання `node.next = prev`, потім зсуваємо обидва вказівники: `prev = node`, `node = next`. Коли `node` стає `null`, `prev` — нова голова, а колишня голова — хвіст з `next === null`. Кожен вузол обробляється раз, тому час O(n), а пам'ять — три змінні, O(1). Рекурсивна версія коротша, але використовує O(n) стека викликів і для довгих списків переповнює його. Порядок присвоєнь критичний: якщо змінити `node.next` до збереження `next`, решта списку втрачається.

41. Ланцюжок прототипів — однозв'язний список об'єктів через `[[Prototype]]`, і пошук властивості — це обхід цього списку. React Fiber зберігає дерево компонентів вузлами з посиланнями `child`, `sibling` і `return`, щоб рендер можна було переривати й відновлювати. LRU-кеші (у тому числі в бібліотеках на кшталт `lru-cache`) поєднують `Map` для пошуку і двозв'язний список для порядку використання. Хеш-таблиці з ланцюжками зберігають колізії в списках. Ядра ОС тримають черги процесів і списки вільних блоків пам'яті, аллокатори — вільні списки. Функціональні мови й незмінні бібліотеки використовують персистентні списки зі спільними хвостами. Блокчейн — список блоків, де посилання — хеш попереднього блоку.

42. Теоретична складність не враховує сталих множників і особливостей пам'яті. Масив V8 зберігає числа чи посилання в суцільному буфері: обхід читає пам'ять послідовно, процесор попередньо завантажує наступні кеш-лінії, а оптимізовані вбудовані методи працюють у машинному коді. Вузли списку — окремі об'єкти, розкидані по купі, тому обхід — це ланцюжок непередбачуваних звернень до пам'яті з промахами кешу; кожен вузол ще й займає більше місця, а збирач сміття мусить відстежувати мільйони дрібних об'єктів. Навіть O(n) зсув масиву — це швидке копіювання суцільного блоку пам'яті (`memmove`), тому масив виграє до досить великих розмірів. Список справді виграє, коли вставок і видалень у середині чи на початку дуже багато, коли вже є посилання на потрібний вузол, або коли потрібні незмінність і спільне використання хвостів.

43. Один з розв'язків:

   ```js
   class Node {
     constructor(value, next = null) {
       this.value = value;
       this.next = next;
     }
   }

   class LinkedList {
     head = null;
     tail = null;
     length = 0;

     static from(iterable) {
       const list = new LinkedList();
       for (const x of iterable) list.push(x);
       return list;
     }

     push(value) {
       const node = new Node(value);
       if (this.tail) this.tail.next = node;
       else this.head = node;
       this.tail = node;
       this.length++;
       return this;
     }

     find(predicate) {
       for (let n = this.head; n; n = n.next) if (predicate(n.value)) return n.value;
       return undefined;
     }

     remove(value) {
       let prev = null;
       for (let n = this.head; n; prev = n, n = n.next) {
         if (!Object.is(n.value, value)) continue;
         if (prev) prev.next = n.next;
         else this.head = n.next;
         if (n === this.tail) this.tail = prev;
         this.length--;
         return true;
       }
       return false;
     }

     toArray() {
       const out = [];
       for (let n = this.head; n; n = n.next) out.push(n.value);
       return out;
     }

     clear() {
       this.head = this.tail = null;
       this.length = 0;
     }
   }

   const l = LinkedList.from([1, 2, 3, 4]);
   const log = [l.find((x) => x > 2), l.find((x) => x > 10)];
   log.push(l.remove(1), l.toArray(), l.head.value);
   log.push(l.remove(4), l.toArray(), l.tail.value);
   log.push(l.remove(9), l.length);
   const single = LinkedList.from(["only"]);
   log.push(single.remove("only"), single.head, single.tail, single.length);
   single.push("again");
   log.push(single.toArray(), single.head === single.tail);
   l.clear();
   log.push(l.toArray(), l.length);
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   3,           undefined,
   ▶   true,        [ 2, 3, 4 ],
   ▶   2,           true,
   ▶   [ 2, 3 ],    3,
   ▶   false,       2,
   ▶   true,        null,
   ▶   null,        0,
   ▶   [ 'again' ], true,
   ▶   [],          0
   ▶ ]
   ```

44. Один з розв'язків:

   ```js
   const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
   const toArray = (n) => {
     const out = [];
     for (; n; n = n.next) out.push(n.value);
     return out;
   };

   const build = (values, tail = null) => {
     let head = tail;
     for (let i = values.length - 1; i >= 0; i--) head = { value: values[i], next: head };
     return head;
   };

   const map = (list, fn) => build(toArray(list).map(fn));
   const filter = (list, fn) => build(toArray(list).filter(fn));
   const reduce = (list, fn, acc) => {
     for (let n = list; n; n = n.next) acc = fn(acc, n.value);
     return acc;
   };
   const concat = (a, b) => build(toArray(a), b);
   const take = (list, k) => {
     const out = [];
     for (let n = list; n && out.length < k; n = n.next) out.push(n.value);
     return build(out);
   };

   const xs = fromArray([1, 2, 3, 4, 5]);
   const ys = fromArray([10, 20]);
   const joined = concat(xs, ys);
   let tailOfJoined = joined;
   for (let i = 0; i < 5; i++) tailOfJoined = tailOfJoined.next;
   const big = fromArray(Array.from({ length: 200_000 }, (_, i) => i));
   console.log(toArray(map(xs, (x) => x * x)), toArray(filter(xs, (x) => x % 2)), reduce(xs, (a, b) => a + b, 0), toArray(joined), tailOfJoined === ys, toArray(take(xs, 2)), toArray(xs));
   console.log(reduce(map(big, (x) => x % 2), (a, b) => a + b, 0));
   ```

   Перевірка:

   ```text
   ▶ [ 1, 4, 9, 16, 25 ] [ 1, 3, 5 ] 15 [
   ▶   1,  2,  3, 4,
   ▶   5, 10, 20
   ▶ ] true [ 1, 2 ] [ 1, 2, 3, 4, 5 ]
   ▶ 100000
   ```

45. Один з розв'язків:

   ```js
   const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
   const toArray = (n) => {
     const out = [];
     for (; n; n = n.next) out.push(n.value);
     return out;
   };

   function insertNode(head, node) {
     if (!head || node.value < head.value) {
       node.next = head;
       return node;
     }
     let prev = head;
     while (prev.next && prev.next.value <= node.value) prev = prev.next;
     node.next = prev.next;
     prev.next = node;
     return head;
   }

   const insertSorted = (head, value) => insertNode(head, { value, next: null });

   function insertionSortList(head) {
     let sorted = null;
     while (head) {
       const next = head.next;
       sorted = insertNode(sorted, head);
       head = next;
     }
     return sorted;
   }

   let s = fromArray([1, 3, 5]);
   s = insertSorted(s, 4);
   s = insertSorted(s, 0);
   s = insertSorted(s, 6);
   const original = fromArray([4, 2, 5, 1, 3, 2]);
   const nodes = new Set();
   for (let n = original; n; n = n.next) nodes.add(n);
   const sorted = insertionSortList(original);
   let sameNodes = true;
   for (let n = sorted; n; n = n.next) sameNodes &&= nodes.has(n);
   console.log(toArray(s), toArray(sorted), sameNodes, toArray(insertionSortList(null)));
   ```

   Перевірка:

   ```text
   ▶ [ 0, 1, 3, 4, 5, 6 ] [ 1, 2, 2, 3, 4, 5 ] true []
   ```

46. Один з розв'язків:

   ```js
   const fromDigits = (str) => [...str].reverse().reduceRight((next, d) => ({ value: Number(d), next }), null);
   const toNumberString = (n) => {
     const digits = [];
     for (; n; n = n.next) digits.push(n.value);
     return digits.reverse().join("");
   };

   function addNumbers(a, b) {
     const dummy = { value: 0, next: null };
     let tail = dummy;
     let carry = 0;
     while (a || b || carry) {
       const sum = (a?.value ?? 0) + (b?.value ?? 0) + carry;
       carry = Math.floor(sum / 10);
       tail = tail.next = { value: sum % 10, next: null };
       a = a?.next;
       b = b?.next;
     }
     return dummy.next;
   }

   const x = "98765432109876543210";
   const y = "123456789123456789";
   console.log(toNumberString(addNumbers(fromDigits("342"), fromDigits("465"))), toNumberString(addNumbers(fromDigits("999"), fromDigits("1"))), toNumberString(addNumbers(fromDigits(x), fromDigits(y))) === String(BigInt(x) + BigInt(y)));
   ```

   Перевірка:

   ```text
   ▶ 807 1000 true
   ```

47. Один з розв'язків:

   ```js
   const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
   const toArray = (n) => {
     const out = [];
     for (; n; n = n.next) out.push(n.value);
     return out;
   };

   function partition(head, x) {
     const lessDummy = { next: null };
     const restDummy = { next: null };
     let less = lessDummy;
     let rest = restDummy;
     for (let n = head; n; n = n.next) {
       if (n.value < x) less = less.next = n;
       else rest = rest.next = n;
     }
     rest.next = null;
     less.next = restDummy.next;
     return lessDummy.next;
   }

   console.log(toArray(partition(fromArray([1, 4, 3, 2, 5, 2]), 3)), toArray(partition(fromArray([5, 6]), 3)), toArray(partition(null, 1)));
   ```

   Перевірка:

   ```text
   ▶ [ 1, 2, 2, 4, 3, 5 ] [ 5, 6 ] []
   ```

48. Один з розв'язків:

   ```js
   const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
   const toArray = (n) => {
     const out = [];
     for (; n; n = n.next) out.push(n.value);
     return out;
   };

   function* chunks(head, size) {
     let chunk = [];
     for (let n = head; n; n = n.next) {
       chunk.push(n.value);
       if (chunk.length === size) {
         yield chunk;
         chunk = [];
       }
     }
     if (chunk.length) yield chunk;
   }

   function splitAt(head, k) {
     if (k <= 0) return [null, head];
     let n = head;
     for (let i = 1; i < k && n; i++) n = n.next;
     if (!n) return [head, null];
     const second = n.next;
     n.next = null;
     return [head, second];
   }

   const list = fromArray([1, 2, 3, 4, 5, 6, 7]);
   const lazy = chunks(list, 3);
   console.log(lazy.next().value, [...lazy]);
   const fourth = list.next.next.next;
   const [left, right] = splitAt(list, 3);
   console.log(toArray(left), toArray(right), right === fourth, splitAt(fromArray([1]), 5).map(toArray), splitAt(fromArray([1, 2]), 0).map(toArray));
   ```

   Перевірка:

   ```text
   ▶ [ 1, 2, 3 ] [ [ 4, 5, 6 ], [ 7 ] ]
   ▶ [ 1, 2, 3 ] [ 4, 5, 6, 7 ] true [ [ 1 ], [] ] [ [], [ 1, 2 ] ]
   ```

49. Один з розв'язків:

   ```js
   class ListMap {
     #head = null;
     #size = 0;
     constructor({ moveToFront = false } = {}) {
       this.moveToFront = moveToFront;
     }

     #find(key) {
       let prev = null;
       for (let n = this.#head; n; prev = n, n = n.next) if (Object.is(n.key, key)) return [prev, n];
       return [null, null];
     }

     set(key, value) {
       const [, node] = this.#find(key);
       if (node) node.value = value;
       else {
         const fresh = { key, value, next: null };
         if (!this.#head) this.#head = fresh;
         else {
           let last = this.#head;
           while (last.next) last = last.next;
           last.next = fresh;
         }
         this.#size++;
       }
       return this;
     }

     get(key) {
       const [prev, node] = this.#find(key);
       if (!node) return undefined;
       if (this.moveToFront && prev) {
         prev.next = node.next;
         node.next = this.#head;
         this.#head = node;
       }
       return node.value;
     }

     has(key) {
       return this.#find(key)[1] !== null;
     }

     delete(key) {
       const [prev, node] = this.#find(key);
       if (!node) return false;
       if (prev) prev.next = node.next;
       else this.#head = node.next;
       this.#size--;
       return true;
     }

     get size() {
       return this.#size;
     }

     *[Symbol.iterator]() {
       for (let n = this.#head; n; n = n.next) yield [n.key, n.value];
     }
   }

   const m = new ListMap({ moveToFront: true });
   m.set("a", 1).set("b", 2).set("c", 3).set("a", 10);
   const keys = () => [...m].map(([k]) => k).join("");
   const log = [keys(), m.get("c"), keys(), m.get("b"), keys(), m.get("missing"), m.has("a"), m.delete("a"), keys(), m.size, m.delete("zzz")];
   console.log(log, Object.fromEntries(m));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'abc', 3,
   ▶   'cab', 2,
   ▶   'bca', undefined,
   ▶   true,  true,
   ▶   'bc',  2,
   ▶   false
   ▶ ] { b: 2, c: 3 }
   ```

50. Один з розв'язків:

   ```js
   const N = 500_000;
   const heap = () => process.memoryUsage().heapUsed / 1024 / 1024;
   const measure = (build) => {
     globalThis.gc();
     const before = heap();
     const keep = build();
     globalThis.gc();
     return [keep, heap() - before];
   };
   const [arr, arrMb] = measure(() => Array.from({ length: N }, (_, i) => i));
   const [list, listMb] = measure(() => {
     let head = null;
     for (let i = N - 1; i >= 0; i--) head = { value: i, next: head };
     return head;
   });
   console.log(Math.round(arrMb), Math.round(listMb), listMb > arrMb * 3, arr.length, list.value);
   ```

   Перевірка:

   ```text
   ▶ 4 19 true 500000 0
   ```

51. `▶ 3 null`

   Копіюємо наступний у поточний. Тотожність вузлів при цьому ламається: хто тримав `c`, тримає вже викинутий вузол.

52. Воно потрапило б у список вільних двічі, і два різні елементи отримали б одне місце. У C це класична вада «подвійне звільнення».

53. `▶ [ 3, 2, 1 ]`

54. `▶ [ 2, 1, 4, 3, 5 ]`

55. `▶ [ 1, 3, 5, 2, 4 ]`

   `y.next = null` обов'язковий: інакше останній парний показував би на старого сусіда, і вийшов би цикл.

56. `push`, `shift`: список порожній, а `tail` показує на викинутий вузол. Наступний `push` причепив би елемент до нього, і елемент зник би.

57. `▶ 12 MB`
