# C: вказівники

Вказівник — це змінна, значення якої є **адресою** іншого об'єкта в пам'яті. Через вказівники в C зроблено майже все, що в інших мовах ховається за лаштунками: передачу даних у функції «за посиланням», масиви і рядки, динамічну пам'ять, структури даних (списки, дерева), функції зворотного виклику, роботу з залізом. Тому без упевненого володіння вказівниками писати на C неможливо. Ця нотатка — найдетальніша в курсі: що таке адреса, як оголошувати і читати типи вказівників, `&` і `*`, `NULL`, арифметика вказівників, `void *`, `const`, вказівник на вказівник, висячі вказівники і як відрізняти коректний код від UB.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [08-arrays.md](08-arrays.md), [09-strings.md](09-strings.md), [10-dynamic-memory.md](10-dynamic-memory.md), [12-function-pointers-and-declarations.md](12-function-pointers-and-declarations.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [06-functions.md](06-functions.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Пам'ять і адреси

Уявіть пам'ять процесу як величезний масив байтів. Номер байта в цьому масиві — його **адреса**. Кожна змінна займає `sizeof` послідовних байтів, і адреса змінної — адреса її першого байта.

```text
адреса:   …  1000  1001  1002  1003  1004  1005  1006  1007  …
          ┌─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┐
вміст:    │ 2A  │ 00  │ 00  │ 00  │ 'h' │ 'i' │ 00  │  …  │
          └─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┘
           int x = 42 (4 байти)    char s[3] = "hi"
```

Оператор `&` дає адресу об'єкта. Друкують адреси специфікатором `%p` (аргумент приводять до `void *`):

```c
#include <stdio.h>

int main(void) {
    int x = 42;
    char c = 'A';
    double d = 1.5;
    printf("x: %zu bytes, &x %% 4 = %lu\n", sizeof x, (unsigned long)&x % 4);
    printf("c: %zu bytes, d: %zu bytes, &d %% 8 = %lu\n", sizeof c, sizeof d, (unsigned long)&d % 8);
    printf("%d\n", (void *)&x != NULL);
    return 0;
}
```

```text
▶ x: 4 bytes, &x % 4 = 0
▶ c: 1 bytes, d: 8 bytes, &d % 8 = 0
▶ 1
```

Конкретні адреси від запуску до запуску різні (ASLR — рандомізація адресного простору), тому в прикладах їх не друкуємо. Але видно, що адреси вирівняні: `int` лежить за адресою, кратною 4, `double` — кратною 8.

## 2. Оголошення вказівника

```c
int *p;
double *q;
char *s;
struct Node *next;
```

`int *p` читається: «`*p` має тип `int`», тобто `p` — вказівник на `int`. Тип вказівника — `int *`. Розмір будь-якого вказівника на даних на 64-бітній платформі — 8 байтів, незалежно від того, на що він вказує.

**Пастка оголошення кількох змінних:** `*` належить до імені, а не до типу:

```c
#include <stdio.h>

int main(void) {
    int *a, b;
    int *c, *d;
    printf("%zu %zu %zu %zu\n", sizeof a, sizeof b, sizeof c, sizeof d);
    return 0;
}
```

```text
▶ 8 4 8 8
```

`b` — звичайний `int`. Тому багато хто пише по одній змінній на рядок або ставить `*` біля імені: `int *a;`.

## 3. Оператори `&` і `*`

| Вираз | Тип | Значення |
|---|---|---|
| `x` | `int` | значення змінної |
| `&x` | `int *` | адреса `x` |
| `p` | `int *` | адреса, що зберігається в `p` |
| `*p` | `int` | об'єкт, на який вказує `p` (lvalue) |
| `&p` | `int **` | адреса самої змінної `p` |

`*` — **розіменування** (dereference, «піти за адресою»). `*p` — це не копія, а сам об'єкт: його можна читати і в нього можна писати. `&` і `*` взаємно обернені: `*&x` — це `x`, `&*p` — це `p`.

```c
#include <stdio.h>

int main(void) {
    int x = 10;
    int *p = &x;
    printf("%d %d\n", x, *p);
    *p = 20;
    printf("%d\n", x);
    x = 30;
    printf("%d\n", *p);
    *p += 5;
    (*p)++;
    printf("%d %d %d\n", x, *&x, p == &x);
    int y = 100;
    p = &y;
    *p = 0;
    printf("%d %d\n", x, y);
    return 0;
}
```

```text
▶ 10 10
▶ 20
▶ 30
▶ 36 36 1
▶ 36 0
```

Після `p = &y` той самий вказівник «дивиться» на іншу змінну, і `*p = 0` змінює вже `y`.

Зверніть увагу на `(*p)++`: без дужок `*p++` означає `*(p++)` — зсунути вказівник (див. [04-operators-and-expressions.md](04-operators-and-expressions.md)).

**Символ `*` має три ролі:** у оголошенні (`int *p` — «це вказівник»), як унарний оператор у виразі (`*p` — розіменування) і як множення (`a * b`).

## 4. `NULL` і неініціалізовані вказівники

**Нульовий вказівник** — спеціальне значення «ні на що не вказує». Записується як `NULL` (макрос з `<stddef.h>`, `<stdio.h>`, `<stdlib.h>`), `0` або, з C23, `nullptr`. Розіменування нульового вказівника — UB; на практиці програма падає з `SIGSEGV`.

**Неініціалізований** локальний вказівник містить сміття — довільну адресу («дикий» вказівник, wild pointer). Розіменування — UB, яке може не впасти, а тихо зіпсувати чужі дані.

Правила:

