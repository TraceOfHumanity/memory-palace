# Оптимізації на SSA

Кожна окрема оптимізація виглядає кумедно: `x * 1`, `if (false)`, двічі порахувати те саме — хто таке пише? Ніхто. Це пишуть **інші оптимізації**: підставили тіло функції, сталі, розгорнули узагальнення — і код повен дурниць, які лишилося вимести. Сила компілятора — не в одному хитрому проході, а в тому, як маленькі й тупі живлять одне одного.

Пов'язані нотатки: [[11 Домінатори і SSA]], [[10 Аналіз потоку даних]], [[13 Цикли, вбудовування і пам'ять]], [[21 Чи можна вірити компілятору]], [[Компілятори — зміст]].

---

Код спирається на файли з попередніх нотаток: `ir.mjs`, `lower.mjs`, `tidy.mjs` — [[09 Проміжний код і граф керування]]; `dataflow.mjs` — [[10 Аналіз потоку даних]]; `ssa.mjs` — [[11 Домінатори і SSA]].

## 1. Сталі, що йдуть крізь умови

Згортання: `60 * 60` → 3600. Поширення: `k = 5; x = k + 1` → x = 6. Мертва гілка: `if (0)`.

Кожне окремо просте, але є коло: щоб довести, що x стала, треба знати, що гілка мертва; щоб знати, що гілка мертва, — що x стала. Окремі проходи, хоч скільки їх ганяй, такого не розплутають:

```text
x = 1
while (…) {
  if (x != 1) x = 2      ← якщо x завжди 1, сюди не дійти, отже x завжди 1
}
```

**SCCP** (Вегман, Задек, 1991) робить обидва **разом** і **оптимістично**: усе недосяжне, доки не доведено; кожне значення — «ще не бачили». Правду нарощуємо, доки не усталиться.

Значення з решітки: ⊤ (не бачили) → число → «?» (будь-що). φ зливає лише аргументи з **досяжних** стрілок.

## 2. Однакові обчислення

**Нумерація значень** (GVN): однакова дія над однаковими значеннями — те саме значення. У SSA досить таблиці `дія + аргументи → ім'я`. Але вжити знайдене можна, лише якщо воно **домінує**: інакше на нашому шляху його могли й не обчислити. Тому обходимо дерево домінаторів, і таблиця діє, доки ми в піддереві.

Переставні дії впорядковують: `a + b` і `b + a` — один ключ.

## 3. Мертве

Наївно: немає вжитків — викинь. Але `u = u + 1` у циклі вживає сам себе. Оптимістично навпаки: **усе мертве**, доки не доведено потрібність. Корені — те, що видно ззовні: `print`, `store`, `return`, умови. Від них — назад за аргументами.

`optimize.mjs`

