# C++: RAII і правило нуля

Як не забути закрити файл, коли функція має п'ять виходів і може кинути виняток? Доручити це тому, хто не забуває: закритій дужці. Деструктор викликається завжди. Уся безпека ресурсів у C++ стоїть на цьому одному факті.

Пов'язані нотатки: [13-move-semantics.md](13-move-semantics.md), [14-smart-pointers.md](14-smart-pointers.md), [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md), [[C++ — зміст]].

---

## 1. Ідея

Ресурс — усе, що треба повернути: пам'ять, файл, замок, з'єднання, транзакція. **RAII**: узяв у конструкторі, віддав у деструкторі, а час життя об'єкта — час володіння.

```cpp
#include <cstdio>
#include <print>
#include <stdexcept>
#include <string>

class File {
public:
    File(const std::string& path, const char* mode) : handle_(std::fopen(path.c_str(), mode)) {
        if (!handle_) throw std::runtime_error("cannot open " + path);
    }
    ~File() {
        std::fclose(handle_);
        std::println("closed");
    }
    File(const File&) = delete;
    File& operator=(const File&) = delete;

    void write(const std::string& text) { std::fputs(text.c_str(), handle_); }

private:
    std::FILE* handle_;
};

void save(bool fail) {
    File file("out.txt", "w");
    file.write("hello");
    if (fail) throw std::runtime_error("something broke");
}

int main() {
    save(false);
    try {
        save(true);
    } catch (const std::exception& e) {
        std::println("{}", e.what());
    }
    try {
        File missing("no/such/file", "r");
    } catch (const std::exception& e) {
        std::println("{}", e.what());
    }
}
```

```text
▶ closed
▶ closed
▶ something broke
▶ cannot open no/such/file
```

У `save` немає ні `fclose`, ні `goto cleanup`, ні `try`. Виняток **розмотує стек** і знищує локальні об'єкти.

## 2. Порядок

Знищення — дзеркало створення. Тому залежності прибираються правильно: спершу запит, потім з'єднання.

```cpp
#include <print>

struct Resource {
    const char* name;
    explicit Resource(const char* n) : name(n) { std::print("+{} ", n); }
    ~Resource() { std::print("-{} ", name); }
};

int main() {
    Resource connection("connection");
    Resource transaction("transaction");
    {
        Resource lock("lock");
    }
    std::print("work ");
}
```

```text
▶ +connection +transaction +lock -lock work -transaction -connection
```

Блок `{ }` посеред функції — спосіб віддати замок раніше.

## 3. Чому не можна просто скопіювати

```cpp
class Buffer {
public:
    explicit Buffer(int n) : data_(new int[static_cast<unsigned>(n)]) {}
    ~Buffer() { delete[] data_; }

private:
    int* data_;
};

int main() {
    Buffer a(10);
    Buffer b = a;
}
```

```text
💥 рядок 4: AddressSanitizer: attempting double-free
```

Копія за замовчуванням скопіювала **вказівник**: два власники, два звільнення.

## 4. Правила трьох, п'яти, нуля

П'ять функцій: деструктор, копіювання (конструктор і присвоєння), переміщення (конструктор і присвоєння).

**Правило трьох:** потрібна одна — майже напевно потрібні й решта.

**Правило п'яти:** з C++11 додалися дві для переміщення.

**Правило нуля:** не пишіть **жодної**. Нехай ресурсами володіють поля, що вже це вміють: `vector`, `string`, `unique_ptr`.

```cpp
#include <algorithm>
#include <print>
#include <utility>
#include <vector>

class Five {
public:
    explicit Five(std::size_t n) : size_(n), data_(new int[n]{}) {}
    ~Five() { delete[] data_; }

    Five(const Five& o) : size_(o.size_), data_(new int[o.size_]) { std::copy_n(o.data_, size_, data_); }
    Five(Five&& o) noexcept : size_(std::exchange(o.size_, 0)), data_(std::exchange(o.data_, nullptr)) {}
    Five& operator=(Five o) noexcept {
        std::swap(size_, o.size_);
        std::swap(data_, o.data_);
        return *this;
    }

    int& operator[](std::size_t i) { return data_[i]; }
    std::size_t size() const { return size_; }

private:
    std::size_t size_;
    int* data_;
};

struct Zero {
    std::vector<int> data;
};

int main() {
    Five a(3);
    Five b = a;
    b[0] = 7;
    a = std::move(b);
    std::println("{} {} {}", a[0], a.size(), b.size());

    Zero c{{1, 2, 3}};
    Zero d = c;
    d.data[0] = 7;
    std::println("{} {}", c.data, d.data);
}
```

