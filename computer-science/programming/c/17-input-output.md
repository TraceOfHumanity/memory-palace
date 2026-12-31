# C: введення-виведення і файли

Уся робота з введенням і виведенням у стандартному C іде через **потоки** (`FILE *`) з `<stdio.h>`: три стандартні потоки `stdin`, `stdout`, `stderr` і файли, відкриті `fopen`. Потік ховає за собою буфер і системні виклики операційної системи. Ця нотатка — про форматований вивід `printf` у всіх деталях, введення `scanf` і чому його небезпечно використовувати бездумно, порядкове читання `fgets`/`getline`, посимвольне `getchar`/`putchar`, файли (текстові й двійкові), буферизацію, обробку помилок (`errno`, `perror`, `feof`/`ferror`) і перенаправлення потоків у shell.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [09-strings.md](09-strings.md), [01-c-overview.md](01-c-overview.md), [10-dynamic-memory.md](10-dynamic-memory.md), [11-structs-unions-enums.md](11-structs-unions-enums.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `↩ код виходу` — ненульовий код завершення. Якщо програма читає стандартне введення, вхідні дані вказано поряд. Для команд shell блок містить їхній вивід.

---

## 1. Потоки

| Потік | Що це | Буферизація за замовчуванням |
|---|---|---|
| `stdin` | стандартне введення (клавіатура або перенаправлений файл) | повна або порядкова |
| `stdout` | стандартний вивід (термінал або файл/канал) | **порядкова** для термінала, **повна** для файлу/каналу |
| `stderr` | стандартний потік помилок | **без буфера** |

Потік — об'єкт типу `FILE` (непрозорий тип, див. [11-structs-unions-enums.md](11-structs-unions-enums.md) §11), з яким працюють лише через вказівник `FILE *` і функції бібліотеки. Усередині — буфер, позиція у файлі, прапорці помилки і кінця файлу, дескриптор ОС.

Кожен потік у shell можна перенаправити:

Файл `streams.c`:

```c
#include <stdio.h>

int main(void) {
    printf("result line\n");
    fprintf(stderr, "diagnostic line\n");
    return 0;
}
```

```sh
clang streams.c -o streams
./streams > out.txt
cat out.txt
./streams 2> err.txt
cat err.txt
./streams 2>&1 | wc -l | tr -d ' '
```

```text
$ clang streams.c -o streams
$ ./streams > out.txt
diagnostic line
$ cat out.txt
result line
$ ./streams 2> err.txt
result line
$ cat err.txt
diagnostic line
$ ./streams 2>&1 | wc -l | tr -d ' '
2
```

`>` перенаправляє `stdout`, `2>` — `stderr`, `2>&1` — `stderr` туди ж, куди `stdout`. Тому результат пишуть у `stdout`, а діагностику — у `stderr`.

## 2. Форматований вивід: `printf`

```c
int printf(const char *format, ...);
int fprintf(FILE *stream, const char *format, ...);
int snprintf(char *buf, size_t size, const char *format, ...);
```

Повертають кількість виведених символів (для `snprintf` — скільки було б виведено), або від'ємне значення при помилці.

Загальна форма специфікатора: `%[прапорці][ширина][.точність][довжина]перетворення`.

| Перетворення | Тип аргументу | Приклад |
|---|---|---|
| `d`, `i` | `int` | `-42` |
| `u`, `x`, `X`, `o` | `unsigned` | `42`, `2a`, `2A`, `52` |
| `c` | `int` (символ) | `A` |
| `s` | `char *` | `text` |
| `f`, `F` | `double` | `3.140000` |
| `e`, `E` | `double` | `3.140000e+00` |
| `g`, `G` | `double` (коротший з `f`/`e`) | `3.14` |
| `a` | `double` (16-кова) | `0x1.91eb851eb851fp+1` |
| `p` | `void *` | `0x16f…` |
| `n` | `int *` (записати кількість виведених символів) | |
| `%` | — | `%` |

| Модифікатор довжини | Тип |
|---|---|
| `hh` | `char` (`%hhd`, `%hhu`) |
| `h` | `short` |
| `l` | `long`, а для `%lf` у `printf` — те саме, що `%f` |
| `ll` | `long long` |
| `z` | `size_t` (`%zu`) |
| `t` | `ptrdiff_t` (`%td`) |
| `j` | `intmax_t` |
| `L` | `long double` (`%Lf`) |

| Прапорець | Значення |
|---|---|
| `-` | вирівняти вліво |
| `+` | завжди друкувати знак |
| пробіл | пробіл замість `+` |
| `0` | доповнити нулями |
| `#` | альтернативна форма: `0x` для `%x`, `0` для `%o`, крапка для `%g` |

```c
#include <stdio.h>
#include <stddef.h>

int main(void) {
    printf("[%6d][%-6d][%+d][% d][%06d]\n", 42, 42, 42, 42, -42);
    printf("[%x][%#X][%#o][%5.3d]\n", 3054, 3054, 8, 7);
    printf("[%8.3f][%-8.2e][%g][%g][%#g]\n", 3.14159, 31415.9, 0.0001, 1e-5, 2.0);
    printf("[%.3s][%10s][%-10s|]\n", "abcdef", "right", "left");
    printf("[%*d][%-*.*f]\n", 5, 9, 8, 2, 2.71828);
    printf("[%c%c%c][%%][%zu][%td]\n", 'C', 'L', 'I', sizeof(long), (ptrdiff_t)-3);
    int n = printf("12345\n");
    printf("%d\n", n);
    return 0;
}
```

```text
▶ [    42][42    ][+42][ 42][-00042]
▶ [bee][0XBEE][010][  007]
▶ [   3.142][3.14e+04][0.0001][1e-05][2.00000]
▶ [abc][     right][left      |]
▶ [    9][2.72    ]
▶ [CLI][%][8][-3]
▶ 12345
▶ 6
```

- `%.3s` — не більше 3 символів рядка; `%5.3d` — мінімум 3 цифри, ширина 5.
- `*` замість числа — ширина/точність з аргументу.
- `printf` повертає кількість символів (6, з `\n`).

**Небезпека:** формат мусить точно відповідати типам аргументів (UB інакше), а **формат ніколи не має походити від користувача**: `printf(user_input)` — вразливість форматного рядка (`%n` дозволяє записувати в пам'ять). Правильно — `printf("%s", user_input)` або `fputs`.

```c
#include <stdio.h>

int main(void) {
    const char *user = "100%sure";
    printf("%s\n", user);
    printf(user);
    printf("\n");
    return 0;
}
```

```text
⚠ рядок 6: format string is not a string literal (potentially insecure) [-Wformat-security]
▶ 100%sure
▶ 100100%sureure
```

Компілятор попередив, а `printf` сприйняв `%s` у даних як специфікатор і прочитав неіснуючий аргумент.

### 2.1. Порядкові і символьні функції виводу

| Функція | Що робить |
|---|---|
| `puts(s)` | рядок + `\n` у `stdout` |
| `fputs(s, f)` | рядок **без** `\n` |
| `putchar(c)`, `fputc(c, f)` | один символ |

Вони не розбирають формат — швидші і безпечні для довільних рядків.

## 3. Форматоване введення: `scanf`

```c
int scanf(const char *format, ...);
int fscanf(FILE *f, const char *format, ...);
int sscanf(const char *str, const char *format, ...);
```

Повертають **кількість успішно заповнених змінних**, або `EOF`, якщо введення скінчилося до першого перетворення. Аргументи — **адреси** змінних.

| Специфікатор | Тип аргументу | Що читає |
|---|---|---|
| `%d` | `int *` | ціле, пропускаючи пробільні символи |
| `%ld`, `%lld`, `%u`, `%zu` | відповідні вказівники | |
| `%f`, `%e`, `%g` | **`float *`** | дробове |
| `%lf` | **`double *`** | дробове (у `scanf` `%f` і `%lf` — різні!) |
| `%s` | `char *` | слово до пробільного символу; **обов'язково з шириною**: `%31s` |
| `%c` | `char *` | один символ **без** пропуску пробілів (`" %c"` — з пропуском) |
| `%[abc]`, `%[^\n]` | `char *` | набір символів / усе, крім `\n` |
| `%*d` | — | прочитати і відкинути |
| `%n` | `int *` | скільки символів прочитано |

```c
#include <stdio.h>

int main(void) {
    int a, b;
    double d;
    char word[8];
    int got = scanf("%d %lf %7s", &a, &d, word);
    printf("got=%d a=%d d=%.1f word=%s\n", got, a, d, word);
    got = scanf("%d", &b);
    printf("got=%d b=%d\n", got, b);
    char rest[8];
    got = scanf("%7s", rest);
    printf("got=%d rest=%s\n", got, rest);
    got = scanf("%d", &b);
    printf("got=%d\n", got);
    return 0;
}
```

```text
▶ got=3 a=42 d=3.5 word=hello
▶ got=1 b=7
▶ got=1 rest=x
▶ got=-1
```

Вхід: `42 3.5 hello 7x`. Друге `scanf("%d")` прочитало `7` і зупинилось перед `x`; `x` лишився у потоці і дістався наступному `%7s`; останній виклик повернув `EOF` (−1) — введення скінчилося.

### 3.1. Пастки `scanf`

1. **Не перевіряти результат.** Якщо користувач ввів не число, змінна лишається неініціалізованою, а «погані» символи — у потоці, і цикл `while (scanf("%d", &x) != EOF)` стає нескінченним.
2. **`%s` без ширини** — переповнення буфера, як `gets`.
3. **`%c` після числа** читає `\n`, що лишився після попереднього введення. Рішення — пробіл у форматі: `" %c"`.
4. **`%f` для `double`** — запис 4 байтів у 8-байтову змінну.
5. **Змішування `scanf` і `fgets`** — `fgets` отримує залишок рядка (`\n`) після `scanf`.

```c
#include <stdio.h>

int main(void) {
    int n;
    char c1, c2;
    scanf("%d", &n);
    scanf("%c", &c1);
    printf("n=%d c1=%d\n", n, c1);
    scanf(" %c", &c2);
    printf("c2=%c\n", c2);
    return 0;
}
```

```text
▶ n=5 c1=10
▶ c2=Y
```

`c1` отримав `\n` (код 10), що лишився після `5`. Пробіл перед `%c` пропускає всі пробільні символи.

**Надійний підхід до введення:** читати рядок цілком (`fgets`/`getline`), а потім розбирати його (`sscanf`, `strtol`) і перевіряти:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>

int parse_int_line(const char *line, int *out) {
    char *end;
    errno = 0;
    long v = strtol(line, &end, 10);
    if (end == line) return 0;
    while (*end == ' ' || *end == '\n') end++;
    if (*end != '\0' || errno == ERANGE || v < -1000000 || v > 1000000) return 0;
    *out = (int)v;
    return 1;
}

int main(void) {
    char line[64];
    while (fgets(line, sizeof line, stdin)) {
        int v;
        line[strcspn(line, "\n")] = '\0';
        if (parse_int_line(line, &v)) printf("ok %d\n", v);
        else printf("bad '%s'\n", line);
    }
    return 0;
}
```

```text
▶ ok 12
▶ bad 'abc'
▶ bad '7 extra'
▶ ok -3
```

## 4. Читання рядків: `fgets` і `getline`

`fgets(buf, size, f)` читає до `size − 1` символів, **включно з `\n`**, якщо рядок вмістився, і завжди ставить `'\0'`. Повертає `buf` або `NULL` при кінці файлу чи помилці.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[10];
    int calls = 0;
    while (fgets(buf, sizeof buf, stdin)) {
        calls++;
        size_t len = strlen(buf);
        int complete = len > 0 && buf[len - 1] == '\n';
        if (complete) buf[len - 1] = '\0';
        printf("[%s]%s\n", buf, complete ? "" : " ...");
    }
    printf("calls=%d\n", calls);
    return 0;
}
```

```text
▶ [short]
▶ [this line] ...
▶ [ is longe] ...
▶ [r than th] ...
▶ [e buffer]
▶ [end]
▶ calls=6
```

Довгий рядок прочитано частинами по 9 символів; ознака того, що рядок не вмістився, — відсутність `\n` в кінці.

**`gets`** — функція без розміру буфера, з якої почалася ціла епоха атак переповнення. Її видалено з C11; ніколи не використовуйте.

**`getline`** (POSIX) сама виділяє і збільшує буфер, тож читає рядок будь-якої довжини:

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *line = NULL;
    size_t cap = 0;
    ssize_t len;
    while ((len = getline(&line, &cap, stdin)) != -1) {
        printf("%zd: %s", len, line);
    }
    free(line);
    return 0;
}
```

```text
▶ 6: first
▶ 31: a much much longer second line
```

Буфер, який виділила `getline`, звільняє викликач — один раз після циклу.

## 5. Посимвольне введення: `getchar`

`getchar()` / `fgetc(f)` повертають наступний байт як `unsigned char`, перетворений на `int`, або `EOF`. Результат треба зберігати в **`int`** (див. [03-data-types.md](03-data-types.md) §2.4).

```c
#include <stdio.h>
#include <ctype.h>

int main(void) {
    int c;
    long chars = 0, lines = 0, upper = 0;
    while ((c = getchar()) != EOF) {
        chars++;
        if (c == '\n') lines++;
        if (isupper(c)) upper++;
        putchar(toupper(c));
    }
    printf("%ld %ld %ld\n", chars, lines, upper);
    return 0;
}
```

```text
▶ HELLO, WORLD!
▶ SECOND LINE
▶ 26 2 3
```

`ungetc(c, f)` повертає один символ назад у потік — корисно в лексерах («зазирнути» на символ вперед).

## 6. Файли

```c
FILE *fopen(const char *path, const char *mode);
int fclose(FILE *f);
```

| Режим | Значення | Якщо файлу немає | Якщо є |
|---|---|---|---|
| `"r"` | читання | помилка (`NULL`) | читати з початку |
| `"w"` | запис | створити | **обрізати до нуля** |
| `"a"` | дописування | створити | писати в кінець |
| `"r+"` | читання і запис | помилка | з початку, без обрізання |
| `"w+"` | читання і запис | створити | обрізати |
| `"a+"` | читання і дописування | створити | читання будь-де, запис у кінець |
| `"x"` (C11, з `w`) | `"wx"` — ексклюзивне створення | створити | **помилка** |
| `"b"` | двійковий режим (`"rb"`, `"wb"`) | | на POSIX без різниці; на Windows вимикає перетворення `\r\n` |

**Обов'язково** перевіряти результат `fopen` і закривати файл `fclose` (вона скидає буфер; без неї останні дані можуть не потрапити у файл).

```c
#include <stdio.h>
#include <string.h>
#include <errno.h>

int main(void) {
    FILE *f = fopen("notes.txt", "w");
    if (!f) {
        perror("fopen");
        return 1;
    }
    fprintf(f, "line %d\n", 1);
    fputs("line 2\n", f);
    fclose(f);

    f = fopen("notes.txt", "a");
    fprintf(f, "line %d\n", 3);
    fclose(f);

    f = fopen("notes.txt", "r");
    char buf[32];
    while (fgets(buf, sizeof buf, f)) printf("> %s", buf);
    fclose(f);

    FILE *missing = fopen("no/such/file.txt", "r");
    if (!missing) printf("error: %s (ENOENT: %d)\n", strerror(errno), errno == ENOENT);
    return 0;
}
```

```text
▶ > line 1
▶ > line 2
▶ > line 3
▶ error: No such file or directory (ENOENT: 1)
```

- `perror("fopen")` друкує в `stderr` повідомлення на кшталт `fopen: No such file or directory`.
- `strerror(errno)` повертає текст помилки; `errno` — код останньої помилки з `<errno.h>` (тут `ENOENT`).

### 6.1. Двійкові файли: `fread`, `fwrite`

```c
size_t fread(void *ptr, size_t size, size_t n, FILE *f);
size_t fwrite(const void *ptr, size_t size, size_t n, FILE *f);
```

Читають/пишуть `n` елементів по `size` байтів **як є**, без форматування; повертають кількість **повних елементів**.

```c
#include <stdio.h>
#include <stdint.h>

typedef struct {
    uint32_t id;
    float score;
} Record;

int main(void) {
    Record out[3] = {{1, 9.5f}, {2, 7.25f}, {3, 8.0f}};
    FILE *f = fopen("data.bin", "wb");
    size_t w = fwrite(out, sizeof out[0], 3, f);
    fclose(f);

    Record in[5];
    f = fopen("data.bin", "rb");
    size_t r = fread(in, sizeof in[0], 5, f);
    printf("written=%zu read=%zu eof=%d\n", w, r, feof(f) != 0);
    fseek(f, 0, SEEK_END);
    long size = ftell(f);
    fseek(f, (long)sizeof(Record), SEEK_SET);
    Record second;
    fread(&second, sizeof second, 1, f);
    fclose(f);
    printf("size=%ld second={%u, %.2f} last={%u, %.2f}\n", size, second.id, second.score, in[2].id, in[2].score);
    return 0;
}
```

```text
▶ written=3 read=3 eof=1
▶ size=24 second={2, 7.25} last={3, 8.00}
```

- Просили 5 записів — прочитано 3, бо файл закінчився.
- `fseek(f, зсув, звідки)` — переміститися (`SEEK_SET` — від початку, `SEEK_CUR` — від поточної позиції, `SEEK_END` — від кінця); `ftell` — поточна позиція; `rewind(f)` — на початок.
- Двійковий формат залежить від платформи: порядку байтів, розміру типів, вирівнювання структур. Для переносних файлів пишуть поля окремо у фіксованому порядку байтів.

### 6.2. Кінець файлу і помилки: `feof`, `ferror`

`feof(f)` стає істинним **лише після** спроби прочитати за кінцем файлу. Тому класична помилка — цикл `while (!feof(f))`:

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("three.txt", "w");
    fputs("a\nb\nc\n", f);
    fclose(f);

    f = fopen("three.txt", "r");
    char buf[16];
    int wrong = 0;
    while (!feof(f)) {
        fgets(buf, sizeof buf, f);
        wrong++;
    }
    rewind(f);
    int right = 0;
    while (fgets(buf, sizeof buf, f)) right++;
    printf("wrong=%d right=%d error=%d\n", wrong, right, ferror(f) != 0);
    fclose(f);
    return 0;
}
```

```text
▶ wrong=4 right=3 error=0
```

Неправильний цикл виконався 4 рази: після третього рядка кінець ще не «помічено», четвертий `fgets` повернув `NULL` (а `buf` лишився зі старим значенням). Правильно — перевіряти результат функції читання, а після циклу `ferror` відрізняє помилку від нормального кінця.

## 7. Буферизація

Потоки накопичують дані в буфері й передають їх ОС великими порціями — системні виклики дорогі.

| Режим | Коли дані йдуть в ОС | Хто |
|---|---|---|
| повна буферизація | буфер заповнено, `fflush`, `fclose`, завершення | файли, `stdout` у файл/канал |
| порядкова | на `\n`, а також перед читанням з `stdin` | `stdout` у терміналі |
| без буфера | одразу | `stderr` |

Наслідки:

- якщо програма падає, дані в буфері `stdout` губляться (`abort`, сигнал) — для налагоджувального виводу використовують `stderr` або `fflush(stdout)`;
- порядок рядків `stdout` і `stderr` у спільному виводі може «перемішатися»;
- `setvbuf(f, buf, режим, розмір)` змінює режим: `_IOFBF`, `_IOLBF`, `_IONBF`.

Файл `order.c`:

```c
#include <stdio.h>

int main(void) {
    printf("1 stdout\n");
    fprintf(stderr, "2 stderr\n");
    printf("3 stdout\n");
    return 0;
}
```

```sh
clang order.c -o order
./order 2>&1 | cat
```

```text
$ clang order.c -o order
$ ./order 2>&1 | cat
2 stderr
1 stdout
3 stdout
```

Через канал `stdout` буферизований повністю: обидва рядки `stdout` вийшли лише при завершенні, після `stderr`. У терміналі порядок був би 1, 2, 3.

## 8. Робота з файлами у стилі Unix

Програми-фільтри читають `stdin` і пишуть `stdout`, а файли беруть з аргументів, якщо вони є:

Файл `mycat.c`:

```c
#include <stdio.h>
#include <string.h>
#include <errno.h>

static int copy(FILE *in, FILE *out) {
    char buf[4096];
    size_t n;
    while ((n = fread(buf, 1, sizeof buf, in)) > 0) {
        if (fwrite(buf, 1, n, out) != n) return -1;
    }
    return ferror(in) ? -1 : 0;
}

int main(int argc, char *argv[]) {
    int status = 0;
    if (argc == 1) return copy(stdin, stdout) == 0 ? 0 : 1;
    for (int i = 1; i < argc; i++) {
        FILE *f = fopen(argv[i], "rb");
        if (!f) {
            fprintf(stderr, "mycat: %s: %s\n", argv[i], strerror(errno));
            status = 1;
            continue;
        }
        if (copy(f, stdout) != 0) status = 1;
        fclose(f);
    }
    return status;
}
```

```sh
clang -Wall mycat.c -o mycat
printf 'alpha\n' > a.txt
printf 'beta\n' > b.txt
./mycat a.txt b.txt
echo piped | ./mycat
./mycat a.txt missing.txt; echo "status=$?"
```

```text
$ clang -Wall mycat.c -o mycat
$ printf 'alpha\n' > a.txt
$ printf 'beta\n' > b.txt
$ ./mycat a.txt b.txt
alpha
beta
$ echo piped | ./mycat
piped
$ ./mycat a.txt missing.txt; echo "status=$?"
mycat: missing.txt: No such file or directory
alpha
status=1
```

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Конвеєр з буфером** | потік — черга байтів з буфером між програмою і ОС; `printf` кладе в буфер, ОС отримує пізніше |
| **Форматний рядок як міні-програма** | `printf`/`scanf` інтерпретують формат під час виконання і беруть аргументи по черзі, не знаючи їхніх типів |
| **Курсор у файлі** | у потоку є позиція; читання і запис її зсувають, `fseek` переставляє; кінець файлу «помічається» лише при спробі читати далі |
| **Три канали процесу** | 0 — `stdin`, 1 — `stdout`, 2 — `stderr`; shell з'єднує їх з терміналом, файлами або іншими програмами |

**Ключовий приклад:** чому `scanf("%d")` у циклі з поганим введенням зависає, і як правильно.

```c
#include <stdio.h>

int main(void) {
    int x, sum = 0, attempts = 0, rc;
    while ((rc = scanf("%d", &x)) != EOF && attempts < 6) {
        attempts++;
        if (rc == 1) sum += x;
        else {
            int c = getchar();
            printf("skipped '%c' ", c);
        }
    }
    printf("sum=%d attempts=%d\n", sum, attempts);
    return 0;
}
```

```text
▶ skipped 'x' sum=60 attempts=4
```

1. **Конвеєр.** У буфері `stdin` лежить `10 20 x 30\n`. `scanf("%d")` двічі забирає числа; на `x` він не може почати число і **не забирає** `x` з буфера.
2. **Форматний рядок.** `%d` пропускає пробіли, потім вимагає цифру або знак. Невдача — результат 0, змінна не змінена, символ лишається.
3. **Курсор.** Курсор потоку застряг перед `x`. Якби ми просто викликали `scanf` знову, він знову повернув би 0 — нескінченний цикл (тут обмежений лічильником). `getchar()` зсуває курсор на один символ, і далі читається `30`.
4. **Канали.** Ті самі дані можна подати з файлу (`./app < input.txt`) або іншої програми — програма не знає джерела, бачить лише потік. Надійніше читати рядками (`fgets`) і розбирати `strtol` — тоді погане введення не «застрягає» в потоці.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `printf(user_string)` | вразливість форматного рядка | `printf("%s", s)`, `fputs` |
| Невідповідність специфікатора типу | UB, сміття | `%zu`, `%ld`, `%lf` у `scanf`; `-Wformat` |
| `scanf` без перевірки результату | неініціалізовані змінні, нескінченні цикли | `if (scanf(...) == N)`; краще `fgets` + `sscanf`/`strtol` |
| `%s` без ширини | переповнення буфера | `%31s` для `char[32]` |
| `%f` для `double` у `scanf` | неправильний запис | `%lf` |
| `" %c"` забутий пробіл | `%c` читає залишковий `\n` | пробіл перед `%c` |
| `gets` | переповнення, видалена з C11 | `fgets`, `getline` |
| `char c = getchar()` | EOF не розпізнається | `int c` |
| `while (!feof(f))` | зайва ітерація зі старими даними | перевіряти результат `fgets`/`fread` |
| Не перевіряти `fopen` | розіменування `NULL` | `if (!f) { perror(...); }` |
| Не закривати файл | втрата даних з буфера, витік дескрипторів | `fclose` на всіх шляхах |
| `"w"` замість `"a"` | файл обрізано | правильний режим, `"wx"` для «не перезаписувати» |
| Налагоджувальний `printf` перед падінням | рядок не видно (буфер) | `fprintf(stderr, …)` або `fflush` |
| Запис структур `fwrite` як формат файлу | непереносно (порядок байтів, padding) | серіалізація полів |

## Шпаргалка

```c
printf("%5d|%-5s|%.2f|%zu|%p\n", i, s, d, n, (void *)p);
fprintf(stderr, "error: %s\n", strerror(errno));
char line[256];
while (fgets(line, sizeof line, stdin)) {
    line[strcspn(line, "\n")] = '\0';
}
int c;
while ((c = getchar()) != EOF) { }
FILE *f = fopen(path, "r");
if (!f) { perror(path); return 1; }
size_t n = fread(buf, 1, sizeof buf, f);
if (ferror(f)) { }
fclose(f);
```

- `stdout` — результат, `stderr` — діагностика; `>`, `2>`, `2>&1`, `|`, `<`.
- `printf` повертає кількість символів; `scanf` — кількість заповнених змінних або `EOF`.
- `scanf`: адреси, ширина для `%s`, `%lf` для `double`, `" %c"`.
- `fgets` зберігає `\n`; `getline` виділяє пам'ять сама.
- Кінець файлу — за результатом читання; `feof`/`ferror` — після.
- `fclose` скидає буфер; `fflush` — вручну.

---

## Задачі для закріплення

### Рівень 1. `printf`

**1.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("[%4d][%-4d][%04d][%+d]\n", 7, 7, 7, 7);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("[%.2f][%8.1f][%-8.3f][%.0f]\n", 2.345, 2.345, 2.345, 2.345);
    return 0;
}
```

**3.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("[%x][%X][%#x][%o][%#o][%08x]\n", 255, 255, 255, 8, 8, 0xBEEF);
    return 0;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("[%s][%.2s][%6s][%-6s]\n", "code", "code", "code", "code");
    return 0;
}
```

