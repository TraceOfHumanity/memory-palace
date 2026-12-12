# Конвеєр V8: від байткоду до спекулятивної оптимізації

JavaScript — динамічна мова: `a + b` може означати додавання цілих, дробових чисел, конкатенацію рядків, виклик `valueOf` чи `Symbol.toPrimitive`. Скомпілювати це наперед у швидкий машинний код неможливо — компілятор не знає типів. Тому V8 працює як сучасні JIT-рушії: спершу виконує код повільно, але універсально, спостерігає, які типи насправді трапляються, а потім компілює гарячі функції в оптимістичний машинний код під ці типи, з перевірками-«запобіжниками». Якщо припущення порушується — **деоптимізація**: повернення до байткоду. Ця нотатка пояснює всі рівні конвеєра, зворотний зв'язок про типи, види деоптимізацій і як писати код, що добре оптимізується. Решта курсу — подробиці окремих механізмів цієї схеми.

Пов'язані нотатки: [01-measuring-and-profiling.md](01-measuring-and-profiling.md), [03.1-hidden-classes.md](03.1-hidden-classes.md), [03.2-inline-caching.md](03.2-inline-caching.md), [03.4-type-stability-and-elements.md](03.4-type-stability-and-elements.md), [04.1-function-size-and-inlining.md](04.1-function-size-and-inlining.md).

## 1. Рівні виконання

| Рівень | Що робить | Швидкість компіляції | Якість коду |
|---|---|---|---|
| Парсер | будує AST, лінивий: тіла функцій розбирає при першому виклику | — | — |
| **Ignition** | інтерпретатор байткоду, збирає зворотний зв'язок про типи | дуже швидко | повільно |
| **Sparkplug** | базовий компілятор: байткод → машинний код без оптимізацій | дуже швидко | краще за інтерпретатор |
| **Maglev** | оптимізуючий компілятор середнього рівня: SSA, спекуляції, швидка компіляція | швидко | добре |
| **TurboFan** | оптимізуючий компілятор верхнього рівня: inlining, escape analysis, розгортання циклів | повільно | найкраще |

Функція піднімається рівнями в міру того, як стає гарячою: кожен вищий рівень дорожче компілювати, тож V8 витрачає ці зусилля лише на код, який справді виконується часто. Компіляція Maglev і TurboFan іде у фонових потоках, не блокуючи основний.

```js
const tier = (f) => {
  const s = %GetOptimizationStatus(f);
  return s & 64 ? "turbofan" : s & 32 ? "maglev" : s & 32768 ? "sparkplug" : s & 128 ? "ignition" : "pending";
};
function double(x) {
  return x * 2;
}
const seen = [];
for (let i = 0; i < 200000; i++) {
  double(i);
  const t = tier(double);
  if (seen.at(-1) !== t) seen.push(t);
}
console.log(seen.filter((t) => t !== "pending"));
```

```text
▶ [ 'ignition', 'sparkplug', 'maglev' ]
```

Пороги переходу між рівнями залежать від розміру функції, кількості викликів, ітерацій циклів і стабільності зворотного зв'язку; вони змінюються між версіями V8, тому покладатися на конкретні числа не можна.

## 2. Байткод

Ignition — регістрова машина з акумулятором. Байткод компактний і однаковий для будь-яких типів: інструкція `Add` уміє додавати все, що завгодно, але для кожного виклику записує, які типи бачила.

```js
import { execFileSync } from "node:child_process";
const out = execFileSync("node", ["--print-bytecode", "--print-bytecode-filter=add", "-e", "function add(a, b) { return a + b; } add(1, 2);"], { encoding: "utf8" });
const ops = [...out.matchAll(/@\s+\d+ : [0-9a-f ]+?\s{2,}(\w+)(.*)$/gm)].map((m) => (m[1] + m[2]).trim());
console.log(ops);
```

```text
▶ [ 'Ldar a1', 'Add a0, [0]', 'Return' ]
```

`Ldar a1` завантажує другий аргумент в акумулятор, `Add a0, [0]` додає перший аргумент і записує зворотний зв'язок у слот `[0]` вектора зворотного зв'язку, `Return` повертає акумулятор.

## 3. Зворотний зв'язок про типи

Кожна функція має **вектор зворотного зв'язку** (feedback vector) — масив слотів, по одному на кожну операцію, що може поводитися по-різному: арифметику, порівняння, доступ до властивостей, виклики. Слоти заповнюються під час виконання в Ignition і Sparkplug.

| Операція | Що записує слот |
|---|---|
| `a + b`, `a * b` | тип операндів: Smi, Number (double), BigInt, String, Any |
| `a < b`, `a === b` | типи для порівняння |
| `obj.x` | приховані класи (maps) об'єктів і де лежить властивість — inline cache |
| `f(x)` | яку функцію викликали (для inlining) |
| `arr[i]` | вид елементів масиву, чи бували виходи за межі |
| `new C()` | яку форму мав створений об'єкт (allocation site) |

Зворотний зв'язок рухається лише в один бік: від вузького до широкого. Слот, що бачив лише малі цілі (Smi), розширюється до Number після першого дробового числа, далі до Any після рядка, і назад не звужується.

```js
const lattice = ["None", "SignedSmall", "Number", "NumberOrOddball", "Any"];
const join = (a, b) => lattice[Math.max(lattice.indexOf(a), lattice.indexOf(b))];
const typeOf = (v) => (Number.isInteger(v) && v >= -(2 ** 31) && v < 2 ** 31 && !Object.is(v, -0) ? "SignedSmall" : typeof v === "number" ? "Number" : v === undefined || v === null || typeof v === "boolean" ? "NumberOrOddball" : "Any");
let slot = "None";
const history = [];
for (const v of [1, 2, 3, 1.5, 4, "x", 5]) {
  slot = join(slot, typeOf(v));
  history.push(slot);
}
console.log(history);
```

```text
▶ [
▶   'SignedSmall',
▶   'SignedSmall',
▶   'SignedSmall',
▶   'Number',
▶   'Number',
▶   'Any',
▶   'Any'
▶ ]
```

Ця модель спрощена, але передає суть: один «чужий» тип назавжди робить операцію загальнішою і повільнішою.

## 4. Спекуляція і запобіжники

