# Керування потоком у Wasm

У WebAssembly немає ні `goto`, ні `while`, ні `for`. Є блоки, цикли, умови та переходи до міток, які охоплюють поточне місце. Ця нотатка вчить перекладати звичні конструкції у ці чотири цеглини й пояснює, чому перехід на `loop` веде назад, а на `block` — уперед.

Пов'язані нотатки: [[04 Стек, функції й локальні змінні|Стек і функції]], [[07 Таблиці й непрямі виклики|Непрямі виклики]], [[17 Винятки, хвостові виклики і JSPI|Винятки]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти блоки

### Матрьошка

Блоки вкладені один в одного. Перейти можна лише до матрьошки, всередині якої ви стоїте, — не до сусідньої.

### `break` і `continue` з мітками

`br` на `block` — це `break`: вийти за кінець. `br` на `loop` — це `continue`: повернутися на початок. Мітка та сама, напрям задає вид блока.

### Номер поверху

У байтах мітка — число: скільки блоків пройти назовні. 0 — найближчий, 1 — наступний. Це глибина, а не адреса.

### Ключовий приклад чотирма способами

Сума чисел від 1 до `n`:

**sum.wat**

```wat
(module
  (func (export "sum") (param $n i32) (result i32) (local $s i32)
    (block $done
      (loop $next
        (br_if $done (i32.eqz (local.get $n)))
        (local.set $s (i32.add (local.get $s) (local.get $n)))
        (local.set $n (i32.sub (local.get $n) (i32.const 1)))
        (br $next)))
    (local.get $s)))
```

```js
import { load } from './wat.mjs';

const { sum } = await load('sum.wat');
console.log(sum(100), sum(0));
```

```text
5050 0
```

```js
done: {
  next: while (true) {
    if (n === 0) break done;
    s += n;
    n -= 1;
    continue next;
  }
}
```

1. **Матрьошка**: `$next` усередині `$done`.
2. **`break` і `continue`**: `br_if $done` — вихід, `br $next` — новий оберт.
3. **Поверхи**: у байтах це `br_if 1` і `br 0`.
4. **Процесор**: два переходи — один уперед, один назад.

**Цикл сам не повторюється.** Якщо дійти до кінця `loop` без `br`, виконання піде далі. Це найчастіша помилка новачка: `loop` — лише мітка на початку, а не вказівка повторювати.

## 2. Три конструкції й чотири переходи

| Конструкція | Мітка веде | Аналог |
|---|---|---|
| `block` | у кінець | місце для `break` |
| `loop` | на початок | місце для `continue` |
| `if … else` | у кінець | умова; теж має мітку |

| Перехід | Дія |
|---|---|
| `br $l` | завжди |
| `br_if $l` | якщо на вершині стека не нуль |
| `br_table $a $b $c` | за номером: 0 → `$a`, 1 → `$b`, решта → `$c` |
| `return` | вийти з функції |

Є ще `unreachable`: пастка завжди. Нею позначають місце, куди виконання не повинно дійти.

## 3. Переклад звичних конструкцій

**`if … else` зі значенням.** Блок може повертати результат:

**abs.wat**

```wat
(module
  (func (export "abs") (param $x i32) (result i32)
    (if (result i32) (i32.lt_s (local.get $x) (i32.const 0))
      (then (i32.sub (i32.const 0) (local.get $x)))
      (else (local.get $x)))))
```

```js
import { load } from './wat.mjs';

const { abs } = await load('abs.wat');
console.log(abs(-7), abs(7));
```

```text
7 7
```

**`do … while`** найкоротший: умова в кінці, і зовнішній блок не потрібен.

```text
(loop $again
  тіло
  (br_if $again умова))
```

**`while` і `for`.** Компілятори часто перевертають `while` у `do … while` з перевіркою перед входом: так на кожен оберт припадає один перехід замість двох.

