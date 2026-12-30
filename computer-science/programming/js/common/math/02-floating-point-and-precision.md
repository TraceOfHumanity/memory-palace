# Числа з плаваючою комою і точність

Усі числа типу `number` у JavaScript — 64-бітні числа з плаваючою комою стандарту IEEE 754 (binary64, «double»). Це пояснює все дивне: `0.1 + 0.2 !== 0.3`, `9007199254740993` перетворюється на `9007199254740992`, `(1.005).toFixed(2)` дає `"1.00"`, існують `-0`, `Infinity` і `NaN`, який не дорівнює сам собі. Ця нотатка розбирає будову числа до бітів, межі точності, спеціальні значення, порівняння з допуском, правильне округлення до знаків після коми, гроші, накопичення похибки при сумуванні і `BigInt` для точних цілих. Функції об'єкта `Math` — у [01-math-object.md](01-math-object.md).

Пов'язані нотатки: [Intl](../intl.md), [JSON](../json.md), [01-math-object.md](01-math-object.md), [03-random-numbers.md](03-random-numbers.md), [type-coercion.md](../type-coercion.md), [06 Представлення чисел.md](../../../../architecture/06%20Представлення%20чисел.md).

## 1. Будова числа: знак, порядок, мантиса

Число зберігається як `(−1)^знак × 1.мантиса × 2^(порядок − 1023)`:

| Поле | Біти | Що задає |
|---|---|---|
| знак | 1 | 0 — додатне, 1 — від'ємне |
| порядок (exponent) | 11 | степінь двійки зі зсувом 1023 |
| мантиса (fraction) | 52 | дробові двійкові цифри після прихованої одиниці |

Це двійковий **науковий запис**: як 6.02 × 10²³, тільки з основою 2. Мантиса з прихованою одиницею дає 53 значущі біти — близько 15–17 десяткових цифр.

```js
const bits = (x) => {
  const v = new DataView(new ArrayBuffer(8));
  v.setFloat64(0, x);
  const b = v.getBigUint64(0).toString(2).padStart(64, "0");
  return `${b[0]} ${b.slice(1, 12)} ${b.slice(12)}`;
};
for (const x of [1, 2, 0.5, -1, 0.1, 3]) console.log(String(x).padEnd(4), bits(x));
```

```text
▶ 1    0 01111111111 0000000000000000000000000000000000000000000000000000
▶ 2    0 10000000000 0000000000000000000000000000000000000000000000000000
▶ 0.5  0 01111111110 0000000000000000000000000000000000000000000000000000
▶ -1   1 01111111111 0000000000000000000000000000000000000000000000000000
▶ 0.1  0 01111111011 1001100110011001100110011001100110011001100110011010
▶ 3    0 10000000000 1000000000000000000000000000000000000000000000000000
```

- `1` = 1.0 × 2⁰: порядок 1023 = `01111111111`, мантиса нулі.
- `2` = 1.0 × 2¹: порядок на одиницю більший.
- `3` = 1.1₂ × 2¹: мантиса починається з `1`.
- `0.1` — нескінченний двійковий дріб `0.000110011001100…`, обрізаний до 52 біт.

## 2. Чому 0.1 + 0.2 ≠ 0.3

Як 1/3 = 0.333… не записується скінченним десятковим дробом, так 1/10 не записується скінченним **двійковим**: у двійковій системі скінченні лише дроби зі знаменником-степенем двійки (½, ¼, ⅜). Тому `0.1` в пам'яті — найближче доступне число, трохи більше за 0,1.

```js
console.log(0.1 + 0.2, 0.1 + 0.2 === 0.3, 0.3 - 0.1, 0.1 * 3, 0.5 + 0.25 === 0.75);
console.log((0.1).toPrecision(21), (0.2).toPrecision(21), (0.3).toPrecision(21), (0.1 + 0.2).toPrecision(21));
console.log((0.1).toFixed(55));
```

```text
▶ 0.30000000000000004 false 0.19999999999999998 0.30000000000000004 true
▶ 0.100000000000000005551 0.200000000000000011102 0.299999999999999988898 0.300000000000000044409
▶ 0.1000000000000000055511151231257827021181583404541015625
```

`0.1 + 0.2` округлюється до сусіднього з `0.3` числа. А `0.5 + 0.25` точне: обидва — двійкові дроби.

### Чому `0.1` друкується як «0.1»

`String(x)` друкує **найкоротший** десятковий запис, що при зворотному розборі дає те саме число. Для числа, яким зберігається `0.1`, найкоротший такий запис — `"0.1"`. Для суми `0.1 + 0.2` найкоротший — `"0.30000000000000004"`, бо `"0.3"` розбирається в інше число.

```js
console.log(String(0.1), Number("0.1") === 0.1, String(0.1 + 0.2), Number("0.3") === 0.1 + 0.2, 0.1 + 0.2 === 0.30000000000000004);
```

```text
▶ 0.1 true 0.30000000000000004 false true
```

## 3. Межі: безпечні цілі, ULP, найбільше і найменше

