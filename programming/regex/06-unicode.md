# Unicode у регулярних виразах

Текст — це не послідовність «літер», а послідовність чисел, і в JavaScript ці числа існують на трьох рівнях: **кодові одиниці** UTF-16 (те, що рахує `length`), **кодові точки** Unicode (те, що бачить регулярка з прапорцем `u`) і **графемні кластери** (те, що людина вважає одним символом: `é`, `👍🏽`, `🇺🇦`). Регулярні вирази без прапорців працюють на найнижчому рівні й тому розрізають емодзі, не бачать кирилиці в `\w` і вважають `é` двома символами. Ця нотатка пояснює, що бачить рушій, як писати шаблони для тексту будь-якою мовою, як працюють нормалізація, згортання регістру, емодзі та невидимі символи, і де закінчуються можливості регулярок.

Пов'язані нотатки: [02.1-character-classes.md](02.1-character-classes.md), [02.2-anchors-and-boundaries.md](02.2-anchors-and-boundaries.md), [04-flags.md](04-flags.md), [09.1-validation-recipes.md](09.1-validation-recipes.md), [String.md](../js/common/data-structures/String/String.md).

## 1. Три рівні символу

| Рівень | Що це | Як порахувати | Хто бачить |
|---|---|---|---|
| кодова одиниця | 16-бітне число UTF-16 | `s.length` | регулярка без `u`, `s[i]`, `charCodeAt` |
| кодова точка | номер символу Unicode (0…0x10FFFF) | `[...s].length` | регулярка з `u`/`v`, `codePointAt`, `for…of` |
| графемний кластер | «символ для людини» | `Intl.Segmenter` | регулярка — лише наближено |

Символи з кодом понад 0xFFFF (емодзі, рідкісні ієрогліфи) займають **дві** кодові одиниці — сурогатну пару. Літера з діакритикою може бути **двома** кодовими точками: базова літера + комбінувальний знак. Емодзі з тоном шкіри, прапор чи «сім'я» — **кілька** кодових точок, з'єднаних модифікаторами або ZWJ (U+200D).

```js
const samples = ["ж", "é", "é", "😀", "👍🏽", "🇺🇦", "👨‍👩‍👧"];
const seg = new Intl.Segmenter("uk", { granularity: "grapheme" });
console.log(samples.map((s) => [s.length, [...s].length, [...seg.segment(s)].length]));
```

```text
▶ [
▶   [ 1, 1, 1 ],
▶   [ 1, 1, 1 ],
▶   [ 2, 2, 1 ],
▶   [ 2, 1, 1 ],
▶   [ 4, 2, 1 ],
▶   [ 4, 2, 1 ],
▶   [ 8, 5, 1 ]
▶ ]
```

## 2. Прапорець `u`: від одиниць до кодових точок

Без `u` будь-який атом шаблону — одна кодова одиниця. Тому `.` бере половину емодзі, клас `[😀]` містить дві половинки, а `😀+` повторює лише другу.

```js
console.log(/^.$/.test("😀"), /^.$/u.test("😀"), /^😀+$/.test("😀😀"), /^😀+$/u.test("😀😀"), "😀😀".match(/😀+/)[0].length, "😀😀".match(/😀+/u)[0].length);
```

```text
▶ false true false true 2 4
```

Сурогатні половинки окремо — «биті» символи, які ламають JSON, бази даних і відображення. Заміна чи `slice` без урахування пар легко їх створює:

```js
const broken = "😀".replace(/[\ud800-\udbff]/, "");
console.log(broken.length, broken.isWellFormed(), "😀".isWellFormed(), broken.toWellFormed() === "�", encodeURIComponent("😀"));
```

```text
▶ 1 false true true %F0%9F%98%80
```

`isWellFormed()` і `toWellFormed()` (ES2024) перевіряють і виправляють такі рядки.

## 3. Unicode-властивості

З `u`/`v` доступні класи за базою даних Unicode — головний інструмент для тексту будь-якою мовою.

### Загальні категорії

| Категорія | Підкатегорії | Приклади |
|---|---|---|
| `L` Letter | `Lu` велика, `Ll` мала, `Lt` титульна, `Lm` модифікатор, `Lo` інша | `A`, `ж`, `ǅ`, `ʼ`, `字` |
| `M` Mark | `Mn` комбінувальний, `Mc` з інтервалом, `Me` охоплювальний | U+0301 (наголос), U+0306 (бреве в `й`) |
| `N` Number | `Nd` десяткова цифра, `Nl` літерне число, `No` інше | `5`, `٥`, `Ⅻ`, `½` |
| `P` Punctuation | `Pd` тире, `Ps`/`Pe` дужки, `Pi`/`Pf` лапки, `Po` інша | `—`, `(`, `«`, `!` |
| `S` Symbol | `Sm` математичний, `Sc` валюта, `Sk` модифікатор, `So` інший | `+`, `₴`, `^`, `©` |
| `Z` Separator | `Zs` пробіл, `Zl` рядок, `Zp` абзац | U+00A0, U+2028 |
| `C` Other | `Cc` керуючий, `Cf` форматування, `Co` приватний, `Cn` непризначений | `\t`, U+200B, U+00AD |

```js
const t = "Ціна ₴1 250,50 — «знижка» ½! ǅ";
console.log(t.match(/\p{Lu}/gu), t.match(/\p{Sc}/gu), t.match(/\p{Pd}|\p{Pi}|\p{Pf}/gu), t.match(/\p{No}/gu), /\p{Lt}/u.test("ǅ"));
```

```text
▶ [ 'Ц' ] [ '₴' ] [ '—', '«', '»' ] [ '½' ] true
```

### Писемності

`\p{Script=…}` (`\p{sc=…}`) — основна писемність символу; `\p{Script_Extensions=…}` (`\p{scx=…}`) — усі писемності, де символ використовується (важливо для спільних знаків і діакритики).

