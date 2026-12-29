# WeakRef і FinalizationRegistry — слабкі посилання й фіналізатори

`WeakMap` і `WeakSet` тримають слабко **ключі**, але не дають перелічити записи й не дозволяють слабко тримати **значення**. Два низькорівневі примітиви ES2021 закривають цю прогалину. `WeakRef` — слабке посилання на один об'єкт: через нього можна дістати об'єкт, поки той живий, але посилання не заважає GC. `FinalizationRegistry` — реєстр, що **може** викликати колбек після того, як зареєстрований об'єкт зібрано. З них будують кеші великих об'єктів за рядковими ключами, ітеровані «слабкі» колекції, слабких слухачів подій і страховку від незвільнених ресурсів.

Специфікація прямо радить уникати цих інструментів, якщо можна обійтися без них: поведінка залежить від GC, а він різний у різних рушіях і навіть у різних запусках.

Пов'язані нотатки: [WeakMap.md](../WeakMap/WeakMap.md), [WeakSet.md](../WeakSet/WeakSet.md), [Map.md](../Map/Map.md), [Symbol.md](../Symbol/Symbol.md).

## 1. `WeakRef`

| Операція | Результат |
|---|---|
| `new WeakRef(target)` | слабке посилання; `target` — об'єкт або незареєстрований символ |
| `ref.deref()` | об'єкт, якщо він живий, інакше `undefined` |

```js
const user = { name: "Ann" };
const ref = new WeakRef(user);
console.log(ref.deref() === user, ref.deref().name, Object.prototype.toString.call(ref), ref);
try {
  new WeakRef("text");
} catch (e) {
  console.log(e.name, e.message);
}
console.log(new WeakRef(Symbol("id")).deref().description);
```

```text
▶ true Ann [object WeakRef] WeakRef {}
▶ TypeError WeakRef: invalid target
▶ id
```

### Гарантія «до кінця завдання» (KeepDuringJob)

Рушій зобов'язаний тримати живим об'єкт, з якого **у поточному синхронному завданні** створили `WeakRef` або на якому викликали `deref()`, — до кінця цього завдання. Без цього правила код `if (ref.deref()) ref.deref().x` міг би впасти між двома викликами. Наслідок: усередині одного синхронного фрагмента `deref()` завжди повертає той самий результат, а побачити зникнення об'єкта можна лише після `await` чи в наступній макрозадачі.

```js
let target = { big: new Array(10_000).fill(0) };
const ref = new WeakRef(target);
target = null;

globalThis.gc();
console.log("same job:", ref.deref() !== undefined);

await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log("next job:", ref.deref());
```

```text
▶ same job: true
▶ next job: undefined
```

Правильний шаблон використання — один раз отримати об'єкт у локальну змінну й далі працювати з нею (сильне посилання на час роботи):

```js
const obj = ref.deref();
if (obj) {
  obj.update();
  render(obj);
}
```

## 2. `FinalizationRegistry`

| Операція | Результат |
|---|---|
| `new FinalizationRegistry(cleanup)` | реєстр з колбеком `cleanup(heldValue)` |
| `registry.register(target, heldValue, token?)` | `undefined`; `heldValue` передасться в колбек |
| `registry.unregister(token)` | `true`, якщо щось було скасовано |

- `heldValue` — будь-яке значення, яке **не** є самим `target` (інакше він ніколи б не зібрався). Зазвичай це рядковий ключ, дескриптор ресурсу чи маленький об'єкт з даними для прибирання.
- `token` — об'єкт або незареєстрований символ для скасування реєстрації; часто це сам `target` (реєстр тримає токен слабко).
- Одну ціль можна зареєструвати кілька разів; `unregister(token)` скасовує всі реєстрації з цим токеном.

```js
const registry = new FinalizationRegistry((held) => console.log("cleanup", held));
const file = { fd: 3 };
try {
  registry.register(file, file);
} catch (e) {
  console.log(e.message);
}
registry.register(file, "fd 3", file);
registry.register(file, "fd 3 duplicate", file);
console.log(registry.unregister(file), registry.unregister(file));
try {
  registry.register(file, "x", "token");
} catch (e) {
  console.log(e.message);
}
```

```text
▶ FinalizationRegistry.prototype.register: target and holdings must not be same
▶ true false
▶ Invalid unregisterToken ('token')
```

### Коли викликається колбек

Після того як GC зібрав ціль, рушій **може** поставити колбек у чергу як окрему задачу. Гарантій немає ніяких:

- колбек може бути викликано через довільний час, у довільному порядку відносно інших цілей;
- колбек може не бути викликано **ніколи**: програма завершилась, GC не запускався, сам реєстр став недосяжним;
- під час колбеку ціль уже зібрана — її неможливо «воскресити», колбек отримує лише `heldValue`;
- виняток у колбеку не ламає реєстр, але потрапляє в обробник неперехоплених помилок.

```js
const order = [];
const reg = new FinalizationRegistry((held) => order.push(held));
(() => {
  for (const name of ["a", "b", "c"]) reg.register({ name }, name);
})();
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(order.length, [...order].sort());
```

```text
▶ 3 [ 'a', 'b', 'c' ]
```

