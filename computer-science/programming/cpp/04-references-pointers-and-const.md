# C++: посилання, вказівники, `const`

Функція бере `T`, `T&`, `const T&`, `T*` чи `T&&` — і кожен запис щось обіцяє. Навчіться читати ці обіцянки, і чужий інтерфейс стане зрозумілим без документації.

Пов'язані нотатки: [03-types-and-initialization.md](03-types-and-initialization.md), [13-move-semantics.md](13-move-semantics.md), [14-smart-pointers.md](14-smart-pointers.md), [вказівники в C](../c/07-pointers.md), [[C++ — зміст]].

---

## 1. Посилання — друге ім'я

```cpp
#include <print>

int main() {
    int a = 1, b = 2;
    int& r = a;
    r = b;
    r += 10;
    std::println("{} {} {}", a, b, &r == &a);
}
```

```text
▶ 12 2 true
```

`r = b` **не** перечепило посилання, а записало 2 в `a`. Посилання: завжди чіпляється до чогось під час створення, ніколи не порожнє, назавжди до того самого.

| | Посилання | Вказівник |
|---|---|---|
| може бути «нічим» | ні | `nullptr` |
| перечепити | ні | так |
| арифметика | ні | так |
| звертання | як до змінної | `*p`, `p->x` |

`nullptr`, а не `NULL` чи `0`: він має власний тип і не сплутається з числом.

## 2. Як передавати

| Параметр | Обіцянка |
|---|---|
| `T` (число, маленьке) | візьму копію |
| `const T&` | лише подивлюся |
| `T&` | **зміню** ваш об'єкт |
| `const T*` / `T*` | те саме, але може не бути |
| `T` + `std::move` усередині | заберу собі |
| `std::string_view`, `std::span<const T>` | подивлюся на рядок, послідовність |

```cpp
#include <print>
#include <string>
#include <vector>

struct Big {
    std::vector<int> data{1, 2, 3};
    Big() = default;
    Big(const Big& other) : data(other.data) { std::println("copied"); }
};

std::size_t by_value(Big b) { return b.data.size(); }
std::size_t by_ref(const Big& b) { return b.data.size(); }
void clear(Big& b) { b.data.clear(); }

int main() {
    Big big;
    std::println("{}", by_value(big));
    std::println("{}", by_ref(big));
    clear(big);
    std::println("{}", big.data.size());
}
```

```text
▶ copied
▶ 3
▶ 3
▶ 0
```

Межа «маленького» — близько двох слів машини (16 байтів). `int`, `double`, вказівник, `string_view` — завжди копією.

Повертати — **значенням**: копії не буде (див. [13-move-semantics.md](13-move-semantics.md)). Вихідних параметрів `T&` уникайте: поверніть структуру.

## 3. Висяче посилання

```cpp
#include <string>

const std::string& name() {
    std::string local = "Ann";
    return local;
}

int main() {}
```

```text
⚠ рядок 5: reference to stack memory associated with local variable 'local' returned [-Wreturn-stack-address]
```

Простий випадок компілятор бачить. Складніший — ні:

```cpp
#include <print>
#include <string>
#include <string_view>
#include <vector>

int main() {
    std::vector<std::string> names{"a fairly long name number one", "b"};
    const std::string& first = names.front();
    names.push_back("c");
    std::println("{}", first);
}
```

```text
💥 рядок 10: AddressSanitizer: heap-use-after-free
```

Посилання **не продовжує життя** об'єкта. Перед тим як зберегти його, спитайте: хто власник і чи переживе він мене? Виняток один: `const T& r = f();` тримає тимчасовий об'єкт живим до кінця блоку, але лише безпосередньо.

## 4. `const` читають справа

```cpp
const int* a;
int* const b = nullptr;
const int* const c = nullptr;
```

- `a` — вказівник на незмінне: `*a = 1` не можна, `a = …` можна;
- `b` — незмінний вказівник на змінне;
- `c` — і те, і те.

Для класів `const` ширший:

```cpp
#include <string>

class User {
public:
    const std::string& name() const { return name_; }
    void rename(std::string n) { name_ = std::move(n); }

private:
    std::string name_ = "Ann";
};

void greet(const User& user) {
    user.name();
    user.rename("Bob");
}

int main() {}
```

