# C: заголовкові файли і програми з кількох файлів

Реальна програма на C — це десятки чи тисячі файлів. Кожен `.c` компілюється окремо (див. [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md)), і щоб файли могли користуватися функціями, змінними й типами один одного, у C є домовленість: **інтерфейс** модуля — оголошення — живе в заголовковому файлі `.h`, а **реалізація** — визначення — у файлі `.c`. Заголовок включають усі, хто користується модулем, і сам модуль. Ця нотатка — про те, що класти в заголовки і що ні, стражі включення, порядок і самодостатність заголовків, попередні оголошення і циклічні залежності, повний приклад проєкту з кількох модулів і каталогів, окрему компіляцію і перекомпіляцію при змінах, а також типові помилки.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [14-scope-lifetime-linkage.md](14-scope-lifetime-linkage.md), [13-preprocessor.md](13-preprocessor.md), [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md), [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md), [11-structs-unions-enums.md](11-structs-unions-enums.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `↩ код виходу` — ненульовий код завершення. Для команд shell блок містить їхній вивід; `$` позначає команду, якщо їх кілька.

---

## 1. Навіщо заголовки

Компілятор бачить лише одну одиницю трансляції. Щоб у `main.c` викликати функцію з `geometry.c`, компілятору потрібне її **оголошення** — інакше він не знає типів параметрів і результату. Можна написати прототип вручну в `main.c`:

Файл `geometry.c`:

```c
double rect_area(double w, double h) {
    return w * h;
}
```

Файл `main.c`:

```c
#include <stdio.h>

double rect_area(double w, double h);

int main(void) {
    printf("%.1f\n", rect_area(3, 4.5));
    return 0;
}
```

```sh
clang -Wall geometry.c main.c -o app && ./app
```

```text
13.5
```

Але якщо функцією користуються 20 файлів, прототип треба скопіювати 20 разів — і при зміні сигнатури легко забути оновити одну з копій. Гірше: компілятор не перевіряє, що копія збігається з визначенням:

Файл `geometry.c`:

```c
double rect_area(double w, double h) {
    return w * h;
}
```

Файл `main.c`:

```c
#include <stdio.h>

int rect_area(int w, int h);

int main(void) {
    printf("%d\n", rect_area(3, 4));
    return 0;
}
```

```sh
clang -Wall geometry.c main.c -o app && ./app
```

```text
3
```

Збірка пройшла без жодного попередження — компонувальник порівнює лише **імена**, а не типи, — і програма надрукувала 3 замість 12: `main` передала цілі в цілочисельних регістрах, а функція прочитала `double` з регістрів для дробових. Це UB.

Заголовок розв'язує обидві проблеми: оголошення пишеться **один раз** у `geometry.h`, і його включають і користувачі, **і сам `geometry.c`**. Тоді будь-яка розбіжність між оголошенням і визначенням — помилка компіляції в `geometry.c`:

Файл `geometry.h`:

```c
#ifndef GEOMETRY_H
#define GEOMETRY_H

int rect_area(int w, int h);

#endif
```

Файл `geometry.c`:

```c
#include "geometry.h"

double rect_area(double w, double h) {
    return w * h;
}
```

```sh
clang -Wall -c geometry.c
```

```text
geometry.c:3:8: error: conflicting types for 'rect_area'
./geometry.h:4:5: note: previous declaration is here
↩ код виходу: 1
```

## 2. Що класти в заголовок, а що — ні

| У заголовок (`.h`) | У реалізацію (`.c`) |
|---|---|
| прототипи функцій інтерфейсу | визначення функцій (тіла) |
| `extern`-оголошення глобальних змінних | визначення глобальних змінних (`int x = 0;`) |
| визначення типів: `struct`, `union`, `enum`, `typedef` | `static`-функції і `static`-змінні модуля |
| макроси, константи `enum`, `static const` (обережно) | приватні типи, якщо модуль їх ховає (непрозорі типи) |
| `static inline` функції (маленькі, гарячі) | `#include` того, що потрібно лише реалізації |
| попередні оголошення `struct X;` | |
| `#include` того, що потрібне **самому заголовку** | |

Головне правило: **заголовок не повинен містити нічого, що створює символ у об'єктному файлі** (визначення функцій без `static inline`, визначення змінних без `extern`/`static`). Бо заголовок включається в багато `.c`, і кожна копія визначення стала б окремим символом — `duplicate symbol`.

Файл `bad.h`:

```c
int counter = 0;

int twice(int x) {
    return 2 * x;
}
```

Файл `a.c`:

```c
#include "bad.h"
int a(void) { return twice(counter); }
```

Файл `main.c`:

```c
#include "bad.h"
int a(void);
int main(void) { return a() + twice(1); }
```

```sh
clang a.c main.c -o app
```

```text
duplicate symbol '_counter' in:
    a.o
    main.o
duplicate symbol '_twice' in:
    a.o
    main.o
ld: 2 duplicate symbols
clang: error: linker command failed with exit code 1 (use -v to see invocation)
↩ код виходу: 1
```

Обидва `.o` отримали власні `_counter` і `_twice`.

## 3. Стражі включення

Заголовок може потрапити в одну одиницю трансляції **кілька разів**: `main.c` включає `shapes.h` і `canvas.h`, а `canvas.h` сам включає `shapes.h`. Повторне визначення структури — помилка компіляції:

Файл `shapes.h`:

```c
struct Point {
    int x, y;
};
```

Файл `canvas.h`:

```c
#include "shapes.h"

void draw_point(struct Point p);
```

Файл `main.c`:

```c
#include "shapes.h"
#include "canvas.h"

int main(void) {
    struct Point p = {1, 2};
    return p.x;
}
```

```sh
clang -c main.c
```

```text
In file included from main.c:2:
In file included from ./canvas.h:1:
./shapes.h:1:8: error: redefinition of 'Point'
main.c:1:10: note: './shapes.h' included multiple times, additional include site here
./canvas.h:1:10: note: './shapes.h' included multiple times, additional include site here
./shapes.h:1:8: note: unguarded header; consider using #ifdef guards or #pragma once
↩ код виходу: 1
```

**Страж включення** (include guard) обгортає весь вміст заголовка:

```c
#ifndef SHAPES_H
#define SHAPES_H

struct Point {
    int x, y;
};

#endif
```

Перше включення визначає `SHAPES_H`, друге — пропускає весь вміст. Ім'я макросу має бути унікальним у проєкті: зазвичай `ПРОЄКТ_ШЛЯХ_ФАЙЛ_H` (`MYLIB_UTIL_STRING_H`). Не використовуйте імена з підкресленням і великою літерою на початку (`_SHAPES_H`) — вони зарезервовані для реалізації.

Альтернатива — `#pragma once` на першому рядку: коротше, не потребує унікального імені, підтримується всіма популярними компіляторами, але не входить у стандарт C (може збоїти, коли той самий файл доступний за різними шляхами).

Стражі захищають від повторного включення в **одну** одиницю трансляції. Від повторних визначень у **різних** одиницях (§2) вони не захищають — це різні речі:

| Проблема | Де | Що допомагає |
|---|---|---|
| `redefinition of 'struct Point'` | компіляція одного `.c` | стражі включення |
| `duplicate symbol '_counter'` | компонування кількох `.o` | не класти визначення в `.h` |

## 4. Самодостатні заголовки і порядок включення

**Самодостатній** (self-contained) заголовок компілюється сам по собі: він включає все, що потрібно для його оголошень. Інакше він працює лише тоді, коли хтось випадково включив потрібне раніше:

Файл `fragile.h`:

```c
#ifndef FRAGILE_H
#define FRAGILE_H

size_t count_words(const char *s);
FILE *open_log(void);

#endif
```

Файл `main.c`:

```c
#include "fragile.h"
#include <stdio.h>

int main(void) {
    return 0;
}
```

```sh
clang -c main.c
```

```text
In file included from main.c:1:
./fragile.h:4:1: error: unknown type name 'size_t'
./fragile.h:5:1: error: unknown type name 'FILE'
↩ код виходу: 1
```

`fragile.h` використовує `size_t` і `FILE`, але не включає `<stddef.h>` і `<stdio.h>`. Якби `main.c` включав `<stdio.h>` першим, помилки не було б — і баг сидів би непомітно, доки хтось не змінив порядок. Правильно — заголовок сам включає те, що йому потрібно:

```c
#ifndef ROBUST_H
#define ROBUST_H

#include <stddef.h>
#include <stdio.h>

size_t count_words(const char *s);
FILE *open_log(void);

#endif
```

Прийнятий **порядок включення** у файлі `module.c`:

1. власний заголовок `"module.h"` — **першим**: так перевіряється, що він самодостатній;
2. інші заголовки проєкту;
3. сторонні бібліотеки;
4. стандартна бібліотека.

Принцип **«включай те, що використовуєш»** (include what you use): кожен файл включає заголовки для всіх імен, які сам використовує, і не покладається на транзитивні включення. Зайві включення сповільнюють збірку і створюють непотрібні залежності.

## 5. Попередні оголошення

Якщо заголовок використовує тип лише через **вказівник**, повне визначення структури йому не потрібне — достатньо **попереднього оголошення** (forward declaration) `struct Name;`:

```c
#ifndef RENDER_H
#define RENDER_H

struct Scene;
struct Camera;

void render(const struct Scene *scene, const struct Camera *cam);

#endif
```

Переваги: заголовок не залежить від `scene.h` і `camera.h`, тож зміна полів `Scene` не перекомпілює всіх, хто включає `render.h`. Обмеження: з неповним типом не можна оголосити змінну за значенням, звернутися до полів чи взяти `sizeof`.

Попередні оголошення розривають **циклічні залежності** між заголовками. Два модулі, що посилаються один на одного:

Файл `employee.h`:

```c
#ifndef EMPLOYEE_H
#define EMPLOYEE_H

struct Department;

typedef struct Employee {
    const char *name;
    struct Department *dept;
} Employee;

#endif
```

Файл `department.h`:

```c
#ifndef DEPARTMENT_H
#define DEPARTMENT_H

#include "employee.h"

typedef struct Department {
    const char *title;
    Employee *head;
} Department;

#endif
```

Файл `main.c`:

```c
#include <stdio.h>
#include "department.h"

int main(void) {
    Department d = {"R&D", NULL};
    Employee e = {"Olha", &d};
    d.head = &e;
    printf("%s leads %s\n", d.head->name, e.dept->title);
    return 0;
}
```

```sh
clang -Wall main.c -o app && ./app
```

```text
Olha leads R&D
```

`employee.h` не включає `department.h` — йому досить знати, що `struct Department` існує. Якби обидва заголовки включали один одного, стражі обірвали б рекурсію, але один з типів виявився б ще не визначеним у момент використання.

## 6. Повний приклад: проєкт з кількох модулів

Задача: утиліта, що рахує статистику чисел. Структура:

```text
stats-app/
├── include/
│   ├── vec.h
│   └── stats.h
├── src/
│   ├── vec.c
│   ├── stats.c
│   └── main.c
└── Makefile
```

**Модуль `vec`** — динамічний масив `double` з непрозорим типом:

Файл `include/vec.h`:

```c
#ifndef STATS_APP_VEC_H
#define STATS_APP_VEC_H

#include <stddef.h>

typedef struct Vec Vec;

Vec *vec_new(void);
void vec_free(Vec *v);
int vec_push(Vec *v, double x);
size_t vec_len(const Vec *v);
double vec_get(const Vec *v, size_t i);

#endif
```

Файл `src/vec.c`:

```c
#include "vec.h"

#include <stdlib.h>

struct Vec {
    double *data;
    size_t len;
    size_t cap;
};

Vec *vec_new(void) {
    return calloc(1, sizeof(Vec));
}

void vec_free(Vec *v) {
    if (!v) return;
    free(v->data);
    free(v);
}

static int grow(Vec *v) {
    size_t cap = v->cap ? v->cap * 2 : 8;
    double *data = realloc(v->data, cap * sizeof *data);
    if (!data) return -1;
    v->data = data;
    v->cap = cap;
    return 0;
}

int vec_push(Vec *v, double x) {
    if (v->len == v->cap && grow(v) != 0) return -1;
    v->data[v->len++] = x;
    return 0;
}

size_t vec_len(const Vec *v) {
    return v->len;
}

double vec_get(const Vec *v, size_t i) {
    return v->data[i];
}
```

**Модуль `stats`** — використовує `vec`, має відкритий тип результату і `static inline`-функцію в заголовку:

Файл `include/stats.h`:

```c
#ifndef STATS_APP_STATS_H
#define STATS_APP_STATS_H

#include "vec.h"

typedef struct {
    size_t count;
    double min, max, mean;
} Summary;

int stats_summarize(const Vec *v, Summary *out);

static inline double stats_range(const Summary *s) {
    return s->max - s->min;
}

#endif
```

Файл `src/stats.c`:

```c
#include "stats.h"

int stats_summarize(const Vec *v, Summary *out) {
    size_t n = vec_len(v);
    if (n == 0) return -1;
    double sum = 0, mn = vec_get(v, 0), mx = mn;
    for (size_t i = 0; i < n; i++) {
        double x = vec_get(v, i);
        sum += x;
        if (x < mn) mn = x;
        if (x > mx) mx = x;
    }
    *out = (Summary){n, mn, mx, sum / n};
    return 0;
}
```

**Головна програма** читає числа зі стандартного введення:

Файл `src/main.c`:

```c
#include <stdio.h>

#include "stats.h"
#include "vec.h"

int main(void) {
    Vec *v = vec_new();
    if (!v) return 1;
    double x;
    while (scanf("%lf", &x) == 1) {
        if (vec_push(v, x) != 0) {
            vec_free(v);
            return 1;
        }
    }
    Summary s;
    if (stats_summarize(v, &s) != 0) {
        fprintf(stderr, "no data\n");
        vec_free(v);
        return 1;
    }
    printf("n=%zu min=%g max=%g mean=%.2f range=%g\n", s.count, s.min, s.max, s.mean, stats_range(&s));
    vec_free(v);
    return 0;
}
```

**Збірка вручну** — окремо компілюємо кожен `.c` в `.o`, `-I include` вказує, де шукати заголовки, потім компонуємо:

```sh
mkdir -p build
clang -std=c17 -Wall -Wextra -I include -c src/vec.c -o build/vec.o
clang -std=c17 -Wall -Wextra -I include -c src/stats.c -o build/stats.o
clang -std=c17 -Wall -Wextra -I include -c src/main.c -o build/main.o
clang build/vec.o build/stats.o build/main.o -o build/stats-app
echo "4 8 15 16 23 42" | ./build/stats-app
```

```text
$ mkdir -p build
$ clang -std=c17 -Wall -Wextra -I include -c src/vec.c -o build/vec.o
$ clang -std=c17 -Wall -Wextra -I include -c src/stats.c -o build/stats.o
$ clang -std=c17 -Wall -Wextra -I include -c src/main.c -o build/main.o
$ clang build/vec.o build/stats.o build/main.o -o build/stats-app
$ echo "4 8 15 16 23 42" | ./build/stats-app
n=6 min=4 max=42 mean=18.00 range=38
```

Що видно з боку символів:

```sh
nm build/vec.o | grep -v ltmp
nm build/main.o | grep -v ltmp
```

```text
$ nm build/vec.o | grep -v ltmp
                 U _calloc
                 U _free
00000000000000e4 t _grow
                 U _realloc
000000000000001c T _vec_free
00000000000001a4 T _vec_get
000000000000018c T _vec_len
0000000000000000 T _vec_new
0000000000000060 T _vec_push
$ nm build/main.o | grep -v ltmp
                 U ___stderrp
                 U _fprintf
0000000000000000 T _main
                 U _printf
                 U _scanf
0000000000000140 t _stats_range
                 U _stats_summarize
                 U _vec_free
                 U _vec_new
                 U _vec_push
0000000000000164 s l_.str
0000000000000168 s l_.str.1
0000000000000171 s l_.str.2
```

- `vec.o` визначає (`T`) п'ять функцій інтерфейсу; `grow` — локальна (`t`), бо `static`. `U _calloc`, `_realloc`, `_free` — з бібліотеки C.
- `main.o` лише використовує (`U`) функції `vec_*` і `stats_summarize`. `stats_range` у списку немає — `static inline` функцію вбудовано (або вона стала б локальною копією).

**Залежності і перекомпіляція.** Якщо змінити:

| Що змінено | Що перекомпілювати |
|---|---|
| `src/vec.c` (реалізація) | лише `vec.o`, потім перекомпонувати |
| `include/vec.h` (інтерфейс) | усі `.c`, що включають `vec.h` прямо чи через `stats.h`: `vec.c`, `stats.c`, `main.c` |
| поля `struct Vec` у `vec.c` | лише `vec.o` — завдяки непрозорому типу користувачі не залежать від полів |
| `stats.h` | `stats.c`, `main.c` |

Відстежувати це вручну неможливо — цим займається `make` (див. [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md)). Компілятор вміє сам вивести залежності кожного файлу:

```sh
clang -I include -MM src/main.c src/stats.c src/vec.c | sed '/SDKSettings/d'
```

```text
main.o: \
  src/main.c include/stats.h include/vec.h
stats.o: \
  src/stats.c include/stats.h include/vec.h
vec.o: \
  src/vec.c include/vec.h
```

`-MM` друкує правила для `make`: від яких заголовків залежить кожен об'єктний файл (системні заголовки `-MM` пропускає; службовий рядок SDK macOS тут відфільтровано).

## 7. Глобальні змінні і константи між файлами

Спільна змінна — `extern` у заголовку, одне визначення в `.c`:

Файл `settings.h`:

```c
#ifndef SETTINGS_H
#define SETTINGS_H

extern int verbosity;
extern const char *const program_name;

enum { MAX_RETRIES = 3 };

#endif
```

Файл `settings.c`:

```c
#include "settings.h"

int verbosity = 1;
const char *const program_name = "fetcher";
```

Файл `net.c`:

```c
#include <stdio.h>
#include "settings.h"

int fetch(const char *url) {
    for (int attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        if (verbosity > 1) printf("[%s] try %d %s\n", program_name, attempt, url);
        if (attempt == 2) return attempt;
    }
    return -1;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "settings.h"

int fetch(const char *url);

int main(void) {
    verbosity = 2;
    printf("result %d\n", fetch("example.org"));
    return 0;
}
```

```sh
clang -Wall settings.c net.c main.c -o app && ./app
```

```text
[fetcher] try 1 example.org
[fetcher] try 2 example.org
result 2
```

Константи для заголовків, за зростанням «важкості»:

| Спосіб | Тип | Пам'ять | Як розмір масиву |
|---|---|---|---|
| `#define MAX 3` | немає | немає | так |
| `enum { MAX = 3 };` | `int` | немає | так |
| `static const int MAX = 3;` | `int` | копія в кожному `.o` (зазвичай оптимізується) | ні (до C23) |
| `extern const int MAX;` + визначення в `.c` | `int` | одна | ні |
| `constexpr int MAX = 3;` (C23) | `int` | — | так |

## 8. `static inline` у заголовках

Маленькі функції, які мають вбудовуватися в місце виклику (доступ до поля, перевірка, обчислення), визначають у заголовку як `static inline`. Кожна одиниця трансляції отримує власну внутрішню копію, тож дублікатів символів немає, а компілятор бачить тіло і може його вбудувати.

```c
static inline int clamp_int(int v, int lo, int hi) {
    return v < lo ? lo : v > hi ? hi : v;
}
```

Голий `inline` (без `static`) у C працює інакше, ніж у C++: він вимагає, щоб рівно в одному `.c` було `extern inline`-оголошення, яке створює зовнішнє визначення. Це складно і легко помилитися — тому в заголовках C майже завжди пишуть `static inline`.

## 9. Заголовки для використання з C++

Бібліотеку на C часто використовують з C++. Компілятор C++ «прикрашає» (mangles) імена функцій, щоб підтримати перевантаження, і без підказки шукатиме не `_vec_new`, а щось на кшталт `__Z7vec_newv`. Тому публічні заголовки обгортають:

```c
#ifndef MYLIB_H
#define MYLIB_H

#ifdef __cplusplus
extern "C" {
#endif

int mylib_init(void);

#ifdef __cplusplus
}
#endif

#endif
```

`__cplusplus` визначено лише компілятором C++, тож для C ці рядки зникають.

## 10. Організація проєкту

Типова структура:

```text
project/
├── include/project/   публічні заголовки (#include <project/vec.h>)
├── src/               .c і приватні заголовки
├── tests/             тести
├── build/             артефакти збірки (не в git)
└── Makefile або CMakeLists.txt
```

Правила, що добре масштабуються:

1. **Один модуль — пара `.h`/`.c`** з однаковими іменами.
2. **Префікс** для всіх публічних імен модуля: `vec_new`, `vec_push`, `VEC_MAX` — у C немає просторів імен.
3. **Мінімальний інтерфейс**: у заголовку лише те, що потрібно користувачам; усе інше — `static` у `.c`.
4. **Непрозорі типи** для структур, поля яких користувачам знати не треба.
5. **Власний заголовок — першим** у `.c`.
6. **Стражі включення** в кожному заголовку.
7. **Ніяких визначень** змінних і не-`inline` функцій у заголовках.
8. **Документувати володіння**: хто звільняє пам'ять, яку повертає функція.

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Договір і виконання** | `.h` — договір (що модуль обіцяє), `.c` — виконання; користувачі бачать лише договір |
| **Копіювання тексту** | `#include` вставляє текст; кожен `.c` після препроцесора — окремий великий файл, у якому є копії всіх заголовків |
| **Символи у `.o`** | заголовок не повинен породжувати символів; оголошення дають `U`, визначення в `.c` — `T`/`D`; компонувальник з'єднує `U` з `T` |
| **Граф залежностей** | файли — вершини, `#include` — ребра; зміна вершини змушує перекомпілювати все, що від неї залежить; попередні оголошення і непрозорі типи обрізають ребра |

**Ключовий приклад:** чому власний заголовок треба включати у власний `.c`.

Файл `temp.h`:

```c
#ifndef TEMP_H
#define TEMP_H

double c_to_f(double c);

#endif
```

Файл `temp.c`:

```c
float c_to_f(float c) {
    return c * 9 / 5 + 32;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "temp.h"

int main(void) {
    printf("%.1f\n", c_to_f(100));
    return 0;
}
```

```sh
clang -Wall temp.c main.c -o app && ./app
printf '#include "temp.h"\n' | cat - temp.c > tmp.c && mv tmp.c temp.c
clang -Wall -c temp.c
```

```text
$ clang -Wall temp.c main.c -o app && ./app
0.0
$ printf '#include "temp.h"\n' | cat - temp.c > tmp.c && mv tmp.c temp.c
$ clang -Wall -c temp.c
temp.c:2:7: error: conflicting types for 'c_to_f'
./temp.h:4:8: note: previous declaration is here
↩ код виходу: 1
```

1. **Договір.** `temp.h` обіцяє функцію `double → double`, а `temp.c` реалізував `float → float`. Без `#include "temp.h"` у `temp.c` ніхто не звірив виконання з договором.
2. **Копіювання тексту.** `main.c` бачить текст оголошення з `double`, `temp.c` — ні. Кожна одиниця трансляції «чесна» сама по собі, тому компілятор мовчить.
3. **Символи.** І `main.o`, і `temp.o` мають символ `_c_to_f` (`U` і `T`), і компонувальник їх з'єднує — типів він не знає. Програма передає `double` 100.0, а функція читає регістр як `float` — вийшло 0.0 замість 212.
4. **Граф.** Коли `temp.c` включив свій заголовок (друга команда дописала `#include "temp.h"` на початок файлу), оголошення і визначення зустрілися в одній одиниці трансляції, і компілятор видав `conflicting types` — помилку знайдено до запуску.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Прототипи вручну в кожному `.c` | розбіжності з визначенням не помічаються | один заголовок |
| `.c` не включає власний `.h` | невідповідність типів не ловиться | власний заголовок першим |
| Визначення змінної в `.h` (`int x;`) | `duplicate symbol` (або тихе злиття з `-fcommon`) | `extern int x;` у `.h`, `int x;` в одному `.c` |
| Тіло функції в `.h` без `static inline` | `duplicate symbol` | прототип у `.h` або `static inline` |
| Немає стражів включення | `redefinition` при повторному включенні | `#ifndef X_H …` або `#pragma once` |
| Заголовок не самодостатній | помилки залежать від порядку включень | включати потрібне в самому заголовку |
| Взаємне `#include` двох заголовків | неповні типи, загадкові помилки | попередні оголошення |
| `#include "file.c"` | дублікати символів, повільна збірка | компілювати `.c` окремо |
| Забути передати `.c` при збірці | `Undefined symbols` | усі `.c` або `make` |
| Немає `-I` для каталогу заголовків | `file not found` | `-I include` |
| Однакові імена `static` і не-`static` у різних модулях | конфлікти або плутанина | префікси модулів |
| Публічні структури, поля яких часто змінюються | перекомпіляція всього проєкту, зламаний ABI | непрозорі типи |
| Голий `inline` у заголовку | помилки компонування на `-O0` | `static inline` |

## Шпаргалка

```c
#ifndef PROJ_MODULE_H
#define PROJ_MODULE_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct Module Module;
struct Other;

enum { MODULE_MAX = 16 };
extern int module_debug;

Module *module_new(size_t cap);
void module_free(Module *m);
int module_add(Module *m, const struct Other *o);

static inline int module_is_valid(const Module *m) {
    return m != NULL;
}

#ifdef __cplusplus
}
#endif

#endif
```

```sh
clang -std=c17 -Wall -Wextra -I include -c src/module.c -o build/module.o
clang -std=c17 -Wall -Wextra -I include -c src/main.c -o build/main.o
clang build/module.o build/main.o -o build/app
clang -I include -MM src/*.c
```

- `.h` — оголошення, типи, макроси, `extern`, `static inline`; `.c` — визначення.
- Кожен `.c` включає власний `.h` першим.
- Стражі включення — проти повторів в одній одиниці трансляції; «без визначень у `.h`» — проти дублікатів між одиницями.
- Попередні оголошення `struct X;` — щоб розірвати цикли і зменшити залежності.
- Префікс модуля для всіх публічних імен; `static` для решти.

---

## Задачі для закріплення

### Рівень 1. Оголошення, визначення, заголовки

**1.** Розподіліть між `util.h` і `util.c`: а) `int util_max(int a, int b);`; б) тіло `util_max`; в) `typedef struct { int x, y; } Point;`; г) `static int helper(void) { … }`; д) `extern int util_calls;`; е) `int util_calls = 0;`; є) `#define UTIL_VERSION 3`.

