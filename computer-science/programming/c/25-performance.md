# C: швидкий код

C швидкий не сам по собі. Він лише не заважає. Одна й та сама сума може йти в десять разів повільніше через порядок обходу, і жодна «оптимізація виразу» цього не поверне. Тут — що справді важить: пам'ять, передбачуваність і те, що ви дозволяєте зробити компілятору.

Пов'язані нотатки: [08-arrays.md](08-arrays.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md), [23-allocators.md](23-allocators.md), [[12 Ієрархія кешів]], [[11 Конвеєр і передбачення переходів]], [[19 Продуктивність ARM64]].

---

## 1. Спершу міряти

`bench.h`

```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static inline double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

static volatile long sink;

#define BEST(result, expression) do {                    \
    result = 1e9;                                        \
    for (int run_ = 0; run_ < 7; run_++) {               \
        double start_ = now();                           \
        sink = (long)(expression);                       \
        double took_ = now() - start_;                   \
        if (took_ < result) result = took_;              \
    }                                                    \
} while (0)
```

Чотири правила, і всі вже в цьому файлі:

1. Годинник **монотонний**: звичайний можуть перевести.
2. Результат **використано** (`volatile sink`), інакше компілятор викине всю роботу.
3. Кілька запусків, беремо **найменший**: шум лише додає.
4. Збирати з `-O2`. Вимірювати `-O0` безглуздо.

А перш ніж міряти шматок, знайдіть його: `perf record` на Linux, Instruments або `sample` на macOS. Інтуїція про «повільне місце» помиляється майже завжди.

## 2. Порядок обходу

```c
#include "bench.h"

enum { N = 3000 };
static int m[N][N];

static long by_rows(void) {
    long s = 0;
    for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) s += m[i][j];
    return s;
}
static long by_columns(void) {
    long s = 0;
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) s += m[i][j];
    return s;
}

int main(void) {
    for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) m[i][j] = i ^ j;
    double r, c;
    BEST(r, by_rows());
    BEST(c, by_columns());
    printf("same sum: %d, columns more than 3x slower: %s\n", by_rows() == by_columns(), c > 3 * r ? "yes" : "no");
    return 0;
}
```

```text
▶ same sum: 1, columns more than 3x slower: yes
```

Кількість додавань однакова. Рядками процесор читає сусідні байти: одна доставка в кеш годує 16–32 числа, і наступну він замовляє наперед. Стовпцями кожне число — нова доставка.

## 3. Структура масивів

Гра оновлює лише `x`, а структура має ще 60 байтів:

```c
#include "bench.h"

enum { N = 200000 };
struct particle { float x, vx; char other[56]; };
static struct particle aos[N];
static struct { float x[N], vx[N]; } soa;

static long move_aos(void) {
    for (int k = 0; k < 20; k++) for (int i = 0; i < N; i++) aos[i].x += aos[i].vx;
    return (long)aos[N - 1].x;
}
static long move_soa(void) {
    for (int k = 0; k < 20; k++) for (int i = 0; i < N; i++) soa.x[i] += soa.vx[i];
    return (long)soa.x[N - 1];
}

int main(void) {
    for (int i = 0; i < N; i++) aos[i].vx = soa.vx[i] = 1;
    double a, s;
    BEST(a, move_aos());
    BEST(s, move_soa());
    printf("struct of arrays more than 3x faster: %s\n", a > 3 * s ? "yes" : "no");
    return 0;
}
```

```text
▶ struct of arrays more than 3x faster: yes
```

Два виграші: у кеш потрапляє лише потрібне, а числа поспіль компілятор обробляє по чотири однією інструкцією (**векторизація**). Проміжний варіант — розділити «гарячі» й «холодні» поля.

## 4. Не заважати компілятору

**`restrict`.** Без нього запис у `out[i]` міг змінити `*scale`, і його доводиться перечитувати:

`scale.c`

