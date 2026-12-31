# C: проєкт — власна оболонка

Оболонка здається чарами, доки не напишеш свою. Насправді це цикл: прочитати рядок, розбити на слова, зробити `fork`, перешити дескриптори, `exec`, почекати. Тут буде програма `msh`, яка вміє конвеєри, перенаправлення, лапки, змінні, `cd` і не вмирає від Ctrl+C.

Пов'язані нотатки: [27-processes-and-pipes.md](27-processes-and-pipes.md), [28-signals.md](28-signals.md), [26-files-and-descriptors.md](26-files-and-descriptors.md), [23-allocators.md](23-allocators.md), [20-error-handling.md](20-error-handling.md).

---

## 1. План

```text
рядок ──► лексер ──► слова ──► розбір ──► команди ──► виконання ──► код виходу
"ls | wc > n"     ls, |, wc, >, n      [ls] [wc >n]     fork, pipe, dup2, exec
```

Кожна частина не знає про інші. Пам'ять на один рядок бере **арена**: рядок виконано — скинули все одразу, жодного `free` у коді розбору.

## 2. Спільний заголовок

`msh.h`

```c
#include <stddef.h>

struct arena { char *base; size_t used, cap; };
void *arena_take(struct arena *a, size_t n);

enum { MAX_WORDS = 128, MAX_COMMANDS = 16 };

enum kind { WORD, PIPE, LESS, GREAT, APPEND };
struct token { enum kind kind; char *text; };

struct command { char *argv[MAX_WORDS + 1]; int argc; const char *in, *out; int append; };
struct pipeline { struct command cmds[MAX_COMMANDS]; int n; };

int lex(struct arena *a, const char *line, int last_status, struct token *out);
int parse(const struct token *tokens, int n, struct pipeline *p);
int execute(struct pipeline *p);
```

## 3. Лексер

Правила: пробіли розділяють; усередині одинарних лапок усе дослівно; у подвійних діє `$`; `\` знімає значення наступного символу. Слово може складатися з кусків: `a"b c"'d'` — одне слово.

`lex.c`

```c
#include <ctype.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "msh.h"

void *arena_take(struct arena *a, size_t n) {
    n = (n + 15) / 16 * 16;
    if (n > a->cap - a->used) return NULL;
    void *p = a->base + a->used;
    a->used += n;
    return p;
}

struct out { char *p, *end; };

static int put(struct out *o, const char *s, size_t n) {
    if (n >= (size_t)(o->end - o->p)) return -1;
    memcpy(o->p, s, n);
    o->p += n;
    return 0;
}

static const char *expand(struct out *o, const char *s, int status) {
    char name[64], number[16];
    if (*s == '?') {
        int n = snprintf(number, sizeof number, "%d", status);
        return put(o, number, (size_t)n) ? NULL : s + 1;
    }
    size_t n = 0;
    while ((isalnum((unsigned char)s[n]) || s[n] == '_') && n < sizeof name - 1) n++;
    if (!n) return put(o, "$", 1) ? NULL : s;
    memcpy(name, s, n);
    name[n] = '\0';
    const char *value = getenv(name);
    return value && put(o, value, strlen(value)) ? NULL : s + n;
}

static const char *word(struct arena *a, const char *s, int status, char **text) {
    enum { MAX = 1024 };
    char *start = arena_take(a, MAX);
    if (!start) return NULL;
    struct out o = { start, start + MAX };
    char quote = 0;
    for (; *s && (quote || !strchr(" \t\n|<>", *s)); ) {
        if (*s == quote) {
            quote = 0;
            s++;
        } else if (!quote && (*s == '\'' || *s == '"')) {
            quote = *s++;
        } else if (*s == '$' && quote != '\'') {
            s = expand(&o, s + 1, status);
            if (!s) return NULL;
        } else {
            if (*s == '\\' && quote != '\'' && s[1]) s++;
            if (put(&o, s++, 1)) return NULL;
        }
    }
    if (quote) return NULL;
    *o.p = '\0';
    *text = start;
    return s;
}

