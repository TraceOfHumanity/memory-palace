# C: власні алокатори

`malloc` підходить усім і нікому. Він не знає, що ваші тисяча об'єктів житимуть разом і помруть разом. Скажете йому це — і тисяча `free` перетвориться на одну дію, витоки стануть неможливими, а дані ляжуть поспіль. Тут ви напишете арену, пул і свій маленький `malloc`.

Пов'язані нотатки: [10-dynamic-memory.md](10-dynamic-memory.md), [03-data-types.md](03-data-types.md), [22-generic-data-structures.md](22-generic-data-structures.md), [25-performance.md](25-performance.md), [[04 Пам'ять процесу і алокатори]].

---

## 1. За що платимо

Кожен `malloc`: знайти вільний блок потрібного розміру, записати поруч службові дані, можливо, взяти замок. Кожен `free`: повернути й, можливо, злити з сусідами. Гірше за час те, що об'єкти розкидані: обхід — промах за промахом.

Запитайте про дані три речі: **який розмір, хто власник, коли помирають**.

| Відповідь | Алокатор |
|---|---|
| помирають усі разом (запит, кадр, розбір файлу) | **арена** |
| однаковий розмір, помирають будь-коли | **пул** |
| останній взятий — перший відданий | стек |
| будь-що | `malloc` |

## 2. Арена

Один великий шмат і вказівник «звідси вільно». Взяти — посунути. Звільнити — повернути на початок.

`arena.h`

```c
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

struct arena { unsigned char *base; size_t used, cap; };

static inline void *arena_alloc(struct arena *a, size_t size, size_t align) {
    size_t pad = -(uintptr_t)(a->base + a->used) & (align - 1);
    if (pad > a->cap - a->used || size > a->cap - a->used - pad) return NULL;
    void *p = a->base + a->used + pad;
    a->used += pad + size;
    return memset(p, 0, size);
}

#define arena_new(a, T) ((T *)arena_alloc((a), sizeof(T), _Alignof(T)))
```

```c
#include <stdio.h>
#include "arena.h"

struct node { int value; struct node *next; };

int main(void) {
    struct arena a = { malloc(4096), 0, 4096 };
    if (!a.base) return 1;
    char *c = arena_new(&a, char);
    double *d = arena_new(&a, double);
    printf("char at 0, double at %td, aligned %d\n", (char *)d - c, (uintptr_t)d % _Alignof(double) == 0);

    struct node *head = NULL;
    for (int i = 0; i < 100; i++) {
        struct node *n = arena_new(&a, struct node);
        if (!n) return 1;
        *n = (struct node){ i, head };
        head = n;
    }
    printf("list head %d, used %zu\n", head->value, a.used);
    a.used = 0;
    free(a.base);
    return 0;
}
```

```text
▶ char at 0, double at 8, aligned 1
▶ list head 99, used 1616
```

Сто вузлів, один `free`. Забути звільнити вузол неможливо: такої дії немає.

**Вирівнювання** — найважливіший рядок. `-адреса & (align - 1)` — скільки додати, щоб адреса поділилася на `align` (степінь двійки). Без цього `double` ліг би на адресу 1.

Перевірка меж записана **відніманням**, а не `used + pad + size > cap`: сума могла б переповнитися.

## 3. Тимчасова пам'ять

Арена вміє відкочуватися: запам'ятали `used`, попрацювали, повернули.

```c
#include <stdio.h>
#include "arena.h"

static size_t longest_word(struct arena scratch, const char *text) {
    char *copy = arena_alloc(&scratch, strlen(text) + 1, 1);
    if (!copy) return 0;
    strcpy(copy, text);
    size_t best = 0;
    for (char *w = strtok(copy, " "); w; w = strtok(NULL, " ")) if (strlen(w) > best) best = strlen(w);
    return best;
}

int main(void) {
    static unsigned char memory[256];
    struct arena a = { memory, 0, sizeof memory };
    printf("%zu ", longest_word(a, "one three five"));
    printf("used after: %zu\n", a.used);
    return 0;
}
```