1. ініціалізуйте вказівник одразу: адресою або `NULL`;
2. перевіряйте на `NULL` вказівники, які можуть бути нульовими (результат `malloc`, `fopen`, `strchr`…);
3. після `free(p)` присвоюйте `p = NULL`.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int *p = NULL;
    if (p == NULL) printf("p is null\n");
    if (!p) printf("!p is true\n");
    const char *s = "hello";
    char *found = strchr(s, 'z');
    if (found) printf("found at %td\n", found - s);
    else printf("not found\n");
    found = strchr(s, 'l');
    if (found) printf("found at %td\n", found - s);
    return 0;
}
```

```text
▶ p is null
▶ !p is true
▶ not found
▶ found at 2
```

`if (p)` і `if (p != NULL)` — те саме: нульовий вказівник у логічному контексті хибний.

Розіменування `NULL`:

```c
#include <stdio.h>

int main(void) {
    int *p = NULL;
    printf("before\n");
    *p = 5;
    printf("after\n");
    return 0;
}
```

```text
💥 рядок 6: runtime error: store to null pointer of type 'int'
💥 рядок 6: AddressSanitizer: SEGV
```

Неініціалізований вказівник компілятор часто помічає:

```c
int main(void) {
    int *p;
    *p = 1;
    return 0;
}
```

```text
⚠ рядок 3: variable 'p' is uninitialized when used here [-Wuninitialized]
```

## 5. Вказівники як параметри функцій

У C усі аргументи передаються за значенням (див. [06-functions.md](06-functions.md)). Вказівник дозволяє функції змінити об'єкт викликача:

```c
#include <stdio.h>

void swap(int *a, int *b) {
    int t = *a;
    *a = *b;
    *b = t;
}

int find_max(const int *arr, int n, int *index_out) {
    int best = 0;
    for (int i = 1; i < n; i++) {
        if (arr[i] > arr[best]) best = i;
    }
    if (index_out) *index_out = best;
    return arr[best];
}

int main(void) {
    int x = 1, y = 2;
    swap(&x, &y);
    int a[] = {3, 9, 4};
    int idx;
    int m = find_max(a, 3, &idx);
    int m2 = find_max(a, 3, NULL);
    printf("%d %d | %d at %d | %d\n", x, y, m, idx, m2);
    return 0;
}
```

```text
▶ 2 1 | 9 at 1 | 9
```

`find_max` приймає необов'язковий out-параметр: якщо викликач передав `NULL`, індекс не записується. Це поширена ідіома в API на C.

## 6. Тип вказівника визначає, як читати пам'ять

Адреса — лише номер байта. Тип вказівника каже, **скільки** байтів читати при розіменуванні і **як** їх інтерпретувати. Ту саму адресу можна розглядати через різні типи:

```c
#include <stdio.h>

int main(void) {
    unsigned int x = 0x11223344;
    unsigned char *b = (unsigned char *)&x;
    printf("%#x\n", *b);
    for (int i = 0; i < 4; i++) printf("%02x ", b[i]);
    printf("\n");
    b[0] = 0xFF;
    printf("%#x\n", x);
    return 0;
}
```

```text
▶ 0x44
▶ 44 33 22 11 
▶ 0x112233ff
```

- `*b` читає **один** байт — молодший (`0x44`), бо ARM64 і x86 — little-endian: молодший байт за меншою адресою.
- Зміна `b[0]` змінила частину `x`.

Читати будь-який об'єкт як масив `unsigned char` (або `char`) стандарт дозволяє завжди. А от читати `float` через `int *` — порушення правила **strict aliasing** (об'єкт можна читати лише через вказівник сумісного типу або через `char *`), і оптимізатор має право згенерувати «неправильний» код. Для перегляду байтів одного типу як іншого використовують `memcpy` (див. [03-data-types.md](03-data-types.md)).

Компілятор не дозволяє мовчки змішувати типи вказівників:

```c
#include <stdio.h>

int main(void) {
    double d = 1.0;
    int *p = &d;
    long *q = (long *)&d;
    printf("%d\n", p != NULL && q != NULL);
    return 0;
}
```

```text
⚠ рядок 5: incompatible pointer types initializing 'int *' with an expression of type 'double *' [-Wincompatible-pointer-types]
▶ 1
```

Неявне перетворення `double *` → `int *` дає попередження, явне приведення `(long *)` його вимикає — але не робить читання `*q` коректним.

## 7. Арифметика вказівників

Вказівник на елемент масиву можна зсувати:

| Вираз | Значення |
|---|---|
| `p + n` | вказівник на `n`-й елемент після `*p`; адреса зростає на `n * sizeof(*p)` байтів |
| `p - n` | на `n` елементів назад |
| `p++`, `p--`, `p += n` | зсув самого `p` |
| `q - p` | кількість **елементів** між вказівниками (тип `ptrdiff_t`), лише в межах одного масиву |
| `p < q`, `p == q` | порівняння позицій у межах одного масиву |
| `p + q` | помилка: додавати вказівники не можна |

```c
#include <stdio.h>

int main(void) {
    int a[5] = {10, 20, 30, 40, 50};
    int *p = a;
    int *q = &a[3];
    printf("%d %d %d\n", *p, *(p + 2), *(q - 1));
    printf("%td %td\n", q - p, p - q);
    printf("%td bytes\n", (char *)q - (char *)p);
    p += 4;
    printf("%d %d\n", *p, p > q);
    double ds[3];
    double *dp = ds;
    printf("%td\n", (char *)(dp + 1) - (char *)dp);
    return 0;
}
```

```text
▶ 10 30 30
▶ 3 -3
▶ 12 bytes
▶ 50 1
▶ 8
```

`q - p` = 3 (елементи), хоча між адресами 12 байтів. `dp + 1` зсунувся на 8 байтів — розмір `double`. Саме тому вказівник має тип: без нього неможлива арифметика.

### 7.1. Межі: «на один за кінцем»

Вказівник можна обчислити на будь-який елемент масиву **і на позицію одразу за останнім** (one past the end). Розіменовувати позицію за кінцем не можна, але порівнювати з нею — можна. Обчислення вказівника далі цих меж — UB навіть без розіменування.

```c
#include <stdio.h>

