# Збирач сміття WasmGC

Kotlin, Dart, Java, OCaml створюють тисячі об'єктів і чекають, що хтось їх прибере. Раніше вони везли збирач із собою. WasmGC додає до WebAssembly структури й масиви, якими опікується збирач рушія. Ця нотатка пояснює типи, підтипи й приведення, показує зв'язний список і допомагає зрозуміти, коли це краще за лінійну пам'ять.

Пов'язані нотатки: [[07 Таблиці й непрямі виклики|Посилання]], [[06 Лінійна пам'ять|Лінійна пам'ять]], [[13 Rust, AssemblyScript та інші мови|Мови]], [[05.1-gc-patterns|Збирач сміття у V8]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти WasmGC

### Комора замість поля

Лінійна пам'ять — поле, де ви самі розмічаєте ділянки. WasmGC — комора з коробками: просиш коробку певної форми, отримуєш квиток, а порожні коробки прибирає комірник.

### Клас без методів

Структура — це поля з типами. Методи — звичайні функції, які приймають об'єкт першим параметром; віртуальні лежать у полі як посилання на функції.

### Посилання — не число

На адресу в пам'яті можна додати 4 і потрапити будь-куди. Посилання не можна ні скласти, ні надрукувати, ні вгадати.

### Ключовий приклад чотирма способами

**point.wat**

```wat
(module
  (type $point (struct
    (field $x (mut f64))
    (field $y (mut f64))))
  (func (export "make") (param f64 f64) (result (ref $point))
    (struct.new $point (local.get 0) (local.get 1)))
  (func (export "move") (param $p (ref $point)) (param $dx f64)
    (struct.set $point $x (local.get $p)
      (f64.add (struct.get $point $x (local.get $p)) (local.get $dx))))
  (func (export "x") (param $p (ref $point)) (result f64)
    (struct.get $point $x (local.get $p))))
```

```bash
npx wasm-as -all point.wat -o point.wasm
```

```js
import { load } from './wat.mjs';

const { make, move, x } = await load('point.wasm');
const p = make(1, 2);
move(p, 10);
console.log(x(p), p.x, Object.keys(p).length, Object.getPrototypeOf(p));
try {
  x({ x: 1 });
} catch (error) {
  console.log(`${error.name}: ${error.message}`);
}
```

```text
11 undefined 0 null
TypeError: type incompatibility when transforming from/to JS
```

1. **Комора**: `struct.new` видав коробку, адреси ніде не видно.
2. **Клас**: `move` і `x` — «методи» з явним першим параметром.
3. **Не число**: JavaScript тримає об'єкт, але полів не бачить: `p.x` — `undefined`.
4. **Типи**: чужий об'єкт на межі відхилено.

Модулі з WasmGC тут збирає `wasm-as` із пакета `binaryen`; `wat.mjs` завантажує готовий `.wasm`.

## 2. Структури й масиви

| Інструкція | Дія |
|---|---|
| `struct.new $t` | створити з усіма полями зі стека |
| `struct.new_default $t` | поля — нулі та `null` |
| `struct.get $t $f`, `struct.set $t $f` | прочитати, записати |
| `struct.get_s`, `struct.get_u` | для вузьких полів `i8` та `i16` |
| `array.new $t`, `array.new_default $t` | масив заданої довжини |
| `array.new_fixed $t 3` | із трьох значень на стеку |
| `array.get`, `array.set`, `array.len` | доступ і довжина |
| `array.copy`, `array.fill` | масові операції |
| `array.new_data $t $d` | заповнити із сегмента даних |

Поле без `mut` незмінне. Довжина масиву сталася під час створення й не змінюється. Вихід за межі — пастка `array element access out of bounds`; звернення через `null` — `dereferencing a null pointer`.

Поля можна зробити вузькими — `i8`, `i16`: у структурі вони займають менше, а на стеку стають `i32`.

## 3. Посилання й рекурсивні типи

Список посилається сам на себе. Типи, що згадують один одного, групують у `rec`:

**list.wat**

