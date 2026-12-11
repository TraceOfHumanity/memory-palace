# Стек — останній прийшов, перший пішов

Стек — абстрактний тип даних з дисципліною **LIFO** (last in, first out): елементи додаються й забираються з одного кінця — **вершини**. Як стопка тарілок: кладемо зверху, беремо зверху. Стек — одна з найважливіших структур у програмуванні: на ньому працює виклик функцій (стек викликів), скасування дій, обхід у глибину, розбір виразів і HTML, перевірка дужок, бектрекінг, «монотонний стек» для задач на кшталт «наступний більший елемент». У JavaScript стек — це зазвичай просто масив з `push` і `pop`, але важливо розуміти, чому це працює за O(1), де межі цього підходу й коли потрібна інша реалізація.

Пов'язані нотатки: [Array.md](../Array/Array.md), [Queue.md](../Queue/Queue.md), [LinkedList.md](../LinkedList/LinkedList.md), [Graph.md](../Graph/Graph.md), [monotonic-stack.md](../../../../computer-science/algorithms/techniques/monotonic-stack.md), [dfs.md](../../../../computer-science/algorithms/graphs/dfs.md), [backtracking.md](../../../../computer-science/algorithms/techniques/backtracking.md), [variables-and-execution-context](../../variables-and-execution-context).

## 1. Інтерфейс

| Операція | Опис | Складність |
|---|---|---|
| `push(x)` | покласти на вершину | O(1) амортизовано |
| `pop()` | зняти з вершини й повернути | O(1) |
| `peek()` / `top()` | подивитися вершину без зняття | O(1) |
| `isEmpty()` | чи порожній | O(1) |
| `size` | кількість елементів | O(1) |

Доступу до середини стека немає за визначенням: щоб дістати третій зверху елемент, треба зняти два верхні. Саме це обмеження робить стек корисним — порядок обробки гарантовано зворотний до порядку надходження.

```js
const stack = [];
stack.push("a");
stack.push("b", "c");
console.log(stack.at(-1), stack.pop(), stack.pop(), stack.length, stack.pop(), stack.pop(), stack.at(-1));
```

```text
▶ c c b 1 a undefined undefined
```

`pop` на порожньому масиві повертає `undefined` без помилки — це зручно, але може приховати помилку логіки, якщо `undefined` — допустиме значення в стеку.

## 2. Реалізації в JavaScript

### Масив з кінця

`push` і `pop` змінюють лише кінець масиву: не треба зсувати інші елементи. `push` іноді перевиділяє сховище (з запасом, приблизно у 1,5 раза), тому його складність — O(1) **амортизовано**. А от `unshift`/`shift` (робота з початком) — O(n), бо зсувають усі елементи: стек «з початку масиву» — помилка продуктивності.

```js
const measure = (push, pop) => {
  const arr = [];
  const t = performance.now();
  for (let i = 0; i < 50_000; i++) push(arr, i);
  for (let i = 0; i < 50_000; i++) pop(arr);
  return performance.now() - t;
};
const tail = measure((a, x) => a.push(x), (a) => a.pop());
const head = measure((a, x) => a.unshift(x), (a) => a.shift());
console.log(tail < head);
```

```text
▶ true
```

### Клас-обгортка

Обгортка ховає масив, дає зрозумілі імена операцій, забороняє доступ до середини й дозволяє кидати помилку на порожньому стеку.

```js
class Stack {
  #items = [];

  push(...values) {
    this.#items.push(...values);
    return this;
  }

  pop() {
    if (this.#items.length === 0) throw new RangeError("pop from empty stack");
    return this.#items.pop();
  }

  peek() {
    return this.#items.at(-1);
  }

  get size() {
    return this.#items.length;
  }

  isEmpty() {
    return this.#items.length === 0;
  }

  *[Symbol.iterator]() {
    for (let i = this.#items.length - 1; i >= 0; i--) yield this.#items[i];
  }
}

const s = new Stack().push(1, 2, 3);
console.log([...s], s.peek(), s.pop(), s.size, s.isEmpty());
try {
  new Stack().pop();
} catch (e) {
  console.log(e.message);
}
```

```text
▶ [ 3, 2, 1 ] 3 3 2 false
▶ pop from empty stack
```

Ітератор віддає елементи від вершини до дна — у порядку, в якому їх знімав би `pop`.

### Стек на зв'язному списку

Кожен `push` створює вузол `{ value, next }`, що вказує на попередню вершину. Немає перевиділень (кожна операція строго O(1), а не амортизовано), але кожен елемент — окремий об'єкт: більше пам'яті й гірша локальність кешу. Перевага — **незмінність**: стек-список можна «розгалужувати», бо `push` не змінює старі вузли (персистентний стек).

```js
const push = (stack, value) => ({ value, next: stack });
const toArray = (stack) => {
  const out = [];
  for (let n = stack; n; n = n.next) out.push(n.value);
  return out;
};
const base = push(push(null, "a"), "b");
const branch1 = push(base, "c1");
const branch2 = push(base, "c2");
console.log(toArray(branch1), toArray(branch2), branch1.next === branch2.next);
```

```text
▶ [ 'c1', 'b', 'a' ] [ 'c2', 'b', 'a' ] true
```

### Стек фіксованої ємності на типізованому масиві

Для мільйонів числових елементів (обходи графів, парсери) стек на `Int32Array` з індексом вершини не створює об'єктів і не перевиділяє пам'ять.

```js
class IntStack {
  #data;
  #top = 0;
  constructor(capacity) {
    this.#data = new Int32Array(capacity);
  }
  push(x) {
    if (this.#top === this.#data.length) throw new RangeError("stack overflow");
    this.#data[this.#top++] = x;
  }
  pop() {
    if (this.#top === 0) throw new RangeError("stack underflow");
    return this.#data[--this.#top];
  }
  get size() {
    return this.#top;
  }
}
const is = new IntStack(2);
is.push(7);
is.push(8);
try {
  is.push(9);
} catch (e) {
  console.log(e.message);
}
console.log(is.pop(), is.pop(), is.size);
```

```text
▶ stack overflow
▶ 8 7 0
```