**5.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    printf("[%g][%g][%g][%e]\n", 100000.0, 1000000.0, 0.00012, 0.00012);
    return 0;
}
```

**6.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int width = 7, prec = 3;
    printf("[%*d][%.*f][%*.*s]\n", width, 42, prec, 3.14159, width, prec, "abcdef");
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = printf("abc");
    int b = printf("%d\n", -12);
    printf("%d %d\n", a, b);
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>
#include <stddef.h>
#include <stdint.h>
#include <inttypes.h>

int main(void) {
    size_t s = 10;
    long l = -5;
    long long ll = 1LL << 40;
    uint64_t u = 7;
    printf("%zu %ld %lld %" PRIu64 " %hhd\n", s, l, ll, u, (signed char)200);
    return 0;
}
```

**9.** Що скаже компілятор?

```c
#include <stdio.h>

int main(void) {
    long big = 10;
    size_t n = 3;
    printf("%d %d\n", big, n);
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int count = 0;
    printf("hello%n world\n", &count);
    printf("%d\n", count);
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char buf[20];
    int n = snprintf(buf, sizeof buf, "%s=%05.1f%%", "rate", 7.25);
    puts(buf);
    fputs("no newline", stdout);
    putchar('!');
    putchar('\n');
    printf("%d\n", n);
    return 0;
}
```

