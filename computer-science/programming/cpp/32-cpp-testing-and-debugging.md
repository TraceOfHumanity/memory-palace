# C++: тестування й налагодження

У мові, де помилка може мовчати роками, тести — не формальність. Але тест без санітайзера бачить лише неправильну відповідь, а не правильну, отриману випадково. Разом вони — сітка, крізь яку мало що проходить.

Пов'язані нотатки: [24-cmake-and-dependencies.md](24-cmake-and-dependencies.md), [25-cpp-undefined-behavior-and-sanitizers.md](25-cpp-undefined-behavior-and-sanitizers.md), [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md), [[C++ — зміст]].

---

## 1. GoogleTest

`wallet.hpp`

```cpp
#pragma once

#include <stdexcept>
#include <vector>

class Wallet {
public:
    explicit Wallet(int start = 0) : balance_(start) {}
    int balance() const { return balance_; }
    void pay(int sum) {
        if (sum <= 0) throw std::invalid_argument("sum must be positive");
        if (sum > balance_) throw std::runtime_error("not enough");
        balance_ -= sum;
        history_.push_back(sum);
    }
    const std::vector<int>& history() const { return history_; }

private:
    int balance_;
    std::vector<int> history_;
};
```

`wallet_test.cpp`

```cpp
#include "wallet.hpp"

#include <gmock/gmock.h>
#include <gtest/gtest.h>

using testing::ElementsAre;

TEST(Wallet, StartsEmpty) { EXPECT_EQ(Wallet{}.balance(), 0); }

class RichWallet : public testing::Test {
protected:
    Wallet wallet{100};
};

TEST_F(RichWallet, PaysAndRemembers) {
    wallet.pay(30);
    wallet.pay(20);
    EXPECT_EQ(wallet.balance(), 50);
    EXPECT_THAT(wallet.history(), ElementsAre(30, 20));
}

TEST_F(RichWallet, FailureChangesNothing) {
    EXPECT_THROW(wallet.pay(500), std::runtime_error);
    EXPECT_EQ(wallet.balance(), 100);
    EXPECT_TRUE(wallet.history().empty());
}

class BadSum : public testing::TestWithParam<int> {};
TEST_P(BadSum, IsRejected) { EXPECT_THROW(Wallet{10}.pay(GetParam()), std::invalid_argument); }
INSTANTIATE_TEST_SUITE_P(Values, BadSum, testing::Values(0, -1, -1000));

TEST(Wallet, Broken) { EXPECT_EQ(Wallet{5}.balance(), 6) << "shows how a failure looks"; }
```

```sh
./wallet_test --gtest_brief=1 | grep -vE 'ms total|^Running main'
./wallet_test --gtest_filter='RichWallet.*:Values*' | tail -1
```

```text
$ ./wallet_test --gtest_brief=1 | grep -vE 'ms total|^Running main'
wallet_test.cpp:32: Failure
Expected equality of these values:
  Wallet{5}.balance()
    Which is: 5
  6
shows how a failure looks

[  FAILED  ] Wallet.Broken (0 ms)
[  PASSED  ] 6 tests.
$ ./wallet_test --gtest_filter='RichWallet.*:Values*' | tail -1
[  PASSED  ] 5 tests.
```

| | |
|---|---|
| `EXPECT_…` | записати невдачу й іти далі |
| `ASSERT_…` | зупинити цей тест: далі немає сенсу |
| `EXPECT_DOUBLE_EQ`, `EXPECT_NEAR` | дробові |
| `EXPECT_THAT(x, матчер)` | контейнери, частини |

Кожен тест дістає **новий** об'єкт `RichWallet`. Catch2 і doctest — те саме іншим синтаксисом.

## 2. Без підробок і з ними

Замінити годинник, мережу, базу — через інтерфейс або параметр шаблону:

