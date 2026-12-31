# C++: винятки й безпека

Помилка глибоко всередині, а вирішувати, що робити, — нагорі. Виняток долітає сам, прибираючи дорогою. Мистецтво не в `try`, а в тому, щоб код **між** `throw` і `catch` лишив світ цілим.

Пов'язані нотатки: [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [18-optional-variant-and-expected.md](18-optional-variant-and-expected.md), [13-move-semantics.md](13-move-semantics.md), [[C++ — зміст]].

---

## 1. Кинути і зловити

```cpp
#include <print>
#include <stdexcept>
#include <string>

struct Trace {
    const char* name;
    ~Trace() { std::print("~{} ", name); }
};

int parse(const std::string& s) {
    Trace t{"parse"};
    if (s.empty()) throw std::invalid_argument("empty");
    return std::stoi(s);
}

void run(const std::string& s) {
    Trace t{"run"};
    try {
        std::println("{}", parse(s));
    } catch (const std::invalid_argument& e) {
        std::println("invalid: {}", e.what());
    } catch (const std::exception& e) {
        std::println("other: {}", e.what());
    }
}

int main() {
    run("42");
    run("");
    run("99999999999");
}
```

```text
▶ ~parse 42
▶ ~run ~parse invalid: empty
▶ ~run ~parse other: stoi: out of range
▶ ~run
```

- **Кидати значення, ловити за `const &`.** За значенням — зрізання.
- Перевіряють згори вниз: спершу вужчий тип.
- Між `throw` і `catch` викликаються деструктори (розмотування стека).
- `catch (...)` ловить усе; `throw;` без аргументу — кидає той самий далі.

```text
std::exception
├─ logic_error:   invalid_argument, out_of_range, domain_error
├─ runtime_error: system_error, overflow_error
├─ bad_alloc, bad_cast, bad_variant_access …
```

`logic_error` — помилка програміста, `runtime_error` — обставини.

## 2. Свій виняток

```cpp
#include <exception>
#include <print>
#include <stdexcept>
#include <string>

class ConfigError : public std::runtime_error {
public:
    ConfigError(const std::string& text, int line)
        : std::runtime_error(text + " at line " + std::to_string(line)), line_(line) {}
    int line() const noexcept { return line_; }

private:
    int line_;
};

void read() { throw ConfigError("bad key", 7); }

void start() {
    try {
        read();
    } catch (...) {
        std::throw_with_nested(std::runtime_error("cannot start"));
    }
}

void report(const std::exception& e, int depth = 0) {
    std::println("{}{}", std::string(static_cast<std::size_t>(depth) * 2, ' '), e.what());
    try {
        std::rethrow_if_nested(e);
    } catch (const std::exception& inner) {
        report(inner, depth + 1);
    }
}

int main() {
    try {
        start();
    } catch (const std::exception& e) {
        report(e);
    }
}
```

```text
▶ cannot start
▶   bad key at line 7
```

Успадковуйте від `std::exception`. Дані — полями, щоб обробник не розбирав тексту.

## 3. Гарантії

| Гарантія | Якщо виняток… |
|---|---|
| **не кидає** | його не буде (`noexcept`) |
| **сильна** | нічого не змінилося: усе або нічого |
| **базова** | об'єкт дійсний, нічого не втекло, але вміст міг змінитися |
| немає | зламано |

Базова — обов'язкова завжди. Сильна — де дешева.

```cpp
#include <print>
#include <stdexcept>
#include <string>
#include <vector>

std::string load(int id) {
    if (id == 3) throw std::runtime_error("no such id");
    return "item" + std::to_string(id);
}

class Store {
public:
    void basic(const std::vector<int>& ids) {
        items_.clear();
        for (int id : ids) items_.push_back(load(id));
    }
    void strong(const std::vector<int>& ids) {
        std::vector<std::string> fresh;
        for (int id : ids) fresh.push_back(load(id));
        items_.swap(fresh);
    }
    const std::vector<std::string>& items() const { return items_; }

private:
    std::vector<std::string> items_{"old"};
};

int main() {
    Store a, b;
    try {
        a.basic({1, 2, 3});
    } catch (const std::exception&) {
    }
    try {
        b.strong({1, 2, 3});
    } catch (const std::exception&) {
    }
    std::println("{} {}", a.items(), b.items());
}
```

```text
▶ ["item1", "item2"] ["old"]
```

