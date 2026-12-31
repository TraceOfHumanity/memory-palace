# C: сучасна мова — C11, C17, C23

Багато хто вчив C за книжкою 1988 року, а мова відтоді змінилась. C23 прийняв `nullptr`, `constexpr`, `auto` для виведення типу, атрибути й перевірну арифметику. GCC 15 узяв його за замовчуванням, і частина старого коду перестала збиратися. Нотатка показує, що варто використовувати вже сьогодні й що зламається.

Пов'язані нотатки: [01-c-overview.md](01-c-overview.md), [13-preprocessor.md](13-preprocessor.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [18-undefined-behavior.md](18-undefined-behavior.md).

---

## 1. Карта стандартів

| Стандарт | Головне |
|---|---|
| C89/C90 | прототипи, `void`, стандартна бібліотека |
| **C99** | `//`, оголошення будь-де, `stdint.h`, `bool`, призначені ініціалізатори, VLA, `restrict` |
| **C11** | `_Static_assert`, `_Generic`, `_Atomic`, потоки, анонімні структури |
| C17 | лише виправлення |
| **C23** | решта цієї нотатки |

```sh
clang -dM -E - < /dev/null | grep STDC_VERSION
gcc-15 -dM -E - < /dev/null | grep STDC_VERSION
```

```text
$ clang -dM -E - < /dev/null | grep STDC_VERSION
#define __STDC_VERSION__ 201710L
$ gcc-15 -dM -E - < /dev/null | grep STDC_VERSION
#define __STDC_VERSION__ 202311L
```

`201710` — C17, `202311` — C23. Пишіть `-std=` явно: типовий стандарт залежить від компілятора і його версії.

## 2. Слова замість макросів

`bool`, `true`, `false`, `static_assert`, `thread_local`, `alignas`, `alignof` тепер справжні ключові слова, заголовки не потрібні.

```c
#include <stdio.h>

static_assert(sizeof(int) >= 4);

int main(void) {
    bool ready = true;
    int values[8] = {};
    int mask = 0b1010'0101;
    long big = 1'000'000;
    int *p = nullptr;
    printf("%d %d %d %ld %d\n", ready, values[7], mask, big, p == nullptr);
    return 0;
}
```

```text
▶ 1 0 165 1000000 1
```

- `{}` — порожній ініціалізатор: усе нулі. Раніше писали `{0}`.
- `0b…` і роздільник `'` — для людських очей.
- `static_assert` більше не вимагає тексту.

## 3. Навіщо `nullptr`, коли є `NULL`

`NULL` — макрос: `0` або `((void *)0)`, як вирішить бібліотека. Тому в місцях, де тип **виводять**, він поводиться непередбачувано:

```c
#include <stddef.h>
#include <stdio.h>

#define kind(x) _Generic((x), int: "int", void *: "void *", nullptr_t: "nullptr_t", default: "other")

int main(void) {
    printf("%s, %s, %s\n", kind(0), kind(NULL), kind(nullptr));
    return 0;
}
```

```text
▶ int, void *, nullptr_t
```

Практична біда — функції зі змінною кількістю аргументів: `execl("/bin/ls", "ls", NULL)` там, де `NULL` — просто `0`, передасть 4 байти замість 8. `nullptr` завжди вказівник.

## 4. `typeof` і `auto`

```c
#include <stdio.h>

#define SWAP(a, b) do { typeof(a) tmp = (a); (a) = (b); (b) = tmp; } while (0)

int main(void) {
    double x = 1.5, y = 2.5;
    SWAP(x, y);
    auto sum = x + y;
    printf("%g %g %g %zu\n", x, y, sum, sizeof sum);
    return 0;
}
```

```text
▶ 2.5 1.5 4 8
```

`typeof` дає макросам те, чого їм завжди бракувало: завести змінну правильного типу. `auto` виводить тип з ініціалізатора; зручно для складних типів, шкідливо там, де читач мусить гадати. `typeof_unqual` відкидає `const` і `volatile`.

## 5. `constexpr`: справжні сталі

`const int n = 5;` у C — не стала, а змінна, яку не можна змінювати. Тому `static int a[n];` не збереться. `#define` і `enum` рятували, але перший без типу, другий — лише цілі.

