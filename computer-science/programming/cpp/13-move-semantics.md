# C++: переміщення

Навіщо копіювати мільйон елементів, якщо оригінал зараз викинуть? Досить забрати вказівник. Уся семантика переміщення — про те, як мова дізнається, що оригінал більше не потрібен, і чому `std::move` нічого не переміщує.

Пов'язані нотатки: [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [14-smart-pointers.md](14-smart-pointers.md), [20-variadics-and-perfect-forwarding.md](20-variadics-and-perfect-forwarding.md), [[C++ — зміст]].

---

## 1. Копія і переміщення

```cpp
#include <print>
#include <string>
#include <utility>
#include <vector>

int main() {
    std::vector<int> a(1'000'000, 7);
    const int* where = a.data();
    std::vector<int> copy = a;
    std::vector<int> moved = std::move(a);
    std::println("{} {} {}", copy.data() == where, moved.data() == where, a.size());
}
```

```text
▶ false true 0
```

Переміщення забрало три вказівники, незалежно від мільйона елементів. Джерело лишилося порожнім.

## 2. lvalue і rvalue

- **lvalue** — має ім'я, житиме далі: `a`, `v[0]`, `*p`.
- **rvalue** — тимчасове або те, що дозволили обібрати: `f()`, `a + b`, `std::move(a)`.

```cpp
#include <print>
#include <string>

void take(const std::string&) { std::print("copy "); }
void take(std::string&&) { std::print("move "); }

int main() {
    std::string s = "text";
    const std::string fixed = "text";
    take(s);
    take(s + "!");
    take(std::move(s));
    take(std::move(fixed));
    std::string&& named = std::string("x");
    take(named);
    std::println("");
}
```

```text
▶ copy move move copy copy
```

- `T&&` приймає лише rvalue. Перевантаження вибирає сам компілятор.
- `std::move(x)` — **лише перетворення типу**: «дозволяю забрати». Переміщує конструктор, що це побачить.
- `move` від `const` — копія: забрати з незмінного не можна.
- `named` має ім'я, отже, це **lvalue**, хоча тип у нього `&&`.

## 3. Що лишається

Після переміщення об'єкт **дійсний, але невідомо який**: його можна знищити або присвоїти нове. Читати — ні, хоча `vector` і `unique_ptr` насправді порожні.

```cpp
#include <memory>
#include <print>
#include <string>
#include <utility>

int main() {
    auto p = std::make_unique<int>(5);
    auto q = std::move(p);
    int n = 5;
    int m = std::move(n);
    std::println("{} {} {}", p == nullptr, n, m);
    std::string s = "short";
    std::string t = std::move(s);
    s = "new life";
    std::println("{} {}", s, t);
}
```

```text
▶ true 5 5
▶ new life short
```

Для `int` переміщення — це копія: забирати нічого.

## 4. Своє переміщення

```cpp
#include <cstddef>
#include <print>
#include <utility>

class Image {
public:
    Image(std::size_t w, std::size_t h) : size_(w * h), pixels_(new unsigned char[size_]{}) {}
    ~Image() { delete[] pixels_; }
    Image(Image&& o) noexcept
        : size_(std::exchange(o.size_, 0)), pixels_(std::exchange(o.pixels_, nullptr)) {}
    Image& operator=(Image&& o) noexcept {
        if (this != &o) {
            delete[] pixels_;
            size_ = std::exchange(o.size_, 0);
            pixels_ = std::exchange(o.pixels_, nullptr);
        }
        return *this;
    }
    std::size_t size() const { return size_; }

private:
    std::size_t size_;
    unsigned char* pixels_;
};

int main() {
    Image a(100, 100);
    Image b = std::move(a);
    a = Image(2, 2);
    std::println("{} {}", a.size(), b.size());
}
```

```text
▶ 4 10000
```

`std::exchange(x, нове)` повертає старе й записує нове: рівно те, що треба. А ще краще — поле `std::vector`, і нічого не писати.

## 5. `noexcept` тут не прикраса

Коли `vector` росте, він переміщує елементи, **лише якщо** переміщення не кидає винятків. Інакше копіює: посеред переїзду після винятку старого вже не відновити.