```text
(if умова
  (then (loop $again
    тіло
    (br_if $again умова))))
```

**`&&` та `||`.** Арифметичні `i32.and` та `i32.or` обчислюють обидві сторони. Щоб друга не виконувалася, коли перша вже все вирішила, потрібен `if`:

```text
a && b   →  (if (result i32) a (then b) (else (i32.const 0)))
a || b   →  (if (result i32) a (then (i32.const 1)) (else b))
```

Для `a && b` через `i32.and` обидва операнди мають бути саме 0 або 1: `2 and 1` дає 0, хоча обидва правдиві.

**Перевірка на початку функції** — `br_if` із порожнього блока або `return` в `if`.

## 4. `switch` через `br_table`

Блоки вкладають у зворотному порядку: мітка веде в **кінець** свого блока, і саме там стоїть код гілки.

**switch.wat**

```wat
(module
  (func (export "price") (param $kind i32) (result i32)
    (block $other
      (block $large
        (block $medium
          (block $small
            (br_table $small $medium $large $other (local.get $kind)))
          (return (i32.const 100)))
        (return (i32.const 250)))
      (return (i32.const 400)))
    (i32.const -1)))
```

```js
import { load } from './wat.mjs';

const { price } = await load('switch.wat');
console.log([0, 1, 2, 3, -1].map((kind) => price(kind)));
```

```text
[ 100, 250, 400, -1, -1 ]
```

Номер порівнюється без знаку, тому −1 — це величезне число, і спрацьовує мітка за замовчуванням. Окремої перевірки меж не потрібно: останній варіант обов'язковий.

Рушій перетворює велику `br_table` на таблицю адрес, тож вибір із сотні варіантів коштує стільки ж, скільки з трьох. На цьому тримаються інтерпретатори всередині Wasm.

## 5. Блоки, що повертають і приймають значення

Перехід може нести значення. `br $found` у блоці з `(result i32)` забирає одне число й лишає його після блока:

**divisor.wat**

```wat
(module
  (func (export "smallestDivisor") (param $n i32) (result i32) (local $d i32)
    (local.set $d (i32.const 2))
    (block $found (result i32)
      (loop $next
        (drop
          (br_if $found
            (local.get $d)
            (i32.eqz (i32.rem_u (local.get $n) (local.get $d)))))
        (local.set $d (i32.add (local.get $d) (i32.const 1)))
        (br_if $next (i32.le_u (i32.mul (local.get $d) (local.get $d)) (local.get $n))))
      (local.get $n))))
```

```js
import { load } from './wat.mjs';

const { smallestDivisor } = await load('divisor.wat');
console.log(smallestDivisor(91), smallestDivisor(97), smallestDivisor(4));
```

```text
7 97 2
```

Чому `drop`? `br_if` повертає своє значення на стек, якщо перехід **не** відбувся, — щоб обидва шляхи мали відомий стек. Далі воно не потрібне.

Для `loop` перехід несе **параметри**, а не результати: він веде на початок, де чекають вхідні значення. `loop` із параметрами дає змогу обійтися без змінних:

**fact.wat**

```wat
(module
  (func (export "fact") (param $n i64) (result i64)
    (i64.const 1)
    (local.get $n)
    (loop $again (param i64 i64) (result i64)
      (local.set $n)
      (i64.mul (local.get $n))
      (i64.sub (local.get $n) (i64.const 1))
      (br_if $again (i64.gt_s (local.get $n) (i64.const 1)))
      (drop))))
```

```js
import { load } from './wat.mjs';

const { fact } = await load('fact.wat');
console.log(fact(5n), fact(20n));
```

```text
120n 2432902008176640000n
```

Тут на вході циклу лежать «добуток» і «лічильник». `(local.set $n)` без операнда в дужках бере лічильник зі стека, а `(i64.mul (local.get $n))` — добуток, що лишився під ним. Компілятори так пишуть рідко: змінні читати простіше.

