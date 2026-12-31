# C++: ітератори й алгоритми

У бібліотеці понад сто алгоритмів і півтора десятка контейнерів, але не півтори тисячі функцій. Між ними — ітератор: алгоритм знає лише його, контейнер лише його й дає. Вивчивши десяток алгоритмів, ви перестанете писати більшість циклів.

Пов'язані нотатки: [07-vector-and-sequence-containers.md](07-vector-and-sequence-containers.md), [10-lambdas-and-function-objects.md](10-lambdas-and-function-objects.md), [30-ranges-and-views.md](30-ranges-and-views.md), [[C++ — зміст]].

---

## 1. Ітератор

Узагальнений вказівник. Діапазон — пара `[початок, кінець)`: кінець **не входить**, читати його не можна.

```cpp
#include <iterator>
#include <list>
#include <print>
#include <vector>

template <class It>
int sum(It first, It last) {
    int total = 0;
    for (; first != last; ++first) total += *first;
    return total;
}

int main() {
    std::vector<int> v{1, 2, 3, 4};
    std::list<int> l{5, 6};
    int raw[] = {7, 8};
    std::println("{} {} {}", sum(v.begin(), v.end()), sum(l.begin(), l.end()), sum(raw, raw + 2));
    std::println("{} {}", *std::next(v.begin(), 2), std::distance(l.begin(), l.end()));
}
```

```text
▶ 10 11 15
▶ 3 2
```

`for (int x : v)` — скорочення саме такого циклу.

| Категорія | Уміє | Хто |
|---|---|---|
| вхідний | один прохід | `istream_iterator` |
| прямий | кілька проходів | `forward_list`, `unordered_map` |
| двобічний | `--` | `list`, `map` |
| довільний | `+ n`, `<` | `deque` |
| суміжний | елементи підряд у пам'яті | `vector`, `array`, `string` |

`std::sort` потребує довільного доступу, тому в `list` свій метод `sort()`.

## 2. Алгоритми з діапазонами

З C++20 передають контейнер цілком: `std::ranges::sort(v)`. Помилки зрозуміліші, пар не сплутати, і є **проєкція** — «дивись на це поле»:

```cpp
#include <algorithm>
#include <functional>
#include <print>
#include <string>
#include <vector>

struct User {
    std::string name;
    int age;
};

int main() {
    std::vector<User> users{{"Zoe", 30}, {"Ann", 25}, {"Bob", 30}};
    std::ranges::sort(users, {}, &User::name);
    std::ranges::stable_sort(users, std::greater{}, &User::age);
    for (const auto& u : users) std::print("{}{} ", u.name, u.age);
    auto it = std::ranges::find(users, "Bob", &User::name);
    std::println("| {} {}", it->age, std::ranges::max(users, {}, &User::age).name);
}
```

```text
▶ Bob30 Zoe30 Ann25 | 30 Bob
```

`stable_sort` зберігає порядок рівних, тож імена всередині віку лишилися за абеткою.

## 3. Що варто знати напам'ять

| Питання | Алгоритм |
|---|---|
| є? усі? жодного? | `any_of`, `all_of`, `none_of` |
| де? скільки? | `find`, `find_if`, `count_if` |
| найменший, обидва | `min_element`, `minmax_element` |
| сума, згортка | `std::accumulate`, `std::reduce`, `ranges::fold_left` |
| перетворити | `transform` |
| скопіювати за умовою | `copy_if` |
| впорядкувати | `sort`, `stable_sort`, `partial_sort`, `nth_element` |
| у впорядкованому | `binary_search`, `lower_bound`, `equal_range` |
| прибрати сусідні повтори | `unique` |
| поділити за умовою | `partition` |
| порядок | `reverse`, `rotate`, `shuffle`, `next_permutation` |
| множини | `set_union`, `set_intersection`, `set_difference` |

```cpp
#include <algorithm>
#include <functional>
#include <iterator>
#include <numeric>
#include <print>
#include <vector>

int main() {
    std::vector<int> v{5, 2, 8, 2, 9, 1};
    std::vector<int> even;
    std::ranges::copy_if(v, std::back_inserter(even), [](int x) { return x % 2 == 0; });
    std::ranges::nth_element(v, v.begin() + 3);
    std::println("{} | fourth smallest {}", even, v[3]);
    std::ranges::sort(v);
    auto tail = std::ranges::unique(v);
    v.erase(tail.begin(), tail.end());
    std::println("{} {}", v, std::ranges::fold_left(v, 1, std::multiplies{}));
    std::vector<int> sums(v.size());
    std::partial_sum(v.begin(), v.end(), sums.begin());
    std::println("{} {}", sums, std::ranges::lower_bound(v, 6) - v.begin());
}
```