```js
const mixed = "Kyiv Київ Κίεβο 基辅";
console.log(mixed.match(/\p{sc=Latn}+/gu), mixed.match(/\p{sc=Cyrl}+/gu), mixed.match(/\p{sc=Grek}+/gu), mixed.match(/\p{sc=Han}+/gu));
```

```text
▶ [ 'Kyiv' ] [ 'Київ' ] [ 'Κίεβο' ] [ '基辅' ]
```

### Бінарні властивості

`\p{Alphabetic}`, `\p{White_Space}`, `\p{Uppercase}`, `\p{Lowercase}`, `\p{ASCII}`, `\p{Any}`, `\p{Emoji}`, `\p{Emoji_Presentation}`, `\p{Extended_Pictographic}`, `\p{Emoji_Modifier}` та інші.

```js
console.log(/^\p{ASCII}+$/u.test("hello"), /^\p{ASCII}+$/u.test("héllo"), /\p{White_Space}/u.test("　"), /\p{Alphabetic}/u.test("Ⅻ"), /\p{L}/u.test("Ⅻ"));
```

```text
▶ true false true true false
```

## 4. Комбінувальні знаки і нормалізація

Одну й ту саму літеру можна закодувати по-різному: `é` — одна кодова точка U+00E9 (**композиція**, NFC) або `e` + U+0301 (**декомпозиція**, NFD). Для очей вони однакові, для `===` і регулярок — ні. Українська `й` у NFD — це `и` + U+0306, `ї` — `і` + U+0308.

```js
const nfc = "é";
const nfd = "é";
console.log(nfc === nfd, nfc.length, nfd.length, nfc === nfd.normalize("NFC"), /^é$/.test(nfd), /^é$/u.test(nfd.normalize()));
console.log([..."йї".normalize("NFD")].map((c) => c.codePointAt(0).toString(16)));
```

```text
▶ false 1 2 true false true
▶ [ '438', '306', '456', '308' ]
```

Форми нормалізації:

| Форма | Що робить | Коли |
|---|---|---|
| NFC | композиція (за замовчуванням `normalize()`) | зберігання, порівняння |
| NFD | декомпозиція | видалення діакритики |
| NFKC | сумісна композиція: `ﬁ`→`fi`, `５`→`5`, `Ⅻ`→`XII` | пошук, ідентифікатори |
| NFKD | сумісна декомпозиція | пошукові індекси |

```js
console.log("ﬁ ５ Ⅻ ｆｕｌｌ".normalize("NFKC"), /\d/.test("５"), /\d/.test("５".normalize("NFKC")), "café".normalize("NFD").replace(/\p{M}/gu, ""));
```

```text
▶ fi 5 XII full false true cafe
```

Правило: **нормалізуйте вхідний текст** (зазвичай у NFC) перед перевіркою регулярками і порівнянням. Для пошуку без діакритики — NFD і видалення `\p{M}`. Але для української видалення `\p{M}` перетворює `й` на `и` і `ї` на `і`, тож його застосовують лише там, де це бажано (пошук, slug).

### Літера з діакритикою як один «символ»

`\p{L}` не збігається з комбінувальним знаком, тож в NFD-тексті `\p{L}+` розриває слова. Надійний шаблон «літера з усіма її знаками» — `\p{L}\p{M}*`.

```js
const word = "café naïve";
console.log(word.match(/\p{L}+/gu), word.match(/(?:\p{L}\p{M}*)+/gu), word.normalize().match(/\p{L}+/gu));
```

```text
▶ [ 'cafe', 'naïve' ] [ 'café', 'naïve' ] [ 'café', 'naïve' ]
```

## 5. Регістр

Прапорець `i` з `u`/`v` використовує **просте згортання регістру** Unicode (simple case folding): кожен символ відображається в один символ. Наслідки:

- `ß` не дорівнює `SS` (це повне згортання, один-до-двох);
- `ſ` (довга s) і знак Кельвіна `K` дорівнюють `s` і `k` лише з `u`;
- титульні літери (`ǅ`, `ǈ`) порівнюються з великими й малими варіантами;
- турецькі `İ`/`ı` не дорівнюють `i`/`I` — мовних правил немає.

```js
console.log(/ß/iu.test("SS"), /ſ/iu.test("S"), /ǈ/iu.test("ǉ"), /ǈ/iu.test("Ǉ"), /i/iu.test("İ"), "İstanbul".toLocaleLowerCase("tr").startsWith("i"));
```

```text
▶ false true true true false true
```

`toUpperCase`/`toLowerCase` використовують **повне** відображення: `"ß".toUpperCase()` → `"SS"`, `"ﬃ".toUpperCase()` → `"FFI"`. Для порівнянь без регістру надійніше приводити обидва рядки до однієї форми, ніж покладатися на `i`.

```js
const eqIgnoreCase = (a, b) => a.normalize("NFC").toUpperCase() === b.normalize("NFC").toUpperCase();
console.log(eqIgnoreCase("straße", "STRASSE"), /^straße$/iu.test("STRASSE"), eqIgnoreCase("Ї", "ї"), new Intl.Collator("uk", { sensitivity: "base" }).compare("Їжак", "їжак"));
```

```text
▶ true false true 0
```

## 6. Емодзі

Емодзі — найскладніший випадок: один видимий символ може складатися з десятка кодових точок.

| Вид | Склад | Приклад |
|---|---|---|
| простий | 1 кодова точка | 😀 |
| з варіантним селектором | символ + U+FE0F | ❤️ |
| з тоном шкіри | символ + модифікатор U+1F3FB–U+1F3FF | 👍🏽 |
| прапор | 2 регіональні індикатори | 🇺🇦 |
| клавіша | символ + U+FE0F + U+20E3 | 1️⃣ |
| ZWJ-послідовність | кілька емодзі через U+200D | 👨‍👩‍👧 |

Властивість `\p{Emoji}` **містить цифри, `#` і `*`** (бо з них будуються клавіші-емодзі) і збігається з окремими кодовими точками, а не з послідовностями. `\p{Extended_Pictographic}` — без цифр, але теж поточково. Повні послідовності розпізнає лише `\p{RGI_Emoji}` з прапорцем `v`.