```c
#include <stdio.h>

constexpr int side = 4;
constexpr double ratio = 1.5;
static int board[side * side];

enum color : unsigned char { RED, GREEN, BLUE };

int main(void) {
    static_assert(side > 1);
    board[0] = (int)(ratio * 2);
    printf("%zu %d %zu\n", sizeof board / sizeof board[0], board[0], sizeof(enum color));
    return 0;
}
```

```text
▶ 16 3 1
```

`constexpr` у C — лише для **об'єктів**. Функцій, що рахуються під час компіляції, як у C++, немає. Тут же видно другу новинку: `enum` із вказаним типом. Розмір відомий, отже його можна класти у файл чи мережевий пакет.

## 6. Атрибути

Однаковий для всіх компіляторів запис `[[…]]` замість `__attribute__`:

```c
#include <stdio.h>

[[nodiscard("check the result")]] static int save(int x) { return x > 0 ? 0 : -1; }
[[deprecated("use save")]] static int store(int x) { return save(x); }

static const char *name(int code) {
    switch (code) {
        case 0:
            printf("zero ");
            [[fallthrough]];
        case 1: return "small";
        default: return "big";
    }
}

int main(void) {
    [[maybe_unused]] int debug = 1;
    save(1);
    int r = store(2);
    printf("%s %d\n", name(0), r);
    return 0;
}
```

```text
⚠ рядок 18: ignoring return value of function declared with 'nodiscard' attribute: check the result [-Wunused-result]
⚠ рядок 19: 'store' is deprecated: use save [-Wdeprecated-declarations]
▶ zero small 0
```

`nodiscard` на функції, що повертає код помилки, — найдешевша користь від C23.

## 7. Перевірна арифметика, `unreachable`, `_BitInt`

```c
#include <stdckdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>

static void *alloc_array(size_t count, size_t size) {
    size_t total;
    return ckd_mul(&total, count, size) ? nullptr : malloc(total);
}

static int days(int month) {
    switch (month) {
        case 2: return 28;
        case 4: case 6: case 9: case 11: return 30;
        default: if (month >= 1 && month <= 12) return 31;
    }
    unreachable();
}

int main(void) {
    void *p = alloc_array(SIZE_MAX / 2, 4);
    unsigned _BitInt(128) huge = 1;
    huge <<= 100;
    printf("%d %d %d\n", p == nullptr, days(2), (int)(huge >> 98));
    free(p);
    return 0;
}
```

```text
▶ 1 28 4
```

`unreachable()` — UB на замовлення: «сюди не дійдемо, оптимізуй». Помилилися — отримали все з [18-undefined-behavior.md](18-undefined-behavior.md). У перевірках для людей беріть `assert(0)`.

`_BitInt(N)` — ціле рівно на N бітів, і воно **не просувається** до `int`.

## 8. `#embed`

Раніше картинку чи шейдер перетворювали на масив окремою програмою (`xxd -i`). Тепер це вміє препроцесор:

`motto.txt`

```c
Keep it simple
```

```c
#include <stdio.h>

static const char motto[] = {
#embed "motto.txt"
    , '\0'
};

int main(void) {
    printf("%zu bytes: %s", sizeof motto - 1, motto);
    return 0;
}
```

```text
▶ 15 bytes: Keep it simple
```

## 9. Що C23 зламав

```c
#include <stdio.h>

int apply();

int main(void) {
    int bool = 1;
    printf("%d\n", apply(2) + bool);
    return 0;
}

int apply(int x) { return x; }
```

```text
✗ рядок 6: cannot combine with previous 'int' declaration specifier
✗ рядок 6: expected identifier or '('
✗ рядок 7: too many arguments to function call, expected 0, have 1
✗ рядок 7: expected expression
✗ рядок 11: conflicting types for 'apply'
```

- `f()` тепер означає `f(void)`: «без параметрів», а не «невідомо які».
- `bool`, `true`, `false` не можна брати за імена чи `typedef`.
- Старий запис параметрів K&R (`int f(a) int a; {…}`) вилучено.
- Триграфи вилучено.

Старий проєкт не збирається новим GCC? Швидке рішення — `-std=gnu17`, правильне — виправити прототипи.

## 10. `_Generic` на прикладі

```c
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#define magnitude(x) _Generic((x), \
    int: abs,                      \
    long: labs,                    \
    float: fabsf,                  \
    double: fabs)(x)

int main(void) {
    printf("%d %ld %g\n", magnitude(-3), magnitude(-4L), magnitude(-2.5));
    return 0;
}
```

