# C++: ідіоми й сучасний стиль

Мова дозволяє все, тому зрілий код відрізняється не тим, що використовує, а тим, чого **не** використовує. Тут — домовленості, на яких сходяться досвідчені: як виглядає добрий інтерфейс і як старий код крок за кроком зробити новим.

Пов'язані нотатки: [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [11-cpp-classes.md](11-cpp-classes.md), [33-type-erasure-and-polymorphism.md](33-type-erasure-and-polymorphism.md), [[C++ — зміст]].

---

## 1. Інтерфейс, який важко вжити неправильно

| Слабко | Сильно |
|---|---|
| `void move(int, int, int)` | `void move(UserId, Point)` |
| `bool save(…)` | `[[nodiscard]] std::expected<void, Error>` |
| `init()` + `use()` | готовий після конструктора |
| `T* find(…)` «видаліть самі» | `std::unique_ptr<T>`, `const T*` |
| `draw(true, false)` | `draw({.fill = true})` |
| `std::vector<int>&` вихідний параметр | повернути значення |

```cpp
#include <compare>
#include <print>

template <class Tag>
class Id {
public:
    explicit constexpr Id(int value) : value_(value) {}
    constexpr int value() const { return value_; }
    auto operator<=>(const Id&) const = default;

private:
    int value_;
};
using UserId = Id<struct UserTag>;
using OrderId = Id<struct OrderTag>;

void cancel(UserId, OrderId) {}

int main() {
    UserId user{1};
    OrderId order{2};
    cancel(user, order);
    cancel(order, user);
}
```

```text
✗ рядок 23: no matching function for call to 'cancel'
```

`Tag` — тип, що ніде не визначений: лише розрізняє. Під час роботи `Id` — звичайний `int`.

## 2. Функціональне ядро

Обчислення — чисті функції над значеннями; файли, мережа, час — тонкий шар зовні. Ядро тестують без підробок, і воно безпечне для потоків.

Дані — `struct`; клас — коли є правило; дія над кількома типами — вільна функція. Не все мусить бути методом.

## 3. Копіювання й обмін

`operator=(T other) { swap(other); }` — сильна гарантія, самоприсвоєння й переміщення в одному рядку. Повна форма — у [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md).

## 4. Стратегія параметром

```cpp
#include <mutex>
#include <print>
#include <vector>

struct NoLock {
    void lock() {}
    void unlock() {}
};

template <class T, class Mutex = NoLock>
class Bag {
public:
    void add(T x) {
        std::scoped_lock lock(mutex_);
        items_.push_back(std::move(x));
    }
    std::size_t size() const {
        std::scoped_lock lock(mutex_);
        return items_.size();
    }

private:
    [[no_unique_address]] mutable Mutex mutex_;
    std::vector<T> items_;
};

int main() {
    Bag<int> fast;
    Bag<int, std::mutex> shared;
    fast.add(1);
    shared.add(1);
    std::println("{} {} {}", fast.size(), shared.size(), sizeof(fast) < sizeof(shared));
}
```

```text
▶ 1 1 true
```

Хто не користується замком — не платить. Так влаштовані `unique_ptr<T, Deleter>`, `map<K, V, Less>`.

## 5. Будівельник із `struct`

Замість десяти `with_…()` — структура з початковими значеннями й іменованими полями (див. [05-functions-and-overloading.md](05-functions-and-overloading.md)). Будівельник потрібен, коли є кроки з перевірками або різні етапи.

## 6. Чого не робити

- **Singleton.** Глобальний стан у костюмі. Створіть у `main` і передайте.
- **`std::shared_ptr` на все.** Прихований глобальний стан із лічильником.
- **Ієрархія заради двох рядків спільного коду.** Функція.
- **Макроси.** `constexpr`, шаблон, `inline`. Лишаються: `#include`-захист, текст умови в тестах.
- **Хитрість.** Код читають удесятеро частіше, ніж пишуть.

## 7. Осучаснити

