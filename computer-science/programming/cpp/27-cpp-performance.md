# C++: швидкодія

«Це мало б бути швидше» — найдорожче речення в програмуванні. Спершу вимір, тоді зміна, тоді знову вимір. А коли вимір навчив, виявляється, що важать три речі: алгоритм, пам'ять і зайві копії. Саме в такому порядку.

Пов'язані нотатки: [26-allocators-and-memory-layout.md](26-allocators-and-memory-layout.md), [13-move-semantics.md](13-move-semantics.md), [швидкодія в C](../c/25-performance.md), [[C++ — зміст]].

---

## 1. Виміряти чесно

`bench.cpp`

```cpp
#include <benchmark/benchmark.h>

#include <algorithm>
#include <random>
#include <unordered_set>
#include <vector>

std::vector<int> numbers(std::size_t n) {
    std::vector<int> v(n);
    std::mt19937 random{1};
    for (int& x : v) x = static_cast<int>(random() % 1'000'000);
    return v;
}

void BM_LinearSearch(benchmark::State& state) {
    auto v = numbers(static_cast<std::size_t>(state.range(0)));
    for (auto _ : state) benchmark::DoNotOptimize(std::ranges::find(v, -1));
}
BENCHMARK(BM_LinearSearch)->Arg(16)->Arg(4096);

void BM_HashSearch(benchmark::State& state) {
    auto v = numbers(static_cast<std::size_t>(state.range(0)));
    std::unordered_set<int> s(v.begin(), v.end());
    for (auto _ : state) benchmark::DoNotOptimize(s.find(-1));
}
BENCHMARK(BM_HashSearch)->Arg(16)->Arg(4096);

BENCHMARK_MAIN();
```

```sh
./bench --benchmark_format=csv --benchmark_min_time=0.05s 2>/dev/null | awk -F, 'NR>1 {gsub(/"/,"",$1); t[$1]=$4} END {print "4096 elements, hash wins by 50+ times:", (t["BM_LinearSearch/4096"] > 50*t["BM_HashSearch/4096"] ? "yes" : "no"); print "16 elements, difference under 10 times:", (t["BM_LinearSearch/16"] < 10*t["BM_HashSearch/16"] ? "yes" : "no")}'
```

```text
4096 elements, hash wins by 50+ times: yes
16 elements, difference under 10 times: yes
```

- Збірка з `-O2` чи `-O3`; `-O0` міряє щось інше.
- `DoNotOptimize`: інакше компілятор викине роботу, результат якої нікому не потрібен.
- Кілька повторів, дивитися на медіану; на ноутбуці заважають частота процесора й сусіди.
- Реальні розміри й реальні дані: впорядкований масив обманює передбачення переходів.

## 2. Знайти, де болить

| Система | Інструмент |
|---|---|
| Linux | `perf record -g ./app`, `perf report`; `heaptrack` |
| macOS | Instruments (Time Profiler), `sample` |
| Windows | Visual Studio, WPA |
| будь-де | Tracy: інтерактивна часова шкала |

Збирайте `-O2 -g -fno-omit-frame-pointer`. 90 % часу — у кількох функціях; решту лишіть читабельною.

## 3. Копії

Найчастіша знахідка в C++-коді:

```cpp
#include <map>
#include <print>
#include <string>
#include <vector>

struct Tag {
    static inline int copies = 0;
    std::string text = "x";
    Tag() = default;
    Tag(const Tag& o) : text(o.text) { ++copies; }
    Tag(Tag&&) noexcept = default;
    Tag& operator=(const Tag&) = default;
};

int reset() { return std::exchange(Tag::copies, 0); }

int main() {
    std::vector<Tag> v(10);
    std::map<int, Tag> m;
    m[1];
    reset();
    for (auto t : v) (void)t;
    int loop = reset();
    for (const std::pair<int, Tag>& p : m) (void)p;
    int pair = reset();
    std::vector<Tag> list{Tag{}, Tag{}};
    int braces = reset();
    auto f = [v] { return v.size(); };
    int capture = reset();
    std::println("{} {} {} {}", loop, pair, braces, capture);
}
```

```text
⚠ рядок 24: loop variable 'p' of type 'const std::pair<int, Tag> &' binds to a temporary constructed from type 'reference' (aka 'pair<const int, Tag> &') [-Wrange-loop-construct]
▶ 10 1 2 10
```

- `for (auto t : v)` — десять копій.
- У `map` лежить `pair<const int, Tag>`; `pair<int, Tag>` — інший тип, тож копія. `const auto&` помилитися не дасть.
- `{Tag{}, Tag{}}`: зі списку ініціалізації переміщувати не можна.
- Лямбда скопіювала вектор.

