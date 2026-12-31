# C++ — зміст

Курс C++ від першої програми до моделі пам'яті, співпрограм, ABI та двох проєктів: 38 нотаток і 192 задач із відповідями. Мова подана сучасною (C++20/23): володіння в типах, значення замість вказівників, помилки як значення. У кожній нотатці — пояснення, ключовий приклад, розв'язаний кількома способами, розділ «Кілька способів зрозуміти», передбачення з міркуваннями, таблиця типових помилок і шпаргалка.

Як читати приклади: під блоком коду стоїть блок результатів.

- `▶` — що програма надрукувала;
- `⚠ рядок N` — попередження компілятора;
- `✗ рядок N` — помилка компіляції (у таких прикладах її показано навмисно);
- `💥 рядок N` — програму зупинив санітайзер або вона впала;
- `↩ код виходу` — ненульовий код завершення.

Ім'я файлу над блоком — для прикладів із кількох файлів. У командах shell `$` позначає команду, якщо їх кілька.

Приклади зібрано на macOS, ARM64:

```bash
clang++ -std=c++23 -Wall -Wextra -g -fsanitize=address,undefined main.cpp -o main
```

Кілька можливостей C++23, як-от `std::generator` чи `views::enumerate`, є в GCC (libstdc++), але ще не в libc++; там приклад зібрано `g++-15`, і в тексті про це сказано. Нотаткам 24, 27, 32 і 37 потрібні CMake, Ninja, GoogleTest і Google Benchmark.

## 1. Основи

| Тема | Нотатка | Спирається на |
|---|---|---|
| Огляд мови: чим C++ відрізняється від C, збирання, стандарти, нульова ціна абстракцій | [01-cpp-overview.md](01-cpp-overview.md) | — |
| `main` і життя програми: аргументи, коди завершення, статичні об'єкти, порядок знищення | [02-main-and-program-lifetime.md](02-main-and-program-lifetime.md) | 01 |
| Типи й ініціалізація: цілі, дробові, `auto`, фігурні дужки, перетворення, `enum class` | [03-types-and-initialization.md](03-types-and-initialization.md) | 01 |
| Посилання, вказівники, `const`: псевдоніми, висячі посилання, що й коли не змінюється | [04-references-pointers-and-const.md](04-references-pointers-and-const.md) | 03 |
| Функції й перевантаження: передача параметрів, вибір перевантаження, повернення значень | [05-functions-and-overloading.md](05-functions-and-overloading.md) | 04 |
| Рядки й форматування: `string`, `string_view`, `format`, `from_chars`, Unicode | [06-cpp-strings-and-formatting.md](06-cpp-strings-and-formatting.md) | 04, 05 |

## 2. Контейнери й алгоритми

| Тема | Нотатка | Спирається на |
|---|---|---|
| `vector` та послідовні: місткість, недійсні ітератори, `array`, `deque`, `span` | [07-vector-and-sequence-containers.md](07-vector-and-sequence-containers.md) | 04 |
| Словники й множини: дерево, хеш, свій хеш, `flat_map` | [08-maps-sets-and-hashing.md](08-maps-sets-and-hashing.md) | 07 |
| Ітератори й алгоритми: категорії, `sort`, пошук, `erase_if`, проєкції | [09-iterators-and-algorithms.md](09-iterators-and-algorithms.md) | 07 |
| Лямбди: захоплення, функтори, `std::function`, висячі захоплення | [10-lambdas-and-function-objects.md](10-lambdas-and-function-objects.md) | 05, 09 |

## 3. Класи й володіння

| Тема | Нотатка | Спирається на |
|---|---|---|
| Класи: інваріант, конструктори, `const`-методи, `static`, `friend` | [11-cpp-classes.md](11-cpp-classes.md) | 05 |
| RAII і правило нуля: ресурс у деструкторі, правила трьох, п'яти, нуля | [12-raii-and-rule-of-zero.md](12-raii-and-rule-of-zero.md) | 11 |
| Переміщення: lvalue і rvalue, `std::move`, `noexcept`, усунення копій | [13-move-semantics.md](13-move-semantics.md) | 12 |
| Розумні вказівники: `unique_ptr`, `shared_ptr`, `weak_ptr`, цикли, володіння | [14-smart-pointers.md](14-smart-pointers.md) | 12, 13 |
| Успадкування: `virtual`, таблиця, зрізання, інтерфейси, коли не треба | [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md) | 11, 14 |
| Перевантаження операторів: `<=>`, арифметика, `operator()`, літерали | [16-operator-overloading.md](16-operator-overloading.md) | 11 |
| Винятки: розмотування, гарантії безпеки, `noexcept` | [17-cpp-exceptions-and-safety.md](17-cpp-exceptions-and-safety.md) | 12 |
| `optional`, `variant`, `expected`: відсутність, один із кількох, помилка як значення | [18-optional-variant-and-expected.md](18-optional-variant-and-expected.md) | 14, 17 |

