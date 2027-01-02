# Interpreter — патерн «маленька мова для однієї справи»

Бухгалтер хоче сам міняти формулу премії: `base * 0.1 + overtime * 200`. Записати її в код — і кожна зміна потребує програміста. Виконати через `eval` — і формула зможе прочитати паролі. Interpreter — третій шлях: означити **маленьку мову**, у якій можна сказати лише те, що стосується справи, і написати для неї виконавця.

Пов'язані нотатки: [composite](composite.md), [visitor](visitor.md), [specification](specification.md), [[09 Декоратори й мови всередині мови]], [[04 Інтерпретатор]], [[08 Код, що пише код]], [[Патерни — зміст]].

---

## 1. Що таке Interpreter

Interpreter — поведінковий патерн: речення деякої мови подають деревом об'єктів, де кожен вид вузла — правило граматики, а виконання дерева — операція над ним.

У ньому дві половини, і їх варто тримати нарізно:

1. **дерево** — що сказано;
2. **виконавець** — що з цим зробити.

Третя частина, **розбір** тексту в дерево, у патерн не входить. Дерево може прийти з тексту, з JSON, з редактора з кубиками або бути складеним функціями. Тому перший крок — не синтаксис, а перелік: які **поняття** є в мові?

## 2. Спершу дерево

Для формули премії понять чотири: число, назва, дія, виклик функції.

```js
const num = (value) => ({ type: "num", value });
const name = (id) => ({ type: "name", id });
const bin = (op, left, right) => ({ type: "bin", op, left, right });
const call = (fn, ...args) => ({ type: "call", fn, args });

const operators = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b };
const functions = { min: Math.min, max: Math.max, round: Math.round };
const evaluate = (node, scope) => {
  switch (node.type) {
    case "num": return node.value;
    case "name":
      if (!Object.hasOwn(scope, node.id)) throw new Error(`unknown name "${node.id}"`);
      return scope[node.id];
    case "bin": return operators[node.op](evaluate(node.left, scope), evaluate(node.right, scope));
    case "call":
      if (!Object.hasOwn(functions, node.fn)) throw new Error(`unknown function "${node.fn}"`);
      return functions[node.fn](...node.args.map((a) => evaluate(a, scope)));
    default: throw new Error(`unknown node "${node.type}"`);
  }
};
```

```js
const bonus = bin("+", bin("*", name("base"), num(0.1)), bin("*", name("overtime"), num(200)));
console.log(
  evaluate(bonus, { base: 30000, overtime: 4 }),
  evaluate(call("min", bonus, num(3000)), { base: 30000, overtime: 4 }),
);
try {
  evaluate(name("constructor"), { base: 1 });
} catch (e) {
  console.log(e.message);
}
```

```text
3800 3000
unknown name "constructor"
```

Виконавець повторює форму дерева: кожен вид вузла — один `case`, вкладення — рекурсія. Це [composite](composite.md), над яким виконують операцію, як у [visitor](visitor.md).

Останній виклик не дрібниця. `scope["constructor"]` у звичайного об'єкта **існує** (успадковане), і звідти недалеко до довільного коду. `Object.hasOwn` пускає лише те, що ви справді поклали.

## 3. Чому це безпечно, а `eval` — ні

`eval` дає формулі **всю** силу JavaScript, і відбирати її потім — програна справа. Власна мова починає з **нуля**: є лише те, що записано в `switch`. Слова «прочитати файл» у ній немає, тож і заборонити нема чого.

Але безпечна від читання файлів не означає безпечна зовсім. Лишається час і пам'ять: вираз на мільйон вузлів, повторення, степінь. Якщо в мові є повтори, виконавцеві дають **паливо**:

```js
const run = (node, fuel) => {
  const go = (n) => {
    if (--fuel.left < 0) throw new Error("the formula is too long to run");
    if (n.type === "num") return n.value;
    if (n.type === "add") return go(n.left) + go(n.right);
    if (n.type === "repeat") { let s = 0; for (let i = 0; i < n.times; i++) s += go(n.body); return s; }
    throw new Error(`unknown node "${n.type}"`);
  };
  return go(node);
};
const one = { type: "num", value: 1 };
const loop = (times, body) => ({ type: "repeat", times, body });
console.log(run(loop(10, one), { left: 1000 }));
try {
  run(loop(1e9, loop(1e9, one)), { left: 1000 });
} catch (e) {
  console.log(e.message);
}
```

```text
10
the formula is too long to run
```

