# Діалекти та регулярні вирази в командному рядку

«Регулярний вираз» — не один стандарт, а сімейство діалектів. Шаблон, що працює в JavaScript, може не скомпілюватися в `grep`, дати інший збіг у `sed`, вимагати інших екранувань у Python і зовсім не підтримуватися в Go. Відмінності стосуються синтаксису (`\d` чи `[[:digit:]]`, `+` чи `\+`), семантики (перший збіг чи найдовший, що означає `$`), можливостей (lookbehind, зворотні посилання, рекурсія) і рядків заміни (`$1` чи `\1`). Ця нотатка — карта діалектів, практичні команди `grep`, `sed`, `awk`, `perl` і таблиці перекладу шаблонів між JavaScript, Python, PCRE і POSIX.

Пов'язані нотатки: [01-basics-and-engine.md](01-basics-and-engine.md), [03.2-lookaround.md](03.2-lookaround.md), [04-flags.md](04-flags.md), [05-javascript-api.md](05-javascript-api.md), [07-performance-and-redos.md](07-performance-and-redos.md).

## 1. Родини діалектів

| Діалект | Де | Рушій | Особливості |
|---|---|---|---|
| POSIX BRE | `grep`, `sed` без прапорців, `vi` | різні | `\(` `\)` `\{` `\}` `\+` `\?` — метасимволи лише з `\` |
| POSIX ERE | `grep -E`, `sed -E`, `awk`, `egrep` | різні | `( ) { } + ? \|` без `\`; найлівіший-найдовший збіг |
| PCRE / PCRE2 | `grep -P` (GNU), PHP, nginx, Apache, R | з поверненням | lookaround, атомарні групи, посесивні, рекурсія, `\K` |
| Perl | `perl` | з поверненням | еталон для PCRE, найбагатший |
| ECMAScript | JavaScript, TypeScript | з поверненням | `u`/`v`, lookbehind довільної довжини, немає атомарних |
| Python `re` | Python | з поверненням | lookbehind фіксованої довжини; `regex` — розширений модуль |
| Java, .NET | JVM, C# | з поверненням | посесивні, атомарні; .NET — lookbehind довільної довжини |
| RE2 | Go `regexp`, Rust `regex`, Google | автоматний | лінійний час; немає `\1` і lookaround |

## 2. Як перевіряти шаблони з JavaScript

У прикладах нижче команди виконуються через `child_process`, а вивід порівнюється з JavaScript. На macOS `grep`, `sed` і `awk` — BSD-версії, на Linux — GNU; відмінності між ними наведено в таблицях.

```js
import { execFileSync } from "node:child_process";
const run = (file, args, input = "") => {
  try {
    return execFileSync(file, args, { input, encoding: "utf8", stdio: "pipe" }).trimEnd();
  } catch (e) {
    return (e.stdout ?? "").trimEnd();
  }
};
const sh = (cmd, input = "") => run("sh", ["-c", cmd], input);
const py = (code) => run("python3", ["-W", "ignore", "-c", code]);
const pl = (code, input = "") => run("perl", ["-e", code], input);
```

`sh(cmd, input)` виконує shell-команду з текстом на вході, `py(code)` — код Python, `pl(code, input)` — код Perl; кожна повертає стандартний вивід (порожній рядок, якщо збігів немає).

## 3. POSIX: BRE і ERE

У **BRE** (Basic) метасимволами є лише `.` `[ ]` `*` `^` `$` і `\`; дужки, фігурні дужки, `+`, `?` і `|` стають метасимволами **з** зворотним слешем (GNU-розширення) або не підтримуються взагалі. У **ERE** (Extended) усе як у звичному синтаксисі.

```js
console.log(sh("grep 'a\\+b'", "ab\naab\nb\n"), "|", sh("grep -E 'a+b'", "ab\naab\nb\n"), "|", sh("grep 'a+b'", "a+b\nab\n"));
console.log(sh("sed 's/\\(a\\)\\(b\\)/\\2\\1/g'", "abab\n"), sh("sed -E 's/(a)(b)/\\2\\1/g'", "abab\n"), sh("grep -o '[0-9]\\{2\\}'", "a12b345\n").split("\n"));
```

```text
▶ ab
▶ aab | ab
▶ aab | a+b
▶ baba baba [ '12', '34' ]
```

### Класи POSIX

Замість `\d \w \s` POSIX використовує іменовані класи **всередині** квадратних дужок: `[[:digit:]]`, `[[:alpha:]]`, `[[:alnum:]]`, `[[:space:]]`, `[[:upper:]]`, `[[:lower:]]`, `[[:punct:]]`, `[[:xdigit:]]`. Вони залежать від локалі (`LC_ALL`), тож можуть охоплювати кирилицю.

```js
console.log(sh("sed -E 's/[[:digit:]]+/#/g'", "a12b3\n"), sh("grep -oE '[[:upper:]][[:lower:]]+'", "Hello World\n").split("\n"), sh("grep -cE '^[[:space:]]*$'", "a\n\n  \nb\n"));
```

```text
▶ a#b# [ 'Hello', 'World' ] 2
```

JavaScript POSIX-класів не має: `[[:digit:]]` у JS — це клас з символів `[ : d i g t`, за яким іде `]`.

```js
console.log(/[[:digit:]]/.test("5"), /[[:digit:]]/.test(":]"), "5".match(/[[:digit:]]+/));
```

```text
▶ false true null
```

### Найлівіший-найдовший збіг

POSIX вимагає, щоб з усіх збігів, що починаються в найлівішій позиції, обирався **найдовший** — незалежно від порядку альтернатив. Рушії з поверненням (JS, Perl, Python) беруть **першу вдалу** альтернативу.

```js
console.log(sh("grep -oE 'a|ab'", "ab\n"), "ab".match(/a|ab/)[0], py("import re; print(re.search(r'a|ab', 'ab').group())"), pl('"ab" =~ /a|ab/; print $&'));
```

```text
▶ ab a a a
```

## 4. grep

| Опція | Дія |
|---|---|
| `-E` | ERE |
| `-F` | фіксований рядок, без регулярок (найшвидше) |
| `-P` | PCRE (лише GNU grep) |
| `-i` | без регістру |
| `-v` | інвертувати: рядки без збігу |
| `-o` | друкувати лише збіги, кожен з нового рядка |
| `-c` | кількість рядків зі збігом |
| `-n` | номери рядків |
| `-w` | лише цілі слова |
| `-x` | увесь рядок |
| `-r` / `-R` | рекурсивно по каталогах |
| `-l` | лише імена файлів |
| `-A n` / `-B n` / `-C n` | контекст після / до / навколо |
| `-e p1 -e p2` | кілька шаблонів |

```js
const log = "INFO start\nERROR disk full\nWARN slow\nERROR net down\ninfo done\n";
console.log(sh("grep -c ERROR", log), sh("grep -n -i '^info'", log).split("\n"), sh("grep -v -E 'INFO|WARN'", log).split("\n"));
console.log(sh("grep -oE '[a-z]+ (full|down)'", log).split("\n"), sh("grep -w 'net'", "net\nnetwork\na net b\n").split("\n"), sh("grep -x 'ab'", "ab\nabc\n"));
```

```text
▶ 2 [ '1:INFO start', '5:info done' ] [ 'ERROR disk full', 'ERROR net down', 'info done' ]
▶ [ 'disk full', 'net down' ] [ 'net', 'a net b' ] ab
```

`grep -F` шукає текст буквально — правильний вибір для пошуку рядка з крапками, дужками чи зірочками.

```js
console.log(sh("grep -F 'a.b'", "a.b\naxb\n"), "|", sh("grep 'a.b'", "a.b\naxb\n").split("\n"), "|", sh("grep -cF '[x]'", "[x]\nx\n"));
```

```text
▶ a.b | [ 'a.b', 'axb' ] | 1
```

У GNU grep `-P` вмикає PCRE з `\d`, lookaround і `\K`. BSD grep (macOS) `-P` не має — замість нього використовують `perl` або `grep -E` з POSIX-класами.

## 5. sed

`sed` — потоковий редактор: читає рядок, застосовує команди, друкує. Головна команда — `s/шаблон/заміна/прапорці`.

| Елемент | Значення |
|---|---|
| `-E` (`-r` у GNU) | ERE замість BRE |
| `-n` + `p` | друкувати лише явно вказані рядки |
| `-i` | редагувати файл на місці (GNU: `-i`, BSD: `-i ''`) |
| `s/a/b/g` | замінити всі входження в рядку |
| `s/a/b/2` | замінити друге входження |
| `s/a/b/I` | без регістру (GNU) |
| `\1`…`\9` | групи в заміні |
| `&` | увесь збіг |
| `/шаблон/d` | видалити рядки зі збігом |
| `s|a|b|` | будь-який роздільник замість `/` |

```js
const log = "INFO start\nERROR disk full\nWARN slow\nERROR net down\ninfo done\n";
console.log(sh("sed -E 's/([a-z]+)@([a-z.]+)/\\2 at \\1/'", "ann@site.com\n"), sh("sed 's/o/0/2'", "foo boo\n"), sh("sed 's/[0-9]*/[&]/g'", "a12b\n"));
console.log(sh("sed -n '/ERROR/p'", log).split("\n"), sh("sed '/^$/d'", "a\n\nb\n").split("\n"), sh("sed 's|/usr/local|/opt|'", "/usr/local/bin\n"));
```

```text
▶ site.com at ann fo0 boo []a[12]b[]
▶ [ 'ERROR disk full', 'ERROR net down' ] [ 'a', 'b' ] /opt/bin
```

У `sed` немає ледачих квантифікаторів, lookaround і `\d` (у BSD). «До першої лапки» пишуть заперечним класом `[^"]*`.

```js
console.log(sh(`sed -E 's/"[^"]*"/""/g'`, 'a="1" b="22"\n'), sh(`sed -E 's/".*"/""/'`, 'a="1" b="22"\n'));
```

```text
▶ a="" b="" a=""
```

## 6. awk

`awk` використовує ERE: шаблон у `/…/` як умова рядка, оператор `~` для поля, функції `sub`, `gsub`, `match`, `split`.

```js
const csv = "ann,30,kyiv\nbob,17,lviv\ncarl,45,odesa\n";
console.log(sh("awk -F, '$2 ~ /^[0-9]+$/ && $2 >= 18 {print $1}'", csv).split("\n"), sh("awk '{gsub(/[aeiou]/, \"*\"); print}'", "banana\n"));
console.log(sh("awk 'match($0, /[0-9]+/) {print substr($0, RSTART, RLENGTH)}'", "id=42;x\nnone\n"), sh("awk '{n = split($0, a, /[,;]/); print n, a[2]}'", "a,b;c\n"));
```

```text
▶ [ 'ann', 'carl' ] b*n*n*
▶ 42 3 b
```

`match` встановлює `RSTART` і `RLENGTH`; `gsub` повертає кількість замін і змінює поле на місці.

## 7. Perl — PCRE у терміналі

Perl — найпотужніший інструмент регулярок у командному рядку і доступний майже скрізь. Однорядкові програми:

| Команда | Дія |
|---|---|
| `perl -ne 'print if /re/'` | як `grep` з PCRE |
| `perl -pe 's/a/b/g'` | як `sed` |
| `perl -pi -e 's/a/b/g' file` | редагування на місці |
| `perl -lne 'print $1 if /(re)/'` | друк групи |
| `perl -0777 -pe '…'` | увесь файл як один рядок (багаторядкові шаблони) |

```js
console.log(sh("perl -ne 'print if /\\d{3}/'", "ab\n1234\n12\n"), sh("perl -pe 's/(?<=\\$)\\d+/N/g'", "cost $10 and $200\n"), sh("perl -lne 'print $1 if /id=(\\d+)/'", "id=7\nx\nid=42\n").split("\n"));
```

```text
▶ 1234 cost $N and $N [ '7', '42' ]
```

Можливості Perl/PCRE, яких немає в JavaScript:

| Конструкція | Значення | Замінник у JS |
|---|---|---|
| `a++`, `a*+` | посесивні квантифікатори | `(?=(a+))\1` |
| `(?>…)` | атомарна група | `(?=(…))\1` |
| `\K` | «забути» все, що зліва, у збігу | lookbehind |
| `(?R)`, `(?1)` | рекурсія | немає (парсер) |
| `(?(1)a\|b)` | умовний вираз | альтернація з lookaround |
| `\A \z \Z \G` | абсолютні якорі | `^ $` без `m`, `y` |
| `(?x)` | розширений режим з пробілами й коментарями | збирання з частин |
| `\Q…\E` | буквальний текст | `RegExp.escape` |

```js
console.log(pl('print "aaa" =~ /^a++a$/ ? "match" : "no"'), "aaa".match(/^a+a$/)?.[0], pl('$_ = "price 100"; s/price \\K\\d+/X/; print'), pl('print "((a)(b))" =~ /^(\\((?:[^()]|(?1))*\\))$/ ? "balanced" : "no"'));
console.log(pl('print "a.b" =~ /^\\Qa.b\\E$/ ? 1 : 0, "axb" =~ /^\\Qa.b\\E$/ ? 1 : 0'), pl('print "2024-05" =~ / (\\d{4}) - (\\d{2}) /x ? "$2/$1" : "no"'));
```

```text
▶ no aaa price X balanced
▶ 10 05/2024
```

## 8. Python `re`

| Аспект | Python | JavaScript |
|---|---|---|
| літерал | `r"\d+"` (сирий рядок) | `/\d+/` |
| увесь рядок | `re.fullmatch` | `^…$` |
| з початку | `re.match` | `^` або `y` |
| усі збіги | `re.findall` (групи!), `re.finditer` | `matchAll` |
| іменована група | `(?P<name>…)` і `(?<name>…)` (3.12+…) | `(?<name>…)` |
| посилання в шаблоні | `(?P=name)`, `\1` | `\k<name>`, `\1` |
| заміна | `\1`, `\g<name>`, `\g<0>` | `$1`, `$<name>`, `$&` |
| `$` без `MULTILINE` | кінець **або перед фінальним `\n`** | лише кінець |
| `\Z` | абсолютний кінець | `(?![\s\S])` |
| lookbehind | фіксована довжина | довільна |
| прапорці | `re.I`, `re.M`, `re.S`, `re.X`, `re.A`; вбудовані `(?i)` | `i m s …`; `(?i:…)` |
| `\w`, `\d` | Unicode за замовчуванням | ASCII |

```js
console.log(py("import re; print(re.search(r'^hi$', 'hi\\n') is not None, re.fullmatch(r'\\d+', '123x'), re.findall(r'(\\w)(\\d)', 'a1b2'))"), /^hi$/.test("hi\n"));
console.log(py("import re\ntry:\n  re.compile(r'(?<=a+)b')\nexcept re.error as e:\n  print('error:', e)"), /(?<=a+)b/.test("aab"));
console.log(py("import re; print(re.findall(r'\\w+', 'Привіт world'), re.findall(r'\\w+', 'Привіт world', re.A))"), "Привіт world".match(/\w+/g));
```

```text
▶ True None [('a', '1'), ('b', '2')] false
▶ error: look-behind requires fixed-width pattern true
▶ ['Привіт', 'world'] ['world'] [ 'world' ]
```

`re.findall` з групами повертає **групи**, а не повні збіги — часта пастка при перекладі з JS.

```js
console.log(py("import re; print(re.findall(r'\\d+', 'a1b22'), re.findall(r'(\\d)\\d*', 'a1b22'), re.sub(r'(\\w+)@(\\w+)', r'\\2:\\1', 'ann@site'))"));
```

```text
▶ ['1', '22'] ['1', '2'] site:ann
```

## 9. Інші середовища

| Середовище | Нотатки |
|---|---|
| Go `regexp` | RE2: немає `\1`, lookaround; `(?P<name>…)`; лінійний час |
| Rust `regex` | RE2-подібний; `fancy-regex` додає lookaround |
| Java | `Pattern`; посесивні, атомарні; подвійне екранування в рядках `"\\d"` |
| .NET | lookbehind довільної довжини, балансувальні групи, `RegexOptions.NonBacktracking` |
| PostgreSQL | `~`, `~*`, `regexp_replace`, `regexp_matches`; ARE (схожий на Perl) |
| MySQL 8 | `REGEXP`, `REGEXP_REPLACE` (ICU) |
| VS Code | пошук — JS-синтаксис; заміна — `$1`; `\n` для багаторядкових |
| vim | «magic»-режими: `\v` (very magic) робить синтаксис схожим на ERE |

## 10. Переклад шаблонів

| Задача | JavaScript | Python | PCRE / Perl | POSIX ERE |
|---|---|---|---|---|
| цифра | `\d` | `\d` (Unicode) | `\d` | `[[:digit:]]` або `[0-9]` |
| символ слова | `\w` (ASCII) | `\w` (Unicode) | `\w` | `[[:alnum:]_]` |
| межа слова | `\b` | `\b` | `\b` | `\<` `\>` (GNU), `[[:<:]]` (BSD) |
| лінивий | `*?` | `*?` | `*?` | немає |
| lookahead | `(?=…)` | `(?=…)` | `(?=…)` | немає |
| іменована група | `(?<n>…)` | `(?P<n>…)` | `(?<n>…)` | немає |
| заміна групою | `$1` | `\1` | `$1` (Perl), `\1` | `\1` (sed) |
| увесь збіг у заміні | `$&` | `\g<0>` | `$&` | `&` (sed) |
| без регістру | `/…/i` | `re.I` / `(?i)` | `/…/i`, `(?i)` | `grep -i` |
| багаторядковий `^ $` | `m` | `re.M` | `m`, `(?m)` | за замовчуванням построково |

```js
const jsToSedReplacement = (r) => r.replace(/\$(\d)/g, "\\$1").replace(/\$&/g, "&");
const repl = jsToSedReplacement("$2-$1 [$&]");
console.log(repl, sh(`sed -E 's/([a-z]+)=([0-9]+)/${repl}/'`, "x=1\n"), "x=1".replace(/([a-z]+)=([0-9]+)/, "$2-$1 [$&]"));
```

```text
▶ \2-\1 [&] 1-x [x=1] 1-x [x=1]
```

## Кілька способів зрозуміти

**1. Як мови-родички.** Діалекти регулярок — як мови однієї родини: спільна основа (`.`, `*`, `[ ]`, `^ $`), різні «слова» для того самого (`\d` проти `[[:digit:]]`, `$1` проти `\1`) і різні «граматичні» можливості (lookbehind, рекурсія). Перекладаючи, звіряйтеся з таблицею, а не з інтуїцією.

**2. Як дві філософії рушіїв.** POSIX-інструменти і RE2 мислять автоматами: найдовший збіг, лінійний час, мінімум можливостей. Perl-подібні рушії мислять пошуком з поверненням: перша вдала гілка, багато можливостей, ризик ReDoS. Більшість відмінностей у поведінці випливає з цього вибору.

**3. Як шар екранування.** Шаблон проходить кілька рівнів інтерпретації: shell (лапки, `$`, `\`), рядок мови (`"\\d"` у Java), сам рушій. У терміналі шаблон беруть в одинарні лапки, щоб shell нічого не змінив; у мовах — у сирі рядки (`r"…"`, `String.raw`).

**4. Як інструменти конвеєра.** `grep` фільтрує рядки, `sed` змінює, `awk` розбирає на поля і рахує, `perl` робить усе з повним PCRE. Вони поєднуються через `|` і працюють построково — тому багаторядкові шаблони в них вимагають окремих прийомів (`perl -0777`, `sed N`).

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `grep 'a+'` без `-E` | `+` буквальний | `grep -E 'a+'` або `'a\+'` (GNU) |
| `\d` у BSD `sed`/`grep -E` | не підтримується | `[0-9]`, `[[:digit:]]` |
| `grep -P` на macOS | опції немає | `perl -ne`, `grep -E` |
| `$1` у заміні `sed` | буквально `$1` | `\1` |
| подвійні лапки навколо шаблону в shell | `$`, `\`, `` ` `` інтерпретує shell | одинарні лапки |
| `.*?` у `sed`/`awk` | лінивих немає | `[^x]*` |
| переносити lookbehind у Python | фіксована довжина | переписати |
| переносити шаблон з `\1`/lookaround у Go | не підтримується | розбір у коді |
| `re.findall` з групами | повертає групи | `(?:…)` або `finditer` |
| чекати першої альтернативи в POSIX | береться найдовша | не покладатися на порядок |
| `sed -i` на macOS без `''` | помилка або файл резервної копії | `sed -i '' …` (BSD) |

## Шпаргалка

```js
BRE: \( \) \{ \} \+ \?        ERE (-E): ( ) { } + ? |       POSIX: найлівіший-НАЙДОВШИЙ
[[:digit:]] [[:alpha:]] [[:alnum:]] [[:space:]] [[:upper:]] [[:punct:]]
grep -E -F -i -v -o -c -n -w -x -r -l -A/-B/-C     grep -P — лише GNU
sed -E 's/(a)(b)/\2\1/g'  & — увесь збіг   /re/d   -n '/re/p'   -i '' (BSD)
awk '/re/'  $2 ~ /re/  gsub(/re/, "x")  match($0, /re/) → RSTART RLENGTH
perl -ne 'print if /re/'  -pe 's///g'  -lne 'print $1 if /(re)/'  -0777 (увесь файл)
Python: r"…", fullmatch, findall(групи!), \1 \g<name>, $ перед фінальним \n, lookbehind фіксований
PCRE: a++ (?>…) \K (?R) \Q…\E \A \z     Go/RE2: без \1 і lookaround
```

## Задачі для закріплення

У задачах доступні `sh(cmd, input)` — виконати shell-команду з текстом на вході, `py(code)` — виконати код Python, `pl(code, input)` — виконати код Perl. `grep`, `sed` і `awk` — BSD-версії (як на macOS).

### Рівень 1. grep

**1.** Що виведе код?

```js
const t = "apple\nBanana\ncherry\napricot\n";
console.log(sh("grep '^a'", t).split("\n"), sh("grep -i 'an'", t), sh("grep -c 'r'", t), sh("grep -v 'a'", t));
```

**2.** Що виведе код?

```js
const t = "a1\nb22\nc333\n";
console.log(sh("grep -E '[0-9]{2,}'", t).split("\n"), sh("grep '[0-9]{2,}'", t), sh("grep '[0-9]\\{2,\\}'", t).split("\n"));
```

**3.** Що виведе код?

```js
const t = "id=1 id=22\nnone\nid=333\n";
console.log(sh("grep -oE 'id=[0-9]+'", t).split("\n"), sh("grep -oE '[0-9]+'", t).length, sh("grep -n 'none'", t));
```

**4.** Що виведе код?

```js
const t = "cat\ncatalog\nthe cat sat\nbobcat\n";
console.log(sh("grep -w cat", t).split("\n"), sh("grep -x cat", t), sh("grep -c cat", t));
```

**5.** Що виведе код?

```js
const t = "1+1\n11\n1.1\n1x1\n";
console.log(sh("grep -F '1.1'", t), sh("grep '1.1'", t).split("\n"), sh("grep -F '1+1'", t), sh("grep -E '1+1'", t).split("\n"));
```

**6.** Що виведе код?

```js
const t = "ERROR a\nWARN b\nINFO c\nERROR d\n";
console.log(sh("grep -E 'ERROR|WARN'", t).split("\n").length, sh("grep -e ERROR -e INFO", t).split("\n").length, sh("grep -A1 WARN", t).split("\n"));
```

### Рівень 2. sed

**7.** Що виведе код?

```js
console.log(sh("sed 's/a/A/'", "banana\n"), sh("sed 's/a/A/g'", "banana\n"), sh("sed 's/a/A/3'", "banana\n"), sh("sed 's/an/[&]/g'", "banana\n"));
```

**8.** Що виведе код?

```js
console.log(sh("sed -E 's/([0-9]{4})-([0-9]{2})-([0-9]{2})/\\3.\\2.\\1/'", "2024-05-17\n"), sh("sed 's/\\([a-z]*\\) \\([a-z]*\\)/\\2 \\1/'", "hello world\n"));
```

**9.** Що виведе код?

```js
const t = "# comment\ncode 1\n\n# other\ncode 2\n";
console.log(sh("sed '/^#/d'", t).split("\n"), sh("sed -n '/code/p'", t).split("\n"), sh("sed -e '/^#/d' -e '/^$/d'", t).split("\n"));
```

**10.** Що виведе код?

```js
const t = 'name="Ann" city="Kyiv"\n';
console.log(sh(`sed -E 's/"[^"]*"/X/'`, t), sh(`sed -E 's/".*"/X/'`, t), sh(`sed -E 's/"([^"]*)"/<\\1>/g'`, t));
```

**11.** Що виведе код?

```js
console.log(sh("sed 's/$1/X/'", "cost $1\n"), sh("sed -E 's/(a)/$1/'", "a\n"), sh("sed -E 's/(a)/\\1\\1/'", "a\n"), sh("sed 's/[[:space:]]\\{1,\\}/ /g'", "a   b\t\tc\n"));
```

**12.** Що виведе код?

```js
console.log(sh("sed 's#/#\\\\#g'", "a/b/c\n"), sh("sed 's|http://|https://|'", "http://x.io\n"), sh("sed -E 's/^[[:space:]]+|[[:space:]]+$//g'", "  pad  \n") + "|");
```

### Рівень 3. awk

**13.** Що виведе код?

```js
const t = "ann 30\nbob x\ncarl 45\n";
console.log(sh("awk '$2 ~ /^[0-9]+$/ {print $1}'", t).split("\n"), sh("awk '$2 !~ /^[0-9]+$/'", t), sh("awk '/^[ab]/ {n++} END {print n}'", t));
```

**14.** Що виведе код?

```js
console.log(sh("awk '{c = gsub(/a/, \"A\"); print c, $0}'", "banana\n"), sh("awk '{sub(/a/, \"A\"); print}'", "banana\n"), sh("awk '{gsub(/[0-9]+/, \"<&>\"); print}'", "a1b22\n"));
```

**15.** Що виведе код?

```js
console.log(sh("awk 'match($0, /[0-9]+/) {print RSTART, RLENGTH, substr($0, RSTART, RLENGTH)}'", "abc123def\nnone\n"), sh("awk '{print split($0, p, /[-:]/), p[1], p[3]}'", "2024-05:17\n"));
```

**16.** Що виведе код?

```js
const t = "GET /a 200\nPOST /b 500\nGET /c 404\nGET /a 200\n";
console.log(sh("awk '$3 ~ /^[45]/ {print $2}'", t).split("\n"), sh("awk '$1 == \"GET\" && $3 == 200 {c[$2]++} END {for (k in c) print k, c[k]}'", t));
```

### Рівень 4. Perl

**17.** Що виведе код?

```js
console.log(sh("perl -ne 'print if /^\\d+$/'", "12\na1\n345\n").split("\n"), sh("perl -pe 's/(\\w+)@(\\w+)/$2:$1/'", "ann@site\n"), sh("perl -lne 'print $& if /\\d+/'", "a1b22\nx\n"));
```

**18.** Що виведе код?

```js
console.log(pl('print "aaa" =~ /^a*+a$/ ? "y" : "n"; print "aaa" =~ /^a*a$/ ? "y" : "n"; print "abc" =~ /^(?>a|ab)c$/ ? "y" : "n"; print "abc" =~ /^(?:a|ab)c$/ ? "y" : "n"'));
```

**19.** Що виведе код?

```js
console.log(pl('$_ = "width: 100px"; s/width: \\K\\d+/50/; print'), pl('$_ = "a1b2"; my @d = /\\d/g; print scalar(@d), "@d"'), pl('$_ = "x"; print /\\Ax\\z/ ? 1 : 0'));
```

**20.** Що виведе код?

```js
const bal = '/^(\\((?:[^()]++|(?1))*\\))$/';
console.log(["(a)", "((a)(b))", "(()", "(a))"].map((s) => pl(`print "${s}" =~ ${bal} ? 1 : 0`)).join(""));
```

**21.** Що виведе код?

```js
console.log(pl('print "1+1" =~ /^\\Q1+1\\E$/ ? 1 : 0, "11" =~ /^\\Q1+1\\E$/ ? 1 : 0'), pl('print "ab12" =~ /^ [a-z]+ # letters\n \\d+ $/x ? "ok" : "no"'));
```

### Рівень 5. Python

**22.** Що виведе код?

```js
console.log(py("import re; print(re.match(r'\\d+', 'a12'), re.search(r'\\d+', 'a12').group(), re.fullmatch(r'\\d+', '12') is not None)"));
```

**23.** Що виведе код?

```js
console.log(py("import re; print(re.findall(r'\\d+', 'a1b22'), re.findall(r'(\\w)(\\d)', 'a1b2'), re.findall(r'(\\w)\\d', 'a1b2'))"), "a1b2".match(/(\w)\d/g));
```

**24.** Що виведе код?

```js
console.log(py("import re; print(bool(re.search(r'x$', 'x\\n')), bool(re.search(r'x\\Z', 'x\\n')), bool(re.search(r'x$', 'x\\ny')))"), /x$/.test("x\n"));
```

**25.** Що виведе код?

```js
console.log(py("import re; print(re.sub(r'(\\w+)-(\\w+)', r'\\2-\\1', 'ab-cd'), re.sub(r'(?P<w>\\w+)', r'<\\g<w>>', 'hi'), re.sub(r'\\d', lambda m: str(int(m.group())*2), 'a1b4'))"));
```

**26.** Що виведе код?

```js
console.log(py("import re\nfor p in [r'(?<=ab)c', r'(?<=a|bc)d', r'(?<=a+)b']:\n  try:\n    re.compile(p); print('ok')\n  except re.error: print('err')").split("\n"));
```

**27.** Що виведе код?

```js
console.log(py("import re; print(re.findall(r'\\w+', 'Київ 2024'), re.findall(r'\\d', '٣3'), re.findall(r'\\w+', 'Київ 2024', re.ASCII))"), "Київ 2024".match(/\w+/g));
```

### Рівень 6. Порівняння діалектів

**28.** Що виведе код?

```js
const alt = (cmd) => sh(cmd, "abc\n");
console.log(alt("grep -oE 'a|ab|abc'"), "abc".match(/a|ab|abc/)[0], pl('"abc" =~ /a|ab|abc/; print $&'), py("import re; print(re.search(r'a|ab|abc', 'abc').group())"));
```

**29.** Що виведе код?

```js
const t = "xaaay";
console.log(sh("grep -oE 'a*'", t + "\n").split("\n"), t.match(/a*/g).filter(Boolean), py("import re; print(re.findall(r'a*', 'xaaay'))"));
```

**30.** Що виведе код?

```js
console.log(sh("sed 's/x*/-/g'", "abc\n"), "abc".replace(/x*/g, "-"), py("import re; print(re.sub(r'x*', '-', 'abc'))"), pl('$_ = "abc"; s/x*/-/g; print'));
```

**31.** Що виведе код?

```js
console.log(/[[:alpha:]]+/.exec("abc:]")?.[0], sh("grep -oE '[[:alpha:]]+'", "abc:]\n"), py("import re; print(re.findall(r'[[:alpha:]]+', 'abc:]'))"));
```

**32.** Що виведе код?

```js
const t = "Hello World";
console.log(sh("grep -oE '\\<[A-Z]'", t + "\n").split("\n"), sh("grep -oE '[[:<:]][A-Z]'", t + "\n").split("\n"), t.match(/\b[A-Z]/g));
```

### Рівень 7. Екранування в shell

**33.** Що виведе код?

```js
const price = "cost $5\n";
console.log(sh("grep -c '\\$5'", price), sh('grep -c "\\$5"', price), sh("grep -c '$5'", price), sh("echo \"$HOME\" | grep -c '/'"));
```

**34.** Що виведе код?

```js
console.log(sh("printf 'a.b\\naxb\\n' | grep -c 'a\\.b'"), sh("printf 'a.b\\naxb\\n' | grep -c 'a[.]b'"), sh("printf 'a.b\\naxb\\n' | grep -c a.b"));
```

**35.** Що виведе код?

```js
const pattern = "a.b*";
const quoted = `'${pattern.replace(/'/g, "'\\''")}'`;
console.log(quoted, sh(`grep -cF ${quoted}`, "a.b*\naxbb\n"), sh(`grep -c ${quoted}`, "a.b*\naxbb\n"));
```

### Рівень 8. Переклад

**36.** Що виведе код?

```js
const toPosix = (src) => src.replace(/\\d/g, "[0-9]").replace(/\\s/g, "[[:space:]]").replace(/\\w/g, "[[:alnum:]_]");
const js = /\d{3}\s\w+/.source;
const posix = toPosix(js);
console.log(posix, sh(`grep -oE '${posix}'`, "id 123 abc_1 x\n"), "id 123 abc_1 x".match(new RegExp(js))[0]);
```

**37.** Що виведе код?

```js
const toPythonRepl = (r) => r.replace(/\$<(\w+)>/g, "\\g<$1>").replace(/\$(\d)/g, "\\$1").replace(/\$&/g, "\\g<0>");
const r = toPythonRepl("$<y>/$2 [$&]");
console.log(r, py(`import re; print(re.sub(r'(?P<y>\\d+)-(\\d+)', r'${r}', '2024-05'))`), "2024-05".replace(/(?<y>\d+)-(\d+)/, "$<y>/$2 [$&]"));
```

**38.** Що виведе код?

```js
const pyNamed = (src) => src.replace(/\(\?<(?![=!])(\w+)>/g, "(?P<$1>");
const src = /(?<y>\d{4})-(?<m>\d{2})(?<=\d)(?<!x)/.source;
console.log(pyNamed(src), py(`import re; print(re.match(r'${pyNamed(src)}', '2024-05').groupdict())`));
```

**39.** Що виведе код?

```js
console.log(sh("grep -c x", "a\nb\n"), JSON.stringify(sh("grep x", "a\nb\n")), sh("grep -q a && echo found", "a\n"), sh("grep -q z || echo missing", "a\n"));
```

**40.** Що виведе код?

```js
const t = "key = value\n# skip\nother=1\n";
console.log(sh("awk -F' *= *' '/^[^#]/ {print $1 \"|\" $2}'", t).split("\n"), sh("sed -nE 's/^([a-z]+) *= *(.*)$/\\2/p'", t).split("\n"));
```

**41.** Що виведе код?

```js
console.log(pl('print join("|", split /\\s*,\\s*/, "a , b,c")'), py("import re; print(re.split(r'\\s*,\\s*', 'a , b,c'))"), "a , b,c".split(/\s*,\s*/));
```

### Рівень 9. Питання

**42.** Чим POSIX BRE відрізняється від ERE і чому `grep 'a+'` не працює як очікується?

**43.** Що означає «найлівіший-найдовший» збіг у POSIX і як це впливає на перенесення шаблонів?

**44.** Які відмінності між Python `re` і JavaScript найчастіше ламають перенесений код?

**45.** Чому шаблони в shell беруть в одинарні лапки і що робити, якщо шаблон сам містить одинарну лапку?

**46.** Коли варто брати `perl` замість `grep`/`sed`, а коли — писати скрипт мовою програмування?

### Рівень 10. Практика

**47.** Напишіть `crossCheck(pattern, inputs)`, що перевіряє той самий ERE-сумісний шаблон у трьох середовищах — JavaScript (`test`), `grep -E` (рядки, що збіглися) і Python (`re.search`) — і повертає рядки, на яких відповіді розходяться. Перевірте на шаблонах, де діалекти відрізняються.

**48.** Напишіть `jsToSed(source, replacement)`, що перетворює простий JS-шаблон і рядок заміни на команду `sed -E 's/…/…/g'`: `\d` → `[0-9]`, `\s` → `[[:space:]]`, `\w` → `[[:alnum:]_]`, `(?:` → `(`, `/` у шаблоні екранується; у заміні `$n` → `\n`, `$&` → `&`, буквальні `&` і `/` екрануються. Шаблони з lookaround і лінивими квантифікаторами відхиляйте. Перевірте, що `sed` і `replace` дають однаковий результат.

**49.** Напишіть однорядкову програму Perl (виконайте через `pl`), що з журналу витягує для кожного рядка з `ERROR` код помилки (`code=NNN`) і повідомлення в лапках, друкуючи `NNN: message`, а в кінці — кількість таких рядків. Порівняйте з еквівалентом на JavaScript.

**50.** Напишіть `translateToPython(source, flags)` — перетворення JS-регулярки на рядок виклику `re.compile(r'…', flags)`: іменовані групи `(?<n>…)` → `(?P<n>…)`, `\k<n>` → `(?P=n)`, прапорці `i m s` → `re.I | re.M | re.S`, `u`/`v`/`g`/`y`/`d` відкидаються; для `\w`, `\d`, `\b` без `u` додається `re.A`, щоб зберегти ASCII-семантику JS. Перевірте результат, виконавши в Python пошук на кількох рядках.

### Відповіді

1. `▶ [ 'apple', 'apricot' ] Banana 2 cherry`

2. `▶ [ 'b22', 'c333' ]  [ 'b22', 'c333' ]`

3. `▶ [ 'id=1', 'id=22', 'id=333' ] 8 2:none`

4. `▶ [ 'cat', 'the cat sat' ] cat 4`

5. `▶ 1.1 [ '1+1', '1.1', '1x1' ] 1+1 [ '11' ]`

6. `▶ 3 3 [ 'WARN b', 'INFO c' ]`

7. `▶ bAnana bAnAnA bananA b[an][an]a`

8. `▶ 17.05.2024 world hello`

9. `▶ [ 'code 1', '', 'code 2' ] [ 'code 1', 'code 2' ] [ 'code 1', 'code 2' ]`

10. `▶ name=X city="Kyiv" name=X name=<Ann> city=<Kyiv>`

11. `▶ cost X $1 aa a b c`

12. `▶ a\b\c https://x.io pad|`

13. `▶ [ 'ann', 'carl' ] bob x 2`

14. `▶ 3 bAnAnA bAnana a<1>b<22>`

15. `▶ 4 3 123 3 2024 17`

16. `▶ [ '/b', '/c' ] /a 2`

17. `▶ [ '12', '345' ] site:ann 1`

18. `▶ nyny`

19. `▶ width: 50px 21 2 1`

20. `▶ 1100`

21. `▶ 10 ok`

22. `▶ None 12 True`

23. `▶ ['1', '22'] [('a', '1'), ('b', '2')] ['a', 'b'] [ 'a1', 'b2' ]`

24. `▶ True False False false`

25. `▶ cd-ab <hi> a2b8`

26. `▶ [ 'ok', 'err', 'err' ]`

27. `▶ ['Київ', '2024'] ['٣', '3'] ['2024'] [ '2024' ]`

28. `▶ abc a a a`

29. `▶ [ 'aaa' ] [ 'aaa' ] ['', 'aaa', '', '']`

30. `▶ -a-b-c- -a-b-c- -a-b-c- -a-b-c-`

31. `▶ :] abc [':]']`

32. `▶ [ 'H', 'W' ] [ 'H', 'W' ] [ 'H', 'W' ]`

33. `▶ 1 1 1 1`

34. `▶ 1 1 2`

35. `▶ 'a.b*' 1 2`

36. `▶ [0-9]{3}[[:space:]][[:alnum:]_]+ 123 abc_1 123 abc_1`

37. `▶ \g<y>/\2 [\g<0>] 2024/05 [2024-05] 2024/05 [2024-05]`

38. `▶ (?P<y>\d{4})-(?P<m>\d{2})(?<=\d)(?<!x) {'y': '2024', 'm': '05'}`

39. `▶ 0 "" found missing`

40. `▶ [ 'key|value', 'other|1' ] [ 'value', '1' ]`

41. `▶ a|b|c ['a', 'b', 'c'] [ 'a', 'b', 'c' ]`

42. У POSIX Basic Regular Expressions (BRE), які `grep` і `sed` використовують за замовчуванням, особливе значення мають лише `.`, `[ ]`, `*`, `^`, `$` і зворотний слеш. Дужки групування, фігурні дужки інтервалів, `+`, `?` і `|` у BRE — звичайні символи; щоб отримати їхнє «регулярне» значення, треба написати `\(`, `\)`, `\{`, `\}`, а `\+`, `\?` і `\|` — це GNU-розширення, яких може не бути в інших реалізаціях. Тому `grep 'a+'` шукає буквальний рядок `a+`. Extended Regular Expressions (ERE), що вмикаються `grep -E`, `sed -E` і використовуються в `awk`, мають звичний синтаксис без зворотних слешів. Обидва варіанти не мають `\d`, `\w`, `\s` (у POSIX замість них класи `[[:digit:]]`, `[[:alnum:]]`, `[[:space:]]`), не мають лінивих квантифікаторів і lookaround, а зворотні посилання формально є лише в BRE. На практиці варто завжди писати `-E` і POSIX-класи — так шаблон працюватиме і в GNU, і в BSD версіях.

43. Стандарт POSIX вимагає, щоб серед усіх збігів, які починаються в найлівішій можливій позиції, обирався найдовший, причому і підвирази мають бути якомога довшими зліва направо. Це природно для автоматних рушіїв, які розглядають усі варіанти одночасно. Рушії з поверненням — Perl, PCRE, Python, Java, JavaScript — натомість беруть перший варіант, що дав повний збіг, у порядку альтернатив і з урахуванням жадібності. Тому `a|ab` на тексті `ab` у `grep -oE` дає `ab`, а в JavaScript і Python — `a`. При перенесенні шаблонів з POSIX-інструментів у код (і навпаки) треба перевіряти альтернації, де одна гілка є префіксом іншої: у JavaScript довші гілки ставлять першими або додають межу після альтернації. Ліниві квантифікатори в POSIX відсутні саме тому, що суперечать правилу найдовшого збігу. Для перевірки поведінки найпростіше запустити той самий шаблон в обох середовищах на крайових прикладах.

44. Перше — `$` без прапорця `MULTILINE`: у Python він збігається і в самому кінці, і перед фінальним переведенням рядка, тож `re.search(r'^\d+$', '123\n')` успішний, а в JavaScript — ні; абсолютний кінець у Python — `\Z`. Друге — `\w`, `\d`, `\s` і `\b` у Python за замовчуванням Unicode (кирилиця — символи слова, арабські цифри — `\d`), а в JavaScript — ASCII; у Python ASCII-поведінку вмикає `re.ASCII`. Третє — lookbehind у Python має бути фіксованої довжини (`(?<=a+)` — помилка), тоді як JavaScript допускає довільну. Четверте — API: `re.match` прив'язується до початку, `re.fullmatch` — до всього рядка, `re.findall` з групами повертає групи (або кортежі груп), а не повні збіги. П'яте — синтаксис заміни: `\1`, `\g<name>`, `\g<0>` замість `$1`, `$<name>`, `$&`, і завжди сирі рядки `r"…"`, щоб Python не обробив зворотні слеші. Шосте — іменовані групи традиційно пишуться `(?P<name>…)` з посиланням `(?P=name)`. Прапорці задаються константами `re.I`, `re.M`, `re.S`, `re.X` або вбудованими `(?i)` на початку шаблону.

45. Шаблон у командному рядку спершу обробляє shell, і лише потім він потрапляє до `grep`, `sed` чи `perl`. Без лапок shell розгортає `*`, `?` і `[…]` як маски файлів, а пробіл ділить шаблон на аргументи. У подвійних лапках shell підставляє змінні (`$5`, `$HOME`), виконує команди в `` `…` `` і `$(…)` та обробляє частину зворотних слешів, тож `"\$5"` і `'$5'` — різні речі, а `"$1"` перетворюється на порожній рядок. Одинарні лапки передають текст буквально, без жодних підстановок, тому шаблони і програми `awk`/`sed`/`perl` майже завжди пишуть в одинарних лапках. Одинарну лапку всередині одинарних лапок записати неможливо, тож рядок розривають: `'it'\''s'` — закрити лапки, екранована лапка, відкрити знову; або використовують `$'…'` у bash/zsh, або класи на кшталт `[']` чи `\x27` у самому шаблоні (`grep -P`, `perl`). Якщо шаблон будується програмно, найбезпечніше не формувати shell-рядок взагалі, а передавати аргументи масивом (`execFile`, `spawn` без shell).

46. `grep`, `sed` і `awk` ідеальні для простих построкових задач: відфільтрувати рядки, замінити фрагмент, порахувати, вибрати поля; вони є скрізь і швидкі. Але їхні регулярки — POSIX, без `\d` у BSD-версіях, без лінивих квантифікаторів, lookaround і зручних іменованих груп, а поведінка GNU і BSD відрізняється в деталях (`sed -i`, `grep -P`, `\+`). `perl` дає повний PCRE (lookaround, `\K`, атомарні групи, рекурсію, `\Q…\E`, `/x`), однаково поводиться на macOS і Linux і має однорядкові режими, що замінюють `grep` (`-ne 'print if /re/'`) і `sed` (`-pe 's///g'`, `-pi -e` для файлів), а з `-0777` обробляє весь файл як один рядок для багаторядкових шаблонів. Скрипт на JavaScript чи Python варто писати, коли логіка виходить за межі однієї заміни: розбір структурованих даних (CSV з лапками, JSON, логи з кількома форматами), умовні перетворення, звіти, тести. Там регулярки працюють разом з повноцінним кодом, їх легше читати, тестувати й підтримувати.

47. Один з розв'язків:

   ```js
   function crossCheck(pattern, inputs) {
     const js = inputs.map((s) => new RegExp(pattern).test(s));
     let grepOut = "";
     try {
       grepOut = execFileSync("grep", ["-E", pattern], { input: inputs.join("\n") + "\n", encoding: "utf8", stdio: "pipe" });
     } catch (e) {
       grepOut = e.stdout ?? "";
     }
     const grepSet = new Set(grepOut.split("\n").filter((l) => l !== ""));
     const pyOut = execFileSync("python3", ["-c", "import re, sys, json; p = sys.argv[1]; print(json.dumps([re.search(p, s) is not None for s in json.loads(sys.argv[2])]))", pattern, JSON.stringify(inputs)], { encoding: "utf8", stdio: "pipe" });
     const pyRes = JSON.parse(pyOut);
     return inputs
       .map((s, i) => ({ s, js: js[i], grep: grepSet.has(s), py: pyRes[i] }))
       .filter((r) => !(r.js === r.grep && r.grep === r.py));
   }

   console.log(crossCheck("^[0-9]+$", ["123", "12a", "٣"]));
   console.log(crossCheck("^[[:digit:]]+$", ["123", ":]"]));
   console.log(crossCheck("^\\w+$", ["abc", "Київ", "a_1"]));
   ```

   Перевірка:

   ```text
   ▶ []
   ▶ [
   ▶   { s: '123', js: false, grep: true, py: false },
   ▶   { s: ':]', js: true, grep: false, py: true }
   ▶ ]
   ▶ [ { s: 'Київ', js: false, grep: true, py: true } ]
   ```

48. Один з розв'язків:

   ```js
   function jsToSed(source, replacement) {
     if (/\(\?<?[=!]|[*+?}]\?/.test(source)) throw new Error(`not portable: ${source}`);
     const pattern = source
       .replace(/\\d/g, "[0-9]")
       .replace(/\\s/g, "[[:space:]]")
       .replace(/\\w/g, "[[:alnum:]_]")
       .replace(/\(\?:/g, "(")
       .replace(/(?<!\\)\//g, "\\/");
     const repl = replacement
       .replace(/\//g, "\\/")
       .replace(/&/g, "\\&")
       .replace(/\$&/g, "&")
       .replace(/\$\\&/g, "&")
       .replace(/\$(\d)/g, "\\$1");
     return `sed -E 's/${pattern}/${repl}/g'`;
   }

   const cases = [
     [/(\w+)@(\w+)\.com/, "$2 & $1", "ann@site.com bob@mail.com"],
     [/(\d{4})-(\d{2})/, "$2/$1 [$&]", "on 2024-05 and 1999-12"],
     [/(?:a|b)\s+/, "_", "a  b\tc"],
   ];
   for (const [re, r, text] of cases) {
     const cmd = jsToSed(re.source, r);
     const viaSed = sh(cmd, text + "\n");
     const viaJs = text.replace(new RegExp(re.source, "g"), r);
     console.log(viaSed === viaJs, viaSed);
   }
   try {
     jsToSed(/a(?=b)/.source, "x");
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ true site & ann mail & bob
   ▶ true on 05/2024 [2024-05] and 12/1999 [1999-12]
   ▶ true __c
   ▶ not portable: a(?=b)
   ```

49. Один з розв'язків:

   ```js
   const log = `INFO start
   ERROR code=500 msg="db down"
   WARN code=301 msg="moved"
   ERROR code=404 msg="not found"
   ERROR no code here
   `;
   const perlOut = pl('while (<STDIN>) { if (/ERROR.*?code=(\\d+).*?msg="([^"]*)"/) { print "$1: $2\\n"; $n++ } } print "total: ", $n // 0, "\\n"', log);
   const jsLines = [...log.matchAll(/^.*ERROR.*?code=(\d+).*?msg="([^"]*)".*$/gm)].map((m) => `${m[1]}: ${m[2]}`);
   const jsOut = [...jsLines, `total: ${jsLines.length}`].join("\n");
   console.log(perlOut);
   console.log(perlOut === jsOut);
   ```

   Перевірка:

   ```text
   ▶ 500: db down
   ▶ 404: not found
   ▶ total: 2
   ▶ true
   ```

50. Один з розв'язків:

   ```js
   function translateToPython(source, flags) {
     const src = source.replace(/\(\?<(?![=!])(\w+)>/g, "(?P<$1>").replace(/\\k<(\w+)>/g, "(?P=$1)");
     const map = { i: "re.I", m: "re.M", s: "re.S" };
     const pyFlags = [...flags].filter((f) => map[f]).map((f) => map[f]);
     if (/\\[wdbWDB]/.test(source)) pyFlags.push("re.A");
     return `re.compile(r'${src.replace(/'/g, "\\'")}'${pyFlags.length ? ", " + pyFlags.join(" | ") : ""})`;
   }

   const re = /(?<w>\w+) \k<w>/i;
   const compiled = translateToPython(re.source, re.flags);
   const inputs = ["bye bye", "Bye BYE", "Київ Київ", "a b"];
   const pyRes = py(`import re, json\np = ${compiled}\nprint(json.dumps([bool(p.search(s)) for s in ${JSON.stringify(inputs)}]))`);
   console.log(compiled);
   console.log(pyRes, JSON.stringify(inputs.map((s) => re.test(s))));
   ```

   Перевірка:

   ```text
   ▶ re.compile(r'(?P<w>\w+) (?P=w)', re.I | re.A)
   ▶ [true, true, false, false] [true,true,false,false]
   ```
