# ООП: абстракція

Щоб вести машину, треба знати кермо й педалі, а не порядок запалювання циліндрів. Пересіли на електромобіль — двигуна вже немає, а кермо й педалі ті самі. **Абстракція** — це вибір того, що про річ варто знати, і дозвіл забути решту.

Пов'язані нотатки: [[ООП — зміст]], [02-encapsulation.md](02-encapsulation.md), [05-polymorphism.md](05-polymorphism.md), [interface-vs-type.md](../../typescript/interface-vs-type.md), [04-interface-segregation.md](../SOLID/04-interface-segregation.md), [05-dependency-inversion.md](../SOLID/05-dependency-inversion.md).

---

## 1. Дві половини одного

| | Абстракція | Інкапсуляція |
|---|---|---|
| Питання | **що** показати? | **як** не дати зламати решту? |
| Результат | зрозумілий набір дій | зачинені двері |
| Приклад | «рахунок уміє `deposit` і `withdraw`» | `#balance` |

Можна мати одне без другого. Клас із приватними полями й тридцятьма незрозумілими методами інкапсульовано, але абстракції в ньому немає. А домовленість «ці поля не чіпаємо» — абстракція без замка.

**Абстракція — не «розмито», а «точно про головне».** `area()` не каже, як рахували, але обіцяє цілком точну річ: число, площу в квадратних одиницях.

## 2. Ви вже живете в абстракціях

| Шар | Що видно | Що забуто |
|---|---|---|
| `array.sort()` | «впорядкуй» | злиття, буфери |
| `fetch(url)` | «принеси» | DNS, TCP, TLS, повтори пакетів |
| Файл | ім'я й байти | блоки диска |
| Число | `+` | біти й перенесення |

Кожен шар говорить своєю мовою. Коли в одному рядку змішано дві, читати важко:

```js
const users = [{ name: 'Ann', visits: 12 }, { name: 'Bob', visits: 3 }];

const mixed = (list) => {
  let html = '<ul>';
  for (let i = 0; i < list.length; i++) if (list[i].visits > 10) html += `<li>${list[i].name}</li>`;
  return `${html}</ul>`;
};

const isRegular = (user) => user.visits > 10;
const toItem = (user) => `<li>${user.name}</li>`;
const toList = (items) => `<ul>${items.join('')}</ul>`;
const regulars = (list) => toList(list.filter(isRegular).map(toItem));

console.log(mixed(users) === regulars(users), regulars(users));
```

```
true <ul><li>Ann</li></ul>
```

**Один рівень на функцію:** `regulars` каже «відбери постійних, зроби пункти, збери список». Як саме виглядає пункт — рівнем нижче, і читати це не обов'язково.

## 3. Договір: інтерфейс

У TypeScript набір умінь записують інтерфейсом:

```ts
interface Shape {
  area(): number;
  perimeter(): number;
}

class Circle implements Shape {
  readonly radius: number;
  constructor(radius: number) {
    this.radius = radius;
  }
  area(): number {
    return Math.PI * this.radius ** 2;
  }
  perimeter(): number {
    return 2 * Math.PI * this.radius;
  }
}

class Rectangle implements Shape {
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  area(): number {
    return this.width * this.height;
  }
  perimeter(): number {
    return 2 * (this.width + this.height);
  }
}

const totalArea = (shapes: readonly Shape[]): number => shapes.reduce((sum, shape) => sum + shape.area(), 0);

const tile = { area: () => 9, perimeter: () => 12 };
console.log(totalArea([new Circle(5), new Rectangle(4, 6)]).toFixed(2), totalArea([tile, new Rectangle(4, 6)]));
```

```
102.54 33
```

`totalArea` не знає, які фігури існують. Завтра з'явиться трикутник, і вона запрацює без правок.

`tile` — простий об'єкт без жодного `implements`, і він підходить. TypeScript дивиться на **форму**, а не на родовід: це **структурна типізація**. Тож `implements` потрібен не для того, щоб клас підійшов, а щоб помилку показало **в самому класі**:

```ts
interface Shape {
  area(): number;
  perimeter(): number;
}
class Triangle implements Shape {
  area(): number {
    return 0;
  }
}
```

Компілятор: `Class 'Triangle' incorrectly implements interface 'Shape'. Property 'perimeter' is missing`.

