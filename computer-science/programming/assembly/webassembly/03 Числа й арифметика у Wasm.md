# Числа й арифметика у Wasm

У WebAssembly чотири числові типи й близько півтори сотні операцій над ними. Ця нотатка пояснює, чому знак живе в інструкції, а не в числі, де відбувається переповнення, коли обчислення зупиняється пасткою і що трапляється з числами на межі з JavaScript.

Пов'язані нотатки: [[04 Стек, функції й локальні змінні|Стек і функції]], [[15 SIMD у Wasm|SIMD]], [[10 WebAssembly JavaScript API|JavaScript API]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти числа Wasm

### Рядок лампочок

`i32` — 32 лампочки, не більше. Вони не «додатні» й не «від'ємні». Знак з'являється, коли хтось вирішує, як рядок прочитати.

### Годинник

На годиннику після 12 іде 1. Так само `i32` після найбільшого значення переходить на найменше: додавання працює за модулем 2³².

### Дві лінійки

Одну й ту саму позначку можна прикласти до лінійки від 0 до 4294967295 або від −2147483648 до 2147483647. Суфікси `_u` та `_s` кажуть, яку лінійку взяти.

### Ключовий приклад чотирма способами

**sign.wat**

```wat
(module
  (func (export "add") (param i32 i32) (result i32) (i32.add (local.get 0) (local.get 1)))
  (func (export "lt_s") (param i32 i32) (result i32) (i32.lt_s (local.get 0) (local.get 1)))
  (func (export "lt_u") (param i32 i32) (result i32) (i32.lt_u (local.get 0) (local.get 1))))
```

```js
import { load } from './wat.mjs';

const { add, lt_s, lt_u } = await load('sign.wat');
console.log(add(2147483647, 1), lt_s(-1, 1), lt_u(-1, 1));
```

```text
-2147483648 1 0
```

1. **Лампочки**: `-1` — усі 32 увімкнені.
2. **Годинник**: найбільше число плюс один дало найменше.
3. **Лінійки**: зі знаком `-1 < 1`, без знаку це 4294967295, і воно більше за 1.
4. **Процесор**: додавання одне, бо біти суми однакові; порівнянь два, бо відповіді різні.

## 2. Типи

| Тип | Біти | Діапазон або точність | У JavaScript |
|---|---|---|---|
| `i32` | 32 | 2³² значень | `Number` |
| `i64` | 64 | 2⁶⁴ значень | `BigInt` |
| `f32` | 32 | ≈7 десяткових цифр | `Number` |
| `f64` | 64 | ≈15–17 цифр | `Number` |

Ще є `v128` для [[15 SIMD у Wasm|SIMD]] і типи посилань. Окремого логічного типу немає: порівняння повертають `i32` — 0 або 1, а умовою вважається будь-який ненульовий `i32`. Байтів і 16-бітних чисел теж немає: вони існують лише в пам'яті, а на стек потрапляють розширеними до `i32`.

## 3. Де знак важливий

Додавання, віднімання, множення, `and`, `or`, `xor`, `shl` дають однакові біти для чисел зі знаком і без нього, тому інструкція одна. Є сенс розрізняти там, де важливий старший біт:

| Дія | Зі знаком | Без знаку |
|---|---|---|
| ділення | `div_s` | `div_u` |
| остача | `rem_s` | `rem_u` |
| зсув праворуч | `shr_s` — копіює знаковий біт | `shr_u` — вставляє нулі |
| порівняння | `lt_s`, `le_s`, `gt_s`, `ge_s` | `lt_u`, `le_u`, `gt_u`, `ge_u` |
| розширення | `i64.extend_i32_s` | `i64.extend_i32_u` |
| з цілого в дробове | `f64.convert_i32_s` | `f64.convert_i32_u` |

**shift.wat**

```wat
(module
  (func (export "div_s") (param i32 i32) (result i32) (i32.div_s (local.get 0) (local.get 1)))
  (func (export "div_u") (param i32 i32) (result i32) (i32.div_u (local.get 0) (local.get 1)))
  (func (export "shr_s") (param i32 i32) (result i32) (i32.shr_s (local.get 0) (local.get 1)))
  (func (export "shr_u") (param i32 i32) (result i32) (i32.shr_u (local.get 0) (local.get 1))))
```

