# ООП: поліморфізм

Скажіть «звук!» собаці, коту й будильнику — кожен відповість по-своєму, а ви не питали, хто є хто. **Поліморфізм** (з грецької «багато форм») — один виклик, різна поведінка. Саме він, а не класи, робить об'єктний код гнучким.

Пов'язані нотатки: [[ООП — зміст]], [03-abstraction.md](03-abstraction.md), [04-inheritance.md](04-inheritance.md), [06-composition.md](06-composition.md), [02-open-closed.md](../SOLID/02-open-closed.md), [Symbol.md](../data-structures/Symbol/Symbol.md), [generics.md](../../typescript/generics.md).

---

## 1. Хто вирішує

```js
const describeWithSwitch = (animal) => {
  switch (animal.kind) {
    case 'dog': return 'woof';
    case 'cat': return 'meow';
    default: throw new Error(`Unknown kind: ${animal.kind}`);
  }
};

class Dog {
  sound() {
    return 'woof';
  }
}
class Cat {
  sound() {
    return 'meow';
  }
}
const alarm = { sound: () => 'beep' };

console.log(describeWithSwitch({ kind: 'dog' }), [new Dog(), new Cat(), alarm].map((x) => x.sound()));
```

```
woof [ 'woof', 'meow', 'beep' ]
```

У першому варіанті вирішує **той, хто кличе**: він мусить знати всі види. У другому — **сам об'єкт**. Будильник додали, не чіпаючи нічого, і навіть спільного предка в нього з собакою немає.

## 2. Динамічна диспетчеризація

Який саме код виконається, вирішують **під час виклику**, за справжнім об'єктом, а не за типом змінної:

```ts
class Product {
  title: string;
  constructor(title: string) {
    this.title = title;
  }
  label(): string {
    return this.title;
  }
}
class Book extends Product {
  author: string;
  constructor(title: string, author: string) {
    super(title);
    this.author = author;
  }
  override label(): string {
    return `${super.label()} by ${this.author}`;
  }
}
const cart: Product[] = [new Product('Pen'), new Book('Dune', 'Herbert')];
for (const item of cart) console.log(item.label());

const second = cart[1];
if (second instanceof Book) console.log(second.author);
```

```
Pen
Dune by Herbert
Herbert
```

Компілятор знає лише «це `Product`» і дозволяє лише те, що є в `Product`. Рушій бере метод із самого об'єкта: шукає `label` в екземплярі, далі в `Book.prototype`, далі вище. Перший знайдений перемагає. Це зветься **пізнє зв'язування**.

Скрізь, де метод батька пише `this.щось()`, діє те саме правило: спрацює найближча до об'єкта версія. На цьому стоїть шаблонний метод, і на цьому ж спотикаються конструктори ([04-inheritance.md](04-inheritance.md), розділи 4 і 8).

## 3. Чотири роди

| Рід | Суть | У JavaScript і TypeScript |
|---|---|---|
| **Підтипів** | різні об'єкти, спільний договір | методи, качина типізація |
| **Параметричний** | один код для будь-якого типу | `identity<T>`, `Array<T>`, `map` |
| **Спеціальний** (*ad hoc*) | різний код для різних типів | `+`, перевантаження, `typeof` |
| **Приведення** | значення саме стає потрібним типом | `` `${x}` ``, `Number(x)` |

```ts
function last<T>(list: readonly T[]): T | undefined {
  return list.at(-1);
}

function size(value: string): number;
function size(value: readonly unknown[]): number;
function size(value: Map<unknown, unknown> | Set<unknown>): number;
function size(value: string | readonly unknown[] | Map<unknown, unknown> | Set<unknown>): number {
  return typeof value === 'string' || Array.isArray(value) ? value.length : (value as Set<unknown>).size;
}

console.log(last([1, 2, 3]), last(['a', 'b']));
console.log(size('tea'), size([1, 2]), size(new Set([5])));
console.log(1 + 2, '1' + 2, `${[1, 2]}`);
```

```
3 b
3 2 1
3 12 1,2
```

- `last` поводиться **однаково** для всіх типів і нічого про них не знає. Тому їй легко довіряти.
- `size` поводиться по-різному. **Перевантажень** у JavaScript немає: кілька підписів бачить лише TypeScript, тіло одне.

