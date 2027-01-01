# C: файли на рівні системи

`FILE *` — зручна обгортка. Під нею — маленьке ціле число, **дескриптор**, і кілька викликів ядра. Через них працює все: файли, канали, сокети, термінал. Знаючи цей рівень, ви напишете `cp`, який не псує даних, коли вимкнули світло.

Пов'язані нотатки: [17-input-output.md](17-input-output.md), [20-error-handling.md](20-error-handling.md), [27-processes-and-pipes.md](27-processes-and-pipes.md), [[16 Файлова система зсередини]], [[19 Ввід-вивід і цикл подій зсередини]].

---

## 1. Бібліотека й система

| | `<stdio.h>` | POSIX |
|---|---|---|
| Ручка | `FILE *` | `int` (0, 1, 2 — `stdin`, `stdout`, `stderr`) |
| Відкрити | `fopen` | `open` |
| Читати | `fread`, `fgets` | `read` |
| Буфер | у пам'яті програми | немає |
| Де є | усюди, де C | Linux, macOS, BSD |

Кожен `read` — перехід у ядро, сотні тактів. Тому читати по байту через `read` у десятки разів дорожче, ніж через `getchar`. А коли шматки великі, буфер `stdio` лише зайва копія.

Усі заголовки нижче — POSIX. На Linux зі строгим `-std=c17` їх оголошення сховані: додайте `-D_POSIX_C_SOURCE=200809L` або збирайте з `-std=gnu17`.

## 2. `read` і `write` роблять, скільки можуть

Найважливіше в цій нотатці. `write(fd, buf, 1000)` має право записати 300 й повернути `300`. Це не помилка. А сигнал може перервати виклик із `EINTR`. Тому пишуть цикл:

`io.h`

```c
#include <errno.h>
#include <fcntl.h>
#include <sys/types.h>
#include <unistd.h>

static inline int write_all(int fd, const void *data, size_t n) {
    const char *p = data;
    while (n) {
        ssize_t w = write(fd, p, n);
        if (w < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        p += w;
        n -= (size_t)w;
    }
    return 0;
}

static inline ssize_t read_full(int fd, void *data, size_t n) {
    char *p = data;
    size_t got = 0;
    while (got < n) {
        ssize_t r = read(fd, p + got, n - got);
        if (r < 0 && errno == EINTR) continue;
        if (r < 0) return -1;
        if (r == 0) break;
        got += (size_t)r;
    }
    return (ssize_t)got;
}
```

`read` повертає **0** — кінець файлу; від'ємне — помилка; решта — скільки прочитано. Звичайний файл зазвичай віддає все, що просили; канал і сокет — скільки є.

```c
#include <stdio.h>
#include <string.h>
#include "io.h"

int main(void) {
    int fd = open("note.txt", O_RDWR | O_CREAT | O_TRUNC, 0644);
    if (fd < 0) return perror("open"), 1;
    if (write_all(fd, "first\nsecond\n", 13)) return perror("write"), 1;
    lseek(fd, 6, SEEK_SET);
    char buf[32] = {0};
    ssize_t n = read_full(fd, buf, sizeof buf - 1);
    printf("%zd bytes: %s", n, buf);
    return close(fd);
}
```

```text
▶ 7 bytes: second
```

## 3. Прапорці `open`

| Прапорець | Зміст |
|---|---|
| `O_RDONLY`, `O_WRONLY`, `O_RDWR` | один із трьох обов'язково |
| `O_CREAT` | створити; третій аргумент — права |
| `O_TRUNC` | обрізати до нуля |
| `O_APPEND` | кожен запис — у кінець, **неподільно** |
| `O_EXCL` | разом з `O_CREAT`: помилка, якщо вже є |
| `O_CLOEXEC` | закрити під час `exec` |
| `O_NONBLOCK` | не чекати |

