# SIMD у Wasm

SIMD — одна інструкція, що обробляє кілька значень одразу. У WebAssembly для цього є тип `v128` і понад двісті операцій. Ця нотатка вчить думати векторами: розкладати дані на доріжки, замінювати розгалуження масками, обробляти хвіст і перевіряти, чи компілятор усе зробив сам.

Пов'язані нотатки: [[03 Числа й арифметика у Wasm|Числа]], [[06 Лінійна пам'ять|Лінійна пам'ять]], [[14 Рушії і продуктивність Wasm|Продуктивність]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти SIMD

### Каса самообслуговування і стрічка

Звичайна інструкція пробиває один товар. Векторна — чотири поруч за той самий рух. Але всі чотири мають проходити однакову дію.

### Лоток для яєць

`v128` — лоток на 16 байтів. У нього можна покласти 16 малих яєць, 8 середніх, 4 великі або 2 дуже великі. Сам лоток не знає, що в ньому: це каже назва інструкції.

### Трафарет замість «якщо»

Не можна сказати «третьому числу — інша гілка». Рахують обидва варіанти й накладають маску, яка вирішує, де чий результат.

### Ключовий приклад чотирма способами

**add4.wat**

```wat
(module
  (memory (export "memory") 1)
  (func (export "addAll") (param $dst i32) (param $src i32) (param $count i32) (local $end i32)
    (local.set $end (i32.add (local.get $dst) (i32.shl (local.get $count) (i32.const 2))))
    (block $done
      (loop $next
        (br_if $done (i32.ge_u (local.get $dst) (local.get $end)))
        (v128.store (local.get $dst)
          (f32x4.add
            (v128.load (local.get $dst))
            (v128.load (local.get $src))))
        (local.set $dst (i32.add (local.get $dst) (i32.const 16)))
        (local.set $src (i32.add (local.get $src) (i32.const 16)))
        (br $next)))))
```

```js
import { load } from './wat.mjs';

const { memory, addAll } = await load('add4.wat');
const a = new Float32Array(memory.buffer, 0, 8);
const b = new Float32Array(memory.buffer, 64, 8);
a.set([1, 2, 3, 4, 5, 6, 7, 8]);
b.fill(10);
addAll(0, 64, 8);
console.log([...a]);
```

```text
[
  11, 12, 13, 14,
  15, 16, 17, 18
]
```

1. **Стрічка**: вісім додавань — два оберти циклу.
2. **Лоток**: `f32x4` каже читати 16 байтів як чотири `f32`.
3. **Трафарет**: тут не потрібен, дія для всіх однакова.
4. **Процесор**: на ARM64 це одна `fadd v.4s`, на x86-64 — `addps`.

## 2. Форми одного вектора

| Запис | Доріжок | Для чого |
|---|---|---|
| `i8x16` | 16 | пікселі, текст |
| `i16x8` | 8 | звук, проміжні обчислення з пікселями |
| `i32x4` | 4 | цілі, маски |
| `i64x2` | 2 | великі цілі, хеші |
| `f32x4` | 4 | графіка, звук, нейромережі |
| `f64x2` | 2 | наука, координати |

Перетворювати між ними не треба: ті самі 128 бітів. `v128` не можна передати в JavaScript як параметр — дані йдуть через пам'ять.

## 3. Основні групи інструкцій

| Група | Приклади |
|---|---|
| пам'ять | `v128.load`, `v128.store`, `v128.load32_splat`, `v128.load8x8_u` |
| заповнення | `f32x4.splat` — одне значення в усі доріжки |
| доріжка | `i32x4.extract_lane 2`, `i32x4.replace_lane 0` |
| арифметика | `add`, `sub`, `mul`, `min_u`, `max_s`, `abs`, `neg` |
| із насиченням | `i8x16.add_sat_u`, `i16x8.sub_sat_s` |
| порівняння | `i32x4.gt_s` → маска: усі одиниці або всі нулі в доріжці |
| біти | `v128.and`, `or`, `xor`, `not`, `bitselect` |
| перевірка | `v128.any_true`, `i8x16.all_true`, `i8x16.bitmask` |
| перестановка | `i8x16.shuffle` (сталі номери), `i8x16.swizzle` (номери у векторі) |
| розширення | `i16x8.extend_low_i8x16_u`, `i16x8.extmul_low_i8x16_u` |
| звуження | `i8x16.narrow_i16x8_u` — з насиченням |
| скалярний добуток | `i32x4.dot_i16x8_s` |