```text
▶ 5 used after: 0
```

Структуру передано **за значенням**: функція рухала власну копію `used`, і після повернення все взяте забуте саме. А пам'ять тут узагалі статична — `malloc` не було жодного.

## 4. Пул

Об'єкти одного розміру, що народжуються й помирають уроздріб: з'єднання, частинки у грі. Вільні комірки зв'язані в список, а зберігається він **у самих вільних комірках** — вони ж усе одно порожні.

```c
#include <stdio.h>
#include <stdlib.h>

union slot {
    union slot *next;
    struct { int id; double load; } worker;
};

struct pool { union slot *slots, *free; };

static int pool_init(struct pool *p, size_t n) {
    p->slots = malloc(n * sizeof *p->slots);
    if (!p->slots) return -1;
    p->free = NULL;
    while (n--) {
        p->slots[n].next = p->free;
        p->free = &p->slots[n];
    }
    return 0;
}

static union slot *pool_take(struct pool *p) {
    union slot *s = p->free;
    if (s) p->free = s->next;
    return s;
}

static void pool_give(struct pool *p, union slot *s) {
    s->next = p->free;
    p->free = s;
}

int main(void) {
    struct pool p;
    if (pool_init(&p, 3)) return 1;
    union slot *a = pool_take(&p), *b = pool_take(&p), *c = pool_take(&p);
    printf("fourth: %s\n", pool_take(&p) ? "ok" : "none");
    pool_give(&p, b);
    printf("reused: %d\n", pool_take(&p) == b);
    pool_give(&p, a);
    pool_give(&p, c);
    free(p.slots);
    return 0;
}
```

```text
▶ fourth: none
▶ reused: 1
```

Взяти й віддати — по дві операції, без пошуку, без роздроблення. Останній відданий видається першим: він іще теплий у кеші.

## 5. Свій `malloc`

Різні розміри, різний порядок. Перед кожним блоком — заголовок. Вільні блоки в списку за адресами, щоб сусідів можна було **злити**:

`heap.h`

```c
#include <stddef.h>
#include <stdint.h>

struct block { size_t size; struct block *next; };
enum { UNIT = 16 };
static _Alignas(16) unsigned char heap[4096];
static struct block *free_list;

static void heap_init(void) {
    free_list = (struct block *)heap;
    *free_list = (struct block){ sizeof heap, NULL };
}

static void *heap_alloc(size_t n) {
    if (n > sizeof heap) return NULL;
    size_t need = (n + sizeof(struct block) + UNIT - 1) / UNIT * UNIT;
    for (struct block **link = &free_list; *link; link = &(*link)->next) {
        struct block *b = *link;
        if (b->size < need) continue;
        if (b->size - need >= 2 * UNIT) {
            struct block *rest = (struct block *)((unsigned char *)b + need);
            *rest = (struct block){ b->size - need, b->next };
            b->size = need;
            *link = rest;
        } else {
            *link = b->next;
        }
        return b + 1;
    }
    return NULL;
}

static void heap_free(void *p) {
    if (!p) return;
    struct block *b = (struct block *)p - 1, **link = &free_list, *prev = NULL;
    while (*link && *link < b) {
        prev = *link;
        link = &prev->next;
    }
    b->next = *link;
    *link = b;
    if (b->next && (unsigned char *)b + b->size == (unsigned char *)b->next) {
        b->size += b->next->size;
        b->next = b->next->next;
    }
    if (prev && (unsigned char *)prev + prev->size == (unsigned char *)b) {
        prev->size += b->size;
        prev->next = b->next;
    }
}
```

```c
#include <stdio.h>
#include "heap.h"

static void show(const char *when) {
    printf("%-14s", when);
    for (struct block *b = free_list; b; b = b->next) printf("[%td: %zu] ", (unsigned char *)b - heap, b->size);
    putchar('\n');
}

int main(void) {
    heap_init();
    void *a = heap_alloc(100), *b = heap_alloc(200), *c = heap_alloc(50);
    show("after 3 takes");
    heap_free(a);
    heap_free(c);
    show("free a, c");
    heap_free(b);
    show("free b");
    return 0;
}
```