Оптимізуючий компілятор читає зворотний зв'язок і генерує код **під спостережені типи**. Якщо `x * 2` завжди бачив Smi, згенерований код — це перевірка «x є Smi» і одна інструкція множення з перевіркою переповнення. Перевірка називається запобіжником (guard, check): якщо вона не проходить, виконання переходить у деоптимізацію.

| Спекуляція | Запобіжник | Що порушує |
|---|---|---|
| `x` — Smi | перевірка тегу | дробове число, рядок, `undefined` |
| результат множення — Smi | переповнення | результат за межами 31/32 біт |
| `o` має map M | порівняння map | об'єкт іншої форми |
| `a[i]` у межах | `i < length` | вихід за межі масиву |
| масив PACKED_SMI | вид елементів | дірка, дробове число |
| викликається функція F | порівняння цілі | інша функція |
| глобальна змінна стала | залежність коду | присвоєння нового значення |

```js
const tier = (f) => (%GetOptimizationStatus(f) & 64 ? "turbofan" : %GetOptimizationStatus(f) & 32 ? "maglev" : "ignition");
function mul(a, b) {
  return a * b;
}
%PrepareFunctionForOptimization(mul);
mul(3, 4);
mul(5, 6);
%OptimizeFunctionOnNextCall(mul);
mul(7, 8);
const r = [tier(mul)];
mul(1 << 20, 1 << 20);
r.push(tier(mul));
console.log(r, mul(1 << 20, 1 << 20));
```

```text
▶ [ 'turbofan', 'ignition' ] 1099511627776
```

Добуток `2²⁰ · 2²⁰` виходить за межі Smi — спрацьовує запобіжник переповнення, і функція деоптимізується, хоча обидва аргументи залишилися малими цілими. Чи вставить компілятор такий запобіжник, залежить від того, як він вирішив представити результат: інколи він одразу генерує код з дробовим результатом, і переповнення нічого не ламає.

## 5. Деоптимізація

Деоптимізація — перехід з оптимізованого коду назад в інтерпретатор посеред виконання. Рушій відновлює кадр стеку інтерпретатора з регістрів і стеку оптимізованого коду (для цього компілятор зберігає метадані для кожної точки виходу) і продовжує з відповідної інструкції байткоду.

