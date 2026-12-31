# C++: ABI та мости до інших мов

Програма зібралася, бібліотека оновилася — і все впало, хоча жоден підпис не змінився. Або: як викликати ваш C++ із Python, Rust, Node? Обидва питання — про те саме: про домовленість між уже зібраними частинами.

Пов'язані нотатки: [23-headers-modules-and-linkage.md](23-headers-modules-and-linkage.md), [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md), [ABI в C](../c/33-abi-and-interop.md), [[C++ — зміст]].

---

## 1. API та ABI

**API** — чи збереться код наново. **ABI** — чи працюватиме вже зібраний: розміри, зсуви полів, порядок таблиці, імена, спосіб передавання аргументів.

`lib_v1.cpp`

```cpp
struct Config {
    int width = 1;
    int height = 2;
};

Config make() { return {}; }
int height(const Config& c) { return c.height; }
```

`lib_v2.cpp`

```cpp
struct Config {
    int depth = 9;
    int width = 1;
    int height = 2;
};

Config make() { return {}; }
int height(const Config& c) { return c.height; }
```

`user.cpp`

```cpp
#include <cstdio>

struct Config {
    int width;
    int height;
};

int height(const Config& c);

int main() {
    struct {
        Config c{1, 2};
        int neighbour = 777;
    } local;
    std::printf("%d\n", height(local.c));
}
```

```sh
clang++ -dynamiclib lib_v1.cpp -o libconfig.dylib && clang++ user.cpp -L. -lconfig -o user && ./user
clang++ -dynamiclib lib_v2.cpp -o libconfig.dylib && ./user
```

```text
$ clang++ -dynamiclib lib_v1.cpp -o libconfig.dylib && clang++ user.cpp -L. -lconfig -o user && ./user
2
$ clang++ -dynamiclib lib_v2.cpp -o libconfig.dylib && ./user
777
```

Програму не перезбирали. Нова бібліотека шукає `height` там, де в старої структури вже чуже.

| Зміна | ABI |
|---|---|
| нова вільна функція, новий клас | ціле |
| поле в структурі, порядок полів | **зламано** |
| нова віртуальна функція | зламано |
| `inline`-функція | старі копії лишаються в програмах |
| значення за замовчуванням | старі програми передають старе |
| тип результату | ім'я те саме, зміст інший: зламано |

## 2. Імена

`names.cpp`

```cpp
#include <string>

namespace shop {
class Cart {
public:
    void add(int, double);
};
void Cart::add(int, double) {}
}

void show(const std::string&) {}
extern "C" int plain(int x) { return x; }
```

```sh
clang++ -std=c++23 -c names.cpp && nm names.o | grep ' T ' | awk '{print $3}'
clang++ -std=c++23 -c names.cpp && nm names.o | grep ' T ' | awk '{print $3}' | c++filt
```

```text
$ clang++ -std=c++23 -c names.cpp && nm names.o | grep ' T ' | awk '{print $3}'
__Z4showRKNSt3__112basic_stringIcNS_11char_traitsIcEENS_9allocatorIcEEEE
__ZN4shop4Cart3addEid
_plain
$ clang++ -std=c++23 -c names.cpp && nm names.o | grep ' T ' | awk '{print $3}' | c++filt
show(std::__1::basic_string<char, std::__1::char_traits<char>, std::__1::allocator<char>> const&)
shop::Cart::add(int, double)
_plain
```

В ім'я вписано простір, клас і типи параметрів. `std::__1::basic_string` — `string` саме з libc++; у libstdc++ ім'я інше, і їх не змішати. `extern "C"` лишає ім'я як є.

## 3. Межа на мові C

ABI у C сталий і відомий усім мовам. Тому назовні — C, усередині — C++:

`counter.h`

```cpp
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

typedef struct counter counter;

counter* counter_new(void);
void counter_free(counter* c);
int counter_add(counter* c, const char* word);
int counter_get(const counter* c, const char* word);

#ifdef __cplusplus
}
#endif
```

`counter.cpp`

```cpp
#include "counter.h"

#include <map>
#include <string>

struct counter {
    std::map<std::string, int, std::less<>> words;
};

counter* counter_new(void) {
    try {
        return new counter;
    } catch (...) {
        return nullptr;
    }
}

void counter_free(counter* c) { delete c; }

int counter_add(counter* c, const char* word) {
    if (!c || !word) return -1;
    try {
        return ++c->words[word];
    } catch (...) {
        return -1;
    }
}

int counter_get(const counter* c, const char* word) {
    if (!c || !word) return -1;
    auto it = c->words.find(std::string_view(word));
    return it == c->words.end() ? 0 : it->second;
}
```

`use.py`

