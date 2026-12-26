# Math: вбудовані математичні функції

`Math` — вбудований об'єкт-простір імен з математичними константами і функціями: округлення, мінімум і максимум, степені й корені, логарифми, тригонометрія, гіперболічні й бітові утиліти. Це не конструктор і не клас: `new Math()` неможливий, а всі члени — статичні. Здається, тут нема чого вивчати, але саме навколо `Math` живуть класичні пастки: `Math.round(-2.5)` дорівнює `-2`, `Math.max()` без аргументів — `-Infinity`, `Math.sin(Math.PI)` не нуль, а `Math.max(...bigArray)` падає з переповненням стека. Ця нотатка проходить усі 8 констант і 36 методів (Node.js 24), пояснює граничні випадки і дає перевірені шаблони: `clamp`, `lerp`, округлення до кроку, остача з правильним знаком. Як влаштовані самі числа з плаваючою комою — у [02-floating-point-and-precision.md](02-floating-point-and-precision.md), випадкові числа — у [03-random-numbers.md](03-random-numbers.md).

Пов'язані нотатки: [02-floating-point-and-precision.md](02-floating-point-and-precision.md), [03-random-numbers.md](03-random-numbers.md), [04-applied-math.md](04-applied-math.md), [type-coercion.md](../type-coercion.md), [07 Бітові операції.md](../../../../architecture/07%20Бітові%20операції.md).

## 1. Що таке Math

```js
console.log(typeof Math, Object.prototype.toString.call(Math), Object.getPrototypeOf(Math) === Object.prototype);
let r;
try {
  new Math();
} catch (e) {
  r = e.name;
}
console.log(r, typeof Math.max, Math.max.length, Math.hypot.length);
const names = Object.getOwnPropertyNames(Math);
console.log(names.filter((n) => typeof Math[n] === "number").length, names.filter((n) => typeof Math[n] === "function").length);
```

```text
▶ object [object Math] true
▶ TypeError function 2 2
▶ 8 36
```

Константи незмінні: властивості мають `writable: false` і `configurable: false`. Присвоєння в суворому режимі (модулі, класи) кидає `TypeError`, у нестрогому мовчки ігнорується. Методи ж — звичайні властивості, їх можна перевизначити (і так роблять поліфіли), але не варто.

```js
const desc = Object.getOwnPropertyDescriptor(Math, "PI");
console.log(desc.writable, desc.configurable, desc.enumerable);
let r;
try {
  Math.PI = 3;
} catch (e) {
  r = e.name;
}
console.log(r, Math.PI);
```

```text
▶ false false false
▶ TypeError 3.141592653589793
```

## 2. Константи

| Константа | Значення | Що це |
|---|---|---|
| `Math.PI` | 3.141592653589793 | π — відношення довжини кола до діаметра |
| `Math.E` | 2.718281828459045 | e — основа натурального логарифма |
| `Math.LN2` | 0.6931471805599453 | ln 2 |
| `Math.LN10` | 2.302585092994046 | ln 10 |
| `Math.LOG2E` | 1.4426950408889634 | log₂ e = 1 / ln 2 |
| `Math.LOG10E` | 0.4342944819032518 | log₁₀ e = 1 / ln 10 |
| `Math.SQRT2` | 1.4142135623730951 | √2 |
| `Math.SQRT1_2` | 0.7071067811865476 | √½ = 1 / √2 |

```js
console.log(Math.LOG2E === 1 / Math.LN2, Math.LOG10E === 1 / Math.LN10, Math.SQRT1_2 === 1 / Math.SQRT2, Math.SQRT2 ** 2);
```

```text
▶ true false false 2.0000000000000004
```

Співвідношення виконуються лише наближено: `Math.SQRT2 ** 2` — не рівно 2, бо √2 ірраціональне і зберігається з обмеженою точністю ([02-floating-point-and-precision.md](02-floating-point-and-precision.md)).

## 3. Округлення

| Метод | Правило | `2.5` | `-2.5` | `2.4` | `-2.6` |
|---|---|---|---|---|---|
| `Math.round` | до найближчого; половина — **вгору** (до +∞) | 3 | −2 | 2 | −3 |
| `Math.floor` | униз, до −∞ | 2 | −3 | 2 | −3 |
| `Math.ceil` | угору, до +∞ | 3 | −2 | 3 | −2 |
| `Math.trunc` | відкинути дробову частину, до нуля | 2 | −2 | 2 | −2 |

```js
const xs = [2.5, -2.5, 2.4, -2.6, 0.5, -0.5];
for (const f of ["round", "floor", "ceil", "trunc"]) console.log(f.padEnd(5), xs.map((x) => Math[f](x)));
```

```text
▶ round [ 3, -2, 2, -3, 1, -0 ]
▶ floor [ 2, -3, 2, -3, 0, -1 ]
▶ ceil  [ 3, -2, 3, -2, 1, -0 ]
▶ trunc [ 2, -2, 2, -2, 0, -0 ]
```