Різниця практична. Параметричний код новий тип підтримує сам. Поліморфізм підтипів просить від нового типу метод. Спеціальний вимагає правити функцію.

## 4. Качка й порожній об'єкт

Поліморфізму потрібен не спільний предок, а спільна **поведінка**:

```js
const consoleSink = { write: (line) => console.log(line) };
const memorySink = { lines: [], write(line) { this.lines.push(line); } };
const nullSink = { write() {} };

const job = (sink) => {
  sink.write('start');
  sink.write('done');
};
job(consoleSink);
job(memorySink);
job(nullSink);
console.log(memorySink.lines);
```

```
start
done
[ 'start', 'done' ]
```

`nullSink` — **порожній об'єкт** (*null object*): виконує договір, нічого не роблячи. Завдяки йому в `job` немає `if (sink)`. Добре, коли «нічого» — справді правильна відповідь. Погано, коли він ховає помилку: порожній платіжний шлюз мовчки «проведе» платіж.

## 5. Протоколи мови: домовитися з самим JavaScript

Мова теж кличе методи, не знаючи ваших класів. Дайте об'єкту потрібний — і він запрацює з вбудованим синтаксисом:

```js
class Playlist {
  #songs;
  constructor(...songs) {
    this.#songs = songs;
  }
  *[Symbol.iterator]() {
    yield* this.#songs;
  }
  [Symbol.toPrimitive](hint) {
    return hint === 'number' ? this.#songs.length : this.#songs.join(', ');
  }
  get [Symbol.toStringTag]() {
    return 'Playlist';
  }
  toJSON() {
    return this.#songs;
  }
}
const list = new Playlist('Intro', 'Outro');
console.log([...list], Array.from(list, (song) => song.length));
console.log(`${list}`, +list, list > 1);
console.log(Object.prototype.toString.call(list), JSON.stringify({ list }));
```

```
[ 'Intro', 'Outro' ] [ 5, 5 ]
Intro, Outro 2 true
[object Playlist] {"list":["Intro","Outro"]}
```

| Метод | Хто викличе |
|---|---|
| `Symbol.iterator` | `for…of`, `...`, `Array.from`, деструктуризація |
| `Symbol.asyncIterator` | `for await…of` |
| `Symbol.toPrimitive`, `valueOf`, `toString` | `+`, `<`, шаблонний рядок |
| `toJSON` | `JSON.stringify` |
| `then` | `await` |
| `Symbol.dispose` | `using` |
| `handleEvent` | `addEventListener` |

Символ замість рядка тут не випадковий: він не зіткнеться з вашим методом `iterator`.

Той самий прийом годиться для **власного** договору, який треба додати чужим типам без конфлікту імен:

```js
const format = Symbol('format');
Date.prototype[format] = function () {
  return this.toISOString().slice(0, 10);
};
class Money {
  constructor(amount) {
    this.amount = amount;
  }
  [format]() {
    return `${(this.amount / 100).toFixed(2)} UAH`;
  }
}
const show = (value) => value[format]?.() ?? String(value);
console.log([new Date(0), new Money(1999), 7].map(show));
console.log(Object.keys(Date.prototype), 'format' in new Date());
delete Date.prototype[format];
```

```
[ '1970-01-01', '19.99 UAH', '7' ]
[] false
```

У власній програмі це терпимо, у бібліотеці міняти чужий прототип не варто навіть символом. Безпечніше — таблиця з наступного розділу.

## 6. Коли метод покласти нікуди: реєстр

Типи чужі або дані прийшли з JSON — методів у них немає. Диспетчеризацію роблять самі:

```ts
type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'list'; items: string[] };

type Renderers = { [K in Block['type']]: (block: Extract<Block, { type: K }>) => string };

const html: Renderers = {
  text: ({ text }) => `<p>${text}</p>`,
  image: ({ src, alt }) => `<img src="${src}" alt="${alt}">`,
  list: ({ items }) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`,
};
const plain: Renderers = {
  text: ({ text }) => text,
  image: ({ alt }) => `[${alt}]`,
  list: ({ items }) => items.map((item) => `- ${item}`).join(' '),
};

const render = (block: Block, renderers: Renderers): string =>
  (renderers[block.type] as (block: Block) => string)(block);

