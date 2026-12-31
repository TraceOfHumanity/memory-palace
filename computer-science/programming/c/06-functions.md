# C: функції

Функція в C — іменований фрагмент коду з параметрами і результатом. Функцій-членів, перевантаження, параметрів за замовчуванням і винятків немає. Зате є точні правила: як оголошення відрізняється від визначення, чому всі аргументи передаються лише за значенням і як через вказівники змінювати дані викликача, як працює стек викликів і рекурсія, як писати функції зі змінною кількістю аргументів, що означають `static`, `inline` і `_Noreturn`.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [07-pointers.md](07-pointers.md), [08-arrays.md](08-arrays.md), [12-function-pointers-and-declarations.md](12-function-pointers-and-declarations.md), [14-scope-lifetime-linkage.md](14-scope-lifetime-linkage.md), [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Оголошення і визначення

**Визначення** функції містить тіло — саме воно стає машинним кодом:

```c
int max(int a, int b) {
    return a > b ? a : b;
}
```

**Оголошення** (прототип) — лише сигнатура з `;`:

```c
int max(int a, int b);
int max(int, int);
```

Імена параметрів в оголошенні необов'язкові, але корисні як документація. Оголошень однієї функції може бути скільки завгодно (вони мають збігатися), визначення — рівно одне на всю програму.

Навіщо оголошення:

1. викликати функцію до її визначення в тому самому файлі;
2. викликати функцію, визначену в іншому файлі — оголошення кладуть у заголовок `.h` (див. [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md));
3. дати компілятору перевірити кількість і типи аргументів.

```c
#include <stdio.h>

int is_even(int n);
int is_odd(int n);

int main(void) {
    printf("%d %d\n", is_even(10), is_odd(7));
    return 0;
}

int is_even(int n) {
    return n == 0 ? 1 : is_odd(n - 1);
}

int is_odd(int n) {
    return n == 0 ? 0 : is_even(n - 1);
}
```

```text
▶ 1 1
```

Взаємна рекурсія без попередніх оголошень неможлива: яку б функцію ми не визначили першою, вона викликає ще не відому.

### 1.1. `f(void)` проти `f()`

До C23 порожні дужки означали «оголошення без прототипу»: кількість і типи параметрів невідомі, і компілятор не перевіряє виклик. `(void)` — «рівно нуль параметрів».

```c
#include <stdio.h>

int old_style();
int no_params(void);

int main(void) {
    printf("%d\n", old_style(1, 2, 3));
    return 0;
}

int old_style() {
    return 42;
}

int no_params(void) {
    return 0;
}
```

```text
⚠ рядок 3: a function declaration without a prototype is deprecated in all versions of C [-Wstrict-prototypes]
⚠ рядок 7: passing arguments to 'old_style' without a prototype is deprecated in all versions of C and is not supported in C23 [-Wdeprecated-non-prototype]
⚠ рядок 11: a function declaration without a prototype is deprecated in all versions of C [-Wstrict-prototypes]
▶ 42
```

Clang попереджає, що такий запис застарів, але програму компілює — виклик з трьома зайвими аргументами пройшов без помилки. У C23 `int f()` означає те саме, що `int f(void)`, і `old_style(1, 2, 3)` стає помилкою. Пишіть `(void)` завжди.

### 1.2. Перевірка аргументів

Маючи прототип, компілятор перевіряє кількість аргументів і неявно перетворює кожен аргумент на тип параметра, як при присвоєнні:

```c
#include <stdio.h>

double half(double x) {
    return x / 2;
}

int square(int x) {
    return x * x;
}

int main(void) {
    printf("%.1f\n", half(5));
    printf("%d\n", square(2.9));
    return 0;
}
```

```text
⚠ рядок 13: implicit conversion from 'double' to 'int' changes value from 2.9 to 2 [-Wliteral-conversion]
▶ 2.5
▶ 4
```

`half(5)`: ціле 5 перетворено на 5.0 — тому результат 2.5, а не 2. `square(2.9)`: 2.9 перетворено на 2 (з попередженням).

```c
int add(int a, int b) {
    return a + b;
}

int main(void) {
    return add(1);
}
```

```text
✗ рядок 6: too few arguments to function call, expected 2, have 1
```

## 2. Передача аргументів: тільки за значенням

У C **кожен** аргумент копіюється в параметр. Параметр — звичайна локальна змінна функції, ініціалізована значенням аргументу. Зміна параметра не впливає на викликача:

```c
#include <stdio.h>

void try_reset(int x) {
    x = 0;
    printf("inside: %d\n", x);
}

int main(void) {
    int value = 42;
    try_reset(value);
    printf("outside: %d\n", value);
    return 0;
}
```

```text
▶ inside: 0
▶ outside: 42
```

Щоб функція змінила змінну викликача, їй передають **адресу** цієї змінної (вказівник). Сам вказівник теж копіюється, але копія вказує на той самий об'єкт:

```c
#include <stdio.h>

void reset(int *x) {
    *x = 0;
}

void divmod(int a, int b, int *q, int *r) {
    *q = a / b;
    *r = a % b;
}

int main(void) {
    int value = 42;
    reset(&value);
    int q, r;
    divmod(17, 5, &q, &r);
    printf("%d %d %d\n", value, q, r);
    return 0;
}
```

```text
▶ 0 3 2
```

`divmod` — типовий приклад **вихідних параметрів** (out-параметрів): функція повертає кілька результатів через вказівники. Так влаштовані `scanf`, `strtol` і багато функцій POSIX.

### 2.1. Масиви передаються як вказівники

Масив як аргумент не копіюється: його ім'я перетворюється на вказівник на перший елемент. Параметр `int a[]` або `int a[10]` насправді має тип `int *`. Тому функція може змінювати елементи масиву викликача, а розмір масиву треба передавати окремо:

```c
#include <stdio.h>

void double_all(int a[], int n) {
    for (int i = 0; i < n; i++) a[i] *= 2;
    printf("sizeof inside: %zu\n", sizeof a);
}

int main(void) {
    int nums[] = {1, 2, 3, 4};
    double_all(nums, 4);
    printf("sizeof outside: %zu, nums[3] = %d\n", sizeof nums, nums[3]);
    return 0;
}
```

```text
⚠ рядок 5: sizeof on array function parameter will return size of 'int *' instead of 'int[]' [-Wsizeof-array-argument]
▶ sizeof inside: 8
▶ sizeof outside: 16, nums[3] = 8
```

Усередині функції `sizeof a` — розмір вказівника (8), і компілятор про це попереджає. Детально — в [08-arrays.md](08-arrays.md).

### 2.2. Структури копіюються цілком

Структура, на відміну від масиву, передається і повертається за значенням — копіюється повністю. Для великих структур передають вказівник (`const struct Big *` для читання):

```c
#include <stdio.h>

struct Point {
    int x, y;
};

struct Point moved(struct Point p, int dx) {
    p.x += dx;
    return p;
}

void move_in_place(struct Point *p, int dx) {
    p->x += dx;
}

int main(void) {
    struct Point a = {1, 2};
    struct Point b = moved(a, 10);
    printf("%d %d\n", a.x, b.x);
    move_in_place(&a, 5);
    printf("%d\n", a.x);
    return 0;
}
```

```text
▶ 1 11
▶ 6
```

### 2.3. `const` у параметрах

`const T *p` — обіцянка «функція не змінить дані за вказівником». Компілятор це перевіряє, а викликач бачить з сигнатури, що його дані в безпеці. `const` на самому параметрі-значенні (`int f(const int x)`) для викликача нічого не означає — це лише заборона змінювати копію всередині.

```c
#include <stddef.h>

size_t count_spaces(const char *s) {
    size_t n = 0;
    for (; *s; s++) {
        if (*s == ' ') n++;
    }
    *s = 'X';
    return n;
}
```

```text
✗ рядок 8: read-only variable is not assignable
```

`s++` дозволено (змінюється локальний вказівник), `*s = 'X'` — ні (дані `const`).

## 3. Результат функції

- `return вираз;` — значення перетворюється на тип результату функції.
- Функція `void` нічого не повертає; `return;` без виразу виходить з неї.
- Якщо функція не `void` завершилась без `return` і викликач використав результат — UB (крім `main`, де мається на увазі `return 0`).

```c
#include <stdio.h>

int classify(int x) {
    if (x > 0) return 1;
    if (x < 0) return -1;
}

int main(void) {
    printf("%d %d\n", classify(5), classify(-5));
    return 0;
}
```

```text
⚠ рядок 6: non-void function does not return a value in all control paths [-Wreturn-type]
▶ 1 -1
```

Компілятор попередив, що для `x == 0` функція не повертає значення. Програма для 5 і −5 працює, але виклик `classify(0)` був би UB.

### 3.1. Не повертайте адресу локальної змінної

Локальна змінна живе лише до виходу з функції. Вказівник на неї після повернення «висячий» (dangling):

```c
#include <stdio.h>

int *bad(void) {
    int local = 123;
    return &local;
}

int *good_static(void) {
    static int counter = 0;
    counter++;
    return &counter;
}

int main(void) {
    int *p = good_static();
    good_static();
    printf("%d\n", *p);
    int *q = bad();
    (void)q;
    return 0;
}
```

```text
⚠ рядок 5: address of stack memory associated with local variable 'local' returned [-Wreturn-stack-address]
▶ 2
```

Як повернути дані правильно:

| Спосіб | Приклад | Нюанс |
|---|---|---|
| повернути значення | `struct Point make(void)` | копіювання; для невеликих даних |
| буфер від викликача | `void fmt(char *buf, size_t n)` | викликач керує пам'яттю (`snprintf`) |
| `static` усередині функції | `static char buf[64]; return buf;` | наступний виклик перезапише; не потокобезпечне |
| виділити в купі | `return malloc(n);` | викликач мусить викликати `free` |

## 4. Стек викликів і рекурсія

Кожен виклик створює **кадр стека** (stack frame): параметри, локальні змінні, адресу повернення, збережені регістри. Після `return` кадр звільняється. Рекурсивна функція має окремий кадр на кожен рівень — тому кожен рівень має свої копії локальних змінних:

```c
#include <stdio.h>

void countdown(int n) {
    int local = n * 10;
    printf("enter %d (local=%d)\n", n, local);
    if (n > 0) countdown(n - 1);
    printf("leave %d (local=%d)\n", n, local);
}

int main(void) {
    countdown(2);
    return 0;
}
```

```text
▶ enter 2 (local=20)
▶ enter 1 (local=10)
▶ enter 0 (local=0)
▶ leave 0 (local=0)
▶ leave 1 (local=10)
▶ leave 2 (local=20)
```

Порядок `leave` зворотний до `enter` — останній викликаний завершується першим (LIFO). Кожен кадр зберіг своє значення `local`.

Рекурсія потребує:

1. **базового випадку**, де рекурсія зупиняється;
2. кроку, що наближає до базового випадку.

```c
#include <stdio.h>

long long factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int gcd(int a, int b) {
    return b == 0 ? a : gcd(b, a % b);
}

int power(int base, unsigned exp) {
    if (exp == 0) return 1;
    int half = power(base, exp / 2);
    return exp % 2 ? half * half * base : half * half;
}

int main(void) {
    printf("%lld %d %d\n", factorial(20), gcd(84, 36), power(3, 13));
    return 0;
}
```

```text
▶ 2432902008176640000 12 1594323
```

Стек обмежений (зазвичай 8 МБ на Linux і macOS для головного потоку). Надто глибока рекурсія — **переповнення стека** (stack overflow), програма падає з `SIGSEGV`:

```c
#include <stdio.h>

int depth(int n) {
    volatile char pad[1024];
    pad[0] = (char)n;
    return n == 0 ? pad[0] : depth(n - 1) + 1;
}

int main(void) {
    printf("%d\n", depth(1000));
    printf("%d\n", depth(100000000));
    return 0;
}
```

```text
💥 програму вбито сигналом SIGSEGV
```

Глибина 10⁸ переповнила стек. Навіть число 1000 від першого виклику не з'явилось: `printf` поклав його в буфер `stdout` (вивід ішов не в термінал, а в канал, тому буферизований повністю), а програма впала раніше, ніж буфер було скинуто. Рекурсію з потенційно великою глибиною (обхід довгого списку, наївний DFS) переписують у цикл з явним стеком.

**Хвостова рекурсія** — рекурсивний виклик є останньою дією (`return gcd(b, a % b);`). Оптимізатор (`-O2`) часто перетворює її на цикл, але стандарт цього не гарантує.

## 5. Функції зі змінною кількістю аргументів

`printf` приймає довільну кількість аргументів. Такі функції оголошують з `...` після хоча б одного звичайного параметра і читають аргументи макросами `<stdarg.h>`:

```c
#include <stdio.h>
#include <stdarg.h>

int sum(int count, ...) {
    va_list args;
    va_start(args, count);
    int total = 0;
    for (int i = 0; i < count; i++) total += va_arg(args, int);
    va_end(args);
    return total;
}

double average(int count, ...) {
    va_list args;
    va_start(args, count);
    double s = 0;
    for (int i = 0; i < count; i++) s += va_arg(args, double);
    va_end(args);
    return count ? s / count : 0;
}

int main(void) {
    printf("%d %d\n", sum(3, 10, 20, 30), sum(0));
    printf("%.2f\n", average(3, 1.0, 2.0, 4.0));
    return 0;
}
```

```text
▶ 60 0
▶ 2.33
```

| Макрос | Що робить |
|---|---|
| `va_list ap;` | стан обходу аргументів |
| `va_start(ap, last)` | почати після параметра `last` |
| `va_arg(ap, T)` | взяти наступний аргумент як тип `T` |
| `va_copy(dst, src)` | скопіювати стан |
| `va_end(ap)` | завершити (обов'язково) |

Небезпеки:

- функція **не знає**, скільки аргументів передано і яких вони типів — це треба передати явно (лічильник, рядок формату, `NULL` в кінці);
- для `...` діють **просування аргументів за замовчуванням**: `char`, `short`, `bool` → `int`, `float` → `double`. Тому `va_arg(ap, char)` і `va_arg(ap, float)` — помилки;
- взяти аргумент не того типу — UB:

```c
#include <stdio.h>
#include <stdarg.h>

double first_double(int n, ...) {
    va_list ap;
    va_start(ap, n);
    double d = va_arg(ap, double);
    va_end(ap);
    return d;
}

int main(void) {
    printf("%f\n", first_double(1, 2.5));
    printf("%f\n", first_double(1, 2));
    return 0;
}
```

```text
▶ 2.500000
▶ 0.000000
```

Другий виклик передав `int` 2, а функція прочитала `double` — отримали сміття (тут 0.0: на ARM64 функція взяла значення з регістра для дробових, куди ніхто нічого не клав). Компілятор не попередив, бо не знає, що `first_double` чекає `double`.

Для функцій у стилі `printf` GCC і clang мають атрибут, що вмикає перевірку формату:

```c
#include <stdio.h>
#include <stdarg.h>

__attribute__((format(printf, 1, 2)))
void logf_(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    printf("[log] ");
    vprintf(fmt, ap);
    va_end(ap);
}

int main(void) {
    logf_("%s=%d\n", "x", 5);
    logf_("%d\n", "oops");
    return 0;
}
```

```text
⚠ рядок 15: format specifies type 'int' but the argument has type 'char *' [-Wformat]
▶ [log] x=5
▶ [log] 2704692
```

`vprintf`, `vfprintf`, `vsnprintf` — версії `printf`, що приймають `va_list`; через них пишуть власні обгортки.

## 6. `static`, `inline`, `_Noreturn`

**`static` функція** видна лише у своєму файлі (внутрішнє зв'язування). Усі допоміжні функції модуля, які не входять у його інтерфейс, роблять `static` — це інкапсуляція в C. Детально — в [14-scope-lifetime-linkage.md](14-scope-lifetime-linkage.md).

**`inline`** — підказка компілятору вставити тіло функції на місце виклику. Сучасні компілятори вирішують це самі; на практиці в C пишуть `static inline` для маленьких функцій у заголовках (див. [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md)). Голий `inline` без `static` у C має складні правила і без зовнішнього визначення дає помилку компонування:

Файл `main.c`:

```c
#include <stdio.h>

inline int twice(int x) {
    return 2 * x;
}

int main(void) {
    printf("%d\n", twice(21));
    return 0;
}
```

```sh
clang -std=c17 -O0 main.c -o app
clang -std=c17 -O2 main.c -o app && ./app
```

```text
$ clang -std=c17 -O0 main.c -o app
Undefined symbols for architecture arm64:
  "_twice", referenced from:
      _main in main.o
ld: symbol(s) not found for architecture arm64
clang: error: linker command failed with exit code 1 (use -v to see invocation)
↩ код виходу: 1
$ clang -std=c17 -O2 main.c -o app && ./app
42
```

З `-O0` компілятор не вбудував виклик і звернувся до зовнішньої `twice`, якої ніде немає (у C `inline`-визначення не створює зовнішнього символу). З `-O2` виклик вбудовано, і все працює. Рішення — `static inline`.

**`_Noreturn`** (C11; у C23 — атрибут `[[noreturn]]`) — функція ніколи не повертається (`exit`, `abort`, нескінченний цикл). Компілятор використовує це для оптимізації і попереджень:

```c
#include <stdio.h>
#include <stdlib.h>

_Noreturn void die(const char *msg) {
    fprintf(stderr, "fatal: %s\n", msg);
    exit(1);
}

int parse_positive(int x) {
    if (x > 0) return x;
    die("not positive");
}

int main(void) {
    printf("%d\n", parse_positive(5));
    parse_positive(-1);
    printf("unreachable\n");
    return 0;
}
```

```text
▶ 5
↩ код виходу: 1
```

Без `_Noreturn` компілятор попередив би, що `parse_positive` може завершитись без `return`.

## 7. Порядок обчислення аргументів

Порядок, у якому обчислюються аргументи, **не специфікований**, і між ними немає точок послідовності. Отже, `f(i++, i++)` — UB, а `f(g(), h())` може викликати `h` першим. Усі аргументи гарантовано обчислено до входу у функцію.

```c
#include <stdio.h>

int next_id(void) {
    static int id = 0;
    return ++id;
}

void show(int a, int b) {
    printf("%d %d\n", a, b);
}

int main(void) {
    show(next_id(), next_id());
    int a = next_id();
    int b = next_id();
    show(a, b);
    return 0;
}
```

```text
▶ 1 2
▶ 3 4
```

Перший виклик на clang дав `1 2`, але GCC на x86 часто обчислює аргументи справа наліво і дав би `2 1`. Якщо порядок важливий — окремі інструкції.

## 8. Ідіоми проєктування функцій

- **Код помилки + out-параметр.** Повертати `int` (0 — успіх, інакше код помилки) і результат через вказівник: `int parse_int(const char *s, int *out)`.
- **Буфер і його розмір від викликача.** `int format(char *buf, size_t size, …)` — як `snprintf`.
- **`const` для вхідних вказівників.** `size_t len(const char *s)`.
- **Одна відповідальність і коротке тіло.** Великі функції розбиваються на `static` помічники.
- **Перевірка вхідних даних** на межі модуля; `assert` для внутрішніх інваріантів.

```c
#include <stdio.h>
#include <stdlib.h>
#include <errno.h>
#include <limits.h>

int parse_int(const char *s, int *out) {
    char *end;
    errno = 0;
    long v = strtol(s, &end, 10);
    if (end == s || *end != '\0') return 1;
    if (errno == ERANGE || v < INT_MIN || v > INT_MAX) return 2;
    *out = (int)v;
    return 0;
}

int main(void) {
    const char *inputs[] = {"42", "-7", "12abc", "", "99999999999"};
    for (int i = 0; i < 5; i++) {
        int v = 0;
        int err = parse_int(inputs[i], &v);
        printf("\"%s\" -> err=%d v=%d\n", inputs[i], err, v);
    }
    return 0;
}
```

```text
▶ "42" -> err=0 v=42
▶ "-7" -> err=0 v=-7
▶ "12abc" -> err=1 v=0
▶ "" -> err=1 v=0
▶ "99999999999" -> err=2 v=0
```

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Контракт** | прототип — договір: які аргументи, що повертається; компілятор перевіряє дотримання договору в кожному виклику |
| **Копіювання в нові змінні** | виклик = створити нові змінні-параметри і присвоїти їм аргументи; ніякої «передачі за посиланням» немає |
| **Стопка тарілок (стек)** | кожен виклик кладе кадр зверху, `return` знімає верхній; рекурсія — стопка однакових тарілок з різними числами |
| **Регістри і `call`** | на ARM64 перші вісім цілих аргументів ідуть у регістри `x0`–`x7`, дробові — у `d0`–`d7`, результат — у `x0`/`d0`; `bl` зберігає адресу повернення |

**Ключовий приклад:** `swap`, що не працює, і `swap`, що працює.

```c
#include <stdio.h>

void swap_values(int a, int b) {
    int t = a;
    a = b;
    b = t;
}

void swap_ptrs(int *a, int *b) {
    int t = *a;
    *a = *b;
    *b = t;
}

int main(void) {
    int x = 1, y = 2;
    swap_values(x, y);
    printf("%d %d\n", x, y);
    swap_ptrs(&x, &y);
    printf("%d %d\n", x, y);
    return 0;
}
```

```text
▶ 1 2
▶ 2 1
```

1. **Контракт.** `swap_values(int, int)` обіцяє лише прочитати два числа — з сигнатури видно, що змінити `x` і `y` вона не може. `swap_ptrs(int *, int *)` отримує доступ до об'єктів викликача.
2. **Копіювання.** `swap_values` міняє місцями свої копії `a` і `b`, які зникають при поверненні. `swap_ptrs` теж отримує копії — але копії адрес, і `*a`, `*b` позначають саме `x` і `y`.
3. **Стек.** Кадр `swap_values` містить 1 і 2; кадр `main` з `x`, `y` недоторканий. Кадр `swap_ptrs` містить дві адреси в кадрі `main`, і запис іде туди.
4. **Регістри.** У перший виклик в `w0`, `w1` потрапили значення 1 і 2 — функція переставила регістри і повернулась, нічого не записавши в пам'ять. У другий — у `x0`, `x1` адреси, і функція виконує `ldr`/`str` за ними.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Виклик без попереднього оголошення | помилка в C99+ (clang), неявний `int` у C89 | прототип вище або в заголовку |
| `int f()` замість `int f(void)` | аргументи не перевіряються (до C23) | `(void)` |
| Очікувати, що зміна параметра змінить аргумент | нічого не змінюється | передати вказівник |
| `sizeof arr` у функції | розмір вказівника | передавати довжину параметром |
| Повертати адресу локальної змінної | висячий вказівник, UB | значення, буфер викликача, `malloc` |
| Не всі шляхи мають `return` | UB при використанні результату | `-Wreturn-type`, `return` у кожній гілці |
| Рекурсія без базового випадку або дуже глибока | переповнення стека | базовий випадок; ітерація з явним стеком |
| `va_arg(ap, float)` / `char` | UB через просування | `double` / `int` |
| Залежність від порядку аргументів | різні результати на різних компіляторах | окремі інструкції |
| Голий `inline` у C | помилка компонування на `-O0` | `static inline` |

## Шпаргалка

```c
int max(int a, int b);
static int helper(void);
static inline int sq(int x) { return x * x; }
int parse(const char *s, int *out);
void fill(int *a, size_t n);
_Noreturn void die(const char *msg);
int sum(int count, ...);
```

- Оголошень — скільки завгодно, визначення — одне.
- Усе передається за значенням; щоб змінити дані викликача — вказівник.
- Масив у параметрі = вказівник; довжину передавати окремо.
- Структури копіюються; великі — через `const T *`.
- Кадр стека живе до `return`; не повертати адреси локальних.
- `...`: `va_start`, `va_arg(ap, T)`, `va_end`; `float` → `double`, `char` → `int`.
- Порядок обчислення аргументів не визначений.

---

## Задачі для закріплення

### Рівень 1. Оголошення і виклики

**1.** Що виведе програма?

```c
#include <stdio.h>

int f(int x);

int main(void) {
    printf("%d\n", f(f(2)));
    return 0;
}

int f(int x) {
    return x * x + 1;
}
```

**2.** Що скаже компілятор?

```c
int area(int w, int h) {
    return w * h;
}

int main(void) {
    return area(2, 3, 4);
}
```

**3.** Що скаже компілятор?

```c
int f(int x);

double f(double x) {
    return x;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>

double avg(int a, int b) {
    return (a + b) / 2;
}

double avg2(int a, int b) {
    return (a + b) / 2.0;
}

int main(void) {
    printf("%.1f %.1f\n", avg(3, 4), avg2(3, 4));
    return 0;
}
```

**5.** Що виведе програма?

```c
#include <stdio.h>

int trunc_int(int x) {
    return x;
}

int main(void) {
    printf("%d %d\n", trunc_int(9.99), trunc_int(-9.99));
    return 0;
}
```

**6.** Що скаже компілятор у режимі C17?

```c
#include <stdio.h>

int main(void) {
    printf("%d\n", triple(3));
    return 0;
}

int triple(int x) {
    return 3 * x;
}
```

**7.** Чим оголошення функції відрізняється від визначення? Скільки разів кожне може зустрічатися в програмі?

**8.** Що виведе програма, зібрана з `-std=c17`? Чому це небезпечно?

```c
#include <stdio.h>

int get();

int main(void) {
    printf("%d\n", get(100));
    return 0;
}

int get() {
    return 7;
}
```

### Рівень 2. Передача за значенням і вказівники

**9.** Що виведе програма?

```c
#include <stdio.h>

void inc(int x) {
    x++;
}

void inc_ptr(int *x) {
    (*x)++;
}

int main(void) {
    int a = 5;
    inc(a);
    inc_ptr(&a);
    inc_ptr(&a);
    printf("%d\n", a);
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>

void bad_inc(int *x) {
    *x++;
}

int main(void) {
    int a = 5;
    bad_inc(&a);
    printf("%d\n", a);
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>

void redirect(int *p) {
    static int other = 99;
    p = &other;
    *p = 100;
}

int main(void) {
    int a = 1;
    int *ptr = &a;
    redirect(ptr);
    printf("%d %d\n", a, *ptr);
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>

void redirect(int **pp) {
    static int other = 99;
    *pp = &other;
}

int main(void) {
    int a = 1;
    int *ptr = &a;
    redirect(&ptr);
    printf("%d %d\n", a, *ptr);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

void fill(int a[], int n, int v) {
    for (int i = 0; i < n; i++) a[i] = v + i;
}

int main(void) {
    int arr[5] = {0};
    fill(arr + 1, 3, 10);
    for (int i = 0; i < 5; i++) printf("%d ", arr[i]);
    printf("\n");
    return 0;
}
```

**14.** Що виведе програма?

```c
#include <stdio.h>

struct S {
    int v[3];
};

void change(struct S s) {
    s.v[0] = 100;
}

void change_arr(int v[3]) {
    v[0] = 100;
}

int main(void) {
    struct S s = {{1, 2, 3}};
    int a[3] = {1, 2, 3};
    change(s);
    change_arr(a);
    printf("%d %d\n", s.v[0], a[0]);
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>

void stats(const int *a, int n, int *min, int *max, double *avg) {
    *min = *max = a[0];
    long sum = 0;
    for (int i = 0; i < n; i++) {
        if (a[i] < *min) *min = a[i];
        if (a[i] > *max) *max = a[i];
        sum += a[i];
    }
    *avg = (double)sum / n;
}

int main(void) {
    int a[] = {4, -2, 9, 3};
    int lo, hi;
    double av;
    stats(a, 4, &lo, &hi, &av);
    printf("%d %d %.2f\n", lo, hi, av);
    return 0;
}
```

**16.** Що скаже компілятор?

```c
void clear(const int *a, int n) {
    for (int i = 0; i < n; i++) a[i] = 0;
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>

int sum_arr(int a[100]) {
    return (int)(sizeof(a) / sizeof(a[0]));
}

int main(void) {
    int a[100];
    printf("%d %zu\n", sum_arr(a), sizeof a / sizeof a[0]);
    return 0;
}
```

### Рівень 3. Результат і час життя

**18.** Що скаже компілятор?

```c
int abs_val(int x) {
    if (x < 0) return -x;
    else if (x > 0) return x;
}
```

**19.** Що скаже компілятор?

```c
char *make_greeting(void) {
    char buf[32] = "hello";
    return buf;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

const char *weekday(int d) {
    static const char *names[] = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"};
    return d >= 0 && d < 7 ? names[d] : "?";
}

int main(void) {
    printf("%s %s %s\n", weekday(0), weekday(6), weekday(9));
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

char *to_str(int n) {
    static char buf[16];
    sprintf(buf, "<%d>", n);
    return buf;
}

int main(void) {
    char *a = to_str(1);
    char *b = to_str(2);
    printf("%s %s %d\n", a, b, a == b);
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>

void log_if(int cond, const char *msg) {
    if (!cond) return;
    printf("%s\n", msg);
}

int main(void) {
    log_if(0, "hidden");
    log_if(1, "shown");
    return 0;
}
```

**23.** Що виведе програма?

```c
#include <stdio.h>

struct Pair {
    int q, r;
};

struct Pair divide(int a, int b) {
    struct Pair p = {a / b, a % b};
    return p;
}

int main(void) {
    struct Pair p = divide(29, 4);
    printf("%d %d %d\n", p.q, p.r, divide(7, 7).q);
    return 0;
}
```

### Рівень 4. Рекурсія і стек

**24.** Що виведе програма?

```c
#include <stdio.h>

void f(int n) {
    if (n == 0) return;
    printf("%d ", n);
    f(n - 1);
    printf("%d ", n);
}

int main(void) {
    f(3);
    printf("\n");
    return 0;
}
```

**25.** Що виведе програма?

```c
#include <stdio.h>

int fib(int n) {
    return n < 2 ? n : fib(n - 1) + fib(n - 2);
}

int calls = 0;

int fib_count(int n) {
    calls++;
    return n < 2 ? n : fib_count(n - 1) + fib_count(n - 2);
}

int main(void) {
    printf("%d %d ", fib(10), fib_count(20));
    printf("%d\n", calls);
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>

int sum_digits(int n) {
    return n < 10 ? n : n % 10 + sum_digits(n / 10);
}

int count_down(int n) {
    return n <= 0 ? 0 : 1 + count_down(n - 2);
}

int main(void) {
    printf("%d %d %d\n", sum_digits(98765), count_down(7), count_down(8));
    return 0;
}
```

**27.** Що виведе програма?

```c
#include <stdio.h>

void binary(unsigned n) {
    if (n > 1) binary(n / 2);
    printf("%u", n % 2);
}

int main(void) {
    binary(13);
    printf(" ");
    binary(0);
    printf(" ");
    binary(64);
    printf("\n");
    return 0;
}
```

**28.** Що виведе програма?

```c
#include <stdio.h>

void print_reverse(const char *s) {
    if (*s == '\0') return;
    print_reverse(s + 1);
    putchar(*s);
}

int main(void) {
    print_reverse("stack");
    putchar('\n');
    return 0;
}
```

**29.** Що станеться з програмою?

```c
#include <stdio.h>

int forever(int n) {
    volatile int pad[256];
    pad[0] = n;
    return forever(n + 1) + pad[0];
}

int main(void) {
    printf("%d\n", forever(0));
    return 0;
}
```

**30.** Що виведе програма?

```c
#include <stdio.h>

int ack(int m, int n) {
    if (m == 0) return n + 1;
    if (n == 0) return ack(m - 1, 1);
    return ack(m - 1, ack(m, n - 1));
}

int main(void) {
    printf("%d %d %d\n", ack(1, 2), ack(2, 3), ack(3, 3));
    return 0;
}
```

**31.** Що таке кадр стека і що в ньому зберігається? Чому після повернення з функції її локальні змінні недоступні?

### Рівень 5. Змінна кількість аргументів і атрибути

**32.** Що виведе програма?

```c
#include <stdio.h>
#include <stdarg.h>

int max_of(int n, ...) {
    va_list ap;
    va_start(ap, n);
    int m = va_arg(ap, int);
    for (int i = 1; i < n; i++) {
        int v = va_arg(ap, int);
        if (v > m) m = v;
    }
    va_end(ap);
    return m;
}

int main(void) {
    printf("%d %d\n", max_of(4, 3, 17, -2, 9), max_of(1, -5));
    return 0;
}
```

**33.** Що виведе програма?

```c
#include <stdio.h>
#include <stdarg.h>

int count_until_zero(int first, ...) {
    if (first == 0) return 0;
    va_list ap;
    va_start(ap, first);
    int n = 1;
    while (va_arg(ap, int) != 0) n++;
    va_end(ap);
    return n;
}

int main(void) {
    printf("%d %d\n", count_until_zero(5, 6, 7, 0), count_until_zero(0));
    return 0;
}
```

**34.** Що виведе програма?

```c
#include <stdio.h>
#include <stdarg.h>

void show_chars(int n, ...) {
    va_list ap;
    va_start(ap, n);
    for (int i = 0; i < n; i++) putchar(va_arg(ap, int));
    va_end(ap);
    putchar('\n');
}

int main(void) {
    char a = 'h', b = 'i';
    show_chars(3, a, b, '!');
    return 0;
}
```

**35.** Що скаже компілятор?

```c
#include <stdio.h>
#include <stdarg.h>

float first(int n, ...) {
    va_list ap;
    va_start(ap, n);
    float f = va_arg(ap, float);
    va_end(ap);
    return f;
}

int main(void) {
    printf("%f\n", first(1, 1.5f));
    return 0;
}
```

**36.** Що виведе програма?

```c
#include <stdio.h>
#include <stdarg.h>

int my_snprintf(char *buf, size_t n, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    int r = vsnprintf(buf, n, fmt, ap);
    va_end(ap);
    return r;
}

int main(void) {
    char buf[8];
    int need = my_snprintf(buf, sizeof buf, "%s-%d", "item", 12345);
    printf("%d [%s]\n", need, buf);
    return 0;
}
```

**37.** Що виведе програма і з яким кодом вона завершиться?

```c
#include <stdio.h>
#include <stdlib.h>

_Noreturn void fail(int code) {
    printf("failing with %d\n", code);
    exit(code);
}

int checked(int x) {
    if (x < 0) fail(3);
    return x * 2;
}

int main(void) {
    printf("%d\n", checked(4));
    printf("%d\n", checked(-4));
    return 0;
}
```

**38.** Що станеться при збірці з `-O0`?

Файл `main.c`:

```c
#include <stdio.h>

inline int cube(int x) {
    return x * x * x;
}

int main(void) {
    printf("%d\n", cube(3));
    return 0;
}
```

```sh
clang -std=c17 -O0 main.c -o app
```

**39.** Що виведе програма?

```c
#include <stdio.h>

static int helper(int x) {
    return x + 1;
}

static inline int twice(int x) {
    return 2 * x;
}

int main(void) {
    printf("%d\n", twice(helper(4)));
    return 0;
}
```

### Рівень 6. Порядок, ідіоми, розуміння

**40.** Що виведе програма?

```c
#include <stdio.h>

int calls(int n) {
    static int count = 0;
    count++;
    if (n > 0) calls(n - 1);
    return count;
}

int main(void) {
    printf("%d ", calls(3));
    printf("%d\n", calls(0));
    return 0;
}
```

**41.** Що виведе програма і чи гарантований результат?

```c
#include <stdio.h>

int counter = 0;

int tick(void) {
    return ++counter;
}

int diff(int a, int b) {
    return a - b;
}

int main(void) {
    printf("%d\n", diff(tick(), tick()));
    return 0;
}
```

**42.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <errno.h>

int parse(const char *s, long *out) {
    char *end;
    errno = 0;
    long v = strtol(s, &end, 10);
    if (end == s) return -1;
    if (*end != '\0') return -2;
    if (errno == ERANGE) return -3;
    *out = v;
    return 0;
}

int main(void) {
    long v = 0;
    printf("%d %d %d %d", parse("123", &v), parse("x1", &v), parse("12x", &v), parse("99999999999999999999", &v));
    printf(" %ld\n", v);
    return 0;
}
```

**43.** Чому в C всі аргументи передаються за значенням, і як тоді функція `scanf` записує прочитані значення у змінні?

**44.** Назвіть чотири способи повернути з функції рядок і їхні недоліки.

**45.** Що таке хвостова рекурсія? Чи гарантує C її оптимізацію?

### Рівень 7. Напишіть самі

**46.** Напишіть функцію `void minmax(const int *a, size_t n, int *min, int *max)` (для `n > 0`).

**47.** Напишіть рекурсивну функцію `int binsearch(const int *a, int lo, int hi, int key)`, що шукає `key` у відсортованому масиві в напіввідкритому інтервалі `[lo, hi)` і повертає індекс або −1.

**48.** Напишіть функцію `double mean(int n, ...)`, що повертає середнє `n` аргументів типу `double` (0 для `n == 0`).

**49.** Напишіть функцію `int hanoi(int n, char from, char to, char via, char *log)`, що розв'язує ханойські вежі, дописує кожен хід у рядок `log` у вигляді `"AC "` і повертає кількість ходів.

**50.** Напишіть функцію `int safe_div(int a, int b, int *q)`, що повертає 0 і записує частку при успіху, 1 при діленні на нуль, 2 при переповненні (`INT_MIN / -1`).

### Відповіді

1. `26`
2. Помилка компіляції в рядку 6: `too many arguments to function call, expected 2, have 3`
3. Помилка компіляції в рядку 3: `conflicting types for 'f'`
4. `3.0 3.5`
5. Попередження в рядку 8: `implicit conversion from 'double' to 'int' changes value from -9.99 to -9 [-Wliteral-conversion]`; попередження в рядку 8: `implicit conversion from 'double' to 'int' changes value from 9.99 to 9 [-Wliteral-conversion]`; вивід `9 -9`
6. Помилка компіляції в рядку 4: `call to undeclared function 'triple'; ISO C99 and later do not support implicit function declarations [-Wimplicit-function-declaration]`. Неявні оголошення функцій прибрано з C99. Clang вважає це помилкою; GCC в режимі C17 видає попередження і припускає, що функція повертає `int`.
7. Оголошення (прототип) повідомляє ім'я, типи параметрів і результату, закінчується `;`. Визначення містить тіло і породжує код. Оголошень однієї функції може бути скільки завгодно (сумісних між собою), визначення зовнішньої функції — рівно одне на всю програму (інакше `duplicate symbol` при компонуванні).
8. Попередження в рядку 3: `a function declaration without a prototype is deprecated in all versions of C [-Wstrict-prototypes]`; попередження в рядку 6: `passing arguments to 'get' without a prototype is deprecated in all versions of C and is not supported in C23 [-Wdeprecated-non-prototype]`; попередження в рядку 10: `a function declaration without a prototype is deprecated in all versions of C [-Wstrict-prototypes]`; вивід `7`. Порожні дужки до C23 вимикають перевірку аргументів: зайвий аргумент 100 мовчки ігнорується. Якби параметри не збігались за типами, це було б UB без жодної помилки.
9. Попередження в рядку 3: `parameter 'x' set but not used [-Wunused-but-set-parameter]`; вивід `7`
10. Попередження в рядку 4: `expression result unused [-Wunused-value]`; вивід `5`. `*x++` — це `*(x++)`: зсунуто локальну копію вказівника, а значення лише прочитано і відкинуто, про що й попереджає компілятор. Правильно — `(*x)++`.
11. `1 1`. Функція змінила свою копію вказівника, а не `ptr` у `main`. Щоб змінити сам вказівник, потрібен `int **`.
12. `1 99`
13. `0 10 11 12 0 `
14. `1 100`. Структура копіюється разом з масивом усередині; голий масив передається як вказівник.
15. `-2 9 3.50`
16. Помилка компіляції в рядку 2: `read-only variable is not assignable`
17. Попередження в рядку 4: `sizeof on array function parameter will return size of 'int *' instead of 'int[100]' [-Wsizeof-array-argument]`; попередження в рядку 4: `'sizeof (a)' will return the size of the pointer, not the array itself [-Wsizeof-pointer-div]`; вивід `2 100`
18. Попередження в рядку 4: `non-void function does not return a value in all control paths [-Wreturn-type]`
19. Попередження в рядку 3: `address of stack memory associated with local variable 'buf' returned [-Wreturn-stack-address]`
20. `Mon Sun ?`. Рядкові літерали і `static`-масив мають статичний час життя, тож повертати вказівники на них безпечно.
21. `<2> <2> 1`. Обидва виклики повертають той самий статичний буфер, тож другий виклик перезаписав результат першого.
22. `shown`
23. `7 1 1`
24. `3 2 1 1 2 3 `
25. `55 6765 21891`. Наївна рекурсія Фібоначчі робить експоненційну кількість викликів: 21891 для n = 20.
26. `35 4 4`
27. `1101 0 1000000`
28. `kcats`. Друк стоїть після рекурсивного виклику, тому символи виводяться при «розкручуванні» стека — у зворотному порядку.
29. Попередження в рядку 3: `all paths through this function will call itself [-Winfinite-recursion]`; програма падає з сигналом SIGSEGV. Рекурсія без базового випадку вичерпала стек, і програма впала. Компілятор попередив, що функція викликає себе на всіх шляхах.
30. `4 9 61`
31. Кадр стека (stack frame) — ділянка стека, яку функція отримує при виклику: параметри (частина може бути в регістрах), локальні змінні, адреса повернення, збережені регістри. При `return` вказівник стека повертається назад, і кадр вважається звільненим; наступний виклик перезапише цю пам'ять. Тому звертатися до локальних змінних після повернення — UB.
32. `17 -5`
33. `3 0`. Сторожове значення (тут 0) — один зі способів повідомити функції, де закінчуються аргументи.
34. `hi!`. `char` при передачі в `...` просувається до `int`, тому читати треба `va_arg(ap, int)`.
35. Попередження в рядку 7: `second argument to 'va_arg' is of promotable type 'float'; this va_arg has undefined behavior because arguments will be promoted to 'double' [-Wvarargs]`; вивід `0.000000`. `float` у `...` просувається до `double`; `va_arg(ap, float)` — UB, і clang попереджає, що програма може впасти.
36. `10 [item-12]`. `vsnprintf` записує не більше `n − 1` символів плюс `'\0'`, а повертає довжину, яку мав би повний результат (10) — так дізнаються, чи вистачило буфера.
37. Вивід:

   ```text
   8
   failing with 3
   ```
   Код виходу 3
38. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_cube", referenced from:
         _main in main.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   У C `inline`-визначення без `extern`-оголошення не створює зовнішнього символу; без вбудовування виклик лишається, а визначення для компонувальника немає. Виправлення — `static inline`.
39. `10`
40. `4 5`. `static`-змінна одна на всі виклики й усі рівні рекурсії: перший виклик дав 4 виклики, другий додав ще один.
41. `-1`. Не гарантований: порядок обчислення аргументів не специфікований. Clang обчислив зліва направо (1 − 2), інший компілятор міг би дати 1.
42. `0 -1 -2 -3 123`
43. Так спроєктовано мову: параметр — нова локальна змінна, ініціалізована копією аргументу. Щоб функція могла змінити об'єкт викликача, їй передають його адресу (`&x`); копія адреси вказує на той самий об'єкт, і `scanf` записує через неї (`*p = значення`). Тому `scanf("%d", &x)`, а не `scanf("%d", x)`.
44. 1) Повернути вказівник на рядковий літерал або `static const` дані — лише для незмінних заздалегідь відомих рядків. 2) `static char buf[]` усередині функції — перезаписується наступним викликом, не потокобезпечне. 3) Записати в буфер викликача з розміром (`char *buf, size_t n`) — викликач має вгадати розмір; найбезпечніший підхід, як `snprintf`. 4) Виділити `malloc` і повернути — викликач мусить не забути `free`. Повертати адресу локального масиву не можна — висячий вказівник.
45. Рекурсивний виклик є останньою дією функції, і його результат повертається без змін (`return gcd(b, a % b);`). Такий виклик можна замінити переходом на початок функції без нового кадру стека. Стандарт C цього не вимагає; GCC і clang з `-O2` зазвичай роблять, але на `-O0` — ні, тож глибока хвостова рекурсія може переповнити стек у debug-збірці.
46. Один з розв'язків:

   ```c
   #include <stddef.h>
   
   void minmax(const int *a, size_t n, int *min, int *max) {
       *min = *max = a[0];
       for (size_t i = 1; i < n; i++) {
           if (a[i] < *min) *min = a[i];
           if (a[i] > *max) *max = a[i];
       }
   }
   ```

47. Один з розв'язків:

   ```c
   int binsearch(const int *a, int lo, int hi, int key) {
       if (lo >= hi) return -1;
       int mid = lo + (hi - lo) / 2;
       if (a[mid] == key) return mid;
       if (a[mid] < key) return binsearch(a, mid + 1, hi, key);
       return binsearch(a, lo, mid, key);
   }
   ```

48. Один з розв'язків:

   ```c
   #include <stdarg.h>
   
   double mean(int n, ...) {
       if (n == 0) return 0;
       va_list ap;
       va_start(ap, n);
       double s = 0;
       for (int i = 0; i < n; i++) s += va_arg(ap, double);
       va_end(ap);
       return s / n;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <string.h>
   
   int hanoi(int n, char from, char to, char via, char *log) {
       if (n == 0) return 0;
       int moves = hanoi(n - 1, from, via, to, log);
       size_t len = strlen(log);
       log[len] = from;
       log[len + 1] = to;
       log[len + 2] = ' ';
       log[len + 3] = '\0';
       moves++;
       return moves + hanoi(n - 1, via, to, from, log);
   }
   ```

50. Один з розв'язків:

   ```c
   #include <limits.h>
   
   int safe_div(int a, int b, int *q) {
       if (b == 0) return 1;
       if (a == INT_MIN && b == -1) return 2;
       *q = a / b;
       return 0;
   }
   ```

