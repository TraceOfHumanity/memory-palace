# Decorator — патерн «та сама річ, але вміє більше»

Є функція, що питає курс валют. Треба, щоб вона запам'ятовувала відповідь. А ще повторювала запит при збої. А ще писала в журнал. Можна дописати все це всередину, і за тиждень три рядки корисного коду потонуть у тридцяти допоміжних. Decorator лишає функцію недоторканою й **обгортає** її: шар кешу, шар повторів, шар журналу. Зовні — та сама функція.

Пов'язані нотатки: [proxy](proxy.md), [chain of responsibility](chain-of-responsibility.md), [composite](composite.md), [adapter](adapter.md), [[05 Композиція і функції вищого порядку]], [[06-composition]], [[09 Декоратори й мови всередині мови]], [[Патерни — зміст]].

---

## 1. Що таке Decorator

Decorator — структурний патерн: об'єкт обгортають іншим, **із тим самим викликом**, який додає щось до, після або замість, а решту передає всередину.

Сила — у словах «той самий виклик». Якщо обгортка зовні така, як обгорнуте, то її теж можна обгорнути. І ще раз. Шари складаються як завгодно, і ніхто, крім того, хто складав, про них не знає. Втратили однаковість — утратили патерн: вийшов [adapter](adapter.md).

Одним словом звуть три речі, і корисно їх не плутати:

| | Що це |
|---|---|
| патерн | об'єкт в об'єкті з тією самою угодою |
| функція-декоратор | функція «функція → функція» |
| запис `@name` | синтаксис, що застосовує функцію до класу чи методу |

## 2. Навіщо не спадкування

Кава буває з молоком, цукром, сиропом. Спадкування потребувало б класу на кожне поєднання: для `n` добавок — 2ⁿ. Крім того, «подвійний цукор» не записати зовсім, а змінити поєднання під час роботи неможливо. Обгортки додаються, а не множаться:

```js
class Coffee {
  cost() {
    return 50;
  }
  description() {
    return "Coffee";
  }
}

class CoffeeDecorator {
  constructor(coffee) {
    this.coffee = coffee;
  }
  cost() {
    return this.coffee.cost();
  }
  description() {
    return this.coffee.description();
  }
}

class Milk extends CoffeeDecorator {
  cost() {
    return super.cost() + 10;
  }
  description() {
    return `${super.description()} + milk`;
  }
}

class Sugar extends CoffeeDecorator {
  cost() {
    return super.cost() + 5;
  }
  description() {
    return `${super.description()} + sugar`;
  }
}

class Syrup extends CoffeeDecorator {
  cost() {
    return super.cost() + 15;
  }
  description() {
    return `${super.description()} + syrup`;
  }
}

let order = new Coffee();
console.log(order.description(), order.cost());

order = new Milk(order);
order = new Sugar(order);
order = new Syrup(order);
console.log(order.description(), order.cost());

const doubleSugar = new Sugar(new Sugar(new Coffee()));
console.log(doubleSugar.description(), doubleSugar.cost());
```

```text
Coffee 50
Coffee + milk + sugar + syrup 80
Coffee + sugar + sugar 60
```

Простежте за викликом `order.cost()` у кінці: `Syrup` кличе `super.cost()`, той питає обгорнутий `Sugar`, той — `Milk`, той — `Coffee`. Відповідь 50 іде назад і дорогою росте: 60, 65, 80. Обгортка не копіює внутрішнє, а **питає** його щоразу.

`CoffeeDecorator`, що просто передає все далі, — не дрібниця. Якщо в об'єкта двадцять методів, кожен шар мусить пропустити ті дев'ятнадцять, які його не цікавлять. Забудеш один — шар стане стіною. Тому декоратори люблять **вузькі** угоди, а найвужча з можливих — одна функція.

## 3. Порядок шарів

```js
class Discount extends CoffeeDecorator {
  cost() {
    return super.cost() * 0.5;
  }
}

console.log(new Discount(new Milk(new Coffee())).cost());
console.log(new Milk(new Discount(new Coffee())).cost());
```

```text
30
35
```

Знижка на все й знижка лише на каву — різні правила. Порядок — частина змісту, і в серйозних випадках його виводять із питання «що має бачити цей шар?»:

```js
const withCache = (f) => {
  const seen = new Map();
  return async (x) => {
    if (!seen.has(x)) seen.set(x, await f(x));
    return seen.get(x);
  };
};
const withLog = (log) => (f) => async (x) => {
  const r = await f(x);
  log.push(`${x}→${r}`);
  return r;
};
const load = async (x) => x * 10;
for (const [name, build] of [
  ["log outside cache", (log) => withLog(log)(withCache(load))],
  ["cache outside log", (log) => withCache(withLog(log)(load))],
]) {
  const log = [];
  const f = build(log);
  await f(1);
  await f(1);
  console.log(name, log);
}
```

```text
log outside cache [ '1→10', '1→10' ]
cache outside log [ '1→10' ]
```

Журнал зовні рахує, **скільки разів питали**. Журнал усередині — **скільки разів справді ходили**. Обидва питання добрі, але це різні питання. Ще приклади:

- повтор зовні межі часу — межа на **кожну** спробу; навпаки — межа на всі разом;
- кеш зовні перевірки прав — витік: відповідь адміністратора дістанеться гостеві;
- повтор зовні транзакції — правильно; всередині — повторюватимуть у вже зіпсованій транзакції.

## 4. Обгортка над об'єктом

```js
class PlainStorage {
  #data = new Map();
  write(key, value) {
    this.#data.set(key, value);
  }
  read(key) {
    return this.#data.get(key);
  }
}

class LoggingStorage {
  constructor(inner) {
    this.inner = inner;
  }
  write(key, value) {
    console.log(`  [log] write ${key}`);
    this.inner.write(key, value);
  }
  read(key) {
    console.log(`  [log] read ${key}`);
    return this.inner.read(key);
  }
}

class EncryptedStorage {
  constructor(inner) {
    this.inner = inner;
  }

  #scramble = (s) => [...s].reverse().join("");
  write(key, value) {
    this.inner.write(key, this.#scramble(value));
  }
  read(key) {
    return this.#scramble(this.inner.read(key));
  }
}

const storage = new LoggingStorage(new EncryptedStorage(new PlainStorage()));
storage.write("token", "abc123");
console.log(storage.read("token"));
```

```text
  [log] write token
  [log] read token
abc123
```

Шари незалежні: сховище не знає, що його шифрують, а журнал — що пише про зашифроване. (Обертання рядка тут лише замість справжнього шифру.) Кожен робить одну річ, і кожен можна перевірити окремо з простою підробкою всередині.

## 5. Функції-декоратори

У JavaScript обгортають здебільшого функції:

```js
const withLogging = (fn) => (...args) => {
  console.log(`  call ${fn.name}(${args.join(", ")})`);
  const result = fn(...args);
  console.log(`  result: ${result}`);
  return result;
};

const withTiming = (fn) => (...args) => {
  const start = performance.now();
  const result = fn(...args);
  const ms = performance.now() - start;
  console.log(`  ${fn.name} took ${ms < 5 ? "<5" : ms.toFixed(0)} ms`);
  return result;
};

const withRetry = (times) => (fn) => (...args) => {
  let lastError;
  for (let attempt = 1; attempt <= times; attempt++) {
    try {
      return fn(...args);
    } catch (err) {
      lastError = err;
      console.log(`  attempt ${attempt} failed: ${err.message}`);
    }
  }
  throw lastError;
};

function add(a, b) {
  return a + b;
}

const decoratedAdd = withLogging(withTiming(add));
decoratedAdd(2, 3);

const compose = (...decorators) => (fn) => decorators.reduceRight((acc, d) => d(acc), fn);

let attempts = 0;
function flaky() {
  attempts++;
  if (attempts < 3) throw new Error("temporary failure");
  return "success";
}

const reliable = compose(withLogging, withRetry(3))(flaky);
console.log(reliable());
```

```text
  call (2, 3)
  add took <5 ms
  result: 5
  call ()
  attempt 1 failed: temporary failure
  attempt 2 failed: temporary failure
  result: success
success
```

Три правила доброї обгортки, кожне з ціною за порушення.

**Передати все.** `(...args)` і `return`. Забутий `return` перетворить `add(2, 3)` на `undefined`.

**Зберегти `this`.** Якщо обгортають метод, потрібні `function` і `fn.apply(this, args)`:

```js
function withLoggingMethod(fn) {
  return function (...args) {
    console.log(`  method ${fn.name}`);
    return fn.apply(this, args);
  };
}

const counter = {
  value: 10,
  inc: withLoggingMethod(function inc() {
    return ++this.value;
  }),
};
console.log(counter.inc());
```

```text
  method inc
11
```

Стрілка тут узяла б `this` місця, де її написано, і `this.value` зламалося б.

**Не збрехати про час.** Якщо функція повертає проміс, «після» настає не тоді, коли вона повернулася:

```js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const events = [];
const around =
  (f) =>
  (...args) => {
    events.push("start");
    try {
      return f(...args);
    } finally {
      events.push("end");
    }
  };
const aroundAsync =
  (f) =>
  async (...args) => {
    events.push("start");
    try {
      return await f(...args);
    } finally {
      events.push("end");
    }
  };
const work = async () => {
  await sleep(5);
  events.push("work");
};
await around(work)();
await aroundAsync(work)();
console.log(events.join(" "));
```

```text
start end work start work end
```

Перша обгортка «скінчилася» до роботи. Вона не виміряє часу й не зловить помилки. Але `aroundAsync` на синхронній функції теж зрадить угоду: вона поверне проміс замість значення. Універсальна обгортка мусить дивитися на результат — або чесно казати, для яких функцій вона.

Ще обгортка губить `name` і `length`. Це шкодить повідомленням про помилки й бібліотекам, що дивляться на число параметрів (Express відрізняє обробник помилок саме так):

```js
const preserve = (wrapper, original) => Object.defineProperty(wrapper, "name", { value: original.name });

console.log(add.name);
console.log(withLogging(add).name);
console.log(preserve(withLogging(add), add).name);
```

```text
add

add
```

## 6. Зсередини корисного декоратора

Візьмімо кеш і доведімо його від іграшки до робочого. У простого варіанта чотири вади: росте без межі, не старіє, пам'ятає помилки й пускає десять однакових запитів, доки перший не відповів.

```js
const memoize = (
  f,
  { key = JSON.stringify, ttl = Infinity, max = Infinity, now = Date.now } = {},
) => {
  const entries = new Map();
  const wrapped = function (...args) {
    const k = key(args);
    const hit = entries.get(k);
    if (hit && now() - hit.at < ttl) {
      entries.delete(k);
      entries.set(k, hit);
      return hit.value;
    }
    const value = f.apply(this, args);
    entries.delete(k);
    entries.set(k, { value, at: now() });
    if (typeof value?.then === "function")
      value.then(null, () => {
        if (entries.get(k)?.value === value) entries.delete(k);
      });
    if (entries.size > max) entries.delete(entries.keys().next().value);
    return value;
  };
  wrapped.forget = (...args) => entries.delete(key(args));
  return Object.defineProperty(wrapped, "name", { value: f.name });
};
let time = 0;
let calls = 0;
const rate = memoize(
  async (code) => {
    calls++;
    if (code === "BAD") throw new Error("no such code");
    return `${code} #${calls}`;
  },
  { ttl: 100, max: 2, now: () => time },
);
console.log(await Promise.all([rate("USD"), rate("USD")]), calls);
await rate("BAD").catch(() => {});
await rate("BAD").catch(() => {});
console.log("failures are not remembered:", calls);
time = 200;
console.log(await rate("USD"), rate.name);
```

```text
[ 'USD #1', 'USD #1' ] 1
failures are not remembered: 3
USD #4
```

Зверніть увагу: у `Map` лежить **проміс**, тож другий запит приєднався до першого; порядок у `Map` служить чергою «хто найдавніше потрібен». І одна межа, якої обгортка не знає: чи можна взагалі кешувати цю функцію. Якщо вона залежить від чогось, крім аргументів, або щось змінює, — ні.

## 7. Запис `@decorator`

Синтаксис лише застосовує функцію до частини класу в мить його створення. Ось те саме руками:

```js
function Log(target, key) {
  const original = target[key];
  target[key] = function (...args) {
    console.log(`  @Log ${key}(${args.join(", ")})`);
    return original.apply(this, args);
  };
}

