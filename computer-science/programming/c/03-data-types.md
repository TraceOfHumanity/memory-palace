# C: типи даних, представлення і перетворення

Тип у C визначає три речі: скільки байтів займає значення, як ці байти треба читати (як ціле зі знаком, без знаку, як число з рухомою комою) і які операції дозволені. На відміну від мов з «числом взагалі», у C треба знати розміри і межі кожного типу, правила неявних перетворень і те, що відбувається при переповненні. Більшість тонких багів у C — саме тут: `-1 > 1u`, `0.1 + 0.2 != 0.3`, `char c = 200`.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [01-c-overview.md](01-c-overview.md), [04-operators-and-expressions.md](04-operators-and-expressions.md), [07-pointers.md](07-pointers.md), [11-structs-unions-enums.md](11-structs-unions-enums.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення. Розміри типів наведено для 64-бітних macOS і Linux (модель LP64).

---

## 1. Біти, байти, об'єкти

Пам'ять — це послідовність **байтів**, кожен має адресу. У C байт — це `char`, і `sizeof(char) == 1` за визначенням. Кількість бітів у байті — `CHAR_BIT` з `<limits.h>`; на всіх сучасних платформах це 8.

Значення будь-якого типу — це послідовність байтів. Тип каже, як їх інтерпретувати. Ті самі 4 байти `0x41 0x42 0x43 0x44` можна прочитати як `int` 1145258561 (у порядку little-endian), як `float` або як рядок `"ABCD"`.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    unsigned char bytes[4] = {0x41, 0x42, 0x43, 0x44};
    int i;
    float f;
    memcpy(&i, bytes, 4);
    memcpy(&f, bytes, 4);
    printf("%d %g %.4s\n", i, f, (char *)bytes);
    return 0;
}
```

```text
▶ 1145258561 781.035 ABCD
```

`memcpy` копіює байти без перетворень — це коректний спосіб «переглянути» байти як інший тип. Перетворення `(int)f` діяло б інакше: воно змінює значення (відкидає дробову частину), а не байти.

## 2. Цілі типи

| Тип | Мінімум за стандартом | LP64 (Linux, macOS) | LLP64 (Windows) | Специфікатор |
|---|---|---|---|---|
| `char` | 8 біт | 1 байт | 1 | `%c`, `%hhd` |
| `short` | 16 біт | 2 | 2 | `%hd` |
| `int` | 16 біт | 4 | 4 | `%d` |
| `long` | 32 біти | **8** | **4** | `%ld` |
| `long long` | 64 біти | 8 | 8 | `%lld` |
| вказівник | — | 8 | 8 | `%p` |

Стандарт гарантує лише мінімальні розміри і порядок: `sizeof(short) <= sizeof(int) <= sizeof(long) <= sizeof(long long)`. Тому `long` має 8 байтів на Linux і 4 на Windows — код, що на це покладається, непереносний. Для точних розмірів є `<stdint.h>` (§4).

```c
#include <stdio.h>

int main(void) {
    printf("char %zu, short %zu, int %zu, long %zu, long long %zu, void* %zu\n",
           sizeof(char), sizeof(short), sizeof(int), sizeof(long), sizeof(long long), sizeof(void *));
    return 0;
}
```

```text
▶ char 1, short 2, int 4, long 8, long long 8, void* 8
```

### 2.1. Знакові і беззнакові

Кожен цілий тип має знаковий (`signed`, за замовчуванням) і беззнаковий (`unsigned`) варіант однакового розміру. N бітів дають 2^N значень:

- `unsigned`: від 0 до 2^N − 1;
- `signed` (доповняльний код, two's complement): від −2^(N−1) до 2^(N−1) − 1.

З C23 доповняльний код обов'язковий; на практиці він використовується скрізь давно.

**Доповняльний код.** Старший біт має вагу −2^(N−1), решта — додатні ваги. Для 8 бітів: `1000 0000` = −128, `1111 1111` = −128 + 127 = −1. Щоб отримати −x: інвертувати всі біти і додати 1. Перевага: додавання і віднімання однакові для знакових і беззнакових — процесору не треба окремих інструкцій.

```c
#include <stdio.h>

int main(void) {
    signed char s = -1;
    unsigned char u = (unsigned char)s;
    signed char m = -128;
    printf("%d %u %d\n", s, u, m);
    printf("%x %x\n", (unsigned char)-1, (unsigned char)-128);
    return 0;
}
```

```text
▶ -1 255 -128
▶ ff 80
```

Ті самі вісім одиниць — це −1 як `signed char` і 255 як `unsigned char`.

### 2.2. `<limits.h>`

```c
#include <stdio.h>
#include <limits.h>

int main(void) {
    printf("CHAR_BIT %d\n", CHAR_BIT);
    printf("SCHAR %d..%d, UCHAR_MAX %d\n", SCHAR_MIN, SCHAR_MAX, UCHAR_MAX);
    printf("SHRT %d..%d\n", SHRT_MIN, SHRT_MAX);
    printf("INT %d..%d, UINT_MAX %u\n", INT_MIN, INT_MAX, UINT_MAX);
    printf("LONG_MAX %ld, ULONG_MAX %lu\n", LONG_MAX, ULONG_MAX);
    printf("LLONG_MIN %lld\n", LLONG_MIN);
    return 0;
}
```

```text
▶ CHAR_BIT 8
▶ SCHAR -128..127, UCHAR_MAX 255
▶ SHRT -32768..32767
▶ INT -2147483648..2147483647, UINT_MAX 4294967295
▶ LONG_MAX 9223372036854775807, ULONG_MAX 18446744073709551615
▶ LLONG_MIN -9223372036854775808
```

Діапазон знакового несиметричний: `INT_MIN` = −2147483648, а `INT_MAX` = 2147483647. Тому `-INT_MIN` і `abs(INT_MIN)` переповнюються.

### 2.3. Переповнення

Це одне з найважливіших правил C:

- **беззнакові** типи переповнюються за модулем 2^N — це визначена поведінка: `UINT_MAX + 1 == 0`, `0u - 1 == UINT_MAX`;
- **знакові** переповнення — **невизначена поведінка**.

```c
#include <stdio.h>
#include <limits.h>

