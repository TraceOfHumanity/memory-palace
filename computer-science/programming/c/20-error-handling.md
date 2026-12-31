# C: обробка помилок і прибирання за собою

У C немає винятків. Кожен `malloc`, `fopen`, `read` може не вдатися, і мова про це **мовчить**. Програма, що ігнорує помилки, працює, доки є місце на диску. Нотатка про те, як повідомити про помилку, як звільнити рівно те, що встигли взяти, і як зробити це так, щоб код читався.

Пов'язані нотатки: [06-functions.md](06-functions.md), [10-dynamic-memory.md](10-dynamic-memory.md), [17-input-output.md](17-input-output.md), [05-control-flow.md](05-control-flow.md), [19-modern-c23.md](19-modern-c23.md).

---

## 1. Три роди неприємностей

| Рід | Приклад | Що робити |
|---|---|---|
| **помилка програміста** | `NULL`, де він заборонений; індекс поза межами | `assert`, упасти відразу |
| **очікувана невдача** | файлу немає, мережа зникла, поганий ввід | повернути помилку |
| **безвихідь** | зіпсовані внутрішні дані | записати й завершитися |

Сплутати перші два — найчастіша помилка. `assert(file != NULL)` падає в користувача через відсутній файл; а «повернути -1», коли порушено власні правила, лише відкладає катастрофу.

## 2. Як повернути помилку

```c
#include <errno.h>
#include <stdio.h>
#include <string.h>

enum status { OK, ERR_OPEN, ERR_FORMAT };

static enum status read_port(const char *path, int *port) {
    FILE *f = fopen(path, "r");
    if (!f) return ERR_OPEN;
    enum status s = fscanf(f, "%d", port) == 1 ? OK : ERR_FORMAT;
    fclose(f);
    return s;
}

int main(void) {
    int port = 0;
    enum status s = read_port("missing.conf", &port);
    if (s == ERR_OPEN) printf("cannot open: %s\n", strerror(errno));
    return 0;
}
```

```text
▶ cannot open: No such file or directory
```

| Спосіб | Де | Застереження |
|---|---|---|
| `0` / `-1` + `errno` | системні виклики | `errno` треба прочитати відразу |
| `NULL` | функції, що створюють | не каже чому |
| `enum status` + вихідний параметр | власні модулі | найясніший |
| структура `{ok, value, error}` | маленькі значення | трохи більше копіювання |
| від'ємний `errno` (`-ENOENT`) | ядро Linux | зручно, але треба домовитися |

## 3. `errno`: три правила

1. Дивитися **лише після** ознаки невдачі. Успішний виклик не зобов'язаний його очищати.
2. Зберегти, перш ніж робити щось іще: `fclose` чи `printf` можуть змінити.
3. Для функцій, де помилку не відрізнити від результату (`strtol`, `readdir`), обнулити **перед** викликом.

```c
#include <errno.h>
#include <stdio.h>
#include <string.h>

static int open_failed(const char *path) {
    FILE *f = fopen(path, "r");
    if (f) return fclose(f);
    int saved = errno;
    fopen("/", "w");
    errno = saved;
    return -1;
}

int main(void) {
    if (open_failed("nope.txt")) printf("%d %s\n", errno == ENOENT, strerror(errno));
    return 0;
}
```

```text
▶ 1 No such file or directory
```

У багатопотоковій програмі `errno` у кожного потоку свій.

## 4. Прибрати рівно те, що взяли

Функція бере три ресурси. Другий не вдався: треба звільнити перший, третій не чіпати. Найпоширеніша ідіома C — `goto` униз, у **зворотному** порядку:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int fail_at;
static int step;

static void *take(const char *name) {
    if (++step == fail_at) {
        printf("%s failed; ", name);
        return NULL;
    }
    printf("+%s ", name);
    return malloc(1);
}

static void give(void *p, const char *name) {
    printf("-%s ", name);
    free(p);
}

static int work(void) {
    int result = -1;
    void *a = take("a");
    if (!a) goto out;
    void *b = take("b");
    if (!b) goto free_a;
    void *c = take("c");
    if (!c) goto free_b;

    result = 0;

    give(c, "c");
free_b:
    give(b, "b");
free_a:
    give(a, "a");
out:
    return result;
}

