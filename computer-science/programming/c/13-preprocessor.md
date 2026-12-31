# C: препроцесор

Препроцесор — перший етап збірки: він обробляє текст файлу **до** компілятора. Усі рядки, що починаються з `#`, — його директиви: вставити файл (`#include`), визначити макрос (`#define`), увімкнути чи вимкнути шматок коду (`#if`, `#ifdef`). Препроцесор не знає C — він працює з токенами і текстом, і саме тому макроси водночас потужні й небезпечні. Ця нотатка — про всі директиви, об'єктні й функціональні макроси та їхні пастки, оператори `#` і `##`, умовну компіляцію, стражі включення, вбудовані макроси, `assert` і `_Static_assert`, X-макроси і `_Generic`.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md), [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md), [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення. Для команд shell блок містить їхній вивід.

---

## 1. Що робить препроцесор

Порядок роботи (спрощено):

1. рядки, що закінчуються `\`, склеюються з наступним;
2. коментарі замінюються пробілом;
3. текст ділиться на **токени препроцесора**;
4. виконуються директиви і розкриваються макроси; вміст `#include` обробляється рекурсивно тим самим способом.

Результат — одна одиниця трансляції без жодної директиви. Подивитися на неї можна командою `clang -E` (`-P` прибирає службові позначки рядків):

Файл `demo.c`:

```c
#define GREETING "hi"
#define TWICE(x) ((x) + (x))

int main(void) {
    const char *s = GREETING;
    return TWICE(3) + s[0];
}
```

```sh
clang -E -P demo.c
```

```text
int main(void) {
    const char *s = "hi";
    return ((3) + (3)) + s[0];
}
```

Директива займає весь рядок і починається з `#` (перед ним можна пробіли). Вона діє від місця появи до кінця одиниці трансляції.

## 2. `#include`

| Форма | Де шукає |
|---|---|
| `#include <stdio.h>` | у системних каталогах і каталогах з `-I` |
| `#include "util.h"` | спершу в каталозі **поточного файлу**, потім як `<…>` |

Препроцесор буквально вставляє вміст файлу на місце директиви. Тому `#include` можна застосувати до будь-якого текстового файлу (інколи так вставляють згенеровані таблиці), а заголовок, включений двічі, дасть двічі ті самі оголошення — від цього захищають **стражі включення** (§6).

Подивитися, де шукаються заголовки:

```sh
echo | clang -E -v -x c - 2>&1 | grep -A3 '#include <...> search starts here' | sed -E 's#/Applications/Xcode.app/\S*|/Library/Developer/\S*#<toolchain>#' | head -3
```

```text
#include <...> search starts here:
 /usr/local/include
 <toolchain>Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/lib/clang/21/include
```

## 3. Об'єктні макроси

`#define ІМ'Я заміна` — кожне подальше входження токена `ІМ'Я` замінюється текстом заміни.

```c
#include <stdio.h>

#define BUFFER_SIZE 256
#define PI 3.14159265358979
#define APP_NAME "notes"
#define EMPTY

int main(void) {
    char buf[BUFFER_SIZE];
    double circle = 2 * PI * 10;
    printf("%zu %.2f %s\n", sizeof buf, circle, APP_NAME EMPTY);
    return 0;
}
```

```text
▶ 256 62.83 notes
```

- Імена макросів пишуть ВЕЛИКИМИ літерами — щоб відрізняти від змінних.
- Заміна не розкривається всередині рядкових літералів і в частинах інших ідентифікаторів: `"BUFFER_SIZE"` і `MY_BUFFER_SIZE` не зачіпаються.
- `#undef ІМ'Я` скасовує макрос.
- Повторне `#define` з іншим значенням — попередження.

**Макрос проти `const` і `enum`.** Макрос не має типу й області видимості, його не видно в налагоджувачі. Для цілих констант часто кращий `enum { BUFFER_SIZE = 256 };` (у C23 — `constexpr int`), для типізованих — `static const`. Але для розміру глобального масиву в C17 потрібен саме константний вираз, і `const int` ним не є. Clang приймає такий код лише як власне розширення і попереджає; GCC видає помилку:

```c
static const int N = 10;
int table[N];
```

```text
⚠ рядок 2: variable length array folded to constant array as an extension [-Wgnu-folding-constant]
```

## 4. Функціональні макроси

```c
#define SQUARE(x) ((x) * (x))
```

Між іменем і `(` **не повинно бути пробілу**, інакше це об'єктний макрос, що замінюється на `(x) ((x) * (x))`.

Макрос — текстова підстановка, а не виклик. Звідси три класичні пастки.

### 4.1. Дужки навколо параметрів і всього тіла

```c
#include <stdio.h>

#define SQ_BAD(x) x * x
#define SQ_HALF(x) (x) * (x)
#define SQ(x) ((x) * (x))
#define DOUBLE_BAD(x) (x) + (x)

int main(void) {
    printf("%d %d\n", SQ_BAD(1 + 2), SQ(1 + 2));
    printf("%d %d\n", 100 / SQ_HALF(5), 100 / SQ(5));
    printf("%d\n", 3 * DOUBLE_BAD(2));
    return 0;
}
```

```text
▶ 5 9
▶ 100 4
▶ 8
```

- `SQ_BAD(1 + 2)` → `1 + 2 * 1 + 2` = 5.
- `100 / SQ_HALF(5)` → `100 / (5) * (5)` = 100.
- `3 * DOUBLE_BAD(2)` → `3 * (2) + (2)` = 8.

Правило: кожен параметр у дужках, і все тіло в дужках.

### 4.2. Подвійне обчислення аргументів

Аргумент підставляється стільки разів, скільки параметр зустрічається в тілі. Побічні ефекти повторюються:

```c
#include <stdio.h>

#define MAX(a, b) ((a) > (b) ? (a) : (b))

static inline int max_fn(int a, int b) {
    return a > b ? a : b;
}

int calls = 0;

int next(void) {
    return ++calls;
}

int main(void) {
    int i = 5, j = 5;
    int m = MAX(i++, 3);
    int n = max_fn(j++, 3);
    printf("%d %d | %d %d\n", m, i, n, j);
    calls = 0;
    int r = MAX(next(), 0);
    printf("%d %d\n", r, calls);
    return 0;
}
```

```text
▶ 6 7 | 5 6
▶ 2 2
```

`MAX(i++, 3)` розкривається в `((i++) > (3) ? (i++) : (3))` — `i` збільшено двічі, а результат — 6, а не 5. `next()` викликано двічі. `static inline` функція такої проблеми не має і перевіряє типи — тому для обчислень її і рекомендують замість макросів.

### 4.3. Макроси з кількох інструкцій: `do { … } while (0)`

```c
#include <stdio.h>

#define SWAP_BAD(a, b) int t = a; a = b; b = t
#define SWAP(a, b) do { int t_ = (a); (a) = (b); (b) = t_; } while (0)

int main(void) {
    int x = 1, y = 2;
    if (x < y) SWAP(x, y);
    else printf("never\n");
    printf("%d %d\n", x, y);
    return 0;
}
```

```text
▶ 2 1
```

`do { … } while (0)` перетворює кілька інструкцій на **одну**, яка вимагає `;` після себе і коректно працює в `if`/`else` без дужок. Варіанти з `{ … }` або без обгортки ламаються:

```c
#define SWAP_BRACES(a, b) { int t = a; a = b; b = t; }

int f(int x, int y) {
    if (x < y) SWAP_BRACES(x, y);
    else return 0;
    return x;
}
```

```text
✗ рядок 5: expected expression
```

`if (…) { … };` — після блоку стоїть порожня інструкція `;`, і `else` вже не має пари.

### 4.4. Чому взагалі макроси, якщо є функції

Макроси потрібні там, де функція не може:

- працювати з будь-яким типом (`MAX` для `int` і `double`), хоча в C11 для цього є `_Generic`;
- отримати ім'я змінної, файл, рядок (`__FILE__`, `__LINE__` у місці виклику);
- породжувати оголошення, імена, код (X-макроси, §9);
- обчислювати константні вирази для розмірів масивів;
- умовна компіляція.

## 5. Оператори `#` і `##`

- `#param` — **рядкування** (stringification): перетворює аргумент на рядковий літерал.
- `a ## b` — **склеювання токенів** (token pasting): з двох токенів робить один.

```c
#include <stdio.h>

#define STR(x) #x
#define SHOW(expr) printf("%s = %d\n", #expr, (expr))
#define CONCAT(a, b) a##b
#define MAKE_GETTER(field) int get_##field(const struct P *p) { return p->field; }

struct P {
    int x, y;
};

MAKE_GETTER(x)
MAKE_GETTER(y)

int main(void) {
    int value12 = 42;
    printf("%s %s\n", STR(hello world), STR(1 + 2));
    SHOW(3 * 4 + 1);
    printf("%d\n", CONCAT(value, 12));
    struct P p = {7, 9};
    printf("%d %d\n", get_x(&p), get_y(&p));
    return 0;
}
```

```text
▶ hello world 1 + 2
▶ 3 * 4 + 1 = 13
▶ 42
▶ 7 9
```

**Подвійне розкриття.** Аргумент `#` і `##` **не розкривається** перед застосуванням. Щоб перетворити на рядок значення макросу, потрібен проміжний рівень:

```c
#include <stdio.h>

#define VERSION 3
#define STR(x) #x
#define XSTR(x) STR(x)

int main(void) {
    printf("%s %s\n", STR(VERSION), XSTR(VERSION));
    printf("%s\n", "line " XSTR(__LINE__));
    return 0;
}
```

```text
▶ VERSION 3
▶ line 9
```

`STR(VERSION)` дає `"VERSION"`, а `XSTR(VERSION)` спершу розкриває аргумент до `3`, а потім передає в `STR` — `"3"`.

## 6. Умовна компіляція

| Директива | Значення |
|---|---|
| `#if вираз` | компілювати, якщо цілий константний вираз ≠ 0 |
| `#ifdef ІМ'Я` | якщо макрос визначено (`#if defined(ІМ'Я)`) |
| `#ifndef ІМ'Я` | якщо не визначено |
| `#elif вираз`, `#elifdef` (C23) | інакше-якщо |
| `#else`, `#endif` | |

У виразах `#if` дозволені цілі константи, макроси, `defined(X)`, арифметика і логіка. Невизначені ідентифікатори вважаються **0**.

```c
#include <stdio.h>

#ifndef DEBUG_LEVEL
#define DEBUG_LEVEL 0
#endif

#if DEBUG_LEVEL >= 2
#define LOG(msg) printf("[debug] %s\n", msg)
#elif DEBUG_LEVEL == 1
#define LOG(msg) printf("[info] %s\n", msg)
#else
#define LOG(msg) ((void)0)
#endif

int main(void) {
    LOG("starting");
#if defined(__APPLE__)
    printf("macOS\n");
#elif defined(__linux__)
    printf("Linux\n");
#else
    printf("other\n");
#endif
#if UNDEFINED_THING
    printf("never\n");
#endif
    printf("%d\n", DEBUG_LEVEL);
    return 0;
}
```

```text
▶ [debug] starting
▶ macOS
▶ 2
```

Застосування:

- **налагодження і логи** — вмикати `-DDEBUG`, вимикати в релізі;
- **платформи** — `__linux__`, `_WIN32`, `__APPLE__`, `__x86_64__`, `__aarch64__`;
- **версії стандарту і компілятора** — `__STDC_VERSION__`, `__GNUC__`, `__clang__`;
- **тимчасово вимкнути код** — `#if 0 … #endif` (на відміну від `/* */` вкладається; але незакритий `/*` усередині все одно зламає директиви, бо коментарі прибираються раніше);
- **стражі включення** (детально в [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md)):

```c
#ifndef UTIL_H
#define UTIL_H

int twice(int x);

#endif
```

Перше включення визначає `UTIL_H`; при другому `#ifndef` хибний, і весь вміст пропускається. Нестандартна, але повсюдно підтримувана альтернатива — `#pragma once`.

## 7. Інші директиви і вбудовані макроси

| Директива | Значення |
|---|---|
| `#error "msg"` | зупинити компіляцію з повідомленням |
| `#warning "msg"` | попередження (стандарт з C23) |
| `#pragma …` | вказівка конкретному компілятору (`once`, `pack`, `GCC diagnostic`) |
| `#line N "file"` | змінити номер рядка і ім'я файлу (для генераторів коду) |
| `#embed "file"` | вставити байти файлу як список чисел (C23) |

```c
#if __STDC_VERSION__ < 202311L
#error "this code needs C23"
#endif

int placeholder;
```

```text
✗ рядок 2: "this code needs C23"
```

Вбудовані макроси:

| Макрос | Значення |
|---|---|
| `__FILE__` | ім'я поточного файлу (рядок) |
| `__LINE__` | номер рядка (ціле) |
| `__func__` | ім'я функції (не макрос, а змінна, C99) |
| `__DATE__`, `__TIME__` | дата і час компіляції |
| `__STDC_VERSION__` | версія стандарту: `201710L` для C17, `202311L` для C23 |
| `__STDC_HOSTED__` | 1 — є повна стандартна бібліотека |
| `__COUNTER__` | лічильник, що зростає (розширення GCC/clang) |

```c
#include <stdio.h>

#define TRACE() printf("%s:%d in %s\n", __FILE__, __LINE__, __func__)

void work(void) {
    TRACE();
}

int main(void) {
    TRACE();
    work();
    printf("%ld\n", __STDC_VERSION__);
    return 0;
}
```

```text
▶ main.c:10 in main
▶ main.c:6 in work
▶ 201710
```

Макрос `TRACE` підставляє `__LINE__` у місці виклику — функція так не змогла б.

## 8. `assert` і `_Static_assert`

`assert(вираз)` з `<assert.h>` перевіряє умову **під час виконання**: якщо хибна — друкує вираз, файл і рядок у `stderr` і викликає `abort()`. Якщо визначено `NDEBUG` (зазвичай у релізних збірках), `assert` розкривається в нічого — тому в ньому **не можна** писати побічні ефекти.

```c
#include <stdio.h>
#include <assert.h>

int divide(int a, int b) {
    assert(b != 0 && "divisor must not be zero");
    return a / b;
}

int main(void) {
    printf("%d\n", divide(10, 2));
    fflush(stdout);
    printf("%d\n", divide(1, 0));
    return 0;
}
```

```text
▶ 5
💥 програму вбито сигналом SIGABRT
```

Програма надрукувала 5, а потім `assert` зупинив її сигналом `SIGABRT` (повідомлення `Assertion failed: …` пішло в `stderr`). Трюк `&& "текст"` додає пояснення в повідомлення: рядковий літерал завжди істинний.

З `-DNDEBUG` перевірки немає:

```c
#include <stdio.h>
#include <assert.h>

int main(void) {
    int checks = 0;
    assert(++checks > 0);
    printf("%d\n", checks);
    return 0;
}
```

```text
▶ 0
```

`++checks` не виконався зовсім — у релізі програма поводиться інакше. `assert` — для перевірки **інваріантів** (того, що «не може статися»), а не для обробки помилок введення, файлів чи пам'яті.

