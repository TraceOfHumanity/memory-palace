# C++: концепти

Шаблон без вимог приймає все, а скаржиться зсередини, на сто рядків. Концепт записує вимогу в підпис: «сюди — лише те, що можна впорядкувати». Помилка стає одним реченням, а перевантаження — вибором за властивістю.

Пов'язані нотатки: [19-templates.md](19-templates.md), [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md), [30-ranges-and-views.md](30-ranges-and-views.md), [[C++ — зміст]].

---

## 1. Чотири записи

```cpp
#include <concepts>
#include <print>

template <class T>
    requires std::integral<T>
T a(T x) { return x + 1; }

template <std::integral T>
T b(T x) { return x + 1; }

template <class T>
T c(T x) requires std::integral<T> { return x + 1; }

auto d(std::integral auto x) { return x + 1; }

int main() { std::println("{} {} {} {}", a(1), b(1), c(1), d(1)); }
```

```text
▶ 2 2 2 2
```

Те саме чотири рази. Коротка вимога — другий або четвертий, складена — перший.

```cpp
#include <concepts>

auto half(std::integral auto x) { return x / 2; }

int main() { half(2.5); }
```

```text
✗ рядок 5: no matching function for call to 'half'
  ↳ рядок 3: candidate template ignored: constraints not satisfied [with x:auto = double]
  ↳ рядок 3: because 'double' does not satisfy 'integral'
```

## 2. Свій концепт

```cpp
#include <concepts>
#include <print>
#include <string>
#include <vector>

template <class T>
concept Shape = requires(const T& s, double k) {
    { s.area() } -> std::convertible_to<double>;
    { s.scaled(k) } -> std::same_as<T>;
    typename T::Unit;
    requires sizeof(T) <= 64;
};

struct Square {
    using Unit = int;
    double a;
    double area() const { return a * a; }
    Square scaled(double k) const { return {a * k}; }
};

static_assert(Shape<Square>);
static_assert(!Shape<std::string>);

double doubled_area(const Shape auto& s) { return s.scaled(2).area(); }

int main() { std::println("{}", doubled_area(Square{3})); }
```

```text
▶ 36
```

У `requires { … }`:

| Рядок | Вимога |
|---|---|
| `s.area();` | вираз компілюється |
| `{ s.area() } -> C;` | і його тип задовольняє `C` |
| `{ f() } noexcept;` | і не кидає |
| `typename T::Unit;` | є такий тип |
| `requires умова;` | умова істинна |

Вираз лише **перевіряють**, а не виконують.

`static_assert(Shape<Square>)` поруч із класом — тест: зламали інтерфейс, дізналися відразу.

## 3. Вибір найточнішого

```cpp
#include <iterator>
#include <list>
#include <print>
#include <vector>

template <std::input_iterator It>
void jump(It& it, int n) {
    while (n--) ++it;
    std::print("step by step ");
}

template <std::random_access_iterator It>
void jump(It& it, int n) {
    it += n;
    std::print("at once ");
}

int main() {
    std::vector v{1, 2, 3, 4};
    std::list l{1, 2, 3, 4};
    auto a = v.begin();
    auto b = l.begin();
    jump(a, 2);
    jump(b, 2);
    std::println("{} {}", *a, *b);
}
```

```text
▶ at once step by step 3 3
```

`random_access_iterator` містить у собі `input_iterator`, тож він **вужчий** і перемагає. Компілятор порівнює саме концепти, з'єднані `&&` і `||`; довільні `requires sizeof(T) > 4` він не впорядковує.

## 4. Готові

| Заголовок | Концепти |
|---|---|
| `<concepts>` | `integral`, `floating_point`, `same_as`, `derived_from`, `convertible_to`, `copyable`, `movable`, `regular`, `totally_ordered`, `invocable`, `predicate` |
| `<iterator>` | `input_iterator`, `forward_iterator`, `random_access_iterator`, `contiguous_iterator` |
| `<ranges>` | `range`, `sized_range`, `view`, `random_access_range` |

`regular` — «поводиться, як `int`»: створюється порожнім, копіюється, порівнюється. Добра ціль для своїх типів.

## 5. Методи з умовою

