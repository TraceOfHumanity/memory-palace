# C++: що це за мова

C++ обіцяє дивне: писати на рівні думки й не платити за це швидкістю. Рядок, що сам звільняє пам'ять, сортування будь-чого, перевірка типів — і той самий машинний код, що й написаний руками. Ціна — складність, і ця серія розкладає її на частини.

Пов'язані нотатки: [02-main-and-program-lifetime.md](02-main-and-program-lifetime.md), [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md), [24-cmake-and-dependencies.md](24-cmake-and-dependencies.md), [[C — зміст]], [[C++ — зміст]].

---

## 1. Перша програма

```cpp
#include <algorithm>
#include <print>
#include <string>
#include <vector>

int main() {
    std::vector<std::string> names{"Olha", "Bob", "Ann"};
    std::ranges::sort(names);
    names.push_back("Zoe");
    for (const std::string& name : names) {
        std::print("{} ", name);
    }
    std::println("| {}", names.size());
}
```

```text
▶ Ann Bob Olha Zoe | 4
```

- `std::` — простір імен стандартної бібліотеки.
- `vector` сам виділяє пам'ять, росте і **сам звільняє** її в кінці `main`. Жодного `malloc` чи `free`.
- `const std::string&` — дивимося на рядок, не копіюючи.

```bash
clang++ -std=c++23 -Wall -Wextra -g main.cpp -o main
./main
```

## 2. Чотири ідеї

**Нульова ціна.** Чим не користуєтеся — за те не платите; чим користуєтеся — руками швидше не напишете.

**RAII.** Ресурс належить об'єкту: конструктор узяв, деструктор віддав. Діє для пам'яті, файлів, замків, і навіть коли стався виняток.

**Значення.** `b = a` копіює, як число. Об'єкт живе там, де оголошений, а не десь у купі.

**Узагальнення без втрат.** Шаблон — це рецепт; для кожного типу компілятор робить окремий код.

```cpp
#include <memory>
#include <print>
#include <vector>

struct Door {
    Door() { std::println("open"); }
    ~Door() { std::println("close"); }
};

int main() {
    std::vector<int> a{1, 2};
    std::vector<int> b = a;
    b[0] = 100;
    std::println("{} {}", a, b);

    auto door = std::make_unique<Door>();
    std::println("inside");
}
```

```text
▶ [1, 2] [100, 2]
▶ open
▶ inside
▶ close
```

## 3. Звідки взялася

Б'ярне Страуструп почав 1979 року в Bell Labs: хотів класи Simula зі швидкістю C. Спершу це звалося «C with Classes», ім'я C++ — з 1983, перший випуск — 1985.

| Стандарт | Що змінив |
|---|---|
| C++98 | шаблони, STL, винятки |
| **C++11** | переміщення, `auto`, лямбди, розумні вказівники, потоки: «сучасний C++» |
| C++14, 17 | дрібніші зручності; `optional`, `variant`, `string_view`, `if constexpr`, `filesystem` |
| **C++20** | концепти, діапазони, співпрограми, модулі, `<=>`, `format` |
| C++23 | `expected`, `print`, `flat_map`, `generator` |
| C++26 | рефлексія, контракти, менше невизначеної поведінки |

Стандарт і компілятор — різне: свіжі можливості з'являються поступово, кожна у свій час. Перевіряють макросами:

```cpp
#include <print>
#include <version>

int main() {
    std::println("standard: {}", __cplusplus);
#ifdef __cpp_lib_expected
    std::println("std::expected: yes");
#endif
#ifdef __cpp_lib_generator
    std::println("std::generator: yes");
#else
    std::println("std::generator: not in this library");
#endif
}
```

```text
▶ standard: 202302
▶ std::expected: yes
▶ std::generator: not in this library
```

## 4. C++ і C

C++ — не «C з класами». Майже весь код C збереться, але ідіоми інші:

| C | C++ |
|---|---|
| `malloc` / `free` | `vector`, `string`, `make_unique` |
| `char *` | `std::string`, `std::string_view` |
| масив і довжина окремо | `std::span` |
| `goto cleanup` | деструктор |
| `void *` | шаблон |
| `#define MAX 10` | `constexpr int max = 10;` |
| код помилки | `expected`, `optional`, виняток |
| `(int)x` | `static_cast<int>(x)` |

Відмінності, на яких спотикаються: `void *` не перетворюється сам; `'a'` має тип `char`, а не `int`; рядковий літерал — `const`; `struct Point p;` пишуть просто `Point p;`.

## 5. Як збирається

```text
a.cpp ─► препроцесор ─► компілятор ─► a.o ─┐
b.cpp ─► препроцесор ─► компілятор ─► b.o ─┴─► лінкер ─► програма
```

Кожен `.cpp` збирають окремо, нічого не знаючи про сусідів; спільне — у заголовках. Звідси й повільне збирання: `<vector>` розбирають наново в кожному файлі. Подробиці — [23-headers-modules-and-linkage.md](23-headers-modules-and-linkage.md).

Прапорці, які вмикають завжди:

| Прапорець | Навіщо |
|---|---|
| `-std=c++23` | стандарт |
| `-Wall -Wextra` | попередження: читати всі |
| `-g` | налагоджувач бачить рядки |
| `-fsanitize=address,undefined` | помилки пам'яті й невизначена поведінка під час роботи |
| `-O2` | швидкість, для випуску |

```cpp
#include <print>
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3};
    int* first = &v[0];
    v.push_back(4);
    std::println("{}", *first);
}
```

```text
💥 рядок 8: AddressSanitizer: heap-use-after-free
```

Код збирається без жодного попередження, а санітайзер каже правду: вектор переїхав, вказівник лишився на старому місці.

## 6. Коли C++ і коли ні

**Так**: ігри, браузери, бази даних, торгові системи, обробка звуку й відео, вбудовані пристрої, бібліотеки для Python.

**Ні**: вебсервіс на тиждень, скрипт, аналіз даних. Новий проєкт, де головне — безпека пам'яті, порівнює C++ ще й з Rust.

Читати далі: cppreference.com, C++ Core Guidelines, B. Stroustrup «A Tour of C++», S. Meyers «Effective Modern C++». Дивитися, що зробив компілятор: Compiler Explorer (godbolt.org).

## Ключовий приклад: сума квадратів

**Спосіб 1 — як у C:** вказівник і довжина.

**Спосіб 2 — цикл по діапазону.** Немає індексу — немає помилки в індексі.

**Спосіб 3 — алгоритм:** назвати, **що** робимо.

```cpp
#include <cstddef>
#include <functional>
#include <numeric>
#include <print>
#include <span>
#include <vector>

int one(const int* data, std::size_t n) {
    int sum = 0;
    for (std::size_t i = 0; i < n; ++i) sum += data[i] * data[i];
    return sum;
}

int two(std::span<const int> data) {
    int sum = 0;
    for (int x : data) sum += x * x;
    return sum;
}

int three(std::span<const int> data) {
    return std::transform_reduce(data.begin(), data.end(), data.begin(), 0);
}

int main() {
    std::vector<int> v{1, 2, 3, 4};
    std::println("{} {} {}", one(v.data(), v.size()), two(v), three(v));
}
```

```text
▶ 30 30 30
```

З `-O2` усі три дають той самий машинний цикл.

**Урок:** абстракція в C++ не має коштувати швидкості. Тому вибирайте ту, у якій важче помилитися.

## Кілька способів зрозуміти

- **Майстерня.** Є й викрутка, і верстат із захистом. Захист не обов'язковий, але саме ним і варто працювати.
- **Договір із компілятором.** Ви розповідаєте типами більше — він більше перевіряє й краще прискорює.
- **Шари.** Кожне десятиліття додало новий, старих не прибрали. Вчіть верхній, а нижні — щоб читати чужий код.

## Передбачте

1. `std::string a = "x", b = a; b += "y";` — що в `a`?