int main(void) {
    for (fail_at = 1; fail_at <= 4; fail_at++) {
        step = 0;
        int r = work();
        printf("=> %d\n", r);
    }
    return 0;
}
```

```text
▶ a failed; => -1
▶ +a b failed; -a => -1
▶ +a +b c failed; -b -a => -1
▶ +a +b +c -c -b -a => 0
```

Простіший варіант: усе ініціалізувати порожнім і мати **одну** мітку. `free(NULL)` дозволено, решту перевіряємо:

```c
    FILE *f = NULL;
    char *buf = NULL;
    int result = -1;
    if (!(f = fopen(path, "r"))) goto done;
    if (!(buf = malloc(size))) goto done;
    result = 0;
done:
    free(buf);
    if (f) fclose(f);
    return result;
```

`goto` тут не порушує структури: він лише вниз і лише до виходу. Ядро Linux побудовано так усе.

## 5. Автоматичне прибирання

GCC і clang мають атрибут `cleanup`: функція викличеться, коли змінна вийде з області видимості, будь-яким шляхом.

```c
#include <stdio.h>
#include <stdlib.h>

static void free_ptr(void *p) {
    void *memory = *(void **)p;
    printf("free ");
    free(memory);
}
#define AUTO_FREE __attribute__((cleanup(free_ptr)))

static int parse(int early) {
    AUTO_FREE char *a = malloc(10);
    if (early) return 1;
    AUTO_FREE char *b = malloc(10);
    return a && b ? 0 : -1;
}

int main(void) {
    printf("=> %d\n", parse(1));
    printf("=> %d\n", parse(0));
    return 0;
}
```

```text
▶ free => 1
▶ free free => 0
```

Це не стандарт, але на ньому стоять systemd і GLib. Стандартний відповідник, `defer`, комітет описав окремим технічним документом; у майбутніх версіях компіляторів він з'явиться.

## 6. `setjmp` і `longjmp`

Стрибок назад крізь кілька функцій:

```c
#include <setjmp.h>
#include <stdio.h>

static jmp_buf recover;

static void deep(int n) {
    if (n == 0) longjmp(recover, 42);
    deep(n - 1);
}

int main(void) {
    int code = setjmp(recover);
    if (code == 0) {
        deep(5);
        printf("never\n");
    } else {
        printf("recovered with %d\n", code);
    }
    return 0;
}
```

```text
▶ recovered with 42
```

`setjmp` повертається **двічі**: спершу 0, потім значення з `longjmp`. Так зроблено помилки в Lua та libpng. Ціна:

- усе, що взяли функції між ними, **не звільнено**;
- локальні змінні, змінені після `setjmp`, мають невизначене значення, якщо не `volatile`;
- стрибати у функцію, яка вже завершилась, — UB.

## 7. Повідомлення, з яким можна жити

Погано: `Error`. Добре: **що** робили, **з чим** і **чому** не вийшло. Причину знає низ, намір — верх. Тому контекст додають по дорозі вгору:

```c
#include <errno.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>

struct error { char text[200]; };

static int fail(struct error *e, const char *format, ...) {
    va_list args;
    va_start(args, format);
    vsnprintf(e->text, sizeof e->text, format, args);
    va_end(args);
    return -1;
}

static int wrap(struct error *e, const char *context) {
    struct error inner = *e;
    snprintf(e->text, sizeof e->text, "%s: %.150s", context, inner.text);
    return -1;
}

static int read_file(const char *path, struct error *e) {
    FILE *f = fopen(path, "r");
    if (!f) return fail(e, "open %s: %s", path, strerror(errno));
    return fclose(f);
}

static int load_config(struct error *e) {
    return read_file("app.conf", e) ? wrap(e, "loading config") : 0;
}

int main(void) {
    struct error e;
    if (load_config(&e)) fprintf(stderr, "app: %s\n", e.text);
    return 0;
}
```

```text
▶ (stderr) app: loading config: open app.conf: No such file or directory
```

Помилки — у `stderr`, інакше вони потраплять у файл користувача, який написав `app > out.txt`.

## 8. Помилки, про які забувають

- **`fclose` і `fflush`.** Дані лежали в буфері; диск переповнився саме під час закриття. Результат `fclose` файлу, у який писали, треба перевірити.
- **`printf` у файл чи канал.** `ferror(stdout)` наприкінці програми.
- **`realloc`.** `p = realloc(p, n)` у разі невдачі губить старий блок.
- **`snprintf`.** Повертає, скільки **мало б** бути: `>= size` означає «обрізано».

## Ключовий приклад: скопіювати файл

Відкрити два файли, взяти буфер, копіювати, закрити. Чотири місця для невдачі до циклу і два в ньому.

**Спосіб 1 — вкладені `if`.** Кожна вдача додає рівень. На четвертому код поїхав за край екрана, а гілки `else` далеко від причин.

**Спосіб 2 — ранній `return`.** Рівно, але кожен `return` мусить пам'ятати все взяте раніше. Додали ресурс — правте всі.

**Спосіб 3 — одна мітка.**

```c
#include <stdio.h>
#include <stdlib.h>