```cpp
#include <cassert>
#include <functional>
#include <print>
#include <string>
#include <vector>

struct Mailer {
    virtual ~Mailer() = default;
    virtual void send(const std::string& to) = 0;
};

class Signup {
public:
    Signup(Mailer& mailer, std::function<int()> now) : mailer_(mailer), now_(std::move(now)) {}
    int add(const std::string& email) {
        mailer_.send(email);
        return now_();
    }

private:
    Mailer& mailer_;
    std::function<int()> now_;
};

struct FakeMailer : Mailer {
    std::vector<std::string> sent;
    void send(const std::string& to) override { sent.push_back(to); }
};

int main() {
    FakeMailer mailer;
    Signup signup(mailer, [] { return 1000; });
    assert(signup.add("a@example.com") == 1000);
    assert(mailer.sent == std::vector<std::string>{"a@example.com"});
    std::println("ok");
}
```

```text
▶ ok
```

Проста підробка, що запам'ятовує, зрозуміліша за gmock з очікуваннями. Підміняйте лише те, що повільне або чуже.

## 3. Властивості

Замість окремих прикладів — твердження для **всіх** входів і генератор випадкових:

```cpp
#include <algorithm>
#include <cassert>
#include <print>
#include <random>
#include <string>
#include <utility>
#include <vector>

using Runs = std::vector<std::pair<char, int>>;

Runs encode(const std::string& s) {
    Runs out;
    for (char c : s) {
        if (!out.empty() && out.back().first == c) ++out.back().second;
        else out.emplace_back(c, 1);
    }
    return out;
}
std::string decode(const Runs& runs) {
    std::string s;
    for (auto [c, n] : runs) s.append(static_cast<std::size_t>(n), c);
    return s;
}

int main() {
    std::mt19937 random{42};
    for (int i = 0; i < 2000; ++i) {
        std::string s(random() % 20, ' ');
        for (char& c : s) c = static_cast<char>('a' + random() % 3);
        auto runs = encode(s);
        assert(decode(runs) == s);
        assert(std::ranges::adjacent_find(runs, {}, &std::pair<char, int>::first) == runs.end());
    }
    std::println("2000 random strings ok");
}
```

```text
▶ 2000 random strings ok
```

Добрі властивості: туди й назад; порівняння з повільним, але очевидним; «результат упорядкований і містить ті самі елементи». Зерно закріплене, щоб невдачу можна було повторити.

## 4. Фазинг

`fuzz.cpp`

```cpp
#include <cstddef>
#include <cstdint>
#include <string_view>

int parse(std::string_view s) {
    if (s.size() > 2 && s[0] == 'H' && s[1] == 'I' && s[2] == '!') return s[s.size() + 5];
    return 0;
}

extern "C" int LLVMFuzzerTestOneInput(const std::uint8_t* data, std::size_t size) {
    static volatile int sink;
    sink = parse({reinterpret_cast<const char*>(data), size});
    return 0;
}
```

```sh
./fuzz -seed=1 -max_total_time=10 2>&1 | grep -oE 'heap-buffer-overflow|Test unit written' | sort -u
```

```text
heap-buffer-overflow
Test unit written
```

`sink` потрібен, щоб оптимізатор не викинув виклик із невживаним результатом: тоді фазер мовчки не перевіряв би нічого.

libFuzzer змінює вхід, стежачи, які гілки виконано, і сам складає `HI!`. Найкраще для всього, що читає чужі дані: розбір, декодери, протоколи.

## 5. Налагоджувач

| Дія | lldb | gdb |
|---|---|---|
| точка зупинки | `b main.cpp:12`, `b Wallet::pay` | те саме |
| з умовою | `br mod -c 'sum > 100'` | `break … if sum > 100` |
| запустити, далі | `r`, `c` | те саме |
| крок, усередину, назовні | `n`, `s`, `finish` | те саме |
| стек, кадр | `bt`, `f 2` | те саме |
| показати | `p balance_`, `v` | `p balance_`, `info locals` |
| хто змінив змінну | `w s v balance_` | `watch balance_` |
| зупинитися на `throw` | `b __cxa_throw` | `catch throw` |

Збирайте `-O0 -g`. `rr` (Linux) записує виконання й дає йти **назад**.

## 6. Прочитати помилку компілятора

