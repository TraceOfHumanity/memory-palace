# C++: стирання типу й види поліморфізму

`std::function<int(int)>` приймає функцію, лямбду, об'єкт — нічого спільного в них немає, крім уміння бути викликаними. Як різні типи опинилися в одному? Усередині заховано маленький інтерфейс. Прийом варто вміти зробити самому: він дає зовні просте значення, а всередині — будь-що.

Пов'язані нотатки: [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md), [18-optional-variant-and-expected.md](18-optional-variant-and-expected.md), [21-concepts.md](21-concepts.md), [[C++ — зміст]].

---

## 1. П'ять видів

| Вид | Вибір | Набір типів | Приклад |
|---|---|---|---|
| перевантаження | компіляція | відкритий | `area(Circle)` |
| шаблон, концепт | компіляція | відкритий | `std::sort` |
| `variant` | робота | **закритий** | вузли дерева |
| віртуальні функції | робота | відкритий, успадковують | `Shape` |
| **стирання типу** | робота | відкритий, **не** успадковують | `std::function`, `std::any` |

Останнє поєднує: тип нічого не знає про інтерфейс, а зберігати різні разом можна.

## 2. Зробити самому

```cpp
#include <memory>
#include <print>
#include <string>
#include <utility>
#include <vector>

class Drawable {
public:
    template <class T>
    Drawable(T object) : self_(std::make_unique<Model<T>>(std::move(object))) {}

    Drawable(const Drawable& o) : self_(o.self_->clone()) {}
    Drawable(Drawable&&) noexcept = default;
    Drawable& operator=(Drawable o) noexcept {
        self_ = std::move(o.self_);
        return *this;
    }

    std::string draw() const { return self_->draw(); }

private:
    struct Concept {
        virtual ~Concept() = default;
        virtual std::unique_ptr<Concept> clone() const = 0;
        virtual std::string draw() const = 0;
    };
    template <class T>
    struct Model final : Concept {
        T object;
        explicit Model(T o) : object(std::move(o)) {}
        std::unique_ptr<Concept> clone() const override { return std::make_unique<Model>(*this); }
        std::string draw() const override { return object.draw(); }
    };
    std::unique_ptr<Concept> self_;
};

struct Circle {
    int r;
    std::string draw() const { return "circle " + std::to_string(r); }
};
struct Label {
    std::string text;
    std::string draw() const { return "label " + text; }
};

int main() {
    std::vector<Drawable> scene{Circle{3}, Label{"hi"}};
    auto copy = scene;
    scene[0] = Label{"changed"};
    for (const auto& d : scene) std::print("{} | ", d.draw());
    std::println("{}", copy[0].draw());
}
```

```text
▶ label changed | label hi | circle 3
```

- `Concept` — прихований інтерфейс; `Model<T>` — обгортка, що його реалізує для будь-якого `T`.
- `Circle` не знає ні про `Drawable`, ні про `virtual`.
- `Drawable` — **значення**: копіюється, лежить у `vector`, жодного вказівника назовні.

## 3. Без купи

`std::function` тримає маленькі об'єкти в собі. Простий варіант — вказівники на функції замість таблиці:

```cpp
#include <cstddef>
#include <new>
#include <print>
#include <type_traits>
#include <utility>

template <class Signature, std::size_t Size = 32>
class InplaceFunction;

template <class R, class... Args, std::size_t Size>
class InplaceFunction<R(Args...), Size> {
public:
    template <class F>
        requires(!std::is_same_v<std::remove_cvref_t<F>, InplaceFunction>)
    InplaceFunction(F f) {
        static_assert(sizeof(F) <= Size && alignof(F) <= alignof(std::max_align_t), "capture is too big");
        ::new (static_cast<void*>(data_)) F(std::move(f));
        call_ = [](void* p, Args... args) -> R { return (*static_cast<F*>(p))(std::forward<Args>(args)...); };
        destroy_ = [](void* p) { static_cast<F*>(p)->~F(); };
    }
    InplaceFunction(const InplaceFunction&) = delete;
    InplaceFunction& operator=(const InplaceFunction&) = delete;
    ~InplaceFunction() { destroy_(data_); }

    R operator()(Args... args) { return call_(data_, std::forward<Args>(args)...); }

private:
    alignas(std::max_align_t) std::byte data_[Size];
    R (*call_)(void*, Args...);
    void (*destroy_)(void*);
};

int main() {
    int base = 10;
    InplaceFunction<int(int)> f([base, calls = 0](int x) mutable { return base + x + calls++; });
    std::println("{} {} {}", f(1), f(1), sizeof f);
}
```

