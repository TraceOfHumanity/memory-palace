# C: керування виконанням — умови, `switch`, цикли, `goto`

Керування виконанням у C невелике: `if`/`else`, `switch`, три цикли (`while`, `do`-`while`, `for`), `break`, `continue`, `return` і `goto`. Але кожна конструкція має свої пастки: крапка з комою після `if`, «висячий» `else`, провалювання між `case`, `continue` в `for`, вихід з вкладених циклів. Ця нотатка — про всі ці конструкції, їх точну семантику і ідіоми, якими користуються в реальному коді на C.

Пов'язані нотатки: [C — зміст](C%20—%20зміст.md), [04-operators-and-expressions.md](04-operators-and-expressions.md), [06-functions.md](06-functions.md), [10-dynamic-memory.md](10-dynamic-memory.md).

Під прикладами стоїть блок результатів: `▶` — що програма надрукувала, `⚠ рядок N` — попередження компілятора, `✗ рядок N` — помилка компіляції, `💥` — помилка, яку під час виконання впіймав санітайзер, `↩ код виходу` — ненульовий код завершення.

---

## 1. Інструкції і блоки

Тіло `if`, циклу чи `else` — це **одна інструкція**. Щоб виконати кілька, їх загортають у блок `{ … }` (складена інструкція). Блок також створює нову область видимості: змінні, оголошені в ньому, не видно ззовні.

Порожня інструкція — просто `;`. Через неї виникає класичний баг:

```c
#include <stdio.h>

int main(void) {
    int x = 0;
    if (x > 5);
    {
        printf("always\n");
    }
    for (int i = 0; i < 3; i++);
    printf("loop body ran once\n");
    return 0;
}
```

```text
⚠ рядок 5: if statement has empty body [-Wempty-body]
▶ always
▶ loop body ran once
```

`if (x > 5);` — умова з порожнім тілом, а блок нижче виконується завжди. Те саме з `for (…);`. Clang попереджає лише про `if` (`-Wempty-body`). Тому стиль «фігурні дужки завжди, навіть для одного рядка» запобігає цілому класу помилок.

## 2. `if` і `else`

```c
if (умова) інструкція
if (умова) інструкція else інструкція
```

Умова — будь-який скалярний вираз (ціле, дробове, вказівник). Нуль — хиба, все інше — істина. Тому `if (p)` для вказівника означає `if (p != NULL)`, а `if (!n)` — `if (n == 0)`.

```c
#include <stdio.h>

const char *grade(int score) {
    if (score >= 90) {
        return "A";
    } else if (score >= 75) {
        return "B";
    } else if (score >= 60) {
        return "C";
    } else {
        return "F";
    }
}

int main(void) {
    int *p = NULL;
    double d = 0.0;
    printf("%s %s %s %s\n", grade(95), grade(75), grade(61), grade(10));
    if (p) printf("p set\n");
    if (!d) printf("d is zero\n");
    return 0;
}
```

```text
▶ A B C F
▶ d is zero
```

`else if` — не окрема конструкція, а `else`, тілом якого є наступний `if`.

### 2.1. «Висячий» `else`

`else` завжди належить **найближчому** попередньому `if` без `else`, незалежно від відступів:

```c
#include <stdio.h>

int main(void) {
    int a = 0, b = 1;
    if (a)
        if (b)
            printf("a and b\n");
    else
        printf("not a?\n");
    printf("end\n");
    return 0;
}
```

```text
⚠ рядок 8: add explicit braces to avoid dangling else [-Wdangling-else]
▶ end
```

Відступ обманює: `else` прив'язаний до `if (b)`, а не до `if (a)`. Оскільки `a == 0`, внутрішній `if` взагалі не виконується, і нічого, крім `end`, не друкується. Clang попереджає (`-Wdangling-else`). Рішення — фігурні дужки.

## 3. `switch`

`switch` обирає гілку за **цілим** значенням:

```c
switch (цілий_вираз) {
    case КОНСТАНТА_1:
        інструкції
        break;
    case КОНСТАНТА_2:
    case КОНСТАНТА_3:
        інструкції
        break;
    default:
        інструкції
}
```

Правила:

- вираз — цілого типу (включно з `char` і `enum`); рядки і дробові — ні;
- мітки `case` — цілочисельні константні вирази, без повторів;
- `case` — це лише **мітка** для переходу. Після переходу виконання йде вниз до `break` або до кінця `switch`, проходячи наступні мітки (fallthrough, «провалювання»);
- `default` спрацьовує, якщо жоден `case` не підійшов; може стояти будь-де, але зазвичай — останнім.