### Рівень 2. `scanf` і `sscanf`

**12.** Що виведе програма, якщо на вхід подано `3 4.5 abc`?

```c
#include <stdio.h>

int main(void) {
    int n;
    double d;
    char s[8];
    int r = scanf("%d%lf%7s", &n, &d, s);
    printf("%d %d %.2f %s\n", r, n, d, s);
    return 0;
}
```

**13.** Що виведе програма, якщо на вхід подано `12 abc`?

```c
#include <stdio.h>

int main(void) {
    int a = -1, b = -1;
    int r = scanf("%d %d", &a, &b);
    printf("%d %d %d\n", r, a, b);
    return 0;
}
```

**14.** Що виведе програма на порожньому введенні?

```c
#include <stdio.h>

int main(void) {
    int x = 99;
    int r = scanf("%d", &x);
    printf("%d %d %d\n", r, r == EOF, x);
    return 0;
}
```

**15.** Що виведе програма, якщо на вхід подано `2025-12-04`?

```c
#include <stdio.h>

int main(void) {
    int y, m, d;
    if (scanf("%d-%d-%d", &y, &m, &d) == 3) printf("%02d.%02d.%d\n", d, m, y);
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char name[16], city[16];
    int age;
    int r = sscanf("Ivan,31,Lviv", "%15[^,],%d,%15s", name, &age, city);
    printf("%d %s %d %s\n", r, name, age, city);
    return 0;
}
```

