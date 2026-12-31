# C: масиви

Масив у C — це **неперервна** послідовність однотипних елементів фіксованого розміру. Ніяких методів, довжини «всередині», перевірки меж чи автоматичного розширення: масив з 10 `int` — це рівно 40 байтів підряд. Масиви тісно пов'язані з вказівниками (ім'я масиву в більшості виразів перетворюється на вказівник), і саме ця близькість породжує головні пастки: втрату розміру при передачі у функцію, вихід за межі, плутанину між `int *p[3]` і `int (*p)[3]`.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [07-pointers.md](07-pointers.md), [09-strings.md](09-strings.md), [10-dynamic-memory.md](10-dynamic-memory.md), [06-functions.md](06-functions.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Оголошення та ініціалізація

```c
int a[5];
double prices[100];
char name[32];
```

Розмір — константний вираз (для звичайних масивів), більший за нуль. Елементи нумеруються від 0 до `N − 1`.

**Ініціалізація:**

```c
#include <stdio.h>

int main(void) {
    int a[5] = {1, 2, 3, 4, 5};
    int b[5] = {1, 2};
    int c[5] = {0};
    int d[] = {7, 8, 9};
    int e[10] = {[2] = 5, [7] = 9, 1};
    printf("%d %d %d %d\n", b[1], b[2], c[4], a[4]);
    printf("%zu\n", sizeof d / sizeof d[0]);
    for (int i = 0; i < 10; i++) printf("%d ", e[i]);
    printf("\n");
    return 0;
}
```

```text
▶ 2 0 0 5
▶ 3
▶ 0 0 5 0 0 0 0 9 1 0 
```

- Якщо ініціалізаторів менше, ніж елементів, решта **обнуляється**. Тому `int c[5] = {0};` — ідіома «масив з нулів». У C23 можна просто `= {}`.
- Розмір можна не вказувати — компілятор порахує його за ініціалізатором.
- **Designated initializers** (C99): `[індекс] = значення`. Після них нумерація продовжується: `1` в `e` потрапив в `e[8]`.

**Без ініціалізатора** локальний масив містить сміття, а глобальний або `static` — нулі.

```c
#include <stdio.h>

int global[3];

int main(void) {
    static int st[3];
    int local[3] = {0};
    printf("%d %d %d\n", global[1], st[2], local[0]);
    return 0;
}
```

```text
▶ 0 0 0
```

Масиви **не можна присвоювати** і **не можна порівнювати** оператором `==` (порівнюються адреси):

```c
int main(void) {
    int a[3] = {1, 2, 3};
    int b[3];
    b = a;
    return 0;
}
```

```text
✗ рядок 4: array type 'int[3]' is not assignable
```

Копіюють поелементно в циклі або `memcpy(b, a, sizeof a)`; порівнюють — `memcmp` або циклом.

## 2. Доступ і межі

`a[i]` — елемент з індексом `i`. Індекс поза `[0, N)` — **UB**: C не перевіряє межі. Запис за межі масиву може тихо зіпсувати сусідні змінні:

```c
#include <stdio.h>

int main(void) {
    int guard = 111;
    int a[4] = {0};
    for (int i = 0; i <= 4; i++) a[i] = 7;
    printf("%d\n", guard);
    return 0;
}
```

```text
▶ 7
```

Програма надрукувала 7, хоча `guard` ніхто не змінював: запис `a[4]` потрапив саме в неї, бо компілятор розташував її в стеку одразу за масивом. З іншими опціями розташування буде іншим, і зіпсується щось інше (наприклад, адреса повернення) — або програма впаде. Санітайзер ловить такий запис одразу:

```c
#include <stdio.h>

int main(void) {
    int a[4] = {0};
    for (int i = 0; i <= 4; i++) a[i] = 7;
    printf("%d\n", a[0]);
    return 0;
}
```

```text
💥 рядок 5: runtime error: index 4 out of bounds for type 'int[4]'
💥 рядок 5: AddressSanitizer: stack-buffer-overflow
```

Компілятор помічає вихід за межі лише для константних індексів:

```c
#include <stdio.h>

int main(void) {
    int a[3] = {1, 2, 3};
    printf("%d\n", a[1]);
    a[3] = 4;
    return 0;
}
```

```text
⚠ рядок 6: array index 3 is past the end of the array (that has type 'int[3]') [-Warray-bounds]
▶ 2
```

Переповнення буфера (buffer overflow) — найвідоміший клас вразливостей у програмах на C саме через це.

## 3. Розмір масиву: `sizeof`

`sizeof a` — розмір масиву в байтах. Кількість елементів — `sizeof a / sizeof a[0]`. Зазвичай це загортають у макрос:

```c
#include <stdio.h>

#define ARRAY_LEN(arr) (sizeof(arr) / sizeof((arr)[0]))

int main(void) {
    double v[] = {1.5, 2.5, 3.5, 4.5};
    char s[] = "hello";
    printf("%zu %zu\n", sizeof v, ARRAY_LEN(v));
    printf("%zu %zu\n", sizeof s, ARRAY_LEN(s));
    for (size_t i = 0; i < ARRAY_LEN(v); i++) printf("%.1f ", v[i]);
    printf("\n");
    return 0;
}
```

```text
▶ 32 4
▶ 6 6
▶ 1.5 2.5 3.5 4.5 
```

`char s[] = "hello"` має 6 елементів: 5 літер і нульовий символ `'\0'` наприкінці.

**Пастка:** `ARRAY_LEN` працює лише для справжнього масиву, а не для вказівника — а в параметрі функції масив уже вказівник (§5).

## 4. Масив і вказівник: перетворення (decay)

У більшості виразів ім'я масиву типу `T[N]` автоматично **перетворюється на вказівник** `T *` на перший елемент. Виняток — три контексти:

1. операнд `sizeof` (і `_Alignof`);
2. операнд унарного `&`;
3. рядковий літерал, що ініціалізує масив `char`.

```c
#include <stdio.h>

int main(void) {
    int a[4] = {10, 20, 30, 40};
    int *p = a;
    printf("%d %d %d\n", *a, *(a + 2), p[3]);
    printf("%zu %zu\n", sizeof a, sizeof p);
    printf("%zu %zu\n", sizeof &a, sizeof *&a);
    printf("%td %td\n", (char *)(a + 1) - (char *)a, (char *)(&a + 1) - (char *)&a);
    return 0;
}
```

```text
▶ 10 30 40
▶ 16 8
▶ 8 16
▶ 4 16
```

- `a + 1` зсувається на один `int` (4 байти).
- `&a` має тип `int (*)[4]` — вказівник на весь масив; `&a + 1` зсувається на 16 байтів.
- `*&a` — сам масив, тому `sizeof *&a` = 16.

Але масив — **не** вказівник:

| | `int a[4]` | `int *p` |
|---|---|---|
| що це | 4 `int` підряд | одна змінна з адресою |
| `sizeof` | 16 | 8 |
| можна присвоїти (`a = …`) | ні | так |
| `&` | `int (*)[4]`, та сама адреса | `int **`, адреса змінної `p` |
| `a++` | помилка | зсув `p` |

## 5. Масиви як параметри функцій

Параметр, оголошений як масив, — насправді вказівник: `void f(int a[])`, `void f(int a[10])` і `void f(int *a)` — однакові оголошення. Число в дужках ігнорується. Тому функція не знає довжини масиву, і її передають окремо:

```c
#include <stdio.h>
#include <stddef.h>

double average(const double *a, size_t n) {
    double s = 0;
    for (size_t i = 0; i < n; i++) s += a[i];
    return n ? s / n : 0;
}

void wrong_len(int a[10]) {
    printf("inside: %zu\n", sizeof a / sizeof a[0]);
}

int main(void) {
    double v[] = {2, 4, 9};
    printf("%.2f\n", average(v, sizeof v / sizeof v[0]));
    printf("%.2f\n", average(v + 1, 2));
    int arr[10];
    wrong_len(arr);
    return 0;
}
```

```text
⚠ рядок 11: sizeof on array function parameter will return size of 'int *' instead of 'int[10]' [-Wsizeof-array-argument]
⚠ рядок 11: 'sizeof a' will return the size of the pointer, not the array itself [-Wsizeof-pointer-div]
▶ 5.00
▶ 6.50
▶ inside: 2
```

- `average(v + 1, 2)` — функції можна передати **частину** масиву.
- `const double *a` — обіцянка не змінювати масив.
- `sizeof a` у `wrong_len` — розмір вказівника, і результат 2, а не 10.

Інші способи повідомити довжину: сторожовий елемент наприкінці (як `'\0'` у рядках або `NULL` в `argv`), пара вказівників `[begin, end)`, структура `{T *data; size_t len;}`.

### 5.1. `static` у розмірі параметра (C99)

`void f(int a[static 4])` — обіцянка викликача, що передано вказівник на **принаймні 4** елементи (і не `NULL`). Компілятор може попередити при порушенні:

```c
#include <stdio.h>

int sum4(const int a[static 4]) {
    return a[0] + a[1] + a[2] + a[3];
}

int main(void) {
    int big[5] = {1, 2, 3, 4, 5};
    int small[2] = {1, 2};
    printf("%d\n", sum4(big));
    printf("%d\n", sum4(small));
    return 0;
}
```

```text
⚠ рядок 11: array argument is too small; contains 2 elements, callee requires at least 4 [-Warray-bounds]
▶ 10
▶ 6
```

## 6. Багатовимірні масиви

`int m[3][4]` — масив з 3 елементів, кожен з яких — масив з 4 `int`. Пам'ять неперервна, **рядок за рядком** (row-major):

```text
m[0][0] m[0][1] m[0][2] m[0][3] m[1][0] … m[2][3]
└──────── m[0] ────────┘└──────── m[1] ───…
```

```c
#include <stdio.h>

int main(void) {
    int m[3][4] = {
        {1, 2, 3, 4},
        {5, 6, 7, 8},
        {9, 10, 11, 12},
    };
    int z[2][3] = {{1}, {4, 5}};
    printf("%d %d\n", m[1][2], m[2][0]);
    printf("%zu %zu %zu\n", sizeof m, sizeof m[0], sizeof m[0][0]);
    printf("%d %d %d\n", z[0][1], z[1][1], z[1][2]);
    int *flat = &m[0][0];
    printf("%d\n", flat[1 * 4 + 2]);
    long total = 0;
    for (int r = 0; r < 3; r++)
        for (int c = 0; c < 4; c++) total += m[r][c];
    printf("%ld\n", total);
    return 0;
}
```

```text
▶ 7 9
▶ 48 16 4
▶ 0 5 0
▶ 7
▶ 78
```

Адреса `m[r][c]` = початок + (r · 4 + c) · `sizeof(int)`. Обхід рядок за рядком (зовнішній цикл — `r`) відповідає порядку в пам'яті і працює швидше за обхід стовпцями через кеш процесора.

### 6.1. Передача двовимірного масиву у функцію

`m` перетворюється на вказівник на перший рядок — тип `int (*)[4]`. Тому у функції всі розміри, **крім першого**, мають бути відомі:

```c
#include <stdio.h>

int trace(int m[][3], int n) {
    int t = 0;
    for (int i = 0; i < n; i++) t += m[i][i];
    return t;
}

int sum_vla(int rows, int cols, int m[rows][cols]) {
    int s = 0;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) s += m[r][c];
    return s;
}

int main(void) {
    int a[3][3] = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}};
    int b[2][5] = {{1, 1, 1, 1, 1}, {2, 2, 2, 2, 2}};
    printf("%d %d %d\n", trace(a, 3), sum_vla(3, 3, a), sum_vla(2, 5, b));
    return 0;
}
```

```text
▶ 15 45 15
```

`int m[][3]` еквівалентно `int (*m)[3]`. Друга функція використовує **VLA-параметр** (C99): розміри приходять разом з масивом, і функція працює з матрицями будь-якого розміру.

Масив `int **` — це **не** двовимірний масив: `int m[3][4]` не можна передати туди, де очікують `int **`. Clang видає попередження (GCC 14 — помилку), а якби програма виконалась, `sum` прочитала б перші 8 байтів матриці як адресу рядка:

```c
int sum(int **m, int r, int c);

int main(void) {
    int m[3][4] = {{0}};
    return sum(m, 3, 4);
}
```

```text
⚠ рядок 5: incompatible pointer types passing 'int[3][4]' to parameter of type 'int **' [-Wincompatible-pointer-types]
```

## 7. Масиви змінної довжини (VLA)

У C99 розмір локального масиву може бути не константою:

```c
#include <stdio.h>

void table(int n) {
    int squares[n];
    for (int i = 0; i < n; i++) squares[i] = i * i;
    printf("%zu bytes:", sizeof squares);
    for (int i = 0; i < n; i++) printf(" %d", squares[i]);
    printf("\n");
}

int main(void) {
    table(3);
    table(6);
    return 0;
}
```

```text
▶ 12 bytes: 0 1 4
▶ 24 bytes: 0 1 4 9 16 25
```

Особливості VLA:

- живе на стеку; великий `n` переповнить стек без жодного повідомлення про помилку виділення;
- `sizeof` обчислюється під час виконання;
- не можна ініціалізувати списком (до C23: `= {}` дозволено в C23);
- не можна оголошувати глобальним чи `static`;
- у C11 стали необов'язковими (MSVC їх не підтримує).

Через ризик переповнення стека в серйозному коді VLA для даних уникають (ядро Linux їх заборонило), а для масивів, розмір яких відомий лише під час виконання, використовують `malloc` (див. [10-dynamic-memory.md](10-dynamic-memory.md)). VLA-**параметри** (§6.1) при цьому безпечні і корисні.

## 8. Масиви вказівників і вказівники на масиви

| Оголошення | Що це |
|---|---|
| `int *a[3]` | масив з 3 вказівників на `int` |
| `int (*a)[3]` | вказівник на масив з 3 `int` |
| `char *names[] = {"a", "bc"}` | масив вказівників на рядки (рядки різної довжини) |
| `char grid[2][8]` | двовимірний масив символів (рядки фіксованої довжини) |

```c
#include <stdio.h>

int main(void) {
    const char *names[] = {"Ann", "Bartholomew", "Cy"};
    char fixed[3][12] = {"Ann", "Bartholomew", "Cy"};
    printf("%zu %zu\n", sizeof names, sizeof fixed);
    printf("%s %c %s\n", names[1], names[1][0], fixed[2]);
    int row[3] = {7, 8, 9};
    int (*pr)[3] = &row;
    int *ptrs[3] = {&row[2], &row[1], &row[0]};
    printf("%d %d %zu\n", (*pr)[1], *ptrs[0], sizeof *pr);
    return 0;
}
```

```text
▶ 24 36
▶ Bartholomew B Cy
▶ 8 9 12
```

`names` — 3 вказівники (24 байти) на рядки, що лежать деінде; `fixed` — 36 байтів, де кожен рядок займає рівно 12 байтів незалежно від довжини.

## 9. Типові операції з масивами

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int a[6] = {5, 3, 8, 1, 9, 2};
    int n = 6;
    int b[6];
    memcpy(b, a, sizeof a);
    printf("%d\n", memcmp(a, b, sizeof a) == 0);
    for (int i = 1; i < n; i++) {
        int key = a[i], j = i - 1;
        while (j >= 0 && a[j] > key) {
            a[j + 1] = a[j];
            j--;
        }
        a[j + 1] = key;
    }
    for (int i = 0; i < n; i++) printf("%d ", a[i]);
    printf("\n");
    int pos = 2;
    memmove(&a[pos], &a[pos + 1], (n - pos - 1) * sizeof a[0]);
    n--;
    for (int i = 0; i < n; i++) printf("%d ", a[i]);
    printf("\n");
    memset(b, 0, sizeof b);
    printf("%d %d\n", b[0], b[5]);
    return 0;
}
```

```text
▶ 1
▶ 1 2 3 5 8 9 
▶ 1 2 5 8 9 
▶ 0 0
```

- `memcpy` — копіювання, `memcmp` — порівняння, `memset` — заповнення **байтами** (тому для `int` коректно лише заповнення нулями або −1).
- Вставка сортуванням — класичний алгоритм на масивах.
- Видалення елемента — зсув «хвоста» `memmove` (області перекриваються, тому не `memcpy`).

## 10. Складені літерали

C99 дозволяє створити безіменний масив прямо у виразі — **складений літерал** (compound literal):

```c
#include <stdio.h>