const page: Block[] = [
  { type: 'text', text: 'Hi' },
  { type: 'image', src: 'cat.png', alt: 'cat' },
  { type: 'list', items: ['a', 'b'] },
];
console.log(page.map((block) => render(block, html)).join(''));
console.log(page.map((block) => render(block, plain)).join(' | '));
```

```
<p>Hi</p><img src="cat.png" alt="cat"><ul><li>a</li><li>b</li></ul>
Hi | [cat] | - a - b
```

Тип `Renderers` вимагає по функції на кожен різновид. Додали `video` до `Block` — обидві таблиці підсвітяться червоним.

Якщо таблиця — звичайний об'єкт, а ключ приходить іззовні, стережіться успадкованого: `table['constructor']` існує. Беріть `Map` або `Object.hasOwn`:

```js
const handlers = { save: () => 'saved' };
const unsafe = (action) => handlers[action]?.();
const safe = (action) => (Object.hasOwn(handlers, action) ? handlers[action]() : `unknown: ${action}`);
console.log(unsafe('toString'), '|', safe('toString'), '|', safe('save'));
```

```
[object Object] | unknown: toString | saved
```

## 7. Подвійна диспетчеризація

`a.method(b)` обирає код лише за `a`. А якщо відповідь залежить від **обох**? Камінь і ножиці, зіткнення корабля з астероїдом:

```js
class Ship {
  hit(other) {
    return other.hitByShip(this);
  }
  hitByShip() {
    return 'both ships damaged';
  }
  hitByRock() {
    return 'ship destroyed';
  }
}
class Rock {
  hit(other) {
    return other.hitByRock(this);
  }
  hitByShip() {
    return 'ship destroyed';
  }
  hitByRock() {
    return 'rocks bounce';
  }
}
const things = [new Ship(), new Rock()];
console.log(things.flatMap((a) => things.map((b) => a.hit(b))));

const rules = new Map([
  ['ship+ship', 'both ships damaged'],
  ['rock+ship', 'ship destroyed'],
  ['rock+rock', 'rocks bounce'],
]);
const collide = (a, b) => rules.get([a, b].sort().join('+')) ?? 'nothing';
console.log(collide('ship', 'rock'), '|', collide('rock', 'rock'), '|', collide('ship', 'dust'));
```

```
[
  'both ships damaged',
  'ship destroyed',
  'ship destroyed',
  'rocks bounce'
]
ship destroyed | rocks bounce | nothing
```

Перший виклик обирає за `a`, другий, назад, — за `b`. Працює, але третій вид речей змусить дописати метод у кожен клас. Таблиця пар читається краще, щойно видів більше ніж два-три.

## 8. Відвідувач

Дерево з різних вузлів і багато дій над ним: обчислити, надрукувати, спростити. Якщо кожну дію робити методом, класи вузлів розбухнуть. **Відвідувач** (*visitor*) збирає дію в одне місце:

```js
class Num {
  constructor(value) {
    this.value = value;
  }
  accept(visitor) {
    return visitor.num(this);
  }
}
class Add {
  constructor(left, right) {
    this.left = left;
    this.right = right;
  }
  accept(visitor) {
    return visitor.add(this);
  }
}
class Mul {
  constructor(left, right) {
    this.left = left;
    this.right = right;
  }
  accept(visitor) {
    return visitor.mul(this);
  }
}

const evaluate = {
  num: ({ value }) => value,
  add: ({ left, right }) => left.accept(evaluate) + right.accept(evaluate),
  mul: ({ left, right }) => left.accept(evaluate) * right.accept(evaluate),
};
const print = {
  num: ({ value }) => String(value),
  add: ({ left, right }) => `(${left.accept(print)} + ${right.accept(print)})`,
  mul: ({ left, right }) => `${left.accept(print)} * ${right.accept(print)}`,
};
const tree = new Mul(new Add(new Num(1), new Num(2)), new Num(4));
console.log(tree.accept(print), '=', tree.accept(evaluate));
```

```
(1 + 2) * 4 = 12
```

Це та сама подвійна диспетчеризація: за вузлом і за дією. У TypeScript частіше беруть об'єднання з `switch` або таблицю з розділу 6: та сама користь без `accept`. А відвідувачем в об'єкті користуються Babel та ESLint: ваше правило — об'єкт із методами на кшталт `CallExpression(node)`.

## 9. Методи чи `switch`

| Додаємо | Методи в класах | Об'єднання й функції |
|---|---|---|
| Новий **вид** | один новий клас ✓ | правка кожної функції |
| Нову **дію** | правка кожного класу | одна нова функція ✓ |

Це **проблема виразу** ([02-open-closed.md](../SOLID/02-open-closed.md)). Питання одне: **що ростиме?**

- Способи оплати, плагіни, фігури в редакторі: види ростуть, дій кілька → методи.
- Стани запиту, події, вузли граматики: види сталі, дій багато → об'єднання.

`switch` сам по собі не гріх. Гріх — **той самий** `switch` у п'яти місцях.

## 10. Поліморфізм зобов'язує

Однакова назва ще не робить об'єкти взаємозамінними:

```js
const memory = { save: (user) => ({ ...user, id: 1 }) };
const remote = { save: async (user) => ({ ...user, id: 2 }) };
const register = (store, name) => store.save({ name }).id;
console.log(register(memory, 'Ann'), register(remote, 'Bob'));