**2.** Що станеться при збірці?

Файл `util.h`:

```c
int util_calls = 0;
int util_inc(void);
```

Файл `util.c`:

```c
#include "util.h"
int util_inc(void) { return ++util_calls; }
```

Файл `main.c`:

```c
#include "util.h"
int main(void) { util_inc(); return util_calls; }
```

```sh
clang util.c main.c -o app
```

**3.** Виправте попередню задачу і покажіть результат: заголовок оголошує змінну `extern`, `util.c` визначає її.

Файл `util.h`:

```c
#ifndef UTIL_H
#define UTIL_H
extern int util_calls;
int util_inc(void);
#endif
```

Файл `util.c`:

```c
#include "util.h"
int util_calls = 0;
int util_inc(void) { return ++util_calls; }
```

Файл `main.c`:

```c
#include "util.h"
int main(void) { util_inc(); util_inc(); return util_calls; }
```

```sh
clang util.c main.c -o app && ./app; echo "exit=$?"
```

**4.** Що станеться при збірці?

Файл `math2.h`:

```c
#ifndef MATH2_H
#define MATH2_H
int square(int x) { return x * x; }
#endif
```

Файл `a.c`:

```c
#include "math2.h"
int a(void) { return square(3); }
```

Файл `main.c`:

```c
#include "math2.h"
int a(void);
int main(void) { return a() + square(2); }
```