```c
#include <stdio.h>

void describe(int n) {
    switch (n) {
    case 1:
        printf("one ");
    case 2:
        printf("two ");
        break;
    case 3:
    case 4:
        printf("three-or-four ");
        break;
    default:
        printf("other ");
    }
    printf("| ");
}

int main(void) {
    describe(1);
    describe(2);
    describe(4);
    describe(9);
    printf("\n");
    return 0;
}
```

```text
▶ one two | two | three-or-four | other | 
```

`describe(1)` надрукувала і `one`, і `two`: після `case 1` немає `break`. Іноді провалювання навмисне — тоді в C23 це позначають атрибутом `[[fallthrough]];`, а прапорець `-Wimplicit-fallthrough` попереджає про ненавмисні випадки:

```c
#include <stdio.h>

int main(void) {
    int level = 2;
    switch (level) {
    case 3:
        printf("debug ");
        [[fallthrough]];
    case 2:
        printf("info ");
    case 1:
        printf("warn ");
        break;
    }
    printf("\n");
    return 0;
}
```

```text
⚠ рядок 11: unannotated fall-through between switch labels [-Wimplicit-fallthrough]
▶ info warn 
```

Попередження стоїть на `case 1`: перехід з `case 2` не позначено.

### 3.1. `switch` і `enum`

Для `switch` за `enum` без `default` компілятор (`-Wswitch`, входить у `-Wall`) попереджає, якщо якесь значення не оброблено:

```c
#include <stdio.h>

enum Color { RED, GREEN, BLUE };

const char *name(enum Color c) {
    switch (c) {
    case RED:
        return "red";
    case GREEN:
        return "green";
    }
    return "?";
}

int main(void) {
    printf("%s %s\n", name(GREEN), name(BLUE));
    return 0;
}
```

```text
⚠ рядок 6: enumeration value 'BLUE' not handled in switch [-Wswitch]
▶ green ?
```

Тому для `enum` часто свідомо пишуть усі варіанти без `default`: тоді додавання нового значення в `enum` підсвітить усі місця, де його треба обробити.

### 3.2. Оголошення всередині `case`

Мітка не може стояти перед оголошенням (до C23), а змінна, оголошена в одному `case`, видна в наступних, хоча її ініціалізацію перестрибнули. Рішення — блок:

```c
int f(int n) {
    switch (n) {
    case 1:
        int x = 10;
        return x;
    case 2:
        return 0;
    }
    return -1;
}
```

```text
✗ рядок 4: label followed by a declaration is a C23 extension [-Werror,-Wc23-extensions]
```

```c
case 1: {
    int x = 10;
    return x;
}
```

## 4. Цикли

### 4.1. `while` і `do`-`while`

`while (умова) тіло` — перевіряє умову **перед** кожною ітерацією; тіло може не виконатись жодного разу. `do тіло while (умова);` — перевіряє **після**: тіло виконується принаймні раз. Після `while` у `do`-`while` потрібна `;`.

```c
#include <stdio.h>

int main(void) {
    int n = 0;
    while (n > 0) {
        printf("while %d\n", n);
        n--;
    }
    do {
        printf("do %d\n", n);
        n--;
    } while (n > 0);
    int digits = 0, x = 12345;
    do {
        digits++;
        x /= 10;
    } while (x != 0);
    printf("digits = %d\n", digits);
    return 0;
}
```

```text
▶ do 0
▶ digits = 5
```

Підрахунок цифр — природний `do`-`while`: у числа 0 теж одна цифра.

### 4.2. `for`

```c
for (ініціалізація; умова; крок) тіло
```

еквівалентно (за винятком `continue`, див. §5):

```c
{
    ініціалізація;
    while (умова) {
        тіло
        крок;
    }
}
```

- Кожна з трьох частин може бути порожньою. Порожня умова означає «завжди істина»: `for (;;)` — нескінченний цикл.
- Змінна, оголошена в ініціалізації (C99), видна лише в циклі.
- У частинах можна писати кілька виразів через кому.

```c
#include <stdio.h>

int main(void) {
    for (int i = 10; i > 0; i -= 3) printf("%d ", i);
    printf("\n");
    for (int i = 1, sq = 1; sq < 50; i++, sq = i * i) printf("%d ", sq);
    printf("\n");
    int k = 0;
    for (;;) {
        if (++k == 4) break;
    }
    printf("k = %d\n", k);
    return 0;
}
```

```text
▶ 10 7 4 1 
▶ 1 4 9 16 25 36 49 
▶ k = 4
```

### 4.3. Межі циклу: «на одиницю більше»

