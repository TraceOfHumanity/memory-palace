# Strategy — патерн «змінний алгоритм»

Магазин рахує доставку. Спершу вона одна, потім їх три, потім відділ продажів просить «найдешевшу з доступних», а тестам потрібна така, що завжди коштує 10. Сам магазин при цьому не змінився: він, як і раніше, додає вартість доставки до суми. Змінюється лише **спосіб**. Strategy — про те, як зробити спосіб окремою деталлю, яку вставляють ззовні.

Пов'язані нотатки: [state](state.md), [template method](template-method.md), [factory](factory.md), [bridge](bridge.md), [[05 Композиція і функції вищого порядку]], [[02-open-closed]], [[Патерни — зміст]].

---

## 1. Що таке Strategy

Strategy — поведінковий патерн: кілька способів зробити **те саме** мають однаковий виклик, а потрібний спосіб вибирають зовні. Код, що користується стратегією, не знає, яка саме йому дісталася.

Слово «те саме» тут головне. Пошта й кур'єр — різні способи відповісти на одне питання «скільки коштує довезти це замовлення?». Питання стале, відповіді різні. Якщо сталого питання немає, то й патерну немає: буде просто набір різних функцій.

У JavaScript ви вже ним користуєтеся: `list.sort(compare)`. Алгоритм сортування один, його написали автори рушія, і вони гадки не мають, що таке «дорожчий товар». Місце, де алгоритмові бракує знання, вони лишили відкритим — це і є **точка зміни**. Вставляє знання той, хто викликає.

## 2. Проблема: `switch`, що росте

```js
function deliveryCost(type, order) {
  switch (type) {
    case "post": return 50 + order.weight * 10;
    case "courier": return order.sum > 1000 ? 0 : 120;
    case "pickup": return 0;
    default: throw new Error(`unknown delivery: ${type}`);
  }
}
console.log(deliveryCost("post", { weight: 2, sum: 300 }), deliveryCost("courier", { weight: 2, sum: 1500 }));
```

```text
70 0
```

Один такий `switch` — не біда. Біда, коли поруч з'являється другий із тими самими `case`: для строку доставки, для назви, для перевірки адреси. Новий спосіб доставки тоді правлять у чотирьох місцях, і одне забудуть.

Чому саме так відбувається? Бо `switch` зібрано **за питанням** (скільки коштує), а зміни приходять **за способом** (додали поштомат). Кожна така зміна ріже код упоперек. Strategy повертає його на дев'яносто градусів: усе про поштомат лежить поруч, а питань — сталий перелік.

## 3. Класична форма: об'єкти

```js
class PostDelivery {
  cost(order) { return 50 + order.weight * 10; }
  days() { return 3; }
}
class CourierDelivery {
  #freeFrom;
  constructor(freeFrom) { this.#freeFrom = freeFrom; }
  cost(order) { return order.sum > this.#freeFrom ? 0 : 120; }
  days() { return 1; }
}
class Checkout {
  #delivery;
  constructor(delivery) { this.#delivery = delivery; }
  total(order) { return order.sum + this.#delivery.cost(order); }
  promise() { return `arrives in ${this.#delivery.days()} d`; }
}
const order = { weight: 2, sum: 300 };
for (const d of [new PostDelivery(), new CourierDelivery(1000)]) {
  const checkout = new Checkout(d);
  console.log(checkout.total(order), checkout.promise());
}
```

```text
370 arrives in 3 d
420 arrives in 1 d
```

Три ролі: **контекст** (`Checkout`), **угода** (`cost`, `days`), **стратегії**. Усе про один спосіб зібрано в одному місці.

Що відбувається в `total`: рушій бере об'єкт із поля `#delivery`, шукає в ньому `cost` (через прототип) і викликає знайдене. Рядок `this.#delivery.cost(order)` той самий, а код виконується різний. Це звичайний [поліморфізм](../common/OOP/05-polymorphism.md); патерн додає до нього лише рішення, **що** винести: не весь `Checkout`, а тільки змінну частину.

Той самий ефект можна дістати спадкуванням: `PostCheckout extends Checkout`. Але тоді спосіб доставки вирішено назавжди при створенні, а дві незалежні зміни (доставка й оплата) дадуть добуток класів. Про це — [bridge](bridge.md).

## 4. Форма JavaScript: функції й таблиця

Якщо в стратегії один метод, клас зайвий:

```js
const strategies = {
  post: ({ weight }) => 50 + weight * 10,
  courier: ({ sum }) => (sum > 1000 ? 0 : 120),
  pickup: () => 0,
};
const deliveryCost = (type, order) => {
  if (!Object.hasOwn(strategies, type)) throw new Error(`unknown delivery: ${type}`);
  return strategies[type](order);
};
console.log(deliveryCost("post", { weight: 2, sum: 300 }), Object.keys(strategies));
try {
  deliveryCost("toString", {});
} catch (e) {
  console.log(e.message);
}
```

```text
70 [ 'post', 'courier', 'pickup' ]
unknown delivery: toString
```

`Object.hasOwn` обов'язковий, коли `type` прийшов іззовні: інакше `toString` знайдеться в прототипі. `Map` позбавляє цієї пастки зовсім.

**Налаштована стратегія** — функція, що повертає функцію: `const courier = (freeFrom) => ({ sum }) => (sum > freeFrom ? 0 : 120)`.

## 5. Угода: найважче рішення

Стратегії взаємозамінні рівно настільки, наскільки ясна угода між ними. Сигнатури `cost(order)` замало. Домовитися треба про п'ять речей.

| Питання | Чому важливо |
|---|---|
| Що на вході | одній потрібна вага, іншій — адреса. Якщо давати кожній «лише її», виклики стануть різними |
| Що на виході, в яких одиницях | одна поверне `120`, інша `"120 UAH"`, і сума склеїться в рядок |
| Що означає «не вмію» | виняток, `null` чи `Infinity`? Кожна вигадає своє |
| Чи можна змінювати вхід | стратегія, що дописала щось у замовлення, зіпсує його наступній |
| Синхронно чи ні | перша, якій знадобиться мережа, зробить асинхронними всіх |

Перше питання вирішують так: передають **усе замовлення**, а стратегія бере потрібне. Ціна — стратегія бачить більше, ніж їй треба, і перевіряти її доводиться з цілим замовленням. Якщо потрібне лише їй (тариф, ключ доступу), це не вхід, а **налаштування**: його дають при створенні, як `freeFrom` вище.

Останнє питання підступне. Угода «може повернути число або проміс» змушує кожного, хто викликає, писати `await`, а забутий `await` дає не помилку, а `"300[object Promise]"`:

```js
const strategies = { post: () => 70, api: async () => 95 };
const total = (sum, type) => sum + strategies[type]();
console.log(total(300, "post"), total(300, "api"));
```

```text
370 300[object Promise]
```

Тому вирішіть одразу: або всі синхронні, або всі повертають проміс, навіть найпростіші.

**Перевіряють угоду** одним набором перевірок, прогнаним по кожній стратегії. Нова стратегія, дописана в таблицю, потрапляє під перевірку сама:

```js
const strategies = {
  post: (o) => 50 + o.weight * 10,
  courier: (o) => (o.sum > 1000 ? 0 : 120),
  broken: (o) => {
    o.weight = 0;
    return -5;
  },
};
const orders = [
  { weight: 2, sum: 300 },
  { weight: 0.1, sum: 5000 },
];
const contract = {
  "returns a finite number": (f, o) => Number.isFinite(f(o)),
  "is not negative": (f, o) => f(o) >= 0,
  "does not change the order": (f, o) => {
    const before = JSON.stringify(o);
    f(o);
    return JSON.stringify(o) === before;
  },
  "gives the same answer twice": (f, o) => f(o) === f(o),
};
for (const [name, f] of Object.entries(strategies)) {
  const failed = Object.keys(contract).filter(
    (rule) => !orders.every((o) => contract[rule](f, structuredClone(o))),
  );
  console.log(name, failed.length ? failed : "ok");
}
```

```text
post ok
courier ok
broken [ 'is not negative', 'does not change the order' ]
```

## 6. Хто вибирає

| Вибирає | Приклад |
|---|---|
| той, хто викликає | `sort(byName)` |
| налаштування на старті | `STORAGE=s3` |
| дані | найдешевша доставка |
| середовище | `navigator.share` є чи немає |

**Вибір за даними** — теж звичайний код над списком:

```js
const carriers = [
  { name: "post", can: (o) => o.weight <= 30, cost: (o) => 50 + o.weight * 10 },
  { name: "courier", can: (o) => o.weight <= 10, cost: () => 120 },
  { name: "cargo", can: () => true, cost: (o) => 200 + o.weight * 3 },
];
const cheapest = (order) =>
  carriers.filter((c) => c.can(order)).reduce((a, b) => (b.cost(order) < a.cost(order) ? b : a));
for (const weight of [2, 9, 25, 100]) console.log(weight, cheapest({ weight }).name);
```

```text
2 post
9 courier
25 cargo
100 cargo
```

Нового перевізника дописують у список, а `cheapest` не чіпають.

## 7. Стратегії зі стратегій

Найдешевша доставка теж відповідає на питання «скільки коштує довезти?». Отже, вона **сама стратегія** — складена з інших. Це найсильніший наслідок спільної угоди: стратегії можна комбінувати, і результат підходить туди ж, куди й прості.

```js
const percent = (p) => (o) => (o.sum * p) / 100;
const fixed = (amount) => () => amount;
const when = (test, rule) => (o) => (test(o) ? rule(o) : 0);
const best = (...rules) => (o) => Math.max(0, ...rules.map((r) => r(o)));
const sum = (...rules) => (o) => rules.reduce((total, r) => total + r(o), 0);
const atMost = (limit, rule) => (o) => Math.min(limit, rule(o));

const birthday = when((o) => o.birthday, fixed(100));
const big = when((o) => o.sum >= 1000, percent(10));
const vip = when((o) => o.vip, percent(5));
const discount = atMost(300, sum(best(big, vip), birthday));

for (const order of [
  { sum: 500 },
  { sum: 500, vip: true },
  { sum: 2000, vip: true, birthday: true },
  { sum: 9000, birthday: true },
]) console.log(order, "→", discount(order));
```

```text
{ sum: 500 } → 0
{ sum: 500, vip: true } → 25
{ sum: 2000, vip: true, birthday: true } → 300
{ sum: 9000, birthday: true } → 300
```

Рядок `atMost(300, sum(best(big, vip), birthday))` читається як правило з договору: «більша з двох знижок плюс подарунок на день народження, але не більш як 300». Жодного `if` в оформленні замовлення. Якщо правила треба ще й показувати чи зберігати в базі, їх описують даними — про це [specification](specification.md).

Ціна така сама, як у будь-якої композиції: коли клієнт питає «чому саме 300?», число відповіді не дає. Тоді угоду розширюють: стратегія повертає не `300`, а `{ amount, reason }`.

## 8. Змінити стратегію під час роботи

Спосіб часто міняють на ходу: користувач перемкнув сортування, черга перейшла в ощадливий режим. Для синхронних стратегій це безпечно. Для асинхронних є пастка: стратегію замінили **посеред** роботи.

```js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gzip = { name: "gzip", pack: async (s) => { await sleep(5); return `gz(${s})`; } };
const brotli = { name: "brotli", pack: async (s) => { await sleep(5); return `br(${s})`; } };
class Uploader {
  strategy = gzip;
  async careless(data) {
    const body = await this.strategy.pack(data);
    return `${body} header=${this.strategy.name}`;
  }
  async careful(data) {
    const { strategy } = this;
    const body = await strategy.pack(data);
    return `${body} header=${strategy.name}`;
  }
}
for (const method of ["careless", "careful"]) {
  const uploader = new Uploader();
  const result = uploader[method]("data");
  uploader.strategy = brotli;
  console.log(method, "→", await result);
}
```

```text
careless → gz(data) header=brotli
careful → gz(data) header=gzip
```

`careless` стиснув одним способом, а заголовок написав від іншого: отримувач такого файла не відкриє. Правило: **на початку операції візьміть стратегію в локальну змінну** й до кінця користуйтеся нею.

## 9. Стратегії ззовні: реєстр

Коли способи дописують інші модулі чи команди, таблицю роблять відкритою. Реєстр має відповісти на три питання, які в сталій таблиці не поставали: що робити з повтором імені, коли завантажувати важке і що сказати, коли способу немає.