```js
const t = "ok 1 # 👍🏽 🇺🇦 👨‍👩‍👧 ❤️";
console.log(t.match(/\p{Emoji}/gu).length, t.match(/\p{Extended_Pictographic}/gu).length, t.match(/\p{RGI_Emoji}/gv));
```

```text
▶ 10 5 [ '👍🏽', '🇺🇦', '👨‍👩‍👧', '❤️' ]
```

Видалення емодзі з тексту:

```js
const msg = "Привіт 👋🏽! Слава Україні 🇺🇦 ❤️ 1️⃣ 2024";
console.log(msg.replace(/\p{RGI_Emoji}/gv, "").replace(/\s+/g, " ").trim(), msg.replace(/\p{Extended_Pictographic}/gu, "").length);
```

```text
▶ Привіт ! Слава Україні 2024 40
```

Варіант з `\p{Extended_Pictographic}` лишає «сміття»: модифікатори тону, селектори варіантів, регіональні індикатори. `\p{RGI_Emoji}` прибирає послідовності цілком.

## 7. Графемні кластери

Регулярки JavaScript не мають `\X` (графемний кластер, є в PCRE). Наближення — `\P{M}\p{M}*` (символ з комбінувальними знаками) або `\p{RGI_Emoji}|\P{M}\p{M}*` з `v`. Точна сегментація — `Intl.Segmenter`.

```js
const s = "éж👍🏽🇺🇦й";
const approx = s.match(/\p{RGI_Emoji}|\P{M}\p{M}*/gv);
const exact = [...new Intl.Segmenter().segment(s)].map((x) => x.segment);
console.log(approx.length, exact.length, approx.join("|") === exact.join("|"));
```

```text
▶ 5 5 true
```

Для обрізання тексту, підрахунку «символів» для обмежень довжини і реверсу рядка використовують `Intl.Segmenter`, а не `length` чи регулярки без `v`.

```js
const truncate = (str, n) => [...new Intl.Segmenter().segment(str)].slice(0, n).map((x) => x.segment).join("");
console.log(truncate("👨‍👩‍👧👍🏽abc", 2), "👨‍👩‍👧👍🏽abc".slice(0, 2).length, [..."a👍🏽"].reverse().join("") === "🏽👍a");
```

```text
▶ 👨‍👩‍👧👍🏽 2 true
```

## 8. Невидимі та підступні символи

| Символ | Код | Категорія | Проблема |
|---|---|---|---|
| нерозривний пробіл | U+00A0 | `Zs` | `" "` ≠ `" "`, але `\s` бачить |
| вузький нерозривний | U+202F | `Zs` | у числах `1 000` (французька, українська типографіка) |
| нульової ширини пробіл | U+200B | `Cf` | **не** `\s`; ламає пошук і порівняння |
| м'який перенос | U+00AD | `Cf` | невидимий, розриває слова |
| BOM | U+FEFF | `Cf` | `\s` бачить; на початку файлів |
| ZWJ / ZWNJ | U+200D / U+200C | `Cf` | частина емодзі та писемностей |
| напрямок тексту | U+202E та ін. | `Cf` | атаки «Trojan Source» |

```js
const dirty = "﻿hello​ world­! ";
console.log(dirty.length, dirty.trim().length, dirty.replace(/\p{Cf}/gu, "").trim(), /\s/.test("​"), /\s/.test("﻿"));
```

```text
▶ 16 14 hello world! false true
```

Очищення ввідних даних: видалити `\p{Cf}` (крім ZWJ у емодзі, якщо вони важливі), замінити `\p{Zs}` на звичайний пробіл, нормалізувати.

### Апострофи й лапки в українському тексті

Апостроф у «м'ята» трапляється в трьох формах: `'` (U+0027), `’` (U+2019), `ʼ` (U+02BC — рекомендований для української, бо це **літера** `Lm`). Шаблони слів мають приймати всі три.

```js
const ap = ["м'ята", "м’ята", "мʼята"];
console.log(ap.map((w) => /^\p{L}+$/u.test(w)), ap.map((w) => /^[\p{L}'’ʼ]+$/u.test(w)), ap.map((w) => w.replace(/['’]/g, "ʼ")).every((w) => w === "мʼята"));
```

```text
▶ [ false, false, true ] [ true, true, true ] true
```

## 9. Гомогліфи і змішані писемності

Латинська `a` (U+0061) і кирилична `а` (U+0430) виглядають однаково. На цьому побудовані фішингові домени та «невловимі» спам-повідомлення. Регулярка, що перевіряє, чи всі літери з однієї писемності, — простий захист.

```js
const isSingleScript = (s) => [/^[\p{sc=Latn}\P{L}]*$/u, /^[\p{sc=Cyrl}\P{L}]*$/u, /^[\p{sc=Grek}\P{L}]*$/u].some((re) => re.test(s));
console.log(["paypal", "pаypal", "київ", "kиїв", "123-abc"].map(isSingleScript), "pаypal".match(/\p{sc=Cyrl}/u)[0].codePointAt(0).toString(16));
```

```text
▶ [ true, false, true, false, true ] 430
```

## Кілька способів зрозуміти

**1. Як три лінзи.** Той самий рядок можна розглядати як масив 16-бітних чисел, як масив кодових точок або як масив графем. Регулярка без `u` дивиться в першу лінзу, з `u` — у другу, і лише частково (через `\p{RGI_Emoji}`, `\p{M}`) — у третю.

**2. Як база даних властивостей.** Кожна кодова точка має десятки властивостей: категорію, писемність, регістрові пари, чи є вона емодзі, чи пробіл. `\p{…}` — запит до цієї бази. Писати діапазони кодів вручну — все одно що жорстко кодувати рядки таблиці.

**3. Як канонічна форма.** Unicode допускає кілька записів однакового тексту. Нормалізація — приведення до канонічної форми, після якої «однакове на вигляд» стає «однаковим за байтами». Регулярки порівнюють байти, тому нормалізація — передумова коректного пошуку.

**4. Як безпека.** Невидимі символи, гомогліфи і керуючі символи напрямку — поверхня атаки. Регулярки з `\p{Cf}`, `\p{sc=…}` і перевіркою однієї писемності — частина валідації вводу, як екранування HTML.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| регулярка без `u` для довільного тексту | розрізання емодзі, биті сурогати | `u` або `v` |
| `\w`, `[a-zA-Z]` для «літер» | лише ASCII | `\p{L}` |
| `s.length` як довжина для людини | рахує одиниці UTF-16 | `Intl.Segmenter` |
| порівняння без нормалізації | `é` ≠ `é` | `normalize("NFC")` |
| `\p{L}+` на NFD-тексті | слова розриваються | `\p{L}\p{M}*` або NFC |
| `\p{Emoji}` для «емодзі» | ловить цифри, `#`, частини послідовностей | `\p{RGI_Emoji}` з `v` |
| `i` для `ß`/`SS`, турецької `İ` | не працює | `toUpperCase`, `Intl.Collator`, локаль |
| `\s` для невидимих символів | U+200B, U+00AD не пробіли | `\p{Cf}` |
| лише `'` в українських словах | `’` і `ʼ` не приймаються | `['’ʼ]` |
| видалення `\p{M}` в українському тексті | `й`→`и`, `ї`→`і` | лише для пошуку/slug |

