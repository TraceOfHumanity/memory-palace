# Date: парсинг і форматування

Дата живе в програмі як число, а між програмами і людьми — як **рядок**. На вході рядок треба розібрати (parse), на виході — побудувати (format). Обидва напрямки повні пасток: `new Date("2024-03-15")` і `new Date("2024-03-15T00:00")` — різні моменти, нестандартні формати в різних рушіях розбираються по-різному, а `toString` залежить від поясу і мови системи. Ця нотатка дає правила: який формат стандартний і як його розбирають, як валідувати введення, які методи форматування є в `Date`, як користуватися `Intl.DateTimeFormat`, `Intl.RelativeTimeFormat` і `Intl.DurationFormat`, і як серіалізувати дати в JSON. Модель `Date` — у [01-date-model-and-creation.md](01-date-model-and-creation.md).

Пов'язані нотатки: [Intl](../intl.md), [JSON](../json.md), [01-date-model-and-creation.md](01-date-model-and-creation.md), [03-arithmetic-time-zones-and-dst.md](03-arithmetic-time-zones-and-dst.md), [04-temporal.md](04-temporal.md), [05-javascript-api.md](../../../regex/05-javascript-api.md).

```js
process.env.TZ = "Europe/Kyiv";
```

## 1. Стандартний формат: ISO 8601 у версії ECMAScript

Специфікація гарантує розбір лише одного формату — спрощеного ISO 8601:

```text
YYYY-MM-DDTHH:mm:ss.sssZ
```

| Частина | Значення |
|---|---|
| `YYYY` | рік, 4 цифри; або `+YYYYYY` / `-YYYYYY` для розширених років |
| `MM`, `DD` | місяць 01–12, день 01–31 |
| `T` | роздільник дати і часу |
| `HH:mm`, `:ss`, `.sss` | час; секунди й мілісекунди необов'язкові |
| `Z` або `±HH:mm` | UTC або зсув від UTC |

Можна скорочувати: `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`.

### Головне правило про пояси

| Рядок | Як розуміється |
|---|---|
| лише дата: `"2024-03-15"` | **UTC**, північ |
| дата й час без зсуву: `"2024-03-15T00:00"` | **локальний** час |
| із `Z` або зсувом | точно вказаний момент |

```js
const dateOnly = new Date("2024-03-15");
const dateTime = new Date("2024-03-15T00:00");
const withZ = new Date("2024-03-15T00:00Z");
const withOffset = new Date("2024-03-15T00:00+05:30");
console.log(dateOnly.toISOString(), dateTime.toISOString());
console.log(withZ.toISOString(), withOffset.toISOString());
console.log(dateOnly.getDate(), dateTime.getDate());
```

```text
▶ 2024-03-15T00:00:00.000Z 2024-03-14T22:00:00.000Z
▶ 2024-03-15T00:00:00.000Z 2024-03-14T18:30:00.000Z
▶ 15 15
```

Ця асиметрія — історична помилка, закріплена для сумісності. Наслідок: у поясах **західніше** UTC (Америка) `new Date("2024-03-15").getDate()` повертає **14** — північ UTC там ще попередній вечір. У Києві обидва варіанти дають 15, але різні моменти.

```js
process.env.TZ = "America/New_York";
console.log(new Date("2024-03-15").getDate(), new Date("2024-03-15").toString().slice(0, 24));
process.env.TZ = "Europe/Kyiv";
console.log(new Date("2024-03-15").getDate());
```

```text
▶ 14 Thu Mar 14 2024 20:00:00
▶ 15
```

**Рядок «лише дата» з поля `<input type="date">`** найкраще розбирати вручну в локальний час: `new Date(y, m - 1, d)`.

## 2. Date.parse і нестандартні рядки

`Date.parse(s)` повертає мілісекунди або `NaN`; `new Date(s)` робить те саме і загортає результат. Для рядків поза ISO-форматом поведінку визначає рушій: V8, SpiderMonkey і JavaScriptCore розходяться.

```js
const tries = ["2024-03-15", "2024/03/15", "03/15/2024", "15/03/2024", "March 15, 2024", "15 March 2024 10:00 GMT+0200", "2024-3-5", "2024-03-15 10:00", "Fri, 15 Mar 2024 10:00:00 GMT"];
for (const s of tries) {
  const ms = Date.parse(s);
  console.log(s.padEnd(30), Number.isNaN(ms) ? "NaN" : new Date(ms).toISOString());
}
```

