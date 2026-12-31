# C++: проєкт — бібліотека JSON

Маленький формат, а в ньому все, що було в курсі: `variant` для дерева, `string_view` для розбору, `expected` для помилок, правило нуля, тести з випадковими даними. Зробимо бібліотеку на два файли, якою не соромно користуватися.

Пов'язані нотатки: [18-optional-variant-and-expected.md](18-optional-variant-and-expected.md), [06-cpp-strings-and-formatting.md](06-cpp-strings-and-formatting.md), [32-cpp-testing-and-debugging.md](32-cpp-testing-and-debugging.md), [[C++ — зміст]].

---

## 1. Рішення до коду

| Питання | Рішення | Чому |
|---|---|---|
| як тримати значення | `variant` | рівно шість видів, список закритий |
| об'єкт | `vector` пар | зберігає порядок ключів; типовий об'єкт малий |
| числа | `double` | так у JavaScript; цілі точні до 2⁵³ |
| помилка | `expected` з рядком і стовпцем | погані дані — звичайна справа |
| усередині розбирача | виняток | глибока рекурсія, перевіряти кожен крок шумно |
| глибина | не більш як 200 | інакше `[[[[…` переповнить стек |

## 2. Інтерфейс

`json.hpp`

```cpp
#pragma once

#include <cstddef>
#include <expected>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

namespace json {

class Value;
struct Member;
using Array = std::vector<Value>;
using Object = std::vector<Member>;

class Value {
public:
    Value() = default;
    Value(std::nullptr_t);
    Value(bool b);
    Value(double d);
    Value(int i);
    Value(const char* s);
    Value(std::string s);
    Value(Array a);
    Value(Object o);

    template <class T>
    const T* get_if() const { return std::get_if<T>(&data_); }
    template <class T>
    bool is() const { return std::holds_alternative<T>(data_); }

    const Value* find(std::string_view key) const;
    const Value& operator[](std::string_view key) const;
    const Value& operator[](std::size_t index) const;

    std::string dump(int indent = 0) const;
    friend bool operator==(const Value& a, const Value& b);

private:
    void write(std::string& out, int indent, int depth) const;
    std::variant<std::monostate, bool, double, std::string, Array, Object> data_;
};

struct Member {
    std::string key;
    Value value;
    bool operator==(const Member&) const = default;
};

struct Error {
    std::size_t line;
    std::size_t column;
    std::string message;
};

[[nodiscard]] std::expected<Value, Error> parse(std::string_view text);

}
```

- `Value` тримає `vector<Value>`: вектор дозволяє неповний тип, бо всередині — лише вказівники.
- Конструктори визначено у `.cpp`: вони мусять знати, як знищити `vector<Member>`, а `Member` повний лише після класу. Напишете їх у класі — дістанете «incomplete type».
- `operator[]` для відсутнього ключа повертає сталий `null`, тож `v["a"]["b"]` безпечний.
- Копіювання, переміщення, деструктор — правило нуля.

## 3. Реалізація

`json.cpp`

