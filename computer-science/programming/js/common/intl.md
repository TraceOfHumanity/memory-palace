# Intl: мови, числа, дати, порівняння

`1,234` — це тисяча двісті тридцять чотири чи одна ціла двісті тридцять чотири тисячних? Залежить, де живе читач. Українською «1 файл, 2 файли, 5 файлів», англійською дві форми, арабською шість. Писати це руками — нескінченна робота з помилками. Рушій уже має правила сотень мов, і доступ до них — об'єкт `Intl`.

Пов'язані нотатки: [форматування дат](date/02-parsing-and-formatting.md), [String.md](data-structures/String/String.md), [числа й точність](math/02-floating-point-and-precision.md), [JSON](json.md), [[03 Функція як об'єкт і теговані шаблони]].

---

## 1. Дві різні роботи

- **Інтернаціоналізація** (i18n) — зробити програму **здатною** до різних мов: не склеювати речень, не малювати дат руками, залишити місце для довшого тексту.
- **Локалізація** (l10n) — дати їй конкретну мову: переклади, картинки, валюту.

`Intl` покриває те, що залежить від **правил** мови. Самі тексти перекладають люди.

**Головне правило:** зберігайте й передавайте **нейтральне** (число, ISO-дату, код валюти), а форматуйте в **останню мить**, перед показом. Розібрати назад `"1 234,50 ₴"` стандартного способу немає.

## 2. Тег мови

`uk`, `uk-UA`, `en-US`, `zh-Hant-TW`, `en-GB-u-hc-h12`: мова, письмо, регіон, розширення.

```js
const l = new Intl.Locale("zh-Hant-TW");
console.log(l.language, l.script, l.region, new Intl.Locale("uk").maximize().toString());
console.log(new Intl.Locale("ar-EG", { numberingSystem: "latn", hourCycle: "h23" }).toString());
console.log(Intl.getCanonicalLocales("EN-us"), Intl.NumberFormat.supportedLocalesOf(["uk", "xx", "en-GB"]));
console.log(["uk", "en-US", "ar"].map((t) => [t, new Intl.Locale(t).getWeekInfo().firstDay, new Intl.Locale(t).getTextInfo().direction]));
```

```text
zh Hant TW uk-Cyrl-UA
ar-EG-u-hc-h23-nu-latn
[ 'en-US' ] [ 'uk', 'en-GB' ]
[ [ 'uk', 1, 'ltr' ], [ 'en-US', 7, 'ltr' ], [ 'ar', 6, 'rtl' ] ]
```

`uk` — мова, `UA` — країна. Українська — `uk`, а `ua` не є мовою. Мова не дорівнює країні: у Канаді дві мови, іспанською говорять у двадцяти країнах.

Усі форматувальники приймають **список** за бажанням: `["uk", "en"]`. Беруть першу підтримувану. Без аргументу — мова середовища, тобто на сервері не та, що в людини.

**Звідки взяти мову людини:** явний вибір у профілі → адреса (`/uk/…`) → `navigator.languages` або заголовок `Accept-Language`. Не з IP-адреси.

## 3. Числа

```js
const show = (locale, options, x) => new Intl.NumberFormat(locale, options).format(x);
for (const l of ["uk", "en-US", "de", "en-IN", "de-CH"]) console.log(l, show(l, {}, 1234567.891));
console.log(show("uk", { style: "percent", maximumFractionDigits: 1 }, 0.2567));
console.log(show("uk", { notation: "compact" }, 1234567), "|", show("en", { notation: "compact", compactDisplay: "long" }, 1234567));
console.log(show("uk", { style: "unit", unit: "kilometer-per-hour" }, 90), "|", show("en", { style: "unit", unit: "liter", unitDisplay: "long" }, 2));
console.log(show("en", { signDisplay: "exceptZero" }, 5), show("en", { minimumIntegerDigits: 3, useGrouping: false }, 7));
```

```text
uk 1 234 567,891
en-US 1,234,567.891
de 1.234.567,891
en-IN 12,34,567.891
de-CH 1’234’567.891
25,7%
1,2 млн | 1.2 million
90 км/год | 2 liters
+5 007
```

Відсотки **множать на сто**: `0.25` → `25%`.

**Скільки знаків:**

| Опція | Зміст |
|---|---|
| `minimumFractionDigits`, `maximumFractionDigits` | після коми |
| `maximumSignificantDigits` | значущих цифр |
| `roundingMode` | `halfExpand` (звичне), `halfEven`, `floor`, `trunc`… |
| `trailingZeroDisplay: "stripIfInteger"` | прибрати `,00` у цілих |

```js
const f = (o, x) => new Intl.NumberFormat("en", o).format(x);
console.log(f({}, 1.23456), f({ maximumFractionDigits: 0 }, 2.5), f({ maximumFractionDigits: 0, roundingMode: "halfEven" }, 2.5));
console.log(f({ maximumSignificantDigits: 2 }, 12345), f({}, 123456789012345678901234567890n), f({ maximumFractionDigits: 20 }, "0.1234567890123456789"));
```

