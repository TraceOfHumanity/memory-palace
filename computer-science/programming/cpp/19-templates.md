# C++: шаблони

Шаблон — не функція, а рецепт функції. Код з'являється, коли компілятор бачить конкретний тип. Звідси все дивне: чому шаблони живуть у заголовках, чому помилка вилазить на сто рядків і чому `vector<int>` та `vector<double>` — зовсім різні класи.

Пов'язані нотатки: [20-variadics-and-perfect-forwarding.md](20-variadics-and-perfect-forwarding.md), [21-concepts.md](21-concepts.md), [22-constexpr-and-compile-time.md](22-constexpr-and-compile-time.md), [[C++ — зміст]].

---

## 1. Функції

```cpp
#include <print>
#include <string>

template <class T>
T largest(T a, T b) {
    return a < b ? b : a;
}

int main() {
    std::println("{} {} {}", largest(2, 5), largest(1.5, 0.5), largest<std::string>("b", "a"));
    std::println("{}", largest<double>(1, 2.5));
}
```

```text
▶ 5 1.5 b
▶ 2.5
```

Для кожного `T` компілятор створює окрему функцію — **інстанціювання**. Тип виводиться з аргументів; `largest(1, 2.5)` не збереться: `T` — `int` чи `double`?

```cpp
template <class T>
T largest(T a, T b) {
    return a < b ? b : a;
}

struct Point {
    int x, y;
};

int main() {
    largest(1, 2.5);
    largest(Point{}, Point{});
}
```

```text
✗ рядок 11: no matching function for call to 'largest'
✗ рядок 3: invalid operands to binary expression ('Point' and 'Point')
```

Друга помилка виникає **всередині** шаблону: про вимогу `<` підпис мовчить. Це виправляють концепти, [21-concepts.md](21-concepts.md).

## 2. Класи

```cpp
#include <cstddef>
#include <print>
#include <stdexcept>
#include <vector>

template <class T, std::size_t Limit = 16>
class Stack {
public:
    void push(T value) {
        if (data_.size() == Limit) throw std::length_error("full");
        data_.push_back(std::move(value));
    }
    T pop() {
        if (data_.empty()) throw std::out_of_range("empty");
        T top = std::move(data_.back());
        data_.pop_back();
        return top;
    }
    std::size_t size() const { return data_.size(); }

private:
    std::vector<T> data_;
};

int main() {
    Stack<int, 2> s;
    s.push(1);
    s.push(2);
    try {
        s.push(3);
    } catch (const std::length_error& e) {
        std::println("{} {}", e.what(), s.pop());
    }
}
```

```text
▶ full 2
```

- Параметром може бути й **число**, відоме під час компіляції.
- `Stack<int, 2>` і `Stack<int, 3>` — різні типи.
- Методи створюються, лише якщо їх викликають: `Stack<T>` для типу без `<` працює, доки ніхто не попросить порівняння.

## 3. Виведення для класів

`std::vector v{1, 2, 3};` — `vector<int>`. Компілятор дивиться на конструктори. Своє правило — підказка виведення:

```cpp
#include <print>
#include <string>
#include <type_traits>
#include <utility>

template <class T>
struct Box {
    T value;
    explicit Box(T v) : value(std::move(v)) {}
};
Box(const char*) -> Box<std::string>;

int main() {
    Box a{5};
    Box b{"text"};
    std::println("{} {}", std::is_same_v<decltype(a), Box<int>>, b.value.size());
}
```

```text
▶ true 4
```

## 4. Спеціалізація

Інша реалізація для певного типу:

```cpp
#include <print>
#include <string>
#include <vector>

template <class T>
struct Name {
    static std::string get() { return "?"; }
};
template <>
struct Name<int> {
    static std::string get() { return "int"; }
};
template <class T>
struct Name<std::vector<T>> {
    static std::string get() { return "list of " + Name<T>::get(); }
};
template <class T>
struct Name<T*> {
    static std::string get() { return "pointer to " + Name<T>::get(); }
};

int main() { std::println("{} | {} | {}", Name<std::vector<int*>>::get(), Name<int>::get(), Name<char>::get()); }
```

```text
▶ list of pointer to int | int | ?
```