Ідіома C для N елементів: `for (i = 0; i < N; i++)` — напіввідкритий інтервал [0, N). Помилка `i <= N` виходить за межі масиву:

```c
#include <stdio.h>

int main(void) {
    int a[5] = {1, 2, 3, 4, 5};
    int sum = 0;
    for (int i = 0; i <= 5; i++) sum += a[i];
    printf("%d\n", sum);
    return 0;
}
```

```text
💥 рядок 6: runtime error: index 5 out of bounds for type 'int[5]'
💥 рядок 6: AddressSanitizer: stack-buffer-overflow
```

Зворотний обхід зі знаковим індексом: `for (int i = n - 1; i >= 0; i--)`. З беззнаковим (`size_t`) так не можна — див. [03-data-types.md](03-data-types.md); ідіома: `for (size_t i = n; i-- > 0;)`.

## 5. `break` і `continue`

- `break` — вийти з **найближчого** охоплюючого циклу або `switch`;
- `continue` — перейти до наступної ітерації найближчого циклу. У `while`/`do` — до перевірки умови, у `for` — до **кроку**, потім до умови.

```c
#include <stdio.h>

int main(void) {
    for (int i = 0; i < 10; i++) {
        if (i % 3 == 0) continue;
        if (i > 7) break;
        printf("%d ", i);
    }
    printf("\n");
    int i = 0;
    while (i < 5) {
        i++;
        if (i == 2) continue;
        printf("%d ", i);
    }
    printf("\n");
    return 0;
}
```

```text
▶ 1 2 4 5 7 
▶ 1 3 4 5 
```

У `while` інкремент поставлено **до** `continue`; якби він був після, цикл застряг би на `i == 2` назавжди. У `for` такої проблеми немає: `continue` не пропускає крок.

`break` усередині `switch`, який сам усередині циклу, виходить лише зі `switch`:

```c
#include <stdio.h>

int main(void) {
    int cmds[] = {1, 2, 0, 1};
    for (int i = 0; i < 4; i++) {
        switch (cmds[i]) {
        case 0:
            printf("stop? ");
            break;
        default:
            printf("cmd%d ", cmds[i]);
        }
    }
    printf("\n");
    return 0;
}
```

```text
▶ cmd1 cmd2 stop? cmd1 
```

`break` у `case 0` не зупинив цикл. Щоб вийти з циклу зі `switch`, використовують прапорець, `return` або `goto`.

### 5.1. Вихід з вкладених циклів

```c
#include <stdio.h>

int main(void) {
    int grid[3][4] = {{1, 2, 3, 4}, {5, 6, 7, 8}, {9, 10, 11, 12}};
    int target = 7, row = -1, col = -1;
    for (int r = 0; r < 3; r++) {
        for (int c = 0; c < 4; c++) {
            if (grid[r][c] == target) {
                row = r;
                col = c;
                goto found;
            }
        }
    }
found:
    printf("%d at (%d, %d)\n", target, row, col);
    return 0;
}
```

```text
▶ 7 at (1, 2)
```

Інші варіанти: винести пошук у функцію і зробити `return` (найчистіше), або прапорець `done`, що перевіряється в умові зовнішнього циклу.

## 6. `goto`

`goto мітка;` переходить до інструкції з `мітка:` у тій самій функції. Попри погану репутацію, у C є одна загальновизнана ідіома — **централізоване звільнення ресурсів** при помилках (так написано багато коду ядра Linux):

```c
#include <stdio.h>
#include <stdlib.h>

int process(int fail_at) {
    int status = -1;
    char *a = malloc(16);
    if (!a) goto out;
    char *b = fail_at == 1 ? NULL : malloc(16);
    if (!b) goto free_a;
    char *c = fail_at == 2 ? NULL : malloc(16);
    if (!c) goto free_b;
    printf("work done ");
    status = 0;
    free(c);
free_b:
    free(b);
free_a:
    free(a);
out:
    return status;
}

int main(void) {
    printf("%d\n", process(0));
    printf("%d\n", process(1));
    printf("%d\n", process(2));
    return 0;
}
```

```text
▶ work done 0
▶ -1
▶ -1
```

Мітки йдуть у зворотному порядку виділення: перехід на `free_b` звільняє `b`, потім «провалюється» в `free_a`. Параметр `fail_at` імітує невдачу `malloc` на другому чи третьому виділенні. Без `goto` довелося б дублювати виклики `free` у кожній гілці помилки.

Обмеження: не можна стрибати в область дії масиву змінної довжини (VLA) і, звісно, в іншу функцію.

## 7. Типові ідіоми циклів