**17.** Що виведе програма, якщо на вхід подано `7` і на наступному рядку `q`?

```c
#include <stdio.h>

int main(void) {
    int n;
    char c;
    scanf("%d", &n);
    scanf("%c", &c);
    printf("%d [%d]\n", n, c);
    return 0;
}
```

**18.** Що виведе програма для того самого введення, але з `" %c"`?

```c
#include <stdio.h>

int main(void) {
    int n;
    char c;
    scanf("%d", &n);
    scanf(" %c", &c);
    printf("%d [%c]\n", n, c);
    return 0;
}
```

**19.** Що скаже компілятор?

```c
#include <stdio.h>

int main(void) {
    double d;
    int n;
    scanf("%f", &d);
    scanf("%d", n);
    return 0;
}
```

**20.** Що виведе програма, якщо на вхід подано `1 2 three 4`?

```c
#include <stdio.h>

int main(void) {
    int x, sum = 0, n = 0;
    while (scanf("%d", &x) == 1) {
        sum += x;
        n++;
    }
    char word[16];
    scanf("%15s", word);
    printf("%d %d %s\n", n, sum, word);
    return 0;
}
```

**21.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int h, m;
    char rest[16] = "";
    int r1 = sscanf("09:45 am", "%d:%d %15s", &h, &m, rest);
    int r2 = sscanf("9h45", "%d:%d", &h, &m);
    printf("%d %d:%02d %s | %d %d\n", r1, h, m, rest, r2, h);
    return 0;
}
```

### Рівень 3. Рядки і символи

**22.** Що виведе програма, якщо на вхід подано два рядки `alpha` і `beta`?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char buf[16];
    while (fgets(buf, sizeof buf, stdin)) printf("%zu:%s", strlen(buf), buf);
    return 0;
}
```

