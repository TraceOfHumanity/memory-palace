# C++: перевантаження операторів

`a + b` для матриць, `date < other`, `text == "yes"`. Свій тип може поводитися як вбудований — і має поводитися **саме так**: хто пише `==`, чекає рівності, а не запису в базу.

Пов'язані нотатки: [11-cpp-classes.md](11-cpp-classes.md), [08-maps-sets-and-hashing.md](08-maps-sets-and-hashing.md), [05-functions-and-overloading.md](05-functions-and-overloading.md), [[C++ — зміст]].

---

## 1. Оператор — це функція

```cpp
#include <print>

struct Vec {
    double x = 0, y = 0;

    Vec& operator+=(Vec o) {
        x += o.x;
        y += o.y;
        return *this;
    }
    Vec& operator*=(double k) {
        x *= k;
        y *= k;
        return *this;
    }
    friend Vec operator+(Vec a, Vec b) { return a += b; }
    friend Vec operator*(Vec a, double k) { return a *= k; }
    friend Vec operator*(double k, Vec a) { return a *= k; }
    friend Vec operator-(Vec a) { return {-a.x, -a.y}; }
    friend bool operator==(const Vec&, const Vec&) = default;
};

int main() {
    Vec a{1, 2}, b{3, 4};
    Vec c = 2 * a + b * 0.5 + -a;
    std::println("{} {} {}", c.x, c.y, c == Vec{2.5, 4});
}
```

```text
▶ 2.5 4 true
```

Порядок роботи: спершу `+=` методом, потім `+` через нього.

| Оператор | Де | Чому |
|---|---|---|
| `=`, `[]`, `()`, `->` | лише метод | вимога мови |
| `+=`, `++` | метод | змінює об'єкт |
| `+`, `==`, `<=>` | вільна функція (`friend`) | перетворення працюють з обох боків |
| `<<`, `>>` | вільна | ліворуч — потік |

Не можна: створити новий символ, змінити пріоритет, перевантажити `.`, `::`, `?:`, оператори для двох вбудованих типів.

## 2. Порівняння: `==` і `<=>`

```cpp
#include <algorithm>
#include <compare>
#include <print>
#include <string>
#include <vector>

struct Version {
    int major = 0, minor = 0, patch = 0;
    auto operator<=>(const Version&) const = default;
};

struct Person {
    std::string name;
    int age;
    std::strong_ordering operator<=>(const Person& o) const {
        if (auto c = age <=> o.age; c != 0) return c;
        return name <=> o.name;
    }
    bool operator==(const Person&) const = default;
};

int main() {
    std::println("{} {}", Version{1, 9, 0} < Version{1, 10, 0}, Version{2} >= Version{2});
    std::vector<Person> v{{"Bob", 30}, {"Ann", 30}, {"Zoe", 5}};
    std::ranges::sort(v);
    for (const auto& p : v) std::print("{} ", p.name);
    std::println("");
}
```

```text
▶ true true
▶ Zoe Ann Bob
```

`<=> = default` порівнює поля по черзі й дає всі шість операторів. Власний `<=>` дає чотири (`<`, `>`, `<=`, `>=`), а `==` пишуть окремо.

| Тип порядку | Приклад |
|---|---|
| `strong_ordering` | `int`: рівні — взаємозамінні |
| `weak_ordering` | рядки без урахування регістру |
| `partial_ordering` | `double`: NaN ні з чим не порівняти |

Рівність не пишуть через `<=>`: рядки різної довжини `==` відкидає відразу.

## 3. `[]`, `()`, `++`, `->`

```cpp
#include <cassert>
#include <print>
#include <vector>

class Matrix {
public:
    Matrix(std::size_t rows, std::size_t cols) : cols_(cols), data_(rows * cols) {}
    double& operator[](std::size_t r, std::size_t c) {
        assert(c < cols_);
        return data_[r * cols_ + c];
    }
    double operator[](std::size_t r, std::size_t c) const { return data_[r * cols_ + c]; }

private:
    std::size_t cols_;
    std::vector<double> data_;
};

class Counter {
public:
    Counter& operator++() {
        ++n_;
        return *this;
    }
    Counter operator++(int) {
        Counter old = *this;
        ++*this;
        return old;
    }
    int value() const { return n_; }

private:
    int n_ = 0;
};

int main() {
    Matrix m(2, 2);
    m[1, 0] = 5;
    Counter c;
    int before = c++.value();
    std::println("{} {} {}", m[1, 0], before, (++c).value());
}
```

```text
▶ 5 0 2
```

`int` у `operator++(int)` — лише мітка «постфіксний». Він робить копію, тому за звичкою пишуть `++i`. Кілька індексів у `[]` — з C++23.

## 4. Перетворення

