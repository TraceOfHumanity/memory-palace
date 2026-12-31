# C++: класи

Клас потрібен, коли є що захищати: правило, яке має бути правдою завжди. «Чисельник скорочено», «кінець не раніше початку». Немає правила — досить `struct`. Уся механіка конструкторів, `private` та `const` служить цьому.

Пов'язані нотатки: [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md), [16-operator-overloading.md](16-operator-overloading.md), [[C++ — зміст]].

---

## 1. Клас і його правило

```cpp
#include <numeric>
#include <print>
#include <stdexcept>

class Fraction {
public:
    Fraction(int num, int den) : num_(num), den_(den) {
        if (den == 0) throw std::invalid_argument("zero denominator");
        if (den_ < 0) {
            num_ = -num_;
            den_ = -den_;
        }
        int g = std::gcd(num_, den_);
        num_ /= g;
        den_ /= g;
    }

    int num() const { return num_; }
    int den() const { return den_; }
    void add(int whole) { num_ += whole * den_; }

private:
    int num_;
    int den_;
};

int main() {
    Fraction f{6, -8};
    f.add(1);
    std::println("{}/{}", f.num(), f.den());
    try {
        Fraction bad{1, 0};
    } catch (const std::invalid_argument& e) {
        std::println("{}", e.what());
    }
}
```

```text
▶ 1/4
▶ zero denominator
```

Поза класом зламати правило неможливо, тож перевіряти його в кожній функції не треба. **Конструктор або створює правильний об'єкт, або кидає виняток.** Напівготових не буває; методу `init()` не потрібно.

`struct` і `class` різняться лише тим, що в `struct` усе типово `public`.

## 2. Список ініціалізації

`: num_(num), den_(den)` **створює** поля. Присвоєння в тілі — це вже друге значення; а `const`, посилання й типи без порожнього конструктора інакше не створити взагалі.

Порядок — **за оголошенням у класі**, а не за списком:

```cpp
#include <print>

struct Pair {
    int a;
    int b;
    explicit Pair(int x) : b(x), a(b + 1) {}
};

int main() {
    Pair p{1};
    std::println("{}", p.b);
}
```

```text
⚠ рядок 6: field 'b' will be initialized after field 'a' [-Wreorder-ctor]
⚠ рядок 6: field 'b' is uninitialized when used here [-Wuninitialized]
▶ 1
```

`a` ініціалізовано першим, зі сміття в `b`. Компілятор попереджає — послухайте його.

Значення просто біля поля (`int retries_ = 3;`) — найкоротший спосіб; список його перекриває.

## 3. `explicit`

```cpp
#include <vector>

class Buffer {
public:
    explicit Buffer(int size) : data_(static_cast<unsigned>(size)) {}

private:
    std::vector<char> data_;
};

void send(const Buffer&) {}

int main() {
    send(Buffer{10});
    send(10);
}
```

```text
✗ рядок 15: no matching function for call to 'send'
```

Конструктор з одним аргументом — ще й мовчазне перетворення. Пишіть `explicit` **завжди**, крім випадків, коли це справді «те саме значення» (`string` з літерала).

## 4. Кілька конструкторів

```cpp
#include <print>
#include <string>

class Server {
public:
    Server() : Server("localhost") {}
    explicit Server(std::string host, int port = 80) : host_(std::move(host)), port_(port) {}

    static Server local(int port) { return Server("127.0.0.1", port); }

    void show() const { std::print("{}:{} ", host_, port_); }

private:
    std::string host_;
    int port_;
};

int main() {
    Server{}.show();
    Server{"a.com", 443}.show();
    Server::local(9000).show();
    std::println("");
}
```

```text
▶ localhost:80 a.com:443 127.0.0.1:9000
```

- Один конструктор кличе інший — **делегування**.
- `static`-функція з назвою зрозуміліша за третій конструктор.
- Є будь-який конструктор — порожній сам не з'явиться; повернути: `Server() = default;`.

## 5. `const`, `static`, `friend`, `mutable`

