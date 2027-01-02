# Dependency Injection — патерн «дайте мені те, що потрібно»

Функція перевіряє, чи не скінчився термін дії купона. Вона читає `Date.now()`. Як перевірити її на 29 лютого? А сервіс, що сам створює клієнта платежів, — як запустити його в тесті, не списавши грошей? Ніяк, доки вони **самі** беруть те, від чого залежать. Dependency Injection міняє одне слово: не бере, а **отримує**.

Пов'язані нотатки: [singleton](singleton.md), [factory](factory.md), [strategy](strategy.md), [[05-dependency-inversion]], [[06 Ефекти як дані]], [[03-providers-and-dependency-injection]], [[Патерни — зміст]].

---

## 1. Що таке Dependency Injection

Dependency Injection — прийом, за якого об'єкт отримує свої залежності ззовні, а не створює й не шукає їх сам.

Залежність — усе, без чого код не працює і чого він не робить сам: база, журнал, годинник, генератор випадкових чисел, інша частина програми. Кожна так чи так потрібна; питання лише, **хто її вибирає**. Якщо вибирає сам код (`new PostgresClient()` усередині), то вибір зроблено назавжди. Якщо вибирають ззовні, той самий код працює з базою, з масивом у пам'яті й із заглушкою, яка завжди падає.

Чотири близькі слова часто змішують.

| | Що це |
|---|---|
| **DI** | прийом: передати залежність параметром |
| **IoC** (інверсія керування) | ширша думка: не ви кличете, а вас; каркас вирішує «коли» |
| **DIP** (інверсія залежностей) | принцип проєктування: угоду визначає той, хто нею **користується** |
| **DI-контейнер** | програма, що робить передавання автоматично |

DI можливий без контейнера, і найчастіше так і краще. Про DIP — окрема нотатка: [[05-dependency-inversion]].

## 2. Проблема й найпростіший лік

```js
class RealDatabase {
  find(id) {

    return { id, name: "Olya (from the real DB)" };
  }
}

class UserServiceBad {
  constructor() {
    this.db = new RealDatabase();
  }
  getName(id) {
    return this.db.find(id).name;
  }
}

console.log(new UserServiceBad().getName(1));
```

```text
Olya (from the real DB)
```

`UserServiceBad` має три вади. Його не перевірити без справжньої бази. Іншу базу не поставити, не правлячи клас. І про залежність ніщо не каже назовні: `new UserServiceBad()` виглядає невинно.

Лік — перенести `new` на один рівень вище:

```js
class UserService {
  #db;
  #logger;

  constructor(db, logger) {
    this.#db = db;
    this.#logger = logger;
  }

  getName(id) {
    this.#logger.log(`looking up user ${id}`);
    return this.#db.find(id).name;
  }
}

const consoleLogger = { log: (msg) => console.log(`[LOG] ${msg}`) };

const service = new UserService(new RealDatabase(), consoleLogger);
console.log(service.getName(1));

const inMemoryDb = { find: (id) => ({ id, name: "Test user" }) };
const silentLogger = { log: () => {} };

const testService = new UserService(inMemoryDb, silentLogger);
console.log(testService.getName(42));
```

```text
[LOG] looking up user 1
Olya (from the real DB)
Test user
```

Сервіс той самий, а світ довкола різний. Зверніть увагу: `inMemoryDb` — не екземпляр `RealDatabase` і не нащадок. У JavaScript досить, щоб об'єкт мав метод `find`; угода — це **форма**, а не клас.

## 3. Чотири способи передати

**Конструктором або фабрикою** — основний. Об'єкт народжується цілим, залежності не змінюються, а їхній перелік видно в сигнатурі.

**Замиканням** — те саме для функцій:

```js
const makeGetUserName = (db) => (id) => db.find(id).name;

const getUserName = makeGetUserName(inMemoryDb);
console.log(getUserName(5));
```

```text
Test user
```

Функція, що приймає залежності й повертає функцію, — повноцінний DI. Для більшості коду на JavaScript це природніше за клас.

