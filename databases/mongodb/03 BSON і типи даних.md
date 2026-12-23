# BSON і типи даних

MongoDB зберігає документи у форматі BSON — двійковому родичі JSON з ширшим набором типів. Тип значення впливає на все: чи знайде його запит, як воно сортується, скільки місця займає, чи збережеться точність грошей і великих чисел. Нотатка розбирає типи BSON, чотири числові типи й поведінку літералів у `mongosh`, дати й часові пояси, `ObjectId` та UUID, `null` і відсутнє поле, порядок порівняння різних типів, перевірку й перетворення типів.

Пов'язані нотатки: [[04 Вставка і запити|Вставка і запити]], [[11 Валідація і спеціальні колекції|Валідація і спеціальні колекції]], [[16 Драйвер Node.js|Драйвер Node.js]], [[MongoDB — зміст]].

---

## 1. Кілька способів зрозуміти BSON

### BSON — «JSON з етикетками»

JSON каже: «ось текст `10`». BSON перед кожним значенням ставить байт-етикетку: ціле 32 біти, дата, рядок. База не вгадує тип, а читає його.

### BSON — формат, який зручно перестрибувати

Документ, рядок і масив починаються з довжини. Щоб дістатися п'ятого поля, сервер перестрибує перші чотири, не розбираючи їх. JSON довелося б читати посимвольно.

### Тип — частина значення

`5` і `"5"` — різні значення, як двері й намальовані двері. Запит за числом не знайде рядка, а індекс тримає їх у різних місцях.

### Типи — спільна мова між програмами

Node.js, Python і Go по-різному уявляють числа й дати. BSON фіксує, що саме лежить у базі, а кожен драйвер перекладає це своєю мовою.

### Ключовий приклад чотирма способами

Ціна 1,10 — як зберегти?

```js
db.prices.insertMany([
  { _id: "string", price: "1.10" },
  { _id: "double", price: 1.1 },
  { _id: "decimal", price: Decimal128("1.10") },
  { _id: "cents", price: NumberInt(110) }
])
db.prices.aggregate([{ $project: { type: { $type: "$price" }, x3: { $cond: [{ $isNumber: "$price" }, { $multiply: ["$price", 3] }, "not a number"] } } }])
db.prices.find({ price: 1.1 }, { _id: 1 })
db.prices.find({ price: Decimal128("1.1") }, { _id: 1 })
```

```text
{
  acknowledged: true,
  insertedIds: { '0': 'string', '1': 'double', '2': 'decimal', '3': 'cents' }
}
[
  { _id: 'string', type: 'string', x3: 'not a number' },
  { _id: 'double', type: 'double', x3: 3.3000000000000003 },
  { _id: 'decimal', type: 'decimal', x3: Decimal128('3.30') },
  { _id: 'cents', type: 'int', x3: 330 }
]
[ { _id: 'double' } ]
[ { _id: 'decimal' } ]
```

1. **Рядок** не можна помножити, а порівняння `"9" > "19"` — алфавітне.
2. **`double`** рахує швидко, але неточно: `1.1 * 3` дало «хвіст» `3.3000000000000003`.
3. **`Decimal128`** точний у десяткових дробах — тип для грошей.
4. **Ціле в копійках** точне й компактне; одиницю виміру треба пам'ятати в коді.

Запит за `1.1` не знайшов десяткового: двійкове `1.1` і десяткове `1.1` — трохи різні числа. А от `Decimal128("1.1")` і `Decimal128("1.10")` рівні, хоча запис різний.

## 2. Типи BSON

| Тип | Псевдонім | Код | У `mongosh` |
|---|---|---|---|
| Double | `double` | 1 | `1.5`, `Double(1)` |
| String | `string` | 2 | `"text"` |
| Object | `object` | 3 | `{ a: 1 }` |
| Array | `array` | 4 | `[1, 2]` |
| Binary data | `binData` | 5 | `BinData(0, "...")`, `UUID()` |
| ObjectId | `objectId` | 7 | `ObjectId()` |
| Boolean | `bool` | 8 | `true` |
| Date | `date` | 9 | `new Date()`, `ISODate("...")` |
| Null | `null` | 10 | `null` |
| Regular expression | `regex` | 11 | `/^a/i` |
| JavaScript | `javascript` | 13 | `Code("...")` |
| 32-bit integer | `int` | 16 | `5`, `NumberInt(5)`, `Int32(5)` |
| Timestamp | `timestamp` | 17 | `Timestamp({ t: 1, i: 1 })` |
| 64-bit integer | `long` | 18 | `Long("5")`, `NumberLong("5")` |
| Decimal128 | `decimal` | 19 | `Decimal128("5.5")` |
| Min key / Max key | `minKey` / `maxKey` | -1 / 127 | `MinKey()`, `MaxKey()` |

```js
db.t.insertOne({ s: "a", b: true, i: 5, d: 1.5, l: Long("5"), dec: Decimal128("1"), dt: new Date(0), oid: ObjectId(), n: null, a: [1], o: {}, u: UUID(), r: /x/ }).acknowledged
db.t.aggregate([
  { $project: { _id: 0, types: { $map: { input: { $objectToArray: "$$ROOT" }, in: { $concat: ["$$this.k", ":", { $type: "$$this.v" }] } } } } }
]).toArray()[0].types.join(" ")
```

```text
true
_id:objectId s:string b:bool i:int d:double l:long dec:decimal dt:date oid:objectId n:null a:array o:object u:binData r:regex
```

Розмір значень:

