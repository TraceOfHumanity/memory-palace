# String — незмінна послідовність кодів UTF-16

Рядок — найчастіша структура даних у будь-якій програмі: імена, URL, JSON, HTML, повідомлення, ключі. У JavaScript рядок — **примітив**: незмінна послідовність 16-бітних кодових одиниць UTF-16. З цього визначення випливає все важливе: чому `"😀".length === 2`, чому рядок не можна змінити «на місці», чому розвернути рядок через `split("")` небезпечно і чому порівняння рядків «за алфавітом» потребує `Intl`. Ця нотатка розбирає рядок як структуру даних: представлення, операції, їхню складність і пастки Unicode.

Пов'язані нотатки: [Intl](../../intl.md), [Array.md](../Array/Array.md), [TypedArray.md](../Array/TypedArray.md), [05-javascript-api.md](../../../../regex/05-javascript-api.md), [type-coercion.md](../../type-coercion.md), [06.3-string-concatenation.md](../../../performance/06.3-string-concatenation.md), [Symbol.md](../Symbol/Symbol.md).

## 1. Примітив і обгортка

`typeof "abc"` — `"string"`. Методи на кшталт `"abc".toUpperCase()` працюють, бо при зверненні до властивості рушій тимчасово «загортає» примітив в об'єкт `String` (autoboxing), викликає метод з `String.prototype` і викидає обгортку. Записати властивість у примітив не можна: вона потрапляє в тимчасову обгортку й зникає (а в суворому режимі — `TypeError`).

```js
const s = "hello";
console.log(typeof s, typeof new String(s), typeof String(42));
console.log(s.toUpperCase(), Object.getPrototypeOf(s) === String.prototype);
console.log(new String("a") === new String("a"), "a" === "a", new String("a") == "a");
try {
  s.custom = 1;
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ string object string
▶ HELLO true
▶ false true true
▶ TypeError Cannot create property 'custom' on string 'hello'
```

`new String(...)` створює об'єкт, а не рядок: він truthy навіть для `""`, порівнюється за посиланням і майже ніколи не потрібен. `String(value)` без `new` — перетворення на рядок.

## 2. Незмінність

Жоден метод не змінює рядок — кожен повертає новий. Запис за індексом мовчки ігнорується (у суворому режимі модулів — `TypeError`).

```js
const word = "cat";
const upper = word.toUpperCase();
console.log(word, upper);
try {
  word[0] = "b";
} catch (e) {
  console.log(e.name);
}
let built = word;
built += "s";
console.log(word, built);
```

```text
▶ cat CAT
▶ TypeError
▶ cat cats
```

`built += "s"` не змінює рядок `"cat"` — воно створює новий рядок і переприв'язує змінну. Незмінність робить рядки безпечними як ключі `Map`, `Set` і об'єктів, дозволяє рушію ділити їх між змінними без копіювання й інтернувати (тримати одну копію однакових літералів).

## 3. Як рядок зберігається: UTF-16

`length` — це кількість **кодових одиниць** UTF-16, а не символів. Символи з кодом до `U+FFFF` (Basic Multilingual Plane: латиниця, кирилиця, більшість ієрогліфів) займають одну одиницю. Решта (емодзі, рідкісні ієрогліфи, математичні символи) — **сурогатну пару**: дві одиниці з діапазонів `D800–DBFF` і `DC00–DFFF`.

```js
const text = "Ї😀";
console.log(text.length);
console.log(text.charCodeAt(0).toString(16), text.charCodeAt(1).toString(16), text.charCodeAt(2).toString(16));
console.log(text.codePointAt(1).toString(16), text.codePointAt(2).toString(16));
console.log([...text], text.split(""));
console.log(String.fromCodePoint(0x1f600), String.fromCharCode(0xd83d, 0xde00), "\u{1F600}" === "\uD83D\uDE00");
```

```text
▶ 3
▶ 407 d83d de00
▶ 1f600 de00
▶ [ 'Ї', '😀' ] [ 'Ї', '\ud83d', '\ude00' ]
▶ 😀 😀 true
```

Три рівні «символа»:

| Рівень | Що це | Як отримати | `"e\u0301👍🏽"` |
|---|---|---|---|
| кодова одиниця UTF-16 | 16-бітне число | `length`, `s[i]`, `charCodeAt` | 5 |
| кодова точка Unicode | номер символу в Unicode | `for...of`, `[...s]`, `codePointAt` | 4 |
| графема | те, що людина бачить як один знак | `Intl.Segmenter` | 2 |

```js
const tricky = "e\u0301👍🏽";
const graphemes = [...new Intl.Segmenter("uk", { granularity: "grapheme" }).segment(tricky)].map((g) => g.segment);
console.log(tricky, tricky.length, [...tricky].length, graphemes.length, graphemes);
```

```text
▶ é👍🏽 6 4 2 [ 'é', '👍🏽' ]
```

`"e\u0301"` — літера `e` плюс комбінований наголос: дві кодові точки, один видимий знак. `👍🏽` — емодзі плюс модифікатор тону шкіри. Сім'я `👨‍👩‍👧` — п'ять кодових точок, з'єднаних невидимим `ZWJ`. Для лічильників символів у полях вводу, обрізання тексту й курсорів потрібні графеми.

### Неповні сурогати

Рядок може містити «самотній» сурогат — половину пари. Такий рядок некоректний (not well-formed): `TextEncoder` замінить сурогат на `\uFFFD`, а `encodeURIComponent` кине `URIError`. Неповні сурогати виникають, коли рядок ріжуть за кодовими одиницями.

```js
const cut = "😀abc".slice(1);
console.log(cut.length, cut.isWellFormed(), cut.toWellFormed() === "\uFFFDabc");
try {
  encodeURIComponent(cut);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ 4 false true
▶ URIError URI malformed
```

### Нормалізація

Той самий видимий текст можна записати різними послідовностями кодових точок: `"é"` як одну точку `U+00E9` або як `e` + `U+0301`. Такі рядки не рівні через `===`. `normalize("NFC")` складає комбіновані знаки в готові, `"NFD"` — розкладає. Перед порівнянням введеного користувачем тексту, пошуком і збереженням ключів нормалізують.

```js
const composed = "caf\u00e9";
const decomposed = "cafe\u0301";
console.log(composed === decomposed, composed.length, decomposed.length);
console.log(composed.normalize("NFD") === decomposed, decomposed.normalize("NFC") === composed);
console.log("ﬁ".normalize("NFKC"), "①".normalize("NFKC"));
```

```text
▶ false 4 5
▶ true true
▶ fi 1
```

`NFKC` і `NFKD` додатково замінюють «сумісні» знаки (лігатури, обведені цифри, повноширинні літери) на звичайні — корисно для пошуку, але змінює зміст, тож для збереження тексту не підходить.

## 4. Створення рядків

| Форма | Особливості |
|---|---|
| `'...'`, `"..."` | однакові; екранування `\n`, `\t`, `\\`, `\'`, `\u00e9`, `\u{1F600}`, `\x41` |
| `` `...` `` | шаблонний літерал: інтерполяція `${expr}`, багаторядковість |
| ``tag`...` `` | теговий шаблон: функція отримує частини й значення |
| ``String.raw`...` `` | рядок без обробки екранувань |
| `String(x)` | перетворення будь-якого значення, включно із `Symbol` |
| `` `${x}` ``, `x + ""` | перетворення, але для `Symbol` — `TypeError` |

```js
const name = "Ann";
const n = 3;
console.log(`Hi, ${name}! You have ${n} new ${n === 1 ? "message" : "messages"}.`);
console.log(`line 1
line 2`.split("\n").length);
console.log(String.raw`C:\new\table`, "C:\new\table".length);
console.log(String(Symbol("id")), String(null), String([1, [2, 3]]), String({}));
try {
  `${Symbol("id")}`;
} catch (e) {
  console.log(e.name);
}
```

```text
▶ Hi, Ann! You have 3 new messages.
▶ 2
▶ C:\new\table 10
▶ Symbol(id) null 1,2,3 [object Object]
▶ TypeError
```

Теговий шаблон викликає функцію з масивом статичних частин і значеннями виразів. Так будують безпечні SQL-запити, екранування HTML, i18n.

```js
const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function html(strings, ...values) {
  return strings.reduce((out, part, i) => out + part + (i < values.length ? escapeHtml(values[i]) : ""), "");
}
const comment = '<img src=x onerror="alert(1)">';
console.log(html`<p class="c">${comment}</p>`);

function inspect(strings, ...values) {
  return [strings.length, values.length, strings.raw[0]];
}
console.log(inspect`a\n${1}b${2}`);
```

```text
▶ <p class="c">&#60;img src=x onerror=&#34;alert(1)&#34;&#62;</p>
▶ [ 3, 2, 'a\\n' ]
```

## 5. Доступ до символів

| Спосіб | Від'ємний індекс | Поза межами | Повертає |
|---|---|---|---|
| `s[i]` | ні (`undefined`) | `undefined` | кодову одиницю як рядок |
| `s.charAt(i)` | ні | `""` | кодову одиницю як рядок |
| `s.at(i)` | так | `undefined` | кодову одиницю як рядок |
| `s.charCodeAt(i)` | ні | `NaN` | число 0–65535 |
| `s.codePointAt(i)` | ні | `undefined` | кодову точку (якщо `i` на початку пари) |

