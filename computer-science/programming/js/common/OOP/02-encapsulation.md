# ООП: інкапсуляція

У банкомата є екран і кнопки, а не відчинений сейф. Не тому, що сейф — таємниця, а тому, що інакше ніхто не зміг би поручитися за суму всередині. **Інкапсуляція** — це коли стан об'єкта змінюється лише через двері, на яких стоять правила.

Пов'язані нотатки: [[ООП — зміст]], [01-objects-and-classes.md](01-objects-and-classes.md), [03-abstraction.md](03-abstraction.md), [closures.md](../closures.md), [classes.md](../../typescript/classes.md), [01-single-responsibility.md](../SOLID/01-single-responsibility.md).

---

## 1. Інваріант — головне слово

**Інваріант** — твердження про об'єкт, яке істинне **завжди**, коли на нього дивляться ззовні.

| Об'єкт | Інваріант |
|---|---|
| Рахунок | баланс не від'ємний |
| Період | кінець не раніше за початок |
| Кошик | сума дорівнює сумі рядків |
| Відсортований список | кожен елемент не менший за попередній |

Без захисту інваріант — лише побажання:

```js
const account = { balance: 100 };
account.balance -= 500;
console.log(account);
```

```
{ balance: -400 }
```

Ніхто не зламав програму навмисно. Просто перевірку мав зробити **кожен**, хто чіпає баланс, а один забув. Інкапсуляція переносить обов'язок: перевіряє **об'єкт**, один раз, в одному місці.

## 2. Рахунок із правилами

```ts
class BankAccount {
  #balance: number;

  constructor(initial = 0) {
    if (!Number.isInteger(initial) || initial < 0) throw new RangeError('Initial balance must be a non-negative integer');
    this.#balance = initial;
  }

  get balance(): number {
    return this.#balance;
  }

  deposit(amount: number): void {
    BankAccount.#check(amount);
    this.#balance += amount;
  }

  withdraw(amount: number): void {
    BankAccount.#check(amount);
    if (amount > this.#balance) throw new Error('Insufficient funds');
    this.#balance -= amount;
  }

  static #check(amount: number): void {
    if (!Number.isInteger(amount) || amount <= 0) throw new RangeError('Amount must be a positive integer');
  }
}

const account = new BankAccount(100);
account.deposit(50);
for (const amount of [30, 1000, -5, NaN]) {
  try {
    account.withdraw(amount);
    console.log('ok', account.balance);
  } catch (error) {
    console.log((error as Error).message, account.balance);
  }
}
```

```
ok 120
Insufficient funds 120
Amount must be a positive integer 120
Amount must be a positive integer 120
```

На що звернути увагу:

- **Перевірка — до зміни.** Невдала операція лишає об'єкт таким, яким він був.
- **Провал гучний.** Мовчазне «нічого не зробив» гірше за помилку: той, хто кликав, думає, що гроші знято.
- `withdraw(-5)` без перевірки **додав би** гроші, а `NaN` зіпсував би баланс назавжди: `NaN > 100` дає `false`, і перевірка «чи вистачає» пропустила б його.
- Гетер є, сетера немає: дивитися можна, присвоїти — ні.

**Доведення одним рядком.** Конструктор створює правильний стан, кожен метод із правильного стану веде в правильний, інших дверей немає. Отже, стан правильний завжди. Це індукція, і вона тримається рівно доти, доки **справді** немає інших дверей.

## 3. П'ять замків у JavaScript

```js
class Underscore {
  _pin = '1234';
}
console.log('underscore:', new Underscore()._pin);

const createSafe = (pin) => ({ check: (guess) => guess === pin });
const safe = createSafe('1234');
console.log('closure:', safe.pin, safe.check('1234'));

const pins = new WeakMap();
class WithWeakMap {
  constructor(pin) {
    pins.set(this, pin);
  }
  check(guess) {
    return guess === pins.get(this);
  }
}
console.log('weakmap:', Object.keys(new WithWeakMap('1234')), new WithWeakMap('1234').check('1234'));

class WithHash {
  #pin = '1234';
  check(guess) {
    return guess === this.#pin;
  }
}
const hash = new WithHash();
console.log('hash:', Object.keys(hash), JSON.stringify(hash), hash['#pin']);

const SECRET = Symbol('pin');
const symbolic = { [SECRET]: '1234' };
console.log('symbol:', Object.keys(symbolic), symbolic[Object.getOwnPropertySymbols(symbolic)[0]]);
```