```text
1.235 3 2
12,000 123,456,789,012,345,678,901,234,567,890 0.1234567890123456789
```

За замовчуванням лишається до трьох знаків. Рядок теж можна передати: він не втрачає точності до форматування.

## 4. Гроші

```js
const money = (locale, currency, x, more) => new Intl.NumberFormat(locale, { style: "currency", currency, ...more }).format(x);
console.log(money("uk", "UAH", 1234.5), "|", money("en-US", "UAH", 1234.5), "|", money("uk", "USD", 1234.5));
console.log(money("ja", "JPY", 1234.5), "|", money("en", "KWD", 1.5), "|", money("en", "USD", -5, { currencySign: "accounting" }));
console.log(money("uk", "UAH", 5, { currencyDisplay: "name" }), "|", money("uk", "UAH", 1500, { trailingZeroDisplay: "stripIfInteger" }));
```

```text
1 234,50 ₴ | UAH 1,234.50 | 1 234,50 USD
￥1,235 | KWD 1.500 | ($5.00)
5,00 української гривні | 1 500 ₴
```

**Валюта — частина даних, мова — частина показу.** Перейшли на англійську — ціна лишилася в гривнях, змінився лише запис. Валюту вказують завжди: за мовою її не вгадують.

Скільки копійок у валюті, `Intl` знає сам: в єни нуль, у кувейтського динара три. Це допомагає перевести цілі дрібні одиниці:

```js
const fromMinor = (locale, currency, minor) => {
  const f = new Intl.NumberFormat(locale, { style: "currency", currency });
  return f.format(minor / 10 ** f.resolvedOptions().maximumFractionDigits);
};
console.log(fromMinor("uk", "UAH", 125050), fromMinor("en", "JPY", 125050));
```

```text
1 250,50 ₴ ¥125,050
```

## 5. Множина

`count === 1 ? "файл" : "файли"` правильне для англійської й хибне для української. `PluralRules` каже, яка **категорія** підходить числу:

```js
const category = (locale) => (n) => new Intl.PluralRules(locale).select(n);
const numbers = [0, 1, 2, 5, 11, 21, 22, 25, 1.5];
console.log(numbers.join(" "));
for (const l of ["uk", "en", "ja"]) console.log(l, numbers.map(category(l)).join(" "));
const forms = { one: "файл", few: "файли", many: "файлів", other: "файлу" };
const files = (n) => `${new Intl.NumberFormat("uk").format(n)} ${forms[new Intl.PluralRules("uk").select(n)]}`;
console.log([1, 3, 11, 21, 1.5].map(files));
```

```text
0 1 2 5 11 21 22 25 1.5
uk many one few many many one few many other
en other one other other other other other other other
ja other other other other other other other other other
[ '1 файл', '3 файли', '11 файлів', '21 файл', '1,5 файлу' ]
```

Категорії — лише **назви** (`zero`, `one`, `two`, `few`, `many`, `other`). `one` українською — це і 21, і 101. Українська має чотири: `other` для дробів.

Порядкові («1st, 2nd, 3rd») — окремі правила:

```js
const rules = new Intl.PluralRules("en", { type: "ordinal" });
const suffix = { one: "st", two: "nd", few: "rd", other: "th" };
console.log([1, 2, 3, 4, 11, 21, 112, 113].map((n) => n + suffix[rules.select(n)]).join(" "));
```

```text
1st 2nd 3rd 4th 11th 21st 112th 113th
```

## 6. Дати й час

Повністю — у [нотатці про форматування дат](date/02-parsing-and-formatting.md); тут лише найпотрібніше.

```js
const at = new Date("2026-03-01T22:30:00Z");
const show = (locale, options) => new Intl.DateTimeFormat(locale, options).format(at);
console.log(show("uk", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Kyiv" }));
console.log(show("en-US", { dateStyle: "medium", timeZone: "America/New_York" }), "|", show("de", { dateStyle: "short", timeZone: "UTC" }));
console.log(show("uk", { weekday: "long", timeZone: "UTC" }), "|", show("uk", { month: "long" }), "|", show("uk", { month: "long", day: "numeric" }));
```

```text
2 березня 2026 р. о 00:30
Mar 1, 2026 | 01.03.26
неділя | березень | 2 березня
```

- **Завжди думайте про `timeZone`.** Перший рядок показує вже друге березня. Без опції сервер візьме свій пояс, браузер — свій, і сторінка «блимне» розбіжністю.
- Місяць сам по собі — називний відмінок, з числом — родовий. Рушій знає, а склеювання `day + " " + month` — ні.

**Відносний час** і **тривалість:**

```js
const rtf = new Intl.RelativeTimeFormat("uk", { numeric: "auto" });
console.log(rtf.format(-1, "day"), "|", rtf.format(2, "day"), "|", rtf.format(-3, "hour"), "|", rtf.format(5, "minute"));
console.log(new Intl.DurationFormat("uk", { style: "long" }).format({ hours: 1, minutes: 25 }));
```

```text
учора | післязавтра | 3 години тому | через 5 хвилин
1 година і 25 хвилин
```

