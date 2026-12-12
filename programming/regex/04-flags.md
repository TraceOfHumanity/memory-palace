# Прапорці: g, i, m, s, u, v, y, d

**Прапорці** (flags) змінюють поведінку всього регулярного виразу: чи шукати всі збіги, чи враховувати регістр, як трактувати кінці рядків і крапку, у яких одиницях рахувати символи, звідки починати пошук і чи повертати позиції груп. У JavaScript вісім прапорців; їх записують після закривального слеша літерала (`/x/gi`) або другим аргументом конструктора (`new RegExp("x", "gi")`). Частина прапорців (`i`, `m`, `s`) з ES2025 може застосовуватися до фрагмента шаблону ([03.1-groups-and-alternation.md](03.1-groups-and-alternation.md)). Прапорці `g` і `y` роблять об'єкт регулярки **станним** — ця пастка детально розібрана в [05-javascript-api.md](05-javascript-api.md); Unicode-аспекти `u`/`v` — у [06-unicode.md](06-unicode.md).

Пов'язані нотатки: [02.1-character-classes.md](02.1-character-classes.md), [02.2-anchors-and-boundaries.md](02.2-anchors-and-boundaries.md), [03.1-groups-and-alternation.md](03.1-groups-and-alternation.md), [05-javascript-api.md](05-javascript-api.md), [06-unicode.md](06-unicode.md), [09.2-parsing-and-tokenizing.md](09.2-parsing-and-tokenizing.md).

## 1. Огляд

| Прапорець | Властивість | Що змінює | З'явився |
|---|---|---|---|
| `g` | `global` | шукати всі збіги; `lastIndex` | ES3 |
| `i` | `ignoreCase` | без урахування регістру | ES3 |
| `m` | `multiline` | `^` і `$` на межах рядків | ES3 |
| `s` | `dotAll` | `.` збігається і з переведенням рядка | ES2018 |
| `u` | `unicode` | кодові точки, `\u{…}`, `\p{…}`, суворий синтаксис | ES2015 |
| `v` | `unicodeSets` | усе з `u` + операції над множинами, рядки в класах | ES2024 |
| `y` | `sticky` | збіг лише з позиції `lastIndex` | ES2015 |
| `d` | `hasIndices` | позиції груп у `indices` | ES2022 |

```js
const re = new RegExp("a", "yvsmigd");
console.log(re.flags, re.global, re.ignoreCase, re.multiline, re.dotAll, re.unicode, re.unicodeSets, re.sticky, re.hasIndices);
```

```text
▶ dgimsvy true true true true false true true true
```

Властивість `flags` завжди повертає прапорці в алфавітному порядку `dgimsuvy`, незалежно від порядку запису. Повторений, невідомий прапорець або `u` разом з `v` — `SyntaxError`.

```js
const tryFlags = (f) => {
  try {
    return new RegExp("a", f).flags;
  } catch (e) {
    return e.name;
  }
};
console.log(tryFlags("gig"), tryFlags("uv"), tryFlags("x"), tryFlags("G"), tryFlags("smig"), tryFlags(""));
```

```text
▶ SyntaxError SyntaxError SyntaxError SyntaxError gims
```

### Копіювання з іншими прапорцями

`new RegExp(re, flags)` створює **нову** регулярку з тим самим шаблоном і новими прапорцями (старі замінюються, а не доповнюються). `new RegExp(re)` копіює прапорці. `RegExp(re)` без `new` повертає **той самий** об'єкт, якщо прапорці не задано.

```js
const base = /a/gi;
console.log(new RegExp(base, "m").flags, new RegExp(base).flags, new RegExp(base) === base, RegExp(base) === base, new RegExp(base, base.flags + "y").flags);
```

```text
▶ m gi false true giy
```

## 2. `g` — глобальний пошук

Без `g` методи шукають **перший** збіг. З `g`:

- `str.match(re)` повертає масив **усіх** збігів (без груп та індексів);
- `str.replace(re, …)` замінює всі;
- `str.matchAll(re)` і `str.replaceAll(re, …)` **вимагають** `g` (інакше `TypeError`);
- `re.exec` і `re.test` починають з `lastIndex` і оновлюють його.

```js
const s = "a1 b2 c3";
console.log(s.match(/\d/), s.match(/\d/g), s.replace(/\d/, "#"), s.replace(/\d/g, "#"));
let error = "";
try {
  s.matchAll(/\d/);
} catch (e) {
  error = e.constructor.name;
}
console.log(error);
```

```text
▶ [ '1', index: 1, input: 'a1 b2 c3', groups: undefined ] [ '1', '2', '3' ] a# b2 c3 a# b# c#
▶ TypeError
```

`g` робить регулярку **станною**: `lastIndex` запам'ятовує, звідки шукати наступного разу. Повторний `test` на тому самому об'єкті дає «мерехтливі» результати:

```js
const re = /a/g;
console.log(re.test("a"), re.lastIndex, re.test("a"), re.lastIndex, re.test("a"));
```

```text
▶ true 1 false 0 true
```

Правило: не використовувати `test`/`exec` з `g` для перевірок «так/ні»; не зберігати глобальні регулярки в спільних константах, якщо їх використовують через `exec`/`test`. Детально — [05-javascript-api.md](05-javascript-api.md).

## 3. `i` — без урахування регістру

З `i` літерали, класи й зворотні посилання порівнюються без урахування регістру. Без `u`/`v` використовуються прості правила `toUpperCase` для кожного символу; з `u`/`v` — **згортання регістру Unicode** (case folding), яке враховує спеціальні пари.

