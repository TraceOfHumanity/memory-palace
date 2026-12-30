# Перетворення типів і оператори

`[] == ![]` — істина, `"5" + 3` — `"53"`, а `"5" - 3` — `2`. Здається, що це список дивацтв, який треба зазубрити. Насправді тут працюють **чотири перетворення** й коротке правило для кожного оператора: яке з них він просить. Хто знає ці правила, той не пам'ятає відповідей, а виводить їх.

Пов'язані нотатки: [Object.md](data-structures/Object/Object.md), [Symbol.md](data-structures/Symbol/Symbol.md), [String.md](data-structures/String/String.md), [числа й точність](math/02-floating-point-and-precision.md), [[07 Бітові операції]], [Map.md](data-structures/Map/Map.md).

---

## 1. Хто і коли перетворює

Значення в JavaScript мають тип, а змінні — ні. Оператор отримує те, що дали, і якщо тип не той, сам приводить його до потрібного. Це **неявне** перетворення. Коли ви пишете `Number(x)` чи `String(x)`, перетворення **явне**. Правила в обох випадках ті самі, різниця лише в тому, чи бачить читач намір.

| Перетворення | Питання | Хто просить |
|---|---|---|
| ToPrimitive | як стати не-об'єктом? | майже всі оператори, коли отримали об'єкт |
| ToNumber, ToNumeric | яке це число? | `-`, `*`, `/`, `%`, `**`, `++`, унарний `+`, `<` |
| ToString | який це текст? | шаблонний рядок, `+` з рядком, ключ властивості |
| ToBoolean | так чи ні? | `if`, `while`, `!`, `&&`, `\|\|`, `? :` |

Значення при цьому не змінюється: народжується нове.

```js
const price = "42";
console.log(price * 1, typeof price, typeof (price * 1));
```

```text
42 string number
```

## 2. Типи і `typeof`

Типів вісім: `undefined`, `null`, `boolean`, `number`, `bigint`, `string`, `symbol` — примітиви, і `object` — решта. Функція — теж об'єкт, просто його можна викликати.

```js
console.log([undefined, null, true, 1, 1n, "", Symbol(), {}, [], () => {}].map((x) => typeof x));
console.log(typeof neverDeclared);
```

```text
[
  'undefined', 'object',
  'boolean',   'number',
  'bigint',    'string',
  'symbol',    'object',
  'object',    'function'
]
undefined
```

- `typeof null` — `"object"`: помилка першої версії мови, яку вже не можна виправити, бо на неї спирається старий код.
- `typeof` невідомого імені не падає, а дає `"undefined"`. Для змінної в мертвій зоні (`let` до оголошення) — падає.
- Масив розпізнає `Array.isArray(x)`.

**Чому в примітива є методи.** `"abc".length` працює, бо рушій на мить загортає рядок в об'єкт `String`. Обгортка тимчасова, тож записати в неї нічого не вийде. Самому писати `new Boolean(false)` не варто:

```js
const wrapped = new Boolean(false);
console.log(typeof wrapped, wrapped ? "truthy" : "falsy", wrapped == false);
console.log(Object(1n) instanceof BigInt, typeof Object(1n), Object(1n) + 1n);
```

```text
object truthy true
true object 2n
```

## 3. До логічного: список винятків

Хибних значень вісім: `false`, `0`, `-0`, `0n`, `""`, `null`, `undefined`, `NaN`. **Усе інше істинне.** Дивитися всередину об'єкта рушій не буде, `valueOf` не покличе.

```js
console.log([false, 0, -0, 0n, "", null, undefined, NaN].some(Boolean));
console.log(["0", "false", " ", [], {}, -1, Infinity, new Number(0)].every(Boolean));
```

```text
false
true
```

У браузері є дев'ятий випадок, `document.all`: об'єкт, що прикидається `undefined` заради сайтів дев'яностих.

Звідси найчастіша помилка: `if (count)` відкидає нуль, а `if (list)` пускає порожній масив. Питайте те, що маєте на увазі: `count !== undefined`, `list.length > 0`.

## 4. До числа

| Значення | Число |
|---|---|
| `undefined` | `NaN` |
| `null` | `0` |
| `true`, `false` | `1`, `0` |
| рядок | за граматикою числа, нижче |
| `symbol` | `TypeError` |
| `bigint` | `Number(1n)` можна, `+1n` — `TypeError` |
| об'єкт | спершу ToPrimitive, потім за таблицею |

**Рядок** обрізають з країв і читають **цілком**. Порожній — це `0`. Один зайвий символ — `NaN`.

```js
const texts = ["42", " 42\n", "", "  ", "4 2", "42px", "1e3", ".5", "5.", "0x1f", "0b101", "0o17", "-0x1f", "1_000", "1,5", "Infinity", "infinity", "010", "10n"];
for (const t of texts) console.log(JSON.stringify(t), Number(t));
```

```text
"42" 42
" 42\n" 42
"" 0
"  " 0
"4 2" NaN
"42px" NaN
"1e3" 1000
".5" 0.5
"5." 5
"0x1f" 31
"0b101" 5
"0o17" 15
"-0x1f" NaN
"1_000" NaN
"1,5" NaN
"Infinity" Infinity
"infinity" NaN
"010" 10
"10n" NaN
```

Чотири несподіванки: `"-0x1f"` — `NaN` (знак лише для десяткових), `1_000` дозволено в коді, але не в рядку, `"010"` — десять, а не вісім, кома не є десятковим знаком.

### `Number` чи `parseInt`

`parseInt` і `parseFloat` читають **початок** і кидають решту. Це інший інструмент: дістати число з `"42px"`, а не перевірити, чи рядок є числом.