int main(void) {
    unsigned u = 0;
    u = u - 1;
    printf("%u\n", u);
    int s = INT_MAX;
    s = s + 1;
    printf("%d\n", s);
    return 0;
}
```

```text
▶ 4294967295
▶ -2147483648
💥 рядок 9: runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
```

Беззнакове «загортання» санітайзер не вважає помилкою, знакове — вважає. На практиці звідси правило: лічильники розмірів і індекси, які не можуть бути від'ємними, — `size_t`; але будьте уважні з відніманням беззнакових: `a - b` при `a < b` дає величезне число, а не від'ємне.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "ab";
    if (strlen(s) - 3 > 0) printf("bug: %zu\n", strlen(s) - 3);
    return 0;
}
```

```text
▶ bug: 18446744073709551615
```

`strlen` повертає `size_t` (беззнаковий), і 2 − 3 = 18446744073709551615. Правильно: `strlen(s) > 3`.

### 2.4. `char` — окремий випадок

Існують **три** різні типи: `char`, `signed char`, `unsigned char`. Чи знаковий звичайний `char` — визначає реалізація: на x86 і ARM64 macOS він знаковий, на ARM64 Linux — беззнаковий.

```c
#include <stdio.h>

int main(void) {
    char c = (char)200;
    unsigned char uc = 200;
    printf("%d %d\n", c, uc);
    printf("%d\n", c == uc);
    return 0;
}
```

```text
▶ -56 200
▶ 0
```

На цій платформі `char` знаковий, тож 200 не вміщується, і `c` дорівнює −56. Правило: для тексту — `char`; для «сирих» байтів (файли, мережа, бітові операції) — `unsigned char` або `uint8_t`.

Символьний літерал `'A'` має тип **`int`** зі значенням коду символу (65 в ASCII). Символи — це просто малі числа:

```c
#include <stdio.h>

int main(void) {
    char c = 'A';
    printf("%c %d %c %d\n", c, c, c + 2, '7' - '0');
    printf("%c%c\n", 'a' - 'a' + 'A', 'z' - 32);
    printf("%zu %zu\n", sizeof c, sizeof 'A');
    return 0;
}
```

```text
▶ A 65 C 7
▶ AZ
▶ 1 4
```

`'7' - '0'` = 7 — так перетворюють цифру-символ на число; стандарт гарантує, що цифри `'0'`…`'9'` ідуть підряд. Для літер такої гарантії немає (хоча в ASCII вони теж підряд), тому для перетворення регістру краще `toupper`/`tolower` з `<ctype.h>`.

Escape-послідовності: `\n` (новий рядок), `\t` (табуляція), `\\`, `\'`, `\"`, `\0` (нульовий символ), `\x41` (шістнадцятковий код), `\101` (вісімковий код), `\r`, `\a`.

## 3. `bool`

До C99 логічного типу не було — використовували `int`. C99 додав `_Bool` і заголовок `<stdbool.h>` з макросами `bool`, `true` (1), `false` (0). У C23 `bool`, `true`, `false` — ключові слова.

Будь-яке ненульове значення при перетворенні на `_Bool` стає 1:

```c
#include <stdio.h>
#include <stdbool.h>

int main(void) {
    bool a = 5;
    bool b = 0.1;
    bool c = (void *)0;
    int  d = 256;
    unsigned char e = d;
    bool f = d;
    printf("%d %d %d %d %d %zu\n", a, b, c, e, f, sizeof(bool));
    return 0;
}
```

```text
⚠ рядок 6: implicit conversion from 'double' to 'bool' changes value from 0.1 to true [-Wliteral-conversion]
▶ 1 1 0 0 1 1
```

Компілятор попередив, що 0.1 перетворюється на `true`. `unsigned char e = 256` дає 0 (береться за модулем 256), а `bool f = 256` — 1. `bool` — не «маленьке ціле», у нього своє правило перетворення.

## 4. `<stdint.h>` і службові цілі типи

| Тип | Значення |
|---|---|
| `int8_t`, `int16_t`, `int32_t`, `int64_t` | рівно N біт, доповняльний код (якщо платформа такі має) |
| `uint8_t` … `uint64_t` | беззнакові рівно N біт |
| `int_least16_t` | найменший тип з принаймні 16 біт (є завжди) |
| `int_fast16_t` | найшвидший тип з принаймні 16 біт |
| `intmax_t`, `uintmax_t` | найбільший цілий тип |
| `intptr_t`, `uintptr_t` | ціле, у яке вміщується вказівник |
| `size_t` (`<stddef.h>`) | беззнаковий, результат `sizeof`, розміри і індекси |
| `ptrdiff_t` (`<stddef.h>`) | знаковий, різниця двох вказівників |

Для друку фіксованих типів у `<inttypes.h>` є макроси-специфікатори:

```c
#include <stdio.h>
#include <stdint.h>
#include <inttypes.h>
#include <stddef.h>

int main(void) {
    int64_t big = INT64_C(9000000000);
    uint8_t byte = 250;
    size_t n = sizeof big;
    ptrdiff_t d = -3;
    printf("%" PRId64 " %" PRIu8 " %zu %td\n", big, byte, n, d);
    printf("%d %d\n", INT8_MIN, UINT16_MAX);
    byte += 10;
    printf("%u\n", byte);
    return 0;
}
```

```text
▶ 9000000000 250 8 -3
▶ -128 65535
▶ 4
```