| Константа | Значення | Що це |
|---|---|---|
| `Number.MAX_SAFE_INTEGER` | 2⁵³ − 1 = 9007199254740991 | найбільше ціле, до якого всі цілі представлені точно |
| `Number.MIN_SAFE_INTEGER` | −(2⁵³ − 1) | |
| `Number.EPSILON` | 2⁻⁵² ≈ 2.22e-16 | відстань від 1 до наступного числа |
| `Number.MAX_VALUE` | ≈ 1.7976931348623157e308 | найбільше скінченне |
| `Number.MIN_VALUE` | 5e-324 | найменше додатне (субнормальне) |

```js
const M = Number.MAX_SAFE_INTEGER;
console.log(M + 1, M + 2, M + 1 === M + 2, Number.isSafeInteger(M), Number.isSafeInteger(M + 1));
console.log(9007199254740993, 2 ** 53 + 1 === 2 ** 53, 2 ** 53 + 2);
console.log(1 + Number.EPSILON === 1, 1 + Number.EPSILON / 2 === 1, Number.MAX_VALUE * 2, Number.MIN_VALUE / 2);
```

```text
▶ 9007199254740992 9007199254740992 true true false
▶ 9007199254740992 true 9007199254740994
▶ false true Infinity 0
```

### Відстань між сусідніми числами (ULP)

Числа розташовані нерівномірно: біля 1 крок — 2⁻⁵², біля 2⁵³ — вже 2, біля 10¹⁶ — 2. Чим більше число, тим грубша сітка.

```js
const ulp = (x) => {
  const v = new DataView(new ArrayBuffer(8));
  v.setFloat64(0, x);
  v.setBigUint64(0, v.getBigUint64(0) + 1n);
  return v.getFloat64(0) - x;
};
console.log(ulp(1) === Number.EPSILON, ulp(1000), ulp(2 ** 53), ulp(1e16), ulp(1e300) > 1e280);
console.log(1e16 + 1 === 1e16, 1e16 + 2, 0.1 + 1e16 - 1e16);
```

```text
▶ true 1.1368683772161603e-13 2 2 true
▶ true 10000000000000002 0
```

Додавання маленького числа до великого може повністю його «загубити»: `1e16 + 1 === 1e16`.

**Цілі з бази даних і API.** Ідентифікатори 64-бітних цілих (`id` у Twitter/X, Snowflake, `BIGINT` у PostgreSQL) перевищують 2⁵³ і псуються при `JSON.parse`. Їх передають рядками або розбирають у `BigInt`.

```js
const json = '{"id": 1234567890123456789}';
console.log(JSON.parse(json).id, JSON.parse(json, (k, v, ctx) => (k === "id" ? BigInt(ctx.source) : v)).id);
```

```text
▶ 1234567890123456800 1234567890123456789n
```

Третій аргумент reviver `context.source` (ES2025) дає вихідний текст числа без втрат.

## 4. Спеціальні значення

### Infinity

```js
console.log(1 / 0, -1 / 0, Number.MAX_VALUE * 1.01, Infinity - Infinity, Infinity * 0, Infinity / Infinity, Number.isFinite(Infinity), isFinite("12"), Number.isFinite("12"));
```

```text
▶ Infinity -Infinity Infinity NaN NaN NaN false true false
```

### NaN

`NaN` (not a number) — результат невизначеної операції: `0 / 0`, `Math.sqrt(-1)`, `Number("abc")`. Він **не дорівнює нічому, навіть собі**: так визначено в IEEE 754.

```js
const n = NaN;
console.log(n === n, n !== n, [n].includes(n), [n].indexOf(n), Object.is(n, NaN), new Set([n, NaN]).size);
console.log(isNaN("abc"), Number.isNaN("abc"), isNaN(undefined), Number.isNaN(undefined), typeof NaN);
```

```text
▶ false true true -1 true 1
▶ true false true false number
```

| Перевірка | Що робить |
|---|---|
| `Number.isNaN(x)` | `true` лише для значення `NaN` |
| `isNaN(x)` | спершу `Number(x)`: `isNaN("abc") === true` |
| `x !== x` | `true` лише для `NaN` |
| `Object.is(x, NaN)` | так само |
| `includes`, `Set`, `Map` | знаходять `NaN` (алгоритм SameValueZero) |
| `indexOf`, `===` | не знаходять |

### Мінус нуль

IEEE 754 має два нулі: `+0` і `-0` (знаковий біт). Вони рівні за `===`, але відрізняються в діленні, `Object.is` і `Math.atan2`. `-0` виникає при округленні малих від'ємних, множенні `0 * -1`, діленні `-1 / Infinity`.

```js
const z = -0;
console.log(z === 0, Object.is(z, 0), 1 / z, String(z), JSON.stringify(z), z.toFixed(1), `${z}`, [z].includes(0));
console.log(Object.is(0 * -5, -0), Object.is(Math.round(-0.3), -0), Object.is(-0 + 0, 0), Object.is(-0 - 0, -0));
const isNegZero = (x) => x === 0 && 1 / x === -Infinity;
console.log(isNegZero(-0), isNegZero(0), Math.sign(-0), new Intl.NumberFormat("en").format(-0));
```

