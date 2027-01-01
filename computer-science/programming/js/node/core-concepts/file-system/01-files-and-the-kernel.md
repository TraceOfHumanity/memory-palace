# Файл і ядро: що відбувається за `readFile`

`await readFile("a.txt")` — один рядок. За ним: чотири звернення до ядра, потік із запасу libuv, пошук імені в кількох каталогах і, найімовірніше, **жодного** дотику до диска. Поки цього не бачиш, усе решта — набір дивних правил: чому «записане» зникає, чому «видалене» займає місце, чому сто паралельних читань не швидші за чотири. Побачмо раз — і правила стануть наслідками.

Пов'язані нотатки: [[16 Файлова система зсередини]], [[01 Як влаштований Node]], [03-file-descriptors.md](03-file-descriptors.md), [[Файлова система Node.js — зміст]].

---

## 1. Три речі, які ми звемо файлом

```text
ім'я  "notes.txt"   — рядок у каталозі
  │
  ▼
inode №8123        — сам файл: розмір, права, часи, де лежать дані
  ▲
  │
дескриптор 21      — ваш квиток на відкритий файл, з власним місцем читання
```

- Каталог — таблиця «ім'я → номер». Імен в одного файлу може бути кілька, може не бути жодного.
- **Inode** нічого не знає про своє ім'я.
- **Дескриптор** видає ядро, коли ви відкрили файл. Далі ім'я вже не потрібне.

Доведімо третє: відкриємо, **видалимо** й прочитаємо.

```js
import { open, unlink, writeFile, stat } from "node:fs/promises";

await writeFile("notes.txt", "still here");
const handle = await open("notes.txt");
await unlink("notes.txt");
console.log(await stat("notes.txt").catch(({ code }) => code));
console.log(await handle.readFile("utf8"), "| names left:", (await handle.stat()).nlink);
await handle.close();
```

```text
ENOENT
still here | names left: 0
```

`unlink` стер ім'я. Файл живе, доки є хоч одне ім'я **або** хоч один відкритий дескриптор. Звідси відома загадка: журнал на 50 ГБ видалили, а місця не додалося — програма досі тримає його відкритим.

(Так на Linux і macOS. Windows зазвичай не дасть видалити відкритий файл.)

## 2. Чотири виклики

`readFile` робить:

1. `open(path)` — ядро йде шляхом каталог за каталогом, перевіряє права, видає дескриптор;
2. `fstat(fd)` — який розмір, скільки пам'яті готувати;
3. `read(fd, …)` — кілька разів, доки не поверне 0;
4. `close(fd)` — віддати квиток.

```js
import { openSync, fstatSync, readSync, closeSync, writeFileSync } from "node:fs";

const readWhole = (path) => {
  const fd = openSync(path);
  try {
    const buffer = Buffer.alloc(fstatSync(fd).size);
    let at = 0;
    while (at < buffer.length) {
      const got = readSync(fd, buffer, at, buffer.length - at, null);
      if (got === 0) break;
      at += got;
    }
    return buffer.subarray(0, at);
  } finally {
    closeSync(fd);
  }
};
writeFileSync("a.txt", "file by hand");
console.log(readWhole("a.txt").toString());
```

```text
file by hand
```

Дві дрібниці тут не випадкові. `read` має право повернути **менше**, ніж просили: тому цикл. І файл міг змінитися між `fstat` і `read`: тому `break` і `subarray`.

## 3. Кеш сторінок: диск майже не бере участі

Ядро тримає недавно прочитане й щойно записане у вільній пам'яті — це **кеш сторінок**. Повторне читання — копіювання з пам'яті в пам'ять.

А запис? `write` повертається, коли дані потрапили **в кеш**. На диск ядро понесе їх згодом, зазвичай за секунди:

```js
import { openSync, writeSync, fsyncSync, closeSync } from "node:fs";

const fd = openSync("journal", "w");
const time = (work) => {
  const start = performance.now();
  for (let i = 0; i < 50; i++) work();
  return performance.now() - start;
};
const line = Buffer.alloc(100, 65);
const plain = time(() => writeSync(fd, line));
const durable = time(() => {
  writeSync(fd, line);
  fsyncSync(fd);
});
closeSync(fd);
console.log("waiting for the disk is more than 10 times slower:", durable > plain * 10);
```

```text
waiting for the disk is more than 10 times slower: true
```

| Що сталося | Чи вціліють дані, записані без `fsync` |
|---|---|
| ваша програма впала | **так**: вони вже в ядрі |
| впала система, зникло світло | можливо, ні |

