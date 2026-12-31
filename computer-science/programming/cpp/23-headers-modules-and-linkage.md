# C++: заголовки, модулі, лінкування

Компілятор бачить один файл за раз. Усе, що файли знають один про одного, — це текст, скопійований через `#include`, і імена, які зведе лінкер. Дев'ять із десяти «дивних» помилок збирання — порушення одного правила: визначення має бути одне.

Пов'язані нотатки: [24-cmake-and-dependencies.md](24-cmake-and-dependencies.md), [36-cpp-abi-and-interop.md](36-cpp-abi-and-interop.md), [19-templates.md](19-templates.md), [[C++ — зміст]].

---

## 1. Оголошення й визначення

`shape.hpp`

```cpp
#pragma once

#include <string>

namespace geo {

class Square {
public:
    explicit Square(double side);
    double area() const;
    double side() const { return side_; }

private:
    double side_;
};

std::string describe(const Square& s);

inline constexpr double epsilon = 1e-9;

}
```

`shape.cpp`

```cpp
#include "shape.hpp"

#include <format>
#include <stdexcept>

namespace geo {

namespace {
void check(double side) {
    if (!(side > 0)) throw std::invalid_argument("side");
}
}

Square::Square(double side) : side_(side) { check(side); }

double Square::area() const { return side_ * side_; }

std::string describe(const Square& s) { return std::format("square {}", s.area()); }

}
```

`app.cpp`

```cpp
#include "shape.hpp"

#include <print>

int main() { std::println("{}", geo::describe(geo::Square{3})); }
```

```sh
clang++ -std=c++23 -Wall -c shape.cpp && clang++ -std=c++23 -Wall -c app.cpp && clang++ shape.o app.o -o app && ./app
clang++ app.o -o broken 2>&1 | grep -c 'Undefined symbols'
```

```text
$ clang++ -std=c++23 -Wall -c shape.cpp && clang++ -std=c++23 -Wall -c app.cpp && clang++ shape.o app.o -o app && ./app
square 9
$ clang++ app.o -o broken 2>&1 | grep -c 'Undefined symbols'
1
```

Другий рядок — забутий `shape.o`: компілятор задоволений, лінкер — ні.

- У `.hpp` — **що** є, у `.cpp` — **як**.
- `#pragma once` — щоб не вставити двічі.
- Безіменний простір — приватне для файлу.
- `using namespace` у заголовку заборонено: поширюється на всіх.

## 2. Правило одного визначення

| Що | Скільки |
|---|---|
| функція, глобальна змінна | **одне на програму** |
| `inline`, шаблон, клас, `constexpr` | по одному на файл, усі **однакові** |

`answer.hpp`

```cpp
int answer() { return 42; }
```

`one.cpp`

```cpp
#include "answer.hpp"
int use() { return answer(); }
```

`two.cpp`

```cpp
#include "answer.hpp"
int main() { return answer(); }
```

```sh
clang++ one.cpp two.cpp -o out 2>&1 | grep -o "duplicate symbol '.*'"
sed -i '' 's/^int/inline int/' answer.hpp && clang++ one.cpp two.cpp -o out && ./out; echo "code $?"
```

```text
$ clang++ one.cpp two.cpp -o out 2>&1 | grep -o "duplicate symbol '.*'"
duplicate symbol 'answer()'
$ sed -i '' 's/^int/inline int/' answer.hpp && clang++ one.cpp two.cpp -o out && ./out; echo "code $?"
code 42
```

А якщо визначення **різні**, лінкер мовчки візьме одне:

`first.cpp`

```cpp
#include <cstdio>

struct Item {
    int a = 1;
    int extra = 7;
    int get() { return a; }
};

void f() { std::printf("%d ", Item{}.get()); }
```

`second.cpp`

```cpp
#include <cstdio>

struct Item {
    int b = 0;
    int a = 2;
    int get() { return a; }
};

void f();

int main() {
    f();
    std::printf("%d\n", Item{}.get());
}
```

