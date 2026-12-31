# C++: рядки й форматування

`std::string` володіє, `std::string_view` дивиться, `std::format` складає. Три інструменти замість `strcpy`, `printf` і десятка вразливостей. Лишається одна пастка — подивитися на рядок, якого вже немає.

Пов'язані нотатки: [04-references-pointers-and-const.md](04-references-pointers-and-const.md), [34-files-time-and-random.md](34-files-time-and-random.md), [рядки в C](../c/09-strings.md), [[C++ — зміст]].

---

## 1. `std::string`

```cpp
#include <print>
#include <string>

int main() {
    std::string s = "hello";
    s += ' ';
    s.append("world");
    s[0] = 'H';
    std::println("{} {} {}", s, s.size(), s.back());
    std::println("{} {}", s.substr(6), s.find("wor"));
    std::println("{} {}", s.find('z') == std::string::npos, s.contains("lo w"));
    s.replace(0, 5, "Bye");
    s.insert(3, ",");
    s.erase(s.size() - 1);
    std::println("{} {}", s, s < "Zoo");
}
```

```text
▶ Hello world 11 d
▶ world 6
▶ true true
▶ Bye, worl true
```

- Копіюється, порівнюється, росте сам. `c_str()` — для функцій C.
- `s[i]` не перевіряє меж, `s.at(i)` — кидає виняток.
- Не знайдено — `npos`, найбільше число, а не −1.
- `"a" + "b"` не збереться: це два вказівники. `std::string("a") + "b"` або літерал `"a"s`.

Короткі рядки (до 22 байтів у libc++, 15 у libstdc++) лежать **у самому об'єкті**, без купи.

## 2. `std::string_view`

Вказівник і довжина. Нічого не копіює, приймає все: літерал, `string`, шматок.

```cpp
#include <print>
#include <string>
#include <string_view>

std::string_view trim(std::string_view s) {
    auto first = s.find_first_not_of(" \t\n");
    if (first == s.npos) return {};
    return s.substr(first, s.find_last_not_of(" \t\n") - first + 1);
}

int main() {
    std::string text = "  key = value ";
    std::string_view line = text;
    auto eq = line.find('=');
    std::println("[{}] [{}] [{}]", trim(line.substr(0, eq)), trim(line.substr(eq + 1)), trim("  "));
}
```

```text
▶ [key] [value] []
```

Ніщо не скопійовано: усі шматки дивляться в `text`. Звідси пастка:

```cpp
#include <print>
#include <string>
#include <string_view>

std::string make() { return "a string that is too long for the small buffer"; }

int main() {
    std::string_view view = make();
    std::println("{}", view);
}
```

```text
⚠ рядок 8: object backing the pointer will be destroyed at the end of the full-expression [-Wdangling-gsl]
💥 рядок 9: AddressSanitizer: heap-use-after-free
```

Правило: **`string_view` — для параметрів**. Зберігати в полі чи повертати — лише коли точно відомо, хто володіє. І він не обов'язково закінчується нулем: функції C його не дати.

## 3. Форматування

```cpp
#include <format>
#include <print>
#include <vector>

int main() {
    std::println("{} {:>6}|{:<6}|{:^6}|", "x", 42, 42, 42);
    std::println("{:.2f} {:08.3f} {:e}", 3.14159, 3.14159, 1234.5);
    std::println("{:x} {:#x} {:08b} {:+}", 255, 255, 5, 5);
    std::println("{:*^9} {:>{}}", "mid", 7, 4);
    std::println("{1} {0} {1}", "a", "b");
}
```

```text
▶ x     42|42    |  42  |
▶ 3.14 0003.142 1.234500e+03
▶ ff 0xff 00000101 +5
▶ ***mid***    7
▶ b a b
```

```cpp
#include <print>

int main() { std::println("{:d}", "text"); }
```

```text
✗ рядок 3: call to consteval function 'std::basic_format_string<char, const char (&)[5]>::basic_format_string<char[5]>' is not a constant expression
```

Помилковий формат — помилка **компіляції**, а не дивний вивід, як у `printf`. Мішати в одному рядку `{}` і `{1}` не можна.

`std::format` повертає рядок, `print`/`println` пишуть. Контейнери друкуються самі (C++23).

## 4. Свій тип у форматі

```cpp
#include <format>
#include <print>

struct Point {
    int x, y;
};

template <>
struct std::formatter<Point> : std::formatter<int> {
    auto format(Point p, std::format_context& ctx) const {
        auto out = std::format_to(ctx.out(), "(");
        ctx.advance_to(out);
        out = std::formatter<int>::format(p.x, ctx);
        out = std::format_to(out, ", ");
        ctx.advance_to(out);
        out = std::formatter<int>::format(p.y, ctx);
        return std::format_to(out, ")");
    }
};

int main() { std::println("{} {:03}", Point{1, 2}, Point{7, 8}); }
```

