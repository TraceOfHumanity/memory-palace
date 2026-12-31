# C: рядки

У C немає типу «рядок». Рядок — це масив `char`, у якому після останнього символу стоїть нульовий байт `'\0'` (NUL-термінатор). Усі функції роботи з рядками (`strlen`, `strcpy`, `printf("%s")`) просто йдуть по байтах до `'\0'`. Довжина ніде не зберігається, межі буфера ніхто не перевіряє, а змінювати рядковий літерал не можна. Звідси — переповнення буферів, забутий термінатор і повільні `strlen` у циклах. Ця нотатка — про представлення рядків, літерали, функції `<string.h>` і їхні пастки, безпечне копіювання і форматування, перетворення рядків на числа і `<ctype.h>`.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [08-arrays.md](08-arrays.md), [07-pointers.md](07-pointers.md), [10-dynamic-memory.md](10-dynamic-memory.md), [17-input-output.md](17-input-output.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Рядок = масив `char` + `'\0'`

```text
char s[] = "cat";

індекс:   0    1    2    3
         ┌────┬────┬────┬────┐
         │'c' │'a' │'t' │'\0'│
         └────┴────┴────┴────┘
```

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "cat";
    char t[] = {'d', 'o', 'g', '\0'};
    char u[8] = "hi";
    printf("%s %s %s\n", s, t, u);
    printf("%zu %zu\n", sizeof s, strlen(s));
    printf("%zu %zu\n", sizeof u, strlen(u));
    printf("%d %d\n", s[3], u[5]);
    return 0;
}
```

```text
▶ cat dog hi
▶ 4 3
▶ 8 2
▶ 0 0
```

- `sizeof` — розмір **масиву** (з термінатором і невикористаним місцем), `strlen` — кількість символів **до** `'\0'`.
- `char u[8] = "hi"` — решта 5 байтів заповнена нулями.
- Масив символів без `'\0'` — не рядок, і передавати його в `printf("%s")` чи `strlen` — UB:

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char raw[3] = {'a', 'b', 'c'};
    printf("%zu\n", strlen(raw));
    return 0;
}
```

```text
💥 рядок 6: AddressSanitizer: stack-buffer-overflow
```

Особливий випадок: `char x[3] = "abc";` — у C дозволено (термінатор просто не вміщується і відкидається), у C++ — помилка. Отримаємо масив без `'\0'`.

## 2. Рядкові літерали

`"hello"` — **рядковий літерал**: безіменний статичний масив `char[6]`, що живе весь час роботи програми. Змінювати його — UB: на сучасних системах літерали лежать у пам'яті лише для читання, і запис призводить до падіння.

```c
#include <stdio.h>

int main(void) {
    char arr[] = "hello";
    const char *ptr = "hello";
    arr[0] = 'J';
    printf("%s %s\n", arr, ptr);
    printf("%zu %zu\n", sizeof arr, sizeof ptr);
    printf("%c %c\n", "xyz"[1], *("xyz" + 2));
    return 0;
}
```

```text
⚠ рядок 9: adding 'int' to a string does not append to the string [-Wstring-plus-int]
▶ Jello hello
▶ 6 8
▶ y z
```

| | `char arr[] = "hello";` | `const char *ptr = "hello";` |
|---|---|---|
| що створено | власний масив з 6 байтів (копія) | вказівник на статичний літерал |
| змінювати символи | можна | не можна (UB) |
| `sizeof` | 6 | 8 (розмір вказівника) |
| перевісити на інший рядок | ні | так |

Літерал — масив, тому його можна індексувати (`"xyz"[1]`) і додавати до нього ціле (`"xyz" + 2` — вказівник на `'z'`). Clang попереджає про другий запис, бо новачки інколи очікують, що `+` склеює рядок з числом.

Чому `const char *`: тип літерала в C — `char[N]` (без `const`, з історичних причин), тому `char *p = "hi"; p[0] = 'H';` компілюється. `const` змушує компілятор ловити таку помилку:

```c
#include <stdio.h>

int main(void) {
    char *p = "literal";
    printf("%c\n", p[0]);
    p[0] = 'L';
    printf("%s\n", p);
    return 0;
}
```

```text
💥 програму вбито сигналом SIGBUS
```

Програма впала з `SIGBUS` під час запису (на Linux — `SIGSEGV`), друге `printf` не виконалось. З `const char *p` це була б помилка компіляції.

**Склеювання літералів.** Сусідні літерали компілятор з'єднує в один: `"abc" "def"` — це `"abcdef"`. Так розбивають довгі рядки:

```c
#include <stdio.h>

int main(void) {
    const char *msg = "first part, "
                      "second part, "
                      "third";
    printf("%s\n", msg);
    printf("tab:[\t] quote:[\"] backslash:[\\] hex:[\x41] oct:[\101]\n");
    return 0;
}
```

```text
▶ first part, second part, third
▶ tab:[	] quote:["] backslash:[\] hex:[A] oct:[A]
```

## 3. `strlen` і обхід рядка

`strlen(s)` рахує символи до `'\0'` — це O(n) прохід, а не зчитування збереженої довжини. Звідси типова помилка продуктивності:

```c
for (size_t i = 0; i < strlen(s); i++)
```

