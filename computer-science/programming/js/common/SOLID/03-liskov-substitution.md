# L — підстановка Лісков

Ви замовили таксі. Приїхала інша модель — байдуже: сіли й поїхали. А тепер приїхав мотоцикл. Формально це «транспортний засіб», але з двома валізами ви не поїдете. **Принцип підстановки Лісков** (*Liskov Substitution Principle*, LSP) — про обіцянки: замінник мусить виконати **всі**, на які розраховує той, хто ним користується.

Пов'язані нотатки: [[SOLID — зміст]], [02-open-closed.md](02-open-closed.md), [04-interface-segregation.md](04-interface-segregation.md), [04-inheritance.md](../OOP/04-inheritance.md).

---

## 1. Що насправді сказано

> Якщо `S` — підтип `T`, то об'єкти `T` можна замінити об'єктами `S`, і програма лишиться **правильною**.

Барбара Лісков сформулювала ідею 1987 року, а 1994-го разом із Джаннетт Вінг описала точно. Ключове слово — **правильною**. Не «скомпілюється», не «не впаде», а «робитиме те, на що розраховували».

**Підтип — це поведінка, а не слово `extends`.** Принцип стосується однаково:

- нащадка класу;
- реалізації інтерфейсу;
- функції, переданої як колбек;
- нової версії бібліотеки чи API;
- підробки в тестах.

## 2. Квадрат і прямокутник

У геометрії квадрат є прямокутником. А в коді?

```ts
class Rectangle {
  width = 0;
  height = 0;
  setWidth(value: number) {
    this.width = value;
  }
  setHeight(value: number) {
    this.height = value;
  }
  area() {
    return this.width * this.height;
  }
}
class Square extends Rectangle {
  override setWidth(value: number) {
    this.width = this.height = value;
  }
  override setHeight(value: number) {
    this.width = this.height = value;
  }
}

const stretch = (shape: Rectangle) => {
  shape.setWidth(5);
  shape.setHeight(4);
  return shape.area();
};
console.log(stretch(new Rectangle()), stretch(new Square()));
```

```
20 16
```

Типи збігаються ідеально, компілятор задоволений, а результат хибний. Прямокутник обіцяв: «**ширину змінюю, висоту не чіпаю**». Квадрат не може цього виконати.

Геометрія не винна. Математичний прямокутник **не змінюється**. Приберіть зміни — і суперечність зникне:

```ts
class Rectangle {
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  withWidth(width: number): Rectangle {
    return new Rectangle(width, this.height);
  }
  area() {
    return this.width * this.height;
  }
}
class Square extends Rectangle {
  constructor(side: number) {
    super(side, side);
  }
}

const stretched = new Square(4).withWidth(5);
console.log(stretched.area(), stretched instanceof Square);
```

```
20 false
```

Розтягнутий квадрат чесно став прямокутником. **Незмінність знімає більшість порушень LSP.**

## 3. Договір: п'ять правил

| Правило | Замінник **не** може | Просто |
|---|---|---|
| **Передумови** | вимагати більше | приймай усе, що приймав батько |
| **Післяумови** | обіцяти менше | віддай не гірше, ніж обіцяв батько |
| **Інваріанти** | ламати те, що завжди правда | баланс не від'ємний — і в нащадка теж |
| **Історія** | змінювати те, що батько не змінював | незмінне лишається незмінним |
| **Винятки** | кидати нові види | хто ловив батькові, не готовий до твоїх |

Коротка формула: **вимагай не більше, давай не менше**.

```ts
interface Discount {
  apply(sum: number): number;
}
const tenPercent: Discount = { apply: (sum) => sum * 0.9 };
const picky: Discount = {
  apply(sum) {
    if (sum < 100) throw new RangeError('too small');
    return sum * 0.8;
  },
};
const generous: Discount = { apply: (sum) => sum - 50 };

const checkout = (sum: number, discount: Discount) => `pay ${discount.apply(sum)}`;
for (const discount of [tenPercent, picky, generous]) {
  try {
    console.log(checkout(30, discount));
  } catch (error) {
    console.log((error as Error).name);
  }
}
```

```
pay 27
RangeError
pay -20
```