int main(void) {
    int a[4] = {1, 2, 3, 4};
    int sum = 0;
    for (int *p = a; p != a + 4; p++) sum += *p;
    printf("%d\n", sum);
    int *end = a + 4;
    for (int *p = end; p != a;) {
        --p;
        printf("%d ", *p);
    }
    printf("\n");
    return 0;
}
```

```text
▶ 10
▶ 4 3 2 1 
```

Ідіома `[begin, end)`: `end` — позиція за кінцем. Зворотний обхід зменшує вказівник **перед** розіменуванням, щоб ніколи не обчислювати `a - 1` (це було б UB).

Вихід за межі санітайзер ловить:

```c
#include <stdio.h>

int main(void) {
    int a[3] = {1, 2, 3};
    int *p = a + 3;
    printf("%d\n", *p);
    return 0;
}
```

```text
💥 рядок 6: AddressSanitizer: stack-buffer-overflow
```

## 8. Вказівники і масиви

Масив — не вказівник, але в більшості виразів ім'я масиву **перетворюється** (decay) на вказівник на перший елемент. Звідси:

- `a[i]` визначено як `*(a + i)`;
- `int *p = a;` — те саме, що `int *p = &a[0];`;
- `p[i]` працює для будь-якого вказівника.

Винятки, де масив не перетворюється: `sizeof a`, `&a` (вказівник на весь масив, тип `int (*)[N]`), і ініціалізація масиву рядковим літералом. Повний розбір — у [08-arrays.md](08-arrays.md).

```c
#include <stdio.h>

int main(void) {
    int a[4] = {1, 2, 3, 4};
    int *p = a;
    printf("%zu %zu\n", sizeof a, sizeof p);
    printf("%d %d %d %d\n", a[2], *(a + 2), p[2], *(p + 2));
    printf("%d %d\n", (void *)&a == (void *)a, (void *)(&a + 1) == (void *)(a + 4));
    return 0;
}
```

```text
▶ 16 8
▶ 3 3 3 3
▶ 1 1
```

`&a` і `a` мають однакову адресу, але різні типи: `&a + 1` зсувається на весь масив (16 байтів), `a + 1` — на один елемент.

## 9. `void *` — універсальний вказівник

`void *` може зберігати адресу об'єкта будь-якого типу. Перетворення `T *` ↔ `void *` у C неявні (у C++ — ні). Але `void *` не можна розіменувати і (за стандартом) з ним не можна робити арифметику: невідомо, скільки байтів читати і на скільки зсуватись.

Звідси його роль — **узагальнений код**: `malloc` повертає `void *`, `memcpy`/`memset` приймають `void *`, `qsort` передає компаратору `const void *`.

```c
#include <stdio.h>
#include <string.h>

void swap_any(void *a, void *b, size_t size) {
    unsigned char tmp[64];
    memcpy(tmp, a, size);
    memcpy(a, b, size);
    memcpy(b, tmp, size);
}

void print_bytes(const void *data, size_t n) {
    const unsigned char *p = data;
    for (size_t i = 0; i < n; i++) printf("%02x", p[i]);
    printf("\n");
}

int main(void) {
    int x = 1, y = 2;
    double d1 = 1.5, d2 = -2.0;
    swap_any(&x, &y, sizeof x);
    swap_any(&d1, &d2, sizeof d1);
    printf("%d %d %.1f %.1f\n", x, y, d1, d2);
    short s = 0x0102;
    print_bytes(&s, sizeof s);
    return 0;
}
```

```text
▶ 2 1 -2.0 1.5
▶ 0201
```

Щоб працювати з байтами за `void *`, його перетворюють на `unsigned char *`. `swap_any` обмежена 64 байтами буфера — у справжньому коді розмір перевіряють або виділяють буфер динамічно.

```c
int main(void) {
    int x = 5;
    void *v = &x;
    int y = *v;
    return y;
}
```

```text
⚠ рядок 4: ISO C does not allow indirection on operand of type 'void *' [-Wvoid-ptr-dereference]
✗ рядок 4: initializing 'int' with an expression of incompatible type 'void'
```

## 10. `const` і вказівники

`const` може стосуватися або даних, на які вказує вказівник, або самого вказівника. Читайте оголошення **справа наліво** від імені:

| Оголошення | Читання | Змінити `*p`? | Змінити `p`? |
|---|---|---|---|
| `int *p` | p — вказівник на int | так | так |
| `const int *p` (= `int const *p`) | p — вказівник на const int | **ні** | так |
| `int *const p` | p — const-вказівник на int | так | **ні** |
| `const int *const p` | const-вказівник на const int | ні | ні |

```c
int main(void) {
    int a = 1, b = 2;
    const int *p1 = &a;
    p1 = &b;
    *p1 = 10;
    int *const p2 = &a;
    *p2 = 10;
    p2 = &b;
    const int *const p3 = &a;
    *p3 = 1;
    p3 = &b;
    return 0;
}
```

```text
✗ рядок 5: read-only variable is not assignable
✗ рядок 8: cannot assign to variable 'p2' with const-qualified type 'int *const'
✗ рядок 10: read-only variable is not assignable
✗ рядок 11: cannot assign to variable 'p3' with const-qualified type 'const int *const'
```

`const int *` не означає, що об'єкт незмінний взагалі: `a` можна змінити напряму, просто не через `p1`. Це «вікно лише для читання».

Перетворення **додає** `const` неявно (`int *` → `const int *` — безпечно). **Прибирає** — з попередженням, бо дає змогу змінити те, що обіцяли не змінювати:

```c
#include <stdio.h>