`O_CREAT | O_EXCL` — єдиний чесний спосіб «створити, якщо немає». Перевірити `access`, а потім створити — це **перегони**: між двома викликами файл міг з'явитися. Їх звуть TOCTOU: час перевірки — час використання.

Забули третій аргумент при `O_CREAT`? Компілятор мовчить, права будуть випадкові.

## 4. Три таблиці

```text
процес: дескриптори       ядро: відкриті файли          диск: inode
  3 ─────────────┐
  4 (dup) ───────┴──►  [зсув 100, прапорці]  ──────┐
  5 (open ще раз) ──►  [зсув 0,   прапорці]  ──────┴──►  дані, розмір, права
```

`dup` дає другий дескриптор на **той самий** відкритий файл: зсув спільний. Другий `open` — окремий зсув.

```c
#include <stdio.h>
#include "io.h"

int main(void) {
    int a = open("t", O_RDWR | O_CREAT | O_TRUNC, 0600);
    write_all(a, "abcdef", 6);
    lseek(a, 0, SEEK_SET);
    int b = dup(a), c = open("t", O_RDONLY);
    char x, y, z;
    if (read(a, &x, 1) != 1 || read(b, &y, 1) != 1 || read(c, &z, 1) != 1) return 1;
    printf("a:%c dup:%c open:%c\n", x, y, z);
    close(a);
    close(b);
    close(c);
    return unlink("t");
}
```

```text
▶ a:a dup:b open:a
```

`unlink` прибирає **ім'я**. Сам файл живе, доки хтось тримає його відкритим. Звідси «файл видалили, а місце не звільнилося».

## 5. Що це за файл: `stat`

```c
#include <stdio.h>
#include <sys/stat.h>
#include "io.h"

int main(void) {
    int fd = open("data", O_WRONLY | O_CREAT | O_TRUNC, 0640);
    write_all(fd, "12345", 5);
    struct stat st, dir;
    if (fstat(fd, &st) || stat(".", &dir)) return 1;
    printf("size %lld, mode %o, regular %d, directory %d\n", (long long)st.st_size, st.st_mode & 0777, S_ISREG(st.st_mode), S_ISDIR(dir.st_mode));
    return close(fd);
}
```

```text
▶ size 5, mode 640, regular 1, directory 1
```

`fstat` за дескриптором кращий за `stat` за іменем: ім'я встигли підмінити, дескриптор — ні.

## 6. Файл як пам'ять: `mmap`

```c
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include "io.h"

int main(void) {
    int fd = open("words", O_RDWR | O_CREAT | O_TRUNC, 0600);
    write_all(fd, "one two three", 13);
    char *p = mmap(NULL, 13, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    close(fd);
    if (p == MAP_FAILED) return perror("mmap"), 1;
    int spaces = 0;
    for (int i = 0; i < 13; i++) spaces += p[i] == ' ';
    memcpy(p, "ONE", 3);
    munmap(p, 13);
    char buf[14] = {0};
    fd = open("words", O_RDONLY);
    read_full(fd, buf, 13);
    printf("%d spaces, now: %s\n", spaces, buf);
    return close(fd);
}
```

```text
▶ 2 spaces, now: ONE two three
```

Ядро підставляє сторінки файлу, коли їх торкаються. Зручно для великих файлів із читанням уроздріб. Ціна: помилка диска приходить не кодом, а сигналом `SIGBUS`; так само й читання за кінцем файлу, який хтось укоротив.

`mmap` з `MAP_ANONYMOUS` дає просто пам'ять: звідси її бере `malloc`.

## 7. Щоб дані справді були на диску

`write` кладе дані в пам'ять ядра. Світло згасло — їх немає. `fsync(fd)` чекає на диск.

Замінити файл так, щоб завжди був **або старий, або новий**, але не половина:

1. записати новий поруч, `config.tmp`;
2. `fsync` його;
3. `rename("config.tmp", "config")` — неподільна заміна;
4. `fsync` теки.