`RelativeTimeFormat` не обирає одиницю: рахувати, чи це години, чи дні, доведеться самим.

## 7. Порівняти й відсортувати

Звичайне порівняння рядків іде за кодами символів, а не за абеткою:

```js
const words = ["яблуко", "ґава", "Їжак", "іній", "єнот", "ананас", "гора", "дім"];
console.log(words.toSorted().join(" "));
console.log(words.toSorted(new Intl.Collator("uk").compare).join(" "));
```

```text
Їжак ананас гора дім яблуко єнот іній ґава
ананас гора ґава дім єнот іній Їжак яблуко
```

`і`, `ї`, `є`, `ґ` у таблиці кодів стоять після `я`, а великі літери — перед малими. `Collator` знає абетку.

```js
const natural = new Intl.Collator("en", { numeric: true });
console.log(["file10", "file2", "file1"].toSorted(natural.compare));
const same = (locale, sensitivity, a, b) => new Intl.Collator(locale, { sensitivity }).compare(a, b) === 0;
console.log(["base", "accent", "case", "variant"].map((s) => [s, same("en", s, "a", "A"), same("en", s, "a", "á")]));
console.log(["ä", "z"].toSorted(new Intl.Collator("de").compare), ["ä", "z"].toSorted(new Intl.Collator("sv").compare));
```

```text
[ 'file1', 'file2', 'file10' ]
[
  [ 'base', true, true ],
  [ 'accent', true, false ],
  [ 'case', false, true ],
  [ 'variant', false, false ]
]
[ 'ä', 'z' ] [ 'z', 'ä' ]
```

- `numeric: true` — «природний» порядок номерів.
- `sensitivity: "base"` — без різниці в регістрі й наголосах: зручно для пошуку.
- Та сама літера стоїть у різних мовах на різних місцях.

**Пошук без наголосів** — через нормалізацію: `s.normalize("NFD").replace(/\p{M}/gu, "")`. Українською обережно: так `й` стане `и`, а `ї` — `і`.

Базу даних теж треба навчити порядку. Відсортоване нею і вами мусить збігатися, інакше поділ на сторінки загубить рядки.

## 8. Списки, назви, поділ тексту

```js
const list = (locale, type, items) => new Intl.ListFormat(locale, { type }).format(items);
console.log(list("uk", "conjunction", ["чай", "кава", "сік"]), "|", list("en", "disjunction", ["tea", "coffee", "juice"]));
const name = (locale, type, code) => new Intl.DisplayNames(locale, { type }).of(code);
console.log(name("uk", "region", "JP"), "|", name("uk", "language", "en-GB"), "|", name("uk", "currency", "EUR"));
```

```text
чай, кава і сік | tea, coffee, or juice
Японія | англійська (Велика Британія) | євро
```

`DisplayNames` дає список країн, мов і валют без жодного файла перекладів.

**Segmenter** ділить текст так, як бачить людина:

```js
const parts = (locale, granularity, text) => [...new Intl.Segmenter(locale, { granularity }).segment(text)];
const family = "👨‍👩‍👧é";
console.log(family.length, [...family].length, parts("en", "grapheme", family).length);
console.log(parts("uk", "word", "Привіт, світе! Як справи?").filter((p) => p.isWordLike).map((p) => p.segment));
console.log(parts("ja", "word", "今日は良い天気").map((p) => p.segment));
```

```text
9 6 2
[ 'Привіт', 'світе', 'Як', 'справи' ]
[ '今日', 'は', '良い', '天気' ]
```

Японська не має пробілів, тож `split(" ")` не ділить нічого. Емодзі-родина — один знак для людини, але п'ять кодових точок і вісім одиниць UTF-16 для рушія (у прикладі до неї додано ще `é`).

Регістр теж залежить від мови: `"i".toLocaleUpperCase("tr")` дає `İ`. Для технічних рядків (ключі, адреси) беруть звичайний `toUpperCase()`.

## 9. Частини замість тексту

Треба виділити копійки меншим шрифтом? Не ріжте готовий рядок, візьміть частини:

```js
const f = new Intl.NumberFormat("uk", { style: "currency", currency: "UAH" });
console.log(f.formatToParts(1234.5).map((p) => `${p.type}:${JSON.stringify(p.value)}`).join(" "));
const html = f.formatToParts(1234.5).map((p) => (p.type === "fraction" ? `<sup>${p.value}</sup>` : p.value)).join("");
console.log(html);
console.log(f.format(1234.5) === "1 234,50 ₴", f.format(1234.5).replace(/\s/g, " ") === "1 234,50 ₴");
```

```text
integer:"1" group:" " integer:"234" decimal:"," fraction:"50" literal:" " currency:"₴"
1 234,<sup>50</sup> ₴
false true
```

Останній рядок — причина багатьох дивних тестів: між розрядами стоїть **нерозривний** пробіл, а не звичайний. Точний вигляд змінюється з версіями даних ICU, тож не порівнюйте готовий текст із рядком і тим паче не розбирайте його.

`formatRange` складає проміжки й сам прибирає спільне:

```js
const d = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
console.log(d.formatRange(Date.UTC(2026, 2, 1), Date.UTC(2026, 2, 5)).replace(/\s/g, " "));
console.log(new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).formatRange(3, 5));
```

```text
Mar 1 – 5, 2026
$3 – $5
```

## 10. Повідомлення

Не склеюйте речення з уламків: порядок слів, відмінки й роди в мовах різні. Перекладач має бачити **ціле** речення з місцями для значень:

```js
const messages = {
  uk: { files: { one: "{name} додав {n} файл", few: "{name} додав {n} файли", many: "{name} додав {n} файлів", other: "{name} додав {n} файлу" } },
  en: { files: { one: "{name} added {n} file", other: "{name} added {n} files" } },
};
const createT = (locale) => {
  const plural = new Intl.PluralRules(locale);
  const number = new Intl.NumberFormat(locale);
  return (key, { count, ...values }) => {
    const forms = messages[locale][key];
    const all = { ...values, n: number.format(count) };
    return (forms[plural.select(count)] ?? forms.other).replace(/\{(\w+)\}/g, (_, k) => all[k]);
  };
};
for (const l of ["uk", "en"]) console.log([1, 3, 1200].map((count) => createT(l)("files", { name: "Bo", count })));
```

```text
[ 'Bo додав 1 файл', 'Bo додав 3 файли', 'Bo додав 1 200 файлів' ]
[ 'Bo added 1 file', 'Bo added 3 files', 'Bo added 1,200 files' ]
```

У справжніх проєктах беруть **ICU MessageFormat** (FormatJS, i18next, vue-i18n): `{n, plural, one {# файл} few {# файли} other {# файлів}}`. Він вміє і рід: `{gender, select, …}`. Без цього обирайте нейтральні фрази: «Додано файлів: 3» не потребує роду.

## 11. Швидкість і середовище

Створити форматувальник дорого, застосувати — дешево. Не створюйте його в циклі, а `toLocaleString()` на кожному з десяти тисяч рядків робить саме це (хоч рушії й мають невеликий кеш).

```js
const cache = new Map();
const numberFormat = (locale, options = {}) => {
  const key = JSON.stringify([locale, options]);
  if (!cache.has(key)) cache.set(key, new Intl.NumberFormat(locale, options));
  return cache.get(key);
};
console.log(numberFormat("uk") === numberFormat("uk"), numberFormat("uk", { style: "percent" }).format(0.5), cache.size);
const { format } = new Intl.NumberFormat("en");
console.log([1000, 2000].map(format));
```

```text
true 50% 2
[ '1,000', '2,000' ]
```

`format` прив'язаний до свого об'єкта, тож його можна передати в `map`.

**Сервер і браузер** мають різні мову, пояс, а часом і версію правил. Щоб текст збігся, передавайте `locale` і `timeZone` явно, а дрібні розбіжності малюйте лише в браузері.

`resolvedOptions()` каже, що насправді вибрано. Запит `new Intl.NumberFormat("xx")` не впаде, а візьме мову середовища.

## 12. Не лише формат

- **Довжина.** Німецький текст буває на третину довший за англійський. Не задавайте кнопкам сталої ширини.
- **Напрям.** Арабська й іврит ідуть справа наліво: `dir="rtl"` і логічні властивості CSS (`margin-inline-start` замість `margin-left`).
- **Імена й адреси.** Не всюди є «ім'я та прізвище» і поштовий індекс. Одне поле «повне ім'я» надійніше.
- **Прапор — не мова.** Напишіть «Українська», «English» їхньою ж мовою.
- **`<html lang="uk">`** потрібен екранним читачам, перенесенням і перекладачам.

## Ключовий приклад: «Замовлення на 1 250,50 ₴, 3 товари, 2 березня»

**Спосіб 1. Руками.** `sum.toFixed(2) + " грн, " + count + " товарів, " + day + "." + month`. Виходить «3 товарів», «1250.50», і лише українською.

**Спосіб 2. `Intl` для кожної частини.**

```js
const order = { sum: 125050, currency: "UAH", count: 3, at: "2026-03-01T22:30:00Z" };
const locale = "uk";
const sum = new Intl.NumberFormat(locale, { style: "currency", currency: order.currency }).format(order.sum / 100);
const items = { one: "товар", few: "товари", many: "товарів", other: "товару" }[new Intl.PluralRules(locale).select(order.count)];
const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Europe/Kyiv" }).format(new Date(order.at));
console.log(`Замовлення на ${sum}, ${order.count} ${items}, ${day}`);
```

```text
Замовлення на 1 250,50 ₴, 3 товари, 2 березня
```

**Спосіб 3. Повідомлення цілим реченням** з розділу 10, де `Intl` готує значення, а порядок слів вирішує перекладач. Він один придатний для другої мови.

**Урок:** дані нейтральні (копійки, код валюти, момент часу), мова й пояс — параметри показу, речення — робота перекладача.

## Кілька способів зрозуміти

- **Місцевий перекладач.** Ви кажете **що** (1234.5 гривні), він вирішує, **як** це скажуть тут.
- **Рендер.** Дані — модель, форматований текст — картинка. З картинки моделі не читають.
- **Склянка й вода.** Значення те саме, форма — від посудини.

