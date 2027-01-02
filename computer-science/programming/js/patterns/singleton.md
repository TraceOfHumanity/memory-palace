# Singleton — патерн «один на всіх»

Двоє модулів відкрили кожен своє з'єднання з базою, і ліміт вичерпано. Два кеші тримають різні відповіді на те саме питання. Деякі речі мусять бути в програмі **в одному примірнику**. Singleton це гарантує. Але разом із «один» він зазвичай дає ще й «звідусіль доступний» — і саме друге зробило його найбільш критикованим патерном у книзі.

Пов'язані нотатки: [dependency injection](dependency-injection.md), [flyweight](flyweight.md), [constructor](constructor.md), [[05-dependency-inversion]], [[closures]], [[05 Потоки-воркери]], [[Патерни — зміст]].

---

## 1. Що таке Singleton

Класичне означення обіцяє дві речі зразу:

1. існує **рівно один** екземпляр;
2. до нього є **глобальний доступ**.

Їх треба розділити в голові, бо вони мають різну цінність. Перше часто справді потрібне: один пул з'єднань, один журнал. Друге майже завжди шкодить: це глобальна змінна з повагою до себе. Уся сучасна думка про Singleton вкладається в рядок: **лишіть перше, відмовтеся від другого** — створіть один і передайте його тим, кому треба.

## 2. Навіщо один

Не все, чого вистачає одного, мусить бути одним. Розрізняйте три причини.

| Причина | Приклад | Що буде з двома |
|---|---|---|
| ресурс обмежений | пул з'єднань | вичерпаємо ліміт |
| стан має бути спільним | кеш, черга, лічильник номерів | відповіді розійдуться |
| просто вистачить одного | форматувальник дат | нічого, трохи пам'яті |

Третя причина — не причина: забороняти другий там немає потреби. Найпоширеніша пастка — «зараз база одна». Потім з'являється друга: для звітів, для іншого замовника, для тестів. Клас, який **забороняє** другий екземпляр, доводиться переробляти разом з усіма, хто ним користувався.

## 3. Класична форма

```js
class Database {
  static #instance = null;

  constructor() {
    if (Database.#instance) {

      return Database.#instance;
    }
    this.connectionId = Math.random().toString(36).slice(2, 8);
    this.queries = [];
    console.log(`Database: connection created ${this.connectionId}`);
    Database.#instance = this;
  }

  static getInstance() {
    if (!Database.#instance) {
      Database.#instance = new Database();

    }
    return Database.#instance;
  }

  query(sql) {
    this.queries.push(sql);
    return `[${this.connectionId}] executed: ${sql}`;
  }
}

const db1 = Database.getInstance();
const db2 = Database.getInstance();
const db3 = new Database();

console.log(db1 === db2);
console.log(db1 === db3);
console.log(db1.query("SELECT 1"));
console.log(db2.queries);
```

```text
Database: connection created n508a5
true
true
[n508a5] executed: SELECT 1
[ 'SELECT 1' ]
```

Три деталі. Приватне статичне поле — єдине місце, де лежить екземпляр. `getInstance` створює його **ліниво**, при першому зверненні. Конструктор повертає наявний об'єкт (див. [constructor](constructor.md): повернений об'єкт перебиває новий), тому й `new Database()` не дасть другого.

Останнє — поганий подарунок: `new` обіцяє нове, а дає старе. Чесніше заборонити:

```js
class Settings {
  static #instance;
  static #key = Symbol("private");
  constructor(key) {
    if (key !== Settings.#key) throw new TypeError("use Settings.get()");
    this.values = new Map();
  }
  static get() { return (Settings.#instance ??= new Settings(Settings.#key)); }
}
try {
  new Settings();
} catch (e) {
  console.log(e.message);
}
console.log(Settings.get() === Settings.get());
```

```text
use Settings.get()
true
```

## 4. Модуль — готовий singleton

У JavaScript усе це зазвичай не потрібне. Модуль виконується **один раз**, а всі, хто його імпортує, отримують ті самі значення:

```js
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const dir = await mkdtemp(join(tmpdir(), "single-"));
const file = join(dir, "counter.mjs");
await writeFile(file, `console.log("module body runs"); let n = 0; export const next = () => ++n;`);
const url = pathToFileURL(file).href;
const [a, b] = [await import(url), await import(url)];
a.next();
console.log(a === b, b.next());
const c = await import(`${url}?copy=1`);
console.log(a === c, c.next());
await rm(dir, { recursive: true });
```

```text
module body runs
true 2
module body runs
false 1
```

Ключ у таблиці модулів — повна **адреса**. Інший рядок запиту чи інший шлях — інший модуль і другий «єдиний» екземпляр. У житті це трапляється так:

- дві версії пакета в `node_modules` (звідси «Invalid hook call» у React);
- той самий пакет завантажено як ESM і як CommonJS: дві копії коду;
- на деяких дисках `./User.js` і `./user.js` — один файл, але два модулі;
- перезавантаження під час розробки: модуль виконано наново, старе з'єднання лишилося відкритим.

Останнє лікують, зберігаючи ресурс у `globalThis` під сталим ключем:

```js
const key = Symbol.for("example.app.pool");
let opened = 0;
const loadModule = () => (globalThis[key] ??= { id: ++opened });
const [before, afterReload] = [loadModule(), loadModule()];
console.log(before === afterReload, opened);
```

```text
true 1
```

`Symbol.for` дає той самий символ усім копіям модуля, а сторонній код не зачепить його випадково, як зачепив би рядкове ім'я.

## 5. Лінивість і перегони

Ліниве створення синхронного об'єкта в JavaScript безпечне: код виконує один потік, і між перевіркою й присвоєнням ніхто не втрутиться. (У Java чи C++ саме тут потрібні замки.) Та щойно створення стає **асинхронним**, перегони повертаються, бо `await` пускає інших:

```js
let opened = 0;
const connect = async () => { await new Promise((r) => setTimeout(r, 5)); return { id: ++opened }; };
let instance;
const wrong = async () => (instance ??= await connect());
await Promise.all([wrong(), wrong()]);
console.log("connections:", opened);
opened = 0;
let pending;
const right = () => (pending ??= connect().catch((e) => { pending = undefined; throw e; }));
const [a, b] = await Promise.all([right(), right()]);
console.log("connections:", opened, a === b);
```

```text
connections: 2
connections: 1 true
```

Правило те саме, що в [factory](factory.md): зберігають **проміс**, а після невдачі його прибирають.

В ES-модулі є ще простіше: `export const db = await connect()`. Усі, хто імпортує, дочекаються. Але тоді й увесь застосунок стоїть, доки база не відповість, а помилка з'єднання валить імпорт.

## 6. Чому його не люблять

**Прихована залежність.** Сигнатура каже неправду:

```js
function processOrderBad(order) {
  const db = Database.getInstance();
  return db.query(`INSERT ${order}`);
}
```

Функція `processOrderBad(order)` просить лише замовлення, а сама ходить у базу. Дізнатися про це можна, лише прочитавши тіло, і тіла всього, що вона кличе.

**Тести впливають один на одного.** Стан живе довше за тест:

```js
const cart = {
  items: [],
  add(x) {
    this.items.push(x);
    return this.items.length;
  },
};
const tests = {
  "adds the first item": () => cart.add("tea") === 1,
  "starts empty": () => cart.items.length === 0,
};
for (const order of [Object.keys(tests), Object.keys(tests).reverse()]) {
  cart.items = [];
  console.log(order.map((name) => `${name}: ${tests[name]() ? "ok" : "FAILED"}`).join(" | "));
}
```

```text
adds the first item: ok | starts empty: FAILED
starts empty: ok | adds the first item: ok
```

Той самий код, інший порядок — інший результат. Метод `resetForTests()` лікує наслідок, причому його треба згадати в кожному тесті.

**Порядок народження.** Singleton A у своєму створенні бере singleton B, а той — A. Хто перший, той отримає недороблене. Ніде не записано, що від чого залежить.

**Стан одного запиту видно іншому.** На сервері один процес обслуговує всіх. `currentUser` у singleton — це користувач **останнього** запиту, і між двома `await` він може змінитися. Це вже не незручність, а витік чужих даних.

```js
import { AsyncLocalStorage } from "node:async_hooks";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shared = { user: null };
const bad = async (user, ms) => {
  shared.user = user;
  await sleep(ms);
  return `${user} sees ${shared.user}`;
};
console.log(await Promise.all([bad("ann", 10), bad("bo", 1)]));
const context = new AsyncLocalStorage();
const good = (user, ms) =>
  context.run({ user }, async () => {
    await sleep(ms);
    return `${user} sees ${context.getStore().user}`;
  });
console.log(await Promise.all([good("ann", 10), good("bo", 1)]));
```

```text
[ 'ann sees bo', 'bo sees bo' ]
[ 'ann sees ann', 'bo sees bo' ]
```

Для даних запиту є окремий засіб — `AsyncLocalStorage`, [[09 Контекст запиту і спостережуваність]].

## 7. Один, але не глобальний

Ті самі переваги без вад: створити один раз у точці складання й передати.