`_Static_assert(вираз, "повідомлення")` (C11; у C23 — `static_assert`, повідомлення необов'язкове) перевіряє константний вираз **під час компіляції**:

```c
#include <stdint.h>

_Static_assert(sizeof(int) == 4, "int must be 32-bit");
_Static_assert(sizeof(void *) == 4, "need 32-bit pointers");

struct Header {
    uint32_t magic;
    uint16_t version;
    uint16_t flags;
};

_Static_assert(sizeof(struct Header) == 8, "Header must be packed into 8 bytes");
```

```text
✗ рядок 4: static assertion failed due to requirement 'sizeof(void *) == 4': need 32-bit pointers
```

Застосування: перевірити припущення про розміри типів, розкладку структур для файлових форматів, відповідність довжини масиву кількості значень `enum`.

## 9. X-макроси

Прийом, що генерує кілька пов'язаних фрагментів коду з одного списку. Список — макрос, що викликає «параметр-макрос» `X` для кожного елемента; кожне використання по-своєму визначає `X`:

```c
#include <stdio.h>
#include <string.h>

#define COLOR_LIST \
    X(RED, 0xFF0000) \
    X(GREEN, 0x00FF00) \
    X(BLUE, 0x0000FF)

typedef enum {
#define X(name, rgb) COLOR_##name,
    COLOR_LIST
#undef X
    COLOR_COUNT
} Color;

static const char *const COLOR_NAMES[] = {
#define X(name, rgb) #name,
    COLOR_LIST
#undef X
};

static const unsigned COLOR_RGB[] = {
#define X(name, rgb) rgb,
    COLOR_LIST
#undef X
};

int color_from_name(const char *s) {
    for (int i = 0; i < COLOR_COUNT; i++)
        if (strcmp(COLOR_NAMES[i], s) == 0) return i;
    return -1;
}

int main(void) {
    for (int c = 0; c < COLOR_COUNT; c++) printf("%s=%06X ", COLOR_NAMES[c], COLOR_RGB[c]);
    printf("| %d %d %d\n", COLOR_COUNT, color_from_name("BLUE"), color_from_name("PINK"));
    return 0;
}
```

```text
▶ RED=FF0000 GREEN=00FF00 BLUE=0000FF | 3 2 -1
```

`enum`, масив назв і масив значень згенеровано з одного списку — додавши колір в одне місце, отримуємо його в усіх трьох. Так пишуть таблиці кодів помилок, опкодів, токенів.

## 10. Варіативні макроси і `_Generic`

**Змінна кількість аргументів** у макросі (C99): `...` у параметрах і `__VA_ARGS__` у тілі. Для випадку «без додаткових аргументів» C23 додав `__VA_OPT__(,)` (раніше — розширення `, ##__VA_ARGS__`).

```c
#include <stdio.h>

#define LOG(fmt, ...) printf("[%s] " fmt "\n", __func__ __VA_OPT__(,) __VA_ARGS__)
#define COUNT_ARGS(...) COUNT_IMPL(__VA_ARGS__, 5, 4, 3, 2, 1, 0)
#define COUNT_IMPL(a, b, c, d, e, n, ...) n

int main(void) {
    LOG("plain");
    LOG("x=%d y=%d", 3, 4);
    printf("%d %d\n", COUNT_ARGS(a, b), COUNT_ARGS(a, b, c, d));
    return 0;
}
```

```text
▶ [main] plain
▶ [main] x=3 y=4
▶ 2 4
```

**`_Generic`** (C11) обирає вираз за **типом** аргументу під час компіляції — так у C роблять «перевантаження» (на ньому побудовано `<tgmath.h>`):

```c
#include <stdio.h>
#include <stdlib.h>
#include <math.h>

#define ABS(x) _Generic((x), int: abs_i, long: labs, double: fabs, float: fabsf)(x)
#define TYPE_NAME(x) _Generic((x), int: "int", double: "double", char *: "char *", const char *: "const char *", default: "other")

static int abs_i(int x) { return x < 0 ? -x : x; }

int main(void) {
    printf("%d %ld %.1f\n", ABS(-3), ABS(-4L), ABS(-2.5));
    char buf[] = "s";
    printf("%s %s %s %s\n", TYPE_NAME(1), TYPE_NAME(1.0), TYPE_NAME(buf), TYPE_NAME('a'));
    return 0;
}
```

```text
▶ 3 4 2.5
▶ int double char * int
```

`'a'` має тип `int` — і `_Generic` це підтверджує. `buf` перетворився на `char *`.

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Пошук і заміна** | препроцесор — потужний «знайти й замінити» над токенами; він не знає типів, пріоритетів, областей видимості |
| **Програма, що пише програму** | директиви — маленька мова для генерації тексту C; результат видно через `-E` |
| **Перемикачі збірки** | `#if`/`-D` — тумблери, що обирають, який код взагалі потрапить до компілятора |
| **Інструмент останньої надії** | якщо задачу можна розв'язати `enum`, `const`, `static inline` чи `_Generic` — так і роблять; макроси — для того, що інакше неможливо |

**Ключовий приклад:** чому `MIN(a, b)` як макрос небезпечний, і як це видно.

Файл `min.c`:

```c
#define MIN(a, b) ((a) < (b) ? (a) : (b))

int read_value(void);

int smallest(int limit) {
    return MIN(read_value(), limit);
}
```

```sh
clang -E -P min.c | tail -3
```

```text
int smallest(int limit) {
    return ((read_value()) < (limit) ? (read_value()) : (limit));
}
```

1. **Пошук і заміна.** Препроцесор підставив текст `read_value()` у два місця тіла. Він не знає, що це виклик функції з побічним ефектом.
2. **Програма, що пише програму.** Результат `-E` показує, що бачить компілятор: два виклики `read_value()`. Якщо перше значення менше, функцію буде викликано вдруге, і повернеться **інше**, друге значення.
3. **Перемикачі.** Ніяка умовна компіляція тут не допоможе: проблема в самій підстановці.
4. **Інструмент останньої надії.** `static inline int min_int(int a, int b)` обчислює аргументи рівно раз, перевіряє типи і після оптимізації так само швидка. Для кількох типів — `_Generic` над набором inline-функцій.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `#define SQ(x) x * x` | неправильний пріоритет | дужки навколо параметрів і тіла |
| `#define F (x) …` з пробілом | об'єктний макрос | без пробілу між ім'ям і `(` |
| Аргумент з побічним ефектом (`MAX(i++, j)`) | подвійне обчислення | `static inline` функція |
| Кілька інструкцій без `do { } while (0)` | ламається в `if`/`else` | `do { … } while (0)` |
| `;` в кінці `#define N 10;` | `int a[N];` → `int a[10;];` | без `;` |
| `#define` для типів (`#define PINT int *`) | `PINT a, b;` — `b` не вказівник | `typedef` |
| Побічні ефекти в `assert` | зникають з `NDEBUG` | обчислити окремо, перевірити результат |
| `assert` для перевірки введення | у релізі перевірки немає | звичайна обробка помилок |
| `STR(MACRO)` дає ім'я, а не значення | `#` не розкриває аргумент | подвійний макрос `XSTR` |
| Заголовок без стражів | повторні визначення | `#ifndef X_H / #define X_H / #endif` або `#pragma once` |
| Імена макросів без префікса | конфлікти з іншими бібліотеками | префікс проєкту: `MYLIB_` |

## Шпаргалка

```c
#include <stdio.h>
#include "local.h"
#define N 100
#define SQ(x) ((x) * (x))
#define SWAP(a, b) do { T t_ = (a); (a) = (b); (b) = t_; } while (0)
#define STR(x) #x
#define XSTR(x) STR(x)
#define CAT(a, b) a##b
#define LOG(fmt, ...) fprintf(stderr, fmt "\n", __VA_ARGS__)
#ifndef MY_H
#define MY_H
#endif
#if defined(__linux__) && DEBUG >= 2
#elif …
#else
#endif
#error "unsupported"
assert(p != NULL);
_Static_assert(sizeof(int) == 4, "msg");
_Generic((x), int: f_int, double: f_double)(x)
```

- `clang -E` показує результат препроцесора.
- `-DNAME=VAL` / `-UNAME` — макроси з командного рядка.
- Невизначений ідентифікатор у `#if` дорівнює 0.
- `NDEBUG` вимикає `assert`.

---

## Задачі для закріплення

### Рівень 1. Об'єктні макроси і `#include`

**1.** Що виведе програма?

```c
#include <stdio.h>

#define WIDTH 4
#define HEIGHT WIDTH * 2
#define AREA WIDTH * HEIGHT

int main(void) {
    printf("%d %d\n", AREA, 100 / HEIGHT);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

#define LIMIT 10
#define NAME "LIMIT"

int main(void) {
    int LIMIT_X = 3;
    printf("%d %s %d\n", LIMIT, NAME, LIMIT_X);
    return 0;
}
```

**3.** Що скаже компілятор?

```c
#define SIZE 8;

int main(void) {
    int a[SIZE];
    return a[0];
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>

#define X 1
int a = X;
#undef X
#define X 2
int b = X;

int main(void) {
    printf("%d %d\n", a, b);
    return 0;
}
```

**5.** Що виведе команда?

Файл `t5.c`:

```c
#define PINT int *
typedef int *TINT;
PINT a, b;
TINT c, d;
```

```sh
clang -E -P t5.c
```

**6.** Чим відрізняються `#include <x.h>` і `#include "x.h"`?

**7.** Що виведе програма?

```c
#include <stdio.h>

#define A B
#define B 42

int main(void) {
    printf("%d\n", A);
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>

enum { MAX_USERS = 64 };
static const double RATE = 0.2;

int main(void) {
    int slots[MAX_USERS];
    printf("%zu %.1f\n", sizeof slots / sizeof slots[0], 100 * RATE);
    return 0;
}
```

### Рівень 2. Функціональні макроси

**9.** Що виведе програма?

```c
#include <stdio.h>

#define CUBE(x) x * x * x
#define CUBE_OK(x) ((x) * (x) * (x))

int main(void) {
    printf("%d %d %d\n", CUBE(1 + 1), CUBE_OK(1 + 1), 54 / CUBE_OK(3));
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>

#define ABS(x) ((x) < 0 ? -(x) : (x))

int main(void) {
    int n = -3;
    int r = ABS(n++);
    printf("%d %d\n", r, n);
    return 0;
}
```

**11.** Що скаже компілятор?

```c
#include <stdio.h>

#define MUL (a, b) ((a) * (b))

int main(void) {
    int a = 3, b = 4;
    printf("%d\n", MUL);
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>

#define INC_BOTH(a, b) do { (a)++; (b)++; } while (0)

int main(void) {
    int x = 0, y = 0, z = 0;
    for (int i = 0; i < 3; i++)
        if (i % 2 == 0) INC_BOTH(x, y);
        else z++;
    printf("%d %d %d\n", x, y, z);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

#define BAD_INC(a, b) (a)++; (b)++

int main(void) {
    int x = 0, y = 0;
    for (int i = 0; i < 3; i++) BAD_INC(x, y);
    printf("%d %d\n", x, y);
    return 0;
}
```

**14.** Що виведе програма?

```c
#include <stdio.h>

#define ARRAY_LEN(a) (sizeof(a) / sizeof((a)[0]))
#define LAST(a) ((a)[ARRAY_LEN(a) - 1])

int main(void) {
    double v[] = {1.5, 2.5, 3.5, 4.5, 5.5};
    printf("%zu %.1f\n", ARRAY_LEN(v), LAST(v));
    return 0;
}
```

**15.** Чому замість макросу `MAX` для `int` рекомендують `static inline` функцію?

### Рівень 3. `#`, `##`, вбудовані макроси

**16.** Що виведе програма?

```c
#include <stdio.h>

#define STR(x) #x

int main(void) {
    printf("[%s] [%s] [%s]\n", STR(a  +   b), STR("quoted"), STR());
    return 0;
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>

#define MAJOR 2
#define MINOR 7
#define STR(x) #x
#define XSTR(x) STR(x)
#define VERSION XSTR(MAJOR) "." XSTR(MINOR)

int main(void) {
    printf("%s %s\n", VERSION, STR(MAJOR));
    return 0;
}
```

**18.** Що виведе програма?

```c
#include <stdio.h>

#define DECLARE(type, name) type name##_value = 0; type *name##_ptr = &name##_value

int main(void) {
    DECLARE(int, count);
    *count_ptr = 5;
    printf("%d\n", count_value);
    return 0;
}
```

**19.** Що виведе програма?

```c
#include <stdio.h>

#define CHECK(cond) do { if (!(cond)) printf("FAIL: %s (line %d)\n", #cond, __LINE__); } while (0)

int main(void) {
    int x = 5;
    CHECK(x > 0);
    CHECK(x % 2 == 0);
    CHECK(x < 3);
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

void who(void) {
    printf("%s ", __func__);
}

int main(void) {
    who();
    printf("%s %d\n", __func__, __LINE__);
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

#define FIELD(name) int name;
#define GETTER(name) static int get_##name(const struct S *s) { return s->name; }

struct S {
    FIELD(width)
    FIELD(height)
};

GETTER(width)
GETTER(height)

int main(void) {
    struct S s = {3, 7};
    printf("%d %d\n", get_width(&s) * get_height(&s), (int)sizeof s);
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>

#define LONG_MACRO(a, b) \
    ((a) * 100 + \
     (b))

int main(void) {
    printf("%d\n", LONG_MACRO(3, 7));
    return 0;
}
```

### Рівень 4. Умовна компіляція

**23.** Що виведе програма?

```c
#include <stdio.h>

#define LEVEL 3

int main(void) {
#if LEVEL > 5
    printf("high\n");
#elif LEVEL > 2
    printf("medium\n");
#else
    printf("low\n");
#endif
#ifdef LEVEL
    printf("defined\n");
#endif
#ifndef MISSING
    printf("missing not defined\n");
#endif
    return 0;
}
```

**24.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
#if NOT_DEFINED == 0
    printf("zero\n");
#endif
#if defined(NOT_DEFINED) || 1
    printf("one\n");
#endif
    return 0;
}
```

**25.** Що виведе програма, зібрана з `-DFEATURE_X -DMODE=2`?

```c
#include <stdio.h>

