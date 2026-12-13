# Temporal: сучасний API дат і часу

`Temporal` — новий вбудований API для дат і часу, що виправляє проблеми `Date`: незмінні значення, окремі типи для «моменту», «календарної дати», «часу на годиннику» і «дати в поясі», підтримка всіх часових поясів IANA, арифметика з календарними одиницями і правилами літнього часу, тривалості, наносекундна точність, місяці від 1. Пропозиція дійшла до стадії 3 і поступово вмикається в рушіях: Firefox має її за замовчуванням з версії 139, у Node.js 24 (V8 13.6) вона доступна лише з прапорцем `--harmony-temporal`, і ця рання реалізація подекуди відстає від специфікації; для інших середовищ є поліфіли `@js-temporal/polyfill` і `temporal-polyfill`. Задачі, що в [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md) вимагали десятків рядків, тут розв'язуються одним викликом.

Пов'язані нотатки: [01-date-model-and-creation.md](01-date-model-and-creation.md), [02-parsing-and-formatting.md](02-parsing-and-formatting.md), [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md).

```bash
node --harmony-temporal app.mjs
```

## 1. Типи

| Тип | Що зберігає | Приклад рядка | Аналогія |
|---|---|---|---|
| `Temporal.Instant` | точний момент (нс від епохи), без поясу | `2024-03-15T10:00:00Z` | `Date` |
| `Temporal.ZonedDateTime` | момент + пояс + календар | `2024-03-15T12:00:00+02:00[Europe/Kyiv]` | подія в конкретному місці |
| `Temporal.PlainDateTime` | дата й час на годиннику без поясу | `2024-03-15T12:00:00` | «зустріч о 12:00» без уточнення де |
| `Temporal.PlainDate` | календарна дата | `2024-03-15` | день народження |
| `Temporal.PlainTime` | час доби | `12:00:00` | «будильник о 7:30» |
| `Temporal.PlainYearMonth` | рік і місяць | `2024-03` | «звіт за березень» |
| `Temporal.PlainMonthDay` | місяць і день | `03-15` | щорічне свято |
| `Temporal.Duration` | тривалість у кількох одиницях | `P1Y2M3DT4H5M` | «1 рік 2 місяці 3 дні 4 год 5 хв» |
| `Temporal.Now` | простір імен поточного часу | — | `Date.now()` |

`Plain*` — «прості», без поясу: ними не можна позначити момент, бо невідомо, де. `Instant` — момент без календаря: у нього немає «дня» і «години». `ZonedDateTime` поєднує обидва світи.

```js
const i = Temporal.Instant.from("2024-03-15T10:00:00Z");
const z = Temporal.ZonedDateTime.from("2024-03-15T12:00:00+02:00[Europe/Kyiv]");
const d = Temporal.PlainDate.from("2024-03-15");
const t = Temporal.PlainTime.from("07:30");
const dt = Temporal.PlainDateTime.from("2024-03-15T12:00");
console.log(String(i), String(z), String(d), String(t), String(dt));
console.log(z.year, z.month, z.day, z.hour, z.dayOfWeek, z.offset);
console.log(i.epochMilliseconds, z.epochMilliseconds === i.epochMilliseconds);
```

```text
▶ 2024-03-15T10:00:00Z 2024-03-15T12:00:00+02:00[Europe/Kiev] 2024-03-15 07:30:00 2024-03-15T12:00:00
▶ 2024 3 15 12 5 +02:00
▶ 1710496800000 true
```

Місяці від **1**, день тижня від **1** (понеділок) до **7** (неділя) — як в ISO 8601. Назву поясу повертає властивість `timeZoneId`. Пояс `Europe/Kyiv` у базі ICU цієї версії Node нормалізується до `Europe/Kiev`.

## 2. Незмінність і with

Усі значення незмінні: методи повертають **нові** об'єкти. `with` змінює окремі поля.

```js
const d = Temporal.PlainDate.from("2024-01-31");
const e = d.with({ day: 1 });
const f = d.add({ days: 1 });
console.log(String(d), String(e), String(f));
console.log(String(d.with({ month: 2 })), String(d.with({ month: 2 }, { overflow: "constrain" })));
let r;
try {
  d.with({ month: 2 }, { overflow: "reject" });
} catch (err) {
  r = err.name;
}
console.log(r);
```

```text
▶ 2024-01-31 2024-01-01 2024-02-01
▶ 2024-02-29 2024-02-29
▶ RangeError
```

Опція `overflow`: `"constrain"` (за замовчуванням) обмежує до допустимого значення — 31 лютого стає 29; `"reject"` кидає `RangeError`. Перекочування, як у `Date`, немає.

## 3. Створення і розбір

```js
console.log(String(Temporal.PlainDate.from({ year: 2024, month: 2, day: 30 })));
console.log(String(Temporal.PlainDate.from("2024-03-15T10:00:00Z".slice(0, 10))));
let err = "";
try {
  Temporal.PlainDate.from("15.03.2024");
} catch (e) {
  err = e.name;
}
console.log(err);
console.log(String(Temporal.Instant.fromEpochMilliseconds(0)), String(Temporal.Instant.fromEpochNanoseconds(1n)));
console.log(String(Temporal.ZonedDateTime.from({ timeZone: "Asia/Tokyo", year: 2024, month: 3, day: 15, hour: 9 })));
```