```sh
clang a.c main.c -o app
```

**5.** Що станеться при збірці, якщо функцію в заголовку зробити `static inline`?

Файл `math2.h`:

```c
#ifndef MATH2_H
#define MATH2_H
static inline int square(int x) { return x * x; }
#endif
```

Файл `a.c`:

```c
#include "math2.h"
int a(void) { return square(3); }
```

Файл `main.c`:

```c
#include "math2.h"
int a(void);
int main(void) { return a() + square(2); }
```

```sh
clang a.c main.c -o app && ./app; echo "exit=$?"
```

**6.** Що виведе послідовність команд?

Файл `greet.h`:

```c
#ifndef GREET_H
#define GREET_H
void greet(const char *name);
#endif
```

Файл `greet.c`:

```c
#include "greet.h"
#include <stdio.h>
void greet(const char *name) { printf("Hello, %s!\n", name); }
```

Файл `main.c`:

```c
#include "greet.h"
int main(int argc, char *argv[]) {
    greet(argc > 1 ? argv[1] : "world");
    return 0;
}
```

```sh
clang -c greet.c
clang -c main.c
clang greet.o main.o -o hello
./hello
./hello C
```

**7.** Що станеться при збірці, якщо забути передати `greet.c`?

Файл `greet.h`:

```c
#ifndef GREET_H
#define GREET_H
void greet(void);
#endif
```