```js
const s = "a😀";
console.log(s[0], s[5], JSON.stringify(s.charAt(5)), s.at(-1) === "\uDE00", s.charCodeAt(5));
console.log(s.codePointAt(1), s.codePointAt(2), s.codePointAt(9));
```

```text
▶ a undefined "" true NaN
▶ 128512 56832 undefined
```

## 6. Пошук

| Метод | Повертає | Примітки |
|---|---|---|
| `indexOf(sub, from)` / `lastIndexOf` | індекс або `-1` | порожній підрядок знаходиться в позиції `from` |
| `includes(sub, from)` | `boolean` | регулярний вираз — `TypeError` |
| `startsWith(sub, pos)` / `endsWith(sub, endPos)` | `boolean` | `endPos` обмежує рядок зправа |
| `search(regexp)` | індекс або `-1` | ігнорує прапорець `g` |
| `match(regexp)` | масив або `null` | з `g` — усі збіги без груп |
| `matchAll(regexp)` | ітератор збігів з групами | вимагає `g` |

```js
const path = "/api/v2/users/42";
console.log(path.indexOf("/"), path.lastIndexOf("/"), path.indexOf("/", 1), path.indexOf(""), path.indexOf("x"));
console.log(path.startsWith("/api"), path.startsWith("v2", 5), path.endsWith("users", 13), path.includes("V2"));
console.log(path.search(/\d+/), path.match(/\d+/g), path.match(/users\/(?<id>\d+)/).groups.id);
for (const m of "a1b22c333".matchAll(/([a-z])(\d+)/g)) console.log(m.index, m[1], m[2]);
try {
  path.includes(/api/);
} catch (e) {
  console.log(e.name);
}
```

```text
▶ 0 13 4 0 -1
▶ true true true false
▶ 6 [ '2', '42' ] 42
▶ 0 a 1
▶ 2 b 22
▶ 5 c 333
▶ TypeError
```

Усі методи пошуку чутливі до регістру. Для пошуку без урахування регістру нормалізують обидва рядки (`toLowerCase` або `toLocaleLowerCase`) чи використовують регулярний вираз з прапорцем `i`. Регулярні вирази детально — у [05-javascript-api.md](../../../../regex/05-javascript-api.md).

## 7. Видобування частини

| Метод | Від'ємні аргументи | Якщо `start > end` |
|---|---|---|
| `slice(start, end)` | рахуються з кінця | порожній рядок |
| `substring(start, end)` | стають `0` | аргументи міняються місцями |
| `substr(start, length)` | застарілий, не використовувати | — |

```js
const str = "JavaScript";
console.log(str.slice(4), str.slice(-6, -3), str.slice(5, 2));
console.log(str.substring(4), str.substring(-3, 4), str.substring(5, 2));
console.log(str.slice(0, 0) === "", str.slice(), str.at(-1));
```

```text
▶ Script Scr
▶ Script Java vaS
▶ true JavaScript t
```

`slice` — передбачуваний вибір: поводиться так само, як `Array.prototype.slice`.

## 8. Регістр, пробіли, доповнення, повтор

```js
console.log("Straße".toUpperCase(), "İstanbul".toLowerCase().length, "TITLE".toLocaleLowerCase("tr"));
console.log(JSON.stringify("  \t padded \n ".trim()), JSON.stringify("  x ".trimStart()), JSON.stringify("  x ".trimEnd()));
console.log("7".padStart(3, "0"), "ab".padEnd(6, "12"), "abc".padStart(2), "-".repeat(5), "ab".repeat(0));
try {
  "x".repeat(-1);
} catch (e) {
  console.log(e.name);
}
```

```text
▶ STRASSE 9 tıtle
▶ "padded" "x " "  x"
▶ 007 ab1212 abc -----
▶ RangeError
```

Перетворення регістру не завжди зберігає довжину (`ß` → `SS`, `İ` → `i̇`) і залежить від мови (турецьке `I` → `ı`). Для інтерфейсу використовують `toLocaleUpperCase(locale)`, для технічних ідентифікаторів (заголовки HTTP, ключі) — `toLowerCase()` без локалі. `trim` прибирає всі пробільні символи Unicode, включно з нерозривним пробілом і переведеннями рядків.

## 9. Заміна

`replace(pattern, replacement)` з рядком-шаблоном замінює лише **перше** входження. `replaceAll` — усі (з регулярним виразом вимагає прапорець `g`). У рядку заміни є спеціальні послідовності: `$&` — збіг, `` $` `` і `$'` — текст до й після, `$1` / `$<name>` — групи, `$$` — знак долара. Функція заміни отримує збіг, групи, позицію й повертає текст.

```js
console.log("a-b-c".replace("-", "+"), "a-b-c".replaceAll("-", "+"), "a-b-c".replace(/-/g, "+"));
console.log("price: 10".replace("10", "$$&"), "price: 10".replace("10", "$&$&"));
console.log("2026-12-11".replace(/(?<y>\d+)-(?<m>\d+)-(?<d>\d+)/, "$<d>.$<m>.$<y>"));
console.log("hello world".replace(/\b\w/g, (ch) => ch.toUpperCase()));
console.log("a.b.c".replaceAll(".", "/"), "a.b.c".replace(/./g, "/"));
try {
  "aaa".replaceAll(/a/, "b");
} catch (e) {
  console.log(e.name);
}
```

```text
▶ a+b-c a+b+c a+b+c
▶ price: $& price: 1010
▶ 11.12.2026
▶ Hello World
▶ a/b/c /////
▶ TypeError
```

Коли замінний рядок приходить від користувача, `$` у ньому може зіграти несподівано: передавайте функцію `() => userText` — тоді спеціальні послідовності не обробляються.

## 10. Розбиття й з'єднання

`split(separator, limit)` повертає масив. Порожній роздільник ділить за **кодовими одиницями** (ламає емодзі). Регулярний роздільник з групою захоплення вставляє захоплене в результат. `limit` обрізає масив результатів. `join` — обернена операція.

```js
console.log("a,b,,c".split(","), "abc".split(""), "".split(","), "".split(""));
console.log("a1b2c3".split(/\d/), "a1b2c3".split(/(\d)/), "a b  c".split(/\s+/));
console.log("one two three".split(" ", 2), ["2026", "12", "11"].join("-"));
console.log("😀😁".split(""), [..."😀😁"]);
```

```text
▶ [ 'a', 'b', '', 'c' ] [ 'a', 'b', 'c' ] [ '' ] []
▶ [ 'a', 'b', 'c', '' ] [
▶   'a', '1', 'b',
▶   '2', 'c', '3',
▶   ''
▶ ] [ 'a', 'b', 'c' ]
▶ [ 'one', 'two' ] 2026-12-11
▶ [ '\ud83d', '\ude00', '\ud83d', '\ude01' ] [ '😀', '😁' ]
```

## 11. Порівняння й сортування

Оператори `<`, `>` порівнюють рядки поелементно за кодами UTF-16. Тому великі латинські літери йдуть раніше за малі, `"10"` < `"9"`, а кирилиця з `і`, `ї`, `є`, `ґ` сортується неправильно: їхні коди лежать поза основним діапазоном українського алфавіту.

```js
console.log("Z" < "a", "10" < "9", "яблуко" < "ґанок", "a" < "b");
const words = ["їжак", "яблуко", "ґанок", "абрикос", "іграшка", "Борщ"];
console.log(words.toSorted());
console.log(words.toSorted((a, b) => a.localeCompare(b, "uk")));
```

```text
▶ true true true true
▶ [ 'Борщ', 'абрикос', 'яблуко', 'іграшка', 'їжак', 'ґанок' ]
▶ [ 'абрикос', 'Борщ', 'ґанок', 'іграшка', 'їжак', 'яблуко' ]
```

`localeCompare` і `Intl.Collator` порівнюють за правилами мови. `Intl.Collator` варто створити один раз і передати його `compare` у `sort` — це швидше, ніж `localeCompare` на кожне порівняння. Опції: `numeric: true` — «природне» сортування чисел у рядках, `sensitivity: "base"` — без урахування регістру й діакритики.

```js
const collator = new Intl.Collator("uk", { numeric: true });
console.log(["file10", "file2", "file1"].toSorted(collator.compare));
const base = new Intl.Collator("en", { sensitivity: "base" });
console.log(base.compare("resume", "Résumé"), "resume".localeCompare("Résumé"), "a".localeCompare("b"), "b".localeCompare("a"));
```

```text
▶ [ 'file1', 'file2', 'file10' ]
▶ 0 -1 -1 1
```

## 12. Перетворення значень на рядок і назад

| Значення | `String(x)` | `JSON.stringify(x)` |
|---|---|---|
| `null` | `"null"` | `"null"` |
| `undefined` | `"undefined"` | `undefined` (не рядок!) |
| `[1, [2, 3]]` | `"1,2,3"` | `"[1,[2,3]]"` |
| `{ a: 1 }` | `"[object Object]"` | `'{"a":1}'` |
| `-0` | `"0"` | `"0"` |

