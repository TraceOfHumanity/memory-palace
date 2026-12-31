# C++: діапазони й подання

`числа | лише_парні | квадрати | перші_п'ять` — читається, як речення, і не створює жодного проміжного списку. Подання — лінивий рецепт обходу. Потужно, доки пам'ятаєте: рецепт дивиться на чужі дані.

Пов'язані нотатки: [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md), [21-concepts.md](21-concepts.md), [31-cpp-coroutines.md](31-cpp-coroutines.md), [[C++ — зміст]].

---

## 1. Труба

```cpp
#include <print>
#include <ranges>
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3, 4, 5, 6, 7, 8};
    auto view = v | std::views::filter([](int x) { return x % 2 == 0; })
                  | std::views::transform([](int x) { return x * x; })
                  | std::views::take(3);
    std::println("{}", view);
    v[1] = 10;
    std::println("{}", view);
    auto copy = view | std::ranges::to<std::vector>();
    v[1] = 0;
    std::println("{}", copy);
}
```

```text
▶ [4, 16, 36]
▶ [100, 16, 36]
▶ [100, 16, 36]
```

- Подання нічого не зберігає: змінили `v` — змінився й результат.
- `ranges::to<vector>()` — зробити справжній контейнер.

## 2. Ліниво

```cpp
#include <print>
#include <ranges>

int main() {
    auto slow = [](int x) {
        std::print("({}) ", x);
        return x * x;
    };
    auto view = std::views::iota(1) | std::views::transform(slow) | std::views::filter([](int x) { return x > 20; });
    std::print("nothing yet | ");
    for (int x : view | std::views::take(1)) std::print("{} ", x);
    std::println("");
}
```

```text
▶ nothing yet | (1) (2) (3) (4) (5) (5) 25 (6)
```

`iota(1)` — нескінченний ряд. Обчислено рівно стільки, скільки попросили. (Квадрат 25 порахували **двічі**: раз для перевірки, раз для видачі, а після неї труба ще й ступила до шістки. Дорогу функцію ставте після `filter` або збережіть результат.)

## 3. Набір

| Подання | Дає |
|---|---|
| `iota(a, b)` | a … b−1 |
| `take`, `drop`, `take_while`, `drop_while` | частину |
| `reverse` | навпаки |
| `enumerate` | (номер, елемент) |
| `zip(a, b)` | пари |
| `chunk(n)`, `slide(n)`, `stride(n)` | шматки, вікна, кожен n-й |
| `split(c)`, `join`, `join_with` | поділити, склеїти |
| `keys`, `values`, `elements<I>` | частини пар |
| `adjacent<2>`, `pairwise` | сусіди |
| `cartesian_product(a, b)` | усі пари |

```cpp
#include <map>
#include <print>
#include <ranges>
#include <string>
#include <vector>

int main() {
    namespace rv = std::views;
    std::vector<std::string> names{"a", "b", "c"};
    std::vector<int> n{10, 20, 30, 40, 50};
    for (auto [i, name] : rv::enumerate(names)) std::print("{}{} ", i, name);
    for (auto [name, x] : rv::zip(names, n)) std::print("{}{} ", name, x);
    std::println("");
    std::println("{} {}", n | rv::chunk(2), n | rv::slide(3) | rv::take(2));
    std::println("{} {}", n | rv::stride(2), n | rv::pairwise_transform([](int a, int b) { return b - a; }));
    std::map<std::string, int> m{{"x", 1}, {"y", 2}};
    std::println("{} {}", m | rv::keys, m | rv::values);
}
```

```text
▶ 0a 1b 2c a10 b20 c30
▶ [[10, 20], [30, 40], [50]] [[10, 20, 30], [20, 30, 40]]
▶ [10, 30, 50] [10, 10, 10, 10]
▶ ["x", "y"] [1, 2]
```

Частину цього (`enumerate`, `chunk`, `slide`, `stride`) libc++ ще не має: приклад зібрано g++-15. Є `rv::zip(rv::iota(0), v)` замість `enumerate`.

## 4. Пастки

