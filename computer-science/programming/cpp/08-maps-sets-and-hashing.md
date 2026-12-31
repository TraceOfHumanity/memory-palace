# C++: словники, множини, хешування

`map` тримає ключі в порядку, `unordered_map` — у кошиках. Перший дає сусідів і діапазони, другий — швидкість. А найпопулярніший оператор `[]` робить те, чого ви від читання не чекаєте.

Пов'язані нотатки: [07-vector-and-sequence-containers.md](07-vector-and-sequence-containers.md), [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md), [16-operator-overloading.md](16-operator-overloading.md), [[C++ — зміст]].

---

## 1. Чотири контейнери

| | Порядок | Пошук | Вимога до ключа |
|---|---|---|---|
| `map`, `set` | за ключем | O(log n), дерево | `<` |
| `unordered_map`, `unordered_set` | немає | O(1) у середньому | `hash` і `==` |
| `multimap`, `multiset` | за ключем, повтори дозволено | O(log n) | `<` |
| `flat_map`, `flat_set` (C++23) | за ключем | O(log n), два вектори | `<` |

```cpp
#include <map>
#include <print>
#include <set>
#include <string>

int main() {
    std::map<std::string, int> age{{"Bob", 20}, {"Ann", 30}};
    age["Zoe"] = 40;
    std::println("{}", age);
    std::println("{} {}", age.contains("Kim"), age.size());
    std::println("{} {}", age["Kim"], age.size());
    if (auto it = age.find("Bob"); it != age.end()) std::println("{}", it->second);
    for (const auto& [name, years] : age) std::print("{}={} ", name, years);
    std::set<int> s{3, 1, 3, 2};
    std::println("{} {}", s, s.erase(3));
}
```

```text
▶ {"Ann": 30, "Bob": 20, "Zoe": 40}
▶ false 3
▶ 0 4
▶ 20
▶ Ann=30 Bob=20 Kim=0 Zoe=40 {1, 2} 1
```

`age["Kim"]` **створив** запис із нулем. Для читання:

| Дія | Метод |
|---|---|
| чи є | `contains(k)` |
| знайти | `find(k)` |
| має бути | `at(k)`: виняток, якщо немає |
| лічильник | `++m[k]` — ось тут `[]` доречний |

На `const map` оператора `[]` немає взагалі.

## 2. Вставити

| Метод | Якщо ключ є |
|---|---|
| `m[k] = v` | перезапише |
| `insert({k, v})` | нічого не змінить |
| `try_emplace(k, аргументи)` | нічого не створить |
| `insert_or_assign(k, v)` | перезапише й скаже, чи був |

```cpp
#include <map>
#include <print>
#include <string>

int main() {
    std::map<int, std::string> m;
    auto [a, first] = m.try_emplace(1, "one");
    auto [b, second] = m.try_emplace(1, "uno");
    auto [c, third] = m.insert_or_assign(1, "eins");
    std::println("{} {} {} {}", first, second, third, m.at(1));

    auto node = m.extract(1);
    node.key() = 100;
    m.insert(std::move(node));
    std::println("{}", m);
}
```

```text
▶ true false false eins
▶ {100: "eins"}
```

Ключ змінювати не можна: зламався б порядок. `extract` виймає вузол, і ключ міняють зовні, без копії значення.

## 3. Порядок дає діапазони

```cpp
#include <iterator>
#include <map>
#include <print>

int main() {
    std::map<int, char> grade{{0, 'F'}, {60, 'D'}, {70, 'C'}, {80, 'B'}, {90, 'A'}};
    for (int score : {59, 60, 85, 100}) std::print("{} ", std::prev(grade.upper_bound(score))->second);
    std::println("");
    for (auto it = grade.lower_bound(65); it != grade.upper_bound(80); ++it) std::print("{} ", it->first);
    std::println("");
}
```

```text
▶ F D B A
▶ 70 80
```

`lower_bound(k)` — перший **не менший**, `upper_bound(k)` — перший **більший**. `unordered_map` так не вміє.

Лише методи контейнера: `std::lower_bound(m.begin(), …)` пройде дерево крок за кроком, O(n).

## 4. Кошики

`unordered_map`: хеш ключа → номер кошика → короткий список. Коли елементів більше, ніж кошиків (`max_load_factor` 1), кошиків стає вдвічі більше й усе розкладають наново: **ітератори** недійсні, а вказівники на елементи — дійсні.

Свій ключ потребує `==` і хеша:

```cpp
#include <cstddef>
#include <functional>
#include <print>
#include <string>
#include <unordered_map>

struct Point {
    int x, y;
    bool operator==(const Point&) const = default;
};

template <>
struct std::hash<Point> {
    std::size_t operator()(Point p) const noexcept {
        std::size_t h = std::hash<int>{}(p.x);
        return h ^ (std::hash<int>{}(p.y) + 0x9e3779b97f4a7c15 + (h << 6) + (h >> 2));
    }
};

int main() {
    std::unordered_map<Point, std::string> names{{{0, 0}, "origin"}, {{1, 2}, "a"}};
    std::println("{} {}", names.at({1, 2}), names.contains({2, 1}));
}
```