```text
▶ 2024-03-15                     2024-03-15T00:00:00.000Z
▶ 2024/03/15                     2024-03-14T22:00:00.000Z
▶ 03/15/2024                     2024-03-14T22:00:00.000Z
▶ 15/03/2024                     NaN
▶ March 15, 2024                 2024-03-14T22:00:00.000Z
▶ 15 March 2024 10:00 GMT+0200   2024-03-15T08:00:00.000Z
▶ 2024-3-5                       2024-03-04T22:00:00.000Z
▶ 2024-03-15 10:00               2024-03-15T08:00:00.000Z
▶ Fri, 15 Mar 2024 10:00:00 GMT  2024-03-15T10:00:00.000Z
```

V8 намагається вгадати: `"03/15/2024"` читає як американський формат місяць/день, а `"15/03/2024"` не розуміє. Пробіл замість `T` розбирається в V8, але не гарантований. **Правило:** в коді — лише ISO; формати від людей — розбирати власним кодом.

### Що вважається недійсним

```js
const show = (s) => console.log(JSON.stringify(s), new Date(s).getTime());
show("2024-13-01");
show("2024-02-30");
show("2024-02-31T10:00");
show("2024-00-10");
show("2024-01-01T24:00");
show("2024-01-01T25:00");
show("");
```

```text
▶ "2024-13-01" NaN
▶ "2024-02-30" 1709251200000
▶ "2024-02-31T10:00" 1709366400000
▶ "2024-00-10" NaN
▶ "2024-01-01T24:00" 1704146400000
▶ "2024-01-01T25:00" NaN
▶ "" NaN
```

V8 відкидає місяць 13 і 00, але приймає «30 лютого» з ISO-рядка, перекочуючи на 1 березня, — інші рушії повертають `Invalid Date`. Тож перевіряти введення треба самостійно.

## 3. Надійний розбір і валідація

Схема: регулярний вираз → числа → `Date` з компонентів → **зворотна перевірка**, що компоненти не перекотилися.

```js
const parseLocalDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
};
for (const s of ["2024-02-29", "2023-02-29", "2024-04-31", "2024-4-1", "2024-12-31"]) {
  const r = parseLocalDate(s);
  console.log(s, r ? r.toDateString() : null);
}
```

```text
▶ 2024-02-29 Thu Feb 29 2024
▶ 2023-02-29 null
▶ 2024-04-31 null
▶ 2024-4-1 null
▶ 2024-12-31 Tue Dec 31 2024
```

Те саме для формату людей `ДД.ММ.РРРР`:

```js
const parseUa = (s) => {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [d, mo, y] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d);
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
};
console.log(parseUa("05.03.2024")?.toDateString(), parseUa("31.06.2024"), parseUa(" 1.1.2025 ")?.toDateString());
```

```text
▶ Tue Mar 05 2024 null Wed Jan 01 2025
```

## 4. Вбудовані методи форматування

```js
const d = new Date(Date.UTC(2024, 2, 15, 10, 5, 9, 7));
console.log(d.toISOString());
console.log(d.toJSON());
console.log(d.toString());
console.log(d.toDateString(), "|", d.toTimeString());
console.log(d.toUTCString());
console.log(d.toLocaleString("en-US"), "|", d.toLocaleString("uk-UA"));
console.log(d.toLocaleDateString("de-DE"), "|", d.toLocaleTimeString("en-GB"));
```

```text
▶ 2024-03-15T10:05:09.007Z
▶ 2024-03-15T10:05:09.007Z
▶ Fri Mar 15 2024 12:05:09 GMT+0200 (Eastern European Standard Time)
▶ Fri Mar 15 2024 | 12:05:09 GMT+0200 (Eastern European Standard Time)
▶ Fri, 15 Mar 2024 10:05:09 GMT
▶ 3/15/2024, 12:05:09 PM | 15.03.2024, 12:05:09
▶ 15.3.2024 | 12:05:09
```

| Метод | Пояс | Формат | Для чого |
|---|---|---|---|
| `toISOString()` | UTC | ISO, завжди з `Z` і мілісекундами | обмін даними, зберігання |
| `toJSON()` | UTC | те саме; `null` для недійсної | `JSON.stringify` |
| `toString()` | локальний | англійський, з назвою поясу | налагодження |
| `toDateString()`, `toTimeString()` | локальний | частини `toString` | налагодження |
| `toUTCString()` | UTC | RFC 7231 (`Fri, 15 Mar 2024 10:05:09 GMT`) | HTTP-заголовки, cookie |
| `toLocaleString(locale, options)` | локальний або `timeZone` | залежить від мови | для людей |

`toISOString()` для років поза 0000–9999 дає шість цифр зі знаком: `+275760-09-13T00:00:00.000Z`.

## 5. Intl.DateTimeFormat

`toLocaleString` — скорочення для `new Intl.DateTimeFormat(locale, options).format(date)`. Якщо форматуєте багато дат, створюйте форматер один раз: конструктор дорогий.

