# Рекурсія і Datalog

«Хто мій начальник?» — одне з'єднання. «Начальник начальника?» — два. «Хто вгорі всього ланцюга?» — а скільки? Реляційна алгебра відповісти не може: довжина запиту стала, а довжина ланцюга — ні. Потрібна **рекурсія**, і для неї є мова, коротша за SQL удесятеро: два рядки — і маємо всіх предків. На ній сьогодні перевіряють позичання в Rust, шукають вразливості в коді й описують права доступу.

Пов'язані нотатки: [[02 Реляційна алгебра і числення]], [[09 CTE, рекурсія і LATERAL]], [[09 CTE і рекурсія]], [[10 Аналіз потоку даних]], [[Теорія баз даних — зміст]].

---

## 1. Чого алгебра не вміє

Вираз алгебри має скінченну кількість з'єднань k, тож бачить лише шляхи до довжини k (або 2ᵏ, якщо множити хитро) — але завжди обмеженої. Візьмімо довший ланцюг, і він помилиться. Строге доведення спирається на **локальність**: для запиту першого порядку два дуже довгі ланцюги посередині нерозрізненні.

Бракує одного: «повторювати, **доки** щось нове з'являється».

## 2. Datalog

Факти й правила:

```text
parent(ann, bob).
ancestor(X, Y) :- parent(X, Y).
ancestor(X, Z) :- parent(X, Y), ancestor(Y, Z).
```

Читати: «X — предок Z, **якщо** X — батько Y **і** Y — предок Z». Великі літери — змінні, кома — «і», кілька правил з однією головою — «або». Спільна змінна в тілі — з'єднання. Оце і вся мова.

Зміст визначено трьома способами, і всі дають те саме:

- **логічно**: найменша множина фактів, за якої всі правила істинні;
- **обчислювально**: почати з фактів і застосовувати правила, доки нічого нового (**нерухома точка**);
- **доведеннями**: факт істинний, якщо має скінченне дерево виводу.

Чому зупиниться? Нових **значень** не виникає (функцій немає), різних фактів скінченно багато, а множина лише росте. Той самий доказ, що в аналізі потоку даних, — і не випадково: аналізи програм часто й пишуть на Datalog.

## 3. Обчислення: наївне й напівнаївне

**Наївно**: на кожному колі застосувати всі правила до всіх фактів. Старі висновки робимо щоразу знову.

**Напівнаївно**: новий факт може з'явитися лише з **нового** факту попереднього кола. Тож з'єднуємо не все з усім, а **дельту** з рештою.

`datalog.mjs`