| Реалізація | push | pop | Пам'ять | Коли |
|---|---|---|---|---|
| масив з кінця | O(1) амортизовано | O(1) | компактно | майже завжди |
| зв'язний список | O(1) | O(1) | об'єкт на елемент | персистентність, спільні хвости |
| типізований масив | O(1) | O(1) | мінімум, фіксована | числа, гарячий код, відома межа |

## 3. Стек викликів

Кожен виклик функції кладе на **стек викликів** кадр: аргументи, локальні змінні, адресу повернення. `return` знімає кадр. Тому рекурсія — це неявне використання стека, а надто глибока рекурсія переповнює його: `RangeError: Maximum call stack size exceeded`. Розмір стека в V8 обмежений (приблизно мегабайт, що дає порядку 10 000 кадрів — залежить від розміру кадрів).

```js
let depth = 0;
const dive = () => {
  depth++;
  dive();
};
try {
  dive();
} catch (e) {
  console.log(e.name, depth > 1000);
}
console.log(new Error("where").stack.split("\n").length > 1);
```

```text
▶ RangeError true
▶ true
```

Будь-яку рекурсію можна переписати з **явним стеком**: замість виклику — `push` стану, замість повернення — `pop`. Явний стек живе в купі, тому обмежений лише пам'яттю.

```js
const deep = { value: 0, children: [] };
let node = deep;
for (let i = 1; i < 50_000; i++) {
  const child = { value: i, children: [] };
  node.children.push(child);
  node = child;
}
const sumRecursive = (n) => n.value + n.children.reduce((s, c) => s + sumRecursive(c), 0);
const sumIterative = (root) => {
  let sum = 0;
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    sum += n.value;
    stack.push(...n.children);
  }
  return sum;
};
try {
  sumRecursive(deep);
} catch (e) {
  console.log("recursive:", e.name);
}
console.log("iterative:", sumIterative(deep));
```

```text
▶ recursive: RangeError
▶ iterative: 1249975000
```

## 4. Класичні застосування

### Перевірка дужок

Кожна відкриваюча дужка кладеться в стек, кожна закриваюча мусить відповідати вершині. Наприкінці стек має бути порожнім.

```js
const PAIRS = { ")": "(", "]": "[", "}": "{" };
const balanced = (text) => {
  const stack = [];
  for (const ch of text) {
    if ("([{".includes(ch)) stack.push(ch);
    else if (ch in PAIRS && stack.pop() !== PAIRS[ch]) return false;
  }
  return stack.length === 0;
};
console.log(["(a[b]{c})", "([)]", "((", "", "}"].map(balanced));
```

```text
▶ [ true, false, false, true, false ]
```

### Обчислення виразів

Постфіксний запис (зворотна польська нотація, RPN) обчислюється одним стеком: числа кладемо, оператор знімає два операнди й кладе результат. Інфіксний вираз переводиться в RPN алгоритмом **сортувальної станції** (shunting-yard) зі стеком операторів.

```js
const evalRPN = (tokens) => {
  const stack = [];
  const ops = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b };
  for (const t of tokens) {
    if (t in ops) {
      const b = stack.pop();
      const a = stack.pop();
      stack.push(ops[t](a, b));
    } else stack.push(Number(t));
  }
  return stack.pop();
};
console.log(evalRPN("3 4 + 2 *".split(" ")), evalRPN("5 1 2 + 4 * + 3 -".split(" ")));
```

```text
▶ 14 14
```

### Скасування й повтор

Два стеки: `undo` зберігає виконані дії, `redo` — скасовані. Нова дія очищає `redo`.

```js
class History {
  #undo = [];
  #redo = [];
  constructor(state) {
    this.state = state;
  }
  apply(next) {
    this.#undo.push(this.state);
    this.#redo.length = 0;
    this.state = next;
  }
  undo() {
    if (this.#undo.length) {
      this.#redo.push(this.state);
      this.state = this.#undo.pop();
    }
    return this.state;
  }
  redo() {
    if (this.#redo.length) {
      this.#undo.push(this.state);
      this.state = this.#redo.pop();
    }
    return this.state;
  }
}
const h = new History("");
h.apply("a");
h.apply("ab");
console.log([h.undo(), h.undo(), h.undo(), h.redo()]);
h.apply("aX");
console.log([h.redo(), h.undo()]);
```

```text
▶ [ 'a', '', '', 'a' ]
▶ [ 'aX', 'a' ]
```

### Монотонний стек

Стек, елементи якого завжди впорядковані (зростають чи спадають), дозволяє за O(n) знайти для кожного елемента наступний більший, попередній менший тощо: кожен елемент кладеться й знімається рівно раз. Детально — у [monotonic-stack.md](../../../../computer-science/algorithms/techniques/monotonic-stack.md).

```js
const nextGreater = (nums) => {
  const result = new Array(nums.length).fill(-1);
  const stack = [];
  nums.forEach((x, i) => {
    while (stack.length && nums[stack.at(-1)] < x) result[stack.pop()] = x;
    stack.push(i);
  });
  return result;
};
console.log(nextGreater([2, 1, 2, 4, 3]));
```

```text
▶ [ 4, 2, 4, -1, -1 ]
```

### Інші застосування

- **Обхід у глибину (DFS)** графів і дерев без рекурсії.
- **Бектрекінг**: стек часткових рішень (лабіринти, судоку).
- **Розбір вкладених структур**: HTML/XML-теги, JSON, шляхи `a/./b/../c`.
- **Історія навігації** браузера: два стеки, як в undo/redo.
- **Компілятори й віртуальні машини**: стекові байт-коди (JVM, WebAssembly) обчислюють вирази на стеку операндів.

## 5. Стек з мінімумом за O(1)

Поряд з основним стеком тримають стек мінімумів: на кожен `push` кладуть мінімум «на цей момент». `pop` знімає з обох. Тоді `min()` — це вершина другого стека.

```js
class MinStack {
  #items = [];
  #mins = [];
  push(x) {
    this.#items.push(x);
    this.#mins.push(this.#mins.length ? Math.min(x, this.#mins.at(-1)) : x);
  }
  pop() {
    this.#mins.pop();
    return this.#items.pop();
  }
  min() {
    return this.#mins.at(-1);
  }
}
const ms = new MinStack();
[5, 3, 7, 3, 1].forEach((x) => ms.push(x));
const mins = [ms.min()];
for (let i = 0; i < 4; i++) {
  ms.pop();
  mins.push(ms.min());
}
console.log(mins);
```