### Стилі

```js
const d = new Date(Date.UTC(2024, 2, 15, 10, 5));
for (const style of ["full", "long", "medium", "short"]) {
  console.log(style.padEnd(7), new Intl.DateTimeFormat("uk-UA", { dateStyle: style, timeStyle: "short", timeZone: "Europe/Kyiv" }).format(d));
}
```

```text
▶ full    пʼятниця, 15 березня 2024 р. о 12:05
▶ long    15 березня 2024 р. о 12:05
▶ medium  15 бер. 2024 р., 12:05
▶ short   15.03.24, 12:05
```

### Окремі поля

| Опція | Значення |
|---|---|
| `year` | `"numeric"`, `"2-digit"` |
| `month` | `"numeric"`, `"2-digit"`, `"long"`, `"short"`, `"narrow"` |
| `day`, `hour`, `minute`, `second` | `"numeric"`, `"2-digit"` |
| `weekday`, `era` | `"long"`, `"short"`, `"narrow"` |
| `hour12` / `hourCycle` | `true` / `"h23"`, `"h12"` |
| `timeZone` | IANA-пояс: `"UTC"`, `"Europe/Kyiv"`, `"Asia/Tokyo"` |
| `timeZoneName` | `"short"`, `"long"`, `"shortOffset"`, `"longOffset"` |
| `fractionalSecondDigits` | 1–3 |

`dateStyle`/`timeStyle` не можна поєднувати з окремими полями — буде `TypeError`.

```js
const d = new Date(Date.UTC(2024, 2, 15, 10, 5, 9, 120));
const f = (locale, opts) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...opts }).format(d);
console.log(f("uk-UA", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
console.log(f("en-US", { month: "short", day: "2-digit", hour: "numeric", minute: "2-digit" }));
console.log(f("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3 }));
console.log(f("en-US", { hour: "numeric", hourCycle: "h23" }), "|", f("en-US", { hour: "numeric" }));
console.log(f("en-US", { timeZone: "Asia/Tokyo", timeZoneName: "short", hour: "numeric" }), "|", f("uk-UA", { timeZone: "Europe/Kyiv", timeZoneName: "shortOffset", hour: "numeric" }));
```

```text
▶ пʼятниця, 15 березня 2024 р.
▶ Mar 15, 10:05 AM
▶ 10:05:09.120
▶ 10 | 10 AM
▶ 7 PM GMT+9 | 12 GMT+2
```

### formatToParts: власний формат без ручної арифметики

`formatToParts` повертає масив частин `{ type, value }`. З нього збирають будь-який формат, і компоненти вже порахувані у потрібному поясі.

```js
const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(Date.UTC(2024, 11, 31, 20, 0)));
console.log(parts.map((p) => `${p.type}=${p.value}`).join(" "));
const get = Object.fromEntries(parts.map((p) => [p.type, p.value]));
console.log(`${get.year}-${get.month}-${get.day} ${get.hour}:${get.minute}`);
```

```text
▶ year=2025 literal=- month=01 literal=- day=01 literal=,  hour=05 literal=: minute=00
▶ 2025-01-01 05:00
```

### formatRange

```js
const fmt = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
console.log(fmt.formatRange(new Date(Date.UTC(2024, 2, 15)), new Date(Date.UTC(2024, 2, 20))));
console.log(fmt.formatRange(new Date(Date.UTC(2024, 2, 30)), new Date(Date.UTC(2024, 3, 2))));
console.log(new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).formatRange(new Date(Date.UTC(2024, 0, 1)), new Date(Date.UTC(2025, 0, 1))));
```

```text
▶ 15–20 березня 2024 р.
▶ 30 березня – 2 квітня 2024 р.
▶ Jan 1, 2024 – Jan 1, 2025
```

### resolvedOptions

```js
const r = new Intl.DateTimeFormat("uk", { dateStyle: "short" }).resolvedOptions();
console.log(r.locale, r.calendar, r.numberingSystem, r.timeZone);
```

```text
▶ uk gregory latn Europe/Kiev
```

`timeZone` з `resolvedOptions()` без явної опції — пояс процесу. Так у браузері дізнаються пояс користувача: `Intl.DateTimeFormat().resolvedOptions().timeZone`. Назва `Europe/Kiev` — канонічна в базі ICU цієї версії Node; `Europe/Kyiv` — її сучасний псевдонім.

## 6. Відносний час і тривалість

`Intl.RelativeTimeFormat` будує «3 дні тому», «через годину». Обчислити число й одиницю треба самостійно.

