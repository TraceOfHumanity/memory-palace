# Factory — патерн «попроси, а не збирай»

Код оформлення замовлення пише `new EmailNotification(address, smtpHost, retries)`. Завтра з'являться SMS, післязавтра — тестове середовище, де листів слати не можна. І кожне місце з `new` доведеться знайти й переписати, хоча йому байдуже, **що** саме створено: потрібен лише метод `send`. Factory забирає рішення «який об'єкт і як його зібрати» в одне місце.

Пов'язані нотатки: [constructor](constructor.md), [builder](builder.md), [dependency injection](dependency-injection.md), [template method](template-method.md), [flyweight](flyweight.md), [[closures]], [[02-open-closed]], [[Патерни — зміст]].

---

## 1. Що таке Factory

Factory — родина патернів створення з однією думкою: відділити **створення** від **використання**. Той, хто користується, просить «дай мені щось, що вміє `send`», а фабрика вирішує, що саме.

Чому `new` — проблема? Бо це єдиний вид виклику, де **не можна підставити інше**. Рядок `service.send()` спрацює з будь-яким об'єктом, що має `send`. Рядок `new EmailService()` назавжди прив'язаний до одного класу. Кожен `new` предметного класу посеред логіки — цвях, яким її прибито до конкретного.

Це не означає, що `new` поганий. `new Map()`, `new Date()`, `new Error()` нікому не заважають: їх не підміняють. Виносять лише створення того, що **буває різним**.

Під одним словом ховаються чотири речі, від простої до складної:

| Назва | Хто вирішує, що створити |
|---|---|
| фабрична функція | сама функція; повертає об'єкт без `new` |
| Simple Factory | функція за параметром |
| Factory Method | нащадок класу |
| Abstract Factory | об'єкт-фабрика, переданий ззовні |

## 2. Фабрична функція

Найпростіша фабрика — функція, що повертає об'єкт:

```js
function createCounter(start = 0) {
  let count = start;

  return {
    increment: () => ++count,
    current: () => count,
  };
}

const c1 = createCounter();
const c2 = createCounter(10);
c1.increment();
c1.increment();
console.log(c1.current(), c2.current());
console.log(c1.count);
```

```text
2 10
undefined
```

Змінна `count` живе в замиканні: назовні є лише дві функції, які її бачать. Немає `this`, отже, методи можна передавати окремо (`button.onclick = c1.increment`), і вони не загубляться.

Плата — кожен екземпляр має **свої** копії функцій і немає `instanceof`. Для десятків об'єктів це непомітно. Для сотень тисяч беріть клас.

## 3. Simple Factory: вибір за параметром

Ось код, який сам вибирає клас:

```js
class EmailNotification {
  constructor(to) {
    this.to = to;
  }
  send(text) {
    return `Email → ${this.to}: ${text}`;
  }
}
class SmsNotification {
  constructor(to) {
    this.to = to;
  }
  send(text) {
    return `SMS → ${this.to}: ${text}`;
  }
}
class PushNotification {
  constructor(to) {
    this.to = to;
  }
  send(text) {
    return `Push → ${this.to}: ${text}`;
  }
}

function notifyBad(channel, to, text) {
  let notification;
  if (channel === "email") notification = new EmailNotification(to);
  else if (channel === "sms") notification = new SmsNotification(to);
  else if (channel === "push") notification = new PushNotification(to);
  else throw new Error(`Unknown channel: ${channel}`);
  return notification.send(text);
}
console.log(notifyBad("sms", "+380501112233", "Hello"));
```

```text
SMS → +380501112233: Hello
```

Поки таке місце одне, воно нормальне. Друге, третє — і новий канал правлять усюди. Виносимо вибір:

```js
function createNotification(channel, to) {
  switch (channel) {
    case "email":
      return new EmailNotification(to);
    case "sms":
      return new SmsNotification(to);
    case "push":
      return new PushNotification(to);
    default:
      throw new Error(`Unknown channel: ${channel}`);
  }
}

console.log(createNotification("email", "a@b.com").send("Hello"));
console.log(createNotification("push", "device-42").send("Hello"));
```

```text
Email → a@b.com: Hello
Push → device-42: Hello
```

Формально цього патерну немає в класичній книзі, але саме його найчастіше мають на увазі, кажучи «фабрика». Виграш у тому, що решта програми більше не згадує жодного класу.

**Від `switch` до реєстру.** Якщо види додають інші модулі, таблиця краща за розгалуження:

