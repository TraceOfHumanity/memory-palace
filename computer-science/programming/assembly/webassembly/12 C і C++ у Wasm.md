# C і C++ у Wasm

WebAssembly створювали насамперед для C і C++: лінійна пам'ять, вказівники-числа й таблиця функцій точно лягають на модель цих мов. Ця нотатка проходить три рівні: чистий clang без бібліотек, WASI SDK зі стандартною бібліотекою та Emscripten для браузера. І показує, де в пам'яті лежать стек, дані й купа.

Пов'язані нотатки: [[06 Лінійна пам'ять|Лінійна пам'ять]], [[07 Таблиці й непрямі виклики|Вказівники на функції]], [[19 WASI|WASI]], [[C — зміст]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти C у Wasm

### Програма для незнайомої плати

Мікроконтролер не має ОС: є лише процесор, пам'ять і ніжки. `wasm32` — така сама «плата»: ніжки — це імпорти й експорти.

### Переїзд із меблями

Чистий clang перевозить лише ваш код. WASI SDK везе й бібліотеку C. Emscripten — ще й «квартиру»: файлову систему, вікно, OpenGL, усе зімітоване через JavaScript.

### Карта місцевості

Уся програма живе в одному масиві байтів: спершу стек, далі глобальні змінні й рядки, решта — купа.

### Ключовий приклад чотирма способами

**sum.c**

```c
#define EXPORT(name) __attribute__((export_name(name)))

static int values[256];

EXPORT("buffer") int *buffer(void) { return values; }

EXPORT("sum") int sum(const int *items, int count) {
  int total = 0;
  for (int i = 0; i < count; i++) total += items[i];
  return total;
}
```

```bash
clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry sum.c -o sum.wasm
wc -c < sum.wasm
```

```text
     504
```

```js
import { load } from './wat.mjs';

const { memory, buffer, sum } = await load('sum.wasm');
new Int32Array(memory.buffer, buffer(), 4).set([5, 10, 15, 20]);
console.log(buffer(), sum(buffer(), 4));
```

```text
65536 50
```

1. **Плата**: немає `main`, є дві «ніжки» — `buffer` і `sum`.
2. **Меблі**: бібліотеки немає, тому файл менший за кілобайт.
3. **Карта**: масив почався з адреси 65536 — одразу після стека.
4. **Межа**: вказівник C — звичайне число для JavaScript.

## 2. Команда по частинах

| Ключ | Навіщо |
|---|---|
| `--target=wasm32` | цільова машина; є й `wasm64` |
| `-O2`, `-O3`, `-Oz` | швидкість або розмір |
| `-nostdlib` | без бібліотеки C і стартового коду |
| `-Wl,--no-entry` | немає функції `_start` |
| `-Wl,--export=name` | експортувати функцію без атрибута |
| `-Wl,--allow-undefined` | невідомі функції стануть імпортами |
| `-msimd128`, `-mtail-call`, `-matomics` | розширення процесора |
| `-flto` | оптимізація через межі файлів |

Clang, що йде з Xcode, знає ціль `wasm32`, але не має компонувальника `wasm-ld`. Тому беруть WASI SDK: там є і він, і бібліотека C.

Якщо в `PATH` є `wasm-opt`, clang з ключем `-O1` і вище сам запускає його наприкінці. Файл стає меншим, але втрачає назви функцій. Вимикає це `--no-wasm-opt` ([[21 Налагодження і розмір модуля|докладніше]]).

**Експорт і імпорт** описують атрибутами:

**host.c**

```c
#define EXPORT(name) __attribute__((export_name(name)))
#define IMPORT(name) __attribute__((import_module("env"), import_name(name)))

IMPORT("log") void host_log(int value);
IMPORT("now") double host_now(void);

EXPORT("run") double run(int count) {
  for (int i = 0; i < count; i++) host_log(i * i);
  return host_now();
}
```

