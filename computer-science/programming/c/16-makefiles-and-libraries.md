# C: Makefile, статичні й динамічні бібліотеки

Коли файлів у проєкті більше трьох, вручну викликати компілятор для кожного і пам'ятати, що перекомпілювати після зміни заголовка, — неможливо. Цю роботу виконує **`make`**: він читає `Makefile` з правилами «що з чого збирається і якою командою» і перебудовує лише те, що застаріло. Другий інструмент організації коду — **бібліотеки**: готові до компонування набори об'єктних файлів, статичні (`.a`, копіюються в програму) і динамічні (`.so` на Linux, `.dylib` на macOS, `.dll` на Windows; завантажуються під час запуску). Ця нотатка — про GNU Make від першого правила до автоматичних залежностей, про створення і використання бібліотек, порядок компонування, `rpath` і `pkg-config`, і коротко — про CMake.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [02-compilation-and-toolchain.md](02-compilation-and-toolchain.md), [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md), [13-preprocessor.md](13-preprocessor.md).

Під прикладами команд стоїть блок з їхнім виводом; `$` позначає команду, якщо їх кілька, `↩ код виходу` — ненульовий код завершення. Рядки рецептів у Makefile починаються з **символу табуляції**.

---

## 1. Ідея `make`

`Makefile` складається з **правил**:

```makefile
ціль: залежності
	команда
	команда
```

- **ціль** (target) — зазвичай файл, який треба створити;
- **залежності** (prerequisites) — файли, з яких він робиться;
- **рецепт** (recipe) — команди shell; кожен рядок рецепту починається з **табуляції** (не пробілів!).

`make ціль` перевіряє: якщо цілі немає або будь-яка залежність **новіша** (за часом зміни файлу), виконати рецепт. Перед цим так само рекурсивно оновлює залежності. Без аргументу `make` будує **першу** ціль у файлі.

Мінімальний приклад для двох файлів:

Файл `greet.h`:

```c
#ifndef GREET_H
#define GREET_H
void greet(const char *name);
#endif
```

Файл `greet.c`:

```c
#include "greet.h"
#include <stdio.h>

void greet(const char *name) {
    printf("Hello, %s!\n", name);
}
```

Файл `main.c`:

```c
#include "greet.h"

int main(void) {
    greet("make");
    return 0;
}
```

Файл `Makefile`:

```makefile
app: main.o greet.o
	cc main.o greet.o -o app

main.o: main.c greet.h
	cc -c main.c

greet.o: greet.c greet.h
	cc -c greet.c
```

```sh
make
./app
make
sleep 1 && touch greet.c
make
sleep 1 && touch greet.h
make
```

```text
$ make
cc -c main.c
cc -c greet.c
cc main.o greet.o -o app
$ ./app
Hello, make!
$ make
make: `app' is up to date.
$ sleep 1 && touch greet.c
$ make
cc -c greet.c
cc main.o greet.o -o app
$ sleep 1 && touch greet.h
$ make
cc -c main.c
cc -c greet.c
cc main.o greet.o -o app
```

- Перший `make` зібрав усе. Він прочитав, що `app` потребує `main.o` і `greet.o`, а ті — відповідних `.c`.
- Другий нічого не робив: усі цілі новіші за залежності.
- Після зміни `greet.c` (`touch` оновлює час; `sleep 1` потрібен, бо `make` порівнює час з точністю до секунди) перекомпільовано лише `greet.o` і перекомпоновано `app`.
- Після зміни `greet.h` — обидва `.o`, бо обидва від нього залежать.

`make` друкує кожну команду перед виконанням; `@` на початку рядка рецепту це вимикає. Без табуляції `make` видає знамениту помилку:

Файл `Makefile`:

```makefile
app:
	echo ok
```

```sh
make
printf 'app:\n  echo spaces\n' > Makefile
make
```

```text
$ make
echo ok
ok
$ printf 'app:\n  echo spaces\n' > Makefile
$ make
Makefile:2: *** missing separator.  Stop.
↩ код виходу: 2
```

Друга команда переписала `Makefile` з двома пробілами замість табуляції — і `make` відмовився: `missing separator`.

## 2. Змінні

```makefile
CC = cc
CFLAGS = -std=c17 -Wall -Wextra -g
OBJS = main.o greet.o

app: $(OBJS)
	$(CC) $(OBJS) -o app
```

- `ІМ'Я = значення` — рекурсивна змінна: розкривається в момент використання.
- `ІМ'Я := значення` — проста: розкривається в момент присвоєння.
- `ІМ'Я ?= значення` — лише якщо ще не задана (наприклад, з оточення).
- `ІМ'Я += більше` — дописати.
- Використання: `$(ІМ'Я)` або `${ІМ'Я}`.
- Змінні можна перевизначити з командного рядка: `make CFLAGS=-O2`.

Загальноприйняті імена, які розуміють вбудовані правила make і користувачі: `CC` (компілятор C), `CFLAGS` (прапорці компіляції), `CPPFLAGS` (прапорці препроцесора: `-I`, `-D`), `LDFLAGS` (прапорці компонувальника: `-L`), `LDLIBS` (бібліотеки: `-lm`).

## 3. Автоматичні змінні і шаблонні правила

| Змінна | Значення |
|---|---|
| `$@` | ціль правила |
| `$<` | перша залежність |
| `$^` | усі залежності (без повторів) |
| `$?` | залежності, новіші за ціль |
| `$*` | основа імені в шаблонному правилі (`main` для `main.o`) |

**Шаблонне правило** описує, як робити будь-який `X.o` з `X.c`:

```makefile
%.o: %.c
	$(CC) $(CPPFLAGS) $(CFLAGS) -c $< -o $@
```

Усі `.c` одним правилом — і не треба писати правило на кожен файл. (`make` має і вбудоване таке правило, але явне зрозуміліше і дає контроль над прапорцями.)

## 4. Фальшиві цілі: `all`, `clean`, `run`

Ціль, яка не є файлом, позначають `.PHONY` — інакше, якщо в каталозі з'явиться файл `clean`, `make clean` вирішить, що він актуальний, і нічого не зробить:

Файл `Makefile`:

```makefile
clean:
	@echo cleaning
```

```sh
make clean
touch clean
make clean
printf '.PHONY: clean\nclean:\n\t@echo cleaning\n' > Makefile
make clean
```

```text
$ make clean
cleaning
$ touch clean
$ make clean
make: `clean' is up to date.
$ printf '.PHONY: clean\nclean:\n\t@echo cleaning\n' > Makefile
$ make clean
cleaning
```

Перший виклик спрацював, бо файлу `clean` ще не було. Після `touch clean` ціль-файл існує і не має залежностей — `make` вважає її актуальною і нічого не робить. Коли `Makefile` переписано з `.PHONY: clean`, рецепт знову виконується завжди.

## 5. Повний Makefile для проєкту з каталогами

Проєкт з [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md): заголовки в `include/`, код у `src/`, усе зібране — у `build/`.

Файл `include/vec.h`:

```c
#ifndef VEC_H
#define VEC_H
#include <stddef.h>
typedef struct Vec Vec;
Vec *vec_new(void);
void vec_free(Vec *v);
int vec_push(Vec *v, double x);
size_t vec_len(const Vec *v);
double vec_get(const Vec *v, size_t i);
#endif
```

Файл `src/vec.c`:

```c
#include "vec.h"
#include <stdlib.h>

