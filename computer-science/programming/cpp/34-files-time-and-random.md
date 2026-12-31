# C++: файли, час, випадковість

Три задачі, що здаються дрібними й постійно трапляються: пройти тек, порахувати дні до дедлайну, кинути кубик. У старому C++ кожна вимагала чужої бібліотеки або функцій C із пастками. Тепер усе є в стандарті — зі своїми пастками.

Пов'язані нотатки: [06-cpp-strings-and-formatting.md](06-cpp-strings-and-formatting.md), [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md), [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md), [[C++ — зміст]].

---

## 1. `filesystem`

```cpp
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <print>
#include <string>
#include <vector>

namespace fs = std::filesystem;

int main() {
    fs::path root = fs::temp_directory_path() / "notes";
    fs::create_directories(root / "deep" / "er");
    std::ofstream(root / "a.txt") << "hello";
    std::ofstream(root / "deep" / "b.md") << "# title";

    std::vector<std::string> found;
    std::uintmax_t bytes = 0;
    for (const auto& entry : fs::recursive_directory_iterator(root)) {
        if (!entry.is_regular_file()) continue;
        found.push_back(fs::relative(entry.path(), root).generic_string());
        bytes += entry.file_size();
    }
    std::ranges::sort(found);
    std::println("{} {}", found, bytes);

    fs::path p = root / "archive.tar.gz";
    std::println("{} {} {}", p.filename().string(), p.stem().string(), p.extension().string());
    std::error_code error;
    (void)fs::file_size(root / "missing", error);
    std::println("{} {}", static_cast<bool>(error), fs::remove_all(root));
}
```

```text
▶ ["a.txt", "deep/b.md"] 12
▶ archive.tar.gz archive.tar .gz
▶ true 5
```

- `/` з'єднує шляхи. Абсолютний праворуч **замінює** лівий: `"a" / "/b"` дає `/b`.
- Кожна функція має два вигляди: з винятком `filesystem_error` і з `std::error_code`.
- Порядок обходу не визначено — сортуйте.
- Між `exists()` і відкриттям файл може зникнути: просто відкривайте й перевіряйте.

Шлях від чужої людини перевіряють **після** нормалізації: `weakly_canonical(root / name)` мусить лишатися всередині `root`. Див. задачі.

## 2. Файли

```cpp
#include <cstdint>
#include <fstream>
#include <iterator>
#include <print>
#include <stdexcept>
#include <string>

std::string read_all(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) throw std::runtime_error("cannot open " + path);
    return {std::istreambuf_iterator<char>(in), {}};
}

int main() {
    {
        std::ofstream out("log.txt");
        out << "one\ntwo\n";
        std::ofstream more("log.txt", std::ios::app);
        out.flush();
        more << "three\n";
    }
    std::ifstream in("log.txt");
    int lines = 0;
    for (std::string line; std::getline(in, line);) ++lines;
    std::println("{} {}", lines, read_all("log.txt").size());
    try {
        read_all("nope");
    } catch (const std::exception& e) {
        std::println("{}", e.what());
    }
}
```

```text
▶ 3 14
▶ cannot open nope
```

- `ofstream` типово **стирає** файл; дописати — `std::ios::app`.
- Закриває деструктор. Щоб дізнатися про невдалий запис — `out.close(); if (!out) …`.
- `binary` важливий на Windows: інакше `\n` стане `\r\n`.
- Цикл — `while (getline(…))`, а не `while (!in.eof())`: той обробить останній рядок двічі.

Безпечний запис: у тимчасовий файл поруч, потім `fs::rename` — читач бачить або старе, або нове.

## 3. `chrono`

```cpp
#include <chrono>
#include <print>

using namespace std::chrono_literals;

void wait_for(std::chrono::milliseconds t) { std::print("{} ", t); }

int main() {
    wait_for(2s);
    wait_for(1500ms);
    auto total = 1h + 25min + 30s;
    std::println("{} {}", total, std::chrono::duration_cast<std::chrono::minutes>(total));
    std::chrono::hh_mm_ss parts{total};
    std::println("{} {}", parts.minutes(), std::chrono::duration<double, std::ratio<3600>>(total).count());
}
```

```text
▶ 2000ms 1500ms 5130s 85min
▶ 25min 1.425
```

Одиниця — у **типі**: секунди в мілісекунди переходять самі, назад — лише явно, бо губляться дані. `void wait(int timeout)` — «чого, секунд?» — більше не потрібно.

| Годинник | Для чого |
|---|---|
| `steady_clock` | скільки минуло; ніколи не йде назад |
| `system_clock` | котра година; можуть перевести |