```js
const createRegistry = (kind) => {
  const loaders = new Map();
  const ready = new Map();
  return {
    add(name, load) {
      if (loaders.has(name)) throw new Error(`${kind} "${name}" is already registered`);
      loaders.set(name, load);
      return this;
    },
    get(name) {
      if (!loaders.has(name))
        throw new Error(`unknown ${kind} "${name}", known: ${[...loaders.keys()].join(", ")}`);
      if (!ready.has(name)) ready.set(name, Promise.resolve().then(loaders.get(name)));
      return ready.get(name);
    },
  };
};
let loaded = 0;
const exporters = createRegistry("exporter")
  .add("json", () => JSON.stringify)
  .add("csv", async () => {
    loaded++;
    return (rows) => rows.map((r) => Object.values(r).join(",")).join("\n");
  });
const rows = [
  { id: 1, name: "Tea" },
  { id: 2, name: "Cup" },
];
console.log((await exporters.get("csv"))(rows));
await exporters.get("csv");
console.log("loaded once:", loaded === 1);
try {
  exporters.get("pdf");
} catch (e) {
  console.log(e.message);
}
```

```text
1,Tea
2,Cup
loaded once: true
unknown exporter "pdf", known: json, csv
```

У браузері `load` зазвичай — `() => import("./csv.js")`: код формату завантажиться, лише коли його виберуть. Перелік відомих імен у тексті помилки коштує один рядок, а заощаджує пошук друкарської помилки.

## 10. Типи

TypeScript уміє стежити, щоб таблиця покривала **всі** способи. Тоді забутий спосіб — помилка збирання, а не скарга покупця:

`delivery.ts`

```ts
type Order = { weight: number; sum: number };
type Kind = "post" | "courier" | "pickup";
type Cost = (order: Order) => number;

const strategies = {
  post: (o) => 50 + o.weight * 10,
  courier: (o) => (o.sum > 1000 ? 0 : 120),
} satisfies Record<Kind, Cost>;
```

Компілятор відповідає: `Property 'pickup' is missing in type …`. `satisfies` перевіряє таблицю, але не розширює її тип. Тип захищає від забутого рядка в коді, але не від чужого значення з мережі: `type` із тіла запиту однаково перевіряють під час роботи.

## 11. Коли не треба

- Спосіб один і другого не видно.
- Два варіанти, різниця в рядок: `if` чесніший.
- «Стратегіям» потрібні різні дані. Тоді це не один і той самий виклик, і спільна угода буде штучною.

**Strategy чи State?** Стратегію вибирають **зовні**, і вони одна про одну не знають. У [State](state.md) об'єкт змінює поведінку **сам**, а стани знають про переходи.

Є й ціна, про яку рідко кажуть: **непрямий виклик важче читати**. Редактор на `strategies[type](order)` не перейде до визначення, бо його не одне. Один `switch` у двадцять рядків, який бачать цілком, часто кращий за шість файлів по десять. Виносьте, коли способи змінюють **різні люди або в різний час**.

## Ключовий приклад: користувач вибирає, як упорядкувати товари

Список можна впорядкувати за ціною, за назвою, за рейтингом, в обидва боки, а за однакового рейтингу дешевше має стояти вище.

```js
const goods = [
  { name: "Tea", price: 90, rating: 5 },
  { name: "Cup", price: 40, rating: 4 },
  { name: "Pot", price: 250, rating: 5 },
  { name: "Mat", price: 30, rating: 4 },
];
const names = (list) => list.map((g) => g.name).join(" ");
```

**Спосіб 1. Розгалуження в порівнювачі.**

```js
const sorted = (list, key, desc) => list.toSorted((a, b) => {
  let d;
  if (key === "price") d = a.price - b.price;
  else if (key === "name") d = a.name.localeCompare(b.name);
  else if (key === "rating") d = a.rating - b.rating || b.price - a.price;
  return desc ? -d : d;
});
console.log(names(sorted(goods, "price")), "|", names(sorted(goods, "rating", true)));
```

```text
Mat Cup Tea Pot | Tea Pot Mat Cup
```

Працює, але поглядьте на `b.price - a.price`: він навмисно навпаки, бо `desc` потім переверне й його. Умови «спосіб», «напрям» і «що за нічиєї» сплелися. А для невідомого `key` порівнювач поверне `undefined` або `NaN`, `sort` сприйме це як «однакові», і список мовчки лишиться невпорядкованим.

**Спосіб 2. Таблиця порівнювачів.**

```js
const orders = {
  cheap: (a, b) => a.price - b.price,
  name: (a, b) => a.name.localeCompare(b.name),
  top: (a, b) => b.rating - a.rating || a.price - b.price,
};
console.log(names(goods.toSorted(orders.cheap)), "|", names(goods.toSorted(orders.top)));
```

```text
Mat Cup Tea Pot | Tea Pot Mat Cup
```

