# C++: співпрограми

Функція, що зупиняється посередині, віддає значення й потім продовжує з того самого місця, пам'ятаючи всі змінні. Звичайна функція живе на стеку й так не вміє; співпрограма переносить свої змінні в купу. C++ дає сам механізм — а зручні обгортки доводиться брати з бібліотек або писати.

Пов'язані нотатки: [30-ranges-and-views.md](30-ranges-and-views.md), [28-cpp-threads-and-synchronization.md](28-cpp-threads-and-synchronization.md), [10-lambdas-and-function-objects.md](10-lambdas-and-function-objects.md), [[C++ — зміст]].

---

## 1. Генератор

```cpp
#include <generator>
#include <print>
#include <ranges>

std::generator<int> fibonacci() {
    int a = 0, b = 1;
    while (true) {
        co_yield a;
        a = std::exchange(b, a + b);
    }
}

int main() {
    for (int x : fibonacci() | std::views::take(8)) std::print("{} ", x);
    std::println("");
}
```

```text
▶ 0 1 1 2 3 5 8 13
```

Співпрограма — функція, де є `co_yield`, `co_await` або `co_return`. Цикл нескінченний, але виконується лише доти, доки просять.

`std::generator` (C++23) є в libstdc++ і MSVC; у libc++ — ще ні, тому тут g++-15.

## 2. Що робить компілятор

1. Виділяє **кадр**: параметри, локальні змінні, місце зупинки.
2. Створює в ньому `promise_type` — «пульт», який визначає автор типу-результату.
3. Перетворює тіло на автомат: кожне `co_…` — стан.
4. Повертає об'єкт, що тримає `std::coroutine_handle` — вказівник на кадр.

| Слово | Що кличе |
|---|---|
| `co_yield x` | `promise.yield_value(x)` |
| `co_return x` | `promise.return_value(x)` |
| `co_await e` | три методи `e` |

## 3. Свій генератор

```cpp
#include <coroutine>
#include <exception>
#include <print>
#include <utility>

template <class T>
class Generator {
public:
    struct promise_type {
        T value{};
        std::exception_ptr error;
        Generator get_return_object() { return Generator(Handle::from_promise(*this)); }
        std::suspend_always initial_suspend() noexcept { return {}; }
        std::suspend_always final_suspend() noexcept { return {}; }
        std::suspend_always yield_value(T v) {
            value = std::move(v);
            return {};
        }
        void return_void() {}
        void unhandled_exception() { error = std::current_exception(); }
    };
    using Handle = std::coroutine_handle<promise_type>;

    Generator(Generator&& o) noexcept : handle_(std::exchange(o.handle_, {})) {}
    Generator& operator=(Generator&&) = delete;
    ~Generator() {
        if (handle_) handle_.destroy();
    }

    bool next() {
        handle_.resume();
        if (handle_.promise().error) std::rethrow_exception(handle_.promise().error);
        return !handle_.done();
    }
    const T& value() const { return handle_.promise().value; }

private:
    explicit Generator(Handle h) : handle_(h) {}
    Handle handle_;
};

struct Trace {
    ~Trace() { std::print("cleaned "); }
};

Generator<int> count(int n) {
    Trace trace;
    for (int i = 0; i < n; ++i) co_yield i;
}

int main() {
    auto g = count(3);
    while (g.next()) std::print("{} ", g.value());
    std::print("| ");
    {
        auto half = count(100);
        half.next();
    }
    std::println("");
}
```

```text
▶ 0 1 2 cleaned | cleaned
```

- `initial_suspend` — чи чекати з самого початку (лінива) чи відразу працювати.
- `final_suspend` з `suspend_always` — кадр лишається, доки його не знищить власник.
- `destroy()` прибирає й локальні змінні, навіть якщо співпрограма не дійшла кінця.

## 4. `co_await`

Об'єкт, на який чекають, має три методи:

| Метод | Питання |
|---|---|
| `await_ready()` | уже готово? тоді не зупинятися |
| `await_suspend(h)` | зупинено; ось продовження `h` — віддай його тому, хто розбудить |
| `await_resume()` | прокинулися; що повернути |

