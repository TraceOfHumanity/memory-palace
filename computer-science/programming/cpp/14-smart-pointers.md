# C++: розумні вказівники

Питання не «як звільнити пам'ять», а «**хто власник**». Один — `unique_ptr`. Кілька — `shared_ptr`. Не власник, лише дивиться — звичайний `T*`. Відповідь записують у тип, і компілятор стежить.

Пов'язані нотатки: [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [13-move-semantics.md](13-move-semantics.md), [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md), [[C++ — зміст]].

---

## 1. Чи потрібен вказівник узагалі

Найчастіше — ні: звичайна змінна, поле, `vector`. Купа потрібна, коли:

- розмір чи тип стане відомий під час роботи (фігура: коло чи квадрат);
- об'єкт має пережити функцію й не переїжджати;
- структура рекурсивна: дерево, список.

## 2. `unique_ptr`

```cpp
#include <memory>
#include <print>
#include <utility>
#include <vector>

struct Node {
    int value;
    std::unique_ptr<Node> next;
    ~Node() { std::print("~{} ", value); }
};

std::unique_ptr<Node> make(int value) { return std::make_unique<Node>(value, nullptr); }

int main() {
    auto head = make(1);
    head->next = make(2);
    std::println("{} {}", head->next->value, sizeof head == sizeof(Node*));
    auto rest = std::move(head->next);
    head.reset();
    std::print("| ");
    std::vector<std::unique_ptr<Node>> all;
    all.push_back(std::move(rest));
    all.push_back(make(3));
}
```

```text
▶ 2 true
▶ ~1 | ~3 ~2
```

- Розмір і швидкість — як у звичайного вказівника.
- Не копіюється; `std::move` передає володіння.
- `get()` — подивитися, `reset()` — звільнити, `release()` — віддати **без** звільнення (рідко).
- `make_unique<T[]>(n)` є, але зазвичай потрібен `vector`.

## 3. `shared_ptr`

```cpp
#include <memory>
#include <print>
#include <string>

struct Config {
    std::string name = "main";
    ~Config() { std::println("freed"); }
};

int main() {
    std::shared_ptr<const Config> a = std::make_shared<Config>();
    {
        auto b = a;
        std::println("{} {}", a.use_count(), b->name);
    }
    std::println("{} {}", a.use_count(), sizeof a / sizeof(void*));
    a = nullptr;
    std::println("end");
}
```

```text
▶ 2 main
▶ 1 2
▶ freed
▶ end
```

Два вказівники: на об'єкт і на **блок лічильників**. Лічильник атомарний, тому копія недешева, особливо між потоками.

- `make_shared` — одне виділення замість двох.
- Лічильник безпечний між потоками, **об'єкт — ні**.
- Два `shared_ptr` з одного сирого вказівника — два лічильники й подвійне звільнення.

Беріть `shared_ptr`, лише коли справді невідомо, хто піде останнім. «Щоб не думати» — погана причина: думати доведеться пізніше, шукаючи, хто тримає.

## 4. Цикли і `weak_ptr`

```cpp
#include <memory>
#include <print>

struct Bad {
    std::shared_ptr<Bad> friend_;
    ~Bad() { std::println("bad freed"); }
};

struct Good {
    std::weak_ptr<Good> friend_;
    ~Good() { std::print("good freed "); }
};

int main() {
    {
        auto a = std::make_shared<Bad>(), b = std::make_shared<Bad>();
        a->friend_ = b;
        b->friend_ = a;
    }
    std::weak_ptr<Good> observer;
    {
        auto a = std::make_shared<Good>(), b = std::make_shared<Good>();
        a->friend_ = b;
        b->friend_ = a;
        observer = a;
        if (auto alive = observer.lock()) std::println("alive, owners {}", alive.use_count());
    }
    std::println("{}", observer.expired());
}
```

```text
▶ alive, owners 2
▶ good freed good freed true
```

`Bad` не звільнився ніколи. `weak_ptr` не рахується; щоб скористатися, `lock()` дає `shared_ptr` або порожній. Не пишіть `if (!w.expired()) w.lock()->…`: між ними об'єкт може зникнути.

У дереві: батько володіє дітьми (`unique_ptr`), дитина знає батька (`Node*`).

## 5. Параметри

| Параметр | Що каже |
|---|---|
| `const T&`, `T*` | **мені байдуже, як ви ним володієте** — типовий вибір |
| `unique_ptr<T>` | забираю |
| `shared_ptr<T>` | хочу бути співвласником |
| `const unique_ptr<T>&` | майже ніколи |