int main(void) {
    int x = 1;
    const int *ro = &x;
    int *rw = ro;
    *rw = 2;
    printf("%d\n", x);
    return 0;
}
```

```text
⚠ рядок 6: initializing 'int *' with an expression of type 'const int *' discards qualifiers [-Wincompatible-pointer-types-discards-qualifiers]
▶ 2
```

Тут це спрацювало, бо сам `x` не `const`. Якби об'єкт був оголошений `const int x`, запис через `rw` був би UB.

Рядкові літерали в C мають тип `char[N]` (не `const`!), але змінювати їх — UB. Тому для них завжди пишуть `const char *s = "…"`.

## 11. Вказівник на вказівник

Змінна-вказівник теж має адресу. `int **pp` — вказівник на вказівник на `int`.

```c
#include <stdio.h>

int main(void) {
    int x = 5;
    int *p = &x;
    int **pp = &p;
    printf("%d %d %d\n", x, *p, **pp);
    **pp = 7;
    int y = 99;
    *pp = &y;
    printf("%d %d %d\n", x, *p, **pp);
    return 0;
}
```

```text
▶ 5 5 5
▶ 7 99 99
```

`**pp = 7` змінює `x`; `*pp = &y` змінює **сам `p`** — тепер він вказує на `y`.

Навіщо це потрібно:

1. **Функція, що змінює вказівник викликача** — виділяє пам'ять, переставляє голову списку, просуває курсор (`strtol` повертає кінець числа через `char **endptr`).
2. **Масиви рядків**: `char *argv[]` у параметрі — це `char **argv`.
3. **Динамічні двовимірні масиви**: масив вказівників на рядки.

```c
#include <stdio.h>
#include <stdlib.h>

int make_array(int **out, int n) {
    int *a = malloc(n * sizeof *a);
    if (!a) return -1;
    for (int i = 0; i < n; i++) a[i] = i * i;
    *out = a;
    return 0;
}

int main(void) {
    int *arr = NULL;
    if (make_array(&arr, 5) == 0) {
        for (int i = 0; i < 5; i++) printf("%d ", arr[i]);
        printf("\n");
        free(arr);
    }
    return 0;
}
```

```text
▶ 0 1 4 9 16 
```

`make_array` отримує адресу змінної `arr` і записує в неї вказівник на виділену пам'ять. З параметром `int *out` функція змінила б лише свою копію.

## 12. Висячі вказівники

**Висячий вказівник** (dangling pointer) містить адресу об'єкта, час життя якого закінчився. Звертання через нього — UB. Три головні джерела:

1. адреса локальної змінної після виходу з функції або блоку;
2. вказівник після `free`;
3. вказівник на старий буфер після `realloc` (якщо блок переїхав).

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *p = malloc(4 * sizeof *p);
    p[0] = 1;
    int *alias = p;
    free(p);
    p = NULL;
    printf("%d\n", alias[0]);
    return 0;
}
```

```text
💥 рядок 10: AddressSanitizer: heap-use-after-free
```

`p = NULL` після `free` захищає лише сам `p`; копія `alias` залишилась висячою. Тому важливо розуміти, **хто володіє** пам'яттю і скільки існує вказівників на неї (див. [10-dynamic-memory.md](10-dynamic-memory.md)).

Висячий вказівник на змінну з блоку:

```c
#include <stdio.h>

int main(void) {
    int *p;
    {
        int inner = 42;
        p = &inner;
    }
    printf("%d\n", *p);
    return 0;
}
```

```text
💥 рядок 9: AddressSanitizer: stack-use-after-scope
```

## 13. Вказівники на структури: `->`

Для доступу до поля через вказівник замість `(*p).field` пишуть `p->field`:

```c
#include <stdio.h>

struct Account {
    char owner[16];
    long balance;
};

void deposit(struct Account *acc, long amount) {
    acc->balance += amount;
}

int main(void) {
    struct Account a = {"Ann", 100};
    struct Account *p = &a;
    deposit(p, 50);
    printf("%s %ld %ld\n", p->owner, (*p).balance, a.balance);
    return 0;
}
```

```text
▶ Ann 150 150
```

Дужки в `(*p).balance` обов'язкові: `.` має вищий пріоритет за `*`, і `*p.balance` означало б `*(p.balance)`. Детально про структури — в [11-structs-unions-enums.md](11-structs-unions-enums.md).

## 14. Вказівники на функції — коротко

Функція теж має адресу. Вказівник на функцію дозволяє передати «поведінку» як параметр:

```c
#include <stdio.h>

int add(int a, int b) { return a + b; }
int mul(int a, int b) { return a * b; }

int apply(int (*op)(int, int), int x, int y) {
    return op(x, y);
}

int main(void) {
    printf("%d %d\n", apply(add, 3, 4), apply(mul, 3, 4));
    return 0;
}
```

```text
▶ 7 12
```

`int (*op)(int, int)` — «`op` — вказівник на функцію, що приймає два `int` і повертає `int`». Розбір складних оголошень і колбеків — у [12-function-pointers-and-declarations.md](12-function-pointers-and-declarations.md).

## 15. Вказівники і цілі числа

- Вказівник можна перетворити на ціле і назад: для цього є `intptr_t`/`uintptr_t` з `<stdint.h>`. Використовують для хешування адрес, перевірки вирівнювання, низькорівневого коду.
- Різниця вказівників має тип `ptrdiff_t` (`%td`).
- Константа 0 у контексті вказівника — нульовий вказівник; будь-яке інше ціле — потребує явного приведення і в загальному випадку дає непереносний результат.

```c
#include <stdio.h>
#include <stdint.h>

int main(void) {
    double arr[4];
    uintptr_t a0 = (uintptr_t)&arr[0];
    uintptr_t a1 = (uintptr_t)&arr[1];
    printf("%lu %d\n", (unsigned long)(a1 - a0), (int)(a0 % _Alignof(double)));
    int *p = 0;
    printf("%d\n", p == NULL);
    return 0;
}
```

```text
▶ 8 0
▶ 1
```

## 16. `restrict`

