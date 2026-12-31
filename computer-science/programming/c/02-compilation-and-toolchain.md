# C: компіляція, компонування і інструменти

Команда `clang main.c -o main` виглядає як одна дія, але всередині відбуваються чотири окремі етапи: препроцесор, компіляція, асемблювання і компонування. Кожен етап має свої помилки, і щоб їх розуміти (а також щоб будувати програми з багатьох файлів), треба знати, що робить кожен етап і що він передає наступному. Ця нотатка — про ці етапи, об'єктні файли і символи, прапорці компілятора, попередження, санітайзери, оптимізації і налагоджувач.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [01-c-overview.md](01-c-overview.md), [13-preprocessor.md](13-preprocessor.md), [15-header-files-and-multi-file-programs.md](15-header-files-and-multi-file-programs.md), [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення. Для команд shell блок результатів містить їхній вивід; `$` позначає команду, якщо їх кілька.

---

## 1. Чотири етапи

```text
main.c ──препроцесор──▶ main.i ──компілятор──▶ main.s ──асемблер──▶ main.o ──компонувальник──▶ main
         (-E)                     (-S)                    (-c)                 (+ libc, інші .o)
```

| Етап | Вхід → вихід | Що робить | Прапорець «зупинитись тут» |
|---|---|---|---|
| Препроцесор | `.c` → `.i` | виконує `#include`, `#define`, `#if`, видаляє коментарі | `-E` |
| Компіляція | `.i` → `.s` | синтаксис, типи, оптимізація, генерація асемблера | `-S` |
| Асемблювання | `.s` → `.o` | асемблер у машинний код; об'єктний файл із символами | `-c` |
| Компонування | `.o` + бібліотеки → виконуваний файл | з'єднує об'єктні файли, розв'язує посилання на символи | — |

Кожен файл `.c` обробляється окремо — це **одиниця трансляції** (translation unit): файл `.c` разом з усім, що в нього вставив препроцесор. Компілятор нічого не знає про інші `.c`; зв'язує їх лише компонувальник.

Розгляньмо на маленькому прикладі.

Файл `util.h`:

```c
#define SQUARE(x) ((x) * (x))
int twice(int x);
```

Файл `main.c`:

```c
#include "util.h"

int main(void) {
    return twice(SQUARE(3));
}
```

Файл `util.c`:

```c
#include "util.h"

int twice(int x) {
    return 2 * x;
}
```

### 1.1. Препроцесор: `-E`

```sh
clang -E -P main.c
```

```text

int twice(int x);

int main(void) {
    return twice(((3) * (3)));
}
```

`#include "util.h"` замінився вмістом файлу, `SQUARE(3)` — текстом `((3) * (3))`. Рядок `#define` зник: макроси існують лише для препроцесора. `-P` прибирає службові рядки `# 1 "main.c"`, якими препроцесор позначає, з якого файлу прийшов текст (за ними компілятор показує правильні номери рядків у помилках). Препроцесор не знає C — він працює з текстом і токенами; деталі в [13-preprocessor.md](13-preprocessor.md).

### 1.2. Компіляція: `-S`

```sh
clang -O1 -S main.c -o - | grep -E '^_|^\s+(bl|mov|b|ret)\s'
```

```text
_main:                                  ; @main
	mov	w0, #9                          ; =0x9
	b	_twice
```

Компілятор перевірив типи, обчислив `((3)*(3))` = 9 на етапі компіляції (constant folding) і згенерував перехід до `twice`. Зазвичай виклик — це `bl` (branch with link), але тут результат `twice` одразу стає результатом `main`, тому компілятор зробив хвостовий виклик — простий перехід `b _twice`. Самої `twice` у цьому файлі немає — компілятор довіряє оголошенню з `util.h` і залишає посилання на символ `_twice` нерозв'язаним.

### 1.3. Асемблювання: `-c` і символи

```sh
clang -c main.c util.c
nm main.o
nm util.o
```

```text
$ clang -c main.c util.c
$ nm main.o
0000000000000000 T _main
                 U _twice
0000000000000000 t ltmp0
0000000000000028 s ltmp1
$ nm util.o
0000000000000000 T _twice
0000000000000000 t ltmp0
0000000000000020 s ltmp1
```

`-c` дає об'єктні файли `.o`: машинний код плюс **таблиця символів**. `nm` показує символи:

- `T` — символ визначений у секції коду (text) цього файлу;
- `U` — undefined: файл використовує символ, але не визначає його;
- `D`/`d` — ініціалізовані дані, `B`/`b` — неініціалізовані (BSS), `S` — інші секції (на macOS глобальні змінні часто позначені `S`);
- мала літера — локальний символ (`static`), велика — глобальний;
- `ltmp0`, `ltmp1` — службові мітки асемблера, на них можна не зважати.

На macOS до кожного імені C додається підкреслення (`main` → `_main`); на Linux його немає.

### 1.4. Компонування

```sh
clang main.o util.o -o app
./app; echo "exit code: $?"
```

```text
$ clang main.o util.o -o app
$ ./app; echo "exit code: $?"
exit code: 18
```

Компонувальник (`ld`) з'єднав `main.o` і `util.o`, знайшов для `U _twice` визначення `T _twice`, додав стартовий код і бібліотеку C (`libc` — там живуть `printf`, `malloc` тощо) і записав виконуваний файл. Програма повернула `twice(9)` = 18.

Якщо визначення немає — помилка компонування, а не компіляції:

```sh
clang main.c -o app
```

```text
Undefined symbols for architecture arm64:
  "_twice", referenced from:
      _main in main.o
ld: symbol(s) not found for architecture arm64
clang: error: linker command failed with exit code 1 (use -v to see invocation)
↩ код виходу: 1
```

На Linux ця сама помилка звучить як `undefined reference to 'twice'`. Компіляція `main.c` пройшла успішно; збій стався, коли компонувальник не знайшов символ.

