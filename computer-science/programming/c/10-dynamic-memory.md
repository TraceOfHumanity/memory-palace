# C: динамічна пам'ять

Локальні змінні живуть до кінця блоку, глобальні — весь час роботи програми, а розмір обох відомий під час компіляції. Коли розмір даних з'ясовується лише під час виконання (файл невідомої довжини, введення користувача, структура, що росте) або дані мають пережити функцію, що їх створила, — пам'ять беруть з **купи** (heap) функціями `malloc`, `calloc`, `realloc` і повертають `free`. Збирача сміття немає: за кожен виділений байт відповідає програміст. Ця нотатка — про устрій пам'яті процесу, функції виділення, володіння, типові помилки (витоки, use-after-free, подвійне звільнення) і стандартні прийоми: динамічний масив, що росте, двовимірні масиви, структури з даними в купі.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [07-pointers.md](07-pointers.md), [08-arrays.md](08-arrays.md), [09-strings.md](09-strings.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [14-scope-lifetime-linkage.md](14-scope-lifetime-linkage.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Пам'ять процесу

```text
високі адреси
┌───────────────────────┐
│ стек (stack)          │  локальні змінні, кадри викликів; росте вниз
│          ↓            │
│                       │
│          ↑            │
│ купа (heap)           │  malloc/free; росте вгору
├───────────────────────┤
│ .bss                  │  глобальні/static без ініціалізатора (нулі)
│ .data                 │  глобальні/static з ініціалізатором
│ .rodata               │  рядкові літерали, const-дані
│ .text                 │  машинний код
└───────────────────────┘
низькі адреси
```

| Область | Що там | Хто керує | Розмір |
|---|---|---|---|
| стек | локальні змінні, параметри | автоматично (вхід/вихід з функції) | малий: зазвичай 8 МБ |
| статична пам'ять | глобальні, `static`, літерали | завантажувач програми | фіксований під час компіляції |
| купа | те, що виділено `malloc` | програміст | обмежена лише пам'яттю системи |

```c
#include <stdio.h>
#include <stdlib.h>

int global_init = 1;
int global_zero;

int main(void) {
    int local = 2;
    static int st = 3;
    int *heap = malloc(sizeof *heap);
    const char *lit = "literal";
    *heap = 4;
    printf("%d %d %d %d %d %s\n", global_init, global_zero, local, st, *heap, lit);
    free(heap);
    return 0;
}
```

```text
▶ 1 0 2 3 4 literal
```

## 2. `malloc`, `calloc`, `realloc`, `free`

Усі оголошені в `<stdlib.h>`.

| Функція | Що робить | Вміст | При невдачі |
|---|---|---|---|
| `malloc(size)` | виділяє `size` байтів | **не ініціалізований** (сміття) | `NULL` |
| `calloc(n, size)` | виділяє `n * size` байтів | **нулі**; перевіряє переповнення множення | `NULL` |
| `realloc(p, size)` | змінює розмір блоку `p` | старі дані збережено (до меншого з розмірів), нова частина — сміття | `NULL`, **старий блок цілий** |
| `free(p)` | повертає блок | — | `free(NULL)` нічого не робить |

### 2.1. `malloc`

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    size_t n = 5;
    int *a = malloc(n * sizeof *a);
    if (a == NULL) {
        fprintf(stderr, "out of memory\n");
        return 1;
    }
    for (size_t i = 0; i < n; i++) a[i] = (int)(i * 10);
    for (size_t i = 0; i < n; i++) printf("%d ", a[i]);
    printf("\n");
    free(a);
    return 0;
}
```

```text
▶ 0 10 20 30 40 
```

Правила:

1. **Розмір через `sizeof *p`**: `malloc(n * sizeof *a)` — тип береться з самого вказівника, і при зміні типу `a` вираз лишається правильним.
2. **Перевіряти на `NULL`.** На сучасних системах `malloc` рідко повертає `NULL` для малих розмірів, але для великих або при обмеженнях пам'яті — повертає.
3. **У C не приводити результат**: `int *a = (int *)malloc(…)` не потрібне (`void *` перетворюється неявно) і може приховати відсутність `#include <stdlib.h>`. У C++ приведення обов'язкове.
4. Кожному `malloc` — рівно один `free`.

### 2.2. `calloc`

```c
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>

int main(void) {
    int *zeros = calloc(4, sizeof *zeros);
    printf("%d %d\n", zeros[0], zeros[3]);
    free(zeros);
    size_t huge = SIZE_MAX / 2;
    void *p = calloc(huge, 4);
    printf("%s\n", p == NULL ? "calloc refused overflow" : "?");
    return 0;
}
```

```text
▶ 0 0
▶ calloc refused overflow
```

`calloc(n, size)` перевіряє, чи `n * size` не переповнює `size_t`. З `malloc(n * size)` переповнення тихо дало б малий блок, і подальший запис вийшов би за межі — класична вразливість.

### 2.3. `realloc`

`realloc(p, new_size)`:

- може розширити блок на місці або виділити новий, скопіювати дані і звільнити старий — тому **після успіху старий вказівник використовувати не можна**;
- при невдачі повертає `NULL`, а старий блок **залишається виділеним**;
- `realloc(NULL, n)` = `malloc(n)`.