**23.** Що виведе програма, якщо на вхід подано `abcdefghij`?

```c
#include <stdio.h>

int main(void) {
    char buf[4];
    int n = 0;
    while (fgets(buf, sizeof buf, stdin)) {
        printf("[%s]", buf[0] == '\n' ? "\\n" : buf);
        n++;
    }
    printf(" %d\n", n);
    return 0;
}
```

**24.** Що виведе програма, якщо на вхід подано `hello world`?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char line[32];
    if (fgets(line, sizeof line, stdin)) {
        line[strcspn(line, "\n")] = '\0';
        printf("[%s] %zu\n", line, strlen(line));
    }
    return 0;
}
```

**25.** Що виведе програма, якщо на вхід подано `a b  c`?

```c
#include <stdio.h>

int main(void) {
    int c, spaces = 0, total = 0;
    while ((c = getchar()) != EOF) {
        total++;
        if (c == ' ') spaces++;
    }
    printf("%d %d\n", spaces, total);
    return 0;
}
```

**26.** Що виведе програма, якщо на вхід подано `abc`?

```c
#include <stdio.h>

int main(void) {
    int c = getchar();
    ungetc(c, stdin);
    int again = getchar();
    int next = getchar();
    printf("%c %c %c\n", c, again, next);
    return 0;
}
```

**27.** Що виведе програма, якщо на вхід подано `one` і `two three` на двох рядках?

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *line = NULL;
    size_t cap = 0;
    ssize_t len;
    int n = 0;
    while ((len = getline(&line, &cap, stdin)) > 0) {
        n++;
        printf("%d:%zd ", n, len);
    }
    printf("cap>=%d\n", cap >= 10);
    free(line);
    return 0;
}
```