Рядок у число: `Number(s)` суворий (будь-яке «сміття» → `NaN`, порожній рядок → `0`), `parseInt` / `parseFloat` читають число з початку й зупиняються на першому зайвому символі.

```js
console.log(Number("42"), Number(" 42 "), Number(""), Number("42px"), Number("0x1f"), Number("1e3"));
console.log(parseInt("42px"), parseInt("0x1f"), parseInt("08"), parseInt("1e3"), parseFloat("3.14.15"), parseInt("z", 36));
console.log((255).toString(16), (255).toString(2), (0.1 + 0.2).toFixed(2), (1234567.891).toLocaleString("uk-UA"));
```

```text
▶ 42 42 0 NaN 31 1000
▶ 42 31 8 1 3.14 35
▶ ff 11111111 0.30 1 234 567,891
```

## 13. Продуктивність і внутрішнє представлення

Рядок незмінний, тож кожна «зміна» — новий рядок. Але V8 оптимізує типові випадки:

- **Rope (ConsString)**: `a + b` для довгих рядків не копіює символи, а створює вузол з двома посиланнями. Копіювання відкладається до моменту, коли потрібен суцільний рядок (індексація, регулярний вираз, передача назовні). Тому накопичення через `+=` у циклі в сучасних рушіях працює за майже лінійний час.
- **Sliced string**: `slice` і `substring` великого рядка можуть посилатися на оригінал замість копіювання — і, як `subarray`, тримати великий рядок у пам'яті.
- **Однобайтові рядки**: якщо всі символи в діапазоні Latin-1, V8 зберігає один байт на символ; один символ кирилиці робить весь рядок двобайтовим.
- **Інтернування**: однакові літерали й ключі властивостей зберігаються в одному екземплярі.

Максимальна довжина рядка в V8 — `2^29 - 24` символів (близько 536 мільйонів); більший рядок кидає `RangeError: Invalid string length`.

```js
let acc = "";
for (let i = 0; i < 100000; i++) acc += "x";
console.log(acc.length);
console.log(["a", "b", "c"].join(""), "a".concat("b", 1, null));
try {
  "x".repeat(2 ** 29);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ 100000
▶ abc ab1null
▶ RangeError Invalid string length
```

| Операція | Складність |
|---|---|
| `length`, `s[i]`, `at`, `charCodeAt` | O(1) для плаского рядка |
| `a + b` | O(1) створення rope, O(n) при першому «сплющенні» |
| `indexOf`, `includes`, `startsWith` | O(n·m) у гіршому випадку, на практиці близько O(n) |
| `slice`, `substring` | O(k) або O(1) для sliced string |
| `split`, `replaceAll`, `toUpperCase`, `trim` | O(n) |
| `===` | O(n) у гіршому випадку; O(1), якщо відрізняються довжини чи це той самий об'єкт |
| `localeCompare` | O(n), але з великою константою |

## 14. UTF-8 власноруч: від кодової точки до байтів

У пам'яті JavaScript рядок — UTF-16, а у файлі, мережі й базі майже завжди **UTF-8**. Там символ займає від 1 до 4 байтів, і перші біти байта кажуть, скільки їх буде:

| Кодова точка | Байти | Скільки корисних бітів |
|---|---|---|
| до `7F` | `0xxxxxxx` | 7 |
| до `7FF` | `110xxxxx 10xxxxxx` | 11 |
| до `FFFF` | `1110xxxx 10xxxxxx 10xxxxxx` | 16 |
| до `10FFFF` | `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx` | 21 |

```js
const encode = (text) => {
  const bytes = [];
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return bytes;
};
const decode = (bytes) => {
  let text = "";
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i++];
    const extra = first < 0x80 ? 0 : first < 0xe0 ? 1 : first < 0xf0 ? 2 : 3;
    let code = extra === 0 ? first : first & (0x3f >> extra);
    for (let k = 0; k < extra; k++) code = (code << 6) | (bytes[i++] & 63);
    text += String.fromCodePoint(code);
  }
  return text;
};

const sample = "Aя€😀";
const bytes = encode(sample);
console.log(bytes.map((b) => b.toString(16)).join(" "));
console.log(bytes.join() === new TextEncoder().encode(sample).join(), decode(bytes) === sample);
for (const char of sample) console.log(char, "utf-16:", char.length * 2, "utf-8:", encode(char).length);
```

```text
▶ 41 d1 8f e2 82 ac f0 9f 98 80
▶ true true
▶ A utf-16: 2 utf-8: 1
▶ я utf-16: 2 utf-8: 2
▶ € utf-16: 2 utf-8: 3
▶ 😀 utf-16: 4 utf-8: 4
```

Чому саме так, а не «завжди 4 байти»:

- **ASCII лишився собою.** Старі програми читають англійський текст без змін.
- **Самосинхронізація.** Байт, що починається з `10`, — завжди середина. Потрапили навмання всередину файла — відступіть щонайбільше на три байти, і ви на межі символу.
- **Порядок байтів і порядок кодових точок збігаються**, тож файли можна сортувати побайтово.

Цей декодер довірливий: він не помічає обірваних і зайвих байтів. Справжній `new TextDecoder("utf-8", { fatal: true })` кидає помилку, а без `fatal` ставить `\uFFFD`.

**Довжина в байтах — окрема величина.** Обмеження поля в базі (`VARCHAR` у байтах), розмір cookie, `Content-Length` рахують саме їх: `new TextEncoder().encode(text).length`.

### Текст, що приходить шматками

```js
const bytes = new TextEncoder().encode("Привіт");
const chunks = [bytes.subarray(0, 3), bytes.subarray(3)];

const naive = chunks.map((chunk) => new TextDecoder().decode(chunk)).join("");
const decoder = new TextDecoder();
const streamed = chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode();
console.log(naive === "Привіт", naive.length, streamed);
```

```text
▶ false 7 Привіт
```

Мережа ріже дані де завгодно, навіть посеред літери. Декодер з `stream: true` пам'ятає недочитаний хвіст.

## 15. Хеш і порівняння: чому рядок — швидкий ключ

Щоб покласти рядок у `Map`, рушій обчислює з нього число — **хеш**. Для цього треба прочитати всі символи, але лише раз: незмінний рядок може запам'ятати свій хеш назавжди.

```js
const hash = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
};
console.log(hash("tea"), hash("eat"), hash("tea") === hash(["t", "e", "a"].join("")));

const equalsCost = (a, b) => {
  if (a.length !== b.length) return 0;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return Math.min(i + 1, a.length);
};
const base = "x".repeat(1000);
console.log(equalsCost(base, `${base}y`), equalsCost(base, `y${base.slice(1)}`), equalsCost(base, `${base.slice(1)}y`));
```

```text
▶ 3020023337 1819157797 true
▶ 0 1 1000
```

Порівняння `===` зупиняється на першій відмінності. Для звичайного коду це чудово, а для **секретів** — витік: час відповіді підказує, скільки перших символів угадано. Токени й підписи порівнюють функцією зі сталим часом, у Node — `crypto.timingSafeEqual`:

```js
import { createHash, timingSafeEqual } from "node:crypto";
const digest = (text) => createHash("sha256").update(text).digest();
const safeEqual = (a, b) => timingSafeEqual(digest(a), digest(b));
console.log(safeEqual("token-1", "token-1"), safeEqual("token-1", "x"));
```

```text
▶ true false
```

Спершу беруть дайджест: `timingSafeEqual` вимагає однакової довжини, а сама довжина — теж підказка.

## 16. Символи, яких не видно

Два рядки можуть виглядати однаково й бути різними. Нормалізація лікує лише частину випадків:

```js
const show = (text) => [...text].map((c) => c.codePointAt(0).toString(16).padStart(4, "0")).join(" ");
const samples = {
  latin: "paypal",
  cyrillic: "рaypal",
  zeroWidth: "pay\u200bpal",
  nbsp: "pay\u00a0pal",
  bom: "\ufeffpaypal",
};
for (const [name, text] of Object.entries(samples)) console.log(name.padEnd(9), text === "paypal", text.length, show(text).slice(0, 24));

const scripts = (text) => ["Latin", "Cyrillic", "Greek"].filter((s) => new RegExp(`\\p{Script=${s}}`, "u").test(text));
const hidden = (text) => /[\p{Cf}\p{Cc}]/u.test(text);
console.log(scripts(samples.cyrillic), hidden(samples.zeroWidth), hidden("👨‍👩‍👧"));
```

```text
▶ latin     true 6 0070 0061 0079 0070 0061
▶ cyrillic  false 6 0440 0061 0079 0070 0061
▶ zeroWidth false 7 0070 0061 0079 200b 0070
▶ nbsp      false 7 0070 0061 0079 00a0 0070
▶ bom       false 7 feff 0070 0061 0079 0070
▶ [ 'Latin', 'Cyrillic' ] true true
```

