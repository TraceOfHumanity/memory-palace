# Visitor — патерн «відвідувач»

Є дерево виразу `1 + 2 * x`. Його треба обчислити. Потім надрукувати. Потім спростити, знайти в ньому змінні, перекласти в SQL, перевірити типи. Якщо кожну операцію дописувати методом у кожен клас вузла, через рік клас «додавання» знатиме про SQL, друк і типи — про все, крім додавання. Visitor виймає операції з вузлів і збирає кожну в одному місці.

Пов'язані нотатки: [composite](composite.md), [interpreter](interpreter.md), [[05 Рекурсія, згортки й лінивість]] (згортка дерева), [[08 Лінтер]], [поліморфізм](../common/OOP/05-polymorphism.md), [[Патерни — зміст]].

---

## 1. Що таке Visitor

Visitor — поведінковий патерн: **операцію** над структурою з вузлів різних видів виносять в окремий об'єкт із методом для кожного виду. Нова операція — новий відвідувач, а класи вузлів не чіпають.

Уявіть таблицю: рядки — види вузлів, стовпці — операції, у клітинках — код.

| | обчислити | надрукувати | спростити |
|---|---|---|---|
| число | … | … | … |
| додавання | … | … | … |
| множення | … | … | … |

Клітинки написати доведеться всі, хоч як. Вибір лише один: **як їх згрупувати у файлах**. Об'єктний стиль ріже таблицю на рядки: клас «додавання» тримає всі свої операції. Visitor ріже на стовпці: відвідувач «друк» тримає всі види. Різати так, щоб новий рядок і новий стовпець були однаково дешеві, звичайними засобами не виходить. Це відома **проблема виразу** (expression problem), і Visitor — одна з двох відповідей на неї, а не чарівний вихід.

## 2. Класична форма: подвійний виклик

```js
class Num {
  constructor(value) {
    this.value = value;
  }
  accept(v) {
    return v.num(this);
  }
}
class Add {
  constructor(left, right) {
    Object.assign(this, { left, right });
  }
  accept(v) {
    return v.add(this);
  }
}
const evaluate = {
  num: (n) => n.value,
  add(n) {
    return n.left.accept(this) + n.right.accept(this);
  },
};
const print = {
  num: (n) => String(n.value),
  add(n) {
    return `(${n.left.accept(this)} + ${n.right.accept(this)})`;
  },
};
const tree = new Add(new Num(1), new Add(new Num(2), new Num(3)));
console.log(tree.accept(evaluate), tree.accept(print));
```

```text
6 (1 + (2 + 3))
```

`accept` потрібен мовам, де метод вибирають лише за одним об'єктом: вузол каже відвідувачеві, хто він. У JavaScript вистачає поля `type`.

Розгляньмо подвійний виклик докладніше. Запис `node.visit(visitor)` мав би вибрати код **за двома** речами: видом вузла й видом операції. Мови з вибором за одним об'єктом такого не вміють, тож роблять два кроки: `tree.accept(print)` вибирає за вузлом (спрацював `Add.accept`), а той кличе `v.add(this)` — вибір за відвідувачем. Кожен крок — звичайний виклик методу.

## 3. Форма JavaScript: таблиця за `type`

```js
const visit = (node, visitor) => {
  const f = visitor[node.type];
  if (!f) throw new Error(`no visitor for ${node.type}`);
  return f(node, (child) => visit(child, visitor));
};
const num = (value) => ({ type: "num", value });
const mul = (left, right) => ({ type: "mul", left, right });
const add = (left, right) => ({ type: "add", left, right });
const simplify = {
  num: (n) => n,
  add(n, go) {
    const [l, r] = [go(n.left), go(n.right)];
    if (l.value === 0) return r;
    if (r.value === 0) return l;
    return add(l, r);
  },
  mul(n, go) {
    const [l, r] = [go(n.left), go(n.right)];
    if (l.value === 0 || r.value === 0) return num(0);
    if (l.value === 1) return r;
    if (r.value === 1) return l;
    return mul(l, r);
  },
};
const print = {
  num: (n) => String(n.value),
  add: (n, go) => `(${go(n.left)} + ${go(n.right)})`,
  mul: (n, go) => `${go(n.left)} * ${go(n.right)}`,
};
const tree = add(mul(num(1), num(7)), mul(num(5), num(0)));
console.log(visit(tree, print), "→", visit(visit(tree, simplify), print));
```