```js
class Database {
  queries = [];
  run(sql) {
    this.queries.push(sql);
    return this.queries.length;
  }
}
const createOrders = ({ db }) => ({ place: (id) => db.run(`insert ${id}`) });
const createReports = ({ db }) => ({ count: () => db.queries.length });
const createApp = ({ db = new Database() } = {}) => ({
  orders: createOrders({ db }),
  reports: createReports({ db }),
});
const app = createApp();
app.orders.place(1);
const testApp = createApp();
console.log(app.reports.count(), testApp.reports.count());
```

```text
1 0
```

База в `app` одна на всіх, хто в ньому живе. Але тест має свій застосунок зі своєю базою, і жоден клас не знає, скільки їх. «Один» стало властивістю **складання**, а не класу. Так працюють контейнери: у Nest кожен провайдер за замовчуванням один на застосунок, і сам про це не відає.

## 8. «Один» — у чиїх межах?

Слово «єдиний» треба доповнювати: єдиний **де**?

| Межа | Скільки «єдиних» |
|---|---|
| модуль за однією адресою | один |
| потік-воркер, вкладка, iframe | по одному в кожному |
| процеси кластера | по одному в кожному |
| сервери за балансувальником | по одному в кожному |
| безсерверна функція | невідомо скільки |

Лічильник номерів рахунків у singleton дасть однакові номери, щойно запустять другий процес. Якщо єдність потрібна **системі**, її забезпечує база: послідовність, унікальний індекс, оренда блокування ([[02 Фізичний час і оренда]]).

## Ключовий приклад: журнал, яким користуються всі

**Спосіб 1. Клас із `getInstance`.**

```js
class Logger {
  static #one;
  static getInstance() { return (Logger.#one ??= new Logger()); }
  lines = [];
  log(text) { this.lines.push(text); }
}
const pay = (sum) => { Logger.getInstance().log(`paid ${sum}`); return sum; };
pay(5);
console.log(Logger.getInstance().lines);
```

```text
[ 'paid 5' ]
```

Щоб перевірити `pay`, не засмічуючи журналу, доведеться підміняти сам клас.

**Спосіб 2. Експорт із модуля.**

```js
const lines = [];
const logger = { log: (text) => lines.push(text) };
const pay = (sum) => { logger.log(`paid ${sum}`); return sum; };
pay(5);
console.log(lines);
```

```text
[ 'paid 5' ]
```

Без церемоній, а властивості ті самі: `pay` прибито до цього журналу. Для журналу, конфігурації чи чистих утиліт це **прийнятний** компроміс: вони потрібні скрізь і не впливають на результат.

**Спосіб 3. Передати.**

```js
const createPay = ({ log }) => (sum) => { log(`paid ${sum}`); return sum; };
const seen = [];
const pay = createPay({ log: (t) => seen.push(t) });
console.log(pay(5), seen);
```

```text
5 [ 'paid 5' ]
```

**Урок:** «чи має він бути один?» і «чи має він бути видимий звідусіль?» — два питання. На перше відповідайте за природою ресурсу, на друге майже завжди «ні», хіба що це журнал чи стала конфігурація.

## Кілька способів зрозуміти

- **Президент країни.** Посада одна, і її займає одна людина; але «президент» без назви країни нічого не означає.
- **Глобальна змінна в костюмі.** Усі вади глобальної змінної з методом доступу.
- **Закешований виклик.** `getInstance` — функція без параметрів, результат якої запам'ятали.
- **Межа життя.** Один на модуль, на запит, на застосунок, на систему — це все одне питання з різною відповіддю.

## Передбачте

**1.** `class B extends Database {}`, де `Database` — класична форма. Що дасть `new B()` після `getInstance()`?

*Міркування:* старий екземпляр `Database`: конструктор предка поверне його, і він стане `this` нащадка. `instanceof B` буде `false`.

**2.** `Object.freeze(config)`, де `config = { db: { host: "a" } }`. Чи вдасться `config.db.host = "b"`?

*Міркування:* так, заморожено лише верхній рівень.

**3.** Сервіс запущено у восьми процесах, у кожному кеш-singleton на 100 МБ. Скільки пам'яті, і чи однакові відповіді?

*Міркування:* 800 МБ, а відповіді можуть різнитися: кожен заповнював свій кеш у свій час.

```js
class Single { static one; constructor() { return (Single.one ??= this); } }
class Child extends Single { extra = 1; }
new Single();
const child = new Child();
console.log(child instanceof Child, child === Single.one, Single.one.extra);
const config = Object.freeze({ db: { host: "a" } });
config.db.host = "b";
console.log(config.db.host);
```

```text
false true 1
b
```