```cpp
#include "json.hpp"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <format>

namespace json {

Value::Value(std::nullptr_t) {}
Value::Value(bool b) : data_(b) {}
Value::Value(double d) : data_(d) {}
Value::Value(int i) : data_(static_cast<double>(i)) {}
Value::Value(const char* s) : data_(std::string(s)) {}
Value::Value(std::string s) : data_(std::move(s)) {}
Value::Value(Array a) : data_(std::move(a)) {}
Value::Value(Object o) : data_(std::move(o)) {}

bool operator==(const Value& a, const Value& b) { return a.data_ == b.data_; }

const Value* Value::find(std::string_view key) const {
    const auto* object = get_if<Object>();
    if (!object) return nullptr;
    auto it = std::ranges::find(*object, key, &Member::key);
    return it == object->end() ? nullptr : &it->value;
}

namespace {

const Value null_value;

struct Failure {
    std::size_t position;
    std::string message;
};

void append_utf8(std::string& out, unsigned code) {
    auto byte = [&](unsigned x) { out += static_cast<char>(x); };
    if (code < 0x80) {
        byte(code);
    } else if (code < 0x800) {
        byte(0xC0 | code >> 6);
        byte(0x80 | (code & 0x3F));
    } else if (code < 0x10000) {
        byte(0xE0 | code >> 12);
        byte(0x80 | (code >> 6 & 0x3F));
        byte(0x80 | (code & 0x3F));
    } else {
        byte(0xF0 | code >> 18);
        byte(0x80 | (code >> 12 & 0x3F));
        byte(0x80 | (code >> 6 & 0x3F));
        byte(0x80 | (code & 0x3F));
    }
}

class Parser {
public:
    explicit Parser(std::string_view text) : text_(text) {}

    Value document() {
        Value v = value(0);
        space();
        if (at_ != text_.size()) fail("unexpected text after value");
        return v;
    }

private:
    [[noreturn]] void fail(std::string message) const { throw Failure{at_, std::move(message)}; }
    char peek() const { return at_ < text_.size() ? text_[at_] : '\0'; }
    bool take(char c) {
        if (at_ >= text_.size() || text_[at_] != c) return false;
        ++at_;
        return true;
    }
    void space() { at_ = std::min(text_.find_first_not_of(" \t\r\n", at_), text_.size()); }

    Value value(int depth) {
        if (depth > 200) fail("too deep");
        space();
        switch (peek()) {
            case '{': return object(depth);
            case '[': return array(depth);
            case '"': return string();
            case 't': return word("true", true);
            case 'f': return word("false", false);
            case 'n': return word("null", nullptr);
            default: return number();
        }
    }

    Value word(std::string_view expected, Value v) {
        if (!text_.substr(at_).starts_with(expected)) fail("unknown word");
        at_ += expected.size();
        return v;
    }

    void digits() {
        if (!is_digit(peek())) fail(at_ == text_.size() ? "unexpected end" : "expected a digit");
        while (is_digit(peek())) ++at_;
    }
    static bool is_digit(char c) { return c >= '0' && c <= '9'; }

    Value number() {
        std::size_t start = at_;
        bool negative = take('-');
        if (!negative && !is_digit(peek())) fail(at_ == text_.size() ? "unexpected end" : "expected a value");
        if (!take('0')) digits();
        if (take('.')) digits();
        if (take('e') || take('E')) {
            if (!take('+')) take('-');
            digits();
        }
        double d = 0;
        auto [end, error] = std::from_chars(text_.data() + start, text_.data() + at_, d);
        if (error != std::errc{}) {
            at_ = start;
            fail("number out of range");
        }
        return d;
    }

    unsigned hex4() {
        unsigned code = 0;
        auto [end, error] = std::from_chars(text_.data() + at_, text_.data() + std::min(at_ + 4, text_.size()), code, 16);
        if (error != std::errc{} || end != text_.data() + at_ + 4) fail("bad \\u escape");
        at_ += 4;
        return code;
    }

    void escape(std::string& out) {
        constexpr std::string_view from = "\"\\/bfnrt", to = "\"\\/\b\f\n\r\t";
        if (take('u')) {
            unsigned code = hex4();
            if (code >= 0xD800 && code < 0xDC00) {
                if (!take('\\') || !take('u')) fail("lonely surrogate");
                unsigned low = hex4();
                if (low < 0xDC00 || low > 0xDFFF) fail("lonely surrogate");
                code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
            } else if (code >= 0xDC00 && code < 0xE000) {
                fail("lonely surrogate");
            }
            append_utf8(out, code);
            return;
        }
        auto i = at_ < text_.size() ? from.find(text_[at_]) : from.npos;
        if (i == from.npos) fail("bad escape");
        out += to[i];
        ++at_;
    }

    std::string string() {
        if (!take('"')) fail("expected a string");
        std::string out;
        for (;;) {
            std::size_t start = at_;
            while (at_ < text_.size() && text_[at_] != '"' && text_[at_] != '\\' && static_cast<unsigned char>(text_[at_]) >= 0x20) ++at_;
            out += text_.substr(start, at_ - start);
            if (take('"')) return out;
            if (take('\\')) escape(out);
            else fail(at_ == text_.size() ? "unterminated string" : "control character in string");
        }
    }

    Value array(int depth) {
        take('[');
        Array items;
        space();
        if (take(']')) return items;
        do {
            items.push_back(value(depth + 1));
            space();
        } while (take(','));
        if (!take(']')) fail("expected , or ]");
        return items;
    }

    Value object(int depth) {
        take('{');
        Object members;
        space();
        if (take('}')) return members;
        do {
            space();
            std::string key = string();
            space();
            if (!take(':')) fail("expected :");
            members.push_back({std::move(key), value(depth + 1)});
            space();
        } while (take(','));
        if (!take('}')) fail("expected , or }");
        return members;
    }

    std::string_view text_;
    std::size_t at_ = 0;
};

void quote(std::string& out, std::string_view s) {
    out += '"';
    for (char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\t': out += "\\t"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20) std::format_to(std::back_inserter(out), "\\u{:04x}", static_cast<int>(c));
                else out += c;
        }
    }
    out += '"';
}

}

const Value& Value::operator[](std::string_view key) const {
    const Value* v = find(key);
    return v ? *v : null_value;
}

const Value& Value::operator[](std::size_t index) const {
    const auto* array = get_if<Array>();
    return array && index < array->size() ? (*array)[index] : null_value;
}

void Value::write(std::string& out, int indent, int depth) const {
    auto line = [&](int level) {
        if (indent > 0) out.append(1, '\n').append(static_cast<std::size_t>(indent * level), ' ');
    };
    auto list = [&](char open, char close, const auto& items, auto item) {
        out += open;
        for (std::size_t i = 0; i < items.size(); ++i) {
            if (i > 0) out += ',';
            line(depth + 1);
            item(items[i]);
        }
        if (!items.empty()) line(depth);
        out += close;
    };
    if (auto* b = get_if<bool>()) out += *b ? "true" : "false";
    else if (auto* d = get_if<double>()) out += std::isfinite(*d) ? std::format("{}", *d) : "null";
    else if (auto* s = get_if<std::string>()) quote(out, *s);
    else if (auto* a = get_if<Array>()) list('[', ']', *a, [&](const Value& v) { v.write(out, indent, depth + 1); });
    else if (auto* o = get_if<Object>()) {
        list('{', '}', *o, [&](const Member& m) {
            quote(out, m.key);
            out += indent > 0 ? ": " : ":";
            m.value.write(out, indent, depth + 1);
        });
    } else out += "null";
}

std::string Value::dump(int indent) const {
    std::string out;
    write(out, indent, 0);
    return out;
}

std::expected<Value, Error> parse(std::string_view text) {
    try {
        return Parser(text).document();
    } catch (Failure& f) {
        auto before = text.substr(0, f.position);
        auto line = static_cast<std::size_t>(std::ranges::count(before, '\n')) + 1;
        auto newline = before.rfind('\n');
        auto column = newline == before.npos ? f.position + 1 : f.position - newline;
        return std::unexpected(Error{line, column, std::move(f.message)});
    }
}

}
```