int sum(const int *a, int n) {
    int s = 0;
    for (int i = 0; i < n; i++) s += a[i];
    return s;
}

int main(void) {
    printf("%d\n", sum((int[]){1, 2, 3, 4}, 4));
    int *p = (int[3]){0};
    p[1] = 5;
    printf("%d %d\n", p[0], p[1]);
    return 0;
}
```

```text
▶ 10
▶ 0 5
```

Час життя складеного літерала — до кінця охоплюючого блоку (як у локальної змінної).

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Ряд комірок** | масив — ряд однакових комірок; індекс — зсув від першої; меж ніхто не охороняє |
| **Ім'я = адреса початку** | у виразах ім'я масиву «зникає» і стає адресою першого елемента; лише `sizeof` і `&` бачать масив цілком |
| **Формула адреси** | `&a[i]` = `a + i·sizeof(T)`; `&m[r][c]` = `m + (r·C + c)·sizeof(T)`; звідси, чому функції потрібен розмір `C` |
| **Тип як «довжина кроку»** | `int *` крокує по 4 байти, `int (*)[4]` — по 16; `&a + 1` і `a + 1` — різні кроки |

**Ключовий приклад:** чому функція не може дізнатися розмір масиву, а макрос — може.

```c
#include <stdio.h>

#define LEN(a) (sizeof(a) / sizeof((a)[0]))

