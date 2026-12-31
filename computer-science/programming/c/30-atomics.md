# C: атомарні операції й модель пам'яті

М'ютекс — це домовленість. Під нею лежать атомарні операції, а ще глибше — неприємна правда: процесор і компілятор **переставляють** ваші читання й записи, і інший потік бачить їх у іншому порядку. C11 дав слова, щоб про це говорити. Тут — ці слова й мінімум, з яким ними можна користуватися безпечно.

Пов'язані нотатки: [29-threads.md](29-threads.md), [18-undefined-behavior.md](18-undefined-behavior.md), [25-performance.md](25-performance.md), [[12 Ієрархія кешів]].

---

## 1. Неподільний лічильник

```c
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

static atomic_int count;

static void *add(void *arg) {
    for (int i = 0; i < 10000; i++) atomic_fetch_add(&count, 1);
    return arg;
}

int main(void) {
    pthread_t t[4];
    for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, add, NULL);
    for (int i = 0; i < 4; i++) pthread_join(t[i], NULL);
    printf("%d, lock free: %d\n", atomic_load(&count), atomic_is_lock_free(&count));
    return 0;
}
```

```text
▶ 40000, lock free: 1
```

`atomic_fetch_add` повертає **старе** значення. Звідси простий спосіб роздавати номери: кожен потік отримає свій.

Пастка: для `atomic_int count` запис `count++` неподільний, а `count = count + 1` — ні: це окремі читання й запис, і між ними щілина.

## 2. Порівняти й замінити

З однієї операції виростають усі інші: «якщо тут досі `expected`, постав `desired`».

```c
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

static atomic_int best;

static void raise_to(int x) {
    int seen = atomic_load(&best);
    while (x > seen && !atomic_compare_exchange_weak(&best, &seen, x)) { }
}

static void *work(void *arg) {
    int start = *(int *)arg;
    for (int i = 0; i < 1000; i++) raise_to((start + i * 37) % 5003);
    return NULL;
}

int main(void) {
    pthread_t t[3];
    int starts[3] = {1, 2000, 5002};
    for (int i = 0; i < 3; i++) pthread_create(&t[i], NULL, work, &starts[i]);
    for (int i = 0; i < 3; i++) pthread_join(t[i], NULL);
    printf("%d\n", atomic_load(&best));
    return 0;
}
```

```text
▶ 5002
```

Не вийшло — у `seen` записано те, що там **насправді**, і цикл перевіряє знову. `weak` може зрідка відмовити без причини, зате швидший на ARM; у циклі це не важить.

Схема завжди та сама: **прочитати → обчислити нове → спробувати замінити → не вийшло, спочатку**.

## 3. Чому порядок не такий, як у коді

```c
data = 42;
ready = 1;
```

Для одного потоку ці записи незалежні. Компілятор може їх поміняти місцями, процесор ARM — теж. Інший потік побачить `ready == 1`, а `data` ще старе.

x86 майже не переставляє записи між собою, ARM — охоче. Тому код «працював на Intel» і зламався на Apple M чи в телефоні.

## 4. Release і acquire

Пара слів, якої досить для більшості випадків:

- **release** (запис): усе, що я зробив **до** цього, видно тому, хто прочитає;
- **acquire** (читання): прочитав — отже бачу все, що було **до** того запису.

```c
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

static int data;
static atomic_int ready;

static void *produce(void *arg) {
    data = 42;
    atomic_store_explicit(&ready, 1, memory_order_release);
    return arg;
}

int main(void) {
    pthread_t t;
    pthread_create(&t, NULL, produce, NULL);
    while (!atomic_load_explicit(&ready, memory_order_acquire)) { }
    printf("%d\n", data);
    pthread_join(t, NULL);
    return 0;
}
```

```text
▶ 42
```

`data` — звичайна змінна, і гонки немає: пара release/acquire **упорядковує** потоки. Санітайзер це розуміє й мовчить.