```text
✗ рядок 14: 'this' argument to member function 'rename' has type 'const User', but function is not marked const
```

Метод без `const` у кінці не викликати через `const User&`. Тому `const` ставлять **на всі методи, що не змінюють** об'єкта, відразу.

`mutable` дозволяє змінювати поле в `const`-методі: кеш, м'ютекс.

## 5. Вказівник не каже, хто власник

`T*` у сучасному коді — «дивлюся, може не бути, **не володію**». Володіння — `unique_ptr`, `shared_ptr`. Тому:

- бачите `T*` у параметрі — не робіть `delete`;
- не повертайте `T*`, який треба звільнити, — поверніть `unique_ptr`.

Масив із вказівника — `std::span`: вказівник разом із довжиною.

```cpp
#include <array>
#include <print>
#include <span>
#include <vector>

double mean(std::span<const double> xs) {
    double sum = 0;
    for (double x : xs) sum += x;
    return xs.empty() ? 0 : sum / static_cast<double>(xs.size());
}

int main() {
    double raw[] = {1, 2};
    std::vector<double> v{1, 2, 3};
    std::println("{} {} {}", mean(raw), mean(v), mean(std::span(v).subspan(1)));
}
```

```text
▶ 1.5 2 2.5
```

## 6. `std::reference_wrapper`

Посилання не можна покласти в контейнер. Можна обгортку `std::ref(x)`, яка поводиться як посилання, але її можна копіювати:

```cpp
#include <functional>
#include <print>
#include <vector>

int main() {
    int a = 1, b = 2;
    std::vector<std::reference_wrapper<int>> refs{a, b};
    for (int& x : refs) x *= 10;
    std::println("{} {}", a, b);
}
```

```text
▶ 10 20
```

## Ключовий приклад: знайти користувача

Функція шукає за іменем; його може не бути.

**Спосіб 1 — `const User&`.** Немає чого повернути, коли не знайдено: виняток або «порожній» користувач.

**Спосіб 2 — `const User*`.** `nullptr` — немає. Дешево, без копії; вказівник діє, доки живий і незмінний контейнер.

**Спосіб 3 — `std::optional<User>`.** Копія, що живе сама. Безпечно, але платимо копією.

```cpp
#include <algorithm>
#include <optional>
#include <print>
#include <string>
#include <string_view>
#include <vector>

struct User {
    std::string name;
    int age;
};

const User* find(const std::vector<User>& users, std::string_view name) {
    auto it = std::ranges::find(users, name, &User::name);
    return it == users.end() ? nullptr : &*it;
}

std::optional<User> find_copy(const std::vector<User>& users, std::string_view name) {
    if (const User* u = find(users, name)) return *u;
    return std::nullopt;
}

int main() {
    std::vector<User> users{{"Ann", 30}, {"Bob", 20}};
    if (const User* u = find(users, "Bob")) std::println("{}", u->age);
    auto ann = find_copy(users, "Ann");
    users.clear();
    std::println("{} {}", ann->age, find(users, "Ann") == nullptr);
}
```

```text
▶ 20
▶ 30 true
```

**Урок:** тип результату відповідає на два питання: «чи може не бути?» і «хто володіє?».

## Кілька способів зрозуміти

- **Прізвисько.** Посилання — прізвисько людини. Його не можна передати іншому.
- **Адреса на папірці.** Вказівник — папірець: можна стерти, переписати, а будинок тим часом знесуть.
- **Музей і майстерня.** `const T&` — «руками не чіпати», `T&` — «віддаю в ремонт».

## Передбачте

1. `int& r = 5;` і `const int& r = 5;`?

*Міркування:* перше — помилка: тимчасове не змінюють. Друге дозволено й продовжує йому життя.

2. `sizeof(int&)`?

*Міркування:* 4, як в `int`: питаємо про те, на що воно посилається.

3. `for (auto x : names) x += "!";` змінить `names`?

