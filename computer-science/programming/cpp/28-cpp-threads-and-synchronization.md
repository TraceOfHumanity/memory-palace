# C++: потоки й синхронізація

Два потоки збільшують той самий лічильник — і губиться половина. Це не «рідкісний збіг», а невизначена поведінка. Правило одне: спільне й змінне має бути захищене. Решта — як захистити, не заблокувавши самих себе.

Пов'язані нотатки: [29-atomics-and-memory-model.md](29-atomics-and-memory-model.md), [31-cpp-coroutines.md](31-cpp-coroutines.md), [потоки в C](../c/29-threads.md), [[C++ — зміст]].

---

## 1. `jthread`

```cpp
#include <print>
#include <thread>
#include <vector>

int main() {
    std::vector<int> results(4);
    {
        std::vector<std::jthread> threads;
        for (std::size_t i = 0; i < results.size(); ++i) {
            threads.emplace_back([&results, i] { results[i] = static_cast<int>(i * i); });
        }
    }
    std::println("{}", results);
}
```

```text
▶ [0, 1, 4, 9]
```

- `std::jthread` чекає на завершення в деструкторі. `std::thread` без `join()` завершує програму — беріть `jthread`.
- Аргументи **копіюються**; посилання — через `std::ref` або лямбду.
- Кожен потік писав у **свій** елемент — захисту не треба.
- Скільки: `std::thread::hardware_concurrency()` для обчислень.

## 2. Гонка даних

```cpp
#include <print>
#include <thread>

int main() {
    int counter = 0;
    auto work = [&counter] {
        for (int i = 0; i < 1000; ++i) ++counter;
    };
    {
        std::jthread a(work), b(work);
    }
    std::println("{}", counter > 0);
}
```

```text
▶ true
💥 рядок 7: ThreadSanitizer: data race
```

`++counter` — прочитати, додати, записати. Двоє прочитали 5, обидва записали 6. **Гонка**: двоє звертаються до того самого, хоча б один пише, без синхронізації. `-fsanitize=thread` її бачить, навіть якщо число вийшло правильне.

## 3. М'ютекс

```cpp
#include <map>
#include <mutex>
#include <print>
#include <string>
#include <thread>
#include <vector>

class Counter {
public:
    void add(const std::string& key) {
        std::scoped_lock lock(mutex_);
        ++counts_[key];
    }
    int get(const std::string& key) const {
        std::scoped_lock lock(mutex_);
        auto it = counts_.find(key);
        return it == counts_.end() ? 0 : it->second;
    }

private:
    mutable std::mutex mutex_;
    std::map<std::string, int> counts_;
};

int main() {
    Counter counter;
    {
        std::vector<std::jthread> threads;
        for (int t = 0; t < 4; ++t) {
            threads.emplace_back([&] {
                for (int i = 0; i < 1000; ++i) counter.add("hits");
            });
        }
    }
    std::println("{}", counter.get("hits"));
}
```

```text
▶ 4000
```

М'ютекс лежить **поруч із даними**, які захищає, обоє приватні: звернутися без замка неможливо. Замок — завжди через об'єкт, ніколи `lock()`/`unlock()`.

| Об'єкт | Коли |
|---|---|
| `scoped_lock` | один або кілька м'ютексів |
| `unique_lock` | треба відпустити раніше, `condition_variable` |
| `shared_lock` + `shared_mutex` | багато читачів, рідко письменник |

Не повертайте з-під замка посилання на внутрішнє: замок уже знято.

## 4. Взаємне блокування

А тримає 1 і чекає 2, Б тримає 2 і чекає 1. Ліки:

- брати кілька разом: `std::scoped_lock lock(a.mutex, b.mutex);` — без ризику;
- завжди той самий порядок;
- не викликати чужий код (обробники!) під замком;
- тримати якнайкоротше.

## 5. Чекати на подію

```cpp
#include <condition_variable>
#include <mutex>
#include <optional>
#include <print>
#include <queue>
#include <thread>

template <class T>
class Channel {
public:
    void send(T value) {
        {
            std::scoped_lock lock(mutex_);
            queue_.push(std::move(value));
        }
        ready_.notify_one();
    }
    void close() {
        {
            std::scoped_lock lock(mutex_);
            closed_ = true;
        }
        ready_.notify_all();
    }
    std::optional<T> receive() {
        std::unique_lock lock(mutex_);
        ready_.wait(lock, [this] { return !queue_.empty() || closed_; });
        if (queue_.empty()) return std::nullopt;
        T value = std::move(queue_.front());
        queue_.pop();
        return value;
    }

private:
    std::mutex mutex_;
    std::condition_variable ready_;
    std::queue<T> queue_;
    bool closed_ = false;
};

int main() {
    Channel<int> channel;
    int sum = 0;
    {
        std::jthread consumer([&] {
            while (auto x = channel.receive()) sum += *x;
        });
        for (int i = 1; i <= 100; ++i) channel.send(i);
        channel.close();
    }
    std::println("{}", sum);
}
```