**Насичення** — те, чого немає у звичайній арифметиці: 250 + 10 дає 255, а не 4. Для яскравості пікселів саме так і треба.

**bright.wat**

```wat
(module
  (memory (export "memory") 1)
  (func (export "brighten") (param $p i32) (param $count i32) (param $delta i32) (local $end i32) (local $d v128)
    (local.set $d (i8x16.splat (local.get $delta)))
    (local.set $end (i32.add (local.get $p) (local.get $count)))
    (loop $next
      (if (i32.lt_u (local.get $p) (local.get $end))
        (then
          (v128.store (local.get $p) (i8x16.add_sat_u (v128.load (local.get $p)) (local.get $d)))
          (local.set $p (i32.add (local.get $p) (i32.const 16)))
          (br $next))))))
```

```js
import { load } from './wat.mjs';

const { memory, brighten } = await load('bright.wat');
const pixels = new Uint8Array(memory.buffer, 0, 16);
pixels.set([0, 100, 200, 240, 250, 255]);
brighten(0, 16, 20);
console.log([...pixels.subarray(0, 6)]);
```

```text
[ 20, 120, 220, 255, 255, 255 ]
```

## 4. Горизонтальні операції

Додати числа **всередині** вектора дорожче, ніж між векторами. Тому накопичують векторну суму, а складають доріжки один раз наприкінці:

**sum4.wat**

```wat
(module
  (memory (export "memory") 1)
  (func (export "sum") (param $p i32) (param $count i32) (result f32)
    (local $end i32) (local $tail i32) (local $v v128) (local $s f32)
    (local.set $end (i32.add (local.get $p) (i32.shl (local.get $count) (i32.const 2))))
    (local.set $tail (i32.add (local.get $p) (i32.shl (i32.and (local.get $count) (i32.const -4)) (i32.const 2))))
    (block $vectorDone
      (loop $next
        (br_if $vectorDone (i32.ge_u (local.get $p) (local.get $tail)))
        (local.set $v (f32x4.add (local.get $v) (v128.load (local.get $p))))
        (local.set $p (i32.add (local.get $p) (i32.const 16)))
        (br $next)))
    (local.set $s
      (f32.add
        (f32.add (f32x4.extract_lane 0 (local.get $v)) (f32x4.extract_lane 1 (local.get $v)))
        (f32.add (f32x4.extract_lane 2 (local.get $v)) (f32x4.extract_lane 3 (local.get $v)))))
    (block $done
      (loop $rest
        (br_if $done (i32.ge_u (local.get $p) (local.get $end)))
        (local.set $s (f32.add (local.get $s) (f32.load (local.get $p))))
        (local.set $p (i32.add (local.get $p) (i32.const 4)))
        (br $rest)))
    (local.get $s)))
```

```js
import { load } from './wat.mjs';

const { memory, sum } = await load('sum4.wat');
new Float32Array(memory.buffer).set([1, 2, 3, 4, 5, 6, 7]);
console.log(sum(0, 7), sum(0, 3), sum(0, 0));
```

```text
28 6 0
```

`i32.and … -4` округлює кількість до кратного чотирьом. Решту — **хвіст** — добирає звичайний цикл. Забутий хвіст — головна помилка у векторному коді: на 1024 елементах усе працює, на 1023 — читання чужих даних або пропуск.

Способи впоратися з хвостом: скалярний цикл; виділити буфер із запасом до кратного 16; обробити останні 16 байтів ще раз внапуск, якщо повторна обробка не шкодить.

## 5. Маски замість розгалужень

**relu.wat**

```wat
(module
  (memory (export "memory") 1)
  (func (export "threshold") (param $p i32) (param $limit i32)
    (v128.store (local.get $p)
      (v128.bitselect
        (i32x4.splat (i32.const 1))
        (i32x4.splat (i32.const -1))
        (i32x4.gt_s (v128.load (local.get $p)) (i32x4.splat (local.get $limit)))))))
```

