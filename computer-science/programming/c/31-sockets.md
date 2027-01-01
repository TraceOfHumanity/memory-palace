# C: мережа через сокети

Сокет — теж дескриптор: `read`, `write`, `close` працюють, як завжди. Уся новина — як його отримати й що TCP **не** зберігає меж ваших повідомлень. Ця нотатка веде від першого з'єднання до сервера, який в одному потоці обслуговує багатьох.

Пов'язані нотатки: [26-files-and-descriptors.md](26-files-and-descriptors.md), [21-bytes-and-binary-formats.md](21-bytes-and-binary-formats.md), [28-signals.md](28-signals.md), [[19 Ввід-вивід і цикл подій зсередини]], [[08 Мережа нижче HTTP]], [[09 Порти, сокети й UDP]], [[10 TCP — з'єднання й надійність]].

---

## 1. Дві сторони

```text
сервер                         клієнт
socket                         getaddrinfo
bind     (адреса й порт)       socket
listen                         connect  ──┐
accept   ◄───────────────────────────────┘
read / write  ◄──────────────► read / write
close                          close
```

`accept` повертає **новий** дескриптор на кожне з'єднання. Перший лише приймає.

## 2. Адреса

`getaddrinfo` перетворює ім'я й порт на готові адреси, IPv4 та IPv6:

`net.h`

```c
#include <errno.h>
#include <netdb.h>
#include <netinet/in.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static inline int listen_local(uint16_t *port) {
    int fd = socket(AF_INET, SOCK_STREAM, 0), yes = 1;
    if (fd < 0) return -1;
    struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(*port), .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
    socklen_t len = sizeof a;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof yes);
    if (bind(fd, (struct sockaddr *)&a, sizeof a) || listen(fd, 16) || getsockname(fd, (struct sockaddr *)&a, &len)) {
        close(fd);
        return -1;
    }
    *port = ntohs(a.sin_port);
    return fd;
}

static inline int connect_to(const char *host, uint16_t port) {
    char service[8];
    snprintf(service, sizeof service, "%u", (unsigned)port);
    struct addrinfo hints = { .ai_family = AF_UNSPEC, .ai_socktype = SOCK_STREAM }, *list;
    if (getaddrinfo(host, service, &hints, &list)) return -1;
    int fd = -1;
    for (struct addrinfo *a = list; a; a = a->ai_next) {
        fd = socket(a->ai_family, a->ai_socktype, a->ai_protocol);
        if (fd < 0) continue;
        if (!connect(fd, a->ai_addr, a->ai_addrlen)) break;
        close(fd);
        fd = -1;
    }
    freeaddrinfo(list);
    return fd;
}

static inline int send_all(int fd, const void *data, size_t n) {
    for (const char *p = data; n; ) {
        ssize_t w = write(fd, p, n);
        if (w < 0 && errno == EINTR) continue;
        if (w <= 0) return -1;
        p += w;
        n -= (size_t)w;
    }
    return 0;
}
```

- `INADDR_LOOPBACK` — лише ця машина. `INADDR_ANY` відкриє порт для всієї мережі; ставте його свідомо.
- `SO_REUSEADDR` — щоб після перезапуску не чекати, поки порт «вистигне» (`TIME_WAIT`).
- Порт 0 — «дай будь-який вільний»; зручно для тестів.
- `htons`, `htonl` — у мережевий порядок байтів.
- Спробувати **всі** адреси: ім'я може мати IPv6, якого немає в цій мережі.

## 3. Перше з'єднання

```c
#include <pthread.h>
#include "net.h"

static void *server(void *arg) {
    int client = accept(*(int *)arg, NULL, NULL);
    char buf[64];
    ssize_t n;
    while ((n = read(client, buf, sizeof buf)) > 0) if (send_all(client, buf, (size_t)n)) break;
    close(client);
    return NULL;
}

int main(void) {
    uint16_t port = 0;
    int listener = listen_local(&port);
    if (listener < 0) return perror("listen"), 1;
    pthread_t t;
    pthread_create(&t, NULL, server, &listener);
    int fd = connect_to("127.0.0.1", port);
    if (fd < 0) return 1;
    send_all(fd, "ping", 4);
    shutdown(fd, SHUT_WR);
    char reply[64] = {0};
    size_t got = 0;
    for (ssize_t n; (n = read(fd, reply + got, sizeof reply - 1 - got)) > 0; ) got += (size_t)n;
    printf("%zu bytes: %s\n", got, reply);
    pthread_join(t, NULL);
    close(fd);
    return close(listener);
}
```

