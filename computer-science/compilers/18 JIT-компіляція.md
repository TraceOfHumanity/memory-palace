# JIT-компіляція

Компілятор C знає типи, але не знає, що робитиме користувач. Інтерпретатор Python бачить усе, що діється, але нічого з цим не робить. JIT сидить посередині: **дивиться**, як програма поводиться, робить на це ставку — і компілює код, правильний лише за умови, що ставка справдиться. А якщо ні? Тоді посеред циклу, з половиною обчислень у регістрах, треба повернутися так, щоб ніхто не помітив. Це і є найкрасивіша частина.

Пов'язані нотатки: [[17 Байткод і як його виконують]], [[13 Цикли, вбудовування і пам'ять]], [[Продуктивність JavaScript — зміст]], [[Компілятори — зміст]].

---

## 1. Чому не скомпілювати все наперед

`a + b` у JavaScript — це додавання цілих, дробових, склеювання рядків, виклик `valueOf`… Код для **всіх** випадків завеликий і повільний: сотня команд замість однієї. Типів у тексті немає, але **на ділі** в цьому місці майже завжди цілі. Дізнатися можна, лише запустивши.

Компіляція коштує часу, а більшість функцій виконають раз. Тому **рівні**:

| V8 | Що робить | Коли |
|---|---|---|
| Ignition | інтерпретує байткод, збирає профіль | відразу |
| Sparkplug | перекладає байткод у машинний без оптимізацій | скоро |
| Maglev | швидка SSA-компіляція зі ставками | тепло |
| TurboFan | повна оптимізація | гаряче |

Скільки чекати? Міркування «лижної оренди»: якщо компіляція коштує C, а виконання в повільному режимі «переплачує» по трохи, то компілюйте, коли переплата сягне C: програєте не більше ніж удвічі проти ідеалу.

## 2. Ставка, охоронець, відступ

- **Профіль**: у цьому `add` бачили лише малі цілі.
- **Ставка**: згенеруємо цілочислове додавання.
- **Охоронець** (guard): перед ним коротка перевірка «обидва — цілі?».
- **Деоптимізація**: перевірка не пройшла — відновити стан інтерпретатора **в цій самій точці** й піти далі повільно.

Для відновлення компілятор зберігає на кожного охоронця карту: «змінна s — в регістрі x3, i — у x5, стек порожній, команда номер 7».

Напишемо такий JIT. Байткод стековий, машинним кодом буде JavaScript:

`jit.mjs`

```js
const isInt = (x) => (x | 0) === x;
export const compile = (code, names, profile) => {
  const leaders = [...new Set([0, ...code.flatMap(([op, arg], i) => (op.startsWith("jump") ? [arg, i + 1] : []))])].filter((i) => i < code.length).sort((a, b) => a - b);
  const blocks = leaders.map((from, k) => {
    const lines = [];
    const stack = [];
    const ints = new Set();
    let counter = 0;
    const exit = (pc) => `return { pc: ${pc}, stack: [${stack.join(", ")}], vars: { ${names.join(", ")} } };`;
    const guard = (x, pc) => {
      if (/^-?\d+$/.test(x) || ints.has(x)) return;
      lines.push(`if ((${x} | 0) !== ${x}) { ${exit(pc)} }`);
      ints.add(x);
    };
    const end = leaders[k + 1] ?? code.length;
    for (let pc = from; pc < end; pc++) {
      const [op, arg] = code[pc];
      if (op === "push") stack.push(JSON.stringify(arg));
      else if (op === "get") stack.push(arg);
      else if (op === "set") {
        const value = stack.pop();
        lines.push(`${arg} = ${value};`);
        ints.delete(arg);
        if (ints.has(value)) ints.add(arg);
      } else if (op === "add" || op === "less") {
        const [a, b] = stack.slice(-2);
        const fast = profile[pc] === "int";
        if (fast) [a, b].forEach((x) => guard(x, pc));
        const to = `t${from}_${counter++}`;
        lines.push(`const ${to} = ${a} ${op === "add" ? "+" : "<"} ${b};`);
        if (fast && op === "add") guard(to, pc);
        stack.splice(-2, 2, to);
      } else if (op === "jump_if") lines.push(`if (${stack.pop()}) { at = ${arg}; continue; }`);
      else if (op === "return") lines.push(`return { result: ${stack.pop()} };`);
    }
    return `case ${from}: {\n${lines.map((l) => `  ${l}`).join("\n")}\n}`;
  });
  return `let at = start;\nfor (;;) switch (at) {\n${blocks.join("\n")}\n}`;
};
export const machine = (code, names, { hot = 50, log = () => {} } = {}) => {
  let profile = [];
  let fast = null;
  let heat = 0;
  const call = (inputs) => {
    let vars = { ...Object.fromEntries(names.map((name) => [name, undefined])), ...inputs };
    let stack = [];
    let pc = 0;
    for (;;) {
      if (fast && !stack.length && pc === 0) {
        const out = fast(pc, ...names.map((name) => vars[name]));
        if ("result" in out) return out.result;
        log(`deopt at ${pc = out.pc} ${code[pc][0]}, vars ${JSON.stringify(out.vars)}`);
        ({ stack, vars } = out);
        fast = null;
        heat = 0;
      }
      const [op, arg] = code[pc];
      const here = pc++;
      if (op === "push") stack.push(arg);
      else if (op === "get") stack.push(vars[arg]);
      else if (op === "set") vars[arg] = stack.pop();
      else if (op === "return") return stack.pop();
      else if (op === "jump_if") {
        if (!stack.pop()) continue;
        pc = arg;
        if (++heat === hot) {
          fast = new Function("start", ...names, compile(code, names, profile));
          log(`compiled, profile: ${[...new Set(profile.filter(Boolean))]}`);
        }
      } else {
        const [a, b] = stack.splice(-2);
        const result = op === "add" ? a + b : a < b;
        const kind = isInt(a) && isInt(b) && (op === "less" || isInt(result)) ? "int" : "any";
        profile[here] = (profile[here] ?? kind) === kind ? kind : "any";
        stack.push(result);
      }
    }
  };
  return call;
};
```

