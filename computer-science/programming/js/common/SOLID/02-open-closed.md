# O — відкрито для розширення, закрито для змін

Щоб увімкнути нову лампу, ви не ламаєте стіну й не під'єднуєтеся до проводки. Є **розетка**: форма домовлена наперед, а що в неї встромлять, електрикові байдуже. **Принцип відкритості/закритості** (*Open/Closed Principle*, OCP) — про те, де в програмі ставити розетки. І про те, що розетка на кожному сантиметрі стіни — теж погано.

Пов'язані нотатки: [[SOLID — зміст]], [03-liskov-substitution.md](03-liskov-substitution.md), [05-dependency-inversion.md](05-dependency-inversion.md), [03-abstraction.md](../OOP/03-abstraction.md), [decorator.md](../../patterns/decorator.md), [observer.md](../../patterns/observer.md).

---

## 1. Що насправді сказано

> Модуль має бути **відкритий для розширення** і **закритий для змін**.

Звучить як суперечність: додати поведінку, нічого не змінюючи? Розгадка — змінюють **не той** файл: нове пишуть у новому місці, а перевірений код лишається недоторканим.

Чому це цінно: кожна правка старого коду може його зламати, і його треба перевіряти наново. Новий файл зламати старе майже не здатен.

Автор вислову — Бертран Мейєр (1988). Він мав на увазі успадкування: клас закрито, нащадок розширює. Нинішнє тлумачення — через **абстракцію**: код залежить від домовленості, а варіантів під неї скільки завгодно.

**«Закритий» — не «ніколи не чіпати».** Помилки виправляють, вимоги переглядають. Закритий — від **одного певного виду змін**, на який ви поставили розетку.

## 2. Запах: `switch`, що росте

```ts
type Kind = 'regular' | 'premium';

const discount = (kind: Kind): number => {
  switch (kind) {
    case 'regular': return 0;
    case 'premium': return 10;
  }
};
const badge = (kind: Kind): string => (kind === 'premium' ? 'gold' : 'grey');

console.log(discount('premium'), badge('premium'));
```

```
10 gold
```

Сам `switch` не злочин. Біда, коли **той самий** вибір повторюється: у знижці, у значку, у листі, у звіті. Новий вид клієнта — і треба знайти всі місця, а про одне забудуть. `badge` для виду `vip` мовчки поверне `grey`.

## 3. Шість розеток

### 3.1. Параметр-функція

Найдешевша й у JavaScript найчастіша. `sort`, `map`, `addEventListener` розширюють саме так:

```ts
const total = (prices: number[], adjust: (sum: number) => number = (sum) => sum) =>
  adjust(prices.reduce((a, b) => a + b, 0));

console.log(total([10, 20]), total([10, 20], (sum) => sum * 0.9));
```

```
30 27
```

### 3.2. Таблиця

```ts
type Rule = { discount: number; badge: string };

const kinds = {
  regular: { discount: 0, badge: 'grey' },
  premium: { discount: 10, badge: 'gold' },
  vip: { discount: 25, badge: 'black' },
} satisfies Record<string, Rule>;
type Kind = keyof typeof kinds;

const price = (kind: Kind, sum: number) => sum * (1 - kinds[kind].discount / 100);
console.log(price('vip', 200), kinds.vip.badge);
```

```
150 black
```

Усе про `vip` — в **одному** рядку. `satisfies` перевірить, що нічого не забуто, а `Kind` виводиться з таблиці. Для більшості «стратегій» у застосунках цього досить.

### 3.3. Поліморфізм

Коли варіант має власні дані й кілька дій, таблицю замінюють об'єкти:

```ts
interface Customer {
  discount(sum: number): number;
}
class Regular implements Customer {
  discount() {
    return 0;
  }
}
class Loyal implements Customer {
  years: number;
  constructor(years: number) {
    this.years = years;
  }
  discount(sum: number) {
    return sum * Math.min(this.years, 10) / 100;
  }
}

const pay = (customer: Customer, sum: number) => sum - customer.discount(sum);
console.log(pay(new Regular(), 200), pay(new Loyal(7), 200));
```

```
200 186
```

