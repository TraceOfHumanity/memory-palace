# Випадкові числа

`Math.random()` повертає дробове число з `[0, 1)` — і цього досить для анімацій та ігор, але не для паролів, токенів і криптографії. З одного числа треба вміти отримати ціле в діапазоні без зміщення, вибрати елемент, перемішати масив, вибрати з вагами, отримати нормальний розподіл, а для тестів і процедурної генерації — **відтворювану** послідовність із зерном (seed). Ця нотатка розбирає, як влаштовані генератори псевдовипадкових чисел, типові помилки зі зміщенням (biased shuffle, modulo bias), криптографічно стійкі джерела (`crypto.getRandomValues`, `crypto.randomUUID`, `crypto.randomInt`) і алгоритми вибірки. Функції `Math` — у [01-math-object.md](01-math-object.md), будова чисел — у [02-floating-point-and-precision.md](02-floating-point-and-precision.md).

Пов'язані нотатки: [01-math-object.md](01-math-object.md), [02-floating-point-and-precision.md](02-floating-point-and-precision.md), [04-bit-tricks.md](../../../../computer-architecture/08%20Бітові%20трюки.md).

Генератор `mulberry32` (розділ 6) дає відтворювану послідовність із зерна, тому він використовується всюди, де важливий конкретний результат; для `Math.random()` перевіряються властивості: діапазон, середнє, частоти.

```js
const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
```

## 1. Math.random

- Результат — `number` у `[0, 1)`: 0 можливий, 1 — ніколи.
- Розподіл рівномірний: кожен підінтервал однакової довжини має однакову ймовірність.
- Генератор **псевдовипадковий** (PRNG): детермінований алгоритм з прихованим станом. У V8 — xorshift128+, стан засівається з системного джерела ентропії при старті.
- Зерно задати не можна, стан прочитати не можна, послідовність не відтворити.
- **Не криптографічно стійкий**: за кількома виходами можна відновити стан і передбачити наступні значення.

```js
const xs = Array.from({ length: 1e6 }, Math.random);
const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
console.log(xs.every((x) => x >= 0 && x < 1), Math.abs(mean - 0.5) < 0.005, typeof Math.random(), Math.random.length);
const buckets = new Array(10).fill(0);
for (const x of xs) buckets[Math.floor(x * 10)]++;
console.log(buckets.every((n) => Math.abs(n - 1e5) < 3000));
```

```text
▶ true true number 0
▶ true
```

## 2. Числа в діапазоні

### Дробові: `[min, max)`

`min + Math.random() * (max - min)` — розтягнути і зсунути інтервал `[0, 1)`.

### Цілі: `[min, max]` включно

```js
const randInt = (min, max, rng = Math.random) => Math.floor(rng() * (max - min + 1)) + min;
const rng = mulberry32(1);
console.log(Array.from({ length: 12 }, () => randInt(1, 6, rng)));
const counts = new Array(7).fill(0);
for (let i = 0; i < 6e5; i++) counts[randInt(1, 6)]++;
console.log(counts.slice(1).every((c) => Math.abs(c - 1e5) < 2500));
```

```text
▶ [
▶   4, 1, 4, 6, 6,
▶   2, 4, 5, 3, 6,
▶   3, 3
▶ ]
▶ true
```

`max - min + 1` — кількість можливих значень; `Math.floor` дає рівні шанси кожному.

### Пастка: Math.round

```js
const bad = (min, max) => Math.round(Math.random() * (max - min)) + min;
const c = new Array(4).fill(0);
for (let i = 0; i < 3e5; i++) c[bad(1, 3)]++;
console.log(c.slice(1).map((n) => Math.round(n / 3e3)));
```

```text
▶ [ 25, 50, 25 ]
```

З `Math.round` крайні значення отримують вдвічі менші інтервали: до 1 округлюється лише `[0, 0.5)`, до 2 — `[0.5, 1.5)`. Розподіл 25 % / 50 % / 25 % замість третин.

### Межі точності

`Math.random()` дає скінченну кількість різних значень (у V8 — 2⁵² рівномірно розташованих). Для діапазонів, більших за 2³², `Math.floor(Math.random() * n)` уже не досягає всіх цілих рівномірно; для великих діапазонів використовують `crypto.randomInt` (до 2⁴⁸) або випадкові `BigInt` з байтів.

## 3. Випадковий елемент, перемішування

```js
const rng = mulberry32(42);
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
const shuffle = (arr, r = Math.random) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
console.log(pick(["rock", "paper", "scissors"], rng), shuffle([1, 2, 3, 4, 5, 6, 7, 8], rng), pick([], rng));
```

```text
▶ paper [
▶   8, 2, 7, 3,
▶   1, 5, 6, 4
▶ ] undefined
```

**Тасування Фішера — Єйтса** (Fisher–Yates, у варіанті Кнута) йде з кінця і міняє кожен елемент з випадковим з **ще не оброблених**, включно з ним самим (`j` від 0 до `i`). Кожна з n! перестановок рівноймовірна; складність O(n).