```wat
(module
  (rec
    (type $node (struct
      (field $value i32)
      (field $next (ref null $node)))))
  (global $head (mut (ref null $node)) (ref.null $node))
  (func (export "push") (param $v i32)
    (global.set $head (struct.new $node (local.get $v) (global.get $head))))
  (func (export "sum") (result i32) (local $s i32) (local $n (ref null $node))
    (local.set $n (global.get $head))
    (block $done
      (loop $next
        (br_if $done (ref.is_null (local.get $n)))
        (local.set $s (i32.add (local.get $s) (struct.get $node $value (local.get $n))))
        (local.set $n (struct.get $node $next (local.get $n)))
        (br $next)))
    (local.get $s))
  (func (export "clear") (global.set $head (ref.null $node))))
```

```bash
npx wasm-as -all list.wat -o list.wasm
```

```js
import { load } from './wat.mjs';

const { push, sum, clear } = await load('list.wasm');
for (let i = 1; i <= 100_000; i++) push(i % 10);
console.log(sum());
clear();
console.log(sum());
```

```text
450000
0
```

`clear` просто забув голову списку. Сто тисяч вузлів прибере збирач — жодного `free`.

`(ref $t)` — точно не порожнє, `(ref null $t)` — може бути порожнім. Перше дозволяє рушію не перевіряти `null`.

## 4. Підтипи й приведення

**shape.wat**

```wat
(module
  (type $shape (sub (struct (field $id i32))))
  (type $circle (sub final $shape (struct (field $id i32) (field $r f64))))
  (type $rect (sub final $shape (struct (field $id i32) (field $w f64) (field $h f64))))
  (func (export "circle") (param f64) (result (ref $shape))
    (struct.new $circle (i32.const 1) (local.get 0)))
  (func (export "rect") (param f64 f64) (result (ref $shape))
    (struct.new $rect (i32.const 2) (local.get 0) (local.get 1)))
  (func (export "area") (param $s (ref $shape)) (result f64)
    (local $c (ref $circle))
    (local $q (ref $rect))
    (block $isCircle (result (ref $circle))
      (block $isRect (result (ref $rect))
        (br_on_cast $isCircle (ref $shape) (ref $circle) (local.get $s))
        (br_on_cast $isRect (ref $shape) (ref $rect))
        (drop)
        (unreachable))
      (local.set $q)
      (return (f64.mul
        (struct.get $rect $w (local.get $q))
        (struct.get $rect $h (local.get $q)))))
    (local.set $c)
    (f64.mul
      (f64.const 3)
      (f64.mul (struct.get $circle $r (local.get $c)) (struct.get $circle $r (local.get $c))))))
```

```bash
npx wasm-as -all shape.wat -o shape.wasm
```

```js
import { load } from './wat.mjs';

const { circle, rect, area } = await load('shape.wasm');
console.log(area(circle(2)), area(rect(3, 4)));
```

```text
12 12
```

- Підтип повторює поля батька на початку й додає свої. Предка вказують явно.
- `sub` дозволяє наслідування, `final` — забороняє; без слова `sub` тип остаточний.
- `ref.test` повертає 1 або 0; `ref.cast` приводить або дає пастку `illegal cast`; `br_on_cast` переходить із уже приведеним посиланням.

Перевірка типу швидка: кожен об'єкт знає свій тип, а той — ланцюжок предків, тож досить одного порівняння на відомій глибині.

**Віртуальні методи** компілятори роблять окремою структурою з посиланнями на функції. Об'єкт має поле на цю таблицю, виклик — `struct.get` і `call_ref`.

## 5. Ієрархія типів

```text
any
├─ eq
│  ├─ i31        маленьке ціле просто в посиланні
│  ├─ struct
│  └─ array
extern           значення хоста
func             функції
```

`i31ref` зберігає 31-бітне число без виділення пам'яті: так OCaml чи Lisp тримають числа поруч з об'єктами в одному полі. `ref.i31` пакує, `i31.get_s` та `i31.get_u` розпаковують.

`ref.eq` порівнює посилання — це той самий об'єкт, а не рівний вміст.

`any` та `extern` — різні світи. `any.convert_extern` і `extern.convert_any` переводять між ними.

