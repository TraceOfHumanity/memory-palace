# C: структури, об'єднання, перелічення, `typedef`

Структура (`struct`) об'єднує кілька значень різних типів в один об'єкт — це головний засіб моделювання даних у C: точка, рядок таблиці, вузол списку, заголовок файлу. Об'єднання (`union`) дозволяє зберігати в одному місці пам'яті різні типи по черзі. Перелічення (`enum`) дає імена цілим константам. `typedef` створює короткі імена типів. Ця нотатка — про оголошення, ініціалізацію, доступ через `.` і `->`, копіювання, вирівнювання і «дірки» в структурах, гнучкі масиви, бітові поля, тегові об'єднання і непрозорі типи.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [07-pointers.md](07-pointers.md), [10-dynamic-memory.md](10-dynamic-memory.md), [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md), [03-data-types.md](03-data-types.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Оголошення структури

```c
struct Point {
    int x;
    int y;
};
```

- `Point` — **тег** структури. Повна назва типу — `struct Point` (два слова).
- `x`, `y` — **поля** (члени).
- Після `}` обов'язкова `;`.

```c
#include <stdio.h>

struct Point {
    int x;
    int y;
};

struct Rect {
    struct Point top_left;
    struct Point size;
    const char *label;
};

int main(void) {
    struct Point p;
    p.x = 3;
    p.y = 4;
    struct Rect r = {{0, 0}, {10, 5}, "box"};
    r.top_left.x = 1;
    printf("%d %d | %d %d %d %s\n", p.x, p.y, r.top_left.x, r.size.x, r.size.y, r.label);
    return 0;
}
```

```text
▶ 3 4 | 1 10 5 box
```

Структури можуть вкладатися одна в одну: `r.top_left.x`.

## 2. Ініціалізація

```c
#include <stdio.h>

struct Config {
    const char *host;
    int port;
    int timeout;
    double ratio;
};

int main(void) {
    struct Config a = {"localhost", 8080, 30, 0.5};
    struct Config b = {"example.org", 443};
    struct Config c = {.port = 22, .host = "ssh.local"};
    struct Config d = {0};
    printf("%s:%d %d %.1f\n", a.host, a.port, a.timeout, a.ratio);
    printf("%s:%d %d %.1f\n", b.host, b.port, b.timeout, b.ratio);
    printf("%s:%d %d\n", c.host, c.port, c.timeout);
    printf("%s %d\n", d.host == NULL ? "null" : d.host, d.port);
    return 0;
}
```

```text
⚠ рядок 12: missing field 'timeout' initializer [-Wmissing-field-initializers]
▶ localhost:8080 30 0.5
▶ example.org:443 0 0.0
▶ ssh.local:22 0
▶ null 0
```

- **Позиційна** ініціалізація: значення йдуть у порядку полів (`-Wextra` попереджає, якщо позиційний список неповний).
- Поля без значення **обнуляються** (числа — 0, вказівники — `NULL`).
- **Designated initializers** (C99): `.поле = значення` у будь-якому порядку — найнадійніший спосіб, бо не залежить від порядку полів.
- `= {0}` — усі поля нулі (у C23 можна `= {}`).

Без ініціалізатора локальна структура містить сміття.

**Складений літерал** створює тимчасову структуру у виразі:

```c
#include <stdio.h>

struct Point {
    int x, y;
};

int dot(struct Point a, struct Point b) {
    return a.x * b.x + a.y * b.y;
}

int main(void) {
    printf("%d\n", dot((struct Point){1, 2}, (struct Point){.x = 3, .y = 4}));
    struct Point p = {1, 1};
    p = (struct Point){5, 6};
    printf("%d %d\n", p.x, p.y);
    return 0;
}
```

```text
▶ 11
▶ 5 6
```

Присвоїти структурі список `p = {5, 6};` не можна — лише складений літерал.

## 3. Копіювання, передача, порівняння

Структури, на відміну від масивів, можна **присвоювати** і **повертати з функцій** — копіюються всі байти, включно з масивами всередині:

```c
#include <stdio.h>
#include <string.h>

struct Player {
    char name[16];
    int score;
};

struct Player bonus(struct Player p) {
    p.score += 100;
    return p;
}

int main(void) {
    struct Player a = {"Ann", 50};
    struct Player b = a;
    strcpy(b.name, "Bob");
    struct Player c = bonus(a);
    printf("%s %d | %s %d | %s %d\n", a.name, a.score, b.name, b.score, c.name, c.score);
    return 0;
}
```

```text
▶ Ann 50 | Bob 50 | Ann 150
```

Зміна `b.name` не торкнулася `a.name`: масив скопійовано цілком. Але якщо поле — **вказівник**, копіюється лише адреса (поверхнева копія), і обидві структури вказують на ті самі дані:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct Doc {
    char *text;
};

int main(void) {
    struct Doc a = {malloc(8)};
    strcpy(a.text, "draft");
    struct Doc b = a;
    b.text[0] = 'D';
    printf("%s %s %d\n", a.text, b.text, a.text == b.text);
    free(a.text);
    return 0;
}
```

```text
▶ Draft Draft 1
```

Звільняти треба один раз — `free(b.text)` після `free(a.text)` було б подвійним звільненням. Для «глибокої» копії пишуть окрему функцію, що копіює дані за вказівником.

**Порівнювати** структури оператором `==` не можна. `memcmp` теж ненадійний — через байти вирівнювання (§5), що можуть містити сміття. Порівнюють поле за полем:

```c
struct Point {
    int x, y;
};

int same(struct Point a, struct Point b) {
    return a == b;
}
```

```text
✗ рядок 6: invalid operands to binary expression ('struct Point' and 'struct Point')
```

**Передача великих структур.** За значенням структура копіюється при кожному виклику. Для великих структур передають вказівник, `const`, якщо функція лише читає:

```c
void print_report(const struct Report *r);
void update_report(struct Report *r);
```

## 4. Вказівники на структури і `->`

`p->field` — скорочення для `(*p).field`:

```c
#include <stdio.h>

struct Counter {
    const char *name;
    int value;
};

void increment(struct Counter *c, int by) {
    c->value += by;
}