```bash
clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry host.c -o host.wasm
npx wasm-objdump -x -j Import host.wasm | grep func
```

```text
 - func[0] sig=0 <env.log> <- env.log
 - func[1] sig=1 <env.now> <- env.now
```

```js
import { load } from './wat.mjs';

const { run } = await load('host.wasm', { env: { log: (n) => console.log(n), now: () => 12.5 } });
console.log(run(3));
```

```text
0
1
4
12.5
```

У C++ до цього додають `extern "C"`, інакше ім'я буде перетворене компілятором.

## 3. Карта пам'яті

**layout.c**

```c
#define EXPORT(name) __attribute__((export_name(name)))

extern unsigned char __data_end;
extern unsigned char __heap_base;
extern unsigned char __stack_low;
extern unsigned char __stack_high;

static const char text[] = "constant";
static int counter = 7;

__attribute__((noinline)) static unsigned address_of_local(void) {
  volatile int local[4] = {0};
  return (unsigned)&local[0];
}

EXPORT("stackLow") unsigned stack_low(void) { return (unsigned)&__stack_low; }
EXPORT("stackHigh") unsigned stack_high(void) { return (unsigned)&__stack_high; }
EXPORT("local") unsigned local(void) { return address_of_local(); }
EXPORT("text") unsigned text_address(void) { return (unsigned)text; }
EXPORT("counter") unsigned counter_address(void) { counter++; return (unsigned)&counter; }
EXPORT("dataEnd") unsigned data_end(void) { return (unsigned)&__data_end; }
EXPORT("heapBase") unsigned heap_base(void) { return (unsigned)&__heap_base; }
```

```bash
clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry layout.c -o layout.wasm
```

```js
import { load } from './wat.mjs';

const { memory, ...api } = await load('layout.wasm');
for (const [name, address] of Object.entries(api)) console.log(name.padEnd(10), address());
console.log('size'.padEnd(10), memory.buffer.byteLength);
```

```text
stackLow   0
stackHigh  65536
local      65520
text       65536
counter    65548
dataEnd    65552
heapBase   65552
size       131072
```

```text
0 ───────── 65536 ───────────── __heap_base ───────────── розмір пам'яті
  стек ◀──   │  константи, змінні │  купа ──▶
```

**Чому в Wasm узагалі є стек у пам'яті?** Локальні змінні Wasm не мають адрес. Щойно програма пише `&x` або оголошує масив, змінна потрапляє в **тіньовий стек** — ділянку лінійної пам'яті. Вершину тримає глобальна змінна `__stack_pointer`: функція на вході віднімає розмір кадру, на виході додає.

Стек росте донизу, до адреси 0. Переповнення дасть від'ємну адресу, тобто пастку, — корисна властивість такого порядку. Розмір стека — `-Wl,-z,stack-size=1048576`; за замовчуванням лише 64 КіБ, і великий локальний масив легко його вичерпує.

## 4. Бібліотека C: WASI SDK

**hello.c**

```c
#include <stdio.h>

int main(int argc, char **argv) {
  printf("Hello, %s!\n", argc > 1 ? argv[1] : "world");
  return 0;
}
```

**wasi.mjs**

```js
import { readFile } from 'node:fs/promises';
import { WASI } from 'node:wasi';

export const run = async (file, args = [], options = {}) => {
  const wasi = new WASI({ version: 'preview1', args: [file, ...args], ...options });
  const module = await WebAssembly.compile(await readFile(file));
  const instance = await WebAssembly.instantiate(module, wasi.getImportObject());
  return wasi.start(instance);
};
```

```bash
wasm32-wasip1-clang -O2 hello.c -o hello.wasm
npx wasm-opt -Oz --strip-debug hello.wasm -o hello.min.wasm
wc -c hello.wasm hello.min.wasm | head -2
```

```text
  162290 hello.wasm
   22198 hello.min.wasm
```