```
underscore: 1234
closure: undefined true
weakmap: [] true
hash: [] {} undefined
symbol: [] 1234
```

| Спосіб | Захищає | Зауваження |
|---|---|---|
| `_name` | ні | домовленість: «не чіпай» |
| `private` у TypeScript | лише під час компіляції | у JavaScript звичайна властивість |
| `Symbol` | від випадкового збігу імен | знайти можна |
| `WeakMap` | так | так робили до появи `#` |
| Замикання | так | без `this`; функції в кожного свої |
| `#name` | так | **звичайний вибір для класів** |
| Не експортувати з модуля | так | найпростіший замок для функцій і сталих |

`private` у TypeScript легко обійти, навіть не навмисно:

```ts
class Account {
  private balance = 100;
  show(): number {
    return this.balance;
  }
}
const account = new Account();
account['balance'] = -500;
console.log(account.show(), JSON.stringify(account));
```

```
-500 {"balance":-500}
```

Квадратні дужки TypeScript пропускає свідомо, а в JSON приватне поле опинилося само. Для паролів і токенів різниця істотна.

## 4. Як працює `#`

### 4.1. Приватність належить класу, а не об'єкту

```js
class Vector {
  #x;
  #y;
  constructor(x, y) {
    this.#x = x;
    this.#y = y;
  }
  equals(other) {
    return #x in other && this.#x === other.#x && this.#y === other.#y;
  }
}
const v = new Vector(1, 2);
console.log(v.equals(new Vector(1, 2)), v.equals({ x: 1, y: 2 }));
```

```
true false
```

Метод бачить `#x` **будь-якого** екземпляра `Vector`. Замок стоїть на тілі класу: хто написаний усередині фігурних дужок, той має ключ.

`#x in other` питає: «чи створив тебе мій клас?» Це надійніше за `instanceof`, який можна обдурити підміною прототипу.

### 4.2. Чужий об'єкт і відірваний метод

```js
class Counter {
  #n = 0;
  increment() {
    return ++this.#n;
  }
}
for (const target of [{}, Object.create(new Counter()), undefined]) {
  try {
    Counter.prototype.increment.call(target);
  } catch (error) {
    console.log(error.name, '-', error.message);
  }
}
```

```
TypeError - Cannot read private member #n from an object whose class did not declare it
TypeError - Cannot read private member #n from an object whose class did not declare it
TypeError - Cannot read properties of undefined (reading '#n')
```

Приватні поля не успадковуються ланцюжком прототипів: другий об'єкт має `Counter` у прототипах, але поля `#n` у нього немає.

### 4.3. Проксі

```js
class Vault {
  #code = 7;
  open() {
    return this.#code;
  }
}
const naive = new Proxy(new Vault(), {});
try {
  naive.open();
} catch (error) {
  console.log(error.name);
}

const target = new Vault();
const working = new Proxy(target, {
  get(object, key) {
    const value = Reflect.get(object, key, object);
    return typeof value === 'function' ? value.bind(object) : value;
  },
});
console.log(working.open());
```

```
TypeError
7
```

`this` усередині `open` — проксі, а в нього поля `#code` немає. На це наражаються, коли загортають екземпляр у реактивну обгортку, наприклад `reactive` у Vue. Та сама причина ламає проксі над `Map` і `Date`: у них теж є приховані внутрішні комірки.

### 4.4. Нащадок і приватне

```js
class Base {
  #id = 'base';
  baseId() {
    return this.#id;
  }
}
class Child extends Base {
  #id = 'child';
  childId() {
    return this.#id;
  }
}
const child = new Child();
console.log(child.baseId(), child.childId());
```

```
base child
```

Це **два різні поля**, що випадково мають однакове ім'я. Батько може перейменувати своє `#id`, і жоден нащадок цього не помітить. Звичайні властивості такого захисту не дають.

## 5. Витік крізь щілину: посилання назовні

Найчастіша помилка в «правильно інкапсульованому» коді. Поле приватне, гетер без сетера, а стан усе одно змінюють:

```js
class LeakyCart {
  #lines = [];
  #total = 0;
  add(line) {
    this.#lines.push(line);
    this.#total += line.price;
  }
  get lines() {
    return this.#lines;
  }
  get total() {
    return this.#total;
  }
}
const cart = new LeakyCart();
const tea = { title: 'tea', price: 40 };
cart.add(tea);
cart.lines.push({ title: 'gift', price: 999 });
tea.price = 1;
console.log(cart.lines, cart.total);
```

```
[ { title: 'tea', price: 1 }, { title: 'gift', price: 999 } ] 40
```

Дві щілини: віддали **своє посилання** назовні й зберегли **чуже посилання** всередині. Лікують обидві:

```js
class Cart {
  #lines = [];
  add({ title, price }) {
    this.#lines.push(Object.freeze({ title, price }));
    return this;
  }
  get lines() {
    return [...this.#lines];
  }
  get total() {
    return this.#lines.reduce((sum, line) => sum + line.price, 0);
  }
  *[Symbol.iterator]() {
    yield* this.#lines;
  }
}
const cart = new Cart();
const tea = { title: 'tea', price: 40 };
cart.add(tea);
cart.lines.push({ title: 'gift', price: 999 });
tea.price = 1;
console.log(cart.lines.length, cart.total, [...cart].map((line) => line.title));
```

```
1 40 [ 'tea' ]
```

- **На вході** копіюємо те, що беремо.
- **На виході** віддаємо копію, ітератор або готову відповідь (`total`), а не сам масив.
- `total` тепер **рахується**, а не зберігається. Інваріант «сума відповідає рядкам» більше нема як порушити: другого джерела правди не існує.

Те саме з `Date`, `Map`, `Set`: усі змінні. `return this.#createdAt` віддає ключі від дати; `return new Date(this.#createdAt)` — ні.

`Object.freeze` заморожує лише **верхній рівень**:

```js
'use strict';
const order = Object.freeze({ id: 1, tags: ['new'] });
order.tags.push('paid');
try {
  order.id = 2;
} catch (error) {
  console.log(error.name, order);
}
```

```
TypeError { id: 1, tags: [ 'new', 'paid' ] }
```

## 6. Не питай, а проси

```js
class Wallet {
  #cash;
  constructor(cash) {
    this.#cash = cash;
  }
  get cash() {
    return this.#cash;
  }
  pay(sum) {
    if (sum > this.#cash) return false;
    this.#cash -= sum;
    return true;
  }
}
class Customer {
  #wallet;
  constructor(cash) {
    this.#wallet = new Wallet(cash);
  }
  pay(sum) {
    return this.#wallet.pay(sum);
  }
}

const sell = (customer, price) => (customer.pay(price) ? 'sold' : 'no money');
console.log(sell(new Customer(100), 60), sell(new Customer(10), 60));
```

```
sold no money
```

Продавець не лізе в кишеню покупця, не дістає гаманець і не відраховує купюри. Він **просить заплатити**.

- **Tell, don't ask** — не «дай мені дані, я вирішу», а «зроби це».
- **Закон Деметри** — говори з безпосередніми знайомими. `customer.wallet.cash -= price` знає про три шари відразу; зміна гаманця на картку зламає касу.

Крапок в одному рядку це **не** стосується: `list.filter(…).map(…)` щоразу працює з тим самим видом речей. Закон про чужі нутрощі, а не про кількість крапок. І простих даних він не стосується: `response.user.address.city` — це просто структура.

## 7. Пара get/set — не інкапсуляція

```js
class Fake {
  #status = 'draft';
  getStatus() {
    return this.#status;
  }
  setStatus(status) {
    this.#status = status;
  }
}
const fake = new Fake();
fake.setStatus('banana');
console.log(fake.getStatus());

class Article {
  #status = 'draft';
  #text = '';
  get status() {
    return this.#status;
  }
  write(text) {
    if (this.#status !== 'draft') throw new Error(`Cannot edit a ${this.#status} article`);
    this.#text = text;
  }
  publish() {
    if (this.#text === '') throw new Error('Nothing to publish');
    this.#status = 'published';
  }
}
const article = new Article();
for (const action of [() => article.publish(), () => article.write('Hello'), () => article.publish(), () => article.write('Oops')]) {
  try {
    action();
    console.log(article.status);
  } catch (error) {
    console.log(error.message);
  }
}
```

```
banana
Nothing to publish
draft
published
Cannot edit a published article
```

`Fake` — публічне поле, записане довше. `Article` говорить мовою справи: `write`, `publish`. Назва методу відповідає на питання «що сталося?», а не «яке поле змінити?».

## 8. Заборонений стан, якого не існує

Найміцніший захист — не перевірка, а структура, в якій неправильне **не записати**.

```ts
type Loose = { loading: boolean; error?: string; data?: string };
const impossible: Loose = { loading: true, error: 'failed', data: 'ok' };

