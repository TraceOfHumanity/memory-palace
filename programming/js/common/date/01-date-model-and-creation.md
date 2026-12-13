# Date: модель, створення, компоненти

`Date` у JavaScript — це **одне число**: кількість мілісекунд від 1 січня 1970 року 00:00:00 UTC. Ні часового поясу, ні формату, ні «дня» всередині немає. Рік, місяць, година з'являються лише тоді, коли число **читають** — у локальному поясі процесу (`getHours`) або в UTC (`getUTCHours`). Більшість помилок з датами — це плутанина між моментом часу і його відображенням у певному поясі. Ця нотатка пояснює модель, усі способи створити дату, геттери й сеттери, перекочування компонентів, недійсні дати, порівняння і мутабельність. Парсинг і форматування — у [02-parsing-and-formatting.md](02-parsing-and-formatting.md), арифметика й пояси — у [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md), новий API — у [04-temporal.md](04-temporal.md).

Пов'язані нотатки: [02-parsing-and-formatting.md](02-parsing-and-formatting.md), [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md), [04-temporal.md](04-temporal.md), [type-coercion.md](../type-coercion.md).

Локальний пояс процесу Node задає змінна середовища `TZ`. Усі приклади нижче працюють у поясі Києва: UTC+2 взимку і UTC+3 влітку.

```js
process.env.TZ = "Europe/Kyiv";
```

## 1. Модель: момент на осі часу

```js
const epoch = new Date(0);
console.log(epoch.getTime(), epoch.toISOString());
console.log(epoch.getUTCHours(), epoch.getHours());
console.log(new Date(86_400_000).toISOString());
```

```text
▶ 0 1970-01-01T00:00:00.000Z
▶ 0 3
▶ 1970-01-02T00:00:00.000Z
```

Той самий момент `0` в UTC — це північ, а в Києві — 03:00 (у 1970 році Київ жив за московським часом, UTC+3). Число одне, відображень багато.

**Діапазон.** Специфікація дозволяє ±8,64·10¹⁵ мс — рівно 100 000 000 днів у кожен бік від епохи, близько ±273 790 років. За межами — недійсна дата.

```js
console.log(new Date(8.64e15).toISOString(), new Date(-8.64e15).toISOString());
console.log(new Date(8.64e15 + 1).getTime());
```

```text
▶ +275760-09-13T00:00:00.000Z -271821-04-20T00:00:00.000Z
▶ NaN
```

**Мілісекунди, не секунди.** Unix time у більшості систем (бази даних, JWT, API) — у **секундах**. Переводячи, множте на 1000:

```js
const unixSeconds = 1_700_000_000;
console.log(new Date(unixSeconds).toISOString());
console.log(new Date(unixSeconds * 1000).toISOString());
console.log(Math.floor(new Date("2023-11-14T22:13:20Z").getTime() / 1000));
```

```text
▶ 1970-01-20T16:13:20.000Z
▶ 2023-11-14T22:13:20.000Z
▶ 1700000000
```

## 2. Створення

| Виклик | Результат |
|---|---|
| `new Date()` | поточний момент |
| `new Date(ms)` | момент `ms` мілісекунд від епохи |
| `new Date(string)` | розбір рядка ([02-parsing-and-formatting.md](02-parsing-and-formatting.md)) |
| `new Date(y, m, d?, h?, min?, s?, ms?)` | компоненти в **локальному** поясі |
| `new Date(Date.UTC(y, m, …))` | компоненти в UTC |
| `new Date(date)` | копія |
| `Date()` без `new` | **рядок** з поточним часом, аргументи ігноруються |
| `Date.now()` | число мс зараз, без створення об'єкта |

```js
const local = new Date(2024, 0, 15, 10, 30);
const utc = new Date(Date.UTC(2024, 0, 15, 10, 30));
console.log(local.toISOString(), utc.toISOString());
console.log(typeof Date(), typeof new Date(), typeof Date.now(), typeof Date.UTC(2024, 0));
console.log(Date(0) === Date(1e12));
```

```text
▶ 2024-01-15T08:30:00.000Z 2024-01-15T10:30:00.000Z
▶ string object number number
▶ true
```

### Місяці з нуля

Місяць у конструкторі й геттерах — **від 0 до 11**: січень — 0, грудень — 11. День місяця — від 1. День тижня (`getDay`) — від 0 (неділя) до 6 (субота).

