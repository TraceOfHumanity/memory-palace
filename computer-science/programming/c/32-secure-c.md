# C: безпечний код

Близько двох третин серйозних вразливостей у великих проєктах на C та C++ — помилки роботи з пам'яттю. C не перевіряє за вас нічого, тож перевіряти мусить **звичка** і **збірка**. Ця нотатка — про захист: які класи помилок небезпечні, як писати, щоб їх не було, і які прапорці ловлять решту.

Пов'язані нотатки: [18-undefined-behavior.md](18-undefined-behavior.md), [21-bytes-and-binary-formats.md](21-bytes-and-binary-formats.md), [24-testing-and-debugging.md](24-testing-and-debugging.md), [09-strings.md](09-strings.md), [27-processes-and-pipes.md](27-processes-and-pipes.md).

---

## 1. Межа довіри

Усе, що прийшло іззовні, — підозріле: аргументи, змінні середовища, файли, мережа, **довжини й зсуви всередині них**. Перевірка робиться один раз, на вході, і перетворює сирі байти на тип, якому можна вірити. Далі код працює лише з ним.

Правило формулюють **дозволом**, а не забороною: «літери, цифри й `-`, до 32 символів», а не «без лапок і крапки з комою».

## 2. Класи помилок

| Клас | Чим небезпечний | Захист у коді |
|---|---|---|
| вихід за межі буфера | псує чужі дані, керування програмою | довжина поруч із вказівником |
| читання за межами | витік секретів (Heartbleed) | перевірити обіцяну довжину |
| використання після `free` | чужі дані під старим вказівником | один власник, `p = NULL` |
| подвійний `free` | зіпсована купа | той самий власник |
| переповнення розміру | замалий `malloc` | перевірка перед множенням |
| рядок формату | читання й запис пам'яті | `printf("%s", text)` |
| неініціалізоване | витік старих даних | `= {0}`, `calloc` |
| ін'єкція команд | виконання чужого | `execvp`, масив аргументів |

## 3. Розміри

```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

struct pixel { uint8_t r, g, b, a; };

static struct pixel *image_new(uint32_t width, uint32_t height) {
    if (!width || !height || width > 16384 || height > 16384) return NULL;
    return calloc((size_t)width * height, sizeof(struct pixel));
}

int main(void) {
    uint32_t w = 65536, h = 65537;
    printf("naive: %u bytes\n", w * h * 4);
    printf("checked: %s\n", image_new(w, h) ? "allocated" : "refused");
    struct pixel *p = image_new(100, 100);
    printf("normal: %s\n", p ? "allocated" : "refused");
    free(p);
    return 0;
}
```

```text
▶ naive: 262144 bytes
▶ checked: refused
▶ normal: allocated
```

Мільярди пікселів «помістилися» у 262 144 байти. Тому: **межа за змістом** (картинка не буває ширша за 16 384), множення в `size_t`, а `calloc` сам перевіряє добуток. Для загального випадку — `ckd_mul` із C23.

## 4. Рядки

```c
#include <stdio.h>
#include <string.h>

static int join_path(char *out, size_t cap, const char *dir, const char *name) {
    int n = snprintf(out, cap, "%s/%s", dir, name);
    return n >= 0 && (size_t)n < cap ? 0 : -1;
}

int main(void) {
    char path[16];
    int a = join_path(path, sizeof path, "/tmp", "a.txt");
    printf("%d %s\n", a, path);
    printf("%d\n", join_path(path, sizeof path, "/tmp", "a-very-long-name.txt"));
    return 0;
}
```

```text
▶ 0 /tmp/a.txt
▶ -1
```

- `gets` прибрали з мови. `strcpy`, `strcat`, `sprintf`, `scanf("%s")` не знають місткості: не вживайте їх із чужими даними.
- `strncpy` — не «безпечний `strcpy`»: за нестачі місця він **не ставить** `'\0'`.
- `snprintf` завжди ставить `'\0'` і каже, скільки було потрібно. **Обрізання — теж помилка**: обрізаний шлях вказує на інший файл.

