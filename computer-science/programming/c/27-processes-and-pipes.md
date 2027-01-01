# C: процеси й канали

Коли ви пишете `ls | wc -l`, оболонка тричі розмножується, перешиває дескриптори й двічі перевтілюється в інші програми. Усе це — чотири виклики: `fork`, `exec`, `wait`, `pipe`. Дивний на вигляд поділ «спершу скопіюй себе, потім заміни» виявиться найкращою ідеєю Unix.

Пов'язані нотатки: [26-files-and-descriptors.md](26-files-and-descriptors.md), [28-signals.md](28-signals.md), [34-project-shell.md](34-project-shell.md), [[04 Процеси — створення, життя, смерть]], [[05 Основи планування]].

---

## 1. `fork`: стало двоє

```c
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int x = 1;
    fflush(NULL);
    pid_t pid = fork();
    if (pid < 0) return perror("fork"), 1;
    if (pid == 0) {
        x += 10;
        printf("child: x = %d\n", x);
        fflush(stdout);
        _exit(3);
    }
    int status;
    waitpid(pid, &status, 0);
    printf("parent: x = %d, child exited with %d\n", x, WEXITSTATUS(status));
    return 0;
}
```

```text
▶ child: x = 11
▶ parent: x = 1, child exited with 3
```

`fork` викликають раз, а повертається він **двічі**: у дитини — 0, у батька — номер дитини. Пам'ять у кожного своя: `x` у батька не змінився. Насправді сторінки спільні, доки хтось не почне писати (**копіювання під час запису**), тож `fork` дешевий навіть для великої програми.

Дескриптори ж успадковано **спільні**, разом зі зсувом.

Дві дрібниці з прикладу, без яких буде біда:

- `fflush(NULL)` перед `fork`: інакше незаписаний буфер `stdio` скопіюється й надрукується двічі;
- `_exit`, а не `exit` у дитини: `exit` виконав би батькові обробники `atexit` і скинув би його буфери ще раз.

## 2. `exec`: та сама оболонка, нова душа

`exec` замінює програму в процесі. Номер, дескриптори, тека лишаються, код і пам'ять — нові. **У разі успіху він не повертається.**

```c
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

static int run(char *const argv[]) {
    pid_t pid = fork();
    if (pid < 0) return -1;
    if (pid == 0) {
        execvp(argv[0], argv);
        dprintf(2, "%s: %s\n", argv[0], strerror(errno));
        _exit(127);
    }
    int status;
    while (waitpid(pid, &status, 0) < 0) if (errno != EINTR) return -1;
    return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
}

int main(void) {
    int a = run((char *[]){"echo", "hello", "from", "exec", NULL});
    int b = run((char *[]){"no-such-program", NULL});
    int c = run((char *[]){"sh", "-c", "exit 5", NULL});
    printf("%d %d %d\n", a, b, c);
    return 0;
}
```

```text
▶ hello from exec
▶ 0 127 5
▶ (stderr) no-such-program: No such file or directory
```

Літери в назвах: `v` — аргументи масивом, `l` — переліком, `p` — шукати в `PATH`, `e` — задати середовище. Коди 127 («не знайдено») і 128 + сигнал — домовленість оболонок.

**Аргументи — масив, а не рядок.** `system("rm " + name)` дає ім'я файлу розібрати оболонці: `; rm -rf ~` стане командою. `execvp` нічого не розбирає.

## 3. Навіщо між ними проміжок

Між `fork` і `exec` працює **ваш** код у **дитячому** процесі. Саме тут змінюють дескриптори, теку, права — і нова програма успадковує все, нічого не знаючи. У Windows замість цього одна функція з десятками параметрів.

Перенаправити вивід у файл:

```c
#include <fcntl.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    pid_t pid = fork();
    if (pid == 0) {
        int fd = open("out.txt", O_WRONLY | O_CREAT | O_TRUNC, 0644);
        if (fd < 0 || dup2(fd, STDOUT_FILENO) < 0) _exit(1);
        close(fd);
        execlp("echo", "echo", "saved", (char *)NULL);
        _exit(127);
    }
    waitpid(pid, NULL, 0);
    char line[32] = "";
    FILE *f = fopen("out.txt", "r");
    if (!f || !fgets(line, sizeof line, f)) return 1;
    fclose(f);
    printf("file has: %s", line);
    return 0;
}
```