Звідси правильний шаблон — результат у тимчасову змінну:

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(2 * sizeof *a);
    a[0] = 1;
    a[1] = 2;
    int *tmp = realloc(a, 4 * sizeof *a);
    if (!tmp) {
        free(a);
        return 1;
    }
    a = tmp;
    a[2] = 3;
    a[3] = 4;
    for (int i = 0; i < 4; i++) printf("%d ", a[i]);
    printf("\n");
    free(a);
    return 0;
}
```

```text
▶ 1 2 3 4 
```

`a = realloc(a, n)` — помилка: при невдачі `a` стане `NULL`, і вказівник на старий блок буде втрачено (витік).

### 2.4. `free`

- Звільняти можна лише вказівник, отриманий від `malloc`/`calloc`/`realloc` (і ще не звільнений), або `NULL`.
- Не можна: адресу локальної змінної, вказівник у середину блоку, двічі той самий блок.
- `free` не змінює сам вказівник — він стає висячим. Ідіома: `free(p); p = NULL;`.

```c
#include <stdlib.h>

int main(void) {
    int *a = malloc(4 * sizeof *a);
    free(a + 1);
    return 0;
}
```

```text
💥 рядок 5: AddressSanitizer: attempting free on address which was not malloc()-ed
```

```c
#include <stdlib.h>

int main(void) {
    int x = 5;
    int *p = &x;
    free(p);
    return 0;
}
```

```text
💥 рядок 6: AddressSanitizer: attempting free on address which was not malloc()-ed
```

## 3. Помилки роботи з пам'яттю

| Помилка | Що відбувається | Як ловити |
|---|---|---|
| **Витік** (memory leak) | блок не звільнено, вказівник втрачено | LeakSanitizer (Linux), `valgrind`, `leaks` (macOS) |
| **Use-after-free** | доступ після `free` | ASan |
| **Подвійне звільнення** (double free) | `free` двічі | ASan; часто падіння в аллокаторі |
| **Переповнення купи** (heap overflow) | запис за межі блоку | ASan |
| **Читання неініціалізованої пам'яті** | `malloc` без запису | MSan (Linux), `valgrind` |
| **Невідповідний `free`** | `free` не-купи або середини блоку | ASan |

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *s = malloc(5);
    strcpy(s, "hello");
    printf("%s\n", s);
    free(s);
    return 0;
}
```

```text
💥 рядок 7: AddressSanitizer: heap-buffer-overflow
```

`"hello"` — 6 байтів з термінатором, а виділено 5.

```c
#include <stdlib.h>

int main(void) {
    int *p = malloc(sizeof *p);
    free(p);
    free(p);
    return 0;
}
```

```text
💥 рядок 6: AddressSanitizer: attempting double-free
```

**Витоки.** На macOS LeakSanitizer недоступний, тому витоки шукають утилітою `leaks`:

Файл `leak.c`:

```c
#include <stdlib.h>
#include <string.h>

char *make_name(void) {
    char *s = malloc(16);
    strcpy(s, "temporary");
    return s;
}

int main(void) {
    for (int i = 0; i < 3; i++) make_name();
    char *kept = make_name();
    free(kept);
    return 0;
}
```

```sh
clang -g leak.c -o leak
MallocStackLogging=1 leaks --atExit -- ./leak 2>/dev/null | grep -E '^Process [0-9]+: [0-9]+ leaks? for' | sed -E 's/^Process [0-9]+/Process/'
```

```text
$ clang -g leak.c -o leak
$ MallocStackLogging=1 leaks --atExit -- ./leak 2>/dev/null | grep -E '^Process [0-9]+: [0-9]+ leaks? for' | sed -E 's/^Process [0-9]+/Process/'
Process: 3 leaks for 96 total leaked bytes.
```

Три виклики `make_name()` без збереження результату дали три втрачені блоки (по 16 запитаних байтів, аллокатор округлив кожен до 32). На Linux те саме покаже `clang -fsanitize=address` (вбудований LeakSanitizer) або `valgrind --leak-check=full ./leak`.

Витік у короткій програмі, що завершується, не страшний — ОС звільнить усю пам'ять процесу. Небезпечні витоки в довгоживучих програмах (сервери, демони) і в циклах.

## 4. Володіння пам'яттю

Головне питання при роботі з купою: **хто звільнить цей блок?** Відповідь має бути однозначною в кожній точці програми. Типові домовленості:

| Патерн | Хто звільняє | Приклад |
|---|---|---|
| функція повертає новий об'єкт | викликач | `strdup`, `make_name` |
| пара «створити / знищити» | викликач через функцію-деструктор | `fopen`/`fclose`, `list_new`/`list_free` |
| функція заповнює буфер викликача | викликач (він і виділив) | `snprintf(buf, n, …)` |
| функція «позичає» вказівник | ніхто з них — власник десь вище | `strlen(const char *)` |
| передача володіння | той, кому передали | `list_push(list, item)` забирає `item` |

Документують це в коментарях до API і в назвах (`_new`/`_free`, `_create`/`_destroy`). Сигнатура теж підказує: `const T *` — позика лише для читання.

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    char *name;
    int *scores;
    size_t count;
} Student;

Student *student_new(const char *name, size_t count) {
    Student *s = malloc(sizeof *s);
    if (!s) return NULL;
    s->name = malloc(strlen(name) + 1);
    s->scores = calloc(count, sizeof *s->scores);
    if (!s->name || !s->scores) {
        free(s->name);
        free(s->scores);
        free(s);
        return NULL;
    }
    strcpy(s->name, name);
    s->count = count;
    return s;
}

void student_free(Student *s) {
    if (!s) return;
    free(s->name);
    free(s->scores);
    free(s);
}

