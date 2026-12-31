# C++: проєкт — паралельний пошук у файлах

Напишемо `seek` — маленький grep: обійти теки, знайти слово, надрукувати рядки. Потоки, канал, скасування, файлова система, коди завершення. І головне питання паралельних програм: як довести, що результат той самий, що й без них.

Пов'язані нотатки: [28-cpp-threads-and-synchronization.md](28-cpp-threads-and-synchronization.md), [34-files-time-and-random.md](34-files-time-and-random.md), [24-cmake-and-dependencies.md](24-cmake-and-dependencies.md), [[C++ — зміст]].

---

## 1. Будова

```text
обхід тек ──► канал шляхів (обмежений) ──► N робітників ──► результати ──► впорядкувати ──► друк
```

| Файл | Відповідає за |
|---|---|
| `search.hpp` | чистий пошук у тексті: без файлів і потоків |
| `channel.hpp` | черга з межею та зупинкою |
| `seek.hpp` | з'єднує: обхід, робітники |
| `main.cpp` | аргументи, друк, коди |

Чисте ядро окремо: його перевіряють без жодного файлу.

## 2. Пошук

`search.hpp`

```cpp
#pragma once

#include <algorithm>
#include <cstddef>
#include <functional>
#include <string>
#include <string_view>
#include <vector>

struct Line {
    std::size_t number;
    std::string text;
    bool operator==(const Line&) const = default;
};

inline bool looks_binary(std::string_view text) { return text.substr(0, 1024).contains('\0'); }

inline char lower(char c) { return c >= 'A' && c <= 'Z' ? static_cast<char>(c + 32) : c; }

class Finder {
public:
    Finder(std::string word, bool ignore_case) : word_(std::move(word)), ignore_case_(ignore_case) {
        if (ignore_case_) std::ranges::transform(word_, word_.begin(), lower);
    }

    std::vector<Line> lines(std::string_view text) const {
        std::vector<Line> out;
        std::size_t number = 1, counted = 0;
        for (std::size_t at = find(text, 0); at != text.npos;) {
            std::size_t begin = text.rfind('\n', at) + 1;
            std::size_t end = std::min(text.find('\n', at), text.size());
            number += static_cast<std::size_t>(std::ranges::count(text.substr(counted, begin - counted), '\n'));
            counted = begin;
            out.push_back({number, std::string(text.substr(begin, end - begin))});
            at = end < text.size() ? find(text, end + 1) : text.npos;
        }
        return out;
    }

private:
    std::size_t find(std::string_view text, std::size_t from) const {
        if (!ignore_case_) return text.find(word_, from);
        auto rest = text.substr(from);
        auto hit = std::ranges::search(rest, word_, {}, lower);
        return hit.empty() ? text.npos : from + static_cast<std::size_t>(hit.begin() - rest.begin());
    }

    std::string word_;
    bool ignore_case_;
};
```

Не ділимо весь текст на рядки: шукаємо слово, і лише навколо знайденого визначаємо межі. Для файлу без збігів це один прохід `find`. `rfind` від першого рядка поверне `npos`, а `npos + 1 == 0` — саме те, що треба.

## 3. Канал

`channel.hpp`

```cpp
#pragma once

#include <condition_variable>
#include <mutex>
#include <optional>
#include <queue>
#include <stop_token>

template <class T>
class Channel {
public:
    explicit Channel(std::size_t limit) : limit_(limit) {}

    bool send(T value, std::stop_token stop) {
        std::unique_lock lock(mutex_);
        if (!has_room_.wait(lock, stop, [this] { return queue_.size() < limit_; })) return false;
        queue_.push(std::move(value));
        lock.unlock();
        has_items_.notify_one();
        return true;
    }

    std::optional<T> receive() {
        std::unique_lock lock(mutex_);
        has_items_.wait(lock, [this] { return !queue_.empty() || closed_; });
        if (queue_.empty()) return std::nullopt;
        T value = std::move(queue_.front());
        queue_.pop();
        lock.unlock();
        has_room_.notify_one();
        return value;
    }

    void close() {
        {
            std::scoped_lock lock(mutex_);
            closed_ = true;
        }
        has_items_.notify_all();
    }

private:
    std::size_t limit_;
    std::mutex mutex_;
    std::condition_variable_any has_room_;
    std::condition_variable has_items_;
    std::queue<T> queue_;
    bool closed_ = false;
};
```