### 3.1. Договір у чистому JavaScript

Перевірки форми немає, є лише домовленість: **якщо крякає, то качка** (*duck typing*). Коли об'єкт приходить іззовні (плагін, налаштування), форму перевіряють на вході:

```js
const requireMethods = (object, ...names) => {
  const missing = names.filter((name) => typeof object?.[name] !== 'function');
  if (missing.length) throw new TypeError(`Missing methods: ${missing.join(', ')}`);
  return object;
};

const createLogger = (sink) => {
  const { write } = requireMethods(sink, 'write');
  return { info: (text) => write.call(sink, `[info] ${text}`) };
};

createLogger({ write: (line) => console.log(line) }).info('ready');
try {
  createLogger({ print() {} });
} catch (error) {
  console.log(error.message);
}
```

```
[info] ready
Missing methods: write
```

Помилка з'являється там, де об'єкт **передали**, а не через годину, коли його вперше використали.

## 4. Договір — це більше, ніж назви методів

Інтерфейс каже «є метод `pop`». Він не каже, **що** той повертає. Повний договір має ще три частини:

- **передумова** — що має забезпечити той, хто кличе;
- **післяумова** — що гарантує метод;
- **закони** — як операції пов'язані між собою.

Тип, описаний лише операціями й законами, без жодного слова про будову, зветься **абстрактним типом даних** (*abstract data type*, ADT). Черга:

| Закон | Словами |
|---|---|
| `new Queue().size === 0` | нова порожня |
| `enqueue(x)` збільшує `size` на 1 | додане не губиться |
| `dequeue()` віддає найдавніше додане | хто перший прийшов, того перший обслужили |
| `dequeue()` з порожньої — помилка | |

Дві зовсім різні будови:

```js
class ArrayQueue {
  #items = [];
  enqueue(x) {
    this.#items.push(x);
    return this;
  }
  dequeue() {
    if (this.#items.length === 0) throw new Error('Queue is empty');
    return this.#items.shift();
  }
  get size() {
    return this.#items.length;
  }
}

class TwoStackQueue {
  #inbox = [];
  #outbox = [];
  enqueue(x) {
    this.#inbox.push(x);
    return this;
  }
  dequeue() {
    if (this.size === 0) throw new Error('Queue is empty');
    if (this.#outbox.length === 0) while (this.#inbox.length) this.#outbox.push(this.#inbox.pop());
    return this.#outbox.pop();
  }
  get size() {
    return this.#inbox.length + this.#outbox.length;
  }
}

const checkQueue = (Queue) => {
  const queue = new Queue();
  const model = [];
  let seed = 7;
  for (let i = 0; i < 1000; i++) {
    seed = (seed * 16807) % 2147483647;
    if (seed % 3 && model.length < 50) {
      queue.enqueue(i);
      model.push(i);
    } else if (model.length) {
      if (queue.dequeue() !== model.shift()) return 'broken';
    }
    if (queue.size !== model.length) return 'broken size';
  }
  return 'laws hold';
};
console.log(checkQueue(ArrayQueue), '|', checkQueue(TwoStackQueue));
```

```
laws hold | laws hold
```

Перевірка не дивиться всередину: вона ставить тисячу дій поспіль і порівнює з найпростішою моделлю. Обидві черги її проходять, отже, **одну можна підмінити іншою** — це **незалежність від подання**. (Приклад `TwoStackQueue` ще й корисний: кожен елемент перекладають щонайбільше раз, тоді як `shift` у довгому масиві може зсувати решту.)

### 4.1. Що означає внутрішній стан

Той самий зміст черги `[1, 2]` усередині `TwoStackQueue` може лежати по-різному: `inbox = [1, 2]` або `outbox = [2, 1]`. Тому, коли пишете нетривіальну структуру, корисно відповісти собі на два питання:

- **Функція абстракції:** що означає цей стан? *«Спершу `outbox` з кінця, далі `inbox` з початку».*
- **Інваріант подання:** які стани взагалі можливі?

Це найкоротший спосіб пояснити клас колезі: половина методів стає очевидною.

## 5. Абстрактний клас: договір плюс готова частина