```js
const d = new Date(2024, 11, 25);
console.log(d.getFullYear(), d.getMonth(), d.getDate(), d.getDay());
console.log(new Date(2024, 1).getDate(), new Date(2024).getTime());
```

```text
▶ 2024 11 25 3
▶ 1 2024
```

`new Date(2024, 1)` — 1 лютого (відсутні компоненти: день 1, час 00:00). А `new Date(2024)` з **одним** числом — це 2024 мілісекунди від епохи, а не 2024 рік.

### Роки 0–99

Конструктор з компонентами і `Date.UTC` додають 1900 до року від 0 до 99 — спадок 1990-х. Щоб отримати справжній рік 50, використовують `setFullYear`.

```js
console.log(new Date(50, 0, 1).getFullYear(), new Date(Date.UTC(99, 0)).getUTCFullYear());
const year50 = new Date(Date.UTC(2000, 0, 1));
year50.setUTCFullYear(50);
console.log(year50.toISOString());
```

```text
▶ 1950 1999
▶ 0050-01-01T00:00:00.000Z
```

## 3. Геттери: локальні й UTC

Кожен геттер має дві версії: локальну і UTC.

| Компонент | Локально | UTC | Діапазон |
|---|---|---|---|
| рік | `getFullYear` | `getUTCFullYear` | повний рік |
| місяць | `getMonth` | `getUTCMonth` | 0–11 |
| день місяця | `getDate` | `getUTCDate` | 1–31 |
| день тижня | `getDay` | `getUTCDay` | 0 (нд) – 6 (сб) |
| години | `getHours` | `getUTCHours` | 0–23 |
| хвилини, секунди, мс | `getMinutes`, `getSeconds`, `getMilliseconds` | `getUTC…` | |
| зсув поясу | `getTimezoneOffset` | — | хвилини, **UTC мінус локальний** |
| число | `getTime`, `valueOf` | те саме | мс від епохи |

```js
const m = new Date("2024-01-31T23:30:00Z");
console.log(m.getUTCDate(), m.getUTCHours(), m.getUTCMonth());
console.log(m.getDate(), m.getHours(), m.getMonth());
console.log(m.getTimezoneOffset(), new Date("2024-07-01T00:00:00Z").getTimezoneOffset());
```

```text
▶ 31 23 0
▶ 1 1 1
▶ -120 -180
```

О 23:30 UTC 31 січня в Києві вже 01:30 **1 лютого** — інший день і інший місяць. `getTimezoneOffset` повертає `-120` взимку і `-180` влітку: знак протилежний до звичного «UTC+2», бо це UTC **мінус** локальний час.

`getYear()` — застарілий метод (рік мінус 1900), ним не користуються.

## 4. Сеттери і перекочування

Сеттери (`setFullYear`, `setMonth`, `setDate`, `setHours`, … і `setUTC…`) **змінюють** об'єкт і повертають нове число мілісекунд. Багато з них приймають кілька компонентів: `setFullYear(y, m, d)`, `setHours(h, min, s, ms)`.

Значення поза діапазоном **перекочуються** (overflow): 32 січня — це 1 лютого, година 25 — 01:00 наступного дня, день 0 — останній день попереднього місяця. Це не помилка, а властивість, на якій будується арифметика дат.

```js
console.log(new Date(2024, 0, 32).toDateString());
console.log(new Date(2024, 1, 0).getDate(), new Date(2023, 2, 0).getDate());
console.log(new Date(2024, 0, 1, 25).toString());
console.log(new Date(2024, -1, 1).toDateString(), new Date(2024, 12, 1).toDateString());
```

```text
▶ Thu Feb 01 2024
▶ 31 28
▶ Tue Jan 02 2024 01:00:00 GMT+0200 (Eastern European Standard Time)
▶ Fri Dec 01 2023 Wed Jan 01 2025
```

`new Date(y, m + 1, 0).getDate()` — кількість днів у місяці `m`: день 0 наступного місяця — останній день поточного.

```js
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
console.log([0, 1, 3].map((m) => daysInMonth(2024, m)), daysInMonth(2100, 1));
const d = new Date(2024, 0, 31);
const ret = d.setMonth(1);
console.log(ret === d.getTime(), d.toDateString());
```

```text
▶ [ 31, 29, 30 ] 28
▶ true Sat Mar 02 2024
```

Остання пастка: `setMonth(1)` для 31 січня дає **2 березня** — 31 лютого не існує і перекочується. Як правильно додавати місяці — у [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md).