```text
▶ 5050
```

`wait` з умовою обов'язковий: потік може прокинутися сам собою, а сповіщення могло пролунати раніше, ніж він почав чекати.

## 6. Зупинити

```cpp
#include <chrono>
#include <condition_variable>
#include <mutex>
#include <print>
#include <stop_token>
#include <thread>

int main() {
    using namespace std::chrono_literals;
    int ticks = 0;
    {
        std::jthread worker([&](std::stop_token stop) {
            std::mutex m;
            std::condition_variable_any sleep;
            std::unique_lock lock(m);
            while (!stop.stop_requested()) {
                ++ticks;
                sleep.wait_for(lock, stop, 10s, [] { return false; });
            }
        });
        std::this_thread::sleep_for(20ms);
    }
    std::println("{}", ticks);
}
```

```text
▶ 1
```

Деструктор `jthread` просить зупинитися, і `wait_for` зі `stop_token` прокидається **відразу**, не чекаючи десяти секунд. Убити потік силоміць не можна — і добре: він міг тримати замок.

## 7. `async`, `future`, `promise`

```cpp
#include <future>
#include <numeric>
#include <print>
#include <vector>

long sum(const std::vector<int>& v, std::size_t from, std::size_t to) {
    return std::accumulate(v.begin() + static_cast<long>(from), v.begin() + static_cast<long>(to), 0L);
}

int main() {
    std::vector<int> v(100'000, 1);
    auto left = std::async(std::launch::async, [&] { return sum(v, 0, v.size() / 2); });
    long right = sum(v, v.size() / 2, v.size());
    std::println("{}", left.get() + right);
}
```

```text
▶ 100000
```

- `std::launch::async` пишіть явно: інакше робота може відкластися до `get()`.
- Результат `async` не можна викинути: деструктор `future` чекає, і код стане послідовним.
- Винятки приходять через `get()`.

`std::latch` — «чекаємо, доки N зроблять», `std::barrier` — те саме щоразу, `std::counting_semaphore` — не більш як N разом.

## Ключовий приклад: паралельна сума

**Спосіб 1 — спільна сума під м'ютексом** на кожен елемент. Правильно й **повільніше** за один потік.

**Спосіб 2 — `atomic`** на кожен елемент. Теж повільно: рядок кешу бігає між ядрами.

**Спосіб 3 — своя сума в кожного,** з'єднати в кінці.

`par.cpp`

```cpp
#include <algorithm>
#include <atomic>
#include <chrono>
#include <functional>
#include <mutex>
#include <numeric>
#include <print>
#include <thread>
#include <vector>

constexpr std::size_t threads = 4;

void split(std::size_t n, const std::function<void(std::size_t, std::size_t, std::size_t)>& f) {
    std::vector<std::jthread> pool;
    for (std::size_t t = 0; t < threads; ++t) pool.emplace_back(f, t, n * t / threads, n * (t + 1) / threads);
}

int main() {
    std::vector<int> v(4'000'000, 1);
    auto time = [](auto f) {
        auto start = std::chrono::steady_clock::now();
        long long r = f();
        std::print("{} ", r);
        return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
    };
    double with_mutex = time([&] {
        long long sum = 0;
        std::mutex m;
        split(v.size(), [&](std::size_t, std::size_t a, std::size_t b) {
            for (; a < b; ++a) {
                std::scoped_lock lock(m);
                sum += v[a];
            }
        });
        return sum;
    });
    double with_atomic = time([&] {
        std::atomic<long long> sum = 0;
        split(v.size(), [&](std::size_t, std::size_t a, std::size_t b) {
            for (; a < b; ++a) sum += v[a];
        });
        return sum.load();
    });
    double local = time([&] {
        std::vector<long long> parts(threads);
        split(v.size(), [&](std::size_t t, std::size_t a, std::size_t b) {
            long long mine = 0;
            for (; a < b; ++a) mine += v[a];
            parts[t] = mine;
        });
        return std::accumulate(parts.begin(), parts.end(), 0LL);
    });
    std::println("| local is over 10 times faster: {}", std::min(with_mutex, with_atomic) > 10 * local);
}
```

```sh
./par
```

```text
4000000 4000000 4000000 | local is over 10 times faster: true
```

**Урок:** найшвидша синхронізація — її відсутність. Ділити дані, а не доступ.

## Кілька способів зрозуміти

- **Кухня.** Один ніж на чотирьох — черга. Чотири ножі — робота.
- **Кабінка.** М'ютекс — засувка: зайшов, зачинив, вийшов. Забув вийти — всі чекають.
- **Дошка завдань.** Черга з `condition_variable`: не бігати перевіряти, а чекати дзвоника.

## Передбачте

1. Двоє лише **читають** той самий `vector`. Гонка?

