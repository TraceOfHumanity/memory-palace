# API регулярних виразів у JavaScript

Шаблон сам по собі нічого не робить — його виконують методи. У JavaScript їх дві родини: методи об'єкта `RegExp` (`exec`, `test`) і методи рядка, що приймають регулярку (`match`, `matchAll`, `search`, `replace`, `replaceAll`, `split`). Вони повертають різні форми результату, по-різному реагують на прапорці `g` і `y` і по-різному працюють з `lastIndex`. Саме тут більшість практичних помилок: `match` з `g` губить групи, `test` з `g` «мерехтить», `$1` у шаблонному рядку підставляє не те, а `split` з групами раптом повертає роздільники. Ця нотатка — повний довідник API з поясненням, що відбувається всередині кожного методу.

Пов'язані нотатки: [01-basics-and-engine.md](01-basics-and-engine.md), [03.1-groups-and-alternation.md](03.1-groups-and-alternation.md), [04-flags.md](04-flags.md), [09.1-validation-recipes.md](09.1-validation-recipes.md), [09.2-parsing-and-tokenizing.md](09.2-parsing-and-tokenizing.md), [String.md](../js/common/data-structures/String/String.md), [regexp.md](../js/common/regexp.md).

## 1. Карта методів

| Метод | Повертає | Без `g` | З `g` |
|---|---|---|---|
| `re.test(s)` | `boolean` | з позиції 0 | з `lastIndex`, оновлює його |
| `re.exec(s)` | масив збігу або `null` | перший збіг | наступний з `lastIndex` |
| `s.match(re)` | масив або `null` | як `exec` (з групами, `index`) | масив усіх збігів-рядків |
| `s.matchAll(re)` | ітератор масивів збігу | `TypeError` | усі збіги з групами |
| `s.search(re)` | індекс або `-1` | перший збіг | `g` ігнорується |
| `s.replace(re, r)` | новий рядок | перший збіг | усі збіги |
| `s.replaceAll(re, r)` | новий рядок | `TypeError` | усі збіги |
| `s.split(re, limit)` | масив | `g` не важливий | `g` не важливий |

```js
const s = "a1 b2";
const re = /([a-z])(\d)/;
const reG = /([a-z])(\d)/g;
console.log(re.test(s), re.exec(s)[0], s.match(re).length, s.match(reG), [...s.matchAll(reG)].length, s.search(re), s.replace(reG, "$2$1"), s.split(/\s/));
```

```text
▶ true a1 3 [ 'a1', 'b2' ] 2 0 1a 2b [ 'a1', 'b2' ]
```

## 2. `re.exec(str)` — базовий метод

`exec` повертає **масив збігу**: елемент 0 — увесь збіг, далі — групи; плюс властивості `index`, `input`, `groups` і (з `d`) `indices`. Якщо збігу немає — `null`.

```js
const m = /(?<word>\w+)@(\w+)/.exec("mail: ann@site ok");
console.log(m[0], m[1], m[2], m.index, m.input, m.groups, Array.isArray(m), m.length);
```

```text
▶ ann@site ann site 6 mail: ann@site ok [Object: null prototype] { word: 'ann' } true 3
```

Усі інші методи побудовані поверх `exec` (через `Symbol.match`, `Symbol.replace` тощо). Тому все, що треба знати про стан регулярки, — це поведінка `exec` з `lastIndex`.

### Цикл з `exec`

До появи `matchAll` всі збіги з групами отримували циклом `exec` з глобальною регуляркою. Рушій читає `lastIndex`, шукає з нього, а після успіху записує кінець збігу.

```js
const re = /(\w)=(\d+)/g;
const text = "a=1, b=22, c=333";
const found = [];
let m;
while ((m = re.exec(text)) !== null) found.push(`${m[1]}:${m[2]}@${m.index}/${re.lastIndex}`);
console.log(found, re.lastIndex);
```

```text
▶ [ 'a:1@0/3', 'b:22@5/9', 'c:333@11/16' ] 0
```

Після останнього невдалого пошуку `lastIndex` скидається в 0 — регулярка готова до нового рядка.

### Порожній збіг у циклі

Якщо шаблон може збігтися з порожнім рядком, `exec` поверне порожній збіг і **не** зсуне `lastIndex` — нескінченний цикл. `matchAll`, `match` з `g` і `replace` самі просувають позицію на один символ; у ручному циклі це треба робити самостійно.

```js
const re = /\d*/g;
const out = [];
let m;
let guard = 0;
while ((m = re.exec("a12b")) !== null && guard++ < 10) {
  out.push(`${JSON.stringify(m[0])}@${m.index}`);
  if (m[0] === "") re.lastIndex++;
}
console.log(out, [..."a12b".matchAll(/\d*/g)].map((x) => `${JSON.stringify(x[0])}@${x.index}`));
```

```text
▶ [ '""@0', '"12"@1', '""@3', '""@4' ] [ '""@0', '"12"@1', '""@3', '""@4' ]
```

## 3. `re.test(str)`

`test` — це `exec(str) !== null`, тож він так само читає і змінює `lastIndex` для `g` і `y`.

```js
const re = /a/g;
const words = ["a", "a", "a", "a"];
console.log(words.map((w) => re.test(w)), words.map((w) => /a/.test(w)));
```

```text
▶ [ true, false, true, false ] [ true, true, true, true ]
```

Правило: для перевірки «так/ні» використовувати регулярку **без** `g`.

## 4. `lastIndex` — повна поведінка

`lastIndex` — звичайна записувана властивість. Методи `exec`/`test` враховують її лише для `g` або `y`:

| Ситуація | Що відбувається з `lastIndex` |
|---|---|
| без `g`/`y` | ігнорується і не змінюється |
| збіг знайдено | = кінець збігу |
| збігу немає | = 0 |
| `lastIndex` > довжини рядка | невдача, = 0 |
| `y`: збігу саме в `lastIndex` немає | невдача, = 0 |

```js
const re = /o/g;
re.lastIndex = 10;
const r1 = re.test("foo");
const plain = /o/;
plain.lastIndex = 10;
const r2 = plain.test("foo");
console.log(r1, re.lastIndex, r2, plain.lastIndex);
```

```text
▶ false 0 true 10
```

Методи рядка керують станом самі:

- `match` з `g`, `replace` з `g`, `replaceAll` — скидають `lastIndex` у 0 перед роботою і лишають 0 після;
- `matchAll` працює з **копією** регулярки, тож оригінальний `lastIndex` не змінюється (але копія стартує з нього);
- `search` зберігає `lastIndex`, тимчасово ставить 0 і відновлює.

```js
const re = /\d/g;
re.lastIndex = 3;
const viaMatchAll = [..."1a2b3".matchAll(re)].map((m) => m[0]);
const afterMatchAll = re.lastIndex;
const viaMatch = "1a2b3".match(re);
console.log(viaMatchAll, afterMatchAll, viaMatch, re.lastIndex, "1a2b3".search(re), re.lastIndex);
```

```text
▶ [ '3' ] 3 [ '1', '2', '3' ] 0 0 0
```

## 5. `str.match(re)`

- **Без `g`** — те саме, що `re.exec(str)`: масив з групами, `index`, `input`, `groups`.
- **З `g`** — масив **рядків** усіх збігів, без груп і позицій. Немає збігів — `null` (а не `[]`).
- Аргумент-рядок перетворюється на регулярку: `"a.c".match(".")` шукає будь-який символ.

```js
const s = "x=1 y=2";
console.log(s.match(/(\w)=(\d)/), s.match(/(\w)=(\d)/g), s.match(/z/g), (s.match(/z/g) ?? []).length, "a.c".match(".")[0]);
```

```text
▶ [ 'x=1', 'x', '1', index: 0, input: 'x=1 y=2', groups: undefined ] [ 'x=1', 'y=2' ] null 0 a
```

Типова помилка — `str.match(re).length` без перевірки на `null`.

## 6. `str.matchAll(re)` — сучасний спосіб

Повертає **ітератор** масивів збігу (як у `exec`) для всіх збігів. Вимагає `g` (інакше `TypeError`), не змінює оригінальну регулярку, сам обробляє порожні збіги. Ітератор одноразовий.

```js
const it = "a1b22".matchAll(/(?<l>[a-z])(?<d>\d+)/g);
const first = it.next().value;
console.log(first[0], first.groups, first.index, [...it].map((m) => m.groups.d), [...it].length);
```

```text
▶ a1 [Object: null prototype] { l: 'a', d: '1' } 0 [ '22' ] 0
```

Зручні патерни:

```js
const text = "k1=v1;k2=v2;k3=v3";
const obj = Object.fromEntries(Array.from(text.matchAll(/(\w+)=(\w+)/g), (m) => [m[1], m[2]]));
const positions = Array.from("banana".matchAll(/a/g), (m) => m.index);
console.log(obj, positions, [..."".matchAll(/x/g)]);
```

```text
▶ { k1: 'v1', k2: 'v2', k3: 'v3' } [ 1, 3, 5 ] []
```

## 7. `str.search(re)`

Повертає індекс першого збігу або `-1`. Ігнорує `g`, не змінює `lastIndex`. Прапорець `y` враховує: шукає лише в позиції 0.

```js
console.log("hello world".search(/o/), "hello".search(/z/), "hello".search(/l/g), "ab".search(/b/y), "ba".search(/b/y));
```

```text
▶ 4 -1 2 -1 0
```

## 8. `str.replace` і `str.replaceAll`

### Рядок заміни: спецпослідовності

| Послідовність | Підставляє |
|---|---|
| `$$` | символ `$` |
| `$&` | увесь збіг |
| `` $` `` | текст **перед** збігом |
| `$'` | текст **після** збігу |
| `$1`…`$99` | групу за номером (`$01` = `$1`) |
| `$<name>` | іменовану групу |

Неіснуюча група (`$9` при двох групах) лишається буквальним текстом; група, що не брала участі, дає порожній рядок; `$<name>` без іменованих груп у шаблоні — буквально.

```js
const s = "John Smith";
console.log(s.replace(/(\w+) (\w+)/, "$2, $1"), s.replace(/\w+/, "[$&]"), "a-b".replace("-", "($`|$')"), s.replace(/(\w+)/, "$9"), "5".replace(/\d/, "$$$&"));
console.log("x".replace(/(?<n>x)/, "<$<n>|$<zz>>"), "x".replace(/x/, "$<n>"), "b".replace(/(a)?b/, "[$1]"));
```

```text
▶ Smith, John [John] Smith a(a|b)b $9 Smith $5
▶ <x|> $<n> []
```

Якщо **шаблон — рядок**, спецпослідовності в заміні все одно працюють (`$&`, `` $` ``…), а `$1` — буквально, бо груп немає.

### Пастка шаблонних рядків

`` `$1` `` у JavaScript — звичайний текст, а `` `${x}` `` — інтерполяція до виклику `replace`. Плутанина виникає, коли пишуть `` `${1}` `` або намагаються використати змінну групи в шаблонному рядку.

```js
const s = "2024-05";
console.log(s.replace(/(\d+)-(\d+)/, `$2/$1`), s.replace(/(\d+)-(\d+)/, `${2}/${1}`), s.replace(/(\d+)-(\d+)/, (_, y, m) => `${m}/${y}`));
```

```text
▶ 05/2024 2/1 05/2024
```

### Функція-замінник

Функція викликається для кожного збігу з аргументами:

`(match, p1, p2, …, offset, input, groups)`

- `groups` передається лише якщо в шаблоні є іменовані групи;
- значення, повернене функцією, перетворюється на рядок; спецпослідовності `$` у ньому **не** обробляються;
- кількість аргументів залежить від кількості груп, тому надійно брати `offset` і `input` з кінця.

```js
const s = "a1 b22";
console.log(s.replace(/([a-z])(\d+)/g, (m, l, d, offset, input) => `${l.toUpperCase()}${d.length}@${offset}/${input.length}`));
console.log(s.replace(/(?<l>[a-z])(?<d>\d+)/g, (...args) => JSON.stringify(args.at(-1))), "x".replace(/x/, () => "$&"));
```

```text
▶ A1@0/6 B2@3/6
▶ {"l":"a","d":"1"} {"l":"b","d":"22"} $&
```

Функція — правильний вибір, коли заміна залежить від збігу: обчислення, словник, екранування, умовна логіка.