## 5. Недійсна дата

Якщо значення неможливо отримати, `Date` стає **недійсним**: всередині `NaN`. Об'єкт створюється без винятку, і помилка «тихо» поширюється далі.

```js
const bad = new Date("not a date");
console.log(bad.getTime(), String(bad), bad.getFullYear());
console.log(bad instanceof Date, isNaN(bad), Number.isNaN(bad.getTime()));
let err = "";
try {
  bad.toISOString();
} catch (e) {
  err = `${e.name}: ${e.message}`;
}
console.log(err, JSON.stringify({ bad }));
```

```text
▶ NaN Invalid Date NaN
▶ true true true
▶ RangeError: Invalid time value {"bad":null}
```

| Операція з недійсною датою | Результат |
|---|---|
| `getTime()`, будь-який геттер | `NaN` |
| `String(d)`, `toString()` | `"Invalid Date"` |
| `toISOString()` | `RangeError` |
| `toJSON()`, `JSON.stringify` | `null` |
| порівняння `<`, `>` | завжди `false` |

Надійна перевірка:

```js
const isValidDate = (d) => d instanceof Date && !Number.isNaN(d.getTime());
console.log(isValidDate(new Date()), isValidDate(new Date("x")), isValidDate("2024-01-01"), isValidDate(new Date(NaN)));
```

```text
▶ true false false false
```

Сеттер з `NaN` робить дату недійсною, а сеттер на недійсній даті здебільшого лишає її недійсною — крім `setTime` і `setFullYear`, які відновлюють значення:

```js
const d = new Date(2024, 0, 1);
d.setDate(NaN);
console.log(d.getTime());
d.setFullYear(2024);
console.log(d.toDateString());
```

```text
▶ NaN
▶ Mon Jan 01 2024
```

## 6. Порівняння і перетворення на число

`Date` — об'єкт, тож `==` і `===` порівнюють **посилання**. Оператори `<`, `>`, `-` перетворюють дату на число (через `valueOf`). Оператор `+` з рядком — на рядок.

```js
const a = new Date(2024, 0, 1);
const b = new Date(2024, 0, 1);
console.log(a === b, a == b, a.getTime() === b.getTime(), +a === +b);
console.log(a < new Date(2024, 0, 2), b - a, new Date(2024, 0, 2) - a);
console.log(typeof (a + 1), typeof (a - 1), typeof +a);
```

```text
▶ false false true true
▶ true 0 86400000
▶ string number number
```

| Вираз | Що відбувається |
|---|---|
| `a - b` | різниця в мс |
| `+a`, `Number(a)`, `a.valueOf()` | мс |
| `a + 1`, `` `${a}` ``, `String(a)` | рядок (Date — єдиний вбудований тип з підказкою `"string"` за замовчуванням для `+`) |
| `a <= b` | числове порівняння |
| `a === b` | порівняння посилань |

Сортування масиву дат — компаратором `(x, y) => x - y`. Без компаратора `sort` порівнює рядки `toString()`, тобто за днем тижня:

```js
const dates = [new Date(2024, 5, 1), new Date(2023, 0, 1), new Date(2024, 0, 1)];
console.log(dates.slice().sort().map((d) => d.getFullYear() + "-" + (d.getMonth() + 1)));
console.log(dates.slice().sort((x, y) => x - y).map((d) => d.getFullYear() + "-" + (d.getMonth() + 1)));
```

```text
▶ [ '2024-1', '2024-6', '2023-1' ]
▶ [ '2023-1', '2024-1', '2024-6' ]
```

Без компаратора рядки порівнюються за першими літерами: «Mon…» < «Sat…» < «Sun…».

## 7. Мутабельність

`Date` — змінюваний об'єкт. Передаючи його у функцію чи зберігаючи в кількох місцях, ви ділите один об'єкт: сеттер в одному місці змінює дату скрізь.

```js
const start = new Date(2024, 0, 1);
const event = { start };
const end = event.start;
end.setDate(10);
console.log(start.getDate(), event.start === start);
const safeAddDays = (d, n) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
};
const next = safeAddDays(start, 1);
console.log(start.getDate(), next.getDate());
```

```text
▶ 10 true
▶ 10 11
```

Правило: функції, що «змінюють» дату, створюють копію `new Date(d)` і повертають її. `Object.freeze(date)` не допоможе — сеттери змінюють внутрішній слот, а не властивості:

```js
const frozen = Object.freeze(new Date(2024, 0, 1));
frozen.setFullYear(2030);
console.log(frozen.getFullYear(), Object.isFrozen(frozen));
```

```text
▶ 2030 true
```

Тому в нових кодових базах дати часто зберігають як числа (мс) або рядки ISO, а `Date` створюють лише для обчислень. Незмінні типи дат є в Temporal ([04-temporal.md](04-temporal.md)).

## 8. Поточний час

```js
const t1 = Date.now();
const t2 = new Date().getTime();
console.log(typeof t1, t2 - t1 >= 0, t2 - t1 < 1000);
```

```text
▶ number true true
```

`Date.now()` — годинник реального часу системи: його можуть перевести вручну, синхронізувати з NTP, тож він може стрибнути назад. Для вимірювання тривалості використовують монотонний `performance.now()` — про це в [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md).

## Кілька способів зрозуміти

- **Число з окулярами.** `Date` = число мс. Геттери — окуляри, крізь які видно рік, місяць і годину в певному поясі. `getHours` — окуляри локального поясу, `getUTCHours` — окуляри UTC.
- **Одометр.** Компоненти — колеса одометра: перекрутили дні за 31 — перекинулося колесо місяців. Тому `new Date(2024, 0, 32)` — 1 лютого, а день 0 — останній день попереднього місяця.
- **Мітка на стрічці.** Порівнювати дати — означає порівнювати позиції міток на нескінченній стрічці часу: `a - b`, `a < b`. Порівнювати об'єкти `===` — означає питати, чи це одна й та сама паперова мітка.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `new Date(2024, 3, 1)` — 1 березня | місяці з 0: це 1 **квітня** |
| `new Date(unixSeconds)` | `new Date(unixSeconds * 1000)` |
| `a === b` для дат | `a.getTime() === b.getTime()` |
| `dates.sort()` | `dates.sort((x, y) => x - y)` |
| `getDay()` як день місяця | `getDate()`; `getDay()` — день тижня |
| `getTimezoneOffset() === 120` для UTC+2 | повертає `-120` |
| Змінювати дату, отриману як аргумент | копія `new Date(d)` |
| Перевіряти дату через `if (date)` | недійсна дата — теж об'єкт; `Number.isNaN(d.getTime())` |
| `new Date(2024)` як 2024 рік | це 2024 мс; рік — `new Date(2024, 0)` |

## Шпаргалка

```js
new Date(y, m0, d, h, min, s, ms);
new Date(Date.UTC(y, m0, d));
new Date(ms); new Date(date); Date.now();
d.getFullYear(); d.getMonth(); d.getDate(); d.getDay(); d.getHours();
d.getUTCFullYear(); d.getTimezoneOffset();
new Date(y, m0 + 1, 0).getDate();
Number.isNaN(d.getTime());
a - b; a.getTime() === b.getTime(); arr.sort((x, y) => x - y);
const copy = new Date(d);
```

## Задачі для закріплення

У задачах діє пояс `Europe/Kyiv`, а функція `ymd(d)` повертає локальну дату у вигляді `YYYY-MM-DD`.

### Рівень 1. Основи

**1.** Що виведе код?

```js
const d = new Date(2024, 4, 10);
console.log(d.getMonth(), d.getMonth() + 1, d.getDate());
```

**2.** Що виведе код?

```js
console.log(new Date(0).toISOString(), new Date(1000).toISOString());
```

**3.** Що виведе код?

```js
console.log(new Date(2024, 0, 1).getDay(), new Date(2024, 0, 7).getDay());
```

**4.** Що виведе код?

```js
console.log(typeof Date(), typeof new Date(), Date.now() > 0);
```

**5.** Що виведе код?

```js
console.log(new Date(Date.UTC(2024, 1, 29)).toISOString());
```

**6.** Що виведе код?

```js
console.log(Date.UTC(1970, 0, 2), Date.UTC(1970, 0, 1, 0, 0, 1));
```

**7.** Що виведе код?

```js
console.log(ymd(new Date(2024, 0, 32)), ymd(new Date(2024, 1, 30)));
```

**8.** Що виведе код?

```js
console.log(new Date(2023, 2, 0).getDate(), new Date(2024, 2, 0).getDate());
```

**9.** Що виведе код?