Що варто помітити:

- Виняток `Failure` не виходить за межі файлу: назовні — лише `expected`.
- Рядок збирається шматками між спеціальними символами, а не по одному.
- Рядок і стовпець рахуються лише в разі помилки: звичайний розбір за них не платить.
- `from_chars` не залежить від мови системи, а граматику числа перевірено окремо: `01`, `.5`, `+1`, `NaN` — не JSON.
- `null_value` — у безіменному просторі, поза інтерфейсом.

## 4. Користуємося

```cpp
#include "json.hpp"

#include <print>

int main() {
    auto doc = json::parse(R"({"name": "\u041a\u0438\u0457\u0432", "tags": ["a", 1.5, null], "deep": {"ok": true}})");
    if (!doc) return 1;
    std::println("{} {}", *(*doc)["name"].get_if<std::string>(), *(*doc)["tags"][1].get_if<double>());
    std::println("{} {}", (*doc)["deep"]["ok"] == true, (*doc)["no"]["such"][3].is<std::monostate>());
    std::println("{}", doc->dump());
    json::Value made = json::Object{{"id", 7}, {"list", json::Array{1, "two", false}}, {"empty", json::Array{}}};
    std::println("{}", made.dump(2));
    for (auto text : {"{\"a\": 1,\n \"b\" 2}", "[1, 2", "01", "\"\\ud800\"", "[1,]"}) {
        auto e = json::parse(text).error();
        std::println("{}:{} {}", e.line, e.column, e.message);
    }
}
```