```js
import { load } from './wat.mjs';

const { div_s, div_u, shr_s, shr_u } = await load('shift.wat');
console.log(div_s(-7, 2), shr_s(-7, 1));
console.log(div_u(-7, 2), shr_u(-7, 1));
console.log(shr_u(1, 32), shr_u(-1, 0), shr_u(-1, 0) >>> 0);
```

```text
-3 -4
2147483644 2147483644
1 -1 4294967295
```

Три спостереження:

- `div_s` відкидає дробову частину (−3,5 → −3), а `shr_s` округлює вниз (−4). Тому ділення від'ємних чисел на 2 зсувом не замінюють.
- Довжину зсуву беруть за модулем 32, тож зсув на 32 нічого не робить.
- Результат `i32` у JavaScript завжди приходить зі знаком. Щоб побачити беззнакове значення, пишуть `>>> 0`.

## 4. Коли арифметика зупиняється

Цілі не мають значень «нескінченність» чи «не число», тому нема чого повернути — виконання зупиняє пастка:

```js
import { load } from './wat.mjs';

const { div_s, div_u } = await load('shift.wat');
const attempt = (action) => {
  try {
    return action();
  } catch (error) {
    return `${error.constructor.name}: ${error.message}`;
  }
};
console.log(attempt(() => div_s(1, 0)));
console.log(attempt(() => div_s(-2147483648, -1)));
console.log(attempt(() => div_u(-2147483648, -1)));
```

```text
RuntimeError: divide by zero
RuntimeError: divide result unrepresentable
0
```

Другий випадок тонший: 2147483648 не вміщується в `i32` зі знаком. На x86 така команда спричиняє апаратний збій, а ARM мовчки повертає −2147483648. Wasm вибрав одну поведінку для всіх — пастку. Остача `rem_s` для тієї самої пари визначена й дорівнює 0.

Додавання, віднімання й множення ніколи не зупиняються: вони завертаються, як годинник. Переповнення доводиться ловити самому.

## 5. Числа з рухомою комою

`f32` і `f64` працюють за IEEE 754, як у JavaScript. Ділення на нуль дає нескінченність, `0/0` — `NaN`. Пасток немає.

**float.wat**

```wat
(module
  (func (export "div") (param f64 f64) (result f64) (f64.div (local.get 0) (local.get 1)))
  (func (export "nearest") (param f64) (result f64) (f64.nearest (local.get 0)))
  (func (export "min") (param f64 f64) (result f64) (f64.min (local.get 0) (local.get 1)))
  (func (export "copysign") (param f64 f64) (result f64) (f64.copysign (local.get 0) (local.get 1)))
  (func (export "single") (param f32) (result f32) (local.get 0)))
```

```js
import { load } from './wat.mjs';

const { div, nearest, min, copysign, single } = await load('float.wat');
console.log(div(1, 0), div(0, 0), div(-1, 0));
console.log([0.5, 1.5, 2.5, -0.5].map(nearest));
console.log(min(NaN, 1), min(0, -0), copysign(3, -0));
console.log(single(0.1), single(16777217));
```

```text
Infinity NaN -Infinity
[ 0, 2, 2, -0 ]
NaN -0 -3
0.10000000149011612 16777216
```

- `nearest` округлює половину до **парного**, а не вгору, як `Math.round`.
- `min` і `max` повертають `NaN`, якщо він є серед операндів, і розрізняють `-0` та `0`.
- `f32` зберігає лише 24 значущі біти, тому 16777217 перетворюється на 16777216.

Є також `abs`, `neg`, `sqrt`, `ceil`, `floor`, `trunc`. Синуса, логарифма, степеня немає: процесори рахують їх по-різному, а Wasm хоче однакових відповідей. Їх постачає бібліотека мови або імпорт `Math.sin`.

## 6. Перетворення

Неявних перетворень немає. Назва інструкції читається справа наліво: `i32.trunc_f64_s` — «з `f64` зі знаком зробити `i32` відкиданням дробу».