Мова без повторів і рекурсії **завжди** завершується. Це велика перевага, і віддавати її варто лише за справжню потребу.

## 4. Потім текст

Людям зручніше писати `base * 0.1 + overtime * 200`. Потрібен розбір: спершу на слова, далі на дерево. Для виразів із пріоритетами вистачає короткого методу — «чим міцніша дія, тим глибше»:

```js
const parse = (source) => {
  const tokens = [...source.matchAll(/\s*(?:(\d+(?:\.\d+)?)|([a-z_]\w*)|([-+*/(),])|(\S))/gi)].map(
    (m) => ({
      kind: m[1] ? "num" : m[2] ? "name" : m[3] ? m[3] : "bad",
      text: m[0].trim(),
      at: m.index + m[0].length - m[0].trim().length,
    }),
  );
  tokens.push({ kind: "end", text: "end of formula", at: source.length });
  let i = 0;
  const fail = (t, wanted) => {
    throw new SyntaxError(`expected ${wanted}, got ${t.text} at ${t.at}`);
  };
  const take = (kind) => (tokens[i].kind === kind ? tokens[i++] : fail(tokens[i], kind));
  const power = { "+": 1, "-": 1, "*": 2, "/": 2 };
  const primary = () => {
    const t = tokens[i];
    if (t.kind === "num") {
      i++;
      return { type: "num", value: Number(t.text) };
    }
    if (t.kind === "-") {
      i++;
      return { type: "bin", op: "-", left: { type: "num", value: 0 }, right: primary() };
    }
    if (t.kind === "(") {
      i++;
      const e = expression(0);
      take(")");
      return e;
    }
    if (t.kind !== "name") fail(t, "a value");
    i++;
    if (tokens[i].kind !== "(") return { type: "name", id: t.text };
    i++;
    const args = [];
    if (tokens[i].kind !== ")")
      do args.push(expression(0));
      while (tokens[i].kind === "," && ++i);
    take(")");
    return { type: "call", fn: t.text, args };
  };
  const expression = (min) => {
    let left = primary();
    while (power[tokens[i].kind] > min) {
      const op = tokens[i++].kind;
      left = { type: "bin", op, left, right: expression(power[op]) };
    }
    return left;
  };
  const tree = expression(0);
  take("end");
  return tree;
};
```

```js
const formula = (source) => {
  const tree = parse(source);
  return (scope) => evaluate(tree, scope);
};
console.log(
  formula("base * 0.1 + overtime * 200")({ base: 30000, overtime: 4 }),
  formula("10 - 3 - 2")({}),
  formula("min(2 + 3 * 4, 100) / 2")({}),
);
for (const bad of ["2 +", "2 $ 3", "max(1, 2"]) {
  try {
    parse(bad);
  } catch (e) {
    console.log(e.message);
  }
}
```

```text
3800 5 7
expected a value, got end of formula at 3
expected end, got $ at 2
expected ), got end of formula at 8
```

`10 - 3 - 2` дало 5, а не 9: рівна за силою дія зліва вже забрала своє (`> min`, а не `>=`). Помилка називає **місце**, бо повідомлення «неправильна формула» для бухгалтера марне. Повний шлях — із рядками, оновленням після помилки, областями видимості — у [[02 Парсер]].

## 5. Одне дерево, багато виконавців

Найбільша користь не у виконанні. Дерево можна **прочитати** інакше.

**Від чого залежить формула** — щоб перевірити назви ще при збереженні, а не в день виплат:

```js
const namesIn = (n) =>
  n.type === "name"
    ? [n.id]
    : [n.left, n.right, ...(n.args ?? [])].filter(Boolean).flatMap(namesIn);
const check = (source, known) =>
  [...new Set(namesIn(parse(source)))].filter((id) => !known.includes(id));
console.log(check("base * 0.1 + overtme * 200", ["base", "overtime"]));
```

```text
[ 'overtme' ]
```

**Як вийшло це число** — головне питання до будь-якої премії:

```js
const explain = (n, scope) => {
  if (n.type === "num") return { value: n.value, text: String(n.value) };
  if (n.type === "name") return { value: evaluate(n, scope), text: `${n.id}(${scope[n.id]})` };
  if (n.type === "call") {
    const args = n.args.map((a) => explain(a, scope));
    const value = evaluate(n, scope);
    return { value, text: `${n.fn}(${args.map((a) => a.text).join(", ")}) = ${value}` };
  }
  const [l, r] = [explain(n.left, scope), explain(n.right, scope)];
  return { value: evaluate(n, scope), text: `${l.text} ${n.op} ${r.text}` };
};
const { value, text } = explain(parse("base * 0.1 + overtime * 200"), { base: 30000, overtime: 4 });
console.log(`${text} = ${value}`);
```