### Зміщене тасування через sort

```js
const rng = mulberry32(7);
const freq = {};
for (let k = 0; k < 60000; k++) {
  const key = [1, 2, 3].sort(() => rng() - 0.5).join("");
  freq[key] = (freq[key] ?? 0) + 1;
}
console.log(Object.entries(freq).sort().map(([p, n]) => `${p}:${Math.round(n / 600)}%`).join(" "));
const freq2 = {};
const naive = (a, r) => {
  a = a.slice();
  for (let i = 0; i < a.length; i++) {
    const j = Math.floor(r() * a.length);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
for (let k = 0; k < 60000; k++) {
  const key = naive([1, 2, 3], rng).join("");
  freq2[key] = (freq2[key] ?? 0) + 1;
}
console.log(Object.entries(freq2).sort().map(([p, n]) => `${p}:${Math.round(n / 600)}%`).join(" "));
```

```text
▶ 123:37% 132:6% 213:12% 231:6% 312:6% 321:31%
▶ 123:15% 132:19% 213:18% 231:19% 312:15% 321:15%
```

Для трьох елементів кожна перестановка мала б випадати в 16–17 % випадків.

- `sort(() => Math.random() - 0.5)` порушує вимогу узгодженості компаратора; результат залежить від алгоритму сортування і помітно зміщений.
- «Наївне» тасування з `j` по **всьому** масиву має nⁿ = 27 рівноймовірних варіантів виконання на 3! = 6 перестановок; 27 не ділиться на 6, тому деякі перестановки випадають частіше.

## 4. Криптографічно стійкі випадкові числа

Для паролів, токенів сесій, ключів, нонсів і всього, що не повинен вгадати зловмисник, використовують CSPRNG — генератор з криптографічно стійким джерелом ентропії ОС.

| API | Де | Що дає |
|---|---|---|
| `crypto.getRandomValues(typedArray)` | браузер, Node, Deno | заповнює масив випадковими байтами/цілими (до 65 536 байт за виклик) |
| `crypto.randomUUID()` | браузер (HTTPS), Node | UUID версії 4: 122 випадкові біти |
| `crypto.randomInt(min, max)` | Node `node:crypto` | рівномірне ціле в `[min, max)` без зміщення |
| `crypto.randomBytes(n)` | Node `node:crypto` | `Buffer` з n випадковими байтами |

```js
const u32 = crypto.getRandomValues(new Uint32Array(4));
const uuid = crypto.randomUUID();
console.log(u32.length, u32.every((x) => x >= 0 && x < 2 ** 32), uuid.length, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid));
import { randomInt, randomBytes } from "node:crypto";
const n = randomInt(1, 7);
console.log(n >= 1 && n < 7, randomBytes(16).length, randomBytes(8).toString("hex").length);
let r;
try {
  crypto.getRandomValues(new Uint8Array(65537));
} catch (e) {
  r = e.name;
}
console.log(r);
```

```text
▶ 4 true 36 true
▶ true 16 16
▶ QuotaExceededError
```

### Зміщення за модулем (modulo bias)

`byte % 6` для випадкового байта 0–255 дає числа 0–3 частіше, ніж 4–5: 256 = 42 × 6 + 4, тож чотири перші залишки мають по 43 «джерела», а два останні — по 42. Виправлення — **відкидання** (rejection sampling): брати лише значення з повних блоків.

```js
const counts = new Array(6).fill(0);
for (let b = 0; b < 256; b++) counts[b % 6]++;
console.log(counts);
const uniformInt = (n) => {
  const limit = 256 - (256 % n);
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
};
const c = new Array(6).fill(0);
for (let i = 0; i < 6e4; i++) c[uniformInt(6)]++;
console.log(c.every((x) => Math.abs(x - 1e4) < 600), 256 - (256 % 6));
```

```text
▶ [ 43, 43, 43, 43, 42, 42 ]
▶ true 252
```

Для 32-бітних значень зміщення мізерне, але для байтів і малих діапазонів — помітне. `crypto.randomInt` відкидає значення сам.

### Випадковий рядок

```js
const ALPHABET = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict";
const randomId = (size = 21) => {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  let id = "";
  for (const b of bytes) id += ALPHABET[b & 63];
  return id;
};
const id = randomId();
console.log(ALPHABET.length, id.length, /^[\w-]+$/.test(id));
```

```text
▶ 64 21 true
```

Алфавіт з 64 символів дозволяє брати 6 молодших бітів `b & 63` без зміщення: 256 ділиться на 64. 21 символ × 6 біт = 126 біт ентропії — як в UUID. Так влаштовано бібліотеку `nanoid`.

## 5. Розподіли

### Вибір з вагами