```text
▶ 11 12 48
```

Лямбда без захоплення стає вказівником на функцію, який **пам'ятає** справжній тип `F`. Це і є «стерти»: тип забуто зовні, але відомо, як із ним поводитися.

## 4. Дивитися, не володіючи

Функції-параметру не потрібне володіння. `function_ref` — два вказівники, без виділень (у C++26 — `std::function_ref`):

```cpp
#include <memory>
#include <print>
#include <type_traits>
#include <utility>

template <class Signature>
class FunctionRef;

template <class R, class... Args>
class FunctionRef<R(Args...)> {
public:
    template <class F>
        requires(!std::is_same_v<std::remove_cvref_t<F>, FunctionRef>)
    FunctionRef(F&& f)
        : object_(const_cast<void*>(static_cast<const void*>(std::addressof(f)))),
          call_([](void* p, Args... args) -> R {
              return (*static_cast<std::remove_reference_t<F>*>(p))(std::forward<Args>(args)...);
          }) {}
    R operator()(Args... args) const { return call_(object_, std::forward<Args>(args)...); }

private:
    void* object_;
    R (*call_)(void*, Args...);
};

int apply_twice(FunctionRef<int(int)> f, int x) { return f(f(x)); }

int main() {
    int k = 3;
    std::println("{} {}", apply_twice([&](int x) { return x * k; }, 2), sizeof(FunctionRef<int(int)>) / sizeof(void*));
}
```

```text
▶ 18 2
```

Як і `string_view`: лише параметр, не поле.

## 5. Що вибрати

1. Тип відомо під час компіляції → шаблон.
2. Список типів закритий → `variant`.
3. Відкритий, типи ваші, рішення живе в ієрархії → віртуальні функції.
4. Відкритий, типи чужі або хочете значення → стирання.

## Ключовий приклад: обробники команд

Зберегти в словнику різні обробники: функція, лямбда зі станом, об'єкт.

**Спосіб 1 — інтерфейс `Handler`.** Клас на кожен обробник.

**Спосіб 2 — `variant` із трьох типів.** Новий тип — правка списку.

**Спосіб 3 — `std::function`.** Усе, що можна викликати.

```cpp
#include <functional>
#include <map>
#include <memory>
#include <print>
#include <string>
#include <variant>

struct Handler {
    virtual ~Handler() = default;
    virtual std::string handle(const std::string&) = 0;
};
struct Echo : Handler {
    std::string handle(const std::string& s) override { return s; }
};

std::string shout(const std::string& s) { return s + "!"; }
struct Repeat {
    int times;
    std::string operator()(const std::string& s) const {
        std::string out;
        for (int i = 0; i < times; ++i) out += s;
        return out;
    }
};

int main() {
    std::map<std::string, std::unique_ptr<Handler>> one;
    one["echo"] = std::make_unique<Echo>();

    std::map<std::string, std::variant<std::string (*)(const std::string&), Repeat>> two{{"shout", shout}, {"twice", Repeat{2}}};

    std::map<std::string, std::function<std::string(const std::string&)>> three{
        {"shout", shout}, {"twice", Repeat{2}}, {"count", [n = 0](const std::string& s) mutable { return s + std::to_string(++n); }}};

    std::println("{} {} {}", one["echo"]->handle("a"), std::visit([](auto& f) { return f(std::string("a")); }, two.at("twice")),
                 three["shout"]("a"));
    three["count"]("a");
    std::println("{}", three["count"]("a"));
}
```

```text
▶ a aa a!
▶ a2
```

**Урок:** якщо інтерфейс має один метод, найімовірніше, це `std::function`.

## Кілька способів зрозуміти

- **Перехідник для розетки.** Прилад не змінюється; перехідник знає обидві сторони.
- **Конверт.** Зовні однакові; інструкція «як відкрити» приклеєна до кожного.
- **Качиний тест під час роботи.** Концепт — під час компіляції, стирання — під час виконання.

## Передбачте

1. Чи можна дістати `Circle` назад із `Drawable`?

*Міркування:* ні, якщо не передбачити: як `any_cast` чи `function::target`.

2. Скільки коштує виклик через `Drawable`?