Програма: `do { s = s + x; i = i + 1 } while (i < n); return s`. Гарячий цикл переходить у швидкий код **посередині роботи** — це **заміна на стеку** (OSR).

`loop.mjs`

```js
export const names = ["s", "x", "i", "n"];
export const loop = [["get", "s"], ["get", "x"], ["add"], ["set", "s"], ["get", "i"], ["push", 1], ["add"], ["set", "i"], ["get", "i"], ["get", "n"], ["less"], ["jump_if", 0], ["get", "s"], ["return"]];
```

```js
import { compile, machine } from "./jit.mjs";
import { loop, names } from "./loop.mjs";

console.log(compile(loop, names, Array(14).fill("int")));
const sum = machine(loop, names, { log: console.log });
console.log("ints:   ", sum({ s: 0, x: 3, i: 0, n: 1000 }));
console.log("strings:", sum({ s: "", x: "ab", i: 0, n: 3 }));
console.log("overflow:", sum({ s: 2 ** 31 - 500, x: 1, i: 0, n: 1000 }));
```

```text
let at = start;
for (;;) switch (at) {
case 0: {
  if ((s | 0) !== s) { return { pc: 2, stack: [s, x], vars: { s, x, i, n } }; }
  if ((x | 0) !== x) { return { pc: 2, stack: [s, x], vars: { s, x, i, n } }; }
  const t0_0 = s + x;
  if ((t0_0 | 0) !== t0_0) { return { pc: 2, stack: [s, x], vars: { s, x, i, n } }; }
  s = t0_0;
  if ((i | 0) !== i) { return { pc: 6, stack: [i, 1], vars: { s, x, i, n } }; }
  const t0_1 = i + 1;
  if ((t0_1 | 0) !== t0_1) { return { pc: 6, stack: [i, 1], vars: { s, x, i, n } }; }
  i = t0_1;
  if ((n | 0) !== n) { return { pc: 10, stack: [i, n], vars: { s, x, i, n } }; }
  const t0_2 = i < n;
  if (t0_2) { at = 0; continue; }
}
case 12: {
  return { result: s };
}
}
compiled, profile: int
ints:    3000
deopt at 2 add, vars {"s":"","x":"ab","i":0,"n":3}
strings: ababab
compiled, profile: any,int
overflow: 2147484148
```

Розгляньте `compiled`: `s + x` перевіряє обидва операнди, `i + 1` — лише `i`, а порівняння `i < n` — лише `n`: про нове `i` вже відомо. Так зникають охоронці.

Третій запуск: сума перейшла 2³¹, і охоронець спрацював **під час** обчислення. Інтерпретатор підхопив з тими самими змінними й повторив додавання правильно.

## 3. Форми об'єктів і вбудовані кеші

`p.x` — у якій клітинці x? Об'єкти, створені однаково, мають спільну **приховану форму** (hidden class, shape): «x — у 0, y — у 1». Об'єкт = вказівник на форму + клітинки.

**Вбудований кеш** (inline cache) у кожному місці доступу пам'ятає останню форму й клітинку: форма та сама ⟹ одне порівняння й одне читання.