```js
console.log(/ПРИВІТ/i.test("привіт"), /[a-z]+/i.exec("HeLLo")[0], /(\w)\1/i.test("aA"), /ǅ/i.test("ǆ"));
console.log(/ß/i.test("ẞ"), /ß/iu.test("ẞ"), /K/i.test("k"), /K/iu.test("k"), /ſ/i.test("s"), /ſ/iu.test("s"));
```

```text
▶ true HeLLo true true
▶ false true false true false true
```

Чого `i` **не** робить:

- не робить `ß` рівним `SS` і `ﬁ` рівним `fi` — порівнюються окремі символи, а не рядки;
- не враховує мову: турецькі `ı`/`İ` не відповідають `I`/`i` (на відміну від `toLocaleLowerCase("tr")`);
- не ігнорує діакритику: `é` ≠ `e` (для цього — нормалізація і видалення `\p{M}`, [06-unicode.md](06-unicode.md)).

```js
console.log(/ß/i.test("SS"), /ı/i.test("I"), /ı/iu.test("I"), /e/i.test("É"), "café".normalize("NFD").replace(/\p{M}/gu, "") === "cafe");
```

```text
▶ false false false false true
```

## 4. `m` — построкові якорі

`m` змінює лише `^` і `$`: вони збігаються на межах кожного рядка (`\n`, `\r`, `\u2028`, `\u2029`). Крапку `m` **не** змінює. Деталі — [02.2-anchors-and-boundaries.md](02.2-anchors-and-boundaries.md).

```js
const t = "a=1\nb=2\nc=3";
console.log(t.match(/^\w=\d$/g), t.match(/^\w=\d$/gm), t.match(/^(\w)=/gm).map((x) => x[0]), /a=1.b=2/m.test(t));
```

```text
▶ null [ 'a=1', 'b=2', 'c=3' ] [ 'a', 'b', 'c' ] false
```

## 5. `s` — dotAll

`s` змушує `.` збігатися з будь-яким символом, включно з `\n`, `\r`, `\u2028`, `\u2029`. Без нього для «будь-якого символу» пишуть `[\s\S]` або `[^]`.

```js
const html = "<p>\n  text\n</p>";
console.log(/<p>.*<\/p>/.test(html), /<p>.*<\/p>/s.test(html), /<p>[\s\S]*<\/p>/.test(html), /<p>(.*)<\/p>/s.exec(html)[1].trim());
```

```text
▶ false true true text
```

`s` і `m` незалежні й часто потрібні разом: `/^BEGIN$.*?^END$/ms` — блок між рядками-маркерами.

```js
const doc = "x\nBEGIN\nline 1\nline 2\nEND\ny";
console.log(doc.match(/^BEGIN$.*?^END$/ms)?.[0].split("\n"), doc.match(/^BEGIN$.*?^END$/m));
```

```text
▶ [ 'BEGIN', 'line 1', 'line 2', 'END' ] null
```

## 6. `u` — Unicode-режим

`u` змінює одиницю роботи з **кодової одиниці UTF-16** на **кодову точку** і вмикає суворий синтаксис.

| Без `u` | З `u` |
|---|---|
| емодзі 😀 — два «символи» (сурогатна пара) | один символ |
| `.` і `[^x]` можуть розрізати сурогатну пару | ні |
| `[😀]` — клас з двох половинок | клас з одного символу |
| `\u{1F600}` — літери `u{1F600}` або квантифікатор | кодова точка |
| `\p{L}` — літери `p{L}` | Unicode-властивість |
| `\-`, `\a`, `]`, `{` — дозволені (Annex B) | `SyntaxError` |
| `i` — прості правила регістру | згортання Unicode |

```js
console.log(/^.$/.test("😀"), /^.$/u.test("😀"), /^[😀]$/.test("😀"), /^[😀]$/u.test("😀"), "a😀b".match(/./g).length, "a😀b".match(/./gu).length);
```

```text
▶ false true false true 4 3
```

Суворий синтаксис ловить помилки: зайві екранування й неспарені дужки.

```js
const strict = (src) => {
  try {
    new RegExp(src, "u");
    return "ok";
  } catch {
    return "error";
  }
};
console.log(["\\-", "\\a", "]", "{", "a{", "\\d", "[\\-]", "\\/"].map((src) => `${src}:${strict(src)}`).join(" "));
```

```text
▶ \-:error \a:error ]:error {:error a{:error \d:ok [\-]:ok \/:ok
```

У класі `[\-]` з `u` дозволено, а поза класом `\-` — ні. Рекомендація: **завжди** використовувати `u` (або `v`) у новому коді — він точніший і ловить помилки під час створення шаблону.

## 7. `v` — unicodeSets

`v` — наступник `u` (ES2024): усе, що робить `u`, плюс операції над множинами в класах (`--`, `&&`), вкладені класи, рядкові літерали `\q{…}` і властивості рядків (`\p{RGI_Emoji}`). Ціна — суворіше екранування в класах. `u` і `v` разом не можна. Деталі — [02.1-character-classes.md](02.1-character-classes.md), [06-unicode.md](06-unicode.md).

```js
console.log("hello world".match(/[\p{L}--[aeiou]]/gv).join(""), "Ж1z".match(/[\p{L}&&\p{sc=Cyrl}]/v)[0], "🇺🇦!".match(/\p{RGI_Emoji}/v)[0].length);
```

```text
▶ hllwrld Ж 4
```