```text
▶ 2024-02-29
▶ 2024-03-15
▶ RangeError
▶ 1970-01-01T00:00:00Z 1970-01-01T00:00:00.000000001Z
▶ 2024-03-15T09:00:00+09:00[Asia/Tokyo]
```

Розбір суворий: приймаються лише рядки ISO 8601 і RFC 9557 (ISO з поясом у квадратних дужках). Ніякого вгадування, як у `new Date(string)`.

## 4. Арифметика

`add` і `subtract` приймають тривалість; календарні одиниці враховують довжину місяців і літній час.

```js
const jan31 = Temporal.PlainDate.from("2024-01-31");
console.log(String(jan31.add({ months: 1 })), String(jan31.add({ months: 2 })), String(jan31.add({ months: 1 }).add({ months: 1 })));
console.log(String(Temporal.PlainDate.from("2024-02-29").add({ years: 1 })), String(Temporal.PlainDate.from("2024-03-31").subtract({ months: 1 })));
const t = Temporal.PlainTime.from("22:30");
console.log(String(t.add({ hours: 3 })), String(t.subtract({ minutes: 45 })));
```

```text
▶ 2024-02-29 2024-03-31 2024-03-29
▶ 2025-02-28 2024-02-29
▶ 01:30:00 21:45:00
```

`PlainTime` «обертається» по колу доби: 22:30 + 3 год = 01:30.

### Літній час у ZonedDateTime

```js
const z = Temporal.ZonedDateTime.from("2024-03-30T12:00[Europe/Kyiv]");
console.log(String(z.add({ days: 1 })), String(z.add({ hours: 24 })));
console.log(z.add({ days: 1 }).since(z).total("hours"), z.hoursInDay, z.add({ days: 1 }).hoursInDay);
const autumn = Temporal.ZonedDateTime.from("2024-10-27T00:00[Europe/Kyiv]");
console.log(autumn.hoursInDay, String(autumn.startOfDay()), String(autumn.add({ days: 1 })));
```

```text
▶ 2024-03-31T12:00:00+03:00[Europe/Kiev] 2024-03-31T13:00:00+03:00[Europe/Kiev]
▶ 23 24 23
▶ 25 2024-10-27T00:00:00+03:00[Europe/Kiev] 2024-10-28T00:00:00+02:00[Europe/Kiev]
```

`days` — календарна одиниця (той самий час на годиннику), `hours` — тривалість. `hoursInDay` показує довжину доби: 23, 24 або 25.

### Неіснуючий і подвійний час

Опція `disambiguation` вирішує, що робити з часом у пропуску або повторі:

| Значення | Пропуск (весна) | Повтор (осінь) |
|---|---|---|
| `"compatible"` (за замовчуванням) | пізніше (як `Date`) | раніше (як `Date`) |
| `"earlier"` | раніше | раніше |
| `"later"` | пізніше | пізніше |
| `"reject"` | `RangeError` | `RangeError` |

```js
const gap = "2024-03-31T03:30[Europe/Kyiv]";
console.log(String(Temporal.ZonedDateTime.from(gap)), String(Temporal.ZonedDateTime.from(gap, { disambiguation: "earlier" })));
const overlap = { timeZone: "Europe/Kyiv", year: 2024, month: 10, day: 27, hour: 3, minute: 30 };
console.log(Temporal.ZonedDateTime.from(overlap).offset, Temporal.ZonedDateTime.from(overlap, { disambiguation: "later" }).offset);
let r;
try {
  Temporal.ZonedDateTime.from(gap, { disambiguation: "reject" });
} catch (e) {
  r = e.name;
}
console.log(r);
```

```text
▶ 2024-03-31T04:30:00+03:00[Europe/Kiev] 2024-03-31T02:30:00+02:00[Europe/Kiev]
▶ +03:00 +02:00
▶ RangeError
```

## 5. Різниця: until і since

`a.until(b)` і `b.since(a)` повертають `Duration`. Опція `largestUnit` задає найбільшу одиницю, `smallestUnit` і `roundingMode` — округлення.

```js
const a = Temporal.PlainDate.from("2024-01-31");
const b = Temporal.PlainDate.from("2024-03-15");
console.log(String(a.until(b)), String(a.until(b, { largestUnit: "months" })), String(a.until(b, { largestUnit: "weeks" })));
const birth = Temporal.PlainDate.from("2000-06-15");
const today = Temporal.PlainDate.from("2024-06-14");
console.log(birth.until(today, { largestUnit: "years" }).years, String(birth.until(today, { largestUnit: "years" })));
const t1 = Temporal.Instant.from("2024-01-01T00:00:00Z");
const t2 = Temporal.Instant.from("2024-01-02T01:30:45Z");
console.log(String(t1.until(t2)), String(t1.until(t2, { largestUnit: "hours" })), String(t1.until(t2, { smallestUnit: "hours", roundingMode: "halfExpand" })));
console.log(String(t1.toZonedDateTimeISO("UTC").until(t2.toZonedDateTimeISO("UTC"), { largestUnit: "days" })));
```