```js
const isVariable = (term) => /^[A-Z_]/.test(term);
export const parse = (text) => {
  const atom = (source) => {
    const [, no, name, args] = /^(not )?(\w+)\((.*)\)$/.exec(source.trim());
    return { no: Boolean(no), name, args: args.split(",").map((a) => a.trim()) };
  };
  return text.split(/\.\s*(?:\n|$)/).filter((s) => s.trim()).map((line) => {
    const [head, body] = line.split(":-");
    return { head: atom(head), body: body ? body.match(/(?:not )?\w+\([^)]*\)/g).map(atom) : [] };
  });
};
const match = (args, row, env) => {
  const next = { ...env };
  for (const [i, arg] of args.entries()) {
    if (!isVariable(arg)) {
      if (arg !== row[i]) return null;
    } else if (arg !== "_" && (next[arg] ??= row[i]) !== row[i]) return null;
  }
  return next;
};
const strata = (rules) => {
  const level = new Map(rules.map(({ head }) => [head.name, 0]));
  for (let round = 0, changed = true; changed; round++) {
    if (round > level.size + 1) throw new Error("recursion through not");
    changed = false;
    for (const { head, body } of rules) for (const { name, no } of body) {
      const wanted = (level.get(name) ?? 0) + (no ? 1 : 0);
      if (wanted > level.get(head.name)) changed = Boolean(level.set(head.name, wanted));
    }
  }
  return level;
};
export const evaluate = (rules, { naive = false } = {}) => {
  const facts = new Map();
  const stats = { rounds: 0, matches: 0 };
  const of = (name) => facts.get(name) ?? facts.set(name, new Map()).get(name);
  const level = strata(rules);
  for (const { head, body } of rules) if (!body.length) of(head.name).set(head.args.join(), head.args);
  for (let layer = 0; layer <= Math.max(...level.values()); layer++) {
    const active = rules.filter(({ head, body }) => body.length && level.get(head.name) === layer);
    let delta = null;
    for (;;) {
      stats.rounds++;
      const fresh = new Map();
      const apply = ({ head, body }, special) => {
        let envs = [{}];
        for (const [i, atom] of body.entries()) {
          const rows = i === special ? (delta.get(atom.name) ?? []) : [...of(atom.name).values()];
          envs = atom.no
            ? envs.filter((env) => !rows.some((row) => match(atom.args, row, env)))
            : envs.flatMap((env) => rows.map((row) => (stats.matches++, match(atom.args, row, env))).filter(Boolean));
        }
        for (const env of envs) {
          const row = head.args.map((a) => (isVariable(a) ? env[a] : a));
          if (of(head.name).has(row.join())) continue;
          if (!fresh.has(head.name)) fresh.set(head.name, new Map());
          fresh.get(head.name).set(row.join(), row);
        }
      };
      for (const rule of active) {
        if (naive || !delta) apply(rule);
        else rule.body.forEach((atom, i) => !atom.no && delta.has(atom.name) && apply(rule, i));
      }
      if (!fresh.size) break;
      for (const [name, rows] of fresh) for (const [k, row] of rows) of(name).set(k, row);
      delta = new Map([...fresh].map(([name, rows]) => [name, [...rows.values()]]));
    }
  }
  return { facts, stats, get: (name) => [...(facts.get(name)?.values() ?? [])].map((r) => r.join("-")).sort() };
};
```

```js
import { evaluate, parse } from "./datalog.mjs";

const family = parse(`
  parent(ann, bob).
  parent(bob, eve).
  parent(eve, dan).
  ancestor(X, Y) :- parent(X, Y).
  ancestor(X, Z) :- parent(X, Y), ancestor(Y, Z).
`);
console.log(evaluate(family).get("ancestor").join(" "));
const chain = (n) => parse(`${Array.from({ length: n }, (_, i) => `edge(${i}, ${i + 1}).`).join("\n")}\nreach(X, Y) :- edge(X, Y).\nreach(X, Z) :- edge(X, Y), reach(Y, Z).`);
for (const n of [10, 20, 40]) {
  const [slow, fast] = [evaluate(chain(n), { naive: true }), evaluate(chain(n))];
  console.log(`chain ${n}:`, slow.get("reach").length === fast.get("reach").length, "matches", slow.stats.matches, "→", fast.stats.matches);
}
```

```text
ann-bob ann-dan ann-eve bob-dan bob-eve eve-dan
chain 10: true matches 4070 → 670
chain 20: true matches 58240 → 4640
chain 40: true matches 888880 → 34480
```

Різниця росте зі зростанням ланцюга: наївний щокола переробляє все. `WITH RECURSIVE` у SQL працює саме напівнаївно: рекурсивна частина бачить лише рядки попереднього кола.

```sql
CREATE TABLE edge (a INTEGER, b INTEGER);
INSERT INTO edge VALUES (1, 2), (2, 3), (3, 1), (3, 4);
WITH RECURSIVE reach(b) AS (SELECT 1 UNION SELECT e.b FROM reach r JOIN edge e ON e.a = r.b)
SELECT group_concat(b) AS from_one FROM reach;
WITH RECURSIVE walk(b, steps) AS (SELECT 1, 0 UNION ALL SELECT e.b, steps + 1 FROM walk w JOIN edge e ON e.a = w.b WHERE steps < 5)
SELECT count(*) AS rows_with_union_all FROM walk;
```