Ще одна відмінність: з `v` і `i` заперечні класи та `\P{…}` поводяться логічніше — спершу застосовується згортання регістру, потім заперечення.

```js
console.log(/[^a]/iu.test("A"), /[^a]/iv.test("A"), /\P{Ll}/iu.test("a"), /\P{Ll}/iv.test("a"));
```

```text
▶ false false true false
```

## 8. `y` — sticky

`y` вимагає, щоб збіг починався **точно** з `lastIndex`, а не десь далі. Без `y` (з `g`) рушій шукає вперед; з `y` — або збіг тут, або невдача, і `lastIndex` скидається в 0.

```js
const g = /\d+/g;
const y = /\d+/y;
console.log(g.exec("a12 34")?.[0], g.lastIndex, y.exec("a12 34")?.[0] ?? null, y.lastIndex);
y.lastIndex = 1;
console.log(y.exec("a12 34")?.[0], y.lastIndex, y.exec("a12 34")?.[0] ?? null, y.lastIndex);
```

```text
▶ 12 3 null 0
▶ 12 3 null 0
```

З позиції 0 `g` пропустив `a` і знайшов `12`, а `y` одразу зазнав невдачі, бо в позиції 0 стоїть не цифра. З позиції 1 `y` знаходить `12`, а наступна спроба з позиції 3 (пробіл) — невдача.

`y` — основа токенізаторів: на кожному кроці пробуємо кілька шаблонів **у поточній позиції**, не пропускаючи нерозпізнаних символів ([09.2-parsing-and-tokenizing.md](09.2-parsing-and-tokenizing.md)).

```js
const tokens = [];
const re = /\s*(?:(\d+)|([a-z]+)|(.))/y;
const src = "x1 + 42";
let m;
while (re.lastIndex < src.length && (m = re.exec(src))) tokens.push(m[1] ? `num:${m[1]}` : m[2] ? `id:${m[2]}` : `op:${m[3]}`);
console.log(tokens);
```

```text
▶ [ 'id:x', 'num:1', 'op:+', 'num:42' ]
```

З `y` метод `str.match(re)` (без `g`) теж стартує з `lastIndex`; `split` ігнорує `y`; `replace` з `gy` замінює лише послідовні збіги від початку.

```js
console.log("aaba".replace(/a/gy, "X"), "aaba".replace(/a/g, "X"), "baa".replace(/a/gy, "X"));
```

```text
▶ XXba XXbX baa
```

## 9. `d` — індекси груп

`d` додає до результату `exec`/`match`/`matchAll` властивість `indices`: масив пар `[start, end]` для кожної групи (і `indices.groups` для іменованих). Група, що не брала участі, має `undefined`.

```js
const m = /(?<key>\w+)=(?<val>\w+)?/d.exec("  color=red");
console.log(m.indices[0], m.indices[1], m.indices.groups, /(a)?b/d.exec("b").indices[1]);
```

```text
▶ [ 2, 11 ] [ 2, 7 ] [Object: null prototype] { key: [ 2, 7 ], val: [ 8, 11 ] } undefined
```

Корисно для підсвічування в редакторах, повідомлень про помилки з позицією і точкових замін. Без `d` позицію групи довелося б обчислювати пошуком підрядка, що ненадійно при повторах.

```js
const text = "x=1, y=22";
for (const mm of text.matchAll(/(\w)=(\d+)/dg)) {
  const [s, e] = mm.indices[2];
  console.log(mm[1], s, e, text.slice(s, e));
}
```

```text
▶ x 2 3 1
▶ y 7 9 22
```

`d` трохи сповільнює пошук (рушій мусить зберігати й віддавати додаткові дані), тож вмикають його лише за потреби.

## 10. Вибір прапорців: практичні правила

| Задача | Прапорці |
|---|---|
| валідація поля | `u`, без `g`, без `m` |
| знайти всі збіги | `g` (+ `u`) з `matchAll` |
| заміна всіх | `g` |
| построкова обробка | `gm` |
| багаторядкові блоки | `s` (часто `ms`) |
| текст будь-якою мовою | `u` або `v`, `\p{…}` |
| токенізатор | `y` (+ `u`) |
| позиції груп | `d` |
| без регістру | `i` (+ `u` для коректних правил Unicode) |

## Кілька способів зрозуміти

**1. Як налаштування рушія.** Шаблон описує, **що** шукати, прапорці — **як**: скільки разів (`g`), з якою точністю порівняння (`i`), що вважати рядком (`m`), що вміє крапка (`s`), що таке символ (`u`, `v`), звідки шукати (`y`), що повертати (`d`).

**2. Як три групи.** Прапорці синтаксису і семантики шаблону: `i m s u v`. Прапорці режиму пошуку: `g y` — вони керують `lastIndex` і роблять об'єкт станним. Прапорець результату: `d`.

**3. Як незмінна частина об'єкта.** Прапорці задаються при створенні й не змінюються: `re.flags` лише для читання. Щоб «додати прапорець», створюють нову регулярку `new RegExp(re, re.flags + "g")`.