```c
#include <stdio.h>

int main(void) {
    int x, count = 0, max = 0;
    while (scanf("%d", &x) == 1) {
        if (count == 0 || x > max) max = x;
        count++;
    }
    printf("count=%d max=%d\n", count, max);
    const char *s = "hello, world";
    int vowels = 0;
    for (const char *p = s; *p; p++) {
        switch (*p) {
        case 'a': case 'e': case 'i': case 'o': case 'u':
            vowels++;
        }
    }
    printf("vowels=%d\n", vowels);
    return 0;
}
```

```text
▶ count=5 max=92
▶ vowels=3
```

- `while (scanf(...) == 1)` — читати, поки вдається прочитати число (на вхід подано `3 14 15 92 65`).
- `for (p = s; *p; p++)` — обхід рядка до нульового символу.
- Кілька `case` на одному рядку — компактний спосіб перелічити варіанти.

## Кілька способів зрозуміти

| Модель | Суть |
|---|---|
| **Усе — це умовні переходи** | компілятор перетворює `if`, цикли і `switch` на мітки і `goto` (`if-goto`); розуміючи це, легко передбачити `continue`, `break` і провалювання |
| **`switch` — таблиця переходів** | значення виразу — індекс у таблиці адрес; `case` — лише точка входу, тому виконання і «провалюється» далі |
| **Інваріант циклу** | твердження, істинне перед кожною ітерацією (`sum` = сума перших `i` елементів); допомагає правильно обрати межі і початкові значення |
| **Напіввідкриті інтервали** | [0, N): початок включено, кінець — ні; довжина = кінець − початок, порожній діапазон = [k, k) |

**Ключовий приклад:** `continue` у `for` і в «еквівалентному» `while`.

```c
#include <stdio.h>

int main(void) {
    for (int i = 0; i < 5; i++) {
        if (i == 2) continue;
        printf("%d ", i);
    }
    printf("| ");
    int i = 0;
    while (i < 5) {
        if (i == 2) {
            i++;
            continue;
        }
        printf("%d ", i);
        i++;
    }
    printf("\n");
    return 0;
}
```

```text
▶ 0 1 3 4 | 0 1 3 4 
```

1. **Як переходи.** `for` компілюється в: `init; L_cond: if (!(i < 5)) goto L_end; тіло; L_step: i++; goto L_cond; L_end:`. `continue` — це `goto L_step`, тому крок не втрачається.
2. **Як переписаний `while`.** Механічна заміна `for` на `while` з кроком у кінці тіла ламає `continue`: він стрибне до умови, минаючи `i++`. Тому у `while`-версії інкремент довелось продублювати перед `continue`.
3. **Як інваріант.** Перед кожною перевіркою умови `i` — номер наступного кандидата. `continue` не повинен порушувати інваріант, тож крок мусить відбутися.
4. **Як інтервал.** Обидва цикли проходять [0, 5) і пропускають 2 — результат однаковий, бо обидва коректно зберігають крок.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `if (x > 0);` або `for (…);` | тіло виконується завжди / один раз | фігурні дужки завжди; `-Wempty-body` |
| `if (x = 0)` | присвоєння | `==`; `-Wparentheses` |
| `else` після вкладеного `if` без дужок | прив'язується до найближчого `if` | дужки |
| Забутий `break` у `switch` | провалювання в наступний `case` | `break` у кожному `case`; `[[fallthrough]]` для навмисного |
| `switch` за рядком | не компілюється | `if`-`else` зі `strcmp` або таблиця |
| `i <= n` для масиву з `n` елементів | вихід за межі | `i < n` |
| Інкремент після `continue` у `while` | нескінченний цикл | інкремент до `continue` або цикл `for` |
| `break` у `switch` всередині циклу | виходить лише зі `switch` | прапорець, `return`, `goto` |
| `for (unsigned i = n - 1; i >= 0; i--)` | нескінченний цикл | `for (size_t i = n; i-- > 0;)` |
| Оголошення одразу після `case` | помилка до C23 | блок `{ }` |

## Шпаргалка

```c
if (a) { … } else if (b) { … } else { … }

switch (x) {
case 1: … break;
case 2: case 3: … break;
default: …
}

while (cond) { … }
do { … } while (cond);
for (int i = 0; i < n; i++) { … }
for (;;) { … if (done) break; }
for (size_t i = n; i-- > 0;) { … }
```

- `break` — з найближчого циклу або `switch`; `continue` — до кроку `for` / умови `while`.
- `case` — лише мітка; без `break` виконання провалюється далі.
- `else` належить найближчому `if`.
- `goto cleanup` — прийнята ідіома звільнення ресурсів.

---