struct Vec {
    double *data;
    size_t len, cap;
};

Vec *vec_new(void) { return calloc(1, sizeof(Vec)); }

void vec_free(Vec *v) {
    if (v) free(v->data);
    free(v);
}

int vec_push(Vec *v, double x) {
    if (v->len == v->cap) {
        size_t cap = v->cap ? v->cap * 2 : 8;
        double *d = realloc(v->data, cap * sizeof *d);
        if (!d) return -1;
        v->data = d;
        v->cap = cap;
    }
    v->data[v->len++] = x;
    return 0;
}

size_t vec_len(const Vec *v) { return v->len; }
double vec_get(const Vec *v, size_t i) { return v->data[i]; }
```

Файл `include/stats.h`:

```c
#ifndef STATS_H
#define STATS_H
#include "vec.h"
double stats_mean(const Vec *v);
double stats_stddev(const Vec *v);
#endif
```

Файл `src/stats.c`:

```c
#include "stats.h"
#include <math.h>

double stats_mean(const Vec *v) {
    double s = 0;
    for (size_t i = 0; i < vec_len(v); i++) s += vec_get(v, i);
    return vec_len(v) ? s / vec_len(v) : 0;
}

double stats_stddev(const Vec *v) {
    double m = stats_mean(v), s = 0;
    for (size_t i = 0; i < vec_len(v); i++) {
        double d = vec_get(v, i) - m;
        s += d * d;
    }
    return vec_len(v) ? sqrt(s / vec_len(v)) : 0;
}
```

Файл `src/main.c`:

```c
#include <stdio.h>
#include "stats.h"

int main(void) {
    Vec *v = vec_new();
    double x;
    while (scanf("%lf", &x) == 1) vec_push(v, x);
    printf("mean=%.2f sd=%.2f\n", stats_mean(v), stats_stddev(v));
    vec_free(v);
    return 0;
}
```

Файл `Makefile`:

```makefile
CC := cc
CPPFLAGS := -Iinclude -MMD -MP
CFLAGS := -std=c17 -Wall -Wextra -O2
LDLIBS := -lm