```text
▶ P44D P1M15D P6W2D
▶ 23 P23Y11M30D
▶ PT91845S PT25H30M45S PT26H
▶ P1DT1H30M45S
```

Для `Instant` найбільша одиниця за замовчуванням — секунди, а дні, місяці й роки заборонені: без поясу невідомо, скільки годин у дні. Щоб отримати дні, переводять обидва моменти в `ZonedDateTime`. Для `PlainDate` найбільша одиниця за замовчуванням — дні.

## 6. Duration

```js
const d = Temporal.Duration.from({ hours: 1, minutes: 90 });
console.log(String(d), d.total("minutes"), String(d.round({ largestUnit: "hours" })));
console.log(String(Temporal.Duration.from("PT36H").round({ largestUnit: "days" })));
const month = Temporal.Duration.from({ months: 1 });
console.log(month.total({ unit: "days", relativeTo: Temporal.PlainDate.from("2024-02-01") }), month.total({ unit: "days", relativeTo: Temporal.PlainDate.from("2024-03-01") }));
console.log(String(d.negated()), d.sign, String(d.abs()), Temporal.Duration.compare({ hours: 2 }, { minutes: 119 }));
```

```text
▶ PT1H90M 150 PT2H30M
▶ P1DT12H
▶ 29 31
▶ -PT1H90M 1 PT1H90M 1
```

Місяці й роки мають різну довжину, тому їх не можна перевести в дні без опорної дати: `relativeTo`. `duration.toLocaleString(locale, options)` форматує тривалість через `Intl.DurationFormat`.

## 7. Порівняння і сортування

`equals` порівнює значення, статичний `compare(a, b)` повертає −1, 0 або 1 і підходить як компаратор:

```js
const dates = ["2024-05-01", "2023-12-31", "2024-01-15"].map((s) => Temporal.PlainDate.from(s));
console.log(dates.sort(Temporal.PlainDate.compare).map(String));
const x = Temporal.PlainDate.from("2024-01-01");
console.log(x.equals(Temporal.PlainDate.from("2024-01-01")), x === Temporal.PlainDate.from("2024-01-01"));
let r;
try {
  r = x < Temporal.PlainDate.from("2024-02-01");
} catch (e) {
  r = e.name;
}
console.log(r);
```

```text
▶ [ '2023-12-31', '2024-01-15', '2024-05-01' ]
▶ true false
▶ TypeError
```

Оператори `<` і `>` для Temporal **кидають** `TypeError`: `valueOf` навмисно заборонено, щоб не порівнювати рядки випадково.

## 8. Перетворення між типами

```js
const z = Temporal.ZonedDateTime.from("2024-07-01T09:00[America/New_York]");
console.log(String(z.toInstant()), String(z.toPlainDate()), String(z.toPlainTime()), String(z.toPlainDateTime()));
console.log(String(z.withTimeZone("Asia/Tokyo")), String(z.withTimeZone("Europe/Kyiv").toPlainTime()));
const meeting = Temporal.PlainDate.from("2025-03-10").toZonedDateTime({ timeZone: "Europe/Kyiv", plainTime: "09:00" });
console.log(String(meeting), String(meeting.toInstant()));
const inst = Temporal.Instant.from("2024-01-01T00:00:00Z");
console.log(String(inst.toZonedDateTimeISO("Pacific/Kiritimati")), String(inst.toZonedDateTimeISO("Pacific/Pago_Pago")));
```

```text
▶ 2024-07-01T13:00:00Z 2024-07-01 09:00:00 2024-07-01T09:00:00
▶ 2024-07-01T22:00:00+09:00[Asia/Tokyo] 16:00:00
▶ 2025-03-10T09:00:00+02:00[Europe/Kiev] 2025-03-10T07:00:00Z
▶ 2024-01-01T14:00:00+14:00[Pacific/Kiritimati] 2023-12-31T13:00:00-11:00[Pacific/Pago_Pago]
```

### Зв'язок з Date

```js
const date = new Date(Date.UTC(2024, 0, 1, 12));
const instant = date.toTemporalInstant();
console.log(String(instant), String(instant.toZonedDateTimeISO("UTC").toPlainDate()));
const back = new Date(Temporal.Instant.from("2024-06-01T00:00:00Z").epochMilliseconds);
console.log(back.toISOString());
```

```text
▶ 2024-01-01T12:00:00Z 2024-01-01
▶ 2024-06-01T00:00:00.000Z
```

`Date.prototype.toTemporalInstant()` — міст у Temporal; назад — через `epochMilliseconds`.

## 9. Поточний час

```js
console.log(Temporal.Now.instant() instanceof Temporal.Instant, Temporal.Now.plainDateISO("UTC") instanceof Temporal.PlainDate);
console.log(Temporal.Now.zonedDateTimeISO("Asia/Tokyo").offset, Temporal.Now.plainDateTimeISO("UTC") instanceof Temporal.PlainDateTime);
```

```text
▶ true true
▶ +09:00 true
```

