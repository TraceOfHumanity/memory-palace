# Visitor — патерн «відвідувач»

## 1. Що таке Visitor

Visitor — поведінковий патерн: **операцію** над структурою з вузлів різних видів виносять в окремий об'єкт із методом для кожного виду. Нова операція — новий відвідувач, а класи вузлів не чіпають.

Коли корисно: види вузлів сталі, а операцій багато й додають нові. Найперший приклад — дерево коду: його друкують, перевіряють, спрощують, перекладають.

Пов'язані нотатки: [composite](composite.md), [[05 Рекурсія, згортки й лінивість]] (згортка дерева), [поліморфізм](../common/OOP/05-polymorphism.md), [[Патерни — зміст]].

## 2. Класична форма: подвійний виклик

```js
class Num {
  constructor(value) { this.value = value; }
  accept(v) { return v.num(this); }
}
class Add {
  constructor(left, right) { Object.assign(this, { left, right }); }
  accept(v) { return v.add(this); }
}
const evaluate = { num: (n) => n.value, add(n) { return n.left.accept(this) + n.right.accept(this); } };
const print = { num: (n) => String(n.value), add(n) { return `(${n.left.accept(this)} + ${n.right.accept(this)})`; } };
const tree = new Add(new Num(1), new Add(new Num(2), new Num(3)));
console.log(tree.accept(evaluate), tree.accept(print));
```

```text
6 (1 + (2 + 3))
```

`accept` потрібен мовам, де метод вибирають лише за одним об'єктом: вузол каже відвідувачеві, хто він. У JavaScript вистачає поля `type`.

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
const print = { num: (n) => String(n.value), add: (n, go) => `(${go(n.left)} + ${go(n.right)})`, mul: (n, go) => `${go(n.left)} * ${go(n.right)}` };
const tree = add(mul(num(1), num(7)), mul(num(5), num(0)));
console.log(visit(tree, print), "→", visit(visit(tree, simplify), print));
```

```text
(1 * 7 + 5 * 0) → 7
```

`go` передано параметром, тож відвідувач сам вирішує, чи йти в дітей і в якому порядку.

## 4. Обхід із гачками: як Babel і ESLint

Коли цікавить лише один вид вузлів із п'ятдесяти, писати всі п'ятдесят не хочеться. Обхід роблять спільним, а відвідувач має лише потрібне:

```js
const walk = (node, visitor, ancestors = []) => {
  if (visitor[node.type]?.enter?.(node, ancestors) === "skip") return;
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child === "object" && "type" in child) walk(child, visitor, [...ancestors, node]);
    }
  }
  visitor[node.type]?.exit?.(node, ancestors);
};
const program = {
  type: "program",
  body: [
    { type: "function", name: "a", body: [{ type: "call", name: "console.log" }, { type: "function", name: "b", body: [{ type: "call", name: "fetch" }] }] },
    { type: "call", name: "console.log" },
  ],
};
const issues = [];
walk(program, { call: { enter: (n, up) => { if (n.name === "console.log") issues.push(`console.log in ${up.findLast((p) => p.type === "function")?.name ?? "top level"}`); } } });
console.log(issues);
```

```text
[ 'console.log in a', 'console.log in top level' ]
```

Це і є правило лінтера.

## 5. Ціна: новий вид вузла

| | Методи у вузлах | Visitor |
|---|---|---|
| Нова **операція** | правити всі класи | один новий відвідувач |
| Новий **вид** вузла | один новий клас | правити всі відвідувачі |

Вибирайте за тим, що змінюється частіше. Невідомий вид має **падати**, а не проходити мовчки: інакше новий вузол загубиться в половині операцій.

## Підсумок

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
const visitor = { num: (n) => n.value, add(n, go) { return go(n.left) + go(n.right); } };
const visit = (n, v) => v[n.type]?.(n, (c) => visit(c, v));
console.log(visit({ type: "add", left: { type: "num", value: 1 }, right: { type: "neg", value: 2 } }, visitor));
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
   const variables = { num: () => new Set(), ref: (n) => new Set([n.name]), op: (n, go) => go(n.left).union(go(n.right)) };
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
   const expr = { type: "op", op: "+", left: ref("x"), right: { type: "op", op: "*", left: { type: "num", value: 2 }, right: ref("y") } };
   console.log(visit(expr, variables), visit(expr, evaluate({ x: 1, y: 5 })));
   ```

   ```text
   Set(2) { 'x', 'y' } 11
   ```

8. Один з розв'язків:

   ```js
   const visit = (n, v) => (typeof n === "string" ? n : v[n.type](n, () => n.children.map((c) => visit(c, v)).join("")));
   const markdown = { doc: (n, kids) => kids(), h: (n, kids) => `${"#".repeat(n.level)} ${kids()}\n`, p: (n, kids) => `${kids()}\n`, b: (n, kids) => `**${kids()}**`, a: (n, kids) => `[${kids()}](${n.href})` };
   const plain = { doc: (n, kids) => kids(), h: (n, kids) => `${kids().toUpperCase()}\n`, p: (n, kids) => `${kids()}\n`, b: (n, kids) => kids(), a: (n, kids) => kids() };
   const doc = { type: "doc", children: [{ type: "h", level: 2, children: ["Tea"] }, { type: "p", children: ["Very ", { type: "b", children: ["hot"] }, ", see ", { type: "a", href: "/x", children: ["more"] }] }] };
   console.log(visit(doc, markdown));
   console.log(visit(doc, plain));
   ```

   ```text
   ## Tea
   Very **hot**, see [more](/x)

   TEA
   Very hot, see more
   ```