```js
const prices = "apple 10, pear 7.5";
const dict = { apple: "яблуко", pear: "груша" };
console.log(prices.replace(/(\d+(?:\.\d+)?)/g, (n) => (Number(n) * 1.2).toFixed(2)), prices.replace(/[a-z]+/g, (w) => dict[w] ?? w));
```

```text
▶ apple 12.00, pear 9.00 яблуко 10, груша 7.5
```

### `replaceAll`

`replaceAll` з регуляркою вимагає `g` (`TypeError` без нього) і поводиться як `replace` з `g`. Його головна цінність — заміна **рядка** без регулярки й екранування.

```js
const path = "a.b.c";
console.log(path.replace(".", "/"), path.replaceAll(".", "/"), path.replace(/\./g, "/"), path.replace(/./g, "/"));
```

```text
▶ a/b.c a/b/c a/b/c /////
```

`path.replace(/./g, "/")` — неекранована крапка замінює **кожен** символ.

## 9. `str.split(separator, limit)`

- Розділювач-регулярка може бути будь-яким шаблоном; `g` не має значення.
- **Захоплювальні групи** в розділювачі вставляються в результат (група, що не брала участі, — `undefined`).
- `limit` обрізає результат до заданої кількості елементів.
- Порожній збіг ділить рядок на окремі символи (з `u` — на кодові точки).
- Збіг на початку чи в кінці дає порожні рядки на краях.

```js
console.log("a, b,c ,d".split(/\s*,\s*/), "a1b2c".split(/(\d)/), "a1b2c".split(/\d/, 2), ",a,".split(/,/), "a-b_c".split(/(-)|(_)/));
console.log("😀ab".split(""), "😀ab".split(/(?:)/u), "".split(/,/), "".split(""));
```

```text
▶ [ 'a', 'b', 'c', 'd' ] [ 'a', '1', 'b', '2', 'c' ] [ 'a', 'b' ] [ '', 'a', '' ] [ 'a', '-', undefined, 'b', undefined, '_', 'c' ]
▶ [ '\ud83d', '\ude00', 'a', 'b' ] [ '😀', 'a', 'b' ] [ '' ] []
```

## 10. Протокол `Symbol.*`: як рядкові методи викликають регулярку

Рядкові методи не знають про `RegExp` напряму: вони викликають на аргументі метод `[Symbol.match]`, `[Symbol.matchAll]`, `[Symbol.replace]`, `[Symbol.search]` або `[Symbol.split]`. `RegExp.prototype` реалізує всі п'ять. Це дозволяє підкласам і власним об'єктам підміняти поведінку.

```js
class LoggingRegExp extends RegExp {
  [Symbol.replace](str, replacement) {
    return `<${super[Symbol.replace](str, replacement)}>`;
  }
}
const reverser = { [Symbol.split]: (s) => [...s].reverse() };
console.log("abc".replace(new LoggingRegExp("b"), "X"), "abc".split(reverser), /a/[Symbol.search]("cat"));
```

```text
▶ <aXc> [ 'c', 'b', 'a' ] 1
```

Властивість `Symbol.match` також визначає, чи вважається об'єкт регуляркою: `startsWith`, `endsWith` і `includes` кидають `TypeError` для регулярок.

```js
let error = "";
try {
  "abc".startsWith(/a/);
} catch (e) {
  error = e.name;
}
const notRegex = /a/;
notRegex[Symbol.match] = false;
console.log(error, "/a/x".startsWith(notRegex));
```

```text
▶ TypeError true
```

## 11. Властивості об'єкта `RegExp`

| Властивість | Опис |
|---|---|
| `source` | текст шаблону (з екранованими `/` і переведеннями рядка); порожній — `(?:)` |
| `flags` | рядок прапорців у порядку `dgimsuvy` |
| `global`, `ignoreCase`, `multiline`, `dotAll`, `unicode`, `unicodeSets`, `sticky`, `hasIndices` | булеві геттери |
| `lastIndex` | записувана, позиція наступного пошуку |

```js
const re = new RegExp("a/b\n", "gi");
console.log(re.source, re.flags, String(re), new RegExp("").source, re.lastIndex, Object.keys(re), Object.getOwnPropertyNames(re));
```

```text
▶ a\/b\n gi /a\/b\n/gi (?:) 0 [] [ 'lastIndex' ]
```

`lastIndex` — єдина **власна** властивість екземпляра; решта — геттери прототипу.

### Застарілі статичні властивості

`RegExp.$1`…`$9`, `RegExp.lastMatch`, `RegExp.input` (`$_`) та інші зберігають дані останнього збігу глобально. Вони нестандартні за духом, ламаються при будь-якому проміжному пошуку і не працюють у підкласах. Не використовувати.

```js
/(\d)/.exec("x7");
const legacy = RegExp.$1;
"abc".replace(/b/, "B");
console.log(legacy, RegExp.$1, RegExp.lastMatch);
```

```text
▶ 7  b
```

## 12. Створення регулярок

### Літерал чи конструктор

