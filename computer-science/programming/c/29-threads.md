# C: потоки

Процеси мають окрему пам'ять і тому не заважають одне одному. Потоки мають **спільну**, і це водночас їхня сила й біда. Дві інструкції, що «очевидно» йдуть поспіль, перемішуються з чужими. Тут — як ділити роботу, як захищати дані й як знайти помилку, що з'являється раз на тиждень.

Пов'язані нотатки: [27-processes-and-pipes.md](27-processes-and-pipes.md), [30-atomics.md](30-atomics.md), [18-undefined-behavior.md](18-undefined-behavior.md), [25-performance.md](25-performance.md), [[02 Планування процесів]].

---

## 1. Запустити й дочекатися

```c
#include <pthread.h>
#include <stdio.h>

struct job { const int *data; int n; long sum; };

static void *work(void *arg) {
    struct job *j = arg;
    for (int i = 0; i < j->n; i++) j->sum += j->data[i];
    return NULL;
}

int main(void) {
    static int data[1000];
    for (int i = 0; i < 1000; i++) data[i] = i;
    struct job jobs[4];
    pthread_t threads[4];
    for (int i = 0; i < 4; i++) {
        jobs[i] = (struct job){ data + i * 250, 250, 0 };
        int error = pthread_create(&threads[i], NULL, work, &jobs[i]);
        if (error) return 1;
    }
    long total = 0;
    for (int i = 0; i < 4; i++) {
        pthread_join(threads[i], NULL);
        total += jobs[i].sum;
    }
    printf("%ld\n", total);
    return 0;
}
```

```text
▶ 499500
```

- Кожен потік має **свою** структуру з завданням і відповіддю. Ділити нічого — захищати нічого. Це найкращий стиль.
- Функції `pthread_*` повертають код помилки, а не ставлять `errno`.
- На Linux збирайте з `-pthread`.

Стандартні `<threads.h>` (`thrd_create`, `mtx_lock`) з C11 роблять те саме, але на macOS їх немає. Тому на практиці — `pthread`.

## 2. Гонка

`count++` — це три дії: прочитати, додати, записати. Між ними може влізти інший потік:

```text
A: прочитав 5
B: прочитав 5
A: записав 6
B: записав 6      ← одне збільшення зникло
```

```c
#include <pthread.h>
#include <stdio.h>

static int count;

static void *add(void *arg) {
    (void)arg;
    for (int i = 0; i < 1000; i++) count++;
    return NULL;
}

int main(void) {
    pthread_t a, b;
    pthread_create(&a, NULL, add, NULL);
    pthread_create(&b, NULL, add, NULL);
    pthread_join(a, NULL);
    pthread_join(b, NULL);
    return 0;
}
```

```text
💥 рядок 8: ThreadSanitizer: data race
```

ThreadSanitizer (`-fsanitize=thread`) бачить гонку, **навіть якщо цього разу відповідь правильна**. За стандартом гонка даних — UB: два потоки торкаються однієї пам'яті, хоч один пише, і ніщо їх не впорядковує.

`volatile` тут не допоможе: він не робить `count++` неподільним і не впорядковує потоків.

## 3. М'ютекс

```c
#include <pthread.h>
#include <stdio.h>

struct account { pthread_mutex_t lock; long balance; };

static struct account acc = { .lock = PTHREAD_MUTEX_INITIALIZER };

static void *deposit(void *arg) {
    (void)arg;
    for (int i = 0; i < 10000; i++) {
        pthread_mutex_lock(&acc.lock);
        acc.balance++;
        pthread_mutex_unlock(&acc.lock);
    }
    return NULL;
}

int main(void) {
    pthread_t t[4];
    for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, deposit, NULL);
    for (int i = 0; i < 4; i++) pthread_join(t[i], NULL);
    printf("%ld\n", acc.balance);
    return 0;
}
```

```text
▶ 40000
```

М'ютекс захищає **дані, а не код**. Тому кладіть його поруч із тим, що він береже, і тримайтеся правила: торкаєшся цих полів — тримаєш цей замок. **Скрізь**, і під час читання теж.

Тримайте замок коротко: без введення-виведення, без викликів чужого коду.

## 4. Взаємне блокування

Потік 1: взяв A, чекає на B. Потік 2: взяв B, чекає на A. Обидва стоять довіку.

Найпростіші ліки — **єдиний порядок**: усі беруть замки однаково, наприклад за зростанням номера рахунку.