## Задачі для закріплення

### Рівень 1. `if` і `else`

**1.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 7;
    if (x > 5) printf("A");
    if (x > 6) printf("B");
    else printf("C");
    if (x > 10) printf("D");
    else if (x > 3) printf("E");
    else printf("F");
    printf("\n");
    return 0;
}
```

**2.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = -3;
    double z = 0.0;
    char *p = "x";
    if (n) printf("n ");
    if (z) printf("z ");
    if (p) printf("p ");
    if (!p[1]) printf("end ");
    printf("\n");
    return 0;
}
```

**3.** Що скаже компілятор і що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int balance = 100;
    if (balance < 0);
    {
        printf("overdraft\n");
    }
    return 0;
}
```

**4.** Що скаже компілятор і що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 1, y = 0;
    if (x)
        if (y)
            printf("both\n");
    else
        printf("x only?\n");
    return 0;
}
```

**5.** Що скаже компілятор і що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int count = 5;
    if (count = 0) printf("empty\n");
    else printf("count = %d\n", count);
    return 0;
}
```

**6.** Що виведе програма?

```c
#include <stdio.h>

int sign(int x) {
    if (x > 0) return 1;
    if (x < 0) return -1;
    return 0;
}

int main(void) {
    printf("%d %d %d\n", sign(-9), sign(0), sign(4));
    return 0;
}
```

**7.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a = 5, b = 10;
    if (a > 3 && b < 5 || a == 5) printf("yes\n");
    else printf("no\n");
    return 0;
}
```

**8.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int t = 25;
    const char *s;
    if (t < 0) s = "freezing";
    else if (t < 15) s = "cold";
    else if (t < 25) s = "mild";
    else s = "hot";
    printf("%s\n", s);
    return 0;
}
```

### Рівень 2. `switch`

**9.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    for (int n = 0; n < 4; n++) {
        switch (n) {
        case 0:
            printf("zero ");
        case 1:
            printf("one ");
            break;
        case 2:
            printf("two ");
        default:
            printf("many ");
        }
    }
    printf("\n");
    return 0;
}
```

**10.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 5;
    switch (x) {
    default:
        printf("default ");
    case 1:
        printf("one ");
        break;
    case 2:
        printf("two ");
    }
    printf("\n");
    return 0;
}
```

**11.** Що виведе програма?

```c
#include <stdio.h>

int days(int month) {
    switch (month) {
    case 2:
        return 28;
    case 4: case 6: case 9: case 11:
        return 30;
    default:
        return 31;
    }
}

int main(void) {
    printf("%d %d %d\n", days(2), days(9), days(12));
    return 0;
}
```

**12.** Що скаже компілятор?

```c
int f(int x) {
    switch (x) {
    case 1:
        return 10;
    case 2:
        return 20;
    case 1:
        return 30;
    }
    return 0;
}
```

**13.** Що скаже компілятор?

```c
int f(const char *cmd) {
    switch (cmd) {
    case "start":
        return 1;
    }
    return 0;
}
```

**14.** Що скаже компілятор?

```c
int f(int x, int limit) {
    switch (x) {
    case limit:
        return 1;
    }
    return 0;
}
```

**15.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    char ops[] = "+-*/%";
    int a = 17, b = 5;
    for (int i = 0; ops[i]; i++) {
        int r;
        switch (ops[i]) {
        case '+': r = a + b; break;
        case '-': r = a - b; break;
        case '*': r = a * b; break;
        case '/': r = a / b; break;
        default: r = -1;
        }
        printf("%d ", r);
    }
    printf("\n");
    return 0;
}
```

**16.** Що скаже компілятор з `-Wall`?

```c
#include <stdio.h>

enum Dir { NORTH, EAST, SOUTH, WEST };

int dx(enum Dir d) {
    switch (d) {
    case EAST: return 1;
    case WEST: return -1;
    case NORTH: return 0;
    }
    return 0;
}

int main(void) {
    printf("%d %d\n", dx(EAST), dx(SOUTH));
    return 0;
}
```

**17.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int total = 0;
    for (int i = 0; i < 5; i++) {
        switch (i % 3) {
        case 0:
            total += 1;
        case 1:
            total += 10;
            break;
        case 2:
            total += 100;
        }
    }
    printf("%d\n", total);
    return 0;
}
```

### Рівень 3. Цикли

**18.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int i = 10;
    while (i < 5) i++;
    printf("%d ", i);
    do i++; while (i < 5);
    printf("%d\n", i);
    return 0;
}
```