**4. Як історичні виправлення.** `s`, `u`, `y`, `d`, `v` додавалися поступово, щоб виправити незручності: крапка без `\n`, UTF-16 замість символів, відсутність `\G`, позиції груп, операції над множинами. Тому «сучасний» набір за замовчуванням — `u` або `v` майже завжди.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `test` з `g` у циклі чи повторно | результати чергуються через `lastIndex` | без `g` або скидати `lastIndex` |
| `matchAll`/`replaceAll` без `g` | `TypeError` | додати `g` |
| `m`, щоб крапка бачила `\n` | `m` змінює лише якорі | `s` |
| `i` без `u` для Unicode-тексту | неповні правила регістру | `iu` |
| `i` для `ß` ↔ `SS`, `é` ↔ `e` | не працює | нормалізація, власна логіка |
| емодзі без `u` | розрізання сурогатних пар | `u`/`v` |
| `new RegExp(re, "g")` для додавання прапорця | старі прапорці втрачено | `re.flags + "g"` |
| `u` разом з `v` | `SyntaxError` | один з них |
| `match` з `g` для отримання груп | групи не повертаються | `matchAll` |

## Шпаргалка

```js
g  — усі збіги, lastIndex (станний!)      i  — без регістру (з u — Unicode folding)
m  — ^ $ на кожному рядку                s  — . включає \n
u  — кодові точки, \u{…}, \p{…}, суворо  v  — u + [A--B] [A&&B] \q{…} \p{RGI_Emoji}
y  — збіг точно з lastIndex              d  — m.indices[i] = [start, end], indices.groups
re.flags — завжди "dgimsuvy"-порядок; new RegExp(re, flags) — заміна прапорців
matchAll / replaceAll — лише з g
```

## Задачі для закріплення

У задачах доступні `all(re, s)` — масив усіх збігів, `first(re, s)` — перший збіг або `null`, і `make(src, flags)` — регулярка або назва помилки (`"SyntaxError"`).

### Рівень 1. Загальне

**1.** Що виведе код?

```js
console.log(/x/gimsuyd.flags, new RegExp("x", "ysmig").flags, /x/.flags === "", typeof /x/g.global);
```

**2.** Що виведе код?

```js
console.log(make("a", "gg"), make("a", "uv"), make("a", "e"), String(make("a", "dv")), make("a", "I"));
```

**3.** Що виведе код?

```js
const r = /ab/gi;
const a = new RegExp(r, "m");
const b = new RegExp(r);
const c = RegExp(r);
console.log(a.flags, b.flags, b === r, c === r, new RegExp(r, r.flags.replace("g", "")).flags);
```

**4.** Що виведе код?

```js
const r = /a/g;
r.lastIndex = 5;
const copy = new RegExp(r);
console.log(copy.lastIndex, r.lastIndex, copy.source === r.source);
let error = "";
try {
  r.flags = "i";
} catch (e) {
  error = e.name;
}
console.log(r.flags, error);
```

### Рівень 2. g

**5.** Що виведе код?

```js
const s = "cat bat rat";
console.log(s.match(/.at/), s.match(/.at/g), s.match(/(.)at/g), s.match(/x/g));
```

**6.** Що виведе код?

```js
const re = /o/g;
const s = "foo";
console.log(re.test(s), re.lastIndex, re.test(s), re.lastIndex, re.test(s), re.lastIndex, re.test(s));
```

**7.** Що виведе код?

```js
const re = /\d/g;
const results = ["1", "2", "3", "4"].map((s) => re.test(s));
const re2 = /\d/;
console.log(results, ["1", "2", "3", "4"].map((s) => re2.test(s)));
```

**8.** Що виведе код?

```js
const s = "a-b-c";
const errors = [];
for (const fn of [() => s.replaceAll(/-/, "+"), () => s.matchAll(/-/), () => s.replaceAll(/-/g, "+"), () => s.replaceAll("-", "+")]) {
  try {
    errors.push(fn().toString().slice(0, 12));
  } catch (e) {
    errors.push(e.name);
  }
}
console.log(errors);
```

**9.** Що виведе код?

```js
console.log("aaa".replace(/a/, "b"), "aaa".replace(/a/g, "b"), "aaa".replace("a", "b"), "aaa".replaceAll("a", "b"), "a.a".split(/\./g));
```

### Рівень 3. i

**10.** Що виведе код?

```js
console.log(/hello/i.test("HELLO"), /[а-я]+/i.exec("ПРИВІТ")?.[0], /[а-яіїєґ]+/i.exec("ПРИВІТ")[0], /Ґ/i.test("ґ"));
```

**11.** Що виведе код?

```js
console.log(/ß/i.test("SS"), /ß/iu.test("ẞ"), /ß/i.test("ẞ"), /ﬁ/i.test("fi"), "ﬁ".toUpperCase());
```

**12.** Що виведе код?

```js
console.log(/k/i.test("K"), /k/iu.test("K"), /[a-z]/i.test("K"), /[a-z]/iu.test("K"), /\w/iu.test("K"));
```

**13.** Що виведе код?

```js
console.log(/i/i.test("İ"), /i/iu.test("İ"), /ı/i.test("I"), "İ".toLowerCase().length, "I".toLocaleLowerCase("tr"));
```

**14.** Що виведе код?

```js
const strip = (s) => s.normalize("NFD").replace(/\p{M}/gu, "");
console.log(/cafe/i.test("CAFÉ"), /cafe/i.test(strip("CAFÉ")), strip("Йогурт їжак"), strip("Йогурт їжак").normalize("NFC") === "Иогурт іжак");
```

### Рівень 4. m і s

**15.** Що виведе код?

```js
const t = "one\ntwo\nthree";
console.log(all(/^t\w+/, t), all(/^t\w+/m, t), first(/one.two/, t), first(/one.two/s, t), first(/one.two/m, t));
```

**16.** Що виведе код?