int main(void) {
    struct Counter hits = {"hits", 0};
    struct Counter *p = &hits;
    increment(p, 5);
    increment(&hits, 2);
    printf("%s %d %d\n", p->name, (*p).value, hits.value);
    struct Counter all[3] = {{"a", 1}, {"b", 2}, {"c", 3}};
    int total = 0;
    for (struct Counter *it = all; it != all + 3; it++) total += it->value;
    printf("%d %s\n", total, (all + 1)->name);
    return 0;
}
```

```text
▶ hits 7 7
▶ 6 b
```

Самопосилальні структури — основа списків і дерев. Структура не може містити саму себе (розмір був би нескінченним), але може містити **вказівник** на свій тип:

```c
#include <stdio.h>

struct Node {
    int value;
    struct Node *left;
    struct Node *right;
};

int sum(const struct Node *n) {
    return n ? n->value + sum(n->left) + sum(n->right) : 0;
}

int main(void) {
    struct Node l = {2, NULL, NULL};
    struct Node r = {3, NULL, NULL};
    struct Node root = {1, &l, &r};
    printf("%d %zu\n", sum(&root), sizeof root);
    return 0;
}
```

```text
▶ 6 24
```

## 5. Розмір, вирівнювання і «дірки» (padding)

Кожен тип має вимогу **вирівнювання**: `int` — адреса, кратна 4, `double` і вказівники — кратна 8. Щоб кожне поле структури було вирівняне, компілятор вставляє між полями невикористані байти (**padding**), а в кінець — «хвіст», щоб і в масиві структур кожен елемент був вирівняний. Тому `sizeof` структури часто більший за суму розмірів полів:

```c
#include <stdio.h>
#include <stddef.h>

struct Bad {
    char a;
    double b;
    char c;
};

struct Good {
    double b;
    char a;
    char c;
};

int main(void) {
    printf("%zu %zu\n", sizeof(struct Bad), sizeof(struct Good));
    printf("%zu %zu %zu\n", offsetof(struct Bad, a), offsetof(struct Bad, b), offsetof(struct Bad, c));
    printf("%zu %zu %zu\n", offsetof(struct Good, b), offsetof(struct Good, a), offsetof(struct Good, c));
    printf("%zu %zu\n", _Alignof(struct Bad), _Alignof(struct Good));
    return 0;
}
```

```text
▶ 24 16
▶ 0 8 16
▶ 0 8 9
▶ 8 8
```

```text
struct Bad  (24 байти):
 0   1 ───── 7  8 ─────────── 15  16  17 ──── 23
[a][ padding ][        b        ][c][  padding  ]

struct Good (16 байтів):
 0 ─────────── 7  8  9  10 ──── 15
[       b       ][a][c][ padding ]
```

Правила:

- поле розміщується за найближчим зсувом, кратним його вирівнюванню;
- вирівнювання структури — максимальне вирівнювання її полів;
- `sizeof` структури кратний її вирівнюванню;
- порядок полів у пам'яті — той самий, що в оголошенні (компілятор не переставляє), і перше поле має зсув 0.

Практичний висновок: впорядковуйте поля від більших до менших — менше втрат пам'яті. `offsetof(тип, поле)` з `<stddef.h>` дає зсув поля в байтах.

Упакувати структуру без дірок можна нестандартним `__attribute__((packed))` (GCC/clang) або `#pragma pack` — для форматів файлів і мережевих протоколів. Доступ до невирівняних полів повільніший, а на деяких архітектурах неможливий звичайними інструкціями.

## 6. `typedef`

`typedef` дає типу коротке ім'я:

```c
#include <stdio.h>

typedef struct {
    double re, im;
} Complex;

typedef struct Vec2 {
    float x, y;
} Vec2;

typedef struct ListNode ListNode;

struct ListNode {
    int value;
    ListNode *next;
};

typedef unsigned char byte;
typedef int (*BinaryOp)(int, int);

int add(int a, int b) { return a + b; }

int main(void) {
    Complex z = {1.0, -2.0};
    Vec2 v = {.x = 0.5f};
    ListNode second = {2, NULL};
    ListNode first = {1, &second};
    byte b = 255;
    BinaryOp op = add;
    printf("%.1f %.1f %.1f %d %d %d\n", z.re, z.im, v.x, first.next->value, b, op(2, 3));
    return 0;
}
```

```text
▶ 1.0 -2.0 0.5 2 255 5
```

- `typedef struct { … } Complex;` — анонімна структура з ім'ям типу `Complex`.
- `typedef struct Vec2 { … } Vec2;` — тег і typedef можуть збігатися (простори імен тегів і звичайних імен різні).
- Для самопосилальної структури оголошують `typedef` наперед, а всередині використовують або `struct ListNode *`, або вже оголошене ім'я.
- `typedef` для вказівника на функцію робить сигнатуру читабельною.

Про стиль: ядро Linux свідомо не використовує `typedef` для структур (`struct task_struct`), щоб було видно, що це структура. Багато інших проєктів (SQLite, CPython) — використовують. Головне — послідовність. Ховати вказівник за `typedef` (`typedef struct Node *NodePtr;`) зазвичай не радять — стає незрозуміло, що це вказівник.

## 7. Гнучкий масив у кінці структури

Останнє поле структури може бути масивом без розміру — **flexible array member** (C99). Структура тоді має змінну довжину: пам'ять виділяють з запасом під потрібну кількість елементів:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    size_t len;
    char data[];
} Buffer;

Buffer *buffer_new(const char *s) {
    size_t n = strlen(s);
    Buffer *b = malloc(sizeof *b + n + 1);
    if (!b) return NULL;
    b->len = n;
    memcpy(b->data, s, n + 1);
    return b;
}

int main(void) {
    Buffer *b = buffer_new("flexible");
    printf("%zu %s %zu\n", b->len, b->data, sizeof(Buffer));
    free(b);
    return 0;
}
```

```text
▶ 8 flexible 8
```

`sizeof(Buffer)` не враховує гнучкий масив. Перевага над окремим `char *data`: одне виділення, одне звільнення, дані поряд із заголовком (краще для кешу). Такі структури не можна копіювати присвоєнням (скопіюється лише заголовок) і не можна класти в масив.

## 8. Бітові поля

Поля можуть займати задану кількість **бітів**:

```c
#include <stdio.h>