`pay` не знає, скільки видів існує. Нові варіанти мусять **поводитися** як обіцяно — це вже [03-liskov-substitution.md](03-liskov-substitution.md).

### 3.4. Обгортка

Додати поведінку **навколо**, не чіпаючи середини:

```ts
type Load = (id: number) => Promise<string>;

const withCache = (load: Load): Load => {
  const cache = new Map<number, Promise<string>>();
  return (id) => {
    if (!cache.has(id)) cache.set(id, load(id));
    return cache.get(id)!;
  };
};
const withLog = (load: Load): Load => (id) => {
  console.log('load', id);
  return load(id);
};

const loadUser: Load = async (id) => `user ${id}`;
const load = withCache(withLog(loadUser));
console.log(await load(1), await load(1));
```

```
load 1
user 1 user 1
```

Форма ззовні й усередині однакова, тому обгортки складаються в будь-якому порядку. Порядок має значення: `withLog(withCache(…))` надрукував би `load` двічі.

### 3.5. Події та ланцюг

Модуль оголошує «сталося», а слухачів додають інші ([observer.md](../../patterns/observer.md)). Ланцюг обробників із `next` — [callbacks.md](../callbacks/callbacks.md), розділ 16.

### 3.6. Реєстр і плагіни

Коли варіанти приносить хтось **ззовні**, під час роботи:

```ts
type Exporter = (rows: string[][]) => string;

const createExporters = () => {
  const exporters = new Map<string, Exporter>();
  return {
    register(name: string, exporter: Exporter) {
      if (exporters.has(name)) throw new Error(`exporter "${name}" already exists`);
      exporters.set(name, exporter);
    },
    run(name: string, rows: string[][]) {
      const exporter = exporters.get(name);
      if (!exporter) throw new Error(`no exporter "${name}", known: ${[...exporters.keys()].join(', ')}`);
      return exporter(rows);
    },
  };
};

const exporters = createExporters();
exporters.register('csv', (rows) => rows.map((row) => row.join(',')).join('\n'));
exporters.register('json', (rows) => JSON.stringify(rows));
console.log(exporters.run('json', [['a', '1']]));
try {
  exporters.run('pdf', []);
} catch (error) {
  console.log((error as Error).message);
}
```

```
[["a","1"]]
no exporter "pdf", known: csv, json
```

Ціна реєстру: компілятор уже не знає, чи існує `'pdf'`. Тому помилки мають бути голосними й корисними.

| Розетка | Коли | Ціна |
|---|---|---|
| Функція | змінюється один крок | майже немає |
| Таблиця | варіанти відомі, відрізняються даними | майже немає |
| Об'єкти | кілька дій і власний стан | більше файлів |
| Обгортка | додати щось навколо | довший стек викликів |
| Події | багато незалежних реакцій | важче простежити |
| Реєстр | варіанти приносять ззовні | помилки лише під час роботи |

## 4. Закритися від усього неможливо

Поставмо варіанти в рядки, дії — у стовпці:

| | площа | периметр | *намалювати* |
|---|---|---|---|
| коло | ✓ | ✓ | ? |
| квадрат | ✓ | ✓ | ? |
| *трикутник* | ? | ? | |

- **Об'єкти** (код за рядками): новий **рядок** — один новий файл; новий **стовпець** — правка кожного класу.
- **`switch` за об'єднанням типів** (код за стовпцями): новий **стовпець** — одна нова функція; новий **рядок** — правка кожної функції.

Це **проблема виразу** (*expression problem*). Обираючи форму, ви обираєте, **від чого** закритися. Тому питання не «чи дотримано OCP?», а «**що тут додаватимуть частіше: варіанти чи дії?**»

`switch` у TypeScript має козир: компілятор сам покаже всі місця, де бракує нового варіанта.

```ts
type Shape = { kind: 'circle'; r: number } | { kind: 'square'; side: number };

const assertNever = (value: never): never => {
  throw new Error(`unexpected: ${JSON.stringify(value)}`);
};
const area = (shape: Shape): number => {
  switch (shape.kind) {
    case 'circle': return Math.PI * shape.r ** 2;
    case 'square': return shape.side ** 2;
    default: return assertNever(shape);
  }
};
const perimeter = (shape: Shape): number => {
  switch (shape.kind) {
    case 'circle': return 2 * Math.PI * shape.r;
    case 'square': return 4 * shape.side;
    default: return assertNever(shape);
  }
};
console.log(area({ kind: 'square', side: 3 }), perimeter({ kind: 'square', side: 3 }));
```