```js
const t = "<a>\n1\n</a><a>2</a>";
console.log(all(/<a>(.*?)<\/a>/, t), all(/<a>(.*?)<\/a>/s, t).map((x) => x.length), all(/<a>[^]*?<\/a>/, t).length);
```

**17.** Що виведе код?

```js
const t = "# A\ntext\n# B\nmore\nlines";
const sections = [...t.matchAll(/^# (\w+)\n(.*?)(?=^# |(?![\s\S]))/gms)].map((m) => [m[1], m[2].trim()]);
console.log(sections);
```

**18.** Що виведе код?

```js
console.log(/^b$/.test("a\nb"), /^b$/m.test("a\nb"), /^b$/m.test("a\rb"), /^b$/m.test("a\u2028b"), /a.b/s.test("a\u2028b"), /a.b/.test("a\tb"));
```

### Рівень 5. u

**19.** Що виведе код?

```js
const s = "I ❤️ 🍕!";
console.log(s.length, [...s].length, all(/./, s).length, all(/./u, s).length, first(/^.{3}/u, s));
```

**20.** Що виведе код?

```js
console.log(/^[🍕🍔]$/.test("🍕"), /^[🍕🍔]$/u.test("🍕"), "🍕🍔".replace(/[🍕]/g, "*"), "🍕🍔".replace(/[🍕]/gu, "*"));
```

**21.** Що виведе код?

```js
console.log(/\u{1F355}/u.test("🍕"), /\u{1F355}/.test("🍕"), /\u{3}/.test("uuu"), /\u{3}/u.test("\u0003"), /🍕/.test("🍕"), /🍕/u.test("🍕"));
```

**22.** Що виведе код?

```js
const ok = (src) => typeof make(src, "u") === "object";
console.log(["\\.", "\\-", "[\\-]", "\\%", "\\/", "}", "x{2}", "\\k<a>", "(?<a>.)\\k<a>"].map((s) => (ok(s) ? 1 : 0)).join(""));
```

**23.** Що виведе код?

```js
console.log("ab😀".split(""), "ab😀".split(/(?:)/u), "ab😀".match(/(?:)/gu).length, [..."ab😀".matchAll(/(?:)/g)].length);
```

### Рівень 6. v

**24.** Що виведе код?

```js
console.log(all(/[\p{L}--[a-z]]/v, "aBcDЖ"), all(/[[a-z]&&[^aeiou]]/v, "education").join(""), make("[a-z]&&[b]", "v") instanceof RegExp);
```

**25.** Що виведе код?

```js
console.log(String(make("[(]", "u")), make("[(]", "v"), String(make("[\\(]", "v")), make("[a--b]", "u"), String(make("[a--b]", "v")));
```

**26.** Що виведе код?

```js
console.log(/\P{Ll}/iu.test("a"), /\P{Ll}/iv.test("a"), /\P{Ll}/iu.test("A"), /\P{Ll}/iv.test("A"), /\P{Ll}/v.test("A"));
```

**27.** Що виведе код?

```js
const flags = all(/\p{RGI_Emoji_Flag_Sequence}/v, "🇺🇦 vs 🇵🇱 and 🏳️");
console.log(flags, flags.map((f) => f.length), all(/\p{RGI_Emoji}/v, "👨‍👩‍👧 ok").length);
```

### Рівень 7. y

**28.** Що виведе код?

```js
const re = /a/y;
console.log(re.test("ba"), re.lastIndex, (re.lastIndex = 1, re.test("ba")), re.lastIndex, re.test("ba"), re.lastIndex);
```

**29.** Що виведе код?

```js
console.log("aab".replace(/a/gy, "X"), "baa".replace(/a/gy, "X"), "aXa".match(/a/gy), "aaXa".match(/a/gy), "a,a".split(/,/y));
```

**30.** Що виведе код?

```js
const re = /\d+/y;
const s = "12ab34";
const out = [];
for (const pos of [0, 1, 2, 4]) {
  re.lastIndex = pos;
  out.push(re.exec(s)?.[0] ?? null);
}
console.log(out, re.lastIndex);
```

**31.** Що виведе код?

```js
const lex = (src) => {
  const re = /\s*(?:(?<num>\d+(?:\.\d+)?)|(?<op>[-+*/()])|(?<bad>\S))/y;
  const out = [];
  let m;
  while (re.lastIndex < src.length && (m = re.exec(src))) {
    const [type, value] = Object.entries(m.groups).find(([, v]) => v !== undefined);
    out.push(`${type}:${value}`);
  }
  return out;
};
console.log(lex("3.5 * (2+1)"), lex("2 ^ 3"));
```

### Рівень 8. d

**32.** Що виведе код?

```js
const m = /(\d+)-(\d+)/d.exec("range: 10-200");
console.log(m.indices[0], m.indices[1], m.indices[2], m.indices.groups);
```

**33.** Що виведе код?

```js
const m = /(?<a>x)?(?<b>y)/d.exec("zy");
console.log(m.indices.groups, m.indices.length, /(?<a>x)?(?<b>y)/.exec("zy").indices);
```

**34.** Що виведе код?

```js
const src = "let a = 1; let bb = 22;";
const spans = [...src.matchAll(/let (?<name>\w+) = (?<val>\d+)/dg)].map((m) => [m.groups.name, ...m.indices.groups.val]);
console.log(spans, spans.map(([, s, e]) => src.slice(s, e)));
```

**35.** Що виведе код?

