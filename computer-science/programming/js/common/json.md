# JSON і серіалізація

Об'єкт у пам'яті — це адреси, прихована форма, посилання по колу. Ні файл, ні мережа такого не приймуть: їм потрібен рядок байтів. **Серіалізація** — перекласти живе в текст, **десеріалізація** — відтворити з тексту. JSON — найпоширеніша мова перекладу, і вона бідніша за JavaScript. Уся тема про одне питання: **що губиться дорогою і чи помітите ви це**.

Пов'язані нотатки: [Object.md](data-structures/Object/Object.md), [розбір дат](date/02-parsing-and-formatting.md), [числа й точність](math/02-floating-point-and-precision.md), [об'єкти й класи](OOP/01-objects-and-classes.md), [помилки](errors.md), [патерн Prototype](../patterns/prototype.md).

---

## 1. Що таке JSON

Текстовий формат із шістьма видами значень: об'єкт, масив, рядок, число, `true` / `false`, `null`. Він схожий на літерали JavaScript, але суворіший:

| | JavaScript | JSON |
|---|---|---|
| Ключі | `{ a: 1 }` | лише `{"a": 1}` |
| Лапки | будь-які | лише подвійні |
| Кома в кінці | можна | ні |
| Пояснення в тексті | можна | ні |
| `undefined`, `NaN`, `Infinity` | є | немає |
| `0x10`, `.5`, `+1`, `01` | є | немає |
| Верхній рівень | — | будь-яке значення, не лише об'єкт |

```js
const valid = (text) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};
for (const t of ['{"a": 1}', "{a: 1}", "{'a': 1}", "[1, 2,]", "NaN", "01", ".5", "-0", "1e3", '"text"', "null", ""]) console.log(t.padEnd(10), valid(t));
```

```text
{"a": 1}   true
{a: 1}     false
{'a': 1}   false
[1, 2,]    false
NaN        false
01         false
.5         false
-0         true
1e3        true
"text"     true
null       true
           false
```

Порожній рядок — **не** JSON. Відповідь сервера без тіла (204) зламає `response.json()`.

## 2. `JSON.stringify`: що з чого вийде

| Значення | У полі об'єкта | У масиві | Саме по собі |
|---|---|---|---|
| `undefined`, функція, символ | поле **зникає** | `null` | `undefined`, не рядок |
| `NaN`, `Infinity` | `null` | `null` | `"null"` |
| `-0` | `0` | `0` | `"0"` |
| `BigInt` | `TypeError` | `TypeError` | `TypeError` |
| `Date` | рядок ISO | так само | так само |
| `Map`, `Set`, `RegExp`, `Error` | `{}` | `{}` | `"{}"` |
| `Uint8Array` | об'єкт `{"0": …}` | так само | так само |
| символьні ключі, неперелічуване, прототип | не потрапляють | | |

```js
console.log(JSON.stringify({ a: undefined, b: () => 1, c: NaN, d: -0, e: new Date(0), f: new Map([[1, 2]]), g: new Uint8Array(2) }));
console.log(JSON.stringify([undefined, () => 1, Symbol("s")]), JSON.stringify(undefined));
try {
  JSON.stringify({ id: 1n });
} catch (e) {
  console.log(e.message);
}
```

```text
{"c":null,"d":0,"e":"1970-01-01T00:00:00.000Z","f":{},"g":{"0":0,"1":0}}
[null,null,null] undefined
Do not know how to serialize a BigInt
```

Майже все губиться **мовчки**. Помилку дають лише `BigInt` і коло:

```js
const user = { name: "Ann" };
user.self = user;
try {
  JSON.stringify(user);
} catch (e) {
  console.log(e.message.split("\n")[0]);
}
const shared = { x: 1 };
const back = JSON.parse(JSON.stringify({ a: shared, b: shared }));
console.log(back.a === back.b);
```

```text
Converting circular structure to JSON
false
```

Спільний об'єкт не помилка, але після повернення це вже **два** окремі.

### Другий і третій аргументи

```js
const user = { id: 1, name: "Ann", password: "x", tags: ["a"] };
console.log(JSON.stringify(user, ["id", "name"]));
console.log(JSON.stringify(user, (key, value) => (key === "password" ? undefined : value)));
console.log(JSON.stringify({ a: [1, { b: 2 }] }, null, 2));
```

```text
{"id":1,"name":"Ann"}
{"id":1,"name":"Ann","tags":["a"]}
{
  "a": [
    1,
    {
      "b": 2
    }
  ]
}
```