1. Перша помилка; решта часто — наслідки.
2. Рядок **вашого** файлу: шукайте «requested here» чи «in instantiation of».
3. «candidate ignored: …» — чому не підійшло кожне перевантаження.
4. Концепти: «because … does not satisfy …» — і є відповідь.

`undefined symbol: vtable for X` — не визначено віртуальну функцію. `use of deleted function` — десь копіюють те, що не копіюється.

## 7. Покриття

```sh
./cov --gtest_filter=Wallet.StartsEmpty > /dev/null && llvm-profdata merge default.profraw -o a.profdata && llvm-cov report ./cov -instr-profile=a.profdata wallet.hpp | tail -1 | awk '{print "lines covered:", $10}'
./cov --gtest_filter=-*Broken > /dev/null && llvm-profdata merge default.profraw -o a.profdata && llvm-cov report ./cov -instr-profile=a.profdata wallet.hpp | tail -1 | awk '{print "lines covered:", $10}'
```

```text
$ ./cov --gtest_filter=Wallet.StartsEmpty > /dev/null && llvm-profdata merge default.profraw -o a.profdata && llvm-cov report ./cov -instr-profile=a.profdata wallet.hpp | tail -1 | awk '{print "lines covered:", $10}'
lines covered: 22.22%
$ ./cov --gtest_filter=-*Broken > /dev/null && llvm-profdata merge default.profraw -o a.profdata && llvm-cov report ./cov -instr-profile=a.profdata wallet.hpp | tail -1 | awk '{print "lines covered:", $10}'
lines covered: 100.00%
```

Покриття показує, **чого не перевірено**, а не що перевірено добре.

## Ключовий приклад: перевірити своє сортування

**Спосіб 1 — приклади:** порожній, один, повтори, вже впорядкований.

**Спосіб 2 — порівняти з `std::sort`** на випадкових.

**Спосіб 3 — санітайзер** під обома: ловить вихід за межі, навіть якщо відповідь правильна.

```cpp
#include <algorithm>
#include <cassert>
#include <print>
#include <random>
#include <vector>

void insertion_sort(std::vector<int>& v) {
    for (std::size_t i = 1; i < v.size(); ++i) {
        int x = v[i];
        std::size_t j = i;
        for (; j > 0 && v[j - 1] > x; --j) v[j] = v[j - 1];
        v[j] = x;
    }
}

std::vector<int> sorted(std::vector<int> v) {
    insertion_sort(v);
    return v;
}

int main() {
    assert(sorted({}).empty());
    assert((sorted({1}) == std::vector{1}));
    assert((sorted({2, 1, 2}) == std::vector{1, 2, 2}));
    std::mt19937 random{7};
    for (int n = 0; n < 300; ++n) {
        std::vector<int> v(random() % 30);
        for (int& x : v) x = static_cast<int>(random() % 10);
        auto expected = v;
        std::ranges::sort(expected);
        assert(sorted(v) == expected);
    }
    std::println("ok");
}
```

```text
▶ ok
```

**Урок:** приклади перевіряють те, про що ви подумали; випадкові дані — те, про що ні.

## Кілька способів зрозуміти

- **Пожежні навчання.** Тест невдачі важливіший за тест успіху: успіх і так видно.
- **Рентген.** Санітайзер бачить тріщину, доки кістка ще тримає.
- **Наука.** Помилка — гіпотеза: «якщо причина X, то побачу Y». Перевіряйте гіпотезу, а не все підряд.

## Передбачте

1. Тест зелений, але санітайзер повідомив про читання за межами. Чи можна випускати?

*Міркування:* ні: відповідь правильна випадково.

2. `EXPECT_EQ(0.1 + 0.2, 0.3)`?

*Міркування:* невдача. `EXPECT_DOUBLE_EQ` дозволяє чотири одиниці останнього розряду.

3. Помилка зникає, щойно додали `println`. Що підозрювати?