Фабрика повертає `unique_ptr`: він сам перетвориться на `shared_ptr`, навпаки — ні.

## 6. Поліморфізм

```cpp
#include <memory>
#include <numbers>
#include <print>
#include <vector>

struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;
};
struct Circle : Shape {
    double r;
    explicit Circle(double radius) : r(radius) {}
    double area() const override { return std::numbers::pi * r * r; }
};
struct Square : Shape {
    double a;
    explicit Square(double side) : a(side) {}
    double area() const override { return a * a; }
};

int main() {
    std::vector<std::unique_ptr<Shape>> shapes;
    shapes.push_back(std::make_unique<Circle>(1));
    shapes.push_back(std::make_unique<Square>(2));
    for (const auto& s : shapes) std::print("{:.2f} ", s->area());
    std::println("");
}
```

```text
▶ 3.14 4.00
```

`virtual ~Shape()` **обов'язковий**: `unique_ptr<Shape>` звільняє через базовий тип. `shared_ptr` запам'ятовує справжній тип сам, але покладатися на це не варто.

## 7. `enable_shared_from_this`

Метод, якому потрібен `shared_ptr` на самого себе (наприклад, для асинхронної дії), не може написати `shared_ptr<T>(this)`: вийде другий лічильник. Клас успадковує `std::enable_shared_from_this<T>` і викликає `shared_from_this()` або `weak_from_this()`. Об'єкт мусить уже належати якомусь `shared_ptr`.

## Ключовий приклад: дерево

**Спосіб 1 — `new`/`delete`.** Кожна гілка — вручну, копія дерева ламає все.

**Спосіб 2 — `unique_ptr` на дітей.** Знищення саме; дуже глибоке дерево знищується рекурсивно й може переповнити стек.

**Спосіб 3 — вузли у `vector`, діти — індексами.** Одна ділянка пам'яті, легко копіювати й зберігати у файл, глибина не страшна.

```cpp
#include <memory>
#include <print>
#include <vector>

struct Node {
    int key;
    std::unique_ptr<Node> left, right;
};

void insert(std::unique_ptr<Node>& root, int key) {
    if (!root) root = std::make_unique<Node>(key);
    else insert(key < root->key ? root->left : root->right, key);
}

void print(const Node* n) {
    if (!n) return;
    print(n->left.get());
    std::print("{} ", n->key);
    print(n->right.get());
}

class Tree {
public:
    void insert(int key) {
        int* link = &root_;
        while (*link >= 0) link = key < nodes_[at(*link)].key ? &nodes_[at(*link)].left : &nodes_[at(*link)].right;
        *link = static_cast<int>(nodes_.size());
        nodes_.push_back({key, -1, -1});
    }
    void print() const { print(root_); }

private:
    struct Item {
        int key, left, right;
    };
    static std::size_t at(int i) { return static_cast<std::size_t>(i); }
    void print(int i) const {
        if (i < 0) return;
        print(nodes_[at(i)].left);
        std::print("{} ", nodes_[at(i)].key);
        print(nodes_[at(i)].right);
    }
    std::vector<Item> nodes_;
    int root_ = -1;
};

int main() {
    std::unique_ptr<Node> root;
    Tree tree;
    for (int k : {5, 2, 8, 1}) {
        insert(root, k);
        tree.insert(k);
    }
    print(root.get());
    std::print("| ");
    Tree copy = tree;
    copy.print();
    std::println("");
}
```

```text
▶ 1 2 5 8 | 1 2 5 8
```

**Урок:** індекс у векторі — теж «вказівник», тільки безпечніший: переживає і копіювання, і переїзд.

## Кілька способів зрозуміти

- **Ключ від квартири.** `unique_ptr` — один ключ. `shared_ptr` — гуртожиток: останній гасить світло. `weak_ptr` — візитівка: чи живе ще тут — подзвоніть.
- **Договір у типі.** Сигнатура розповідає, хто прибирає.
- **Лічильник гостей.** Цикл — двоє, що чекають, доки інший вийде першим.

## Передбачте

1. `unique_ptr<int> a = make_unique<int>(1); auto b = a;`

*Міркування:* не збереться: конструктор копіювання видалено.

2. Після `auto q = std::move(p);` — `*p`?

*Міркування:* звертання через `nullptr`: невизначена поведінка.

