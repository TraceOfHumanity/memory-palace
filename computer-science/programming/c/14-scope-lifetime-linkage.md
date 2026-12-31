# C: область видимості, час життя і зв'язування

Кожен ідентифікатор у C має три незалежні властивості, які часто плутають:

- **область видимості** (scope) — де в тексті програми це ім'я можна використати;
- **час життя** (storage duration) — коли існує об'єкт, який це ім'я позначає;
- **зв'язування** (linkage) — чи означає те саме ім'я в різних файлах (або в різних оголошеннях) один і той самий об'єкт.

Ключові слова `static` і `extern` впливають на ці властивості по-різному залежно від того, де стоять, — звідси плутанина. Ця нотатка розкладає все по поличках і готує ґрунт для програм з кількох файлів ([15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md)).

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [06-functions.md](06-functions.md), [10-dynamic-memory.md](10-dynamic-memory.md), [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md), [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення. Для команд shell блок містить їхній вивід.

---

## 1. Область видимості

| Вид | Де починається | Де закінчується | Приклад |
|---|---|---|---|
| **блоку** | з місця оголошення | до `}` охоплюючого блоку | локальні змінні, параметри функції |
| **файлу** | з місця оголошення | до кінця одиниці трансляції | глобальні змінні, функції, типи поза функціями |
| **функції** | уся функція | | лише мітки `goto` |
| **прототипу** | | до кінця прототипу | імена параметрів у `int f(int n);` |

Ім'я, оголошене у внутрішньому блоці, **ховає** (shadows) однойменне ім'я із зовнішнього:

```c
#include <stdio.h>

int x = 1;

void show(void) {
    printf("global x = %d\n", x);
}

int main(void) {
    printf("%d ", x);
    int x = 2;
    printf("%d ", x);
    {
        int x = 3;
        printf("%d ", x);
        for (int x = 4; x < 5; x++) printf("%d ", x);
    }
    printf("%d\n", x);
    show();
    return 0;
}
```

```text
▶ 1 2 3 4 2
▶ global x = 1
```

Чотири різні змінні з ім'ям `x`. `show` бачить глобальну: область видимості **лексична** — визначається текстом програми, а не тим, звідки функцію викликали. Приховування законне, але плутає — `-Wshadow` про нього попереджає.

Ім'я видно лише **після** оголошення:

```c
int main(void) {
    int a = b;
    int b = 1;
    return a + b;
}
```

```text
✗ рядок 2: use of undeclared identifier 'b'
```

## 2. Час життя

| Вид | Коли існує | Ініціалізація | Хто |
|---|---|---|---|
| **автоматичний** | від входу в блок до виходу з нього | при кожному вході; без ініціалізатора — невизначене значення | локальні змінні без `static`, параметри |
| **статичний** | весь час роботи програми | один раз до старту `main`; без ініціалізатора — нулі | глобальні, локальні `static`, рядкові літерали |
| **виділений** | від `malloc` до `free` | `malloc` — сміття, `calloc` — нулі | пам'ять з купи |
| **потоковий** | час життя потоку | як статичний, але на кожен потік | `_Thread_local` (C11), `thread_local` (C23) |

```c
#include <stdio.h>

int calls(void) {
    static int count;
    int local = 0;
    count++;
    local++;
    return count * 10 + local;
}

int main(void) {
    for (int i = 0; i < 3; i++) printf("%d ", calls());
    printf("\n");
    return 0;
}
```

```text
▶ 11 21 31 
```

`count` — **статичний** час життя (ініціалізується нулем один раз і зберігається між викликами), область видимості — лише блок функції. `local` створюється заново при кожному виклику. Отже, `static` усередині функції змінює **час життя**, але не видимість.

Ініціалізатор статичного об'єкта має бути **константним виразом** (обчислюється до запуску програми):

```c
int seed(void) {
    return 42;
}

int g = seed();

int main(void) {
    static int s = seed();
    return g + s;
}
```

```text
✗ рядок 5: initializer element is not a compile-time constant
✗ рядок 8: initializer element is not a compile-time constant
```

Автоматичний об'єкт без ініціалізатора містить невизначене значення, і читати його — помилка (у більшості випадків UB):

```c
#include <stdio.h>

int g;

int main(void) {
    static int s;
    int a;
    printf("%d %d\n", g, s);
    printf("%d\n", a);
    return 0;
}
```

```text
⚠ рядок 9: variable 'a' is uninitialized when used here [-Wuninitialized]
▶ 0 0
▶ 10338520
```

Адреса об'єкта після кінця його часу життя стає «висячою» — див. [07-pointers.md](07-pointers.md) §12.

## 3. Зв'язування

Зв'язування відповідає на питання: якщо ім'я оголошено в кількох місцях (зазвичай — у різних файлах), чи це один об'єкт?

| Зв'язування | Значення | Що його дає |
|---|---|---|
| **зовнішнє** (external) | те саме ім'я в усіх одиницях трансляції програми — один об'єкт/функція | функції і змінні на рівні файлу за замовчуванням; `extern` |
| **внутрішнє** (internal) | ім'я спільне лише в межах однієї одиниці трансляції | `static` на рівні файлу |
| **відсутнє** (none) | кожне оголошення — окрема сутність | локальні змінні (і `static` локальні), параметри, типи, мітки |

Зв'язування — це те, що бачить **компонувальник**: зовнішні імена потрапляють у таблицю символів об'єктного файлу як глобальні (`T`, `D`, `B`, `S` у `nm`), внутрішні — як локальні (мала літера) і не конфліктують з однойменними в інших файлах.

Файл `a.c`:

```c
int shared_counter = 0;
static int private_counter = 0;

void bump(void) {
    shared_counter++;
    private_counter += 10;
}

int a_private(void) {
    return private_counter;
}

static int helper(void) {
    return 1;
}

int a_api(void) {
    return helper();
}
```

Файл `b.c`:

```c
#include <stdio.h>

extern int shared_counter;
static int private_counter = 500;
void bump(void);
int a_private(void);

int main(void) {
    bump();
    bump();
    shared_counter += 100;
    printf("%d %d %d\n", shared_counter, a_private(), private_counter);
    return 0;
}
```

```sh
clang -c a.c b.c
nm a.o | grep -v ltmp
clang a.o b.o -o app && ./app
```

```text
$ clang -c a.c b.c
$ nm a.o | grep -v ltmp
0000000000000030 T _a_api
0000000000000024 T _a_private
0000000000000000 T _bump
0000000000000044 t _helper
00000000000000d4 b _private_counter
00000000000000d0 S _shared_counter
$ clang a.o b.o -o app && ./app
102 20 500
```

- `shared_counter` — зовнішнє зв'язування: `a.c` визначає, `b.c` оголошує `extern` — це одна змінна (102).
- `private_counter` є в обох файлах, але з `static` — дві **різні** змінні: 20 у `a.c`, 500 у `b.c`. У `nm` вона позначена малою `b` (локальний символ у секції неініціалізованих даних).
- `helper` — `static`-функція, мала `t`: її не можна викликати з `b.c`.

## 4. `static` і `extern`: що саме вони роблять

`static` має **два різні значення**:

| Де | Що робить |
|---|---|
| на рівні файлу (змінна або функція) | **внутрішнє зв'язування**: ім'я приховано від інших файлів. Час життя (статичний) не змінюється — він і так статичний |
| усередині блоку (змінна) | **статичний час життя**: змінна живе всю програму. Видимість (блок) і зв'язування (немає) не змінюються |
| у розмірі параметра-масиву `int a[static 4]` | обіцянка мінімальної довжини (див. [08-arrays.md](08-arrays.md)) |

`extern` каже: «це **оголошення** об'єкта із зовнішнім (або вже наявним) зв'язуванням; визначення — деінде». Для функцій `extern` мається на увазі за замовчуванням, тому його не пишуть.

| Запис на рівні файлу | Що це |
|---|---|
| `int x = 5;` | **визначення** з зовнішнім зв'язуванням |
| `int x;` | **попереднє визначення** (tentative definition), див. §5 |
| `extern int x;` | **оголошення**, пам'ять не виділяється |
| `extern int x = 5;` | визначення (ініціалізатор робить його визначенням; компілятор попереджає) |
| `static int x;` | визначення з внутрішнім зв'язуванням |
| `int f(void);` = `extern int f(void);` | оголошення функції |
| `static int f(void) { … }` | функція з внутрішнім зв'язуванням |

**Правило одного визначення.** Кожен об'єкт чи функція із зовнішнім зв'язуванням, що використовується, має рівно **одне** визначення в усій програмі; оголошень (`extern`) — скільки завгодно. Тому в заголовках пишуть `extern int x;`, а в одному `.c` — `int x = 0;`.

## 5. Попередні визначення і `-fno-common`

`int x;` без ініціалізатора на рівні файлу — **попереднє визначення**: якщо в цьому файлі немає іншого визначення `x`, воно стає визначенням з нулем. Історично (Unix, «common symbols») компілятори дозволяли однакові попередні визначення в **кількох** файлах і зливали їх в одну змінну. GCC з версії 10 і clang 11 на Linux за замовчуванням використовують `-fno-common`, і це помилка компонування. Apple clang на macOS досі за замовчуванням `-fcommon` — тому той самий код на Mac збирається, а на Linux ні:

Файл `one.c`:

```c
int counter;

void inc(void) {
    counter++;
}
```

Файл `two.c`:

```c
#include <stdio.h>

int counter;
void inc(void);

int main(void) {
    inc();
    printf("%d\n", counter);
    return 0;
}
```

```sh
clang -fno-common one.c two.c -o app
clang -fcommon one.c two.c -o app2 && ./app2
clang -c one.c && nm one.o | grep counter
```

```text
$ clang -fno-common one.c two.c -o app
duplicate symbol '_counter' in:
    two.o
    one.o
ld: 1 duplicate symbols
clang: error: linker command failed with exit code 1 (use -v to see invocation)
↩ код виходу: 1
$ clang -fcommon one.c two.c -o app2 && ./app2
1
$ clang -c one.c && nm one.o | grep counter
0000000000000004 C _counter
```

У режимі `-fcommon` `nm` позначає таку змінну літерою `C` (common).

Старий код, що на це покладався, ламається при оновленні компілятора. Правильно: в одному файлі визначення, у решті (через заголовок) — `extern int counter;`.

## 6. Глобальні змінні: коли і як

Глобальні змінні із зовнішнім зв'язуванням роблять залежності між модулями неявними: будь-який файл може змінити стан, і його складно тестувати та розуміти. Практичні правила:

1. **За замовчуванням — `static`** для всього, що не входить в інтерфейс модуля: і функцій, і змінних на рівні файлу.
2. Стан модуля — `static`-змінні в його `.c` і функції доступу.
3. Якщо глобальна змінна справді потрібна — оголошення `extern` у заголовку, одне визначення в `.c`.
4. Константи — `static const` у заголовку або `extern const` з визначенням у `.c`.
5. Ніколи не визначати змінні (без `extern`) у заголовку.

Файл `counter.h`:

```c
#ifndef COUNTER_H
#define COUNTER_H

void counter_add(int n);
int counter_value(void);

#endif
```

Файл `counter.c`:

```c
#include "counter.h"

static int total = 0;

static int clamp(int v) {
    return v > 1000 ? 1000 : v;
}

void counter_add(int n) {
    total = clamp(total + n);
}

int counter_value(void) {
    return total;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "counter.h"

int main(void) {
    counter_add(700);
    counter_add(500);
    printf("%d\n", counter_value());
    return 0;
}
```

```sh
clang counter.c main.c -o app && ./app
nm counter.o 2>/dev/null; clang -c counter.c && nm counter.o | grep -v ltmp
```

```text
$ clang counter.c main.c -o app && ./app
1000
$ nm counter.o 2>/dev/null; clang -c counter.c && nm counter.o | grep -v ltmp
000000000000003c t _clamp
0000000000000000 T _counter_add
0000000000000078 T _counter_value
00000000000000e8 b _total
```

`total` і `clamp` недоступні з `main.c` — у `nm` вони локальні (`b`, `t`). Зовні видно лише дві функції інтерфейсу.

## 7. Типи, `typedef`, теги і простори імен

- Типи (`struct`, `enum`, `typedef`) **не мають зв'язування**: це не об'єкти, а описи. Тому визначення структури можна (і треба) повторювати в кожній одиниці трансляції — через заголовок. Різні файли мають бачити **однакові** визначення, інакше поведінка не визначена.
- В C чотири **простори імен** ідентифікаторів: мітки `goto`; теги `struct`/`union`/`enum`; члени кожної структури окремо; усе інше (змінні, функції, `typedef`, константи `enum`). Тому `struct point point;` законно (тег і змінна), але змінна і `typedef` з одним ім'ям в одній області — конфлікт.

```c
#include <stdio.h>

struct node {
    int node;
};

int main(void) {
    struct node node = {5};
    int value = node.node;
    goto node;
node:
    printf("%d\n", value);
    return 0;
}
```

```text
▶ 5
```

Чотири `node` у різних просторах імен. Так писати не варто, але це пояснює, чому `typedef struct Node Node;` працює.

## 8. Потокові змінні і `register`

- `_Thread_local` (C11), `thread_local` (C23): статичний час життя, але **окрема копія на кожен потік** (`errno` реалізовано так).
- `register` — історична підказка «тримати в регістрі»; сучасні компілятори її ігнорують. Єдиний ефект — не можна взяти адресу такої змінної.
- `auto` — у C явне позначення автоматичного часу життя (за замовчуванням, тому ніхто не пише); у C23 — виведення типу, як у C++.

```c
int main(void) {
    register int r = 5;
    int *p = &r;
    return *p;
}
```

```text
✗ рядок 3: address of register variable requested
```

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Три незалежні осі** | видимість — «де в тексті», час життя — «коли в пам'яті», зв'язування — «чи спільне між файлами»; кожне оголошення має значення на всіх трьох |
| **Погляд компонувальника** | зовнішнє зв'язування = глобальний символ у `.o`; внутрішнє = локальний символ; без зв'язування — символу немає взагалі (змінна на стеку) |
| **Інтерфейс і реалізація** | `static` на рівні файлу = `private`; без `static` = `public`; заголовок — список `public`-оголошень |
| **Пам'ять процесу** | автоматичні — стек, статичні — `.data`/`.bss`, виділені — купа, потокові — окремий блок на потік |

**Ключовий приклад:** одна змінна з `static` у трьох місцях.

```c
#include <stdio.h>

static int seen = 100;

int tick(void) {
    static int seen = 0;
    return ++seen;
}

int main(void) {
    tick();
    tick();
    {
        int seen = -1;
        printf("%d ", seen);
    }
    printf("%d %d\n", seen, tick());
    return 0;
}
```

```text
▶ -1 100 3
```

1. **Три осі.** Файловий `seen`: видимість — файл, час життя — статичний, зв'язування — внутрішнє. `seen` у `tick`: видимість — блок функції, час життя — статичний, зв'язування — немає. `seen` у блоці `main`: видимість — блок, час життя — автоматичний, зв'язування — немає.
2. **Компонувальник.** Файловий `seen` — локальний символ `_seen`; `static` у `tick` — теж локальний символ з «прикрашеним» ім'ям (на кшталт `_tick.seen`); блочний `seen` символу не має — він на стеку.
3. **Інтерфейс.** Жоден із трьох не видно з інших файлів: файловий і функційний — через `static`, блочний — бо локальний.
4. **Пам'ять.** Два статичні лежать у сегменті даних і живуть всю програму — тому лічильник у `tick` після трьох викликів дорівнює 3. Блочний `-1` зник з виходом із блоку.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Визначення змінної в заголовку (`int x;` або `int x = 0;`) | `duplicate symbol` при включенні в кілька `.c` | `extern int x;` у `.h`, визначення в одному `.c` |
| Покладатися на «common symbols» | на Mac збирається, на Linux — помилка компонування | одне визначення |
| Забути `static` для допоміжних функцій модуля | конфлікти імен між файлами, зайвий публічний інтерфейс | `static` за замовчуванням |
| Думати, що `static` у функції робить змінну «приватною для файлу» | вона приватна для функції і живе вічно | розрізняти два значення `static` |
| Ініціалізувати статичну змінну викликом функції | помилка компіляції | константний вираз або ліниве обчислення при першому виклику |
| Читати неініціалізовану локальну змінну | UB | ініціалізувати при оголошенні |
| Повертати адресу автоматичної змінної | висячий вказівник | статичний або виділений час життя |
| Приховування імен (`int count` всередині, `count` зовні) | плутанина, баги | різні імена; `-Wshadow` |
| `static`-змінна у функції в багатопотоковому коді | гонки | `_Thread_local` або явна синхронізація |
| Різні визначення однієї структури в різних файлах | UB, зіпсовані дані | одне визначення в заголовку |

## Шпаргалка

```c
int g = 0;
static int file_private = 0;
extern int defined_elsewhere;
static void helper(void);
void api(void);
void f(void) {
    int automatic = 0;
    static int persistent = 0;
    _Thread_local static int per_thread = 0;
}
```

| Оголошення | Видимість | Час життя | Зв'язування |
|---|---|---|---|
| `int g;` (поза функцією) | файл | статичний | зовнішнє |
| `static int g;` (поза функцією) | файл | статичний | внутрішнє |
| `extern int g;` | файл/блок | статичний | зовнішнє |
| `int x;` (у функції) | блок | автоматичний | немає |
| `static int x;` (у функції) | блок | статичний | немає |
| `int f(void)` | файл | — | зовнішнє |
| `static int f(void)` | файл | — | внутрішнє |
| параметр | блок функції | автоматичний | немає |

---

## Задачі для закріплення

### Рівень 1. Область видимості

**1.** Що виведе програма?

```c
#include <stdio.h>

int v = 10;

int main(void) {
    int v = 20;
    {
        printf("%d ", v);
        int v = 30;
        printf("%d ", v);
    }
    printf("%d\n", v);
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

int n = 1;

int get(void) {
    return n;
}

int main(void) {
    int n = 2;
    printf("%d %d\n", n, get());
    return 0;
}
```

**3.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int total = 0;
    for (int i = 0; i < 3; i++) {
        int i2 = i * i;
        total += i2;
    }
    int i = 100;
    printf("%d %d\n", total, i);
    return 0;
}
```

**4.** Що скаже компілятор?

```c
int main(void) {
    for (int i = 0; i < 3; i++) {
    }
    return i;
}
```

**5.** Яке попередження дасть `-Wshadow`?

```c
int limit = 10;