Кожен порядок має ім'я, і читається він прямо: вищий рейтинг, потім нижча ціна. Якщо порядків до десятка — на цьому варто й спинитися.

**Спосіб 3. Порівнювачі з деталей.**

```js
const by = (pick) => (a, b) => (pick(a) < pick(b) ? -1 : pick(a) > pick(b) ? 1 : 0);
const desc = (order) => (a, b) => order(b, a);
const then = (...orders) => (a, b) => {
  for (const order of orders) {
    const d = order(a, b);
    if (d) return d;
  }
  return 0;
};
const top = then(desc(by((g) => g.rating)), by((g) => g.price));
console.log(names(goods.toSorted(top)), "|", names(goods.toSorted(desc(by((g) => g.name)))));
```

```text
Tea Pot Mat Cup | Tea Pot Mat Cup
```

Тепер напрям, ключ і правило для нічиєї незалежні: таблиця з довільними колонками складе порядок із того, що натиснув користувач.

**Урок:** усі три способи передають `sort` ту саму річ — функцію двох товарів. Різниться те, скільки рішень змішано в ній. Спершу дайте способам імена, а збирайте їх із деталей лише тоді, коли поєднань справді багато.

## Кілька способів зрозуміти

- **Змінна насадка.** Міксер один, вінчик і гак різні. Кріплення — угода: яка насадка підходить, вирішує воно.
- **Пропуск у реченні.** «Порахуй суму й додай ____». Речення — контекст, пропуск — точка зміни.
- **Функція як аргумент.** Для програміста на JavaScript Strategy — це колбек, від якого чекають **відповіді**, а не реакції на подію.
- **Таблиця, повернута набік.** `switch` збирає код за питанням, стратегії — за способом.
- **Відкладене рішення.** Автор модуля не знає відповіді зараз, тож дає вирішити тому, хто знатиме.

## Передбачте

**1.** Таблиця `const s = { a: () => 1 }`, а `type` дорівнює `"constructor"`. Що дасть `s[type]?.()`?

*Міркування:* `constructor` знайдеться в прототипі: це `Object`. Виклик `Object()` поверне порожній об'єкт — ні помилки, ні `undefined`. Тому потрібні `Object.hasOwn`, `Map` або об'єкт без прототипу.

**2.** Стратегія — метод класу, що читає `this.rate`. Її передали як `list.map(tariff.cost)`. Чи спрацює?

*Міркування:* ні. Передали лише функцію, без об'єкта; у модулі `this` буде `undefined`, і читання `rate` кине `TypeError`. Передавайте `(o) => tariff.cost(o)`.

**3.** До функції додали параметр `isExpress: boolean`, усередині — `if`. Чи це стратегія?

*Міркування:* ні, це прапорець: усі варіанти всередині, і третій змусить міняти сигнатуру. Але для двох сталих варіантів він може бути простішим за патерн.

```js
const s = { a: () => 1 };
console.log(s["constructor"]?.(), Object.hasOwn(s, "constructor"));
class Tariff { rate = 2; cost(w) { return w * this.rate; } }
const tariff = new Tariff();
try {
  [1, 2].map(tariff.cost);
} catch (e) {
  console.log(e.name);
}
console.log([1, 2].map((w) => tariff.cost(w)));
```

```text
{} false
TypeError
[ 2, 4 ]
```

## Типові помилки

- **Мовчазне замовчування** для невідомого ключа: друкарська помилка стає безкоштовною доставкою.
- **Контекст розпитує стратегію**: `if (this.delivery instanceof PostDelivery)`. Патерн зламано; того, що питають, бракує в угоді.
- **Угода з методами «лише для однієї»**, які решта лишає порожніми.
- **Стан усередині спільної стратегії.** Один об'єкт на всі запити запам'ятав щось від першого й віддав другому. Тримайте стратегії без стану або створюйте на кожен запит.
- **Клас заради одного методу** там, де досить функції.
- **Стратегія змінює вхідні дані**, і відповідь залежить від того, хто рахував першим.

## Шпаргалка

- Однаковий виклик, різне виконання; вибір — зовні.
- У JavaScript стратегія — зазвичай функція, набір — об'єкт або `Map`.
- Клас потрібен, коли методів кілька або є налаштування й стан.
- Ознака, що час: той самий `switch` удруге.
- Невідомий ключ — явна помилка, а не мовчазне замовчування.

