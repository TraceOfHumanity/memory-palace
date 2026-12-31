# C: структури даних для будь-якого типу

У C немає шаблонів, і стандартна бібліотека не має ні списку, ні словника. Тож кожен проєкт робить своє. Способів зробити структуру **для будь-якого типу** чотири, і всі ви побачите в чужому коді. Тут вони написані й порівняні.

Пов'язані нотатки: [10-dynamic-memory.md](10-dynamic-memory.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [12-function-pointers-and-declarations.md](12-function-pointers-and-declarations.md), [13-preprocessor.md](13-preprocessor.md), [хеш-таблиця](../js/common/data-structures/HashTable/HashTable.md), [[12 Ієрархія кешів]].

---

## 1. Чотири способи

| Спосіб | Типи перевіряє | Швидкість | Приклад |
|---|---|---|---|
| `void *` на кожен елемент | ні | зайвий перехід і `malloc` | GLib `GList` |
| `void *` + розмір елемента | ні | `memcpy`, непрямий виклик | `qsort` |
| **макрос, що породжує код** | так | як написане руками | khash, uthash |
| **вбудований вузол** | частково | без зайвої пам'яті | ядро Linux |

## 2. Масив, що росте: елемент відомого розміру

```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct vec {
    unsigned char *data;
    size_t len, cap, size;
};

static int vec_push(struct vec *v, const void *item) {
    if (v->len == v->cap) {
        size_t cap = v->cap ? v->cap * 2 : 8;
        if (cap > SIZE_MAX / v->size) return -1;
        void *p = realloc(v->data, cap * v->size);
        if (!p) return -1;
        v->data = p;
        v->cap = cap;
    }
    memcpy(v->data + v->len++ * v->size, item, v->size);
    return 0;
}

static void *vec_at(struct vec *v, size_t i) { return v->data + i * v->size; }

struct point { int x, y; };

int main(void) {
    struct vec v = { .size = sizeof(struct point) };
    for (int i = 0; i < 20; i++) vec_push(&v, &(struct point){ i, i * i });
    struct point *p = vec_at(&v, 7);
    printf("%zu/%zu: %d %d\n", v.len, v.cap, p->x, p->y);
    free(v.data);
    return 0;
}
```

```text
▶ 20/32: 7 49
```

Гнучко, але `vec_push(&v, &some_double)` збереться без жодного слова. І **вказівник від `vec_at` живе до наступного `vec_push`**: `realloc` міг перенести все.

## 3. Макрос, що породжує тип

`vec.h`

```c
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>

#define DEFINE_VEC(name, T)                                          \
    struct name { T *data; size_t len, cap; };                       \
    static inline int name##_push(struct name *v, T item) {          \
        if (v->len == v->cap) {                                      \
            size_t cap = v->cap ? v->cap * 2 : 8;                    \
            if (cap > SIZE_MAX / sizeof(T)) return -1;               \
            T *p = realloc(v->data, cap * sizeof(T));                \
            if (!p) return -1;                                       \
            v->data = p;                                             \
            v->cap = cap;                                            \
        }                                                            \
        v->data[v->len++] = item;                                    \
        return 0;                                                    \
    }                                                                \
    static inline void name##_free(struct name *v) {                 \
        free(v->data);                                               \
        *v = (struct name){0};                                       \
    }
```

```c
#include <stdio.h>
#include "vec.h"

DEFINE_VEC(ints, int)
DEFINE_VEC(names, const char *)

int main(void) {
    struct ints a = {0};
    struct names b = {0};
    for (int i = 0; i < 10; i++) ints_push(&a, i * i);
    names_push(&b, "Ann");
    printf("%d %zu %s\n", a.data[9], b.len, b.data[0]);
    ints_free(&a);
    names_free(&b);
    return 0;
}
```

```text
▶ 81 1 Ann
```

Це шаблон C++ руками. І типи тепер перевіряються:

```c
#include "vec.h"

DEFINE_VEC(names, const char *)

int main(void) {
    struct names b = {0};
    return names_push(&b, 5);
}
```

