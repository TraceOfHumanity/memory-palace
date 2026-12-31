# C++: змінна кількість аргументів і передавання далі

`make_unique<User>("Ann", 30)` приймає що завгодно й віддає конструктору точнісінько те саме: копію як копію, тимчасове як тимчасове. За цим стоять два механізми — пакети параметрів і посилання, які вміють бути будь-якими.

Пов'язані нотатки: [19-templates.md](19-templates.md), [13-move-semantics.md](13-move-semantics.md), [21-concepts.md](21-concepts.md), [[C++ — зміст]].

---

## 1. Пакет і згортка

```cpp
#include <print>
#include <string>

template <class... Args>
auto sum(const Args&... args) {
    return (args + ... + 0);
}

template <class... Args>
bool all_positive(const Args&... args) {
    return ((args > 0) && ...);
}

template <class... Args>
void line(const Args&... args) {
    ((std::print("{} ", args)), ...);
    std::println("({})", sizeof...(args));
}

int main() {
    std::println("{} {} {}", sum(1, 2, 3.5), sum(), all_positive(1, -2));
    line("a", 1, true);
}
```

```text
▶ 6.5 0 false
▶ a 1 true (3)
```

`Args...` — нуль чи більше типів. Крапки після виразу розгортають його: `f(args)...` → `f(a), f(b), f(c)`.

| Згортка | Стає |
|---|---|
| `(... + args)` | `((a + b) + c)` |
| `(args + ...)` | `(a + (b + c))` |
| `(args + ... + 0)` | `(a + (b + (c + 0)))` |
| `(f(args), ...)` | викликати по черзі |

Для `-` чи ділення напрям має значення.

## 2. Голова і хвіст

```cpp
#include <print>

void show() { std::println("."); }

template <class First, class... Rest>
void show(const First& first, const Rest&... rest) {
    std::print("{}{}", first, sizeof...(rest) ? ", " : "");
    show(rest...);
}

int main() { show(1, "two", 3.5); }
```

```text
▶ 1, two, 3.5.
```

Рекурсія під час компіляції: чотири різні функції. Згортка коротша, але рекурсія гнучкіша.

## 3. Пакет і `tuple`

```cpp
#include <print>
#include <tuple>
#include <utility>

template <class... Ts>
void print_all(const std::tuple<Ts...>& t) {
    std::apply([](const auto&... xs) { (std::print("{} ", xs), ...); }, t);
    std::println("");
}

template <class Tuple, std::size_t... I>
void numbered(const Tuple& t, std::index_sequence<I...>) {
    (std::print("{}:{} ", I, std::get<I>(t)), ...);
    std::println("");
}

int main() {
    std::tuple t{1, "a", 2.5};
    print_all(t);
    numbered(t, std::make_index_sequence<3>{});
}
```

```text
▶ 1 a 2.5
▶ 0:1 1:a 2:2.5
```

`index_sequence<0, 1, 2>` — пакет чисел: спосіб пройти кортеж за номерами.

## 4. Універсальне посилання

`T&&`, де `T` **виводиться**, приймає все:

| Аргумент | `T` | `T&&` |
|---|---|---|
| lvalue `int` | `int&` | `int&` |
| `const int` | `const int&` | `const int&` |
| тимчасове | `int` | `int&&` |

Правило згортання: `&` перемагає; `&&` лишається, тільки коли обидва `&&`.

`std::string&&`, `std::vector<T>&&`, `T&&` методу класу-шаблону — **не** універсальні: там нічого не виводиться.

## 5. `std::forward`

```cpp
#include <print>
#include <string>
#include <utility>

void sink(const std::string&) { std::print("copy "); }
void sink(std::string&&) { std::print("move "); }

template <class T>
void naive(T&& x) { sink(x); }
template <class T>
void greedy(T&& x) { sink(std::move(x)); }
template <class T>
void perfect(T&& x) { sink(std::forward<T>(x)); }

int main() {
    std::string s = "text";
    naive(s);
    naive(std::string("t"));
    std::print("| ");
    perfect(s);
    perfect(std::string("t"));
    std::print("| ");
    greedy(s);
    std::println("");
}
```

```text
▶ copy copy | copy move | move
```

- `naive`: `x` має ім'я → завжди копія.
- `greedy`: обібрав **чужий** `s`, про що викликач не просив.
- `perfect`: `forward<T>` повертає те, що було.

Правило: `T&&` з виведенням → `forward`; справжнє `X&&` → `move`. Лише один раз, в останньому вживанні.

## 6. Фабрика

```cpp
#include <memory>
#include <print>
#include <string>
#include <utility>

struct User {
    std::string name;
    int age;
    User(std::string n, int a) : name(std::move(n)), age(a) {}
};

template <class T, class... Args>
std::unique_ptr<T> make(Args&&... args) {
    return std::unique_ptr<T>(new T(std::forward<Args>(args)...));
}

template <class F, class... Args>
decltype(auto) logged(const char* name, F&& f, Args&&... args) {
    std::print("[{}] ", name);
    return std::invoke(std::forward<F>(f), std::forward<Args>(args)...);
}

int& pick(int& a, int&) { return a; }

int main() {
    auto u = make<User>("Ann", 30);
    int a = 1, b = 2;
    logged("pick", pick, a, b) = 9;
    std::println("{} {} {}", u->name, u->age, a);
}
```

```text
▶ [pick] Ann 30 9
```

`decltype(auto)` повертає **точно** те, що функція: посилання лишилося посиланням. Просто `auto` зробило б копію.

## 7. Жадібний конструктор