Якщо визначень два — теж помилка компонування:

Файл `dup.c`:

```c
int twice(int x) {
    return x + x;
}
```

```sh
clang main.c util.c dup.c -o app
```

```text
duplicate symbol '_twice' in:
    dup.o
    util.o
ld: 1 duplicate symbols
clang: error: linker command failed with exit code 1 (use -v to see invocation)
↩ код виходу: 1
```

### 1.5. Чому це важливо

| Повідомлення | Етап | Типова причина |
|---|---|---|
| `fatal error: 'x.h' file not found` | препроцесор | неправильний шлях або немає `-I` |
| `use of undeclared identifier`, `incompatible types` | компіляція | помилка в коді, немає `#include` |
| `Undefined symbols` / `undefined reference` | компонування | не передано `.c`/`.o` або бібліотеку (`-lm`), ім'я написано з помилкою, функція `static` |
| `duplicate symbol` / `multiple definition` | компонування | визначення (а не оголошення) в заголовку, однакові імена в двох файлах |

Стадії можна дивитись прапорцем `-v` (показує всі виклики) або `-save-temps` (зберігає `.i`, `.s`, `.o`).

## 2. Окрема компіляція

Навіщо розбивати збірку на `-c` і компонування? Якщо в проєкті 500 файлів і змінився один, перекомпілювати треба лише його `.o`, а потім перекомпонувати. Це робить `make` (див. [16-makefiles-and-libraries.md](16-makefiles-and-libraries.md)).

```sh
clang -c main.c
clang -c util.c
clang main.o util.o -o app
```

Змінився `util.c` → лише `clang -c util.c` і компонування. Змінився `util.h` → перекомпілювати всі `.c`, які його включають.

## 3. Прапорці компілятора

| Прапорець | Значення |
|---|---|
| `-o FILE` | ім'я результату |
| `-c`, `-S`, `-E` | зупинитись після асемблювання / компіляції / препроцесора |
| `-std=c17`, `-std=c23`, `-std=gnu17` | стандарт мови (`gnu*` — з розширеннями GCC) |
| `-Wall -Wextra` | основні попередження |
| `-Wpedantic` (`-pedantic`) | попередження про відхилення від стандарту |
| `-Werror` | попередження стають помилками |
| `-Wconversion`, `-Wshadow`, `-Wformat=2`, `-Wstrict-prototypes` | корисні додаткові попередження |
| `-O0`, `-O1`, `-O2`, `-O3`, `-Os` | рівень оптимізації (за замовчуванням `-O0`) |
| `-g` | налагоджувальна інформація для `lldb`/`gdb` |
| `-DNAME`, `-DNAME=VAL` | визначити макрос (як `#define`) |
| `-UNAME` | скасувати макрос |
| `-I DIR` | шукати заголовки `#include "…"`/`<…>` також у DIR |
| `-L DIR` | шукати бібліотеки в DIR |
| `-lNAME` | компонувати з бібліотекою `libNAME` (`-lm` — математика) |
| `-fsanitize=address,undefined` | санітайзери |
| `-MMD -MP` | згенерувати файли залежностей `.d` для `make` |

```c
#include <stdio.h>

#ifndef LEVEL
#define LEVEL 1
#endif

int main(void) {
    printf("level %d\n", LEVEL);
#ifdef VERBOSE
    printf("verbose\n");
#endif
    return 0;
}
```

```text
▶ level 3
▶ verbose
```

Це зібрано з `-DLEVEL=3 -DVERBOSE`: значення прийшли з командного рядка. Так передають налаштування збірки (режим налагодження, версію, платформу).

## 4. Попередження — ваш перший інструмент

Компілятор C пропускає багато підозрілого коду мовчки, якщо попередження не ввімкнено. Без прапорців:

```c
#include <stdio.h>

int main(void) {
    int x;
    unsigned n = 3;
    int k = -1;
    if (k < n) printf("less\n");
    else printf("not less\n");
    if (x = 5) printf("x is %d\n", x);
    return 0;
}
```

```text
▶ not less
▶ x is 5
```

`-w` вимикає всі попередження: програма компілюється, але має дві помилки. З `-Wall -Wextra`:

```c
#include <stdio.h>

int main(void) {
    int x;
    unsigned n = 3;
    int k = -1;
    if (k < n) printf("less\n");
    else printf("not less\n");
    if (x = 5) printf("x is %d\n", x);
    return 0;
}
```

```text
⚠ рядок 9: using the result of an assignment as a condition without parentheses [-Wparentheses]
⚠ рядок 7: comparison of integers of different signs: 'int' and 'unsigned int' [-Wsign-compare]
▶ not less
▶ x is 5
```

1. `k < n`: `int` порівнюється з `unsigned`, тому `-1` перетворюється на `4294967295`, і умова хибна. Пояснення — в [03-data-types.md](03-data-types.md).
2. `if (x = 5)` — присвоєння замість порівняння. Якщо так задумано, пишуть подвійні дужки `if ((x = 5))`.

`-Wconversion` ловить неявні звуження, яких `-Wall` не бачить:

```c
#include <stdio.h>

int main(void) {
    double d = 3.9;
    int i = d;
    long big = 5000000000;
    int small = big;
    unsigned char c = 300;
    printf("%d %d %d\n", i, small, c);
    return 0;
}
```

```text
⚠ рядок 5: implicit conversion turns floating-point number into integer: 'double' to 'int' [-Wfloat-conversion]
⚠ рядок 7: implicit conversion loses integer precision: 'long' to 'int' [-Wshorten-64-to-32]
⚠ рядок 8: implicit conversion from 'int' to 'unsigned char' changes value from 300 to 44 [-Wconstant-conversion]
▶ 3 705032704 44
```

Рекомендований набір для власних проєктів: `-Wall -Wextra -Wpedantic -Wshadow -Wconversion -Wstrict-prototypes`, а в CI ще `-Werror`.

## 5. Санітайзери