Межа не дає обходу з мільйоном файлів набити пам'ять: він зачекає на робітників.

## 4. Разом

`seek.hpp`

```cpp
#pragma once

#include "channel.hpp"
#include "search.hpp"

#include <atomic>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <map>
#include <system_error>
#include <thread>

struct Options {
    std::string word;
    std::filesystem::path root;
    bool ignore_case = false;
    std::size_t threads = 1;
    std::size_t limit = 0;
};

struct Report {
    std::map<std::string, std::vector<Line>> files;
    std::vector<std::string> unreadable;
    std::size_t matches = 0;
};

inline Report seek(const Options& options) {
    namespace fs = std::filesystem;
    const Finder finder(options.word, options.ignore_case);
    Channel<fs::path> paths(256);
    std::stop_source stop;
    std::atomic<std::size_t> total = 0;
    std::vector<Report> partial(options.threads);

    auto work = [&](Report& mine) {
        while (auto path = paths.receive()) {
            if (stop.stop_requested()) continue;
            std::ifstream in(*path, std::ios::binary);
            if (!in) {
                mine.unreadable.push_back(path->generic_string());
                continue;
            }
            std::string text{std::istreambuf_iterator<char>(in), {}};
            if (looks_binary(text)) continue;
            auto lines = finder.lines(text);
            if (lines.empty()) continue;
            std::size_t before = total.fetch_add(lines.size());
            if (options.limit && before + lines.size() >= options.limit) stop.request_stop();
            mine.matches += lines.size();
            mine.files.emplace(path->generic_string(), std::move(lines));
        }
    };

    {
        std::vector<std::jthread> workers;
        for (auto& mine : partial) workers.emplace_back([&work, &mine] { work(mine); });

        std::error_code error;
        auto walk = fs::recursive_directory_iterator(options.root, fs::directory_options::skip_permission_denied, error);
        for (; !error && walk != fs::recursive_directory_iterator(); walk.increment(error)) {
            std::error_code ignored;
            if (walk->is_regular_file(ignored) && !paths.send(walk->path(), stop.get_token())) break;
        }
        paths.close();
    }

    Report all;
    for (auto& p : partial) {
        all.files.merge(p.files);
        all.unreadable.insert(all.unreadable.end(), p.unreadable.begin(), p.unreadable.end());
        all.matches += p.matches;
    }
    std::ranges::sort(all.unreadable);
    return all;
}
```

- **Немає спільного результату**: у кожного робітника свій `Report`, з'єднання — після `join`. Жодного замка навколо даних.
- `map` упорядковує за шляхом: вивід не залежить від того, хто перший упорався.
- `limit` просить зупинитися; робітники дочитують канал порожніми проходами, тож ніхто не зависне.
- Внутрішній блок `{ }` — щоб деструктори `jthread` дочекалися всіх **до** з'єднання.

## 5. Командний рядок

`main.cpp`

```cpp
#include "seek.hpp"

#include <charconv>
#include <print>

int usage() {
    std::println(stderr, "usage: seek [-i] [-j THREADS] [-m LIMIT] WORD DIRECTORY");
    return 2;
}

int main(int argc, char* argv[]) try {
    Options options;
    options.threads = std::max(1u, std::thread::hardware_concurrency());
    std::vector<std::string_view> args(argv + 1, argv + argc), rest;
    for (std::size_t i = 0; i < args.size(); ++i) {
        if (args[i] == "-i") {
            options.ignore_case = true;
        } else if (args[i] == "-j" || args[i] == "-m") {
            if (i + 1 == args.size()) return usage();
            std::size_t& target = args[i] == "-j" ? options.threads : options.limit;
            std::string_view value = args[++i];
            auto [end, error] = std::from_chars(value.data(), value.data() + value.size(), target);
            if (error != std::errc{} || end != value.data() + value.size() || target == 0 || target > 1'000'000) return usage();
        } else {
            rest.push_back(args[i]);
        }
    }
    options.threads = std::min<std::size_t>(options.threads, 64);
    if (rest.size() != 2 || rest[0].empty()) return usage();
    options.word = rest[0];
    options.root = rest[1];
    if (!std::filesystem::is_directory(options.root)) {
        std::println(stderr, "seek: not a directory: {}", rest[1]);
        return 2;
    }

    Report report = seek(options);
    for (const auto& [path, lines] : report.files) {
        for (const auto& line : lines) std::println("{}:{}:{}", path, line.number, line.text);
    }
    for (const auto& path : report.unreadable) std::println(stderr, "seek: cannot read {}", path);
    return report.matches ? 0 : 1;
} catch (const std::exception& e) {
    std::println(stderr, "seek: {}", e.what());
    return 2;
}
```