| Вид | Коли | Приклад |
|---|---|---|
| **eager** (негайна) | запобіжник не пройшов просто зараз | `not a Smi`, `wrong map`, `out of bounds` |
| **lazy** (відкладена) | зміна десь іще зробила код недійсним; він деоптимізується при поверненні в нього | зміна прототипу, константи, map-переходу |
| **soft** (м'яка) | у коді є гілка без зворотного зв'язку | `Insufficient type feedback` |

```js
import { execFileSync } from "node:child_process";
const code = `
function add(a, b) { return a + b; }
for (let i = 0; i < 2e5; i++) add(i, 1);
add(1.5, 1);
add("x", "y");
`;
const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
const events = [...out.matchAll(/kind: ([\w-]+), reason: ([^)]*)\): begin\. deoptimizing [^<]*<JSFunction add/g)].map((m) => `${m[1]}: ${m[2]}`);
console.log(events);
```

```text
▶ [ 'deopt-eager: not a Smi' ]
```

### Lazy deopt через залежності

Оптимізований код може спиратися на факти, які перевіряються не в кожному виклику, а реєструються як **залежності**: «ця властивість досі має те саме значення або принаймні те саме представлення (Smi, double, об'єкт)», «у прототипі немає такої властивості», «map стабільна». Коли факт порушується, V8 позначає весь залежний код недійсним.

```js
const tier = (f) => (%GetOptimizationStatus(f) & 96 ? "optimized" : "ignition");
let RATE = 2;
function price(x) {
  return x * RATE;
}
for (let i = 0; i < 200000; i++) price(i);
const before = tier(price);
RATE = 2.5;
price(1);
console.log(before, tier(price), price(4));
```

```text
▶ optimized ignition 10
```

Тут `RATE` змінила представлення: Smi → дробове число. Присвоєння іншого цілого (`RATE = 3`) деоптимізації може не викликати — V8 відстежує тип змінної рівня скрипту, а не лише її сталість.

### Ціна деоптимізації

Сама деоптимізація — мікросекунди. Дорожче те, що після неї функція працює в інтерпретаторі, поки знову не набере зворотного зв'язку і не перекомпілюється, — уже під ширші типи. Небезпечна ситуація — **цикл деоптимізацій**: функцію оптимізують, деоптимізують, знову оптимізують. V8 обмежує кількість спроб і зрештою залишає функцію неоптимізованою або оптимізує під загальний випадок.

## 6. On-Stack Replacement

Довгий цикл у функції, яку викликали лише раз, теж має шанс оптимізуватися: **OSR** (on-stack replacement) компілює функцію і перемикає виконання на оптимізований код просто посеред циклу. Тому навіть «одноразовий» скрипт з великим циклом отримує швидкий код.

```js
import { execFileSync } from "node:child_process";
const code = "function once(){ let s = 0; for (let i = 0; i < 5e7; i++) s += i % 3; return s } once();";
const out = execFileSync("node", ["--trace-osr", "-e", code], { encoding: "utf8" });
console.log(/OSR/i.test(out), /once/.test(out));
```

```text
▶ true true
```

## 7. Що заважає оптимізації

Сучасний V8 оптимізує майже все: `try`/`catch`, `arguments`, генератори, `async`-функції, навіть `eval` у межах. Проблеми переважно не в окремих конструкціях, а в **нестабільності** зворотного зв'язку:

| Причина | Наслідок |
|---|---|
| змішані типи в одній операції | ширша спекуляція або деоптимізації |
| об'єкти різних форм в одному місці | поліморфні й мегаморфні IC ([03.2-inline-caching.md](03.2-inline-caching.md)) |
| зміна прототипів, `delete`, додавання властивостей після створення | нові maps, lazy deopt |
| виходи за межі масиву, дірки | повільні шляхи доступу |
| величезні функції | не інлайняться, довго компілюються ([04.1-function-size-and-inlining.md](04.1-function-size-and-inlining.md)) |
| `with`, прямий `eval` у гарячому коді | невідомі змінні в області видимості |
| мутація аргументів у sloppy mode | `arguments` пов'язаний з параметрами |

```js
const optimized = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
function withTry(x) {
  try {
    return x + 1;
  } catch {
    return 0;
  }
}
function withArgs() {
  return arguments.length;
}
function* gen(n) {
  for (let i = 0; i < n; i++) yield i;
}
function sumGen() {
  let s = 0;
  for (const v of gen(3)) s += v;
  return s;
}
for (let i = 0; i < 200000; i++) {
  withTry(i);
  withArgs(1, 2);
  sumGen();
}
console.log(optimized(withTry), optimized(withArgs), optimized(sumGen));
```

```text
▶ true true true
```

## 8. Звільнення байткоду і пам'ять

Байткод і оптимізований код займають пам'ять. Функції, які давно не викликалися, можуть втратити байткод (bytecode flushing) — при наступному виклику їх буде розібрано і скомпільовано знову. Оптимізований код, що втратив актуальність, збирається GC. Тому «прогріти» функцію один раз на старті й розраховувати, що вона залишиться оптимізованою назавжди, не можна.

## 9. Як писати код, що добре оптимізується

1. **Стабільні типи** в кожній операції: числа з числами, рядки з рядками; не змішуйте `null`/`undefined` з числами в гарячих обчисленнях.
2. **Однакова форма об'єктів**: створюйте їх в одному місці (конструктор, фабрика) з усіма полями в одному порядку ([03.1-hidden-classes.md](03.1-hidden-classes.md)).
3. **Масиви без дірок і однорідні** ([03.4-type-stability-and-elements.md](03.4-type-stability-and-elements.md)).
4. **Не виходьте за межі масивів** у циклах.
5. **Не змінюйте прототипи** вбудованих і своїх класів після старту.
6. **Невеликі функції з однією відповідальністю**: їх легше інлайнити.
7. **Розділяйте гарячі шляхи за типами**, а не робіть одну «універсальну» функцію для всього.
8. **Міряйте**: `--trace-deopt` покаже, чи гаряча функція деоптимізується ([01-measuring-and-profiling.md](01-measuring-and-profiling.md)).

```js
const optimized = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
function sumMixed(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s;
}
function sumNumbers(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s;
}
const nums = Array.from({ length: 100 }, (_, i) => i);
const mixed = [...nums.slice(0, 99), "1"];
for (let i = 0; i < 20000; i++) {
  sumNumbers(nums);
  sumMixed(i % 50 === 0 ? mixed : nums);
}
console.log(optimized(sumNumbers), typeof sumMixed(mixed), sumNumbers(nums));
```

```text
▶ true string 4950
```

## Кілька способів зрозуміти

**1. Як кухар, що вчиться на замовленнях.** Спершу кухар готує кожну страву за загальним рецептом (інтерпретатор). Помітивши, що 95 % замовлень — та сама піца, він заготовлює для неї інгредієнти наперед (оптимізований код). Якщо раптом замовлять суші, він повертається до загального рецепта (деоптимізація) і переглядає заготовки.

**2. Як ставка з перевіркою.** Оптимізований код — це ставка: «x завжди Smi». Ставка дає величезний виграш, поки виграє, а програш коштує повернення до повільного шляху. Код, що постійно змінює типи, змушує рушій або програвати ставки, або ставити обережно (повільніше).

**3. Як ґратка типів, що тільки розширюється.** Зворотний зв'язок кожної операції — точка на ґратці «нічого → Smi → Number → Any». Кожен новий тип піднімає точку вгору, і вона ніколи не опускається. Чим вище точка, тим загальніший і повільніший код.

**4. Як конвеєр з фільтрами.** Кожен рівень (Ignition → Sparkplug → Maglev → TurboFan) — фільтр, що пропускає далі лише гарячий код. Дорогі оптимізації дістаються небагатьом функціям, на які припадає більшість часу виконання.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| думати, що JS «інтерпретується» | неправильні висновки про вартість коду | JIT компілює гарячий код у машинний |
| змішувати типи в гарячій функції | широка спекуляція, деоптимізації | окремі функції або нормалізація типів |
| «прогріти» функцію тестовими даними інших типів | зворотний зв'язок забруднено | прогрівати реальними типами |
| уникати `try`/`catch` «для швидкості» | застаріла порада | `try`/`catch` оптимізується |
| змінювати глобальні «константи» в гарячому коді | lazy deopt залежного коду | справжні `const` або параметри |
| вважати, що оптимізованість назавжди | flushing, деоптимізації | стабільні типи протягом усієї роботи |
| вимірювати першими викликами | міряється інтерпретатор | прогрів ([01-measuring-and-profiling.md](01-measuring-and-profiling.md)) |
| переповнення Smi в «цілочисельному» коді | деоптимізація на межі Smi (2³¹ у Node.js, 2³⁰ у Chrome) | очікувати дробові або BigInt |
| покладатися на пороги оптимізації | змінюються між версіями | писати стабільний код, а не під пороги |

## Шпаргалка

```js
рівні:     парсер → Ignition (байткод) → Sparkplug (базовий) → Maglev → TurboFan
feedback:  вектор слотів: типи операцій, maps (IC), цілі викликів, види елементів; лише розширюється
спекуляція: код під спостережені типи + запобіжники (Smi, map, межі, переповнення)
deopt:     eager (запобіжник), lazy (порушена залежність), soft (немає feedback)
OSR:       оптимізація посеред довгого циклу
бачити:    --print-bytecode --print-bytecode-filter=f; --trace-opt; --trace-deopt; --trace-osr
natives:   %PrepareFunctionForOptimization, %OptimizeFunctionOnNextCall, %OptimizeMaglevOnNextCall, %GetOptimizationStatus
правило:   стабільні типи й форми, без дірок і виходів за межі, малі функції, не змінювати прототипи
```

## Задачі для закріплення

У задачах доступна `tierOf(status)` — назва рівня за маскою `%GetOptimizationStatus`: `TF` (TurboFan), `ML` (Maglev), `SP` (Sparkplug), `I` (Ignition). Блоки з natives syntax запускаються з `--allow-natives-syntax`.

### Рівень 1. Рівні і байткод

**1.** Що виведе код?

```js
console.log(tierOf(1 | 64 | 16), tierOf(1 | 32 | 16), tierOf(1 | 32768), tierOf(1 | 128), tierOf(1));
```

**2.** Що виведе код?

```js
function f(x) {
  return x + 1;
}
%PrepareFunctionForOptimization(f);
f(1);
const a = tierOf(%GetOptimizationStatus(f));
%OptimizeMaglevOnNextCall(f);
f(2);
const b = tierOf(%GetOptimizationStatus(f));
%OptimizeFunctionOnNextCall(f);
f(3);
console.log(a, b, tierOf(%GetOptimizationStatus(f)));
```

**3.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const out = execFileSync("node", ["--print-bytecode", "--print-bytecode-filter=neg", "-e", "function neg(x) { return -x; } neg(1);"], { encoding: "utf8" });
const ops = [...out.matchAll(/@\s+\d+ : [0-9a-f ]+?\s{2,}(\w+)/g)].map((m) => m[1]);
console.log(ops);
```

**4.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const out = execFileSync("node", ["--print-bytecode", "--print-bytecode-filter=get", "-e", "function get(o) { return o.x; } get({ x: 1 });"], { encoding: "utf8" });
const ops = [...out.matchAll(/@\s+\d+ : [0-9a-f ]+?\s{2,}(\w+)/g)].map((m) => m[1]);
console.log(ops, /Constant pool \(size = 1\)/.test(out));
```

**5.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const run = (code) => execFileSync("node", ["--print-bytecode", "--print-bytecode-filter=lazy", "-e", code], { encoding: "utf8" }).includes("function: lazy");
console.log(run("function lazy() { return 1; }"), run("function lazy() { return 1; } lazy();"));
```

### Рівень 2. Зворотний зв'язок

**6.** Що виведе код?

```js
const lattice = ["None", "Smi", "Number", "Any"];
const join = (a, b) => lattice[Math.max(lattice.indexOf(a), lattice.indexOf(b))];
const kind = (v) => (Number.isInteger(v) && v >= -(2 ** 31) && v < 2 ** 31 ? "Smi" : typeof v === "number" ? "Number" : "Any");
const run = (values) => values.reduce((slot, v) => join(slot, kind(v)), "None");
console.log(run([1, 2, 3]), run([1, 2.5, 3]), run([1, "2"]), run([]), run([2 ** 31]));
```

**7.** Що виведе код?

```js
const isSmi = (v) => Number.isInteger(v) && v >= -(2 ** 31) && v < 2 ** 31;
console.log([0, -1, 2 ** 31 - 1, 2 ** 31, -(2 ** 31), 1.0, 1.5, -0].map(isSmi), Object.is(-0, 0));
```

**8.** Що виведе код?

```js
function inc(x) {
  return x + 1;
}
%PrepareFunctionForOptimization(inc);
inc(1);
inc(2);
%OptimizeFunctionOnNextCall(inc);
inc(3);
const s1 = tierOf(%GetOptimizationStatus(inc));
inc(-0);
const s2 = tierOf(%GetOptimizationStatus(inc));
console.log(s1, s2, Object.is(inc(-0), 1));
```

**9.** Що виведе код?

```js
function cmp(a, b) {
  return a < b;
}
%PrepareFunctionForOptimization(cmp);
cmp(1, 2);
cmp(3, 4);
%OptimizeFunctionOnNextCall(cmp);
cmp(5, 6);
const r = [tierOf(%GetOptimizationStatus(cmp))];
cmp("a", "b");
r.push(tierOf(%GetOptimizationStatus(cmp)));
console.log(r, cmp("10", "9"), cmp(10, 9));
```

### Рівень 3. Спекуляція і запобіжники

**10.** Що виведе код?

```js
function mul(a, b) {
  return a * b;
}
%PrepareFunctionForOptimization(mul);
mul(3, 4);
mul(5, 6);
%OptimizeFunctionOnNextCall(mul);
mul(7, 8);
const r = [tierOf(%GetOptimizationStatus(mul))];
mul(1 << 20, 1 << 20);
r.push(tierOf(%GetOptimizationStatus(mul)));
console.log(r, mul(1 << 20, 1 << 20));
```

**11.** Що виведе код?

```js
function at(arr, i) {
  return arr[i];
}
const a = [1, 2, 3];
%PrepareFunctionForOptimization(at);
at(a, 0);
at(a, 1);
%OptimizeFunctionOnNextCall(at);
at(a, 2);
const r = [tierOf(%GetOptimizationStatus(at))];
r.push(at(a, 5));
r.push(tierOf(%GetOptimizationStatus(at)));
console.log(r);
```

**12.** Що виведе код?

```js
function getX(o) {
  return o.x;
}
%PrepareFunctionForOptimization(getX);
getX({ x: 1 });
getX({ x: 2 });
%OptimizeFunctionOnNextCall(getX);
getX({ x: 3 });
const r = [tierOf(%GetOptimizationStatus(getX))];
getX({ x: 4 });
r.push(tierOf(%GetOptimizationStatus(getX)));
getX({ y: 0, x: 5 });
r.push(tierOf(%GetOptimizationStatus(getX)));
console.log(r);
```

**13.** Що виведе код?

```js
function call(f) {
  return f(1);
}
const inc = (x) => x + 1;
const dec = (x) => x - 1;
%PrepareFunctionForOptimization(call);
call(inc);
call(inc);
%OptimizeFunctionOnNextCall(call);
call(inc);
const r = [tierOf(%GetOptimizationStatus(call))];
r.push(call(dec));
r.push(tierOf(%GetOptimizationStatus(call)));
console.log(r);
```

**14.** Що виведе код?

```js
function len(s) {
  return s.length;
}
%PrepareFunctionForOptimization(len);
len("ab");
len("abc");
%OptimizeFunctionOnNextCall(len);
len("abcd");
const r = [tierOf(%GetOptimizationStatus(len))];
r.push(len([1, 2]));
r.push(tierOf(%GetOptimizationStatus(len)));
console.log(r);
```

### Рівень 4. Деоптимізація

**15.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = "function half(x){return x/2} for(let i=0;i<2e5;i++) half(i*2); half('8');";
const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
const m = out.match(/kind: ([\w-]+), reason: ([^)]*)\): begin\. deoptimizing [^<]*<JSFunction half/);
console.log(m?.[1], m?.[2]);
```

**16.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = "function at(a,i){return a[i]} const A=[1,2,3]; for(let i=0;i<2e5;i++) at(A,i%3); at(A,10);";
const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
const m = out.match(/reason: ([^)]*)\): begin\. deoptimizing [^<]*<JSFunction at/);
console.log(m?.[1]);
```

**17.** Що виведе код?

```js
let FACTOR = 10;
function apply(x) {
  return x * FACTOR;
}
for (let i = 0; i < 200000; i++) apply(i);
const a = %GetOptimizationStatus(apply) & 96 ? "opt" : "no";
FACTOR = 20;
const b = %GetOptimizationStatus(apply) & 96 ? "opt" : "no";
console.log(a, b, apply(2));
```

**18.** Що виведе код?

```js
const CONFIG = { mode: "fast" };
function mode() {
  return CONFIG.mode;
}
for (let i = 0; i < 200000; i++) mode();
const a = %GetOptimizationStatus(mode) & 96 ? "opt" : "no";
CONFIG.mode = "slow";
mode();
const b = %GetOptimizationStatus(mode) & 96 ? "opt" : "no";
console.log(a, b, mode());
```

**19.** Що виведе код?

```js
class Point {
  constructor(x) {
    this.x = x;
  }
  get double() {
    return this.x * 2;
  }
}
function read(p) {
  return p.double;
}
for (let i = 0; i < 200000; i++) read(new Point(i));
const a = %GetOptimizationStatus(read) & 96 ? "opt" : "no";
Object.defineProperty(Point.prototype, "double", { get() { return -1; } });
const b = %GetOptimizationStatus(read) & 96 ? "opt" : "no";
console.log(a, b, read(new Point(5)));
```

**20.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = `function f(x){ if (x > 1e9) return String(x); return x + 1; }
for (let i = 0; i < 2e5; i++) f(i);
f(2e9);`;
const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
const m = out.match(/kind: ([\w-]+), reason: ([^)]*)\): begin\. deoptimizing [^<]*<JSFunction f/);
console.log(m?.[1], m?.[2]);
```

