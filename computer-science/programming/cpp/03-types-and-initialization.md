# C++: типи й ініціалізація

У C++ два десятки способів написати `int x = 5`, і вони не рівні. Добра новина: досить кількох звичок — `auto`, фігурні дужки, `const` — і компілятор ловитиме половину дурних помилок.

Пов'язані нотатки: [04-references-pointers-and-const.md](04-references-pointers-and-const.md), [11-cpp-classes.md](11-cpp-classes.md), [типи в C](../c/03-data-types.md), [[C++ — зміст]].

---

## 1. Арифметичні типи

Ті самі, що в C, з тими самими межами. Коли важливий розмір — `<cstdint>`: `std::int32_t`, `std::uint8_t`. Розміри контейнерів — `std::size_t`, беззнаковий.

```cpp
#include <cstdint>
#include <limits>
#include <print>
#include <utility>
#include <vector>

int main() {
    std::println("{} {} {}", sizeof(int), sizeof(long), std::numeric_limits<int>::max());
    std::vector<int> empty;
    std::println("{}", empty.size() - 1);
    std::println("{} {}", -1 < 1u, std::cmp_less(-1, 1u));
    std::println("{}", 1'000'000 + 0xFF + 0b101);
}
```

```text
▶ 4 8 2147483647
▶ 18446744073709551615
▶ false true
▶ 1000260
```

Два рядки посередині — найчастіша пастка: беззнакове «менше нуля» стає величезним, а в порівнянні `-1 < 1u` мінус один теж перетворено на беззнакове. `std::cmp_less` порівнює **значення**. Довжину зі знаком дає `std::ssize(v)`.

## 2. Фігурні дужки

```cpp
#include <print>

int main() {
    double pi = 3.14;
    int a = pi;
    int b{pi};
    std::println("{} {}", a, b);
}
```

```text
✗ рядок 6: type 'double' cannot be narrowed to 'int' in initializer list [-Wc++11-narrowing]
```

`{}` забороняє **звуження** — перетворення, що губить дані. `=` мовчки відкидає дробову частину. Хочете цього справді — `static_cast<int>(pi)`: видно, що навмисно.

```cpp
#include <print>
#include <string>
#include <vector>

struct Point {
    int x = 0;
    int y = 0;
};

int main() {
    int zero{};
    Point p{.y = 5};
    std::vector<int> three(3, 7);
    std::vector<int> two{3, 7};
    std::string dashes(3, '-');
    std::println("{} {} {} {} {} {}", zero, p.x, p.y, three, two, dashes);
}
```

```text
▶ 0 0 5 [7, 7, 7] [3, 7] ---
```

- `{}` порожні — нуль. А `int x;` у функції — **сміття**, читати його не можна.
- Для `vector` дужки мають різний зміст: `(3, 7)` — три сімки, `{3, 7}` — два елементи. Якщо є конструктор зі списком, `{}` вибирає його.
- `Point p();` — оголошення **функції**, а не змінна.

## 3. `auto`

```cpp
#include <map>
#include <print>
#include <string>
#include <type_traits>
#include <vector>

int main() {
    std::map<std::string, std::vector<int>> data{{"a", {1, 2}}};
    auto it = data.find("a");
    std::println("{}", it->second);

    const int c = 5;
    const int& ref = c;
    auto copy = ref;
    auto& same = ref;
    copy = 6;
    std::println("{} {}", std::is_same_v<decltype(copy), int>, std::is_same_v<decltype(same), const int&>);

    std::vector<bool> flags{true, false};
    auto bit = flags[0];
    std::println("{}", std::is_same_v<decltype(bit), bool>);
}
```

```text
▶ [1, 2]
▶ true true
▶ false
```

`auto` **відкидає** посилання й `const`: це завжди нова змінна. Потрібне посилання — `auto&` або `const auto&`.

Останній рядок — відома пастка: `vector<bool>` зберігає біти, і `flags[0]` — об'єкт-посередник. Напишіть `bool bit = flags[0]`.