```text
▶ [ 1, 3, 3, 3, 5 ]
```

## Кілька способів зрозуміти

**1. Як стопка тарілок.** Кладемо зверху, беремо зверху; щоб дістати нижню, треба зняти всі верхні. Цього образу достатньо, щоб передбачити порядок будь-якої послідовності `push`/`pop`.

**2. Як «відкладені справи».** Коли посеред роботи з'являється вкладена задача, поточну відкладаємо на стек і беремося за нову; закінчивши, знімаємо відкладену й продовжуємо. Так працюють виклики функцій, вкладені дужки, обхід у глибину й бектрекінг.

**3. Як інверсія порядку.** Стек перевертає послідовність: що надійшло першим, вийде останнім. Тому він природно пов'язує «відкриття» з найближчим «закриттям» і вміє розвертати рядки, шляхи й історію.

**4. Як явна форма рекурсії.** Будь-який рекурсивний алгоритм використовує стек викликів неявно; переписавши його з власним стеком, отримуємо той самий алгоритм без обмеження глибини й з повним контролем над станом.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| стек на `unshift`/`shift` | O(n) на кожну операцію | `push`/`pop` з кінця |
| `pop` без перевірки на порожність | `undefined` маскує помилку | перевірка або виняток |
| `stack[stack.length]` як вершина | завжди `undefined` | `stack.at(-1)` або `stack[stack.length - 1]` |
| глибока рекурсія на великих даних | `RangeError: Maximum call stack size exceeded` | явний стек |
| `stack.push(...hugeArray)` | переповнення стека аргументів | цикл `push` або `concat` |
| у RPN операнди знімаються в неправильному порядку | `a - b` стає `b - a` | спершу `b = pop()`, потім `a = pop()` |
| забути очистити `redo` при новій дії | «відновлення» несумісних станів | `redo.length = 0` |
| зберігати в стеку посилання на змінний об'єкт | зміни видно в «знімках» | класти копії або незмінні значення |
| вважати `push` масиву строго O(1) | рідкісні перевиділення O(n) | амортизований аналіз, попередній розмір |

## Шпаргалка

```js
stack.push(x)  stack.pop()  stack.at(-1)  stack.length === 0
class Stack { #items = []; push; pop; peek; size; isEmpty; *[Symbol.iterator]() від вершини }
рекурсія → while (stack.length) { const s = stack.pop(); ...; stack.push(...next) }
дужки: відкриваюча → push, закриваюча → pop === пара; в кінці порожньо
RPN: число → push; оператор → b = pop, a = pop, push(a op b)
undo/redo: два стеки; нова дія очищає redo
монотонний стек: while (top < x) pop → «наступний більший» за O(n)
min-стек: другий стек з поточними мінімумами
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const s = [];
s.push(1);
s.push(2);
s.pop();
s.push(3);
s.push(4);
console.log(s.pop(), s.pop(), s.pop(), s.pop(), s.length);
```

**2.** Що виведе код?

```js
const s = [];
console.log(s.push("a", "b"), s.push("c"), s.at(-1), s[s.length], s[s.length - 1]);
```

**3.** Що виведе код?

```js
const out = [];
const s = [];
for (const ch of "stack") s.push(ch);
while (s.length) out.push(s.pop());
console.log(out.join(""));
```

**4.** Що виведе код?

```js
const s = [];
const ops = ["push 1", "push 2", "pop", "push 3", "peek", "pop", "pop", "pop"];
const log = [];
for (const op of ops) {
  const [cmd, arg] = op.split(" ");
  if (cmd === "push") s.push(Number(arg));
  else if (cmd === "pop") log.push(s.pop());
  else log.push(s.at(-1));
}
console.log(log);
```

**5.** Що виведе код?

```js
const a = [];
const b = [];
for (const x of [1, 2, 3]) a.push(x);
while (a.length) b.push(a.pop());
console.log(b, b.pop(), b);
```

**6.** Що виведе код?

```js
const s = [{ v: 1 }];
const top = s.at(-1);
top.v = 2;
s.push({ ...top });
s.at(-1).v = 3;
console.log(s.map((o) => o.v), top === s[0]);
```

**7.** Що виведе код?

```js
const order = [];
const f = (n) => {
  order.push(`enter ${n}`);
  if (n > 0) f(n - 1);
  order.push(`exit ${n}`);
};
f(2);
console.log(order);
```

**8.** Що виведе код?

```js
const stack = [1, 2, 3];
const [top] = stack.slice(-1);
const copy = [...stack];
copy.pop();
console.log(top, stack.length, copy.length, stack.toReversed(), stack);
```

**9.** Що виведе код?

```js
const s = [];
s.push(undefined);
console.log(s.length, s.pop(), s.pop(), s.length);
```

**10.** Що виведе код?

```js
const pushes = [1, 2, 3];
const s = [];
const popped = [];
for (const x of pushes) {
  s.push(x);
  if (x % 2) popped.push(s.pop());
}
console.log(popped, s);
```

### Рівень 2. Застосування

**11.** Що виведе код?

```js
const PAIRS = { ")": "(", "]": "[", "}": "{" };
const check = (str) => {
  const st = [];
  for (const ch of str) {
    if ("([{".includes(ch)) st.push(ch);
    else if (PAIRS[ch]) {
      if (st.pop() !== PAIRS[ch]) return `mismatch at ${ch}`;
    }
  }
  return st.length ? `unclosed ${st.join("")}` : "ok";
};
console.log(check("{[()]}"), check("{[(])}"), check("((["), check("a)b"));
```

**12.** Що виведе код?

```js
const rpn = (expr) => {
  const st = [];
  for (const t of expr.split(" ")) {
    if (/^-?\d+$/.test(t)) st.push(Number(t));
    else {
      const b = st.pop();
      const a = st.pop();
      st.push(t === "+" ? a + b : t === "-" ? a - b : t === "*" ? a * b : Math.trunc(a / b));
    }
  }
  return st;
};
console.log(rpn("2 3 4 * +"), rpn("10 2 8 * + 3 -"), rpn("7 2 /"), rpn("1 2"));
```