### Рівень 5. Що оптимізується

**21.** Що виведе код?

```js
const opt = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
for (let i = 0; i < 100000; i++) safeParse(String(i));
console.log(opt(safeParse), safeParse("{"), safeParse("[1]"));
```

**22.** Що виведе код?

```js
const opt = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
function rest(...xs) {
  return xs.length;
}
function spread(a) {
  return Math.max(...a);
}
for (let i = 0; i < 200000; i++) {
  rest(1, 2, 3);
  spread([1, 2, 3]);
}
console.log(opt(rest), opt(spread), rest(), spread([]));
```

**23.** Що виведе код?

```js
const opt = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
async function addAsync(a, b) {
  return a + b;
}
let total = 0;
for (let i = 0; i < 100000; i++) total += await addAsync(i, 1);
console.log(opt(addAsync), total);
```

**24.** Що виведе код?

```js
const opt = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
function sloppy(a) {
  arguments[0] = 99;
  return a;
}
function strict(a) {
  "use strict";
  arguments[0] = 99;
  return a;
}
for (let i = 0; i < 200000; i++) {
  sloppy(1);
  strict(1);
}
console.log(sloppy(1), strict(1), opt(strict));
```

**25.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = "function once(){ let s = 0; for (let i = 0; i < 3e7; i++) s += i & 7; return s } console.log(once());";
const out = execFileSync("node", ["--trace-osr", "-e", code], { encoding: "utf8" });
const last = out.trim().split("\n").at(-1);
console.log(/OSR/.test(out), last);
```

### Рівень 6. Стабільність типів

**26.** Що виведе код?

```js
const opt = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
function area(r) {
  return r === null ? 0 : 3 * r * r;
}
function area2(r) {
  return 3 * r * r;
}
for (let i = 0; i < 200000; i++) {
  area(i % 10 === 0 ? null : i);
  area2(i);
}
console.log(opt(area), opt(area2), area(null), area2(2));
```

**27.** Що виведе код?

```js
const normalize = (v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : 0);
const raw = [1, "2", " ", null, "3.5", undefined, "x", 4];
const clean = raw.map(normalize);
console.log(clean, clean.every((v) => typeof v === "number"), clean.reduce((a, b) => a + b, 0));
```

**28.** Що виведе код?

```js
function sum(a) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
}
const ints = [1, 2, 3];
const doubles = [1.5, 2.5];
%PrepareFunctionForOptimization(sum);
sum(ints);
sum(ints);
%OptimizeFunctionOnNextCall(sum);
sum(ints);
const r = [tierOf(%GetOptimizationStatus(sum))];
sum(doubles);
r.push(tierOf(%GetOptimizationStatus(sum)));
%OptimizeFunctionOnNextCall(sum);
sum(doubles);
sum(ints);
r.push(tierOf(%GetOptimizationStatus(sum)));
console.log(r);
```

**29.** Що виведе код?

```js
function make(flag) {
  return flag ? { a: 1, b: 2 } : { b: 2, a: 1 };
}
const p = make(true);
const q = make(false);
function makeSame() {
  return { a: 1, b: 2 };
}
console.log(%HaveSameMap(p, q), %HaveSameMap(makeSame(), makeSame()), Object.keys(q));
```

**30.** Що виведе код?

```js
let deopts = 0;
function step(x) {
  return x + 1;
}
for (let round = 0; round < 5; round++) {
  %PrepareFunctionForOptimization(step);
  step(1);
  step(2);
  %OptimizeFunctionOnNextCall(step);
  step(3);
  const before = %GetOptimizationStatus(step) & 96;
  step(round % 2 ? "s" : 1.5);
  if (before && !(%GetOptimizationStatus(step) & 96)) deopts++;
}
console.log(deopts > 0, typeof step("a"));
```

**31.** Що виведе код?

```js
function f(x) {
  return x.a + x.b;
}
const objs = [{ a: 1, b: 2 }, { a: 3, b: 4 }];
for (let i = 0; i < 100000; i++) f(objs[i & 1]);
const opt = (%GetOptimizationStatus(f) & 96) !== 0;
console.log(opt, %HaveSameMap(objs[0], objs[1]), f({ b: 1, a: 1 }));
```

**32.** Що виведе код?

```js
function g(n) {
  return n > 0 ? "pos" : n < 0 ? "neg" : "zero";
}
%PrepareFunctionForOptimization(g);
g(1);
g(2);
%OptimizeFunctionOnNextCall(g);
g(3);
const a = tierOf(%GetOptimizationStatus(g));
g(-1);
const b = tierOf(%GetOptimizationStatus(g));
console.log(a, b, g(0));
```

**33.** Що виведе код?

```js
const steps = ["parse", "ignition", "sparkplug", "maglev", "turbofan"];
const cost = { parse: 1, ignition: 1, sparkplug: 2, maglev: 10, turbofan: 100 };
const speed = { ignition: 1, sparkplug: 2, maglev: 10, turbofan: 30 };
const worth = (calls) => Object.keys(speed).filter((t) => calls / speed[t] + cost[t] < calls);
console.log(steps.length, worth(1), worth(50), worth(10000));
```

### Рівень 7. Пам'ять коду

**34.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = "function a(){return 1} function b(){return 2} a(); a(); console.log('done')";
const out = execFileSync("node", ["--print-bytecode", "-e", code], { encoding: "utf8" });
console.log(/function: a /.test(out), /function: b /.test(out), out.trim().endsWith("done"));
```