```js
import { calculate, next, previous, pure } from "./ir.mjs";
import { dominators } from "./ssa.mjs";

const substitute = (blocks, names) => {
  const get = (arg) => {
    while (names.has(arg)) arg = names.get(arg);
    return arg;
  };
  for (const block of blocks.values()) {
    for (const instruction of block.code) instruction.args = instruction.args.map(get);
    if (block.end[0] !== "jump") block.end[1] = get(block.end[1]);
  }
};
export const constants = (blocks) => {
  const first = blocks.keys().next().value;
  const written = new Set([...blocks.values()].flatMap(({ code }) => code.map(({ to }) => to)));
  const values = new Map();
  const edges = new Set();
  const reached = new Set([first]);
  const get = (arg) => (typeof arg === "number" ? arg : written.has(arg) ? values.get(arg) : "?");
  const evaluate = ({ op, args, from }, label) => {
    if (op === "phi") {
      const seen = new Set(args.filter((_, i) => edges.has(`${from[i]}>${label}`)).map(get).filter((v) => v !== undefined));
      return seen.size > 1 ? "?" : [...seen][0];
    }
    if (!pure(op)) return "?";
    const given = args.map(get);
    if (given.includes("?") || ((op === "/" || op === "%") && given[1] === 0)) return "?";
    return given.includes(undefined) ? undefined : calculate(op, ...given);
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const label of reached) {
      const { code, end } = blocks.get(label);
      for (const instruction of code) {
        if (instruction.to === null) continue;
        const value = evaluate(instruction, label);
        if (value === values.get(instruction.to)) continue;
        values.set(instruction.to, value);
        changed = true;
      }
      const test = end[0] === "branch" ? get(end[1]) : "?";
      const targets = end[0] === "branch" && test !== "?" ? (test === undefined ? [] : [test ? end[2] : end[3]]) : next(blocks.get(label));
      for (const to of targets) {
        if (edges.has(`${label}>${to}`)) continue;
        edges.add(`${label}>${to}`);
        reached.add(to);
        changed = true;
      }
    }
  }
  const known = new Map([...values].filter(([, value]) => typeof value === "number"));
  for (const [label, block] of [...blocks]) {
    if (!reached.has(label)) {
      blocks.delete(label);
      continue;
    }
    block.code = block.code.filter(({ to, op }) => !known.has(to) || !(pure(op) || op === "phi"));
    for (const phi of block.code.filter(({ op }) => op === "phi")) {
      const keep = phi.from.map((from) => edges.has(`${from}>${label}`));
      phi.args = phi.args.filter((_, i) => keep[i]);
      phi.from = phi.from.filter((_, i) => keep[i]);
    }
    if (block.end[0] === "branch" && typeof get(block.end[1]) === "number") block.end = ["jump", get(block.end[1]) ? block.end[2] : block.end[3]];
  }
  substitute(blocks, known);
  return blocks;
};
const simplify = (op, a, b) => {
  if (op === "copy") return a;
  if (op === "+" && b === 0) return a;
  if (op === "+" && a === 0) return b;
  if (op === "-" && b === 0) return a;
  if (op === "-" && a === b) return 0;
  if (op === "*" && (a === 0 || b === 0)) return 0;
  if (op === "*" && b === 1) return a;
  if (op === "*" && a === 1) return b;
  return null;
};
export const values = (blocks) => {
  const names = new Map();
  const get = (arg) => {
    while (names.has(arg)) arg = names.get(arg);
    return arg;
  };
  const { children, first } = dominators(blocks);
  const visit = (label, outer) => {
    const table = new Map(outer);
    const block = blocks.get(label);
    block.code = block.code.filter((instruction) => {
      const { to, op } = instruction;
      instruction.args = instruction.args.map(get);
      if (op !== "phi" && !pure(op)) return true;
      const args = ["+", "*", "=="].includes(op) ? instruction.args.toSorted((a, b) => (String(a) < String(b) ? -1 : 1)) : instruction.args;
      const others = op === "phi" ? [...new Set(args.filter((arg) => arg !== to))] : [];
      const simple = op === "phi" ? (others.length === 1 ? others[0] : null) : simplify(op, ...instruction.args);
      const key = `${op === "phi" ? `phi ${label}` : op} ${args.join(" ")}`;
      const old = simple ?? table.get(key);
      if (old !== undefined && old !== null) {
        names.set(to, old);
        return false;
      }
      table.set(key, to);
      return true;
    });
    children.get(label).forEach((child) => visit(child, table));
  };
  visit(first, new Map());
  substitute(blocks, names);
  return blocks;
};
export const dead = (blocks) => {
  const home = new Map();
  const needed = new Set();
  const work = [];
  const need = (arg) => {
    if (typeof arg !== "string" || needed.has(arg)) return;
    needed.add(arg);
    work.push(arg);
  };
  for (const { code, end } of blocks.values()) {
    for (const instruction of code) {
      if (instruction.to !== null) home.set(instruction.to, instruction);
      if (instruction.op !== "phi" && !pure(instruction.op) && instruction.op !== "load") instruction.args.forEach(need);
    }
    if (end[0] !== "jump") need(end[1]);
  }
  while (work.length) home.get(work.pop())?.args.forEach(need);
  for (const block of blocks.values()) block.code = block.code.filter(({ to, op }) => to === null || op === "call" || needed.has(to));
  return blocks;
};
export const size = (blocks) => [...blocks.values()].reduce((sum, { code }) => sum + code.length + 1, 0);
export const optimize = (blocks) => {
  for (let before = Infinity; size(blocks) < before; ) {
    before = size(blocks);
    dead(values(constants(blocks)));
  }
  return blocks;
};
export { previous };
```

