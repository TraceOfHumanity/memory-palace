# C: вказівники на функції і читання складних оголошень

Функція в C — теж об'єкт у пам'яті з адресою, і цю адресу можна зберегти в змінній, передати в іншу функцію, покласти в масив чи структуру. Так у C роблять те, що в інших мовах дають лямбди, інтерфейси і віртуальні методи: колбеки (`qsort`, `atexit`, обробники подій), таблиці диспетчеризації, плагіни, «об'єкти» з методами. Друга половина нотатки — як читати будь-яке оголошення C, навіть `void (*signal(int, void (*)(int)))(int)`: правило «зсередини назовні» і роль `typedef`.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [07-pointers.md](07-pointers.md), [06-functions.md](06-functions.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [08-arrays.md](08-arrays.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Тип функції і вказівник на функцію

У функції `int add(int a, int b)` тип — «функція, що приймає два `int` і повертає `int`», записується `int (int, int)`. Вказівник на таку функцію:

```c
int (*op)(int, int);
```

Дужки навколо `*op` обов'язкові: без них `int *op(int, int);` оголошує **функцію** `op`, що повертає `int *`.

```c
#include <stdio.h>

int add(int a, int b) { return a + b; }
int sub(int a, int b) { return a - b; }

int main(void) {
    int (*op)(int, int) = add;
    printf("%d ", op(10, 3));
    op = &sub;
    printf("%d ", (*op)(10, 3));
    printf("%d\n", op == sub);
    return 0;
}
```

```text
▶ 13 7 1
```

- Ім'я функції у виразі перетворюється на вказівник на неї (як ім'я масиву), тому `add` і `&add` — те саме.
- Викликати можна і `op(…)`, і `(*op)(…)` — обидва записи рівноцінні.
- Вказівники на функції можна порівнювати (`==`, `!=`) і присвоювати `NULL`.
- Арифметики над вказівниками на функції немає.

Типи мають збігатися: clang 21 вважає присвоєння функції з іншою сигнатурою помилкою (GCC 14 — теж; старіші компілятори лише попереджали), а виклик через невідповідний тип — UB.

```c
#include <stdio.h>

double half(double x) { return x / 2; }

int main(void) {
    int (*f)(int) = half;
    printf("%d\n", f != NULL);
    return 0;
}
```

```text
✗ рядок 6: incompatible function pointer types initializing 'int (*)(int)' with an expression of type 'double (double)' [-Wincompatible-function-pointer-types]
```

## 2. `typedef` для читабельності

Тип вказівника на функцію громіздкий. `typedef` дає йому ім'я:

```c
#include <stdio.h>

typedef int (*BinOp)(int, int);
typedef int Predicate(int);

int mul(int a, int b) { return a * b; }
int is_even(int x) { return x % 2 == 0; }

int fold(const int *a, int n, int init, BinOp f) {
    int acc = init;
    for (int i = 0; i < n; i++) acc = f(acc, a[i]);
    return acc;
}

int count_if(const int *a, int n, Predicate *pred) {
    int c = 0;
    for (int i = 0; i < n; i++) c += pred(a[i]) != 0;
    return c;
}

int main(void) {
    int a[] = {1, 2, 3, 4, 5};
    printf("%d %d\n", fold(a, 5, 1, mul), count_if(a, 5, is_even));
    return 0;
}
```

```text
▶ 120 2
```

Два стилі: `typedef int (*BinOp)(int, int);` — ім'я для **вказівника**; `typedef int Predicate(int);` — ім'я для **типу функції**, тоді вказівник пишуть явно `Predicate *`. Другий стиль показує, що параметр — вказівник, і його можна використати для оголошення функцій: `Predicate is_odd;`.

## 3. Колбеки

**Колбек** (callback) — функція, яку передають іншій функції, щоб та її викликала. Найвідоміший приклад — `qsort` зі стандартної бібліотеки:

```c
void qsort(void *base, size_t n, size_t size, int (*cmp)(const void *, const void *));
```

`qsort` не знає типу елементів: вона працює з байтами і просить у вас функцію порівняння, яка отримує вказівники на два елементи і повертає від'ємне, 0 або додатне.

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    const char *name;
    int age;
} Person;

int by_age(const void *a, const void *b) {
    const Person *x = a, *y = b;
    return (x->age > y->age) - (x->age < y->age);
}

int by_name(const void *a, const void *b) {
    const Person *x = a, *y = b;
    return strcmp(x->name, y->name);
}

int desc_int(const void *a, const void *b) {
    int x = *(const int *)a, y = *(const int *)b;
    return (y > x) - (y < x);
}

void print(const Person *p, int n) {
    for (int i = 0; i < n; i++) printf("%s:%d ", p[i].name, p[i].age);
    printf("\n");
}