`"%" PRId64` — склеювання рядкових літералів: `PRId64` розкривається, наприклад, у `"lld"`, і разом виходить `"%lld"`. `byte += 10` дає 4: `uint8_t` переповнюється за модулем 256.

Коли який тип:

- звичайні цілі обчислення — `int`;
- розміри, кількості, індекси масивів — `size_t`;
- формати файлів, мережеві протоколи, апаратні регістри — `uint8_t`/`uint32_t` тощо;
- зберегти вказівник як число — `uintptr_t`.

## 5. Літерали і їхні типи

**Цілі літерали:**

| Запис | Значення | Система |
|---|---|---|
| `42` | 42 | десяткова |
| `052` | 42 | **вісімкова** (ведучий `0`!) |
| `0x2A` | 42 | шістнадцяткова |
| `0b101010` | 42 | двійкова (C23, раніше — розширення) |
| `1'000'000` | 1000000 | роздільник розрядів (C23) |

Суфікси: `u`/`U` — беззнаковий, `l`/`L` — `long`, `ll`/`LL` — `long long`, комбінації `ul`, `ull`. Без суфікса десятковий літерал отримує перший тип з ряду `int`, `long`, `long long`, у який вміщується; шістнадцятковий і вісімковий — з ряду `int`, `unsigned`, `long`, `unsigned long`, …

```c
#include <stdio.h>

#define TYPE(x) _Generic((x), int: "int", unsigned: "unsigned", long: "long", unsigned long: "unsigned long", long long: "long long", default: "other")

int main(void) {
    printf("%s %s %s %s\n", TYPE(2147483647), TYPE(2147483648), TYPE(0x80000000), TYPE(10u));
    printf("%s %s %s\n", TYPE(1L), TYPE(1UL), TYPE('a'));
    printf("%d %d\n", 010, 0x10);
    return 0;
}
```

```text
▶ int long unsigned unsigned
▶ long unsigned long int
▶ 8 16
```

`_Generic` (C11) обирає вираз за типом аргументу — тут він показує тип літерала. Зверніть увагу: `2147483648` (на 1 більше за `INT_MAX`) — уже `long`, а `0x80000000` — `unsigned int`. І класична пастка: `010` — це 8.

**Дробові літерали:** `3.14`, `1e-3`, `2.` — тип `double`; суфікс `f` — `float` (`3.14f`); `L` — `long double`. Шістнадцяткові дробові: `0x1.8p1` = 1.5 · 2¹ = 3.0 — точно задають біти.

## 6. Числа з рухомою комою

| Тип | Розмір | Точність (десяткових знаків) | Діапазон | Специфікатор |
|---|---|---|---|---|
| `float` | 4 | ~7 | ±3.4·10³⁸ | `%f` (у `printf` `float` стає `double`) |
| `double` | 8 | ~15–16 | ±1.8·10³⁰⁸ | `%f`, `%g`, `%e`; у `scanf` — `%lf` |
| `long double` | 8–16 | залежить від платформи | | `%Lf` |

Майже всі платформи використовують IEEE 754: знак, експонента, мантиса. Число зберігається у двійковому вигляді, тому більшість десяткових дробів (0.1, 0.2) зберігаються **неточно**.

```c
#include <stdio.h>

int main(void) {
    double a = 0.1 + 0.2;
    printf("%d\n", a == 0.3);
    printf("%.17f\n%.17f\n", a, 0.3);
    float f = 16777217;
    printf("%.1f\n", f);
    printf("%.20f\n", 0.1f);
    return 0;
}
```

```text
⚠ рядок 7: implicit conversion from 'int' to 'float' changes value from 16777217 to 16777216 [-Wimplicit-const-int-float-conversion]
▶ 0
▶ 0.30000000000000004
▶ 0.29999999999999999
▶ 16777216.0
▶ 0.10000000149011611938
```

- `0.1 + 0.2 != 0.3`: обидва доданки округлені, і похибки не компенсуються.
- `float` має 24 біти мантиси, тому 16777217 = 2²⁴ + 1 у ньому не представляється і округлюється до 16777216.
- `0.1f` насправді 0.100000001490116…

Порівнювати дробові числа треба з допуском:

```c
#include <stdio.h>
#include <math.h>
#include <float.h>

int nearly_equal(double a, double b) {
    return fabs(a - b) <= 1e-9 * fmax(fabs(a), fabs(b));
}

int main(void) {
    printf("%d %d\n", nearly_equal(0.1 + 0.2, 0.3), nearly_equal(1.0, 1.0001));
    printf("%g %g\n", DBL_EPSILON, FLT_EPSILON);
    return 0;
}
```

```text
▶ 1 0
▶ 2.22045e-16 1.19209e-07
```

`DBL_EPSILON` — різниця між 1.0 і наступним представимим `double`.

**Особливі значення:** нескінченності і NaN («not a number»). Ділення дробового на 0 — не UB (за IEEE 754), а `inf`; `0.0 / 0.0` — `nan`. NaN не дорівнює нічому, навіть собі:

```c
#include <stdio.h>
#include <math.h>

int main(void) {
    double zero = 0.0;
    double inf = 1.0 / zero;
    double nan_v = zero / zero;
    printf("%f %f %f\n", inf, -inf, nan_v);
    printf("%d %d %d\n", nan_v == nan_v, isnan(nan_v), isinf(inf));
    printf("%f\n", sqrt(-1.0));
    return 0;
}
```

```text
▶ inf -inf nan
▶ 0 1 1
▶ nan
```

Цілочисельне ділення на 0 — UB, дробове — ні.

## 7. Неявні перетворення

Коли в одному виразі зустрічаються різні типи, C перетворює їх за фіксованими правилами. Їх треба знати напам'ять — вони пояснюють більшість «дивних» результатів.

### 7.1. Цілочисельне просування (integer promotion)

Перед будь-якою арифметикою значення типів, менших за `int` (`char`, `short`, `bool`, бітові поля), перетворюються на `int` (або на `unsigned`, якщо `int` не вміщує всіх значень, що на практиці не трапляється для `char`/`short`).