| | Літерал `/…/` | `new RegExp(str, flags)` |
|---|---|---|
| коли компілюється | при розборі коду | під час виконання |
| синтаксична помилка | помилка всього скрипта | виняток, який можна зловити |
| динамічні частини | ні | так |
| екранування `\` | одинарне | подвійне в рядку (або `String.raw`) |
| `/` у шаблоні | `\/` | без екранування |

```js
const word = "c++";
const dynamic = new RegExp(`\\b${RegExp.escape(word)}(?!\\w)`, "gi");
const raw = new RegExp(String.raw`\d+\.\d+`);
console.log("C++ and c++20".match(dynamic), raw.source, raw.test("3.14"));
```

```text
▶ [ 'C++' ] \d+\.\d+ true
```

### Складання з частин

Великі шаблони читабельніше збирати з іменованих частин через `source`. Частини мають бути **самодостатніми** (взяті в `(?:…)`), щоб альтернації не «протекли».

```js
const part = {
  octet: /(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)/.source,
  port: /(?::(?<port>\d{1,5}))?/.source,
};
const host = new RegExp(`^(?<ip>${part.octet}(?:\\.${part.octet}){3})${part.port}$`);
console.log(host.exec("192.168.0.1:8080")?.groups, host.test("256.1.1.1"), host.exec("10.0.0.1").groups.port);
```

```text
▶ [Object: null prototype] { ip: '192.168.0.1', port: '8080' } false undefined
```

### Кешування

Літерал у функції створює новий об'єкт при кожному виклику, але рушій кешує скомпільований код, тож це дешево. Конструктор із тим самим рядком компілюється наново. Якщо шаблон динамічний і повторюється — кешуйте в `Map`.

```js
const cache = new Map();
const compiled = (src, flags = "") => {
  const key = `${flags}/${src}`;
  if (!cache.has(key)) cache.set(key, new RegExp(src, flags));
  return cache.get(key);
};
console.log(compiled("\\d+") === compiled("\\d+"), compiled("\\d+", "g") === compiled("\\d+"), cache.size);
```

```text
▶ true false 2
```

Кешовані регулярки з `g`/`y` — спільний стан; для них кешування небезпечне (див. розділ 4).

## 13. Який метод коли

| Потрібно | Метод |
|---|---|
| так/ні | `re.test(s)` без `g` |
| перший збіг з групами | `s.match(re)` без `g` або `re.exec(s)` |
| усі збіги-рядки | `s.match(re)` з `g` (`?? []`) |
| усі збіги з групами, позиціями | `s.matchAll(re)` |
| позиція першого збігу | `s.search(re)` |
| заміна | `s.replace(re, …)`; усіх — з `g` |
| заміна фіксованого тексту | `s.replaceAll("text", …)` |
| розбиття | `s.split(re)` |
| токенізація | `re.exec` з `y` у циклі |

## Кілька способів зрозуміти

**1. Як один двигун і кілька панелей керування.** Усе виконує `exec`; решта методів — обгортки, що по-різному налаштовують `lastIndex` і по-різному пакують результат: булеве значення, рядок, масив, ітератор.

**2. Як курсор у регулярці.** Регулярка з `g`/`y` — не чиста функція, а об'єкт з курсором `lastIndex`. Методи регулярки рухають курсор; методи рядка зазвичай скидають або копіюють його, щоб не залежати від стану.

**3. Як протокол.** `match`, `replace`, `split` не прив'язані до `RegExp`: вони питають об'єкт «чи вмієш ти `Symbol.replace`?». Регулярка вміє, рядок — ні (тоді спрацьовує проста рядкова логіка). Тому можна передати свій об'єкт.

**4. Як результат-масив з додатками.** Масив збігу — масив груп плюс метадані: `index`, `input`, `groups`, `indices`. `match` з `g` повертає «збіднений» результат — лише рядки; `matchAll` — повні масиви для кожного збігу.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `s.match(re).length` | `TypeError`, коли збігу немає | `(s.match(re) ?? []).length` |
| `match` з `g` для груп | груп немає | `matchAll` |
| `test`/`exec` з `g` на різних рядках | залишковий `lastIndex` | без `g` або `lastIndex = 0` |
| ручний цикл `exec` з порожнім збігом | нескінченний цикл | `lastIndex++` або `matchAll` |
| `` `${1}` `` замість `$1` | підставляється число | рядок `"$1"` або функція |
| `$` у тексті заміни-рядка | інтерпретується як спецпослідовність | `$$` або функція |
| `replace("a", …)` для всіх | лише перше входження | `replaceAll` або `/a/g` |
| `matchAll`/`replaceAll` з регуляркою без `g` | `TypeError` | додати `g` |
| `split` з групами в розділювачі | роздільники в результаті | `(?:…)` |
| `RegExp.$1` | глобальний стан, ламається | групи результату |
| `new RegExp(userInput)` | ін'єкція шаблону, ReDoS | `RegExp.escape` |

## Шпаргалка

```js
re.test(s) → bool               re.exec(s) → [m, g1…] + index input groups indices | null
s.match(re) → як exec; з g → [рядки] | null      s.matchAll(reG) → ітератор повних збігів
s.search(re) → index | -1       s.split(re, limit) — групи вставляються
s.replace(re, str|fn); replaceAll — лише з g або рядком
$$ $& $` $' $1 $<name>           fn(match, p1…, offset, input, groups?)
lastIndex: лише g/y; збіг → кінець; невдача → 0; matchAll копіює; search відновлює
new RegExp(`…${RegExp.escape(x)}…`, flags); частини — через .source у (?:…)
```

## Задачі для закріплення

У задачах доступна `show(m)` — компактне подання масиву збігу: `{ match, groups, index }` або `null`.

### Рівень 1. exec і test

**1.** Що виведе код?

```js
console.log(show(/(\w)(\d)?/.exec("--a7")), show(/(\w)(\d)?/.exec("--a")), show(/x/.exec("abc")));
```

**2.** Що виведе код?

```js
const m = /(?<y>\d{4})/.exec("in 2024!");
console.log(m.length, m.index, m.input, m.groups.y, Object.keys(m));
```

**3.** Що виведе код?

```js
const re = /\d+/g;
const s = "10 200 3";
console.log(re.exec(s)[0], re.lastIndex, re.exec(s)[0], re.lastIndex, re.exec(s)[0], re.lastIndex, re.exec(s), re.lastIndex);
```

**4.** Що виведе код?

```js
const re = /cat/gi;
console.log(["Cat", "cat", "CAT", "dog", "cat"].map((w) => re.test(w)));
```

**5.** Що виведе код?

```js
const re = /x/;
re.lastIndex = 5;
const g = /x/g;
g.lastIndex = 5;
console.log(re.test("x"), re.lastIndex, g.test("x"), g.lastIndex, g.test("x"), g.lastIndex);
```

**6.** Що виведе код?

```js
const re = /a*/g;
const out = [];
let m;
let guard = 0;
while ((m = re.exec("baa")) && guard++ < 6) {
  out.push(`${m[0]}@${m.index}`);
  if (!m[0]) re.lastIndex++;
}
console.log(out, guard);
```

### Рівень 2. match

**7.** Що виведе код?

```js
const s = "one 1 two 2";
console.log(s.match(/\d/), s.match(/\d/g), s.match(/(\w+) (\d)/g), s.match(/x/), s.match(/x/g));
```

**8.** Що виведе код?

```js
const count = (s, re) => (s.match(re) ?? []).length;
console.log(count("banana", /a/g), count("banana", /x/g), count("banana", /an/g), count("banana", /a/));
```