## Передбачте

```js
const n = 1234.5;
console.log(n.toLocaleString("de"), Number(n.toLocaleString("de")), Number(n.toLocaleString("en-US")));
```

```text
1.234,5 NaN NaN
```

*Міркування:* `"1.234,5"` не число, `"1,234.5"` теж: кома заважає. Відформатоване назад не читають.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `n === 1 ? a : b` | «21 файлів» | `PluralRules` |
| Без `timeZone` на сервері | інший день | вказати явно |
| `sort()` для слів | `ї`, `ґ` у кінці | `Collator` |
| Вгадувати валюту за мовою | чужа ціна | валюта в даних |
| Порівнювати текст у тестах | нерозривні пробіли | `formatToParts`, нормалізувати |
| Розбирати відформатоване | `NaN` | тримати число |
| Склеювати речення | неперекладне | ціле повідомлення |
| `ua` як мова | запасна мова | `uk` |
| Новий форматувальник щоразу | повільно | тримати готовий |

## Шпаргалка

| Треба | Клас |
|---|---|
| Число, валюта, відсоток, одиниця | `NumberFormat` |
| Дата, час, проміжок | `DateTimeFormat` |
| «учора», «через 2 дні» | `RelativeTimeFormat` |
| «1 год 25 хв» | `DurationFormat` |
| Форма множини, порядкові | `PluralRules` |
| «а, б і в» | `ListFormat` |
| Абетка, природний порядок | `Collator` |
| Назва країни, мови, валюти | `DisplayNames` |
| Знаки, слова, речення | `Segmenter` |
| Розібрати тег | `Locale` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим i18n відрізняється від l10n?

**2.** Що зберігати в базі: `"1 250,50 ₴"` чи `125050` і `"UAH"`?

**3.** Що виведе код?

```js
console.log(new Intl.NumberFormat("en-US").format(1234567.8), new Intl.NumberFormat("de").format(1234567.8));
```

**4.** Що виведе код?

```js
console.log(new Intl.NumberFormat("en", { style: "percent" }).format(45));
```

**5.** Що виведе код?

```js
const f = (d) => new Intl.NumberFormat("en", d).format(3.14159);
console.log(f({}), f({ maximumFractionDigits: 1 }), f({ minimumFractionDigits: 7 }), f({ maximumSignificantDigits: 2 }));
```

**6.** Чому `new Intl.NumberFormat("en", { style: "currency" })` падає?

**7.** Що виведе код?

```js
const f = (c) => new Intl.NumberFormat("en", { style: "currency", currency: c }).format(5);
console.log(f("USD"), f("JPY"), f("EUR"));
```

**8.** Який тег для української мови?

### Рівень 2. Множина, списки, порядок

**9.** Що виведе код?

```js
const r = new Intl.PluralRules("uk");
console.log([1, 4, 12, 14, 24, 101, 111, 0.5].map((n) => r.select(n)).join(" "));
```

**10.** Чому форму `one` не можна писати словом «один файл»?

**11.** Що виведе код?

```js
console.log(new Intl.PluralRules("en").select(0), new Intl.PluralRules("uk").select(0), new Intl.PluralRules("ja").select(1));
```

**12.** Відсортуйте прізвища українською.

**13.** Що виведе код?

```js
console.log(["v10", "v9", "v1"].toSorted(), ["v10", "v9", "v1"].toSorted(new Intl.Collator("en", { numeric: true }).compare));
```

**14.** Чи рівні `"Résumé"` і `"resume"` для пошуку?

**15.** Що виведе код?

```js
const f = new Intl.ListFormat("en", { type: "conjunction" });
console.log(f.format(["a"]), "|", f.format(["a", "b"]), "|", f.format(["a", "b", "c"]), "|", f.format([]).length);
```

**16.** Чому `localeCompare` у сортуванні ста тисяч рядків повільніший за `collator.compare`?

### Рівень 3. Дати й текст

**17.** Що виведе код?

```js
const d = new Date("2026-01-01T00:30:00Z");
const day = (timeZone) => new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone }).format(d);
console.log(day("UTC"), "|", day("America/New_York"), "|", day("Asia/Tokyo"));
```

**18.** Що виведе код?

```js
const f = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
console.log(f.format(-1, "day"), "|", f.format(1, "week"), "|", f.format(-2, "day"), "|", f.format(0, "day"));
```

**19.** Що виведе код?

```js
const f = (o) => new Intl.DateTimeFormat("uk", { timeZone: "UTC", ...o }).format(new Date("2026-05-09"));
console.log(f({ month: "long" }), "|", f({ month: "long", day: "numeric" }));
```

**20.** Чому сторінка, намальована на сервері, інколи показує іншу дату, ніж після оживлення в браузері?

**21.** Скоротіть текст до `n` видимих знаків, не розрізавши емодзі.

**22.** Порахуйте слова в українському тексті.

**23.** Що виведе код?

```js
console.log("i".toUpperCase(), "i".toLocaleUpperCase("tr"), "ß".toUpperCase(), "TITLE".toLocaleLowerCase("tr"));
```