`Name<int>` — повна, `Name<vector<T>>` — **часткова**: зразок, з якого дістають `T`. Функції частково не спеціалізують: для них є перевантаження.

## 5. `if constexpr`

```cpp
#include <print>
#include <string>
#include <type_traits>

template <class T>
std::string text(const T& x) {
    if constexpr (std::is_same_v<T, bool>) return x ? "yes" : "no";
    else if constexpr (std::is_arithmetic_v<T>) return std::to_string(x);
    else if constexpr (requires { x.name; }) return x.name;
    else return std::string(x);
}

struct User {
    std::string name;
};

int main() { std::println("{} {} {} {}", text(true), text(5), text(User{"Ann"}), text("raw")); }
```

```text
▶ yes 5 Ann raw
```

Непотрібні гілки **не компілюються** для цього типу, тож `x.name` для числа не помилка. Замінив більшість спеціалізацій.

## 6. `typename` і `this->`

```cpp
#include <print>
#include <vector>

template <class C>
typename C::value_type sum(const C& c) {
    typename C::value_type total{};
    for (const auto& x : c) total += x;
    return total;
}

template <class T>
struct Base {
    int id = 7;
};
template <class T>
struct Derived : Base<T> {
    int get() const { return this->id; }
};

int main() { std::println("{} {}", sum(std::vector{1, 2, 3}), Derived<int>{}.get()); }
```

```text
▶ 6 7
```

- `C::value_type` залежить від `C`, і компілятор не знає, тип це чи поле. `typename` каже: тип.
- Ім'я з бази, що залежить від `T`, шукають лише через `this->`: доки `T` невідомий, база невідома.

## 7. Чому в заголовку

Щоб створити `Stack<User>`, компілятор мусить бачити тіло. Тіло в `.cpp` — помилка лінкера. Виняток — явне інстанціювання: `template class Stack<int>;` у `.cpp` і `extern template class Stack<int>;` у заголовку. Так прискорюють збирання.

## 8. CRTP

Базовий клас, що знає нащадка: спільний код без віртуальних викликів.

```cpp
#include <print>

template <class Self>
struct Printable {
    void print() const { std::println("<{}>", static_cast<const Self&>(*this).text()); }
};
struct Tea : Printable<Tea> {
    const char* text() const { return "tea"; }
};

struct Modern {
    void print(this const auto& self) { std::println("<{}>", self.text()); }
};
struct Jam : Modern {
    const char* text() const { return "jam"; }
};

int main() {
    Tea{}.print();
    Jam{}.print();
}
```

```text
▶ <tea>
▶ <jam>
```

Явний `this` з C++23 дає те саме простіше.

## Ключовий приклад: сума будь-чого

**Спосіб 1 — макрос.** Без типів, без меж.

**Спосіб 2 — перевантаження на кожен тип.** Повторення.

**Спосіб 3 — шаблон** із типом результату й початковим значенням.

```cpp
#include <print>
#include <string>
#include <vector>

#define ADD(a, b) a + b

int add(int a, int b) { return a + b; }
double add(double a, double b) { return a + b; }

template <class Range, class T>
T add_all(const Range& range, T total) {
    for (const auto& x : range) total = std::move(total) + x;
    return total;
}

int main() {
    std::println("{} {}", ADD(1, 2) * 10, add(1, 2) * 10);
    std::println("{} {}", add_all(std::vector{1.5, 2.5}, 0.0), add_all(std::vector<std::string>{"a", "b"}, std::string{}));
}
```

```text
▶ 21 30
▶ 4 ab
```

**Урок:** шаблон — це макрос, який знає про типи. Перший рядок показує, чого не знає макрос.

## Кілька способів зрозуміти

- **Форма для печива.** Сама не їстівна; тісто — тип.
- **Качиний тест під час компіляції.** Уміє `<` — годиться. Не вміє — помилка, а не виняток посеред ночі.
- **Функція від типів.** `vector` бере тип і повертає тип.

## Передбачте

1. `template <class T> void f(T);` і `const int x; f(x)`. Який `T`?

*Міркування:* `int`: за значенням `const` і `&` відкидаються, як в `auto`.

2. `static int n;` усередині шаблонної функції — одна на всіх?