int main(void) {
    Student *s = student_new("Ira", 3);
    s->scores[1] = 95;
    printf("%s %zu %d %d\n", s->name, s->count, s->scores[0], s->scores[1]);
    student_free(s);
    return 0;
}
```

```text
▶ Ira 3 0 95
```

- Об'єкт з вкладеними виділеннями звільняють у **зворотному** порядку: спершу поля, потім саму структуру (після `free(s)` звертатись до `s->name` вже не можна).
- `student_free(NULL)` безпечний — як і `free(NULL)`; це зручно для коду очищення.
- При частковій невдачі конструктор звільняє вже виділене (`free(NULL)` для того, що не вдалося виділити, нічого не робить).

## 5. Динамічний масив, що росте

Масив, у який додають елементи, — найпоширеніша структура на купі. Ідея: зберігати `data`, `len` (скільки використано) і `cap` (скільки виділено); при заповненні — збільшувати місткість **удвічі**. Тоді додавання в середньому O(1) (амортизовано).

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct {
    int *data;
    size_t len;
    size_t cap;
} IntVec;

int vec_push(IntVec *v, int x) {
    if (v->len == v->cap) {
        size_t new_cap = v->cap ? v->cap * 2 : 4;
        int *tmp = realloc(v->data, new_cap * sizeof *tmp);
        if (!tmp) return -1;
        v->data = tmp;
        v->cap = new_cap;
    }
    v->data[v->len++] = x;
    return 0;
}

void vec_free(IntVec *v) {
    free(v->data);
    v->data = NULL;
    v->len = v->cap = 0;
}

int main(void) {
    IntVec v = {0};
    size_t reallocs = 0, last_cap = 0;
    for (int i = 0; i < 100; i++) {
        vec_push(&v, i * i);
        if (v.cap != last_cap) {
            reallocs++;
            last_cap = v.cap;
        }
    }
    printf("len=%zu cap=%zu reallocs=%zu last=%d\n", v.len, v.cap, reallocs, v.data[99]);
    vec_free(&v);
    return 0;
}
```

```text
▶ len=100 cap=128 reallocs=6 last=9801
```

100 додавань — лише 6 перевиділень (місткість 4, 8, 16, 32, 64, 128). Якби місткість росла на 1, `realloc` викликався б 100 разів і щоразу міг би копіювати весь масив — O(n²).

**Пастка:** вказівник на елемент (`int *p = &v.data[3]`) стає висячим після наступного `vec_push`, що викликав `realloc`. Тому зберігають індекси, а не вказівники.

## 6. Двовимірні масиви на купі

Три способи:

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int rows = 3, cols = 4;

    int *flat = malloc(rows * cols * sizeof *flat);
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) flat[r * cols + c] = r * 10 + c;
    printf("%d ", flat[2 * cols + 3]);
    free(flat);

    int **jag = malloc(rows * sizeof *jag);
    for (int r = 0; r < rows; r++) {
        jag[r] = malloc(cols * sizeof *jag[r]);
        for (int c = 0; c < cols; c++) jag[r][c] = r * 10 + c;
    }
    printf("%d ", jag[2][3]);
    for (int r = 0; r < rows; r++) free(jag[r]);
    free(jag);

    int (*m)[cols] = malloc(rows * sizeof *m);
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) m[r][c] = r * 10 + c;
    printf("%d %zu\n", m[2][3], sizeof *m);
    free(m);
    return 0;
}
```

```text
▶ 23 23 23 16
```

| Спосіб | Виділень | Пам'ять | Доступ | Рядки різної довжини |
|---|---|---|---|---|
| плоский масив `a[r*cols + c]` | 1 | неперервна | ручна формула | ні |
| масив вказівників `int **` | rows + 1 | розкидана | `a[r][c]` | так |
| вказівник на VLA `int (*m)[cols]` | 1 | неперервна | `m[r][c]` | ні |

Масив вказівників зручний для «рваних» даних (рядки тексту різної довжини), але кожен рядок — окреме виділення і окремий `free`.

## 7. Інші функції і нюанси

- `aligned_alloc(alignment, size)` (C11) — виділення з вирівнюванням (для SIMD, сторінок).
- `malloc(0)` повертає або `NULL`, або унікальний вказівник, який можна лише звільнити.
- `alloca(n)` (нестандартна) — виділення на стеку; небезпечна, як і великі VLA.
- `memset(p, 0, n)` після `malloc` — альтернатива `calloc`.
- Стратегія «аренa» (arena / bump allocator): виділити один великий блок і роздавати з нього шматки, звільняючи все разом, — популярна в компіляторах і іграх, бо прибирає окремі `free`.

```c
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>

int main(void) {
    void *p = aligned_alloc(64, 128);
    printf("%d\n", (int)((uintptr_t)p % 64));
    free(p);
    void *z = malloc(0);
    free(z);
    printf("ok\n");
    return 0;
}
```

```text
▶ 0
▶ ok
```

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Оренда** | `malloc` — взяти в оренду ділянку; `free` — повернути ключі; користуватися після повернення — заходити в чужу квартиру; не повернути — платити вічно (витік) |
| **Квитанція** | вказівник від `malloc` — квитанція на блок; `free` приймає лише оригінальну квитанцію; копія квитанції не дає другого блоку |
| **Власник і позичальники** | у кожного блоку один власник, що звільнить; решта вказівників — позики, які не мають пережити власника |
| **Аллокатор як структура даних** | купа — список вільних і зайнятих блоків зі службовими заголовками; запис за межі блоку псує заголовок сусіда, тому помилки проявляються пізніше і далеко від причини |

**Ключовий приклад:** `a = realloc(a, n)` і втрачена пам'ять.

```c
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>