int clip(int limit) {
    return limit > 5 ? 5 : limit;
}
```

**6.** Що скаже компілятор?

```c
int main(void) {
    int x = 1;
    int x = 2;
    return x;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 1;
    {
        int y = x + 1;
        {
            int x = y * 10;
            y = x + 1;
            printf("%d %d ", x, y);
        }
        printf("%d %d ", x, y);
    }
    printf("%d\n", x);
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int sum = 0;
    for (int i = 0; i < 3; i++) {
        int acc = 0;
        acc += i;
        sum += acc;
    }
    printf("%d\n", sum);
    return 0;
}
```

### Рівень 2. Час життя

**9.** Що виведе програма?

```c
#include <stdio.h>

int seq(void) {
    static int n = 10;
    return n++;
}

int main(void) {
    int a = seq();
    int b = seq();
    int c = seq();
    printf("%d %d %d\n", a, b, c);
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>

void f(void) {
    int a = 0;
    static int s = 0;
    a++;
    s++;
    printf("%d%d ", a, s);
}

int main(void) {
    f();
    f();
    f();
    printf("\n");
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>

int global_arr[4];

int main(void) {
    static double sd;
    static char *sp;
    printf("%d %d %.1f %d\n", global_arr[0], global_arr[3], sd, sp == NULL);
    return 0;
}
```

**12.** Що скаже компілятор?

```c
#include <stdlib.h>

int *buffer = malloc(16);

int main(void) {
    return buffer != NULL;
}
```

**13.** Що виведе програма?

```c
#include <stdio.h>

const char *label(void) {
    static char buf[8];
    static int n = 0;
    snprintf(buf, sizeof buf, "L%d", ++n);
    return buf;
}

int main(void) {
    const char *a = label();
    const char *b = label();
    printf("%s %s\n", a, b);
    return 0;
}
```

**14.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int *p;
    for (int i = 0; i < 1; i++) {
        int sq = 7 * 7;
        p = &sq;
    }
    printf("%d\n", *p);
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>

int *counter_addr(void) {
    static int c = 0;
    c++;
    return &c;
}

int main(void) {
    int *p = counter_addr();
    counter_addr();
    *p += 10;
    printf("%d %d\n", *counter_addr(), p == counter_addr());
    return 0;
}
```

**16.** Що виведе програма?

```c
#include <stdio.h>

int fib_memo(int n) {
    static long cache[50];
    if (n < 2) return n;
    if (cache[n]) return (int)cache[n];
    cache[n] = fib_memo(n - 1) + fib_memo(n - 2);
    return (int)cache[n];
}

int main(void) {
    printf("%d %d\n", fib_memo(40), fib_memo(45));
    return 0;
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    for (int i = 0; i < 3; i++) {
        static int s = 0;
        int a = 0;
        s += i;
        a += i;
        printf("%d/%d ", s, a);
    }
    printf("\n");
    return 0;
}
```

### Рівень 3. Зв'язування

**18.** Що станеться при збірці?

Файл `a.c`:

```c
int limit = 5;
```

Файл `b.c`:

```c
#include <stdio.h>

extern int limit;

int main(void) {
    limit *= 2;
    printf("%d\n", limit);
    return 0;
}
```

```sh
clang a.c b.c -o app && ./app
```

**19.** Що станеться при збірці?

Файл `a.c`:

```c
static int limit = 5;
```

Файл `b.c`:

```c
#include <stdio.h>

extern int limit;

int main(void) {
    printf("%d\n", limit);
    return 0;
}
```

```sh
clang a.c b.c -o app
```

**20.** Що виведе програма?

Файл `a.c`:

```c
static int value = 1;

int a_value(void) {
    return value;
}
```

Файл `b.c`:

```c
#include <stdio.h>

static int value = 2;
int a_value(void);

int main(void) {
    value += 10;
    printf("%d %d\n", value, a_value());
    return 0;
}
```

```sh
clang a.c b.c -o app && ./app
```

**21.** Що станеться при збірці?

Файл `a.c`:

```c
int total = 1;
```

Файл `b.c`:

```c
int total = 2;

int main(void) {
    return total;
}
```

```sh
clang a.c b.c -o app
```

**22.** Що станеться при збірці з `-fno-common`?

Файл `a.c`:

```c
int hits;
```

Файл `b.c`:

```c
int hits;

int main(void) {
    return hits;
}
```

```sh
clang -fno-common a.c b.c -o app
```

**23.** Що покаже `nm` для цього файлу?

Файл `s.c`:

```c
int pub_var = 1;
static int priv_var = 2;
int pub_fn(void) { return priv_var; }
static int priv_fn(void) { return pub_var; }
int use(void) { return priv_fn(); }
```

```sh
clang -c s.c
nm s.o | grep -v ltmp
```

**24.** Що скаже компілятор?

```c
extern int configured = 3;

int main(void) {
    return configured;
}
```

**25.** Що станеться при компонуванні?

Файл `a.c`:

```c
static void log_msg(void) {}
```

Файл `b.c`:

```c
void log_msg(void);

int main(void) {
    log_msg();
    return 0;
}
```

```sh
clang a.c b.c -o app
```

**26.** Що виведе програма?

```c
#include <stdio.h>

int shared = 1;

int main(void) {
    extern int shared;
    shared += 41;
    {
        int shared = 0;
        {
            extern int shared;
            printf("%d ", shared);
        }
        printf("%d\n", shared);
    }
    return 0;
}
```

**27.** Чому типи (`struct`, `typedef`) можна визначати в заголовку, а змінні — ні?

**28.** Що покаже `nm` для оголошень без визначень?

Файл `d.c`:

```c
extern int ext_var;
int ext_fn(int);
int use(void) { return ext_fn(ext_var); }
```

```sh
clang -c d.c
nm d.o | grep -v ltmp
```

### Рівень 4. `static` і `extern` у модулях

**29.** Що виведе програма?

Файл `rng.h`:

```c
#ifndef RNG_H
#define RNG_H
void rng_seed(unsigned s);
unsigned rng_next(void);
#endif
```

Файл `rng.c`:

```c
#include "rng.h"

static unsigned state = 1;

void rng_seed(unsigned s) {
    state = s ? s : 1;
}

unsigned rng_next(void) {
    state = state * 1103515245u + 12345u;
    return (state >> 16) & 0x7FFF;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "rng.h"

int main(void) {
    rng_seed(42);
    unsigned a = rng_next(), b = rng_next();
    rng_seed(42);
    printf("%d %d\n", a == rng_next(), b == rng_next());
    return 0;
}
```

```sh
clang rng.c main.c -o app && ./app
```

**30.** Що виведе програма?

Файл `config.h`:

```c
#ifndef CONFIG_H
#define CONFIG_H
extern int verbose;
extern const char *const app_name;
#endif
```

Файл `config.c`:

```c
#include "config.h"

int verbose = 0;
const char *const app_name = "tool";
```

Файл `main.c`:

```c
#include <stdio.h>
#include "config.h"

void enable(void);

int main(void) {
    enable();
    printf("%s %d\n", app_name, verbose);
    return 0;
}
```

Файл `other.c`:

```c
#include "config.h"

void enable(void) {
    verbose = 2;
}
```

```sh
clang config.c main.c other.c -o app && ./app
```

**31.** Що станеться при збірці?

Файл `globals.h`:

```c
int error_count = 0;
```

Файл `a.c`:

```c
#include "globals.h"
void fail(void) { error_count++; }
```

Файл `main.c`:

```c
#include "globals.h"
void fail(void);
int main(void) { fail(); return error_count; }
```

```sh
clang a.c main.c -o app
```

**32.** Що станеться при збірці і що поверне програма?

Файл `limits.h`:

```c
static const int MAX_ITEMS = 16;
```

Файл `a.c`:

```c
#include "limits.h"
int a_max(void) { return MAX_ITEMS; }
```

Файл `main.c`:

```c
#include "limits.h"
int a_max(void);
int main(void) { return a_max() + MAX_ITEMS; }
```

```sh
clang a.c main.c -o app && ./app; echo "exit=$?"
```

**33.** Чому допоміжні функції модуля слід робити `static`?

### Рівень 5. Попередні визначення, типи, простори імен

**34.** Що виведе програма?

```c
#include <stdio.h>

int x;
int x;
int x = 7;

int main(void) {
    printf("%d\n", x);
    return 0;
}
```

**35.** Що скаже компілятор?

```c
int y = 1;
int y = 2;

int main(void) {
    return y;
}
```

**36.** Що виведе програма?

```c
#include <stdio.h>

struct item {
    int item;
};

int main(void) {
    struct item item = {3};
    printf("%d\n", item.item * 2);
    return 0;
}
```

**37.** Що скаже компілятор?

```c
typedef int count;

int main(void) {
    int count = 5;
    count c = 1;
    return c + count;
}
```

**38.** Що скаже компілятор?

```c
int main(void) {
    register int r = 1;
    int *p = &r;
    return *p;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    goto end;
    {
        int skipped = 1;
        printf("%d\n", skipped);
    }
end:;
    int end = 5;
    printf("%d\n", end);
    return 0;
}
```

### Рівень 6. Потоки і глибше

**40.** Що виведе програма?

```c
#include <stdio.h>
#include <pthread.h>

_Thread_local int per_thread = 0;
int shared = 0;

void *work(void *arg) {
    (void)arg;
    for (int i = 0; i < 1000; i++) per_thread++;
    return (void *)(long)per_thread;
}

int main(void) {
    pthread_t t1, t2;
    void *r1, *r2;
    pthread_create(&t1, NULL, work, NULL);
    pthread_create(&t2, NULL, work, NULL);
    pthread_join(t1, &r1);
    pthread_join(t2, &r2);
    printf("%ld %ld %d\n", (long)r1, (long)r2, per_thread);
    return 0;
}
```

**41.** Чому `static` локальна змінна-лічильник небезпечна в багатопотоковій програмі?

**42.** Що виведе програма?

```c
#include <stdio.h>

int make_id(void) {
    static int next;
    return ++next;
}

int other_id(void) {
    static int next;
    return next += 100;
}

int main(void) {
    make_id();
    other_id();
    printf("%d %d\n", make_id(), other_id());
    return 0;
}
```

**43.** Поясніть, що означає кожне з трьох слів у фразі «змінна з областю видимості блоку, статичним часом життя і без зв'язування», і наведіть приклад.

**44.** Що виведе програма?

```c
#include <stdio.h>

static int depth = 0;

int nest(int n) {
    depth++;
    int my_depth = depth;
    if (n > 0) nest(n - 1);
    return my_depth;
}

int main(void) {
    printf("%d %d\n", nest(3), depth);
    return 0;
}
```

**45.** Чому глобальні змінні вважають поганою практикою, і що використовувати натомість?

### Рівень 7. Напишіть самі

**46.** Напишіть функцію `int next_ticket(void)`, що повертає 1, 2, 3, … при послідовних викликах, і `void reset_tickets(void)`, що починає нумерацію з початку. Не використовуйте глобальних змінних із зовнішнім зв'язуванням.

**47.** Напишіть функцію `const char *ordinal(int n)`, що повертає рядок `"1st"`, `"2nd"`, `"3rd"`, `"4th"`, `"11th"`, `"22nd"` тощо, використовуючи статичний буфер, і поясніть у відповіді обмеження такого підходу.

**48.** Напишіть функцію `int once(void)`, що повертає 1 лише під час першого виклику, а далі — 0.

**49.** Напишіть функцію `double running_average(double x)`, що повертає середнє всіх значень, переданих їй досі.

**50.** Напишіть функцію `int *lazy_table(void)`, що при першому виклику заповнює статичний масив з 10 квадратів (0, 1, 4, …, 81) і повертає вказівник на нього; повторні виклики не перераховують таблицю (порахуйте кількість заповнень у статичному лічильнику `int lazy_fills(void)`).

### Відповіді

1. `20 30 20`. До внутрішнього оголошення в блоці видно змінну `main` (20); після нього — нову (30).
2. `2 1`. Область видимості лексична: `get` визначено поза `main`, і вона бачить глобальну `n`.
3. `5 100`
4. Помилка компіляції в рядку 4: `use of undeclared identifier 'i'`
5. Попередження в рядку 3: `declaration shadows a variable in the global scope [-Wshadow]`
6. Помилка компіляції в рядку 3: `redefinition of 'x'`
7. `20 21 1 21 1`
8. `3`. `acc` створюється заново на кожній ітерації з ініціалізатором 0 — вона не накопичує значення між ітераціями.
9. `10 11 12`
10. `11 12 13 `
11. `0 0 0.0 1`
12. Помилка компіляції в рядку 3: `initializer element is not a compile-time constant`. Ініціалізатор об'єкта зі статичним часом життя обчислюється до старту програми і має бути константним виразом; виклик функції таким не є.
13. `L2 L2`
14. Під санітайзером в рядку 9: `AddressSanitizer: stack-use-after-scope`
15. `13 1`. Адреса статичної змінної дійсна весь час роботи програми; це той самий об'єкт при кожному виклику.
16. `102334155 1134903170`. Статичний масив обнулено при старті і він зберігає обчислені значення між викликами — мемоізація без глобальних змінних.
17. `0/0 1/1 3/2 `
18. `10`
19. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_limit", referenced from:
         _main in b.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   `static` дало `limit` внутрішнє зв'язування; для `extern int limit` у `b.c` зовнішнього визначення немає.
20. `12 1`
21. Вивід команд:

   ```text
   duplicate symbol '_total' in:
       a.o
       b.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

22. Вивід команд:

   ```text
   duplicate symbol '_hits' in:
       a.o
       b.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   Два попередні визначення в різних файлах. З `-fno-common` (типово для GCC 10+ і clang 11+ на Linux) це два визначення — помилка компонування; з `-fcommon` (типово для Apple clang) вони злилися б в одну змінну.
23. Вивід команд:

   ```text
   $ clang -c s.c
   $ nm s.o | grep -v ltmp
   0000000000000020 t _priv_fn
   0000000000000030 d _priv_var
   0000000000000000 T _pub_fn
   000000000000002c D _pub_var
   000000000000000c T _use
   ```
   Великі літери — глобальні символи (зовнішнє зв'язування), малі — локальні (`static`). Обидві змінні ініціалізовані, тому в секції даних (`D`/`d`).
24. Попередження в рядку 1: `'extern' variable has an initializer [-Wextern-initializer]`. `extern` з ініціалізатором — це все одно визначення; компілятор попереджає, бо `extern` тут зайве і вводить в оману.
25. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_log_msg", referenced from:
         _main in b.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

26. `42 0`. `extern` у блоці посилається на об'єкт із зовнішнім зв'язуванням — ту саму глобальну `shared`, навіть якщо її сховала локальна змінна.
27. Типи не мають зв'язування і не займають пам'яті в об'єктному файлі: це лише опис для компілятора, і кожна одиниця трансляції має отримати власну копію опису (однакову). Визначення змінної виділяє пам'ять і створює символ; якщо заголовок включено в кілька `.c`, кожен `.o` матиме свій символ — дублікат при компонуванні.
28. Вивід команд:

   ```text
   $ clang -c d.c
   $ nm d.o | grep -v ltmp
                    U _ext_fn
                    U _ext_var
   0000000000000000 T _use
   ```
   `extern`-оголошення не створюють визначень: обидва імена — невизначені (`U`) символи, які компонувальник шукатиме в інших файлах.
29. `1 1`. Стан генератора — `static` у модулі: користувач не може його зіпсувати, але функції інтерфейсу дають відтворювану послідовність.
30. `tool 2`
31. Вивід команд:

   ```text
   duplicate symbol '_error_count' in:
       a.o
       main.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

32. `exit=32`. `static const` у заголовку дає кожному файлу власну копію з внутрішнім зв'язуванням — конфлікту немає (компілятор зазвичай взагалі підставляє значення).
33. Без `static` функція має зовнішнє зв'язування: її ім'я потрапляє в глобальну таблицю символів і може конфліктувати з однойменною функцією в іншому файлі чи бібліотеці (`duplicate symbol` або, гірше, мовчазна підміна). `static` приховує реалізацію, зменшує публічний інтерфейс, дозволяє вільно змінювати і перейменовувати функцію, і дає компілятору більше свободи для оптимізації (вбудовування, видалення невикористаної функції).
34. `7`. В одній одиниці трансляції кілька попередніх визначень і одне справжнє зливаються в один об'єкт.
35. Помилка компіляції в рядку 2: `redefinition of 'y'`
36. `6`
37. Помилка компіляції в рядку 5: `expected ';' after expression`; помилка компіляції в рядку 5: `use of undeclared identifier 'c'`; помилка компіляції в рядку 6: `use of undeclared identifier 'c'`; попередження в рядку 5: `expression result unused [-Wunused-value]`. Змінна `count` у блоці сховала ім'я типу `count` — вони в одному просторі імен.
38. Помилка компіляції в рядку 3: `address of register variable requested`
39. `5`. Мітки мають власний простір імен і область видимості «функція», тому змінна `end` не конфліктує з міткою `end`.
40. `1000 1000 0`. Кожен потік має власну копію `per_thread`, тому обидва дорахували до 1000, а копія головного потоку лишилась 0.
41. Вона одна на всі потоки: якщо два потоки одночасно виконують `count++`, операції читання-зміни-запису перемежовуються і частина збільшень губиться (гонка даних — UB у моделі пам'яті C11). Рішення: `_Thread_local` (якщо потрібна копія на потік), `_Atomic int` або м'ютекс (якщо стан спільний).
42. `2 200`. Дві `static` змінні з однаковим іменем у різних функціях — різні об'єкти без зв'язування.
43. Область видимості блоку — ім'я використовується лише всередині фігурних дужок, де оголошене. Статичний час життя — об'єкт існує від старту до завершення програми і ініціалізується один раз. Без зв'язування — це ім'я не пов'язане ні з якими іншими оголошеннями, навіть однойменними в тому самому файлі. Приклад: `void f(void) { static int calls = 0; calls++; }`.
44. `1 4`. `depth` — одна статична змінна на всі виклики, а `my_depth` — автоматична, окрема в кожному кадрі; найзовнішній виклик зберіг 1.
45. Будь-який код може їх змінити, тож залежності між частинами програми неявні; функції з побічними ефектами на глобальний стан важче тестувати, повторно використовувати й робити потокобезпечними; ім'я із зовнішнім зв'язуванням може конфліктувати. Натомість: передавати стан параметрами (структура контексту), тримати стан модуля в `static`-змінних з функціями доступу, використовувати непрозорі типи.
46. Один з розв'язків:

   ```c
   static int ticket_counter = 0;
   
   int next_ticket(void) {
       return ++ticket_counter;
   }
   
   void reset_tickets(void) {
       ticket_counter = 0;
   }
   ```
   Дві функції ділять стан, тому лічильник не може бути `static` усередині однієї з них; `static` на рівні файлу ховає його від інших файлів.
47. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   const char *ordinal(int n) {
       static char buf[16];
       const char *suf = "th";
       int last2 = n % 100;
       if (last2 < 11 || last2 > 13) {
           switch (n % 10) {
           case 1: suf = "st"; break;
           case 2: suf = "nd"; break;
           case 3: suf = "rd"; break;
           }
       }
       snprintf(buf, sizeof buf, "%d%s", n, suf);
       return buf;
   }
   ```
   Обмеження: результат перезаписується наступним викликом (не можна зберегти два результати одночасно), функція не потокобезпечна.
48. Один з розв'язків:

   ```c
   int once(void) {
       static int done = 0;
       if (done) return 0;
       done = 1;
       return 1;
   }
   ```

49. Один з розв'язків:

   ```c
   double running_average(double x) {
       static double sum = 0;
       static long count = 0;
       sum += x;
       count++;
       return sum / count;
   }
   ```

50. Один з розв'язків:

   ```c
   static int table_fills = 0;
   
   int *lazy_table(void) {
       static int table[10];
       static int ready = 0;
       if (!ready) {
           for (int i = 0; i < 10; i++) table[i] = i * i;
           ready = 1;
           table_fills++;
       }
       return table;
   }
   
   int lazy_fills(void) {
       return table_fills;
   }
   ```
   Ліниве обчислення обходить обмеження «ініціалізатор статичного об'єкта — лише константа».
