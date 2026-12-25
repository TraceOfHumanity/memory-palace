# Продуктивність і ReDoS

Рушій регулярних виразів JavaScript — **з поверненням** (backtracking): при невдачі він повертається до останньої розвилки і пробує інший варіант ([01-basics-and-engine.md](01-basics-and-engine.md)). Поки шаблон знаходить збіг, це швидко. Але для деяких шаблонів на «майже підхожому» тексті кількість варіантів росте **експоненційно** або **поліноміально** від довжини вводу, і один виклик `test` блокує потік Node.js на секунди, хвилини чи години. Це **ReDoS** (Regular expression Denial of Service) — реальна вразливість, через яку падали Stack Overflow, Cloudflare і сотні npm-пакетів. Ця нотатка пояснює, звідки береться катастрофічний перебір, як розпізнати вразливий шаблон, як його переписати і як захистити систему, навіть якщо шаблон не під вашим контролем.

Пов'язані нотатки: [01-basics-and-engine.md](01-basics-and-engine.md), [02.3-quantifiers.md](02.3-quantifiers.md), [03.1-groups-and-alternation.md](03.1-groups-and-alternation.md), [03.2-lookaround.md](03.2-lookaround.md), [05-javascript-api.md](05-javascript-api.md), [08-dialects-and-cli.md](08-dialects-and-cli.md).

## 1. Звідки береться катастрофа

Рушій з поверненням обходить дерево варіантів углиб. Якщо збіг є, він знаходить його на першій вдалій гілці. Якщо збігу **немає**, він зобов'язаний перебрати **всі** гілки, перш ніж зсунути стартову позицію. Проблема виникає, коли одна й та сама ділянка тексту може бути розібрана шаблоном **багатьма способами**.

Шаблон `^(a+)+$` на рядку `aaaa…a!`:

- зовнішній `+` може розбити послідовність з n символів `a` на ітерації будь-яким способом — це 2ⁿ⁻¹ розбиттів;
- `!` в кінці робить `$` неможливим, тож рушій перебирає всі розбиття;
- кожен додатковий символ подвоює роботу.

```js
const time = (re, s) => {
  re.test("");
  re.lastIndex = 0;
  const t = performance.now();
  re.test(s);
  return performance.now() - t;
};
```

Хелпер `time` спершу один раз «прогріває» регулярку: V8 виконує перший виклик в інтерпретаторі й лише потім компілює шаблон у машинний код, тож без прогріву перше вимірювання завищене.

```js
const t20 = time(/^(a+)+$/, "a".repeat(20) + "!");
const t24 = time(/^(a+)+$/, "a".repeat(24) + "!");
console.log(t24 / t20 > 4, time(/^a+$/, "a".repeat(100000) + "!") < 50, /^(a+)+$/.test("a".repeat(100000)));
```

```text
▶ true true true
```

Чотири додаткові символи — у ~16 разів довше. На 40 символах це вже години. При цьому на **підхожому** вводі той самий шаблон миттєвий — тому вразливість легко пропустити в тестах.

## 2. Три патерни вразливості

### Вкладені квантифікатори над тим самим текстом

`(a+)+`, `(\d+)*`, `(\w*)*`, `(a*b*)*` — зовнішній квантифікатор повторює внутрішній, який сам може захопити довільну частину.

### Перекривні альтернативи під квантифікатором

`(a|a)+`, `(a|aa)+`, `(\w|\d)+`, `(\s|.)*` — гілки можуть збігатися з тим самим текстом, тож кожен символ можна віднести до різних гілок.

```js
const slowAlt = time(/^(a|aa)+$/, "a".repeat(32) + "!");
const fastAlt = time(/^a+$/, "a".repeat(32) + "!");
const overlapClass = time(/^(\w|\d)+$/, "1".repeat(20) + "!");
console.log(slowAlt > fastAlt, overlapClass > 10 * time(/^\w+$/, "1".repeat(20) + "!"));
```

```text
▶ true true
```

### Суміжні квантифікатори, що претендують на те саме

`\d+\d+`, `\w*\s*\w*`, `.*.*=` — кожен символ між ними можна віддати лівому або правому. Це дає **поліноміальну** складність: O(n²), O(n³). Не так страшно, як експонента, але на мегабайтному вводі смертельно.

```js
const q1 = time(/^\d+\d+\d+x/, "1".repeat(300));
const q2 = time(/^\d+\d+\d+x/, "1".repeat(600));
console.log(q2 / q1 > 3);
```

```text
▶ true
```

### Квадратичність через перебір стартових позицій

Навіть шаблон без вкладеності стає квадратичним, якщо невдала спроба з кожної позиції проходить до кінця тексту: `\s+$` на рядку з тисяч пробілів і символом у кінці, `a*b` на рядку з `a`.

```js
const s1 = time(/\s+$/, " ".repeat(5000) + "x");
const s2 = time(/\s+$/, " ".repeat(10000) + "x");
console.log(s2 / s1 > 2, time(/(?<!\s)\s+$/, " ".repeat(10000) + "x") < s2);
```

```text
▶ true true
```

`(?<!\s)\s+$` починає спробу лише на першому пробілі серії, тож перебір стартових позицій зникає. Саме шаблон `\s+$` у функції `trim` поклав Stack Overflow у 2016 році.

## 3. Як розпізнати вразливий шаблон

Ставте три питання до кожного квантифікатора:

1. **Чи є квантифікатор усередині іншого квантифікатора** (на будь-якій глибині), і чи може внутрішня частина збігтися з тим самим текстом різними способами?
2. **Чи перетинаються гілки альтернації** під квантифікатором (чи існує рядок, що підходить під дві гілки)?
3. **Чи стоять поруч квантифікатори**, класи яких перетинаються, без обов'язкового роздільника між ними?

Якщо так — перевірте шаблон на «злому» вводі: довга послідовність символів, що задовольняє повторювану частину, плюс символ, що ламає кінець.