```js
console.log(parseInt("42px"), parseInt("px42"), parseInt(""), Number(""));
console.log(parseInt("0x1f"), parseInt("101", 2), parseInt("9", 8), parseFloat("3.14.15"));
console.log(parseInt(0.0000005), parseInt(1e21), parseInt(null, 36));
```

```text
42 NaN NaN 0
31 5 NaN 3.14
5 1 1112745
```

Аргумент спершу стає **рядком**: `0.0000005` — це `"5e-7"`, звідси 5; `1e21` — `"1e+21"`, звідси 1. А `null` прочитано як слово `"null"` в системі з основою 36, де літери — цифри. Щоб відкинути дробову частину **числа**, беріть `Math.trunc`.

### Перевірити введене

```js
const toNumber = (text) => {
  if (typeof text !== "string" || text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};
console.log(["12.5", "", " ", "12a", "Infinity", "0x10"].map(toNumber));
```

```text
[ 12.5, null, null, null, null, 16 ]
```

Шістнадцятковий запис пройшов. Якщо формі він не потрібен, перевіряйте виразом: `/^-?\d+(\.\d+)?$/`.

## 5. До рядка

| Значення | Рядок |
|---|---|
| `null`, `undefined`, `true` | те саме слово |
| `-0` | `"0"` |
| `1e21`, `1e-7` | `"1e+21"`, `"1e-7"` |
| `10n` | `"10"`, без `n` |
| `symbol` | `String(s)` можна, неявно — `TypeError` |
| масив | `join(",")`, де `null` і `undefined` — порожні |
| об'єкт | `[object Object]`, якщо не має власного `toString` |
| функція | її вихідний код |

```js
console.log([String([1, [2, 3]]), String([null, undefined]), String([[]]), String({}), String(-0)]);
console.log(String((a) => a + 1), String(new Error("bad")), String(Symbol("id")));
const nested = [1];
nested.push(nested);
console.log(String(nested));
```

```text
[ '1,2,3', ',', '', '[object Object]', '0' ]
(a) => a + 1 Error: bad Symbol(id)
1,
```

**Ключ властивості** теж стає рядком (якщо це не символ). Тому `o[1]` і `o["1"]` — одне місце, а два різні об'єкти як ключі зіллються:

```js
const cache = {};
cache[{ id: 1 }] = "a";
cache[{ id: 2 }] = "b";
console.log(cache);
```

```text
{ '[object Object]': 'b' }
```

Для ключів-об'єктів існує `Map`.

## 6. Об'єкт стає примітивом

Операція ToPrimitive отримує **підказку**: чого чекає той, хто питає.

| Підказка | Хто дає | Порядок спроб |
|---|---|---|
| `"string"` | `` `${x}` ``, `String(x)`, `o[x]` | `toString`, потім `valueOf` |
| `"number"` | `-`, `*`, `<`, унарний `+`, `Number(x)`, `Math.max(x)` | `valueOf`, потім `toString` |
| `"default"` | бінарний `+`, `==` | як `"number"`, а в `Date` — як `"string"` |

Беруть перший метод, що повернув **не об'єкт**. Не повернув жоден — `TypeError`. Якщо є `Symbol.toPrimitive`, питають лише його.

```js
const spy = {
  toString() {
    console.log("toString");
    return "7";
  },
  valueOf() {
    console.log("valueOf");
    return {};
  },
};
console.log(spy * 2);
console.log(`${spy}`);
```

```text
valueOf
toString
14
toString
7
```

Множення спитало `valueOf`, отримало об'єкт і пішло до `toString`. Саме так і живуть звичайні масиви й об'єкти: їхній `valueOf` повертає їх самих, тож усе вирішує `toString`.

```js
const show = (hint) => `<${hint}>`;
const o = { [Symbol.toPrimitive]: show };
console.log(`${o}`, o + "", o == "<default>", [o] + "", { "<string>": 1 }[o]);
const day = new Date(0);
console.log(typeof (day + 1), typeof (day - 1), day - 1);
```

```text
<string> <default> true <string> 1
string number -1
```

`[o] + ""` дало `<string>`: масив склеює елементи через ToString.

**Коли визначати самому.** Коли об'єкт **є** величиною: гроші, тривалість, версія. Тоді порівняння й сортування читаються природно:

```js
class Duration {
  constructor(seconds) {
    this.seconds = seconds;
  }
  [Symbol.toPrimitive](hint) {
    return hint === "number" ? this.seconds : `${this.seconds}s`;
  }
}
const [short, long] = [new Duration(5), new Duration(90)];
console.log(short < long, long - short, `${long}`, short + long);
```

```text
true 85 90s 5s90s
```

Різниця рахує, а сума склеює: `+` дає підказку `"default"`, і клас відповів текстом. `Date` поводиться так само.

## 7. Оператор `+`

1. Обидва операнди — ToPrimitive з `"default"`.
2. Хоч один **рядок** — обидва в рядок і склеїти.
3. Інакше обидва в число й додати.

```js
console.log([1 + "2", "1" + 2 + 3, 1 + 2 + "3", 1 + null, 1 + undefined, "a" + null, true + true]);
console.log([[] + [], [] + {}, [1] + [2], [1, 2] + 3, new Date(NaN) + 1]);
```

```text
[ '12', '123', '33', 1, NaN, 'anull', 2 ]
[ '', '[object Object]', '12', '1,23', 'Invalid Date1' ]
```

`1 + 2 + "3"` рахують зліва направо: спершу 3, потім `"33"`.

Унарний `+` — зовсім інший оператор: він лише перетворює на число. А `{} + []`, введене в консоль **на початку рядка**, починається з блоку `{}`, після якого лишається унарний плюс:

```js
console.log(eval("{} + []"), eval("({} + [])"));
```

```text
0 [object Object]
```