Тому фіналізатори — **лише страховка**. Ресурси (файли, сокети, з'єднання) закривають явно: `close()`, `try/finally` або `using` (явне керування ресурсами, ES2026), а реєстр лише попереджає або прибирає, якщо програміст забув.

```js
class TempFile {
  static #leaks = new FinalizationRegistry((path) => console.log(`leak: ${path} was never closed`));
  constructor(path) {
    this.path = path;
    TempFile.#leaks.register(this, path, this);
  }
  [Symbol.dispose]() {
    TempFile.#leaks.unregister(this);
    console.log(`closed ${this.path}`);
  }
}
{
  using file = new TempFile("/tmp/report.csv");
  console.log("writing", file.path);
}
console.log("after block");
```

```text
▶ writing /tmp/report.csv
▶ closed /tmp/report.csv
▶ after block
```

## 3. Застосування

### Кеш великих об'єктів за рядковим ключем

`WeakMap` не підходить для кешу «URL → розібране зображення», бо ключ-рядок не можна тримати слабко. Рішення: `Map` ключ → `WeakRef` на значення плюс `FinalizationRegistry`, що прибирає мертві записи з мапи. Поки значення хтось використовує, кеш повертає той самий об'єкт; коли всі забули — GC може його зібрати.

```js
class WeakValueCache {
  #map = new Map();
  #registry = new FinalizationRegistry((key) => {
    const ref = this.#map.get(key);
    if (ref && ref.deref() === undefined) this.#map.delete(key);
  });

  get(key, create) {
    const cached = this.#map.get(key)?.deref();
    if (cached) return cached;
    const value = create(key);
    this.#map.set(key, new WeakRef(value));
    this.#registry.register(value, key);
    return value;
  }

  get size() {
    return this.#map.size;
  }
}

let created = 0;
const images = new WeakValueCache();
const load = (url) => ({ url, pixels: new Array(10_000).fill(++created) });
let hero = images.get("/hero.png", load);
console.log(images.get("/hero.png", load) === hero, created);

hero = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log("entries after gc:", images.size);
images.get("/hero.png", load);
console.log("reloaded, created:", created);
```

```text
▶ true 1
▶ entries after gc: 0
▶ reloaded, created: 2
```

Перевірка `ref.deref() === undefined` у колбеку важлива: між збиранням старого значення й викликом колбека під тим самим ключем могли вже покласти нове.

### Ітерована слабка колекція

`WeakSet` не можна перебрати. `Set` з `WeakRef` — можна: при переборі мертві посилання пропускаються й видаляються.

```js
class IterableWeakSet {
  #refs = new Set();
  #byTarget = new WeakMap();

  add(obj) {
    if (this.#byTarget.has(obj)) return this;
    const ref = new WeakRef(obj);
    this.#byTarget.set(obj, ref);
    this.#refs.add(ref);
    return this;
  }

  *[Symbol.iterator]() {
    for (const ref of this.#refs) {
      const obj = ref.deref();
      if (obj) yield obj;
      else this.#refs.delete(ref);
    }
  }
}

const widgets = new IterableWeakSet();
let w1 = { id: 1 };
const w2 = { id: 2 };
widgets.add(w1).add(w2).add(w1);
console.log([...widgets].map((w) => w.id));
w1 = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log([...widgets].map((w) => w.id));
```

```text
▶ [ 1, 2 ]
▶ [ 2 ]
```

### Слабкі слухачі

Сервіс, що розсилає події, не повинен тримати компоненти, які вже прибрано з інтерфейсу, лише тому, що вони забули відписатися. Слухачів тримають через `WeakRef` і пропускають мертвих при розсилці. Важливо: слабко тримати треба **об'єкт-власника**, а не стрілкову функцію, створену на місці, — на неї ніхто більше не посилається, і її зберуть одразу.

## 4. Обмеження й поради

| Правило | Чому |
|---|---|
| не будувати логіку програми на моменті збирання | GC недетермінований і може не запускатися взагалі |
| брати `deref()` один раз у локальну змінну | між викликами в різних завданнях результат може змінитися |
| ресурси закривати явно, реєстр — лише страховка | колбек може не викликатися |
| `heldValue` не повинен посилатися на ціль | інакше ціль житиме вічно (реєстр тримає `heldValue` сильно) |
| колбек не повинен залежати від порядку | порядок не визначено |
| не створювати `WeakRef` на кожен дрібний об'єкт | кожне слабке посилання ускладнює роботу GC |
| у тестах — `--expose-gc`, `await`, потім `gc()` | KeepDuringJob тримає ціль до кінця завдання |

```js
const leaks = [];
const reg = new FinalizationRegistry((held) => leaks.push(held.label));
let obj = { label: "self-held" };
reg.register(obj, { label: obj.label, back: obj });
const ref = new WeakRef(obj);
obj = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref()?.label, leaks);
```

```text
▶ self-held []
```

`heldValue` з полем `back`, що посилається на ціль, тримає її сильно через реєстр — об'єкт не збереться ніколи.

## 5. Як працює збирач: позначити, підмести, перемістити

Щоб розуміти слабкі посилання, треба уявляти, що від них «слабкіше». Модель збирача на кілька рядків:

```js
class Heap {
  #objects = new Map();
  #young = new Set();
  log = [];
  allocate(name, links = []) {
    this.#objects.set(name, { links, age: 0 });
    this.#young.add(name);
  }
  link(from, to) {
    this.#objects.get(from).links.push(to);
  }
  #mark(roots) {
    const gray = [...roots];
    const black = new Set();
    while (gray.length) {
      const name = gray.pop();
      if (black.has(name) || !this.#objects.has(name)) continue;
      black.add(name);
      gray.push(...this.#objects.get(name).links);
    }
    return black;
  }
  collect(roots, { full }) {
    const alive = this.#mark(roots);
    const candidates = full ? [...this.#objects.keys()] : [...this.#young];
    const dead = candidates.filter((name) => !alive.has(name));
    for (const name of dead) {
      this.#objects.delete(name);
      this.#young.delete(name);
    }
    for (const name of this.#young) if (++this.#objects.get(name).age === 2) this.#young.delete(name);
    this.log.push(`${full ? "major" : "minor"}: checked ${candidates.length}, removed ${dead.join(",") || "-"}`);
  }
}
const heap = new Heap();
heap.allocate("app");
heap.allocate("cache");
heap.link("app", "cache");
for (let i = 0; i < 2; i++) {
  heap.allocate(`temp${i}`);
  heap.collect(["app"], { full: false });
}
heap.allocate("a", ["b"]);
heap.allocate("b", ["a"]);
heap.collect(["app"], { full: false });
heap.collect([], { full: true });
console.log(heap.log.join("\n"));
```

```text
▶ minor: checked 3, removed temp0
▶ minor: checked 3, removed temp1
▶ minor: checked 2, removed a,b
▶ major: checked 2, removed app,cache
```

- **Досяжність, а не лічильник.** `a` і `b` тримають один одного, та від коренів до них шляху немає — обох прибрано.
- **Покоління.** Більшість об'єктів помирає молодими, тож молоду частину перевіряють часто, стару — рідко. `cache` пережив два збирання й перейшов до старших.
- **Білі, сірі, чорні.** Сірі — «знайшов, але дітей ще не переглянув». Коли сірих не лишилося, все нечорне — сміття.

Справжній рушій робить те саме частинами й паралельно з програмою, а молоді об'єкти, що вижили, **переносить** у нове місце — тому пам'ять не дробиться. (Модель спрощено: вона позначає все й під час малого збирання; V8 замість цього запам'ятовує посилання зі старих об'єктів на молоді.)

## 6. Пошук витоку: замикання зі спільним контекстом

Витік у JavaScript — не втрачена пам'ять, а **зайвий шлях від кореня**. Найпідступніший шлях іде через замикання:

```js
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    gc();
  }
};
const alive = async (create) => {
  let ref;
  const kept = create((object) => (ref = new WeakRef(object)));
  await settle();
  return [ref.deref() !== undefined, typeof kept];
};

console.log("unused:  ", await alive((watch) => {
  const big = new Array(100_000).fill(0);
  watch(big);
  return () => 1;
}));
console.log("used:    ", await alive((watch) => {
  const big = new Array(100_000).fill(0);
  watch(big);
  return () => big.length;
}));
console.log("neighbor:", await alive((watch) => {
  const big = new Array(100_000).fill(0);
  watch(big);
  const helper = () => big.length;
  helper();
  return () => 1;
}));
console.log("copied:  ", await alive((watch) => {
  const big = new Array(100_000).fill(0);
  watch(big);
  const { length } = big;
  return () => length;
}));
```

```text
▶ unused:   [ false, 'function' ]
▶ used:     [ true, 'function' ]
▶ neighbor: [ true, 'function' ]
▶ copied:   [ false, 'function' ]
```

Третій рядок дивує: повернена функція про `big` **не згадує**, а масив живе. Усі замикання однієї області ділять **один** контекст; досить, щоб хоч одне з них узяло змінну, — і її триматимуть усі. Лік — четвертий рядок: замкнути лише потрібне число.

Порядок пошуку витоку в реальній програмі:

1. Повторіть дію багато разів (відкрити й закрити вікно) і зніміть **два знімки купи**.
2. Порівняйте: чого стало більше рівно на кількість повторів?
3. Дивіться **Retainers** — ланцюжок від кореня. Шукайте перше ваше ім'я: глобальна `Map`, слухач, таймер, замикання.
4. Розірвіть цю одну стрілку й повторіть.

## 7. Кеш, що віддає пам'ять

Слабкий кеш забуває надто охоче: досить одного збирання. Поєднаймо з невеликим **сильним** колом останніх:

```js
class SoftCache {
  #refs = new Map();
  #recent = new Set();
  #registry = new FinalizationRegistry((key) => {
    if (this.#refs.get(key)?.deref() === undefined) this.#refs.delete(key);
  });
  constructor(keep) {
    this.keep = keep;
  }
  get(key, create) {
    let value = this.#refs.get(key)?.deref();
    if (value === undefined) {
      value = create(key);
      this.#refs.set(key, new WeakRef(value));
      this.#registry.register(value, key);
    }
    this.#recent.delete(value);
    this.#recent.add(value);
    if (this.#recent.size > this.keep) this.#recent.delete(this.#recent.values().next().value);
    return value;
  }
  get entries() {
    return [...this.#refs.keys()];
  }
}
let created = 0;
const load = (key) => ({ key, number: ++created });
const cache = new SoftCache(2);
const held = cache.get("a", load);
for (const key of ["b", "c", "d"]) cache.get(key, load);
for (let i = 0; i < 5; i++) {
  await new Promise((resolve) => setTimeout(resolve));
  gc();
}
console.log(cache.entries, created);
console.log(cache.get("a", load) === held, cache.get("b", load).number);
```

```text
▶ [ 'a', 'c', 'd' ] 4
▶ true 5
```

`c` і `d` вціліли, бо вони останні; `a` — бо її хтось тримає; `b` зникла й створена наново. На відміну від LRU, такий кеш ніколи не створить **другої копії** того, чим ще користуються.

## Кілька способів зрозуміти

**1. Як номер телефону знайомого.** Ви не тримаєте людину біля себе, а лише знаєте, як з нею зв'язатися. Поки вона доступна, `deref()` дозвонюється; коли ні — повертає `undefined`. `FinalizationRegistry` — повідомлення від оператора «абонент більше не обслуговується», яке може прийти із запізненням або не прийти зовсім.

**2. Як «слабке значення» на противагу «слабкому ключу».** `WeakMap` забуває запис, коли зникає ключ. `Map` + `WeakRef` забуває значення, коли зникає значення. Разом вони покривають обидва напрями.

**3. Як інструмент рушія, а не мови.** Це інтерфейс до GC: ви отримуєте спостережуваність того, що зазвичай приховано. Тому інструмент небезпечний — він робить програму залежною від деталей конкретного рушія, і його використовують у бібліотеках та інфраструктурі, а не в бізнес-логіці.

**4. Як резервний план для ресурсів.** Основний план — `close()`, `finally`, `using`. Резервний — реєстр, що помітить забутий ресурс і хоча б залогує витік. Хто покладається лише на резервний план, отримує витоки, які проявляються під навантаженням.

### Ключовий приклад: слухач, що не тримає компонент, — трьома способами

```js
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    gc();
  }
};
class Widget {
  updates = 0;
  update() {
    this.updates++;
  }
}
const test = async (subscribe) => {
  const listeners = new Set();
  const ref = (() => {
    const widget = new Widget();
    subscribe(listeners, widget);
    return new WeakRef(widget);
  })();
  await settle();
  const leaked = ref.deref() !== undefined;
  for (const listener of listeners) listener();
  return { leaked, listeners: listeners.size };
};

console.log("forgotten:", await test((listeners, widget) => listeners.add(() => widget.update())));

console.log("explicit: ", await test((listeners, widget) => {
  const listener = () => widget.update();
  listeners.add(listener);
  widget.close = () => listeners.delete(listener);
  widget.close();
}));

const signals = new WeakMap();
console.log("signal:   ", await test((listeners, widget) => {
  const controller = new AbortController();
  signals.set(widget, controller);
  const listener = () => widget.update();
  listeners.add(listener);
  controller.signal.addEventListener("abort", () => listeners.delete(listener));
  signals.get(widget).abort();
}));

console.log("weak:     ", await test((listeners, widget) => {
  const weak = new WeakRef(widget);
  const listener = () => {
    const target = weak.deref();
    if (target) target.update();
    else listeners.delete(listener);
  };
  listeners.add(listener);
}));
```

```text
▶ forgotten: { leaked: true, listeners: 1 }
▶ explicit:  { leaked: false, listeners: 0 }
▶ signal:    { leaked: false, listeners: 0 }
▶ weak:      { leaked: false, listeners: 0 }
```

- **Явна відписка** ✓ — передбачувано, спрацьовує вчасно. Перший вибір.
- **`AbortController`** ✓ — те саме, але один сигнал скасовує всі підписки, таймери й запити разом.
- **Слабке посилання** ✓ — лише як страховка: доки збирач не прийшов, «мертвий» компонент ще отримує події.

**Урок:** `WeakRef` лікує пам'ять, а не логіку. Якщо після закриття компонент **не повинен** реагувати, покладатися на збирача не можна.

### Передбачте

1. `new WeakRef(5)`. 2. У тому самому рядку коду створили `WeakRef` і викликали `gc()`. Що дасть `deref()`? 3. Чи викличеться колбек `FinalizationRegistry`, якщо процес завершився?

*Міркування:* 1 — `TypeError`. 2 — об'єкт: до кінця завдання він гарантовано живий. 3 — ні, і це дозволено специфікацією.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `new WeakRef("str")` | `TypeError: invalid target` | лише об'єкти й незареєстровані символи |
| `if (ref.deref()) ref.deref().x` між завданнями | об'єкт може зникнути між викликами | `const o = ref.deref(); if (o) o.x` |
| очікувати колбек одразу після `obj = null` | колбек прийде пізніше або ніколи | не залежати від моменту |
| закривати файли лише у фіналізаторі | дескриптори закінчуються під навантаженням | явне закриття, `using`, `finally` |
| `register(obj, obj)` | `TypeError` | окремий `heldValue` |
| `heldValue` посилається на ціль | ціль ніколи не збереться | передавати лише дані для прибирання |
| тест: `gc()` одразу після `new WeakRef` | ціль ще жива (KeepDuringJob) | `await` перед `gc()` |
| `WeakRef` на стрілкову функцію-слухача | функцію збирають одразу | тримати слабко власника |
| видаляти запис кешу в колбеку без перевірки | можна видалити новіше значення | перевірити `ref.deref() === undefined` |
| рядковий токен для `unregister` | `TypeError: Invalid unregisterToken` | об'єкт або незареєстрований символ |

## Шпаргалка

```js
const ref = new WeakRef(obj)  const o = ref.deref()  if (o) { ... }
const reg = new FinalizationRegistry((held) => cleanup(held))
reg.register(target, heldValue, token)  reg.unregister(token)  heldValue !== target, token: об'єкт/символ
гарантії: deref стабільний у межах завдання; колбек — може бути, колись, у будь-якому порядку
кеш значень: Map<key, WeakRef> + registry → map.delete(key) якщо deref() === undefined
ітерована слабка множина: Set<WeakRef> + пропуск мертвих
ресурси: явне close / try-finally / using + Symbol.dispose; реєстр — лише страховка
тести: node --expose-gc; await tick; gc(); await tick
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const obj = { v: 1 };
const ref = new WeakRef(obj);
obj.v = 2;
console.log(ref.deref().v, ref.deref() === obj, typeof ref, ref instanceof WeakRef);
```

**2.** Що виведе код?

```js
console.log(new WeakRef([]).deref(), new WeakRef(Symbol("x")).deref().toString());
new WeakRef(42);
```

**3.** Що виведе код?

```js
console.log(typeof new WeakRef({}).deref);
new WeakRef(Symbol.for("registered"));
```

**4.** Що виведе код?

```js
const a = {};
const r1 = new WeakRef(a);
const r2 = new WeakRef(a);
console.log(r1 === r2, r1.deref() === r2.deref(), Object.keys(r1), JSON.stringify(r1));
```

**5.** Що виведе код?

```js
const reg = new FinalizationRegistry(() => {});
const t = {};
console.log(reg.register(t, "held"), reg.register(t, "again", t), reg.unregister(t), reg.unregister(t));
reg.register(t, t);
```

**6.** Що виведе код?

```js
const reg = new FinalizationRegistry(() => {});
console.log(reg.unregister({}), reg.unregister(Symbol("s")));
reg.unregister("token");
```

**7.** Що виведе код?

```js
new FinalizationRegistry();
```

**8.** Що виведе код?

```js
const reg = new FinalizationRegistry(() => {});
reg.register({}, 123);
reg.register({}, undefined);
console.log("ok");
reg.register(5, "x");
```

**9.** Що виведе код?

```js
const target = { n: 1 };
const ref = new WeakRef(target);
const copy = structuredClone(target);
console.log(ref.deref() === copy, ref.deref().n === copy.n, ref.deref().constructor === Object);
```

**10.** Що виведе код?

```js
const ref = new WeakRef({});
console.log(Object.getPrototypeOf(ref) === WeakRef.prototype, typeof WeakRef.prototype.deref);
structuredClone(ref);
```

**11.** Що виведе код?

```js
const reg = new FinalizationRegistry(() => {});
const sym = Symbol("token");
const t = {};
reg.register(t, "a", sym);
reg.register(t, "b", sym);
reg.register(t, "c");
console.log(reg.unregister(sym), reg.unregister(sym), reg.unregister(t));
```

**12.** Що виведе код?

```js
const cache = new Map();
const getConfig = () => {
  const cached = cache.get("cfg")?.deref();
  if (cached) return [cached, "hit"];
  const fresh = { loadedAt: cache.size };
  cache.set("cfg", new WeakRef(fresh));
  return [fresh, "miss"];
};
const [c1, s1] = getConfig();
const [c2, s2] = getConfig();
console.log(s1, s2, c1 === c2);
```

### Рівень 2. GC і час

**13.** Що виведе код?

```js
let target = {};
const ref = new WeakRef(target);
target = null;
globalThis.gc();
console.log(ref.deref() === undefined);
```

**14.** Що виведе код?

```js
let target = {};
const ref = new WeakRef(target);
target = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log(ref.deref() === undefined);
```

**15.** Що виведе код?

```js
const keep = [];
let target = { id: 1 };
keep.push(target);
const ref = new WeakRef(target);
target = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log(ref.deref()?.id);
```

**16.** Що виведе код?

```js
const log = [];
const reg = new FinalizationRegistry((held) => log.push(held));
let a = {};
reg.register(a, "a");
a = null;
globalThis.gc();
console.log("sync:", log);
await new Promise((r) => setTimeout(r, 0));
console.log("later:", log);
```

**17.** Що виведе код?

```js
const log = [];
const reg = new FinalizationRegistry((held) => log.push(held));
let a = {};
reg.register(a, "a", a);
reg.unregister(a);
a = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(log);
```

**18.** Що виведе код?

```js
const log = [];
let reg = new FinalizationRegistry((held) => log.push(held));
let a = {};
reg.register(a, "a");
a = null;
reg = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(log);
```

**19.** Що виведе код?

```js
const log = [];
const reg = new FinalizationRegistry((held) => log.push(held.name));
let a = { name: "a" };
reg.register(a, { name: a.name });
let b = { name: "b" };
reg.register(b, { name: b.name, owner: b });
a = b = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(log);
```

**20.** Що виведе код?

```js
const map = new Map();
let value = { data: "big" };
map.set("k", new WeakRef(value));
value = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log(map.size, map.get("k").deref(), map.has("k"));
```

**21.** Що виведе код?

```js
let parent = { child: { name: "child" } };
const childRef = new WeakRef(parent.child);
const parentRef = new WeakRef(parent);
const child = parent.child;
parent = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log(parentRef.deref(), childRef.deref()?.name, child.name);
```

**22.** Що виведе код?

```js
const log = [];
const reg = new FinalizationRegistry((h) => log.push(h));
const token = {};
for (const name of ["x", "y", "z"]) reg.register({ name }, name, name === "y" ? token : undefined);
reg.unregister(token);
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(log.sort());
```

**23.** Що виведе код?

```js
const reg = new FinalizationRegistry((h) => {
  throw new Error(`cleanup failed for ${h}`);
});
reg.register({}, "res");
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log("gc done");
await new Promise((r) => setTimeout(r, 10));
console.log("still running");
```

**24.** Що виведе код?

```js
let fn = () => "hello";
const handlers = new Set([new WeakRef(fn), new WeakRef(() => "inline")]);
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log([...handlers].map((r) => r.deref()?.() ?? "dead"));
```

**25.** Що виведе код?

```js
const refs = [];
for (let i = 0; i < 3; i++) refs.push(new WeakRef({ i }));
const pinned = refs[1].deref();
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
console.log(refs.map((r) => r.deref()?.i ?? "gone"), pinned.i);
```

**26.** Що виведе код?

```js
let calls = 0;
const reg = new FinalizationRegistry(() => calls++);
let obj = {};
reg.register(obj, "one");
reg.register(obj, "two");
reg.register(obj, "three");
obj = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(calls);
```

### Рівень 3. Явне звільнення ресурсів

**27.** Що виведе код?

```js
const log = [];
const resource = (name) => ({
  name,
  [Symbol.dispose]() {
    log.push(`dispose ${name}`);
  },
});
{
  using a = resource("a");
  using b = resource("b");
  log.push(`use ${a.name}${b.name}`);
}
console.log(log);
```

**28.** Що виведе код?

```js
const log = [];
const res = {
  [Symbol.dispose]() {
    log.push("disposed");
  },
};
try {
  using r = res;
  throw new Error("boom");
} catch (e) {
  log.push(e.message);
}
console.log(log);
```

**29.** Що виведе код?

```js
const log = [];
class Lease {
  static #reg = new FinalizationRegistry((id) => log.push(`leaked ${id}`));
  constructor(id) {
    this.id = id;
    Lease.#reg.register(this, id, this);
  }
  [Symbol.dispose]() {
    Lease.#reg.unregister(this);
    log.push(`released ${this.id}`);
  }
}
{
  using l = new Lease(7);
}
console.log(log);
```

**30.** Що виведе код?

```js
const log = [];
{
  using stack = new DisposableStack();
  stack.defer(() => log.push("first registered"));
  stack.defer(() => log.push("second registered"));
  log.push("body");
}
console.log(log);
```

### Рівень 4. Питання

**31.** Чим `WeakRef` відрізняється від `WeakMap` і навіщо потрібні обидва?

**32.** Що гарантує правило KeepDuringJob і як воно впливає на код і тести?

**33.** Чому не можна покладатися на `FinalizationRegistry` для звільнення ресурсів?

**34.** Як побудувати кеш значень за рядковими ключами, що не заважає GC, і які в ньому підводні камені?

**35.** Чому `WeakRef` на стрілкову функцію-слухача — помилка і як правильно робити слабких слухачів?

**36.** Як `using` і `Symbol.dispose` співвідносяться з `FinalizationRegistry`?

### Рівень 5. Практика

**37.** Реалізуйте `WeakValueMap` з методами `set(key, obj)`, `get(key)`, `has(key)` і `size`, де значення тримаються через `WeakRef`, а мертві записи прибираються через `FinalizationRegistry` (з перевіркою, що під ключем не лежить нове значення). Перевірте з `gc()`.

**38.** Напишіть `WeakEventBus` зі слабкими підписниками: `subscribe(owner, method)` зберігає `WeakRef(owner)` і назву методу, `publish(event)` викликає `owner[method](event)` для живих власників, прибирає мертвих і повертає кількість доставлених повідомлень.

**39.** Напишіть `IterableWeakSet` з методами `add`, `has`, `delete`, `[Symbol.iterator]` і `size` (кількість живих), використовуючи `Set<WeakRef>` і `WeakMap` об'єкт → `WeakRef` для O(1) `has`/`delete`.

**40.** Напишіть клас `NativeBuffer`, що імітує нативний ресурс: модульний лічильник `allocated`, явний метод `free()` (ідемпотентний) і `FinalizationRegistry`, який звільняє ресурс і записує ідентифікатор у масив `leaked`, якщо `free()` не викликали. Перевірте обидва сценарії.

**41.** Напишіть кеш `createTwoLevelCache({ strongLimit })`: гарячі значення тримаються сильно в маленькому LRU (через порядок вставки `Map`), а всі значення — слабко через `WeakRef`. Покажіть, що після витіснення з LRU і `gc()` значення зникає, а гаряче залишається.

**42.** Напишіть `observeLifetime(objects)` для діагностики витоків: реєструє кожен об'єкт у `FinalizationRegistry` з його назвою й повертає функцію `report()`, яка після `gc()` показує, які об'єкти ще живі (через `WeakRef`) і які зібрано.

**43.** Напишіть клас `Pool` з методами `acquire()` (повертає об'єкт-з'єднання) і `release(conn)`, що підтримує `using`: з'єднання має `Symbol.dispose`, який повертає його в пул. Виведіть кількість вільних з'єднань до, під час і після блоку, а також після винятку.

**44.** Покажіть на прикладі, чому кеш з видаленням запису в колбеку **без** перевірки `deref()` може видалити свіже значення. Змоделюйте ситуацію вручну: викличте функцію прибирання для ключа після того, як під ним уже лежить новий об'єкт, у двох варіантах — наївному і з перевіркою.

**45.** Напишіть `memoizeWeakResult(fn)` для функцій від рядкового аргументу, що повертають великі об'єкти: результат кешується через `WeakRef`, тому повторний виклик повертає той самий об'єкт, поки його хтось тримає, і перераховує після збирання. Виведіть кількість обчислень.

**46.** Напишіть клас `Subscription` з `using`-підтримкою: при створенні реєструється в модульному `Set` активних підписок, `Symbol.dispose` видаляє її. Виведіть кількість активних підписок усередині вкладених блоків і після них.

**47.** Напишіть `createLeakDetector(name)` для тестів: `track(obj, label)` реєструє об'єкт, `assertCollected(labels)` після `await`, `gc()` і ще одного `await` повертає список міток, які мали бути зібрані, але ще живі (через `WeakRef`).

**48.** Напишіть функцію `withTransaction(db, work)` на `DisposableStack`: відкриває транзакцію, реєструє відкат через `stack.defer`, виконує `work`, і якщо робота успішна — викликає `commit` і скасовує відкат через `stack.move()`. Покажіть журнал для успішного і невдалого виклику.

**49.** Напишіть `createObjectTracker()`, що рахує живі екземпляри класів: `track(obj)` збільшує лічильник за `obj.constructor.name` і реєструє об'єкт у `FinalizationRegistry`, колбек якого зменшує лічильник. Перевірте лічильники до й після `gc()`.

**50.** Напишіть асинхронний ресурс з `Symbol.asyncDispose` і використайте його в `await using`: ресурс-«з'єднання» асинхронно закривається при виході з блоку, навіть якщо всередині стався виняток. Виведіть журнал подій.

### Рівень 6. Глибше

**51.** Чому `a ↔ b` без зовнішніх посилань — не витік?

**52.** Обробник згадує лише `id`, але тримає великий `user`. Перепишіть.

```js
const attach = (user) => {
  const { id } = user;
  return () => id;
};
console.log(attach({ id: 7, photo: new Array(10) })());
```

**53.** Чому таймер — корінь?

**54.** `console.log(bigObject)` у браузері — чи може це бути витоком?

**55.** Напишіть перевірку «чи зібрано об'єкт» для тестів — з кількома спробами.

```js
const check = async (make) => {
  const ref = new WeakRef(make());
  for (let i = 0; i < 5 && ref.deref(); i++) await new Promise((r) => setTimeout(r));
  return ref.deref() === undefined;
};
const kept = {};
console.log(await check(() => kept));
```

**56.** Чим м'який кеш вигідніший за LRU, коли значення ще використовується?

**57.** Масив `history` росте без кінця. Це витік чи задум?

```js
const bounded = (limit) => {
  const list = [];
  return (x) => {
    list.push(x);
    if (list.length > limit) list.shift();
    return list.length;
  };
};
const add = bounded(3);
console.log([1, 2, 3, 4, 5].map(add).at(-1));
```

### Відповіді

1. `▶ 2 true object true`

2. Результат:

   ```text
   ▶ [] Symbol(x)
   💥 TypeError: WeakRef: invalid target
   ```

3. Результат:

   ```text
   ▶ function
   💥 TypeError: WeakRef: invalid target
   ```

4. `▶ false true [] {}`

5. Результат:

   ```text
   ▶ undefined undefined true false
   💥 TypeError: FinalizationRegistry.prototype.register: target and holdings must not be same
   ```

6. Результат:

   ```text
   ▶ false false
   💥 TypeError: Invalid unregisterToken ('token')
   ```

7. `💥 TypeError: FinalizationRegistry: cleanup must be callable`

8. Результат:

   ```text
   ▶ ok
   💥 TypeError: FinalizationRegistry.prototype.register: invalid target
   ```

9. `▶ false true true`

10. Результат:

   ```text
   ▶ true function
   💥 DataCloneError: #<WeakRef> could not be cloned.
   ```

11. `▶ true false false`

12. `▶ miss hit true`

13. `▶ false`

14. `▶ true`

15. `▶ 1`

16. Результат:

   ```text
   ▶ sync: []
   ▶ later: [ 'a' ]
   ```

17. `▶ []`

18. `▶ []`

19. `▶ [ 'a' ]`

20. `▶ 1 undefined true`

21. `▶ undefined child child`

22. `▶ [ 'x', 'z' ]`

23. Результат:

   ```text
   ▶ gc done
   💥 Error: cleanup failed for res
   ```

24. `▶ [ 'hello', 'dead' ]`

25. `▶ [ 'gone', 1, 'gone' ] 1`

26. `▶ 3`

27. `▶ [ 'use ab', 'dispose b', 'dispose a' ]`

28. `▶ [ 'disposed', 'boom' ]`

29. `▶ [ 'released 7' ]`

30. `▶ [ 'body', 'second registered', 'first registered' ]`

31. `WeakMap` тримає слабко ключ і сильно значення: запис зникає, коли зникає ключ-об'єкт, але дістати значення можна лише маючи ключ, а перелічити записи неможливо. `WeakRef` — слабке посилання на одне значення: його можна зберігати де завгодно (у `Map` з рядковими ключами, у `Set`, у полі об'єкта), перебирати й перевіряти через `deref()`, чи ціль ще жива. Тому `WeakMap` — для метаданих про об'єкт, якими керує хтось інший, а `WeakRef` — для кешів значень за примітивними ключами, ітерованих слабких колекцій і слабких слухачів. Ціна `WeakRef` — програма бачить результат GC, тому код має коректно обробляти `undefined` у будь-який момент між завданнями.