## Шпаргалка

```js
одиниці: s.length   кодові точки: [...s].length, /…/u   графеми: Intl.Segmenter
\p{L} \p{Lu} \p{Ll} \p{M} \p{N} \p{Nd} \p{P} \p{S} \p{Sc} \p{Z} \p{Cf}
\p{sc=Cyrl} \p{scx=Cyrl} \p{ASCII} \p{White_Space} \p{Alphabetic}
\p{Emoji} (з цифрами!) \p{Extended_Pictographic} \p{RGI_Emoji} (v, послідовності)
normalize(): NFC (зберігати) NFD (без діакритики: replace(/\p{M}/gu, "")) NFKC (пошук: ﬁ→fi, ５→5)
літера з діакритикою: \p{L}\p{M}*      графема ≈ \p{RGI_Emoji}|\P{M}\p{M}* (v)
невидимі: \p{Cf} (U+200B, U+00AD, U+FEFF, U+202E)   апостроф: ['’ʼ]
isWellFormed() / toWellFormed() — биті сурогати
```

## Задачі для закріплення

У задачах доступні `all(re, s)` — масив усіх збігів, `graphemes(s)` — масив графемних кластерів, і `hex(s)` — шістнадцяткові коди кодових точок.

### Рівень 1. Рівні символу

**1.** Що виведе код?

```js
const s = "a😀b";
console.log(s.length, [...s].length, graphemes(s).length, s[1] === "😀", s.codePointAt(1).toString(16), s.charCodeAt(1).toString(16));
```

**2.** Що виведе код?

```js
console.log(["🇺🇦", "👍🏽", "1️⃣", "❤️", "👨‍👩‍👧"].map((e) => `${e.length}/${[...e].length}/${graphemes(e).length}`));
```

**3.** Що виведе код?

```js
console.log(hex("🇺🇦"), hex("👍🏽"), hex("1️⃣"), hex("❤️"));
```

**4.** Що виведе код?

```js
const s = "😀x";
console.log(s.slice(0, 1).isWellFormed(), s.slice(0, 2).isWellFormed(), s.slice(1).toWellFormed(), [...s.slice(1)].length);
```

### Рівень 2. Прапорець u

**5.** Що виведе код?

```js
const s = "😀😃";
console.log(all(/./, s).length, all(/./u, s).length, /^[😀😃]{2}$/.test(s), /^[😀😃]{2}$/u.test(s), /^[😀😃]+$/.test(s));
```

**6.** Що виведе код?

```js
console.log("a😀b".replace(/[^a-z]/g, "?"), "a😀b".replace(/[^a-z]/gu, "?"), "a😀b".split(/(?:)/).length, "a😀b".split(/(?:)/u).length);
```

**7.** Що виведе код?

```js
console.log(/\ud83d/.test("😀"), /\ud83d/u.test("😀"), /^\S$/.test("😀"), /^\S$/u.test("😀"), "😀".match(/\S/)[0].isWellFormed());
```

### Рівень 3. Категорії

**8.** Що виведе код?

```js
const t = "Hello, Світе! 42 ٤٢ Ⅻ ½ ₴ €";
console.log(all(/\p{Lu}/u, t), all(/\p{Nd}+/u, t), all(/\p{Nl}|\p{No}/u, t), all(/\p{Sc}/u, t), all(/\p{Po}/u, t));
```

**9.** Що виведе код?

```js
console.log(/\p{L}/u.test("ʼ"), /\p{Lm}/u.test("ʼ"), /\p{L}/u.test("'"), /\p{L}/u.test("’"), /\p{P}/u.test("’"), /\p{Pf}/u.test("’"));
```

**10.** Що виведе код?

```js
const t = "(a) [b] {c} «d» „e“ —f–";
console.log(all(/\p{Ps}/u, t).join(""), all(/\p{Pe}/u, t).join(""), all(/\p{Pi}/u, t).join(""), all(/\p{Pf}/u, t).join(""), all(/\p{Pd}/u, t).join(""));
```

**11.** Що виведе код?

```js
console.log(/\p{Zs}/u.test(" "), /\p{Zs}/u.test("\t"), /\s/u.test("\t"), /\p{Zl}/u.test("\u2028"), /\p{Cc}/u.test("\t"), /\p{White_Space}/u.test("​"));
```

**12.** Що виведе код?

```js
console.log(/\p{Lu}/u.test("ǅ"), /\p{Lt}/u.test("ǅ"), /\p{Uppercase}/u.test("ǅ"), "ǅ".toUpperCase(), "ǅ".toLowerCase());
```