```js
const base = bsonsize({ v: null })
const sizes = {}
for (const [k, v] of Object.entries({ bool: true, int: 1, double: Double(1), long: Long("1"), date: new Date(0), objectId: ObjectId(), decimal: Decimal128("1"), uuid: UUID(), string5: "hello" })) sizes[k] = bsonsize({ v }) - base
sizes
bsonsize({})
```

```text
10
{
  bool: 1,
  int: 4,
  double: 8,
  long: 8,
  date: 8,
  objectId: 12,
  decimal: 16,
  uuid: 21,
  string5: 10
}
5
```

Кожне поле коштує ще байт типу і довжину імені плюс один байт. Довга назва `customerDeliveryAddress` повторюється в кожному документі, хоча стиснення на диску це згладжує.

## 3. Числа

### Що робить `mongosh` з літералом

```js
db.n.insertMany([
  { _id: "55", v: 55 }, { _id: "1.0", v: 1.0 }, { _id: "0.5", v: 0.5 },
  { _id: "2147483647", v: 2147483647 }, { _id: "2147483648", v: 2147483648 },
  { _id: "Double(5)", v: Double(5) }, { _id: "Long", v: Long("9007199254740993") }
]).acknowledged
db.n.aggregate([{ $project: { type: { $type: "$v" }, v: 1 } }])
```

```text
true
[
  { _id: '55', v: 55, type: 'int' },
  { _id: '1.0', v: 1, type: 'int' },
  { _id: '0.5', v: 0.5, type: 'double' },
  { _id: '2147483647', v: 2147483647, type: 'int' },
  { _id: '2147483648', v: 2147483648, type: 'double' },
  { _id: 'Double(5)', v: 5, type: 'double' },
  { _id: 'Long', v: Long('9007199254740993'), type: 'long' }
]
```

- Ціле в межах 32 біт стає `int`, більше — `double`, а не `long`.
- `1.0` у JavaScript — те саме, що `1`, тому зберігається як `int`.
- Для ідентифікаторів понад 2⁵³ потрібен `Long` з рядка: число JavaScript уже втратило б точність.

```js
9007199254740993
Long("9007199254740993")
NumberInt("3000000000")
```

```text
9007199254740992
Long('9007199254740993')
Int32(-1294967296)
```

`NumberInt` мовчки «обертається» при переповненні — помилки немає.

### Порівняння між числовими типами

```js
db.m.insertMany([{ _id: "int", v: NumberInt(5) }, { _id: "long", v: Long("5") }, { _id: "double", v: Double(5) }, { _id: "decimal", v: Decimal128("5.0") }]).acknowledged
db.m.countDocuments({ v: 5 })
db.m.find({ v: { $type: "number" } }).toArray().length
db.m.distinct("v").length
```

```text
true
4
4
1
```

Числа порівнюються за значенням, незалежно від типу. Запит `{ v: 5 }` знаходить усі чотири.

### Арифметика

```js
db.x.insertOne({ i: NumberInt(2147483647), a: 0.1, b: 0.2, da: Decimal128("0.1"), db: Decimal128("0.2") }).acknowledged
db.x.aggregate([{ $project: {
  _id: 0,
  overflow: { $add: ["$i", 1] },
  overflowType: { $type: { $add: ["$i", 1] } },
  double: { $add: ["$a", "$b"] },
  decimal: { $add: ["$da", "$db"] },
  mixedType: { $type: { $add: ["$a", "$da"] } },
  division: { $divide: [NumberInt(7), NumberInt(2)] }
} }])
```

```text
true
[
  {
    overflow: Long('2147483648'),
    overflowType: 'long',
    double: 0.30000000000000004,
    decimal: Decimal128('0.3'),
    mixedType: 'decimal',
    division: 3.5
  }
]
```

- Переповнення `int` піднімає результат до `long`.
- Змішування `double` і `decimal` дає `decimal`, але неточність `double` уже всередині.
- `$divide` завжди ділить з дробом; ціла частина — `$floor` або `$trunc`.

| Дані | Тип |
|---|---|
| лічильники, кількість | `int` / `long` |
| гроші | `Decimal128` або ціле в копійках |
| виміри, координати, оцінки | `double` |
| зовнішні 64-бітні ID | `long` або рядок |
| номер телефону, поштовий індекс, артикул | рядок |

## 4. Дати

`Date` — кількість мілісекунд від 1970-01-01 UTC, 64-бітне ціле. Часового поясу всередині немає.

```js
db.e.insertMany([
  { _id: 1, at: ISODate("2026-03-01T23:30:00Z") },
  { _id: 2, at: new Date("2026-03-01T23:30:00+02:00") },
  { _id: 3, at: "2026-03-01" }
]).acknowledged
db.e.find()
db.e.find({ at: { $gte: ISODate("2026-03-01"), $lt: ISODate("2026-03-02") } }, { _id: 1 })
```

```text
true
[
  { _id: 1, at: ISODate('2026-03-01T23:30:00.000Z') },
  { _id: 2, at: ISODate('2026-03-01T21:30:00.000Z') },
  { _id: 3, at: '2026-03-01' }
]
[ { _id: 1 }, { _id: 2 } ]
```

- Зміщення `+02:00` враховано під час створення й забуто: в базі лежить UTC.
- Дата-рядок не потрапила в діапазон дат.
- Діапазон дня — `$gte` початку і `$lt` наступного дня; `$lte "23:59:59"` губить останню секунду.

### Часові пояси

