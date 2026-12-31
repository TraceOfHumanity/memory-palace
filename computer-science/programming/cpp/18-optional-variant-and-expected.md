# C++: `optional`, `variant`, `expected`

Скільки значень має тип, стільки й станів програми. `bool found; User user;` — чотири комбінації, з яких дві безглузді. Ці три типи прибирають безглузді: «є або немає», «одне з кількох», «результат або помилка».

Пов'язані нотатки: [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md), [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md), [04-references-pointers-and-const.md](04-references-pointers-and-const.md), [[C++ — зміст]].

---

## 1. `optional`

```cpp
#include <optional>
#include <print>
#include <string>
#include <string_view>

std::optional<int> digit(char c) {
    if (c < '0' || c > '9') return std::nullopt;
    return c - '0';
}

int main() {
    auto d = digit('7');
    if (d) std::println("{}", *d);
    std::println("{} {}", digit('x').value_or(-1), digit('5') == 5);
    std::println("{}", digit('4').transform([](int x) { return x * x; }).value_or(0));
    try {
        std::println("{}", digit('x').value());
    } catch (const std::bad_optional_access&) {
        std::println("empty");
    }
}
```

```text
▶ 7
▶ -1 true
▶ 16
▶ empty
```

- Значення лежить **усередині**, без купи.
- `*d` не перевіряє, порожній — невизначена поведінка. `value()` кидає.
- `value_or`, `transform` (застосувати), `and_then` (застосувати те, що теж дає `optional`), `or_else`.

Пастка: `optional<bool>`. `if (flag)` питає «чи є», а не «чи істина».

## 2. `variant`

```cpp
#include <print>
#include <string>
#include <variant>
#include <vector>

template <class... Ts>
struct Overloaded : Ts... {
    using Ts::operator()...;
};

using Value = std::variant<std::monostate, int, double, std::string>;

std::string describe(const Value& v) {
    return std::visit(Overloaded{
                          [](std::monostate) { return std::string("nothing"); },
                          [](int i) { return "int " + std::to_string(i); },
                          [](double) { return std::string("double"); },
                          [](const std::string& s) { return "text " + s; },
                      },
                      v);
}

int main() {
    std::vector<Value> values{{}, 5, 2.5, "tea"};
    for (const auto& v : values) std::print("{}; ", describe(v));
    Value v = 7;
    if (auto* i = std::get_if<int>(&v)) std::println("{} {}", *i, v.index());
    try {
        (void)std::get<std::string>(v);
    } catch (const std::bad_variant_access&) {
        std::println("not a string");
    }
}
```

```text
▶ nothing; int 5; double; text tea; 7 1
▶ not a string
```

Це `union`, який **пам'ятає**, що в ньому. Забудете випадок у `visit` — не збереться. Саме цим він кращий за низку `if` і за `union` з C.

`Overloaded` — три рядки, що збирають лямбди в один об'єкт із кількома `operator()`. Розмір — найбільший варіант плюс номер.

## 3. `expected`

```cpp
#include <charconv>
#include <expected>
#include <print>
#include <string>
#include <string_view>
#include <system_error>

enum class ParseError { empty, not_a_number, out_of_range };

std::expected<int, ParseError> parse(std::string_view s) {
    if (s.empty()) return std::unexpected(ParseError::empty);
    int value = 0;
    auto [end, error] = std::from_chars(s.data(), s.data() + s.size(), value);
    if (error == std::errc::result_out_of_range) return std::unexpected(ParseError::out_of_range);
    if (error != std::errc{} || end != s.data() + s.size()) return std::unexpected(ParseError::not_a_number);
    return value;
}

std::expected<int, ParseError> positive(int x) {
    if (x <= 0) return std::unexpected(ParseError::out_of_range);
    return x;
}

int main() {
    for (std::string_view s : {"42", "", "4x", "99999999999", "-3"}) {
        auto r = parse(s).and_then(positive).transform([](int x) { return x * 2; });
        if (r) std::print("{} ", *r);
        else std::print("error{} ", static_cast<int>(r.error()));
    }
    std::println("");
}
```

```text
▶ 84 error0 error1 error2 error2
```

`optional` каже «немає», `expected` — **чому**. Ланцюжок зупиняється на першій помилці.

## 4. Що коли

| Ситуація | Беріть |
|---|---|
| не знайдено — це нормально | `optional` або `T*` |
| помилка очікувана, викликач вирішить | `expected` |
| помилка рідкісна, вирішують далеко | виняток |
| помилка програміста | `assert`, контракт |
| одне з кількох | `variant` |

