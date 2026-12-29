# ООП: композиція

З тих самих кубиків складають замок, човен і міст. А з готової фігурки складають лише фігурку. **Композиція** — будувати об'єкт із частин, які можна замінити, замість того щоб народжувати його готовим від батька.

Пов'язані нотатки: [[ООП — зміст]], [04-inheritance.md](04-inheritance.md), [05-polymorphism.md](05-polymorphism.md), [composite.md](../../patterns/composite.md), [decorator.md](../../patterns/decorator.md), [dependency-injection.md](../../patterns/dependency-injection.md), [05-dependency-inversion.md](../SOLID/05-dependency-inversion.md).

---

## 1. «Має», а не «є»

```js
class Engine {
  #running = false;
  start() {
    this.#running = true;
    return 'brrr';
  }
  get running() {
    return this.#running;
  }
}
class ElectricMotor {
  running = false;
  start() {
    this.running = true;
    return '...';
  }
}

class Car {
  #motor;
  constructor(motor) {
    this.#motor = motor;
  }
  drive() {
    if (!this.#motor.running) return `${this.#motor.start()} go`;
    return 'go';
  }
}
const old = new Car(new Engine());
console.log(old.drive(), '|', old.drive(), '|', new Car(new ElectricMotor()).drive(), '|', typeof old.start);
```

```
brrr go | go | ... go | undefined
```

Машина **має** двигун і **доручає** йому роботу. Доручення зветься **делегуванням**. Що це дає проти `extends`:

| | Наслідування | Композиція |
|---|---|---|
| Що видно назовні | усе батьківське | лише те, що ви відкрили |
| Скільки джерел | одне | скільки треба |
| Коли обирають | під час написання | під час створення, навіть під час роботи |
| Від чого залежить | від нутрощів батька | від публічного договору частини |
| Ціна | крихкість | методи-посередники |

Звідси відома порада: **надавайте перевагу композиції**. Перевагу, а не заборону.

## 2. Чому наслідування не вміє двох осей

Сповіщення йде поштою або SMS; буває звичайне й термінове; з журналом і без. Класами: `EmailNotifier`, `UrgentEmailNotifier`, `LoggedUrgentEmailNotifier`… Усього 2 × 2 × 2 = 8. Додали канал — уже 12.

Композицією осі **додаються**, а не множаться:

```js
const email = (user, text) => `email ${user}: ${text}`;
const sms = (user, text) => `sms ${user}: ${text}`;

const urgent = (send) => (user, text) => send(user, `(!) ${text}`);
const logged = (send, log) => (user, text) => {
  const result = send(user, text);
  log.push(result);
  return result;
};

const log = [];
const notify = logged(urgent(sms), log);
console.log(notify('ann', 'server is down'));
console.log(urgent(email)('bob', 'read this'), log.length);
```

```
sms ann: (!) server is down
email bob: (!) read this 1
```

Дві основи й дві обгортки — чотири шматки замість восьми класів. Рахунок простий: наслідування множить, композиція додає.

## 3. Три види «має»

| | Хто створює частину | Хто переживе кого | Приклад |
|---|---|---|---|
| **Композиція** (у вузькому сенсі) | ціле | частина зникає разом із цілим | замовлення і його рядки |
| **Агрегація** | хтось інший | частина живе й без цілого | команда і гравці |
| **Асоціація** | — | просто знайомі | лікар і пацієнт |

У коді різниця видно з конструктора: `#lines = []` чи `constructor(players)`. Практичний наслідок — **хто прибирає**: якщо ціле саме відкрило з'єднання, воно й закриває; якщо з'єднання передали, закривати його — нахабство.

