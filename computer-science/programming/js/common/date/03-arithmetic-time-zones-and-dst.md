# Date: арифметика, часові пояси і літній час

Додати годину до дати — просто: плюс 3 600 000 мс. Додати **день** — вже ні: у день переходу на літній час доба триває 23 або 25 годин. Додати **місяць** — ще складніше: який день буде після 31 січня? Порахувати, скільки днів між датами, обчислити вік, знайти початок тижня, показати час зустрічі в Токіо, запланувати щоденне нагадування о 9:00 — усе це вимагає розрізняти **тривалість** (фіксована кількість мс) і **календарні одиниці** (день, місяць, рік, що залежать від поясу і календаря). Ця нотатка дає правила й готові функції. Модель `Date` — у [01-date-model-and-creation.md](01-date-model-and-creation.md), форматування — у [02-parsing-and-formatting.md](02-parsing-and-formatting.md), Temporal, що розв'язує ці задачі вбудовано, — у [04-temporal.md](04-temporal.md).

Пов'язані нотатки: [01-date-model-and-creation.md](01-date-model-and-creation.md), [02-parsing-and-formatting.md](02-parsing-and-formatting.md), [04-temporal.md](04-temporal.md), [01-measuring-and-profiling.md](../../performance/01-measuring-and-profiling.md).

Приклади виконуються в поясі Києва. У 2024 році Київ перейшов на літній час 31 березня (о 03:00 годинник переведено на 04:00) і повернувся на зимовий 27 жовтня (о 04:00 — назад на 03:00).