```c
#include <pthread.h>
#include <stdio.h>

struct account { int id; pthread_mutex_t lock; long balance; };

static struct account a = { 1, PTHREAD_MUTEX_INITIALIZER, 1000 };
static struct account b = { 2, PTHREAD_MUTEX_INITIALIZER, 1000 };

static void transfer(struct account *from, struct account *to, long sum) {
    if (from == to) return;
    struct account *first = from->id < to->id ? from : to;
    struct account *second = first == from ? to : from;
    pthread_mutex_lock(&first->lock);
    pthread_mutex_lock(&second->lock);
    from->balance -= sum;
    to->balance += sum;
    pthread_mutex_unlock(&second->lock);
    pthread_mutex_unlock(&first->lock);
}

static void *there(void *p) { for (int i = 0; i < 5000; i++) transfer(&a, &b, 1); return p; }
static void *back(void *p) { for (int i = 0; i < 5000; i++) transfer(&b, &a, 1); return p; }

int main(void) {
    pthread_t x, y;
    pthread_create(&x, NULL, there, NULL);
    pthread_create(&y, NULL, back, NULL);
    pthread_join(x, NULL);
    pthread_join(y, NULL);
    printf("%ld %ld\n", a.balance, b.balance);
    return 0;
}
```

```text
▶ 1000 1000
```

## 5. Чекати на подію: умовна змінна

Потік хоче спати, **доки не з'явиться робота**. Перевіряти в циклі — марнувати процесор.

`queue.h`

```c
#include <pthread.h>

enum { CAPACITY = 4 };

struct queue {
    pthread_mutex_t lock;
    pthread_cond_t not_empty, not_full;
    int items[CAPACITY], head, len, closed;
};

#define QUEUE_INIT { PTHREAD_MUTEX_INITIALIZER, PTHREAD_COND_INITIALIZER, PTHREAD_COND_INITIALIZER, {0}, 0, 0, 0 }

static inline void queue_put(struct queue *q, int item) {
    pthread_mutex_lock(&q->lock);
    while (q->len == CAPACITY) pthread_cond_wait(&q->not_full, &q->lock);
    q->items[(q->head + q->len++) % CAPACITY] = item;
    pthread_cond_signal(&q->not_empty);
    pthread_mutex_unlock(&q->lock);
}

static inline int queue_take(struct queue *q, int *item) {
    pthread_mutex_lock(&q->lock);
    while (!q->len && !q->closed) pthread_cond_wait(&q->not_empty, &q->lock);
    int ok = q->len > 0;
    if (ok) {
        *item = q->items[q->head];
        q->head = (q->head + 1) % CAPACITY;
        q->len--;
        pthread_cond_signal(&q->not_full);
    }
    pthread_mutex_unlock(&q->lock);
    return ok;
}

static inline void queue_close(struct queue *q) {
    pthread_mutex_lock(&q->lock);
    q->closed = 1;
    pthread_cond_broadcast(&q->not_empty);
    pthread_mutex_unlock(&q->lock);
}
```

```c
#include <stdio.h>
#include "queue.h"

static struct queue q = QUEUE_INIT;

static void *consume(void *arg) {
    long *sum = arg;
    for (int x; queue_take(&q, &x); ) *sum += x;
    return NULL;
}

int main(void) {
    pthread_t t[3];
    long sums[3] = {0};
    for (int i = 0; i < 3; i++) pthread_create(&t[i], NULL, consume, &sums[i]);
    for (int i = 1; i <= 1000; i++) queue_put(&q, i);
    queue_close(&q);
    for (int i = 0; i < 3; i++) pthread_join(t[i], NULL);
    printf("%ld\n", sums[0] + sums[1] + sums[2]);
    return 0;
}
```

```text
▶ 500500
```

`pthread_cond_wait` **неподільно** відпускає замок і засинає, а прокинувшись, бере його знову.

**Чому `while`, а не `if`.** Прокинутися можна без сигналу, а поки ми брали замок, хтось міг забрати елемент. Прокинувся — перевір знову.

Ця черга — основа **пулу потоків**: кілька робітників беруть завдання з однієї черги. Обмежена місткість дає зворотний тиск: виробник не завалить пам'ять.

## 6. Інші інструменти

| Інструмент | Коли |
|---|---|
| `pthread_rwlock_t` | читають часто й довго, пишуть зрідка |
| `pthread_once` | ініціалізувати рівно раз |
| `_Thread_local` | своя змінна в кожного потоку (так зроблено `errno`) |
| атомарні типи | лічильник, прапорець |

`strtok`, `localtime`, `strerror` тримають спільний внутрішній стан. У потоках беріть `strtok_r`, `localtime_r`, `strerror_r`.

## 7. Скільки потоків