```js
const weightedPicker = (items, weights, r = Math.random) => {
  const cum = [];
  let total = 0;
  for (const w of weights) cum.push((total += w));
  return () => {
    const x = r() * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (x < cum[mid]) hi = mid;
      else lo = mid + 1;
    }
    return items[lo];
  };
};
const next = weightedPicker(["common", "rare", "epic"], [80, 15, 5], mulberry32(3));
const freq = {};
for (let i = 0; i < 1e5; i++) {
  const k = next();
  freq[k] = (freq[k] ?? 0) + 1;
}
console.log(Object.fromEntries(Object.entries(freq).map(([k, v]) => [k, Math.round(v / 1e3)])));
```

```text
▶ { common: 80, rare: 15, epic: 5 }
```

Накопичені суми ваг ділять відрізок `[0, total)` на шматки пропорційної довжини; двійковий пошук знаходить шматок за O(log n).

### Нормальний розподіл: перетворення Бокса — Мюллера

```js
const normal = (r = Math.random) => {
  const u = 1 - r();
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const rng = mulberry32(5);
const zs = Array.from({ length: 2e5 }, () => normal(rng));
const m = zs.reduce((a, b) => a + b) / zs.length;
const sd = Math.sqrt(zs.reduce((a, z) => a + (z - m) ** 2, 0) / zs.length);
const within1 = zs.filter((z) => Math.abs(z) < 1).length / zs.length;
console.log(m.toFixed(2), sd.toFixed(2), within1.toFixed(3));
```

```text
▶ -0.00 1.00 0.682
```

Близько 68,3 % значень стандартного нормального розподілу лежать у межах одного стандартного відхилення. `1 - r()` — щоб уникнути `Math.log(0)`. Зріст, похибки вимірювань, «природний» розкид параметрів у грі — нормальний розподіл: `mean + sd * normal()`.

### Експоненційний розподіл

Час між випадковими незалежними подіями (запити до сервера, розпад атомів) з інтенсивністю λ: `-Math.log(1 - r()) / λ`. Середнє — 1/λ.

```js
const rng = mulberry32(11);
const expo = (lambda) => -Math.log(1 - rng()) / lambda;
const gaps = Array.from({ length: 1e5 }, () => expo(4));
console.log((gaps.reduce((a, b) => a + b) / gaps.length).toFixed(3));
```

```text
▶ 0.251
```

Це **метод оберненої функції розподілу**: якщо F — функція розподілу, то F⁻¹(u) для рівномірного u має розподіл F.

### Вибірка без повторів

```js
const rng = mulberry32(9);
const sample = (arr, k, r) => {
  const a = arr.slice();
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(r() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
};
const reservoir = (iterable, k, r) => {
  const res = [];
  let n = 0;
  for (const x of iterable) {
    n++;
    if (res.length < k) res.push(x);
    else {
      const j = Math.floor(r() * n);
      if (j < k) res[j] = x;
    }
  }
  return res;
};
console.log(sample(Array.from({ length: 49 }, (_, i) => i + 1), 6, rng), reservoir((function* () { for (let i = 0; i < 1e5; i++) yield i; })(), 3, rng));
```

```text
▶ [ 10, 42, 9, 41, 37, 36 ] [ 841, 35225, 47486 ]
```

- Частковий Фішер — Єйтс: перемішати лише перші k позицій — O(k) обмінів.
- **Резервуарна вибірка** (reservoir sampling): k рівноймовірних елементів з потоку невідомої довжини за один прохід і O(k) пам'яті. n-й елемент потрапляє в резервуар з імовірністю k/n.

## 6. Генератори із зерном

Відтворювана послідовність потрібна для тестів, процедурної генерації (світ із «seed» у Minecraft-подібних іграх), симуляцій і детермінованих ігор по мережі. `Math.random` такого не вміє — пишуть власний PRNG.

| Генератор | Стан | Особливості |
|---|---|---|
| `mulberry32` | 32 біти | дуже простий і швидкий, період 2³², для ігор і тестів |
| `sfc32` | 128 біт | швидкий, хороша якість |
| `xoshiro128**` | 128 біт | сучасний стандарт для 32-бітних систем |
| LCG `x = (a·x + c) mod m` | 32 біти | класика, слабкі молодші біти |

```js
const a = mulberry32(123);
const b = mulberry32(123);
const c = mulberry32(124);
const take = (g, n) => Array.from({ length: n }, () => g().toFixed(4));
console.log(take(a, 3), take(b, 3), take(c, 3));
```

```text
▶ [ '0.7873', '0.1785', '0.4953' ] [ '0.7873', '0.1785', '0.4953' ] [ '0.7611', '0.2592', '0.3693' ]
```

### Зерно з рядка

```js
const hash32 = (str) => {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
};
const world = mulberry32(hash32("my-world"));
console.log(hash32("my-world"), hash32("my-world!"), Array.from({ length: 5 }, () => Math.floor(world() * 100)));
```