| Знак | Звідки береться | Що ламає |
|---|---|---|
| Двійник (кирилична `р`) | розкладка, шахрай | пошук, вхід, підроблені адреси |
| `U+200B`, `U+200D` | копіювання зі сторінок | рівність, довжина |
| `U+00A0` | текстові редактори | `split(" ")` |
| `U+FEFF` (BOM) | файли з Windows | `JSON.parse`, перший заголовок CSV |
| `U+202E` (перевертання напряму) | навмисно | видима назва файла чи коду відрізняється від справжньої |

Викидати всі «керівні» не можна: `U+200D` склеює сімейні емодзі й потрібен для деяких мов. Для **імен користувачів** правило суворе (одна абетка, без керівних), для **повідомлень** — м'яке.

## 17. Розбір тексту: автомат замість `split`

`line.split(",")` працює, доки в полі немає коми. Щойно з'являються лапки, потрібна **пам'ять про те, де ми зараз**: усередині лапок чи зовні. Така пам'ять і є скінченний автомат:

```js
const parseCsv = (text) => {
  const rows = [[]];
  let field = "";
  let quoted = false;
  const endField = () => {
    rows.at(-1).push(field);
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") endField();
    else if (c === "\n") {
      endField();
      rows.push([]);
    } else if (c !== "\r") field += c;
  }
  if (quoted) throw new SyntaxError("Unclosed quote");
  endField();
  return rows;
};
console.log(parseCsv('id,title\n1,"Tea, ""green"""\n2,'));
```

```text
▶ [ [ 'id', 'title' ], [ '1', 'Tea, "green"' ], [ '2', '' ] ]
```

Один прохід, O(n), без повернень назад. Обхід за кодовими одиницями тут безпечний, хоч емодзі й розрізаються: сурогати ніколи не збігаються з комою чи лапкою, тож обидві половини потраплять у те саме поле.

**Коли що:** точний роздільник без винятків → `split`; форма «слово, число, слово» → регулярний вираз; вкладеність чи екранування → автомат або рекурсивний розбір.

## 18. Пошук підрядка: наївно й розумно

Наївний пошук прикладає зразок до кожної позиції. На звичайному тексті він швидкий, бо перший же символ не збігається. Погані дані — майже однакові символи:

```js
const naive = (text, pattern) => {
  let steps = 0;
  for (let i = 0; i + pattern.length <= text.length; i++) {
    let j = 0;
    while (j < pattern.length && (steps++, text[i + j] === pattern[j])) j++;
    if (j === pattern.length) return { at: i, steps };
  }
  return { at: -1, steps };
};
const horspool = (text, pattern) => {
  const m = pattern.length;
  const shift = new Map();
  for (let i = 0; i < m - 1; i++) shift.set(pattern[i], m - 1 - i);
  let steps = 0;
  for (let i = 0; i + m <= text.length; i += shift.get(text[i + m - 1]) ?? m) {
    let j = m - 1;
    while (j >= 0 && (steps++, text[i + j] === pattern[j])) j--;
    if (j < 0) return { at: i, steps };
  }
  return { at: -1, steps };
};
const prose = "the quick brown fox jumps over the lazy dog";
console.log("prose:", naive(prose, "lazy"), horspool(prose, "lazy"));
const bad = `${"a".repeat(1000)}b`;
console.log("bad:  ", naive(bad, `${"a".repeat(20)}b`));
```

```text
▶ prose: { at: 35, steps: 39 } { at: 35, steps: 13 }
▶ bad:   { at: 980, steps: 20601 }
```

Горспул дивиться на **останній** символ вікна. Якщо його в зразку немає, вікно перестрибує цілком. Тому довший зразок шукається **швидше**: символів тексту читають менше, ніж їх є. Гарантію O(n + m) на будь-яких даних дає [kmp.md](../../../../../algorithms/strings/kmp.md), пошук багатьох зразків разом — [rabin-karp.md](../../../../../algorithms/strings/rabin-karp.md) і [trie.md](../../../../../algorithms/strings/trie.md).

## 19. `RegExp.escape`, ітератор і спадщина дев'яностих

**Вставити чужий текст у регулярний вираз.** Крапка чи дужка від користувача мають означати самих себе. ES2025 додав для цього готову функцію:

```js
const query = "a.b (1+1)";
const text = "axb (1+1) a.b (1+1)";
const re = new RegExp(RegExp.escape(query), "g");
console.log([...text.matchAll(re)].map((m) => m.index));
console.log(new RegExp(RegExp.escape("1.5")).test("1x5"), new RegExp("1.5").test("1x5"));
```

```text
▶ [ 10 ]
▶ false true
```

Власні варіанти на кшталт `replace(/[.*+?^${}()|[\]\\]/g, "\\$&")` майже завжди щось забувають: наприклад, першу цифру, яка зіллється з `\1` перед нею.

**Ітератор рядка** йде кодовими точками, а не одиницями UTF-16, тому `[...s]` і `for...of` не розрізають емодзі навпіл, на відміну від `s[i]`:

```js
const s = "я😀";
console.log(s[Symbol.iterator]().next(), [...s].length, s.length, s.split("").length);
```

```text
▶ { value: 'я', done: false } 2 3 3
```

**Спадщина.** У рядків досі є методи, що обгортають текст у HTML: `anchor`, `big`, `blink`, `bold`, `fixed`, `fontcolor`, `fontsize`, `italics`, `link`, `small`, `strike`, `sub`, `sup`. Їх лишили заради старих сторінок. `trimLeft` і `trimRight` — старі імена `trimStart` і `trimEnd`, буквально ті самі функції.

```js
console.log("hi".bold(), 'x"y'.anchor('a"b'), "a".trimLeft === "a".trimStart);
```

```text
▶ <b>hi</b> <a name="a&quot;b">x"y</a> true
```

Вміст вони не екранують (лише лапку в атрибуті), тож для розмітки з чужим текстом не годяться.

## Кілька способів зрозуміти

**1. Як масив 16-бітних чисел, який не можна змінити.** `length`, індексація, `charCodeAt`, `slice`, `split("")` — усе працює з кодовими одиницями. Ця модель пояснює, чому емодзі мають довжину 2, чому `split("")` ламає їх і чому «змінити рядок» означає створити новий.

**2. Як текст для людини.** Людина бачить графеми, а не кодові одиниці. Підрахунок символів для лімітів, обрізання з `…`, розворот рядка, рух курсору — усе це на рівні графем через `Intl.Segmenter`. Ця модель пояснює, навіщо `normalize`, `localeCompare` і `toLocaleUpperCase`.

**3. Як значення.** Рядок — примітив: два однакові рядки рівні через `===`, рядок можна безпечно передати будь-куди, він ніколи не зміниться «за спиною». Ця модель пояснює, чому рядки ідеальні ключі для `Map`, `Set` і кешів і чому `new String()` — антипатерн.

**4. Як дерево фрагментів усередині рушія.** Конкатенації утворюють rope, зрізи посилаються на оригінал, однакові літерали інтерновані. Ця модель пояснює, чому `+=` у циклі не катастрофа, але маленький `slice` від гігантського рядка може тримати весь рядок у пам'яті.

### Ключовий приклад: скоротити текст до 4 знаків — трьома способами

```js
const text = "Hi 👨‍👩‍👧 café";
const decomposed = text.normalize("NFD");

const byUnits = (s, n) => (s.length <= n ? s : `${s.slice(0, n)}…`);
const byPoints = (s, n) => {
  const points = [...s];
  return points.length <= n ? s : `${points.slice(0, n).join("")}…`;
};
const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
const byGraphemes = (s, n) => {
  let end = 0;
  let count = 0;
  for (const { index, segment } of segmenter.segment(s)) {
    if (count++ === n) return `${s.slice(0, end)}…`;
    end = index + segment.length;
  }
  return s;
};
for (const cut of [byUnits, byPoints, byGraphemes]) {
  const result = cut(text, 4);
  console.log(cut.name.padEnd(11), result.isWellFormed(), [...result].length, result === "Hi 👨‍👩‍👧…");
}
console.log(byGraphemes(decomposed, 99) === decomposed, byGraphemes("cafe\u0301s", 4) === "cafe\u0301…");
```

```text
▶ byUnits     false 5 false
▶ byPoints    true 5 false
▶ byGraphemes true 9 true
▶ true true
```

- **За кодовими одиницями** ✓ для технічних рядків: шістнадцяткові коди, ASCII. Тут розрізало сурогатну пару, і рядок став некоректним.
- **За кодовими точками** ✓ — рядок коректний, але від сім'ї лишився один тато.
- **За графемами** ✓ — те, чого чекає людина. Повільніше, зате зупиняється, щойно набрало потрібне.

**Урок:** перш ніж писати «довжина» чи «перші n», вирішіть, **чого** саме: байтів (база, мережа), одиниць (індекси в JavaScript) чи графем (очі).

### Передбачте

1. `"ї".length` і `"ї".normalize("NFD").length`. 2. `"a,b,".split(",")`. 3. Скільки байтів у UTF-8 займе `"Київ"`?