int main(void) {
    int *a = malloc(4 * sizeof *a);
    a[0] = 42;
    int *saved = a;
    a = realloc(a, SIZE_MAX / 2);
    printf("%s %d\n", a == NULL ? "realloc failed, a is NULL" : "?", saved[0]);
    free(saved);
    return 0;
}
```

```text
▶ realloc failed, a is NULL 42
```

1. **Оренда.** Ми попросили розширити квартиру до неможливого розміру; орендодавець відмовив (`NULL`), але стара квартира досі наша.
2. **Квитанція.** `a = realloc(a, …)` переписало єдину квитанцію значенням `NULL`. Якби ми не зберегли копію в `saved`, повернути старий блок було б неможливо — витік.
3. **Власник.** До виклику власником був `a`; після невдачі власником лишився старий блок, але змінна-власник уже `NULL`. Правильний шаблон — `tmp = realloc(a, n); if (tmp) a = tmp;`.
4. **Аллокатор.** Аллокатор не зміг знайти чи отримати від ОС такий блок і не чіпав старий: дані `42` на місці.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `malloc(n)` для `n` елементів `int` | замало пам'яті | `malloc(n * sizeof *p)` |
| `malloc(sizeof p)` | розмір вказівника | `sizeof *p` |
| Без перевірки `NULL` | розіменування `NULL` | `if (!p) …` |
| `malloc(strlen(s))` | бракує байта для `'\0'` | `strlen(s) + 1` |
| `a = realloc(a, n)` | витік при невдачі | тимчасова змінна |
| Використання старого вказівника після `realloc` | use-after-free | лише новий вказівник |
| `free` двічі | UB, часто падіння | `p = NULL` після `free` |
| `free` локальної змінної або середини блоку | UB | лише оригінальний вказівник з купи |
| Звільнити структуру раніше за поля | доступ до звільненої | поля → структура |
| Повертати `malloc` без документування власника | витоки або подвійні `free` | чіткі правила володіння, пари `_new`/`_free` |
| Зберігати вказівники на елементи масиву, що росте | висячі після `realloc` | індекси |
| `malloc(a * b)` з великими `a`, `b` | переповнення множення | `calloc` або перевірка |

## Шпаргалка

```c
T *p = malloc(n * sizeof *p);
if (!p) return -1;
T *z = calloc(n, sizeof *z);
T *tmp = realloc(p, new_n * sizeof *p);
if (tmp) p = tmp;
free(p);
p = NULL;
```

- Стек — автоматично, купа — вручну; купа переживає функцію.
- `malloc` — сміття, `calloc` — нулі і перевірка переповнення, `realloc` — може перемістити.
- Кожному виділенню — один `free`; `free(NULL)` безпечний.
- Знати власника кожного блоку; звільняти вкладене перед зовнішнім.
- Масив, що росте: `len`, `cap`, подвоєння.
- Інструменти: ASan (use-after-free, overflow, double free), LSan/`valgrind`/`leaks` (витоки).

---

## Задачі для закріплення

### Рівень 1. Виділення і звільнення

**1.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    double *d = malloc(3 * sizeof *d);
    for (int i = 0; i < 3; i++) d[i] = i + 0.5;
    printf("%.1f %.1f %zu\n", d[0] + d[2], d[1], sizeof *d);
    free(d);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = calloc(5, sizeof *a);
    int sum = 0;
    for (int i = 0; i < 5; i++) sum += a[i];
    a[2] = 7;
    printf("%d %d\n", sum, a[2]);
    free(a);
    return 0;
}
```

**3.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(3);
    a[0] = 1;
    printf("%d\n", a[0]);
    free(a);
    return 0;
}
```

**4.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(sizeof a);
    for (int i = 0; i < 4; i++) a[i] = i;
    printf("%d\n", a[3]);
    free(a);
    return 0;
}
```

**5.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *p = NULL;
    free(p);
    free(NULL);
    p = malloc(sizeof *p);
    *p = 1;
    free(p);
    p = NULL;
    free(p);
    printf("done\n");
    return 0;
}
```

**6.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *a = malloc(8);
    char *b = a;
    strcpy(a, "shared");
    b[0] = 'S';
    printf("%s %d\n", a, a == b);
    free(a);
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    unsigned char *b = malloc(6);
    memset(b, 0xAB, 6);
    memset(b + 2, 0, 2);
    for (int i = 0; i < 6; i++) printf("%02x ", b[i]);
    printf("\n");
    free(b);
    return 0;
}
```

**8.** Чим відрізняються `malloc(n * size)` і `calloc(n, size)`?

### Рівень 2. `realloc`

**9.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(3 * sizeof *a);
    for (int i = 0; i < 3; i++) a[i] = i + 1;
    int *tmp = realloc(a, 5 * sizeof *a);
    if (!tmp) return 1;
    a = tmp;
    a[3] = 4;
    a[4] = 5;
    tmp = realloc(a, 2 * sizeof *a);
    if (!tmp) return 1;
    a = tmp;
    printf("%d %d\n", a[0], a[1]);
    free(a);
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = realloc(NULL, 2 * sizeof *a);
    a[0] = 10;
    a[1] = 20;
    printf("%d\n", a[0] + a[1]);
    free(a);
    return 0;
}
```

**11.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *s = malloc(4);
    char *old = s;
    s = realloc(s, 4096);
    s[0] = 'a';
    old[0] = 'b';
    printf("%c\n", s[0]);
    free(s);
    return 0;
}
```

**12.** Що не так у рядку `buf = realloc(buf, n);`? Як правильно?

**13.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    size_t cap = 1, len = 0, grows = 0;
    int *a = malloc(cap * sizeof *a);
    for (int i = 0; i < 20; i++) {
        if (len == cap) {
            cap *= 2;
            int *t = realloc(a, cap * sizeof *a);
            if (!t) return 1;
            a = t;
            grows++;
        }
        a[len++] = i;
    }
    printf("%zu %zu %zu %d\n", len, cap, grows, a[19]);
    free(a);
    return 0;
}
```

**14.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *s = malloc(32);
    strcpy(s, "a long string here");
    char *t = realloc(s, 7);
    if (!t) return 1;
    s = t;
    s[6] = '\0';
    printf("[%s] %zu\n", s, strlen(s));
    free(s);
    return 0;
}
```

