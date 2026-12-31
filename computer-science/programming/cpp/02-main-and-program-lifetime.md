# C++: `main` і життя програми

Перший рядок `main` — не перший код, що виконується, а `return` — не останній. До й після працюють конструктори та деструктори глобальних об'єктів. Хто це знає, той не дивується загадковим падінням «ще до `main`».

Пов'язані нотатки: [01-cpp-overview.md](01-cpp-overview.md), [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md), [[C++ — зміст]].

---

## 1. Дві форми

```cpp
int main() {}
int main(int argc, char* argv[]) {}
```

- Тип — завжди `int`. `void main()` — не C++.
- Лише в `main` можна пропустити `return`: це `return 0`. У будь-якій іншій функції зі значенням — невизначена поведінка.
- `main` не можна викликати, перевантажити, зробити `static`, `inline` чи `constexpr`.
- Немає `main` — помилку дасть лінкер: `Undefined symbols: _main`.

## 2. Код завершення

`0` або `EXIT_SUCCESS` — успіх, решта — невдача. Його читають оболонка й CI: `./build && ./test`.

На Unix видно лише молодші **8 бітів**:

```cpp
int main() { return 259; }
```

```text
↩ код виходу 3
```

Понад 128 — знак, що процес убив сигнал: 128 + номер. Свої коди тримайте в межах 0–125.

## 3. Аргументи

`args.cpp`

```cpp
#include <charconv>
#include <cstdlib>
#include <optional>
#include <print>
#include <string_view>
#include <vector>

std::optional<int> to_int(std::string_view text) {
    int value = 0;
    auto [end, error] = std::from_chars(text.data(), text.data() + text.size(), value);
    if (error != std::errc{} || end != text.data() + text.size()) return std::nullopt;
    return value;
}

int main(int argc, char* argv[]) {
    std::vector<std::string_view> args(argv + 1, argv + argc);
    if (args.size() != 1) {
        std::println(stderr, "usage: args <count>");
        return 2;
    }
    auto count = to_int(args[0]);
    if (!count) {
        std::println(stderr, "not a number: {}", args[0]);
        return 2;
    }
    for (int i = 1; i <= *count; ++i) std::print("{} ", i);
    std::println("");
}
```

```sh
./args 5
./args 5abc
./args "1 2"
./args
```

```text
$ ./args 5
1 2 3 4 5
$ ./args 5abc
not a number: 5abc
↩ код виходу: 2
$ ./args "1 2"
not a number: 1 2
↩ код виходу: 2
$ ./args
usage: args <count>
↩ код виходу: 2
```

- `argc` рахує й назву програми; `argv[argc]` — `nullptr`.
- `vector<string_view>` замість `char**`: є `size()`, цикли, порівняння. Небезпеки немає: `argv` живе до кінця.
- `from_chars` перевіряє **весь** рядок і не кидає винятків. `std::stoi("5abc")` мовчки дав би 5.

Змінна середовища — `std::getenv("HOME")`; вона може повернути `nullptr`.

## 4. До і після

`life.cpp`

```cpp
#include <cstdlib>
#include <print>
#include <stdexcept>
#include <string>
#include <string_view>

struct Tracer {
    std::string name;
    explicit Tracer(std::string n) : name(std::move(n)) { std::println("+ {}", name); }
    ~Tracer() { std::println("- {}", name); }
};

Tracer global{"global"};

Tracer& lazy() {
    static Tracer instance{"lazy"};
    return instance;
}

int main(int, char* argv[]) {
    std::setbuf(stdout, nullptr);
    std::println("main");
    Tracer local{"local"};
    lazy();
    std::atexit([] { std::println("atexit"); });
    std::string_view mode = argv[1] ? argv[1] : "return";
    if (mode == "exit") std::exit(4);
    if (mode == "abort") std::abort();
    if (mode == "throw") throw std::runtime_error("nobody catches me");
}
```

```sh
./life return
./life exit
./life abort 2>/dev/null; echo "code $?"
./life throw 2>&1; echo "code $?"
```