**9.** Що виведе код?

```js
let error = "";
try {
  "a+b".match("+");
} catch (e) {
  error = e.name;
}
console.log(error, "1.5".match(".")[0], "abc".match("b").index, "abc".match()[0] === "", "a+b".includes("+"));
```

**10.** Що виведе код?

```js
const re = /\w/g;
re.lastIndex = 2;
const r = "abc".match(re);
console.log(r, re.lastIndex, "abc".match(/\w/y), "abc".match(/b/y));
```

### Рівень 3. matchAll

**11.** Що виведе код?

```js
const s = "a=1;b=22";
console.log([...s.matchAll(/(\w)=(\d+)/g)].map((m) => [m[1], m[2], m.index]));
```

**12.** Що виведе код?

```js
const it = "x1y2z3".matchAll(/\d/g);
const a = it.next().value[0];
const rest = [...it].map((m) => m[0]);
console.log(a, rest, [...it], it.next());
```

**13.** Що виведе код?

```js
const re = /\d/g;
re.lastIndex = 2;
const r = [..."1a2b3".matchAll(re)].map((m) => m[0]);
console.log(r, re.lastIndex);
let error = "";
try {
  "abc".matchAll(/b/);
} catch (e) {
  error = e.name;
}
console.log(error, [..."abc".matchAll("b")].length);
```

**14.** Що виведе код?

```js
const rows = "id:1 name:Ann id:2 name:Bob";
const ids = Array.from(rows.matchAll(/id:(\d+)/g), (m) => Number(m[1]));
const pairs = Object.fromEntries(Array.from("a=1&b=2&a=3".matchAll(/(\w+)=(\w+)/g), (m) => [m[1], m[2]]));
console.log(ids, pairs);
```

**15.** Що виведе код?

```js
console.log([..."aaa".matchAll(/a*?/g)].map((m) => `${m[0]}@${m.index}`), [..."ab".matchAll(/(?:)/g)].length, [..."😀".matchAll(/(?:)/gu)].length);
```

### Рівень 4. search

**16.** Що виведе код?

```js
const re = /o/g;
re.lastIndex = 3;
console.log("foo".search(re), re.lastIndex, "foo".search("o."), "f.o".search("."), "f.o".search(/\./));
```

**17.** Що виведе код?

```js
console.log("ab".search(/b/y), "ba".search(/b/y), "abc".search(/(?=c)/), "".search(/^/), "abc".search(/$/));
```

### Рівень 5. replace: рядок заміни

**18.** Що виведе код?

```js
const s = "Hello World";
console.log(s.replace(/o/, "0"), s.replace(/o/g, "0"), s.replace("o", "0"), s.replaceAll("o", "0"), s.replace(/(\w+) (\w+)/, "$2 $1"));
```

**19.** Що виведе код?