```c
#include <stdio.h>

int main(void) {
    unsigned char a = 200, b = 100;
    int sum = a + b;
    unsigned char wrapped = a + b;
    printf("%d %d\n", sum, wrapped);
    printf("%zu %zu\n", sizeof(a), sizeof(a + b));
    unsigned char x = 0x0F;
    printf("%d\n", ~x);
    return 0;
}
```

```text
▶ 300 44
▶ 1 4
▶ -16
```

`a + b` обчислено в `int` (300), і лише при записі в `unsigned char` значення обрізано до 44. `sizeof(a + b)` — 4: результат має тип `int`. `~x` інвертує всі 32 біти просунутого значення, тому результат −16, а не 0xF0.

### 7.2. Звичайні арифметичні перетворення (usual arithmetic conversions)

Для бінарних операторів (`+ - * / % < > == & | ^ ?:`) обидва операнди приводяться до спільного типу:

1. Якщо один операнд `long double`/`double`/`float` — другий перетворюється на цей дробовий тип (обирається «найбільший»).
2. Інакше — обидва цілі; спершу просування до `int`.
3. Якщо типи однакової знаковості — менший ранг перетворюється на більший (`int` → `long`).
4. Якщо беззнаковий має ранг **не менший** за знаковий — знаковий перетворюється на **беззнаковий**. Саме звідси `-1 < 1u` хибне.
5. Якщо знаковий тип більший і вміщує всі значення беззнакового — беззнаковий перетворюється на знаковий (`unsigned` + `long` на LP64 → `long`).

```c
#include <stdio.h>

int main(void) {
    printf("%d\n", -1 < 1u);
    printf("%d\n", -1 < 1ul);
    printf("%d\n", -1L < 1u);
    printf("%d\n", 7 / 2 * 2.0);
    printf("%f\n", 7 / 2 * 2.0);
    printf("%f\n", 7 / 2.0 * 2);
    return 0;
}
```

```text
⚠ рядок 7: format specifies type 'int' but the argument has type 'double' [-Wformat]
▶ 0
▶ 0
▶ 1
▶ 0
▶ 6.000000
▶ 7.000000
```

- `-1 < 1u`: `int` і `unsigned` одного рангу → `-1` стає 4294967295 → 0.
- `-1L < 1u`: `long` (8 байтів) вміщує всі `unsigned`, тож `1u` стає `long` → 1.
- `7 / 2 * 2.0`: зліва направо, `7 / 2` = 3 (ціле), потім 3 · 2.0 = 6.0 типу `double`. Передати `double` у `%d` — помилка, про яку попередив компілятор, і рядок надрукував сміття. Наступні два рядки друкують правильно через `%f`.
- Про порівняння констант `-1 < 1u` clang не попереджає; для змінних попередив би `-Wsign-compare`.

### 7.3. Перетворення при присвоєнні і передачі аргументів

Значення перетворюється на тип змінної або параметра:

| Звідки → куди | Результат |
|---|---|
| ціле → ширше ціле | значення зберігається |
| будь-яке ціле → беззнакове, не вміщується | за модулем 2^N (визначено) |
| будь-яке ціле → знакове, не вміщується | implementation-defined (на практиці — молодші біти) |
| дробове → ціле | дробова частина **відкидається** (до нуля); якщо не вміщується — **UB** |
| ціле → дробове | можлива втрата точності (великі `long` у `double`) |
| `double` → `float` | округлення; поза діапазоном — UB |

```c
#include <stdio.h>

int main(void) {
    int a = 3.99;
    int b = -3.99;
    short s = 70000;
    unsigned u = -2;
    double big = 1e10;
    int c = big;
    printf("%d %d %d %u %d\n", a, b, s, u, c);
    return 0;
}
```

```text
⚠ рядок 4: implicit conversion from 'double' to 'int' changes value from 3.99 to 3 [-Wliteral-conversion]
⚠ рядок 5: implicit conversion from 'double' to 'int' changes value from -3.99 to -3 [-Wliteral-conversion]
⚠ рядок 6: implicit conversion from 'int' to 'short' changes value from 70000 to 4464 [-Wconstant-conversion]
▶ 3 -3 4464 4294967294 2147483647
💥 рядок 9: runtime error: 1e+10 is outside the range of representable values of type 'int'
```

Тут `-Wall` попередив про константи, а UBSan упіймав перетворення `1e10` в `int`: значення поза діапазоном, це UB.

### 7.4. Явне приведення (cast)

`(тип)вираз` перетворює значення явно. Приведення не «переінтерпретує байти» для чисел — воно робить те саме перетворення, що й присвоєння, лише явно, і вимикає попередження.

```c
#include <stdio.h>

int main(void) {
    int total = 7, count = 2;
    double avg_wrong = total / count;
    double avg = (double)total / count;
    double avg2 = (double)(total / count);
    printf("%.2f %.2f %.2f\n", avg_wrong, avg, avg2);
    printf("%d\n", (int)2.9 + (int)-2.9);
    printf("%d\n", (unsigned char)300);
    return 0;
}
```

```text
▶ 3.00 3.50 3.00
▶ 0
▶ 44
```

Типова помилка: `(double)(total / count)` — приведення застосовано вже після цілого ділення.

## 8. `sizeof`, `_Alignof` і вирівнювання

`sizeof` — оператор (не функція), що дає розмір типу або виразу в байтах, тип результату — `size_t`. Вираз під `sizeof` **не обчислюється** (крім VLA).

```c
#include <stdio.h>
#include <stdalign.h>

int main(void) {
    int x = 5;
    size_t s = sizeof x++;
    double arr[10];
    printf("%zu %d %zu %zu\n", s, x, sizeof arr, sizeof arr / sizeof arr[0]);
    printf("%zu %zu %zu\n", alignof(char), alignof(int), alignof(double));
    return 0;
}
```