```js
const rtf = new Intl.RelativeTimeFormat("uk", { numeric: "auto" });
console.log(rtf.format(-1, "day"), "|", rtf.format(1, "day"), "|", rtf.format(-3, "day"), "|", rtf.format(2, "hour"));
const rtfAlways = new Intl.RelativeTimeFormat("en", { numeric: "always", style: "short" });
console.log(rtfAlways.format(-1, "day"), "|", rtfAlways.format(5, "minute"), "|", rtfAlways.format(-2, "year"));
```

```text
▶ учора | завтра | 3 дні тому | через 2 години
▶ 1 day ago | in 5 min. | 2 yr. ago
```

Вибір одиниці — від найбільшої, що вміщається:

```js
const units = [["year", 31_536_000_000], ["month", 2_592_000_000], ["week", 604_800_000], ["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000], ["second", 1000]];
const ago = (from, to, locale = "uk") => {
  const diff = from - to;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, ms] of units) if (Math.abs(diff) >= ms || unit === "second") return rtf.format(Math.round(diff / ms), unit);
};
const now = new Date(Date.UTC(2024, 5, 15, 12));
console.log(ago(new Date(Date.UTC(2024, 5, 15, 11, 58)), now), "|", ago(new Date(Date.UTC(2024, 5, 14, 12)), now), "|", ago(new Date(Date.UTC(2024, 6, 1)), now));
```

```text
▶ 2 хвилини тому | учора | через 2 тижні
```

`Intl.DurationFormat` форматує тривалість з кількох одиниць:

```js
const df = new Intl.DurationFormat("uk", { style: "long" });
console.log(df.format({ hours: 2, minutes: 5 }), "|", new Intl.DurationFormat("en", { style: "digital" }).format({ hours: 1, minutes: 2, seconds: 3 }));
```

```text
▶ 2 години і 5 хвилин | 1:02:03
```

## 7. Ручне форматування

Коли потрібен фіксований машинний формат без залежності від мови, збирають рядок з геттерів і `padStart`:

```js
const pad = (n, w = 2) => String(n).padStart(w, "0");
const formatLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const formatUtc = (d) => d.toISOString().slice(0, 16).replace("T", " ");
const d = new Date(Date.UTC(2024, 0, 5, 7, 3));
console.log(formatLocal(d), "|", formatUtc(d), "|", d.toISOString().slice(0, 10));
```

```text
▶ 2024-01-05 09:03 | 2024-01-05 07:03 | 2024-01-05
```

`toISOString().slice(0, 10)` дає дату **в UTC**, а не локальну: о 01:00 за Києвом це ще вчорашній день.

```js
const lateNight = new Date(2024, 0, 5, 1, 0);
console.log(lateNight.toISOString().slice(0, 10), new Intl.DateTimeFormat("sv-SE").format(lateNight), new Intl.DateTimeFormat("en-CA").format(lateNight));
```

```text
▶ 2024-01-04 2024-01-05 2024-01-05
```

Мови `sv-SE` і `en-CA` форматують дату як `YYYY-MM-DD` — короткий спосіб отримати локальну ISO-дату.

## 8. JSON

`JSON.stringify` викликає `toJSON()` — дата стає рядком ISO. `JSON.parse` **не** повертає дати: рядок лишається рядком. Відновлюють функцією-reviver:

```js
const payload = JSON.stringify({ id: 1, createdAt: new Date(Date.UTC(2024, 0, 1)) });
console.log(payload);
const plain = JSON.parse(payload);
console.log(typeof plain.createdAt);
const isoRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const revived = JSON.parse(payload, (k, v) => (typeof v === "string" && isoRe.test(v) ? new Date(v) : v));
console.log(revived.createdAt instanceof Date, revived.createdAt.getTime());
```

```text
▶ {"id":1,"createdAt":"2024-01-01T00:00:00.000Z"}
▶ string
▶ true 1704067200000
```

`structuredClone` (і `postMessage`) зберігає `Date` як `Date`:

```js
const c = structuredClone({ at: new Date(0) });
console.log(c.at instanceof Date, c.at.getTime());
```

```text
▶ true 0
```

## Кілька способів зрозуміти