```text
▶ file has: saved
```

`dup2(fd, 1)` каже: «дескриптор 1 тепер — те саме, що `fd`». `echo` пише в 1, як завжди.

## 4. `wait` і зомбі

Дитина закінчилася, а код виходу ще ніхто не забрав: ядро тримає запис. Такий процес — **зомбі**. Він не займає пам'яті, але займає номер. Батько, що не викликає `wait`, поволі вичерпає таблицю процесів.

Навпаки, якщо батько помер першим, дитину всиновлює процес 1.

```c
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    for (int i = 0; i < 3; i++) {
        pid_t pid = fork();
        if (pid == 0) {
            if (i == 2) abort();
            _exit(i * 10);
        }
    }
    int sum = 0, signals = 0, status;
    while (wait(&status) > 0) {
        if (WIFEXITED(status)) sum += WEXITSTATUS(status);
        else if (WIFSIGNALED(status)) signals++;
    }
    printf("sum of codes %d, killed by signal %d\n", sum, signals);
    return 0;
}
```

```text
▶ sum of codes 10, killed by signal 1
```

`status` — упаковане число. Діставати з нього код можна лише макросами.

## 5. `pipe`: труба

`pipe(p)` дає два кінці: пишуть у `p[1]`, читають із `p[0]`. Запам'ятати: 0 — `stdin`, 1 — `stdout`.

```c
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int p[2];
    if (pipe(p)) return 1;
    pid_t pid = fork();
    if (pid == 0) {
        close(p[0]);
        dup2(p[1], STDOUT_FILENO);
        close(p[1]);
        execlp("printf", "printf", "one\\ntwo\\nthree\\n", (char *)NULL);
        _exit(127);
    }
    close(p[1]);
    int lines = 0;
    char buf[64];
    for (ssize_t n; (n = read(p[0], buf, sizeof buf)) > 0; )
        for (ssize_t i = 0; i < n; i++) lines += buf[i] == '\n';
    close(p[0]);
    waitpid(pid, NULL, 0);
    printf("%d lines\n", lines);
    return 0;
}
```

```text
▶ 3 lines
```

**Головне правило: закрийте всі зайві кінці.** `read` скаже «кінець» лише тоді, коли закрито **кожну** копію кінця для запису. Приберіть `close(p[1])` у батька — і він чекатиме на себе самого вічно.

Решта властивостей:

- труба вміщує близько 64 КБ; повна — `write` чекає. Так швидкий виробник сам підлаштовується під повільного споживача;
- усі, хто читав, закрилися — `write` отримає сигнал `SIGPIPE`. Тому `yes | head -1` закінчується.

## 6. Прочитати вивід і не зависнути

Батько пише дитині в `stdin` і читає її `stdout`. Написав 1 МБ — труба повна, чекає. Дитина намагається щось вивести — її труба теж повна, чекає. **Взаємне блокування.** Рятує `poll` (див. [31-sockets.md](31-sockets.md)), окремий потік або файл замість однієї з труб.

`popen` закриває простий випадок: одна труба, один напрям. Але він запускає оболонку, тож чужих рядків туди не можна.

## 7. `posix_spawn`

`fork` у програмі з багатьма потоками небезпечний: у дитини живе лише один потік, а замки могли лишитися зачиненими. До `exec` там можна викликати тільки безпечні для сигналів функції. `posix_spawn` робить `fork` + `exec` однією дією, з переліком змін дескрипторів. На macOS це рекомендований шлях.

## Ключовий приклад: скільки процесів?

```c
fork();
fork();
fork();
printf("x");
```

**Спосіб 1 — дерево.** Кожен `fork` подвоює **всіх** наявних: 1 → 2 → 4 → 8.

**Спосіб 2 — рядок за рядком.** Батько створює трьох дітей. Перша ще виконає два `fork` і стане чотирма процесами, друга — один і стане двома, третя лишиться сама: 1 + 4 + 2 + 1 = 8.

