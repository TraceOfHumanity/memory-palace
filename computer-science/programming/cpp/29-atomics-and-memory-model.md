# C++: атомарні й модель пам'яті

Ви написали: спершу дані, потім прапорець. Інший потік побачив прапорець — а даних ще немає. Ні компілятор, ні процесор не зобов'язані зберігати ваш порядок для чужих очей, доки ви про це не попросите. Модель пам'яті — мова таких прохань.

Пов'язані нотатки: [28-cpp-threads-and-synchronization.md](28-cpp-threads-and-synchronization.md), [атомарні в C](../c/30-atomics.md), [26-allocators-and-memory-layout.md](26-allocators-and-memory-layout.md), [[C++ — зміст]].

---

## 1. `std::atomic`

```cpp
#include <atomic>
#include <print>
#include <thread>

int main() {
    std::atomic<int> counter = 0;
    std::atomic<int> maximum = 0;
    auto work = [&](int base) {
        for (int i = 0; i < 1000; ++i) {
            counter.fetch_add(1);
            int seen = maximum.load();
            while (seen < base + i && !maximum.compare_exchange_weak(seen, base + i)) {
            }
        }
    };
    {
        std::jthread a(work, 0), b(work, 500);
    }
    std::println("{} {} {}", counter.load(), maximum.load(), counter.is_lock_free());
}
```

```text
▶ 2000 1499 true
```

- Кожна дія неподільна: `++`, `fetch_add`, `exchange`.
- `x = x + 1` для атомарного — **дві** дії, між ними можна втрутитися.
- `compare_exchange_weak(очікуване, нове)`: «якщо досі очікуване — запиши». Невдача оновлює `очікуване`, тому пишуть у циклі. На цьому стоїть увесь код без замків.

## 2. Порядок

```cpp
#include <atomic>
#include <print>
#include <thread>

int main() {
    int data = 0;
    std::atomic<bool> ready = false;
    {
        std::jthread reader([&] {
            while (!ready.load(std::memory_order_acquire)) std::this_thread::yield();
            std::println("{}", data);
        });
        std::jthread writer([&] {
            data = 42;
            ready.store(true, std::memory_order_release);
        });
    }
}
```

```text
▶ 42
```

`release` каже: «усе, що я зробив **до** цього, видно тому, хто побачить це значення». `acquire` — «побачив значення — бачу й усе перед ним». Звичайний `data` захищено без замка: між записом і читанням є **відношення «сталося раніше»**.

З `relaxed` замість обох той самий код — гонка:

```cpp
#include <atomic>
#include <print>
#include <thread>

int main() {
    int data = 0;
    std::atomic<bool> ready = false;
    {
        std::jthread reader([&] {
            while (!ready.load(std::memory_order_relaxed)) std::this_thread::yield();
            std::println("{}", data == 42);
        });
        std::jthread writer([&] {
            data = 42;
            ready.store(true, std::memory_order_relaxed);
        });
    }
}
```

```text
▶ true
💥 рядок 11: ThreadSanitizer: data race
```

| Порядок | Обіцяє | Для |
|---|---|---|
| `seq_cst` (типовий) | усі потоки бачать один спільний порядок | коли сумніваєтеся |
| `acquire` / `release` | пара «опублікував — прочитав» | прапорці, вказівники |
| `acq_rel` | обидва, для `fetch_add` тощо | лічильники посилань |
| `relaxed` | лише неподільність | лічильники статистики |

Починайте з типового. Послаблюйте лише з виміром і доказом.

## 3. Чому переставляють

Компілятор — щоб менше читати пам'ять. Процесор — запис потрапляє спершу у власний буфер ядра, сусіди бачать його пізніше. x86 переставляє мало, ARM (Apple Silicon, телефони) — багато. Тому код «працював на Intel» нічого не доводить.

## 4. Чекати без замка

```cpp
#include <atomic>
#include <print>
#include <thread>

int main() {
    std::atomic<int> stage = 0;
    {
        std::jthread worker([&] {
            stage.wait(0);
            stage.store(2);
            stage.notify_one();
        });
        stage.store(1);
        stage.notify_one();
        stage.wait(1);
    }
    std::println("{}", stage.load());
}
```

```text
▶ 2
```

`wait(старе)` спить, доки значення дорівнює старому. Без `condition_variable` і м'ютекса.

## 5. Стек без замка