**Параметром виклику** — коли залежність різна щоразу: `format(user, locale)`. Якщо доводиться прокидати той самий параметр крізь п'ять рівнів, його місце в конструкторі.

**Присвоєнням після створення** (setter injection) — останній вибір:

```js
class Reporter {
  setLogger(logger) {
    this.logger = logger;
  }
  report() {
    this.logger.log("report is ready");
  }
}
const reporter = new Reporter();
reporter.setLogger(consoleLogger);
reporter.report();
```

```text
[LOG] report is ready
```

Між `new Reporter()` і `setLogger` об'єкт недороблений. Виправдане лише для справді необов'язкового або щоб розірвати коло.

Є ще спокуса **значення за замовчуванням**: `constructor(db = new RealDatabase())`. Зручно: у роботі нічого не передають, у тестах — передають. Ціна в тому, що модуль знову імпортує конкретний клас. Для годинника (`now = Date.now`) це чудовий компроміс, для бази — ні.

## 4. Що передавати, а що ні

Якщо передавати все, сигнатури стануть нечитні. Передають те, що має хоча б одну з ознак:

- **ходить у світ**: мережа, база, файли;
- **непередбачуване**: час, випадковість, ідентифікатори;
- **буває різним**: канал, постачальник, тариф;
- **дороге або єдине**: пул, кеш.

`Math.max`, `structuredClone`, власну чисту функцію `formatPrice` передавати не треба: вони завжди дають те саме, і підміняти їх нема для чого.

Час і випадковість заслуговують окремої уваги, бо їх не вважають залежностями:

```js
const createCoupons = ({ now = Date.now, random = Math.random } = {}) => ({
  issue: (days) => ({
    code: Math.floor(random() * 1e6)
      .toString()
      .padStart(6, "0"),
    until: now() + days * 86400000,
  }),
  isValid: (coupon) => now() < coupon.until,
});
let time = Date.UTC(2028, 1, 28);
const coupons = createCoupons({ now: () => time, random: () => 0.000042 });
const coupon = coupons.issue(1);
console.log(
  coupon.code,
  new Date(coupon.until).toISOString().slice(0, 10),
  coupons.isValid(coupon),
);
time += 86400000;
console.log(coupons.isValid(coupon));
```

```text
000042 2028-02-29 true
false
```

Перевірили перехід через 28 лютого високосного року, нічого не чекаючи й не чіпаючи годинник комп'ютера.

## 5. Точка складання

Хтось усе-таки мусить викликати `new`. Це роблять в **одному** місці на вході в програму — у точці складання (composition root):

```js
const createDb = ({ url }) => ({
  url,
  find: async (id) => ({ id, name: `user ${id}` }),
  close: async () => console.log("db closed"),
});
const createMailer = ({ dryRun }) => ({
  send: async (to, text) => (dryRun ? `would send "${text}" to ${to}` : "sent"),
});
const createUsers = ({ db, mailer }) => ({
  async welcome(id) {
    const user = await db.find(id);
    return mailer.send(user.name, "welcome");
  },
});
const createApp = (config) => {
  const db = createDb({ url: config.databaseUrl });
  const mailer = createMailer({ dryRun: config.env !== "production" });
  const users = createUsers({ db, mailer });
  return { users, stop: () => db.close() };
};
const app = createApp({ env: "development", databaseUrl: "memory:" });
console.log(await app.users.welcome(5));
await app.stop();
```

```text
would send "welcome" to user 5
db closed
```

`createApp` читається як креслення: що є, хто від кого залежить, у якому порядку створюється. Змінні середовища читають **лише тут**. І тут же відповідь на питання, яке часто забувають: хто закриває те, що відкрили.

Решта файлів не імпортують одне одного по конкретику, тож напрям залежностей видно з креслення, а коло неможливо записати: `const a = createA({ b })` вимагає, щоб `b` уже існувало.

## 6. Контейнер

Коли частин сотні, креслення стає довгим. Контейнер будує його сам: кожна частина каже, що їй треба, а він створює потрібне в правильному порядку.

