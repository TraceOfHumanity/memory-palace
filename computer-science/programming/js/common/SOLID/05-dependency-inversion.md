# D — інверсія залежностей

Лампа не припаяна до електростанції. Між ними — стандарт розетки. Станцію можна змінити з вугільної на сонячну, і лампа не помітить; лампу — на чайник, і станція не помітить. Обидві залежать від **домовленості**, а не одна від одної. **Принцип інверсії залежностей** (*Dependency Inversion Principle*, DIP) — про те, щоб важливе не було припаяне до дрібного.

Пов'язані нотатки: [[SOLID — зміст]], [02-open-closed.md](02-open-closed.md), [04-interface-segregation.md](04-interface-segregation.md), [dependency-injection.md](../../patterns/dependency-injection.md) (техніка й контейнери).

---

## 1. Що насправді сказано

> 1. Модулі верхнього рівня не повинні залежати від модулів нижнього. Обидва мають залежати від **абстракцій**.
> 2. Абстракції не повинні залежати від деталей. Деталі мають залежати від абстракцій.

- **Верхній рівень** — *навіщо*: правила, заради яких програму пишуть. «Не продавати більше, ніж є на складі».
- **Нижній рівень** — *чим*: PostgreSQL, HTTP, пошта, годинник.

Правила живуть роками, техніка змінюється. Якщо правила імпортують техніку, кожна зміна драйвера стукає в найцінніший код.

## 2. Що саме перевертають

Є дві різні стрілки, і їх треба бачити окремо:

- **хто кого викликає** під час роботи;
- **хто кого імпортує** в коді.

```
Before
  call:    orders -> postgres
  import:  orders -> postgres

After
  call:    orders -> postgres
  import:  orders <- postgres
```

Виклик лишився тим самим: замовлення так само пишуть у базу. **Перевернувся імпорт.** Інтерфейс лежить **поруч із правилами**, і вже база імпортує його, щоб виконати:

```
orders/
  place-order.ts        rules
  order-store.ts        interface OrderStore, owned by the rules
infrastructure/
  postgres-orders.ts    imports ../orders/order-store.ts
main.ts                 knows both and connects them
```

Інтерфейс, що лежить у `infrastructure/` і повторює методи драйвера, нічого не перевертає.

## 3. До й після

```ts
class PostgresClient {
  query(sql: string, params: unknown[]) {
    return `${sql} ${JSON.stringify(params)}`;
  }
}
class OrderService {
  #db = new PostgresClient();
  place(sku: string, count: number) {
    if (count < 1) throw new Error('nothing to order');
    return this.#db.query('insert into orders values ($1, $2)', [sku, count]);
  }
}
console.log(new OrderService().place('tea', 2));
```

```
insert into orders values ($1, $2) ["tea",2]
```

Щоб перевірити правило «не менше одного», потрібна база. `new` усередині — це клей: залежність **схована**, підмінити її не можна.

```ts
type Order = { sku: string; count: number };
interface OrderStore {
  inStock: (sku: string) => Promise<number>;
  save: (order: Order) => Promise<void>;
}

const createPlaceOrder = (store: OrderStore) => async (order: Order) => {
  if (order.count < 1) throw new Error('nothing to order');
  if (await store.inStock(order.sku) < order.count) throw new Error('not enough');
  await store.save(order);
  return `ordered ${order.count} ${order.sku}`;
};

const createMemoryStore = (stock: Record<string, number>) => {
  const orders: Order[] = [];
  const store: OrderStore = {
    inStock: async (sku) => stock[sku] ?? 0,
    save: async (order) => {
      stock[order.sku] -= order.count;
      orders.push(order);
    },
  };
  return { store, orders };
};

const { store, orders } = createMemoryStore({ tea: 3 });
const placeOrder = createPlaceOrder(store);
console.log(await placeOrder({ sku: 'tea', count: 2 }));
await placeOrder({ sku: 'tea', count: 2 }).catch((error: Error) => console.log(error.message));
console.log(orders);
```