```sh
clang++ -O0 second.cpp first.cpp -o out && ./out
clang++ -O0 first.cpp second.cpp -o out && ./out
```

```text
$ clang++ -O0 second.cpp first.cpp -o out && ./out
7 2
$ clang++ -O0 first.cpp second.cpp -o out && ./out
1 0
```

Дві різні `Item` в різних файлах: невизначена поведінка без жодного слова. Захист — безіменний простір для всього місцевого.

## 3. Порядок `#include`

Свій заголовок — **першим**: якщо йому чогось бракує, він не збереться сам, і це видно одразу. Далі стандартні, потім чужі.

Вмикайте те, що вживаєте: `<string>` може «випадково» прийти з `<iostream>` в одному компіляторі й не прийти в іншому.

Випереджувальне оголошення (`class Window;`) досить для `Window*`, `Window&` і підпису функції. Потрібне для кіл і для швидкості збирання.

## 4. PIMPL

`player.hpp`

```cpp
#pragma once

#include <memory>
#include <string>

class Player {
public:
    explicit Player(std::string name);
    ~Player();
    Player(Player&&) noexcept;
    Player& operator=(Player&&) noexcept;
    std::string info() const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
```

`player.cpp`

```cpp
#include "player.hpp"

#include <vector>

struct Player::Impl {
    std::string name;
    std::vector<int> scores{1, 2, 3};
};

Player::Player(std::string name) : impl_(std::make_unique<Impl>(std::move(name))) {}
Player::~Player() = default;
Player::Player(Player&&) noexcept = default;
Player& Player::operator=(Player&&) noexcept = default;

std::string Player::info() const { return impl_->name + " " + std::to_string(impl_->scores.size()); }
```

```cpp
#include "player.hpp"

#include <print>

int main() { std::println("{} {}", Player("Ann").info(), sizeof(Player)); }
```

```text
▶ Ann 3 8
```

Поля сховано: зміна `Impl` перезбирає один файл, а розмір `Player` сталий назавжди. `~Player() = default` — у `.cpp`, бо тільки там `Impl` повний.

## 5. Модулі

```cpp
export module geometry;

import std;

export namespace geo {
double square(double x) { return x * x; }
}

double helper() { return 1; }
```

```cpp
import geometry;
import std;

int main() { std::println("{}", geo::square(3)); }
```

| | Заголовок | Модуль |
|---|---|---|
| обробка | текст щоразу | розібрано раз |
| макроси | витікають | ні |
| порядок | важливий | неважливий |
| приватне | видно всім | лише `export` |

Стандарт 2020 року, а підтримка в системах збирання дозріває й досі. Модуль мусить бути зібраний **раніше** за тих, хто його імпортує, тому потрібні свіжі CMake, Ninja і компілятор. Нині: заголовки — безпечний вибір, модулі — для нового проєкту під власним контролем.

`math.cppm`

```cpp
export module math;

export int twice(int x) { return x * 2; }

int hidden() { return 1; }
```

`use.cpp`

```cpp
import math;

int main() { return twice(21); }
```

Та сама ідея найменшими засобами, clang із LLVM:

```sh
clang++ -std=c++23 math.cppm --precompile -o math.pcm && clang++ -std=c++23 -fprebuilt-module-path=. use.cpp math.pcm -o use && ./use; echo "code $?"
```

```text
code 42
```

## 6. Повільне збирання

1. Менше `#include` у заголовках; випереджувальні оголошення.
2. Важкі шаблони — `extern template`.
3. Попередньо зібраний заголовок (PCH), `ccache`.
4. Лінкер `lld` або `mold`.
5. `-ftime-trace` (clang) покаже, на що пішов час.

## Ключовий приклад: стала для всієї програми

**Спосіб 1 — `#define`.** Без типу, псує чужі імена.

**Спосіб 2 — `extern const` у заголовку + визначення в `.cpp`.** Одна адреса, але компілятор значення не бачить.

**Спосіб 3 — `inline constexpr` у заголовку.** Одна адреса й значення відоме.