```text
▶ true false -Infinity 0 0 0.0 0 true
▶ true true true true
▶ true false -0 -0
```

`String(-0)` — `"0"`, тож у виводі мінус нуль непомітний, але `1 / x` дасть `-Infinity`. Він важливий, коли знак несе зміст: напрямок руху, що зменшився до нуля, графіки з `atan2`.

## 5. Порівняння з допуском

Числа після обчислень порівнюють не через `===`, а «майже рівні»: різниця менша за допуск. Абсолютний допуск підходить для чисел біля 1, відносний — для великих і малих.

```js
const nearlyEqual = (a, b, rel = 1e-9, abs = 1e-12) => Math.abs(a - b) <= Math.max(abs, rel * Math.max(Math.abs(a), Math.abs(b)));
console.log(0.1 + 0.2 === 0.3, nearlyEqual(0.1 + 0.2, 0.3), Math.abs(0.1 + 0.2 - 0.3) < Number.EPSILON);
console.log((0.1 + 0.2) * 1e6, Math.abs((0.1 + 0.2) * 1e6 - 300000) < Number.EPSILON, nearlyEqual((0.1 + 0.2) * 1e6, 300000), nearlyEqual(1e-20, 2e-20), nearlyEqual(1e-20, 2e-20, 1e-9, 0));
```

```text
▶ false true true
▶ 300000.00000000006 false true true false
```

`Number.EPSILON` — відстань від 1 до наступного числа, а не універсальний допуск: для 300 000 похибка набагато більша за EPSILON, і перевірка `< Number.EPSILON` хибно каже «не рівні». Абсолютний допуск `1e-12` зробив рівними числа `1e-20` і `2e-20`, які відрізняються вдвічі. Допуски обирають під задачу.

## 6. Округлення до знаків після коми

### toFixed і toPrecision

`toFixed(n)` повертає **рядок** з n знаками після коми, округлюючи **справжнє збережене значення**:

```js
console.log((1.005).toFixed(2), (1.005).toPrecision(20), (2.345).toFixed(2), (2.5).toFixed(0), (1.45).toFixed(1), (8.575).toFixed(2));
console.log((1234.5678).toFixed(1), (0.000001234).toFixed(8), (1e21).toFixed(2), (123.456).toPrecision(4), (0.00012345).toPrecision(2));
```

```text
▶ 1.00 1.0049999999999998934 2.35 3 1.4 8.57
▶ 1234.6 0.00000123 1e+21 123.5 0.00012
```

`1.005` в пам'яті — `1.00499999999999989…`, тому округлюється до `1.00`. Це не помилка `toFixed`, а наслідок двійкового представлення. `(2.5).toFixed(0)` — `"3"`: на відміну від `Math.round`, `toFixed` округлює половину від нуля.

### Math.round(x * 100) / 100

```js
console.log(Math.round(1.005 * 100) / 100, 1.005 * 100, Math.round(1.255 * 100) / 100, Math.round(-1.005 * 100) / 100);
```

```text
▶ 1 100.49999999999999 1.25 -1
```

Множення теж округлюється: `1.005 * 100 = 100.49999999999999`.

### Округлення через десятковий рядок

Зсув коми в **рядку** експоненти не вносить двійкової похибки: `"1.005e2"` — точно 100.5.

```js
const roundTo = (x, digits) => Number(Math.round(Number(`${x}e${digits}`)) + `e${-digits}`);
console.log(roundTo(1.005, 2), roundTo(2.345, 2), roundTo(8.575, 2), roundTo(1234.5678, -2), roundTo(1.255, 2), roundTo(-1.005, 2));
```

```text
▶ 1.01 2.35 8.58 1200 1.26 -1
```

Функція працює з **записом** числа (`String(1.005) === "1.005"`), тобто округлює так, як очікує людина, що бачить «1.005». Для `-1.005` результат `-1` через правило `Math.round` (половина до +∞).

### Intl.NumberFormat

Для відображення найкраще `Intl.NumberFormat`: він теж працює з десятковим записом і має режими округлення.

```js
const f = (opts, x) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, ...opts }).format(x);
console.log(f({}, 1.005), f({}, 2.345), f({ roundingMode: "halfEven" }, 2.345), f({ roundingMode: "floor" }, -1.001), f({ roundingMode: "trunc" }, 1.999));
console.log(new Intl.NumberFormat("uk-UA", { style: "currency", currency: "UAH" }).format(1234.5), new Intl.NumberFormat("en-US", { notation: "compact" }).format(1_234_567));
console.log(new Intl.NumberFormat("en", { maximumSignificantDigits: 3 }).format(123456), new Intl.NumberFormat("de-DE").format(1234567.891));
```

```text
▶ 1.01 2.35 2.34 -1.01 1.99
▶ 1 234,50 ₴ 1.2M
▶ 123,000 1.234.567,891
```