`Temporal.Now.plainDateISO(tz)` — «сьогодні» в потрібному поясі без ручних обчислень; `Temporal.Now.timeZoneId()` — пояс системи.

## 10. Округлення і межі періодів

```js
const z = Temporal.ZonedDateTime.from("2024-05-15T14:37:52.123[Europe/Kyiv]");
console.log(String(z.round("minute")), String(z.round({ smallestUnit: "hour", roundingMode: "floor" })), String(z.startOfDay()));
const d = Temporal.PlainDate.from("2024-05-15");
console.log(String(d.subtract({ days: d.dayOfWeek - 1 })), String(d.with({ day: d.daysInMonth })), d.weekOfYear, d.dayOfYear, d.inLeapYear);
console.log(Temporal.PlainDate.from("2024-12-30").weekOfYear, Temporal.PlainYearMonth.from("2024-02").daysInMonth);
```

```text
▶ 2024-05-15T14:38:00+03:00[Europe/Kiev] 2024-05-15T14:00:00+03:00[Europe/Kiev] 2024-05-15T00:00:00+03:00[Europe/Kiev]
▶ 2024-05-13 2024-05-31 20 136 true
▶ 1 29
```

`weekOfYear` — номер тижня ISO: 30 грудня 2024 належить тижню 1 наступного року. Рік, до якого належить тиждень, специфікація повертає у властивості `yearOfWeek`.

```js
Temporal.PlainDate.from("2024-12-30").yearOfWeek;
```

## 11. Форматування

`toString` дає ISO/RFC 9557 з налаштуваннями точності й частин; для людей — `toLocaleString(locale, options)` з тими самими опціями, що в `Intl.DateTimeFormat`, а `Intl.DateTimeFormat.prototype.format` приймає об'єкти Temporal напряму.

```js
const z = Temporal.ZonedDateTime.from("2024-03-15T12:05[Europe/Kyiv]");
console.log(z.toString(), "|", z.toString({ timeZoneName: "never", offset: "never" }), "|", z.toString({ smallestUnit: "minute" }));
console.log(new Intl.DateTimeFormat("uk-UA", { dateStyle: "full", timeStyle: "short", timeZone: "Europe/Kyiv" }).format(z.epochMilliseconds));
console.log(Temporal.PlainDate.from("2024-03-15").toLocaleString("en-US", { month: "long", day: "numeric" }));
```

```text
▶ 2024-03-15T12:05:00+02:00[Europe/Kiev] | 2024-03-15T12:05:00 | 2024-03-15T12:05+02:00[Europe/Kiev]
▶ пʼятниця, 15 березня 2024 р. о 12:05
▶ March 15, 2024
```

```js
z.toLocaleString("uk-UA", { dateStyle: "full", timeStyle: "short" });
new Intl.DateTimeFormat("uk-UA", { dateStyle: "long" }).format(Temporal.PlainDate.from("2024-03-15"));
```

`PlainDate.toLocaleString` не залежить від поясу — немає ризику «зсунутої» дати.

## 12. Date і Temporal

| Задача | `Date` | Temporal |
|---|---|---|
| календарна дата | рядок або північ, ризик зсуву | `PlainDate` |
| додати місяць | ручне обмеження дня | `add({ months: 1 })` |
| дні між датами | UTC-північ і ділення | `until(…, { largestUnit: "days" })` |
| час в іншому поясі | лише показ через `Intl` | `withTimeZone(tz)` з усіма полями |
| «09:00 у Нью-Йорку» → момент | ітерації зі зсувом | `ZonedDateTime.from({ … timeZone })` |
| літній час | неявні правила | `disambiguation`, `hoursInDay` |
| незмінність | ні | так |
| точність | мс | нс |
| розбір | вгадування рушія | лише ISO / RFC 9557 |

## Кілька способів зрозуміти

- **Типи — відповіді на питання «що саме я зберігаю?»** Момент — `Instant`. День у календарі — `PlainDate`. Подія в місті — `ZonedDateTime`. Кожен тип забороняє безглузді операції: у `PlainDate` немає годин, в `Instant` немає місяців.
- **Карта і територія.** `Instant` — точка на осі часу. `Plain*` — напис на годиннику чи в календарі. `ZonedDateTime` — правила, що пов'язують напис і точку для конкретного місця.
- **Незмінні цеглини.** Кожна операція дає нове значення; передати дату у функцію безпечно, як передати число.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `PlainDateTime` для моменту події | `ZonedDateTime` або `Instant` |
| `Instant` для дня народження | `PlainDate` |
| Місяці з 0, як у `Date` | у Temporal місяці від 1 |
| `a < b` для Temporal | `Temporal.PlainDate.compare(a, b) < 0` |
| `a === b` | `a.equals(b)` |
| `Duration.total("days")` для місяців | потрібен `relativeTo` |
| Очікувати перекочування 31 лютого | `overflow: "constrain"` обмежує, `"reject"` кидає |
| `add({ hours: 24 })` як «завтра» | `add({ days: 1 })` у `ZonedDateTime` |
| Розбирати довільні рядки через `from` | лише ISO/RFC 9557; інше — вручну |

## Шпаргалка