```js
import { load } from './wat.mjs';

const { memory, threshold } = await load('relu.wat');
const values = new Int32Array(memory.buffer, 0, 4);
values.set([5, 50, 10, 11]);
threshold(0, 10);
console.log([...values]);
```

```text
[ -1, 1, -1, 1 ]
```

`gt_s` дає маску: `ffffffff` там, де правда. `bitselect(a, b, mask)` бере біти `a`, де маска 1, і `b`, де 0. Обидва варіанти вже пораховано — перехід зник, а з ним і помилки передбачення.

Маску можна й використати арифметично: `i32x4.sub(counter, mask)` збільшує лічильник, бо «правда» — це −1.

## 6. Пошук у тексті

`i8x16.bitmask` збирає старші біти 16 байтів у число. Тоді `ctz` дає позицію першого збігу:

**find.wat**

```wat
(module
  (memory (export "memory") 1)
  (func (export "find") (param $p i32) (param $byte i32) (result i32) (local $at i32) (local $m i32) (local $needle v128)
    (local.set $needle (i8x16.splat (local.get $byte)))
    (local.set $at (local.get $p))
    (loop $next
      (local.set $m (i8x16.bitmask (i8x16.eq (v128.load (local.get $at)) (local.get $needle))))
      (if (i32.eqz (local.get $m))
        (then
          (local.set $at (i32.add (local.get $at) (i32.const 16)))
          (br $next))))
    (i32.sub (i32.add (local.get $at) (i32.ctz (local.get $m))) (local.get $p))))
```

```js
import { load } from './wat.mjs';

const { memory, find } = await load('find.wat');
new Uint8Array(memory.buffer).set(new TextEncoder().encode('a fairly long line of text\n'));
console.log(find(0, 10), find(0, 'f'.charCodeAt(0)));
```

```text
26 2
```

Так шукають кінець рядка, лапки в JSON чи межі UTF-8. Якщо байта немає, функція дійде до краю пам'яті й зупиниться пасткою: справжня версія має ще й межу.

## 7. Перестановки

`shuffle` вибирає 16 байтів із двох векторів за сталими номерами 0–31. Приклад — поміняти червоний і синій у чотирьох пікселях:

**bgr.wat**

```wat
(module
  (memory (export "memory") 1)
  (func (export "swapRedBlue") (param $p i32)
    (v128.store (local.get $p)
      (i8x16.shuffle 2 1 0 3 6 5 4 7 10 9 8 11 14 13 12 15
        (v128.load (local.get $p))
        (v128.load (local.get $p))))))
```

```js
import { load } from './wat.mjs';

const { memory, swapRedBlue } = await load('bgr.wat');
const bytes = new Uint8Array(memory.buffer, 0, 16);
bytes.set([1, 2, 3, 255, 10, 20, 30, 255]);
swapRedBlue(0);
console.log([...bytes.subarray(0, 8)]);
```

```text
[
   3,  2,  1, 255,
  30, 20, 10, 255
]
```

`swizzle` бере номери з іншого вектора під час виконання; номер понад 15 дає 0. Це таблиця на 16 значень за одну інструкцію — основа швидких декодерів base64 та UTF-8.

## 8. SIMD у C і Rust

**Автоматично**: `-O3 -msimd128`. Компілятор векторизує прості цикли, якщо вказівники не перекриваються (`restrict`) і дозволено міняти порядок додавання дробових (`-ffast-math`).

**Вбудовані функції**, коли компілятор не впорався:

**simd.c**

```c
#include <wasm_simd128.h>

static unsigned char pixels[64];

__attribute__((export_name("buffer"))) unsigned char *buffer(void) { return pixels; }

__attribute__((export_name("invert"))) void invert(unsigned char *p, int count) {
  const v128_t all = wasm_i8x16_splat(-1);
  int i = 0;
  for (; i + 16 <= count; i += 16) {
    wasm_v128_store(p + i, wasm_v128_xor(wasm_v128_load(p + i), all));
  }
  for (; i < count; i++) p[i] = 255 - p[i];
}
```

```bash
wasm32-wasip1-clang -O2 -msimd128 -mexec-model=reactor simd.c -o invert.wasm
```