```text
▶ 1975132213 1198305620 [ 30, 12, 11, 31, 50 ]
```

Хеш перемішує біти так, що схожі рядки дають зовсім різні зерна. `Math.imul` потрібен для 32-бітного множення без втрати молодших бітів ([01-math-object.md](01-math-object.md)).

### Генератор як параметр

Функції, що використовують випадковість, приймають генератор параметром зі значенням `Math.random` за замовчуванням. Тоді в тестах передають генератор із зерном і отримують відтворюваний результат.

```js
const rollDice = (n, rng = Math.random) => Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
console.log(rollDice(5, mulberry32(2024)), rollDice(5, mulberry32(2024)), rollDice(3).every((d) => d >= 1 && d <= 6));
```

```text
▶ [ 5, 5, 4, 5, 4 ] [ 5, 5, 4, 5, 4 ] true
```

## 7. Як влаштований PRNG

PRNG — функція переходу стану `s → s'` і функція виходу `s → число`. Стан скінченний, тож послідовність зрештою повторюється (**період**). Якісний генератор має довгий період, рівномірний розподіл і відсутність помітних залежностей між сусідніми значеннями.

```js
const lcg = (seed) => () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
const g = lcg(1);
console.log(Array.from({ length: 4 }, () => g().toFixed(6)));
const low = lcg(7);
console.log(Array.from({ length: 12 }, () => Math.floor(low() * 2 ** 32) & 1).join(""));
```

```text
▶ [ '0.256935', '0.587871', '0.154326', '0.767267' ]
▶ 010101010101
```

У лінійного конгруентного генератора з модулем 2³² молодший біт просто чергується: 0, 1, 0, 1… Тому `rand() % 2` у старих бібліотеках C давав передбачувані «монетки», і в сучасних генераторах використовують старші біти.

## Кілька способів зрозуміти

- **Колесо з поділками.** `Math.random()` крутить колесо, розмічене від 0 до 1. Щоб отримати ціле від 1 до 6, колесо ділять на 6 рівних секторів — `Math.floor(r * 6)`. `Math.round` робить крайні сектори вдвічі вужчими.
- **Книга з числами.** PRNG — книга з дуже довгою послідовністю «випадкових» чисел. Зерно — номер сторінки, з якої почати читати. Той самий номер — та сама послідовність.
- **Кубик проти шифру.** Для гри досить, щоб числа *виглядали* випадковими. Для безпеки потрібно, щоб їх *неможливо було передбачити* навіть знаючи всі попередні — це інший клас генераторів.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `Math.round(Math.random() * (max - min)) + min` | `Math.floor(Math.random() * (max - min + 1)) + min` |
| `arr.sort(() => Math.random() - 0.5)` | Фішер — Єйтс |
| `Math.random()` для токенів і паролів | `crypto.getRandomValues`, `crypto.randomUUID` |
| `byte % n` для малих n | відкидання значень або `crypto.randomInt` |
| Шукати, як задати зерно для `Math.random` | власний PRNG (`mulberry32`, `sfc32`) |
| Тести з `Math.random` без контролю | генератор як параметр, зерно в тестах |
| `Math.log(Math.random())` | `Math.log(1 - Math.random())` — без `log(0)` |
| `Math.floor(Math.random() * n)` для n > 2³² | `crypto.randomInt` або `BigInt` з байтів |

## Шпаргалка

```js
const randFloat = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
crypto.getRandomValues(new Uint32Array(1))[0];
crypto.randomUUID();
import { randomInt } from "node:crypto"; randomInt(1, 7);
const normal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const rng = mulberry32(seed);
```

## Задачі для закріплення

У задачах доступна функція `mulberry32(seed)` з розділу 6.

### Рівень 1. Основи

**1.** Що виведе код?

```js
const xs = Array.from({ length: 1e5 }, Math.random);
console.log(xs.some((x) => x === 1), xs.every((x) => x >= 0), Math.max(...xs.slice(0, 1000)) < 1);
```

**2.** Що виведе код?

```js
const r = mulberry32(1);
console.log([r(), r(), r()].map((x) => x.toFixed(5)));
```

**3.** Що виведе код?

```js
const a = mulberry32(99);
const b = mulberry32(99);
console.log(a() === b(), a() === b(), mulberry32(1)() === mulberry32(2)());
```

**4.** Що виведе код?

```js
const r = mulberry32(10);
console.log(Array.from({ length: 10 }, () => Math.floor(r() * 6) + 1));
```

**5.** Що виведе код?

```js
const randInt = (min, max, r) => Math.floor(r() * (max - min + 1)) + min;
const r = mulberry32(5);
const vals = Array.from({ length: 1e5 }, () => randInt(-2, 2, r));
console.log(Math.min(...vals.slice(0, 5e4)), Math.max(...vals.slice(0, 5e4)), new Set(vals).size);
```

**6.** Що виведе код?