*Міркування:* як віртуальний: один непрямий стрибок без вбудовування.

3. `std::any a = "text"; std::any_cast<std::string>(a)`?

*Міркування:* `bad_any_cast`: усередині `const char*`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Жадібний конструктор-шаблон | перехоплює копіювання | `requires` не той самий тип |
| `function_ref` як поле | висяче | `std::function` |
| `std::any` замість `variant` | помилки лише під час роботи | закритий список |
| Стирання там, де тип відомий | зайва ціна | шаблон |
| Усі п'ять видів в одному проєкті | складно | один-два прийоми |

## Шпаргалка

- `Concept` (інтерфейс) + `Model<T>` (обгортка) + зовнішнє значення.
- `std::function` — володіє й копіює; `move_only_function` — володіє; `function_ref` — дивиться.
- Відкрито/закрито, компіляція/робота — дві осі вибору.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що вибрати: а) вузли JSON; б) порівняння для `sort`; в) плагіни від інших людей; г) черга завдань пулу потоків?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <functional>
#include <print>

int main() {
    std::function<int()> f = [n = 0]() mutable { return ++n; };
    auto g = f;
    f();
    f();
    std::print("{} ", g());
    auto h = std::ref(f);
    h();
    std::println("{}", f());
}
```

### Рівень 3. Написати

**3.** Свій `Any` з `cast<T>()`, без RTTI.

**4.** `Sorter`: стерти будь-який алгоритм сортування `vector<int>` і порівняти два.

### Рівень 4. Глибше

**5.** Чому таблиця вказівників усередині об'єкта-обгортки може бути краща за `vptr` у самому об'єкті?

### Відповіді

1. `variant`; шаблон; віртуальний інтерфейс; `std::move_only_function<void()>` або `std::function`.

2. `1 4`. Копія `function` копіює й лямбду з лічильником; `std::ref` дивиться на ту саму.

3. Один з розв'язків:

   ```cpp
   #include <memory>
   #include <print>
   #include <string>
   #include <type_traits>
   #include <utility>

   class Any {
       template <class T>
       static inline char tag = 0;

   public:
       Any() = default;
       template <class T>
           requires(!std::is_same_v<std::remove_cvref_t<T>, Any>)
       Any(T value) : data_(std::make_shared<T>(std::move(value))), type_(&tag<T>) {}

       template <class T>
       const T* cast() const {
           return type_ == &tag<T> ? static_cast<const T*>(data_.get()) : nullptr;
       }

   private:
       std::shared_ptr<const void> data_;
       const void* type_ = nullptr;
   };

   int main() {
       Any a = std::string("text"), b = 5;
       std::println("{} {} {}", *a.cast<std::string>(), *b.cast<int>(), a.cast<int>() == nullptr);
   }
   ```

   ```text
   ▶ text 5 true
   ```
   Адреса змінної `tag<T>` — унікальна мітка типу. `shared_ptr<const void>` сам пам'ятає, як знищити `T`.

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <functional>
   #include <map>
   #include <print>
   #include <string>
   #include <vector>

   using Sorter = std::function<void(std::vector<int>&)>;

   struct CountingSort {
       int limit;
       void operator()(std::vector<int>& v) const {
           std::vector<int> count(static_cast<std::size_t>(limit));
           for (int x : v) ++count[static_cast<std::size_t>(x)];
           v.clear();
           for (int x = 0; x < limit; ++x) v.insert(v.end(), static_cast<std::size_t>(count[static_cast<std::size_t>(x)]), x);
       }
   };

   int main() {
       std::map<std::string, Sorter> sorters{
           {"std", [](auto& v) { std::ranges::sort(v); }},
           {"counting", CountingSort{10}},
       };
       for (const auto& [name, sort] : sorters) {
           std::vector<int> v{5, 3, 9, 3, 0};
           sort(v);
           std::print("{} {} ", name, v);
       }
       std::println("");
   }
   ```

   ```text
   ▶ counting [0, 3, 3, 5, 9] std [0, 3, 3, 5, 9]
   ```

5. Об'єкт лишається звичайним `struct`: без прихованого вказівника, з незмінним розміром, придатний для C чи масиву. Обгортка додає «товстий» вказівник (дані + таблиця) лише там, де потрібен динамічний вибір. Так влаштовано `dyn Trait` у Rust та інтерфейси Go.