int main(void) {
    Person ps[] = {{"Oksana", 19}, {"Bohdan", 34}, {"Iryna", 27}};
    qsort(ps, 3, sizeof ps[0], by_age);
    print(ps, 3);
    qsort(ps, 3, sizeof ps[0], by_name);
    print(ps, 3);
    int nums[] = {5, -2, 9, 0};
    qsort(nums, 4, sizeof nums[0], desc_int);
    for (int i = 0; i < 4; i++) printf("%d ", nums[i]);
    printf("\n");
    int key = 9;
    int *found = bsearch(&key, nums, 4, sizeof nums[0], desc_int);
    printf("%td\n", found ? found - nums : -1);
    return 0;
}
```

```text
▶ Oksana:19 Iryna:27 Bohdan:34 
▶ Bohdan:34 Iryna:27 Oksana:19 
▶ 9 5 0 -2 
▶ 0
```

- Компаратор отримує `const void *`, і першим ділом перетворює їх на вказівники на справжній тип елемента.
- `return a - b` для `int` — пастка: переповнення при великих значеннях різних знаків. Ідіома `(a > b) - (a < b)` безпечна.
- `bsearch` шукає в масиві, відсортованому **тим самим** компаратором.

### 3.1. Контекст для колбека: `void *user_data`

У C немає замикань: колбек не може «захопити» локальні змінні. Стандартний прийом — передати разом із колбеком нетипізований вказівник на дані, який бібліотека просто передає назад:

```c
#include <stdio.h>

typedef void (*Visitor)(int value, void *ctx);

void for_each(const int *a, int n, Visitor visit, void *ctx) {
    for (int i = 0; i < n; i++) visit(a[i], ctx);
}

typedef struct {
    int sum;
    int max;
} Stats;

void collect(int v, void *ctx) {
    Stats *s = ctx;
    s->sum += v;
    if (v > s->max) s->max = v;
}

void count_above(int v, void *ctx) {
    int *limit_and_count = ctx;
    if (v > limit_and_count[0]) limit_and_count[1]++;
}

int main(void) {
    int a[] = {4, 9, 1, 7};
    Stats st = {0, a[0]};
    for_each(a, 4, collect, &st);
    int lc[2] = {5, 0};
    for_each(a, 4, count_above, lc);
    printf("%d %d %d\n", st.sum, st.max, lc[1]);
    return 0;
}
```

```text
▶ 21 9 2
```

Так влаштовані `pthread_create(…, void *(*start)(void *), void *arg)`, обробники в GUI-бібліотеках, `qsort_r`.

## 4. Масиви вказівників на функції: таблиці диспетчеризації

Замість довгого `switch` за кодом операції можна покласти функції в масив і викликати за індексом:

```c
#include <stdio.h>

typedef double (*Op)(double, double);

double op_add(double a, double b) { return a + b; }
double op_sub(double a, double b) { return a - b; }
double op_mul(double a, double b) { return a * b; }
double op_div(double a, double b) { return a / b; }

int main(void) {
    Op table[] = {op_add, op_sub, op_mul, op_div};
    const char symbols[] = "+-*/";
    for (int i = 0; i < 4; i++) printf("8 %c 2 = %g\n", symbols[i], table[i](8, 2));
    return 0;
}
```

```text
▶ 8 + 2 = 10
▶ 8 - 2 = 6
▶ 8 * 2 = 16
▶ 8 / 2 = 4
```

Частіше таблиця зіставляє рядок або код з обробником:

```c
#include <stdio.h>
#include <string.h>

typedef int (*Handler)(int);

int cmd_double(int x) { return x * 2; }
int cmd_square(int x) { return x * x; }
int cmd_negate(int x) { return -x; }

static const struct {
    const char *name;
    Handler fn;
} COMMANDS[] = {
    {"double", cmd_double},
    {"square", cmd_square},
    {"negate", cmd_negate},
};

int run(const char *name, int x, int *out) {
    for (size_t i = 0; i < sizeof COMMANDS / sizeof COMMANDS[0]; i++) {
        if (strcmp(COMMANDS[i].name, name) == 0) {
            *out = COMMANDS[i].fn(x);
            return 0;
        }
    }
    return -1;
}

int main(void) {
    const char *names[] = {"square", "negate", "triple"};
    for (int i = 0; i < 3; i++) {
        int r;
        if (run(names[i], 7, &r) == 0) printf("%s(7) = %d\n", names[i], r);
        else printf("%s: unknown\n", names[i]);
    }
    return 0;
}
```

```text
▶ square(7) = 49
▶ negate(7) = -7
▶ triple: unknown
```

Нову команду додають одним рядком таблиці, без зміни логіки. Так пишуть інтерпретатори, обробники командного рядка, скінченні автомати.

## 5. Структура з вказівниками на функції: «інтерфейс» у C

Якщо покласти вказівники на функції в структуру, отримаємо аналог інтерфейсу або таблиці віртуальних методів. Так влаштовані драйвери у ядрі Linux (`struct file_operations`), потоки в бібліотеках, «класи» в GTK.

```c
#include <stdio.h>

typedef struct Shape Shape;

typedef struct {
    double (*area)(const Shape *self);
    const char *(*name)(const Shape *self);
} ShapeVTable;

struct Shape {
    const ShapeVTable *vt;
    double a, b;
};

static double rect_area(const Shape *s) { return s->a * s->b; }
static const char *rect_name(const Shape *s) { (void)s; return "rect"; }
static double tri_area(const Shape *s) { return 0.5 * s->a * s->b; }
static const char *tri_name(const Shape *s) { (void)s; return "triangle"; }

static const ShapeVTable RECT_VT = {rect_area, rect_name};
static const ShapeVTable TRI_VT = {tri_area, tri_name};

