# Винятки, хвостові виклики і JSPI

Три розширення змінюють те, як працює стек викликів. Винятки дозволяють вийти крізь багато функцій одразу. Хвостові виклики — викликати, не нарощуючи стека. JSPI — призупинити Wasm, поки JavaScript чекає на проміс. Ця нотатка пояснює кожне та показує, навіщо воно мовам.

Пов'язані нотатки: [[05 Керування потоком у Wasm|Керування потоком]], [[09 Валідація, пастки й безпека|Пастки]], [[10 WebAssembly JavaScript API|JavaScript API]], [[12 C і C++ у Wasm|Винятки C++]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти стек викликів

### Стос записок «куди повернутися»

Кожен виклик кладе записку. Повернення знімає верхню. **Виняток** скидає цілу пачку, доки не знайде записку з позначкою «спіймати». **Хвостовий виклик** замінює верхню замість того, щоб класти нову. **JSPI** знімає весь стос, відкладає вбік і згодом кладе назад.

### Естафета

Звичайний виклик: дав завдання й чекаєш результату. Хвостовий: передав паличку й пішов додому — результат отримає той, хто чекав на тебе.

### Закладка в книзі

JSPI кладе закладку посеред функції. Поки файл завантажується, стіл вільний для інших справ.

### Ключовий приклад чотирма способами

**parse.wat**

```wat
(module
  (tag $bad (export "bad") (param i32))
  (func $digit (param $c i32) (result i32)
    (if (i32.gt_u (i32.sub (local.get $c) (i32.const 48)) (i32.const 9))
      (then (throw $bad (local.get $c))))
    (i32.sub (local.get $c) (i32.const 48)))
  (func (export "digitOr") (param $c i32) (param $fallback i32) (result i32)
    (block $caught (result i32)
      (return
        (try_table (result i32) (catch $bad $caught)
          (call $digit (local.get $c)))))
    (drop)
    (local.get $fallback))
  (func (export "strict") (param $c i32) (result i32)
    (call $digit (local.get $c))))
```

```js
import { load } from './wat.mjs';

const { digitOr, strict, bad } = await load('parse.wat');
console.log(digitOr(55, -1), digitOr(65, -1));
try {
  strict(65);
} catch (error) {
  console.log(error instanceof WebAssembly.Exception, error.is(bad), error.getArg(bad, 0));
}
```

```text
7 -1
true true 65
```

1. **Записки**: `throw` скинув кадр `$digit` і зупинився на `try_table`.
2. **Мітка**: `$bad` — вид винятку з одним `i32` усередині.
3. **Перехід**: `catch $bad $caught` — це `br` на блок зі значенням винятку.
4. **JavaScript**: неспійманий виняток приходить як `WebAssembly.Exception`.

## 2. Винятки

**Мітка** (`tag`) визначає вид і типи даних. Її можна експортувати, імпортувати й створити в JavaScript через `new WebAssembly.Tag({ parameters: ['i32'] })`.

| Гілка `try_table` | Що ловить | Що кладе на стек |
|---|---|---|
| `catch $tag $label` | винятки цієї мітки | дані винятку |
| `catch_ref $tag $label` | те саме | дані та `exnref` |
| `catch_all $label` | будь-які | нічого |
| `catch_all_ref $label` | будь-які | `exnref` |

`throw_ref` кидає збережений `exnref` далі. Це потрібно для `finally` та деструкторів C++: прибрати за собою й передати виняток, не знаючи його виду.

**Ціна.** `try_table` на шляху без помилок нічого не виконує: рушій тримає окрему таблицю «з якої адреси — куди переходити». Дорогий сам `throw`: він розгортає стек. Тому винятки — для виняткових ситуацій, а не для звичайних відповідей на зразок «не знайдено».

**Пастку `catch_all` не ловить.** Ділення на нуль чи вихід за межі пам'яті проходить крізь усі обробники модуля до хоста. Зате винятки JavaScript, що пролітають крізь Wasm, `catch_all` спіймає. Щоб дістати сам об'єкт, є мітка `WebAssembly.JSTag`.

**Дві версії.** Перша, з інструкціями `try` та `catch`, встигла потрапити в браузери (Chrome 95, Firefox 100, Safari 15.2), але стандартом Wasm 3.0 стала друга — `try_table` та `exnref`: Chrome 137, Firefox 131, Safari 18.4, Node.js 24.15. Стару позначають як застарілу; рушії підтримують її заради наявних модулів.

