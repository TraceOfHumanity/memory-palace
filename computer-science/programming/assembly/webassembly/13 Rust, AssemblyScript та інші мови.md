# Rust, AssemblyScript та інші мови

У WebAssembly компілюється кілька десятків мов, але по-різному: Rust дає маленький модуль без середовища виконання, Go везе власний збирач сміття, Kotlin користується збирачем рушія, а Python приносить цілий інтерпретатор. Ця нотатка пояснює, звідки береться різниця, показує роботу з Rust і AssemblyScript та допомагає обрати мову.

Пов'язані нотатки: [[11 Рядки й структури між JS і Wasm|Рядки й структури]], [[12 C і C++ у Wasm|C і C++]], [[18 Збирач сміття WasmGC|Збирач сміття]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти вибір мови

### Що везти з собою

Турист із рюкзаком (Rust, C) бере лише потрібне. Сім'я з фургоном (Go, Python) везе кухню й холодильник. Готель із кухнею на місці (WasmGC) дозволяє приїхати з валізою.

### Хто прибирає

Вручну (C), за правилами власності (Rust), власний прибиральник у модулі (Go, AssemblyScript), прибиральник рушія (Kotlin, Dart, Java).

### Дві сторони перекладача

Мова й JavaScript домовляються через генератор: він читає описи функцій і пише обгортку з обох боків.

### Ключовий приклад чотирма способами

**stats.ts**

```ts
export function mean(values: Float64Array): f64 {
  let sum: f64 = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

export function greet(name: string): string {
  return `Hello, ${name}!`;
}
```

```bash
npx asc stats.ts -O3 --bindings esm -o stats.wasm
wc -c stats.wasm stats.js | head -2
```

```text
    5006 stats.wasm
    3437 stats.js
```

```js
import { mean, greet } from './stats.js';

console.log(mean(new Float64Array([1, 2, 6])), greet('Ada'));
```

```text
3 Hello, Ada!
```

1. **Рюкзак чи фургон**: кілька кілобайтів, більшість — власний збирач сміття.
2. **Прибирання**: рядок `Hello, …` звільнить збирач усередині модуля.
3. **Перекладач**: `--bindings esm` створив `stats.js`, який кодує рядки й масиви.
4. **Мова**: синтаксис TypeScript, але `f64` — справжній тип Wasm.

## 2. Чому розміри такі різні

| Мова | Що везе в модулі | Типовий порядок розміру |
|---|---|---|
| C, Rust, Zig | лише використаний код і розподілювач | кілобайти |
| AssemblyScript | малий збирач сміття | кілобайти |
| Kotlin, Dart, Java (WasmGC) | стандартну бібліотеку без збирача | десятки й сотні кілобайтів |
| TinyGo | спрощене середовище Go | десятки й сотні кілобайтів |
| Go | повне середовище: збирач, планувальник горутин | мегабайти |
| C# (Blazor) | середовище .NET і бібліотеки | мегабайти |
| Python (Pyodide), Ruby, PHP | інтерпретатор цілком | мегабайти й десятки мегабайтів |

Інтерпретатор у Wasm — нормальний підхід для навчальних пісочниць і наукових блокнотів: код мови виконується повільніше, зате без сервера.

## 3. Rust

Rust найчастіше обирають для нових модулів: немає збирача, є перевірка пам'яті під час компіляції та найкращі інструменти.

```bash
rustup target add wasm32-unknown-unknown
cargo new --lib textkit && cd textkit
cargo add wasm-bindgen
```

У `Cargo.toml` бібліотеку оголошують динамічною й налаштовують на розмір:

```toml
[lib]
crate-type = ["cdylib", "rlib"]

[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
panic = "abort"
strip = true
```

```rust
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn slug(title: &str) -> String {
    title
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

#[wasm_bindgen]
pub struct Counter {
    value: u32,
}

#[wasm_bindgen]
impl Counter {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Counter {
        Counter { value: 0 }
    }

    pub fn add(&mut self, step: u32) -> u32 {
        self.value += step;
        self.value
    }
}

#[wasm_bindgen]
pub fn parse(text: &str) -> Result<i32, JsError> {
    Ok(text.trim().parse()?)
}
```