Файл `main.c`:

```c
#include "greet.h"
int main(void) { greet(); return 0; }
```

```sh
clang main.c -o app
```

**8.** Що покаже `nm` для об'єктного файлу, зібраного з файлу, що лише включає заголовок з оголошеннями?

Файл `api.h`:

```c
#ifndef API_H
#define API_H
typedef struct { int id; } Item;
enum { API_LIMIT = 10 };
int api_count(void);
extern int api_errors;
#endif
```

Файл `empty.c`:

```c
#include "api.h"
```

```sh
clang -c empty.c
nm empty.o | grep -v ltmp | wc -l | tr -d ' '
```

### Рівень 2. Стражі включення

**9.** Що станеться при компіляції?

Файл `color.h`:

```c
enum Color { RED, GREEN, BLUE };
```

Файл `palette.h`:

```c
#include "color.h"
enum Color favorite(void);
```

Файл `main.c`:

```c
#include "color.h"
#include "palette.h"
int main(void) { return RED; }
```

```sh
clang -c main.c
```

**10.** Що виведе програма після додавання стражів?

Файл `color.h`:

```c
#ifndef COLOR_H
#define COLOR_H
enum Color { RED, GREEN, BLUE };
#endif
```

Файл `palette.h`:

```c
#ifndef PALETTE_H
#define PALETTE_H
#include "color.h"
enum Color favorite(void);
#endif
```

Файл `palette.c`:

```c
#include "palette.h"
enum Color favorite(void) { return BLUE; }
```

Файл `main.c`:

```c
#include <stdio.h>
#include "color.h"
#include "palette.h"
int main(void) { printf("%d\n", favorite()); return 0; }
```

```sh
clang palette.c main.c -o app && ./app
```

**11.** Що виведе команда (скільки разів вміст `point.h` потрапить у результат препроцесора)?

Файл `point.h`:

```c
#pragma once
struct Point { int x, y; };
```

Файл `main.c`:

```c
#include "point.h"
#include "point.h"
#include "point.h"
int main(void) { return 0; }
```

```sh
clang -E -P main.c | grep -c 'struct Point'
```

**12.** Що станеться, якщо два різні заголовки випадково мають однаковий страж?