**35.** Що виведе код?

```js
const funcs = Array.from({ length: 1000 }, (_, i) => new Function("x", `return x + ${i};`));
const shared = (i) => (x) => x + i;
const closures = Array.from({ length: 1000 }, (_, i) => shared(i));
console.log(funcs[5](1), closures[5](1), funcs[0] === funcs[1], closures[0].toString() === closures[1].toString());
```

**36.** Що виведе код?

```js
function make(k) {
  return (x) => x * k;
}
const f2 = make(2);
const f3 = make(3);
for (let i = 0; i < 100000; i++) {
  f2(i);
  f3(i);
}
const opt = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
console.log(opt(f2), opt(f3), f2(5), f3(5));
```

### Рівень 8. Практичні правила

**37.** Що виведе код?

```js
class Vec {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }
}
const a = new Vec(1, 2);
const b = new Vec(1.5, 2);
const c = new Vec(1, undefined);
console.log([a, b, c].map((v) => typeof v.y), Object.keys(c), "y" in c);
```

**38.** Що виведе код?

```js
function process(items) {
  let total = 0;
  for (const it of items) total += it.price * it.qty;
  return total;
}
const good = Array.from({ length: 50 }, (_, i) => ({ price: i, qty: 2 }));
for (let i = 0; i < 20000; i++) process(good);
const ok = %GetOptimizationStatus(process) & 96 ? "opt" : "no";
console.log(ok, process(good), process([{ price: 1, qty: 2, extra: true }]));
```