```ts
abstract class Exporter {
  export(rows: string[][]): string {
    const body = rows.map((row) => this.formatRow(row)).join(this.separator);
    return this.wrap(body);
  }
  protected separator = '\n';
  protected wrap(body: string): string {
    return body;
  }
  protected abstract formatRow(row: string[]): string;
}

class CsvExporter extends Exporter {
  protected override formatRow(row: string[]): string {
    return row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(',');
  }
}

class HtmlExporter extends Exporter {
  protected override separator = '';
  protected override formatRow(row: string[]): string {
    return `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
  }
  protected override wrap(body: string): string {
    return `<table>${body}</table>`;
  }
}

const rows = [['id', 'title'], ['1', 'Tea, green']];
console.log(new CsvExporter().export(rows));
console.log(new HtmlExporter().export(rows));
```

```
id,title
1,"Tea, green"
<table><tr><td>id</td><td>title</td></tr><tr><td>1</td><td>Tea, green</td></tr></table>
```

Порядок кроків записано **один раз** у батька, нащадок дає лише те, що в нього своє. Це **шаблонний метод** (*template method*).

- `formatRow` — **обов'язкова** дірка: без неї клас не скомпілюється;
- `wrap`, `separator` — **необов'язкові гачки** з розумним типовим значенням.

У чистому JavaScript слова `abstract` немає, його роблять через `new.target`:

```js
class Exporter {
  constructor() {
    if (new.target === Exporter) throw new TypeError('Exporter is abstract');
    if (this.formatRow === undefined) throw new TypeError(`${new.target.name} must implement formatRow`);
  }
}
class Broken extends Exporter {}
for (const Class of [Exporter, Broken]) {
  try {
    new Class();
  } catch (error) {
    console.log(error.message);
  }
}
```

```
Exporter is abstract
Broken must implement formatRow
```

### 5.1. Інтерфейс, абстрактний клас чи функція

| | `interface` | `abstract class` | тип функції |
|---|---|---|---|
| Готовий код | ні | так | ні |
| Скільки можна взяти | скільки завгодно | один | — |
| Є під час виконання | ні | так | так, це функція |
| `instanceof` | ні | так | ні |
| Простий об'єкт підійде | так | так, якщо немає `private`, `protected` чи `#` | — |

**Порядок вибору.** Одна дія — передайте **функцію**. Кілька дій — **інтерфейс**. Є справжній спільний код із незмінним порядком кроків — **абстрактний клас**, але й тоді спитайте, чи не вийде простіше з функціями:

```js
const exportRows = (rows, { formatRow, separator = '\n', wrap = (body) => body }) =>
  wrap(rows.map(formatRow).join(separator));

const rows = [['id', 'title'], ['1', 'Tea']];
console.log(exportRows(rows, { formatRow: (row) => row.join(';') }));
```

```
id;title
1;Tea
```

Той самий шаблонний метод, тільки гачки приходять аргументами.

## 6. Глибока чи мілка

Уявіть модуль прямокутником. Верхнє ребро — **інтерфейс**: скільки треба вивчити. Площа — скільки роботи він робить.

- **Глибокий** модуль: вузький інтерфейс, багато роботи. `fs.readFile(path)`, `JSON.parse(text)`, `array.sort()`.
- **Мілкий**: вивчити треба майже стільки, скільки він робить.

```js
class UserNameGetter {
  constructor(user) {
    this.user = user;
  }
  getName() {
    return this.user.name;
  }
}

const slugify = (title) =>
  title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

console.log(new UserNameGetter({ name: 'Ann' }).getName(), '|', slugify('  Crème Brûlée: 5 Tips! '));
```

```
Ann | creme-brulee-5-tips
```

`UserNameGetter` нічого не приховав, лише додав назву, яку треба запам'ятати. `slugify` сховала норму Unicode, знаки й краї за одним словом.

**Перевірка:** чи можна користуватися цим, **не читаючи нутрощів**? Якщо щоразу відкриваєте файл, абстракції немає, є лише зайвий стрибок.

## 7. Дірява абстракція

> Усі нетривіальні абстракції певною мірою протікають. — *закон Джоела Спольскі*

| Абстракція | Де протікає |
|---|---|
| «Мережевий файл — як звичайний файл» | мережа зникла посеред читання |
| ORM: «таблиця — це масив об'єктів» | цикл із тисячею запитів |
| `number` | `0.1 + 0.2` |
| Список — просто список | `shift()` у мільйонному масиві |