```cpp
#include <optional>
#include <print>
#include <utility>
#include <vector>

class Stats {
public:
    void add(double x) {
        values_.push_back(x);
        mean_.reset();
    }
    double mean() const {
        if (!mean_) {
            double sum = 0;
            for (double x : values_) sum += x;
            mean_ = sum / static_cast<double>(values_.size());
            ++computed;
        }
        return *mean_;
    }
    static inline int computed = 0;

private:
    std::vector<double> values_;
    mutable std::optional<double> mean_;

    friend bool same(const Stats& a, const Stats& b) { return a.values_ == b.values_; }
};

int main() {
    Stats s;
    s.add(1);
    s.add(4);
    s.mean();
    std::println("{} {} {}", s.mean(), Stats::computed, same(s, s));
}
```

```text
▶ 2.5 1 true
```

- `const`-метод обіцяє не змінити **видимого** стану. Кеш — `mutable`. Але читають `const` з кількох потоків сміливо, тож кеш потребує м'ютекса.
- `static` належить класові, а не об'єктові.
- `friend` — функція ззовні з доступом усередину. Рідко: оператори, фабрики.

## 6. Що компілятор пише сам

Порожній конструктор, деструктор, копіювання й переміщення (по два). Якщо поля самі вміють копіюватися й прибирати, не пишіть **нічого**: див. [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md).

`= default` — «зроби типово», `= delete` — «заборонено».

## 7. `struct` без методів

```cpp
#include <print>
#include <string>

struct Address {
    std::string city;
    std::string street;
    int house = 1;

    bool operator==(const Address&) const = default;
};

int main() {
    Address a{.city = "Kyiv", .street = "Khreshchatyk"};
    Address b = a;
    b.house = 22;
    std::println("{} {}", a == b, a == Address{"Kyiv", "Khreshchatyk", 1});
}
```

```text
▶ false true
```

Агрегат: без конструкторів і приватних полів. Ідеальний для налаштувань, результатів, повідомлень. Геттери до кожного поля нічого не захищають — лише шумлять.

## Ключовий приклад: проміжок часу

Правило: кінець не раніше початку.

**Спосіб 1 — `struct` і надія.** Кожна функція перевіряє сама або забуває.

**Спосіб 2 — клас із винятком у конструкторі.** Неправильний не існує.

**Спосіб 3 — інше представлення:** початок і **тривалість** беззнаковим числом. Неправильне неможливо навіть записати.

```cpp
#include <print>
#include <stdexcept>

class Period {
public:
    Period(int start, int end) : start_(start), end_(end) {
        if (end < start) throw std::invalid_argument("end before start");
    }
    int length() const { return end_ - start_; }
    bool overlaps(const Period& o) const { return start_ < o.end_ && o.start_ < end_; }

private:
    int start_, end_;
};

struct Span {
    int start;
    unsigned length;
};

int main() {
    Period a{1, 5}, b{4, 9};
    std::println("{} {}", a.length(), a.overlaps(b));
    try {
        Period{5, 1};
    } catch (const std::invalid_argument& e) {
        std::println("{}", e.what());
    }
    Span s{1, 4};
    std::println("{}", s.length);
}
```

```text
▶ 4 true
▶ end before start
▶ 4
```

**Урок:** найкраща перевірка — та, якої не треба, бо погане значення не має форми.

## Кілька способів зрозуміти

- **Автомат із кавою.** Кнопки (`public`) дають каву; нутрощі (`private`) закрито, щоб ніхто не налив води в монетоприймач.
- **Контролер на вході.** Перевірив у конструкторі — усередині всі свої.
- **Функція з прихованим параметром.** `f.add(1)` — це `add(&f, 1)`; той параметр і є `this`.

## Передбачте

1. `sizeof` порожнього класу?

*Міркування:* 1: у двох об'єктів мають бути різні адреси.

2. Чи може метод читати `private` **іншого** об'єкта того самого класу?

*Міркування:* так: захист — для класу, а не для об'єкта.

3. Конструктор кинув виняток після створення половини полів. Що з ними?

*Міркування:* створені поля знищаться, деструктор самого класу — ні: об'єкта не було.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Метод `init()` після конструктора | напівготові об'єкти | усе в конструкторі |
| Без `explicit` | несподівані перетворення | `explicit` |
| Геттер і сетер на кожне поле | правило не захищене | дія: `add`, `rename` |
| Поле-посилання чи `const` | клас не присвоїти | значення або вказівник |
| Геттер повертає `T&` | внутрішнє змінюють ззовні | `const T&` |