*Міркування:* 1 — `1` і `2`: літера розкладається на `і` та дві крапки. 2 — `["a", "b", ""]`: після останньої коми є порожнє поле. 3 — вісім: чотири літери по два байти.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `str.length` як кількість символів | емодзі й комбіновані знаки рахуються кілька разів | `[...str].length` або `Intl.Segmenter` |
| `str.split("").reverse().join("")` | розірвані сурогатні пари | `[...str].reverse()` або сегментація на графеми |
| `str.slice(0, n)` для обрізання тексту | самотній сурогат, `URIError` в `encodeURIComponent` | різати за графемами |
| `replace("a", "b")` для всіх входжень | замінюється лише перше | `replaceAll` або `/a/g` |
| `replaceAll(/a/, ...)` | `TypeError` | додати прапорець `g` |
| `$` у рядку заміни з даних користувача | спеціальні послідовності `$&`, `$1` | функція заміни |
| `arr.sort()` для українських слів | `і`, `ї`, `є`, `ґ` не на своїх місцях | `Intl.Collator("uk").compare` |
| `"10" < "9"` | `true`: порівняння рядків, не чисел | перетворити на числа або `numeric: true` |
| порівняння без нормалізації | `"é" !== "é"` | `normalize("NFC")` перед порівнянням |
| `parseInt(x)` без основи | неочікувані результати для префіксів | `Number(x)` або `parseInt(x, 10)` |
| `new String("x")` | об'єкт: truthy, порівняння за посиланням | рядковий літерал або `String(x)` |
| `toUpperCase()` для порівняння без регістру в UI | неправильно для деяких мов | `Intl.Collator` з `sensitivity: "base"` |
| вставка даних у HTML через шаблонний рядок | XSS | екранування або теговий шаблон |
| `` `${sym}` `` для `Symbol` | `TypeError` | `String(sym)` або `sym.description` |

## Шпаргалка

```js
"..."  `${x}`  tag`...`  String.raw`...`  String(x)  String.fromCodePoint(cp)
s.length  s[i]  s.at(-1)  s.charCodeAt(i)  s.codePointAt(i)  [...s]  Intl.Segmenter(locale, { granularity: "grapheme" })
indexOf lastIndexOf includes startsWith endsWith search match matchAll
slice(a, b) substring(a, b)  toUpperCase toLowerCase toLocaleUpperCase(lang)  trim trimStart trimEnd
padStart(n, ch) padEnd(n, ch) repeat(n)  replace(p, r) replaceAll(p, r)  $& $1 $<name> $$  (match, ...groups) => ...
split(sep, limit)  arr.join(sep)  normalize("NFC")  isWellFormed() toWellFormed()
a.localeCompare(b, "uk")  new Intl.Collator("uk", { numeric: true, sensitivity: "base" }).compare
Number(s)  parseInt(s, 10)  parseFloat(s)  n.toString(16)  n.toFixed(2)  n.toLocaleString("uk-UA")
new TextEncoder().encode(s)  new TextDecoder().decode(bytes)
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код у модулі (суворий режим)? А що вивів би той самий код у несуворому скрипті?

```js
const s = "hello";
s[0] = "H";
s.extra = 1;
console.log(s, s.extra, s.length);
```

**2.** Що виведе код?

```js
console.log(typeof "a", typeof new String("a"), typeof String("a"), Boolean(new String("")), Boolean(""));
```

**3.** Що виведе код?

```js
console.log("abc".at(-1), "abc"[-1], JSON.stringify("abc".charAt(9)), "abc"[9], "abc".charCodeAt(9));
```

**4.** Що виведе код?

```js
const str = "JavaScript";
console.log([str.slice(-6, -3), str.substring(-6, 3), str.slice(4, 1), str.substring(4, 1)]);
```

**5.** Що виведе код?

```js
console.log("5".padStart(3, "0"), "ab".padEnd(5, "xy"), "abcdef".padStart(3, "*"), "na".repeat(3));
```

**6.** Що виведе код?

```js
console.log("a-b-c".replace("-", "_"), "a-b-c".replaceAll("-", "_"), "a-b-c".split("-", 2));
```

**7.** Що виведе код?

```js
console.log("Hello".indexOf("l"), "Hello".lastIndexOf("l"), "Hello".indexOf("L"), "Hello".includes(""), "Hello".indexOf("", 99));
```

**8.** Що виведе код?

```js
console.log(JSON.stringify(" \n\t text \u00a0".trim()), "  a  b  ".trim().split(" "));
```

**9.** Що виведе код?

```js
const user = { name: "Ann", toString() { return "User"; } };
console.log(`${user}`, String(user), user + "", `${[1, [2]]}`, `${null} ${undefined}`);
```

**10.** Що виведе код?

```js
console.log(Number(""), Number(" 12 "), Number("12px"), parseInt("12px"), parseInt("px12"), parseFloat(".5e1"));
```

### Рівень 2. Unicode

**11.** Що виведе код?

```js
const s = "Ї😀";
console.log(s.length, [...s].length, s.split("").length, s.codePointAt(1).toString(16), s.charCodeAt(1).toString(16));
```

**12.** Що виведе код?

```js
const s = "👨‍👩‍👧";
const seg = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)];
console.log(s.length, [...s].length, seg.length);
```

**13.** Що виведе код?

```js
const a = "\u00e9";
const b = "e\u0301";
console.log(a === b, a.length, b.length, a.normalize("NFD") === b, a.localeCompare(b));
```

**14.** Що виведе код?

```js
console.log("abc😀".split("").reverse().join("").isWellFormed(), [..."abc😀"].reverse().join(""));
```

**15.** Що виведе код?

```js
const cut = "😀".slice(0, 1);
console.log(cut.length, cut.isWellFormed(), new TextEncoder().encode(cut), cut.toWellFormed().codePointAt(0).toString(16));
encodeURIComponent(cut);
```

**16.** Що виведе код?

```js
console.log("Straße".toUpperCase(), "Straße".toUpperCase().length, "ǅ".toLowerCase(), "I".toLocaleLowerCase("tr"), "I".toLowerCase());
```

**17.** Що виведе код?

```js
console.log(String.fromCharCode(0x1f600) === "😀", String.fromCodePoint(0x1f600) === "😀", String.fromCharCode(65, 66), "\x41\u0042\u{43}");
```

**18.** Що виведе код?

```js
for (const ch of "a😀") console.log(ch, ch.length);
for (let i = 0; i < "a😀".length; i++) console.log(i, "a😀".charCodeAt(i));
```

**19.** Що виведе код?

```js
console.log("ﬁle".normalize("NFKC"), "ﬁle".normalize("NFC").length, "Ｈｅｌｌｏ".normalize("NFKC"));
```

**20.** Що виведе код?

```js
const words = ["яма", "їжа", "іній", "ґава", "Гора", "гора"];
console.log(words.toSorted());
console.log(words.toSorted(new Intl.Collator("uk").compare));
```

### Рівень 3. Регулярні вирази, заміна, порівняння

**21.** Що виведе код?

```js
console.log("cost: 5".replace("5", "$&$&"), "cost: 5".replace("5", "$$"), "cost: 5".replace("5", () => "$&"));
```

**22.** Що виведе код?

```js
console.log("John Smith".replace(/(\w+) (\w+)/, "$2, $1"), "2026-12-11".replace(/(?<y>\d+)-(?<m>\d+)-(?<d>\d+)/, "$<d>/$<m>"));
```

**23.** Що виведе код?

```js
console.log("a1b22".split(/\d+/), "a1b22".split(/(\d+)/), "a,b;c".split(/[,;]/), "abc".split("", 2));
```

**24.** Що виведе код?

```js
console.log("x1y2".match(/\d/), "x1y2".match(/\d/g), "xy".match(/\d/g), "x1y2".search(/y/));
console.log([..."k1=v1;k2=v2".matchAll(/(\w+)=(\w+)/g)].map((m) => `${m[1]}:${m[2]}@${m.index}`));
```

**25.** Що виведе код?

```js
console.log("B" < "a", "a" < "B", "100" < "20", 100 < "20", "abc" < "abd", "abc" < "ab");
```

**26.** Що виведе код?

```js
const c = new Intl.Collator("en", { numeric: true });
console.log(["v10", "v9", "v1"].toSorted(), ["v10", "v9", "v1"].toSorted(c.compare));
const ci = new Intl.Collator("en", { sensitivity: "base" });
console.log(ci.compare("Apple", "apple"), ci.compare("café", "cafe"), ci.compare("a", "b"));
```

**27.** Що виведе код?

```js
function tag(strings, ...values) {
  return `${strings.length}|${values.length}|${strings.join("_")}|${values.join(",")}`;
}
console.log(tag`a${1}b${2}`, tag`${1}`, tag``);
```

**28.** Що виведе код?

```js
console.log(String.raw`\n${1 + 1}\t`.length, `\n${1 + 1}\t`.length, String.raw({ raw: ["x", "y", "z"] }, 1, 2));
```

**29.** Що виведе код?

```js
console.log(1 + 2 + "3", "3" + 1 + 2, "5" * "2", "5" - 2, "a" - 1, "a".concat(1, null, [2, 3]));
```

**30.** Що виведе код?

```js
console.log(JSON.stringify('He said "hi"\n'), 'it\'s'.length, "\\".length, "a\
b", `a\
b`.length);
```

### Рівень 4. Питання

**31.** Чому `"😀".length` дорівнює 2 і які три рівні «символа» є в JavaScript-рядку?

**32.** Чому рядки незмінні й що це дає?

**33.** Чому сортувати українські слова через `sort()` без компаратора неправильно і як правильно?

**34.** Навіщо нормалізувати рядки і яку форму обрати?

**35.** Чи повільна конкатенація рядків у циклі через `+=` і коли варто використовувати масив з `join`?

**36.** Чим `Number(s)`, `parseInt(s)` і `parseFloat(s)` відрізняються і що використовувати для введення користувача?

### Рівень 5. Практика

**37.** Напишіть `truncate(text, max)`, що обрізає текст до `max` **графем** і додає `…`, якщо щось обрізано (символ `…` входить у ліміт). Перевірте на рядку з емодзі й комбінованими знаками.

**38.** Напишіть `reverseText(text)`, що розвертає рядок за графемами, і порівняйте з наївним `split("").reverse().join("")`.

**39.** Напишіть `slugify(title)`: нижній регістр, транслітерація українських літер (таблицею), видалення діакритики через `NFD`, усі інші символи — дефіси, без дефісів на краях і без повторів.

**40.** Напишіть `isPalindrome(text)`, що ігнорує регістр, пробіли, розділові знаки й діакритику та працює з кирилицею й емодзі.

**41.** Напишіть `countWords(text, locale)`, що рахує слова через `Intl.Segmenter` з `granularity: "word"` (лише сегменти з `isWordLike`) і повертає `Map` частот у нижньому регістрі, відсортовану за спаданням частоти, потім за алфавітом.

**42.** Напишіть `template(str, data)`, що замінює плейсхолдери `{{ path.to.value }}` значеннями з об'єкта (з необов'язковими пробілами), залишає невідомі плейсхолдери як є і не обробляє `$` у значеннях як спеціальні послідовності.

**43.** Напишіть `camelToKebab` і `kebabToCamel`, що коректно обробляють абревіатури (`parseHTMLString` → `parse-html-string`) і числа (`item2Name` → `item2-name`).

**44.** Напишіть `wrap(text, width)`, що розбиває текст на рядки не довші за `width` символів (кодових точок) по межах слів. Слово, довше за `width`, розрізайте. Перевірте на прикладі з шириною 12.

**45.** Напишіть `compress(s)` для RLE-стиснення (`"aaabcc"` → `"a3b1c2"`) і `decompress`, що працює і з багатоцифровими лічильниками, і з емодзі. Перевірте, що `decompress(compress(x)) === x`.

**46.** Напишіть `escapeHtml` і теговий шаблон `safeHtml`, який екранує всі значення, крім обгорнутих у `raw(html)` (об'єкт-маркер довіреної розмітки). Покажіть, що атака XSS нейтралізується, а довірений фрагмент вставляється як є.

**47.** Напишіть `levenshtein(a, b)` — мінімальну кількість вставок, видалень і замін **кодових точок**, з пам'яттю O(min(n, m)). Перевірте на парах `kitten/sitting`, `кіт/кит`, `😀a/a😀`.

**48.** Напишіть `parseQuery(qs)`, що розбирає рядок запиту `a=1&b=x%20y&a=2&flag&empty=` в об'єкт: повторювані ключі стають масивами, ключ без `=` — `true`, `+` — пробіл, значення декодуються. Порівняйте з `URLSearchParams` для одного ключа.

**49.** Напишіть `maskCard(number)`, що прибирає з номера картки пробіли й дефіси, перевіряє, що залишилося 12–19 цифр, і повертає рядок вигляду `**** **** **** 1234` (групи по 4, рахуючи з кінця, видно лише останні 4). Для некоректного введення — `RangeError`.

**50.** Напишіть `longestCommonPrefix(words)` для масиву рядків, що працює за кодовими точками (не розриває сурогатні пари) і повертає `""` для порожнього масиву.

### Рівень 6. Глибше

**51.** Скільки байтів у UTF-8 займає рядок? Порахуйте без `TextEncoder`.

```js
const byteLength = (s) => {
  let n = 0;
  for (const c of s) {
    const p = c.codePointAt(0);
    n += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4;
  }
  return n;
};
console.log(["abc", "їжа", "€", "😀"].map((s) => [byteLength(s), new TextEncoder().encode(s).length]));
```

**52.** Обріжте рядок до `n` байтів UTF-8, не зламавши символу.

```js
const cutBytes = (s, n) => {
  const { read } = new TextEncoder().encodeInto(s, new Uint8Array(n));
  return s.slice(0, read);
};
console.log(cutBytes("їжа", 5), cutBytes("a😀b", 4), cutBytes("abc", 9));
```

**53.** Чому не можна склеїти шматки файла через `chunk.toString()`?

**54.** Чи анаграми? Для будь-якого Unicode.

```js
const key = (s) =>
  [...s.normalize("NFC").toLowerCase()]
    .filter((c) => /\p{L}/u.test(c))
    .sort()
    .join("");