До винятків у Wasm компілятори робили обхід через JavaScript: кожен виклик, який міг кинути, йшов крізь обгортку з `try/catch`. Це повільно навіть без помилок.

## 3. Хвостові виклики

**tail.wat**

```wat
(module
  (func $sumTo (param $n i32) (param $acc i64) (result i64)
    (if (result i64) (i32.eqz (local.get $n))
      (then (local.get $acc))
      (else
        (return_call $sumTo
          (i32.sub (local.get $n) (i32.const 1))
          (i64.add (local.get $acc) (i64.extend_i32_u (local.get $n)))))))
  (func $deep (param $n i32) (param $acc i64) (result i64)
    (if (result i64) (i32.eqz (local.get $n))
      (then (local.get $acc))
      (else
        (call $deep
          (i32.sub (local.get $n) (i32.const 1))
          (i64.add (local.get $acc) (i64.extend_i32_u (local.get $n)))))))
  (func (export "tail") (param i32) (result i64) (call $sumTo (local.get 0) (i64.const 0)))
  (func (export "plain") (param i32) (result i64) (call $deep (local.get 0) (i64.const 0))))
```

```js
import { load } from './wat.mjs';

const { tail, plain } = await load('tail.wat');
console.log(tail(10_000_000));
try {
  plain(10_000_000);
} catch (error) {
  console.log(`${error.name}: ${error.message}`);
}
```

```text
50000005000000n
RangeError: Maximum call stack size exceeded
```

`return_call` звільняє кадр **до** виклику. Є також `return_call_indirect` і `return_call_ref`. Результат викликаної функції має збігатися з результатом поточної.

Чому це потрібно:

- **функційні мови** — Scheme, OCaml, Haskell — гарантують, що хвостова рекурсія не переповнить стек;
- **взаємна рекурсія**: `isEven` кличе `isOdd` і навпаки; циклом цього не замінити без злиття функцій;
- **інтерпретатори**: кожна команда — окрема функція, яка хвостовим викликом переходить до наступної. Процесорові легше вгадувати переходи, а компіляторові — розкладати регістри.

Компілятор **не** робить `return_call` сам із `call` перед `return`: це змінило б поведінку (глибину стека, вигляд помилки). У C просять атрибутом `__attribute__((musttail))`.

## 4. JSPI: чекати на проміс

Код на C викликає `read()` і чекає. У браузері читання повертає проміс, а чекати Wasm не вміє. JSPI з'єднує ці світи:

**jspi.wat**

```wat
(module
  (import "env" "loadPrice" (func $loadPrice (param i32) (result f64)))
  (func (export "total") (param $count i32) (result f64) (local $sum f64) (local $i i32)
    (loop $next
      (local.set $sum (f64.add (local.get $sum) (call $loadPrice (local.get $i))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $next (i32.lt_s (local.get $i) (local.get $count))))
    (local.get $sum)))
```

```js
import { load } from './wat.mjs';

const loadPrice = async (id) => {
  await new Promise((resolve) => setTimeout(resolve, 5));
  return (id + 1) * 10;
};

const exports = await load('jspi.wat', {
  env: { loadPrice: new WebAssembly.Suspending(loadPrice) },
});
const total = WebAssembly.promising(exports.total);

const pending = total(3);
console.log(pending instanceof Promise);
console.log(await pending);
```

```text
true
60
```

- `WebAssembly.Suspending(fn)` позначає імпорт, який може повернути проміс.
- `WebAssembly.promising(fn)` робить з експорту функцію, що повертає проміс.
- Коли імпорт повертає проміс, рушій призупиняє весь стек Wasm між ними й віддає керування циклу подій. Коли проміс виконано — продовжує з того самого місця, а відхилення стає винятком.

Код модуля **не змінився** зовсім: для нього `loadPrice` — звичайна синхронна функція.

**Обмеження.** Між `promising` та `Suspending` на стеку мають бути лише кадри Wasm. Якщо посередині є функція JavaScript, буде `SuspendError`: призупинити чужий кадр не можна.

**Повторний вхід.** Поки один виклик спить, JavaScript може викликати модуль знову. Глобальні змінні й тіньовий стек C спільні, тож другий виклик здатен зіпсувати стан першого. Рішення: черга з одним активним викликом або окремі стеки, які готує компілятор.