```text
▶ 7 3 0
▶ [1, 2, 3] [7, 2, 3]
```

`operator=(Five o)` бере **значення**: копію чи переміщення зробив викликач, лишилося обмінятися. Старе знищить `o`. Самоприсвоєння та винятки оброблено задарма.

| Що написано | Копія | Переміщення |
|---|---|---|
| нічого | є | є |
| деструктор | є (застаріле) | **немає**, буде копія |
| копіювання | є | немає |
| переміщення | заборонено | є |

Один зайвий `~T() {}` мовчки вимикає переміщення.

## 5. Обгорнути чужий ресурс

Не пишіть клас — візьміть `unique_ptr` зі своїм прибиральником:

```cpp
#include <cstdio>
#include <memory>
#include <print>

struct Close {
    void operator()(std::FILE* f) const noexcept { std::fclose(f); }
};
using FilePtr = std::unique_ptr<std::FILE, Close>;

int main() {
    FilePtr file{std::fopen("a.txt", "w")};
    if (!file) return 1;
    std::fputs("text", file.get());
    std::println("{}", sizeof file == sizeof(std::FILE*));
}
```

```text
▶ true
```

Готові обгортки: `std::fstream`, `std::lock_guard`, `std::jthread`, `std::unique_ptr`.

## 6. Деструктор не кидає

Деструктор — неявно `noexcept`: виняток з нього завершує програму. А якщо `fclose` не вдався й дані втрачено? Дайте **явний** `close()`, що повідомляє про помилку, а деструктор нехай закриває мовчки, як запасний шлях.

## Ключовий приклад: транзакція

Якщо щось пішло не так — відкотити.

**Спосіб 1 — `try`/`catch` у кожній функції.** Повторення; нова гілка з `return` забуде про відкіт.

**Спосіб 2 — клас `Transaction`:** деструктор відкочує, якщо не було `commit()`.

**Спосіб 3 — загальний `ScopeFail`** з лямбдою, для разових випадків.

```cpp
#include <exception>
#include <print>
#include <stdexcept>
#include <string>
#include <utility>

struct Db {
    void run(const std::string& sql) { std::print("{} ", sql); }
};

class Transaction {
public:
    explicit Transaction(Db& db) : db_(db) { db_.run("BEGIN"); }
    ~Transaction() {
        if (!done_) db_.run("ROLLBACK");
    }
    Transaction(const Transaction&) = delete;
    Transaction& operator=(const Transaction&) = delete;
    void commit() {
        db_.run("COMMIT");
        done_ = true;
    }

private:
    Db& db_;
    bool done_ = false;
};

template <class F>
class ScopeFail {
public:
    explicit ScopeFail(F f) : f_(std::move(f)) {}
    ~ScopeFail() {
        if (std::uncaught_exceptions() > before_) f_();
    }
    ScopeFail(const ScopeFail&) = delete;
    ScopeFail& operator=(const ScopeFail&) = delete;

private:
    F f_;
    int before_ = std::uncaught_exceptions();
};

void work(Db& db, bool fail) {
    Transaction t(db);
    db.run("INSERT");
    if (fail) throw std::runtime_error("x");
    t.commit();
}

int main() {
    Db db;
    work(db, false);
    std::println("");
    try {
        ScopeFail note{[] { std::print("| noted "); }};
        work(db, true);
    } catch (const std::exception&) {
        std::println("");
    }
}
```

```text
▶ BEGIN INSERT COMMIT
▶ BEGIN INSERT ROLLBACK | noted
```

**Урок:** нехай типовим буде безпечне. Забули `commit` — відкотилося; забути про відкіт неможливо.

## Кілька способів зрозуміти

- **Готельна картка.** Вийшли з номера — світло згасло саме.
- **`defer`, `with`, `finally`.** Те саме, але тут не треба **пам'ятати** написати його на кожному місці вживання: тип подбав раз.
- **Володіння — це дерево.** Об'єкт прибирає поля, поля — свої. Корінь — стек.

## Передбачте

1. `File("a.txt", "w");` окремим рядком, без імені?

*Міркування:* тимчасовий об'єкт: файл закрито вже на `;`. Те саме з `std::lock_guard(m);` — замок нічого не захищає.

2. Клас має `std::vector` і `std::unique_ptr`. Чи копіюється?

*Міркування:* ні: `unique_ptr` не копіюється, тож і клас. Переміщується — так.

