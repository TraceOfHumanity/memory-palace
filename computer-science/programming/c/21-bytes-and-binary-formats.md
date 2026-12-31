# C: байти й двійкові формати

PNG, TCP, SQLite, ELF — усе це домовленості про те, який байт що означає. C дозволяє записати структуру у файл одним `fwrite`, і це пастка: на іншій машині або з іншим компілятором той самий файл прочитається інакше. Тут — як читати й писати байти так, щоб формат належав **вам**, а не компілятору.

Пов'язані нотатки: [03-data-types.md](03-data-types.md), [11-structs-unions-enums.md](11-structs-unions-enums.md), [17-input-output.md](17-input-output.md), [18-undefined-behavior.md](18-undefined-behavior.md), [[06 Представлення чисел]], [[07 Бітові операції]].

---

## 1. Порядок байтів

Число `0x12345678` займає чотири байти. Який перший?

```c
#include <stdint.h>
#include <stdio.h>

static void dump(const void *p, size_t n) {
    const unsigned char *b = p;
    for (size_t i = 0; i < n; i++) printf("%02x ", b[i]);
}

int main(void) {
    uint32_t x = 0x12345678;
    uint16_t y = 0xABCD;
    dump(&x, sizeof x);
    printf("| ");
    dump(&y, sizeof y);
    putchar('\n');
    return 0;
}
```

```text
▶ 78 56 34 12 | cd ab
```

- **Little-endian** — молодший байт перший: x86, ARM, RISC-V.
- **Big-endian** — старший перший, як ми пишемо на папері: мережеві протоколи, PNG, Java-класи.

У регістрі порядку немає. Він з'являється лише тоді, коли число **кладуть у пам'ять** або віддають назовні.

## 2. Писати по байтах

Зсуви діють на **значення**, тож однакові на будь-якій машині:

```c
#include <stdint.h>
#include <stdio.h>

static void put_be32(unsigned char *p, uint32_t v) {
    p[0] = (unsigned char)(v >> 24);
    p[1] = (unsigned char)(v >> 16);
    p[2] = (unsigned char)(v >> 8);
    p[3] = (unsigned char)v;
}

static uint32_t get_be32(const unsigned char *p) {
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

int main(void) {
    unsigned char buf[4];
    put_be32(buf, 0xCAFEBABE);
    printf("%02x %02x %02x %02x -> %x\n", buf[0], buf[1], buf[2], buf[3], get_be32(buf));
    return 0;
}
```

```text
▶ ca fe ba be -> cafebabe
```

Приведення `(uint32_t)p[0]` обов'язкове: без нього `p[0]` просунеться до **знакового** `int`, і `0xCA << 24` переповниться — UB.

Питати «який порядок у моєї машини» не треба взагалі. Компілятор упізнає цей запис і дає одну інструкцію `rev` чи `bswap`:

`be.c`

```c
#include <stdint.h>
uint32_t get_be32(const unsigned char *p) {
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}
```

```sh
clang -O2 -S be.c -o - | grep -E '^\s+(ldr|ldrb|rev|orr|ret)'
```

```text
	ldr	w8, [x0]
	rev	w0, w8
	ret
```

## 3. Чому не `fwrite(&header, sizeof header, …)`

```c
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

struct header {
    char magic[3];
    uint32_t size;
    uint16_t flags;
};

int main(void) {
    struct header h;
    memset(&h, 0xEE, sizeof h);
    memcpy(h.magic, "IMG", 3);
    h.size = 1;
    h.flags = 2;
    printf("sizeof %zu, size at %zu\n", sizeof h, offsetof(struct header, size));
    for (size_t i = 0; i < sizeof h; i++) printf("%02x ", ((unsigned char *)&h)[i]);
    putchar('\n');
    return 0;
}
```

```text
▶ sizeof 12, size at 4
▶ 49 4d 47 ee 01 00 00 00 02 00 ee ee
```

Дев'ять байтів даних зайняли дванадцять. Три біди одразу:

1. **Дірки** залежать від компілятора; у них лежить сміття з пам'яті — іноді чужий пароль.
2. **Порядок байтів** залежить від машини.
3. **Додали поле** — старі файли не читаються.