```c
#include <stdio.h>
#include <string.h>
#include "io.h"

static int save(const char *path, const char *text) {
    char tmp[256];
    if (snprintf(tmp, sizeof tmp, "%s.tmp", path) >= (int)sizeof tmp) return -1;
    int fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC, 0644);
    if (fd < 0) return -1;
    int bad = write_all(fd, text, strlen(text)) || fsync(fd);
    if (close(fd) || bad || rename(tmp, path)) {
        unlink(tmp);
        return -1;
    }
    int dir = open(".", O_RDONLY);
    if (dir >= 0) {
        fsync(dir);
        close(dir);
    }
    return 0;
}

int main(void) {
    int first = save("config", "a=1\n"), second = save("config", "a=2\n");
    printf("%d %d, tmp left: %s\n", first, second, access("config.tmp", F_OK) == 0 ? "yes" : "no");
    return 0;
}
```

```text
▶ 0 0, tmp left: no
```

На macOS `fsync` не змушує сам диск скинути свій кеш; для цього є `fcntl(fd, F_FULLFSYNC)`. SQLite знає про це.

## 8. Обхід теки

```c
#include <dirent.h>
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include "io.h"

int main(void) {
    mkdir("d", 0755);
    close(open("d/a.txt", O_CREAT | O_WRONLY, 0644));
    mkdir("d/sub", 0755);
    DIR *dir = opendir("d");
    if (!dir) return perror("opendir"), 1;
    int files = 0, dirs = 0;
    errno = 0;
    for (struct dirent *e; (e = readdir(dir)); ) {
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
        struct stat st;
        if (fstatat(dirfd(dir), e->d_name, &st, AT_SYMLINK_NOFOLLOW)) continue;
        if (S_ISDIR(st.st_mode)) dirs++;
        else files++;
    }
    printf("files %d, dirs %d\n", files, dirs);
    return errno ? 1 : closedir(dir);
}
```

```text
▶ files 1, dirs 1
```

Порядок імен довільний. `AT_SYMLINK_NOFOLLOW` захищає від посилань, що ведуть по колу.

## Ключовий приклад: порахувати рядки у великому файлі

**Спосіб 1 — `fgetc`.** Просто, але на кожен символ виклик функції.

**Спосіб 2 — `read` по 64 КБ і `memchr`.** Мало переходів у ядро, пошук векторний.

**Спосіб 3 — `mmap` і `memchr`.** Без копіювання, але перший дотик до кожної сторінки — переривання.

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include "io.h"

static long count(const char *p, size_t n) {
    long lines = 0;
    for (const char *end = p + n; (p = memchr(p, '\n', (size_t)(end - p))); p++) lines++;
    return lines;
}