```text
▶ (1, 2) (007, 008)
```

Успадкувавши `formatter<int>`, дістали розбір `{:03}` задарма.

## 5. Числа й текст

```cpp
#include <charconv>
#include <print>
#include <string>
#include <string_view>
#include <system_error>

int main() {
    std::println("{} {}", std::to_string(1.5), std::stoi("42abc"));
    for (std::string_view text : {"42", "42abc", "99999999999", "x"}) {
        int n = 0;
        auto [end, error] = std::from_chars(text.data(), text.data() + text.size(), n);
        bool all = end == text.data() + text.size();
        std::println("{} -> {} {} {}", text, n, error == std::errc{}, all);
    }
}
```

```text
▶ 1.500000 42
▶ 42 -> 42 true true
▶ 42abc -> 42 true false
▶ 99999999999 -> 0 false true
▶ x -> 0 false false
```

`from_chars` — найшвидший, без винятків і без впливу мови системи. Перевіряти треба **обидва**: помилку й чи розібрано все.

## 6. iostream

Старий спосіб, ще скрізь:

```cpp
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

int main() {
    int n;
    double d;
    std::string word, rest;
    std::cin >> n >> d >> word;
    std::getline(std::cin >> std::ws, rest);
    std::cout << n << '|' << d << '|' << word << '|' << rest << '\n';
    std::getline(std::cin, rest);
    std::cout << std::fixed << std::setprecision(2) << d << ' ' << rest << '\n';

    std::istringstream in("1 2 x 3");
    int sum = 0;
    for (int x; in >> x;) sum += x;
    std::cout << sum << ' ' << in.eof() << '\n';
}
```

```text
▶ 3|4.5|two|words
▶ 4.50 last line
▶ 3 0
```

- `>>` пропускає пробіли й бере одне слово; `getline` — увесь рядок. Після `>>` у буфері лишається `\n`: його з'їдає `std::ws`.
- Невдале читання переводить потік у стан помилки: далі він мовчки нічого не читає.
- `'\n'`, а не `std::endl`: останній щоразу скидає буфер.
- Маніпулятори (`fixed`) **липнуть** до потоку.

## 7. Unicode

`std::string` — байти. `"Київ"` у UTF-8 має `size()` 8. Нарізати за байтами посеред літери не можна; для справжньої роботи з текстом — ICU.

```cpp
#include <algorithm>
#include <print>
#include <string>

int main() {
    std::string city = "Київ";
    auto letters = std::ranges::count_if(city, [](unsigned char c) { return (c & 0xC0) != 0x80; });
    std::println("{} {}", city.size(), letters);
}
```

```text
▶ 8 4
```

## Ключовий приклад: поділити рядок

**Спосіб 1 — `istringstream` + `getline(…, ',')`.** Просто; копія кожного шматка, порожній кінець губиться.

**Спосіб 2 — цикл `find` + `substr`** по `string_view`. Без копій, порожні збережено.

**Спосіб 3 — `views::split`.** Те саме одним виразом.

```cpp
#include <print>
#include <ranges>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

std::vector<std::string> one(const std::string& s) {
    std::vector<std::string> out;
    std::istringstream in(s);
    for (std::string part; std::getline(in, part, ',');) out.push_back(part);
    return out;
}

std::vector<std::string_view> two(std::string_view s) {
    std::vector<std::string_view> out;
    for (;;) {
        auto comma = s.find(',');
        out.push_back(s.substr(0, comma));
        if (comma == s.npos) return out;
        s.remove_prefix(comma + 1);
    }
}

std::vector<std::string_view> three(std::string_view s) {
    return s | std::views::split(',') | std::views::transform([](auto r) { return std::string_view(r); }) |
           std::ranges::to<std::vector>();
}

int main() {
    std::string s = "a,,b,";
    std::println("{}\n{}\n{}", one(s), two(s), three(s));
}
```

```text
▶ ["a", "", "b"]
▶ ["a", "", "b", ""]
▶ ["a", "", "b", ""]
```

**Урок:** перевіряйте порожній рядок, порожній шматок і роздільник у кінці. Саме там способи розходяться.

## Кілька способів зрозуміти

- **Книжка й закладка.** `string` — книжка, `string_view` — дві закладки в ній. Книжку здали — закладки ні до чого.
- **Бланк.** Рядок формату — бланк; компілятор перевіряє, чи підходять відповіді до клітинок.
- **Байти й літери.** `size()` рахує цеглини, а не слова на стіні.