Санітайзер — це інструментування коду: компілятор вставляє перевірки, які під час виконання ловлять помилки і друкують звіт з номером рядка.

| Санітайзер | Прапорець | Що ловить |
|---|---|---|
| AddressSanitizer (ASan) | `-fsanitize=address` | вихід за межі (стек, купа, глобальні), use-after-free, double free, use-after-return |
| UndefinedBehaviorSanitizer (UBSan) | `-fsanitize=undefined` | переповнення знакових, ділення на 0, некоректні зсуви, вирівнювання, `NULL` |
| LeakSanitizer (LSan) | у складі ASan на Linux | витоки пам'яті |
| ThreadSanitizer (TSan) | `-fsanitize=thread` | гонки даних між потоками |
| MemorySanitizer (MSan) | `-fsanitize=memory` (лише clang, Linux) | читання неініціалізованої пам'яті |

ASan і TSan не можна поєднувати. Санітайзери сповільнюють програму в 2–3 рази, тому вмикають їх для тестів, а не для релізу.

```c
#include <stdlib.h>
#include <stdio.h>

int main(void) {
    int *a = malloc(3 * sizeof *a);
    a[0] = 1;
    free(a);
    printf("%d\n", a[0]);
    return 0;
}
```

```text
💥 рядок 8: AddressSanitizer: heap-use-after-free
```

```c
#include <stdio.h>

int div_by(int a, int b) {
    return a / b;
}

int main(void) {
    int shift = 40;
    printf("%d\n", 1 << shift);
    printf("%d\n", div_by(1, 0));
    return 0;
}
```

```text
▶ 256
▶ 0
💥 рядок 9: runtime error: shift exponent 40 is too large for 32-bit type 'int'
💥 рядок 4: runtime error: division by zero
```

UBSan за замовчуванням продовжує роботу після звіту, тому видно обидві проблеми і навіть вивід. Щоб зупинятись на першій, додають `-fno-sanitize-recover=undefined`.

## 6. Оптимізації

| Рівень | Що відбувається |
|---|---|
| `-O0` | без оптимізацій: кожна змінна в пам'яті, код відповідає тексту рядок у рядок; найкраще для налагодження |
| `-O1` | базові оптимізації, швидка компіляція |
| `-O2` | майже всі оптимізації без збільшення розміру; стандарт для релізу |
| `-O3` | агресивніше: векторизація, розгортання циклів |
| `-Os`, `-Oz` | оптимізація розміру |

Оптимізатор може переписати код до невпізнання, зберігаючи **спостережувану поведінку** (вивід, звернення до `volatile`, виклики бібліотеки). Наприклад, цикл суми clang замінює формулою:

Файл `sum.c`:

```c
unsigned sum(unsigned n) {
    unsigned s = 0;
    for (unsigned i = 0; i < n; i++) s += i;
    return s;
}
```

```sh
clang -O2 -S sum.c -o - | grep -vE '^\s*[.;]|^l|^$' | sed -E 's/ *;.*//'
```

```text
_sum:
	sub	w8, w0, #1
	sub	w9, w0, #2
	umull	x9, w8, w9
	lsr	x9, x9, #1
	add	w8, w8, w9
	cmp	w0, #0
	csel	w0, wzr, w8, eq
	ret
```

У коді з `-O2` немає жодного переходу — циклу немає. Компілятор обчислює `(n−1) + (n−1)(n−2)/2`, тобто n·(n−1)/2, інструкціями `sub`, `umull` (множення), `lsr` (зсув — ділення на 2), а `csel` повертає 0 при `n == 0`. З `-O0` той самий файл дає понад 20 інструкцій із чотирма мітками циклу, і кожна змінна живе в стеку. Саме тому програма з UB може поводитись по-різному на `-O0` і `-O2`: оптимізатор спирається на правила мови.

## 7. Налагоджувач

`lldb` (macOS, clang) і `gdb` (Linux, GCC) запускають програму під контролем: точки зупинки, крок за кроком, значення змінних, стек викликів. Програму збирають з `-g -O0`.

| Дія | lldb | gdb |
|---|---|---|
| запустити | `run` (`r`) | `run` |
| точка зупинки на функції / рядку | `b main`, `b file.c:12` | `break main`, `break file.c:12` |
| наступний рядок (без входу у функції) | `next` (`n`) | `next` |
| увійти у функцію | `step` (`s`) | `step` |
| продовжити | `continue` (`c`) | `continue` |
| надрукувати змінну | `p x`, `p *ptr`, `p arr` | `print x` |
| стек викликів | `bt` | `bt` |
| перейти на кадр | `frame select 1` | `frame 1` |
| змінні кадру | `frame variable` | `info locals` |
| спостерігати зміну | `watch set var x` | `watch x` |

Файл `crash.c`:

```c
#include <stdio.h>

int get(int *p) {
    return *p;
}

int main(void) {
    int *p = NULL;
    printf("%d\n", get(p));
    return 0;
}
```

```sh
clang -g -O0 crash.c -o crash
lldb --batch -o run -k bt ./crash > log.txt 2>&1
grep -m1 -o 'stop reason = .*' log.txt
grep -E 'frame #[01]:' log.txt | tail -2 | sed -E 's/0x[0-9a-f]{5,}/ADDR/g; s/^ *\*? *//'
```

