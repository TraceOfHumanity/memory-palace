# Домінатори і SSA

`x = 1; x = x + 1; x = x * 2` — чотири згадки одного імені й три різні значення. Поки ім'я та значення — не одне й те саме, кожна оптимізація мусить щоразу питати «а який це x?». 1988 року в IBM запропонували майже дитяче правило: **присвоюй кожному імені рівно раз**. Воно перевернуло будову компіляторів: LLVM, GCC, HotSpot, V8, Go — усі живуть у цій формі.

Пов'язані нотатки: [[10 Аналіз потоку даних]], [[09 Проміжний код і граф керування]], [[12 Оптимізації на SSA]], [обхід дерев](../algorithms/trees/tree-traversals.md), [[Компілятори — зміст]].

---

Код спирається на файли з попередніх нотаток: `ir.mjs` — [[09 Проміжний код і граф керування]]; `dataflow.mjs` — [[10 Аналіз потоку даних]].

## 1. Ідея

У прямому коді легко — нумеруємо:

```text
x = 1            x.1 = 1
x = x + 1        x.2 = x.1 + 1
x = x * 2        x.3 = x.2 * 2
```

Тепер «звідки x.2?» — одна відповідь. Але:

```text
if (c) x = 1 else x = 2
print x              ← x.1 чи x.2?
```

Відповідь залежить від шляху. Тому вводять **φ-функцію**: `x.3 = φ(left: x.1, right: x.2)` — «візьми те, звідки прийшов». Це не справжня команда процесора, а запис факту: тут злилися два значення.

Властивість SSA: **кожне ім'я має одне місце народження, і воно передує кожному вжитку**. Слово «передує» треба уточнити.

## 2. Домінатори

A **домінує** над B, якщо кожен шлях від входу до B проходить крізь A. Кожен блок має єдиного **безпосереднього** домінатора — найближчого; разом вони утворюють **дерево домінаторів**.

У ромба `entry → left, right → end` над `end` домінує `entry`, а не left чи right.

Обчислити: idom(B) = найближчий спільний предок усіх попередників B, до нерухомої точки (Купер, Гарві, Кеннеді). Простий алгоритм на практиці швидший за теоретично кращий Ленгауера — Тарджана.

## 3. Де ставити φ

Ставити скрізь — правильно, але марно. Точно там, де **закінчується панування** присвоєння: **межа домінування** DF(A) — блоки, над чиїм попередником A домінує, а над самим блоком — ні. Саме там значення з A зустрічається з іншим.

φ — теж присвоєння, тож має свою межу: ставимо, доки нове з'являється. І ще: якщо x у тому блоці вже **мертва** — φ не потрібна (*обрізана* SSA).

Далі перейменування: обхід дерева домінаторів зі **стеком** версій для кожного імені; вийшли з піддерева — зняли.

`ssa.mjs`