- **Масив** — які ключі лишити, на **всіх** рівнях.
- **Функція** (`replacer`) — що записати замість кожного значення. Перший виклик — з порожнім ключем і всім об'єктом.
- **Відступ** — число пробілів (до 10) або рядок.

## 3. `toJSON`: об'єкт вирішує сам

Якщо у значення є метод `toJSON`, записують те, що він поверне.

```js
class Money {
  constructor(cents, currency) {
    this.cents = cents;
    this.currency = currency;
  }
  toJSON() { return { amount: (this.cents / 100).toFixed(2), currency: this.currency }; }
}
console.log(JSON.stringify({ price: new Money(1250, "UAH") }));
const seen = [];
JSON.stringify({ when: new Date(0) }, function (key, value) {
  if (key) seen.push([typeof value, this[key] instanceof Date]);
  return value;
});
console.log(seen);
```

```text
{"price":{"amount":"12.50","currency":"UAH"}}
[ [ 'string', true ] ]
```

Порядок важливий: **спершу** `toJSON`, **потім** `replacer`. Тому `replacer` бачить дату вже рядком, а справжній об'єкт дістає через `this[key]` (отже, потрібна `function`, а не стрілка).

## 4. `JSON.parse` і `reviver`

`reviver` викликають для кожного значення **знизу вгору**: спершу вкладені, наприкінці корінь із ключем `""`. Повернули `undefined` — поле видалено.

```js
const order = [];
JSON.parse('{"a": {"b": 1}, "c": [2]}', (key, value) => {
  order.push(key || "(root)");
  return value;
});
console.log(order.join(" "));
const data = JSON.parse('{"title": "2026", "createdAt": "2026-03-01T10:00:00.000Z"}', (key, value) => (key.endsWith("At") ? new Date(value) : value));
console.log(data.createdAt.getUTCMonth(), data.title);
```

```text
b a 0 c (root)
2 2026
```

Дати впізнавайте **за ключем або схемою**, а не «схоже на дату»: чийсь заголовок `"2026-03-01"` не має стати об'єктом.

### Числа, що не влазять

```js
const text = '{"id": 9007199254740993}';
console.log(JSON.parse(text).id);
const exact = JSON.parse(text, (key, value, { source }) => (key === "id" ? BigInt(source) : value));
console.log(exact.id);
console.log(JSON.stringify(exact, (key, value) => (typeof value === "bigint" ? JSON.rawJSON(value.toString()) : value)));
```

```text
9007199254740992
9007199254740993n
{"id":9007199254740993}
```

Перший рядок тихо змінив номер. Третій аргумент `reviver` дає **вихідний текст**, а `JSON.rawJSON` записує число без перетворень. Старіше й надійніше для всіх мов рішення — передавати великі номери **рядками**.

## 5. Зберегти більше: домовленості про типи

JSON не знає `Map` чи `Date`, тож позначку додають самі. Позначка мусить бути однозначною:

```js
const encode = (value) =>
  JSON.stringify(value, function (key, v) {
    const raw = this[key];
    if (raw instanceof Date) return { $type: "date", value: raw.getTime() };
    if (raw instanceof Map) return { $type: "map", value: [...raw] };
    if (raw instanceof Set) return { $type: "set", value: [...raw] };
    if (typeof raw === "bigint") return { $type: "bigint", value: String(raw) };
    return v;
  });
const revive = { date: (v) => new Date(v), map: (v) => new Map(v), set: (v) => new Set(v), bigint: (v) => BigInt(v) };
const decode = (text) => JSON.parse(text, (key, v) => (v && Object.hasOwn(revive, v.$type ?? "") ? revive[v.$type](v.value) : v));
const source = { at: new Date(0), scores: new Map([["Ann", new Set([1, 2])]]), big: 5n };
console.log(encode(source));
console.log(decode(encode(source)));
```

```text
{"at":{"$type":"date","value":0},"scores":{"$type":"map","value":[["Ann",{"$type":"set","value":[1,2]}]]},"big":{"$type":"bigint","value":"5"}}
{
  at: 1970-01-01T00:00:00.000Z,
  scores: Map(1) { 'Ann' => Set(2) { 1, 2 } },
  big: 5n
}
```

Працює і вкладено, бо `reviver` іде знизу вгору. Готові бібліотеки (`superjson`, `devalue`) роблять саме це, ще й зберігають кола.

Для класів краще явна пара: `toJSON()` і `static fromJSON(data)`. Другий метод одразу **перевіряє** дані.

## 6. Чужий JSON — не ваш тип

`JSON.parse` каже лише, що текст правильний. Чи є там потрібні поля — ні. У TypeScript він повертає `any`, і `as User` нічого не перевіряє.