struct Flags {
    unsigned int visible : 1;
    unsigned int bold : 1;
    unsigned int color : 4;
    unsigned int size : 10;
};

int main(void) {
    struct Flags f = {.visible = 1, .color = 9, .size = 700};
    f.bold = 1;
    f.color = 17;
    printf("%u %u %u %u %zu\n", f.visible, f.bold, f.color, f.size, sizeof f);
    return 0;
}
```

```text
⚠ рядок 13: implicit truncation from 'int' to bit-field changes value from 17 to 1 [-Wbitfield-constant-conversion]
▶ 1 1 1 700 4
```

- `color` має 4 біти (0–15); 17 записалось як 17 mod 16 = 1, і компілятор про це попередив.
- Усі поля вмістилися в один `unsigned int` (4 байти).
- Порядок бітів у пам'яті, вирівнювання і знаковість `int`-бітових полів — implementation-defined, тому для двійкових форматів (мережа, файли) надійніше маски і зсуви.
- Не можна взяти адресу бітового поля (`&f.bold` — помилка).

## 9. Об'єднання (`union`)

Усі поля `union` починаються з **однієї адреси** і перекривають одне одного. Розмір — розмір найбільшого поля (з вирівнюванням). У кожен момент має сенс лише поле, записане останнім:

```c
#include <stdio.h>
#include <stdint.h>

union Value {
    int32_t i;
    float f;
    unsigned char bytes[4];
};

int main(void) {
    union Value v;
    v.f = 1.0f;
    printf("%zu %#x\n", sizeof v, (unsigned)v.i);
    printf("%02x %02x %02x %02x\n", v.bytes[0], v.bytes[1], v.bytes[2], v.bytes[3]);
    v.i = 42;
    printf("%d\n", v.i);
    return 0;
}
```

```text
▶ 4 0x3f800000
▶ 00 00 80 3f
▶ 42
```

Читання іншого поля, ніж записане (type punning), у C дозволене і переінтерпретує байти (на відміну від C++, де це UB). Так видно біти `float`: `1.0f` = `0x3f800000`.

### 9.1. Тегове об'єднання

Головне застосування — **тегове об'єднання** (tagged union, «варіант»): `enum` каже, яке поле зараз дійсне. Так у C моделюють значення різних видів: токени лексера, вузли AST, значення в інтерпретаторі, JSON.

```c
#include <stdio.h>

typedef enum { SHAPE_CIRCLE, SHAPE_RECT, SHAPE_TRIANGLE } ShapeKind;

typedef struct {
    ShapeKind kind;
    union {
        struct { double r; } circle;
        struct { double w, h; } rect;
        struct { double base, height; } tri;
    };
} Shape;

double area(const Shape *s) {
    switch (s->kind) {
    case SHAPE_CIRCLE:
        return 3.14159 * s->circle.r * s->circle.r;
    case SHAPE_RECT:
        return s->rect.w * s->rect.h;
    case SHAPE_TRIANGLE:
        return 0.5 * s->tri.base * s->tri.height;
    }
    return 0;
}

int main(void) {
    Shape shapes[] = {
        {SHAPE_CIRCLE, .circle = {1.0}},
        {SHAPE_RECT, .rect = {2, 3}},
        {SHAPE_TRIANGLE, .tri = {4, 5}},
    };
    for (int i = 0; i < 3; i++) printf("%.2f ", area(&shapes[i]));
    printf("| %zu\n", sizeof(Shape));
    return 0;
}
```

```text
▶ 3.14 6.00 10.00 | 24
```

Об'єднання без імені всередині структури — **анонімне** (C11): поля доступні напряму, `s->circle`, без проміжного імені. `switch` по `enum` без `default` дає попередження, якщо якийсь вид забули обробити.

## 10. Перелічення (`enum`)

```c
#include <stdio.h>

enum Weekday { MON, TUE, WED, THU, FRI, SAT, SUN };

enum HttpStatus {
    HTTP_OK = 200,
    HTTP_CREATED,
    HTTP_NOT_FOUND = 404,
    HTTP_TEAPOT = 418,
};

enum Perm { PERM_READ = 1 << 0, PERM_WRITE = 1 << 1, PERM_EXEC = 1 << 2 };

int main(void) {
    enum Weekday d = FRI;
    printf("%d %d %d\n", MON, d, SUN - MON + 1);
    printf("%d %d\n", HTTP_CREATED, HTTP_TEAPOT);
    int p = PERM_READ | PERM_EXEC;
    printf("%d %d %d\n", p, (p & PERM_WRITE) != 0, (p & PERM_EXEC) != 0);
    d = 42;
    printf("%d %zu\n", d, sizeof d);
    return 0;
}
```

```text
▶ 0 4 7
▶ 201 418
▶ 5 0 1
▶ 42 4
```

- Значення за замовчуванням: 0, 1, 2…; кожне наступне — попереднє + 1; можна задати явно.
- Константи `enum` мають тип `int` і живуть у загальному просторі імен (тому їм дають префікси: `HTTP_`, `PERM_`).
- Змінна типу `enum` — по суті ціле; C не забороняє записати в неї будь-яке число (`d = 42`). Це не «сильний» тип, як в інших мовах.
- Прапорці-степені двійки комбінують через `|`.
- Для масиву назв:

```c
#include <stdio.h>

typedef enum { RED, GREEN, BLUE, COLOR_COUNT } Color;

static const char *const COLOR_NAMES[COLOR_COUNT] = {
    [RED] = "red",
    [GREEN] = "green",
    [BLUE] = "blue",
};