З цього не випливає, що абстракції погані. Випливає два правила:

- **знати на шар нижче**, ніж працюєте. Тоді протікання — не диво, а знайома річ;
- **не вдавати, що різне — однакове.** Метод, який ходить у мережу, хай повертає проміс і може впасти: це чесна частина договору.

Протікання буває й рукотворним — коли назви чи помилки видають нутрощі:

```js
class NotFoundError extends Error {
  name = 'NotFoundError';
}
const createUserStore = (query) => ({
  async find(id) {
    let rows;
    try {
      rows = await query('select * from users where id = $1', [id]);
    } catch (error) {
      throw new Error('User storage is unavailable', { cause: error });
    }
    if (rows.length === 0) throw new NotFoundError(`User ${id} not found`);
    return { id: rows[0].id, name: rows[0].full_name };
  },
});

const store = createUserStore(async (sql, [id]) => {
  if (id === 13) throw new Error('ECONNREFUSED 5432');
  return id === 1 ? [{ id: 1, full_name: 'Ann' }] : [];
});
for (const id of [1, 2, 13]) {
  try {
    console.log(await store.find(id));
  } catch (error) {
    console.log(error.name, '|', error.message, '|', error.cause?.message);
  }
}
```

```
{ id: 1, name: 'Ann' }
NotFoundError | User 2 not found | undefined
Error | User storage is unavailable | ECONNREFUSED 5432
```

Назовні виходять `name` і `NotFoundError`, а не `full_name` і порожній масив. Причину не загубили: вона в `cause` для журналу.

## 8. Коли абстракцію робити

Абстракція — це **здогад про майбутнє**: «ось це зміниться, а це ні». Здогад без даних зазвичай хибний.

**Правило трьох:** перший раз пишемо, другий — терпимо повтор, на третій бачимо, що справді спільне.

Хибну абстракцію легко впізнати за тим, як вона росте:

```js
const renderCard = (item, { isUser, isProduct, compact, withPrice, hideImage } = {}) =>
  [
    hideImage ? '' : '[img]',
    isUser ? `@${item.name}` : item.name,
    isProduct && withPrice ? `${item.price}` : '',
    compact ? '' : item.about,
  ].filter(Boolean).join(' ');

const card = (...parts) => parts.join(' ');
const userCard = (user) => card('[img]', `@${user.name}`, user.about);
const productRow = (product) => card(product.name, product.price);

console.log(renderCard({ name: 'ann', about: 'dev' }, { isUser: true }), '|', userCard({ name: 'ann', about: 'dev' }));
console.log(renderCard({ name: 'Tea', price: 40 }, { isProduct: true, withPrice: true, compact: true, hideImage: true }), '|', productRow({ name: 'Tea', price: 40 }));
```

```
[img] @ann dev | [img] @ann dev
Tea 40 | Tea 40
```

П'ять прапорців — тридцять дві комбінації, більшість без сенсу. Дві різні речі злили, бо вони **виглядали** схоже. Ліки: повернути копії на місця викликів, прибрати зайве в кожній — і лише тоді шукати справжнє спільне. Повтор коштує дешевше за хибну абстракцію.

## 9. Як назвати

- За тим, **навіщо**, а не як: `Cache`, а не `RedisWrapper`; `notify`, а не `sendTwilioSms`.
- Мовою того, хто користується.
- Без порожніх слів: `Manager`, `Helper`, `Processor`, `Data`.
- `AbstractBaseUserProviderInterface` — ознака, що сказати нічого. Інтерфейсу — головну назву (`Storage`), реалізації — уточнення (`MemoryStorage`).

Якщо доброї назви нема, найімовірніше, немає й абстракції.

## 10. Кілька способів думати

| Модель | Суть |
|---|---|
| **Кермо й педалі** | двигун міняють, уміння їздити лишається |
| **Карта** | корисна саме тому, що на ній не все |
| **Договір** | обидва боки знають, що обіцяно, і не лізуть далі |
| **Прямокутник** | вузьке ребро, велика площа |

## 11. Ключовий приклад: повтор невдалої дії — трьома способами