```cpp
#include <string>
#include <utility>

class Person {
public:
    template <class T>
    explicit Person(T&& name) : name_(std::forward<T>(name)) {}

private:
    std::string name_;
};

int main() {
    Person a("Ann");
    Person b(a);
}
```

```text
✗ рядок 7: no matching constructor for initialization of 'std::string' (aka 'basic_string<char>')
```

Для змінного `a` шаблон (`Person&`) підходить краще, ніж копіювання (`const Person&`). Ліки: обмежити концептом (`requires std::convertible_to<T, std::string>`) або просто взяти `std::string` за значенням.

## Ключовий приклад: максимум багатьох

**Спосіб 1 — `std::initializer_list`.** Усі одного типу; просто.

**Спосіб 2 — рекурсія** по пакету.

**Спосіб 3 — згортка** з комою.

```cpp
#include <algorithm>
#include <print>
#include <type_traits>

template <class T>
T one(std::initializer_list<T> xs) { return std::ranges::max(xs); }

template <class T>
T two(T x) { return x; }
template <class T, class... Rest>
auto two(T x, Rest... rest) {
    auto other = two(rest...);
    return x > other ? x : other;
}

template <class First, class... Rest>
auto three(First first, Rest... rest) {
    std::common_type_t<First, Rest...> best = first;
    ((best = rest > best ? rest : best), ...);
    return best;
}

int main() { std::println("{} {} {}", one({3, 9, 4}), two(3, 9.5, 4), three(3, 9.5, 4)); }
```

```text
▶ 9 9.5 9.5
```

**Урок:** один тип — `initializer_list` чи `span`. Пакет — коли типи справді різні.

## Кілька способів зрозуміти

- **Поштар.** `forward` передає пакунок із тією самою наліпкою: «крихке» лишається крихким.
- **Гармошка.** Пакет складений; крапки розтягують його.
- **`move` — безумовно, `forward` — якщо дозволили.**

## Передбачте

1. `(args && ...)` для порожнього пакета?

*Міркування:* `true`. Для `||` — `false`, для коми — `void`, а для `+` — помилка.

2. `sizeof...(args)` — байти?

*Міркування:* ні, кількість.

3. `auto&& x : range` — що таке `auto&&`?

*Міркування:* теж універсальне посилання: підійде й до `vector<bool>`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `std::move` на `T&&` з виведенням | обкрадено викликача | `forward` |
| `forward` двічі | удруге порожньо | лише останній раз |
| `forward(x)` без `<T>` | не збереться | `forward<T>(x)` |
| Повернути `auto` з обгортки | втрачено посилання | `decltype(auto)` |
| Пакет там, де досить `span` | роздутий код | `initializer_list`, `span` |

## Шпаргалка

- `template <class... Args> f(Args&&... args)` → `g(std::forward<Args>(args)...)`.
- `(дія(args), ...)`, `(args && ...)`.
- `std::apply` — кортеж у аргументи.
- `make_index_sequence<N>`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки аргументів мають цей тип? `count_of<int>(1, 2.0, 3)`.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>

template <class... A>
auto left(A... a) { return (... - a); }
template <class... A>
auto right(A... a) { return (a - ...); }

int main() { std::println("{} {}", left(10, 3, 2), right(10, 3, 2)); }
```

### Рівень 3. Написати

**3.** `join(separator, args...)` для різних типів.

**4.** Декоратор `timed(f)`, що зберігає аргументи й результат, навіть `void`.

### Рівень 4. Глибше

**5.** Чого `forward` передати не вміє?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <print>
   #include <type_traits>

   template <class T, class... Args>
   constexpr std::size_t count_of(const Args&...) {
       return (std::size_t{0} + ... + std::is_same_v<T, Args>);
   }

   int main() { std::println("{} {}", count_of<int>(1, 2.0, 3), count_of<char>()); }
   ```

   ```text
   ▶ 2 0
   ```

2. `5 9`. `(10 − 3) − 2` і `10 − (3 − 2)`.

3. Один з розв'язків:

   ```cpp
   #include <format>
   #include <print>
   #include <string>
   #include <string_view>

   template <class First, class... Rest>
   std::string join(std::string_view separator, const First& first, const Rest&... rest) {
       std::string out = std::format("{}", first);
       ((out += separator, out += std::format("{}", rest)), ...);
       return out;
   }

   int main() { std::println("{}", join(" | ", 1, "two", 3.5, 'c')); }
   ```

   ```text
   ▶ 1 | two | 3.5 | c
   ```
   Кома всередині дужок — «спершу роздільник, потім значення».

4. Один з розв'язків:

   ```cpp
   #include <chrono>
   #include <functional>
   #include <print>
   #include <utility>

   template <class F>
   auto timed(F f) {
       return [f = std::move(f)]<class... Args>(Args&&... args) -> decltype(auto) {
           struct Report {
               std::chrono::steady_clock::time_point start = std::chrono::steady_clock::now();
               ~Report() {
                   auto spent = std::chrono::steady_clock::now() - start;
                   std::print("[ok {}] ", spent.count() >= 0);
               }
           } report;
           return std::invoke(f, std::forward<Args>(args)...);
       };
   }

   int main() {
       auto add = timed([](int a, int b) { return a + b; });
       auto hello = timed([] { std::print("hello "); });
       int sum = add(2, 3);
       hello();
       std::println("{}", sum);
   }
   ```

   ```text
   ▶ [ok true] hello [ok true] 5
   ```
   Друк у деструкторі позбавляє від окремої гілки для `void`.

5. Фігурних списків (`f({1, 2})` — тип не виводиться), `0` і `NULL` як порожній вказівник (стають `int`), імені перевантаженої функції (яку саме?), бітових полів. Тому `emplace_back({1, 2})` не працює, а `push_back({1, 2})` — так.