## 4. Календар

```cpp
#include <chrono>
#include <print>

int main() {
    using namespace std::chrono;
    year_month_day birthday = 2000y / February / 29;
    sys_days day = birthday;
    std::println("{} {}", weekday{day}.iso_encoding(), (sys_days{2027y / 1 / 1} - sys_days{2026y / 12 / 25}).count());

    year_month_day next = birthday + years{1};
    std::println("{} {}", next.ok(), static_cast<unsigned>((next.year() / next.month() / last).day()));
    year_month_day last_friday = sys_days{2026y / December / Friday[last]};
    std::println("{}-{}-{}", static_cast<int>(last_friday.year()), static_cast<unsigned>(last_friday.month()),
                 static_cast<unsigned>(last_friday.day()));
}
```

```text
▶ 2 7
▶ false 28
▶ 2026-12-25
```

`year_month_day` — поля, `sys_days` — номер дня. Дні додають до `sys_days`, місяці й роки — до полів; потім перевіряють `ok()`: 29 лютого 2001 року не існує.

Часові пояси — `zoned_time{"Europe/Kyiv", now}`: стандартні з C++20, але libc++ їх іще добудовує. Правила ті самі, що всюди: зберігати UTC, показувати в поясі.

## 5. Випадкові числа

```cpp
#include <algorithm>
#include <map>
#include <print>
#include <random>
#include <vector>

int main() {
    std::mt19937 engine{42};
    std::println("{} {}", engine(), engine());

    std::uniform_int_distribution die(1, 6);
    std::map<int, int> count;
    for (int i = 0; i < 60'000; ++i) ++count[die(engine)];
    bool fair = std::ranges::all_of(count, [](auto p) { return p.second > 9'500 && p.second < 10'500; });
    std::println("{} {}", count.size(), fair);

    std::normal_distribution<double> height(170, 10);
    double sum = 0;
    for (int i = 0; i < 10'000; ++i) sum += height(engine);
    std::println("{}", sum / 10'000 > 169 && sum / 10'000 < 171);

    std::vector deck{1, 2, 3, 4, 5};
    std::ranges::shuffle(deck, engine);
    std::println("{}", std::ranges::is_permutation(deck, std::vector{1, 2, 3, 4, 5}));
}
```

```text
▶ 1608637542 3421126067
▶ 6 true
▶ true
▶ true
```

Двигун дає біти, розподіл перетворює на потрібне.

- `rand() % 6` — нерівномірний і зі спільним станом. Не вживайте.
- Двигун — **один** на потік, а не новий щоразу. Зерно: `std::mt19937 engine{std::random_device{}()};`.
- Числа `mt19937` однакові всюди, а **розподілів** — ні: бібліотеки рахують їх по-різному.
- Паролі, ключі, токени — ніколи `mt19937`: його майбутнє можна обчислити. Засіб операційної системи або криптобібліотека.

## 6. Регулярні вирази

`std::regex` повільний (у десятки разів за RE2) і не знає Unicode. Для простого — `find`, `starts_with`, `from_chars`; для серйозного — RE2, CTRE (розбирає вираз під час компіляції).

## Ключовий приклад: скільки днів до дати

**Спосіб 1 — секунди / 86400.** Перехід на літній час: доба буває 23 і 25 годин.

**Спосіб 2 — власна формула** номера дня.

**Спосіб 3 — `sys_days`.**

```cpp
#include <chrono>
#include <print>

long day_number(int y, int m, int d) {
    y -= m <= 2;
    long era = (y >= 0 ? y : y - 399) / 400;
    long yoe = y - era * 400;
    long doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    return era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468;
}

int main() {
    using namespace std::chrono;
    std::println("{} {}", day_number(2027, 3, 1) - day_number(2024, 2, 1),
                 (sys_days{2027y / 3 / 1} - sys_days{2024y / 2 / 1}).count());
    bool same = true;
    for (sys_days d = 1900y / 1 / 1; d < sys_days{2100y / 1 / 1}; d += days{1}) {
        year_month_day x = d;
        same &= day_number(int(x.year()), int(unsigned(x.month())), int(unsigned(x.day()))) == d.time_since_epoch().count();
    }
    std::println("{}", same);
}
```

```text
▶ 1124 1124
▶ true
```

**Урок:** дати — не секунди. Беріть тип, який знає календар.

## Кілька способів зрозуміти