```js
db.e.insertOne({ at: ISODate("2026-03-01T23:30:00Z") }).acknowledged
db.e.aggregate([{ $project: {
  _id: 0,
  utcDay: { $dateToString: { date: "$at", format: "%Y-%m-%d" } },
  kyivDay: { $dateToString: { date: "$at", format: "%Y-%m-%d %H:%M", timezone: "Europe/Kyiv" } },
  dayStart: { $dateTrunc: { date: "$at", unit: "day", timezone: "Europe/Kyiv" } },
  nextMonth: { $dateAdd: { startDate: "$at", unit: "month", amount: 1 } },
  days: { $dateDiff: { startDate: "$at", endDate: ISODate("2026-03-10"), unit: "day" } }
} }])
```

```text
true
[
  {
    utcDay: '2026-03-01',
    kyivDay: '2026-03-02 01:30',
    dayStart: ISODate('2026-03-01T22:00:00.000Z'),
    nextMonth: ISODate('2026-04-01T23:30:00.000Z'),
    days: Long('9')
  }
]
```

Та сама мить у Києві — вже 2 березня. Звіти «за день» вимагають явного `timezone`.

`Timestamp` — інший тип: пара «секунди, лічильник» для внутрішнього журналу реплікації. Для подій застосунку завжди беруть `Date`.

## 5. `ObjectId` і UUID

```js
const id = ObjectId("65e1a2b3c4d5e6f708091011")
id.getTimestamp()
id.toString()
ObjectId.createFromTime(1709286067)
ObjectId("xyz")
```

```text
ISODate('2024-03-01T09:41:07.000Z')
65e1a2b3c4d5e6f708091011
ObjectId('65e1a2b30000000000000000')
Uncaught BSONError: input must be a 24 character hex string, 12 byte Uint8Array, or an integer
```

| Байти | Зміст |
|---|---|
| 4 | секунди від 1970 року |
| 5 | випадкове значення процесу |
| 3 | лічильник, що зростає |

- Сортування за `_id` приблизно відповідає порядку створення: у межах секунди різні процеси не впорядковані.
- З `_id` можна вибрати документи за періодом без окремого поля дати:

```js
db.log.insertMany([{ _id: ObjectId("65e1a2b30000000000000001") }, { _id: ObjectId("66e1a2b30000000000000001") }]).acknowledged
const from = ObjectId.createFromTime(Date.parse("2024-06-01") / 1000)
db.log.find({ _id: { $gte: from } })
```

```text
true
[ { _id: ObjectId('66e1a2b30000000000000001') } ]
```

Рядок і `ObjectId` — різні значення. Ідентифікатор з URL треба перетворити:

```js
db.u.insertOne({ _id: ObjectId("65e1a2b3c4d5e6f708091011"), name: "Anna" }).acknowledged
db.u.findOne({ _id: "65e1a2b3c4d5e6f708091011" })
db.u.findOne({ _id: ObjectId("65e1a2b3c4d5e6f708091011") }).name
```

```text
true
null
Anna
```

UUID зберігають як `UUID("...")` — 16 байтів двійкових даних замість 36 символів. `ObjectId` розкриває час створення; якщо це небажано — беруть UUID v4.

## 6. `null`, відсутнє поле і порожні значення

```js
db.v.insertMany([{ _id: "null", x: null }, { _id: "missing" }, { _id: "empty", x: "" }, { _id: "zero", x: 0 }, { _id: "emptyArray", x: [] }, { _id: "undefined", x: undefined }]).acknowledged
db.v.find({ x: null }, { _id: 1 })
db.v.find({ x: { $exists: false } }, { _id: 1 })
db.v.find({ x: { $type: "null" } }, { _id: 1 })
db.v.find({ x: { $ne: null } }, { _id: 1 })
```

```text
true
[ { _id: 'null' }, { _id: 'missing' }, { _id: 'undefined' } ]
[ { _id: 'missing' } ]
[ { _id: 'null' }, { _id: 'undefined' } ]
[ { _id: 'empty' }, { _id: 'zero' }, { _id: 'emptyArray' } ]
```

| Фільтр | Збігається |
|---|---|
| `{ x: null }` | `null` або поля немає |
| `{ x: { $exists: false } }` | поля немає |
| `{ x: { $type: "null" } }` | лише `null` |
| `{ x: { $ne: null } }` | поле є і не `null` |

`undefined` оболонка зберегла як `null`. Драйвер Node.js поводиться так само, якщо не ввімкнути `ignoreUndefined: true`.

## 7. Порядок порівняння

Значення різних типів мають фіксований порядок:

`MinKey` → `null` → числа → рядки → об'єкти → масиви → `BinData` → `ObjectId` → `Boolean` → `Date` → `Timestamp` → `RegExp` → `MaxKey`

```js
db.o.insertMany([true, "b", 10, null, { a: 1 }, new Date(0), "B", 2, ObjectId("65e1a2b3c4d5e6f708091011"), "é", "z"].map((v, i) => ({ _id: i, v }))).acknowledged
db.o.find({}, { _id: 0 }).sort({ v: 1 }).toArray().map(d => d.v)
db.o.find({ v: { $gt: 5 } }, { _id: 0 })
db.o.find({ v: { $type: "string" } }, { _id: 0 }).sort({ v: 1 }).collation({ locale: "uk" }).toArray().map(d => d.v)
```

```text
true
[
  null,
  2,
  10,
  'B',
  'b',
  'z',
  'é',
  { a: 1 },
  ObjectId('65e1a2b3c4d5e6f708091011'),
  true,
  ISODate('1970-01-01T00:00:00.000Z')
]
[ { v: 10 } ]
[ 'b', 'B', 'é', 'z' ]
```