```js
const notificationRegistry = new Map([
  ["email", EmailNotification],
  ["sms", SmsNotification],
  ["push", PushNotification],
]);

function createFromRegistry(channel, ...args) {
  const NotificationClass = notificationRegistry.get(channel);
  if (!NotificationClass) throw new Error(`Unknown channel: ${channel}`);
  return new NotificationClass(...args);
}

class TelegramNotification {
  constructor(to) {
    this.to = to;
  }
  send(text) {
    return `Telegram → ${this.to}: ${text}`;
  }
}
notificationRegistry.set("telegram", TelegramNotification);
console.log(createFromRegistry("telegram", "@alex").send("Hello"));
```

```text
Telegram → @alex: Hello
```

Тепер новий канал — рядок у таблиці, а функція не змінюється. Це [відкритість до розширення](../common/SOLID/02-open-closed.md) буквально. Дві деталі, які варто додати в справжньому коді: відмова на повторну реєстрацію того самого імені й перелік відомих імен у повідомленні про помилку.

## 4. Реєстр і порядок завантаження

Реєстр, у який модулі записують себе самі, має пастку: модуль, якого **ніхто не імпортував**, не виконався, отже, не зареєструвався. Гірше — збирач із видаленням невживаного коду може викинути такий модуль, бо з нього нічого не беруть.

```js
const registry = new Map();
const register = (name, make) => {
  if (registry.has(name)) throw new Error(`channel "${name}" is registered twice`);
  registry.set(name, make);
};
const create = (name, options) => {
  const make = registry.get(name);
  if (!make)
    throw new Error(
      `unknown channel "${name}"; known: ${[...registry.keys()].join(", ") || "none"}`,
    );
  return make(options);
};
try {
  create("email", {});
} catch (e) {
  console.log(e.message);
}
const channels = {
  email: ({ to }) => ({ send: (text) => `email to ${to}: ${text}` }),
  sms: ({ to }) => ({ send: (text) => `sms to ${to}: ${text}` }),
};
for (const [name, make] of Object.entries(channels)) register(name, make);
console.log(create("sms", { to: "+380" }).send("Hi"));
```

```text
unknown channel "email"; known: none
sms to +380: Hi
```

Тому надійніше, коли список складають **явно** в одному файлі, як `channels` тут: видно, що є, у якому порядку, і нічого не залежить від побічної дії імпорту.

## 5. Factory Method: вирішує нащадок

Іноді алгоритм сталий, і лише один його крок — «створи те, з чим працюватимеш» — різний. Тоді цей крок роблять методом, який перевизначають:

```js
class Dialog {

  render() {
    const button = this.createButton();
    return `Dialog with a button: ${button.render()}`;
  }
  createButton() {
    throw new Error("createButton() must be implemented in a subclass");
  }
}

class WindowsButton {
  render() {
    return "[Windows button]";
  }
}
class WebButton {
  render() {
    return "<button>Web button</button>";
  }
}

class WindowsDialog extends Dialog {
  createButton() {
    return new WindowsButton();
  }
}
class WebDialog extends Dialog {
  createButton() {
    return new WebButton();
  }
}

console.log(new WindowsDialog().render());
console.log(new WebDialog().render());
```

```text
Dialog with a button: [Windows button]
Dialog with a button: <button>Web button</button>
```

Придивіться: `render` — це [template method](template-method.md), а `createButton` — його пропуск. Factory Method — окремий випадок каркаса, де пропуск **створює**.

У JavaScript його зустрічають там, де клас створює «таких самих, як він»: `array.map` у нащадка `Array` повертає нащадка.

```js
class Stack extends Array {
  get top() { return this.at(-1); }
}
const s = Stack.of(1, 2, 3).map((x) => x * 10);
console.log(s instanceof Stack, s.top);
class Plain extends Stack {
  static get [Symbol.species]() { return Array; }
}
console.log(Plain.of(1).map((x) => x) instanceof Plain);
```

```text
true 30
false
```

`map` питає в класу, **що** створювати (`constructor[Symbol.species]`), — це фабричний метод, вбудований у мову. У власному коді замість спадкування зазвичай передають функцію: `createDialog({ createButton })`.

## 6. Abstract Factory: узгоджена родина

Якщо створювати треба не одну річ, а кілька, і вони мають **підходити одна до одної**, вибір роблять один раз — на всю родину:

```js
class LightButton {
  render() {
    return "light button";
  }
}
class LightCheckbox {
  render() {
    return "light checkbox";
  }
}
class DarkButton {
  render() {
    return "dark button";
  }
}
class DarkCheckbox {
  render() {
    return "dark checkbox";
  }
}

const lightThemeFactory = {
  createButton: () => new LightButton(),
  createCheckbox: () => new LightCheckbox(),
};
const darkThemeFactory = {
  createButton: () => new DarkButton(),
  createCheckbox: () => new DarkCheckbox(),
};

function renderForm(themeFactory) {

  const button = themeFactory.createButton();
  const checkbox = themeFactory.createCheckbox();
  return `${button.render()} + ${checkbox.render()}`;
}

console.log(renderForm(lightThemeFactory));
console.log(renderForm(darkThemeFactory));
```

```text
light button + light checkbox
dark button + dark checkbox
```

Гарантія тут у тому, що темну кнопку з білим прапорцем неможливо поєднати випадково: вони приходять з однієї фабрики. Якби кожну річ вибирали окремо (`createButton("dark")`, `createCheckbox("light")`), помилитися було б легко.

Те саме без класів — звичайний об'єкт функцій. Найкорисніший приклад у житті — **сховища**: набір «користувачі, замовлення, платежі» для справжньої бази й такий самий у пам'яті для тестів. Змішати їх не можна: замовлення з бази посилалося б на користувача, якого там немає.

Ціна: нова річ у родині (додали меню) змусить правити **всі** фабрики. Нова родина — дешево, нова річ — дорого. Це та сама проблема виразу, що й у [visitor](visitor.md).

## 7. Чого не вміє `new`

Фабрика — звичайна функція, тож вона вільна там, де `new` зв'язаний.

**Віддати наявне.** `new` завжди творить нове, фабрика може дати вже готове — це основа [flyweight](flyweight.md) і кешу:

```js
const colorCache = new Map();
function getColor(hex) {
  if (!colorCache.has(hex)) {
    colorCache.set(hex, Object.freeze({ hex }));
  }
  return colorCache.get(hex);
}
console.log(getColor("#ff0000") === getColor("#ff0000"));
```

```text
true
```

**Почекати.** Конструктор не буває асинхронним, фабрика — так. Тут чекає окрема пастка: двоє попросили одночасно, і ресурс відкрито двічі. Запам'ятовувати треба **проміс**, а не результат:

```js
let opened = 0;
const open = async (name) => { opened++; await new Promise((r) => setTimeout(r, 5)); return { name }; };
const careless = () => {
  const ready = new Map();
  return async (name) => { if (!ready.has(name)) ready.set(name, await open(name)); return ready.get(name); };
};
const careful = () => {
  const pending = new Map();
  return (name) => {
    if (!pending.has(name)) pending.set(name, open(name).catch((e) => { pending.delete(name); throw e; }));
    return pending.get(name);
  };
};
for (const make of [careless, careful]) {
  opened = 0;
  const get = make();
  await Promise.all([get("db"), get("db"), get("db")]);
  console.log(make.name, opened);
}
```

```text
careless 3
careful 1
```

`careless` перевірив «чи є?» тричі до того, як перший устиг покласти. `delete` при помилці не менш важливий: без нього одна невдача запам'яталася б назавжди.

**Повернути різне.** За іменем файла — різні розбирачі; за налаштуванням — справжній сервіс або заглушка. Тип у них один лише за угодою.

## 8. Кому віддати рішення

Фабрика пересуває питання: тепер уже **їй** хтось каже, що створити. Корисно розрізняти три рівні.

1. **На старті.** Читаємо налаштування, створюємо один раз, далі передаємо готове. Фабрика потрібна лише в [точці складання](dependency-injection.md), решта її не бачить.
2. **На кожну операцію.** Об'єктів багато, і вони залежать від даних: для кожного файла — свій розбирач. Тоді передають **саму фабрику**, і це звичайна залежність.
3. **Ліниво.** Створити дорого, а потрібне не завжди: передають функцію `() => ресурс`.

Помилка — передавати фабрику там, де досить готового об'єкта: тоді кожен, хто її має, може створити ще один.

## Ключовий приклад: сповістити про замовлення

Канал залежить від того, що вказав покупець. У тестах надсилати не можна.

**Спосіб 1. `new` на місці.**

```js
class Email {
  constructor(to) {
    this.to = to;
  }
  send(t) {
    return `email ${this.to}: ${t}`;
  }
}
class Sms {
  constructor(to) {
    this.to = to;
  }
  send(t) {
    return `sms ${this.to}: ${t}`;
  }
}
const confirm = (order) =>
  (order.phone ? new Sms(order.phone) : new Email(order.email)).send(`order ${order.id}`);
console.log(confirm({ id: 1, phone: "+380" }));
```

```text
sms +380: order 1
```