Решта арифметики (`-`, `*`, `/`, `%`, `**`) рядків не склеює: завжди числа.

```js
console.log(["5" - 2, "5" * "2", "10" / 4, "a" - 1, [] * 2, [3] * [4], null ** 0, -"3", "7" % 4]);
console.log(-7 % 3, 7 % -3, 2 ** 3 ** 2);
```

```text
[
   3, 10, 2.5, NaN, 0,
  12,  1,  -3,   3
]
-1 1 512
```

Знак остачі береться від діленого. `**` рахують справа наліво. Запис `-2 ** 2` заборонено: неясно, що мали на увазі, тож пишуть `(-2) ** 2` або `-(2 ** 2)`.

**`++` і `+=`.** `x += 1` склеїть, якщо `x` рядок, а `x++` завжди перетворить на число:

```js
let a = "5";
let b = "5";
a += 1;
b++;
console.log([a, b]);
```

```text
[ '51', 6 ]
```

## 8. `BigInt` не змішується

```js
try {
  1n + 1;
} catch (e) {
  console.log(e.message);
}
console.log(1n + "1", 2n > 1, 2n == 2, 2n === 2, 5n / 2n, -5n % 3n);
console.log(BigInt("0x10"), BigInt(""), Number(2n ** 64n));
try {
  BigInt(1.5);
} catch (e) {
  console.log(e.name);
}
```

```text
Cannot mix BigInt and other types, use explicit conversions
11 true true false 2n -2n
16n 0n 18446744073709552000
RangeError
```

Арифметика забороняє мішати, бо відповідь втратила б або точність, або дробову частину. Порівнювати можна: там нічого не втрачається.

```js
const big = 2n ** 53n + 1n;
console.log(big > 2 ** 53, Number(big) > 2 ** 53);
```

```text
true false
```

## 9. Рівність: чотири алгоритми

| Алгоритм | Де | Перетворює | `NaN` = `NaN` | `0` = `-0` |
|---|---|---|---|---|
| нестрога | `==` | так | ні | так |
| строга | `===`, `switch`, `indexOf` | ні | ні | так |
| SameValueZero | `includes`, `Map`, `Set` | ні | так | так |
| SameValue | `Object.is` | ні | так | ні |

```js
console.log(NaN === NaN, [NaN].indexOf(NaN), [NaN].includes(NaN), Object.is(NaN, NaN));
console.log(0 === -0, Object.is(0, -0), new Set([0, -0]).size);
```

```text
false -1 true true
true false 1
```

Об'єкти всі чотири порівнюють однаково: чи це **той самий** об'єкт. `{} == {}` — хиба. Порівняння вмісту пишуть самі або беруть готове (`util.isDeepStrictEqual` у Node).

`NaN` перевіряють через `Number.isNaN(x)`. Глобальний `isNaN("abc")` каже «так», бо спершу перетворює: він питає «чи **не стане** це числом».

### Як працює `==`

1. Один тип — як `===`.
2. `null` і `undefined` рівні одне одному й **нікому більше**.
3. Число і рядок — рядок стає числом.
4. Логічне з чим завгодно — логічне стає числом, почати спочатку.
5. Об'єкт і примітив — об'єкт стає примітивом, почати спочатку.
6. `BigInt` із числом чи рядком — порівняти математично.
7. Решта — хиба.

Увесь алгоритм уміщується на екран. Нижче він звіряється зі справжнім `==` на всіх парах:

```js
const isObject = (x) => Object(x) === x;
const toPrimitive = (x) => {
  const exotic = x[Symbol.toPrimitive];
  if (exotic) return exotic.call(x, "default");
  const v = x.valueOf();
  return isObject(v) ? x.toString() : v;
};
const kind = (x) => (x === null ? "null" : isObject(x) ? "object" : typeof x);
const parseBig = (text) => {
  try {
    return BigInt(text);
  } catch {
    return undefined;
  }
};
const loose = (a, b) => {
  const [p, q] = [kind(a), kind(b)];
  if (p === q) return a === b;
  const nil = (k) => k === "null" || k === "undefined";
  if (nil(p) || nil(q)) return nil(p) && nil(q);
  if (p === "boolean") return loose(Number(a), b);
  if (q === "boolean") return loose(a, Number(b));
  if (p === "object") return loose(toPrimitive(a), b);
  if (q === "object") return loose(a, toPrimitive(b));
  if (p === "symbol" || q === "symbol") return false;
  if (p === "string" && q === "number") return Number(a) === b;
  if (p === "number" && q === "string") return a === Number(b);
  if (p === "string") return parseBig(a) === b;
  if (q === "string") return a === parseBig(b);
  return !(a < b) && !(a > b) && !Number.isNaN(a) && !Number.isNaN(b);
};
const s = Symbol("s");
const values = [undefined, null, true, false, 0, -0, 1, 1.5, NaN, "", "0", "1", "a", " 1 ", 0n, 1n, s, Object(s), [], [0], [1], [1, 2], "1,2", {}, "[object Object]", new Date(0), Object(1), Object("a")];
let checked = 0;
let wrong = 0;
for (const a of values) for (const b of values) {
  checked++;
  if (loose(a, b) !== (a == b)) wrong++;
}
console.log(checked, wrong);
```

```text
784 0
```

### Розібрати `[] == ![]`

- `![]` — масив істинний, тож `false`. Маємо `[] == false`.
- Крок 4: `false` → `0`. Маємо `[] == 0`.
- Крок 5: `[]` → `""`. Маємо `"" == 0`.
- Крок 3: `""` → `0`. `0 == 0`. Істина.

### `==` не транзитивна

```js
console.log("0" == 0, 0 == "", "0" == "");
console.log(null == 0, null >= 0, null > 0);
```

```text
true true false
false true false
```