```text
base(30000) * 0.1 + overtime(4) * 200 = 3800
```

(Дужки цей короткий друк губить; як їх повернути, показує задача 8.)

**Переклад** в іншу мову (SQL, формула таблиці) — теж виконавець, лише повертає текст. `eval` не дав би нічого з цього.

## 6. Швидкість: від обходу до замикань

Обхід дерева щоразу перепитує `node.type`. Якщо формулу виконують мільйон разів, її один раз **перетворюють на функцію** з уже вибраними гілками:

```js
const compile = (n) => {
  switch (n.type) {
    case "num": {
      const v = n.value;
      return () => v;
    }
    case "name": {
      const id = n.id;
      return (s) => s[id];
    }
    case "bin": {
      const [f, l, r] = [operators[n.op], compile(n.left), compile(n.right)];
      return (s) => f(l(s), r(s));
    }
    case "call": {
      const f = functions[n.fn];
      const args = n.args.map(compile);
      return (s) => f(...args.map((a) => a(s)));
    }
  }
};
const tree = parse("base * 0.1 + overtime * 200 - (base + 1) / 7");
const fast = compile(tree);
const rows = Array.from({ length: 300000 }, (_, i) => ({ base: i, overtime: i % 9 }));
const time = (f) => {
  let sum = 0;
  const t = performance.now();
  for (const r of rows) sum += f(r);
  return [performance.now() - t, sum];
};
for (let i = 0; i < 3; i++) {
  time((r) => evaluate(tree, r));
  time(fast);
}
const [slowTime, a] = time((r) => evaluate(tree, r));
const [fastTime, b] = time(fast);
console.log("same answers:", a === b, "| closures are faster:", fastTime < slowTime);
```

```text
same answers: true | closures are faster: true
```

Наступні сходинки — байткод і власна машина: [[05 Байткод і власна машина]]. Для формул вони майже ніколи не потрібні.

## 7. Мова всередині мови

Часто тексту й не треба: дерево будують звичайними функціями JavaScript. Так роблять будівники запитів, перевірки схем, опис анімацій:

```js
const seq = (...steps) => ({ type: "seq", steps });
const wait = (ms) => ({ type: "wait", ms });
const move = (x) => ({ type: "move", x });
const both = (...steps) => ({ type: "both", steps });
const duration = (n) =>
  ({
    wait: () => n.ms,
    move: () => 100,
    seq: () => n.steps.reduce((s, x) => s + duration(x), 0),
    both: () => Math.max(...n.steps.map(duration)),
  })[n.type]();
const describe = (n) =>
  ({
    wait: () => `wait ${n.ms}`,
    move: () => `move to ${n.x}`,
    seq: () => n.steps.map(describe).join(", then "),
    both: () => `(${n.steps.map(describe).join(" while ")})`,
  })[n.type]();
const intro = seq(move(10), both(move(50), wait(300)), wait(50));
console.log(duration(intro), "|", describe(intro));
```

```text
450 | move to 10, then (move to 50 while wait 300), then wait 50
```

Розбору немає, підказки редактора й перевірка типів — задарма. Ціна: писати такою мовою може лише програміст. Докладніше — [[09 Декоратори й мови всередині мови]].

## 8. Чи варто

Власна мова — це синтаксис, повідомлення про помилки, документація й підтримка старих формул назавжди. Вона виправдана, коли збіглися три умови: правила змінюють **часто**, змінюють їх **не програмісти**, і **галузь вузька**. Інакше є дешевші сходинки:

1. налаштування (числа й прапорці);
2. вибір зі списку готових правил;
3. дані-умови ([specification](specification.md));
4. мова виразів;
5. справжня мова сценаріїв — і тоді беруть **готову** (Lua, CEL, JSONLogic), а не свою.

Окрема небезпека — повзучий ріст: сьогодні `if`, завтра змінні, за рік погана мова програмування без налагоджувача.

## Ключовий приклад: коли показувати банер

«Якщо сума понад 500 і місто не Київ».

**Спосіб 1. Код.**

```js
const show = ({ total, city }) => total > 500 && city !== "Kyiv";
console.log(show({ total: 700, city: "Lviv" }));
```

```text
true
```

