# I — розділення інтерфейсів

Пульт від телевізора має п'ятдесят кнопок, а бабуся користується трьома. Решта сорок сім не просто зайві — вони **заважають**: натиснеш не ту, і зникла мова. Добрий пульт для бабусі — три кнопки. **Принцип розділення інтерфейсів** (*Interface Segregation Principle*, ISP) — давати кожному рівно ті кнопки, якими він користується.

Пов'язані нотатки: [[SOLID — зміст]], [01-single-responsibility.md](01-single-responsibility.md), [03-liskov-substitution.md](03-liskov-substitution.md), [05-dependency-inversion.md](05-dependency-inversion.md), [union-and-intersection-types.md](../../typescript/union-and-intersection-types.md).

---

## 1. Що насправді сказано

> Клієнт не повинен залежати від методів, якими не користується.

**Клієнт** тут — код, що **викликає**. Увесь принцип дивиться з його боку: не «що вміє цей клас?», а «**що потрібно цій функції?**»

Роберт Мартін вивів його, працюючи з програмою для копірів Xerox: один клас `Job` обслуговував і друк, і скріплювання, і факс. Правка заради скріплювання змушувала перезбирати все.

У JavaScript перезбирання не болить, але болить інше:

- **реалізації** мусять писати заглушки;
- **тести** мусять підробляти дванадцять методів заради одного;
- **читач** не бачить, що функції справді потрібно;
- **зміна** сигнатури, якою ви не користуєтеся, ламає вам компіляцію.

## 2. Товстий інтерфейс

```ts
interface Device {
  print(text: string): string;
  scan(): string;
  fax(number: string): string;
}
class SimplePrinter implements Device {
  print(text: string) {
    return `printed ${text}`;
  }
  scan(): string {
    throw new Error('cannot scan');
  }
  fax(): string {
    throw new Error('cannot fax');
  }
}

const device: Device = new SimplePrinter();
try {
  console.log(device.print('a'), device.scan());
} catch (error) {
  console.log((error as Error).message);
}
```

```
cannot scan
```

Тип **бреше**: обіцяє сканування, якого немає. Компілятор міг попередити, а натомість помилка чекає на користувача. Це водночас порушення LSP: товсті інтерфейси їх і породжують.

## 3. Ролі

```ts
interface Printer {
  print(text: string): string;
}
interface Scanner {
  scan(): string;
}

const simple: Printer = { print: (text) => `printed ${text}` };
const office: Printer & Scanner = { print: (text) => `printed ${text}`, scan: () => 'page' };

const printAll = (printer: Printer, texts: string[]) => texts.map((text) => printer.print(text));
const copy = (device: Printer & Scanner) => device.print(device.scan());

console.log(printAll(simple, ['a', 'b']), printAll(office, ['c']));
console.log(copy(office));
```

```
[ 'printed a', 'printed b' ] [ 'printed c' ]
printed page
```

Тепер `copy(simple)` не скомпілюється — помилку перенесено з роботи програми на момент написання:

```ts
interface Printer {
  print(text: string): string;
}
interface Scanner {
  scan(): string;
}
const simple: Printer = { print: (text) => text };
const copy = (device: Printer & Scanner) => device.print(device.scan());
copy(simple);
```

```
Argument of type 'Printer' is not assignable to parameter of type 'Printer & Scanner'.
```

Потрібні дві ролі — поєднайте їх через `&` саме там, де потрібні обидві. Нового товстого інтерфейсу заводити не треба.

## 4. Інтерфейс належить тому, хто кличе

Є два способи з'явитися на світ:

- **Від класу:** узяти всі публічні методи `UserService` і назвати це `IUserService`. Такий інтерфейс нічого не розділяє: він повторює клас.
- **Від клієнта:** функція каже, що їй потрібно. Клас про це може й не знати.

TypeScript має **структурну** типізацію: підходить усе, що має потрібну форму, без жодного `implements`. Тому другий спосіб тут нічого не коштує:

```ts
class UserService {
  #names = new Map([[1, 'Ann']]);
  getName(id: number) {
    return this.#names.get(id);
  }
  rename(id: number, name: string) {
    this.#names.set(id, name);
  }
  remove(id: number) {
    this.#names.delete(id);
  }
}

const greet = (users: { getName(id: number): string | undefined }, id: number) => `Hello, ${users.getName(id) ?? 'guest'}!`;

console.log(greet(new UserService(), 1));
console.log(greet({ getName: () => 'Test' }, 1));
```