```js
Temporal.Now.instant(); Temporal.Now.plainDateISO("Europe/Kyiv");
Temporal.PlainDate.from("2024-03-15").add({ months: 1 });
Temporal.ZonedDateTime.from("2024-03-15T09:00[Europe/Kyiv]").withTimeZone("Asia/Tokyo");
a.until(b, { largestUnit: "years" }); a.since(b);
Temporal.Duration.from("PT90M").round({ largestUnit: "hours" });
Temporal.PlainDate.compare(a, b); a.equals(b);
z.hoursInDay; z.startOfDay(); z.round("minute");
date.toTemporalInstant(); new Date(instant.epochMilliseconds);
z.toLocaleString("uk-UA", { dateStyle: "long" });
```

## Задачі для закріплення

У задачах функція `s(v)` — це `String(v)`, а `err(f)` повертає результат `f()` рядком або назву винятку.

### Рівень 1. Основи

**1.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-03-15");
console.log(d.year, d.month, d.day, d.dayOfWeek);
```

**2.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-03-15");
const e = d.add({ days: 20 });
console.log(s(d), s(e));
```

**3.** Що виведе код?

```js
console.log(s(Temporal.PlainDate.from("2024-01-31").add({ months: 1 })), s(Temporal.PlainDate.from("2023-01-31").add({ months: 1 })));
```

**4.** Що виведе код?

```js
console.log(s(Temporal.PlainTime.from("23:15").add({ minutes: 50 })), s(Temporal.PlainTime.from("00:10").subtract({ minutes: 20 })));
```

**5.** Що виведе код?

```js
const a = Temporal.PlainDate.from("2024-01-01");
const b = Temporal.PlainDate.from("2024-12-31");
console.log(a.until(b).days, s(a.until(b, { largestUnit: "months" })));
```

**6.** Що виведе код?

```js
console.log(s(Temporal.Duration.from({ minutes: 150 }).round({ largestUnit: "hours" })), Temporal.Duration.from("PT2H30M").total("minutes"));
```

**7.** Що виведе код?

```js
const z = Temporal.ZonedDateTime.from("2024-06-10T13:00[UTC]");
console.log(s(z.withTimeZone("Asia/Tokyo").toPlainTime()), s(z.withTimeZone("America/New_York").toPlainDateTime()));
```

**8.** Що виведе код?

```js
console.log(s(Temporal.Instant.fromEpochMilliseconds(1_700_000_000_000)), Temporal.Instant.from("1970-01-01T00:00:01Z").epochMilliseconds);
```

**9.** Що виведе код?

```js
const list = ["2024-03-01", "2024-01-15", "2024-02-10"].map((x) => Temporal.PlainDate.from(x));
console.log(list.sort(Temporal.PlainDate.compare).map(s));
```

**10.** Що виведе код?

```js
const a = Temporal.PlainDate.from("2024-05-01");
console.log(a.equals(Temporal.PlainDate.from("2024-05-01")), a === Temporal.PlainDate.from("2024-05-01"), Temporal.PlainDate.compare(a, Temporal.PlainDate.from("2024-04-30")));
```

**11.** Що виведе код?

```js
console.log(err(() => Temporal.PlainDate.from("2024/03/15")), err(() => Temporal.PlainDate.from("2024-03-15")));
```

**12.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-03-15");
console.log(s(d.with({ year: 2025 })), s(d.with({ day: 31 })), s(d.with({ month: 4, day: 31 })));
```

**13.** Що виведе код?

```js
console.log(Temporal.PlainYearMonth.from("2023-02").daysInMonth, Temporal.PlainYearMonth.from("2024-02").daysInMonth, Temporal.PlainDate.from("2024-07-01").daysInYear);
```

### Рівень 2. Деталі й поведінка

**14.** Що виведе код?

```js
console.log(err(() => Temporal.PlainDate.from({ year: 2023, month: 2, day: 29 })), err(() => Temporal.PlainDate.from({ year: 2023, month: 2, day: 29 }, { overflow: "reject" })));
```

**15.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-01-31");
console.log(s(d.add({ months: 1 }).add({ months: 1 })), s(d.add({ months: 2 })), err(() => d.add({ months: 1 }, { overflow: "reject" })));
```

**16.** Що виведе код?

```js
const z = Temporal.ZonedDateTime.from("2024-03-30T10:00[Europe/Kyiv]");
console.log(s(z.add({ days: 1 }).toPlainTime()), s(z.add({ hours: 24 }).toPlainTime()));
```

**17.** Що виведе код?

```js
const days = ["2024-03-30", "2024-03-31", "2024-10-27", "2024-10-28"].map((d) => Temporal.ZonedDateTime.from(`${d}T12:00[Europe/Kyiv]`).hoursInDay);
console.log(days);
```

**18.** Що виведе код?

```js
const g = { timeZone: "Europe/Kyiv", year: 2024, month: 3, day: 31, hour: 3, minute: 15 };
console.log(s(Temporal.ZonedDateTime.from(g).toPlainTime()), s(Temporal.ZonedDateTime.from(g, { disambiguation: "earlier" }).toPlainTime()), err(() => Temporal.ZonedDateTime.from(g, { disambiguation: "reject" })));
```

**19.** Що виведе код?