```js
import { run } from './wasi.mjs';

console.log(await run('hello.wasm', ['Ada']));
```

```text
Hello, Ada!
0
```

Більшість обсягу — `printf` з усіма форматами та налагоджувальні дані бібліотеки. Для друку сталих рядків `puts` значно легший.

**Програма чи бібліотека.** `main` дає «команду»: одна функція `_start`, один запуск. Щоб викликати функції багато разів, збирають **реактор**:

**wave.c**

```c
#include <math.h>
#include <stdlib.h>

#define EXPORT(name) __attribute__((export_name(name)))

EXPORT("alloc") void *alloc(size_t size) { return malloc(size); }
EXPORT("release") void release(void *ptr) { free(ptr); }

EXPORT("wave") void wave(double *out, int count, double step) {
  for (int i = 0; i < count; i++) out[i] = sin(i * step);
}
```

```bash
wasm32-wasip1-clang -O2 -mexec-model=reactor wave.c -o wave.wasm
npx wasm-objdump -x -j Export wave.wasm | grep func
```

```text
 - func[0] <_initialize> -> "_initialize"
 - func[1] <alloc> -> "alloc"
 - func[2] <release> -> "release"
 - func[3] <wave> -> "wave"
```

```js
import { load } from './wat.mjs';

const { memory, _initialize, alloc, release, wave } = await load('wave.wasm');
_initialize();
const ptr = alloc(4 * 8);
wave(ptr, 4, Math.PI / 2);
console.log([...new Float64Array(memory.buffer, ptr, 4)].map((value) => Math.round(value)));
release(ptr);
```

```text
[ 0, 1, 0, -1 ]
```

`_initialize` викликають один раз перед усім іншим: вона запускає конструктори глобальних об'єктів. Імпортів тут немає зовсім: `malloc` і `sin` — звичайний код усередині модуля.

## 5. Що відрізняється від звичної платформи

| Тема | На `wasm32` |
|---|---|
| `sizeof(void *)`, `size_t`, `long` | 4 байти |
| `long long`, `int64_t` | 8 байтів, рідна арифметика |
| `long double` | 16 байтів, програмна реалізація — повільно |
| `*(int *)0` | не падає: адреса 0 існує |
| виклик через неправильний тип функції | пастка |
| `fork`, сигнали, `mmap` | немає |
| потоки | окрема ціль зі спільною пам'яттю |
| `setjmp`, винятки C++ | через інструкції винятків Wasm |

Невизначена поведінка лишається невизначеною: оптимізатор так само викине перевірку `if (x + 1 < x)` для знакового `x`.

## 6. C++

Для функцій, шаблонів і контейнерів нічого особливого не потрібно. Винятки слід увімкнути й для компілятора, і для компонувальника:

**parse.cpp**

```cpp
#include <cstdio>
#include <stdexcept>
#include <string>

int parse(const std::string &text) {
  if (text.empty()) throw std::invalid_argument("empty");
  return std::stoi(text);
}

int main() {
  try {
    std::printf("%d\n", parse("42"));
    parse("");
  } catch (const std::exception &error) {
    std::printf("caught: %s\n", error.what());
  }
}
```

```bash
wasm32-wasip1-clang++ -O2 -fwasm-exceptions -lunwind parse.cpp -o parse.wasm
```

```js
import { run } from './wasi.mjs';

await run('parse.wasm');
```

```text
42
caught: empty
```

Рушій має підтримувати нові інструкції винятків (`exnref`): у Node.js — з 24.15, у старших 24.x потрібен прапорець `--experimental-wasm-exnref`. Без винятків збирають із `-fno-exceptions`, і файл виходить помітно меншим.

## 7. Emscripten

Коли бібліотека чекає файлів, вікна й OpenGL, беруть Emscripten. Він створює пару: `.wasm` і `.js`-обгортку, яка імітує середовище POSIX.

