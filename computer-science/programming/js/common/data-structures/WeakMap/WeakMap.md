# WeakMap — словник, що не тримає ключі

`WeakMap` — колекція пар «ключ → значення», де ключ — об'єкт (або незареєстрований символ), і мапа тримає його **слабко**: якщо на ключ більше ніхто не посилається, збирач сміття видаляє об'єкт разом із записом. Це інструмент для **метаданих про чужі об'єкти**: приватний стан, кеші обчислень, позначки, зв'язки, які мають жити рівно стільки, скільки живе сам об'єкт, — без ризику витоку пам'яті й без змін у самому об'єкті.

Пов'язані нотатки: [Map.md](../Map/Map.md), [WeakSet.md](../WeakSet/WeakSet.md), [WeakRef.md](../WeakRef/WeakRef.md), [Object.md](../Object/Object.md), [Symbol.md](../Symbol/Symbol.md), [Proxy.md](../Proxy/Proxy.md).

## 1. API

У `WeakMap` лише чотири методи — усі за ключем:

| Метод | Повертає | Складність |
|---|---|---|
| `new WeakMap(iterable)` | мапу з пар `[key, value]` | O(n) |
| `wm.set(key, value)` | саму мапу | O(1) в середньому |
| `wm.get(key)` | значення або `undefined` | O(1) в середньому |
| `wm.has(key)` | `boolean` | O(1) в середньому |
| `wm.delete(key)` | `true`, якщо запис був | O(1) в середньому |

Немає `size`, `clear`, `keys`, `values`, `entries`, `forEach` і `Symbol.iterator`.

```js
const meta = new WeakMap();
const user = { name: "Ann" };
meta.set(user, { visits: 1 }).set(globalThis, "global");
console.log(meta.get(user), meta.has(user), meta.get({ name: "Ann" }));
console.log(meta.size, typeof meta.keys, typeof meta[Symbol.iterator], meta.delete(user), meta.has(user));
console.log(meta);
```

```text
▶ { visits: 1 } true undefined
▶ undefined undefined undefined true false
▶ WeakMap { <items unknown> }
```

### Що може бути ключем

Ключ має бути значенням, яке «можна тримати слабко», тобто має ідентичність і може бути зібране: будь-який об'єкт (включно з масивами, функціями, класами, проксі) або **незареєстрований символ** (`Symbol("x")`). Примітиви й символи з глобального реєстру (`Symbol.for`) — заборонені: вони або не мають ідентичності, або живуть вічно.

```js
const wm = new WeakMap();
for (const key of [1, "str", null, undefined, true, 10n, Symbol.for("registered")]) {
  try {
    wm.set(key, 1);
  } catch (e) {
    console.log(String(key), e.name, e.message);
  }
}
const local = Symbol("local");
wm.set(local, "ok").set([], "array").set(() => {}, "fn").set(new Proxy({}, {}), "proxy");
console.log(wm.get(local), wm.has(Symbol("local")));
```

```text
▶ 1 TypeError Invalid value used as weak map key
▶ str TypeError Invalid value used as weak map key
▶ null TypeError Invalid value used as weak map key
▶ undefined TypeError Invalid value used as weak map key
▶ true TypeError Invalid value used as weak map key
▶ 10 TypeError Invalid value used as weak map key
▶ Symbol(registered) TypeError Invalid value used as weak map key
▶ ok false
```

Значення може бути будь-яким — обмеження стосується лише ключів.

## 2. Що означає «слабко»

Звичайне посилання тримає об'єкт живим: поки хтось досяжний із коренів (глобальні змінні, стек викликів, замикання) посилається на об'єкт, збирач сміття його не чіпає. `Map` — звичайний власник посилань: її ключі живі, поки жива мапа. `WeakMap` посилається на ключі так, що це посилання **не враховується** при визначенні досяжності.

```js
const strong = new Map();
const weak = new WeakMap();
const probe = new FinalizationRegistry((label) => console.log("collected:", label));

let a = { label: "in Map" };
let b = { label: "in WeakMap" };
strong.set(a, "data");
weak.set(b, "data");
probe.register(a, "a");
probe.register(b, "b");
a = null;
b = null;

await new Promise((resolve) => setTimeout(resolve, 0));
globalThis.gc();
await new Promise((resolve) => setTimeout(resolve, 0));
console.log("Map still holds:", strong.size, [...strong.keys()][0].label);
```

```text
▶ collected: b
▶ Map still holds: 1 in Map
```

Об'єкт `b` зібрано, бо єдине посилання на нього — слабке. Об'єкт `a` живий: на нього посилається `Map`.

У прикладах `gc()` викликається після `await`: об'єкт, з якого щойно створили `WeakRef` чи викликали `deref()`, рушій зобов'язаний тримати живим до кінця поточного синхронного завдання. Детально — у [WeakRef.md](../WeakRef/WeakRef.md).

### Ефемерони: значення живе, поки живий ключ

Запис `WeakMap` — це **ефемерон**: значення досяжне через мапу, лише поки досяжний ключ. Тому значення може посилатися на свій ключ (навіть циклічно), і це не завадить зібрати обидва. Зі звичайним `Map` така пара ніколи б не звільнилась.

```js
const registry = new WeakMap();
const watch = new FinalizationRegistry((label) => console.log("collected:", label));

let node = { id: 1 };
registry.set(node, { owner: node, payload: new Array(1000).fill(0) });
watch.register(node, "node with self-referencing value");
const valueRef = new WeakRef(registry.get(node));
node = null;

await new Promise((resolve) => setTimeout(resolve, 0));
globalThis.gc();
await new Promise((resolve) => setTimeout(resolve, 0));
console.log("value collected too:", valueRef.deref() === undefined);
```

```text
▶ collected: node with self-referencing value
▶ value collected too: true
```

## 3. Чому немає `size` і ітерації

Момент збирання сміття недетермінований: він залежить від тиску на пам'ять, поколінь купи, внутрішніх евристик рушія. Якби `WeakMap` дозволяла перелічити ключі чи дізнатися їхню кількість, програма бачила б, коли саме відпрацював GC, і поводилася б по-різному на різних запусках і рушіях. Тому специфікація свідомо забороняє все, що дозволило б спостерігати збирання: дістати значення можна лише маючи ключ — а маючи ключ, ви його й тримаєте.

Наслідки:

- `WeakMap` не замінює `Map`, якщо потрібен перелік, підрахунок або серіалізація.
- Немає `clear`: щоб «очистити» мапу, створюють нову.
- Налагодження складніше: у DevTools вміст видно, а в коді — ні.
- `structuredClone` і `JSON` не підтримують `WeakMap`.

```js
try {
  structuredClone(new WeakMap());
} catch (e) {
  console.log(e.name);
}
console.log(JSON.stringify({ wm: new WeakMap() }), Object.prototype.toString.call(new WeakMap()));
```

```text
▶ DataCloneError
▶ {"wm":{}} [object WeakMap]
```

## 4. Застосування

### Приватні дані екземплярів

До появи полів `#private` приватний стан класів зберігали у `WeakMap`, де ключ — екземпляр. Цей прийом досі корисний, коли треба приховати дані для об'єктів, які створює не ваш клас (функції-фабрики, проксі, чужі екземпляри), або поділити приватний стан між кількома класами модуля.