size_t len_in_function(int a[]) {
    return sizeof(a) / sizeof(a[0]);
}

int main(void) {
    int data[8] = {0};
    printf("%zu %zu\n", LEN(data), len_in_function(data));
    int *p = data;
    printf("%zu\n", LEN(p));
    return 0;
}
```

```text
⚠ рядок 6: sizeof on array function parameter will return size of 'int *' instead of 'int[]' [-Wsizeof-array-argument]
⚠ рядок 6: 'sizeof (a)' will return the size of the pointer, not the array itself [-Wsizeof-pointer-div]
⚠ рядок 13: 'sizeof (p)' will return the size of the pointer, not the array itself [-Wsizeof-pointer-div]
▶ 8 2
▶ 2
```

1. **Ряд комірок.** Масив `data` — 8 комірок по 4 байти. Функція отримує лише «вказівку на першу комірку» і не бачить, де ряд закінчується.
2. **Ім'я = адреса.** У виклику `len_in_function(data)` ім'я перетворилось на `int *`. Макрос же розкривається текстово прямо в `main`, де `data` ще масив, і `sizeof` бачить усі 32 байти.
3. **Формула адреси.** Для доступу до `a[i]` функції достатньо адреси початку і розміру елемента — довжина масиву для індексації не потрібна, тому мова її й не передає.
4. **Тип як крок.** `LEN(p)` для вказівника дає 8 / 4 = 2 — безглузду відповідь. Clang на щастя попереджає (`-Wsizeof-pointer-div`), але це лише попередження; щоб зробити таке використання помилкою компіляції, у GCC і clang є прийоми з `__builtin_types_compatible_p`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `for (i = 0; i <= N; i++)` | вихід за межі | `i < N` |
| `sizeof arr` у функції | розмір вказівника | передавати довжину |
| `b = a` для масивів | помилка компіляції | `memcpy`, цикл |
| `a == b` для масивів | порівняння адрес | `memcmp`, цикл |
| `memset(a, 1, sizeof a)` для `int` | кожен елемент 0x01010101 | цикл або `memset` лише нулем |
| Неініціалізований локальний масив | сміття | `= {0}` |
| Передати `int m[3][4]` як `int **` | помилка типів | `int (*m)[4]` або VLA-параметр |
| Великий VLA або великий локальний масив | переповнення стека | `malloc` |
| `memcpy` для зсуву всередині масиву | перекриття — UB | `memmove` |
| Плутати `int *a[3]` і `int (*a)[3]` | різні типи | `[]` прив'язується сильніше за `*` |

## Шпаргалка

```c
int a[5] = {0};
int b[] = {1, 2, 3};
int c[10] = {[3] = 7};
size_t n = sizeof b / sizeof b[0];
void f(const int *a, size_t n);
void g(int rows, int cols, int m[rows][cols]);
int m[2][3] = {{1, 2, 3}, {4, 5, 6}};
int (*row)[3] = m;
int *ptrs[3];
memcpy(dst, src, n * sizeof *src);
memmove(&a[i], &a[i + 1], (n - i - 1) * sizeof a[0]);
```

- Масив — `N` елементів підряд, індекси `0…N−1`, межі не перевіряються.
- Неповна ініціалізація — решта нулі; без ініціалізатора локальний — сміття.
- Ім'я масиву → вказівник, крім `sizeof`, `&` і ініціалізації рядком.
- Параметр-масив = вказівник; довжину передавати окремо.
- Двовимірний — рядок за рядком; у функцію — всі розміри, крім першого.

---

## Задачі для закріплення

### Рівень 1. Оголошення та ініціалізація

**1.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[6] = {4, 5};
    int sum = 0;
    for (int i = 0; i < 6; i++) sum += a[i];
    printf("%d %d\n", sum, a[5]);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {1, 2, 3, 4, 5, 6, 7};
    char s[] = "abc";
    char t[10] = "abc";
    printf("%zu %zu %zu\n", sizeof a / sizeof a[0], sizeof s, sizeof t);
    return 0;
}
```