Тут `strlen` викликається на кожній ітерації — квадратична складність. Правильно обчислити довжину один раз або йти до `'\0'`:

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "Hello, World";
    int upper = 0;
    for (const char *p = s; *p; p++) {
        if (*p >= 'A' && *p <= 'Z') upper++;
    }
    size_t n = strlen(s);
    int commas = 0;
    for (size_t i = 0; i < n; i++) commas += s[i] == ',';
    printf("%d %d %zu\n", upper, commas, n);
    return 0;
}
```

```text
▶ 2 1 12
```

## 4. Копіювання і конкатенація

| Функція | Що робить | Небезпека |
|---|---|---|
| `strcpy(dst, src)` | копіює `src` разом з `'\0'` | не знає розміру `dst` — переповнення |
| `strncpy(dst, src, n)` | копіює до `n` байтів | **не** додає `'\0'`, якщо `src` довший; доповнює нулями, якщо коротший |
| `strcat(dst, src)` | дописує `src` у кінець `dst` | переповнення; щоразу шукає кінець `dst` |
| `strncat(dst, src, n)` | дописує не більше `n` символів **і завжди** `'\0'` | `n` — не розмір буфера, а ліміт доданих символів |
| `snprintf(dst, size, "%s", src)` | форматує не більше `size − 1` символів + `'\0'` | повертає потрібну довжину — можна виявити обрізання |
| `memcpy(dst, src, n)` | копіює рівно `n` байтів | термінатор — ваша справа |

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char small[4];
    strcpy(small, "overflow");
    printf("%s\n", small);
    return 0;
}
```

```text
⚠ рядок 6: 'strcpy' will always overflow; destination buffer has size 4, but the source string has length 9 (including NUL byte) [-Wfortify-source]
💥 рядок 6: AddressSanitizer: stack-buffer-overflow
```

`strncpy` — пастка: незважаючи на назву, вона не «безпечний `strcpy`»:

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[5];
    memset(buf, 'X', sizeof buf);
    strncpy(buf, "hello world", sizeof buf);
    printf("%.5s terminated=%d\n", buf, memchr(buf, '\0', sizeof buf) != NULL);
    char pad[8];
    strncpy(pad, "ab", sizeof pad);
    printf("%d %d %d\n", pad[2], pad[5], pad[7]);
    return 0;
}
```

```text
▶ hello terminated=0
▶ 0 0 0
```

Рядок не вмістився — і термінатора немає зовсім. Без явного `buf[sizeof buf - 1] = '\0'` наступний `printf("%s", buf)` читав би за межами масиву.

**Безпечний спосіб — `snprintf`:**

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[8];
    int need = snprintf(buf, sizeof buf, "%s", "hello world");
    printf("[%s] need=%d truncated=%d\n", buf, need, need >= (int)sizeof buf);
    char path[64];
    snprintf(path, sizeof path, "%s/%s.%s", "/tmp", "report", "txt");
    printf("%s\n", path);
    char line[32] = "x=";
    size_t len = strlen(line);
    snprintf(line + len, sizeof line - len, "%d;", 42);
    printf("%s\n", line);
    return 0;
}
```

```text
▶ [hello w] need=11 truncated=1
▶ /tmp/report.txt
▶ x=42;
```

- `snprintf` завжди ставить `'\0'` (якщо `size > 0`) і повертає довжину, яку мав би повний результат. `need >= size` означає, що результат обрізано.
- Дописування в кінець: передати `line + len` і залишок розміру.

Деякі системи мають `strlcpy`/`strlcat` (BSD, macOS, glibc 2.38+) — вони приймають повний розмір буфера і завжди ставлять термінатор. У стандарті C їх немає.

## 5. Порівняння

`==` для рядків порівнює **адреси**, а не вміст. Вміст порівнює `strcmp`:

| Виклик | Результат |
|---|---|
| `strcmp(a, b)` | `< 0`, якщо `a` лексикографічно менше; 0 — якщо рівні; `> 0` — якщо більше |
| `strncmp(a, b, n)` | те саме для перших `n` символів |
| `memcmp(a, b, n)` | порівняння `n` байтів (навіть після `'\0'`) |

Повертається не обов'язково −1/0/1 — лише знак має значення. Порівняння йде за кодами символів як `unsigned char`: великі літери (65–90) менші за малі (97–122).

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char a[] = "apple";
    char b[] = "apple";
    printf("%d %d\n", a == b, strcmp(a, b) == 0);
    printf("%d %d %d\n", strcmp("apple", "banana") < 0, strcmp("Zoo", "apple") < 0, strcmp("app", "apple") < 0);
    printf("%d\n", strncmp("prefix_rest", "prefix", 6) == 0);
    return 0;
}
```

```text
⚠ рядок 7: array comparison always evaluates to false [-Wtautological-compare]
▶ 0 1
▶ 1 1 1
▶ 1
```

`"Zoo" < "apple"`: `'Z'` (90) менше за `'a'` (97). `"app" < "apple"`: на 4-й позиції `'\0'` (0) менше за `'l'`.

## 6. Пошук

| Функція | Що шукає | Повертає |
|---|---|---|
| `strchr(s, c)` | перше входження символу | вказівник або `NULL` |
| `strrchr(s, c)` | останнє входження | вказівник або `NULL` |
| `strstr(s, sub)` | перше входження підрядка | вказівник або `NULL` |
| `strspn(s, set)` | довжина префікса з символів `set` | `size_t` |
| `strcspn(s, set)` | довжина префікса без символів `set` | `size_t` |
| `strpbrk(s, set)` | перший символ з `set` | вказівник або `NULL` |
| `memchr(p, c, n)` | байт у перших `n` байтах | вказівник або `NULL` |

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *path = "/usr/local/bin/clang";
    const char *slash = strrchr(path, '/');
    printf("file: %s\n", slash ? slash + 1 : path);
    const char *dot = strchr("archive.tar.gz", '.');
    printf("ext: %s\n", dot);
    const char *text = "the cat sat";
    const char *hit = strstr(text, "at");
    printf("at index %td\n", hit - text);
    char line[] = "value\n";
    line[strcspn(line, "\n")] = '\0';
    printf("[%s] %zu\n", line, strspn("123abc", "0123456789"));
    return 0;
}
```