- **Вхід і вихід.** Парсинг — це перетворення рядка на число мс, форматування — числа на рядок. Обидва потребують двох знань: формату і поясу.
- **Договір між програмами.** ISO з `Z` — універсальна мова між сервісами: однаково читається скрізь. Локальні формати — мова для людей, і передавати їх між програмами не можна.
- **Форматер як фабрика.** `Intl.DateTimeFormat` — налаштована машина: створив раз з мовою, поясом і полями — і пропускаєш через неї тисячі дат.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `new Date("2024-03-15")` як локальна північ | це UTC; локально — `new Date(2024, 2, 15)` |
| Розбирати `"15/03/2024"` через `new Date` | власний розбір і перевірка компонентів |
| Вважати, що `new Date("2024-02-30")` — помилка | V8 перекочує на 1 березня; валідувати самому |
| `toISOString().slice(0, 10)` як «сьогодні» | це дата в UTC; локально — `en-CA` або геттери |
| `toString()` для збереження | `toISOString()` |
| Чекати `Date` після `JSON.parse` | reviver або явне `new Date(s)` |
| Новий `Intl.DateTimeFormat` у циклі | створити один раз |
| `dateStyle` разом з `hour` | або стилі, або окремі поля |
| Unix-секунди в `Date.parse` | `Date.parse` приймає рядок; числа — у `new Date(ms)` |

## Шпаргалка

```js
new Date("2024-03-15T10:00:00Z");
new Date(y, m - 1, d);
d.toISOString(); d.toUTCString();
new Intl.DateTimeFormat("uk-UA", { dateStyle: "long", timeZone: "Europe/Kyiv" }).format(d);
fmt.formatToParts(d); fmt.formatRange(a, b);
new Intl.RelativeTimeFormat("uk", { numeric: "auto" }).format(-1, "day");
new Intl.DurationFormat("uk", { style: "long" }).format({ hours: 2 });
new Intl.DateTimeFormat("en-CA").format(d);
JSON.parse(s, (k, v) => (isIso(v) ? new Date(v) : v));
Intl.DateTimeFormat().resolvedOptions().timeZone;
```

## Задачі для закріплення

У задачах діє пояс `Europe/Kyiv`.

### Рівень 1. Основи

**1.** Що виведе код?

```js
console.log(new Date("2024-05-01").toISOString(), new Date("2024-05-01T00:00").toISOString());
```

**2.** Що виведе код?

```js
console.log(new Date("2024-05-01T12:00:00+03:00").toISOString());
```

**3.** Що виведе код?

```js
console.log(Date.parse("1970-01-01T00:00:01Z"), Date.parse("nope"));
```

**4.** Що виведе код?

```js
console.log(new Date("2024").toISOString(), new Date("2024-07").toISOString());
```

**5.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 6, 4, 15, 30));
console.log(d.toISOString(), d.toUTCString());
```

**6.** Що виведе код?

```js
console.log(JSON.stringify({ at: new Date(Date.UTC(2020, 0, 1)) }));
```

**7.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 0, 9));
console.log(d.toLocaleDateString("en-US", { timeZone: "UTC" }), d.toLocaleDateString("en-GB", { timeZone: "UTC" }), d.toLocaleDateString("uk-UA", { timeZone: "UTC" }));
```

**8.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 0, 9));
console.log(new Intl.DateTimeFormat("uk-UA", { month: "long", timeZone: "UTC" }).format(d), new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", timeZone: "UTC" }).format(d));
```

**9.** Що виведе код?

```js
const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
console.log(rtf.format(-1, "day"), "|", rtf.format(0, "day"), "|", rtf.format(1, "week"), "|", rtf.format(-2, "month"));
```

**10.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 0, 1, 23, 30));
console.log(d.toISOString().slice(0, 10), new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(d));
```

**11.** Що виведе код?

```js
const back = JSON.parse(JSON.stringify({ t: new Date(0) }));
console.log(typeof back.t, back.t);
```

**12.** Що виведе код?

```js
const pad = (n) => String(n).padStart(2, "0");
const d = new Date(2024, 2, 7, 9, 5);
console.log(`${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`);
```

**13.** Що виведе код?

```js
console.log(new Date(Date.UTC(2024, 0, 9, 8)).toLocaleTimeString("en-US", { timeZone: "UTC" }), new Date(Date.UTC(2024, 0, 9, 8)).toLocaleTimeString("uk-UA", { timeZone: "UTC" }));
```

### Рівень 2. Деталі й поведінка

**14.** Що виведе код?

```js
for (const s of ["2024-02-29", "2023-02-29", "2024-02-30", "2024-13-01"]) console.log(s, new Date(s).getTime());
```

**15.** Що виведе код?

```js
console.log(new Date("03/04/2024").toDateString(), new Date("2024-03-04").getDate());
```

**16.** Що виведе код?

```js
console.log(Number.isNaN(Date.parse("04/03/2024")), Number.isNaN(Date.parse("31/03/2024")));
```

**17.** Що виведе код?

```js
console.log(new Date("2024-01-01T10:00").getHours(), new Date("2024-01-01T10:00Z").getHours(), new Date("2024-07-01T10:00Z").getHours());
```

**18.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 2, 15, 10, 5, 9, 45));
console.log(new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 2 }).format(d));
```

**19.** Що виведе код?

```js
let r;
try {
  new Intl.DateTimeFormat("en", { dateStyle: "short", hour: "numeric" });
} catch (e) {
  r = e.name;
}
console.log(r);
```

**20.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 5, 1, 12));
const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(d);
console.log(parts.filter((p) => p.type !== "literal").map((p) => p.type + ":" + p.value));
```