## 4. Узагальнене програмування

| Тема | Нотатка | Спирається на |
|---|---|---|
| Шаблони: виведення, спеціалізація, параметри-значення, інстанціювання | [19-templates.md](19-templates.md) | 05, 11 |
| Пакети й пересилання: згортки, універсальні посилання, `emplace` | [20-variadics-and-perfect-forwarding.md](20-variadics-and-perfect-forwarding.md) | 13, 19 |
| Концепти: `requires`, власні концепти, вибір перевантаження | [21-concepts.md](21-concepts.md) | 19 |
| Під час компіляції: `constexpr`, `consteval`, таблиці, `if constexpr` | [22-constexpr-and-compile-time.md](22-constexpr-and-compile-time.md) | 19 |

## 5. Великий проєкт

| Тема | Нотатка | Спирається на |
|---|---|---|
| Заголовки й модулі: ODR, `inline`, PIMPL, простори імен, модулі | [23-headers-modules-and-linkage.md](23-headers-modules-and-linkage.md) | 02, 11 |
| CMake: цілі, `PUBLIC` і `PRIVATE`, залежності, пресети, clang-tidy | [24-cmake-and-dependencies.md](24-cmake-and-dependencies.md) | 23 |
| Невизначена поведінка: час життя, висяче, ASan, UBSan, TSan | [25-cpp-undefined-behavior-and-sanitizers.md](25-cpp-undefined-behavior-and-sanitizers.md) | 04, 14 |

## 6. Пам'ять, швидкість, паралельність

| Тема | Нотатка | Спирається на |
|---|---|---|
| Пам'ять: розкладка, вирівнювання, `pmr`, арени, розміщувальний `new` | [26-allocators-and-memory-layout.md](26-allocators-and-memory-layout.md) | 12, 25 |
| Швидкодія: вимірювання, кеш, вбудовування, векторизація, Google Benchmark | [27-cpp-performance.md](27-cpp-performance.md) | 07, 26 |
| Потоки: `jthread`, м'ютекси, умовні змінні, `future`, пул | [28-cpp-threads-and-synchronization.md](28-cpp-threads-and-synchronization.md) | 12, 17 |
| Атоміки й модель пам'яті: acquire і release, CAS, черга без замків, хибне спільне | [29-atomics-and-memory-model.md](29-atomics-and-memory-model.md) | 28 |

## 7. Сучасні засоби й майстерність

| Тема | Нотатка | Спирається на |
|---|---|---|
| Діапазони: ліниві види, конвеєри, власний вид, висячі | [30-ranges-and-views.md](30-ranges-and-views.md) | 09, 21 |
| Співпрограми: генератор, `co_await`, цикл подій, свій `Task` | [31-cpp-coroutines.md](31-cpp-coroutines.md) | 28, 30 |
| Тести й налагодження: GoogleTest, властивості, фазинг, lldb, покриття | [32-cpp-testing-and-debugging.md](32-cpp-testing-and-debugging.md) | 24, 25 |
| Стирання типу: п'ять видів поліморфізму, власна `function`, `function_ref` | [33-type-erasure-and-polymorphism.md](33-type-erasure-and-polymorphism.md) | 15, 18, 21 |
| Файли, час, випадковість: `filesystem`, `chrono`, календар, `mt19937` | [34-files-time-and-random.md](34-files-time-and-random.md) | 06, 17 |
| Ідіоми й сучасний стиль: сильні типи, стратегії, композиція, осучаснення | [35-cpp-design-idioms.md](35-cpp-design-idioms.md) | 12, 33 |
| ABI та мости: імена, сумісність, межа на C, виклик із Python | [36-cpp-abi-and-interop.md](36-cpp-abi-and-interop.md) | 15, 23 |

## 8. Проєкти

| Тема | Нотатка | Спирається на |
|---|---|---|
| **Проєкт**: бібліотека JSON: розбирач, дерево на `variant`, помилки з місцем, тести | [37-project-json-library.md](37-project-json-library.md) | 06, 18, 32 |
| **Проєкт**: паралельний пошук: канал, робітники, скасування, командний рядок | [38-project-parallel-search.md](38-project-parallel-search.md) | 28, 34 |

## Якою дорогою йти

- **Вивчити мову:** 01–18 поспіль, потім 19, 23, 25, 32.
- **Прийшли з C:** 01, 04, 06, 07, 11–14, 17, 18, 35.
- **Прийшли з JavaScript чи Python:** 01–07 повільно, далі 12–14 і 25: володіння й час життя — головна новина.
- **Швидкодія:** 07, 13, 26–29.
- **Бібліотеки:** 19–24, 33, 35, 36.
- **Співбесіда:** 04, 07, 08, 12–15, 17, 19, 25, 28, 29.
- **Перевірити себе:** напишіть 37 і 38 самі, а тоді звірте.

## Пов'язане

[[C — зміст]], [[Python — зміст]], [[WebAssembly — зміст]], [[ARM64 — зміст]].