`T *restrict p` (C99) — обіцянка компілятору: доки існує `p`, до об'єкта, на який він вказує, звертаються лише через `p` (і похідні від нього вказівники). Це дає змогу оптимізувати (не перечитувати пам'ять після запису через інший вказівник). Стандартна бібліотека використовує `restrict` у `memcpy(void *restrict dst, const void *restrict src, size_t n)` — тому `memcpy` з областями, що перекриваються, — UB, а для них існує `memmove`.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char a[] = "abcdef";
    memmove(a + 2, a, 4);
    printf("%s\n", a);
    return 0;
}
```

```text
▶ ababcd
```

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Коробки і стрілки** | змінна — коробка; вказівник — коробка, в якій лежить стрілка на іншу коробку; `*p` — пройти по стрілці; `p = &y` — перевісити стрілку |
| **Номер будинку** | адреса — номер будинку на вулиці-пам'яті; вказівник — папірець з номером; копія папірця веде до того самого будинку |
| **Типізоване вікно** | вказівник = адреса + тип; тип визначає ширину вікна (скільки байтів бачимо) і крок зсуву (`p + 1`) |
| **Регістр з адресою** | у машинному коді вказівник — ціле в регістрі; `*p` — інструкція `ldr`/`str` за цією адресою; `p + 1` для `int *` — додавання 4 |

**Ключовий приклад:** вставка на початок зв'язного списку. Чому функції потрібен `Node **`?

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct Node {
    int value;
    struct Node *next;
} Node;

void push_front_wrong(Node *head, int v) {
    Node *n = malloc(sizeof *n);
    n->value = v;
    n->next = head;
    head = n;
}

void push_front(Node **head, int v) {
    Node *n = malloc(sizeof *n);
    n->value = v;
    n->next = *head;
    *head = n;
}

void print_free(Node *head) {
    while (head) {
        Node *next = head->next;
        printf("%d ", head->value);
        free(head);
        head = next;
    }
    printf("\n");
}

int main(void) {
    Node *list = NULL;
    push_front(&list, 3);
    push_front(&list, 2);
    push_front(&list, 1);
    print_free(list);
    Node *other = NULL;
    push_front_wrong(other, 5);
    printf("%s\n", other == NULL ? "still empty (and leaked a node)" : "changed");
    return 0;
}
```

```text
▶ 1 2 3 
▶ still empty (and leaked a node)
```

1. **Коробки і стрілки.** `list` — коробка зі стрілкою на перший вузол (спершу — порожня, `NULL`). Щоб додати вузол на початок, треба **перевісити стрілку в коробці `list`**. `push_front_wrong` отримує копію коробки і перевішує стрілку в копії. `push_front` отримує стрілку на саму коробку `list` (`&list`) і через неї змінює вміст.
2. **Номер будинку.** `head` у `push_front_wrong` — копія папірця з номером першого будинку. Записати на копії новий номер — нічого не змінить на оригіналі. `Node **head` — це папірець з адресою місця, де зберігається оригінальний папірець.
3. **Типізоване вікно.** `*head` має тип `Node *` — ми читаємо і пишемо 8 байтів змінної `list`. `**head` мав би тип `Node` — це вже вузол.
4. **Регістри.** У `push_front` в регістрі `x0` лежить адреса змінної `list` у кадрі `main`; інструкція `str` записує туди адресу нового вузла. У `push_front_wrong` у `x0` лежить значення `list` (`NULL`), і запис нової адреси йде лише в локальну змінну, яка зникає разом з кадром — виділений вузол стає недосяжним (витік).

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `int *a, b;` вважаючи `b` вказівником | `b` — `int` | одна змінна на рядок або `int *a, *b;` |
| Розіменування неініціалізованого вказівника | UB, псування пам'яті | ініціалізувати адресою або `NULL` |
| Розіменування `NULL` без перевірки | падіння | `if (p)` для вказівників, що можуть бути нульовими |
| `*p++` замість `(*p)++` | зсувається вказівник | дужки |
| Повернення адреси локальної змінної | висячий вказівник | `static`, буфер викликача, `malloc` |
| Використання після `free` | UB, вразливості | `p = NULL`; одна «власна» копія вказівника |
| Арифметика за межі масиву (крім «один за кінцем») | UB навіть без розіменування | `[begin, end)` |
| `q - p` для вказівників з різних масивів | UB | лише в межах одного масиву |
| `sizeof p` замість `sizeof *p` | розмір вказівника (8) | `malloc(n * sizeof *p)` |
| Розіменування `void *` | помилка компіляції | привести до конкретного типу |
| Читання `float` через `int *` | порушення strict aliasing | `memcpy` або `unsigned char *` |
| Функція змінює `T *` замість `T **` | зміни не видно викликачу | передавати `&ptr` |
| `memcpy` для областей, що перекриваються | UB | `memmove` |

## Шпаргалка

```c
int x = 5;
int *p = &x;
*p = 6;
int **pp = &p;
**pp = 7;
const int *ro = &x;
int *const fixed = &x;
void *any = &x;
int *back = any;
int a[4];
int *it = a;
int *end = a + 4;
ptrdiff_t n = end - it;
struct S *s;
s->field;
int (*fn)(int, int) = add;
```

- `&x` — адреса, `*p` — об'єкт за адресою; `*&x == x`.
- `p + n` зсуває на `n * sizeof *p` байтів; `q - p` — кількість елементів.
- Дозволені позиції: елементи масиву і одна за кінцем; розіменовувати — лише елементи.
- `void *` — будь-яка адреса, без `*` і арифметики.
- Читати `const` справа наліво: `const int *` — дані незмінні; `int *const` — вказівник незмінний.
- Щоб функція змінила вказівник — `T **`.
- Після `free` — `p = NULL`; не повертати адреси локальних змінних.

---

## Задачі для закріплення

### Рівень 1. `&` і `*`