## Шпаргалка

- Є правило — `class`; немає — `struct`.
- Поля — біля оголошення або у списку, у порядку класу.
- `explicit`, `const` на методах — за звичкою.
- Нічого не пишіть про копіювання, доки не мусите.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```cpp
#include <print>

struct T {
    static inline int alive = 0;
    T() { ++alive; }
    T(const T&) { ++alive; }
    ~T() { --alive; }
};

void f(T) { std::print("{} ", T::alive); }

int main() {
    T a;
    f(a);
    T b[3];
    std::println("{}", T::alive);
}
```

### Рівень 2. Прокрутіть у голові

**2.** У якому порядку?

```cpp
#include <print>

struct Part {
    char name;
    explicit Part(char n) : name(n) { std::print("+{} ", n); }
    ~Part() { std::print("-{} ", name); }
};

struct Car {
    Part engine{'E'};
    Part wheels{'W'};
    Car() { std::print("+Car "); }
    ~Car() { std::print("-Car "); }
};

int main() { Car car; }
```

### Рівень 3. Написати

**3.** `Temperature`: зберігає кельвіни, створюється з градусів Цельсія чи Фаренгейта, не нижче абсолютного нуля.

**4.** Банківський рахунок: переказ або відбувається повністю, або не відбувається.

### Рівень 4. Глибше

**5.** Як тримати реалізацію класу так, щоб зміна приватних полів не перезбирала весь проєкт?

### Відповіді

1. `2 4`. Під час `f` жива ще й копія; після — `a` і три елементи масиву.

2. `+E +W +Car -Car -W -E`. Спершу поля, потім тіло конструктора; знищення — дзеркально.

3. Один з розв'язків:

   ```cpp
   #include <print>
   #include <stdexcept>

   class Temperature {
   public:
       static Temperature celsius(double c) { return Temperature(c + 273.15); }
       static Temperature fahrenheit(double f) { return celsius((f - 32) * 5 / 9); }

       double kelvin() const { return kelvin_; }
       double celsius() const { return kelvin_ - 273.15; }

   private:
       explicit Temperature(double k) : kelvin_(k) {
           if (!(k >= 0)) throw std::domain_error("below absolute zero");
       }
       double kelvin_;
   };

   int main() {
       std::println("{:.2f} {:.1f}", Temperature::celsius(20).kelvin(), Temperature::fahrenheit(212).celsius());
       try {
           Temperature::celsius(-300);
       } catch (const std::domain_error& e) {
           std::println("{}", e.what());
       }
   }
   ```

   ```text
   ▶ 293.15 100.0
   ▶ below absolute zero
   ```
   Конструктор приватний: одиницю завжди видно з назви. `!(k >= 0)` відкидає й NaN, а `k < 0` пропустило б.

4. Один з розв'язків:

   ```cpp
   #include <print>
   #include <stdexcept>

   class Account {
   public:
       explicit Account(long cents) : cents_(cents) {
           if (cents < 0) throw std::invalid_argument("negative balance");
       }
       long cents() const { return cents_; }

       void transfer_to(Account& other, long amount) {
           if (amount <= 0) throw std::invalid_argument("amount must be positive");
           if (amount > cents_) throw std::runtime_error("not enough money");
           cents_ -= amount;
           other.cents_ += amount;
       }

   private:
       long cents_;
   };

   int main() {
       Account a{1000}, b{0};
       a.transfer_to(b, 300);
       try {
           a.transfer_to(b, 5000);
       } catch (const std::runtime_error& e) {
           std::println("{} | {} {}", e.what(), a.cents(), b.cents());
       }
   }
   ```

   ```text
   ▶ not enough money | 700 300
   ```
   Усі перевірки — **до** першої зміни.

5. Ідіома PIMPL: у заголовку — `struct Impl; std::unique_ptr<Impl> impl_;`, а поля — у `.cpp`. Розмір і заголовок сталі. Ціна — виділення й непряме звертання. Деструктор оголошують у заголовку, а `= default` пишуть у `.cpp`, де `Impl` уже відомий; приклад — у [23-headers-modules-and-linkage.md](23-headers-modules-and-linkage.md).