Вживайте `auto`, коли тип видно праворуч або він довгий; пишіть тип, коли він щось пояснює.

## 4. `const` і `constexpr`

- `const` — не зміню після створення;
- `constexpr` — відомо **під час компіляції**: можна вжити як розмір масиву.

Робіть `const` усе, що не змінюється: читач менше тримає в голові.

## 5. `enum class`

```cpp
#include <print>
#include <utility>

enum class Color { red, green };
enum class Level : unsigned char { low = 1, high = 10 };

int main() {
    Color c = Color::green;
    std::println("{} {}", std::to_underlying(c), sizeof(Level));
    int n = c;
    bool same = c == Level::low;
}
```

```text
✗ рядок 10: cannot initialize a variable of type 'int' with an lvalue of type 'Color'
✗ рядок 11: invalid operands to binary expression ('Color' and 'Level')
```

На відміну від `enum` з C: імена не витікають назовні, мовчазного перетворення на число немає, різні переліки не порівняти. `switch` без одного з варіантів і без `default` дасть попередження — не пишіть `default` «про всяк випадок».

## 6. Розкладання

```cpp
#include <map>
#include <print>
#include <string>
#include <tuple>

struct User {
    std::string name;
    int age;
};

std::tuple<int, int> divide(int a, int b) { return {a / b, a % b}; }

int main() {
    auto [quotient, rest] = divide(17, 5);
    User ann{"Ann", 30};
    auto& [name, age] = ann;
    ++age;
    std::map<std::string, int> stock{{"tea", 3}};
    if (auto [it, added] = stock.insert({"tea", 9}); !added) std::println("already {}", it->second);
    std::println("{} {} {}", quotient, rest, ann.age);
}
```

```text
▶ already 3
▶ 3 2 31
```

`if (оголошення; умова)` — змінна живе лише в цьому `if`.

## 7. Перетворення

| Перетворення | Коли |
|---|---|
| `static_cast<T>` | числа, `enum`, `void *` назад |
| `dynamic_cast<T*>` | до нащадка, з перевіркою |
| `const_cast` | зняти `const` заради старої бібліотеки |
| `reinterpret_cast` | ті самі байти іншим типом; майже ніколи |
| `std::bit_cast<T>` | безпечно прочитати біти `float` як `uint32_t` |

`(T)x` пробує всі підряд і мовчки вибирає, навіть найнебезпечніше. У C++ його не пишуть.

```cpp
#include <bit>
#include <cstdint>
#include <print>

int main() {
    std::println("{:#x}", std::bit_cast<std::uint32_t>(1.0f));
}
```

```text
▶ 0x3f800000
```

## Ключовий приклад: пройти вектор з кінця

**Спосіб 1 — індекс.** `for (size_t i = v.size() - 1; i >= 0; --i)`: беззнакове завжди `>= 0`, цикл нескінченний, а для порожнього вектора — відразу за межами.

**Спосіб 2 — знаковий індекс** через `std::ssize`.

**Спосіб 3 — без індексу:** `std::views::reverse`.

```cpp
#include <print>
#include <ranges>
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3};
    for (auto i = std::ssize(v) - 1; i >= 0; --i) std::print("{} ", v[static_cast<std::size_t>(i)]);
    for (int x : v | std::views::reverse) std::print("{} ", x);
    std::println("");
}
```

```text
▶ 3 2 1 3 2 1
```

**Урок:** найнадійніший індекс — той, якого немає.

## Кілька способів зрозуміти

- **Митниця.** `{}` не пропускає того, що не влазить; `=` пропускає, відрізавши зайве.
- **Етикетка.** `auto` не означає «будь-який тип»: тип точний, просто його написав компілятор.
- **Обіцянка.** `const` — обіцянка собі, яку перевіряє компілятор.

## Передбачте

1. `auto x = {1, 2};` — який тип?