## 6. Чому немає `goto`

Структурованість дає три властивості:

1. **Перевірка за один прохід.** Типи на вході й виході кожного блока відомі, тому не треба повторно аналізувати цикли.
2. **Цілісність потоку.** Усі цілі переходу — початки або кінці блоків. Нападник не може перейти в середину інструкції.
3. **Готова структура для оптимізатора.** Цикли вже позначені, їх не треба шукати в графі.

Ціна: компілятор мови з `goto` мусить перебудувати граф. Алгоритми Relooper і Stackifier знаходять для довільного графа вкладені блоки. Якщо цикл має два входи, код перетворюють так, щоб вхід став один, — інколи з додатковою змінною «куди йти».

Довгий цикл у Wasm блокує потік так само, як у JavaScript: сторінка не відповість, доки функція не поверне керування. Перервати її ззовні можна лише завершенням worker-а.

## 7. Недосяжний код

Після `br`, `return` чи `unreachable` виконання не йде далі, тож стек там «будь-який»: перевіряльник приймає код, який бере значення нізвідки. Це потрібно компіляторам, щоб не вирізати хвости вручну.

**dead.wat**

```wat
(module
  (func (export "f") (param $x i32) (result i32)
    (if (local.get $x)
      (then (return (i32.const 1))))
    (unreachable)))
```

```js
import { load } from './wat.mjs';

const { f } = await load('dead.wat');
console.log(f(1));
try {
  f(0);
} catch (error) {
  console.log(`${error.name}: ${error.message}`);
}
```

```text
1
RuntimeError: unreachable
```

`(result i32)` тут виконано, хоч `unreachable` нічого не кладе: перевіряльник знає, що до кінця виконання не дійде.

## 8. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «`loop` повторюється сам» | повторює лише `br` на нього |
| «`br` завжди веде вперед» | на `block` та `if` — у кінець, на `loop` — на початок |
| «`br 0` — перехід на адресу 0» | це глибина: найближчий охопний блок |
| «`br_table` з від'ємним номером — помилка» | спрацює мітка за замовчуванням |
| «`i32.and` — це `&&`» | обчислює обидві сторони й працює з бітами |
| «`if` без `else` може повернути значення» | не може: другий шлях нічого не дав би |

## 9. Шпаргалка

| JavaScript | Wasm |
|---|---|
| `if (c) a; else b;` | `(if c (then a) (else b))` |
| `c ? a : b` | `(if (result t) …)` або `select` |
| `while (c) body` | `(block $o (loop $l (br_if $o (i32.eqz c)) body (br $l)))` |
| `do body while (c)` | `(loop $l body (br_if $l c))` |
| `break` | `br` на зовнішній `block` |
| `continue` | `br` на `loop` або на внутрішній `block` перед кроком |
| `switch` | вкладені `block` + `br_table` |
| `throw new Error` для неможливого | `unreachable` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Куди веде `br` на мітку `block`?

**2.** Куди веде `br` на мітку `loop`?

**3.** Що станеться, коли виконання дійде до кінця `loop`?

**4.** Що означає `br 2` у бінарному коді?

**5.** Скільки міток потребує `br_table` щонайменше?

**6.** Чи можна перейти в сусідній блок?

**7.** Навіщо `unreachable`?

**8.** Що лишає `br_if` на стеку, якщо перехід не відбувся?

**9.** Чи має мітку `if`?

**10.** Чим відрізняються значення, які несе перехід на `block` і на `loop`?

### Рівень 2. Передбачте

**11.** Скільки обертів?

```wat
(module (func (export "f") (result i32) (local $i i32)
  (loop $l
    (local.set $i (i32.add (local.get $i) (i32.const 1))))
  (local.get $i)))
```

Що поверне `f()`?

**12.** А тепер?