Закон Амдала: якщо частка `s` роботи послідовна, прискорення не більше за `1/s`. 5 % послідовного — не більше ніж 20 разів хоч на тисячі ядер.

Для обчислень — стільки потоків, скільки ядер. Для чекання на мережу потоки марнотратні: там краще `poll` ([31-sockets.md](31-sockets.md)).

## Ключовий приклад: порахувати прості числа до мільйона на 4 потоках

**Спосіб 1 — порівну за діапазоном.** Останній потік отримує великі числа й працює довше за всіх. Решта чекає.

**Спосіб 2 — через одного** (`i, i + 4, …`). Навантаження рівніше, але парний крок дає комусь самі парні числа.

**Спосіб 3 — роздавати шматками.** Спільний лічильник «звідки далі»; хто звільнився — бере наступний шматок.

```c
#include <pthread.h>
#include <stdio.h>

enum { LIMIT = 1000000, CHUNK = 5000 };
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static int next_start;
static long total;

static int is_prime(int n) {
    if (n < 2) return 0;
    for (int d = 2; d <= n / d; d++) if (n % d == 0) return 0;
    return 1;
}

static void *worker(void *arg) {
    long mine = 0;
    for (;;) {
        pthread_mutex_lock(&lock);
        int from = next_start;
        next_start += CHUNK;
        pthread_mutex_unlock(&lock);
        if (from >= LIMIT) break;
        for (int i = from; i < from + CHUNK && i < LIMIT; i++) mine += is_prime(i);
    }
    pthread_mutex_lock(&lock);
    total += mine;
    pthread_mutex_unlock(&lock);
    return arg;
}

int main(void) {
    pthread_t t[4];
    for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, worker, NULL);
    for (int i = 0; i < 4; i++) pthread_join(t[i], NULL);
    printf("%ld\n", total);
    return 0;
}
```

```text
▶ 78498
```

**Урок:** рахуйте у своїй змінній, а спільного торкайтеся рідко. Розмір шматка — рівновага: малий — черга до замка, великий — нерівне навантаження.

## Кілька способів зрозуміти

- **Кухня.** Процеси — окремі квартири. Потоки — кухарі на одній кухні: швидше, поки не схопили один ніж.
- **Ключ від вбиральні.** Один ключ на гачку. Захищає він кімнату, а не того, хто його взяв.
- **Дзвінок на касі.** Умовна змінна: «прокиньтеся й самі погляньте, чи є черга».

## Передбачте

1. Лічильник із гонкою на тестовій машині завжди давав правильну відповідь. Чи можна випускати?

*Міркування:* ні. Інший процесор, інше навантаження — інший порядок. Перевіряє не відповідь, а TSan.

2. `pthread_create(&t, NULL, work, &i)` у циклі за `i`. Що отримають потоки?

*Міркування:* усі — адресу тієї самої змінної, і прочитають, що встигнуть. Ще й гонка. Кожному — свій елемент масиву.

3. `queue_close` викликає `signal` замість `broadcast`. Що станеться?

*Міркування:* прокинеться один споживач, решта спатимуть довіку, а `join` чекатиме.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `if` замість `while` біля `cond_wait` | читання з порожньої черги | `while` |
| Читати без замка «бо лише читаю» | гонка | той самий замок |
| Адреса локальної змінної потокові, а функція повернулась | висячий вказівник | `join` до виходу або `malloc` |
| `return` між `lock` і `unlock` | замок навічно | єдиний вихід через `goto` |
| Замок на кожен дрібний крок | повільніше за один потік | рахувати локально |
| Забути `join` і `detach` | витік ресурсів | одне з двох завжди |

## Шпаргалка

- Найкраще спільне — відсутнє.
- Замок береже дані; усі доступи — під ним.
- Кілька замків — завжди в одному порядку.
- `while (!умова) cond_wait`.
- `-fsanitize=thread` у тестах.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що спільне в потоків: купа, глобальні змінні, стек, відкриті файли, `errno`?

**2.** Програма: 90 % паралельної роботи, 8 ядер. Найбільше прискорення?

### Рівень 2. Знайти

**3.** Що не так?

```c
if (!cache) {
    pthread_mutex_lock(&lock);
    if (!cache) cache = build();
    pthread_mutex_unlock(&lock);
}
use(cache);
```

**4.** Знайдіть помилку санітайзером.

```c
#include <pthread.h>
#include <stdio.h>

static int done, result;

static void *compute(void *arg) {
    result = 42;
    done = 1;
    return arg;
}

int main(void) {
    pthread_t t;
    pthread_create(&t, NULL, compute, NULL);
    int seen = done;
    pthread_join(t, NULL);
    return seen > 1;
}
```

### Рівень 3. Написати