```sh
./seek tea docs
./seek -i -j 2 TEA docs
./seek coffee docs
./seek -j x tea docs
```

```text
$ ./seek tea docs
docs/a.txt:1:first tea
docs/sub/c.md:1:tea
$ ./seek -i -j 2 TEA docs
docs/a.txt:1:first tea
docs/a.txt:3:Tea and TEA
docs/sub/c.md:1:tea
$ ./seek coffee docs

↩ код виходу: 1
$ ./seek -j x tea docs
usage: seek [-i] [-j THREADS] [-m LIMIT] WORD DIRECTORY
↩ код виходу: 2
```

Коди — як у grep: 0 — знайдено, 1 — ні, 2 — помилка.

## 6. Довести, що правильно

`check.cpp`

```cpp
#include "seek.hpp"

#include <cassert>
#include <chrono>
#include <print>
#include <random>

namespace fs = std::filesystem;

std::vector<Line> simple(const std::string& text, const std::string& word) {
    std::vector<Line> out;
    std::size_t number = 0, start = 0;
    while (start < text.size()) {
        std::size_t end = std::min(text.find('\n', start), text.size());
        std::string line = text.substr(start, end - start);
        ++number;
        if (line.contains(word)) out.push_back({number, line});
        start = end + 1;
    }
    return out;
}

int main() {
    std::mt19937 random{5};
    for (int i = 0; i < 3000; ++i) {
        std::string text(random() % 60, ' ');
        for (char& c : text) c = "ab\n"[random() % 3];
        assert(Finder("ab", false).lines(text) == simple(text, "ab"));
    }

    fs::path root = "tree";
    std::size_t expected = 0;
    for (int i = 0; i < 300; ++i) {
        fs::path dir = root / std::to_string(i % 7);
        fs::create_directories(dir);
        std::ofstream out(dir / (std::to_string(i) + ".txt"));
        for (int k = 0; k < 50; ++k) {
            bool hit = random() % 10 == 0;
            expected += hit;
            out << (hit ? "the needle is here\n" : "only hay in this line\n");
        }
    }
    Report one = seek({.word = "needle", .root = root, .threads = 1});
    assert(one.matches == expected);
    for (std::size_t threads : {2, 4, 8}) {
        Report many = seek({.word = "needle", .root = root, .threads = threads});
        assert(many.files == one.files && many.matches == one.matches);
    }
    Report few = seek({.word = "needle", .root = root, .threads = 4, .limit = 10});
    assert(few.matches >= 10 && few.matches <= expected);
    std::println("ok");
}
```

```sh
clang++ -std=c++23 -g -fsanitize=thread check.cpp -o t && ./t
clang++ -std=c++23 -g -fsanitize=address,undefined check.cpp -o a && ./a
```

```text
$ clang++ -std=c++23 -g -fsanitize=thread check.cpp -o t && ./t
ok
$ clang++ -std=c++23 -g -fsanitize=address,undefined check.cpp -o a && ./a
ok
```

Чотири докази: швидкий пошук збігається з очевидним на випадкових текстах; кількість — із відомою наперед; 2, 4, 8 потоків дають те саме, що один; ThreadSanitizer мовчить.

## 7. Чи варто було

`speed.cpp`