```bash
emcc app.c -O3 -o app.mjs \
  -sEXPORTED_FUNCTIONS=_resize,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=ccall,HEAPU8 \
  -sALLOW_MEMORY_GROWTH
```

```js
import createApp from './app.mjs';

const app = await createApp();
const ptr = app._malloc(bytes.length);
app.HEAPU8.set(bytes, ptr);
app.ccall('resize', null, ['number', 'number'], [ptr, bytes.length]);
app._free(ptr);
```

| Ключ | Дія |
|---|---|
| `-sALLOW_MEMORY_GROWTH` | дозволити ріст пам'яті |
| `-sMODULARIZE`, `-sEXPORT_ES6` | модуль замість глобального `Module` |
| `-sASYNCIFY`, `-sJSPI` | чекати на проміси посеред коду C |
| `--preload-file dir` | покласти файли у віртуальну файлову систему |
| `-pthread` | потоки через worker-и |
| `--bind` | Embind: класи C++ у JavaScript |
| `-sASSERTIONS`, `-fsanitize=address` | перевірки під час розробки |

Оптимізатор прибирає функції, яких ніхто не викликає з C. Тому все, що кличе JavaScript, треба перелічити або позначити `EMSCRIPTEN_KEEPALIVE`.

| | Чистий clang | WASI SDK | Emscripten |
|---|---|---|---|
| Бібліотека C | ні | так | так |
| Де працює | будь-де | WASI-рантайми, Node.js; у браузері — із заглушками | браузер, Node.js |
| Обгортка | ваша | ваша або `jco` | згенерована |
| Найкраще для | маленького ядра | серверних програм і бібліотек | готових великих застосунків |

## 8. Як переносити наявну бібліотеку

1. Зібрати її без змін і прочитати список відсутніх функцій: він показує, чого бракує.
2. Вимкнути зайве в налаштуваннях: потоки, асемблерні вставки, мережу.
3. Написати вузьку обгортку з трьох–п'яти функцій: створити, обробити, звільнити.
4. Перевірити на тих самих тестових даних, що й рідна версія.
5. Лише тоді — SIMD і `wasm-opt`.

Асемблер x86 та ARM не працює; у багатьох бібліотек є запасний варіант на C. Emscripten перекладає вбудовані функції SSE й NEON у SIMD Wasm.

## 9. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «Потрібен Emscripten, щоб зібрати C» | для обчислень досить clang із `wasm-ld` |
| «`long` — 64 біти, бо комп'ютер 64-бітний» | на `wasm32` — 32 біти |
| «Стек C — це стек Wasm» | змінні з адресами живуть у тіньовому стеку в пам'яті |
| «Функцію видно з JS, бо вона не `static`» | її треба експортувати явно |
| «Нульовий вказівник упаде» | запис за адресою 0 пройде мовчки |
| «`_initialize` можна пропустити» | глобальні об'єкти C++ лишаться нествореними |

## 10. Шпаргалка

| Потрібно | Команда або код |
|---|---|
| мінімальний модуль | `clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry a.c -o a.wasm` |
| із бібліотекою C | `wasm32-wasip1-clang -O2 a.c -o a.wasm` |
| набір функцій | `-mexec-model=reactor` |
| експорт | `__attribute__((export_name("f")))` |
| імпорт | `__attribute__((import_module("env"), import_name("f")))` |
| більший стек | `-Wl,-z,stack-size=1048576` |
| межа пам'яті | `-Wl,--max-memory=67108864` |
| менший файл | `-Oz -flto`, потім `wasm-opt -Oz --strip-debug` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чому дорівнює `sizeof(void *)` на `wasm32`?

**2.** Що робить `-nostdlib`?

**3.** Навіщо `-Wl,--no-entry`?

**4.** Що таке тіньовий стек?

**5.** Де зберігається вершина тіньового стека?

**6.** Що позначає `__heap_base`?