```bash
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen target/wasm32-unknown-unknown/release/textkit.wasm --out-dir pkg --target web
wasm-opt -Oz pkg/textkit_bg.wasm -o pkg/textkit_bg.wasm
```

```js
import init, { slug, Counter, parse } from './pkg/textkit.js';

await init();
console.log(slug('Hello, World!'));
const counter = new Counter();
counter.add(5);
counter.free();
```

| Тип у Rust | У JavaScript | Як передається |
|---|---|---|
| `i32`, `f64`, `bool` | число, логічне | напряму |
| `u64`, `i64` | `BigInt` | напряму |
| `&str`, `String` | рядок | копія через пам'ять |
| `&[f32]`, `Vec<f32>` | `Float32Array` | копія |
| структура з `#[wasm_bindgen]` | клас із `free()` | вказівник |
| `Option<T>` | `undefined` або значення | — |
| `Result<T, JsError>` | значення або виняток | — |
| `JsValue` | будь-що | посилання |

Версія бібліотеки `wasm-bindgen` і однойменної команди мають збігатися: формат опису між ними внутрішній. `wasm-pack` і плагіни збирачів стежать за цим самі.

**`panic!`** у Wasm стає пасткою `unreachable`. Пакет `console_error_panic_hook` друкує текст і місце помилки в консоль.

**Без обгорток** теж можна: `#[unsafe(no_mangle)] pub extern "C" fn add(a: i32, b: i32) -> i32` дає звичайний експорт. Для браузерних API є `web-sys`, для вбудованих об'єктів JavaScript — `js-sys`. Кожен виклик DOM проходить через JavaScript, але генератор ховає це.

Де шукати зайвий розмір: форматування (`format!`, `{:?}`), тексти помилок із перевірок меж, універсальні функції, розгорнуті для кожного типу. Показує це `twiggy top app.wasm`.

## 4. AssemblyScript

Це **не** TypeScript, а окрема мова з його синтаксисом. Типи строгі, `any`, об'єднань типів і повноцінних замикань немає, `number` — це `f64`.

**image.ts**

```ts
export function brighten(ptr: usize, length: i32, delta: i32): void {
  for (let i = 0; i < length; i++) {
    const value = <i32>load<u8>(ptr + i) + delta;
    store<u8>(ptr + i, <u8>min(max(value, 0), 255));
  }
}

export function bits(value: u32): i32 {
  return popcnt(value);
}
```

```bash
npx asc image.ts -O3 --runtime stub --initialMemory 1 -o image.wasm
wc -c < image.wasm
```

```text
     138
```

```js
import { load } from './wat.mjs';

const { memory, brighten, bits } = await load('image.wasm');
const pixels = new Uint8Array(memory.buffer, 1024, 4);
pixels.set([0, 100, 200, 250]);
brighten(1024, 4, 20);
console.log([...pixels], bits(255));
```

```text
[ 20, 120, 220, 255 ] 8
```

`load<T>`, `store<T>`, `popcnt` та інші вбудовані функції — це окремі інструкції Wasm. Такий код — найкоротший шлях від знання WAT до практики.

| Ключ | Збирач |
|---|---|
| `--runtime incremental` | повний, за замовчуванням |
| `--runtime minimal` | без автоматичного запуску |
| `--runtime stub` | ніколи не звільняє |

```bash
for runtime in incremental minimal stub; do
  npx asc stats.ts -Oz --runtime $runtime -o size.wasm
  echo $runtime $(wc -c < size.wasm)
done
```

```text
incremental 4519
minimal 2651
stub 986
```

## 5. Мови зі збирачем рушія

Kotlin/Wasm, Dart (Flutter), Java (через J2CL і TeaVM), OCaml, Scheme компілюють об'єкти в структури [[18 Збирач сміття WasmGC|WasmGC]]. Переваги: власного збирача везти не треба, а цикли посилань між об'єктами модуля та JavaScript прибираються коректно. Потрібен рушій із підтримкою: Chrome 119, Firefox 120, Safari 18.2, Node.js 22 і новіші.