```text
$ clang -g -O0 crash.c -o crash
$ lldb --batch -o run -k bt ./crash > log.txt 2>&1
$ grep -m1 -o 'stop reason = .*' log.txt
stop reason = EXC_BAD_ACCESS (code=1, address=0x0)
$ grep -E 'frame #[01]:' log.txt | tail -2 | sed -E 's/0x[0-9a-f]{5,}/ADDR/g; s/^ *\*? *//'
frame #0: ADDR crash`get(p=ADDR) at crash.c:4:12
frame #1: ADDR crash`main at crash.c:9:20
```

Програма впала з `EXC_BAD_ACCESS` (на Linux це `SIGSEGV`, «Segmentation fault») при зверненні за адресою 0, а `bt` показав, що це сталося в `get` у рядку 4, викликаній з `main` у рядку 9.

## 8. Інші корисні інструменти

| Інструмент | Для чого |
|---|---|
| `nm` | символи об'єктного файлу чи бібліотеки |
| `objdump -d` (Linux), `otool -tv` (macOS) | дизасемблювати машинний код |
| `ldd` (Linux), `otool -L` (macOS) | від яких динамічних бібліотек залежить програма |
| `size` | розміри секцій text/data/bss |
| `valgrind` (Linux) | пошук помилок пам'яті і витоків без перекомпіляції |
| `leaks` (macOS) | пошук витоків |
| `clang-format` | автоформатування коду |
| `clang-tidy`, `cppcheck` | статичний аналіз |
| `compile_commands.json` | база команд компіляції для редакторів (clangd) |

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Конвеєр** | чотири станції; кожна приймає файл і віддає файл; помилка зупиняє конвеєр на конкретній станції |
| **Окремі цехи і склад** | кожен `.c` — цех, що виробляє деталь `.o` з «гніздами» (U) і «штирями» (T); компонувальник збирає деталі, вставляючи штирі в гнізда |
| **Обіцянки і виконання** | оголошення в заголовку — обіцянка «десь є функція `twice`»; компілятор вірить обіцянці; компонувальник перевіряє, чи її виконано |
| **Текст → токени → дерево → машинний код** | препроцесор працює з текстом, компілятор будує синтаксичне дерево і перевіряє типи, асемблер кодує інструкції, компонувальник проставляє адреси |

**Ключовий приклад:** чому програма без `-lm` може не скомпонуватись.

Файл `m.c`:

```c
#include <stdio.h>
#include <math.h>

int main(int argc, char *argv[]) {
    (void)argv;
    printf("%.3f\n", sqrt(argc * 2.0));
    return 0;
}
```

```sh
clang m.c -o m -lm
./m
```

```text
$ clang m.c -o m -lm
$ ./m
1.414
```

1. **Конвеєр.** `#include <math.h>` на етапі препроцесора дав оголошення `double sqrt(double);`. Компіляція пройшла. На компонуванні потрібне визначення `sqrt`.
2. **Цехи і склад.** `m.o` має гніздо `U _sqrt`. На Linux (glibc до 2.34) штир `sqrt` лежить в окремій деталі `libm`, і без `-lm` гніздо лишається порожнім: `undefined reference to 'sqrt'`. На macOS математика входить у `libSystem`, тож `-lm` необов'язковий, але не шкодить.
3. **Обіцянки.** Заголовок пообіцяв функцію, але не сказав, де вона; `-lm` — вказівка, де шукати виконання.
4. **Текст і код.** Аргумент `argc * 2.0` невідомий під час компіляції, тому виклик `sqrt` справжній. Якби аргумент був константою, наприклад `sqrt(2.0)`, компілятор міг би обчислити його сам, і помилки компонування не було б навіть без `-lm` — ще одна причина, чому «у мене компонується» нічого не доводить.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Компілювати лише `main.c`, забувши `util.c` | `Undefined symbols` / `undefined reference` | передати всі `.c` або `.o`, або використати `make` |
| Шукати помилку компонування в коді функції | код правильний, бракує файлу чи бібліотеки | розрізняти етапи за текстом повідомлення |
| `-lm` перед файлами: `gcc -lm main.c` | на Linux бібліотека не підхопиться | бібліотеки — після об'єктних файлів |
| Ігнорувати попередження | баги на кшталт `if (x = 5)`, порівняння `int` з `unsigned` | `-Wall -Wextra`, бажано `-Werror` |
| Налагоджувати оптимізовану збірку | змінні «optimized out», рядки стрибають | `-g -O0` для налагодження |
| Розраховувати, що `-O0` і `-O2` поводяться однаково | різна поведінка за UB | прибрати UB, перевірити санітайзерами |
| Писати визначення функції в `.h` | `duplicate symbol`, якщо заголовок включено у два `.c` | у `.h` — оголошення, у `.c` — визначення |

## Шпаргалка

```sh
clang -E -P main.c
clang -S -O2 main.c -o -
clang -c main.c util.c
nm main.o
clang main.o util.o -o app -lm
clang -std=c17 -Wall -Wextra -Wpedantic -g -O0 -fsanitize=address,undefined *.c -o app
lldb ./app
```

- Етапи: препроцесор (`-E`) → компіляція (`-S`) → асемблювання (`-c`) → компонування.
- Один `.c` = одна одиниця трансляції; про інші файли знає лише компонувальник.
- `nm`: `T` — визначено, `U` — потрібне ззовні; велика літера — глобальний, мала — `static`.
- Undefined symbol — бракує визначення; duplicate symbol — визначень більше одного.
- `-D` — макрос, `-I` — шлях заголовків, `-L` — шлях бібліотек, `-l` — бібліотека.

---

## Задачі для закріплення

### Рівень 1. Етапи

**1.** Назвіть чотири етапи збірки, вхід і вихід кожного.

**2.** Який прапорець зупиняє збірку після кожного етапу?

**3.** Що таке одиниця трансляції?

**4.** Що виведе команда?

Файл `a.c`:

```c
#define TWO 2
#define ADD(a, b) a + b
int x = ADD(TWO, 3) * TWO;
```

```sh
clang -E -P a.c
```

**5.** Що виведе команда?

Файл `b.c`:

```c
#ifndef DEBUG
#define DEBUG 0
#endif
#if DEBUG
int mode = 1;
#else
int mode = 2;
#endif
```

```sh
clang -E -P b.c
clang -E -P -DDEBUG=1 b.c
clang -E -P -DDEBUG b.c
```

**6.** Що покаже `nm` для цього файлу?

Файл `c.c`:

```c
int helper(int);
static int secret(void) { return 1; }
int counter = 5;
int api(void) { return helper(secret()) + counter; }
```

```sh
clang -c c.c
nm c.o
```

**7.** Чому на macOS символ функції `main` називається `_main`?

**8.** Скільки разів компілятор обробить `util.h`, якщо його включено в `a.c`, `b.c` і `c.c`, які збираються командою `clang a.c b.c c.c`?

**9.** Що виведе послідовність команд?

Файл `lib.c`:

```c
int add(int a, int b) {
    return a + b;
}
```

Файл `main.c`:

```c
#include <stdio.h>

int add(int a, int b);

int main(void) {
    printf("%d\n", add(2, 3));
    return 0;
}
```

```sh
clang -c lib.c
clang -c main.c
clang main.o lib.o -o app
./app
```

**10.** Що станеться при компонуванні?

Файл `main.c`:

```c
int add(int a, int b);

int main(void) {
    return add(1, 2);
}
```

```sh
clang main.c -o app
```

### Рівень 2. Помилки різних етапів

**11.** На якому етапі виникає кожна помилка: а) `'mylib.h' file not found`; б) `expected ';' after expression`; в) `Undefined symbols … "_foo"`; г) `duplicate symbol '_x'`?

**12.** Що станеться при збірці?

Файл `a.c`:

```c
int value = 1;
```

Файл `b.c`:

```c
int value = 2;

int main(void) {
    return value;
}
```

```sh
clang a.c b.c -o app
```

**13.** Що станеться при збірці і що поверне програма?

Файл `a.c`:

```c
static int value = 1;

int get_a(void) {
    return value;
}
```

Файл `b.c`:

```c
static int value = 2;
int get_a(void);

int main(void) {
    return value * 10 + get_a();
}
```

```sh
clang a.c b.c -o app
./app
```

**14.** Що станеться при компонуванні?

Файл `a.c`:

```c
static int helper(void) {
    return 42;
}
```

Файл `b.c`:

```c
int helper(void);

int main(void) {
    return helper();
}
```

```sh
clang a.c b.c -o app
```

**15.** Що станеться при збірці?

Файл `h.h`:

```c
int square(int x) {
    return x * x;
}
```

Файл `a.c`:

```c
#include "h.h"
int f(void) { return square(2); }
```

Файл `b.c`:

```c
#include "h.h"
int f(void);

int main(void) {
    return square(3) + f();
}
```

```sh
clang a.c b.c -o app
```

**16.** Що станеться при збірці?

Файл `main.c`:

```c
#include "missing.h"

int main(void) {
    return 0;
}
```

```sh
clang main.c -o app
```

**17.** Заголовок лежить у `include/geom.h`, а `main.c` пише `#include "geom.h"`. Яка команда збере програму?

Файл `include/geom.h`:

```c
#define PI_X100 314
```

Файл `main.c`:

```c
#include <stdio.h>
#include "geom.h"

int main(void) {
    printf("%d\n", PI_X100);
    return 0;
}
```

```sh
clang -I include main.c -o app
./app
```

**18.** Програма викликає функцію з іншого файлу без оголошення. Що скаже компілятор у C17 і що станеться далі?

Файл `lib.c`:

```c
double half(double x) {
    return x / 2;
}
```

Файл `main.c`:

```c
#include <stdio.h>

int main(void) {
    printf("%d\n", (int)half(9.0));
    return 0;
}
```

```sh
clang -std=c17 main.c lib.c -o app
```

**19.** Чим помилка компонування відрізняється від помилки компіляції з погляду того, де шукати причину?

**20.** Що буде, якщо оголошення в заголовку не збігається з визначенням, а файл з визначенням заголовок не включає?

Файл `api.h`:

```c
int scale(int x);
```

Файл `api.c`:

```c
double scale(double x) {
    return x * 1.5;
}
```

Файл `main.c`:

```c
#include <stdio.h>
#include "api.h"

int main(void) {
    printf("%d\n", scale(4));
    return 0;
}
```

```sh
clang main.c api.c -o app
./app
```

### Рівень 3. Прапорці і попередження

**21.** Що виведе програма, зібрана з `-DSIZE=10`?

```c
#include <stdio.h>

#ifndef SIZE
#define SIZE 4
#endif

int main(void) {
    int a[SIZE];
    printf("%zu\n", sizeof a / sizeof a[0]);
    return 0;
}
```

**22.** Які попередження дасть `-Wall -Wextra`?

```c
#include <stdio.h>

int main(void) {
    int a = 3;
    if (a = 4) printf("%d\n", a);
    return 0;
}
```

**23.** Які попередження дасть `-Wall -Wextra`?

```c
int f(int a, int b) {
    int unused;
    return a;
}
```

**24.** Яке попередження дасть `-Wshadow`?

```c
int count = 0;

int f(int x) {
    int count = x * 2;
    return count;
}
```

**25.** Що повідомить `-Wconversion`?

```c
int f(double d, long l) {
    float x = d;
    short s = l;
    return x + s;
}
```

**26.** Що станеться, якщо зібрати з `-Werror` файл, де є попередження?

Файл `w.c`:

```c
int main(void) {
    int x;
    return 0;
}
```

```sh
clang -Wall -Werror w.c -o app
```

**27.** Що виведе програма? Чи є попередження з `-Wall -Wextra`?

```c
#include <stdio.h>

int main(void) {
    unsigned a = 1;
    int b = -2;
    printf("%d\n", a + b > 0);
    return 0;
}
```

**28.** Що робить `-pedantic` і що він скаже про цей код?

```c
int main(void) {
    int a[0];
    return sizeof a;
}
```

**29.** Назвіть 5 прапорців попереджень, які варто вмикати у своїх проєктах, і що ловить кожен.

**30.** Яка різниця між `-std=c17` і `-std=gnu17`?

### Рівень 4. Санітайзери і оптимізації

**31.** Що повідомить санітайзер?