**Asyncify** — попередник із Binaryen: він переписує функції так, щоб вони вміли зберігати й відновлювати свій стан у лінійній пам'яті. Працює всюди, але збільшує код і сповільнює його. JSPI підтримують Chrome 137, Firefox 153, Safari 27 і Node.js 26; у Node.js 24 потрібен прапорець `--experimental-wasm-jspi`.

## 5. Перемикання стеків

JSPI призупиняє Wasm лише заради JavaScript. Пропозиція **Stack Switching** (третя фаза) дає модулям власні продовження: `cont.new`, `resume`, `suspend`. На них лягають горутини, корутини, генератори та обробники ефектів без переписування коду. Поки її немає, такі мови або ведуть власний стек у пам'яті, або перетворюють функції на автомати станів.

## 6. Що обрати

| Потреба | Засіб |
|---|---|
| звичайна невдача | код результату |
| помилка крізь багато рівнів | винятки |
| порушено припущення програми | `unreachable` |
| необмежена рекурсія у хвості | `return_call` |
| асинхронний API із синхронного коду | JSPI |
| старі браузери | Asyncify або worker із синхронним очікуванням `Atomics.wait` |

## 7. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «`catch_all` ловить пастки» | ні, лише винятки |
| «`try_table` сповільнює код без помилок» | обробник не виконує інструкцій; дорогий лише `throw` |
| «`call` перед `return` сам стане хвостовим» | потрібна явна інструкція |
| «JSPI робить обчислення паралельним» | потік той самий; лише чекання не блокує |
| «JSPI працює крізь колбек JavaScript» | кадри JS посередині заборонені |
| «Під час сну модуль захищений від нових викликів» | ні, захист — ваша справа |

## 8. Шпаргалка

| Потрібно | Запис |
|---|---|
| вид винятку | `(tag $e (param i32))` |
| кинути | `(throw $e (i32.const 1))` |
| спіймати | `(try_table (catch $e $label) …)` |
| `finally` | `catch_all_ref`, прибрати, `throw_ref` |
| кинути з JS | `throw new WebAssembly.Exception(tag, [1])` |
| хвостовий виклик | `(return_call $f args…)` |
| асинхронний імпорт | `new WebAssembly.Suspending(fn)` |
| асинхронний експорт | `WebAssembly.promising(exports.f)` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що таке мітка (`tag`)?

**2.** Чим `catch_all` відрізняється від `catch`?

**3.** Навіщо `exnref`?

**4.** Чи ловить `catch_all` ділення на нуль?

**5.** Що робить `return_call`?

**6.** Яка умова на тип результату для `return_call`?

**7.** Що робить `WebAssembly.Suspending`?

**8.** Що повертає функція, обгорнута `WebAssembly.promising`?

**9.** Чим Asyncify відрізняється від JSPI?

**10.** Що дасть пропозиція Stack Switching?

### Рівень 2. Передбачте

**11.** Спіймати й повернути дані.

```wat
(module
  (tag $e (param i32))
  (func $f (param i32) (result i32)
    (if (i32.lt_s (local.get 0) (i32.const 0)) (then (throw $e (i32.const 99))))
    (local.get 0))
  (func (export "g") (param i32) (result i32)
    (block $h (result i32)
      (try_table (result i32) (catch $e $h)
        (call $f (local.get 0))))))
```

Що поверне `g(5)`, `g(-5)`?

**12.** Дві мітки.

```wat
(module
  (tag $a) (tag $b)
  (func (export "g") (param i32) (result i32)
    (block $onA
      (block $onB
        (try_table (catch $a $onA) (catch $b $onB)
          (if (local.get 0) (then (throw $a)) (else (throw $b)))))
      (return (i32.const 2)))
    (i32.const 1)))
```

Що поверне `g(1)`, `g(0)`?

**13.** Пастка всередині `catch_all`.

```wat
(module
  (func (export "g") (param i32) (result i32)
    (block $h
      (return
        (try_table (result i32) (catch_all $h)
          (i32.div_s (i32.const 10) (local.get 0)))))
    (i32.const -1)))
```

Що поверне `g(2)`, `g(0)`?

**14.** Інша мітка.

```wat
(module
  (tag $a) (tag $b)
  (func (export "g") (result i32)
    (block $outer
      (block $inner
        (try_table (catch_all $outer)
          (try_table (catch $a $inner) (throw $b))))
      (return (i32.const 1)))
    (i32.const 2)))
```