```text
⚠ рядок 6: expression with side effects has no effect in an unevaluated context [-Wunevaluated-expression]
▶ 4 5 80 10
▶ 1 4 8
```

`x++` не виконалось — компілятор навіть попередив про це. **Вирівнювання** (alignment) — вимога, щоб адреса об'єкта ділилась на певне число: `int` — на 4, `double` — на 8. Через вирівнювання структури мають «дірки» (padding) — див. [11-structs-unions-enums.md](11-structs-unions-enums.md).

## 9. Кваліфікатори `const` і `volatile`, `typedef`, `void`

- `const T` — об'єкт не можна змінювати через це ім'я. Спроба — помилка компіляції. Це не «константа часу компіляції»: `const int n = 5;` не можна використати як розмір глобального масиву в C (у C23 для цього є `constexpr`).
- `volatile T` — кожне читання і запис мають реально відбутися (апаратні регістри, обробники сигналів). Не замінює синхронізацію між потоками.
- `typedef старий_тип нове_ім'я;` — псевдонім типу, а не новий тип: `typedef unsigned long ulong;`.
- `void` — «немає значення»: тип результату функції, що нічого не повертає; `void *` — вказівник на будь-що (див. [07-pointers.md](07-pointers.md)).

```c
#include <stdio.h>

typedef unsigned char byte;
typedef long long i64;

int main(void) {
    const int limit = 10;
    byte b = 255;
    i64 big = 1LL << 40;
    b++;
    printf("%d %d %lld\n", limit, b, big);
    return 0;
}
```

```text
▶ 10 0 1099511627776
```

```c
int main(void) {
    const int limit = 10;
    limit = 20;
    return limit;
}
```

```text
✗ рядок 3: cannot assign to variable 'limit' with const-qualified type 'const int'
```

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Байти + інтерпретація** | у пам'яті лише байти; тип — це окуляри, крізь які їх читають (`int`, `float`, `unsigned char`) |
| **Числовий циферблат** | беззнакове N-бітне ціле — годинник на 2^N поділок: після максимуму йде 0; знакове — той самий годинник, але половина поділок підписана від'ємними числами |
| **Драбина рангів** | у змішаному виразі операнди «піднімаються» до спільного типу: `char/short → int → unsigned → long → unsigned long → … → float → double → long double`, і на однаковому рівні беззнаковий перемагає знаковий |
| **Двійкові дроби** | `double` зберігає число як m·2^e з 53 бітами m; десятковий дріб, знаменник якого не є степенем 2, представлено лише наближено |

**Ключовий приклад:** чому цикл `for (unsigned i = n - 1; i >= 0; i--)` ніколи не завершується, а при `n == 0` не працює зовсім.

```c
#include <stdio.h>

int main(void) {
    unsigned n = 3;
    int steps = 0;
    for (unsigned i = n - 1; i >= 0 && steps < 6; i--) {
        printf("%u ", i);
        steps++;
    }
    printf("\n");
    return 0;
}
```

```text
▶ 2 1 0 4294967295 4294967294 4294967293 
```

1. **Байти й інтерпретація.** Після `i = 0` операція `i--` дає біти `1111…1111`. Для `unsigned` це не −1, а 4294967295.
2. **Циферблат.** Від 0 крок назад на циферблаті з 2^32 поділок веде на 2^32 − 1 — число, що знову ≥ 0. Умова `i >= 0` для беззнакового завжди істинна. GCC з `-Wextra` попереджає про це (`comparison of unsigned expression >= 0 is always true`), clang — лише з `-Wtautological-unsigned-zero-compare`. Обмежувач `steps < 6` додано лише для того, щоб програма зупинилась.
3. **Драбина рангів.** У `i >= 0` літерал `0` (`int`) перетворюється на `unsigned`; знакове порівняння тут неможливе в принципі.
4. **Як виправити.** Йти з `i = n` і перевіряти перед зменшенням: `for (unsigned i = n; i-- > 0;)` — або використати знаковий тип індексу, якщо діапазон дозволяє.

```c
#include <stdio.h>

int main(void) {
    unsigned n = 3;
    for (unsigned i = n; i-- > 0;) printf("%u ", i);
    printf("\n");
    return 0;
}
```

```text
▶ 2 1 0 
```

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `int` для розмірів, `strlen(s) - 3 > 0` для `size_t` | переповнення або величезні значення | `size_t` для розмірів; порівнювати без віднімання: `strlen(s) > 3` |
| Порівнювати `int` з `unsigned` | `-1 > 1u` | однакова знаковість; `-Wsign-compare` |
| `char c = getchar(); if (c == EOF)` | EOF (−1) не відрізнити від байта 255 або (з беззнаковим `char`) ніколи не дорівнює EOF | `int c = getchar();` |
| `010` як «десять» | це 8 | не писати ведучі нулі |
| `total / count` для середнього | цілочисельне ділення | `(double)total / count` |
| `a == 0.3` для `double` | хибне через округлення | порівняння з допуском |
| Покладатися на `sizeof(long) == 8` | Windows: 4 | `int64_t` |
| `abs(INT_MIN)`, `-INT_MIN` | переповнення, UB | перевірка або ширший тип |
| `1 << 31` для `int` | переповнення знакового (UB) | `1u << 31` |
| `float` для грошей | накопичення похибки | цілі копійки (`int64_t`) |

## Шпаргалка

```c
#include <stdint.h>
#include <inttypes.h>
#include <limits.h>
#include <float.h>
#include <stdbool.h>
#include <stddef.h>

int32_t a = INT32_MAX;
uint64_t b = UINT64_C(1) << 40;
size_t n = sizeof a;
printf("%" PRId32 " %" PRIu64 " %zu\n", a, b, n);
```