| Інструкція | Дія |
|---|---|
| `i32.wrap_i64` | молодші 32 біти |
| `i64.extend_i32_s`, `i64.extend_i32_u` | розширити зі знаком або нулями |
| `i32.extend8_s`, `i32.extend16_s` | вважати молодший байт чи два числом зі знаком |
| `i32.trunc_f64_s` | відкинути дріб; **пастка**, якщо не вміщується або `NaN` |
| `i32.trunc_sat_f64_s` | те саме без пастки: притиснути до межі, `NaN` → 0 |
| `f64.convert_i32_s` | ціле → дробове |
| `f32.demote_f64`, `f64.promote_f32` | зменшити або збільшити точність |
| `i32.reinterpret_f32`, `f64.reinterpret_i64` | ті самі біти, інший тип |

**convert.wat**

```wat
(module
  (func (export "trunc") (param f64) (result i32) (i32.trunc_f64_s (local.get 0)))
  (func (export "sat") (param f64) (result i32) (i32.trunc_sat_f64_s (local.get 0)))
  (func (export "bits") (param f32) (result i32) (i32.reinterpret_f32 (local.get 0)))
  (func (export "byte") (param i32) (result i32) (i32.extend8_s (local.get 0))))
```

```js
import { load } from './wat.mjs';

const { trunc, sat, bits, byte } = await load('convert.wat');
console.log(trunc(-3.9), sat(1e10), sat(NaN));
try {
  trunc(1e10);
} catch (error) {
  console.log(error.message);
}
console.log(bits(1).toString(16), byte(0xff), byte(0x7f));
```

```text
-3 2147483647 0
float unrepresentable in integer range
3f800000 -1 127
```

## 7. Робота з бітами

| Інструкція | Дія | Приклад |
|---|---|---|
| `clz` | скільки нулів від старшого біта | `clz(1) = 31` |
| `ctz` | скільки нулів від молодшого | `ctz(8) = 3` |
| `popcnt` | скільки одиниць | `popcnt(7) = 3` |
| `rotl`, `rotr` | зсув по колу | біти не губляться |
| `eqz` | 1, якщо нуль | заміна логічному «ні» |

Логічного заперечення бітів немає: `~x` записують як `x xor -1`. Немає й унарного мінуса для цілих: `0 - x`.

Цикл по колу — основа хеш-функцій. Один крок FNV-1a (`xor` з байтом і множення) у Wasm — дві інструкції без жодних `Math.imul` і `>>> 0`.

## 8. Числа на межі з JavaScript

| Тип параметра | Що робить JavaScript |
|---|---|
| `i32` | `ToInt32`: дріб відкидається, береться модуль 2³²; `NaN`, `undefined` → 0 |
| `i64` | `ToBigInt64`: приймає `BigInt`, рядок, логічне; `Number` → `TypeError` |
| `f32` | округлення до найближчого `f32` |
| `f64` | значення як є |

**pass.wat**

```wat
(module
  (func (export "i32") (param i32) (result i32) (local.get 0))
  (func (export "i64") (param i64) (result i64) (local.get 0)))
```

```js
import { load } from './wat.mjs';

const { i32, i64 } = await load('pass.wat');
console.log(i32(2 ** 32 + 5), i32(2 ** 31), i32(undefined), i32(true));
console.log(i64(5n), i64(2n ** 63n), i64('7'));
try {
  i64(5);
} catch (error) {
  console.log(`${error.name}: ${error.message}`);
}
```

```text
5 -2147483648 0 1
5n -9223372036854775808n 7n
TypeError: Cannot convert 5 to a BigInt
```

Помилка в одиницях виміру чи `undefined` на вході не дасть винятку: в `i32` тихо прийде 0. Тому перевіряти аргументи варто в JavaScript-обгортці.

## 9. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «Є типи `u32` і `u64`» | є лише біти; знак указано в інструкції |
| «Переповнення спричиняє пастку» | лише ділення й перетворення `trunc`; решта завертається |
| «`shr_s` на 1 — це ділення на 2» | для від'ємних непарних результати різні |
| «`f64.nearest` — це `Math.round`» | половини округлюються до парного |
| «Порівняння повертає `true`» | повертає `i32`: 0 або 1 |
| «`reinterpret` змінює число на ціле» | значення бітів те саме, змінюється лише тлумачення |

## 10. Шпаргалка