**13.** Що виведе код?

```js
const simplify = (path) => {
  const st = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") st.pop();
    else st.push(part);
  }
  return "/" + st.join("/");
};
console.log(simplify("/a/./b/../../c/"), simplify("/../"), simplify("/home//user/docs/../pics"));
```

**14.** Що виведе код?

```js
const decode = (s) => {
  const counts = [];
  const parts = [""];
  let num = 0;
  for (const ch of s) {
    if (/\d/.test(ch)) num = num * 10 + Number(ch);
    else if (ch === "[") {
      counts.push(num);
      parts.push("");
      num = 0;
    } else if (ch === "]") {
      const inner = parts.pop().repeat(counts.pop());
      parts[parts.length - 1] += inner;
    } else parts[parts.length - 1] += ch;
  }
  return parts[0];
};
console.log(decode("3[a]2[bc]"), decode("2[a2[c]]"), decode("ab"));
```

**15.** Що виведе код?

```js
const temps = [73, 74, 75, 71, 69, 72, 76, 73];
const wait = new Array(temps.length).fill(0);
const st = [];
temps.forEach((t, i) => {
  while (st.length && temps[st.at(-1)] < t) {
    const j = st.pop();
    wait[j] = i - j;
  }
  st.push(i);
});
console.log(wait);
```

**16.** Що виведе код?

```js
const removeAdjacentDuplicates = (s) => {
  const st = [];
  for (const ch of s) {
    if (st.at(-1) === ch) st.pop();
    else st.push(ch);
  }
  return st.join("");
};
console.log([removeAdjacentDuplicates("abbaca"), removeAdjacentDuplicates("aabb"), removeAdjacentDuplicates("abc")]);
```

**17.** Що виведе код?

```js
const back = [];
const forward = [];
let current = "home";
const visit = (page) => {
  back.push(current);
  forward.length = 0;
  current = page;
};
const goBack = () => {
  if (back.length) {
    forward.push(current);
    current = back.pop();
  }
  return current;
};
const goForward = () => {
  if (forward.length) {
    back.push(current);
    current = forward.pop();
  }
  return current;
};
visit("a");
visit("b");
console.log(goBack(), goBack(), goBack(), goForward());
visit("c");
console.log(goForward(), back);
```

**18.** Що виведе код?

```js
const tags = (html) => {
  const st = [];
  for (const [, slash, name] of html.matchAll(/<(\/?)(\w+)>/g)) {
    if (!slash) st.push(name);
    else if (st.pop() !== name) return `bad </${name}>`;
  }
  return st.length ? `unclosed <${st.at(-1)}>` : "valid";
};
console.log(tags("<div><p>hi</p></div>"), tags("<div><p></div></p>"), tags("<ul><li>"));
```

**19.** Що виведе код?

```js
const graph = { A: ["B", "C"], B: ["D"], C: ["D", "E"], D: [], E: [] };
const dfs = (start) => {
  const seen = new Set();
  const order = [];
  const st = [start];
  while (st.length) {
    const node = st.pop();
    if (seen.has(node)) continue;
    seen.add(node);
    order.push(node);
    for (const next of [...graph[node]].reverse()) st.push(next);
  }
  return order;
};
console.log(dfs("A"));
```

**20.** Що виведе код?

```js
const validSequence = (pushed, popped) => {
  const st = [];
  let j = 0;
  for (const x of pushed) {
    st.push(x);
    while (st.length && st.at(-1) === popped[j]) {
      st.pop();
      j++;
    }
  }
  return st.length === 0;
};
console.log(validSequence([1, 2, 3, 4, 5], [4, 5, 3, 2, 1]), validSequence([1, 2, 3, 4, 5], [4, 3, 5, 1, 2]));
```

**21.** Що виведе код?

```js
const isPalindrome = (str) => {
  const chars = [...str.toLowerCase()].filter((c) => /\p{L}/u.test(c));
  const st = [...chars];
  return chars.every((c) => c === st.pop());
};
console.log(isPalindrome("A man, a plan, a canal: Panama"), isPalindrome("Козак з казок"), isPalindrome("stack"));
```

**22.** Що виведе код?

```js
const st = [3, 1, 2];
const sorted = [];
while (st.length) {
  const x = st.pop();
  while (sorted.length && sorted.at(-1) > x) st.push(sorted.pop());
  sorted.push(x);
}
console.log(sorted);
```

**23.** Що виведе код?

```js
const minAddToMakeValid = (s) => {
  let open = 0;
  let add = 0;
  for (const ch of s) {
    if (ch === "(") open++;
    else if (open) open--;
    else add++;
  }
  return add + open;
};
console.log(minAddToMakeValid("())"), minAddToMakeValid("((("), minAddToMakeValid("()))(("), minAddToMakeValid(""));
```

**24.** Що виведе код?

```js
const prices = [100, 80, 60, 70, 60, 75, 85];
const span = [];
const st = [];
prices.forEach((p, i) => {
  while (st.length && prices[st.at(-1)] <= p) st.pop();
  span.push(st.length ? i - st.at(-1) : i + 1);
  st.push(i);
});
console.log(span);
```

### Рівень 3. Реалізації та стек викликів

**25.** Що виведе код?

```js
const push = (stack, value) => ({ value, next: stack });
const pop = (stack) => [stack.value, stack.next];
let s = null;
s = push(s, 1);
s = push(s, 2);
const saved = s;
s = push(s, 3);
const [v1, rest] = pop(s);
console.log(v1, rest === saved, pop(saved)[0], s.next.next.value);
```

**26.** Що виведе код?

```js
class Stack {
  #items = [];
  push(x) {
    this.#items.push(x);
    return this;
  }
  get size() {
    return this.#items.length;
  }
  *[Symbol.iterator]() {
    for (let i = this.#items.length - 1; i >= 0; i--) yield this.#items[i];
  }
}
const s = new Stack().push("a").push("b").push("c");
console.log([...s], s.size, Object.keys(s), JSON.stringify(s));
```

**27.** Що виведе код?