```c
#include <stddef.h>
void plain(float *out, const float *in, const float *scale, size_t n) {
    for (size_t i = 0; i < n; i++) out[i] = in[i] * *scale;
}
void promised(float *restrict out, const float *restrict in, const float *restrict scale, size_t n) {
    for (size_t i = 0; i < n; i++) out[i] = in[i] * *scale;
}
```

```sh
clang -O2 -Rpass=loop-vectorize -Rpass-missed=loop-vectorize -c scale.c 2>&1 | grep remark | cut -c1-110
clang -O2 -S scale.c -o - | awk '/^_[a-z]+:/{name=$1} /^\t[a-z]/{n[name]++} END{for(k in n) print k, n[k]}' | sort
```

```text
$ clang -O2 -Rpass=loop-vectorize -Rpass-missed=loop-vectorize -c scale.c 2>&1 | grep remark | cut -c1-110
scale.c:3:5: remark: vectorized loop (vectorization width: 4, interleaved count: 4) [-Rpass=loop-vectorize]
scale.c:6:5: remark: vectorized loop (vectorization width: 4, interleaved count: 4) [-Rpass=loop-vectorize]
$ clang -O2 -S scale.c -o - | awk '/^_[a-z]+:/{name=$1} /^\t[a-z]/{n[name]++} END{for(k in n) print k, n[k]}' | sort
_plain: 65
_promised: 51
```

Цикл векторизовано в обох, але в першому довелося додати перевірку «чи не перетинаються» і повільний запасний шлях: інструкцій більше.

Звіт `-Rpass-missed` (у GCC `-fopt-info-missed`) каже, **чому** цикл не векторизовано. Найчастіше: виклик функції всередині, вихід посередині, залежність від попереднього оберту.

**Дробова сума.** `s += a[i]` для `float` не векторизується: додавання дробових не асоціативне, порядок змінив би відповідь. `-ffast-math` дозволяє, але водночас скасовує `NaN` та інші гарантії. Краще розписати самому:

```c
#include "bench.h"

enum { N = 100000 };
static float a[N];

static float simple(void) {
    float s = 0;
    for (int i = 0; i < N; i++) s += a[i];
    return s;
}
static float lanes(void) {
    float s[8] = {0};
    for (int i = 0; i + 8 <= N; i += 8) for (int k = 0; k < 8; k++) s[k] += a[i + k];
    return s[0] + s[1] + s[2] + s[3] + s[4] + s[5] + s[6] + s[7];
}

int main(void) {
    for (int i = 0; i < N; i++) a[i] = (float)(i % 7);
    double x, y;
    BEST(x, simple());
    BEST(y, lanes());
    printf("%.0f %.0f, lanes more than 2x faster: %s\n", simple(), lanes(), x > 2 * y ? "yes" : "no");
    return 0;
}
```

```text
▶ 299995 299995, lanes more than 2x faster: yes
```

## 5. Розгалуження

Процесор вгадує, куди піде `if`, і працює наперед. Вгадав — безкоштовно; ні — 10–20 тактів. Тому `if` на випадкових даних дорогий, на передбачуваних — ні.

Замінити вибір обчисленням:

```c
count += (x > limit);
max = x > max ? x : max;
```

Компілятор і сам часто так робить. Перевіряйте вимірюванням: іноді розгалуження краще, бо дозволяє **не чекати** на дані.

## 6. Прапорці

| Прапорець | Що дає |
|---|---|
| `-O2` | розумна норма |
| `-O3` | більше вбудовування й розгортання; не завжди швидше |
| `-march=native` | інструкції **цієї** машини; деінде може впасти |
| `-flto` | вбудовувати функції між файлами |
| `-fprofile-generate` / `-use` | оптимізувати за справжнім запуском |
| `-Os` | менший код, інколи швидший через кеш інструкцій |

## 7. Чого не робити