```text
▶ after 3 takes [432: 3664]
▶ free a, c     [0: 128] [352: 3744]
▶ free b        [0: 4096]
```

Після `free(b)` три шматки злилися в один. Без злиття купа поволі перетворилася б на дрантя: вільного багато, а великого шматка немає. Це **зовнішнє роздроблення**.

Тепер видно, чому запис за межі блоку такий підступний: він псує заголовок **сусіда**, а програма падає пізніше, у чужому `free`. І чому `free` не питає розміру: він лежить перед блоком.

Сувора примітка: за буквою стандарту масив, **оголошений** як `unsigned char`, не можна використовувати як `struct block` (див. [18-undefined-behavior.md](18-undefined-behavior.md)). На практиці компілятори це терплять, а справжні алокатори беруть пам'ять без оголошеного типу: від `mmap` або `malloc`. Для арен діє те саме.

## 6. Як у справжніх

- **Класи розмірів:** окремий список для 16, 32, 48… Пошук зникає, роздроблення всередині блоку зростає.
- **Кеш у кожного потоку:** більшість операцій без замка (tcache в glibc, jemalloc, mimalloc).
- **Великі блоки** — прямо від ядра через `mmap`.

Перш ніж писати своє, спробуйте підмінити чужим: іноді досить `LD_PRELOAD=libjemalloc.so`.

## 7. Арена й санітайзер

ASan не знає про вашу арену: запис із одного об'єкта в сусідній для нього законний. Йому можна підказати:

```c
#include <sanitizer/asan_interface.h>
#include <stdio.h>
#include "arena.h"

int main(void) {
    static unsigned char memory[256];
    struct arena a = { memory, 0, sizeof memory };
    ASAN_POISON_MEMORY_REGION(memory, sizeof memory);
    ASAN_UNPOISON_MEMORY_REGION(memory, 16);
    int *four = arena_alloc(&a, 4 * sizeof(int), 4);
    if (!four) return 1;
    four[3] = 1;
    puts("inside ok");
    fflush(stdout);
    four[4] = 1;
    return 0;
}
```

```text
▶ inside ok
💥 рядок 15: AddressSanitizer: use-after-poison
```

## Ключовий приклад: розбір файлу на дерево

Парсер створює тисячі вузлів різних видів; дерево потрібне до кінця обробки, потім зникає цілком.

**Спосіб 1 — `malloc` на вузол.** Потрібна рекурсивна `tree_free`, а якщо розбір упав посередині — ще й звільнення недобудованого.

**Спосіб 2 — масив вузлів, посилання — індекси.** Одне звільнення, дані поспіль, 4 байти на посилання замість 8. Але всі вузли одного розміру.

**Спосіб 3 — арена.** Будь-які розміри, одне звільнення, помилка посеред розбору нічого не коштує: скинути й вийти.

```c
#include <stdio.h>
#include <time.h>
#include "arena.h"

struct node { struct node *left, *right; long value; };

static struct node *build(struct arena *a, int depth) {
    struct node *n = a ? arena_new(a, struct node) : calloc(1, sizeof *n);
    if (!n) exit(1);
    n->value = 1;
    if (depth) {
        n->left = build(a, depth - 1);
        n->right = build(a, depth - 1);
    }
    return n;
}
static long sum(const struct node *n) { return n ? n->value + sum(n->left) + sum(n->right) : 0; }
static void drop(struct node *n) {
    if (!n) return;
    drop(n->left);
    drop(n->right);
    free(n);
}

int main(void) {
    enum { DEPTH = 19 };
    clock_t t0 = clock();
    struct node *m = build(NULL, DEPTH);
    long s1 = sum(m);
    drop(m);
    clock_t t1 = clock();
    size_t cap = (size_t)sizeof(struct node) << (DEPTH + 1);
    struct arena a = { malloc(cap), 0, cap };
    if (!a.base) return 1;
    long s2 = sum(build(&a, DEPTH));
    free(a.base);
    clock_t t2 = clock();
    printf("%ld %ld, arena faster: %s\n", s1, s2, t2 - t1 < t1 - t0 ? "yes" : "no");
    return 0;
}
```