```text
▶ 4 bytes: ping
```

`shutdown(fd, SHUT_WR)` — «я все сказав, але ще слухаю». Сервер побачить `read == 0` і закінчить.

## 4. TCP — потік, а не повідомлення

Надіслали `"AB"` і `"CD"` — другий бік може прочитати `ABCD`, або `A` і `BCD`. Межі треба позначити самим:

- **роздільник** — рядки, HTTP-заголовки;
- **довжина попереду** — майже всі двійкові протоколи.

```c
#include "net.h"

static int send_message(int fd, const char *text) {
    size_t n = strlen(text);
    unsigned char head[2] = { (unsigned char)(n >> 8), (unsigned char)n };
    return n > 0xFFFF || send_all(fd, head, 2) || send_all(fd, text, n) ? -1 : 0;
}

static int read_exact(int fd, void *data, size_t n) {
    for (char *p = data; n; ) {
        ssize_t r = read(fd, p, n);
        if (r < 0 && errno == EINTR) continue;
        if (r <= 0) return -1;
        p += r;
        n -= (size_t)r;
    }
    return 0;
}

static int read_message(int fd, char *out, size_t cap) {
    unsigned char head[2];
    if (read_exact(fd, head, 2)) return -1;
    size_t n = (size_t)head[0] << 8 | head[1];
    if (n >= cap || read_exact(fd, out, n)) return -1;
    out[n] = '\0';
    return (int)n;
}

int main(void) {
    int pair[2];
    if (socketpair(AF_UNIX, SOCK_STREAM, 0, pair)) return 1;
    send_message(pair[0], "AB");
    send_message(pair[0], "hello world");
    close(pair[0]);
    char text[32];
    for (int n; (n = read_message(pair[1], text, sizeof text)) >= 0; ) printf("%d: %s\n", n, text);
    return close(pair[1]);
}
```

```text
▶ 2: AB
▶ 11: hello world
```

`n >= cap` — межа, без якої чужий відправник керував би вашою пам'яттю.

`socketpair` дає два з'єднані сокети без мережі: чудово для тестів.

## 5. Багато клієнтів в одному потоці

Блокувальний `read` чекає на одного, решта стоїть. Замість цього питають ядро: «**хто** готовий?»

`chat.c`

```c
#include <poll.h>
#include <signal.h>
#include "net.h"

enum { MAX = 64 };

int main(void) {
    uint16_t port = 0;
    int listener = listen_local(&port);
    if (listener < 0) return 1;
    signal(SIGPIPE, SIG_IGN);
    struct pollfd fds[MAX] = {{ .fd = listener, .events = POLLIN }};
    int n = 1, served = 0;
    printf("%u\n", (unsigned)port);
    fflush(stdout);
    while (served < 3) {
        if (poll(fds, (nfds_t)n, -1) < 0 && errno != EINTR) return 1;
        for (int i = n - 1; i > 0; i--) {
            if (!(fds[i].revents & (POLLIN | POLLHUP | POLLERR))) continue;
            char buf[256];
            ssize_t got = read(fds[i].fd, buf, sizeof buf);
            if (got > 0) {
                for (int k = 1; k < n; k++) if (k != i) send_all(fds[k].fd, buf, (size_t)got);
            } else {
                close(fds[i].fd);
                fds[i] = fds[--n];
                served++;
            }
        }
        if (fds[0].revents & POLLIN && n < MAX) {
            int client = accept(listener, NULL, NULL);
            if (client >= 0) fds[n++] = (struct pollfd){ .fd = client, .events = POLLIN };
        }
    }
    return 0;
}
```

