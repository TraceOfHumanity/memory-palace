# C++: `vector` та інші послідовності

Коли не знаєте, який контейнер узяти, беріть `vector`. Майже завжди це правильно, навіть коли підручник радить список. Щоб зрозуміти чому, подивімося, де лежать елементи й коли вони переїжджають.

Пов'язані нотатки: [08-maps-sets-and-hashing.md](08-maps-sets-and-hashing.md), [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md), [26-allocators-and-memory-layout.md](26-allocators-and-memory-layout.md), [[C++ — зміст]].

---

## 1. Як росте `vector`

Три вказівники: початок, кінець даних, кінець пам'яті. Елементи — підряд, у купі.

```cpp
#include <print>
#include <vector>

int main() {
    std::vector<int> v;
    std::size_t last = 0;
    for (int i = 0; i < 100; ++i) {
        v.push_back(i);
        if (v.capacity() != last) std::print("{} ", last = v.capacity());
    }
    std::println("| size {} object {}", v.size(), sizeof v);
}
```

```text
▶ 1 2 4 8 16 32 64 128 | size 100 object 24
```

Коли місця немає, береться блок удвічі більший (у MSVC — у півтора раза), і все переїжджає. Переїзд дорогий, але рідкісний: у середньому `push_back` коштує O(1).

- `size` — скільки є, `capacity` — на скільки вистачить.
- `reserve(n)` — узяти місце наперед; `resize(n)` — **створити** елементи.
- `clear()` пам'яті не віддає; `shrink_to_fit()` — прохання віддати.

## 2. Основне

```cpp
#include <print>
#include <string>
#include <vector>

int main() {
    std::vector<std::string> v{"b", "d"};
    v.insert(v.begin(), "a");
    v.insert(v.begin() + 2, {"c", "c"});
    v.emplace_back(3, 'e');
    v.erase(v.begin() + 3);
    std::println("{} {} {}", v, v.front(), v.back());
    v.pop_back();
    std::erase_if(v, [](const std::string& s) { return s < "c"; });
    std::println("{} {}", v, v == std::vector<std::string>{"c", "d"});
    std::vector<std::vector<int>> grid(2, std::vector<int>(3, 0));
    grid[1][2] = 5;
    std::println("{}", grid);
}
```

```text
▶ ["a", "b", "c", "d", "eee"] a eee
▶ ["c", "d"] true
▶ [[0, 0, 0], [0, 0, 5]]
```

- `emplace_back(аргументи)` створює елемент на місці; `push_back(x)` бере готовий. Для готового значення різниці немає.
- `pop_back` нічого не повертає: спершу `back()`.
- Вилучити за умовою — `std::erase_if`, один прохід. `erase` у циклі — O(n²).

Межі: `v[i]` не перевіряє, `v.at(i)` кидає виняток. У налагоджувальній збірці вмикають захищений режим бібліотеки, і тоді перевіряє й `[]`:

```cpp
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3};
    return v[3];
}
```

```text
💥 сигнал SIGTRAP
```

(`-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_FAST` у libc++, `-D_GLIBCXX_ASSERTIONS` у libstdc++.)

## 3. Недійсні ітератори

| Дія | Що стає недійсним |
|---|---|
| `push_back` із переїздом | **усе** |
| `push_back` без переїзду | лише `end()` |
| `insert`, `erase` | від місця зміни й далі |
| `reserve` з ростом | усе |

```cpp
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3, 4};
    for (auto it = v.begin(); it != v.end(); ++it) {
        if (*it == 4) v.push_back(5);
    }
}
```

```text
💥 рядок 6: AddressSanitizer: heap-buffer-overflow
```

`for (int x : v) v.push_back(x);` — те саме лихо. Не змінюйте розміру вектора, яким ідете.

## 4. Решта послідовностей

| Контейнер | Пам'ять | Сильне місце |
|---|---|---|
| `array<T, N>` | усередині об'єкта | розмір відомо під час компіляції |
| `vector<T>` | один блок | **типовий вибір** |
| `deque<T>` | блоки по кілька елементів | додавання з обох боків |
| `list<T>` | вузол на елемент | вставка не чіпає інших; `splice` |
| `forward_list<T>` | вузол, один вказівник | найменша ціна порожнього |
| `vector<bool>` | біт на елемент | **не справжній контейнер**; див. [03-types-and-initialization.md](03-types-and-initialization.md) |

Адаптери: `stack`, `queue` (поверх `deque`), `priority_queue` (купа поверх `vector`).