| Потрібно | Запис |
|---|---|
| `~x` | `(i32.xor x (i32.const -1))` |
| `-x` | `(i32.sub (i32.const 0) x)` |
| `!x` | `(i32.eqz x)` |
| беззнакове в JS | `f() >>> 0` або `BigInt.asUintN(64, v)` |
| дріб у ціле без ризику | `trunc_sat` |
| `x % 2ⁿ` без знаку | `(i32.and x (i32.const 2ⁿ-1))` |
| кількість бітів числа | `32 - clz(x)` |
| чи степінь двійки | `popcnt(x) == 1` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чому немає окремої інструкції беззнакового додавання?

**2.** Який тип повертає `f64.lt`?

**3.** Чим `i32.wrap_i64` відрізняється від `i32.trunc_f64_s`?

**4.** Які цілочислові операції можуть спричинити пастку?

**5.** Навіщо варіанти `trunc_sat`?

**6.** Чому немає інструкції `f64.sin`?

**7.** Як тип `i64` видно в JavaScript?

**8.** Що означає «округлення до парного»?

**9.** Чим `extend8_s` корисна?

**10.** Що робить `f64.copysign`?

### Рівень 2. Передбачте: цілі

**11.** Переповнення множення.

```wat
(module (func (export "f") (param i32 i32) (result i32)
  (i32.mul (local.get 0) (local.get 1))))
```

Що поверне `f(65536, 65536)`, `f(65536, 32768)`?

**12.** Остача.

```wat
(module
  (func (export "s") (param i32 i32) (result i32) (i32.rem_s (local.get 0) (local.get 1)))
  (func (export "u") (param i32 i32) (result i32) (i32.rem_u (local.get 0) (local.get 1))))
```

Що поверне `s(-7, 3)`, `s(7, -3)`, `u(-7, 3)`, `s(-2147483648, -1)`?

**13.** Ділення.

```wat
(module
  (func (export "s") (param i32 i32) (result i32) (i32.div_s (local.get 0) (local.get 1)))
  (func (export "u") (param i32 i32) (result i32) (i32.div_u (local.get 0) (local.get 1))))
```

Що поверне `s(-9, 2)`, `u(-1, 2)`, `u(5, 0)`?

**14.** Зсуви.

```wat
(module
  (func (export "l") (param i32 i32) (result i32) (i32.shl (local.get 0) (local.get 1)))
  (func (export "s") (param i32 i32) (result i32) (i32.shr_s (local.get 0) (local.get 1)))
  (func (export "u") (param i32 i32) (result i32) (i32.shr_u (local.get 0) (local.get 1))))
```

Що поверне `l(1, 31)`, `l(1, 33)`, `s(-16, 2)`, `u(-16, 28)`?

**15.** Порівняння без знаку.

```wat
(module (func (export "f") (param i32 i32) (result i32)
  (i32.gt_u (local.get 0) (local.get 1))))
```

Що поверне `f(-1, 100)`, `f(100, -1)`, `f(5, 5)`?

**16.** Підрахунок бітів.

```wat
(module
  (func (export "clz") (param i32) (result i32) (i32.clz (local.get 0)))
  (func (export "ctz") (param i32) (result i32) (i32.ctz (local.get 0)))
  (func (export "pop") (param i32) (result i32) (i32.popcnt (local.get 0))))
```

Що поверне `clz(0)`, `clz(256)`, `ctz(0)`, `ctz(40)`, `pop(-1)`, `pop(255)`?

**17.** Зсув по колу.

```wat
(module (func (export "f") (param i32 i32) (result i32)
  (i32.rotl (local.get 0) (local.get 1))))
```

Що поверне `f(1, 31)`, `f(-2147483648, 1)`, `f(0x12345678, 8).toString(16)`?

**18.** Байт зі знаком.

```wat
(module (func (export "f") (param i32) (result i32) (i32.extend8_s (local.get 0))))
```

Що поверне `f(200)`, `f(100)`, `f(300)`?

**19.** `i64` у JavaScript.

```wat
(module (func (export "f") (param i64 i64) (result i64)
  (i64.add (local.get 0) (local.get 1))))
```

Що поверне `f(9007199254740993n, 1n)`, `f(9223372036854775807n, 1n)`, `f(1, 2)`?

**20.** Перетворення між цілими.