## 5. `any`

`std::any` тримає **будь-що**, перевірка — лише під час роботи. Майже завжди краще `variant`: набір відомий.

## 6. Стани в типах

```cpp
#include <print>
#include <string>
#include <variant>

template <class... Ts>
struct Overloaded : Ts... {
    using Ts::operator()...;
};

struct Idle {};
struct Loading {
    int percent;
};
struct Ready {
    std::string text;
};
struct Failed {
    std::string reason;
};
using State = std::variant<Idle, Loading, Ready, Failed>;

struct Start {};
struct Progress {
    int percent;
};
struct Done {
    std::string text;
};
using Event = std::variant<Start, Progress, Done>;

State next(const State& state, const Event& event) {
    return std::visit(Overloaded{
                          [](const Idle&, const Start&) -> State { return Loading{0}; },
                          [](const Loading&, const Progress& p) -> State { return Loading{p.percent}; },
                          [](const Loading&, const Done& d) -> State { return Ready{d.text}; },
                          [](const auto&, const auto&) -> State { return Failed{"unexpected event"}; },
                      },
                      state, event);
}

int main() {
    State s = Idle{};
    for (const Event& e : {Event{Start{}}, Event{Progress{50}}, Event{Done{"page"}}}) s = next(s, e);
    std::println("{}", std::get<Ready>(s).text);
    s = next(s, Start{});
    std::println("{}", std::get<Failed>(s).reason);
}
```

```text
▶ page
▶ unexpected event
```

«Готово, але без тексту» чи «завантажується, і вже є помилка» записати неможливо. `visit` із двома аргументами вибирає за парою.

## Ключовий приклад: дерево виразу

Обчислити `(1 + 2) * 4`; ділення на нуль — помилка.

**Спосіб 1 — класи з `virtual eval()`.** Нова дія (надрукувати, спростити) — правка всіх класів.

**Спосіб 2 — `struct` із полем `kind` і `switch`.** Поля, що не мають змісту для цього виду.

**Спосіб 3 — `variant` вузлів.** Кожен вузол має рівно свої поля; нова дія — нова функція.

```cpp
#include <expected>
#include <memory>
#include <print>
#include <string>
#include <variant>

struct Expr;
using Ptr = std::unique_ptr<Expr>;

struct Number {
    double value;
};
struct Binary {
    char op;
    Ptr left, right;
};
struct Expr {
    std::variant<Number, Binary> node;
};

Ptr num(double v) { return std::make_unique<Expr>(Number{v}); }
Ptr bin(char op, Ptr l, Ptr r) { return std::make_unique<Expr>(Binary{op, std::move(l), std::move(r)}); }

std::expected<double, std::string> eval(const Expr& e) {
    if (auto* n = std::get_if<Number>(&e.node)) return n->value;
    const auto& b = std::get<Binary>(e.node);
    auto l = eval(*b.left);
    if (!l) return l;
    auto r = eval(*b.right);
    if (!r) return r;
    switch (b.op) {
        case '+': return *l + *r;
        case '*': return *l * *r;
        case '/':
            if (*r == 0) return std::unexpected("division by zero");
            return *l / *r;
        default: return std::unexpected("unknown operator");
    }
}

std::string show(const Expr& e) {
    if (auto* n = std::get_if<Number>(&e.node)) return std::format("{}", n->value);
    const auto& b = std::get<Binary>(e.node);
    return "(" + show(*b.left) + b.op + show(*b.right) + ")";
}

int main() {
    auto good = bin('*', bin('+', num(1), num(2)), num(4));
    auto bad = bin('/', num(1), bin('+', num(0), num(0)));
    std::println("{} = {}", show(*good), eval(*good).value());
    std::println("{}: {}", show(*bad), eval(*bad).error());
}
```

```text
▶ ((1+2)*4) = 12
▶ (1/(0+0)): division by zero
```

`variant` не може містити самого себе — розмір був би нескінченним, тому рекурсія йде через вказівник.

**Урок:** змоделюйте дані так, щоб дурний стан не можна було записати. Половина перевірок зникне.

## Кілька способів зрозуміти

- **Поштова скринька.** `optional` — може бути порожня. `expected` — або лист, або повідомлення, чому не доставлено.
- **Рубильник.** `variant` — рівно одне положення.
- **Алгебра.** `struct` множить кількість станів, `variant` — додає.