class Service {
  load(id) {
    return `data ${id}`;
  }
}
Log(Service.prototype, "load");
console.log(new Service().load(7));
```

```text
  @Log load(7)
data 7
```

Є **дві несумісні** версії. Стара (`experimentalDecorators` у TypeScript) — та, яку знають Nest, Angular і TypeORM: функція отримує `(target, key, descriptor)`. Нова, стандартна, отримує `(value, context)`; її TypeScript уміє з версії 5.0. Сам JavaScript у Node цього запису ще не виконує, потрібен компілятор. Подробиці — в [[09 Декоратори й мови всередині мови]].

Тонкість: у Nest більшість декораторів **нічого не обгортають**. `@Get("/users")` лише записує біля методу позначку, а каркас потім її читає. Запис той самий, патерн інший.

## 8. Ціна обгорток

- **Стек викликів**: п'ять шарів — п'ять зайвих рядків у кожній помилці, і всі звуться однаково, якщо не зберегти імен.
- **Тотожність**: `wrapped !== original`. Відписатися, передавши оригінал, не вдасться; `instanceof` не впізнає.
- **Внутрішні виклики не бачать шарів.** Якщо `service.a()` кличе `this.b()`, а обгорнуто `b`, виклик піде повз обгортку:

```js
const service = { a() { return `a(${this.b()})`; }, b() { return "b"; } };
const decorated = { a: () => service.a(), b: () => `[${service.b()}]` };
console.log(decorated.b(), decorated.a());
```

```text
[b] a(b)
```

  На цьому спотикаються всі, хто ставить `@Transactional` чи кеш на метод і кличе його зсередини того самого класу.
- **Прибрати шар із середини неможливо.** Складайте з переліку, а не міняйте складене.

## 9. Схожі патерни

| | Виклик | Намір | Хто складає |
|---|---|---|---|
| **Decorator** | той самий | додати поведінку | той, хто користується, скільки завгодно шарів |
| [Proxy](proxy.md) | той самий | керувати доступом | зазвичай сам автор, один шар |
| [Adapter](adapter.md) | інший | сумісність | один |
| [Composite](composite.md) | той самий | зібрати багатьох | дерево |
| [Chain of responsibility](chain-of-responsibility.md) | той самий | шари списком, можуть обірвати | список |

Код декоратора й проксі часто не відрізнити. Різниця — у відповіді на питання «навіщо».

## Ключовий приклад: запит, який інколи не вдається

`getRate` падає приблизно раз на три рази. Треба три спроби, пам'ять на відповідь і журнал.

```js
let tries = 0;
const fetchRate = async (code) => {
  tries++;
  if (tries < 3) throw new Error("network");
  return { code, rate: 41.5 };
};
```

**Спосіб 1. Усе в одній функції.**

```js
const cache = new Map();
const getRate = async (code) => {
  if (cache.has(code)) { console.log("cached"); return cache.get(code); }
  for (let i = 1; ; i++) {
    try {
      const r = await fetchRate(code);
      cache.set(code, r);
      return r;
    } catch (e) {
      console.log(`try ${i}: ${e.message}`);
      if (i === 3) throw e;
    }
  }
};
await getRate("USD");
await getRate("USD");
```

```text
try 1: network
try 2: network
cached
```

Працює. Для наступної функції весь цей каркас перепишуть знову, і там забудуть `throw`.

**Спосіб 2. Вкладені обгортки.**

```js
const withRetry = (times, onFail = () => {}) => (f) => async (...args) => {
  for (let i = 1; ; i++) {
    try {
      return await f(...args);
    } catch (e) {
      onFail(i, e);
      if (i >= times) throw e;
    }
  }
};
const withCache = (f) => {
  const seen = new Map();
  return (key) => {
    if (!seen.has(key)) seen.set(key, f(key).catch((e) => { seen.delete(key); throw e; }));
    return seen.get(key);
  };
};
const getRate = withCache(withRetry(3, (i, e) => console.log(`try ${i}: ${e.message}`))(fetchRate));
console.log(await getRate("USD"), (await getRate("USD")).rate, "tries:", tries);
```

```text
try 1: network
try 2: network
{ code: 'USD', rate: 41.5 } 41.5 tries: 3
```

Кожен шар перевіряється окремо й годиться будь-де.

**Спосіб 3. Перелік шарів.**

```js
const pipe = (f, ...layers) => layers.reduce((inner, layer) => layer(inner), f);
const retry =
  (times) =>
  (f) =>
  async (...a) => {
    for (let i = 1; ; i++)
      try {
        return await f(...a);
      } catch (e) {
        if (i >= times) throw e;
      }
  };
