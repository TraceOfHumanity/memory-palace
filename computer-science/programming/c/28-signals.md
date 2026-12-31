# C: сигнали

Ctrl+C, `kill`, ділення на нуль, «дитина закінчилася» — усе це **сигнали**: ядро перериває вашу програму між двома інструкціями й викликає обробник. Між **будь-якими** двома. Тому обробник сигналу — найнебезпечніше місце програми на C, і правильний зазвичай має один рядок.

Пов'язані нотатки: [27-processes-and-pipes.md](27-processes-and-pipes.md), [20-error-handling.md](20-error-handling.md), [30-atomics.md](30-atomics.md), [[01 Ядро, процеси й системні виклики]].

---

## 1. Хто й навіщо

| Сигнал | Звідки | Типово |
|---|---|---|
| `SIGINT` | Ctrl+C | завершити |
| `SIGTERM` | `kill`, система, Docker | завершити |
| `SIGKILL`, `SIGSTOP` | `kill -9` | **не перехопити** |
| `SIGSEGV`, `SIGBUS`, `SIGFPE` | ваша помилка | завершити, дамп |
| `SIGABRT` | `abort`, `assert` | завершити, дамп |
| `SIGCHLD` | дитина змінила стан | нічого |
| `SIGPIPE` | запис у закриту трубу чи сокет | завершити |
| `SIGHUP` | закрито термінал; для серверів — «перечитай налаштування» | завершити |

## 2. Поставити обробник

`signal()` історично поводився по-різному в різних системах. Беріть `sigaction`:

```c
#include <signal.h>
#include <stdio.h>
#include <string.h>

static volatile sig_atomic_t got;

static void on_signal(int number) { got = number; }

int main(void) {
    struct sigaction action;
    memset(&action, 0, sizeof action);
    action.sa_handler = on_signal;
    sigemptyset(&action.sa_mask);
    action.sa_flags = SA_RESTART;
    if (sigaction(SIGTERM, &action, NULL)) return 1;
    raise(SIGTERM);
    printf("still alive, got SIGTERM: %d\n", got == SIGTERM);
    return 0;
}
```

```text
▶ still alive, got SIGTERM: 1
```

- `sa_mask` — які сигнали відкласти, поки працює обробник.
- `SA_RESTART` — перервані `read` і `write` продовжити самим. Без нього вони повертають `EINTR`.

## 3. Що можна всередині

Уявіть: `malloc` узяв свій замок і почав міняти список. Тут прилетів сигнал, обробник викликав `printf`, а той — `malloc`. Замок зачинено, відчинити нікому: глухий кут.

Тому дозволено лише функції, **безпечні для сигналів**: `write`, `_exit`, `read`, `waitpid`, `sigaction`, `kill` та кілька десятків інших. `printf`, `malloc`, `free`, `exit`, `syslog` — ні.

Зі змінних — лише `volatile sig_atomic_t` або атомарні без замка:

- `sig_atomic_t` — запис неподільний;
- `volatile` — щоб головний цикл **перечитував** змінну, а не тримав у регістрі.

І збережіть `errno`, якщо обробник щось викликає: він вклинився між чужим викликом і чужою перевіркою.

## 4. Коректне завершення

Обробник ставить прапорець, а працює головний цикл:

```c
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static volatile sig_atomic_t stop;
static void on_stop(int s) { (void)s; stop = 1; }

int main(void) {
    struct sigaction a;
    memset(&a, 0, sizeof a);
    a.sa_handler = on_stop;
    sigaction(SIGINT, &a, NULL);
    sigaction(SIGALRM, &a, NULL);
    alarm(1);
    int turns = 0;
    while (!stop) {
        usleep(50000);
        turns++;
    }
    printf("worked: %s, cleaning up\n", turns > 5 ? "yes" : "no");
    return 0;
}
```

```text
▶ worked: yes, cleaning up
```

`docker stop` надсилає `SIGTERM`, чекає десять секунд і вбиває `SIGKILL`. Ці десять секунд — ваш час дописати дані.

## 5. Прогалина між перевіркою і сном

```c
while (!stop) pause();
```

Сигнал прийшов **після** перевірки й **до** `pause` — прапорець стоїть, а програма спить. Два правильні виходи:

**Труба до самого себе** (self-pipe): обробник пише байт у трубу, а головний цикл чекає на неї разом із сокетами через `poll`.

```c
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static int wake[2];

static void on_signal(int number) {
    int saved = errno;
    unsigned char byte = (unsigned char)number;
    (void)!write(wake[1], &byte, 1);
    errno = saved;
}

int main(void) {
    if (pipe(wake)) return 1;
    fcntl(wake[1], F_SETFL, O_NONBLOCK);
    struct sigaction a;
    memset(&a, 0, sizeof a);
    a.sa_handler = on_signal;
    a.sa_flags = SA_RESTART;
    sigaction(SIGALRM, &a, NULL);
    sigaction(SIGTERM, &a, NULL);
    alarm(1);

    for (;;) {
        struct pollfd p = { .fd = wake[0], .events = POLLIN };
        if (poll(&p, 1, -1) < 0) {
            if (errno == EINTR) continue;
            return 1;
        }
        unsigned char byte;
        if (read(wake[0], &byte, 1) != 1) continue;
        printf("%s\n", byte == SIGALRM ? "tick" : "terminating");
        if (byte == SIGTERM) return 0;
        raise(SIGTERM);
    }
}
```