`picky` посилив передумову, `generous` послабив післяумову: магазин доплатить покупцеві 20. Тип `number` про це мовчить, бо договір ширший за типи. Його записують словами й перевіряють тестами.

**Історія.** Підтип додає `move()` до точки, яку всі вважали незмінною. Хтось поклав точку ключем у кеш — і кеш бреше.

## 4. Що перевірить TypeScript, а що ні

Параметри й результат змінюються в **протилежні** боки:

- **Результат** може бути **вужчим**: обіцяли тварину, дали собаку. Це **коваріантність**.
- **Параметр** може бути **ширшим**: просили вміти годувати собак, а вміє будь-яких тварин. Це **контраваріантність**.

```ts
type Animal = { name: string };
type Dog = Animal & { bark(): string };

type MakeAnimal = () => Animal;
type FeedDog = (dog: Dog) => string;

const makeDog = (): Dog => ({ name: 'Rex', bark: () => 'woof' });
const feedAnyone = (animal: Animal) => `${animal.name} is fed`;

const make: MakeAnimal = makeDog;
const feed: FeedDog = feedAnyone;
console.log(make().name, '|', feed(makeDog()));
```

```
Rex | Rex is fed
```

Зворотне — помилка, і це добре:

```ts
type Animal = { name: string };
type Dog = Animal & { bark(): string };

const feedDog = (dog: Dog) => dog.bark();
const feed: (animal: Animal) => string = feedDog;
```

```
Type '(dog: Dog) => string' is not assignable to type '(animal: Animal) => string'.
```

Але в TypeScript є **три діри**, крізь які порушення проходить мовчки:

```ts
type Animal = { name: string };
type Dog = Animal & { bark(): string };

interface Shelter {
  accept(animal: Animal): string;
}
const dogShelter: Shelter = { accept: (dog: Dog) => dog.bark() };

const dogs: Dog[] = [{ name: 'Rex', bark: () => 'woof' }];
const animals: Animal[] = dogs;
animals.push({ name: 'Tom' });

type Point = { readonly x: number };
const fixed: Point = { x: 1 };
const loose: { x: number } = fixed;
loose.x = 2;

for (const attempt of [() => dogShelter.accept({ name: 'Tom' }), () => dogs[1].bark(), () => fixed.x]) {
  try {
    console.log(attempt());
  } catch (error) {
    console.log((error as Error).message);
  }
}
```

```
dog.bark is not a function
dogs[1].bark is not a function
2
```

1. **Метод** `accept(animal)` перевіряють поблажливо. Запис **властивістю** — `accept: (animal: Animal) => string` — перевіряється суворо (за ввімкненого `strict`). Тому в інтерфейсах надійніша друга форма.
2. **Масив** собак можна видати за масив тварин і покласти туди кота. Якщо функція лише читає, просіть `readonly Animal[]`.
3. **`readonly`-властивість** об'єкта губиться під час присвоєння.

## 5. Порушення, які трапляються щодня

### 5.1. «Не підтримується»

```ts
interface Storage {
  read(key: string): string | undefined;
  write(key: string, value: string): void;
}
const fromUrl: Storage = {
  read: (key) => new URLSearchParams('lang=uk').get(key) ?? undefined,
  write() {
    throw new Error('not supported');
  },
};
console.log(fromUrl.read('lang'));
```

```
uk
```

Обіцяв те, чого не вміє. Ліки — менша обіцянка: окремий `Reader` ([04-interface-segregation.md](04-interface-segregation.md)). Так само з пінгвіном: `Bird` не повинен обіцяти `fly()`.

### 5.2. Успадкувати заради коду

```ts
class Stack<T> extends Array<T> {
  peek() {
    return this.at(-1);
  }
}
const stack = new Stack<number>();
stack.push(1, 2, 3);
stack.splice(0, 1);
stack[10] = 99;
console.log(stack.length, stack.peek());
```

```
11 99
```

Стек, у якого можна вийняти **нижню** тарілку й поставити одинадцяту в повітрі. Стек **не є** масивом, він ним **користується**. Тут потрібна композиція:

```ts
class Stack<T> {
  #items: T[] = [];
  push(item: T) {
    this.#items.push(item);
  }
  pop(): T | undefined {
    return this.#items.pop();
  }
  get size() {
    return this.#items.length;
  }
}
const stack = new Stack<number>();
stack.push(1);
stack.push(2);
console.log(stack.pop(), stack.size, 'splice' in stack);
```

```
2 1 false
```

### 5.3. Тихі відмінності

- Одна реалізація повертає `null`, інша `undefined`, третя кидає — «якщо не знайдено».
- Одна сортує результат, інша ні, а сторінка розраховує на порядок.
- Кеш віддає **той самий** об'єкт, а база — щоразу новий. Хтось змінив отримане й зіпсував кеш.
- Одна відповідає інколи синхронно, інколи ні ([callbacks.md](../callbacks/callbacks.md), розділ 8).
- Підробка в тесті приймає те, що справжній сервіс відкине: тести зелені, а програма ні.

### 5.4. Перевірка типу в загальному коді

`if (shape instanceof Square)` усередині функції для **будь-яких** фігур — слід порушення: хтось поводиться не як усі, і його обходять. Далі ламається й OCP: кожен новий «особливий» вимагає правки тут.

Перевіряти **варіант об'єднання** (`shape.kind`) — інша річ: там варіанти відкрито заявлено різними.

## 6. Договір як тест

Один набір перевірок запускають для **кожної** реалізації:

```ts
interface Repository {
  save(id: string, value: object): void;
  find(id: string): object | undefined;
}

const inMap = (): Repository => {
  const map = new Map<string, object>();
  return { save: (id, value) => { map.set(id, structuredClone(value)); }, find: (id) => structuredClone(map.get(id)) };
};
const inObject = (): Repository => {
  const data: Record<string, object> = {};
  return { save: (id, value) => { data[id] = value; }, find: (id) => data[id] };
};

const contract: Record<string, (repo: Repository) => boolean> = {
  'returns what was saved': (repo) => {
    repo.save('a', { n: 1 });
    return JSON.stringify(repo.find('a')) === '{"n":1}';
  },
  'unknown id gives undefined': (repo) => repo.find('constructor') === undefined,
  'later changes do not leak in': (repo) => {
    const value = { n: 1 };
    repo.save('a', value);
    value.n = 2;
    return JSON.stringify(repo.find('a')) === '{"n":1}';
  },
};

for (const create of [inMap, inObject]) {
  for (const [name, check] of Object.entries(contract)) {
    console.log(create.name.padEnd(9), check(create()) ? 'ok  ' : 'FAIL', name);
  }
}
```

```
inMap     ok   returns what was saved
inMap     ok   unknown id gives undefined
inMap     ok   later changes do not leak in
inObject  ok   returns what was saved
inObject  FAIL unknown id gives undefined
inObject  FAIL later changes do not leak in
```

Обидві відповідають інтерфейсу, а договору — лише одна. Такі **тести договору** проганяйте і для справжньої бази, і для підробки: тоді підробці можна вірити.

## 7. Як виправляти

1. **Менше обіцяти.** Прибрати з базового типу те, що виконає не кожен.
2. **Прибрати зміни.** Незмінні об'єкти майже не мають історії, яку можна порушити.
3. **Композиція замість `extends`.** «Є різновидом» чи «користується»?
4. **Сказати правду типом.** Якщо зберегти може не вдатися, хай `write` повертає результат `{ ok: false, reason }`. Тоді відмова — частина договору, а не сюрприз.
5. **Записати договір** словами й тестом.

## 8. Кілька способів думати

| Модель | Питання |
|---|---|
| **Таксі** | чи помітить пасажир заміну? |
| **Угода** | вимагаю не більше, даю не менше? |
| **Сліпий тест** | чи пройде замінник тести оригіналу? |
| **Батькове слово** | що обіцяв батько — і чи всі діти дотримають? |

## 9. Ключовий приклад: сховище з обмеженим місцем — трьома способами

`write` у звичайному сховищі працює завжди. Тепер потрібне сховище на два записи.