## 7. Гроші

Гроші не рахують у дробових числах: похибки накопичуються, а `0.1 + 0.2` у бухгалтерії неприпустимо.

| Підхід | Як |
|---|---|
| цілі мінімальні одиниці | копійки/центи в `number` (до 2⁵³ — 90 трильйонів гривень) |
| `BigInt` | для більших сум або точних відсотків |
| десяткові бібліотеки | `decimal.js`, `big.js`, `dinero.js` |
| база даних | `NUMERIC`/`DECIMAL`, передавати рядком |

```js
const prices = [0.1, 0.2, 0.3];
console.log(prices.reduce((a, b) => a + b, 0), [10, 20, 30].reduce((a, b) => a + b, 0) / 100);
const toCents = (s) => {
  const [int, frac = ""] = s.split(".");
  return Number(int) * 100 + Math.sign(Number(int) || 1) * Number(frac.padEnd(2, "0").slice(0, 2));
};
console.log(toCents("19.99"), toCents("0.5"), toCents("100"), 19.99 * 100, Math.round(19.99 * 100));
const split = (cents, parts) => {
  const base = Math.floor(cents / parts);
  return Array.from({ length: parts }, (_, i) => base + (i < cents % parts ? 1 : 0));
};
console.log(split(1000, 3), split(1000, 3).reduce((a, b) => a + b));
```

```text
▶ 0.6000000000000001 0.6
▶ 1999 50 10000 1998.9999999999998 1999
▶ [ 334, 333, 333 ] 1000
```

Ділення суми на частини: залишок розподіляють по копійці, щоб сума частин дорівнювала цілому.

## 8. Накопичення похибки

Кожна операція округлює результат. Похибки окремих операцій малі, але в довгих обчисленнях накопичуються. Додавання **не асоціативне**: порядок змінює результат.

```js
console.log((0.1 + 0.2) + 0.3, 0.1 + (0.2 + 0.3), (1e16 + 1) + 1, 1e16 + (1 + 1));
let s = 0;
for (let i = 0; i < 10; i++) s += 0.1;
console.log(s, s === 1);
let t = 0;
for (let i = 0; i < 1e6; i++) t += 0.1;
console.log(t, t - 100000);
```

```text
▶ 0.6000000000000001 0.6 10000000000000000 10000000000000002
▶ 0.9999999999999999 false
▶ 100000.00000133288 0.0000013328826753422618
```

### Компенсоване сумування Кехена

Алгоритм Кехена (Kahan) зберігає втрачені молодші біти в окремій змінній і додає їх на наступному кроці:

```js
const kahanSum = (xs) => {
  let sum = 0;
  let c = 0;
  for (const x of xs) {
    const y = x - c;
    const t = sum + y;
    c = t - sum - y;
    sum = t;
  }
  return sum;
};
const xs = new Array(1e6).fill(0.1);
console.log(xs.reduce((a, b) => a + b, 0), kahanSum(xs), kahanSum([1e16, 1, 1, 1, 1]), [1e16, 1, 1, 1, 1].reduce((a, b) => a + b));
```

```text
▶ 100000.00000133288 100000 10000000000000004 10000000000000000
```

Вбудований варіант — `Math.sumPrecise(iterable)` (ES2026): округлює лише кінцевий результат. У Chrome метод уже є, у Node.js 24 ще немає; запасний варіант — у [04-applied-math.md](04-applied-math.md), розділ 12.

## 9. Розбір і запис чисел

```js
console.log(Number("12px"), parseFloat("12.5px"), parseInt("12.5px"), Number(""), Number(" 42 "), Number("1e3"), Number("0x1f"), Number("1_000"));
console.log(1_000_000, 0xff, 0b1010, 0o17, 1e-7, 1e21, 123456789012345678901234, (255).toString(16), (255).toString(2), (0.5).toString(2), (0.1).toString(3));
console.log(parseInt("0x1f"), parseInt("1f", 16), parseInt("08"), parseInt("1e3"), parseFloat("1e3"), parseInt(0.0000005), parseInt("Infinity"), parseFloat("Infinity"));
```

```text
▶ NaN 12.5 12 0 42 1000 31 NaN
▶ 1000000 255 10 15 1e-7 1e+21 1.2345678901234569e+23 ff 11111111 0.1 0.0022002200220022002200220022002201
▶ 31 31 8 1 1000 5 NaN Infinity
```

- `Number("")` і `Number(" ")` — `0`, а не `NaN`.
- Числа від 10²¹ і менші за 10⁻⁶ друкуються в експоненційному записі.
- `parseInt(0.0000005)` — `5`: число спершу стає рядком `"5e-7"`, а `parseInt` читає цифри до `e`.
- Роздільники `_` працюють лише в літералах коду, не в `Number("1_000")`.

## 10. BigInt: точні цілі будь-якої довжини

`BigInt` — окремий примітивний тип для цілих довільної довжини: суфікс `n` або `BigInt(x)`.