```js
const underline = (text, re) => {
  const m = re.exec(text);
  if (!m) return text;
  const [s, e] = m.indices[1];
  return `${text}\n${" ".repeat(s)}${"^".repeat(e - s)}`;
};
console.log(underline("value = 12x4 + 3", /= (\d+[a-z]\d*)/d));
```

### Рівень 9. Комбінації

**36.** Що виведе код?

```js
const t = "Name: Ann\nname: bob\nNAME: Карина";
console.log(all(/^name: (\p{L}+)$/gimu, t), all(/^name: (\p{L}+)$/gm, t), all(/^name: ([a-z]+)$/gim, t));
```

**37.** Що виведе код?

```js
const t = "BEGIN\na\nEND\nBEGIN\nb\nc\nEND";
console.log(t.match(/^BEGIN\n(.*?)\nEND$/gms).length, [...t.matchAll(/^BEGIN\n(.*?)\nEND$/gms)].map((m) => m[1].split("\n")));
```

**38.** Що виведе код?

```js
const withG = /\bword\b/gi;
const words = ["Word", "word", "WORD", "words"];
console.log(words.filter((w) => withG.test(w)), words.filter((w) => /\bword\b/i.test(w)));
```

**39.** Що виведе код?

```js
const re = /x/g;
console.log("x x".search(re), re.lastIndex, (re.lastIndex = 2, "x x".search(re)), re.lastIndex, "axb".search(/x/y));
```

**40.** Що виведе код?

```js
const re = /\w+/g;
const s = "ab cd";
re.lastIndex = 99;
console.log(s.match(re), re.lastIndex, [...s.matchAll(re)].length, re.lastIndex, s.replace(re, "_"), re.lastIndex);
```

**41.** Що виведе код?

```js
console.log(/a.c/s.dotAll, /a.c/.dotAll, /a/u.unicode, /a/v.unicode, /a/v.unicodeSets, /a/y.sticky, /a/d.hasIndices);
```

### Рівень 10. Питання

**42.** Чому регулярка з прапорцем `g` може повертати різні результати для того самого рядка і як цього уникнути?

**43.** Що змінює прапорець `u` і чому його варто вмикати завжди?

**44.** Чим `y` відрізняється від `g` і від якоря `^`?

**45.** Що дає прапорець `d` і коли він потрібен?

**46.** Чого не вміє прапорець `i` і як розв'язувати такі задачі?

### Рівень 11. Практика

**47.** Напишіть `withFlags(re, { add = "", remove = "" })`, що повертає нову регулярку з тим самим шаблоном і зміненим набором прапорців (без дублікатів), з `lastIndex = 0`. Якщо додано `v`, видаліть `u` і навпаки. Покажіть безпечну перевірку `isMatch(re, s)`, що ігнорує `g`/`y` вхідної регулярки.

**48.** Напишіть функцію `grepLines(text, pattern, { ignoreCase, invert, lineNumbers })` — спрощений `grep`: шукає рядки, що містять збіг шаблону (рядок-шаблон, а не регулярка), повертає масив рядків (з номерами, якщо `lineNumbers`). `invert` — рядки без збігу. Регулярку створіть один раз з прапорцями `u` і, за потреби, `i`, без `g`.

**49.** Напишіть `markMatches(text, re)`, що повертає текст, у якому кожна захоплювальна група першого рівня кожного збігу обгорнута в `[` `]`, використовуючи прапорець `d` для точних позицій (групи не перекриваються в тестових прикладах). Регулярку без `d` чи `g` перетворіть на потрібну всередині функції.

**50.** Напишіть `findBlocks(text, start, end)`, що знаходить усі блоки між рядками-маркерами (наприклад, `-- BEGIN` і `-- END`), повертаючи вміст кожного блоку і номер рядка, на якому він починається. Маркери — звичайні рядки (екрануйте їх), можуть мати пробіли навколо. Використайте прапорці `gms` і `d`.

### Відповіді

1. `▶ dgimsuy gimsy true boolean`

2. `▶ SyntaxError SyntaxError SyntaxError /a/dv SyntaxError`

3. `▶ m gi false true i`

4. Результат:

   ```text
   ▶ 0 5 true
   ▶ g TypeError
   ```

5. `▶ [ 'cat', index: 0, input: 'cat bat rat', groups: undefined ] [ 'cat', 'bat', 'rat' ] [ 'cat', 'bat', 'rat' ] null`

6. `▶ true 2 true 3 false 0 true`

7. `▶ [ true, false, true, false ] [ true, true, true, true ]`

8. `▶ [ 'TypeError', 'TypeError', 'a+b+c', 'a+b+c' ]`

9. `▶ baa bbb baa bbb [ 'a', 'a' ]`

10. `▶ true ПРИВ ПРИВІТ true`

11. `▶ false true false false FI`

12. `▶ false true false true true`

13. `▶ false false false 2 ı`

14. `▶ false true Иогурт іжак true`

15. Результат:

   ```text
   ▶ [] [ 'two', 'three' ] null one
   ▶ two null
   ```

16. `▶ [ '<a>2</a>' ] [ 10, 8 ] 2`

17. `▶ [ [ 'A', 'text' ], [ 'B', 'more\nlines' ] ]`

18. `▶ false true true true true true`

19. `▶ 8 7 8 7 I ❤`

20. `▶ false true ***� *🍔`

21. `▶ true false true true true true`

22. `▶ 101010101`

23. `▶ [ 'a', 'b', '\ud83d', '\ude00' ] [ 'a', 'b', '😀' ] 4 5`

24. `▶ [ 'B', 'D', 'Ж' ] dctn true`