У першому рядку перші два — «так», а третє — «ні»: два рядки порівняно без перетворень. У другому `==` має для `null` окреме правило, а `>=` перетворює його на 0.

**Що робити.** Завжди `===`. Один узвичаєний виняток: `x == null` — коротке «`null` або `undefined`». І ніколи `x == true`: `"yes" == true` — хиба, бо `true` стає 1.

## 10. Порівняння `<` і `>`

1. Обидва — ToPrimitive з підказкою `"number"`.
2. Обидва **рядки** — порівняти посимвольно за кодами.
3. Інакше — числа. Із `NaN` усе хибне.

```js
console.log("10" < "9", "10" < 9, "a" < "B", [10] < [9], "2026-02-01" < "2026-10-01");
console.log(undefined < 1, undefined >= 1, NaN <= NaN, !(NaN > 1));
console.log(3 > 2 > 1);
```

```text
true false false true true
false false false true
false
```

- Дати у форматі ISO порівнюються як рядки правильно: старші розряди стоять першими, ширина однакова.
- `!(a > b)` і `a <= b` — не те саме, коли можливий `NaN`.
- `3 > 2 > 1` — це `true > 1`, тобто `1 > 1`.
- `a <= b` для об'єктів істинне, коли `a == b` хибне: `{} <= {}` порівнює однакові рядки.

`sort()` без функції перетворює все на рядки: `[10, 9, 1].sort()` дасть `[1, 10, 9]`.

## 11. Логічні оператори повертають операнд

`&&` і `||` не дають `true` чи `false`. Вони повертають **одне зі значень**, а друге можуть і не обчислити.

| Оператор | Коли бере ліве | Інакше |
|---|---|---|
| `a \|\| b` | ліве істинне | `b` |
| `a && b` | ліве хибне | `b` |
| `a ?? b` | ліве не `null` і не `undefined` | `b` |

```js
console.log([0 || 5, 0 ?? 5, "" || "x", "" ?? "x", null ?? "x", 1 && 2, 0 && 2]);
const settings = { volume: 0 };
console.log(settings.volume || 50, settings.volume ?? 50);
```

```text
[
  5,   0, 'x', '',
  'x', 2, 0
]
50 0
```

Для значень за замовчуванням потрібен `??`: нуль і порожній рядок — теж відповіді. Змішати `??` з `||` чи `&&` без дужок не дозволить синтаксис.

**Присвоєння** `||=`, `&&=`, `??=` записують, лише коли треба:

```js
const log = [];
const o = { get a() { return 1; }, set a(v) { log.push(v); } };
o.a ??= 2;
o.a ||= 3;
o.a &&= 4;
console.log(log);
```

```text
[ 4 ]
```

### `?.` зупиняє весь ланцюг

```js
const user = null;
let calls = 0;
console.log(user?.profile.name[calls++], calls);
const api = {};
console.log(api.save?.(), api.list?.[0]);
try {
  (user?.profile).name;
} catch (e) {
  console.log(e.constructor.name);
}
```

```text
undefined 0
undefined undefined
TypeError
```

Якщо ліворуч від `?.` порожньо, **уся решта** не виконується, навіть індекс у дужках. Дужки ланцюг розривають. `?.` перевіряє лише те, що перед ним: `api.save?.()` впаде, якщо `api` не існує або `save` — не функція, а число.

## 12. Побітові оператори: 32 розряди

`&`, `|`, `^`, `~`, `<<`, `>>`, `>>>` обрізають число до 32-розрядного цілого.

```js
console.log(5 & 3, 5 | 3, 5 ^ 3, ~5, 1 << 4, -8 >> 1, -1 >>> 0);
console.log(~~3.7, 3.7 | 0, 2 ** 32 | 0, 2 ** 31 | 0, NaN | 0, 1 << 32);
```

```text
1 7 6 -6 16 -4 4294967295
3 3 0 -2147483648 0 1
```

Тому `x | 0` як «відкинути дріб» годиться лише до двох мільярдів. `Math.trunc` меж не має. Зсув беруть за модулем 32: `1 << 32` — це `1 << 0`. Для `BigInt` розрядів скільки завгодно, а `>>>` заборонено. Прапорці й маски — у [[07 Бітові операції]].

## 13. Пріоритет і порядок

**Пріоритет** каже, як розставити дужки. **Асоціативність** — у який бік групувати рівних. **Порядок обчислення** — окрема річ: операнди завжди обчислюють **зліва направо**.

| Від сильніших | Оператори | Групування |
|---|---|---|
| 1 | `( )` | |
| 2 | `.` `[]` `?.` виклик `new` | зліва |
| 3 | `x++` `x--` | |
| 4 | `!` `~` `+x` `-x` `++x` `typeof` `await` | справа |
| 5 | `**` | справа |
| 6 | `*` `/` `%` | зліва |
| 7 | `+` `-` | зліва |
| 8 | `<<` `>>` `>>>` | зліва |
| 9 | `<` `<=` `>` `>=` `in` `instanceof` | зліва |
| 10 | `==` `===` `!=` `!==` | зліва |
| 11 | `&`, потім `^`, потім `\|` | зліва |
| 12 | `&&`, потім `\|\|` і `??` | зліва |
| 13 | `? :` `=` `+=` `=>` `yield` | справа |
| 14 | `,` | зліва |

```js
const log = [];
const v = (name, x) => (log.push(name), x);
console.log(v("a", 1) + v("b", 2) * v("c", 3), log.join(""));
console.log(!"a" in { false: 1 }, typeof 1 + 1, 4 & 4 === 4);
```

```text
7 abc
true number1 0
```