| Порядок | Обіцяє | Де |
|---|---|---|
| `relaxed` | лише неподільність | лічильники статистики |
| `acquire` / `release` | видно все, що було до | передати дані |
| `acq_rel` | обидва | `fetch_add`, CAS посередині |
| `seq_cst` (типовий) | ще й один спільний порядок для всіх | коли не певні |

На ARM це різні інструкції:

`order.c`

```c
#include <stdatomic.h>
void relaxed(atomic_int *p) { atomic_store_explicit(p, 1, memory_order_relaxed); }
void release(atomic_int *p) { atomic_store_explicit(p, 1, memory_order_release); }
```

```sh
clang -O2 -S order.c -o - | grep -E '^_|^\s+(st|ret)' | sed 's/ *;.*//'
```

```text
_relaxed:
	str	w8, [x0]
	ret
_release:
	stlr	w8, [x0]
	ret
```

**Порада:** починайте з типового `seq_cst`. Послаблюйте лише там, де виміряли користь і можете пояснити словами, що з чим упорядковано.

## 5. Черга без замка: один пише, один читає

```c
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

enum { CAP = 64 };
static struct {
    _Alignas(128) atomic_size_t head;
    _Alignas(128) atomic_size_t tail;
    _Alignas(128) int items[CAP];
} q;

static int push(int x) {
    size_t tail = atomic_load_explicit(&q.tail, memory_order_relaxed);
    if (tail - atomic_load_explicit(&q.head, memory_order_acquire) == CAP) return 0;
    q.items[tail % CAP] = x;
    atomic_store_explicit(&q.tail, tail + 1, memory_order_release);
    return 1;
}

static int pop(int *x) {
    size_t head = atomic_load_explicit(&q.head, memory_order_relaxed);
    if (head == atomic_load_explicit(&q.tail, memory_order_acquire)) return 0;
    *x = q.items[head % CAP];
    atomic_store_explicit(&q.head, head + 1, memory_order_release);
    return 1;
}

static void *producer(void *arg) {
    for (int i = 1; i <= 20000; i++) while (!push(i)) { }
    return arg;
}

int main(void) {
    pthread_t t;
    pthread_create(&t, NULL, producer, NULL);
    long sum = 0;
    int in_order = 1;
    for (int expected = 1, x; expected <= 20000; ) {
        if (!pop(&x)) continue;
        in_order &= x == expected++;
        sum += x;
    }
    pthread_join(t, NULL);
    printf("%ld in order: %d\n", sum, in_order);
    return 0;
}
```

```text
▶ 200010000 in order: 1
```

Чому тут можна без замка: кожен індекс має **одного** господаря. `tail` міняє лише виробник, `head` — лише споживач. Свій індекс читають `relaxed`, чужий — `acquire`.

`_Alignas(128)` розводить індекси по різних рядках кешу. Індекси лише ростуть; беззнакове переповнення законне, а місткість — степінь двійки, тож залишок лишається правильним.

## 6. Чому далі — тонкий лід

Стек без замка на CAS має знамениту пастку **ABA**: потік прочитав вершину A, заснув; інші зняли A і B, звільнили, а новий вузол ліг за тією самою адресою A. CAS бачить «досі A» і ставить вершиною вже мертвий B.

Лікують лічильником версій біля вказівника або відкладеним звільненням (hazard pointers, epochs, RCU). Це окрема наука, і навіть у ній помилки знаходять через роки. **Беріть готове.**

«Без замків» означає, що завжди **хтось** просувається, а не що швидше. Без суперництва м'ютекс — одна атомарна операція.

## Ключовий приклад: спін-замок

Напишемо замок самі, щоб побачити, звідки береться порядок.

**Спосіб 1 — `if (!locked) locked = 1`.** Двоє перевірять одночасно й обидва зайдуть.

**Спосіб 2 — обмін.** `atomic_exchange(&locked, 1)` неподільно ставить 1 і повертає, що було. Було 0 — замок наш.

**Спосіб 3 — `atomic_flag`,** єдиний тип, який стандарт гарантує без замка.

