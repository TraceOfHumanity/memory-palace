# Стежити за змінами: події, яким не можна вірити на слово

Зберегли файл — сторінка оновилася сама. За цим стоїть `fs.watch`, і він брехун не зі зла: одна зміна дає три події, три зміни — одну, ім'я буває порожнім, а після збереження в іншому редакторі стеження тихо вмирає. Надійний спостерігач будують із простої думки: **подія — це не факт, а привід подивитися**.

Пов'язані нотатки: [05-metadata-and-permissions.md](05-metadata-and-permissions.md), [06-directories-and-trees.md](06-directories-and-trees.md), [[02 EventEmitter]], [[Файлова система Node.js — зміст]].

---

## 1. Двоє способів дізнатися

| | `fs.watch` | `fs.watchFile` |
|---|---|---|
| Як | ядро повідомляє | `stat` раз на N мс |
| Затримка | мілісекунди | до N |
| Ціна спокою | нуль | `stat` на кожен файл щоразу |
| Мережеві теки, деякі томи Docker | часто мовчить | працює |
| Що каже | щось сталося | старий і новий `stat` |

Ядра роблять це по-різному: Linux — inotify (на кожну теку окрема підписка, кількість обмежено), macOS — FSEvents і kqueue, Windows — свій спосіб. Node лише передає почуте. Тому поведінка різна, і документація чесно про це попереджає.

```js
import { watch, writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

mkdirSync("src");
writeFileSync("src/a.txt", "1");
await sleep(200);
const events = [];
const watcher = watch("src", (type, name) => events.push(`${type} ${name}`));
await sleep(100);
writeFileSync("src/a.txt", "2");
await sleep(50);
writeFileSync("src/new.txt", "");
await sleep(200);
watcher.close();
console.log("heard about a.txt:", events.some((event) => event.endsWith("a.txt")), "| about new.txt:", events.some((event) => event.endsWith("new.txt")));
console.log("types are only:", [...new Set(events.map((event) => event.split(" ")[0]))].every((type) => ["rename", "change"].includes(type)));
```

```text
heard about a.txt: true | about new.txt: true
types are only: true
```

Типів лише два: `change` — змінено вміст, `rename` — **усе решта**: з'явився, зник, перейменовано. Розрізнити їх можна тільки одним способом — подивитися на диск.

## 2. Чому подія — не факт

- **Одна зміна — кілька подій.** `writeFile` — це обрізати й записати.
- **Кілька змін — одна подія.** Ядро склеює.
- **Подія раніше за дані.** Прочитавши одразу, застанете порожній файл.
- **Черга переповнюється** — частину подій втрачено.
- **`name` може бути `null`.**

Звідси будова будь-якого надійного спостерігача:

```text
подія → «брудно» → зачекати, доки вщухне → перечитати справжній стан → порівняти з відомим → сказати різницю
```

## 3. Дочекатися тиші

`debounce.mjs`

```js
export const debounce = (work, { quiet = 50, longest = 1000 } = {}) => {
  let [timer, since, running, again] = [null, 0, false, false];
  const run = async () => {
    [timer, since] = [null, 0];
    if (running) return void (again = true);
    running = true;
    try {
      await work();
    } finally {
      running = false;
      if (again) {
        again = false;
        trigger();
      }
    }
  };
  const trigger = () => {
    const now = Date.now();
    since ||= now;
    clearTimeout(timer);
    timer = setTimeout(run, Math.max(0, Math.min(quiet, since + longest - now)));
  };
  return Object.assign(trigger, { cancel: () => clearTimeout(timer) });
};
```

```js
import { setTimeout as sleep } from "node:timers/promises";
import { debounce } from "./debounce.mjs";

let [now, runs, most] = [0, 0, 0];
const trigger = debounce(async () => {
  runs++;
  most = Math.max(most, ++now);
  await sleep(60);
  now--;
}, { quiet: 20, longest: 100 });
for (let i = 0; i < 10; i++) trigger();
await sleep(50);
trigger();
await sleep(300);
console.log("calls 11, runs:", runs, "| at once:", most);
```