`__attribute__((packed))` прибирає лише дірки, а натомість дає невирівняні поля: `&h.size` тоді — вказівник, яким не можна користуватися як звичайним `uint32_t *`.

## 4. Читач із межами

Головне правило розбору чужих байтів: **перед кожним читанням — перевірка, чи стільки лишилося**. Щоб не писати її сто разів, зробіть читача:

`reader.h`

```c
#include <stddef.h>
#include <stdint.h>
#include <string.h>

struct reader {
    const unsigned char *data;
    size_t left;
    int failed;
};

static inline const unsigned char *take(struct reader *r, size_t n) {
    if (r->failed || n > r->left) {
        r->failed = 1;
        return NULL;
    }
    const unsigned char *p = r->data;
    r->data += n;
    r->left -= n;
    return p;
}

static inline uint32_t read_be(struct reader *r, size_t bytes) {
    const unsigned char *p = take(r, bytes);
    uint32_t v = 0;
    for (size_t i = 0; p && i < bytes; i++) v = v << 8 | p[i];
    return v;
}
```

```c
#include <stdio.h>
#include "reader.h"

int main(void) {
    const unsigned char packet[] = {'M', 'S', 0, 5, 'h', 'e', 'l', 'l', 'o', 0, 9, 'x'};
    struct reader r = { packet, sizeof packet, 0 };
    const unsigned char *magic = take(&r, 2);
    if (!magic || memcmp(magic, "MS", 2)) return 1;
    while (r.left && !r.failed) {
        uint32_t n = read_be(&r, 2);
        const unsigned char *text = take(&r, n);
        if (text) printf("%u bytes: %.*s\n", n, (int)n, (const char *)text);
    }
    printf("failed: %d\n", r.failed);
    return 0;
}
```

```text
▶ 5 bytes: hello
▶ failed: 1
```

**Липка помилка** `failed` дозволяє прочитати десять полів поспіль і перевірити раз наприкінці. Друге повідомлення обіцяло 9 байтів, а було 1: читач відмовився, а не поліз далі. Саме нестача такої перевірки й дала Heartbleed.

Зверніть увагу на запис `n > r->left`, а не `r->data + n > end`: другий рахує вказівник за межами масиву, тобто UB.

## 5. Числа змінної довжини

Більшість чисел малі. Varint (Protocol Buffers, SQLite, WebAssembly) бере по 7 бітів на байт, а старший біт каже «далі ще є»:

```c
#include <stdint.h>
#include <stdio.h>

static size_t put_varint(unsigned char *p, uint64_t v) {
    size_t n = 0;
    while (v >= 0x80) {
        p[n++] = (unsigned char)(v | 0x80);
        v >>= 7;
    }
    p[n++] = (unsigned char)v;
    return n;
}

static size_t get_varint(const unsigned char *p, size_t len, uint64_t *out) {
    uint64_t v = 0;
    for (size_t i = 0; i < len && i < 10; i++) {
        v |= (uint64_t)(p[i] & 0x7F) << (7 * i);
        if (!(p[i] & 0x80)) {
            *out = v;
            return i + 1;
        }
    }
    return 0;
}

int main(void) {
    uint64_t tests[] = {1, 127, 300, UINT64_MAX};
    for (int i = 0; i < 4; i++) {
        unsigned char buf[10];
        uint64_t back = 0;
        size_t n = put_varint(buf, tests[i]);
        size_t used = get_varint(buf, n, &back);
        printf("%zu:%d ", used, back == tests[i]);
    }
    printf("cut: %zu\n", get_varint((const unsigned char[]){0x80}, 1, &tests[0]));
    return 0;
}
```

```text
▶ 1:1 1:1 2:1 10:1 cut: 0
```

## 6. Перевірка цілості

Байти псуються на диску й у дорозі. **CRC32** ловить випадкові пошкодження:

```c
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static uint32_t crc32(const void *data, size_t n) {
    const unsigned char *p = data;
    uint32_t crc = 0xFFFFFFFFu;
    while (n--) {
        crc ^= *p++;
        for (int k = 0; k < 8; k++) crc = crc >> 1 ^ (0xEDB88320u & -(crc & 1));
    }
    return ~crc;
}

int main(void) {
    char text[] = "123456789";
    printf("%08x ", crc32(text, 9));
    text[4] ^= 1;
    printf("%08x\n", crc32(text, 9));
    return 0;
}
```