int main(void) {
    for (int c = 0; c < COLOR_COUNT; c++) printf("%s ", COLOR_NAMES[c]);
    printf("\n");
    return 0;
}
```

```text
▶ red green blue 
```

Останній елемент `COLOR_COUNT` автоматично дорівнює кількості кольорів — зручно для розмірів масивів і циклів. Designated initializers `[RED] = …` захищають від розсинхронізації порядку.

C23 дозволяє задати базовий тип: `enum Small : unsigned char { … };`.

## 11. Непрозорі типи (opaque types)

Структуру можна **оголосити** без визначення — `struct Stack;` — це **неповний тип**. З ним можна працювати лише через вказівники: розмір і поля невідомі. Цим користуються для інкапсуляції: заголовок показує лише вказівник і функції, а визначення структури — у `.c`-файлі. Користувач модуля фізично не може звернутися до полів:

Файл `stack.h`:

```c
#ifndef STACK_H
#define STACK_H

typedef struct Stack Stack;

Stack *stack_new(void);
void stack_free(Stack *s);
int stack_push(Stack *s, int v);
int stack_pop(Stack *s, int *out);
int stack_size(const Stack *s);

#endif
```

Файл `stack.c`:

```c
#include <stdlib.h>
#include "stack.h"

struct Stack {
    int *data;
    int size;
    int cap;
};

Stack *stack_new(void) {
    return calloc(1, sizeof(Stack));
}

void stack_free(Stack *s) {
    if (s) free(s->data);
    free(s);
}

int stack_push(Stack *s, int v) {
    if (s->size == s->cap) {
        int nc = s->cap ? s->cap * 2 : 4;
        int *t = realloc(s->data, nc * sizeof *t);
        if (!t) return -1;
        s->data = t;
        s->cap = nc;
    }
    s->data[s->size++] = v;
    return 0;
}

int stack_pop(Stack *s, int *out) {
    if (s->size == 0) return -1;
    *out = s->data[--s->size];
    return 0;
}

int stack_size(const Stack *s) {
    return s->size;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "stack.h"

int main(void) {
    Stack *s = stack_new();
    for (int i = 1; i <= 5; i++) stack_push(s, i * i);
    int v;
    stack_pop(s, &v);
    printf("%d %d\n", v, stack_size(s));
    stack_free(s);
    return 0;
}
```

```sh
clang -Wall -Wextra stack.c main.c -o app
./app
```

```text
$ clang -Wall -Wextra stack.c main.c -o app
$ ./app
25 4
```

Якщо `main.c` спробує звернутися до поля, компілятор не дасть:

Файл `bad.c`:

```c
#include "stack.h"

int peek_size(Stack *s) {
    return s->size;
}
```

```sh
clang -c bad.c
```

```text
bad.c:4:13: error: incomplete definition of type 'Stack' (aka 'struct Stack')
./stack.h:4:16: note: forward declaration of 'struct Stack'
↩ код виходу: 1
```

Так влаштований `FILE` у стандартній бібліотеці. Детальніше про модулі — в [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md).

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Бланк з полями** | структура — бланк, де кожне поле стоїть на фіксованому місці; `offsetof` — номер клітинки |
| **Байти зі зсувами** | `s.f` = «прочитати `sizeof(f)` байтів за адресою `&s + offsetof(f)`»; `p->f` — те саме від адреси в `p` |
| **Значення, а не посилання** | структура — значення: присвоєння і передача копіюють усе; поділ даних — лише через вказівники |
| **Сума і добуток типів** | `struct` — «і» (усі поля одночасно), `union` — «або» (одне з полів), `enum` — мітка, яке саме «або» |

**Ключовий приклад:** масив структур і зміна елемента через копію та через вказівник.

```c
#include <stdio.h>

typedef struct {
    char name[8];
    int qty;
} Item;

int main(void) {
    Item stock[3] = {{"nut", 10}, {"bolt", 5}, {"gear", 2}};
    Item copy = stock[1];
    copy.qty = 0;
    Item *ref = &stock[2];
    ref->qty = 99;
    for (int i = 0; i < 3; i++) printf("%s=%d ", stock[i].name, stock[i].qty);
    printf("| %zu %zu\n", sizeof(Item), (size_t)((char *)&stock[1] - (char *)&stock[0]));
    return 0;
}
```

```text
▶ nut=10 bolt=5 gear=99 | 12 12
```

1. **Бланк.** `Item` — бланк: 8 клітинок під ім'я, потім 4 під кількість. Масив — стос бланків.
2. **Байти зі зсувами.** `stock[i].qty` — адреса `stock + i·12 + 8`. Сусідні елементи відстоять на `sizeof(Item)` = 12 байтів (8 + 4, без дірок, бо вирівнювання 4).
3. **Значення.** `copy = stock[1]` скопіював бланк; зміна копії не торкнулась масиву — `bolt` лишився 5.
4. **Посилання через вказівник.** `ref` вказує на сам елемент масиву, тому `ref->qty = 99` змінив `gear`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Забута `;` після `}` | дивні помилки в наступному рядку | `struct S { … };` |
| `p.field` для вказівника / `s->field` для значення | помилка компіляції | `.` — для значення, `->` — для вказівника |
| `*p.field` | `*(p.field)` | `(*p).field` або `p->field` |
| `a == b` для структур | помилка компіляції | порівнювати поля |
| `memcmp` для структур з padding | хибні розбіжності | поле за полем або `= {0}` + однакове заповнення |
| Копіювання структури з вказівником як «глибоке» | спільні дані, подвійне `free` | функція глибокого копіювання |
| Передача великої структури за значенням | зайве копіювання | `const T *` |
| Поля в довільному порядку | зайві дірки | від більших до менших |
| Розраховувати на розташування бітових полів | непереносно | маски і зсуви |
| Читати поле `union`, не знаючи, що записано | сміття | тегове об'єднання з `enum` |
| `enum` як «безпечний тип» | приймає будь-яке ціле | перевіряти діапазон, `-Wswitch` |
| Визначення структури в заголовку, коли поля мають бути приховані | користувачі залежать від полів | непрозорий тип |

## Шпаргалка

```c
struct Point { int x, y; };
typedef struct { double re, im; } Complex;
struct Point p = {.x = 1, .y = 2};
struct Point q = p;
p = (struct Point){3, 4};
struct Point *pp = &p;
pp->x = 5;
offsetof(struct Point, y);
typedef struct { size_t len; char data[]; } Buf;
Buf *b = malloc(sizeof *b + n);
struct Flags { unsigned on : 1; unsigned mode : 3; };
union U { int i; float f; };
typedef enum { A, B, C, COUNT } Kind;
typedef struct Handle Handle;
```

- `.` для значення, `->` для вказівника; `p->f` = `(*p).f`.
- Структури копіюються присвоєнням і передачею; масиви всередині — теж; вказівники — лише адреси.
- `sizeof` ≥ суми полів через вирівнювання; порядок полів від більших до менших.
- `union` — поля на одній адресі; разом з `enum` — тегове об'єднання.
- `enum` — іменовані `int`-константи, без перевірки діапазону.
- Неповний тип `struct X;` + функції — інкапсуляція.

---

## Задачі для закріплення

### Рівень 1. Оголошення та ініціалізація

**1.** Що виведе програма?

```c
#include <stdio.h>