```js
const r = mulberry32(4);
const colors = ["red", "green", "blue"];
console.log(Array.from({ length: 6 }, () => colors[Math.floor(r() * colors.length)]));
```

**7.** Що виведе код?

```js
const u = crypto.randomUUID();
console.log(u.length, u[14], u.split("-").map((p) => p.length));
```

**8.** Що виведе код?

```js
const arr = crypto.getRandomValues(new Uint8Array(32));
console.log(arr.length, arr.every((x) => x >= 0 && x <= 255), arr.constructor.name);
```

**9.** Що виведе код?

```js
const r = mulberry32(8);
const f = Array.from({ length: 5 }, () => (10 + r() * 5).toFixed(2));
console.log(f, f.every((x) => x >= 10 && x < 15));
```

**10.** Що виведе код?

```js
const counts = [0, 0];
const r = mulberry32(12);
for (let i = 0; i < 1e5; i++) counts[r() < 0.3 ? 1 : 0]++;
console.log(Math.round(counts[1] / 1000));
```

**11.** Що виведе код?

```js
const counts = new Array(6).fill(0);
for (let b = 0; b < 256; b++) counts[b % 6]++;
console.log(counts, 256 % 6);
```

**12.** Що виведе код?

```js
const r = mulberry32(21);
const coin = () => (r() < 0.5 ? "H" : "T");
console.log(Array.from({ length: 16 }, coin).join(""));
```

**13.** Що виведе код?

```js
console.log(typeof crypto, typeof crypto.getRandomValues, typeof crypto.randomUUID, typeof Math.random());
```

**14.** Що виведе код?

```js
const r = mulberry32(3);
const xs = Array.from({ length: 5 }, () => (r() * 2 - 1).toFixed(3));
console.log(xs, xs.every((x) => x >= -1 && x < 1));
```

**15.** Що виведе код?

```js
const r = mulberry32(14);
const chance = (p) => r() < p;
let k = 0;
for (let i = 0; i < 1e5; i++) if (chance(0.1)) k++;
console.log(Math.round(k / 1e3), chance(0), chance(1));
```

**16.** Що виведе код?

```js
const r = mulberry32(23);
const prizes = { car: 1, phone: 5, sticker: 94 };
const keys = Object.keys(prizes);
console.log(Array.from({ length: 6 }, () => keys[Math.floor(r() * keys.length)]));
```

**17.** Що виведе код?

```js
const ids = new Set(Array.from({ length: 1e4 }, () => crypto.randomUUID()));
console.log(ids.size, crypto.randomUUID() === crypto.randomUUID());
```

**18.** Що виведе код?

```js
const sfc32 = (a, b, c, d) => () => {
  a |= 0; b |= 0; c |= 0; d |= 0;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return (t >>> 0) / 4294967296;
};
const g = sfc32(1, 2, 3, 4);
console.log(Array.from({ length: 4 }, () => g().toFixed(4)));
```

### Рівень 2. Деталі й поведінка

**19.** Що виведе код?

```js
const r = mulberry32(3);
const bad = () => Math.round(r() * 2) + 1;
const c = [0, 0, 0, 0];
for (let i = 0; i < 1e5; i++) c[bad()]++;
console.log(c.slice(1).map((n) => Math.round(n / 1000)));
```

**20.** Що виведе код?

```js
const r = mulberry32(3);
const good = () => Math.floor(r() * 3) + 1;
const c = [0, 0, 0, 0];
for (let i = 0; i < 1e5; i++) c[good()]++;
console.log(c.slice(1).map((n) => Math.round(n / 1000)));
```

**21.** Що виведе код?

```js
const shuffle = (arr, r) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const src = ["a", "b", "c", "d", "e"];
console.log(shuffle(src, mulberry32(1)), shuffle(src, mulberry32(1)).join("") === shuffle(src, mulberry32(1)).join(""), src.join(""));
```

**22.** Що виведе код?

```js
const shuffle = (arr, r) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const r = mulberry32(77);
const freq = {};
for (let k = 0; k < 6e4; k++) {
  const key = shuffle([1, 2, 3], r).join("");
  freq[key] = (freq[key] ?? 0) + 1;
}
console.log(Object.keys(freq).length, Object.values(freq).every((n) => Math.abs(n - 1e4) < 400));
```

**23.** Що виведе код?

```js
const r = mulberry32(77);
let firstStays = 0;
for (let k = 0; k < 6e4; k++) if ([1, 2, 3].sort(() => r() - 0.5)[0] === 1) firstStays++;
console.log(Math.round(firstStays / 600));
```

**24.** Що виведе код?

```js
const r = mulberry32(6);
const pickWeighted = (items, w) => {
  const total = w.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < items.length; i++) if ((x -= w[i]) < 0) return items[i];
  return items.at(-1);
};
const f = { a: 0, b: 0, c: 0 };
for (let i = 0; i < 1e5; i++) f[pickWeighted(["a", "b", "c"], [1, 2, 7])]++;
console.log(Object.values(f).map((n) => Math.round(n / 1000)));
```