```text
▶ file: clang
▶ ext: .tar.gz
▶ at index 5
▶ [value] 3
```

`line[strcspn(line, "\n")] = '\0'` — стандартна ідіома прибрати `\n` в кінці рядка, прочитаного `fgets`. Вона працює і тоді, коли `\n` немає (замінить `'\0'` на `'\0'`).

Позицію знахідки отримують відніманням вказівників: `hit - text`.

## 7. Розбиття: `strtok`

`strtok(s, delims)` розбиває рядок на лексеми, **змінюючи** його (замінює роздільники на `'\0'`). Перший виклик — з рядком, наступні — з `NULL`. Функція зберігає стан у статичній змінній, тому не можна одночасно розбирати два рядки і не можна в багатопотоковому коді; для цього є `strtok_r` (POSIX).

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char csv[] = "red,,green;blue";
    for (char *tok = strtok(csv, ",;"); tok; tok = strtok(NULL, ",;")) printf("[%s] ", tok);
    printf("\n");
    printf("%s|%s\n", csv, csv + 4);
    return 0;
}
```

```text
▶ [red] [green] [blue] 
▶ red|,green
```

- Порожні поля пропущено: два роздільники підряд вважаються одним.
- Вихідний рядок зіпсовано: тепер `csv` — це `"red"`.
- Літерал передати не можна: `strtok("a,b", ",")` — запис у пам'ять лише для читання.

## 8. Символи: `<ctype.h>`

| Функція | Перевіряє / робить |
|---|---|
| `isdigit`, `isalpha`, `isalnum` | цифра, літера, літера або цифра |
| `isspace` | пробіл, `\t`, `\n`, `\v`, `\f`, `\r` |
| `isupper`, `islower`, `ispunct`, `isxdigit`, `isprint` | |
| `toupper`, `tolower` | перетворення регістру |

Аргумент має бути значенням `unsigned char` або `EOF`. Передача від'ємного `char` (байти ≥ 128 при знаковому `char`) — UB. Тому пишуть `isalpha((unsigned char)c)`.

```c
#include <stdio.h>
#include <ctype.h>

int main(void) {
    char s[] = "Hello, World 42!";
    int letters = 0, digits = 0, spaces = 0;
    for (char *p = s; *p; p++) {
        unsigned char c = (unsigned char)*p;
        if (isalpha(c)) letters++;
        else if (isdigit(c)) digits++;
        else if (isspace(c)) spaces++;
        *p = (char)toupper(c);
    }
    printf("%d %d %d %s\n", letters, digits, spaces, s);
    return 0;
}
```

```text
▶ 10 2 2 HELLO, WORLD 42!
```

Функції `<ctype.h>` залежать від локалі і працюють з окремими байтами — для UTF-8 (де кирилична літера займає 2 байти) вони не підходять.

## 9. Рядки і числа

| Функція | Що робить | Помилки |
|---|---|---|
| `atoi(s)`, `atof(s)` | рядок → `int`/`double` | **не повідомляє** про помилки; переповнення — UB |
| `strtol(s, &end, base)` | рядок → `long` | `end` — перший нерозібраний символ; `errno = ERANGE` при переповненні |
| `strtoul`, `strtoll`, `strtod` | аналогічно для інших типів | |
| `sprintf`/`snprintf` | число → рядок | `snprintf` з розміром |

```c
#include <stdio.h>
#include <stdlib.h>
#include <errno.h>

int main(void) {
    printf("%d %d %d\n", atoi("42"), atoi("12abc"), atoi("abc"));
    char *end;
    long v = strtol("  -17 apples", &end, 10);
    printf("%ld [%s]\n", v, end);
    printf("%ld %ld %ld\n", strtol("ff", NULL, 16), strtol("0x1F", NULL, 0), strtol("0755", NULL, 0));
    errno = 0;
    long big = strtol("99999999999999999999", &end, 10);
    printf("%ld %d\n", big, errno == ERANGE);
    double d = strtod("3.5e2xyz", &end);
    printf("%.1f [%s]\n", d, end);
    char buf[16];
    snprintf(buf, sizeof buf, "%d-%05.1f", 7, 3.14159);
    printf("%s\n", buf);
    return 0;
}
```

```text
▶ 42 12 0
▶ -17 [ apples]
▶ 255 31 493
▶ 9223372036854775807 1
▶ 350.0 [xyz]
▶ 7-003.1
```

- `atoi("abc")` = 0 — неможливо відрізнити від справжнього нуля. Для перевірки введення — тільки `strtol`.
- `base = 0` — автовизначення: `0x` — 16-кова, ведучий `0` — 8-кова.
- Повна перевірка: `end != s` (хоч щось розібрано), `*end == '\0'` (немає сміття), `errno != ERANGE` (не переповнення).

## 10. Рядки в динамічній пам'яті

Якщо довжина рядка невідома заздалегідь, пам'ять виділяють динамічно — не забувши **+1 для `'\0'`**:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

char *concat(const char *a, const char *b) {
    size_t la = strlen(a), lb = strlen(b);
    char *r = malloc(la + lb + 1);
    if (!r) return NULL;
    memcpy(r, a, la);
    memcpy(r + la, b, lb + 1);
    return r;
}

int main(void) {
    char *s = concat("foo", "bar");
    char *copy = strdup(s);
    copy[0] = 'F';
    printf("%s %s %zu\n", s, copy, strlen(s));
    free(s);
    free(copy);
    return 0;
}
```