- Множення сильніше, та `a` все одно обчислено першим.
- `!"a" in o` — це `(!"a") in o`. Треба `!("a" in o)`.
- `typeof 1 + 1` — це `"number" + 1`.
- `4 & 4 === 4` — це `4 & (4 === 4)`, тобто `4 & 1`, і виходить нуль. Біля побітових ставте дужки.

**Приховані пастки порядку:**

```js
let i = 1;
i = i++ + ++i;
console.log(i);
let x = 1;
const bump = () => (x = 10);
x += bump();
console.log(x);
```

```text
4
11
```

`x += bump()` прочитало стару `x` **до** виклику: `1 + 10`. Те саме стається з `total += await f()`: поки чекали, чужу зміну затерто.

### Крапка з комою, якої немає

Рядок, що починається з `(`, `[` чи шаблонної лапки, приклеюється до попереднього. А після `return` навпаки: перенесення закінчує інструкцію.

```js
const f = () => {
  return
  { value: 1 }
};
console.log(f());
```

```text
undefined
```

## 14. Де ще ховається перетворення

| Місце | Що робиться |
|---|---|
| `if (x = 5)` | присвоєння повертає 5, умова істинна |
| `switch (x)` | `===`: `"1"` не збіжиться з `1` |
| `arr["1"]`, `arr[1]` | той самий елемент |
| `Math.max("5", 3)`, `Math.max([])` | ToNumber: 5 і 0 |
| `isNaN(x)`, `isFinite(x)` | перетворюють; `Number.isNaN`, `Number.isFinite` — ні |
| `[1, 2].includes("1")` | не перетворює |
| `localStorage.setItem("n", null)` | збереже рядок `"null"` |
| `input.value` | завжди рядок; є `input.valueAsNumber` |
| `new URLSearchParams({ a: undefined })` | текст `a=undefined` |
| `JSON.stringify({ a: undefined, b: NaN })` | ключ `a` зникне, `b` стане `null` |

```js
console.log(Math.max("5", 3), Math.max([]), Math.max(), isFinite("5"), Number.isFinite("5"));
console.log(JSON.stringify({ a: undefined, b: NaN, c: -0 }), String(new URLSearchParams({ a: undefined })));
```

```text
5 0 -Infinity true false
{"b":null,"c":0} a=undefined
```

**Правило межі.** Перетворюйте один раз, там, де дані **заходять** у програму: форма, адреса, файл, змінна оточення. Далі всередині ходять значення правильного типу, і неявне перетворення просто не має де статися. TypeScript ловить більшість випадків `"5" * 2`, але типи зовнішніх даних він лише приймає на віру.

## Ключовий приклад: `"5" + 3 - 1`

**Спосіб 1. Дужки.** `+` і `-` мають рівний пріоритет, групуються зліва: `("5" + 3) - 1`. Є рядок — склеїти: `"53"`. Мінус завжди числовий: `53 - 1 = 52`.

**Спосіб 2. Запитати кожен оператор.** `+`: «чи є рядок?» — так. `-`: «яке це число?» — 53. Операторів два, питань два.

**Спосіб 3. Побачити проміжне.**

```js
const step = "5" + 3;
console.log([step, step - 1, "5" - 1 + 3, 3 - 1 + "5"]);
```

```text
[ '53', 52, 7, '25' ]
```

Ті самі значення в іншому порядку дають 7 і `"25"`.

**Урок:** питайте не «що дивне зробить JavaScript», а «який оператор зараз працює і що він просить».

## Кілька способів зрозуміти

- **Перекладач.** Кожен оператор говорить однією мовою: мінус — числами, шаблон — рядками. Чужинця він спершу перекладає. Лише `+` знає дві й вибирає за тим, хто прийшов.
- **Анкета.** ToPrimitive — питання об'єктові: «Хто ти, якщо одним словом?» Підказка каже, якого слова чекають.
- **Митниця.** Документи перевіряють на кордоні. Усередині країни їх уже ніхто не питає.
- **`==` як сходинки вниз.** Об'єкт сходить до примітива, логічне — до числа, рядок — до числа. Майже все закінчується порівнянням двох чисел.

## Передбачте

```js
console.log([typeof typeof 1, !!"false" == !!"true", "b" + "a" + +"a" + "a"]);
```

```text
[ 'string', true, 'baNaNa' ]
```

*Міркування:* `typeof 1` — рядок `"number"`, а `typeof` рядка — `"string"`. Обидва непорожні рядки істинні. `+"a"` — `NaN`, і він склеївся: `baNaNa`.

```js
const a = { n: 0, valueOf() { return ++this.n; } };
console.log(a == 1 && a == 2 && a == 3);
```

```text
true
```

*Міркування:* кожне `==` знову питає `valueOf`, а той щоразу відповідає інакше.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `input.value + 1` | `"51"` | `Number(input.value) + 1` |
| `count \|\| 10` | нуль замінено | `count ?? 10` |
| `if (x == true)` | `"yes"` не проходить | `if (x)` |
| `Number("")` як перевірка | порожнє стало нулем | окремо перевірити порожнє |
| `isNaN(x)` | «так» для тексту | `Number.isNaN(x)` |
| `x === NaN` | завжди хиба | `Number.isNaN(x)` |
| `typeof x === "object"` | пройде `null` | додати `x !== null` |
| `[10, 9].sort()` | як рядки | `sort((a, b) => a - b)` |
| `!key in obj` | заперечення не там | `!(key in obj)` |
| `new Number(0)` | істинний об'єкт | `Number(0)` |

## Шпаргалка