**3.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[8] = {[1] = 10, [4] = 40, 50, [0] = 1};
    for (int i = 0; i < 8; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {[5] = 1};
    printf("%zu\n", sizeof a / sizeof a[0]);
    return 0;
}
```

**5.** Що скаже компілятор?

```c
int main(void) {
    int a[3] = {1, 2, 3, 4};
    return a[0];
}
```

**6.** Що скаже компілятор?

```c
int main(void) {
    int a[3] = {1, 2, 3};
    int b[3] = {1, 2, 3};
    a = b;
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[3] = {1, 2, 3};
    int b[3] = {1, 2, 3};
    printf("%d\n", a == b);
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>

int g[4];

int main(void) {
    static int s[2] = {5};
    int local[3] = {1};
    printf("%d %d %d %d\n", g[3], s[0], s[1], local[2]);
    return 0;
}
```

### Рівень 2. Межі і `sizeof`

**9.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int a[5] = {1, 2, 3, 4, 5};
    int i = 5;
    printf("%d\n", a[i]);
    return 0;
}
```

**10.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int a[5] = {1, 2, 3, 4, 5};
    int i = -1;
    printf("%d\n", a[i]);
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>

#define LEN(x) (sizeof(x) / sizeof((x)[0]))

int main(void) {
    double d[7];
    short s[3][5];
    printf("%zu %zu %zu %zu\n", LEN(d), LEN(s), LEN(s[0]), sizeof s);
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>

size_t count(const int a[100]) {
    return sizeof(a);
}

int main(void) {
    int a[100];
    printf("%zu %zu\n", count(a), sizeof a);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[4] = {1, 2, 3, 4};
    int *p = a;
    printf("%zu %zu %zu %zu\n", sizeof a, sizeof p, sizeof *p, sizeof &a);
    return 0;
}
```

### Рівень 3. Масив і вказівник

**14.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[5] = {10, 20, 30, 40, 50};
    int *p = a + 2;
    printf("%d %d %d %d\n", *p, p[1], p[-2], *(a + 4));
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[3] = {1, 2, 3};
    printf("%td %td\n", (char *)(a + 1) - (char *)a, (char *)(&a + 1) - (char *)a);
    return 0;
}
```

**16.** Що скаже компілятор?

```c
int main(void) {
    int a[3] = {1, 2, 3};
    a++;
    return a[0];
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[4] = {5, 6, 7, 8};
    int (*pa)[4] = &a;
    int *p = a;
    printf("%d %d %d\n", (*pa)[2], *(*pa + 3), p[0] + 1[p]);
    return 0;
}
```

**18.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {3, 6, 9, 12};
    int *p = a;
    int x = *p++;
    int y = *++p;
    int z = ++*p;
    printf("%d %d %d | %d %d %d %d\n", x, y, z, a[0], a[1], a[2], a[3]);
    return 0;
}
```

### Рівень 4. Масиви і функції

**19.** Що виведе програма?

```c
#include <stdio.h>

void zero_tail(int *a, int n, int from) {
    for (int i = from; i < n; i++) a[i] = 0;
}

int main(void) {
    int a[5] = {1, 2, 3, 4, 5};
    zero_tail(a, 5, 3);
    zero_tail(a + 1, 1, 0);
    for (int i = 0; i < 5; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

int sum(const int *begin, const int *end) {
    int s = 0;
    while (begin != end) s += *begin++;
    return s;
}

int main(void) {
    int a[] = {1, 2, 3, 4, 5, 6};
    printf("%d %d %d\n", sum(a, a + 6), sum(a + 2, a + 4), sum(a, a));
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

int count_until(const int *a, int sentinel) {
    int n = 0;
    while (a[n] != sentinel) n++;
    return n;
}

int main(void) {
    int data[] = {4, 8, 15, 16, 23, 42, -1};
    printf("%d\n", count_until(data, -1));
    return 0;
}
```

**22.** Що скаже компілятор?

```c
#include <stdio.h>

void fill(int a[static 5]) {
    for (int i = 0; i < 5; i++) a[i] = i;
}

int main(void) {
    int small[3];
    fill(small);
    fill(NULL);
    return 0;
}
```

**23.** Що скаже компілятор?

```c
void f(const int *a) {
    int *b = a;
    b[0] = 1;
}
```

### Рівень 5. Багатовимірні масиви

**24.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int m[2][3] = {{1, 2, 3}, {4, 5, 6}};
    printf("%d %d %d\n", m[1][0], *(m[0] + 2), *(*(m + 1) + 1));
    return 0;
}
```

**25.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int m[3][3] = {1, 2, 3, 4, 5, 6, 7, 8, 9};
    int diag = 0, anti = 0;
    for (int i = 0; i < 3; i++) {
        diag += m[i][i];
        anti += m[i][2 - i];
    }
    printf("%d %d\n", diag, anti);
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int m[2][4];
    printf("%zu %zu %td\n", sizeof m, sizeof m[1], (char *)&m[1][0] - (char *)&m[0][0]);
    return 0;
}
```

**27.** Що виведе програма?

```c
#include <stdio.h>

void transpose(int n, int m[n][n]) {
    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++) {
            int t = m[i][j];
            m[i][j] = m[j][i];
            m[j][i] = t;
        }
}

int main(void) {
    int a[3][3] = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}};
    transpose(3, a);
    for (int i = 0; i < 3; i++) printf("%d%d%d ", a[i][0], a[i][1], a[i][2]);
    printf("\n");
    return 0;
}
```

**28.** Що виведе програма?

```c
#include <stdio.h>