**24.** Виведіть назви днів тижня українською від понеділка.

### Рівень 4. Написати

**25.** `timeAgo(date, now)`, що сама обирає одиницю.

**26.** Порядкові числівники англійською для списку 1–4, 11–13, 22.

**27.** Прочитайте число, яке людина ввела за правилами своєї мови.

**28.** Виділіть символ валюти окремим тегом.

**29.** Список країн для випадного меню, відсортований мовою користувача.

**30.** Обрати мову з підтримуваних за списком побажань.

**31.** Розбіжність тестів: `format(1234)` не дорівнює `"1 234"`. Виправте перевірку.

**32.** Розмір файла у зручних одиницях.

**33.** Повідомлення «Ann і ще 3 людини вподобали» з правильною формою.

**34.** Покажіть зміну зі знаком: `+5%`, `-3%`, `0%`.

**35.** Згрупуйте слова за першою літерою в порядку української абетки.

### Рівень 5. Глибше

**36.** Чому `Intl.Collator("uk").compare("і", "ї")` не можна замінити порівнянням кодів?

**37.** Що виведе код?

```js
const c = new Intl.Collator("uk");
console.log(["а", "Б", "б", "А"].toSorted(c.compare), ["а", "Б", "б", "А"].toSorted());
```

**38.** Чому після оновлення Node знімок із датою може зламатися без змін у коді?

**39.** Що виведе код?

```js
const f = (roundingMode) => [-1.5, 1.5, 2.5].map((x) => new Intl.NumberFormat("en", { maximumFractionDigits: 0, roundingMode }).format(x)).join(" ");
console.log(f("halfExpand"), "|", f("halfEven"), "|", f("floor"), "|", f("trunc"));
```

**40.** Чому поділ на сторінки ламається, якщо база сортує інакше, ніж застосунок?

**41.** Що виведе код?

```js
const f = new Intl.NumberFormat("en", { maximumFractionDigits: 20 });
console.log(f.format(0.1 + 0.2), f.format("0.3"));
```

**42.** Як дізнатися часовий пояс людини в браузері?

**43.** Чому прапор — поганий значок мови?

**44.** Чи можна машинно перетворити `"1.234"` на число, не знаючи мови?

**45.** Що виведе код?

```js
const own = (l) => new Intl.DisplayNames(l, { type: "language" }).of(l);
console.log(["uk", "en", "de", "ja"].map(own));
```

**46.** Чому `new Date().toLocaleDateString()` на сервері — помилка, навіть якщо «працює»?

**47.** Що виведе код?

```js
const f = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
console.log(f.format(1.005), f.format(-0), f.format(NaN));
```

**48.** Чому `Intl` не перекладає ваших текстів?

**49.** Що виведе код?

```js
try {
  new Intl.NumberFormat("uk_UA");
} catch (e) {
  console.log(e.name);
}
console.log(new Intl.NumberFormat("uk-XX").resolvedOptions().locale);
```

**50.** Чому `Intl.supportedValuesOf("currency")` кращий за власний список?

### Відповіді

1. Перше — підготувати програму до будь-якої мови, друге — наповнити її конкретною.

2. Друге. Текст залежить від мови й не читається назад.

3. `1,234,567.8 1.234.567,8`

4. `4,500%` — відсоток множить на сто; треба було `0.45`.

5. `3.142 3.1 3.1415900 3.1`

6. Не вказано `currency`. За мовою її не вгадують: англійською рахують у десятках валют.

7. `$5.00 ¥5 €5.00` — у єни немає дрібних одиниць.

8. `uk` або `uk-UA`. `UA` — код країни.

9. `one few many many few one many other` — 12, 14 і 111 — винятки на «-надцять».

10. `one` підходить і для 21, 31, 101. Число треба підставляти.

11. `other many other` — англійською «0 files», українською «0 файлів», а японська форм не має.

12. Один з розв'язків:

   ```js
   const names = ["Яременко", "Іваненко", "Ґудзь", "Гончар", "Їжакевич", "Зінченко"];
   console.log(names.toSorted(new Intl.Collator("uk").compare));
   ```

   ```text
   [ 'Гончар', 'Ґудзь', 'Зінченко', 'Іваненко', 'Їжакевич', 'Яременко' ]
   ```

13. `[ 'v1', 'v10', 'v9' ] [ 'v1', 'v9', 'v10' ]`

14. Один з розв'язків:

   ```js
   const eq = (a, b) => new Intl.Collator("en", { sensitivity: "base" }).compare(a, b) === 0;
   console.log(eq("Résumé", "resume"), eq("resume", "resumes"));
   ```

   ```text
   true false
   ```
   Для пошуку **частини** слова `Collator` не годиться: там нормалізують обидва тексти.

15. `a | a and b | a, b, and c | 0`

16. Щоразу з'ясовує мову й опції. Готовий `Collator` робить це один раз.

17. `Jan 1 | Dec 31 | Jan 1` — той самий момент, різні календарні дні.

18. `yesterday | next week | 2 days ago | today`

19. `травень | 9 травня` — відмінок обрано правильно.