- **Адреса й будинок.** `path` — лише напис на конверті; чи є там будинок, скаже система.
- **Фізика.** `chrono` — величини з розмірністю: метри до секунд не додати.
- **Колода й гра.** Двигун — тасує, розподіл — правила роздачі.

## Передбачте

1. `std::ofstream("data.txt");` — що з наявним файлом?

*Міркування:* порожній: відкриття для запису обрізає.

2. `fs::path("a/b/../c") == fs::path("a/c")`?

*Міркування:* ні: порівнюють текст. `lexically_normal()` спершу.

3. `2026y / January / 31 + months{1}`?

*Міркування:* 31 лютого: `ok()` хибне. Самі вирішуйте: останній день місяця чи помилка.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `while (!in.eof())` | зайвий прохід | `while (getline(in, s))` |
| Не перевірити відкриття | порожні дані | `if (!in)` |
| `system_clock` для вимірів | від'ємний час | `steady_clock` |
| Новий двигун із часу щоразу | однакові числа | один двигун |
| `int timeout` | хто знає, секунд чи мс | `chrono::milliseconds` |

## Шпаргалка

- `fs::path a = root / "x";`, `create_directories`, `recursive_directory_iterator`.
- `std::string{std::istreambuf_iterator<char>(in), {}}`.
- `steady_clock::now()`, `duration_cast`, `90min`.
- `mt19937` + `uniform_int_distribution(1, 6)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Випадковий елемент вектора й випадкове дробове від 0 до 1.

### Рівень 2. Знайти

**2.** Чому `std::this_thread::sleep_for(0.5)` не збирається, а `sleep_for(500)` теж?

### Рівень 3. Написати

**3.** Відкрийте файл за іменем від користувача лише всередині дозволеної теки.

**4.** Атомарно перезапишіть файл.

### Рівень 4. Глибше

**5.** Чому `uniform_int_distribution` не просто `engine() % n`?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <print>
   #include <random>
   #include <vector>

   int main() {
       std::mt19937 engine{std::random_device{}()};
       std::vector v{10, 20, 30};
       std::uniform_int_distribution<std::size_t> index(0, v.size() - 1);
       int x = v[index(engine)];
       double u = std::uniform_real_distribution(0.0, 1.0)(engine);
       std::println("{} {}", x % 10 == 0, u >= 0 && u < 1);
   }
   ```

   ```text
   ▶ true true
   ```
   Обидві межі цілого розподілу **входять**, верхня дробового — ні.

2. Число без одиниці — не тривалість. `500ms` або `std::chrono::duration<double>(0.5)`.

3. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <filesystem>
   #include <optional>
   #include <print>
   #include <string>

   namespace fs = std::filesystem;

   std::optional<fs::path> resolve(const fs::path& root, const std::string& name) {
       fs::path base = fs::weakly_canonical(root);
       fs::path full = fs::weakly_canonical(base / name);
       auto [end, rest] = std::ranges::mismatch(base, full);
       if (end != base.end()) return std::nullopt;
       return full;
   }

   int main() {
       fs::create_directories("files");
       for (std::string name : {"a.txt", "sub/../b.txt", "../secret", "/etc/hosts", "../files2/x"}) {
           std::print("{} ", resolve("files", name).has_value());
       }
       std::println("");
   }
   ```

   ```text
   ▶ true true false false false
   ```
   Порівнюють **частини** шляху, а не рядки: інакше `files2` здався б усередині `files`. `weakly_canonical` розв'язує й символічні посилання.

4. Один з розв'язків:

   ```cpp
   #include <filesystem>
   #include <fstream>
   #include <print>
   #include <stdexcept>
   #include <string>

   namespace fs = std::filesystem;

   void write_atomic(const fs::path& path, const std::string& text) {
       fs::path temporary = path;
       temporary += ".tmp";
       {
           std::ofstream out(temporary, std::ios::binary);
           out << text;
           out.close();
           if (!out) {
               fs::remove(temporary);
               throw std::runtime_error("write failed");
           }
       }
       fs::rename(temporary, path);
   }

   int main() {
       write_atomic("state.json", "{}");
       write_atomic("state.json", "{\"n\":1}");
       std::println("{} {}", fs::file_size("state.json"), fs::exists("state.json.tmp"));
   }
   ```

   ```text
   ▶ 7 false
   ```
   Для стійкості до зникнення живлення ще потрібен `fsync`, якого в стандарті немає.

5. 2³² не ділиться націло на 6: перші чотири залишки випадали б трохи частіше. Для великих `n` перекіс чималий: із `n` = 3·10⁹ — удвічі. Розподіл відкидає «зайвий хвіст» і тягне ще раз.
