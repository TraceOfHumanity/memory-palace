# Strategy — патерн «змінний алгоритм»

## 1. Що таке Strategy

Strategy — поведінковий патерн: кілька способів зробити **те саме** мають однаковий виклик, а потрібний спосіб вибирають зовні. Код, що користується стратегією, не знає, яка саме йому дісталася.

Коли корисно: способів кілька й з'являтимуться нові (доставка, знижки, стиснення); вибір залежить від налаштувань або користувача; спосіб треба перевірити окремо.

У JavaScript ви вже ним користуєтеся: `list.sort(compare)`. Сортування одне, а порядок — стратегія.

Пов'язані нотатки: [state](state.md), [template method](template-method.md), [factory](factory.md), [[05 Композиція і функції вищого порядку]], [[Патерни — зміст]].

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

## 5. Хто вибирає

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
const cheapest = (order) => carriers.filter((c) => c.can(order)).reduce((a, b) => (b.cost(order) < a.cost(order) ? b : a));
for (const weight of [2, 9, 25, 100]) console.log(weight, cheapest({ weight }).name);
```

```text
2 post
9 courier
25 cargo
100 cargo
```

Нового перевізника дописують у список, а `cheapest` не чіпають.

## 6. Коли не треба

- Спосіб один і другого не видно.
- Два варіанти, різниця в рядок: `if` чесніший.
- «Стратегіям» потрібні різні дані. Тоді це не один і той самий виклик, і спільна угода буде штучною.

**Strategy чи State?** Стратегію вибирають **зовні**, і вони одна про одну не знають. У [State](state.md) об'єкт змінює поведінку **сам**, а стани знають про переходи.

## Підсумок

- Однаковий виклик, різне виконання; вибір — зовні.
- У JavaScript стратегія — зазвичай функція, набір — об'єкт або `Map`.
- Клас потрібен, коли методів кілька або є налаштування й стан.
- Ознака, що час: той самий `switch` удруге.
- Невідомий ключ — явна помилка, а не мовчазне замовчування.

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
   const jitter = (strategy, random = Math.random) => (attempt) => Math.round(strategy(attempt) * random());
   const plan = (strategy, times) => Array.from({ length: times }, (_, i) => strategy(i));
   console.log(plan(constant(100), 4), plan(exponential(100, 1000), 6), plan(jitter(exponential(100, 1000), () => 0.5), 4));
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
   register("csv", (rows) => [Object.keys(rows[0]), ...rows.map(Object.values)].map((r) => r.map(cell).join(",")).join("\n"));
   const rows = [{ name: "Tea, green", price: 5 }, { name: 'Cup "XL"', price: 9 }];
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