```text
✗ рядок 7: incompatible integer to pointer conversion passing 'int' to parameter of type 'const char *' [-Wint-conversion]
```

 Ціна: у налагоджувачі макрос — один рядок, а кожен тип додає свою копію коду.

## 4. Вбудований вузол: як у ядрі Linux

Звичайний список зберігає вказівник на дані. Навпаки: хай **дані містять вузол**. Тоді один `malloc` замість двох, а об'єкт може бути в кількох списках відразу.

Лишається питання: маємо вказівник на вузол усередині структури, а потрібна структура. Відняти зсув поля:

`list.h`

```c
#include <stddef.h>

struct list { struct list *prev, *next; };

#define container_of(ptr, type, member) ((type *)((char *)(ptr) - offsetof(type, member)))

static inline void list_init(struct list *head) { head->prev = head->next = head; }

static inline void list_add_tail(struct list *head, struct list *node) {
    node->prev = head->prev;
    node->next = head;
    head->prev->next = node;
    head->prev = node;
}

static inline void list_remove(struct list *node) {
    node->prev->next = node->next;
    node->next->prev = node->prev;
    node->prev = node->next = node;
}
```

```c
#include <stdio.h>
#include "list.h"

struct task {
    const char *name;
    struct list all;
    struct list ready;
};

int main(void) {
    struct list all, ready;
    list_init(&all);
    list_init(&ready);
    struct task tasks[] = {{ .name = "read" }, { .name = "parse" }, { .name = "write" }};
    for (int i = 0; i < 3; i++) {
        list_add_tail(&all, &tasks[i].all);
        list_add_tail(&ready, &tasks[i].ready);
    }
    list_remove(&tasks[1].ready);
    for (struct list *p = all.next; p != &all; p = p->next) printf("%s ", container_of(p, struct task, all)->name);
    printf("| ");
    for (struct list *p = ready.next; p != &ready; p = p->next) printf("%s ", container_of(p, struct task, ready)->name);
    putchar('\n');
    return 0;
}
```

```text
▶ read parse write | read write
```

Список **кільцевий**, а голова — такий самий вузол. Тому в додаванні й видаленні немає жодного `if`: у порожнього списку сусіди теж є — він сам.

## 5. Хеш-таблиця

Відкрита адресація: масив комірок; зайнято — дивимося наступну. Усе поспіль, кеш задоволений.

`map.h`

```c
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

struct entry { char *key; int value; };
struct map { struct entry *slots; size_t cap, len; };

static inline uint64_t hash(const char *s) {
    uint64_t h = 14695981039346656037u;
    for (; *s; s++) h = (h ^ (unsigned char)*s) * 1099511628211u;
    return h;
}

static inline struct entry *map_slot(struct entry *slots, size_t cap, const char *key) {
    size_t i = hash(key) & (cap - 1);
    while (slots[i].key && strcmp(slots[i].key, key)) i = (i + 1) & (cap - 1);
    return &slots[i];
}

static inline int map_grow(struct map *m) {
    size_t cap = m->cap ? m->cap * 2 : 16;
    struct entry *slots = calloc(cap, sizeof *slots);
    if (!slots) return -1;
    for (size_t i = 0; i < m->cap; i++) {
        if (m->slots[i].key) *map_slot(slots, cap, m->slots[i].key) = m->slots[i];
    }
    free(m->slots);
    m->slots = slots;
    m->cap = cap;
    return 0;
}

static inline int map_set(struct map *m, const char *key, int value) {
    if ((m->len + 1) * 4 > m->cap * 3 && map_grow(m)) return -1;
    struct entry *e = map_slot(m->slots, m->cap, key);
    if (!e->key) {
        if (!(e->key = strdup(key))) return -1;
        m->len++;
    }
    e->value = value;
    return 0;
}

static inline int *map_get(const struct map *m, const char *key) {
    if (!m->cap) return NULL;
    struct entry *e = map_slot(m->slots, m->cap, key);
    return e->key ? &e->value : NULL;
}

static inline void map_free(struct map *m) {
    for (size_t i = 0; i < m->cap; i++) free(m->slots[i].key);
    free(m->slots);
    *m = (struct map){0};
}
```