```text
▶ [2, 8, 2] | fourth smallest 5
▶ [1, 2, 5, 8, 9] 720
▶ [1, 3, 8, 16, 25] 3
```

- Алгоритм **не змінює розміру**: писати треба туди, де є місце, або через `back_inserter`.
- `nth_element` — O(n) замість O(n log n), коли потрібна лише медіана.
- `accumulate(v.begin(), v.end(), 0)` для `double` рахує в `int`: тип початкового значення — тип суми. Пишіть `0.0`.

## 4. Дешевше сортування

Час: `sort` — O(n log n) у найгіршому випадку (introsort: швидке, а коли глибоко — купа). Менше роботи — менше часу:

| Потрібно | Беріть | Ціна |
|---|---|---|
| усе | `sort` | n log n |
| перші `k` впорядковані | `partial_sort` | n log k |
| `k`-й елемент | `nth_element` | n |
| найбільший | `max_element` | n |

Порівняння мусить бути строгим порядком. `return a <= b` може вивести `sort` за межі масиву.

## 5. Свій ітератор

Досить `*`, `++`, `==`:

```cpp
#include <iterator>
#include <print>

class Countdown {
public:
    explicit Countdown(int from) : from_(from) {}

    struct Iterator {
        using value_type = int;
        using difference_type = std::ptrdiff_t;
        int value;
        int operator*() const { return value; }
        Iterator& operator++() {
            --value;
            return *this;
        }
        void operator++(int) { ++*this; }
        bool operator==(std::default_sentinel_t) const { return value <= 0; }
    };

    Iterator begin() const { return {from_}; }
    std::default_sentinel_t end() const { return {}; }

private:
    int from_;
};

static_assert(std::input_iterator<Countdown::Iterator>);

int main() {
    for (int x : Countdown(3)) std::print("{} ", x);
    std::println("go");
}
```

```text
▶ 3 2 1 go
```

Кінець може мати інший тип — «вартовий»: не позиція, а умова.

## 6. Паралельно

`std::sort(std::execution::par, v.begin(), v.end())` ділить роботу між ядрами. У libc++ (macOS) цього ще немає, у libstdc++ потрібна бібліотека TBB, у MSVC працює відразу. Функція не повинна змінювати спільного.

## Ключовий приклад: злити два впорядковані списки

**Спосіб 1 — склеїти й відсортувати.** O(n log n), два рядки.

**Спосіб 2 — свій цикл з двома індексами.** O(n), три місця для помилки.

**Спосіб 3 — `std::ranges::merge`.** O(n), один рядок.

```cpp
#include <algorithm>
#include <iterator>
#include <print>
#include <vector>

using V = std::vector<int>;

V one(V a, const V& b) {
    a.insert(a.end(), b.begin(), b.end());
    std::ranges::sort(a);
    return a;
}

V two(const V& a, const V& b) {
    V out;
    std::size_t i = 0, j = 0;
    while (i < a.size() || j < b.size()) {
        if (j == b.size() || (i < a.size() && a[i] <= b[j])) out.push_back(a[i++]);
        else out.push_back(b[j++]);
    }
    return out;
}

V three(const V& a, const V& b) {
    V out;
    std::ranges::merge(a, b, std::back_inserter(out));
    return out;
}

int main() {
    V a{1, 4, 9}, b{2, 4};
    std::println("{} {}", one(a, b), one(a, b) == two(a, b) && two(a, b) == three(a, b));
}
```

```text
▶ [1, 2, 4, 4, 9] true
```

**Урок:** якщо цикл має назву, напишіть назву. Читач не мусить її вгадувати.

## Кілька способів зрозуміти

- **Розетка.** Ітератор — стандартна розетка: прилад не знає про електростанцію.
- **Курсор між літерами.** `end()` стоїть **після** останньої, тому порожній діапазон — просто `begin == end`.
- **Словник дієслів.** Алгоритми — слова: `partition`, `rotate`. Більше слів — коротші речення.

## Передбачте

1. `*v.end()`?

*Міркування:* невизначена поведінка.

2. `binary_search` на невпорядкованому?