```text
▶ 3 4 2.5
```

Вибір відбувається під час компіляції за **типом**, інші гілки не обчислюються, але мусять бути правильним кодом. Тому вибирають функцію, а виклик виносять назовні.

## Ключовий приклад: макрос `SWAP` через покоління

**Спосіб 1 — C89.** `#define SWAP(T, a, b) do { T tmp = a; a = b; b = tmp; } while (0)`. Тип пише людина й може помилитися: `SWAP(int, x, y)` для `double` мовчки відкине дробову частину.

**Спосіб 2 — `memcpy` з `sizeof`.** Працює для будь-якого типу, але не помітить, що типи `a` і `b` різні.

**Спосіб 3 — `typeof`.** Тип виводиться, розбіжність помітить присвоєння.

```c
#include <stdio.h>
#include <string.h>

#define SWAP1(T, a, b) do { T tmp = a; a = b; b = tmp; } while (0)
#define SWAP2(a, b) do { unsigned char tmp[sizeof(a)]; memcpy(tmp, &(a), sizeof(a)); memcpy(&(a), &(b), sizeof(a)); memcpy(&(b), tmp, sizeof(a)); } while (0)
#define SWAP3(a, b) do { typeof(a) tmp = (a); (a) = (b); (b) = tmp; } while (0)

int main(void) {
    double a = 1.5, b = 2.5;
    SWAP1(int, a, b);
    printf("%g %g\n", a, b);
    a = 1.5, b = 2.5;
    SWAP2(a, b);
    printf("%g %g\n", a, b);
    SWAP3(a, b);
    printf("%g %g\n", a, b);
    return 0;
}
```

```text
▶ 2.5 1
▶ 2.5 1.5
▶ 1.5 2.5
```

**Урок:** нові засоби потрібні не заради моди. Кожен прибирає місце, де людина мусила **повторити** те, що компілятор і так знає.

## Кілька способів зрозуміти

- **Узаконення звичок.** Майже все в C23 роками жило в GCC як розширення: `typeof`, `0b`, `{}`. Комітет записує те, що вже перевірено.
- **Менше препроцесора.** `constexpr`, `static_assert`, `nullptr`, `[[…]]` переносять роботу з заміни тексту в саму мову.
- **C не стає C++.** Немає класів, шаблонів, винятків; `constexpr` і `auto` тут значно вужчі.

## Передбачте

1. `auto x = 'a';` — який тип?

*Міркування:* `int`: символьна стала в C має тип `int`, на відміну від C++.

2. `const int n = 3; int a[n] = {};` — збереться?

*Міркування:* це масив змінної довжини, бо `n` не стала. C23 дозволив для VLA порожній `{}`, старіші стандарти — ні. З `constexpr` це звичайний масив.

3. Чи можна вважати, що C23 є скрізь?

*Міркування:* ні. MSVC підтримує частину, бібліотека macOS не має `<stdbit.h>` і `<threads.h>`. Перевіряйте `__has_include(<stdbit.h>)`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не вказати `-std` | код залежить від версії компілятора | завжди явно |
| `f()` для «без параметрів» у C17 | аргументи не перевіряють | `f(void)` працює скрізь |
| `NULL` у `execl(…)` | на деяких платформах 4 байти | `(char *)NULL` або `nullptr` |
| `unreachable()` замість перевірки | UB | `assert(0)` або `abort()` |
| `auto` усюди | читач не бачить типу | лише де тип очевидний або довгий |

## Шпаргалка

- `nullptr`, `true`, `static_assert`, `{}`, `0b1'0` — просто вживайте.
- `constexpr` — стала з типом; `enum e : uint8_t` — відомий розмір.
- `[[nodiscard]]` на все, що повертає помилку.
- `ckd_add/sub/mul` — перевірна арифметика.
- Перевірка наявності: `__STDC_VERSION__`, `__has_include`, `__has_c_attribute`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього є в C17: `//`-коментар, `_Generic`, `typeof`, `nullptr`, `_Static_assert`, `{}`?

**2.** Чому `const int n = 5; switch (x) { case n: … }` не збирається, а з `constexpr` — так?

### Рівень 2. Прокрутіть у голові

**3.** Що виведе програма?