```js
const attack = (re, unit, tail = "!", n = 22) => time(re, unit.repeat(n) + tail);
console.log(
  attack(/^(\w+\s?)*$/, "a", "!", 22) > 5,
  attack(/^[\w\s]*$/, "a", "!", 22) < 5,
  attack(/^(\d+\.?)+$/, "1", "x", 22) > 5,
  attack(/^\d+(?:\.\d+)*$/, "1", "x", 22) < 5,
);
```

```text
▶ true true true true
```

Інструменти статичного аналізу: правило `regexp/no-super-linear-backtracking` з `eslint-plugin-regexp`, `recheck`, `safe-regex2`; сканери залежностей теж відстежують CVE з ReDoS.

## 4. Як виправляти

### Прибрати вкладеність

| Вразливий | Безпечний |
|---|---|
| `(a+)+` | `a+` |
| `(\d+)*` | `\d*` |
| `(\w+\s?)*` | `[\w\s]*` або `\w+(?:\s\w+)*` |
| `(\d+\.?)+` | `\d+(?:\.\d+)*` |
| `(a\|aa)+` | `a+` |
| `(\w\|\d)+` | `\w+` |

Головний принцип — **кожен символ тексту можна віднести лише до однієї частини шаблону**. Коли повторювана частина починається з обов'язкового роздільника (`(?:\.\d+)*`), розбиття стає однозначним.

```js
const versionBad = /^(\d+\.?)+$/;
const versionGood = /^\d+(?:\.\d+)*$/;
const inputs = ["1", "1.2.3", "10.0", "1.", ".1", "1..2", "a"];
console.log(inputs.map((s) => versionBad.test(s)), inputs.map((s) => versionGood.test(s)));
```

```text
▶ [
▶   true,  true,
▶   true,  true,
▶   false, false,
▶   false
▶ ] [
▶   true,  true,
▶   true,  false,
▶   false, false,
▶   false
▶ ]
```

Зверніть увагу: «безпечна» версія не приймає `1.` — переписування може змінити зміст, тож завжди перевіряйте еквівалентність на наборі прикладів.

### Взаємовиключні гілки і точні класи

Замість `.*` — клас, що не може перейти через роздільник (`[^"]*`, `[^,\n]*`). Замість перекривних гілок — гілки, що починаються з різних символів.

### Розгортання циклу (unrolling the loop)

Класичний прийом Джеффрі Фрідла для «звичайні символи, іноді спеціальна послідовність»: `normal* (special normal*)*`. Для рядка в лапках з екрануванням:

```js
const naive = /"(?:[^"\\]|\\.)*"/;
const unrolled = /"[^"\\]*(?:\\.[^"\\]*)*"/;
const samples = [`"plain"`, `"with \\"escaped\\" quotes"`, `"unterminated`, `"a\\\\"b"`];
console.log(samples.map((s) => naive.exec(s)?.[0] ?? null), samples.map((s) => unrolled.exec(s)?.[0] ?? null));
```

```text
▶ [ '"plain"', '"with \\"escaped\\" quotes"', null, '"a\\\\"' ] [ '"plain"', '"with \\"escaped\\" quotes"', null, '"a\\\\"' ]
```

`[^"\\]*` з'їдає звичайні символи одним кроком, а `\\.` обов'язково починається зі слеша — гілки не перетинаються.

### Атомарність і lookahead

Емуляція атомарної групи `(?=(X))\1` забороняє повертатися всередину X ([02.3-quantifiers.md](02.3-quantifiers.md)): `^(?=(a+))\1$` на `aaa…!` відмовляє за лінійний час.

```js
console.log(time(/^(?=(a+))\1$/, "a".repeat(5000) + "!") < 50, /^(?=(a+))\1$/.test("aaaa"), /^(?:(?=(a+))\1)+$/.test("aaaa"));
```

```text
▶ true true true
```

### Якорі

`^` на початку змушує рушій пробувати лише позицію 0, прибираючи квадратичний перебір стартів. Якщо шаблон шукає лише в певному місці — прив'язуйте його.

## 5. Захист у глибину

Навіть ідеальний шаблон не захищає від шаблону **з бібліотеки** чи **від користувача**. Стратегії:

| Захід | Ефект |
|---|---|
| обмеження довжини вводу (`if (s.length > 1000) reject`) | обмежує найгірший час |
| `RegExp.escape` для вводу в шаблоні | користувач не може вставити шаблон |
| виконання в `Worker` з таймаутом | основний потік не блокується |
| рушій без повернень (RE2, пакет `re2`) | гарантовано лінійний час |
| лінійний рушій V8 (експериментальний) | лінійний час для сумісних шаблонів |
| не приймати регулярки від користувачів | джерело ризику зникає |

### Таймаут через Worker

Регулярку неможливо перервати зсередини того самого потоку. `Worker` з `terminate()` — надійний спосіб обмежити час.

```js
import { Worker } from "node:worker_threads";

const testWithTimeout = (source, flags, input, ms) =>
  new Promise((resolve) => {
    const code = `const { parentPort, workerData: d } = require("node:worker_threads");
parentPort.postMessage(new RegExp(d.source, d.flags).test(d.input));`;
    const worker = new Worker(code, { eval: true, workerData: { source, flags, input } });
    const timer = setTimeout(() => {
      worker.terminate();
      resolve("timeout");
    }, ms);
    worker.once("message", (value) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(value);
    });
  });

console.log(await testWithTimeout("^(a+)+$", "", "a".repeat(40) + "!", 200), await testWithTimeout("^(a+)+$", "", "aaaa", 2000));
```

```text
▶ timeout true
```

Створення воркера коштує мілісекунди, тож для частих перевірок тримають пул воркерів.

### Лінійний рушій V8