**19.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = 0;
    for (int i = 0; i < 10; i += 3) n++;
    int m = 0;
    for (int i = 10; i > 0; i /= 2) m++;
    printf("%d %d\n", n, m);
    return 0;
}
```

**20.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int count = 0;
    for (int i = 0; i < 4; i++)
        for (int j = i; j < 4; j++)
            count++;
    printf("%d\n", count);
    return 0;
}
```

**21.** Що скаже компілятор і що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int sum = 0;
    for (int i = 1; i <= 3; i++);
    {
        sum += 1;
    }
    printf("%d\n", sum);
    return 0;
}
```

**22.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    unsigned x = 1;
    int steps = 0;
    while (x) {
        x <<= 1;
        steps++;
    }
    printf("%d\n", steps);
    return 0;
}
```

**23.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = 27, steps = 0;
    while (n != 1) {
        n = n % 2 ? 3 * n + 1 : n / 2;
        steps++;
    }
    printf("%d\n", steps);
    return 0;
}
```

**24.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int x = 1234, rev = 0;
    do {
        rev = rev * 10 + x % 10;
        x /= 10;
    } while (x);
    printf("%d\n", rev);
    return 0;
}
```

**25.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    for (int i = 0; i < 3; i++) {
        int i = 10;
        printf("%d ", i);
    }
    printf("\n");
    return 0;
}
```

**26.** Що повідомить санітайзер?

```c
#include <stdio.h>

int main(void) {
    int a[4] = {1, 2, 3, 4};
    int prod = 1;
    for (int i = 1; i <= 4; i++) prod *= a[i];
    printf("%d\n", prod);
    return 0;
}
```

**27.** Що виведе програма?

```c
#include <stdio.h>
#include <stddef.h>

int main(void) {
    int a[] = {3, 1, 4};
    size_t n = sizeof a / sizeof a[0];
    for (size_t i = n; i-- > 0;) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
```

### Рівень 4. `break`, `continue`, `goto`

**28.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    for (int i = 1; i <= 10; i++) {
        if (i % 2) continue;
        if (i == 8) break;
        printf("%d ", i);
    }
    printf("\n");
    return 0;
}
```

**29.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int found = 0;
    for (int i = 0; i < 3 && !found; i++) {
        for (int j = 0; j < 3; j++) {
            if (i * j == 2) {
                printf("(%d,%d) ", i, j);
                found = 1;
                break;
            }
        }
    }
    printf("found=%d\n", found);
    return 0;
}
```

**30.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 3; j++) {
            if (j == 1) break;
            printf("%d%d ", i, j);
        }
    }
    printf("\n");
    return 0;
}
```

**31.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int i = 0, printed = 0;
    while (i < 6) {
        i++;
        if (i == 3 || i == 4) continue;
        printf("%d ", i);
        printed++;
    }
    printf("| %d\n", printed);
    return 0;
}
```

**32.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int i = 0;
    do {
        if (i == 1) {
            i += 2;
            continue;
        }
        printf("%d ", i);
        i++;
    } while (i < 5);
    printf("\n");
    return 0;
}
```

**33.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int codes[] = {5, 0, 7, -1, 9};
    for (int i = 0; i < 5; i++) {
        switch (codes[i]) {
        case 0:
            continue;
        case -1:
            goto done;
        default:
            printf("%d ", codes[i]);
        }
        printf("; ");
    }
done:
    printf("end\n");
    return 0;
}
```

**34.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int n = 0;
again:
    n++;
    if (n < 3) goto again;
    printf("%d\n", n);
    return 0;
}
```

**35.** Що виведе програма?

```c
#include <stdio.h>

int find(const int *a, int n, int key) {
    for (int i = 0; i < n; i++) {
        if (a[i] == key) return i;
    }
    return -1;
}

int main(void) {
    int a[] = {4, 8, 15, 16, 23, 42};
    printf("%d %d\n", find(a, 6, 16), find(a, 6, 5));
    return 0;
}
```

**36.** Чому `goto` для звільнення ресурсів вважається прийнятним, а `goto` для звичайного керування — ні?

**37.** Що скаже компілятор?

```c
void f(int n) {
    goto skip;
    int vla[n];
    vla[0] = 1;
skip:
    return;
}
```

### Рівень 5. Ідіоми і розуміння

**38.** Що виведе програма, якщо на вхід подано `5 -2 8 x 3`?

```c
#include <stdio.h>

int main(void) {
    int x, sum = 0, n = 0;
    while (scanf("%d", &x) == 1) {
        sum += x;
        n++;
    }
    printf("%d %d\n", n, sum);
    return 0;
}
```