```text
▶ foobar Foobar 6
```

`strdup` (POSIX, стандартна з C23) виділяє копію рядка через `malloc` — її треба звільнити. Детально — у [10-dynamic-memory.md](10-dynamic-memory.md).

## 11. Масиви рядків

```c
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

int cmp_str(const void *a, const void *b) {
    const char *const *x = a;
    const char *const *y = b;
    return strcmp(*x, *y);
}

int main(void) {
    const char *words[] = {"pear", "apple", "fig", "banana"};
    size_t n = sizeof words / sizeof words[0];
    qsort(words, n, sizeof words[0], cmp_str);
    for (size_t i = 0; i < n; i++) printf("%s ", words[i]);
    printf("\n");
    char table[3][6] = {"one", "two", "three"};
    strcpy(table[1], "TWO");
    printf("%s %s %s\n", table[0], table[1], table[2]);
    return 0;
}
```

```text
▶ apple banana fig pear 
▶ one TWO three
```

`qsort` передає компаратору **вказівники на елементи**, а елементи тут — `const char *`. Тому параметр — це вказівник на вказівник, і треба розіменувати перед `strcmp`. Сортуються лише вказівники, самі рядки не рухаються.

## 12. Широкі символи і UTF-8 — коротко

`char` — байт. UTF-8 кодує символи 1–4 байтами: латиниця — 1 байт, кирилиця — 2, емодзі — 4. Тому `strlen("привіт")` = 12, а не 6, і індексація `s[i]` дає байти, а не літери. Для повноцінної роботи з Unicode використовують бібліотеки (ICU) або `wchar_t`/`<wchar.h>` і функції `mbstowcs`, `mbrtowc`. У C11 є типи `char16_t`/`char32_t` і літерали `u"…"`, `U"…"`, у C23 — `u8"…"` з типом `char8_t`.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "привіт";
    int chars = 0;
    for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
        if ((*p & 0xC0) != 0x80) chars++;
    }
    printf("%zu %d\n", strlen(s), chars);
    return 0;
}
```

```text
▶ 12 6
```

Байти-продовження UTF-8 мають вигляд `10xxxxxx`; рахуючи лише інші байти, отримуємо кількість кодових точок.

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Байти до нуля** | рядок — будь-яка адреса, з якої йдуть байти до першого `'\0'`; функції не знають нічого іншого |
| **Буфер і вміст** | масив — це місткість (буфер), рядок у ньому — вміст; `sizeof` — місткість, `strlen` — вміст |
| **Договір про термінатор** | кожна функція, що створює рядок, зобов'язана поставити `'\0'`; кожна, що читає, покладається на нього |
| **Вказівник = вікно в рядок** | `s + k` — теж рядок (суфікс); `strchr` повертає «вікно» з місця знахідки |

**Ключовий приклад:** чому `strncpy(dst, src, sizeof dst)` небезпечний, а `snprintf` — ні.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    struct {
        char name[4];
        char next[8];
    } rec;
    strcpy(rec.next, "SECRET");
    strncpy(rec.name, "Alexander", sizeof rec.name);
    printf("%s\n", rec.name);
    snprintf(rec.name, sizeof rec.name, "%s", "Alexander");
    printf("%s\n", rec.name);
    return 0;
}
```

```text
▶ AlexSECRET
▶ Ale
```

1. **Байти до нуля.** Після `strncpy` у `name` лежать `A l e x` без `'\0'`. `printf("%s")` пішов далі і прочитав сусіднє поле `next` — надрукував `AlexSECRET`. Це витік даних, і формально UB.
2. **Буфер і вміст.** `strncpy` заповнює буфер до місткості, але не гарантує, що вміст є рядком. `snprintf` розглядає `size` як місткість і резервує байт під термінатор: вміст `Ale` + `'\0'`.
3. **Договір.** `strncpy` створювалась для полів фіксованої ширини в записах Unix, де термінатор не потрібен; вона не виконує договору про `'\0'`. `snprintf` виконує завжди.
4. **Вікно.** Для `printf` рядок — лише адреса `rec.name`. Межі поля структури їй невідомі, тож вікно «розтягнулось» на наступне поле.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `char *p = "lit"; p[0] = 'L';` | падіння (запис у read-only) | `const char *` або масив `char p[] = "lit"` |
| `malloc(strlen(s))` | бракує байта на `'\0'` | `malloc(strlen(s) + 1)` |
| `strcpy`/`strcat` без перевірки розміру | переповнення буфера | `snprintf`, перевірка довжин |
| `strncpy` як «безпечний strcpy» | немає термінатора | `snprintf` або явний `'\0'` |
| `s1 == s2` | порівнює адреси | `strcmp(s1, s2) == 0` |
| `strcmp(a, b) == 1` | результат — довільне додатне | `strcmp(a, b) > 0` |
| `strlen` в умові циклу | O(n²) | обчислити один раз або йти до `'\0'` |
| `atoi` для введення користувача | помилки не видно | `strtol` з перевіркою `end` і `errno` |
| `strtok` на літералі або в двох місцях одночасно | падіння / зламаний стан | копія рядка, `strtok_r` |
| `isalpha(c)` для `char` з байтом ≥ 128 | UB | `isalpha((unsigned char)c)` |
| `sizeof p` для `char *p` | 8, а не довжина | `strlen(p)` |