int lex(struct arena *a, const char *s, int status, struct token *out) {
    int n = 0;
    for (;;) {
        while (*s && isspace((unsigned char)*s)) s++;
        if (!*s || *s == '#') return n;
        if (n == MAX_WORDS) return -1;
        struct token *t = &out[n++];
        t->text = NULL;
        if (*s == '|') t->kind = PIPE, s++;
        else if (*s == '<') t->kind = LESS, s++;
        else if (*s == '>' && s[1] == '>') t->kind = APPEND, s += 2;
        else if (*s == '>') t->kind = GREAT, s++;
        else {
            t->kind = WORD;
            s = word(a, s, status, &t->text);
            if (!s) return -1;
        }
    }
}
```

Кожен запис іде через `put` із межею: рядок — чужі дані.

## 4. Розбір

Граматика вміщується в рядок: `конвеєр = команда { "|" команда }`, а команда — слова й перенаправлення в будь-якому порядку.

`parse.c`

```c
#include <string.h>
#include "msh.h"

int parse(const struct token *t, int n, struct pipeline *p) {
    memset(p, 0, sizeof *p);
    if (n == 0) return 0;
    p->n = 1;
    for (int i = 0; i < n; i++) {
        struct command *c = &p->cmds[p->n - 1];
        if (t[i].kind == WORD) {
            c->argv[c->argc++] = t[i].text;
        } else if (t[i].kind == PIPE) {
            if (!c->argc || p->n == MAX_COMMANDS) return -1;
            p->n++;
        } else {
            if (i + 1 == n || t[i + 1].kind != WORD) return -1;
            if (t[i].kind == LESS) c->in = t[i + 1].text;
            else {
                c->out = t[i + 1].text;
                c->append = t[i].kind == APPEND;
            }
            i++;
        }
    }
    return p->cmds[p->n - 1].argc ? 0 : -1;
}
```

`argv` закінчується `NULL` сам: `memset` заповнив усе нулями.

## 5. Виконання

`execute.c`

```c
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
#include "msh.h"

static int complain(const char *what) {
    fprintf(stderr, "msh: %s: %s\n", what, strerror(errno));
    return 1;
}

static int builtin(struct command *c, int *status) {
    if (!strcmp(c->argv[0], "cd")) {
        const char *dir = c->argc > 1 ? c->argv[1] : getenv("HOME");
        *status = !dir || chdir(dir) ? complain(dir ? dir : "HOME") : 0;
    } else if (!strcmp(c->argv[0], "export") && c->argc == 2 && strchr(c->argv[1], '=')) {
        char *eq = strchr(c->argv[1], '=');
        *eq = '\0';
        *status = setenv(c->argv[1], eq + 1, 1) ? complain("export") : 0;
    } else if (!strcmp(c->argv[0], "exit")) {
        exit(c->argc > 1 ? atoi(c->argv[1]) : 0);
    } else {
        return 0;
    }
    return 1;
}

static int redirect(const char *path, int flags, int target) {
    int fd = open(path, flags, 0644);
    if (fd < 0) return complain(path);
    dup2(fd, target);
    close(fd);
    return 0;
}

static _Noreturn void child(struct command *c, int in, int out) {
    signal(SIGINT, SIG_DFL);
    if (in >= 0) dup2(in, STDIN_FILENO), close(in);
    if (out >= 0) dup2(out, STDOUT_FILENO), close(out);
    if (c->in && redirect(c->in, O_RDONLY, STDIN_FILENO)) _exit(1);
    if (c->out && redirect(c->out, O_WRONLY | O_CREAT | (c->append ? O_APPEND : O_TRUNC), STDOUT_FILENO)) _exit(1);
    execvp(c->argv[0], c->argv);
    int error = errno;
    dprintf(STDERR_FILENO, "msh: %s: %s\n", c->argv[0], error == ENOENT ? "command not found" : strerror(error));
    _exit(error == ENOENT ? 127 : 126);
}