```text
▶ tick
▶ terminating
```

Сигнал став звичайною **подією**, і обробляє її звичайний код, де можна все. На Linux для цього є `signalfd`, на macOS — `kqueue`.

**`sigsuspend`/`ppoll`:** заблокувати сигнал, перевірити прапорець, а тоді одним неподільним викликом відкрити сигнал і заснути.

## 6. Сигнали не рахують

Поки сигнал чекає, другий такий самий **зливається** з першим. Три дитини закінчилися одночасно — `SIGCHLD` може бути один. Тому забирають усіх:

```c
#include <errno.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

static volatile sig_atomic_t reaped;

static void on_child(int s) {
    (void)s;
    int saved = errno;
    while (waitpid(-1, NULL, WNOHANG) > 0) reaped++;
    errno = saved;
}

int main(void) {
    struct sigaction a;
    memset(&a, 0, sizeof a);
    a.sa_handler = on_child;
    a.sa_flags = SA_RESTART;
    sigaction(SIGCHLD, &a, NULL);
    for (int i = 0; i < 5; i++) if (fork() == 0) _exit(0);
    for (int i = 0; i < 100 && reaped < 5; i++) usleep(10000);
    printf("reaped %d\n", (int)reaped);
    return 0;
}
```

```text
▶ reaped 5
```

## 7. `SIGPIPE`

Клієнт закрив з'єднання, сервер пише відповідь — і **вмирає** без жодного повідомлення. Тому сервери починають зі слів:

```c
#include <errno.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(void) {
    signal(SIGPIPE, SIG_IGN);
    int p[2];
    if (pipe(p)) return 1;
    close(p[0]);
    ssize_t n = write(p[1], "x", 1);
    printf("%zd %s\n", n, strerror(errno));
    return 0;
}
```

```text
▶ -1 Broken pipe
```

Тепер це звичайна помилка `EPIPE`. А утиліті, що стоїть у трубі, навпаки, краще лишити типову поведінку.

## 8. `SIGSEGV` перехоплювати?

Після нього продовжувати нічого: стан зіпсовано. Повернення з обробника виконає ту саму інструкцію знову. Розумне застосування одне: записати слід через `write` і завершитися, повернувши типову дію та надіславши собі сигнал ще раз, щоб лишився дамп.

## Ключовий приклад: обмежити час дитини

Запустити команду й дати їй не більше секунди.

**Спосіб 1 — `alarm` у дитини.** Перед `exec`: `alarm(1)`. Таймер переживає `exec`, `SIGALRM` уб'є. Один рядок, але лише секунди, і програма може його перехопити.

**Спосіб 2 — перевіряти.** `waitpid(…, WNOHANG)` у циклі з короткими снами. Просто, але або марнуємо час, або запізнюємося.

**Спосіб 3 — труба, яку закриє смерть.** Дитина успадковує кінець для запису; `poll` на другому кінці прокинеться, коли вона помре, або за часом.

```c
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

static const char *run_limited(char *const argv[], int ms) {
    int p[2], status;
    if (pipe(p)) return "error";
    pid_t pid = fork();
    if (pid == 0) {
        close(p[0]);
        execvp(argv[0], argv);
        _exit(127);
    }
    close(p[1]);
    struct pollfd f = { .fd = p[0], .events = POLLIN };
    int ready = poll(&f, 1, ms);
    if (ready == 0) kill(pid, SIGKILL);
    close(p[0]);
    waitpid(pid, &status, 0);
    return WIFSIGNALED(status) ? "killed" : "finished";
}

int main(void) {
    printf("%s ", run_limited((char *[]){"true", NULL}, 1000));
    printf("%s\n", run_limited((char *[]){"sleep", "5", NULL}, 200));
    return 0;
}
```

```text
▶ finished killed
```

**Урок:** найнадійніше перетворити «щось сталося» на дескриптор. Тоді всі події чекають в одному місці, і перегонів немає.

## Кілька способів зрозуміти

- **Дзвінок у двері під час операції.** Не біжіть відчиняти зі скальпелем. Зробіть позначку «хтось приходив» і гляньте, коли закінчите.
- **Лампочка, а не лічильник.** Десять натискань — вона просто світиться.
- **Переривання процесора,** тільки для програм: той самий механізм, поверхом вище.

## Передбачте

1. `while (!stop) { }` з `static int stop` і `-O2`. Чи закінчиться?

*Міркування:* може ніколи: компілятор прочитає `stop` раз. Потрібне `volatile sig_atomic_t`.

2. Прийшли `SIGTERM` і `SIGINT` майже разом, обробник один. Чи може він перервати сам себе?

*Міркування:* так: поки працює обробник `SIGTERM`, заблоковано лише `SIGTERM`. Додайте `SIGINT` у `sa_mask`.