## Шпаргалка

```c
char buf[64];
snprintf(buf, sizeof buf, "%s-%d", name, id);
size_t n = strlen(s);
if (strcmp(a, b) == 0) { }
char *dot = strrchr(path, '.');
line[strcspn(line, "\n")] = '\0';
char *end;
errno = 0;
long v = strtol(s, &end, 10);
int ok = end != s && *end == '\0' && errno != ERANGE;
char *copy = malloc(strlen(s) + 1);
memcpy(copy, s, strlen(s) + 1);
isdigit((unsigned char)c);
```

- Рядок закінчується `'\0'`; `sizeof` — місткість, `strlen` — довжина.
- Літерали не змінювати; вказівник на літерал — `const char *`.
- Копіювати/форматувати — `snprintf`; виділяти — `strlen + 1`.
- Порівнювати — `strcmp`, а не `==`.
- Числа — `strtol`/`strtod`, а не `atoi`.

---

## Задачі для закріплення

### Рівень 1. Представлення

**1.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char a[10] = "four";
    char b[] = "four";
    printf("%zu %zu %zu %zu\n", sizeof a, strlen(a), sizeof b, strlen(b));
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "hello world";
    s[5] = '\0';
    printf("%s %zu %s\n", s, strlen(s), s + 6);
    return 0;
}
```

**3.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "a\0bc";
    printf("%zu %zu %s %s\n", sizeof s, strlen(s), s, s + 2);
    return 0;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    printf("%zu %zu %zu\n", strlen("tab\there"), sizeof("\n"), strlen("\x41\x42"));
    return 0;
}
```

**5.** Що скаже компілятор?

```c
#include <stdio.h>

int main(void) {
    char s[3] = "abc";
    char t[2] = "abc";
    printf("%c\n", s[2]);
    return 0;
}
```

**6.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    const char *msg = "split " "into " "parts";
    printf("%s|%c|%s\n", msg, msg[6], msg + 11);
    return 0;
}
```

**7.** Що станеться з програмою?

```c
#include <stdio.h>

int main(void) {
    char *s = "const?";
    s[5] = '!';
    printf("%s\n", s);
    return 0;
}
```

**8.** Що скаже компілятор?

```c
int main(void) {
    const char *s = "text";
    s[0] = 'T';
    return 0;
}
```

**9.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "hello";
    s[0] = 'J';
    s[4] = '\0';
    printf("%s %zu %zu\n", s, strlen(s), sizeof s);
    return 0;
}
```

### Рівень 2. Копіювання і конкатенація

**10.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[20] = "abc";
    strcat(buf, "def");
    strcat(buf, "!");
    char copy[20];
    strcpy(copy, buf + 2);
    printf("%s %s %zu\n", buf, copy, strlen(copy));
    return 0;
}
```

**11.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[8] = "1234567";
    strcat(buf, "8");
    printf("%s\n", buf);
    return 0;
}
```

**12.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[6];
    strncpy(buf, "abcdefgh", sizeof buf - 1);
    buf[sizeof buf - 1] = '\0';
    printf("[%s]\n", buf);
    return 0;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char buf[6];
    int r1 = snprintf(buf, sizeof buf, "%d", 12345);
    printf("%s %d\n", buf, r1);
    int r2 = snprintf(buf, sizeof buf, "%d", 1234567);
    printf("%s %d %d\n", buf, r2, r2 >= (int)sizeof buf);
    return 0;
}
```

**14.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[12] = "ab";
    strncat(buf, "cdefghijklmnop", sizeof buf - strlen(buf) - 1);
    printf("%s %zu\n", buf, strlen(buf));
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char out[32];
    size_t pos = 0;
    const char *parts[] = {"one", "two", "three"};
    for (int i = 0; i < 3; i++) {
        pos += snprintf(out + pos, sizeof out - pos, i ? ",%s" : "%s", parts[i]);
    }
    printf("%s %zu\n", out, pos);
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "abcdef";
    memmove(s + 1, s, 3);
    printf("%s\n", s);
    char t[] = "abcdef";
    memcpy(t, t + 3, 3);
    printf("%s\n", t);
    return 0;
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[16];
    const char *a = "key", *b = "value";
    size_t la = strlen(a);
    memcpy(buf, a, la);
    buf[la] = '=';
    memcpy(buf + la + 1, b, strlen(b) + 1);
    printf("%s %zu\n", buf, strlen(buf));
    return 0;
}
```

### Рівень 3. Порівняння і пошук