int main(void) {
    enum { SIZE = 8 << 20 };
    char *data = malloc(SIZE);
    if (!data) return 1;
    for (int i = 0; i < SIZE; i++) data[i] = i % 40 == 39 ? '\n' : 'x';
    int fd = open("big", O_RDWR | O_CREAT | O_TRUNC, 0600);
    write_all(fd, data, SIZE);

    long a = 0, b = 0;
    FILE *f = fopen("big", "r");
    if (!f) return 1;
    for (int c; (c = fgetc(f)) != EOF; ) a += c == '\n';
    fclose(f);

    lseek(fd, 0, SEEK_SET);
    for (ssize_t n; (n = read(fd, data, 65536)) > 0; ) b += count(data, (size_t)n);

    char *m = mmap(NULL, SIZE, PROT_READ, MAP_PRIVATE, fd, 0);
    if (m == MAP_FAILED) return 1;
    printf("%ld %ld %ld\n", a, b, count(m, SIZE));
    munmap(m, SIZE);
    close(fd);
    free(data);
    return unlink("big");
}
```

```text
▶ 209715 209715 209715
```

**Урок:** кількість переходів у ядро й копіювань — ось що ви вибираєте. Другий спосіб працює і з каналом, третій — лише зі справжнім файлом.

## Кілька способів зрозуміти

- **Номерок у гардеробі.** Дескриптор — номер; пальто (відкритий файл) — у ядра.
- **Кран.** `read` віддає, скільки натекло, а не скільки влізе у ваш кухоль.
- **Чернетка й чистовик.** Пишемо чернетку, а тоді одним рухом міняємо їх місцями.

## Передбачте

1. Два процеси дописують у журнал через `O_APPEND`. Чи переплутаються рядки?

*Міркування:* кожен `write` потрапить у кінець цілим, якщо рядок надіслано **одним** викликом на звичайному файлі. Два `write` на рядок — перемішаються.

2. `printf` без `\n`, а потім `write(1, …)`. Що надрукується першим?

*Міркування:* `write`: текст `printf` ще в буфері програми. Не змішуйте, або спершу `fflush`.

3. Забули `close` у циклі сервера. Коли впаде?

*Міркування:* коли скінчаться дескриптори (`ulimit -n`, часто 256 або 1024): `open` поверне `EMFILE`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не перевірити, скільки записано | обрізані дані | `write_all` |
| `access`, потім `open` | перегони | відразу `open` і дивитися на помилку |
| Писати поверх файлу | половина після збою | тимчасовий + `rename` |
| `O_CREAT` без прав | випадкові права | третій аргумент |
| Тимчасовий файл у іншій теці | `rename` не працює між дисками | поруч |
| Вважати `0` від `read` помилкою | цикл назавжди або хибна помилка | це кінець |

## Шпаргалка

- `open/read/write/lseek/close`, `fstat`, `unlink`, `rename`.
- Завжди цикл; `EINTR` — повторити; 0 — кінець.
- Заміна: `tmp` → `fsync` → `rename` → `fsync` теки.
- `dup` — спільний зсув, `open` — окремий.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що поверне `read`, якщо: а) у файлі лишилося 10 байтів, а просимо 100; б) файл скінчився; в) у порожньому каналі, поки той, хто пише, живий?

**2.** Чому перший вільний дескриптор програми зазвичай 3?

### Рівень 2. Прокрутіть у голові

**3.** Що буде у файлі?

```c
#include <stdio.h>
#include "io.h"

int main(void) {
    int a = open("f", O_WRONLY | O_CREAT | O_TRUNC, 0600);
    int b = open("f", O_WRONLY);
    write_all(a, "hello", 5);
    write_all(b, "HE", 2);
    char buf[8] = {0};
    int r = open("f", O_RDONLY);
    read_full(r, buf, 7);
    puts(buf);
    return 0;
}
```

**4.** Що виведе програма?

```c
#include <stdio.h>
#include <sys/stat.h>
#include "io.h"