```js
const parseUser = (text) => {
  let data;
  try {
    data = JSON.parse(text);
  } catch (cause) {
    return { ok: false, errors: [`not JSON: ${cause.message}`] };
  }
  const errors = [];
  if (Object(data) !== data || Array.isArray(data)) return { ok: false, errors: ["expected an object"] };
  if (typeof data.name !== "string" || !data.name) errors.push("name: expected a non-empty string");
  if (!Number.isInteger(data.age) || data.age < 0) errors.push("age: expected a non-negative integer");
  return errors.length ? { ok: false, errors } : { ok: true, value: { name: data.name, age: data.age } };
};
for (const t of ['{"name":"Ann","age":30,"isAdmin":true}', '{"name":"","age":"30"}', "null", "{"]) console.log(parseUser(t));
```

```text
{ ok: true, value: { name: 'Ann', age: 30 } }
{
  ok: false,
  errors: [
    'name: expected a non-empty string',
    'age: expected a non-negative integer'
  ]
}
{ ok: false, errors: [ 'expected an object' ] }
{
  ok: false,
  errors: [
    "not JSON: Expected property name or '}' in JSON at position 1 (line 1 column 2)"
  ]
}
```

Зверніть увагу: повернуто **новий** об'єкт лише з відомими полями. Зайве `isAdmin` не пройшло. Коли форм багато, беруть бібліотеку схем (Zod, Valibot) або JSON Schema.

**Що ще небезпечне:**

- `eval(text)` замість `JSON.parse` виконає чужий код.
- Ключ `__proto__` у даних плюс злиття об'єктів — [забруднення прототипу](prototypal-inheritance.md).
- Дуже великий або глибокий текст: обмежуйте розмір тіла запиту до розбору.
- JSON усередині HTML:

```js
const data = { note: "</script><script>alert(1)</script>" };
const safe = JSON.stringify(data).replace(/</g, "\\u003c");
console.log(safe);
console.log(JSON.parse(safe).note === data.note);
```

```text
{"note":"\u003c/script>\u003cscript>alert(1)\u003c/script>"}
true
```

Браузер закрив би `<script>` на першому `</script>` у рядку. `\u003c` — той самий символ для JSON, але не для розбирача HTML.

## 7. Порівняти, підписати, знайти в кеші

Порядок ключів у тексті — порядок їх створення. Однакові за змістом об'єкти дають різний текст:

```js
console.log(JSON.stringify({ a: 1, b: 2 }) === JSON.stringify({ b: 2, a: 1 }));
const stable = (value) =>
  JSON.stringify(value, (_, v) =>
    Object(v) === v && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
console.log(stable({ b: { d: 1, c: 2 }, a: 1 }), stable({ a: 1, b: { c: 2, d: 1 } }));
```

```text
false
{"a":1,"b":{"c":2,"d":1}} {"a":1,"b":{"c":2,"d":1}}
```

Для цифрового підпису домовляються про канонічний запис (RFC 8785) або підписують **ті самі байти**, що надіслали: перевіряти вебхук треба за сирим тілом, а не за `JSON.stringify(req.body)`.

## 8. Копія об'єкта

| Спосіб | `Date`, `Map`, `Set` | Коло | Функції | Прототип |
|---|---|---|---|---|
| `{ ...o }` | те саме посилання | так | так | губить |
| `JSON.parse(JSON.stringify(o))` | псує | падає | губить | губить |
| `structuredClone(o)` | зберігає | зберігає | **помилка** | губить |

```js
const o = { at: new Date(0), set: new Set([1]), none: undefined, n: NaN };
o.self = o;
const copy = structuredClone(o);
console.log(copy.at instanceof Date, copy.set.has(1), "none" in copy, copy.n, copy.self === copy);
try {
  structuredClone({ f() {} });
} catch (e) {
  console.log(e.name);
}
```

```text
true true true NaN true
DataCloneError
```

`structuredClone` — той самий алгоритм, що передає дані у воркер і `IndexedDB`. Для глибокої копії беруть його. Але спершу спитайте, чи потрібна глибока: часто досить скопіювати [лише шлях до зміненого](functions/04%20Чисті%20функції%20і%20побічні%20дії.md).

## 9. Великі дані

`JSON.parse` і `stringify` **синхронні**: текст на сто мегабайтів зупинить сторінку чи сервер і займе в пам'яті в кілька разів більше.

**NDJSON** (JSON Lines) — по одному значенню в рядку. Його читають частинами, дописують у кінець, а зіпсований рядок не псує решти:

```js
async function* readLines(chunks) {
  let rest = "";
  for await (const chunk of chunks) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop();
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
  }
  if (rest.trim()) yield JSON.parse(rest);
}
async function* source() {
  yield '{"id":1}\n{"i';
  yield 'd":2}\n{"id":3}';
}
for await (const row of readLines(source())) console.log(row);
```

```text
{ id: 1 }
{ id: 2 }
{ id: 3 }
```

У мережі той самий підхід називають потоковою відповіддю. Для одного величезного масиву є потокові розбирачі, що віддають елементи по одному.

## 10. Проєктувати JSON для API

- **Дата** — рядок ISO з поясом: `"2026-03-01T10:00:00Z"`. День народження — `"2000-05-17"`, без часу.
- **Гроші** — цілі копійки або рядок `"12.50"`, поруч валюта. Не дробове число.
- **Великі номери** — рядком.
- **Немає значення.** `null` — «відомо, що порожньо». Відсутнє поле — «не сказано». Для часткової зміни (`PATCH`) це різні команди: очистити й не чіпати. `undefined` не передати.
- **Верхній рівень — об'єкт**, а не масив: `{ "items": […], "next": "…" }`. Нове поле не зламає клієнтів.
- **Додавати поля можна, міняти зміст — ні.** Читач має ігнорувати невідоме.
- Назви в одному стилі. Переклад `snake_case` у `camelCase` — на межі, в одному місці.

## 11. Споріднені формати

| Формат | Коли |
|---|---|
| JSON5, JSONC | налаштування для людей: дозволено пояснення й коми. `tsconfig.json` — JSONC, тому `JSON.parse` на ньому падає |
| YAML | налаштування; відступи значущі, `no` в старих версіях — це `false` |
| NDJSON | журнали, потоки |
| MessagePack, CBOR | двійковий JSON: компактніший, має байти |
| Protocol Buffers | схема обов'язкова, найкомпактніший, людині не прочитати |
| CSV | таблиці; типів немає зовсім |

Перш ніж змінювати формат заради розміру, увімкніть стиснення: повторювані ключі JSON стискаються чудово.

## 12. Написати власний `stringify`

Правила вміщуються у двадцять рядків:

```js
const stringify = (value, stack = []) => {
  if (typeof value?.toJSON === "function") value = value.toJSON();
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "bigint") throw new TypeError("BigInt is not serializable");
  if (typeof value !== "object") return undefined;
  if (stack.includes(value)) throw new TypeError("circular structure");
  const next = [...stack, value];
  if (Array.isArray(value)) return `[${value.map((v) => stringify(v, next) ?? "null").join(",")}]`;
  const parts = [];
  for (const [k, v] of Object.entries(value)) {
    const text = stringify(v, next);
    if (text !== undefined) parts.push(`${JSON.stringify(k)}:${text}`);
  }
  return `{${parts.join(",")}}`;
};
const samples = [{ a: [1, undefined, { b: null }], c: undefined, d: "q\"", e: new Date(0) }, [NaN, -0], "x", new Map(), true];
console.log(samples.every((s) => stringify(s) === JSON.stringify(s)));
```

```text
true
```

`stack`, а не «усі бачені»: однаковий об'єкт у двох гілках дозволено, заборонено лише зустріти **предка**.

## Ключовий приклад: зберегти кошик у `localStorage`

У кошику `Map` товарів і дата. Після перезавантаження `cart.items.get` — «не функція».

**Спосіб 1. Перекласти руками.** Прості дані в сховищі, багаті — у програмі:

```js
const toData = ({ items, updated }) => ({ v: 1, items: [...items], updated: updated.toISOString() });
const fromData = (d) => ({ items: new Map(d.items), updated: new Date(d.updated) });
const text = JSON.stringify(toData({ items: new Map([["tea", 2]]), updated: new Date(0) }));
console.log(text);
console.log(fromData(JSON.parse(text)).items.get("tea"));
```

```text
{"v":1,"items":[["tea",2]],"updated":"1970-01-01T00:00:00.000Z"}
2
```

**Спосіб 2. Загальний кодувальник** із розділу 5. Не треба описувати кожне поле, зате формат знає лише ваша програма.

**Спосіб 3. Обрати інше сховище.** `IndexedDB` зберігає `Map` і `Date` сам, бо користується `structuredClone`.

І в усіх трьох: дані з минулої версії програми — **чужі**. Поле `v`, перевірка й запасний варіант:

```js
const load = (text) => {
  const empty = { items: new Map() };
  try {
    const d = JSON.parse(text ?? "null");
    if (d?.v !== 1 || !Array.isArray(d.items)) return empty;
    return { items: new Map(d.items) };
  } catch {
    return empty;
  }
};
console.log([null, "{oops", '{"v":0}', '{"v":1,"items":[["tea",2]]}'].map((t) => load(t).items.size));
```

```text
[ 0, 0, 0, 1 ]
```

**Урок:** серіалізація — це договір між програмою сьогодні й програмою завтра. Опишіть його явно.

## Кілька способів зрозуміти

- **Факс.** Він передасть літери, але не папір, колір чи скріпку. Отримали аркуш — тепер це інший аркуш.
- **Пакування.** Меблі розбирають на дошки (`toJSON`), везуть і збирають за інструкцією (`fromJSON`). Без інструкції лишаться дошки.
- **Перекладач із малим словником.** Шість слів. Чого не знає — пропускає мовчки, і це гірше за помилку.

## Передбачте

```js
const a = { x: undefined, y: [undefined], z: new Date(NaN) };
const text = JSON.stringify(a);
console.log(text, Object.keys(JSON.parse(text)));
```

```text
{"y":[null],"z":null} [ 'y', 'z' ]
```

*Міркування:* `undefined` у полі зникає, у масиві стає `null` (бо місця не можна зсунути). `toJSON` недійсної дати повертає `null`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `JSON.parse(undefined)` | `SyntaxError` | перевірити або `?? "null"` |
| `JSON.stringify(error)` | `{}` | дістати поля |
| Копія через JSON | псує дати, губить `undefined` | `structuredClone` |
| `stringify` для порівняння | залежить від порядку | сортувати ключі |
| `Map` у відповіді | `{}` | `Object.fromEntries`, `[...map]` |
| Великий `id` числом | інший номер | рядок |
| `as User` після `parse` | жодної перевірки | схема |
| Двічі `stringify` | рядок у рядку | один раз на межі |
| `response.json()` на 204 | `SyntaxError` | перевірити статус |

## Шпаргалка

| Треба | Запис |
|---|---|
| Гарний вигляд | `JSON.stringify(o, null, 2)` |
| Лише ці ключі | `JSON.stringify(o, ["a", "b"])` |
| Сховати поле | `replacer` → `undefined` |
| Свій вигляд класу | `toJSON()` |
| Відновити типи | `JSON.parse(t, reviver)` |
| Точне число | третій аргумент `reviver`, `JSON.rawJSON` |
| Глибока копія | `structuredClone(o)` |

## Задачі для закріплення

### Рівень 1. Що вийде

**1.** Що виведе код?

```js
console.log(JSON.stringify({ a: undefined, b: null, c: () => 1, d: NaN }));
```

**2.** Що виведе код?

```js
console.log(JSON.stringify([undefined, null, () => 1, Infinity, -0]));
```

**3.** Що виведе код?

```js
console.log(JSON.stringify("a"), JSON.stringify(null), JSON.stringify(undefined), typeof JSON.stringify(undefined));
```

**4.** Що виведе код?

```js
console.log(JSON.stringify({ m: new Map([[1, 2]]), s: new Set([1]), r: /a/, e: new Error("x") }));
```

**5.** Що з цього правильний JSON: `{}`, `{a:1}`, `[1,]`, `"a"`, `'a'`, `null`, `undefined`, `1.0`?

**6.** Що виведе код?

```js
class A { x = 1; #y = 2; get z() { return 3; } }
console.log(JSON.stringify(new A()));
```

**7.** Що виведе код?

```js
console.log(JSON.stringify({ get z() { return 3; } }), JSON.stringify(Object.create({ a: 1 })));
```

**8.** Що виведе код?

```js
console.log(JSON.parse("[1, 2]").length, JSON.parse('"5"') + 1, JSON.parse(" 5 ") + 1);
```

**9.** Чому `JSON.parse("")` падає, а `JSON.parse("null")` ні?

### Рівень 2. `replacer`, `reviver`, `toJSON`

**10.** Що виведе код?

```js
const o = { a: 1, b: { a: 2, c: 3 } };
console.log(JSON.stringify(o, ["a"]), JSON.stringify(o, ["b", "a"]));
```

**11.** Що виведе код?

```js
console.log(JSON.stringify({ a: 1, b: "x" }, (k, v) => (typeof v === "number" ? v * 2 : v)));
```

**12.** Що виведе код?

```js
console.log(JSON.stringify({ a: 1 }, (k, v) => (k === "" ? { wrapped: v } : v)));
```

**13.** Що виведе код?

```js
const o = { toJSON: () => ({ b: 1, toJSON: () => "deep" }) };
console.log(JSON.stringify(o));
```