```js
import { print } from "./ir.mjs";
import { lower } from "./lower.mjs";
import { optimize, size } from "./optimize.mjs";
import { toSSA } from "./ssa.mjs";

const program = ["do",
  ["set", "x", 1], ["set", "u", 0], ["set", "i", 0],
  ["while", ["<", "i", "n"], ["do",
    ["if", ["==", "x", 1], ["set", "u", ["+", "u", 1]], ["set", "x", 2]],
    ["print", ["+", ["*", "a", "b"], ["*", ["*", "b", "a"], "x"]]],
    ["set", "i", ["+", "i", "x"]]]],
  ["return", ["*", "x", "i"]]];
const blocks = toSSA(lower(program), ["n", "a", "b"]);
const before = size(blocks);
optimize(blocks);
console.log(before, "→", size(blocks));
console.log(print(blocks));
```

```text
28 → 12
entry:
  jump test1
test1:
  i.2 = phi entry:0 end7:t14.1
  t4.1 = i.2 < n
  branch t4.1 body2 end3
body2:
  jump then5
then5:
  jump end7
end7:
  t10.1 = a * b
  t13.1 = t10.1 + t10.1
  print t13.1
  t14.1 = i.2 + 1
  jump test1
end3:
  return i.2
```

Простежте, що сталося:

- `x` оголошено сталою 1 **разом** із тим, що гілка `x = 2` недосяжна;
- `b * a` упізнано як `a * b`, множення на x зникло;
- лічильник `u`, який вижив би у звичайному аналізі живих, зник;
- `x * i` стало `i`.

## 4. Правильність: перевіримо на тисячах програм

Оптимізатор, що помиляється раз на мільйон, гірший за відсутній. Згенеруємо випадкові програми й порівняємо все видиме: надруковане й повернене.

`random.mjs`

```js
export const programs = (seed) => {
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const names = ["a", "b", "x", "y", "z"];
  const any = () => names[random(names.length)];
  const expression = (depth) => {
    if (!depth || !random(4)) return random(3) ? any() : random(7) - 2;
    return [["+", "-", "*", "<", "==", "+"][random(6)], expression(depth - 1), expression(depth - 1)];
  };
  let loops = 0;
  const statement = (depth) => {
    const kind = random(depth ? 6 : 3);
    const inner = () => statement(depth - 1);
    if (kind < 2) return ["set", names[random(5)], expression(2)];
    if (kind === 2) return ["print", expression(1)];
    if (kind === 3) return ["do", inner(), inner(), inner()];
    if (kind === 4) return ["if", expression(1), inner(), inner()];
    const i = `i${++loops}`;
    names.push(i);
    const body = inner();
    names.pop();
    return ["do", ["set", i, 0], ["while", ["<", i, 1 + random(4)], ["do", body, ["set", i, ["+", i, 1]]]]];
  };
  return () => ["do", ["set", "x", 1], ["set", "y", 2], ["set", "z", 3], statement(3), statement(3), ["return", expression(2)]];
};
```

```js
import { run } from "./ir.mjs";
import { lower } from "./lower.mjs";
import { optimize } from "./optimize.mjs";
import { programs } from "./random.mjs";
import { fromSSA, toSSA } from "./ssa.mjs";
import { tidy } from "./tidy.mjs";

const make = programs(2024);
let [wrong, before, after] = [0, 0, 0];
for (let i = 0; i < 1500; i++) {
  const program = make();
  const plain = lower(program);
  const better = tidy(fromSSA(optimize(toSSA(lower(program), ["a", "b"]))));
  for (const [a, b] of [[0, 0], [3, -5], [1, 2]]) {
    const [one, two] = [run(plain, { a, b }), run(better, { a, b })];
    if (one.result !== two.result || one.out.join() !== two.out.join()) wrong++;
    before += one.steps;
    after += two.steps;
  }
}
console.log({ wrong, fasterBy: (before / after).toFixed(1) });
```

```text
{ wrong: 0, fasterBy: '1.5' }
```

## 5. Порядок і ціна

Проходи живлять одне одного: сталі → мертві гілки → φ з одним аргументом → копії → однакові вирази → нові сталі. Тому їх ганяють кілька разів. Найкращого порядку для всіх програм не існує (**phase ordering problem**); `-O2` — це порядок, підібраний на тисячах програм.