32. Якщо в поточному синхронному завданні створено `WeakRef` на об'єкт або викликано `deref()`, рушій зобов'язаний тримати цей об'єкт живим до кінця завдання. Завдяки цьому всі виклики `deref()` в одному синхронному фрагменті повертають той самий результат, і перевірка `if (ref.deref())` не може «застаріти» до наступного рядка. Для коду наслідок простий: отримати об'єкт один раз у локальну змінну й працювати з нею. Для тестів — виклик `gc()` у тому ж завданні, де створено `WeakRef`, нічого не збере; треба спершу дочекатися наступного завдання (`await` таймера), потім викликати `gc()`, а для колбеків `FinalizationRegistry` — ще раз віддати керування циклу подій.

33. Специфікація не гарантує ні моменту, ні самого факту виклику колбека. GC може довго не запускатися, бо пам'яті вистачає (а файлові дескриптори, з'єднання з базою, ліцензії закінчаться значно раніше); програма може завершитися без виклику колбеків; сам реєстр може стати недосяжним; порядок колбеків не визначено, а виконуються вони як окремі задачі з затримкою. Тому ресурси закривають детерміновано: явний `close()`, `try/finally`, `using` з `Symbol.dispose`. Реєстр використовують як страховку: залогувати витік, звільнити пам'ять WebAssembly чи нативний буфер, якщо програміст забув, або прибрати мертвий запис з кешу.

