# C++: функції й перевантаження

Одне ім'я `print` для числа, рядка й дати — і компілятор сам вибирає. Зручно, доки вибір не здивує. Розберімо правила вибору, параметри за замовчуванням і те, що функція обіцяє своїм записом.

Пов'язані нотатки: [04-references-pointers-and-const.md](04-references-pointers-and-const.md), [10-lambdas-and-function-objects.md](10-lambdas-and-function-objects.md), [19-templates.md](19-templates.md), [[C++ — зміст]].

---

## 1. Перевантаження

```cpp
#include <print>
#include <string_view>

void show(int) { std::print("int "); }
void show(double) { std::print("double "); }
void show(std::string_view) { std::print("text "); }
void show(bool) { std::print("bool "); }

int main() {
    show(1);
    show(1.5f);
    show('a');
    show("hi");
    show(std::string_view("hi"));
    std::println("");
}
```

```text
▶ int double int bool text
```

`"hi"` потрапило в `bool`! Вказівник → `bool` — **вбудоване** перетворення, а `const char*` → `string_view` — користувацьке, тобто гірше.

Порядок переваг:

1. точний збіг (і додавання `const`);
2. підвищення: `char`, `bool` → `int`, `float` → `double`;
3. вбудовані перетворення: `int` → `double`, вказівник → `bool`;
4. користувацьке: конструктор або оператор;
5. `...`.

Двоє однаково добрих — помилка:

```cpp
void f(int, double) {}
void f(double, int) {}

int main() { f(1, 1); }
```

```text
✗ рядок 4: call to 'f' is ambiguous
  ↳ рядок 1: candidate function
  ↳ рядок 2: candidate function
```

За типом **результату** перевантажувати не можна.

## 2. Заборонити зайве

```cpp
#include <string_view>

void log(std::string_view) {}
void log(bool) = delete;

int main() {
    log("text");
}
```

```text
✗ рядок 7: call to deleted function 'log'
```

Видалена функція бере участь у виборі й, перемігши, дає помилку. Краще помилка, ніж тихий `bool`. Тут її слід видалити шаблоном, щоб не зачепити рядки, — див. задачі.

## 3. Значення за замовчуванням

```cpp
void connect(std::string_view host, int port = 80, bool secure = false);
```

- лише справа;
- пишуть **раз**, у заголовку;
- підставляє викликач, тож зміна значення потребує перезбирання всіх, хто викликає.

Виклик `connect("a", 80, true)` нічого не пояснює. Коли прапорців більше одного — структура:

```cpp
#include <print>
#include <string>

struct Options {
    int port = 80;
    bool secure = false;
    int retries = 3;
};

void connect(const std::string& host, const Options& o = {}) {
    std::println("{}:{} {} {}", host, o.port, o.secure, o.retries);
}

int main() {
    connect("a.com");
    connect("b.com", {.port = 443, .secure = true});
}
```

```text
▶ a.com:80 false 3
▶ b.com:443 true 3
```

## 4. Обіцянки

```cpp
#include <print>

[[nodiscard]] int area(int w, int h) { return w * h; }

[[deprecated("use area")]] int square(int a) { return a * a; }

[[noreturn]] void stop() { throw 1; }

int main() {
    area(2, 3);
    square(2);
    try {
        stop();
    } catch (int) {
        std::println("done");
    }
}
```

```text
⚠ рядок 10: ignoring return value of function declared with 'nodiscard' attribute [-Wunused-result]
⚠ рядок 11: 'square' is deprecated: use area [-Wdeprecated-declarations]
▶ done
```

`[[nodiscard]]` — «результат не можна викинути»: для кодів помилок і чистих функцій. `noexcept` — «не кину винятку»; див. [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md).

## 5. `inline`, `static`, простори імен

- `inline` нині означає не «встав у місце виклику» (це вирішує компілятор), а «**може бути визначена в кількох файлах**». Потрібне для функцій у заголовках.
- `static` або безіменний простір — функція лише для цього файлу.

```cpp
#include <print>

namespace {
int helper() { return 1; }
}

namespace shop::cart {
struct Item {
    int price;
};
int total(const Item& a, const Item& b) { return a.price + b.price; }
}

int main() {
    shop::cart::Item tea{3}, jam{5};
    std::println("{} {}", total(tea, jam), helper());
}
```

```text
▶ 8 1
```

`total` знайдено **без** `shop::cart::`: ім'я шукають ще й у просторах імен аргументів (ADL). Завдяки цьому працюють `std::cout << x` і `begin(v)`. Тому функції про тип кладуть поруч із типом.

## 6. Повернення

`auto` виведе тип сам; кілька значень — структура. Рекурсія та мала функція з `constexpr` можуть порахуватися ще під час компіляції:

```cpp
#include <print>

constexpr auto power(long long base, unsigned n) {
    long long result = 1;
    for (; n; n >>= 1, base *= base) {
        if (n & 1) result *= base;
    }
    return result;
}

static_assert(power(2, 10) == 1024);

int main() { std::println("{}", power(3, 20)); }
```

```text
▶ 3486784401
```

## Ключовий приклад: площа фігур

**Спосіб 1 — різні назви:** `circle_area`, `rect_area`. Узагальнений код не напишеш.

**Спосіб 2 — перевантаження:** `area(Circle)`, `area(Rect)`. Нова фігура — нова функція збоку.

**Спосіб 3 — перевантаження + шаблон,** що сумує будь-які фігури разом.