struct S {
    int a;
    double b;
    char c;
};

int main(void) {
    struct S s = {7};
    struct S t = {.c = 'z', .a = 1};
    printf("%d %.1f %d | %d %.1f %c\n", s.a, s.b, s.c, t.a, t.b, t.c);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

struct Inner {
    int v[3];
};

struct Outer {
    int id;
    struct Inner in;
};

int main(void) {
    struct Outer o = {1, {{4, 5, 6}}};
    struct Outer p = {.in.v[1] = 9, .id = 2};
    printf("%d %d %d | %d %d %d\n", o.id, o.in.v[0], o.in.v[2], p.id, p.in.v[0], p.in.v[1]);
    return 0;
}
```

**3.** Що скаже компілятор?

```c
struct P {
    int x, y;
};

int main(void) {
    struct P p;
    p = {1, 2};
    return p.x;
}
```

**4.** Що скаже компілятор?

```c
struct A {
    int x;
}

int main(void) {
    return 0;
}
```

**5.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    int w, h;
} Size;

Size scale(Size s, int k) {
    return (Size){s.w * k, s.h * k};
}

int main(void) {
    Size a = scale((Size){2, 3}, 4);
    printf("%d %d\n", a.w, a.h);
    return 0;
}
```

**6.** Що скаже компілятор?

```c
struct Node {
    int value;
    struct Node next;
};
```

### Рівень 2. Копіювання і `->`

**7.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    int arr[3];
} Wrap;

void zero(Wrap w) {
    w.arr[0] = 0;
}

void zero_ptr(Wrap *w) {
    w->arr[0] = 0;
}

int main(void) {
    Wrap a = {{1, 2, 3}};
    Wrap b = a;
    b.arr[1] = 20;
    zero(a);
    printf("%d %d ", a.arr[0], a.arr[1]);
    zero_ptr(&a);
    printf("%d %d\n", a.arr[0], b.arr[1]);
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    const char *name;
    int *count;
} Ref;

int main(void) {
    int n = 1;
    Ref a = {"a", &n};
    Ref b = a;
    b.name = "b";
    *b.count = 10;
    printf("%s %s %d %d\n", a.name, b.name, *a.count, n);
    return 0;
}
```

**9.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    int x, y;
} P;

int main(void) {
    P pts[3] = {{1, 2}, {3, 4}, {5, 6}};
    P *p = pts;
    p++;
    p->x = 30;
    (p + 1)->y *= 10;
    printf("%d %d %d %d\n", pts[1].x, pts[2].y, p[-1].y, (*p).y);
    return 0;
}
```

**10.** Що скаже компілятор?

```c
typedef struct {
    int v;
} T;

int get(T *t) {
    return t.v;
}
```

**11.** Що скаже компілятор?

```c
typedef struct {
    int a, b;
} Pair;

int eq(Pair x, Pair y) {
    return x == y;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>

typedef struct Node {
    int v;
    struct Node *next;
} Node;

int main(void) {
    Node c = {3, NULL}, b = {2, &c}, a = {1, &b};
    int s = 0;
    for (Node *n = &a; n; n = n->next) s = s * 10 + n->v;
    printf("%d %d\n", s, a.next->next->v);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    int hp;
} Unit;

void heal_all(Unit *units, int n, int amount) {
    for (int i = 0; i < n; i++) units[i].hp += amount;
}

int main(void) {
    Unit army[3] = {{10}, {0}, {5}};
    heal_all(army + 1, 2, 7);
    printf("%d %d %d\n", army[0].hp, army[1].hp, army[2].hp);
    return 0;
}
```

### Рівень 3. Розмір і вирівнювання

**14.** Що виведе програма?

```c
#include <stdio.h>

struct A { char c; int i; };
struct B { char c1; char c2; int i; };
struct C { char c; double d; int i; };
struct D { double d; int i; char c; };

int main(void) {
    printf("%zu %zu %zu %zu\n", sizeof(struct A), sizeof(struct B), sizeof(struct C), sizeof(struct D));
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>
#include <stddef.h>

struct Rec {
    char tag;
    short code;
    int value;
    char flag;
};

int main(void) {
    printf("%zu %zu %zu %zu %zu\n", offsetof(struct Rec, tag), offsetof(struct Rec, code), offsetof(struct Rec, value), offsetof(struct Rec, flag), sizeof(struct Rec));
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>

struct Small {
    char a, b, c;
};

struct WithPtr {
    char c;
    void *p;
};

int main(void) {
    struct Small arr[4];
    printf("%zu %zu %zu\n", sizeof(struct Small), sizeof arr, sizeof(struct WithPtr));
    return 0;
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>

struct __attribute__((packed)) Header {
    char kind;
    int length;
    short flags;
};

struct Normal {
    char kind;
    int length;
    short flags;
};

int main(void) {
    printf("%zu %zu\n", sizeof(struct Header), sizeof(struct Normal));
    return 0;
}
```

**18.** Розташуйте поля `char a; double b; short c; int d; char e;` так, щоб структура була найменшою. Який буде `sizeof`?

**19.** Чому `memcmp` ненадійний для порівняння структур?

### Рівень 4. `typedef`, гнучкі масиви, бітові поля

**20.** Що виведе програма?