`limits.hpp`

```cpp
#pragma once

#define MAX_USERS 100
extern const int max_rooms;
inline constexpr int max_size = 300;
```

`limits.cpp`

```cpp
#include "limits.hpp"

const int max_rooms = 200;
```

```cpp
#include "limits.hpp"

#include <array>
#include <print>

int main() {
    std::array<char, max_size> buffer{};
    std::println("{} {} {}", MAX_USERS, max_rooms, buffer.size());
}
```

```text
▶ 100 200 300
```

**Урок:** `inline` — слово про лінкер, а не про швидкість: «однакових копій може бути багато, візьми одну».

## Кілька способів зрозуміти

- **Меню й кухня.** Заголовок — меню. Замовити можна, не знаючи рецепта; страви в кухні немає — скаже лінкер.
- **Копіювання.** `#include` — буквально вставити текст. Усе дивне пояснюється цим.
- **Паспорт.** Дві людини з одним паспортом (ім'ям) — помилка; дві копії того самого — `inline`.

## Передбачте

1. `static int counter;` у заголовку, що його вставили три файли?

*Міркування:* три різні лічильники. Один — `inline int counter;`.

2. Визначення методу всередині класу — `inline`?

*Міркування:* так, саме тому клас можна вставляти в кілька файлів.

3. `vtable for Shape` — undefined symbol. Що забуто?

*Міркування:* визначити віртуальну функцію, найчастіше — деструктор. Таблиця потрапляє туди, де визначено першу невбудовану віртуальну.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Функція в заголовку без `inline` | `duplicate symbol` | `inline` або `.cpp` |
| Два класи `Helper` у різних `.cpp` | невизначена поведінка | безіменний простір |
| Коло з `#include` | «unknown type» | випереджувальне оголошення |
| Різні прапорці для різних файлів | різний розмір структур | однакові для всіх |
| `using namespace std;` у заголовку | зіткнення | ніколи |

## Шпаргалка

- `undefined symbol` — немає визначення; `duplicate symbol` — двоє.
- `nm -C file.o`, `c++filt` — подивитися імена.
- `inline constexpr` — стала в заголовку.
- Місцеве — безіменний простір.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Де має бути: а) шаблон; б) метод на 40 рядків; в) метод доступу в один рядок; г) допоміжна функція одного `.cpp`; ґ) стала?

### Рівень 2. Знайти

**2.** `a.hpp` вмикає `b.hpp`, а `b.hpp` — `a.hpp`; у класів `A` і `B` поля `B* b;` та `A* a;`. Чому не збирається і як виправити?

### Рівень 3. Написати

**3.** Перевірте, що заголовок самодостатній: збирається сам. В `other.hpp` лише рядок `std::string broken();`.

### Рівень 4. Глибше

**4.** Чому `inline`-функція, визначена по-різному у двох файлах, гірша за `duplicate symbol`?

### Відповіді

1. Заголовок; `.cpp`; у класі в заголовку; безіменний простір у `.cpp`; `inline constexpr` у заголовку.

2. `#pragma once` розриває коло, і один клас стає невідомим для другого. Для вказівника досить `class B;` замість `#include`. Повний заголовок — лише в `.cpp`. Якщо поля — значення, коло неможливе в принципі: розмір був би нескінченним.

3. Один з розв'язків:

   ```sh
   for f in point.hpp other.hpp; do clang++ -std=c++23 -fsyntax-only -x c++ $f 2>/dev/null && echo "$f ok" || echo "$f needs an include"; done
   ```

   ```text
   point.hpp ok
   other.hpp needs an include
   ```
   Такий крок легко додати в CI.

4. Лінкер вважає всі копії однаковими й лишає будь-яку. Поведінка залежить від порядку файлів, рівня оптимізації (вбудовану копію вже не замінити) і версії. Помилки не буде. Частково допомагає `-Wl,-warn-odr` з LTO в gcc та перевірка ODR в AddressSanitizer для глобальних змінних.