```js
const d = new Date("2024-06-15T21:30:00Z");
console.log(d.getUTCHours(), d.getHours(), d.getUTCDate(), d.getDate());
```

**10.** Що виведе код?

```js
console.log(new Date("2024-01-15T00:00:00Z").getTimezoneOffset(), new Date("2024-08-15T00:00:00Z").getTimezoneOffset());
```

**11.** Що виведе код?

```js
const a = new Date(2024, 0, 1);
const b = new Date(2024, 0, 1);
console.log(a == b, a <= b, a >= b, +a === +b);
```

**12.** Що виведе код?

```js
console.log(new Date(2024, 0, 2) - new Date(2024, 0, 1));
```

**13.** Що виведе код?

```js
console.log(new Date(1_700_000_000).toISOString(), new Date(1_700_000_000 * 1000).toISOString());
```

### Рівень 2. Деталі й поведінка

**14.** Що виведе код?

```js
console.log(new Date(2024).getTime(), new Date(2024, 0).getFullYear());
```

**15.** Що виведе код?

```js
console.log(new Date(99, 0).getFullYear(), new Date(100, 0).getFullYear(), new Date(0, 0).getFullYear());
```

**16.** Що виведе код?

```js
const d = new Date(2024, 0, 31);
d.setMonth(1);
console.log(ymd(d));
```

**17.** Що виведе код?

```js
const d = new Date(2024, 0, 1, 12);
d.setHours(-1);
console.log(ymd(d), d.getHours());
```

**18.** Що виведе код?

```js
const d = new Date(2024, 0, 1);
const r = d.setDate(15);
console.log(r === d.getTime(), typeof r);
```

**19.** Що виведе код?

```js
const d = new Date(2024, 0, 1);
d.setFullYear(2025, 11, 31);
console.log(ymd(d));
```

**20.** Що виведе код?

```js
const d = new Date(2024, 0, 1, 10, 20, 30, 400);
d.setHours(0, 0, 0, 0);
console.log(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
```

**21.** Що виведе код?

```js
console.log(new Date(2024, 0, 1, 0, 90).getHours(), new Date(2024, 0, 1, 0, 0, 3600).getHours());
```

**22.** Що виведе код?

```js
console.log(ymd(new Date(2024, 13, 1)), ymd(new Date(2024, -13, 1)));
```

**23.** Що виведе код?

```js
const bad = new Date("hello");
console.log(String(bad), bad.getTime(), bad.getMonth(), JSON.stringify([bad]));
```

**24.** Що виведе код?

```js
const bad = new Date(NaN);
let msg;
try {
  bad.toISOString();
} catch (e) {
  msg = e.name;
}
console.log(msg, bad < new Date(), bad > new Date(), bad == bad);
```

**25.** Що виведе код?

```js
console.log(new Date(8.64e15).getTime(), new Date(8.64e15 + 1).getTime(), new Date(-8.64e15 - 1).getTime());
```

**26.** Що виведе код?

```js
const d = new Date(2024, 0, 1);
console.log(typeof (d + 0), typeof (d - 0), typeof (d * 1), `${d}`.slice(0, 15));
```

### Рівень 3. Нюанси та пастки

**27.** Що виведе код?

```js
const d = new Date("2024-12-31T22:30:00Z");
console.log(d.getFullYear(), d.getUTCFullYear(), d.getMonth(), d.getUTCMonth());
```