34. Зберігати `Map` ключ → `WeakRef(value)` і реєструвати кожне значення у `FinalizationRegistry` з ключем як `heldValue`. `get` бере `map.get(key)?.deref()`: якщо об'єкт живий — повертає його, інакше створює новий, кладе нове `WeakRef` і реєструє. Колбек реєстру видаляє ключ з мапи, але лише якщо `map.get(key)?.deref()` уже `undefined` — інакше можна видалити свіже значення, покладене після збирання старого. Підводні камені: кеш не гарантує попадань (GC може зібрати значення будь-коли, навіть одразу після того, як ним перестали користуватися), тому часто комбінують із невеликим сильним LRU для гарячих записів; мертві записи можуть деякий час залишатися в мапі; `heldValue` не повинен посилатися на значення.

35. Слабке посилання не тримає об'єкт: якщо інших сильних посилань немає, об'єкт можна зібрати при першому ж GC. Стрілкова функція, створена прямо в місці підписки (`bus.on(() => this.render())`), більше ніде не зберігається, тому `WeakRef` на неї «помирає» майже одразу, і слухач перестає працювати непередбачувано — залежно від того, коли спрацював GC. Правильно тримати слабко **власника** (компонент, віджет), який і так живе стільки, скільки потрібно, і зберігати разом з `WeakRef` ім'я методу чи функцію, що приймає власника як аргумент і не замикається на ньому. При розсилці подій `deref()` власника: якщо його немає — видалити запис. Окремо варто давати явну відписку, а слабкість використовувати як страховку від забутих відписок.