```js
const st = new Int8Array(3);
let top = 0;
for (const x of [100, 200, -5]) st[top++] = x;
console.log([...st], st[--top], st[--top], top);
```

**28.** Що виведе код?

```js
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
const factIter = (n) => {
  const st = [];
  while (n > 1) st.push(n--);
  let r = 1;
  while (st.length) r *= st.pop();
  return r;
};
console.log(fact(10), factIter(10), fact(0), factIter(0));
```

**29.** Що виведе код?

```js
let depth = 0;
const measure = () => {
  depth++;
  measure();
};
try {
  measure();
} catch (e) {
  console.log(e.constructor.name, e.message, depth > 1000);
}
```

**30.** Що виведе код?

```js
const big = Array.from({ length: 300_000 }, (_, i) => i);
const st = [];
try {
  st.push(...big, ...big, ...big);
} catch (e) {
  console.log(e.name);
}
for (const x of big) st.push(x);
console.log(st.length);
```

**31.** Що виведе код?

```js
const trace = () => new Error().stack.split("\n").slice(1, 4).map((l) => l.trim().split(" ")[1]);
function outer() {
  return middle();
}
function middle() {
  return inner();
}
function inner() {
  return trace();
}
console.log(outer());
```

**32.** Що виведе код?

```js
const hanoi = (n) => {
  const moves = [];
  const st = [[n, "A", "C", "B", false]];
  while (st.length) {
    const [k, from, to, via, expanded] = st.pop();
    if (k === 0) continue;
    if (expanded) moves.push(`${from}->${to}`);
    else {
      st.push([k - 1, via, to, from, false]);
      st.push([k, from, to, via, true]);
      st.push([k - 1, from, via, to, false]);
    }
  }
  return moves;
};
console.log(hanoi(2), hanoi(3).length, hanoi(10).length);
```

### Рівень 4. Питання

**33.** Чому стек на масиві треба будувати на `push`/`pop`, а не на `unshift`/`shift`, і що означає «O(1) амортизовано»?

**34.** Як пов'язані рекурсія і стек і чому глибока рекурсія падає з `RangeError`?

**35.** Як перевірити правильність дужок за допомогою стека і чому тут не досить лічильника?

**36.** Що таке монотонний стек і чому він дає O(n) у задачах на кшталт «наступний більший елемент»?

**37.** Коли стек на зв'язному списку кращий за стек на масиві?

**38.** Як реалізувати стек, що повертає мінімум за O(1), і чому не досить однієї змінної `min`?

### Рівень 5. Практика

**39.** Реалізуйте клас `Stack` з методами `push`, `pop`, `peek`, `isEmpty`, `size`, `clear`, `toArray` (від вершини до дна) і власною помилкою `EmptyStackError` для `pop`/`peek` на порожньому стеку.

**40.** Напишіть `infixToPostfix(expr)` за алгоритмом сортувальної станції (оператори `+ - * /` з пріоритетами й лівою асоціативністю, дужки) і `evaluate(expr)`, що обчислює інфіксний вираз через RPN.

**41.** Напишіть `largestRectangle(heights)` — площу найбільшого прямокутника в гістограмі за O(n) з монотонним стеком індексів.

**42.** Напишіть `trapRainWater(heights)` — скільки води затримається між стовпцями — через стек індексів за O(n).

**43.** Напишіть клас `TextEditor` з операціями `type(text)`, `deleteChars(n)`, `undo()` і `redo()`, де кожна операція зберігається в стеку як команда з методами `do`/`undo` (патерн «Команда»), а не як знімок усього тексту.

**44.** Напишіть `parseNested(str)`, що перетворює рядок на кшталт `"[1,[2,3],[[4]],5]"` на вкладені масиви без `JSON.parse` і без рекурсії, використовуючи стек масивів.

**45.** Перепишіть рекурсивний обхід дерева в прямому (preorder), симетричному (inorder) і зворотному (postorder) порядку без рекурсії, використовуючи явний стек. Перевірте на бінарному дереві.

**46.** Напишіть розв'язувач лабіринту `solveMaze(grid)` (DFS з явним стеком і відновленням шляху через карту «батьків»). `S` — старт, `E` — вихід, `#` — стіна. Поверніть довжину знайденого шляху й сам шлях символами напрямків.

**47.** Реалізуйте `MaxStack` з операціями `push`, `pop`, `top`, `max` за O(1) і перевірте на послідовності операцій, порівнюючи `max` з наївним `Math.max(...items)`.

**48.** Напишіть `asteroidCollision(asteroids)`: додатні летять праворуч, від'ємні — ліворуч; при зіткненні менший (за модулем) вибухає, рівні вибухають обидва. Поверніть стан після всіх зіткнень, використовуючи стек.

**49.** Напишіть `PersistentStack` — незмінний стек на зв'язному списку з методами `push(x)` і `pop()`, що повертають **новий** стек, полем `size` і ітератором. Покажіть, що старі версії не змінюються і ділять спільні вузли.

**50.** Порівняйте пам'ять стека на масиві й стека на зв'язному списку з 1 000 000 чисел (запустіть з `--expose-gc`). Виведіть округлені мегабайти для кожного й чи список займає щонайменше вдвічі більше.

### Відповіді

1. `▶ 4 3 1 undefined 0`

2. `▶ 2 3 c undefined c`

3. `▶ kcats`

4. `▶ [ 2, 3, 3, 1, undefined ]`

5. `▶ [ 3, 2 ] 1 [ 3, 2 ]`

6. `▶ [ 2, 3 ] true`

7. `▶ [ 'enter 2', 'enter 1', 'enter 0', 'exit 0', 'exit 1', 'exit 2' ]`

8. `▶ 3 3 2 [ 3, 2, 1 ] [ 1, 2, 3 ]`

9. `▶ 1 undefined undefined 0`

10. `▶ [ 1, 3 ] [ 2 ]`

11. `▶ ok mismatch at ] unclosed (([ mismatch at )`

12. `▶ [ 14 ] [ 23 ] [ 3 ] [ 1, 2 ]`

13. `▶ /c / /home/user/pics`

14. `▶ aaabcbc accacc ab`

15. Результат:

   ```text
   ▶ [
   ▶   1, 1, 4, 2,
   ▶   1, 1, 0, 0
   ▶ ]
   ```