| Було | Стало |
|---|---|
| `NULL`, `0` | `nullptr` |
| `typedef void (*F)(int);` | `using F = void (*)(int);` |
| `new` / `delete` | `make_unique`, контейнер |
| `for (it = v.begin(); …)` | `for (const auto& x : v)` |
| `enum Color` | `enum class Color` |
| `std::pair` із `.first` | `struct`, `auto [a, b]` |
| `sprintf`, `<<` | `std::format`, `println` |
| `T* p, size_t n` | `std::span<T>` |
| `const std::string&` параметр | `std::string_view` |
| `bool` + вихідний параметр | `optional`, `expected` |
| `enable_if` | `requires` |
| `virtual void f();` у нащадку | `void f() override;` |
| `std::bind` | лямбда |
| `throw()` | `noexcept` |

Старий код міняють **поступово**: тест → один файл → одна зміна. Багато чого робить сам `clang-tidy --fix`:

`old.cpp`

```cpp
#include <cstddef>
#include <vector>

struct Base {
    virtual ~Base() {}
    virtual int size() const = 0;
};
struct Items : Base {
    std::vector<int> data;
    virtual int size() const { return (int)data.size(); }
    int *find(int x) {
        for (std::size_t i = 0; i < data.size(); ++i) {
            if (data[i] == x) return &data[i];
        }
        return NULL;
    }
};
```

```sh
clang-tidy old.cpp --fix --checks='-*,modernize-use-override,modernize-use-nullptr,modernize-use-equals-default,modernize-avoid-c-style-cast' -- -std=c++23 > /dev/null 2>&1; grep -E 'override|nullptr|default|static_cast' old.cpp
```

```text
    virtual ~Base() = default;
    int size() const override { return static_cast<int>(data.size()); }
        return nullptr;
```

## 8. Правила на стіну

1. Значення — за замовчуванням, вказівник — за потребою.
2. Кожен ресурс має одного власника в типі.
3. Зробіть неправильний стан невимовним.
4. `const`, поки не доведеться інакше.
5. Помилка — у типі або у винятку, ніколи не мовчки.
6. Попередження — це помилки.
7. Спершу зрозуміло, потім виміряти, потім швидко.

## Ключовий приклад: повідомити користувача

Способів три: пошта, SMS, журнал. Потім буде четвертий.

**Спосіб 1 — `switch (kind)`** у кожній функції.

**Спосіб 2 — ієрархія `Notifier`.** Клас на спосіб.

**Спосіб 3 — вектор функцій.** Спосіб — просто дія.

```cpp
#include <functional>
#include <memory>
#include <print>
#include <string>
#include <vector>

enum class Kind { mail, sms };
std::string one(Kind kind, const std::string& text) {
    switch (kind) {
        case Kind::mail: return "mail:" + text;
        case Kind::sms: return "sms:" + text.substr(0, 5);
    }
    return {};
}

struct Notifier {
    virtual ~Notifier() = default;
    virtual std::string send(const std::string& text) = 0;
};
struct Mail : Notifier {
    std::string send(const std::string& text) override { return "mail:" + text; }
};

using Channel = std::function<std::string(const std::string&)>;

Channel limited(Channel inner, std::size_t n) {
    return [inner = std::move(inner), n](const std::string& text) { return inner(text.substr(0, n)); };
}

int main() {
    std::println("{} {}", one(Kind::sms, "long text"), std::make_unique<Mail>()->send("long text"));
    Channel sms = [](const std::string& t) { return "sms:" + t; };
    std::vector<Channel> channels{[](const std::string& t) { return "mail:" + t; }, limited(sms, 5)};
    for (const auto& send : channels) std::print("{} ", send("long text"));
    std::println("");
}
```

```text
▶ sms:long  mail:long text
▶ mail:long text sms:long
```

Обмеження довжини стало **обгорткою**, яку можна надіти на будь-який канал.

**Урок:** шаблони проєктування — це відповіді на брак можливостей мови. Стратегія, команда, спостерігач у C++ — здебільшого `std::function`.

## Кілька способів зрозуміти

- **Меблі з виступом.** Деталь, яку не вставити навпаки, не потребує інструкції.
- **Садівник.** Стиль — не посадити, а щороку прорідити.
- **Дорожня розмітка.** Правила потрібні не тому, що інакше неможливо, а щоб не домовлятися на кожному перехресті.

## Передбачте

1. Чи збільшить `Id<Tag>` розмір програми?

*Міркування:* ні: 4 байти, методи вбудовано.

2. `class Config { static Config& instance(); }` — що не так у тестах?

*Міркування:* стан переходить із тесту в тест, порядок починає важити.

3. Переписати стару бібліотеку на C++23 цілком?

