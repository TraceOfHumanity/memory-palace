# C: тести, фаззинг і налагодження

Код на C ламається тихо: зіпсує сусідній байт і впаде через годину. Тому інструменти тут важливіші, ніж у мовах із перевірками. Нотатка про ланцюжок, який робить C терпимим: тест, санітайзер, покриття, випадковий ввід, налагоджувач — і про те, як шукати помилку, коли ви її не розумієте.

Пов'язані нотатки: [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md), [18-undefined-behavior.md](18-undefined-behavior.md), [13-preprocessor.md](13-preprocessor.md), [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md), [[17 Налагодження в lldb]].

---

## 1. Тести без бібліотек

Двадцять рядків замінюють бібліотеку:

`check.h`

```c
#include <stdio.h>
#include <string.h>

static int checks, failures;

#define CHECK(cond) do {                                                    \
    checks++;                                                               \
    if (!(cond)) {                                                          \
        failures++;                                                         \
        printf("%s:%d: failed: %s\n", __FILE__, __LINE__, #cond);           \
    }                                                                       \
} while (0)

#define CHECK_INT(actual, expected) do {                                    \
    long long a_ = (actual), e_ = (expected);                               \
    checks++;                                                               \
    if (a_ != e_) {                                                         \
        failures++;                                                         \
        printf("%s:%d: %s = %lld, expected %lld\n", __FILE__, __LINE__, #actual, a_, e_); \
    }                                                                       \
} while (0)

static int report(void) {
    printf("%d checks, %d failed\n", checks, failures);
    return failures != 0;
}
```

```c
#include <ctype.h>
#include "check.h"

static int count_words(const char *s) {
    int n = 0;
    for (; *s; s++) n += !isspace((unsigned char)*s) && (s[1] == '\0' || s[1] == ' ');
    return n;
}

int main(void) {
    CHECK_INT(count_words(""), 0);
    CHECK_INT(count_words("one"), 1);
    CHECK_INT(count_words("  two  words "), 2);
    CHECK_INT(count_words("tab\tseparated"), 2);
    CHECK(count_words("x") > 0);
    return report();
}
```

```text
▶ main.c:14: count_words("tab\tseparated") = 1, expected 2
▶ 5 checks, 1 failed
↩ код виходу 1
```

Макрос, а не функція, бо потрібні `__LINE__` і `#cond` **місця виклику**. Програма тестів повертає ненульовий код — цього досить для `make test` і CI. І відразу корисно: тест знайшов, що табуляцію забули.

## 2. Межі й порожнечі

Помилки живуть на краях. Для кожної функції спитайте:

- нуль елементів, один, рівно місткість, на один більше;
- порожній рядок; рядок без `'\0'` там, де дають довжину;
- `INT_MIN`, `INT_MAX`, `SIZE_MAX`;
- перший і останній елементи; ключ, якого немає;
- та сама адреса двічі (`copy(a, a)`).

## 3. Санітайзери — частина тесту

Тест без санітайзера перевіряє лише результат. З ним — ще й **як** його отримано:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static char *duplicate(const char *s) {
    char *copy = malloc(strlen(s));
    if (copy) strcpy(copy, s);
    return copy;
}

int main(void) {
    char *s = duplicate("hello");
    puts(s && !strcmp(s, "hello") ? "test passed" : "test failed");
    free(s);
    return 0;
}
```

```text
💥 рядок 7: AddressSanitizer: heap-buffer-overflow
```

Без санітайзера ви побачили б «test passed»: зайвий байт потрапив у запас алокатора.

| Прапорець | Ловить | Ціна |
|---|---|---|
| `address` | межі, `free`, після `free` | ×2 |
| `undefined` | переповнення, зсуви, `NULL`, вирівнювання | мала |
| `thread` | гонки | ×5–15, окрема збірка |
| `memory` (Linux, clang) | читання неініціалізованого | ×3 |

Valgrind знаходить схоже без перекомпіляції, але в 20–50 разів повільніше; на macOS з ARM не працює.

## 4. Покриття: чого тести не торкнулись

`grade.c`

```c
#include <stdio.h>

static const char *grade(int score) {
    if (score < 0) {
        return "invalid";
    }
    if (score >= 90) return "A";
    return "B";
}