## 4. Що важить

| Дія | Приблизно |
|---|---|
| додавання | 0,3 нс |
| кеш L1 | 1 нс |
| хибне передбачення переходу | 5 нс |
| `malloc` | 20–50 нс |
| пам'ять | 100 нс |
| замок без суперечки | 10–20 нс |
| системний виклик | 200+ нс |
| кинутий виняток | 1000+ нс |

Звідси порядок: менше роботи → дані підряд → менше виділень → менше непередбачуваних розгалужень → і лише тоді окремі інструкції.

## 5. Що робить компілятор

`sum.cpp`

```cpp
int sum(const int* a, int n) {
    int s = 0;
    for (int i = 0; i < n; ++i) s += a[i];
    return s;
}

float fsum(const float* a, int n) {
    float s = 0;
    for (int i = 0; i < n; ++i) s += a[i];
    return s;
}

int constant() {
    int a[] = {1, 2, 3, 4};
    return sum(a, 4);
}
```

```sh
clang++ -O2 -Rpass=loop-vectorize -c sum.cpp 2>&1 | grep -o 'sum.cpp:[0-9]*.*vectorized loop' 
clang++ -O2 -S sum.cpp -o - | grep -A6 'constantv:' | grep -E 'mov|ret'
```

```text
$ clang++ -O2 -Rpass=loop-vectorize -c sum.cpp 2>&1 | grep -o 'sum.cpp:[0-9]*.*vectorized loop' 
sum.cpp:3:5: remark: vectorized loop
sum.cpp:9:5: remark: vectorized loop
$ clang++ -O2 -S sum.cpp -o - | grep -A6 'constantv:' | grep -E 'mov|ret'
	mov	w0, #10                         ; =0xa
	ret
```

Перший цикл — по кілька чисел за раз (SIMD). У другому компілятор теж читає по кілька, але **додає по одному**: сума дробових залежить від порядку, і міняти його без дозволу (`-ffast-math`) не можна. Напис «vectorized» ще не означає «вчетверо швидше». `constant()` — готове число 10.

Допомогти компіляторові:

- прості цикли з відомими межами, без викликів невідомих функцій;
- `const T&` для великого, значення для малого;
- `-O3 -march=native` — для своєї машини; `-flto` — між файлами; PGO — за справжнім профілем (часто +10–20 %).

## 6. Розгалуження

Передбачуваний `if` майже безкоштовний, випадковий — дорогий. `count += x > limit;` замість `if (x > limit) ++count;` часто прибирає перехід, але сучасний компілятор робить це сам: перевірте, перш ніж псувати код.

`[[likely]]`, `[[unlikely]]` — підказка для розташування коду. Помилкова шкодить.

## Ключовий приклад: унікальні слова

Порахувати різні слова в тексті на 200 000 слів.

**Спосіб 1 — `std::set<std::string>`.** Дерево: виділення на кожен вузол, порівняння рядків.

**Спосіб 2 — `std::unordered_set<std::string_view>`.** Без копій рядків.

**Спосіб 3 — `vector<string_view>` + `sort` + `unique`.** Підряд у пам'яті.

`words.cpp`

```cpp
#include <algorithm>
#include <chrono>
#include <print>
#include <random>
#include <ranges>
#include <set>
#include <string>
#include <string_view>
#include <unordered_set>
#include <vector>

std::string make_text() {
    std::mt19937 random{1};
    std::string text;
    for (int i = 0; i < 200'000; ++i) text += "some_long_prefix_word" + std::to_string(random() % 5000) + " ";
    text.pop_back();
    return text;
}

auto words(std::string_view text) {
    return text | std::views::split(' ') | std::views::transform([](auto r) { return std::string_view(r); });
}

std::size_t one(std::string_view text) {
    std::set<std::string> s;
    for (auto w : words(text)) s.emplace(w);
    return s.size();
}
std::size_t two(std::string_view text) {
    std::unordered_set<std::string_view> s;
    for (auto w : words(text)) s.insert(w);
    return s.size();
}
std::size_t three(std::string_view text) {
    std::vector<std::string_view> v;
    for (auto w : words(text)) v.push_back(w);
    std::ranges::sort(v);
    return static_cast<std::size_t>(std::ranges::unique(v).begin() - v.begin());
}

int main() {
    std::string text = make_text();
    std::vector<double> times;
    for (auto f : {one, two, three}) {
        double best = 1e9;
        std::size_t n = 0;
        for (int i = 0; i < 5; ++i) {
            auto start = std::chrono::steady_clock::now();
            n = f(text);
            best = std::min(best, std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count());
        }
        times.push_back(best);
        std::print("{} ", n);
    }
    std::println("| hash is fastest: {}, tree is over 2 times slower than hash: {}", times[1] < times[0] && times[1] < times[2],
                 times[0] > 2 * times[1]);
}
```