| Вираз | Значення | Чому |
|---|---|---|
| `[] + []` | `""` | два порожні рядки |
| `[] == false` | `true` | обидва стають 0 |
| `[] ? 1 : 2` | `1` | об'єкт істинний |
| `null + 1` | `1` | `null` → 0 |
| `undefined + 1` | `NaN` | `undefined` → `NaN` |
| `"3" * "4"` | `12` | `*` лише числа |
| `null == 0` | `false` | окреме правило |
| `null >= 0` | `true` | `null` → 0 |
| `NaN == NaN` | `false` | так вирішив стандарт чисел |
| `1 < 2 < 3`, `3 > 2 > 1` | `true`, `false` | порівняння з логічним |

| Треба | Запис |
|---|---|
| Число з рядка | `Number(s)`, порожнє перевірити окремо |
| Число з `"42px"` | `parseFloat(s)` |
| Рядок | `String(x)` |
| Логічне | `Boolean(x)` або `!!x` |
| Ціла частина | `Math.trunc(x)` |
| Немає значення? | `x == null` |
| Точна тотожність | `Object.is(a, b)` |

## Задачі для закріплення

### Рівень 1. Чотири перетворення

**1.** Що поверне `Number`?

```js
console.log(["42", "", " 7 ", "4px", null, undefined, true, [], [5], [1, 2], {}].map(Number));
```

**2.** Що поверне `String`?

```js
console.log([null, undefined, -0, [1, [2]], [null], {}, 5n].map(String));
```

**3.** Що поверне `Boolean`?

```js
console.log(["0", "", " ", [], 0n, -1, NaN, {}, null].map(Boolean));
```

**4.** Що виведе код?

```js
console.log([typeof null, typeof [], typeof NaN, typeof (() => {}), typeof typeof 1, typeof 1n]);
```

**5.** Що виведе код?

```js
console.log([+"3.5", +"0x10", +[], +{}, +true, +"1e3", +new Date(5)]);
```

**6.** Що виведе код?

```js
console.log([parseInt("12.9"), parseInt("a1"), parseInt("0x1F"), parseInt("101", 2), parseFloat(".5kg"), parseInt("")]);
```

**7.** Чим відрізняється `Number("12px")` від `parseInt("12px")` і коли що брати?

**8.** Які значення хибні? Назвіть усі.

### Рівень 2. Оператори

**9.** Що виведе код?

```js
console.log([1 + "2", "3" - 1, "3" * "4", 1 + 2 + "3", "1" + 2 + 3, true + 1, null + 1, undefined + 1]);
```

**10.** Що виведе код?

```js
console.log([[] + [], [] + {}, [1] + [2], [2] * [3], {} * 1, "5" - "", "5" + ""]);
```

**11.** Що виведе код?

```js
console.log(["10" < "9", "10" < 9, "b" > "a", "Z" < "a", null >= 0, null > 0, undefined >= 0]);
```

**12.** Що виведе код?

```js
console.log([0 || "a", 0 ?? "a", "" && "b", 1 && 0 || 2, null ?? undefined ?? 0]);
```

**13.** Що виведе код?

```js
console.log([-7 % 3, 2 ** -1, 7 / 0, -7 / 0, 0 / 0, "a" % 2]);
```

**14.** Що виведе код?

```js
let s = "9";
s++;
let t = "9";
t += 1;
console.log([s, t]);
```

**15.** Що виведе код?

```js
console.log([3.9 | 0, -3.9 | 0, ~~"7", 2 ** 31 | 0, "a" | 0, ~-1]);
```

**16.** Що виведе код?

```js
console.log([1 < 2 < 3, 3 > 2 > 1, 1 == 1 == 1, 2 == 2 == 2]);
```

**17.** Чому `-2 ** 2` — синтаксична помилка?

**18.** Чому `a ?? b || c` не компілюється?

### Рівень 3. Рівність

**19.** Що виведе код?

```js
console.log([1 == "1", 0 == "", 0 == "0", "" == "0", null == undefined, null == 0, NaN == NaN]);
```

**20.** Що виведе код?

```js
console.log([true == 1, true == "1", true == "true", false == "0", false == [], false == null]);
```

**21.** Що виведе код?

```js
console.log([[] == "", [0] == false, [1] == 1, [1, 2] == "1,2", [] == [], [[[]]] == 0]);
```

**22.** Розберіть по кроках `[] == ![]`.

**23.** Що виведе код?

```js
console.log([Object.is(NaN, NaN), Object.is(0, -0), [NaN].includes(NaN), [NaN].indexOf(NaN), new Set([NaN, NaN, 0, -0]).size]);
```

**24.** Що виведе код?

```js
console.log([1n == 1, 1n === 1, 1n == "1", 2n > 1, 1n == 1.5, "1n" == 1n]);
```

**25.** Наведіть три значення, на яких видно, що `==` не транзитивна.

**26.** `x == null` — помилка чи прийом?

**27.** Що виведе код?

```js
const f = (x) => {
  switch (x) {
    case 1: return "number";
    case "1": return "string";
    default: return "other";
  }
};
console.log([f(1), f("1"), f(true), f([1])]);
```

**28.** Що виведе код?

```js
console.log([isNaN("abc"), Number.isNaN("abc"), isNaN(undefined), isNaN(null), isNaN(""), Number.isNaN(0 / 0)]);
```

### Рівень 4. Об'єкти

**29.** Що виведе код?

```js
const o = { valueOf: () => 42, toString: () => "text" };
console.log([o + 1, `${o}`, String(o), o * 2, o + "", o == 42, o > 41]);
```

**30.** Що виведе код?

```js
const o = { [Symbol.toPrimitive]: (hint) => hint };
console.log([`${o}`, o + "", +o, o * 1, [o].join(), Object.keys({ [o]: 1 })[0]]);
```

**31.** Що виведе код?

```js
try {
  const o = Object.create(null);
  console.log(`${o}`);
} catch (e) {
  console.log(e.message);
}
```

**32.** Що виведе код?

```js
const d = new Date(1000);
console.log([typeof (d + 0), d - 0, +d, d == d.toString(), d == 1000]);
```