Файл `list.h`:

```c
#ifndef UTILS_H
#define UTILS_H
typedef struct { int len; } List;
#endif
```

Файл `map.h`:

```c
#ifndef UTILS_H
#define UTILS_H
typedef struct { int size; } Map;
#endif
```

Файл `main.c`:

```c
#include "list.h"
#include "map.h"
int main(void) { Map m = {0}; List l = {0}; return m.size + l.len; }
```

```sh
clang -c main.c
```

**13.** Від чого захищають стражі включення, а від чого — ні?

### Рівень 3. Самодостатність і порядок

**14.** Що станеться при компіляції?

Файл `buf.h`:

```c
#ifndef BUF_H
#define BUF_H
typedef struct { uint8_t *data; size_t len; } Buf;
#endif
```

Файл `main.c`:

```c
#include "buf.h"
int main(void) { return 0; }
```

```sh
clang -c main.c
```

**15.** Що станеться, якщо в `main.c` змінити порядок включень?

Файл `buf.h`:

```c
#ifndef BUF_H
#define BUF_H
typedef struct { uint8_t *data; size_t len; } Buf;
#endif
```

Файл `main.c`:

```c
#include <stdint.h>
#include <stddef.h>
#include "buf.h"
int main(void) { Buf b = {0}; return (int)b.len; }
```

```sh
clang -c main.c && echo compiled
```

**16.** Чому у `module.c` власний заголовок `"module.h"` включають першим?

**17.** Що таке принцип «включай те, що використовуєш» і чому транзитивні включення ненадійні?

**18.** Перевірте, чи заголовок самодостатній, скомпілювавши його окремо.

Файл `log.h`:

```c
#ifndef LOG_H
#define LOG_H
#include <stdio.h>
void log_to(FILE *f, const char *msg);
size_t log_count(void);
#endif
```

```sh
clang -fsyntax-only -x c log.h && echo self-contained
```

**19.** Що виведе програма, якщо заголовок з `#include <stdio.h>` всередині включено двічі, а `<stdio.h>` ще й окремо?

Файл `out.h`:

```c
#ifndef OUT_H
#define OUT_H
#include <stdio.h>
static inline void out(const char *s) { fputs(s, stdout); }
#endif
```

Файл `main.c`:

```c
#include <stdio.h>
#include "out.h"
#include "out.h"
int main(void) { out("ok\n"); printf("%d\n", EOF); return 0; }
```

```sh
clang -Wall main.c -o app && ./app
```

### Рівень 4. Попередні оголошення і цикли

**20.** Що станеться при компіляції?

Файл `a.h`:

```c
#ifndef A_H
#define A_H
#include "b.h"
typedef struct A { struct B *b; int value; } A;
#endif
```

Файл `b.h`:

```c
#ifndef B_H
#define B_H
#include "a.h"
typedef struct B { A *a; } B;
#endif
```

Файл `main.c`:

```c
#include "a.h"
int main(void) { A x = {0}; return x.value; }
```

```sh
clang -c main.c
```

**21.** Що виведе програма після виправлення циклу попередніми оголошеннями?

Файл `a.h`:

```c
#ifndef A_H
#define A_H
struct B;
typedef struct A { struct B *b; int value; } A;
#endif
```

Файл `b.h`:

```c
#ifndef B_H
#define B_H
struct A;
typedef struct B { struct A *a; int weight; } B;
#endif
```

Файл `main.c`:

```c
#include <stdio.h>
#include "a.h"
#include "b.h"
int main(void) {
    A x = {NULL, 5};
    B y = {&x, 3};
    x.b = &y;
    printf("%d %d\n", x.b->weight, y.a->value);
    return 0;
}
```

```sh
clang -Wall main.c -o app && ./app
```

**22.** Що станеться при компіляції?

Файл `shape.h`:

```c
#ifndef SHAPE_H
#define SHAPE_H
struct Shape;
double shape_area(const struct Shape *s);
#endif
```

Файл `main.c`:

```c
#include "shape.h"
int main(void) {
    struct Shape s;
    return (int)shape_area(&s);
}
```

```sh
clang -c main.c
```

**23.** Що дозволено робити з неповним типом `struct X` (оголошеним, але не визначеним)?

**24.** Чому попереднє оголошення в заголовку прискорює перекомпіляцію великого проєкту?

**25.** Що виведе програма?

Файл `list.h`:

```c
#ifndef LIST_H
#define LIST_H
struct Node;
struct Node *list_push(struct Node *head, int v);
int list_sum(const struct Node *head);
void list_free(struct Node *head);
#endif
```

Файл `list.c`:

```c
#include "list.h"
#include <stdlib.h>

struct Node {
    int v;
    struct Node *next;
};

struct Node *list_push(struct Node *head, int v) {
    struct Node *n = malloc(sizeof *n);
    if (!n) return head;
    n->v = v;
    n->next = head;
    return n;
}

int list_sum(const struct Node *head) {
    int s = 0;
    for (; head; head = head->next) s += head->v;
    return s;
}

void list_free(struct Node *head) {
    while (head) {
        struct Node *next = head->next;
        free(head);
        head = next;
    }
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "list.h"

int main(void) {
    struct Node *l = NULL;
    for (int i = 1; i <= 4; i++) l = list_push(l, i * i);
    printf("%d\n", list_sum(l));
    list_free(l);
    return 0;
}
```

```sh
clang -Wall list.c main.c -o app && ./app
```

### Рівень 5. Модулі і інкапсуляція

**26.** Що виведе програма?

Файл `bank.h`:

```c
#ifndef BANK_H
#define BANK_H
typedef struct Account Account;
Account *account_open(long initial);
int account_withdraw(Account *a, long amount);
long account_balance(const Account *a);
void account_close(Account *a);
#endif
```

Файл `bank.c`:

```c
#include "bank.h"
#include <stdlib.h>

struct Account {
    long balance;
    int ops;
};

Account *account_open(long initial) {
    Account *a = malloc(sizeof *a);
    if (a) *a = (Account){initial, 0};
    return a;
}

int account_withdraw(Account *a, long amount) {
    if (amount <= 0 || amount > a->balance) return -1;
    a->balance -= amount;
    a->ops++;
    return 0;
}

long account_balance(const Account *a) {
    return a->balance;
}

void account_close(Account *a) {
    free(a);
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "bank.h"

int main(void) {
    Account *a = account_open(100);
    int r1 = account_withdraw(a, 30);
    int r2 = account_withdraw(a, 500);
    printf("%d %d %ld\n", r1, r2, account_balance(a));
    account_close(a);
    return 0;
}
```

```sh
clang -Wall bank.c main.c -o app && ./app
```

**27.** Що станеться, якщо `main.c` спробує змінити баланс напряму?

Файл `bank.h`:

```c
#ifndef BANK_H
#define BANK_H
typedef struct Account Account;
Account *account_open(long initial);
#endif
```

Файл `main.c`:

```c
#include "bank.h"
int main(void) {
    Account *a = account_open(100);
    a->balance = 1000000;
    return 0;
}
```

```sh
clang -c main.c
```

**28.** Що станеться при збірці, якщо дві бібліотеки мають однакову не-`static` допоміжну функцію?

Файл `json.c`:

```c
int parse_number(const char *s) { return s[0] - '0'; }
int json_get(void) { return parse_number("7"); }
```

Файл `csv.c`:

```c
int parse_number(const char *s) { return (s[0] - '0') * 10; }
int csv_get(void) { return parse_number("4"); }
```

Файл `main.c`:

```c
int json_get(void);
int csv_get(void);
int main(void) { return json_get() + csv_get(); }
```

```sh
clang json.c csv.c main.c -o app
```

**29.** Виправте попередню задачу, зробивши допоміжні функції `static`, і покажіть результат.

Файл `json.c`:

```c
static int parse_number(const char *s) { return s[0] - '0'; }
int json_get(void) { return parse_number("7"); }
```

Файл `csv.c`:

```c
static int parse_number(const char *s) { return (s[0] - '0') * 10; }
int csv_get(void) { return parse_number("4"); }
```

Файл `main.c`:

```c
#include <stdio.h>
int json_get(void);
int csv_get(void);
int main(void) { printf("%d\n", json_get() + csv_get()); return 0; }
```

```sh
clang json.c csv.c main.c -o app && ./app
```

**30.** Чому в C прийнято давати всім публічним іменам модуля префікс (`vec_push`, `VEC_MAX`)?

### Рівень 6. Збірка проєкту з каталогами

**31.** Що виведе послідовність команд?

Файл `include/mathx.h`:

```c
#ifndef MATHX_H
#define MATHX_H
long mathx_gcd(long a, long b);
long mathx_lcm(long a, long b);
#endif
```

Файл `src/mathx.c`:

```c
#include "mathx.h"

long mathx_gcd(long a, long b) {
    while (b) {
        long t = a % b;
        a = b;
        b = t;
    }
    return a < 0 ? -a : a;
}

long mathx_lcm(long a, long b) {
    return a / mathx_gcd(a, b) * b;
}
```

Файл `src/main.c`:

```c
#include <stdio.h>
#include "mathx.h"

int main(void) {
    printf("%ld %ld\n", mathx_gcd(84, 36), mathx_lcm(4, 6));
    return 0;
}
```

```sh
mkdir -p build
clang -Wall -I include -c src/mathx.c -o build/mathx.o
clang -Wall -I include -c src/main.c -o build/main.o
clang build/mathx.o build/main.o -o build/app
./build/app
```

**32.** Що станеться, якщо забути `-I include`?

Файл `include/mathx.h`:

```c
long mathx_gcd(long a, long b);
```

Файл `src/main.c`:

```c
#include "mathx.h"
int main(void) { return 0; }
```

```sh
clang -c src/main.c -o main.o
```

**33.** Що виведе команда?

Файл `include/a.h`:

```c
#ifndef A_H
#define A_H
#include "b.h"
int a(void);
#endif
```

Файл `include/b.h`:

```c
#ifndef B_H
#define B_H
int b(void);
#endif
```

Файл `src/a.c`:

```c
#include "a.h"
int a(void) { return b() + 1; }
```

Файл `src/main.c`:

```c
#include "a.h"
int main(void) { return a(); }
```

```sh
clang -I include -MM src/a.c src/main.c | sed '/SDKSettings/d'
```

**34.** Які файли треба перекомпілювати в проєкті з §6 (vec, stats, main), якщо змінити: а) тіло `vec_push`; б) прототип `vec_get` у `vec.h`; в) поле `cap` у `struct Vec`; г) `stats_range` у `stats.h`?

**35.** Чому не варто писати `#include "vec.c"` замість компіляції `vec.c` окремо?

### Рівень 7. Типи, константи, `inline`, C++

**36.** Що станеться при збірці і що надрукує програма?

Файл `limits.h`:

```c
#ifndef MY_LIMITS_H
#define MY_LIMITS_H
enum { NAME_MAX_LEN = 8 };
static const double TAX = 0.2;
#endif
```

Файл `a.c`:

```c
#include "limits.h"
double with_tax(double x) { return x * (1 + TAX); }
```

Файл `main.c`:

```c
#include <stdio.h>
#include "limits.h"
double with_tax(double x);
int main(void) {
    char name[NAME_MAX_LEN];
    printf("%zu %.1f\n", sizeof name, with_tax(100));
    return 0;
}
```

```sh
clang -Wall a.c main.c -o app && ./app
```

**37.** Що станеться при збірці, якщо структура в двох файлах визначена по-різному?

Файл `a.c`:

```c
struct Pair { int first; int second; };
int read_second(const struct Pair *p) { return p->second; }
```

Файл `main.c`:

```c
#include <stdio.h>
struct Pair { int second; int first; };
int read_second(const struct Pair *p);
int main(void) {
    struct Pair p = {.first = 1, .second = 2};
    printf("%d\n", read_second(&p));
    return 0;
}
```

```sh
clang -Wall a.c main.c -o app && ./app
```

**38.** Що станеться при збірці з `-O0`?

Файл `fast.h`:

```c
#ifndef FAST_H
#define FAST_H
inline int fast_abs(int x) { return x < 0 ? -x : x; }
#endif
```

Файл `main.c`:

```c
#include <stdio.h>
#include "fast.h"
int main(void) { printf("%d\n", fast_abs(-5)); return 0; }
```

```sh
clang -std=c17 -O0 main.c -o app
```

**39.** Що станеться при компіляції заголовка як C++ (без `extern "C"` компілятор прикрасив би ім'я)?

Файл `api.h`:

```c
#ifndef API_H
#define API_H
#ifdef __cplusplus
extern "C" {
#endif
int api_version(void);
#ifdef __cplusplus
}
#endif
#endif
```

Файл `api.c`:

```c
#include "api.h"
int api_version(void) { return 3; }
```

Файл `main.cpp`:

```c
#include <cstdio>
#include "api.h"
int main() { std::printf("%d\n", api_version()); return 0; }
```

```sh
clang -c api.c
clang++ -c main.cpp
nm main.o | grep api
clang++ api.o main.o -o app && ./app
```

**40.** Що станеться без `extern "C"`?

Файл `api.h`:

```c
int api_version(void);
```

Файл `api.c`:

```c
#include "api.h"
int api_version(void) { return 3; }
```

Файл `main.cpp`:

```c
#include "api.h"
int main() { return api_version(); }
```

```sh
clang -c api.c
clang++ -c main.cpp
nm main.o | grep api
clang++ api.o main.o -o app
```

**41.** Що виведе команда?

Файл `a.h`:

```c
#ifndef A_H
#define A_H
#define A_VALUE 1
#endif
```

Файл `main.c`:

```c
#include "a.h"
#include "a.h"
#ifdef A_H
int guard_defined = A_VALUE;
#endif
```

```sh
clang -E -P main.c
```

### Рівень 8. Розуміння

**42.** Опишіть, що відбувається на кожному етапі збірки проєкту `main.c` + `vec.c` + `vec.h`, і де саме «зустрічаються» файли.

**43.** Чому компонувальник не помічає, що функцію оголошено з одними типами, а визначено з іншими?

**44.** Коли структуру варто визначати в заголовку відкрито, а коли робити непрозорою?

**45.** Що виведе програма?

Файл `counter.h`:

```c
#ifndef COUNTER_H
#define COUNTER_H
static int instances = 0;
static inline void counter_touch(void) { instances++; }
int other_file_instances(void);
#endif
```

Файл `other.c`:

```c
#include "counter.h"
int other_file_instances(void) {
    counter_touch();
    counter_touch();
    return instances;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "counter.h"
int main(void) {
    counter_touch();
    int o = other_file_instances();
    printf("%d %d\n", instances, o);
    return 0;
}
```

```sh
clang -Wall other.c main.c -o app && ./app
```

### Рівень 9. Напишіть самі

**46.** Напишіть заголовок `minmax.h` для модуля з функціями `int mm_min(const int *a, size_t n)` і `int mm_max(const int *a, size_t n)`: стражі, самодостатність (`size_t`), маленька `static inline` функція `int mm_clamp(int v, int lo, int hi)`. Реалізація функцій — нижче в тому самому розв'язку.

**47.** Напишіть модуль-лічильник слів з прихованим станом: функції `void wc_feed(const char *text)` (додає слова з тексту), `long wc_total(void)` і `void wc_reset(void)`; стан — лише `static` змінні модуля.

**48.** Напишіть непрозорий тип черги цілих `Queue` (кільцевий буфер фіксованої місткості): `Queue *queue_new(size_t cap)`, `int queue_push(Queue *q, int v)` (−1, якщо повна), `int queue_pop(Queue *q, int *out)` (−1, якщо порожня), `void queue_free(Queue *q)`. Структура визначена лише в реалізації.

**49.** Напишіть модуль логування з глобальним рівнем: `extern int log_level;` для заголовка, визначення `int log_level = 1;` і функцію `int log_msg(int level, const char *msg)`, яка друкує `"[L<level>] msg"` і повертає 1, лише якщо `level <= log_level`, інакше повертає 0.

**50.** Напишіть пару «конструктор/деструктор» для відкритої структури `typedef struct { char *name; int *scores; size_t n; } Record;`: `int record_init(Record *r, const char *name, size_t n)` (виділяє копію імені і масив нулів, при помилці звільняє вже виділене і повертає −1) і `void record_destroy(Record *r)` (звільняє і обнуляє поля).

### Відповіді

1. У `util.h`: а), в), д), є). У `util.c`: б), г), е). Заголовок містить лише те, що не створює символів у об'єктному файлі; визначення функцій і змінних, а також приватна `static`-функція — у реалізації.
2. Вивід команд:

   ```text
   duplicate symbol '_util_calls' in:
       main.o
       util.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

3. `exit=2`
4. Вивід команд:

   ```text
   duplicate symbol '_square' in:
       a.o
       main.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   Стражі включення не допомагають: вони працюють усередині однієї одиниці трансляції, а тут визначення потрапило в дві різні.