**Спосіб 3 — запустити й порахувати.**

```c
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int p[2];
    if (pipe(p)) return 1;
    pid_t self = getpid();
    for (int i = 0; i < 3; i++) if (fork() < 0) return 1;
    if (write(p[1], "x", 1) != 1) return 1;
    while (wait(NULL) > 0) { }
    if (getpid() != self) _exit(0);
    close(p[1]);
    int n = 0;
    for (char c; read(p[0], &c, 1) == 1; ) n++;
    printf("%d processes\n", n);
    return 0;
}
```

```text
▶ 8 processes
```

А якщо надрукувати `printf("a")` **до** трьох `fork` без `fflush`? Побачимо вісім `a`: скопіювався буфер.

**Урок:** після `fork` подвоюється все, що було в пам'яті, — і те, про що ви забули.

## Кілька способів зрозуміти

- **Поділ клітини.** Дві однакові; далі одна з них змінюється.
- **Актор.** `fork` — вийшов двійник, проміжок — гримерка, `exec` — нова роль. Сцена (дескриптори) та сама.
- **Водогін.** Труба закінчилася, коли перекрито **всі** крани, що в неї ведуть.

## Передбачте

1. `execvp` повернувся. Що це означає?

*Міркування:* лише невдачу. Успішний не повертається, перевіряти результат не треба.

2. Дитина змінила теку через `chdir`. Де батько?

*Міркування:* там, де був. Тому `cd` мусить бути вбудованою командою оболонки, а не програмою.

3. Чому `ps` показує `<defunct>`?

*Міркування:* зомбі: батько не викликав `wait`. Убити його не можна, бо він уже мертвий; допоможе лише смерть батька.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не закрити кінець труби | вічне чекання | закрити все зайве в обох |
| `exit` у дитини | подвійний вивід | `_exit` |
| Немає `_exit` після `exec` | дитина виконує код батька | `_exit(127)` |
| `system` із даними користувача | виконання чужих команд | `execvp` з масивом |
| Забути `NULL` наприкінці `argv` | читання сміття | завжди останній |
| Не викликати `wait` | зомбі | `waitpid` або обробник `SIGCHLD` |

## Шпаргалка

- `fork` → 0 у дитини, номер у батька.
- `fork` → змінити дескриптори → `exec` → `_exit(127)`.
- `pipe`: 0 читати, 1 писати; зайве закрити.
- `WIFEXITED/WEXITSTATUS`, `WIFSIGNALED/WTERMSIG`.
- `O_CLOEXEC` на все, чого дитині не треба.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що спільне в батька й дитини після `fork`: змінні, відкриті файли, поточна тека, номер процесу?

**2.** Чому `exec` не створює нового процесу?

### Рівень 2. Прокрутіть у голові

**3.** Скільки разів надрукується `B`?

```c
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    if (fork() == 0) fork();
    write(1, "B\n", 2);
    while (wait(NULL) > 0) { }
    return 0;
}
```

**4.** Чому ця програма зависне?

```c
int p[2];
pipe(p);
if (fork() == 0) {
    dup2(p[0], 0);
    execlp("cat", "cat", (char *)NULL);
}
write(p[1], "hi", 2);
close(p[1]);
wait(NULL);
```

### Рівень 3. Написати

**5.** Напишіть функцію, що повертає весь вивід команди рядком (як `$(…)` в оболонці).

**6.** З'єднайте дві програми: `echo "b a c" | tr ' ' '\n' | sort` без оболонки — напишіть функцію для довільної кількості.

**7.** Порахуйте суму великого масиву чотирма процесами; кожен повертає частину через трубу.

### Рівень 4. Глибше

**8.** Чому Redis робить `fork`, щоб зберегти базу на диск?

**9.** Програма з потоками викликала `fork`, а дитина зависла в `malloc`. Чому?

### Відповіді

1. Спільні лише відкриті файли (зі зсувом). Змінні й тека — однакові копії, далі незалежні; номер різний.

2. Він замінює вміст поточного. Номер той самий — тому оболонка знає, на кого чекати.

