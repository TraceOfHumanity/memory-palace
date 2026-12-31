# C: проєкт — сховище «ключ — значення»

Напишемо базу даних, яка переживає вимкнення світла. Ідея одна й проста: **ніколи не змінювати записане, лише дописувати в кінець**. Так влаштований Bitcask, а журнали PostgreSQL і SQLite стоять на тому самому. Тут зійдеться майже все з курсу: двійковий формат, хеш-таблиця, файли, помилки, тести.

Пов'язані нотатки: [21-bytes-and-binary-formats.md](21-bytes-and-binary-formats.md), [22-generic-data-structures.md](22-generic-data-structures.md), [26-files-and-descriptors.md](26-files-and-descriptors.md), [24-testing-and-debugging.md](24-testing-and-debugging.md), [20-error-handling.md](20-error-handling.md).

---

## 1. Задум

```text
файл:   [crc|klen|vlen|key|value] [crc|klen|vlen|key|value] [crc|klen|TOMB|key] …
пам'ять: таблиця  key → (зсув значення, довжина)
```

- **Записати** — дописати запис, оновити таблицю.
- **Прочитати** — знайти зсув у таблиці, одне читання з файлу.
- **Видалити** — дописати **надгробок**.
- **Відкрити** — прочитати файл від початку й відбудувати таблицю.
- **Обірваний хвіст** — контрольна сума не збіглася: відрізати.

## 2. Інтерфейс

`kv.h`

```c
#include <stddef.h>
#include <stdint.h>

struct kv;
enum kv_status { KV_OK, KV_NOT_FOUND, KV_TOO_BIG, KV_NO_MEMORY, KV_IO };

enum kv_status kv_open(const char *path, struct kv **out);
enum kv_status kv_set(struct kv *db, const char *key, const void *value, size_t n);
enum kv_status kv_get(struct kv *db, const char *key, void *buf, size_t cap, size_t *n);
enum kv_status kv_delete(struct kv *db, const char *key);
enum kv_status kv_sync(struct kv *db);
enum kv_status kv_compact(struct kv *db);
size_t kv_count(const struct kv *db);
uint64_t kv_file_size(const struct kv *db);
void kv_close(struct kv *db);
```

Структура непрозора: користувач не бачить полів, і їх можна міняти. Кожна функція каже, що сталося; `NOT_FOUND` — не аварія, а звичайна відповідь.

## 3. Реалізація

`kv.c`