**39.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    const char *s = "a1b22c333";
    int letters = 0, digits = 0;
    for (const char *p = s; *p; p++) {
        if (*p >= '0' && *p <= '9') digits++;
        else letters++;
    }
    printf("%d %d\n", letters, digits);
    return 0;
}
```

**40.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    for (int row = 1; row <= 4; row++) {
        for (int i = 0; i < 4 - row; i++) printf(" ");
        for (int i = 0; i < 2 * row - 1; i++) printf("*");
        printf("\n");
    }
    return 0;
}
```

**41.** Що виведе програма?

```c
#include <stdio.h>

int main(void) {
    int a[] = {2, 7, 1, 8, 2, 8};
    int n = 6, best = 0;
    for (int i = 1; i < n; i++) {
        if (a[i] > a[best]) best = i;
    }
    printf("%d %d\n", best, a[best]);
    return 0;
}
```

**42.** Як компілятор перетворює `for (init; cond; step) body` на переходи? Куди стрибає `continue` і `break`?

**43.** Чим `while` відрізняється від `do`-`while`, і коли природно обрати `do`-`while`?

**44.** Чому в C немає `switch` за рядками і як замінити його?

### Рівень 6. Напишіть самі

**45.** Напишіть функцію `int is_prime(int n)` з циклом до √n (без `sqrt`).

**46.** Напишіть функцію `int digit_sum(int n)` для `n >= 0` з циклом `do`-`while`.

**47.** Напишіть функцію `const char *fizzbuzz(int n, char *buf)`, яка повертає `"FizzBuzz"`, `"Fizz"`, `"Buzz"` або записує число в `buf` (через `sprintf`) і повертає `buf`.

**48.** Напишіть функцію `int find_pair(const int *a, int n, int target, int *i_out, int *j_out)`, що знаходить перші індекси `i < j` з `a[i] + a[j] == target` (повертає 1) або повертає 0. Використайте вкладені цикли і вихід через `return`.

**49.** Напишіть функцію `void print_table(int n)`, що друкує таблицю множення `n × n`: кожне число в полі шириною 4, рядки через `\n`. Для `n = 3` перший рядок — `   1   2   3`.

**50.** Напишіть функцію `int roman_value(char c)` через `switch`, що повертає значення римської цифри (`I V X L C D M`) або 0, і функцію `int roman_to_int(const char *s)`.

### Відповіді

1. `ABE`
2. `n p end `
3. Попередження в рядку 5: `if statement has empty body [-Wempty-body]`; вивід `overdraft`
4. Попередження в рядку 8: `add explicit braces to avoid dangling else [-Wdangling-else]`; вивід `x only?`. `else` належить до `if (y)`: оскільки `x` істинне, а `y` хибне, виконується саме ця гілка — і цього разу результат збігся з тим, що підказують відступи. Для `x = 0` програма не надрукувала б нічого.
5. Попередження в рядку 5: `using the result of an assignment as a condition without parentheses [-Wparentheses]`; вивід `count = 0`
6. `-1 0 1`
7. Попередження в рядку 5: `'&&' within '||' [-Wlogical-op-parentheses]`; вивід `yes`. `&&` вище за `||`: `(a > 3 && b < 5) || a == 5` = `0 || 1`. Компілятор радить поставити дужки.
8. `hot`
9. `zero one one two many many `
10. `default one `. `default` стоїть першим, але все одно спрацьовує лише якщо жоден `case` не підійшов; після нього виконання провалюється в `case 1`.
11. `28 30 31`
12. Помилка компіляції в рядку 7: `duplicate case value '1'`
13. Помилка компіляції в рядку 2: `statement requires expression of integer type ('const char *' invalid)`; помилка компіляції в рядку 3: `integer constant expression must have integer type, not 'char[6]'`
14. Помилка компіляції в рядку 3: `expression is not an integer constant expression`
15. `22 12 85 3 -1 `
16. Попередження в рядку 6: `enumeration value 'SOUTH' not handled in switch [-Wswitch]`; вивід `1 0`
17. `142`
18. `10 11`
19. `4 4`
20. `10`
21. Попередження в рядку 5: `for loop has empty body [-Wempty-body]`; вивід `1`. Тіло `for` — порожня інструкція `;`; блок з `sum += 1` виконується один раз після циклу. Clang попереджає про порожнє тіло `for` лише тоді, коли наступний рядок має відступ, як тут.
22. `32`
23. `111`
24. `4321`
25. `10 10 10 `. Тіло циклу — окремий блок; внутрішня `i` ховає змінну циклу, а лічильник продовжує працювати незалежно.
26. Під санітайзером в рядку 6: `runtime error: index 4 out of bounds for type 'int[4]'`; під санітайзером в рядку 6: `AddressSanitizer: stack-buffer-overflow`
27. `4 1 3 `
28. `2 4 6 `
29. `(1,2) found=1`
30. `00 10 20 `
31. `1 2 5 6 | 4`
32. `0 3 4 `. У `do`-`while` `continue` переходить до перевірки умови внизу циклу, а не до початку тіла.
33. `5 ; 7 ; end`. `continue` всередині `switch` стосується циклу (сам `switch` не є циклом), тому пропускає і `"; "`. `goto done` виходить з обох конструкцій.
34. `3`
35. `3 -1`
36. Ідіома cleanup стрибає лише вперед, до кінця функції, і мітки утворюють чітку «драбину» звільнення у зворотному порядку виділення; це прибирає дублювання `free`/`fclose` у кожній гілці помилки і робить функцію з одним виходом. `goto` назад або між довільними місцями руйнує структуру коду («спагеті»): важко зрозуміти інваріанти і шляхи виконання. Для звичайних циклів і умов є структурні конструкції.
37. Помилка компіляції в рядку 2: `cannot jump from this goto statement to its label`
38. `3 11`. `scanf` повертає 0 на `x`, бо це не число, і цикл зупиняється; `3` не прочитано.
39. `3 6`
40. Вивід:

   ```text
      *
     ***
    *****
   *******
   ```