```wat
(module
  (func (export "wrap") (param i64) (result i32) (i32.wrap_i64 (local.get 0)))
  (func (export "s") (param i32) (result i64) (i64.extend_i32_s (local.get 0)))
  (func (export "u") (param i32) (result i64) (i64.extend_i32_u (local.get 0))))
```

Що поверне `wrap(4294967297n)`, `s(-1)`, `u(-1)`?

### Рівень 3. Передбачте: дробові

**21.** Ділення на нуль.

```wat
(module (func (export "f") (param f64 f64) (result f64)
  (f64.div (local.get 0) (local.get 1))))
```

Що поверне `f(1, -0)`, `f(0, 0)`, `f(7, 2)`?

**22.** Округлення.

```wat
(module
  (func (export "near") (param f64) (result f64) (f64.nearest (local.get 0)))
  (func (export "floor") (param f64) (result f64) (f64.floor (local.get 0)))
  (func (export "trunc") (param f64) (result f64) (f64.trunc (local.get 0))))
```

Що поверне `near(3.5)`, `near(4.5)`, `floor(-1.2)`, `trunc(-1.2)`?

**23.** Точність `f32`.

```wat
(module (func (export "f") (param f32 f32) (result f32)
  (f32.add (local.get 0) (local.get 1))))
```

Що поверне `f(0.1, 0.2)`, `f(16777216, 1)`?

**24.** Проміжна точність.

```wat
(module
  (func (export "a") (param f64) (result f64)
    (f64.promote_f32 (f32.demote_f64 (local.get 0))))
  (func (export "b") (param f64) (result f64) (local.get 0)))
```

Що поверне `a(0.5)`, `a(0.1) === 0.1`, `b(0.1) === 0.1`?

**25.** `min`, `max` і `NaN`.

```wat
(module
  (func (export "min") (param f64 f64) (result f64) (f64.min (local.get 0) (local.get 1)))
  (func (export "max") (param f64 f64) (result f64) (f64.max (local.get 0) (local.get 1))))
```

Що поверне `min(1, NaN)`, `max(-0, 0)`, `min(-0, 0)`?

**26.** Відкидання дробу.

```wat
(module (func (export "f") (param f64) (result i32) (i32.trunc_f64_s (local.get 0))))
```

Що поверне `f(2147483647.9)`, `f(-0.9)`, `f(2147483648)`, `f(NaN)`?

**27.** Відкидання без пастки.

```wat
(module
  (func (export "s") (param f64) (result i32) (i32.trunc_sat_f64_s (local.get 0)))
  (func (export "u") (param f64) (result i32) (i32.trunc_sat_f64_u (local.get 0))))
```

Що поверне `s(1e20)`, `s(-1e20)`, `s(NaN)`, `u(-5)`, `u(1e20)`?

**28.** Біти дробового числа.

```wat
(module (func (export "f") (param f32) (result i32) (i32.reinterpret_f32 (local.get 0))))
```

Що поверне `f(0)`, `f(-0)`, `f(2).toString(16)`?

**29.** Ціле в дробове.

```wat
(module
  (func (export "s") (param i32) (result f64) (f64.convert_i32_s (local.get 0)))
  (func (export "u") (param i32) (result f64) (f64.convert_i32_u (local.get 0))))
```

Що поверне `s(-1)`, `u(-1)`?

**30.** Аргументи з JavaScript.

```wat
(module (func (export "f") (param i32) (result i32) (local.get 0)))
```

Що поверне `f(NaN)`, `f("abc")`, `f(null)`, `f(1e10)`, `f([8])`?

### Рівень 4. Напишіть

**31.** `not(x)` — інвертувати всі біти.

**32.** `isPow2(x)` для додатних чисел.

**33.** `abs(x)` для `i32` без розгалужень.

**34.** `avg(a, b)` без переповнення для чисел без знаку.

**35.** `mulhi(a, b)` — старші 32 біти добутку без знаку.

**36.** `hyp(a, b)` — гіпотенуза для `f64`.

**37.** `bswap(x)` — переставити чотири байти навпаки.

**38.** `clamp(x, lo, hi)` для `f64`.

**39.** `lerp(a, b, t) = a + (b - a) * t`.

**40.** `addOverflows(a, b)` — 1, якщо сума зі знаком переповнилася.