```
ordered 2 tea
not enough
[ { sku: 'tea', count: 2 } ]
```

`OrderStore` говорить мовою **правил**: «скільки на складі», «зберегти замовлення». Жодного SQL. І помітьте: класів немає. Принцип виконує звичайна функція, що отримала залежність.

(У справжній базі між перевіркою й записом може втрутитися інший покупець — потрібна одна дія `reserve`. Договір формулюють так, щоб його **можна** було виконати правильно.)

## 4. Чотири способи передати залежність

| Спосіб | Приклад | Коли |
|---|---|---|
| Конструктор | `new OrderService(store)` | об'єкт із кількома методами |
| Фабрика-замикання | `createPlaceOrder(store)` | одна дія |
| Параметр | `isExpired(token, now)` | чиста функція, просте значення |
| Типове значення | `load(id, http = fetch)` | утиліти; у бою типове, у тесті інше |

Чого уникати:

- **Властивість потім:** `service.store = store`. Між створенням і присвоєнням об'єкт зламаний.
- **Глобальний локатор:** `container.get('store')` усередині правил. Залежність знову схована, тепер у контейнері. Це *service locator*.
- **Глобальна змінна модуля.** `import { db } from './db'` — той самий клей, що й `new`.

## 5. Точка складання

Десь конкретне таки треба назвати. Це місце — **точка складання** (*composition root*): зазвичай `main.ts`. Одне на програму.

```ts
type Env = { STORE: 'memory' | 'log' };
interface NoteStore {
  save: (text: string) => void;
}

const memoryStore = (): NoteStore & { all: string[] } => {
  const all: string[] = [];
  return { all, save: (text) => { all.push(text); } };
};
const logStore = (print: (line: string) => void): NoteStore => ({ save: (text) => print(`saved: ${text}`) });
const createAddNote = (store: NoteStore, now: () => Date) => (text: string) =>
  store.save(`${now().toISOString().slice(0, 10)} ${text}`);

const compose = (env: Env, now = () => new Date()) => {
  const store = env.STORE === 'log' ? logStore(console.log) : memoryStore();
  return { addNote: createAddNote(store, now) };
};

const app = compose({ STORE: 'log' }, () => new Date('2026-01-02'));
app.addNote('buy tea');
```

```
saved: 2026-01-02 buy tea
```

Лише тут дозволено знати все. Тут же видно весь граф програми й тут закривають з'єднання. Контейнер (NestJS, Angular) — автоматична версія цього файла; для невеликої програми вистачить рук.

## 6. Приховані залежності: час, випадок, середовище

`new` — не єдиний клей. Функція, що сама дивиться на годинник, щоразу дає інший результат:

```ts
type Token = { expires: number };

const isExpired = (token: Token, now: number) => token.expires <= now;
console.log(isExpired({ expires: 1000 }, 999), isExpired({ expires: 1000 }, 1000));

const createId = (random: () => number, now: () => number) => () =>
  `${now().toString(36)}-${Math.floor(random() * 1296).toString(36).padStart(2, '0')}`;
const nextId = createId(() => 0.5, () => 1000);
console.log(nextId());
```

```
false true
rs-i0
```

Передавайте: `Date.now`, `Math.random`, `process.env`, `fetch`, `localStorage`. Випробування просте: **чи можна двічі запустити тест і отримати те саме?**

## 7. Абстракція, що протікає

Інтерфейс можна поставити, а залежність лишиться:

```ts
interface Database {
  query(sql: string): Promise<Row[]>;
}
```

Це не абстракція, а обгортка: правила й далі пишуть SQL. Ознаки протікання:

- у назвах — технологія: `sql`, `collection`, `s3Key`;
- назовні вилітають помилки драйвера: `error.code === '23505'`;
- тип результату належить бібліотеці.

Адаптер **перекладає** — і дані, і помилки:

```ts
class EmailTaken extends Error {
  override name = 'EmailTaken';
}
interface UserStore {
  add: (email: string) => Promise<void>;
}

const driver = {
  async insert(email: string) {
    if (email === 'ann@example.com') throw Object.assign(new Error('duplicate key'), { code: '23505' });
  },
};
const postgresUsers: UserStore = {
  async add(email) {
    try {
      await driver.insert(email);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new EmailTaken(email, { cause: error });
      throw error;
    }
  },
};

const register = (users: UserStore) => async (email: string) => {
  try {
    await users.add(email);
    return 'welcome';
  } catch (error) {
    if (error instanceof EmailTaken) return 'this email is taken';
    throw error;
  }
};
console.log(await register(postgresUsers)('ann@example.com'), '|', await register(postgresUsers)('bob@example.com'));
```

```
this email is taken | welcome
```

`23505` — код PostgreSQL для порушення унікальності — далі адаптера не проходить.

## 8. Порти й адаптери

Застосуйте DIP до всієї програми — і отримаєте **гексагональну архітектуру**. Середина (правила) нікого не імпортує назовні.

| | Вхід: хто кличе нас | Вихід: кого кличемо ми |
|---|---|---|
| **Порт** (домовленість) | `placeOrder(order)` | `OrderStore`, `Mailer`, `Clock` |
| **Адаптер** (техніка) | HTTP, командний рядок, черга, **тест** | PostgreSQL, SMTP, годинник, **підробка** |

Тест — просто ще один адаптер. Чиста й цибулева архітектури — та сама думка: **залежності дивляться всередину**.

## 9. Коли не треба

Абстракція захищає від **мінливого**. Від сталого захищати не потрібно:

- `Array`, `Map`, `Math`, `JSON` — не змінять;
- чисті функції — їх не треба підміняти, навіть у тестах;
- маленький скрипт — перепишете швидше, ніж спроєктуєте.

Ціна реальна: «перейти до визначення» веде в інтерфейс, а не в код. Привід заводити інтерфейс — один із трьох: **друга реалізація**, **межа з зовнішнім світом**, **тест без повільного чи платного**.

«А раптом ми змінимо базу» — слабкий аргумент: бази змінюють рідко. Сильний — «хочу перевірити правила за мілісекунди».

## 10. Коло залежностей

`orders` імпортує `payments`, а `payments` — `orders`. У JavaScript це ще й пастка: під час завантаження один із модулів побачить недоготовлений інший. Інверсія розриває коло: нехай `payments` попросить **функцію**.

```ts
type OnPaid = (orderId: number) => void;
const createPayments = (onPaid: OnPaid) => ({
  pay(orderId: number) {
    onPaid(orderId);
  },
});
const createOrders = () => {
  const paid = new Set<number>();
  return { markPaid: (id: number) => { paid.add(id); }, isPaid: (id: number) => paid.has(id) };
};

const orders = createOrders();
const payments = createPayments(orders.markPaid);
payments.pay(7);
console.log(orders.isPaid(7), orders.isPaid(8));
```

```
true false
```

## 11. DIP, DI, IoC

| | Що це | Питання |
|---|---|---|
| **DIP** | принцип | хто кого **імпортує**? |
| **DI** | техніка | хто кому **передає**? |
| **IoC** | ширша ідея | хто кого **викликає**? «Не дзвоніть нам, ми зателефонуємо» |

Можна мати DI **без** DIP: передати в конструктор конкретний `PostgresClient`. Підмінити вже легше, але правила й далі знають про SQL.

**У TypeScript інтерфейси зникають** після компіляції, тому контейнер не може шукати залежність за інтерфейсом. Звідси жетони: `Symbol('OrderStore')` або абстрактний клас, який лишається під час роботи.

## 12. Кілька способів думати

| Модель | Питання |
|---|---|
| **Розетка** | чи можна вимкнути станцію, не розбираючи лампи? |
| **Напрям імпорту** | чи є в правилах `import` техніки? |
| **Начальник** | хто диктує форму договору: правила чи драйвер? |
| **Секундомір** | чи перевірю правила за мілісекунди, без мережі? |

## 13. Ключовий приклад: курс валют — трьома способами