## 6. Межа з JavaScript

Об'єкт WasmGC для JavaScript **непрозорий**: полів не видно, додати властивість не можна, прототипу немає. Його можна зберегти, передати назад, покласти в `Map` чи `WeakMap`. Поля віддають через експортовані функції.

```js
import { load } from './wat.mjs';

const { make } = await load('point.wasm');
const p = make(1, 2);
const labels = new WeakMap([[p, 'start']]);
console.log(labels.get(p), typeof p, Object.isFrozen(p));
try {
  p.label = 'x';
} catch (error) {
  console.log(`${error.name}: ${error.message}`);
}
```

```text
start object true
TypeError: WebAssembly objects are opaque
```

Пропозиція **Custom Descriptors** (третя фаза) дозволить прив'язати до типу прототип, щоб об'єкт мав методи в JavaScript.

**Цикли крізь межу.** Об'єкт Wasm тримає обробник події, обробник — об'єкт Wasm. Для збирача рушія це звичайний цикл, і він його прибере. Модуль із власним збирачем такого циклу не бачить і губить пам'ять назавжди. Це найважливіша перевага WasmGC, важливіша за розмір файлу.

Рядки такі мови тримають або масивом `i16`, або справжнім рядком JavaScript через `externref` і [[10 WebAssembly JavaScript API|вбудовані функції `js-string`]].

## 7. Коли що обирати

| | Лінійна пам'ять | WasmGC |
|---|---|---|
| Звільнення | вручну або власним збирачем | збирач рушія |
| Вказівник усередину об'єкта | так | ні |
| Байтове представлення | відоме | приховане |
| Спільна пам'ять потоків | так | ще ні |
| SIMD, масові дані | найкраще | обмежено |
| Багато малих об'єктів і зв'язків | складно | природно |
| Мови | C, C++, Rust, Zig | Kotlin, Dart, Java, OCaml, Scheme |

Обидва способи живуть в одному модулі: об'єкти — у купі рушія, пікселі — у лінійній пам'яті.

WasmGC не підійшов Go і C#: їм потрібні вказівники всередину об'єктів, яких тут немає.

Підтримка: Chrome 119, Firefox 120, Safari 18.2, Node.js 22, Wasmtime 47.

## 8. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «WasmGC — це збирач для лінійної пам'яті» | окрема купа; лінійну ніхто не прибирає |
| «Rust стане швидшим з WasmGC» | він ним не користується |
| «JavaScript читатиме поля як у звичайного об'єкта» | об'єкт непрозорий |
| «Структура з тими самими полями — підтип» | підтип оголошують явно |
| «`ref.cast` повертає `null` у разі невдачі» | дає пастку; для перевірки — `ref.test` або `br_on_cast` |
| «Масив можна подовжити» | лише створити новий і скопіювати |

## 9. Шпаргалка

| Потрібно | Запис |
|---|---|
| структура | `(type $t (struct (field $a (mut i32))))` |
| створити | `(struct.new $t …)` |
| прочитати поле | `(struct.get $t $a (local.get $r))` |
| масив байтів | `(type $bytes (array (mut i8)))` |
| довжина | `(array.len (local.get $a))` |
| підтип | `(type $b (sub $a (struct …)))` |
| перевірити тип | `(ref.test (ref $b) (local.get $x))` |
| мале число як посилання | `(ref.i31 (i32.const 5))` |
| зібрати | `npx wasm-as -all a.wat -o a.wasm` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Хто прибирає структури WasmGC?

**2.** Чи лежать вони в лінійній пам'яті?

**3.** Чим `(ref $t)` відрізняється від `(ref null $t)`?

**4.** Навіщо `rec`?

**5.** Що таке `i31ref`?

**6.** Що робить `ref.test`?

**7.** Що робить `ref.cast` у разі невдачі?

**8.** Чи можна змінити довжину масиву?

**9.** Що означає `final`?

**10.** Що бачить JavaScript в об'єкті WasmGC?

### Рівень 2. Передбачте

**11.** Структура та змінюване поле.