Поле `extra` дописалося в чужий об'єкт: для рушія повернене з `super()` — це `this`, хоч би звідки воно взялося.

## Типові помилки

- **Singleton замість передавання параметра**, «бо ліньки прокидати».
- **Дані запиту чи користувача** в спільному об'єкті.
- **`await` між перевіркою й присвоєнням.**
- **Дві копії пакета** й здивування, чому «єдиний» порожній.
- **Забути, що процесів багато.**
- **Забороняти другий екземпляр** там, де його просто не потрібно.

## Шпаргалка

- «Один» і «глобальний» — різні обіцянки; друга зазвичай зайва.
- Найпростіша форма — експорт із модуля; ключ — адреса модуля.
- Асинхронне створення: зберігати проміс, прибирати при невдачі.
- Дані запиту — `AsyncLocalStorage`, а не спільний об'єкт.
- Краще створити один у точці складання й передати.
- Єдиний для системи — лише через спільне сховище.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які дві обіцянки дає класичний Singleton і яка з них шкодить?

**2.** Чому ES-модуль часто замінює клас із `getInstance`?

**3.** Чи годиться singleton для «поточного користувача» в браузері? А на сервері?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const once = (f) => { let v; return () => (v ??= f()); };
let n = 0;
const get = once(() => { n++; return null; });
get();
get();
console.log(n);
```

**5.** У тестах кожен файл виконується окремо, і singleton «сам скидається». Чи вирішено проблему?

**6.** Бібліотека просить бути `peerDependency`, а не `dependency`. Навіщо?

### Рівень 3. Написати

**7.** `once(f)`, що працює для будь-яких значень, помилок і промісів.

**8.** «Один на ключ» (multiton): з'єднання на кожну базу, із закриттям усіх.

**9.** Переробити модуль із глобальним станом так, щоб старі виклики працювали, а тест міг мати свій екземпляр.

### Відповіді

1. Один екземпляр і глобальний доступ. Шкодить другий: ховає залежності й робить стан спільним для всього.

2. Модуль виконується один раз за адресою, а його значення отримують усі. Приватність дає сама область модуля.

3. У вкладці користувач один, тож терпимо, хоч стан ліпше тримати в сховищі. На сервері один процес обслуговує багатьох — ні в якому разі.

4. `2`: `??=` вважає `null` за «ще немає». Потрібен окремий прапорець.

5. Частково: між файлами — так, а тести в одному файлі ділять стан. І код, що залежить від singleton, лишається неможливо перевірити з іншим.

6. Щоб у застосунку була **одна** копія — та, яку поставив він сам. Два примірники React мали б два набори внутрішнього стану.

7. Один із розв'язків:

   ```js
   const once = (f) => {
     let done = false;
     let value;
     return () => {
       if (done) return value;
       value = f();
       done = true;
       if (typeof value?.then === "function")
         value.then(null, () => {
           done = false;
         });
       return value;
     };
   };
   let calls = 0;
   const empty = once(() => {
     calls++;
     return null;
   });
   empty();
   empty();
   console.log(calls);
   let attempt = 0;
   const connect = once(async () => {
     if (++attempt === 1) throw new Error("refused");
     return `connected on try ${attempt}`;
   });
   await connect().catch((e) => console.log(e.message));
   console.log(await connect());
   ```

   ```text
   1
   refused
   connected on try 2
   ```

   Якщо `f` кинула синхронно, `done` лишається `false`, і наступний виклик спробує знову.

8. Один із розв'язків:

   ```js
   const createConnections = (open) => {
     const byName = new Map();
     return {
       get(name) {
         if (!byName.has(name)) byName.set(name, open(name));
         return byName.get(name);
       },
       async closeAll() {
         const results = await Promise.allSettled([...byName.values()].map(async (c) => (await c).close()));
         byName.clear();
         return results.map((r) => r.status);
       },
     };
   };
   const closed = [];
   const connections = createConnections(async (name) => ({ name, close: async () => closed.push(name) }));
   console.log((await connections.get("main")) === (await connections.get("main")));
   await connections.get("reports");
   console.log(await connections.closeAll(), closed);
   ```

   ```text
   true
   [ 'fulfilled', 'fulfilled' ] [ 'main', 'reports' ]
   ```

9. Один із розв'язків:

   ```js
   const createCounter = () => {
     let n = 0;
     return { next: () => ++n, reset: () => { n = 0; } };
   };
   const shared = createCounter();
   const next = () => shared.next();
   next();
   const own = createCounter();
   console.log(next(), own.next());
   ```

   ```text
   2 1
   ```

   З модуля експортують і `createCounter`, і старі функції, що говорять зі спільним екземпляром. Виклики переводять поступово.