### Рівень 3. Помилки пам'яті

**15.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(4 * sizeof *a);
    for (int i = 0; i < 4; i++) a[i] = i;
    free(a);
    int sum = 0;
    for (int i = 0; i < 4; i++) sum += a[i];
    printf("%d\n", sum);
    return 0;
}
```

**16.** Що повідомить санітайзер?

```c
#include <stdlib.h>

void cleanup(int *p) {
    free(p);
}

int main(void) {
    int *p = malloc(sizeof *p);
    cleanup(p);
    free(p);
    return 0;
}
```

**17.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(10 * sizeof *a);
    int *mid = a + 5;
    free(mid);
    return 0;
}
```

**18.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *buf = malloc(10);
    for (int i = 0; i <= 10; i++) buf[i] = 'x';
    free(buf);
    return 0;
}
```

**19.** Що покаже `leaks` для цієї програми?

Файл `l.c`:

```c
#include <stdlib.h>

int main(void) {
    for (int i = 0; i < 5; i++) {
        int *p = malloc(100);
        p[0] = i;
        if (i % 2 == 0) free(p);
    }
    return 0;
}
```

```sh
clang -g l.c -o l
MallocStackLogging=1 leaks --atExit -- ./l 2>/dev/null | grep -E '^Process [0-9]+: [0-9]+ leaks? for' | sed -E 's/^Process [0-9]+/Process/'
```

**20.** Що станеться з програмою?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *p = malloc(sizeof *p);
    *p = 1;
    free(p);
    free(p);
    printf("after\n");
    return 0;
}
```

**21.** Назвіть інструменти пошуку помилок пам'яті і що кожен ловить.

### Рівень 4. Володіння і структури на купі

**22.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

char *dup_upper(const char *s) {
    size_t n = strlen(s);
    char *r = malloc(n + 1);
    if (!r) return NULL;
    for (size_t i = 0; i <= n; i++) r[i] = (s[i] >= 'a' && s[i] <= 'z') ? s[i] - 32 : s[i];
    return r;
}

int main(void) {
    char *a = dup_upper("hello, c");
    printf("%s %zu\n", a, strlen(a));
    free(a);
    return 0;
}
```

**23.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct {
    int *values;
    int n;
} Box;

int main(void) {
    Box *b = malloc(sizeof *b);
    b->n = 3;
    b->values = calloc(b->n, sizeof *b->values);
    free(b);
    free(b->values);
    return 0;
}
```

**24.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct Node {
    int v;
    struct Node *next;
} Node;

int main(void) {
    Node *head = NULL;
    for (int i = 1; i <= 4; i++) {
        Node *n = malloc(sizeof *n);
        n->v = i * i;
        n->next = head;
        head = n;
    }
    int sum = 0, count = 0;
    while (head) {
        Node *next = head->next;
        sum += head->v;
        count++;
        free(head);
        head = next;
    }
    printf("%d %d\n", count, sum);
    return 0;
}
```

**25.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    char **items;
    size_t n;
} StrList;

void list_free(StrList *l) {
    for (size_t i = 0; i < l->n; i++) free(l->items[i]);
    free(l->items);
    l->items = NULL;
    l->n = 0;
}

int main(void) {
    const char *src[] = {"one", "two", "three"};
    StrList l = {malloc(3 * sizeof(char *)), 3};
    for (size_t i = 0; i < 3; i++) l.items[i] = strdup(src[i]);
    l.items[1][0] = 'T';
    printf("%s %s %s\n", l.items[0], l.items[1], l.items[2]);
    list_free(&l);
    printf("%zu %d\n", l.n, l.items == NULL);
    return 0;
}
```

**26.** Хто має звільнити пам'ять у кожному випадку: а) `char *strdup(const char *)`; б) `int snprintf(char *buf, size_t n, …)`; в) `FILE *fopen(…)`; г) `size_t strlen(const char *)`?

**27.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int *range(int from, int to, int *out_len) {
    int n = to > from ? to - from : 0;
    int *r = malloc((n ? n : 1) * sizeof *r);
    if (!r) return NULL;
    for (int i = 0; i < n; i++) r[i] = from + i;
    *out_len = n;
    return r;
}

int main(void) {
    int n;
    int *r = range(3, 8, &n);
    int s = 0;
    for (int i = 0; i < n; i++) s += r[i];
    printf("%d %d\n", n, s);
    free(r);
    r = range(5, 5, &n);
    printf("%d\n", n);
    free(r);
    return 0;
}
```

### Рівень 5. Динамічні масиви і 2D

**28.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int rows = 2, cols = 3;
    int *m = malloc(rows * cols * sizeof *m);
    for (int i = 0; i < rows * cols; i++) m[i] = i;
    printf("%d %d\n", m[1 * cols + 2], m[0 * cols + 1]);
    free(m);
    return 0;
}
```

**29.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n = 4;
    int **tri = malloc(n * sizeof *tri);
    for (int r = 0; r < n; r++) {
        tri[r] = malloc((r + 1) * sizeof *tri[r]);
        tri[r][0] = tri[r][r] = 1;
        for (int c = 1; c < r; c++) tri[r][c] = tri[r - 1][c - 1] + tri[r - 1][c];
    }
    for (int c = 0; c <= 3; c++) printf("%d ", tri[3][c]);
    printf("\n");
    for (int r = 0; r < n; r++) free(tri[r]);
    free(tri);
    return 0;
}
```

**30.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int rows = 3, cols = 5;
    int (*m)[cols] = malloc(rows * sizeof *m);
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) m[r][c] = r + c;
    printf("%d %zu %td\n", m[2][4], sizeof *m, (char *)m[1] - (char *)m[0]);
    free(m);
    return 0;
}
```