```js
const internals = new WeakMap();

class Counter {
  constructor(start) {
    internals.set(this, { count: start });
  }
  increment() {
    internals.get(this).count++;
    return this;
  }
  get value() {
    return internals.get(this).count;
  }
}

const c = new Counter(5).increment().increment();
console.log(c.value, Object.keys(c), JSON.stringify(c), c.count);
```

```text
▶ 7 [] {} undefined
```

| Критерій | `WeakMap` | `#private` |
|---|---|---|
| синтаксис | `internals.get(this).x` | `this.#x` |
| доступ з різних класів модуля | так, через спільну мапу | лише в тілі класу |
| перевірка «чи мій об'єкт» | `internals.has(obj)` | `#x in obj` |
| приватні дані для чужих об'єктів | так | ні |
| швидкість | пошук у хеш-таблиці | доступ як до звичайного поля |

### Кеш обчислень, прив'язаний до об'єкта

Якщо результат залежить лише від об'єкта і об'єкт незмінний, його кешують у `WeakMap`: повторний виклик — O(1), а коли об'єкт зникає, зникає і кеш. Так працюють мемоізовані селектори, кеші розміру DOM-вузлів, компільованих шаблонів, розібраних AST.

```js
const sizeCache = new WeakMap();
let computations = 0;
const deepSize = (obj) => {
  if (sizeCache.has(obj)) return sizeCache.get(obj);
  computations++;
  const size = JSON.stringify(obj).length;
  sizeCache.set(obj, size);
  return size;
};
const doc = { title: "Report", rows: [1, 2, 3] };
console.log(deepSize(doc), deepSize(doc), deepSize({ ...doc }), computations);
```

```text
▶ 33 33 33 2
```

### Відвідані об'єкти в рекурсивних алгоритмах

Глибоке клонування, порівняння, серіалізація графів з циклами — `WeakMap` «оригінал → копія» запобігає нескінченній рекурсії й зберігає спільні посилання. Слабкість тут не обов'язкова (мапа живе лише під час виклику), але `WeakMap` — ідіоматичний вибір: ключі завжди об'єкти, а ітерація не потрібна.

```js
function deepClone(value, seen = new WeakMap()) {
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return seen.get(value);
  const copy = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value));
  seen.set(value, copy);
  for (const key of Reflect.ownKeys(value)) copy[key] = deepClone(value[key], seen);
  return copy;
}
const shared = { n: 1 };
const graph = { a: shared, b: shared };
graph.self = graph;
const cloned = deepClone(graph);
console.log(cloned.self === cloned, cloned.a === cloned.b, cloned.a === shared);
```

```text
▶ true true false
```

### Метадані бібліотек і фреймворків

Реактивні системи (Vue, MobX) зберігають `WeakMap` «сирий об'єкт → проксі» і «об'єкт → залежності», щоб не створювати другий проксі для того самого об'єкта й не тримати покинуті об'єкти. Бібліотеки подій тримають `WeakMap` «DOM-вузол → обробники». Логери й трасувальники позначають запити id через `WeakMap` «запит → контекст».

```js
const proxies = new WeakMap();
const reactive = (target) => {
  if (proxies.has(target)) return proxies.get(target);
  const proxy = new Proxy(target, {
    set(t, key, value) {
      console.log(`set ${String(key)} = ${value}`);
      return Reflect.set(t, key, value);
    },
  });
  proxies.set(target, proxy);
  return proxy;
};
const raw = { count: 0 };
const p1 = reactive(raw);
const p2 = reactive(raw);
p1.count++;
console.log(p1 === p2, raw.count);
```

```text
▶ set count = 1
▶ true 1
```

## 5. Пам'ять: `Map` проти `WeakMap`

Глобальний кеш на `Map` з об'єктами-ключами — класичний витік: об'єкти, які застосунок уже «викинув», продовжують жити в кеші. Той самий кеш на `WeakMap` звільняється сам.

```js
const heapMb = () => Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
const fill = (cache) => {
  for (let i = 0; i < 200; i++) cache.set({ id: i }, new Array(50_000).fill(i));
};

globalThis.gc();
const base = heapMb();
const strongCache = new Map();
fill(strongCache);
globalThis.gc();
console.log("Map retains ~MB:", Math.round((heapMb() - base) / 10) * 10);

strongCache.clear();
globalThis.gc();
const weakCache = new WeakMap();
fill(weakCache);
globalThis.gc();
console.log("WeakMap retains ~MB:", Math.round((heapMb() - base) / 10) * 10);
```

```text
▶ Map retains ~MB: 80
▶ WeakMap retains ~MB: 0
```

Важливо: `WeakMap` звільняє запис лише тоді, коли **ключ** став недосяжним. Якщо значення тримає ключ сильним посиланням **через щось інше** (наприклад, глобальний масив), або ключ лежить ще в якійсь `Map`, витік залишається.

## 6. Як `WeakMap` влаштована

V8 реалізує `WeakMap` як хеш-таблицю ефемеронів (EphemeronHashTable). Ключ хешується ідентифікаційним хешем об'єкта (той самий, що й для `Map`). Під час позначення досяжних об'єктів GC спочатку не проходить через значення ефемеронів; значення позначається лише тоді, коли ключ уже виявився досяжним іншим шляхом. Це вимагає ітеративного доопрацювання (позначене значення може зробити досяжним ключ іншого ефемерона), тому велика кількість записів у `WeakMap` робить збирання сміття дорожчим. Після позначення записи з мертвими ключами видаляються з таблиці.

Практичні наслідки:

- операції `get`/`set`/`has` — O(1) в середньому, але трохи повільніші за `Map`;
- мільйони записів у `WeakMap` збільшують паузи GC;
- записи зникають не одразу після втрати посилань, а при наступному збиранні відповідного покоління.

## 7. Обмеження й альтернативи

| Потреба | Інструмент |
|---|---|
| метадані про об'єкт без впливу на його життя | `WeakMap` |
| позначка «об'єкт належить множині» | [WeakSet.md](../WeakSet/WeakSet.md) |
| слабке посилання на значення (а не ключ), кеш з переліком | `WeakRef` + `FinalizationRegistry` ([WeakRef.md](../WeakRef/WeakRef.md)) |
| ключі-примітиви, перелік, розмір | `Map` з явним видаленням або LRU |
| приватні поля власного класу | `#private` |
| прив'язати дані до об'єкта без зміни форми | `WeakMap` (а не символьна властивість) |

Ключі-рядки в `WeakMap` неможливі за визначенням: рядок `"user:1"` не має ідентичності й ніколи не «зникає». Кеш за рядковими id з автоматичним звільненням будують інакше: `Map` id → `WeakRef` на об'єкт.

## 8. Як збирач обходить ефемерони

Звичайне позначання йде від коренів за стрілками: досяг — позначив. З `WeakMap` складніше: значення можна позначити **лише тоді**, коли вже позначено і мапу, і ключ. А ключ може виявитися живим через значення іншого запису. Тому обхід повторюють, доки щось змінюється:

```js
const collect = ({ roots, links, weakEntries }) => {
  const alive = new Set();
  const mark = (name) => {
    if (alive.has(name)) return;
    alive.add(name);
    for (const next of links[name] ?? []) mark(next);
  };
  roots.forEach(mark);
  let rounds = 0;
  let before;
  do {
    before = alive.size;
    rounds++;
    for (const [key, value] of weakEntries) if (alive.has(key)) mark(value);
  } while (alive.size !== before);
  return { alive: [...alive].join(" "), rounds };
};
const weakEntries = [["c", "valueC"], ["b", "c"], ["a", "b"], ["lonely", "lonelyValue"]];
const links = { valueC: [], lonelyValue: ["lonely"] };
console.log(collect({ roots: ["a"], links, weakEntries }));
console.log(collect({ roots: [], links, weakEntries }));
```