- `$gt` порівнює лише значення того самого «класу»: рядки й дати під `$gt: 5` не потрапили.
- Рядки типово порівнюються побайтно: `"B"` перед `"b"`, а `"é"` після `"z"`. Мовний порядок дає `collation`.
- Об'єкти порівнюються поле за полем у порядку зберігання: `{ a: 1, b: 2 }` не дорівнює `{ b: 2, a: 1 }`.

```js
db.q.insertOne({ size: { h: 1, w: 2 } }).acknowledged
db.q.countDocuments({ size: { h: 1, w: 2 } })
db.q.countDocuments({ size: { w: 2, h: 1 } })
db.q.countDocuments({ "size.w": 2, "size.h": 1 })
```

```text
true
1
0
1
```

## 8. Перевірка й перетворення типів

```js
db.raw.insertMany([
  { _id: 1, price: "19.99", day: "2026-03-01" },
  { _id: 2, price: 25, day: ISODate("2026-03-02") },
  { _id: 3, price: "n/a", day: "soon" },
  { _id: 4 }
]).acknowledged
```

```text
true
```

```js
db.raw.find({ price: { $type: "string" } }, { price: 1 })
db.raw.aggregate([{ $project: { price: { $toDecimal: "$price" } } }])
db.raw.aggregate([{ $project: {
  price: { $convert: { input: "$price", to: "decimal", onError: "bad", onNull: "none" } },
  day: { $convert: { input: "$day", to: "date", onError: null, onNull: null } }
} }])
```

```text
[ { _id: 1, price: '19.99' }, { _id: 3, price: 'n/a' } ]
Uncaught MongoServerError[ConversionFailure]: Executor error during aggregate command on namespace: shop.raw :: caused by :: Failed to parse number 'n/a' in $convert with no onError value: Failed to parse string to decimal
[
  {
    _id: 1,
    price: Decimal128('19.99'),
    day: ISODate('2026-03-01T00:00:00.000Z')
  },
  {
    _id: 2,
    price: Decimal128('25'),
    day: ISODate('2026-03-02T00:00:00.000Z')
  },
  { _id: 3, price: 'bad', day: null },
  { _id: 4, price: 'none', day: null }
]
```

| Оператор | Дія |
|---|---|
| `$type` у запиті | відбір за типом або списком типів |
| `$type` у виразі | назва типу, `"missing"` для відсутнього |
| `$isNumber` | чи число |
| `$toInt`, `$toLong`, `$toDouble`, `$toDecimal`, `$toString`, `$toBool`, `$toDate`, `$toObjectId` | перетворення, помилка на непридатному |
| `$convert` | те саме з `onError` і `onNull` |

Виправлення типу в самій колекції — оновлення конвеєром:

```js
db.raw.updateMany({ price: { $type: "string" } }, [
  { $set: { price: { $convert: { input: "$price", to: "decimal", onError: null } } } }
])
db.raw.find({}, { price: 1 })
```

```text
{
  acknowledged: true,
  insertedId: null,
  matchedCount: 2,
  modifiedCount: 2,
  upsertedCount: 0
}
[
  { _id: 1, price: Decimal128('19.99') },
  { _id: 2, price: 25 },
  { _id: 3, price: null },
  { _id: 4 }
]
```

## 9. Extended JSON

JSON не має дат чи `Decimal128`, тож для обміну придумано Extended JSON: тип записано ключем з `$`.

```js
const doc = { n: Long("5"), d: new Date(0), id: ObjectId("65e1a2b3c4d5e6f708091011"), m: Decimal128("1.5") }
print(EJSON.stringify(doc))
print(EJSON.stringify(doc, { relaxed: false }))
print(JSON.stringify(doc))
EJSON.parse('{ "d": { "$date": "2026-01-01T00:00:00Z" } }').d.getFullYear()
```

```text
{"n":5,"d":{"$date":"1970-01-01T00:00:00Z"},"id":{"$oid":"65e1a2b3c4d5e6f708091011"},"m":{"$numberDecimal":"1.5"}}
{"n":{"$numberLong":"5"},"d":{"$date":{"$numberLong":"0"}},"id":{"$oid":"65e1a2b3c4d5e6f708091011"},"m":{"$numberDecimal":"1.5"}}
{"n":{"low":5,"high":0,"unsigned":false},"d":"1970-01-01T00:00:00.000Z","id":"65e1a2b3c4d5e6f708091011","m":{"$numberDecimal":"1.5"}}
2026
```

Канонічний формат зберігає всі типи, спрощений (relaxed) читабельніший, але може втратити різницю між числовими типами. Звичайний `JSON.stringify` для відновлення не підходить.

## 10. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`{ _id: "65e1..." }` знайде документ з `ObjectId`» | Рядок і `ObjectId` — різні типи, результат порожній без помилки |
| «Гроші — звичайне число» | `double` накопичує похибку; потрібен `Decimal128` або копійки |
| «Велике ціле збережеться як `long`» | У `mongosh` — як `double`; `Long("...")` вказують явно |
| «Дата зберігає мій часовий пояс» | Лише UTC; пояс зберігають окремим полем, якщо він важливий |
| «Дата-рядок теж працює» | Сортується, лише якщо формат ISO, але не працює в діапазонах дат і `$dateTrunc` |
| «`{ x: null }` шукає лише `null`» | Ще й документи без поля |
| «`$gt: 5` знайде й рядок `"7"`» | Порівнюються лише значення одного класу типів |
| «Порядок полів неважливий» | Для порівняння цілого вкладеного об'єкта — важливий |
| «`ObjectId` суворо зростає» | Лише приблизно за часом створення |
| «Телефон — це число» | Втратить нуль і `+`; ідентифікатори, з якими не рахують, — рядки |

## 11. Шпаргалка