```cpp
#include <coroutine>
#include <exception>
#include <print>
#include <queue>
#include <string>
#include <vector>

class Loop {
public:
    void after(int ms, std::coroutine_handle<> h) { timers_.push({now_ + ms, order_++, h}); }
    void run() {
        while (!timers_.empty()) {
            auto t = timers_.top();
            timers_.pop();
            now_ = t.time;
            t.handle.resume();
        }
    }
    int now() const { return now_; }

private:
    struct Timer {
        int time, order;
        std::coroutine_handle<> handle;
        bool operator<(const Timer& o) const { return std::pair(time, order) > std::pair(o.time, o.order); }
    };
    std::priority_queue<Timer> timers_;
    int now_ = 0, order_ = 0;
};

struct Fire {
    struct promise_type {
        Fire get_return_object() { return {}; }
        std::suspend_never initial_suspend() noexcept { return {}; }
        std::suspend_never final_suspend() noexcept { return {}; }
        void return_void() {}
        void unhandled_exception() { std::terminate(); }
    };
};

struct Sleep {
    Loop& loop;
    int ms;
    bool await_ready() const { return ms <= 0; }
    void await_suspend(std::coroutine_handle<> h) { loop.after(ms, h); }
    void await_resume() {}
};

Fire worker(Loop& loop, std::string name, int step) {
    for (int i = 0; i < 2; ++i) {
        co_await Sleep{loop, step};
        std::print("{}@{} ", name, loop.now());
    }
}

int main() {
    Loop loop;
    worker(loop, "a", 100);
    worker(loop, "b", 70);
    loop.run();
    std::println("");
}
```

```text
▶ b@70 a@100 b@140 a@200
```

Один потік, дві «паралельні» справи, жодного замка. Саме так працюють мережеві бібліотеки: замість таймера — «сокет готовий». Час тут уявний, тож програма не спить.

## 5. Асинхронна мережа

На практиці беруть Boost.Asio (або `asio` окремо), cppcoro, folly:

```cpp
asio::awaitable<void> echo(tcp::socket socket) {
    std::array<char, 1024> data;
    for (;;) {
        std::size_t n = co_await socket.async_read_some(asio::buffer(data), asio::use_awaitable);
        co_await async_write(socket, asio::buffer(data, n), asio::use_awaitable);
    }
}
```

Тисячі з'єднань — кілька потоків. Кадр важить сотні байтів, стек потоку — сотні кілобайтів.

C++26 додає `std::execution` (senders/receivers): спільну мову для «запусти там-то, потім те-то».

## 6. Пастки

```cpp
#include <coroutine>
#include <print>
#include <string>

struct Task {
    struct promise_type {
        Task get_return_object() { return {std::coroutine_handle<promise_type>::from_promise(*this)}; }
        std::suspend_always initial_suspend() noexcept { return {}; }
        std::suspend_always final_suspend() noexcept { return {}; }
        void return_void() {}
        void unhandled_exception() {}
    };
    std::coroutine_handle<promise_type> handle;
};

Task greet(const std::string& name) {
    std::println("hello {}", name);
    co_return;
}

int main() {
    Task t = greet("somebody with a rather long name");
    t.handle.resume();
    t.handle.destroy();
}
```

```text
💥 рядок 17: AddressSanitizer: stack-use-after-scope
```

Посилання-параметр скопійовано в кадр **як посилання**. Тимчасовий рядок зник раніше, ніж співпрограма почала роботу. Правило: параметри співпрограм — **за значенням**.

Те саме з лямбдами: захоплене лежить у лямбді, а не в кадрі. Лямбда-співпрограма із захопленням небезпечна.

І не тримайте замок (`scoped_lock`) через `co_await`: продовжитися можна в іншому потоці.

## Ключовий приклад: обійти дерево

**Спосіб 1 — функція зі зворотним викликом.** Просто; зупинитися посередині незручно.

**Спосіб 2 — ітератор зі своїм стеком.** Зупиняється будь-де; обхід вивернуто навиворіт.

**Спосіб 3 — генератор:** рекурсія, як у підручнику, і зупинка будь-де.