```text
▶ 1048575 1048575, arena faster: yes
```

**Урок:** найкраще `free` — те, якого немає. Час життя, спільний для групи, важливіший за швидкість окремого виділення.

## Кілька способів зрозуміти

- **Блокнот.** Арена — пишемо підряд, потім вириваємо все. `malloc` — картотека, де кожну картку шукають і повертають.
- **Гардероб.** Пул — однакові гачки; вільний номерок бере наступний.
- **Парковка.** Є 40 вільних місць, а автобус стати не може: вони врозкид. Це роздроблення.

## Передбачте

1. `arena_alloc` на 5 байтів, потім на `int`. Скільки зайнято?

*Міркування:* 5 + 3 порожніх + 4 = 12, якщо початок вирівняний.

2. Що станеться з рядком із арени після `a.used = 0`?

*Міркування:* поки ніхто не взяв пам'яті, він на місці. Потім зміниться сам собою. Помилка тиха, тому в тестах корисно заливати скинуте сміттям.

3. Чи можна робити `realloc` в арені?

*Міркування:* останній блок — так, просто посунути межу. Інші — лише новий блок і копія.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Забути вирівнювання | повільно або падіння | `-p & (align - 1)` |
| Покласти в арену те, що живе довше | висячий вказівник | окрема арена на кожен час життя |
| `used + size > cap` | переповнення | відніманням |
| Віддати в пул двічі | дві частини програми ділять комірку | перевірка в налагоджувальній збірці |
| Писати свій `malloc` без вимірювання | повільніше за системний | спершу профіль |

## Шпаргалка

- Разом помирають → арена; однакові → пул; решта → `malloc`.
- Арена = `base`, `used`, `cap`; тимчасова — копія структури.
- Пул зберігає список вільних у вільних.
- `malloc` = заголовок + список + злиття сусідів.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який алокатор: а) об'єкти одного HTTP-запиту; б) 10 000 куль у грі; в) текст редактора; г) вузли дерева розбору?

**2.** Чому `free(p + 4)` руйнує купу?

### Рівень 2. Прокрутіть у голові

**3.** Скільки доповнення для вирівнювання 16, якщо зараз адреса закінчується на `…a4`?

**4.** Запити 100, 200, 50 з `heap.h`. Чому перший зайняв 128, а не 116?

### Рівень 3. Написати

**5.** Зробіть арену, що росте: коли блок скінчився, береться новий удвічі більший.

**6.** Напишіть `char *arena_printf(struct arena *a, const char *format, ...)`.

**7.** Зробіть обгортку `malloc`, що ловить запис за кінець блоку: чотири контрольні байти після даних.

### Рівень 4. Глибше

**8.** Сервер після тижня роботи займає 4 ГБ, хоча живих даних 300 МБ і витоків немає. Чому?

**9.** Чому «перший, що підходить» (first fit) часто не гірший за «найкращий, що підходить» (best fit)?

### Відповіді

1. а) арена; б) пул; в) `malloc` або своя структура; г) арена.

2. `free` шукає заголовок перед адресою, а там дані користувача. Прочитає сміття як розмір.

3. 0xa4 = 164; до 176 = 0xb0 бракує 12.

4. 100 + 16 заголовка = 116, а розмір мусить ділитися на 16, щоб наступний блок був вирівняний: 116 / 16 = 7,25 → 8 · 16 = 128. Втрачені 12 байтів — це **внутрішнє** роздроблення.