```js
const flaky = (failures) => {
  let left = failures;
  return async () => {
    if (left-- > 0) throw new Error('timeout');
    return 'data';
  };
};

const loadInline = async (load) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await load();
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
};
console.log('inline:', await loadInline(flaky(2)));

class RetryingTask {
  attempts = 3;
  async perform() {
    throw new Error(`${this.constructor.name} must implement perform`);
  }
  async run() {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.perform();
      } catch (error) {
        if (attempt === this.attempts) throw error;
      }
    }
  }
}
class LoadTask extends RetryingTask {
  #load = flaky(2);
  perform() {
    return this.#load();
  }
}
console.log('class:', await new LoadTask().run());

const retry = async (action, { attempts = 3, shouldRetry = () => true, wait = async () => {} } = {}) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action(attempt);
    } catch (error) {
      if (attempt >= attempts || !shouldRetry(error)) throw error;
      await wait(attempt);
    }
  }
};
const waits = [];
console.log('function:', await retry(flaky(2), { wait: async (n) => waits.push(100 * 2 ** (n - 1)) }), waits);
await retry(flaky(5), { shouldRetry: (error) => error.message !== 'timeout' }).catch((error) => console.log('stopped:', error.message));
```

```
inline: data
class: data
function: data [ 100, 200 ]
stopped: timeout
```

**Спосіб 1 — на місці** ✓. Одне місце в програмі — цього досить. На третьому копіюванні хтось забуде межу спроб.

**Спосіб 2 — абстрактний клас** ✓. Працює, але для кожної дії потрібен новий клас, а поєднати повтор із кешем чи таймаутом уже важко.

**Спосіб 3 — функція, що приймає функцію** ✓. Найвужчий договір: «дай мені дію». Паузу, межу й умову передають, тож у тесті можна не чекати.

**Урок:** добра абстракція просить **якнайменше** (тут — одну функцію) і ховає **якнайбільше** (цикл, лічбу, останню помилку, паузи). Клас — лише один зі способів записати договір, і часто не найкоротший.

## Передбачте

1. `class A implements Shape {}` в JavaScript після компіляції. Що лишиться від `Shape`? 2. Обидві реалізації мають однакові методи, але одна сортує список на місці, а друга повертає новий. Чи однаковий у них договір? 3. Модуль має двадцять методів по два рядки. Він глибокий?

*Міркування:* 1 — нічого, інтерфейс існує лише для компілятора. 2 — ні: назви збігаються, поведінка різна, і підміна зламає того, хто тримає старий список. 3 — ні, широке ребро й мала площа.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Інтерфейс на кожен клас «про запас» | коли є друга реалізація або межа |
| Договір = список методів | ще передумови, результат, закони |
| Назва видає нутрощі: `RedisWrapper` | `Cache` |
| Прапорець за прапорцем | розділити назад |
| Обгортка, що нічого не ховає | прибрати |
| Назовні летить помилка бази | своя помилка, оригінал у `cause` |
| Абстрактний клас заради одного методу | функція |
| `instanceof SomeInterface` | під час виконання інтерфейсів немає |

## Коротко

- Абстракція вирішує, що показати; інкапсуляція боронить решту.
- Договір = назви + передумови + результат + закони. Компілятор перевіряє лише назви й типи.
- Реалізації, що виконують ті самі закони, взаємозамінні.
- Типи в TypeScript порівнюють за формою; `implements` — перевірка для автора класу.
- Глибокий модуль ховає багато за вузьким входом.
- Протікає все: знайте на шар нижче й не вдавайте, що різне однакове.
- Повтор дешевший за хибну абстракцію.

---

## Задачі для закріплення

Задач: 30, від простих до складних. Спершу дайте відповідь, потім запустіть у Node.js 24. Зберігайте код у файл `.cjs`: у модулях діє строгий режим, і кілька відповідей були б іншими.

### Рівень 1. Основи

**1.** Чим абстракція відрізняється від інкапсуляції?

**2.** Функція, що залежить лише від `area()`.

```js
const totalArea = (shapes) => shapes.reduce((sum, s) => sum + s.area(), 0);
console.log(totalArea([{ area: () => 6 }, { area: () => 4 }]));
```

**3.** Чи потрібен спільний предок, щоб викликати `send`?

```js
const notify = (channel, text) => channel.send(text);
console.log(notify({ send: (t) => `sent ${t}` }, 'hi'));
```

**4.** Немає методу. Коли дізнаємося?

```js
const notify = (channel) => channel.send('hi');
try { notify({}); } catch (e) { console.log(e.name, '-', e.message); }
```