**25.** Що виведе код?

```js
const r = mulberry32(13);
const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const zs = Array.from({ length: 1e5 }, normal);
const share = (k) => (zs.filter((z) => Math.abs(z) < k).length / zs.length).toFixed(2);
console.log(share(1), share(2), share(3));
```

**26.** Що виведе код?

```js
const r = mulberry32(13);
const heights = Array.from({ length: 5 }, () => Math.round(175 + 7 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())));
console.log(heights);
```

**27.** Що виведе код?

```js
import { randomInt } from "node:crypto";
const vals = Array.from({ length: 1000 }, () => randInt());
function randInt() {
  return randomInt(10, 13);
}
console.log([...new Set(vals)].sort());
```

**28.** Що виведе код?

```js
let r;
try {
  crypto.getRandomValues(new Float64Array(2));
} catch (e) {
  r = e.name;
}
console.log(r, crypto.getRandomValues(new BigUint64Array(1))[0] >= 0n);
```

**29.** Що виведе код?

```js
const lcg = (seed) => () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
const g = lcg(42);
console.log(Array.from({ length: 10 }, () => g() & 1).join(""), Array.from({ length: 10 }, () => g() >>> 31).join(""));
```

**30.** Що виведе код?

```js
const r = mulberry32(31);
const sample = (arr, k) => {
  const a = arr.slice();
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(r() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
};
const s = sample(Array.from({ length: 36 }, (_, i) => i + 1), 5);
console.log(s, new Set(s).size);
```

### Рівень 3. Нюанси та пастки

**31.** Що виведе код?

```js
const r = mulberry32(17);
const naive = (a) => {
  a = a.slice();
  for (let i = 0; i < a.length; i++) {
    const j = Math.floor(r() * a.length);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const freq = {};
for (let k = 0; k < 2.7e5; k++) {
  const key = naive([1, 2, 3]).join("");
  freq[key] = (freq[key] ?? 0) + 1;
}
console.log(Object.entries(freq).sort().map(([p, n]) => `${p}:${Math.round(n / 1e4)}`).join(" "));
```

**32.** Що виведе код?

```js
const n = 6;
const limit = 256 - (256 % n);
console.log(limit, (256 - limit) / 256, Math.floor(255 / n) * n);
```

**33.** Що виведе код?

```js
const r = mulberry32(2);
const res = [];
let n = 0;
for (let x = 1; x <= 1e4; x++) {
  n++;
  if (res.length < 3) res.push(x);
  else {
    const j = Math.floor(r() * n);
    if (j < 3) res[j] = x;
  }
}
console.log(res, res.every((x) => x >= 1 && x <= 1e4));
```

**34.** Що виведе код?

```js
const r = mulberry32(19);
const expo = (l) => -Math.log(1 - r()) / l;
const xs = Array.from({ length: 1e5 }, () => expo(0.5));
console.log((xs.reduce((a, b) => a + b) / xs.length).toFixed(1), (xs.filter((x) => x > 2).length / xs.length).toFixed(2), Math.exp(-1).toFixed(2));
```

**35.** Що виведе код?

```js
const g = mulberry32(0);
const seen = new Set();
let i = 0;
while (i < 1e5) {
  seen.add(g());
  i++;
}
console.log(seen.size === 1e5 || seen.size > 99990);
```

**36.** Що виведе код?

```js
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-";
const id = Array.from(crypto.getRandomValues(new Uint8Array(21)), (b) => ALPHABET[b & 63]).join("");
console.log(ALPHABET.length, id.length, [...id].every((ch) => ALPHABET.includes(ch)), 21 * Math.log2(64));
```

**37.** Що виведе код?

```js
const big = 2 ** 53;
const r = mulberry32(1);
const vals = Array.from({ length: 1000 }, () => Math.floor(r() * big));
console.log(vals.every((v) => v % 2 ** 21 === 0), vals.some((v) => v % 2 === 1));
```

**38.** Що виведе код?

```js
const r = mulberry32(42);
const rollDice = (n, rng = Math.random) => Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
const a = rollDice(4, mulberry32(42));
const b = rollDice(4, r);
console.log(a, b, String(a) === String(b), rollDice(100).every((d) => d >= 1 && d <= 6));
```

**39.** Що виведе код?

```js
const r = mulberry32(55);
let hits = 0;
const N = 1e6;
for (let i = 0; i < N; i++) {
  const x = r();
  const y = r();
  if (x * x + y * y < 1) hits++;
}
console.log((4 * hits / N).toFixed(2));
```

**40.** Що виведе код?

```js
const r = mulberry32(8);
const birthdays = () => {
  const s = new Set();
  for (let i = 0; i < 23; i++) {
    const d = Math.floor(r() * 365);
    if (s.has(d)) return true;
    s.add(d);
  }
  return false;
};
let k = 0;
for (let t = 0; t < 1e5; t++) if (birthdays()) k++;
console.log((k / 1e5).toFixed(2));
```