```wat
(module
  (type $box (struct (field $v (mut i32))))
  (func (export "f") (result i32) (local $a (ref null $box)) (local $b (ref null $box))
    (local.set $a (struct.new $box (i32.const 1)))
    (local.set $b (local.get $a))
    (struct.set $box $v (local.get $b) (i32.const 5))
    (struct.get $box $v (local.get $a))))
```

Що поверне `f()`?

**12.** Рівність посилань.

```wat
(module
  (type $box (struct (field i32)))
  (func (export "f") (result i32)
    (ref.eq (struct.new $box (i32.const 1)) (struct.new $box (i32.const 1))))
  (func (export "g") (result i32)
    (ref.eq (ref.i31 (i32.const 1)) (ref.i31 (i32.const 1)))))
```

Що поверне `f()`, `g()`?

**13.** Звернення через `null`.

```wat
(module
  (type $box (struct (field $v i32)))
  (func (export "f") (param i32) (result i32) (local $b (ref null $box))
    (if (local.get 0) (then (local.set $b (struct.new $box (i32.const 7)))))
    (struct.get $box $v (local.get $b))))
```

Що поверне `f(1)`, `f(0)`?

**14.** Масив.

```wat
(module
  (type $ints (array (mut i32)))
  (func (export "f") (param i32) (result i32) (local $a (ref $ints))
    (local.set $a (array.new_fixed $ints 3 (i32.const 10) (i32.const 20) (i32.const 30)))
    (array.get $ints (local.get $a) (local.get 0)))
  (func (export "len") (result i32) (array.len (array.new_default $ints (i32.const 8)))))
```

Що поверне `f(2)`, `f(3)`, `len()`?

**15.** Вузьке поле.

```wat
(module
  (type $t (struct (field $b i8)))
  (func (export "s") (param i32) (result i32) (struct.get_s $t $b (struct.new $t (local.get 0))))
  (func (export "u") (param i32) (result i32) (struct.get_u $t $b (struct.new $t (local.get 0)))))
```

Що поверне `s(255)`, `u(255)`, `u(256)`?

**16.** Перевірка типу.

```wat
(module
  (type $a (sub (struct (field i32))))
  (type $b (sub $a (struct (field i32) (field i32))))
  (func $make (param i32) (result (ref $a))
    (if (result (ref $a)) (local.get 0)
      (then (struct.new $b (i32.const 1) (i32.const 2)))
      (else (struct.new $a (i32.const 1)))))
  (func (export "isB") (param i32) (result i32) (ref.test (ref $b) (call $make (local.get 0))))
  (func (export "isA") (param i32) (result i32) (ref.test (ref $a) (call $make (local.get 0))))
  (func (export "second") (param i32) (result i32)
    (struct.get $b 1 (ref.cast (ref $b) (call $make (local.get 0))))))
```

Що поверне `isB(1)`, `isB(0)`, `isA(1)`, `second(1)`, `second(0)`?

**17.** 31-бітне число.

```wat
(module
  (func (export "s") (param i32) (result i32) (i31.get_s (ref.i31 (local.get 0))))
  (func (export "u") (param i32) (result i32) (i31.get_u (ref.i31 (local.get 0)))))
```

Що поверне `s(-1)`, `u(-1)`, `s(1073741824)`?

**18.** Запис у незмінне поле.

```wat
(module
  (type $t (struct (field $v i32)))
  (func (export "f") (param $r (ref $t)) (struct.set $t $v (local.get $r) (i32.const 1))))
```

Чи пройде цей модуль перевірку?

**19.** Підтип, що змінює тип поля батька.

```wat
(module
  (type $a (sub (struct (field i32))))
  (type $b (sub $a (struct (field i64)))))
```

Чи пройде цей модуль перевірку?

**20.** Підтип остаточного типу.

```wat
(module
  (type $a (struct (field i32)))
  (type $b (sub $a (struct (field i32) (field i32)))))
```

Чи пройде цей модуль перевірку?

### Рівень 3. Діагноз

**21.** `RuntimeError: illegal cast` у програмі на Kotlin/Wasm.