| Завдання | Запис |
|---|---|
| Гроші | `Decimal128("19.99")` |
| Велике ціле | `Long("9007199254740993")` |
| Дата | `ISODate("2026-03-01")`, `new Date()` |
| Знайти за типом | `{ f: { $type: "string" } }` |
| Будь-яке число | `{ f: { $type: "number" } }` |
| Поля немає | `{ f: { $exists: false } }` |
| Лише `null` | `{ f: { $type: "null" } }` |
| Час з `_id` | `id.getTimestamp()` |
| Безпечне перетворення | `$convert` з `onError` |
| День у поясі | `$dateTrunc` з `timezone` |
| Мовне сортування | `.collation({ locale: "uk" })` |
| Розмір документа | `bsonsize(doc)` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Назвіть п'ять типів BSON, яких немає в JSON.

**2.** Який тип отримає кожне поле?

```js
db.t.insertOne({ a: 7, b: 7.5, c: "7", d: 3000000000 }).acknowledged
db.t.aggregate([{ $project: { _id: 0, a: { $type: "$a" }, b: { $type: "$b" }, c: { $type: "$c" }, d: { $type: "$d" } } }])
```

**3.** Скільки байтів займає `ObjectId` і що в них закодовано?

**4.** Чому запит `{ _id: "65e1a2b3c4d5e6f708091011" }` нічого не знаходить, хоча такий ідентифікатор є?

**5.** Яким типом зберігати ціну, вік, номер телефону, дату народження, прапорець підписки?

**6.** Що виведе код?

```js
db.t.insertMany([{ _id: 1, x: 5 }, { _id: 2, x: "5" }, { _id: 3, x: Long("5") }]).acknowledged
db.t.find({ x: 5 }, { _id: 1 })
```

**7.** У якому часовому поясі зберігає дати MongoDB?

**8.** Що виведе код?

```js
ISODate("2026-01-01T00:00:00+02:00")
```

**9.** Чим `null` відрізняється від відсутнього поля?

**10.** Як дізнатися час створення документа, не маючи поля `createdAt`?

### Рівень 2. Числа

**11.** Що виведе код?

```js
db.t.insertOne({ a: 0.1, b: 0.7 }).acknowledged
db.t.aggregate([{ $project: { _id: 0, sum: { $add: ["$a", "$b"] } } }])
```

**12.** Перепишіть приклад 11 так, щоб сума була точною.

**13.** Що виведе код і чому це небезпечно?

```js
NumberInt("2147483648")
```

**14.** Збережіть ідентифікатор 1234567890123456789 без втрати точності.

**15.** Що виведе код?

```js
db.t.insertOne({ a: NumberInt(10), b: NumberInt(4) }).acknowledged
db.t.aggregate([{ $project: { _id: 0, d: { $divide: ["$a", "$b"] }, m: { $mod: ["$a", "$b"] }, i: { $trunc: { $divide: ["$a", "$b"] } } } }])
```

**16.** Знайдіть документи, у яких `age` не є числом.

**17.** Чи знайде `{ price: 0.3 }` документ, збережений як `Decimal128("0.3")`?

**18.** Чому `distinct` для значень `NumberInt(5)`, `Long("5")`, `5.0` повертає одне значення?

**19.** Округліть `Decimal128("10.125")` до двох знаків. Який результат і чому?

**20.** Скільки займуть у документі `true`, `1` (int) і `"yes"`?

### Рівень 3. Дати, null, порядок

**21.** Виберіть події за 1 березня 2026 року за UTC.

**22.** Те саме, але за київським часом (UTC+2 узимку).

**23.** Що поверне кожен запит?

```js
db.t.insertMany([{ _id: 1, x: null }, { _id: 2 }, { _id: 3, x: 0 }]).acknowledged
db.t.countDocuments({ x: null })
db.t.countDocuments({ x: { $exists: true } })
db.t.countDocuments({ x: { $in: [null, 0] } })
```

**24.** Передбачте порядок сортування за зростанням: `"10"`, `9`, `true`, `null`, `"9"`.

**25.** Що виведе код?

```js
db.t.insertMany([{ _id: 1, d: "2026-05-01" }, { _id: 2, d: ISODate("2026-05-01") }]).acknowledged
db.t.countDocuments({ d: { $gte: ISODate("2026-01-01") } })
db.t.countDocuments({ d: { $gte: "2026" } })
```

**26.** Відсортуйте імена `["Яна", "ірина", "Єва", "Андрій"]` за українською абеткою.

**27.** Чому `{ address: { city: "Lviv", zip: "79000" } }` може не знайти документ із такою самою адресою?

**28.** Порахуйте, скільки повних днів минуло між двома датами.

**29.** Групуйте події за місяцем.

**30.** Чому `Timestamp` не варто брати для часу подій?

### Рівень 4. Перетворення

**31.** Перетворіть рядкові дати `"2026-03-01"` на `Date` у всій колекції.

**32.** Перетворіть ціни: рядки — на `Decimal128`, непридатні — на `null`.

**33.** Що виведе код?

```js
db.t.insertOne({ a: "", b: "false", c: 0 }).acknowledged
db.t.aggregate([{ $project: { _id: 0, a: { $toBool: "$a" }, b: { $toBool: "$b" }, c: { $toBool: "$c" } } }])
```

**34.** Замініть рядковий `userId` на `ObjectId` у замовленнях.

**35.** Побудуйте звіт: які типи трапляються в полі `price` і скільки разів.

**36.** Розберіть дату `"01.03.2026"`.

**37.** Чому `JSON.parse(JSON.stringify(doc))` псує документ? Покажіть на прикладі.