### Рівень 4. Писемності

**13.** Що виведе код?

```js
const t = "Ukraine — Україна — Ουκρανία — ウクライナ";
console.log(all(/\p{sc=Latn}+/u, t), all(/\p{sc=Cyrl}+/u, t), all(/\p{sc=Grek}+/u, t), all(/\p{sc=Kana}+/u, t));
```

**14.** Що виведе код?

```js
console.log(/\p{sc=Cyrl}/u.test("ʼ"), /\p{sc=Zyyy}/u.test("ʼ"), /\p{sc=Common}/u.test("1"), /\p{sc=Inherited}/u.test("́"), /\p{scx=Cyrl}/u.test("́"));
```

**15.** Що виведе код?

```js
const words = ["Київ", "Kиїв", "Kyiv", "Κyiv", "Ки-ів 2"];
const pure = (w) => /^[\p{sc=Cyrl}\P{L}]+$/u.test(w) || /^[\p{sc=Latn}\P{L}]+$/u.test(w);
console.log(words.map(pure));
```

### Рівень 5. Нормалізація

**16.** Що виведе код?

```js
const a = "й";
const b = "й";
console.log(a === b, a.length, b.length, a === b.normalize(), b === a.normalize("NFD"), hex(a.normalize("NFD")));
```

**17.** Що виведе код?

```js
const s = "Ґалаґан Йосип їжак";
const stripped = s.normalize("NFD").replace(/\p{M}/gu, "");
console.log(stripped, stripped === s, s.normalize("NFD").length, s.length);
```

**18.** Що виведе код?

```js
console.log("ﬀ ﬁ ﬂ".normalize("NFKC"), "²³".normalize("NFKC"), "Ⅳ".normalize("NFKC"), "①".normalize("NFKC"), "ｱ".normalize("NFKC"), "ﬁ".normalize("NFC"));
```

**19.** Що виведе код?

```js
const t = "café résumé";
console.log(all(/\p{L}+/u, t), all(/(?:\p{L}\p{M}*)+/u, t), all(/\p{L}+/u, t.normalize()));
```

**20.** Що виведе код?

```js
const search = (text, q) => {
  const fold = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return fold(text).includes(fold(q));
};
console.log(search("Résumé ﬁnal", "resume"), search("Résumé ﬁnal", "FINAL"), search("Наїзд", "наізд"), search("Ёлка", "елка"));
```

### Рівень 6. Регістр

**21.** Що виведе код?

```js
console.log(/STRASSE/i.test("straße"), "straße".toUpperCase(), "STRASSE".toLowerCase(), /^ß$/iu.test("ẞ"), "ẞ".toLowerCase());
```

**22.** Що виведе код?

```js
console.log(/^ΣΑΣ$/iu.test("σας"), /^ΣΑΣ$/iu.test("σας"), "ΣΑΣ".toLowerCase(), /σ/iu.test("ς"), /ς/iu.test("Σ"));
```

**23.** Що виведе код?

```js
console.log(/i/iu.test("I"), /i/iu.test("İ"), /ı/iu.test("I"), "I".toLocaleLowerCase("tr"), "i".toLocaleUpperCase("tr"), "i".toLocaleUpperCase("en"));
```

**24.** Що виведе код?

```js
const coll = new Intl.Collator("uk", { sensitivity: "base" });
console.log(coll.compare("Їжак", "їжак"), coll.compare("е", "є"), coll.compare("ґанок", "ганок"), coll.compare("café", "cafe"));
```

### Рівень 7. Емодзі

**25.** Що виведе код?

```js
const t = "Score: 10 #1 *star*";
console.log(all(/\p{Emoji}/u, t), all(/\p{Emoji_Presentation}/u, t), all(/\p{Extended_Pictographic}/u, t));
```

**26.** Що виведе код?

```js
const t = "👍🏽👍";
console.log(all(/\p{Emoji}/u, t).length, all(/\p{Emoji_Modifier}/u, t).length, all(/\p{RGI_Emoji}/v, t), all(/\p{Extended_Pictographic}\p{Emoji_Modifier}?/u, t));
```

**27.** Що виведе код?

```js
const t = "🇺🇦🇵🇱🇩🇪";
console.log(all(/\p{Regional_Indicator}/u, t).length, all(/\p{Regional_Indicator}{2}/u, t), all(/\p{RGI_Emoji_Flag_Sequence}/v, t).length);
```

**28.** Що виведе код?

```js
const t = "👨‍👩‍👧 👩‍💻";
console.log(all(/\p{RGI_Emoji}/v, t), all(/\p{Extended_Pictographic}/u, t).length, all(/‍/u, t).length, all(/\p{RGI_Emoji_ZWJ_Sequence}/v, t).length);
```

**29.** Що виведе код?

```js
const clean = (s) => s.replace(/\p{RGI_Emoji}/gv, "").replace(/\s{2,}/g, " ").trim();
console.log(clean("Hi 👋🏽 there 🇺🇦 ok ❤️ 1️⃣ 2"), clean("no emoji 123 #tag"));
```

### Рівень 8. Графеми

**30.** Що виведе код?

```js
const s = "éä👍🏽";
console.log(s.length, [...s].length, graphemes(s).length, all(/\P{M}\p{M}*/u, s).length, all(/\p{RGI_Emoji}|\P{M}\p{M}*/v, s).length);
```

**31.** Що виведе код?

```js
const rev = (s) => graphemes(s).reverse().join("");
console.log(rev("abc"), rev("ёж👍🏽"), [..."👍🏽a"].reverse().join("") === rev("👍🏽a"), rev("🇺🇦🇵🇱"));
```

**32.** Що виведе код?

```js
const fits = (s, max) => graphemes(s).length <= max;
console.log(fits("👨‍👩‍👧👨‍👩‍👧", 2), "👨‍👩‍👧👨‍👩‍👧".length, fits("éé", 2), "éé".length <= 2);
```