**31.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *v = malloc(2 * sizeof *v);
    v[0] = 1;
    int *first = &v[0];
    int *t = realloc(v, 1000 * sizeof *v);
    if (!t) return 1;
    v = t;
    printf("%d\n", *first);
    free(v);
    return 0;
}
```

**32.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int rows = 2, cols = 3;
    int *a = malloc(rows * cols * sizeof *a);
    int *t = malloc(rows * cols * sizeof *t);
    for (int i = 0; i < rows * cols; i++) a[i] = i + 1;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) t[c * rows + r] = a[r * cols + c];
    for (int i = 0; i < rows * cols; i++) printf("%d", t[i]);
    printf("\n");
    free(a);
    free(t);
    return 0;
}
```

**33.** Чому динамічний масив збільшують удвічі, а не на фіксовану кількість елементів?

**34.** Порівняйте три способи зберігати двовимірну матрицю в купі.

### Рівень 6. Стек, купа і час життя

**35.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int *make_on_heap(int v) {
    int *p = malloc(sizeof *p);
    *p = v;
    return p;
}

int main(void) {
    int *a = make_on_heap(5);
    int *b = make_on_heap(7);
    printf("%d %d %d\n", *a, *b, a != b);
    free(a);
    free(b);
    return 0;
}
```

**36.** Що станеться з програмою?

```c
#include <stdio.h>

int main(void) {
    char big[64 * 1024 * 1024];
    big[0] = 1;
    big[sizeof big - 1] = 2;
    printf("%d\n", big[0] + big[sizeof big - 1]);
    return 0;
}
```

**37.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    size_t n = 64 * 1024 * 1024;
    char *big = malloc(n);
    if (!big) return 1;
    big[0] = 1;
    big[n - 1] = 2;
    printf("%d\n", big[0] + big[n - 1]);
    free(big);
    return 0;
}
```

**38.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>

