# C++: CMake і залежності

Мова не знає, як збирати проєкт. CMake — теж не збирає: він пише інструкції для того, хто збирає. Зрозумійте одну ідею — **ціль зі своїми властивостями**, — і файл на сорок рядків перестане бути заклинанням.

Пов'язані нотатки: [23-headers-modules-and-linkage.md](23-headers-modules-and-linkage.md), [32-cpp-testing-and-debugging.md](32-cpp-testing-and-debugging.md), [Makefile у C](../c/16-makefiles-and-libraries.md), [[C++ — зміст]].

---

## 1. Перший проєкт

```text
CMakeLists.txt
include/stats/stats.hpp
src/stats.cpp
app/main.cpp
tests/stats_test.cpp
```

`CMakeLists.txt`

```cmake
cmake_minimum_required(VERSION 3.28)
project(stats VERSION 1.0 LANGUAGES CXX)

add_library(stats src/stats.cpp)
target_include_directories(stats PUBLIC include)
target_compile_features(stats PUBLIC cxx_std_23)
target_compile_options(stats PRIVATE -Wall -Wextra)

add_executable(app app/main.cpp)
target_link_libraries(app PRIVATE stats)

option(STATS_TESTS "Build tests" ON)
if(STATS_TESTS)
    enable_testing()
    find_package(GTest REQUIRED)
    add_executable(stats_test tests/stats_test.cpp)
    target_link_libraries(stats_test PRIVATE stats GTest::gtest_main)
    include(GoogleTest)
    gtest_discover_tests(stats_test)
endif()
```

`include/stats/stats.hpp`

```cpp
#pragma once

#include <span>

namespace stats {
double mean(std::span<const double> xs);
}
```

`src/stats.cpp`

```cpp
#include "stats/stats.hpp"

#include <stdexcept>

namespace stats {
double mean(std::span<const double> xs) {
    if (xs.empty()) throw std::invalid_argument("empty");
    double sum = 0;
    for (double x : xs) sum += x;
    return sum / static_cast<double>(xs.size());
}
}
```

`app/main.cpp`

```cpp
#include "stats/stats.hpp"

#include <print>
#include <vector>

int main() { std::println("{}", stats::mean(std::vector{1.0, 2.0, 6.0})); }
```

`tests/stats_test.cpp`

```cpp
#include "stats/stats.hpp"

#include <gtest/gtest.h>

#include <vector>

TEST(Mean, OfSeveral) { EXPECT_DOUBLE_EQ(stats::mean(std::vector{1.0, 2.0}), 1.5); }
TEST(Mean, EmptyThrows) { EXPECT_THROW(stats::mean({}), std::invalid_argument); }
```

```sh
cmake -S . -B build -G Ninja > /dev/null && cmake --build build > /dev/null && ./build/app
ctest --test-dir build 2>&1 | grep -E 'tests passed|Failed'
```

```text
$ cmake -S . -B build -G Ninja > /dev/null && cmake --build build > /dev/null && ./build/app
3
$ ctest --test-dir build 2>&1 | grep -E 'tests passed|Failed'
100% tests passed out of 2
```

Три кроки: **налаштувати** (`-S` звідки, `-B` куди), **зібрати**, **перевірити**. Усе створене — в `build/`; його немає в git і його завжди можна видалити.

## 2. Цілі та видимість

Ціль — бібліотека чи програма. Властивості поширюються за словом:

| Слово | Мені | Тим, хто мене вживає |
|---|---|---|
| `PRIVATE` | так | ні |
| `INTERFACE` | ні | так |
| `PUBLIC` | так | так |

`include` — `PUBLIC`: заголовки потрібні й `app`. Попередження — `PRIVATE`: не нав'язуємо їх чужим. Бібліотека з самих заголовків — `add_library(x INTERFACE)`.

Старе `include_directories(...)`, `link_libraries(...)` без цілі діє на все підряд — не вживайте.

## 3. Види збірок

| `CMAKE_BUILD_TYPE` | Прапорці | Для |
|---|---|---|
| `Debug` | `-g` | налагодження |
| `Release` | `-O3 -DNDEBUG` | випуск; `assert` зникає |
| `RelWithDebInfo` | `-O2 -g -DNDEBUG` | профілювання |