**1.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = 3;
    int *p = &a;
    *p = *p * 4;
    printf("%d %d\n", a, *p + 1);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = 1, b = 2;
    int *p = &a, *q = &b;
    *p = *q;
    *q = 10;
    p = q;
    *p += 1;
    printf("%d %d\n", a, b);
    return 0;
}
```

**3.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int *a, b;
    double *c;
    char *d;
    printf("%zu %zu %zu %zu\n", sizeof a, sizeof b, sizeof c, sizeof d);
    return 0;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 5;
    int *p = &x;
    int y = (*p)++;
    int z = ++*p;
    printf("%d %d %d\n", x, y, z);
    return 0;
}
```

**5.** Що скаже компілятор?

```c
int main(void) {
    int x = 1;
    int *p = x;
    return *p;
}
```

**6.** Що скаже компілятор?

```c
int main(void) {
    int x = 1;
    int *p;
    *p = x;
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = 1, b = 2, c = 3;
    int *arr[3] = {&a, &b, &c};
    for (int i = 0; i < 3; i++) *arr[i] *= 10;
    *arr[0] = *arr[1] + *arr[2];
    printf("%d %d %d\n", a, b, c);
    return 0;
}
```

### Рівень 2. `NULL` і вказівники в функціях

**8.** Що виведе програма?

```c
#include <stdio.h>

int safe_get(const int *p, int fallback) {
    return p ? *p : fallback;
}

int main(void) {
    int v = 7;
    printf("%d %d\n", safe_get(&v, -1), safe_get(NULL, -1));
    return 0;
}
```

**9.** Що повідомить санітайзер?

```c
#include <stdio.h>

int length(const char *s) {
    int n = 0;
    while (s[n]) n++;
    return n;
}

int main(void) {
    printf("%d\n", length("abc"));
    printf("%d\n", length(NULL));
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>

void set_min_max(int a, int b, int *mn, int *mx) {
    if (mn) *mn = a < b ? a : b;
    if (mx) *mx = a < b ? b : a;
}

int main(void) {
    int lo = 0, hi = 0;
    set_min_max(9, 4, &lo, &hi);
    printf("%d %d ", lo, hi);
    set_min_max(1, 2, NULL, &hi);
    printf("%d %d\n", lo, hi);
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>

void rotate3(int *a, int *b, int *c) {
    int t = *a;
    *a = *b;
    *b = *c;
    *c = t;
}

int main(void) {
    int x = 1, y = 2, z = 3;
    rotate3(&x, &y, &z);
    rotate3(&x, &y, &z);
    printf("%d %d %d\n", x, y, z);
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>

void swap(int *a, int *b) {
    int t = *a;
    *a = *b;
    *b = t;
}

int main(void) {
    int v = 5;
    swap(&v, &v);
    int a[] = {1, 2, 3};
    swap(&a[0], &a[2]);
    printf("%d %d %d %d\n", v, a[0], a[1], a[2]);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

int *larger(int *a, int *b) {
    return *a >= *b ? a : b;
}

int main(void) {
    int x = 3, y = 8;
    *larger(&x, &y) = 0;
    printf("%d %d\n", x, y);
    return 0;
}
```

### Рівень 3. Типи вказівників і байти

**14.** Що виведе програма (little-endian)?

```c
#include <stdio.h>

int main(void) {
    unsigned int x = 0xAABBCCDD;
    unsigned char *b = (unsigned char *)&x;
    printf("%x %x\n", b[0], b[3]);
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    unsigned int x = 0;
    unsigned char *b = (unsigned char *)&x;
    b[1] = 1;
    b[3] = 2;
    printf("%u %#x\n", x, x);
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    short s[2] = {1, 2};
    unsigned char *c = (unsigned char *)s;
    printf("%d %d %d %d\n", c[0], c[1], c[2], c[3]);
    return 0;
}
```

**17.** Що скаже компілятор?

```c
int main(void) {
    char c = 'x';
    int *p = &c;
    return p != 0;
}
```

**18.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    float f = 1.0f;
    unsigned int bits;
    memcpy(&bits, &f, sizeof bits);
    printf("%#x\n", bits);
    return 0;
}
```

### Рівень 4. Арифметика вказівників

**19.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {5, 10, 15, 20, 25};
    int *p = a + 1;
    printf("%d %d %d %td\n", *p, p[2], *(p - 1), (a + 4) - p);
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[4];
    double d[4];
    char c[4];
    printf("%td %td %td\n", (char *)(a + 3) - (char *)a, (char *)(d + 3) - (char *)d, (c + 3) - c);
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {1, 2, 3, 4, 5, 6};
    int *p = a, *q = a + 5;
    while (p < q) {
        int t = *p;
        *p++ = *q;
        *q-- = t;
    }
    for (int i = 0; i < 6; i++) printf("%d", a[i]);
    printf("\n");
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    const char *s = "programming";
    const char *p = s;
    while (*p && *p != 'g') p++;
    printf("%td %s\n", p - s, p);
    return 0;
}
```

**23.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {3, 1, 4, 1, 5};
    int *begin = a, *end = a + 5;
    int count = 0;
    for (int *it = begin; it != end; ++it) {
        if (*it == 1) count++;
    }
    printf("%d %td\n", count, end - begin);
    return 0;
}
```

**24.** Що скаже компілятор?

```c
int main(void) {
    int a[3];
    int *p = a, *q = a + 2;
    int *r = p + q;
    return r != 0;
}
```

**25.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int a[4] = {1, 2, 3, 4};
    int sum = 0;
    for (int *p = a; p <= a + 4; p++) sum += *p;
    printf("%d\n", sum);
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int m[2][3] = {{1, 2, 3}, {4, 5, 6}};
    int *flat = &m[0][0];
    printf("%d %d %d\n", flat[4], *(flat + 2), *(*(m + 1) + 2));
    return 0;
}
```

### Рівень 5. `void *` і `const`

**27.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int a[5] = {1, 2, 3, 4, 5};
    void *v = a;
    int *p = v;
    memset(v, 0, 2 * sizeof(int));
    printf("%d %d %d\n", p[0], p[1], p[2]);
    return 0;
}
```

**28.** Що скаже компілятор?

```c
int main(void) {
    int x = 5;
    void *v = &x;
    return *v + 1;
}
```

**29.** Що виведе програма?

```c
#include <stdio.h>