```python
import ctypes

lib = ctypes.CDLL("./libcounter.dylib")
lib.counter_new.restype = ctypes.c_void_p
lib.counter_free.argtypes = [ctypes.c_void_p]
lib.counter_free.restype = None
lib.counter_add.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
lib.counter_get.argtypes = [ctypes.c_void_p, ctypes.c_char_p]

c = lib.counter_new()
for word in ["tea", "jam", "tea"]:
    lib.counter_add(c, word.encode())
print(lib.counter_get(c, b"tea"), lib.counter_get(c, b"ice"), lib.counter_add(c, None))
lib.counter_free(c)
```

```sh
clang++ -std=c++23 -O2 -dynamiclib counter.cpp -o libcounter.dylib && python3 use.py
```

```text
2 0 -1
```

Правила межі:

- лише типи C: числа, вказівники, прості структури;
- об'єкт — **непрозорий** вказівник; створює й звільняє бібліотека;
- жоден виняток не виходить;
- кожен параметр перевірено;
- документовано, хто власник і чи можна з кількох потоків.

## 4. Зручніші мости

| Мова | Засіб |
|---|---|
| Python | pybind11, nanobind: класи, `vector`, винятки самі перетворюються |
| Node.js | Node-API (`node-addon-api`) |
| Rust | `cxx`, `bindgen` |
| браузер | Emscripten → WebAssembly |
| будь-що | протокол замість бібліотеки: gRPC, файл, труба |

```cpp
PYBIND11_MODULE(fast, m) {
    m.def("mean", &stats::mean, "Arithmetic mean");
    py::class_<Wallet>(m, "Wallet").def(py::init<int>()).def("pay", &Wallet::pay);
}
```

Межу перетинають рідко й великими шматками: мільйон викликів по одному числу з'їсть увесь виграш.

## 5. Стійкий ABI на C++

Коли клієнти теж на C++, але бібліотеку оновлюють окремо:

- PIMPL: розмір класу сталий;
- віртуальні функції — лише дописувати в кінець, краще — новий інтерфейс `Codec2`;
- нічого з `std::` у підписах, якщо компілятори різні;
- `-fvisibility=hidden`, назовні — лише позначене; менше імен — швидший запуск;
- версія в імені: `libfoo.so.2`; inline-простір `inline namespace v2`.

`vis.cpp`

```cpp
#define API __attribute__((visibility("default")))

API int visible() { return 1; }
int internal() { return 2; }
```

```sh
clang++ -fvisibility=hidden -dynamiclib vis.cpp -o libvis.dylib && nm -gU libvis.dylib | awk '{print $3}' | c++filt
```

```text
visible()
```

## 6. Плагіни

`dlopen("plugin.so")` + `dlsym("create_plugin")` — функція з ім'ям C, що повертає вказівник на інтерфейс. Перше, що перевіряють, — номер версії інтерфейсу. Плагін має повні права програми: завантажувати можна лише довірене.

## Ключовий приклад: віддати рядок назовні

**Спосіб 1 — статичний буфер.** Просто; наступний виклик перетре, потоки зламають.

**Спосіб 2 — бібліотека виділяє, викликач повертає** через її ж `free`-функцію.

**Спосіб 3 — буфер дає викликач,** функція повертає потрібну довжину.

```cpp
#include <algorithm>
#include <cstring>
#include <print>
#include <string>

std::string build(int n) { return "report " + std::to_string(n); }

extern "C" const char* report_static(int n) {
    static char buffer[64];
    std::string s = build(n);
    std::strncpy(buffer, s.c_str(), sizeof buffer - 1);
    return buffer;
}

extern "C" char* report_new(int n) {
    std::string s = build(n);
    char* out = new char[s.size() + 1];
    std::memcpy(out, s.c_str(), s.size() + 1);
    return out;
}
extern "C" void report_free(char* s) { delete[] s; }

extern "C" std::size_t report_into(int n, char* out, std::size_t capacity) {
    std::string s = build(n);
    if (out && capacity > 0) {
        std::size_t k = std::min(s.size(), capacity - 1);
        std::memcpy(out, s.data(), k);
        out[k] = '\0';
    }
    return s.size();
}

int main() {
    const char* a = report_static(1);
    const char* b = report_static(2);
    std::println("{} | {}", a, b);
    char* c = report_new(3);
    std::println("{}", c);
    report_free(c);
    std::string d(report_into(4, nullptr, 0), '\0');
    report_into(4, d.data(), d.size() + 1);
    std::println("{}", d);
}
```

```text
▶ report 2 | report 2
▶ report 3
▶ report 4
```

**Урок:** хто виділив, той і звільняє. Третій спосіб узагалі прибирає питання.