## 6. Go, C#, Python

**Go**: `GOOS=js GOARCH=wasm go build` для браузера разом із файлом `wasm_exec.js`; `GOOS=wasip1` — для WASI, а `//go:wasmexport` експортує функції. **TinyGo** робить модулі значно меншими ціною частини бібліотеки.

**C#**: Blazor виконує .NET у браузері; режим AOT пришвидшує обчислення, але збільшує завантаження.

**Python**: Pyodide — це CPython, зібраний Emscripten, разом із NumPy і pandas. **JavaScript** теж буває всередині Wasm: рушій QuickJS дає пісочницю для скриптів користувачів.

## 7. Як обрати

| Ситуація | Мова |
|---|---|
| нове обчислювальне ядро | Rust |
| є готова бібліотека на C або C++ | та сама мова |
| команда знає лише TypeScript, ядро невелике | AssemblyScript |
| спільна логіка з Android або Flutter | Kotlin, Dart |
| наявний застосунок на .NET | Blazor |
| плагіни різними мовами | [[20 Компонентна модель\|компонентна модель]] |
| користувач пише Python у браузері | Pyodide |

Запитання, які варто поставити: скільки кілобайтів терпить сторінка? Чи є налагодження у вихідному коді? Чи обслуговуватиме хтось цю мову через два роки?

## 8. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «AssemblyScript компілює мій TypeScript» | це інша мова зі схожим синтаксисом |
| «Rust у Wasm автоматично швидший за JS» | залежить від задачі й кількості копій на межі |
| «Структуру Rust прибере збирач JavaScript» | надійно — лише `free()`; `FinalizationRegistry` нічого не гарантує за часом |
| «`wasm-bindgen` потрібен завжди» | для чисел і вказівників досить `extern "C"` |
| «Go дає такі самі малі файли, як Rust» | у модулі їде все середовище виконання |
| «Python у Wasm швидкий, бо Wasm швидкий» | це інтерпретатор усередині віртуальної машини |

## 9. Шпаргалка

| Потрібно | Команда |
|---|---|
| ціль Rust для браузера | `wasm32-unknown-unknown` |
| ціль Rust для WASI | `wasm32-wasip1`, `wasm32-wasip2` |
| згенерувати обгортку | `wasm-bindgen … --target web` |
| усе разом | `wasm-pack build --release --target web` |
| що займає місце | `twiggy top app.wasm` |
| AssemblyScript | `npx asc a.ts -O3 --bindings esm -o a.wasm` |
| Go для WASI | `GOOS=wasip1 GOARCH=wasm go build -o a.wasm` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чому модуль на Go більший за модуль на Rust із тією самою функцією?

**2.** Що робить `wasm-bindgen`?

**3.** Що означає `crate-type = ["cdylib"]`?

**4.** Чи є AssemblyScript підмножиною TypeScript?

**5.** Що таке `wasm32-unknown-unknown`?

**6.** У що перетворюється `panic!` у Wasm?

**7.** Навіщо `panic = "abort"`?

**8.** Які мови виграють від WasmGC?

**9.** Що таке Pyodide?

**10.** Яким інструментом шукають, що займає місце в модулі Rust?

### Рівень 2. Передбачте: AssemblyScript

**11.** Що поверне `f(7, 2)`?

```ts
export function f(a: i32, b: i32): i32 {
  return a / b;
}
```

**12.** Що поверне `f(255)`?

```ts
export function f(x: i32): i32 {
  return <u8>(<u8>x + 1);
}
```

**13.** Що поверне `f(2147483647)`?

```ts
export function f(x: i32): i32 {
  return x + 1;
}
```

**14.** Що поверне `f()`?

```ts
export function f(): i32 {
  return sizeof<usize>();
}
```

**15.** Що поверне `f(-1)`?

```ts
export function f(x: i32): i32 {
  return <u32>x > 0 ? 1 : 0;
}
```

**16.** Чи скомпілюється функція `export function f(x: any): any { return x; }`?

**17.** Чи скомпілюється `let x = 5; x = "five";`?