const timed =
  (report) =>
  (f) =>
  async (...a) => {
    const t = performance.now();
    try {
      return await f(...a);
    } finally {
      report(f.name || "anonymous", performance.now() - t >= 0);
    }
  };
const isProduction = true;
const getRate = pipe(
  fetchRate,
  ...[timed((name, ok) => console.log("measured", name, ok)), isProduction && retry(3)].filter(
    Boolean,
  ),
);
console.log(await getRate("USD"));
```

```text
measured fetchRate true
measured fetchRate true
measured fetchRate true
{ code: 'USD', rate: 41.5 }
```

Читається **від середини назовні**: спершу час кожної спроби, зовні повтори. Склад — дані, тож шар вмикають за умовою.

**Урок:** обгортайте те, що **повторюється довкола різних функцій** і не стосується їхньої суті. Якщо шар потрібен рівно одній функції, його рядки чесніше лишити в ній.

## Кілька способів зрозуміти

- **Одяг.** Сорочка, светр, плащ: людина всередині та сама, а порядок важить.
- **Матрьошка.** Кожна зовні така сама, як попередня, і містить її.
- **Функція від функції.** `f → g`, де `g` кличуть так само, як `f`. Ланцюг обгорток — композиція.
- **Лапки довкола тексту.** До, після, але не всередині.

## Передбачте

**1.** `compose(upper, exclaim)` і `compose(exclaim, upper)` — де результат різний: для «до верхнього регістру» й «додати !»?

*Міркування:* ніде: знак оклику не має регістру. Порядок важить лише тоді, коли один шар змінює те, на що дивиться інший. Замініть `!` на ` ok`, і різниця з'явиться.

**2.** `button.addEventListener("click", withLog(save))`, а потім `removeEventListener("click", withLog(save))`. Чи відпишеться?

*Міркування:* ні: кожен виклик `withLog` робить нову функцію. Обгортку треба зберегти в змінній.

**3.** `["1", "2", "3"].map(parseInt)` дає дивне, а `map(unary(parseInt))`, де `unary = (f) => (x) => f(x)`?

*Міркування:* `[1, 2, 3]`. `unary` — декоратор, що **забирає**: не пускає всередину індекс, який `parseInt` сприймав за основу числення.

```js
const compose = (...layers) => (f) => layers.reduceRight((g, layer) => layer(g), f);
const upper = (f) => (x) => f(x).toUpperCase();
const ok = (f) => (x) => `${f(x)} ok`;
const id = (x) => x;
console.log(compose(upper, ok)(id)("hi"), "|", compose(ok, upper)(id)("hi"));
const unary = (f) => (x) => f(x);
console.log(["1", "2", "3"].map(parseInt), ["1", "2", "3"].map(unary(parseInt)));
```

```text
HI OK | HI ok
[ 1, NaN, NaN ] [ 1, 2, 3 ]
```

## Типові помилки

- **Забути `return`, `await` або `this`.**
- **Змінити угоду**: обгортка синхронної функції, що раптом повертає проміс.
- **Кешувати нечисте** або відповідь із правами.
- **Проковтнути помилку** в шарі журналу.
- **Обгортати всередині циклу чи малювання**: щоразу нова функція, і кеш у ній завжди порожній.
- **Вважати, що внутрішні виклики проходять крізь шари.**

## Шпаргалка

- Той самий виклик зовні й усередині — інакше це не декоратор.
- `(...args) => f(...args)`; для методів — `function` і `apply`; для промісів — `await`.
- Порядок: «що цей шар має бачити?».
- Зберігайте `name`; обгортку для відписки тримайте в змінній.
- Складайте з переліку.
- `@запис` — це застосування; дві версії несумісні.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим декоратор кращий за спадкування для «добавок»?

**2.** Чому обгортка мусить мати той самий виклик?

**3.** Де має стояти перевірка прав відносно кешу?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const once = (f) => { let done = false; return (...a) => { if (!done) { done = true; return f(...a); } }; };
const init = once(() => "ready");
console.log(init(), init());
```