```c
#include <stdlib.h>

int main(void) {
    char *s = malloc(4);
    s[4] = 'x';
    free(s);
    return 0;
}
```

**32.** Що повідомить санітайзер?

```c
#include <stdlib.h>

int main(void) {
    int *p = malloc(sizeof *p);
    free(p);
    free(p);
    return 0;
}
```

**33.** Що повідомить санітайзер і що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = -5;
    printf("%d\n", n << 1);
    return 0;
}
```

**34.** Що повідомить санітайзер?

```c
#include <stdio.h>

int *get(void) {
    int local = 7;
    int *p = &local;
    return p;
}

int main(void) {
    int *p = get();
    printf("%d\n", *p);
    return 0;
}
```

**35.** Чому ASan не можна залишати в релізній збірці?

**36.** Що станеться з програмою, зібраною з `-O2`?

```c
#include <stdio.h>

int main(void) {
    int count = 0;
    for (int i = 1; i > 0; i *= 2) count++;
    printf("%d\n", count);
    return 0;
}
```

**37.** Чому змінні в налагоджувачі можуть показуватися як `<optimized out>`?

**38.** Що таке спостережувана поведінка і чому оптимізатор може видалити цикл?

**39.** Чи залишився цикл після `-O2`?

Файл `loop.c`:

```c
int count_bits(unsigned x) {
    int n = 0;
    while (x) {
        n += x & 1;
        x >>= 1;
    }
    return n;
}
```

```sh
clang -O2 -S loop.c -o - | grep -vE '^\s*[.;]|^$' | sed -E 's/ *;.*//'
```

**40.** Що виведе програма з `-O0` і з `-O2`, якщо `ready` не `volatile`, а інший потік не змінює її?

```c
#include <stdio.h>

int ready = 1;

int main(void) {
    int spins = 0;
    while (ready && spins < 3) spins++;
    printf("%d\n", spins);
    return 0;
}
```

### Рівень 5. Інструменти

**41.** Що виведе `lldb` для цієї програми?

Файл `n.c`:

```c
#include <stdio.h>

int depth(int n) {
    if (n == 0) {
        int *p = 0;
        return *p;
    }
    return depth(n - 1);
}

int main(void) {
    printf("%d\n", depth(2));
    return 0;
}
```

```sh
clang -g -O0 n.c -o n
lldb --batch -o run -k bt ./n > log.txt 2>&1
grep -E 'frame #[0-3]:' log.txt | tail -4 | sed -E 's/0x[0-9a-f]{5,}/ADDR/g; s/^ *\*? *//'
```

**42.** Які команди lldb потрібні, щоб: зупинитись на рядку 12 файлу `main.c`, виконати один рядок, увійти у функцію, надрукувати `*ptr` і показати стек?

**43.** Що покаже `nm` у колонці типу для функції, визначеної в цьому файлі, і для функції `printf`?

Файл `p.c`:

```c
#include <stdio.h>

void hello(void) {
    printf("hi %d\n", 1);
}
```

```sh
clang -c p.c
nm p.o
```

**44.** Що зробить `clang -save-temps -c main.c`?

**45.** Навіщо потрібен `compile_commands.json`?

### Рівень 6. Напишіть самі

**46.** Напишіть функцію `int checked_div(int a, int b, int *out)`, яка записує `a / b` в `*out` і повертає 1, або повертає 0, якщо ділення дасть UB (ділення на 0 або `INT_MIN / -1`). Перевірено під UBSan.

**47.** Напишіть функцію `int shl_safe(int x, int n, int *out)`, що записує `x << n` і повертає 1, якщо зсув визначений у C17 (`x >= 0`, `0 <= n < 31`, результат не переповнює `int`), інакше повертає 0.

**48.** Напишіть функцію `const char *build_mode(void)`, яка повертає `"debug"`, якщо програму зібрано без макросу `NDEBUG`, і `"release"`, якщо з ним (`-DNDEBUG`).

**49.** Напишіть функцію `int add_sat(int a, int b)` — додавання з насиченням: якщо сума більша за `INT_MAX`, повернути `INT_MAX`, якщо менша за `INT_MIN` — `INT_MIN`. Без UB (перевірено UBSan).

**50.** Програма з двох файлів: `stats.c` визначає `int sum(const int *a, int n)`, `main.c` її викликає. Напишіть визначення функції так, щоб `main.c` з прототипом `int sum(const int *a, int n);` компонувався і працював.

### Відповіді

1. Препроцесор: `.c` → `.i` (вставлені заголовки, розкриті макроси). Компіляція: `.i` → `.s` (асемблерний код). Асемблювання: `.s` → `.o` (машинний код з таблицею символів). Компонування: `.o` + бібліотеки → виконуваний файл.
2. `-E` — після препроцесора (результат у stdout), `-S` — після компіляції (`.s`), `-c` — після асемблювання (`.o`). Без цих прапорців виконується й компонування.
3. Один файл `.c` після препроцесора — разом з усіма вставленими заголовками. Компілятор обробляє кожну одиницю трансляції незалежно від інших; про функції й змінні з інших файлів він знає лише з оголошень.
4. `int x = 2 + 3 * 2;`. Макрос розкривається як текст, без дужок, тому `x = 2 + 3 * 2 = 8`, а не 10.
5. Вивід команд:

   ```text
   $ clang -E -P b.c
   int mode = 2;
   $ clang -E -P -DDEBUG=1 b.c
   int mode = 1;
   $ clang -E -P -DDEBUG b.c
   int mode = 1;
   ```
   `-DDEBUG` без значення визначає макрос як `1`.
6. Вивід команд:

   ```text
   $ clang -c c.c
   $ nm c.o
   0000000000000000 T _api
   000000000000002c D _counter
                    U _helper
   0000000000000024 t _secret
   0000000000000000 t ltmp0
   000000000000002c d ltmp1
   0000000000000030 s ltmp2
   ```
   `_api` — глобальна функція (T), `_helper` — використовується, але не визначена (U), `_counter` — глобальні дані, `_secret` — `static`, тому мала літера `t` (локальний символ).
7. Так Mach-O ABI позначає імена з C: компілятор додає префікс `_` до кожного зовнішнього символу. На Linux (ELF) префікса немає. Це деталь платформи, у коді писати підкреслення не треба.
8. Тричі — по разу в кожній одиниці трансляції. Кожен `.c` компілюється окремо, і препроцесор щоразу вставляє заголовок заново. Тому в заголовку мають бути лише оголошення: визначення опинилось би в трьох `.o`.
9. Вивід команд:

   ```text
   $ clang -c lib.c
   $ clang -c main.c
   $ clang main.o lib.o -o app
   $ ./app
   5
   ```

10. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_add", referenced from:
         _main in main.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

11. а) препроцесор; б) компіляція (синтаксис); в) компонування — немає визначення; г) компонування — два визначення.
12. Вивід команд:

   ```text
   duplicate symbol '_value' in:
       b.o
       a.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```

13. Вивід команд:

   ```text
   $ clang a.c b.c -o app
   $ ./app
   ↩ код виходу: 21
   ```
   `static` на рівні файлу робить ім'я внутрішнім для одиниці трансляції, тому дві змінні `value` не конфліктують.
14. Вивід команд:

   ```text
   Undefined symbols for architecture arm64:
     "_helper", referenced from:
         _main in b.o
   ld: symbol(s) not found for architecture arm64
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   `static`-функція не видна з інших файлів, тож для `b.c` визначення немає.
15. Вивід команд:

   ```text
   duplicate symbol '_square' in:
       b.o
       a.o
   ld: 1 duplicate symbols
   clang: error: linker command failed with exit code 1 (use -v to see invocation)
   ↩ код виходу: 1
   ```
   Визначення в заголовку потрапило в обидві одиниці трансляції.