3. `delete p.get();`?

*Міркування:* подвійне звільнення: `p` зробить це знову.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `shared_ptr` усюди | повільно, цикли, неясне володіння | `unique_ptr`, значення |
| `shared_ptr<T>(raw)` двічі | подвійне звільнення | `make_shared` раз |
| Цикл із `shared_ptr` | витік | `weak_ptr` в один бік |
| `release()` замість `get()` | витік | `get()` |
| База без віртуального деструктора | невизначена поведінка | `virtual ~T() = default` |

## Шпаргалка

- Значення → `unique_ptr` → `shared_ptr`: зупиніться на першому, що годиться.
- `make_unique`, `make_shared`; `new` не пишуть.
- Дивлюся — `T&`, `T*`.
- Назад у дереві — `T*`, у графі — `weak_ptr`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Оберіть тип: а) вікно володіє кнопками; б) кнопка знає своє вікно; в) картинка в кеші, поки хтось нею користується; г) функція друкує об'єкт.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <memory>
#include <print>

int main() {
    auto a = std::make_shared<int>(1);
    std::weak_ptr<int> w = a;
    auto b = a;
    std::print("{} ", w.use_count());
    a.reset();
    std::print("{} ", w.use_count());
    b = std::make_shared<int>(2);
    std::println("{}", w.lock() == nullptr);
}
```

### Рівень 3. Написати

**3.** Власний `Unique<T>` із `make`, переміщенням, `reset`.

**4.** Кеш, що не продовжує життя об'єктів.

### Рівень 4. Глибше

**5.** Чим `make_shared` може бути гірший за `shared_ptr<T>(new T)`?

### Відповіді

1. `vector<unique_ptr<Button>>`; `Window*`; у кеші `weak_ptr`, у користувачів `shared_ptr`; `const T&`.

2. `2 1 true`. `weak_ptr` не рахується; присвоєння `b` відпустило останнього власника.

3. Один з розв'язків:

   ```cpp
   #include <print>
   #include <utility>

   template <class T>
   class Unique {
   public:
       explicit Unique(T* p = nullptr) noexcept : p_(p) {}
       Unique(Unique&& o) noexcept : p_(std::exchange(o.p_, nullptr)) {}
       Unique& operator=(Unique&& o) noexcept {
           reset(std::exchange(o.p_, nullptr));
           return *this;
       }
       ~Unique() { delete p_; }

       void reset(T* p = nullptr) noexcept { delete std::exchange(p_, p); }
       T& operator*() const { return *p_; }
       T* operator->() const { return p_; }
       explicit operator bool() const { return p_ != nullptr; }

   private:
       T* p_;
   };

   template <class T, class... Args>
   Unique<T> make(Args&&... args) {
       return Unique<T>(new T(std::forward<Args>(args)...));
   }

   struct Noisy {
       int id;
       ~Noisy() { std::print("~{} ", id); }
   };

   int main() {
       auto a = make<Noisy>(1);
       auto b = make<Noisy>(2);
       a = std::move(b);
       std::print("{} {} ", a->id, static_cast<bool>(b));
   }
   ```

   ```text
   ▶ ~1 2 false ~2
   ```
   Самопереміщення теж безпечне: `exchange` спершу забирає вказівник.

4. Один з розв'язків:

   ```cpp
   #include <functional>
   #include <map>
   #include <memory>
   #include <print>
   #include <string>

   class Cache {
   public:
       std::shared_ptr<const std::string> get(int id, const std::function<std::string(int)>& load) {
           auto& slot = items_[id];
           if (auto alive = slot.lock()) return alive;
           auto fresh = std::make_shared<const std::string>(load(id));
           slot = fresh;
           return fresh;
       }

   private:
       std::map<int, std::weak_ptr<const std::string>> items_;
   };

   int main() {
       int loads = 0;
       auto load = [&](int id) {
           ++loads;
           return "image " + std::to_string(id);
       };
       Cache cache;
       {
           auto a = cache.get(1, load);
           auto b = cache.get(1, load);
           std::print("{} {} ", a == b, loads);
       }
       cache.get(1, load);
       std::println("{}", loads);
   }
   ```

   ```text
   ▶ true 1 2
   ```

5. Об'єкт і лічильники лежать в одному блоці. Деструктор викликається вчасно, але **пам'ять** звільниться, лише коли зникне останній `weak_ptr`. Для великого об'єкта з довгоживучими `weak_ptr` це помітно.