Коротко. Але перевірити `confirm`, не надсилаючи SMS, не вдасться, а «якщо є телефон» повторять у скасуванні й доставці.

**Спосіб 2. Фабрика вибирає.**

```js
const channelFor = (customer) => {
  if (customer.phone) return { send: (t) => `sms ${customer.phone}: ${t}` };
  if (customer.email) return { send: (t) => `email ${customer.email}: ${t}` };
  return { send: () => "nothing to send to" };
};
const confirm = (order) => channelFor(order.customer).send(`order ${order.id}`);
console.log(confirm({ id: 1, customer: { email: "a@example.com" } }), "|", confirm({ id: 2, customer: {} }));
```

```text
email a@example.com: order 1 | nothing to send to
```

Правило одне на всіх, є й випадок «нікуди». Проте `confirm` досі сам кличе цю фабрику.

**Спосіб 3. Фабрику передають.**

```js
const createConfirm = (channelFor) => (order) => channelFor(order.customer).send(`order ${order.id}`);
const outbox = [];
const confirm = createConfirm((customer) => ({ send: (text) => outbox.push(`${customer.email} ← ${text}`) }));
confirm({ id: 7, customer: { email: "a@example.com" } });
console.log(outbox);
```

```text
[ 'a@example.com ← order 7' ]
```

**Урок:** перший крок — зібрати вибір в одному місці; другий — дозволити підставити саме це місце. Найчастіше досить першого; другий потрібен там, де створене ходить у світ.

## Кілька способів зрозуміти

- **Замовлення в меню.** Ви кажете назву, а не рецепт.
- **Функція «опис → об'єкт».** Фабрика перетворює дані (рядок, налаштування) на поведінку.
- **Стратегія створення.** [Strategy](strategy.md), у якої результат — новий об'єкт.
- **Межа знань.** З одного боку знають слово `"sms"`, з іншого — клас і його параметри.

## Передбачте

**1.** `const make = { a: A, b: B }; new make[type]()`, а `type` — `"toString"`. Що станеться?

*Міркування:* з прототипу дістанеться функція `toString`, а вона не конструктор: `TypeError: make[type] is not a constructor`. З `"constructor"` гірше: `new Object()` мовчки дасть порожній об'єкт.

**2.** Фабрична функція повертає `{ name, rename(n) { name = n; } }`. Після `o.rename("x")` що в `o.name`?

*Міркування:* старе ім'я: в об'єкт скопійовано **значення** параметра, а `rename` міняє змінну замикання. Потрібен геттер `get name() { return name; }`.

**3.** Фабрика кешує за `JSON.stringify(options)`. Чи та сама річ для `{a:1,b:2}` і `{b:2,a:1}`?

*Міркування:* ні, порядок ключів різний, отже, різні рядки.

```js
const make = { a: class {} };
for (const type of ["toString", "constructor"]) {
  try {
    console.log(type, new make[type]());
  } catch (e) {
    console.log(type, e.message);
  }
}
const person = (name) => ({ name, rename(n) { name = n; } });
const o = person("old");
o.rename("x");
console.log(o.name);
```

```text
toString make[type] is not a constructor
constructor {}
old
```

## Типові помилки

- **Фабрика для одного класу** без жодного вибору.
- **Мовчазне `undefined`** для невідомого виду.
- **Побічні дії при створенні**: фабрика має зібрати об'єкт, а не сходити в мережу «заразом».
- **`instanceof` на результаті фабрики**: знання про клас повернулося туди, звідки його забрали.
- **Запам'ятати результат замість проміса** — подвійне створення.
- **Комбайн із прапорцями** `create(type, isTest, withCache, …)`: це вже [builder](builder.md) або кілька фабрик.

## Шпаргалка

- Створення того, що буває різним, — в одному місці; решта знає лише угоду.
- Функція → за параметром → реєстр → крок нащадка → ціла родина. Беріть найменше, що досить.
- Невідомий вид — помилка з переліком відомих.
- Фабрика може почекати, віддати наявне, повернути інший тип.
- Запам'ятовуйте проміс, прибирайте його при невдачі.
- Готовий об'єкт краще за фабрику, якщо він один.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `new Map()` не потребує фабрики, а `new PaymentClient()` — так?

**2.** Чим Factory Method відрізняється від Abstract Factory?