*Міркування:* майже завжди гірше, ніж міняти частинами під захистом тестів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Шаблон там, де один тип | складно без потреби | звичайна функція |
| Абстракція «на майбутнє» | майбутнє інше | з другого-третього випадку |
| `utils.hpp` на 3000 рядків | усе залежить від усього | за темами |
| Коментар повторює код | застаріває | назва |
| Мішати стилі помилок | ніхто не перевіряє | один на модуль |

## Шпаргалка

- C++ Core Guidelines — читати вибірково: P, I, F, C, R.
- clang-tidy: `bugprone-*`, `modernize-*`, `performance-*`.
- Сильні типи, `[[nodiscard]]`, `explicit`.
- Композиція функцій замість ієрархій.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Осучасніть підпис: `bool parse(const char* text, int len, int* out, char* error);`

### Рівень 2. Знайти

**2.** Що поліпшити?

```cpp
class Report {
public:
    Report() {}
    virtual ~Report() {}
    void setTitle(std::string t) { title = t; }
    std::string getTitle() { return title; }
    std::vector<int>* data;
    std::string title;
};
```

### Рівень 3. Написати

**3.** Скасування дій (undo/redo) без класів-команд.

**4.** Тип `NonEmpty<T>`: вектор, що ніколи не порожній, тож `max` не потребує `optional`.

### Рівень 4. Глибше

**5.** «Розбирати, а не перевіряти» — про що це?

### Відповіді

1. `[[nodiscard]] std::expected<int, std::string> parse(std::string_view text);`: довжина в `string_view`, результат або причина — в одному значенні, розмір буфера помилки більше не вгадувати.

2. Порожній конструктор і віртуальний деструктор без успадкування зайві й вимикають переміщення; `data` — хто власник? — просто `std::vector<int>`; `title` відкрите, тож геттер із сеттером нічого не захищають. Лишається `struct Report { std::string title; std::vector<int> data; };`.

3. Один з розв'язків:

   ```cpp
   #include <functional>
   #include <print>
   #include <string>
   #include <utility>
   #include <vector>

   class History {
   public:
       void run(std::function<void()> forward, std::function<void()> back) {
           forward();
           done_.emplace_back(std::move(forward), std::move(back));
           undone_.clear();
       }
       bool undo() {
           if (done_.empty()) return false;
           done_.back().second();
           undone_.push_back(std::move(done_.back()));
           done_.pop_back();
           return true;
       }
       bool redo() {
           if (undone_.empty()) return false;
           undone_.back().first();
           done_.push_back(std::move(undone_.back()));
           undone_.pop_back();
           return true;
       }

   private:
       using Step = std::pair<std::function<void()>, std::function<void()>>;
       std::vector<Step> done_, undone_;
   };

   int main() {
       std::string text;
       History history;
       auto type = [&](std::string s) {
           history.run([&text, s] { text += s; }, [&text, n = s.size()] { text.resize(text.size() - n); });
       };
       type("hello");
       type(" world");
       history.undo();
       std::print("[{}] ", text);
       history.redo();
       std::print("[{}] ", text);
       history.undo();
       type("!");
       std::println("[{}] {}", text, history.redo());
   }
   ```

   ```text
   ▶ [hello] [hello world] [hello!] false
   ```

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <optional>
   #include <print>
   #include <utility>
   #include <vector>

   template <class T>
   class NonEmpty {
   public:
       static std::optional<NonEmpty> from(std::vector<T> v) {
           if (v.empty()) return std::nullopt;
           return NonEmpty(std::move(v));
       }
       const T& max() const { return *std::ranges::max_element(items_); }

   private:
       explicit NonEmpty(std::vector<T> v) : items_(std::move(v)) {}
       std::vector<T> items_;
   };

   int main() {
       auto some = NonEmpty<int>::from({3, 9, 4});
       std::println("{} {}", some->max(), NonEmpty<int>::from({}).has_value());
   }
   ```

   ```text
   ▶ 9 false
   ```
   Перевірили раз — і знання лишилося в типі.

5. Перевірка (`bool is_valid(string)`) повертає знання, яке тут-таки губиться: далі йде той самий `string`, і хтось перевірить знову або забуде. Розбір (`optional<Email> parse(string)`) повертає **інший тип**, який неможливо отримати інакше. Увесь код за межею вже не має недійсних значень.