```wat
(module (func (export "f") (result i32) (local $i i32)
  (loop $l
    (local.set $i (i32.add (local.get $i) (i32.const 1)))
    (br_if $l (i32.lt_s (local.get $i) (i32.const 5))))
  (local.get $i)))
```

Що поверне `f()`?

**13.** `do … while` з нулем.

```wat
(module (func (export "f") (param $n i32) (result i32) (local $c i32)
  (loop $l
    (local.set $c (i32.add (local.get $c) (i32.const 1)))
    (br_if $l (local.tee $n (i32.shr_u (local.get $n) (i32.const 1)))))
  (local.get $c)))
```

Що поверне `f(0)`, `f(1)`, `f(255)`, `f(256)`?

**14.** Вихід через один блок.

```wat
(module (func (export "f") (param $x i32) (result i32)
  (block $b
    (br_if $b (i32.gt_s (local.get $x) (i32.const 10)))
    (return (i32.const 1)))
  (i32.const 2)))
```

Що поверне `f(5)`, `f(11)`, `f(10)`?

**15.** Перехід несе значення.

```wat
(module (func (export "f") (param $x i32) (result i32)
  (i32.add
    (i32.const 100)
    (block $b (result i32)
      (drop (br_if $b (i32.const 5) (local.get $x)))
      (i32.const 7)))))
```

Що поверне `f(1)`, `f(0)`?

**16.** Глибина замість імен.

```wat
(module (func (export "f") (param i32) (result i32)
  (block
    (block
      (br_if 1 (local.get 0)))
    (return (i32.const 10)))
  (i32.const 20)))
```

Що поверне `f(0)`, `f(1)`?

**17.** `br_table`.

```wat
(module (func (export "f") (param i32) (result i32)
  (block $d (block $a
    (br_table $a $d $a $d (local.get 0)))
    (return (i32.const 1)))
  (i32.const 2)))
```

Що поверне `f(0)`, `f(1)`, `f(2)`, `f(3)`, `f(-1)`?

**18.** Без `return` гілки провалюються.

```wat
(module (func (export "f") (param $k i32) (result i32) (local $r i32)
  (block $two (block $one (block $zero
    (br_table $zero $one $two (local.get $k)))
    (local.set $r (i32.add (local.get $r) (i32.const 1))))
    (local.set $r (i32.add (local.get $r) (i32.const 10))))
  (i32.add (local.get $r) (i32.const 100))))
```

Що поверне `f(0)`, `f(1)`, `f(2)`?

**19.** Побітове «і» замість логічного.

```wat
(module
  (func (export "bits") (param i32 i32) (result i32) (i32.and (local.get 0) (local.get 1)))
  (func (export "logic") (param i32 i32) (result i32)
    (if (result i32) (local.get 0)
      (then (i32.ne (local.get 1) (i32.const 0)))
      (else (i32.const 0)))))
```

Що поверне `bits(2, 1)`, `logic(2, 1)`, `logic(0, 5)`?

**20.** Вкладені цикли.

```wat
(module (func (export "f") (param $n i32) (result i32) (local $i i32) (local $j i32) (local $c i32)
  (loop $outer
    (local.set $j (i32.const 0))
    (loop $inner
      (local.set $c (i32.add (local.get $c) (i32.const 1)))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $inner (i32.le_s (local.get $j) (local.get $i))))
    (local.set $i (i32.add (local.get $i) (i32.const 1)))
    (br_if $outer (i32.lt_s (local.get $i) (local.get $n))))
  (local.get $c)))
```

Що поверне `f(1)`, `f(4)`?

### Рівень 3. Чи коректно

**21.** `if` без `else` з результатом.

```wat
(module (func (export "f") (param i32) (result i32)
  (if (result i32) (local.get 0) (then (i32.const 1)))))
```

Чи пройде цей модуль перевірку?

**22.** Гілки різних типів.

```wat
(module (func (export "f") (param i32) (result i32)
  (if (result i32) (local.get 0)
    (then (i32.const 1))
    (else (f32.const 1)))))
```