**18.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    printf("%d %d %d %d\n", strcmp("abc", "abd") < 0, strcmp("b", "abc") > 0, strcmp("", "a") < 0, strcmp("A", "a") < 0);
    return 0;
}
```

**19.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char a[] = "same";
    char b[] = "same";
    const char *c = a;
    printf("%d %d %d\n", a == b, a == c, strcmp(a, b) == 0);
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "mississippi";
    const char *first = strchr(s, 's');
    const char *last = strrchr(s, 's');
    const char *sub = strstr(s, "ssip");
    printf("%td %td %td %s\n", first - s, last - s, sub - s, strchr(s, 'z') ? "found" : "null");
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    printf("%zu %zu %zu\n", strspn("  \tindent", " \t"), strcspn("key=value", "=:"), strcspn("noseparator", "=:"));
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int count(const char *s, const char *sub) {
    int n = 0;
    size_t len = strlen(sub);
    for (const char *p = strstr(s, sub); p; p = strstr(p + len, sub)) n++;
    return n;
}

int main(void) {
    printf("%d %d %d\n", count("abababa", "aba"), count("aaaa", "aa"), count("xyz", "q"));
    return 0;
}
```

**23.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char line[] = "data\r\n";
    line[strcspn(line, "\r\n")] = '\0';
    printf("[%s] %zu\n", line, strlen(line));
    return 0;
}
```

**24.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *file = "photo.backup.jpeg";
    const char *dot = strrchr(file, '.');
    int is_jpeg = dot && (strcmp(dot, ".jpg") == 0 || strcmp(dot, ".jpeg") == 0);
    printf("%s %d %d\n", dot, is_jpeg, strncmp(file, "photo", 5) == 0);
    return 0;
}
```

**25.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    printf("%d %d %d\n", strncmp("apple", "apricot", 2) == 0, strncmp("apple", "apricot", 3) == 0, strncmp("ab", "abc", 5) < 0);
    return 0;
}
```

### Рівень 4. `strtok`, `ctype`, числа

**26.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "  alpha  beta\tgamma  ";
    int n = 0;
    for (char *t = strtok(s, " \t"); t; t = strtok(NULL, " \t")) {
        printf("%s.", t);
        n++;
    }
    printf(" %d\n", n);
    return 0;
}
```

**27.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char s[] = "a=1;b=2";
    char *first = strtok(s, ";");
    char *second = strtok(NULL, ";");
    printf("%s %s %s\n", first, second, s);
    return 0;
}
```

**28.** Що виведе програма?

```c
#include <stdio.h>
#include <ctype.h>

int main(void) {
    const char *s = "Ab3 _x!";
    for (const char *p = s; *p; p++) {
        unsigned char c = (unsigned char)*p;
        putchar(isalpha(c) ? 'L' : isdigit(c) ? 'D' : isspace(c) ? 'S' : 'O');
    }
    putchar('\n');
    return 0;
}
```

**29.** Що виведе програма?

```c
#include <stdio.h>
#include <ctype.h>

int main(void) {
    char s[] = "hello wORLD from c";
    int start = 1;
    for (char *p = s; *p; p++) {
        unsigned char c = (unsigned char)*p;
        *p = (char)(start ? toupper(c) : tolower(c));
        start = isspace(c);
    }
    printf("%s\n", s);
    return 0;
}
```

**30.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    printf("%d %d %d %d\n", atoi(" 12"), atoi("-7x"), atoi("x7"), atoi("3.9"));
    printf("%.2f %.2f\n", atof("2.5e1"), atof("abc"));
    return 0;
}
```

**31.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *end;
    printf("%ld ", strtol("101", NULL, 2));
    printf("%ld ", strtol("z", NULL, 36));
    printf("%ld ", strtol("0x10", NULL, 16));
    printf("%ld ", strtol("010", NULL, 0));
    long v = strtol("12.5", &end, 10);
    printf("%ld [%s]\n", v, end);
    return 0;
}
```

**32.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    const char *s = "10 20 30 x";
    char *end;
    long sum = 0;
    for (const char *p = s;; p = end) {
        long v = strtol(p, &end, 10);
        if (end == p) break;
        sum += v;
    }
    printf("%ld [%s]\n", sum, end);
    return 0;
}
```

**33.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char buf[32];
    sprintf(buf, "%04d|%-5s|%x", 42, "ab", 255);
    printf("%s\n", buf);
    int n = 0;
    sscanf("12 apples 3.5", "%d %*s %n", &n, &n);
    printf("%d\n", n);
    return 0;
}
```

**34.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 0, y = 0;
    char name[8];
    int got = sscanf("x=10,y=20 name=bob", "x=%d,y=%d name=%7s", &x, &y, name);
    printf("%d %d %d %s\n", got, x, y, name);
    int got2 = sscanf("x=oops", "x=%d", &x);
    printf("%d %d\n", got2, x);
    return 0;
}
```

### Рівень 5. Динамічні рядки і масиви рядків

**35.** Що повідомить санітайзер?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    const char *src = "hello";
    char *copy = malloc(strlen(src));
    strcpy(copy, src);
    printf("%s\n", copy);
    free(copy);
    return 0;
}
```

**36.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

char *repeat(const char *s, int times) {
    size_t len = strlen(s);
    char *r = malloc(len * times + 1);
    if (!r) return NULL;
    for (int i = 0; i < times; i++) memcpy(r + i * len, s, len);
    r[len * times] = '\0';
    return r;
}

int main(void) {
    char *a = repeat("ab", 3);
    char *b = repeat("x", 0);
    printf("[%s] [%s]\n", a, b);
    free(a);
    free(b);
    return 0;
}
```