int main(void) {
    puts(grade(95));
    puts(grade(50));
    return 0;
}
```

```sh
clang -fprofile-instr-generate -fcoverage-mapping grade.c -o grade
LLVM_PROFILE_FILE=g.raw ./grade
xcrun llvm-profdata merge g.raw -o g.data
xcrun llvm-cov show ./grade -instr-profile=g.data --use-color=0 | head -10
```

```text
$ clang -fprofile-instr-generate -fcoverage-mapping grade.c -o grade
$ LLVM_PROFILE_FILE=g.raw ./grade
A
B
$ xcrun llvm-profdata merge g.raw -o g.data
$ xcrun llvm-cov show ./grade -instr-profile=g.data --use-color=0 | head -10
    1|       |#include <stdio.h>
    2|       |
    3|      2|static const char *grade(int score) {
    4|      2|    if (score < 0) {
    5|      0|        return "invalid";
    6|      0|    }
    7|      2|    if (score >= 90) return "A";
    8|      1|    return "B";
    9|      2|}
   10|       |
```

Число ліворуч від `|` — скільки разів виконано. Нуль біля `"invalid"`: від'ємних оцінок ніхто не перевіряв. Покриття каже, що **точно не** перевірено. Навпаки не діє: виконаний рядок не означає перевірений.

## 5. Фаззинг

Людина не вигадає вводу, який зламає парсер. Машина спробує мільйон. libFuzzer змінює вхід і лишає ті зміни, що відкрили **нову гілку** коду, тож швидко пробирається вглиб:

`parse.c`

```c
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static int parse_name(const uint8_t *d, size_t n) {
    char name[8];
    if (n < 3 || d[0] != 'N' || d[1] != ':') return -1;
    size_t len = d[2];
    if (len > n - 3) return -1;
    memcpy(name, d + 3, len);
    return name[0];
}

static volatile int sink;

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size) {
    sink = parse_name(data, size);
    return 0;
}
```

```sh
/opt/homebrew/opt/llvm/bin/clang -g -O1 -fsanitize=fuzzer,address parse.c -o fuzz
./fuzz -seed=1 -runs=2000000 2>&1 | grep -E "ERROR|parse.c|written to" | sed "s/0x[0-9a-f]*/ADDR/g;s/crash-.*/crash-file/;s/==[0-9]*==//" | cut -c1-110 | head -2
```

```text
$ /opt/homebrew/opt/llvm/bin/clang -g -O1 -fsanitize=fuzzer,address parse.c -o fuzz
$ ./fuzz -seed=1 -runs=2000000 2>&1 | grep -E "ERROR|parse.c|written to" | sed "s/0x[0-9a-f]*/ADDR/g;s/crash-.*/crash-file/;s/==[0-9]*==//" | cut -c1-110 | head -2
ERROR: AddressSanitizer: stack-buffer-overflow on address ADDR at pc ADDR bp ADDR sp ADDR
    #1 ADDR in parse_name parse.c:11
```

Фаззер сам здогадався про `N:` і про довжину. Помилка: `len` перевірили проти вводу, але не проти `name`. Файл із поганим вводом збережено — додайте його до тестів назавжди.

Apple clang фаззера не має, потрібен clang з LLVM (`brew install llvm`) або Linux. Що фаззити: усе, що читає чужі байти. Що перевіряти, крім падінь: закони на кшталт «записав і прочитав — те саме».

## 6. Налагоджувач за п'ять команд

Збирайте з `-g -O0`. У `lldb` і `gdb` команди майже однакові:

| Дія | lldb / gdb |
|---|---|
| зупинитися на функції, рядку | `b parse`, `b main.c:42` |
| зупинитися **за умови** | `b main.c:42 -c 'i == 100'` / `b main.c:42 if i == 100` |
| далі, у функцію, з функції | `n`, `s`, `finish` |
| де я і як сюди потрапив | `bt` |
| змінні, вираз | `p x`, `p *node`, `frame variable` / `info locals` |
| хто змінив пам'ять | `watchpoint set variable x` / `watch x` |

**Точка спостереження** — найсильніше з цього списку: програма зупиниться саме тоді, коли зміниться байт, який «сам собою» псується.

Після падіння: `lldb -c core ./app` (на Linux `coredumpctl debug`). Програма вже мертва, а `bt` покаже, де вона була.

## 7. Метод

1. **Повторити.** Помилка, яку не можна повторити, не виправлена, а схована.
2. **Зменшити.** Найменший ввід, найменший код. Половина помилок знаходиться тут.
3. **Припустити одне** і придумати дослід, що це **спростує**.
4. **Ділити навпіл:** `git bisect` по історії, друк посередині — по коду.
5. Знайшли — напишіть тест, що падає, **потім** правте.

```sh
git bisect start HEAD v1.0
git bisect run ./test.sh
```

Перша думка новачка «це компілятор» майже завжди хибна. Зате «у мене UB» — часто правильна.

## Ключовий приклад: сума, що інколи хибна

```c
int sum(const int *a, int n) {
    int total;
    for (int i = 0; i < n; i++) total += a[i];
    return total;
}
```

Тест проходить, у випуску — дурниці.

**Спосіб 1 — дивитися на код.** `total` без початкового значення. Око легко ковзає повз: програма ж працювала.

**Спосіб 2 — попросити компілятор.**

```c
#include <stdio.h>