```cpp
#include <functional>
#include <print>
#include <queue>
#include <stack>
#include <vector>

int main() {
    std::priority_queue<int> biggest;
    std::priority_queue<int, std::vector<int>, std::greater<>> smallest;
    for (int x : {5, 1, 8, 3}) {
        biggest.push(x);
        smallest.push(x);
    }
    std::println("{} {}", biggest.top(), smallest.top());
    std::stack<int> s;
    s.push(1);
    s.push(2);
    s.pop();
    std::println("{}", s.top());
}
```

```text
▶ 8 1
▶ 1
```

## 5. Чому список повільний

Процесор читає пам'ять рядками по 64 чи 128 байтів і вгадує наступний. Вектор — підряд, список — стрибки.

`walk.cpp`

```cpp
#include <algorithm>
#include <chrono>
#include <list>
#include <numeric>
#include <print>
#include <random>
#include <vector>

template <class C>
double ms(const C& c) {
    auto start = std::chrono::steady_clock::now();
    volatile long long sink = 0;
    for (int i = 0; i < 20; ++i) sink = sink + std::accumulate(c.begin(), c.end(), 0LL);
    return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count() / 20;
}

int main() {
    std::vector<int> v(1'000'000);
    std::ranges::shuffle(v, std::mt19937{1});
    std::iota(v.begin(), v.end(), 0);
    std::ranges::shuffle(v, std::mt19937{1});
    std::list<int> l(v.begin(), v.end());
    l.sort();
    double a = ms(v), b = ms(l);
    std::println("list is slower than vector more than 5 times: {}", b > 5 * a);
}
```

```sh
./walk
```

```text
list is slower than vector more than 5 times: true
```

Навіть вставка всередину для сотень елементів у векторі зазвичай швидша: зсунути блок дешевше, ніж **дійти** до місця у списку.

## 6. `span` і `mdspan`

`std::span<T>` — вікно на суміжні елементи, без володіння. `std::mdspan` (C++23) — вікно з кількома вимірами:

```cpp
#include <mdspan>
#include <print>
#include <vector>

int main() {
    std::vector<int> data{1, 2, 3, 4, 5, 6};
    std::mdspan grid(data.data(), 2, 3);
    for (std::size_t row = 0; row < grid.extent(0); ++row) {
        int sum = 0;
        for (std::size_t col = 0; col < grid.extent(1); ++col) sum += grid[row, col];
        std::print("{} ", sum);
    }
    std::println("");
}
```

```text
▶ 6 15
```

Матриця одним вектором швидша за `vector<vector<…>>`: один блок замість сотень.

## Ключовий приклад: вилучити від'ємні

**Спосіб 1 — `erase` у циклі.** Легко пропустити сусіда, кожне вилучення зсуває решту: O(n²).

**Спосіб 2 — `remove_if` + `erase`.** `remove_if` **не вилучає**: зсуває потрібні вперед і повертає новий кінець; хвіст відрізає `erase`.

**Спосіб 3 — `std::erase_if`** (C++20): те саме одним рядком.

```cpp
#include <algorithm>
#include <print>
#include <vector>

int main() {
    const std::vector<int> source{3, -1, -2, 4, -5};
    auto negative = [](int x) { return x < 0; };

    auto a = source;
    for (auto it = a.begin(); it != a.end();) it = negative(*it) ? a.erase(it) : it + 1;

    auto b = source;
    auto tail = std::remove_if(b.begin(), b.end(), negative);
    std::println("size after remove_if: {}", b.size());
    b.erase(tail, b.end());

    auto c = source;
    auto removed = std::erase_if(c, negative);
    std::println("{} {} {} {}", a, b, c, removed);
}
```

```text
▶ size after remove_if: 5
▶ [3, 4] [3, 4] [3, 4] 3
```

**Урок:** алгоритм не знає контейнера й не може змінити його розміру. Це робить контейнер.

## Кілька способів зрозуміти

- **Вагон.** Вектор — вагон із місцями підряд. Не вистачило — усі пересідають у більший, і старі квитки (вказівники) недійсні.
- **Квест.** Список — записки «йди туди»: переставити легко, пройти довго.
- **Полиця з запасом.** `reserve` — купити полицю на всі книжки відразу.

## Передбачте

1. `std::vector<int> v; v.reserve(10); v[0] = 1;`

*Міркування:* невизначена поведінка: місце є, елемента немає. Потрібно `resize` або `push_back`.

2. Копія вектора з `capacity` 1000 і `size` 3 — яка в неї `capacity`?

*Міркування:* зазвичай 3: копіюють елементи, а не запас.

3. `v.push_back(v[0])`, коли місця немає. Безпечно?