**21.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 0, 1, 0, 0));
for (const tz of ["UTC", "America/New_York", "Asia/Kolkata", "Pacific/Kiritimati"]) {
  console.log(tz, new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "short", timeStyle: "short" }).format(d));
}
```

**22.** Що виведе код?

```js
const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
console.log(fmt.formatRange(new Date(Date.UTC(2024, 0, 3)), new Date(Date.UTC(2024, 0, 9))), "|", fmt.formatRange(new Date(Date.UTC(2024, 0, 3)), new Date(Date.UTC(2024, 0, 3))));
```

**23.** Що виведе код?

```js
const rtf = new Intl.RelativeTimeFormat("uk", { numeric: "always" });
console.log(rtf.format(-1, "day"), "|", rtf.format(3, "hour"), "|", rtf.format(-5, "minute"));
```

**24.** Що виведе код?

```js
const parts = new Intl.RelativeTimeFormat("en").formatToParts(-10, "second");
console.log(parts.map((p) => p.type));
```

**25.** Що виведе код?

```js
console.log(new Intl.DurationFormat("en", { style: "short" }).format({ days: 1, hours: 2, minutes: 30 }), "|", new Intl.DurationFormat("en", { style: "narrow" }).format({ minutes: 90 }));
```

### Рівень 3. Нюанси та пастки

**26.** Що виведе код?

```js
process.env.TZ = "America/Los_Angeles";
const d = new Date("2024-03-15");
console.log(d.getDate(), d.getUTCDate());
process.env.TZ = "Europe/Kyiv";
console.log(new Date("2024-03-15").getDate());
```

**27.** Що виведе код?

```js
const d = new Date("2024-02-30T10:00Z");
console.log(d.toISOString());
```

**28.** Що виведе код?

```js
console.log(new Date("2024-01-01T24:00Z").getTime(), new Date("2024-01-01T24:00:01Z").getTime());
```

**29.** Що виведе код?

```js
console.log(new Date(" 2024-01-01 ").getTime() === new Date("2024-01-01").getTime(), new Date("2024-01-01 10:00").getHours());
```

**30.** Що виведе код?

```js
console.log(new Date(Date.UTC(-1, 0, 1)).toISOString(), new Date(Date.UTC(10000, 0, 1)).toISOString());
```

**31.** Що виведе код?

```js
console.log(new Date("+010000-01-01T00:00:00Z").getUTCFullYear(), new Date("-000001-01-01T00:00:00Z").getUTCFullYear());
```

**32.** Що виведе код?

```js
console.log(new Date(Date.UTC(2024, 0, 1)).toLocaleDateString("ar-EG", { timeZone: "UTC" }), new Date(Date.UTC(2024, 0, 1)).toLocaleDateString("th-TH", { timeZone: "UTC" }));
```

**33.** Що виведе код?

```js
const d = new Date(Date.UTC(2024, 0, 1));
console.log(d.toLocaleDateString("en-US", { timeZone: "UTC", calendar: "japanese", era: "long", year: "numeric" }));
```

**34.** Що виведе код?

```js
const d = new Date(NaN);
console.log(JSON.stringify({ d }), String(d));
let r;
try {
  new Intl.DateTimeFormat("en").format(d);
} catch (e) {
  r = e.name;
}
console.log(r);
```

**35.** Що виведе код?

```js
const isoRe = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const reviver = (k, v) => (typeof v === "string" && isoRe.test(v) ? new Date(v) : v);
const o = JSON.parse('{"a":"2024-01-01T00:00:00.000Z","b":"2024-01-01","c":[{"d":"1970-01-01T00:00:00Z"}]}', reviver);
console.log(o.a instanceof Date, o.b instanceof Date, o.c[0].d instanceof Date);
```

**36.** Що виведе код?

```js
const d = new Date(2024, 9, 27, 3, 30);
console.log(new Intl.DateTimeFormat("en-GB", { timeStyle: "long", timeZone: "Europe/Kyiv" }).format(d), new Intl.DateTimeFormat("en-GB", { timeStyle: "long", timeZone: "Europe/Kyiv" }).format(new Date(d.getTime() + 3_600_000)));
```

**37.** Що виведе код?

```js
console.log(new Intl.DateTimeFormat().resolvedOptions().timeZone, new Intl.DateTimeFormat("en", { timeZone: "UTC" }).resolvedOptions().timeZone);
```

**38.** Що виведе код?

```js
const ms = Date.UTC(2024, 0, 1, 0, 0, 0, 500);
const d = new Date(ms);
console.log(Date.parse(d.toString()) === ms, Date.parse(d.toISOString()) === ms, Date.parse(d.toUTCString()) === ms - 500);
```

**39.** Що виведе код?

```js
console.log(new Date("2024-01-01T10:00:00.123456Z").getUTCMilliseconds(), new Date("2024-01-01T10:00:00.5Z").getUTCMilliseconds());
```

**40.** Що виведе код?

```js
const parts = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).formatToParts(new Date(Date.UTC(2024, 0, 1, 18, 7)));
console.log(parts.map((p) => `${p.type}=${JSON.stringify(p.value)}`).join(" "));
```

### Рівень 4. Практика

**41.** Напишіть `parseIsoDate(s)` для рядка `YYYY-MM-DD`: повертає локальну дату або `null` для неправильного формату чи неіснуючого дня. Перевірте на `"2024-02-29"`, `"2023-02-29"`, `"2024-06-31"`, `"24-01-01"`.

**42.** Напишіть `formatDMY(d)` у форматі `DD.MM.YYYY` через `formatToParts` для поясу `Europe/Kyiv` і виведіть для моменту `2024-12-31T22:30:00Z`.

**43.** Напишіть `timeAgo(from, now)` англійською з `numeric: "auto"`, що вибирає одиницю від днів до секунд. Виведіть для 30 секунд, 3 годин і 1 дня тому.

**44.** Напишіть `httpDate(d)` для заголовка `Last-Modified` і `parseHttpDate(s)`; перевірте зворотність для `2024-03-15T10:05:09Z` (мілісекунди втрачаються).

**45.** Напишіть `localIsoDate(d)` — локальну дату `YYYY-MM-DD` без `toISOString`. Порівняйте з `toISOString().slice(0, 10)` для 1 січня 2024 о 00:30 за Києвом.

**46.** Що виведе код?

```js
const meetings = [new Date(Date.UTC(2024, 4, 1, 7)), new Date(Date.UTC(2024, 4, 1, 15))];
const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
console.log(meetings.map((d) => fmt.format(d)));
```

**47.** Що виведе код?

```js
const fmt = new Intl.DateTimeFormat("uk-UA", { weekday: "short", timeZone: "UTC" });
const week = Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2024, 0, 1 + i))));
console.log(week.join(" "));
```

**48.** Напишіть серіалізацію подій, де дата зберігається як число мс (`toJSON` об'єкта), і відновлення в `Date`; перевірте, що після обміну `getTime()` збігається.

**49.** Чому `new Date("2024-03-15")` і `new Date("2024-03-15T00:00")` — різні моменти? Який із них безпечніший для дати народження з поля форми?

**50.** Чому не можна покладатися на `new Date("15.03.2024")` чи `new Date("March 15, 2024")` у коді, що працює в різних браузерах?

### Відповіді

1. `▶ 2024-05-01T00:00:00.000Z 2024-04-30T21:00:00.000Z`

2. `▶ 2024-05-01T09:00:00.000Z`

3. `▶ 1000 NaN`

4. `▶ 2024-01-01T00:00:00.000Z 2024-07-01T00:00:00.000Z`

5. `▶ 2024-07-04T15:30:00.000Z Thu, 04 Jul 2024 15:30:00 GMT`

6. `▶ {"at":"2020-01-01T00:00:00.000Z"}`

7. `▶ 1/9/2024 09/01/2024 09.01.2024`

8. `▶ січень 9 січня`

9. `▶ yesterday | today | next week | 2 months ago`

10. `▶ 2024-01-01 2024-01-02`

11. `▶ string 1970-01-01T00:00:00.000Z`

12. `▶ 07.03.2024 09:05`

13. `▶ 8:00:00 AM 08:00:00`

14. Результат:

   ```text
   ▶ 2024-02-29 1709164800000
   ▶ 2023-02-29 1677628800000
   ▶ 2024-02-30 1709251200000
   ▶ 2024-13-01 NaN
   ```

15. `▶ Mon Mar 04 2024 4`

16. `▶ false true`

17. `▶ 10 12 13`

18. `▶ 05:09.04`

19. `▶ TypeError`

20. `▶ [ 'weekday:Sat', 'hour:21' ]`

21. Результат:

   ```text
   ▶ UTC 01/01/2024, 00:00
   ▶ America/New_York 31/12/2023, 19:00
   ▶ Asia/Kolkata 01/01/2024, 05:30
   ▶ Pacific/Kiritimati 01/01/2024, 14:00
   ```

22. `▶ Jan 3 – 9 | Jan 3`

23. `▶ 1 день тому | через 3 години | 5 хвилин тому`

24. `▶ [ 'integer', 'literal' ]`

25. `▶ 1 day, 2 hr, 30 min | 90m`

26. Результат:

   ```text
   ▶ 14 15
   ▶ 15
   ```

27. `▶ 2024-03-01T10:00:00.000Z`

28. `▶ 1704153600000 NaN`

29. `▶ false 10`

30. `▶ -000001-01-01T00:00:00.000Z +010000-01-01T00:00:00.000Z`

31. `▶ 10000 -1`

32. `▶ ١‏/١‏/٢٠٢٤ 1/1/2567`

33. `▶ 6 Reiwa`

34. Результат:

   ```text
   ▶ {"d":null} Invalid Date
   ▶ RangeError
   ```

35. `▶ true false true`

36. `▶ 03:30:00 EEST 03:30:00 EET`

37. `▶ Europe/Kiev UTC`

38. `▶ false true true`

39. `▶ 123 500`

40. `▶ hour="6" literal=":" minute="07" literal=" " dayPeriod="PM"`

41. Один з розв'язків:

   ```js
   const parseIsoDate = (s) => {
     const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
     if (!m) return null;
     const [y, mo, d] = m.slice(1).map(Number);
     const date = new Date(y, mo - 1, d);
     return date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
   };
   console.log(["2024-02-29", "2023-02-29", "2024-06-31", "24-01-01"].map((s) => parseIsoDate(s)?.toDateString() ?? null));
   ```

   Перевірка:

   ```text
   ▶ [ 'Thu Feb 29 2024', null, null, null ]
   ```

42. Один з розв'язків:

   ```js
   const fmt = new Intl.DateTimeFormat("uk-UA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" });
   const formatDMY = (d) => {
     const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
     return `${p.day}.${p.month}.${p.year}`;
   };
   console.log(formatDMY(new Date("2024-12-31T22:30:00Z")));
   ```

   Перевірка:

   ```text
   ▶ 01.01.2025
   ```

43. Один з розв'язків:

   ```js
   const steps = [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000], ["second", 1000]];
   const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
   const timeAgo = (from, now) => {
     const diff = from - now;
     for (const [unit, ms] of steps) if (Math.abs(diff) >= ms || unit === "second") return rtf.format(Math.round(diff / ms), unit);
   };
   const now = new Date(Date.UTC(2024, 0, 10, 12));
   console.log([30_000, 3 * 3_600_000, 86_400_000].map((ms) => timeAgo(new Date(now - ms), now)));
   ```

   Перевірка:

   ```text
   ▶ [ '30 seconds ago', '3 hours ago', 'yesterday' ]
   ```

44. Один з розв'язків:

   ```js
   const httpDate = (d) => d.toUTCString();
   const parseHttpDate = (s) => new Date(Date.parse(s));
   const s = httpDate(new Date("2024-03-15T10:05:09.750Z"));
   console.log(s, parseHttpDate(s).toISOString());
   ```

   Перевірка:

   ```text
   ▶ Fri, 15 Mar 2024 10:05:09 GMT 2024-03-15T10:05:09.000Z
   ```

45. Один з розв'язків:

   ```js
   const localIsoDate = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, "0")).join("-");
   const d = new Date(2024, 0, 1, 0, 30);
   console.log(localIsoDate(d), d.toISOString().slice(0, 10));
   ```

   Перевірка:

   ```text
   ▶ 2024-01-01 2023-12-31
   ```

46. `▶ [ '3:00 AM EDT', '11:00 AM EDT' ]`

47. `▶ пн вт ср чт пт сб нд`

48. Один з розв'язків:

   ```js
   const event = { title: "deploy", at: new Date(Date.UTC(2024, 1, 2, 3, 4)) };
   const json = JSON.stringify(event, (k, v) => (k === "at" ? Date.parse(v) : v));
   const restored = JSON.parse(json, (k, v) => (k === "at" ? new Date(v) : v));
   console.log(json, restored.at.getTime() === event.at.getTime());
   ```

   Перевірка:

   ```text
   ▶ {"title":"deploy","at":1706843040000} true
   ```

49. Рядок лише з датою специфікація трактує як північ UTC, а дату з часом без зсуву — як локальний час. Для дати народження безпечніше розбирати компоненти і створювати `new Date(y, m - 1, d)` або зберігати рядок `YYYY-MM-DD` без перетворення на момент: це календарна дата, а не момент часу.

50. Специфікація гарантує розбір лише формату ISO (і рядків з `toString`/`toUTCString`); усе інше залежить від рушія, тож результат може бути різним або `Invalid Date`. Формати від людей розбирають власним кодом з перевіркою компонентів.