```text
calls 11, runs: 2 | at once: 1
```

Три деталі, які зазвичай забувають:

- **стеля** `longest`: якщо пишуть безперервно, тиша не настане ніколи;
- **без накладання**: нова збірка не стартує, доки триває стара;
- **не загубити** зміну, що прийшла під час роботи, — `again`.

## 4. Порівняти стан

`watcher.mjs`

```js
import { watch } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { walk } from "./walk.mjs";
import { debounce } from "./debounce.mjs";

const scan = async (root, skip) => {
  const files = new Map();
  for await (const { path: full, entry } of walk(root, { skip })) {
    if (!entry.isFile()) continue;
    const info = await stat(full, { bigint: true }).catch(() => null);
    if (info) files.set(path.relative(root, full), `${info.ino}:${info.size}:${info.mtimeNs}`);
  }
  return files;
};
const compare = (before, after) => ({
  added: [...after.keys()].filter((name) => !before.has(name)).sort(),
  removed: [...before.keys()].filter((name) => !after.has(name)).sort(),
  changed: [...after].filter(([name, mark]) => before.has(name) && before.get(name) !== mark).map(([name]) => name).sort(),
});
export const observe = async (root, onChange, { skip = () => false, quiet = 50, every = 0 } = {}) => {
  const errors = [];
  let known = new Map();
  const check = debounce(async () => {
    const now = await scan(root, skip);
    const difference = compare(known, now);
    known = now;
    if (Object.values(difference).some((names) => names.length)) await onChange(difference);
  }, { quiet });
  const watcher = watch(root, { recursive: true }, check);
  watcher.on("error", (error) => errors.push(error));
  known = await scan(root, skip);
  const timer = every ? setInterval(check, every) : null;
  return {
    errors,
    close() {
      watcher.close();
      clearInterval(timer);
      check.cancel();
    },
  };
};
```

`walk.mjs` — обхід із [06-directories-and-trees.md](06-directories-and-trees.md):

`walk.mjs`

```js
import { opendir } from "node:fs/promises";
import path from "node:path";

export async function* walk(root, { skip = () => false } = {}) {
  const waiting = [root];
  while (waiting.length) {
    const folder = waiting.pop();
    try {
      for await (const entry of await opendir(folder)) {
        const full = path.join(folder, entry.name);
        if (skip(entry, full)) continue;
        yield { path: full, entry };
        if (entry.isDirectory()) waiting.push(full);
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}
```

```js
import { mkdir, writeFile, rename, rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { observe } from "./watcher.mjs";

await mkdir("app/ui", { recursive: true });
await writeFile("app/a.js", "1");
await writeFile("app/old.js", "1");
await sleep(300);
const log = [];
const observer = await observe("app", (difference) => void log.push(difference), { skip: ({ name }) => name === "node_modules" || name.endsWith(".tmp"), every: 1000 });
const step = async (work) => {
  await work();
  await sleep(1300);
};
await step(async () => {
  for (let i = 0; i < 5; i++) await writeFile("app/a.js", `v${i}`.padEnd(5 + i));
});
await step(async () => {
  await writeFile("app/ui/b.js.tmp", "x");
  await rename("app/ui/b.js.tmp", "app/ui/b.js");
  await rm("app/old.js");
});
observer.close();
for (const difference of log) console.log(JSON.stringify(difference));
```

```text
{"added":[],"removed":[],"changed":["a.js"]}
{"added":["ui/b.js"],"removed":["old.js"],"changed":[]}
```

П'ять записів — одне повідомлення. Чернетку з `rename` не видно, видно результат. Зверніть увагу й на `every`: рідкісна планова перевірка ловить те, що ядро загубило. Події дають швидкість, обхід — **правду**.

Порядок під час старту теж продуманий: **спершу** підписка, **тоді** перший обхід. Навпаки — зміна між ними пропала б.

## 5. Стежити за файлом чи за текою

Редактори зберігають через `rename`: під іменем уже **новий** inode. Підписка на файл на багатьох системах прив'язана до старого inode — і замовкає назавжди.

Тому стежать за **текою** й відсіюють за ім'ям:

```js
import { watch } from "node:fs";
import { writeFile, rename, mkdir, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

await mkdir("conf");
await writeFile("conf/app.json", "{}");
await sleep(200);
const seen = new Set();
const watcher = watch("conf", async (_, name) => {
  if (name && name !== "app.json") return;
  const text = await readFile("conf/app.json", "utf8").catch(() => null);
  if (text) seen.add(text);
});
await sleep(100);
for (const version of ['{"v":1}', '{"v":2}', '{"v":3}']) {
  await writeFile("conf/draft", version);
  await rename("conf/draft", "conf/app.json");
  await sleep(150);
}
watcher.close();
console.log("saw the last version:", seen.has('{"v":3}'));
```

```text
saw the last version: true
```

## 6. Ітератор і скасування

```js
import { watch, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

await mkdir("inbox");
await sleep(200);
const control = new AbortController();
const listening = (async () => {
  let count = 0;
  try {
    for await (const { eventType } of watch("inbox", { signal: control.signal })) if (eventType) count++;
  } catch ({ name }) {
    return `${name}, heard something: ${count > 0}`;
  }
})();
await sleep(100);
await writeFile("inbox/letter", "");
await sleep(200);
control.abort();
console.log(await listening);
```

```text
AbortError, heard something: true
```

Зручно, але поки тіло циклу працює, події чекають у черзі; вона обмежена, зайві губляться. Для важливого — та сама схема «позначив брудним».

`watcher` тримає процес живим. Якщо стеження другорядне — `watcher.unref()`.

## 7. Готове замість власного

- `node --watch app.js` — перезапуск при зміні імпортованих файлів, без пакетів.
- **chokidar** — обростав обхідними шляхами десять років; на ньому стоять Vite та багато інших.
- Збирачі мають власні спостерігачі.

Своє пишуть заради розуміння або дуже вузької потреби.

## Ключовий приклад: нескінченна збірка

Збирач стежить за проєктом, збирає — і збирає знову, без кінця.

**Спосіб 1 — записати, хто будить.** Друкуємо імена: `dist/app.js`. Ми самі.

**Спосіб 2 — намалювати коло.** Зміна → збірка → запис у `dist` → зміна. Розірвати можна в двох місцях: не дивитися на `dist` або не писати того самого.

**Спосіб 3 — розірвати в обох.**

```js
import { readFile, writeFile, stat } from "node:fs/promises";

const writeIfChanged = async (path, text) => {
  if ((await readFile(path, "utf8").catch(() => null)) === text) return "skipped";
  await writeFile(path, text);
  return "written";
};
console.log(await writeIfChanged("out.js", "code"), await writeIfChanged("out.js", "code"), (await stat("out.js")).size);
```

```text
written skipped 4
```

Запис лише при справжній зміні ще й не будить наступних у ланцюгу.

**Урок:** хто стежить і пише в тій самій теці, той розмовляє сам із собою.

## Кілька способів зрозуміти

- **Дзвінок у двері.** Каже «хтось прийшов», а не хто. Треба відчинити й глянути. Подзвонили тричі — гість може бути один.
- **Сторож і обхід.** Сигналізація швидка, але раз на годину він однаково обходить склад.

## Передбачте

1. Змінили файл двічі за 10 мс. Скільки подій?

*Міркування:* від однієї до чотирьох. Програма мусить бути правильною за будь-якої кількості.

2. Теку, за якою стежать, видалили.

*Міркування:* залежить від системи: подія `rename`, помилка або тиша. Після відтворення теки підписатися треба знову.

3. Стежимо в контейнері за текою з Mac.

*Міркування:* події можуть не дійти через віртуальну машину; тоді — опитування.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| читати файл прямо в події | порожній або половина |
| лічити події як зміни | подвійна робота |
| стежити за одним файлом | тиша після збереження редактором |
| не слухати `error` | падіння процесу |
| стежити за `node_modules` | межа підписок, `ENOSPC` на Linux |

## Шпаргалка

- Подія = «подивися».
- Тиша → обхід → порівняння → різниця.
- Тека, а не файл. Підписка, **тоді** перший обхід.
- Раз на хвилину — перевірка без події.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що означає подія `rename`?