**28.** Чому `gets` видалено зі стандарту, а `fgets` — ні?

**29.** Що виведе програма, якщо на вхід подано `Kyiv`?

```c
#include <stdio.h>

int main(void) {
    char city[4];
    if (scanf("%3s", city) == 1) printf("[%s]\n", city);
    int c = getchar();
    printf("%c\n", c);
    return 0;
}
```

### Рівень 4. Файли

**30.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("t.txt", "w");
    fputs("first\n", f);
    fclose(f);
    f = fopen("t.txt", "w");
    fputs("second\n", f);
    fclose(f);
    f = fopen("t.txt", "a");
    fputs("third\n", f);
    fclose(f);
    char buf[16];
    f = fopen("t.txt", "r");
    while (fgets(buf, sizeof buf, f)) printf("%s", buf);
    fclose(f);
    return 0;
}
```

**31.** Що виведе програма?

```c
#include <stdio.h>
#include <errno.h>
#include <string.h>

int main(void) {
    FILE *f = fopen("/definitely/not/here.txt", "r");
    printf("%d %d %s\n", f == NULL, errno == ENOENT, strerror(ENOENT));
    return 0;
}
```

**32.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("once.txt", "wx");
    printf("%d ", f != NULL);
    if (f) fclose(f);
    FILE *g = fopen("once.txt", "wx");
    printf("%d\n", g != NULL);
    remove("once.txt");
    return 0;
}
```

**33.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("nums.txt", "w");
    for (int i = 1; i <= 5; i++) fprintf(f, "%d\n", i * i);
    fclose(f);
    f = fopen("nums.txt", "r");
    int x, sum = 0, n = 0;
    while (fscanf(f, "%d", &x) == 1) {
        sum += x;
        n++;
    }
    fclose(f);
    printf("%d %d\n", n, sum);
    return 0;
}
```

**34.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int data[4] = {10, 20, 30, 40};
    FILE *f = fopen("ints.bin", "wb");
    fwrite(data, sizeof data[0], 4, f);
    fclose(f);
    f = fopen("ints.bin", "rb");
    fseek(f, 2 * (long)sizeof(int), SEEK_SET);
    int v;
    fread(&v, sizeof v, 1, f);
    fseek(f, 0, SEEK_END);
    printf("%d %ld\n", v, ftell(f));
    fclose(f);
    return 0;
}
```

**35.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("short.bin", "wb");
    fputc('A', f);
    fputc('B', f);
    fclose(f);
    f = fopen("short.bin", "rb");
    char buf[8];
    size_t n = fread(buf, 1, sizeof buf, f);
    printf("%zu %d %d\n", n, feof(f) != 0, ferror(f) != 0);
    fclose(f);
    return 0;
}
```

**36.** Що виведе програма?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    FILE *f = fopen("lines.txt", "w");
    fputs("x\ny\n", f);
    fclose(f);
    f = fopen("lines.txt", "r");
    char buf[8] = "none";
    int loops = 0;
    while (!feof(f)) {
        if (!fgets(buf, sizeof buf, f)) strcpy(buf, "(null)\n");
        loops++;
        printf("%s", buf);
    }
    fclose(f);
    printf("%d\n", loops);
    return 0;
}
```