## 5. Рядок формату

`printf(text)` — текст користувача стає командою. Компілятор це бачить:

```c
#include <stdio.h>

int main(int argc, char **argv) {
    const char *name = argc > 1 ? argv[1] : "guest";
    printf(name);
    printf("%s\n", name);
    return 0;
}
```

```text
⚠ рядок 5: format string is not a string literal (potentially insecure) [-Wformat-security]
▶ guestguest
```

Власні функції друку позначайте `__attribute__((format(printf, 1, 2)))`: тоді перевіряються й вони.

## 6. Імена файлів

Користувач просить `report.txt`, а може попросити шлях із `..`. Найнадійніше — не приймати шляхів узагалі, лише ім'я з дозволених символів:

```c
#include <ctype.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>

static bool safe_name(const char *s) {
    size_t n = strlen(s);
    if (n == 0 || n > 64 || s[0] == '.') return false;
    for (; *s; s++) if (!isalnum((unsigned char)*s) && *s != '.' && *s != '-' && *s != '_') return false;
    return true;
}

int main(void) {
    const char *names[] = {"report-1.txt", "../secret", ".hidden", "a b", ""};
    for (int i = 0; i < 5; i++) printf("%d ", safe_name(names[i]));
    putchar('\n');
    return 0;
}
```

```text
▶ 1 0 0 0 0
```

Далі: `openat` від відкритої теки з `O_NOFOLLOW`; тимчасові файли — `mkstemp`, ніколи не вгадуване ім'я в `/tmp`. І не «перевірити, потім відкрити», а відкрити й перевіряти дескриптор ([26-files-and-descriptors.md](26-files-and-descriptors.md)).

## 7. Секрети

**Стерти.** `memset` перед `free` компілятор має право викинути: ніхто ж не читає. Є `memset_explicit` (C23), `explicit_bzero` (Linux, BSD), `memset_s` (macOS).

**Порівняти.** `memcmp` зупиняється на першій різниці, і час видає, скільки байтів вгадано. Для токенів і підписів — порівняння, що завжди проходить усе:

```c
#include <stdio.h>

static int same_secret(const unsigned char *a, const unsigned char *b, size_t n) {
    unsigned char diff = 0;
    for (size_t i = 0; i < n; i++) diff |= a[i] ^ b[i];
    return diff == 0;
}

int main(void) {
    const unsigned char a[] = "token-1", b[] = "token-1", c[] = "xoken-1";
    printf("%d %d\n", same_secret(a, b, 7), same_secret(a, c, 7));
    return 0;
}
```

```text
▶ 1 0
```

**Випадковість.** `rand()` передбачуваний. Для ключів — `getrandom`, `arc4random_buf`, `/dev/urandom`.

**Криптографію не пишуть самі.** libsodium.

## 8. Захисна збірка

| Прапорець | Що робить |
|---|---|
| `-Wall -Wextra -Wformat=2 -Wconversion` | знаходить до запуску |
| `-D_FORTIFY_SOURCE=3 -O2` | перевіряє межі в `memcpy`, `snprintf`, коли розмір відомий |
| `-fstack-protector-strong` | контрольне значення перед адресою повернення |
| `-fPIE -pie` | випадкові адреси коду |
| `-ftrivial-auto-var-init=zero` | нулі в неініціалізованих локальних |
| `-Wl,-z,relro,-z,now` (Linux) | таблиці адрес лише для читання |

Подивімося на другий у дії. Розмір приходить під час роботи, тож компілятор мовчить:

```c
#include <stdio.h>
#include <string.h>

int main(int argc, char **argv) {
    char small[8];
    size_t n = (size_t)argc * 20;
    char big[64] = "0123456789012345678901234567890";
    puts("before");
    fflush(stdout);
    memcpy(small, big, n);
    printf("%c %s\n", small[0], argv[0]);
    return 0;
}
```

