# C++: успадкування й віртуальні функції

`shape->area()` — яка функція виконається, компілятор не знає: це залежить від об'єкта. Механізм простий: прихований вказівник на таблицю. Набагато складніше питання — коли успадкування взагалі доречне.

Пов'язані нотатки: [11-cpp-classes.md](11-cpp-classes.md), [14-smart-pointers.md](14-smart-pointers.md), [33-type-erasure-and-polymorphism.md](33-type-erasure-and-polymorphism.md), [[C++ — зміст]].

---

## 1. `virtual`

```cpp
#include <print>

struct Animal {
    virtual ~Animal() = default;
    virtual void speak() const { std::print("... "); }
    void name() const { std::print("animal "); }
};
struct Dog final : Animal {
    void speak() const override { std::print("woof "); }
    void name() const { std::print("dog "); }
};

int main() {
    Dog dog;
    const Animal& a = dog;
    a.speak();
    a.name();
    dog.name();
    Animal sliced = dog;
    sliced.speak();
    std::println("");
}
```

```text
▶ woof animal dog ...
```

- `virtual` — вибір за **справжнім** типом; без нього — за типом змінної.
- Поліморфізм діє лише через посилання чи вказівник. `Animal sliced = dog` **відрізав** собачу частину.
- `override` — «перевизначаю»: помилка в підписі стане помилкою збирання. Пишіть завжди.
- `final` — далі не успадковувати або не перевизначати.

```cpp
struct Base {
    virtual ~Base() = default;
    virtual void draw(int) const {}
};
struct Derived : Base {
    void draw(int) override {}
};

int main() {}
```

```text
✗ рядок 6: non-virtual member function marked 'override' hides virtual member function
```

Забули `const` — без `override` вийшла б нова функція, яку ніхто не викликає.

## 2. Таблиця віртуальних функцій

```text
об'єкт Dog               таблиця Dog
┌───────────┐            ┌──────────────┐
│ vptr      │ ─────────► │ ~Dog         │
│ поля      │            │ Dog::speak   │
└───────────┘            └──────────────┘
```

```cpp
#include <print>

struct Plain {
    int x;
    void f() {}
};
struct Virtual {
    int x;
    virtual void f() {}
    virtual void g() {}
};

int main() { std::println("{} {}", sizeof(Plain), sizeof(Virtual)); }
```

```text
▶ 4 16
```

Один вказівник на об'єкт, скільки б функцій не було. Виклик: прочитати `vptr`, прочитати адресу, стрибнути. Сам стрибок дешевий; дорого те, що функцію **не вбудувати** в місце виклику. `final` часом повертає цю можливість.

## 3. Абстрактний клас

```cpp
#include <memory>
#include <print>
#include <string>
#include <vector>

class Logger {
public:
    virtual ~Logger() = default;
    void info(const std::string& text) { write("[info] " + text); }

private:
    virtual void write(const std::string& line) = 0;
};

class Console final : public Logger {
    void write(const std::string& line) override { std::println("{}", line); }
};

class Memory final : public Logger {
public:
    std::vector<std::string> lines;

private:
    void write(const std::string& line) override { lines.push_back(line); }
};

void work(Logger& log) { log.info("working"); }

int main() {
    Console console;
    Memory memory;
    work(console);
    work(memory);
    std::println("{}", memory.lines);
}
```

```text
▶ [info] working
▶ ["[info] working"]
```

`= 0` — реалізації немає, об'єкта не створити. Інтерфейс — клас лише з таких функцій.

Відкритий невіртуальний `info` і приватний віртуальний `write` — «невіртуальний інтерфейс»: спільне (формат, перевірка) — в одному місці. Приватну функцію перевизначати можна.

## 4. Деструктор

`delete` через базу без віртуального деструктора — невизначена поведінка: поля нащадка не прибрано. Правило: деструктор бази — або `public virtual`, або `protected`.

## 5. Конструктор і віртуальне

```cpp
#include <print>

struct Base {
    Base() { hello(); }
    virtual ~Base() { hello(); }
    virtual void hello() { std::print("base "); }
};
struct Derived : Base {
    ~Derived() override { std::print("~derived "); }
    void hello() override { std::print("derived "); }
};

int main() { Derived d; }
```

```text
▶ base ~derived base
```

Доки працює конструктор бази, нащадка **ще немає**, тому викликається базова версія. Не викликайте віртуального з конструктора.