```js
console.log(2n ** 64n, 9007199254740993n, typeof 1n, 7n / 2n, -7n / 2n, -7n % 2n, 10n ** 30n);
let r;
try {
  1n + 1;
} catch (e) {
  r = e.name;
}
console.log(r, 1n + BigInt(1), Number(2n ** 60n), 1n == 1, 1n === 1, 2n > 1, [3n, 1, 2n].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
console.log(BigInt.asUintN(8, 257n), BigInt.asIntN(8, 255n), BigInt("0x" + "ff".repeat(8)), BigInt(Number.MAX_SAFE_INTEGER) + 2n);
```

```text
▶ 18446744073709551616n 9007199254740993n bigint 3n -3n -1n 1000000000000000000000000000000n
▶ TypeError 2n 1152921504606847000 true false true [ 1, 2n, 3n ]
▶ 1n -1n 18446744073709551615n 9007199254740993n
```

- Змішувати `BigInt` і `number` в арифметиці не можна: `TypeError`. Порівняння `<`, `==` — можна.
- Ділення відкидає дробову частину (до нуля).
- `BigInt(1.5)` кидає `RangeError`: дробових `BigInt` не буває.
- `Math` з `BigInt` не працює; `JSON.stringify` кидає `TypeError`, якщо не задати `BigInt.prototype.toJSON`.
- `BigInt.asUintN(n, x)` і `asIntN` — обрізання до n біт: емуляція 64-бітних цілих C.
- Арифметика `BigInt` повільніша за `number`: для звичайних лічильників вона не потрібна.

## Кілька способів зрозуміти

- **Лінійка з нерівними поділками.** Числа з плаваючою комою — лінійка, де поділки густі біля нуля і рідшають з віддаленням. Результат будь-якої операції «прилипає» до найближчої поділки.
- **Науковий запис з обмеженим числом цифр.** Уявіть калькулятор, що тримає 16 значущих цифр: 10¹⁶ + 1 у нього не вміщається. JavaScript — такий калькулятор, але двійковий.
- **Десятковий дріб у двійковій системі.** 0,1 у двійковій — те саме, що ⅓ у десятковій: нескінченний дріб, обрізаний на певній цифрі.
- **Запис і значення.** `"1.005"` — точний запис, а число в пам'яті — найближче до нього двійкове. Округлення через рядок працює з записом, через арифметику — зі значенням.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `0.1 + 0.2 === 0.3` | порівняння з допуском |
| `Math.abs(a - b) < Number.EPSILON` для будь-яких чисел | відносний допуск |
| `x === NaN` | `Number.isNaN(x)` |
| `isNaN("abc")` як перевірка числа | `Number.isNaN` або `typeof x === "number"` |
| `(1.005).toFixed(2) === "1.01"` | дає `"1.00"`; округлення через рядок або `Intl` |
| Гроші в `number` з копійками після коми | цілі копійки, `BigInt` або десяткова бібліотека |
| `JSON.parse` для 64-бітних id | рядки або `context.source` → `BigInt` |
| `1n + 1` | `1n + BigInt(1)` або `Number(1n) + 1` |
| `parseInt` для дробових чисел | `Number` або `parseFloat` |
| Сумувати мільйони дробових чисел циклом | алгоритм Кехена або цілі |

## Шпаргалка

```js
Number.MAX_SAFE_INTEGER; Number.isSafeInteger(n); Number.EPSILON;
Number.isNaN(x); Number.isFinite(x); Object.is(x, -0);
Math.abs(a - b) <= Math.max(1e-12, 1e-9 * Math.max(Math.abs(a), Math.abs(b)));
Number(Math.round(Number(`${x}e2`)) + "e-2");
new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 2, roundingMode: "halfExpand" }).format(x);
x.toFixed(2); x.toPrecision(3); x.toString(2);
BigInt(s); BigInt.asUintN(64, x);
JSON.parse(s, (k, v, ctx) => (k === "id" ? BigInt(ctx.source) : v));
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
console.log(0.1 + 0.2, 0.1 + 0.2 === 0.3, 0.25 + 0.5 === 0.75);
```

**2.** Що виведе код?

```js
console.log(Number.MAX_SAFE_INTEGER, Number.isSafeInteger(2 ** 53), Number.isSafeInteger(2 ** 53 - 1));
```

**3.** Що виведе код?

```js
console.log(2 ** 53 + 1, 2 ** 53 + 1 === 2 ** 53);
```

**4.** Що виведе код?

```js
console.log(NaN === NaN, Number.isNaN(NaN), [NaN].includes(NaN), [NaN].indexOf(NaN));
```

**5.** Що виведе код?

```js
console.log(1 / 0, -1 / 0, 0 / 0, Infinity - Infinity);
```

**6.** Що виведе код?

```js
console.log(-0 === 0, Object.is(-0, 0), 1 / -0, String(-0));
```

**7.** Що виведе код?

```js
console.log((3.14159).toFixed(2), (3.14159).toPrecision(3), (0.5).toFixed(0), (1.5).toFixed(0), (2.5).toFixed(0));
```