```text
▶ { alive: 'a b c valueC', rounds: 4 }
▶ { alive: '', rounds: 1 }
```

- `a` живий, отже живе `b`, отже `c`, отже `valueC`: ланцюжок розкрився за кілька кіл.
- `lonelyValue` посилається на свій ключ `lonely` — і це **не** рятує жодного: ключ ніхто інший не тримає.

Найгірший випадок простого методу — квадратичний, тому рушії ведуть додатковий покажчик «ключ → записи, що на нього чекають». Для вас наслідок один: довгі ланцюжки «значення одного запису — ключ іншого» коштують збирачеві часу.

## 9. Мемоізація будь-якої кількості аргументів

Аргументи бувають об'єктами й примітивами впереміш. Дерево з двома гілками в кожному вузлі — слабкою для об'єктів і звичайною для примітивів — покриває все:

```js
const memoize = (fn) => {
  const createNode = () => ({ weak: new WeakMap(), strong: new Map(), ready: false, value: undefined });
  const root = createNode();
  return (...args) => {
    let node = root;
    for (const arg of args) {
      const branch = Object(arg) === arg ? node.weak : node.strong;
      if (!branch.has(arg)) branch.set(arg, createNode());
      node = branch.get(arg);
    }
    if (!node.ready) {
      node.value = fn(...args);
      node.ready = true;
    }
    return node.value;
  };
};
let calls = 0;
const select = memoize((state, id) => (calls++, state.items.filter((item) => item.owner === id)));
const state = { items: [{ owner: 1 }, { owner: 2 }, { owner: 1 }] };
console.log(select(state, 1) === select(state, 1), calls);
console.log(select(state, 2).length, select({ ...state }, 1).length, calls);
```

```text
▶ true 1
▶ 1 2 3
```

Так працює `cache` у React. Порядок аргументів важить для пам'яті: якщо **першим** іде об'єкт, усе піддерево зникне разом із ним. Якщо першим іде рядок — вузол у звичайній `Map` лишиться назавжди.

Кеш правильний, лише якщо об'єкти-аргументи **не змінюють**: мапа впізнає посилання, а не вміст.

## 10. Три витоки, від яких `WeakMap` не рятує

```js
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    gc();
  }
};
const survives = async (register) => {
  const keep = [];
  const ref = (() => {
    const key = { big: new Array(1000).fill(0) };
    register(key, keep);
    return new WeakRef(key);
  })();
  await settle();
  return ref.deref() !== undefined;
};
const meta = new WeakMap();
console.log("plain:          ", await survives((key) => meta.set(key, "data")));
console.log("value -> key:   ", await survives((key) => meta.set(key, { back: key })));
console.log("shared value:   ", await survives((key, keep) => {
  const value = { back: key };
  meta.set(key, value);
  keep.push(value);
}));
console.log("listener:       ", await survives((key, keep) => {
  meta.set(key, "data");
  keep.push(() => key.big.length);
}));
const second = {};
console.log("other weak map: ", await survives((key) => meta.set(second, key)));
```

```text
▶ plain:           false
▶ value -> key:    false
▶ shared value:    true
▶ listener:        true
▶ other weak map:  true
```

1. **Значення тримає ключ, а значення тримає ще хтось** — третій рядок.
2. **Замикання** бачить ключ — четвертий. Найчастіший випадок: обробник, від якого не відписалися.
3. **Ключ є значенням для іншого, живого ключа** — п'ятий.

Слабкою є одна стрілка: «мапа → ключ». Усі інші — звичайні.

## 11. Дістати або створити: `getOrInsert`

Кеш і приватні дані майже завжди пишуться трьома рядками: перевірити, створити, покласти. ES2026 згорнув їх у два методи, однакові в `Map` і `WeakMap`:

- `getOrInsert(key, value)` — повернути наявне або вставити готове значення;
- `getOrInsertComputed(key, callback)` — обчислити, лише якщо ключа немає.

У Node 24 і 25 їх ще немає, тож ось поведінка у вигляді функції:

```js
const getOrInsertComputed = (map, key, compute) => {
  if (!map.has(key)) map.set(key, compute(key));
  return map.get(key);
};

const listeners = new WeakMap();
const button = { id: "save" };
getOrInsertComputed(listeners, button, () => []).push("click");
getOrInsertComputed(listeners, button, () => []).push("focus");
console.log(listeners.get(button));
```

```text
▶ [ 'click', 'focus' ]
```

Чому `has`, а не `map.get(key) ?? …`: збережене `undefined` чи `null` — теж значення, і вдруге рахувати його не треба.

## Кілька способів зрозуміти

**1. Як стікер на чужій речі.** `WeakMap` клеїть стікер з нотатками на об'єкт, не змінюючи сам об'єкт. Коли річ викидають, стікер іде на смітник разом з нею. Знайти стікер можна, лише тримаючи саму річ у руках.

**2. Як приховане поле.** `wm.set(obj, v)` поводиться як `obj[secret] = v`, де `secret` — ключ, якого ніхто, крім власника мапи, не знає: дані невидимі для `Object.keys`, JSON, проксі й не змінюють форму об'єкта.

**3. Як граф досяжності з особливими ребрами.** Для збирача сміття запис `WeakMap` — ребро «ключ → значення», яке діє лише тоді, коли ключ досяжний з іншого місця. Ця модель пояснює ефемерони, цикли між ключем і значенням і те, чому немає ітерації.

**4. Як `Map`, в якої відібрали все, що залежить від часу GC.** Залишилися лише операції за відомим ключем; усе, що дозволило б побачити зникнення записів (`size`, `keys`, `clear`, ітерація), прибрано. Звідси правило вибору: якщо вам потрібна хоча б одна з цих операцій, вам потрібна не `WeakMap`.

### Ключовий приклад: запам'ятати розібраний текст документа — трьома способами

```js
const parse = (documentNode) => documentNode.text.split(" ").length;
const page = Object.freeze({ id: "p1", text: "one two three" });

class WithField {
  #words;
  constructor(text) {
    this.text = text;
  }
  get words() {
    return (this.#words ??= this.text.split(" ").length);
  }
}
console.log("field:", new WithField(page.text).words);

const byId = new Map();
const wordsById = (node) => {
  if (!byId.has(node.id)) byId.set(node.id, parse(node));
  return byId.get(node.id);
};
console.log("map:  ", wordsById(page), wordsById({ id: "p1", text: "changed" }), byId.size);

const byNode = new WeakMap();
const wordsOf = (node) => {
  if (!byNode.has(node)) byNode.set(node, parse(node));
  return byNode.get(node);
};
console.log("weak: ", wordsOf(page), wordsOf({ id: "p1", text: "changed" }));
```

```text
▶ field: 3
▶ map:   3 3 1
▶ weak:  3 1
```

- **Поле у класі** ✓ — якщо клас ваш. Найшвидше й найзрозуміліше.
- **`Map` за ідентифікатором** ✓ — переживає перестворення об'єкта, але треба самому стежити за розміром і **застаріванням**: тут вона повернула старе число.
- **`WeakMap` за об'єктом** ✓ — для чужих і заморожених об'єктів; новий об'єкт — новий запис, старий зникає сам.