## 6. `dynamic_cast`

```cpp
#include <memory>
#include <print>
#include <typeinfo>

struct Shape {
    virtual ~Shape() = default;
};
struct Circle : Shape {
    double r = 2;
};
struct Square : Shape {};

int main() {
    std::unique_ptr<Shape> s = std::make_unique<Circle>();
    if (auto* c = dynamic_cast<Circle*>(s.get())) std::println("circle {}", c->r);
    std::println("{}", dynamic_cast<Square*>(s.get()) == nullptr);
    const Shape& ref = *s;
    std::println("{}", typeid(ref) == typeid(Circle));
    try {
        (void)dynamic_cast<const Square&>(ref);
    } catch (const std::bad_cast&) {
        std::println("bad cast");
    }
}
```

```text
▶ circle 2
▶ true
▶ true
▶ bad cast
```

Низка `if (dynamic_cast…)` — знак, що бракує віртуальної функції або що потрібен `std::variant`.

## 7. Кілька баз

Від кількох **інтерфейсів** — нормально. Спільний предок із полями з'явиться двічі — «ромб»:

```cpp
#include <print>

struct Device {
    int id = 0;
};
struct Printer : virtual Device {};
struct Scanner : virtual Device {};
struct Copier : Printer, Scanner {};

int main() {
    Copier c;
    c.id = 5;
    std::println("{} {}", static_cast<Printer&>(c).id, static_cast<Scanner&>(c).id);
}
```

```text
▶ 5 5
```

`virtual`-успадкування лишає одного предка, але ускладнює все. Краще не потрапляти.

## 8. Чи успадковувати

- **Підстановка Лісков:** нащадок має годитися всюди, де чекають на предка. Квадрат — не прямокутник зі змінною шириною.
- «Має» — поле, «є» — успадкування. Авто **має** двигун.
- `private`-успадкування — «реалізовано через»; майже завжди краще поле.
- Не успадковуйте від `std::vector`, `std::string`: деструктор не віртуальний.

## Ключовий приклад: площа фігур трьома механізмами

**Спосіб 1 — віртуальні функції.** Нові **типи** додавати легко, нові **дії** — важко (правити всі класи).

**Спосіб 2 — `std::variant` + `std::visit`.** Навпаки: дії легко, типи — закритий список. Пам'ять підряд, без купи.

**Спосіб 3 — шаблон.** Тип відомо під час компіляції: найшвидше, але різних фігур в один вектор не покласти.

```cpp
#include <memory>
#include <print>
#include <variant>
#include <vector>

struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;
};
struct VRect : Shape {
    double w, h;
    VRect(double a, double b) : w(a), h(b) {}
    double area() const override { return w * h; }
};

struct Rect {
    double w, h;
    double area() const { return w * h; }
};
struct Triangle {
    double base, height;
    double area() const { return base * height / 2; }
};

double total(const auto& shapes) {
    double sum = 0;
    for (const auto& s : shapes) sum += s.area();
    return sum;
}

int main() {
    std::vector<std::unique_ptr<Shape>> a;
    a.push_back(std::make_unique<VRect>(2, 3));
    std::vector<std::variant<Rect, Triangle>> b{Rect{2, 3}, Triangle{2, 3}};
    std::vector<Rect> c{{2, 3}, {1, 1}};
    double sum = 0;
    for (const auto& s : b) sum += std::visit([](const auto& x) { return x.area(); }, s);
    std::println("{} {} {}", a[0]->area(), sum, total(c));
}
```

```text
▶ 6 9 7
```

**Урок:** спитайте, що додаватимуть частіше: типи чи дії. Відповідь і є вибором.

## Кілька способів зрозуміти

- **Телефонна книга.** `vptr` — книга, яку носить об'єкт: «якщо питають `speak` — ось номер».
- **Посада.** Інтерфейс — посадова інструкція; клас — людина на посаді.
- **Розріз.** Собака, вкладена в коробку «тварина», утрачає все, що не влізло.

## Передбачте

1. `std::vector<Animal> v; v.push_back(Dog{});`

*Міркування:* зрізання: у векторі тварини, `speak` — «...».

2. Значення параметра за замовчуванням різні в базі й нащадку. Яке візьмуть через `Base&`?

*Міркування:* базове: його підставляє компілятор за типом змінної, а тіло — нащадкове. Не змінюйте їх.

3. Чи може конструктор бути віртуальним?