16. `▶ [ 'ca', '', 'abc' ]`

17. Результат:

   ```text
   ▶ a home home a
   ▶ c [ 'home', 'a' ]
   ```

18. `▶ valid bad </div> unclosed <li>`

19. `▶ [ 'A', 'B', 'D', 'C', 'E' ]`

20. `▶ true false`

21. `▶ true true false`

22. `▶ [ 1, 2, 3 ]`

23. `▶ 1 3 4 0`

24. Результат:

   ```text
   ▶ [
   ▶   1, 1, 1, 2,
   ▶   1, 4, 6
   ▶ ]
   ```

25. `▶ 3 true 2 1`

26. `▶ [ 'c', 'b', 'a' ] 3 [] {}`

27. `▶ [ 100, -56, -5 ] -5 -56 1`

28. `▶ 3628800 3628800 1 1`

29. `▶ RangeError Maximum call stack size exceeded true`

30. Результат:

   ```text
   ▶ RangeError
   ▶ 300000
   ```

31. `▶ [ 'trace', 'inner', 'middle' ]`

32. `▶ [ 'A->B', 'A->C', 'B->C' ] 7 1023`

33. `push` і `pop` змінюють лише кінець масиву: новий елемент записується в наступну вільну комірку, `pop` зменшує довжину, інші елементи не зсуваються. `unshift` і `shift` працюють з початком, тому кожен виклик зсуває всі n елементів — O(n) на операцію і O(n²) на n операцій. «Амортизовано O(1)» означає, що окремий `push` іноді коштує O(n): коли закінчується виділене сховище, V8 виділяє більший буфер (з запасом приблизно в півтора раза) і копіює елементи. Але такі перевиділення трапляються все рідше, і сумарна вартість n операцій — O(n), тобто в середньому O(1) на операцію. Якщо потрібна гарантія O(1) для кожної операції, використовують стек на зв'язному списку або буфер фіксованої ємності.

34. Кожен виклик функції кладе на стек викликів кадр з аргументами, локальними змінними й адресою повернення, а `return` знімає його. Рекурсивна функція тримає на стеку по кадру на кожен незавершений рівень, тож рекурсія — це неявне використання стека з порядком LIFO. Стек викликів має фіксований розмір (у V8 — близько мегабайта, що дає порядку кількох тисяч–десятків тисяч кадрів залежно від їх розміру), і при його вичерпанні рушій кидає `RangeError: Maximum call stack size exceeded`. Хвостова оптимізація, що могла б прибрати кадри, у V8 не реалізована. Рішення — переписати алгоритм з явним стеком у купі: замість виклику класти стан у масив, замість повернення — знімати; глибина тоді обмежена лише пам'яттю.

35. Проходимо рядок: кожну відкриваючу дужку кладемо в стек; на закриваючій знімаємо вершину й перевіряємо, що це відповідна відкриваюча; якщо стек порожній або тип не збігається — рядок некоректний. Наприкінці стек має бути порожнім, інакше є незакриті дужки. Для одного типу дужок досить лічильника (не опускається нижче нуля і в кінці нуль), але з кількома типами лічильники не бачать порядку: у `([)]` кількості збігаються, а вкладеність порушена. Стек пам'ятає саме порядок відкриття, тому кожна закриваюча дужка звіряється з найближчою незакритою — так само компілятори перевіряють вкладеність блоків, а парсери — теги HTML.

36. Монотонний стек — стек, елементи (або індекси) якого завжди впорядковані, наприклад, значення спадають від дна до вершини. Обробляючи новий елемент, знімаємо з вершини всі елементи, менші за нього: для кожного знятого новий елемент і є «наступним більшим», — а потім кладемо новий. Хоча всередині циклу є `while`, кожен індекс кладеться в стек рівно раз і знімається не більше разу, тому сумарна кількість операцій — O(n), а не O(n²) як у наївному подвійному циклі. Та сама ідея розв'язує задачі «попередній менший», «скільки днів до теплішого», «найбільший прямокутник у гістограмі», «вода між стовпцями».