**Урок:** кеш за посиланням і незмінні дані підходять одне одному, як ключ до замка: змінилося — отже, новий об'єкт, отже, кеш сам промахнеться.

### Передбачте

1. `new WeakMap().set("a", 1)`. 2. `wm.get("a")` — помилка чи `undefined`? 3. `const wm = new WeakMap([[{}, 1]])`. Як дістати одиницю?

*Міркування:* 1 — `TypeError`: рядок не можна тримати слабко. 2 — `undefined`: читання примітива не помилка, його там просто не може бути. 3 — ніяк: посилання на ключ утрачено.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| ключ-рядок чи число | `TypeError: Invalid value used as weak map key` | `Map` або об'єкт-ключ |
| `Symbol.for("x")` як ключ | `TypeError`: зареєстровані символи живуть вічно | `Symbol("x")` |
| очікувати `wm.size` чи `for...of` | `undefined` / `TypeError` | `Map` або окремий лічильник |
| розраховувати на миттєве видалення | запис зникне лише після GC | не будувати логіку на моменті збирання |
| значення тримає ключ через глобальну структуру | витік не зникає | перевірити всі шляхи до ключа |
| той самий об'єкт-ключ ще й у `Map` | ключ ніколи не звільниться | прибрати сильне посилання |
| кешувати результат для змінюваного об'єкта | застарілий кеш після мутації | інвалідація чи незмінні об'єкти |
| `WeakMap` для мільйонів короткоживучих записів | дорогі паузи GC | переглянути архітектуру, інколи `Map` з явним видаленням |
| тести, що перевіряють збирання без `--expose-gc` | нестабільні результати | явний `gc()` і `FinalizationRegistry` лише в тестах |

## Шпаргалка

```js
new WeakMap([[obj, value]])  wm.set(obj, v)  wm.get(obj)  wm.has(obj)  wm.delete(obj)
ключі: об'єкти, функції, масиви, проксі, Symbol("x")   не можна: примітиви, Symbol.for("x")
немає: size, clear, keys, values, entries, forEach, for...of, JSON, structuredClone
запис живе, поки досяжний ключ; значення не тримає ключ (ефемерон)
приватні дані: internals.set(this, {...})  кеш: cache.get(obj) ?? compute(obj)  клон: seen = new WeakMap()
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const wm = new WeakMap();
const k = {};
console.log(wm.set(k, 1) === wm, wm.get(k), wm.has(k), wm.get({}), wm.size);
```

**2.** Що виведе код?

```js
const wm = new WeakMap();
wm.set([], "array").set(function () {}, "fn").set(Symbol("s"), "symbol");
console.log("ok");
wm.set("key", 1);
```

**3.** Що виведе код?

```js
const wm = new WeakMap();
console.log(wm.has(1), wm.get("x"), wm.delete(null));
wm.set(Symbol.for("app"), 1);
```

**4.** Що виведе код?

```js
const a = {};
const b = a;
const wm = new WeakMap([[a, "first"]]);
wm.set(b, "second");
console.log(wm.get(a), wm.get(b), a === b);
```

**5.** Що виведе код?

```js
const wm = new WeakMap();
const key = { id: 1 };
wm.set(key, "v");
key.id = 2;
console.log(wm.get(key), wm.has({ id: 2 }));
```

**6.** Що виведе код?

```js
const wm = new WeakMap();
const k = {};
wm.set(k, "x");
console.log(wm.delete(k), wm.delete(k), wm.has(k), typeof wm.clear, typeof wm.forEach);
```

**7.** Що виведе код?

```js
const wm = new WeakMap([[{}, 1]]);
console.log(Object.keys(wm), JSON.stringify(wm), String(wm));
for (const entry of wm) console.log(entry);
```

**8.** Що виведе код?

```js
new WeakMap([[{}, 1], [2, 3]]);
```

**9.** Що виведе код?

```js
const sym = Symbol("token");
const wm = new WeakMap([[sym, "secret"]]);
console.log(wm.get(sym), wm.get(Symbol("token")), wm.has(sym), sym.description);
```

**10.** Що виведе код?

```js
const wm = new WeakMap();
const k = {};
wm.set(k, undefined);
console.log(wm.has(k), wm.get(k), wm.get(k) ?? "default", wm.has({}));
```

### Рівень 2. Слабкі посилання і GC

**11.** Що виведе код?

```js
let key = { name: "temp" };
const wm = new WeakMap([[key, "meta"]]);
const ref = new WeakRef(key);
key = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref());
```

**12.** Що виведе код?

```js
let key = { name: "temp" };
const m = new Map([[key, "meta"]]);
const ref = new WeakRef(key);
key = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref(), m.size);
```

**13.** Що виведе код?

```js
let key = { name: "k" };
const wm = new WeakMap();
wm.set(key, { back: key });
const valueRef = new WeakRef(wm.get(key));
key = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(valueRef.deref());
```

**14.** Що виведе код?

```js
let key = { name: "k" };
const keepAlive = [];
const wm = new WeakMap();
wm.set(key, "v");
keepAlive.push(key);
const ref = new WeakRef(key);
key = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref()?.name, wm.get(keepAlive[0]));
```

**15.** Що виведе код?

```js
const wm = new WeakMap();
let value = { payload: "big" };
const key = {};
wm.set(key, value);
const ref = new WeakRef(value);
value = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref()?.payload, wm.get(key).payload);
```

**16.** Що виведе код?

```js
const log = [];
const registry = new FinalizationRegistry((label) => log.push(label));
const wm = new WeakMap();
let a = {};
let b = {};
wm.set(a, b);
wm.set(b, a);
registry.register(a, "a");
registry.register(b, "b");
a = b = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(log.sort());
```

**17.** Що виведе код?

```js
const outer = new WeakMap();
let k1 = {};
let k2 = {};
outer.set(k1, k2);
const inner = new WeakMap([[k2, "deep"]]);
const ref2 = new WeakRef(k2);
k2 = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(inner.get(ref2.deref()), ref2.deref() === outer.get(k1));
k1 = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref2.deref());
```

**18.** Що виведе код?

```js
const cache = new WeakMap();
const fn = () => {};
cache.set(fn, "fn meta");
let closure = (() => {
  const local = {};
  cache.set(local, "local meta");
  return () => local;
})();
const ref = new WeakRef(closure());
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(cache.get(ref.deref()));
closure = null;
await new Promise((r) => setTimeout(r, 0));
globalThis.gc();
await new Promise((r) => setTimeout(r, 0));
console.log(ref.deref(), cache.get(fn));
```

### Рівень 3. Застосування

**19.** Що виведе код?

```js
const priv = new WeakMap();
class Account {
  constructor(balance) {
    priv.set(this, { balance });
  }
  get balance() {
    return priv.get(this).balance;
  }
}
const acc = new Account(100);
console.log(acc.balance, acc, JSON.stringify(acc), Object.getOwnPropertyNames(acc));
```

**20.** Що виведе код?

```js
const priv = new WeakMap();
class Box {
  constructor(v) {
    priv.set(this, v);
  }
  static unwrap(box) {
    return priv.get(box);
  }
}
console.log(Box.unwrap(new Box(5)), Box.unwrap({}));
const fake = Object.create(Box.prototype);
console.log(fake instanceof Box, priv.has(fake));
Box.prototype.valueOf = function () {
  return priv.get(this).toFixed(1);
};
console.log(new Box(2) + "");
fake.valueOf();
```

**21.** Що виведе код?