**5.** Після обгортання `withLog(obj.save)` метод каже, що `this` не визначено. Два способи виправити?

**6.** Повтори поставили довкола функції «списати гроші». Чим це небезпечно й що додати?

### Рівень 3. Написати

**7.** `withTimeout(ms)`, що ще й скасовує роботу через `AbortSignal`.

**8.** `debounce` як декоратор, у якого всі відкладені виклики отримують результат останнього.

**9.** `limit(n)`: не більш як `n` одночасних викликів, решта чекає в черзі.

### Відповіді

1. `n` обгорток замість 2ⁿ класів; поєднання вибирають під час роботи; шар можна застосувати двічі.

2. Щоб її можна було підставити замість оригіналу й обгорнути ще раз. Інакше той, хто кличе, мусить знати про обгортку.

3. Зовні кешу: спершу права, потім збережена відповідь. Або ключ кешу має містити користувача.

4. `ready undefined`: другий виклик нічого не повертає. Добрий `once` запам'ятовує результат.

5. У декораторі `function (...args) { return f.apply(this, args); }` і призначати назад в об'єкт; або прив'язати заздалегідь: `withLog(obj.save.bind(obj))`.

6. Запит міг виконатися, а відповідь загубитися: повтор спише вдруге. Потрібен ключ ідемпотентності, однаковий для всіх спроб.

7. Один із розв'язків:

   ```js
   const withTimeout =
     (ms) =>
     (f) =>
     async (arg, { signal } = {}) => {
       const timeout = AbortSignal.timeout(ms);
       const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
       const aborted = new Promise((_, reject) =>
         combined.addEventListener("abort", () => reject(combined.reason), { once: true }),
       );
       return Promise.race([f(arg, { signal: combined }), aborted]);
     };
   let stopped = false;
   const slow = (ms, { signal }) =>
     new Promise((resolve) => {
       const timer = setTimeout(() => resolve("done"), ms);
       signal.addEventListener("abort", () => {
         clearTimeout(timer);
         stopped = true;
       });
     });
   const limited = withTimeout(20)(slow);
   console.log(await limited(1));
   await limited(5000).catch((e) => console.log(e.name, stopped));
   ```

   ```text
   done
   TimeoutError true
   ```

   Просте `Promise.race` перестало б чекати, але робота тривала б далі. Сигнал її спиняє.

8. Один із розв'язків:

   ```js
   const debounce = (ms) => (f) => {
     let timer;
     let waiting = [];
     return (...args) => new Promise((resolve, reject) => {
       waiting.push({ resolve, reject });
       clearTimeout(timer);
       timer = setTimeout(async () => {
         const batch = waiting;
         waiting = [];
         try {
           const result = await f(...args);
           batch.forEach((w) => w.resolve(result));
         } catch (e) {
           batch.forEach((w) => w.reject(e));
         }
       }, ms);
     });
   };
   let calls = 0;
   const search = debounce(10)(async (q) => { calls++; return `results for ${q}`; });
   console.log(await Promise.all([search("c"), search("ca"), search("cat")]), calls);
   ```

   ```text
   [ 'results for cat', 'results for cat', 'results for cat' ] 1
   ```

9. Один із розв'язків:

   ```js
   const limit = (n) => (f) => {
     let active = 0;
     const queue = [];
     const next = () => {
       if (active >= n || !queue.length) return;
       active++;
       const { args, resolve, reject } = queue.shift();
       Promise.resolve()
         .then(() => f(...args))
         .then(resolve, reject)
         .finally(() => {
           active--;
           next();
         });
     };
     return (...args) =>
       new Promise((resolve, reject) => {
         queue.push({ args, resolve, reject });
         next();
       });
   };
   let now = 0;
   let peak = 0;
   const job = limit(2)(async (x) => {
     peak = Math.max(peak, ++now);
     await new Promise((r) => setTimeout(r, 3));
     now--;
     return x * x;
   });
   console.log(await Promise.all([1, 2, 3, 4, 5].map(job)), "peak:", peak);
   ```

   ```text
   [ 1, 4, 9, 16, 25 ] peak: 2
   ```