```cpp
#include <string>

class Celsius {
public:
    explicit Celsius(double v) : v_(v) {}
    explicit operator double() const { return v_; }
    explicit operator bool() const { return v_ != 0; }

private:
    double v_;
};

int main() {
    Celsius c{36.6};
    double ok = static_cast<double>(c);
    if (c) ok += 1;
    double bad = c;
    int worse = c + 1;
}
```

```text
✗ рядок 17: no viable conversion from 'Celsius' to 'double'
✗ рядок 18: invalid operands to binary expression ('Celsius' and 'int')
```

`explicit operator bool` працює в `if`, `while`, `!`, `&&`, але не дає додати «істину» до числа.

## 5. Виведення

Для `println` — `std::formatter` (див. [06-cpp-strings-and-formatting.md](06-cpp-strings-and-formatting.md)). Для потоків:

```cpp
#include <iostream>
#include <sstream>

struct Point {
    int x = 0, y = 0;
    friend std::ostream& operator<<(std::ostream& out, const Point& p) {
        return out << '(' << p.x << ' ' << p.y << ')';
    }
    friend std::istream& operator>>(std::istream& in, Point& p) {
        char open, close;
        Point t;
        if (in >> open >> t.x >> t.y >> close && open == '(' && close == ')') p = t;
        else in.setstate(std::ios::failbit);
        return in;
    }
};

int main() {
    std::istringstream in("(3 4) oops");
    Point a, b{9, 9};
    in >> a;
    std::cout << a << ' ' << static_cast<bool>(in >> b) << ' ' << b << '\n';
}
```

```text
▶ (3 4) 0 (9 9)
```

Невдале читання не зіпсувало `b`: спершу тимчасовий, потім присвоєння.

## 6. Свої літерали

```cpp
#include <chrono>
#include <print>
#include <string>

struct Meters {
    double value;
};
constexpr Meters operator""_m(long double v) { return {static_cast<double>(v)}; }
constexpr Meters operator""_km(long double v) { return {static_cast<double>(v * 1000)}; }

int main() {
    using namespace std::literals;
    std::println("{} {}", (1.5_km).value + (20.0_m).value, "text"s.size());
    std::println("{}", 90min + 30s);
}
```

```text
▶ 1520 4
▶ 5430s
```

Свої — лише з підкресленням на початку.

## 7. Чого не чіпати

- `&&`, `||`, `,` — втратять скорочене обчислення.
- Унарний `&` — ламає чужий код.
- `+` для «додати до списку», `<<` для «запустити»: незрозуміло. Назва краща.

## Ключовий приклад: порівняння структури

**Спосіб 1 — вручну всі шість.** Старий код; забутий `>=` і помилка в `<` — звичайна річ.

**Спосіб 2 — `std::tie`.** Порядок полів видно, дзеркальність гарантовано.

**Спосіб 3 — `= default`.** Якщо порядок полів у класі — потрібний.

```cpp
#include <compare>
#include <print>
#include <tuple>

struct One {
    int y, m, d;
    friend bool operator<(const One& a, const One& b) {
        if (a.y != b.y) return a.y < b.y;
        if (a.m != b.m) return a.m < b.m;
        return a.d < b.d;
    }
};
struct Two {
    int d, m, y;
    friend auto operator<=>(const Two& a, const Two& b) {
        return std::tie(a.y, a.m, a.d) <=> std::tie(b.y, b.m, b.d);
    }
};
struct Three {
    int y, m, d;
    auto operator<=>(const Three&) const = default;
};

int main() {
    std::println("{} {} {}", One{2026, 1, 31} < One{2026, 2, 1}, Two{31, 1, 2026} < Two{1, 2, 2026},
                 Three{2026, 1, 31} < Three{2026, 2, 1});
}
```

```text
▶ true true true
```

**Урок:** не пишіть того, що компілятор напише без помилок. Розташуйте поля в порядку важливості.

## Кілька способів зрозуміти

- **Очікування.** Читач знає, що таке `+` для чисел. Оператор обіцяє ті самі закони: `a + b` не змінює `a`.
- **Цукор.** `a == b` — це `operator==(a, b)`; можна так і написати.
- **Терези.** `<=>` кладе обидва на шальки раз і каже: легше, рівно, важче.

## Передбачте

1. Визначено `==`. Чи працює `!=`?

*Міркування:* так, з C++20 компілятор переписує `a != b` на `!(a == b)`.

2. `Vec operator+` — методом. Чи збереться `2 + v`, якщо `Vec` створюється з числа?

*Міркування:* ні: ліворуч `int`, у нього методу немає. Вільна функція працює.

3. `a <=> b` для `double` з NaN?