```c
#include <stdio.h>

typedef int Matrix2[2][2];
typedef const char *String;
typedef struct { String name; Matrix2 m; } Named;

int main(void) {
    Named n = {"id", {{1, 0}, {0, 1}}};
    String s = n.name;
    printf("%s %d %zu %zu\n", s, n.m[1][1], sizeof(Matrix2), sizeof(Named));
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct {
    int count;
    int items[];
} Bag;

int main(void) {
    int n = 4;
    Bag *b = malloc(sizeof *b + n * sizeof b->items[0]);
    b->count = n;
    for (int i = 0; i < n; i++) b->items[i] = (i + 1) * 3;
    int s = 0;
    for (int i = 0; i < b->count; i++) s += b->items[i];
    printf("%d %zu\n", s, sizeof(Bag));
    free(b);
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>

struct Date {
    unsigned day : 5;
    unsigned month : 4;
    unsigned year : 12;
};

int main(void) {
    struct Date d = {31, 12, 2024};
    d.month++;
    d.day += 2;
    printf("%u %u %u %zu\n", d.day, d.month, d.year, sizeof d);
    return 0;
}
```

**23.** Що скаже компілятор?

```c
struct F {
    unsigned on : 1;
};

int main(void) {
    struct F f = {1};
    unsigned *p = &f.on;
    return (int)*p;
}
```

**24.** Що скаже компілятор?

```c
struct Mode {
    unsigned level : 2;
};

int main(void) {
    struct Mode m = {5};
    return m.level;
}
```

### Рівень 5. Об'єднання

**25.** Що виведе програма?

```c
#include <stdio.h>

union U {
    char c;
    int i;
    double d;
};

int main(void) {
    union U u;
    u.i = 0x41424344;
    printf("%zu %c\n", sizeof u, u.c);
    return 0;
}
```

**26.** Що виведе програма?

```c
#include <stdio.h>
#include <stdint.h>

union Bits {
    float f;
    uint32_t u;
};

int main(void) {
    union Bits b = {.f = -2.0f};
    printf("%#x %u %u\n", b.u, b.u >> 31, (b.u >> 23) & 0xFF);
    return 0;
}
```

**27.** Що виведе програма?

```c
#include <stdio.h>

typedef enum { T_INT, T_STR } Tag;

typedef struct {
    Tag tag;
    union {
        int i;
        const char *s;
    } as;
} Val;

void show(Val v) {
    if (v.tag == T_INT) printf("int:%d ", v.as.i);
    else printf("str:%s ", v.as.s);
}

int main(void) {
    Val vs[] = {{T_INT, {.i = 5}}, {T_STR, {.s = "hi"}}, {T_INT, {.i = -1}}};
    for (int i = 0; i < 3; i++) show(vs[i]);
    printf("%zu\n", sizeof(Val));
    return 0;
}
```

**28.** Що виведе програма?

```c
#include <stdio.h>

union Reg {
    unsigned int word;
    struct {
        unsigned char b0, b1, b2, b3;
    };
};

int main(void) {
    union Reg r = {.word = 0x11223344};
    r.b3 = 0xFF;
    printf("%#x %x\n", r.word, r.b0);
    return 0;
}
```

### Рівень 6. Перелічення

**29.** Що виведе програма?

```c
#include <stdio.h>

enum Level { LOW = 1, MID, HIGH = 10, MAX };

int main(void) {
    printf("%d %d %d %d\n", LOW, MID, HIGH, MAX);
    return 0;
}
```

**30.** Що виведе програма?

```c
#include <stdio.h>

enum Opt { OPT_A = 1, OPT_B = 2, OPT_C = 4, OPT_D = 8 };

int main(void) {
    int set = OPT_A | OPT_C | OPT_D;
    set &= ~OPT_C;
    printf("%d %d %d\n", set, (set & OPT_C) != 0, (set & OPT_D) != 0);
    return 0;
}
```

**31.** Що виведе програма?

```c
#include <stdio.h>

typedef enum { NORTH, EAST, SOUTH, WEST, DIR_COUNT } Dir;

static const char *const NAMES[DIR_COUNT] = {[WEST] = "W", [NORTH] = "N", [EAST] = "E", [SOUTH] = "S"};

Dir turn_right(Dir d) {
    return (Dir)((d + 1) % DIR_COUNT);
}

int main(void) {
    Dir d = WEST;
    for (int i = 0; i < 3; i++) {
        d = turn_right(d);
        printf("%s", NAMES[d]);
    }
    printf(" %d\n", DIR_COUNT);
    return 0;
}
```

**32.** Що скаже компілятор?

```c
typedef enum { OK, WARN, FAIL } Status;

const char *str(Status s) {
    switch (s) {
    case OK: return "ok";
    case FAIL: return "fail";
    }
    return "?";
}
```

**33.** Що виведе програма?

```c
#include <stdio.h>

enum Color { RED, GREEN, BLUE };

int main(void) {
    enum Color c = 7;
    printf("%d %d %zu\n", c, c == BLUE, sizeof(enum Color));
    return 0;
}
```

### Рівень 7. Непрозорі типи і модулі

**34.** Що станеться при компіляції `user.c`?

Файл `counter.h`:

```c
typedef struct Counter Counter;
Counter *counter_new(void);
void counter_inc(Counter *c);
```

Файл `user.c`:

```c
#include "counter.h"

int size_of(void) {
    return (int)sizeof(Counter);
}
```

```sh
clang -c user.c
```

**35.** Що виведе програма?

Файл `point.h`:

```c
typedef struct Point Point;
Point *point_new(int x, int y);
void point_move(Point *p, int dx, int dy);
int point_x(const Point *p);
void point_free(Point *p);
```

Файл `point.c`:

```c
#include <stdlib.h>
#include "point.h"

struct Point {
    int x, y;
};

Point *point_new(int x, int y) {
    Point *p = malloc(sizeof *p);
    if (p) *p = (Point){x, y};
    return p;
}

void point_move(Point *p, int dx, int dy) {
    p->x += dx;
    p->y += dy;
}

int point_x(const Point *p) {
    return p->x;
}

void point_free(Point *p) {
    free(p);
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "point.h"

int main(void) {
    Point *p = point_new(1, 2);
    point_move(p, 10, 0);
    printf("%d\n", point_x(p));
    point_free(p);
    return 0;
}
```

```sh
clang point.c main.c -o app && ./app
```