```text
▶ Київ 1.5
▶ true true
▶ {"name":"Київ","tags":["a",1.5,null],"deep":{"ok":true}}
▶ {
▶   "id": 7,
▶   "list": [
▶     1,
▶     "two",
▶     false
▶   ],
▶   "empty": []
▶ }
▶ 2:6 expected :
▶ 1:6 expected , or ]
▶ 1:2 unexpected text after value
▶ 1:8 lonely surrogate
▶ 1:4 expected a value
```

## 5. Тести

`json_test.cpp`

```cpp
#include "json.hpp"

#include <gtest/gtest.h>

#include <random>

class Accepts : public testing::TestWithParam<const char*> {};
TEST_P(Accepts, AndPrintsBack) {
    auto v = json::parse(GetParam());
    ASSERT_TRUE(v) << v.error().message;
    EXPECT_EQ(v->dump(), GetParam());
}
INSTANTIATE_TEST_SUITE_P(Texts, Accepts, testing::Values("null", "[]", "{}", "-0.5", "1e+300", "[[],[{}]]", R"("\"\\\n\u0001")", R"({"b":1,"a":2})"));

class Rejects : public testing::TestWithParam<const char*> {};
TEST_P(Rejects, WithError) { EXPECT_FALSE(json::parse(GetParam())); }
INSTANTIATE_TEST_SUITE_P(Texts, Rejects, testing::Values("", " ", "+1", ".5", "1.", "1e", "-", "tru", "truex", "[1 2]", "{1:2}", "{\"a\"}", "\"a", "\"\\x\"", "\"\\u12\"", "\"\t\"", "1 2", "NaN", "1e999"));

TEST(Json, SurrogatePair) { EXPECT_EQ(*json::parse(R"("\ud83d\ude00")")->get_if<std::string>(), "\xF0\x9F\x98\x80"); }
TEST(Json, DepthIsLimited) { EXPECT_EQ(json::parse(std::string(100'000, '[')).error().message, "too deep"); }

json::Value random_value(std::mt19937& r, int depth) {
    switch (r() % (depth > 3 ? 4 : 6)) {
        case 0: return nullptr;
        case 1: return r() % 2 == 0;
        case 2: return std::uniform_real_distribution(-1e6, 1e6)(r);
        case 3: {
            std::string s(r() % 6, ' ');
            for (char& c : s) c = static_cast<char>(r() % 128);
            return s;
        }
        case 4: {
            json::Array a;
            for (auto n = r() % 4; n > 0; --n) a.push_back(random_value(r, depth + 1));
            return a;
        }
        default: {
            json::Object o;
            for (auto n = r() % 4; n > 0; --n) o.push_back({std::to_string(r() % 100), random_value(r, depth + 1)});
            return o;
        }
    }
}

TEST(Json, RoundTrip) {
    std::mt19937 r{1};
    for (int i = 0; i < 2000; ++i) {
        json::Value v = random_value(r, 0);
        ASSERT_EQ(json::parse(v.dump()).value(), v) << v.dump();
        ASSERT_EQ(json::parse(v.dump(2)).value(), v);
    }
}

TEST(Json, DamagedTextNeverCrashes) {
    std::mt19937 r{2};
    int accepted = 0;
    for (int i = 0; i < 5000; ++i) {
        std::string s = random_value(r, 0).dump();
        for (int k = 0; k < 3; ++k) s[r() % s.size()] = static_cast<char>(r() % 256);
        accepted += json::parse(s.substr(0, r() % (s.size() + 1))).has_value();
    }
    EXPECT_LT(accepted, 5000);
}
```

```sh
./json_test --gtest_brief=1 | grep -vE '^Running main|ms total'
```