V8 має експериментальний рушій без повернень. Прапорець запуску `--enable-experimental-regexp-engine` додає до мови прапорець регулярки `l` (linear): такий шаблон виконується за лінійний час, а шаблон зі зворотними посиланнями чи lookaround не компілюється.

```js
const t0 = performance.now();
const r = /^(a+)+$/l.test("a".repeat(5000) + "!");
const fast = performance.now() - t0 < 100;
let error = "";
try {
  new RegExp("(a)\\1", "l");
} catch (e) {
  error = e.message.split(": ").pop();
}
console.log(r, fast, error);
```

```text
▶ false true Cannot be executed in linear time
```

Інший прапорець, `--enable-experimental-regexp-engine-on-excessive-backtracks`, автоматично перемикає звичайні регулярки на лінійний рушій, коли кількість повернень перевищує поріг. Обидва — експериментальні, для продакшн-захисту надійніші RE2 і обмеження вводу.

```js
const t0 = performance.now();
const r = /^(a+)+$/.test("a".repeat(40) + "!");
console.log(r, performance.now() - t0 < 1000);
```

```text
▶ false true
```

## 6. Загальна продуктивність

Окрім ReDoS, є буденні причини повільних регулярок:

| Порада | Чому |
|---|---|
| не створювати `new RegExp` у гарячому циклі | компіляція на кожній ітерації |
| `test` замість `match`, якщо результат не потрібен | без виділення масиву |
| `includes`/`startsWith` замість регулярки для фіксованого тексту | простіше й швидше |
| незахоплювальні групи | менше роботи з групами |
| якорі `^` | одна стартова позиція |
| починати шаблон з літерала | рушій шукає перший символ швидким пошуком |
| великий список слів — `Set` або дерево префіксів | альтернація з тисяч гілок повільна |
| `y` для токенізаторів | без пошуку вперед на кожному кроці |

```js
const words = Array.from({ length: 2000 }, (_, i) => `word${i}`);
const alt = new RegExp(`^(?:${words.join("|")})$`);
const set = new Set(words);
const probes = Array.from({ length: 2000 }, (_, i) => `word${i * 3}`);
let t = performance.now();
const a = probes.filter((p) => alt.test(p)).length;
const altTime = performance.now() - t;
t = performance.now();
const b = probes.filter((p) => set.has(p)).length;
const setTime = performance.now() - t;
console.log(a, b, setTime < altTime);
```

```text
▶ 667 667 true
```

### Вимірювання

Порівнюючи шаблони, міряйте на реалістичних і на ворожих даних, з кількома прогонами (JIT і tier-up V8 спотворюють перші виклики).

```js
const bench = (fn, runs = 200) => {
  for (let i = 0; i < 20; i++) fn();
  const t = performance.now();
  for (let i = 0; i < runs; i++) fn();
  return (performance.now() - t) / runs;
};
const text = "key=value; ".repeat(2000);
const lazy = bench(() => text.match(/\w+=.*?;/g));
const exact = bench(() => text.match(/\w+=[^;]*;/g));
console.log(typeof lazy, lazy > 0, exact > 0);
```

```text
▶ number true true
```

## Кілька способів зрозуміти

**1. Як кількість способів розбити текст.** Час рушія з поверненням на невдалому вводі пропорційний кількості способів, якими шаблон може розкласти текст на частини. Однозначний шаблон — один спосіб, лінійний час. `(a+)+` — 2ⁿ способів.

**2. Як дерево пошуку.** Кожен квантифікатор і альтернатива — розвилка. Вкладені квантифікатори множать розвилки. Збіг — перший знайдений лист; невдача — обхід усього дерева.

**3. Як неоднозначна граматика.** Шаблон — граматика. Якщо граматика неоднозначна (той самий рядок виводиться кількома способами), рушій з поверненням платить за кожен вивід. Переписування на однозначну граматику — головний метод виправлення.

**4. Як модель загроз.** Атакувальник контролює ввід, а часто і довжину. ReDoS — це не «повільний код», а вектор атаки: один HTTP-запит з 50 символами може зупинити однопотоковий сервер. Тому захист — це і безпечні шаблони, і ліміти, і ізоляція.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| тестувати лише на правильному вводі | вразливість непомітна | ворожий ввід: повтор + ламаючий хвіст |
| `(a+)+`, `(\w+\s?)*`, `(\d+\.?)+` | експоненційний час | однозначні шаблони |
| перекривні гілки `(\w\|\d)+` | експоненційний час | один клас |
| `\s+$`, `.*x` без якоря на довгих рядках | квадратичний час | lookbehind, якорі, `trimEnd` |
| регулярка від користувача без ізоляції | ReDoS, ін'єкція шаблону | екранування, RE2, Worker |
| немає ліміту довжини | будь-яка поліноміальна складність небезпечна | обмеження вводу |
| `new RegExp` у циклі | зайва компіляція | створювати один раз |
| альтернація з тисяч слів | повільно | `Set`, дерево префіксів |
| виправлення змінює зміст | регресії | тести еквівалентності |

## Шпаргалка

```js
катастрофа = неоднозначність + невдалий хвіст
вразливі: (a+)+  (\d+)*  (\w+\s?)*  (a|aa)+  (\w|\d)+  \d+\d+  \s+$
безпечно: a+  \d*  \w+(?:\s\w+)*  \d+(?:\.\d+)*  "[^"\\]*(?:\\.[^"\\]*)*"
атомарно: (?=(X))\1     якорі: ^ — одна стартова позиція
захист: ліміт довжини, RegExp.escape, Worker + terminate, RE2, не приймати шаблони від користувачів
V8: --enable-experimental-regexp-engine → прапорець l; …-on-excessive-backtracks
перевірка: unit.repeat(n) + "!" для n = 20, 24, 28 — час не має рости в рази
```

## Задачі для закріплення

У задачах доступні `time(re, s)` — час виконання `re.test(s)` у мілісекундах, і `same(a, b, inputs)` — чи дають дві регулярки однакові відповіді на всіх рядках масиву.