*Міркування:* відповідь випадкова, без попередження.

3. `std::ranges::sort(list)`?

*Міркування:* не збереться: концепт вимагає довільного доступу, і повідомлення саме про це скаже.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `transform` у порожній вектор | запис за межі | `back_inserter` |
| `accumulate(…, 0)` для `double` | втрачені дроби | `0.0` |
| `a.begin(), b.end()` | невизначена поведінка | `ranges::` |
| `unique` без `sort` | повтори лишилися | спершу `sort` |
| `sort`, щоб узяти найбільший | зайва робота | `max_element` |

## Шпаргалка

- `ranges::sort(v, {}, &T::field)`, `greater{}` — навпаки.
- `erase` + `unique`, `erase_if`.
- `lower_bound` — де б воно стояло.
- `fold_left(v, початок, дія)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи всі числа додатні, скільки парних і де перша сімка? Без циклів.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <algorithm>
#include <numeric>
#include <print>
#include <vector>

int main() {
    std::vector<double> v{0.5, 0.5, 0.5};
    std::println("{} {}", std::accumulate(v.begin(), v.end(), 0), std::accumulate(v.begin(), v.end(), 0.0));
    std::vector<int> w{1, 1, 2, 1};
    std::println("{}", std::ranges::unique(w).begin() - w.begin());
}
```

### Рівень 3. Написати

**3.** Перетин двох списків без повторів, упорядкований.

**4.** Перенесіть усі нулі в кінець, не змінивши порядку решти; і всі перестановки `abc`.

**5.** Об'єднайте інтервали, що перетинаються: `[1,3] [8,9] [2,5]` → `[1,5] [8,9]`.

### Рівень 4. Глибше

**6.** Чому `std::sort` часто швидший за `qsort` із C?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <vector>

   int main() {
       std::vector<int> v{4, 9, 7, 2};
       bool positive = std::ranges::all_of(v, [](int x) { return x > 0; });
       auto even = std::ranges::count_if(v, [](int x) { return x % 2 == 0; });
       auto seven = std::ranges::find(v, 7) - v.begin();
       std::println("{} {} {}", positive, even, seven);
   }
   ```

   ```text
   ▶ true 2 2
   ```

2. Результат:

   ```text
   ▶ 0 1.5
   ▶ 3
   ```

   Перша сума щоразу обрізається до `int`. `unique` прибирає лише **сусідні** повтори: 1, 2, 1.

3. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <iterator>
   #include <print>
   #include <vector>

   std::vector<int> common(std::vector<int> a, std::vector<int> b) {
       std::ranges::sort(a);
       std::ranges::sort(b);
       std::vector<int> out;
       std::ranges::set_intersection(a, b, std::back_inserter(out));
       auto tail = std::ranges::unique(out);
       out.erase(tail.begin(), tail.end());
       return out;
   }

   int main() { std::println("{}", common({3, 1, 3, 2}, {3, 3, 2, 9})); }
   ```

   ```text
   ▶ [2, 3]
   ```
   Параметри — копії навмисно: їх сортуємо.

4. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <string>
   #include <vector>

   int main() {
       std::vector<int> v{0, 3, 0, 1, 2};
       std::ranges::stable_partition(v, [](int x) { return x != 0; });
       std::println("{}", v);
       std::string s = "abc";
       do std::print("{} ", s);
       while (std::ranges::next_permutation(s).found);
       std::println("");
   }
   ```

   ```text
   ▶ [3, 1, 2, 0, 0]
   ▶ abc acb bac bca cab cba
   ```

5. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <utility>
   #include <vector>

   using Interval = std::pair<int, int>;

   std::vector<Interval> merge_intervals(std::vector<Interval> v) {
       std::ranges::sort(v);
       std::vector<Interval> out;
       for (auto [from, to] : v) {
           if (!out.empty() && from <= out.back().second) out.back().second = std::max(out.back().second, to);
           else out.emplace_back(from, to);
       }
       return out;
   }

   int main() { std::println("{}", merge_intervals({{1, 3}, {8, 9}, {2, 5}, {3, 4}})); }
   ```

   ```text
   ▶ [(1, 5), (8, 9)]
   ```

6. `qsort` викликає порівняння через вказівник на функцію й копіює байти невідомого розміру. `std::sort` — шаблон: для кожного типу й лямбди свій код, порівняння вбудовано в цикл, і компілятор обходиться без непередбачуваних переходів.