Правило: сума в гривнях, округлена до копійок. Курс живе на чужому сервері.

```ts
type GetRate = (currency: string) => Promise<number>;
const remote: GetRate = async (currency) => ({ USD: 41.257, EUR: 47.9 })[currency] ?? Promise.reject(new Error('unknown'));

const convertGlued = async (sum: number, currency: string) =>
  Math.round(sum * await remote(currency) * 100) / 100;

const createConvert = (getRate: GetRate) => async (sum: number, currency: string) =>
  Math.round(sum * await getRate(currency) * 100) / 100;

const toHryvnia = (sum: number, rate: number) => Math.round(sum * rate * 100) / 100;

console.log(await convertGlued(10, 'USD'));

const convert = createConvert(async () => 2);
console.log(await convert(10, 'USD'), await createConvert(remote)(10, 'USD'));

console.log(toHryvnia(10, 2), toHryvnia(10, await remote('USD')));
```

```
412.57
20 412.57
20 412.57
```

**Спосіб 1 — припаяно** ✓ працює, але тест залежить від чужого сервера й сьогоднішнього курсу.

**Спосіб 2 — інверсія** ✓. Залежність попросили як функцію. Кеш, інший банк чи підробка — без змін у правилі.

**Спосіб 3 — залежність зникла** ✓. Правилу потрібен не «спосіб дізнатися курс», а **число**. Хто його добув, правило не обходить.

**Урок:** перш ніж вигадувати інтерфейс, спитайте, чи не можна передати **готове значення**. Найкраща залежність — та, якої немає. Інтерфейс потрібен, коли правило саме вирішує, **чи** й **коли** звертатися назовні.

## Передбачте

1. У правил є `import type { PoolClient } from 'pg'` — лише тип. Чи дотримано DIP? 2. Конструктор приймає дев'ять залежностей. Про що це? 3. Інтерфейс `Clock` з методом `now()` чи параметр `now: number`?

*Міркування:* 1 — ні: форму договору диктує драйвер. 2 — радше про SRP: клас робить забагато, а DI лише зробила це видимим. 3 — параметр, якщо час потрібен раз; `Clock`, якщо код питає його кілька разів у процесі роботи.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `new Driver()` у правилах | попросити ззовні |
| Інтерфейс лежить поруч із драйвером | поруч із правилами |
| `query(sql)` як «абстракція» | методи мовою правил |
| Помилки драйвера летять нагору | адаптер перекладає |
| `container.get()` усередині правил | передати в конструктор |
| `Date.now()` усередині розрахунку | параметр |
| Інтерфейс до кожного класу | лише на межах і для другої реалізації |

## Коротко

- Виклик іде вниз, імпорт — угору, до правил.
- Договір формулюють правила, техніка підлаштовується.
- Передати можна конструктором, замиканням, параметром.
- Конкретне називають в одному місці — точці складання.
- Час, випадок і середовище — теж залежності.
- Найкраща залежність — готове значення.

---

## Задачі для закріплення

20 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Код задач — звичайний JavaScript для Node.js 24.

### Рівень 1. Основи

**1.** Сформулюйте DIP.

**2.** Чим DIP відрізняється від DI?

**3.** Передайте залежність через конструктор.

```js
class Service { #send; constructor(send) { this.#send = send; } notify(text) { return this.#send(text); } }
console.log(new Service((x) => `smtp ${x}`).notify('hi'), '|', new Service((x) => `sms ${x}`).notify('hi'));
```

**4.** Те саме без класу.

```js
const createNotify = (send) => (text) => send(text);
console.log(createNotify((x) => `push ${x}`)('hi'));
```

**5.** Де дозволено писати `new PostgresClient()`?

### Рівень 2. Підміна

**6.** Підробка, що записує виклики.

```js
const createNotify = (send) => (text) => send(text.trim());
const calls = [];
createNotify((x) => calls.push(x))('  hi ');
console.log(calls);
```

**7.** Типове значення параметра.

```js
const load = (id, get = (url) => `real ${url}`) => get(`/users/${id}`);
console.log(load(1), '|', load(1, (url) => `fake ${url}`));
```

