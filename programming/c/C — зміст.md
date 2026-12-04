# C — зміст

Курс мови C від першої програми до проєктів з кількох файлів і бібліотек. Кожна нотатка містить детальне пояснення, розділ «Кілька способів зрозуміти» з ключовим прикладом, таблицю типових помилок, шпаргалку і 50 задач з відповідями.

Як читати приклади: під блоком коду стоїть блок результатів.

- `▶` — що програма надрукувала;
- `⚠ рядок N` — попередження компілятора в рядку N блоку;
- `✗ рядок N` — помилка компіляції;
- `💥` — помилка, яку під час виконання впіймав санітайзер (`-fsanitize=address,undefined`), або сигнал, яким програму зупинено;
- `↩ код виходу` — ненульовий код завершення програми.

Для команд shell блок результатів містить їхній вивід, а `$` позначає команду, якщо їх кілька. Приклади зібрано з `clang -std=c17 -Wall -Wextra -pedantic` на 64-бітному macOS (ARM64); там, де поведінка Linux або GCC відрізняється, це сказано поряд. Задачі «Напишіть…» мають один з можливих розв'язків, перевірений тестом.

Рекомендований порядок — згори вниз.

## 1. Основи мови

| Тема | Нотатка | Спирається на |
|---|---|---|
| Огляд мови, перша програма, `main`, коди виходу, невизначена поведінка | [c.md](c.md) | — |
| Етапи збірки, об'єктні файли і символи, прапорці, санітайзери, налагоджувач | [compilation-and-toolchain.md](compilation-and-toolchain.md) | c |
| Типи даних, розміри і межі, переповнення, дробові числа, неявні перетворення | [data-types.md](data-types.md) | c |
| Оператори, пріоритет, біти, порядок обчислення | [operators-and-expressions.md](operators-and-expressions.md) | data-types |
| `if`, `switch`, цикли, `break`/`continue`, `goto` | [control-flow.md](control-flow.md) | operators |
| Функції: прототипи, передача за значенням, рекурсія, змінна кількість аргументів | [functions.md](functions.md) | control-flow |

## 2. Пам'ять і дані

| Тема | Нотатка | Спирається на |
|---|---|---|
| **Вказівники**: адреси, `&`/`*`, `NULL`, арифметика, `void *`, `const`, `T **` | [pointers.md](pointers.md) | functions |
| Масиви, розпад до вказівника, багатовимірні масиви, VLA | [arrays.md](arrays.md) | pointers |
| Рядки, `<string.h>`, безпечне копіювання, перетворення в числа | [strings.md](strings.md) | arrays |
| Динамічна пам'ять: `malloc`/`free`, володіння, витоки, масив, що росте | [dynamic-memory.md](dynamic-memory.md) | pointers, arrays |
| Структури, вирівнювання, `union`, `enum`, `typedef`, непрозорі типи | [structs-unions-enums.md](structs-unions-enums.md) | pointers, dynamic-memory |
| Вказівники на функції, колбеки, читання складних оголошень | [function-pointers-and-declarations.md](function-pointers-and-declarations.md) | pointers, structs |

## 3. Програми з кількох файлів

| Тема | Нотатка | Спирається на |
|---|---|---|
| Препроцесор: макроси, умовна компіляція, `assert`, X-макроси, `_Generic` | [preprocessor.md](preprocessor.md) | compilation-and-toolchain |
| Область видимості, час життя, зв'язування, `static` і `extern` | [scope-lifetime-linkage.md](scope-lifetime-linkage.md) | functions |
| **Заголовкові файли і програми з кількох файлів**: що в `.h`, стражі, модулі, збірка | [header-files-and-multi-file-programs.md](header-files-and-multi-file-programs.md) | preprocessor, scope-lifetime-linkage |
| Makefile, статичні й динамічні бібліотеки, порядок компонування, CMake | [makefiles-and-libraries.md](makefiles-and-libraries.md) | header-files |

## 4. Введення-виведення

| Тема | Нотатка | Спирається на |
|---|---|---|
| `printf`/`scanf`, `fgets`, файли, двійкові дані, буферизація, перенаправлення | [input-output.md](input-output.md) | strings, structs |

## Мінімальний набір команд

```sh
clang -std=c17 -Wall -Wextra -pedantic -g -fsanitize=address,undefined main.c -o main
clang -std=c17 -Wall -Wextra -I include -c src/module.c -o build/module.o
clang build/*.o -o build/app -lm
```