**22.** `RuntimeError: dereferencing a null pointer`.

**23.** `wat2wasm` повідомляє `struct not allowed`.

**24.** `CompileError: invalid value type` у старому Safari.

**25.** `point.x` у JavaScript — `undefined`.

**26.** Пам'ять вкладки росте, хоча об'єкти «прибирає збирач».

**27.** Збирач зупиняє анімацію на кілька мілісекунд.

**28.** `JSON.stringify(point)` дає `{}`.

**29.** Обробка зображення на масиві `i8` WasmGC повільніша, ніж у C.

**30.** Модуль відхилено: локальну змінну `(ref $t)` прочитано до запису.

### Рівень 4. Напишіть

**31.** Структуру `$pair` і функцію `swap(a, b)`, що повертає `a - b` після обміну полів місцями.

**32.** Суму масиву `i32`, створеного з `n` елементів зі значенням `v`.

**33.** Стек чисел на зв'язному списку: `push`, `pop`; порожній `pop` повертає −1.

**34.** Дерево пошуку: вставити число (`insert`) і порахувати висоту (`height`).

**35.** Функцію `kind(x)` для `anyref`: 1 — `i31`, 2 — структура, 0 — решта. Перевірте на `i31` і структурі.

**36.** Зростання масиву: `grow` створює вдвічі довший і копіює вміст.

**37.** Віртуальний метод: структура з полем-посиланням на функцію, виклик через `call_ref`.

**38.** Команду, що збирає модуль WasmGC з текстового файлу.

**39.** Обгортку JavaScript, яка дає точці з розділу 1 властивість `x`.

**40.** Перевірку підтримки WasmGC у рушії.

### Рівень 5. Поясніть

**41.** Чому власний збирач у модулі не може прибрати цикл через JavaScript?

**42.** Чому посилання не мають адрес?

**43.** Чому підтипи вказують явно, а не за збігом полів?

**44.** Чому Kotlin/Wasm з WasmGC менший, ніж із власним збирачем?

**45.** Чому WasmGC не дає вказівників усередину об'єкта?

**46.** Навіщо структури, а не готові «класи» з методами?

**47.** Коли змішувати WasmGC і лінійну пам'ять?

**48.** Чому `i31` вигідний динамічним мовам?

**49.** Чи безпечніший WasmGC за лінійну пам'ять?

**50.** Чому непрозорість об'єктів для JavaScript — свідоме рішення?

### Відповіді

1. Збирач сміття рушія — той самий, що й для об'єктів JavaScript.
2. Ні, в окремій купі рушія; адрес у них немає.
3. Перше ніколи не порожнє, друге може бути `null`.
4. Оголосити разом типи, що посилаються один на одного.
5. Посилання, яке саме містить 31-бітне ціле й не потребує виділення пам'яті.
6. Повертає 1, якщо об'єкт має вказаний тип або його підтип, інакше 0.
7. Спричиняє пастку `illegal cast`.
8. Ні.
9. Від типу не можна утворити підтип.
10. Нічого: непрозорий об'єкт без полів і прототипу.
11. `5`. Обидві змінні посилаються на той самий об'єкт.
12. `0`, `1`. Два об'єкти різні попри однаковий вміст; `i31` порівнюється за значенням.
13. `7`, пастка `dereferencing a null pointer`
14. `30`, пастка `array element access out of bounds`, `8`
15. `-1`, `255`, `0`
16. `1`, `0`, `1`, `2`, пастка `illegal cast`
17. `-1`, `2147483647`, `-1073741824`. Старший біт відкинуто: 2³⁰ у 31 біті зі знаком — від'ємне число.
18. Ні
19. Ні. Поля батька мають зберегтися на тих самих місцях.
20. Ні. Без слова `sub` тип `$a` остаточний.
21. Об'єкт має не той тип, на який розраховували, наприклад після небезпечного приведення. У вихідній мові це `ClassCastException`.
22. Поле чи змінна типу `(ref null …)` порожня.
23. Цей збирач не підтримує WasmGC. Використати `wasm-as -all` або `wasm-tools parse`.
24. WasmGC є з версії 18.2. Потрібна запасна збірка в JavaScript.
25. Поля непрозорі. Експортувати функцію читання.
26. На них лишилися посилання: глобальна змінна, таблиця, замикання або `Map` у JavaScript.
27. Щокадру створюють багато об'єктів. Перевикористовувати їх або перенести масові дані в лінійну пам'ять.
28. У непрозорого об'єкта немає видимих властивостей. Перетворювати через функції модуля.
29. Немає векторного читання з таких масивів, а межі перевіряються на кожному елементі. Дані краще тримати в лінійній пам'яті.
30. Непорожнє посилання не має початкового значення. Записати на всіх шляхах або зробити тип `(ref null $t)`.
31.

   ```wat
   (module
     (type $pair (struct (field $a (mut i32)) (field $b (mut i32))))
     (func (export "swap") (param i32 i32) (result i32) (local $p (ref $pair)) (local $t i32)
       (local.set $p (struct.new $pair (local.get 0) (local.get 1)))
       (local.set $t (struct.get $pair $a (local.get $p)))
       (struct.set $pair $a (local.get $p) (struct.get $pair $b (local.get $p)))
       (struct.set $pair $b (local.get $p) (local.get $t))
       (i32.sub (struct.get $pair $a (local.get $p)) (struct.get $pair $b (local.get $p)))))
   ```