Більшості програм цього досить. Кому ні — [08-safe-writes.md](08-safe-writes.md).

## 4. Чому файли йдуть через запас потоків

Сокети вміють чекати: ядро саме скаже «є дані». Звичайні файли — **ні**: для ядра вони «завжди готові», просто `read` іноді затримується на диску. Тож libuv віддає файлові операції своїм робочим потокам. Їх **чотири**.

`pool.mjs`

```js
import { pbkdf2 } from "node:crypto";
import { stat } from "node:fs/promises";

const start = performance.now();
let heavy = 0;
for (let i = 0; i < 4; i++) pbkdf2("p", "s", 400000, 32, "sha512", () => (heavy = performance.now() - start));
await new Promise(setImmediate);
await stat(".");
const waited = performance.now() - start;
await new Promise((resolve) => setTimeout(resolve, 0));
console.log(process.env.UV_THREADPOOL_SIZE ?? "default", "| stat waited for the hashes:", waited > 50);
```

```text
$ node pool.mjs
default | stat waited for the hashes: true
$ UV_THREADPOOL_SIZE=8 node pool.mjs
8 | stat waited for the hashes: false
```

Дрібний `stat` стояв у черзі за чотирма хешами паролів: запас спільний для файлів, `dns.lookup`, частини `crypto` і `zlib`. «Чомусь гальмують файли» буває через паролі. Розмір міняють `UV_THREADPOOL_SIZE` **до** запуску.

Наслідок для коду: запустити тисячу читань водночас можна, але виконуватимуться чотири. Зате тисяча **відкритих** дескрипторів — справжня ([10-large-files-and-speed.md](10-large-files-and-speed.md)).

## 5. Три стилі

| | Як | Блокує JavaScript | Де |
|---|---|---|---|
| обіцянки | `import { readFile } from "node:fs/promises"` | ні | звичайно |
| зворотні виклики | `fs.readFile(path, cb)` | ні | старий код; трохи менше накладних |
| синхронний | `fs.readFileSync(path)` | **так** | запуск, скрипти, CLI |

```js
import { readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";

writeFileSync("big", Buffer.alloc(300_000_000));
const ticks = async (work) => {
  let count = 0;
  const timer = setInterval(() => count++, 1);
  await work();
  clearInterval(timer);
  return count;
};
console.log("ticks during readFileSync:", await ticks(async () => readFileSync("big").length));
console.log("the loop was alive during readFile:", (await ticks(() => readFile("big"))) > 5);
```

```text
ticks during readFileSync: 0
the loop was alive during readFile: true
```

Синхронний не поганий: він **швидший** для одного файлу (немає дороги в інший потік) і простіший. Поганий він там, де хтось іще чекає, — у сервері після старту.

`await` у циклі не блокує інших, але ваші читання йдуть по одному. Незалежні пускають разом через `Promise.all` — з обмеженням.

## 6. Дві класичні вади

```js
import { writeFile, readFile, stat } from "node:fs/promises";

writeFile("a.txt", "data");
console.log("without await:", await readFile("a.txt", "utf8").catch(({ code }) => code) || "(empty)");

const names = ["x", "y"];
let done = 0;
names.forEach(async (name) => {
  await writeFile(name, name);
  done++;
});
console.log("after forEach, files ready:", done);
await Promise.all(names.map((name) => writeFile(name, name)));
console.log("after Promise.all:", (await stat("y")).size);
```

```text
without await: data
after forEach, files ready: 0
after Promise.all: 1
```

Забутий `await` небезпечний подвійно: порядок не гарантовано, і помилка запису стає `unhandledRejection` — процес упаде деінде. `forEach` не чекає на `async`.

Перший рядок залежить від випадку — у цьому й суть: така вада часом «працює».

## Ключовий приклад: диск повний, а файлів немає

Сервер пише: `ENOSPC: no space left on device`. Старі журнали видалили — не допомогло.

**Спосіб 1 — порівняти два рахунки.** `df` каже, скільки зайнято; `du` сумує файли **за іменами**. Різниця в десятки гігабайтів означає файли без імен.

**Спосіб 2 — знайти, хто тримає.** `lsof +L1` показує відкриті файли, в яких нуль імен.

**Спосіб 3 — відтворити.**

```js
import { openSync, writeSync, unlinkSync, fstatSync, ftruncateSync, closeSync, readdirSync } from "node:fs";

const fd = openSync("app.log", "w");
writeSync(fd, Buffer.alloc(5_000_000));
unlinkSync("app.log");
console.log("names:", readdirSync(".").includes("app.log"), "| blocks still used:", fstatSync(fd).blocks > 0);
ftruncateSync(fd, 0);
console.log("after truncate:", fstatSync(fd).blocks);
closeSync(fd);
```