**7.** Чим команда відрізняється від реактора?

**8.** Навіщо `extern "C"` у C++?

**9.** Чому `printf` різко збільшує модуль?

**10.** Що дає Emscripten понад WASI SDK?

### Рівень 2. Передбачте

**11.** Розміри типів. Що поверне `f()` на `wasm32`?

```c
__attribute__((export_name("f"))) int f(void) {
  return sizeof(long) * 1000 + sizeof(char *) * 100 + sizeof(long long) * 10 + sizeof(int);
}
```

**12.** Вирівнювання структури. Що поверне `f()`?

```c
struct item { char tag; double value; int id; };
__attribute__((export_name("f"))) int f(void) {
  return sizeof(struct item) * 10 + __builtin_offsetof(struct item, value);
}
```

**13.** Переповнення без знаку.

```c
__attribute__((export_name("f"))) int f(void) {
  unsigned char x = 0;
  x--;
  return x;
}
```

**14.** Чи знаковий `char`?

```c
__attribute__((export_name("f"))) int f(void) {
  char c = (char)0xff;
  return c;
}
```

**15.** Порядок байтів.

```c
__attribute__((export_name("f"))) int f(void) {
  int x = 0x12345678;
  return *(unsigned char *)&x;
}
```

**16.** Статична змінна між викликами: `f()`, `f()`, а потім новий екземпляр і `f()`.

```c
__attribute__((export_name("f"))) int f(void) {
  static int n;
  return ++n;
}
```

**17.** Що поверне порівняння `f(2147483647)` для знакового числа після оптимізації `-O2`?

```c
__attribute__((export_name("f"))) int f(int x) {
  return x + 1 < x;
}
```

**18.** Те саме для числа без знаку: `f(-1)`.

```c
__attribute__((export_name("f"))) int f(unsigned x) {
  return x + 1 < x;
}
```

**19.** Адреса масиву, яку поверне `buffer()` у прикладі з розділу 1, — 65536. Чому не 0?

**20.** Скільки імпортів має `wave.wasm` з розділу 4?

### Рівень 3. Діагноз

**21.** `wasm-ld: error: … undefined symbol: memcpy` зі збиранням `-nostdlib`.

**22.** `wasm-ld: error: entry symbol not defined (pass --no-entry to suppress): _start`.

**23.** `clang: error: unable to execute command: Executable "wasm-ld" doesn't exist!`

**24.** `instance.exports.resize` — `undefined`, хоча функція є в C.

**25.** Функція з `double matrix[200][200]` усередині дає `memory access out of bounds`.

**26.** Рядки після виклику зіпсовані, але лише в реакторі на C++.

**27.** `LinkError: … "wasi_snapshot_preview1" "fd_write"` у браузері.

**28.** `undefined symbol: __cxa_throw`.

**29.** У рідній версії хеш правильний, а у Wasm інший.

**30.** Після `-O3` зник виклик функції, що чистить пароль у пам'яті.

### Рівень 4. Напишіть

**31.** `clamp8(x)` — обмежити число діапазоном 0…255.

**32.** Розподілювач «наростити вказівник», що починає з `__heap_base` і вирівнює до 16.

**33.** Функцію, що рахує голосні у рядку за адресою й довжиною.

**34.** `apply(op, a, b)` через масив вказівників на функції.

**35.** Функцію, що повертає два значення через вказівники: мінімум і максимум масиву.

**36.** Оголошення імпортованої функції `random` з модуля `env`, що повертає `double`.

**37.** Команду для програми з бібліотекою C, оптимізовану за розміром, з міжфайловою оптимізацією.

**38.** Експортуйте з C зсуви полів, щоб JavaScript не дублював їх руками.

**39.** Обгортку в JavaScript, що виділяє, викликає `wave` і гарантовано звільняє.

**40.** Команду Emscripten для бібліотеки з однією функцією `process` і потрібними `malloc` та `free`.