```cpp
#include <concepts>
#include <print>
#include <vector>

template <class T>
class Bag {
public:
    void add(T x) { items_.push_back(std::move(x)); }
    T total() const
        requires requires(T a, T b) { a + b; }
    {
        T sum{};
        for (const T& x : items_) sum = sum + x;
        return sum;
    }

private:
    std::vector<T> items_;
};

struct Opaque {};

template <class T>
constexpr bool can_total = requires(const Bag<T>& b) { b.total(); };

int main() {
    Bag<int> b;
    b.add(2);
    b.add(3);
    std::println("{} {} {}", b.total(), can_total<int>, can_total<Opaque>);
}
```

```text
▶ 5 true false
```

`requires requires` — не описка: перше — умова, друге — вираз, що її обчислює.

## 6. Синтаксис і зміст

Концепт перевіряє **форму**. `totally_ordered` не дізнається, чи ваш `<` справді порядок. Це лишається обіцянкою автора, яку перевіряють тестами.

Тому концепт із одним методом (`HasSize`) слабкий. Добрий описує поняття: «діапазон», «число», «сховище».

## 7. Як було

`std::enable_if` і SFINAE («невдала підстановка — не помилка»): шаблон, що не склався, мовчки зникає зі списку. Читати вміти треба, писати — ні:

```cpp
template <class T, std::enable_if_t<std::is_integral_v<T>, int> = 0>
T half(T x);
```

## Ключовий приклад: друк будь-чого

Число — як є, контейнер — у дужках, решта — через `name()`.

**Спосіб 1 — перевантаження на кожен тип.** Нескінченний список.

**Спосіб 2 — `if constexpr`** з перевірками. Усе в одному місці, закрито для розширення.

**Спосіб 3 — перевантаження з концептами.** Кожен випадок окремо; новий додають збоку.

```cpp
#include <concepts>
#include <print>
#include <ranges>
#include <string>
#include <vector>

template <class T>
concept Number = std::integral<T> || std::floating_point<T>;

template <class T>
concept Named = requires(const T& t) {
    { t.name() } -> std::convertible_to<std::string>;
};

std::string show(const Number auto& x) { return std::format("{}", x); }
std::string show(const Named auto& x) { return x.name(); }
std::string show(const std::ranges::range auto& r);
std::string show(const std::ranges::range auto& r) {
    std::string out = "[";
    for (const auto& x : r) out += show(x) + " ";
    if (out.size() > 1) out.pop_back();
    return out + "]";
}

struct User {
    std::string name() const { return "Ann"; }
};

int main() {
    std::println("{} {} {}", show(5), show(std::vector<std::vector<int>>{{1, 2}, {}}), show(std::vector<User>(2)));
}
```

```text
▶ 5 [[1 2] []] [Ann Ann]
```

**Урок:** вимога — частина інтерфейсу. Напишіть її в підписі, а не в коментарі й не в тексті помилки.

## Кілька способів зрозуміти

- **Вимоги до вакансії.** «Права категорії B» замість «ось 20 прізвищ, які підходять».
- **Інтерфейс без успадкування.** Тип нічого не оголошує — просто відповідає.
- **Тип для типів.** `int x` обмежує значення, `integral T` — типи.

## Передбачте

1. `void f(std::integral auto a, std::integral auto b)` — чи однакові типи?

*Міркування:* не обов'язково: `f(1, 2L)` годиться. Однакові — `template <std::integral T> void f(T a, T b)`.

2. `std::integral<bool>`?

*Міркування:* істина, `char` — теж. Не хочете — виключіть явно.

3. Чи сповільнює концепт програму?

*Міркування:* ні: усе вирішено до запуску.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `{ x.size() } -> std::size_t` | синтаксична помилка | `-> std::convertible_to<std::size_t>` |
| `x == y;` без перевірки типу | підійде й дивний результат | `{ x == y } -> std::convertible_to<bool>` |
| `requires { sizeof(T) > 4; }` | завжди істина: вираз лише компілюється | `requires requires sizeof(T) > 4` → `requires (sizeof(T) > 4)` |
| Вимагати більше, ніж треба | добрі типи відкинуто | лише те, що вживаєте |
| Концепт на один метод | випадкові збіги | поняття цілком |