Чи пройде цей модуль перевірку?

**23.** `unreachable` замість результату.

```wat
(module (func (export "f") (result i32) unreachable))
```

Чи пройде цей модуль перевірку?

**24.** Блок лишає зайве значення.

```wat
(module (func (export "f")
  (block (i32.const 1))))
```

Чи пройде цей модуль перевірку?

**25.** Перехід із зайвим значенням на стеку.

```wat
(module (func (export "f")
  (block $b
    i32.const 1
    br $b)))
```

Чи пройде цей модуль перевірку?

**26.** Блок бере значення ззовні без параметра.

```wat
(module (func (export "f") (result i32)
  i32.const 1
  (block (result i32)
    i32.const 2
    i32.add)))
```

Чи пройде цей модуль перевірку?

**27.** Те саме з параметром.

```wat
(module (func (export "f") (result i32)
  i32.const 1
  (block (param i32) (result i32)
    i32.const 2
    i32.add)))
```

Чи пройде цей модуль перевірку?

**28.** Мітка, що не охоплює місце переходу.

```wat
(module (func (export "f")
  (block $a)
  (br $a)))
```

Чи пройде цей модуль перевірку?

**29.** Мітки `br_table` з різними типами.

```wat
(module (func (export "f") (param i32) (result i32)
  (block $v (result i32)
    (block $e
      (br_table $v $e (i32.const 1) (local.get 0)))
    (i32.const 2))))
```

Чи пройде цей модуль перевірку?

**30.** Порожній нескінченний цикл.

```wat
(module (func (export "f") (loop $l (br $l))))
```

Чи пройде цей модуль перевірку?

### Рівень 4. Напишіть

**31.** `gcd(a, b)` алгоритмом Евкліда.

**32.** `fib(n)` для `i64` без рекурсії, `fib(0) = 0`.

**33.** `pow(base, exp)` швидким піднесенням до степеня для `i32`.

**34.** `isPrime(n)`.

**35.** `collatz(n)` — кількість кроків до 1.

**36.** `isqrt(n)` — ціла частина кореня методом Ньютона або перебором бітів.

**37.** `daysInMonth(m)` для невисокосного року через `br_table`; для неправильного місяця — 0.

**38.** `safeDiv(a, b)`: 0, якщо ділити не можна.

**39.** `digits(n)` — сума десяткових цифр числа без знаку.

**40.** `continue` у циклі: `sumOdd(n)` — сума непарних від 1 до `n`, парні пропускаються переходом.

### Рівень 5. Поясніть

**41.** Чому компілятори перевертають `while` у `do … while`?

**42.** Чому `br_if` повертає значення, якщо перехід не стався?

**43.** Чому `br_table` не потребує перевірки меж від програміста?

**44.** Як перекласти `goto` з C?

**45.** Чому перевіряльник приймає довільний код після `br`?

**46.** Обчислення триває 10 секунд, і сторінка зависла. Що робити?

**47.** Чому не можна перервати нескінченний цикл Wasm через `setTimeout`?

**48.** Як плагінна система обмежує час чужого модуля, якщо сам модуль цикл не зупинить?

**49.** Коли `br_table` вигідніша за ланцюжок `if`?

**50.** Два вкладені цикли, треба вийти з обох. Чим Wasm зручніший за C?

### Відповіді