```js
const memo = new WeakMap();
let calls = 0;
const total = (cart) => {
  if (!memo.has(cart)) {
    calls++;
    memo.set(cart, cart.items.reduce((s, i) => s + i, 0));
  }
  return memo.get(cart);
};
const cart = { items: [1, 2, 3] };
console.log(total(cart), total(cart));
cart.items.push(4);
console.log(total(cart), total({ items: cart.items }), calls);
```

**22.** Що виведе код?

```js
const seen = new WeakMap();
const stamp = (obj) => {
  if (!seen.has(obj)) seen.set(obj, seen.counter = (seen.counter ?? 0) + 1);
  return seen.get(obj);
};
const x = {};
const y = {};
console.log(stamp(x), stamp(y), stamp(x), seen.counter, Object.keys(seen));
```

**23.** Що виведе код?

```js
const listeners = new WeakMap();
const on = (target, fn) => {
  if (!listeners.has(target)) listeners.set(target, []);
  listeners.get(target).push(fn);
};
const emit = (target, e) => (listeners.get(target) ?? []).map((fn) => fn(e));
const button = { id: "btn" };
on(button, (e) => `a:${e}`);
on(button, (e) => `b:${e}`);
console.log(emit(button, "click"), emit({ id: "btn" }, "click"));
```

**24.** Що виведе код?

```js
const parents = new WeakMap();
const makeChild = (parent, name) => {
  const child = { name };
  parents.set(child, parent);
  return child;
};
const root = { name: "root" };
const a = makeChild(root, "a");
const b = makeChild(a, "b");
const path = [];
for (let n = b; n; n = parents.get(n)) path.push(n.name);
console.log(path.join(" > "), "parent" in b);
```

**25.** Що виведе код?

```js
const cloneSeen = (value, seen = new WeakMap()) => {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return seen.get(value);
  const copy = {};
  seen.set(value, copy);
  for (const k of Object.keys(value)) copy[k] = cloneSeen(value[k], seen);
  return copy;
};
const a = { name: "a" };
a.me = a;
const c = cloneSeen(a);
console.log(c.me === c, c === a, c.me.me.name);
```

**26.** Що виведе код?

```js
const wm = new WeakMap();
const frozen = Object.freeze({ v: 1 });
wm.set(frozen, "allowed");
const sealed = Object.preventExtensions({});
wm.set(sealed, "also allowed");
console.log(wm.get(frozen), wm.get(sealed), Object.isFrozen(frozen));
```

**27.** Що виведе код?

```js
const wm = new WeakMap();
const k = {};
wm.set(k, 1);
const copy = new WeakMap();
copy.set(k, wm.get(k) + 1);
wm.delete(k);
console.log(wm.has(k), copy.get(k), wm instanceof WeakMap, Object.getPrototypeOf(wm) === WeakMap.prototype);
```

**28.** Що виведе код?

```js
class TaggedMap extends WeakMap {
  set(key, value) {
    return super.set(key, `[${value}]`);
  }
}
const k1 = {};
const k2 = {};
const t = new TaggedMap([[k1, "a"]]);
t.set(k2, "b");
console.log(t.get(k1), t.get(k2), t instanceof WeakMap);
```

**29.** Що виведе код?

```js
const visited = new WeakMap();
const countVisits = (obj) => visited.set(obj, (visited.get(obj) ?? 0) + 1).get(obj);
const page = {};
countVisits(page);
countVisits(page);
console.log(countVisits(page), countVisits({}), visited.get(page));
```

**30.** Що виведе код?

```js
const cache = new WeakMap();
const keyFor = (a, b) => [a, b];
const a = {};
const b = {};
cache.set(keyFor(a, b), "result");
console.log(cache.get(keyFor(a, b)));
const pair = keyFor(a, b);
cache.set(pair, "result");
console.log(cache.get(pair));
```

### Рівень 4. Питання

**31.** Чим `WeakMap` відрізняється від `Map` і чому в неї немає `size`, `clear` та ітерації?

**32.** Що таке ефемерон і чому значення в `WeakMap`, що посилається на свій ключ, не заважає збиранню?

**33.** Які значення можуть бути ключами `WeakMap` і чому примітиви та `Symbol.for` заборонені?

**34.** Коли використовувати `WeakMap` для приватних даних, а коли поля `#private`?

**35.** Чому кеш на `Map` з об'єктами-ключами може спричинити витік пам'яті і коли `WeakMap` його не врятує?

**36.** Чому не можна покладатися на момент, коли запис зникає з `WeakMap`, і як тоді це тестувати?

### Рівень 5. Практика

**37.** Напишіть `memoizeByObject(fn)`, що кешує результат однопараметричної функції від об'єкта у `WeakMap`, а для примітивних аргументів — у `Map`. Виведіть кількість реальних викликів.

**38.** Реалізуйте клас `Person` з приватними полями `name` і `age` через модульну `WeakMap`, методом `birthday()` і статичним `isPerson(obj)`, що відрізняє справжні екземпляри від підробок через `Object.create(Person.prototype)`.

**39.** Напишіть `deepEqual(a, b)` для об'єктів з циклічними посиланнями: використайте `WeakMap` «об'єкт з `a` → об'єкт з `b`», щоб не зациклитися й перевірити, що цикли мають однакову структуру.

**40.** Напишіть `assignIds()` — функцію, що повертає `idOf(obj)`: стабільний числовий id для кожного об'єкта (на кшталт `id()` у Python), без додавання властивостей до об'єкта.

**41.** Напишіть `once(fn)` для методів: функція-обгортка, що для **кожного** `this` викликає `fn` лише раз і повертає збережений результат. Стан тримайте у `WeakMap` за `this`.

**42.** Напишіть `createStore()` для «підписки на об'єкти»: `watch(obj, fn)` реєструє колбек, `notify(obj)` викликає всі колбеки об'єкта, `unwatch(obj, fn)` видаляє. Зберігайте `WeakMap` об'єкт → `Set` колбеків.

**43.** Перевірте за допомогою `--expose-gc` і `FinalizationRegistry`, що після видалення DOM-подібного «вузла» з дерева його метадані у `WeakMap` більше не тримають вузол. Модель дерева — масив дітей у батька.

**44.** Напишіть `ObjectPool`-подібний реєстр `lazy(obj, key, compute)`: обчислює значення для пари «об'єкт + рядковий ключ» лише раз і кешує його у `WeakMap` об'єкт → `Map` ключ → значення.

**45.** Порівняйте утримання пам'яті: створіть 300 тимчасових об'єктів-ключів зі значеннями-масивами по 50 000 дробових чисел у `Map` і у `WeakMap`, втратьте посилання на ключі, викличте `gc()` і виведіть, скільки мегабайт (округлено до десятків) утримує кожна структура.

**46.** Реалізуйте `reactive(target)` з кешем проксі у `WeakMap`: повторний виклик для того самого об'єкта повертає той самий проксі, виклик з уже-проксі повертає його ж (використайте другу `WeakMap` проксі → ціль), а вкладені об'єкти обгортаються ліниво при читанні.

**47.** Напишіть `trackRequests()` для серверного коду: `begin(req)` прив'язує до об'єкта запиту контекст `{ id, start }`, `end(req, now)` повертає тривалість і видаляє контекст, `active(req)` перевіряє, чи запит у роботі. Час передається явно.

**48.** Напишіть `serialize(value)`, що перетворює граф об'єктів з циклами й спільними посиланнями на JSON із посиланнями `{ "$ref": n }`, використовуючи `WeakMap` об'єкт → номер, і `deserialize`, що відновлює ті самі зв'язки.