```c
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "kv.h"

enum { HEAD = 12, MAX_KEY = 1024, MAX_VALUE = 1 << 20 };
static const uint32_t TOMB = UINT32_MAX;

struct slot { char *key; uint64_t offset; uint32_t len; int live; };
struct kv { int fd; char *path; uint64_t end; struct slot *slots; size_t cap, used, live; };

static uint32_t crc32(uint32_t crc, const unsigned char *p, size_t n) {
    crc = ~crc;
    while (n--) {
        crc ^= *p++;
        for (int k = 0; k < 8; k++) crc = crc >> 1 ^ (0xEDB88320u & -(crc & 1));
    }
    return ~crc;
}

static void put32(unsigned char *p, uint32_t v) {
    for (int i = 0; i < 4; i++) p[i] = (unsigned char)(v >> 8 * i);
}
static uint32_t get32(const unsigned char *p) {
    return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static int write_at(int fd, const unsigned char *p, size_t n, uint64_t at) {
    while (n) {
        ssize_t w = pwrite(fd, p, n, (off_t)at);
        if (w < 0 && errno == EINTR) continue;
        if (w <= 0) return -1;
        p += w;
        n -= (size_t)w;
        at += (uint64_t)w;
    }
    return 0;
}

static ssize_t read_at(int fd, unsigned char *p, size_t n, uint64_t at) {
    size_t got = 0;
    while (got < n) {
        ssize_t r = pread(fd, p + got, n - got, (off_t)(at + got));
        if (r < 0 && errno == EINTR) continue;
        if (r < 0) return -1;
        if (r == 0) break;
        got += (size_t)r;
    }
    return (ssize_t)got;
}

static struct slot *find(struct slot *slots, size_t cap, const char *key) {
    uint64_t h = 14695981039346656037u;
    for (const char *s = key; *s; s++) h = (h ^ (unsigned char)*s) * 1099511628211u;
    size_t i = h & (cap - 1);
    while (slots[i].key && strcmp(slots[i].key, key)) i = (i + 1) & (cap - 1);
    return &slots[i];
}

static enum kv_status index_reserve(struct kv *db, const char *key, struct slot **out) {
    if ((db->used + 1) * 4 > db->cap * 3) {
        size_t cap = db->cap * 2;
        struct slot *slots = calloc(cap, sizeof *slots);
        if (!slots) return KV_NO_MEMORY;
        for (size_t i = 0; i < db->cap; i++) if (db->slots[i].key) *find(slots, cap, db->slots[i].key) = db->slots[i];
        free(db->slots);
        db->slots = slots;
        db->cap = cap;
    }
    struct slot *s = find(db->slots, db->cap, key);
    if (!s->key) {
        if (!(s->key = strdup(key))) return KV_NO_MEMORY;
        db->used++;
    }
    *out = s;
    return KV_OK;
}

static void index_set(struct kv *db, struct slot *s, uint64_t offset, uint32_t len) {
    int live = len != TOMB;
    db->live += (size_t)live;
    db->live -= (size_t)s->live;
    s->live = live;
    s->offset = offset;
    s->len = len;
}

static enum kv_status append(struct kv *db, const char *key, const void *value, uint32_t len) {
    size_t klen = strlen(key), vlen = len == TOMB ? 0 : len, total = HEAD + klen + vlen;
    if (klen == 0 || klen > MAX_KEY || vlen > MAX_VALUE) return KV_TOO_BIG;
    struct slot *s;
    enum kv_status status = index_reserve(db, key, &s);
    if (status) return status;
    unsigned char *record = malloc(total);
    if (!record) return KV_NO_MEMORY;
    put32(record + 4, (uint32_t)klen);
    put32(record + 8, len);
    memcpy(record + HEAD, key, klen);
    if (vlen) memcpy(record + HEAD + klen, value, vlen);
    put32(record, crc32(0, record + 4, total - 4));
    int bad = write_at(db->fd, record, total, db->end);
    free(record);
    if (bad) return KV_IO;
    index_set(db, s, db->end + HEAD + klen, len);
    db->end += total;
    return KV_OK;
}

static enum kv_status recover(struct kv *db) {
    enum { MAX = HEAD + MAX_KEY + MAX_VALUE };
    unsigned char *buf = malloc(MAX);
    if (!buf) return KV_NO_MEMORY;
    enum kv_status status = KV_OK;
    for (;;) {
        ssize_t got = read_at(db->fd, buf, HEAD, db->end);
        if (got < 0) status = KV_IO;
        if (got != HEAD) break;
        uint32_t klen = get32(buf + 4), len = get32(buf + 8), vlen = len == TOMB ? 0 : len;
        if (klen == 0 || klen > MAX_KEY || vlen > MAX_VALUE) break;
        size_t body = (size_t)klen + vlen;
        got = read_at(db->fd, buf + HEAD, body, db->end + HEAD);
        if (got < 0) status = KV_IO;
        if (got != (ssize_t)body || get32(buf) != crc32(0, buf + 4, 8 + body)) break;
        char key[MAX_KEY + 1];
        memcpy(key, buf + HEAD, klen);
        key[klen] = '\0';
        struct slot *s;
        if ((status = index_reserve(db, key, &s))) break;
        index_set(db, s, db->end + HEAD + klen, len);
        db->end += HEAD + body;
    }
    free(buf);
    if (!status && ftruncate(db->fd, (off_t)db->end)) status = KV_IO;
    return status;
}

enum kv_status kv_open(const char *path, struct kv **out) {
    enum kv_status status = KV_NO_MEMORY;
    struct kv *db = calloc(1, sizeof *db);
    if (!db) return status;
    db->fd = -1;
    db->cap = 16;
    db->slots = calloc(db->cap, sizeof *db->slots);
    db->path = strdup(path);
    if (!db->slots || !db->path) goto fail;
    status = KV_IO;
    db->fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (db->fd < 0) goto fail;
    if ((status = recover(db))) goto fail;
    *out = db;
    return KV_OK;
fail:
    kv_close(db);
    return status;
}

enum kv_status kv_set(struct kv *db, const char *key, const void *value, size_t n) {
    return n > MAX_VALUE ? KV_TOO_BIG : append(db, key, value, (uint32_t)n);
}

enum kv_status kv_get(struct kv *db, const char *key, void *buf, size_t cap, size_t *n) {
    struct slot *s = find(db->slots, db->cap, key);
    if (!s->key || !s->live) return KV_NOT_FOUND;
    *n = s->len;
    if (s->len > cap) return KV_TOO_BIG;
    return read_at(db->fd, buf, s->len, s->offset) == (ssize_t)s->len ? KV_OK : KV_IO;
}

enum kv_status kv_delete(struct kv *db, const char *key) {
    struct slot *s = find(db->slots, db->cap, key);
    return s->key && s->live ? append(db, key, NULL, TOMB) : KV_NOT_FOUND;
}

enum kv_status kv_sync(struct kv *db) { return fsync(db->fd) ? KV_IO : KV_OK; }
size_t kv_count(const struct kv *db) { return db->live; }
uint64_t kv_file_size(const struct kv *db) { return db->end; }

void kv_close(struct kv *db) {
    if (!db) return;
    for (size_t i = 0; db->slots && i < db->cap; i++) free(db->slots[i].key);
    free(db->slots);
    free(db->path);
    if (db->fd >= 0) close(db->fd);
    free(db);
}

enum kv_status kv_compact(struct kv *db) {
    char tmp[1024];
    if (snprintf(tmp, sizeof tmp, "%s.tmp", db->path) >= (int)sizeof tmp) return KV_TOO_BIG;
    unlink(tmp);
    struct kv *fresh = NULL;
    enum kv_status status = kv_open(tmp, &fresh);
    unsigned char *buf = malloc(MAX_VALUE);
    if (!status && !buf) status = KV_NO_MEMORY;
    for (size_t i = 0; !status && i < db->cap; i++) {
        struct slot *s = &db->slots[i];
        if (!s->key || !s->live) continue;
        if (read_at(db->fd, buf, s->len, s->offset) != (ssize_t)s->len) status = KV_IO;
        else status = append(fresh, s->key, buf, s->len);
    }
    free(buf);
    if (!status) status = kv_sync(fresh);
    if (!status && rename(tmp, db->path)) status = KV_IO;
    if (status) {
        kv_close(fresh);
        unlink(tmp);
        return status;
    }
    char *path = fresh->path;
    fresh->path = db->path;
    db->path = path;
    struct kv old = *db;
    *db = *fresh;
    *fresh = old;
    kv_close(fresh);
    return KV_OK;
}
```