```ts
interface Store {
  write: (key: string, value: string) => void;
  read: (key: string) => string | undefined;
}
const createStore = (map = new Map<string, string>()): Store => ({
  write: (key, value) => { map.set(key, value); },
  read: (key) => map.get(key),
});

const throwing = (limit: number): Store => {
  const map = new Map<string, string>();
  const inner = createStore(map);
  return { ...inner, write: (key, value) => {
    if (!map.has(key) && map.size === limit) throw new Error('full');
    inner.write(key, value);
  } };
};

type Outcome = { ok: true } | { ok: false; reason: 'full' };
interface HonestStore {
  write: (key: string, value: string) => Outcome;
  read: (key: string) => string | undefined;
}
const honest = (limit: number): HonestStore => {
  const map = new Map<string, string>();
  return { read: (key) => map.get(key), write: (key, value) => {
    if (!map.has(key) && map.size === limit) return { ok: false, reason: 'full' };
    map.set(key, value);
    return { ok: true };
  } };
};

interface Cache {
  put: (key: string, value: string) => void;
  get: (key: string) => string | undefined;
}
const evicting = (limit: number): Cache => {
  const map = new Map<string, string>();
  return { get: (key) => map.get(key), put: (key, value) => {
    map.delete(key);
    if (map.size === limit) map.delete(map.keys().next().value!);
    map.set(key, value);
  } };
};

const fill = (store: Store) => {
  for (const key of ['a', 'b', 'c']) store.write(key, key);
  return 'filled';
};
console.log(fill(createStore()));
try {
  fill(throwing(2));
} catch (error) {
  console.log('surprise:', (error as Error).message);
}
const store = honest(2);
console.log(['a', 'b', 'c'].map((key) => store.write(key, key).ok));
const cache = evicting(2);
for (const key of ['a', 'b', 'c']) cache.put(key, key);
console.log(cache.get('a'), cache.get('c'));
```

```
filled
surprise: full
[ true, true, false ]
undefined c
```

**Спосіб 1 — кинути виняток** ✗. Тип той самий, договір порушено: `fill` до такого не готовий.

**Спосіб 2 — чесний договір** ✓. Можливість відмови видно в типі, і кожен мусить її врахувати.

**Спосіб 3 — інша річ з іншим ім'ям** ✓. Кеш від початку обіцяє: «можу забути». Витіснення — не порушення, а суть.

**Урок:** замінник не може стати слабшим мовчки. Або зміцніть реалізацію, або **послабте обіцянку** й назвіть її своїм іменем.

## Передбачте

1. `class ReadonlyList extends Array` із методом `push`, що кидає виняток, — добре? 2. Замінник приймає ще й `null`, якого батько не приймав. Порушення? 3. Нова версія функції стала повертати `Promise<number>` замість `number`. Чи це LSP?

*Міркування:* 1 — ні: `Array` обіцяє, що `push` працює. 2 — ні, вимагати **менше** можна. 3 — так: ті, хто додавав результат до числа, зламаються; версії теж мають бути замінними.

## Типові помилки

| Помилка | Правильно |
|---|---|
| «Компілюється — отже, підтип» | договір ширший за типи |
| `extends` заради чужих методів | композиція |
| `throw new Error('not supported')` | менший інтерфейс |
| Порожній метод замість дії | не обіцяти цієї дії |
| `instanceof` у загальному коді | поліморфізм або чесне об'єднання |
| Метод у інтерфейсі `f(x: T): R` | властивість `f: (x: T) => R` |
| Підробка поблажливіша за справжнє | спільні тести договору |

## Коротко

- Замінник має зберегти **правильність**, а не лише сигнатури.
- Вимагай не більше, давай не менше, не ламай інваріантів, не змінюй незмінного, не дивуй винятками.
- Параметри — ширші, результат — вужчий.
- TypeScript пропускає порушення через методи, масиви й `readonly`-властивості.
- Незмінність і композиція знімають більшість проблем.
- Один набір тестів — для всіх реалізацій.

---

## Задачі для закріплення

20 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Код задач — звичайний JavaScript для Node.js 24.

### Рівень 1. Основи

**1.** Сформулюйте LSP одним реченням.

**2.** Покажіть, як квадрат ламає очікування.