```text
▶ cbf43926 f6941096
```

`cbf43926` — еталонне значення для цього рядка, ним перевіряють будь-яку реалізацію. Від **навмисної** зміни CRC не захищає: потрібен HMAC.

## 7. Формат, що переживе зміни

- **Магічні байти** на початку: файл упізнають, а не вгадають.
- **Версія.**
- **Тип і довжина** перед кожним блоком: старий читач пропустить невідоме. Так улаштований PNG.
- **Контрольна сума.**
- Порядок байтів, записаний словами в описі.

## Ключовий приклад: прочитати 16-бітне число з файлу

Два байти `01 02`, формат big-endian, має вийти 258.

**Спосіб 1 — привести вказівник.** `*(uint16_t *)p`. Три помилки: порядок (вийде 513), вирівнювання (`p` може бути непарним), псевдонімування.

**Спосіб 2 — `memcpy` і `ntohs`.** Вирівнювання й псевдонімування законні, порядок виправляє `ntohs` («network to host»).

**Спосіб 3 — зсуви.** Нічого не знати про машину.

```c
#include <arpa/inet.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    unsigned char p[] = {1, 2};
    uint16_t raw, net;
    memcpy(&raw, p, 2);
    net = ntohs(raw);
    printf("raw %u, ntohs %u, shifts %u\n", raw, net, (unsigned)(p[0] << 8 | p[1]));
    return 0;
}
```

```text
▶ raw 513, ntohs 258, shifts 258
```

**Урок:** описуйте формат, а не свою пам'ять. Тоді код не питає, на чому він запущений.

## Кілька способів зрозуміти

- **Адреса на конверті.** Хтось пише від країни до будинку, хтось навпаки. Обидва способи добрі, якщо домовилися.
- **Валіза й шафа.** Структура — шафа з порожніми полицями для зручності. Формат — валіза: речі поспіль, без повітря.
- **Митниця.** Кожен байт іззовні підозрілий, доки не пройшов перевірку.

## Передбачте

1. `char c = 0xFF; printf("%02x", c);` — що вийде?

*Міркування:* там, де `char` знаковий, `ffffffff`: від'ємне число просунулося до `int`. Тому для байтів — `unsigned char`.

2. Файл записано на Intel, прочитано на Apple M через `fread` структури. Чи збіжиться?

*Міркування:* найпевніше так: обидві платформи little-endian з однаковим вирівнюванням. Саме тому помилка роками лишається непоміченою.

3. Чи можна порівняти дві структури через `memcmp`?

*Міркування:* ні: у дірках може бути різне сміття за однакових полів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `fwrite` структури як формат | не читається деінде, витік пам'яті | по полях |
| `p[0] << 24` без приведення | UB для байтів від 0x80 | `(uint32_t)p[0]` |
| Довжина з файлу без перевірки | читання чужої пам'яті | порівняти з залишком |
| `offset + len > size` | переповнення суми | `len > size - offset` |
| Відкрити файл без `"b"` на Windows | `\n` перетворюються | `"rb"`, `"wb"` |
| `packed` і вказівник на поле | невирівняний доступ | копія через `memcpy` |

## Шпаргалка

- Назовні — по байтах, зсувами.
- Байт — `unsigned char` або `uint8_t`.
- Перед читанням: `n > left`?
- Заголовок: магія, версія, довжина, сума.
- `ntohs`/`htonl` — для полів `sockaddr`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Як лежать у пам'яті ARM байти числа `0x00FF1234u`?

**2.** Чому UTF-8 не має проблеми з порядком байтів, а UTF-16 має?

### Рівень 2. Прокрутіть у голові

**3.** Закодуйте varint для 300.

**4.** Що виведе програма?

```c
#include <stdint.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    unsigned char bytes[4] = {0, 0, 128, 63};
    float f;
    memcpy(&f, bytes, sizeof f);
    printf("%g\n", f);
    return 0;
}
```

### Рівень 3. Написати