static int copy(const char *from, const char *to) {
    enum { SIZE = 4096 };
    int result = -1;
    FILE *in = NULL, *out = NULL;
    char *buf = NULL;

    if (!(in = fopen(from, "rb"))) goto done;
    if (!(out = fopen(to, "wb"))) goto done;
    if (!(buf = malloc(SIZE))) goto done;

    size_t n;
    while ((n = fread(buf, 1, SIZE, in)) > 0) {
        if (fwrite(buf, 1, n, out) != n) goto done;
    }
    if (!ferror(in)) result = 0;

done:
    free(buf);
    if (out && fclose(out)) result = -1;
    if (in) fclose(in);
    return result;
}

int main(void) {
    printf("%d %d\n", copy("main.c", "copy.c"), copy("nope", "copy.c"));
    return 0;
}
```

```text
▶ 0 -1
```

**Урок:** шлях помилки — такий самий код, як і шлях успіху, тільки його рідше запускають. Тому він має бути **один** і простий.

## Кілька способів зрозуміти

- **Сходи.** Піднялися на три сходинки, спускаємося тими самими, у зворотному порядку. Мітки `goto` — сходинки.
- **Естафета.** Помилка передається вгору, доки не дійде до того, хто може щось **вирішити**. Решта лише додає контекст.
- **Чек-лист пілота.** Перевірка кожного виклику нудна. Саме тому вона й працює.

## Передбачте

1. `if (errno) perror("x");` після успішного `printf`. Що побачимо?

*Міркування:* можливо, «Inappropriate ioctl for device»: бібліотека перевіряла, чи `stdout` — термінал, і лишила слід. Помилки не було.

2. Чи можна `goto` перестрибнути через оголошення `int n = 5;`?

*Міркування:* так, але `n` буде неініціалізованим. Через VLA стрибати заборонено.

3. `assert(remove(path) == 0);` — що не так?

*Міркування:* у випуску з `-DNDEBUG` зникне не лише перевірка, а й саме видалення.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не перевірити `malloc`, `fopen` | падіння в іншому місці | перевірити відразу |
| `errno` після іншого виклику | чужа причина | зберегти |
| `assert` для вводу | падає в користувача або зникає | повернути помилку |
| Дія всередині `assert` | зникає з `NDEBUG` | дію окремо |
| Звільнити не в тому порядку | читання після `free` | зворотний порядок |
| Надрукувати й повернути | одна помилка в журналі п'ять разів | друкує лише верх |

## Шпаргалка

- Помилка програміста → `assert`; невдача → код; безвихідь → `abort`.
- `goto done` + порожні початкові значення + `free(NULL)`.
- `errno`: після невдачі, зберегти, для `strtol` обнулити перед.
- Повідомлення: що : з чим : чому; у `stderr`.
- Перевіряти `fclose` того, у що писали.

## Задачі для закріплення

### Рівень 1. Основи

**1.** `assert`, код помилки чи `abort`: а) користувач увів «abc» замість числа; б) `list_remove` отримала вузол не з цього списку; в) контрольна сума власної структури в пам'яті не збіглася?

**2.** Чому `free(NULL)` дозволено і що це спрощує?

### Рівень 2. Прокрутіть у голові

**3.** Що виведе програма?

```c
#include <setjmp.h>
#include <stdio.h>