```js
import { load } from './wat.mjs';

const { memory, buffer, invert } = await load('invert.wasm');
const pixels = new Uint8Array(memory.buffer, buffer(), 20);
pixels.fill(200);
invert(buffer(), 18);
console.log([...pixels].slice(14));
```

```text
[ 55, 55, 55, 55, 200, 200 ]
```

У Rust — модуль `core::arch::wasm32` і прапорець `-C target-feature=+simd128`.

Чи векторизувалося, показує `npx wasm-objdump -d app.wasm | grep -c x4`.

## 9. Послаблений SIMD

Деякі операції процесори виконують трохи по-різному: множення з додаванням (одне чи два округлення), поведінка на `NaN` або поза діапазоном. Розширення Relaxed SIMD дозволяє взяти швидкий варіант процесора ціною однакового результату: `f32x4.relaxed_madd`, `i32x4.relaxed_dot_i8x16_i7x16_add_s`. Воно корисне нейромережам і шкідливе там, де відповіді мають збігатися до біта.

## 10. Підтримка

Базовий SIMD є в усіх сучасних рушіях: Chrome 91, Firefox 89, Safari 16.4, Node.js 16.4. Модуль з невідомою інструкцією не пройде перевірку **цілком**, навіть якщо функцію ніхто не викликає. Тому для старих рушіїв потрібен окремий файл, а вибір роблять через `WebAssembly.validate` ([[10 WebAssembly JavaScript API|приклад перевірки]]).

## 11. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «Чотири доріжки — рівно в чотири рази швидше» | обмежує пам'ять: великі масиви вибирають її пропускну здатність |
| «`i32x4.gt_s` дає 0 або 1» | дає 0 або −1 у кожній доріжці |
| «Адреса мусить бути кратна 16» | невирівняний доступ дозволений, інколи повільніший |
| «Є 256-бітні вектори» | у Wasm лише 128 бітів |
| «Компілятор усе зробить сам» | дробові суми та вказівники, що можуть перекритися, він не чіпає |
| «Можна мати запасну гілку в тому самому модулі» | невідома інструкція відхиляє весь модуль |

## 12. Шпаргалка

| Потрібно | Інструкція |
|---|---|
| одне число в усі доріжки | `f32x4.splat` |
| `x > 0 ? x : 0` | `f32x4.max(x, 0)` |
| `cond ? a : b` | `v128.bitselect a b mask` |
| чи є збіг | `v128.any_true` |
| номер першого збігу | `i32.ctz (i8x16.bitmask …)` |
| байти → 16 біт | `i16x8.extend_low_i8x16_u`, `…_high_…` |
| назад із насиченням | `i8x16.narrow_i16x8_u` |
| сума добутків `i16` | `i32x4.dot_i16x8_s` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Скільки бітів у `v128`?

**2.** Скільки доріжок у `i16x8`?

**3.** Що робить `splat`?

**4.** Що таке арифметика з насиченням?

**5.** Як виглядає «правда» у векторному порівнянні?

**6.** Що таке хвіст?

**7.** Чим `shuffle` відрізняється від `swizzle`?

**8.** Що повертає `i8x16.bitmask`?

**9.** Чи можна передати `v128` з JavaScript?

**10.** Що таке Relaxed SIMD?

### Рівень 2. Передбачте

**11.** Додавання із завертанням і насиченням.

```wat
(module
  (func (export "wrap") (param i32 i32) (result i32)
    (i8x16.extract_lane_u 0 (i8x16.add (i8x16.splat (local.get 0)) (i8x16.splat (local.get 1)))))
  (func (export "sat") (param i32 i32) (result i32)
    (i8x16.extract_lane_u 0 (i8x16.add_sat_u (i8x16.splat (local.get 0)) (i8x16.splat (local.get 1))))))
```

Що поверне `wrap(250, 10)`, `sat(250, 10)`, `sat(100, 10)`?

**12.** Маска порівняння.

```wat
(module
  (func (export "f") (param i32) (result i32)
    (i32x4.extract_lane 0 (i32x4.gt_s (i32x4.splat (local.get 0)) (v128.const i32x4 5 5 5 5)))))
```

Що поверне `f(6)`, `f(5)`?

**13.** Номери доріжок.