int main(void) {
#ifdef FEATURE_X
    printf("X=%d ", FEATURE_X);
#endif
#if MODE == 1
    printf("mode one\n");
#elif MODE == 2
    printf("mode two\n");
#endif
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int total = 0;
#if 0
    total += 100;
    this is not C at all ( [ {
#endif
    total += 1;
    printf("%d\n", total);
    return 0;
}
```

**27.** Що станеться при включенні заголовка двічі без стражів?

Файл `point.h`:

```c
struct Point {
    int x, y;
};
```

Файл `main.c`:

```c
#include "point.h"
#include "point.h"

int main(void) {
    struct Point p = {1, 2};
    return p.x;
}
```

```sh
clang -c main.c
```

**28.** Що виведе програма?

Файл `point.h`:

```c
#ifndef POINT_H
#define POINT_H

struct Point {
    int x, y;
};

#endif
```

Файл `main.c`:

```c
#include <stdio.h>
#include "point.h"
#include "point.h"

int main(void) {
    struct Point p = {1, 2};
    printf("%d\n", p.x + p.y);
    return 0;
}
```

```sh
clang main.c -o app && ./app
```

**29.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
#if defined(__clang__)
    printf("clang ");
#elif defined(__GNUC__)
    printf("gcc ");
#endif
#if __STDC_VERSION__ >= 201112L
    printf("C11+ ");
#endif
    printf("%d\n", __STDC_HOSTED__);
    return 0;
}
```

**30.** Що скаже компілятор?

```c
#define BUFFER 0

#if !BUFFER
#error "BUFFER must be non-zero"
#endif

int placeholder;
```

### Рівень 5. `assert` і статичні перевірки

**31.** Що станеться з програмою?

```c
#include <stdio.h>
#include <assert.h>

int main(void) {
    int arr[3] = {1, 2, 3};
    int idx = 3;
    printf("checking\n");
    fflush(stdout);
    assert(idx >= 0 && idx < 3);
    printf("%d\n", arr[idx]);
    return 0;
}
```

**32.** Що виведе програма, зібрана з `-DNDEBUG`?

```c
#include <stdio.h>
#include <assert.h>

int pops = 0;

int pop(void) {
    return ++pops;
}

int main(void) {
    assert(pop() == 1);
    assert(pop() == 2);
    printf("%d\n", pops);
    return 0;
}
```

**33.** Що скаже компілятор?

```c
#include <stdint.h>

struct Msg {
    uint8_t type;
    uint32_t len;
};

_Static_assert(sizeof(struct Msg) == 5, "Msg must be 5 bytes");
```

**34.** Що скаже компілятор?

```c
typedef enum { A, B, C, COUNT } Kind;

static const char *NAMES[] = {"a", "b"};

_Static_assert(sizeof NAMES / sizeof NAMES[0] == COUNT, "NAMES out of sync with Kind");
```

**35.** Чим `assert` відрізняється від `_Static_assert` і коли використовувати кожен?

**36.** Що виведе програма?

```c
#include <stdio.h>
#include <assert.h>

int main(void) {
    const char *name = "config";
    assert(name != NULL && "name is required");
    printf("%s\n", name);
    return 0;
}
```

### Рівень 6. X-макроси, варіативні макроси, `_Generic`

**37.** Що виведе програма?

```c
#include <stdio.h>

#define ERRORS \
    X(OK, "success") \
    X(NOT_FOUND, "not found") \
    X(DENIED, "permission denied")

enum {
#define X(code, msg) ERR_##code,
    ERRORS
#undef X
};

const char *err_str(int e) {
    switch (e) {
#define X(code, msg) case ERR_##code: return msg;
        ERRORS
#undef X
    }
    return "unknown";
}

int main(void) {
    printf("%d %s | %s | %s\n", ERR_DENIED, err_str(ERR_DENIED), err_str(ERR_OK), err_str(9));
    return 0;
}
```

**38.** Що виведе програма?

```c
#include <stdio.h>

#define PRINT_ALL(fmt, ...) printf(fmt "\n", __VA_ARGS__)

int main(void) {
    PRINT_ALL("%d-%d-%d", 1, 2, 3);
    PRINT_ALL("%s", "one");
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>

#define DESCRIBE(x) _Generic((x), \
    int: "int", unsigned: "unsigned", long: "long", \
    float: "float", double: "double", \
    char: "char", default: "other")

int main(void) {
    char c = 'x';
    short s = 1;
    printf("%s %s %s %s %s\n", DESCRIBE(c), DESCRIBE(c + 1), DESCRIBE(s), DESCRIBE(1.0f * 2), DESCRIBE(3u + 1));
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>

static int max_i(int a, int b) { return a > b ? a : b; }
static double max_d(double a, double b) { return a > b ? a : b; }

#define MAX(a, b) _Generic((a) + (b), int: max_i, double: max_d)(a, b)

int main(void) {
    int i = 3;
    int m = MAX(i++, 2);
    printf("%d %.1f %d\n", m, MAX(1.5, 2), i);
    return 0;
}
```

**41.** Що виведе команда?

Файл `x.c`:

```c
#define COUNT(...) COUNT_(__VA_ARGS__, 3, 2, 1, 0)
#define COUNT_(a, b, c, n, ...) n
int a = COUNT(x);
int b = COUNT(x, y, z);
```

```sh
clang -E -P x.c
```

### Рівень 7. Розуміння

**42.** Що виведе команда і чому?

Файл `m.c`:

```c
#define LOG_ENABLED 1
#define LOG(x) LOG_IMPL(x)
#if LOG_ENABLED
#define LOG_IMPL(x) emit(x)
#else
#define LOG_IMPL(x)
#endif
void emit(int);
void f(void) { LOG(42); }
```

```sh
clang -E -P m.c | tail -1
```

**43.** Що виведе програма?

```c
#include <stdio.h>

#define TWICE(x) ((x) + (x))
#define QUAD(x) TWICE(TWICE(x))

int main(void) {
    int n = 1;
    printf("%d %d\n", QUAD(3), QUAD(n++));
    return 0;
}
```

**44.** Чому препроцесор не може перевірити, що аргумент макросу має правильний тип?

**45.** Наведіть три задачі, які можна розв'язати лише макросами, а не функціями.

### Рівень 8. Напишіть самі

**46.** Напишіть макрос `CLAMP(x, lo, hi)` з правильними дужками і перевірте, що `CLAMP(5 + 5, 0, 8)` дає 8, а `2 * CLAMP(-1, 0, 8)` дає 0. (Аргументи без побічних ефектів.)

**47.** Напишіть макрос `SWAP(T, a, b)`, що обмінює дві змінні типу `T` і коректно працює як одна інструкція в `if`/`else` без дужок.

**48.** Напишіть макрос `EXPECT(cond)`, що при хибній умові друкує `"file:line: expectation failed: <cond>"` (з `__FILE__`, `__LINE__`, `#cond`) і збільшує глобальний лічильник `expect_failures`, але не зупиняє програму.

**49.** За допомогою X-макросу згенеруйте `enum Op { OP_ADD, OP_SUB, OP_MUL, OP_COUNT }` і функцію `int apply(enum Op op, int a, int b)` зі `switch`, де кожен `case` згенеровано з того самого списку `X(ADD, +) X(SUB, -) X(MUL, *)`.

**50.** Напишіть «перевантажений» макрос `PRINT(x)` на `_Generic`, що друкує `int` як `int:5`, `double` як `double:2.50`, рядок (`char *` або `const char *`) як `str:abc`.

### Відповіді

1. `32 50`. `100 / HEIGHT` → `100 / 4 * 2` = 50, а не 12: тіло макросу без дужок.
2. `10 LIMIT 3`. Макрос замінює лише окремі токени: всередині рядка `"LIMIT"` і в ідентифікаторі `LIMIT_X` заміни немає.
3. Помилка компіляції в рядку 4: `unexpected ';' before ']'`
4. `1 2`
5. Вивід команд:

   ```text
   
   typedef int *TINT;
   int * a, b;
   TINT c, d;
   ```
   Макрос замінює текст: `int * a, b;` — лише `a` вказівник. `typedef` створює справжній тип, і `c`, `d` обидва `int *`.
6. Форма з лапками спершу шукає файл у каталозі файлу, що містить директиву, а потім — як форма з кутовими дужками: у каталогах з `-I` і системних каталогах. Кутові дужки використовують для системних і сторонніх бібліотек, лапки — для заголовків власного проєкту.
7. `42`. Результат заміни знову переглядається на макроси: `A` → `B` → `42`. Порядок оголошень неважливий — важливо, що обидва визначені в місці використання.
8. `64 20.0`. Константа `enum` — справжній константний вираз з типом `int` і областю видимості; її можна використати як розмір масиву.
9. `4 8 2`
10. `2 -1`. `((n++) < 0 ? -(n++) : (n++))`: перший `n++` дає −3 (умова істинна), другий — −2, тож `r = 2`, а `n` збільшено двічі.
11. Помилка компіляції в рядку 7: `called object type 'int' is not a function or function pointer`. Через пробіл після `MUL` це об'єктний макрос, і `MUL` замінюється на `(a, b) ((a) * (b))`. `(a, b)` — оператор кома зі значенням `b` (ціле 4), а наступні дужки компілятор сприймає як виклик цього цілого.
12. `2 2 1`
13. `3 1`. Тілом `for` стала лише перша інструкція `(x)++;`, а `(y)++` виконалась один раз після циклу.
14. `5 5.5`
15. Функція обчислює кожен аргумент рівно один раз (немає подвійних побічних ефектів), перевіряє типи аргументів і результату, має нормальну область видимості, видна в налагоджувачі і дає зрозумілі повідомлення про помилки. З оптимізацією `static inline` функція так само вбудовується і не повільніша за макрос.
16. `[a + b] ["quoted"] []`. `#` нормалізує пробіли між токенами до одного і екранує лапки та зворотні скісні в рядкових літералах аргументу.
17. `2.7 MAJOR`
18. `5`
19. Вивід:

   ```text
   FAIL: x % 2 == 0 (line 8)
   FAIL: x < 3 (line 9)
   ```

20. `who main 9`
21. `21 8`
22. `307`. Зворотна скісна в кінці рядка склеює його з наступним ще до обробки директив, тому макрос можна розбити на кілька рядків.
23. Вивід:

   ```text
   medium
   defined
   missing not defined
   ```

24. Вивід:

   ```text
   zero
   one
   ```
   Невизначений ідентифікатор у `#if` замінюється на 0.
25. `X=1 mode two`. `-DFEATURE_X` без значення визначає макрос як `1`.
26. `1`. `#if 0` вимикає код на рівні препроцесора, тому всередині може бути будь-який текст з коректних токенів, навіть незбалансовані дужки. Але коментарі прибираються **раніше** за обробку директив: незакритий `/*` всередині `#if 0` проковтнув би й сам `#endif`.
27. Вивід команд:

   ```text
   In file included from main.c:2:
   ./point.h:1:8: error: redefinition of 'Point'
   main.c:1:10: note: './point.h' included multiple times, additional include site here
   main.c:2:10: note: './point.h' included multiple times, additional include site here
   ./point.h:1:8: note: unguarded header; consider using #ifdef guards or #pragma once
   ↩ код виходу: 1
   ```

28. `3`
29. `clang C11+ 1`
30. Помилка компіляції в рядку 4: `"BUFFER must be non-zero"`
31. `checking`; програма падає з сигналом SIGABRT
32. `0`. З `NDEBUG` `assert` розкривається в `((void)0)`: виклики `pop()` зникли разом з перевірками.
33. Помилка компіляції в рядку 8: `static assertion failed due to requirement 'sizeof(struct Msg) == 5': Msg must be 5 bytes`. Через вирівнювання `uint32_t` структура займає 8 байтів, і перевірка під час компіляції це виявила.
34. Помилка компіляції в рядку 5: `static assertion failed due to requirement 'sizeof NAMES / sizeof NAMES[0] == COUNT': NAMES out of sync with Kind`
35. `assert` перевіряє умову під час виконання, зупиняє програму через `abort`, а з `NDEBUG` зникає; для інваріантів, що залежать від даних (індекс у межах, вказівник не `NULL` там, де це гарантує логіка). `_Static_assert` перевіряє константний вираз під час компіляції і нічого не коштує під час виконання; для припущень про типи, розміри, розкладку структур, узгодженість таблиць з `enum`. Жоден не замінює обробку помилок введення.
36. `config`. Умова істинна, тому `assert` нічого не робить. Рядок після `&&` завжди істинний і потрібен лише для того, щоб з'явитися в повідомленні, якщо перевірка впаде.
37. `2 permission denied | success | unknown`
38. Вивід:

   ```text
   1-2-3
   one
   ```

39. `char int other float unsigned`. `c + 1` — це `int` через просування; `short` не має своєї гілки і потрапляє в `default`; `1.0f * 2` — `float`.
40. `3 2.0 4`. `_Generic` не обчислює керуючий вираз (`(i++) + (2)`), а обрана функція обчислює кожен аргумент один раз — тому `i` збільшено лише раз. `MAX(1.5, 2)` має тип `double`.
41. Вивід команд:

   ```text
   int a = 1;
   int b = 3;
   ```
   Аргументи «зсувають» список чисел; на позиції `n` опиняється кількість переданих аргументів.
42. `void f(void) { emit(42); }`
43. Попередження в рядку 8: `multiple unsequenced modifications to 'n' [-Wunsequenced]`; вивід `12 10`. `QUAD(n++)` розкривається в чотири `n++` в одному виразі без точок послідовності — UB, про що й попереджає компілятор.
44. Препроцесор працює до компілятора, з токенами, а не з типізованими виразами: на цьому етапі ще немає таблиці символів, оголошень і типів. Тому макрос приймає будь-яку послідовність токенів, а помилки виявляються лише після підстановки — у вигляді повідомлень компілятора про незрозумілий розкритий код.
45. 1) Отримати місце виклику: `__FILE__`, `__LINE__`, `__func__` у макросі логування підставляються там, де макрос використано. 2) Умовна компіляція і генерація коду: включати/виключати код за платформою, генерувати `enum` і таблиці з одного списку (X-макроси), створювати імена через `##`. 3) Рядкування виразу для повідомлень (`#expr` в `assert`) і операції над токенами, які не є значеннями (типи як параметри: `DECLARE(int, x)`).
46. Один з розв'язків:

   ```c
   #define CLAMP(x, lo, hi) ((x) < (lo) ? (lo) : (x) > (hi) ? (hi) : (x))
   ```

