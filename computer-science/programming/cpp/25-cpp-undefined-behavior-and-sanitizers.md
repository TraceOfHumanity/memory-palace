# C++: невизначена поведінка й захист

Програма з невизначеною поведінкою — не «програма з помилкою». Компілятор має право вважати, що такого **не буває**, і будувати на цьому висновки. Тому перевірка, яку ви бачите в коді, може зникнути з машинного. Навчімося не потрапляти туди й мати сітку, коли потрапили.

Пов'язані нотатки: [04-references-pointers-and-const.md](04-references-pointers-and-const.md), [32-cpp-testing-and-debugging.md](32-cpp-testing-and-debugging.md), [невизначена поведінка в C](../c/18-undefined-behavior.md), [[C++ — зміст]].

---

## 1. Три різні слова

| Поведінка | Зміст | Приклад |
|---|---|---|
| **невизначена** (UB) | будь-що, зокрема для всієї програми | вихід за межі, переповнення `int` |
| **невказана** | одне з кількох, котре — не скажуть | порядок обчислення аргументів |
| **залежна від реалізації** | записано в документації компілятора | розмір `long` |

`wrap.cpp`

```cpp
#include <climits>
#include <cstdio>

bool will_overflow(int x) { return x + 1 < x; }

int main() { std::printf("%d\n", will_overflow(INT_MAX)); }
```

```sh
clang++ -O2 wrap.cpp -o wrap && ./wrap
clang++ -O1 -fsanitize=undefined wrap.cpp -o wrap && ./wrap 2>&1 | grep -o 'runtime error.*'
```

```text
$ clang++ -O2 wrap.cpp -o wrap && ./wrap
0
$ clang++ -O1 -fsanitize=undefined wrap.cpp -o wrap && ./wrap 2>&1 | grep -o 'runtime error.*'
runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
```

Перевірка переповнення сама є переповненням, тож компілятор замінив її на `false`. Правильно: `x == INT_MAX`.

## 2. Звідки береться в C++

| Причина | Захист |
|---|---|
| висяче посилання, `string_view`, ітератор | значення; короткі життя |
| вихід за межі | `at`, захищений режим бібліотеки, `span` |
| неініціалізоване | `int x{}` |
| переповнення зі знаком, зсув на ≥ ширини | перевірка наперед |
| гонка даних | м'ютекс, атомарні |
| `delete` через базу без `virtual` деструктора | `virtual ~T()` |
| порушення ODR | безіменний простір |
| читання неактивного поля `union`, чужим типом | `variant`, `bit_cast` |
| `*` порожнього `optional`, `front()` порожнього | перевірка |

Чотири приклади, які легко не помітити:

```cpp
#include <iostream>
#include <string>
#include <vector>

struct Page {
    std::vector<std::string> lines{"first line that is long enough", "second"};
    const std::vector<std::string>& all() const { return lines; }
};
Page load() { return {}; }

int main() {
    for (const auto& line : load().all()) std::cout << line << '\n';
}
```

```text
💥 рядок 12: AddressSanitizer: stack-use-after-scope
```

`load()` — тимчасовий, а цикл тримає посилання на його частину. Це збірка з `-std=c++20`. C++23 правило виправив: тимчасові в заголовку циклу живуть до його кінця, — але лише в циклі й лише в новому стандарті. Надійно всюди: `auto page = load();`.

```cpp
#include <print>

struct Node {
    int value = 0;
    int get() const { return this ? value : -1; }
};

int main() {
    Node* missing = nullptr;
    std::println("{}", missing->get());
}
```

```text
⚠ рядок 5: 'this' pointer cannot be null in well-defined C++ code; pointer may be assumed to always convert to true [-Wundefined-bool-conversion]
💥 рядок 10: member call on null pointer of type 'Node'
```

`this` ніколи не порожній — тож перевірку викинуто.

```cpp
#include <algorithm>
#include <print>
#include <vector>

int main() {
    std::vector<int> v{3, 1, 2};
    int& biggest = *std::max_element(v.begin(), v.end());
    v.insert(v.end(), {4, 5, 6});
    biggest = 0;
    std::println("{}", v);
}
```

```text
💥 рядок 9: AddressSanitizer: heap-use-after-free
```

```cpp
#include <print>

int shift(int x, int by) { return x << by; }

int main() { std::println("{}", shift(1, 40)); }
```