```js
process.env.TZ = "Europe/Kyiv";
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hm = (d) => `${ymd(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
```

## 1. Тривалість і календарні одиниці

| | Тривалість | Календарна одиниця |
|---|---|---|
| приклади | 90 хвилин, 24 години, 1500 мс | 1 день, 1 місяць, 1 рік |
| довжина | завжди однакова | залежить від дати і поясу: день 23/24/25 год, місяць 28–31 день |
| у `Date` | додавання мс: `new Date(d.getTime() + ms)` | сеттери: `setDate(getDate() + n)`, `setMonth(…)` |
| коли потрібна | таймаути, «через 2 години», вимір часу | «завтра о тій самій порі», «щомісяця 15-го» |

В ECMAScript кожна доба має рівно 86 400 000 мс: **секунди координації** (leap seconds) ігноруються.

## 2. Додавання днів

```js
const addDaysCalendar = (d, n) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};
const addDaysFixed = (d, n) => new Date(d.getTime() + n * 86_400_000);
const beforeSpring = new Date(2024, 2, 30, 12, 0);
console.log(hm(addDaysCalendar(beforeSpring, 1)), "|", hm(addDaysFixed(beforeSpring, 1)));
const beforeAutumn = new Date(2024, 9, 26, 12, 0);
console.log(hm(addDaysCalendar(beforeAutumn, 1)), "|", hm(addDaysFixed(beforeAutumn, 1)));
console.log((addDaysCalendar(beforeSpring, 1) - beforeSpring) / 3_600_000, (addDaysCalendar(beforeAutumn, 1) - beforeAutumn) / 3_600_000);
```

```text
▶ 2024-03-31 12:00 | 2024-03-31 13:00
▶ 2024-10-27 12:00 | 2024-10-27 11:00
▶ 23 25
```

`setDate(getDate() + 1)` зберігає **годинник** (12:00 → 12:00), але між моментами 23 або 25 годин. Додавання 24 годин зберігає **тривалість**, але годинник зсувається на годину. Яке з двох потрібно — вирішує задача: «нагадати завтра о 12:00» — календарне, «токен діє 24 години» — тривалість.

Перекочування робить `setDate` безпечним на межах місяців і років:

```js
const addDaysCalendar = (d, n) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};
console.log(ymd(addDaysCalendar(new Date(2024, 1, 28), 2)), ymd(addDaysCalendar(new Date(2024, 11, 31), 1)), ymd(addDaysCalendar(new Date(2024, 0, 1), -1)));
```

```text
▶ 2024-03-01 2025-01-01 2023-12-31
```

## 3. Додавання місяців і років

`setMonth(getMonth() + n)` для дня 29–31 може перескочити в наступний місяць. Зазвичай очікують **обмеження** до останнього дня місяця (так роблять банки, Temporal, бібліотеки):

```js
const addMonths = (d, n) => {
  const c = new Date(d);
  const day = c.getDate();
  c.setDate(1);
  c.setMonth(c.getMonth() + n);
  const last = new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate();
  c.setDate(Math.min(day, last));
  return c;
};
const jan31 = new Date(2024, 0, 31);
const naive = new Date(jan31);
naive.setMonth(1);
console.log(ymd(naive), ymd(addMonths(jan31, 1)), ymd(addMonths(jan31, 2)), ymd(addMonths(jan31, -2)));
console.log(ymd(addMonths(new Date(2024, 1, 29), 12)), ymd(addMonths(new Date(2024, 1, 29), 48)));
console.log(ymd(addMonths(addMonths(jan31, 1), 1)), ymd(addMonths(jan31, 2)));
```

```text
▶ 2024-03-02 2024-02-29 2024-03-31 2023-11-30
▶ 2025-02-28 2028-02-29
▶ 2024-03-29 2024-03-31
```

Спершу ставимо день 1, щоб зсув місяця не перекотився, потім повертаємо день, обмежений довжиною місяця. Додавання місяців **не асоціативне**: `addMonths(addMonths(d, 1), 1)` для 31 січня дає 29 березня, а `addMonths(d, 2)` — 31 березня.

## 4. Різниця між датами

### Тривалість

`b - a` — мілісекунди між моментами. Ділити на 3 600 000 — точна кількість годин.

### Календарні дні

Ділити різницю на 86 400 000 — помилка, якщо між датами перехід на літній час: вийде 0,958 або 1,04. Правильно рахувати дні **між календарними датами**, перевівши їх у UTC-північ:

```js
const dayNumber = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
const a = new Date(2024, 2, 31, 0, 0);
const b = new Date(2024, 3, 1, 0, 0);
console.log((b - a) / 86_400_000, Math.floor((b - a) / 86_400_000), daysBetween(a, b));
console.log(daysBetween(new Date(2024, 0, 1), new Date(2025, 0, 1)), daysBetween(new Date(2024, 9, 27, 12), new Date(2024, 9, 26, 1)));
```

```text
▶ 0.9583333333333334 0 1
▶ 366 -1
```

`Date.UTC(y, m, d)` не має літнього часу, тож різниця завжди ділиться на 86 400 000 націло.

### Повні роки (вік) і місяці

```js
const fullYears = (birth, on) => {
  let years = on.getFullYear() - birth.getFullYear();
  if (on.getMonth() < birth.getMonth() || (on.getMonth() === birth.getMonth() && on.getDate() < birth.getDate())) years--;
  return years;
};
const fullMonths = (from, to) => {
  let m = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  if (to.getDate() < from.getDate()) m--;
  return m;
};
const birth = new Date(2000, 5, 15);
console.log(fullYears(birth, new Date(2024, 5, 14)), fullYears(birth, new Date(2024, 5, 15)), fullMonths(new Date(2024, 0, 31), new Date(2024, 2, 30)));
console.log(fullYears(new Date(2000, 1, 29), new Date(2023, 1, 28)), fullYears(new Date(2000, 1, 29), new Date(2023, 2, 1)));
```

```text
▶ 23 24 1
▶ 22 23
```

Хто народився 29 лютого, «стає старшим» у невисокосний рік 1 березня — за таким правилом рахують у більшості юрисдикцій, але не в усіх.

## 5. Межі періодів, тижні, квартали

```js
const startOfWeek = (d, weekStartsOn = 1) => {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const shift = (c.getDay() - weekStartsOn + 7) % 7;
  c.setDate(c.getDate() - shift);
  return c;
};
const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
const quarter = (d) => Math.floor(d.getMonth() / 3) + 1;
const dayOfYear = (d) => daysBetween(new Date(d.getFullYear(), 0, 1), d) + 1;
function daysBetween(a, b) {
  return (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000;
}
const d = new Date(2024, 4, 15, 18, 30);
console.log(ymd(startOfWeek(d)), ymd(startOfWeek(d, 0)), hm(endOfMonth(d)), quarter(d), dayOfYear(d), dayOfYear(new Date(2024, 11, 31)));
```

```text
▶ 2024-05-13 2024-05-12 2024-05-31 23:59 2 136 366
```

У більшості країн Європи і в стандарті ISO тиждень починається з понеділка, у США — з неділі. `getDay()` повертає 0 для неділі, тому формула `(day − start + 7) % 7` дає зсув назад до початку тижня.

### Номер тижня ISO 8601

Тиждень 1 — той, що містить перший четвер року. Тиждень належить року свого четверга, тож 30 грудня може бути тижнем 1 наступного року, а 1 січня — тижнем 52 або 53 попереднього.

```js
const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  return { year: t.getUTCFullYear(), week: Math.ceil(((t - yearStart) / 86_400_000 + 1) / 7) };
};
for (const [y, m, dd] of [[2024, 0, 1], [2024, 11, 30], [2021, 0, 3], [2020, 11, 31], [2026, 0, 1]]) {
  const w = isoWeek(new Date(y, m, dd));
  console.log(ymd(new Date(y, m, dd)), `${w.year}-W${String(w.week).padStart(2, "0")}`);
}
```

```text
▶ 2024-01-01 2024-W01
▶ 2024-12-30 2025-W01
▶ 2021-01-03 2020-W53
▶ 2020-12-31 2020-W53
▶ 2026-01-01 2026-W01
```

Алгоритм: зсунути дату на четвер того самого тижня (`+4 − день`, де понеділок = 1, неділя = 7), взяти рік цього четверга і порахувати, котрий він за рахунком.

## 6. Часові пояси

**Зсув** (offset) — різниця з UTC у конкретний момент: `+02:00`. **Пояс** (time zone) — набір правил з історією: коли який зсув діяв. `Europe/Kyiv` — пояс; `+02:00` і `+03:00` — його зсуви взимку і влітку. Правила змінюються рішеннями урядів, тому база поясів IANA (tzdata) оновлюється кілька разів на рік.

`Date` знає лише **два** пояси: UTC і локальний пояс процесу. Показати момент в іншому поясі можна через `Intl`:

```js
const meeting = new Date("2024-06-10T13:00:00Z");
for (const tz of ["Europe/Kyiv", "Europe/London", "America/New_York", "Asia/Tokyo", "Australia/Adelaide"]) {
  console.log(tz.padEnd(20), meeting.toLocaleString("en-GB", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" }));
}
```

```text
▶ Europe/Kyiv          10/06, 16:00 GMT+3
▶ Europe/London        10/06, 14:00 GMT+1
▶ America/New_York     10/06, 09:00 GMT-4
▶ Asia/Tokyo           10/06, 22:00 GMT+9
▶ Australia/Adelaide   10/06, 22:30 GMT+9:30
```

### Зсув поясу в момент часу

```js
const offsetMinutes = (date, timeZone) => {
  const s = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(date).find((p) => p.type === "timeZoneName").value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(s);
  return m ? (m[1] === "+" ? 1 : -1) * (+m[2] * 60 + +m[3]) : 0;
};
const winter = new Date("2024-01-15T12:00Z");
const summer = new Date("2024-07-15T12:00Z");
console.log(offsetMinutes(winter, "Europe/Kyiv"), offsetMinutes(summer, "Europe/Kyiv"), offsetMinutes(summer, "Asia/Kolkata"), offsetMinutes(summer, "America/St_Johns"), offsetMinutes(summer, "UTC"));
console.log(-winter.getTimezoneOffset(), -summer.getTimezoneOffset());
```

```text
▶ 120 180 330 -150 0
▶ 120 180
```

`getTimezoneOffset` дає той самий зсув із протилежним знаком — лише для локального поясу. Зсуви бувають не кратні годині: Індія +05:30, Ньюфаундленд −02:30 влітку, Непал +05:45.

### Час «на годиннику» в іншому поясі → момент

Задача: «зустріч 15 липня о 09:00 за Нью-Йорком» — який це момент? `Date` так не вміє. Алгоритм: вгадати момент, порахувати зсув поясу в ньому, виправити; повторити, бо зсув може змінитися.

```js
const zonedToInstant = (y, mo, d, h, mi, timeZone) => {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let t = wall;
  for (let i = 0; i < 2; i++) t = wall - offsetMinutes(new Date(t), timeZone) * 60_000;
  return new Date(t);
};
function offsetMinutes(date, timeZone) {
  const s = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(date).find((p) => p.type === "timeZoneName").value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(s);
  return m ? (m[1] === "+" ? 1 : -1) * (+m[2] * 60 + +m[3]) : 0;
}
console.log(zonedToInstant(2024, 7, 15, 9, 0, "America/New_York").toISOString(), zonedToInstant(2024, 1, 15, 9, 0, "America/New_York").toISOString(), zonedToInstant(2024, 7, 15, 9, 0, "Asia/Tokyo").toISOString());
```

```text
▶ 2024-07-15T13:00:00.000Z 2024-01-15T14:00:00.000Z 2024-07-15T00:00:00.000Z
```

Саме для таких задач і створено `Temporal.ZonedDateTime` ([04-temporal.md](04-temporal.md)).

## 7. Літній час: пропуск і повтор

Двічі на рік локальний годинник стрибає:

| Перехід | Що відбувається | Наслідок для `new Date(y, m, d, h)` |
|---|---|---|
| весна (Київ: 31.03.2024, 03:00 → 04:00) | година 03:00–03:59 **не існує** (gap) | час у пропуску зсувається вперед: 03:30 → 04:30 |
| осінь (Київ: 27.10.2024, 04:00 → 03:00) | година 03:00–03:59 буває **двічі** (overlap) | береться **перше** входження (ще літній час) |

```js
const gap = new Date(2024, 2, 31, 3, 30);
console.log(hm(gap), gap.toISOString());
const overlap = new Date(2024, 9, 27, 3, 30);
const second = new Date(overlap.getTime() + 3_600_000);
console.log(hm(overlap), overlap.toISOString(), "|", hm(second), second.toISOString());
const day = (y, m, d) => (new Date(y, m, d + 1) - new Date(y, m, d)) / 3_600_000;
console.log(day(2024, 2, 31), day(2024, 9, 27), day(2024, 5, 1));
```

```text
▶ 2024-03-31 04:30 2024-03-31T01:30:00.000Z
▶ 2024-10-27 03:30 2024-10-27T00:30:00.000Z | 2024-10-27 03:30 2024-10-27T01:30:00.000Z
▶ 23 25 24
```

Наслідки для коду:

- `setHours(h)` у день переходу може дати іншу годину, ніж просили.
- Задачі за розкладом «щодня о 03:30» у день пропуску спрацюють о 04:30 або не спрацюють, а в день повтору — двічі, якщо планувальник працює з годинником.
- Різницю в днях рахуйте через UTC-північ (розділ 4), а не діленням на 86 400 000.
- Записи журналу з локальним часом без зсуву неоднозначні в годину повтору — пишіть UTC або зсув.

## 8. Як зберігати дати

| Що зберігаємо | Як |
|---|---|
| момент події, що вже сталася (лог, платіж, створення запису) | UTC: ISO-рядок з `Z` або число мс |
| календарна дата без часу (день народження, свято) | рядок `YYYY-MM-DD`, **не** момент |
| майбутня подія в локальному часі (зустріч, розклад) | локальний час + IANA-пояс: `2025-03-10T09:00` + `Europe/Kyiv` |
| тривалість | число (секунди, мс) або ISO 8601 `PT1H30M` |

Майбутню зустріч не можна зберегти лише як UTC: якщо країна змінить правила літнього часу (так буває), UTC-момент покаже зустріч не о 09:00. Календарну дату не можна зберегти як північ UTC: користувач у Нью-Йорку побачить попередній день.

## 9. Годинники для вимірювання часу

| Годинник | Що це | Може стрибати назад | Для чого |
|---|---|---|---|
| `Date.now()` | системний реальний час, мс | так (NTP, ручне переведення) | мітки часу подій |
| `performance.now()` | монотонний, мс з дробовою частиною від `performance.timeOrigin` | ні | вимір тривалості |
| `process.hrtime.bigint()` (Node) | монотонний, наносекунди | ні | точні виміри в Node |

```js
const t0 = performance.now();
let s = 0;
for (let i = 0; i < 1e5; i++) s += i;
const t1 = performance.now();
console.log(typeof t0, t1 >= t0, Number.isInteger(t0) || t0 % 1 !== 0, typeof process.hrtime.bigint());
console.log(Math.abs(performance.timeOrigin + performance.now() - Date.now()) < 1000);
```

```text
▶ number true true bigint
▶ true
```

Тривалість завжди міряйте монотонним годинником: різниця двох `Date.now()` може бути від'ємною, якщо між викликами системний час переведено назад. Методику вимірювання описано в [01-measuring-and-profiling.md](../../performance/01-measuring-and-profiling.md).

## Кілька способів зрозуміти

- **Секундомір і календар.** Тривалість — секундомір: тикає рівномірно. Календарна одиниця — аркуш календаря: «наступний день» — інший аркуш незалежно від того, скільки годин минуло.
- **Стрічка і годинник на стіні.** Момент — точка на стрічці UTC. Годинник на стіні в певному поясі — функція від цієї точки, і двічі на рік вона робить стрибок: десь годинник перескакує поділку (пропуск), десь проходить її двічі (повтор).
- **Пояс — це правила, а не число.** `+02:00` — одне значення; `Europe/Kyiv` — історія і майбутнє значень. Зберігаючи майбутнє, зберігайте правила (назву поясу).

## Типові помилки

| Помилка | Правильно |
|---|---|
| `(b - a) / 86400000` як кількість днів | різниця UTC-північ календарних дат |
| `+86400000` як «завтра о тій самій порі» | `setDate(getDate() + 1)` |
| `setMonth(getMonth() + 1)` для 31-го числа | обмежити день останнім днем місяця |
| Зберігати майбутню зустріч як UTC | локальний час + IANA-пояс |
| Зберігати день народження як `Date` о півночі UTC | рядок `YYYY-MM-DD` |
| Вважати зсув поясу сталим | зсув залежить від дати (літній час, зміни правил) |
| Міряти тривалість `Date.now()` | `performance.now()` |
| Плутати зсув і пояс | `+03:00` — зсув, `Europe/Kyiv` — пояс |
| Неділя як початок тижня в ISO | ISO-тиждень починається з понеділка |

## Шпаргалка

```js
const addDays = (d, n) => { const c = new Date(d); c.setDate(c.getDate() + n); return c; };
const addHours = (d, h) => new Date(d.getTime() + h * 3_600_000);
const dayNum = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
const daysBetween = (a, b) => dayNum(b) - dayNum(a);
const daysInMonth = (y, m0) => new Date(y, m0 + 1, 0).getDate();
d.toLocaleString("en-GB", { timeZone: "Asia/Tokyo" });
new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d);
performance.now();
```

## Задачі для закріплення

У задачах діє пояс `Europe/Kyiv`; функції `ymd`, `hm`, `addDays` і `dayNum` — з розділів нотатки.

### Рівень 1. Основи

**1.** Що виведе код?

```js
const d = new Date(2024, 0, 10, 8, 0);
console.log(hm(new Date(d.getTime() + 90 * 60_000)), hm(addDays(d, 25)));
```

**2.** Що виведе код?

```js
console.log(ymd(addDays(new Date(2024, 1, 28), 1)), ymd(addDays(new Date(2023, 1, 28), 1)));
```

**3.** Що виведе код?

```js
console.log(dayNum(new Date(2024, 0, 2)) - dayNum(new Date(2024, 0, 1)), dayNum(new Date(2025, 0, 1)) - dayNum(new Date(2024, 0, 1)));
```

**4.** Що виведе код?

```js
const a = new Date(2024, 5, 1, 10);
const b = new Date(2024, 5, 1, 16, 45);
console.log((b - a) / 3_600_000, (b - a) / 60_000);
```

**5.** Що виведе код?

```js
const d = new Date(2024, 4, 15);
console.log(Math.floor(d.getMonth() / 3) + 1, Math.floor(new Date(2024, 11, 1).getMonth() / 3) + 1);
```

**6.** Що виведе код?

```js
const d = new Date("2024-01-15T10:00:00Z");
console.log(d.toLocaleTimeString("en-GB", { timeZone: "Asia/Tokyo" }), d.toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles" }));
```

**7.** Що виведе код?

```js
console.log(new Date("2024-01-15T00:00Z").getTimezoneOffset(), new Date("2024-06-15T00:00Z").getTimezoneOffset());
```

**8.** Що виведе код?

```js
const start = new Date(2024, 2, 30, 9, 0);
console.log(hm(addDays(start, 1)), (addDays(start, 1) - start) / 3_600_000);
```

**9.** Що виведе код?

```js
const start = new Date(2024, 2, 30, 9, 0);
console.log(hm(new Date(start.getTime() + 24 * 3_600_000)));
```

**10.** Що виведе код?

```js
console.log(ymd(addDays(new Date(2024, 0, 31), -31)), ymd(addDays(new Date(2024, 0, 1), 365)));
```

**11.** Що виведе код?

```js
const d = new Date(2024, 4, 15);
const monday = addDays(d, -((d.getDay() + 6) % 7));
console.log(d.getDay(), ymd(monday), monday.getDay());
```

**12.** Що виведе код?

```js
const d = new Date(2024, 0, 31);
d.setMonth(d.getMonth() + 1);
console.log(ymd(d));
```

**13.** Що виведе код?

```js
const t0 = performance.now();
const t1 = performance.now();
console.log(t1 >= t0, typeof t0);
```

### Рівень 2. Деталі й поведінка

**14.** Що виведе код?

```js
const gap = new Date(2024, 2, 31, 3, 15);
console.log(hm(gap), gap.getTimezoneOffset());
```

**15.** Що виведе код?

```js
const first = new Date(2024, 9, 27, 3, 15);
const later = new Date(first.getTime() + 3_600_000);
console.log(hm(first), hm(later), first.getTimezoneOffset(), later.getTimezoneOffset());
```

**16.** Що виведе код?

```js
const len = (y, m, d) => (new Date(y, m, d + 1) - new Date(y, m, d)) / 3_600_000;
console.log(len(2024, 2, 30), len(2024, 2, 31), len(2024, 9, 27), len(2024, 9, 28));
```

**17.** Що виведе код?

```js
const a = new Date(2024, 2, 31, 0, 0);
const b = new Date(2024, 3, 1, 0, 0);
console.log((b - a) / 86_400_000, Math.round((b - a) / 86_400_000), dayNum(b) - dayNum(a));
```

**18.** Що виведе код?

```js
const a = new Date(2024, 9, 1);
const b = new Date(2024, 10, 1);
console.log((b - a) / 86_400_000, dayNum(b) - dayNum(a));
```

**19.** Що виведе код?

```js
const d = new Date(2024, 2, 31, 12);
d.setHours(3, 30);
console.log(hm(d));
```

**20.** Що виведе код?

```js
const d = new Date("2024-03-31T00:30:00Z");
console.log(d.getHours(), new Date("2024-03-31T01:30:00Z").getHours());
```

**21.** Що виведе код?

```js
const fmt = (tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(new Date("2024-07-01T00:00Z")).find((p) => p.type === "timeZoneName").value;
console.log(["UTC", "Asia/Kathmandu", "Asia/Kolkata", "America/Sao_Paulo", "Australia/Lord_Howe"].map(fmt));
```

**22.** Що виведе код?

```js
const d = new Date("2024-06-10T23:30:00Z");
for (const tz of ["Pacific/Honolulu", "Europe/Kyiv", "Pacific/Auckland"]) console.log(tz, d.toLocaleDateString("en-CA", { timeZone: tz }));
```

**23.** Що виведе код?

```js
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
const d = new Date(2024, 1, 10);
console.log(ymd(startOfMonth(d)), hm(endOfMonth(d)), endOfMonth(d).getMilliseconds());
```

**24.** Що виведе код?

```js
const doy = (d) => dayNum(d) - dayNum(new Date(d.getFullYear(), 0, 1)) + 1;
console.log(doy(new Date(2024, 0, 1)), doy(new Date(2024, 2, 1)), doy(new Date(2023, 2, 1)), doy(new Date(2024, 11, 31)));
```

**25.** Що виведе код?

```js
const d = new Date(2024, 0, 31);
const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
next.setDate(Math.min(d.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
console.log(ymd(next));
```

**26.** Що виведе код?

```js
const d = new Date(2024, 1, 29);
const y = new Date(d);
y.setFullYear(y.getFullYear() + 1);
console.log(ymd(y));
```

**27.** Що виведе код?

```js
const d = new Date(2024, 9, 27, 12);
console.log((addDays(d, 1) - d) / 3_600_000, (addDays(d, -1) - d) / 3_600_000);
```

**28.** Що виведе код?

```js
const t = new Date("2024-06-10T12:00:00Z");
console.log(["Asia/Kathmandu", "America/St_Johns", "Asia/Kolkata"].map((tz) => t.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" })));
```

**29.** Що виведе код?

```js
const a = new Date("2024-03-30T22:00:00Z");
const b = new Date("2024-03-31T22:00:00Z");
console.log(hm(a), hm(b), dayNum(b) - dayNum(a), (b - a) / 3_600_000);
```

### Рівень 3. Нюанси та пастки

**30.** Що виведе код?

```js
const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  return `${y}-W${String(Math.ceil(((t - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7)).padStart(2, "0")}`;
};
console.log(isoWeek(new Date(2024, 11, 30)), isoWeek(new Date(2027, 0, 1)), isoWeek(new Date(2026, 11, 31)), isoWeek(new Date(2024, 5, 15)));
```

**31.** Що виведе код?

```js
const age = (b, on) => on.getFullYear() - b.getFullYear() - (on.getMonth() < b.getMonth() || (on.getMonth() === b.getMonth() && on.getDate() < b.getDate()) ? 1 : 0);
const b = new Date(2004, 1, 29);
console.log(age(b, new Date(2024, 1, 28)), age(b, new Date(2024, 1, 29)), age(b, new Date(2025, 1, 28)), age(b, new Date(2025, 2, 1)));
```

**32.** Що виведе код?

```js
const addMonths = (d, n) => {
  const c = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes());
  c.setDate(Math.min(d.getDate(), new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate()));
  return c;
};
const x = new Date(2024, 0, 31);
console.log(ymd(addMonths(addMonths(x, 1), 1)), ymd(addMonths(x, 2)), ymd(addMonths(addMonths(x, 1), -1)));
```

**33.** Що виведе код?

```js
const runs = [];
for (let h = 2; h <= 5; h++) runs.push(new Date(2024, 2, 31, h, 0).getHours());
console.log(runs);
```

**34.** Що виведе код?

```js
const seen = new Set();
for (let t = Date.UTC(2024, 9, 26, 23); t < Date.UTC(2024, 9, 27, 3); t += 30 * 60_000) seen.add(hm(new Date(t)).slice(11));
console.log([...seen].join(" "), seen.size);
```

**35.** Що виведе код?

```js
const meet = new Date("2024-03-28T15:00:00Z");
const fmt = (tz) => meet.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
const meet2 = new Date("2024-04-04T15:00:00Z");
const fmt2 = (tz) => meet2.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
console.log(fmt("Europe/Kyiv"), fmt("America/New_York"), "|", fmt2("Europe/Kyiv"), fmt2("America/New_York"));
```

**36.** Що виведе код?

```js
const d = new Date(2024, 5, 1, 12);
const viaFixed = new Date(d.getTime() + 30 * 86_400_000);
const viaCal = addDays(d, 30);
console.log(hm(viaFixed), hm(viaCal), viaFixed - viaCal);
```

**37.** Що виведе код?

```js
const d = new Date(2024, 2, 1, 12);
const viaFixed = new Date(d.getTime() + 30 * 86_400_000);
const viaCal = addDays(d, 30);
console.log(hm(viaFixed), hm(viaCal), (viaCal - viaFixed) / 60_000);
```

**38.** Що виведе код?

```js
process.env.TZ = "UTC";
const a = new Date(2024, 2, 31, 3, 30);
process.env.TZ = "Europe/Kyiv";
const b = new Date(2024, 2, 31, 3, 30);
console.log(a.toISOString(), b.toISOString());
```

**39.** Що виведе код?

```js
process.env.TZ = "Australia/Lord_Howe";
const d = new Date(2024, 3, 7, 1, 45);
const e = new Date(d.getTime() + 30 * 60_000);
console.log(d.getTimezoneOffset(), e.getTimezoneOffset(), `${e.getHours()}:${String(e.getMinutes()).padStart(2, "0")}`);
```

**40.** Що виведе код?

```js
const a = Date.now();
const b = Date.now();
console.log(b - a >= 0, typeof performance.timeOrigin, performance.timeOrigin > 1.6e12);
```

### Рівень 4. Практика

**41.** Напишіть `daysUntil(target, now)` — кількість календарних днів від `now` до `target` (0, якщо той самий день; від'ємне, якщо минуло). Перевірте через перехід на літній час: від 30 березня 23:00 до 1 квітня 00:30.

**42.** Напишіть `addMonthsClamped(d, n)`, що зберігає час доби і обмежує день. Виведіть результати для 31 березня 2024 + 1, 31 серпня 2024 + 6, 29 лютого 2024 − 12.

**43.** Напишіть `businessDaysBetween(a, b)` — кількість робочих днів (пн–пт) у напівінтервалі `[a, b)`. Порахуйте для травня 2024 і для тижня з понеділка 3 червня 2024.

**44.** Напишіть `nextWeekday(d, weekday)` — найближча **наступна** дата з даним днем тижня (не сьогодні). Знайдіть наступну п'ятницю після середи 15 травня 2024 і наступну середу після неї ж.

**45.** Напишіть `localTimeIn(date, timeZone)`, що повертає рядок `HH:mm` у заданому поясі, і виведіть час відкриття біржі `2024-11-04T14:30:00Z` у Нью-Йорку, Лондоні й Києві.

**46.** Напишіть `offsetOf(date, timeZone)` у хвилинах через `formatToParts` з `longOffset` і виведіть зсуви Києва, Нью-Йорка й Сіднея для 1 січня і 1 липня 2024.

**47.** Напишіть генератор щоденних нагадувань о 09:00 локального часу на `n` днів від дати і виведіть інтервали між ними в годинах для 5 днів від 29 березня 2024.

**48.** Напишіть `formatDuration(ms)` у вигляді `1d 02:03:04` (дні лише якщо є) і перевірте на 93 784 000 мс та 3 723 000 мс.

**49.** Чому день народження краще зберігати як рядок `YYYY-MM-DD`, а не як `Date` о півночі UTC?

**50.** Чому майбутню зустріч «10 березня 2027 о 09:00 у Києві» не варто зберігати лише як UTC-момент?

### Відповіді

1. `▶ 2024-01-10 09:30 2024-02-04 08:00`

2. `▶ 2024-02-29 2023-03-01`

3. `▶ 1 366`

4. `▶ 6.75 405`

5. `▶ 2 4`

6. `▶ 19:00:00 02:00:00`

7. `▶ -120 -180`

8. `▶ 2024-03-31 09:00 23`

9. `▶ 2024-03-31 10:00`

10. `▶ 2023-12-31 2024-12-31`

11. `▶ 3 2024-05-13 1`

12. `▶ 2024-03-02`

13. `▶ true number`

14. `▶ 2024-03-31 04:15 -180`

15. `▶ 2024-10-27 03:15 2024-10-27 03:15 -180 -120`

16. `▶ 24 23 25 24`

17. `▶ 0.9583333333333334 1 1`

18. `▶ 31.041666666666668 31`

19. `▶ 2024-03-31 04:30`

20. `▶ 2 4`

21. `▶ [ 'GMT', 'GMT+05:45', 'GMT+05:30', 'GMT-03:00', 'GMT+10:30' ]`

22. Результат:

   ```text
   ▶ Pacific/Honolulu 2024-06-10
   ▶ Europe/Kyiv 2024-06-11
   ▶ Pacific/Auckland 2024-06-11
   ```

23. `▶ 2024-02-01 2024-02-29 23:59 999`

24. `▶ 1 61 60 366`

25. `▶ 2024-02-29`

26. `▶ 2025-03-01`

27. `▶ 24 -25`

28. `▶ [ '17:45', '09:30', '17:30' ]`

29. `▶ 2024-03-31 00:00 2024-04-01 01:00 1 24`

30. `▶ 2025-W01 2026-W53 2026-W53 2024-W24`

31. `▶ 19 20 20 21`

32. `▶ 2024-03-29 2024-03-31 2024-01-29`

33. `▶ [ 2, 4, 4, 5 ]`

34. `▶ 02:00 02:30 03:00 03:30 04:00 04:30 6`

35. `▶ 17:00 11:00 | 18:00 11:00`

36. `▶ 2024-07-01 12:00 2024-07-01 12:00 0`

37. `▶ 2024-03-31 13:00 2024-03-31 12:00 -60`

38. `▶ 2024-03-31T03:30:00.000Z 2024-03-31T01:30:00.000Z`

39. `▶ -660 -630 1:45`

40. `▶ true number true`

41. Один з розв'язків:

   ```js
   const daysUntil = (target, now) => dayNum(target) - dayNum(now);
   console.log(daysUntil(new Date(2024, 3, 1, 0, 30), new Date(2024, 2, 30, 23, 0)), daysUntil(new Date(2024, 0, 1), new Date(2024, 0, 1, 23)), daysUntil(new Date(2023, 11, 31), new Date(2024, 0, 1)));
   ```

   Перевірка:

   ```text
   ▶ 2 0 -1
   ```

42. Один з розв'язків:

   ```js
   const addMonthsClamped = (d, n) => {
     const c = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
     c.setDate(Math.min(d.getDate(), new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate()));
     return c;
   };
   console.log([[new Date(2024, 2, 31, 9, 15), 1], [new Date(2024, 7, 31), 6], [new Date(2024, 1, 29), -12]].map(([d, n]) => hm(addMonthsClamped(d, n))));
   ```

   Перевірка:

   ```text
   ▶ [ '2024-04-30 09:15', '2025-02-28 00:00', '2023-02-28 00:00' ]
   ```

43. Один з розв'язків:

   ```js
   const businessDaysBetween = (a, b) => {
     let n = 0;
     for (let d = new Date(a); d < b; d = addDays(d, 1)) if (d.getDay() % 6 !== 0) n++;
     return n;
   };
   console.log(businessDaysBetween(new Date(2024, 4, 1), new Date(2024, 5, 1)), businessDaysBetween(new Date(2024, 5, 3), new Date(2024, 5, 10)));
   ```

   Перевірка:

   ```text
   ▶ 23 5
   ```

44. Один з розв'язків:

   ```js
   const nextWeekday = (d, weekday) => addDays(d, ((weekday - d.getDay() + 6) % 7) + 1);
   const wed = new Date(2024, 4, 15);
   console.log(ymd(nextWeekday(wed, 5)), ymd(nextWeekday(wed, 3)));
   ```

   Перевірка:

   ```text
   ▶ 2024-05-17 2024-05-22
   ```

45. Один з розв'язків:

   ```js
   const localTimeIn = (date, timeZone) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
   const open = new Date("2024-11-04T14:30:00Z");
   console.log(["America/New_York", "Europe/London", "Europe/Kyiv"].map((tz) => localTimeIn(open, tz)));
   ```

   Перевірка:

   ```text
   ▶ [ '09:30', '14:30', '16:30' ]
   ```

46. Один з розв'язків:

   ```js
   const offsetOf = (date, timeZone) => {
     const v = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(date).find((p) => p.type === "timeZoneName").value;
     const m = /GMT([+-])(\d{2}):(\d{2})/.exec(v);
     return m ? (m[1] === "+" ? 1 : -1) * (+m[2] * 60 + +m[3]) : 0;
   };
   for (const tz of ["Europe/Kyiv", "America/New_York", "Australia/Sydney"]) console.log(tz, offsetOf(new Date("2024-01-01T12:00Z"), tz), offsetOf(new Date("2024-07-01T12:00Z"), tz));
   ```

   Перевірка:

   ```text
   ▶ Europe/Kyiv 120 180
   ▶ America/New_York -300 -240
   ▶ Australia/Sydney 660 600
   ```

47. Один з розв'язків:

   ```js
   const reminders = (from, n) => Array.from({ length: n }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 9, 0));
   const r = reminders(new Date(2024, 2, 29), 5);
   console.log(r.map((d) => hm(d)).join(", "));
   console.log(r.slice(1).map((d, i) => (d - r[i]) / 3_600_000));
   ```

   Перевірка:

   ```text
   ▶ 2024-03-29 09:00, 2024-03-30 09:00, 2024-03-31 09:00, 2024-04-01 09:00, 2024-04-02 09:00
   ▶ [ 24, 23, 24, 24 ]
   ```

48. Один з розв'язків:

   ```js
   const formatDuration = (ms) => {
     const s = Math.floor(ms / 1000);
     const d = Math.floor(s / 86400);
     const p = (n) => String(n).padStart(2, "0");
     const hms = `${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
     return d ? `${d}d ${hms}` : hms;
   };
   console.log(formatDuration(93_784_000), formatDuration(3_723_000));
   ```

   Перевірка:

   ```text
   ▶ 1d 02:03:04 01:02:03
   ```

49. День народження — календарна дата, а не момент. Північ UTC у поясах західніше UTC — це ще попередній день, тож `getDate()` покаже не ту дату. Рядок `YYYY-MM-DD` однаковий у будь-якому поясі; `Date` з нього створюють лише локально через компоненти.

50. UTC-момент обчислено за сьогоднішніми правилами поясу. Якщо до зустрічі уряд змінить правила літнього часу, той самий UTC-момент відповідатиме вже не 09:00 за Києвом. Треба зберігати локальний час і назву поясу (`2027-03-10T09:00` + `Europe/Kyiv`) і обчислювати момент ближче до події.