**5.** Абстрактний клас у JavaScript.

```js
class Base { constructor() { if (new.target === Base) throw new TypeError('abstract'); } }
class Impl extends Base {}
try { new Base(); } catch (e) { console.log(e.message, new Impl() instanceof Base); }
```

**6.** Абстрактний метод без реалізації.

```js
class Base { run() { throw new Error(`${this.constructor.name} must implement run`); } }
class Child extends Base {}
try { new Child().run(); } catch (e) { console.log(e.message); }
```

### Рівень 2. Договір

**7.** Перевірте форму об'єкта.

```js
const implementsAll = (o, ...names) => names.every((n) => typeof o?.[n] === 'function');
console.log(implementsAll({ a() {}, b() {} }, 'a', 'b'), implementsAll({ a: 1 }, 'a'), implementsAll(null, 'a'));
```

**8.** Договір «порівнюване»: `max` для будь-чого з `compareTo`.

```js
const max = (list) => list.reduce((best, x) => (x.compareTo(best) > 0 ? x : best));
class Version { constructor(text) { this.parts = text.split('.').map(Number); } compareTo(o) { for (let i = 0; i < 3; i++) { const d = this.parts[i] - o.parts[i]; if (d) return d; } return 0; } toString() { return this.parts.join('.'); } }
console.log(`${max([new Version('1.9.0'), new Version('1.10.0'), new Version('1.2.5')])}`);
```

**9.** Закон стека: після `push(x)` метод `pop()` дає `x`. Перевірте на двох реалізаціях.

```js
const arrayStack = () => { const a = []; return { push: (x) => a.push(x), pop: () => a.pop() }; };
const listStack = () => { let head = null; return { push: (x) => { head = { x, next: head }; }, pop: () => { const { x, next } = head; head = next; return x; } }; };
console.log([arrayStack, listStack].map((make) => { const s = make(); s.push(1); s.push(2); return s.pop() === 2 && s.pop() === 1; }));
```

**10.** Які закони мав би обіцяти договір «множина» (`add`, `has`, `size`)?

**11.** `sort(list)` в одній реалізації змінює список, в іншій — повертає новий. Чи взаємозамінні вони?

**12.** Назвіть передумову й післяумову `squareRoot(x)`.

### Рівень 3. Напишіть

**13.** Шаблонний метод: `save` перевіряє й пише.

```js
class Store { save(key, value) { this.validate(key); return this.write(key, value); } validate(key) { if (!key) throw new Error('empty key'); } }
class MemoryStore extends Store { #map = new Map(); write(key, value) { this.#map.set(key, value); return this.#map.size; } }
const s = new MemoryStore();
try { console.log(s.save('a', 1)); s.save('', 2); } catch (e) { console.log(e.message); }
```

**14.** Те саме без наслідування.

```js
const createSave = (write) => (key, value) => { if (!key) throw new Error('empty key'); return write(key, value); };
const map = new Map();
console.log(createSave((k, v) => map.set(k, v).size)('a', 1));
```

**15.** Журнал із двома стоками.

```js
const createLogger = (...sinks) => ({ info: (text) => sinks.forEach((write) => write(`[info] ${text}`)) });
const lines = [];
createLogger(console.log, (line) => lines.push(line.toUpperCase())).info('up');
console.log(lines);
```

**16.** Сховище з однаковим договором у пам'яті й «у файлі» (рядок JSON).

```js
const memory = () => { const m = new Map(); return { get: (k) => m.get(k), set: (k, v) => { m.set(k, v); } }; };
const json = () => { let text = '{}'; return { get: (k) => JSON.parse(text)[k], set: (k, v) => { text = JSON.stringify({ ...JSON.parse(text), [k]: v }); } }; };
console.log([memory(), json()].map((s) => { s.set('a', { n: 1 }); return s.get('a').n; }));
```

**17.** Знайдіть, де ці два сховища поводяться по-різному.

```js
const memory = () => { const m = new Map(); return { get: (k) => m.get(k), set: (k, v) => { m.set(k, v); } }; };
const json = () => { let text = '{}'; return { get: (k) => JSON.parse(text)[k], set: (k, v) => { text = JSON.stringify({ ...JSON.parse(text), [k]: v }); } }; };
for (const s of [memory(), json()]) { const value = { n: 1, at: new Date(0) }; s.set('a', value); value.n = 2; console.log(s.get('a').n, typeof s.get('a').at); }
```