*Міркування:* гонку або невизначену поведінку: змінилося розташування чи час.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Тести лише в `Debug` | помилки `-O2` не видно | обидві збірки |
| Спільний стан між тестами | залежність від порядку | фікстура; `--gtest_shuffle` |
| `sleep` у тестах | повільно й крихко | підмінити годинник |
| Перевіряти приватне | тест ламається від кожної зміни | поведінка ззовні |
| Випадкове зерно без запису | не повторити | надрукувати зерно |

## Шпаргалка

- CI: `Debug` + `address,undefined`; окремо `thread`; `Release`.
- `--gtest_filter`, `--gtest_repeat=100 --gtest_shuffle`.
- Чужий вхід → фазинг.
- Зловили помилку → спершу тест, що падає.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які випадки перевірити для `split(text, separator)`?

### Рівень 2. Знайти

**2.** Чому тест інколи падає? `EXPECT_EQ(*unordered.begin(), "a");`

### Рівень 3. Написати

**3.** Мініатюрна бібліотека тестів: `TEST(name) { CHECK(x == y); }` із реєстрацією.

**4.** Тест, що перевіряє: функція не робить жодної копії.

### Рівень 4. Глибше

**5.** Що таке мутаційне тестування?

### Відповіді

1. Порожній рядок; без роздільника; роздільник на початку, в кінці, двічі поспіль; рядок із самого роздільника. І властивість: `join(split(s))` дає `s`.

2. Порядок у `unordered_map` не визначено: залежить від бібліотеки, версії, історії вставок. `EXPECT_THAT(v, UnorderedElementsAre(…))`.

3. Один з розв'язків:

   ```cpp
   #include <functional>
   #include <print>
   #include <source_location>
   #include <string>
   #include <vector>

   struct TestCase {
       std::string name;
       std::function<void()> body;
   };
   inline std::vector<TestCase>& registry() {
       static std::vector<TestCase> tests;
       return tests;
   }
   inline int failures = 0;

   struct Register {
       Register(std::string name, std::function<void()> body) { registry().push_back({std::move(name), std::move(body)}); }
   };

   void check(bool ok, const char* text, std::source_location where = std::source_location::current()) {
       if (ok) return;
       ++failures;
       std::println("  failed at line {}: {}", where.line(), text);
   }

   #define TEST(name)                                  \
       static void test_##name();                      \
       static Register register_##name{#name, test_##name}; \
       static void test_##name()
   #define CHECK(condition) check((condition), #condition)

   TEST(addition) { CHECK(1 + 1 == 2); }
   TEST(broken) { CHECK(2 * 2 == 5); }

   int main() {
       for (const auto& [name, body] : registry()) {
           int before = failures;
           body();
           std::println("{} {}", failures == before ? "ok  " : "FAIL", name);
       }
       return failures ? 1 : 0;
   }
   ```

   ```text
   ▶ ok   addition
   ▶   failed at line 34: 2 * 2 == 5
   ▶ FAIL broken
   ↩ код виходу 1
   ```
   Макрос потрібен лише для двох речей: текст умови (`#condition`) і реєстрація до `main`.

4. Один з розв'язків:

   ```cpp
   #include <cassert>
   #include <print>
   #include <utility>
   #include <vector>

   struct Spy {
       static inline int copies = 0;
       Spy() = default;
       Spy(const Spy&) { ++copies; }
       Spy(Spy&&) noexcept = default;
       Spy& operator=(Spy&&) noexcept = default;
   };

   template <class T>
   std::vector<T> reversed(std::vector<T> v) {
       std::vector<T> out;
       out.reserve(v.size());
       while (!v.empty()) {
           out.push_back(std::move(v.back()));
           v.pop_back();
       }
       return out;
   }

   int main() {
       std::vector<Spy> v(5);
       auto r = reversed(std::move(v));
       assert(Spy::copies == 0 && r.size() == 5);
       std::println("{}", Spy::copies);
   }
   ```

   ```text
   ▶ 0
   ```

5. Інструмент (для C++ — Mull) сам псує код: `<` на `<=`, `+` на `-`, викидає виклик, — і запускає тести. Якщо вони лишилися зеленими, це місце насправді не перевірено, хоч покриття й показує 100 %.