```sh
./words
```

```text
5000 5000 5000 | hash is fastest: true, tree is over 2 times slower than hash: true
```

**Урок:** найбільше дала не «хитра» оптимізація, а відмова від копій і правильна структура.

## Кілька способів зрозуміти

- **Лікар.** Спершу аналізи, потім рецепт.
- **Магазин.** Ходити по одному продукту (стрибки пам'яттю) чи взяти візок (підряд).
- **Закон Амдала.** Прискорили вдесятеро те, що займало 5 % часу, — виграли 4,5 %.

## Передбачте

1. `++i` чи `i++` для `int`?

*Міркування:* однаково: компілятор бачить, що копія не потрібна. Для складного ітератора `++i` не гірше ніколи.

2. `inline` прискорить функцію?

*Міркування:* майже ні: рішення приймає компілятор; слово — для лінкера.

3. `-O3` завжди швидше за `-O2`?

*Міркування:* ні: код більший, кеш інструкцій тісніший. Вимірюйте.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Міряти `-O0` | хибні висновки | `-O2` |
| Результат не використано | виміряно ніщо | `DoNotOptimize` |
| `for (auto x : …)` | копії | `const auto&` |
| Рядки через `+` у циклі | багато виділень | `reserve`, `append`, `format_to` |
| Оптимізувати без профілю | складний код без виграшу | профіль |

## Шпаргалка

- Алгоритм → пам'ять → копії → розгалуження → інструкції.
- `reserve`, `string_view`, `emplace`, `const auto&`.
- `-O2 -g`, `perf`, Instruments, Google Benchmark.
- `-Rpass=loop-vectorize`, Compiler Explorer.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що тут зайве? `std::string s = ""; for (int i = 0; i < n; i++) s = s + names[i] + ",";`

### Рівень 2. Прокрутіть у голові

**2.** Функція займає 40 % часу, її прискорили вчетверо. У скільки разів швидша програма?

### Рівень 3. Написати

**3.** Перемножте матриці так, щоб внутрішній цикл ішов пам'яттю підряд; перевірте, що швидше.

### Рівень 4. Глибше

**4.** Чому `virtual` повільніший «не через стрибок»?

### Відповіді

1. `s + …` щоразу створює новий рядок: O(n²). `s += names[i]; s += ',';`, а перед циклом — `s.reserve(…)`.

2. Лишилося 0,6 + 0,4 / 4 = 0,7 часу: у ~1,43 раза. Навіть нескінченне прискорення дало б лише 1,67.

3. `matrix.cpp`

   ```cpp
   #include <algorithm>
   #include <chrono>
   #include <print>
   #include <vector>

   using M = std::vector<double>;
   constexpr std::size_t n = 400;

   M ijk(const M& a, const M& b) {
       M c(n * n);
       for (std::size_t i = 0; i < n; ++i)
           for (std::size_t j = 0; j < n; ++j) {
               double s = 0;
               for (std::size_t k = 0; k < n; ++k) s += a[i * n + k] * b[k * n + j];
               c[i * n + j] = s;
           }
       return c;
   }

   M ikj(const M& a, const M& b) {
       M c(n * n);
       for (std::size_t i = 0; i < n; ++i)
           for (std::size_t k = 0; k < n; ++k) {
               double x = a[i * n + k];
               for (std::size_t j = 0; j < n; ++j) c[i * n + j] += x * b[k * n + j];
           }
       return c;
   }

   int main() {
       M a(n * n, 1), b(n * n, 2);
       auto time = [&](auto f) {
           auto start = std::chrono::steady_clock::now();
           M c = f(a, b);
           double spent = std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count();
           if (c[5] != 2.0 * n) std::println("wrong");
           return spent;
       };
       double slow = 1e9, fast = 1e9;
       for (int i = 0; i < 3; ++i) {
           slow = std::min(slow, time(ijk));
           fast = std::min(fast, time(ikj));
       }
       std::println("faster: {}", slow > 1.3 * fast);
   }
   ```
   ```sh
   ./matrix
   ```

   ```text
   faster: true
   ```
   Ті самі n³ множень. У другому варіанті обидва масиви читаються рядками, і цикл векторизується.

4. Сам непрямий виклик — кілька тактів, якщо його вгадано. Втрачено інше: функцію не вбудовано, тож компілятор не бачить її тіла — не згорне сталих, не векторизує цикл, не прибере повторних читань. Плюс об'єкти зазвичай розкидані в купі.