int main(void) {
    Shape shapes[] = {{&RECT_VT, 3, 4}, {&TRI_VT, 3, 4}, {&RECT_VT, 1, 1}};
    double total = 0;
    for (int i = 0; i < 3; i++) {
        const Shape *s = &shapes[i];
        printf("%s=%.1f ", s->vt->name(s), s->vt->area(s));
        total += s->vt->area(s);
    }
    printf("| %.1f\n", total);
    return 0;
}
```

```text
▶ rect=12.0 triangle=6.0 rect=1.0 | 19.0
```

Кожен «об'єкт» зберігає вказівник на спільну незмінну таблицю функцій свого «класу», а функції отримують сам об'єкт першим параметром (`self`). Код, що обходить фігури, не знає конкретних типів — це поліморфізм.

## 6. Функція, що повертає вказівник на функцію

```c
#include <stdio.h>

typedef int (*IntFn)(int);

int inc(int x) { return x + 1; }
int dbl(int x) { return x * 2; }

IntFn choose(char c) {
    return c == '+' ? inc : dbl;
}

int (*choose_raw(char c))(int) {
    return c == '+' ? inc : dbl;
}

int main(void) {
    printf("%d %d\n", choose('+')(10), choose_raw('*')(10));
    return 0;
}
```

```text
▶ 11 20
```

`choose` і `choose_raw` однакові; другий запис без `typedef` читається так: «`choose_raw` — функція, що приймає `char` і повертає вказівник на функцію, що приймає `int` і повертає `int`». Саме тому для таких випадків майже завжди вводять `typedef`.

## 7. Як читати складні оголошення

Оголошення в C побудоване за принципом **«оголошення повторює використання»**: `int *p` означає «`*p` — це `int`»; `int a[3]` — «`a[i]` — це `int`»; `int (*f)(void)` — «`(*f)()` — це `int`».

**Правило «справа наліво, зсередини назовні»** (спіральне правило):

1. Почніть з імені.
2. Дивіться **праворуч**: `[N]` — «масив з N», `(…)` — «функція, що приймає … і повертає».
3. Коли праворуч закриваюча дужка або кінець — дивіться **ліворуч**: `*` — «вказівник на», `const` — «константний».
4. Вийдіть з дужок і повторіть.
5. Наостанок — базовий тип зліва.

Пріоритет: `[]` і `()` праворуч від імені прив'язуються сильніше за `*` ліворуч.

| Оголошення | Читання |
|---|---|
| `int *a[5]` | `a` — масив з 5 вказівників на `int` |
| `int (*a)[5]` | `a` — вказівник на масив з 5 `int` |
| `int *f(void)` | `f` — функція без параметрів, що повертає вказівник на `int` |
| `int (*f)(void)` | `f` — вказівник на функцію без параметрів, що повертає `int` |
| `int (*f[3])(int)` | `f` — масив з 3 вказівників на функції `int → int` |
| `int (*(*f)(int))[4]` | `f` — вказівник на функцію `int →` вказівник на масив з 4 `int` |
| `char *const *p` | `p` — вказівник на константний вказівник на `char` |
| `void (*signal(int sig, void (*h)(int)))(int)` | `signal` — функція (`int`, вказівник на функцію `int → void`), що повертає вказівник на функцію `int → void` |

Розберемо `signal` з `<signal.h>`:

```text
void (*signal(int sig, void (*h)(int)))(int);
             └─ ім'я
       signal(int sig, void (*h)(int))       — функція, що приймає int і вказівник на обробник
      *signal(...)                           — і повертає вказівник
     (*signal(...))(int)                     — на функцію, що приймає int
void (*signal(...))(int)                     — і повертає void
```

З `typedef` те саме стає очевидним:

```c
#include <stdio.h>
#include <signal.h>

typedef void (*SigHandler)(int);

volatile sig_atomic_t got = 0;

void on_signal(int sig) {
    got = sig;
}

int main(void) {
    SigHandler old = signal(SIGINT, on_signal);
    raise(SIGINT);
    printf("%d %d\n", got == SIGINT, old == SIG_DFL);
    return 0;
}
```

```text
▶ 1 1
```

Утиліта `cdecl` (є в пакетах Linux і на cdecl.org) перекладає оголошення англійською і назад — корисна для перевірки.

## 8. Перевірка типів і приведення

- Неявного перетворення між вказівниками на функції різних типів немає: потрібне явне приведення, а виклик через тип, що не відповідає функції, — UB.
- Вказівник на функцію не можна перетворювати на `void *` за стандартом C (POSIX це дозволяє, бо на цьому побудовано `dlsym`). Для «будь-якої функції» використовують тип на кшталт `void (*)(void)` і приводять назад перед викликом.
- `-Wcast-function-type` попереджає про приведення між несумісними типами функцій.

```c
#include <stdio.h>

typedef void (*AnyFn)(void);

int square(int x) { return x * x; }

int main(void) {
    AnyFn stored = (AnyFn)square;
    int (*back)(int) = (int (*)(int))stored;
    printf("%d\n", back(7));
    return 0;
}
```

```text
▶ 49
```

Зберегти через «універсальний» тип і повернути до справжнього перед викликом — коректно. Викликати `stored()` напряму було б UB.

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Адреса коду** | функція — інструкції в пам'яті; вказівник на функцію — адреса першої інструкції; виклик — «перейти за адресою» (`blr x8` на ARM64 замість `bl label`) |
| **Поведінка як дані** | функцію можна покласти в змінну, масив, структуру — так само як число; програма обирає поведінку під час виконання |
| **Інтерфейс без класів** | таблиця вказівників на функції + `self` першим параметром = віртуальні методи |
| **Оголошення як вираз** | оголошення описує, як ім'я використовується у виразі і що отримаємо в кінці |

**Ключовий приклад:** універсальна функція обробки масиву з колбеком і контекстом.

```c
#include <stdio.h>