36. `using` (явне керування ресурсами) — детермінований механізм: при виході з блоку, зокрема через виняток чи `return`, рушій викликає `[Symbol.dispose]()` для кожного оголошеного ресурсу у зворотному порядку оголошення; `await using` робить те саме з `Symbol.asyncDispose`, а `DisposableStack` збирає кілька довільних дій прибирання. `FinalizationRegistry` — недетермінований механізм, прив'язаний до GC. Правильна комбінація: ресурс реєструється в реєстрі при створенні, а в `Symbol.dispose` закривається явно й викликає `unregister`; якщо програміст забув `using` чи `close`, реєстр колись помітить це й залогує витік або прибере за ним. Основний шлях — завжди детермінований.

37. Один з розв'язків:

   ```js
   class WeakValueMap {
     #map = new Map();
     #registry = new FinalizationRegistry((key) => {
       if (this.#map.get(key)?.deref() === undefined) this.#map.delete(key);
     });

     set(key, obj) {
       this.#map.set(key, new WeakRef(obj));
       this.#registry.register(obj, key);
       return this;
     }

     get(key) {
       return this.#map.get(key)?.deref();
     }

     has(key) {
       return this.get(key) !== undefined;
     }

     get size() {
       return this.#map.size;
     }
   }

   const sessions = new WeakValueMap();
   let ann = { user: "ann" };
   const bob = { user: "bob" };
   sessions.set("s1", ann).set("s2", bob);
   console.log(sessions.get("s1").user, sessions.size);
   ann = null;
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log(sessions.has("s1"), sessions.has("s2"), sessions.size);
   ```

   Перевірка:

   ```text
   ▶ ann 2
   ▶ false true 1
   ```