### Рівень 1. Розпізнати вразливість

**1.** Що виведе код?

```js
const evil = "a".repeat(22) + "!";
console.log(time(/^(a+)+$/, evil) > 20 * time(/^a+$/, evil), /^(a+)+$/.test("aaa"), /^(a+)+$/.test(evil));
```

**2.** Що виведе код?

```js
const n18 = time(/^(\d+)*$/, "1".repeat(18) + "x");
const n22 = time(/^(\d+)*$/, "1".repeat(22) + "x");
console.log(n22 > 4 * n18, time(/^\d*$/, "1".repeat(22) + "x") < 5);
```

**3.** Що виведе код?

```js
const evil = "a".repeat(28) + "b";
console.log(time(/^(a|aa)+$/, evil) > time(/^a+$/, evil), time(/^(a|b)+$/, "ab".repeat(5000) + "!") < 50);
```

**4.** Що виведе код?

```js
const s = "x".repeat(23);
console.log(time(/(x+x+)+y/, s) > 10, time(/x+y/, s) < 5, /(x+x+)+y/.test("xxy"));
```

**5.** Що виведе код?

```js
const s = "1".repeat(20) + "!";
console.log(time(/^(\w|\d)+$/, s) > 5, time(/^\w+$/, s) < 1, same(/^(\w|\d)+$/, /^\w+$/, ["a1", "_", "", "!", "abc"]));
```

**6.** Що виведе код?

```js
const evil = "a".repeat(400);
console.log(time(/a*a*b/, evil) > time(/a*b/, evil), time(/^a*b/, evil) < 5);
```

### Рівень 2. Квадратична складність

**7.** Що виведе код?

```js
const s5 = time(/\s+$/, " ".repeat(4000) + "x");
const s10 = time(/\s+$/, " ".repeat(8000) + "x");
console.log(s10 / s5 > 2, (" ".repeat(8000) + "x").trimEnd().length);
```

**8.** Що виведе код?

```js
const s = " ".repeat(10000) + "x";
console.log(time(/\s+$/, s) > time(/(?<!\s)\s+$/, s), same(/\s+$/, /(?<!\s)\s+$/, ["a ", "a", " ", "  b  ", ""]));
```

**9.** Що виведе код?

```js
const s = "a".repeat(3000);
console.log(time(/a+b/, s) > time(/^a+b/, s), time(/a+b/, s) > time(/(?<!a)a+b/, s));
```

**10.** Що виведе код?

```js
const t300 = time(/^\d+\d+\d+x/, "1".repeat(300));
const t600 = time(/^\d+\d+\d+x/, "1".repeat(600));
console.log(t600 > 3 * t300, time(/^\d{3,}x/, "1".repeat(600)) < 1);
```

### Рівень 3. Виправлення

**11.** Що виведе код?

```js
const bad = /^(\w+\s?)*$/;
const good = /^\w+(?:\s\w+)*$/;
const inputs = ["hello world", "a b c", "trailing ", " leading", "", "x"];
console.log(inputs.map((s) => bad.test(s)), inputs.map((s) => good.test(s)));
```

**12.** Що виведе код?

```js
const good = /^\w+(?:\s\w+)*$/;
const evil = "a".repeat(5000) + "!";
console.log(time(good, evil) < 50, good.test("a".repeat(5000)), good.test("ab cd"));
```

**13.** Що виведе код?

```js
const bad = /^(\d+\.?)+$/;
const good = /^\d+(?:\.\d+)*\.?$/;
const inputs = ["1", "1.", "1.2", "1.2.", "1..2", ".1", "12.34.56"];
console.log(same(bad, good, inputs), time(good, "1".repeat(5000) + "x") < 50);
```

**14.** Що виведе код?

```js
const naive = /"(?:[^"\\]|\\.)*"/;
const unrolled = /"[^"\\]*(?:\\.[^"\\]*)*"/;
const inputs = [`"a"`, `"a\\"b"`, `"\\\\"`, `"open`, `""`, `x "y" z`];
console.log(inputs.map((s) => unrolled.exec(s)?.[0] ?? null), inputs.every((s) => naive.exec(s)?.[0] === unrolled.exec(s)?.[0]));
```

**15.** Що виведе код?

```js
const lazy = /<!--.*?-->/s;
const exact = /<!--[^-]*(?:-(?!->)[^-]*)*-->/;
const inputs = ["<!-- a -->", "<!-- a - b -- c -->", "<!-- open", "x<!---->y", "<!-- a --> b -->"];
console.log(inputs.map((s) => exact.exec(s)?.[0] ?? null), inputs.every((s) => lazy.exec(s)?.[0] === exact.exec(s)?.[0]));
```

**16.** Що виведе код?

```js
const atomic = /^(?=(a+))\1$/;
console.log(time(atomic, "a".repeat(10000) + "!") < 50, atomic.test("aaa"), atomic.test("aab"), same(atomic, /^a+$/, ["a", "aa", "", "ab", "ba"]));
```

**17.** Що виведе код?

```js
const bad = /^([a-z]+\.)*[a-z]+@/;
const good = /^[a-z]+(?:\.[a-z]+)*@/;
const evil = "a".repeat(5000) + "!";
console.log(same(bad, good, ["a@", "a.b@", "a..b@", ".a@", "a.@", "ab.cd.ef@x"]), time(good, evil) < 50);
```

### Рівень 4. Захист

**18.** Що виведе код?

```js
const MAX = 256;
const guarded = (re, s) => (s.length > MAX ? false : re.test(s));
const evil = "a".repeat(10000) + "!";
const t = performance.now();
const r = guarded(/^(a+)+$/, evil);
console.log(r, performance.now() - t < 5, guarded(/^(a+)+$/, "aaa"));
```

**19.** Що виведе код?

