# C++: обчислення під час компіляції

Усе, що відомо до запуску, можна й порахувати до запуску: таблиці, перевірки, розбір рядка. Програма стартує вже з готовою відповіддю. А ще компілятор, виконуючи ваш код, не пробачає невизначеної поведінки: найсуворіший тестувальник, якого ви матимете.

Пов'язані нотатки: [19-templates.md](19-templates.md), [06-cpp-strings-and-formatting.md](06-cpp-strings-and-formatting.md), [27-cpp-performance.md](27-cpp-performance.md), [[C++ — зміст]].

---

## 1. Чотири слова

| Слово | Означає |
|---|---|
| `const` | не змінюється; могло з'явитися під час роботи |
| `constexpr` змінна | відома компіляторові |
| `constexpr` функція | **може** виконатися під час компіляції |
| `consteval` функція | **мусить** |
| `constinit` змінна | ініціалізована до запуску, але змінна |

```cpp
#include <print>

constexpr int square(int x) { return x * x; }
consteval int must(int x) { return x + 1; }

int main() {
    constexpr int a = square(5);
    int buffer[square(3)];
    int runtime = 7;
    std::println("{} {} {} {}", a, sizeof buffer / sizeof buffer[0], square(runtime), must(1));
    static_assert(square(4) == 16);
}
```

```text
▶ 25 9 49 2
```

`constexpr`-функція — звичайна функція: зі сталими працює компілятор, зі змінними — програма. Щоб **гарантувати** обчислення наперед, запишіть результат у `constexpr`-змінну.

## 2. Що дозволено

Майже все: цикли, `if`, локальні змінні, `std::vector`, `std::string`, `new`/`delete`, більшість алгоритмів. Не можна: ввід-вивід, `reinterpret_cast`, пам'ять, що пережила б обчислення.

```cpp
#include <algorithm>
#include <array>
#include <print>
#include <vector>

constexpr int count_primes(int n) {
    std::vector<bool> composite(static_cast<std::size_t>(n) + 1);
    int count = 0;
    for (int i = 2; i <= n; ++i) {
        if (composite[static_cast<std::size_t>(i)]) continue;
        ++count;
        for (int j = i * 2; j <= n; j += i) composite[static_cast<std::size_t>(j)] = true;
    }
    return count;
}

constexpr auto sorted = [] {
    std::array data{5, 1, 4, 2};
    std::ranges::sort(data);
    return data;
}();

int main() {
    static_assert(count_primes(1000) == 168);
    static_assert(sorted.front() == 1);
    std::println("{}", sorted);
}
```

```text
▶ [1, 2, 4, 5]
```

`vector` жив лише всередині обчислення. Винести результат назовні — через `std::array`.

## 3. Компілятор ловить помилки

```cpp
constexpr int read(int i) {
    int a[3] = {1, 2, 3};
    return a[i];
}
constexpr int add(int a, int b) { return a + b; }

constexpr int x = read(3);
constexpr int y = add(2'000'000'000, 2'000'000'000);

int main() {}
```

```text
✗ рядок 7: constexpr variable 'x' must be initialized by a constant expression
✗ рядок 8: constexpr variable 'y' must be initialized by a constant expression
```

Під час роботи те саме пройшло б мовчки. Тому тести на `constexpr`-функції пишуть через `static_assert`: вони перевіряють ще й відсутність невизначеної поведінки.

## 4. Таблиця наперед

```cpp
#include <array>
#include <cstdint>
#include <print>
#include <string_view>

constexpr auto table = [] {
    std::array<std::uint32_t, 256> t{};
    for (std::uint32_t i = 0; i < 256; ++i) {
        std::uint32_t c = i;
        for (int k = 0; k < 8; ++k) c = c & 1 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        t[i] = c;
    }
    return t;
}();

constexpr std::uint32_t crc32(std::string_view s) {
    std::uint32_t c = 0xFFFFFFFFu;
    for (unsigned char ch : s) c = table[(c ^ ch) & 0xFF] ^ (c >> 8);
    return c ^ 0xFFFFFFFFu;
}

static_assert(crc32("123456789") == 0xCBF43926u);

int main() { std::println("{:08x}", crc32("hello")); }
```

```text
▶ 3610a686
```