```
9 12
```

Додайте `{ kind: 'triangle' }` до `Shape` — і обидві функції перестануть компілюватися: у `default` прийде не `never`. Отже, `switch` із повною перевіркою — **законний** вибір, коли варіантів мало й вони усталені: стани запиту, вузли синтаксичного дерева, дії редьюсера.

## 5. Коли ставити розетку

Вгадати майбутнє не вдається. Зайва абстракція гірша за `switch`: її всі читають, усі обходять і ніхто не використовує.

1. **Перший раз** — напишіть просто.
2. **Другий** — скопіюйте й придивіться, що саме відрізняється.
3. **Третій** — тепер видно **вісь змін**. Ставте розетку саме на ній.

Мартін радить схоже: нехай вас «обдурять» один раз, а тоді захистіться від **цього виду** змін. Ставити розетку наперед варто, якщо варіативність є в самій вимозі: «плагіни», «кілька платіжних систем».

**Прапорці — не розширення.** `render(data, true, false, true)` формально нічого не ламає, але кожен новий прапорець подвоює кількість станів. П'ять прапорців — 32 поєднання, з яких перевірено три.

**Латання чужого — теж.** `Array.prototype.last = …` змінює поведінку **всіх**, хто користується масивами. Це прямо протилежне закритості.

## 6. Від `switch` до таблиці — безпечно

Спершу доведіть, що нове поводиться як старе, і лише тоді видаляйте старе:

```ts
const shippingOld = (country: string, weight: number): number => {
  switch (country) {
    case 'UA': return weight < 2 ? 50 : 80;
    case 'PL': return 100 + weight * 10;
    default: return 300;
  }
};

type Tariff = (weight: number) => number;
const tariffs = new Map<string, Tariff>([
  ['UA', (weight) => (weight < 2 ? 50 : 80)],
  ['PL', (weight) => 100 + weight * 10],
]);
const shippingNew = (country: string, weight: number) => (tariffs.get(country) ?? (() => 300))(weight);

const cases = ['UA', 'PL', 'US', 'constructor'].flatMap((country) => [0, 1.9, 2, 5].map((weight) => [country, weight] as const));
console.log(cases.length, cases.every(([c, w]) => shippingOld(c, w) === shippingNew(c, w)));
```

```
16 true
```

Навіщо країна `constructor`? Якби тарифи лежали у звичайному об'єкті, `tariffs['constructor']` знайшов би вбудовану функцію `Object`. Для ключів, які приходять ззовні, беріть `Map`.

## 7. Кілька способів думати

| Модель | Питання |
|---|---|
| **Розетка** | яку форму я обіцяю тим, хто під'єднається? |
| **Вісь змін** | що додаватимуть: рядки чи стовпці? |
| **Дифф** | нова вимога дасть новий файл чи правку п'яти старих? |
| **Конституція** | що тут основа, а що — змінний закон? |

## 8. Ключовий приклад: правила знижок — трьома способами

Постійним −10 %, на суму від 1000 — ще −50, купон `SALE` — ще −20 %. Маркетинг додаватиме правила щомісяця.