Що поверне `g()`?

**15.** Взаємна рекурсія.

```wat
(module
  (func $even (export "even") (param i32) (result i32)
    (if (i32.eqz (local.get 0)) (then (return (i32.const 1))))
    (return_call $odd (i32.sub (local.get 0) (i32.const 1))))
  (func $odd (param i32) (result i32)
    (if (i32.eqz (local.get 0)) (then (return (i32.const 0))))
    (return_call $even (i32.sub (local.get 0) (i32.const 1)))))
```

Що поверне `even(1000000)`, `even(1000001)`?

**16.** Хвостовий виклик функції з іншим результатом.

```wat
(module
  (func $f (result i64) (i64.const 1))
  (func (export "g") (result i32) (return_call $f)))
```

Чи пройде цей модуль перевірку?

**17.** Хвостовий виклик функції з іншими параметрами.

```wat
(module
  (func $f (param i32 i32) (result i32) (i32.add (local.get 0) (local.get 1)))
  (func (export "g") (result i32) (return_call $f (i32.const 2) (i32.const 3))))
```

Чи пройде цей модуль перевірку?

**18.** Код після `return_call`.

```wat
(module
  (func $f (result i32) (i32.const 7))
  (func (export "g") (result i32)
    (return_call $f)
    (i32.const 9)))
```

Що поверне `g()`?

**19.** Виняток JavaScript крізь `catch_all`.

```js
import { assemble } from './wat.mjs';
const bytes = assemble(`(module (import "e" "f" (func $f))
  (func (export "g") (result i32)
    (block $h (try_table (catch_all $h) (call $f)) (return (i32.const 0)))
    (i32.const 1)))`);
const make = async (f) => (await WebAssembly.instantiate(bytes, { e: { f } })).instance.exports.g();
console.log(await make(() => {}), await make(() => { throw new Error('x'); }));
```

**20.** Імпорт `Suspending`, який повернув не проміс.

```js
import { assemble } from './wat.mjs';
const bytes = assemble('(module (import "e" "f" (func $f (result i32))) (func (export "g") (result i32) (call $f)))');
const { instance } = await WebAssembly.instantiate(bytes, { e: { f: new WebAssembly.Suspending(() => 5) } });
const g = WebAssembly.promising(instance.exports.g);
console.log(g() instanceof Promise, await g());
```

### Рівень 3. Діагноз

**21.** `CompileError: Invalid opcode 0x1f (enable with --experimental-wasm-exnref)`.

**22.** `SuspendError: trying to suspend JS frames`.

**23.** `SuspendError: trying to suspend without WebAssembly.promising`.

**24.** Після двох одночасних викликів `total()` стан переплутався.

**25.** C++ програма закінчується `abort`, хоча є `catch (...)`.

**26.** У JavaScript видно `[object WebAssembly.Exception]` без тексту.

**27.** Парсер удвічі сповільнився, коли «кінець даних» зробили винятком.

**28.** Рекурсивний обхід списку на 200 тисяч вузлів падає з `Maximum call stack size exceeded`.

**29.** `return_call` не допоміг: `n + sum(n - 1)` і далі переповнює стек.

**30.** Модуль з Asyncify вдвічі більший.

### Рівень 4. Напишіть

**31.** `safeSqrt(x)`, яка кидає виняток із самим числом, якщо `x < 0`, та обгортку, що повертає −1.

**32.** `finally`: лічильник `depth` має повернутися до 0, навіть якщо `$work` кинула виняток; виняток летить далі.

**33.** Факторіал із хвостовим викликом для `i64`.

**34.** НСД через хвостову рекурсію.

**35.** Диспетчер: `run(op, x)` хвостовим непрямим викликом переходить до функції з таблиці.

**36.** Кинути виняток із JavaScript і спіймати його в модулі за міткою.

**37.** Чергу для експорту з JSPI, щоб виклики не перетиналися.

**38.** Перевірку, чи є JSPI у цьому середовищі.

**39.** Обробку відхиленого промісу з імпорту `Suspending`.

**40.** C: функцію з гарантованим хвостовим викликом.

### Рівень 5. Поясніть

**41.** Чому пастки не зробили винятками?

**42.** Чому винятки «безкоштовні» без помилок?