Таблиця лежить у файлі програми готовою. `switch (crc32(name)) { case crc32("start"): … }` — теж можна.

## 5. Перевірити аргумент до запуску

```cpp
#include <print>
#include <string_view>

struct Color {
    unsigned rgb;
};

consteval Color operator""_color(const char* s, std::size_t n) {
    if (n != 7 || s[0] != '#') throw "expected #rrggbb";
    unsigned v = 0;
    for (std::size_t i = 1; i < n; ++i) {
        char c = s[i];
        if (c >= '0' && c <= '9') v = v * 16 + static_cast<unsigned>(c - '0');
        else if (c >= 'a' && c <= 'f') v = v * 16 + static_cast<unsigned>(c - 'a' + 10);
        else throw "bad digit";
    }
    return {v};
}

int main() {
    std::println("{:06x}", "#ff8800"_color.rgb);
    std::println("{:06x}", "#ff88zz"_color.rgb);
}
```

```text
✗ рядок 22: call to consteval function 'operator""_color' is not a constant expression
```

`throw` під час компіляції — це помилка збирання. Саме так `std::format` перевіряє рядок формату.

## 6. `if consteval`

Різна реалізація: під час компіляції — просте й переносне, під час роботи — швидка інструкція процесора чи функція C.

```cpp
#include <cmath>
#include <print>

constexpr double root(double x) {
    if consteval {
        double r = x;
        for (int i = 0; i < 50 && r > 0; ++i) r = (r + x / r) / 2;
        return r;
    } else {
        return std::sqrt(x);
    }
}

int main() {
    constexpr double a = root(2);
    double two = 2;
    std::println("{:.6f} {:.6f}", a, root(two));
}
```

```text
▶ 1.414214 1.414214
```

## 7. Рядок параметром шаблону

```cpp
#include <algorithm>
#include <cstddef>
#include <print>
#include <string_view>

template <std::size_t N>
struct Text {
    char data[N];
    constexpr Text(const char (&s)[N]) { std::copy_n(s, N, data); }
    constexpr std::string_view view() const { return {data, N - 1}; }
};

template <Text Name>
struct Metric {
    static inline int value = 0;
    static void show() { std::print("{}={} ", Name.view(), value); }
};

int main() {
    Metric<"requests">::value = 5;
    ++Metric<"errors">::value;
    Metric<"requests">::show();
    Metric<"errors">::show();
    std::println("");
}
```

```text
▶ requests=5 errors=1
```

Описка в назві стає окремим типом, тож тут не ловиться, а от звертання — без жодного пошуку в словнику.

## 8. Рефлексія

C++26 дозволяє розпитати тип: які в нього поля, як звуться варіанти переліку. Це прибере ручні `to_string` для `enum` і код серіалізації. Доки компілятори наздоганяють, живуть бібліотеки й кодогенерація.

## Ключовий приклад: факторіал

**Спосіб 1 — шаблони** (до C++11): рекурсія типів. Читають у старому коді.

**Спосіб 2 — `constexpr`-функція.** Звичайний код.

**Спосіб 3 — таблиця:** усі відповіді наперед, у роботі — одне читання.

```cpp
#include <array>
#include <print>

template <unsigned N>
struct Factorial {
    static constexpr unsigned long long value = N * Factorial<N - 1>::value;
};
template <>
struct Factorial<0> {
    static constexpr unsigned long long value = 1;
};

constexpr unsigned long long factorial(unsigned n) {
    unsigned long long r = 1;
    for (unsigned i = 2; i <= n; ++i) r *= i;
    return r;
}

constexpr auto all = [] {
    std::array<unsigned long long, 21> t{};
    for (unsigned i = 0; i < t.size(); ++i) t[i] = factorial(i);
    return t;
}();

int main() {
    static_assert(Factorial<10>::value == factorial(10) && factorial(10) == all[10]);
    std::println("{}", all[20]);
}
```

```text
▶ 2432902008176640000
```

21! уже не влазить у 64 біти, тому таблиця з 21 числа — повна.

**Урок:** пишіть звичайну функцію й додайте `constexpr`. Шаблонна арифметика більше не потрібна.

## Кілька способів зрозуміти