```text
▶ before
💥 сигнал SIGTRAP
```

Програма зупинилася **до** псування пам'яті. Це не виправляє помилку, а перетворює небезпечну на просте падіння. Тому й «захист у глибину»: кілька шарів, бо кожен має дірки.

Санітайзери — для тестів, не для випуску: вони повільні й не задумані як захист.

## 9. Найменші права

Навіть ідеальний код колись помилиться. Обмежте, що станеться далі: не від `root`; окремий процес для розбору чужих файлів; пісочниця (`seccomp`, `pledge`, контейнер без зайвих прав).

А для нового коду, що розбирає чужі байти, чесно спитайте себе, чи потрібен саме C. Безпечна мова прибирає цілі рядки з таблиці вище.

## Ключовий приклад: функція, якою важко помилитися

Потрібно скопіювати текст користувача в поле структури.

**Спосіб 1 — `strcpy(u->name, input)`.** Не знає місткості. Небезпечно завжди.

**Спосіб 2 — перевірка на місці.** `if (strlen(input) < sizeof u->name) strcpy(…)`. Правильно, але повторюється в тридцяти місцях, і в одному забудуть.

**Спосіб 3 — тип, що знає свою місткість,** і одна функція, через яку проходять усі.

```c
#include <stdbool.h>
#include <stdio.h>
#include <string.h>

struct buffer { char *data; size_t len, cap; bool overflow; };

#define BUFFER(array) ((struct buffer){ (array), 0, sizeof(array), false })

static void put(struct buffer *b, const char *s) {
    size_t n = strlen(s);
    if (b->overflow || n >= b->cap - b->len) {
        b->overflow = true;
        return;
    }
    memcpy(b->data + b->len, s, n + 1);
    b->len += n;
}

int main(void) {
    char text[16] = "";
    struct buffer b = BUFFER(text);
    put(&b, "hello, ");
    put(&b, "Ann");
    printf("%s %d\n", text, b.overflow);
    put(&b, " and everybody else");
    printf("%s %d\n", text, b.overflow);
    return 0;
}
```

```text
▶ hello, Ann 0
▶ hello, Ann 1
```

**Урок:** безпека, що тримається на пам'яті програміста, закінчиться. Зробіть правильний шлях найкоротшим.

## Кілька способів зрозуміти

- **Митниця, а не охоронець у кожній кімнаті.** Перевірка на вході, далі — довіра до типу.
- **Швейцарський сир.** У кожному шарі дірки; небезпечно, коли вони збіглися.
- **Договір.** Вказівник без довжини — договір без суми.

## Передбачте

1. `if (len <= 100) memcpy(buf, data, len);` де `int len` прийшло з мережі. Чим погано?

*Міркування:* −1 пройде перевірку, а в `memcpy` стане величезним `size_t`. Довжини — беззнакові.

2. `free(user)`, а нижче `log(user->name)`. Тести проходять. Чи є небезпека?

*Міркування:* так. Пам'ять могли віддати під чужі дані, і в журнал потрапить будь-що.

3. Чи захистить `-fstack-protector` від переповнення на купі?

*Міркування:* ні, він стежить лише за стеком. Шари не взаємозамінні.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `printf(input)` | текст керує друком | `printf("%s", input)` |
| `strncpy` і забути `'\0'` | читання далі | `snprintf` |
| Ігнорувати обрізання | інший файл, інша команда | вважати помилкою |
| `memset` секрету перед `free` | компілятор прибрав | `memset_explicit` та рідні |
| `rand()` для токена | вгадується | `getrandom`, `arc4random_buf` |
| Чорний список символів | завжди щось забули | білий список |

## Шпаргалка