**18.** Який тип має `const x = 5` в AssemblyScript і який у TypeScript?

**19.** Що поверне `f(5)`?

```ts
export function f(x: i32): f64 {
  return <f64>x / 2;
}
```

**20.** Що поверне `f(40)`?

```ts
export function f(x: i32): i32 {
  return ctz(x);
}
```

### Рівень 3. Діагноз

**21.** `it looks like the Rust project used to create this wasm file was linked against version of wasm-bindgen that uses a different bindgen format`.

**22.** `TypeError: Cannot read properties of undefined (reading '__wbindgen_malloc')`.

**23.** `Error: null pointer passed to rust` після `counter.free()`.

**24.** `recursive use of an object detected which would lead to unsafe aliasing in rust`.

**25.** Рядки з модуля правильні, але пам'ять росте з кожним створеним `Counter`.

**26.** Модуль Rust важить 2 МБ.

**27.** `RuntimeError: unreachable` без жодного пояснення.

**28.** Бібліотека Rust не збирається для `wasm32-unknown-unknown`: `the wasm*-unknown-unknown targets are not supported by default, you may need to enable the "js" feature`.

**29.** В AssemblyScript масив після кількох викликів містить чужі дані.

**30.** Сторінка з Blazor довго стартує.

### Рівень 4. Напишіть

**31.** AssemblyScript: `gcd(a, b)`.

**32.** AssemblyScript: `isLeap(year)`, результат `bool`.

**33.** AssemblyScript: сума байтів за адресою.

**34.** AssemblyScript: лічильник із глобальною змінною.

**35.** AssemblyScript: імпортована функція `log` з модуля `env`.

**36.** Rust: функцію `add` без `wasm-bindgen`.

**37.** Rust: функцію, що приймає `&[f32]` і повертає середнє, для JavaScript.

**38.** Rust: імпорт функції `alert` із JavaScript.

**39.** Профіль Cargo для найменшого файлу.

**40.** Команди, що збирають модуль на Rust для WASI і запускають його у Wasmtime.

### Рівень 5. Поясніть

**41.** Чому Rust зручний для Wasm більше, ніж мови зі збирачем?

**42.** Чому передача `Vec<String>` дорога?

**43.** Чому об'єкт Rust у JavaScript — це число всередині класу?

**44.** Що станеться, якщо JavaScript забуде про `free()` і чому мова не може цього запобігти?

**45.** Коли AssemblyScript — невдалий вибір?

**46.** Чому власний збирач сміття в модулі гірший за збирач рушія?

**47.** Чому інтерпретатор Python у Wasm помітно повільніший за рідний?

**48.** Чому не варто переписувати на Rust функцію, що займає 1% часу?

**49.** Як порівняти дві мови для вашого ядра чесно?

**50.** Чому обгортку варто писати, навіть якщо є генератор?

### Відповіді