int main(void) {
    size_t n = SIZE_MAX / 4 + 2;
    int *a = calloc(n, sizeof *a);
    int *b = malloc(n * sizeof *b);
    printf("%s %s\n", a ? "calloc ok" : "calloc NULL", b ? "malloc got a block" : "malloc NULL");
    free(a);
    free(b);
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>

int main(void) {
    for (size_t align = 16; align <= 4096; align *= 16) {
        void *p = aligned_alloc(align, align * 2);
        printf("%zu:%d ", align, (int)((uintptr_t)p % align));
        free(p);
    }
    printf("\n");
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

char *label_static(int n) {
    static char buf[16];
    snprintf(buf, sizeof buf, "#%d", n);
    return buf;
}

char *label_heap(int n) {
    char *buf = malloc(16);
    if (buf) snprintf(buf, 16, "#%d", n);
    return buf;
}

int main(void) {
    char *s1 = label_static(1), *s2 = label_static(2);
    char *h1 = label_heap(1), *h2 = label_heap(2);
    printf("%s %s | %s %s\n", s1, s2, h1, h2);
    free(h1);
    free(h2);
    return 0;
}
```

### Рівень 7. Розуміння

**41.** Чому витік пам'яті в утиліті командного рядка менш небезпечний, ніж у сервері?

**42.** Чому запис за межі блоку купи часто проявляється значно пізніше і в іншому місці?

**43.** Що таке аренний аллокатор і коли він кращий за `malloc`/`free`?

**44.** Що станеться, якщо в програмі на C викликати `malloc` без `#include <stdlib.h>` у режимі C89?

**45.** Чому в C не прийнято приводити результат `malloc`: `int *p = (int *)malloc(...)`?

### Рівень 8. Напишіть самі

**46.** Напишіть функцію `int *copy_array(const int *src, size_t n)`, що повертає копію масиву в купі (або `NULL` при помилці чи `n == 0`).

**47.** Напишіть функцію `char *read_line_from(const char *text, size_t *pos)`, яка повертає новий рядок у купі з символами від `text[*pos]` до `'\n'` або кінця тексту (без `'\n'`), і пересуває `*pos` за `'\n'`. Повертає `NULL`, якщо текст закінчився.

**48.** Напишіть динамічний масив рядків: `typedef struct { char **items; size_t len, cap; } StrVec;`, функції `int sv_push(StrVec *v, const char *s)` (зберігає копію) і `void sv_free(StrVec *v)`.

**49.** Напишіть функцію `int **matrix_new(int rows, int cols)` (масив вказівників, усі елементи нулі, при будь-якій невдачі звільняє вже виділене і повертає `NULL`) і `void matrix_free(int **m, int rows)`.

**50.** Напишіть простий аренний аллокатор: `typedef struct { char *base; size_t used, cap; } Arena;`, функції `int arena_init(Arena *a, size_t cap)`, `void *arena_alloc(Arena *a, size_t n)` (вирівнювання на 8 байтів, `NULL`, якщо місця немає) і `void arena_free(Arena *a)`.

### Відповіді

1. `3.0 1.5 8`
2. `0 7`
3. Під санітайзером в рядку 6: `AddressSanitizer: heap-buffer-overflow`. Виділено 3 байти, а `int` займає 4: забули помножити на `sizeof`.
4. Під санітайзером в рядку 6: `AddressSanitizer: heap-buffer-overflow`. `sizeof a` — розмір вказівника (8 байтів), тобто місця лише на 2 `int`. Правильно — `4 * sizeof *a`.
5. `done`. `free(NULL)` нічого не робить, тому обнулення після `free` захищає від подвійного звільнення.
6. `Shared 1`. Копіювання вказівника не копіює блок: обидва вказують на ту саму пам'ять, і звільняти її треба один раз.
7. `ab ab 00 00 ab ab `
8. `calloc` заповнює пам'ять нулями і перевіряє, що `n * size` не переповнює `size_t` (інакше повертає `NULL`). `malloc` повертає неініціалізовану пам'ять, а переповнення в аргументі `n * size` обчислюється до виклику і може тихо дати малий блок.
9. `1 2`
10. `30`
11. Під санітайзером в рядку 9: `AddressSanitizer: heap-use-after-free`
12. Якщо `realloc` не зможе виділити пам'ять, він поверне `NULL`, а старий блок залишиться виділеним. Присвоєння одразу в `buf` втратить єдиний вказівник на старий блок — витік, і далі код розіменує `NULL`. Правильно: `void *tmp = realloc(buf, n); if (!tmp) { обробити помилку; } else buf = tmp;`.
13. `20 32 5 19`
14. `[a long] 6`. Зменшення блоку зберігає перші 7 байтів; термінатор довелося поставити вручну, бо старий опинився за новою межею.
15. Під санітайзером в рядку 9: `AddressSanitizer: heap-use-after-free`
16. Під санітайзером в рядку 10: `AddressSanitizer: attempting double-free`. Функція звільнила блок, але змінити вказівник викликача не могла; `free(p)` у `main` — подвійне звільнення.
17. Під санітайзером в рядку 7: `AddressSanitizer: attempting free on address which was not malloc()-ed`
18. Під санітайзером в рядку 6: `AddressSanitizer: heap-buffer-overflow`
19. Вивід команд:

   ```text
   $ clang -g l.c -o l
   $ MallocStackLogging=1 leaks --atExit -- ./l 2>/dev/null | grep -E '^Process [0-9]+: [0-9]+ leaks? for' | sed -E 's/^Process [0-9]+/Process/'
   Process: 2 leaks for 224 total leaked bytes.
   ```
   Блоки для `i = 1` і `i = 3` не звільнено: 2 витоки по 112 байтів (100 байтів, округлені аллокатором до 112).
20. Програма падає з сигналом SIGTRAP. Без санітайзера подвійне звільнення виявив сам аллокатор macOS і аварійно зупинив програму (сигнал `SIGTRAP`); glibc у такому випадку друкує `free(): double free detected` і викликає `abort`. Інші аллокатори можуть не помітити, і купа тихо зіпсується.
21. AddressSanitizer (`-fsanitize=address`, clang/GCC) — вихід за межі купи, стека і глобальних, use-after-free, double free, невідповідний `free`; на Linux також витоки (LeakSanitizer). MemorySanitizer (`-fsanitize=memory`, clang на Linux) — читання неініціалізованої пам'яті. Valgrind (Linux) — витоки, неініціалізоване читання, вихід за межі купи без перекомпіляції, але повільно. `leaks` (macOS) — витоки. UBSan — невизначена поведінка, не пов'язана з пам'яттю напряму.
22. `HELLO, C 8`. Цикл `i <= n` копіює і термінатор `'\0'`; виклик передає володіння новим рядком викликачу, тому `main` звільняє.
23. Під санітайзером в рядку 14: `AddressSanitizer: heap-use-after-free`. Структуру звільнено першою, і читання поля `b->values` вже звертається до звільненої пам'яті. Порядок має бути зворотним.
24. `4 30`. Перед `free(head)` треба зберегти `head->next`: після звільнення читати поле вже не можна.
25. Вивід:

   ```text
   one Two three
   0 1
   ```

26. а) викликач — `free(результат)`; б) викликач, бо сам передав буфер (і сам виділяв його, якщо виділяв); в) викликач, але функцією-парою `fclose`, а не `free`; г) нікому нічого звільняти — функція лише позичає рядок для читання.
27. Вивід:

   ```text
   5 25
   0
   ```