**33.** Чому `if (new Boolean(false))` виконається?

**34.** Що виведе код?

```js
const store = {};
store[[1, 2]] = "a";
store["1,2"] = "b";
store[{}] = "c";
console.log(store);
```

**35.** Напишіть клас `Money`, який порівнюється як число, друкується з валютою і **не дозволяє** `+`.

**36.** Як зробити, щоб `a == 1 && a == 2` було істинним?

### Рівень 5. Пріоритет і порядок

**37.** Що виведе код?

```js
console.log([typeof 1 + 1, !"a" + 1, -"2" + 3, +"1" + +"2", 1 + - + + + - + 1]);
```

**38.** Що виведе код?

```js
const log = [];
const v = (x) => (log.push(x), x);
v(1) || v(2);
v(0) && v(3);
v(4) ?? v(5);
console.log(log);
```

**39.** Що виведе код?

```js
let i = 5;
const r = i++ * 2 + i;
console.log([r, i]);
```

**40.** Що виведе код?

```js
const user = { name: "Ann", address: null };
console.log([user.address?.city, user.address?.city.length, user.pets?.[0], user.hello?.()]);
```

**41.** Що виведе код?

```js
let a = 1;
let b = (a++, a++, a);
console.log([a, b]);
```

**42.** Що не так: `if (flags & 4 === 4)`?

**43.** Що виведе код?

```js
let total = 0;
const add = async (x) => { total += await x; };
await Promise.all([add(1), add(2), add(3)]);
console.log(total);
```

### Рівень 6. Застосувати

**44.** Напишіть `parseCount(text)`: ціле невід'ємне десяткове число або `null`.

**45.** Прочитайте логічну змінну оточення: `"false"` і `"0"` мають бути хибою.

**46.** Напишіть `typeOf(x)`, що відрізняє `null`, масив, дату й `NaN`.

**47.** Відсортуйте рядки-числа за величиною, а нечислові поставте в кінець.

**48.** Напишіть власний `Object.is`.

**49.** Форма надсилає `{ age: "", name: " Ann " }`. Перетворіть на межі так, щоб порожній вік став `null`, а не 0.

**50.** Запишіть число 10, не вживаючи цифр і літер.

**51.** Чому TypeScript дозволяє `` `${user}` ``, але забороняє `"5" * 2`?

**52.** Чому SQL-параметр чи ключ кешу `` `${a}:${b}` `` може зіткнутися для різних пар?

### Відповіді

1. Вивід:

   ```text
   [
      42, 0, 7, NaN,   0,
     NaN, 1, 0,   5, NaN,
     NaN
   ]
   ```

   Порожнє — нуль, масив іде через рядок.

2. `[ 'null', 'undefined', '0', '1,2', '', '[object Object]', '5' ]`

3. Вивід:

   ```text
   [
     true,  false, true,
     true,  false, true,
     false, true,  false
   ]
   ```

4. `[ 'object', 'object', 'number', 'function', 'string', 'bigint' ]`

5. Вивід:

   ```text
   [
     3.5, 16,    0,
     NaN,  1, 1000,
       5
   ]
   ```

6. `[ 12, NaN, 31, 5, 0.5, NaN ]`

7. `NaN` проти `12`. `Number` перевіряє весь рядок і годиться для введених даних, `parseInt` дістає число з початку тексту.

8. `false`, `0`, `-0`, `0n`, `""`, `null`, `undefined`, `NaN`. У браузері ще `document.all`.

9. Вивід:

   ```text
   [
     '12', 2,     12,
     '33', '123', 2,
     1,    NaN
   ]
   ```

10. `[ '', '[object Object]', '12', 6, NaN, 5, '5' ]`

11. Вивід:

   ```text
   [
     true,  false,
     true,  true,
     true,  false,
     false
   ]
   ```

   `Z` має код 90, `a` — 97.

12. `[ 'a', 0, '', 2, 0 ]`

13. `[ -1, 0.5, Infinity, -Infinity, NaN, NaN ]`

14. `[ 10, '91' ]`

15. `[ 3, -3, 7, -2147483648, 0, 0 ]` — `2 ** 31` вийшло за межу і стало від'ємним.

16. `[ true, false, true, false ]` — останнє — `true == 2`, тобто `1 == 2`.

17. Автори мови не захотіли вгадувати між `(-2) ** 2 = 4` і `-(2 ** 2) = -4`. Треба поставити дужки.

18. Для `??` поруч із `||` і `&&` пріоритет навмисно не визначено. Потрібні дужки.

19. Вивід:

   ```text
   [
     true,  true,
     true,  false,
     true,  false,
     false
   ]
   ```

20. `[ true, true, false, true, true, false ]` — `false == null` — хиба: `null` рівний лише `undefined`.

21. `[ true, true, true, true, false, true ]` — `[[[]]]` теж стає порожнім рядком.

22. `![]` → `false`; `[] == false` → `[] == 0` → `"" == 0` → `0 == 0` → істина.

23. `[ true, false, true, -1, 2 ]`

24. `[ true, false, true, true, false, false ]` — рядок `"1n"` — не запис цілого числа.

25. `"0" == 0` і `0 == ""` істинні, а `"0" == ""` хибне.

26. Прийом: істинне рівно для `null` і `undefined`. Лінтери мають для нього окремий дозвіл.

27. `[ 'number', 'string', 'other', 'other' ]` — `switch` порівнює через `===`.

28. `[ true, false, true, false, false, true ]` — `null` і `""` стають нулем.

29. Вивід:

   ```text
   [
     43,     'text',
     'text', 84,
     '42',   true,
     true
   ]
   ```

   Рядок просять лише `String` і шаблон.