```js
class Container {
  #recipes = new Map();
  #instances = new Map();

  register(token, factory, { deps = [], singleton = true } = {}) {
    this.#recipes.set(token, { factory, deps, singleton });
    return this;
  }

  resolve(token, chain = []) {
    if (chain.includes(token)) {
      throw new Error(`Circular dependency: ${[...chain, token].join(" → ")}`);
    }
    const recipe = this.#recipes.get(token);
    if (!recipe) throw new Error(`Not registered: ${token}`);

    if (recipe.singleton && this.#instances.has(token)) {
      return this.#instances.get(token);
    }

    const args = recipe.deps.map((dep) => this.resolve(dep, [...chain, token]));
    const instance = recipe.factory(...args);

    if (recipe.singleton) this.#instances.set(token, instance);
    return instance;
  }
}

const container = new Container()
  .register("db", () => new RealDatabase())
  .register("logger", () => consoleLogger)
  .register("userService", (db, logger) => new UserService(db, logger), {
    deps: ["db", "logger"],
  });

const resolved = container.resolve("userService");
console.log(resolved.getName(9));

console.log(container.resolve("userService") === resolved);

const testContainer = new Container()
  .register("db", () => inMemoryDb)
  .register("logger", () => silentLogger)
  .register("userService", (db, logger) => new UserService(db, logger), {
    deps: ["db", "logger"],
  });
console.log(testContainer.resolve("userService").getName(9));
```

```text
[LOG] looking up user 9
Olya (from the real DB)
true
Test user
```

Серце — рекурсія `resolve`: щоб створити `userService`, створи спершу `db` і `logger`. Це обхід графа залежностей углиб, а `chain` — шлях, за яким помічають коло:

```js
const cyclic = new Container()
  .register("a", (b) => ({ b }), { deps: ["b"] })
  .register("b", (a) => ({ a }), { deps: ["a"] });

try {
  cyclic.resolve("a");
} catch (err) {
  console.log(err.message);
}
```

```text
Circular dependency: a → b → a
```

Коло майже завжди означає, що в двох частинах сховано третю, від якої залежать обидві. Інші виходи — подія замість виклику ([observer](observer.md)) або ліниве отримання.

**Тривалість життя.** Контейнер заразом вирішує, **скільки** екземплярів: один на застосунок, новий щоразу чи один на запит. Тут чатує відома вада — «полонений»: довгоживучий об'єкт отримав короткоживучий і тримає його вічно.

```js
const createContainer = (recipes, parent = null) => {
  const own = new Map();
  const find = (name) => recipes[name] ?? null;
  const get = (name, forLife = "request") => {
    const recipe = find(name);
    if (!recipe) throw new Error(`not registered: ${name}`);
    if (forLife === "app" && recipe.life === "request")
      throw new Error(`an app-wide service cannot hold request-scoped "${name}"`);
    if (recipe.life === "app" && parent) return parent.get(name);
    if (!own.has(name))
      own.set(name, recipe.make(new Proxy({}, { get: (_, dep) => get(dep, recipe.life) })));
    return own.get(name);
  };
  return { get, scope: () => createContainer(recipes, { get }) };
};
let users = 0;
const recipes = {
  db: { life: "app", make: () => ({ name: "db" }) },
  user: { life: "request", make: () => ({ id: ++users }) },
  cart: { life: "request", make: ({ db, user }) => ({ db, user }) },
  stats: { life: "app", make: ({ user }) => ({ user }) },
};
const app = createContainer(recipes);
const [first, second] = [app.scope(), app.scope()];
console.log(
  first.get("cart").user === first.get("user"),
  first.get("cart").user === second.get("cart").user,
  first.get("cart").db === second.get("cart").db,
);
try {
  app.get("stats");
} catch (e) {
  console.log(e.message);
}
```

```text
true false true
an app-wide service cannot hold request-scoped "user"
```

Якби перевірки не було, `stats` назавжди запам'ятав би користувача першого запиту.