16. Вивід команд:

   ```text
   main.c:1:10: fatal error: 'missing.h' file not found
   ↩ код виходу: 1
   ```

17. Вивід команд:

   ```text
   $ clang -I include main.c -o app
   $ ./app
   314
   ```

18. Вивід команд:

   ```text
   main.c:4:25: error: call to undeclared function 'half'; ISO C99 and later do not support implicit function declarations [-Wimplicit-function-declaration]
   ↩ код виходу: 1
   ```
   З C99 неявні оголошення заборонені, clang вважає це помилкою. У C89 компілятор вирішив би, що `half` повертає `int`, і передав би аргумент неправильно — так з'являлись тихі баги.
19. Помилка компіляції вказує на файл і рядок коду — причина в тексті програми. Помилка компонування називає символ, а не рядок: код окремих файлів правильний, але визначення немає (не передано файл, бібліотеку, `static`, описка в імені) або їх кілька. Шукати треба в команді збірки і в розподілі визначень між файлами.
20. Вивід команд:

   ```text
   $ clang main.c api.c -o app
   $ ./app
   4
   ```
   Компонувальник порівнює лише імена, а не типи, тож збірка пройшла. `main` передала ціле 4 у цілочисельному регістрі, а `scale` прочитала `double` з регістра для дробових — результат сміття. Це UB. Захист — включати власний заголовок у `api.c`: тоді компілятор побачив би конфлікт типів.
21. `10`
22. Попередження в рядку 5: `using the result of an assignment as a condition without parentheses [-Wparentheses]`
23. Попередження в рядку 2: `unused variable 'unused' [-Wunused-variable]`; попередження в рядку 1: `unused parameter 'b' [-Wunused-parameter]`
24. Попередження в рядку 4: `declaration shadows a variable in the global scope [-Wshadow]`
25. Попередження в рядку 2: `implicit conversion loses floating-point precision: 'double' to 'float' [-Wimplicit-float-conversion]`; попередження в рядку 3: `implicit conversion loses integer precision: 'long' to 'short' [-Wimplicit-int-conversion]`; попередження в рядку 4: `implicit conversion turns floating-point number into integer: 'float' to 'int' [-Wfloat-conversion]`
26. Вивід команд:

   ```text
   w.c:2:9: error: unused variable 'x' [-Werror,-Wunused-variable]
   ↩ код виходу: 1
   ```