int row_sum(const int (*row)[4]) {
    int s = 0;
    for (int i = 0; i < 4; i++) s += (*row)[i];
    return s;
}

int main(void) {
    int m[3][4] = {{1, 1, 1, 1}, {2, 2, 2, 2}, {3, 3, 3, 3}};
    printf("%d %d\n", row_sum(&m[1]), row_sum(m + 2));
    return 0;
}
```

**29.** Що скаже компілятор?

```c
int total(int m[][], int rows, int cols);
```

**30.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char grid[3][4] = {"abc", "de", "f"};
    printf("%s %s %s %d\n", grid[0], grid[1], grid[2], grid[1][2]);
    return 0;
}
```

### Рівень 6. VLA, масиви вказівників, складені літерали

**31.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = 4;
    double v[n];
    for (int i = 0; i < n; i++) v[i] = i / 2.0;
    printf("%zu %.1f\n", sizeof v, v[3]);
    return 0;
}
```

**32.** Що скаже компілятор?

```c
int f(int n) {
    int a[n] = {0};
    return a[0];
}
```

**33.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    const char *days[] = {"Mon", "Tue", "Wednesday"};
    char fixed[][10] = {"Mon", "Tue", "Wednesday"};
    printf("%zu %zu %zu\n", sizeof days, sizeof fixed, sizeof days[2]);
    printf("%c %c\n", days[2][3], fixed[1][1]);
    return 0;
}
```