- `x >> 1` замість `x / 2`, `register`, розгортання руками: компілятор це вміє.
- `inline` усюди: це порада, яку він не слухає.
- Оптимізувати те, що займає 1 % часу. Якщо частка місця `p`, а прискорили у `k` разів, разом виграш 1 / (1 − p + p/k): із p = 0,1 ніколи не більше за 1,11.

## Ключовий приклад: множення матриць

`c[i][j] += a[i][k] * b[k][j]` — три цикли. Їх можна поставити в будь-якому порядку, відповідь та сама.

**Спосіб 1 — `i, j, k`,** як у підручнику. Внутрішній цикл іде стовпцем `b`: промах на кожному кроці.

**Спосіб 2 — `i, k, j`.** Внутрішній цикл іде рядком `b` і рядком `c`. Усе поспіль, векторизується.

**Спосіб 3 — блоками.** Матриця не вміщується в кеш, тож множимо шматками, що вміщуються. Так працюють бібліотеки BLAS.

```c
#include "bench.h"
#include <string.h>

enum { N = 300 };
static double a[N][N], b[N][N], c[N][N];

static long ijk(void) {
    memset(c, 0, sizeof c);
    for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) for (int k = 0; k < N; k++) c[i][j] += a[i][k] * b[k][j];
    return (long)c[7][9];
}
static long ikj(void) {
    memset(c, 0, sizeof c);
    for (int i = 0; i < N; i++) for (int k = 0; k < N; k++) for (int j = 0; j < N; j++) c[i][j] += a[i][k] * b[k][j];
    return (long)c[7][9];
}

int main(void) {
    for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) a[i][j] = i + j, b[i][j] = i - j;
    double x, y;
    long first = ijk(), second = ikj();
    BEST(x, ijk());
    BEST(y, ikj());
    printf("same: %d, ikj more than 2x faster: %s\n", first == second, x > 2 * y ? "yes" : "no");
    return 0;
}
```

```text
▶ same: 1, ikj more than 2x faster: yes
```

**Урок:** алгоритм той самий, O(n³). Різниця — лише в порядку, у якому просимо пам'ять.

## Кілька способів зрозуміти

- **Бібліотека.** Кеш — ваш стіл, пам'ять — сховище. Приносять завжди цілу полицю; користуйтеся сусідніми книжками.
- **Конвеєр.** Процесор готує наступне, не дочекавшись попереднього. Все непередбачуване зупиняє стрічку.
- **Перекладач.** Компілятор перекладе майстерно, якщо ви сказали правду й нічого не приховали (`restrict`, `const`, `static`).

## Передбачте

1. Масив із мільйона чисел відсортували, і цикл `if (a[i] > 50) s += a[i]` прискорився. Чому?

*Міркування:* розгалуження стало передбачуваним: спершу все «ні», потім усе «так». Якщо ж компілятор замінив `if` на вибір, різниці не буде.

2. Структуру зменшили з 72 до 64 байтів. Чому обхід прискорився більше ніж на 11 %?

*Міркування:* 64 рівно ділить рядок кешу; 72 змушувала частину елементів лежати на двох.

3. Два потоки збільшують **різні** лічильники поруч у масиві й гальмують один одного. Чому?

*Міркування:* лічильники в одному рядку кешу, і він перестрибує між ядрами. Це хибне спільне користування; лікує `_Alignas(128)`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Міряти `-O0` | висновки ні про що | `-O2` |
| Не використати результат | 0 нс: код викинуто | `volatile` приймач |
| Один запуск | шум | кілька, найменший |
| Список «бо вставка O(1)» | промах на кожному вузлі | масив |
| `strlen` в умові циклу | O(n²) | порахувати раз |
| `-ffast-math` на весь проєкт | `isnan` завжди хибна | не вмикати |

## Шпаргалка