| Потрібно | Беріть |
|---|---|
| один метод, без налаштувань | функцію |
| налаштування | функцію, що повертає функцію |
| кілька пов'язаних методів | об'єкт або клас |
| сталий набір | таблицю й `satisfies` |
| набір, відкритий іншим | реєстр із помилкою на повтор |
| вибір за даними | список із `can` і `cost` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Назвіть три стратегії у стандартній бібліотеці.

**2.** Чим погано `strategies[type]?.(order) ?? 0`?

**3.** Стратегії потрібні лише для тестів. Чи доречно?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
class Printer {
  prefix = ">";
  print(text) { return `${this.prefix} ${text}`; }
}
const p = new Printer();
const strategies = { plain: String, fancy: p.print };
try {
  console.log(strategies.plain("a"), strategies.fancy("b"));
} catch (e) {
  console.log(e.name);
}
```

**5.** Стратегія `insured` змінює ціну будь-якої іншої. Чи це стратегія?

**6.** Де перевіряти, що всі стратегії виконують угоду?

### Рівень 3. Написати

**7.** Повтори запиту з різними стратегіями паузи.

**8.** Експорт таблиці у формати, які можна дописувати ззовні.

**9.** Знижки, де перемагає найвигідніша для клієнта.

### Відповіді

1. Порівнювач у `sort`, `replacer` у `JSON.stringify`, `replace` з функцією. Також `key` у `Map.groupBy`.

2. Помилка в назві стане безкоштовною доставкою. Невідоме має падати.

3. Так, якщо справжній спосіб іде в мережу: тоді підміна й робоча реалізація — дві стратегії.

4. `a undefined b` — метод відірвано від `p`, тож `this` — сам об'єкт `strategies`, у якого немає `prefix`. Треба `(t) => p.print(t)`.

5. Ні, це [декоратор](decorator.md): `insured(post)` обгортає іншу й має той самий виклик.

6. Одним набором тестів, прогнаним по **кожній**: невід'ємна ціна, число, без зміни замовлення.

7. Один з розв'язків:

   ```js
   const constant = (ms) => () => ms;
   const exponential = (base, max) => (attempt) => Math.min(max, base * 2 ** attempt);
   const jitter =
     (strategy, random = Math.random) =>
     (attempt) =>
       Math.round(strategy(attempt) * random());
   const plan = (strategy, times) => Array.from({ length: times }, (_, i) => strategy(i));
   console.log(
     plan(constant(100), 4),
     plan(exponential(100, 1000), 6),
     plan(
       jitter(exponential(100, 1000), () => 0.5),
       4,
     ),
   );
   ```

   ```text
   [ 100, 100, 100, 100 ] [ 100, 200, 400, 800, 1000, 1000 ] [ 50, 100, 200, 400 ]
   ```
   `jitter` — уже декоратор стратегії.

8. Один з розв'язків:

   ```js
   const exporters = new Map();
   const register = (name, f) => {
     if (exporters.has(name)) throw new Error(`exporter ${name} already exists`);
     exporters.set(name, f);
   };
   const exportAs = (name, rows) => {
     const f = exporters.get(name);
     if (!f) throw new Error(`no exporter ${name}, available: ${[...exporters.keys()].join(", ")}`);
     return f(rows);
   };
   const cell = (v) => (/[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
   register("json", JSON.stringify);
   register("csv", (rows) =>
     [Object.keys(rows[0]), ...rows.map(Object.values)].map((r) => r.map(cell).join(",")).join("\n"),
   );
   const rows = [
     { name: "Tea, green", price: 5 },
     { name: 'Cup "XL"', price: 9 },
   ];
   console.log(exportAs("csv", rows));
   try {
     exportAs("xml", rows);
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   name,price
   "Tea, green",5
   "Cup ""XL""",9
   no exporter xml, available: json, csv
   ```

9. Один з розв'язків:

   ```js
   const none = (sum) => sum;
   const percent = (p) => (sum) => Math.round(sum * (100 - p) / 100);
   const minus = (n, from) => (sum) => (sum >= from ? sum - n : sum);
   const best = (...strategies) => (sum) => Math.min(...strategies.map((s) => s(sum)));
   const price = best(none, percent(10), minus(50, 200));
   console.log([100, 200, 400, 1000].map(price));
   ```

   ```text
   [ 90, 150, 350, 900 ]
   ```
   `best` складає стратегії в нову з тим самим викликом: це [composite](composite.md).