```js
class Connection {
  constructor(name, log) {
    this.name = name;
    this.log = log;
  }
  [Symbol.dispose]() {
    this.log.push(`closed ${this.name}`);
  }
}
class Report {
  #own;
  #shared;
  constructor(shared, log) {
    this.#shared = shared;
    this.#own = new Connection('own', log);
  }
  get sources() {
    return [this.#shared.name, this.#own.name];
  }
  [Symbol.dispose]() {
    this.#own[Symbol.dispose]();
  }
}
const log = [];
const shared = new Connection('shared', log);
{
  using report = new Report(shared, log);
  console.log(report.sources);
}
console.log(log);
```

```
[ 'shared', 'own' ]
[ 'closed own' ]
```

## 4. Стратегія: частина, яку міняють

Те, що змінюється, винесіть у частину й передайте. Для однієї дії частина — просто функція:

```js
class Cart {
  #lines = [];
  #pricing;
  constructor(pricing = (sum) => sum) {
    this.#pricing = pricing;
  }
  usePricing(pricing) {
    this.#pricing = pricing;
    return this;
  }
  add(price, count = 1) {
    this.#lines.push({ price, count });
    return this;
  }
  get total() {
    const sum = this.#lines.reduce((acc, line) => acc + line.price * line.count, 0);
    return this.#pricing(sum);
  }
}
const percentOff = (percent) => (sum) => sum * (1 - percent / 100);
const overOneThousand = (sum) => (sum >= 1000 ? sum - 100 : sum);
const inOrder = (...rules) => (sum) => rules.reduce((acc, rule) => rule(acc), sum);

const cart = new Cart().add(600, 2);
console.log(cart.total, cart.usePricing(percentOff(20)).total);
console.log(cart.usePricing(inOrder(overOneThousand, percentOff(20))).total, cart.usePricing(inOrder(percentOff(20), overOneThousand)).total);
```

```
1200 960
880 960
```

Правило міняють **на живому кошику**, чого клас об'єкта не дозволив би. І останній рядок нагадує: порядок частин має значення.

## 5. Декоратор: обгортка з тим самим договором

```js
const createStore = () => {
  const map = new Map();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
};
const withPrefix = (store, prefix) => ({
  get: (key) => store.get(`${prefix}:${key}`),
  set: (key, value) => store.set(`${prefix}:${key}`, value),
});
const withCounter = (store) => {
  const counts = { get: 0, set: 0 };
  return {
    counts,
    get: (key) => (counts.get++, store.get(key)),
    set: (key, value) => (counts.set++, store.set(key, value)),
  };
};

const base = createStore();
const store = withCounter(withPrefix(base, 'user'));
await store.set('1', 'Ann');
console.log(await store.get('1'), await base.get('user:1'), await base.get('1'), store.counts);
```

```
Ann Ann undefined { get: 1, set: 1 }
```

Обгортка має **той самий договір**, що й начинка, тож обгорток може бути скільки завгодно і в будь-якому порядку. Саме так влаштовано проміжні обробники серверів і компоненти вищого порядку в React.

**Межа обгортки.** Начинка про обгортку не знає. Якщо вона всередині кличе **свій** метод, обгортку обминуть:

```js
class Greeter {
  name() {
    return 'plain';
  }
  greet() {
    return `Hi, ${this.name()}`;
  }
}
const inner = new Greeter();
const wrapper = { name: () => 'wrapped', greet: () => inner.greet() };
const child = new (class extends Greeter {
  name() {
    return 'child';
  }
})();
console.log(wrapper.name(), '|', wrapper.greet(), '|', child.greet());
```

```
wrapped | Hi, plain | Hi, child
```

У наслідуванні `this` — нащадок, у делегуванні — сама начинка. Це називають **проблемою себе** (*self problem*). Водночас це й перевага: саме тому лічильник із [04-inheritance.md](04-inheritance.md) не рахує двічі.

## 6. Міксини: додати вміння

JavaScript дозволяє одного батька, але вміння можна домішувати.

### 6.1. Скопіювати методи