**38.** Знайдіть документи, де `tags` — не масив.

**39.** Перетворіть масив числових рядків `["1", "2"]` на числа.

**40.** Напишіть запит, який знаходить документи з `_id` старшим за 1 січня 2025 року.

### Рівень 5. Практика

**41.** Порівняйте розмір документа з UUID у вигляді рядка й `UUID`.

**42.** Порахуйте податок 20 % на суму 19,99 точно й округліть до копійок.

**43.** Збережіть подію з часом і часовим поясом користувача та виведіть його місцевий час.

**44.** Знайдіть усі поля верхнього рівня, які в різних документах мають різні типи.

**45.** Перевірте, що зберігання ціни в копійках і в `Decimal128` дає однакову суму для 1000 позицій по 0,1.

**46.** Згенеруйте 5 `ObjectId` підряд і перевірте, що вони зростають.

**47.** Порівняйте розмір документа з довгими й короткими назвами полів.

**48.** Згрупуйте продажі за днем у київському часі навколо півночі.

**49.** Імпортуйте JSON, зберігши тип дати й десяткового числа.

**50.** Складіть правила типів для колекції `payments` (сума, валюта, час, ID зовнішньої системи, статус) і обґрунтуйте кожне.

### Відповіді

**1.** Наприклад: `Date`, `ObjectId`, `Decimal128`, `int`/`long` окремо від `double`, `BinData`, `Timestamp`, регулярний вираз.

**2.**

```text
true
[ { a: 'int', b: 'double', c: 'string', d: 'double' } ]
```

`3000000000` не вміщується в 32 біти, і `mongosh` зберігає його як `double`.

**3.** 12 байтів: 4 — секунди створення, 5 — випадкове значення процесу, 3 — лічильник.

**4.** `_id` має тип `ObjectId`, а в запиті рядок. Потрібно `ObjectId("65e1...")`.

**5.** Ціна — `Decimal128`; вік — краще не зберігати, а рахувати з дати народження, інакше `int`; телефон — рядок; дата народження — `Date` (північ UTC) або рядок `YYYY-MM-DD`; прапорець — `bool`.

**6.**

```text
true
[ { _id: 1 }, { _id: 3 } ]
```

**7.** У UTC. Пояс застосовують під час показу.

**8.**

```text
ISODate('2025-12-31T22:00:00.000Z')
```

Північ за +02:00 — це 22:00 попереднього дня за UTC.

**9.** `null` — збережене значення, поле в документі є. Відсутнє поле не займає місця. Фільтр `{ x: null }` знаходить обидва, розрізняють їх `$exists` і `$type`.

**10.** `doc._id.getTimestamp()`, якщо `_id` — `ObjectId`.

**11.**

```text
true
[ { sum: 0.7999999999999999 } ]
```

**12.**

```js
db.t.insertOne({ a: Decimal128("0.1"), b: Decimal128("0.7") }).acknowledged
db.t.aggregate([{ $project: { _id: 0, sum: { $add: ["$a", "$b"] } } }])
```

```text
true
[ { sum: Decimal128('0.8') } ]
```

**13.**

```text
Int32(-2147483648)
```

Число мовчки стало від'ємним: помилка виявиться аж у даних.

**14.**

```js
db.t.insertOne({ _id: Long("1234567890123456789") }).acknowledged
db.t.findOne()
1234567890123456789
```

```text
true
{ _id: Long('1234567890123456789') }
1234567890123456800
```

**15.**

```text
true
[ { d: 2.5, m: 2, i: 2 } ]
```

**16.**

```js
db.t.insertMany([{ _id: 1, age: 5 }, { _id: 2, age: "5" }, { _id: 3 }]).acknowledged
db.t.find({ age: { $not: { $type: "number" } } })
db.t.find({ age: { $exists: true, $not: { $type: "number" } } })
```

```text
true
[ { _id: 2, age: '5' }, { _id: 3 } ]
[ { _id: 2, age: '5' } ]
```

Перший варіант захоплює й документи без поля.

**17.**

```js
db.t.insertOne({ price: Decimal128("0.3") }).acknowledged
db.t.countDocuments({ price: 0.3 })
db.t.countDocuments({ price: Decimal128("0.3") })
```

```text
true
0
1
```

Ні: `double` 0.3 насправді 0.299999999999999988..., а порівняння точне.

**18.** Числа порівнюються за значенням, а не за типом, тож для `distinct`, `$group` та унікального індексу вони однакові.

**19.**

```js
db.t.insertOne({ v: Decimal128("10.125"), w: Decimal128("10.135") }).acknowledged
db.t.aggregate([{ $project: { _id: 0, v: { $round: ["$v", 2] }, w: { $round: ["$w", 2] } } }])
```

```text
true
[ { v: Decimal128('10.12'), w: Decimal128('10.14') } ]
```

`$round` округлює половину до парного («банківське» округлення): 10.125 → 10.12, 10.135 → 10.14.

**20.**

```js
bsonsize({ v: true }) - bsonsize({ v: null })
bsonsize({ v: 1 }) - bsonsize({ v: null })
bsonsize({ v: "yes" }) - bsonsize({ v: null })
```

```text
1
4
8
```

Рядок — 4 байти довжини, символи й нуль наприкінці.

**21.**

```js
db.e.insertMany([{ _id: 1, at: ISODate("2026-02-28T23:59:59Z") }, { _id: 2, at: ISODate("2026-03-01T23:59:59.500Z") }, { _id: 3, at: ISODate("2026-03-02") }]).acknowledged
db.e.find({ at: { $gte: ISODate("2026-03-01"), $lt: ISODate("2026-03-02") } })
```