### Рівень 9. Невидимі символи

**33.** Що виведе код?

```js
const s = "pass​word";
console.log(s === "password", s.length, /password/.test(s), /password/.test(s.replace(/\p{Cf}/gu, "")), /\s/.test(s));
```

**34.** Що виведе код?

```js
const s = "﻿  Привіт, світе!­ ";
const tidy = s.replace(/\p{Cf}/gu, "").replace(/\p{Zs}+/gu, " ").trim();
console.log(s.length, s.trim().length, JSON.stringify(tidy), tidy.length);
```

**35.** Що виведе код?

```js
const price = "1 250,50 ₴";
console.log(price.split(" ").length, price.split(/\s/u).length, Number(price.replace(/[\s₴]/gu, "").replace(",", ".")), /\p{Zs}/u.test(" "));
```

**36.** Що виведе код?

```js
const code = "access = 'user‮ ⁦// admin⁩ ⁦'";
console.log(/[‪-‮⁦-⁩]/u.test(code), code.match(/\p{Bidi_Control}/gu).length, code.replace(/\p{Bidi_Control}/gu, "").length < code.length);
```

**37.** Що виведе код?

```js
console.log(/^\p{L}+$/u.test("Ἀθῆναι"), /^\p{sc=Grek}+$/u.test("Ἀθῆναι"), /^[α-ω]+$/i.test("Ἀθῆναι"), "Ἀθῆναι".normalize("NFD").length);
```

**38.** Що виведе код?

```js
console.log(/^\p{ASCII}*$/u.test("plain text"), /^\p{ASCII}*$/u.test("naïve"), /[^\x00-\x7f]/.test("naïve"), "naïve".replace(/[^\p{ASCII}]/gu, "?"));
```

**39.** Що виведе код?

```js
const id = /^[\p{L}_$][\p{L}\p{N}_$\p{Mn}\p{Mc}\p{Pc}]*$/u;
console.log(["змінна", "café", "x1", "1x", "a‿b", "my-var"].map((s) => id.test(s)));
```

**40.** Що виведе код?

```js
const t = "Ⅷ ⑤ ½ ³ 7";
console.log(all(/\p{N}/u, t), all(/\p{Nd}/u, t), all(/\d/u, t), t.normalize("NFKC"));
```

**41.** Що виведе код?

```js
console.log("Ǳ".toLowerCase(), "ǲ".toUpperCase(), /^ǳ$/iu.test("Ǳ"), /^ǳ$/iu.test("ǲ"), /^ǳ$/i.test("ǲ"));
```

### Рівень 10. Питання

**42.** Чим кодова одиниця відрізняється від кодової точки і графемного кластера, і що з цього бачить регулярний вираз?

**43.** Навіщо нормалізувати текст перед застосуванням регулярок і яку форму вибрати?

**44.** Як правильно знаходити емодзі регулярними виразами?

**45.** Які невидимі символи варто враховувати при валідації та пошуку?

**46.** Що таке гомогліфи і як регулярки допомагають від них захиститися?

### Рівень 11. Практика

**47.** Напишіть `normalizeInput(s)` для очищення користувацького вводу: прибрати BOM і символи `\p{Cf}`, крім ZWJ між емодзі; замінити будь-які пробільні `\p{Zs}` і табуляції на один пробіл; привести апострофи `'` і `’` між літерами до `ʼ`; нормалізувати в NFC; обрізати краї. Покажіть, що емодзі-сім'я не руйнується.

**48.** Напишіть `transliterate(text)` — транслітерацію української кирилиці латиницею за офіційною таблицею (КМУ 2010): `є ї й ю я` на початку слова — `ye yi y yu ya`, в інших позиціях — `ie i i iu ia`; `зг` — `zgh`; апостроф і м'який знак опускаються; великі літери зберігаються. Використайте регулярку з lookbehind для визначення початку слова.

**49.** Напишіть `visibleLength(s)` і `padVisible(s, width)` для вирівнювання тексту в таблицях терміналу: довжина в графемах, де емодзі (`\p{Extended_Pictographic}` чи регіональний прапор) та ієрогліфи CJK (`\p{sc=Han}`, `\p{sc=Hira}`, `\p{sc=Kana}`) займають 2 колонки, комбінувальні знаки — 0, решта — 1.

**50.** Напишіть `detectMixedScript(text)`, що повертає слова (послідовності літер з комбінувальними знаками), у яких літери належать більш ніж одній писемності, разом зі списком цих писемностей (`Latin`, `Cyrillic`, `Greek`). Літери інших писемностей позначайте `Other`.

### Відповіді

1. `▶ 4 3 3 false 1f600 d83d`

2. `▶ [ '4/2/1', '4/2/1', '3/3/1', '2/2/1', '8/5/1' ]`

3. `▶ [ '1f1fa', '1f1e6' ] [ '1f44d', '1f3fd' ] [ '31', 'fe0f', '20e3' ] [ '2764', 'fe0f' ]`

4. `▶ false true �x 2`

5. `▶ 4 2 false true true`

6. `▶ a??b a?b 4 3`

7. `▶ true false false true false`

8. `▶ [ 'H', 'С' ] [ '42', '٤٢' ] [ 'Ⅻ', '½' ] [ '₴', '€' ] [ ',', '!' ]`

9. `▶ true true false false true true`

10. `▶ ([{„ )]} «“ » —–`

11. `▶ true false true true true false`

12. `▶ false true false Ǆ ǆ`

13. `▶ [ 'Ukraine' ] [ 'Україна' ] [ 'Ουκρανία' ] [ 'ウクライナ' ]`

14. `▶ false true true true true`

15. `▶ [ true, false, true, false, true ]`

16. `▶ false 1 2 true true [ '438', '306' ]`

17. `▶ Ґалаґан Иосип іжак false 20 18`

18. `▶ ff fi fl 23 IV 1 ア ﬁ`