```js
const Serializable = {
  serialize() {
    return JSON.stringify(this);
  },
};
const Comparable = {
  isAfter(other) {
    return this.date > other.date;
  },
};
class Post {
  constructor(title, date) {
    this.title = title;
    this.date = date;
  }
}
Object.assign(Post.prototype, Serializable, Comparable);
const a = new Post('A', 1);
const b = new Post('B', 2);
console.log(b.isAfter(a), a.serialize(), Object.keys(Post.prototype));

const loud = { get now() { return 'computed'; }, name: 'loud' };
const copy = Object.assign({}, loud);
console.log(Object.getOwnPropertyDescriptor(copy, 'now').get, Object.assign({}, loud, { name: 'last wins' }).name);
```

```
true {"title":"A","date":1} [ 'serialize', 'isAfter' ]
undefined last wins
```

`Object.assign` простий, але має три вади: однакові імена мовчки затирають одне одного, гетери обчислюються під час копіювання, `super` усередині не бачить класу-господаря. І ще: методи стали перелічуваними.

### 6.2. Клас із класу

```js
const Timestamped = (Base) =>
  class extends Base {
    #updated = 0;
    touch(now) {
      this.#updated = now;
      return this;
    }
    describe() {
      return `${super.describe?.() ?? ''} @${this.#updated}`.trim();
    }
  };
const Tagged = (Base) =>
  class extends Base {
    tags = [];
    tag(name) {
      this.tags.push(name);
      return this;
    }
    describe() {
      return `${super.describe?.() ?? ''} [${this.tags}]`.trim();
    }
  };
class Note {
  constructor(text) {
    this.text = text;
  }
  describe() {
    return this.text;
  }
}
class SmartNote extends Tagged(Timestamped(Note)) {}
console.log(new SmartNote('Hi').tag('js').touch(5).describe());
```

```
Hi @5 [js]
```

`super` тут працює, приватні поля міксина нікому не видно, а «ромба» з кількох батьків не виникає: ланцюжок завжди одна пряма лінія, порядок якої ви написали самі.

Ціна міксинів: дивлячись на клас, важко сказати, **звідки** метод. Коли їх більше ніж два, частина в полі (`note.tags.add('js')`) читається краще.

### 6.3. Набір умінь

```js
const canWalk = (state) => ({ walk: (n) => { state.x += n; } });
const canFight = (state) => ({ hit: (target) => target.takeDamage(state.power) });
const canSuffer = (state) => ({
  takeDamage: (n) => { state.hp = Math.max(0, state.hp - n); },
  get isAlive() { return state.hp > 0; },
});