**14.** Що виведе код?

```js
console.log(JSON.parse('{"a":1,"b":{"c":2}}', (k, v) => (k === "c" ? undefined : v)));
```

**15.** Чому стрілка не годиться для `replacer`, якому потрібна справжня `Date`?

**16.** Що виведе код?

```js
const o = { key: { toJSON: (k) => `key is ${k}` } };
console.log(JSON.stringify([o.key]), JSON.stringify(o), JSON.stringify(o.key));
```

**17.** Що виведе код?

```js
console.log(JSON.stringify([1, [2]], null, "--"));
```

**18.** Чому `reviver`, що перетворює на дату все, схоже на ISO, небезпечний?

### Рівень 3. Межа і безпека

**19.** Що виведе код?

```js
console.log(JSON.parse("12345678901234567890"), JSON.parse("0.1") + JSON.parse("0.2"));
```

**20.** Що виведе код?

```js
const o = JSON.parse('{"a":1,"a":2}');
console.log(o);
```

**21.** Чому підпис вебхука перевіряють за сирим тілом?

**22.** Сервер віддав `{"error": "…"}` зі статусом 500, а код робить `await r.json()` і читає `data.items.length`. Що сталося?

**23.** Чому `<script>const data = ${JSON.stringify(x)}</script>` небезпечно?

**24.** Чим `null` відрізняється від відсутнього поля у `PATCH`?

**25.** Що виведе код?

```js
const data = JSON.parse('{"name":"Ann","role":"admin"}');
const { name } = data;
const update = { ...{ name: "old", role: "user" }, ...{ name } };
console.log(update);
```

**26.** Чому дані зі свого ж `localStorage` треба перевіряти?

### Рівень 4. Написати

**27.** `safeParse(text, fallback)`.

**28.** Приховати секрети на будь-якій глибині перед записом у журнал.

**29.** Серіалізувати з колами: замість предка записати мітку.

**30.** Клас із `toJSON` і `fromJSON`, що перевіряє дані.

**31.** Перекласти ключі зі `snake_case` у `camelCase` під час розбору.

**32.** Глибоке порівняння двох JSON-значень без перетворення на текст.

**33.** Записати масив як NDJSON і прочитати, пропускаючи зіпсовані рядки.

**34.** Міграція збережених даних між версіями.

**35.** Порахувати розмір JSON у байтах.

**36.** Витягти значення за шляхом (`/a/0/b`) — спрощений JSON Pointer.

### Рівень 5. Глибше

**37.** Що виведе код?

```js
const o = { b: 1, 2: "x", a: 3, 1: "y" };
console.log(JSON.stringify(o), JSON.stringify(JSON.parse(JSON.stringify(o))));
```

**38.** Що виведе код?

```js
console.log(JSON.stringify("\ud800"), JSON.stringify("\t\u0007/"));
```

**39.** Що виведе код?

```js
const source = '{"n": 1.0}';
JSON.parse(source, (k, v, c) => {
  if (k === "n") console.log(v, c.source);
  return v;
});
```

**40.** Чому `structuredClone` не копіює функцій, а кидає помилку?

**41.** Що виведе код?

```js
class P { constructor() { this.x = 1; } hi() {} }
const c = structuredClone(new P());
console.log(c instanceof P, c, typeof c.hi);
```

**42.** Чому JSON-відповідь з `BigInt` не можна «просто полагодити» через `BigInt.prototype.toJSON`?

**43.** Чому один JSON на 200 МБ гірший за 200 000 рядків NDJSON?

**44.** Чи завжди `JSON.parse(JSON.stringify(x))` дорівнює `x` для «чистих» даних?

**45.** Навіщо в API загортати масив в об'єкт?

**46.** Що виведе код?

```js
const list = [1, 2];
list.note = "x";
console.log(JSON.stringify(list), JSON.stringify(Object.assign(() => {}, { a: 1 })));
```

**47.** Що виведе код?

```js
const d = new Date(0);
const back = JSON.parse(JSON.stringify({ d }));
console.log(typeof back.d, new Date(back.d).getTime() === d.getTime());
```

**48.** Коли варто залишити JSON і не переходити на двійковий формат?

**49.** Що виведе код?

```js
const o = JSON.parse('{"__proto__": {"admin": true}}');
console.log(Object.keys(o), o.admin, Object.assign({}, o).admin);
```

**50.** Що виведе код?

```js
const text = JSON.stringify(JSON.stringify({ a: 1 }));
console.log(text, typeof JSON.parse(text), JSON.parse(JSON.parse(text)).a);
```