На що дивитися:

- **Спершу місце в таблиці, потім файл.** Якби пам'ять скінчилася після запису, файл і таблиця розійшлися б. Усе, що може не вдатися, робимо до точки неповернення.
- **CRC покриває довжини**, а не лише дані: інакше пошкоджена довжина повела б читача невідь-куди. Та й перед читанням довжини мають межі.
- **Невдалий запис нічого не ламає**: `db->end` не зрушив, наступний запис ляже поверх обірваного.
- **Стиснення** пише нову базу поруч і підміняє одним `rename`. Впали посередині — ціла стара.

## 4. Користування

`demo.c`

```c
#include <stdio.h>
#include <string.h>
#include "kv.h"

static void show(struct kv *db, const char *key) {
    char buf[64];
    size_t n = 0;
    enum kv_status s = kv_get(db, key, buf, sizeof buf, &n);
    if (s == KV_OK) printf("%s = %.*s\n", key, (int)n, buf);
    else printf("%s: status %d\n", key, s);
}

int main(void) {
    struct kv *db;
    if (kv_open("demo.db", &db)) return 1;
    kv_set(db, "name", "Ann", 3);
    kv_set(db, "city", "Lviv", 4);
    kv_set(db, "name", "Bob", 3);
    kv_delete(db, "city");
    kv_close(db);

    if (kv_open("demo.db", &db)) return 1;
    show(db, "name");
    show(db, "city");
    printf("%zu live, %llu bytes; ", kv_count(db), (unsigned long long)kv_file_size(db));
    if (kv_compact(db)) return 1;
    printf("compacted: %llu bytes\n", (unsigned long long)kv_file_size(db));
    show(db, "name");
    kv_close(db);
    return 0;
}
```