SRC := $(wildcard src/*.c)
OBJ := $(patsubst src/%.c,build/%.o,$(SRC))
DEP := $(OBJ:.o=.d)
BIN := build/stats

.PHONY: all clean run

all: $(BIN)

$(BIN): $(OBJ)
	$(CC) $(LDFLAGS) $^ $(LDLIBS) -o $@

build/%.o: src/%.c | build
	$(CC) $(CPPFLAGS) $(CFLAGS) -c $< -o $@

build:
	mkdir -p $@

run: $(BIN)
	@echo "2 4 4 4 5 5 7 9" | ./$(BIN)

clean:
	rm -rf build

-include $(DEP)
```

Розбір:

- `$(wildcard src/*.c)` — список усіх `.c`; `$(patsubst src/%.c,build/%.o,…)` — відповідні `.o` у `build/`. Новий файл у `src/` підхоплюється автоматично.
- `-MMD -MP` змушують компілятор поряд з кожним `.o` записати файл `.d` з правилом залежностей від заголовків; `-include $(DEP)` підключає їх (мінус — не скаржитись, якщо їх ще немає). Тепер зміна будь-якого заголовка перекомпілює саме ті файли, що його включають.
- `| build` — **order-only** залежність: каталог має існувати, але зміна його часу не спричиняє перекомпіляції.
- `$(LDLIBS)` стоїть **після** об'єктних файлів — порядок важливий для компонувальника (§8).

```sh
make
make run
grep -v SDKSettings build/main.d
make
sleep 1 && touch include/vec.h
make
make clean
```

```text
$ make
mkdir -p build
cc -Iinclude -MMD -MP -std=c17 -Wall -Wextra -O2 -c src/main.c -o build/main.o
cc -Iinclude -MMD -MP -std=c17 -Wall -Wextra -O2 -c src/stats.c -o build/stats.o
cc -Iinclude -MMD -MP -std=c17 -Wall -Wextra -O2 -c src/vec.c -o build/vec.o
cc  build/main.o build/stats.o build/vec.o -lm -o build/stats
$ make run
mean=5.00 sd=2.00
$ grep -v SDKSettings build/main.d
build/main.o: \
  src/main.c include/stats.h include/vec.h
include/stats.h:
include/vec.h:
$ make
make: Nothing to be done for `all'.
$ sleep 1 && touch include/vec.h
$ make
cc -Iinclude -MMD -MP -std=c17 -Wall -Wextra -O2 -c src/main.c -o build/main.o
cc -Iinclude -MMD -MP -std=c17 -Wall -Wextra -O2 -c src/stats.c -o build/stats.o
cc -Iinclude -MMD -MP -std=c17 -Wall -Wextra -O2 -c src/vec.c -o build/vec.o
cc  build/main.o build/stats.o build/vec.o -lm -o build/stats
$ make clean
rm -rf build
```

Після зміни `vec.h` перекомпільовано всі три файли (вони включають його прямо чи через `stats.h`); якби змінився лише `stats.h` — тільки `stats.o` і `main.o`.

### 5.1. Корисні опції `make`

| Команда | Що робить |
|---|---|
| `make -n` | показати команди, не виконуючи (dry run) |
| `make -j8` | збирати до 8 цілей паралельно |
| `make -B` | перебудувати все безумовно |
| `make -C dir` | виконати `make` у каталозі `dir` |
| `make VAR=value` | перевизначити змінну |
| `make -f other.mk` | інший файл правил |
| `make -p` | надрукувати всі правила і змінні, включно з вбудованими |

Паралельна збірка коректна лише тоді, коли залежності описано повно: інакше `make` може почати компонування до того, як готовий потрібний `.o`.

## 6. Статичні бібліотеки

**Статична бібліотека** (`libNAME.a`) — архів об'єктних файлів. При компонуванні компонувальник **копіює** з неї в програму лише ті `.o`, символи яких потрібні. Програма потім не залежить від бібліотеки.

Файл `include/shapes.h`:

```c
#ifndef SHAPES_H
#define SHAPES_H
double circle_area(double r);
double square_area(double a);
#endif
```

Файл `src/circle.c`:

```c
#include "shapes.h"
double circle_area(double r) { return 3.14159265 * r * r; }
```

Файл `src/square.c`:

```c
#include "shapes.h"
double square_area(double a) { return a * a; }
```

Файл `app.c`:

```c
#include <stdio.h>
#include "shapes.h"

int main(void) {
    printf("%.2f\n", circle_area(1.0));
    return 0;
}
```

```sh
clang -Iinclude -c src/circle.c -o circle.o
clang -Iinclude -c src/square.c -o square.o
ar rcs libshapes.a circle.o square.o
ar t libshapes.a
clang -Iinclude app.c -L. -lshapes -o app_static
./app_static
nm app_static | grep -E '_(circle|square)_area'
```

```text
$ clang -Iinclude -c src/circle.c -o circle.o
$ clang -Iinclude -c src/square.c -o square.o
$ ar rcs libshapes.a circle.o square.o
$ ar t libshapes.a
__.SYMDEF SORTED
circle.o
square.o
$ clang -Iinclude app.c -L. -lshapes -o app_static
$ ./app_static
3.14
$ nm app_static | grep -E '_(circle|square)_area'
00000001000004a4 T _circle_area
```

- `ar rcs` — створити архів (`r` — додати/замінити файли, `c` — створити без попередження, `s` — записати індекс символів, як `ranlib`).
- `-L.` — шукати бібліотеки в поточному каталозі; `-lshapes` — компонувати з `libshapes.a` (префікс `lib` і розширення додаються автоматично).
- У програмі є `circle_area`, але **немає** `square_area`: `square.o` не знадобився і не був скопійований. Тому в статичних бібліотеках кладуть одну функцію (або групу пов'язаних) на файл.

## 7. Динамічні бібліотеки

**Динамічна (спільна) бібліотека** (`libNAME.so` на Linux, `libNAME.dylib` на macOS) — окремий файл, який **динамічний завантажувач** підключає під час запуску програми. Переваги: одна копія коду в пам'яті для всіх програм, оновлення бібліотеки без перекомпіляції програм. Недоліки: програма залежить від наявності сумісної бібліотеки на машині.

```sh
clang -Iinclude -fPIC -c src/circle.c -o circle_pic.o
clang -Iinclude -fPIC -c src/square.c -o square_pic.o
clang -shared circle_pic.o square_pic.o -o libshapes.dylib
clang -Iinclude app.c -L. -lshapes -o app_dynamic
otool -L app_dynamic | sed -n '2p' | sed -E 's/\(.*//'
./app_dynamic
```

```text
$ clang -Iinclude -fPIC -c src/circle.c -o circle_pic.o
$ clang -Iinclude -fPIC -c src/square.c -o square_pic.o
$ clang -shared circle_pic.o square_pic.o -o libshapes.dylib
$ clang -Iinclude app.c -L. -lshapes -o app_dynamic
$ otool -L app_dynamic | sed -n '2p' | sed -E 's/\(.*//'
	libshapes.dylib
$ ./app_dynamic
3.14
```

- `-fPIC` — позиційно-незалежний код (position-independent code): бібліотека може бути завантажена за будь-якою адресою.
- `-shared` — створити спільну бібліотеку (на macOS ще є `-dynamiclib`).
- Якщо в каталозі є і `.a`, і `.dylib`/`.so`, компонувальник за замовчуванням обирає **динамічну**.
- `otool -L` (macOS) / `ldd` (Linux) показують, від яких динамічних бібліотек залежить програма.

**Де завантажувач шукає бібліотеку під час запуску?** Не там, де її знайшов компонувальник (`-L` діє лише при компонуванні). На Linux — у системних каталогах (`/usr/lib`, `/usr/local/lib` після `ldconfig`), у `LD_LIBRARY_PATH` і в **rpath**, записаному в програму. На macOS бібліотека має «install name», записаний у програму (тут — просто `libshapes.dylib`, тобто відносно поточного каталогу). Перенесімо програму в інший каталог:

```sh
mkdir -p elsewhere && cp app_dynamic elsewhere/
cd elsewhere && ./app_dynamic 2>&1 | head -1 | sed -E 's/\[[0-9]+\]//'
```

```text
$ mkdir -p elsewhere && cp app_dynamic elsewhere/
$ cd elsewhere && ./app_dynamic 2>&1 | head -1 | sed -E 's/\[[0-9]+\]//'
dyld: Library not loaded: libshapes.dylib
```

Завантажувач не знайшов бібліотеку, і програма навіть не стартувала. Рішення — `rpath`: шлях пошуку, вбудований у програму (`@executable_path` на macOS, `$ORIGIN` на Linux — каталог самої програми):

```sh
mkdir -p dist/lib dist/bin
clang -shared circle_pic.o square_pic.o -install_name @rpath/libshapes.dylib -o dist/lib/libshapes.dylib
clang -Iinclude app.c -Ldist/lib -lshapes -Wl,-rpath,@executable_path/../lib -o dist/bin/app
otool -L dist/bin/app | sed -n '2p' | sed -E 's/\(.*//'
cd dist/bin && ./app
```

```text
$ mkdir -p dist/lib dist/bin
$ clang -shared circle_pic.o square_pic.o -install_name @rpath/libshapes.dylib -o dist/lib/libshapes.dylib
$ clang -Iinclude app.c -Ldist/lib -lshapes -Wl,-rpath,@executable_path/../lib -o dist/bin/app
$ otool -L dist/bin/app | sed -n '2p' | sed -E 's/\(.*//'
	@rpath/libshapes.dylib
$ cd dist/bin && ./app
3.14
```

Linux-аналог: `gcc app.c -Llib -lshapes -Wl,-rpath,'$ORIGIN/../lib'`. `-Wl,опція` передає опцію компонувальнику.

| | Статична `.a` | Динамічна `.so`/`.dylib` |
|---|---|---|
| що це | архів `.o` | окремий завантажуваний модуль |
| коли підключається | при компонуванні (копіюється) | при запуску (завантажувач) |
| розмір програми | більший | менший |
| оновлення бібліотеки | треба перекомпонувати програму | достатньо замінити файл (якщо сумісний ABI) |
| залежність при запуску | немає | файл має бути знайдений |
| створення | `ar rcs libx.a *.o` | `cc -shared -fPIC … -o libx.so` |

Програма може завантажити бібліотеку і сама, під час роботи: `dlopen`, `dlsym`, `dlclose` з `<dlfcn.h>` (POSIX) — так роблять системи плагінів.

## 8. Порядок компонування

Компонувальник Unix (GNU ld, особливо зі статичними бібліотеками) обробляє файли **зліва направо**: з бібліотеки він бере лише ті об'єктні файли, що задовольняють уже відомі невизначені символи. Тому бібліотека має стояти **після** файлів, які її використовують:

```text
gcc main.o -lshapes -lm     правильно
gcc -lshapes main.o -lm     на Linux: undefined reference to 'circle_area'
```

Якщо бібліотека A використовує бібліотеку B, то порядок `-lA -lB`. Компонувальник macOS (`ld64`) менш вибагливий до порядку, але покладатися на це не варто — переносний код ставить бібліотеки в кінці.

```sh
clang -Iinclude -L. -lshapes app.c -o app_order && ./app_order
```

```text
3.14
```

На macOS спрацювало навіть з `-lshapes` перед `app.c`; на Linux з GNU ld і статичною бібліотекою була б помилка `undefined reference`.

## 9. `pkg-config` і зовнішні бібліотеки

Щоб скомпілювати з бібліотекою, потрібні її шлях заголовків (`-I`), шлях бібліотеки (`-L`) і ім'я (`-l`). Для встановлених бібліотек ці прапорці дає **`pkg-config`**:

```sh
pkg-config --cflags libpng
pkg-config --libs libpng
cc app.c $(pkg-config --cflags --libs libpng) -o app
```

У Makefile:

```makefile
CFLAGS += $(shell pkg-config --cflags sqlite3)
LDLIBS += $(shell pkg-config --libs sqlite3)
```

## 10. CMake — коротко

Для великих і кросплатформних проєктів `Makefile` пишуть не вручну, а генерують. Найпоширеніший генератор — **CMake**: він описує проєкт декларативно і створює Makefile, файли Ninja або проєкти Visual Studio/Xcode.

```text
cmake_minimum_required(VERSION 3.20)
project(stats C)

set(CMAKE_C_STANDARD 17)
add_compile_options(-Wall -Wextra)

add_library(vec STATIC src/vec.c)
target_include_directories(vec PUBLIC include)

add_executable(stats src/main.c src/stats.c)
target_link_libraries(stats PRIVATE vec m)
```

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
```

CMake сам відстежує залежності від заголовків, знає, як створювати `.a`/`.so` на кожній платформі, і генерує `compile_commands.json` для редакторів (`-DCMAKE_EXPORT_COMPILE_COMMANDS=ON`).

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Граф залежностей** | Makefile описує орієнтований граф «файл ← з чого зроблено»; `make` обходить його від цілі, перебудовуючи вершини, старіші за дітей |
| **Порівняння часу** | рішення «перебудувати» — лише порівняння часу зміни файлів; ніякого аналізу вмісту |
| **Бібліотека = склад деталей** | `.a` — ящик з деталями-`.o`, компонувальник бере лише потрібні; `.so` — деталь, яку прикручують уже під час запуску |
| **Два моменти пошуку** | `-L`/`-l` — де шукати під час компонування; rpath/`LD_LIBRARY_PATH`/install name — де шукати під час запуску |

**Ключовий приклад:** чому без `-MMD` зміна заголовка не перекомпілює програму.

Файл `config.h`:

```c
#define GREETING "hi"
```

Файл `main.c`:

```c
#include <stdio.h>
#include "config.h"
int main(void) { puts(GREETING); return 0; }
```

Файл `Makefile`:

```makefile
app: main.o
	cc main.o -o app

main.o: main.c
	cc -c main.c
```

```sh
make -s && ./app
sleep 1 && printf '#define GREETING "hello"\n' > config.h
make -s && ./app
printf 'app: main.o\n\tcc main.o -o app\nmain.o: main.c\n\tcc -MMD -MP -c main.c\n-include main.d\n' > Makefile
make -s -B && sleep 1 && printf '#define GREETING "bonjour"\n' > config.h
make -s && ./app
```

```text
$ make -s && ./app
hi
$ sleep 1 && printf '#define GREETING "hello"\n' > config.h
$ make -s && ./app
hi
$ printf 'app: main.o\n\tcc main.o -o app\nmain.o: main.c\n\tcc -MMD -MP -c main.c\n-include main.d\n' > Makefile
$ make -s -B && sleep 1 && printf '#define GREETING "bonjour"\n' > config.h
$ make -s && ./app
bonjour
```

1. **Граф.** У першому Makefile немає ребра `main.o ← config.h`, тож для `make` заголовок не існує.
2. **Час.** `config.h` став новішим, але `main.o` порівнюється лише з `main.c` — «актуальний». Програма друкує старе `hi`, хоча в коді вже `hello`. Такі «привиди старого коду» — класичний баг ручних Makefile.
3. **Склад.** Об'єктний файл містить уже скомпільовану стару константу; перекомпонування нічого не змінить, треба перекомпілювати.
4. **Автоматичні залежності.** З `-MMD -MP` компілятор записав `main.d` з ребром `main.o: main.c config.h`, `-include` додав його в граф — і після зміни на `bonjour` програму перекомпільовано.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Пробіли замість табуляції в рецепті | `missing separator` | табуляція; налаштувати редактор |
| Не вказані залежності від заголовків | старий код після зміни `.h` | `-MMD -MP` і `-include` |
| `clean` без `.PHONY` | не виконується, якщо є файл `clean` | `.PHONY: clean` |
| `-lm` перед об'єктними файлами | `undefined reference` на Linux | бібліотеки в кінці |
| Динамічна бібліотека без `-fPIC` | помилка компонування на Linux x86-64 | `-fPIC` для коду бібліотеки |
| Програма не знаходить `.so`/`.dylib` при запуску | «library not loaded» | rpath, системний каталог або змінна оточення |
| Неповні залежності з `make -j` | випадкові збої паралельної збірки | описати всі залежності |
| Збирати артефакти в каталог з кодом | безлад, випадкові коміти `.o` | окремий `build/`, `.gitignore` |
| Різні прапорці для різних файлів випадково | важкі баги (різні `-D`) | спільні змінні `CPPFLAGS`/`CFLAGS` |

## Шпаргалка

```makefile
CC := cc
CPPFLAGS := -Iinclude -MMD -MP
CFLAGS := -std=c17 -Wall -Wextra -g
LDFLAGS :=
LDLIBS := -lm
SRC := $(wildcard src/*.c)
OBJ := $(SRC:src/%.c=build/%.o)

.PHONY: all clean
all: build/app
build/app: $(OBJ)
	$(CC) $(LDFLAGS) $^ $(LDLIBS) -o $@
build/%.o: src/%.c | build
	$(CC) $(CPPFLAGS) $(CFLAGS) -c $< -o $@
build:
	mkdir -p $@
clean:
	rm -rf build
-include $(OBJ:.o=.d)
```

```sh
ar rcs libx.a a.o b.o
cc main.c -L. -lx -o app
cc -fPIC -c a.c && cc -shared a.o -o libx.so
cc main.c -L. -lx -Wl,-rpath,'$ORIGIN' -o app
ldd app
otool -L app
```

- `$@` ціль, `$<` перша залежність, `$^` усі залежності.
- `make -n` — показати, `-j` — паралельно, `-B` — усе заново.
- Статична — копіюється при компонуванні; динамічна — шукається при запуску.
- Бібліотеки — в кінці команди компонування.

---

## Задачі для закріплення

### Рівень 1. Правила і перебудова

**1.** Що виведе `make` двічі поспіль?

Файл `Makefile`:

```makefile
out.txt: in.txt
	tr a-z A-Z < in.txt > out.txt
```

```sh
echo hello > in.txt
make
make
cat out.txt
```

**2.** Що виведе послідовність команд?

Файл `Makefile`:

```makefile
out.txt: in.txt
	@echo rebuilding
	@cp in.txt out.txt
```

```sh
echo a > in.txt
make
sleep 1
touch in.txt
make
make
```

**3.** Яка ціль будується командою `make` без аргументів?

Файл `Makefile`:

```makefile
hello:
	@echo hello

world:
	@echo world
```

```sh
make
make world
make hello world
```

**4.** Що виведе `make`?

Файл `Makefile`:

```makefile
final: middle
	@echo final
middle: start
	@echo middle
start:
	@echo start
```

```sh
make
```

**5.** Що станеться, якщо залежності немає і правила для неї теж?

Файл `Makefile`:

```makefile
app: main.c helper.c
	@echo building
```

```sh
touch main.c
make
```

**6.** Що виведе `make -n` (без виконання)?

Файл `Makefile`:

```makefile
app: main.o
	cc main.o -o app
main.o: main.c
	cc -c main.c
```

```sh
printf 'int main(void){return 0;}\n' > main.c
make -n
ls
```

**7.** Що станеться при запуску `make` з таким `Makefile` (рядок рецепту з двома пробілами)?

```sh
printf 'all:\n  @echo hi\n' > Makefile
make
```

**8.** Що виведе `make`, якщо рецепт друкує команду без `@`?

Файл `Makefile`:

```makefile
show:
	echo visible
	@echo quiet
```

```sh
make
make -s
```

### Рівень 2. Змінні і автоматичні змінні

**9.** Що виведе `make`?

Файл `Makefile`:

```makefile
NAME = world
GREETING = hello $(NAME)
NAME = make

show:
	@echo $(GREETING)
```

```sh
make
```

**10.** Що виведе `make`?

Файл `Makefile`:

```makefile
NAME := world
GREETING := hello $(NAME)
NAME := make

show:
	@echo $(GREETING)
```

```sh
make
```

**11.** Що виведе послідовність команд?

Файл `Makefile`:

```makefile
MODE ?= debug
FLAGS = -g
FLAGS += -Wall

show:
	@echo $(MODE) $(FLAGS)
```

```sh
make
make MODE=release
MODE=fromenv make
```

**12.** Що виведе `make`?

Файл `Makefile`:

```makefile
app: main.o util.o lib.o
	@echo "target=$@ first=$< all=$^"

%.o:
	@true
```

```sh
make
```

**13.** Що виведе `make` після зміни лише одного файлу?

Файл `Makefile`:

```makefile
bundle.txt: a.txt b.txt c.txt
	@echo "newer: $?"
	@cat $^ > $@
```

```sh
echo 1 > a.txt; echo 2 > b.txt; echo 3 > c.txt
make
sleep 1
echo 22 > b.txt
make
cat bundle.txt
```

**14.** Що виведе `make`?

Файл `Makefile`:

```makefile
SRC := main.c util.c parse.c
OBJ := $(SRC:.c=.o)
OUT := $(patsubst %.c,build/%.o,$(SRC))
HDR := $(addsuffix .h,util parse)

show:
	@echo $(OBJ)
	@echo $(OUT)
	@echo $(HDR)
```

```sh
make
```

**15.** Що виведе `make`?

Файл `Makefile`:

```makefile
FILES := $(wildcard *.c)
COUNT := $(words $(FILES))

show:
	@echo $(sort $(FILES)) $(COUNT)
```

```sh
touch zeta.c alpha.c mid.c notes.txt
make
```

### Рівень 3. Шаблонні правила і `.PHONY`

**16.** Що виведе послідовність команд?

Файл `Makefile`:

```makefile
OBJ := a.o b.o

app: $(OBJ)
	@echo link $^

%.o: %.c
	@echo compile $< into $@
	@touch $@
```

```sh
touch a.c b.c
make
sleep 1 && touch b.c
make
```

**17.** Що виведе послідовність команд?

Файл `Makefile`:

```makefile
clean:
	@echo cleaning
```

```sh
make clean
touch clean
make clean
```

**18.** Що виведе `make` після додавання `.PHONY`?

Файл `Makefile`:

```makefile
.PHONY: clean
clean:
	@echo cleaning
```

```sh
touch clean
make clean
```

**19.** Що виведе `make -s`, якщо рецепт падає?

Файл `Makefile`:

```makefile
all:
	@echo step1
	@false
	@echo step3
```

```sh
make -s
```

**20.** Що виведе `make`?

Файл `Makefile`:

```makefile
all:
	-@false
	@echo after
```

```sh
make
```

**21.** Що виведе `make`, і чому другий `ls` показує інший каталог?

Файл `Makefile`:

```makefile
all:
	@mkdir -p sub && cd sub && touch here.txt && ls
	@ls
```

```sh
make
```

**22.** Що виведе `make`? (Зверніть увагу на `$$` у рецепті.)

Файл `Makefile`:

```makefile
NAME := make

show:
	@echo "make var: $(NAME), shell var: $$HOME_SET"
	@HOME_SET=yes; echo "inline: $$HOME_SET"
```

```sh
make
```

### Рівень 4. Залежності від заголовків

**23.** Що виведе команда?

Файл `main.c`:

```c
#include <stdio.h>
#include "a.h"
#include "b.h"
int main(void) { return 0; }
```

Файл `a.h`:

```c
#include "b.h"
```

Файл `b.h`:

```c
#define B 1
```

```sh
clang -MMD -MP -c main.c
grep -v SDKSettings main.d
```

**24.** Що станеться після видалення заголовка, якщо `.d` згенеровано без `-MP`?

Файл `main.c`:

```c
int main(void) { return 0; }
```

```sh
printf '#define X 1\n' > old.h
printf 'main.o: main.c old.h\n' > main.d
printf 'main.o: main.c\n\tcc -c main.c\n-include main.d\n' > Makefile
make -s && rm old.h
make
```

**25.** Які файли перекомпілює `make` у проєкті з §5 після `touch include/stats.h`?

Файл `include/vec.h`:

```c
typedef struct Vec Vec;
```

Файл `include/stats.h`:

```c
#include "vec.h"
double stats_mean(const Vec *v);
```

Файл `src/vec.c`:

```c
#include "vec.h"
int vec_dummy;
```

Файл `src/stats.c`:

```c
#include "stats.h"
double stats_mean(const Vec *v) { (void)v; return 0; }
```

Файл `src/main.c`:

```c
#include "stats.h"
int main(void) { return (int)stats_mean(0); }
```

Файл `Makefile`:

```makefile
CPPFLAGS := -Iinclude -MMD -MP
OBJ := build/vec.o build/stats.o build/main.o

build/app: $(OBJ)
	@cc $^ -o $@

build/%.o: src/%.c | build
	@echo compile $<
	@cc $(CPPFLAGS) -c $< -o $@

build:
	@mkdir -p $@

-include $(OBJ:.o=.d)
```

```sh
make -s
sleep 1
touch include/stats.h
make -s
```

**26.** Чому `make` за замовчуванням не знає про залежність `main.o` від `config.h`, навіть якщо `main.c` його включає?

### Рівень 5. Статичні бібліотеки

**27.** Що виведе послідовність команд?

Файл `add.c`:

```c
int add(int a, int b) { return a + b; }
```

Файл `mul.c`:

```c
int mul(int a, int b) { return a * b; }
```

Файл `main.c`:

```c
#include <stdio.h>
int add(int, int);
int mul(int, int);
int main(void) { printf("%d\n", add(2, mul(3, 4))); return 0; }
```

```sh
clang -c add.c mul.c
ar rcs libarith.a add.o mul.o
ar t libarith.a
clang main.c -L. -larith -o app
./app
```

**28.** Які функції з бібліотеки потраплять у програму?

Файл `f1.c`:

```c
int used(void) { return 1; }
```

Файл `f2.c`:

```c
int unused(void) { return 2; }
```

Файл `main.c`:

```c
int used(void);
int main(void) { return used(); }
```

```sh
clang -c f1.c f2.c
ar rcs libpick.a f1.o f2.o
clang main.c -L. -lpick -o app
nm app | grep -E '_(used|unused)$'
```

**29.** Що станеться, якщо функції `used` і `unused` лежать в одному об'єктному файлі?

Файл `both.c`:

```c
int used(void) { return 1; }
int unused(void) { return 2; }
```

Файл `main.c`:

```c
int used(void);
int main(void) { return used(); }
```

```sh
clang -c both.c
ar rcs libboth.a both.o
clang main.c -L. -lboth -o app
nm app | grep -E '_(used|unused)$'
```

**30.** Що станеться, якщо бібліотеку не знайдено?

Файл `main.c`:

```c
int main(void) { return 0; }
```

```sh
clang main.c -L. -lmissing -o app
```

**31.** Що станеться, якщо забути `-L.`?

Файл `x.c`:

```c
int x(void) { return 7; }
```

Файл `main.c`:

```c
int x(void);
int main(void) { return x(); }
```

```sh
clang -c x.c && ar rcs libx.a x.o
clang main.c -lx -o app
```

**32.** Як передати бібліотеку компонувальнику, не користуючись `-L`/`-l`?

Файл `x.c`:

```c
int x(void) { return 7; }
```

Файл `main.c`:

```c
int x(void);
int main(void) { return x(); }
```

```sh
clang -c x.c && ar rcs libx.a x.o
clang main.c ./libx.a -o app
./app; echo "exit=$?"
```

**33.** Що виведе послідовність команд (заміна одного файлу в архіві)?

```sh
printf 'int f(void){return 1;}\n' > f.c
printf 'int g(void){return 2;}\n' > g.c
clang -c f.c g.c && ar rcs libfg.a f.o g.o
printf 'int f(void){return 10;}\n' > f.c
clang -c f.c && ar rcs libfg.a f.o
ar t libfg.a
printf 'int f(void);int g(void);int main(void){return f()+g();}\n' > main.c
clang main.c -L. -lfg -o app && ./app; echo "exit=$?"
```

### Рівень 6. Динамічні бібліотеки

**34.** Що виведе послідовність команд?

Файл `hello.c`:

```c
#include <stdio.h>
void hello(void) { puts("from dylib"); }
```

Файл `main.c`:

```c
void hello(void);
int main(void) { hello(); return 0; }
```

```sh
clang -fPIC -shared hello.c -o libhello.dylib
clang main.c -L. -lhello -o app
./app
nm app | grep hello
```

**35.** Що станеться при запуску, якщо видалити динамічну бібліотеку після компонування?

Файл `hello.c`:

```c
void hello(void) {}
```

Файл `main.c`:

```c
void hello(void);
int main(void) { hello(); return 0; }
```

```sh
clang -fPIC -shared hello.c -o libhello.dylib
clang main.c -L. -lhello -o app
rm libhello.dylib
./app 2>&1 | head -1 | sed -E 's/\[[0-9]+\]//'
```

**36.** Що станеться при запуску, якщо замінити динамічну бібліотеку новою версією без перекомпонування програми?

Файл `main.c`:

```c
#include <stdio.h>
int version(void);
int main(void) { printf("v%d\n", version()); return 0; }
```

```sh
printf 'int version(void){return 1;}\n' > v.c
clang -fPIC -shared v.c -o libver.dylib
clang main.c -L. -lver -o app
./app
printf 'int version(void){return 2;}\n' > v.c
clang -fPIC -shared v.c -o libver.dylib
./app
```

**37.** А якщо так само замінити статичну бібліотеку?

Файл `main.c`:

```c
#include <stdio.h>
int version(void);
int main(void) { printf("v%d\n", version()); return 0; }
```

```sh
printf 'int version(void){return 1;}\n' > v.c
clang -c v.c && ar rcs libver.a v.o
clang main.c -L. -lver -o app
./app
printf 'int version(void){return 2;}\n' > v.c
clang -c v.c && ar rcs libver.a v.o
./app
```

**38.** Яку бібліотеку обере компонувальник, якщо в каталозі є і `libx.a`, і `libx.dylib`?

Файл `main.c`:

```c
int x(void);
int main(void) { return x(); }
```

```sh
printf 'int x(void){return 1;}\n' > s.c && clang -c s.c && ar rcs libx.a s.o
printf 'int x(void){return 2;}\n' > d.c && clang -fPIC -shared d.c -o libx.dylib
clang main.c -L. -lx -o app
./app; echo "exit=$?"
```

**39.** Навіщо потрібен прапорець `-fPIC` при створенні динамічної бібліотеки?

**40.** Чим `-L` відрізняється від rpath?

**41.** Що виведе програма, яка завантажує бібліотеку сама через `dlopen`?

Файл `plugin.c`:

```c
int plugin_answer(void) { return 42; }
```

Файл `main.c`:

```c
#include <stdio.h>
#include <dlfcn.h>

int main(void) {
    void *h = dlopen("./libplugin.dylib", RTLD_NOW);
    if (!h) return 1;
    int (*fn)(void) = (int (*)(void))dlsym(h, "plugin_answer");
    printf("%d %d\n", fn ? fn() : -1, dlsym(h, "missing") == NULL);
    dlclose(h);
    return 0;
}
```

```sh
clang -fPIC -shared plugin.c -o libplugin.dylib
clang main.c -o app
./app
```

### Рівень 7. Порядок, `pkg-config`, CMake

**42.** Чому на Linux команда `gcc -lm main.c` може не скомпонуватись, а `gcc main.c -lm` — так?

**43.** Бібліотека `libparse` використовує функції з `libutil`. У якому порядку їх передати компонувальнику GNU?

**44.** Що виведе команда (порядок не має значення для компонувальника macOS)?

Файл `lib.c`:

```c
int lib_fn(void) { return 5; }
```

Файл `main.c`:

```c
int lib_fn(void);
int main(void) { return lib_fn(); }
```

```sh
clang -c lib.c && ar rcs liblib.a lib.o
clang -L. -llib main.c -o app && ./app; echo "exit=$?"
```

**45.** Що робить `pkg-config --cflags --libs NAME` і як використати його в Makefile?

**46.** Навіщо потрібен CMake, якщо є Make?

### Рівень 8. Розуміння

**47.** Як `make` вирішує, чи перебудовувати ціль?

**48.** Що виведе `make -j4` для незалежних цілей (порядок рядків може відрізнятися)?

Файл `Makefile`:

```makefile
all: a b c
a b c:
	@sleep 1; echo done $@
```

```sh
time_start=$(date +%s); make -s -j4 > out.txt; echo $(( $(date +%s) - time_start )) seconds; sort out.txt
```

**49.** Порівняйте статичне і динамічне компонування за трьома критеріями: розмір програми, оновлення бібліотеки, залежність під час запуску.

### Рівень 9. Напишіть самі

**50.** Напишіть шаблонне правило, що компілює будь-який `src/X.c` у `build/X.o` з прапорцями `$(CFLAGS)` і створює каталог `build` як order-only залежність. Перевірте на двох файлах.

Файл `src/a.c`:

```c
int a(void) { return 1; }
```

Файл `src/b.c`:

```c
int b(void) { return 2; }
```

Файл `Makefile`:

```makefile
CFLAGS := -Wall

all: build/a.o build/b.o

build/%.o: src/%.c | build
	@echo "$< -> $@"
	@cc $(CFLAGS) -c $< -o $@

build:
	@mkdir -p $@
```

```sh
make
ls build
```

### Відповіді

1. Вивід команд:

   ```text
   $ echo hello > in.txt
   $ make
   tr a-z A-Z < in.txt > out.txt
   $ make
   make: `out.txt' is up to date.
   $ cat out.txt
   HELLO
   ```

2. Вивід команд:

   ```text
   $ echo a > in.txt
   $ make
   rebuilding
   $ sleep 1
   $ touch in.txt
   $ make
   rebuilding
   $ make
   make: `out.txt' is up to date.
   ```

3. Вивід команд:

   ```text
   $ make
   hello
   $ make world
   world
   $ make hello world
   hello
   world
   ```

4. Вивід команд:

   ```text
   start
   middle
   final
   ```
   Жодна з цілей не створює файлу, тому `make` щоразу вважає їх застарілими і виконує всі рецепти, починаючи з найглибшої залежності.
5. Вивід команд:

   ```text
   $ touch main.c
   $ make
   make: *** No rule to make target `helper.c', needed by `app'.  Stop.
   ↩ код виходу: 2
   ```

6. Вивід команд:

   ```text
   $ printf 'int main(void){return 0;}\n' > main.c
   $ make -n
   cc -c main.c
   cc main.o -o app
   $ ls
   Makefile
   main.c
   ```
   `-n` лише друкує команди, які були б виконані; жоден файл не створено.
7. Вивід команд:

   ```text
   $ printf 'all:\n  @echo hi\n' > Makefile
   $ make
   Makefile:2: *** missing separator.  Stop.
   ↩ код виходу: 2
   ```

8. Вивід команд:

   ```text
   $ make
   echo visible
   visible
   quiet
   $ make -s
   visible
   quiet
   ```
   Без `@` `make` спершу друкує саму команду, потім її вивід; `-s` (silent) вимикає друк команд для всіх рядків.
9. `hello make`. `=` — рекурсивна змінна: `GREETING` розкривається в момент використання, коли `NAME` уже `make`.
10. `hello world`. `:=` розкриває значення одразу при присвоєнні.
11. Вивід команд:

   ```text
   $ make
   debug -g -Wall
   $ make MODE=release
   release -g -Wall
   $ MODE=fromenv make
   fromenv -g -Wall
   ```

12. `target=app first=main.o all=main.o util.o lib.o`
13. Вивід команд:

   ```text
   $ echo 1 > a.txt; echo 2 > b.txt; echo 3 > c.txt
   $ make
   newer: a.txt b.txt c.txt
   $ sleep 1
   $ echo 22 > b.txt
   $ make
   newer: b.txt
   $ cat bundle.txt
   1
   22
   3
   ```

14. Вивід команд:

   ```text
   main.o util.o parse.o
   build/main.o build/util.o build/parse.o
   util.h parse.h
   ```

15. Вивід команд:

   ```text
   $ touch zeta.c alpha.c mid.c notes.txt
   $ make
   alpha.c mid.c zeta.c 3
   ```

16. Вивід команд:

   ```text
   $ touch a.c b.c
   $ make
   compile a.c into a.o
   compile b.c into b.o
   link a.o b.o
   $ sleep 1 && touch b.c
   $ make
   compile b.c into b.o
   link a.o b.o
   ```

17. Вивід команд:

   ```text
   $ make clean
   cleaning
   $ touch clean
   $ make clean
   make: `clean' is up to date.
   ```
   Без `.PHONY` ціль `clean` — це файл, який тепер існує і не має залежностей, тож `make` вважає його актуальним.
18. Вивід команд:

   ```text
   $ touch clean
   $ make clean
   cleaning
   ```

19. Вивід команд:

   ```text
   step1
   make: *** [all] Error 1
   ↩ код виходу: 2
   ```
   `make` зупиняється на першій команді з ненульовим кодом виходу; `-k` дозволив би продовжити інші незалежні цілі, а `-` перед командою — ігнорувати її помилку.
20. Вивід команд:

   ```text
   make: [all] Error 1 (ignored)
   after
   ```

21. Вивід команд:

   ```text
   here.txt
   Makefile
   sub
   ```
   Кожен рядок рецепту виконується в окремому процесі shell, тому `cd` в одному рядку не впливає на наступний. Команди, що мають виконуватися разом, з'єднують `&&` в одному рядку.
22. Вивід команд:

   ```text
   make var: make, shell var:
   inline: yes
   ```
   `$(...)` розкриває сам `make`; щоб у shell потрапив символ `$`, його подвоюють. Змінна `HOME_SET` в першому рядку порожня, бо кожен рядок — окремий shell.
23. Вивід команд:

   ```text
   $ clang -MMD -MP -c main.c
   $ grep -v SDKSettings main.d
   main.o: \
     main.c a.h b.h
   a.h:
   b.h:
   ```
   `-MMD` записує залежності лише від користувацьких (не системних) заголовків; `-MP` додає порожні правила для кожного заголовка, щоб видалення заголовка не ламало `make`.
24. Вивід команд:

   ```text
   $ printf '#define X 1\n' > old.h
   $ printf 'main.o: main.c old.h\n' > main.d
   $ printf 'main.o: main.c\n\tcc -c main.c\n-include main.d\n' > Makefile
   $ make -s && rm old.h
   $ make
   make: *** No rule to make target `old.h', needed by `main.o'.  Stop.
   ↩ код виходу: 2
   ```
   Залежність від файлу, якого вже немає і для якого немає правила, — помилка. `-MP` додає порожнє правило `old.h:`, і `make` просто вважає ціль застарілою.
25. Вивід команд:

   ```text
   $ make -s
   compile src/vec.c
   compile src/stats.c
   compile src/main.c
   $ sleep 1
   $ touch include/stats.h
   $ make -s
   compile src/stats.c
   compile src/main.c
   ```

26. `make` не читає вміст файлів і не розуміє C: він працює лише з графом, описаним у Makefile, і з часом зміни файлів. `#include` бачить тільки препроцесор. Тому залежності від заголовків треба або виписати вручну, або попросити компілятор згенерувати їх (`-MMD -MP`) і підключити `-include`.
27. Вивід команд:

   ```text
   $ clang -c add.c mul.c
   $ ar rcs libarith.a add.o mul.o
   $ ar t libarith.a
   __.SYMDEF SORTED
   add.o
   mul.o
   $ clang main.c -L. -larith -o app
   $ ./app
   14
   ```

28. Вивід команд:

   ```text
   $ clang -c f1.c f2.c
   $ ar rcs libpick.a f1.o f2.o
   $ clang main.c -L. -lpick -o app
   $ nm app | grep -E '_(used|unused)$'
   0000000100000348 T _used
   ```

29. Вивід команд:

   ```text
   $ clang -c both.c
   $ ar rcs libboth.a both.o
   $ clang main.c -L. -lboth -o app
   $ nm app | grep -E '_(used|unused)$'
   0000000100000350 T _unused
   0000000100000348 T _used
   ```
   Компонувальник бере з архіву цілі об'єктні файли, а не окремі функції: разом з потрібною функцією приїхала і непотрібна.
30. Вивід команд:

   ```text
   ld: library 'missing' not found
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

31. Вивід команд:

   ```text
   $ clang -c x.c && ar rcs libx.a x.o
   $ clang main.c -lx -o app
   ld: library 'x' not found
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

32. Вивід команд:

   ```text
   $ clang -c x.c && ar rcs libx.a x.o
   $ clang main.c ./libx.a -o app
   $ ./app; echo "exit=$?"
   exit=7
   ```
   Статичну бібліотеку можна передати шляхом, як звичайний вхідний файл компонувальника.
33. Вивід команд:

   ```text
   $ printf 'int f(void){return 1;}\n' > f.c
   $ printf 'int g(void){return 2;}\n' > g.c
   $ clang -c f.c g.c && ar rcs libfg.a f.o g.o
   $ printf 'int f(void){return 10;}\n' > f.c
   $ clang -c f.c && ar rcs libfg.a f.o
   $ ar t libfg.a
   __.SYMDEF SORTED
   f.o
   g.o
   $ printf 'int f(void);int g(void);int main(void){return f()+g();}\n' > main.c
   $ clang main.c -L. -lfg -o app && ./app; echo "exit=$?"
   exit=12
   ```
   `ar r` замінює в архіві однойменний член новою версією, решта лишається.
34. Вивід команд:

   ```text
   $ clang -fPIC -shared hello.c -o libhello.dylib
   $ clang main.c -L. -lhello -o app
   $ ./app
   from dylib
   $ nm app | grep hello
                    U _hello
   ```
   Функцію не скопійовано в програму: `U _hello` — символ розв'яже динамічний завантажувач під час запуску.
35. Вивід команд:

   ```text
   $ clang -fPIC -shared hello.c -o libhello.dylib
   $ clang main.c -L. -lhello -o app
   $ rm libhello.dylib
   $ ./app 2>&1 | head -1 | sed -E 's/\[[0-9]+\]//'
   dyld: Library not loaded: libhello.dylib
   ```

36. Вивід команд:

   ```text
   $ printf 'int version(void){return 1;}\n' > v.c
   $ clang -fPIC -shared v.c -o libver.dylib
   $ clang main.c -L. -lver -o app
   $ ./app
   v1
   $ printf 'int version(void){return 2;}\n' > v.c
   $ clang -fPIC -shared v.c -o libver.dylib
   $ ./app
   v2
   ```
   Програма завантажує бібліотеку при кожному запуску, тож отримує нову реалізацію без перекомпіляції — головна перевага динамічних бібліотек (якщо інтерфейс не змінився).
37. Вивід команд:

   ```text
   $ printf 'int version(void){return 1;}\n' > v.c
   $ clang -c v.c && ar rcs libver.a v.o
   $ clang main.c -L. -lver -o app
   $ ./app
   v1
   $ printf 'int version(void){return 2;}\n' > v.c
   $ clang -c v.c && ar rcs libver.a v.o
   $ ./app
   v1
   ```

38. Вивід команд:

   ```text
   $ printf 'int x(void){return 1;}\n' > s.c && clang -c s.c && ar rcs libx.a s.o
   $ printf 'int x(void){return 2;}\n' > d.c && clang -fPIC -shared d.c -o libx.dylib
   $ clang main.c -L. -lx -o app
   $ ./app; echo "exit=$?"
   exit=2
   ```

39. Динамічна бібліотека завантажується за адресою, невідомою під час компіляції, і різна в різних процесах. Позиційно-незалежний код звертається до даних і функцій через відносні адреси і таблиці (GOT/PLT), тож його можна відобразити в пам'ять будь-де без виправлення інструкцій, і різні процеси можуть ділити ту саму фізичну копію коду. На Linux x86-64 без `-fPIC` компонувальник відмовиться створювати `.so` з такого коду. На macOS ARM64 код позиційно-незалежний за замовчуванням.
40. `-L каталог` каже компонувальнику, де шукати бібліотеки під час збірки, і в програму не записується. rpath (`-Wl,-rpath,шлях`) записується в саму програму і каже динамічному завантажувачу, де шукати бібліотеки під час запуску. Програма, скомпонована з `-L.`, але без rpath, може не знайти бібліотеку, якщо запустити її з іншого місця.
41. Вивід команд:

   ```text
   $ clang -fPIC -shared plugin.c -o libplugin.dylib
   $ clang main.c -o app
   $ ./app
   42 1
   ```
   Програма компонується без `-lplugin`: бібліотеку знаходять і завантажують під час роботи, а функції шукають за іменем символу — основа систем плагінів.
42. GNU ld обробляє входи зліва направо і зі статичних бібліотек бере лише те, що задовольняє вже відомі невизначені символи. Коли `-lm` стоїть першим, ще жоден файл не потребує `sqrt`, і бібліотеку пропущено; потім `main.o` додає невизначений `sqrt`, але бібліотека вже позаду — `undefined reference`. (Для спільних бібліотек з `--as-needed` ефект той самий.)
43. `gcc main.o -lparse -lutil`: спочатку той, хто використовує, потім те, що використовується. Якщо є циклічна залежність між статичними бібліотеками, бібліотеку повторюють (`-lparse -lutil -lparse`) або використовують `-Wl,--start-group … -Wl,--end-group`.
44. Вивід команд:

   ```text
   $ clang -c lib.c && ar rcs liblib.a lib.o
   $ clang -L. -llib main.c -o app && ./app; echo "exit=$?"
   exit=5
   ```

45. Друкує прапорці компіляції (`-I…`, `-D…`) і компонування (`-L…`, `-l…`) для встановленої бібліотеки `NAME` з її файлу `.pc`, тож не треба знати, куди її встановлено. У Makefile: `CFLAGS += $(shell pkg-config --cflags NAME)` і `LDLIBS += $(shell pkg-config --libs NAME)`.
46. Make виконує правила, але правила під кожну платформу, компілятор і тип бібліотеки треба писати вручну. CMake описує проєкт на вищому рівні (цілі, бібліотеки, залежності, стандарт C) і генерує для кожної платформи файли збірки (Makefile, Ninja, Visual Studio, Xcode), сам знає прапорці для `.a`/`.so`/`.dll`, відстежує залежності від заголовків, знаходить сторонні бібліотеки (`find_package`) і створює `compile_commands.json`.
47. Рекурсивно оновлює всі залежності цілі, потім порівнює час зміни (mtime) файлу-цілі з часом кожної залежності. Якщо цілі немає, або вона фальшива (`.PHONY`), або хоч одна залежність новіша — виконує рецепт. Вміст файлів не аналізується, тому `touch` змушує перебудову, а зміна вмісту з «старим» часом — ні.
48. Вивід команд:

   ```text
   1 seconds
   done a
   done b
   done c
   ```
   Три незалежні цілі по секунді виконалися паралельно приблизно за секунду; послідовно це зайняло б три.
49. Статичне: код бібліотеки копіюється в програму — програма більша; оновлення бібліотеки вимагає перекомпонувати програму; під час запуску бібліотека не потрібна. Динамічне: програма містить лише посилання — менша, кілька програм ділять одну копію в пам'яті; оновлення — замінити файл бібліотеки (при сумісному ABI); під час запуску бібліотека має бути знайдена завантажувачем, інакше програма не стартує.
50. Вивід команд:

   ```text
   $ make
   src/a.c -> build/a.o
   src/b.c -> build/b.o
   $ ls build
   a.o
   b.o
   ```