**2.** Коли `watchFile` кращий за `watch`?

**3.** Як зупинити стеження?

### Рівень 2. Розуміння

**4.** Чому `ENOSPC` від `watch` на Linux — не про місце на диску?

**5.** Навіщо у мітці файлу `ino`, якщо є `mtime` і `size`?

**6.** Чому запис готового файлу в «вхідну» теку роблять перейменуванням?

### Рівень 3. Застосування

**7.** Зробіть налаштування, що перечитуються самі, а зіпсовані — не приймаються.

```js
import { watchFile, unwatchFile } from "node:fs";
import { writeFile, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const live = async (path, check, interval = 30) => {
  const load = async () => check(JSON.parse(await readFile(path, "utf8")));
  const holder = { current: await load(), rejected: 0 };
  watchFile(path, { interval }, async () => {
    try {
      holder.current = await load();
    } catch {
      holder.rejected++;
    }
  });
  return Object.assign(holder, { close: () => unwatchFile(path) });
};
const check = (value) => {
  if (!Number.isInteger(value.port)) throw new TypeError("port");
  return value;
};
await writeFile("conf.json", '{"port":80}');
const config = await live("conf.json", check);
await writeFile("conf.json", '{"port":"oops!"}');
await sleep(150);
const afterBad = config.current.port;
await writeFile("conf.json", '{"port":8080}');
await sleep(150);
console.log(afterBad, config.current.port, "rejected some:", config.rejected > 0);
config.close();
```

**8.** Обробляйте кожен файл «вхідної» теки рівно раз, навіть якщо подій більше чи менше.

```js
import { mkdir, writeFile, readdir, rename } from "node:fs/promises";

await mkdir("inbox");
await mkdir("work");
const handled = [];
const sweep = async () => {
  for (const name of await readdir("inbox")) {
    if (name.startsWith(".")) continue;
    const mine = await rename(`inbox/${name}`, `work/${name}`).then(() => true, (error) => (error.code === "ENOENT" ? false : Promise.reject(error)));
    if (mine) handled.push(name);
  }
};
await Promise.all(["1", "2", "3", ".part"].map((name) => writeFile(`inbox/${name}`, name)));
await Promise.all([sweep(), sweep(), sweep()]);
console.log(handled.sort(), await readdir("inbox"));
```

**9.** Напишіть опитування багатьох файлів одним таймером.

```js
import { writeFile, stat, utimes } from "node:fs/promises";

const poller = (paths) => {
  const known = new Map();
  const mark = (path) => stat(path).then(({ mtimeMs, size }) => `${mtimeMs}:${size}`, () => "missing");
  return async () => {
    const marks = await Promise.all(paths.map(mark));
    return paths.filter((path, i) => {
      const old = known.get(path);
      known.set(path, marks[i]);
      return old !== undefined && old !== marks[i];
    });
  };
};
await writeFile("a", "1");
await writeFile("b", "1");
const check = poller(["a", "b", "c"]);
console.log(await check(), await check());
await utimes("a", 5, 5);
await writeFile("c", "");
console.log(await check());
```

### Відповіді

1. Ім'я з'явилося, зникло або змінилося; що саме — дивіться на диску.

2. На мережевих дисках і там, де ядро не повідомляє, для кількох файлів.

3. `watcher.close()` або `signal`.

4. Скінчилися підписки inotify (`fs.inotify.max_user_watches`). Код помилки той самий.

5. Заміна через `rename` файлом того самого розміру зі збереженим часом була б невидимою.

6. Інакше спостерігач схопить файл, який іще копіюється.

7. `80 8080 rejected some: true` — працює останнє **добре** значення. Нове стає чинним цілком, одним присвоєнням.

8. `[ '1', '2', '3' ] [ '.part' ]` — право на файл дістає той, чий `rename` спрацював. Кількість подій більше не важить, а працювати можуть і кілька процесів.

9. Вивід:

   ```text
   [] []
   [ 'a', 'c' ]
   ```

   «немає» — теж стан, тож поява і зникнення видно так само, як зміна.