20. Сервер узяв свій пояс (часто UTC), браузер — місцевий. Задати `timeZone` явно або малювати лише в браузері.

21. Один з розв'язків:

   ```js
   const cut = (text, n) => {
     const parts = [...new Intl.Segmenter("uk", { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
     return parts.length <= n ? text : `${parts.slice(0, n).join("")}…`;
   };
   console.log(cut("a👨‍👩‍👧bcd", 2), cut("ab", 2));
   ```

   ```text
   a👨‍👩‍👧… ab
   ```

22. Один з розв'язків:

   ```js
   const words = (text) => [...new Intl.Segmenter("uk", { granularity: "word" }).segment(text)].filter((s) => s.isWordLike).length;
   console.log(words("Це, мабуть, п'ять слів — так?"));
   ```

   ```text
   5
   ```

23. `I İ SS tıtle` — у турецькій є `i` з крапкою і `ı` без. Для ключів і адрес беріть варіант без `Locale`.

24. Один з розв'язків:

   ```js
   const f = new Intl.DateTimeFormat("uk", { weekday: "short", timeZone: "UTC" });
   console.log(Array.from({ length: 7 }, (_, i) => f.format(Date.UTC(2024, 0, 1 + i))).join(" "));
   ```

   ```text
   пн вт ср чт пт сб нд
   ```
   1 січня 2024 року — понеділок.

25. Один з розв'язків:

   ```js
   const units = [["year", 31536e6], ["month", 2592e6], ["day", 864e5], ["hour", 36e5], ["minute", 6e4], ["second", 1e3]];
   const timeAgo = (date, now, locale = "uk") => {
     const diff = date - now;
     const [unit, size] = units.find(([, s]) => Math.abs(diff) >= s) ?? units.at(-1);
     return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(Math.trunc(diff / size), unit);
   };
   console.log([-3000, -120000, -864e5, 2 * 36e5].map((d) => timeAgo(d, 0)));
   ```

   ```text
   [ '3 секунди тому', '2 хвилини тому', 'учора', 'через 2 години' ]
   ```
   Місяць і рік тут приблизні.

26. Один з розв'язків:

   ```js
   const r = new Intl.PluralRules("en", { type: "ordinal" });
   const s = { one: "st", two: "nd", few: "rd", other: "th" };
   console.log([1, 2, 3, 4, 11, 12, 13, 22].map((n) => `${n}${s[r.select(n)]}`).join(" "));
   ```

   ```text
   1st 2nd 3rd 4th 11th 12th 13th 22nd
   ```

27. Один з розв'язків:

   ```js
   const parser = (locale) => {
     const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
     const get = (type) => parts.find((p) => p.type === type)?.value;
     const [group, decimal] = [get("group"), get("decimal")];
     return (text) => {
       const clean = text.trim().replace(/\s/g, "").replaceAll(group, "").replace(decimal, ".");
       return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
     };
   };
   console.log(parser("uk")("1 234,5"), parser("de")("1.234,5"), parser("en")("1,234.5"), parser("uk")("12a"));
   ```

   ```text
   1234.5 1234.5 1234.5 NaN
   ```
   Для форм це крайній захід; надійніше поле, що приймає один відомий формат.

28. Один з розв'язків:

   ```js
   const mark = (locale, currency, x) =>
     new Intl.NumberFormat(locale, { style: "currency", currency }).formatToParts(x).map((p) => (p.type === "currency" ? `<b>${p.value}</b>` : p.value)).join("");
   console.log(mark("en", "USD", 5), mark("uk", "UAH", 5));
   ```

   ```text
   <b>$</b>5.00 5,00 <b>₴</b>
   ```

29. Один з розв'язків:

   ```js
   const countries = (locale, codes) => {
     const names = new Intl.DisplayNames(locale, { type: "region" });
     const { compare } = new Intl.Collator(locale);
     return codes.map((code) => ({ code, name: names.of(code) })).sort((a, b) => compare(a.name, b.name));
   };
   console.log(countries("uk", ["US", "UA", "JP", "IE", "FR"]).map((c) => c.name));
   ```

   ```text
   [ 'Ірландія', 'Сполучені Штати', 'Україна', 'Франція', 'Японія' ]
   ```

30. Один з розв'язків:

   ```js
   const pickLocale = (wanted, supported, fallback) => {
     for (const tag of wanted) {
       if (supported.includes(tag)) return tag;
       const { language } = new Intl.Locale(tag);
       if (supported.includes(language)) return language;
     }
     return fallback;
   };
   console.log(pickLocale(["uk-UA", "en"], ["en", "uk"], "en"), pickLocale(["fr-CA"], ["en", "uk"], "en"), pickLocale(["en-GB"], ["en-GB", "en"], "uk"));
   ```

   ```text
   uk en en-GB
   ```
   Недійсний тег у `Intl.Locale` кине `RangeError`: побажання з мережі варто перевіряти.

31. Один з розв'язків:

   ```js
   const plain = (s) => s.replace(/\s/g, " ");
   const text = new Intl.NumberFormat("uk").format(1234567);
   console.log(text === "1 234 567", plain(text) === "1 234 567");
   ```

   ```text
   false true
   ```