```c
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdio.h>

static atomic_flag locked = ATOMIC_FLAG_INIT;
static int count;

static void lock(void) { while (atomic_flag_test_and_set_explicit(&locked, memory_order_acquire)) sched_yield(); }
static void unlock(void) { atomic_flag_clear_explicit(&locked, memory_order_release); }

static void *work(void *arg) {
    for (int i = 0; i < 5000; i++) {
        lock();
        count++;
        unlock();
    }
    return arg;
}

int main(void) {
    pthread_t t[4];
    for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, work, NULL);
    for (int i = 0; i < 4; i++) pthread_join(t[i], NULL);
    printf("%d\n", count);
    return 0;
}
```

```text
▶ 20000
```

Назви порядків звідси й узялися: acquire — «здобути» замок, release — «відпустити». Усе між ними не може витекти назовні.

**Урок:** такий замок показує механізм, але в програмах беріть м'ютекс: він уміє **спати**, а спін-замок палить процесор, поки власника зняли з виконання.

## Кілька способів зрозуміти

- **Пошта.** Release — вкинути в скриньку коробку, коли все вже складено. Acquire — отримати її: усе всередині на місці.
- **Дошка оголошень.** Relaxed: число на дошці завжди ціле, але нічого не каже про решту новин.
- **Вікі-сторінка.** CAS — «зберегти, якщо ніхто не правив, відколи я відкрив».

## Передбачте

1. `if (atomic_load(&n) > 0) atomic_fetch_sub(&n, 1);` — чи може `n` стати від'ємним?

*Міркування:* так: двоє побачили 1, обоє відняли. Дві неподільні операції разом не неподільні. Потрібен цикл із CAS.

2. Лічильник відвідувань, читають раз на хвилину. Який порядок?

*Міркування:* `relaxed`: він нічого не передає, лише рахує.

3. Чи замінить `volatile` атомарний тип?

*Міркування:* ні. `volatile` забороняє компіляторові викидати доступи, але не дає ні неподільності, ні порядку між потоками. Його місце — регістри пристроїв і сигнали.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `x = x + 1` для атомарної | губляться збільшення | `atomic_fetch_add` |
| `relaxed` для прапорця «готово» | видно прапорець, а не дані | `release` + `acquire` |
| Дві атомарні змінні «разом» | видно половину зміни | один замок або одна структура |
| Крутитися в порожньому циклі довго | 100 % процесора | умовна змінна |
| Писати свій стек без замка | ABA, раз на місяць | готова бібліотека |

## Шпаргалка

- `atomic_fetch_add`, `atomic_exchange`, `atomic_compare_exchange_weak` у циклі.
- Записав дані → `store release`; `load acquire` → читай дані.
- Не певні — типовий порядок.
- Усе перевіряти TSan і на ARM.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що поверне `atomic_fetch_add(&n, 5)`, якщо `n` було 10?

**2.** Чому `atomic_int` не робить безпечною структуру з двома такими полями?

### Рівень 2. Прокрутіть у голові

**3.** `x = y = 0`. Потік A: `x = 1; r1 = y;`. Потік B: `y = 1; r2 = x;`. Чи можливо `r1 == 0 && r2 == 0`?

### Рівень 3. Написати

**4.** Напишіть «зменшити, якщо більше нуля» і перевірте чотирма потоками, що продано рівно 100 квитків.

**5.** Зробіть лічильник посилань: об'єкт звільняється, коли пішов останній власник.

**6.** Ініціалізуйте щось рівно раз, не беручи замка, коли все вже готово.

### Рівень 4. Глибше

**7.** Чому читання під `pthread_rwlock` часто не швидше за м'ютекс на коротких ділянках?

**8.** TSan мовчить. Чи доведено, що порядки правильні?

### Відповіді

1. 10. Стане 15.

2. Кожне поле неподільне окремо. Читач може побачити нове перше й старе друге.

3. Із `seq_cst` — ні: хтось був першим у спільному порядку. З `release`/`acquire` і слабшими — так, навіть на x86: запис чекає в буфері, а читання вже виконалося.