```
Hello, Ann!
Hello, Test!
```

З підпису `greet` видно, що вона **не** перейменує й **не** видалить користувача. А підробка для тесту — один рядок.

## 5. Те саме для даних

Функція, що приймає цілого `User`, залежить від усіх його полів:

```ts
type User = { id: number; name: string; email: string; passwordHash: string };

const initials = ({ name }: Pick<User, 'name'>) => name.split(' ').map((word) => word[0]).join('');
console.log(initials({ name: 'Ann Lee' }));

const user: User = { id: 1, name: 'Ann Lee', email: 'ann@example.com', passwordHash: 'x1' };
const toPublic = ({ id, name }: User) => ({ id, name });
const typedOnly: Pick<User, 'id' | 'name'> = user;
console.log(JSON.stringify(toPublic(user)));
console.log(JSON.stringify(typedOnly));
```

```
AL
{"id":1,"name":"Ann Lee"}
{"id":1,"name":"Ann Lee","email":"ann@example.com","passwordHash":"x1"}
```

**Останній рядок — пастка.** `Pick` звужує **тип**, а не **об'єкт**: `passwordHash` нікуди не подівся й полетить у відповідь. Там, де дані залишають вашу програму, звужуйте **значення** — як `toPublic`.

Що обрати для параметра:

| Потрібно | Пишіть |
|---|---|
| одне-два прості значення | `sendMail(email, text)` |
| кілька полів одного об'єкта | `Pick<User, 'name' \| 'email'>` |
| справді весь об'єкт | `User` |

## 6. Читання окремо від запису

Найкорисніший поділ у застосунках. Більшість коду лише **читає**:

```ts
type Product = { id: string; price: number };

interface ProductReader {
  find: (id: string) => Product | undefined;
}
interface ProductWriter {
  save: (product: Product) => void;
}

const createProducts = (): ProductReader & ProductWriter => {
  const map = new Map<string, Product>();
  return { find: (id) => map.get(id), save: (product) => { map.set(product.id, product); } };
};

const cartTotal = (products: ProductReader, ids: string[]) =>
  ids.reduce((sum, id) => sum + (products.find(id)?.price ?? 0), 0);
const importProducts = (products: ProductWriter, list: Product[]) => list.forEach((p) => products.save(p));

const products = createProducts();
importProducts(products, [{ id: 'a', price: 5 }, { id: 'b', price: 7 }]);
console.log(cartTotal(products, ['a', 'b', 'x']));
```

```
12
```

`cartTotal` **не може** зіпсувати каталог. Читачеві легко підкласти кеш чи копію бази. Та сама думка стоїть за `readonly T[]`, `ReadonlyMap` і `ReadonlySet`.

## 7. Необов'язкові методи

`scan?(): string` виглядає як компроміс, але це той самий товстий інтерфейс із ввічливим обличчям: кожен клієнт мусить перевіряти. Якщо здатність дізнаються лише під час роботи, зробіть перевірку **одним** захисником типу:

```ts
interface Printer {
  print(text: string): string;
}
interface Scanner {
  scan(): string;
}
const canScan = (device: Printer): device is Printer & Scanner =>
  'scan' in device && typeof device.scan === 'function';

const devices: Printer[] = [
  { print: (text) => text },
  Object.assign({ print: (text: string) => text }, { scan: () => 'page' }),
];
console.log(devices.map((device) => (canScan(device) ? device.scan() : 'no scanner')));
```

```
[ 'no scanner', 'page' ]
```

## 8. Де ще працює цей принцип

- **React.** `<Avatar user={user} />` залежить від форми всього користувача й перемальовується за будь-якої його зміни. `<Avatar src={user.photo} name={user.name} />` — лише від двох значень. Те саме з величезним контекстом: розділіть його на кілька.
- **Хуки.** Хук, що повертає п'ятнадцять полів, просить розділити його.
- **HTTP.** Одна відповідь «на всі випадки» змушує телефон вантажити те, що потрібно лише адмінці. Звідси GraphQL і окремий шар для кожного клієнта (*backend for frontend*).
- **Модулі.** Файл, який експортує все підряд, тягне за собою залежності, яких ви не просили.
- **Права доступу.** Ключ «лише читання» — ISP, доведений до безпеки. Дайте сервісові рівно те, що йому потрібно, — і викрадений ключ наробить менше лиха.

## 9. Коли зупинитися