- Розміри LP64: `char` 1, `short` 2, `int` 4, `long` 8, `long long` 8, вказівник 8, `float` 4, `double` 8.
- Беззнакове переповнення — за модулем 2^N; знакове — UB.
- Знаковість `char` залежить від платформи; байти — `unsigned char`/`uint8_t`.
- Просування: `char`, `short` → `int` перед арифметикою.
- Змішані знакові/беззнакові однакового рангу → беззнакові.
- Дробове → ціле: відкидання до нуля; поза діапазоном — UB.
- Літерали: `0x` — 16-ковий, ведучий `0` — 8-ковий, `u`/`l`/`ll` — суфікси, `f` — `float`.
- `0.1 + 0.2 != 0.3`; NaN ≠ NaN; дробове ділення на 0 — `inf`, ціле — UB.

---

## Задачі для закріплення

### Рівень 1. Розміри і межі

**1.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%zu %zu %zu %zu\n", sizeof(short), sizeof(long), sizeof(float), sizeof(double));
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>
#include <limits.h>

int main(void) {
    printf("%d %d %d\n", SCHAR_MAX, SHRT_MAX, UCHAR_MAX);
    return 0;
}
```

**3.** Що виведе програма?

```c
#include <stdio.h>
#include <stdint.h>

int main(void) {
    printf("%zu %zu %zu\n", sizeof(int8_t), sizeof(uint32_t), sizeof(int64_t));
    printf("%d %u\n", INT16_MIN, UINT16_MAX);
    return 0;
}
```

**4.** Скільки байтів займає `long` на 64-бітному Linux і на 64-бітному Windows? Як писати переносно, якщо потрібно рівно 64 біти?

**5.** Які значення може зберігати 8-бітний знаковий і беззнаковий тип? Чому діапазон знакового несиметричний?

**6.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    signed char a = -1;
    printf("%d %u %x\n", a, (unsigned char)a, (unsigned char)a);
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>
#include <limits.h>

int main(void) {
    unsigned x = 0;
    x--;
    printf("%u %d\n", x, x == UINT_MAX);
    return 0;
}
```

**8.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <limits.h>

int main(void) {
    int a = INT_MIN;
    int b = -a;
    printf("%d\n", b);
    return 0;
}
```

**9.** Що виведе програма?

```c
#include <stdio.h>
#include <stdint.h>

int main(void) {
    uint8_t a = 255;
    a++;
    uint16_t b = 65535;
    b += 2;
    printf("%u %u\n", a, b);
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    size_t len = strlen("hi");
    printf("%zu\n", len - 5);
    printf("%d\n", (int)len - 5);
    return 0;
}
```

### Рівень 2. Символи і `bool`

**11.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%d %d %d\n", 'a', 'A', '0');
    printf("%c %c\n", 'a' + 1, '0' + 5);
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    const char *num = "472";
    int v = 0;
    for (int i = 0; num[i]; i++) v = v * 10 + (num[i] - '0');
    printf("%d\n", v + 1);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char c = (char)255;
    unsigned char u = 255;
    printf("%d %d %d\n", c, u, c == u);
    return 0;
}
```

**14.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%zu %zu %zu\n", sizeof('x'), sizeof((char)'x'), sizeof("x"));
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("[%c][%c][%d][%d]\n", '\x41', '\102', '\0', '\n');
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>
#include <stdbool.h>

int main(void) {
    bool a = -7;
    bool b = 0.0;
    bool c = 0.5;
    unsigned char d = 512;
    printf("%d %d %d %d\n", a, b, c, d);
    return 0;
}
```

**17.** Чому результат `getchar()` треба зберігати в `int`, а не в `char`?

### Рівень 3. Літерали

**18.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%d %d %d %d\n", 017, 0x1F, 10, 0xff - 0377);
    return 0;
}
```

**19.** Що виведе програма?

```c
#include <stdio.h>

#define TYPE(x) _Generic((x), int: "int", unsigned: "unsigned", long: "long", unsigned long: "unsigned long", long long: "long long", unsigned long long: "unsigned long long", float: "float", double: "double", default: "other")

int main(void) {
    printf("%s %s %s %s %s\n", TYPE(5), TYPE(5u), TYPE(5l), TYPE(5.0), TYPE(5.0f));
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

#define TYPE(x) _Generic((x), int: "int", unsigned: "unsigned", long: "long", unsigned long: "unsigned long", default: "other")

int main(void) {
    printf("%s %s %s\n", TYPE(4294967295), TYPE(0xFFFFFFFF), TYPE(-2147483648));
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%g %g %g\n", 1e3, 2.5e-2, 0x1.8p1);
    return 0;
}
```

**22.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int bit = 31;
    int mask = 1 << bit;
    printf("%d\n", mask);
    return 0;
}
```

### Рівень 4. Числа з рухомою комою

**23.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%d %d\n", 0.5 + 0.25 == 0.75, 0.1 + 0.7 == 0.8);
    return 0;
}
```

**24.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    float f = 0.1f;
    double d = 0.1;
    printf("%d\n", f == d);
    printf("%d\n", f == 0.1f);
    return 0;
}
```

**25.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    float sum = 0;
    for (int i = 0; i < 10; i++) sum += 0.1f;
    printf("%.7f %d\n", sum, sum == 1.0f);
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    float big = 1e8f;
    float r = big + 1.0f;
    printf("%.1f %d\n", r, r == big);
    return 0;
}
```

**27.** Що виведе програма?

```c
#include <stdio.h>
#include <math.h>

int main(void) {
    double z = 0.0;
    printf("%f %f %d\n", 5 / z, -5 / z, isnan(z / z));
    printf("%d\n", z == -z);
    return 0;
}
```

**28.** Що виведе програма?

```c
#include <stdio.h>
#include <math.h>

int main(void) {
    double n = NAN;
    printf("%d %d %d\n", n == n, n != n, n < 1 || n >= 1);
    return 0;
}
```