## Передбачте

1. `std::string s = nullptr;`?

*Міркування:* у C++23 — помилка компіляції; раніше — падіння.

2. `string_view v = "abc"s;`?

*Міркування:* висить: тимчасовий рядок зник у кінці виразу.

3. `s + "a" + "b"` і `"a" + ("b" + s)`?

*Міркування:* обидва добре: щоразу один з операндів — `string`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `const std::string&` параметром для літералів | створюється рядок | `string_view` |
| Зберегти `string_view` на тимчасове | читання звільненого | `std::string` |
| `find(x) != -1`, `if (find(x))` | працює випадково або хибно | `!= npos`, `contains` |
| `cin >> x` без перевірки | нуль замість помилки | `if (cin >> x)` |
| `std::endl` у циклі | повільно | `'\n'` |

## Шпаргалка

- Володіти — `string`; подивитися — `string_view`.
- `{:>8.2f}`, `{:08b}`, `{:#x}`.
- `from_chars` + дві перевірки.
- `starts_with`, `ends_with`, `contains`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Вирівняйте таблицю: назва ліворуч у 8 знаків, ціна праворуч у 7 із двома знаками.

### Рівень 2. Знайти

**2.** Що не так?

```cpp
std::string_view extension(std::string path) {
    return std::string_view(path).substr(path.rfind('.') + 1);
}
```

### Рівень 3. Написати

**3.** `join` і `to_upper` (для ASCII).

**4.** Перевірте, чи два слова — анаграми, без урахування регістру.

**5.** Стиснення `aaabcc` → `a3bc2`.

### Рівень 4. Глибше

**6.** Як `std::format` перевіряє рядок під час компіляції?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <print>

   int main() {
       std::println("{:<8}|{:>7.2f}", "tea", 3.5);
       std::println("{:<8}|{:>7.2f}", "coffee", 120.0);
   }
   ```

   ```text
   ▶ tea     |   3.50
   ▶ coffee  | 120.00
   ```

2. `path` — копія, що зникне разом із функцією, а результат дивиться в неї. Параметр має бути `string_view`. І ще: без крапки `npos + 1 == 0`, тож повернеться весь шлях.

3. Один з розв'язків:

   ```cpp
   #include <cctype>
   #include <print>
   #include <string>
   #include <string_view>
   #include <vector>

   std::string join(const auto& parts, std::string_view separator) {
       std::string out;
       bool first = true;
       for (std::string_view part : parts) {
           if (!first) out += separator;
           first = false;
           out += part;
       }
       return out;
   }

   std::string to_upper(std::string s) {
       for (char& c : s) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
       return s;
   }

   int main() {
       std::println("{}", to_upper(join(std::vector<std::string>{"a", "b", "c"}, " - ")));
   }
   ```

   ```text
   ▶ A - B - C
   ```
   `toupper` вимагає `unsigned char`: від'ємний `char` — невизначена поведінка. `to_upper` бере копію навмисно: вона й стане результатом.

4. Один з розв'язків:

   ```cpp
   #include <array>
   #include <cctype>
   #include <print>
   #include <string_view>

   bool anagrams(std::string_view a, std::string_view b) {
       std::array<int, 256> count{};
       for (unsigned char c : a) ++count[static_cast<unsigned char>(std::tolower(c))];
       for (unsigned char c : b) --count[static_cast<unsigned char>(std::tolower(c))];
       return count == std::array<int, 256>{};
   }

   int main() { std::println("{} {}", anagrams("Listen", "Silent"), anagrams("aab", "abb")); }
   ```

   ```text
   ▶ true false
   ```

5. Один з розв'язків:

   ```cpp
   #include <print>
   #include <string>
   #include <string_view>

   std::string compress(std::string_view s) {
       std::string out;
       while (!s.empty()) {
           std::size_t n = s.find_first_not_of(s[0]);
           if (n == s.npos) n = s.size();
           out += s[0];
           if (n > 1) out += std::to_string(n);
           s.remove_prefix(n);
       }
       return out;
   }

   int main() { std::println("{} [{}]", compress("aaabccccccccccc"), compress("")); }
   ```

   ```text
   ▶ a3bc11 []
   ```

6. Параметр має тип `std::format_string<Args...>` із `consteval`-конструктором: він **мусить** виконатися в компіляторі, розбирає рядок і зіставляє з типами. Помилка в ньому — помилка збирання. Рядок, відомий лише під час роботи, передають через `std::vformat`.