```sh
clang -Wall -Wextra chat.c -o chat
(./chat > port & sleep 0.3; (sleep 1.2 | nc 127.0.0.1 $(cat port) > bob.txt) & (sleep 1.2 | nc 127.0.0.1 $(cat port) > eve.txt) & sleep 0.4; (echo "hi from ann"; sleep 0.2) | nc 127.0.0.1 $(cat port); wait)
sleep 1.3; cat bob.txt eve.txt
```

```text
$ clang -Wall -Wextra chat.c -o chat
$ (./chat > port & sleep 0.3; (sleep 1.2 | nc 127.0.0.1 $(cat port) > bob.txt) & (sleep 1.2 | nc 127.0.0.1 $(cat port) > eve.txt) & sleep 0.4; (echo "hi from ann"; sleep 0.2) | nc 127.0.0.1 $(cat port); wait)
$ sleep 1.3; cat bob.txt eve.txt
hi from ann
hi from ann
```

Чат на трьох без жодного потоку. Прохід **з кінця** дозволяє викинути закритий елемент, поставивши на його місце останній.

Чого тут бракує для справжнього сервера: `send_all` чекає на повільного клієнта, і через нього стоять усі. Правильно — неблокувальні сокети, **буфер на відправлення в кожного** і подія `POLLOUT`, лише коли він непорожній.

| Виклик | Де | На 10 000 з'єднань |
|---|---|---|
| `select` | усюди | не більш як 1024 дескриптори |
| `poll` | POSIX | щоразу весь список |
| `epoll` | Linux | лише готові |
| `kqueue` | macOS, BSD | лише готові |

На `epoll`/`kqueue` стоять nginx, Redis і libuv, а отже Node.js.

## 6. UDP

Окремі посилки: межі зберігаються, але посилка може загубитися, повторитися, прийти не по черзі. `socket(AF_INET, SOCK_DGRAM, 0)`, далі `sendto` і `recvfrom`. Беруть для DNS, ігор, відео.

```c
#include <arpa/inet.h>
#include "net.h"

int main(void) {
    int a = socket(AF_INET, SOCK_DGRAM, 0), b = socket(AF_INET, SOCK_DGRAM, 0);
    struct sockaddr_in addr = { .sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
    socklen_t len = sizeof addr;
    if (bind(b, (struct sockaddr *)&addr, sizeof addr) || getsockname(b, (struct sockaddr *)&addr, &len)) return 1;
    sendto(a, "one", 3, 0, (struct sockaddr *)&addr, len);
    sendto(a, "two!", 4, 0, (struct sockaddr *)&addr, len);
    char buf[16];
    ssize_t first = recvfrom(b, buf, sizeof buf, 0, NULL, NULL);
    ssize_t second = recvfrom(b, buf, sizeof buf, 0, NULL, NULL);
    printf("%zd %zd\n", first, second);
    close(a);
    return close(b);
}
```

```text
▶ 3 4
```

## 7. Час

Сервер, що чекає без межі, можна заповнити мовчазними клієнтами. Ставте межу: третій аргумент `poll`, або `SO_RCVTIMEO`. З'єднання може зникнути без жодного пакета (витягли кабель) — тоді допомагають лише межа часу або `SO_KEEPALIVE`.

## Ключовий приклад: прочитати рядок із сокета

Протокол: команда закінчується `\n`.

**Спосіб 1 — один `read` і надія.** Працює на своїй машині, де все приходить разом. У мережі — половина команди.

**Спосіб 2 — читати по байту.** Правильно, але системний виклик на кожен байт.

**Спосіб 3 — буфер на з'єднання.** Дочитуємо скільки дають, віддаємо цілі рядки, хвіст лишаємо.