5. Один з розв'язків:

   ```c
   #include <stddef.h>
   #include <stdio.h>
   #include <stdlib.h>

   struct chunk { struct chunk *next; size_t used, cap; _Alignas(max_align_t) unsigned char data[]; };
   struct arena { struct chunk *top; int chunks; };

   static void *grow_alloc(struct arena *a, size_t n) {
       enum { ALIGN = _Alignof(max_align_t) };
       if (n > PTRDIFF_MAX / 4) return NULL;
       n = (n + ALIGN - 1) / ALIGN * ALIGN;
       struct chunk *c = a->top;
       if (!c || n > c->cap - c->used) {
           size_t cap = c ? c->cap * 2 : 64;
           while (cap < n) cap *= 2;
           struct chunk *fresh = malloc(sizeof *fresh + cap);
           if (!fresh) return NULL;
           fresh->next = c;
           fresh->used = 0;
           fresh->cap = cap;
           a->top = c = fresh;
           a->chunks++;
       }
       void *p = c->data + c->used;
       c->used += n;
       return p;
   }

   static void arena_drop(struct arena *a) {
       while (a->top) {
           struct chunk *next = a->top->next;
           free(a->top);
           a->top = next;
       }
   }

   int main(void) {
       struct arena a = {0};
       int *first = grow_alloc(&a, sizeof *first);
       if (!first) return 1;
       *first = 7;
       for (int i = 0; i < 1000; i++) if (!grow_alloc(&a, 24)) return 1;
       printf("first still %d, chunks %d\n", *first, a.chunks);
       arena_drop(&a);
       return 0;
   }
   ```

   ```text
   ▶ first still 7, chunks 9
   ```
   На відміну від `realloc`-масиву, старі адреси лишаються дійсними: нічого не переїжджає.

6. Один з розв'язків:

   ```c
   #include <stdarg.h>
   #include <stdio.h>
   #include "arena.h"

   static char *arena_printf(struct arena *a, const char *format, ...) {
       va_list args, again;
       va_start(args, format);
       va_copy(again, args);
       int n = vsnprintf(NULL, 0, format, args);
       char *s = n < 0 ? NULL : arena_alloc(a, (size_t)n + 1, 1);
       if (s) vsnprintf(s, (size_t)n + 1, format, again);
       va_end(again);
       va_end(args);
       return s;
   }

   int main(void) {
       static unsigned char memory[64];
       struct arena a = { memory, 0, sizeof memory };
       char *s = arena_printf(&a, "%s-%d", "user", 42);
       char *big = arena_printf(&a, "%100d", 1);
       printf("%s, %zu used, big %s\n", s, a.used, big ? "fits" : "NULL");
       return 0;
   }
   ```

   ```text
   ▶ user-42, 8 used, big NULL
   ```
   `va_copy` потрібен, бо перший `vsnprintf` уже пройшов список аргументів.

7. Один з розв'язків:

   ```c
   #include <stddef.h>
   #include <stdio.h>
   #include <stdlib.h>
   #include <string.h>

   static const unsigned char guard[4] = {0xDE, 0xAD, 0xBE, 0xEF};
   union head { size_t size; max_align_t align; };

   static void *guarded_malloc(size_t n) {
       union head *h = malloc(sizeof *h + n + sizeof guard);
       if (!h) return NULL;
       h->size = n;
       memcpy((unsigned char *)(h + 1) + n, guard, sizeof guard);
       return h + 1;
   }

   static int guarded_free(void *p) {
       union head *h = (union head *)p - 1;
       int ok = !memcmp((unsigned char *)p + h->size, guard, sizeof guard);
       free(h);
       return ok;
   }

   int main(void) {
       char *a = guarded_malloc(5), *b = guarded_malloc(5);
       if (!a || !b) return 1;
       strcpy(a, "four");
       memcpy(b, "fives!", 6);
       int first = guarded_free(a), second = guarded_free(b);
       printf("a ok: %d, b ok: %d\n", first, second);
       return 0;
   }
   ```

   ```text
   ▶ a ok: 1, b ok: 0
   ```
   Те саме, тільки ретельніше, робить ASan. Наш спосіб помічає псування лише під час `free` і не каже, хто винен.

8. Роздроблення: у кожній сторінці лишився один живий об'єкт, і повернути її системі не можна. Допомагають класи розмірів, окремі арени для довго- й короткоживучого, інший алокатор.

9. Best fit лишає крихітні непотрібні обрізки й мусить оглянути весь список. First fit лишає обрізки на початку, де їх частіше підбирають малі запити.