static int sum(const int *a, int n) {
    int total;
    for (int i = 0; i < n; i++) total += a[i];
    return total;
}

int main(void) {
    int a[] = {1, 2, 3};
    return sum(a, 3) == 123456;
}
```

```text
⚠ рядок 5: variable 'total' is uninitialized when used here [-Wuninitialized]
```

**Спосіб 3 — інструмент під час роботи.** `-fsanitize=memory` на Linux або Valgrind назвуть рядок. ASan і UBSan тут **мовчать**: межі дотримано.

**Урок:** спершу найдешевше: попередження безкоштовні, санітайзер коштує перезапуску, налагоджувач — вашого часу. Рухайтеся в цьому порядку.

## Кілька способів зрозуміти

- **Сито.** Кожен інструмент має свої дірки. Кладуть кілька одне під одне.
- **Детектив.** Не «хто мені не подобається», а «хто міг це зробити» — і перевірка алібі.
- **Страхувальна сітка.** Тест цінний не тоді, коли його пишуть, а через рік, коли хтось змінює код.

## Передбачте

1. Помилка зникає, коли додати `printf`. Що це?

*Міркування:* UB або гонка: друк змінив розташування стека чи час. Беріть санітайзери, а не ще один `printf`.

2. 100 % покриття. Чи знайдено переповнення `a + b`?

*Міркування:* ні. Рядок виконано з малими числами.

3. Чому `assert` лишають увімкненим у тестах, але часто вимикають у випуску?

*Міркування:* він коштує часу й валить програму. Проте багато хто лишає дешеві: краще впасти, ніж псувати дані.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Налагоджувати `-O2` | змінні «оптимізовано», рядки стрибають | `-O0 -g` або `-Og` |
| Тести без санітайзерів | «passed» із зіпсованою пам'яттю | окрема ціль `make check` |
| Правити навмання | дві помилки замість однієї | одна зміна — один дослід |
| Тест залежить від попереднього | падає лише в іншому порядку | кожен сам готує дані |
| Не зберегти ввід фаззера | помилка повернеться | у теку `corpus/` |

## Шпаргалка

- `CHECK` з `__LINE__` і `#cond`; код виходу для CI.
- `-g -O0 -fsanitize=address,undefined` — типова збірка розробника.
- Покриття показує **непротестоване**.
- Фаззер — на все, що читає чужі байти.
- Повторити → зменшити → припустити → розділити навпіл → тест.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Яким інструментом: а) пам'ять росте щогодини; б) лічильник із двох потоків дає різне; в) парсер картинок з інтернету; г) `x << 40` для `int`?

**2.** Чому `CHECK` загорнуто в `do { … } while (0)`?

### Рівень 2. Знайти

**3.** Що знайде санітайзер і де справжня причина?

```c
#include <stdio.h>
#include <stdlib.h>

struct user { char *name; };

int main(void) {
    struct user *u = malloc(sizeof *u);
    if (!u) return 1;
    u->name = NULL;
    free(u);
    if (u->name == NULL) puts("no name");
    return 0;
}
```

**4.** Функція `int clamp(int x, int lo, int hi)`. Назвіть шість перевірок.

### Рівень 3. Написати

**5.** Перевірте свій двійковий пошук на **всіх** малих входах, порівнявши з простим перебором.

**6.** Напишіть перевірку властивості для сортування: випадкові масиви, результат упорядкований і має ту саму суму; у разі невдачі надрукуйте зерно.

**7.** Порівняйте сам текст виводу: підмініть потік, у який пише функція, буфером у пам'яті.

### Рівень 4. Глибше