```sh
clang -Wall -Wextra -g -fsanitize=address,undefined demo.c kv.c -o demo && ./demo
xxd demo.db
```

```text
$ clang -Wall -Wextra -g -fsanitize=address,undefined demo.c kv.c -o demo && ./demo
name = Bob
city: status 1
1 live, 74 bytes; compacted: 19 bytes
name = Bob
$ xxd demo.db
00000000: bd71 f183 0400 0000 0300 0000 6e61 6d65  .q..........name
00000010: 426f 62                                  Bob
```

У дампі видно все: 4 байти суми, `04` — довжина ключа, `03` — значення, далі `nameBob`.

## 5. Випадковий тест проти простої моделі

Модель — звичайний масив. Тисячі випадкових дій, після кожної серії — закрити, відкрити й порівняти:

`model.c`

```c
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include "kv.h"

enum { KEYS = 40 };
static uint32_t state = 12345;
static uint32_t rnd(uint32_t n) {
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    return state % n;
}

int main(void) {
    static char model[KEYS][16];
    static int present[KEYS];
    struct kv *db;
    unlink("model.db");
    if (kv_open("model.db", &db)) return 1;
    int checks = 0;
    for (int step = 0; step < 20000; step++) {
        uint32_t k = rnd(KEYS), what = rnd(100);
        char key[16];
        snprintf(key, sizeof key, "key-%u", k);
        if (what < 60) {
            snprintf(model[k], sizeof model[k], "v%u", rnd(1000000));
            present[k] = 1;
            if (kv_set(db, key, model[k], strlen(model[k]))) return 1;
        } else if (what < 80) {
            enum kv_status expected = present[k] ? KV_OK : KV_NOT_FOUND;
            present[k] = 0;
            if (kv_delete(db, key) != expected) return printf("delete differs at %d\n", step), 1;
        } else {
            char buf[16];
            size_t n = 0;
            enum kv_status s = kv_get(db, key, buf, sizeof buf, &n);
            if (s != (present[k] ? KV_OK : KV_NOT_FOUND) || (!s && (n != strlen(model[k]) || memcmp(buf, model[k], n)))) return printf("get differs at %d\n", step), 1;
            checks++;
        }
        if (rnd(1000) == 0 && kv_compact(db)) return 1;
        if (rnd(500) == 0) {
            kv_close(db);
            if (kv_open("model.db", &db)) return 1;
        }
    }
    int live = 0;
    for (int i = 0; i < KEYS; i++) live += present[i];
    printf("%d reads agree, count %s\n", checks, (size_t)live == kv_count(db) ? "agrees" : "differs");
    kv_close(db);
    return 0;
}
```

```sh
clang -Wall -Wextra -g -fsanitize=address,undefined model.c kv.c -o model && ./model
```

```text
4038 reads agree, count agrees
```

## 6. Тест «вимкнули світло»

Обрізаємо файл у **кожному** можливому місці. База завжди має відкритися й показати початок історії — без сміття:

`crash.c`