```text
╭──────────╮
│ from_one │
╞══════════╡
│ 1,2,3,4  │
╰──────────╯
╭─────────────────────╮
│ rows_with_union_all │
╞═════════════════════╡
│                   7 │
╰─────────────────────╯
```

У графі коло. `UNION` відкидає повтори — отже, дійде до нерухомої точки. `UNION ALL` без обмеження кроків крутився б вічно. І зауважте: щойно в рядку є **лічильник** кроків, рядки завжди нові, і навіть UNION не зупинить — ми додали функцію, і доказ скінченності втрачено.

## 4. Заперечення

«Недосяжні вершини»: `lost(X) :- node(X), not reach(X)`. Коли можна сказати «немає»? Лише коли `reach` **повністю** обчислено. Тому правила розкладають на **шари** (стратифікація): спершу все про reach, потім те, що на ньому стоїть.

А якщо заперечення замикається в коло?

```js
import { evaluate, parse } from "./datalog.mjs";

const graph = parse(`
  node(a).
  node(b).
  node(c).
  node(d).
  edge(a, b).
  edge(c, d).
  reach(a).
  reach(Y) :- reach(X), edge(X, Y).
  lost(X) :- node(X), not reach(X).
`);
console.log(evaluate(graph).get("lost").join(" "));
try {
  evaluate(parse("man(bart).\nshaves(barber, X) :- man(X), not shaves(X, X).\nman(barber)."));
} catch ({ message }) {
  console.log(message);
}
```

```text
c d
recursion through not
```

Перукар голить тих, хто не голиться сам. Чи голить він себе? Найменшої моделі немає, і мова відмовляє **до** обчислення. Без заперечення додавання факту ніколи не відбирає висновків (**монотонність**), із ним — відбирає; весь світ логічного програмування відтоді сперечається, що робити з колами (стійкі моделі, ASP).

Та сама межа є в SQL: стандарт забороняє рекурсивне посилання під `NOT EXISTS`, у зовнішній стороні LEFT JOIN та в агрегаті.

## 5. Питати з кінця

`ancestor(ann, X)` — потрібні лише нащадки Ann, а знизу вгору ми порахували б усіх. Prolog іде **згори**: від питання до фактів, — але може зациклитися й рахує повторно. **Чарівні множини** (magic sets) поєднують: додають до програми правила, що описують, **про кого взагалі питають**, і тоді обчислюють знизу лише потрібне.

```js
import { evaluate, parse } from "./datalog.mjs";

const facts = Array.from({ length: 60 }, (_, i) => `parent(p${i}, p${i + 1}).`).join("\n");
const all = evaluate(parse(`${facts}\nancestor(X, Y) :- parent(X, Y).\nancestor(X, Z) :- parent(X, Y), ancestor(Y, Z).`));
const magic = evaluate(parse(`${facts}\nneed(p55).\nneed(Y) :- need(X), parent(X, Y).\nancestor(X, Y) :- need(X), parent(X, Y).\nancestor(X, Z) :- need(X), parent(X, Y), ancestor(Y, Z).`));
const answer = (r) => r.get("ancestor").filter((f) => f.startsWith("p55-")).join(" ");
console.log(answer(all) === answer(magic), "| facts derived:", all.get("ancestor").length, "→", magic.get("ancestor").length);
```

```text
true | facts derived: 1830 → 15
```

Це той самий «вибір донизу», лише крізь рекурсію. Оптимізатори SQL його здебільшого **не** роблять: умову ззовні рекурсивного CTE треба внести в початкову частину руками.

## 6. Де це працює

- **Аналіз програм**: «чи може ця змінна вказувати туди» — взаємно рекурсивні правила (Doop, CodeQL, перевірник позичань у Rust).
- **Права доступу**: «користувач бачить документ, якщо він у групі, що володіє текою, у якій…» (Zanzibar, Biscuit, OPA).
- **Графові запити**: GQL і Cypher мають шляхи зі змінною довжиною — рекурсія, схована в синтаксисі.
- **Поступове оновлення**: знаючи, що саме змінилося на вході, перерахувати лише дельту виходу.