```js
const userQuery = "(a+)+$";
const t = performance.now();
const r = new RegExp(RegExp.escape(userQuery)).test("a".repeat(30) + "!");
console.log(r, performance.now() - t < 50, new RegExp(RegExp.escape(userQuery)).test("x(a+)+$"));
```

**20.** Що виведе код?

```js
import { Worker } from "node:worker_threads";
const run = (source, input, ms) =>
  new Promise((resolve) => {
    const w = new Worker(`const { parentPort, workerData: d } = require("node:worker_threads"); parentPort.postMessage(new RegExp(d.source).test(d.input));`, { eval: true, workerData: { source, input } });
    const timer = setTimeout(() => (w.terminate(), resolve("timeout")), ms);
    w.once("message", (v) => (clearTimeout(timer), w.terminate(), resolve(v)));
  });
console.log(await run("^(a+)+$", "a".repeat(50) + "!", 150), await run("^\\d+$", "123", 2000), await run("^\\d+$", "12a", 2000));
```

**21.** Що виведе код?

```js
const check = (src) => {
  try {
    new RegExp(src, "l");
    return "ok";
  } catch {
    return "no";
  }
};
console.log(check("^(a+)+$"), check("(\\w+)\\s\\1"), check("a(?=b)"), check("(?<=a)b"), check("[a-z]+@\\w+"), check("a{2,5}?"));
```

**22.** Що виведе код?

```js
const evil = "a".repeat(100000) + "!";
const t = performance.now();
const results = [/^(a+)+$/l.test(evil), /^(a|aa)+$/l.test(evil), /^(a+)+$/l.test("aaaa")];
console.log(results, performance.now() - t < 500);
```

### Рівень 5. Загальна продуктивність

**23.** Що виведе код?

```js
const lines = Array.from({ length: 20000 }, (_, i) => `id=${i}`);
let t = performance.now();
let a = 0;
for (const l of lines) if (new RegExp("^id=\\d+$").test(l)) a++;
const inLoop = performance.now() - t;
const re = /^id=\d+$/;
t = performance.now();
let b = 0;
for (const l of lines) if (re.test(l)) b++;
const once = performance.now() - t;
console.log(a, b, once < inLoop);
```

**24.** Що виведе код?

```js
const text = "x".repeat(200000) + "needle";
let t = performance.now();
for (let i = 0; i < 50; i++) text.includes("needle");
const inc = performance.now() - t;
t = performance.now();
for (let i = 0; i < 50; i++) /n.e.d.e/.test(text);
const re = performance.now() - t;
console.log(text.includes("needle"), /needle/.test(text), inc < re);
```

**25.** Що виведе код?

```js
const kw = ["if", "else", "for", "while", "return", "function", "const", "let"];
const kwRe = new RegExp(`^(?:${kw.join("|")})$`);
const kwSet = new Set(kw);
const probes = ["if", "iff", "let", "letter", "", "return"];
console.log(probes.map((p) => kwRe.test(p)), probes.every((p) => kwRe.test(p) === kwSet.has(p)));
```

**26.** Що виведе код?

```js
const big = "abc ".repeat(50000);
let t = performance.now();
const m1 = big.match(/(\w+) /g).length;
const withCapture = performance.now() - t;
t = performance.now();
const m2 = big.match(/\w+ /g).length;
const without = performance.now() - t;
console.log(m1, m2, typeof withCapture, without >= 0);
```

### Рівень 6. Нюанси

**27.** Що виведе код?

```js
const fast = time(/^(a+)+$/, "a".repeat(30));
const slow = time(/^(a+)+$/, "a".repeat(22) + "!");
console.log(fast < 5, slow > fast, /^(a+)+$/.test("a".repeat(30)));
```

**28.** Що виведе код?

```js
const r = /^(a+)+b/;
console.log(time(r, "a".repeat(22) + "b") < 5, time(r, "a".repeat(22) + "c") > 5, time(/^(a+)+b/, "c" + "a".repeat(22)) < 5);
```

**29.** Що виведе код?

```js
const prefixed = /^x(a+)+$/;
console.log(time(prefixed, "y" + "a".repeat(30) + "!") < 5, time(prefixed, "x" + "a".repeat(22) + "!") > 5);
```

**30.** Що виведе код?

```js
const html = "<div>" + "<b>".repeat(3000);
console.log(time(/<div>.*<\/div>/s, html) < 50, time(/<div>(?:<b>)*<\/div>/, html) < 50, /<div>.*<\/div>/s.test(html));
```

**31.** Що виведе код?

```js
const emailBad = /^([a-zA-Z0-9]+[._-]?)+@[a-z]+\.[a-z]{2,}$/;
const emailGood = /^[a-zA-Z0-9]+(?:[._-][a-zA-Z0-9]+)*@[a-z]+\.[a-z]{2,}$/;
const evil = "a".repeat(25) + "@";
console.log(time(emailBad, evil) > 10, time(emailGood, evil) < 5, same(emailBad, emailGood, ["a@b.cc", "a.b@c.de", "a..b@c.de", "a-@b.cc", "_a@b.cc"]));
```

**32.** Що виведе код?

```js
const s = "a".repeat(18) + "!";
const plain = time(/^(a+)+$/, s);
const named = time(/^(?<g>a+)+$/, s);
const nonCap = time(/^(?:a+)+$/, s);
console.log(plain > 1, named > 1, nonCap > 1);
```

**33.** Що виведе код?

```js
const s = "a".repeat(20) + "!";
console.log(time(/^(a*)*$/, s) > 5, time(/^(a?)+$/, "a".repeat(20) + "!") < time(/^(a*)*$/, s), /^(a*)*$/.test("aaa"));
```

**34.** Що виведе код?

```js
const csvBad = /^(?:"(?:[^"]|"")*"|[^,]*)(?:,(?:"(?:[^"]|"")*"|[^,]*))*$/;
console.log(csvBad.test('a,"b,c",d'), csvBad.test('a,"b""c"'), time(csvBad, "a,".repeat(2000) + '"') < 200);
```