int main(void) {
    int fd = open("hole", O_RDWR | O_CREAT | O_TRUNC, 0600);
    lseek(fd, 1000, SEEK_SET);
    write_all(fd, "x", 1);
    struct stat st;
    fstat(fd, &st);
    char c = 'q';
    pread(fd, &c, 1, 500);
    printf("%lld %d\n", (long long)st.st_size, c);
    return 0;
}
```

### Рівень 3. Написати

**5.** Напишіть `cp`: копіювання через дескриптори, з правами оригіналу.

**6.** Зробіть файл-замок: друга копія програми має відмовитися запускатися.

**7.** Напишіть `tail`: останні n рядків файлу, не читаючи його весь.

### Рівень 4. Глибше

**8.** `close` повернув помилку. Чи пробувати ще раз?

**9.** `fsync` повернув помилку, повторили — успіх. Чи дані на диску?

### Відповіді

1. а) 10; б) 0; в) нічого: чекатиме.

2. 0, 1, 2 вже зайняті. `open` завжди бере **найменший** вільний номер, і на цьому тримається перенаправлення.

3. `HEllo`. У `b` свій зсув 0, тож він переписав початок. З `O_APPEND` було б `helloHE`.

4. `1001 0`. За кінець можна перескочити: проміжок читається нулями. На багатьох файлових системах така «дірка» навіть не займає місця. `pread` читає за вказаним зсувом, не рухаючи спільного.

5. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <sys/stat.h>
   #include "io.h"

   static int copy(const char *from, const char *to) {
       char buf[65536];
       struct stat st;
       int result = -1, out = -1, in = open(from, O_RDONLY);
       if (in < 0) return -1;
       if (fstat(in, &st)) goto done;
       out = open(to, O_WRONLY | O_CREAT | O_TRUNC, st.st_mode & 0777);
       if (out < 0) goto done;
       for (;;) {
           ssize_t n = read(in, buf, sizeof buf);
           if (n < 0 && errno == EINTR) continue;
           if (n < 0) goto done;
           if (n == 0) break;
           if (write_all(out, buf, (size_t)n)) goto done;
       }
       result = 0;
   done:
       if (out >= 0 && close(out)) result = -1;
       close(in);
       return result;
   }

   int main(void) {
       int ok = copy("main.c", "copy.c"), bad = copy("none", "x");
       struct stat a, b;
       stat("main.c", &a);
       stat("copy.c", &b);
       printf("%d %d same size: %d\n", ok, bad, a.st_size == b.st_size);
       return 0;
   }
   ```

   ```text
   ▶ 0 -1 same size: 1
   ```

6. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <sys/file.h>
   #include "io.h"

   static int take_lock(const char *path) {
       int fd = open(path, O_RDWR | O_CREAT, 0600);
       if (fd < 0) return -1;
       if (flock(fd, LOCK_EX | LOCK_NB)) {
           close(fd);
           return -1;
       }
       return fd;
   }

   int main(void) {
       int first = take_lock("app.lock"), second = take_lock("app.lock");
       printf("%s %s ", first >= 0 ? "got" : "busy", second >= 0 ? "got" : "busy");
       close(first);
       second = take_lock("app.lock");
       printf("%s\n", second >= 0 ? "got" : "busy");
       return 0;
   }
   ```

   ```text
   ▶ got busy got
   ```
   Ядро зніме замок, навіть якщо програма впала. Саме тому це краще за «файл існує — отже зайнято».

7. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <string.h>
   #include "io.h"

   static int tail(int fd, int lines) {
       enum { STEP = 16 };
       char buf[STEP];
       off_t end = lseek(fd, 0, SEEK_END), pos = end, start = 0;
       for (int seen = 0; pos > 0 && !start; ) {
           size_t n = pos < STEP ? (size_t)pos : STEP;
           pos -= (off_t)n;
           if (pread(fd, buf, n, pos) != (ssize_t)n) return -1;
           for (size_t i = n; i-- > 0; ) {
               if (buf[i] != '\n' || pos + (off_t)i == end - 1) continue;
               if (++seen == lines) {
                   start = pos + (off_t)i + 1;
                   break;
               }
           }
       }
       lseek(fd, start, SEEK_SET);
       for (ssize_t n; (n = read(fd, buf, STEP)) > 0; ) if (write_all(1, buf, (size_t)n)) return -1;
       return 0;
   }

   int main(void) {
       int fd = open("log", O_RDWR | O_CREAT | O_TRUNC, 0600);
       for (int i = 1; i <= 50; i++) dprintf(fd, "line number %d\n", i);
       return tail(fd, 3);
   }
   ```

   ```text
   ▶ line number 48
   ▶ line number 49
   ▶ line number 50
   ```

8. Ні. На Linux дескриптор уже звільнено, і повторний `close` може закрити чужий, щойно відкритий в іншому потоці. Помилку треба повідомити: дані могли не записатися.

9. Не обов'язково. На Linux після невдачі сторінки могли позначити чистими, і другий `fsync` чесно каже «нема чого писати». PostgreSQL 2018 року через це почав падати й відновлюватися з журналу.