## Ключовий приклад: чи є в графі коло?

**Спосіб 1 — Datalog.** `cycle(X) :- reach(X, X)`. Одне правило поверх досяжності.

**Спосіб 2 — SQL.** Рекурсивний CTE з масивом пройденого; зупинитися, коли вершина вже є в шляху.

**Спосіб 3 — алгоритмом.** Обхід углиб із трьома кольорами: O(V + E), тоді як reach — до V² фактів.

```js
import { evaluate, parse } from "./datalog.mjs";

const edges = [["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"], ["e", "d"]];
const rules = `${edges.map(([x, y]) => `edge(${x}, ${y}).`).join("\n")}\nreach(X, Y) :- edge(X, Y).\nreach(X, Z) :- edge(X, Y), reach(Y, Z).\ncycle(X) :- reach(X, X).`;
console.log("datalog:", evaluate(parse(rules)).get("cycle").join(" "));
const color = {};
const visit = (x) => {
  if (color[x]) return color[x] === "gray";
  color[x] = "gray";
  const found = edges.some(([from, to]) => from === x && visit(to));
  color[x] = "black";
  return found;
};
console.log("search: ", ["a", "b", "c", "d", "e"].some(visit));
```

```text
datalog: a b c
search:  true
```

**Урок:** декларативний запис коротший і легко змінюється («коло довжиною понад…», «через місто…»), спеціальний алгоритм — швидший. Мова запитів варта того, щоб почати з неї.

## Кілька способів зрозуміти

- **Чутки:** щодня кожен, хто дізнався новину **вчора**, розповідає знайомим. Дельта — вчорашні.
- **Хвиля по воді:** коло за колом, аж поки немає куди йти.
- **Доведення теорем:** факти — аксіоми, правила — виводи, відповідь — усе довідне.

## Передбачте

1. `reach(X, Z) :- reach(X, Y), reach(Y, Z)` замість `edge, reach`. Скільки кіл на ланцюгу з 1000?

*Міркування:* близько log₂ 1000 ≈ 10: довжина шляху щокола подвоюється. Зате кожне коло важче, і той самий факт виводиться багатьма шляхами.

2. Чи можна записати на Datalog «кількість нащадків»?

*Міркування:* не на чистому: рахунок — агрегат, його додають окремим шаром, як заперечення.

3. Дані — дерево глибиною 5, начальників сто тисяч. Рекурсивний CTE чи п'ять LEFT JOIN?

*Міркування:* CTE зробить п'ять кіл, із індексом швидко; п'ять з'єднань зламаються на шостому рівні.

## Типові помилки

| Помилка | Правильно |
|---|---|
| UNION ALL на графі з колом | UNION або перевірка шляху |
| лічильник у рядку + надія на UNION | обмежити глибину |
| немає індексу на стовпці переходу | кожне коло — повний перегляд |
| умова ззовні CTE | у початкову частину |

## Шпаргалка

- Голова :- тіло; кома — «і»; кілька правил — «або».
- Найменша нерухома точка; напівнаївно — лише дельта.
- Заперечення — шарами, без кола крізь not.
- Чарівні множини — рахувати лише те, про що питають.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Запишіть правило «брат або сестра».

```js
import { evaluate, parse } from "./datalog.mjs";

console.log(evaluate(parse("parent(ann, bob).\nparent(ann, eve).\nparent(dan, kim).\nsibling(X, Y) :- parent(P, X), parent(P, Y).")).get("sibling").join(" "));
```

**2.** Скільки фактів reach дає ланцюг з n ребер?

**3.** Чому `p(X) :- not q(X)` небезпечне?

### Рівень 2. Розуміння

**4.** Чому напівнаївне обчислення нічого не пропускає?

**5.** Чому Datalog завжди зупиняється, а Prolog — ні?

**6.** Чому заперечення вимагає завершити попередній шар?

### Рівень 3. Застосування

**7.** Права: користувач бачить теку, якщо має доступ до неї або до батьківської, напряму або крізь групу.