30. `[ 'string', 'default', NaN, NaN, 'string', 'string' ]` — на числову підказку повернувся текст `"number"`, а з нього вийшов `NaN`.

31. `Cannot convert object to primitive value` — об'єкт без прототипу не має жодного з методів.

32. `[ 'string', 1000, 1000, true, false ]` — з `==` підказка `"default"`, а `Date` на неї дає рядок.

33. `new` створив об'єкт, а всі об'єкти істинні. ToBoolean не кличе `valueOf`.

34. `{ '1,2': 'b', '[object Object]': 'c' }`

35. Один з розв'язків:

   ```js
   class Money {
     constructor(cents) {
       this.cents = cents;
     }
     [Symbol.toPrimitive](hint) {
       if (hint === "number") return this.cents;
       if (hint === "string") return `${(this.cents / 100).toFixed(2)} UAH`;
       throw new TypeError("use add()");
     }
   }
   const [a, b] = [new Money(500), new Money(1250)];
   console.log(a < b, `${b}`);
   try {
     a + b;
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   true 12.50 UAH
   use add()
   ```
   `+` дає підказку `"default"`, і її можна відрізнити. `==` із примітивом теж кине помилку.

36. Один з розв'язків:

   ```js
   const a = [1, 2];
   a.join = a.shift;
   console.log(a == 1 && a == 2);
   ```

   ```text
   true
   ```
   `toString` масиву кличе `join`, а його підмінено на `shift`.

37. `[ 'number1', 1, 1, 3, 2 ]` — в останньому два мінуси взаємно знищились.

38. `[ 1, 0, 4 ]` — праві частини не обчислено жодного разу.

39. `[ 16, 6 ]` — `5 * 2`, а друге `i` вже 6.

40. `[ undefined, undefined, undefined, undefined ]` — після порожнього `address` решту ланцюга пропущено.

41. `[ 3, 3 ]` — кома обчислює все і повертає останнє.

42. `===` сильніший: виходить `flags & true`, тобто перевірка першого розряду. Треба `(flags & 4) === 4`.

43. `3` — усі прочитали `total` як 0 до очікування. Останній запис переміг. Спершу `const v = await x`, потім `total += v`.

44. Один з розв'язків:

   ```js
   const parseCount = (text) => {
     const t = String(text).trim();
     if (!/^\d+$/.test(t)) return null;
     const n = Number(t);
     return Number.isSafeInteger(n) ? n : null;
   };
   console.log(["12", " 7 ", "", "-1", "1.5", "1e3", "0x10", "99999999999999999999"].map(parseCount));
   ```

   ```text
   [
     12,   7,    null,
     null, null, null,
     null, null
   ]
   ```

45. Один з розв'язків:

   ```js
   const parseFlag = (text, fallback = false) => {
     const t = text?.trim().toLowerCase();
     if (["1", "true", "yes", "on"].includes(t)) return true;
     if (["0", "false", "no", "off"].includes(t)) return false;
     return fallback;
   };
   console.log(["true", "false", "0", "ON", undefined, ""].map((x) => parseFlag(x)));
   ```

   ```text
   [ true, false, false, true, false, false ]
   ```
   `Boolean("false")` — істина, тож без таблиці слів не обійтися.

46. Один з розв'язків:

   ```js
   const typeOf = (x) => {
     if (x === null) return "null";
     if (Number.isNaN(x)) return "nan";
     if (typeof x !== "object") return typeof x;
     return Object.prototype.toString.call(x).slice(8, -1).toLowerCase();
   };
   console.log([null, NaN, [], new Date(), {}, 1, /a/, new Map(), () => {}].map(typeOf));
   ```

   ```text
   [
     'null',     'nan',
     'array',    'date',
     'object',   'number',
     'regexp',   'map',
     'function'
   ]
   ```

47. Один з розв'язків:

   ```js
   const sortNumeric = (list) =>
     list.toSorted((a, b) => {
       const [x, y] = [Number(a), Number(b)];
       if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) - Number.isNaN(y);
       return x - y;
     });
   console.log(sortNumeric(["10", "b", "9", "1", "a"]));
   ```

   ```text
   [ '1', '9', '10', 'b', 'a' ]
   ```
   Без перевірки порівняння повертало б `NaN`, і порядок був би довільний.

48. Один з розв'язків:

   ```js
   const is = (a, b) => (a === b ? a !== 0 || 1 / a === 1 / b : a !== a && b !== b);
   console.log(is(NaN, NaN), is(0, -0), is(-0, -0), is("a", "a"), is({}, {}));
   ```

   ```text
   true false true true false
   ```
   `1 / -0` — це `-Infinity`; а не рівне собі лише `NaN`.

49. Один з розв'язків:

   ```js
   const readForm = ({ age, name }) => ({
     age: age.trim() === "" ? null : Number(age),
     name: name.trim(),
   });
   console.log(readForm({ age: "", name: " Ann " }), readForm({ age: "30", name: "Bo" }));
   ```

   ```text
   { age: null, name: 'Ann' } { age: 30, name: 'Bo' }
   ```

50. Один з розв'язків:

   ```js
   console.log(+(+!![] + [+[]]));
   ```

   ```text
   10
   ```
   `+!![]` — 1, `[+[]]` — `[0]`; число з масивом склеїлося в `"10"`, а зовнішній плюс зробив число.

51. Шаблон приймає будь-який тип, і результат завжди рядок. Для `*` тип операндів мусить бути числовим. Щоб ловити `[object Object]` у шаблонах, вмикають правило лінтера `restrict-template-expressions`.

52. Перетворення губить межі й типи: `("1:2", 3)` і `(1, "2:3")` дають `1:2:3`, а `null` і `"null"` — однакові. Надійніше `JSON.stringify([a, b])` або вкладений `Map`.