1. Go додає збирач сміття, планувальник і відбиття типів; Rust — лише використаний код.
2. Створює обгортку JavaScript і код у модулі, що перетворюють рядки, масиви, структури й помилки.
3. Зібрати бібліотеку з інтерфейсом C, тобто самостійний модуль без метаданих Rust.
4. Ні: це окрема мова зі схожим синтаксисом і типами Wasm.
5. Ціль без ОС і без припущень про хоста: лише 32-бітний Wasm.
6. У пастку `unreachable`, зазвичай після виклику обробника.
7. Не вести код розгортання стека — модуль менший.
8. Мови з керованою пам'яттю: Kotlin, Dart, Java, OCaml.
9. CPython, зібраний у Wasm, з науковими бібліотеками.
10. `twiggy`.
11. `3`: для цілих типів `/` — ділення націло, на відміну від TypeScript.
12. `0`: тип `u8` завертається за модулем 256.
13. `-2147483648`: переповнення `i32` завертається.
14. `4`: адреса 32-бітна.
15. `1`: без знаку −1 — найбільше число.
16. Ні: типу `any` немає, кожне значення повинне мати тип Wasm.
17. Ні: тип `x` — `i32`, як і в TypeScript, а приведення до рядка не відбувається.
18. `i32` та `number`. Літерал із крапкою, `5.0`, має тип `f64`.
19. `2.5`: після приведення ділення вже дробове.
20. `3`: 40 = `101000`, три молодші нулі.
21. Версії бібліотеки й команди різні. Установити команду тієї версії, що в `Cargo.lock`.
22. Функцію викликали до `await init()`.
23. Об'єктом скористалися після звільнення.
24. Метод із `&mut self` викликали повторно, поки перший ще працює, — найчастіше з колбека або паралельної `async`-функції.
25. Не викликають `free()`. Застосувати `using` або `try … finally`.
26. Ймовірно, зібрано без `--release`, з налагоджувальними даними. Далі — `opt-level = "s"`, `lto`, `wasm-opt`.
27. Сталася паніка. Підключити `console_error_panic_hook` і лишити імена у збірці для розробки.
28. Пакет `getrandom` не знає, звідки брати випадкові числа. Увімкнути його варіант для браузера.
29. Посилання, яке тримає JavaScript, не закріплено через `__pin`, і збирач звільнив об'єкт. Обгортка `--bindings` робить це сама.
30. Завантажується середовище .NET. Допомагають обрізання збірок, стиснення, кеш і початковий рендер на сервері.
31.

   ```ts
   export function gcd(a: u32, b: u32): u32 {
     while (b != 0) {
       const rest = a % b;
       a = b;
       b = rest;
     }
     return a;
   }
   ```
32. Для JavaScript без обгорток `bool` — це 0 або 1.

   ```ts
   export function isLeap(year: i32): bool {
     return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
   }
   ```
33.

   ```ts
   export function sum(ptr: usize, length: i32): u32 {
     let total: u32 = 0;
     for (let i = 0; i < length; i++) total += load<u8>(ptr + i);
     return total;
   }
   ```
34.

   ```ts
   let count: i32 = 0;

   export function next(): i32 {
     return ++count;
   }
   ```
35.

   ```ts
   @external("env", "log")
   declare function log(value: i32): void;

   export function run(n: i32): void {
     for (let i = 0; i < n; i++) log(i);
   }
   ```
36. `#[unsafe(no_mangle)] pub extern "C" fn add(a: i32, b: i32) -> i32 { a + b }`; у старіших редакціях мови — просто `#[no_mangle]`.
37. `#[wasm_bindgen] pub fn mean(values: &[f32]) -> f32 { if values.is_empty() { 0.0 } else { values.iter().sum::<f32>() / values.len() as f32 } }`
38. `#[wasm_bindgen] extern "C" { fn alert(message: &str); }`
39. `opt-level = "z"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `strip = true`.
40. `rustup target add wasm32-wasip1`, `cargo build --release --target wasm32-wasip1`, `wasmtime target/wasm32-wasip1/release/app.wasm`.
41. Пам'ять звільняється за правилами, відомими під час компіляції, тож середовище виконання не потрібне, а паузи відсутні.
42. Кожен рядок кодують і копіюють окремо, для кожного — виділення пам'яті.
43. Дані лежать у лінійній пам'яті; класу досить адреси. Копіювати структуру за кожного виклику було б дорого.
44. Пам'ять модуля лишиться зайнятою. Перевірка власності Rust діє лише всередині Rust, а JavaScript може тримати об'єкт скільки завгодно.
45. Коли потрібні пакети npm, динамічні типи чи велика екосистема: їх він не дає.
46. Він додає розмір, не бачить стека викликів рушія і не може прибрати цикл посилань через межу з JavaScript.
47. Кожна операція проходить через інтерпретатор, який сам виконується у Wasm із перевірками й без частини оптимізацій під процесор.
48. Навіть миттєва версія пришвидшить усе на 1%, а складність збирання зросте для всієї команди.
49. Однаковий алгоритм і дані, оптимізовані збірки, вимір разом із передачею даних, розмір після стиснення, кілька браузерів.
50. Вона дає зрозумілі імена, перевірку аргументів і звільнення пам'яті, а заміна мови не торкнеться решти застосунку.