```js
import { evaluate, parse } from "./datalog.mjs";

const rules = parse(`
  member(ann, staff).
  member(staff, everyone).
  inside(report, finance).
  inside(finance, root).
  inside(menu, kitchen).
  grant(everyone, finance).
  grant(bob, root).
  acts(X, Y) :- member(X, Y).
  acts(X, Z) :- member(X, Y), acts(Y, Z).
  sees(U, F) :- grant(U, F).
  sees(U, F) :- acts(U, G), grant(G, F).
  sees(U, F) :- inside(F, P), sees(U, P).
`);
console.log(evaluate(rules).get("sees").filter((f) => /^(ann|bob)/.test(f)).join(" "));
```

**8.** Порівняйте лінійне й квадратичне правило за кількістю кіл.

```js
import { evaluate, parse } from "./datalog.mjs";

const facts = Array.from({ length: 32 }, (_, i) => `edge(${i}, ${i + 1}).`).join("\n");
for (const rule of ["edge(X, Y), reach(Y, Z)", "reach(X, Y), reach(Y, Z)"]) {
  const { stats, get } = evaluate(parse(`${facts}\nreach(X, Y) :- edge(X, Y).\nreach(X, Z) :- ${rule}.`));
  console.log(rule.padEnd(25), "rounds", stats.rounds, "matches", stats.matches, "facts", get("reach").length);
}
```

**9.** Обмежте найкоротший шлях SQL-рекурсією в графі з колом.

```sql
CREATE TABLE road (a TEXT, b TEXT, km INTEGER);
INSERT INTO road VALUES ('A', 'B', 4), ('A', 'C', 1), ('C', 'B', 2), ('B', 'A', 1), ('B', 'D', 5);
WITH RECURSIVE trip(city, km, path) AS (
  SELECT 'A', 0, '/A/'
  UNION ALL
  SELECT r.b, t.km + r.km, t.path || r.b || '/' FROM trip t JOIN road r ON r.a = t.city WHERE instr(t.path, '/' || r.b || '/') = 0
)
SELECT city, min(km) AS km, path FROM trip GROUP BY city ORDER BY km;
```

### Відповіді

1. `bob-bob bob-eve eve-bob eve-eve kim-kim` — кожен став братом сам собі: потрібна ще умова X ≠ Y, якої чистий Datalog не має.

2. n(n + 1)/2 — по одному на кожну пару «раніший — пізніший».

3. X не обмежене: під нього підходить будь-що на світі.

4. Новий висновок мусить спиратися на щонайменше один факт, якого не було коло тому; правило застосовують, підставляючи дельту на кожне з місць тіла.

5. У Datalog немає функцій, тож фактів скінченно багато, а обчислення йде від фактів. Prolog іде від питання й може ставити його сам собі без кінця.

6. «немає» сьогодні може стати «є» на наступному колі, і зроблений висновок виявився б хибним.

7. `ann-finance ann-report bob-finance bob-report bob-root` — дві рекурсії — по групах і по теках — у шести правилах.

8. Вивід:

   ```text
   edge(X, Y), reach(Y, Z)   rounds 33 matches 17984 facts 528
   reach(X, Y), reach(Y, Z)  rounds 7 matches 342803 facts 528
   ```

   Кіл уп'ятеро менше, а роботи — у дев'ятнадцять разів більше. Для розподіленої системи, де коло — це обмін мережею, другий варіант може виграти.

9. Вивід:

   ```text
   ╭──────┬────┬───────────╮
   │ city │ km │   path    │
   ╞══════╪════╪═══════════╡
   │ A    │  0 │ /A/       │
   │ C    │  1 │ /A/C/     │
   │ B    │  3 │ /A/C/B/   │
   │ D    │  8 │ /A/C/B/D/ │
   ╰──────┴────┴───────────╯
   ```

   Перевірка шляху не дає ходити колом. Перебираються всі прості шляхи, тож для великих графів потрібен алгоритм Дейкстри.