*Міркування:* ні. Гонка потребує хоча б одного запису.

2. `std::cout << a << b` із двох потоків?

*Міркування:* не гонка, але шматки перемішаються. Один `std::println` — цілим рядком.

3. Читати `map[key]` під `shared_lock`?

*Міркування:* гонка: `[]` може вставити. Потрібно `find`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `volatile` для потоків | не допомагає | `atomic`, м'ютекс |
| `wait` без умови | вічний сон або хибне пробудження | `wait(lock, умова)` |
| `std::scoped_lock(m);` | знято відразу | дати ім'я |
| `[&]` у від'єднаному потоці | висячі посилання | `jthread`, копії |
| Потік на кожне завдання | тисячі потоків | пул |

## Шпаргалка

- `jthread`, `scoped_lock lock(m);`, дані й м'ютекс — в одному класі.
- `cv.wait(lock, [&] { return готово; });`
- Кілька замків — одним `scoped_lock`.
- Тести з `-fsanitize=thread`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що не так? `void f() { std::thread t([] { work(); }); }`

### Рівень 2. Знайти

**2.** `if (!stack.empty()) { auto x = stack.pop(); }`, де кожен метод сам бере замок. Чи безпечно?

### Рівень 3. Написати

**3.** Пул потоків: `submit(f)` повертає `future`.

**4.** Обчислити раз, навіть якщо попросили багато потоків одночасно.

### Рівень 4. Глибше

**5.** Чому `notify_one` викликають після зняття замка й чи обов'язково це?

### Відповіді

1. Деструктор `std::thread` без `join` чи `detach` викликає `std::terminate`. Потрібен `jthread`.

2. Ні: між `empty` і `pop` інший потік забере останнє. Перевірка й дія мають бути під **одним** замком: `std::optional<T> try_pop()`.

3. Один з розв'язків:

   ```cpp
   #include <condition_variable>
   #include <functional>
   #include <future>
   #include <mutex>
   #include <print>
   #include <queue>
   #include <thread>
   #include <vector>

   class ThreadPool {
   public:
       explicit ThreadPool(std::size_t n) {
           for (std::size_t i = 0; i < n; ++i) threads_.emplace_back([this] { work(); });
       }
       ~ThreadPool() {
           {
               std::scoped_lock lock(mutex_);
               closed_ = true;
           }
           ready_.notify_all();
       }

       template <class F>
       auto submit(F f) {
           auto task = std::make_shared<std::packaged_task<std::invoke_result_t<F>()>>(std::move(f));
           auto result = task->get_future();
           {
               std::scoped_lock lock(mutex_);
               tasks_.push([task] { (*task)(); });
           }
           ready_.notify_one();
           return result;
       }

   private:
       void work() {
           for (;;) {
               std::function<void()> task;
               {
                   std::unique_lock lock(mutex_);
                   ready_.wait(lock, [this] { return closed_ || !tasks_.empty(); });
                   if (tasks_.empty()) return;
                   task = std::move(tasks_.front());
                   tasks_.pop();
               }
               task();
           }
       }

       std::mutex mutex_;
       std::condition_variable ready_;
       std::queue<std::function<void()>> tasks_;
       bool closed_ = false;
       std::vector<std::jthread> threads_;
   };

   int main() {
       ThreadPool pool(4);
       std::vector<std::future<int>> results;
       for (int i = 1; i <= 10; ++i) results.push_back(pool.submit([i] { return i * i; }));
       int sum = 0;
       for (auto& r : results) sum += r.get();
       std::println("{}", sum);
   }
   ```

   ```text
   ▶ 385
   ```
   `threads_` — останнє поле: знищується першим, поки черга й м'ютекс ще живі.

4. Один з розв'язків:

   ```cpp
   #include <atomic>
   #include <mutex>
   #include <optional>
   #include <print>
   #include <thread>
   #include <vector>

   template <class T, class F>
   class Lazy {
   public:
       explicit Lazy(F f) : f_(std::move(f)) {}
       const T& get() {
           std::call_once(once_, [this] { value_.emplace(f_()); });
           return *value_;
       }

   private:
       F f_;
       std::once_flag once_;
       std::optional<T> value_;
   };

   int main() {
       std::atomic<int> calls = 0, sum = 0;
       auto compute = [&] {
           ++calls;
           return 5;
       };
       Lazy<int, decltype(compute)> lazy(compute);
       {
           std::vector<std::jthread> threads;
           for (int i = 0; i < 8; ++i) threads.emplace_back([&] { sum += lazy.get(); });
       }
       std::println("{} {}", calls.load(), sum.load());
   }
   ```

   ```text
   ▶ 1 40
   ```

5. Якщо сповістити під замком, розбуджений потік одразу впреться в той самий м'ютекс. Це лише швидкість; правильність однакова. А от **змінювати** умову обов'язково під замком: інакше зміна може статися між перевіркою й засинанням, і сповіщення загубиться.