**Без типу** не буде ні `-g`, ні `-O`: повільна програма, яку ще й не налагодити. Різні збірки — у різних теках.

Щоб не пам'ятати довгих команд — пресети:

`CMakePresets.json`

```json
{
  "version": 6,
  "configurePresets": [
    {
      "name": "dev",
      "generator": "Ninja",
      "binaryDir": "build/dev",
      "cacheVariables": {
        "CMAKE_BUILD_TYPE": "Debug",
        "CMAKE_CXX_FLAGS": "-fsanitize=address,undefined",
        "CMAKE_EXPORT_COMPILE_COMMANDS": "ON"
      }
    },
    {
      "name": "release",
      "generator": "Ninja",
      "binaryDir": "build/release",
      "cacheVariables": { "CMAKE_BUILD_TYPE": "Release", "STATS_TESTS": "OFF" }
    }
  ]
}
```

```sh
cmake --list-presets
cmake --preset release > /dev/null && cmake --build build/release > /dev/null && ./build/release/app
```

```text
$ cmake --list-presets
Available configure presets:

  "dev"
  "release"
$ cmake --preset release > /dev/null && cmake --build build/release > /dev/null && ./build/release/app
3
```

`compile_commands.json` читають редактор (clangd) і clang-tidy.

## 4. Чужі бібліотеки

| Спосіб | Як | Коли |
|---|---|---|
| `find_package(X REQUIRED)` | уже встановлена | системні, через менеджер |
| `FetchContent` | завантажити й зібрати разом | невеликі, тести |
| vcpkg, Conan | менеджер пакетів із файлом версій | справжній проєкт |

```cmake
include(FetchContent)
FetchContent_Declare(
    googletest
    GIT_REPOSITORY https://github.com/google/googletest.git
    GIT_TAG v1.17.0
)
FetchContent_MakeAvailable(googletest)
```

Версію закріплюйте тегом чи, ще краще, хешем коміту: `main` завтра буде інший. Для vcpkg у корені лежить `vcpkg.json` зі списком і `builtin-baseline`.

## 5. Інструменти поруч

- **clang-format** — вигляд коду, файл `.clang-format`; сперечатися більше ні про що.
- **clang-tidy** — сотні перевірок:

`tidy.cpp`

```cpp
#include <string>
#include <vector>

int total(std::vector<std::string> names) {
    int n = 0;
    for (auto name : names) n += name.size();
    return n;
}
```

```sh
clang-tidy tidy.cpp --checks='-*,performance-*' -- -std=c++23 2>/dev/null | grep -o 'warning: .*' | sort -u
```

```text
warning: loop variable is copied but only used as const reference; consider making it a const reference [performance-for-range-copy]
warning: the parameter 'names' of type 'std::vector<std::string>' (aka 'std::vector<basic_string<char>>') is copied for each invocation but only used as a const reference; consider making it a const reference [performance-unnecessary-value-param]
```

- **ccache** — не збирати двічі те саме: `-DCMAKE_CXX_COMPILER_LAUNCHER=ccache`.

## 6. CI

Мінімум: дві системи, два компілятори, `Debug` із санітайзерами та `Release`; `clang-format --dry-run -Werror`; `ctest --output-on-failure`. Різні компілятори знаходять різні помилки.

## Ключовий приклад: зібрати три файли

**Спосіб 1 — одна команда:** `clang++ -std=c++23 *.cpp -o app`. До десятка файлів — чудово; збирає все щоразу.

**Спосіб 2 — Makefile.** Лише змінене, але залежності від заголовків — своїми руками, і лише Unix.

**Спосіб 3 — CMake.** Залежності, тести, IDE, Windows.

`p/CMakeLists.txt`

```cmake
cmake_minimum_required(VERSION 3.28)
project(p CXX)
add_executable(app main.cpp one.cpp two.cpp)
```

```sh
clang++ p/*.cpp -o plain && ./plain
cmake -S p -B b -G Ninja > /dev/null && cmake --build b | tail -1
sleep 1; touch p/two.cpp && cmake --build b | tail -1
cmake --build b
```