**Чи потрібен контейнер?** Він додає слова-жетони, помилки під час запуску замість збирання й магію, яку треба вчити. У застосунку на тридцять частин звичайні `const` у `createApp` простіші, швидші й перевіряються типами. Контейнер беруть разом із каркасом (Nest, Angular), де він уже є, або коли частин сотні й ними керують кілька команд.

## 7. Підробки: що саме підставляти

DI — лише двері. Крізь них у тестах заходять різні гості.

| | Що робить | Коли |
|---|---|---|
| заглушка (stub) | повертає задане | потрібна відповідь |
| шпигун (spy) | запам'ятовує виклики | важливо, **що** надіслали |
| підробка (fake) | справді працює, але просто: база в `Map` | складні сценарії |
| збійна | падає, зволікає | перевірка помилок |

```js
const createNotifier = ({ users, mailer }) => async (id) => {
  const user = await users.find(id);
  if (!user) return "no user";
  try {
    await mailer.send(user.email);
    return "sent";
  } catch {
    return "will retry";
  }
};
const fakeUsers = { find: async (id) => new Map([[1, { email: "a@example.com" }]]).get(id) };
const spy = () => { const calls = []; return { calls, send: async (to) => { calls.push(to); } }; };
const broken = { send: async () => { throw new Error("smtp down"); } };
const mailer = spy();
console.log(await createNotifier({ users: fakeUsers, mailer })(1), mailer.calls);
console.log(await createNotifier({ users: fakeUsers, mailer })(2), mailer.calls.length);
console.log(await createNotifier({ users: fakeUsers, mailer: broken })(1));
```

```text
sent [ 'a@example.com' ]
no user 1
will retry
```

Третій рядок — головна винагорода: збій пошти перевірено за мілісекунду. Без DI його не перевіряють зазвичай узагалі.

Надуживати шпигунами не варто: тест, що звіряє **кожен** виклик, повторює код і ламається від будь-якої перебудови. Звіряйте результат, а виклики — лише там, де виклик і є результатом.

## 8. Service Locator: схоже, але навпаки

Буває, що клас отримує сам контейнер і бере з нього, що треба:

```js
class Bad {
  constructor(container) { this.container = container; }
  run() { return this.container.get("db").find(1); }
}
const good = ({ db }) => ({ run: () => db.find(1) });
const db = { find: (id) => `row ${id}` };
console.log(good({ db }).run());
try {
  new Bad(new Map()).run();
} catch (e) {
  console.log(e.message);
}
```

```text
row 1
Cannot read properties of undefined (reading 'find')
```

Залежності знов сховано: сигнатура каже «контейнер», а що з нього візьмуть — невідомо до запуску. Помилка спливає не при складанні, а колись згодом, у середині роботи. Правило: контейнер знає про частини, частини про контейнер — ні.

## Ключовий приклад: нагадування про оплату

Раз на день знайти прострочені рахунки й написати власникам.

**Спосіб 1. Бере сам.**

```js
const invoices = [{ id: 1, due: "2026-01-01", email: "a@example.com" }];
const remind = () => invoices.filter((i) => new Date(i.due) < new Date()).map((i) => `mail to ${i.email}`);
console.log(remind().length);
```

```text
1
```

Відповідь залежить від дня, коли запустили. Тест, написаний торік, колись упаде.

**Спосіб 2. Отримує залежності.**

```js
const createReminder =
  ({ invoices, mailer, now }) =>
  async () => {
    const overdue = (await invoices.unpaid()).filter((i) => new Date(i.due) < now());
    for (const i of overdue) await mailer.send(i.email, `invoice ${i.id} is overdue`);
    return overdue.length;
  };
const sent = [];
const remind = createReminder({
  invoices: {
    unpaid: async () => [
      { id: 1, due: "2026-01-01", email: "a@example.com" },
      { id: 2, due: "2026-03-01", email: "b@example.com" },
    ],
  },
  mailer: { send: async (to) => sent.push(to) },
  now: () => new Date("2026-02-01"),
});
console.log(await remind(), sent);
```

```text
1 [ 'a@example.com' ]
```

**Спосіб 3. Рішення — чиста функція, залежності — на краю.**