```wat
(module
  (func (export "f") (result i32)
    (i32x4.extract_lane 2 (v128.const i32x4 10 20 30 40))))
```

Що поверне `f()`?

**14.** Той самий вектор як байти.

```wat
(module
  (func (export "f") (param i32) (result i32)
    (i8x16.extract_lane_u 4 (i32x4.splat (local.get 0)))))
```

Що поверне `f(0x11223344)`?

**15.** `bitmask`.

```wat
(module
  (func (export "f") (result i32)
    (i32x4.bitmask (v128.const i32x4 -1 5 -7 0))))
```

Що поверне `f()`?

**16.** `any_true` і `all_true`.

```wat
(module
  (func (export "any") (param i32) (result i32) (v128.any_true (i32x4.replace_lane 1 (v128.const i32x4 0 0 0 0) (local.get 0))))
  (func (export "all") (param i32) (result i32) (i32x4.all_true (i32x4.replace_lane 1 (v128.const i32x4 1 1 1 1) (local.get 0)))))
```

Що поверне `any(0)`, `any(8)`, `all(0)`, `all(8)`?

**17.** Звуження з насиченням.

```wat
(module
  (func (export "f") (param i32) (result i32)
    (i8x16.extract_lane_u 0
      (i8x16.narrow_i16x8_u (i16x8.splat (local.get 0)) (i16x8.splat (i32.const 0))))))
```

Що поверне `f(300)`, `f(-5)`, `f(77)`?

**18.** `swizzle` з номером поза діапазоном.

```wat
(module
  (func (export "f") (param i32) (result i32)
    (i8x16.extract_lane_u 0
      (i8x16.swizzle
        (v128.const i8x16 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25)
        (i8x16.splat (local.get 0))))))
```

Що поверне `f(0)`, `f(15)`, `f(16)`, `f(255)`?

**19.** Скалярний добуток 16-бітних чисел.

```wat
(module
  (func (export "f") (result i32)
    (i32x4.extract_lane 0
      (i32x4.dot_i16x8_s
        (v128.const i16x8 1 2 3 4 5 6 7 8)
        (v128.const i16x8 10 20 30 40 50 60 70 80)))))
```

Що поверне `f()`?

**20.** `bitselect`.

```wat
(module
  (func (export "f") (param i32) (result i32)
    (i32x4.extract_lane 0
      (v128.bitselect
        (i32x4.splat (i32.const 0xffff))
        (i32x4.splat (i32.const 0))
        (i32x4.splat (local.get 0))))))
```

Що поверне `f(-1)`, `f(0)`, `f(0xff)`?

### Рівень 3. Діагноз

**21.** На 1024 пікселях фільтр правильний, а на 1000 псує сусідні дані.

**22.** `CompileError: invalid value type 's128'` або «SIMD unsupported» у старому браузері.

**23.** Після `i32x4.gt_s` лічильник зменшується замість зростати.

**24.** Середнє двох зображень темніше за обидва.

**25.** Векторна й скалярна суми `f32` різняться в останніх цифрах.

**26.** Компілятор не векторизував цикл `for (…) dst[i] = src[i] * k`.

**27.** SIMD-версія не швидша на масиві у 200 МБ.

**28.** Після множення двох `i8x16` потрібні точні добутки, а інструкції немає.

**29.** `f32x4.div` дає `Infinity` у порожніх доріжках хвоста.

**30.** `f32x4.min` і `Math.min` дають різне для `NaN` після переходу на `pmin`.

### Рівень 4. Напишіть

**31.** Скалярний добуток двох векторів із чотирьох `f32` у пам'яті: `dot4(a, b)`.

**32.** `max16(p)` — найбільший із 16 байтів без знаку.

**33.** `count16(p, byte)` — скільки разів байт трапляється серед 16.

**34.** `reverse16(p)` — перевернути 16 байтів.

**35.** `abs4(p)` — модулі чотирьох `f32` на місці.

**36.** `isAscii16(p)` — чи всі 16 байтів менші за 128.

**37.** `clamp4(p, lo, hi)` для чотирьох `f32`.

**38.** Середнє 16 пар байтів із округленням угору: `avg16(a, b)`, результат за адресою `a`.

**39.** Те саме `add` для масиву `f32`, але в C із `restrict`, щоб компілятор векторизував сам.