### Рівень 4. Практика

**41.** Напишіть `randInt(min, max, rng)` з включними межами і перевірте розподіл на 6×10⁵ кидках кубика генератором із зерном 2025: кожна грань має отримати ~16,7 %.

**42.** Напишіть `shuffle(arr, rng)` за Фішером — Єйтсом без зміни вхідного масиву і перемішайте колоду з 8 карт генератором із зерном 7.

**43.** Напишіть `uniformByte(n)` — рівномірне ціле `[0, n)` з криптографічних байтів методом відкидання. Перевірте розподіл для n = 10 на 10⁵ викликах (відхилення кожного значення від 10 000 менше 600).

**44.** Напишіть `weightedPicker(items, weights, rng)` з накопиченими сумами і двійковим пошуком, і порахуйте частки на 10⁵ виборах для ваг 70/20/10 (зерно 4).

**45.** Напишіть `seedFromString(s)` (32-бітний хеш) і генератор світу, що для того самого рядка дає ту саму карту висот з 8 значень 0–9. Порівняйте два виклики з `"alpha"` і один з `"beta"`.

**46.** Напишіть `randomPassword(length)` з алфавіту з 64 символів через `crypto.getRandomValues` і перевірте довжину та дозволені символи для 16 символів.

**47.** Оцініть число π методом Монте-Карло генератором із зерном 1 для 10⁴, 10⁵ і 10⁶ точок і виведіть похибку з двома значущими цифрами.

**48.** Що виведе код?

```js
const r = mulberry32(100);
const pickOther = (arr, current) => {
  let x;
  do x = arr[Math.floor(r() * arr.length)];
  while (x === current);
  return x;
};
const seq = ["a"];
for (let i = 0; i < 8; i++) seq.push(pickOther(["a", "b", "c"], seq.at(-1)));
console.log(seq.join(""), seq.every((x, i) => i === 0 || x !== seq[i - 1]));
```

**49.** Чому `Math.random()` не можна використовувати для генерації токенів скидання пароля?

**50.** Чому `arr.sort(() => Math.random() - 0.5)` дає нерівноймовірні перестановки?

### Відповіді

1. `▶ false true true`

2. `▶ [ '0.62707', '0.00274', '0.52745' ]`

3. `▶ true true false`

4. Результат:

   ```text
   ▶ [
   ▶   4, 6, 5, 5, 3,
   ▶   3, 2, 1, 1, 6
   ▶ ]
   ```

5. `▶ -2 2 5`

6. `▶ [ 'blue', 'red', 'red', 'red', 'red', 'green' ]`

7. `▶ 36 4 [ 8, 4, 4, 4, 12 ]`

8. `▶ 32 true Uint8Array`

9. `▶ [ '10.78', '13.13', '11.50', '13.48', '12.93' ] true`

10. `▶ 30`

11. `▶ [ 43, 43, 43, 43, 42, 42 ] 4`

12. `▶ HHHHHTTHHTHHTHHT`

13. `▶ object function function number`

14. `▶ [ '0.440', '-0.923', '-0.088', '-0.850', '0.526' ] true`

15. `▶ 10 false true`

16. `▶ [ 'car', 'car', 'phone', 'car', 'car', 'car' ]`

17. `▶ 10000 false`

18. `▶ [ '0.0000', '0.0000', '0.0132', '0.0440' ]`. Зерно з малих чисел має мало одиничних бітів, і перші виходи генератора теж «бідні» — близькі до нуля. Тому стан засівають хешем (розділ 6) або відкидають перші 10–20 значень («прогрівання»).

19. `▶ [ 25, 50, 25 ]`

20. `▶ [ 33, 34, 33 ]`

21. `▶ [ 'e', 'c', 'b', 'a', 'd' ] true abcde`

22. `▶ 6 true`

23. `▶ 44`

24. `▶ [ 10, 20, 70 ]`

25. `▶ 0.68 0.95 1.00`

26. `▶ [ 169, 178, 177, 173, 181 ]`

27. `▶ [ 10, 11, 12 ]`

28. `▶ TypeMismatchError true`

29. `▶ 1010101010 1011001100`

30. `▶ [ 25, 31, 28, 5, 18 ] 5`

31. `▶ 123:4 132:5 213:5 231:5 312:4 321:4`

32. `▶ 252 0.015625 252`

33. `▶ [ 413, 518, 2818 ] true`

34. `▶ 2.0 0.37 0.37`

35. `▶ true`

36. `▶ 64 21 true 126`

37. `▶ true false`

38. `▶ [ 4, 3, 6, 5 ] [ 4, 3, 6, 5 ] true true`

39. `▶ 3.14`

40. `▶ 0.51`