19. `▶ [ 'cafe', 'résumé' ] [ 'café', 'résumé' ] [ 'café', 'résumé' ]`

20. `▶ true true true true`

21. `▶ false STRASSE strasse true ß`

22. `▶ true true σας true true`

23. `▶ true false false ı İ I`

24. `▶ 0 -1 1 0`

25. `▶ [ '1', '0', '#', '1', '*', '*' ] [] []`

26. `▶ 3 1 [ '👍🏽', '👍' ] [ '👍🏽', '👍' ]`

27. `▶ 6 [ '🇺🇦', '🇵🇱', '🇩🇪' ] 3`

28. `▶ [ '👨‍👩‍👧', '👩‍💻' ] 5 3 2`

29. `▶ Hi there ok 2 no emoji 123 #tag`

30. `▶ 8 6 3 4 3`

31. `▶ cba 👍🏽жё false 🇵🇱🇺🇦`

32. `▶ true 16 true false`

33. `▶ false 9 false true false`

34. `▶ 19 15 "Привіт, світе!" 14`

35. `▶ 1 3 1250.5 true`

36. `▶ true 4 true`

37. `▶ true true false 8`

38. `▶ true false true na?ve`

39. `▶ [ true, true, true, false, true, false ]`

40. `▶ [ 'Ⅷ', '⑤', '½', '³', '7' ] [ '7' ] [ '7' ] VIII 5 1⁄2 3 7`

41. `▶ ǳ Ǳ true true true`

42. Рядок JavaScript зберігається в UTF-16: кожен елемент — 16-бітна кодова одиниця, і саме їх рахує `length`, індексує `s[i]` і бачить регулярка без прапорців. Кодова точка — номер символу Unicode від 0 до 0x10FFFF; символи до 0xFFFF займають одну одиницю, а вищі (емодзі, рідкісні ієрогліфи, математичний алфавіт) — дві, сурогатну пару. З прапорцем `u` або `v` регулярка працює з кодовими точками: крапка, класи й квантифікатори не розрізають пари. Графемний кластер — те, що користувач сприймає як один символ: літера з комбінувальними знаками (`е` + наголос), емодзі з тоном шкіри, прапор з двох регіональних індикаторів, сім'я з кількох емодзі через ZWJ. Регулярки JavaScript не мають спеціального атома для графем (`\X` з PCRE), тож бачать кластер як кілька кодових точок; наближено його можна описати як `\p{RGI_Emoji}|\P{M}\p{M}*` з прапорцем `v`, а точно — лише через `Intl.Segmenter`. Для обмежень довжини, обрізання і реверсу рядків, що показуються людям, правильний рівень — графеми.

43. Unicode дозволяє записати однаковий на вигляд текст різними послідовностями кодових точок: `é` — це або одна точка U+00E9, або `e` плюс комбінувальний наголос U+0301; `й` — або U+0439, або `и` плюс бреве. Регулярки та `===` порівнюють кодові точки, тож шаблон `/^é$/` не знайде декомпозовану форму, а `\p{L}+` розірве слово на комбінувальному знаку. Текст з різних джерел (macOS зберігає імена файлів у NFD, копіювання з PDF, мобільні клавіатури) може бути в будь-якій формі. Нормалізація зводить усе до канонічного вигляду. NFC (композиція, `normalize()` за замовчуванням) — стандарт для зберігання, порівняння і більшості перевірок. NFD (декомпозиція) потрібна, щоб відокремити діакритику і видалити її через `\p{M}` для пошуку чи slug, пам'ятаючи, що для української це перетворює `й` на `и` і `ї` на `і`. NFKC додатково зводить сумісні варіанти (`ﬁ`→`fi`, повноширинні цифри `５`→`5`, `Ⅻ`→`XII`) — корисно для пошуку і перевірки ідентифікаторів, але змінює зміст, тож для зберігання не підходить.

44. Емодзі — не окремі символи, а часто послідовності: символ з варіантним селектором U+FE0F (❤️), з модифікатором тону шкіри (👍🏽), пара регіональних індикаторів (🇺🇦), клавіша з цифри, селектора і U+20E3 (1️⃣), ZWJ-послідовності з кількох емодзі (👨‍👩‍👧). Властивість `\p{Emoji}` визначена для окремих кодових точок і містить звичайні цифри, `#` і `*`, бо з них будуються клавіші, тож `/\p{Emoji}/u` знаходить «емодзі» в тексті `Score 10`. `\p{Emoji_Presentation}` і `\p{Extended_Pictographic}` прибирають цифри, але так само поточкові: вони розбивають сім'ю на трьох людей і залишають модифікатори та селектори. Правильний інструмент у сучасному JavaScript — `\p{RGI_Emoji}` з прапорцем `v`: це властивість рядків, яка збігається з повними рекомендованими послідовностями. Є й вужчі: `\p{RGI_Emoji_Flag_Sequence}`, `\p{RGI_Emoji_ZWJ_Sequence}`, `\p{RGI_Emoji_Modifier_Sequence}`. Для видалення чи підрахунку емодзі використовують саме їх; для довжини тексту з емодзі — `Intl.Segmenter`.

45. Найчастіше трапляються: нерозривний пробіл U+00A0 і вузький нерозривний U+202F (у типографіці чисел і валют) — вони входять у `\s` і `\p{Zs}`, але не дорівнюють звичайному пробілу при `split(" ")` чи `===`; пробіл нульової ширини U+200B і м'який перенос U+00AD — категорія `Cf`, вони не входять у `\s`, невидимі, але розривають слова, тож `"pass​word"` не дорівнює `password` і не знаходиться пошуком; BOM U+FEFF на початку файлів — `trim` його видаляє, а деякі парсери ні; ZWJ U+200D і ZWNJ U+200C — частина емодзі та деяких писемностей, тож видаляти їх наосліп не можна; символи керування напрямком (U+202A–U+202E, U+2066–U+2069) змінюють порядок відображення і використовуються в атаках «Trojan Source», де код виглядає не так, як виконується. Типове очищення вводу: видалити `\p{Cf}` (або вибірково `\p{Bidi_Control}` і U+200B), замінити `\p{Zs}+` на один пробіл, нормалізувати в NFC і обрізати. Для коду і конфігів варто відхиляти рядки з `\p{Bidi_Control}`.