type Request =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | { status: 'ready'; data: string };

const show = (request: Request): string => {
  switch (request.status) {
    case 'loading': return '...';
    case 'failed': return `Error: ${request.error}`;
    case 'ready': return request.data;
  }
};
console.log(impossible, '|', show({ status: 'failed', error: 'timeout' }));
```

```
{ loading: true, error: 'failed', data: 'ok' } | Error: timeout
```

Три незалежні поля дають вісім комбінацій, з яких сенс мають три. Об'єднання дозволяє рівно ці три.

Ще кілька прийомів того самого роду:

- замість двох полів, що мають збігатися, зберігати одне й **обчислювати** друге;
- замість `boolean` і «дата, якщо `true`» — `publishedAt: Date | null`;
- дві стадії — два типи: `Draft` має `publish(): Published`, а в `Published` немає `write`.

```ts
class Published {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}
class Draft {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
  write(more: string): Draft {
    return new Draft(this.text + more);
  }
  publish(): Published {
    return new Published(this.text);
  }
}
const published = new Draft('Hello').write('!').publish();
console.log(published.text, 'write' in published);
```

```
Hello! false
```

## 9. Незмінність: захист без охорони

Якщо об'єкт не змінюється, його правильність треба перевірити **один раз** — у конструкторі. Давати посилання на нього можна будь-кому.

```js
class Schedule {
  #slots;
  constructor(slots = []) {
    const sorted = slots.toSorted((a, b) => a.from - b.from);
    if (sorted.some((slot, i) => i > 0 && slot.from < sorted[i - 1].to)) throw new Error('Slots overlap');
    this.#slots = sorted;
  }
  book(from, to) {
    return new Schedule([...this.#slots, { from, to }]);
  }
  toString() {
    return this.#slots.map(({ from, to }) => `${from}-${to}`).join(' ');
  }
}
const empty = new Schedule();
const day = empty.book(14, 15).book(9, 10);
console.log(`[${empty}] [${day}]`);
try {
  day.book(9, 11);
} catch (error) {
  console.log(error.message, `[${day}]`);
}
```

```
[] [9-10 14-15]
Slots overlap [9-10 14-15]
```

| | Змінний об'єкт | Незмінний |
|---|---|---|
| Перевірка | в кожному методі | лише в конструкторі |
| Кому можна віддати | нікому або копію | будь-кому |
| Скасувати дію | складно | повернути попередній |
| Помітити зміну | порівняти вміст | `===` (на цьому стоїть React) |
| Ціна | немає | копіювання |

## 10. Інваріант і час

**Посеред методу** інваріант дозволено порушити: двері ще зачинені. Відновити треба до виходу. Небезпечні три випадки.

**Помилка на півдорозі.** Спершу все, що може впасти, потім зміни:

```js
class Inventory {
  #stock = new Map([['tea', 5], ['cup', 1]]);
  take(items) {
    for (const [name, count] of Object.entries(items)) {
      if ((this.#stock.get(name) ?? 0) < count) throw new Error(`Not enough: ${name}`);
    }
    for (const [name, count] of Object.entries(items)) this.#stock.set(name, this.#stock.get(name) - count);
  }
  get stock() {
    return Object.fromEntries(this.#stock);
  }
}
const inventory = new Inventory();
try {
  inventory.take({ tea: 2, cup: 3 });
} catch (error) {
  console.log(error.message, inventory.stock);
}
inventory.take({ tea: 2, cup: 1 });
console.log(inventory.stock);
```

```
Not enough: cup { tea: 5, cup: 1 }
{ tea: 3, cup: 0 }
```

Одним циклом чай уже списали б, а на чашках упали. «Усе або нічого» зветься **атомарністю**.

**`await` посередині** відчиняє двері: доки метод чекає, його можуть викликати вдруге.

```js
const bank = () => new Promise((resolve) => setTimeout(resolve, 5));

class Racy {
  #balance = 100;
  async withdraw(sum) {
    if (sum > this.#balance) return 'rejected';
    await bank();
    this.#balance -= sum;
    return this.#balance;
  }
}
class Reserved {
  #balance = 100;
  async withdraw(sum) {
    if (sum > this.#balance) return 'rejected';
    this.#balance -= sum;
    try {
      await bank();
    } catch (error) {
      this.#balance += sum;
      throw error;
    }
    return this.#balance;
  }
}
const racy = new Racy();
console.log(await Promise.all([racy.withdraw(80), racy.withdraw(80)]));
const reserved = new Reserved();
console.log(await Promise.all([reserved.withdraw(80), reserved.withdraw(80)]));
```

```
[ 20, -60 ]
[ 20, 'rejected' ]
```

**Правило:** перевірка й зміна — без `await` між ними.

**Чужий колбек посередині.** Викликали слухача, а він викликав ваш метод знову. Спершу закінчіть зміну, потім сповіщайте.

## 11. Інкапсуляція поза класами

| Рівень | Двері | Сховане |
|---|---|---|
| Функція | параметри й результат | локальні змінні |
| Модуль | `export` | решта файла |
| Пакет | поле `exports` у `package.json` | внутрішні файли |
| Компонент | `props`, події | стан, розмітка |
| Сервіс | API | таблиці бази |

Спільна база двох сервісів — те саме, що публічне поле: кожен може змінити стан повз правила іншого.

Питання для будь-якого рівня: **«Що я зможу змінити, нікого не попередивши?»** Усе, що видно, хтось колись використає, і воно стане обіцянкою.

## 12. Як тестувати приватне

Ніяк — тестують поведінку. Якщо до приватного методу дуже хочеться дістатися, це підказка: там живе **окремий модуль**. Винесіть його й перевіряйте прямо.

Публікувати поле «лише для тестів» — значить відчинити його для всіх.

## 13. Кілька способів думати

| Модель | Суть |
|---|---|
| **Банкомат** | кнопки замість сейфа |
| **Прикордонник** | перевіряють на кордоні, а всередині країни довіряють |
| **Обіцянка** | публічне — те, що доведеться підтримувати роками |
| **Доведення** | конструктор — база індукції, методи — крок |

## 14. Ключовий приклад: гучність із межами — трьома способами

Гучність — ціле від 0 до 100; вимкнення звуку пам'ятає попередню.

```js
const createVolume = (start = 50) => {
  const clamp = (n) => Math.min(100, Math.max(0, Math.round(n)));
  let level = clamp(start);
  let muted = false;
  return {
    change: (delta) => { level = clamp(level + delta); },
    toggleMute: () => { muted = !muted; },
    get level() { return muted ? 0 : level; },
  };
};

class Volume {
  #level = 50;
  #muted = false;
  change(delta) {
    this.#level = Volume.#clamp(this.#level + delta);
  }
  toggleMute() {
    this.#muted = !this.#muted;
  }
  get level() {
    return this.#muted ? 0 : this.#level;
  }
  static #clamp(n) {
    return Math.min(100, Math.max(0, Math.round(n)));
  }
}

for (const volume of [createVolume(), new Volume()]) {
  volume.change(70);
  const loud = volume.level;
  volume.toggleMute();
  const silent = volume.level;
  volume.toggleMute();
  console.log(loud, silent, volume.level);
}

const initial = Object.freeze({ level: 50, muted: false });
const volumeReducer = (state, action) => {
  switch (action.type) {
    case 'change': return { ...state, level: Math.min(100, Math.max(0, Math.round(state.level + action.delta))) };
    case 'toggleMute': return { ...state, muted: !state.muted };
    default: throw new Error(`Unknown action: ${action.type}`);
  }
};
const audible = (state) => (state.muted ? 0 : state.level);
const history = [{ type: 'change', delta: 70 }, { type: 'toggleMute' }, { type: 'toggleMute' }]
  .reduce((states, action) => [...states, volumeReducer(states.at(-1), action)], [initial]);
console.log(history.map(audible));
```

```
100 0 100
100 0 100
[ 50, 100, 0, 100 ]
```

**Спосіб 1 — замикання** ✓. Змінні просто недосяжні, методи не гублять `this`. Екземплярів небагато — чудовий вибір.

**Спосіб 2 — `#`** ✓. Методи спільні, структура звична, є `instanceof`.

**Спосіб 3 — чиста функція переходу** ✓. Приховувати нема чого: стан не змінюють, а роблять новий. Маємо всю історію й скасування задарма. Але зіпсований стан можна зліпити вручну, тож `volumeReducer` має бути єдиним, хто його робить.

**Урок:** в усіх трьох правило «0…100» записане рівно один раз, і змінити стан інакше не можна. Це й є інкапсуляція, а `#` — лише один з інструментів.

## Передбачте

1. `class A { #x = 1; static peek(a) { return a.#x; } }`. Чи спрацює `A.peek(new A())`? 2. Гетер повертає `this.#set` (приватний `Set`). Чи захищено його? 3. Метод перевірив баланс, зробив `await`, потім зняв гроші. Де щілина?

*Міркування:* 1 — так, дає `1`: статичний метод написаний у тілі класу. 2 — ні, віддано саме посилання, `obj.set.clear()` спорожнить нутрощі. 3 — між перевіркою і зняттям: другий виклик побачить старий баланс.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Сетер на кожне поле | методи мовою справи |
| Повернути внутрішній масив чи `Date` | копія або готова відповідь |
| Зберегти чужий об'єкт як є | скопіювати на вході |
| `private` TypeScript для секретів | `#` або не тримати секрет в об'єкті |
| Мовчки ігнорувати неправильну дію | кинути помилку чи повернути явний результат |
| Перевірити, змінити половину, впасти | спершу всі перевірки |
| `await` між перевіркою і зміною | спершу зарезервувати |
| Зберігати суму поруч із рядками | рахувати |
| Відкрити поле для тесту | тестувати поведінку |

## Коротко

- Інкапсуляція береже **інваріанти**, а не таємниці.
- `#` діє під час виконання й належить тілу класу; `private` — лише під час компіляції.
- Приватне поле не захищає об'єкт, посилання на який ви віддали.
- Просіть об'єкт зробити справу, а не діставайте його дані.
- Найкраща перевірка — та, що не потрібна: неправильний стан не записати.
- Незмінний об'єкт перевіряють один раз.
- Перевірка й зміна мають бути нерозривні.

---

## Задачі для закріплення

Задач: 36, від простих до складних. Спершу дайте відповідь, потім запустіть у Node.js 24. Зберігайте код у файл `.cjs`: у модулях діє строгий режим, і кілька відповідей були б іншими.

### Рівень 1. Основи

**1.** Що таке інваріант?

**2.** Чи змінить це приватне поле?

```js
class A { #balance = 10; get() { return this.#balance; } }
const a = new A();
a.balance = 999;
a['#balance'] = 999;
console.log(a.get(), Object.keys(a));
```

**3.** Звернення до `#p` поза класом.

```js
try { new Function('class A { #p = 1; } return new A().#p;'); } catch (e) { console.log(e.name); }
```

**4.** Чи видно `#s` у JSON і серед властивостей?

```js
class A { #s = 1; open = 2; }
const a = new A();
console.log(JSON.stringify(a), Object.getOwnPropertyNames(a), Reflect.ownKeys(a).length);
```

**5.** Чи справжній замок — підкреслення?

```js
class A { _secret = 1; }
console.log(new A()._secret);
```

**6.** Як спитати, чи має об'єкт приватне поле?

```js
class A { #x = 1; static is(o) { return typeof o === 'object' && o !== null && #x in o; } }
console.log(A.is(new A()), A.is({}), A.is(null));
```

**7.** Приватне статичне поле.

```js
class A { static #count = 0; static next() { return ++A.#count; } }
A.next();
console.log(A.next(), A.count);
```

### Рівень 2. Деталі `#`

**8.** Метод на чужому об'єкті.

```js
class A { #p = 1; get() { return this.#p; } }
try { A.prototype.get.call({}); } catch (e) { console.log(e.name); }
```

**9.** Доступ до приватного іншого екземпляра.

```js
class Score { #n; constructor(n) { this.#n = n; } beats(other) { return this.#n > other.#n; } }
console.log(new Score(5).beats(new Score(3)));
```

**10.** Нащадок і батько мають `#id`. Чи конфлікт?

```js
class A { #id = 1; a() { return this.#id; } }
class B extends A { #id = 2; b() { return this.#id; } }
const b = new B();
console.log(b.a(), b.b());
```

**11.** Проксі над класом із `#`.

```js
class A { #x = 1; get() { return this.#x; } }
try { new Proxy(new A(), {}).get(); } catch (e) { console.log(e.name); }
```

**12.** Статичний метод через `this` у нащадку.

```js
class A { static #n = 7; static viaThis() { return this.#n; } static viaName() { return A.#n; } }
class B extends A {}
try { B.viaThis(); } catch (e) { console.log(e.name, B.viaName()); }
```

**13.** Видалити приватне поле.

```js
try { new Function('class A { #x = 1; f() { delete this.#x; } }'); } catch (e) { console.log(e.name); }
```

**14.** Приватний метод і спроба перекрити його ззовні.

```js
class A { #rule() { return 'real'; } run() { return this.#rule(); } }
const a = new A();
a.rule = () => 'fake';
console.log(a.run());
```

### Рівень 3. Витоки й незмінність

**15.** Чи захищений список?

```js
class A { #list = [1]; get list() { return this.#list; } }
const a = new A();
a.list.push(2);
console.log(a.list);
```

**16.** Виправте.

```js
class A { #list = [1]; get list() { return [...this.#list]; } }
const a = new A();
a.list.push(2);
console.log(a.list);
```

**17.** Дата всередині.

```js
class Event { #at; constructor(at) { this.#at = new Date(at); } get at() { return new Date(this.#at); } }
const source = new Date('2026-01-01T00:00:00Z');
const event = new Event(source);
source.setFullYear(1999);
event.at.setFullYear(1999);
console.log(event.at.getUTCFullYear());
```

**18.** Глибина `freeze`.

```js
const o = Object.freeze({ a: 1, inner: { b: 2 } });
o.a = 9;
o.inner.b = 9;
console.log(o);
```

**19.** Глибока заморозка.

```js
const deepFreeze = (o) => { for (const v of Object.values(o)) if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) deepFreeze(v); return Object.freeze(o); };
const o = deepFreeze({ inner: { list: [1] } });
console.log(Object.isFrozen(o.inner.list));
```

**20.** Чи зупинить `freeze` зміну `#поля`?

```js
class A { #n = 0; inc() { return ++this.#n; } }
console.log(Object.freeze(new A()).inc());
```

**21.** Чи зупинить `freeze` зміну `Map`?

```js
const m = Object.freeze(new Map());
m.set('a', 1);
console.log(m.size);
```

**22.** Незмінна точка.

```js
class Point { constructor(x, y) { this.x = x; this.y = y; Object.freeze(this); } withX(x) { return new Point(x, this.y); } }
const p = new Point(1, 2), q = p.withX(5);
console.log(p.x, q.x, q.y);
```

### Рівень 4. Напишіть

**23.** Стек із приватним масивом.

```js
class Stack { #items = []; push(x) { this.#items.push(x); return this; } pop() { if (!this.#items.length) throw new Error('Stack is empty'); return this.#items.pop(); } peek() { return this.#items.at(-1); } get size() { return this.#items.length; } }
const s = new Stack().push(1).push(2);
console.log(s.pop(), s.peek(), s.size);
```

**24.** Те саме замиканням.

```js
const createStack = () => { const items = []; return { push: (x) => items.push(x), pop: () => items.pop(), get size() { return items.length; } }; };
const s = createStack();
s.push(1); s.push(2);
console.log(s.pop(), s.size, s.items);
```

**25.** Світлофор, який не перескакує.

```js
class Light { static #next = { green: 'yellow', yellow: 'red', red: 'green' }; #color = 'red'; get color() { return this.#color; } next() { this.#color = Light.#next[this.#color]; return this; } }
console.log(new Light().next().color, new Light().next().next().color);
```

**26.** Замовлення зі станами й дозволеними переходами.

```js
class Order { static #moves = { new: ['paid', 'cancelled'], paid: ['shipped'], shipped: [], cancelled: [] }; #status = 'new'; get status() { return this.#status; } to(status) { if (!Order.#moves[this.#status].includes(status)) throw new Error(`${this.#status} -> ${status}`); this.#status = status; return this; } }
const o = new Order().to('paid').to('shipped');
try { o.to('cancelled'); } catch (e) { console.log(o.status, '|', e.message); }
```

**27.** Відсортований список, який завжди відсортований.

```js
class Sorted { #a = []; add(x) { let lo = 0, hi = this.#a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (this.#a[mid] <= x) lo = mid + 1; else hi = mid; } this.#a.splice(lo, 0, x); return this; } toArray() { return [...this.#a]; } }
console.log(new Sorted().add(5).add(1).add(3).toArray());
```

**28.** Обмеження спроб входу.

```js
class Login { #left = 3; #pin; constructor(pin) { this.#pin = pin; } try(pin) { if (this.#left === 0) return 'locked'; if (pin === this.#pin) { this.#left = 3; return 'ok'; } this.#left--; return this.#left ? `left ${this.#left}` : 'locked'; } }
const l = new Login('7');
console.log(['1', '2', '3', '7'].map((x) => l.try(x)));
```

**29.** Переказ «усе або нічого».

```js
class Account { #b; constructor(b) { this.#b = b; } get balance() { return this.#b; } static transfer(from, to, sum) { if (!(sum > 0) || from.#b < sum) throw new Error('rejected'); from.#b -= sum; to.#b += sum; } }
const a = new Account(100), b = new Account(0);
Account.transfer(a, b, 30);
try { Account.transfer(a, b, 500); } catch (e) { console.log(e.message, a.balance, b.balance); }
```

**30.** Виправте гонку: резерв до `await`.

```js
class Seats { #free = 1; async book() { if (this.#free === 0) return 'full'; this.#free--; await null; return 'booked'; } }
const s = new Seats();
Promise.all([s.book(), s.book()]).then((r) => console.log(r));
```

### Рівень 5. Судження

**31.** Чому «getter і setter на кожне поле» — не інкапсуляція?

**32.** `private` чи `#` для токена доступу?

**33.** Клас має `isLoading`, `isError`, `data`. Як прибрати неможливі стани?

**34.** `order.customer.address.city = 'Kyiv'` в обробнику кнопки. Що змінити?

**35.** Чи порушує Закон Деметри `users.filter(f).map(g).join(', ')`?

**36.** Два сервіси пишуть в одну таблицю. Де тут порушення?

### Відповіді

1. Твердження про об'єкт, істинне щоразу, коли на нього дивляться ззовні. Наприклад, «баланс не від'ємний».
2. `10 [ 'balance', '#balance' ]` — з'явилися дві нові звичайні властивості, приватна не змінилася
3. `SyntaxError` — помилка розбору: код навіть не почне виконуватися
4. `{"open":2} [ 'open' ] 1`.
5. `1` — ні, це лише домовленість
6. `true false false`.
7. `2 undefined`.
8. `TypeError`.
9. `true`.
10. `1 2` — два різні поля
11. `TypeError` — `this` — проксі, а поля в ньому немає
12. `TypeError 7` — у `B` власного `#n` немає; звертайтеся через ім'я класу
13. `SyntaxError`.
14. `real`.
15. `[ 1, 2 ]` — ні: віддано саме посилання
16. `[ 1 ]`.
17. `2026` — копія на вході й на виході
18. `{ a: 1, inner: { b: 9 } }` — нестрогий режим мовчить; заморожено лише верхній рівень
19. `true`.
20. `1` — ні: `freeze` стосується звичайних властивостей
21. `1` — ні: записи лежать у прихованій комірці
22. `1 5 2`.
23. `2 1 1`.
24. `2 1 undefined`.
25. `green yellow` — замість `setColor` — лише дозволений перехід
26. `shipped | shipped -> cancelled`.
27. `[ 1, 3, 5 ]`.
28. `[ 'left 2', 'left 1', 'locked', 'locked' ]`.
29. `rejected 70 30` — статичний метод бачить приватне обох рахунків
30. `[ 'booked', 'full' ]`.
31. Стан так само може змінити будь-хто на будь-що, інваріант ніхто не береже. Це публічне поле з довшим записом.
32. `#`: він не потрапить у JSON і журнали. Але краще взагалі не тримати токен там, де об'єкт показують назовні.
33. Об'єднання з міткою: `loading`, `failed` з помилкою, `ready` з даними.
34. Попросити замовлення: `order.changeCity('Kyiv')`. Воно знає, чи можна це робити після відправлення.
35. Ні. Кожен крок повертає звичайні дані, нікому не залазять у нутрощі.
36. Таблиця — публічний стан: кожен сервіс може обійти правила іншого. Власник має бути один, решта просить через нього.