```text
$ ./life return
+ global
main
+ local
+ lazy
- local
atexit
- lazy
- global
$ ./life exit
+ global
main
+ local
+ lazy
atexit
- lazy
- global
↩ код виходу: 4
$ ./life abort 2>/dev/null; echo "code $?"
+ global
main
+ local
+ lazy
code 134
$ ./life throw 2>&1; echo "code $?"
+ global
main
+ local
+ lazy
libc++abi: terminating due to uncaught exception of type std::runtime_error: nobody catches me
code 134
```

1. Глобальні об'єкти створюються **до** `main`.
2. `return` знищує локальні, потім `atexit` і статичні — у зворотному порядку створення.
3. `std::exit` локальних **не** знищує: не скинутий файл у локальній змінній пропаде.
4. `abort` і непійманий виняток не прибирають нічого. 134 = 128 + 6 (`SIGABRT`).

| Спосіб | Локальні | Статичні, `atexit` |
|---|---|---|
| `return` | так | так |
| `std::exit` | **ні** | так |
| `std::abort`, непійманий виняток | ні | ні |

## 5. Останній рубіж

```cpp
#include <cstdlib>
#include <exception>
#include <print>
#include <stdexcept>

void run() { throw std::runtime_error("database unavailable"); }

int main() try {
    run();
} catch (const std::exception& e) {
    std::println(stderr, "fatal: {}", e.what());
    return EXIT_FAILURE;
}
```

```text
▶ (stderr) fatal: database unavailable
↩ код виходу 1
```

Так помилка має зрозумілий текст, а стек розмотується: деструктори виконано.

## 6. Порядок глобальних об'єктів

В одному файлі — у порядку оголошення. **Між файлами порядку немає**: глобальний об'єкт з `a.cpp`, що користується глобальним з `b.cpp`, може застати його ще не створеним.

Ліки — локальна `static`, як `lazy()` вище: створюється за першого виклику, рівно раз, навіть із кількох потоків.

Ще краще — не мати глобального стану, а сталі робити `constexpr`: вони готові ще до запуску. `constinit` змусить компілятор перевірити, що змінна ініціалізується без виконання коду:

```cpp
#include <cstdlib>

constinit int good = 6 * 7;
constinit int bad = std::rand();

int main() {}
```

```text
✗ рядок 4: variable does not have a constant initializer
```

## Ключовий приклад: налаштування програми

Рівень журналу потрібен усюди.

**Спосіб 1 — глобальна змінна.** Порядок ініціалізації невідомий, тести заважають один одному.

**Спосіб 2 — функція з `static`.** Порядок розв'язано, прихована залежність лишилася.

**Спосіб 3 — створити в `main` і передати.** Видно, хто від чого залежить; у тесті — інше значення.

```cpp
#include <print>
#include <string>

struct Settings {
    std::string level = "info";
};

Settings& shared() {
    static Settings settings;
    return settings;
}

class Service {
public:
    explicit Service(const Settings& settings) : settings_(settings) {}
    void run() const { std::println("run with {}", settings_.level); }

private:
    const Settings& settings_;
};

int main() {
    std::println("{}", shared().level);
    Settings settings{.level = "debug"};
    Service{settings}.run();
}
```

```text
▶ info
▶ run with debug
```

**Урок:** `main` — місце, де все створюють і з'єднують. Решта програми отримує готове.

## Кілька способів зрозуміти