**39.** Що виведе код?

```js
const parseA = (s) => Number(s);
const parseB = (s) => +s;
const parseC = (s) => parseInt(s, 10);
for (let i = 0; i < 100000; i++) {
  parseA("12");
  parseB("12");
  parseC("12");
}
console.log([parseA, parseB, parseC].map((f) => f("12px")), [parseA, parseB, parseC].map((f) => f("")));
```

**40.** Що виведе код?

```js
function maxOf(arr) {
  let m = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > m) m = arr[i];
  return m;
}
const data = Array.from({ length: 1000 }, (_, i) => (i * 37) % 1000);
for (let i = 0; i < 5000; i++) maxOf(data);
const opt = (%GetOptimizationStatus(maxOf) & 96) !== 0;
console.log(opt, maxOf(data), maxOf([]), Math.max(...data));
```

**41.** Що виведе код?

```js
const v8Flags = ["--no-opt", "--max-maglev", "--no-maglev", "--trace-opt", "--trace-deopt", "--trace-osr", "--print-bytecode", "--allow-natives-syntax"];
const tracing = v8Flags.filter((f) => /^--trace|^--print/.test(f));
const disabling = v8Flags.filter((f) => /^--no-/.test(f));
console.log(tracing, disabling);
```

### Рівень 9. Питання

**42.** Навіщо V8 кілька рівнів компіляції замість одного оптимізуючого компілятора?

**43.** Що таке зворотний зв'язок про типи і чому один «незвичний» виклик може назавжди сповільнити функцію?

**44.** Чим eager, lazy і soft деоптимізації відрізняються одна від одної?

**45.** Чи правда, що `try`/`catch`, `arguments` і генератори «вбивають» оптимізацію?

**46.** Що таке on-stack replacement і чому без нього довгі цикли були б повільними?

### Рівень 10. Практика

**47.** Напишіть `tierTimeline(fn, makeArg, n)` — функцію, що викликає `fn(makeArg(i))` `n` разів і повертає послідовність змін рівня (за `%GetOptimizationStatus`) з номером ітерації, на якій рівень змінився, без проміжних станів без рівня. Покажіть її на функції, яка після 100 000 цілих чисел отримує дробові, а потім рядки. Після деоптимізації функція може повертатися не до Ignition, а до базового коду Sparkplug, якщо він зберігся.

**48.** Напишіть `deoptReport(code)` — запуск коду з `--trace-opt --trace-deopt` в окремому процесі й підсумок по кожній іменованій функції: скільки разів її оптимізовано (будь-яким компілятором), скільки деоптимізовано і список унікальних причин деоптимізації. Перевірте на коді з функцією, що спершу бачить числа, потім рядки, а потім знову числа.

**49.** Напишіть дві версії функції підрахунку статистики по масиву записів `{ value }`, де частина значень — рядки з числами або `null`: «наївну», яка обробляє змішані типи в гарячому циклі (`Number(r.value)` з перевірками всередині), і «нормалізовану», яка спершу перетворює дані на `Float64Array`, а потім рахує суму, мінімум і максимум у циклі над однорідним масивом. Перевірте, що результати однакові, і порівняйте час повторних обчислень на тих самих даних (нормалізацію — один раз).

**50.** Напишіть `stableCache(compute)` — мемоізацію для функції одного числового аргументу, що тримає типи стабільними: ключі — лише цілі числа в діапазоні Smi (інші аргументи обчислюються без кешу), кеш — `Map<number, number>`, результат завжди число. Перевірте за допомогою `%GetOptimizationStatus`, що обгортка оптимізується після прогріву і не деоптимізується від викликів з дробовими аргументами, бо вони йдуть окремою функцією.

### Відповіді

1. `▶ TF ML SP I ?`

2. `▶ I ML TF`

3. `▶ [ 'Ldar', 'Negate', 'Return' ]`

4. `▶ [ 'GetNamedProperty', 'Return' ] true`

5. `▶ false true`

6. `▶ Smi Number Any None Number`

