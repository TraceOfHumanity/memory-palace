# C: ABI, динамічні бібліотеки й інші мови

Python, Node, Rust, Swift, Go — усі вміють викликати C. Не тому, що C найкраща, а тому, що її **двійковий інтерфейс** простий і сталий: ім'я функції, регістри для аргументів, розкладка структур. Ця нотатка — про домовленість на рівні байтів і про те, як випустити бібліотеку, яку не зламає наступна версія.

Пов'язані нотатки: [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md), [14-scope-lifetime-linkage.md](14-scope-lifetime-linkage.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [12-function-pointers-and-declarations.md](12-function-pointers-and-declarations.md), [[09 Функції і стек ARM64]].

---

## 1. API і ABI

- **API** — домовленість у тексті: назви, типи, заголовок. Порушили — не **збереться**.
- **ABI** — домовленість у байтах: які регістри, розмір структури, назва символу. Порушили — збереться, а працюватиме **хибно**.

Заголовок і бібліотека від різних версій — класичний злам ABI: програма виділила 16 байтів, а бібліотека пише 24.

ABI визначають процесор разом із системою. На ARM64 перші вісім цілих аргументів ідуть у `x0`–`x7`, дробові — у `v0`–`v7`, результат — у `x0`. На x86-64 у Linux — `rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`; у Windows — інші.

## 2. Імена символів

`shapes.c`

```c
#include <stdlib.h>

struct circle { double r; };

static double square(double x) { return x * x; }

struct circle *circle_new(double r) {
    struct circle *c = malloc(sizeof *c);
    if (c) c->r = r;
    return c;
}
double circle_area(const struct circle *c) { return 3.14159265358979 * square(c->r); }
void circle_free(struct circle *c) { free(c); }
__attribute__((visibility("hidden"))) int internal_helper(void) { return 1; }
int shapes_version(void) { return 1; }
```

```sh
clang -O1 -shared -fPIC shapes.c -o libshapes.so
nm -gU libshapes.so | cut -c18-
```

```text
$ clang -O1 -shared -fPIC shapes.c -o libshapes.so
$ nm -gU libshapes.so | cut -c18-
T _circle_area
T _circle_free
T _circle_new
T _shapes_version
```

У таблиці немає ні типів, ні параметрів — лише ім'я (на macOS із підкресленням попереду). Тому лінкер не помітить, що функцію оголошено інакше. `static` і `hidden` назовні не видно.

C++ кодує типи в ім'я (`_Z4areai`), щоб мати перевантаження. Тому заголовок, що служить обом мовам, пишуть так:

```c
#ifdef __cplusplus
extern "C" {
#endif

int shapes_version(void);

#ifdef __cplusplus
}
#endif
```

**Приховуйте все типово** (`-fvisibility=hidden`) і відкривайте потрібне. Що відкрито — те доведеться підтримувати.

## 3. Завантажити під час роботи

`dlopen` — основа всіх плагінів:

`host.c`

```c
#include <dlfcn.h>
#include <stdio.h>

int main(void) {
    void *lib = dlopen("./libshapes.so", RTLD_NOW | RTLD_LOCAL);
    if (!lib) return fprintf(stderr, "%s\n", dlerror()), 1;
    int (*version)(void) = (int (*)(void))dlsym(lib, "shapes_version");
    void *missing = dlsym(lib, "no_such_function");
    printf("version %d, missing: %s\n", version ? version() : -1, missing ? "found" : "NULL");
    return dlclose(lib);
}
```

```sh
clang -Wall host.c -o host && ./host
```

```text
version 1, missing: NULL
```

Тип функції ви стверджуєте самі. Помилитеся — UB без попередження. Тому плагіни зазвичай віддають **одну** функцію, що повертає структуру з вказівниками й номером версії.

## 4. Виклик із Python

`use.py`

```python
import ctypes
lib = ctypes.CDLL("./libshapes.so")
lib.circle_new.restype = ctypes.c_void_p
lib.circle_new.argtypes = [ctypes.c_double]
lib.circle_area.restype = ctypes.c_double
lib.circle_area.argtypes = [ctypes.c_void_p]
lib.circle_free.restype = None
lib.circle_free.argtypes = [ctypes.c_void_p]
c = lib.circle_new(2.0)
print(round(lib.circle_area(c), 3))
lib.circle_free(c)
```

```sh
python3 use.py
```

```text
12.566
```

Без `restype` Python вважав би результат 32-бітним `int` і відрізав би половину вказівника. Це не каприз: у таблиці символів типів **немає**, і хтось мусить їх назвати.

## 5. Кордон між мовами