38. Один з розв'язків:

   ```js
   class WeakEventBus {
     #subs = new Set();

     subscribe(owner, method) {
       const sub = { ref: new WeakRef(owner), method };
       this.#subs.add(sub);
       return () => this.#subs.delete(sub);
     }

     publish(event) {
       let delivered = 0;
       for (const sub of this.#subs) {
         const owner = sub.ref.deref();
         if (!owner) {
           this.#subs.delete(sub);
           continue;
         }
         owner[sub.method](event);
         delivered++;
       }
       return delivered;
     }

     get count() {
       return this.#subs.size;
     }
   }

   const received = [];
   class Widget {
     constructor(name) {
       this.name = name;
     }
     onUpdate(e) {
       received.push(`${this.name}:${e}`);
     }
   }
   const bus = new WeakEventBus();
   let chart = new Widget("chart");
   const table = new Widget("table");
   bus.subscribe(chart, "onUpdate");
   bus.subscribe(table, "onUpdate");
   console.log(bus.publish("v1"));
   chart = null;
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   console.log(bus.publish("v2"), bus.count, received);
   ```

   Перевірка:

   ```text
   ▶ 2
   ▶ 1 1 [ 'chart:v1', 'table:v1', 'table:v2' ]
   ```

39. Один з розв'язків:

   ```js
   class IterableWeakSet {
     #refs = new Set();
     #index = new WeakMap();

     add(obj) {
       if (!this.#index.has(obj)) {
         const ref = new WeakRef(obj);
         this.#index.set(obj, ref);
         this.#refs.add(ref);
       }
       return this;
     }

     has(obj) {
       return this.#index.has(obj);
     }

     delete(obj) {
       const ref = this.#index.get(obj);
       if (!ref) return false;
       this.#index.delete(obj);
       return this.#refs.delete(ref);
     }

     *[Symbol.iterator]() {
       for (const ref of this.#refs) {
         const obj = ref.deref();
         if (obj) yield obj;
         else this.#refs.delete(ref);
       }
     }

     get size() {
       return [...this].length;
     }
   }

   const set = new IterableWeakSet();
   let a = { n: "a" };
   const b = { n: "b" };
   const c = { n: "c" };
   set.add(a).add(b).add(c).add(b);
   console.log(set.size, set.has(b), set.delete(c), set.delete(c), [...set].map((x) => x.n));
   a = null;
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   console.log([...set].map((x) => x.n), set.size);
   ```

   Перевірка:

   ```text
   ▶ 3 true true false [ 'a', 'b' ]
   ▶ [ 'b' ] 1
   ```