32. Один з розв'язків:

   ```js
   const fileSize = (bytes, locale = "uk") => {
     const units = ["byte", "kilobyte", "megabyte", "gigabyte"];
     const i = Math.min(units.length - 1, bytes < 1 ? 0 : Math.floor(Math.log10(bytes) / 3));
     return new Intl.NumberFormat(locale, { style: "unit", unit: units[i], maximumFractionDigits: 1 }).format(bytes / 1000 ** i);
   };
   console.log([0, 999, 1500, 2.5e6].map((b) => fileSize(b)));
   ```

   ```text
   [ '0 Б', '999 Б', '1,5 кБ', '2,5 МБ' ]
   ```

33. Один з розв'язків:

   ```js
   const likes = (name, others) => {
     if (others === 0) return `Вподобано: ${name}`;
     const word = { one: "людина", few: "людини", many: "людей", other: "людини" }[new Intl.PluralRules("uk").select(others)];
     return `Вподобано: ${name} і ще ${others} ${word}`;
   };
   console.log([0, 1, 3, 11].map((n) => likes("Ann", n)));
   ```

   ```text
   [
     'Вподобано: Ann',
     'Вподобано: Ann і ще 1 людина',
     'Вподобано: Ann і ще 3 людини',
     'Вподобано: Ann і ще 11 людей'
   ]
   ```
   Безособове «вподобано» знімає питання роду.

34. Один з розв'язків:

   ```js
   const change = (x) => new Intl.NumberFormat("en", { style: "percent", signDisplay: "exceptZero" }).format(x);
   console.log([0.05, -0.03, 0].map(change).join(" "));
   ```

   ```text
   +5% -3% 0%
   ```

35. Один з розв'язків:

   ```js
   const index = (words) => {
     const { compare } = new Intl.Collator("uk");
     return Object.groupBy(words.toSorted(compare), (w) => w[0].toLocaleUpperCase("uk"));
   };
   console.log(Object.entries(index(["яма", "ґанок", "гора", "їжак", "Гук"])));
   ```

   ```text
   [
     [ 'Г', [ 'гора', 'Гук' ] ],
     [ 'Ґ', [ 'ґанок' ] ],
     [ 'Ї', [ 'їжак' ] ],
     [ 'Я', [ 'яма' ] ]
   ]
   ```
   Літери не схожі на цілі числа, тож порядок ключів збігся з порядком слів.

36. У Юнікоді `і` (0456) і `ї` (0457) стоять після `я` (044F). Порядок абетки — окремі дані мови.

37. `[ 'а', 'А', 'б', 'Б' ] [ 'А', 'Б', 'а', 'б' ]` — спершу літера, а регістр вирішує лише нічию.

38. Правила мов (CLDR/ICU) оновлюються разом із рушієм: міняються пробіли, скорочення, назви.

39. `-2 2 3 | -2 2 2 | -2 1 2 | -1 1 2` — «банківське» `halfEven` не накопичує зсуву в сумах.

40. «Наступна сторінка після слова X» означає різні рядки в різних порядках: частина з'явиться двічі, частина зникне. Порядок має бути один, у базі (`COLLATE`).

41. `0.30000000000000004 0.3` — форматування показує справжнє значення, похибку внесло додавання.

42. `Intl.DateTimeFormat().resolvedOptions().timeZone` дає ім'я на кшталт `Europe/Kyiv`. Зберігайте ім'я, а не зсув: зсув змінюється двічі на рік.

43. Мова й країна не збігаються: англійська має десятки країн, Швейцарія — чотири мови. Пишіть назву мови нею самою.

44. Ні: це 1234 німецькою і 1,234 англійською. Формат мусить бути відомий наперед.

45. `[ 'українська', 'English', 'Deutsch', '日本語' ]` — кожна мова названа собою, готовий список для перемикача.

46. Мова й пояс узято з середовища сервера. На машині розробника вони випадково збігаються з бажаними.

47. `$1.01 -$0.00 $NaN` — `1.005` у пам'яті трохи менше, але `Intl` округлює найкоротший десятковий запис. Порівняйте з `(1.005).toFixed(2)`, що дає `1.00`. Мінус у нуля прибирає `signDisplay: "negative"`. Для грошей однаково тримайте цілі копійки.

48. Він знає правила й загальні назви (місяці, країни, валюти), а не зміст програми. Повідомлення — окремі файли, які готують люди.

49. Вивід:

   ```text
   RangeError
   uk
   ```

   Підкреслення — неправильний запис тега й помилка. Невідомий регіон просто відкидають.

50. Один з розв'язків:

   ```js
   console.log(["currency", "timeZone", "unit"].map((k) => Intl.supportedValuesOf(k).length > 40), Intl.supportedValuesOf("currency").includes("UAH"));
   ```

   ```text
   [ true, true, true ] true
   ```
   Він оновлюється разом із рушієм і збігається з тим, що форматувальник справді вміє. Там є й застарілі валюти, тож для меню оплати потрібен ваш перелік.