```c
#include <stdio.h>

#define type(x) _Generic((x), char: "char", int: "int", unsigned: "unsigned", double: "double", default: "?")

int main(void) {
    char c = 1;
    printf("%s %s %s %s\n", type(c), type(c + c), type(1u + -1), type(c * 1.0));
    return 0;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    unsigned _BitInt(4) n = 15;
    n += 1;
    unsigned char c = 255;
    printf("%d %d\n", (int)n, c + 1);
    return 0;
}
```

### Рівень 3. Написати

**5.** Напишіть макрос `ARRAY_LEN(a)`, який **не збереться**, якщо `a` — вказівник.

**6.** Напишіть `print(x)`, що друкує `int`, `double` чи `const char *` без специфікатора.

**7.** Напишіть функцію `[[nodiscard]] bool parse_u16(const char *s, uint16_t *out)`.

### Рівень 4. Глибше

**8.** Чому `f()` у C17 і в C23 — різні речі і як це ламало програми непомітно?

**9.** Чому C23 дозволив лише доповняльний код для знакових цілих, але не визначив переповнення?

### Відповіді

1. `//`, `_Generic`, `_Static_assert`. Решта — C23, хоча GCC і clang дозволяли `typeof` і `{}` як розширення.

2. `case` вимагає сталого виразу. `const` каже лише «я не змінюватиму через це ім'я».

3. `char int unsigned double`. `c` лишається `char`, але будь-яка арифметика просуває його до `int`; `unsigned` перемагає `int`.

4. `0 256`. `_BitInt(4)` рахує за модулем 16. `c + 1` просунуто до `int`, тож 256.

5. Один з розв'язків:

   ```c
   #include <stdio.h>

   #define IS_ARRAY(a) _Generic(&(a), typeof(&(a)[0]) *: 0, default: 1)
   #define ARRAY_LEN(a) (sizeof(a) / sizeof((a)[0]) + 0 * sizeof(char[IS_ARRAY(a) ? 1 : -1]))

   int main(void) {
       int data[12];
       int *p = data;
       printf("%zu %d %d\n", ARRAY_LEN(data), IS_ARRAY(data), IS_ARRAY(p));
       return 0;
   }
   ```

   ```text
   ▶ 12 1 0
   ```
   Для вказівника `&p` має тип `int **`, а для масиву — `int (*)[12]`. З вказівником вийде масив розміру −1 — помилка компіляції.

6. Один з розв'язків:

   ```c
   #include <stdio.h>

   #define print(x) printf(_Generic((x), int: "%d\n", double: "%g\n", char *: "%s\n", const char *: "%s\n"), x)

   int main(void) {
       print(42);
       print(2.5);
       print("text");
       return 0;
   }
   ```

   ```text
   ▶ 42
   ▶ 2.5
   ▶ text
   ```
   Рядковий літерал перетворюється на `char *`, тому потрібні обидва варіанти.

7. Один з розв'язків:

   ```c
   #include <errno.h>
   #include <stdint.h>
   #include <stdio.h>
   #include <stdlib.h>

   [[nodiscard]] static bool parse_u16(const char *s, uint16_t *out) {
       if (*s < '0' || *s > '9') return false;
       char *end = nullptr;
       errno = 0;
       unsigned long v = strtoul(s, &end, 10);
       if (errno || *end || v > UINT16_MAX) return false;
       *out = (uint16_t)v;
       return true;
   }

   int main(void) {
       const char *tests[] = {"8080", "65536", "-1", "12x", ""};
       for (size_t i = 0; i < 5; i++) {
           uint16_t port = 0;
           bool ok = parse_u16(tests[i], &port);
           printf("%s:%d:%u ", tests[i], ok, port);
       }
       putchar('\n');
       return 0;
   }
   ```

   ```text
   ▶ 8080:1:8080 65536:0:0 -1:0:0 12x:0:0 :0:0
   ```
   Перший символ перевіряємо самі: `strtoul` мовчки прийняв би `-1` і пробіли.

8. У C17 `int f();` вимикає перевірку: `f(1, "x")` збереться, навіть якщо `f` приймає `double`. Передано не те й не там — UB. C23 робить це помилкою компіляції.

9. Подання й арифметика — різні питання. Перше спростило правила перетворень, від другого комітет не захотів відмовлятися через оптимізації. Для тих, кому потрібен визначений результат, додано `ckd_*`.
