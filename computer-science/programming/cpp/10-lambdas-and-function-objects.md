# C++: лямбди та об'єкти-функції

Лямбда — не магія, а клас без імені з одним методом. Щойно це видно, зрозуміло й усе решта: де живуть захоплені змінні, скільки вона важить і чому інколи дивиться в порожнечу.

Пов'язані нотатки: [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md), [33-type-erasure-and-polymorphism.md](33-type-erasure-and-polymorphism.md), [31-cpp-coroutines.md](31-cpp-coroutines.md), [[C++ — зміст]].

---

## 1. Будова

`[захоплення](параметри) { тіло }`

```cpp
#include <print>

class AddN {
public:
    explicit AddN(int n) : n_(n) {}
    int operator()(int x) const { return x + n_; }

private:
    int n_;
};

int main() {
    int n = 10;
    AddN by_hand{n};
    auto lambda = [n](int x) { return x + n; };
    std::println("{} {} | {} {}", by_hand(1), lambda(1), sizeof by_hand, sizeof lambda);
    auto empty = [](int x) { return x; };
    int (*pointer)(int) = empty;
    std::println("{} {}", pointer(7), sizeof empty);
}
```

```text
▶ 11 11 | 4 4
▶ 7 1
```

Компілятор пише такий клас сам. Без захоплення лямбда перетворюється на звичайний вказівник на функцію — для бібліотек C.

## 2. Захоплення

| Запис | Зміст |
|---|---|
| `[x]` | копія, зроблена **тепер** |
| `[&x]` | посилання |
| `[=]`, `[&]` | усе вжите копією / посиланням |
| `[p = std::move(p)]` | перемістити всередину |
| `[this]`, `[*this]` | вказівник на об'єкт / копія об'єкта |

```cpp
#include <memory>
#include <print>

int main() {
    int x = 1;
    auto copy = [x] { return x; };
    auto ref = [&x] { return x; };
    x = 2;
    std::println("{} {}", copy(), ref());

    auto counter = [n = 0]() mutable { return ++n; };
    counter();
    auto twin = counter;
    counter();
    std::println("{} {}", counter(), twin());

    auto p = std::make_unique<int>(5);
    auto owner = [p = std::move(p)] { return *p; };
    std::println("{} {}", owner(), p == nullptr);
}
```

```text
▶ 1 2
▶ 3 2
▶ 5 true
```

`operator()` — `const`, тож копії не змінити без `mutable`. Копія лямбди — окремий об'єкт із власним станом.

## 3. Головна пастка

```cpp
#include <functional>
#include <print>
#include <vector>

std::vector<std::function<int()>> make() {
    std::vector<std::function<int()>> out;
    for (int i = 0; i < 3; ++i) out.push_back([&i] { return i; });
    return out;
}

int main() {
    for (auto& f : make()) std::print("{} ", f());
}
```

```text
💥 рядок 7: AddressSanitizer: stack-use-after-return
```

Правило: лямбда виконується **тут і зараз** (алгоритм) — `[&]` безпечно. Переживе функцію (зберегли, інший потік, зворотний виклик) — лише копії або `move`.

`[=]` у методі захоплює `this`, а не поля: об'єкт зник — лямбда висить. З C++20 пишуть це явно: `[=, this]`.

## 4. Узагальнені

`auto` у параметрі робить `operator()` шаблоном:

```cpp
#include <algorithm>
#include <print>
#include <string>
#include <vector>

int main() {
    auto twice = [](const auto& x) { return x + x; };
    std::println("{} {}", twice(2), twice(std::string("ab")));
    auto count = []<class T>(const std::vector<T>& v, const T& x) { return std::ranges::count(v, x); };
    std::println("{}", count(std::vector{1, 2, 1}, 1));
    auto factorial = [](this auto self, int n) -> int { return n < 2 ? 1 : n * self(n - 1); };
    std::println("{}", factorial(5));
}
```

```text
▶ 4 abab
▶ 2
▶ 120
```

`this auto self` (C++23) — лямбда кличе саму себе.

## 5. Зберігати й передавати