41. Один з розв'язків:

   ```js
   const randInt = (min, max, rng) => Math.floor(rng() * (max - min + 1)) + min;
   const rng = mulberry32(2025);
   const c = new Array(7).fill(0);
   for (let i = 0; i < 6e5; i++) c[randInt(1, 6, rng)]++;
   console.log(c.slice(1).map((n) => (n / 6e3).toFixed(1)));
   ```

   Перевірка:

   ```text
   ▶ [ '16.7', '16.8', '16.5', '16.7', '16.7', '16.6' ]
   ```

42. Один з розв'язків:

   ```js
   const shuffle = (arr, rng) => {
     const a = arr.slice();
     for (let i = a.length - 1; i > 0; i--) {
       const j = Math.floor(rng() * (i + 1));
       [a[i], a[j]] = [a[j], a[i]];
     }
     return a;
   };
   const deck = ["A♠", "K♠", "Q♠", "J♠", "A♥", "K♥", "Q♥", "J♥"];
   console.log(shuffle(deck, mulberry32(7)).join(" "), deck.join(" "));
   ```

   Перевірка:

   ```text
   ▶ A♥ Q♥ K♠ Q♠ J♠ K♥ J♥ A♠ A♠ K♠ Q♠ J♠ A♥ K♥ Q♥ J♥
   ```

43. Один з розв'язків:

   ```js
   const uniformByte = (n) => {
     const limit = 256 - (256 % n);
     const buf = new Uint8Array(1);
     for (;;) {
       crypto.getRandomValues(buf);
       if (buf[0] < limit) return buf[0] % n;
     }
   };
   const c = new Array(10).fill(0);
   for (let i = 0; i < 1e5; i++) c[uniformByte(10)]++;
   console.log(c.every((x) => Math.abs(x - 1e4) < 600), 256 - (256 % 10));
   ```

   Перевірка:

   ```text
   ▶ true 250
   ```

44. Один з розв'язків:

   ```js
   const weightedPicker = (items, weights, rng) => {
     const cum = [];
     let total = 0;
     for (const w of weights) cum.push((total += w));
     return () => {
       const x = rng() * total;
       let lo = 0;
       let hi = cum.length - 1;
       while (lo < hi) {
         const mid = (lo + hi) >> 1;
         if (x < cum[mid]) hi = mid;
         else lo = mid + 1;
       }
       return items[lo];
     };
   };
   const next = weightedPicker(["x", "y", "z"], [70, 20, 10], mulberry32(4));
   const f = { x: 0, y: 0, z: 0 };
   for (let i = 0; i < 1e5; i++) f[next()]++;
   console.log(Object.values(f).map((n) => Math.round(n / 1e3)));
   ```

   Перевірка:

   ```text
   ▶ [ 70, 20, 10 ]
   ```

45. Один з розв'язків:

   ```js
   const seedFromString = (s) => {
     let h = 2166136261;
     for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
     return h >>> 0;
   };
   const heights = (s) => {
     const r = mulberry32(seedFromString(s));
     return Array.from({ length: 8 }, () => Math.floor(r() * 10)).join("");
   };
   console.log(heights("alpha"), heights("alpha"), heights("beta"));
   ```

   Перевірка:

   ```text
   ▶ 52997379 52997379 33398839
   ```

46. Один з розв'язків:

   ```js
   const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
   const randomPassword = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => ALPHA[b & 63]).join("");
   const p = randomPassword(16);
   console.log(ALPHA.length, p.length, /^[A-Za-z0-9_-]{16}$/.test(p));
   ```

   Перевірка:

   ```text
   ▶ 64 16 true
   ```

47. Один з розв'язків:

   ```js
   const estimatePi = (n, rng) => {
     let hit = 0;
     for (let i = 0; i < n; i++) {
       const x = rng();
       const y = rng();
       if (x * x + y * y < 1) hit++;
     }
     return (4 * hit) / n;
   };
   for (const n of [1e4, 1e5, 1e6]) {
     const est = estimatePi(n, mulberry32(1));
     console.log(n, est, Math.abs(est - Math.PI).toPrecision(2));
   }
   ```

   Перевірка:

   ```text
   ▶ 10000 3.1364 0.0052
   ▶ 100000 3.14264 0.0010
   ▶ 1000000 3.143164 0.0016
   ```

48. `▶ abcbcabab true`

49. `Math.random()` — некриптографічний PRNG (у V8 xorshift128+): його стан можна відновити за кількома виходами і передбачити наступні значення, тож зловмисник, побачивши кілька токенів, вгадає інші. Для секретів потрібен CSPRNG: `crypto.getRandomValues`, `crypto.randomUUID`, `crypto.randomBytes`.

50. Алгоритм сортування припускає узгоджений компаратор (якщо a < b, то завжди a < b); випадкові відповіді порушують це, і кількість та порядок порівнянь залежать від реалізації сортування, тож перестановки отримують різні ймовірності. Рівноймовірне перемішування дає алгоритм Фішера — Єйтса.