```js
import { liveness } from "./dataflow.mjs";
import { next, previous } from "./ir.mjs";

export const dominators = (blocks) => {
  const first = blocks.keys().next().value;
  const order = [];
  const seen = new Set();
  const visit = (label) => {
    if (seen.has(label)) return;
    seen.add(label);
    next(blocks.get(label)).forEach(visit);
    order.unshift(label);
  };
  visit(first);
  const number = new Map(order.map((label, i) => [label, i]));
  const back = previous(blocks);
  const idom = new Map([[first, first]]);
  const meet = (a, b) => {
    while (a !== b) {
      while (number.get(a) > number.get(b)) a = idom.get(a);
      while (number.get(b) > number.get(a)) b = idom.get(b);
    }
    return a;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const label of order.slice(1)) {
      const best = back.get(label).filter((from) => idom.has(from)).reduce(meet);
      if (idom.get(label) === best) continue;
      idom.set(label, best);
      changed = true;
    }
  }
  const children = new Map(order.map((label) => [label, order.filter((other) => other !== first && idom.get(other) === label)]));
  const dominates = (a, b) => {
    while (b !== a && b !== first) b = idom.get(b);
    return a === b;
  };
  return { idom, order, back, first, children, dominates };
};
export const frontier = ({ idom, order, back }) => {
  const out = new Map(order.map((label) => [label, new Set()]));
  for (const label of order) if (back.get(label).length > 1) for (const from of back.get(label)) {
    for (let at = from; idom.has(at) && at !== idom.get(label); at = idom.get(at)) out.get(at).add(label);
  }
  return out;
};
export const toSSA = (blocks, params = []) => {
  const tree = dominators(blocks);
  for (const label of [...blocks.keys()]) if (!tree.idom.has(label)) blocks.delete(label);
  const edges = frontier(tree);
  const live = liveness(blocks).in;
  const writes = new Map();
  for (const [label, { code }] of blocks) for (const { to } of code) if (to !== null) writes.set(to, (writes.get(to) ?? new Set()).add(label));
  const owner = new Map();
  for (const [name, places] of writes) {
    const placed = new Set();
    for (const label of places) for (const target of edges.get(label)) {
      if (placed.has(target) || !live.get(target).has(name)) continue;
      placed.add(target);
      const from = previous(blocks).get(target);
      const phi = { to: name, op: "phi", from, args: from.map(() => name) };
      owner.set(phi, name);
      blocks.get(target).code.unshift(phi);
      places.add(target);
    }
  }
  const stacks = new Map(params.map((name) => [name, [name]]));
  const counters = new Map();
  const current = (arg) => (typeof arg === "number" ? arg : (stacks.get(arg)?.at(-1) ?? 0));
  const rename = (label) => {
    const block = blocks.get(label);
    const pushed = [];
    for (const instruction of block.code) {
      if (instruction.op !== "phi") instruction.args = instruction.args.map(current);
      if (instruction.to === null) continue;
      const name = instruction.to;
      counters.set(name, (counters.get(name) ?? 0) + 1);
      instruction.to = `${name}.${counters.get(name)}`;
      stacks.set(name, [...(stacks.get(name) ?? []), instruction.to]);
      pushed.push(name);
    }
    if (block.end[0] !== "jump") block.end[1] = current(block.end[1]);
    for (const to of next(block)) for (const phi of blocks.get(to).code) if (owner.has(phi)) phi.args[phi.from.indexOf(label)] = current(owner.get(phi));
    tree.children.get(label).forEach(rename);
    for (const name of pushed) stacks.get(name).pop();
  };
  rename(tree.first);
  return blocks;
};
export const sequence = (copies) => {
  const out = [];
  let pending = copies.filter(([to, from]) => to !== from);
  while (pending.length) {
    const ready = pending.findIndex(([to]) => !pending.some(([, from]) => from === to));
    if (ready !== -1) out.push(...pending.splice(ready, 1));
    else {
      const [held] = pending[0];
      const spare = `${held}.tmp`;
      out.push([spare, held]);
      pending = pending.map(([to, from]) => [to, from === held ? spare : from]);
    }
  }
  return out;
};
export const fromSSA = (blocks) => {
  for (const [label, block] of [...blocks]) {
    const phis = block.code.filter(({ op }) => op === "phi");
    if (!phis.length) continue;
    for (const from of previous(blocks).get(label)) {
      const copies = sequence(phis.map(({ to, args, from: labels }) => [to, args[labels.indexOf(from)]])).map(([to, arg]) => ({ to, op: "copy", args: [arg] }));
      const source = blocks.get(from);
      if (next(source).length === 1) source.code.push(...copies);
      else {
        const middle = `${from}_${label}`;
        blocks.set(middle, { code: copies, end: ["jump", label] });
        source.end = source.end.map((part, i) => (i > 1 && part === label ? middle : part));
      }
    }
    block.code = block.code.filter(({ op }) => op !== "phi");
  }
  return blocks;
};
```

```js
import { parse, print, run } from "./ir.mjs";
import { dominators, frontier, fromSSA, toSSA } from "./ssa.mjs";

const program = parse(`
  entry:
    i = 0
    s = 0
    jump test
  test:
    c = i < n
    branch c body exit
  body:
    odd = i % 2
    branch odd add more
  add:
    s = s + i
    jump more
  more:
    i = i + 1
    jump test
  exit:
    return s
`);
const tree = dominators(program);
console.log("idom:", [...tree.idom].map(([a, b]) => `${a}←${b}`).join(" "));
console.log("frontier:", [...frontier(tree)].filter(([, set]) => set.size).map(([label, set]) => `${label}:${[...set]}`).join(" "));
toSSA(program, ["n"]);
console.log(print(program));
console.log("SSA:", run(program, { n: 6 }).result, "| back:", run(fromSSA(program), { n: 6 }).result);
```

```text
idom: entry←entry test←entry exit←test body←test add←body more←body
frontier: test:test body:test add:more more:test
entry:
  i.1 = 0
  s.1 = 0
  jump test
test:
  s.2 = phi entry:s.1 more:s.4
  i.2 = phi entry:i.1 more:i.3
  c.1 = i.2 < n
  branch c.1 body exit
body:
  odd.1 = i.2 % 2
  branch odd.1 add more
add:
  s.3 = s.2 + i.2
  jump more
more:
  s.4 = phi body:s.2 add:s.3
  i.3 = i.2 + 1
  jump test
exit:
  return s.2
SSA: 9 | back: 9
```

Дві φ на вході циклу — «до циклу чи з попереднього кола» — і одна в `more`, де зустрілися дві версії `s`. Для `c` і `odd` жодної: вони за межу блока не живуть.