```cpp
#include <functional>
#include <generator>
#include <memory>
#include <print>
#include <ranges>
#include <vector>

struct Node {
    int key;
    std::unique_ptr<Node> left, right;
};

void visit(const Node* n, const std::function<void(int)>& f) {
    if (!n) return;
    visit(n->left.get(), f);
    f(n->key);
    visit(n->right.get(), f);
}

class Walker {
public:
    explicit Walker(const Node* root) { descend(root); }
    const Node* next() {
        if (stack_.empty()) return nullptr;
        const Node* n = stack_.back();
        stack_.pop_back();
        descend(n->right.get());
        return n;
    }

private:
    void descend(const Node* n) {
        for (; n; n = n->left.get()) stack_.push_back(n);
    }
    std::vector<const Node*> stack_;
};

std::generator<int> walk(const Node* n) {
    if (!n) co_return;
    co_yield std::ranges::elements_of(walk(n->left.get()));
    co_yield n->key;
    co_yield std::ranges::elements_of(walk(n->right.get()));
}

std::unique_ptr<Node> node(int key, std::unique_ptr<Node> l = {}, std::unique_ptr<Node> r = {}) {
    return std::make_unique<Node>(key, std::move(l), std::move(r));
}

int main() {
    auto root = node(4, node(2, node(1), node(3)), node(5));
    visit(root.get(), [](int x) { std::print("{} ", x); });
    std::print("| ");
    Walker w(root.get());
    for (int i = 0; i < 3; ++i) std::print("{} ", w.next()->key);
    std::print("| ");
    for (int x : walk(root.get()) | std::views::take(3)) std::print("{} ", x);
    std::println("");
}
```

```text
▶ 1 2 3 4 5 | 1 2 3 | 1 2 3
```

**Урок:** співпрограма — це автомат, який пише компілятор. Беріть її там, де інакше писали б `enum State` і `switch`.

## Кілька способів зрозуміти

- **Закладка.** Закрили книжку на сторінці 57, відкрили — на сторінці 57.
- **Функція як об'єкт.** Кадр — об'єкт із полями-змінними; `resume()` — метод «далі».
- **Кухар.** Доки вода гріється (`co_await`), ріже овочі. Один кухар, багато страв; потоки — кілька кухарів.

## Передбачте

1. Виклик лінивої співпрограми без `resume`: що надрукує її тіло?

*Міркування:* нічого: зупинено до першого рядка.

2. Чи створює `co_await` потік?

*Міркування:* ні. Продовження виконає той, хто викличе `resume()`.

3. `return x;` у співпрограмі?

*Міркування:* помилка: лише `co_return`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Параметри-посилання | висяче | за значенням |
| `resume()` після `done()` | невизначена поведінка | перевіряти |
| Ніхто не кличе `destroy()` | витік кадру | RAII-обгортка |
| Довгі обчислення в циклі подій | усе стоїть | окремий потік |
| Писати свої `promise_type` у продукті | тонкі помилки | готова бібліотека |

## Шпаргалка

- `co_yield` — віддати, `co_await` — чекати, `co_return` — кінець.
- `std::generator<T>`, `elements_of` — вкладений.
- `ready` → `suspend(h)` → `resume`.
- Кадр у купі; компілятор інколи прибирає виділення.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Генератор рядків `"1"`, `"2"`, `"Fizz"`, `"4"`, `"Buzz"`, … перші 6.

### Рівень 2. Прокрутіть у голові

**2.** У якому порядку надрукується?

```cpp
#include <generator>
#include <print>

std::generator<int> numbers() {
    std::print("start ");
    co_yield 1;
    std::print("middle ");
    co_yield 2;
    std::print("end ");
}

int main() {
    auto g = numbers();
    std::print("created ");
    for (int x : g) std::print("{} ", x);
    std::println("");
}
```

### Рівень 3. Написати

**3.** Решето: генератор простих чисел без верхньої межі.

**4.** `Task<T>`, на який можна чекати з іншої співпрограми.

### Рівень 4. Глибше