3. Результат:

   ```text
   ▶ B
   ▶ B
   ▶ B
   ```

   Батько, дитина й онук — тричі.

4. У дитини лишилася власна копія `p[1]`: `cat` читає з труби, яку сам тримає відкритою для запису, і кінця не побачить. Потрібні `close(p[0]); close(p[1]);` після `dup2`.

5. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <stdlib.h>
   #include <sys/wait.h>
   #include <unistd.h>

   static char *capture(char *const argv[], int *status) {
       int p[2];
       if (pipe(p)) return NULL;
       pid_t pid = fork();
       if (pid == 0) {
           dup2(p[1], 1);
           close(p[0]);
           close(p[1]);
           execvp(argv[0], argv);
           _exit(127);
       }
       close(p[1]);
       size_t len = 0, cap = 64;
       char *text = malloc(cap);
       for (ssize_t n; pid > 0 && text && (n = read(p[0], text + len, cap - len - 1)) > 0; ) {
           len += (size_t)n;
           if (cap - len < 2) {
               char *bigger = realloc(text, cap *= 2);
               if (!bigger) free(text);
               text = bigger;
           }
       }
       close(p[0]);
       if (pid > 0) waitpid(pid, status, 0);
       if (text) text[len] = '\0';
       return text;
   }

   int main(void) {
       int status = 0;
       char *text = capture((char *[]){"echo", "captured text", NULL}, &status);
       if (!text) return 1;
       printf("[%s] %d\n", text, WEXITSTATUS(status));
       free(text);
       return 0;
   }
   ```

   ```text
   ▶ [captured text
   ▶ ] 0
   ```

6. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <sys/wait.h>
   #include <unistd.h>

   static void pipeline(char **cmds[], int n) {
       int in = -1;
       for (int i = 0; i < n; i++) {
           int p[2] = {-1, -1};
           if (i < n - 1 && pipe(p)) return;
           if (fork() == 0) {
               if (in >= 0) dup2(in, 0), close(in);
               if (p[1] >= 0) dup2(p[1], 1), close(p[1]), close(p[0]);
               execvp(cmds[i][0], cmds[i]);
               _exit(127);
           }
           if (in >= 0) close(in);
           if (p[1] >= 0) close(p[1]);
           in = p[0];
       }
       while (wait(NULL) > 0) { }
   }

   int main(void) {
       char *echo[] = {"echo", "b a c", NULL}, *tr[] = {"tr", " ", "\n", NULL}, *sort[] = {"sort", NULL};
       pipeline((char **[]){echo, tr, sort}, 3);
       return 0;
   }
   ```

   ```text
   ▶ a
   ▶ b
   ▶ c
   ```

7. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <sys/wait.h>
   #include <unistd.h>

   enum { N = 1000000, WORKERS = 4 };
   static int data[N];

   int main(void) {
       for (int i = 0; i < N; i++) data[i] = i % 10;
       int p[2];
       if (pipe(p)) return 1;
       for (int w = 0; w < WORKERS; w++) {
           if (fork() == 0) {
               long s = 0;
               for (int i = w * (N / WORKERS); i < (w + 1) * (N / WORKERS); i++) s += data[i];
               _exit(write(p[1], &s, sizeof s) != sizeof s);
           }
       }
       close(p[1]);
       long total = 0, part;
       while (read(p[0], &part, sizeof part) == sizeof part) total += part;
       while (wait(NULL) > 0) { }
       printf("%ld\n", total);
       return 0;
   }
   ```

   ```text
   ▶ 4500000
   ```
   Масив дістався дітям без копіювання: вони його лише читають. Запис до `PIPE_BUF` байтів неподільний, тож числа не перемішаються.

8. Дитина має знімок пам'яті на мить `fork` і спокійно його пише, а батько обслуговує запити. Копіюються лише сторінки, які батько змінив за цей час. Ціна: під великим записом пам'ять може майже подвоїтися.

9. Інший потік тримав замок алокатора в мить `fork`. У дитини цього потоку немає, а замок скопійовано зачиненим. Між `fork` і `exec` у такій програмі `malloc` і `printf` заборонені.