console.log(key("Dormitory") === key("Dirty room"), key("Кіт") === key("тік"), key("a") === key("aa"));
```

**55.** Стисніть повтори: `aaabcc` → `a3b1c2`, і назад.

```js
const pack = (s) => s.replace(/(.)\1*/gsu, (run, c) => `${c}${[...run].length}`);
const unpack = (s) => s.replace(/(\D)(\d+)/gu, (_, c, n) => c.repeat(n));
console.log(pack("aaabcc"), unpack(pack("aaabcc")), pack("😀😀"));
```

**56.** Перетворіть `camelCase` на `kebab-case` і назад.

```js
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
console.log(kebab("backgroundColorTop"), camel("background-color-top"));
```

**57.** Напишіть шаблонізатор `{{name}}`, безпечний до `$&` у даних.

```js
const render = (template, data) =>
  template.replace(/\{\{(\w+)\}\}/g, (whole, key) => (Object.hasOwn(data, key) ? String(data[key]) : whole));
console.log(render("Hi {{name}}, {{missing}}, {{toString}}", { name: "$& & Co" }));
```

**58.** Розберіть рядок запиту вручну й порівняйте з `URLSearchParams`.

```js
const parse = (q) =>
  q.split("&").map((p) => p.split("=").map((x) => decodeURIComponent(x.replaceAll("+", " "))));