Ідеально, доки правило міняє програміст.

**Спосіб 2. Дані.**

```js
const rule = ["and", [">", "total", 500], ["!=", "city", "Kyiv"]];
const ops = {
  ">": (o, [k, v]) => o[k] > v,
  "!=": (o, [k, v]) => o[k] !== v,
  and: (o, parts) => parts.every((p) => test(p, o)),
};
const test = ([op, ...args], o) => ops[op](o, args);
console.log(test(rule, { total: 700, city: "Lviv" }), test(rule, { total: 700, city: "Kyiv" }));
```

```text
true false
```

Це вже інтерпретатор, лише без тексту. Правило складають у редакторі галочками й зберігають як JSON.

**Спосіб 3. Текст.**

```js
const parse = (text) => {
  const parts = text.split(/\s+and\s+/);
  const one = (s) => {
    const m = /^(\w+)\s*(>|!=)\s*(?:(\d+)|"([^"]*)")$/.exec(s.trim());
    if (!m) throw new SyntaxError(`cannot read "${s}"`);
    return [m[2], m[1], m[3] ? Number(m[3]) : m[4]];
  };
  return ["and", ...parts.map(one)];
};
console.log(JSON.stringify(parse('total > 500 and city != "Kyiv"')));
try {
  parse("total is big");
} catch (e) {
  console.log(e.message);
}
```

```text
["and",[">","total",500],["!=","city","Kyiv"]]
cannot read "total is big"
```

Той самий виконавець, інший вхід. Розбір регулярними виразами тримається, доки немає дужок.

**Урок:** суть патерну — в **дереві**, а не в тексті. Зробіть спершу дерево й виконавця; синтаксис додасте, якщо хтось справді писатиме правила руками.

## Кілька способів зрозуміти

- **Ноти.** Запис не звучить сам; той самий аркуш грає скрипка й рояль, а критик читає мовчки.
- **Composite + рекурсія.** Граматика — рекурсивне означення, виконавець — рекурсивна функція.
- **Таблиця замість `eval`.** Дозволено лише те, що в ній є.
- **Програма як дані.** Доки її не виконано, її можна перевірити, пояснити й переписати.

## Передбачте

**1.** `2 - -3` у нашому розборі?

*Міркування:* 5: після бінарного мінуса `primary` бачить ще один і читає його як «нуль мінус».

**2.** `-2 * 3` — яке вийде дерево, і чи зашкодить?

*Міркування:* `(0 - 2) * 3`: унарний мінус узяв лише найближче. Відповідь та сама. Якби був степінь, `-2 ^ 2` дало б 4 замість звичних −4.

**3.** Формула `1 / 0`. Що піде у відомість?

*Міркування:* `Infinity`, мовчки. Мова грошей має сказати про це сама: перевіряйте ділення й остаточне `Number.isFinite`.

```js
console.log(["2 - -3", "-2 * 3", "1 / 0"].map((s) => evaluate(parse(s), {})));
```

```text
[ 5, -6, Infinity ]
```

## Типові помилки

- **`eval` або `new Function`** з текстом користувача.
- **Пошук назви без `hasOwn`.**
- **Мова без перевірки при збереженні**: помилка спливе в день виконання.
- **Повідомлення без місця.**
- **Повтори без палива.**
- **Розбір, змішаний із виконанням**: пояснити чи перевірити вже не вийде.
- **Своя мова там, де вистачило б трьох галочок.**

## Шпаргалка

- Дерево — що сказано; виконавець — що зробити; текст — необов'язковий.
- Кожен вид вузла — одна гілка, невідомий — помилка.
- Дозволене перелічують; назви шукають через `hasOwn`.
- Без повторів мова завжди завершується.
- Ті самі дерева: виконати, перевірити назви, пояснити, перекласти, скомпілювати в замикання.
- Спершу дешевші сходинки: налаштування, вибір, умови-дані.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які дві частини має патерн і яка третя до нього не входить?

**2.** Чому власна мова безпечніша за `eval` із забороненими словами?

**3.** Які інтерпретатори ви вже використовуєте в JavaScript щодня?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const go = (n) =>
  Array.isArray(n) ? { "+": (a, b) => a + b, "*": (a, b) => a * b }[n[0]](go(n[1]), go(n[2])) : n;