**34.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = 1, b = 2, c = 3;
    int *ptrs[] = {&c, &a, &b};
    int vals[3];
    for (int i = 0; i < 3; i++) vals[i] = *ptrs[i];
    *ptrs[1] = 100;
    printf("%d %d %d | %d\n", vals[0], vals[1], vals[2], a);
    return 0;
}
```

**35.** Що виведе програма?

```c
#include <stdio.h>

int max_of(const int *a, int n) {
    int m = a[0];
    for (int i = 1; i < n; i++) if (a[i] > m) m = a[i];
    return m;
}

int main(void) {
    printf("%d %d\n", max_of((int[]){3, 9, 2}, 3), max_of((int[]){-5}, 1));
    return 0;
}
```

**36.** Розкладіть типи: `int *a[3]`, `int (*b)[3]`, `int (*c[2])[3]`, `int *(*d)[3]`.

### Рівень 7. Операції і розуміння

**37.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int a[4] = {1, 2, 3, 4};
    int b[4];
    memcpy(b, a, sizeof a);
    b[2] = 30;
    printf("%d %d %d\n", memcmp(a, b, 2 * sizeof a[0]) == 0, memcmp(a, b, sizeof a) < 0, b[3]);
    return 0;
}
```

**38.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int a[3];
    memset(a, 0, sizeof a);
    int b[3];
    memset(b, 1, sizeof b);
    int c[3];
    memset(c, 0xFF, sizeof c);
    printf("%d %d %d\n", a[0], b[0], c[0]);
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int a[6] = {1, 2, 3, 4, 5, 0};
    memmove(&a[1], &a[0], 4 * sizeof a[0]);
    a[0] = 9;
    for (int i = 0; i < 6; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[5] = {3, 1, 4, 1, 5};
    for (int i = 0; i < 4; i++)
        for (int j = 0; j < 4 - i; j++)
            if (a[j] > a[j + 1]) {
                int t = a[j];
                a[j] = a[j + 1];
                a[j + 1] = t;
            }
    for (int i = 0; i < 5; i++) printf("%d", a[i]);
    printf("\n");
    return 0;
}
```

**41.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int counts[10] = {0};
    const char *digits = "3141592653589793";
    for (const char *p = digits; *p; p++) counts[*p - '0']++;
    for (int d = 0; d < 10; d++) if (counts[d]) printf("%d:%d ", d, counts[d]);
    printf("\n");
    return 0;
}
```