**37.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *words[] = {"delta", "alpha", "charlie", "bravo"};
    const char *best = words[0];
    for (int i = 1; i < 4; i++) {
        if (strcmp(words[i], best) < 0) best = words[i];
    }
    printf("%s %zu\n", best, sizeof words / sizeof words[0]);
    return 0;
}
```

**38.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int by_len(const void *a, const void *b) {
    size_t la = strlen(*(const char *const *)a);
    size_t lb = strlen(*(const char *const *)b);
    return (la > lb) - (la < lb);
}

int main(void) {
    const char *w[] = {"ccc", "a", "dddd", "bb"};
    qsort(w, 4, sizeof w[0], by_len);
    for (int i = 0; i < 4; i++) printf("%s ", w[i]);
    printf("\n");
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "їжак";
    printf("%zu %d\n", strlen(s), (unsigned char)s[0]);
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    const char *orig = "template";
    char *copy = strdup(orig);
    copy[0] = 'T';
    copy[4] = '\0';
    printf("%s %s %zu\n", orig, copy, strlen(copy));
    free(copy);
    return 0;
}
```

### Рівень 6. Розуміння

**41.** Чому в C довжина рядка не зберігається разом з рядком і які наслідки цього рішення?

**42.** Чим відрізняються `char s[] = "abc";` і `char *s = "abc";`?

**43.** Чому `strncpy` не є безпечною заміною `strcpy`?

**44.** Чому для перевірки введення використовують `strtol`, а не `atoi`?

### Рівень 7. Напишіть самі

**45.** Напишіть функцію `void str_reverse(char *s)`, що розвертає рядок на місці.

**46.** Напишіть функцію `int is_palindrome(const char *s)`, що ігнорує регістр і всі символи, крім літер і цифр.

**47.** Напишіть функцію `char *trim(char *s)`, що прибирає пробільні символи з кінця рядка на місці і повертає вказівник на перший непробільний символ.

**48.** Напишіть функцію `int parse_long(const char *s, long *out)`, що повертає 1 і записує число, лише якщо весь рядок — коректне ціле число в межах `long` (дозволені пробіли на початку), інакше 0.

**49.** Напишіть функцію `char *join(const char **parts, int n, const char *sep)`, що повертає новий рядок у купі, де частини з'єднано роздільником.

**50.** Напишіть функцію `int count_words(const char *s)`, що рахує слова, розділені будь-якими пробільними символами.

### Відповіді

1. `10 4 5 4`
2. `hello 5 world`
3. `5 1 a bc`
4. `8 2 2`
5. Попередження в рядку 4: `initializer-string for character array is too long, array size is 3 but initializer has size 4 (including the null terminating character); did you mean to use the 'nonstring' attribute? [-Wunterminated-string-initialization]`; попередження в рядку 5: `initializer-string for char array is too long [-Wexcess-initializers]`; попередження в рядку 5: `unused variable 't' [-Wunused-variable]`; вивід `c`. `char s[3] = "abc"` у C дозволено: термінатор просто не вміщується, і `s` — не рядок; clang 21 попереджає про це і пропонує атрибут `nonstring`, якщо так задумано. Для `t` зайвий навіть символ `'c'`.
6. `split into parts|i|parts`
7. Програма падає з сигналом SIGBUS. Рядковий літерал лежить у пам'яті лише для читання; запис — UB, тут програма падає. Компілятор не попередив, бо тип літерала — `char[7]`, без `const`.
8. Помилка компіляції в рядку 3: `read-only variable is not assignable`
9. `Jell 4 6`
10. `abcdef! cdef! 5`
11. Під санітайзером в рядку 6: `AddressSanitizer: stack-buffer-overflow`. `buf` вже має 7 символів і `'\0'`; дописаний символ і новий термінатор потребують 9 байтів.
12. `[abcde]`. Правильне використання `strncpy`: скопіювати не більше `size − 1` і поставити термінатор вручну.
13. Вивід:

   ```text
   12345 5
   12345 7 1
   ```

14. `abcdefghijk 11`. Третій аргумент `strncat` — скільки символів максимум дописати, а не розмір буфера; правильний ліміт — вільне місце мінус байт під `'\0'`.
15. `one,two,three 13`
16. Вивід:

   ```text
   aabcef
   defdef
   ```
   `memmove` коректно скопіювала області, що перекриваються. Для `memcpy` області не перекриваються (`t[0..2]` і `t[3..5]`), тому вона тут теж коректна.
17. `key=value 9`. `memcpy` не знає про рядки: термінатор скопійовано лише разом з `b` (довжина + 1).
18. `1 1 1 1`
19. Попередження в рядку 8: `array comparison always evaluates to false [-Wtautological-compare]`; вивід `0 1 1`
20. `2 6 5 null`
21. `3 3 11`
22. `2 2 0`. Пошук продовжується після кінця знайденого входження, тому входження не перекриваються.
23. `[data] 4`
24. `.jpeg 1 1`
25. `1 0 1`
26. `alpha.beta.gamma. 3`
27. `a=1 b=2 a=1`
28. `LLDSOLO`
29. `Hello World From C`
30. Вивід:

   ```text
   12 -7 0 3
   25.00 0.00
   ```