## Кілька способів зрозуміти

- **Вилка й розетка.** API — опис приладу, ABI — форма вилки. Прилад той самий, вилка інша — не ввімкнеш.
- **Дипломатія.** C — мова протоколу: нікому не рідна, всім зрозуміла.
- **Митниця.** На межі розпакувати, перевірити, перепакувати.

## Передбачте

1. Додали **невіртуальний** метод до класу. ABI?

*Міркування:* ціле: метод — окрема функція.

2. `delete` у програмі для об'єкта, який створив `new` у бібліотеці?

*Міркування:* працює, лише якщо купа спільна. На Windows із різними середовищами — збій.

3. Виняток летить крізь функцію C, зібрану без таблиць розмотування.

*Міркування:* `terminate` або невизначена поведінка.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `std::string` у межі між компіляторами | різна будова | `const char*` + довжина |
| Забули `restype` у ctypes | вказівник обрізано до `int` | указати всі типи |
| Поле додано в публічну структуру | старі програми псують пам'ять | PIMPL, поле розміру |
| Заголовок C без `extern "C"` | undefined symbol | `#ifdef __cplusplus` |
| Перетин межі в циклі | повільно | передати масив |

## Шпаргалка

- `extern "C"`, непрозорий тип, `_new` / `_free`.
- `nm -gU`, `c++filt`; Linux: `ldd`, `readelf -d`; macOS: `otool -L`.
- `static_assert(sizeof(T) == N)` — сторож розміру.
- abidiff порівнює дві версії бібліотеки.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що зламає ABI: нова вільна функція; перейменування приватного поля; зміна `int` на `long` у полі; новий `enum`-варіант у кінці?

### Рівень 2. Знайти

**2.** У Python `lib.counter_new()` без `restype` «іноді працює». Чому?

### Рівень 3. Написати

**3.** Структура параметрів, яку можна розширювати без зламу старих програм.

**4.** Передайте з C++ у функцію C зворотний виклик зі станом.

### Рівень 4. Глибше

**5.** Чому комітет C++ роками не виправляє `std::regex` чи `unordered_map`?

### Відповіді

1. Лише третє: розмір і зсуви. Нове значення `enum` ABI не псує, але старий `switch` його не знає.

2. Ctypes вважає результат `int` — 32 біти. Адреса на 64-бітній системі довша, старші біти губляться. Маленькі адреси випадково проходять.

3. Один з розв'язків:

   ```cpp
   #include <cstddef>
   #include <cstring>
   #include <print>

   struct options_v1 {
       std::size_t size;
       int width;
   };
   struct options {
       std::size_t size;
       int width;
       int quality;
   };

   extern "C" int render(const void* raw) {
       options o{sizeof(options), 100, 75};
       std::size_t given = 0;
       std::memcpy(&given, raw, sizeof given);
       if (given < sizeof(std::size_t) || given > sizeof(options)) return -1;
       std::memcpy(&o, raw, given);
       return o.width * 1000 + o.quality;
   }

   int main() {
       options_v1 old{offsetof(options, quality), 50};
       options fresh{sizeof(options), 50, 90};
       options future{sizeof(options) + 8, 50, 90};
       std::println("{} {} {}", render(&old), render(&fresh), render(&future));
   }
   ```

   ```text
   ▶ 50075 50090 -1
   ```
   Перше поле — розмір, з яким зібрано програму. Чого вона не знала — береться типове.

4. Один з розв'язків:

   ```cpp
   #include <cstdlib>
   #include <print>
   #include <vector>

   extern "C" {
   typedef void (*visitor)(int value, void* user);
   void each_even(int limit, visitor f, void* user) {
       for (int i = 0; i < limit; i += 2) f(i, user);
   }
   }

   template <class F>
   void each_even_cpp(int limit, F&& f) {
       using Fn = std::remove_reference_t<F>;
       each_even(limit, [](int value, void* user) { (*static_cast<Fn*>(user))(value); }, &f);
   }

   int main() {
       std::vector<int> seen;
       each_even_cpp(7, [&](int x) { seen.push_back(x); });
       std::println("{}", seen);
   }
   ```

   ```text
   ▶ [0, 2, 4, 6]
   ```
   `void* user` — місце для захопленого. Лямбда без захоплення стає вказівником, а справжню передано поруч. Обробник не повинен кидати винятків крізь C.

5. Зміна будови зламала б ABI: мільйони вже зібраних бібліотек передають одна одній ці об'єкти. Один раз це сталося — `std::string` у GCC 5 — і болить досі (`_GLIBCXX_USE_CXX11_ABI`). Тому нове додають під новими іменами: `flat_map`, `move_only_function`.