- **Хто виділив, той і звільняє.** Бібліотека дає `circle_free`; чужий `free` може належати іншій купі.
- **Рядки**: `const char *`, UTF-8, із `'\0'`; і сказати, доки живе.
- **Ширина типів**: `int32_t`, а не `long` (на Windows 64 біти — це `long long`).
- **Зворотні виклики** приймають `void *context`: інакше чужа мова не передасть свого стану.
- **Помилки** — кодом. Винятки C++ через C-функції не проходять.
- **Потоки**: сказати, чи можна кликати з кількох.

## 6. Еволюція без зламу

Можна:

- додати нову функцію;
- додати поле в **непрозору** структуру: користувачі бачать лише `struct circle;`, розміру не знають.

Не можна: змінити параметри чи поля видимої структури, порядок полів, значення `enum`, прибрати функцію.

Якщо структура мусить бути видима, перше поле — її розмір:

```c
#include <stddef.h>
#include <stdio.h>
#include <string.h>

struct options { size_t size; int width; int depth; };

static int depth_of(const struct options *user) {
    struct options o = { sizeof o, 80, 4 };
    memcpy(&o, user, user->size < sizeof o ? user->size : sizeof o);
    return o.depth;
}

int main(void) {
    struct { size_t size; int width; } old = { offsetof(struct options, depth), 100 };
    struct options fresh = { sizeof fresh, 100, 8 };
    struct options seen;
    memset(&seen, 0, sizeof seen);
    memcpy(&seen, &old, old.size);
    printf("%d %d\n", depth_of(&seen), depth_of(&fresh));
    return 0;
}
```

```text
▶ 4 8
```

Стара програма не знала про `depth` і отримала типове значення. Так роблять ядро Linux і Windows API.

У Linux номер у `libshapes.so.1` (**soname**) міняють, коли ABI зламано: старі програми далі беруть стару.

## 7. Поширені дрібниці ABI

- `bool` — один байт; `enum` — зазвичай `int`, але C23 дозволяє вказати.
- Малі структури передаються в регістрах, великі — за адресою, прихованою від вас.
- Функція з `...` на Apple ARM64 бере змінні аргументи **зі стека**, а звичайна — з регістрів. Тому виклик без правильного прототипу тут справді ламається.

## Ключовий приклад: прискорити Python-цикл

Сума квадратів масиву з мільйона чисел.

**Спосіб 1 — викликати C на кожен елемент.** Мільйон переходів між мовами, кожен дорожчий за саму роботу. Виходить **не** швидше.

**Спосіб 2 — один виклик на весь масив.** Передати вказівник і довжину.

**Спосіб 3 — готова бібліотека.** NumPy зробив те саме й дав зручний інтерфейс.

`squares.c`

```c
#include <stddef.h>
double sum_squares(const double *a, size_t n) {
    double s = 0;
    for (size_t i = 0; i < n; i++) s += a[i] * a[i];
    return s;
}
```

Серце `bench.py`; решта — лише виміри часу:

```python
def one_by_one():
    s = 0.0
    x = (ctypes.c_double * 1)()
    for v in data:
        x[0] = v
        s += lib.sum_squares(x, 1)
    return s

python_only = lambda: sum(v * v for v in data)
one_call = lambda: lib.sum_squares(array, n)
```

```sh
clang -O2 -shared -fPIC squares.c -o libsquares.so && python3 bench.py
```

```text
True per element slower than Python: True | one call 10x faster: True
```

**Урок:** кордон між мовами коштує. Переходьте його рідко й несіть багато.

## Кілька способів зрозуміти

- **Розетка.** API — інструкція до приладу, ABI — форма вилки. Гарна інструкція не допоможе, якщо штирі інші.
- **Спільна мова на ринку.** C — та мова, яку знають усі, хоч рідною вона є не всім.
- **Непрозорий вказівник — номерок.** Його можна тримати й віддати, але не розібрати.

## Передбачте

1. Бібліотека додала поле в кінець видимої структури. Програму не перезібрали. Що буде?

*Міркування:* бібліотека писатиме за межі меншої структури програми. Можливо, тихо.

2. Дві бібліотеки мають глобальну функцію `init`. Що станеться?

*Міркування:* залежить від системи й порядку; одна може отримати чужу. Тому префікс (`shapes_`) і приховані символи.

3. Функцію оголошено `int f()` у C17, а визначено `int f(double)`. Лінкер змовчить?

*Міркування:* так: імена збіглися. А аргументи опиняться не в тих регістрах.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `restype` у `ctypes` | обрізаний вказівник, падіння | вказати всі типи |
| Чужий `free` | зіпсована купа | функція `…_free` у бібліотеці |
| Видимі структури в заголовку | кожне поле — злам ABI | непрозорий тип |
| Усі символи відкриті | випадкові збіги, важкі зміни | `-fvisibility=hidden` |
| Забути `extern "C"` | `undefined symbol` із C++ | охорона `__cplusplus` |