```cpp
#include <print>
#include <vector>

template <bool Safe>
struct Item {
    static inline int copies = 0, moves = 0;
    Item() = default;
    Item(const Item&) { ++copies; }
    Item(Item&&) noexcept(Safe) { ++moves; }
};

template <bool Safe>
void test() {
    std::vector<Item<Safe>> v(4);
    v.reserve(v.capacity() + 1);
    std::println("noexcept {}: copies {} moves {}", Safe, Item<Safe>::copies, Item<Safe>::moves);
}

int main() {
    test<true>();
    test<false>();
}
```

```text
▶ noexcept true: copies 0 moves 4
▶ noexcept false: copies 4 moves 0
```

## 6. Повернення: не заважайте

```cpp
#include <print>
#include <utility>

struct Big {
    Big() = default;
    Big(const Big&) { std::print("copy "); }
    Big(Big&&) noexcept { std::print("move "); }
};

Big temporary() { return Big{}; }
Big named() {
    Big b;
    return b;
}
Big spoiled() {
    Big b;
    return std::move(b);
}

int main() {
    std::print("[");
    [[maybe_unused]] Big a = temporary();
    std::print("] [");
    [[maybe_unused]] Big b = named();
    std::print("] [");
    [[maybe_unused]] Big c = spoiled();
    std::println("]");
}
```

```text
⚠ рядок 17: moving a local object in a return statement prevents copy elision [-Wpessimizing-move]
▶ [] [] [move ]
```

- Тимчасове (`return Big{}`) створюють **одразу на місці** результату: гарантовано з C++17.
- Іменоване (`return b`) — майже завжди теж (NRVO); якщо ні — переміститься саме.
- `return std::move(b)` **забороняє** NRVO. Не пишіть так.

## 7. «Беру собі»

```cpp
#include <print>
#include <string>
#include <utility>

struct Noisy {
    std::string text;
    Noisy(const char* t) : text(t) {}
    Noisy(const Noisy& o) : text(o.text) { std::print("copy "); }
    Noisy(Noisy&& o) noexcept : text(std::move(o.text)) { std::print("move "); }
};

class User {
public:
    explicit User(Noisy name) : name_(std::move(name)) {}

private:
    Noisy name_;
};

int main() {
    Noisy n = "Ann";
    User a{n};
    std::print("| ");
    User b{std::move(n)};
    std::print("| ");
    User c{"Bob"};
    std::println("");
}
```

```text
▶ copy move | move move | move
```

Параметр **за значенням** + `std::move` у поле: одна функція, щонайбільше одна копія й одне дешеве переміщення.

## Ключовий приклад: додати рядок у контейнер

**Спосіб 1 — `v.push_back(s)`.** Копія; `s` ще потрібен.

**Спосіб 2 — `v.push_back(std::move(s))`.** `s` більше не потрібен: копії немає.

**Спосіб 3 — `v.emplace_back(аргументи)`.** Рядка ще немає: створити просто в контейнері.

```cpp
#include <print>
#include <utility>
#include <vector>

struct T {
    static inline int made = 0, copied = 0, moved = 0;
    explicit T(int) { ++made; }
    T(const T&) { ++copied; }
    T(T&&) noexcept { ++moved; }
    static void report() {
        std::println("made {} copied {} moved {}", made, copied, moved);
        made = copied = moved = 0;
    }
};

int main() {
    std::vector<T> v;
    v.reserve(3);
    T a{1};
    v.push_back(a);
    T::report();
    v.push_back(std::move(a));
    T::report();
    v.emplace_back(3);
    T::report();
}
```

```text
▶ made 1 copied 1 moved 0
▶ made 0 copied 0 moved 1
▶ made 1 copied 0 moved 0
```

**Урок:** спитайте «чи потрібен мені оригінал далі?». Так — копія, ні — `move`, ще немає — `emplace`.

## Кілька способів зрозуміти

- **Квартира.** Копія — збудувати таку саму. Переміщення — віддати ключі.
- **Записка «можна брати».** `std::move` лише чіпляє її на коробку. Забере той, хто прийде.
- **Два черговики.** `const T&` — «подивлюся й перемалюю», `T&&` — «бачу записку, забираю».

## Передбачте

1. `std::move(v);` окремим рядком. Що з `v`?

*Міркування:* нічого: ніхто не забрав.

2. `std::array<int, 1000>` перемістити — швидко?