```text
[  PASSED  ] 31 tests.
```

«Туди й назад» перевіряє розбір і друк одне одним. «Зіпсований текст» разом із санітайзером — фазинг для бідних: відповідь байдужа, головне — жодного виходу за межі.

## 6. Куди далі

- **Швидкість.** Кожен рядок копіюється. `string_view` на вхідний текст або арена ([26-allocators-and-memory-layout.md](26-allocators-and-memory-layout.md)) прискорять у рази; simdjson розбирає гігабайти за секунду.
- **Великі цілі.** `int64_t` як сьомий варіант.
- **Однакові ключі.** Стандарт дозволяє; тут `find` бере перший, JavaScript — останній. Для даних, від яких залежать права доступу, краще відмовляти.
- **Перетворення на свої типи.** `template <class T> T from_json(const Value&)` через перевантаження.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому конструктор `Value(bool)` небезпечний поруч із рядками й що рятує?

### Рівень 2. Знайти

**2.** Чи все гаразд, якщо `operator[]` повертає посилання, а `parse("…")->dump()` викликано на тимчасовому?

### Рівень 3. Написати

**3.** Шлях `"tags.1"` у документі.

**4.** Перетворіть масив об'єктів на `std::vector<User>` зі зрозумілою помилкою.

### Рівень 4. Глибше

**5.** Навіщо обмежувати глибину, якщо «ніхто такого не пише»?

### Відповіді

1. Вказівник `const char*` мовчки став би `bool`. Окремий `Value(const char*)` — точний збіг і перемагає.

2. `dump()` повертає власний рядок — безпечно. А `const auto& x = (*json::parse(t))["a"];` висяче: документ зник у кінці рядка. Зберігайте документ у змінній.

3. Один з розв'язків:

   ```cpp
   #include "json.hpp"

   #include <charconv>
   #include <print>
   #include <ranges>

   const json::Value& at_path(const json::Value& root, std::string_view path) {
       const json::Value* v = &root;
       for (auto part : path | std::views::split('.')) {
           std::string_view key(part);
           std::size_t index = 0;
           auto [end, error] = std::from_chars(key.data(), key.data() + key.size(), index);
           bool is_index = v->is<json::Array>() && error == std::errc{} && end == key.data() + key.size();
           v = is_index ? &(*v)[index] : &(*v)[key];
       }
       return *v;
   }

   int main() {
       auto doc = json::parse(R"({"tags": ["a", {"b": 5}], "1": "one"})").value();
       std::println("{} {} {}", at_path(doc, "tags.1.b").dump(), at_path(doc, "1").dump(), at_path(doc, "tags.x.y").dump());
   }
   ```

   ```text
   ▶ 5 "one" null
   ```
   Відсутнє на будь-якому кроці — `null`, без перевірок посередині.

4. Один з розв'язків:

   ```cpp
   #include "json.hpp"

   #include <expected>
   #include <format>
   #include <print>
   #include <vector>

   struct User {
       std::string name;
       double age;
   };

   std::expected<std::vector<User>, std::string> users(const json::Value& v) {
       const auto* array = v.get_if<json::Array>();
       if (!array) return std::unexpected("expected an array");
       std::vector<User> out;
       for (const auto& item : *array) {
           const auto* name = item["name"].get_if<std::string>();
           const auto* age = item["age"].get_if<double>();
           if (!name || !age) return std::unexpected(std::format("user {}: need name and age", out.size()));
           out.push_back({*name, *age});
       }
       return out;
   }

   int main() {
       auto good = users(json::parse(R"([{"name": "Ann", "age": 30}])").value());
       auto bad = users(json::parse(R"([{"name": "Ann", "age": 30}, {"name": "Bob"}])").value());
       std::println("{} {} | {}", good->front().name, good->front().age, bad.error());
   }
   ```

   ```text
   ▶ Ann 30 | user 1: need name and age
   ```

5. Пише той, хто хоче вас зупинити. Сто кілобайтів `[` — сто тисяч рекурсивних викликів і переповнений стек. Це стосується й знищення: деструктор вкладених векторів теж рекурсивний. Обмеження на вході закриває обидва.