int execute(struct pipeline *p) {
    int status = 0, in = -1;
    if (p->n == 1 && builtin(&p->cmds[0], &status)) return status;
    pid_t last = -1;
    fflush(NULL);
    for (int i = 0; i < p->n; i++) {
        int fds[2] = {-1, -1};
        if (i < p->n - 1 && pipe(fds)) {
            status = complain("pipe");
            break;
        }
        last = fork();
        if (last == 0) {
            if (fds[0] >= 0) close(fds[0]);
            child(&p->cmds[i], in, fds[1]);
        }
        if (in >= 0) close(in);
        if (fds[1] >= 0) close(fds[1]);
        in = fds[0];
        if (last < 0) {
            status = complain("fork");
            break;
        }
    }
    if (in >= 0) close(in);
    for (int s; ; ) {
        pid_t pid = wait(&s);
        if (pid < 0 && errno == EINTR) continue;
        if (pid < 0) break;
        if (pid == last) status = WIFEXITED(s) ? WEXITSTATUS(s) : 128 + WTERMSIG(s);
    }
    return status;
}
```

Три місця, варті уваги:

- **`cd` — вбудована.** У дитини вона змінила б теку дитини.
- **Батько закриває кінці труб** одразу після `fork`. Забудете — `wc` чекатиме вічно.
- **Порядок у `child`:** спершу труба, потім файл. Тому `a > f | b` пише у файл, а `b` отримає порожньо — як у справжніх.

## 6. Головний цикл

`main.c`

```c
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include "msh.h"