**37.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("rw.txt", "w+");
    fputs("hello", f);
    rewind(f);
    char buf[8] = {0};
    fread(buf, 1, 5, f);
    fseek(f, 0, SEEK_SET);
    fputc('J', f);
    rewind(f);
    fgets(buf, sizeof buf, f);
    printf("%s\n", buf);
    fclose(f);
    return 0;
}
```

**38.** Що виведе програма, що копіює файл блоками?

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    FILE *src = fopen("src.txt", "w");
    for (int i = 0; i < 1000; i++) fputs("0123456789", src);
    fclose(src);
    src = fopen("src.txt", "rb");
    FILE *dst = fopen("dst.txt", "wb");
    char buf[256];
    size_t n, total = 0;
    int blocks = 0;
    while ((n = fread(buf, 1, sizeof buf, src)) > 0) {
        fwrite(buf, 1, n, dst);
        total += n;
        blocks++;
    }
    fclose(src);
    fclose(dst);
    printf("%zu %d\n", total, blocks);
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    FILE *f = fopen("pos.txt", "w+");
    fputs("abcdef", f);
    printf("%ld ", ftell(f));
    fseek(f, -2, SEEK_END);
    printf("%c ", fgetc(f));
    fseek(f, 1, SEEK_SET);
    printf("%c ", fgetc(f));
    fseek(f, 1, SEEK_CUR);
    printf("%c %ld\n", fgetc(f), ftell(f));
    fclose(f);
    return 0;
}
```

### Рівень 5. Буферизація і потоки

**40.** Скільки байтів буде у файлі `out.txt`, якщо програма аварійно завершилась до `fclose`?

Файл `crash.c`:

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    FILE *f = fopen("out.txt", "w");
    fputs("lost?\n", f);
    abort();
}
```

```sh
clang crash.c -o crash
./crash 2>/dev/null; wc -c < out.txt | tr -d ' '
```

**41.** Що виведе команда?

Файл `mix.c`:

```c
#include <stdio.h>

int main(void) {
    printf("A");
    fprintf(stderr, "B");
    printf("C\n");
    fprintf(stderr, "D\n");
    return 0;
}
```

```sh
clang mix.c -o mix
./mix 2>&1 | cat
```

**42.** Що виведе команда, якщо вимкнути буферизацію `stdout`?

Файл `mix.c`:

```c
#include <stdio.h>

int main(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    printf("A");
    fprintf(stderr, "B");
    printf("C\n");
    fprintf(stderr, "D\n");
    return 0;
}
```

```sh
clang mix.c -o mix
./mix 2>&1 | cat
```

**43.** Що виведе послідовність команд?

Файл `split.c`:

```c
#include <stdio.h>

int main(void) {
    for (int i = 1; i <= 3; i++) {
        printf("out %d\n", i);
        fprintf(stderr, "err %d\n", i);
    }
    return 0;
}
```

```sh
clang split.c -o split
./split > o.txt 2> e.txt
cat o.txt
cat e.txt
./split 2>/dev/null | wc -l | tr -d ' '
```

**44.** Що виведе команда (програма читає з перенаправленого файлу)?

Файл `sum.c`:

```c
#include <stdio.h>