41. `3 8`. Строге `>` залишає перше входження максимуму (індекс 3); з `>=` було б останнє (індекс 5).
42. `init; L_cond: if (!cond) goto L_end; body; L_step: step; goto L_cond; L_end:`. `continue` — це `goto L_step` (крок виконується), `break` — `goto L_end`.
43. `while` перевіряє умову до тіла — тіло може не виконатись жодного разу; `do`-`while` перевіряє після — тіло виконується принаймні раз. `do`-`while` природний, коли дію треба виконати хоча б раз: підрахунок цифр (0 має одну цифру), повторний запит введення до коректного значення, обробка першого блоку перед перевіркою кінця. Також — у макросах `do { … } while (0)` для групування кількох інструкцій.
44. `switch` компілюється в порівняння цілих або таблицю переходів за цілим значенням; рядок у C — масив символів, і порівняння вимагає виклику функції (`strcmp`), а не однієї інструкції. Заміна: ланцюжок `if (strcmp(s, "start") == 0) … else if …`, таблиця `{рядок, функція}` з пошуком, або попереднє перетворення рядка на `enum`/хеш і `switch` за ним.
45. Один з розв'язків:

   ```c
   int is_prime(int n) {
       if (n < 2) return 0;
       for (int d = 2; d <= n / d; d++) {
           if (n % d == 0) return 0;
       }
       return 1;
   }
   ```
   Умова `d <= n / d` замість `d * d <= n` не переповнюється навіть для `n` близьких до `INT_MAX`.
46. Один з розв'язків:

   ```c
   int digit_sum(int n) {
       int s = 0;
       do {
           s += n % 10;
           n /= 10;
       } while (n > 0);
       return s;
   }
   ```

47. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   const char *fizzbuzz(int n, char *buf) {
       if (n % 15 == 0) return "FizzBuzz";
       if (n % 3 == 0) return "Fizz";
       if (n % 5 == 0) return "Buzz";
       sprintf(buf, "%d", n);
       return buf;
   }
   ```

48. Один з розв'язків:

   ```c
   int find_pair(const int *a, int n, int target, int *i_out, int *j_out) {
       for (int i = 0; i < n; i++) {
           for (int j = i + 1; j < n; j++) {
               if (a[i] + a[j] == target) {
                   *i_out = i;
                   *j_out = j;
                   return 1;
               }
           }
       }
       return 0;
   }
   ```

49. Один з розв'язків:

   ```c
   #include <stdio.h>
   
   void print_table(int n) {
       for (int i = 1; i <= n; i++) {
           for (int j = 1; j <= n; j++) printf("%4d", i * j);
           printf("\n");
       }
   }
   ```

50. Один з розв'язків:

   ```c
   int roman_value(char c) {
       switch (c) {
       case 'I': return 1;
       case 'V': return 5;
       case 'X': return 10;
       case 'L': return 50;
       case 'C': return 100;
       case 'D': return 500;
       case 'M': return 1000;
       default: return 0;
       }
   }
   
   int roman_to_int(const char *s) {
       int total = 0;
       for (int i = 0; s[i]; i++) {
           int v = roman_value(s[i]);
           if (v < roman_value(s[i + 1])) total -= v;
           else total += v;
       }
       return total;
   }
   ```