### Рівень 5. Поясніть

**41.** Чому `div_s(-2147483648, -1)` — пастка, а `rem_s` тих самих чисел — нуль?

**42.** Код рахував гроші в `f32` і губив копійки після 167 772,16. Чому саме там?

**43.** Функція приймає розмір як `i32`, а JavaScript передав `undefined`. Чому помилка проявилася далеко від місця?

**44.** Чому результат `4294967295` у JavaScript видно як `-1`?

**45.** Навіщо стандарт визначив зсув на 32 як зсув на 0?

**46.** Чому `x * 2` і `x << 1` однакові для `i32`, а `x / 2` і `x >> 1` — ні?

**47.** Що залишилося недетермінованим у звичайній дробовій арифметиці Wasm?

**48.** Чому індекс масиву в циклі краще порівнювати через `lt_u`?

**49.** Хеш на JavaScript потребує `Math.imul` і `>>> 0`, а у Wasm — ні. Чому?

**50.** Коли обрати `f32`, а коли `f64`?

### Відповіді

1. Біти суми однакові для обох тлумачень, тож досить однієї.
2. `i32`: 1, якщо менше, інакше 0.
3. Перша бере молодші 32 біти цілого й ніколи не зупиняється; друга відкидає дріб і спричиняє пастку, якщо число не вміщується.
4. `div_s`, `div_u`, `rem_s`, `rem_u` з нулем і `div_s` для найменшого числа та −1.
5. Щоб перетворення завжди давало результат: завелике притискається до межі, `NaN` стає нулем.
6. Точний результат залежав би від процесора або бібліотеки, а стандарт вимагає однакових відповідей.
7. Як `BigInt`.
8. Число посередині між двома цілими йде до парного: 0,5 → 0; 1,5 → 2; 2,5 → 2.
9. Перетворює молодший байт на число зі знаком: `0xff` → −1.
10. Бере величину першого числа і знак другого.
11. `0`, `-2147483648`. Лишаються молодші 32 біти: 2³² → 0, а 2³¹ читається як найменше від'ємне.
12. `-1`, `1`, `0`, `0`. Знак остачі збігається зі знаком діленого. Без знаку −7 — це 4294967289.
13. `-4`, `2147483647`, пастка `divide by zero`
14. `-2147483648`, `2`, `-4`, `15`. Довжина 33 за модулем 32 — це 1.
15. `1`, `0`, `0`
16. `32`, `23`, `32`, `3`, `32`, `8`. Для нуля `clz` і `ctz` дають 32 — всі біти нульові.
17. `-2147483648`, `1`, `'34567812'`
18. `-56`, `100`, `44`. Беруться молодші 8 бітів: 200 − 256 = −56; 300 → 44.
19. `9007199254740994n`, `-9223372036854775808n`, `TypeError: Cannot convert 1 to a BigInt`. Числа понад 2⁵³ точні; переповнення завертається; звичайне `Number` не приймається.
20. `1`, `-1n`, `4294967295n`
21. `-Infinity`, `NaN`, `3.5`
22. `4`, `4`, `-2`, `-1`
23. `0.30000001192092896`, `16777216`. Сума округлена до `f32`, а JavaScript показує її з точністю `f64`.
24. `0.5`, `false`, `true`. 0,5 — точний двійковий дріб, 0,1 — ні, тому друге перетворення втрачає біти.
25. `NaN`, `0`, `-0`
26. `2147483647`, `0`, пастка `float unrepresentable in integer range`, пастка `float unrepresentable in integer range`
27. `2147483647`, `-2147483648`, `0`, `0`, `-1`. Найбільше беззнакове число JavaScript показує як −1.
28. `0`, `-2147483648`, `'40000000'`. У `-0` увімкнено лише знаковий біт.
29. `-1`, `4294967295`
30. `0`, `0`, `0`, `1410065408`, `8`. 10¹⁰ за модулем 2³² — 1410065408; масив `[8]` стає рядком `"8"`, а той — числом.
31.

   ```wat
   (module (func (export "not") (param $x i32) (result i32)
     (i32.xor (local.get $x) (i32.const -1))))
   ```
32.

   ```wat
   (module (func (export "isPow2") (param $x i32) (result i32)
     (i32.eq (i32.popcnt (local.get $x)) (i32.const 1))))
   ```