```cpp
#include <atomic>
#include <print>
#include <thread>
#include <vector>

template <class T>
class LockFreeStack {
    struct Node {
        T value;
        Node* next;
    };

public:
    ~LockFreeStack() { take_all([](const T&) {}); }

    void push(T value) {
        Node* node = new Node{std::move(value), head_.load(std::memory_order_relaxed)};
        while (!head_.compare_exchange_weak(node->next, node, std::memory_order_release, std::memory_order_relaxed)) {
        }
    }

    template <class F>
    void take_all(F f) {
        Node* node = head_.exchange(nullptr, std::memory_order_acquire);
        while (node) {
            f(node->value);
            delete std::exchange(node, node->next);
        }
    }

private:
    std::atomic<Node*> head_ = nullptr;
};

int main() {
    LockFreeStack<int> stack;
    {
        std::vector<std::jthread> threads;
        for (int t = 0; t < 4; ++t) {
            threads.emplace_back([&] {
                for (int i = 1; i <= 100; ++i) stack.push(i);
            });
        }
    }
    int sum = 0;
    stack.take_all([&](int x) { sum += x; });
    std::println("{}", sum);
}
```

```text
▶ 20200
```

Забирати **все разом** просто. Забирати по одному — ні: доки ви читаєте `node->next`, інший потік може звільнити вузол, а його адресу повернути новому (проблема ABA). Ліки — небезпечні вказівники, епохи, RCU. Беріть готове: `folly`, `moodycamel::ConcurrentQueue`.

## 6. Коли атомарні, а коли м'ютекс

- Одне число чи прапорець — атомарне.
- Два поля, що мають збігатися, — м'ютекс. Два атомарні **не** складаються в одне атомарне.
- «Без замків» не означає «швидше»: суперечка за рядок кешу лишається.

## Ключовий приклад: лічильник відвідувань

**Спосіб 1 — `atomic` із типовим порядком.** Правильно, просто.

**Спосіб 2 — `relaxed`.** Лічильник ні про що інше не сповіщає — порядок не потрібен.

**Спосіб 3 — кожному потокові свій лічильник** у власному рядку кешу; читач додає.

`hits.cpp`

```cpp
#include <array>
#include <atomic>
#include <chrono>
#include <print>
#include <thread>
#include <vector>

constexpr int threads = 4, loops = 2'000'000;

struct alignas(128) Slot {
    std::atomic<long> value = 0;
};

double run(auto body) {
    auto start = std::chrono::steady_clock::now();
    {
        std::vector<std::jthread> pool;
        for (std::size_t t = 0; t < threads; ++t) {
            pool.emplace_back([=] {
                for (int i = 0; i < loops; ++i) body(t);
            });
        }
    }
    return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
}

int main() {
    static std::atomic<long> strict = 0, relaxed = 0;
    static std::array<Slot, threads> slots;
    double a = run([](std::size_t) { strict.fetch_add(1); });
    double b = run([](std::size_t) { relaxed.fetch_add(1, std::memory_order_relaxed); });
    double c = run([](std::size_t t) { slots[t].value.fetch_add(1, std::memory_order_relaxed); });
    long sum = 0;
    for (const auto& s : slots) sum += s.value;
    std::println("{} {} {} | separate slots over 3 times faster: {}", strict.load(), relaxed.load(), sum, std::min(a, b) > 3 * c);
}
```

```sh
./hits
```

```text
8000000 8000000 8000000 | separate slots over 3 times faster: true
```

**Урок:** послаблення порядку дає відсотки, розділення даних — рази.

## Кілька способів зрозуміти

- **Пошта.** `release` — запечатати лист і вкинути; `acquire` — дістати й прочитати. Усе, що в конверті, видно.
- **Чутки.** `relaxed`: число правильне, але хто що чув раніше — невідомо.
- **Нотатки на дошці.** Кожне ядро пише спершу у свій блокнот; бар'єр — переписати на спільну дошку.

## Передбачте

1. `std::atomic<std::string>`?

*Міркування:* не збереться: тип має копіюватися побайтово. Є `std::atomic<std::shared_ptr<T>>`.

2. `std::atomic<Big>` на 100 байтів?

*Міркування:* працює, але всередині — замок: `is_lock_free()` хибне.

3. Прапорець `bool stop` без `atomic`, цикл `while (!stop)`.

*Міркування:* гонка; компілятор прочитає раз і зробить цикл вічним.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `if (a.load() > 0) a--;` | між ними втрутилися | `compare_exchange` |
| `relaxed` для публікації даних | гонка | `release` / `acquire` |
| `volatile` замість `atomic` | жодних гарантій | `atomic` |
| Порожній цикл очікування | 100 % ядра | `wait`/`notify` |
| Свій алгоритм без замків | помилка раз на місяць | перевірена бібліотека |