### Відповіді

1. `{"b":null,"d":null}`

2. `[null,null,null,null,0]`

3. `"a" null undefined undefined` — останнє — справжнє `undefined`, а не текст.

4. `{"m":{},"s":{},"r":{},"e":{}}` — у них немає власних перелічуваних властивостей.

5. `{}`, `"a"`, `null`, `1.0`.

6. `{"x":1}` — приватного не видно, а гетер лежить у прототипі.

7. `{"z":3} {}` — власний гетер обчислено, успадковане пропущено.

8. `2 51 6`

9. Порожній текст не містить жодного значення, а `null` — значення.

10. `{"a":1} {"b":{"a":2},"a":1}` — список діє на всіх рівнях і задає порядок.

11. `{"a":2,"b":"x"}`

12. `{"wrapped":{"a":1}}` — корінь приходить із порожнім ключем.

13. `{"b":1}` — `toJSON` кличуть раз на значення; результат обходять як звичайний об'єкт, де функція зникає.

14. `{ a: 1, b: {} }`

15. Дату вже перетворив `toJSON`. Оригінал лежить у `this[key]`, а стрілка не має власного `this`.

16. `["key is 0"] {"key":"key is key"} "key is "` — `toJSON` отримує ключ, під яким лежить.

17. Вивід:

   ```text
   [
   --1,
   --[
   ----2
   --]
   ]
   ```

18. Користувацький текст такого вигляду теж стане датою, і код, що чекає рядка, впаде.

19. `12345678901234567000 0.30000000000000004` — JSON дозволяє будь-які цифри, але розбір дає звичайне число з його точністю.

20. `{ a: 2 }` — повторний ключ мовчки перемагає. Інша програма могла взяти перший, і на такій різниці будують атаки.

21. `JSON.stringify(JSON.parse(body))` може змінити пробіли, порядок, запис чисел, і байти не збіжаться.

22. `fetch` не кидає на 500. `items` немає, і впало далеко від причини. Спершу `if (!r.ok)`, потім перевірка форми.

23. Текст `</script>` усередині рядка закриє тег. Замінити `<` на `\u003c`.

24. `null` — очистити, відсутнє — не чіпати.

25. `{ name: 'Ann', role: 'user' }` — беремо лише дозволені поля, тож `role` від клієнта не пройшла.

26. Їх могла записати стара версія, інша вкладка, розширення або сам користувач.

27. Один з розв'язків:

   ```js
   const safeParse = (text, fallback = null) => {
     try {
       return JSON.parse(text);
     } catch {
       return fallback;
     }
   };
   console.log(safeParse("[1]"), safeParse("{", []), safeParse(undefined, {}));
   ```

   ```text
   [ 1 ] [] {}
   ```

28. Один з розв'язків:

   ```js
   const redact = (value, secret = /password|token|secret/i) => JSON.stringify(value, (k, v) => (secret.test(k) ? "***" : v));
   console.log(redact({ user: { name: "Ann", Password: "x" }, accessToken: "t" }));
   ```

   ```text
   {"user":{"name":"Ann","Password":"***"},"accessToken":"***"}
   ```

29. Один з розв'язків:

   ```js
   const safeStringify = (value) => {
     const stack = [];
     return JSON.stringify(value, function (key, v) {
       while (stack.length && stack.at(-1) !== this) stack.pop();
       if (Object(v) !== v) return v;
       if (stack.includes(v)) return "[Circular]";
       stack.push(v);
       return v;
     });
   };
   const shared = { x: 1 };
   const o = { a: shared, b: shared };
   o.self = o;
   console.log(safeStringify(o));
   ```

   ```text
   {"a":{"x":1},"b":{"x":1},"self":"[Circular]"}
   ```
   Спільний `shared` записано двічі: він не предок самому собі.

30. Один з розв'язків:

   ```js
   class Task {
     constructor(title, due) {
       this.title = title;
       this.due = due;
     }
     toJSON() { return { title: this.title, due: this.due.toISOString() }; }
     static fromJSON({ title, due }) {
       const date = new Date(due);
       if (typeof title !== "string" || Number.isNaN(date.getTime())) throw new TypeError("invalid task");
       return new Task(title, date);
     }
   }
   const copy = Task.fromJSON(JSON.parse(JSON.stringify(new Task("read", new Date(0)))));
   console.log(copy instanceof Task, copy.due.getUTCFullYear());
   ```

   ```text
   true 1970
   ```