int sum_bytes(const void *data, int n) {
    const unsigned char *b = data;
    int s = 0;
    for (int i = 0; i < n; i++) s += b[i];
    return s;
}

int main(void) {
    int x = 0x01020304;
    char str[] = "AB";
    printf("%d %d\n", sum_bytes(&x, 4), sum_bytes(str, 2));
    return 0;
}
```

**30.** Які рядки не скомпілюються?

```c
int main(void) {
    int a = 1, b = 2;
    const int *p = &a;
    int *const q = &a;
    p = &b;
    *p = 3;
    *q = 4;
    q = &b;
    return a;
}
```

**31.** Що скаже компілятор?

```c
#include <stdio.h>

void upcase_first(char *s) {
    if (s[0] >= 'a' && s[0] <= 'z') s[0] -= 32;
}

int main(void) {
    const char *greeting = "hello";
    char buf[] = "world";
    upcase_first(buf);
    upcase_first(greeting);
    printf("%s\n", buf);
    return 0;
}
```

**32.** Прочитайте кожне оголошення словами: `const char *a;`, `char *const b;`, `char const *const c;`, `const char **d;`, `char *const *e;`.

**33.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 10;
    const int *view = &x;
    x = 20;
    printf("%d\n", *view);
    return 0;
}
```

### Рівень 6. Вказівник на вказівник і висячі вказівники

**34.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = 1, b = 2;
    int *p = &a;
    int **pp = &p;
    *pp = &b;
    **pp += 5;
    printf("%d %d %d\n", a, b, *p);
    return 0;
}
```

**35.** Що виведе програма?

```c
#include <stdio.h>

void advance(const char **cursor, int n) {
    *cursor += n;
}

int main(void) {
    const char *s = "abcdefgh";
    const char *cur = s;
    advance(&cur, 3);
    advance(&cur, 2);
    printf("%s %td\n", cur, cur - s);
    return 0;
}
```

**36.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char *words[] = {"alpha", "beta", "gamma"};
    char **w = words;
    printf("%s %c %c %s\n", *w, **w, *(*(w + 2) + 1), w[1] + 2);
    return 0;
}
```

**37.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    long v = strtol("123abc", NULL, 10);
    char *end;
    long w = strtol("  42 rest", &end, 10);
    printf("%ld %ld [%s]\n", v, w, end);
    return 0;
}
```

**38.** Що повідомить санітайзер?

```c
#include <stdlib.h>
#include <stdio.h>

int main(void) {
    int *a = malloc(2 * sizeof *a);
    a[0] = 1;
    int *b = realloc(a, 1000 * sizeof *b);
    b[1] = 2;
    printf("%d\n", a[0]);
    free(b);
    return 0;
}
```

**39.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int *saved = NULL;
    for (int i = 0; i < 2; i++) {
        int square = i * i;
        if (i == 1) saved = &square;
    }
    printf("%d\n", *saved);
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

void reset_and_free(int **pp) {
    free(*pp);
    *pp = NULL;
}

int main(void) {
    int *p = malloc(sizeof *p);
    *p = 9;
    reset_and_free(&p);
    reset_and_free(&p);
    printf("%s\n", p == NULL ? "null" : "dangling");
    return 0;
}
```

### Рівень 7. Розуміння

**41.** Чому вказівник має тип, якщо адреса — це просто число?

**42.** Чим відрізняються `int *p[5]` і `int (*p)[5]`?

**43.** Що таке висячий вказівник і назвіть три способи його отримати.

**44.** Чому `memcpy` не можна використовувати для областей, що перекриваються, а `memmove` можна?

### Рівень 8. Напишіть самі

**45.** Напишіть функцію `void reverse(int *begin, int *end)`, що розвертає елементи в напіввідкритому інтервалі `[begin, end)` за допомогою двох вказівників.

**46.** Напишіть функцію `size_t my_strlen(const char *s)` лише з арифметикою вказівників (без індексів).

**47.** Напишіть функцію `int *find(int *begin, int *end, int value)`, що повертає вказівник на перше входження або `end`, якщо не знайдено.

**48.** Напишіть функцію `void swap_ptrs(int **a, int **b)`, що обмінює два вказівники (а не значення, на які вони вказують).

**49.** Напишіть функцію `int remove_value(int *a, int n, int value)`, що прибирає всі входження `value`, зсуваючи решту елементів уперед (порядок зберігається), і повертає нову довжину. Використайте два вказівники: «читання» і «запис».

**50.** Напишіть функцію `void split_name(char *full, char **first, char **last)`, яка ділить рядок `"First Last"` на два слова на місці: замінює пробіл на `'\0'` і записує вказівники на початок кожного слова. Якщо пробілу немає, `*last` має вказувати на порожній рядок у кінці.

### Відповіді