`Math.round` округлює половину **до +∞**, а не «від нуля», як вчать у школі: `Math.round(-2.5) === -2`. Шкільне округлення половини від нуля:

```js
const roundHalfAwayFromZero = (x) => Math.sign(x) * Math.round(Math.abs(x));
const roundHalfEven = (x) => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};
console.log([2.5, -2.5, 3.5, -3.5].map(roundHalfAwayFromZero), [0.5, 1.5, 2.5, 3.5, -2.5].map(roundHalfEven));
```

```text
▶ [ 3, -3, 4, -4 ] [ 0, 2, 2, 4, -2 ]
```

Банківське округлення (половина — до парного) зменшує систематичну похибку при сумуванні багатьох округлених значень.

### Знак нуля і великі числа

```js
console.log(Object.is(Math.round(-0.4), -0), Object.is(Math.trunc(-0.9), -0), Object.is(Math.ceil(-0.5), -0));
console.log(Math.round(2 ** 53 + 0.5) === 2 ** 53, Math.round(1e21), Math.floor(Infinity), Math.round(NaN));
```

```text
▶ true true true
▶ true 1e+21 Infinity NaN
```

Округлення від'ємного дробу до нуля дає `-0` ([02-floating-point-and-precision.md](02-floating-point-and-precision.md)). Числа від 2⁵² вже цілі — округлення їх не змінює.

### trunc, floor і бітові трюки

`x | 0` і `~~x` теж відкидають дробову частину, але спершу зводять число до 32-бітного знакового цілого: для чисел поза ±2³¹ результат хибний.

```js
const big = 3_000_000_000.7;
console.log(Math.trunc(big), big | 0, ~~big, Math.trunc(-7.9), -7.9 | 0);
```

```text
▶ 3000000000 -1294967296 -1294967296 -7 -7
```

## 4. Знак, модуль, мінімум і максимум

```js
console.log(Math.abs(-5), Math.abs(-0), Math.abs("-3"), Math.abs(null), Math.abs([-2]), Math.abs({}));
console.log(Math.sign(-3), Math.sign(0), Math.sign(-0), Math.sign("7"), Math.sign(NaN));
console.log(Math.max(1, 5, 3), Math.min(1, 5, 3), Math.max(), Math.min());
console.log(Math.max(1, NaN, 3), Math.max(1, undefined), Math.max(1, null), Math.max(-0, 0), Object.is(Math.min(0, -0), -0));
```

```text
▶ 5 0 3 0 2 NaN
▶ -1 0 -0 1 NaN
▶ 5 1 -Infinity Infinity
▶ NaN NaN 1 0 true
```

- `Math.max()` без аргументів — `-Infinity`: нейтральний елемент для максимуму (будь-яке число більше).
- Один `NaN` серед аргументів робить результат `NaN`; `undefined` → `NaN`, `null` → 0.
- `Math.max` вважає `+0` більшим за `-0`.

### Масиви: spread і reduce

```js
const arr = [3, 9, 1];
console.log(Math.max(...arr), Math.max.apply(null, arr), Math.max(arr), Math.max([7]), arr.reduce((a, b) => Math.max(a, b), -Infinity));
const huge = new Array(10_000).fill(1);
let r;
try {
  Math.max(...huge);
  r = "ok";
} catch (e) {
  r = e.name;
}
const huge2 = new Array(200_000).fill(1);
let r2;
try {
  Math.max(...huge2);
  r2 = "ok";
} catch (e) {
  r2 = e.name;
}
console.log(r, r2, huge2.reduce((a, b) => (b > a ? b : a), -Infinity));
```

```text
▶ 9 9 NaN 7 9
▶ ok RangeError 1
```

Spread передає кожен елемент як окремий аргумент; аргументи лягають на стек, і вже для сотень тисяч елементів виникає `RangeError: Maximum call stack size exceeded` (точна межа залежить від розміру стека). Для великих масивів — цикл або `reduce`.

## 5. Степені й корені