```cpp
#include <algorithm>
#include <vector>

std::vector<int> load() { return {1, 2, 3}; }

int main() {
    auto last = std::ranges::max_element(load());
    return *last;
}
```

```text
✗ рядок 8: indirection requires pointer operand ('borrowed_iterator_t<std::vector<int, std::allocator<int>>>' (aka 'std::ranges::dangling') invalid)
```

Алгоритм бачить тимчасовий контейнер і повертає `std::ranges::dangling` замість ітератора: висяче посилання стало помилкою збирання. Але подання, що зберегли в полі, а дані зникли, — уже ваш клопіт:

```cpp
#include <print>
#include <ranges>
#include <vector>

auto evens() {
    std::vector<int> v{1, 2, 3, 4};
    return std::views::all(v) | std::views::filter([](int x) { return x % 2 == 0; });
}

int main() {
    for (int x : evens()) std::print("{} ", x);
}
```

```text
💥 рядок 11: AddressSanitizer: stack-use-after-return
```

Ще дві:

- `filter` запам'ятовує перший знайдений, тому `const`-подання з ним не обійти, а змінювати елементи так, щоб вони перестали пасувати, — невизначена поведінка.
- `view.size()` немає, якщо кількості не знати наперед (`filter`); `std::ranges::distance(view)` пройде все.

## 5. Своє подання

Функція, що повертає склад готових, — уже подання:

```cpp
#include <print>
#include <ranges>
#include <string>
#include <string_view>
#include <vector>

auto range(int from, int to, int step = 1) {
    return std::views::iota(0, (to - from + step - 1) / step) | std::views::transform([=](int i) { return from + i * step; });
}

auto lines_with(std::string_view text, std::string_view word) {
    return text | std::views::split('\n') | std::views::transform([](auto r) { return std::string_view(r); }) |
           std::views::filter([word](std::string_view s) { return s.contains(word); });
}

int main() {
    std::println("{}", range(0, 10, 3));
    for (auto line : lines_with("tea hot\njam\ntea cold", "tea")) std::print("[{}] ", line);
    std::println("");
}
```

```text
▶ [0, 3, 6, 9]
▶ [tea hot] [tea cold]
```

## 6. Коли не треба

Труба на сім ланок із лямбдами читається гірше за цикл. Збирання повільніше, налагоджувати важче, і подекуди компілятор не дотягує до швидкості простого циклу. Правило: дві-чотири ланки, кожна з назвою.

## Ключовий приклад: сума квадратів непарних

**Спосіб 1 — цикл.** Усе видно, змішано три думки.

**Спосіб 2 — алгоритми по черзі.** Проміжні вектори.

**Спосіб 3 — труба + `fold_left`.** Без проміжних.

```cpp
#include <algorithm>
#include <functional>
#include <iterator>
#include <numeric>
#include <print>
#include <ranges>
#include <vector>

bool odd(int x) { return x % 2 != 0; }
int square(int x) { return x * x; }

int one(const std::vector<int>& v) {
    int sum = 0;
    for (int x : v) {
        if (odd(x)) sum += square(x);
    }
    return sum;
}

int two(const std::vector<int>& v) {
    std::vector<int> odds, squares;
    std::ranges::copy_if(v, std::back_inserter(odds), odd);
    std::ranges::transform(odds, std::back_inserter(squares), square);
    return std::accumulate(squares.begin(), squares.end(), 0);
}

int three(const std::vector<int>& v) {
    return std::ranges::fold_left(v | std::views::filter(odd) | std::views::transform(square), 0, std::plus{});
}

int main() {
    std::vector<int> v{1, 2, 3, 4, 5};
    std::println("{} {} {}", one(v), two(v), three(v));
}
```

```text
▶ 35 35 35
```

**Урок:** труба виграє, коли кроки мають назви. Якщо назв немає — цикл чесніший.

## Кілька способів зрозуміти

- **Конвеєр.** Деталь їде від верстата до верстата по одній; складу між ними немає.
- **Окуляри.** Подання — окуляри на дані: зняли дані — дивитися нема на що.
- **Запит.** Як SQL: `where`, `select`, `limit`; обчислюється, коли читають.

## Передбачте