int main(void) {
    struct arena arena = { malloc(1 << 18), 0, 1 << 18 };
    if (!arena.base) return 1;
    signal(SIGINT, SIG_IGN);
    int status = 0, interactive = isatty(STDIN_FILENO);
    char *line = NULL;
    size_t cap = 0;
    for (;;) {
        if (interactive) {
            fprintf(stderr, "msh> ");
        }
        if (getline(&line, &cap, stdin) < 0) break;
        static struct token tokens[MAX_WORDS];
        static struct pipeline p;
        arena.used = 0;
        int n = lex(&arena, line, status, tokens);
        if (n < 0 || parse(tokens, n, &p)) {
            fprintf(stderr, "msh: syntax error\n");
            status = 2;
        } else if (p.n) {
            status = execute(&p);
        }
    }
    free(line);
    free(arena.base);
    return status;
}
```

Оболонка ігнорує Ctrl+C, а дитина повертає типову дію: сигнал одержить уся група, але вмирає лише команда.

## 7. Перевірка

Файл `script`:

```text
echo one two   three
echo "quoted  text" 'and $HOME' a"b"c
printf 'pear\napple\nfig\n' > fruit
sort < fruit | head -2
sort fruit | tail -n 1 >> fruit
wc -l < fruit | tr -d ' '
false
echo status $?
export NAME=Ann
echo "hello, $NAME"
mkdir sub
cd sub
ls | wc -l | tr -d ' '
nothing-here
echo $?
echo "broken
yes | head -1
exit 3
```

```sh
clang -Wall -Wextra -g -fsanitize=address,undefined main.c lex.c parse.c execute.c -o msh
./msh < script 2>&1; echo "code $?"
```

```text
$ clang -Wall -Wextra -g -fsanitize=address,undefined main.c lex.c parse.c execute.c -o msh
$ ./msh < script 2>&1; echo "code $?"
one two three
quoted  text and $HOME abc
apple
fig
4
status 1
hello, Ann
0
msh: nothing-here: command not found
127
msh: syntax error
y
code 3
```

Санітайзер мовчить: жодного виходу за межі.

Порівняти з `sh` — найкращий тест: дві програми, той самий скрипт, той самий вивід.

```text
echo a 'b c' "d e"
printf 'z\ny\nx\n' | sort | head -1
echo x > f
echo y >> f
cat < f | wc -l
echo "$NOTHING" end
true
echo $?
```

```sh
./msh < same > mine.txt; sh same > theirs.txt; cmp mine.txt theirs.txt && echo same as sh
```

```text
same as sh
```

## 8. Чого ще немає

- `&&`, `||`, `;`, `( … )` — потрібна справжня граматика з деревом;
- `*` — `glob(3)`;
- фонові завдання й Ctrl+Z — групи процесів (`setpgid`, `tcsetpgrp`): найскладніша частина справжніх оболонок;
- історія й редагування рядка — `readline`.

Є й тонкий відступ від правил: справжня оболонка розбиває **незацитовану** змінну на слова: `x="a b"; ls $x` — два аргументи. Наша — ні. З тієї ж причини порожня змінна без лапок у `sh` зникає зовсім, а в нас лишається порожнім словом. Саме через це розбиття у bash радять завжди писати `"$x"`.

## Ключовий приклад: чому `wc` не закінчується

У першій версії `ls | wc -l` зависала.

**Спосіб 1 — подумати, на що чекає `wc`.** На кінець вводу. Кінець настане, коли закриють **усі** копії кінця для запису. Хто ще тримає? Батько.

**Спосіб 2 — подивитися.** `lsof -p <номер>` покаже відкриту трубу в `msh`.

**Спосіб 3 — перерахувати.** Після `fork` кінець для запису є в дитини-`ls` і в батька — два. `ls` свій закрив, виходячи. Лишився один.

**Урок:** після кожного `fork` питайте: хто тепер тримає кожен дескриптор і хто його закриє?

## Кілька способів зрозуміти

- **Диригент.** Оболонка сама нічого не грає: розсаджує музикантів і з'єднує їх.
- **Телефоністка.** `dup2` перевставляє штекери, і абоненти не знають, хто на тому кінці.
- **Компілятор у мініатюрі:** лексер, розбір, виконання — ті самі частини, що й у великому.

## Передбачте

1. `cd sub | cat` у нашій оболонці. Чи зміниться тека?

*Міркування:* ні. У конвеєрі вбудовані не працюють: `cd` виконується в дитині, причому як програма.

2. `echo a > x > y`. Куди потрапить?

*Міркування:* у `y`. Наша друге перенаправлення просто записує поверх першого, а `sh` ще й створить порожній `x`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не закрити трубу в батька | зависання | закрити одразу після `fork` |
| `wait` після **кожної** команди конвеєра | зависання, коли труба повна | спершу запустити всі |
| Перенаправити в батька | зіпсовано саму оболонку | лише в дитині |
| Код виходу від довільної дитини | хибний `$?` | від останньої |
| Не скинути `SIGINT` у дитини | Ctrl+C не діє | `SIG_DFL` перед `exec` |

## Шпаргалка

- Рядок → слова → команди → процеси.
- Вбудоване: `cd`, `export`, `exit` — усе, що міняє саму оболонку.
- `pipe` → `fork` → `dup2` → `close` → `exec`.
- 127 — не знайдено, 126 — не виконується, 128 + n — сигнал.

## Задачі для закріплення

### Рівень 1. Зрозуміти

**1.** Чому `export` мусить бути вбудованою?

**2.** Скільки процесів створить `a | b | c > f`?

### Рівень 2. Змінити

**3.** Де додати перенаправлення помилок `2>`?

**4.** Чому `lex` повертає помилку для слова, довшого за 1023 символи, а не обрізає?

### Рівень 3. Написати

**5.** Додайте `;`, `&&` і `||`, не чіпаючи решти: напишіть функцію, яка ділить рядок на частини, враховуючи лапки.

**6.** Розкрийте `*` і `?` у слові за допомогою `glob`.

### Рівень 4. Глибше

**7.** Чому справжні оболонки кладуть кожен конвеєр в окрему групу процесів?

**8.** Наша оболонка викликає `wait`, доки є діти. Що зламається з появою фонових завдань?

### Відповіді

1. Вона змінює середовище **оболонки**, яке успадкують наступні команди. Програма змінила б лише своє.

2. Три. Перенаправлення процесу не потребує.

3. У лексері — новий вид токена (`2>` на початку слова), у `command` — поле `err`, у `child` — ще один `redirect(…, STDERR_FILENO)`. Розбір і виконання конвеєра не змінюються.

4. Обрізана команда — **інша** команда. `rm build-old` замість `rm build-old-2` гірше за відмову.

5. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <string.h>

   enum join { ALWAYS, AND, OR };
   struct part { const char *start; size_t len; enum join before; };

   static int split(const char *s, struct part *out, int cap) {
       int n = 0;
       enum join before = ALWAYS;
       const char *start = s;
       char quote = 0;
       for (;; s++) {
           size_t skip = 0;
           enum join next = ALWAYS;
           if (*s && quote) {
               if (*s == quote) quote = 0;
               continue;
           }
           if (*s == '\'' || *s == '"') {
               quote = *s;
               continue;
           }
           if (*s == '\\' && s[1]) {
               s++;
               continue;
           }
           if (*s == ';') skip = 1;
           else if (!strncmp(s, "&&", 2)) skip = 2, next = AND;
           else if (!strncmp(s, "||", 2)) skip = 2, next = OR;
           else if (*s) continue;
           if (n == cap) return -1;
           out[n++] = (struct part){ start, (size_t)(s - start), before };
           if (!*s) return n;
           s += skip - 1;
           start = s + 1;
           before = next;
       }
   }

   int main(void) {
       struct part p[8];
       int n = split("make && ./run 'a;b' || echo failed; echo done", p, 8);
       for (int i = 0; i < n; i++) printf("%d[%.*s] ", p[i].before, (int)p[i].len, p[i].start);
       putchar('\n');
       return 0;
   }
   ```

   ```text
   ▶ 0[make ] 1[ ./run 'a;b' ] 2[ echo failed] 0[ echo done]
   ```
   Виконувати: `ALWAYS` — завжди; `AND` — якщо `status == 0`; `OR` — якщо ні. Пропущена частина статусу не змінює.