```text
$ clang++ p/*.cpp -o plain && ./plain
3
$ cmake -S p -B b -G Ninja > /dev/null && cmake --build b | tail -1
[4/4] Linking CXX executable app
$ sleep 1; touch p/two.cpp && cmake --build b | tail -1
[2/2] Linking CXX executable app
$ cmake --build b
ninja: no work to do.
```

Зміна одного файлу — два кроки замість чотирьох; без змін — нічого.

**Урок:** починайте з однієї команди. CMake — коли з'явилися тести, друга людина або друга система.

## Кілька способів зрозуміти

- **Архітектор і будівельник.** CMake креслить, Ninja мурує.
- **Наліпки.** Властивість `PUBLIC` — наліпка, що переходить на кожного, хто торкнувся.
- **Функції, а не змінні.** Сучасний CMake — виклики `target_*(ціль …)`; глобальних `set(CMAKE_CXX_FLAGS …)` уникайте.

## Передбачте

1. Змінили `CMakeLists.txt`. Чи треба видаляти `build/`?

*Міркування:* ні: збирання саме переналаштує. А от зміна компілятора потребує нової теки.

2. `file(GLOB src/*.cpp)` і новий файл. Чи збереться?

*Міркування:* ні, доки не переналаштувати. Краще перелічувати файли.

3. Тест проходить у `Debug` і падає в `Release`. Підозра?

*Міркування:* невизначена поведінка або важлива дія всередині `assert`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Збирати в теці з кодом | сміття всюди | `-B build` |
| Без `CMAKE_BUILD_TYPE` | повільно й без `-g` | пресети |
| `GIT_TAG main` | збірка ламається сама | тег, хеш |
| Глобальні `include_directories` | приховані залежності | `target_…` |
| `-Werror` для всіх, хто збирає | новий компілятор ламає чужих | лише в CI |

## Шпаргалка

- `cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Debug`
- `cmake --build build -j`, `ctest --test-dir build --output-on-failure`
- `add_library` → `target_include_directories` → `target_link_libraries`.
- Не знайшов пакет — `-DCMAKE_PREFIX_PATH=…`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Бібліотека `json` вживає `zlib` лише всередині `.cpp`, а `std::span` — у заголовках. Що `PUBLIC`, що `PRIVATE`?

### Рівень 2. Знайти

**2.** Чому `app` не знаходить `stats/stats.hpp`, хоча бібліотека збирається? `target_include_directories(stats PRIVATE include)`

### Рівень 3. Написати

**3.** Бібліотека з самих заголовків і програма, що її вживає.

### Рівень 4. Глибше

**4.** Чому не можна змішувати в одній програмі бібліотеки, зібрані з `-stdlib=libc++` і `libstdc++`, або `Debug` і `Release` в MSVC?

### Відповіді

1. `target_link_libraries(json PRIVATE ZLIB::ZLIB)`; `target_compile_features(json PUBLIC cxx_std_20)` — стандарт потрібен і тим, хто вмикає заголовок.

2. `PRIVATE` не переходить до `app`. Потрібно `PUBLIC`.

3. `t/CMakeLists.txt`

   ```cmake
   cmake_minimum_required(VERSION 3.28)
   project(demo CXX)

   add_library(tiny INTERFACE)
   target_include_directories(tiny INTERFACE include)
   target_compile_features(tiny INTERFACE cxx_std_23)

   add_executable(demo main.cpp)
   target_link_libraries(demo PRIVATE tiny)
   ```

   `t/include/tiny.hpp`

   ```cpp
   #pragma once
   inline int twice(int x) { return x * 2; }
   ```

   `t/main.cpp`

   ```cpp
   #include <print>

   #include "tiny.hpp"

   int main() { std::println("{}", twice(21)); }
   ```

   ```sh
   cmake -S t -B t/build -G Ninja > /dev/null && cmake --build t/build > /dev/null && ./t/build/demo
   ```

   ```text
   42
   ```

4. `std::string` в них має різну будову. Імена функцій у clang/gcc відрізняються (`std::__1::`), тож зазвичай не злінкується; у MSVC злінкується з попередженням і впаде під час роботи. Межу між бібліотеками роблять або з C, або збирають усе однаково.