**35.** Що виведе код?

```js
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
console.log(time(dateRe, "1".repeat(100000)) < 20, dateRe.test("2024-05-17"), dateRe.test("2024-5-17"));
```

**36.** Що виведе код?

```js
const tag = /<([a-z]+)(?:\s+[a-z-]+(?:="[^"]*")?)*\s*>/;
console.log(tag.exec('<a href="x" data-id="1">')?.[1], time(tag, "<a" + " b".repeat(3000)) < 200, tag.test("<br>"));
```

**37.** Що виведе код?

```js
const words = /^(?:\w+\s)*\w+$/;
console.log(time(words, "ab ".repeat(5000) + "!") < 100, words.test("one two three"), words.test("one  two"));
```

**38.** Що виведе код?

```js
const re = /(\d+)\s*(\d+)\s*x/;
const t1 = time(re, "1".repeat(300));
const t2 = time(re, "1".repeat(1200));
console.log(t2 > t1, re.test("12 34x"), re.exec("1234x").slice(1));
```

**39.** Що виведе код?

```js
const id = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;
console.log(["my-var", "a_b-c", "a--b", "-a", "a-", "x1"].map((s) => id.test(s)), time(id, "a".repeat(10000) + "-") < 20);
```

**40.** Що виведе код?

```js
const bad = /^(\s*\w+\s*,?)+$/;
const good = /^\s*\w+(?:\s*,\s*\w+)*\s*,?$/;
console.log(same(bad, good, ["a,b", "a , b ,", " a", "a,,b", ",a", "a b"]), time(good, "a".repeat(5000) + "!") < 50);
```

**41.** Що виведе код?

```js
const longest = /^(a|ab|abc|abcd)+$/;
const simple = /^(?:abcd|abc|ab|a)+$/;
console.log(same(longest, simple, ["abcd", "abcab", "aab", "abcde", ""]), time(simple, "abc".repeat(3000) + "!") < 200);
```

### Рівень 7. Питання

**42.** Що таке ReDoS і чому він особливо небезпечний для Node.js?

**43.** За якими ознаками можна розпізнати шаблон, вразливий до катастрофічного перебору?

**44.** Як переписати вразливий шаблон і не змінити його зміст?

**45.** Як захистити систему від ReDoS, якщо шаблони не повністю під вашим контролем?

**46.** Окрім ReDoS, які практики роблять регулярки швидшими?

### Рівень 8. Практика

**47.** Напишіть `measureGrowth(re, unit, tail, sizes)`, що вимірює час `re.test(unit.repeat(n) + tail)` для кожного `n` і повертає `"linear"`, `"polynomial"` або `"exponential"` за відношенням часу останнього розміру до першого (поріг: < 20 — лінійний, < 1000 — поліноміальний, інакше експоненційний; для дуже малих часів вважайте лінійним). Перевірте на кількох шаблонах.

**48.** Напишіть `findNestedQuantifiers(source)` — простий статичний аналізатор, що знаходить у джерелі шаблону групи з квантифікатором `+`, `*` або `{n,}`, усередині яких теж є необмежений квантифікатор (на будь-якій глибині). Поверніть масив текстів таких груп. Ігноруйте екрановані символи і класи `[...]`. Перевірка консервативна: вона відхиляє й безпечні шаблони на кшталт `(?:\.\d+)*`, де кожен повтор починається з обов'язкового роздільника, — для продакшну потрібен справжній аналізатор.

**49.** Напишіть безпечну функцію `trimEndSafe(s)`, що видаляє пробільні символи в кінці рядка лінійно за часом без `trimEnd` (через `search` з шаблоном, що починається лише на початку серії пробілів, і `slice`). Порівняйте час з наївним `s.replace(/\s+$/, "")` на рядку з 20 000 пробілів і літерою в кінці та переконайтеся, що результати однакові на наборі прикладів.

**50.** Напишіть `createSafeMatcher(source, flags, { maxLength })` — фабрику, що повертає об'єкт з методом `test(input)`: відхиляє вхід довший за `maxLength` (повертає `{ ok: false, reason: "too-long" }`), відхиляє шаблони з вкладеними квантифікаторами на етапі створення (кидає `Error`, використайте спрощену перевірку `/\([^()]*[+*][^()]*\)[+*{]/`) і повертає `{ ok: true, match }` для решти. Покажіть усі гілки. Перевірка консервативна: вона відхиляє й безпечні шаблони на кшталт `(?:\.\d+)*`, де кожен повтор починається з обов'язкового роздільника, — для продакшну потрібен справжній аналізатор.

### Відповіді

1. `▶ true true false`

2. `▶ true true`

3. `▶ true true`

4. `▶ true true true`

5. `▶ true true true`

6. `▶ true true`

7. `▶ true 8001`

8. `▶ true true`

9. `▶ true true`

10. `▶ true true`

11. `▶ [ true, true, true, false, true, true ] [ true, true, false, false, false, true ]`

12. `▶ true true true`

13. `▶ true true`

14. `▶ [ '"a"', '"a\\"b"', '"\\\\"', null, '""', '"y"' ] true`

15. `▶ [ '<!-- a -->', '<!-- a - b -- c -->', null, '<!---->', '<!-- a -->' ] true`

16. `▶ true true false true`

17. `▶ true true`

18. `▶ false true true`

19. `▶ false true true`

20. `▶ timeout true false`

21. `▶ ok no no ok ok ok`

22. `▶ [ false, false, true ] true`

23. `▶ 20000 20000 true`

24. `▶ true true true`

25. `▶ [ true, false, true, false, false, true ] true`

26. `▶ 50000 50000 number true`

27. `▶ true true true`

28. `▶ true true true`

29. `▶ true true`

30. `▶ true true false`

31. `▶ true true false`