28. `5 1`
29. `1 3 3 1 `. «Рваний» масив: кожен рядок трикутника Паскаля має свою довжину.
30. `6 20 20`
31. Під санітайзером в рядку 11: `AddressSanitizer: heap-use-after-free`. Вказівник на елемент масиву, що росте, став висячим після перевиділення. Зберігайте індекс, а не адресу.
32. `142536`. Транспонування плоскої матриці 2×3 у 3×2: елемент `(r, c)` переходить у позицію `(c, r)` нової матриці з `rows` стовпцями.
33. При подвоєнні кількість перевиділень для n елементів — O(log n), а сумарне копіювання — не більше 2n елементів, тож додавання в середньому O(1). При збільшенні на сталу k перевиділень n/k, і кожне копіює дедалі більший масив: сумарно O(n²/k). Множник може бути й 1.5 (менше зайвої пам'яті), головне — геометричне зростання.
34. Плоский масив `malloc(rows*cols*sizeof)` з індексом `r*cols + c`: одне виділення, неперервна пам'ять, але ручна формула. Масив вказівників `int **`: зручний синтаксис `a[r][c]`, рядки можуть мати різну довжину, але rows+1 виділень, розкидана пам'ять і складніше звільнення. Вказівник на VLA `int (*m)[cols]`: одне виділення, неперервність і синтаксис `m[r][c]`, але кількість стовпців має бути відома в точці оголошення (VLA-тип).
35. `5 7 1`. Пам'ять з купи переживає функцію, тому повертати її безпечно (на відміну від адреси локальної змінної); викликач стає власником.
36. Програма падає з сигналом SIGSEGV. Локальний масив на 64 МБ не вміщується в стек (8 МБ за замовчуванням) — переповнення стека і падіння. Великі буфери виділяють у купі або роблять `static`.
37. `3`
38. `calloc NULL malloc got a block`. `n * sizeof *b` переповнило `size_t` і дало 8 байтів — `malloc` охоче виділив крихітний блок, у який код далі писав би як у гігантський. `calloc` перевірив множення і відмовив.
39. `16:0 256:0 4096:0 `
40. `#2 #2 | #1 #2`. Статичний буфер один на всі виклики — другий виклик перезаписав перший результат. Купа дає окремий блок на кожен виклик, але кожен треба звільнити.
41. Коли процес завершується, ОС забирає всю його пам'ять, тож витік у короткій програмі зникає з її завершенням. Сервер чи демон працюють тижнями і повторюють операції мільйони разів; кожен витік у циклі накопичується, споживання пам'яті росте, доки процес не впаде або систему не почне «душити» нестача пам'яті.
42. Аллокатор зберігає службові дані (розміри, списки вільних блоків) поряд з блоками користувача. Запис за межі псує заголовок або вміст сусіднього блоку, але нічого не відбувається, доки хтось не звернеться до цих даних: наступний `malloc`/`free` або код, що читає сусідній об'єкт. Тому падіння відбувається в іншій функції, часто всередині `malloc`, і далеко від справжньої помилки. ASan ловить запис у момент, коли він стається.
43. Арена (bump allocator) — великий блок, з якого виділяють шматки простим зсувом вказівника, а звільняють усе разом одним викликом. Кращий, коли багато дрібних об'єктів мають спільний час життя (дерево розбору в компіляторі, дані одного запиту в сервері, кадр у грі): виділення майже безкоштовне, немає фрагментації і окремих `free`, неможливі витоки окремих об'єктів і подвійні звільнення.
44. У C89 неявне оголошення вважає, що `malloc` повертає `int`. На 64-бітній платформі вказівник (8 байтів) буде обрізано до `int` (4 байти) і назад розширено — отримаємо зіпсовану адресу і падіння. Явне приведення `(int *)malloc(...)` приховує попередження компілятора про це. У C99 і новіших неявні оголошення заборонені, а clang видає помилку.
45. `void *` у C неявно перетворюється на будь-який вказівник на об'єкт, тому приведення зайве. Воно ще й шкідливе: дублює тип (при зміні типу `p` легко забути змінити приведення), а в C89 приховує відсутність `#include <stdlib.h>` (неявне оголошення `int malloc()`). У C++ приведення обов'язкове, але там використовують `new` або контейнери.
46. Один з розв'язків:

   ```c
   #include <stdlib.h>
   #include <string.h>
   
   int *copy_array(const int *src, size_t n) {
       if (n == 0) return NULL;
       int *r = malloc(n * sizeof *r);
       if (!r) return NULL;
       memcpy(r, src, n * sizeof *r);
       return r;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <stdlib.h>
   #include <string.h>
   
   char *read_line_from(const char *text, size_t *pos) {
       const char *start = text + *pos;
       if (*start == '\0') return NULL;
       size_t len = strcspn(start, "\n");
       char *line = malloc(len + 1);
       if (!line) return NULL;
       memcpy(line, start, len);
       line[len] = '\0';
       *pos += len + (start[len] == '\n');
       return line;
   }
   ```

48. Один з розв'язків:

   ```c
   #include <stdlib.h>
   #include <string.h>
   
   typedef struct {
       char **items;
       size_t len, cap;
   } StrVec;
   
   int sv_push(StrVec *v, const char *s) {
       if (v->len == v->cap) {
           size_t nc = v->cap ? v->cap * 2 : 2;
           char **t = realloc(v->items, nc * sizeof *t);
           if (!t) return -1;
           v->items = t;
           v->cap = nc;
       }
       char *copy = malloc(strlen(s) + 1);
       if (!copy) return -1;
       strcpy(copy, s);
       v->items[v->len++] = copy;
       return 0;
   }
   
   void sv_free(StrVec *v) {
       for (size_t i = 0; i < v->len; i++) free(v->items[i]);
       free(v->items);
       v->items = NULL;
       v->len = v->cap = 0;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <stdlib.h>
   
   void matrix_free(int **m, int rows) {
       if (!m) return;
       for (int r = 0; r < rows; r++) free(m[r]);
       free(m);
   }
   
   int **matrix_new(int rows, int cols) {
       int **m = calloc(rows, sizeof *m);
       if (!m) return NULL;
       for (int r = 0; r < rows; r++) {
           m[r] = calloc(cols, sizeof *m[r]);
           if (!m[r]) {
               matrix_free(m, r);
               return NULL;
           }
       }
       return m;
   }
   ```

50. Один з розв'язків:

   ```c
   #include <stdlib.h>
   
   typedef struct {
       char *base;
       size_t used, cap;
   } Arena;
   
   int arena_init(Arena *a, size_t cap) {
       a->base = malloc(cap);
       a->used = 0;
       a->cap = a->base ? cap : 0;
       return a->base ? 0 : -1;
   }
   
   void *arena_alloc(Arena *a, size_t n) {
       size_t start = (a->used + 7) & ~(size_t)7;
       if (start > a->cap || n > a->cap - start) return NULL;
       a->used = start + n;
       return a->base + start;
   }
   
   void arena_free(Arena *a) {
       free(a->base);
       a->base = NULL;
       a->used = a->cap = 0;
   }
   ```