**40.** Команду, що показує, чи є в модулі векторні інструкції.

### Рівень 5. Поясніть

**41.** Чому Wasm обрав ширину 128 бітів?

**42.** Чому горизонтальне додавання роблять наприкінці?

**43.** Чому структура масивів краща за масив структур для SIMD?

**44.** Чому маска швидша за розгалуження навіть тоді, коли рахує зайве?

**45.** Коли маска програє?

**46.** Чому зображення часто розширюють до 16 бітів перед множенням?

**47.** Як перевірити векторну функцію?

**48.** Чому прискорення SIMD буває більшим за кількість доріжок?

**49.** Чому автоматична векторизація ненадійна як єдиний засіб?

**50.** Чи варто переходити на SIMD, якщо обробка займає 5% часу?

### Відповіді

1. 128, тобто 16 байтів.
2. Вісім по 16 бітів.
3. Копіює одне значення в усі доріжки.
4. Результат, який не вміщується, притискається до найбільшого або найменшого значення, а не завертається.
5. Усі біти доріжки дорівнюють 1, тобто −1.
6. Останні елементи, яких не вистачає на повний вектор.
7. У `shuffle` номери сталі й беруться з двох векторів, у `swizzle` — задані іншим вектором під час виконання.
8. 16-бітне число зі старших бітів кожного байта.
9. Ні, буде `TypeError`; дані передають через пам'ять.
10. Інструкції, результат яких у крайових випадках може залежати від процесора.
11. `4`, `255`, `110`
12. `-1`, `0`
13. `30`
14. `68`. Байт 4 — молодший байт другої доріжки, `0x44`.
15. `5`. Від'ємні доріжки 0 і 2: 1 + 4.
16. `0`, `1`, `0`, `1`
17. `255`, `0`, `77`
18. `10`, `25`, `0`, `0`
19. `50`. Перша доріжка: 1·10 + 2·20.
20. `65535`, `0`, `255`. Вибір іде по бітах, а не по доріжках: маска `0xff` пропустила лише вісім.
21. Немає обробки хвоста: останній вектор вийшов за кінець.
22. Рушій не знає SIMD. Потрібна друга збірка й вибір через `validate`.
23. «Правда» — це −1. Віднімати маску, а не додавати.
24. Додавання байтів завернулося до ділення. Використати `i8x16.avgr_u` або розширити до 16 бітів.
25. Інший порядок додавання. Порівнювати з допуском; векторна часто навіть точніша.
26. Вказівники можуть перекриватися. Додати `restrict` і перевірити `-msimd128`.
27. Обмежує швидкість пам'яті, а не обчислення. Обробляти шматками, що вміщуються в кеш, або поєднати кілька проходів в один.
28. Добуток не вміщується в байт. Розширити: `i16x8.extmul_low_i8x16_u` і `extmul_high`.
29. Доповнили вектор нулями в дільнику. Доповнювати одиницями або рахувати хвіст окремо.
30. `pmin` визначено як `b < a ? b : a` і не поширює `NaN`. Для точної відповідності — `f32x4.min`.
31.

   ```wat
   (module (memory (export "memory") 1)
     (data (i32.const 0) "\00\00\80\3f\00\00\00\40\00\00\40\40\00\00\80\40")
     (func (export "dot4") (param $a i32) (param $b i32) (result f32) (local $v v128)
       (local.set $v (f32x4.mul (v128.load (local.get $a)) (v128.load (local.get $b))))
       (f32.add
         (f32.add (f32x4.extract_lane 0 (local.get $v)) (f32x4.extract_lane 1 (local.get $v)))
         (f32.add (f32x4.extract_lane 2 (local.get $v)) (f32x4.extract_lane 3 (local.get $v))))))
   ```