*Міркування:* окрема для кожного `T`.

3. `f<T>` і звичайна `f(int)`; виклик `f(1)`?

*Міркування:* звичайна: за однакового збігу вона має перевагу.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Тіло шаблону в `.cpp` | `undefined symbol` | заголовок |
| Забутий `typename` | дивна синтаксична помилка | `typename C::type` |
| Спеціалізація функції | не бере участі у виборі | перевантаження |
| Двадцять типів × великий шаблон | роздутий файл | спільне винести в звичайну функцію |
| Шаблон «на майбутнє» | складно без потреби | спершу звичайна функція |

## Шпаргалка

- `template <class T, std::size_t N>`.
- `if constexpr`, `requires { … }`.
- `<type_traits>`: `is_same_v`, `is_arithmetic_v`, `remove_cvref_t`.
- Помилка: читайте **перший** рядок і «in instantiation of … requested here».

## Задачі для закріплення

### Рівень 1. Основи

**1.** Функція, що повертає довжину масиву C.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>

template <class T>
void f(T) { std::print("any "); }
template <class T>
void f(T*) { std::print("pointer "); }
void f(double) { std::print("double "); }

int main() {
    int x = 0;
    f(1);
    f(&x);
    f(1.0);
    f(1.0f);
    std::println("");
}
```

### Рівень 3. Написати

**3.** `Matrix<T, R, C>`, де множення матриць невідповідних розмірів не компілюється.

**4.** Власні `is_same` і `remove_reference`.

### Рівень 4. Глибше

**5.** Двофазний пошук імен — що це?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <cstddef>
   #include <print>

   template <class T, std::size_t N>
   constexpr std::size_t length(const T (&)[N]) {
       return N;
   }

   int main() {
       int a[7];
       static_assert(length(a) == 7);
       std::println("{} {}", length(a), length("abc"));
   }
   ```

   ```text
   ▶ 7 4
   ```
   Посилання на масив зберігає його розмір; рядок має ще нуль у кінці.

2. `any pointer double any`. Точніший шаблон перемагає загальний; звичайна функція — лише за точного збігу, тому `float` пішов у шаблон.

3. Один з розв'язків:

   ```cpp
   #include <array>
   #include <cstddef>
   #include <print>

   template <class T, std::size_t R, std::size_t C>
   struct Matrix {
       std::array<std::array<T, C>, R> data{};
   };

   template <class T, std::size_t R, std::size_t K, std::size_t C>
   Matrix<T, R, C> operator*(const Matrix<T, R, K>& a, const Matrix<T, K, C>& b) {
       Matrix<T, R, C> out;
       for (std::size_t i = 0; i < R; ++i) {
           for (std::size_t k = 0; k < K; ++k) {
               for (std::size_t j = 0; j < C; ++j) out.data[i][j] += a.data[i][k] * b.data[k][j];
           }
       }
       return out;
   }

   int main() {
       Matrix<int, 1, 3> a{{{{1, 2, 3}}}};
       Matrix<int, 3, 1> b{{{{4}, {5}, {6}}}};
       std::println("{} {}", (a * b).data, (b * a).data);
   }
   ```

   ```text
   ▶ [[32]] [[4, 8, 12], [5, 10, 15], [6, 12, 18]]
   ```

4. Один з розв'язків:

   ```cpp
   #include <print>

   template <class A, class B>
   inline constexpr bool same = false;
   template <class A>
   inline constexpr bool same<A, A> = true;

   template <class T>
   struct NoRef {
       using type = T;
   };
   template <class T>
   struct NoRef<T&> {
       using type = T;
   };
   template <class T>
   struct NoRef<T&&> {
       using type = T;
   };

   int main() { std::println("{} {} {}", same<int, int>, same<int, long>, same<NoRef<int&&>::type, int>); }
   ```

   ```text
   ▶ true false true
   ```

5. Перша фаза — коли шаблон прочитано: перевіряють синтаксис та імена, що не залежать від `T`. Друга — коли підставлено тип: перевіряють решту. Тому помилка в незалежному імені видна відразу, навіть якщо шаблон ніхто не викликав, а `x.name` — лише для конкретного типу.