const createKnight = () => {
  const state = { x: 0, hp: 50, power: 30 };
  return { ...canWalk(state), ...canFight(state), body: canSuffer(state), takeDamage: canSuffer(state).takeDamage };
};
const createTower = () => {
  const state = { hp: 40 };
  const body = canSuffer(state);
  return { body, takeDamage: body.takeDamage };
};
const knight = createKnight();
const tower = createTower();
knight.hit(tower);
console.log(tower.body.isAlive, knight.body.isAlive, 'walk' in tower);
knight.hit(tower);
console.log(tower.body.isAlive);
```

```
true true false
false
```

Кожне вміння — функція від спільного стану. Башта страждає, але не ходить, і не потрібна ієрархія, де `Building` і `Creature` сперечаються за спільного предка. (Гетер `isAlive` лежить у `body`, бо `...` перетворив би його на застиглу відповідь.)

В іграх цю думку довели до кінця: **сутність — лише номер, компоненти — дані, системи — функції** над усіма, у кого потрібні компоненти є.

## 7. Композиція скрізь

| Де | Частини |
|---|---|
| Функції | `pipe(trim, lower, slug)` |
| React | `<Card><Avatar /><Title /></Card>`, хуки |
| Vue | `composables`: `useMouse()`, `useFetch()` |
| Сервер | проміжні обробники |
| Командний рядок | `cat log \| grep error \| sort` |
| Типи | `A & B` |

```js
const pipe = (...steps) => (input) => steps.reduce((value, step) => step(value), input);
const slug = pipe(
  (text) => text.trim(),
  (text) => text.toLowerCase(),
  (text) => text.replace(/\s+/g, '-'),
);
console.log(slug('  Hello Big World '));
```

```
hello-big-world
```

Умова скрізь одна: **вихід однієї частини підходить на вхід іншої**. Тому й працюють спільні договори — рядки в конвеєрі, `req`/`res` на сервері, JSX у React. React не пропонує ієрархій компонентів узагалі: `children` і `props` виявилося досить.

## 8. Коли композиція шкодить

- **Сто посередників.** Клас із двадцяти рядків `x() { return this.#inner.x(); }` нічого не додає. Відкрийте частину (`note.tags`) або визнайте, що «є» справжнє.
- **Розсип дрібного.** П'ятнадцять об'єктів по одному методу, і жоден не каже, що відбувається.
- **Довгий ланцюг обгорток.** У стеку помилки сім `anonymous`. Дайте обгорткам імена й збирайте їх **в одному місці**.
- **Частина хоче нутрощів цілого.** `new Printer(this)`, яка читає п'ять полів господаря, — не частина, а шматок того самого класу.

## 9. З наслідування в композицію

```js
class BaseReport {
  build(rows) {
    return [this.header(), ...rows.map((row) => this.line(row)), this.footer(rows)].filter(Boolean).join('\n');
  }
  header() {
    return '';
  }
  line(row) {
    return String(row);
  }
  footer() {
    return '';
  }
}
class SalesReport extends BaseReport {
  header() {
    return 'SALES';
  }
  footer(rows) {
    return `total ${rows.reduce((a, b) => a + b, 0)}`;
  }
}

const buildReport = (rows, { header, line = String, footer } = {}) =>
  [header, ...rows.map(line), footer?.(rows)].filter(Boolean).join('\n');

const withTotal = (rows) => `total ${rows.reduce((a, b) => a + b, 0)}`;
const sales = (rows) => buildReport(rows, { header: 'SALES', footer: withTotal });

console.log(new SalesReport().build([1, 2]) === sales([1, 2]));
console.log(buildReport([3], { line: (n) => `* ${n}`, footer: withTotal }));
```

```
true
* 3
total 3
```

**Гачок** батька став **параметром**. Тепер `withTotal` придатний будь-якому звіту, а не лише нащадкам `SalesReport`.

## 10. Кілька способів думати

| Модель | Суть |
|---|---|
| **Кубики** | форму обираєте ви, а не завод |
| **Найняти, а не народити** | працівника за договором можна замінити |
| **Розетка** | прилад міняють, не довбаючи стіну |
| **Додавання проти множення** | осі як частини: `2 + 2 + 2`; осі як класи: `2 × 2 × 2` |

## 11. Ключовий приклад: персонажі гри — трьома способами

Лучник стріляє, маг чаклує, бойовий маг уміє обидва; будь-кого можна заморозити.

```js
class Hero {
  constructor(name) {
    this.name = name;
  }
  act() {
    return `${this.name} waits`;
  }
}
class Archer extends Hero {
  act() {
    return `${this.name} shoots`;
  }
}
class Mage extends Hero {
  act() {
    return `${this.name} casts`;
  }
}
class BattleMage extends Mage {
  act() {
    return `${super.act()}, ${this.name} shoots`;
  }
}
console.log(new Archer('Ann').act(), '|', new BattleMage('Bob').act());

const Shooting = (Base) =>
  class extends Base {
    actions() {
      return [...super.actions(), 'shoots'];
    }
  };
const Casting = (Base) =>
  class extends Base {
    actions() {
      return [...super.actions(), 'casts'];
    }
  };
class Unit {
  constructor(name) {
    this.name = name;
  }
  actions() {
    return [];
  }
  act() {
    return `${this.name} ${this.actions().join(' and ') || 'waits'}`;
  }
}
class WarMage extends Shooting(Casting(Unit)) {}
console.log(new WarMage('Cat').act());

const shoot = (hero) => `${hero.name} shoots`;
const cast = (hero) => `${hero.name} casts`;
const frozen = (hero) => `${hero.name} is frozen`;
class Character {
  #skills;
  #effect = null;
  constructor(name, ...skills) {
    this.name = name;
    this.#skills = skills;
  }
  learn(skill) {
    this.#skills.push(skill);
    return this;
  }
  setEffect(effect) {
    this.#effect = effect;
    return this;
  }
  act() {
    if (this.#effect) return this.#effect(this);
    return this.#skills.map((skill) => skill(this)).join(', ') || `${this.name} waits`;
  }
}
const dan = new Character('Dan', cast).learn(shoot);
console.log(dan.act(), '|', dan.setEffect(frozen).act(), '|', dan.setEffect(null).act());
```

```
Ann shoots | Bob casts, Bob shoots
Cat casts and shoots
Dan casts, Dan shoots | Dan is frozen | Dan casts, Dan shoots
```

**Спосіб 1 — наслідування** ✓ для двох видів. `BattleMage` мусив **скопіювати** постріл: обидва батьки одразу неможливі. Заморозити живого героя тут нічим.

**Спосіб 2 — міксини** ✓. Повторів немає, поєднання вільні. Але набір умінь вирішено, коли писали клас: навчитися стріляти під час гри не вийде.

**Спосіб 3 — частини** ✓. Уміння — дані: їх додають, прибирають, читають із налаштувань. Ефект накладають і знімають.

**Урок:** спитайте, **коли** приймають рішення. Назавжди під час написання — можна й клас. Під час створення або роботи — лише частини.

## Передбачте

1. Обгортка перевизначила `price()`, а начинка в `total()` кличе `this.price()`. Чию ціну побачимо через обгортку в `total()`? 2. `Object.assign(A.prototype, X, Y)`, обидва мають `save`. Чий переможе? 3. Три незалежні осі по чотири варіанти. Скільки класів і скільки частин?

*Міркування:* 1 — начинки: вона не знає про обгортку. 2 — `Y`, останній, без жодного попередження. 3 — 64 класи або 12 частин.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `extends` заради методу | поле й один метод-посередник |
| Частина створена всередині, хоч її треба міняти | передати ззовні |
| Закрити з'єднання, яке вам передали | закриває той, хто відкрив |
| Розгорнути `...` об'єкт із гетером | лишити частину полем |
| Міксини з однаковими іменами | функція-міксин із `super` або поле |
| Обгортка, що міняє договір | той самий набір і зміст методів |
| Обгортання в десяти місцях | одне місце складання |

## Коротко

- Композиція: об'єкт має частини й доручає їм роботу.
- Наслідування множить осі, композиція додає.
- Міняється одна дія — передайте функцію; потрібен додаток — обгорніть.
- Начинка не знає про обгортку: це і захист, і межа.
- Міксин дає вміння класові, частина — живому об'єктові.
- Хто створив частину, той її й прибирає.
- Наслідування лишається там, де справжнє «є», одна вісь і підготовлений батько.

---

## Задачі для закріплення

Задач: 28, від простих до складних. Спершу дайте відповідь, потім запустіть у Node.js 24. Зберігайте код у файл `.cjs`: у модулях діє строгий режим, і кілька відповідей були б іншими.

### Рівень 1. Основи

**1.** Делегування.

```js
class Engine { start() { return 'vroom'; } }
class Car { #engine = new Engine(); start() { return this.#engine.start(); } }
console.log(new Car().start(), new Car() instanceof Engine);
```

**2.** «Є» чи «має»: бібліотека й книги; кіт і тварина; сайт і сервер; помилка мережі й помилка.

**3.** Чотири осі по три варіанти. Скільки класів і скільки частин?

```js
console.log(3 ** 4, 3 * 4);
```

**4.** Замініть частину на живому об'єкті.

```js
const printer = { format: (x) => `<${x}>`, print(x) { return this.format(x); } };
const before = printer.print(1);
printer.format = (x) => `[${x}]`;
console.log(before, printer.print(1));
```

**5.** Чи зникнуть гравці разом із командою?

### Рівень 2. Обгортки

**6.** Обгортка з кешем.

```js
const withCache = (load) => { const cache = new Map(); return (key) => { if (!cache.has(key)) cache.set(key, load(key)); return cache.get(key); }; };
let calls = 0;
const load = withCache((id) => { calls++; return `user ${id}`; });
load(1); load(1); load(2);
console.log(calls);
```

**7.** Дві обгортки: порядок.

```js
const bold = (f) => (x) => `<b>${f(x)}</b>`;
const twice = (f) => (x) => f(x) + f(x);
console.log(bold(twice(String))('a'), twice(bold(String))('a'));
```

**8.** Начинка кличе свій метод.

```js
const inner = { price: () => 100, total() { return this.price() * 2; } };
const wrapper = { price: () => 50, total: () => inner.total() };
console.log(wrapper.price(), wrapper.total());
```

**9.** А якщо прототипом?

```js
const base = { price: () => 100, total() { return this.price() * 2; } };
const child = { __proto__: base, price: () => 50 };
console.log(child.total());
```

**10.** Обгортка з обмеженням викликів.

```js
const once = (f) => { let done = false, result; return (...args) => { if (!done) { done = true; result = f(...args); } return result; }; };
let n = 0;
const init = once(() => ++n);
init(); init();
console.log(init(), n);
```

**11.** Черга правил ціни.

```js
const inOrder = (...rules) => (sum) => rules.reduce((acc, rule) => rule(acc), sum);
const minus = (n) => (s) => s - n, half = (s) => s / 2;
console.log(inOrder(minus(10), half)(100), inOrder(half, minus(10))(100));
```

### Рівень 3. Міксини

**12.** `Object.assign` і однакові імена.

```js
class A {}
Object.assign(A.prototype, { save: () => 'x' }, { save: () => 'y' });
console.log(new A().save());
```

**13.** Гетер після розгортання.

```js
let hp = 10;
const part = { get alive() { return hp > 0; } };
const spread = { ...part };
hp = 0;
console.log(part.alive, spread.alive);
```

**14.** Скопіюйте гетер правильно.

```js
let hp = 10;
const part = { get alive() { return hp > 0; } };
const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(part));
hp = 0;
console.log(copy.alive);
```

**15.** Порядок класів-міксинів.

```js
const A = (B) => class extends B { id() { return `A${super.id()}`; } };
const B = (X) => class extends X { id() { return `B${super.id()}`; } };
class Base { id() { return '.'; } }
console.log(new (A(B(Base)))().id(), new (B(A(Base)))().id());
```

**16.** Чи впізнати, що міксин застосовано?

```js
const Tagged = (() => { const mark = Symbol('Tagged'); const mixin = (B) => class extends B { get [mark]() { return true; } }; mixin.isIn = (o) => mark in o; return mixin; })();
console.log(Tagged.isIn(new (Tagged(Object))()), Tagged.isIn({}));
```

**17.** Подія як вміння, а не як предок.

```js
const createEvents = () => { const map = new Map(); return { on: (type, f) => { map.set(type, [...(map.get(type) ?? []), f]); }, emit: (type, data) => { for (const f of map.get(type) ?? []) f(data); } }; };
class Player { #events = createEvents(); on(type, f) { this.#events.on(type, f); return this; } play(song) { this.#events.emit('play', song); } }
new Player().on('play', (s) => console.log('now', s)).play('Intro');
```

### Рівень 4. Напишіть

**18.** `pipe` і очищення тексту.

```js
const pipe = (...f) => (x) => f.reduce((v, g) => g(v), x);
console.log(pipe((s) => s.trim(), (s) => s.split(/\s+/), (a) => a.length)('  one two  three '));
```

**19.** Проміжні обробники з `next`.

```js
const compose = (...layers) => (ctx) => { const run = (i) => layers[i]?.(ctx, () => run(i + 1)); return run(0); };
const log = [];
compose((c, next) => { log.push('in'); next(); log.push('out'); }, (c) => log.push(c.path))({ path: '/' });
console.log(log);
```

**20.** Перевірки, з яких складають правила.

```js
const all = (...rules) => (v) => rules.flatMap((r) => r(v) ?? []);
const min = (n) => (v) => (v.length < n ? `min ${n}` : null);
const digit = (v) => (/\d/.test(v) ? null : 'needs digit');
const password = all(min(8), digit);
console.log(password('abc'), password('abcdefg1'));
```

**21.** Стан як частина: двері.

```js
const states = { closed: { open: 'opened', lock: 'locked' }, opened: { close: 'closed' }, locked: { unlock: 'closed' } };
class Door { #state = 'closed'; do(action) { this.#state = states[this.#state][action] ?? this.#state; return this; } get state() { return this.#state; } }
console.log(new Door().do('lock').do('open').state, new Door().do('lock').do('unlock').do('open').state);
```

**22.** Сутність, компоненти, система.

```js
const entities = [{ position: { x: 0 }, velocity: { x: 2 } }, { position: { x: 5 } }];
const move = (list) => { for (const e of list) if (e.position && e.velocity) e.position.x += e.velocity.x; };
move(entities); move(entities);
console.log(entities.map((e) => e.position.x));
```

**23.** Приберіть `extends`: `class UserList extends Array` з методом `adults`.

```js
class UserList { #users; constructor(users) { this.#users = [...users]; } adults() { return new UserList(this.#users.filter((u) => u.age >= 18)); } get names() { return this.#users.map((u) => u.name); } }
console.log(new UserList([{ name: 'Ann', age: 20 }, { name: 'Bob', age: 10 }]).adults().names);
```

### Рівень 5. Судження

**24.** Коли наслідування краще за композицію?

**25.** Обгортка перенаправляє тридцять методів, змінюючи один. Що робити?

**26.** Хто закриває з'єднання з базою, передане в конструктор?

**27.** Частина отримує в конструктор усе ціле: `new Printer(this)`. Чим погано?

**28.** Чому React обрав `children`, а не `class MyButton extends Button`?

### Відповіді

1. `vroom false`.
2. Має; є; має (користується); є.
3. `81 12`.
4. `<1> [1]`.
5. Ні, це агрегація: гравців створили окремо, вони живуть без команди. Рядки замовлення без замовлення сенсу не мають — це композиція.
6. `2`.
7. `<b>aa</b> <b>a</b><b>a</b>`.
8. `50 200` — проблема себе: обгортку обминули
9. `100` — `this` — нащадок
10. `1 1`.
11. `45 40`.
12. `y`.
13. `false true` — `...` зберіг відповідь, а не гетер
14. `false`.
15. `AB. BA.`.
16. `true false`.
17. `now Intro` — `emit` назовні не видно
18. `3`.
19. `[ 'in', '/', 'out' ]`.
20. `[ 'min 8', 'needs digit' ] []`.
21. `locked opened`.
22. `[ 4, 5 ]`.
23. `[ 'Ann' ]`.
24. Справжнє «є», одна вісь різниці, неглибоко, батько спроєктований для цього: помилки, вебкомпоненти, шаблонний метод у своєму модулі.
25. Спитати, чи потрібні всі тридцять: часто досить вузького інтерфейсу. Якщо потрібні — `Proxy` або все ж наслідування, коли батько це дозволяє.
26. Той, хто його відкрив. Об'єкт лише користується, і хтось інший може користуватися водночас.
27. Залежність кругова, а межі немає: частина знає всі нутрощі. Передайте лише потрібне значення чи функцію.
28. Компоненти складають у будь-яких поєднаннях; ієрархія мала б одну вісь і прив'язувала б до внутрішніх методів `Button`.