int main(void) {
    double x, s = 0;
    int n = 0;
    while (scanf("%lf", &x) == 1) {
        s += x;
        n++;
    }
    printf("%d %.2f\n", n, n ? s / n : 0);
    return 0;
}
```

```sh
clang sum.c -o sum
printf '1.5\n2.5\n4\n' > nums.txt
./sum < nums.txt
seq 1 100 | ./sum
```

**45.** Чому налагоджувальні повідомлення краще писати в `stderr`, ніж у `stdout`?

### Рівень 6. Напишіть самі

**46.** Напишіть функцію `int count_lines(const char *path)`, що повертає кількість рядків у файлі (символів `\n`) або −1, якщо файл не вдалося відкрити.

**47.** Напишіть функцію `int read_ints(FILE *f, int *out, int max)`, що читає цілі числа, розділені пробілами і переносами, і повертає їх кількість (не більше `max`), зупиняючись на першому нечисловому токені.

**48.** Напишіть функцію `int save_points(const char *path, const Point *p, size_t n)` і `long load_points(const char *path, Point *out, size_t max)` для `typedef struct { int x, y; } Point;` з двійковим файлом через `fwrite`/`fread`. Функції повертають кількість записаних/прочитаних точок або −1.

**49.** Напишіть функцію `int word_freq(FILE *f, const char *word)`, що рахує, скільки разів слово (без урахування регістру, слова — послідовності літер) зустрічається у потоці.

**50.** Напишіть функцію `int print_table(FILE *out, const char *const *names, const double *values, int n)`, що друкує таблицю: ім'я вирівняне вліво в полі 10, значення вправо в полі 8 з двома знаками після коми; повертає загальну кількість надрукованих символів.

### Відповіді

1. `[   7][7   ][0007][+7]`
2. `[2.35][     2.3][2.345   ][2]`
3. `[ff][FF][0xff][10][010][0000beef]`
4. `[code][co][  code][code  ]`
5. `[100000][1e+06][0.00012][1.200000e-04]`. `%g` обирає `%e`, якщо експонента менша за −4 або не менша за точність (6), і прибирає нулі в кінці.
6. `[     42][3.142][    abc]`
7. Вивід:

   ```text
   abc-12
   3 4
   ```

8. `10 -5 1099511627776 7 -56`
9. Попередження в рядку 6: `format specifies type 'int' but the argument has type 'long' [-Wformat]`; попередження в рядку 6: `format specifies type 'int' but the argument has type 'size_t' (aka 'unsigned long') [-Wformat]`
10. Вивід:

   ```text
   hello world
   5
   ```

11. Вивід:

   ```text
   rate=007.2%
   no newline!
   11
   ```

12. `3 3 4.50 abc`
13. `1 12 -1`
14. `-1 1 99`
15. `04.12.2025`. Звичайні символи формату (тут `-`) мають точно збігатися з введенням.
16. `3 Ivan 31 Lviv`. `%[^,]` читає всі символи, крім коми, — так розбирають CSV-подібні рядки.
17. `7 [10]`
18. `7 [q]`
19. Попередження в рядку 6: `format specifies type 'float *' but the argument has type 'double *' [-Wformat]`; попередження в рядку 7: `format specifies type 'int *' but the argument has type 'int' [-Wformat]`; попередження в рядку 7: `variable 'n' is uninitialized when used here [-Wuninitialized]`
20. `2 3 three`
21. `3 9:45 am | 1 9`. У другому виклику `%d` прочитав `9`, а `:` не збігся з `h` — заповнено лише одну змінну; `m` лишилось від першого виклику.
22. Вивід:

   ```text
   6:alpha
   5:beta
   ```
   `fgets` зберігає `\n`, тому довжина на 1 більша за кількість літер.
23. Вивід:

   ```text
   [abc][def][ghi][j
   ] 4
   ```

24. `[hello world] 11`
25. `3 7`
26. `a a b`
27. `1:4 2:10 cap>=1`
28. `gets(buf)` не знає розміру буфера і пише весь рядок, яким би довгим він не був, — переповнення буфера неможливо запобігти, і цим користувалися атаки (зокрема хробак Морріса 1988 року). `fgets(buf, size, f)` приймає розмір і записує не більше `size − 1` символів плюс `'\0'`. `gets` оголосили застарілою в C99 і видалили в C11.
29. Вивід:

   ```text
   [Kyi]
   v
   ```
   Ширина `%3s` обмежила запис трьома символами (плюс `'\0'`), а решта слова лишилася в потоці.
30. Вивід:

   ```text
   second
   third
   ```

31. `1 1 No such file or directory`
32. `1 0`. Режим `"x"` (C11) відмовляє, якщо файл уже існує, — захист від випадкового перезапису.
33. `5 55`
34. `30 16`
35. `2 1 0`
36. Вивід:

   ```text
   x
   y
   (null)
   3
   ```
   `feof` стає істинним лише після невдалої спроби читання, тому цикл робить зайву ітерацію, на якій `fgets` повертає `NULL`.
37. `Jello`. Між читанням і записом у тому самому потоці стандарт вимагає `fseek`/`rewind` (або `fflush` між записом і читанням).
38. `10000 40`
39. `6 e b d 4`
40. Вивід команд:

   ```text
   $ clang crash.c -o crash
   $ ./crash 2>/dev/null; wc -c < out.txt | tr -d ' '
   6
   ```
   На macOS `abort` скинув буфер, і всі 6 байтів потрапили у файл. Стандарт цього не гарантує: на Linux (glibc) файл був би порожнім (0 байтів), бо рядок лежав у буфері потоку. Надійно — `fflush(f)` або `fclose(f)` перед ризикованими операціями.
41. Вивід команд:

   ```text
   $ clang mix.c -o mix
   $ ./mix 2>&1 | cat
   BD
   AC
   ```

42. Вивід команд:

   ```text
   $ clang mix.c -o mix
   $ ./mix 2>&1 | cat
   ABC
   D
   ```

43. Вивід команд:

   ```text
   $ clang split.c -o split
   $ ./split > o.txt 2> e.txt
   $ cat o.txt
   out 1
   out 2
   out 3
   $ cat e.txt
   err 1
   err 2
   err 3
   $ ./split 2>/dev/null | wc -l | tr -d ' '
   3
   ```

44. Вивід команд:

   ```text
   $ clang sum.c -o sum
   $ printf '1.5\n2.5\n4\n' > nums.txt
   $ ./sum < nums.txt
   3 2.67
   $ seq 1 100 | ./sum
   100 50.50
   ```

45. `stderr` небуферизований: повідомлення з'являється одразу, навіть якщо програма потім впаде (буфер `stdout` при аварії втрачається). Крім того, `stderr` не змішується з результатом, коли `stdout` перенаправлено у файл чи іншу програму, і його можна окремо перенаправити (`2> log.txt`) або приглушити (`2>/dev/null`).
46. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   int count_lines(const char *path) {
       FILE *f = fopen(path, "r");
       if (!f) return -1;
       int c, n = 0;
       while ((c = fgetc(f)) != EOF) {
           if (c == '\n') n++;
       }
       fclose(f);
       return n;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   int read_ints(FILE *f, int *out, int max) {
       int n = 0;
       while (n < max && fscanf(f, "%d", &out[n]) == 1) n++;
       return n;
   }
   ```

48. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   typedef struct {
       int x, y;
   } Point;
   
   int save_points(const char *path, const Point *p, size_t n) {
       FILE *f = fopen(path, "wb");
       if (!f) return -1;
       size_t w = fwrite(p, sizeof *p, n, f);
       if (fclose(f) != 0) return -1;
       return (int)w;
   }
   
   long load_points(const char *path, Point *out, size_t max) {
       FILE *f = fopen(path, "rb");
       if (!f) return -1;
       size_t r = fread(out, sizeof *out, max, f);
       int bad = ferror(f);
       fclose(f);
       return bad ? -1 : (long)r;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <ctype.h>
   #include <string.h>
   
   int word_freq(FILE *f, const char *word) {
       char buf[64];
       size_t len = 0;
       int count = 0, c;
       do {
           c = fgetc(f);
           if (c != EOF && isalpha(c)) {
               if (len < sizeof buf - 1) buf[len++] = (char)tolower(c);
           } else if (len > 0) {
               buf[len] = '\0';
               size_t i = 0;
               while (word[i] && buf[i] && tolower((unsigned char)word[i]) == buf[i]) i++;
               if (word[i] == '\0' && buf[i] == '\0') count++;
               len = 0;
           }
       } while (c != EOF);
       return count;
   }
   ```

50. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   int print_table(FILE *out, const char *const *names, const double *values, int n) {
       int total = 0;
       for (int i = 0; i < n; i++) {
           int w = fprintf(out, "%-10s%8.2f\n", names[i], values[i]);
           if (w < 0) return -1;
           total += w;
       }
       return total;
   }
   ```