## 4. Чому це так зручно

- **Ужиток → означення** — пряме посилання, без аналізу досяжних присвоєнь.
- **Факти прив'язано до імені, а не до точки**: «x.2 = 5» — правда **всюди**. Замість таблиці на кожен блок — одна на функцію.
- **Копії зникають**: `y.1 = x.1` — просто замінити y.1 на x.1 скрізь; ніхто не змінить x.1 згодом.
- Мертве видно відразу: немає вжитків.

Розмір майже лінійний: φ небагато.

Глибше: SSA — це **функційна програма**. Блок із φ — функція, аргументи φ — фактичні параметри, стрибок — хвостовий виклик. Багато нових IR (Swift SIL, MLIR, Cranelift) так і пишуть: `jump test(i.2, s.3)`.

## 5. Назад: знищити φ

Процесор φ не має. Замінюємо копіями **в кінці попередників**. Звучить просто, але є три пастки.

**Обмін.** Усі φ блока читаються **одночасно**. `a = φ(…, b)`, `b = φ(…, a)` у циклі — обмін; послідовні копії `a = b; b = a` затруть одне. Потрібна тимчасова змінна.

**Втрачена копія.** Значення φ живе й після циклу, а копія для наступного кола його переписала.

**Критична стрілка**: попередник має кілька наступників, а блок — кількох попередників. Копію ніде поставити: в попереднику вона зашкодить іншій гілці, у блоці — іншому шляхові. Рішення — вставити **порожній блок** на стрілку.

```js
import { parse, print, run } from "./ir.mjs";
import { fromSSA, sequence } from "./ssa.mjs";

const text = `
  entry:
    jump loop
  loop:
    a = phi entry:1 loop:b
    b = phi entry:2 loop:a
    i = phi entry:0 loop:j
    j = i + 1
    c = j < n
    branch c loop exit
  exit:
    print a
    print b
    return i
`;
const good = fromSSA(parse(text));
console.log(run(parse(text), { n: 2 }).out, run(good, { n: 2 }).out);
console.log(print(good).split("\n").slice(-6).join("\n"));
const naive = { a: 1, b: 2 };
for (const [to, from] of [["a", "b"], ["b", "a"]]) naive[to] = naive[from];
console.log("naive copies:", naive, "| ordered:", sequence([["a", "b"], ["b", "a"]]).map(([to, from]) => `${to}=${from}`).join("; "));
```

```text
[ 2, 1 ] [ 2, 1 ]
loop_loop:
  i = j
  a.tmp = a
  a = b
  b = a.tmp
  jump loop
naive copies: { a: 2, b: 2 } | ordered: a.tmp=a; a=b; b=a.tmp
```

Копії, що лишилися, здебільшого зникнуть у [[15 Розподіл регістрів]]: якщо джерелу й цілі дати один регістр, копія не потрібна.

## Ключовий приклад: скільки φ потрібно для змінної, записаної в `body` циклу?

**Спосіб 1 — намалювати.** Значення з `body` повертається на вхід циклу і там зустрічає початкове: одна φ у `test`. За циклом значення приходить лише з `test` — φ не треба.

**Спосіб 2 — межею.** DF(body) = {test}. DF(test) = {test} — сам собі межа, бо має зворотну стрілку. Отже, одна.

**Спосіб 3 — без меж, «на льоту».** Алгоритм Брауна (2013): читаємо змінну в блоці, де її немає, — питаємо попередників; їх кілька — ставимо φ; якщо згодом виявилося, що всі її аргументи однакові, — прибираємо. Саме так роблять LLVM-подібні нові компілятори: SSA відразу під час опускання дерева.

**Урок:** φ стоїть там, де **історії розходилися й зійшлися**, і лише якщо результат комусь потрібен.

## Кілька способів зрозуміти

- **Git:** версії незмінні, φ — коміт злиття.
- **Домінатор — прохідна на заводі:** повз неї до цеху не потрапиш.
- **Математика:** у рівняннях x — одне число; SSA повертає програмам цю звичку.

## Передбачте

1. Функція без розгалужень. Скільки φ?

*Міркування:* жодної.

2. Чи домінує блок сам над собою?

*Міркування:* за означенням — так; «строго» — ні.

3. Масив `a[i] = 5`. Чи стане `a` новою версією?

*Міркування:* звичайна SSA про пам'ять мовчить; для неї є «MemorySSA», де вся пам'ять — одна змінна з версіями.

## Типові помилки

| Помилка | Правильно |
|---|---|
| φ виконуються по черзі | одночасно |
| φ у кожному блоці злиття | лише на межі й лише для живих |
| не розщепити критичну стрілку | копія зашкодить іншій гілці |
| «попередник домінує» | не обов'язково |

## Шпаргалка