*Міркування:* `std::initializer_list<int>`. А `auto x{1}` — `int`.

2. `unsigned a = 3, b = 5; a - b`?

*Міркування:* 4294967294.

3. `int x = 10; int y(x / 3.0);`

*Міркування:* 3: круглі дужки, як і `=`, звужують мовчки.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `int sum;` | сміття | `int sum{};` |
| `size_t` і віднімання | велетенське число | `std::ssize` |
| `for (auto x : big)` | копія кожного елемента | `const auto&` |
| `vector<int> v{10}` замість `(10)` | один елемент | круглі дужки для розміру |
| `(int)x` | ховає небезпечне | `static_cast` |

## Шпаргалка

- `int x{};`, `T{.a = 1}`, `vector<int>(n, value)`.
- `auto` — копія, `const auto&` — подивитися.
- `enum class`, `std::to_underlying`.
- `std::ssize`, `std::cmp_less`, `std::bit_cast`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки елементів і які: `vector<int> a(2); vector<int> b{2}; vector<string> c{2};`?

```cpp
#include <print>
#include <string>
#include <vector>

int main() {
    std::vector<int> a(2);
    std::vector<int> b{2};
    std::vector<std::string> c{2};
    std::println("{} {} {}", a, b, c);
}
```

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>

int main() {
    int x = 1;
    int& r = x;
    auto a = r;
    auto& b = r;
    a += 10;
    b += 100;
    std::println("{} {} {}", x, a, b);
    std::println("{} {} {}", 7 / 2, 7 / 2.0, -7 % 3);
}
```

### Рівень 3. Написати

**3.** `to_string(Color)` і назад, без `default`.

**4.** Додавання `int` з виявленням переповнення, без невизначеної поведінки.

### Рівень 4. Глибше

**5.** Чому `Point p();` — функція?

### Відповіді

1. `[0, 0] [2] ["", ""]`. Третій несподіваний: двійка не рядок, тож список не підійшов, і вибрано конструктор розміру.

2. Результат:

   ```text
   ▶ 101 11 101
   ▶ 3 3.5 -1
   ```

   `a` — окрема змінна. Ділення цілих відкидає дріб, знак остачі — від діленого.

3. Один з розв'язків:

   ```cpp
   #include <array>
   #include <optional>
   #include <print>
   #include <string_view>

   enum class Color { red, green, blue };

   constexpr std::string_view to_string(Color c) {
       switch (c) {
           using enum Color;
           case red: return "red";
           case green: return "green";
           case blue: return "blue";
       }
       return "?";
   }

   constexpr std::optional<Color> color_from(std::string_view text) {
       for (Color c : std::array{Color::red, Color::green, Color::blue}) {
           if (to_string(c) == text) return c;
       }
       return std::nullopt;
   }

   int main() {
       std::println("{} {} {}", to_string(Color::green), color_from("blue") == Color::blue, color_from("pink").has_value());
   }
   ```

   ```text
   ▶ green true false
   ```
   Додали колір — `switch` попередить; про масив доведеться пам'ятати самим. Рефлексія C++26 прибере й це.

4. Один з розв'язків:

   ```cpp
   #include <limits>
   #include <optional>
   #include <print>

   std::optional<int> add(int a, int b) {
       using L = std::numeric_limits<int>;
       if (b > 0 ? a > L::max() - b : a < L::min() - b) return std::nullopt;
       return a + b;
   }

   int main() {
       std::println("{} {} {}", add(1, 2).value(), add(2'000'000'000, 2'000'000'000).has_value(), add(-5, std::numeric_limits<int>::min()).has_value());
   }
   ```

   ```text
   ▶ 3 false false
   ```
   Перевіряємо **до** додавання: після — уже пізно.

5. Граматика C дозволяє таке оголошення функції, а правило C++ каже: усе, що **може** бути оголошенням, ним і є. Це «найприкріший розбір». Фігурні дужки його уникають: `Point p{};`.