**5.** Чим «безстекова» співпрограма C++ відрізняється від горутини?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <generator>
   #include <print>
   #include <ranges>
   #include <string>

   std::generator<std::string> fizz_buzz() {
       for (int i = 1;; ++i) {
           std::string s;
           if (i % 3 == 0) s += "Fizz";
           if (i % 5 == 0) s += "Buzz";
           co_yield s.empty() ? std::to_string(i) : s;
       }
   }

   int main() {
       for (const auto& s : fizz_buzz() | std::views::take(6)) std::print("{} ", s);
       std::println("");
   }
   ```

   ```text
   ▶ 1 2 Fizz 4 Buzz Fizz
   ```

2. `created start 1 middle 2 end`. Тіло почалося лише з першим запитом. `end` — коли цикл попросив третє число.

3. Один з розв'язків:

   ```cpp
   #include <generator>
   #include <map>
   #include <print>
   #include <ranges>

   std::generator<int> primes() {
       std::map<int, int> next_composite;
       for (int n = 2;; ++n) {
           auto it = next_composite.find(n);
           if (it == next_composite.end()) {
               co_yield n;
               next_composite[n * n] = n;
               continue;
           }
           int p = it->second;
           next_composite.erase(it);
           int m = n + p;
           while (next_composite.contains(m)) m += p;
           next_composite[m] = p;
       }
   }

   int main() {
       for (int p : primes() | std::views::take(12)) std::print("{} ", p);
       std::println("");
   }
   ```

   ```text
   ▶ 2 3 5 7 11 13 17 19 23 29 31 37
   ```
   Для кожного простого пам'ятаємо найближче кратне. Межі не треба.

4. Один з розв'язків:

   ```cpp
   #include <coroutine>
   #include <exception>
   #include <print>
   #include <stdexcept>
   #include <utility>
   #include <variant>

   template <class T>
   class Task {
   public:
       struct promise_type {
           std::variant<std::monostate, T, std::exception_ptr> result;
           std::coroutine_handle<> waiter = std::noop_coroutine();

           Task get_return_object() { return Task(Handle::from_promise(*this)); }
           std::suspend_always initial_suspend() noexcept { return {}; }
           auto final_suspend() noexcept {
               struct Back {
                   bool await_ready() noexcept { return false; }
                   std::coroutine_handle<> await_suspend(Handle h) noexcept { return h.promise().waiter; }
                   void await_resume() noexcept {}
               };
               return Back{};
           }
           void return_value(T v) { result.template emplace<1>(std::move(v)); }
           void unhandled_exception() { result.template emplace<2>(std::current_exception()); }
       };
       using Handle = std::coroutine_handle<promise_type>;

       Task(Task&& o) noexcept : handle_(std::exchange(o.handle_, {})) {}
       Task& operator=(Task&&) = delete;
       ~Task() {
           if (handle_) handle_.destroy();
       }

       bool await_ready() const { return false; }
       std::coroutine_handle<> await_suspend(std::coroutine_handle<> waiter) {
           handle_.promise().waiter = waiter;
           return handle_;
       }
       T await_resume() { return take(); }

       T run() {
           handle_.resume();
           return take();
       }

   private:
       explicit Task(Handle h) : handle_(h) {}
       T take() {
           auto& r = handle_.promise().result;
           if (auto* e = std::get_if<2>(&r)) std::rethrow_exception(*e);
           return std::move(std::get<1>(r));
       }
       Handle handle_;
   };

   Task<int> square(int x) {
       if (x < 0) throw std::invalid_argument("negative");
       co_return x * x;
   }

   Task<int> sum() {
       int total = 0;
       for (int i = 1; i <= 3; ++i) total += co_await square(i);
       try {
           co_await square(-1);
       } catch (const std::invalid_argument&) {
           total += 100;
       }
       co_return total;
   }

   int main() { std::println("{}", sum().run()); }
   ```

   ```text
   ▶ 114
   ```
   `await_suspend`, що повертає `handle`, **передає** керування без рекурсії: ланцюжок із мільйона не переповнить стек.

5. Горутина має власний стек, що росте: зупинитися можна з будь-якої глибини, у будь-якій функції. У C++ зупиняється лише сама співпрограма, тож `co_await` «заражає» всіх, хто її кличе. Натомість кадр має точний розмір, перемикання — це звичайний виклик, а середовище виконання не потрібне.