4. Один з розв'язків:

   ```c
   #include <pthread.h>
   #include <stdatomic.h>
   #include <stdio.h>

   static atomic_int tickets = 100;

   static int buy(void) {
       int n = atomic_load(&tickets);
       while (n > 0) if (atomic_compare_exchange_weak(&tickets, &n, n - 1)) return 1;
       return 0;
   }

   static void *customer(void *arg) {
       for (int i = 0; i < 50; i++) *(int *)arg += buy();
       return NULL;
   }

   int main(void) {
       pthread_t t[4];
       int bought[4] = {0};
       for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, customer, &bought[i]);
       for (int i = 0; i < 4; i++) pthread_join(t[i], NULL);
       printf("sold %d, left %d\n", bought[0] + bought[1] + bought[2] + bought[3], atomic_load(&tickets));
       return 0;
   }
   ```

   ```text
   ▶ sold 100, left 0
   ```

5. Один з розв'язків:

   ```c
   #include <pthread.h>
   #include <stdatomic.h>
   #include <stdio.h>
   #include <stdlib.h>

   struct shared { atomic_int refs; int value; };
   static atomic_int freed;

   static struct shared *retain(struct shared *s) {
       atomic_fetch_add_explicit(&s->refs, 1, memory_order_relaxed);
       return s;
   }

   static void release(struct shared *s) {
       if (atomic_fetch_sub_explicit(&s->refs, 1, memory_order_acq_rel) == 1) {
           free(s);
           atomic_fetch_add(&freed, 1);
       }
   }

   static void *use(void *arg) {
       struct shared *s = arg;
       int ok = s->value == 7;
       release(s);
       return ok ? NULL : arg;
   }

   int main(void) {
       struct shared *s = malloc(sizeof *s);
       if (!s) return 1;
       atomic_init(&s->refs, 1);
       s->value = 7;
       pthread_t t[4];
       for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, use, retain(s));
       release(s);
       for (int i = 0; i < 4; i++) pthread_join(t[i], NULL);
       printf("freed %d time\n", atomic_load(&freed));
       return 0;
   }
   ```

   ```text
   ▶ freed 1 time
   ```
   Збільшення може бути `relaxed`: посилання вже маємо. Зменшення — `acq_rel`: той, хто звільняє, мусить бачити все, що інші робили з об'єктом. Так само влаштовані `shared_ptr` у C++ і `Arc` у Rust.

6. Один з розв'язків:

   ```c
   #include <pthread.h>
   #include <stdatomic.h>
   #include <stdio.h>

   static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
   static int table[256], builds;
   static _Atomic(int *) ready;

   static int *get_table(void) {
       int *t = atomic_load_explicit(&ready, memory_order_acquire);
       if (t) return t;
       pthread_mutex_lock(&lock);
       t = atomic_load_explicit(&ready, memory_order_relaxed);
       if (!t) {
           for (int i = 0; i < 256; i++) table[i] = i * i;
           builds++;
           t = table;
           atomic_store_explicit(&ready, t, memory_order_release);
       }
       pthread_mutex_unlock(&lock);
       return t;
   }

   static void *work(void *arg) { return get_table()[12] == 144 ? NULL : arg; }

   int main(void) {
       pthread_t t[4];
       for (int i = 0; i < 4; i++) pthread_create(&t[i], NULL, work, t);
       int bad = 0;
       for (int i = 0; i < 4; i++) {
           void *result;
           pthread_join(t[i], &result);
           bad += result != NULL;
       }
       printf("built %d, bad %d\n", builds, bad);
       return 0;
   }
   ```

   ```text
   ▶ built 1, bad 0
   ```
   Це виправлена «подвійна перевірка» з [29-threads.md](29-threads.md). У звичайному коді беріть `pthread_once`.

7. Кожен читач змінює спільний лічильник читачів, тобто рядок кешу перестрибує між ядрами. Дешевше стає лише тоді, коли сама ділянка довга.

8. Ні. Він перевіряє виконання, які трапилися, і найкраще бачить відсутність упорядкування, а не всі можливі перестановки. Для дрібних алгоритмів є перевірка всіх варіантів: `herd7`, GenMC.