*Міркування:* ні, лише копії. Потрібно `auto&`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Повернути посилання на локальну | висяче | повернути значення |
| Посилання на елемент + `push_back` | висяче | індекс або `reserve` |
| `std::string` параметром, щоб подивитися | зайва копія | `string_view` |
| `const int` параметром у заголовку | нічого не означає для викликача | `int` |
| Метод без `const` | не викликати на `const&` | `const` відразу |

## Шпаргалка

- Дивлюся — `const T&`; змінюю — `T&`; може не бути — `T*`; беру собі — `T`.
- Повертаю — значенням.
- `const` читати справа наліво.
- `T*` не володіє.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Оберіть параметр: а) порахувати голосні в рядку; б) відсортувати вектор на місці; в) додати рядок до журналу, що його зберігає; г) піднести число до квадрата.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>

void f(int* p) { p = nullptr; }
void g(int* p) { *p = 5; }
void h(int*& p) { p = nullptr; }

int main() {
    int x = 1;
    int* p = &x;
    f(p);
    std::print("{} ", p == nullptr);
    g(p);
    std::print("{} ", x);
    h(p);
    std::println("{}", p == nullptr);
}
```

**3.** Де помилка?

```cpp
#include <algorithm>
#include <print>

int main() {
    const int& m = std::max(3, 7);
    std::println("compiled");
    (void)m;
}
```

### Рівень 3. Написати

**4.** `swap` без `std::swap`, і функцію `minmax`, що повертає обидва значення.

**5.** Метод, який для `const`-об'єкта дає `const T&`, а для звичайного — `T&`, без повторення коду.

### Рівень 4. Глибше

**6.** Навіщо `const T&` швидшому коду, якщо посилання — це непряме звертання?

### Відповіді

1. `std::string_view`; `std::vector<T>&`; `std::string` і `std::move`; `double`.

2. Результат:

   ```text
   ⚠ рядок 3: parameter 'p' set but not used [-Wunused-but-set-parameter]
   ▶ false 5 true
   ```

   Вказівник теж передається копією; `int*&` — посилання на вказівник.

3. Результат:

   ```text
   ⚠ рядок 5: temporary bound to local reference 'm' will be destroyed at the end of the full-expression [-Wdangling]
   ▶ compiled
   ```

   `std::max` повертає посилання на один зі своїх аргументів, а це тимчасові, що зникли в кінці рядка. `m` висяче. Пишіть `int m`.

4. Один з розв'язків:

   ```cpp
   #include <print>
   #include <span>
   #include <utility>
   #include <vector>

   template <class T>
   void exchange_values(T& a, T& b) {
       T old = std::move(a);
       a = std::move(b);
       b = std::move(old);
   }

   struct MinMax {
       int min;
       int max;
   };

   MinMax min_max(std::span<const int> xs) {
       MinMax r{xs.front(), xs.front()};
       for (int x : xs) {
           if (x < r.min) r.min = x;
           if (x > r.max) r.max = x;
       }
       return r;
   }

   int main() {
       int a = 1, b = 2;
       exchange_values(a, b);
       std::vector<int> v{3, 9, -2};
       auto [low, high] = min_max(v);
       std::println("{} {} {} {}", a, b, low, high);
   }
   ```

   ```text
   ▶ 2 1 -2 9
   ```

5. Один з розв'язків:

   ```cpp
   #include <print>
   #include <type_traits>
   #include <vector>

   class Grid {
   public:
       Grid(int w, int h) : w_(w), cells_(static_cast<std::size_t>(w * h)) {}

       auto& at(this auto& self, int x, int y) { return self.cells_[static_cast<std::size_t>(y * self.w_ + x)]; }

   private:
       int w_;
       std::vector<int> cells_;
   };

   int main() {
       Grid g(3, 2);
       g.at(1, 1) = 7;
       const Grid& view = g;
       std::println("{} {}", view.at(1, 1), std::is_same_v<decltype(view.at(0, 0)), const int&>);
   }
   ```

   ```text
   ▶ 7 true
   ```
   Явний `this` (C++23) виводить тип об'єкта разом із `const`. Раніше писали дві однакові функції.

6. Для великого об'єкта копія дорожча. Для маленького — навпаки: копія лежить у регістрі, і компілятор знає, що ніхто інший її не змінить. Через посилання він мусить перечитувати пам'ять після кожного запису деінде.