```ts
type Order = { sum: number; loyal: boolean; coupon?: string };

const byIf = (order: Order): number => {
  let sum = order.sum;
  if (order.loyal) sum *= 0.9;
  if (order.sum >= 1000) sum -= 50;
  if (order.coupon === 'SALE') sum *= 0.8;
  return sum;
};

type Rule = { name: string; when: (order: Order) => boolean; apply: (sum: number) => number };
const rules: Rule[] = [
  { name: 'loyal', when: (order) => order.loyal, apply: (sum) => sum * 0.9 },
  { name: 'big', when: (order) => order.sum >= 1000, apply: (sum) => sum - 50 },
  { name: 'SALE', when: (order) => order.coupon === 'SALE', apply: (sum) => sum * 0.8 },
];
const byRules = (order: Order, list = rules) => list
  .filter((rule) => rule.when(order))
  .reduce((sum, rule) => rule.apply(sum), order.sum);

type Pricing = (order: Order) => number;
const base: Pricing = (order) => order.sum;
const loyal = (next: Pricing): Pricing => (order) => next(order) * (order.loyal ? 0.9 : 1);
const big = (next: Pricing): Pricing => (order) => next(order) - (order.sum >= 1000 ? 50 : 0);
const sale = (next: Pricing): Pricing => (order) => next(order) * (order.coupon === 'SALE' ? 0.8 : 1);
const byWrappers = sale(big(loyal(base)));

const order: Order = { sum: 1000, loyal: true, coupon: 'SALE' };
console.log(byIf(order), byRules(order), byWrappers(order));
console.log('reversed order of rules:', byRules(order, rules.toReversed()));
```

```
680 680 680
reversed order of rules: 675
```

**Спосіб 1 — `if`** ✓. Найпростіше читати. Для трьох сталих правил кращого не треба.

**Спосіб 2 — список правил** ✓. Нове правило — один рядок, `byRules` закрито. Правила можна показати, вимкнути, зберегти в базі.

**Спосіб 3 — обгортки** ✓. Кожна може зробити що завгодно: перехопити, скасувати, записати. Гнучкість найбільша, прозорість найменша.

**Урок:** останній рядок виводу показує, що **порядок правил — теж правило**. Розширюваність не звільняє від вимог: запишіть, у якому порядку діють знижки, і перевірте це тестом.

## Передбачте

1. Чи порушує OCP виправлення помилки у старому класі? 2. `switch` за днями тижня — замінити класами? 3. У `Shape` додали `triangle`, а `area` написано ланцюгом `if … return 0`. Чи скаже щось компілятор?

*Міркування:* 1 — ні: закритість стосується розширення, а не помилок. 2 — ні: восьмого дня не з'явиться. 3 — ні, `return 0` приймає все; саме тому потрібен `assertNever`.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Абстракція на перший випадок | почекати третього |
| Класи там, де досить таблиці | `satisfies Record<…>` |
| «`switch` — завжди зло» | добрий для сталих варіантів, з `assertNever` |
| `default: return 0` | `default: return assertNever(x)` |
| Прапорці `true, false, true` | функція, таблиця, окремі функції |
| Об'єкт як таблиця для чужих ключів | `Map` |
| Латання `prototype` | обгортка або функція |

## Коротко

- Нове — новим кодом; старе, перевірене, не чіпають.
- Закритися можна лише від обраного виду змін: варіантів **або** дій.
- Від дешевого до дорогого: функція, таблиця, об'єкти, обгортка, події, реєстр.
- Розетку ставлять після третього випадку або коли варіативність є у вимозі.
- `switch` із `assertNever` — чесний вибір для сталих варіантів.

---

## Задачі для закріплення

20 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Код задач — звичайний JavaScript для Node.js 24.

### Рівень 1. Основи

**1.** Сформулюйте OCP.

**2.** Від чого саме «закритий» модуль?

**3.** Замініть `switch` таблицею.

```js
const rules = { vip: (s) => s * 0.8, regular: (s) => s * 0.95 };
const price = (kind, sum) => (Object.hasOwn(rules, kind) ? rules[kind](sum) : sum);
console.log(price('vip', 100), price('regular', 100), price('new', 100));
```

**4.** Яка розетка в `Array.prototype.sort`?

```js
console.log([3, 1, 2].sort((a, b) => b - a));
```

**5.** Чи порушує OCP нове поле у файлі налаштувань?

### Рівень 2. Розетки

**6.** Конвеєр кроків.

```js
const pipeline = (...steps) => (x) => steps.reduce((value, step) => step(value), x);
console.log(pipeline((x) => x + 1, (x) => x * 2)(3));
```

**7.** Реєстр обробників.

```js
const handlers = new Map();
const handle = (type, data) => { const fn = handlers.get(type); if (!fn) throw new Error(`unknown ${type}`); return fn(data); };
handlers.set('double', (x) => x * 2);
console.log(handle('double', 5));
try { handle('triple', 5); } catch (error) { console.log(error.message); }
```