**3.** Яку ціну платять за фабричну функцію замість класу?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const create = (kind) => ({ cat: () => "meow", dog: () => "woof" })[kind];
const pets = ["cat", "dog", "cow"].map(create);
console.log(pets.map((p) => p?.() ?? "?"), create("cat") === create("cat"));
```

**5.** Плагін зареєстрував канал, але `create("push")` каже «unknown». Що перевірити?

**6.** Abstract Factory має десять методів, і дві фабрики реалізують лише по п'ять. Про що це говорить?

### Рівень 3. Написати

**7.** Фабрика розбирачів за розширенням файла, з запасним варіантом для тексту й зрозумілою помилкою для двійкових.

**8.** Пул з'єднань як фабрика: `acquire`/`release`, не більш як `n` одночасно, решта чекає.

**9.** Родина сховищ у пам'яті для тестів, де `orders.create` перевіряє, що користувач існує.

### Відповіді

1. `Map` ніхто не підмінює: у нього немає зовнішньої дії й варіантів. Платіжний клієнт ходить у мережу, має налаштування й заглушку для тестів.

2. Метод створює **одну** річ, і вибирає її нащадок. Абстрактна фабрика створює **кілька узгоджених** речей, і вибирають її цілком, передаючи об'єкт.

3. Кожен екземпляр несе свої копії функцій; немає `instanceof`; у переліку профілювальника об'єкти безіменні.

4. `[ 'meow', 'woof', '?' ] false`. Для `cow` повернуто `undefined`; а таблиця створюється щоразу наново, тож і функції щоразу нові.

5. Чи виконано модуль плагіна взагалі (чи хтось його імпортує й чи не викинув його збирач), чи не раніше за реєстрацію викликали `create`, чи один і той самий реєстр: дві копії пакета мають два.

6. Родина не одна: є дві незалежні групи. Розділіть інтерфейс.

7. Один із розв'язків:

   ```js
   const parsers = {
     json: JSON.parse,
     csv: (t) => t.trim().split("\n").map((l) => l.split(",")),
   };
   const binary = new Set(["png", "zip", "pdf"]);
   const parserFor = (name) => {
     const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
     if (binary.has(ext)) throw new TypeError(`${name}: binary files are not supported`);
     return Object.hasOwn(parsers, ext) ? parsers[ext] : (t) => t;
   };
   console.log(parserFor("a.CSV")("x,y\n1,2"), parserFor("README")("hi"));
   try {
     parserFor("photo.png");
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   [ [ 'x', 'y' ], [ '1', '2' ] ] hi
   photo.png: binary files are not supported
   ```

8. Один із розв'язків:

   ```js
   const createPool = (create, size) => {
     const free = [];
     const waiting = [];
     let made = 0;
     return {
       async acquire() {
         if (free.length) return free.pop();
         if (made < size) {
           made++;
           try {
             return await create(made);
           } catch (e) {
             made--;
             throw e;
           }
         }
         return new Promise((resolve) => waiting.push(resolve));
       },
       release(item) {
         const next = waiting.shift();
         if (next) next(item);
         else free.push(item);
       },
     };
   };
   const pool = createPool(async (n) => `conn-${n}`, 2);
   const log = [];
   const job = async (name) => {
     const conn = await pool.acquire();
     log.push(`${name} got ${conn}`);
     await new Promise((r) => setTimeout(r, 5));
     pool.release(conn);
   };
   await Promise.all(["a", "b", "c"].map(job));
   console.log(log);
   ```

   ```text
   [ 'a got conn-1', 'b got conn-2', 'c got conn-1' ]
   ```

   Звільнене з'єднання віддають одразу тому, хто чекає, минаючи `free`: інакше новий запит міг би перехопити його поза чергою. Одне тут лишилося недоробленим: якщо створення впало, а хтось уже чекає, його ніхто не розбудить. У справжньому пулі в гілці `catch` першому з черги пробують створити нове з'єднання.

9. Один із розв'язків:

   ```js
   const memoryStores = () => {
     const [users, orders] = [new Map(), new Map()];
     return {
       users: { create: (u) => { users.set(u.id, { ...u }); return u.id; }, get: (id) => users.get(id) ?? null },
       orders: {
         create(o) {
           if (!users.has(o.userId)) throw new Error(`no user ${o.userId}`);
           orders.set(o.id, { ...o });
           return o.id;
         },
         byUser: (userId) => [...orders.values()].filter((o) => o.userId === userId),
       },
     };
   };
   const { users, orders } = memoryStores();
   users.create({ id: 1, name: "Ann" });
   orders.create({ id: 10, userId: 1 });
   console.log(orders.byUser(1));
   try {
     orders.create({ id: 11, userId: 2 });
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   [ { id: 10, userId: 1 } ]
   no user 2
   ```

   Перевірка можлива саме тому, що обидва сховища створено разом і вони бачать одне одного.