25. `▶ /[(]/u SyntaxError /[\(]/v SyntaxError /[a--b]/v`

26. `▶ true false true false true`

27. `▶ [ '🇺🇦', '🇵🇱' ] [ 4, 4 ] 1`

28. `▶ false 0 true 2 false 0`

29. `▶ XXb baa [ 'a' ] [ 'a', 'a' ] [ 'a', 'a' ]`

30. `▶ [ '12', '2', null, '34' ] 6`

31. Результат:

   ```text
   ▶ [
   ▶   'num:3.5', 'op:*',
   ▶   'op:(',    'num:2',
   ▶   'op:+',    'num:1',
   ▶   'op:)'
   ▶ ] [ 'num:2', 'bad:^', 'num:3' ]
   ```

32. `▶ [ 7, 13 ] [ 7, 9 ] [ 10, 13 ] undefined`

33. `▶ [Object: null prototype] { a: undefined, b: [ 1, 2 ] } 3 undefined`

34. `▶ [ [ 'a', 8, 9 ], [ 'bb', 20, 22 ] ] [ '1', '22' ]`

35. Результат:

   ```text
   ▶ value = 12x4 + 3
   ▶         ^^^^
   ```

36. `▶ [ 'Name: Ann', 'name: bob', 'NAME: Карина' ] [] [ 'Name: Ann', 'name: bob' ]`

37. `▶ 2 [ [ 'a' ], [ 'b', 'c' ] ]`

38. `▶ [ 'Word', 'WORD' ] [ 'Word', 'word', 'WORD' ]`

39. `▶ 0 0 0 2 -1`

40. `▶ [ 'ab', 'cd' ] 0 2 0 _ _ 0`

41. `▶ true false true false true true true`

42. Прапорці `g` і `y` роблять об'єкт регулярки станним: методи `exec` і `test` починають пошук з позиції `lastIndex` і після успішного збігу записують туди кінець збігу, а після невдачі скидають у 0. Тому повторний `re.test("foo")` з `/o/g` по черзі повертає `true`, `true`, `false`, `true`…, а `array.filter(s => re.test(s))` з однією глобальною регуляркою пропускає частину елементів, бо кожен наступний рядок перевіряється не з початку. Так само поводиться спільна константа-регулярка, яку використовують у кількох місцях або асинхронних функціях. Способи уникнути: для перевірок «так/ні» не використовувати `g` взагалі; якщо `g` потрібен, скидати `re.lastIndex = 0` перед використанням; або використовувати методи рядка, які керують станом самі: `str.match(re)` з `g`, `str.matchAll(re)` (працює з копією регулярки), `str.replace(re, …)` і `str.search(re)` (ігнорує `g` і `lastIndex`). `matchAll` — найбезпечніший спосіб отримати всі збіги з групами.

43. Без `u` регулярка працює з кодовими одиницями UTF-16, як і `string.length`. Символи поза основною багатомовною площиною (емодзі, частина ієрогліфів, математичні символи) займають дві одиниці — сурогатну пару, — тож `.` збігається лише з половиною емодзі, клас `[😀]` містить дві окремі половинки і може розрізати інший символ, а квантифікатор після емодзі застосовується лише до другої половинки. З `u` одиницею стає кодова точка: `.` бере весь символ, класи містять цілі символи, з'являються `\u{1F600}` і Unicode-властивості `\p{…}`, а `i` використовує повне згортання регістру Unicode. Крім того, `u` вмикає суворий синтаксис: зайве екранування (`\a`, `\-` поза класом), неспарені `]`, `{` і невідомі властивості — це `SyntaxError` під час створення шаблону, а не тихий баг. Причин не вмикати `u` майже немає; винятки — старий код, що покладається на поведінку Annex B, або шаблони, які мають бути сумісні з іншими рушіями. У новому коді варто брати `v`, який містить усе з `u` і додає операції над множинами.

44. Прапорець `g` з `exec` починає пошук з `lastIndex` і шукає збіг будь-де далі в рядку, пропускаючи нерозпізнані символи. Прапорець `y` теж починає з `lastIndex`, але дозволяє лише збіг, що починається точно в цій позиції: якщо там шаблон не збігається, результат — невдача, а `lastIndex` скидається в 0. Це аналог `\G` з PCRE. Якір `^` без прапорця `m` означає лише позицію 0 рядка; він не прив'язується до `lastIndex`, тому `^` разом з `y` збігається тільки при `lastIndex = 0`. Головне застосування `y` — лексичний аналіз: токенізатор на кожному кроці пробує розпізнати токен рівно в поточній позиції, і якщо нічого не підійшло, це помилка синтаксису, а не привід мовчки пропустити символ, як зробив би `g`. Комбінація `gy` у `replace` і `match` обробляє лише неперервну послідовність збігів від початку рядка, що корисно для розбору префіксів. `split` ігнорує `y`.

45. Прапорець `d` (hasIndices) додає до результату `exec`, `match` без `g` і кожного елемента `matchAll` властивість `indices`: масив пар `[start, end]` для групи 0 і кожної захоплювальної групи, а також `indices.groups` з такими ж парами для іменованих груп. Група, що не брала участі, має `undefined`. Без `d` позицію відомо лише для всього збігу (`m.index`), а позицію групи довелося б обчислювати через `indexOf` усередині збігу, що ненадійно, коли той самий текст трапляється кілька разів. `d` потрібен, коли результат прив'язується до місця в тексті: підсвічування синтаксису і знайденого в редакторі, повідомлення про помилки з колонкою і підкресленням, точкові заміни частин без перебудови всього рядка, побудова діапазонів для source maps. Прапорець трохи сповільнює пошук, бо рушій мусить формувати додаткові масиви, тож його вмикають лише там, де позиції справді потрібні.