*Міркування:* так: стандарт зобов'язує бібліотеку впоратися.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Посилання на елемент + `push_back` | висяче | індекс, `reserve` |
| `remove` без `erase` | хвіст зі сміттям | `std::erase_if` |
| `list` «бо вставки швидкі» | утричі–вдесятеро повільніше | виміряти; `vector` |
| `v.size() - 1` для порожнього | велетенське число | `empty()` |
| `reserve(v.size() + 1)` у циклі | переїзд щоразу | не заважати росту |

## Шпаргалка

- `reserve`, якщо відома кількість.
- `erase_if`, `insert(end, {…})`, `emplace_back`.
- `array` — стала довжина; `deque` — два кінці.
- Зміна розміру = прощання з ітераторами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```cpp
#include <print>
#include <vector>

int main() {
    std::vector<int> v(3);
    v.push_back(1);
    v.resize(6, 9);
    v.erase(v.begin());
    std::println("{} {}", v, v.capacity() >= v.size());
}
```

### Рівень 2. Прокрутіть у голові

**2.** Чому результат не порожній?

```cpp
#include <print>
#include <vector>

int main() {
    std::vector<int> v{2, 2, 3, 2};
    for (std::size_t i = 0; i < v.size(); ++i) {
        if (v[i] == 2) v.erase(v.begin() + static_cast<long>(i));
    }
    std::println("{}", v);
}
```

### Рівень 3. Написати

**3.** Циклічно зсуньте вектор на `k` ліворуч і приберіть повтори, зберігши порядок.

**4.** Кільцевий буфер сталого розміру: `push` витісняє найстаріше.

**5.** `k` найбільших чисел із довгого потоку, пам'яті — O(k).

### Рівень 4. Глибше

**6.** Чому множник росту 2 дає O(1) у середньому, а додавання сталих 100 — ні?

### Відповіді

1. `[0, 0, 1, 9, 9] true`. `resize` заповнив нові місця дев'ятками, `erase` прибрав перший нуль.

2. `[2, 3]`. Після вилучення сусід зсунувся на місце `i`, а `++i` його перестрибнув. Лишилася зайва двійка.

3. Один з розв'язків:

   ```cpp
   #include <algorithm>
   #include <print>
   #include <unordered_set>
   #include <vector>

   void rotate_left(std::vector<int>& v, std::size_t k) {
       if (v.empty()) return;
       std::ranges::rotate(v, v.begin() + static_cast<long>(k % v.size()));
   }

   void unique_stable(std::vector<int>& v) {
       std::unordered_set<int> seen;
       std::erase_if(v, [&](int x) { return !seen.insert(x).second; });
   }

   int main() {
       std::vector<int> v{1, 2, 3, 2, 1, 4};
       unique_stable(v);
       rotate_left(v, 6);
       std::println("{}", v);
   }
   ```

   ```text
   ▶ [3, 4, 1, 2]
   ```

4. Один з розв'язків:

   ```cpp
   #include <array>
   #include <cstddef>
   #include <print>

   template <class T, std::size_t N>
   class Ring {
   public:
       void push(T value) {
           data_[(start_ + size_) % N] = std::move(value);
           if (size_ < N) ++size_;
           else start_ = (start_ + 1) % N;
       }
       const T& operator[](std::size_t i) const { return data_[(start_ + i) % N]; }
       std::size_t size() const { return size_; }

   private:
       std::array<T, N> data_{};
       std::size_t start_ = 0;
       std::size_t size_ = 0;
   };

   int main() {
       Ring<int, 3> ring;
       for (int i = 1; i <= 5; ++i) ring.push(i);
       for (std::size_t i = 0; i < ring.size(); ++i) std::print("{} ", ring[i]);
       std::println("");
   }
   ```

   ```text
   ▶ 3 4 5
   ```

5. Один з розв'язків:

   ```cpp
   #include <functional>
   #include <print>
   #include <queue>
   #include <vector>

   std::vector<int> top(const std::vector<int>& stream, std::size_t k) {
       std::priority_queue<int, std::vector<int>, std::greater<>> heap;
       for (int x : stream) {
           heap.push(x);
           if (heap.size() > k) heap.pop();
       }
       std::vector<int> out(heap.size());
       for (std::size_t i = out.size(); i-- > 0; heap.pop()) out[i] = heap.top();
       return out;
   }

   int main() { std::println("{}", top({5, 1, 9, 3, 7, 9}, 3)); }
   ```

   ```text
   ▶ [9, 9, 7]
   ```
   Купа з **найменшим** нагорі: він перший кандидат на виліт.

6. Із подвоєнням сума переїздів 1 + 2 + 4 + … + n < 2n: на елемент — менш як два перенесення. Зі сталим кроком переїздів n/100, і кожен переносить усе: ~n²/200. Множник 1,5 дозволяє ще й повторно використати звільнені раніше блоки.