**5.** Напишіть паралельне `map`: застосувати функцію до кожного елемента масиву `n` потоками.

**6.** Зробіть бар'єр: усі потоки чекають, доки до нього дійде останній.

### Рівень 4. Глибше

**7.** Програма стала повільнішою на 8 потоках, ніж на одному. Назвіть три причини.

**8.** Чому м'ютекс гарантує, що другий потік побачить **усі** зміни першого, а не лише змінну-замок?

### Відповіді

1. Спільні купа, глобальні й файли. Стек у кожного свій (хоча адресу на нього передати можна), `errno` — свій.

2. 1 / (0,1 + 0,9/8) ≈ 4,7.

3. Перше читання `cache` — без замка: гонка. Інший потік може побачити вказівник раніше, ніж заповнені дані. Правильно: `pthread_once`, або атомарний вказівник із `acquire`/`release`.

4. `done` читається й пишеться без упорядкування. Після `join` читати вже можна: він упорядковує потоки.

5. Один з розв'язків:

   ```c
   #include <pthread.h>
   #include <stdio.h>

   struct part { int *data; int from, to; int (*f)(int); };

   static void *run_part(void *arg) {
       struct part *p = arg;
       for (int i = p->from; i < p->to; i++) p->data[i] = p->f(p->data[i]);
       return NULL;
   }

   static int parallel_map(int *data, int n, int (*f)(int), int threads) {
       pthread_t t[16];
       struct part parts[16];
       int started = 0;
       if (threads < 1 || threads > 16) return -1;
       for (int i = 0; i < threads; i++) {
           int from = (int)((long)n * i / threads), to = (int)((long)n * (i + 1) / threads);
           parts[i] = (struct part){ data, from, to, f };
           if (i == threads - 1 || pthread_create(&t[started], NULL, run_part, &parts[i])) run_part(&parts[i]);
           else started++;
       }
       for (int i = 0; i < started; i++) pthread_join(t[i], NULL);
       return 0;
   }

   static int square(int x) { return x * x; }

   int main(void) {
       int data[10];
       for (int i = 0; i < 10; i++) data[i] = i;
       parallel_map(data, 10, square, 3);
       for (int i = 0; i < 10; i++) printf("%d ", data[i]);
       putchar('\n');
       return 0;
   }
   ```

   ```text
   ▶ 0 1 4 9 16 25 36 49 64 81
   ```
   Останню частину робить сам викликач, а якщо потік не створився — і її теж. Помилка тоді лише сповільнює.

6. Один з розв'язків:

   ```c
   #include <pthread.h>
   #include <stdio.h>

   enum { N = 4 };
   static struct { pthread_mutex_t lock; pthread_cond_t all; int waiting, round; } barrier = { PTHREAD_MUTEX_INITIALIZER, PTHREAD_COND_INITIALIZER, 0, 0 };
   static int phase[N], errors[N];

   static void wait_all(void) {
       pthread_mutex_lock(&barrier.lock);
       int round = barrier.round;
       if (++barrier.waiting == N) {
           barrier.waiting = 0;
           barrier.round++;
           pthread_cond_broadcast(&barrier.all);
       }
       while (round == barrier.round) pthread_cond_wait(&barrier.all, &barrier.lock);
       pthread_mutex_unlock(&barrier.lock);
   }

   static void *work(void *arg) {
       int me = (int)((int *)arg - phase);
       for (int step = 1; step <= 100; step++) {
           phase[me] = step;
           wait_all();
           for (int i = 0; i < N; i++) errors[me] += phase[i] != step;
           wait_all();
       }
       return NULL;
   }

   int main(void) {
       pthread_t t[N];
       for (int i = 0; i < N; i++) pthread_create(&t[i], NULL, work, &phase[i]);
       for (int i = 0; i < N; i++) pthread_join(t[i], NULL);
       printf("errors %d\n", errors[0] + errors[1] + errors[2] + errors[3]);
       return 0;
   }
   ```

   ```text
   ▶ errors 0
   ```
   Чекати треба на зміну номера **раунду**. Якби чекали на `waiting == 0`, швидкий потік міг би зайти в наступний раунд, поки повільний ще не вийшов із попереднього.

7. Усі стоять у черзі до одного замка; хибне спільне користування рядком кешу; шматки такі малі, що роздача дорожча за роботу. Відрізнить профілювальник: час у `mutex_lock` — перша, у «простих» інструкціях запису — друга.

8. `unlock` упорядкований перед наступним `lock` того самого замка: усе, що зроблено до `unlock`, видно після `lock`. Компілятор і процесор не мають права винести записи за ці межі.