46. Прапорець `i` порівнює окремі символи без урахування регістру, але не змінює кількість символів і не знає про мову. Тому `ß` не відповідає `SS`, а лігатура `ﬁ` — `fi`: це перетворення одного символу на два. Він не враховує мовні правила: турецькі `ı` та `İ` мають власні пари регістрів, а регулярка використовує мовно-незалежні правила, тож `/ı/i` не збігається з `I`. Він не ігнорує діакритику: `é` і `e` — різні літери незалежно від регістру. Без прапорця `u` правила регістру ще й неповні: знак Кельвіна чи довга `ſ` не вважаються варіантами `k` і `s`. Розв'язки: вмикати `iu` або `iv` для Unicode-тексту; для порівняння без діакритики нормалізувати обидва рядки (`normalize("NFD")` і видалення `\p{M}`); для мовно-залежного порівняння використовувати `toLocaleLowerCase(locale)` для обох сторін або `Intl.Collator` з `sensitivity: "base"`, який ігнорує і регістр, і діакритику; для `ß`/`SS` — попередньо привести рядки до однієї форми через `toUpperCase()` (яка перетворює `ß` на `SS`).

47. Один з розв'язків:

   ```js
   function withFlags(re, { add = "", remove = "" } = {}) {
     let flags = new Set(re.flags);
     for (const f of remove) flags.delete(f);
     for (const f of add) {
       if (f === "v") flags.delete("u");
       if (f === "u") flags.delete("v");
       flags.add(f);
     }
     return new RegExp(re.source, [...flags].join(""));
   }

   const isMatch = (re, s) => withFlags(re, { remove: "gy" }).test(s);

   const shared = /\d+/gy;
   console.log(withFlags(/a/gi, { add: "m", remove: "g" }).flags, withFlags(/a/u, { add: "v" }).flags, withFlags(/a/g, { add: "gg" }).flags);
   console.log(["12", "3", "45", "6"].map((s) => isMatch(shared, s)), ["12", "3", "45", "6"].map((s) => shared.test(s)));
   ```

   Перевірка:

   ```text
   ▶ im v g
   ▶ [ true, true, true, true ] [ true, false, true, false ]
   ```

48. Один з розв'язків:

   ```js
   function grepLines(text, pattern, { ignoreCase = false, invert = false, lineNumbers = false } = {}) {
     const re = new RegExp(pattern, ignoreCase ? "iu" : "u");
     return text
       .split(/\r?\n/)
       .map((line, i) => ({ line, n: i + 1 }))
       .filter(({ line }) => re.test(line) !== invert)
       .map(({ line, n }) => (lineNumbers ? `${n}:${line}` : line));
   }

   const log = `INFO start
   error: disk
   WARN slow
   ERROR: net
   info done`;
   console.log(grepLines(log, "^error", { ignoreCase: true, lineNumbers: true }));
   console.log(grepLines(log, "info", { ignoreCase: true, invert: true }));
   console.log(grepLines(log, "\\p{Lu}{4,}"));
   ```

   Перевірка:

   ```text
   ▶ [ '2:error: disk', '4:ERROR: net' ]
   ▶ [ 'error: disk', 'WARN slow', 'ERROR: net' ]
   ▶ [ 'INFO start', 'WARN slow', 'ERROR: net' ]
   ```

49. Один з розв'язків:

   ```js
   function markMatches(text, re) {
     const flags = new Set(re.flags);
     flags.add("d");
     flags.add("g");
     const spans = [];
     for (const m of text.matchAll(new RegExp(re.source, [...flags].join("")))) {
       for (let i = 1; i < m.indices.length; i++) if (m.indices[i]) spans.push(m.indices[i]);
     }
     spans.sort((a, b) => b[0] - a[0]);
     let out = text;
     for (const [s, e] of spans) out = `${out.slice(0, s)}[${out.slice(s, e)}]${out.slice(e)}`;
     return out;
   }

   console.log(markMatches("a=1, bb=22, c=", /(\w+)=(\d+)?/));
   console.log(markMatches("2024-05-17 and 1999-12-31", /(\d{4})-\d{2}-(\d{2})/));
   ```

   Перевірка:

   ```text
   ▶ [a]=[1], [bb]=[22], [c]=
   ▶ [2024]-05-[17] and [1999]-12-[31]
   ```

50. Один з розв'язків:

   ```js
   function findBlocks(text, start, end) {
     const s = RegExp.escape(start);
     const e = RegExp.escape(end);
     const re = new RegExp(`^[ \\t]*${s}[ \\t]*\\r?\\n(.*?)\\r?\\n[ \\t]*${e}[ \\t]*$`, "gmsd");
     return [...text.matchAll(re)].map((m) => ({
       line: text.slice(0, m.indices[1][0]).split("\n").length,
       body: m[1],
     }));
   }

   const sql = `select 1;
   -- BEGIN
   create table a (id int);
   insert into a values (1);
   -- END
   noise
     -- BEGIN  
   drop table b;
   -- END`;
   console.log(findBlocks(sql, "-- BEGIN", "-- END"));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   {
   ▶     line: 3,
   ▶     body: 'create table a (id int);\ninsert into a values (1);'
   ▶   },
   ▶   { line: 8, body: 'drop table b;' }
   ▶ ]
   ```