5. `exit=13`
6. Вивід команд:

   ```text
   $ clang -c greet.c
   $ clang -c main.c
   $ clang greet.o main.o -o hello
   $ ./hello
   Hello, world!
   $ ./hello C
   Hello, C!
   ```

7. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_greet", referenced from:
         _main in main.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

8. Вивід команд:

   ```text
   $ clang -c empty.c
   $ nm empty.o | grep -v ltmp | wc -l | tr -d ' '
   0
   ```
   Правильний заголовок не створює жодного символу: оголошення, типи, `enum` і `extern` існують лише для компілятора.
9. Вивід команд:

   ```text
   In file included from main.c:2:
   In file included from ./palette.h:1:
   ./color.h:1:6: error: redefinition of 'Color'
   main.c:1:10: note: './color.h' included multiple times, additional include site here
   ./palette.h:1:10: note: './color.h' included multiple times, additional include site here
   ./color.h:1:6: note: unguarded header; consider using #ifdef guards or #pragma once
   In file included from main.c:2:
   In file included from ./palette.h:1:
   ./color.h:1:14: error: redefinition of enumerator 'RED'
   main.c:1:10: note: './color.h' included multiple times, additional include site here
   ./palette.h:1:10: note: './color.h' included multiple times, additional include site here
   ./color.h:1:14: note: unguarded header; consider using #ifdef guards or #pragma once
   In file included from main.c:2:
   In file included from ./palette.h:1:
   ./color.h:1:19: error: redefinition of enumerator 'GREEN'
   main.c:1:10: note: './color.h' included multiple times, additional include site here
   ./palette.h:1:10: note: './color.h' included multiple times, additional include site here
   ./color.h:1:19: note: unguarded header; consider using #ifdef guards or #pragma once
   In file included from main.c:2:
   In file included from ./palette.h:1:
   ./color.h:1:26: error: redefinition of enumerator 'BLUE'
   main.c:1:10: note: './color.h' included multiple times, additional include site here
   ./palette.h:1:10: note: './color.h' included multiple times, additional include site here
   ./color.h:1:26: note: unguarded header; consider using #ifdef guards or #pragma once
   ↩ код виходу: 1
   ```

10. `2`
11. `1`
12. Вивід команд:

   ```text
   main.c:3:18: error: use of undeclared identifier 'Map'
   main.c:3:52: error: use of undeclared identifier 'm'
   ↩ код виходу: 1
   ```
   Другий заголовок побачив, що `UTILS_H` вже визначено, і весь його вміст пропущено — тип `Map` не з'явився. Тому стражі називають за шляхом файлу.
13. Захищають від повторного включення одного заголовка в одну одиницю трансляції (повторні визначення типів, макросів — помилки компіляції `redefinition`). Не захищають від того, що визначення змінної чи функції в заголовку потрапить у кілька різних одиниць трансляції: кожен `.c` компілюється з чистого стану препроцесора, і в кожному `.o` буде свій символ — `duplicate symbol` при компонуванні.
14. Вивід команд:

   ```text
   In file included from main.c:1:
   ./buf.h:3:18: error: unknown type name 'uint8_t'
   ./buf.h:3:33: error: unknown type name 'size_t'
   ↩ код виходу: 1
   ```

15. `compiled`. Компіляція проходить лише тому, що потрібні заголовки випадково включено раніше. Заголовок усе одно несамодостатній — правильно додати `#include <stdint.h>` і `#include <stddef.h>` у сам `buf.h`.
16. Так `module.h` компілюється без жодних попередніх включень, і якщо він не самодостатній (використовує `size_t`, `FILE` тощо без власних `#include`), помилка з'явиться одразу в його ж модулі, а не у випадкового користувача. Крім того, власний заголовок у власному `.c` звіряє прототипи з визначеннями.
17. Кожен файл включає заголовки для всіх імен, які використовує безпосередньо, навіть якщо вони вже потрапили через інший заголовок. Транзитивне включення — деталь реалізації іншого заголовка: якщо його автор прибере непотрібний йому `#include`, ваш код перестане компілюватися. Прямі включення роблять залежності явними і стійкими.
18. `self-contained`. `<stdio.h>` визначає і `FILE`, і `size_t`, тому заголовок компілюється сам. Команда `-fsyntax-only -x c заголовок.h` — простий спосіб перевірити самодостатність.
19. Вивід команд:

   ```text
   ok
   -1
   ```
   Системні заголовки теж мають стражі, тому повторні включення безпечні.
20. Вивід команд:

   ```text
   In file included from main.c:1:
   In file included from ./a.h:3:
   ./b.h:4:20: error: unknown type name 'A'
   ↩ код виходу: 1
   ```
   `main.c` включає `a.h` → той включає `b.h` → `b.h` включає `a.h`, але страж уже визначений, тож нічого не вставлено, і в `b.h` ім'я `A` ще невідоме. Рішення — попереднє оголошення `struct A;` у `b.h` і `struct A *a` замість включення.
21. `3 5`
22. Вивід команд:

   ```text
   main.c:3:18: error: variable has incomplete type 'struct Shape'
   ./shape.h:3:8: note: forward declaration of 'struct Shape'
   ↩ код виходу: 1
   ```
   З неповним типом можна працювати лише через вказівники: змінна за значенням потребує розміру, якого компілятор не знає.
23. Оголошувати вказівники `struct X *p`, передавати і повертати їх з функцій, порівнювати і присвоювати вказівники, оголошувати функції з параметрами `struct X *`, оголошувати `extern struct X x;`. Не можна: створювати змінну типу `struct X`, брати `sizeof(struct X)`, звертатися до полів (`p->field`), виконувати арифметику над `struct X *` чи індексувати.
24. Якщо заголовок `render.h` використовує `struct Scene` лише через вказівник і пише `struct Scene;` замість `#include "scene.h"`, то файли, що включають `render.h`, не залежать від `scene.h`. Зміна полів `Scene` змусить перекомпілювати лише тих, хто справді включає `scene.h`, а не всіх користувачів `render.h`. Граф залежностей стає меншим.
25. `30`
26. `0 -1 70`
27. Вивід команд:

   ```text
   main.c:4:6: error: incomplete definition of type 'Account' (aka 'struct Account')
   ./bank.h:3:16: note: forward declaration of 'struct Account'
   ↩ код виходу: 1
   ```