- Профіль → вимір → зміна → вимір.
- Дані поспіль; внутрішній цикл — за останнім індексом.
- Гарячі поля окремо від холодних.
- `restrict`, `static`, `-flto` — більше знання компілятору.
- Дивитися: `-Rpass-missed`, `-S`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Функція займає 40 % часу. Прискорили її вчетверо. У скільки разів швидша програма?

**2.** Чому беруть найменший час, а не середній?

### Рівень 2. Знайти

**3.** Чим погано?

```c
for (size_t i = 0; i < strlen(s); i++) if (s[i] == ' ') s[i] = '_';
```

**4.** `double` чи `float` для мільйона координат, якщо точності вистачає обох?

### Рівень 3. Написати

**5.** Перепишіть обертання зображення на 90° так, щоб воно працювало плитками 32×32, і перевірте збіг із простим.

**6.** Порахуйте кількість кожного байта в буфері. Чому чотири таблиці замість однієї можуть бути швидші?

### Рівень 4. Глибше

**7.** Чому `-O3` інколи повільніший за `-O2`?

**8.** Пошук у відсортованому масиві на мільйон елементів двійковим пошуком — 20 кроків. Чому B-дерево з вузлами по 64 байти швидше?

### Відповіді

1. 1 / (0,6 + 0,4/4) = 1/0,7 ≈ 1,43.

2. Перешкоди (інші програми, переривання) лише додають час. Найменше значення найближче до справжньої роботи. Для серверів, навпаки, дивляться на 99-й відсоток: там цікаві саме перешкоди.

3. `strlen` проходить рядок на кожному оберті: O(n²). Винести компілятор не може, бо `s` змінюється. Правильно: `for (char *p = s; *p; p++)`.

4. `float`: удвічі менше пам'яті, удвічі більше чисел в одній векторній інструкції.

5. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <string.h>

   enum { N = 1000, T = 32 };
   static unsigned char in[N][N], simple[N][N], tiled[N][N];

   int main(void) {
       for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) in[i][j] = (unsigned char)(i * 7 + j);
       for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) simple[j][N - 1 - i] = in[i][j];
       for (int bi = 0; bi < N; bi += T)
           for (int bj = 0; bj < N; bj += T)
               for (int i = bi; i < N && i < bi + T; i++)
                   for (int j = bj; j < N && j < bj + T; j++) tiled[j][N - 1 - i] = in[i][j];
       printf("%d\n", memcmp(simple, tiled, sizeof simple) == 0);
       return 0;
   }
   ```

   ```text
   ▶ 1
   ```
   У плитці обидва масиви — і той, що читаємо, і той, у який пишемо, — лишаються в кеші.

6. Один з розв'язків:

   ```c
   #include <stdio.h>
   #include <string.h>

   static void histogram(const unsigned char *d, size_t n, unsigned out[256]) {
       unsigned t[4][256] = {0};
       size_t i = 0;
       for (; i + 4 <= n; i += 4) for (int k = 0; k < 4; k++) t[k][d[i + k]]++;
       for (; i < n; i++) t[0][d[i]]++;
       for (int b = 0; b < 256; b++) out[b] = t[0][b] + t[1][b] + t[2][b] + t[3][b];
   }

   int main(void) {
       const char *text = "mississippi";
       unsigned h[256];
       histogram((const unsigned char *)text, strlen(text), h);
       printf("i%u m%u p%u s%u\n", h['i'], h['m'], h['p'], h['s']);
       return 0;
   }
   ```

   ```text
   ▶ i4 m1 p2 s4
   ```
   Однакові байти поспіль змушують чекати: збільшити лічильник не можна, доки не записано попереднє збільшення. Чотири таблиці розривають цю залежність.

7. Розгорнутий код не вміщується в кеш інструкцій, а векторні версії мають підготовку, що не окупається на коротких циклах.

8. Кожен крок двійкового пошуку — новий рядок кешу, тобто промах. Вузол дерева вміщує 16 чисел в одному рядку: 5 промахів замість ~15.