**18.** Сховайте нутрощі: розрахунок вихідних за одним словом.

```js
const isWeekend = (date) => [0, 6].includes(date.getUTCDay());
console.log(isWeekend(new Date('2026-01-03')), isWeekend(new Date('2026-01-05')));
```

**19.** Загорніть помилку, не загубивши причини.

```js
const parseConfig = (text) => { try { return JSON.parse(text); } catch (cause) { throw new Error('Config is not valid JSON', { cause }); } };
try { parseConfig('{'); } catch (e) { console.log(e.message, '|', e.cause.name); }
```

**20.** Абстракція «джерело»: перші `n` елементів будь-чого, що можна обійти.

```js
const take = function* (source, n) { if (n <= 0) return; for (const x of source) { yield x; if (--n === 0) return; } };
console.log([...take(new Set([1, 2, 3]), 2)], [...take('hello', 3)]);
```

### Рівень 4. TypeScript

**21.** Чи обов'язковий `implements`?

**22.** Чому не можна написати `x instanceof Shape`, якщо `Shape` — інтерфейс?

**23.** Коли абстрактний клас кращий за інтерфейс?

**24.** Клас має `private`-поле. Чи підійде замість нього звичайний об'єкт тієї самої форми?

### Рівень 5. Судження

**25.** Модуль глибокий чи мілкий: `JSON.parse`?

**26.** `class HttpClientWrapper { get(url) { return fetch(url); } }`. Чи варто?

**27.** Функція має шість булевих параметрів. Що сталося?

**28.** Інтерфейс `RedisCache` має метод `sendRedisCommand`. Що не так?

**29.** Чи робити інтерфейс, коли реалізація одна?

**30.** ORM дозволяє писати `user.posts` у циклі. Де протікання?

### Відповіді

1. Абстракція вирішує, що про річ варто знати; інкапсуляція не дає обійти це й зіпсувати стан.
2. `10`.
3. `sent hi` — ні, досить методу
4. `TypeError - channel.send is not a function` — лише під час виклику; TypeScript сказав би раніше
5. `abstract true`.
6. `Child must implement run`.
7. `true false false`.
8. `1.10.0`.
9. `[ true, true ]`.
10. Після `add(x)` маємо `has(x) === true`; повторний `add(x)` не змінює `size`; у новій множині `size` нуль, і `has` завжди `false`.
11. Ні. Типи збігаються, післяумови різні. У договорі треба сказати, чи змінюється аргумент.
12. Передумова: `x >= 0`. Післяумова: результат невід'ємний, а його квадрат дорівнює `x` з точністю до округлення.
13. `1; empty key`.
14. `1`.
15. `[info] up; [ '[INFO] UP' ]`.
16. `[ 1, 1 ]`.
17. `2 object; 1 string` — одне тримає посилання, друге — копію, у якій дата стала рядком. Договір протікає
18. `true false`.
19. `Config is not valid JSON | SyntaxError`.
20. `[ 1, 2 ] [ 'h', 'e', 'l' ]`.
21. Ні. Підходить будь-який об'єкт потрібної форми. `implements` лише показує помилку в самому класі.
22. Інтерфейс зникає під час компіляції, у програмі такого значення немає.
23. Коли реалізації мають справжній спільний код або стан і незмінний порядок кроків. Інакше — інтерфейс або функція.
24. Ні. З `private`, `protected` чи `#` тип стає номінальним: потрібен екземпляр саме цього класу.
25. Глибокий: одна функція, один рядок на вході, а всередині повний розбір граматики.
26. У такому вигляді — ні: нічого не ховає. Варто, якщо додає перевірку статусу, базову адресу, таймаут.
27. Кілька різних функцій злили в одну. Поверніть їх нарізно, спільне винесіть у дрібні частини.
28. Договір протікає: замінити Redis не вийде. Залиште `get`, `set`, `delete` і назвіть `Cache`.
29. Зазвичай ні. Виняток — межа зі світом (мережа, час, база), яку в тестах треба підмінити; там друга реалізація вже є.
30. Кожне звернення — запит до бази: тисяча користувачів дає тисячу запитів. Треба знати про шар нижче й завантажити пости разом.