46. Гомогліфи — різні символи, що виглядають однаково або майже однаково: латинська `a` і кирилична `а`, латинська `o` і грецька `ο`, цифра `0` і літера `O`, латинська `p` і кирилична `р`. Ними користуються для фішингових доменів (`pаypal.com` з кириличною `а`), обходу фільтрів спаму і нецензурної лексики, підробки імен користувачів. Регулярки з Unicode-властивостями дають прості перевірки: чи всі літери належать одній писемності (`^[\p{sc=Latn}\P{L}]*$` або аналогічно для кирилиці), чи немає в рядку змішування писемностей у межах одного слова, чи ідентифікатор складається лише з дозволеного набору (`^[a-z0-9-]+$` для імен користувачів). Повний захист складніший: Unicode публікує таблиці «confusables» і алгоритми безпеки ідентифікаторів (UTS #39), браузери показують домени зі змішаними писемностями як punycode, а для порівняння «на вигляд» використовують skeleton-перетворення. Але перевірка однієї писемності регулярками відсікає більшість простих атак і легко додається до валідації.

47. Один з розв'язків:

   ```js
   function normalizeInput(s) {
     return s
       .replace(/(?<!\p{Extended_Pictographic}\p{Emoji_Modifier}?️?)‍|(?!‍)\p{Cf}/gu, "")
       .replace(/[\p{Zs}\t]+/gu, " ")
       .replace(/(?<=\p{L})['’](?=\p{L})/gu, "ʼ")
       .normalize("NFC")
       .trim();
   }

   const raw = "﻿  Ім'я:  Мар’яна​ \t сім­я 👨‍👩‍👧 ok  ";
   const out = normalizeInput(raw);
   console.log(JSON.stringify(out), out.includes("👨‍👩‍👧"), [...new Intl.Segmenter().segment(out)].length);
   console.log(normalizeInput("é 'quoted' rock'n'roll"));
   ```

   Перевірка:

   ```text
   ▶ "Імʼя: Марʼяна сімя 👨‍👩‍👧 ok" true 23
   ▶ é 'quoted' rockʼnʼroll
   ```

48. Один з розв'язків:

   ```js
   const base = { а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu", я: "ia" };
   const initial = { є: "ye", ї: "yi", й: "y", ю: "yu", я: "ya" };

   function transliterate(text) {
     return text
       .replace(/['’ʼ]/g, "")
       .replace(/(?<![\p{L}])([єїйюя])|зг|(\p{sc=Cyrl})/giu, (m, start, ch) => {
         const lower = m.toLowerCase();
         let out;
         if (lower === "зг") out = "zgh";
         else if (start) out = initial[lower];
         else out = base[lower] ?? m;
         if (m === m.toLowerCase()) return out;
         return m.length > 1 && m === m.toUpperCase() ? out.toUpperCase() : out.charAt(0).toUpperCase() + out.slice(1);
       });
   }

   console.log(transliterate("Київ, Єнакієве, Їжакевич, Йосипівка, Юрій, Яготин"));
   console.log(transliterate("Згорани, Розгон, Короп'є, Знам'янка, Щербухи, Львів"));
   ```

   Перевірка:

   ```text
   ▶ Kyiv, Yenakiieve, Yizhakevych, Yosypivka, Yurii, Yahotyn
   ▶ Zghorany, Rozghon, Koropie, Znamianka, Shcherbukhy, Lviv
   ```

49. Один з розв'язків:

   ```js
   const seg = new Intl.Segmenter();
   const wide = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{sc=Han}|\p{sc=Hira}|\p{sc=Kana})/u;

   const visibleLength = (s) => [...seg.segment(s)].reduce((sum, { segment }) => sum + (wide.test(segment) ? 2 : /^\p{M}+$/u.test(segment) ? 0 : 1), 0);
   const padVisible = (s, width) => s + " ".repeat(Math.max(0, width - visibleLength(s)));

   const rows = [["Київ", "🇺🇦"], ["東京", "🇯🇵"], ["café", "☕"], ["family", "👨‍👩‍👧"]];
   for (const [a, b] of rows) console.log(`|${padVisible(a, 8)}|${padVisible(b, 4)}|`, visibleLength(a), visibleLength(b));
   ```

   Перевірка:

   ```text
   ▶ |Київ    |🇺🇦  | 4 2
   ▶ |東京    |🇯🇵  | 4 2
   ▶ |café    |☕  | 4 2
   ▶ |family  |👨‍👩‍👧  | 6 2
   ```

50. Один з розв'язків:

   ```js
   const scripts = [
     ["Latin", /\p{sc=Latn}/u],
     ["Cyrillic", /\p{sc=Cyrl}/u],
     ["Greek", /\p{sc=Grek}/u],
   ];

   function detectMixedScript(text) {
     const result = [];
     for (const [word] of text.matchAll(/(?:\p{L}\p{M}*)+/gu)) {
       const found = new Set();
       for (const [letter] of word.matchAll(/\p{L}/gu)) found.add(scripts.find(([, re]) => re.test(letter))?.[0] ?? "Other");
       if (found.size > 1) result.push({ word, scripts: [...found] });
     }
     return result;
   }

   console.log(detectMixedScript("Visit pаypal.com or Київ and kиїв, also Αpple 東京x"));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   { word: 'pаypal', scripts: [ 'Latin', 'Cyrillic' ] },
   ▶   { word: 'kиїв', scripts: [ 'Latin', 'Cyrillic' ] },
   ▶   { word: 'Αpple', scripts: [ 'Greek', 'Latin' ] },
   ▶   { word: '東京x', scripts: [ 'Other', 'Latin' ] }
   ▶ ]
   ```