31. `5 35 16 8 12 [.5]`
32. `60 [ x]`. Цикл розбирає числа одне за одним, просуваючись на `end`; на `x` нічого не розібрано (`end == p`).
33. Вивід:

   ```text
   0042|ab   |ff
   10
   ```
   `%*s` читає слово і відкидає його, `%n` записує кількість уже прочитаних символів (10) — останнім записом в `n`.
34. Вивід:

   ```text
   3 10 20 bob
   0 10
   ```
   `sscanf` повертає кількість успішно заповнених змінних; при невдачі змінна не змінюється. `%7s` обмежує запис 7 символами плюс `'\0'`.
35. Під санітайзером в рядку 8: `AddressSanitizer: heap-buffer-overflow`
36. `[ababab] []`
37. `alpha 4`
38. `a bb ccc dddd `. `(la > lb) - (la < lb)` — ідіома порівняння без переповнення; віднімання `la - lb` для `size_t` дало б величезне додатне число замість від'ємного.
39. `8 209`. У UTF-8 кожна з чотирьох кириличних літер займає 2 байти; перший байт `ї` — 0xD1 (209).
40. `template Temp 4`
41. Рішення з часів PDP-11: один байт-термінатор економніший за поле довжини і дозволяє будь-яку довжину, а будь-який суфікс `s + k` — теж рядок без копіювання. Наслідки: `strlen` — O(n); функції не знають розміру буфера — переповнення буферів; рядок не може містити байт 0 (бінарні дані потребують окремої довжини); забутий термінатор призводить до читання за межами.
42. Перше створює власний масив з 4 байтів, ініціалізований копією літерала: символи можна змінювати, `sizeof s` = 4, `s` не можна перевісити. Друге створює вказівник на статичний літерал: змінювати символи — UB (пам'ять лише для читання), `sizeof s` = 8, вказівник можна перевісити. Для другого правильно писати `const char *`.
43. Якщо джерело має `n` або більше символів, `strncpy` не записує `'\0'`, і результат — не рядок; наступне читання як рядка вийде за межі. Крім того, якщо джерело коротше, вона доповнює весь залишок буфера нулями — зайва робота. Безпечніше — `snprintf(dst, size, "%s", src)` (завжди термінує і повідомляє про обрізання) або `strncpy` з ручним `dst[size-1] = '\0'`.
44. `atoi` не повідомляє про помилки: для `"abc"` повертає 0, що не відрізнити від `"0"`, для `"12abc"` мовчки повертає 12, а переповнення — UB. `strtol` повертає через `endptr`, де закінчився розбір (видно і відсутність числа, і сміття після), а при переповненні повертає `LONG_MAX`/`LONG_MIN` і встановлює `errno = ERANGE`.
45. Один з розв'язків:

   ```c
   #include <string.h>
   
   void str_reverse(char *s) {
       size_t n = strlen(s);
       if (n < 2) return;
       for (size_t i = 0, j = n - 1; i < j; i++, j--) {
           char t = s[i];
           s[i] = s[j];
           s[j] = t;
       }
   }
   ```

46. Один з розв'язків:

   ```c
   #include <ctype.h>
   #include <string.h>
   
   int is_palindrome(const char *s) {
       size_t n = strlen(s);
       if (n == 0) return 1;
       size_t i = 0, j = n - 1;
       while (i < j) {
           unsigned char a = (unsigned char)s[i], b = (unsigned char)s[j];
           if (!isalnum(a)) { i++; continue; }
           if (!isalnum(b)) { j--; continue; }
           if (tolower(a) != tolower(b)) return 0;
           i++;
           j--;
       }
       return 1;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <ctype.h>
   #include <string.h>
   
   char *trim(char *s) {
       while (isspace((unsigned char)*s)) s++;
       char *end = s + strlen(s);
       while (end > s && isspace((unsigned char)end[-1])) end--;
       *end = '\0';
       return s;
   }
   ```

48. Один з розв'язків:

   ```c
   #include <errno.h>
   #include <stdlib.h>
   
   int parse_long(const char *s, long *out) {
       char *end;
       errno = 0;
       long v = strtol(s, &end, 10);
       if (end == s || *end != '\0' || errno == ERANGE) return 0;
       *out = v;
       return 1;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <stdlib.h>
   #include <string.h>
   
   char *join(const char **parts, int n, const char *sep) {
       size_t seplen = strlen(sep), total = 1;
       for (int i = 0; i < n; i++) total += strlen(parts[i]) + (i ? seplen : 0);
       char *r = malloc(total);
       if (!r) return NULL;
       char *p = r;
       for (int i = 0; i < n; i++) {
           if (i) {
               memcpy(p, sep, seplen);
               p += seplen;
           }
           size_t len = strlen(parts[i]);
           memcpy(p, parts[i], len);
           p += len;
       }
       *p = '\0';
       return r;
   }
   ```

50. Один з розв'язків:

   ```c
   #include <ctype.h>
   
   int count_words(const char *s) {
       int n = 0, in_word = 0;
       for (; *s; s++) {
           if (isspace((unsigned char)*s)) in_word = 0;
           else if (!in_word) {
               in_word = 1;
               n++;
           }
       }
       return n;
   }
   ```