32.

   ```wat
   (module
     (type $ints (array (mut i32)))
     (func $sum (param $a (ref $ints)) (result i32) (local $i i32) (local $s i32)
       (block $done
         (loop $next
           (br_if $done (i32.ge_u (local.get $i) (array.len (local.get $a))))
           (local.set $s (i32.add (local.get $s) (array.get $ints (local.get $a) (local.get $i))))
           (local.set $i (i32.add (local.get $i) (i32.const 1)))
           (br $next)))
       (local.get $s))
     (func (export "test") (param $n i32) (param $v i32) (result i32)
       (call $sum (array.new $ints (local.get $v) (local.get $n)))))
   ```
33.

   ```wat
   (module
     (rec (type $node (struct (field $v i32) (field $next (ref null $node)))))
     (global $top (mut (ref null $node)) (ref.null $node))
     (func (export "push") (param i32)
       (global.set $top (struct.new $node (local.get 0) (global.get $top))))
     (func (export "pop") (result i32) (local $n (ref null $node))
       (local.set $n (global.get $top))
       (if (ref.is_null (local.get $n)) (then (return (i32.const -1))))
       (global.set $top (struct.get $node $next (local.get $n)))
       (struct.get $node $v (local.get $n))))
   ```
34.

   ```wat
   (module
     (rec (type $tree (struct
       (field $k i32)
       (field $l (mut (ref null $tree)))
       (field $r (mut (ref null $tree))))))
     (global $root (mut (ref null $tree)) (ref.null $tree))
     (func $put (param $t (ref null $tree)) (param $k i32) (result (ref $tree)) (local $n (ref $tree))
       (if (ref.is_null (local.get $t))
         (then (return (struct.new $tree (local.get $k) (ref.null $tree) (ref.null $tree)))))
       (local.set $n (ref.as_non_null (local.get $t)))
       (if (i32.lt_s (local.get $k) (struct.get $tree $k (local.get $n)))
         (then (struct.set $tree $l (local.get $n) (call $put (struct.get $tree $l (local.get $n)) (local.get $k))))
         (else (struct.set $tree $r (local.get $n) (call $put (struct.get $tree $r (local.get $n)) (local.get $k)))))
       (local.get $n))
     (func $height (param $t (ref null $tree)) (result i32) (local $a i32) (local $b i32)
       (if (ref.is_null (local.get $t)) (then (return (i32.const 0))))
       (local.set $a (call $height (struct.get $tree $l (local.get $t))))
       (local.set $b (call $height (struct.get $tree $r (local.get $t))))
       (i32.add (i32.const 1)
         (select (local.get $a) (local.get $b) (i32.gt_s (local.get $a) (local.get $b)))))
     (func (export "insert") (param i32) (global.set $root (call $put (global.get $root) (local.get 0))))
     (func (export "height") (result i32) (call $height (global.get $root))))
   ```