```c
#include <stdio.h>
#include "map.h"

int main(void) {
    struct map m = {0};
    char text[] = "the cat and the dog and the bird";
    for (char *w = strtok(text, " "); w; w = strtok(NULL, " ")) {
        int *n = map_get(&m, w);
        map_set(&m, w, n ? *n + 1 : 1);
    }
    printf("%zu words, the %d, and %d, fox %s\n", m.len, *map_get(&m, "the"), *map_get(&m, "and"), map_get(&m, "fox") ? "yes" : "no");
    for (int i = 0; i < 1000; i++) {
        char key[16];
        snprintf(key, sizeof key, "k%d", i);
        map_set(&m, key, i);
    }
    printf("%zu/%zu k777=%d\n", m.len, m.cap, *map_get(&m, "k777"));
    map_free(&m);
    return 0;
}
```

```text
▶ 5 words, the 3, and 2, fox no
▶ 1005/2048 k777=777
```

- Місткість — **степінь двійки**, тоді `& (cap - 1)` замість ділення.
- Заповнення не більш як ¾: далі ланцюжки ростуть різко, а без жодної порожньої комірки пошук не закінчиться.
- Таблиця копіює ключ: інакше він належав би комусь іншому. Це **рішення про володіння**, його записують у заголовку.
- FNV-1a не захищає від навмисно підібраних ключів. Для вводу з мережі потрібен хеш із секретом (SipHash).

## 6. Видалення з відкритої адресації

Просто очистити комірку не можна: ланцюжок, що йшов через неї, обірветься. Два виходи: **надгробок** («тут було, шукай далі») або зсунути наступні назад. Другий чистіший, він у задачах.

## Ключовий приклад: видалити вузол з однозв'язного списку

**Спосіб 1 — окремо голова.** Якщо перший — змінити `head`, інакше знайти попередній. Два випадки, дві нагоди помилитися.

**Спосіб 2 — фальшивий вузол попереду.** Тоді попередній є завжди.

**Спосіб 3 — вказівник на вказівник.** Тримаємо адресу того місця, де записано «хто наступний»: спершу це `&head`, далі `&node->next`. Випадків більше немає.

```c
#include <stdio.h>
#include <stdlib.h>

struct node { int value; struct node *next; };

static void remove_all(struct node **link, int value) {
    while (*link) {
        struct node *n = *link;
        if (n->value == value) {
            *link = n->next;
            free(n);
        } else {
            link = &n->next;
        }
    }
}

int main(void) {
    struct node *head = NULL, **tail = &head;
    int values[] = {3, 1, 3, 2, 3};
    for (int i = 0; i < 5; i++) {
        struct node *n = malloc(sizeof *n);
        if (!n) return 1;
        *n = (struct node){ values[i], NULL };
        *tail = n;
        tail = &n->next;
    }
    remove_all(&head, 3);
    for (struct node *n = head; n; n = n->next) printf("%d ", n->value);
    putchar('\n');
    remove_all(&head, 1);
    remove_all(&head, 2);
    return head != NULL;
}
```

```text
▶ 1 2
```

**Урок:** особливий випадок часто означає, що ви дивитеся не на той об'єкт. Список складається не з вузлів, а зі **зв'язків**, і голова — просто перший із них.

## Кілька способів зрозуміти

- **Коробки й бирки.** `void *` — коробка без напису; макрос — коробка, зроблена під річ; вбудований вузол — гачок, пришитий до самої речі.
- **Масив проти намиста.** Масив читають підряд, намистину за намистиною йдуть по нитці. Нитка гнучка, але кеш її не любить.
- **Хто власник.** Кожна структура даних у C — це ще й відповідь на питання «хто звільнить».

## Передбачте

1. Що швидше обійти: масив із мільйона `int` чи список?

