# Cluster і масштабування

Один процес Node завантажить одне ядро. На машині їх шістнадцять. Запустити шістнадцять копій легко; складно зробити так, щоб копії не помітили одна одної: сесія в пам'яті однієї для інших не існує.

Пов'язані нотатки: [[01 Як влаштований Node]], [[05 Потоки-воркери]], [[03 Процес, аргументи і сигнали]], [[Nginx — зміст]], [[Kubernetes — зміст]].

---

## 1. Кілька процесів на одному порту

`server.mjs`

```js
import cluster from "node:cluster";
import http from "node:http";
import { once } from "node:events";
if (cluster.isPrimary) {
  const workers = [cluster.fork(), cluster.fork()];
  const [first] = await Promise.all(workers.map((w) => once(w, "listening")));
  const url = `http://localhost:${first[0].port}`;
  const ids = new Set();
  for (let i = 0; i < 6; i++) ids.add(await (await fetch(url, { headers: { connection: "close" } })).text());
  console.log([...ids].sort());
  for (const w of workers) w.disconnect();
} else {
  http.createServer((req, res) => res.end(`worker ${cluster.worker.id}`)).listen(0);
}
```

```bash
node server.mjs
```

```text
[ 'worker 1', 'worker 2' ]
```

Головний процес приймає з'єднання і роздає по колу. Той самий файл виконується в кожному, тож гілка `isPrimary` обов'язкова.

Роздаються **з'єднання**, а не запити: один клієнт із `keep-alive` шле все в той самий процес.

## 2. Падіння й заміна

`server.mjs`

```js
import cluster from "node:cluster";
if (cluster.isPrimary) {
  let restarts = 0;
  cluster.on("exit", (worker, code, signal) => {
    console.log("died", worker.id, code, worker.exitedAfterDisconnect);
    if (worker.exitedAfterDisconnect || ++restarts > 2) return;
    setTimeout(() => cluster.fork(), 10 * 2 ** restarts);
  });
  cluster.fork();
} else {
  setTimeout(() => process.exit(1), 5);
}
```

```bash
node server.mjs
```

```text
died 1 1 false
died 2 1 false
died 3 1 false
```

- `exitedAfterDisconnect` розрізняє «самі попросили» і «впав».
- **Пауза, що росте, і межа** обов'язкові: помилка на старті інакше дасть сотні перезапусків на секунду.

**Оновлення без простою:** по одному — підняти нового, дочекатися `listening`, старому `disconnect()`, дочекатися `exit`.

## 3. Спільного немає нічого

| Тримали в пам'яті | Що станеться | Куди перенести |
|---|---|---|
| Сесія | «то увійшов, то ні» | Redis, база, підписана cookie |
| Лічильник обмеження запитів | межа × кількість копій | Redis |
| Кеш | різні відповіді, холодний старт | Redis або короткий строк |
| WebSocket-клієнти | повідомлення дійде не всім | Redis Pub/Sub |
| `setInterval` із розсилкою | лист надійде N разів | замок у базі, окремий процес, cron |
| Завантажений файл на диску | є лише тут | S3 |

Правило: копію можна вбити будь-коли, і ніхто не помітить.

Обмін через головного можливий, але лише в межах однієї машини:

`server.mjs`

```js
import cluster from "node:cluster";
import { once } from "node:events";
if (cluster.isPrimary) {
  const workers = [cluster.fork(), cluster.fork()];
  await Promise.all(workers.map((w) => once(w, "online")));
  let left = 2;
  cluster.on("message", (from, text) => {
    if (text === "got it" && --left === 0) {
      console.log("both answered");
      for (const w of workers) w.disconnect();
    }
  });
  for (const w of workers) w.send("clear cache");
} else {
  process.on("message", (m) => m === "clear cache" && process.send("got it"));
}
```

```bash
node server.mjs
```

```text
both answered
```

## 4. Чи потрібен `cluster` сьогодні

| Де живете | Що робити |
|---|---|
| Kubernetes, контейнери | **один процес на контейнер**, копії множить оркестратор |
| Одна віртуальна машина | `cluster`, PM2 або кілька служб systemd за Nginx |
| Безсерверні функції | нічого |

У контейнері `cluster` заважає: два менеджери процесів, незрозуміла пам'ять, `SIGTERM` треба передавати далі.

## 5. Скільки копій

- Чистий рахунок: стільки, скільки ядер.
- Пам'ять: копія Node — 50–150 МБ і більше. Шістнадцять можуть не влізти.
- База: 16 копій × пул 20 = 320 з'єднань. PostgreSQL за замовчуванням приймає 100. Зменшіть пул або поставте PgBouncer.

```js
const plan = ({ cores, memoryMb, perCopyMb, dbLimit, reserve = 10 }) => {
  const copies = Math.max(1, Math.min(cores, Math.floor((memoryMb * 0.8) / perCopyMb)));
  return { copies, pool: Math.floor((dbLimit - reserve) / copies) };
};
console.log(plan({ cores: 8, memoryMb: 2048, perCopyMb: 250, dbLimit: 100 }));
```

```text
{ copies: 6, pool: 15 }
```

**Закон Літтла:** одночасних = швидкість × час. 200 запитів за секунду по 50 мс — у середньому 10 одночасно. Більше копій не прискорить **одного** запиту, лише дозволить більше одночасних.

## 6. Перевантаження

Коли роботи більше, ніж можете, черга росте, відповіді довшають, клієнти повторюють, і стає ще гірше. Краще чесно відмовити:

```js
const createLoadShedder = (max) => {
  let active = 0;
  return async (work) => {
    if (active >= max) return { status: 503, retryAfter: 1 };
    active++;
    try {
      return { status: 200, body: await work() };
    } finally {
      active--;
    }
  };
};
const handle = createLoadShedder(2);
const slow = () => new Promise((r) => setTimeout(r, 10, "ok"));
console.log((await Promise.all([1, 2, 3].map(() => handle(slow)))).map((r) => r.status));
console.log((await handle(slow)).status);
```

```text
[ 200, 200, 503 ]
200
```

## Ключовий приклад: сервер упирається в одне ядро

**Спосіб 1. Знайти, що його їсть.** Профіль часто показує один `JSON.stringify` чи запит у циклі. Найдешевше прискорення.

**Спосіб 2. Воркери** для важкого, якщо це окремі місця.

**Спосіб 3. Більше копій,** якщо навантаження рівномірне. Спершу винести стан назовні.

**Урок:** копії множать не лише потужність, а й з'єднання, кеші та помилки. Спершу вимірюйте.

## Кілька способів зрозуміти

- **Каси.** Відкрили ще п'ять — черга коротша, але кожен покупець розраховується так само довго.
- **Чергування лікарів.** Історія хвороби має лежати в картотеці, а не в пам'яті одного з них.

## Передбачте

`server.mjs`

```js
import cluster from "node:cluster";
let visits = 0;
if (cluster.isPrimary) {
  for (let i = 0; i < 2; i++) cluster.fork();
  cluster.on("message", (w, n) => { visits += n; });
  process.on("exit", () => console.log("primary", visits));
} else {
  visits++;
  visits++;
  process.send(visits, () => process.exit());
}
```

```bash
node server.mjs
```

```text
primary 4
```

*Міркування:* `visits` — три різні змінні в трьох процесах. Головний знає лише те, що йому надіслали.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Сесія в пам'яті | випадковий вихід | спільне сховище |
| Перезапуск без паузи | сотні за секунду | пауза й межа |
| `cluster` у Kubernetes | плутанина | один процес |
| Розклад у кожній копії | N листів | замок або окремий процес |
| Пул × копії понад межу бази | `too many clients` | порахувати |

## Шпаргалка

| Треба | Запис |
|---|---|
| Створити копію | `cluster.fork()` |
| Хто я | `cluster.isPrimary`, `cluster.worker.id` |
| Лагідно зупинити | `worker.disconnect()` |
| Чи планово | `worker.exitedAfterDisconnect` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим `cluster` відрізняється від `worker_threads`?

**2.** Чому на 16 ядрах один процес Node показує 6 % завантаження машини, а клієнти чекають?

**3.** Чому навантажувальний тест одним з'єднанням не навантажив усі копії?

**4.** Скільки з'єднань з базою дадуть 6 копій із пулом 15?

### Рівень 2. Розібратися

**5.** Користувач «то увійшов, то ні» після переходу на дві копії. Чому?

**6.** Обмеження «100 запитів за хвилину» пропускає 400. Чому?

**7.** Щоденний звіт надійшов чотири рази. Два способи виправити.

**8.** При 500 запитах за секунду по 40 мс скільки одночасно в роботі?

### Рівень 3. Написати

**9.** Роздавати по колу між працівниками, пропускаючи хворих.

**10.** Почергова заміна копій: ніколи не менше ніж `n` живих.

**11.** Дозволити перезапуск не частіше ніж `max` разів за вікно часу.

### Відповіді

1. Окремі процеси, що ділять порт, проти потоків у процесі. Перше — для кількості запитів, друге — для важкого рахунку.

2. Одне ядро зайняте повністю: 100 / 16 ≈ 6 %. Дивіться на ядро, а не на середнє.

3. Роздаються з'єднання. `keep-alive` тримає всі запити в одному процесі.

4. До 90. Разом із міграціями й адміністратором це майже вся сотня PostgreSQL.

5. Сесія лежить у пам'яті однієї. Redis або підписаний токен. «Липкі» сесії лише ховають біду: копія впаде, і люди вийдуть.

6. Чотири копії, кожна рахує своє.

7. Винести розклад в окремий процес або взяти замок у базі (`pg_try_advisory_lock`): хто встиг, той і шле.

8. 500 × 0,04 = 20.

9. Один з розв'язків:

   ```js
   const roundRobin = (items) => {
     let i = 0;
     return () => {
       for (let k = 0; k < items.length; k++) {
         const item = items[i++ % items.length];
         if (item.healthy) return item.name;
       }
       return null;
     };
   };
   const servers = [{ name: "a", healthy: true }, { name: "b", healthy: false }, { name: "c", healthy: true }];
   const next = roundRobin(servers);
   console.log([next(), next(), next(), next()]);
   servers.forEach((s) => { s.healthy = false; });
   console.log(next());
   ```

   ```text
   [ 'a', 'c', 'a', 'c' ]
   null
   ```

10. Один з розв'язків:

   ```js
   const rolling = async (alive, start) => {
     const history = [];
     for (const old of [...alive]) {
       alive.add(await start(old));
       history.push(alive.size);
       alive.delete(old);
       history.push(alive.size);
     }
     return history;
   };
   const alive = new Set(["a1", "b1", "c1"]);
   console.log(await rolling(alive, async (name) => name.replace("1", "2")), [...alive]);
   ```

   ```text
   [ 4, 3, 4, 3, 4, 3 ] [ 'a2', 'b2', 'c2' ]
   ```
   Спершу новий, потім старий: менше за три не буває.

11. Один з розв'язків:

   ```js
   const restartGuard = (max, windowMs) => {
     let times = [];
     return (now) => {
       times = times.filter((t) => now - t < windowMs);
       if (times.length >= max) return false;
       times.push(now);
       return true;
     };
   };
   const allow = restartGuard(2, 1000);
   console.log([0, 100, 200, 1050, 1060].map(allow));
   ```

   ```text
   [ true, true, false, true, false ]
   ```