```js
const o = { timeZone: "Europe/Kyiv", year: 2024, month: 10, day: 27, hour: 3, minute: 15 };
const e = Temporal.ZonedDateTime.from(o, { disambiguation: "earlier" });
const l = Temporal.ZonedDateTime.from(o, { disambiguation: "later" });
console.log(e.offset, l.offset, l.since(e).total("minutes"));
```

**20.** Що виведе код?

```js
const t1 = Temporal.Instant.from("2024-01-01T00:00:00Z");
const t2 = Temporal.Instant.from("2024-01-03T06:00:00Z");
console.log(s(t1.until(t2)), s(t1.until(t2, { largestUnit: "hours" })), err(() => t1.until(t2, { largestUnit: "days" })));
```

**21.** Що виведе код?

```js
const m = Temporal.Duration.from({ months: 1 });
console.log(err(() => m.total("days")), m.total({ unit: "days", relativeTo: Temporal.PlainDate.from("2024-02-10") }), m.total({ unit: "days", relativeTo: Temporal.PlainDate.from("2023-02-10") }));
```

**22.** Що виведе код?

```js
const birth = Temporal.PlainDate.from("1990-08-20");
const on = Temporal.PlainDate.from("2024-08-19");
const age = birth.until(on, { largestUnit: "years" });
console.log(age.years, age.months, age.days);
```

**23.** Що виведе код?

```js
console.log(err(() => Temporal.PlainDate.from("2024-01-01") < Temporal.PlainDate.from("2024-02-01")));
```

**24.** Що виведе код?

```js
const d = Temporal.Duration.from({ hours: -2, minutes: -30 });
console.log(s(d), d.sign, s(d.abs()), s(d.negated()), err(() => Temporal.Duration.from({ hours: 1, minutes: -1 })));
```

**25.** Що виведе код?

```js
const z = Temporal.ZonedDateTime.from("2024-05-15T14:37:52[Europe/Kyiv]");
console.log(s(z.round("hour").toPlainTime()), s(z.round({ smallestUnit: "hour", roundingMode: "floor" }).toPlainTime()), s(z.round({ smallestUnit: "minute", roundingIncrement: 15 }).toPlainTime()));
```

**26.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-05-15");
console.log(s(d.subtract({ days: d.dayOfWeek - 1 })), s(d.with({ day: 1 })), s(d.with({ day: d.daysInMonth })));
```

**27.** Що виведе код?

```js
const t = Temporal.PlainTime.from("09:45");
console.log(Temporal.PlainTime.compare(t, Temporal.PlainTime.from("10:00")), s(t.until(Temporal.PlainTime.from("17:30"))), s(t.round({ smallestUnit: "hour" })));
```

**28.** Що виведе код?

```js
const z = Temporal.ZonedDateTime.from("2024-12-31T23:30[Europe/Kyiv]");
console.log(s(z.add({ hours: 1 }).toPlainDate()), z.withTimeZone("UTC").year, z.withTimeZone("America/New_York").hour);
```

**29.** Що виведе код?

```js
const d = Temporal.Duration.from("P1DT12H");
console.log(d.days, d.hours, d.total("hours"), s(Temporal.Duration.from({ seconds: 3725 }).round({ largestUnit: "hours" })));
```

### Рівень 3. Нюанси та пастки

**30.** Що виведе код?

```js
const date = new Date(Date.UTC(2024, 5, 1, 21, 30));
const z = date.toTemporalInstant().toZonedDateTimeISO("Europe/Kyiv");
console.log(s(z.toPlainDate()), date.getUTCDate());
```

**31.** Що виведе код?

```js
const i = Temporal.Instant.fromEpochNanoseconds(1_700_000_000_123_456_789n);
console.log(s(i), i.epochMilliseconds, new Date(i.epochMilliseconds).toISOString());
```

**32.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-12-30");
console.log(d.weekOfYear, Temporal.PlainDate.from("2021-01-03").weekOfYear, Temporal.PlainDate.from("2024-06-15").weekOfYear, d.dayOfYear);
```

**33.** Що виведе код?

```js
const md = Temporal.PlainMonthDay.from("02-29");
console.log(s(md.toPlainDate({ year: 2024 })), Temporal.PlainMonthDay.from("12-25").toPlainDate({ year: 2024 }).dayOfWeek);
```

**34.** Що виведе код?

```js
const a = Temporal.PlainDateTime.from("2024-03-31T02:00");
const b = Temporal.PlainDateTime.from("2024-03-31T05:00");
const za = a.toZonedDateTime("Europe/Kyiv");
const zb = b.toZonedDateTime("Europe/Kyiv");
console.log(a.until(b).total("hours"), za.until(zb).total("hours"));
```

**35.** Що виведе код?

```js
const x = Temporal.ZonedDateTime.from("2024-01-01T00:00[UTC]");
const y = x.withTimeZone("Asia/Tokyo");
console.log(x.equals(y), Temporal.ZonedDateTime.compare(x, y), Temporal.Instant.compare(x.toInstant(), y.toInstant()));
```

**36.** Що виведе код?