const q = "a=1&b=x+y&c=%D1%8F";
console.log(parse(q), JSON.stringify(parse(q)) === JSON.stringify([...new URLSearchParams(q)]));
```

**59.** Знайдіть найдовший паліндром у рядку розширенням від центра.

```js
const longest = (s) => {
  let best = "";
  for (let c = 0; c < 2 * s.length - 1; c++) {
    let l = c >> 1,
      r = l + (c & 1);
    while (l >= 0 && r < s.length && s[l] === s[r]) {
      l--;
      r++;
    }
    if (r - l - 1 > best.length) best = s.slice(l + 1, r);
  }
  return best;
};
console.log(longest("babad"), longest("cbbd"), longest("a"));
```

**60.** `CSV` з Windows: перший заголовок не знаходиться. Чому й що робити?

```js
const text = "\ufeffid,name";
console.log(
  text.split(",")[0] === "id",
  text.replace(/^\ufeff/, "").split(",")[0] === "id",
  new TextDecoder().decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x69])).length,
);
```

**61.** Природне порівняння без `Intl`: `img2` перед `img10`.

```js
const chunks = (s) => s.match(/\d+|\D+/g) ?? [];
const natural = (a, b) => {
  const x = chunks(a),
    y = chunks(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = /^\d/.test(x[i]) && /^\d/.test(y[i]) ? x[i] - y[i] : x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0;
    if (d) return d;
  }
  return x.length - y.length;
};
console.log(["img10", "img2", "img", "img2b"].sort(natural));
```

**62.** Що виведе код?

```js
console.log("<i>".bold(), "".trimRight.name);
```

**63.** Користувач шукає рядок `c++`. Чому `new RegExp(input)` падає і як правильно?

### Відповіді

1. `💥 TypeError: Cannot assign to read only property '0' of string 'hello'`. У несуворому режимі обидва записи мовчки ігноруються, і код вивів би `hello undefined 5`.

2. `▶ string object string true false`

3. `▶ c undefined "" undefined NaN`

4. `▶ [ 'Scr', 'Jav', '', 'ava' ]`

5. `▶ 005 abxyx abcdef nanana`

6. `▶ a_b-c a_b_c [ 'a', 'b' ]`

7. `▶ 2 3 -1 true 5`

8. `▶ "text" [ 'a', '', 'b' ]`

9. `▶ User User User 1,2 null undefined`

10. `▶ 0 12 NaN 12 NaN 5`

11. `▶ 3 2 3 1f600 d83d`

12. `▶ 8 5 1`

13. `▶ false 1 2 true 0`

14. `▶ false 😀cba`

15. Результат:

   ```text
   ▶ 1 false Uint8Array(3) [ 239, 191, 189 ] fffd
   💥 URIError: URI malformed
   ```

16. `▶ STRASSE 7 ǆ ı i`

17. `▶ false true AB ABC`

18. Результат:

   ```text
   ▶ a 1
   ▶ 😀 2
   ▶ 0 97
   ▶ 1 55357
   ▶ 2 56832
   ```

19. `▶ file 3 Hello`

20. Результат:

   ```text
   ▶ [ 'Гора', 'гора', 'яма', 'іній', 'їжа', 'ґава' ]
   ▶ [ 'гора', 'Гора', 'ґава', 'іній', 'їжа', 'яма' ]
   ```

21. `▶ cost: 55 cost: $ cost: $&`

22. `▶ Smith, John 11/12`

23. `▶ [ 'a', 'b', '' ] [ 'a', '1', 'b', '22', '' ] [ 'a', 'b', 'c' ] [ 'a', 'b' ]`

24. Результат:

   ```text
   ▶ [ '1', index: 1, input: 'x1y2', groups: undefined ] [ '1', '2' ] null 2
   ▶ [ 'k1:v1@0', 'k2:v2@6' ]
   ```

25. `▶ true false true false true false`

26. Результат:

   ```text
   ▶ [ 'v1', 'v10', 'v9' ] [ 'v1', 'v9', 'v10' ]
   ▶ 0 0 -1
   ```

27. `▶ 3|2|a_b_|1,2 2|1|_|1 1|0||`

28. `▶ 5 3 x1y2z`

29. `▶ 33 312 10 3 NaN a1null2,3`

30. `▶ "He said \"hi\"\n" 4 1 ab 2`

31. Рядок у JavaScript — послідовність 16-бітних кодових одиниць UTF-16, а `length` рахує саме їх. Символи поза основною площиною Unicode (кодова точка понад `U+FFFF`, зокрема емодзі) кодуються сурогатною парою з двох одиниць. Тому є три рівні: кодові одиниці (`length`, індексація, `charCodeAt`, `split("")`), кодові точки (`for...of`, spread, `codePointAt`, `Array.from`) і графеми — видимі знаки, що можуть складатися з кількох кодових точок (літера з комбінованим наголосом, емодзі з модифікатором тону, сім'я з ZWJ). Графеми отримують через `Intl.Segmenter`. Ліміти довжини для користувача, обрізання тексту й розворот рядка треба робити на рівні графем.

32. Рядок — примітивне значення, і жоден метод не змінює його, а запис за індексом ігнорується. Незмінність дає безпеку: рядок можна передати в будь-яку функцію чи зберегти як ключ `Map`, `Set`, кешу без ризику, що його змінять. Однакові рядки рівні через `===` за вмістом, а рушій може ділити один екземпляр між змінними, інтернувати літерали, будувати конкатенації як rope і робити зрізи без копіювання. Ціна — кожна «зміна» створює новий рядок, тому масові перетворення роблять одним проходом (`replaceAll`, `map` + `join`), а не посимвольними модифікаціями.

33. `sort()` без компаратора й оператор `<` порівнюють рядки за кодами UTF-16. Українські літери `є`, `і`, `ї` мають коди `U+0454`, `U+0456`, `U+0457`, а `ґ` — `U+0491`, тобто вони лежать після `я` (`U+044F`), і такі слова опиняються в кінці списку. Великі літери мають менші коди за малі, тому «Борщ» стане перед «абрикос». Правильно — порівняння за правилами мови: `a.localeCompare(b, "uk")` або, для великих масивів, один `new Intl.Collator("uk")` і передача його методу `compare` в `sort`. Опції `numeric` і `sensitivity` додають природне сортування чисел і порівняння без регістру.

34. Один і той самий видимий текст може бути закодований різними послідовностями кодових точок: `é` як одна точка або як `e` плюс комбінований наголос; macOS у назвах файлів історично використовувала розкладену форму, а клавіатури зазвичай дають складену. Такі рядки не рівні через `===`, мають різну довжину й різні хеші, тож пошук, унікальність ключів і порівняння паролів чи логінів ламаються. `normalize("NFC")` перед збереженням і порівнянням приводить усе до складеної форми — це стандарт для вебу. `NFKC` додатково замінює сумісні символи (лігатури, повноширинні літери) — корисно для пошукових індексів і ідентифікаторів, але змінює текст, тому для зберігання вмісту не підходить.

35. У V8 `a + b` для довгих рядків створює rope (ConsString) — вузол із посиланнями на обидві частини без копіювання символів, тож накопичення через `+=` працює майже за лінійний час. Ціна платиться пізніше, коли рядок треба «сплющити» (індексація, регулярні вирази, передача в API): тоді копіюються всі символи, а дуже глибокі rope можуть бути повільнішими. `array.join("")` дає передбачуваний результат одним виділенням і зручний, коли частини вже лежать у масиві чи потрібен роздільник. На практиці обидва способи прийнятні; помилкою є хіба що квадратичні алгоритми, наприклад, неодноразове `str = str.slice(0, i) + ch + str.slice(i + 1)` у циклі по довгому рядку.

36. `Number(s)` перетворює весь рядок: пробіли по краях ігноруються, порожній рядок дає `0`, будь-які зайві символи — `NaN`; розуміє `0x`, `0b`, `0o`, експоненту й `Infinity`. `parseInt(s, radix)` читає ціле число з початку рядка й зупиняється на першому недозволеному символі (`"12px"` → `12`), без основи сприймає `0x` як шістнадцяткове. `parseFloat` так само читає дробове число з початку. Для валідації введення краще `Number` плюс перевірка `Number.isFinite` і окремо порожнього рядка: він не пропустить «12abc». `parseInt` з явною основою підходить, коли число навмисно стоїть на початку рядка (`"42px"`).

37. Один з розв'язків:

   ```js
   const segmenter = new Intl.Segmenter("uk", { granularity: "grapheme" });

   function truncate(text, max) {
     const graphemes = Array.from(segmenter.segment(text), (s) => s.segment);
     if (graphemes.length <= max) return text;
     return graphemes.slice(0, Math.max(0, max - 1)).join("") + "…";
   }

   console.log(truncate("Привіт, світе!", 8));
   console.log(truncate("👍🏽👍🏽👍🏽e\u0301", 3), truncate("ok", 5), truncate("abc", 1));
   console.log(truncate("😀😀😀", 2).isWellFormed());
   ```

   Перевірка:

   ```text
   ▶ Привіт,…
   ▶ 👍🏽👍🏽… ok …
   ▶ true
   ```

38. Один з розв'язків:

   ```js
   const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

   function reverseText(text) {
     return Array.from(segmenter.segment(text), (s) => s.segment)
       .reverse()
       .join("");
   }

   const input = "ab👍🏽e\u0301";
   console.log(reverseText(input), reverseText(input).length === input.length);
   console.log(input.split("").reverse().join("").isWellFormed());
   ```

   Перевірка:

   ```text
   ▶ é👍🏽ba true
   ▶ false
   ```

39. Один з розв'язків:

   ```js
   const translit = { а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu", я: "ia", "'": "", "’": "" };

   function slugify(title) {
     return title
       .toLowerCase()
       .replace(/[а-яієїґ'’]/g, (ch) => translit[ch] ?? ch)
       .normalize("NFD")
       .replace(/\p{M}/gu, "")
       .replace(/[^a-z0-9]+/g, "-")
       .replace(/^-+|-+$/g, "");
   }

   console.log(slugify("Привіт, Світе! Як справи?"));
   console.log(slugify("  Café — Crème Brûlée  "), slugify("Ґанок і п'ять їжаків"), JSON.stringify(slugify("!!!")));
   ```

   Перевірка:

   ```text
   ▶ pryvit-svite-iak-spravy
   ▶ cafe-creme-brulee ganok-i-piat-izhakiv ""
   ```

40. Один з розв'язків:

   ```js
   function isPalindrome(text) {
     const chars = [...text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")].filter((ch) => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(ch));
     for (let i = 0, j = chars.length - 1; i < j; i++, j--) if (chars[i] !== chars[j]) return false;
     return true;
   }

   console.log(isPalindrome("А роза упала на лапу Азора"), isPalindrome("Ésope reste ici et se repose"), isPalindrome("😀a😀"), isPalindrome("abc"));
   ```

   Перевірка:

   ```text
   ▶ true true true false
   ```

41. Один з розв'язків:

   ```js
   function countWords(text, locale = "uk") {
     const counts = new Map();
     for (const { segment, isWordLike } of new Intl.Segmenter(locale, { granularity: "word" }).segment(text)) {
       if (!isWordLike) continue;
       const word = segment.toLocaleLowerCase(locale);
       counts.set(word, (counts.get(word) ?? 0) + 1);
     }
     const collator = new Intl.Collator(locale);
     return new Map([...counts].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0])));
   }

   console.log(countWords("Кіт і пес. Пес, кіт, кіт! І ще їжак."));
   ```

   Перевірка:

   ```text
   ▶ Map(5) { 'кіт' => 3, 'і' => 2, 'пес' => 2, 'їжак' => 1, 'ще' => 1 }
   ```

42. Один з розв'язків:

   ```js
   function template(str, data) {
     return str.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, path) => {
       const value = path.split(".").reduce((obj, key) => (obj == null ? undefined : obj[key]), data);
       return value === undefined ? match : String(value);
     });
   }

   const data = { user: { name: "Ann", balance: "$&100" }, count: 0 };
   console.log(template("Hi, {{ user.name }}! Balance: {{user.balance}}. New: {{count}}. {{ missing.x }}", data));
   ```

   Перевірка:

   ```text
   ▶ Hi, Ann! Balance: $&100. New: 0. {{ missing.x }}
   ```

43. Один з розв'язків:

   ```js
   function camelToKebab(s) {
     return s
       .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
       .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
       .toLowerCase();
   }

   function kebabToCamel(s) {
     return s.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
   }

   for (const s of ["parseHTMLString", "item2Name", "simple", "XMLHttpRequest", "userID"]) console.log(s, "→", camelToKebab(s));
   console.log(kebabToCamel("parse-html-string"), kebabToCamel("background-color"));
   ```

   Перевірка:

   ```text
   ▶ parseHTMLString → parse-html-string
   ▶ item2Name → item2-name
   ▶ simple → simple
   ▶ XMLHttpRequest → xml-http-request
   ▶ userID → user-id
   ▶ parseHtmlString backgroundColor
   ```

44. Один з розв'язків:

   ```js
   function wrap(text, width) {
     const lines = [];
     let line = "";
     for (const word of text.split(/\s+/).filter(Boolean)) {
       let rest = [...word];
       while (rest.length > width) {
         if (line) {
           lines.push(line);
           line = "";
         }
         lines.push(rest.slice(0, width).join(""));
         rest = rest.slice(width);
       }
       const piece = rest.join("");
       if (!line) line = piece;
       else if ([...line].length + 1 + rest.length <= width) line += " " + piece;
       else {
         lines.push(line);
         line = piece;
       }
     }
     if (line) lines.push(line);
     return lines;
   }

   console.log(wrap("Рядок у JavaScript — незмінна послідовність кодів UTF-16 надзвичайнодовгеслово", 12));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'Рядок у',
   ▶   'JavaScript —',
   ▶   'незмінна',
   ▶   'послідовніст',
   ▶   'ь кодів',
   ▶   'UTF-16',
   ▶   'надзвичайнод',
   ▶   'овгеслово'
   ▶ ]
   ```

45. Один з розв'язків:

   ```js
   function compress(s) {
     let out = "";
     let prev = null;
     let count = 0;
     for (const ch of s) {
       if (ch === prev) count++;
       else {
         if (prev !== null) out += prev + count;
         prev = ch;
         count = 1;
       }
     }
     return prev === null ? "" : out + prev + count;
   }

   function decompress(s) {
     return s.replace(/(\D)(\d+)/gu, (_, ch, n) => ch.repeat(Number(n)));
   }

   for (const x of ["aaabcc", "😀😀😀a", "x".repeat(12) + "y", ""]) {
     const c = compress(x);
     console.log(JSON.stringify(c), decompress(c) === x);
   }
   ```

   Перевірка:

   ```text
   ▶ "a3b1c2" true
   ▶ "😀3a1" true
   ▶ "x12y1" true
   ▶ "" true
   ```

46. Один з розв'язків:

   ```js
   const RAW = Symbol("raw");
   const raw = (html) => ({ [RAW]: html });
   const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

   function safeHtml(strings, ...values) {
     return strings.reduce((out, part, i) => {
       if (i === values.length) return out + part;
       const v = values[i];
       return out + part + (v && typeof v === "object" && RAW in v ? v[RAW] : escapeHtml(v));
     }, "");
   }

   const comment = `<script>alert("x")</script> & 'quotes'`;
   console.log(safeHtml`<p title="${comment}">${comment}</p>${raw("<hr>")}`);
   ```

   Перевірка:

   ```text
   ▶ <p title="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quotes&#39;">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quotes&#39;</p><hr>
   ```

47. Один з розв'язків:

   ```js
   function levenshtein(a, b) {
     let s = [...a];
     let t = [...b];
     if (s.length < t.length) [s, t] = [t, s];
     let prev = Array.from({ length: t.length + 1 }, (_, j) => j);
     for (let i = 1; i <= s.length; i++) {
       const cur = [i];
       for (let j = 1; j <= t.length; j++) {
         cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
       }
       prev = cur;
     }
     return prev[t.length];
   }

   console.log(levenshtein("kitten", "sitting"), levenshtein("кіт", "кит"), levenshtein("😀a", "a😀"), levenshtein("", "abc"));
   ```

   Перевірка:

   ```text
   ▶ 3 1 2 3
   ```

48. Один з розв'язків:

   ```js
   function parseQuery(qs) {
     const result = {};
     for (const pair of qs.replace(/^\?/, "").split("&")) {
       if (!pair) continue;
       const eq = pair.indexOf("=");
       const decode = (s) => decodeURIComponent(s.replaceAll("+", " "));
       const key = decode(eq < 0 ? pair : pair.slice(0, eq));
       const value = eq < 0 ? true : decode(pair.slice(eq + 1));
       if (!(key in result)) result[key] = value;
       else result[key] = [].concat(result[key], value);
     }
     return result;
   }

   const qs = "?a=1&b=x%20y+z&a=2&flag&empty=&%D0%BA=%D1%97";
   console.log(parseQuery(qs));
   console.log(new URLSearchParams(qs).getAll("a"), new URLSearchParams(qs).get("b"));
   ```

   Перевірка:

   ```text
   ▶ { a: [ '1', '2' ], b: 'x y z', flag: true, empty: '', 'к': 'ї' }
   ▶ [ '1', '2' ] x y z
   ```

49. Один з розв'язків:

   ```js
   function maskCard(number) {
     const digits = number.replace(/[\s-]/g, "");
     if (!/^\d{12,19}$/.test(digits)) throw new RangeError("invalid card number");
     const masked = "*".repeat(digits.length - 4) + digits.slice(-4);
     return masked.replace(/(?<=.)(?=(?:.{4})+$)/g, " ");
   }

   console.log(maskCard("4111 1111 1111 1234"), maskCard("5500-0000-0000-0004"), maskCard("1234567890123"));
   try {
     maskCard("4111 abcd");
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ **** **** **** 1234 **** **** **** 0004 * **** **** 0123
   ▶ RangeError
   ```

50. Один з розв'язків:

   ```js
   function longestCommonPrefix(words) {
     if (words.length === 0) return "";
     let prefix = [...words[0]];
     for (const w of words.slice(1)) {
       const chars = [...w];
       let i = 0;
       while (i < prefix.length && i < chars.length && prefix[i] === chars[i]) i++;
       prefix = prefix.slice(0, i);
       if (prefix.length === 0) break;
     }
     return prefix.join("");
   }

   console.log(longestCommonPrefix(["interview", "internet", "interval"]), JSON.stringify(longestCommonPrefix(["a", "b"])));
   console.log(longestCommonPrefix(["😀😁x", "😀😂y"]), longestCommonPrefix([]) === "", longestCommonPrefix(["solo"]));
   ```

   Перевірка:

   ```text
   ▶ inter ""
   ▶ 😀 true solo
   ```

51. `▶ [ [ 3, 3 ], [ 6, 6 ], [ 3, 3 ], [ 4, 4 ] ]`

52. `▶ їж a abc`

   `encodeInto` пише лише цілі символи й каже, скільки кодових одиниць прочитав.

53. Межа шматка може пройти посеред багатобайтового символу, і обидві половини стануть `\uFFFD`. Потрібен `TextDecoder` зі `stream: true` (у Node — `setEncoding` потоку) або спершу з'єднати байти.

54. `▶ true true false`

55. `▶ a3b1c2 aaabcc 😀2`

   Без прапорця `u` емодзі розпалося б на половинки. Текст із цифрами так пакувати не можна: формат став би двозначним.

56. `▶ background-color-top backgroundColorTop`

57. `▶ Hi $& & Co, {{missing}}, {{toString}}`

   Функція заміни не тлумачить `$`, а `hasOwn` не пускає до успадкованого.

58. `▶ [ [ 'a', '1' ], [ 'b', 'x y' ], [ 'c', 'я' ] ] true`

59. `▶ bab bb a`

   Центрів `2n − 1`: на літері й між літерами. O(n²) часу, O(1) пам'яті; за O(n) уміє алгоритм Манакера.

60. `▶ false true 1`

   На початку стоїть BOM. `TextDecoder` прибирає його сам, а `readFile(path, "utf8")` у Node — ні.

61. `▶ [ 'img', 'img2', 'img2b', 'img10' ]`

62. `▶ <b><i></b> trimEnd`

   Теги всередині лишилися живими, а стара назва веде на функцію з новим іменем.

63. `++` — повторення без того, що повторювати, тобто синтаксична помилка. `new RegExp(RegExp.escape(input))`, а якщо вираз не потрібен — просто `text.includes(input)`.