**42.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {2, 4, 6, 8, 10};
    int n = sizeof a / sizeof a[0];
    int prefix[6] = {0};
    for (int i = 0; i < n; i++) prefix[i + 1] = prefix[i] + a[i];
    printf("%d %d %d\n", prefix[n], prefix[4] - prefix[1], prefix[3]);
    return 0;
}
```

**43.** Чому обхід двовимірного масиву по рядках (`for r … for c`) швидший, ніж по стовпцях?

**44.** Назвіть три контексти, у яких масив не перетворюється на вказівник.

**45.** Чому параметр `int m[][4]` дозволений, а `int m[][]` — ні?

### Рівень 8. Напишіть самі

**46.** Напишіть функцію `int index_of_max(const int *a, int n)` (для `n > 0`), що повертає індекс першого найбільшого елемента.

**47.** Напишіть функцію `void rotate_left(int *a, int n, int k)`, що циклічно зсуває масив вліво на `k` позицій (`k` може бути більше за `n`), використовуючи три розвороти.

**48.** Напишіть функцію `void matmul(int n, const int a[n][n], const int b[n][n], int c[n][n])` — множення квадратних матриць.

**49.** Напишіть функцію `int dedup_sorted(int *a, int n)`, що прибирає повтори з відсортованого масиву на місці і повертає нову довжину.

**50.** Напишіть функцію `void spiral(int rows, int cols, const int m[rows][cols], int *out)`, що записує елементи матриці в `out` за спіраллю за годинниковою стрілкою, починаючи з `m[0][0]`.

### Відповіді

1. `9 0`
2. `7 4 10`
3. `1 10 0 0 40 50 0 0 `
4. `6`. Розмір визначається найбільшим індексом в ініціалізаторі: 6 елементів.
5. Попередження в рядку 2: `excess elements in array initializer [-Wexcess-initializers]`
6. Помилка компіляції в рядку 4: `array type 'int[3]' is not assignable`
7. Попередження в рядку 6: `array comparison always evaluates to false [-Wtautological-compare]`; вивід `0`. Масиви перетворюються на вказівники, і порівнюються адреси двох різних масивів. Clang попереджає, що результат завжди 0.
8. `0 5 0 0`
9. Під санітайзером в рядку 6: `runtime error: index 5 out of bounds for type 'int[5]'`; під санітайзером в рядку 6: `AddressSanitizer: stack-buffer-overflow`
10. Під санітайзером в рядку 6: `runtime error: index -1 out of bounds for type 'int[5]'`; під санітайзером в рядку 6: `AddressSanitizer: stack-buffer-underflow`
11. `7 3 5 30`
12. Попередження в рядку 4: `sizeof on array function parameter will return size of 'const int *' instead of 'const int[100]' [-Wsizeof-array-argument]`; вивід `8 400`
13. `16 8 4 8`
14. `30 40 10 50`
15. `4 12`
16. Помилка компіляції в рядку 3: `cannot increment value of type 'int[3]'`
17. `7 8 11`
18. `3 9 10 | 3 6 10 12`
19. `1 0 3 0 0 `
20. `21 7 0`
21. `6`
22. Попередження в рядку 9: `array argument is too small; contains 3 elements, callee requires at least 5 [-Warray-bounds]`; попередження в рядку 10: `null passed to a callee that requires a non-null argument [-Wnonnull]`
23. Попередження в рядку 2: `initializing 'int *' with an expression of type 'const int *' discards qualifiers [-Wincompatible-pointer-types-discards-qualifiers]`
24. `4 3 5`
25. Попередження в рядку 4: `suggest braces around initialization of subobject [-Wmissing-braces]`; попередження в рядку 4: `suggest braces around initialization of subobject [-Wmissing-braces]`; попередження в рядку 4: `suggest braces around initialization of subobject [-Wmissing-braces]`; вивід `15 15`. Без внутрішніх дужок ініціалізатор заповнює елементи підряд, рядок за рядком; компілятор радить поставити дужки для кожного рядка.
26. `32 16 16`
27. `147 258 369 `
28. `8 12`
29. Помилка компіляції в рядку 1: `array has incomplete element type 'int[]'`
30. `abc de f 0`
31. `32 1.5`
32. Помилка компіляції в рядку 2: `variable-sized object may not be initialized`. VLA не можна ініціалізувати списком до C23; у C23 дозволено лише `= {}`.
33. Вивід:

   ```text
   24 30 8
   n u
   ```

34. `3 1 2 | 100`
35. `9 -5`
36. `a` — масив з 3 вказівників на `int`. `b` — вказівник на масив з 3 `int`. `c` — масив з 2 вказівників на масиви з 3 `int`. `d` — вказівник на масив з 3 вказівників на `int`.
37. `1 1 4`
38. `0 16843009 -1`. `memset` пише байти: `0x01010101` = 16843009, `0xFFFFFFFF` = −1.
39. `9 1 2 3 4 0 `. Зсув вправо на одну позицію звільнив місце для вставки на початок.
40. `11345`
41. `1:2 2:1 3:3 4:1 5:3 6:1 7:1 8:1 9:3 `
42. `30 18 12`. Префіксні суми: `prefix[i]` — сума перших `i` елементів, сума на відрізку `[l, r)` дорівнює `prefix[r] − prefix[l]`.
43. Масив зберігається рядок за рядком, тому при обході по рядках звертання йдуть до сусідніх адрес: процесор завантажує в кеш цілу лінію (64 байти) і наступні елементи вже там. При обході по стовпцях кожне звертання стрибає на довжину рядка, і для великих матриць майже кожне читання — промах кешу.
44. Операнд `sizeof` (і `_Alignof`), операнд унарного `&` (дає вказівник на весь масив) і рядковий літерал, яким ініціалізують масив `char` (`char s[] = "abc"` копіює символи в масив).
45. Щоб обчислити адресу `m[r][c]`, функції потрібно знати довжину рядка: адреса = `m + r·4 + c`. Перший розмір для цього не потрібен (він лише обмежує кількість рядків), тому його можна опустити, а всі наступні — обов'язкові. `int m[][4]` насправді означає `int (*m)[4]`.
46. Один з розв'язків:

   ```c
   int index_of_max(const int *a, int n) {
       int best = 0;
       for (int i = 1; i < n; i++) {
           if (a[i] > a[best]) best = i;
       }
       return best;
   }
   ```

47. Один з розв'язків:

   ```c
   static void rev(int *a, int lo, int hi) {
       while (lo < hi) {
           int t = a[lo];
           a[lo++] = a[hi];
           a[hi--] = t;
       }
   }
   
   void rotate_left(int *a, int n, int k) {
       if (n == 0) return;
       k %= n;
       rev(a, 0, k - 1);
       rev(a, k, n - 1);
       rev(a, 0, n - 1);
   }
   ```

48. Один з розв'язків:

   ```c
   void matmul(int n, const int a[n][n], const int b[n][n], int c[n][n]) {
       for (int i = 0; i < n; i++)
           for (int j = 0; j < n; j++) {
               int s = 0;
               for (int k = 0; k < n; k++) s += a[i][k] * b[k][j];
               c[i][j] = s;
           }
   }
   ```
   Явне приведення в тесті потрібне через особливість C до C23: `int (*)[2]` не перетворюється неявно на `const int (*)[2]`.
49. Один з розв'язків:

   ```c
   int dedup_sorted(int *a, int n) {
       if (n == 0) return 0;
       int w = 1;
       for (int r = 1; r < n; r++) {
           if (a[r] != a[w - 1]) a[w++] = a[r];
       }
       return w;
   }
   ```

50. Один з розв'язків:

   ```c
   void spiral(int rows, int cols, const int m[rows][cols], int *out) {
       int top = 0, bottom = rows - 1, left = 0, right = cols - 1, k = 0;
       while (top <= bottom && left <= right) {
           for (int c = left; c <= right; c++) out[k++] = m[top][c];
           top++;
           for (int r = top; r <= bottom; r++) out[k++] = m[r][right];
           right--;
           if (top <= bottom) {
               for (int c = right; c >= left; c--) out[k++] = m[bottom][c];
               bottom--;
           }
           if (left <= right) {
               for (int r = bottom; r >= top; r--) out[k++] = m[r][left];
               left++;
           }
       }
   }
   ```