П'ять інтерфейсів по одному методу, які **завжди** вживають разом, — теж погано: читач збирає їх докупи щоразу наново.

- Ділять за **ролями клієнтів**, а не за методами.
- `find`, `list`, `count` потрібні одному колу людей — це одна роль.
- Клієнт один — поділ ще нічого не дає.

**ISP і SRP.** SRP дивиться зсередини: з яких причин змінюється модуль. ISP — ззовні: хто чим користується. Клас з однією відповідальністю може мати дві ролі: каталог для читачів і той самий каталог для імпорту.

## 10. Кілька способів думати

| Модель | Питання |
|---|---|
| **Пульт** | скільки кнопок потрібно саме цій людині? |
| **Перепустка** | які двері відчинить ця картка? |
| **Підробка** | скільки методів треба вигадати заради тесту? |
| **Меню** | чи не змушую я замовити комплекс заради супу? |

## 11. Ключовий приклад: сповіщення про замовлення — трьома способами

`notifyPaid` має надіслати листа. Їй дають…

```ts
class Mailer {
  sent: string[] = [];
  connect() {}
  disconnect() {}
  setTemplate(_name: string, _html: string) {}
  send(to: string, text: string) {
    this.sent.push(`${to}: ${text}`);
  }
}

const withClass = (mailer: Mailer, email: string) => mailer.send(email, 'Paid');

interface Sender {
  send(to: string, text: string): void;
}
const withRole = (sender: Sender, email: string) => sender.send(email, 'Paid');

const withFunction = (send: (to: string, text: string) => void, email: string) => send(email, 'Paid');

const mailer = new Mailer();
withClass(mailer, 'a@example.com');
withRole(mailer, 'b@example.com');
withFunction((to, text) => mailer.send(to, text), 'c@example.com');
console.log(mailer.sent);

const seen: string[] = [];
withRole({ send: (to) => { seen.push(to); } }, 'test');
withFunction((to) => { seen.push(to); }, 'test');
console.log(seen);
```

```
[ 'a@example.com: Paid', 'b@example.com: Paid', 'c@example.com: Paid' ]
[ 'test', 'test' ]
```

**Спосіб 1 — увесь клас** ✓ працює, але функція могла б і роз'єднати пошту, а для тесту треба ціла `Mailer`.

**Спосіб 2 — роль** ✓. Видно, що потрібно. SMS підійде без змін.

**Спосіб 3 — функція** ✓. Роль з одного методу — це просто функція. У JavaScript найвужчий інтерфейс безкоштовний.

**Урок:** просіть **найменше**, з чим можете виконати роботу. Один метод — функція. Кілька пов'язаних — роль. Увесь клас — майже ніколи.

## Передбачте

1. `interface Shape { area(): number; draw(): void }`, а звіт рахує лише площі. Що просити у звіту? 2. `Pick<User, 'name'>` у параметрі, а передали повного користувача. Чи скомпілюється? 3. `Array` має понад тридцять методів. Порушення?

*Міркування:* 1 — `{ area(): number }`. 2 — так: зайві поля змінної не заважають. 3 — ні, поки **ваші функції** не просять цілий масив, коли їм досить `Iterable<T>` або `readonly T[]`.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Методи-заглушки з винятком | менші ролі |
| `IUserService`, що повторює клас | інтерфейс від клієнта |
| `scan?()` на всяк випадок | окрема роль і захисник типу |
| `Pick` як захист секретів | створити новий об'єкт |
| Передати `User` заради `name` | передати `name` |
| По інтерфейсу на кожен метод | за ролями клієнтів |

## Коротко

- Дивіться з боку того, хто кличе: що йому потрібно?
- Товстий інтерфейс народжує заглушки, а ті — порушення LSP.
- У TypeScript форма перевіряється структурно, тож вузький параметр не коштує нічого.
- Читання й запис — перший кандидат на поділ.
- Тип звужує погляд, а не дані: секрети прибирайте зі значення.
- Роль з одного методу — функція.

---

## Задачі для закріплення

20 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Код задач — звичайний JavaScript для Node.js 24.

### Рівень 1. Основи

**1.** Сформулюйте ISP.

**2.** Хто такий «клієнт» у цьому принципі?

**3.** Що отримає клієнт товстого інтерфейсу?

```js
const printer = { print: () => 'ok', scan() { throw new Error('not supported'); } };
try { console.log(printer.print(), printer.scan()); } catch (error) { console.log(error.message); }
```