- **Кухня.** Заготовки зробили зранку (компіляція), увечері (робота) лишилося подати.
- **Ще один інтерпретатор.** Компілятор містить у собі машину C++, яка відмовляється виконувати невизначену поведінку.
- **Доказ.** `static_assert` — твердження, доведене до запуску.

## Передбачте

1. `const int n = std::rand();` — `constexpr`?

*Міркування:* ні: незмінне, але невідоме компіляторові.

2. `const int n = 5; int a[n];`

*Міркування:* працює: `const` ціле зі сталим значенням годиться. Для `double` — уже ні.

3. Цикл на мільярд кроків у `constexpr`-змінній?

*Міркування:* компілятор здасться: ліміт кроків.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Чекати, що `constexpr`-функція завжди наперед | рахує під час роботи | `constexpr` змінна, `consteval` |
| `constexpr std::vector v` глобально | помилка | `std::array` |
| Важкі обчислення в заголовку | повільне збирання в усіх файлах | один `.cpp` або генератор |
| `#define SIZE 10` | без типу й області | `inline constexpr int size = 10;` |
| Нескінченна рекурсія | «constexpr evaluation exceeded» | межа |

## Шпаргалка

- `constexpr auto t = [] { …; return array; }();`
- `static_assert` — тест без запуску.
- `consteval` — перевірити літерал.
- У заголовку: `inline constexpr`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Перевірте на етапі збирання, що `int` має щонайменше 32 біти, а порядок байтів — від молодшого.

### Рівень 2. Знайти

**2.** Чому не збереться?

```cpp
#include <vector>

constexpr std::vector<int> primes{2, 3, 5};

int main() {}
```

### Рівень 3. Написати

**3.** Словник сталих із пошуком під час компіляції; відсутній ключ — помилка збирання.

**4.** Перевірте дужки в рядку під час компіляції.

### Рівень 4. Глибше

**5.** Чому компілятор інколи обчислює й без `constexpr`, а інколи не обчислює з ним?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <bit>
   #include <climits>

   static_assert(sizeof(int) * CHAR_BIT >= 32, "need 32-bit int");
   static_assert(std::endian::native == std::endian::little);

   int main() {}
   ```
   Вивід порожній: якщо зібралося — правда.

2. Результат:

   ```text
   ✗ рядок 3: constexpr variable 'primes' must be initialized by a constant expression
   ```

   Пам'ять `vector` пережила б обчислення, а під час роботи її ніхто не виділяв. `constexpr std::array primes{2, 3, 5};`.

3. Один з розв'язків:

   ```cpp
   #include <array>
   #include <print>
   #include <string_view>
   #include <utility>

   template <std::size_t N>
   struct StaticMap {
       std::array<std::pair<std::string_view, int>, N> items;
       constexpr int at(std::string_view key) const {
           for (const auto& [k, v] : items) {
               if (k == key) return v;
           }
           throw "no such key";
       }
   };

   constexpr StaticMap<3> ports{{{{"http", 80}, {"https", 443}, {"ssh", 22}}}};

   int main() {
       constexpr int p = ports.at("https");
       std::println("{}", p);
   }
   ```

   ```text
   ▶ 443
   ```
   `constexpr int q = ports.at("ftp");` не зібралося б.

4. Один з розв'язків:

   ```cpp
   #include <print>
   #include <string_view>
   #include <vector>

   constexpr bool balanced(std::string_view s) {
       std::vector<char> stack;
       for (char c : s) {
           if (c == '(') stack.push_back(')');
           else if (c == '[') stack.push_back(']');
           else if (c == ')' || c == ']') {
               if (stack.empty() || stack.back() != c) return false;
               stack.pop_back();
           }
       }
       return stack.empty();
   }

   static_assert(balanced("(a[b]c)") && !balanced("([)]") && !balanced("("));

   int main() { std::println("{}", balanced("[]")); }
   ```

   ```text
   ▶ true
   ```

5. Згортання сталих — **оптимізація**: з `-O2` він порахує все, що зуміє, але нічого не обіцяє. `constexpr`-функція в звичайному виразі — теж лише дозвіл. Обіцянка з'являється там, де мова **вимагає** сталої: `constexpr`-змінна, розмір масиву, `case`, `static_assert`, параметр шаблону.