32. Складати вектор сам із собою, щоразу зсунутим на половину.

   ```wat
   (module (memory (export "memory") 1)
     (data (i32.const 0) "\01\09\03\c8\05\06\07\08\09\0a\0b\0c\0d\0e\0f\10")
     (func $fold (param $v v128) (param $s v128) (result v128)
       (i8x16.max_u (local.get $v) (local.get $s)))
     (func (export "max16") (param $p i32) (result i32) (local $v v128)
       (local.set $v (v128.load (local.get $p)))
       (local.set $v (call $fold (local.get $v) (i8x16.shuffle 8 9 10 11 12 13 14 15 0 1 2 3 4 5 6 7 (local.get $v) (local.get $v))))
       (local.set $v (call $fold (local.get $v) (i8x16.shuffle 4 5 6 7 0 1 2 3 4 5 6 7 0 1 2 3 (local.get $v) (local.get $v))))
       (local.set $v (call $fold (local.get $v) (i8x16.shuffle 2 3 0 1 2 3 0 1 2 3 0 1 2 3 0 1 (local.get $v) (local.get $v))))
       (local.set $v (call $fold (local.get $v) (i8x16.shuffle 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 (local.get $v) (local.get $v))))
       (i8x16.extract_lane_u 0 (local.get $v))))
   ```
33.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "banana, bandana!")
     (func (export "count16") (param $p i32) (param $b i32) (result i32)
       (i32.popcnt
         (i8x16.bitmask
           (i8x16.eq (v128.load (local.get $p)) (i8x16.splat (local.get $b)))))))
   ```
34.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "0123456789abcdef")
     (func (export "at") (param i32) (result i32) (i32.load8_u (local.get 0)))
     (func (export "reverse16") (param $p i32) (local $v v128)
       (local.set $v (v128.load (local.get $p)))
       (v128.store (local.get $p)
         (i8x16.shuffle 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 (local.get $v) (local.get $v)))))
   ```
35.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "\00\00\80\bf")
     (func (export "at") (param i32) (result f32) (f32.load (local.get 0)))
     (func (export "abs4") (param $p i32)
       (v128.store (local.get $p) (f32x4.abs (v128.load (local.get $p))))))
   ```
36. У кожного такого байта старший біт — нуль, тож `bitmask` дорівнює 0.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "plain ascii text\d0\9a")
     (func (export "isAscii16") (param $p i32) (result i32)
       (i32.eqz (i8x16.bitmask (v128.load (local.get $p))))))
   ```
37.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "\00\00\20\41\00\00\80\bf")
     (func (export "at") (param i32) (result f32) (f32.load (local.get 0)))
     (func (export "clamp4") (param $p i32) (param $lo f32) (param $hi f32)
       (v128.store (local.get $p)
         (f32x4.min
           (f32x4.max (v128.load (local.get $p)) (f32x4.splat (local.get $lo)))
           (f32x4.splat (local.get $hi))))))
   ```
38.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "\0a\ff") (data (i32.const 16) "\0d\ff")
     (func (export "at") (param i32) (result i32) (i32.load8_u (local.get 0)))
     (func (export "avg16") (param $a i32) (param $b i32)
       (v128.store (local.get $a) (i8x16.avgr_u (v128.load (local.get $a)) (v128.load (local.get $b))))))
   ```
39.

   ```c
   __attribute__((export_name("add")))
   void add(float *restrict dst, const float *restrict src, int count) {
     for (int i = 0; i < count; i++) dst[i] += src[i];
   }
   ```
40. `npx wasm-objdump -d app.wasm | grep -cE '(i8x16|i16x8|i32x4|f32x4|v128)'`
41. Вона є в усіх поширених процесорах: SSE на x86 і NEON на ARM. Ширші вектори довелося б імітувати.
42. Воно потребує перестановок усередині вектора; у циклі це з'їло б виграш.
43. Однакові поля лежать поруч, тож вектор читається однією інструкцією без перестановок.
44. Помилка передбачення переходу коштує 10–20 тактів, а зайве обчислення вектора — один-два.
45. Коли одна з гілок дуже дорога й потрібна рідко: рахувати її завжди невигідно.
46. Добуток двох байтів займає до 16 бітів; у байтах він утратив би старші розряди.
47. Порівняти зі скалярною на випадкових даних усіх довжин від 0 до 40, з різними початковими адресами та крайніми значеннями.
48. Векторна версія часто прибирає ще й розгалуження або виконує за інструкцію кілька скалярних дій, як-от насичення.
49. Дрібна зміна коду може її вимкнути непомітно. Для критичного ядра потрібні вбудовані функції або тест на наявність інструкцій.
50. Ні: за законом Амдала виграш не перевищить 5%.