```c
#include "net.h"

struct conn { int fd; size_t len; char buf[64]; };

static int next_line(struct conn *c, char *line) {
    for (;;) {
        char *end = memchr(c->buf, '\n', c->len);
        if (end) {
            size_t n = (size_t)(end - c->buf);
            memcpy(line, c->buf, n);
            line[n] = '\0';
            c->len -= n + 1;
            memmove(c->buf, end + 1, c->len);
            return 1;
        }
        if (c->len == sizeof c->buf) return -1;
        ssize_t r = read(c->fd, c->buf + c->len, sizeof c->buf - c->len);
        if (r < 0 && errno == EINTR) continue;
        if (r <= 0) return (int)r;
        c->len += (size_t)r;
    }
}

int main(void) {
    int pair[2];
    if (socketpair(AF_UNIX, SOCK_STREAM, 0, pair)) return 1;
    send_all(pair[0], "GET a\nSET b", 11);
    send_all(pair[0], " 5\nQUIT\n", 8);
    close(pair[0]);
    struct conn c = { .fd = pair[1] };
    char line[64];
    while (next_line(&c, line) > 0) printf("[%s] ", line);
    putchar('\n');
    return close(pair[1]);
}
```

```text
▶ [GET a] [SET b 5] [QUIT]
```

Повний буфер без `\n` — відмова: інакше клієнт, що не надсилає кінця рядка, займав би пам'ять без меж.

**Урок:** скільки прийшло за один `read` — випадковість. Протокол живе в буфері, а не у викликах.

## Кілька способів зрозуміти

- **Водогін і пошта.** TCP — труба: вода без міток. UDP — листівки: кожна ціла, але може не дійти.
- **Черговий на ресепшні.** `accept` — черговий, що веде гостя в окрему кімнату й повертається до дверей.
- **Офіціант.** Один обслуговує весь зал, бо підходить лише до тих, хто підняв руку (`poll`).

## Передбачте

1. `write` у сокет повернув успіх. Чи отримав клієнт дані?

*Міркування:* ні: вони в буфері ядра. Знати напевно можна лише з відповіді самої програми на тому боці.

2. Клієнт закрив з'єднання, `poll` каже `POLLIN`. Чому?

*Міркування:* «можна читати не чекаючи»: `read` негайно поверне 0.

3. Сервер перезапустили: `bind: Address already in use`.

*Міркування:* старі з'єднання в `TIME_WAIT`. Потрібен `SO_REUSEADDR` **до** `bind`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Один `read` — одне повідомлення | ламається в справжній мережі | буфер і межі |
| Забути `htons` | інший порт | `htons`, `ntohs` |
| Не вимкнути `SIGPIPE` | сервер гине мовчки | `SIG_IGN` |
| Не закрити дескриптор клієнта | `EMFILE` за день | `close` на кожній гілці |
| Довіряти довжині з мережі | переповнення буфера | порівняти з місткістю |
| Слухати на `INADDR_ANY` без потреби | доступно всім | `INADDR_LOOPBACK` |

## Шпаргалка

- Сервер: `socket, setsockopt, bind, listen, accept`.
- Клієнт: `getaddrinfo`, перебрати адреси, `connect`.
- 0 від `read` — той бік закінчив.
- Межі: довжина або роздільник, буфер на з'єднання.
- Багато клієнтів — `poll`, далі `epoll`/`kqueue`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки дескрипторів відкриває сервер, що обслуговує 100 клієнтів?

**2.** Який протокол для: а) передачі файлу; б) голосу наживо; в) запиту DNS?

### Рівень 2. Знайти

**3.** Що не так?

```c
char buf[1024];
int n = read(fd, buf, 1024);
buf[n] = '\0';
```

### Рівень 3. Написати

**4.** Напишіть найменший HTTP-сервер: відповідає на один запит і завершується. Перевірте `curl`.

**5.** Додайте читання з межею часу: функція повертає −2, якщо даних немає 100 мс.

**6.** Передайте файл по сокету й перевірте, що він збігся. Скористайтеся `socketpair` і `fork`.

### Рівень 4. Глибше

**7.** Чому сервер із потоком на клієнта погано тримає 10 000 з'єднань?

**8.** Дрібні повідомлення затримуються на 40 мс. Що це?

### Відповіді

1. 101 сокет і стандартні три.

2. а) TCP; б) UDP: запізнілий звук не потрібен; в) UDP, а для великих відповідей TCP.