- Одне ім'я — одне присвоєння — одне значення.
- A домінує B: усі шляхи до B через A.
- φ ставлять на межі домінування, ітеруючи.
- Назад: паралельні копії + тимчасова + розщеплення.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Перепишіть у SSA: `a = 1; b = a; a = a + b; return a`.

```js
import { parse, print } from "./ir.mjs";
import { toSSA } from "./ssa.mjs";

console.log(print(toSSA(parse("entry:\na = 1\nb = a\na = a + b\nreturn a"))));
```

**2.** Хто безпосередньо домінує над блоком після `if/else`?

**3.** Що робить φ?

### Рівень 2. Розуміння

**4.** Чому означення в SSA домінує над кожним ужитком, хоч у φ аргументи з недомінантних блоків?

**5.** Чому однакові означення «x.2 — 5» можна застосовувати будь-де, а «x — 5» — ні?

**6.** Навіщо «обрізати» φ за живими змінними?

### Рівень 3. Застосування

**7.** Перевірте властивості SSA для перетвореної програми.

```js
import { parse } from "./ir.mjs";
import { dominators, toSSA } from "./ssa.mjs";

const verify = (blocks, params) => {
  const home = new Map(params.map((name) => [name, [dominators(blocks).first, -1]]));
  const problems = [];
  for (const [label, { code }] of blocks) code.forEach(({ to }, i) => {
    if (to === null) return;
    if (home.has(to)) problems.push(`${to} is written twice`);
    home.set(to, [label, i]);
  });
  const { dominates } = dominators(blocks);
  for (const [label, { code }] of blocks) code.forEach(({ op, args, from }, i) => args.forEach((arg, k) => {
    if (typeof arg === "number") return;
    const [born, at] = home.get(arg) ?? [];
    const place = op === "phi" ? from[k] : label;
    if (!born || !dominates(born, place) || (born === label && op !== "phi" && at >= i)) problems.push(`${arg} is used before it exists`);
  }));
  return problems.length ? problems : "valid";
};
const text = "entry:\ni = 0\njump test\ntest:\nc = i < n\nbranch c body exit\nbody:\ni = i + 1\njump test\nexit:\nreturn i";
console.log(verify(parse(text), ["n"]), "|", verify(toSSA(parse(text), ["n"]), ["n"]));
```

**8.** Впорядкуйте паралельні копії `a←b, b←c, c←a, d←a`.

```js
import { sequence } from "./ssa.mjs";

const copies = [["a", "b"], ["b", "c"], ["c", "a"], ["d", "a"]];
const state = { a: 1, b: 2, c: 3, d: 4 };
const wanted = { ...state, ...Object.fromEntries(copies.map(([to, from]) => [to, state[from]])) };
const order = sequence(copies);
for (const [to, from] of order) state[to] = state[from];
console.log(order.map((pair) => pair.join("←")).join(" "), ["a", "b", "c", "d"].every((name) => state[name] === wanted[name]));
```

**9.** Знайдіть домінаторів за означенням і звірте.

```js
import { next, parse } from "./ir.mjs";
import { dominators } from "./ssa.mjs";

const program = parse("a:\nbranch x b c\nb:\njump d\nc:\nbranch y d e\nd:\njump f\ne:\njump f\nf:\nbranch z b g\ng:\nreturn 0");
const without = (removed) => {
  const seen = new Set(removed === "a" ? [] : ["a"]);
  for (const label of seen) for (const to of next(program.get(label))) if (to !== removed) seen.add(to);
  return seen;
};
const { dominates, idom } = dominators(program);
const labels = [...program.keys()];
console.log(labels.every((a) => labels.every((b) => dominates(a, b) === (a === b || !without(a).has(b)))), [...idom].map((pair) => pair.join("←")).join(" "));
```

### Відповіді

1. Вивід:

   ```text
   entry:
     a.1 = 1
     b.1 = a.1
     a.2 = a.1 + b.1
     return a.2
   ```

   Кожен запис — нова версія.

2. Блок з умовою.

3. Вибирає значення за тим, з якого блока прийшли.

4. Ужиток у φ вважають таким, що стоїть у **кінці попередника**, а не в самому блоці.

5. x.2 більше ніколи не зміниться.

6. Зайві φ породжують зайві копії й удавані вжитки, що заважають викидати мертве.

7. Вивід:

   ```text
   [
     'i is written twice',
     'i is used before it exists',
     'i is used before it exists'
   ] | valid
   ```

   Такий перевіряльник LLVM запускає після **кожного** проходу в режимі налагодження.

8. `d←a a.tmp←a a←b b←c c←a.tmp true` — спершу те, чого ніхто не чекає (d), коло — через тимчасову.

9. `true a←a c←a e←c b←a d←a f←a g←f` — A домінує над B ⟺ без A до B не дійти.