### Рівень 5. Поясніть

**41.** Чому компілятор тримає одні змінні в локальних Wasm, а інші — в пам'яті?

**42.** Чому стек вигідно розмістити на початку пам'яті, перед даними?

**43.** Чому перенесення програми, що грубо приводить типи вказівників на функції, ламається?

**44.** Чому `wasm-opt` дає виграш навіть після `-O3`?

**45.** Чи безпечніша програма на C, коли її зібрали у Wasm?

**46.** Коли обрати чистий clang замість Emscripten?

**47.** Чому бібліотека на POSIX-потоках не працює одразу?

**48.** Чому варто порівнювати результати з рідною збіркою?

**49.** Чому `long double` повільний?

**50.** Як вирішити, чи збирати всю програму, чи лише ядро?

### Відповіді

1. `4`.
2. Не під'єднує бібліотеку C і стартовий код.
3. Повідомити компонувальнику, що функції `_start` немає і це не помилка.
4. Ділянка лінійної пам'яті для локальних змінних, на які беруть адресу, та локальних масивів.
5. У глобальній змінній Wasm `__stack_pointer`.
6. Адресу, з якої починається вільна пам'ять — купа.
7. Команда має `main` і виконується один раз; реактор експортує функції для багатьох викликів.
8. Щоб ім'я функції не перетворювалося і збігалося з очікуваним.
9. Він тягне розбір форматів, перетворення дробових чисел і буферизацію виводу.
10. JavaScript-обгортку, віртуальну файлову систему, SDL, OpenGL через WebGL та інші браузерні імітації.
11. `4484`: `long` — 4, вказівник — 4, `long long` — 8, `int` — 4.
12. `248`: розмір 24, поле `value` зі зсувом 8.
13. `255`: без знаку число завертається за модулем 256.
14. `-1`: на `wasm32` `char` за замовчуванням зі знаком, як на x86. На багатьох ARM-системах — без знаку.
15. `120`, тобто `0x78`: молодший байт лежить першим.
16. `1`, `2`, `1`: статичні змінні лежать у пам'яті екземпляра.
17. `0`: переповнення знакового числа — невизначена поведінка, тож компілятор вважає умову завжди хибною, хоча сама інструкція `i32.add` завертається.
18. `1`: завертання без знаку визначене мовою.
19. Перші 64 КіБ займає стек; дані йдуть після нього.
20. Жодного: `malloc`, `free` та `sin` не потребують хоста.
21. Компілятор сам замінив цикл чи присвоєння структури на `memcpy`. Додати власну реалізацію, увімкнути `-mbulk-memory` або взяти WASI SDK.
22. Немає `main`. Додати `-Wl,--no-entry` або `-mexec-model=reactor`.
23. Системний clang не має компонувальника Wasm. Використати clang із WASI SDK.
24. Її не експортовано, тож компонувальник її прибрав. Додати `export_name` або `-Wl,--export=resize`.
25. Масив займає 320 000 байтів, а стек — 64 КіБ. Перенести в купу або збільшити стек.
26. Не викликано `_initialize`, тож глобальні об'єкти не створено.
27. Бібліотека C використовує WASI. Дати заглушку, підключити браузерну реалізацію WASI або прибрати вивід.
28. Винятки C++ не увімкнено. Додати `-fwasm-exceptions -lunwind` або зібрати без винятків.
29. Код розраховує на 64-бітний `long` або `size_t`. Замінити на `uint64_t`.
30. Оптимізатор вважає запис зайвим. Використати `memset_explicit` або запис через `volatile`.
31.

   ```c
   __attribute__((export_name("clamp8"))) int clamp8(int x) {
     if (x < 0) return 0;
     return x > 255 ? 255 : x;
   }
   ```