**28.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 0, 1));
console.log(d.getDay(), d.getUTCDay(), d.getHours());
```

**29.** Що виведе код?

```js
const list = [new Date(2024, 2, 1), new Date(2024, 0, 1), new Date(2024, 1, 1)];
console.log(list.slice().sort().map((d) => d.getMonth()), list.slice().sort((a, b) => a - b).map((d) => d.getMonth()));
```

**30.** Що виведе код?

```js
const a = new Date(2024, 0, 1);
const b = a;
b.setDate(5);
console.log(a.getDate(), a === b);
```

**31.** Що виведе код?

```js
const a = new Date(2024, 0, 1);
const b = new Date(a);
b.setDate(5);
console.log(a.getDate(), b.getDate(), a === b);
```

**32.** Що виведе код?

```js
const f = Object.freeze(new Date(2024, 0, 1));
f.setMonth(5);
console.log(f.getMonth());
```

**33.** Що виведе код?

```js
const d = new Date(2024, 0, 1);
d.setMonth(NaN);
console.log(d.getTime());
d.setDate(10);
console.log(d.getTime());
d.setTime(0);
console.log(d.toISOString());
```

**34.** Що виведе код?

```js
const d = new Date(Date.UTC(2000, 0, 1));
d.setUTCFullYear(5);
console.log(d.toISOString(), new Date(Date.UTC(5, 0, 1)).toISOString());
```

**35.** Що виведе код?

```js
console.log(new Date(2024, 1, 29).getDate(), new Date(2023, 1, 29).getDate(), new Date(2023, 1, 29).getMonth());
```

**36.** Що виведе код?

```js
console.log([new Date(0)].includes(new Date(0)), new Set([+new Date(0)]).has(+new Date(0)));
```

**37.** Що виведе код?

```js
const d = new Date(2024, 0, 15);
console.log(Math.max(d, new Date(2024, 5, 1)), typeof Math.max(d));
```

**38.** Що виведе код?

```js
const ms = new Date(2024, 2, 31, 3, 30);
console.log(ms.getHours(), ms.getTimezoneOffset());
```

### Рівень 4. Практика

**39.** Напишіть `daysInMonth(year, month1)`, де `month1` — місяць від 1 до 12. Виведіть значення для лютого 2024, лютого 2023, квітня 2024 і лютого 1900.

**40.** Напишіть `isLeapYear(y)` через перекочування `Date` і перевірте на 1900, 2000, 2023, 2024.

**41.** Напишіть `isValidDate(v)`, яка повертає `true` лише для об'єкта `Date` з дійсним значенням. Перевірте на `new Date()`, `new Date("2024-02-30x")`, `"2024-01-01"`, `null`, `new Date(0)`.

**42.** Напишіть `startOfDay(d)`, що повертає **нову** дату з локальним часом 00:00:00.000, не змінюючи аргумент.

**43.** Напишіть `lastDayOfMonth(d)` — нову дату останнього дня того самого місяця. Виведіть для 10 лютого 2024 і 31 грудня 2024.

**44.** Відсортуйте масив рядків ISO за зростанням дати і виведіть найранішу та найпізнішу.

**45.** Що виведе код?

```js
const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
console.log(weekday[new Date(2024, 7, 24).getDay()], weekday[new Date(2000, 0, 1).getDay()]);
```

**46.** Напишіть `countWeekdays(year, month0, weekday)`: скільки в місяці днів із даним днем тижня. Порахуйте п'ятниці в березні 2024 і неділі в лютому 2026.

**47.** Напишіть `fromUnix(seconds)` і `toUnix(date)` для Unix time у секундах; перевірте, що `toUnix(fromUnix(1_700_000_123))` повертає те саме число.

**48.** Що виведе код?

```js
const birthdays = [new Date(1990, 4, 3), new Date(1985, 11, 1), new Date(2001, 0, 20)];
const oldest = birthdays.reduce((a, b) => (a < b ? a : b));
console.log(ymd(oldest), Math.min(...birthdays) === oldest.getTime());
```

**49.** Чому `new Date(2024, 0, 31).setMonth(1)` дає березень, а не лютий? Як отримати останній день лютого, якщо в лютому менше днів?

**50.** Що таке `getTimezoneOffset()` і чому для Києва взимку він від'ємний?

### Відповіді

1. `▶ 4 5 10`

2. `▶ 1970-01-01T00:00:00.000Z 1970-01-01T00:00:01.000Z`

3. `▶ 1 0`

4. `▶ string object true`

5. `▶ 2024-02-29T00:00:00.000Z`

6. `▶ 86400000 1000`

7. `▶ 2024-02-01 2024-03-01`

8. `▶ 28 29`

9. `▶ 21 0 15 16`

10. `▶ -120 -180`

11. `▶ false true true true`

12. `▶ 86400000`

13. `▶ 1970-01-20T16:13:20.000Z 2023-11-14T22:13:20.000Z`

14. `▶ 2024 2024`

15. `▶ 1999 100 1900`

16. `▶ 2024-03-02`

17. `▶ 2023-12-31 23`

18. `▶ true number`

19. `▶ 2025-12-31`

20. `▶ 0 0 0 0`

21. `▶ 1 1`

22. `▶ 2025-02-01 2022-12-01`

23. `▶ Invalid Date NaN NaN [null]`

24. `▶ RangeError false false true`

25. `▶ 8640000000000000 NaN NaN`

26. `▶ string number number Mon Jan 01 2024`

27. `▶ 2025 2024 0 11`

28. `▶ 1 1 2`

29. `▶ [ 2, 0, 1 ] [ 0, 1, 2 ]`

30. `▶ 5 true`

31. `▶ 1 5 false`

32. `▶ 5`

33. Результат:

   ```text
   ▶ NaN
   ▶ NaN
   ▶ 1970-01-01T00:00:00.000Z
   ```

34. `▶ 0005-01-01T00:00:00.000Z 1905-01-01T00:00:00.000Z`

35. `▶ 29 1 2`

36. `▶ false true`

37. `▶ 1717189200000 number`

38. `▶ 4 -180`

39. Один з розв'язків:

   ```js
   const daysInMonth = (year, month1) => new Date(year, month1, 0).getDate();
   console.log(daysInMonth(2024, 2), daysInMonth(2023, 2), daysInMonth(2024, 4), daysInMonth(1900, 2));
   ```

   Перевірка:

   ```text
   ▶ 29 28 30 28
   ```

40. Один з розв'язків:

   ```js
   const isLeapYear = (y) => new Date(y, 1, 29).getDate() === 29;
   console.log([1900, 2000, 2023, 2024].map(isLeapYear));
   ```

   Перевірка:

   ```text
   ▶ [ false, true, false, true ]
   ```

41. Один з розв'язків:

   ```js
   const isValidDate = (v) => v instanceof Date && !Number.isNaN(v.getTime());
   console.log([new Date(), new Date("2024-02-30x"), "2024-01-01", null, new Date(0)].map(isValidDate));
   ```

   Перевірка:

   ```text
   ▶ [ true, false, false, false, true ]
   ```

42. Один з розв'язків:

   ```js
   const startOfDay = (d) => {
     const c = new Date(d);
     c.setHours(0, 0, 0, 0);
     return c;
   };
   const src = new Date(2024, 4, 9, 17, 45);
   const s = startOfDay(src);
   console.log(ymd(s), s.getHours(), src.getHours());
   ```

   Перевірка:

   ```text
   ▶ 2024-05-09 0 17
   ```

43. Один з розв'язків:

   ```js
   const lastDayOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
   console.log(ymd(lastDayOfMonth(new Date(2024, 1, 10))), ymd(lastDayOfMonth(new Date(2024, 11, 31))));
   ```

   Перевірка:

   ```text
   ▶ 2024-02-29 2024-12-31
   ```

44. Один з розв'язків:

   ```js
   const iso = ["2024-05-01T10:00:00Z", "2023-12-31T23:59:59Z", "2024-01-15T00:00:00Z"];
   const sorted = iso.map((s) => new Date(s)).sort((a, b) => a - b);
   console.log(sorted[0].toISOString(), sorted.at(-1).toISOString());
   ```

   Перевірка:

   ```text
   ▶ 2023-12-31T23:59:59.000Z 2024-05-01T10:00:00.000Z
   ```

45. `▶ Sat Sat`

46. Один з розв'язків:

   ```js
   const countWeekdays = (year, month0, weekday) => {
     const days = new Date(year, month0 + 1, 0).getDate();
     let n = 0;
     for (let d = 1; d <= days; d++) if (new Date(year, month0, d).getDay() === weekday) n++;
     return n;
   };
   console.log(countWeekdays(2024, 2, 5), countWeekdays(2026, 1, 0));
   ```

   Перевірка:

   ```text
   ▶ 5 4
   ```

47. Один з розв'язків:

   ```js
   const fromUnix = (s) => new Date(s * 1000);
   const toUnix = (d) => Math.floor(d.getTime() / 1000);
   console.log(fromUnix(1_700_000_123).toISOString(), toUnix(fromUnix(1_700_000_123)));
   ```

   Перевірка:

   ```text
   ▶ 2023-11-14T22:15:23.000Z 1700000123
   ```

48. `▶ 1985-12-01 true`

49. `setMonth(1)` лишає день 31; 31 лютого не існує і перекочується на 2 березня. Треба обмежити день: взяти `Math.min(31, new Date(2024, 2, 0).getDate())` і встановити місяць і день разом, наприклад `d.setMonth(1, Math.min(d.getDate(), daysInFeb))`.

50. Це різниця UTC мінус локальний час у хвилинах для конкретної дати. Київ узимку на 2 години попереду UTC, тому UTC − локальний = −120. Значення залежить від дати через літній час (влітку −180).
