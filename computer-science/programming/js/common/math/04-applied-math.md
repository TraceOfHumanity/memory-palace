# Прикладна математика в коді

У `Math` є косинус, але немає медіани. Є логарифм, але немає «чи влучив курсор у многокутник», «скільки платити щомісяця» і «де функція перетинає нуль». Ця нотатка заповнює проміжок між вбудованими функціями й справжніми задачами: статистика, відсотки, плавний рух, кути, вектори, матриці, геометрія, чисельні методи. Щоразу два запитання: **яка ідея** стоїть за формулою і **де вона ламається** на комп'ютері.

Пов'язані нотатки: [01-math-object.md](01-math-object.md) (`clamp`, `lerp`, `mod`, `atan2`), [02-floating-point-and-precision.md](02-floating-point-and-precision.md), [03-random-numbers.md](03-random-numbers.md), [алгоритм Евкліда](../../../../algorithms/math/euclid-gcd.md), [решето](../../../../algorithms/math/sieve.md), [швидке піднесення до степеня](../../../../algorithms/math/fast-exponentiation.md).

## 1. Від формули до коду

| Запис | Читається | Код |
|---|---|---|
| Σ xᵢ | сума всіх | `xs.reduce((s, x) => s + x, 0)` |
| Π xᵢ | добуток усіх | `xs.reduce((p, x) => p * x, 1)` |
| Σ від i = 1 до n | сума за лічильником | `for (let i = 1; i <= n; i++)` |
| \|x\| | модуль | `Math.abs(x)` |
| ⌊x⌋, ⌈x⌉ | униз, угору | `Math.floor(x)`, `Math.ceil(x)` |
| a mod n | остача без мінуса | `((a % n) + n) % n` |
| {a якщо …; b інакше} | частинами | `cond ? a : b` |
| x̄, σ | середнє, відхилення | розділ 4 |
| f′(x) | похідна, швидкість зміни | розділ 9 |
| ∫ f dx | площа під графіком | розділ 9 |