| Спосіб | Ціна | Коли |
|---|---|---|
| шаблон `template <class F> void f(F fn)` | нуль: вбудовується | передати й викликати |
| `std::function<int(int)>` | непрямий виклик, інколи купа | зберігати різні в одному полі |
| `std::move_only_function` (C++23) | те саме, але тримає й `unique_ptr` | черга завдань |
| `int (*)(int)` | непрямий виклик | C, без захоплення |

```cpp
#include <functional>
#include <map>
#include <print>
#include <string>

int call_with(int x, const std::function<int(int)>& f) { return f(x); }

int half(int x) { return x / 2; }

struct Scale {
    int by;
    int times(int x) const { return x * by; }
};

int main() {
    std::map<std::string, std::function<double(double, double)>> ops{
        {"+", std::plus{}},
        {"-", [](double a, double b) { return a - b; }},
    };
    std::println("{} {}", ops.at("+")(1, 2), ops.at("-")(1, 2));
    Scale s{3};
    std::println("{} {}", call_with(10, half), call_with(10, std::bind_front(&Scale::times, s)));
    std::println("{}", std::invoke(&Scale::times, s, 5));
    std::function<void()> none;
    std::println("{}", static_cast<bool>(none));
}
```

```text
▶ 3 -1
▶ 5 30
▶ 15
▶ false
```

Порожня `function` під час виклику кине `std::bad_function_call`. `std::invoke` викликає все: функцію, лямбду, метод, навіть поле; саме завдяки йому працюють проєкції.

## 6. Негайний виклик

Складна ініціалізація сталої без допоміжної функції:

```cpp
#include <print>
#include <string>

int main() {
    int code = 404;
    const std::string text = [&] {
        switch (code) {
            case 200: return "ok";
            case 404: return "not found";
            default: return "unknown";
        }
    }();
    std::println("{}", text);
}
```

```text
▶ not found
```

## Ключовий приклад: порівняння за вибором

Сортувати товари за ціною або назвою.

**Спосіб 1 — функція на кожен порядок.** Працює; кожна комбінація — ще одна функція.

**Спосіб 2 — лямбда на місці.** Коротко й найшвидше, вибір — під час компіляції.

**Спосіб 3 — фабрика, що повертає порівняння.** `by(поле)` створює будь-який порядок, а `then` їх складає.

```cpp
#include <algorithm>
#include <print>
#include <string>
#include <vector>

struct Item {
    std::string name;
    int price;
};

bool by_price(const Item& a, const Item& b) { return a.price < b.price; }

auto by(auto field) {
    return [field](const Item& a, const Item& b) { return a.*field < b.*field; };
}

auto then(auto first, auto second) {
    return [=](const Item& a, const Item& b) {
        if (first(a, b)) return true;
        if (first(b, a)) return false;
        return second(a, b);
    };
}

int main() {
    std::vector<Item> v{{"tea", 5}, {"jam", 7}, {"ice", 5}};
    auto show = [&] {
        for (const auto& i : v) std::print("{} ", i.name);
        std::print("| ");
    };
    std::ranges::sort(v, by_price);
    std::println("{} {}", v.front().price, v.back().price);
    std::ranges::sort(v, [](const Item& a, const Item& b) { return a.name < b.name; });
    show();
    std::ranges::sort(v, then(by(&Item::price), by(&Item::name)));
    show();
    std::println("");
}
```

```text
▶ 5 7
▶ ice jam tea | ice tea jam |
```

**Урок:** функція, що повертає функцію, перетворює десять схожих шматків коду на два маленькі, які складаються.

## Кілька способів зрозуміти

- **Клас без імені.** Захоплення — поля, тіло — `operator()`.
- **Рюкзак.** `[x]` — поклав із собою; `[&x]` — записав, де воно лежить удома.
- **Конверт із завданням.** `std::function` — конверт стандартного розміру: усередині що завгодно, але треба розпечатати.

## Передбачте

1. Дві лямбди з однаковим текстом мають той самий тип?

*Міркування:* ні, у кожної свій.

2. `static int n; auto f = [n] {…}`?

*Міркування:* помилка: захоплюють лише локальні автоматичні. Статичні й глобальні видно й так.