7. Результат:

   ```text
   ▶ [
   ▶   true,  true, true,
   ▶   false, true, true,
   ▶   false, true
   ▶ ] false
   ```

8. `▶ TF I true`

9. `▶ [ 'TF', 'I' ] true false`

10. `▶ [ 'TF', 'I' ] 1099511627776`

11. `▶ [ 'TF', undefined, 'I' ]`

12. `▶ [ 'TF', 'TF', 'I' ]`

13. `▶ [ 'TF', 0, 'I' ]`

14. `▶ [ 'TF', 2, 'I' ]`

15. `▶ deopt-eager not a Smi`

16. `▶ out of bounds`

17. `▶ opt opt 40`

18. `▶ opt no slow`

19. `▶ opt no -1`

20. `▶ deopt-eager Insufficient type feedback for generic global access`

21. `▶ true null [ 1 ]`

22. `▶ true true 0 -Infinity`

23. `▶ true 5000050000`

24. `▶ 1 1 true`

25. `▶ true 105000000`

26. `▶ true true 0 12`

27. Результат:

   ```text
   ▶ [
   ▶     1, 2, 0, 0,
   ▶   3.5, 0, 0, 4
   ▶ ] true 10.5
   ```

28. `▶ [ 'TF', 'I', 'I' ]`

29. `▶ false true [ 'b', 'a' ]`

30. `▶ true string`

31. `▶ true true 2`

32. `▶ TF I zero`

33. `▶ 5 [] [ 'sparkplug', 'maglev' ] [ 'sparkplug', 'maglev', 'turbofan' ]`

34. `▶ true false false`

35. `▶ 6 6 false true`

36. `▶ true true 10 15`

37. `▶ [ 'number', 'number', 'undefined' ] [ 'x', 'y' ] true`

38. `▶ opt 2450 2`

39. `▶ [ NaN, NaN, 12 ] [ 0, 0, NaN ]`

40. `▶ true 999 -Infinity 999`

41. `▶ [ '--trace-opt', '--trace-deopt', '--trace-osr', '--print-bytecode' ] [ '--no-opt', '--no-maglev' ]`

42. Більшість коду програми виконується рідко: ініціалізація, обробка помилок, рідкісні гілки. Компілювати його оптимізуючим компілятором — марна витрата часу й пам'яті, а для короткоживучих сторінок це ще й затримка старту. Тому V8 починає з інтерпретатора Ignition: розбір і генерація компактного байткоду дешеві, а під час виконання байткод збирає зворотний зв'язок про типи. Sparkplug дуже швидко перекладає байткод у машинний код без аналізу — це прибирає накладні витрати на диспетчеризацію інструкцій для «теплого» коду. Maglev — оптимізуючий компілятор середнього рівня: він використовує зворотний зв'язок і спекуляції, але компілює в рази швидше за TurboFan, тож функції отримують добрий код раніше. TurboFan витрачає найбільше часу на складні оптимізації (inlining, escape analysis, усунення перевірок меж, розгортання циклів) і застосовується лише до найгарячішого коду, де ці витрати окупаються. Така ієрархія балансує час старту, споживання пам'яті й пікову швидкість, а деоптимізація дозволяє безпечно повертатися на нижчі рівні.

43. Зворотний зв'язок — це інформація, яку інтерпретатор і базовий компілятор записують у вектор зворотного зв'язку функції під час виконання: які типи операндів бачила кожна арифметична операція, які приховані класи мали об'єкти при доступі до властивостей, яку функцію викликали в місці виклику, який вид елементів мав масив. Оптимізуючий компілятор генерує код саме під ці спостереження. Стан кожного слота може лише розширюватися: після дробового числа операція назавжди вважається «числовою», а не «цілочисельною», після рядка — «будь-якою»; після п'яти різних форм об'єктів доступ до властивості стає мегаморфним. Тому один виклик з іншим типом, навіть у тесті чи на старті, псує зворотний зв'язок: функцію деоптимізують, а при повторній оптимізації компілятор генерує загальніший і повільніший код, бо мусить врахувати й рідкісний випадок. Звідси правило: тримати гарячі функції мономорфними, нормалізувати дані на вході й розділяти обробку різних типів по різних функціях.

44. Eager-деоптимізація відбувається негайно в точці, де оптимізований код перевіряє своє припущення і воно не справджується: аргумент не Smi, об'єкт має неочікувану приховану класу, індекс поза межами масиву, множення вийшло за діапазон Smi. Виконання переходить в інтерпретатор просто з цього місця. Lazy-деоптимізація спричинена подією деінде: оптимізований код зареєстрував залежність від якогось факту (значення глобальної змінної не змінювалося, у прототипі немає властивості, map об'єкта стабільна), і коли інший код цей факт порушує, V8 позначає залежний код недійсним; деоптимізація стається, коли виконання повертається у відповідний кадр або при наступному виклику. Soft-деоптимізація виникає, коли оптимізований код доходить до гілки, для якої не було жодного зворотного зв'язку (`Insufficient type feedback`): компілятор не знав, що там буде, і вставив безумовний вихід; після кількох таких подій функцію перекомпілюють з урахуванням нового зворотного зв'язку. Усі три види видно в `--trace-deopt` з причиною і місцем у байткоді.

45. Це застарілі поради часів компілятора Crankshaft, який справді відмовлявся оптимізувати функції з `try`/`catch`, певними використаннями `arguments`, генераторами, `for...of` і багатьма іншими конструкціями. TurboFan, що замінив Crankshaft у 2017 році, і новіший Maglev оптимізують ці конструкції: функція з `try`/`catch` компілюється, а сам блок `try` майже нічого не коштує, поки не кинуто виняток; rest-параметри й `arguments` у strict mode оптимізуються; генератори й `async`-функції компілюються як скінченні автомати. Залишаються менші застереження: кидання винятків дороге і не підходить для керування потоком у гарячому коді; `arguments` у sloppy mode пов'язаний з параметрами і змінює поведінку; прямий `eval` і `with` ускладнюють аналіз областей видимості. Але головна причина повільного коду сьогодні — не окремі конструкції, а нестабільні типи й форми, поліморфні місця виклику, алокації і алгоритмічна складність. Тому переписувати код, уникаючи `try`/`catch`, без профілю і трасування деоптимізацій не варто.