```js
const reminders = (invoices, today) =>
  invoices
    .filter((i) => i.due < today)
    .map((i) => ({ to: i.email, text: `invoice ${i.id} is overdue` }));
const all = [
  { id: 1, due: "2026-01-01", email: "a@example.com" },
  { id: 2, due: "2026-03-01", email: "b@example.com" },
];
console.log(reminders(all, "2026-02-01"), reminders(all, "2025-12-31"));
```

```text
[ { to: 'a@example.com', text: 'invoice 1 is overdue' } ] []
```

Тут нічого й передавати: дані прийшли, дані вийшли. Оболонка з трьох рядків прочитає рахунки й надішле листи.

**Урок:** DI робить залежність **видимою й замінною**, але найкраща залежність — та, якої немає. Спершу винесіть рішення в чисту функцію, а DI лишіть для оболонки.

## Кілька способів зрозуміти

- **Кухар і продукти.** Кухар не ходить на ринок: продукти приносять. Тому його можна випробувати на будь-яких.
- **Розетка в стіні.** Прилад не носить із собою електростанції, він каже, яка вилка йому треба.
- **Параметр замість глобальної змінної.** Увесь DI — це він.
- **`new`, піднятий до входу.** Чим вище створення, тим більше коду не знає про конкретне.

## Передбачте

**1.** У класі `constructor({ db }) { this.db = db; }`, а створили `new Service()`. Що буде?

*Міркування:* `TypeError` про деструктуризацію `undefined` — одразу, у точці складання. Це добре: гірше було б упасти при першому запиті.

**2.** `createCoupons({ now: Date.now() })`. Що не так?

*Міркування:* передали **число**, а не функцію: `now is not a function`. А якби код читав `now` як значення, час застиг би на мить запуску.

**3.** Є `createA({ b })` і `createB({ a })`. Чи можна скласти їх без змін?

*Міркування:* ні: хтось має з'явитися першим. Або розділити, або передати одному функцію `() => a`, яку він покличе пізніше.

```js
const createA = ({ getB }) => ({ name: "a", ask: () => getB().name });
const createB = ({ a }) => ({ name: "b", ask: () => a.name });
const a = createA({ getB: () => b });
const b = createB({ a });
console.log(a.ask(), b.ask());
```

```text
b a
```

Працює, доки `a` не покличе `getB` ще при створенні.

## Типові помилки

- **Передавати контейнер** замість залежностей.
- **Вісім залежностей** в одному конструкторі: частина робить забагато, а DI лише показав це.
- **Угода, списана з бібліотеки**: `db.query(sql)` у кожному сервісі прив'язує всіх до SQL. Передавайте те, що потрібно: `users.find`.
- **Передавати чисті функції.**
- **Читати `process.env`** у глибині коду: це прихована залежність.
- **Підробка, що бреше**: поводиться не так, як справжнє. Перевіряйте обидві одним набором вимог ([adapter](adapter.md)).

## Шпаргалка

- Отримуйте, а не беріть: конструктор, фабрика, замикання.
- Передають те, що ходить у світ, непередбачуване, різне, єдине.
- Час і випадковість — теж залежності.
- Усе складають в одному місці; там же читають налаштування й закривають ресурси.
- Контейнер — коли частин сотні або він є в каркасі.
- Довгоживуче не тримає короткоживучого.
- Спершу чисте ядро, потім DI для решти.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим DI відрізняється від DI-контейнера?

**2.** Які з цих залежностей варто передавати: `Date.now`, `JSON.parse`, клієнт пошти, `crypto.randomUUID`, `Math.max`?