3. `auto f = [v] {…}`, `v` — вектор на мільйон. Скільки коштує `auto g = f`?

*Міркування:* копія мільйона елементів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `[&]` у збереженій лямбді | висяче посилання | явні копії |
| `[=]` у методі «щоб безпечно» | захоплено `this` | `[x = x_]`, `[*this]` |
| `std::function` параметром скрізь | повільніше | шаблон або `const auto&` |
| `std::bind` | незрозуміло | лямбда, `bind_front` |
| Лямбда на двадцять рядків | без назви й тестів | іменована функція |

## Шпаргалка

- Зараз — `[&]`; потім — `[x]`, `[p = std::move(p)]`.
- `mutable` — змінювати копії.
- Передати — шаблон; зберегти — `std::function`.
- `[] {…}()` — складна стала.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```cpp
#include <print>

int main() {
    int a = 1, b = 1;
    auto f = [a, &b]() mutable {
        ++a;
        ++b;
        return a + b;
    };
    f();
    std::print("{} ", f());
    std::println("{} {}", a, b);
}
```

### Рівень 2. Знайти

**2.** Чому це небезпечно й як виправити?

```cpp
class Button {
public:
    void init(EventLoop& loop) {
        loop.on_click([=] { ++clicks_; });
    }

private:
    int clicks_ = 0;
};
```

### Рівень 3. Написати

**3.** `compose(f, g)` і `memoize(f)` для `int → long long`.

**4.** Мінімальна система подій: `subscribe` повертає функцію відписки.

### Рівень 4. Глибше

**5.** Чому `std::function` інколи виділяє пам'ять, а інколи ні?

### Відповіді

1. `6 1 3`. Зовнішня `a` незмінна, а лямбда пам'ятає свою копію між викликами.

2. `[=]` захопив `this`. Кнопку знищать, а подія прийде. Ліки: відписуватися в деструкторі або тримати кнопку в `shared_ptr` і захоплювати `weak_from_this()`, перевіряючи `lock()` перед роботою.

3. Один з розв'язків:

   ```cpp
   #include <print>
   #include <unordered_map>
   #include <utility>

   auto compose(auto f, auto g) {
       return [f = std::move(f), g = std::move(g)](auto x) { return f(g(x)); };
   }

   auto memoize(auto f) {
       return [f, cache = std::unordered_map<int, long long>{}](int x) mutable {
           auto [it, fresh] = cache.try_emplace(x);
           if (fresh) it->second = f(x);
           return it->second;
       };
   }

   int main() {
       auto f = compose([](int x) { return x * 2; }, [](int x) { return x + 1; });
       int calls = 0;
       auto square = memoize([&calls](int x) {
           ++calls;
           return static_cast<long long>(x) * x;
       });
       std::println("{} {} {} {}", f(5), square(9), square(9), calls);
   }
   ```

   ```text
   ▶ 12 81 81 1
   ```

4. Один з розв'язків:

   ```cpp
   #include <functional>
   #include <map>
   #include <print>

   class Event {
   public:
       std::function<void()> subscribe(std::function<void(int)> handler) {
           int id = next_++;
           handlers_[id] = std::move(handler);
           return [this, id] { handlers_.erase(id); };
       }
       void emit(int value) {
           auto snapshot = handlers_;
           for (auto& [id, handler] : snapshot) handler(value);
       }

   private:
       int next_ = 0;
       std::map<int, std::function<void(int)>> handlers_;
   };

   int main() {
       Event event;
       int sum = 0;
       auto off = event.subscribe([&](int x) { sum += x; });
       event.subscribe([&](int x) { sum += 100 * x; });
       event.emit(1);
       off();
       event.emit(1);
       std::println("{}", sum);
   }
   ```

   ```text
   ▶ 201
   ```
   Копія списку перед розсиланням дозволяє відписатися просто з обробника. Функція відписки не повинна пережити `Event`.

5. Її розмір сталий, а лямбда всередині — яка завгодно. Маленькі (кілька вказівників) лягають у вбудований буфер, більші — у купу. Захопіть один вказівник замість п'яти полів — і виділення зникне.