console.log(go(["+", 2, ["*", 3, ["+", 1, 1]]]));
```

**5.** У мову додали `if(умова, а, б)` як звичайну функцію. Чим погано `if(n > 0, 1 / n, 0)` з перевіркою ділення?

**6.** Формули зберігають текстом. Функцію `round` перейменували на `roundTo`. Що зі старими?

### Рівень 3. Написати

**7.** Спрощення дерева: обчислити сталі частини, прибрати `x * 1` і `x + 0`.

**8.** Друк дерева назад у текст без зайвих дужок; перевірити, що `parse(print(t))` дає те саме дерево.

**9.** Таблиця з формулами, що посилаються одна на одну, з виявленням кола.

### Відповіді

1. Дерево й виконавець. Розбір тексту — окрема справа.

2. Дозволене перелічено, решти не існує. Заборона намагається вгадати все погане в мові, де до того самого веде безліч шляхів.

3. Регулярні вирази, шаблони, `JSON.parse`, запити до бази, селектори CSS.

4. `8`: 2 + 3 · 2.

5. Функція отримує вже обчислені аргументи, тож `1 / n` виконають і при нулі. `if` має бути окремим видом вузла, який обчислює лише потрібну гілку.

6. Вони зламаються. Або лишити стару назву псевдонімом, або раз прочитати всі формули деревами, перейменувати й записати. Версію мови зберігайте біля формули.

7. Один із розв'язків:

   ```js
   const isNum = (n, v) => n.type === "num" && (v === undefined || n.value === v);
   const simplify = (n) => {
     if (n.type === "call") return { ...n, args: n.args.map(simplify) };
     if (n.type !== "bin") return n;
     const [left, right] = [simplify(n.left), simplify(n.right)];
     if (isNum(left) && isNum(right)) return num(operators[n.op](left.value, right.value));
     if ((n.op === "*" || n.op === "/") && isNum(right, 1)) return left;
     if (n.op === "*" && isNum(left, 1)) return right;
     if ((n.op === "+" || n.op === "-") && isNum(right, 0)) return left;
     if (n.op === "+" && isNum(left, 0)) return right;
     return { ...n, left, right };
   };
   console.log(
     JSON.stringify(simplify(parse("x * (3 - 2) + 0"))),
     JSON.stringify(simplify(parse("2 * 30 + y"))),
   );
   ```

   ```text
   {"type":"name","id":"x"} {"type":"bin","op":"+","left":{"type":"num","value":60},"right":{"type":"name","id":"y"}}
   ```

   `x * 0` не чіпаємо: для `x = Infinity` це `NaN`, а не нуль.

8. Один із розв'язків:

   ```js
   const power = { "+": 1, "-": 1, "*": 2, "/": 2 };
   const print = (n, min = 0) => {
     if (n.type === "num") return String(n.value);
     if (n.type === "name") return n.id;
     if (n.type === "call") return `${n.fn}(${n.args.map((a) => print(a)).join(", ")})`;
     const p = power[n.op];
     const text = `${print(n.left, p)} ${n.op} ${print(n.right, p + 1)}`;
     return p < min ? `(${text})` : text;
   };
   for (const s of ["(a + b) * c", "a - (b - c)", "(a - b) - c", "max((1 + 2), x) / (y * 2)"]) {
     const tree = parse(s);
     console.log(print(tree), JSON.stringify(parse(print(tree))) === JSON.stringify(tree));
   }
   ```

   ```text
   (a + b) * c true
   a - (b - c) true
   a - b - c true
   max(1 + 2, x) / (y * 2) true
   ```

   Праворуч потрібна **більша** сила (`p + 1`), інакше `a - (b - c)` утратило б дужки й сенс.

9. Один із розв'язків:

   ```js
   const sheet = (cells) => {
     const ready = new Map();
     const path = [];
     const get = (id) => {
       if (ready.has(id)) return ready.get(id);
       if (!Object.hasOwn(cells, id)) throw new Error(`no cell ${id}`);
       if (path.includes(id)) throw new Error(`cycle: ${[...path, id].join(" → ")}`);
       path.push(id);
       try {
         const scope = new Proxy(
           {},
           {
             get: (_, k) => get(k),
             getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
           },
         );
         ready.set(id, evaluate(parse(String(cells[id])), scope));
         return ready.get(id);
       } finally {
         path.pop();
       }
     };
     return get;
   };
   console.log(sheet({ price: 100, tax: "price * 0.2", total: "price + tax" })("total"));
   try {
     sheet({ a: "b + 1", b: "a * 2" })("a");
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   120
   cycle: a → b → a
   ```

   Область видимості ледача: комірку обчислюють, коли до неї дійшли.