```js
class R { constructor(w, h) { this.w = w; this.h = h; } setW(w) { this.w = w; } setH(h) { this.h = h; } area() { return this.w * this.h; } }
class S extends R { setW(w) { this.w = this.h = w; } setH(h) { this.w = this.h = h; } }
const grow = (r) => { r.setW(5); r.setH(2); return r.area(); };
console.log(grow(new R(1, 1)), grow(new S(1, 1)));
```

**3.** Пінгвін: чому `Bird` не повинен мати `fly()`?

**4.** Замінник повернув рядок замість числа.

```js
const sum = (source) => source.size() + 1;
console.log(sum({ size: () => 3 }), sum({ size: () => '3' }));
```

**5.** Чи стосується LSP колбеків?

### Рівень 2. Яке правило порушено?

**6.** Батько приймав будь-яке число, нащадок — лише додатні.

**7.** Батько обіцяв відсортований список, нащадок віддає як є.

**8.** Рахунок із балансом «не менше нуля» дістав нащадка, що дозволяє мінус.

**9.** Незмінна дата дістала нащадка з `setYear`.

**10.** `find` у всіх повертає `undefined`, а в одного кидає.

### Рівень 3. Варіантність

**11.** Чи можна передати функцію для тварин туди, де чекають функцію для собак?

**12.** А функцію, що повертає тварину, туди, де чекають собаку?

**13.** Чому функція, що лише читає, має просити `readonly Animal[]`?

**14.** Яка форма в інтерфейсі перевіряється суворіше: `f(x: T): R` чи `f: (x: T) => R`?

**15.** Що дає `extends Array`?

```js
class Stack extends Array {}
const s = Stack.of(1, 2, 3);
s.shift();
console.log(s[0], s.map((x) => x) instanceof Stack);
```

### Рівень 4. Виправте

**16.** Список лише для читання без успадкування.

```js
class ReadOnlyList { #items; constructor(items) { this.#items = [...items]; } at(i) { return this.#items.at(i); } get size() { return this.#items.length; } }
const list = new ReadOnlyList([1, 2, 3]);
console.log(list.at(-1), list.size, 'push' in list);
```

**17.** Обмежений стек із чесним результатом.

```js
const createStack = (limit) => { const items = []; return { push: (x) => items.length < limit && Boolean(items.push(x)), pop: () => items.pop() }; };
const s = createStack(2);
console.log(s.push('a'), s.push('b'), s.push('c'), s.pop());
```

**18.** Один тест для всіх реалізацій.

```js
const contract = (create) => { const s = create(); s.add('x'); s.add('x'); return s.size === 1; };
console.log([() => new Set(), () => { const a = []; return { add: (x) => a.push(x), get size() { return a.length; } }; }].map(contract));
```

**19.** `if (user instanceof Admin)` у загальній функції показу імені. Що зробити?

**20.** Тести з підробкою зелені, а зі справжньою базою ні. Як запобігти?

### Відповіді

1. Замінник підтипу не повинен зламати правильність програми, написаної для базового типу.
2. `10 4`.
3. Не кожен птах виконає обіцянку. Політ — окрема здатність.
4. `4 31` — післяумову порушено, додавання стало склеюванням
5. Так. Функція, передана в `sort`, мусить виконати договір порівнювача, інакше порядок невизначений.
6. Посилено передумову.
7. Послаблено післяумову.
8. Порушено інваріант. Або базовий тип не повинен обіцяти «не менше нуля».
9. Порушено правило історії: незмінне стало змінним.
10. Новий виняток, до якого ніхто не готовий.
11. Так: вона приймає більше, ніж потрібно. Параметри контраваріантні.
12. Ні: у тварини може не бути `bark`. Результат має бути таким самим або вужчим.
13. Так вона обіцяє не додавати чужих елементів, і масив собак можна передати безпечно.
14. Друга, за ввімкненого `strict`. Параметри методів TypeScript порівнює поблажливо.
15. `2 true` — чужі методи ламають порядок стека, а `map` ще й творить новий «стек»
16. `3 3 false`.
17. `true true false b` — відмова — частина договору
18. `[ true, false ]` — друга не виконує обіцянки «без повторів»
19. Дати кожному видові власний спосіб повернути підпис або зберігати роль як дані. Загальна функція не повинна знати про винятки.
20. Запускати один набір тестів договору і для підробки, і для бази.