```js
const d = Temporal.Duration.from({ days: 1 });
const z = Temporal.ZonedDateTime.from("2024-10-26T12:00[Europe/Kyiv]");
console.log(d.total({ unit: "hours", relativeTo: z }), d.total({ unit: "hours", relativeTo: Temporal.PlainDate.from("2024-10-26") }));
```

**37.** Що виведе код?

```js
console.log(err(() => Temporal.PlainTime.from("24:00")), err(() => Temporal.PlainTime.from("23:59:60")), err(() => Temporal.PlainDate.from("+010000-01-01")));
```

**38.** Що виведе код?

```js
const d = Temporal.PlainDate.from("2024-03-15");
console.log(typeof d, Object.isFrozen(d), err(() => { d.day = 1; return d.day; }));
```

**39.** Що виведе код?

```js
const z = Temporal.ZonedDateTime.from("2024-03-15T12:05:30.5[Europe/Kyiv]");
console.log(z.toString({ smallestUnit: "minute", timeZoneName: "never" }), z.toString({ fractionalSecondDigits: 3, offset: "never" }));
```

**40.** Що виведе код?

```js
const start = Temporal.PlainDate.from("2024-01-31");
console.log(Array.from({ length: 4 }, (_, i) => s(start.add({ months: i }))));
```

### Рівень 4. Практика

**41.** Напишіть `daysUntilBirthday(birth, today)` — скільки днів до найближчого дня народження (0, якщо сьогодні), для 29 лютого в невисокосний рік — 28 лютого. Перевірте для `2000-06-15` і сьогодні `2024-06-10`, `2024-06-15`, `2024-06-16`, а також `2004-02-29` і `2025-02-20`.

**42.** Напишіть `meetingTimes(plainDateTime, fromTz, toTzs)` — для зустрічі на годиннику `fromTz` повернути час `HH:MM` у кожному з поясів. Перевірте для `2024-11-04T09:00` у Нью-Йорку і поясів Лондона, Києва, Токіо.

**43.** Напишіть генератор щомісячних платежів 31-го числа на 4 місяці від `2024-01-31`, де кожна дата обчислюється від початкової (а не від попередньої), і порівняйте з послідовним додаванням.

**44.** Напишіть `formatAge(birth, on)` у вигляді `N р. M міс.`. Виведіть для `2022-11-30` на `2024-03-15`.

**45.** Напишіть `workingHoursLeft(nowIso, tz)` — скільки хвилин лишилося до 18:00 того самого дня в поясі `tz` (0, якщо вже пізніше). Перевірте для `2024-05-15T12:20:00Z` у Києві та Нью-Йорку.

**46.** Що виведе код?

```js
const ym = Temporal.PlainYearMonth.from("2024-11");
const months = Array.from({ length: 4 }, (_, i) => ym.add({ months: i }));
console.log(months.map((m) => `${s(m)}:${m.daysInMonth}`));
```

**47.** Що виведе код?

```js
const total = ["PT1H20M", "PT45M", "PT2H5M"].map((x) => Temporal.Duration.from(x)).reduce((a, b) => a.add(b));
console.log(s(total), s(total.round({ largestUnit: "hours" })), total.total("hours"));
```

**48.** Напишіть `toDate(plainDate)` і `fromDate(date, tz)` — перетворення між `PlainDate` і `Date` (опівночі в поясі `tz`) і перевірте зворотність для `2024-03-31` у `Europe/Kyiv`.

**49.** Чим відрізняються `PlainDateTime` і `ZonedDateTime` і чому для зустрічі в календарі потрібен другий?

**50.** Чому `Temporal.Duration.from({ months: 1 }).total("days")` кидає виняток, а з `relativeTo` — ні?

### Відповіді

1. `▶ 2024 3 15 5`

2. `▶ 2024-03-15 2024-04-04`

3. `▶ 2024-02-29 2023-02-28`

4. `▶ 00:05:00 23:50:00`

5. `▶ 365 P11M30D`

6. `▶ PT2H30M 150`

7. `▶ 22:00:00 2024-06-10T09:00:00`

8. `▶ 2023-11-14T22:13:20Z 1000`

9. `▶ [ '2024-01-15', '2024-02-10', '2024-03-01' ]`

10. `▶ true false 1`

11. `▶ RangeError 2024-03-15`

12. `▶ 2025-03-15 2024-03-31 2024-04-30`

13. `▶ 28 29 366`

14. `▶ 2023-02-28 RangeError`

15. `▶ 2024-03-29 2024-03-31 RangeError`

16. `▶ 10:00:00 11:00:00`

17. `▶ [ 24, 23, 25, 24 ]`

18. `▶ 04:15:00 02:15:00 RangeError`

19. `▶ +03:00 +02:00 60`

20. `▶ PT194400S PT54H RangeError`

21. `▶ RangeError 29 28`

22. `▶ 33 11 30`

23. `▶ TypeError`

24. `▶ -PT2H30M -1 PT2H30M PT2H30M RangeError`

25. `▶ 15:00:00 14:00:00 14:45:00`

26. `▶ 2024-05-13 2024-05-01 2024-05-31`

27. `▶ -1 PT7H45M 10:00:00`

28. `▶ 2025-01-01 2024 16`