**8.** Що виведе код?

```js
console.log(Number("42"), Number("42abc"), parseInt("42abc"), parseFloat("3.5kg"), Number(""), Number(null), Number(undefined));
```

**9.** Що виведе код?

```js
console.log((10).toString(2), (255).toString(16), parseInt("ff", 16), parseInt("1010", 2), 0b1111, 0xa);
```

**10.** Що виведе код?

```js
console.log(typeof 10n, 10n + 5n, 10n / 3n, 2n ** 70n);
```

**11.** Що виведе код?

```js
console.log(1e21, 1e20, 0.000001, 0.0000001, 123e-2);
```

**12.** Що виведе код?

```js
let s = 0;
for (let i = 0; i < 3; i++) s += 0.1;
console.log(s, s === 0.3);
```

**13.** Що виведе код?

```js
console.log(Number.isFinite("5"), isFinite("5"), Number.isInteger(5.0), Number.isInteger(5.1), Number.isInteger("5"));
```

**14.** Що виведе код?

```js
console.log(0.1 * 0.1, 0.07 * 100, 1.1 * 1.1, 3 * 1.1);
```

**15.** Що виведе код?

```js
console.log(Number.parseFloat === parseFloat, (35).toString(36), parseInt("z", 36), parseInt("Z1", 36), (0.5).toString(16));
```

### Рівень 2. Деталі й поведінка

**16.** Що виведе код?

```js
console.log((0.1).toPrecision(20), (0.5).toPrecision(20), (0.3).toPrecision(17));
```

**17.** Що виведе код?

```js
console.log(1 + Number.EPSILON > 1, 1 + Number.EPSILON / 2 > 1, Number.EPSILON === 2 ** -52);
```

**18.** Що виведе код?

```js
console.log(1e16 + 1, 1e16 + 2, 1e16 + 3, 1e16 + 4);
```

**19.** Що виведе код?

```js
console.log(Number.MAX_VALUE + 1 === Number.MAX_VALUE, Number.MAX_VALUE * 2, Number.MIN_VALUE, Number.MIN_VALUE / 2);
```

**20.** Що виведе код?

```js
console.log(isNaN("hello"), Number.isNaN("hello"), isNaN(""), isNaN([]), isNaN({}));
```

**21.** Що виведе код?

```js
console.log(new Set([NaN, NaN, 0, -0]).size, new Map([[-0, "a"]]).get(0), Object.is([0, -0].find((x) => Object.is(x, -0)), -0));
```

**22.** Що виведе код?

```js
console.log(JSON.stringify([-0, NaN, Infinity]), (-0).toFixed(2), `${-0}`, -0 + "");
```

**23.** Що виведе код?

```js
console.log((1.005).toFixed(2), (1.015).toFixed(2), (1.025).toFixed(2), (1.035).toFixed(2));
```

**24.** Що виведе код?

```js
console.log(Math.round(1.005 * 100) / 100, Number(Math.round(Number("1.005e2")) + "e-2"));
```

**25.** Що виведе код?

```js
console.log((123.456).toFixed(0), (123.456).toFixed(5), (1e21).toFixed(2), (-1.5).toFixed(0));
```

**26.** Що виведе код?

```js
console.log((0.5).toString(2), (0.1).toString(2).length, (0.75).toString(2), (5.25).toString(2));
```

**27.** Що виведе код?

```js
console.log(parseInt(0.0000005), parseInt("0.0000005"), parseInt(1e21), parseFloat("1e21"));
```

**28.** Що виведе код?

```js
console.log(Number("0b101"), Number("0o17"), Number("1_000"), Number(" \n7\t"), Number("1e"));
```

### Рівень 3. Нюанси та пастки

**29.** Що виведе код?

```js
console.log((0.1 + 0.2) + 0.3 === 0.1 + (0.2 + 0.3), 0.1 * 3 === 0.3, 0.1 * 10 === 1);
```

**30.** Що виведе код?

```js
const big = 12345678901234567890;
console.log(big, String(big), BigInt(big), 12345678901234567890n);
```

**31.** Що виведе код?

```js
console.log(JSON.parse('{"n": 9007199254740993}').n, JSON.parse('{"n": 9007199254740993}', (k, v, c) => (k === "n" ? c.source : v)).n);
```

**32.** Що виведе код?

```js
let r1, r2, r3;
try {
  r1 = 1n + 2;
} catch (e) {
  r1 = e.name;
}
try {
  r2 = BigInt(1.5);
} catch (e) {
  r2 = e.name;
}
try {
  r3 = JSON.stringify({ a: 1n });
} catch (e) {
  r3 = e.name;
}
console.log(r1, r2, r3);
```

**33.** Що виведе код?

```js
console.log(-7n / 2n, -7n % 2n, 7n / -2n, 0n === -0n, Object.is(0n, -0n));
```

**34.** Що виведе код?

```js
console.log(1n < 2, 2n == 2, 2n === 2, [1n, 2, 3n].includes(2n), typeof (5n * 2n));
```