40. Один з розв'язків:

   ```js
   let allocated = 0;
   const leaked = [];
   const guard = new FinalizationRegistry((id) => {
     allocated--;
     leaked.push(id);
   });

   class NativeBuffer {
     static #next = 1;
     #freed = false;

     constructor() {
       this.id = NativeBuffer.#next++;
       allocated++;
       guard.register(this, this.id, this);
     }

     free() {
       if (this.#freed) return false;
       this.#freed = true;
       allocated--;
       guard.unregister(this);
       return true;
     }
   }

   const used = new NativeBuffer();
   console.log(used.free(), used.free(), allocated);
   (() => {
     new NativeBuffer();
     new NativeBuffer();
   })();
   console.log("before gc:", allocated);
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log("after gc:", allocated, leaked.sort());
   ```

   Перевірка:

   ```text
   ▶ true false 0
   ▶ before gc: 2
   ▶ after gc: 0 [ 2, 3 ]
   ```

41. Один з розв'язків:

   ```js
   function createTwoLevelCache({ strongLimit }) {
     const strong = new Map();
     const weak = new Map();
     const touch = (key, value) => {
       strong.delete(key);
       strong.set(key, value);
       if (strong.size > strongLimit) strong.delete(strong.keys().next().value);
     };
     return {
       get(key, create) {
         let value = strong.get(key) ?? weak.get(key)?.deref();
         if (!value) {
           value = create(key);
           weak.set(key, new WeakRef(value));
         }
         touch(key, value);
         return value;
       },
       peekWeak: (key) => weak.get(key)?.deref() !== undefined,
     };
   }

   let builds = 0;
   const cache = createTwoLevelCache({ strongLimit: 2 });
   const build = (k) => ({ k, n: ++builds });
   for (const k of ["a", "b", "c", "a"]) cache.get(k, build);
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   console.log(cache.peekWeak("a"), cache.peekWeak("b"), cache.peekWeak("c"), builds);
   console.log(cache.get("b", build).n, builds);
   ```

   Перевірка:

   ```text
   ▶ true false true 3
   ▶ 4 4
   ```

42. Один з розв'язків:

   ```js
   function observeLifetime(entries) {
     const collected = [];
     const registry = new FinalizationRegistry((name) => collected.push(name));
     const refs = entries.map(([name, obj]) => {
       registry.register(obj, name);
       return [name, new WeakRef(obj)];
     });
     return () => ({
       alive: refs.filter(([, ref]) => ref.deref()).map(([name]) => name),
       collected: [...collected].sort(),
     });
   }

   const app = { cache: [] };
   let report;
   (() => {
     const listener = { kind: "listener" };
     const view = { kind: "view", listener };
     app.cache.push(listener);
     report = observeLifetime([
       ["view", view],
       ["listener", listener],
       ["temp", { kind: "temp" }],
     ]);
   })();
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log(report());
   ```

   Перевірка:

   ```text
   ▶ { alive: [ 'listener' ], collected: [ 'temp', 'view' ] }
   ```

43. Один з розв'язків:

   ```js
   class Pool {
     #free = [];
     #created = 0;

     acquire() {
       const conn = this.#free.pop() ?? { id: ++this.#created };
       const pool = this;
       return {
         conn,
         [Symbol.dispose]() {
           pool.#free.push(conn);
         },
       };
     }

     get free() {
       return this.#free.length;
     }
   }

   const pool = new Pool();
   const log = [pool.free];
   {
     using a = pool.acquire();
     using b = pool.acquire();
     log.push(`${a.conn.id},${b.conn.id}`, pool.free);
   }
   log.push(pool.free);
   try {
     using c = pool.acquire();
     log.push(`reuse ${c.conn.id}`);
     throw new Error("query failed");
   } catch (e) {
     log.push(e.message, pool.free);
   }
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [ 0, '1,2', 0, 2, 'reuse 1', 'query failed', 2 ]
   ```