```cpp
#include "seek.hpp"

#include <chrono>
#include <print>

int main() {
    namespace fs = std::filesystem;
    fs::create_directories("big");
    std::string filler;
    for (int i = 0; i < 40'000; ++i) filler += "some quite ordinary line of Text number " + std::to_string(i) + "\n";
    for (int i = 0; i < 40; ++i) std::ofstream("big/" + std::to_string(i)) << filler;
    auto time = [](std::size_t threads) {
        double best = 1e9;
        for (int i = 0; i < 3; ++i) {
            auto start = std::chrono::steady_clock::now();
            seek({.word = "absent", .root = "big", .ignore_case = true, .threads = threads});
            best = std::min(best, std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count());
        }
        return best;
    };
    double one = time(1), four = time(4);
    std::println("4 threads are at least twice as fast: {}", one > 2 * four);
}
```

```sh
./speed
```

```text
4 threads are at least twice as fast: true
```

Виграш є, коли робота — обчислення. Якщо вузьке місце — повільний диск, потоки лише стоятимуть у черзі до нього. Наступне прискорення — не потоки, а читання через `mmap` і пошук за допомогою SIMD: так працює ripgrep.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що сталося б, якби `partial` був `std::vector<bool>` чи робітники писали в спільний `map`?

### Рівень 2. Знайти

**2.** Чому робітник після `stop_requested()` робить `continue`, а не `return`?

### Рівень 3. Написати

**3.** Рядки контексту: для кожного збігу — ще `n` рядків до й після, без повторів.

**4.** Канал, що сам показує, скільки чекали: виміряйте найбільшу довжину черги, не змінюючи коду `Channel`.

### Рівень 4. Глибше

**5.** Як друкувати результати відразу, а не в кінці, і зберегти порядок?

### Відповіді

1. Сусідні біти `vector<bool>` лежать в одному байті: гонка, хоч індекси різні. Спільний `map` потребував би м'ютекса на кожен запис.

2. Якщо всі вийдуть, а обхід саме чекає місця в каналі, — тут його розбудить `stop_token`, тож не завис би. Але з каналом без токена завис би назавжди. Дочитати до закриття — простіше правило, яке не залежить від того, хто й як чекає.

3. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <vector>

   struct Range {
       std::size_t from, to;
       bool operator==(const Range&) const = default;
   };

   std::vector<Range> context(const std::vector<std::size_t>& hits, std::size_t n, std::size_t last) {
       std::vector<Range> out;
       for (std::size_t hit : hits) {
           std::size_t from = hit > n ? hit - n : 1;
           std::size_t to = std::min(hit + n, last);
           if (!out.empty() && from <= out.back().to + 1) out.back().to = to;
           else out.push_back({from, to});
       }
       return out;
   }

   int main() {
       for (auto [from, to] : context({1, 4, 20}, 2, 21)) std::print("{}-{} ", from, to);
       std::println("");
   }
   ```

   ```text
   ▶ 1-6 18-21
   ```
   `hit - n` без перевірки пішов би нижче нуля й став величезним.

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <mutex>
   #include <print>
   #include <queue>

   template <class T>
   class Watched : public std::queue<T> {
   public:
       void push(T value) {
           std::queue<T>::push(std::move(value));
           highest_ = std::max(highest_, this->size());
       }
       std::size_t highest() const { return highest_; }

   private:
       std::size_t highest_ = 0;
   };

   template <class T, class Queue = std::queue<T>>
   class Box {
   public:
       void put(T x) {
           std::scoped_lock lock(mutex_);
           queue_.push(std::move(x));
       }
       void take() {
           std::scoped_lock lock(mutex_);
           queue_.pop();
       }
       const Queue& queue() const { return queue_; }

   private:
       std::mutex mutex_;
       Queue queue_;
   };

   int main() {
       Box<int, Watched<int>> box;
       for (int i = 0; i < 5; ++i) box.put(i);
       box.take();
       box.put(9);
       std::println("{}", box.queue().highest());
   }
   ```

   ```text
   ▶ 5
   ```
   Щоб це спрацювало, `Channel` мусить приймати тип черги параметром: стратегія з [35-cpp-design-idioms.md](35-cpp-design-idioms.md). Успадкування від `std::queue` тут прийнятне лише тому, що об'єкт ніколи не знищують через базу.

5. Кожному шляху дати номер у порядку обходу. Окремий потік друку тримає `map` «номер → результат» і друкує, доки є наступний за чергою; решта чекає. Пам'ять обмежує те, наскільки швидкі файли випередили повільний. Порядок тоді — порядок обходу, а не абетки, тож теки сортують під час обходу.