33. `m` — усі нулі або всі одиниці залежно від знаку; `(x ^ m) - m` змінює знак лише від'ємним.

   ```wat
   (module (func (export "abs") (param $x i32) (result i32)
     (local $m i32)
     (local.set $m (i32.shr_s (local.get $x) (i32.const 31)))
     (i32.sub (i32.xor (local.get $x) (local.get $m)) (local.get $m))))
   ```
34. `(a & b) + ((a ^ b) >> 1)`: спільні біти плюс половина різних.

   ```wat
   (module (func (export "avg") (param $a i32) (param $b i32) (result i32)
     (i32.add
       (i32.and (local.get $a) (local.get $b))
       (i32.shr_u (i32.xor (local.get $a) (local.get $b)) (i32.const 1)))))
   ```
35.

   ```wat
   (module (func (export "mulhi") (param $a i32) (param $b i32) (result i32)
     (i32.wrap_i64
       (i64.shr_u
         (i64.mul (i64.extend_i32_u (local.get $a)) (i64.extend_i32_u (local.get $b)))
         (i64.const 32)))))
   ```
36.

   ```wat
   (module (func (export "hyp") (param $a f64) (param $b f64) (result f64)
     (f64.sqrt
       (f64.add
         (f64.mul (local.get $a) (local.get $a))
         (f64.mul (local.get $b) (local.get $b))))))
   ```
37. Дві маски й два зсуви по колу.

   ```wat
   (module (func (export "bswap") (param $x i32) (result i32)
     (i32.or
       (i32.and (i32.rotl (local.get $x) (i32.const 8)) (i32.const 0x00ff00ff))
       (i32.and (i32.rotr (local.get $x) (i32.const 8)) (i32.const 0xff00ff00)))))
   ```
38.

   ```wat
   (module (func (export "clamp") (param $x f64) (param $lo f64) (param $hi f64) (result f64)
     (f64.min (f64.max (local.get $x) (local.get $lo)) (local.get $hi))))
   ```
39.

   ```wat
   (module (func (export "lerp") (param $a f64) (param $b f64) (param $t f64) (result f64)
     (f64.add
       (local.get $a)
       (f64.mul (f64.sub (local.get $b) (local.get $a)) (local.get $t)))))
   ```
40. Переповнення є тоді, коли знак суми відрізняється від знаків обох доданків.

   ```wat
   (module (func (export "addOverflows") (param $a i32) (param $b i32) (result i32)
     (local $s i32)
     (local.set $s (i32.add (local.get $a) (local.get $b)))
     (i32.shr_u
       (i32.and
         (i32.xor (local.get $a) (local.get $s))
         (i32.xor (local.get $b) (local.get $s)))
       (i32.const 31))))
   ```
41. Частка 2147483648 не вміщується в діапазон, тобто відповіді немає. Остача точно дорівнює нулю, і її можна повернути.
42. 16777216 = 2²⁴ копійок — межа, до якої `f32` зберігає кожне ціле. Далі сусідні числа відстоять на 2. Гроші рахують цілими `i64`.
43. `undefined` мовчки став нулем, і модуль обробив «порожні» дані. Перевірка потрібна в обгортці.
44. Біти однакові, а перехід `i32` → `Number` завжди читає їх зі знаком. Допомагає `>>> 0`.
45. Так поводяться x86-64 і ARM64 для 32-бітних зсувів, тож додаткових перевірок не треба, а результат однаковий усюди.
46. Перша пара дає ті самі біти за модулем 2³². Друга по-різному округлює від'ємні: ділення — до нуля, зсув — донизу.
47. Біти самого `NaN`: знак і корисне навантаження. Усі інші результати IEEE 754 точно визначені.
48. Одне порівняння `i < n` без знаку відсікає і завеликі, і від'ємні індекси: ті стають величезними числами.
49. У JavaScript добуток рахується як `f64` і губить молодші біти, а `i32.mul` одразу дає результат за модулем 2³².
50. `f32` — для графіки, звуку, нейромереж: вдвічі менше пам'яті, вдвічі більше чисел у векторі SIMD. `f64` — для координат, фізики та проміжних сум, де важлива точність.