**43.** Чому перша версія винятків не стала остаточною?

**44.** Навіщо інтерпретатору хвостові виклики?

**45.** Чому рушій не перетворює хвостовий `call` на `return_call` сам?

**46.** Чим JSPI кращий за перенесення синхронного коду у worker з `Atomics.wait`?

**47.** Чому призупиняти кадри JavaScript заборонено?

**48.** Що спільного між `await` і JSPI?

**49.** Чому деструктори C++ потребують `catch_all_ref`?

**50.** Коли код помилки кращий за виняток?

### Відповіді

1. Оголошення виду винятку з типами даних, які він несе.
2. Ловить винятки будь-якої мітки, але не дає їхніх даних.
3. Зберегти спійманий виняток і кинути його далі через `throw_ref`.
4. Ні, це пастка, а не виняток.
5. Замінює поточний кадр кадром викликаної функції, тож стек не росте.
6. Результати викликаної функції мають збігатися з результатами поточної.
7. Обгортає функцію JavaScript так, що її проміс призупиняє Wasm.
8. Проміс результату.
9. Asyncify переписує код модуля, щоб зберігати стан у пам'яті; JSPI виконує призупинення в рушії.
10. Інструкції для створення й перемикання стеків усередині Wasm: корутини, горутини, генератори.
11. `5`, `99`. Без винятку блок `try_table` повернув 5; з винятком на `$h` прийшло 99.
12. `1`, `2`
13. `5`, пастка `divide by zero`. Пастка пройшла повз обробник.
14. `2`. Внутрішній обробник чекає `$a`, тож `$b` полетів до зовнішнього.
15. `1`, `0`. Мільйон переходів на одному кадрі стека.
16. Ні
17. Так. Параметри можуть відрізнятися, важливий лише результат.
18. `7`. Після хвостового виклику керування не повертається.
19. `0 1`
20. `true 5`. Чекати нема на що, але обгорнутий експорт завжди повертає проміс.
21. Модуль використовує нові винятки, а рушій старий. Оновити рушій, увімкнути прапорець або зібрати без них.
22. Між `promising` і `Suspending` є функція JavaScript, наприклад `forEach` з колбеком. Прибрати її зі стека.
23. Експорт викликали напряму. Обгорнути його у `WebAssembly.promising`.
24. Під час сну першого другий змінив спільні глобальні змінні. Викликати по черзі.
25. Її зібрано без підтримки винятків. Додати `-fwasm-exceptions` до компіляції **і** компонування всіх файлів.
26. Дані винятку — числа, наприклад адреса об'єкта C++. Текст треба дістати за адресою або ловити в модулі.
27. `throw` розгортає стек, а кінець даних — звичайна подія. Повертати код.
28. Переписати циклом або з `return_call`, якщо виклик стоїть у хвості.
29. Після виклику ще є додавання, тож він не хвостовий. Додати параметр-накопичувач.
30. Переписано всі функції, які могли бути на стеку. Обмежити список (`-sASYNCIFY_ONLY`) або перейти на JSPI.
31.

   ```wat
   (module
     (tag $negative (param f64))
     (func $sqrt (param $x f64) (result f64)
       (if (f64.lt (local.get $x) (f64.const 0)) (then (throw $negative (local.get $x))))
       (f64.sqrt (local.get $x)))
     (func (export "safeSqrt") (param $x f64) (result f64)
       (block $h (result f64)
         (return
           (try_table (result f64) (catch $negative $h)
             (call $sqrt (local.get $x)))))
       (drop)
       (f64.const -1)))
   ```
32.

   ```wat
   (module
     (tag $e)
     (global $depth (export "depth") (mut i32) (i32.const 0))
     (func $work (param i32) (if (local.get 0) (then (throw $e))))
     (func $guarded (param $fail i32)
       (local $x exnref)
       (global.set $depth (i32.add (global.get $depth) (i32.const 1)))
       (block $h (result exnref)
         (try_table (catch_all_ref $h) (call $work (local.get $fail)))
         (global.set $depth (i32.sub (global.get $depth) (i32.const 1)))
         (return))
       (local.set $x)
       (global.set $depth (i32.sub (global.get $depth) (i32.const 1)))
       (throw_ref (local.get $x)))
     (func (export "run") (param i32) (result i32)
       (block $h
         (try_table (catch $e $h) (call $guarded (local.get 0)))
         (return (i32.const 0)))
       (i32.const 1)))
   ```