*Міркування:* ні: таблиці ще немає. «Віртуальне копіювання» — метод `clone()`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Без `override` | нова функція замість перевизначення | `override` |
| Параметр `Base` за значенням | зрізання | `const Base&` |
| Невіртуальний деструктор | невизначена поведінка | `virtual ~Base() = default` |
| Глибоке дерево класів | зміна вгорі ламає все | композиція, 1–2 рівні |
| Віртуальне в конструкторі | базова версія | фабрика |

## Шпаргалка

- База: `virtual ~B() = default;`, функції `= 0`.
- Нащадок: `final`, `override`.
- Через `&`, `*`, `unique_ptr`.
- Закритий список типів → `variant`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```cpp
#include <print>

struct A {
    virtual ~A() = default;
    virtual int f() const { return 1; }
    int g() const { return f() * 10; }
};
struct B : A {
    int f() const override { return A::f() + 1; }
    int g() const { return -1; }
};

int main() {
    B b;
    A& a = b;
    std::println("{} {} {}", a.f(), a.g(), b.g());
}
```

### Рівень 2. Знайти

**2.** Чому `Penguin : Bird` із `void fly() override { throw …; }` — погана модель?

### Рівень 3. Написати

**3.** `clone()`: скопіювати вектор фігур, не знаючи їхніх типів.

**4.** Фабрика: створити об'єкт за назвою; нові типи реєструються без правки фабрики.

### Рівень 4. Глибше

**5.** Чому додати віртуальну функцію посередині класу небезпечно для бібліотеки `.so`?

### Відповіді

1. `2 20 -1`. `g` невіртуальна, та всередині неї `f()` — віртуальний виклик.

2. Нащадок не годиться там, де чекають на птаха: код, що викликає `fly()`, ламається. Літання — окремий інтерфейс `Flying`, який має не кожен птах.

3. Один з розв'язків:

   ```cpp
   #include <memory>
   #include <print>
   #include <vector>

   struct Shape {
       virtual ~Shape() = default;
       virtual std::unique_ptr<Shape> clone() const = 0;
       virtual void scale(double k) = 0;
       virtual double area() const = 0;
   };

   template <class Self>
   struct Cloneable : Shape {
       std::unique_ptr<Shape> clone() const override {
           return std::make_unique<Self>(static_cast<const Self&>(*this));
       }
   };

   struct Square final : Cloneable<Square> {
       double a;
       explicit Square(double side) : a(side) {}
       void scale(double k) override { a *= k; }
       double area() const override { return a * a; }
   };

   int main() {
       std::vector<std::unique_ptr<Shape>> v;
       v.push_back(std::make_unique<Square>(2));
       std::vector<std::unique_ptr<Shape>> copy;
       for (const auto& s : v) copy.push_back(s->clone());
       copy[0]->scale(10);
       std::println("{} {}", v[0]->area(), copy[0]->area());
   }
   ```

   ```text
   ▶ 4 400
   ```
   Проміжний шаблон знає нащадка наперед (CRTP), тож `clone` пишуть раз.

4. Один з розв'язків:

   ```cpp
   #include <functional>
   #include <map>
   #include <memory>
   #include <print>
   #include <stdexcept>
   #include <string>

   struct Command {
       virtual ~Command() = default;
       virtual void run() = 0;
   };

   class Registry {
   public:
       template <class T>
       void add(const std::string& name) {
           makers_[name] = [] { return std::make_unique<T>(); };
       }
       std::unique_ptr<Command> make(const std::string& name) const {
           auto it = makers_.find(name);
           if (it == makers_.end()) throw std::invalid_argument("unknown command: " + name);
           return it->second();
       }

   private:
       std::map<std::string, std::function<std::unique_ptr<Command>()>> makers_;
   };

   struct Hello final : Command {
       void run() override { std::println("hello"); }
   };

   int main() {
       Registry registry;
       registry.add<Hello>("hello");
       registry.make("hello")->run();
       try {
           registry.make("dance");
       } catch (const std::invalid_argument& e) {
           std::println("{}", e.what());
       }
   }
   ```

   ```text
   ▶ hello
   ▶ unknown command: dance
   ```

5. Місце функції в таблиці — її номер. Старі програми покличуть за старим номером іншу функцію. Це злам ABI. Додавати можна хіба в кінець останнього класу, а краще — новий інтерфейс; див. [36-cpp-abi-and-interop.md](36-cpp-abi-and-interop.md).