```text
true
[ { _id: 2, at: ISODate('2026-03-01T23:59:59.500Z') } ]
```

**22.**

```js
db.e.insertMany([{ _id: 1, at: ISODate("2026-02-28T22:30:00Z") }, { _id: 2, at: ISODate("2026-03-01T22:30:00Z") }]).acknowledged
db.e.find({ at: { $gte: ISODate("2026-03-01T00:00:00+02:00"), $lt: ISODate("2026-03-02T00:00:00+02:00") } })
```

```text
true
[ { _id: 1, at: ISODate('2026-02-28T22:30:00.000Z') } ]
```

**23.**

```text
true
2
2
3
```

**24.**

```js
db.t.insertMany(["10", 9, true, null, "9"].map((v, i) => ({ _id: i, v }))).acknowledged
db.t.find().sort({ v: 1 }).toArray().map(d => d.v)
```

```text
true
[ null, 9, '10', '9', true ]
```

`null`, числа, рядки (`"10"` перед `"9"` — посимвольно), булеві.

**25.**

```text
true
1
1
```

Кожен запит бачить лише значення свого типу.

**26.**

```js
db.p.insertMany(["Яна", "ірина", "Єва", "Андрій"].map(name => ({ name }))).acknowledged
db.p.find().sort({ name: 1 }).toArray().map(d => d.name)
db.p.find().sort({ name: 1 }).collation({ locale: "uk" }).toArray().map(d => d.name)
```

```text
true
[ 'Єва', 'Андрій', 'Яна', 'ірина' ]
[ 'Андрій', 'Єва', 'ірина', 'Яна' ]
```

**27.** Порівняння цілого об'єкта вимагає тих самих полів у тому самому порядку. Якщо в базі `{ zip, city }` або є ще поле `street`, збігу немає. Надійно — `{ "address.city": "Lviv", "address.zip": "79000" }`.

**28.**

```js
db.t.insertOne({ a: ISODate("2026-03-01T20:00:00Z"), b: ISODate("2026-03-03T08:00:00Z") }).acknowledged
db.t.aggregate([{ $project: { _id: 0, diff: { $dateDiff: { startDate: "$a", endDate: "$b", unit: "day" } }, full: { $floor: { $divide: [{ $subtract: ["$b", "$a"] }, 86400000] } } } }])
```

```text
true
[ { diff: Long('2'), full: 1 } ]
```

`$dateDiff` рахує перетнуті межі днів (2), а повних діб минула одна.

**29.**

```js
db.e.insertMany([{ at: ISODate("2026-01-05") }, { at: ISODate("2026-01-20") }, { at: ISODate("2026-02-01") }]).acknowledged
db.e.aggregate([
  { $group: { _id: { $dateTrunc: { date: "$at", unit: "month" } }, n: { $sum: 1 } } },
  { $sort: { _id: 1 } }
])
```

```text
true
[
  { _id: ISODate('2026-01-01T00:00:00.000Z'), n: 2 },
  { _id: ISODate('2026-02-01T00:00:00.000Z'), n: 1 }
]
```

**30.** Це внутрішній тип реплікації з точністю до секунди й лічильником; оператори дат, драйвери й TTL-індекси розраховані на `Date`.

**31.**

```js
db.e.insertMany([{ _id: 1, day: "2026-03-01" }, { _id: 2, day: ISODate("2026-03-02") }]).acknowledged
db.e.updateMany({ day: { $type: "string" } }, [{ $set: { day: { $toDate: "$day" } } }]).modifiedCount
db.e.find()
```

```text
true
1
[
  { _id: 1, day: ISODate('2026-03-01T00:00:00.000Z') },
  { _id: 2, day: ISODate('2026-03-02T00:00:00.000Z') }
]
```

**32.**

```js
db.raw.updateMany({ price: { $exists: true } }, [{ $set: { price: { $convert: { input: "$price", to: "decimal", onError: null } } } }]).modifiedCount
db.raw.find({}, { price: 1 })
```

```text
3
[
  { _id: 1, price: Decimal128('19.99') },
  { _id: 2, price: Decimal128('25') },
  { _id: 3, price: null },
  { _id: 4 }
]
```

**33.**

```text
true
[ { a: true, b: true, c: false } ]
```

Будь-який рядок, навіть порожній і `"false"`, перетворюється на `true`.

**34.**

```js
db.orders.insertOne({ _id: 1, userId: "65e1a2b3c4d5e6f708091011" }).acknowledged
db.orders.updateMany({ userId: { $type: "string" } }, [{ $set: { userId: { $toObjectId: "$userId" } } }]).modifiedCount
db.orders.findOne()
```

```text
true
1
{ _id: 1, userId: ObjectId('65e1a2b3c4d5e6f708091011') }
```

**35.**

```js
db.raw.aggregate([{ $group: { _id: { $type: "$price" }, n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }])
```

```text
[
  { _id: 'string', n: 2 },
  { _id: 'int', n: 1 },
  { _id: 'missing', n: 1 }
]
```

**36.**

```js
db.t.insertOne({ d: "01.03.2026" }).acknowledged
db.t.aggregate([{ $project: { _id: 0, d: { $dateFromString: { dateString: "$d", format: "%d.%m.%Y", timezone: "Europe/Kyiv" } } } }])
```

```text
true
[ { d: ISODate('2026-02-28T22:00:00.000Z') } ]
```

**37.**

```js
const doc = { d: new Date(0), m: Decimal128("1.5"), id: ObjectId("65e1a2b3c4d5e6f708091011") }
const copy = JSON.parse(JSON.stringify(doc))
typeof copy.d
copy.m
typeof copy.id
EJSON.parse(EJSON.stringify(doc)).d instanceof Date
```