Кожен прохід мусить бути майже лінійним: функція на 10 000 блоків не повинна компілюватися годину. Тому, наприклад, LLVM обмежує глибину пошуку в багатьох місцях сталою — і свідомо щось пропускає.

## 6. Часткова зайвість

`a + b` пораховано лише на **одній** гілці, а після злиття потрібне знову. Повторів не більше одного — і все ж на одному шляху він зайвий. **PRE** вставляє обчислення на другу гілку, і після злиття воно доступне завжди. Винесення з циклу — окремий випадок: «на зворотній стрілці вже пораховано, на вхідній — ні».

## 7. Що заважає

- **Пам'ять.** Між двома `load p` стояв `store q`. Чи q = p? Див. [[13 Цикли, вбудовування і пам'ять]].
- **Виклики**: можуть змінити все, надрукувати, не повернутися.
- **Дробові**: x + 0 ≠ x для x = −0; x − x ≠ 0 для NaN; додавання не сполучне.
- **Винятки**: ділення на нуль не можна виконати раніше, ніж звелено.

```js
const cases = { "x + 0 === x": [-0, (x) => Object.is(x + 0, x)], "x - x === 0": [Infinity, (x) => x - x === 0], "x * 0 === 0": [NaN, (x) => x * 0 === 0], "x === x": [NaN, (x) => x === x], "(x + 1) - 1 === x": [1e-20, (x) => x + 1 - 1 === x] };
for (const [law, [x, test]] of Object.entries(cases)) console.log(law.padEnd(18), "fails for", x, !test(x));
```

```text
x + 0 === x        fails for -0 true
x - x === 0        fails for Infinity true
x * 0 === 0        fails for NaN true
x === x            fails for NaN true
(x + 1) - 1 === x  fails for 1e-20 true
```

## Ключовий приклад: чому `if (x == 1) …` у циклі зник, хоч x присвоюють 2?

**Спосіб 1 — індукцією.** Перед циклом x = 1. Якщо на початку кола x = 1, то умова істинна, x не змінилося. Отже, завжди 1.

**Спосіб 2 — песимістично.** «x може бути 1 або 2» — тоді гілка досяжна, тоді x може бути 2. Теж узгоджена відповідь, але слабша. Повторення окремих проходів застрягає саме тут.

**Спосіб 3 — оптимістично.** Припустили недосяжність, пройшли коло, суперечності немає — припущення доведено.

**Урок:** система рівнянь може мати кілька розв'язків. Починаючи «знизу» з оптимізму, приходимо до **найкращого**, починаючи з песимізму — до будь-якого.

## Кілька способів зрозуміти

- **Прибирання:** кожен прохід виносить один вид сміття й часто відкриває під ним інше.
- **Спрощення дробів:** скоротили — побачили, що можна ще.
- **Презумпція невинуватості** в SCCP і презумпція **непотрібності** в DCE.

## Передбачте

1. `x = a / 0` і x ніде не вжито. Викинути?

*Міркування:* залежить від мови: якщо ділення на нуль — виняток, його видно ззовні. У C це невизначена поведінка — можна.

2. Два однакові `print(f())`.

*Міркування:* не зливаються: друк — видима дія.

3. Після GVN збільшилася кількість живих змінних. Добре?

*Міркування:* не завжди: довше життя — більше регістрів; інколи дешевше порахувати знову (rematerialization).

## Типові помилки

| Помилка | Правильно |
|---|---|
| вжити знайдене значення, що не домінує | таблиця за деревом домінаторів |
| «немає вжитків» = єдиний вид мертвого | є самопідтримувані цикли |
| спростити `x * 0` для дробових | NaN, −0 |
| забути виправити φ після видалення стрілки | застарілий аргумент |

## Шпаргалка

- SCCP: сталі + досяжність разом, оптимістично.
- GVN: дія + аргументи → ім'я, у межах домінування.
- DCE: від видимого назад.
- Ганяти по колу; перевіряти випадковими програмами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що лишиться від `t = 3 * 4; u = t + a; v = a + t; return u - v`?

```js
import { parse, print } from "./ir.mjs";
import { optimize } from "./optimize.mjs";
import { toSSA } from "./ssa.mjs";

console.log(print(optimize(toSSA(parse("entry:\nt = 3 * 4\nu = t + a\nv = a + t\nw = u - v\nreturn w"), ["a"]))));
```