33.

   ```wat
   (module
     (func $go (param $n i64) (param $acc i64) (result i64)
       (if (i64.le_s (local.get $n) (i64.const 1)) (then (return (local.get $acc))))
       (return_call $go
         (i64.sub (local.get $n) (i64.const 1))
         (i64.mul (local.get $acc) (local.get $n))))
     (func (export "fact") (param i64) (result i64)
       (return_call $go (local.get 0) (i64.const 1))))
   ```
34.

   ```wat
   (module
     (func $gcd (export "gcd") (param $a i32) (param $b i32) (result i32)
       (if (i32.eqz (local.get $b)) (then (return (local.get $a))))
       (return_call $gcd (local.get $b) (i32.rem_u (local.get $a) (local.get $b)))))
   ```
35.

   ```wat
   (module
     (type $op (func (param i32) (result i32)))
     (table 2 funcref) (elem (i32.const 0) $inc $neg)
     (func $inc (type $op) (i32.add (local.get 0) (i32.const 1)))
     (func $neg (type $op) (i32.sub (i32.const 0) (local.get 0)))
     (func (export "run") (param $k i32) (param $x i32) (result i32)
       (return_call_indirect (type $op) (local.get $x) (local.get $k))))
   ```
36.

   ```js
   import { assemble } from './wat.mjs';

   const tag = new WebAssembly.Tag({ parameters: ['i32'] });
   const bytes = assemble(`(module
     (import "e" "tag" (tag $t (param i32)))
     (import "e" "f" (func $f))
     (func (export "run") (result i32)
       (block $h (result i32)
         (try_table (catch $t $h) (call $f))
         (i32.const 0))))`);
   const f = () => {
     throw new WebAssembly.Exception(tag, [42]);
   };
   const { instance } = await WebAssembly.instantiate(bytes, { e: { tag, f } });
   console.log(instance.exports.run());
   ```
37.

   ```js
   const serialize = (action) => {
     let last = Promise.resolve();
     return (...args) => {
       const result = last.then(() => action(...args));
       last = result.catch(() => {});
       return result;
     };
   };

   const log = [];
   const slow = serialize(async (name) => {
     log.push(`${name}:start`);
     await new Promise((resolve) => setTimeout(resolve, 2));
     log.push(`${name}:end`);
   });
   await Promise.all([slow('a'), slow('b')]);
   console.log(log.join(' '));
   ```
38. `'Suspending' in WebAssembly && 'promising' in WebAssembly`
39. Відхилення стає винятком у Wasm; якщо модуль його не спіймав, проміс від `promising` теж відхиляється з тією самою помилкою, тож досить `try { await total(3) } catch (error) { … }`.
40. `int loop(int n, int acc) { if (n == 0) return acc; __attribute__((musttail)) return loop(n - 1, acc + n); }`, збирання з `-mtail-call`.
41. Пастка означає помилку в самій програмі, і стан після неї ненадійний. Крім того, оптимізатор мав би зважати на перехід з кожного ділення чи читання пам'яті.
42. Рушій шукає обробник за адресою у таблиці лише тоді, коли стався `throw`; звичайний шлях інструкцій не додає.
43. Спійманий виняток був доступний лише всередині блока `catch`, його не можна було зберегти чи передати. `exnref` робить його звичайним значенням і спрощує перетворення коду.
44. Кожна команда переходить одразу до наступної, без повернення в головний цикл: менше переходів, кращий розподіл регістрів.
45. Зникли б кадри зі стека помилок, а програма, що працює в одному рушії, переповнювала б стек в іншому. Гарантія має бути видимою в коді.
46. Не потребує спільної пам'яті та ізоляції сторінки й не займає окремого потоку. Проте worker не дає довгим обчисленням блокувати сторінку, а JSPI цього не робить.
47. Мова обіцяє, що звичайна функція виконується до кінця без перерви. Призупинення посеред `forEach` зламало б цю обіцянку.
48. Обидва відкладають продовження до виконання промісу. `await` розрізає одну функцію, JSPI — цілий стек викликів Wasm.
49. Їх треба виконати для будь-якого винятку, а потім кинути той самий виняток далі, зокрема чужий.
50. Коли невдача очікувана й обробляється поруч: це дешевше, видно в типі функції та працює в усіх рушіях.