1. `12 13`
2. `2 11`
3. `8 4 8 8`
4. `7 5 7`
5. Помилка компіляції в рядку 3: `incompatible integer to pointer conversion initializing 'int *' with an expression of type 'int'; take the address with & [-Wint-conversion]`
6. Попередження в рядку 4: `variable 'p' is uninitialized when used here [-Wuninitialized]`
7. `50 20 30`
8. `7 -1`
9. Під санітайзером в рядку 5: `runtime error: load of null pointer of type 'const char'`; під санітайзером в рядку 5: `AddressSanitizer: SEGV`. Розіменування `NULL` — UB; на macOS ASan повідомляє `SEGV on unknown address 0x000000000000`.
10. `4 9 4 2`
11. `3 1 2`
12. `5 3 2 1`
13. `3 0`. Функція повертає вказівник, тож `*larger(...)` — lvalue, і йому можна присвоїти.
14. `dd aa`
15. `33554688 0x2000100`
16. `1 0 2 0`
17. Попередження в рядку 3: `incompatible pointer types initializing 'int *' with an expression of type 'char *' [-Wincompatible-pointer-types]`
18. `0x3f800000`. 1.0f в IEEE 754: знак 0, експонента 127 (`0x7F`), мантиса 0 — разом `0x3F800000`. `memcpy` — коректний спосіб побачити біти, на відміну від `*(unsigned *)&f`.
19. `10 20 5 3`
20. `12 24 3`
21. `654321`
22. `3 gramming`
23. `2 5`
24. Помилка компіляції в рядку 4: `invalid operands to binary expression ('int *' and 'int *')`
25. Під санітайзером в рядку 6: `AddressSanitizer: stack-buffer-overflow`
26. `5 3 6`. Двовимірний масив лежить у пам'яті рядок за рядком, тому `flat[4]` — другий елемент другого рядка. `*(m + 1)` — другий рядок (масив з 3 `int`), що перетворюється на вказівник на його перший елемент.
27. `0 0 3`
28. Попередження в рядку 4: `ISO C does not allow indirection on operand of type 'void *' [-Wvoid-ptr-dereference]`; помилка компіляції в рядку 4: `invalid operands to binary expression ('void' and 'int')`
29. `10 131`
30. Помилка компіляції в рядку 6: `read-only variable is not assignable`; помилка компіляції в рядку 8: `cannot assign to variable 'q' with const-qualified type 'int *const'`
31. Попередження в рядку 11: `passing 'const char *' to parameter of type 'char *' discards qualifiers [-Wincompatible-pointer-types-discards-qualifiers]`; програма падає з сигналом SIGBUS. Передача `const char *` у параметр `char *` прибирає `const`. Тут виконання ще й зламалося б: рядковий літерал лежить у пам'яті лише для читання — спроба запису призвела б до падіння. Саме тому друк після цього виклику не з'явився.
32. `a` — вказівник на константний `char` (символи не змінювати, `a` можна перевісити). `b` — константний вказівник на `char` (символи змінювати можна, `b` — ні). `c` — константний вказівник на константний `char`. `d` — вказівник на вказівник на константний `char` (можна змінити `*d` — перевісити внутрішній вказівник, не можна змінити `**d`). `e` — вказівник на константний вказівник на `char` (`*e` змінити не можна, `**e` — можна, `e` — можна).
33. `20`. `const int *` забороняє змінювати об'єкт через цей вказівник, але не робить сам об'єкт незмінним.
34. `1 7 7`
35. `fgh 5`
36. `alpha a a ta`
37. `123 42 [ rest]`. `strtol` записує в `*end` вказівник на перший непрочитаний символ — для цього їй і потрібен `char **`.
38. Під санітайзером в рядку 9: `AddressSanitizer: heap-use-after-free`. Після `realloc`, що переніс блок, старий вказівник `a` висячий; використовувати треба лише результат `realloc`.
39. Під санітайзером в рядку 9: `AddressSanitizer: stack-use-after-scope`
40. `null`. `free(NULL)` нічого не робить, тому функція, що обнуляє вказівник, захищає від подвійного звільнення через цей самий вказівник.
41. Тип потрібен для двох речей: розіменування (скільки байтів читати/писати і як їх інтерпретувати — `int`, `double`, структура) і арифметики (`p + 1` зсуває на `sizeof(*p)` байтів). Крім того, тип дає компілятору перевіряти коректність: не можна випадково передати `double *` туди, де очікують `int *`.
42. `int *p[5]` — масив з 5 вказівників на `int` (`[]` має вищий пріоритет за `*`). `int (*p)[5]` — один вказівник на масив з 5 `int`; `p + 1` зсуває на 20 байтів, `(*p)[i]` — елемент масиву. Такий тип має вираз `&arr` для `int arr[5]` і рядок двовимірного масиву `int m[N][5]`.
43. Вказівник на об'єкт, час життя якого закінчився; його розіменування — UB. Способи: повернути з функції адресу локальної змінної (або зберегти адресу змінної з блоку, що закінчився); використати вказівник після `free`; використати старий вказівник після `realloc`, що перемістив блок. Також: вказівник на елемент динамічного масиву після його перевиділення.
44. `memcpy` оголошена з `restrict`-параметрами: реалізація може копіювати в будь-якому порядку (блоками, з кінця), вважаючи, що джерело і призначення не перетинаються; при перекритті копія зіпсує ще не скопійовані дані — це UB. `memmove` гарантує результат «ніби через тимчасовий буфер»: обирає напрямок копіювання так, щоб перекриття не шкодило.
45. Один з розв'язків:

   ```c
   void reverse(int *begin, int *end) {
       while (begin < end) {
           --end;
           int t = *begin;
           *begin = *end;
           *end = t;
           ++begin;
       }
   }
   ```

46. Один з розв'язків:

   ```c
   #include <stddef.h>
   
   size_t my_strlen(const char *s) {
       const char *p = s;
       while (*p) p++;
       return (size_t)(p - s);
   }
   ```

47. Один з розв'язків:

   ```c
   int *find(int *begin, int *end, int value) {
       for (; begin != end; ++begin) {
           if (*begin == value) return begin;
       }
       return end;
   }
   ```

48. Один з розв'язків:

   ```c
   void swap_ptrs(int **a, int **b) {
       int *t = *a;
       *a = *b;
       *b = t;
   }
   ```

49. Один з розв'язків:

   ```c
   int remove_value(int *a, int n, int value) {
       int *write = a;
       for (int *read = a; read != a + n; ++read) {
           if (*read != value) *write++ = *read;
       }
       return (int)(write - a);
   }
   ```

50. Один з розв'язків:

   ```c
   void split_name(char *full, char **first, char **last) {
       *first = full;
       char *p = full;
       while (*p && *p != ' ') p++;
       if (*p == ' ') {
           *p = '\0';
           *last = p + 1;
       } else {
           *last = p;
       }
   }
   ```