```text
(1 * 7 + 5 * 0) → 7
```

`go` передано параметром, тож відвідувач сам вирішує, чи йти в дітей і в якому порядку.

Зверніть увагу на `throw` для невідомого виду. Без нього `visitor[node.type]?.(…)` повернув би `undefined`, і додавання `undefined + 3` дало б `NaN` за десять рівнів звідси.

## 4. Обхід із гачками: як Babel і ESLint

Коли цікавить лише один вид вузлів із п'ятдесяти, писати всі п'ятдесят не хочеться. Обхід роблять спільним, а відвідувач має лише потрібне:

```js
const walk = (node, visitor, ancestors = []) => {
  if (visitor[node.type]?.enter?.(node, ancestors) === "skip") return;
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child === "object" && "type" in child)
        walk(child, visitor, [...ancestors, node]);
    }
  }
  visitor[node.type]?.exit?.(node, ancestors);
};
const program = {
  type: "program",
  body: [
    {
      type: "function",
      name: "a",
      body: [
        { type: "call", name: "console.log" },
        { type: "function", name: "b", body: [{ type: "call", name: "fetch" }] },
      ],
    },
    { type: "call", name: "console.log" },
  ],
};
const issues = [];
walk(program, {
  call: {
    enter: (n, up) => {
      if (n.name === "console.log")
        issues.push(
          `console.log in ${up.findLast((p) => p.type === "function")?.name ?? "top level"}`,
        );
    },
  },
});
console.log(issues);
```

```text
[ 'console.log in a', 'console.log in top level' ]
```

Це і є правило лінтера.

Це дві справді різні речі під однією назвою, і вибирають їх так.

| | Відвідувач керує (`go`) | Спільний обхід із гачками |
|---|---|---|
| Результат | значення кожного вузла | побічний: зауваження, заміни |
| Пропустити гілку | не покликати `go` | повернути `"skip"` |
| Змінити порядок | легко | ніяк |
| Потрібні всі види | так | лише цікаві |
| Приклад | обчислити, надрукувати | лінтер, пошук, Babel |

**Чому `exit` окремо від `enter`?** На вході дітей ще не бачили, на виході вже бачили. Тому область видимості відкривають в `enter`, закривають в `exit`, а підсумки з дітей рахують у `exit`.

## 5. Перетворити дерево

Третій поширений рід — відвідувач, що **замінює** вузли. Тут важливо не міняти дерево на місці: його можуть читати інші. Добра угода: повернули вузол — заміна, `null` — видалити, нічого — лишити. Незмінені гілки мають лишитися **тими самими** об'єктами:

```js
const isNode = (x) => x !== null && typeof x === "object" && "type" in x;
const transform = (node, rules) => {
  let changed = false;
  const copy = {};
  for (const [key, value] of Object.entries(node)) {
    if (Array.isArray(value)) {
      const next = value.flatMap((v) => (isNode(v) ? (transform(v, rules) ?? []) : [v]));
      changed ||= next.length !== value.length || next.some((v, i) => v !== value[i]);
      copy[key] = next;
    } else {
      copy[key] = isNode(value) ? transform(value, rules) : value;
      changed ||= copy[key] !== value;
    }
  }
  const current = changed ? copy : node;
  const replaced = rules[node.type]?.(current);
  return replaced === undefined ? current : replaced;
};
const call = (name, ...args) => ({ type: "call", name, args });
const num = (value) => ({ type: "num", value });
const program = {
  type: "program",
  body: [call("log", num(1)), call("max", num(2), call("double", num(3))), call("min", num(4))],
};
const result = transform(program, {
  call(n) {
    if (n.name === "log") return null;
    if (n.name === "double" && n.args[0].type === "num") return num(n.args[0].value * 2);
  },
});
console.log(JSON.stringify(result.body.map((c) => [c.name, ...c.args.map((a) => a.value)])));
console.log(
  "untouched branch is shared:",
  result.body[1] === program.body[2],
  "| original size:",
  program.body.length,
);
```

```text
[["max",2,6],["min",4]]
untouched branch is shared: true | original size: 3
```

Правила спрацьовують **знизу вгору**: коли черга дійшла до `max`, `double(3)` уже став шісткою. Тому за один прохід згортаються й вкладені вирази. Правила зверху вниз теж бувають потрібні, але там легко дістати нескінченну заміну самого себе.