**49.** Напишіть `validateOnce(schema)`, що повертає функцію валідації об'єкта з кешем результатів у `WeakMap`, але інвалідує кеш, якщо об'єкт змінився: зберігайте разом з результатом «відбиток» `JSON.stringify(obj)`.

**50.** Напишіть `weakMemo2(fn)` для функцій двох об'єктних аргументів через вкладені `WeakMap` (перший аргумент → `WeakMap` другого аргументу → результат). Перевірте з `gc()`, що втрата першого аргументу звільняє всю гілку кешу разом зі значенням.

### Рівень 6. Глибше

**51.** Чому порядок аргументів у `memoize(fn)(object, id)` важливіший, ніж здається?

**52.** Додайте до `memoize` можливість забути один об'єкт.

```js
const cached = (fn) => {
  const memo = new WeakMap();
  const run = (o) => {
    if (!memo.has(o)) memo.set(o, fn(o));
    return memo.get(o);
  };
  run.forget = (o) => memo.delete(o);
  return run;
};
let n = 0;
const f = cached(() => ++n);
const o = {};
console.log(f(o), f(o), f.forget(o), f(o));
```

**53.** Зробіть «дружній» доступ: два класи бачать приватні дані один одного, решта — ні.

```js
const balances = new WeakMap();
class Account {
  constructor(x) {
    balances.set(this, x);
  }
}
class Bank {
  transfer(a, b, x) {
    balances.set(a, balances.get(a) - x);
    balances.set(b, balances.get(b) + x);
    return [balances.get(a), balances.get(b)];
  }
}
const a = new Account(10),
  b = new Account(0);
console.log(new Bank().transfer(a, b, 4), Reflect.ownKeys(a));
```

**54.** Скільки кіл зробить простий збирач для ланцюжка з `n` записів у найгіршому порядку?

```js
const rounds = (n) => {
  const alive = new Set([0]);
  let r = 0,
    before;
  do {
    before = alive.size;
    r++;
    for (let i = n - 1; i >= 0; i--) if (alive.has(i)) alive.add(i + 1);
  } while (alive.size !== before);
  return r;
};
console.log(rounds(1), rounds(10), rounds(100));
```

**55.** Замикання `() => user.id` лежить у масиві обробників. Чи звільниться запис `WeakMap` з ключем `user`?

**56.** Лічильник викликів методу для кожного екземпляра окремо.

```js
const calls = new WeakMap();
const counted = (method) =>
  function (...args) {
    calls.set(this, (calls.get(this) ?? 0) + 1);
    return method.apply(this, args);
  };
class A {
  ping = counted(() => "pong");
}
const x = new A(),
  y = new A();
x.ping();
x.ping();
y.ping();
console.log(calls.get(x), calls.get(y));
```

**57.** Чому `WeakMap` не годиться для кеша відповідей сервера за адресою?

**58.** Чим небезпечний запис `cache.getOrInsert(obj, expensive(obj))`?

### Відповіді

1. `▶ true 1 true undefined undefined`

2. Результат:

   ```text
   ▶ ok
   💥 TypeError: Invalid value used as weak map key
   ```

3. Результат:

   ```text
   ▶ false undefined false
   💥 TypeError: Invalid value used as weak map key
   ```

4. `▶ second second true`

5. `▶ v false`

6. `▶ true false false undefined undefined`

7. Результат:

   ```text
   ▶ [] {} [object WeakMap]
   💥 TypeError: wm is not iterable
   ```

8. `💥 TypeError: Invalid value used as weak map key`

9. `▶ secret undefined true token`

10. `▶ true undefined default false`

11. `▶ undefined`

12. `▶ { name: 'temp' } 1`

13. `▶ undefined`

14. `▶ k v`

15. `▶ big big`

16. `▶ [ 'a', 'b' ]`

17. Результат:

   ```text
   ▶ deep true
   ▶ undefined
   ```

18. Результат:

   ```text
   ▶ local meta
   ▶ undefined fn meta
   ```

19. `▶ 100 Account {} {} []`

20. Результат:

   ```text
   ▶ 5 undefined
   ▶ true false
   ▶ 2.0
   💥 TypeError: Cannot read properties of undefined (reading 'toFixed')
   ```

21. Результат:

   ```text
   ▶ 6 6
   ▶ 6 10 2
   ```

22. `▶ 1 2 1 2 [ 'counter' ]`

23. `▶ [ 'a:click', 'b:click' ] []`

24. `▶ b > a > root false`

25. `▶ true false a`

26. `▶ allowed also allowed true`

27. `▶ false 2 true true`

28. `▶ [a] [b] true`

29. `▶ 3 1 3`

30. Результат:

   ```text
   ▶ undefined
   ▶ result
   ```

31. `Map` тримає ключі сильними посиланнями, приймає будь-які ключі, вміє рахувати й перелічувати записи. `WeakMap` приймає лише об'єкти й незареєстровані символи і тримає ключі слабко: якщо на ключ більше ніхто не посилається, GC збирає його разом із записом. Момент збирання недетермінований і залежить від рушія та тиску на пам'ять; якби можна було перелічити ключі чи дізнатися `size`, програма бачила б, коли відпрацював GC, і поводилася б непередбачувано. Тому специфікація залишила лише операції за відомим ключем (`get`, `set`, `has`, `delete`) — а маючи ключ, ви його й тримаєте, тож запис гарантовано живий. `clear` прибрали з тієї ж причини: замість нього створюють нову мапу.

32. Ефемерон — пара «ключ → значення», у якій значення вважається досяжним через цю пару лише тоді, коли ключ досяжний якимось іншим шляхом. Збирач сміття спочатку позначає все досяжне без проходу через значення ефемеронів, потім для кожного ефемерона з уже позначеним ключем позначає значення, і повторює, поки з'являються нові позначені об'єкти. Якщо значення посилається на ключ (`wm.set(node, { owner: node })`), це посилання не допоможе ключу, бо саме значення стає досяжним лише через живий ключ. Якщо ключ не позначено ніде більше, обидва збираються. У `Map` така пара жила б вічно, поки жива мапа.

33. Ключем може бути будь-яке значення з ідентичністю, яке можна зібрати: об'єкти, масиви, функції, класи, проксі, а з ES2023 — незареєстровані символи (`Symbol("x")`). Примітиви (числа, рядки, `boolean`, `null`, `undefined`, `bigint`) не мають ідентичності: рядок `"a"` можна створити знову будь-коли, тому неможливо сказати, коли він «став недосяжним», і запис жив би вічно. Символи з глобального реєстру (`Symbol.for("x")`) теж живуть вічно: той самий символ можна отримати знову за назвою. Спроба використати такий ключ кидає `TypeError: Invalid value used as weak map key`. Значення ж `WeakMap` можуть бути будь-якими.

34. Для власного класу поля `#private` кращі: короткий синтаксис, швидкий доступ як до звичайного поля, перевірка бренду через `#x in obj`, а рушій гарантує, що поле неможливо прочитати ззовні. `WeakMap` потрібна, коли приватні дані належать об'єктам, створеним не вашим класом (фабричні функції, проксі, чужі екземпляри, DOM-вузли), коли кілька класів чи функцій модуля мають ділити той самий приватний стан, або коли код мусить працювати в середовищах без `#private`. Ціна `WeakMap` — пошук у хеш-таблиці на кожен доступ і громіздкий синтаксис `internals.get(this).x`. В обох випадках дані невидимі для `Object.keys`, JSON і проксі.