46. Звичайна оптимізація застосовується при наступному виклику функції: рушій компілює оптимізовану версію й підставляє її для майбутніх викликів. Але функція, яку викликали лише раз і яка крутить мільйони ітерацій циклу (типовий скрипт обробки даних або головний цикл), без додаткового механізму назавжди залишилася б в інтерпретаторі — наступного виклику просто немає. On-stack replacement розв'язує це: інтерпретатор рахує ітерації циклу (через зворотні переходи в байткоді), і коли цикл стає гарячим, рушій компілює оптимізовану версію функції зі спеціальною точкою входу посеред циклу, переносить поточні значення змінних з кадру інтерпретатора у кадр оптимізованого коду і продовжує виконання вже в машинному коді. Існує й зворотний процес — деоптимізація, яка так само переносить стан із оптимізованого кадру в інтерпретаторний. OSR видно у `--trace-osr`. Практичний наслідок для бенчмарків: перший виклик функції з довгим циклом може бути частково оптимізованим, тож час першого прогону змішує рівні.

47. Один з розв'язків:

   ```js
   function tierTimeline(fn, makeArg, n) {
     const tier = () => {
       const s = %GetOptimizationStatus(fn);
       return s & 64 ? "TF" : s & 32 ? "ML" : s & 32768 ? "SP" : s & 128 ? "I" : null;
     };
     const timeline = [];
     for (let i = 0; i < n; i++) {
       fn(makeArg(i));
       const t = tier();
       if (t && timeline.at(-1)?.tier !== t) timeline.push({ tier: t, at: i });
     }
     return timeline;
   }

   function triple(x) {
     return x * 3;
   }
   const timeline = tierTimeline(triple, (i) => (i < 100000 ? i : i < 150000 ? i + 0.5 : String(i)), 200000);
   const tiers = timeline.map((t) => t.tier);
   const firstOptimized = timeline.find((t) => t.tier === "ML" || t.tier === "TF");
   const backToI = timeline.find((t) => (t.tier === "I" || t.tier === "SP") && t.at >= 100000);
   console.log(tiers[0], firstOptimized.at < 100000, backToI !== undefined, tiers.includes("ML") || tiers.includes("TF"));
   ```

   Перевірка:

   ```text
   ▶ I true true true
   ```

48. Один з розв'язків:

   ```js
   import { execFileSync } from "node:child_process";

   function deoptReport(code) {
     const out = execFileSync("node", ["--trace-opt", "--trace-deopt", "-e", code], { encoding: "utf8" });
     const report = {};
     const entry = (fn) => (report[fn] ??= { optimized: 0, deopts: 0, reasons: [] });
     for (const m of out.matchAll(/\[completed (?:compiling|optimizing) [^<]*<JSFunction ([\w$]+)/g)) entry(m[1]).optimized++;
     for (const m of out.matchAll(/reason: ([^)]*)\): begin\. deoptimizing [^<]*<JSFunction ([\w$]+)/g)) {
       const e = entry(m[2]);
       e.deopts++;
       if (!e.reasons.includes(m[1])) e.reasons.push(m[1]);
     }
     return report;
   }

   const report = deoptReport(`
   function plus(a, b) { return a + b; }
   let r;
   for (let i = 0; i < 2e5; i++) r = plus(i, 1);
   for (let i = 0; i < 2e5; i++) r = plus("a", "b");
   for (let i = 0; i < 2e5; i++) r = plus(i, 2);
   `);
   console.log(report.plus.optimized >= 2, report.plus.deopts >= 1, report.plus.reasons.length >= 1);
   ```

   Перевірка:

   ```text
   ▶ true true true
   ```

49. Один з розв'язків:

   ```js
   const records = Array.from({ length: 200000 }, (_, i) => ({ value: i % 10 === 0 ? null : i % 3 === 0 ? String(i % 1000) : (i % 1000) + 0.5 }));

   function naiveStats(rs) {
     let sum = 0;
     let min = Infinity;
     let max = -Infinity;
     let n = 0;
     for (const r of rs) {
       if (r.value === null) continue;
       const v = typeof r.value === "string" ? Number(r.value) : r.value;
       sum += v;
       if (v < min) min = v;
       if (v > max) max = v;
       n++;
     }
     return { n, sum, min, max };
   }

   function normalize(rs) {
     const out = new Float64Array(rs.length);
     let n = 0;
     for (const r of rs) if (r.value !== null) out[n++] = Number(r.value);
     return out.subarray(0, n);
   }

   function fastStats(values) {
     let sum = 0;
     let min = Infinity;
     let max = -Infinity;
     for (let i = 0; i < values.length; i++) {
       const v = values[i];
       sum += v;
       if (v < min) min = v;
       if (v > max) max = v;
     }
     return { n: values.length, sum, min, max };
   }

   const values = normalize(records);
   const a = naiveStats(records);
   const b = fastStats(values);
   const time = (f) => {
     for (let i = 0; i < 5; i++) f();
     const t = performance.now();
     for (let i = 0; i < 20; i++) f();
     return performance.now() - t;
   };
   const tNaive = time(() => naiveStats(records));
   const tFast = time(() => fastStats(values));
   console.log(JSON.stringify(a) === JSON.stringify(b), a.n, tFast < tNaive);
   ```

   Перевірка:

   ```text
   ▶ true 180000 true
   ```

50. Один з розв'язків:

   ```js
   function stableCache(compute) {
     const cache = new Map();
     const uncached = (x) => +compute(x);
     function cachedInt(x) {
       let v = cache.get(x);
       if (v === undefined) {
         v = +compute(x);
         cache.set(x, v);
       }
       return v;
     }
     const wrapper = (x) => ((x | 0) === x ? cachedInt(x) : uncached(x));
     return { wrapper, cachedInt, size: () => cache.size };
   }

   let calls = 0;
   const { wrapper, cachedInt, size } = stableCache((x) => {
     calls++;
     return x * x + 1;
   });
   for (let i = 0; i < 200000; i++) wrapper(i % 100);
   const optimized = (f) => (%GetOptimizationStatus(f) & 96) !== 0;
   const before = optimized(cachedInt);
   for (let i = 0; i < 1000; i++) wrapper(i + 0.5);
   console.log(before, optimized(cachedInt), size(), calls, wrapper(3), wrapper(2.5));
   ```

   Перевірка:

   ```text
   ▶ true true 100 1100 10 7.25
   ```