32.

   ```c
   #include <stddef.h>

   extern unsigned char __heap_base;
   static size_t top;

   __attribute__((export_name("alloc"))) void *alloc(size_t size) {
     if (top == 0) top = (size_t)&__heap_base;
     size_t start = (top + 15) & ~(size_t)15;
     top = start + size;
     size_t have = __builtin_wasm_memory_size(0);
     size_t need = (top + 65535) / 65536;
     if (need > have && __builtin_wasm_memory_grow(0, need - have) == (size_t)-1) return NULL;
     return (void *)start;
   }
   ```
33.

   ```c
   static int is_vowel(char c) {
     return c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u';
   }

   __attribute__((export_name("vowels"))) int vowels(const char *text, int length) {
     int count = 0;
     for (int i = 0; i < length; i++) count += is_vowel(text[i]);
     return count;
   }

   __attribute__((export_name("demo"))) int demo(void) { return vowels("banana", 6); }
   ```
34.

   ```c
   typedef int (*binary)(int, int);
   static int add(int a, int b) { return a + b; }
   static int sub(int a, int b) { return a - b; }
   static int mul(int a, int b) { return a * b; }
   static const binary operations[] = {add, sub, mul};

   __attribute__((export_name("apply"))) int apply(unsigned op, int a, int b) {
     return op < 3 ? operations[op](a, b) : 0;
   }
   ```
35.

   ```c
   __attribute__((export_name("range"))) void range(const int *v, int n, int *low, int *high) {
     *low = *high = v[0];
     for (int i = 1; i < n; i++) {
       if (v[i] < *low) *low = v[i];
       if (v[i] > *high) *high = v[i];
     }
   }

   __attribute__((export_name("demo"))) int demo(void) {
     static const int values[] = {4, 9, 1, 7};
     int low, high;
     range(values, 4, &low, &high);
     return low * 100 + high;
   }
   ```
36. `__attribute__((import_module("env"), import_name("random"))) double host_random(void);`
37. `wasm32-wasip1-clang -Oz -flto main.c util.c -o app.wasm`
38.

   ```c
   #include <stddef.h>
   struct point { double x; double y; int id; };
   __attribute__((export_name("pointY"))) size_t point_y(void) { return offsetof(struct point, y); }
   __attribute__((export_name("pointSize"))) size_t point_size(void) { return sizeof(struct point); }
   ```
39. `const ptr = alloc(n * 8); try { wave(ptr, n, step); return new Float64Array(memory.buffer, ptr, n).slice(); } finally { release(ptr); }`
40. `emcc lib.c -O3 -sMODULARIZE -sEXPORT_ES6 -sALLOW_MEMORY_GROWTH -sEXPORTED_FUNCTIONS=_process,_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8 -o lib.mjs`
41. Якщо на змінну не беруть адреси, їй досить регістра. Адреса існує лише в лінійній пам'яті.
42. Переповнення йде до від'ємних адрес і дає пастку. Якби стек стояв після даних, він мовчки переписав би їх.
43. `call_indirect` вимагає точної сигнатури, а на звичайному процесорі зайвий або відсутній аргумент часто непомітний.
44. Він знає особливості Wasm: перенумеровує локальні, згортає блоки, прибирає повторювані функції — чого LLVM не робить для цієї цілі.
45. Для системи — так: доступу назовні немає. Для власних даних — ні: переповнення й використання після звільнення лишаються.
46. Коли потрібне обчислювальне ядро без файлів і вікон: файл малий, а обгортку на 20 рядків легко зрозуміти.
47. Потокам потрібні спільна пам'ять, окрема ціль збирання та worker-и з боку хоста.
48. Різна ширина `long`, точність `long double` і приховані помилки пам'яті проявляються саме під час перенесення.
49. Рідного 128-бітного типу немає, тож кожна операція — виклик функції, що рахує цілими числами.
50. Якщо інтерфейс можна написати на веб-технологіях, а складне — обчислення, досить ядра. Увесь застосунок переносять, коли його інтерфейс теж на C++ і переписувати дорожче.