27. `1`. `b` перетворюється на `unsigned` (4294967294), сума дорівнює 4294967295 і більша за 0. `-Wall -Wextra` мовчать: таке перетворення в арифметиці ловить лише `-Wsign-conversion` (`implicit conversion changes signedness: 'int' to 'unsigned int'`).
28. Попередження в рядку 2: `zero size arrays are an extension [-Wzero-length-array]`. Масиви нульової довжини — розширення GNU; стандарт C вимагає розмір більше нуля.
29. `-Wall` — основні підозрілі конструкції (присвоєння в умові, формат `printf`, неініціалізовані змінні); `-Wextra` — додаткові (невикористані параметри, порівняння знакових з беззнаковими); `-Wpedantic` — відхилення від стандарту; `-Wshadow` — змінна ховає іншу з тим самим іменем; `-Wconversion` — неявні звужувальні перетворення. Також корисні `-Wstrict-prototypes`, `-Wformat=2`, `-Werror` у CI.
30. `-std=c17` вмикає строгий стандарт ISO C17. `-std=gnu17` — C17 плюс розширення GNU (вбудований асемблер `asm`, `typeof` до C23, вкладені функції в GCC, масиви нульової довжини тощо) і визначає менше макросів строгого режиму. GCC і clang за замовчуванням використовують `gnu*`.
31. Під санітайзером в рядку 5: `AddressSanitizer: heap-buffer-overflow`
32. Під санітайзером в рядку 6: `AddressSanitizer: attempting double-free`
33. `-10`; під санітайзером в рядку 5: `runtime error: left shift of negative value -5`. У C17 зсув вліво від'ємного числа — UB (у C23 його визначено як множення на 2).
34. `7`. ASan на macOS не ловить use-after-return за замовчуванням (потрібно `ASAN_OPTIONS=detect_stack_use_after_return=1`), тож програма надрукувала значення, що випадково ще лежало в стеку. Це UB, і на іншому компіляторі чи рівні оптимізації результат буде іншим.
35. Він сповільнює програму приблизно в 2 рази і збільшує споживання пам'яті в 2–3 рази (тіньова пам'ять, «червоні зони» навколо об'єктів, карантин звільненої пам'яті). Санітайзери — інструмент тестування і налагодження, а не захисту.
36. Програма падає з сигналом SIGTRAP. Цикл або переповнить `i` (UB), або, якщо вважати, що переповнення не буває, ніколи не завершиться, не роблячи нічого спостережуваного — і такий цикл стандарт теж дозволяє вважати неможливим. Отже, будь-яке виконання `main` містить UB, і clang замінив усю функцію однією інструкцією-пасткою `brk #0x1`. З `-O0` програма надрукувала б 31.
37. З оптимізаціями (`-O1` і вище) компілятор тримає змінні в регістрах, об'єднує їх або взагалі прибирає, якщо значення можна обчислити інакше. Тоді налагоджувальна інформація не може вказати, де лежить значення. Для налагодження збирають з `-O0 -g`.
38. Спостережувана поведінка — звернення до `volatile`-об'єктів, дані, записані у файли, і ввід-вивід. Оптимізатор може як завгодно змінювати програму, якщо ця поведінка лишається такою самою, як в абстрактній машині. Цикл, результат якого не використовується і який не має побічних ефектів, нічого спостережуваного не робить, тому його можна видалити.
39. Вивід команд:

   ```text
   _count_bits:
   	cbz	w0, LBB0_3
   	mov	x8, x0
   	mov	w0, #0
   LBB0_2:
   	and	w9, w8, #0x1
   	add	w0, w0, w9
   	cmp	w8, #1
   	lsr	w8, w8, #1
   	b.hi	LBB0_2
   LBB0_3:
   	ret
   ```
   Цикл залишився: `b.hi LBB0_2` — умовний перехід назад до мітки `LBB0_2`, поки `x > 1`. Оптимізатор лише прибрав зайві звернення до пам'яті і переставив інструкції. Щоб отримати апаратний підрахунок бітів, пишуть `__builtin_popcount(x)` (GCC, clang) або `stdc_count_ones(x)` з `<stdbit.h>` (C23).
40. `3`. Тут результат однаковий, бо `ready` справді не змінюється. Але з `-O2` компілятор читає `ready` один раз до циклу; якби її змінював обробник сигналу чи апаратний регістр, цю зміну не було б помічено. `volatile` змушує читати змінну щоразу.
41. Вивід команд:

   ```text
   $ clang -g -O0 n.c -o n
   $ lldb --batch -o run -k bt ./n > log.txt 2>&1
   $ grep -E 'frame #[0-3]:' log.txt | tail -4 | sed -E 's/0x[0-9a-f]{5,}/ADDR/g; s/^ *\*? *//'
   frame #0: ADDR n`depth(n=0) at n.c:6:16
   frame #1: ADDR n`depth(n=1) at n.c:8:12
   frame #2: ADDR n`depth(n=2) at n.c:8:12
   frame #3: ADDR n`main at n.c:12:20
   ```
   Стек показує три кадри `depth` (n = 0, 1, 2) над `main`; падіння сталося в рядку 6.
42. `b main.c:12`, `run`, `next` (або `n`), `step` (`s`), `p *ptr`, `bt`. У gdb — `break main.c:12`, `run`, `next`, `step`, `print *ptr`, `bt`.
43. Вивід команд:

   ```text
   $ clang -c p.c
   $ nm p.o
   0000000000000000 T _hello
                    U _printf
   0000000000000030 s l_.str
   0000000000000000 t ltmp0
   0000000000000030 s ltmp1
   0000000000000038 s ltmp2
   ```
   `hello` визначено тут (`T`), `printf` — у бібліотеці C, тому в об'єктному файлі вона `U`. `l_.str` — локальна мітка рядкового літерала.
44. Збереже проміжні файли всіх етапів поряд з результатом: `main.i` (після препроцесора), `main.s` (асемблер), `main.bc` (біткод LLVM у clang) і `main.o`. Зручно, щоб подивитися, що саме бачить кожен етап.
45. Це база даних точних команд компіляції кожного файлу проєкту (прапорці, `-I`, `-D`). Редактори через `clangd`, а також `clang-tidy` читають її, щоб аналізувати код так само, як компілятор: знаходити заголовки, бачити макроси, показувати помилки. Її генерують CMake (`-DCMAKE_EXPORT_COMPILE_COMMANDS=ON`) або `bear -- make`.
46. Один з розв'язків:

   ```c
   #include <limits.h>
   
   int checked_div(int a, int b, int *out) {
       if (b == 0 || (a == INT_MIN && b == -1)) return 0;
       *out = a / b;
       return 1;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <limits.h>
   
   int shl_safe(int x, int n, int *out) {
       if (x < 0 || n < 0 || n >= 31) return 0;
       if (x > (INT_MAX >> n)) return 0;
       *out = x << n;
       return 1;
   }
   ```

48. Один з розв'язків:

   ```c
   const char *build_mode(void) {
   #ifdef NDEBUG
       return "release";
   #else
       return "debug";
   #endif
   }
   ```

49. Один з розв'язків:

   ```c
   #include <limits.h>
   
   int add_sat(int a, int b) {
       if (b > 0 && a > INT_MAX - b) return INT_MAX;
       if (b < 0 && a < INT_MIN - b) return INT_MIN;
       return a + b;
   }
   ```

50. Один з розв'язків:

   ```c
   int sum(const int *a, int n) {
       int s = 0;
       for (int i = 0; i < n; i++) s += a[i];
       return s;
   }
   ```