3. Процес у стані `D` (чекає на диск) не вмирає від `kill -9`. Чому?

*Міркування:* сигнал доставлять, коли процес вийде з ядра. Доки диск мовчить, він там.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `printf`, `malloc` в обробнику | зависання раз на місяць | прапорець або байт у трубу |
| Звичайна змінна | цикл не бачить зміни | `volatile sig_atomic_t` |
| Один `wait` на `SIGCHLD` | зомбі | цикл із `WNOHANG` |
| Не зберегти `errno` | чужа помилка в головному коді | зберегти й повернути |
| Забути про `SIGPIPE` | сервер мовчки гине | `SIG_IGN` |
| `kill -9` як звичка | дані не дописано | спершу `SIGTERM` |

## Шпаргалка

- `sigaction` + `SA_RESTART`.
- Обробник: прапорець або `write` у трубу. Все.
- `volatile sig_atomic_t`.
- Сигнали зливаються: забирати всіх.
- `SIGKILL` і `SIGSTOP` не перехопити.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього можна в обробнику: `write`, `free`, `_exit`, `exit`, `fprintf(stderr, …)`, `waitpid`?

**2.** Чим `SIGTERM` кращий за `SIGKILL`?

### Рівень 2. Прокрутіть у голові

**3.** Що виведе програма?

```c
#include <signal.h>
#include <stdio.h>

static volatile sig_atomic_t n;
static void inc(int s) { (void)s; n++; }

int main(void) {
    signal(SIGUSR1, inc);
    sigset_t set;
    sigemptyset(&set);
    sigaddset(&set, SIGUSR1);
    sigprocmask(SIG_BLOCK, &set, NULL);
    for (int i = 0; i < 5; i++) raise(SIGUSR1);
    int before = n;
    sigprocmask(SIG_UNBLOCK, &set, NULL);
    printf("%d %d\n", before, (int)n);
    return 0;
}
```

**4.** Чому `n++` в обробнику й `n--` у головній програмі можуть дати хибний результат навіть із `volatile sig_atomic_t`?

### Рівень 3. Написати

**5.** Напишіть обробник падіння, що друкує `crash` і лишає типову дію (код завершення за сигналом).

**6.** Перетворіть `SIGHUP` на «перечитай налаштування» без перегонів: обробник лише ставить прапорець, робота — у циклі.

### Рівень 4. Глибше

**7.** Кому з потоків дістанеться сигнал, надісланий процесові?

**8.** Чому процес номер 1 у контейнері не вмирає від `SIGTERM`?

### Відповіді

1. `write`, `_exit`, `waitpid`.

2. Його можна перехопити: дописати файли, закрити з'єднання, прибрати тимчасове.

3. `0 1`. Поки заблоковано, п'ять сигналів злилися в один.

4. Неподільні лише окремі читання й запис. `n--` — це читання, віднімання, запис; сигнал може вклинитися посередині. Потрібен атомарний тип або блокування сигналу.

5. Один з розв'язків:

   ```c
   #include <signal.h>
   #include <string.h>
   #include <unistd.h>

   static void on_crash(int number) {
       static const char text[] = "crash, saving log\n";
       (void)!write(STDERR_FILENO, text, sizeof text - 1);
       signal(number, SIG_DFL);
       raise(number);
   }

   int main(void) {
       struct sigaction a;
       memset(&a, 0, sizeof a);
       a.sa_handler = on_crash;
       sigaction(SIGABRT, &a, NULL);
       raise(SIGABRT);
       return 0;
   }
   ```

   ```text
   ▶ (stderr) crash, saving log
   💥 сигнал SIGABRT
   ```
   Під час обробки сам сигнал заблоковано, тож `raise` спрацює відразу після виходу, вже з типовою дією.

6. Один з розв'язків:

   ```c
   #include <signal.h>
   #include <stdio.h>
   #include <string.h>

   static volatile sig_atomic_t reload = 1;
   static void on_hup(int s) { (void)s; reload = 1; }

   int main(void) {
       struct sigaction a;
       memset(&a, 0, sizeof a);
       a.sa_handler = on_hup;
       a.sa_flags = SA_RESTART;
       sigaction(SIGHUP, &a, NULL);
       int version = 0;
       for (int request = 1; request <= 4; request++) {
           if (reload) {
               reload = 0;
               version++;
           }
           printf("request %d uses config %d\n", request, version);
           if (request == 2) raise(SIGHUP);
       }
       return 0;
   }
   ```

   ```text
   ▶ request 1 uses config 1
   ▶ request 2 uses config 1
   ▶ request 3 uses config 2
   ▶ request 4 uses config 2
   ```
   Прапорець скидають **до** читання налаштувань: якщо сигнал прийде під час читання, перечитаємо ще раз.

7. Будь-якому, що його не заблокував. Тому в програмах із потоками сигнали блокують скрізь, а один окремий потік чекає на них через `sigwait` і може робити що завгодно, бо це вже не обробник.

8. Ядро не застосовує до процесу 1 типових дій: без власного обробника сигнал просто зникає. Тому потрібен обробник або маленький `init` (`docker run --init`).