3. `std::exit(0)` усередині `save`?

*Міркування:* локальні деструктори не виконаються.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `new` і `delete` в одній функції | витік під час винятку | `vector`, `make_unique` |
| Деструктор без заборони копії | подвійне звільнення | правило нуля або п'яти |
| `~T() {}` «про всяк випадок» | копії замість переміщень | не писати |
| `lock_guard(m);` | замок знято відразу | `std::lock_guard lock(m);` |
| Виняток з деструктора | `terminate` | явний `close()` |

## Шпаргалка

- Один клас — один ресурс.
- Прикладні класи — правило нуля.
- `unique_ptr<T, Deleter>` для ресурсів C.
- Копіювати не можна → `= delete`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи є тут витік, якщо `risky()` кине виняток? `int* p = new int[100]; risky(); delete[] p;`

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів і що надрукується?

```cpp
#include <print>
#include <utility>

struct T {
    T() = default;
    T(const T&) { std::print("copy "); }
    ~T() {}
};

int main() {
    T a;
    T b = std::move(a);
    T c = T();
    std::println("");
}
```

### Рівень 3. Написати

**3.** Таймер, що друкує назву, коли блок закінчився, і тимчасова зміна змінної з поверненням старого значення.

**4.** `UniqueFd` — власник файлового дескриптора Unix, що вміє переміщуватися.

### Рівень 4. Глибше

**5.** Чому `finally` не додали в C++?

### Відповіді

1. Так: до `delete[]` не дійде. `std::vector<int> p(100);` розв'язує все.

2. `copy`. `move` став копією, бо власний деструктор вимкнув переміщення. А `T c = T()` не копіює взагалі: об'єкт створено просто в `c`.

3. Один з розв'язків:

   ```cpp
   #include <chrono>
   #include <print>
   #include <string>
   #include <utility>

   class ScopedTimer {
   public:
       explicit ScopedTimer(std::string name) : name_(std::move(name)) {}
       ~ScopedTimer() {
           auto spent = std::chrono::steady_clock::now() - start_;
           std::println("{} took less than a second: {}", name_, spent < std::chrono::seconds(1));
       }
       ScopedTimer(const ScopedTimer&) = delete;
       ScopedTimer& operator=(const ScopedTimer&) = delete;

   private:
       std::string name_;
       std::chrono::steady_clock::time_point start_ = std::chrono::steady_clock::now();
   };

   template <class T>
   class Restore {
   public:
       Restore(T& variable, T value) : variable_(variable), old_(std::exchange(variable, std::move(value))) {}
       ~Restore() { variable_ = std::move(old_); }
       Restore(const Restore&) = delete;
       Restore& operator=(const Restore&) = delete;

   private:
       T& variable_;
       T old_;
   };

   int main() {
       int depth = 1;
       {
           ScopedTimer timer("block");
           Restore deeper(depth, 2);
           std::println("{}", depth);
       }
       std::println("{}", depth);
   }
   ```

   ```text
   ▶ 2
   ▶ block took less than a second: true
   ▶ 1
   ```

4. Один з розв'язків:

   ```cpp
   #include <fcntl.h>
   #include <print>
   #include <unistd.h>
   #include <utility>

   class UniqueFd {
   public:
       explicit UniqueFd(int fd = -1) noexcept : fd_(fd) {}
       UniqueFd(UniqueFd&& o) noexcept : fd_(std::exchange(o.fd_, -1)) {}
       UniqueFd& operator=(UniqueFd&& o) noexcept {
           std::swap(fd_, o.fd_);
           return *this;
       }
       ~UniqueFd() {
           if (fd_ >= 0) ::close(fd_);
       }
       int get() const noexcept { return fd_; }
       explicit operator bool() const noexcept { return fd_ >= 0; }

   private:
       int fd_;
   };

   int main() {
       UniqueFd a{::open("/dev/null", O_RDONLY)};
       int raw = a.get();
       UniqueFd b = std::move(a);
       std::println("{} {} {}", static_cast<bool>(a), static_cast<bool>(b), b.get() == raw);
       b = UniqueFd{};
       std::println("{}", ::fcntl(raw, F_GETFD) == -1);
   }
   ```

   ```text
   ▶ false true true
   ▶ true
   ```
   Копіювання заборонилося саме, бо оголошено переміщення.

5. Деструктор робить те саме краще: код прибирання пишуть раз — у типі, а не в кожному місці вживання; прибирається й частково створений об'єкт, і поле, і елемент контейнера. `finally` знає лише про одну функцію.