## Шпаргалка

- Сумнів → м'ютекс; число → `atomic`; статистика → `relaxed`.
- Публікація: `store(release)` → `load(acquire)`.
- `while (!x.compare_exchange_weak(old, f(old))) {}`
- `alignas(128)` між гарячими лічильниками.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Де досить `relaxed`: а) лічильник запитів для графіка; б) «дані готові»; в) зменшення лічильника посилань перед звільненням?

### Рівень 2. Прокрутіть у голові

**2.** `x` та `y` атомарні й нульові. Перший потік: `x = 1; r1 = y;`. Другий: `y = 1; r2 = x;`. Чи можливо `r1 == 0 && r2 == 0`?

### Рівень 3. Написати

**3.** Спінлок, що працює з `scoped_lock`.

**4.** Черга для одного письменника й одного читача без замків.

### Рівень 4. Глибше

**5.** Чому `shared_ptr` збільшує лічильник з `relaxed`, а зменшує з `acq_rel`?

### Відповіді

1. Лише а). Для б) — `release`/`acquire`. Для в) — `acq_rel`: той, хто звільняє, мусить бачити всі чужі дії з об'єктом.

2. Із типовим `seq_cst` — ні: у спільному порядку один із записів перший, і другий потік його побачить. З `release`/`acquire` чи `relaxed` — **так**, навіть на x86: обидва записи ще в буферах своїх ядер.

3. Один з розв'язків:

   ```cpp
   #include <atomic>
   #include <mutex>
   #include <print>
   #include <thread>

   class SpinLock {
   public:
       void lock() {
           while (locked_.exchange(true, std::memory_order_acquire)) locked_.wait(true, std::memory_order_relaxed);
       }
       void unlock() {
           locked_.store(false, std::memory_order_release);
           locked_.notify_one();
       }

   private:
       std::atomic<bool> locked_ = false;
   };

   int main() {
       SpinLock spin;
       int counter = 0;
       auto work = [&] {
           for (int i = 0; i < 1000; ++i) {
               std::scoped_lock lock(spin);
               ++counter;
           }
       };
       {
           std::jthread a(work), b(work);
       }
       std::println("{}", counter);
   }
   ```

   ```text
   ▶ 2000
   ```
   Досить `lock` і `unlock` — решту дає `scoped_lock`. У справжньому коді беріть `std::mutex`: він уміє й покрутитися, і заснути.

4. Один з розв'язків:

   ```cpp
   #include <array>
   #include <atomic>
   #include <cstddef>
   #include <optional>
   #include <print>
   #include <thread>

   template <class T, std::size_t N>
   class SpscQueue {
   public:
       bool push(T value) {
           std::size_t tail = tail_.load(std::memory_order_relaxed);
           std::size_t next = (tail + 1) % N;
           if (next == head_.load(std::memory_order_acquire)) return false;
           data_[tail] = std::move(value);
           tail_.store(next, std::memory_order_release);
           return true;
       }
       std::optional<T> pop() {
           std::size_t head = head_.load(std::memory_order_relaxed);
           if (head == tail_.load(std::memory_order_acquire)) return std::nullopt;
           T value = std::move(data_[head]);
           head_.store((head + 1) % N, std::memory_order_release);
           return value;
       }

   private:
       std::array<T, N> data_{};
       alignas(128) std::atomic<std::size_t> head_ = 0;
       alignas(128) std::atomic<std::size_t> tail_ = 0;
   };

   int main() {
       SpscQueue<int, 16> queue;
       long sum = 0;
       {
           std::jthread producer([&] {
               for (int i = 1; i <= 1000; ++i) {
                   while (!queue.push(i)) std::this_thread::yield();
               }
           });
           std::jthread consumer([&] {
               for (int got = 0; got < 1000;) {
                   if (auto x = queue.pop()) {
                       sum += *x;
                       ++got;
                   } else {
                       std::this_thread::yield();
                   }
               }
           });
       }
       std::println("{}", sum);
   }
   ```

   ```text
   ▶ 500500
   ```
   Кожен індекс змінює лише один потік — тому `compare_exchange` не потрібен.

5. Щоб збільшити, вже треба мати посилання: об'єкт точно живий, порядок ні на що не впливає. Зменшення до нуля означає звільнення: останній власник мусить побачити все, що з об'єктом робили інші (`acquire`), а кожен попередній — показати свої дії (`release`).