44. Один з розв'язків:

   ```js
   function makeCache(safe) {
     const map = new Map();
     const cleanup = (key) => {
       if (safe && map.get(key)?.deref() !== undefined) return;
       map.delete(key);
     };
     return {
       set: (key, value) => map.set(key, new WeakRef(value)),
       get: (key) => map.get(key)?.deref(),
       simulateFinalizer: cleanup,
     };
   }

   const results = [true, false].map((safe) => {
     const cache = makeCache(safe);
     const fresh = { version: 2 };
     cache.set("config", fresh);
     cache.simulateFinalizer("config");
     return `${safe ? "safe" : "naive"}: ${cache.get("config")?.version ?? "lost"}`;
   });
   console.log(results);
   ```

   Перевірка:

   ```text
   ▶ [ 'safe: 2', 'naive: lost' ]
   ```

45. Один з розв'язків:

   ```js
   function memoizeWeakResult(fn) {
     const cache = new Map();
     let computations = 0;
     const wrapped = (arg) => {
       const hit = cache.get(arg)?.deref();
       if (hit) return hit;
       computations++;
       const value = fn(arg);
       cache.set(arg, new WeakRef(value));
       return value;
     };
     wrapped.computations = () => computations;
     return wrapped;
   }

   const parse = memoizeWeakResult((text) => ({ words: text.split(" ") }));
   let doc = parse("a b c");
   console.log(parse("a b c") === doc, parse.computations());
   doc = null;
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   console.log(parse("a b c").words.length, parse.computations());
   ```

   Перевірка:

   ```text
   ▶ true 1
   ▶ 3 2
   ```

46. Один з розв'язків:

   ```js
   const active = new Set();

   class Subscription {
     constructor(topic) {
       this.topic = topic;
       active.add(this);
     }
     [Symbol.dispose]() {
       active.delete(this);
     }
   }

   const log = [];
   {
     using news = new Subscription("news");
     log.push(active.size);
     {
       using sport = new Subscription("sport");
       using weather = new Subscription("weather");
       log.push(active.size, [...active].map((s) => s.topic).join(","));
     }
     log.push(active.size, news.topic);
   }
   log.push(active.size);
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [ 1, 3, 'news,sport,weather', 1, 'news', 0 ]
   ```

47. Один з розв'язків:

   ```js
   function createLeakDetector() {
     const refs = new Map();
     return {
       track(obj, label) {
         refs.set(label, new WeakRef(obj));
       },
       async assertCollected(labels) {
         await new Promise((r) => setTimeout(r, 0));
         globalThis.gc();
         await new Promise((r) => setTimeout(r, 0));
         return labels.filter((label) => refs.get(label)?.deref() !== undefined);
       },
     };
   }

   const detector = createLeakDetector();
   const globalListeners = [];
   (() => {
     const goodComponent = { name: "good" };
     const leakyComponent = { name: "leaky" };
     globalListeners.push(() => leakyComponent.name);
     detector.track(goodComponent, "good");
     detector.track(leakyComponent, "leaky");
   })();
   console.log(await detector.assertCollected(["good", "leaky"]));
   globalListeners.length = 0;
   console.log(await detector.assertCollected(["good", "leaky"]));
   ```

   Перевірка:

   ```text
   ▶ [ 'leaky' ]
   ▶ []
   ```

48. Один з розв'язків:

   ```js
   function withTransaction(db, work) {
     using stack = new DisposableStack();
     db.log.push("begin");
     stack.defer(() => db.log.push("rollback"));
     const result = work(db);
     db.log.push("commit");
     stack.move();
     return result;
   }

   const db = { log: [] };
   console.log(withTransaction(db, () => 42));
   try {
     withTransaction(db, () => {
       throw new Error("constraint violated");
     });
   } catch (e) {
     db.log.push(e.message);
   }
   console.log(db.log);
   ```

   Перевірка:

   ```text
   ▶ 42
   ▶ [ 'begin', 'commit', 'begin', 'rollback', 'constraint violated' ]
   ```

49. Один з розв'язків:

   ```js
   function createObjectTracker() {
     const counts = new Map();
     const registry = new FinalizationRegistry((name) => counts.set(name, counts.get(name) - 1));
     return {
       track(obj) {
         const name = obj.constructor.name;
         counts.set(name, (counts.get(name) ?? 0) + 1);
         registry.register(obj, name);
         return obj;
       },
       snapshot: () => Object.fromEntries(counts),
     };
   }

   class User {}
   class Order {}
   const tracker = createObjectTracker();
   const keep = tracker.track(new User());
   (() => {
     for (let i = 0; i < 3; i++) tracker.track(new Order());
     tracker.track(new User());
   })();
   console.log(tracker.snapshot());
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log(tracker.snapshot(), keep instanceof User);
   ```

   Перевірка:

   ```text
   ▶ { User: 2, Order: 3 }
   ▶ { User: 1, Order: 0 } true
   ```

50. Один з розв'язків:

   ```js
   const log = [];
   const openConnection = async (name) => {
     log.push(`open ${name}`);
     return {
       name,
       async query(sql) {
         if (sql.includes("DROP")) throw new Error("forbidden");
         return `${name}: ${sql}`;
       },
       async [Symbol.asyncDispose]() {
         await null;
         log.push(`close ${name}`);
       },
     };
   };

   {
     await using db = await openConnection("main");
     log.push(await db.query("SELECT 1"));
   }
   try {
     await using db = await openConnection("admin");
     await db.query("DROP TABLE users");
   } catch (e) {
     log.push(e.message);
   }
   console.log(log);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'open main',
   ▶   'main: SELECT 1',
   ▶   'close main',
   ▶   'open admin',
   ▶   'close admin',
   ▶   'forbidden'
   ▶ ]
   ```

51. Збирач шукає шлях від коренів. Взаємні посилання самі коренем не є, тож обидва об'єкти недосяжні. Проблема циклів була в лічильників посилань.

52. `▶ 7`

53. Список активних таймерів належить середовищу й тримає їхні колбеки, а ті — замикання. Незупинений `setInterval` тримає все, що бачить, вічно.

54. Так: консоль DevTools тримає виведені об'єкти, щоб їх можна було розгорнути. Міряйте пам'ять без журналів або очищайте консоль.

55. `▶ false`

   У справжньому тесті між спробами кличуть `gc()` (Node із `--expose-gc`). Кілька спроб потрібні через правило «живий до кінця завдання».

56. LRU може витіснити запис, а потім створити другу копію того самого. М'який кеш знайде живий об'єкт, доки його тримає хоч хтось.

57. `▶ 3`

   Якщо ніхто не читає старих записів — витік логічний: збирач тут безсилий. Кожна колекція, що живе довго, мусить мати межу.