```js
const s = "cost: 5";
console.log(s.replace(/\d/, "$$$&"), s.replace(/\d/, "$&$&"), s.replace(/\d/, "[$`]"), s.replace(/:/, "[$']"), s.replace(/\d/, "$"));
```

**20.** Що виведе код?

```js
const s = "ab";
console.log(s.replace(/(a)(b)/, "$3"), s.replace(/(a)(b)/, "$10"), s.replace(/(a)(b)/, "$02$01"), s.replace(/(a)(b)/, "$0"), s.replace("a", "$1"));
```

**21.** Що виведе код?

```js
console.log("x".replace(/(?<n>x)/, "$<n>$<n>"), "x".replace(/(?<n>x)/, "$<m>|"), "x".replace(/(x)/, "$<n>"), "x".replace(/(?<n>y)?x/, "[$<n>]"));
```

**22.** Що виведе код?

```js
const s = "2024-05-17";
const re = /(\d+)-(\d+)-(\d+)/;
console.log(s.replace(re, `$3.$2.$1`), s.replace(re, `${3}.${2}.${1}`), s.replace(re, "$3.$2.$1".toUpperCase()));
```

**23.** Що виведе код?

```js
const s = "a.b.c";
console.log(s.replace(".", "-"), s.replace(/./, "-"), s.replace(/\./g, "-"), s.replace(/./g, "-"), s.replaceAll(".", "-"));
```

### Рівень 6. replace: функція

**24.** Що виведе код?

```js
const s = "a1b22";
console.log(s.replace(/\d+/g, (m) => m * 2), s.replace(/\d+/g, (m) => m.length), s.replace(/(\d)/g, (_, d, off) => `[${d}@${off}]`));
```

**25.** Що виведе код?

```js
const args = [];
"xy".replace(/(x)(z)?/, (...a) => {
  args.push(a);
  return "";
});
const named = [];
"xy".replace(/(?<p>x)/, (...a) => {
  named.push(a.length, typeof a.at(-1));
  return "";
});
console.log(args[0], named);
```

**26.** Що виведе код?

```js
console.log("x".replace(/x/, () => "$&"), "x".replace(/x/, "$&$&"), "x".replace(/x/, () => undefined), "x".replace(/x/, () => 42), "x".replace(/x/, () => null));
```

**27.** Що виведе код?

```js
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
console.log(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`));
```

**28.** Що виведе код?

```js
const tpl = "Hi {{ name }}, you have {{count}} new {{ missing }}.";
const data = { name: "Ann", count: 3 };
console.log(tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key) => (key in data ? String(data[key]) : m)));
```

**29.** Що виведе код?

```js
let n = 0;
const r = "a-b-c".replace(/-/g, () => ++n);
const calls = [];
"aaa".replace(/a/g, (m, off) => {
  calls.push(off);
  return m;
});
console.log(r, n, calls);
```

### Рівень 7. replaceAll і split

**30.** Що виведе код?

```js
const s = "1+1=2";
console.log(s.replaceAll("1", "one"), s.replaceAll("+", " plus "), s.replaceAll(/1/g, "I"), s.replaceAll("", "|"));
```

**31.** Що виведе код?

```js
console.log("a1b2c3".split(/\d/), "a1b2c3".split(/\d/, 2), "a1b2c3".split(/(\d)/, 3), "a1b2c3".split(/\d/, 0), "abc".split(/b/, -1));
```

**32.** Що виведе код?

```js
console.log("2024-05-17".split(/-/), "2024-05-17".split(/(-)/), "a, b;c".split(/[,;]\s*/), "a  b".split(" "), "a  b".split(/ +/));
```

**33.** Що виведе код?

```js
console.log(",a,,b,".split(","), ",a,,b,".split(/,+/), ",a,,b,".split(/,+/).filter(Boolean), "abc".split(/(?=b)/), "abc".split(/(b)?/));
```

### Рівень 8. Symbol-протокол і властивості

**34.** Що виведе код?

```js
const upper = { [Symbol.replace]: (s, r) => s.toUpperCase() + r };
const finder = { [Symbol.search]: (s) => s.length };
console.log("abc".replace(upper, "!"), "abc".search(finder), "abc".replace("b", upper));
```

**35.** Що виведе код?

```js
class Counted extends RegExp {
  calls = 0;
  exec(s) {
    this.calls++;
    return super.exec(s);
  }
}
const re = new Counted("a", "g");
const r = "banana".match(re);
console.log(r, re.calls, re.test("a"), re.calls);
```

**36.** Що виведе код?

```js
const re = /a\/b/gi;
console.log(re.source, re.flags, String(re), re.lastIndex, Object.getOwnPropertyNames(re), "source" in re, Object.hasOwn(re, "source"));
```

**37.** Що виведе код?

```js
const results = [];
for (const fn of [() => "abc".includes(/b/), () => "abc".endsWith("c"), () => "a/b/".startsWith(Object.assign(/a/, { [Symbol.match]: false }))]) {
  try {
    results.push(fn());
  } catch (e) {
    results.push(e.name);
  }
}
console.log(results);
```

### Рівень 9. Створення

**38.** Що виведе код?

```js
const ext = "tar.gz";
const bad = new RegExp(`\\.${ext}$`);
const good = new RegExp(`\\.${RegExp.escape(ext)}$`);
console.log(bad.test("a.tarXgz"), good.test("a.tarXgz"), good.test("a.tar.gz"), good.source);
```

**39.** Що виведе код?

```js
const digit = /\d/.source;
const year = new RegExp(`^${digit}{4}$`);
const alt = new RegExp(`^${/a|b/.source}$`);
const altSafe = new RegExp(`^(?:${/a|b/.source})$`);
console.log(year.test("2024"), alt.test("ax"), altSafe.test("ax"), altSafe.test("b"));
```

**40.** Що виведе код?

```js
const make = () => /x/g;
const a = make();
const b = make();
a.lastIndex = 1;
console.log(a === b, a.source === b.source, b.lastIndex, new RegExp("x", "g") === new RegExp("x", "g"));
```

**41.** Що виведе код?

```js
const m = "k=v".match(/(?<key>\w)=(?<val>\w)/d);
const { key, val } = m.groups;
console.log(key, val, m.indices.groups.val, "k=v".match(/(?<key>\w)=/g));
```

### Рівень 10. Питання

**42.** Чим відрізняються `match` з `g`, `match` без `g`, `matchAll` і цикл `exec`?

**43.** Які спецпослідовності підтримує рядок заміни і коли краще функція?

**44.** Як різні методи взаємодіють з `lastIndex` і як уникнути помилок стану?

**45.** Чому захоплювальні групи в роздільнику `split` змінюють результат і як цим користуватися?

**46.** Літерал чи `new RegExp` — що вибрати і як безпечно будувати шаблон динамічно?

### Рівень 11. Практика

**47.** Напишіть `replaceWithContext(text, re, fn)` — аналог `replace`, де функція отримує один об'єкт `{ match, groups, index, before, after }` (`groups` — масив нумерованих груп, `before`/`after` — до 5 символів контексту). Регулярка може бути без `g` — тоді замінюється лише перший збіг.

**48.** Реалізуйте `myMatchAll(str, re)` — генератор, що поводиться як `String.prototype.matchAll`: кидає `TypeError` без `g`, працює з копією регулярки (оригінальний `lastIndex` не змінюється), правильно просуває позицію після порожніх збігів з урахуванням прапорця `u` (не розрізати сурогатні пари). Порівняйте з вбудованим.

**49.** Напишіть `interpolate(template, data)` для шаблонів з `${path.to.value}` і фільтрами `${name | upper}`, `${price | fixed:2}`: шлях з крапками, необов'язковий ланцюжок фільтрів через `|`. Невідомий шлях залишає плейсхолдер як є; екранування `\${...}` виводить текст буквально. Використайте одну регулярку з lookbehind і функцію-замінник.

**50.** Напишіть `splitKeep(text, re, mode)`, що розбиває рядок по роздільнику-регулярці (без груп) і зберігає роздільники: `mode = "separate"` — окремими елементами, `"left"` — приклеєними до попередньої частини, `"right"` — до наступної. Використайте `split` з групою для `"separate"` і `matchAll` для інших режимів. Порожні частини відкидайте.

### Відповіді

1. `▶ { match: 'a7', groups: [ 'a', '7' ], index: 2 } { match: 'a', groups: [ 'a', undefined ], index: 2 } null`

2. `▶ 2 3 in 2024! 2024 [ '0', '1', 'index', 'input', 'groups' ]`

3. `▶ 10 2 200 6 3 8 null 0`

4. `▶ [ true, false, true, false, true ]`

5. `▶ true 5 false 0 true 1`

6. `▶ [ '@0', 'aa@1', '@3' ] 3`

7. `▶ [ '1', index: 4, input: 'one 1 two 2', groups: undefined ] [ '1', '2' ] [ 'one 1', 'two 2' ] null null`

8. `▶ 3 0 2 1`

9. `▶ SyntaxError 1 1 true true`

10. `▶ [ 'a', 'b', 'c' ] 0 [ 'a', index: 0, input: 'abc', groups: undefined ] null`

11. `▶ [ [ 'a', '1', 0 ], [ 'b', '22', 4 ] ]`

12. `▶ 1 [ '2', '3' ] [] { value: undefined, done: true }`

13. Результат:

   ```text
   ▶ [ '2', '3' ] 2
   ▶ TypeError 1
   ```

14. `▶ [ 1, 2 ] { a: '3', b: '2' }`

15. `▶ [ '@0', '@1', '@2', '@3' ] 3 2`

16. `▶ 1 3 1 0 1`

17. `▶ -1 0 2 0 3`

18. `▶ Hell0 World Hell0 W0rld Hell0 World Hell0 W0rld World Hello`

19. `▶ cost: $5 cost: 55 cost: [cost: ] cost[ 5] 5 cost: $`

20. `▶ $3 a0 ba $0 $1b`

21. `▶ xx | $<n> []`

22. `▶ 17.05.2024 3.2.1 17.05.2024`

23. `▶ a-b.c -.b.c a-b-c ----- a-b-c`

24. `▶ a2b44 a1b2 a[1@1]b[2@3][2@4]`

25. `▶ [ 'x', 'x', undefined, 0, 'xy' ] [ 5, 'object' ]`

26. `▶ $& xx undefined 42 null`

27. `▶ &lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;`

28. `▶ Hi Ann, you have 3 new {{ missing }}.`

29. `▶ a1b2c 2 [ 0, 1, 2 ]`

30. `▶ one+one=2 1 plus 1=2 I+I=2 |1|+|1|=|2|`

31. `▶ [ 'a', 'b', 'c', '' ] [ 'a', 'b' ] [ 'a', '1', 'b' ] [] [ 'a', 'c' ]`

32. `▶ [ '2024', '05', '17' ] [ '2024', '-', '05', '-', '17' ] [ 'a', 'b', 'c' ] [ 'a', '', 'b' ] [ 'a', 'b' ]`

33. `▶ [ '', 'a', '', 'b', '' ] [ '', 'a', 'b', '' ] [ 'a', 'b' ] [ 'a', 'bc' ] [ 'a', 'b', 'c' ]`

34. `▶ ABC! 3 a[object Object]c`

35. `▶ [ 'a', 'a', 'a' ] 4 true 5`

36. `▶ a\/b gi /a\/b/gi 0 [ 'lastIndex' ] true false`

37. `▶ [ 'TypeError', true, false ]`

38. `▶ true false true \.\x74ar\.gz$`

39. `▶ true true false true`

40. `▶ false true 0 false`

41. `▶ k v [ 2, 3 ] [ 'k=' ]`

42. `str.match(re)` без `g` повертає те саме, що `re.exec(str)`: масив першого збігу з групами та властивостями `index`, `input`, `groups` (і `indices` з `d`), або `null`. З `g` метод змінює форму результату: повертає масив рядків усіх збігів без груп і позицій, або `null`, якщо збігів немає, — тому групи при глобальному пошуку через `match` втрачаються. `str.matchAll(re)` вимагає `g` і повертає ітератор повних масивів збігу для кожного входження, тобто поєднує глобальність з групами; він працює з копією регулярки, тож не змінює її `lastIndex`, і сам просуває позицію після порожніх збігів. Цикл `while ((m = re.exec(s)))` з глобальною регуляркою дає ті самі дані, що й `matchAll`, але вручну: потрібно стежити за `lastIndex`, обробляти порожні збіги (інакше нескінченний цикл) і пам'ятати, що регулярка після циклу змінена. Сьогодні цикл `exec` потрібен лише для токенізаторів з `y`, де позицію керують явно, а для збору всіх збігів — `matchAll`.

43. У рядку заміни `replace`/`replaceAll` працюють: `$$` — символ долара, `$&` — увесь збіг, `` $` `` — текст перед збігом, `$'` — текст після збігу, `$1`…`$99` — захоплювальні групи за номером (двоцифрові номери трактуються як група, якщо вона існує, інакше як однозначний номер плюс цифра), `$<name>` — іменована група. Неіснуюча група лишається буквальним текстом, група, що не брала участі, дає порожній рядок. Функцію-замінник варто використовувати, коли заміна залежить від вмісту збігу: арифметика, пошук у словнику, зміна регістру, умовна логіка, екранування. Функція отримує `(match, p1, …, pN, offset, input, groups)`; повернене значення перетворюється на рядок, і спецпослідовності `$` у ньому не обробляються, що робить функцію ще й безпечним способом вставити текст, який містить `$`. Типова пастка — шаблонний рядок `` `${1}` ``, де JavaScript інтерполює число до виклику `replace`, тоді як `` `$1` `` залишає `$1` для `replace`.

44. `lastIndex` має значення лише для регулярок з `g` або `y`. Методи регулярки `exec` і `test` читають його як стартову позицію, а після роботи записують кінець збігу або 0 при невдачі; тому повторні виклики на тій самій регулярці продовжують з попереднього місця. Методи рядка керують станом самі: `match` з `g`, `replace` з `g` і `replaceAll` скидають `lastIndex` у 0 перед роботою і лишають 0; `search` запам'ятовує значення, ставить 0 і відновлює; `matchAll` створює копію регулярки, що стартує з поточного `lastIndex`, а оригінал не змінює; `match` без `g` з `y` стартує з `lastIndex`. Помилки виникають, коли глобальну регулярку використовують через `test`/`exec` на кількох рядках (фільтрація масиву, валідація в циклі) або коли її зберігають у спільній константі модуля. Рецепти: для «так/ні» — регулярка без `g`; для всіх збігів — `matchAll`; для ручних циклів — локальна регулярка або явне `re.lastIndex = 0` перед стартом.

45. Специфікація `split` для регулярок вимагає вставляти значення всіх захоплювальних груп кожного збігу роздільника між частинами рядка. Так `"a1b2c".split(/(\d)/)` дає `["a", "1", "b", "2", "c"]`, а група, що не брала участі (наприклад, в одній з гілок альтернації), додає `undefined`. Це зручно, коли роздільники потрібні: розбити вираз на числа й оператори, зберігши оператори; розбити текст на речення разом з розділовими знаками; розбити шлях, зберігши тип роздільника. Якщо ж роздільники не потрібні, а дужки використані лише для групування, їх роблять незахоплювальними `(?:…)`, інакше в результаті з'являться зайві елементи. Також варто пам'ятати про інші особливості: `limit` обрізає результат, враховуючи вставлені групи; збіг роздільника на краях рядка дає порожні рядки на початку чи в кінці; порожній збіг (`/(?:)/`) ділить рядок на символи, і лише з прапорцем `u` — на кодові точки, без розрізання емодзі.

46. Літерал `/…/` компілюється під час розбору коду: синтаксичну помилку видно одразу, зворотні слеші пишуться один раз, а рушій кешує скомпільований код, тож літерал усередині функції дешевий. Його беруть завжди, коли шаблон відомий заздалегідь. Конструктор `new RegExp(source, flags)` потрібен, коли шаблон залежить від даних: пошуковий запит, список слів, розширення файлу, конфігурація. Тут три правила. Перше — екранувати все, що є даними, а не синтаксисом: `RegExp.escape(text)` у сучасних середовищах або заміна метасимволів; інакше крапки й дужки змінять зміст, незакрита дужка кине `SyntaxError`, а спеціально підібраний ввід може спричинити ReDoS. Друге — пам'ятати про подвійне екранування в рядкових літералах (`"\\d"`) або використовувати `String.raw`. Третє — збираючи шаблон з частин через `.source`, брати кожну частину в `(?:…)`, щоб альтернація всередині не поширилася на сусідні частини. Створення в циклі з тим самим рядком варто кешувати, але не кешувати регулярки з `g`/`y`, якщо їх використовують через `exec`/`test`.

47. Один з розв'язків:

   ```js
   function replaceWithContext(text, re, fn) {
     return text.replace(re, (...args) => {
       const hasNamed = typeof args.at(-1) === "object" && args.at(-1) !== null;
       const tail = hasNamed ? 3 : 2;
       const match = args[0];
       const groups = args.slice(1, -tail);
       const index = args.at(-tail);
       return fn({
         match,
         groups,
         index,
         before: text.slice(Math.max(0, index - 5), index),
         after: text.slice(index + match.length, index + match.length + 5),
       });
     });
   }

   const text = "x=10, y=20, z=30";
   console.log(replaceWithContext(text, /(\w)=(\d+)/g, ({ groups: [k, v], before }) => `${k.toUpperCase()}:${v}${before ? "" : "!"}`));
   console.log(replaceWithContext(text, /(?<k>\w)=(\d+)/, ({ match, after, index }) => `[${match}|${after}|${index}]`));
   ```

   Перевірка:

   ```text
   ▶ X:10!, Y:20, Z:30
   ▶ [x=10|, y=2|0], y=20, z=30
   ```

48. Один з розв'язків:

   ```js
   function* myMatchAll(str, re) {
     if (!re.flags.includes("g")) throw new TypeError("myMatchAll requires a global RegExp");
     const copy = new RegExp(re, re.flags);
     copy.lastIndex = re.lastIndex;
     const unicode = re.unicode || re.unicodeSets;
     let m;
     while ((m = copy.exec(str)) !== null) {
       yield m;
       if (m[0] === "") {
         const i = copy.lastIndex;
         const cp = str.codePointAt(i);
         copy.lastIndex = i + (unicode && cp > 0xffff ? 2 : 1);
       }
     }
   }

   const cases = [["a1b22", /\d+/g], ["😀x", /(?:)/gu], ["😀x", /(?:)/g], ["aaa", /a*?/g]];
   for (const [s, re] of cases) {
     const ours = [...myMatchAll(s, re)].map((m) => m.index);
     const native = [...s.matchAll(re)].map((m) => m.index);
     console.log(JSON.stringify(ours), JSON.stringify(ours) === JSON.stringify(native));
   }
   let error = "";
   try {
     [...myMatchAll("x", /x/)];
   } catch (e) {
     error = e.name;
   }
   const g = /x/g;
   g.lastIndex = 1;
   [...myMatchAll("xx", g)];
   console.log(error, g.lastIndex);
   ```

   Перевірка:

   ```text
   ▶ [1,3] true
   ▶ [0,2,3] true
   ▶ [0,1,2,3] true
   ▶ [0,1,2,3] true
   ▶ TypeError 1
   ```

49. Один з розв'язків:

   ```js
   const filters = {
     upper: (v) => String(v).toUpperCase(),
     lower: (v) => String(v).toLowerCase(),
     fixed: (v, d = "0") => Number(v).toFixed(Number(d)),
   };

   function interpolate(template, data) {
     return template
       .replace(/(?<!\\)\$\{\s*([\w.]+)\s*((?:\|\s*\w+(?::[\w.]+)?\s*)*)\}/g, (m, path, chain) => {
         const value = path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), data);
         if (value === undefined) return m;
         return [...chain.matchAll(/\|\s*(\w+)(?::([\w.]+))?/g)].reduce((v, [, name, arg]) => (filters[name] ? filters[name](v, arg) : v), value);
       })
       .replace(/\\(\$\{)/g, "$1");
   }

   const data = { user: { name: "Ann" }, price: 12.345, items: [{ title: "pen" }] };
   console.log(interpolate("Hi ${user.name | upper}, total ${ price | fixed:2 }, first: ${items.0.title}.", data));
   console.log(interpolate("Unknown ${user.age}, literal \\${user.name}, raw ${price}", data));
   ```

   Перевірка:

   ```text
   ▶ Hi ANN, total 12.35, first: pen.
   ▶ Unknown ${user.age}, literal ${user.name}, raw 12.345
   ```

50. Один з розв'язків:

   ```js
   function splitKeep(text, re, mode = "separate") {
     if (mode === "separate") return text.split(new RegExp(`(${re.source})`, re.flags.replace("g", ""))).filter(Boolean);
     const out = [];
     let last = 0;
     for (const m of text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))) {
       if (mode === "left") {
         out.push(text.slice(last, m.index + m[0].length));
         last = m.index + m[0].length;
       } else {
         out.push(text.slice(last, m.index));
         last = m.index;
       }
     }
     out.push(text.slice(last));
     return out.filter(Boolean);
   }

   const t = "Hi! How are you? Fine. Thanks";
   console.log(splitKeep(t, /[.!?]\s*/, "separate"));
   console.log(splitKeep(t, /[.!?]\s*/, "left"));
   console.log(splitKeep("a+b-c", /[+-]/, "right"));
   ```

   Перевірка:

   ```text
   ▶ [ 'Hi', '! ', 'How are you', '? ', 'Fine', '. ', 'Thanks' ]
   ▶ [ 'Hi! ', 'How are you? ', 'Fine. ', 'Thanks' ]
   ▶ [ 'a', '+b', '-c' ]
   ```