28. Вивід команд:

   ```text
   duplicate symbol '_parse_number' in:
       csv.o
       json.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   Обидві допоміжні функції мають зовнішнє зв'язування. Рішення — `static` (вони не потрібні поза своїм файлом) або префікси модулів.
29. `47`
30. У C немає просторів імен: усі функції і глобальні змінні із зовнішнім зв'язуванням живуть в одному глобальному просторі всієї програми, разом з усіма бібліотеками. Префікс модуля практично виключає конфлікти імен (`init`, `parse`, `count` є майже скрізь), показує, з якого модуля ім'я, і полегшує пошук по коду.
31. Вивід команд:

   ```text
   $ mkdir -p build
   $ clang -Wall -I include -c src/mathx.c -o build/mathx.o
   $ clang -Wall -I include -c src/main.c -o build/main.o
   $ clang build/mathx.o build/main.o -o build/app
   $ ./build/app
   12 12
   ```

32. Вивід команд:

   ```text
   src/main.c:1:10: fatal error: 'mathx.h' file not found
   ↩ код виходу: 1
   ```
   Лапки шукають файл поряд з `src/main.c`, тобто в `src/`, а там його немає.
33. Вивід команд:

   ```text
   a.o: \
     src/a.c include/a.h include/b.h
   main.o: \
     src/main.c include/a.h include/b.h
   ```
   Обидва файли залежать і від `a.h`, і (транзитивно) від `b.h`: зміна `b.h` перекомпілює обидва.
34. а) лише `vec.c` → `vec.o`, потім перекомпонувати. б) усі три: `vec.c`, `stats.c` (включає `stats.h` → `vec.h`) і `main.c`. в) лише `vec.c`: структура визначена в `vec.c`, користувачі бачать лише неповний тип. г) `stats.c` і `main.c` — обидва включають `stats.h`.
35. Тоді код `vec.c` компілюється в складі кожного файлу, що його включає: якщо таких два, у двох `.o` будуть однакові символи — `duplicate symbol`. Навіть з одним включенням втрачається окрема компіляція: будь-яка зміна змушує перекомпілювати все разом, а `static`-функції «модуля» стають видимими всьому файлу-включнику. Виняток — свідомі «unity build» і односвайлові бібліотеки, де так задумано.
36. `8 120.0`. Константа `enum` не створює символу, `static const` — внутрішній для кожного файлу; конфліктів немає. `enum` придатний як розмір масиву.
37. `1`. Помилки немає: типи не мають зв'язування і компонувальник їх не бачить. Файли по-різному розуміють розкладку — `read_second` прочитала перше поле. Тому структура визначається один раз — у заголовку.
38. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_fast_abs", referenced from:
         _main in main.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

39. Вивід команд:

   ```text
   $ clang -c api.c
   $ clang++ -c main.cpp
   $ nm main.o | grep api
                    U _api_version
   $ clang++ api.o main.o -o app && ./app
   3
   ```
   Завдяки `extern "C"` код на C++ шукає незмінене ім'я `_api_version`, яке визначає `api.o`.
40. Вивід команд:

   ```text
   $ clang -c api.c
   $ clang++ -c main.cpp
   $ nm main.o | grep api
                    U __Z11api_versionv
   $ clang++ api.o main.o -o app
   Undefined symbols for architecture arm64:
     "api_version()", referenced from:
         _main in main.o
      NOTE: found '_api_version' in api.o, declaration possibly missing 'extern "C"'
   ld: symbol(s) not found for architecture arm64
   clang++: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   C++ прикрасив ім'я до `__Z11api_versionv` (кодує типи параметрів для перевантаження), а `api.o` визначає просте `_api_version`.
41. `int guard_defined = 1;`. Після першого включення макрос стражу залишається визначеним до кінця одиниці трансляції; другий вміст пропущено цілком.
42. Препроцесор окремо для `main.c` і `vec.c` вставляє текст `vec.h` — кожен файл отримує власну копію оголошень. Компілятор окремо перетворює кожну одиницю трансляції на `.o`: у `vec.o` функції визначено (`T`), у `main.o` вони лише використовуються (`U`). Файли вперше «зустрічаються» лише на компонуванні: компонувальник зіставляє невизначені символи `main.o` з визначеними у `vec.o` і з бібліотеками, перевіряючи тільки імена.
43. Об'єктні файли C містять лише імена символів без інформації про типи (у C імена не «прикрашаються», на відміну від C++). Типи перевіряє тільки компілятор, і лише в межах однієї одиниці трансляції. Якщо оголошення (у `main.c`) і визначення (у `vec.c`) ніколи не опиняються в одній одиниці, розбіжність непомітна і дає UB. Захист — спільний заголовок, включений і в модуль, і в користувачів.
44. Відкрито — коли користувачам потрібно створювати значення на стеку, копіювати їх, звертатися до полів без накладних витрат і поля стабільні: прості значення (`Point`, `Summary`, `Color`). Непрозорою — коли структура має інваріанти, внутрішні ресурси (купа, файли), часто змінюється, або це API бібліотеки, де важлива бінарна сумісність: користувачі працюють лише через вказівник і функції, а реалізація може змінюватися без перекомпіляції користувачів.
45. `1 2`. `static`-змінна в заголовку — окрема копія в кожній одиниці трансляції. Компонується без помилок, але «спільного» лічильника немає — класична пастка.
46. Один з розв'язків:

   ```c
   #ifndef MINMAX_H
   #define MINMAX_H
   
   #include <stddef.h>
   
   int mm_min(const int *a, size_t n);
   int mm_max(const int *a, size_t n);
   
   static inline int mm_clamp(int v, int lo, int hi) {
       return v < lo ? lo : v > hi ? hi : v;
   }
   
   #endif
   
   int mm_min(const int *a, size_t n) {
       int m = a[0];
       for (size_t i = 1; i < n; i++) if (a[i] < m) m = a[i];
       return m;
   }
   
   int mm_max(const int *a, size_t n) {
       int m = a[0];
       for (size_t i = 1; i < n; i++) if (a[i] > m) m = a[i];
       return m;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <ctype.h>
   
   static long wc_count = 0;
   
   void wc_feed(const char *text) {
       int in_word = 0;
       for (const char *p = text; *p; p++) {
           if (isspace((unsigned char)*p)) in_word = 0;
           else if (!in_word) {
               in_word = 1;
               wc_count++;
           }
       }
   }
   
   long wc_total(void) {
       return wc_count;
   }
   
   void wc_reset(void) {
       wc_count = 0;
   }
   ```

48. Один з розв'язків:

   ```c
   #include <stdlib.h>
   
   typedef struct Queue Queue;
   
   struct Queue {
       int *data;
       size_t cap, head, len;
   };
   
   Queue *queue_new(size_t cap) {
       Queue *q = malloc(sizeof *q);
       if (!q) return NULL;
       q->data = malloc(cap * sizeof *q->data);
       if (!q->data) {
           free(q);
           return NULL;
       }
       q->cap = cap;
       q->head = q->len = 0;
       return q;
   }
   
   int queue_push(Queue *q, int v) {
       if (q->len == q->cap) return -1;
       q->data[(q->head + q->len) % q->cap] = v;
       q->len++;
       return 0;
   }
   
   int queue_pop(Queue *q, int *out) {
       if (q->len == 0) return -1;
       *out = q->data[q->head];
       q->head = (q->head + 1) % q->cap;
       q->len--;
       return 0;
   }
   
   void queue_free(Queue *q) {
       if (q) free(q->data);
       free(q);
   }
   ```

49. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   extern int log_level;
   
   int log_level = 1;
   
   int log_msg(int level, const char *msg) {
       if (level > log_level) return 0;
       printf("[L%d] %s\n", level, msg);
       return 1;
   }
   ```

50. Один з розв'язків:

   ```c
   #include <stdlib.h>
   #include <string.h>
   
   typedef struct {
       char *name;
       int *scores;
       size_t n;
   } Record;
   
   int record_init(Record *r, const char *name, size_t n) {
       r->name = malloc(strlen(name) + 1);
       r->scores = calloc(n ? n : 1, sizeof *r->scores);
       if (!r->name || !r->scores) {
           free(r->name);
           free(r->scores);
           r->name = NULL;
           r->scores = NULL;
           r->n = 0;
           return -1;
       }
       strcpy(r->name, name);
       r->n = n;
       return 0;
   }
   
   void record_destroy(Record *r) {
       free(r->name);
       free(r->scores);
       r->name = NULL;
       r->scores = NULL;
       r->n = 0;
   }
   ```