Рецепт сильної: **усе, що може кинути, — збоку; потім обмін, який не кидає.**

## 4. `noexcept`

```cpp
#include <stdexcept>

void f() noexcept { throw std::runtime_error("broken promise"); }

int main() {
    try {
        f();
    } catch (...) {
    }
}
```

```text
⚠ рядок 3: 'f' has a non-throwing exception specification but can still throw [-Wexceptions]
▶ (stderr) libc++abi: terminating due to uncaught exception of type std::runtime_error: broken promise
💥 сигнал SIGABRT
```

Порушена обіцянка — `std::terminate`, `catch` не допоможе. Ставте на переміщення, `swap`, деструктори (вони й так) і прості функції доступу. Ставити всюди не варто: зняти обіцянку потім — зламати чужий код.

## 5. Конструктор і деструктор

- Конструктор не може повернути помилку, тож виняток — єдиний чесний спосіб. Уже створені поля приберуться.
- Деструктор винятків не випускає.

## 6. Ціна

Без винятку — майже нуль: таблиці лежать збоку, перевірок у коді немає. Кинутий коштує **тисячі** інструкцій. Тому виняток — для виняткового: не для «кінець файлу» й не для «користувач увів літеру».

Декотрі проєкти збирають із `-fno-exceptions` (ігри, вбудовані системи, Google). Тоді — `expected`.

## 7. Винятки між потоками

Виняток, що вилетів із функції потоку, завершує програму. Перенести — `std::exception_ptr`, а `std::async` і `std::promise` роблять це самі:

```cpp
#include <future>
#include <print>
#include <stdexcept>

int main() {
    auto result = std::async(std::launch::async, []() -> int { throw std::runtime_error("from another thread"); });
    try {
        (void)result.get();
    } catch (const std::runtime_error& e) {
        std::println("{}", e.what());
    }
}
```

```text
▶ from another thread
```

## Ключовий приклад: переказ між рахунками

Знімання вдалося, зарахування кинуло виняток.

**Спосіб 1 — `try`/`catch` і відкотити.** А якщо й відкіт кине?

**Спосіб 2 — порахувати все на копіях, потім обміняти.**

**Спосіб 3 — сторож,** що відкочує в деструкторі, доки не скасовано.

```cpp
#include <map>
#include <print>
#include <stdexcept>
#include <string>
#include <utility>

using Accounts = std::map<std::string, int>;

void deposit(Accounts& a, const std::string& to, int sum) {
    if (!a.contains(to)) throw std::invalid_argument("no account " + to);
    a[to] += sum;
}

void with_copy(Accounts& accounts, const std::string& from, const std::string& to, int sum) {
    Accounts next = accounts;
    next.at(from) -= sum;
    deposit(next, to, sum);
    accounts.swap(next);
}

void with_guard(Accounts& accounts, const std::string& from, const std::string& to, int sum) {
    struct Undo {
        int& balance;
        int sum;
        bool active = true;
        ~Undo() {
            if (active) balance += sum;
        }
    };
    int& balance = accounts.at(from);
    balance -= sum;
    Undo undo{balance, sum};
    deposit(accounts, to, sum);
    undo.active = false;
}

int main() {
    Accounts accounts{{"ann", 100}, {"bob", 0}};
    for (auto transfer : {with_copy, with_guard}) {
        transfer(accounts, "ann", "bob", 10);
        try {
            transfer(accounts, "ann", "nobody", 50);
        } catch (const std::invalid_argument& e) {
            std::println("{} {}", e.what(), accounts);
        }
    }
}
```

```text
▶ no account nobody {"ann": 90, "bob": 10}
▶ no account nobody {"ann": 80, "bob": 20}
```

**Урок:** найпростіше — перевірити все наперед. Не можна — копія й обмін. Копія дорога — сторож.

## Кілька способів зрозуміти

- **Пожежна драбина.** Виняток спускається поверхами, на кожному гасячи світло.
- **Чернетка.** Сильна гарантія — пишемо на чернетці, чистовик міняємо одним рухом.
- **Скринька скарг.** `catch` ставте там, де є **що вирішити**, а не в кожній функції.

## Передбачте

1. `catch (std::exception e)` для `invalid_argument("x")` — що дасть `e.what()`?

*Міркування:* зрізаний об'єкт: загальний текст `std::exception`, а не `x`.

2. Під час розмотування деструктор кинув ще один виняток.