**5.** Надрукуйте дамп пам'яті у вигляді «зсув, шістнадцяткові байти, символи», як `xxd`.

**6.** Прочитайте з байтів BMP-файлу ширину й висоту: магія `BM`, ширина — `int32` little-endian за зсувом 18, висота — за 22. Відмовте, якщо даних мало.

**7.** Відобразіть знакові числа на беззнакові так, щоб малі за модулем лишалися малими (zigzag: 0, −1, 1, −2 → 0, 1, 2, 3).

### Рівень 4. Глибше

**8.** Заголовок обіцяє `count` записів по 16 байтів. Чому перевірка `count * 16 <= left` хибна для 32-бітного `count`?

**9.** Чому SQLite і Git зберігають числа у big-endian, хоча майже всі процесори little-endian?

### Відповіді

1. `34 12 ff 00`.

2. Одиниця UTF-8 — один байт, переставляти нічого. В UTF-16 одиниця — два байти, тому вигадали позначку BOM.

3. 300 = `10 0101100`. Молодші сім бітів `0101100` з ознакою продовження — `AC`, решта `10` — `02`. Отже `AC 02`.

4. `1`. Байти little-endian дають `0x3F800000`: знак 0, порядок 127, мантиса 0.

5. Один з розв'язків:

   ```c
   #include <ctype.h>
   #include <stdio.h>

   static void hexdump(const void *data, size_t n) {
       const unsigned char *p = data;
       for (size_t row = 0; row < n; row += 8) {
           printf("%04zx  ", row);
           for (size_t i = 0; i < 8; i++) {
               if (row + i < n) printf("%02x ", p[row + i]);
               else printf("   ");
           }
           putchar(' ');
           for (size_t i = row; i < n && i < row + 8; i++) putchar(isprint(p[i]) ? p[i] : '.');
           putchar('\n');
       }
   }

   int main(void) {
       hexdump("Hello,\nworld", 13);
       return 0;
   }
   ```

   ```text
   ▶ 0000  48 65 6c 6c 6f 2c 0a 77  Hello,.w
   ▶ 0008  6f 72 6c 64 00           orld.
   ```

6. Один з розв'язків:

   ```c
   #include <stdint.h>
   #include <stdio.h>

   static uint32_t le32(const unsigned char *p) {
       return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
   }

   static int bmp_size(const unsigned char *d, size_t n, uint32_t *w, uint32_t *h) {
       if (n < 26 || d[0] != 'B' || d[1] != 'M') return -1;
       *w = le32(d + 18);
       *h = le32(d + 22);
       return 0;
   }

   int main(void) {
       unsigned char file[26] = {'B', 'M', [18] = 0x80, 2, [22] = 0xE0, 1};
       uint32_t w = 0, h = 0;
       int bad = bmp_size(file, sizeof file, &w, &h);
       printf("%d: %u x %u; short: %d\n", bad, w, h, bmp_size(file, 20, &w, &h));
       return 0;
   }
   ```

   ```text
   ▶ 0: 640 x 480; short: -1
   ```

7. Один з розв'язків:

   ```c
   #include <stdint.h>
   #include <stdio.h>

   static uint32_t zigzag(int32_t n) { return (uint32_t)n << 1 ^ (n < 0 ? UINT32_MAX : 0); }
   static int32_t unzigzag(uint32_t z) { return (int32_t)(z >> 1 ^ (0u - (z & 1))); }

   int main(void) {
       int32_t tests[] = {0, -1, 1, -2, INT32_MIN};
       for (int i = 0; i < 5; i++) {
           uint32_t z = zigzag(tests[i]);
           printf("%u%s ", z, unzigzag(z) == tests[i] ? "" : "!");
       }
       putchar('\n');
       return 0;
   }
   ```

   ```text
   ▶ 0 1 2 3 4294967295
   ```
   Без цього −1 у varint зайняв би десять байтів.

8. Добуток переповниться: `count = 0x10000001` дає 16. Перевірка пройде, а цикл піде далеко за межі. Правильно: `count <= left / 16`.

9. Big-endian числа, порівняні байт за байтом (`memcmp`), ідуть у числовому порядку, а шістнадцятковий дамп читається людиною. Ціна перестановки — одна інструкція.