```text
▶ a false
```

Правило: **рівні ключі — рівні хеші**. Просте `hash(x) ^ hash(y)` погане: для точок `(a, a)` завжди нуль, а `(1, 2)` і `(2, 1)` збігаються.

Поганий хеш перетворює O(1) на O(n):

```cpp
#include <print>
#include <unordered_set>

struct Bad {
    std::size_t operator()(int) const { return 1; }
};

int main() {
    std::unordered_set<int, Bad> bad;
    std::unordered_set<int> good;
    for (int i = 0; i < 1000; ++i) {
        bad.insert(i);
        good.insert(i);
    }
    std::println("{} {}", bad.bucket_size(bad.bucket(1)), good.bucket_size(good.bucket(1)));
}
```

```text
▶ 1000 1
```

Ключі від чужих людей дозволяють **навмисно** влучати в один кошик і сповільнювати сервер. Захист — хеш із випадковим ключем або `map`.

## 5. Пошук без зайвого рядка

`m.find("key")` у `map<string, …>` створює `std::string` щоразу. Прозорий порівнювач це прибирає:

```cpp
#include <functional>
#include <map>
#include <print>
#include <string>
#include <string_view>
#include <unordered_set>

struct TextHash {
    using is_transparent = void;
    std::size_t operator()(std::string_view s) const { return std::hash<std::string_view>{}(s); }
};

int main() {
    std::map<std::string, int, std::less<>> m{{"key", 1}};
    std::unordered_set<std::string, TextHash, std::equal_to<>> words{"tea", "jam"};
    std::string_view request = "key=5";
    std::println("{} {}", m.contains(request.substr(0, 3)), words.contains(request.substr(0, 3)));
}
```

```text
▶ true false
```

## 6. Свій порядок

```cpp
#include <print>
#include <set>
#include <string>

int main() {
    auto by_length = [](const std::string& a, const std::string& b) { return a.size() < b.size(); };
    std::set<std::string, decltype(by_length)> s{"aaa", "b", "cc", "dd"};
    std::println("{}", s);
}
```

```text
▶ {"b", "cc", "aaa"}
```

`"dd"` зникло: для множини рівні ті, для яких **ні** `a < b`, **ні** `b < a`. Порівняння має бути *строгим*: `<=` ламає дерево, це невизначена поведінка.

## Ключовий приклад: два числа з сумою

Знайти індекси двох чисел, що дають 10.

**Спосіб 1 — два цикли.** O(n²), без пам'яті. Для десятка чисел — найшвидший.

**Спосіб 2 — відсортувати й іти з двох кінців.** O(n log n).

**Спосіб 3 — словник «число → індекс».** Один прохід: чи бачили вже доповнення?

```cpp
#include <algorithm>
#include <optional>
#include <print>
#include <unordered_map>
#include <utility>
#include <vector>

using Pair = std::optional<std::pair<std::size_t, std::size_t>>;

Pair quadratic(const std::vector<int>& v, int target) {
    for (std::size_t j = 1; j < v.size(); ++j) {
        for (std::size_t i = 0; i < j; ++i) {
            if (v[i] + v[j] == target) return {{i, j}};
        }
    }
    return {};
}

Pair sorted(const std::vector<int>& v, int target) {
    std::vector<std::pair<int, std::size_t>> items;
    for (std::size_t i = 0; i < v.size(); ++i) items.emplace_back(v[i], i);
    std::ranges::sort(items);
    for (std::size_t lo = 0, hi = items.size(); hi > 0 && lo < hi - 1;) {
        int sum = items[lo].first + items[hi - 1].first;
        if (sum == target) return std::minmax({items[lo].second, items[hi - 1].second});
        sum < target ? ++lo : --hi;
    }
    return {};
}

Pair hashed(const std::vector<int>& v, int target) {
    std::unordered_map<int, std::size_t> seen;
    for (std::size_t j = 0; j < v.size(); ++j) {
        if (auto it = seen.find(target - v[j]); it != seen.end()) return {{it->second, j}};
        seen.try_emplace(v[j], j);
    }
    return {};
}

int main() {
    std::vector<int> v{3, 8, 5, 2};
    for (auto f : {quadratic, sorted, hashed}) {
        auto [i, j] = *f(v, 10);
        std::print("({}, {}) ", i, j);
    }
    std::println("{}", hashed({5}, 10).has_value());
}
```

```text
▶ (1, 3) (1, 3) (1, 3) false
```

**Урок:** словник обмінює пам'ять на час. Перевіряйте доповнення **до** вставки, інакше число стане парою самому собі.

## Кілька способів зрозуміти