**3.** Чому залежності конструктора кращі за `setLogger`?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const createClock = (now = Date.now) => ({ year: () => new Date(now()).getUTCFullYear() });
const fixed = createClock(() => 0);
const captured = createClock(((t) => () => t)(Date.UTC(1999, 5)));
console.log(fixed.year(), captured.year());
```

**5.** Сервіс, один на застосунок, отримав через конструктор «поточного користувача». Чим це скінчиться?

**6.** У тестах сервісу 14 рядків підготовки заглушок на 2 рядки перевірки. Що це каже?

### Рівень 3. Написати

**7.** Контейнер на `Proxy`: рецепти — функції, що беруть залежності деструктуризацією, із виявленням кола.

**8.** Фасад запуску: створити частини по черзі, а якщо третя впала — закрити перші дві у зворотному порядку.

**9.** Підроблений годинник із `sleep`, щоб перевірити «повторити через 1, 2, 4 секунди» миттєво.

### Відповіді

1. DI — сам прийом: залежність передають. Контейнер автоматизує це передавання й рахує екземпляри.

2. `Date.now`, пошту, `randomUUID`: непередбачувані або ходять у світ. `JSON.parse` і `Math.max` — чисті.

3. Об'єкт одразу цілий, забути неможливо, а перелік видно. Після `new` нічого не зміниться.

4. `1970 1999`. Обидві функції «застигли» в часі, і це саме те, чого хоче тест.

5. Він назавжди запам'ятає користувача того запиту, під час якого його створили, і показуватиме його дані іншим. Користувача передають у метод або беруть із контексту запиту.

6. Частина має забагато залежностей або рішення переплетене з діями. Винесіть рішення в чисту функцію, і тест складатиметься з даних.

7. Один із розв'язків:

   ```js
   const container = (recipes) => {
     const ready = new Map();
     const path = [];
     const services = new Proxy({}, {
       get(_, name) {
         if (ready.has(name)) return ready.get(name);
         if (!Object.hasOwn(recipes, name)) throw new Error(`not registered: ${String(name)}`);
         if (path.includes(name)) throw new Error(`cycle: ${[...path, name].join(" → ")}`);
         path.push(name);
         try {
           ready.set(name, recipes[name](services));
           return ready.get(name);
         } finally {
           path.pop();
         }
       },
     });
     return services;
   };
   const app = container({
     users: ({ db, log }) => ({ find: (id) => (log(`find ${id}`), db.get(id)) }),
     db: () => new Map([[1, "Ann"]]),
     log: () => (text) => console.log(text),
   });
   console.log(app.users.find(1));
   try {
     container({ a: ({ b }) => b, b: ({ a }) => a }).a;
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   find 1
   Ann
   cycle: a → b → a
   ```

   Деструктуризація `({ db, log })` читає властивості проксі, і це запускає створення. Порядок рецептів неважливий.

8. Один із розв'язків:

   ```js
   const start = async (steps) => {
     const started = [];
     const app = {};
     const stop = async () => {
       for (const { name, part } of started.reverse()) {
         await part.close?.();
         console.log(`closed ${name}`);
       }
     };
     try {
       for (const [name, make] of Object.entries(steps)) {
         const part = await make(app);
         app[name] = part;
         started.push({ name, part });
       }
       return { ...app, stop };
     } catch (e) {
       await stop();
       throw new Error("startup failed", { cause: e });
     }
   };
   await start({
     db: async () => ({ close: async () => {} }),
     cache: async ({ db }) => ({ db, close: async () => {} }),
     web: async () => {
       throw new Error("port is busy");
     },
   }).catch((e) => console.log(e.message, "←", e.cause.message));
   ```

   ```text
   closed cache
   closed db
   startup failed ← port is busy
   ```

9. Один із розв'язків:

   ```js
   const fakeClock = () => {
     let time = 0;
     return { now: () => time, sleep: async (ms) => { time += ms; } };
   };
   const createRetry = ({ sleep }) => async (work, times) => {
     for (let attempt = 0; ; attempt++) {
       try {
         return await work(attempt);
       } catch (e) {
         if (attempt === times - 1) throw e;
         await sleep(1000 * 2 ** attempt);
       }
     }
   };
   const clock = fakeClock();
   const retry = createRetry(clock);
   const result = await retry(async (n) => { if (n < 3) throw new Error("busy"); return "ok"; }, 5);
   console.log(result, clock.now());
   ```

   ```text
   ok 7000
   ```

   Сім секунд чекання минули за мить: 1000 + 2000 + 4000.