## 6. Кілька операцій за один прохід

Лінтер має триста правил. Триста обходів дерева — триста разів пройти ті самі вузли. Оскільки обхід спільний, правила об'єднують: за видом вузла зберігають список усіх, кому він цікавий.

```js
const merge = (rules) => {
  const byType = {};
  for (const rule of rules)
    for (const [type, f] of Object.entries(rule)) (byType[type] ??= []).push(f);
  return byType;
};
let visited = 0;
const walk = (node, byType) => {
  visited++;
  byType[node.type]?.forEach((f) => f(node));
  node.children?.forEach((c) => walk(c, byType));
};
const found = [];
const noVar = { var: (n) => found.push(`var ${n.name}`) };
const shortNames = {
  var: (n) => n.name.length < 2 && found.push(`short name ${n.name}`),
  const: (n) => n.name.length < 2 && found.push(`short name ${n.name}`),
};
const tree = {
  type: "block",
  children: [
    { type: "var", name: "x" },
    { type: "const", name: "total" },
    { type: "const", name: "y" },
  ],
};
walk(tree, merge([noVar, shortNames]));
console.log(found, "visited:", visited);
```

```text
[ 'var x', 'short name x', 'short name y' ] visited: 4
```

Ціна: правила більше не можуть керувати обходом поодинці. Якщо одне скаже «далі не йди», інші втратять гілку; справжні лінтери такого не дозволяють.

## 7. Глибокі дерева

Рекурсивний обхід тримає в стеку викликів шлях до поточного вузла. Дерево коду неглибоке, а от «дерево», що насправді є довгим ланцюгом, — ні: мільйон вузлів у глибину переповнить стек. Тоді стек роблять самі:

```js
const deep = (n) => {
  let node = { type: "leaf" };
  for (let i = 0; i < n; i++) node = { type: "box", children: [node] };
  return node;
};
const recursive = (node) => 1 + (node.children ?? []).reduce((s, c) => s + recursive(c), 0);
function* nodes(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    yield node;
    if (node.children) stack.push(...node.children.toReversed());
  }
}
const big = deep(200000);
try {
  recursive(big);
} catch (e) {
  console.log(e.name);
}
let count = 0;
for (const _ of nodes(big)) count++;
console.log(count);
```

```text
RangeError
200001
```

Генератор `nodes` заразом перетворив обхід на послідовність: тепер до дерева годяться `filter`, `find`, `take`. Якщо вид вузла важливий лише зрідка, такого ітератора з `if` у тілі циклу часто досить, і відвідувач не потрібен.

## 8. Ціна: новий вид вузла

| | Методи у вузлах | Visitor |
|---|---|---|
| Нова **операція** | правити всі класи | один новий відвідувач |
| Новий **вид** вузла | один новий клас | правити всі відвідувачі |

Вибирайте за тим, що змінюється частіше. Невідомий вид має **падати**, а не проходити мовчки: інакше новий вузол загубиться в половині операцій.

У TypeScript обидві небезпеки ловить компілятор. Вузли — об'єднання з полем `type`, а відвідувач — таблиця, де для кожного виду є функція:

`visitor.ts`

```ts
type Node =
  | { type: "num"; value: number }
  | { type: "add"; left: Node; right: Node }
  | { type: "neg"; arg: Node };
type Visitor<R> = { [K in Node["type"]]: (node: Extract<Node, { type: K }>, go: (n: Node) => R) => R };

const evaluate: Visitor<number> = {
  num: (n) => n.value,
  add: (n, go) => go(n.left) + go(n.right),
};
```

Додали вид `neg` — і кожен відвідувач, що його не знає, стає помилкою: `Property 'neg' is missing …`. Правити доведеться всі, але забути не вдасться.

## Ключовий приклад: скільки коштує кошик

Кошик містить товари, набори зі знижкою й подарунки. Треба порахувати суму.

```js
const item = (name, price) => ({ type: "item", name, price });
const bundle = (percent, ...parts) => ({ type: "bundle", percent, parts });
const gift = (part) => ({ type: "gift", part });
const cart = bundle(
  0,
  item("Tea", 90),
  bundle(10, item("Cup", 40), item("Pot", 260)),
  gift(item("Spoon", 15)),
);
```