1. У кінець блока.
2. На його початок.
3. Піде далі: цикл завершиться.
4. Перехід до третього назовні охопного блока; нумерація з нуля.
5. Одну — за замовчуванням.
6. Ні, лише в той, що охоплює поточне місце.
7. Позначити місце, куди не можна потрапити; якщо потрапили — пастка.
8. Значення, які мав нести перехід.
9. Так; перехід на неї веде за кінець `if`.
10. Для `block` це його результати, для `loop` — його параметри.
11. `1`. Немає `br`, тож тіло виконалося один раз.
12. `5`
13. `1`, `1`, `8`, `9`. Кількість двійкових цифр; нуль теж має одну, бо тіло виконується принаймні раз.
14. `1`, `2`, `1`
15. `105`, `107`
16. `10`, `20`. `br_if 1` вийшов одразу з обох блоків.
17. `1`, `2`, `1`, `2`, `2`
18. `111`, `110`, `100`. Як `switch` без `break`: виконуються всі наступні гілки.
19. `0`, `1`, `0`
20. `1`, `10`. Внутрішній цикл виконується `i + 1` разів: 1 + 2 + 3 + 4.
21. Ні. За хибної умови значення нізвідки взяти.
22. Ні
23. Так. Код після `unreachable` недосяжний, тож тип результату вважається виконаним.
24. Ні. Блок без `(result …)` має лишити стек таким, як був.
25. Так. `br` відкидає все, що блок накопичив, крім значень, які несе мітка.
26. Ні. Блок не бачить стека ззовні, якщо не оголосив `(param i32)`.
27. Так
28. Ні. Блок `$a` уже закрито.
29. Ні. Усі мітки мають нести однаковий набір типів, а `$e` не чекає нічого.
30. Так. Перевірка стежить за типами, а не за завершенням програми.
31.

   ```wat
   (module (func (export "gcd") (param $a i32) (param $b i32) (result i32) (local $t i32)
     (block $done
       (loop $next
         (br_if $done (i32.eqz (local.get $b)))
         (local.set $t (i32.rem_u (local.get $a) (local.get $b)))
         (local.set $a (local.get $b))
         (local.set $b (local.get $t))
         (br $next)))
     (local.get $a)))
   ```
32.

   ```wat
   (module (func (export "fib") (param $n i32) (result i64) (local $a i64) (local $b i64) (local $t i64)
     (local.set $b (i64.const 1))
     (block $done
       (loop $next
         (br_if $done (i32.eqz (local.get $n)))
         (local.set $t (i64.add (local.get $a) (local.get $b)))
         (local.set $a (local.get $b))
         (local.set $b (local.get $t))
         (local.set $n (i32.sub (local.get $n) (i32.const 1)))
         (br $next)))
     (local.get $a)))
   ```
33.

   ```wat
   (module (func (export "pow") (param $b i32) (param $e i32) (result i32) (local $r i32)
     (local.set $r (i32.const 1))
     (block $done
       (loop $next
         (br_if $done (i32.eqz (local.get $e)))
         (if (i32.and (local.get $e) (i32.const 1))
           (then (local.set $r (i32.mul (local.get $r) (local.get $b)))))
         (local.set $b (i32.mul (local.get $b) (local.get $b)))
         (local.set $e (i32.shr_u (local.get $e) (i32.const 1)))
         (br $next)))
     (local.get $r)))
   ```
34.

   ```wat
   (module (func (export "isPrime") (param $n i32) (result i32) (local $d i32)
     (if (i32.lt_u (local.get $n) (i32.const 2)) (then (return (i32.const 0))))
     (local.set $d (i32.const 2))
     (loop $next
       (if (i32.gt_u (i32.mul (local.get $d) (local.get $d)) (local.get $n))
         (then (return (i32.const 1))))
       (if (i32.eqz (i32.rem_u (local.get $n) (local.get $d)))
         (then (return (i32.const 0))))
       (local.set $d (i32.add (local.get $d) (i32.const 1)))
       (br $next))
     (unreachable)))
   ```
35.

   ```wat
   (module (func (export "collatz") (param $n i32) (result i32) (local $c i32)
     (block $done
       (loop $next
         (br_if $done (i32.eq (local.get $n) (i32.const 1)))
         (local.set $n
           (if (result i32) (i32.and (local.get $n) (i32.const 1))
             (then (i32.add (i32.mul (local.get $n) (i32.const 3)) (i32.const 1)))
             (else (i32.shr_u (local.get $n) (i32.const 1)))))
         (local.set $c (i32.add (local.get $c) (i32.const 1)))
         (br $next)))
     (local.get $c)))
   ```