```text
string
{ '$numberDecimal': '1.5' }
string
true
```

Дата й `ObjectId` стають рядками, `Decimal128` — об'єктом. Для копіювання й передачі беруть `EJSON`.

**38.**

```js
db.t.insertMany([{ _id: 1, tags: ["a"] }, { _id: 2, tags: "a" }, { _id: 3 }]).acknowledged
db.t.find({ tags: { $exists: true, $not: { $type: "array" } } })
```

```text
true
[ { _id: 2, tags: 'a' } ]
```

**39.**

```js
db.t.insertOne({ v: ["1", "2"] }).acknowledged
db.t.aggregate([{ $project: { _id: 0, v: { $map: { input: "$v", in: { $toInt: "$$this" } } } } }])
```

```text
true
[ { v: [ 1, 2 ] } ]
```

**40.** `db.c.find({ _id: { $gte: ObjectId.createFromTime(Date.parse("2025-01-01") / 1000) } })`.

**41.**

```js
const u = UUID("123e4567-e89b-12d3-a456-426614174000")
bsonsize({ _id: u })
bsonsize({ _id: u.toString() })
```

```text
31
32
```

**42.**

```js
db.t.insertOne({ sum: Decimal128("19.99") }).acknowledged
db.t.aggregate([{ $project: { _id: 0, tax: { $round: [{ $multiply: ["$sum", Decimal128("0.2")] }, 2] } } }])
```

```text
true
[ { tax: Decimal128('4.00') } ]
```

**43.**

```js
db.e.insertOne({ at: ISODate("2026-07-01T06:30:00Z"), tz: "Europe/Kyiv" }).acknowledged
db.e.aggregate([{ $project: { _id: 0, local: { $dateToString: { date: "$at", timezone: "$tz", format: "%Y-%m-%d %H:%M" } } } }])
```

```text
true
[ { local: '2026-07-01 09:30' } ]
```

Влітку зміщення +03:00 — його враховує назва поясу, а не фіксоване число.

**44.**

```js
db.t.insertMany([{ _id: 1, a: 1, b: "x" }, { _id: 2, a: "1", b: "y" }, { _id: 3, a: 1.5, b: "z" }]).acknowledged
db.t.aggregate([
  { $project: { f: { $objectToArray: "$$ROOT" } } },
  { $unwind: "$f" },
  { $group: { _id: "$f.k", types: { $addToSet: { $type: "$f.v" } } } },
  { $match: { "types.1": { $exists: true } } },
  { $project: { types: { $sortArray: { input: "$types", sortBy: 1 } } } }
])
```

```text
true
[ { _id: 'a', types: [ 'double', 'int', 'string' ] } ]
```

**45.**

```js
db.t.insertMany(Array.from({ length: 1000 }, () => ({ dbl: 0.1, dec: Decimal128("0.1"), cents: 10 }))).acknowledged
db.t.aggregate([{ $group: { _id: null, dbl: { $sum: "$dbl" }, dec: { $sum: "$dec" }, cents: { $sum: "$cents" } } }])
```

```text
true
[ { _id: null, dbl: 100, dec: Decimal128('100.0'), cents: 10000 } ]
```

`$sum` для `double` компенсує похибку під час додавання, тому тут результат рівний, але окремі множення й додавання в коді такої компенсації не мають.

**46.**

```js
const ids = Array.from({ length: 5 }, () => ObjectId().toString())
ids.every((id, i) => i === 0 || id > ids[i - 1])
```

```text
true
```

**47.**

```js
bsonsize({ customerDeliveryCity: "Lviv", customerDeliveryStreet: "Main" })
bsonsize({ city: "Lviv", street: "Main" })
bsonsize({ delivery: { city: "Lviv", street: "Main" } })
```

```text
69
37
52
```

Вкладений об'єкт усуває повторення префікса й читається краще, ніж скорочення `c`, `s`.

**48.**

```js
db.sales.insertMany([
  { at: ISODate("2026-03-01T21:59:00Z"), sum: 10 },
  { at: ISODate("2026-03-01T22:01:00Z"), sum: 20 },
  { at: ISODate("2026-03-02T10:00:00Z"), sum: 30 }
]).acknowledged
db.sales.aggregate([
  { $group: { _id: { $dateToString: { date: "$at", format: "%Y-%m-%d", timezone: "Europe/Kyiv" } }, sum: { $sum: "$sum" } } },
  { $sort: { _id: 1 } }
])
```

```text
true
[ { _id: '2026-03-01', sum: 10 }, { _id: '2026-03-02', sum: 50 } ]
```

**49.**

```bash
echo '{ "_id": 1, "at": { "$date": "2026-03-01T10:00:00Z" }, "sum": { "$numberDecimal": "19.99" } }' > pay.json
mongoimport --quiet --db shop --collection payments --file pay.json
mongosh --quiet shop --eval 'db.payments.findOne()'
```

```text
{
  _id: 1,
  at: ISODate('2026-03-01T10:00:00.000Z'),
  sum: Decimal128('19.99')
}
```

**50.**

- Сума — `Decimal128`: точні десяткові дроби, можна додавати на сервері.
- Валюта — рядок ISO 4217 (`"UAH"`): суму без валюти не можна трактувати.
- Час — `Date` в UTC: діапазони, `$dateTrunc`, TTL.
- Зовнішній ID — рядок: з ним не рахують, він може мати нулі попереду або не вміститися в 2⁵³.
- Статус — рядок з обмеженого списку, закріпленого валідатором `enum`: читається в даних і легко розширюється.