29. `▶ 1 12 36 PT1H2M5S`

30. `▶ 2024-06-02 1`

31. `▶ 2023-11-14T22:13:20.123456789Z 1700000000123 2023-11-14T22:13:20.123Z`

32. `▶ 1 53 24 365`

33. `▶ 2024-02-29 3`

34. `▶ 3 2`

35. `▶ false 0 0`

36. `▶ 25 24`

37. `▶ RangeError 23:59:59 +010000-01-01`

38. `▶ object false TypeError`

39. `▶ 2024-03-15T12:05+02:00 2024-03-15T12:05:30.500[Europe/Kiev]`

40. `▶ [ '2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30' ]`

41. Один з розв'язків:

   ```js
   const daysUntilBirthday = (birth, today) => {
     let next = birth.with({ year: today.year });
     if (Temporal.PlainDate.compare(next, today) < 0) next = birth.with({ year: today.year + 1 });
     return today.until(next).days;
   };
   const b = Temporal.PlainDate.from("2000-06-15");
   console.log(["2024-06-10", "2024-06-15", "2024-06-16"].map((t) => daysUntilBirthday(b, Temporal.PlainDate.from(t))), daysUntilBirthday(Temporal.PlainDate.from("2004-02-29"), Temporal.PlainDate.from("2025-02-20")));
   ```

   Перевірка:

   ```text
   ▶ [ 5, 0, 364 ] 8
   ```

42. Один з розв'язків:

   ```js
   const meetingTimes = (pdt, fromTz, toTzs) => {
     const z = Temporal.PlainDateTime.from(pdt).toZonedDateTime(fromTz);
     return toTzs.map((tz) => `${tz}: ${z.withTimeZone(tz).toPlainTime().toString({ smallestUnit: "minute" })}`);
   };
   console.log(meetingTimes("2024-11-04T09:00", "America/New_York", ["Europe/London", "Europe/Kyiv", "Asia/Tokyo"]));
   ```

   Перевірка:

   ```text
   ▶ [ 'Europe/London: 14:00', 'Europe/Kyiv: 16:00', 'Asia/Tokyo: 23:00' ]
   ```

43. Один з розв'язків:

   ```js
   const start = Temporal.PlainDate.from("2024-01-31");
   const fromStart = Array.from({ length: 4 }, (_, i) => s(start.add({ months: i })));
   const chained = [start];
   for (let i = 1; i < 4; i++) chained.push(chained[i - 1].add({ months: 1 }));
   console.log(fromStart, chained.map(s));
   ```

   Перевірка:

   ```text
   ▶ [ '2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30' ] [ '2024-01-31', '2024-02-29', '2024-03-29', '2024-04-29' ]
   ```

44. Один з розв'язків:

   ```js
   const formatAge = (birth, on) => {
     const d = Temporal.PlainDate.from(birth).until(Temporal.PlainDate.from(on), { largestUnit: "years" });
     return `${d.years} р. ${d.months} міс.`;
   };
   console.log(formatAge("2022-11-30", "2024-03-15"));
   ```

   Перевірка:

   ```text
   ▶ 1 р. 3 міс.
   ```

45. Один з розв'язків:

   ```js
   const workingHoursLeft = (nowIso, tz) => {
     const now = Temporal.Instant.from(nowIso).toZonedDateTimeISO(tz);
     const end = now.with({ hour: 18, minute: 0, second: 0, millisecond: 0, microsecond: 0, nanosecond: 0 });
     return Math.max(0, now.until(end).total("minutes"));
   };
   console.log(workingHoursLeft("2024-05-15T12:20:00Z", "Europe/Kyiv"), workingHoursLeft("2024-05-15T12:20:00Z", "America/New_York"));
   ```

   Перевірка:

   ```text
   ▶ 160 580
   ```

46. `▶ [ '2024-11:30', '2024-12:31', '2025-01:31', '2025-02:28' ]`

47. `▶ PT4H10M PT4H10M 4.166666666666667`

48. Один з розв'язків:

   ```js
   const toDate = (pd, tz) => new Date(pd.toZonedDateTime({ timeZone: tz }).epochMilliseconds);
   const fromDate = (date, tz) => date.toTemporalInstant().toZonedDateTimeISO(tz).toPlainDate();
   const pd = Temporal.PlainDate.from("2024-03-31");
   const d = toDate(pd, "Europe/Kyiv");
   console.log(d.toISOString(), s(fromDate(d, "Europe/Kyiv")), fromDate(d, "Europe/Kyiv").equals(pd));
   ```

   Перевірка:

   ```text
   ▶ 2024-03-30T22:00:00.000Z 2024-03-31 true
   ```

49. `PlainDateTime` — лише показ годинника без поясу: невідомо, якому моменту він відповідає. `ZonedDateTime` містить пояс, тож задає точний момент і правила літнього часу; з нього можна отримати час у будь-якому іншому поясі й коректно додавати дні.

50. Місяць має 28–31 день, тож без опорної дати перетворити його на дні неможливо. `relativeTo` задає, від якої дати рахувати, і тоді довжина відома: від 2024-02-10 — 29 днів, від 2023-02-10 — 28.