*Міркування:* `"x"`: копія незалежна. У Java чи Python змінні ділили б об'єкт.

2. Скільки пам'яті займає клас без віртуальних функцій із двома `int`?

*Міркування:* 8 байтів, як структура C. Методи в об'єкті не лежать.

3. Програма зібралася без попереджень. Чи правильна вона?

*Міркування:* ні, як показує приклад із вектором. Потрібні тести із санітайзерами.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Вчити за книжкою 2003 року | `new`, `delete`, макроси всюди | C++17 і новіше |
| Збирати без `-Wall` | мовчазні помилки | попередження завжди |
| Писати клас на все, як у Java | зайві вказівники й успадкування | функції та значення |
| `using namespace std;` у заголовку | зіткнення імен у чужих файлах | `std::` |
| Міряти швидкість без `-O2` | числа ні про що | збірка для випуску |

## Шпаргалка

- `clang++ -std=c++23 -Wall -Wextra -g -fsanitize=address,undefined main.cpp`.
- `vector`, `string`, `unique_ptr` замість `malloc`.
- Копія — за замовчуванням; `const T&` — подивитися.
- `__has_include`, `__cpp_lib_…` — чи є можливість.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```cpp
#include <print>
#include <vector>

void grow(std::vector<int> v) { v.push_back(9); }
void grow_ref(std::vector<int>& v) { v.push_back(9); }

int main() {
    std::vector<int> v{1};
    grow(v);
    std::print("{} ", v.size());
    grow_ref(v);
    std::println("{}", v.size());
}
```

**2.** Чому програму не зібрано?

```cpp
int main() {
    int* p = malloc(4);
    char* s = "text";
}
```

### Рівень 2. Прокрутіть у голові

**3.** У якому порядку надрукується?

```cpp
#include <print>

struct T {
    int id;
    ~T() { std::print("~{} ", id); }
};

int main() {
    T a{1};
    {
        T b{2};
        std::print("inner ");
    }
    T c{3};
    std::print("end ");
}
```

### Рівень 3. Написати

**4.** Прочитайте числа зі стандартного вводу й надрукуйте медіану.

**5.** Порахуйте, скільки разів трапилося кожне слово.

### Рівень 4. Глибше

**6.** Чому стандарт не забороняє звертання через застарілий вказівник, а називає його «невизначеною поведінкою»?

### Відповіді

1. `1 2`. Без `&` функція працює з копією.

2. Результат:

   ```text
   ✗ рядок 2: use of undeclared identifier 'malloc'
   ⚠ рядок 3: ISO C++11 does not allow conversion from string literal to 'char *' [-Wwritable-strings]
   ```

   Потрібен `<cstdlib>`, а в самій C++ `void *` ще й не став би `int *` без перетворення. Рядковий літерал — `const char *`.

3. `inner ~2 end ~3 ~1`. Деструктор — на закритій дужці свого блоку, а в одному блоці — у зворотному порядку.

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <iostream>
   #include <print>
   #include <vector>

   int main() {
       std::vector<double> v;
       for (double x; std::cin >> x;) v.push_back(x);
       if (v.empty()) return 1;
       std::ranges::sort(v);
       std::size_t m = v.size() / 2;
       std::println("{}", v.size() % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
   }
   ```

   ```text
   ▶ 4
   ```

5. Один з розв'язків:

   ```cpp
   #include <iostream>
   #include <map>
   #include <print>
   #include <string>

   int main() {
       std::map<std::string, int> count;
       for (std::string word; std::cin >> word;) ++count[word];
       for (const auto& [word, n] : count) std::print("{}:{} ", word, n);
       std::println("");
   }
   ```

   ```text
   ▶ be:2 not:1 or:1 to:2
   ```
   `count[word]` створює нуль, якщо слова ще не було.

6. Перевірка коштувала б часу в **кожному** звертанні, і це порушило б обіцянку нульової ціни. Відповідальність перекладено на програміста, а на допомогу дано інструменти: санітайзери, `at()`, захищений режим бібліотеки.