- **Картотека й гардероб.** `map` — картотека за абеткою: можна гортати. `unordered_map` — гардероб: номерок веде просто до гачка, але «всіх на А» не попросиш.
- **`[]` — покоївка.** Попросили кімнату, якої немає, — підготує нову.
- **Мало елементів.** До кількох десятків простий `vector` пар швидший за обидва.

## Передбачте

1. `if (m["x"] == 0)` — що сталося з `m`?

*Міркування:* з'явився ключ `"x"`.

2. Чи однаковий порядок обходу `unordered_map` у clang і gcc?

*Міркування:* ні, і покладатися на нього не можна.

3. `map` вилучає елемент під час обходу. Що з ітераторами?

*Міркування:* недійсний лише вилучений. `it = m.erase(it)` або `std::erase_if`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `m[k]` для читання | зайві записи | `find`, `contains`, `at` |
| `contains`, потім `at` | два пошуки | один `find` |
| `<=` у порівнянні | зламане дерево | `<` |
| `double` ключем, зокрема NaN | не знайти | округлити до цілого |
| `for (auto [k, v] : m)` | копії | `const auto&` |

## Шпаргалка

- Лічильник: `++m[k]`. Групи: `m[k].push_back(x)`.
- `lower_bound` ≥, `upper_bound` >.
- Ключ-структура: `= default` для `==` або `<=>`, свій `hash`.
- `std::less<>` — пошук за `string_view`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Згрупуйте слова за першою літерою.

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```cpp
#include <map>
#include <print>

int main() {
    std::map<int, int> m{{1, 10}, {2, 20}};
    m.insert({1, 99});
    m[2] = 99;
    m[3];
    std::println("{} {}", m, m.count(4));
}
```

### Рівень 3. Написати

**3.** Три найчастіші слова; за рівної кількості — за абеткою.

**4.** LRU-кеш: `get` і `put` за O(1).

### Рівень 4. Глибше

**5.** Чому сторонні хеш-таблиці (abseil, boost) швидші за `std::unordered_map` удвічі-втричі?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <map>
   #include <print>
   #include <string>
   #include <vector>

   int main() {
       std::map<char, std::vector<std::string>> groups;
       for (std::string word : {"tea", "ant", "tin", "apple"}) groups[word[0]].push_back(word);
       std::println("{}", groups);
   }
   ```

   ```text
   ▶ {'a': ["ant", "apple"], 't': ["tea", "tin"]}
   ```

2. `{1: 10, 2: 99, 3: 0} 0`. `insert` не перезаписує, `m[3]` створює нуль, `count` — не створює нічого.

3. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <iostream>
   #include <print>
   #include <string>
   #include <unordered_map>
   #include <vector>

   int main() {
       std::unordered_map<std::string, int> count;
       for (std::string w; std::cin >> w;) ++count[w];
       std::vector<std::pair<int, std::string>> items;
       for (const auto& [word, n] : count) items.emplace_back(-n, word);
       auto middle = items.begin() + std::min<long>(3, std::ssize(items));
       std::ranges::partial_sort(items, middle);
       for (auto it = items.begin(); it != middle; ++it) std::print("{}:{} ", it->second, -it->first);
       std::println("");
   }
   ```

   ```text
   ▶ a:3 b:2 c:2
   ```
   Від'ємна кількість дає «більше — раніше», а рядок лишається за абеткою.

4. Один з розв'язків:

   ```cpp
   #include <list>
   #include <optional>
   #include <print>
   #include <string>
   #include <unordered_map>

   class Lru {
   public:
       explicit Lru(std::size_t limit) : limit_(limit) {}

       std::optional<std::string> get(int key) {
           auto it = index_.find(key);
           if (it == index_.end()) return std::nullopt;
           order_.splice(order_.begin(), order_, it->second);
           return it->second->second;
       }

       void put(int key, std::string value) {
           if (get(key)) {
               order_.front().second = std::move(value);
               return;
           }
           order_.emplace_front(key, std::move(value));
           index_[key] = order_.begin();
           if (order_.size() > limit_) {
               index_.erase(order_.back().first);
               order_.pop_back();
           }
       }

   private:
       using Item = std::pair<int, std::string>;
       std::size_t limit_;
       std::list<Item> order_;
       std::unordered_map<int, std::list<Item>::iterator> index_;
   };

   int main() {
       Lru cache(2);
       cache.put(1, "a");
       cache.put(2, "b");
       cache.get(1);
       cache.put(3, "c");
       std::println("{} {} {}", cache.get(1).value_or("-"), cache.get(2).value_or("-"), cache.get(3).value_or("-"));
   }
   ```

   ```text
   ▶ a - c
   ```
   Ось де `list` незамінний: `splice` переносить вузол, а ітератори лишаються дійсними.

5. Стандарт обіцяє, що вказівники на елементи не псуються під час росту. Це змушує тримати кожен елемент окремим вузлом у купі. Таблиці з відкритою адресацією кладуть елементи просто в масив: менше промахів кешу, зате ріст їх переміщує.