const registerAsync = async (store, name) => (await store.save({ name })).id;
console.log(await registerAsync(memory, 'Ann'), await registerAsync(remote, 'Bob'));
```

```
1 undefined
1 2
```

Одна реалізація повертає значення, друга — проміс. Договір має бути один: якщо хоч хтось ходить у мережу, **усі** повертають проміс. Повний перелік того, що мусить збігатися, — в [03-liskov-substitution.md](../SOLID/03-liskov-substitution.md).

Запах поламаного поліморфізму — запитання «а хто ти?» у загальному коді: `if (shape instanceof Circle)`. Іноді це чесно (межа програми, `catch`), та зазвичай означає, що бракує методу.

`instanceof` має ще одну слабкість — він не впізнає «своїх» з іншого вікна чи з другої копії бібліотеки:

```js
import vm from 'node:vm';
const foreign = vm.runInNewContext('[1, 2]');
console.log(foreign instanceof Array, Array.isArray(foreign));

const kind = Symbol.for('app.money');
class MoneyV1 {
  get [kind]() {
    return true;
  }
}
class MoneyV2 {
  get [kind]() {
    return true;
  }
}
const isMoney = (value) => value?.[kind] === true;
console.log(new MoneyV1() instanceof MoneyV2, isMoney(new MoneyV1()), isMoney({}));
```

```
false true
false true false
```

Мітка через `Symbol.for` спільна для всіх копій — так робить, наприклад, React зі своїми елементами.

## 11. Чи дорого це

Виклик через ланцюжок звучить повільно, але рушій запам'ятовує в місці виклику, якої форми об'єкти там бували. Одна форма — майже безкоштовно, кілька — трохи дорожче, багато різних — повільніше. Практичний висновок один: створюйте об'єкти одного виду з **однаковими полями в однаковому порядку**. Решту — лише після вимірювання.

## 12. Кілька способів думати

| Модель | Суть |
|---|---|
| **Пульт** | кнопка «увімкнути» однакова, прилади різні |
| **Наказ без адреси** | «працюйте!», а як саме, кожен знає сам |
| **`switch`, розрізаний на шматки** | кожна гілка живе у своєму класі |
| **Таблиця** | рядки — види, стовпці — дії; клас збирає рядок, функція — стовпець |

Остання модель найкорисніша: і класи, і `switch` заповнюють **ту саму** таблицю.

## 13. Ключовий приклад: вартість доставки — трьома способами

Кур'єр: 50 і ще 10 за кілограм; пошта: 40, від 5 кг — 70; самовивіз: безкоштовно.

```ts
type Parcel = { kg: number };

type Method = 'courier' | 'post' | 'pickup';
const costBySwitch = (method: Method, { kg }: Parcel): number => {
  switch (method) {
    case 'courier': return 50 + 10 * kg;
    case 'post': return kg < 5 ? 40 : 70;
    case 'pickup': return 0;
  }
};

interface Delivery {
  readonly title: string;
  cost(parcel: Parcel): number;
}
class Courier implements Delivery {
  readonly title = 'Courier';
  cost({ kg }: Parcel): number {
    return 50 + 10 * kg;
  }
}
class Post implements Delivery {
  readonly title = 'Post';
  cost({ kg }: Parcel): number {
    return kg < 5 ? 40 : 70;
  }
}
const pickup: Delivery = { title: 'Pickup', cost: () => 0 };