**4.** Складіть пристрій із ролей.

```js
const printer = { print: (x) => `print ${x}` };
const scanner = { scan: () => 'page' };
const office = { ...printer, ...scanner };
console.log(office.print(office.scan()), Object.keys(printer));
```

**5.** Чим ISP відрізняється від SRP?

### Рівень 2. Звузьте

**6.** `sendReport` потребує лише `send`.

```js
const sendReport = (send, text) => send(`report: ${text}`);
console.log(sendReport((x) => x.toUpperCase(), 'q1'));
```

**7.** Функція рахує суму елементів. Що просити: `Array` чи щось вужче?

```js
const sum = (items) => { let total = 0; for (const x of items) total += x; return total; };
console.log(sum([1, 2]), sum(new Set([3, 4])), sum((function* () { yield 5; })()));
```

**8.** Виріжте роль читача з повного об'єкта.

```js
const asReader = (store) => ({ get: (key) => store.get(key) });
const reader = asReader(new Map([['a', 1]]));
console.log(reader.get('a'), 'set' in reader);
```

**9.** Чи захистить `Pick<User, 'name'>` пароль у `JSON.stringify`?

**10.** Створіть безпечну відповідь.

```js
const toPublic = ({ id, name }) => ({ id, name });
console.log(JSON.stringify(toPublic({ id: 1, name: 'Ann', passwordHash: 'x' })));
```

### Рівень 3. Судження

**11.** П'ять інтерфейсів по методу, які всі вживають разом. Що не так?

**12.** `IOrderService` з усіма методами `OrderService` і єдиною реалізацією. Що дає?

**13.** Компонент отримує цілого `user`, а показує фото. Наслідки?

**14.** Чому ключ «лише читання» — той самий принцип?

**15.** `scan?(): string` — чим погано?

### Рівень 4. Практика

**16.** Захисник здатності.

```js
const can = (object, ...methods) => methods.every((name) => typeof object?.[name] === 'function');
console.log(can({ print() {} }, 'print'), can({ print() {} }, 'print', 'scan'), can(null, 'print'));
```

**17.** Розділіть контекст: читач і писар одного стану.

```js
const createCounter = () => { let n = 0; return [{ get: () => n }, { increment: () => { n++; } }]; };
const [reader, writer] = createCounter();
writer.increment();
console.log(reader.get(), Object.keys(reader), Object.keys(writer));
```

**18.** Скільки методів у підробці для `notify`, яка просить лише `send`?

```js
const notify = ({ send }, to) => send(to, 'Paid');
const calls = [];
notify({ send: (...args) => calls.push(args) }, 'ann');
console.log(calls);
```

**19.** Сервіс А змінив підпис методу `fax`, а не скомпілювався ваш друк. Чому?

**20.** Товстий інтерфейс чужої бібліотеки змінити не можна. Що робити?

### Відповіді

1. Клієнт не повинен залежати від методів, якими не користується.
2. Код, що викликає методи, а не людина й не реалізація.
3. `not supported` — помилку під час роботи замість помилки компіляції
4. `print page [ 'print' ]`.
5. SRP — про причини змін усередині модуля, ISP — про те, чим користуються ззовні.
6. `REPORT: Q1` — роль з одного методу — функція
7. `3 7 5` — досить того, що можна обійти: `Iterable<number>`
8. `1 false`.
9. Ні: тип зникає під час роботи. Треба створити новий об'єкт з потрібними полями.
10. `{"id":1,"name":"Ann"}` — перелік дозволеного надійніший за перелік забороненого
11. Поділ не відповідає жодному клієнтові. Злийте в одну роль.
12. Майже нічого: клієнти й далі залежать від усього. Опишіть ролі від клієнтів.
13. Перемальовується за будь-якої зміни користувача, і його важко вжити деінде. Передайте `src`.
14. Клієнтові дають рівно потрібну здатність, тож зайвого він не зробить ні помилково, ні навмисне.
15. Перевірку мусить робити кожен клієнт, і хтось забуде. Краще окрема роль.
16. `true false false`.
17. `1 [ 'get' ] [ 'increment' ]`.
18. `[ [ 'ann', 'Paid' ] ]` — один
19. Ви залежите від товстого інтерфейсу, хоч факсом не користуєтеся. Просіть лише `Printer`.
20. Описати власну вузьку роль і написати маленький адаптер, який її виконує через бібліотеку.