36. Бінарний пошук за бітами: від старшого можливого до молодшого.

   ```wat
   (module (func (export "isqrt") (param $n i32) (result i32) (local $r i32) (local $bit i32) (local $t i32)
     (local.set $bit (i32.const 32768))
     (loop $next
       (local.set $t (i32.or (local.get $r) (local.get $bit)))
       (if (i32.le_u (i32.mul (local.get $t) (local.get $t)) (local.get $n))
         (then (local.set $r (local.get $t))))
       (br_if $next (local.tee $bit (i32.shr_u (local.get $bit) (i32.const 1)))))
     (local.get $r)))
   ```
37.

   ```wat
   (module (func (export "daysInMonth") (param $m i32) (result i32)
     (block $bad
       (block $d31
         (block $d30
           (block $d28
             (br_table $bad $d31 $d28 $d31 $d30 $d31 $d30 $d31 $d31 $d30 $d31 $d30 $d31 $bad (local.get $m)))
           (return (i32.const 28)))
         (return (i32.const 30)))
       (return (i32.const 31)))
     (i32.const 0)))
   ```
38. Обидва небезпечні випадки відсіяно до ділення.

   ```wat
   (module (func (export "safeDiv") (param $a i32) (param $b i32) (result i32)
     (if (i32.eqz (local.get $b)) (then (return (i32.const 0))))
     (if (i32.and
           (i32.eq (local.get $a) (i32.const 0x80000000))
           (i32.eq (local.get $b) (i32.const -1)))
       (then (return (i32.const 0))))
     (i32.div_s (local.get $a) (local.get $b))))
   ```
39.

   ```wat
   (module (func (export "digits") (param $n i32) (result i32) (local $s i32)
     (loop $next
       (local.set $s (i32.add (local.get $s) (i32.rem_u (local.get $n) (i32.const 10))))
       (br_if $next (local.tee $n (i32.div_u (local.get $n) (i32.const 10)))))
     (local.get $s)))
   ```
40. Внутрішній блок закінчується перед кроком лічильника — це й є `continue`.

   ```wat
   (module (func (export "sumOdd") (param $n i32) (result i32) (local $i i32) (local $s i32)
     (block $done
       (loop $next
         (br_if $done (i32.ge_s (local.get $i) (local.get $n)))
         (local.set $i (i32.add (local.get $i) (i32.const 1)))
         (br_if $next (i32.eqz (i32.and (local.get $i) (i32.const 1))))
         (local.set $s (i32.add (local.get $s) (local.get $i)))
         (br $next)))
     (local.get $s)))
   ```
41. Замість двох переходів на оберт — умовного виходу й безумовного повернення — лишається один умовний перехід назад.
42. Щоб тип стека після інструкції був відомий і не залежав від умови.
43. Останню мітку беруть для всіх номерів поза списком, зокрема від'ємних.
44. Перетворити граф переходів на вкладені блоки й цикли. Коли граф для цього не годиться, вводять змінну стану та цикл із `br_table`.
45. Він недосяжний, тож помилки в ньому не проявляться, а компіляторам не потрібно його прибирати.
46. Перенести виклик у worker або ділити роботу на порції й повертати керування між ними.
47. Обробник таймера чекає, доки звільниться потік, а цикл його не звільняє.
48. Хост рахує «паливо» — інструкції, або ставить межу часу, перевірку якої рушій вставляє на початок циклів і функцій. Так робить Wasmtime.
49. Коли варіантів багато й номери йдуть щільно: вибір коштує один непрямий перехід незалежно від кількості.
50. `br` на зовнішній блок виходить з усіх рівнів одразу; у C потрібні `goto` або прапорець.