const costs = {
  courier: ({ kg }) => 50 + 10 * kg,
  post: ({ kg }) => (kg < 5 ? 40 : 70),
  pickup: () => 0,
} satisfies Record<Method, (parcel: Parcel) => number>;

const parcel = { kg: 6 };
const cheapestPaid = (options: Delivery[]) =>
  options.filter((option) => option.cost(parcel) > 0).toSorted((a, b) => a.cost(parcel) - b.cost(parcel))[0]?.title;

console.log((['courier', 'post', 'pickup'] as const).map((method) => costBySwitch(method, parcel)));
console.log(cheapestPaid([new Courier(), new Post(), pickup]));
console.log(costs.courier(parcel), costs.post(parcel), costs.pickup());
```

```
[ 110, 70, 0 ]
Post
110 70 0
```

**Спосіб 1 — `switch`** ✓. Усі правила на одному екрані, компілятор пильнує повноту. Доки дія одна, це найпростіше.

**Спосіб 2 — об'єкти** ✓. Виграють, коли до ціни додаються назва, строк, відстеження: усе про кур'єра лежить разом, а нову доставку можна підключити ззовні. Зверніть увагу, що `pickup` — об'єкт без класу.

**Спосіб 3 — таблиця функцій** ✓. Поліморфізм без об'єктів: дані з JSON дають ключ, ключ дає функцію.

**Урок:** усі три записують ту саму таблицю «вид × дія». Одна дія — `switch` або таблиця. Кілька дій на вид — об'єкти.

## Передбачте

1. Масив `[1, '2', { toString: () => '3' }]` і `join('+')`. Скільки видів поліморфізму тут працює? 2. У класі є `toString`, але немає `valueOf`. Що дасть `obj + 1`? 3. Батьківський метод кличе `this.step()`, нащадок `step` перевизначив. Чия версія спрацює?

*Міркування:* 1 — щонайменше два: `join` однаковий для будь-яких елементів, а кожен елемент стає рядком по-своєму. Вийде `1+2+3`. 2 — успадкований `valueOf` повертає сам об'єкт, тоді беруть `toString`, і виходить склеєний рядок. 3 — нащадка, бо `this` — його екземпляр.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `if (x instanceof …)` у кожній функції | метод або одна таблиця |
| Одні реалізації синхронні, інші — ні | усі повертають проміс |
| `table[key]` із зовнішнім ключем | `Map` або `Object.hasOwn` |
| Порожній об'єкт, що ховає збій | явна помилка |
| Ієрархія заради одного `switch` | лишити `switch` |
| Чекати перевантажень від JavaScript | одна функція з перевіркою або різні назви |
| `instanceof` між вікнами чи копіями пакета | `Array.isArray`, мітка |

## Коротко

- Поліморфізм: один виклик, а код обирає сам об'єкт під час виконання.
- Спільний предок не потрібен, потрібен спільний договір.
- Роди: підтипів, параметричний, спеціальний, приведення.
- Протоколи мови (`Symbol.iterator`, `toJSON`, `then`) — той самий поліморфізм, де кличе сама мова.
- Методи легше розширювати видами, функції — діями.
- Однакові назви мало що варті без однакової поведінки.

---

## Задачі для закріплення

Задач: 32, від простих до складних. Спершу дайте відповідь, потім запустіть у Node.js 24. Зберігайте код у файл `.cjs`: у модулях діє строгий режим, і кілька відповідей були б іншими.

### Рівень 1. Основи

**1.** Один виклик, три відповіді.

```js
class A { say() { return 'a'; } } class B extends A { say() { return 'b'; } }
console.log([new A(), new B(), { say: () => 'c' }].map((x) => x.say()));
```

**2.** Чия версія `step`?

```js
class A { run() { return this.step(); } step() { return 'A'; } }
class B extends A { step() { return 'B'; } }
console.log(new B().run());
```

**3.** Рід поліморфізму: `const first = (list) => list[0]`.

**4.** Рід поліморфізму: `1 + 2` і `'1' + 2`.

```js
console.log(1 + 2, '1' + 2);
```

**5.** Рід поліморфізму: `cart.map((item) => item.label())`.

**6.** Чи є в JavaScript перевантаження методів?

```js
class A { f(a) { return 'one'; } f(a, b) { return 'two'; } }
console.log(new A().f(1));
```

### Рівень 2. Протоколи

**7.** Об'єкт, який можна обійти.

```js
const range = { from: 1, to: 4, *[Symbol.iterator]() { for (let i = this.from; i <= this.to; i++) yield i; } };
console.log([...range], Math.max(...range));
```

**8.** Різні відповіді для числа й рядка.

```js
const temp = { [Symbol.toPrimitive]: (hint) => (hint === 'string' ? '20 °C' : 20) };
console.log(`${temp}`, temp + 1, temp > 15);
```

**9.** `toString` без `valueOf`.

```js
class Tag { toString() { return 'tag'; } }
console.log(new Tag() + 1, `${new Tag()}`);
```

**10.** Сортування об'єктів із `valueOf`.

```js
class Level { constructor(n) { this.n = n; } valueOf() { return this.n; } }
console.log([new Level(10), new Level(9)].sort((a, b) => a - b).map((x) => x.n), new Level(1) < new Level(2), new Level(1) === new Level(1));
```

**11.** `toJSON`.

```js
class User { constructor(name, password) { this.name = name; this.password = password; } toJSON() { return { name: this.name }; } }
console.log(JSON.stringify([new User('Ann', 'x')]));
```

**12.** `await` кличе `then`.

```js
const lazy = { then: (resolve) => resolve('ready') };
(async () => console.log(await lazy))();
```

**13.** `handleEvent`.

```js
const target = new EventTarget();
target.addEventListener('ping', { name: 'listener', handleEvent(e) { console.log(this.name, e.type); } });
target.dispatchEvent(new Event('ping'));
```

**14.** Свій `instanceof`.

```js
class Even { static [Symbol.hasInstance](n) { return Number.isInteger(n) && n % 2 === 0; } }
console.log(4 instanceof Even, 3 instanceof Even);
```

### Рівень 3. Диспетчеризація

**15.** Замініть `switch` таблицею.

```js
const ops = new Map([['add', (a, b) => a + b], ['mul', (a, b) => a * b]]);
const calc = (op, a, b) => { const f = ops.get(op); if (!f) throw new Error(`Unknown op: ${op}`); return f(a, b); };
console.log(calc('add', 3, 4), calc('mul', 3, 4));
try { calc('toString', 1, 2); } catch (e) { console.log(e.message); }
```

**16.** Чим небезпечний звичайний об'єкт як таблиця?

```js
const table = { a: 1 };
console.log(typeof table['constructor'], Object.hasOwn(table, 'constructor'));
```

**17.** Диспетчеризація за типом значення.

```js
const show = (v) => ({ number: (n) => `num ${n}`, string: (s) => `str ${s}`, boolean: (b) => (b ? 'yes' : 'no') }[typeof v]?.(v) ?? 'other');
console.log([1, 'a', true, null].map(show));
```

**18.** Камінь, ножиці, папір таблицею.

```js
const beats = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const play = (a, b) => (a === b ? 'draw' : beats[a] === b ? 'first' : 'second');
console.log(play('rock', 'scissors'), play('rock', 'paper'), play('rock', 'rock'));
```

**19.** Реєстр, який шукає обробник уздовж ланцюжка класів.

```js
const handlers = new Map();
const handle = (value) => { for (let p = Object.getPrototypeOf(value); p; p = Object.getPrototypeOf(p)) { const f = handlers.get(p.constructor); if (f) return f(value); } return 'none'; };
class A {} class B extends A {}
handlers.set(A, () => 'for A');
handlers.set(Array, (a) => `array ${a.length}`);
console.log(handle(new B()), handle([1, 2]), handle({}));
```

**20.** Порожній об'єкт замість `if`.

```js
const noDiscount = { apply: (sum) => sum };
const percent = (p) => ({ apply: (sum) => sum * (1 - p / 100) });
const pay = (sum, discount = noDiscount) => discount.apply(sum);
console.log(pay(200), pay(200, percent(10)));
```

### Рівень 4. Напишіть

**21.** Дерево тек: розмір файла й теки одним методом.

```js
class File { constructor(size) { this.size = size; } total() { return this.size; } }
class Folder { constructor(...items) { this.items = items; } total() { return this.items.reduce((s, x) => s + x.total(), 0); } }
console.log(new Folder(new File(10), new Folder(new File(5), new File(1)), new Folder()).total());
```

**22.** Вираз: обчислення методами.

```js
const num = (n) => ({ eval: () => n });
const add = (a, b) => ({ eval: () => a.eval() + b.eval() });
const mul = (a, b) => ({ eval: () => a.eval() * b.eval() });
console.log(mul(add(num(1), num(2)), num(4)).eval());
```

**23.** Той самий вираз даними й функцією.

```js
const evaluate = (e) => ({ num: () => e.value, add: () => evaluate(e.a) + evaluate(e.b), mul: () => evaluate(e.a) * evaluate(e.b) }[e.type]());
const n = (value) => ({ type: 'num', value });
console.log(evaluate({ type: 'mul', a: { type: 'add', a: n(1), b: n(2) }, b: n(4) }));
```

**24.** Глибина того самого дерева — нова дія, вузли не чіпаємо.

```js
const depth = (e) => (e.type === 'num' ? 1 : 1 + Math.max(depth(e.a), depth(e.b)));
const n = (value) => ({ type: 'num', value });
console.log(depth({ type: 'mul', a: { type: 'add', a: n(1), b: n(2) }, b: n(4) }));
```

**25.** `equals` для різних фігур.

```js
class Circle { constructor(r) { this.r = r; } equals(o) { return o instanceof Circle && o.r === this.r; } }
class Square { constructor(a) { this.a = a; } equals(o) { return o instanceof Square && o.a === this.a; } }
console.log(new Circle(1).equals(new Circle(1)), new Circle(1).equals(new Square(1)));
```

**26.** Команди зі скасуванням.

```js
const append = (text) => ({ run: (s) => s + text, undo: (s) => s.slice(0, s.length - text.length) });
const upper = () => { let before; return { run: (s) => { before = s; return s.toUpperCase(); }, undo: () => before }; };
let text = 'a';
const done = [];
for (const c of [append('bc'), upper()]) { text = c.run(text); done.push(c); }
const full = text;
while (done.length) text = done.pop().undo(text);
console.log(full, text);
```

### Рівень 5. Судження

**27.** Види фігур додають щомісяця, дій дві. Класи чи об'єднання?

**28.** Стани запиту сталі, а функцій над ними десяток.

**29.** У проєкті є рівно один `switch` на три гілки. Переписати на класи?

**30.** Одне сховище синхронне, друге — ні. Як вирівняти?

**31.** Чому `Array.isArray`, а не `instanceof Array`?

**32.** Порожній об'єкт для платіжного шлюзу в робочій системі?

### Відповіді

1. `[ 'a', 'b', 'c' ]`.
2. `B` — `this` — екземпляр `B`
3. Параметричний: код однаковий для елементів будь-якого типу.
4. `3 12` — спеціальний: той самий знак, різна дія
5. Два відразу: `map` параметричний, `label` — підтипів.
6. `two` — немає: друге оголошення замінило перше
7. `[ 1, 2, 3, 4 ] 4`.
8. `20 °C 21 true`.
9. `tag1 tag`.
10. `[ 9, 10 ] true false` — `<` кличе `valueOf`, `===` порівнює тотожність
11. `[{"name":"Ann"}]`.
12. `ready`.
13. `listener ping`.
14. `true false`.
15. `7 12; Unknown op: toString`.
16. `function false` — знайдено успадковане
17. `[ 'num 1', 'str a', 'yes', 'other' ]`.
18. `first second draw`.
19. `for A array 2 none`.
20. `200 180`.
21. `16` — патерн «компонувальник»
22. `12`.
23. `12`.
24. `3`.
25. `true false`.
26. `ABC a`.
27. Класи або об'єкти з методами: новий вид — одне нове місце.
28. Об'єднання й функції: нова дія — одна нова функція, а компілятор пильнує повноту.
29. Ні. Користь з'являється, коли той самий перелік повторюють у кількох місцях або додають види.
30. Договір робимо асинхронним для всіх; синхронна реалізація просто стає `async`.
31. Масив з іншого вікна чи контексту має інший `Array.prototype`; `Array.isArray` дивиться на справжню природу об'єкта.
32. Ні: він мовчки вдаватиме успіх. Відсутність шлюзу має бути гучною помилкою; порожній доречний для журналу чи аналітики.