35.

   ```wat
   (module
     (type $box (struct (field i32)))
     (func $kind (param $x anyref) (result i32)
       (if (ref.test (ref i31) (local.get $x)) (then (return (i32.const 1))))
       (if (ref.test (ref struct) (local.get $x)) (then (return (i32.const 2))))
       (i32.const 0))
     (func (export "a") (result i32) (call $kind (ref.i31 (i32.const 5))))
     (func (export "b") (result i32) (call $kind (struct.new $box (i32.const 5))))
     (func (export "c") (result i32) (call $kind (ref.null any))))
   ```
36.

   ```wat
   (module
     (type $ints (array (mut i32)))
     (func $grow (param $a (ref $ints)) (result (ref $ints)) (local $b (ref $ints))
       (local.set $b (array.new_default $ints (i32.shl (array.len (local.get $a)) (i32.const 1))))
       (array.copy $ints $ints
         (local.get $b) (i32.const 0)
         (local.get $a) (i32.const 0)
         (array.len (local.get $a)))
       (local.get $b))
     (func (export "test") (param i32) (result i32) (local $a (ref $ints))
       (local.set $a (call $grow (array.new_fixed $ints 2 (i32.const 7) (i32.const 8))))
       (if (i32.eq (local.get 0) (i32.const -1)) (then (return (array.len (local.get $a)))))
       (array.get $ints (local.get $a) (local.get 0))))
   ```
37.

   ```wat
   (module
     (rec
       (type $speak (func (param (ref $animal)) (result i32)))
       (type $animal (struct (field $legs i32) (field $speak (ref $speak)))))
     (elem declare func $dog $bird)
     (func $dog (type $speak) (i32.add (i32.const 100) (struct.get $animal $legs (local.get 0))))
     (func $bird (type $speak) (i32.add (i32.const 200) (struct.get $animal $legs (local.get 0))))
     (func $call (param $a (ref $animal)) (result i32)
       (call_ref $speak (local.get $a) (struct.get $animal $speak (local.get $a))))
     (func (export "dog") (result i32) (call $call (struct.new $animal (i32.const 4) (ref.func $dog))))
     (func (export "bird") (result i32) (call $call (struct.new $animal (i32.const 2) (ref.func $bird)))))
   ```
38. `npx wasm-as -all model.wat -o model.wasm`
39. `class Point { #ref; constructor(x, y) { this.#ref = exports.make(x, y); } get x() { return exports.x(this.#ref); } }`: звільняти нічого не треба.
40. Перевірити `WebAssembly.validate` на найменшому модулі зі структурою:

   ```js
   const probe = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 5, 1, 0x5f, 1, 0x7f, 0]);
   console.log(WebAssembly.validate(probe));
   ```
41. Він бачить лише свою пам'ять і мусить вважати живим усе, на що може посилатися хост; збирач рушія так само вважає живим усе, що тримає модуль.
42. Збирач пересуває об'єкти. Видима адреса завадила б цьому й дозволила б підробляти посилання.
43. Випадково однакові класи різних бібліотек не повинні проходити перевірку приведення; крім того, явний ланцюжок робить її швидкою.
44. Не треба везти код збирача, розподілювача та опису коренів на стеку.
45. Вони ускладнили б збирач: за довільною адресою треба знаходити початок об'єкта. Мови з такими вказівниками поки лишаються на лінійній пам'яті.
46. Моделі об'єктів у мов різні. З полів і посилань на функції кожен компілятор складає свою.
47. Коли є і складні зв'язки об'єктів, і великі однорідні дані: документ редактора — об'єктами, растр — байтами.
48. Малі числа трапляються постійно; без `i31` кожне потребувало б об'єкта в купі.
49. Так: немає виходу за межі об'єкта, використання після звільнення й підроблених вказівників. Логічні помилки лишаються.
50. Рушій може вільно обирати розташування полів і не мусить підтримувати динамічні властивості. Зручний доступ планують додати окремо, через описувачі.