**Спосіб 1. Одна рекурсивна функція зі `switch`.**

```js
const total = (n) => {
  switch (n.type) {
    case "item": return n.price;
    case "bundle": return n.parts.reduce((s, p) => s + total(p), 0) * (1 - n.percent / 100);
    case "gift": return 0;
    default: throw new Error(`unknown ${n.type}`);
  }
};
console.log(total(cart));
```

```text
360
```

Для однієї операції це найкоротше. Насправді це вже відвідувач, лише без назви: усі види зібрано в одному місці.

**Спосіб 2. Методи у вузлах.**

```js
class Item {
  constructor(name, price) {
    Object.assign(this, { name, price });
  }
  total() {
    return this.price;
  }
}
class Bundle {
  constructor(percent, ...parts) {
    Object.assign(this, { percent, parts });
  }
  total() {
    return this.parts.reduce((s, p) => s + p.total(), 0) * (1 - this.percent / 100);
  }
}
class Gift {
  constructor(part) {
    this.part = part;
  }
  total() {
    return 0;
  }
}
console.log(
  new Bundle(
    0,
    new Item("Tea", 90),
    new Bundle(10, new Item("Cup", 40), new Item("Pot", 260)),
    new Gift(new Item("Spoon", 15)),
  ).total(),
);
```

```text
360
```

Новий вид («картка на 500») — один клас. Нова операція (чек, вага) — правка в кожному.

**Спосіб 3. Відвідувачі.**

```js
const visit = (visitor) =>
  function go(node) {
    if (!Object.hasOwn(visitor, node.type)) throw new Error(`no case for ${node.type}`);
    return visitor[node.type](node, go);
  };
const total = visit({
  item: (n) => n.price,
  bundle: (n, go) => n.parts.reduce((s, p) => s + go(p), 0) * (1 - n.percent / 100),
  gift: () => 0,
});
const receipt = visit({
  item: (n) => [`${n.name} ${n.price}`],
  bundle: (n, go) => [...(n.percent ? [`set -${n.percent}%`] : []), ...n.parts.flatMap(go)],
  gift: (n, go) => go(n.part).map((line) => `${line} (free)`),
});
console.log(total(cart), receipt(cart));
```

```text
360 [ 'Tea 90', 'set -10%', 'Cup 40', 'Pot 260', 'Spoon 15 (free)' ]
```

**Урок:** запитайте, що додаватимуть частіше. Видів товару мало й вони сталі, а операцій (чек, вага, податок, повернення) дедалі більше — ріжте на стовпці. Навпаки — на рядки.

## Кілька способів зрозуміти

- **Таблиця, розрізана по стовпцях.** Рядки — види, стовпці — операції.
- **Інспектор на заводі.** Приходить у кожен цех і знає, що робити саме в ньому; цехи про інспекцію не знають.
- **Рознесений `switch`.** Таблиця функцій за `type` — той самий `switch`, який можна передати як значення.
- **Згортка.** `reduce` замінює «кінець» і «елемент» списку вашими функціями; відвідувач так само замінює кожен вид вузла.

## Передбачте

**1.** У спрощувачі з розділу 3 правило `mul` перевіряє `l.value === 0` **після** `go(n.left)`. Чи спростився б `0 * (1 * 7)`, якби перевіряли `n.left.value` до обходу?

*Міркування:* цей — так, а `(1 * 0) * 7` — ні: зліва вузол `mul`, у нього немає `value`. Спершу діти, потім сам вузол.

**2.** Два правила в одному обході: перше видаляє `log`, друге рахує виклики `log`. Що порахує друге?

*Міркування:* залежить від порядку: якщо видалення раніше, то нуль. Правила, що змінюють, і правила, що читають, ставлять у різні проходи.

**3.** У дереві трапився той самий вузол двічі (спільна гілка). Скільки разів його відвідають?

*Міркування:* двічі. Для підсумку суми це правильно, для зміни на місці — біда. Якщо структура — граф, потрібна множина відвіданих.

## Типові помилки

- **Мовчати про невідомий вид.**
- **Змінювати дерево під час обходу** того самого дерева.
- **Класичний `accept` у JavaScript** там, де досить поля `type`.
- **Visitor для мінливих видів**: кожен новий вид — правка в двадцяти файлах.
- **Стан у відвідувачі між запусками**: лічильник не скинуто, другий файл дістав зауваження першого. Створюйте відвідувача функцією на кожен обхід.
- **Перевіряти дітей до їхнього обходу** у спрощеннях.

