# Основи регулярних виразів і як працює рушій

**Регулярний вираз** (regular expression, regex) — компактний запис **шаблону**, що описує множину рядків. Рушій регулярних виразів бере шаблон і текст та відповідає на питання: чи є в тексті підрядок, що підходить під шаблон, де він і з яких частин складається. На цьому побудовано пошук у редакторах і `grep`, перевірку форматів у формах, розбір журналів, заміну за шаблоном у рефакторингу, лексичний аналіз у компіляторах, маршрутизацію URL і фільтри в базах даних. Ця нотатка — фундамент курсу: літерали й метасимволи, екранування і головне — **як рушій шукає збіг**, бо саме модель роботи рушія пояснює всі «дивні» результати. Усі приклади — на JavaScript; відмінності інших мов — у [08-dialects-and-cli.md](08-dialects-and-cli.md).

Пов'язані нотатки: [02.1-character-classes.md](02.1-character-classes.md), [02.3-quantifiers.md](02.3-quantifiers.md), [03.1-groups-and-alternation.md](03.1-groups-and-alternation.md), [05-javascript-api.md](05-javascript-api.md), [07-performance-and-redos.md](07-performance-and-redos.md), [String.md](../js/common/data-structures/String/String.md), [regexp.md](../js/common/regexp.md).

## 1. Шаблон, збіг, текст

| Термін | Значення |
|---|---|
| шаблон (pattern) | сам регулярний вираз: `/\d{4}-\d{2}/` |
| текст (subject, input) | рядок, у якому шукаємо |
| збіг (match) | підрядок тексту, що відповідає шаблону, і його позиція |
| група (group) | частина шаблону в дужках; її збіг можна отримати окремо |
| прапорець (flag) | модифікатор поведінки: `g`, `i`, `m`, `s`, `u`, `v`, `y`, `d` |
| рушій (engine) | алгоритм, що виконує пошук |

У JavaScript шаблон записують **літералом** між слешами або створюють **конструктором** з рядка:

```js
const literal = /cat/i;
const built = new RegExp("cat", "i");
console.log(literal.test("Concatenate"), built.test("dog"), literal.source, literal.flags, String(built));
```

```text
▶ true false cat i /cat/i
```

`test` відповідає «так/ні», `exec` і `match` повертають сам збіг з позицією:

```js
const m = "Price: 1250 UAH".match(/\d+/);
console.log(m[0], m.index, m.input, "no digits".match(/\d+/));
```

```text
▶ 1250 7 Price: 1250 UAH null
```

Регулярний вираз шукає **підрядок**, а не порівнює весь рядок: `/cat/` знаходить `cat` усередині `Concatenate`. Щоб вимагати збігу з усім рядком, потрібні якорі `^` і `$` ([02.2-anchors-and-boundaries.md](02.2-anchors-and-boundaries.md)).

## 2. Літерали й метасимволи

Більшість символів шаблону — **літерали**: `a` збігається з `a`, `7` — з `7`, кирилична `ї` — з `ї`. Особливе значення мають **метасимволи**:

| Метасимвол | Значення | Детальніше |
|---|---|---|
| `.` | будь-який символ, крім кінця рядка | [02.1](02.1-character-classes.md) |
| `[ ]` | клас символів: один з перелічених | [02.1](02.1-character-classes.md) |
| `^ $` | початок і кінець рядка | [02.2](02.2-anchors-and-boundaries.md) |
| `* + ? { }` | квантифікатори: скільки разів повторити | [02.3](02.3-quantifiers.md) |
| `( )` | група | [03.1](03.1-groups-and-alternation.md) |
| `\|` | альтернація: або ліве, або праве | [03.1](03.1-groups-and-alternation.md) |
| `\` | екранування й спеціальні послідовності (`\d`, `\b`, `\n`) | нижче |
| `/` | лише в літералі JS — межа шаблону | нижче |

```js
console.log(/a.c/.test("abc"), /a.c/.test("a.c"), /a\.c/.test("abc"), /a\.c/.test("a.c"));
console.log("1+1=2".match(/1+1/)?.[0], "1+1=2".match(/1\+1/)?.[0]);
```

```text
▶ true true false true
▶ undefined 1+1
```

`1+1` як шаблон означає «одна чи більше одиниць, потім одиниця» — плюс тут квантифікатор, а не символ.

## 3. Екранування

Щоб метасимвол означав сам себе, перед ним ставлять `\`. Усередині **літерала** треба екранувати ще й `/`. У **рядку** для конструктора зворотний слеш сам є символом екранування рядка, тож його подвоюють: шаблон `\d` записується як `"\\d"`.

```js
const a = /\d+\/\d+/;
const b = new RegExp("\\d+/\\d+");
const wrong = new RegExp("\d+");
console.log(a.test("3/4"), b.test("3/4"), wrong.source, wrong.test("ddd"), String.raw`\d+`);
```

```text
▶ true true d+ true \d+
```

`"\d"` у звичайному рядку — це просто `d` (невідома послідовність екранування рядка відкидає слеш), тож `new RegExp("\d+")` шукає літери `d`. `String.raw` дозволяє писати шаблон для конструктора без подвоєння.

### Екранування довільного тексту

Коли частина шаблону приходить ззовні (пошуковий запит, ім'я файлу), її **обов'язково** екранують — інакше `.`, `*`, `(` змінять зміст шаблону, а незакрита дужка кине `SyntaxError`. У Node 24 і сучасних браузерах є `RegExp.escape`; для старих середовищ — заміна метасимволів.

```js
const query = "price (USD)*";
const manual = query.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
const re = new RegExp(RegExp.escape(query));
console.log(manual, re.test("total price (USD)* = 10"), RegExp.escape("a.b"), RegExp.escape("1x"));
let error = "";
try {
  new RegExp(query);
} catch (e) {
  error = e.name;
}
console.log(error);
```

```text
▶ price \(USD\)\* true \x61\.b \x31x
```

`RegExp.escape` екранує і перший символ, якщо це цифра чи літера (`\x31x`), щоб результат був безпечним навіть після `\1` чи `\c` у шаблоні.

## 4. Як рушій шукає збіг

JavaScript, як і Perl, PCRE, Python, Java, .NET і Ruby, використовує **рушій з поверненням** (backtracking). Його поведінку пояснюють п'ять правил.

### Правило 1. Найлівіший збіг

Рушій пробує почати збіг з позиції 0; якщо не вдалося — з позиції 1, і так далі. Перша позиція, з якої збіг можливий, і є результатом — навіть якщо далі є «кращий» збіг.

```js
console.log("cat category".match(/cat\w*/)[0], "xxaaa aaaaa".match(/a+/)[0], "xxaaa aaaaa".match(/a+/).index);
```

```text
▶ cat aaa 2
```

### Правило 2. Альтернатива — перша, що підійшла, а не найдовша

`a|ab` на тексті `ab` дає `a`: ліва гілка підійшла, і рушій зупинився. Порядок гілок важливий.

```js
console.log("ab".match(/a|ab/)[0], "ab".match(/ab|a/)[0], "ab".match(/(?:a|ab)$/)[0]);
```

```text
▶ a ab ab
```

У третьому випадку `a` підійшла, але далі `$` не виконалося — рушій **повернувся** до альтернативи і спробував `ab`.

### Правило 3. Квантифікатори жадібні й віддають назад

`*`, `+`, `?`, `{n,m}` спершу беруть якомога більше, а якщо решта шаблону не збігається — віддають по одному символу (backtracking).

```js
console.log('say "hi" and "bye"'.match(/".*"/)[0], 'say "hi" and "bye"'.match(/".*?"/)[0], "aaa".match(/a+a/)[0]);
```

```text
▶ "hi" and "bye" "hi" aaa
```

`".*"` захопив усе до **останньої** лапки: `.*` спершу дійшов до кінця рядка, потім віддавав символи, доки не знайшлася `"`. Лінивий `.*?` робить навпаки — бере якомога менше ([02.3-quantifiers.md](02.3-quantifiers.md)).

### Правило 4. Порожній збіг — теж збіг

`x*` може збігтися з нулем символів, тобто з порожнім рядком на будь-якій позиції.

```js
console.log("abc".replace(/x*/g, "-"), "abc".match(/x*/).index, "abc".match(/x*/)[0] === "", "abc".split(/(?:)/));
```

```text
▶ -a-b-c- 0 true [ 'a', 'b', 'c' ]
```

### Правило 5. Глобальні збіги не перекриваються

Після збігу пошук продовжується з його кінця. Тому в `aaaa` шаблон `aa` знаходиться двічі, а не тричі.

```js
console.log("aaaa".match(/aa/g), "banana".match(/ana/g), [..."banana".matchAll(/(?=(ana))/g)].map((m) => m.index));
```

```text
▶ [ 'aa', 'aa' ] [ 'ana' ] [ 1, 3 ]
```

Перекривні збіги шукають через lookahead нульової довжини ([03.2-lookaround.md](03.2-lookaround.md)).

## 5. Трасування пошуку

Подивимося, як рушій шукає `/a.*b/` у `xaybzb`:

```text
позиція 0: 'x' ≠ 'a' → зсув
позиція 1: 'a' = 'a'
  .* бере "ybzb" до кінця
  'b'? кінець рядка → віддати 'b'   (.* = "ybz")
  'b' = 'b' → збіг "aybzb" з позиції 1
```

Тепер `/a.*?b/`:

```text
позиція 1: 'a'
  .*? бере "" → 'b'? 'y' ≠ 'b'
  .*? бере "y" → 'b' = 'b' → збіг "ayb"
```

Ту саму логіку можна відтворити крихітним рушієм з поверненням — це корисно, щоб відчути, звідки береться перебір:

```js
const tokenize = (pattern) => {
  const tokens = [];
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    const quant = "*+?".includes(pattern[i + 1]) ? pattern[++i] : "";
    tokens.push({ ch, quant });
  }
  return tokens;
};
const matchHere = (tokens, text, ti, pi, stats) => {
  stats.steps++;
  if (pi === tokens.length) return ti;
  const { ch, quant } = tokens[pi];
  const one = (i) => i < text.length && (ch === "." || text[i] === ch);
  if (quant === "") return one(ti) ? matchHere(tokens, text, ti + 1, pi + 1, stats) : -1;
  const min = quant === "+" ? 1 : 0;
  const max = quant === "?" ? 1 : Infinity;
  let count = 0;
  while (count < max && one(ti + count)) count++;
  for (; count >= min; count--) {
    const end = matchHere(tokens, text, ti + count, pi + 1, stats);
    if (end >= 0) return end;
  }
  return -1;
};
const tinySearch = (pattern, text) => {
  const tokens = tokenize(pattern);
  const stats = { steps: 0 };
  for (let start = 0; start <= text.length; start++) {
    const end = matchHere(tokens, text, start, 0, stats);
    if (end >= 0) return { match: text.slice(start, end), index: start, steps: stats.steps };
  }
  return { match: null, steps: stats.steps };
};
```

```js
console.log(tinySearch("a.*b", "xaybzb"), "xaybzb".match(/a.*b/)[0]);
console.log(tinySearch("colou?r", "my colour"), tinySearch("ab+c", "abbbd"));
```

```text
▶ { match: 'aybzb', index: 1, steps: 6 } aybzb
▶ { match: 'colour', index: 3, steps: 10 } { match: null, steps: 10 }
```

Цей рушій підтримує лише літерали, `.` і жадібні `* + ?`, але працює так само, як справжній: перебирає стартові позиції, для квантифікатора бере максимум і віддає по одному. Лічильник кроків показує, скільки спроб знадобилося.

## 6. Дві родини рушіїв

| | З поверненням (backtracking) | Автоматні (DFA, Thompson NFA) |
|---|---|---|
| де | JS, Perl, PCRE, Python `re`, Java, .NET, Ruby | RE2, Go `regexp`, Rust `regex`, `grep`/`awk` (частково) |
| час | у найгіршому експоненційний | лінійний від довжини тексту |
| зворотні посилання `\1` | є | немає |
| lookaround | є | немає (або обмежено) |
| вибір між гілками | перша вдала | найлівіший найдовший (POSIX) або пріоритетний |
| ризик ReDoS | є | немає |

Рушій з поверненням виразніший, але погано написаний шаблон може перебирати експоненційну кількість варіантів — це атака ReDoS ([07-performance-and-redos.md](07-performance-and-redos.md)). Автоматні рушії гарантують лінійний час ціною відмови від `\1` і lookaround.

**Межі виразності.** «Справжні» регулярні вирази (з теорії автоматів) описують лише регулярні мови: вони не вміють рахувати без меж. Тому регулярним виразом неможливо перевірити правильну вкладеність дужок довільної глибини, повний HTML чи JSON. Зворотні посилання виходять за межі регулярних мов (`^(a+)b\1$` — «стільки ж a після b»), але вкладеності все одно не дають. Для структурованих форматів потрібен парсер ([09.2-parsing-and-tokenizing.md](09.2-parsing-and-tokenizing.md)).

```js
const balancedNaive = /^\(*\)*$/;
console.log(balancedNaive.test("(())"), balancedNaive.test("(()"), /^(a+)b\1$/.test("aaabaaa"), /^(a+)b\1$/.test("aaabaa"));
```

```text
▶ true true true false
```

## 7. Як писати й перевіряти шаблон

1. Зібрати **приклади**: що має збігатися і що — ні (включно з крайніми випадками).
2. Почати з найпростішого шаблону, що ловить позитивні приклади, і поступово уточнювати.
3. Перевіряти **обидва** набори автоматично — шаблон, що ловить усе, теж «працює» на позитивних.
4. Обмежувати шаблон якорями й класами, а не `.*`.
5. Для складних виразів — збирати з частин ([05-javascript-api.md](05-javascript-api.md)) або використовувати парсер.

```js
const isYear = /^(?:19|20)\d{2}$/;
const good = ["1999", "2024", "2000"];
const bad = ["999", "20245", "1899", "２０２４", "20a4", ""];
console.log(good.every((s) => isYear.test(s)), bad.filter((s) => isYear.test(s)));
```

```text
▶ true []
```

## Кілька способів зрозуміти

**1. Як мова для опису множин рядків.** `/colou?r/` — це компактний запис множини `{color, colour}`, а `/\d+/` — нескінченної множини всіх послідовностей цифр. Рушій перевіряє, чи містить текст елемент цієї множини.

**2. Як маленька програма.** Шаблон компілюється в програму: «прочитай `a`, потім спробуй якомога більше будь-яких символів, потім `b`, якщо не вийшло — повернись». Квантифікатори — цикли, альтернація — розгалуження з поверненням, група — підпрограма, що запам'ятовує результат.

**3. Як пошук у лабіринті.** Кожна позиція в тексті й шаблоні — кімната; альтернації й квантифікатори — розвилки. Рушій з поверненням іде вглиб першим коридором і повертається до останньої розвилки при глухому куті. Тому порядок гілок і жадібність визначають, який вихід знайдеться першим.

**4. Як скінченний автомат.** Теоретично шаблон без зворотних посилань — автомат зі станами й переходами за символами. Автоматний рушій просуває одночасно всі можливі стани й тому працює лінійно; рушій з поверненням пробує стани по одному.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| забути, що regex шукає підрядок | `/\d{4}/` приймає `123456` | якорі `^…$` для перевірки всього рядка |
| неекранована крапка | `/1.5/` збігається з `125` | `\.` |
| одинарний слеш у рядку для конструктора | `"\d"` стає `d` | `"\\d"` або `String.raw` |
| підставляти ввід у шаблон без екранування | зміна змісту, `SyntaxError`, ReDoS | `RegExp.escape` |
| чекати найдовшої альтернативи | `a\|ab` дає `a` | довшу гілку першою |
| `.*` замість конкретного класу | захоплює забагато, повільний перебір | `[^"]*`, `\d+` |
| перевіряти лише позитивні приклади | шаблон приймає сміття | набори «має» і «не має» |
| розбирати HTML, JSON, вкладені дужки регулярками | ламається на вкладеності | парсер |

## Шпаргалка

```js
/шаблон/прапорці   new RegExp("шаблон", "прапорці")   рядок: "\\d", String.raw`\d`
метасимволи: . [ ] ( ) { } * + ? ^ $ | \ /   екранування: \.   ввід: RegExp.escape(str)
re.test(s) → bool;  s.match(re) → [збіг, index]
правила: найлівіший збіг; перша вдала альтернатива; жадібні квантифікатори віддають назад;
         порожній збіг можливий; глобальні збіги не перекриваються
backtracking: виразний, ризик ReDoS; автоматні (RE2): лінійні, без \1 і lookaround
вкладеність і HTML — не для regex
```

## Задачі для закріплення

У задачах доступні `all(re, s)` — масив усіх збігів (прапорець `g` додається автоматично), `first(re, s)` — перший збіг або `null`, і `tinySearch(pattern, text)` — навчальний рушій з розділу 5 (літерали, `.`, жадібні `* + ?`), що повертає `{ match, index, steps }`.

### Рівень 1. Літерали й метасимволи

**1.** Що виведе код?

```js
console.log(/cat/.test("concatenate"), /cat/.test("Cat"), /cat/i.test("Cat"), first(/cat/, "scatter"), all(/at/, "cat sat at mat"));
```

**2.** Що виведе код?

```js
console.log(first(/3.14/, "pi=3714"), first(/3\.14/, "pi=3714"), first(/3\.14/, "pi=3.14159"));
```

**3.** Що виведе код?

```js
console.log(/a+b/.test("a+b"), /a\+b/.test("a+b"), /a+b/.test("aaab"), first(/\(x\)/, "f(x) = 1"));
```

**4.** Що виведе код?

```js
console.log(all(/\$\d+/, "cost: $10, $250 or 30$"), first(/\^/, "2^10"), first(/a\|b/, "a|b"));
```

**5.** Що виведе код?

```js
const re = /привіт/;
console.log(re.test("Привіт, світе"), re.test("ну привіт"), first(/ї+/, "ї ї їїї"), /é/.test("cafe\u0301"));
```

**6.** Що виведе код?

```js
const r = /ab+c/gi;
console.log(r.source, r.flags, String(r), r instanceof RegExp, typeof r);
```

**7.** Що виведе код?

```js
console.log(first(/a.c/, "a\nc"), first(/a.c/, "a c"), first(/a.c/, "a🙂c"), first(/a.c/u, "a🙂c"));
```

### Рівень 2. Екранування і конструктор

**8.** Що виведе код?

```js
const a = new RegExp("\d");
const b = new RegExp("\\d");
const c = new RegExp(String.raw`\d`);
console.log(a.source, b.source, c.source, a.test("5"), b.test("5"));
```

**9.** Що виведе код?

```js
const ext = ".js";
const naive = new RegExp(ext + "$");
const safe = new RegExp(RegExp.escape(ext) + "$");
console.log(naive.test("file_js"), safe.test("file_js"), safe.test("app.js"), safe.source);
```

**10.** Що виведе код?

```js
const inputs = ["(", "a[b", "c*", "?x", "ok"];
const results = inputs.map((s) => {
  try {
    new RegExp(s);
    return "ok";
  } catch (e) {
    return e.name;
  }
});
console.log(results, inputs.map((s) => new RegExp(RegExp.escape(s)).test(`--${s}--`)));
```

**11.** Що виведе код?

```js
console.log(RegExp.escape("1.5"), RegExp.escape("a-b"), RegExp.escape("x y"), RegExp.escape("$"));
```

**12.** Що виведе код?

```js
const path = "C:\\Users\\alex";
const re = new RegExp(RegExp.escape(path));
console.log(path.length, re.test("dir C:\\Users\\alex\\docs"), /\\/.test(path), all(/\\/, path).length);
```

**13.** Що виведе код?

```js
const word = "c++";
const count = (text) => (text.match(new RegExp(RegExp.escape(word), "g")) ?? []).length;
console.log(count("c++ and C++ and c++20"), count("c and c+"));
```

**14.** Що виведе код?

```js
const slashLiteral = /\/api\/v1\//;
const slashCtor = new RegExp("/api/v1/");
console.log(slashLiteral.test("/api/v1/users"), slashCtor.test("/api/v1/users"), slashCtor.source, String(slashCtor));
```

### Рівень 3. Правила рушія

**15.** Що виведе код?

```js
console.log(first(/a+/, "baaab aaaaaa"), "baaab aaaaaa".search(/a+/), first(/\d+/, "x1 22 333"));
```

**16.** Що виведе код?

```js
console.log(first(/Java|JavaScript/, "JavaScript"), first(/JavaScript|Java/, "JavaScript"), first(/(?:Java|JavaScript)\b/, "JavaScript"));
```

**17.** Що виведе код?

```js
console.log(first(/<.+>/, "<b>bold</b>"), first(/<.+?>/, "<b>bold</b>"), first(/<[^>]+>/, "<b>bold</b>"));
```

**18.** Що виведе код?

```js
console.log(first(/\d*/, "abc123"), first(/\d+/, "abc123"), "abc123".match(/\d*/).index);
```

**19.** Що виведе код?

```js
console.log("abc".replace(/b*/g, "-"), "abc".replace(/b*/, "-"), all(/b*/, "abc").length);
```

**20.** Що виведе код?

```js
console.log(all(/aba/, "abababa"), all(/(?=aba)/, "abababa").length, all(/\d\d/, "12345"));
```

**21.** Що виведе код?

```js
console.log(first(/x*y/, "xxxz xy"), first(/a.*z/, "a z a z"), first(/a.*?z/, "a z a z"));
```

**22.** Що виведе код?

```js
console.log(first(/(?:a|ab)c/, "abc"), first(/a|ab|abc/, "abc"), first(/(?:a|ab|abc)$/, "abc"));
```

**23.** Що виведе код?

```js
console.log(first(/\d{2,4}/, "1234567"), all(/\d{2,4}/, "1234567"), first(/\d{2,4}?/, "1234567"));
```

**24.** Що виведе код?

```js
console.log("a1b2c3".split(/\d/), "a1b2c3".split(/(\d)/), "abc".split(/x*/), "a,b,,c".split(/,/));
```

### Рівень 4. Навчальний рушій

**25.** Що виведе код?

```js
console.log(tinySearch("abc", "xxabcxx"), tinySearch("abc", "ababab"));
```

**26.** Що виведе код?

```js
const cases = [["a*b", "aaab"], ["a*b", "b"], ["a+b", "b"], ["c.t", "cut"], ["c.?t", "ct"]];
console.log(cases.map(([p, t]) => tinySearch(p, t).match), cases.map(([p, t]) => first(new RegExp(p), t)));
```

**27.** Що виведе код?

```js
const greedy = tinySearch("a.*b", "a" + "x".repeat(10) + "b");
const failing = tinySearch("a.*b", "a" + "x".repeat(10));
console.log(greedy.match.length, greedy.steps, failing.match, failing.steps);
```

**28.** Що виведе код?

```js
const steps = [5, 10, 20].map((n) => tinySearch("a*a*b", "a".repeat(n)).steps);
console.log(steps, steps[2] / steps[1] > 3);
```

**29.** Що виведе код?

```js
const t = "the color and the colour";
const ours = tinySearch("colou?r", t);
console.log(ours.match, ours.index, t.match(/colou?r/).index, tinySearch("q?", "abc"));
```

### Рівень 5. Межі й перевірка

**30.** Що виведе код?

```js
const re = /\d{3}/;
const anchored = /^\d{3}$/;
console.log(["123", "1234", "a123b", "12"].map((s) => [re.test(s), anchored.test(s)]));
```

**31.** Що виведе код?

```js
const isHex = /^#[0-9a-f]{6}$/i;
const tests = ["#ff00aa", "#FF00AA", "#ff00a", "ff00aa", "#ff00aaa", "#gg00aa"];
console.log(tests.filter((s) => isHex.test(s)));
```

**32.** Що виведе код?

```js
const sameAgain = /^(\w+) \1$/;
console.log(sameAgain.test("bye bye"), sameAgain.test("bye bya"), sameAgain.test("go go go"));
```

**33.** Що виведе код?

```js
const nested = /^\((?:[^()]|\([^()]*\))*\)$/;
console.log(nested.test("(a(b)c)"), nested.test("(a(b(c))d)"), nested.test("(a(b)"));
```

**34.** Що виведе код?

```js
const loose = /\d+-\d+/;
const strict = /^\d{4}-\d{2}$/;
const samples = ["2024-05", "2024-5", "x2024-05y", "20245-05"];
console.log(samples.map((s) => `${loose.test(s) ? "L" : "-"}${strict.test(s) ? "S" : "-"}`).join(" "));
```

### Рівень 6. Нюанси

**35.** Що виведе код?

```js
const r = /a/;
console.log(/a/ === /a/, String(/a/) === String(/a/), r === r, new RegExp(r) === r, new RegExp(r).source === r.source);
```

**36.** Що виведе код?

```js
console.log(new RegExp("").source, new RegExp("").test("anything"), String(new RegExp("")), /(?:)/.test(""));
```

**37.** Що виведе код?

```js
console.log(new RegExp("a/b").source, new RegExp("\n").source.length, new RegExp("\\n").test("\n"), /\n/.source);
```

**38.** Що виведе код?

```js
console.log(first(/./, ""), first(/a?/, ""), "".match(/a?/).index, "".split(/,/), "".split(""));
```

**39.** Що виведе код?

```js
console.log(first(/\s+/, "a \t\n b").length, first(/ /, "a\u00a0b"), first(/\s/, "a\u00a0b") === "\u00a0");
```

**40.** Що виведе код?

```js
const text = "one two three";
console.log(text.match(/\w+/), text.match(/\w+/g), text.match(/\d+/g), text.match(/\d+/));
```

### Рівень 7. Питання

**41.** Чим регулярний вираз відрізняється від простого пошуку підрядка і коли достатньо `includes`?

**42.** Чому `/a|ab/` на рядку `ab` знаходить лише `a`, а `/".*"/` захоплює забагато?

**43.** Що означає правило найлівішого збігу і як воно взаємодіє з жадібністю?

**44.** Чим відрізняються рушії з поверненням і автоматні і що це означає на практиці?

**45.** Чому регулярні вирази не підходять для розбору HTML, JSON чи вкладених дужок?

**46.** Як правильно вбудувати користувацький текст у регулярний вираз?

### Рівень 8. Практика

**47.** Напишіть функцію `highlight(text, query)`, що обгортає всі входження пошукового запиту (без урахування регістру, запит може містити будь-які символи) у `<mark>…</mark>`, зберігаючи оригінальний регістр знайденого тексту. Порожній запит повертає текст без змін. Перевірте на запитах з метасимволами.

**48.** Розширте навчальний рушій `tinySearch`: напишіть `tinySearchAll(pattern, text)`, що повертає всі неперекривні збіги, як `matchAll`, правильно обробляючи порожні збіги (після порожнього збігу зсуватися на один символ). Порівняйте з вбудованим рушієм на кількох шаблонах.

**49.** Напишіть `testPattern(re, { accept, reject })` — допоміжну функцію для розробки шаблонів: повертає об'єкт з масивами `missed` (рядки з `accept`, які шаблон не прийняв) і `leaked` (рядки з `reject`, які він прийняв). Використайте її, щоб показати, як поступово уточнюється шаблон для часу `HH:MM` (24-годинний формат) від `/\d+:\d+/` до правильного.

**50.** Порахуйте частоту слів у тексті: напишіть `wordFrequency(text, top)` — слова як послідовності літер будь-якої мови (з апострофом усередині, як у «м'ята» і «don't»), без урахування регістру, повернути `top` найчастіших пар `[слово, кількість]` (при рівності — за алфавітом). Використайте `\p{L}` з прапорцем `u`.

### Відповіді

1. `▶ true false true cat [ 'at', 'at', 'at', 'at' ]`

2. `▶ 3714 null 3.14`

3. `▶ false true true (x)`

4. `▶ [ '$10', '$250' ] ^ a|b`

5. `▶ false true ї false`

6. `▶ ab+c gi /ab+c/gi true object`

7. `▶ null a c null a🙂c`

8. `▶ d \d \d false true`

9. `▶ true false true \.js$`

10. `▶ [ 'SyntaxError', 'SyntaxError', 'ok', 'SyntaxError', 'ok' ] [ true, true, true, true, true ]`

11. `▶ \x31\.5 \x61\x2db \x78\x20y \$`

12. `▶ 13 true true 2`

13. `▶ 2 0`

14. `▶ true true \/api\/v1\/ /\/api\/v1\//`

15. `▶ aaa 1 1`

16. `▶ Java JavaScript JavaScript`

17. `▶ <b>bold</b> <b> <b>`

18. `▶  123 0`

19. `▶ -a--c- -abc 4`

20. `▶ [ 'aba', 'aba' ] 3 [ '12', '34' ]`

21. `▶ xy a z a z a z`

22. `▶ abc a abc`

23. `▶ 1234 [ '1234', '567' ] 12`

24. Результат:

   ```text
   ▶ [ 'a', 'b', 'c', '' ] [
   ▶   'a', '1', 'b',
   ▶   '2', 'c', '3',
   ▶   ''
   ▶ ] [ 'a', 'b', 'c' ] [ 'a', 'b', '', 'c' ]
   ```

25. `▶ { match: 'abc', index: 2, steps: 6 } { match: null, steps: 13 }`

26. `▶ [ 'aaab', 'b', null, 'cut', 'ct' ] [ 'aaab', 'b', null, 'cut', 'ct' ]`

27. `▶ 12 5 null 24`

28. `▶ [ 83, 363, 2023 ] true`

29. `▶ color 4 4 { match: '', index: 0, steps: 2 }`

30. `▶ [ [ true, true ], [ true, false ], [ true, false ], [ false, false ] ]`

31. `▶ [ '#ff00aa', '#FF00AA' ]`

32. `▶ true false false`

33. `▶ true false false`

34. `▶ LS L- L- L-`

35. `▶ false true true false true`

36. `▶ (?:) true /(?:)/ true`

37. `▶ a\/b 2 true \n`

38. `▶ null  0 [ '' ] []`

39. `▶ 4 null true`

40. `▶ [ 'one', index: 0, input: 'one two three', groups: undefined ] [ 'one', 'two', 'three' ] null null`

41. Пошук підрядка (`includes`, `indexOf`) перевіряє одну конкретну послідовність символів. Регулярний вираз описує множину рядків: класи символів (будь-яка цифра), повторення (одна чи більше), варіанти (або це, або те), позиційні умови (початок рядка, межа слова), групи для витягування частин і зворотні посилання. Тому регулярки потрібні, коли шукане має форму, а не точне значення: дата, число будь-якої довжини, слово з великої літери, ключ=значення. Якщо ж шукається фіксований текст, `includes`, `startsWith`, `endsWith` і `indexOf` простіші, швидші, не потребують екранування і не мають ризику ReDoS; навіть заміну фіксованого тексту краще робити через `replaceAll` з рядком. Регулярний вираз з літерального тексту, зібраний з користувацького вводу без екранування, — часта помилка: точка чи дужка змінюють зміст. Хороше правило: брати regex, коли без нього довелося б писати цикл з ручною перевіркою символів.

42. Обидва ефекти пояснює модель рушія з поверненням. Альтернація перевіряється зліва направо, і рушій зупиняється на першій гілці, з якою весь шаблон вдався, — він не порівнює гілки за довжиною. Для `a|ab` перша гілка `a` підійшла, решти шаблону немає, тож збіг — `a`. Довшу гілку треба ставити першою або додати умову після альтернації (якір, межу слова), щоб коротка гілка не завершувала збіг. Квантифікатор `.*` жадібний: спочатку він бере все до кінця рядка, а потім віддає по одному символу, доки не знайдеться закривальна лапка — тому зупиняється на останній лапці в рядку, а не на першій після відкривальної. Виправлення — лінивий квантифікатор `.*?`, що бере якомога менше, або точніший клас `[^"]*`, який узагалі не може перейти через лапку і не потребує повернень. Другий варіант кращий: він і правильніший, і швидший.

43. Рушій перебирає стартові позиції в тексті зліва направо і для кожної намагається зіставити весь шаблон; результат — збіг з першої позиції, де це вдалося. Лише в межах цієї стартової позиції діють жадібність і порядок альтернатив: жадібний квантифікатор робить збіг якомога довшим, але не може змусити рушій почати пізніше. Тому `/a+/` на тексті `baaab aaaaaa` знаходить `aaa` з позиції 1, хоча далі є довша послідовність: перша вдала позиція важливіша за довжину. Так само `/\d*/` на `abc123` знаходить порожній рядок на позиції 0, бо порожній збіг можливий уже там, і рушій не йде далі шукати цифри. Щоб знайти найдовший збіг серед усіх, треба зібрати всі збіги (`matchAll` з `g`) і вибрати найдовший у коді. POSIX-рушії мають інше правило — найлівіший і найдовший, тож та сама регулярка в `grep -E` може повертати інший збіг, ніж у JavaScript.

44. Рушій з поверненням (JavaScript, PCRE, Python, Java, .NET, Ruby) пробує варіанти по одному: на кожній розвилці йде першим шляхом, а при невдачі повертається до останньої розвилки. Це дозволяє підтримувати зворотні посилання, lookaround, ліниві квантифікатори та точно визначений порядок вибору, але для деяких шаблонів кількість спроб зростає експоненційно від довжини тексту — шаблон на кшталт `(a+)+$` на рядку з тисяч `a` і одного іншого символу може «повісити» процес (ReDoS). Автоматні рушії (RE2, Go, Rust `regex`) будують скінченний автомат і просувають усі можливі стани одночасно, тому час завжди лінійний, і будь-який шаблон безпечний для недовіреного вводу; ціна — немає `\1` і lookaround, а збіг вибирається за іншими правилами. На практиці: у JS варто писати шаблони без вкладених квантифікаторів над тим самим текстом, обмежувати довжину вводу, а для шаблонів від користувачів або великих обсягів — використовувати RE2-подібні бібліотеки.

45. Класичні регулярні вирази описують регулярні мови — ті, які розпізнає скінченний автомат. Скінченний автомат має обмежену пам'ять і не може рахувати без меж, тож не здатен перевірити, що кожна відкрита дужка закрита на правильному рівні вкладеності довільної глибини. HTML, XML, JSON, мови програмування — рекурсивні структури: елементи всередині елементів, об'єкти в об'єктах. Регулярка може впоратися з обмеженою глибиною (явно розписавши один-два рівні), але ламається на наступному, а також на рядках у лапках, коментарях, екрануванні, атрибутах з `>` усередині. Розширення на кшталт зворотних посилань чи рекурсії в PCRE (`(?R)`) формально виходять за межі регулярних мов, але в JavaScript рекурсії немає, а такі шаблони стають нечитабельними і крихкими. Правильний інструмент — парсер: `DOMParser` чи `parse5` для HTML, `JSON.parse` для JSON, токенізатор плюс рекурсивний спуск для власних мов. Регулярки при цьому залишаються корисними на рівні лексем — розпізнати число, ідентифікатор чи рядок.

46. Будь-який текст, що не є частиною вашого шаблону, — пошуковий запит, ім'я файлу, розширення, слово для підсвічування — треба екранувати перед вставкою в `new RegExp`. Інакше метасимволи змінять зміст: крапка почне збігатися з будь-яким символом, `*` і `+` стануть квантифікаторами, незакрита дужка викине `SyntaxError`, а спеціально підібраний ввід може створити шаблон з катастрофічним перебором (ReDoS). У сучасному JavaScript (Node 24, свіжі браузери) для цього є `RegExp.escape(text)`, яка екранує всі синтаксичні символи, а також перший символ, якщо це цифра чи літера, щоб уникнути злипання з попереднім `\1` чи `\x`. У старіших середовищах використовують заміну `text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")` (і `/`, якщо результат вставляється в літерал). Якщо ж потрібно лише знайти чи замінити фіксований текст, регулярка не потрібна взагалі: `includes`, `indexOf`, `split`/`join` і `replaceAll` з рядком працюють без екранування.

47. Один з розв'язків:

   ```js
   function highlight(text, query) {
     if (!query) return text;
     const re = new RegExp(RegExp.escape(query), "gi");
     return text.replace(re, (m) => `<mark>${m}</mark>`);
   }

   console.log(highlight("C++ and c++ are not C#", "c++"));
   console.log(highlight("Price: $5.00 (approx.)", "$5.00"));
   console.log(highlight("a.b.c", "."), highlight("nothing here", ""), highlight("Привіт, ПРИВІТ", "привіт"));
   ```

   Перевірка:

   ```text
   ▶ <mark>C++</mark> and <mark>c++</mark> are not C#
   ▶ Price: <mark>$5.00</mark> (approx.)
   ▶ a<mark>.</mark>b<mark>.</mark>c nothing here <mark>Привіт</mark>, <mark>ПРИВІТ</mark>
   ```

48. Один з розв'язків:

   ```js
   function tinySearchAll(pattern, text) {
     const tokens = tokenize(pattern);
     const out = [];
     let start = 0;
     while (start <= text.length) {
       let found = false;
       for (let s = start; s <= text.length; s++) {
         const end = matchHere(tokens, text, s, 0, { steps: 0 });
         if (end >= 0) {
           out.push(text.slice(s, end));
           start = end === s ? end + 1 : end;
           found = true;
           break;
         }
       }
       if (!found) break;
     }
     return out;
   }

   const cases = [["a+", "baaacaa"], ["x*", "abc"], ["b?", "abba"], ["c.t", "cat cot cut"], ["aa", "aaaaa"]];
   const ours = cases.map(([p, t]) => tinySearchAll(p, t));
   const native = cases.map(([p, t]) => [...t.matchAll(new RegExp(p, "g"))].map((m) => m[0]));
   console.log(ours, JSON.stringify(ours) === JSON.stringify(native));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   [ 'aaa', 'aa' ],
   ▶   [ '', '', '', '' ],
   ▶   [ '', 'b', 'b', '', '' ],
   ▶   [ 'cat', 'cot', 'cut' ],
   ▶   [ 'aa', 'aa' ]
   ▶ ] true
   ```

49. Один з розв'язків:

   ```js
   function testPattern(re, { accept, reject }) {
     return {
       missed: accept.filter((s) => !re.test(s)),
       leaked: reject.filter((s) => re.test(s)),
     };
   }

   const spec = {
     accept: ["00:00", "09:30", "23:59", "12:05"],
     reject: ["24:00", "9:30", "12:60", "123:45", "12:5", "ab:cd", " 12:30", "12:30pm"],
   };
   const attempts = [/\d+:\d+/, /^\d+:\d+$/, /^\d{2}:\d{2}$/, /^(?:[01]\d|2[0-3]):[0-5]\d$/];
   for (const re of attempts) {
     const r = testPattern(re, spec);
     console.log(String(re).padEnd(30), r.missed.length, r.leaked);
   }
   ```

   Перевірка:

   ```text
   ▶ /\d+:\d+/                      0 [
   ▶   '24:00',   '9:30',
   ▶   '12:60',   '123:45',
   ▶   '12:5',    ' 12:30',
   ▶   '12:30pm'
   ▶ ]
   ▶ /^\d+:\d+$/                    0 [ '24:00', '9:30', '12:60', '123:45', '12:5' ]
   ▶ /^\d{2}:\d{2}$/                0 [ '24:00', '12:60' ]
   ▶ /^(?:[01]\d|2[0-3]):[0-5]\d$/  0 []
   ```

50. Один з розв'язків:

   ```js
   function wordFrequency(text, top = 5) {
     const words = text.toLowerCase().match(/\p{L}+(?:['’]\p{L}+)*/gu) ?? [];
     const counts = new Map();
     for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
     return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top);
   }

   const text = `М'ята і ще раз м'ята! Don't stop, don't. Café, CAFÉ, cafe — і ще 42 рази "м'ята".`;
   console.log(wordFrequency(text, 4), wordFrequency("", 3), wordFrequency("1 2 3"));
   ```

   Перевірка:

   ```text
   ▶ [ [ "м'ята", 3 ], [ 'café', 2 ], [ "don't", 2 ], [ 'і', 2 ] ] [] []
   ```