Порядок роботи завжди той самий: порахувати **один приклад руками** → написати код → звірити → перевірити краї (порожній масив, нуль, від'ємне, дуже велике).

## 2. Цілі числа: подільність і комбінаторика

```js
const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const lcm = (a, b) => (a === 0 || b === 0 ? 0 : Math.abs(a / gcd(a, b)) * Math.abs(b));
const isPrime = (n) => {
  if (!Number.isSafeInteger(n) || n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
};
const factorize = (n) => {
  const factors = [];
  for (let d = 2; d * d <= n; d++) while (n % d === 0) {
    factors.push(d);
    n /= d;
  }
  if (n > 1) factors.push(n);
  return factors;
};
const choose = (n, k) => {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) result = (result * (n - i + 1)) / i;
  return result;
};
const factorial = (n) => (n <= 1 ? 1 : n * factorial(n - 1));

console.log(gcd(1920, 1080), 1920 / gcd(1920, 1080), 1080 / gcd(1920, 1080), lcm(4, 6));
console.log([1, 2, 91, 97].map(isPrime), factorize(360));
console.log(choose(5, 2), choose(52, 5), factorial(5), factorial(170), factorial(171));
console.log(factorial(20) / factorial(18), choose(200, 100) > 1e58, factorial(200) / factorial(100) ** 2);
```

```text
▶ 120 16 9 12
▶ [ false, true, false, true ] [ 2, 2, 2, 3, 3, 5 ]
▶ 10 2598960 120 7.257415615307994e+306 Infinity
▶ 380 true NaN
```

- `gcd` скорочує дроби й знаходить співвідношення сторін екрана (16 : 9).
- Дільники шукають лише до √n: якщо n = a · b, то менший із них не більший за √n.
- **Не рахуйте C(n, k) через факторіали:** вони переповнюються, хоча відповідь поміщається. Множте й діліть по черзі: після кожного кроку результат цілий.
- Понад 2⁵³ цілі вже наближені: потрібні точні — беріть `BigInt`.

```js
const modPow = (base, exponent, mod) => {
  let result = 1n;
  for (base %= mod; exponent > 0n; exponent >>= 1n) {
    if (exponent & 1n) result = (result * base) % mod;
    base = (base * base) % mod;
  }
  return result;
};
const digitSum = (n) => [...String(Math.abs(n))].reduce((s, d) => s + Number(d), 0);

console.log(modPow(3n, 1000n, 7n), Number(3n ** 1000n % 7n), 3 ** 1000 % 7);
console.log(digitSum(2024), (255).toString(2), parseInt('ff', 16));
```

```text
▶ 4n 4 NaN
▶ 8 11111111 255
```

## 3. Відсотки й гроші

Відсоток — це **множник**. «+20 %» — помножити на 1,2; «−20 %» — на 0,8. Звідси видно, чому подорожчання на 20 % і знижка на 20 % не скасовують одне одного: 1,2 · 0,8 = 0,96.

```js
const percentOf = (part, whole) => (part / whole) * 100;
const change = (from, to) => ((to - from) / Math.abs(from)) * 100;
const compound = (sum, yearly, years, perYear = 12) => sum * (1 + yearly / perYear) ** (perYear * years);
const payment = (sum, yearly, months) => {
  const r = yearly / 12;
  return r === 0 ? sum / months : (sum * r) / -Math.expm1(-months * Math.log1p(r));
};
const averageGrowth = (from, to, years) => ((to / from) ** (1 / years) - 1) * 100;

console.log(percentOf(30, 120), change(50, 60), change(60, 50).toFixed(2));
console.log(compound(1000, 0.12, 1).toFixed(2), compound(1000, 0.12, 1, 1).toFixed(2));
console.log(payment(100000, 0.12, 24).toFixed(2), (payment(100000, 0.12, 24) * 24 - 100000).toFixed(2));
console.log(averageGrowth(100, 400, 2), (0.5 * 1.8 - 1).toFixed(2));
```

```text
▶ 25 20 -16.67
▶ 1126.83 1120.00
▶ 4707.35 12976.33
▶ 100 -0.10
```

- **Відсотки й відсоткові пункти.** Ставка зросла з 10 % до 12 %: на 2 **пункти**, або на 20 **відсотків**.
- **Середній ріст — геометричний.** Спершу −50 %, потім +80 %: середнє арифметичне +15 %, а насправді лишилося 90 %.
- `log1p` і `expm1` бережуть точність за малих ставок. Самі гроші зберігайте в копійках — [02-floating-point-and-precision.md](02-floating-point-and-precision.md), розділ 7.

## 4. Статистика

```js
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const quantile = (xs, q) => {
  const sorted = [...xs].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low);
};
const median = (xs) => quantile(xs, 0.5);
const variance = (xs, sample = true) => {
  const m = mean(xs);
  return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - (sample ? 1 : 0));
};
const deviation = (xs, sample) => Math.sqrt(variance(xs, sample));

const salaries = [20, 22, 23, 25, 210];
console.log(mean(salaries), median(salaries), quantile(salaries, 0.95).toFixed(1));
const marks = [2, 4, 4, 4, 5, 5, 7, 9];
console.log(mean(marks), deviation(marks, false), deviation(marks).toFixed(3));
console.log(mean([]), median([]));
```

```text
▶ 60 23 173.0
▶ 5 2 2.138
▶ NaN NaN
```

| Міра | Відповідає на питання | Боїться викидів |
|---|---|---|
| **Середнє** | скільки дістанеться кожному, якщо поділити порівну | так |
| **Медіана** | хто стоїть посередині ряду | ні |
| **Стандартне відхилення** | на скільки звичайно відхиляються від середнього | так |
| **95-й перцентиль** | гірше, ніж так, буває у 5 % випадків | ні |

Одна зарплата 210 потягнула середнє до 60, а медіана лишилася чесною. Тому швидкість сайтів міряють перцентилями: середнє ховає тих, хто чекає найдовше.

**Ділити на n чи n − 1?** Маєте **всіх** — на n. Маєте **вибірку** — на n − 1: середнє пораховане з тих самих чисел, тож вони до нього трохи ближчі, ніж до справжнього.

**`sort()` без функції** сортує як рядки: `[10, 9, 1].sort()` дасть `[1, 10, 9]`, і медіана буде хибною.

### 4.1. Потоком: алгоритм Велфорда

Мільйони вимірювань не варто тримати в пам'яті. Середнє можна **підправляти**: зсунути на частку різниці.

```js
const createStats = () => {
  let n = 0;
  let mean = 0;
  let squares = 0;
  return {
    add(x) {
      n++;
      const delta = x - mean;
      mean += delta / n;
      squares += delta * (x - mean);
      return this;
    },
    get mean() { return mean; },
    get variance() { return squares / (n - 1); },
  };
};
const values = [1e9 + 4, 1e9 + 7, 1e9 + 13, 1e9 + 16];
const stats = createStats();
values.forEach((x) => stats.add(x));

const naive = (values.reduce((s, x) => s + x * x, 0) - values.reduce((s, x) => s + x, 0) ** 2 / 4) / 3;
console.log(stats.mean, stats.variance, naive);
```

```text
▶ 1000000010 30 -170.66666666666666
```

Шкільна формула «середнє квадратів мінус квадрат середнього» математично правильна, а на комп'ютері **провалилася**: відняли два величезні майже однакові числа, і вцілілі цифри — саме похибка. Це **втрата значущості**.

### 4.2. Зв'язок і пряма

```js
const linear = (points) => {
  const n = points.length;
  const mx = points.reduce((s, [x]) => s + x, 0) / n;
  const my = points.reduce((s, [, y]) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of points) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r: sxy / Math.sqrt(sxx * syy) };
};
const { slope, intercept, r } = linear([[1, 3], [2, 5], [3, 6], [4, 9]]);
console.log(slope.toFixed(2), intercept.toFixed(2), r.toFixed(3), (slope * 5 + intercept).toFixed(1));
console.log(linear([[-2, 4], [-1, 1], [0, 0], [1, 1], [2, 4]]).r);
```

```text
▶ 1.90 1.00 0.981 10.5
▶ 0
```

`r` від −1 до 1 показує, наскільки точки лягають на **пряму**. Другий приклад — точна парабола, а `r = 0`: зв'язок є, але не прямий. І пам'ятайте: кореляція не означає причини.

## 5. Плавний рух

`lerp(a, b, t)` проводить від `a` до `b`, поки `t` іде від 0 до 1. **Easing** змінює не шлях, а **розклад**: замість `t` підставляють `f(t)`, де f(0) = 0 і f(1) = 1.

```js
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = (t) => t ** 3;
const easeOut = (t) => 1 - (1 - t) ** 3;
const smoothstep = (t) => t * t * (3 - 2 * t);
const show = (f) => [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(lerp(0, 100, f(t)))).join(' ');
console.log(show((t) => t));
console.log(show(easeIn));
console.log(show(easeOut));
console.log(show(smoothstep));

const bezier = (p, t) => {
  let points = p;
  while (points.length > 1) points = points.slice(1).map((q, i) => [lerp(points[i][0], q[0], t), lerp(points[i][1], q[1], t)]);
  return points[0];
};
console.log(bezier([[0, 0], [0, 10], [10, 10], [10, 0]], 0.5));
```

```text
▶ 0 25 50 75 100
▶ 0 2 13 42 100
▶ 0 58 88 98 100
▶ 0 16 50 84 100
▶ [ 5, 7.5 ]
```

Крива Безьє — це **lerp із lerp-ів**: беремо точку на кожному відрізку, з'єднуємо, повторюємо, доки лишиться одна.

**Пастка кадрів.** «Щокадру проходь 10 % відстані» рухається на екрані 120 Гц удвічі швидше, ніж на 60 Гц. Частку треба рахувати від **часу**:

```js
const wrong = (fps) => {
  let x = 0;
  for (let i = 0; i < fps / 2; i++) x += (100 - x) * 0.1;
  return x.toFixed(2);
};
const right = (fps, speed = 6) => {
  let x = 0;
  for (let i = 0; i < fps / 2; i++) x += (100 - x) * -Math.expm1(-speed / fps);
  return x.toFixed(2);
};
console.log(wrong(60), wrong(120));
console.log(right(60), right(120));
```

```text
▶ 95.76 99.82
▶ 95.02 95.02
```

## 6. Кути

Кути живуть на **колі**, а числа — на прямій: 359° і 1° поруч, хоча різниця чисел 358.

```js
const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;
const turn = (from, to) => mod(to - from + 180, 360) - 180;
const meanAngle = (degrees) => {
  const x = degrees.reduce((s, d) => s + Math.cos((d * TAU) / 360), 0);
  const y = degrees.reduce((s, d) => s + Math.sin((d * TAU) / 360), 0);
  return mod((Math.atan2(y, x) * 360) / TAU, 360);
};
console.log(turn(350, 10), turn(10, 350), turn(0, 180));
console.log((350 + 10) / 2, Math.round(meanAngle([350, 30])));

const onCircle = (count, radius) => Array.from({ length: count }, (_, i) => {
  const angle = (i / count) * TAU - Math.PI / 2;
  return [Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius)];
});
console.log(onCircle(4, 100));
```

```text
▶ 20 -20 -180
▶ 180 10
▶ [ [ 0, -100 ], [ 100, 0 ], [ 0, 100 ], [ -100, 0 ] ]
```

- Середнє кутів рахують через **напрямки**: складають одиничні вектори.
- На екрані вісь y дивиться **вниз**, тому додатний кут повертає за годинниковою стрілкою, а «дванадцята година» — це −90°.

## 7. Вектори

Вектор — «стільки вправо, стільки вгору». Дві операції дають майже все:

- **скалярний добуток** `a · b` — наскільки вектори дивляться **в один бік**: більше нуля — разом, 0 — прямий кут, менше — урізнобіч;
- **векторний добуток** (у площині — число) — з якого **боку** лежить `b` від `a`; його модуль — площа паралелограма.

```js
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const scale = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const length = (a) => Math.hypot(...a);
const normalize = (a) => (length(a) === 0 ? [0, 0] : scale(a, 1 / length(a)));
const angleBetween = (a, b) => (Math.atan2(Math.abs(cross(a, b)), dot(a, b)) * 180) / Math.PI;
const reflect = (v, normal) => sub(v, scale(normal, 2 * dot(v, normal)));

console.log(dot([1, 0], [0, 5]), cross([1, 0], [0, 5]), normalize([3, 4]));
console.log(angleBetween([1, 0], [1, 1]), reflect([3, -2], [0, 1]));

const canSee = (guard, looking, target, fov) => angleBetween(looking, sub(target, guard)) <= fov / 2;
console.log(canSee([0, 0], [1, 0], [5, 2], 60), canSee([0, 0], [1, 0], [-5, 0], 60));
```

```text
▶ 0 5 [ 0.6000000000000001, 0.8 ]
▶ 45 [ 3, 2 ]
▶ true false
```

Нульовий вектор не має напрямку: ділення на довжину дало б `NaN`, який мовчки отруїть усі подальші обчислення. Кут зручніше брати через `atan2`, а не `acos`: похибка може дати `acos(1.0000000000000002)`, тобто `NaN`.

## 8. Матриці: повороти й зсуви

Матриця — **запис перетворення**, а множення матриць — «зроби одне, потім друге». Зсув у площині записують матрицею 3×3, додавши до точки третю координату 1.

```js
const multiply = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, x, k) => s + x * B[k][j], 0)));
const translate = (x, y) => [[1, 0, x], [0, 1, y], [0, 0, 1]];
const scale = (k) => [[k, 0, 0], [0, k, 0], [0, 0, 1]];
const rotate = (degrees) => {
  const t = (degrees * Math.PI) / 180;
  return [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
};
const apply = (M, [x, y]) => multiply(M, [[x], [y], [1]]).slice(0, 2).map(([v]) => Math.round(v * 1e9) / 1e9);

const moveThenRotate = multiply(rotate(90), translate(10, 0));
const rotateThenMove = multiply(translate(10, 0), rotate(90));
console.log(apply(moveThenRotate, [1, 0]), apply(rotateThenMove, [1, 0]));

const zoomAt = ([x, y], k) => multiply(translate(x, y), multiply(scale(k), translate(-x, -y)));
console.log(apply(zoomAt([100, 50], 2), [100, 50]), apply(zoomAt([100, 50], 2), [110, 50]));
```

```text
▶ [ 0, 11 ] [ 10, 1 ]
▶ [ 100, 50 ] [ 120, 50 ]
```

Читають **справа наліво**: ближча до точки матриця діє першою. Порядок важливий: «крокни й повернися» — не те саме, що «повернися й крокни». Останній рядок — прийом «масштаб навколо курсора»: перенести точку в початок, збільшити, повернути назад. Так само працює CSS `transform` і `DOMMatrix`.

## 9. Геометрія на екрані

```js
const clamp = (x, low, high) => Math.min(Math.max(x, low), high);
const toSegment = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const square = dx * dx + dy * dy;
  const t = square === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / square, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const circleRect = (c, r) => Math.hypot(c.x - clamp(c.x, r.x, r.x + r.w), c.y - clamp(c.y, r.y, r.y + r.h)) <= c.r;
const area = (polygon) => Math.abs(polygon.reduce((s, [x, y], i) => {
  const [nx, ny] = polygon[(i + 1) % polygon.length];
  return s + x * ny - nx * y;
}, 0)) / 2;
const inside = ([px, py], polygon) => {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) result = !result;
  }
  return result;
};

const arrow = [[0, 0], [10, 5], [0, 10], [4, 5]];
console.log(toSegment([5, 5], [0, 0], [10, 0]), toSegment([13, 4], [0, 0], [10, 0]));
console.log(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 }), circleRect({ x: 13, y: 14, r: 5 }, { x: 0, y: 0, w: 10, h: 10 }));
console.log(area(arrow), inside([6, 5], arrow), inside([2, 5], arrow));

const haversine = ([lat1, lon1], [lat2, lon2], radius = 6371) => {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
};
console.log(Math.round(haversine([50.45, 30.52], [49.84, 24.03])));
```

```text
▶ 5 5
▶ true true
▶ 30 true false
▶ 467
```

- **Прямокутники** перетинаються, якщо перетинаються їхні тіні на **обох** осях.
- **Коло й прямокутник:** `clamp` знаходить найближчу точку прямокутника; лишається порівняти відстань.
- **Точка в многокутнику:** пустіть промінь праворуч і порахуйте перетини зі сторонами. Непарно — усередині. Кожен перетин — це «увійшов» або «вийшов».
- **Відстань на кулі** (км, Київ — Львів) рахує формула гаверсинусів: градус довготи біля полюса коротший, тож Піфагор за градусами бреше.

Порівнюєте лише, що ближче? Порівнюйте **квадрати** відстаней: корінь не потрібен.

## 10. Чисельні методи

Коли формули для відповіді немає, до неї **підбираються**.

```js
const bisect = (f, low, high, eps = 1e-12) => {
  if (f(low) * f(high) > 0) throw new RangeError('same sign');
  while (high - low > eps) {
    const middle = (low + high) / 2;
    if (middle === low || middle === high) break;
    if (f(low) * f(middle) <= 0) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
};
const derivative = (f, x, h = 1e-5) => (f(x + h) - f(x - h)) / (2 * h);
const newton = (f, x, steps = 50) => {
  for (let i = 0; i < steps; i++) {
    const next = x - f(x) / derivative(f, x);
    if (Math.abs(next - x) <= 1e-12 * Math.max(1, Math.abs(next))) return next;
    x = next;
  }
  throw new Error('no convergence');
};
const integrate = (f, a, b, n = 1000) => {
  const h = (b - a) / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) sum += f(a + i * h) * (i % 2 ? 4 : 2);
  return (sum * h) / 3;
};

const f = (x) => Math.cos(x) - x;
console.log(bisect(f, 0, 1).toFixed(10), newton(f, 1).toFixed(10));
console.log(integrate(Math.sin, 0, Math.PI).toFixed(10));
for (const h of [1e-1, 1e-5, 1e-13]) console.log(h, Math.abs(derivative(Math.exp, 1, h) - Math.E).toExponential(0));
```

```text
▶ 0.7390851332 0.7390851332
▶ 2.0000000000
▶ 0.1 5e-3
▶ 0.00001 6e-11
▶ 1e-13 5e-4
```

| Метод | Ідея | Ціна |
|---|---|---|
| **Половинний поділ** | корінь між точками з різними знаками; щоразу ділимо навпіл | надійно, +1 двійкова цифра за крок |
| **Ньютон** | котимося дотичною до осі | кількість правильних цифр подвоюється, але може втекти |
| **Сімпсон** | замінити криву дужками парабол | `n` має бути парним |

**Менший крок — не завжди точніше.** За h = 10⁻¹³ похідна гірша, ніж за 10⁻⁵: віднімаємо майже рівні числа. Та сама втрата значущості чатує в квадратному рівнянні:

```js
const school = (a, b, c) => {
  const d = Math.sqrt(b * b - 4 * a * c);
  return [(-b + d) / (2 * a), (-b - d) / (2 * a)];
};
const stable = (a, b, c) => {
  const d = Math.sqrt(b * b - 4 * a * c);
  const q = -(b + (b < 0 ? -d : d)) / 2;
  return [c / q, q / a];
};
console.log(school(1, 1e9, 1));
console.log(stable(1, 1e9, 1));
```

```text
▶ [ 0, -1000000000 ]
▶ [ -1e-9, -1000000000 ]
```

Рівняння x² + 10⁹x + 1 = 0 має корінь близько −10⁻⁹, а шкільна формула дала 0. Другий спосіб уникає віднімання й бере другий корінь із теореми Вієта: x₁ · x₂ = c / a. (Для b = c = 0 потрібна окрема перевірка: q = 0.)

## 11. Сітки, сторінки, індекси

```js
const pages = (total, size) => Math.ceil(total / size);
const page = (list, number, size) => list.slice((number - 1) * size, number * size);
const toCell = (index, columns) => [Math.floor(index / columns), index % columns];
const toIndex = (row, column, columns) => row * columns + column;
const next = (index, step, length) => (((index + step) % length) + length) % length;
const range = (start, stop, step = 1) => Array.from({ length: Math.max(0, Math.ceil((stop - start) / step)) }, (_, i) => start + i * step);

console.log(pages(101, 10), page(range(1, 26), 3, 10), pages(0, 10));
console.log(toCell(7, 3), toIndex(2, 1, 3), next(0, -1, 5));
console.log(range(0, 1, 0.25), range(0, 0.5, 0.1));
```

```text
▶ 11 [ 21, 22, 23, 24, 25 ] 0
▶ [ 2, 1 ] 7 4
▶ [ 0, 0.25, 0.5, 0.75 ] [ 0, 0.1, 0.2, 0.30000000000000004, 0.4 ]
```

У `range` число рахують як `start + i * step`, а не додають `step` щоразу: інакше похибка накопичується.

## 12. Точна сума

`Math.sumPrecise(iterable)` (ES2026) додає так, ніби похибок немає, і округлює лише **один раз** наприкінці. У Chrome вона вже є, у Node.js 24 ще ні, тому з перевіркою:

```js
const kahan = (xs) => {
  let sum = 0;
  let lost = 0;
  for (const x of xs) {
    const next = sum + x;
    lost += Math.abs(sum) >= Math.abs(x) ? sum - next + x : x - next + sum;
    sum = next;
  }
  return sum + lost;
};
const sum = (xs) => (Math.sumPrecise ? Math.sumPrecise(xs) : kahan(xs));

const xs = [1e20, 0.1, -1e20];
console.log(xs.reduce((s, x) => s + x, 0), sum(xs));
console.log([0.1, 0.2, 0.3].reduce((s, x) => s + x, 0), sum([0.1, 0.2, 0.3]));
```

```text
▶ 0 0.1
▶ 0.6000000000000001 0.6
```

## Кілька способів зрозуміти

- **Відсоток — множник**, а не доданок: ланцюжок змін перемножують.
- **Середнє — точка рівноваги** лінійки з гирями, **медіана** — людина посередині черги.
- **Easing — розклад потяга:** рейки ті самі, швидкість різна.
- **Скалярний добуток — згода**, векторний — «ліворуч чи праворуч».
- **Матриця — рецепт дії**, добуток — два рецепти поспіль.
- **Чисельний метод — гра «тепло — холодно»**: відповідь не виводять, а звужують.

## Ключовий приклад: √2 без `Math.sqrt` — трьома способами

```js
let low = 1;
let high = 2;
let steps = 0;
while (high - low > 1e-15) {
  const middle = (low + high) / 2;
  if (middle === low || middle === high) break;
  if (middle * middle < 2) low = middle;
  else high = middle;
  steps++;
}
console.log('bisection', low.toFixed(15), steps);

let x = 1;
steps = 0;
while (Math.abs(x * x - 2) > 1e-15) {
  x = (x + 2 / x) / 2;
  steps++;
  if (steps === 20) break;
}
console.log('newton   ', x.toFixed(15), steps);

const isqrt = (n) => {
  let r = n;
  for (let next = (r + 1n) / 2n; next < r; next = (r + n / r) / 2n) r = next;
  return r;
};
console.log('bigint   ', `1.${String(isqrt(2n * 10n ** 80n)).slice(1)}`);
```

```text
▶ bisection 1.414213562373095 50
▶ newton    1.414213562373095 5
▶ bigint    1.4142135623730950488016887242096980785696
```

**Спосіб 1 — ділити навпіл** ✓. Корінь між 1 і 2; щокроку відкидаємо половину. Просто й надійно.

**Спосіб 2 — Ньютон** ✓. Якщо x завеликий, то 2/x замалий, а істина посередині. Помітно менше кроків. Умова «різниця менша за 10⁻¹⁵» може не настати ніколи через сітку чисел, тому потрібне й обмеження кількості.

**Спосіб 3 — цілі** ✓. √2 · 10⁴⁰ = √(2 · 10⁸⁰): рахуємо в `BigInt` і ставимо кому. 40 правильних цифр.

**Урок:** точність обмежує не метод, а **числа**, якими рахують. Хочете більше цифр — змініть подання, а не кількість кроків.

## Передбачте

1. Ціну підняли на 50 %, потім знизили на 50 %. Стало дорожче чи дешевше? 2. Середнє масиву — 10, додали ще одне число 10. Що стане з середнім і з відхиленням? 3. `choose(1000, 500)` через факторіали: що вийде?

*Міркування:* 1 — дешевше на чверть: 1,5 · 0,5 = 0,75. 2 — середнє те саме, відхилення зменшиться (якщо не було нулем). 3 — `NaN`: `Infinity / Infinity`.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Медіана після `sort()` без функції | `sort((a, b) => a - b)` на копії |
| Середнє порожнього масиву | перевірити довжину: `0 / 0` — `NaN` |
| Середнє кутів як чисел | через `sin`, `cos`, `atan2` |
| `x += (target - x) * 0.1` щокадру | частка від часу: `1 - exp(-k * dt)` |
| `Math.acos(dot)` без обмеження | `atan2(cross, dot)` |
| Відсотки додають | множники перемножують |
| Нескінченний цикл до `eps` | обмежити кількість кроків |
| Дисперсія через різницю квадратів | від середнього або Велфорд |

## Шпаргалка

```js
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const smoothstep = (t) => t * t * (3 - 2 * t);
const turn = (from, to) => ((((to - from + 180) % 360) + 360) % 360) - 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const pages = (total, size) => Math.ceil(total / size);
const compound = (sum, rate, periods) => sum * (1 + rate) ** periods;
```

---

## Задачі для закріплення

50 задач від простих до складних. Спершу дайте відповідь, потім запустіть.

### Рівень 1. Основи

**1.** Сума чисел масиву.

```js
console.log([1, 2, 3, 4].reduce((s, x) => s + x, 0));
```

**2.** Добуток. Яке початкове значення?

```js
console.log([2, 3, 4].reduce((p, x) => p * x, 1));
```

**3.** Сума від 1 до 100 без циклу.

```js
console.log((100 * 101) / 2);
```

**4.** 30 — це скільки відсотків від 120?

```js
console.log((30 / 120) * 100);
```

**5.** Ціна 200, знижка 15 %.

```js
console.log(200 * 0.85);
```

**6.** Скільки сторінок по 10 для 101 запису?

```js
console.log(Math.ceil(101 / 10));
```

**7.** Чи ділиться число на 3?

```js
console.log([9, 10].map((n) => n % 3 === 0));
```

**8.** Рядок і стовпець для індексу 7 у сітці з 3 стовпців.

```js
console.log(Math.floor(7 / 3), 7 % 3);
```

**9.** Середина між 10 і 20.

```js
console.log((10 + 20) / 2);
```

**10.** Відстань між (0, 0) і (6, 8).

```js
console.log(Math.hypot(6, 8));
```

### Рівень 2. Відсотки й статистика

**11.** +20 %, потім −20 %: скільки лишилося від 100?

```js
console.log((100 * 1.2 * 0.8).toFixed(2));
```

**12.** Було 80, стало 100. Зміна у відсотках?

```js
console.log(((100 - 80) / 80) * 100);
```

**13.** Ціна зі знижкою 20 % — 160. Якою була?

```js
console.log(160 / 0.8);
```

**14.** 1000 під 10 % річних на 3 роки, щороку.

```js
console.log((1000 * 1.1 ** 3).toFixed(2));
```

**15.** Медіана `[7, 1, 3]`.

```js
console.log([7, 1, 3].sort((a, b) => a - b)[1]);
```

**16.** Медіана `[4, 1, 3, 2]`.

```js
const s = [4, 1, 3, 2].sort((a, b) => a - b);
console.log((s[1] + s[2]) / 2);
```

**17.** Що станеться з медіаною `[10, 9, 1]` після `sort()` без функції?

```js
console.log([10, 9, 1].sort()[1]);
```

**18.** Мода.

```js
const mode = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0][0]; };
console.log(mode([1, 3, 3, 2, 3, 2]));
```

**19.** Середнє зважене: 90 з вагою 3 і 60 з вагою 1.

```js
console.log((90 * 3 + 60 * 1) / (3 + 1));
```

**20.** Ставка зросла з 4 % до 5 %. На скільки пунктів і відсотків?

### Рівень 3. Геометрія й рух

**21.** Кут 90° у радіанах.

```js
console.log((90 * Math.PI) / 180);
```

**22.** Найкоротший поворот від 350° до 10°.

```js
console.log(((((10 - 350 + 180) % 360) + 360) % 360) - 180);
```

**23.** Чи перпендикулярні (2, 3) і (−3, 2)?

```js
console.log(2 * -3 + 3 * 2 === 0);
```

**24.** Одиничний вектор для (0, −5).

```js
const [x, y] = [0, -5];
console.log([x / Math.hypot(x, y), y / Math.hypot(x, y)]);
```

**25.** `smoothstep(0.5)`?

```js
console.log(((t) => t * t * (3 - 2 * t))(0.5));
```

**26.** Площа трикутника (0,0), (4,0), (0,3).

```js
console.log(Math.abs(4 * 3 - 0 * 0) / 2);
```

**27.** Чи перетинаються кола (0,0,r=3) і (4,0,r=2)?

```js
console.log(Math.hypot(4, 0) <= 3 + 2);
```

**28.** Вписати зображення 1920×1080 у 800×800 зі збереженням пропорцій.

```js
const k = Math.min(800 / 1920, 800 / 1080);
console.log(Math.round(1920 * k), Math.round(1080 * k));
```

**29.** Перетворіть 0–1023 на 0–5.

```js
console.log(((512 / 1023) * 5).toFixed(2));
```

**30.** Чому `x += (goal - x) * 0.1` щокадру — помилка?

### Рівень 4. Напишіть

**31.** `gcd(a, b)`.

```js
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
console.log(gcd(48, 36));
```

**32.** `isPrime(n)` до √n.

```js
const isPrime = (n) => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
console.log([1, 2, 9, 13].map(isPrime));
```

**33.** Перші 8 чисел Фібоначчі.

```js
const fib = [0, 1];
while (fib.length < 8) fib.push(fib.at(-1) + fib.at(-2));
console.log(fib.join(' '));
```

**34.** Число в римський запис.

```js
const roman = (n) => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
console.log(roman(2026));
```

**35.** Стандартне відхилення `[2, 4, 4, 4, 5, 5, 7, 9]` для всієї сукупності.

```js
const xs = [2, 4, 4, 4, 5, 5, 7, 9];
const m = xs.reduce((s, x) => s + x) / xs.length;
console.log(Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length));
```

**36.** Ковзне середнє з вікном 3.

```js
const moving = (xs, k) => xs.slice(k - 1).map((_, i) => xs.slice(i, i + k).reduce((s, x) => s + x) / k);
console.log(moving([1, 2, 3, 4, 8], 3));
```

**37.** Нормалізуйте до 0…1.

```js
const norm = (xs) => { const low = Math.min(...xs); const high = Math.max(...xs); return xs.map((x) => (high === low ? 0 : (x - low) / (high - low))); };
console.log(norm([10, 15, 20]));
```

**38.** Добуток матриць 2×2.

```js
const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
console.log(JSON.stringify(mul([[1, 2], [3, 4]], [[0, 1], [1, 0]])));
```

**39.** Транспонуйте.

```js
const t = (A) => A[0].map((_, j) => A.map((r) => r[j]));
console.log(JSON.stringify(t([[1, 2, 3], [4, 5, 6]])));
```

**40.** Обчисліть многочлен `[2, 3, 5]` (2x² + 3x + 5) у точці 2 схемою Горнера.

```js
console.log([2, 3, 5].reduce((s, c) => s * 2 + c, 0));
```

### Рівень 5. Складніші

**41.** C(50, 25) без факторіалів.

```js
let r = 1;
for (let i = 1; i <= 25; i++) r = (r * (50 - i + 1)) / i;
console.log(r);
```

**42.** Скільки нулів наприкінці 100!?

```js
let zeros = 0;
for (let p = 5; p <= 100; p *= 5) zeros += Math.floor(100 / p);
console.log(zeros);
```

**43.** Остання цифра 7^2026.

```js
console.log(7n ** 2026n % 10n);
```

**44.** π методом Лейбніца, 1 000 000 доданків: скільки знаків правильні?

```js
let p = 0;
for (let i = 0; i < 1e6; i++) p += (i % 2 ? -4 : 4) / (2 * i + 1);
console.log(p.toFixed(7), Math.PI.toFixed(7));
```

**45.** Корінь x³ = 20 Ньютоном.

```js
let x = 3;
for (let i = 0; i < 20; i++) x -= (x ** 3 - 20) / (3 * x * x);
console.log(x.toFixed(6), Math.cbrt(20).toFixed(6));
```

**46.** Площа під x² від 0 до 3 методом прямокутників.

```js
let area = 0;
for (let i = 0; i < 1000; i++) area += ((i + 0.5) * 0.003) ** 2 * 0.003;
console.log(area.toFixed(4));
```

**47.** За скільки років подвоїться сума під 7 %?

```js
console.log((Math.log(2) / Math.log(1.07)).toFixed(2));
```

**48.** Об'єднайте середні двох груп: 10 осіб із 80 та 30 осіб із 60.

```js
console.log((10 * 80 + 30 * 60) / 40);
```

**49.** Чому `r = 0` не означає «зв'язку немає»?

**50.** Чому похідна з кроком 10⁻¹⁵ гірша, ніж із 10⁻⁵?

### Відповіді

1. `10`
2. `24` — початок — 1
3. `5050`
4. `25`
5. `170`
6. `11`
7. `[ true, false ]`
8. `2 1`
9. `15`
10. `10`
11. `96.00`
12. `25`
13. `200` — ділимо, а не додаємо 20 %
14. `1331.00`
15. `3`
16. `2.5` — середнє двох середніх
17. `10` — хибно: має бути 9
18. `3` — найчастіше значення
19. `82.5`
20. На 1 відсотковий пункт, або на 25 %.
21. `1.5707963267948966` — π/2
22. `20`
23. `true` — скалярний добуток — нуль
24. `[ 0, -1 ]`
25. `0.5`
26. `6` — половина векторного добутку
27. `true`
28. `800 450` — `min` — умістити, `max` — заповнити
29. `2.50`
30. Швидкість залежить від частоти кадрів. Треба `1 - Math.exp(-k * dt)`.
31. `12`
32. `[ false, true, false, true ]`
33. `0 1 1 2 3 5 8 13`
34. `MMXXVI`
35. `2`
36. `[ 2, 3, 5 ]`
37. `[ 0, 0.5, 1 ]`
38. `[[2,1],[4,3]]` — стовпці помінялися місцями
39. `[[1,4],[2,5],[3,6]]`
40. `19`
41. `126410606437752`
42. `24` — рахуємо п'ятірки
43. `9n` — період 4: 7, 9, 3, 1
44. `3.1415917 3.1415927` — лише п'ять після коми: ряд дуже повільний
45. `2.714418 2.714418`
46. `9.0000` — точно — 9
47. `10.24` — близько до «правила 72»: 72 / 7 ≈ 10,3
48. `65` — а не 70
49. Коефіцієнт кореляції бачить лише прямий зв'язок; для y = x² на симетричному проміжку він дорівнює 0.
50. f(x + h) і f(x − h) майже рівні, при відніманні лишаються самі похибки округлення, а ділення на крихітне h їх збільшує.