**8.** Тест падає раз на сто запусків. План?

**9.** Чому фаззер із покриттям знайде `if (memcmp(d, "MAGIC", 5) == 0)`, хоча вгадати 5 байтів — шанс 1 на трильйон?

### Відповіді

1. а) LeakSanitizer, `leaks` на macOS, Valgrind; б) ThreadSanitizer; в) фаззер з ASan; г) UBSan, а сталу помітить і компілятор.

2. Щоб `if (x) CHECK(y); else …` розібралося як одна інструкція.

3. Результат:

   ```text
   💥 рядок 11: AddressSanitizer: heap-use-after-free
   ```

   Читання після `free`. Повідомлення ASan має три сліди: де прочитано, де звільнено, де взято. Причина зазвичай у другому.

4. Нижче від меж, рівно `lo`, усередині, рівно `hi`, вище, та `lo == hi`. Ще варто вирішити, що означає `lo > hi`: `assert` чи обмін.

5. Один з розв'язків:

   ```c
   #include <stdio.h>

   static int search(const int *a, int n, int x) {
       int lo = 0, hi = n;
       while (lo < hi) {
           int mid = lo + (hi - lo) / 2;
           if (a[mid] < x) lo = mid + 1;
           else hi = mid;
       }
       return lo < n && a[lo] == x ? lo : -1;
   }

   int main(void) {
       int a[8], cases = 0, wrong = 0;
       for (int n = 0; n <= 8; n++) {
           for (int i = 0; i < n; i++) a[i] = i * 2;
           for (int x = -1; x <= 2 * n + 1; x++) {
               int expected = -1;
               for (int i = 0; i < n; i++) if (a[i] == x) expected = i;
               cases++;
               wrong += search(a, n, x) != expected;
           }
       }
       printf("%d cases, %d wrong\n", cases, wrong);
       return wrong != 0;
   }
   ```

   ```text
   ▶ 99 cases, 0 wrong
   ```
   Вичерпний перебір малих входів ловить майже всі помилки на краях.

6. Один з розв'язків:

   ```c
   #include <stdint.h>
   #include <stdio.h>
   #include <stdlib.h>

   static uint32_t next(uint32_t *s) {
       *s ^= *s << 13;
       *s ^= *s >> 17;
       return *s ^= *s << 5;
   }

   static void sort(int *a, int n) {
       for (int i = 1; i < n; i++)
           for (int k = i; k > 0 && a[k] < a[k - 1]; k--) {
               int t = a[k];
               a[k] = a[k - 1];
               a[k - 1] = t;
           }
   }

   int main(void) {
       for (uint32_t seed = 1; seed <= 2000; seed++) {
           uint32_t s = seed;
           int a[32], n = (int)(next(&s) % 33);
           long before = 0, after = 0;
           for (int i = 0; i < n; i++) before += a[i] = (int)(next(&s) % 100);
           sort(a, n);
           int ordered = 1;
           for (int i = 0; i < n; i++) {
               after += a[i];
               if (i && a[i - 1] > a[i]) ordered = 0;
           }
           if (!ordered || before != after) {
               printf("seed %u failed\n", seed);
               return 1;
           }
       }
       puts("2000 arrays ok");
       return 0;
   }
   ```

   ```text
   ▶ 2000 arrays ok
   ```

7. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <stdlib.h>
   #include <string.h>

   static void print_table(FILE *out, int n) {
       for (int i = 1; i <= n; i++) fprintf(out, "%d %d\n", i, i * i);
   }

   int main(void) {
       char *text = NULL;
       size_t size = 0;
       FILE *memory = open_memstream(&text, &size);
       if (!memory) return 1;
       print_table(memory, 2);
       fclose(memory);
       puts(strcmp(text, "1 1\n2 4\n") == 0 ? "same" : "different");
       free(text);
       return 0;
   }
   ```

   ```text
   ▶ same
   ```
   Функція, що приймає `FILE *`, перевіряється без файлів. `open_memstream` — POSIX.

8. Запустити тисячу разів у циклі під ThreadSanitizer і ASan; прибрати випадкове: зерно, час, порядок. Якщо не допомогло — записати виконання (`rr` на Linux) і прокрутити **назад** від падіння.

9. Він бачить самі порівняння (`-fsanitize-coverage=trace-cmp`) і підставляє значення, з яким порівнювали. Без цього допоміг би словник: файл із відомими словами формату.