35. `Map` тримає ключі сильно: об'єкти, які застосунок уже не використовує (відписані компоненти, завершені запити, видалені DOM-вузли), залишаються живими як ключі кешу разом із прив'язаними до них значеннями, і кеш росте без обмежень. `WeakMap` вирішує це для випадку, коли записи мають жити рівно стільки, скільки ключ. Вона не допоможе, якщо ключ досі тримає щось інше (той самий об'єкт лежить у глобальному масиві, іншій `Map`, замиканні обробника подій), якщо кеш за природою потребує ключів-рядків чи чисел (id, URL), або якщо ключі живуть довго, а значення великі й рідко потрібні — тоді треба обмежувати розмір кешу (LRU) або тримати значення через `WeakRef`.

36. Специфікація не гарантує, коли (і чи взагалі) буде зібрано недосяжний об'єкт: рушій може відкласти збирання, зібрати лише молоде покоління, тримати об'єкт довше через оптимізації, а при достатній пам'яті ніколи не запустити повне збирання. Тому логіка програми не повинна залежати від зникнення записів — `WeakMap` гарантує лише, що вона сама не завадить збиранню. У тестах і для діагностики витоків запускають Node з `--expose-gc`, явно викликають `gc()`, дають циклу подій відпрацювати (`await` таймера), а факт збирання перевіряють через `WeakRef.deref()` чи `FinalizationRegistry`. Для пошуку витоків у застосунку використовують знімки купи в DevTools і порівнюють кількість об'єктів до й після сценарію.

37. Один з розв'язків:

   ```js
   function memoizeByObject(fn) {
     const weak = new WeakMap();
     const strong = new Map();
     return (arg) => {
       const isWeakKey = (typeof arg === "object" && arg !== null) || typeof arg === "function";
       const cache = isWeakKey ? weak : strong;
       if (!cache.has(arg)) cache.set(arg, fn(arg));
       return cache.get(arg);
     };
   }

   let calls = 0;
   const describe = memoizeByObject((x) => {
     calls++;
     return typeof x === "object" ? Object.keys(x).length : String(x).length;
   });
   const config = { a: 1, b: 2 };
   console.log(describe(config), describe(config), describe("hello"), describe("hello"), describe({ a: 1, b: 2 }), calls);
   ```

   Перевірка:

   ```text
   ▶ 2 2 5 5 2 3
   ```

38. Один з розв'язків:

   ```js
   const state = new WeakMap();

   class Person {
     constructor(name, age) {
       state.set(this, { name, age });
     }

     birthday() {
       state.get(this).age++;
       return this;
     }

     toString() {
       const { name, age } = state.get(this);
       return `${name} (${age})`;
     }

     static isPerson(obj) {
       return state.has(obj);
     }
   }

   const ann = new Person("Ann", 30).birthday();
   const fake = Object.create(Person.prototype);
   console.log(`${ann}`, Person.isPerson(ann), Person.isPerson(fake), fake instanceof Person, Object.keys(ann));
   ```

   Перевірка:

   ```text
   ▶ Ann (31) true false true []
   ```

39. Один з розв'язків:

   ```js
   function deepEqual(a, b, pairs = new WeakMap()) {
     if (Object.is(a, b)) return true;
     if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
     if (pairs.has(a)) return pairs.get(a) === b;
     pairs.set(a, b);
     const ka = Object.keys(a);
     const kb = Object.keys(b);
     return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k], pairs));
   }

   const x = { v: 1 };
   x.self = x;
   const y = { v: 1 };
   y.self = y;
   const z = { v: 1, self: { v: 1 } };
   z.self.self = z;
   console.log(deepEqual(x, y), deepEqual(x, z), deepEqual({ a: [1, 2] }, { a: [1, 2] }));
   ```

   Перевірка:

   ```text
   ▶ true false true
   ```

40. Один з розв'язків:

   ```js
   function assignIds() {
     const ids = new WeakMap();
     let next = 1;
     return (obj) => {
       if (!ids.has(obj)) ids.set(obj, next++);
       return ids.get(obj);
     };
   }

   const idOf = assignIds();
   const a = {};
   const b = [];
   const frozen = Object.freeze({});
   console.log(idOf(a), idOf(b), idOf(a), idOf(frozen), idOf(frozen), Object.keys(a).length);
   ```

   Перевірка:

   ```text
   ▶ 1 2 1 3 3 0
   ```

41. Один з розв'язків:

   ```js
   function oncePerInstance(fn) {
     const results = new WeakMap();
     return function (...args) {
       if (!results.has(this)) results.set(this, fn.apply(this, args));
       return results.get(this);
     };
   }

   let inits = 0;
   class Service {
     constructor(name) {
       this.name = name;
     }
     init = oncePerInstance(function () {
       inits++;
       return `${this.name} ready`;
     });
   }
   const shared = oncePerInstance(function () {
     inits++;
     return this.name;
   });
   const s1 = new Service("db");
   const s2 = new Service("cache");
   console.log(s1.init(), s1.init(), s2.init(), shared.call(s1), shared.call(s1), inits);
   ```

   Перевірка:

   ```text
   ▶ db ready db ready cache ready db db 3
   ```

42. Один з розв'язків:

   ```js
   function createStore() {
     const watchers = new WeakMap();
     return {
       watch(obj, fn) {
         if (!watchers.has(obj)) watchers.set(obj, new Set());
         watchers.get(obj).add(fn);
       },
       unwatch(obj, fn) {
         return watchers.get(obj)?.delete(fn) ?? false;
       },
       notify(obj) {
         let count = 0;
         for (const fn of watchers.get(obj) ?? []) {
           fn(obj);
           count++;
         }
         return count;
       },
     };
   }

   const store = createStore();
   const doc = { title: "Draft" };
   const log = [];
   const logger = (o) => log.push(`saved ${o.title}`);
   store.watch(doc, logger);
   store.watch(doc, logger);
   store.watch(doc, (o) => log.push(`indexed ${o.title}`));
   console.log(store.notify(doc), store.unwatch(doc, logger), store.notify(doc), store.notify({}), log);
   ```

   Перевірка:

   ```text
   ▶ 2 true 1 0 [ 'saved Draft', 'indexed Draft', 'indexed Draft' ]
   ```

43. Один з розв'язків:

   ```js
   const meta = new WeakMap();
   const collected = [];
   const registry = new FinalizationRegistry((name) => collected.push(name));

   const tree = { children: [] };
   for (const name of ["header", "main", "footer"]) {
     const node = { name };
     tree.children.push(node);
     meta.set(node, { listeners: [() => node.name], bytes: new Array(1000).fill(0) });
     registry.register(node, name);
   }

   tree.children.splice(1, 1);
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log(collected, tree.children.map((n) => meta.get(n).listeners[0]()));
   ```

   Перевірка:

   ```text
   ▶ [ 'main' ] [ 'header', 'footer' ]
   ```

44. Один з розв'язків:

   ```js
   const lazyCache = new WeakMap();
   let computed = 0;

   function lazy(obj, key, compute) {
     let perObject = lazyCache.get(obj);
     if (!perObject) lazyCache.set(obj, (perObject = new Map()));
     if (!perObject.has(key)) {
       computed++;
       perObject.set(key, compute(obj));
     }
     return perObject.get(key);
   }

   const article = { text: "the quick brown fox jumps over the lazy dog" };
   const words = () => lazy(article, "words", (a) => a.text.split(" ").length);
   const chars = () => lazy(article, "chars", (a) => a.text.length);
   console.log(words(), words(), chars(), chars(), computed);
   ```

   Перевірка:

   ```text
   ▶ 9 9 43 43 2
   ```

45. Один з розв'язків:

   ```js
   const heapMb = () => process.memoryUsage().heapUsed / 1024 / 1024;
   const fill = (cache) => {
     for (let i = 0; i < 300; i++) cache.set({ i }, new Array(50_000).fill(0.5));
   };
   const measure = (make) => {
     globalThis.gc();
     const before = heapMb();
     const cache = make();
     fill(cache);
     globalThis.gc();
     const retained = Math.round((heapMb() - before) / 10) * 10;
     return { cache, retained };
   };

   const strong = measure(() => new Map());
   console.log("Map:", strong.retained >= 100, strong.cache.size);
   strong.cache.clear();
   const weak = measure(() => new WeakMap());
   console.log("WeakMap:", weak.retained);
   ```

   Перевірка:

   ```text
   ▶ Map: true 300
   ▶ WeakMap: 0
   ```

46. Один з розв'язків:

   ```js
   const toProxy = new WeakMap();
   const toRaw = new WeakMap();
   const changes = [];

   function reactive(target) {
     if (toRaw.has(target)) return target;
     if (toProxy.has(target)) return toProxy.get(target);
     const proxy = new Proxy(target, {
       get(t, key, receiver) {
         const value = Reflect.get(t, key, receiver);
         return typeof value === "object" && value !== null ? reactive(value) : value;
       },
       set(t, key, value, receiver) {
         changes.push(String(key));
         return Reflect.set(t, key, value, receiver);
       },
     });
     toProxy.set(target, proxy);
     toRaw.set(proxy, target);
     return proxy;
   }

   const raw = { user: { name: "Ann" }, count: 0 };
   const state = reactive(raw);
   state.count++;
   state.user.name = "Bob";
   console.log(reactive(raw) === state, reactive(state) === state, state.user === state.user, toRaw.get(state) === raw, changes);
   ```

   Перевірка:

   ```text
   ▶ true true true true [ 'count', 'name' ]
   ```

47. Один з розв'язків:

   ```js
   function trackRequests() {
     const contexts = new WeakMap();
     let nextId = 1;
     return {
       begin(req, now) {
         contexts.set(req, { id: nextId++, start: now });
         return contexts.get(req).id;
       },
       active(req) {
         return contexts.has(req);
       },
       end(req, now) {
         const ctx = contexts.get(req);
         if (!ctx) return null;
         contexts.delete(req);
         return { id: ctx.id, ms: now - ctx.start };
       },
     };
   }

   const tracker = trackRequests();
   const r1 = { url: "/a" };
   const r2 = { url: "/b" };
   tracker.begin(r1, 100);
   tracker.begin(r2, 120);
   console.log(tracker.end(r2, 150), tracker.active(r1), tracker.active(r2), tracker.end(r2, 200), tracker.end(r1, 400));
   ```

   Перевірка:

   ```text
   ▶ { id: 2, ms: 30 } true false null { id: 1, ms: 300 }
   ```

48. Один з розв'язків:

   ```js
   function serialize(root) {
     const ids = new WeakMap();
     const nodes = [];
     const encode = (value) => {
       if (typeof value !== "object" || value === null) return value;
       if (ids.has(value)) return { $ref: ids.get(value) };
       const id = nodes.length;
       ids.set(value, id);
       const out = Array.isArray(value) ? [] : {};
       nodes.push(out);
       for (const [k, v] of Object.entries(value)) out[k] = encode(v);
       return { $ref: id };
     };
     encode(root);
     return JSON.stringify(nodes);
   }

   function deserialize(json) {
     const nodes = JSON.parse(json);
     const resolve = (v) => (v && typeof v === "object" && "$ref" in v ? nodes[v.$ref] : v);
     for (const node of nodes) for (const k of Object.keys(node)) node[k] = resolve(node[k]);
     return nodes[0];
   }

   const shared = { tag: "shared" };
   const root = { a: shared, b: [shared, 1] };
   root.self = root;
   const text = serialize(root);
   const back = deserialize(text);
   console.log(text);
   console.log(back.self === back, back.a === back.b[0], back.b[1]);
   ```

   Перевірка:

   ```text
   ▶ [{"a":{"$ref":1},"b":{"$ref":2},"self":{"$ref":0}},{"tag":"shared"},[{"$ref":1},1]]
   ▶ true true 1
   ```

49. Один з розв'язків:

   ```js
   function validateOnce(schema) {
     const cache = new WeakMap();
     let runs = 0;
     const validate = (obj) => {
       const fingerprint = JSON.stringify(obj);
       const hit = cache.get(obj);
       if (hit && hit.fingerprint === fingerprint) return hit.errors;
       runs++;
       const errors = Object.entries(schema)
         .filter(([key, type]) => typeof obj[key] !== type)
         .map(([key, type]) => `${key} must be ${type}`);
       cache.set(obj, { fingerprint, errors });
       return errors;
     };
     validate.runs = () => runs;
     return validate;
   }

   const check = validateOnce({ name: "string", age: "number" });
   const form = { name: "Ann", age: "30" };
   console.log(check(form), check(form));
   form.age = 30;
   console.log(check(form), check(form), check.runs());
   ```

   Перевірка:

   ```text
   ▶ [ 'age must be number' ] [ 'age must be number' ]
   ▶ [] [] 2
   ```

50. Один з розв'язків:

   ```js
   function weakMemo2(fn) {
     const root = new WeakMap();
     return (a, b) => {
       let level = root.get(a);
       if (!level) root.set(a, (level = new WeakMap()));
       if (!level.has(b)) level.set(b, fn(a, b));
       return level.get(b);
     };
   }

   let calls = 0;
   const combine = weakMemo2((a, b) => {
     calls++;
     return { merged: { ...a, ...b } };
   });
   let left = { x: 1 };
   const right = { y: 2 };
   const resultRef = new WeakRef(combine(left, right));
   console.log(combine(left, right) === resultRef.deref(), calls);
   left = null;
   await new Promise((r) => setTimeout(r, 0));
   globalThis.gc();
   await new Promise((r) => setTimeout(r, 0));
   console.log(resultRef.deref());
   ```

   Перевірка:

   ```text
   ▶ true 1
   ▶ undefined
   ```

51. Піддерево зникає разом із першим об'єктом. За порядку `(id, object)` перший вузол лежить у звичайній `Map` і живе вічно, хоч усередині й порожній.

52. `▶ 1 1 true 2`

53. `▶ [ 6, 4 ] []`

   Обидва класи живуть в одному модулі, а мапу не експортовано.

54. `▶ 2 11 101`

   `n + 1` коло по `n` записів — квадрат. Останнє коло лише переконується, що змін нема.

55. Ні: масив → замикання → `user`. Або прибирайте обробник, або замкніть лише потрібне: `const { id } = user; () => id`.

56. `▶ 2 1`

57. Адреса — рядок, а рядки слабко тримати не можна. Потрібна `Map` з обмеженням розміру чи строку або `Map` з `WeakRef` на значення.

58. Аргумент обчислюється до виклику, тож дорога робота виконується щоразу, навіть коли значення є. Для цього і є `getOrInsertComputed` з функцією.