- Перевірка на вході, за дозволом, з межею за змістом.
- Вказівник завжди з довжиною; `size_t`; `len > cap - used`.
- `snprintf` і перевірка результату; `"%s"`.
- Один власник пам'яті; `= {0}`.
- Прапорці захисту у випуску, санітайзери й фаззер — у тестах.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `-D_FORTIFY_SOURCE` не працює з `-O0`?

**2.** Яке з імен пропустити білому списку `[a-z0-9-]{1,20}`: `my-file`, `My`, порожнє, `a/b`?

### Рівень 2. Знайти й виправити

**3.** Знайдіть три помилки.

```c
char *read_name(FILE *f) {
    char name[32];
    fscanf(f, "%s", name);
    printf(name);
    return name;
}
```

**4.** Що не так у перевірці `if (offset + length <= size)`?

**5.** Знайдіть санітайзером:

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char tag[4];
    strncpy(tag, "ABCD", sizeof tag);
    printf("%zu\n", strlen(tag));
    return 0;
}
```

### Рівень 3. Написати

**6.** Напишіть безпечне читання цілого з рядка в заданих межах.

**7.** Напишіть `dup_array(const void *src, size_t count, size_t size)`, що не дасть замалого блоку.

### Рівень 4. Глибше

**8.** Чому проєкти не «просто виправлять» усі помилки пам'яті, маючи санітайзери й фаззери?

**9.** Навіщо окремий процес для декодування картинок, якщо декодер перевірено?

### Відповіді

1. Розміри об'єктів компілятор виводить під час оптимізації. Без неї перевірку нема з чим порівнювати.

2. Лише `my-file`.

3. `%s` без межі; `printf(name)`; повернено адресу локального масиву. Правильно: `%31s` з перевіркою результату (або `fgets`), `printf("%s", name)`, буфер від викликача.

4. Сума може переповнитися й стати малою. `if (offset <= size && length <= size - offset)`.

5. Результат:

   ```text
   💥 рядок 7: AddressSanitizer: stack-buffer-overflow
   ```

   Чотири літери зайняли все, `'\0'` не поставлено, і `strlen` пішла далі.

6. Один з розв'язків:

   ```c
   #include <errno.h>
   #include <stdbool.h>
   #include <stdio.h>
   #include <stdlib.h>

   static bool parse_int(const char *s, long lo, long hi, long *out) {
       char *end;
       errno = 0;
       long v = strtol(s, &end, 10);
       if (errno || end == s || *end || v < lo || v > hi) return false;
       *out = v;
       return true;
   }

   int main(void) {
       const char *tests[] = {"42", "-1", "12abc", "", "99999999999999999999"};
       for (int i = 0; i < 5; i++) {
           long v = 0;
           bool ok = parse_int(tests[i], 0, 100, &v);
           printf("%d:%ld ", ok, v);
       }
       putchar('\n');
       return 0;
   }
   ```

   ```text
   ▶ 1:42 0:0 0:0 0:0 0:0
   ```

7. Один з розв'язків:

   ```c
   #include <stdint.h>
   #include <stdio.h>
   #include <stdlib.h>
   #include <string.h>

   static void *dup_array(const void *src, size_t count, size_t size) {
       if (!count || !size || count > SIZE_MAX / size) return NULL;
       void *p = malloc(count * size);
       return p ? memcpy(p, src, count * size) : NULL;
   }

   int main(void) {
       int a[] = {1, 2, 3};
       int *b = dup_array(a, 3, sizeof *a);
       printf("%d %d\n", b ? b[2] : -1, dup_array(a, SIZE_MAX / 2, 4) == NULL);
       free(b);
       return 0;
   }
   ```

   ```text
   ▶ 3 1
   ```

8. Інструменти бачать лише виконані шляхи. Помилка в рідкісному поєднанні лишається. Тому поєднують: інструменти для старого коду, безпечна мова для нового, ізоляція для обох.

9. Зламаний декодер усередині браузера має доступ до всього. В окремому процесі без прав він може лише повернути погану картинку. Межа процесу не залежить від того, чи знайшли ми всі помилки.