## Передбачте

1. `std::optional<int> x = 0; if (x)`?

*Міркування:* істина: значення **є**, і це нуль.

2. `std::variant<int, double> v = 'a';`

*Міркування:* `int`: 97. Символ підвищується до `int`.

3. `std::variant<bool, std::string> v = "text";`

*Міркування:* з C++20 — рядок; раніше виходило `bool`!

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `*opt` без перевірки | невизначена поведінка | `if`, `value()`, `value_or` |
| `value_or(важке())` | обчислюється завжди | `or_else([] {…})` |
| `optional<T*>` | два різні «немає» | `T*` |
| `expected` проігноровано | помилка зникла | `[[nodiscard]]` на функції |
| `auto` в `visit` «для решти» | новий варіант мовчки туди | перелічити всі |

## Шпаргалка

- `optional`: `value_or`, `transform`, `and_then`.
- `variant`: `visit(Overloaded{…}, v)`, `get_if`, `holds_alternative`.
- `expected`: `return std::unexpected(e);`, `r.error()`.
- Рекурсія — через `unique_ptr`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```cpp
#include <optional>
#include <print>

int main() {
    std::optional<int> a, b = 3;
    std::println("{} {} {}", a < b, a.value_or(1) + *b, a == std::nullopt);
    b.reset();
    std::println("{}", a == b);
}
```

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів викличеться `load`?

```cpp
#include <optional>
#include <print>

int calls = 0;
int load() {
    ++calls;
    return 5;
}

int main() {
    std::optional<int> x = 1;
    (void)x.value_or(load());
    (void)x.or_else([]() -> std::optional<int> { return load(); });
    std::println("{}", calls);
}
```

### Рівень 3. Написати

**3.** Розберіть `key=value` з номером рядка в помилці; зупиніться на першій.

**4.** Зберіть вектор `expected` в один `expected<vector>`: усі значення або перша помилка.

### Рівень 4. Глибше

**5.** Що таке `valueless_by_exception`?

### Відповіді

1. Результат:

   ```text
   ▶ true 4 true
   ▶ true
   ```

   Порожній менший за будь-яке значення; двоє порожніх рівні.

2. `1`. Аргумент `value_or` обчислюється до виклику, навіть якщо не потрібен; лямбда в `or_else` — лише для порожнього.

3. Один з розв'язків:

   ```cpp
   #include <expected>
   #include <map>
   #include <print>
   #include <sstream>
   #include <string>

   struct Error {
       int line;
       std::string text;
   };
   using Config = std::map<std::string, std::string>;

   std::expected<Config, Error> parse(const std::string& source) {
       Config config;
       std::istringstream in(source);
       std::string line;
       for (int n = 1; std::getline(in, line); ++n) {
           if (line.empty() || line[0] == '#') continue;
           auto eq = line.find('=');
           if (eq == line.npos) return std::unexpected(Error{n, "missing ="});
           if (eq == 0) return std::unexpected(Error{n, "empty key"});
           config[line.substr(0, eq)] = line.substr(eq + 1);
       }
       return config;
   }

   int main() {
       std::println("{}", parse("# c\nport=80\n\nhost=a=b\n").value());
       auto bad = parse("a=1\noops\n");
       std::println("{}: {}", bad.error().line, bad.error().text);
   }
   ```

   ```text
   ▶ {"host": "a=b", "port": "80"}
   ▶ 2: missing =
   ```

4. Один з розв'язків:

   ```cpp
   #include <expected>
   #include <print>
   #include <string>
   #include <vector>

   template <class T, class E>
   std::expected<std::vector<T>, E> collect(std::vector<std::expected<T, E>> items) {
       std::vector<T> out;
       out.reserve(items.size());
       for (auto& item : items) {
           if (!item) return std::unexpected(std::move(item.error()));
           out.push_back(std::move(*item));
       }
       return out;
   }

   int main() {
       using R = std::expected<int, std::string>;
       std::println("{}", collect(std::vector<R>{1, 2, 3}).value());
       std::println("{}", collect(std::vector<R>{1, std::unexpected("second"), std::unexpected("third")}).error());
   }
   ```

   ```text
   ▶ [1, 2, 3]
   ▶ second
   ```

5. `variant` міняє тип значення: старе знищено, нове створюють на його місці. Якщо конструктор кинув виняток, нема ні старого, ні нового. Стан рідкісний; `visit` тоді кидає `bad_variant_access`. Переміщення без винятків його унеможливлює.