## Шпаргалка

- `template <Concept T>`, `Concept auto x`.
- `concept C = requires(T t) { { вираз } -> Concept; };`
- `static_assert(C<MyType>);`
- Вужчий концепт перемагає.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Середнє лише для чисел, результат — `double`.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <concepts>
#include <print>

void f(auto) { std::print("any "); }
void f(std::integral auto) { std::print("integral "); }
void f(std::signed_integral auto) { std::print("signed "); }

int main() {
    f(1);
    f(1u);
    f(1.0);
    f('a');
    std::println("");
}
```

### Рівень 3. Написати

**3.** Концепт `Storage` і функція, що працює з будь-яким сховищем; два різні сховища.

**4.** Обмежте жадібний конструктор із [20-variadics-and-perfect-forwarding.md](20-variadics-and-perfect-forwarding.md).

### Рівень 4. Глибше

**5.** Чим концепт відрізняється від інтерфейсу з віртуальними функціями?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <concepts>
   #include <print>
   #include <vector>

   template <class T>
       requires std::integral<T> || std::floating_point<T>
   double mean(const std::vector<T>& v) {
       double sum = 0;
       for (T x : v) sum += static_cast<double>(x);
       return v.empty() ? 0 : sum / static_cast<double>(v.size());
   }

   int main() { std::println("{} {}", mean(std::vector{1, 2}), mean(std::vector{0.5f})); }
   ```

   ```text
   ▶ 1.5 0.5
   ```

2. `signed integral any signed`. `signed_integral` вужчий за `integral`. Чи `char` знаковий — залежить від платформи: на macOS і x86 — так, на Linux ARM — ні.

3. Один з розв'язків:

   ```cpp
   #include <concepts>
   #include <map>
   #include <optional>
   #include <print>
   #include <string>
   #include <utility>
   #include <vector>

   template <class S>
   concept Storage = requires(S s, const S& cs, std::string k, std::string v) {
       { s.put(k, v) } -> std::same_as<void>;
       { cs.get(k) } -> std::same_as<std::optional<std::string>>;
   };

   class MapStorage {
   public:
       void put(std::string k, std::string v) { data_[std::move(k)] = std::move(v); }
       std::optional<std::string> get(const std::string& k) const {
           auto it = data_.find(k);
           return it == data_.end() ? std::nullopt : std::optional(it->second);
       }

   private:
       std::map<std::string, std::string> data_;
   };

   class LogStorage {
   public:
       void put(std::string k, std::string v) { log_.emplace_back(std::move(k), std::move(v)); }
       std::optional<std::string> get(const std::string& k) const {
           for (auto it = log_.rbegin(); it != log_.rend(); ++it) {
               if (it->first == k) return it->second;
           }
           return std::nullopt;
       }

   private:
       std::vector<std::pair<std::string, std::string>> log_;
   };

   std::string twice(Storage auto storage) {
       storage.put("k", "1");
       storage.put("k", "2");
       return storage.get("k").value_or("-") + storage.get("x").value_or("-");
   }

   int main() { std::println("{} {}", twice(MapStorage{}), twice(LogStorage{})); }
   ```

   ```text
   ▶ 2- 2-
   ```

4. Один з розв'язків:

   ```cpp
   #include <concepts>
   #include <print>
   #include <string>
   #include <utility>

   class Person {
   public:
       template <class T>
           requires std::constructible_from<std::string, T> && (!std::same_as<std::remove_cvref_t<T>, Person>)
       explicit Person(T&& name) : name_(std::forward<T>(name)) {}
       const std::string& name() const { return name_; }

   private:
       std::string name_;
   };

   int main() {
       Person a("Ann");
       Person b(a);
       std::println("{} {}", b.name(), std::constructible_from<Person, int>);
   }
   ```

   ```text
   ▶ Ann false
   ```

5. Інтерфейс — під час роботи: різні об'єкти в одному списку, виклик через таблицю, тип мусить успадкувати. Концепт — під час компіляції: нічого не коштує, тип про нього не знає, але `vector<Storage>` неможливий. Поєднати обидва дозволяє стирання типу, [33-type-erasure-and-polymorphism.md](33-type-erasure-and-polymorphism.md).