47. Один з розв'язків:

   ```c
   #define SWAP(T, a, b) do { T swap_tmp_ = (a); (a) = (b); (b) = swap_tmp_; } while (0)
   ```

48. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   int expect_failures = 0;
   
   #define EXPECT(cond) do { \
       if (!(cond)) { \
           printf("%s:%d: expectation failed: %s\n", __FILE__, __LINE__, #cond); \
           expect_failures++; \
       } \
   } while (0)
   ```
   Ключові деталі — `do { } while (0)`, щоб макрос був однією інструкцією, `#cond` для тексту умови і `__LINE__`, що підставляється в місці виклику.
49. Один з розв'язків:

   ```c
   #define OP_LIST X(ADD, +) X(SUB, -) X(MUL, *)
   
   enum Op {
   #define X(name, sym) OP_##name,
       OP_LIST
   #undef X
       OP_COUNT
   };
   
   int apply(enum Op op, int a, int b) {
       switch (op) {
   #define X(name, sym) case OP_##name: return a sym b;
           OP_LIST
   #undef X
       case OP_COUNT:
           break;
       }
       return 0;
   }
   ```

50. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   static void print_int(int v) { printf("int:%d\n", v); }
   static void print_double(double v) { printf("double:%.2f\n", v); }
   static void print_str(const char *v) { printf("str:%s\n", v); }
   
   #define PRINT(x) _Generic((x), int: print_int, double: print_double, char *: print_str, const char *: print_str)(x)
   ```