31. Один з розв'язків:

   ```js
   const camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
   const parseCamel = (text) =>
     JSON.parse(text, (_, v) => (Object(v) === v && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [camel(k), x])) : v));
   console.log(parseCamel('{"user_name":"Ann","home_address":{"zip_code":1}}'));
   ```

   ```text
   { userName: 'Ann', homeAddress: { zipCode: 1 } }
   ```

32. Один з розв'язків:

   ```js
   const equal = (a, b) => {
     if (a === b) return true;
     if (Object(a) !== a || Object(b) !== b || Array.isArray(a) !== Array.isArray(b)) return false;
     const keys = Object.keys(a);
     return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]));
   };
   console.log(equal({ a: [1, { b: 2 }], c: null }, { c: null, a: [1, { b: 2 }] }), equal([], {}), equal({ a: undefined }, {}));
   ```

   ```text
   true false false
   ```

33. Один з розв'язків:

   ```js
   const toLines = (list) => list.map((x) => `${JSON.stringify(x)}\n`).join("");
   const fromLines = (text) =>
     text.split("\n").filter(Boolean).flatMap((line) => {
       try {
         return [JSON.parse(line)];
       } catch {
         return [];
       }
     });
   console.log(fromLines(`${toLines([{ id: 1 }, { id: 2 }])}{"id":`));
   ```

   ```text
   [ { id: 1 }, { id: 2 } ]
   ```

34. Один з розв'язків:

   ```js
   const steps = {
     1: (d) => ({ v: 2, items: d.items.map((name) => ({ name, count: 1 })) }),
     2: (d) => ({ ...d, v: 3, currency: "UAH" }),
   };
   const migrate = (d) => {
     let data = d;
     while (steps[data.v]) data = steps[data.v](data);
     return data;
   };
   console.log(migrate({ v: 1, items: ["tea"] }));
   ```

   ```text
   { v: 3, items: [ { name: 'tea', count: 1 } ], currency: 'UAH' }
   ```

35. Один з розв'язків:

   ```js
   const size = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
   console.log(size("abc"), size("їжа"), JSON.stringify("їжа").length);
   ```

   ```text
   5 8 5
   ```
   Мережа рахує байти UTF-8, а `length` — одиниці UTF-16.

36. Один з розв'язків:

   ```js
   const at = (value, pointer) =>
     pointer.split("/").slice(1).reduce((v, key) => (Object(v) === v && Object.hasOwn(v, key) ? v[key] : undefined), value);
   const d = { a: [{ b: 5 }] };
   console.log(at(d, "/a/0/b"), at(d, "/a/1/b"), at(d, "/constructor"), at(d, ""));
   ```

   ```text
   5 undefined undefined { a: [ { b: 5 } ] }
   ```

37. `{"1":"y","2":"x","b":1,"a":3} {"1":"y","2":"x","b":1,"a":3}` — цілі ключі завжди йдуть першими за зростанням, решта — за порядком створення.

38. `"\ud800" "\t\u0007/"` — самотню половинку сурогатної пари записано кодом, щоб текст лишився правильним UTF-8. Скісну риску не екранують.

39. `1 1.0` — для JavaScript `1.0` і `1` — те саме, а вихідний текст зберігає різницю.

40. Функція — це код і оточення, яких не перенести в інший контекст. Гучна помилка краща за тиху втрату.

41. `false { x: 1 } undefined`

42. Можна, але це зміна чужого прототипу для всієї програми, і рядок замість числа здивує клієнта. Краще явний `replacer` або рядок у договорі.

43. Розбір цілого тексту блокує потік і тримає в пам'яті текст та об'єкти водночас. Рядки обробляють по одному, і помилка псує лише свій рядок.

44. Для об'єктів, масивів, рядків, скінченних чисел, логічних і `null` — так, крім `-0` і ключа `__proto__` в подальших злиттях. Спільні посилання розпадуться на копії.

45. Щоб згодом додати `next`, `total` чи `errors`, не змінюючи форми верхнього рівня.

46. `[1,2] undefined` — у масиві беруть лише елементи, а функцію пропускають навіть із полями.

47. `string true` — дату перетворено на рядок, але момент часу не втрачено.

48. Коли його читають люди, браузери й різні мови, а стиснення вже ввімкнено. Двійковий виправданий на внутрішніх гарячих шляхах, де виміряно виграш.

49. `[ '__proto__' ] undefined true` — `JSON.parse` створив звичайне власне поле, і воно нешкідливе. Але `Object.assign` **присвоює**, тож викликає сетер і міняє прототип копії.

50. `"{\"a\":1}" string 1` — дані закодовано двічі: перший розбір дає рядок. Шукайте зайвий `stringify` на межі.