**35.** Що виведе код?

```js
console.log(BigInt.asUintN(8, 256n), BigInt.asUintN(8, -1n), BigInt.asIntN(8, 128n), BigInt.asIntN(64, 2n ** 63n));
```

**36.** Що виведе код?

```js
const a = [0.1, 0.2, 0.3, 0.4];
const fwd = a.reduce((x, y) => x + y, 0);
const back = a.reduceRight((x, y) => x + y, 0);
console.log(fwd, back, fwd === back);
```

**37.** Що виведе код?

```js
console.log(0.1 + 1e16 - 1e16, 1e16 - 1e16 + 0.1, 2 ** 53 + 1 - 2 ** 53);
```

**38.** Що виведе код?

```js
const f = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const g = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, roundingMode: "halfEven" });
console.log([0.25, 0.35, 1.05].map((x) => f.format(x)), [0.25, 0.35, 0.45].map((x) => g.format(x)));
```

**39.** Що виведе код?

```js
console.log(Math.round(-0.5), Object.is(Math.round(-0.5), -0), (-0.5).toFixed(0), new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(-0.5));
```

**40.** Що виведе код?

```js
console.log(0.1 + 0.7, (0.1 + 0.7) * 10, Math.floor((0.1 + 0.7) * 10));
```

### Рівень 4. Практика

**41.** Напишіть `nearlyEqual(a, b)` з відносним допуском `1e-9` і абсолютним `1e-12` та перевірте пари: (0.1 + 0.2, 0.3), (1e10 + 0.1, 1e10), (1e-15, 2e-15), (100, 100.0000001).

**42.** Напишіть `roundTo(x, digits)` через зсув коми в рядку експоненти й перевірте на 1.005, 2.675, 1.45 (1 знак) і 1234.5 (до сотень, digits = −2).

**43.** Напишіть `parseMoney(s)` — рядок на кшталт `"1 234,56"` у копійки (ціле число) без дробової арифметики, і перевірте на `"1 234,56"`, `"0,5"`, `"12"`, `"19,99"`.

**44.** Напишіть `splitEvenly(cents, n)`, що ділить суму на n частин, які відрізняються не більше ніж на копійку і в сумі дають ціле. Розділіть 100 копійок на 3 і 1001 на 4.

**45.** Реалізуйте сумування Кехена і порівняйте з `reduce` для мільйона значень 0.1 і для масиву `[1, 1e100, 1, -1e100]`.

**46.** Напишіть `float64Parts(x)`, що повертає знак, справжній порядок (без зсуву) і мантису (52 біти, шістнадцятково) через `DataView`. Виведіть для 1, −0.5, 6.

**47.** Напишіть `isNegativeZero(x)` без `Object.is` і перевірте на −0, 0, −1, `Math.round(-0.1)`, `0 * -3`.

**48.** Що виведе код?

```js
const total = [19.99, 5.01, 0.1].reduce((a, b) => a + b, 0);
const cents = [1999, 501, 10].reduce((a, b) => a + b, 0);
console.log(total, total.toFixed(2), cents / 100);
```

**49.** Чому `(1.005).toFixed(2)` повертає `"1.00"`, а не `"1.01"`?

**50.** Чому ідентифікатор `9007199254740993` з JSON-відповіді може прийти як `9007199254740992` і як цього уникнути?

### Відповіді

1. `▶ 0.30000000000000004 false true`

2. `▶ 9007199254740991 false true`

3. `▶ 9007199254740992 true`

4. `▶ false true true -1`

5. `▶ Infinity -Infinity NaN NaN`

6. `▶ true false -Infinity 0`

7. `▶ 3.14 3.14 1 2 3`

8. `▶ 42 NaN 42 3.5 0 0 NaN`

9. `▶ 1010 ff 255 10 15 10`

10. `▶ bigint 15n 3n 1180591620717411303424n`

11. `▶ 1e+21 100000000000000000000 0.000001 1e-7 1.23`

12. `▶ 0.30000000000000004 false`

13. `▶ false true true false false`

14. `▶ 0.010000000000000002 7.000000000000001 1.2100000000000002 3.3000000000000003`

15. `▶ true z 35 1261 0.8`

16. `▶ 0.10000000000000000555 0.50000000000000000000 0.29999999999999999`

17. `▶ true false true`

18. `▶ 10000000000000000 10000000000000002 10000000000000004 10000000000000004`

19. `▶ true Infinity 5e-324 0`

20. `▶ true false false false true`

21. `▶ 2 a true`

22. `▶ [0,null,null] 0.00 0 0`

23. `▶ 1.00 1.01 1.02 1.03`

24. `▶ 1 1.01`

25. `▶ 123 123.45600 1e+21 -2`

26. `▶ 0.1 57 0.11 101.01`

27. `▶ 5 0 1 1e+21`

28. `▶ 5 15 NaN 7 NaN`

29. `▶ false false true`

30. `▶ 12345678901234567000 12345678901234567000 12345678901234567168n 12345678901234567890n`