32. `▶ true true true`

33. `▶ true true true`

34. `▶ true true true`

35. `▶ true true false`

36. `▶ a true true`

37. `▶ true true false`

38. `▶ true true [ '123', '4' ]`

39. `▶ [ true, true, false, false, false, true ] true`

40. `▶ false true`

41. `▶ true true`

42. ReDoS (Regular expression Denial of Service) — атака, коли зловмисник подає на вхід рядок, на якому регулярний вираз з поверненням виконується експоненційно або поліноміально довго. Для шаблону `^(a+)+$` достатньо кількох десятків символів `a` і одного іншого символу в кінці: кожен додатковий символ подвоює час, і перевірка триває хвилини чи роки. Node.js особливо вразливий, бо виконує JavaScript в одному потоці з циклом подій: поки рушій перебирає варіанти, сервер не обробляє жодного іншого запиту, не відповідає на перевірки здоров'я і не виконує таймери. Один HTTP-запит з підготовленим заголовком, email чи параметром URL може зупинити весь процес. Регулярки виконуються синхронно, і перервати їх зсередини того самого потоку неможливо. Класичні інциденти: Stack Overflow (2016, `\s+$` на рядку з 20 000 пробілів), Cloudflare (2019, шаблон у правилі WAF, що поклав глобальну мережу), а також численні CVE у npm-пакетах для парсингу user-agent, дат, email і markdown.

43. Корінь проблеми — неоднозначність: той самий фрагмент тексту шаблон може розібрати багатьма способами, а невдала кінцівка змушує рушій перебрати їх усі. Три типові ознаки. Перша — вкладені квантифікатори над тим самим текстом: `(a+)+`, `(\d+)*`, `(\w*)*`, `(\w+\s?)*`, де внутрішня частина може збігтися з довільною частиною ділянки. Друга — альтернативи під квантифікатором, що перетинаються: `(a|aa)+`, `(\w|\d)+`, `(\s|.)*`, коли той самий символ можна віднести до різних гілок. Третя — суміжні квантифікатори з перетинними класами без обов'язкового роздільника між ними: `\d+\d+`, `\w*\s*\w*`, `.*.*`; вони дають поліноміальну складність. Додатково квадратичність виникає, коли невдала спроба з кожної стартової позиції доходить до кінця тексту, як у `\s+$`. Практична перевірка — запустити шаблон на «злому» вводі: багато повторень тієї частини, що потрапляє під квантифікатор, плюс символ, що робить збіг неможливим, і порівняти час для n, n+4, n+8. Автоматично це роблять `eslint-plugin-regexp`, `recheck` та подібні аналізатори.

44. Мета — зробити розбір однозначним, щоб кожен символ тексту міг належати лише одній частині шаблону. Основні прийоми: прибрати зайву вкладеність (`(a+)+` → `a+`, `(\d+)*` → `\d*`); почати повторювану частину з обов'язкового роздільника (`(\d+\.?)+` → `\d+(?:\.\d+)*`, `(\w+\s?)*` → `\w+(?:\s\w+)*`); замінити перекривні гілки одним класом (`(\w|\d)+` → `\w+`) або зробити гілки взаємовиключними за першим символом; замінити `.*` між роздільниками заперечним класом (`[^"]*`); застосувати розгортання циклу `normal*(?:special normal*)*` для рядків з екрануванням чи коментарів; там, де повернення не потрібні, — атомарну емуляцію `(?=(X))\1`; прив'язати шаблон якорем. Будь-яке переписування може непомітно змінити множину рядків, що приймаються: наприклад, `\d+(?:\.\d+)*` уже не приймає `1.`. Тому перед заміною збирають набір позитивних і негативних прикладів (включно з крайніми випадками) і автоматично перевіряють, що старий і новий шаблони дають однакові відповіді, а окремо — що новий шаблон лінійний на ворожому вводі.

45. Захист будують у кілька шарів. Найдешевший — обмеження довжини вводу перед застосуванням регулярки: навіть квадратичний шаблон на 1000 символах безпечний, а експоненційний на 30 — ні, тож ліміт поєднують з аудитом шаблонів. Користувацький текст, що вставляється в шаблон, завжди екранують `RegExp.escape`, щоб користувач не міг вставити свій вираз; а регулярки, які користувач задає явно (фільтри, правила пошуку), або забороняють, або виконують на рушії без повернень. Таким рушієм є RE2 (пакет `re2` для Node.js), що гарантує лінійний час ціною відмови від зворотних посилань і lookaround; V8 має експериментальний лінійний рушій (прапорець запуску і прапорець регулярки `l`), але для продакшну він не призначений. Якщо потрібна повна сумісність з JavaScript-регулярками, перевірку виконують у `Worker` з таймаутом і `terminate()`, щоб основний потік не блокувався. Додатково: аналізатори в CI (`eslint-plugin-regexp`), моніторинг часу обробки запитів і своєчасне оновлення залежностей, бо ReDoS часто приходить через сторонні бібліотеки.

46. Компілювати шаблон один раз: літерал у функції кешується рушієм, а `new RegExp` у гарячому циклі компілюється щоразу, тож динамічні шаблони виносять за цикл або кешують. Не використовувати регулярку там, де достатньо рядкових методів: `includes`, `startsWith`, `endsWith`, `indexOf`, `split` з рядком і `replaceAll` з рядком простіші й зазвичай швидші. Брати `test`, якщо потрібна лише відповідь «так/ні», щоб не створювати масив збігу. Прибирати непотрібні захоплення (`(?:…)`), бо рушію треба записувати позиції груп. Прив'язувати шаблон якорем, коли збіг можливий лише на початку, і починати шаблон з літерала: V8 тоді шукає перший символ швидким пошуком підрядка. Замінювати `.*?` між роздільниками точним заперечним класом. Для великих наборів слів використовувати `Set` або дерево префіксів замість альтернації з тисяч гілок. Для токенізаторів використовувати прапорець `y`, щоб не шукати вперед на кожному кроці. Вимірювати на реалістичних і ворожих даних, з прогрівом, бо V8 спершу інтерпретує регулярку і лише потім компілює її в машинний код.