```cpp
#include <numbers>
#include <print>

struct Circle {
    double r;
};
struct Rect {
    double w, h;
};

constexpr double area(Circle c) { return std::numbers::pi * c.r * c.r; }
constexpr double area(Rect r) { return r.w * r.h; }

double total(const auto&... shapes) { return (0.0 + ... + area(shapes)); }

int main() {
    std::println("{:.2f}", total(Circle{1}, Rect{2, 3}, Rect{1, 1}));
}
```

```text
▶ 10.14
```

**Урок:** перевантаження — для **тієї самої думки** про різні типи. Різні дії мають різні назви.

## Кілька способів зрозуміти

- **Каса.** Найближча до вашого випадку працює; дві однаково близькі — черговий розводить руками.
- **Вхідний квиток.** Кожне перетворення — штраф; виграє той, у кого штраф найменший.
- **Меню.** Типове значення — «як завжди»; структура налаштувань — замовлення з уточненнями.

## Передбачте

1. `void f(int); void f(const int);` — два перевантаження?

*Міркування:* одне: `const` на копії викликача не стосується. А `int&` і `const int&` — різні.

2. `f(0)` за наявності `f(int)` і `f(char*)`?

*Міркування:* `int`. Для вказівника пишіть `nullptr`.

3. Функція в похідному класі `void f(int)`, у базовому `void f(double)`. `derived.f(1.5)`?

*Міркування:* виклик `f(int)`: ім'я в нащадку **ховає** всі однойменні з предка. `using Base::f;` поверне їх.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `f(bool)` поруч із рядками | літерали йдуть у `bool` | видалити або назвати інакше |
| Три `bool` підряд | незрозумілий виклик | структура, `enum class` |
| Функція в заголовку без `inline` | повторне визначення | `inline` |
| Не всі шляхи повертають значення | невизначена поведінка | читати `-Wreturn-type` |
| Результат помилки проігноровано | тиша | `[[nodiscard]]` |

## Шпаргалка

- Точний → підвищення → вбудоване → користувацьке.
- `= delete` — заборонити.
- `struct Options` і `{.x = …}`.
- `[[nodiscard]]`, `inline` у заголовках, безіменний простір — у `.cpp`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що вибере компілятор?

```cpp
#include <print>

void f(long) { std::print("long "); }
void f(double) { std::print("double "); }
void g(int) { std::print("int "); }
void g(unsigned char) { std::print("uchar "); }

int main() {
    f(1L);
    f(1.0f);
    g('a');
    g(true);
    std::println("");
}
```

### Рівень 2. Прокрутіть у голові

**2.** Чому друге `print` інше?

```cpp
#include <print>

struct Base {
    void f(double) { std::print("base "); }
};
struct Hidden : Base {
    void f(int) { std::print("int "); }
};
struct Fixed : Base {
    using Base::f;
    void f(int) { std::print("int "); }
};

int main() {
    Hidden{}.f(1.5);
    Fixed{}.f(1.5);
    std::println("");
}
```

### Рівень 3. Написати

**3.** Зробіть функцію `note(text)` так, щоб рядки працювали, а `bool`, число й вказівник — ні.

**4.** `clamp`, `lerp` і функція з «сильними» типами, щоб не переплутати ширину з висотою.

### Рівень 4. Глибше

**5.** Як лінкер розрізняє три функції `show`?

### Відповіді

1. `long double int int`. `char` і `bool` **підвищуються** до `int`, а до `unsigned char` — лише перетворюються. `f(1)` було б помилкою: до `long` і `double` однаково далеко.

2. Результат:

   ```text
   ⚠ рядок 15: implicit conversion from 'double' to 'int' changes value from 1.5 to 1 [-Wliteral-conversion]
   ▶ int base
   ```

   Пошук імені зупиняється в першому класі, де воно є, і лише там вибирає перевантаження. Компілятор попередив би про втрату дробу з `-Wconversion`.

3. Один з розв'язків:

   ```cpp
   #include <concepts>
   #include <print>
   #include <string>
   #include <string_view>

   void note(std::string_view text) { std::println("{}", text); }

   template <class T>
       requires(!std::convertible_to<T, std::string_view>)
   void note(T) = delete;

   int main() {
       note("text");
       note(std::string("more"));
       note(true);
   }
   ```

   ```text
   ✗ рядок 15: call to deleted function 'note'
   ```
   Помилка лише на `true`: для рядків видалений шаблон не бере участі.

4. Один з розв'язків:

   ```cpp
   #include <print>

   struct Width {
       double value;
   };
   struct Height {
       double value;
   };

   constexpr double area(Width w, Height h) { return w.value * h.value; }
   constexpr double lerp(double a, double b, double t) { return a + (b - a) * t; }
   constexpr int clamp(int x, int low, int high) { return x < low ? low : x > high ? high : x; }

   int main() {
       std::println("{} {} {}", area(Width{2}, Height{3}), lerp(10, 20, 0.25), clamp(15, 0, 10));
   }
   ```

   ```text
   ▶ 6 12.5 10
   ```
   `area(Height{3}, Width{2})` не збереться. Під час роботи обгортки не коштують нічого.

5. Компілятор вписує типи параметрів в ім'я: `_Z4showi`, `_Z4showd`. Це «перекручування імен» (mangling); розшифровує `c++filt`. Щоб функцію могли покликати з C, пишуть `extern "C"`: без типів, а отже, й без перевантаження.