int main(void) {
    jmp_buf point;
    volatile int tries = 0;
    setjmp(point);
    tries++;
    if (tries < 3) longjmp(point, 1);
    printf("%d\n", tries);
    return 0;
}
```

**4.** Чим погана ця функція?

```c
char *read_name(void) {
    char *buf = malloc(100);
    if (!buf) return NULL;
    if (!fgets(buf, 100, stdin)) return NULL;
    return buf;
}
```

### Рівень 3. Написати

**5.** Напишіть `int grow(int **data, size_t *cap)`, що подвоює масив і в разі невдачі лишає його цілим.

**6.** Зробіть тип-результат для ділення: структура з ознакою, значенням і причиною.

**7.** Як **перевірити**, що код прибирання правильний, якщо `malloc` майже ніколи не падає? Напишіть `malloc`, що відмовляє на n-му виклику, і переберіть усі n.

### Рівень 4. Глибше

**8.** Linux часто повертає з `malloc` адресу, навіть коли пам'яті немає (overcommit). Навіщо тоді перевіряти?

**9.** Чому винятки C++ не можна пропускати крізь функції на C?

### Відповіді

1. а) код помилки; б) `assert`; в) записати стан і `abort`: далі довіряти нічому.

2. Стандарт визначає його як порожню дію. Тому одна мітка `done` підходить для будь-якого місця невдачі.

3. `3`. `setjmp` повертається тричі. Без `volatile` значення `tries` після стрибка не гарантоване.

4. Коли `fgets` не вдався, `buf` ніхто не звільнить. І той, хто викликав, не відрізнить кінець вводу від браку пам'яті.

5. Один з розв'язків:

   ```c
   #include <stdint.h>
   #include <stdio.h>
   #include <stdlib.h>

   static int grow(int **data, size_t *cap) {
       size_t next = *cap ? *cap * 2 : 4;
       if (next > SIZE_MAX / sizeof **data) return -1;
       int *p = realloc(*data, next * sizeof *p);
       if (!p) return -1;
       *data = p;
       *cap = next;
       return 0;
   }

   int main(void) {
       int *data = NULL;
       size_t cap = 0;
       for (int i = 0; i < 3; i++) {
           int failed = grow(&data, &cap);
           printf("%d %zu, ", failed, cap);
       }
       free(data);
       puts("done");
       return 0;
   }
   ```

   ```text
   ▶ 0 4, 0 8, 0 16, done
   ```

6. Один з розв'язків:

   ```c
   #include <limits.h>
   #include <stdio.h>

   struct quotient {
       const char *error;
       int value;
   };

   static struct quotient divide(int a, int b) {
       if (b == 0) return (struct quotient){ .error = "division by zero" };
       if (a == INT_MIN && b == -1) return (struct quotient){ .error = "overflow" };
       return (struct quotient){ .value = a / b };
   }

   int main(void) {
       int pairs[][2] = {{7, 2}, {1, 0}, {INT_MIN, -1}};
       for (int i = 0; i < 3; i++) {
           struct quotient q = divide(pairs[i][0], pairs[i][1]);
           if (q.error) printf("[%s] ", q.error);
           else printf("%d ", q.value);
       }
       putchar('\n');
       return 0;
   }
   ```

   ```text
   ▶ 3 [division by zero] [overflow]
   ```

7. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <stdlib.h>
   #include <string.h>

   static int countdown, live;

   static void *test_malloc(size_t n) {
       if (countdown-- == 0) return NULL;
       live++;
       return malloc(n);
   }
   static void test_free(void *p) {
       if (p) live--;
       free(p);
   }

   struct person { char *name, *city; };

   static struct person *person_new(const char *name, const char *city) {
       struct person *p = test_malloc(sizeof *p);
       if (!p) return NULL;
       *p = (struct person){ test_malloc(strlen(name) + 1), test_malloc(strlen(city) + 1) };
       if (!p->name || !p->city) {
           test_free(p->name);
           test_free(p->city);
           test_free(p);
           return NULL;
       }
       strcpy(p->name, name);
       strcpy(p->city, city);
       return p;
   }

   int main(void) {
       for (int n = 0; ; n++) {
           countdown = n;
           struct person *p = person_new("Ann", "Kyiv");
           printf("fail at %d: %s, live %d\n", n, p ? "created" : "NULL", live);
           if (!p) continue;
           test_free(p->name);
           test_free(p->city);
           test_free(p);
           return live;
       }
   }
   ```

   ```text
   ▶ fail at 0: NULL, live 0
   ▶ fail at 1: NULL, live 0
   ▶ fail at 2: NULL, live 0
   ▶ fail at 3: created, live 3
   ```
   Цей прийом зветься впровадженням відмов. SQLite так перевіряє **кожен** `malloc` у своєму коді.

8. Великі й безглузді розміри (від'ємне число, що стало `size_t`) відхиляються завжди; ліміти контейнера й `ulimit` діють; у вбудованих системах overcommit немає. І перевірка документує намір.

9. Функція на C не має таблиць прибирання для розкручування стека: ресурси не звільняться, а без `-fexceptions` програма завершиться. Тому колбек, переданий бібліотеці на C, мусить ловити все в себе.