## Шпаргалка

- Операція окремо від структури.
- У JavaScript — таблиця функцій за `type`, без `accept`.
- Два вигляди: відвідувач керує обходом або спільний обхід із гачками.
- Гарний для сталих видів і мінливих операцій; навпаки — шкодить.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Навіщо в класичній формі метод `accept`?

**2.** Види фігур додають щомісяця, операцій дві. Чи брати Visitor?

**3.** Де ви вже користувалися відвідувачем?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const visitor = {
  num: (n) => n.value,
  add(n, go) {
    return go(n.left) + go(n.right);
  },
};
const visit = (n, v) => v[n.type]?.(n, (c) => visit(c, v));
console.log(
  visit(
    { type: "add", left: { type: "num", value: 1 }, right: { type: "neg", value: 2 } },
    visitor,
  ),
);
```

**5.** `enter` чи `exit`, щоб порахувати розмір теки з розмірів дітей?

**6.** Відвідувач змінює дерево під час обходу. Чим ризикує?

### Рівень 3. Написати

**7.** Знайти всі змінні виразу й обчислити його з їх значеннями.

**8.** Перетворити просте дерево документа на Markdown і на текст.

### Відповіді

1. Щоб вибрати дію за двома речами: видом вузла й видом відвідувача.

2. Ні: кожна нова фігура змусить правити всі відвідувачі. Методи у фігурах кращі.

3. Правила ESLint, плагіни Babel і PostCSS, `reviver` у `JSON.parse`.

4. `NaN` — `?.` сховав невідомий вузол, і з'явилося `NaN` без пояснення.

5. `exit`: на виході діти вже оброблені.

6. Пропустити або двічі відвідати вузли. Безпечніше повертати нове дерево.

7. Один з розв'язків:

   ```js
   const visit = (n, v) => v[n.type](n, (c) => visit(c, v));
   const variables = {
     num: () => new Set(),
     ref: (n) => new Set([n.name]),
     op: (n, go) => go(n.left).union(go(n.right)),
   };
   const operators = { "+": (a, b) => a + b, "*": (a, b) => a * b };
   const evaluate = (env) => ({
     num: (n) => n.value,
     ref(n) {
       if (!Object.hasOwn(env, n.name)) throw new Error(`${n.name} is not defined`);
       return env[n.name];
     },
     op: (n, go) => operators[n.op](go(n.left), go(n.right)),
   });
   const ref = (name) => ({ type: "ref", name });
   const expr = {
     type: "op",
     op: "+",
     left: ref("x"),
     right: { type: "op", op: "*", left: { type: "num", value: 2 }, right: ref("y") },
   };
   console.log(visit(expr, variables), visit(expr, evaluate({ x: 1, y: 5 })));
   ```

   ```text
   Set(2) { 'x', 'y' } 11
   ```

8. Один з розв'язків:

   ```js
   const visit = (n, v) =>
     typeof n === "string" ? n : v[n.type](n, () => n.children.map((c) => visit(c, v)).join(""));
   const markdown = {
     doc: (n, kids) => kids(),
     h: (n, kids) => `${"#".repeat(n.level)} ${kids()}\n`,
     p: (n, kids) => `${kids()}\n`,
     b: (n, kids) => `**${kids()}**`,
     a: (n, kids) => `[${kids()}](${n.href})`,
   };
   const plain = {
     doc: (n, kids) => kids(),
     h: (n, kids) => `${kids().toUpperCase()}\n`,
     p: (n, kids) => `${kids()}\n`,
     b: (n, kids) => kids(),
     a: (n, kids) => kids(),
   };
   const doc = {
     type: "doc",
     children: [
       { type: "h", level: 2, children: ["Tea"] },
       {
         type: "p",
         children: [
           "Very ",
           { type: "b", children: ["hot"] },
           ", see ",
           { type: "a", href: "/x", children: ["more"] },
         ],
       },
     ],
   };
   console.log(visit(doc, markdown));
   console.log(visit(doc, plain));
   ```

   ```text
   ## Tea
   Very **hot**, see [more](/x)

   TEA
   Very hot, see more
   ```