```c
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include "kv.h"

int main(void) {
    unsigned char bytes[4096];
    struct kv *db;
    unlink("full.db");
    if (kv_open("full.db", &db)) return 1;
    for (int i = 0; i < 20; i++) {
        char key[8], value[8];
        snprintf(key, sizeof key, "k%d", i);
        snprintf(value, sizeof value, "v%d", i);
        if (kv_set(db, key, value, strlen(value))) return 1;
    }
    kv_close(db);
    FILE *f = fopen("full.db", "rb");
    if (!f) return 1;
    size_t size = fread(bytes, 1, sizeof bytes, f);
    fclose(f);
    int cuts = 0, wrong = 0;
    for (size_t cut = 0; cut <= size; cut++, cuts++) {
        if (!(f = fopen("cut.db", "wb"))) return 1;
        fwrite(bytes, 1, cut, f);
        fclose(f);
        if (kv_open("cut.db", &db)) return 1;
        size_t live = kv_count(db);
        for (size_t i = 0; i < 20; i++) {
            char key[8], buf[8];
            size_t n;
            snprintf(key, sizeof key, "k%zu", i);
            wrong += (kv_get(db, key, buf, sizeof buf, &n) == KV_OK) != (i < live);
        }
        wrong += kv_set(db, "after", "x", 1) != KV_OK || kv_count(db) != live + 1;
        kv_close(db);
    }
    int flipped = 0;
    for (size_t at = 0; at < size; at++) {
        if (!(f = fopen("cut.db", "wb"))) return 1;
        bytes[at] ^= 0x10;
        fwrite(bytes, 1, size, f);
        bytes[at] ^= 0x10;
        fclose(f);
        if (kv_open("cut.db", &db)) return 1;
        flipped += kv_count(db) < 20;
        kv_close(db);
    }
    printf("%d cuts, %d wrong; %d of %zu damaged bytes noticed\n", cuts, wrong, flipped, size);
    return 0;
}
```

```sh
clang -Wall -Wextra -g -fsanitize=address,undefined crash.c kv.c -o crash && ./crash
```

```text
341 cuts, 0 wrong; 340 of 340 damaged bytes noticed
```

Зіпсований біт у будь-якому байті помічено.

## 7. Що обіцяємо

`kv_set` повернув успіх — дані переживуть падіння **програми**: вони вже в ядрі. Вимкнення **живлення** переживе лише те, після чого був `kv_sync`. Це свідомий вибір: `fsync` на кожен запис — тисячі разів повільніше. Бази роблять **груповий запис**: одна `fsync` на багатьох клієнтів.

Є й вада простого підходу: пошкодження посередині відкидає все, що після нього. Для обірваного хвоста це правильно, для зіпсованого диска — ні. Справжні бази розрізняють ці випадки й відмовляються відкриватися мовчки.

І межа: усі ключі мають уміщатися в пам'ять. Далі — LSM-дерево (RocksDB) або B-дерево (SQLite).

## Ключовий приклад: як змінити значення на диску

**Спосіб 1 — записати поверх.** Світло згасло посередині — ні старого, ні нового. Довше значення не вміститься.

**Спосіб 2 — журнал, потім місце.** Спершу дописати намір у журнал, `fsync`, а тоді змінити сторінку. Так працює PostgreSQL. Після збою журнал програють ще раз.

**Спосіб 3 — журнал і є база.** Наш. Запис найпростіший, ціна — таблиця в пам'яті й час від часу стиснення.

**Урок:** надійність — це порядок дій. Будь-якої миті на диску має лежати щось, з чого можна відновитися.

## Кілька способів зрозуміти

- **Бухгалтерська книга.** Рядків не стирають: дописують виправлення. Стан — підсумок історії.
- **Git.** Нові об'єкти поруч, старі прибирає `gc`.
- **Покажчик у книжці.** Таблиця в пам'яті каже, на якій сторінці читати; сам текст — на диску.

## Передбачте

1. Чому надгробок не можна просто «забути» під час стиснення раніше за всі старі записи?

*Міркування:* у нас один файл, і стиснення переписує все: надгробки зайві. Якби файлів було кілька, старе значення в іншому файлі «воскресло» б.

2. Дві програми відкрили ту саму базу. Що буде?

*Міркування:* кожна має свій `end` і затирає чужі записи. Потрібен `flock` у `kv_open`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `fwrite(&struct)` | формат залежить від машини | по байтах |
| CRC лише для значення | пошкоджена довжина | покрити й заголовок |
| Довіряти довжині з файлу | величезний `malloc` | межі |
| Оновити таблицю до запису | читаємо те, чого немає | після успіху |
| `rename` без `fsync` | порожній файл після збою | спершу `fsync` |

## Шпаргалка

- Дописувати, не міняти; надгробок замість видалення.
- Запис: сума, довжини, дані; відновлення — до першої хибної суми.
- Стиснення: поруч → `fsync` → `rename`.
- Тести: модель, обрізання в кожному місці, зіпсований біт.