```js
class Shape {
  next = new Map();
  constructor(slots) {
    this.slots = slots;
  }
  add(name) {
    if (!this.next.has(name)) this.next.set(name, new Shape(new Map([...this.slots, [name, this.slots.size]])));
    return this.next.get(name);
  }
}
const empty = new Shape(new Map());
const make = (...pairs) => pairs.reduce(({ shape, cells }, [name, value]) => ({ shape: shape.add(name), cells: [...cells, value] }), { shape: empty, cells: [] });
const site = (name, limit = 4) => {
  const seen = [];
  const count = { hit: 0, miss: 0 };
  const read = ({ shape, cells }) => {
    const known = seen.find(([s]) => s === shape);
    if (known) {
      count.hit++;
      return cells[known[1]];
    }
    count.miss++;
    const slot = shape.slots.get(name);
    if (seen.length < limit) seen.push([shape, slot]);
    return cells[slot];
  };
  return { read, state: () => `${["empty", "monomorphic", "polymorphic", "polymorphic", "megamorphic"][seen.length]}, hits ${count.hit}, misses ${count.miss}` };
};
const same = site("x");
for (let i = 0; i < 100; i++) same.read(make(["x", i], ["y", 0]));
console.log(same.state());
const mixed = site("x");
for (let i = 0; i < 100; i++) mixed.read(i % 2 ? make(["x", i], ["y", 0]) : make(["y", 0], ["x", i]));
console.log(mixed.state());
const wild = site("x");
for (let i = 0; i < 100; i++) wild.read(make([`k${i % 10}`, 0], ["x", i]));
console.log(wild.state());
```

```text
monomorphic, hits 99, misses 1
polymorphic, hits 98, misses 2
megamorphic, hits 36, misses 64
```

Звідси поради, які ви чули: створюйте об'єкти з полями в однаковому порядку, не видаляйте полів. Кеші ж дають оптимізаторові **профіль**: яка форма, який метод, — а отже, дозволяють **вбудувати** його під охоронцем.

## 4. Що JIT може, а звичайний компілятор — ні

- Вбудувати віртуальний виклик, бо **досі** був один клас. Завантажили другий — викинути код (JVM).
- Викинути гілку, якою ніколи не ходили: замість неї — деоптимізація.
- Підлаштуватися під цей процесор і ці дані.

**Трасувальні** JIT (LuaJIT, PyPy) компілюють не функцію, а **пройдений шлях** крізь цикл і виклики: пряма лінія без злиттів. Чудово для передбачуваних циклів, погано для розгалужених.

Схожий здобуток для мов, які компілюють наперед, — **PGO**: зібрати профіль на тестовому запуску й скомпілювати вдруге.

## 5. Ціна

- **Розігрів**: перші секунди повільні. Для командного рядка це все життя програми.
- Пам'ять: байткод, профіль, кілька версій коду.
- **Цикл деоптимізацій**: ставка — крах — компіляція — та сама ставка. Тому профіль **розширюють**, а після кількох невдач здаються.
- **Безпека**: пам'ять, у яку пишуть код і з якої його виконують. Тому W^X: сторінка або для запису, або для виконання. Частина систем (iOS) забороняє JIT стороннім програмам. Помилка в оптимізаторі — «межу масиву доведено» помилково — стає вразливістю.

Тому зростає й інша течія: компіляція наперед (Go, GraalVM native-image, NativeAOT) — швидкий старт, менша пам'ять.

## Ключовий приклад: чому той самий цикл раптом стає повільнішим?

`total += item.price` на мільйоні товарів; один товар має `price: "12"`.

**Спосіб 1 — результат.** total стає рядком, далі — склеювання: довгий рядок.

**Спосіб 2 — машина.** Ставка «числа» впала: деоптимізація, профіль «будь-що», новий код — загальний і повільний **назавжди**, хоч рядок був один.

**Спосіб 3 — побачити.** Запустімо нашу машину: після рядків цілі вже не мають цілочислового коду, доки профіль не забудеться.

```js
import { machine } from "./jit.mjs";
import { loop, names } from "./loop.mjs";

const log = [];
const sum = machine(loop, names, { log: (line) => log.push(line) });
sum({ s: 0, x: 1, i: 0, n: 200 });
sum({ s: 0, x: "1", i: 0, n: 200 });
sum({ s: 0, x: 1, i: 0, n: 200 });
console.log(log.join("\n"));
```

```text
compiled, profile: int
deopt at 2 add, vars {"s":0,"x":"1","i":0,"n":200}
compiled, profile: any,int
```

**Урок:** одна відмінна від інших величина коштує не однієї повільної ітерації, а перекомпіляції всього місця. Перевіряйте дані на вході.