```text
💥 рядок 3: shift exponent 40 is too large for 32-bit type 'int'
```

## 3. Сітка

| Інструмент | Ловить | Ціна |
|---|---|---|
| `-Wall -Wextra -Wconversion -Wshadow` | очевидне | 0 |
| `-fsanitize=address` | пам'ять | ×2 |
| `-fsanitize=undefined` | переповнення, зсуви, `nullptr` | ×1,2 |
| `-fsanitize=thread` | гонки | ×5–15 |
| `-fsanitize=memory` (clang, Linux) | читання неініціалізованого | ×3 |
| захищений режим бібліотеки | `[]`, `front`, `*optional` | кілька відсотків |
| clang-tidy, `-Wthread-safety` | стиль, замки | час збирання |
| фазинг | несподівані входи | години |

`address` і `thread` разом не працюють: дві збірки. Санітайзер бачить лише **виконане**: без тестів він мовчить.

## 4. Безпечніші звички

1. Значення й контейнери замість вказівників.
2. `string_view`, `span`, `T&` — лише параметрами.
3. Жодного `new`, `delete`, `malloc`, `(T)x`, `reinterpret_cast` у звичайному коді.
4. `int x{};`, `enum class`, `const`.
5. Чужий вхід — розібрати на межі, далі ходять уже перевірені типи.
6. Розміри — зі знаком або з перевіркою до віднімання.

## 5. Збірка для випуску

Захист, який лишають і в готовій програмі:

```text
-O2 -D_FORTIFY_SOURCE=3 -fstack-protector-strong
-D_GLIBCXX_ASSERTIONS            libstdc++
-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_FAST   libc++
-fPIE -pie                       випадкові адреси
-Wl,-z,relro,-z,now              таблиці лише для читання (Linux)
```

Це не виправляє помилок, а перетворює тихе псування пам'яті на негайну зупинку. Зупинка — збій; псування — двері.

## 6. Контракти

`assert(умова)` зникає з `-DNDEBUG`. C++26 додає передумови до підпису:

```cpp
int divide(int a, int b)
    pre(b != 0)
    post(r: r * b + a % b == a);
```

Доки їх немає — власна перевірка, що не зникає:

```cpp
#include <cstdlib>
#include <print>
#include <source_location>

void require(bool ok, const char* text, std::source_location where = std::source_location::current()) {
    if (ok) return;
    std::println(stderr, "{}:{} {}: {}", where.file_name(), where.line(), where.function_name(), text);
    std::exit(3);
}

int divide(int a, int b) {
    require(b != 0, "divisor is zero");
    return a / b;
}

int main() {
    std::println("{}", divide(6, 3));
    divide(1, 0);
}
```

```text
▶ 2
▶ (stderr) main.cpp:12 int divide(int, int): divisor is zero
↩ код виходу 3
```

## Ключовий приклад: середнє двох чисел

`(a + b) / 2` — класична помилка двійкового пошуку.

**Спосіб 1 — `a + (b - a) / 2`.** Без переповнення, якщо обидва одного знаку.

**Спосіб 2 — ширший тип:** `(long long{a} + b) / 2`.

**Спосіб 3 — `std::midpoint`.** Правильно для всіх, навіть вказівників.

```cpp
#include <climits>
#include <numeric>
#include <print>

int one(int a, int b) { return a + (b - a) / 2; }
int two(int a, int b) { return static_cast<int>((static_cast<long long>(a) + b) / 2); }

int main() {
    int a = INT_MAX - 2, b = INT_MAX;
    std::println("{} {} {}", one(a, b) == INT_MAX - 1, two(a, b) == INT_MAX - 1, std::midpoint(a, b) == INT_MAX - 1);
    std::println("{} {}", two(INT_MIN, INT_MAX), std::midpoint(INT_MIN, INT_MAX));
}
```

```text
▶ true true true
▶ 0 -1
```

Останній рядок показує й інше: округлення буває різне — до нуля чи до першого аргументу.

**Урок:** шукайте готову функцію, коли завдання звучить просто. Прості завдання й мають найстаріші помилки.

## Кілька способів зрозуміти

- **Договір.** Ви обіцяєте, що переповнення немає; компілятор вірить і прискорює. Збрехали — договір недійсний цілком.
- **Тонкий лід.** Те, що вчора витримав, нічого не доводить.
- **Ремінь і подушка.** Звички, попередження, санітайзери, захищена збірка — кожен ловить те, що пропустив інший.