1. `auto v2 = v | std::views::reverse;` — скільки скопійовано?

*Міркування:* нічого, крім вказівника.

2. `std::views::iota(1) | std::ranges::to<std::vector>()`?

*Міркування:* нескінченно, доки не скінчиться пам'ять.

3. `std::ranges::sort(v | std::views::take(3))`?

*Міркування:* працює: сортує перші три елементи самого `v`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Повернути подання на локальне | висяче | `ranges::to` |
| Дорогий `transform` перед `filter` | подвійна робота | поміняти місцями |
| Обійти одне подання двічі | обчислено двічі | зберегти в контейнер |
| `const auto view = … filter` | не обійти | `auto` |
| Труба на пів екрана | незрозуміло | назвати ланки |

## Шпаргалка

- `| filter | transform | take`, `ranges::to<std::vector>()`.
- `zip`, `enumerate`, `chunk`, `slide`, `split`.
- `fold_left(range, 0, std::plus{})`.
- Подання не володіє.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Перші п'ять степенів двійки, більших за 100.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <print>
#include <ranges>
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3, 4};
    for (int& x : v | std::views::drop(1) | std::views::take(2)) x *= 10;
    auto r = v | std::views::reverse | std::views::take(2);
    v.back() = 0;
    std::println("{} {}", v, r);
}
```

### Рівень 3. Написати

**3.** Піфагорові трійки з `c <= 20` трубою.

**4.** Середнє ковзного вікна з трьох; і найдовша серія однакових.

### Рівень 4. Глибше

**5.** Чому `std::views::filter` кешує початок?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <print>
   #include <ranges>

   int main() {
       auto powers = std::views::iota(0, 30) | std::views::transform([](int i) { return 1 << i; });
       std::println("{}", powers | std::views::drop_while([](int x) { return x <= 100; }) | std::views::take(5));
   }
   ```

   ```text
   ▶ [128, 256, 512, 1024, 2048]
   ```

2. `[1, 20, 30, 0] [0, 30]`. Через подання видно й змінюють самі елементи.

3. Один з розв'язків:

   ```cpp
   #include <print>
   #include <ranges>
   #include <tuple>

   int main() {
       namespace rv = std::views;
       auto triples = rv::iota(1, 21) | rv::transform([](int c) {
           return rv::iota(1, c) | rv::transform([c](int b) {
               return rv::iota(1, b) | rv::filter([=](int a) { return a * a + b * b == c * c; }) |
                      rv::transform([=](int a) { return std::tuple(a, b, c); });
           }) | rv::join;
       }) | rv::join;
       std::println("{}", triples);
   }
   ```

   ```text
   ▶ [(3, 4, 5), (6, 8, 10), (5, 12, 13), (9, 12, 15), (8, 15, 17), (12, 16, 20)]
   ```
   `join` розплющує вкладені діапазони — так пишуть вкладені цикли.

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <ranges>
   #include <vector>

   std::vector<double> moving(const std::vector<int>& v, std::size_t w) {
       if (v.size() < w) return {};
       return std::views::iota(std::size_t{0}, v.size() - w + 1) | std::views::transform([&v, w](std::size_t i) {
           return std::ranges::fold_left(v | std::views::drop(i) | std::views::take(w), 0.0, std::plus{}) / static_cast<double>(w);
       }) | std::ranges::to<std::vector>();
   }

   long longest_run(const std::vector<int>& v) {
       long best = 0;
       for (auto run : v | std::views::chunk_by(std::ranges::equal_to{})) best = std::max(best, static_cast<long>(std::ranges::distance(run)));
       return best;
   }

   int main() {
       std::println("{} {}", moving({3, 6, 9, 0}, 3), longest_run({1, 1, 2, 2, 2, 1}));
   }
   ```

   ```text
   ▶ [6, 5] 3
   ```

5. `begin()` за домовленістю має працювати за O(1) у середньому, бо його кличуть знову й знову (`empty`, `front`, наступна ланка). Пошук першого придатного — O(n), тож його запам'ятовують. Ціна: `begin()` змінює подання, звідси заборона `const` і дивні результати, якщо дані змінилися між обходами.