*Міркування:* ні: елементи всередині об'єкта, забирати вказівник нізвідки. Копія тисячі чисел.

3. `auto x = std::move(m["k"]);` — що в словнику?

*Міркування:* ключ лишився, значення порожнє.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `return std::move(local)` | гірше, ніж без нього | `return local` |
| `const` на локальній, яку перемістите | мовчазна копія | без `const` |
| Читати після `move` | невідоме значення | присвоїти нове |
| Переміщення без `noexcept` | `vector` копіює | `noexcept` |
| `move` у циклі над тією самою змінною | другого разу порожньо | копія або інша логіка |

## Шпаргалка

- `std::move` = «дозволяю забрати», перетворення типу.
- Іменоване `T&&` — lvalue.
- Беру собі — `T x` і `std::move(x)`.
- Повертати — просто `return x;`.
- `std::exchange` у власних переміщеннях, `noexcept` — завжди.

## Задачі для закріплення

### Рівень 1. Основи

**1.** lvalue чи rvalue: `x`, `x + 1`, `++x`, `x++`, `v[0]`, `std::string("a")`, `"a"`?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>
#include <string>
#include <utility>

struct S {
    S() = default;
    S(const S&) { std::print("C "); }
    S(S&&) noexcept { std::print("M "); }
};

void sink(S) {}
void pass(S&& s) { sink(s); }
void forward_it(S&& s) { sink(std::move(s)); }

int main() {
    S s;
    sink(s);
    sink(std::move(s));
    sink(S{});
    pass(S{});
    forward_it(S{});
    std::println("");
}
```

### Рівень 3. Написати

**3.** Рядок-будівник `add(...)`, який для тимчасового об'єкта віддає текст без копії.

**4.** `Pool`, що видає буфери й приймає їх назад, не виділяючи зайвого.

### Рівень 4. Глибше

**5.** Навіщо точніші терміни: prvalue, xvalue, glvalue?

### Відповіді

1. Lvalue: `x`, `++x`, `v[0]`, `"a"` (рядковий літерал — масив, що живе завжди). rvalue: `x + 1`, `x++`, `std::string("a")`.

2. `C M C M`. `sink(S{})` мовчить: створено на місці. У `pass` параметр має ім'я, тому копія.

3. Один з розв'язків:

   ```cpp
   #include <print>
   #include <string>
   #include <string_view>
   #include <utility>

   class Builder {
   public:
       Builder& add(std::string_view s) & {
           text_ += s;
           return *this;
       }
       Builder&& add(std::string_view s) && {
           text_ += s;
           return std::move(*this);
       }
       const std::string& str() const& { return text_; }
       std::string str() && { return std::move(text_); }

   private:
       std::string text_;
   };

   int main() {
       std::string s = Builder{}.add("a").add("b").str();
       Builder b;
       b.add("x");
       std::println("{} {} {}", s, b.str(), b.str());
   }
   ```

   ```text
   ▶ ab x x
   ```
   `&` і `&&` після дужок — для якого об'єкта метод. Без цього `str()` тимчасового повернув би висяче посилання.

4. Один з розв'язків:

   ```cpp
   #include <print>
   #include <utility>
   #include <vector>

   class Pool {
   public:
       std::vector<char> take() {
           if (free_.empty()) {
               ++created_;
               return std::vector<char>(4096);
           }
           auto buffer = std::move(free_.back());
           free_.pop_back();
           return buffer;
       }
       void give(std::vector<char> buffer) { free_.push_back(std::move(buffer)); }
       int created() const { return created_; }

   private:
       std::vector<std::vector<char>> free_;
       int created_ = 0;
   };

   int main() {
       Pool pool;
       for (int i = 0; i < 100; ++i) {
           auto a = pool.take();
           auto b = pool.take();
           pool.give(std::move(a));
           pool.give(std::move(b));
       }
       std::println("{}", pool.created());
   }
   ```

   ```text
   ▶ 2
   ```

5. У виразу дві властивості: чи має він адресу-ідентичність і чи можна його обібрати. lvalue — має, не можна; xvalue (`std::move(x)`) — має, можна; prvalue (`f()`) — не має. З C++17 prvalue — не об'єкт, а «рецепт», за яким об'єкт створять уже на остаточному місці. Тому копії й зникають.