*Міркування:* масив, у рази: 32 числа в одному 128-байтному рядку кешу проти промаху на кожному вузлі.

2. `int *first = &v.data[0]; ints_push(&v, 1); *first = 5;` — що не так?

*Міркування:* `push` міг перенести масив. Зберігайте індекс, а не вказівник.

3. Чи можна додати вузол `task.ready` у два списки?

*Міркування:* ні, у вузла одна пара сусідів. Для другого списку — друге поле.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Вказівник у вектор після `push` | читання звільненого | індекс |
| `free(node)` раніше за `node->next` | читання звільненого | спершу запам'ятати |
| Ріст на сталу кількість | O(n²) копіювання | подвоювати |
| Ключ без копії | ключ змінився в чужому буфері | `strdup` або договір |
| Заповнити таблицю повністю | нескінченний пошук | межа ¾ |
| Очистити комірку при видаленні | зникають інші ключі | зсув назад |

## Шпаргалка

- За замовчуванням — масив. Список — коли треба видаляти за вказівником або бути в кількох.
- Типи важливі → макрос; розмір коду важливий → `void *` і `size`.
- `container_of` = адреса поля − `offsetof`.
- `struct node **link` прибирає особливі випадки.
- Таблиця: степінь двійки, ¾, хто володіє ключем.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому подвоєння місткості дає O(1) на додавання в середньому?

**2.** Що поверне `container_of(&t->ready, struct task, ready)`?

### Рівень 2. Прокрутіть у голові

**3.** Таблиця на 8 комірок, хеші ключів `a`=5, `b`=5, `c`=6, `d`=7. Де вони опиняться?

**4.** Що виведе програма?

```c
#include <stdio.h>

struct node { int v; struct node *next; };

int main(void) {
    struct node c = {3, NULL}, b = {2, &c}, a = {1, &b};
    struct node *prev = NULL, *cur = &a;
    while (cur) {
        struct node *next = cur->next;
        cur->next = prev;
        prev = cur;
        cur = next;
    }
    for (; prev; prev = prev->next) printf("%d ", prev->v);
    putchar('\n');
    return 0;
}
```

### Рівень 3. Написати

**5.** Додайте до `map.h` видалення зі зсувом назад.

**6.** Напишіть чергу з пріоритетом (двійкову купу) на базі `DEFINE_VEC`.

**7.** Зробіть LRU-кеш на три ключі: `map` замініть масивом, порядок тримайте у `list.h`.

### Рівень 4. Глибше

**8.** Чому `qsort` зазвичай повільніший за `std::sort`, хоча алгоритми схожі?

**9.** `container_of` віднімає від адреси поля. Чому це не порушує правил про вказівники?

### Відповіді

1. Щоб дійти до n елементів, скопійовано n/2 + n/4 + … < n. Поділено на n додавань — стала.

2. `t`. Ціла дія — віднімання сталої, порахованої під час компіляції.

3. `a` — 5; `b` — 6, бо 5 зайнято; `c` — 7; `d` — 0, обійшовши кінець. Скупчення росте й чіпляє тих, хто в ньому «не винен».

4. `3 2 1`. Класичне обертання списку: кожен вузол по черзі показує назад.

5. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include "map.h"

   static int map_remove(struct map *m, const char *key) {
       if (!m->cap) return 0;
       struct entry *e = map_slot(m->slots, m->cap, key);
       if (!e->key) return 0;
       free(e->key);
       size_t mask = m->cap - 1, hole = (size_t)(e - m->slots);
       for (size_t i = (hole + 1) & mask; m->slots[i].key; i = (i + 1) & mask) {
           size_t home = hash(m->slots[i].key) & mask;
           if (((i - home) & mask) >= ((i - hole) & mask)) {
               m->slots[hole] = m->slots[i];
               hole = i;
           }
       }
       m->slots[hole] = (struct entry){0};
       m->len--;
       return 1;
   }

   int main(void) {
       struct map m = {0};
       char key[16];
       for (int i = 0; i < 500; i++) {
           snprintf(key, sizeof key, "k%d", i);
           map_set(&m, key, i);
       }
       int removed = 0, wrong = 0;
       for (int i = 0; i < 500; i += 2) {
           snprintf(key, sizeof key, "k%d", i);
           removed += map_remove(&m, key);
       }
       for (int i = 0; i < 500; i++) {
           snprintf(key, sizeof key, "k%d", i);
           int *v = map_get(&m, key);
           wrong += i % 2 ? !v || *v != i : v != NULL;
       }
       printf("removed %d, left %zu, wrong %d\n", removed, m.len, wrong);
       map_free(&m);
       return 0;
   }
   ```

   ```text
   ▶ removed 250, left 250, wrong 0
   ```
   Елемент можна посунути в дірку, лише якщо вона не раніше за його рідне місце. Відстані рахуємо за модулем, бо таблиця — кільце.

6. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include "vec.h"

   DEFINE_VEC(heap, int)

   static void swap(int *a, int *b) { int t = *a; *a = *b; *b = t; }

   static int heap_add(struct heap *h, int x) {
       if (heap_push(h, x)) return -1;
       for (size_t i = h->len - 1; i && h->data[i] < h->data[(i - 1) / 2]; i = (i - 1) / 2) swap(&h->data[i], &h->data[(i - 1) / 2]);
       return 0;
   }

   static int heap_pop(struct heap *h) {
       int top = h->data[0];
       h->data[0] = h->data[--h->len];
       for (size_t i = 0; ; ) {
           size_t best = i, l = 2 * i + 1, r = l + 1;
           if (l < h->len && h->data[l] < h->data[best]) best = l;
           if (r < h->len && h->data[r] < h->data[best]) best = r;
           if (best == i) return top;
           swap(&h->data[i], &h->data[best]);
           i = best;
       }
   }

   int main(void) {
       struct heap h = {0};
       int xs[] = {5, 2, 9, 1, 7, 2};
       for (int i = 0; i < 6; i++) heap_add(&h, xs[i]);
       while (h.len) printf("%d ", heap_pop(&h));
       putchar('\n');
       heap_free(&h);
       return 0;
   }
   ```

   ```text
   ▶ 1 2 2 5 7 9
   ```

7. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include "list.h"

   struct item { int key, value; struct list order; };
   struct lru { struct item items[3]; int len; struct list order; };

   static void touch(struct lru *c, struct item *it) {
       list_remove(&it->order);
       list_add_tail(&c->order, &it->order);
   }

   static struct item *find(struct lru *c, int key) {
       for (int i = 0; i < c->len; i++) if (c->items[i].key == key) return &c->items[i];
       return NULL;
   }

   static void put(struct lru *c, int key, int value) {
       struct item *it = find(c, key);
       if (!it && c->len < 3) {
           it = &c->items[c->len++];
           list_init(&it->order);
       } else if (!it) {
           it = container_of(c->order.next, struct item, order);
           printf("evict %d; ", it->key);
       }
       it->key = key;
       it->value = value;
       touch(c, it);
   }

   int main(void) {
       struct lru c = {0};
       list_init(&c.order);
       put(&c, 1, 10);
       put(&c, 2, 20);
       put(&c, 3, 30);
       touch(&c, find(&c, 1));
       put(&c, 4, 40);
       printf("%s %s\n", find(&c, 1) ? "1 stays" : "1 gone", find(&c, 2) ? "2 stays" : "2 gone");
       return 0;
   }
   ```

   ```text
   ▶ evict 2; 1 stays 2 gone
   ```

8. `qsort` викликає порівняння через вказівник: на кожне порівняння виклик, який компілятор не може вбудувати. Шаблон C++ (і макрос у C) породжує код під тип, і порівняння стає однією інструкцією.

9. Рухаємося в межах **одного об'єкта**, через `char *`. Якщо вузол насправді не в такій структурі, вийде адреса за межами об'єкта — UB, і типи про це не попередять.