*Міркування:* `partial_ordering::unordered`: ні `<`, ні `>`, ні `==`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `operator=` повертає `void` | `a = b = c` не працює | `T&` |
| `+` змінює лівий операнд | дивні помилки | параметр копією |
| Рівні за `==`, різні хеші | губляться в `unordered_map` | однакові поля в обох |
| `operator bool` без `explicit` | `a + b` збирається для дурниць | `explicit` |
| `<` порівнює не всі поля, `==` — всі | `set` викидає різні | узгодити |

## Шпаргалка

- `+=` — метод, `+` — `friend` через нього.
- `auto operator<=>(const T&) const = default;`
- `std::tie` — свій порядок.
- `explicit operator bool`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які оператори з'являться від одного рядка `auto operator<=>(const T&) const = default;`?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>

struct P {
    int a;
    double b;
    auto operator<=>(const P&) const = default;
};

int main() {
    double nan = 0.0 / 0.0;
    P x{1, nan}, y{1, 2}, z{2, nan};
    std::println("{} {} {} {}", x < y, x >= y, x == x, x < z);
}
```

### Рівень 3. Написати

**3.** `Money`: копійки цілим числом, `+`, `-`, множення на ціле, порівняння, друк `12.05`.

**4.** `Polynomial`: обчислення через `p(x)`, `+` і `*`.

### Рівень 4. Глибше

**5.** Як `m[k] = v` у `map` і `flags[0] = true` у `vector<bool>` виконують запис, якщо `[]` нічого не знає про `=`?

### Відповіді

1. Усі шість: `<`, `<=`, `>`, `>=` і, разом із ним, `==` та `!=`.

2. `false false false true`. `x` та `y` різняться полем із NaN: непорівнянні. `x == x` хибне. А `x < z` вирішило вже перше поле.

3. Один з розв'язків:

   ```cpp
   #include <compare>
   #include <cstdlib>
   #include <format>
   #include <print>

   class Money {
   public:
       constexpr explicit Money(long long cents = 0) : cents_(cents) {}
       constexpr Money& operator+=(Money o) {
           cents_ += o.cents_;
           return *this;
       }
       friend constexpr Money operator+(Money a, Money b) { return a += b; }
       friend constexpr Money operator-(Money a) { return Money(-a.cents_); }
       friend constexpr Money operator-(Money a, Money b) { return a + -b; }
       friend constexpr Money operator*(Money a, long long n) { return Money(a.cents_ * n); }
       auto operator<=>(const Money&) const = default;
       constexpr long long cents() const { return cents_; }

   private:
       long long cents_;
   };

   template <>
   struct std::formatter<Money> {
       constexpr auto parse(std::format_parse_context& ctx) { return ctx.begin(); }
       auto format(Money m, std::format_context& ctx) const {
           long long c = std::llabs(m.cents());
           return std::format_to(ctx.out(), "{}{}.{:02}", m.cents() < 0 ? "-" : "", c / 100, c % 100);
       }
   };

   int main() {
       Money price{1205};
       std::println("{} {} {}", price * 3, Money{5} - price, price > Money{1200});
   }
   ```

   ```text
   ▶ 36.15 -12.00 true
   ```
   Множити гроші на гроші не можна — і такого оператора немає.

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <vector>

   class Polynomial {
   public:
       Polynomial(std::vector<int> c) : c_(std::move(c)) {}
       int operator()(int x) const {
           int r = 0;
           for (std::size_t i = c_.size(); i-- > 0;) r = r * x + c_[i];
           return r;
       }
       friend Polynomial operator+(const Polynomial& a, const Polynomial& b) {
           std::vector<int> r(std::max(a.c_.size(), b.c_.size()));
           for (std::size_t i = 0; i < a.c_.size(); ++i) r[i] += a.c_[i];
           for (std::size_t i = 0; i < b.c_.size(); ++i) r[i] += b.c_[i];
           return {r};
       }
       friend Polynomial operator*(const Polynomial& a, const Polynomial& b) {
           if (a.c_.empty() || b.c_.empty()) return {{}};
           std::vector<int> r(a.c_.size() + b.c_.size() - 1);
           for (std::size_t i = 0; i < a.c_.size(); ++i) {
               for (std::size_t j = 0; j < b.c_.size(); ++j) r[i + j] += a.c_[i] * b.c_[j];
           }
           return {r};
       }

   private:
       std::vector<int> c_;
   };

   int main() {
       Polynomial p({1, 1}), q({-1, 1});
       std::println("{} {}", (p * q)(5), (p + q)(5));
   }
   ```

   ```text
   ▶ 24 10
   ```
   `(x + 1)(x − 1)` при `x = 5` — це 24.

5. `map::operator[]` повертає `V&`, і присвоюють уже через посилання. Для біта посилання не існує, тому `vector<bool>` повертає об'єкт-посередник зі своїм `operator=(bool)`. Звідси й пастка з `auto`.