**8.** Перевірка зі списку правил.

```js
const validate = (value, ...rules) => rules.map((rule) => rule(value)).filter(Boolean);
const min = (n) => (v) => v.length < n && `min ${n}`;
const noSpaces = (v) => /\s/.test(v) && 'no spaces';
console.log(validate('ab c', min(5), noSpaces), validate('abcdef', min(5), noSpaces));
```

**9.** Обгортка, що рахує виклики.

```js
const counted = (fn) => { const wrapped = (...args) => { wrapped.calls++; return fn(...args); }; wrapped.calls = 0; return wrapped; };
const add = counted((a, b) => a + b);
add(1, 2); add(3, 4);
console.log(add.calls);
```

**10.** Порядок обгорток.

```js
const plus = (next) => (x) => next(x) + 10;
const twice = (next) => (x) => next(x) * 2;
const same = (x) => x;
console.log(plus(twice(same))(1), twice(plus(same))(1));
```

### Рівень 3. Пастки

**11.** Чим небезпечна таблиця-об'єкт?

```js
const table = { a: 1 };
console.log(typeof table['toString'], new Map([['a', 1]]).get('toString'));
```

**12.** Чому `default: return 0` гірший за виняток?

**13.** Скільки станів у функції з чотирма логічними параметрами?

```js
console.log(2 ** 4);
```

**14.** Часто додають нові **дії** над трьома сталими фігурами. Об'єкти чи `switch`?

**15.** Часто додають нові **фігури**, дій дві. Що тепер?

### Рівень 4. Практика

**16.** Знижки зі списку правил.

```js
const rules = [{ when: (o) => o.sum > 100, apply: (s) => s * 0.9 }, { when: (o) => o.vip, apply: (s) => s - 5 }];
const price = (o) => rules.filter((r) => r.when(o)).reduce((s, r) => r.apply(s), o.sum);
console.log(price({ sum: 200, vip: true }), price({ sum: 50 }));
```

**17.** Шина подій: додати реакцію, не чіпаючи замовлення.

```js
const createBus = () => { const map = new Map(); return { on: (name, fn) => map.set(name, [...(map.get(name) ?? []), fn]), emit: (name, data) => (map.get(name) ?? []).forEach((fn) => fn(data)) }; };
const bus = createBus();
bus.on('paid', (id) => console.log('letter', id));
bus.on('paid', (id) => console.log('stock', id));
bus.emit('paid', 7);
```

**18.** Ви написали `interface PaymentProvider` з однією реалізацією «на майбутнє». Чи добре?

**19.** Як безпечно замінити старий `switch`?

**20.** Чому порядок правил знижок треба перевірити тестом?

### Відповіді

1. Нову поведінку додають новим кодом, не редагуючи перевіреного.
2. Від обраного виду змін, а не від усіх: виправляти помилки можна завжди.
3. `80 95 100`.
4. `[ 3, 2, 1 ]` — функція-параметр: порядок задаєте ви, алгоритм закрито
5. Ні: налаштування для того й винесено, щоб змінювати їх, а не код.
6. `8`.
7. `10; unknown triple`.
8. `[ 'min 5', 'no spaces' ] []`.
9. `2`.
10. `12 22` — зовнішня діє останньою
11. `function undefined` — успадковані ключі; `Map` їх не має
12. Новий варіант мовчки дасть нуль, і помилку помітять у звіті, а не під час компіляції.
13. `16` — кожен прапорець подвоює
14. `switch` за об'єднанням типів: нова дія — одна нова функція.
15. Об'єкти або таблиця: нова фігура — одне нове місце.
16. `175 50`.
17. `letter 7; stock 7`.
18. Лише якщо друга вже запланована або реалізацію треба підмінити в тестах. Інакше почекайте: форму ще невідомо як вгадати.
19. Прогнати обидві версії на тих самих входах, разом із крайніми й невідомими, порівняти, тоді видалити стару.
20. Відсоток і стала сума не переставні: інший порядок дає іншу ціну.