37. Масив компактніший (значення лежать поруч, менше пам'яті й краща локальність кешу) і в JavaScript зазвичай швидший, тому це вибір за замовчуванням. Зв'язний список виграє, коли потрібна гарантована O(1) на кожну операцію без періодичних перевиділень (системи реального часу, дуже великі стеки), а особливо коли потрібна персистентність: `push` створює новий вузол, що посилається на стару вершину, не змінюючи її, тож кілька версій стека можуть ділити спільний «хвіст». Це основа незмінних стеків у функціональному програмуванні, історії станів, бектрекінгу без копіювання й структурного спільного використання пам'яті. Ціна — окремий об'єкт на кожен елемент і робота збирача сміття.

38. Однієї змінної недостатньо, бо після `pop` поточного мінімуму треба знати попередній мінімум, а для цього довелося б переглянути весь стек — O(n). Рішення — допоміжний стек мінімумів: на кожен `push(x)` кладемо в нього `min(x, поточна вершина мінімумів)`, на кожен `pop` знімаємо з обох стеків. Вершина допоміжного стека завжди дорівнює мінімуму серед елементів, що зараз у стеку, бо кожен його рівень відповідає стану основного стека на тій самій глибині. Пам'ять — O(n); оптимізація: класти в стек мінімумів лише значення, що не більші за поточний мінімум, і знімати лише коли знімається рівне значення. Аналогічно реалізують стек з максимумом, сумою чи будь-якою асоціативною агрегацією.

39. Один з розв'язків:

   ```js
   class EmptyStackError extends Error {
     constructor(operation) {
       super(`${operation} on empty stack`);
       this.name = "EmptyStackError";
     }
   }

   class Stack {
     #items = [];

     push(...values) {
       for (const v of values) this.#items.push(v);
       return this;
     }

     pop() {
       if (this.isEmpty()) throw new EmptyStackError("pop");
       return this.#items.pop();
     }

     peek() {
       if (this.isEmpty()) throw new EmptyStackError("peek");
       return this.#items.at(-1);
     }

     isEmpty() {
       return this.#items.length === 0;
     }

     get size() {
       return this.#items.length;
     }

     clear() {
       this.#items.length = 0;
     }

     toArray() {
       return this.#items.toReversed();
     }
   }

   const s = new Stack().push(1, 2, 3);
   const log = [s.pop(), s.peek(), s.size, s.toArray()];
   s.clear();
   try {
     s.peek();
   } catch (e) {
     log.push(`${e.name}: ${e.message}`, e instanceof Error);
   }
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [ 3, 2, 2, [ 2, 1 ], 'EmptyStackError: peek on empty stack', true ]
   ```

40. Один з розв'язків:

   ```js
   const PRECEDENCE = { "+": 1, "-": 1, "*": 2, "/": 2 };

   function infixToPostfix(expr) {
     const output = [];
     const ops = [];
     for (const token of expr.match(/\d+(?:\.\d+)?|[-+*/()]/g)) {
       if (/\d/.test(token)) output.push(token);
       else if (token === "(") ops.push(token);
       else if (token === ")") {
         while (ops.at(-1) !== "(") output.push(ops.pop());
         ops.pop();
       } else {
         while (ops.length && ops.at(-1) !== "(" && PRECEDENCE[ops.at(-1)] >= PRECEDENCE[token]) output.push(ops.pop());
         ops.push(token);
       }
     }
     while (ops.length) output.push(ops.pop());
     return output;
   }

   function evaluate(expr) {
     const st = [];
     for (const t of infixToPostfix(expr)) {
       if (t in PRECEDENCE) {
         const b = st.pop();
         const a = st.pop();
         st.push(t === "+" ? a + b : t === "-" ? a - b : t === "*" ? a * b : a / b);
       } else st.push(Number(t));
     }
     return st.pop();
   }

   console.log(infixToPostfix("3 + 4 * 2 / (1 - 5)").join(" "), evaluate("3 + 4 * 2 / (1 - 5)"), evaluate("(2 + 3) * (7 - 4) - 10 / 4"), evaluate("8 - 3 - 2"));
   ```

   Перевірка:

   ```text
   ▶ 3 4 2 * 1 5 - / + 1 12.5 3
   ```

41. Один з розв'язків:

   ```js
   function largestRectangle(heights) {
     const st = [];
     let best = 0;
     for (let i = 0; i <= heights.length; i++) {
       const h = i === heights.length ? 0 : heights[i];
       while (st.length && heights[st.at(-1)] >= h) {
         const height = heights[st.pop()];
         const left = st.length ? st.at(-1) + 1 : 0;
         best = Math.max(best, height * (i - left));
       }
       st.push(i);
     }
     return best;
   }

   console.log(largestRectangle([2, 1, 5, 6, 2, 3]), largestRectangle([2, 4]), largestRectangle([3, 3, 3]), largestRectangle([]));
   ```

   Перевірка:

   ```text
   ▶ 10 4 9 0
   ```

42. Один з розв'язків:

   ```js
   function trapRainWater(heights) {
     const st = [];
     let water = 0;
     heights.forEach((h, i) => {
       while (st.length && heights[st.at(-1)] < h) {
         const bottom = heights[st.pop()];
         if (!st.length) break;
         const left = st.at(-1);
         const width = i - left - 1;
         water += (Math.min(heights[left], h) - bottom) * width;
       }
       st.push(i);
     });
     return water;
   }

   console.log(trapRainWater([0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]), trapRainWater([4, 2, 0, 3, 2, 5]), trapRainWater([1, 2, 3]));
   ```

   Перевірка:

   ```text
   ▶ 6 9 0
   ```

43. Один з розв'язків:

   ```js
   class TextEditor {
     text = "";
     #undo = [];
     #redo = [];

     #run(command) {
       command.do();
       this.#undo.push(command);
       this.#redo.length = 0;
       return this;
     }

     type(chunk) {
       return this.#run({
         do: () => (this.text += chunk),
         undo: () => (this.text = this.text.slice(0, -chunk.length)),
       });
     }

     deleteChars(n) {
       let removed = "";
       return this.#run({
         do: () => {
           removed = this.text.slice(-n);
           this.text = this.text.slice(0, -n);
         },
         undo: () => (this.text += removed),
       });
     }

     undo() {
       const c = this.#undo.pop();
       if (c) {
         c.undo();
         this.#redo.push(c);
       }
       return this.text;
     }

     redo() {
       const c = this.#redo.pop();
       if (c) {
         c.do();
         this.#undo.push(c);
       }
       return this.text;
     }
   }

   const ed = new TextEditor().type("Hello").type(", world").deleteChars(6);
   console.log([ed.text, ed.undo(), ed.undo(), ed.redo(), ed.redo(), ed.redo()]);
   ed.undo();
   ed.type("!");
   console.log([ed.text, ed.redo()]);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'Hello,',
   ▶   'Hello, world',
   ▶   'Hello',
   ▶   'Hello, world',
   ▶   'Hello,',
   ▶   'Hello,'
   ▶ ]
   ▶ [ 'Hello, world!', 'Hello, world!' ]
   ```

44. Один з розв'язків:

   ```js
   function parseNested(str) {
     const stack = [[]];
     let num = "";
     const flush = () => {
       if (num !== "") {
         stack.at(-1).push(Number(num));
         num = "";
       }
     };
     for (const ch of str) {
       if (ch === "[") {
         const arr = [];
         stack.at(-1).push(arr);
         stack.push(arr);
       } else if (ch === "]") {
         flush();
         stack.pop();
       } else if (ch === ",") flush();
       else if (/[-\d]/.test(ch)) num += ch;
     }
     flush();
     return stack[0][0];
   }

   const parsed = parseNested("[1,[2,-3],[[4]],[],5]");
   console.log(JSON.stringify(parsed), parsed[2][0][0], Array.isArray(parsed[3]));
   ```

   Перевірка:

   ```text
   ▶ [1,[2,-3],[[4]],[],5] 4 true
   ```

45. Один з розв'язків:

   ```js
   const node = (value, left = null, right = null) => ({ value, left, right });
   const tree = node(1, node(2, node(4), node(5)), node(3, null, node(6)));

   function preorder(root) {
     const out = [];
     const st = root ? [root] : [];
     while (st.length) {
       const n = st.pop();
       out.push(n.value);
       if (n.right) st.push(n.right);
       if (n.left) st.push(n.left);
     }
     return out;
   }

   function inorder(root) {
     const out = [];
     const st = [];
     let cur = root;
     while (cur || st.length) {
       while (cur) {
         st.push(cur);
         cur = cur.left;
       }
       cur = st.pop();
       out.push(cur.value);
       cur = cur.right;
     }
     return out;
   }

   function postorder(root) {
     const out = [];
     const st = root ? [root] : [];
     while (st.length) {
       const n = st.pop();
       out.push(n.value);
       if (n.left) st.push(n.left);
       if (n.right) st.push(n.right);
     }
     return out.reverse();
   }

   console.log(preorder(tree), inorder(tree), postorder(tree), preorder(null));
   ```

   Перевірка:

   ```text
   ▶ [ 1, 2, 4, 5, 3, 6 ] [ 4, 2, 5, 1, 3, 6 ] [ 4, 5, 2, 6, 3, 1 ] []
   ```

46. Один з розв'язків:

   ```js
   function solveMaze(grid) {
     const rows = grid.length;
     const find = (ch) => {
       for (let r = 0; r < rows; r++) {
         const c = grid[r].indexOf(ch);
         if (c >= 0) return [r, c];
       }
     };
     const start = find("S");
     const end = find("E");
     const key = ([r, c]) => `${r},${c}`;
     const parent = new Map([[key(start), null]]);
     const stack = [start];
     const dirs = [
       [0, 1, "R"],
       [1, 0, "D"],
       [0, -1, "L"],
       [-1, 0, "U"],
     ];
     while (stack.length) {
       const [r, c] = stack.pop();
       if (r === end[0] && c === end[1]) break;
       for (const [dr, dc, label] of dirs) {
         const next = [r + dr, c + dc];
         if (grid[next[0]]?.[next[1]] === undefined || grid[next[0]][next[1]] === "#" || parent.has(key(next))) continue;
         parent.set(key(next), [key([r, c]), label]);
         stack.push(next);
       }
     }
     if (!parent.has(key(end))) return null;
     const moves = [];
     for (let k = key(end); parent.get(k); k = parent.get(k)[0]) moves.push(parent.get(k)[1]);
     return [moves.length, moves.reverse().join("")];
   }

   console.log(solveMaze(["S.#", "..#", "#.E"]), solveMaze(["S#", "#E"]));
   ```

   Перевірка:

   ```text
   ▶ [ 4, 'DRDR' ] null
   ```

47. Один з розв'язків:

   ```js
   class MaxStack {
     #items = [];
     #maxes = [];

     push(x) {
       this.#items.push(x);
       this.#maxes.push(this.#maxes.length ? Math.max(x, this.#maxes.at(-1)) : x);
     }

     pop() {
       this.#maxes.pop();
       return this.#items.pop();
     }

     top() {
       return this.#items.at(-1);
     }

     max() {
       return this.#maxes.at(-1);
     }

     get items() {
       return [...this.#items];
     }
   }

   const ms = new MaxStack();
   const ops = [5, 1, 9, "pop", 7, 9, "pop", "pop", "pop", 2];
   const log = [];
   for (const op of ops) {
     if (op === "pop") ms.pop();
     else ms.push(op);
     log.push(ms.max() === Math.max(...ms.items) ? ms.max() : "MISMATCH");
   }
   console.log(log, ms.top());
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   5, 5, 9, 5, 7,
   ▶   9, 7, 5, 5, 5
   ▶ ] 2
   ```

48. Один з розв'язків:

   ```js
   function asteroidCollision(asteroids) {
     const st = [];
     for (const a of asteroids) {
       let alive = true;
       while (alive && a < 0 && st.at(-1) > 0) {
         const top = st.at(-1);
         if (top < -a) st.pop();
         else {
           if (top === -a) st.pop();
           alive = false;
         }
       }
       if (alive) st.push(a);
     }
     return st;
   }

   console.log(asteroidCollision([5, 10, -5]), asteroidCollision([8, -8]), asteroidCollision([10, 2, -5]), asteroidCollision([-2, -1, 1, 2]));
   ```

   Перевірка:

   ```text
   ▶ [ 5, 10 ] [] [ 10 ] [ -2, -1, 1, 2 ]
   ```

49. Один з розв'язків:

   ```js
   class PersistentStack {
     static EMPTY = new PersistentStack(null, 0);

     constructor(node, size) {
       this.node = node;
       this.size = size;
       Object.freeze(this);
     }

     push(value) {
       return new PersistentStack({ value, next: this.node }, this.size + 1);
     }

     pop() {
       if (!this.node) throw new RangeError("empty");
       return new PersistentStack(this.node.next, this.size - 1);
     }

     peek() {
       return this.node?.value;
     }

     *[Symbol.iterator]() {
       for (let n = this.node; n; n = n.next) yield n.value;
     }
   }

   const v1 = PersistentStack.EMPTY.push("a").push("b");
   const v2 = v1.push("c");
   const v3 = v1.pop().push("z");
   console.log([...v1], [...v2], [...v3], v2.size, v3.size, v2.node.next === v1.node, Object.isFrozen(v2));
   ```

   Перевірка:

   ```text
   ▶ [ 'b', 'a' ] [ 'c', 'b', 'a' ] [ 'z', 'a' ] 3 2 true true
   ```

50. Один з розв'язків:

   ```js
   const N = 1_000_000;
   const heapMb = () => process.memoryUsage().heapUsed / 1024 / 1024;
   const measure = (build) => {
     globalThis.gc();
     const before = heapMb();
     const keep = build();
     globalThis.gc();
     return [keep, heapMb() - before];
   };

   const [arrayStack, arrayMb] = measure(() => {
     const st = [];
     for (let i = 0; i < N; i++) st.push(i);
     return st;
   });
   const [listStack, listMb] = measure(() => {
     let head = null;
     for (let i = 0; i < N; i++) head = { value: i, next: head };
     return head;
   });

   console.log(Math.round(arrayMb), Math.round(listMb), listMb > arrayMb * 2, arrayStack.length, listStack.value);
   ```

   Перевірка:

   ```text
   ▶ 10 38 true 1000000 999999
   ```