**8.** Час як параметр.

```js
const greeting = (hour) => (hour < 12 ? 'morning' : 'day');
console.log(greeting(9), greeting(15));
```

**9.** Передбачуваний випадок.

```js
const pick = (list, random) => list[Math.floor(random() * list.length)];
console.log([0, 0.5, 0.99].map((x) => pick(['a', 'b', 'c'], () => x)));
```

**10.** Сховище в пам'яті.

```js
const nameOf = (users) => (id) => users.find(id)?.name ?? 'unknown';
const memory = (rows) => ({ find: (id) => rows.find((row) => row.id === id) });
const getName = nameOf(memory([{ id: 1, name: 'Ann' }]));
console.log(getName(1), getName(2));
```

### Рівень 3. Судження

**11.** `interface Database { query(sql: string): Row[] }` у правилах. Чи це DIP?

**12.** Інтерфейс лежить у теці з драйвером. Чому це важливо?

**13.** Чи треба ховати `Math.max` за інтерфейсом?

**14.** Конструктор із дев'ятьма залежностями. Перша думка?

**15.** Чому `container.get('mailer')` усередині правил — погано?

### Рівень 4. Практика

**16.** Простий контейнер з одним екземпляром і захистом від кола.

```js
const createContainer = (factories) => { const ready = new Map(); const path = []; const get = (name) => { if (ready.has(name)) return ready.get(name); if (path.includes(name)) throw new Error(`cycle: ${[...path, name].join(' -> ')}`); path.push(name); try { const value = factories[name](get); ready.set(name, value); return value; } finally { path.pop(); } }; return get; };
const get = createContainer({ db: () => ({ n: 42 }), service: (get) => ({ run: () => get('db').n }), a: (get) => get('b'), b: (get) => get('a') });
console.log(get('service').run(), get('db') === get('db'));
try { get('a'); } catch (error) { console.log(error.message); }
```

**17.** Адаптер, що перекладає помилку.

```js
const api = { get: () => { throw Object.assign(new Error('x'), { status: 404 }); } };
const users = { find: (id) => { try { return api.get(id); } catch (error) { if (error.status === 404) return undefined; throw error; } } };
console.log(users.find(1));
```

**18.** Кеш, про який ніхто не знає.

```js
const cached = (getRate) => { const map = new Map(); return (key) => { if (!map.has(key)) map.set(key, getRate(key)); return map.get(key); }; };
let calls = 0;
const getRate = cached(() => { calls++; return 41; });
console.log(getRate('USD'), getRate('USD'), calls);
```

**19.** Правило викликає `getRate` рівно раз на початку. Що спростити?

**20.** `orders` і `payments` імпортують один одного. Як розірвати коло?

### Відповіді

1. Правила й техніка залежать від спільної домовленості, а домовленість формулюють правила.
2. DIP — принцип, про напрям імпорту. DI — техніка передавання залежностей ззовні. DI можна вжити й без DIP.
3. `smtp hi | sms hi`.
4. `push hi`.
5. У точці складання, зазвичай у головному файлі.
6. `[ 'hi' ]`.
7. `real /users/1 | fake /users/1`.
8. `morning day`.
9. `[ 'a', 'b', 'c' ]`.
10. `Ann unknown`.
11. Ні: правила далі говорять мовою SQL. Потрібні методи мовою правил, як-от `findOverdueInvoices()`.
12. Правила імпортують із техніки, стрілку не перевернуто.
13. Ні: він сталий, чистий і швидкий.
14. Клас має забагато відповідальностей. Ховати їх у контейнер — лікувати симптом.
15. Залежність не видно з підпису, а тест мусить готувати контейнер.
16. `42 true; cycle: a -> b -> a`.
17. `undefined` — правила не знають про HTTP
18. `41 41 1` — форма та сама, тож правило не змінилося
19. Передати готове число. Тоді функція стає чистою й синхронною.
20. Один із них просить функцію або подію, а з'єднує їх головний файл.