**2.** З яких коренів починає вимітання мертвого?

**3.** Чому `print` не можна вважати чистим?

### Рівень 2. Розуміння

**4.** Чому однакові `a + b` у гілках then та else GVN не зливає?

**5.** Чому SCCP сильніший за повторення «сталі, потім мертвий код»?

**6.** Чому порядок проходів підбирають дослідами, а не виводять?

### Рівень 3. Застосування

**7.** Навмисно зламайте оптимізатор: дозвольте вжити значення, що не домінує. Чи спіймають це випадкові програми?

```js
import { run } from "./ir.mjs";
import { lower } from "./lower.mjs";
import { programs } from "./random.mjs";
import { fromSSA, toSSA } from "./ssa.mjs";

const broken = (blocks) => {
  const table = new Map();
  for (const { code } of blocks.values()) for (const instruction of code) {
    if (!["+", "-", "*"].includes(instruction.op)) continue;
    const key = `${instruction.op} ${instruction.args.join(" ")}`;
    if (table.has(key)) Object.assign(instruction, { op: "copy", args: [table.get(key)] });
    else table.set(key, instruction.to);
  }
  return blocks;
};
const make = programs(7);
for (let i = 1; ; i++) {
  const program = make();
  const plain = run(lower(program), { a: 3, b: -5 });
  let verdict = "fine";
  try {
    const other = run(fromSSA(broken(toSSA(lower(program), ["a", "b"]))), { a: 3, b: -5 });
    if (other.result !== plain.result || other.out.join() !== plain.out.join()) verdict = "wrong answer";
  } catch ({ message }) {
    verdict = message.replace(/^\S+/, "a name");
  }
  if (verdict !== "fine") {
    console.log(`caught by program ${i}:`, verdict);
    break;
  }
}
```

**8.** Додайте перетворення множення на степінь двійки в зсув і рахунок застосувань.

```js
const shifts = (code) => code.map(({ to, op, args: [a, b] }) => {
  const power = Math.log2(b);
  return op === "*" && Number.isInteger(power) && b > 0 ? `${to} = ${a} << ${power}` : `${to} = ${a} ${op} ${b}`;
});
console.log(shifts([{ to: "x", op: "*", args: ["a", 8] }, { to: "y", op: "*", args: ["a", 6] }, { to: "z", op: "*", args: ["a", 1] }]));
```

**9.** Спростіть ланцюг `(x + 3) + 4` → `x + 7`. Коли це законно?

```js
const chain = (code) => {
  const home = new Map(code.map((instruction) => [instruction[0], instruction]));
  return code.map(([to, op, a, b]) => {
    const inner = home.get(a);
    return op === "+" && typeof b === "number" && inner?.[1] === "+" && typeof inner[3] === "number" ? [to, "+", inner[2], inner[3] + b] : [to, op, a, b];
  });
};
console.log(chain([["t", "+", "x", 3], ["u", "+", "t", 4]]).map(([to, op, a, b]) => `${to} = ${a} ${op} ${b}`).join("; "));
console.log("floats:", 0.1 + 0.2 + 0.3 === 0.1 + (0.2 + 0.3));
```

### Відповіді

1. Вивід:

   ```text
   entry:
     return 0
   ```

   u і v — те саме значення, різниця — 0.

2. Друк, запис у пам'ять, виклики, повернене значення, умови переходів.

3. Кількість і порядок видно ззовні.

4. Жоден не домінує над іншим. Їх можна **підняти** в блок умови — це інший прохід.

5. Вони підтверджують одне одного лише разом; окремо кожен песимістично чекає доказу від другого.

6. Перетворення взаємодіють, оптимальний порядок залежить від програми, а перевірити всі — експонента.

7. `caught by program 925: a name has no value` — так, але не з першої: на шляху, де перше обчислення не виконувалося, ім'я не має значення. Тому справжні компілятори ганяють мільйони програм.

8. `[ 'x = a << 3', 'y = a * 6', 'z = a << 0' ]` — для 1 краще просто копія — тож порядок правил теж важить.

9. Вивід:

   ```text
   t = x + 3; u = x + 7
   floats: false
   ```

   Для цілих за модулем 2ⁿ — завжди (додавання сполучне), для дробових — ні. Після цього `t`, можливо, мертва.