## Задачі для закріплення

### Рівень 1. Зрозуміти

**1.** Скільки байтів займе запис `kv_set(db, "ab", "xyz", 3)`?

**2.** Чому `kv_get` повертає довжину навіть тоді, коли буфер замалий?

### Рівень 2. Оцінити

**3.** Мільйон ключів по 20 байтів. Скільки пам'яті візьме таблиця?

**4.** Коли варто стискати?

### Рівень 3. Написати

**5.** Додайте замок, щоб базу не відкрили двоє.

**6.** Напишіть програму командного рядка: `kv FILE set K V`, `get K`, `del K`, із різними кодами виходу.

### Рівень 4. Глибше

**7.** Чому `rename` після `fsync` файлу ще не гарантує, що після збою буде нова база?

**8.** Як дати читачам працювати одночасно з тим, хто пише?

### Відповіді

1. 12 + 2 + 3 = 17.

2. Викликач дізнається, скільки виділити, і повторить.

3. Комірка — 32 байти, а місткість — степінь двійки із заповненням до ¾: 2²¹ комірок, 64 МБ. Плюс ключі: мільйон `malloc` по 32 байти — ще близько 32 МБ.

4. Коли мертвого більше, ніж живого: наприклад, `end` удвічі більший за суму живих записів. Тоді кожен байт переписують у середньому сталу кількість разів, як у векторі, що подвоюється.

5. Один з розв'язків:

   ```c
   #include <fcntl.h>
   #include <stdio.h>
   #include <sys/file.h>
   #include <unistd.h>

   static int open_locked(const char *path) {
       int fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
       if (fd >= 0 && flock(fd, LOCK_EX | LOCK_NB)) {
           close(fd);
           return -1;
       }
       return fd;
   }

   int main(void) {
       int a = open_locked("db"), b = open_locked("db");
       printf("%d %d\n", a >= 0, b >= 0);
       return close(a);
   }
   ```

   ```text
   ▶ 1 0
   ```
   Обережно зі стисненням: `rename` підміняє файл, а замок лишається на **старому**. Тому замок ставлять на окремий файл `db.lock`.

6. `cli.c`

   ```c
   #include <stdio.h>
   #include <string.h>
   #include "kv.h"

   int main(int argc, char **argv) {
       struct kv *db;
       enum kv_status s = KV_OK;
       if (argc < 4) return fprintf(stderr, "usage: kv FILE set K V | get K | del K\n"), 64;
       if (kv_open(argv[1], &db)) return perror(argv[1]), 2;
       if (!strcmp(argv[2], "set") && argc == 5) {
           s = kv_set(db, argv[3], argv[4], strlen(argv[4]));
           if (!s) s = kv_sync(db);
       } else if (!strcmp(argv[2], "get")) {
           static char buf[1 << 20];
           size_t n = 0;
           s = kv_get(db, argv[3], buf, sizeof buf, &n);
           if (!s) printf("%.*s\n", (int)n, buf);
       } else if (!strcmp(argv[2], "del")) {
           s = kv_delete(db, argv[3]);
       } else {
           s = KV_IO;
       }
       kv_close(db);
       return s == KV_OK ? 0 : s == KV_NOT_FOUND ? 1 : 2;
   }
   ```

   ```sh
   clang -Wall -Wextra cli.c kv.c -o kv
   ./kv my.db set lang C; ./kv my.db get lang; ./kv my.db del lang; ./kv my.db get lang; echo "code $?"
   ```

   ```text
   $ clang -Wall -Wextra cli.c kv.c -o kv
   $ ./kv my.db set lang C; ./kv my.db get lang; ./kv my.db del lang; ./kv my.db get lang; echo "code $?"
   C
   code 1
   ```

7. Зміна імені — це запис у **теку**, і її теж треба `fsync`. Без цього після збою може лишитися стара база: дані цілі, але не найновіші. Додайте `fsync` теки до `kv_compact`.

8. Записане не змінюється, тож читання з файлу безпечне саме собою. Захищати треба лише таблицю й `end`: `rwlock`, або незмінний знімок таблиці з лічильником посилань. Дописування дарує паралельне читання майже задарма.