3. За 1024 байтів запис за межею масиву, а за помилки `n == -1` — перед його початком. Читати `sizeof buf - 1` і перевірити `n`.

4. `http.c`

   ```c
   #include "net.h"

   int main(void) {
       uint16_t port = 0;
       int listener = listen_local(&port);
       if (listener < 0) return 1;
       printf("%u\n", (unsigned)port);
       fflush(stdout);
       int c = accept(listener, NULL, NULL);
       char request[2048];
       size_t len = 0;
       request[0] = '\0';
       while (!strstr(request, "\r\n\r\n") && len < sizeof request - 1) {
           ssize_t n = read(c, request + len, sizeof request - 1 - len);
           if (n <= 0) return 1;
           len += (size_t)n;
           request[len] = '\0';
       }
       char method[8], path[256], body[300], head[128];
       if (sscanf(request, "%7s %255s", method, path) != 2) return 1;
       int size = snprintf(body, sizeof body, "you asked for %s\n", path);
       int n = snprintf(head, sizeof head, "HTTP/1.1 200 OK\r\nContent-Length: %d\r\nConnection: close\r\n\r\n", size);
       send_all(c, head, (size_t)n);
       send_all(c, body, (size_t)size);
       close(c);
       return close(listener);
   }
   ```

   ```sh
   clang -Wall -Wextra http.c -o http
   (./http > port & sleep 0.3; curl -s -w "%{http_code}\n" http://127.0.0.1:$(cat port)/cats; wait)
   ```

   ```text
   $ clang -Wall -Wextra http.c -o http
   $ (./http > port & sleep 0.3; curl -s -w "%{http_code}\n" http://127.0.0.1:$(cat port)/cats; wait)
   you asked for /cats
   200
   ```

5. Один з розв'язків:

   ```c
   #include <poll.h>
   #include "net.h"

   static ssize_t read_timeout(int fd, void *buf, size_t n, int ms) {
       struct pollfd p = { .fd = fd, .events = POLLIN };
       int ready = poll(&p, 1, ms);
       if (ready == 0) return -2;
       return ready < 0 ? -1 : read(fd, buf, n);
   }

   int main(void) {
       int pair[2];
       char buf[8];
       if (socketpair(AF_UNIX, SOCK_STREAM, 0, pair)) return 1;
       ssize_t first = read_timeout(pair[1], buf, sizeof buf, 100);
       send_all(pair[0], "abc", 3);
       ssize_t second = read_timeout(pair[1], buf, sizeof buf, 100);
       printf("%zd %zd\n", first, second);
       return 0;
   }
   ```

   ```text
   ▶ -2 3
   ```

6. Один з розв'язків:

   ```c
   #include <sys/wait.h>
   #include "net.h"

   int main(void) {
       enum { SIZE = 300000 };
       static unsigned char data[SIZE], copy[SIZE];
       for (int i = 0; i < SIZE; i++) data[i] = (unsigned char)(i * 31 >> 3);
       int pair[2];
       if (socketpair(AF_UNIX, SOCK_STREAM, 0, pair)) return 1;
       if (fork() == 0) {
           close(pair[1]);
           _exit(send_all(pair[0], data, SIZE) != 0);
       }
       close(pair[0]);
       size_t got = 0;
       int more_than_one = 0;
       for (ssize_t n; got < SIZE && (n = read(pair[1], copy + got, SIZE - got)) > 0; got += (size_t)n) more_than_one += n < SIZE;
       wait(NULL);
       printf("same %d, came in pieces %d\n", got == SIZE && !memcmp(data, copy, SIZE), more_than_one > 1);
       return 0;
   }
   ```

   ```text
   ▶ same 1, came in pieces 1
   ```

7. Кожному потрібен стек (віртуально до 8 МБ, фізично десятки кілобайтів), а планувальник перемикає тисячі потоків, більшість із яких просто чекає.

8. Алгоритм Нейгла: TCP збирає дрібні шматки, чекаючи на підтвердження, а той бік відкладає підтвердження. Або надсилати одним `write` (`writev`), або `TCP_NODELAY`.