**29.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("%.2f %.0f %.0f %.0f\n", 2.675, 0.5, 1.5, 2.5);
    return 0;
}
```

**30.** Що виведе програма?

```c
#include <stdio.h>
#include <math.h>

int main(void) {
    printf("%.0f %.0f %.0f %.0f\n", floor(-2.5), ceil(-2.5), round(-2.5), trunc(-2.5));
    printf("%d\n", (int)-2.5);
    return 0;
}
```

### Рівень 5. Перетворення

**31.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    unsigned char a = 250, b = 10;
    unsigned char c = a + b;
    int d = a + b;
    printf("%d %d\n", c, d);
    return 0;
}
```

**32.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    unsigned char x = 1;
    printf("%d %d\n", ~x, (unsigned char)~x);
    printf("%zu\n", sizeof(x + 0));
    return 0;
}
```

**33.** Що скаже компілятор і що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = -5;
    unsigned b = 3;
    if (a > b) printf("a > b\n");
    else printf("a <= b\n");
    return 0;
}
```

**34.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    long a = -5;
    unsigned b = 3;
    printf("%d\n", a > b);
    unsigned long c = 3;
    printf("%d\n", a > c);
    return 0;
}
```

**35.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int i = 10;
    double d = i / 4;
    double e = i / 4.0;
    int f = 10 / 4 * 4;
    double g = 10 / 4 * 4.0;
    printf("%.2f %.2f %d %.1f\n", d, e, f, g);
    return 0;
}
```

**36.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = (int)3.7;
    int b = (int)-3.7;
    int c = (int)(0.1 * 3 * 10);
    printf("%d %d %d\n", a, b, c);
    return 0;
}
```

**37.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    double d = 3e9;
    int i = d;
    printf("%d\n", i);
    return 0;
}
```

**38.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    short s = (short)40000;
    unsigned short us = (unsigned short)-1;
    int big = (int)3000000000u;
    printf("%d %u %d\n", s, us, big);
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    long long big = 9007199254740993LL;
    double d = (double)big;
    printf("%lld\n", (long long)d);
    return 0;
}
```

### Рівень 6. `sizeof`, кваліфікатори і `typedef`

**40.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = 1;
    size_t a = sizeof(n = 5);
    size_t b = sizeof(n + 1.0);
    printf("%zu %zu %d\n", a, b, n);
    return 0;
}
```

**41.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char c = 'x';
    short s = 1;
    printf("%zu %zu %zu %zu\n", sizeof c, sizeof(c + c), sizeof(s * s), sizeof(c + 1L));
    return 0;
}
```

**42.** Що скаже компілятор?

```c
int main(void) {
    const double pi = 3.14159;
    pi *= 2;
    return 0;
}
```

**43.** Що виведе програма?

```c
#include <stdio.h>

typedef unsigned int uint;
typedef uint count_t;

int main(void) {
    count_t c = 0;
    c -= 1;
    printf("%u %zu\n", c, sizeof(count_t));
    return 0;
}
```

**44.** Що таке `size_t` і `ptrdiff_t`, і чому для індексів масивів рекомендують `size_t`?

**45.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    volatile int v = 3;
    const volatile int cv = 4;
    printf("%d\n", v + cv);
    return 0;
}
```

### Рівень 7. Напишіть самі

**46.** Напишіть функцію `int digit_value(char c)`, що повертає числове значення цифри `'0'`–`'9'` і −1 для будь-якого іншого символу.

**47.** Напишіть функцію `int nearly_equal(double a, double b, double rel)`, що повертає 1, якщо відносна різниця `|a − b|` не перевищує `rel · max(|a|, |b|)`.

**48.** Напишіть функцію `int is_little_endian(void)`, що визначає порядок байтів платформи без UB.

**49.** Напишіть функцію `uint32_t pack_rgb(uint8_t r, uint8_t g, uint8_t b)`, що повертає `0x00RRGGBB`, і функцію `uint8_t green(uint32_t c)`.

**50.** Напишіть функцію `int to_int_checked(double d, int *out)`, яка перетворює `d` на `int` з відкиданням дробової частини і повертає 1, або повертає 0, якщо перетворення було б UB (NaN або результат поза діапазоном `int`). Перевірено під UBSan.

### Відповіді

1. `2 8 4 8`
2. `127 32767 255`
3. Вивід:

   ```text
   1 4 8
   -32768 65535
   ```

4. Linux (LP64) — 8 байтів, Windows (LLP64) — 4. Для рівно 64 біт — `int64_t`/`uint64_t` з `<stdint.h>`.
5. `signed char`: −128…127, `unsigned char`: 0…255. У доповняльному коді є лише один нуль (`0000 0000`), тому з 256 комбінацій 128 від'ємних (від `1000 0000` = −128) і 128 невід'ємних (0…127) — додатних на одне менше.
6. `-1 255 ff`
7. `4294967295 1`
8. `-2147483648`; під санітайзером в рядку 6: `runtime error: negation of -2147483648 cannot be represented in type 'int'; cast to an unsigned type to negate this value to itself`
9. `0 1`
10. Вивід:

   ```text
   18446744073709551613
   -3
   ```

11. Вивід:

   ```text
   97 65 48
   b 5
   ```