*Міркування:* `terminate`.

3. `throw e;` чи `throw;` усередині `catch (const std::exception& e)`?

*Міркування:* `throw e` кине зрізану копію, `throw;` — оригінал.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `catch (...) {}` | помилка зникла | обробити або не ловити |
| Ловити за значенням | зрізання | `const &` |
| `throw new Error` | витік, не зловлять | `throw Error{…}` |
| Виняток для звичайного перебігу | повільно | `optional`, `expected` |
| Змінити стан, потім кинути | напівзмінений об'єкт | спершу те, що кидає |

## Шпаргалка

- Кидати значення, ловити `const &`, далі — `throw;`.
- Збоку → обмін.
- `noexcept`: переміщення, `swap`, деструктор.
- Один `try` у `main`, решта — де є рішення.

## Задачі для закріплення

### Рівень 1. Основи

**1.** У якому порядку надрукується?

```cpp
#include <print>
#include <stdexcept>

struct T {
    int id;
    ~T() { std::print("~{} ", id); }
};

void f() {
    T a{1};
    T b{2};
    throw std::logic_error("x");
}

int main() {
    try {
        T c{3};
        f();
        std::print("never ");
    } catch (const std::exception&) {
        std::print("caught ");
    }
    std::println("end");
}
```

### Рівень 2. Знайти

**2.** Яка гарантія в `void add(T x) { ++count_; data_.push_back(x); }`?

### Рівень 3. Написати

**3.** `retry(n, f)`: повторити до `n` разів, останній виняток випустити.

**4.** Функція, що перетворює будь-який виняток на код для бібліотеки C.

### Рівень 4. Глибше

**5.** Чому `std::stack::pop()` нічого не повертає?

### Відповіді

1. `~2 ~1 ~3 caught end`. Розмотування прибирає все до самого `catch`, і лише тоді виконується обробник.

2. Ніякої доброї: якщо `push_back` кине, `count_` уже збільшено, і правило «`count_` = розмір» зламано. Поміняйте рядки місцями: `push_back` має сильну гарантію, а `++` не кидає.

3. Один з розв'язків:

   ```cpp
   #include <print>
   #include <stdexcept>

   auto retry(int attempts, auto f) {
       for (int i = 1;; ++i) {
           try {
               return f();
           } catch (const std::runtime_error&) {
               if (i >= attempts) throw;
           }
       }
   }

   int main() {
       int calls = 0;
       int value = retry(3, [&] {
           if (++calls < 3) throw std::runtime_error("network");
           return 42;
       });
       std::println("{} {}", value, calls);
       try {
           retry(2, []() -> int { throw std::runtime_error("still down"); });
       } catch (const std::exception& e) {
           std::println("{}", e.what());
       }
   }
   ```

   ```text
   ▶ 42 3
   ▶ still down
   ```
   Ловимо лише `runtime_error`: помилку програміста повторювати немає сенсу.

4. Один з розв'язків:

   ```cpp
   #include <exception>
   #include <print>
   #include <new>
   #include <stdexcept>
   #include <vector>

   enum Status { status_ok = 0, status_bad_argument = 1, status_no_memory = 2, status_unknown = 3 };

   Status guarded(auto f) noexcept {
       try {
           f();
           return status_ok;
       } catch (const std::invalid_argument&) {
           return status_bad_argument;
       } catch (const std::bad_alloc&) {
           return status_no_memory;
       } catch (...) {
           return status_unknown;
       }
   }

   extern "C" int library_sum(const int* data, int n, int* out) {
       return guarded([&] {
           if (!data || !out || n < 0) throw std::invalid_argument("null");
           int sum = 0;
           for (int i = 0; i < n; ++i) sum += data[i];
           *out = sum;
       });
   }

   int main() {
       int data[] = {1, 2, 3}, sum = 0;
       int first = library_sum(data, 3, &sum);
       std::println("{} {} {}", first, sum, library_sum(nullptr, 1, &sum));
   }
   ```

   ```text
   ▶ 0 6 1
   ```
   Виняток не повинен вилетіти в код C: там ніхто не вміє розмотувати.

5. Якби він повертав значення, його довелося б скопіювати **після** вилучення. Виняток під час копії — елемент утрачено назавжди. Окремі `top()` і `pop()` дають сильну гарантію. Нині переміщення зазвичай не кидає, але інтерфейс лишився.