- **Театр.** До глядачів уже працюють освітлювачі (глобальні об'єкти), після завіси — прибиральники.
- **Мотрійка.** Що відкрили останнім, закриваємо першим.
- **Пожежний вихід.** `exit` — вийти з будівлі, не замкнувши кабінету; `abort` — висадити вікно.

## Передбачте

1. Виняток кинув конструктор глобального об'єкта. Хто його зловить?

*Міркування:* ніхто: `main` ще не почався. `std::terminate`.

2. `int main() { return -1; }` — що покаже `echo $?`?

*Міркування:* 255: вісім молодших бітів.

3. Глобальний об'єкт ніхто не вживає. Чи виконається його конструктор?

*Міркування:* так, якщо він у файлі, що потрапив у програму. З бібліотеки `.a` лінкер бере лише потрібні файли, і такий об'єкт може зникнути.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `std::exit` з глибини функцій | локальні не прибрано | виняток до `main` |
| Глобальний об'єкт з іншого файлу | порядок не визначено | локальна `static` |
| `atoi` для аргументів | помилка схожа на 0 | `from_chars` |
| Помилки в `stdout` | псують вивід у трубі | `println(stderr, …)` |
| Важка робота до `main` | повільний старт, немає де зловити | у `main` |

## Шпаргалка

- `return` прибирає все, `exit` — без локальних, `abort` — нічого.
- `std::vector<std::string_view> args(argv + 1, argv + argc);`
- Глобальне → `constexpr`, `constinit` або функція з `static`.
- `main` = `try` + повідомлення + `EXIT_FAILURE`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Запустили `./app -v "my file"`. Чому дорівнюють `argc` і `argv[2]`?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <cstdlib>
#include <print>

struct T {
    int id;
    explicit T(int i) : id(i) {}
    ~T() { std::print("{} ", id); }
};

T one{1};

void f() {
    static T two{2};
    T three{3};
}

int main() {
    T four{4};
    f();
    f();
    std::exit(0);
}
```

### Рівень 3. Написати

**3.** Розберіть аргументи виду `--name=value` у словник; решта — позиційні.

**4.** Напишіть об'єкт `AtExit`, що виконає дію в кінці **блоку**, навіть якщо кинуто виняток.

### Рівень 4. Глибше

**5.** Як компілятор забезпечує, що локальна `static` створиться один раз навіть із кількох потоків?

### Відповіді

1. 3 і `my file`: лапки з'їла оболонка.

2. `3 3 2 1`. `three` знищено двічі, `four` — жодного разу через `exit`, а статичні йдуть у зворотному порядку створення.

3. Один з розв'язків:

   ```cpp
   #include <map>
   #include <print>
   #include <string>
   #include <string_view>
   #include <vector>

   struct Args {
       std::map<std::string, std::string> options;
       std::vector<std::string> positional;
   };

   Args parse(int argc, char* argv[]) {
       Args result;
       for (int i = 1; i < argc; ++i) {
           std::string_view arg = argv[i];
           if (!arg.starts_with("--")) {
               result.positional.emplace_back(arg);
               continue;
           }
           arg.remove_prefix(2);
           auto eq = arg.find('=');
           result.options[std::string(arg.substr(0, eq))] = eq == arg.npos ? "true" : std::string(arg.substr(eq + 1));
       }
       return result;
   }

   int main(int argc, char* argv[]) {
       auto [options, positional] = parse(argc, argv);
       std::println("{} {}", options, positional);
   }
   ```

   ```text
   ▶ {"fast": "true", "level": "debug"} ["in.txt"]
   ```
   `substr(0, npos)` — весь рядок, тож випадок без `=` не потребує окремої гілки.

4. Один з розв'язків:

   ```cpp
   #include <print>
   #include <stdexcept>
   #include <utility>

   template <class F>
   class AtExit {
   public:
       explicit AtExit(F f) : f_(std::move(f)) {}
       ~AtExit() { f_(); }
       AtExit(const AtExit&) = delete;
       AtExit& operator=(const AtExit&) = delete;

   private:
       F f_;
   };

   int main() {
       try {
           AtExit guard{[] { std::println("cleaned"); }};
           throw std::runtime_error("oops");
       } catch (const std::exception& e) {
           std::println("{}", e.what());
       }
   }
   ```

   ```text
   ▶ cleaned
   ▶ oops
   ```

5. Поруч зі змінною лежить прапорець. Перевірка «вже готово?» — одне дешеве читання; лише коли ні, береться замок (`__cxa_guard_acquire`), і решта потоків чекає. Якщо конструктор кинув виняток, наступний виклик спробує знову.