## Передбачте

1. Тести зелені з `-O0` і падають з `-O2`. «Помилка компілятора»?

*Міркування:* майже завжди — невизначена поведінка у вашому коді.

2. `f(++i, ++i)`?

*Міркування:* з C++17 порядок невказаний, але вже не UB; покладатися все одно не можна.

3. Нескінченний цикл `while (true);` без дій?

*Міркування:* раніше — UB: компілятор міг його викинути. C++26 для такого простого циклу це скасував.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| «У мене працює» | працює сьогодні | санітайзери в CI |
| Перевіряти **після** дії | перевірку викинуто | до |
| `-Wall` без `-Wextra` | половина мовчить | обидва |
| Дія в `assert` | зникає у випуску | окремо |
| Вимкнути попередження | помилка лишилася | виправити або пояснити |

## Шпаргалка

- Тести: `-fsanitize=address,undefined -fno-sanitize-recover=undefined`.
- Окремо: `-fsanitize=thread`.
- Випуск: захищений режим бібліотеки.
- `std::midpoint`, `cmp_less`, `bit_cast`, `ssize`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** UB, невказане чи залежне: `sizeof(int)`; `v[v.size()]`; порядок `f()` і `g()` у `h(f(), g())`; `1u - 2u`; `INT_MAX + 1`.

### Рівень 2. Знайти

**2.** Чотири помилки.

```cpp
std::string_view longest(std::vector<std::string> words) {
    std::string_view best;
    for (int i = 0; i <= words.size(); i++) {
        std::string w = words[i];
        if (w.size() > best.size()) best = w;
    }
    return best;
}
```

### Рівень 3. Написати

**3.** Множення й додавання розмірів без переповнення для виділення пам'яті.

**4.** Безпечно прочитайте 32-бітове число з байтів мережі.

### Рівень 4. Глибше

**5.** Чому UB може «подорожувати в часі»?

### Відповіді

1. Залежне; UB; невказане; **визначене** (беззнакові — за модулем); UB.

2. `i <= size()` — за межі; порівняння знакового з беззнаковим; `best` дивиться в локальний `w`, що зникає щокроку; навіть без `w` результат дивився б у копію `words`. Параметр — `const std::vector<std::string>&`, результат — `std::string` або документований `string_view` на чужі дані.

3. Один з розв'язків:

   ```cpp
   #include <cstddef>
   #include <limits>
   #include <optional>
   #include <print>

   constexpr std::optional<std::size_t> table_bytes(std::size_t rows, std::size_t cols, std::size_t header) {
       constexpr auto max = std::numeric_limits<std::size_t>::max();
       if (cols != 0 && rows > max / cols) return std::nullopt;
       std::size_t cells = rows * cols;
       if (cells > max - header) return std::nullopt;
       return cells + header;
   }

   int main() {
       std::println("{} {}", table_bytes(10, 20, 16).value(), table_bytes(std::size_t{1} << 40, std::size_t{1} << 40, 0).has_value());
   }
   ```

   ```text
   ▶ 216 false
   ```
   Беззнакове переповнення — не UB, але малий розмір замість великого призводить до запису за межі.

4. Один з розв'язків:

   ```cpp
   #include <array>
   #include <cstddef>
   #include <cstdint>
   #include <optional>
   #include <print>
   #include <span>

   std::optional<std::uint32_t> read_u32(std::span<const std::byte> data, std::size_t offset) {
       if (offset > data.size() || data.size() - offset < 4) return std::nullopt;
       std::uint32_t v = 0;
       for (std::byte b : data.subspan(offset, 4)) v = v << 8 | std::to_integer<std::uint32_t>(b);
       return v;
   }

   int main() {
       std::array data{std::byte{0}, std::byte{0}, std::byte{0}, std::byte{1}, std::byte{2}};
       std::println("{} {} {}", *read_u32(data, 0), *read_u32(data, 1), read_u32(data, 2).has_value());
   }
   ```

   ```text
   ▶ 1 258 false
   ```
   Без `reinterpret_cast`: ні вирівнювання, ні порядок байтів не заважають. `offset + 4 > size` могло б переповнитися.

5. Якщо на певному шляху UB неминуче, компілятор вважає, що цим шляхом не ходять, і може викинути й дії **до** нього — зокрема перевірку, що стоїть вище. Тому друк перед падінням не доводить, що все до нього було гаразд.