## Кілька способів зрозуміти

- **Офіціант,** який приносить завсідникові «як завжди», не питаючи; замовить інше — доведеться повернутися до меню.
- **Автопілот** на трасі; несподіванка — кермо водієві, з точною швидкістю й положенням.
- **Кешування рішень,** а не даних.

## Передбачте

1. Функція викликається раз, але містить цикл на мільярд кіл.

*Міркування:* без OSR вона назавжди лишилася б в інтерпретаторі.

2. Охоронець спрацьовує на 1 % кіл.

*Міркування:* деоптимізація щоразу — дуже дорого; компілятор мусить зробити гілку, а не охоронця.

3. Чи прискорить JIT програму, що чекає на мережу?

*Міркування:* ні.

## Типові помилки

| Помилка | Правильно |
|---|---|
| міряти перший запуск | спершу розігріти — або міряти саме старт |
| «деоптимізація — помилка» | звичайний механізм; погано, коли постійно |
| мікротест, результат якого не вжито | код викинуто |
| різний порядок полів | різні форми |

## Шпаргалка

- Профіль → ставка → охоронець → відступ.
- OSR: вхід посередині; деоптимізація: вихід посередині.
- Форма + клітинка = кеш; 1 — мономорфний, ≤ 4 — поліморфний, більше — мегаморфний.
- Розігрів, пам'ять, складність — ціна.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що таке охоронець?

**2.** Навіщо кілька рівнів компіляції?

**3.** Чи мають `{x: 1, y: 2}` і `{y: 2, x: 1}` одну форму?

### Рівень 2. Розуміння

**4.** Чому охоронець мусить стояти **до** видимої дії?

**5.** Навіщо для деоптимізації знати, де лежить кожна змінна?

**6.** Чому прапорець «ніколи не бачили цієї гілки» такий вигідний?

### Рівень 3. Застосування

**7.** Порівняйте кількість охоронців зі знанням про вже перевірені імена і без нього.

```js
import { compile } from "./jit.mjs";
import { loop, names } from "./loop.mjs";

const text = compile(loop, names, Array(14).fill("int"));
const guards = text.match(/\| 0\) !==/g).length;
const naive = loop.filter(([op]) => op === "add" || op === "less").reduce((sum, [op]) => sum + (op === "add" ? 3 : 2), 0);
console.log(naive, "→", guards);
```

**8.** Реалізуйте «лижну оренду»: порівняйте з ідеальним вибором.

```js
const cost = (runs, { slow, fast, compile }, threshold) => (runs <= threshold ? runs * slow : threshold * slow + compile + (runs - threshold) * fast);
const setup = { slow: 11, fast: 1, compile: 1000 };
const threshold = setup.compile / (setup.slow - setup.fast);
const ratios = [1, 50, 100, 101, 150, 1000, 100_000].map((runs) => {
  const best = Math.min(runs * setup.slow, setup.compile + runs * setup.fast);
  return (cost(runs, setup, threshold) / best).toFixed(2);
});
console.log(threshold, ratios.join(" "));
```

**9.** Вбудуйте метод під охоронцем форми та перевірте обидва шляхи.

```js
const square = { kind: "square", area: (s) => s.a * s.a };
const circle = { kind: "circle", area: (s) => Math.round(3.14 * s.r * s.r) };
const build = (seen) => new Function("slow", `return (o) => o.shape.kind === "${seen}" ? o.a * o.a : slow(o)`);
let slowCalls = 0;
const area = build("square")((o) => {
  slowCalls++;
  return o.shape.area(o);
});
const objects = Array.from({ length: 100 }, (_, i) => (i === 50 ? { shape: circle, r: 10 } : { shape: square, a: i }));
console.log(objects.reduce((sum, o) => sum + area(o), 0) === objects.reduce((sum, o) => sum + o.shape.area(o), 0), slowCalls);
```

### Відповіді

1. Коротка перевірка припущення, на якому тримається швидкий код.

2. Швидко почати й не витрачати дорогої компіляції на холодний код.

3. Ні: порядок додавання різний.

4. Після відступу інтерпретатор повторить команду з початку; видима дія сталася б двічі.

5. В оптимізованому коді їх може не бути: вони в регістрах, злиті чи викинуті; інтерпретаторові потрібні всі.

6. Без гілки немає злиття, і факти (типи, сталі) не розмиваються далі.

7. `8 → 6` — лишилися початкові значення з-поза блока й результати додавань.

8. `100 1.00 1.00 1.00 1.91 1.87 1.50 1.01` — найгірше — відразу після компіляції, і все одно менш ніж удвічі.

9. `true 1` — на швидкому шляху виклику немає зовсім.