47. Один з розв'язків:

   ```js
   function measureGrowth(re, unit, tail, sizes) {
     const times = sizes.map((n) => {
       const input = unit.repeat(n) + tail;
       const t = performance.now();
       re.test(input);
       return performance.now() - t;
     });
     const last = times.at(-1);
     if (last < 2) return "linear";
     const ratio = last / Math.max(times[0], 0.01);
     return ratio < 20 ? "linear" : ratio < 1000 ? "polynomial" : "exponential";
   }

   console.log(measureGrowth(/^a+$/, "a", "!", [1000, 100000]));
   console.log(measureGrowth(/^(a+)+$/, "a", "!", [10, 23]));
   console.log(measureGrowth(/^\d+\d+\d+x/, "1", "", [100, 800]));
   console.log(measureGrowth(/^\d+(?:\.\d+)*$/, "1.", "x", [1000, 50000]));
   ```

   Перевірка:

   ```text
   ▶ linear
   ▶ exponential
   ▶ polynomial
   ▶ linear
   ```

48. Один з розв'язків:

   ```js
   function findNestedQuantifiers(source) {
     const results = [];
     const stack = [];
     for (let i = 0; i < source.length; i++) {
       const ch = source[i];
       if (ch === "\\") {
         i++;
         continue;
       }
       if (ch === "[") {
         i++;
         while (i < source.length && source[i] !== "]") i += source[i] === "\\" ? 2 : 1;
         continue;
       }
       if (ch === "(") {
         stack.push({ start: i, hasUnbounded: false });
         continue;
       }
       const unboundedAt = (j) => source[j] === "+" || source[j] === "*" || /^\{\d+,\}/.test(source.slice(j));
       if (ch === ")") {
         const group = stack.pop();
         if (group && unboundedAt(i + 1)) {
           if (group.hasUnbounded) results.push(source.slice(group.start, i + 2));
           if (stack.length) stack.at(-1).hasUnbounded = true;
         } else if (group?.hasUnbounded && stack.length) {
           stack.at(-1).hasUnbounded = true;
         }
         continue;
       }
       if (unboundedAt(i) && stack.length) stack.at(-1).hasUnbounded = true;
     }
     return results;
   }

   for (const re of [/^(a+)+$/, /^(\w+\s?)*$/, /^\d+(?:\.\d+)*$/, /^([a-z]+\.)*[a-z]+$/, /^(?:x(?:y+)?)+$/, /[(a+)+]/, /^(a{2,})*$/]) {
     console.log(String(re).padEnd(24), findNestedQuantifiers(re.source));
   }
   ```

   Перевірка:

   ```text
   ▶ /^(a+)+$/                [ '(a+)+' ]
   ▶ /^(\w+\s?)*$/            [ '(\\w+\\s?)*' ]
   ▶ /^\d+(?:\.\d+)*$/        [ '(?:\\.\\d+)*' ]
   ▶ /^([a-z]+\.)*[a-z]+$/    [ '([a-z]+\\.)*' ]
   ▶ /^(?:x(?:y+)?)+$/        [ '(?:x(?:y+)?)+' ]
   ▶ /[(a+)+]/                []
   ▶ /^(a{2,})*$/             [ '(a{2,})*' ]
   ```

49. Один з розв'язків:

   ```js
   function trimEndSafe(s) {
     const i = s.search(/(?<!\s)\s+$/);
     if (i !== -1) return s.slice(0, i);
     return /^\s+$/.test(s) ? "" : s;
   }

   const naive = (s) => s.replace(/\s+$/, "");
   const samples = ["abc  ", "abc", "  ", "", " a b \t\n", "x\u00a0\u00a0"];
   console.log(samples.every((s) => trimEndSafe(s) === naive(s) && naive(s) === s.trimEnd()));

   const evil = " ".repeat(20000) + "x";
   let t = performance.now();
   naive(evil);
   const slow = performance.now() - t;
   t = performance.now();
   trimEndSafe(evil);
   const fast = performance.now() - t;
   console.log(fast < slow, trimEndSafe(evil).length, trimEndSafe("a" + " ".repeat(20000)).length);
   ```

   Перевірка:

   ```text
   ▶ true
   ▶ true 20001 1
   ```

50. Один з розв'язків:

   ```js
   function createSafeMatcher(source, flags = "", { maxLength = 1000 } = {}) {
     if (/\([^()]*[+*][^()]*\)[+*{]/.test(source)) throw new Error(`unsafe pattern: ${source}`);
     const re = new RegExp(source, flags.replace(/[gy]/g, ""));
     return {
       test(input) {
         if (input.length > maxLength) return { ok: false, reason: "too-long" };
         return { ok: true, match: re.test(input) };
       },
     };
   }

   const m = createSafeMatcher("^[\\w.+-]+@[\\w-]+\\.[a-z]{2,}$", "i", { maxLength: 64 });
   console.log(m.test("ann@example.com"), m.test("bad@"), m.test("a".repeat(100) + "@x.io"));
   for (const src of ["^(a+)+$", "^(\\w+\\s?)*$", "^\\d+(?:\\.\\d+)*$"]) {
     try {
       createSafeMatcher(src);
       console.log(src, "accepted");
     } catch (e) {
       console.log(e.message);
     }
   }
   ```

   Перевірка:

   ```text
   ▶ { ok: true, match: true } { ok: true, match: false } { ok: false, reason: 'too-long' }
   ▶ unsafe pattern: ^(a+)+$
   ▶ unsafe pattern: ^(\w+\s?)*$
   ▶ unsafe pattern: ^\d+(?:\.\d+)*$
   ```