```text
names: false | blocks still used: true
after truncate: 0
```

Ліки: перезапустити програму або змусити її відкрити журнал знову. Журнал, що пишуть, не видаляють, а перейменовують і просять програму почати новий — так працює `logrotate`.

**Урок:** «видалити файл» — це «стерти ім'я». Місце звільниться, коли ядро дочекається останнього, хто ним користується.

## Кілька способів зрозуміти

- **Гардероб.** Пальто — inode, номерок — дескриптор, запис у журналі — ім'я. Закресліть запис — пальто висітиме, доки номерок на руках.
- **Секретар із пам'яттю.** Ядро: «прийняв, передам». `fsync` — «зачекаю, доки передасте».
- **Чотири каси.** Запас потоків: покупців скільки завгодно, обслуговують по четверо.

## Передбачте

1. Відкрили файл, інший процес **перейменував** його. Що ви читаєте?

*Міркування:* той самий файл: дескриптор веде до inode.

2. Двічі поспіль прочитали 1 ГБ. Друге читання вп'ятеро швидше.

*Міркування:* кеш сторінок. Тому вимірювання «холодного» диска звичайним повтором неможливе.

3. `process.exit()` одразу після `writeFile(...)` без `await`.

*Міркування:* файл порожній, неповний або відсутній: операція не встигла.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `readFileSync` в обробнику запиту | усі чекають |
| `forEach(async …)` | «готово» до того, як готово |
| вважати `write` записом на диск | утрата після збою живлення |
| видаляти журнал живої програми | місце не звільниться |
| `UV_THREADPOOL_SIZE` у коді після старту | може не подіяти: запас створюють раз |

## Шпаргалка

- ім'я → inode ← дескриптор.
- `open`, `fstat`, `read`…, `close`.
- `write` — у кеш ядра; `fsync` — на диск.
- Файли — чотири потоки libuv, спільні з хешами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Де зберігається ім'я файлу?

**2.** Скільки файлових операцій виконується одночасно типово?

**3.** Програма впала відразу після успішного `writeSync`. Чи втрачено дані?

### Рівень 2. Розуміння

**4.** Чому `read` може повернути менше байтів, ніж просили?

**5.** Чому пароль, який хешують, може сповільнити читання файлів?

**6.** Чому для CLI-програми синхронні виклики — нормальний вибір?

### Рівень 3. Застосування

**7.** Доведіть, що два дескриптори одного файлу мають окремі місця читання.

```js
import { openSync, readSync, writeFileSync } from "node:fs";

writeFileSync("f", "abcdef");
const [one, two] = [openSync("f"), openSync("f")];
const next = (fd) => {
  const b = Buffer.alloc(2);
  readSync(fd, b);
  return b.toString();
};
console.log(next(one), next(one), next(two));
```

**8.** Прочитайте десять файлів так, щоб одна невдача не зіпсувала решти.

```js
import { readFile, writeFile } from "node:fs/promises";

await Promise.all([1, 2, 4].map((n) => writeFile(`${n}.txt`, `#${n}`)));
const results = await Promise.allSettled([1, 2, 3, 4].map((n) => readFile(`${n}.txt`, "utf8")));
console.log(results.map(({ status, value, reason }) => (status === "fulfilled" ? value : reason.code)));
```

**9.** Порахуйте різницю між «розміром» і «зайнятим місцем» файлу на 1 байт.

```js
import { writeFileSync, statSync } from "node:fs";

writeFileSync("tiny", "x");
const { size, blocks, blksize } = statSync("tiny");
console.log(size, blocks * 512, blksize);
```

### Відповіді

1. У каталозі, не в самому файлі.

2. Чотири.

3. Ні: вони в ядрі, і воно їх запише.

4. Файл коротший, сигнал перервав, джерело — канал чи мережева тека. Угода `read` — «до N», а не «рівно N».

5. Обидва йдуть у той самий запас потоків.

6. Ніхто інший не чекає; код простіший, а на один файл він швидший.

7. `ab cd ab` — місце читання належить **відкриттю**, а не файлу.

8. `[ '#1', '#2', 'ENOENT', '#4' ]` — `Promise.all` відкинув би все через один файл.

9. `1 4096 4096` — місце видають блоками. Мільйон файлів по байту — чотири гігабайти.