6. Один з розв'язків:

   ```c
   #include <fcntl.h>
   #include <glob.h>
   #include <stdio.h>
   #include <unistd.h>

   int main(void) {
       const char *names[] = {"a.txt", "b.txt", "c.md"};
       for (int i = 0; i < 3; i++) close(open(names[i], O_CREAT | O_WRONLY, 0600));
       glob_t g;
       if (glob("?.txt", GLOB_NOCHECK, NULL, &g)) return 1;
       glob("*.none", GLOB_NOCHECK | GLOB_APPEND, NULL, &g);
       for (size_t i = 0; i < g.gl_pathc; i++) printf("%s ", g.gl_pathv[i]);
       putchar('\n');
       globfree(&g);
       return 0;
   }
   ```

   ```text
   ▶ a.txt b.txt *.none
   ```
   `GLOB_NOCHECK` лишає взірець як є, коли нічого не знайдено, — так само робить `sh`. Розкривати можна лише незацитовані слова, тож лексер має запам'ятати, чи були лапки.

7. Щоб Ctrl+C та Ctrl+Z діяли на весь конвеєр і лише на нього. Термінал надсилає сигнал групі переднього плану; оболонка перемикає її через `tcsetpgrp`.

8. `wait` чекатиме й на них. Потрібен `waitpid` за групою конвеєра, а фонові забирати за `SIGCHLD` або перед кожним запрошенням із `WNOHANG`.