typedef int (*Mapper)(int x, void *ctx);

void map_inplace(int *a, int n, Mapper f, void *ctx) {
    for (int i = 0; i < n; i++) a[i] = f(a[i], ctx);
}

int add_k(int x, void *ctx) {
    return x + *(int *)ctx;
}

int clamp_to(int x, void *ctx) {
    const int *lim = ctx;
    return x < lim[0] ? lim[0] : x > lim[1] ? lim[1] : x;
}

int main(void) {
    int a[] = {1, 5, 9, 13};
    int k = 10;
    map_inplace(a, 4, add_k, &k);
    int lim[2] = {12, 20};
    map_inplace(a, 4, clamp_to, lim);
    for (int i = 0; i < 4; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

```text
▶ 12 15 19 20 
```

1. **Адреса коду.** `map_inplace` отримує в `f` адресу `add_k` або `clamp_to` і викликає її непрямим переходом — сама вона не знає, що саме виконає.
2. **Поведінка як дані.** Той самий цикл виконав дві різні операції; поведінку передано як аргумент.
3. **Інтерфейс.** Сигнатура `Mapper` — контракт: «будь-яка функція (int, контекст) → int». Будь-яка функція з такою сигнатурою підходить.
4. **Оголошення.** `typedef int (*Mapper)(int x, void *ctx);` читається: `Mapper` — вказівник на функцію (`int`, `void *`) → `int`. Контекст `void *` замінює замикання: `add_k` бачить `k`, `clamp_to` — межі.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `int *f(int);` замість `int (*f)(int);` | оголошено функцію, а не вказівник | дужки навколо `*f` |
| Присвоєння функції з іншою сигнатурою | попередження; виклик — UB | однакові типи, `typedef` |
| Компаратор `return a - b` | переповнення | `(a > b) - (a < b)` |
| Компаратор не розіменовує `const void *` правильно | порівнюються адреси або сміття | привести до `const T *` |
| `qsort` масиву вказівників з компаратором для елементів | неправильний рівень розіменування | елементи — `T *`, тож параметр — `T *const *` |
| Колбек намагається використати локальну змінну викликача | не має доступу | передавати контекст через `void *` |
| Виклик `NULL`-вказівника на функцію | падіння | перевіряти необов'язкові колбеки |
| Приведення функції до `void *` | не визначено в ISO C | універсальний тип вказівника на функцію |

## Шпаргалка

```c
int (*fp)(int, int) = add;
fp(1, 2);
typedef int (*BinOp)(int, int);
typedef int Pred(int);
void apply(BinOp f);
BinOp table[] = {add, sub};
int cmp(const void *a, const void *b);
qsort(arr, n, sizeof arr[0], cmp);
typedef void (*Callback)(int value, void *ctx);
struct VTable { void (*draw)(const void *self); };
```

- `T (*name)(params)` — вказівник на функцію; без дужок — функція, що повертає `T *`.
- Ім'я функції = її адреса; `f()` і `(*f)()` рівноцінні.
- Колбек + `void *ctx` замінює замикання.
- Таблиці функцій замінюють `switch`; структури з функціями — інтерфейси.
- Читати оголошення: від імені праворуч, потім ліворуч, вийти з дужок; `typedef` спрощує.

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе програма?

```c
#include <stdio.h>

int twice(int x) { return 2 * x; }
int thrice(int x) { return 3 * x; }

int main(void) {
    int (*f)(int) = twice;
    int a = f(5);
    f = thrice;
    printf("%d %d %d\n", a, f(5), (*f)(1));
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

int one(void) { return 1; }

int main(void) {
    int (*p)(void) = one;
    int (*q)(void) = &one;
    printf("%d %d %d\n", p == q, p(), (**p)());
    return 0;
}
```

**3.** Чим відрізняються `int *f(int);` і `int (*f)(int);`?

**4.** Що скаже компілятор?

```c
void hello(void) {}

int main(void) {
    int (*f)(int) = hello;
    return f != 0;
}
```

**5.** Що виведе програма?

```c
#include <stdio.h>

int apply_twice(int (*f)(int), int x) {
    return f(f(x));
}

int sq(int x) { return x * x; }
int neg(int x) { return -x; }

int main(void) {
    printf("%d %d\n", apply_twice(sq, 3), apply_twice(neg, 7));
    return 0;
}
```

**6.** Що виведе програма?

```c
#include <stdio.h>

typedef int (*Fn)(int);

int add1(int x) { return x + 1; }
int mul3(int x) { return x * 3; }

int compose(Fn f, Fn g, int x) {
    return g(f(x));
}

int main(void) {
    printf("%d %d\n", compose(add1, mul3, 4), compose(mul3, add1, 4));
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>

void greet(void) { printf("hi "); }

int main(void) {
    void (*cb)(void) = NULL;
    if (cb) cb();
    cb = greet;
    if (cb) cb();
    printf("%d\n", cb != NULL);
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>

int add(int a, int b) { return a + b; }
int sub(int a, int b) { return a - b; }

int main(void) {
    int (*ops[2])(int, int) = {add, sub};
    int (**pp)(int, int) = ops;
    printf("%d %d %zu\n", (*pp)(5, 2), pp[1](5, 2), sizeof ops);
    return 0;
}
```

### Рівень 2. `qsort`, `bsearch`, компаратори

**9.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int asc(const void *a, const void *b) {
    int x = *(const int *)a, y = *(const int *)b;
    return (x > y) - (x < y);
}

int main(void) {
    int a[] = {42, -7, 15, 0, 15};
    qsort(a, 5, sizeof a[0], asc);
    for (int i = 0; i < 5; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <limits.h>

int bad(const void *a, const void *b) {
    return *(const int *)a - *(const int *)b;
}

int main(void) {
    int a[] = {INT_MAX, -2, INT_MIN + 1, 5};
    qsort(a, 4, sizeof a[0], bad);
    for (int i = 0; i < 4; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int cmp_str(const void *a, const void *b) {
    return strcmp(*(const char *const *)a, *(const char *const *)b);
}

int main(void) {
    const char *w[] = {"kiwi", "apple", "mango", "banana"};
    qsort(w, 4, sizeof w[0], cmp_str);
    for (int i = 0; i < 4; i++) printf("%s ", w[i]);
    printf("\n");
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int wrong(const void *a, const void *b) {
    return strcmp((const char *)a, (const char *)b);
}

int main(void) {
    const char *w[] = {"pear", "fig", "apple"};
    qsort(w, 3, sizeof w[0], wrong);
    printf("%s %s %s\n", w[0], w[1], w[2]);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct {
    int id;
    double score;
} Row;

int by_score_desc(const void *a, const void *b) {
    const Row *x = a, *y = b;
    return (x->score < y->score) - (x->score > y->score);
}

int main(void) {
    Row r[] = {{1, 7.5}, {2, 9.0}, {3, 8.25}};
    qsort(r, 3, sizeof r[0], by_score_desc);
    for (int i = 0; i < 3; i++) printf("%d ", r[i].id);
    printf("\n");
    return 0;
}
```

**14.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int asc(const void *a, const void *b) {
    int x = *(const int *)a, y = *(const int *)b;
    return (x > y) - (x < y);
}

int main(void) {
    int a[] = {2, 3, 5, 7, 11, 13};
    int keys[] = {7, 8, 2};
    for (int i = 0; i < 3; i++) {
        int *p = bsearch(&keys[i], a, 6, sizeof a[0], asc);
        printf("%td ", p ? p - a : -1);
    }
    printf("\n");
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int by_abs(const void *a, const void *b) {
    int x = abs(*(const int *)a), y = abs(*(const int *)b);
    return (x > y) - (x < y);
}

int main(void) {
    int a[] = {-9, 4, -1, 7, -3};
    qsort(a, 5, sizeof a[0], by_abs);
    for (int i = 0; i < 5; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int cmp_char(const void *a, const void *b) {
    return *(const char *)a - *(const char *)b;
}

int main(void) {
    char s[] = "hello";
    qsort(s, 5, 1, cmp_char);
    printf("%s\n", s);
    return 0;
}
```

### Рівень 3. Контекст, таблиці, «інтерфейси»

**17.** Що виведе програма?

```c
#include <stdio.h>

typedef void (*Each)(int, void *);

void each(const int *a, int n, Each f, void *ctx) {
    for (int i = 0; i < n; i++) f(a[i], ctx);
}

void count_neg(int v, void *ctx) {
    if (v < 0) ++*(int *)ctx;
}

void product(int v, void *ctx) {
    *(long *)ctx *= v;
}

int main(void) {
    int a[] = {3, -1, 4, -1, 5};
    int neg = 0;
    long prod = 1;
    each(a, 5, count_neg, &neg);
    each(a, 5, product, &prod);
    printf("%d %ld\n", neg, prod);
    return 0;
}
```

**18.** Що виведе програма?

```c
#include <stdio.h>

int f0(int x) { return x + 1; }
int f1(int x) { return x * 10; }
int f2(int x) { return x - 3; }

int main(void) {
    int (*pipeline[])(int) = {f1, f0, f2, f1};
    int v = 2;
    for (size_t i = 0; i < sizeof pipeline / sizeof pipeline[0]; i++) v = pipeline[i](v);
    printf("%d\n", v);
    return 0;
}
```

**19.** Що виведе програма?

```c
#include <stdio.h>

typedef enum { IDLE, RUNNING, DONE, STATE_COUNT } State;

State on_idle(int ev) { return ev == 1 ? RUNNING : IDLE; }
State on_running(int ev) { return ev == 2 ? DONE : ev == 0 ? IDLE : RUNNING; }
State on_done(int ev) { (void)ev; return DONE; }

int main(void) {
    State (*step[STATE_COUNT])(int) = {on_idle, on_running, on_done};
    const char *names[] = {"IDLE", "RUNNING", "DONE"};
    int events[] = {1, 0, 1, 3, 2, 1};
    State s = IDLE;
    for (int i = 0; i < 6; i++) {
        s = step[s](events[i]);
        printf("%s ", names[s]);
    }
    printf("\n");
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

typedef struct Animal Animal;

struct Animal {
    const char *name;
    const char *(*speak)(const Animal *);
};

const char *cat_speak(const Animal *a) { (void)a; return "meow"; }
const char *dog_speak(const Animal *a) { (void)a; return "woof"; }

int main(void) {
    Animal zoo[] = {{"Murka", cat_speak}, {"Rex", dog_speak}, {"Tom", cat_speak}};
    for (int i = 0; i < 3; i++) printf("%s:%s ", zoo[i].name, zoo[i].speak(&zoo[i]));
    printf("\n");
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

typedef struct Counter Counter;

typedef struct {
    void (*inc)(Counter *);
    int (*get)(const Counter *);
} CounterOps;

struct Counter {
    const CounterOps *ops;
    int value;
    int step;
};

void inc_impl(Counter *c) { c->value += c->step; }
int get_impl(const Counter *c) { return c->value; }

static const CounterOps OPS = {inc_impl, get_impl};

int main(void) {
    Counter a = {&OPS, 0, 1}, b = {&OPS, 100, 5};
    for (int i = 0; i < 3; i++) {
        a.ops->inc(&a);
        b.ops->inc(&b);
    }
    printf("%d %d %zu\n", a.ops->get(&a), b.ops->get(&b), sizeof(Counter));
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

void first(void) { printf("first "); }
void second(void) { printf("second "); }

int main(void) {
    void (*handlers[])(void) = {first, second};
    for (int i = 0; i < 2; i++) atexit(handlers[i]);
    printf("main ");
    return 0;
}
```

**23.** Чому в C колбеки передають разом з параметром `void *ctx`?

**24.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    const char *key;
    int (*handler)(int);
} Route;

int h_inc(int x) { return x + 1; }
int h_zero(int x) { (void)x; return 0; }

int dispatch(const Route *r, int n, char k, int v) {
    for (int i = 0; i < n; i++)
        if (r[i].key[0] == k) return r[i].handler ? r[i].handler(v) : -1;
    return -2;
}

int main(void) {
    Route routes[] = {{"i", h_inc}, {"z", h_zero}, {"n", NULL}};
    printf("%d %d %d %d\n", dispatch(routes, 3, 'i', 9), dispatch(routes, 3, 'z', 9), dispatch(routes, 3, 'n', 9), dispatch(routes, 3, 'q', 9));
    return 0;
}
```

### Рівень 4. Повернення вказівника на функцію

**25.** Що виведе програма?

```c
#include <stdio.h>

typedef int (*Op)(int, int);

int add(int a, int b) { return a + b; }
int mx(int a, int b) { return a > b ? a : b; }

Op pick(int which) {
    return which ? mx : add;
}

int main(void) {
    printf("%d %d\n", pick(0)(4, 9), pick(1)(4, 9));
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

double area_sq(double a) { return a * a; }
double area_circle(double r) { return 3.0 * r * r; }

double (*lookup(const char *name))(double) {
    if (strcmp(name, "square") == 0) return area_sq;
    if (strcmp(name, "circle") == 0) return area_circle;
    return NULL;
}

int main(void) {
    double (*f)(double) = lookup("circle");
    printf("%.1f %d\n", f(2), lookup("hexagon") == NULL);
    return 0;
}
```

**27.** Перепишіть оголошення `int (*make(int))(int, int);` з `typedef` і поясніть словами.

### Рівень 5. Читання оголошень

**28.** Прочитайте: `char **argv`, `char *argv[]`, `const char *const names[]`.

**29.** Прочитайте: `int (*f[4])(double)`.

**30.** Прочитайте: `double *(*g)(int, int *)`.

**31.** Прочитайте: `int (*(*h)(void))[10]`.

**32.** Прочитайте: `void (*(*tbl[2])(int))(char)`.

**33.** Прочитайте оголошення `signal`: `void (*signal(int sig, void (*func)(int)))(int);`.

**34.** Запишіть оголошення: «`p` — вказівник на масив з 3 вказівників на `char`».

**35.** Запишіть оголошення: «`cbs` — масив з 5 вказівників на функції, що приймають `const char *` і нічого не повертають».

**36.** Що скаже компілятор?

```c
int f(int x) { return x; }

int main(void) {
    int (*arr)[3](int) = 0;
    return f(0);
}
```

**37.** Що скаже компілятор?

```c
int (*get(void))[3](void);
```

**38.** Прочитайте: `const int *(*const fp)(const char *)`.

### Рівень 6. Типи, приведення, глибше

**39.** Що виведе програма?

```c
#include <stdio.h>

typedef void (*AnyFn)(void);

double halve(double x) { return x / 2; }

int main(void) {
    AnyFn stash[1] = {(AnyFn)halve};
    double (*real)(double) = (double (*)(double))stash[0];
    printf("%.2f\n", real(5));
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>

typedef int Unary(int);

Unary negate, square;

int negate(int x) { return -x; }
int square(int x) { return x * x; }

int main(void) {
    Unary *fs[] = {negate, square};
    printf("%d %d %zu\n", fs[0](4), fs[1](4), sizeof fs / sizeof fs[0]);
    return 0;
}
```

**41.** Що виведе програма?

```c
#include <stdio.h>

int calls = 0;

int counted(int x) {
    calls++;
    return x;
}

int pick_first(int (*f)(int), int a, int b) {
    return f(a) ? a : f(b);
}

int main(void) {
    printf("%d ", pick_first(counted, 0, 7));
    printf("%d ", pick_first(counted, 3, 7));
    printf("%d\n", calls);
    return 0;
}
```

**42.** Що виведе програма?

```c
#include <stdio.h>

int sum_rec(int (*self)(void *, int), int n) {
    return n == 0 ? 0 : n + self((void *)self, n - 1);
}

int trampoline(void *self, int n) {
    (void)self;
    return n == 0 ? 0 : n + trampoline(NULL, n - 1);
}

int main(void) {
    printf("%d\n", sum_rec(trampoline, 4));
    return 0;
}
```

**43.** Що виведе програма?

```c
#include <stdio.h>
#include <signal.h>

volatile sig_atomic_t hits = 0;

void handler(int sig) {
    (void)sig;
    hits++;
}

int main(void) {
    signal(SIGUSR1, handler);
    raise(SIGUSR1);
    raise(SIGUSR1);
    void (*prev)(int) = signal(SIGUSR1, SIG_IGN);
    raise(SIGUSR1);
    printf("%d %d\n", (int)hits, prev == handler);
    return 0;
}
```

**44.** Як компілятор викликає функцію через вказівник і чому такий виклик може бути повільнішим за прямий?

**45.** Чому вказівник на функцію не можна за стандартом C перетворювати на `void *`?

### Рівень 7. Напишіть самі

**46.** Напишіть функцію `int count_if(const int *a, int n, int (*pred)(int))`.

**47.** Напишіть компаратор `int cmp_len_then_alpha(const void *a, const void *b)` для `qsort` масиву `const char *`: спершу за довжиною, при рівній довжині — за алфавітом.

**48.** Напишіть узагальнену функцію `void *find_first(void *base, size_t n, size_t size, int (*match)(const void *elem, void *ctx), void *ctx)`, що повертає адресу першого елемента, для якого `match` повертає не нуль, або `NULL`.

**49.** Напишіть узагальнений сортувальник вставками `void isort(void *base, size_t n, size_t size, int (*cmp)(const void *, const void *))` з тією самою сигнатурою, що в `qsort` (елементи до 64 байтів).

**50.** Напишіть калькулятор з таблицею диспетчеризації: `int calc(char op, int a, int b, int *out)` повертає 0 і результат для `+ - * /`, −1 для невідомої операції або ділення на нуль. Використайте масив структур `{char op; int (*fn)(int, int);}`.

### Відповіді

1. `10 15 3`
2. `1 1 1`. Ім'я функції у виразі перетворюється на вказівник, тому `*p` знову дає функцію, яка знову перетворюється на вказівник: розіменовувати можна скільки завгодно разів.
3. Перше оголошує функцію `f`, що приймає `int` і повертає `int *`. Друге — змінну `f`, вказівник на функцію, що приймає `int` і повертає `int`. `()` прив'язується до імені сильніше за `*`, тому без дужок `*` належить до типу результату.
4. Помилка компіляції в рядку 4: `incompatible function pointer types initializing 'int (*)(int)' with an expression of type 'void (void)' [-Wincompatible-function-pointer-types]`
5. `81 7`
6. `15 13`
7. `hi 1`
8. `7 3 16`
9. `-7 0 15 15 42 `
10. `2147483647 -2147483647 -2 5 `. Віднімання переповнюється (наприклад, `INT_MAX - (-2)`), знак результату стає хибним, і масив не відсортовано. Це ще й UB. Безпечно — `(x > y) - (x < y)`.
11. `apple banana kiwi mango `
12. `pear fig apple`. Компаратор отримав адреси елементів масиву (вказівників) і порівняв байти самих адрес як рядки. Результат залежить від значень адрес — фактично випадковий порядок.
13. `2 3 1 `
14. `3 -1 0 `
15. `-1 -3 4 7 -9 `
16. `ehllo`. Для `char` віднімання безпечне: обидва значення просуваються до `int`, і різниця не переповнюється.
17. `2 60`
18. `180`
19. `RUNNING IDLE RUNNING RUNNING DONE DONE `. Скінченний автомат як таблиця: обробник поточного стану отримує подію і повертає новий стан.
20. `Murka:meow Rex:woof Tom:meow `
21. `3 115 16`
22. `main second first `
23. У C немає замикань: функція не може «захопити» локальні змінні місця, де її створено. Бібліотечна функція, що викликає колбек, не знає, які дані йому потрібні. Тому викликач передає вказівник на свої дані як `void *`, бібліотека не розглядаючи передає його в колбек, а той приводить його до справжнього типу. Так передаються будь-які дані без зміни сигнатури бібліотеки.
24. `10 0 -1 -2`. Необов'язковий обробник (`NULL`) перевіряють перед викликом — інакше виклик за нульовою адресою.
25. `13 9`
26. `12.0 1`
27. `typedef int (*BinOp)(int, int); BinOp make(int);` — `make` — функція, що приймає `int` і повертає вказівник на функцію, яка приймає два `int` і повертає `int`.
28. `argv` — вказівник на вказівник на `char`; `argv[]` у параметрі — те саме (масив у параметрі — вказівник), поза параметром — масив вказівників на `char`. `names` — масив константних вказівників на константні `char`: ні рядки, ні самі вказівники змінювати не можна.
29. `f` — масив з 4 вказівників на функції, що приймають `double` і повертають `int`.
30. `g` — вказівник на функцію, що приймає `int` і вказівник на `int`, і повертає вказівник на `double`.
31. `h` — вказівник на функцію без параметрів, що повертає вказівник на масив з 10 `int`.
32. `tbl` — масив з 2 вказівників на функції, що приймають `int` і повертають вказівник на функцію, яка приймає `char` і повертає `void`.
33. `signal` — функція, що приймає `int sig` і `func` — вказівник на функцію (`int`) → `void`, і повертає вказівник на функцію (`int`) → `void` (попередній обробник). З `typedef void (*sighandler_t)(int);` це `sighandler_t signal(int sig, sighandler_t func);`.
34. `char *(*p)[3];` — від імені: `(*p)` — вказівник; `[3]` — на масив з 3; `char *` ліворуч — елементи типу «вказівник на `char`».
35. `void (*cbs[5])(const char *);`, або з `typedef void (*Cb)(const char *); Cb cbs[5];`.
36. Помилка компіляції в рядку 4: `'arr' declared as array of functions of type 'int (int)'`. «Масив функцій» неможливий — функції не є об'єктами фіксованого розміру. Можна мати лише масив вказівників на функції: `int (*arr[3])(int)`.
37. Помилка компіляції в рядку 1: `'get' declared as array of functions of type 'int (void)'`. Функція не може повертати масив (і масив функцій тим паче) — лише вказівник на масив або вказівник на функцію.
38. `fp` — константний вказівник (його не можна перевісити) на функцію, що приймає `const char *` і повертає вказівник на `const int`.
39. `2.50`. Через «універсальний» тип вказівник на функцію можна зберегти і повернути назад; викликати дозволено лише через справжній тип.
40. `-4 16 2`. `typedef` типу функції дозволяє одним рядком оголосити кілька функцій однакової сигнатури (`Unary negate, square;`).
41. `7 3 3`
42. `10`
43. `2 1`. `signal` повертає попередній обробник; після `SIG_IGN` третій сигнал проігноровано.
44. Прямий виклик — інструкція переходу на відому під час компіляції адресу (`bl add`). Непрямий — адреса береться з регістра (`blr x8` на ARM64, `call *%rax` на x86). Компілятор не знає, яку функцію буде викликано, тому не може її вбудувати (inline) і оптимізувати разом з викликачем, а процесор мусить передбачати ціль переходу. На практиці різниця мала, але в гарячих циклах відчутна.
45. Стандарт не гарантує, що код і дані живуть в одному адресному просторі або мають вказівники однакового розміру (гарвардська архітектура, деякі мікроконтролери, старі моделі пам'яті x86). Тому перетворення між вказівниками на об'єкти і на функції не визначене. POSIX це дозволяє (на ньому побудовано `dlsym`), але переносний код використовує як «універсальний» тип інший вказівник на функцію.
46. Один з розв'язків:

   ```c
   int count_if(const int *a, int n, int (*pred)(int)) {
       int c = 0;
       for (int i = 0; i < n; i++) {
           if (pred(a[i])) c++;
       }
       return c;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <string.h>
   
   int cmp_len_then_alpha(const void *a, const void *b) {
       const char *x = *(const char *const *)a;
       const char *y = *(const char *const *)b;
       size_t lx = strlen(x), ly = strlen(y);
       if (lx != ly) return (lx > ly) - (lx < ly);
       return strcmp(x, y);
   }
   ```

48. Один з розв'язків:

   ```c
   #include <stddef.h>
   
   void *find_first(void *base, size_t n, size_t size, int (*match)(const void *elem, void *ctx), void *ctx) {
       char *p = base;
       for (size_t i = 0; i < n; i++, p += size) {
           if (match(p, ctx)) return p;
       }
       return NULL;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <string.h>
   
   void isort(void *base, size_t n, size_t size, int (*cmp)(const void *, const void *)) {
       unsigned char tmp[64];
       unsigned char *a = base;
       for (size_t i = 1; i < n; i++) {
           memcpy(tmp, a + i * size, size);
           size_t j = i;
           while (j > 0 && cmp(a + (j - 1) * size, tmp) > 0) {
               memcpy(a + j * size, a + (j - 1) * size, size);
               j--;
           }
           memcpy(a + j * size, tmp, size);
       }
   }
   ```

50. Один з розв'язків:

   ```c
   static int f_add(int a, int b) { return a + b; }
   static int f_sub(int a, int b) { return a - b; }
   static int f_mul(int a, int b) { return a * b; }
   static int f_div(int a, int b) { return a / b; }
   
   static const struct {
       char op;
       int (*fn)(int, int);
   } OPS[] = {{'+', f_add}, {'-', f_sub}, {'*', f_mul}, {'/', f_div}};
   
   int calc(char op, int a, int b, int *out) {
       if (op == '/' && b == 0) return -1;
       for (unsigned i = 0; i < sizeof OPS / sizeof OPS[0]; i++) {
           if (OPS[i].op == op) {
               *out = OPS[i].fn(a, b);
               return 0;
           }
       }
       return -1;
   }
   ```