## Шпаргалка

- `nm -gU` (macOS), `nm -D --defined-only` (Linux) — що видно назовні.
- `otool -L` / `ldd` — від чого залежить.
- `dlopen`, `dlsym`, `dlerror`.
- Непрозорий тип, `new`/`free` парою, `void *context`, коди помилок.
- Зламали ABI — новий soname.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що зламає лише API, а що ABI: а) перейменували параметр; б) `int` → `long` у параметрі; в) переставили поля видимої структури; г) додали функцію?

**2.** Чому `static`-функція не видна через `dlsym`?

### Рівень 2. Знайти

**3.** Програма на Python падає лише інколи: `name = lib.get_name(); lib.close(); print(name)`, де `get_name` повертає вказівник усередину об'єкта. Чому?

### Рівень 3. Написати

**4.** Зробіть систему плагінів: кожен віддає `struct plugin { int abi; const char *name; int (*run)(int); }`, а програма відмовляє несумісним.

**5.** Передайте з Python функцію порівняння в `qsort`.

### Рівень 4. Глибше

**6.** Чому програма, зібрана на новому Linux, часто не запускається на старому?

**7.** Чим `RTLD_LOCAL` кращий для плагінів за `RTLD_GLOBAL`?

### Відповіді

1. а) нічого; б) ABI (вихідний код здебільшого збереться); в) ABI; г) нічого.

2. У неї внутрішнє зв'язування: символу в динамічній таблиці немає.

3. Після `close` пам'ять звільнено. Скопіювати рядок до закриття. А в документації записати, доки живе результат.

4. `plugin.h`

   ```c
   struct plugin { int abi; const char *name; int (*run)(int); };
   enum { PLUGIN_ABI = 2 };
   ```

   `twice.c`

   ```c
   #include "plugin.h"
   static int run(int x) { return x * 2; }
   const struct plugin *plugin_get(void) {
       static const struct plugin p = { PLUGIN_ABI, "twice", run };
       return &p;
   }
   ```

   `ancient.c`

   ```c
   #include "plugin.h"
   const struct plugin *plugin_get(void) {
       static const struct plugin p = { 1, "ancient", 0 };
       return &p;
   }
   ```

   `loader.c`

   ```c
   #include <dlfcn.h>
   #include <stdio.h>
   #include "plugin.h"

   int main(int argc, char **argv) {
       for (int i = 1; i < argc; i++) {
           void *lib = dlopen(argv[i], RTLD_NOW | RTLD_LOCAL);
           const struct plugin *(*get)(void) = lib ? (const struct plugin *(*)(void))dlsym(lib, "plugin_get") : NULL;
           const struct plugin *p = get ? get() : NULL;
           if (!p) printf("%s: not a plugin\n", argv[i]);
           else if (p->abi != PLUGIN_ABI) printf("%s: abi %d, need %d\n", p->name, p->abi, PLUGIN_ABI);
           else printf("%s(21) = %d\n", p->name, p->run(21));
           if (lib) dlclose(lib);
       }
       return 0;
   }
   ```

   ```sh
   clang -shared -fPIC twice.c -o twice.so && clang -shared -fPIC ancient.c -o ancient.so && clang loader.c -o loader
   ./loader ./twice.so ./ancient.so ./none.so
   ```

   ```text
   $ clang -shared -fPIC twice.c -o twice.so && clang -shared -fPIC ancient.c -o ancient.so && clang loader.c -o loader
   $ ./loader ./twice.so ./ancient.so ./none.so
   twice(21) = 42
   ancient: abi 1, need 2
   ./none.so: not a plugin
   ```

5. `sort.py`

   ```python
   import ctypes
   lib = ctypes.CDLL(None)
   INT = ctypes.POINTER(ctypes.c_int)
   Compare = ctypes.CFUNCTYPE(ctypes.c_int, INT, INT)
   a = (ctypes.c_int * 5)(3, 1, 5, 2, 4)
   compare = Compare(lambda x, y: y[0] - x[0])
   lib.qsort.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_size_t, Compare]
   lib.qsort.restype = None
   lib.qsort(a, 5, 4, compare)
   print(list(a))
   ```

   ```sh
   python3 sort.py
   ```

   ```text
   [5, 4, 3, 2, 1]
   ```
   `compare` лежить у змінній, щоб Python не прибрав його, поки C ще може кликати.

6. Символи glibc мають версії (`memcpy@GLIBC_2.14`), і програма вимагає найновішу з тих, що були при збиранні. Збирають на найстарішій підтримуваній системі або статично з musl.

7. Символи одного плагіна не перекривають символи іншого. Обидва можуть мати свою `plugin_get`, як у задачі вище.