| Метод | Що обчислює |
|---|---|
| `Math.pow(x, y)`, `x ** y` | xʸ |
| `Math.sqrt(x)` | √x (для x < 0 — `NaN`) |
| `Math.cbrt(x)` | ∛x (працює і для від'ємних) |
| `Math.hypot(a, b, …)` | √(a² + b² + …) без переповнення |

```js
console.log(Math.pow(2, 10), 2 ** 10, 2 ** -1, 4 ** 0.5, 8 ** (1 / 3), Math.cbrt(8), Math.cbrt(-27), (-8) ** (1 / 3));
console.log(Math.sqrt(-1), Math.sqrt(-0), Math.pow(0, 0), NaN ** 0, Math.pow(1, Infinity), (-2) ** 0.5);
console.log(2 ** 3 ** 2, (2 ** 3) ** 2);
```

```text
▶ 1024 1024 0.5 2 2 2 -3 NaN
▶ NaN -0 1 1 NaN NaN
▶ 512 64
```

- `**` правоасоціативний: `2 ** 3 ** 2` = `2 ** 9` = 512.
- `-2 ** 2` — синтаксична помилка: унарний мінус перед `**` треба взяти в дужки.
- Дробовий степінь від'ємного числа — `NaN`; для кубічного кореня — `Math.cbrt`.
- `x ** 0` — завжди 1, навіть для `NaN`.

### hypot

```js
const big = 1e200;
console.log(Math.sqrt(big * big + big * big), Math.hypot(big, big), Math.hypot(3, 4), Math.hypot(1, 2, 2), Math.hypot(), Math.hypot(3, -4, NaN, Infinity));
```

```text
▶ Infinity 1.414213562373095e+200 5 3 0 Infinity
```

`Math.hypot` масштабує аргументи всередині, тому не переповнюється на великих числах і не втрачає точність на малих. Будь-яка нескінченність дає `Infinity`, навіть з `NaN`.

## 6. Експонента й логарифми

| Метод | Що обчислює |
|---|---|
| `Math.exp(x)` | eˣ |
| `Math.expm1(x)` | eˣ − 1, точно для малих x |
| `Math.log(x)` | ln x |
| `Math.log1p(x)` | ln(1 + x), точно для малих x |
| `Math.log2(x)`, `Math.log10(x)` | log₂ x, log₁₀ x |

```js
console.log(Math.log(Math.E), Math.log(1), Math.log(0), Math.log(-1), Math.log2(8), Math.log10(1000), Math.log10(1e-3));
const tiny = 1e-15;
console.log(Math.log(1 + tiny), Math.log1p(tiny), Math.exp(tiny) - 1, Math.expm1(tiny));
console.log(Math.log(100) / Math.log(10), Math.log(8) / Math.log(2), Math.log2(2 ** 30));
```

```text
▶ 1 0 -Infinity NaN 3 3 -3
▶ 1.110223024625156e-15 9.999999999999995e-16 1.1102230246251565e-15 1.0000000000000007e-15
▶ 2 3 30
```

Для малих x значення `1 + x` округлюється — і `Math.log(1 + x)` втрачає більшість значущих цифр. `log1p` і `expm1` обчислюють результат без проміжного `1 + x`. Застосування: складні відсотки на крихітних ставках, фінансові й статистичні формули.

Логарифм за довільною основою: `Math.log(x) / Math.log(b)`. Для основ 2 і 10 краще спеціальні методи: вони точніші на точних степенях.

### Кількість цифр і розрядність

```js
const digits = (n) => (n === 0 ? 1 : Math.floor(Math.log10(Math.abs(n))) + 1);
const bits = (n) => (n === 0 ? 1 : Math.floor(Math.log2(n)) + 1);
console.log([0, 7, 10, 999, 1000, -12345].map(digits), [1, 2, 255, 256, 1023].map(bits), String(999).length);
```

```text
▶ [ 1, 1, 2, 3, 4, 5 ] [ 1, 2, 8, 9, 10 ] 3
```

## 7. Тригонометрія

Усі тригонометричні функції працюють у **радіанах**: повний оберт — 2π. Перетворення: `rad = deg * Math.PI / 180`.

| Метод | Що обчислює | Область значень |
|---|---|---|
| `Math.sin`, `Math.cos`, `Math.tan` | синус, косинус, тангенс | |
| `Math.asin`, `Math.acos` | обернені | [−π/2, π/2], [0, π] |
| `Math.atan(x)` | арктангенс | (−π/2, π/2) |
| `Math.atan2(y, x)` | кут точки (x, y) | (−π, π] |

```js
const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
console.log(Math.sin(rad(30)), Math.cos(rad(60)), Math.sin(Math.PI), Math.cos(Math.PI / 2), Math.tan(rad(45)));
console.log(Math.sin(30), deg(Math.asin(1)), deg(Math.acos(-1)), Math.asin(2));
```

```text
▶ 0.49999999999999994 0.5000000000000001 1.2246467991473532e-16 6.123233995736766e-17 0.9999999999999999
▶ -0.9880316240928618 90 180 NaN
```

`Math.sin(Math.PI)` — не 0, а 1.22e-16: `Math.PI` — лише наближення π. Порівнюйте з допуском, а для «круглих» кутів можна заокруглити результат.

### atan2: кут із чвертю

`Math.atan(y / x)` не розрізняє протилежні точки: (1, 1) і (−1, −1) дають той самий кут, а `x = 0` — ділення на нуль. `Math.atan2(y, x)` враховує знаки обох координат:

```js
const deg = (r) => Math.round((r * 180) / Math.PI);
const pts = [[1, 1], [-1, 1], [-1, -1], [1, -1], [0, 1], [-1, 0]];
console.log(pts.map(([x, y]) => deg(Math.atan(y / x))), pts.map(([x, y]) => deg(Math.atan2(y, x))));
console.log(Math.atan2(0, -1) === Math.PI, Math.atan2(-0, -1) === -Math.PI);
```

```text
▶ [ 45, -45, 45, -45, 90, -0 ] [ 45, 135, -135, -45, 90, 180 ]
▶ true true
```

Порядок аргументів — `(y, x)`, як у дробі y/x. Кут від −π до π; щоб отримати 0…2π: `(a + 2π) % 2π`.

Застосування: напрямок від однієї точки до іншої (поворот спрайта до курсора), полярні координати `(r, θ) = (Math.hypot(x, y), Math.atan2(y, x))`.

## 8. Гіперболічні функції

`Math.sinh`, `Math.cosh`, `Math.tanh`, `Math.asinh`, `Math.acosh`, `Math.atanh`: sinh x = (eˣ − e⁻ˣ)/2, cosh x = (eˣ + e⁻ˣ)/2, tanh = sinh/cosh. Застосування: ланцюгова лінія (форма провислого троса), функція активації `tanh` у нейромережах, спеціальна теорія відносності.

```js
console.log(Math.sinh(0), Math.cosh(0), Math.tanh(1e3), Math.cosh(1) ** 2 - Math.sinh(1) ** 2, Math.acosh(0.5), Math.atanh(1));
```

```text
▶ 0 1 1 1.0000000000000002 NaN Infinity
```

## 9. Бітові й числові утиліти

| Метод | Що робить |
|---|---|
| `Math.clz32(x)` | кількість нулів зліва в 32-бітному представленні |
| `Math.imul(a, b)` | 32-бітне множення з переповненням, як у C |
| `Math.fround(x)` | найближче 32-бітне число з плаваючою комою |
| `Math.f16round(x)` | найближче 16-бітне (half precision), ES2025 |

```js
console.log(Math.clz32(1), Math.clz32(0), Math.clz32(-1), Math.clz32(0x80000000), 31 - Math.clz32(1000));
console.log(Math.imul(3, 4), Math.imul(0xffffffff, 5), 0xffffffff * 5, Math.imul(2 ** 31, 2), (2 ** 31 * 2) | 0);
console.log(Math.fround(0.1), Math.fround(5.5), Math.fround(16777217), Math.f16round(0.1), Math.f16round(65520));
```

```text
▶ 31 32 0 0 9
▶ 12 -5 21474836475 0 0
▶ 0.10000000149011612 5.5 16777216 0.0999755859375 Infinity
```

- `31 - Math.clz32(n)` — номер старшого одиничного біта, тобто ⌊log₂ n⌋ для цілих — без похибок логарифма.
- `Math.imul` потрібен для хеш-функцій і генераторів випадкових чисел: звичайне множення великих 32-бітних чисел перевищує 2⁵³ і втрачає молодші біти.
- `Math.fround` показує, що зберігається у `Float32Array`; `Math.f16round` — у `Float16Array` (максимум 65504, більше — `Infinity`).

Про біти докладно — у [07 Бітові операції.md](../../../../architecture/07%20Бітові%20операції.md).

## 10. Перетворення аргументів

Кожен метод перетворює аргументи через `ToNumber`: рядки розбираються, `true` → 1, `null` → 0, `undefined` → `NaN`, об'єкти — через `valueOf`/`toString`. `BigInt` не перетворюється: `TypeError`.

```js
console.log(Math.max("10", 9), Math.min("abc", 1), Math.abs(" -4 "), Math.round("2.5e1"), Math.floor(true), Math.sqrt([16]), Math.sqrt([1, 2]));
let r;
try {
  Math.abs(-5n);
} catch (e) {
  r = e.name;
}
console.log(r, Math.max(new Date(1000), 999), Math.round({ valueOf: () => 7.6 }));
```

```text
▶ 10 NaN 4 25 1 4 NaN
▶ TypeError 1000 8
```

## 11. Точність

Специфікація вимагає **точного** (правильно округленого) результату лише для `abs`, `sign`, `min`, `max`, округлень, `sqrt`, `fround`, `f16round`, `clz32`, `imul`. Для `sin`, `exp`, `log`, `pow` та інших — «наближення, залежне від реалізації»: результат може відрізнятися на останній біт між рушіями й навіть між версіями одного рушія. Тому:

- не порівнюйте результати трансцендентних функцій через `===` між платформами;
- для відтворюваних обчислень (симуляції, ігри з детермінізмом по мережі) використовують власні реалізації або цілочислову арифметику.

```js
console.log(Math.pow(10, -5) === 1e-5, 10 ** -5 === 1e-5, Math.sqrt(2) === Math.SQRT2, Math.exp(1) === Math.E);
```

```text
▶ true true true true
```

## 12. Шаблони

```js
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
const lerp = (a, b, t) => a + (b - a) * t;
const invLerp = (a, b, x) => (x - a) / (b - a);
const mapRange = (x, a, b, c, d) => lerp(c, d, invLerp(a, b, x));
const mod = (a, n) => ((a % n) + n) % n;
const roundToStep = (x, step) => Math.round(x / step) * step;
const isPowerOf2 = (n) => n > 0 && Number.isInteger(Math.log2(n));
console.log(clamp(15, 0, 10), clamp(-3, 0, 10), lerp(10, 20, 0.25), invLerp(10, 20, 12.5), mapRange(50, 0, 100, 32, 212));
console.log(-7 % 3, mod(-7, 3), mod(7, -3), roundToStep(17, 5), roundToStep(0.37, 0.25));
console.log([1, 2, 6, 1024, 0].map(isPowerOf2));
```

```text
▶ 10 0 12.5 0.25 122
▶ -1 2 -2 15 0.25
▶ [ true, true, false, true, false ]
```

- `%` у JavaScript — **остача**, знак якої збігається зі знаком діленого: `-7 % 3 === -1`. Математичний модуль (для індексів у колі, днів тижня) — `((a % n) + n) % n`.
- `clamp` спершу обмежує знизу, потім зверху; якщо `lo > hi`, результат — `hi`.

### Відстані й кути

```js
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const angleDeg = (a, b) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const rotate = ({ x, y }, deg) => {
  const t = (deg * Math.PI) / 180;
  return { x: x * Math.cos(t) - y * Math.sin(t), y: x * Math.sin(t) + y * Math.cos(t) };
};
const p = rotate({ x: 1, y: 0 }, 90);
console.log(dist({ x: 0, y: 0 }, { x: 3, y: 4 }), angleDeg({ x: 0, y: 0 }, { x: 0, y: -2 }), p, { x: Math.round(p.x * 1e9) / 1e9, y: p.y });
```

```text
▶ 5 -90 { x: 6.123233995736766e-17, y: 1 } { x: 0, y: 1 }
```

## Кілька способів зрозуміти

- **Математика на прямій.** `floor` — перейти на найближчу ціле ліворуч, `ceil` — праворуч, `trunc` — у бік нуля, `round` — до найближчого, а з половини — праворуч.
- **Нейтральні елементи.** `Math.max()` = −∞, `Math.min()` = +∞, як порожня сума = 0 і порожній добуток = 1: так згортка `reduce` з порожнього масиву лишається коректною.
- **Обчислювальні обгортки.** `log1p`, `expm1`, `hypot` існують не для зручності, а для точності: вони уникають проміжних значень, які в числах з плаваючою комою втрачають цифри або переповнюються.
- **Кола і радіани.** Тригонометрія мислить обертами: π — пів оберту. `atan2` — відповідь на питання «у якому напрямку точка», а не «який тангенс».

## Типові помилки

| Помилка | Правильно |
|---|---|
| `Math.round(-2.5)` дорівнює −3 | дорівнює −2; половина округлюється до +∞ |
| `Math.sin(30)` — синус 30° | аргумент у радіанах: `Math.sin(30 * Math.PI / 180)` |
| `Math.max(arr)` | `Math.max(...arr)` або `reduce` для великих масивів |
| `Math.max(...millionItems)` | цикл або `reduce` — spread переповнює стек |
| `x \| 0` для великих чисел | `Math.trunc(x)` |
| `-7 % 3 === 2` | `-1`; модуль — `((a % n) + n) % n` |
| `Math.atan(y / x)` для кута точки | `Math.atan2(y, x)` |
| `Math.sin(Math.PI) === 0` | порівняння з допуском |
| `Math.sqrt(-8) ** 3` або `(-8) ** (1/3)` для кубічного кореня | `Math.cbrt(-8)` |
| `Math.log(1 + x)` для малих x | `Math.log1p(x)` |

## Шпаргалка

```js
Math.round(x); Math.floor(x); Math.ceil(x); Math.trunc(x);
Math.max(...arr); arr.reduce((a, b) => Math.max(a, b), -Infinity);
Math.abs(x); Math.sign(x); Math.hypot(dx, dy);
x ** y; Math.sqrt(x); Math.cbrt(x);
Math.log(x) / Math.log(base); Math.log2(x); Math.log10(x); Math.log1p(x); Math.expm1(x);
Math.sin(deg * Math.PI / 180); Math.atan2(y, x);
Math.clz32(x); Math.imul(a, b); Math.fround(x);
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
const mod = (a, n) => ((a % n) + n) % n;
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
console.log(Math.round(4.5), Math.round(-4.5), Math.round(4.49), Math.round(-4.51));
```

**2.** Що виведе код?

```js
console.log(Math.floor(-1.1), Math.ceil(-1.9), Math.trunc(-1.9), Math.round(-1.5));
```

**3.** Що виведе код?

```js
console.log(Math.max(4, -2, 9), Math.min(4, -2, 9), Math.max(), Math.min());
```

**4.** Що виведе код?

```js
console.log(Math.abs(-7.5), Math.sign(-7.5), Math.sign(0), Math.abs(-0));
```

**5.** Що виведе код?

```js
console.log(Math.sqrt(81), Math.cbrt(-64), 2 ** 5, Math.pow(9, 0.5), 10 ** -2);
```

**6.** Що виведе код?

```js
console.log(Math.hypot(6, 8), Math.hypot(1, 1) === Math.SQRT2);
```

**7.** Що виведе код?

```js
console.log(Math.log2(1024), Math.log10(0.01), Math.log(1), Math.exp(0));
```

**8.** Що виведе код?

```js
console.log(Math.round((Math.sin(Math.PI / 6)) * 1000) / 1000, Math.cos(0), Math.round(Math.tan(Math.PI / 4) * 1e10) / 1e10);
```

**9.** Що виведе код?

```js
const arr = [5, 1, 8];
console.log(Math.max(...arr), Math.max(arr), Math.min.apply(null, arr));
```

**10.** Що виведе код?

```js
console.log(-7 % 3, 7 % -3, ((-7 % 3) + 3) % 3);
```

**11.** Що виведе код?

```js
console.log(Math.PI.toFixed(4), Math.E.toFixed(3), Math.SQRT2.toFixed(5));
```

**12.** Що виведе код?

```js
console.log(Math.max(2, "11"), Math.min("x", 3), Math.abs(null), Math.round(undefined));
```

**13.** Що виведе код?

```js
console.log(2 ** 3 ** 2, (2 ** 3) ** 2, 2 ** -2);
```

### Рівень 2. Деталі й поведінка

**14.** Що виведе код?

```js
console.log(Object.is(Math.round(-0.2), -0), Object.is(Math.ceil(-0.7), -0), Object.is(Math.floor(-0.2), -0), Math.floor(-0.2));
```

**15.** Що виведе код?

```js
console.log(Math.max(1, NaN), Math.max(1, null), Math.max(1, undefined), Math.max(1, "2", [3]));
```

**16.** Що виведе код?

```js
console.log(Object.is(Math.max(-0, 0), 0), Object.is(Math.min(-0, 0), -0), Math.max(-0, 0) === Math.min(-0, 0));
```

**17.** Що виведе код?

```js
console.log(Math.sqrt(-4), Math.cbrt(-8), (-8) ** (1 / 3), Math.pow(-8, 1 / 3));
```

**18.** Що виведе код?

```js
console.log(Math.pow(0, 0), NaN ** 0, 0 ** -1, (-0) ** -1, Infinity ** 0);
```

**19.** Що виведе код?

```js
console.log(Math.log(0), Math.log(-1), Math.log10(-0), Math.log2(Infinity));
```

**20.** Що виведе код?

```js
console.log(Math.trunc(4_000_000_000.5), 4_000_000_000.5 | 0, ~~-2.7, Math.trunc(-2.7));
```

**21.** Що виведе код?

```js
const deg = (r) => Math.round((r * 180) / Math.PI);
console.log(deg(Math.atan2(1, -1)), deg(Math.atan2(-1, -1)), deg(Math.atan(-1 / -1)), deg(Math.atan2(0, -1)));
```

**22.** Що виведе код?

```js
console.log(Math.asin(1.5), Math.acos(1), Math.round((Math.acos(0) * 180) / Math.PI));
```

**23.** Що виведе код?

```js
console.log(Math.clz32(1), Math.clz32(255), Math.clz32(256), 31 - Math.clz32(4096));
```

**24.** Що виведе код?

```js
console.log(Math.imul(65536, 65536), 65536 * 65536, Math.imul(-1, 8), Math.imul(3.9, 2.9));
```

**25.** Що виведе код?

```js
console.log(Math.fround(0.5), Math.fround(0.1) === 0.1, Math.fround(2 ** 24 + 1), Math.f16round(1.0001));
```

**26.** Що виведе код?

```js
console.log(Math.hypot(), Math.hypot(-5), Math.hypot(3, 4, 12), Math.hypot(NaN, Infinity));
```

### Рівень 3. Нюанси та пастки

**27.** Що виведе код?

```js
console.log(Math.sin(Math.PI) === 0, Math.abs(Math.sin(Math.PI)) < 1e-15, Math.cos(Math.PI / 2) === 0);
```

**28.** Що виведе код?

```js
const tiny = 1e-17;
console.log(Math.log(1 + tiny), Math.log1p(tiny), Math.exp(tiny) - 1, Math.expm1(tiny));
```

**29.** Що виведе код?

```js
const huge = 1e300;
console.log(huge * huge, Math.sqrt(huge * huge), Math.hypot(huge, huge) > huge);
```

**30.** Що виведе код?

```js
let r;
try {
  Math.max(...new Array(5_000_000).fill(0));
  r = "ok";
} catch (e) {
  r = e.name;
}
console.log(r);
```

**31.** Що виведе код?

```js
let r;
try {
  Math.round(2n);
} catch (e) {
  r = e.name;
}
console.log(r, Math.round(Number(2n)));
```

**32.** Що виведе код?

```js
console.log(Math.max(new Date(0), new Date(5)), Math.min([], [1]), Math.max({}, 1));
```

**33.** Що виведе код?

```js
const d = Object.getOwnPropertyDescriptor(Math, "E");
let r;
try {
  Math.E = 3;
} catch (e) {
  r = e.name;
}
console.log(d.writable, r, Math.E === 2.718281828459045);
```

**34.** Що виведе код?

```js
console.log(Math.round(0.49999999999999994), Math.round(0.5), Math.round(1.5), Math.round(2.5));
```

**35.** Що виведе код?

```js
console.log(Math.round(1.005 * 100) / 100, 1.005 * 100);
```

**36.** Що виведе код?

```js
console.log(Math.floor(Math.log10(1000)), Math.floor(Math.log10(999.9999999999999)), Math.log10(1e15) === 15);
```

**37.** Що виведе код?

```js
console.log(Math.cosh(0), Math.sinh(-0), Object.is(Math.sinh(-0), -0), Math.tanh(Infinity), Math.atanh(1));
```

**38.** Що виведе код?

```js
const names = Object.getOwnPropertyNames(Math);
console.log(names.includes("random"), names.includes("toString"), Object.keys(Math).length, String(Math));
```

### Рівень 4. Практика

**39.** Напишіть `clamp(x, lo, hi)` і перевірте на 5, −5, 50 для меж 0 і 10, а також на `NaN`.

**40.** Напишіть `roundHalfAwayFromZero(x)` і порівняйте з `Math.round` на 0.5, −0.5, 1.5, −1.5, 2.5.

**41.** Напишіть `mod(a, n)` з результатом у `[0, n)` і використайте його, щоб отримати день тижня через −10 днів від середи (3) при нумерації 0–6.

**42.** Напишіть `mapRange(x, inMin, inMax, outMin, outMax)` і переведіть 0, 37, 100 °C у °F.

**43.** Напишіть `maxOf(arr)` без spread, що працює для масиву з 3 мільйонів елементів і повертає `-Infinity` для порожнього.

**44.** Напишіть `angleBetween(p, q)` — кут у градусах від точки `p` до `q` у діапазоні [0, 360). Перевірте для напрямків на схід, північ (вгору, y зростає), захід і південь.

**45.** Напишіть `digitCount(n)` для цілих (включно з 0 і від'ємними) через `Math.log10` і перевірте на 0, 9, 10, 99999, 100000, −512.

**46.** Напишіть `highestBit(n)` для 32-бітних додатних цілих через `Math.clz32` і порівняйте з `Math.floor(Math.log2(n))` для 1, 2, 3, 1024, 2³¹ − 1.

**47.** Що виведе код?

```js
const rotate = ({ x, y }, deg) => {
  const t = (deg * Math.PI) / 180;
  return { x: x * Math.cos(t) - y * Math.sin(t), y: x * Math.sin(t) + y * Math.cos(t) };
};
const r = rotate({ x: 2, y: 0 }, 180);
console.log(r.x, Math.abs(r.y) < 1e-12, Math.round(r.y));
```

**48.** Напишіть `compound(principal, ratePerDay, days)` для складних відсотків через `Math.expm1` і `Math.log1p` (приріст = P·(e^(n·ln(1+r)) − 1)) і порівняйте з наївним `P * ((1 + r) ** n - 1)` для P = 1e9, r = 1e-12, n = 365.

**49.** Чому `Math.round(-2.5)` дорівнює `-2`, а не `-3`, і як отримати шкільне округлення?

**50.** Чому для великого масиву `Math.max(...arr)` може кинути `RangeError`, а `reduce` — ні?

### Відповіді

1. `▶ 5 -4 4 -5`

2. `▶ -2 -1 -1 -1`

3. `▶ 9 -2 -Infinity Infinity`

4. `▶ 7.5 -1 0 0`

5. `▶ 9 -4 32 3 0.01`

6. `▶ 10 true`

7. `▶ 10 -2 0 1`

8. `▶ 0.5 1 1`

9. `▶ 8 NaN 1`

10. `▶ -1 1 2`

11. `▶ 3.1416 2.718 1.41421`

12. `▶ 11 NaN 0 NaN`

13. `▶ 512 64 0.25`

14. `▶ true true false -1`

15. `▶ NaN 1 NaN 3`

16. `▶ true true true`

17. `▶ NaN -2 NaN NaN`

18. `▶ 1 1 Infinity -Infinity 1`

19. `▶ -Infinity NaN -Infinity Infinity`

20. `▶ 4000000000 -294967296 -2 -2`

21. `▶ 135 -135 45 180`

22. `▶ NaN 0 90`

23. `▶ 31 24 23 12`

24. `▶ 0 4294967296 -8 6`

25. `▶ 0.5 false 16777216 1`

26. `▶ 0 5 13 Infinity`

27. `▶ false true false`

28. `▶ 0 1e-17 0 1e-17`

29. `▶ Infinity Infinity true`

30. `▶ RangeError`

31. `▶ TypeError 2`

32. `▶ 5 0 NaN`

33. `▶ false TypeError true`

34. `▶ 0 1 2 3`

35. `▶ 1 100.49999999999999`

36. `▶ 3 3 true`

37. `▶ 1 -0 true 1 Infinity`

38. `▶ true false 0 [object Math]`

39. Один з розв'язків:

   ```js
   const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
   console.log([5, -5, 50, NaN].map((x) => clamp(x, 0, 10)));
   ```

   Перевірка:

   ```text
   ▶ [ 5, 0, 10, NaN ]
   ```

40. Один з розв'язків:

   ```js
   const roundHalfAwayFromZero = (x) => Math.sign(x) * Math.round(Math.abs(x));
   const xs = [0.5, -0.5, 1.5, -1.5, 2.5];
   console.log(xs.map(Math.round), xs.map(roundHalfAwayFromZero));
   ```

   Перевірка:

   ```text
   ▶ [ 1, -0, 2, -1, 3 ] [ 1, -1, 2, -2, 3 ]
   ```

41. Один з розв'язків:

   ```js
   const mod = (a, n) => ((a % n) + n) % n;
   console.log(mod(-10, 7), mod(3 - 10, 7), mod(17, 7), mod(-14, 7));
   ```

   Перевірка:

   ```text
   ▶ 4 0 3 0
   ```

42. Один з розв'язків:

   ```js
   const mapRange = (x, a, b, c, d) => c + ((x - a) * (d - c)) / (b - a);
   console.log([0, 37, 100].map((c) => mapRange(c, 0, 100, 32, 212)));
   ```

   Перевірка:

   ```text
   ▶ [ 32, 98.6, 212 ]
   ```

43. Один з розв'язків:

   ```js
   const maxOf = (arr) => {
     let m = -Infinity;
     for (let i = 0; i < arr.length; i++) if (arr[i] > m) m = arr[i];
     return m;
   };
   const big = Array.from({ length: 3_000_000 }, (_, i) => (i * 7919) % 1_000_003);
   console.log(maxOf(big), maxOf([]), maxOf([-5, -2]));
   ```

   Перевірка:

   ```text
   ▶ 1000002 -Infinity -2
   ```

44. Один з розв'язків:

   ```js
   const angleBetween = (p, q) => {
     const a = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
     return (a + 360) % 360;
   };
   const o = { x: 0, y: 0 };
   console.log([{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }].map((q) => angleBetween(o, q)));
   ```

   Перевірка:

   ```text
   ▶ [ 0, 90, 180, 270 ]
   ```

45. Один з розв'язків:

   ```js
   const digitCount = (n) => (n === 0 ? 1 : Math.floor(Math.log10(Math.abs(n))) + 1);
   console.log([0, 9, 10, 99999, 100000, -512].map(digitCount));
   ```

   Перевірка:

   ```text
   ▶ [ 1, 1, 2, 5, 6, 3 ]
   ```

46. Один з розв'язків:

   ```js
   const highestBit = (n) => 31 - Math.clz32(n);
   const ns = [1, 2, 3, 1024, 2 ** 31 - 1];
   console.log(ns.map(highestBit), ns.map((n) => Math.floor(Math.log2(n))));
   ```

   Перевірка:

   ```text
   ▶ [ 0, 1, 1, 10, 30 ] [ 0, 1, 1, 10, 30 ]
   ```

47. `▶ -2 true 0`

48. Один з розв'язків:

   ```js
   const compound = (p, r, n) => p * Math.expm1(n * Math.log1p(r));
   const naive = (p, r, n) => p * ((1 + r) ** n - 1);
   console.log(compound(1e9, 1e-12, 365), naive(1e9, 1e-12, 365));
   ```

   Перевірка:

   ```text
   ▶ 0.36500000006642996 0.36503244871255447
   ```

49. Специфікація визначає `Math.round` як округлення до найближчого цілого, а при рівній відстані — до більшого, тобто в бік +∞; для −2.5 більше ціле — −2. Шкільне округлення половини від нуля: `Math.sign(x) * Math.round(Math.abs(x))`.

50. Spread передає кожен елемент як окремий аргумент виклику, а аргументи займають місце на стеку; для мільйонів елементів стек переповнюється. `reduce` або цикл обробляють елементи по одному і не потребують місця під усі аргументи.