12. `473`
13. `-1 255 0`. `char` тут знаковий, тож `(char)255` = −1. У порівнянні обидва просуваються до `int`: −1 ≠ 255.
14. `4 1 2`
15. `[A][B][0][10]`
16. Попередження в рядку 7: `implicit conversion from 'double' to 'bool' changes value from 0.5 to true [-Wliteral-conversion]`; попередження в рядку 8: `implicit conversion from 'int' to 'unsigned char' changes value from 512 to 0 [-Wconstant-conversion]`; вивід `1 0 1 0`. `512` не вміщується в `unsigned char`, і `d` отримує 512 mod 256 = 0. Для `bool` правило інше — будь-яке ненульове значення стає 1, навіть −7 і 0.5.
17. `getchar` повертає або байт як `unsigned char`, перетворений на `int` (0…255), або `EOF` (від'ємне, зазвичай −1). Це 257 різних значень, які не вміщуються в `char`. Зі знаковим `char` байт 255 перетвориться на −1 і буде сприйнятий як кінець файлу; з беззнаковим `char` `EOF` стане 255, і цикл `while ((c = getchar()) != EOF)` ніколи не завершиться.
18. `15 31 10 0`
19. `int unsigned long double float`
20. `long unsigned long`. Десятковий літерал без суфікса ніколи не стає беззнаковим, тому `4294967295` — `long`; шістнадцятковий може бути `unsigned`. `-2147483648` — це унарний мінус, застосований до літерала `2147483648`, який не вміщується в `int` і тому має тип `long`.
21. `1000 0.025 3`
22. `-2147483648`; під санітайзером в рядку 5: `runtime error: left shift of 1 by 31 places cannot be represented in type 'int'`. Результат 2^31 не вміщується в `int` — переповнення знакового зсуву. Правильно — `1u << 31`.
23. `1 0`. 0.5 і 0.25 — степені двійки й представлені точно, тому сума точна. 0.1, 0.7 і 0.8 — наближені.
24. Вивід:

   ```text
   0
   1
   ```
   `f` при порівнянні перетворюється на `double`, але зберігає похибку `float`: 0.100000001490116… ≠ 0.1000000000000000055…
25. `1.0000001 0`
26. `100000000.0 1`. Сусідні `float` біля 10⁸ відрізняються на 8; додана одиниця губиться при округленні.
27. Вивід:

   ```text
   inf -inf 1
   1
   ```

28. Попередження в рядку 6: `overlapping comparisons always evaluate to true [-Wtautological-overlap-compare]`; вивід `0 1 0`. Компілятор вважає, що `n < 1 || n >= 1` завжди істинне, — і помиляється для NaN: будь-яке порівняння з NaN (крім `!=`) хибне.
29. `2.67 0 2 2`. 2.675 у `double` — це 2.67499999…, тому округлюється до 2.67. `%.0f` при рівно половині округлює до парного.
30. Вивід:

   ```text
   -3 -2 -3 -2
   -2
   ```

31. `4 260`
32. Вивід:

   ```text
   -2 254
   4
   ```

33. Попередження в рядку 6: `comparison of integers of different signs: 'int' and 'unsigned int' [-Wsign-compare]`; вивід `a > b`
34. Попередження в рядку 8: `comparison of integers of different signs: 'long' and 'unsigned long' [-Wsign-compare]`; вивід:

   ```text
   0
   1
   ```
   `long` (8 байтів) вміщує всі значення `unsigned` (4 байти), тому в першому порівнянні `b` стає `long`. З `unsigned long` того самого рангу перемагає беззнаковий, і −5 стає дуже великим.
35. `2.00 2.50 8 8.0`
36. `3 -3 3`. 0.1 · 3 · 10 у `double` дорівнює 3.0000000000000004, але `(int)` відкидає дробову частину. Якби результат вийшов 2.9999999…, `(int)` дав би 2 — для округлення використовують `lround`.
37. `2147483647`; під санітайзером в рядку 5: `runtime error: 3e+09 is outside the range of representable values of type 'int'`
38. `-25536 65535 -1294967296`. Перетворення в знаковий тип значення, що не вміщується, — implementation-defined; clang і GCC беруть молодші біти: 40000 − 65536 = −25536, 3000000000 − 2³² = −1294967296.
39. `9007199254740992`. `double` має 53 біти мантиси; 2⁵³ + 1 не представляється і округлюється до 2⁵³.
40. Попередження в рядку 5: `expression with side effects has no effect in an unevaluated context [-Wunevaluated-expression]`; вивід `4 8 1`
41. `1 4 4 8`
42. Помилка компіляції в рядку 3: `cannot assign to variable 'pi' with const-qualified type 'const double'`
43. `4294967295 4`
44. `size_t` — беззнаковий цілий тип результату `sizeof`, достатньо великий для розміру будь-якого об'єкта; `ptrdiff_t` — знаковий тип різниці двох вказівників. `size_t` для індексів гарантує, що вміститься будь-який індекс, і узгоджується з `strlen`, `sizeof`, `malloc`. Пастка — віднімання і зворотні цикли: беззнаковий не стає від'ємним.
45. `7`. `volatile` не змінює значення — лише змушує компілятор щоразу реально читати змінну. `const volatile` — типовий опис апаратного регістра лише для читання.
46. Один з розв'язків:

   ```c
   int digit_value(char c) {
       if (c >= '0' && c <= '9') return c - '0';
       return -1;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <math.h>
   
   int nearly_equal(double a, double b, double rel) {
       return fabs(a - b) <= rel * fmax(fabs(a), fabs(b));
   }
   ```

48. Один з розв'язків:

   ```c
   #include <string.h>
   
   int is_little_endian(void) {
       unsigned int x = 1;
       unsigned char first;
       memcpy(&first, &x, 1);
       return first == 1;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <stdint.h>
   
   uint32_t pack_rgb(uint8_t r, uint8_t g, uint8_t b) {
       return ((uint32_t)r << 16) | ((uint32_t)g << 8) | b;
   }
   
   uint8_t green(uint32_t c) {
       return (uint8_t)(c >> 8);
   }
   ```

50. Один з розв'язків:

   ```c
   #include <limits.h>
   #include <math.h>
   
   int to_int_checked(double d, int *out) {
       if (isnan(d)) return 0;
       if (d <= (double)INT_MIN - 1.0 || d >= (double)INT_MAX + 1.0) return 0;
       *out = (int)d;
       return 1;
   }
   ```