31. `▶ 9007199254740992 9007199254740993`

32. `▶ TypeError RangeError TypeError`

33. `▶ -3n -1n -3n true true`

34. `▶ true true false false bigint`

35. `▶ 0n 255n -128n -9223372036854775808n`

36. `▶ 1 0.9999999999999999 false`

37. `▶ 0 0.1 0`

38. `▶ [ '0.3', '0.4', '1.1' ] [ '0.2', '0.4', '0.4' ]`

39. `▶ -0 true -1 -1`

40. `▶ 0.7999999999999999 7.999999999999999 7`

41. Один з розв'язків:

   ```js
   const nearlyEqual = (a, b, rel = 1e-9, abs = 1e-12) => Math.abs(a - b) <= Math.max(abs, rel * Math.max(Math.abs(a), Math.abs(b)));
   console.log([[0.1 + 0.2, 0.3], [1e10 + 0.1, 1e10], [1e-15, 2e-15], [100, 100.0000001]].map(([a, b]) => nearlyEqual(a, b)));
   ```

   Перевірка:

   ```text
   ▶ [ true, true, true, true ]
   ```

42. Один з розв'язків:

   ```js
   const roundTo = (x, digits) => Number(Math.round(Number(`${x}e${digits}`)) + `e${-digits}`);
   console.log(roundTo(1.005, 2), roundTo(2.675, 2), roundTo(1.45, 1), roundTo(1234.5, -2), (2.675).toFixed(2));
   ```

   Перевірка:

   ```text
   ▶ 1.01 2.68 1.5 1200 2.67
   ```

43. Один з розв'язків:

   ```js
   const parseMoney = (s) => {
     const [int, frac = ""] = s.replace(/\s/g, "").split(",");
     return Number(int) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
   };
   console.log(["1 234,56", "0,5", "12", "19,99"].map(parseMoney));
   ```

   Перевірка:

   ```text
   ▶ [ 123456, 50, 1200, 1999 ]
   ```

44. Один з розв'язків:

   ```js
   const splitEvenly = (cents, n) => {
     const base = Math.floor(cents / n);
     const rest = cents - base * n;
     return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
   };
   console.log(splitEvenly(100, 3), splitEvenly(1001, 4), splitEvenly(1001, 4).reduce((a, b) => a + b));
   ```

   Перевірка:

   ```text
   ▶ [ 34, 33, 33 ] [ 251, 250, 250, 250 ] 1001
   ```

45. Один з розв'язків:

   ```js
   const kahan = (xs) => {
     let sum = 0;
     let c = 0;
     for (const x of xs) {
       const y = x - c;
       const t = sum + y;
       c = t - sum - y;
       sum = t;
     }
     return sum;
   };
   const many = new Array(1e6).fill(0.1);
   console.log(many.reduce((a, b) => a + b, 0), kahan(many), [1, 1e100, 1, -1e100].reduce((a, b) => a + b, 0), kahan([1, 1e100, 1, -1e100]));
   ```

   Перевірка:

   ```text
   ▶ 100000.00000133288 100000 0 0
   ```

   Кехен виправляє накопичення малих похибок, але не рятує, коли великі доданки знищують одне одного: для `[1, 1e100, 1, -1e100]` точна сума 2, а обидва способи дають 0. Таке виправляє варіант Ноймаєра або точне сумування.

46. Один з розв'язків:

   ```js
   const float64Parts = (x) => {
     const v = new DataView(new ArrayBuffer(8));
     v.setFloat64(0, x);
     const b = v.getBigUint64(0);
     return { sign: Number(b >> 63n), exponent: Number((b >> 52n) & 0x7ffn) - 1023, mantissa: (b & ((1n << 52n) - 1n)).toString(16) };
   };
   console.log(float64Parts(1), float64Parts(-0.5), float64Parts(6));
   ```

   Перевірка:

   ```text
   ▶ { sign: 0, exponent: 0, mantissa: '0' } { sign: 1, exponent: -1, mantissa: '0' } { sign: 0, exponent: 2, mantissa: '8000000000000' }
   ```

47. Один з розв'язків:

   ```js
   const isNegativeZero = (x) => x === 0 && 1 / x < 0;
   console.log([-0, 0, -1, Math.round(-0.1), 0 * -3].map(isNegativeZero));
   ```

   Перевірка:

   ```text
   ▶ [ true, false, false, true, true ]
   ```

48. `▶ 25.1 25.10 25.1`

49. Літерал `1.005` не представляється точно у двійковому форматі; в пам'яті зберігається найближче число `1.00499999999999989…`, менше за 1.005. `toFixed` округлює саме це значення, і воно ближче до 1.00. Для округлення за десятковим записом використовують зсув через рядок експоненти або `Intl.NumberFormat`.

50. `JSON.parse` перетворює числа на `number`, а цілі більші за 2⁵³ − 1 представлені не всі: непарне 9007199254740993 округлюється до сусіднього 9007199254740992. Такі id передають рядками або розбирають з `context.source` у reviver і перетворюють на `BigInt`.