**36.** Навіщо робити тип непрозорим, якщо можна просто «домовитися» не чіпати поля?

**37.** Чим відрізняються тег структури і ім'я `typedef`? Чому можна написати `typedef struct Node Node;`?

### Рівень 8. Розуміння

**38.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

typedef struct {
    char name[12];
    int age;
} Person;

int by_age(const Person *a, const Person *b) {
    return (a->age > b->age) - (a->age < b->age);
}

int main(void) {
    Person ps[3] = {{"Ola", 31}, {"Ivan", 25}, {"Taras", 40}};
    for (int i = 0; i < 2; i++)
        for (int j = 0; j < 2 - i; j++)
            if (by_age(&ps[j], &ps[j + 1]) > 0) {
                Person t = ps[j];
                ps[j] = ps[j + 1];
                ps[j + 1] = t;
            }
    for (int i = 0; i < 3; i++) printf("%s ", ps[i].name);
    printf("\n");
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>
#include <stddef.h>

typedef struct {
    int id;
    double score;
    char grade;
} Rec;

int main(void) {
    Rec r = {7, 91.5, 'A'};
    char *base = (char *)&r;
    double *sp = (double *)(base + offsetof(Rec, score));
    *sp += 0.5;
    printf("%.1f %zu\n", r.score, offsetof(Rec, grade));
    return 0;
}
```

**40.** Яку структуру даних ви б обрали для значення JSON (null, bool, число, рядок, масив, об'єкт) і чому?

**41.** Чому структура з гнучким масивом краща за структуру з полем `char *data` для рядків змінної довжини, і які в неї обмеження?

**42.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    int x, y;
} V;

V add(V a, V b) { return (V){a.x + b.x, a.y + b.y}; }
V scale(V a, int k) { return (V){a.x * k, a.y * k}; }

int main(void) {
    V p = {1, 2};
    V q = add(scale(p, 3), (V){.y = 10});
    printf("%d %d\n", q.x, q.y);
    return 0;
}
```

### Рівень 9. Напишіть самі

**43.** Напишіть тип `Rational` (`long num, den`) і функцію `Rational rat_add(Rational a, Rational b)`, що повертає суму в нескоротному вигляді зі знаменником > 0.

**44.** Напишіть функцію `int find_by_name(const Person *ps, int n, const char *name)` для `typedef struct { char name[16]; int age; } Person;`, що повертає індекс або −1.

**45.** Напишіть тегове об'єднання `Expr` для арифметичного виразу: число (`double`) або бінарна операція (`char op` з `+ - * /` і два вказівники на `Expr`), і функцію `double eval(const Expr *e)`.

**46.** Напишіть функцію `void pack_date(unsigned day, unsigned month, unsigned year, unsigned *out)` і `void unpack_date(unsigned packed, unsigned *d, unsigned *m, unsigned *y)` без бітових полів: день — біти 0–4, місяць — 5–8, рік — 9–20.

**47.** Напишіть «рядок з довжиною» з гнучким масивом: `typedef struct { size_t len; char data[]; } Str;`, функції `Str *str_new(const char *s)` і `Str *str_append(Str *s, const char *tail)` (повертає новий вказівник після `realloc`; при помилці — `NULL`, старий об'єкт цілий).

**48.** Чому після `}` в оголошенні структури потрібна крапка з комою?

**49.** Чим `struct` відрізняється від `union` з погляду пам'яті?

**50.** Що виведе програма?

```c
#include <stdio.h>

typedef struct {
    char c;
    int i;
} A;

int main(void) {
    A arr[3];
    printf("%zu %td\n", sizeof arr, (char *)&arr[2] - (char *)&arr[0]);
    return 0;
}
```

### Відповіді

1. Попередження в рядку 10: `missing field 'b' initializer [-Wmissing-field-initializers]`; вивід `7 0.0 0 | 1 0.0 z`
2. `1 4 6 | 2 0 9`
3. Помилка компіляції в рядку 7: `expected expression`
4. Помилка компіляції в рядку 3: `expected ';' after struct`
5. `8 12`
6. Помилка компіляції в рядку 3: `field has incomplete type 'struct Node'`
7. `1 2 0 20`
8. `a b 10 10`. Копіювання структури скопіювало вказівник `count`, тож обидві копії ділять одне `int`.
9. `30 60 2 4`
10. Помилка компіляції в рядку 6: `member reference type 'T *' is a pointer; did you mean to use '->'?`
11. Помилка компіляції в рядку 6: `invalid operands to binary expression ('Pair' and 'Pair')`
12. `123 3`
13. `10 7 12`
14. `8 8 24 16`
15. `0 2 4 8 12`
16. `3 12 16`
17. `7 12`
18. Від більших до менших: `double b; int d; short c; char a; char e;` — зсуви 0, 8, 12, 14, 15, разом 16 байтів (вирівнювання 8). У вихідному порядку було б 32: `a` 0, `b` 8, `c` 16, `d` 20, `e` 24, хвіст до 32.
19. Між полями і в кінці структури є байти вирівнювання (padding), значення яких не визначене: вони можуть містити сміття, навіть коли всі поля однакові. `memcmp` порівнює і ці байти, тож дві логічно рівні структури можуть виявитися «різними». Крім того, поля-вказівники порівнюються як адреси, а дробові — побітово (0.0 і −0.0 різні, NaN дорівнює NaN).
20. `id 1 16 24`
21. `30 4`
22. `1 13 2024 4`. 5 бітів вміщують 0–31, тож 33 стало 1; 4 біти — 0–15, тож 13 вміщується. Усі 21 біт лежать в одному `unsigned`.
23. Помилка компіляції в рядку 7: `address of bit-field requested`
24. Попередження в рядку 6: `implicit truncation from 'int' to bit-field changes value from 5 to 1 [-Wbitfield-constant-conversion]`
25. `8 D`. Поля починаються з однієї адреси; на little-endian перший байт `int` — молодший, `0x44` = `'D'`.
26. `0xc0000000 1 128`. −2.0 = −1.0 · 2¹: знаковий біт 1, експонента 127 + 1 = 128, мантиса 0.
27. `int:5 str:hi int:-1 16`
28. `0xff223344 44`
29. `1 2 10 11`
30. `9 0 1`
31. `NES 4`
32. Попередження в рядку 4: `enumeration value 'WARN' not handled in switch [-Wswitch]`
33. `7 0 4`. C дозволяє записати в `enum` будь-яке ціле: перелічення не є окремим строгим типом, а `sizeof` такий самий, як у `int`.
34. Вивід команд:

   ```text
   user.c:4:17: error: invalid application of 'sizeof' to an incomplete type 'Counter' (aka 'struct Counter')
   ./counter.h:1:16: note: forward declaration of 'struct Counter'
   ↩ код виходу: 1
   ```

35. `11`
36. Непрозорий тип забезпечує інкапсуляцію компілятором: користувач не може звернутися до полів, створити об'єкт на стеку чи залежати від розміру. Тому автор модуля може змінювати поля, їхній порядок і розмір, не ламаючи і навіть не перекомпільовуючи код користувачів (важливо для бібліотек і ABI), і гарантувати інваріанти (наприклад, що `size <= cap`). Ціна — виділення на купі і виклик функції для кожного доступу.
37. Теги (`struct Node`, `union U`, `enum E`) живуть в окремому просторі імен; звичайні ідентифікатори (змінні, функції, імена `typedef`) — в іншому. Тому тег `Node` і ім'я типу `Node` не конфліктують: `struct Node` — завжди тег, просте `Node` — `typedef`. Без `typedef` скрізь треба писати `struct Node`.
38. `Ivan Ola Taras `. Обмін цілих структур присвоєнням копіює і масиви імен — окремий `strcpy` не потрібен.
39. `92.0 16`. `offsetof` дає зсув поля; доступ через адресу початку і зсув — те саме, що робить компілятор для `r.score`.
40. Тегове об'єднання: `enum JsonKind { J_NULL, J_BOOL, J_NUM, J_STR, J_ARR, J_OBJ } kind;` плюс `union { int b; double num; char *str; struct { struct Json **items; size_t len; } arr; struct { char **keys; struct Json **values; size_t len; } obj; } as;`. Одне значення має рівно один вид, тому `union` економить пам'ять, а тег каже, яке поле дійсне; масиви й об'єкти рекурсивно посилаються на `struct Json *`.
41. Одне виділення і одне звільнення замість двох, менше накладних витрат аллокатора, дані лежать одразу за заголовком (краще для кешу), неможливо забути звільнити `data` окремо. Обмеження: розмір фіксується при виділенні (зміна — `realloc` усього об'єкта), структуру не можна копіювати присвоєнням (скопіюється лише заголовок), не можна класти в масив чи вкладати в іншу структуру не останнім полем, `sizeof` не враховує масив.
42. `3 16`
43. Один з розв'язків:

   ```c
   typedef struct {
       long num, den;
   } Rational;
   
   static long gcd(long a, long b) {
       if (a < 0) a = -a;
       if (b < 0) b = -b;
       while (b) {
           long t = a % b;
           a = b;
           b = t;
       }
       return a;
   }
   
   Rational rat_add(Rational a, Rational b) {
       Rational r = {a.num * b.den + b.num * a.den, a.den * b.den};
       if (r.den < 0) {
           r.num = -r.num;
           r.den = -r.den;
       }
       long g = gcd(r.num, r.den);
       if (g > 1) {
           r.num /= g;
           r.den /= g;
       }
       return r;
   }
   ```

44. Один з розв'язків:

   ```c
   #include <string.h>
   
   typedef struct {
       char name[16];
       int age;
   } Person;
   
   int find_by_name(const Person *ps, int n, const char *name) {
       for (int i = 0; i < n; i++) {
           if (strcmp(ps[i].name, name) == 0) return i;
       }
       return -1;
   }
   ```

45. Один з розв'язків:

   ```c
   typedef enum { E_NUM, E_BIN } ExprKind;
   
   typedef struct Expr {
       ExprKind kind;
       union {
           double num;
           struct {
               char op;
               const struct Expr *lhs, *rhs;
           } bin;
       };
   } Expr;
   
   double eval(const Expr *e) {
       if (e->kind == E_NUM) return e->num;
       double a = eval(e->bin.lhs), b = eval(e->bin.rhs);
       switch (e->bin.op) {
       case '+': return a + b;
       case '-': return a - b;
       case '*': return a * b;
       case '/': return a / b;
       }
       return 0;
   }
   ```

46. Один з розв'язків:

   ```c
   void pack_date(unsigned day, unsigned month, unsigned year, unsigned *out) {
       *out = (day & 0x1Fu) | ((month & 0xFu) << 5) | ((year & 0xFFFu) << 9);
   }
   
   void unpack_date(unsigned packed, unsigned *d, unsigned *m, unsigned *y) {
       *d = packed & 0x1Fu;
       *m = (packed >> 5) & 0xFu;
       *y = (packed >> 9) & 0xFFFu;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <stdlib.h>
   #include <string.h>
   
   typedef struct {
       size_t len;
       char data[];
   } Str;
   
   Str *str_new(const char *s) {
       size_t n = strlen(s);
       Str *r = malloc(sizeof *r + n + 1);
       if (!r) return NULL;
       r->len = n;
       memcpy(r->data, s, n + 1);
       return r;
   }
   
   Str *str_append(Str *s, const char *tail) {
       size_t t = strlen(tail);
       Str *r = realloc(s, sizeof *r + s->len + t + 1);
       if (!r) return NULL;
       memcpy(r->data + r->len, tail, t + 1);
       r->len += t;
       return r;
   }
   ```

48. Оголошення `struct S { … }` — це специфікатор типу, після якого можуть іти декларатори змінних: `struct S { int x; } a, b;`. Тому оголошення закінчується `;`, як будь-яке інше. Без неї компілятор вважає наступний рядок продовженням оголошення.
49. У `struct` кожне поле має власне місце, поля йдуть одне за одним, розмір — сума полів плюс вирівнювання. У `union` усі поля починаються з однієї адреси і перекриваються, розмір — розмір найбільшого поля (з вирівнюванням); дійсне лише останнє записане поле.
50. `24 16`
