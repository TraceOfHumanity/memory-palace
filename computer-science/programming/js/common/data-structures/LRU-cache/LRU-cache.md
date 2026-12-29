# LRU-кеш

**Кеш** — обмежене сховище результатів, які дорого отримувати повторно: відповіді сервера, результати обчислень, розібрані шаблони, зображення. Коли місце закінчується, кеш мусить щось **витіснити**, і правило вибору жертви називають **політикою витіснення**. **LRU** (least recently used) витісняє запис, до якого **найдовше не зверталися**: ставка на те, що недавно потрібне знову знадобиться скоро (часова локальність). LRU-кеш — композитна структура даних: хеш-таблиця дає пошук за O(1), а впорядкований за часом доступу список — O(1) для «оновити свіжість» і «знайти найстаріший». У JavaScript `Map` зберігає порядок вставки, тож LRU пишеться в кілька рядків. Розбір як алгоритмічної задачі — у [lru-cache.md](../../../../../algorithms/misc/lru-cache.md).

Пов'язані нотатки: [lru-cache.md](../../../../../algorithms/misc/lru-cache.md), [Map.md](../Map/Map.md), [HashTable.md](../HashTable/HashTable.md), [LinkedList-variants.md](../LinkedList/LinkedList-variants.md), [Heap.md](../Heap/Heap.md), [WeakMap.md](../WeakMap/WeakMap.md), [WeakRef.md](../WeakRef/WeakRef.md), [BloomFilter.md](../BloomFilter/BloomFilter.md), [B-Tree.md](../B-Tree/B-Tree.md).

## 1. Операції

- `get(key)` — повернути значення і зробити запис **найсвіжішим**; промах — `undefined`.
- `set(key, value)` — вставити або оновити, запис стає найсвіжішим; якщо розмір перевищив ємність — витіснити **найстаріший**.
- `has`, `delete`, `size`, `clear` — без зміни свіжості для `has` (інакше «перевірка» сама рахується використанням).

Обидві основні операції — O(1). Наївні рішення гірші: масив з міткою часу дає витіснення O(n) (пошук мінімуму), купа за часом — O(log n) і складне оновлення.

## 2. LRU на `Map`

`Map` ітерується в порядку вставки, а `delete` + `set` переносить ключ у кінець. Тож перший ключ ітератора — найстаріший, останній — найсвіжіший.

```js
class LRUCache {
  #map = new Map();

  constructor(capacity) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError("capacity must be a positive integer");
    this.capacity = capacity;
    this.hits = 0;
    this.misses = 0;
    this.evicted = [];
  }

  get(key) {
    if (!this.#map.has(key)) {
      this.misses++;
      return undefined;
    }
    const value = this.#map.get(key);
    this.#map.delete(key);
    this.#map.set(key, value);
    this.hits++;
    return value;
  }

  peek(key) {
    return this.#map.get(key);
  }

  has(key) {
    return this.#map.has(key);
  }

  set(key, value) {
    if (this.#map.has(key)) this.#map.delete(key);
    this.#map.set(key, value);
    if (this.#map.size > this.capacity) {
      const oldest = this.#map.keys().next().value;
      this.#map.delete(oldest);
      this.evicted.push(oldest);
    }
    return this;
  }

  delete(key) {
    return this.#map.delete(key);
  }

  clear() {
    this.#map.clear();
  }

  get size() {
    return this.#map.size;
  }

  keys() {
    return [...this.#map.keys()];
  }
}
```

```js
const c = new LRUCache(3);
c.set("a", 1).set("b", 2).set("c", 3);
c.get("a");
c.set("d", 4);
console.log(c.keys(), c.evicted, c.get("b"), c.hits, c.misses);
```

```text
▶ [ 'c', 'a', 'd' ] [ 'b' ] undefined 1 1
```

`get("a")` зробив `a` найсвіжішим, тому при вставці `d` витіснено `b` — найдовше не використаний.

## 3. LRU на хеш-таблиці й двозв'язному списку

Класична реалізація (і та, що потрібна в мовах без впорядкованого словника): `Map` ключ → вузол, а вузли в **двозв'язному списку** з вартовими `head` і `tail` ([LinkedList-variants.md](../LinkedList/LinkedList-variants.md)). Двозв'язний — бо вузол треба вирізати з середини за O(1), знаючи лише його самого.

```js
class LinkedLRU {
  #map = new Map();
  #head = { key: null, prev: null, next: null };
  #tail = { key: null, prev: null, next: null };

  constructor(capacity) {
    this.capacity = capacity;
    this.#head.next = this.#tail;
    this.#tail.prev = this.#head;
  }

  #unlink(node) {
    node.prev.next = node.next;
    node.next.prev = node.prev;
  }

  #pushFront(node) {
    node.next = this.#head.next;
    node.prev = this.#head;
    this.#head.next.prev = node;
    this.#head.next = node;
  }

  get(key) {
    const node = this.#map.get(key);
    if (!node) return undefined;
    this.#unlink(node);
    this.#pushFront(node);
    return node.value;
  }

  set(key, value) {
    let node = this.#map.get(key);
    if (node) {
      node.value = value;
      this.#unlink(node);
    } else {
      node = { key, value, prev: null, next: null };
      this.#map.set(key, node);
    }
    this.#pushFront(node);
    if (this.#map.size > this.capacity) {
      const lru = this.#tail.prev;
      this.#unlink(lru);
      this.#map.delete(lru.key);
    }
    return this;
  }

  get size() {
    return this.#map.size;
  }

  order() {
    const out = [];
    for (let n = this.#head.next; n !== this.#tail; n = n.next) out.push(n.key);
    return out;
  }
}
```

```js
const c = new LinkedLRU(3);
c.set(1, "one").set(2, "two").set(3, "three");
c.get(1);
c.set(4, "four");
c.set(2, "TWO");
console.log(c.order(), c.get(3), c.size);
```

```text
▶ [ 2, 4, 1 ] undefined 3
```

`order()` — від найсвіжішого до найстарішого. Обидві реалізації однакові за поведінкою; версія на `Map` коротша і на практиці швидша в V8, версія зі списком — та, яку очікують на співбесідах і яка переноситься в будь-яку мову.

## 4. Інші політики витіснення

| Політика | Кого витісняє | Плюси | Мінуси |
|---|---|---|---|
| FIFO | найраніше вставлений | найпростіша, без оновлень на читанні | ігнорує популярність |
| LRU | найдовше не використаний | добре для часової локальності | одне сканування витісняє весь «гарячий» набір |
| LFU | найрідше використаний | тримає популярне | «старі зірки» з великими лічильниками живуть вічно; потрібне старіння |
| TTL | записи зі сплилим часом життя | свіжість даних | не обмежує розмір сам по собі |
| Random | випадковий | O(1), без метаданих | непередбачуваність |
| 2Q, ARC, W-TinyLFU | комбінації частоти й свіжості | стійкі до сканувань, вищий hit rate | складніші (Caffeine у Java, Ristretto у Go) |
| CLOCK | наближення LRU з бітом «використовувався» | дешевий на читанні, у ОС і БД | наближений |

**Сканування** — головна слабкість LRU: один прохід по великій кількості унікальних ключів (звіт, бекап, краулер) витісняє все корисне. Тому бази даних і ОС використовують варіанти з кількома чергами.

```js
const lru = new LRUCache(3);
const hot = ["a", "b", "c"];
let hitsBefore = 0;
for (let round = 0; round < 3; round++) for (const k of hot) lru.get(k) ?? lru.set(k, k);
hitsBefore = lru.hits;
for (let i = 0; i < 5; i++) lru.get(`scan${i}`) ?? lru.set(`scan${i}`, i);
for (const k of hot) lru.get(k) ?? lru.set(k, k);
console.log(hitsBefore, lru.hits - hitsBefore, lru.keys());
```

```text
▶ 6 0 [ 'a', 'b', 'c' ]
```

## 5. TTL, розмір, обчислення

Реальні кеші поєднують кілька обмежень:

- **TTL** — запис живе обмежений час; перевірка «ліниво» при читанні або періодичним прибиранням.
- **Обмеження за вагою** — не кількість записів, а сумарний розмір у байтах (зображення різного розміру).
- **Мемоізація** — кеш навколо функції; ключ — серіалізовані аргументи.
- **Захист від «тисняви»** (cache stampede): при промаху паралельні запити до того самого ключа мають чекати один спільний `Promise`, а не запускати однакову дорогу операцію багато разів.

```js
const memoize = (fn, capacity = 100) => {
  const cache = new LRUCache(capacity);
  const wrapped = (...args) => {
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key);
    const result = fn(...args);
    cache.set(key, result);
    return result;
  };
  wrapped.cache = cache;
  return wrapped;
};
let calls = 0;
const slowSquare = (n) => {
  calls++;
  return n * n;
};
const fast = memoize(slowSquare, 2);
const results = [3, 3, 4, 3, 5, 4].map((n) => fast(n));
console.log(results, calls, fast.cache.keys());
```

```text
▶ [ 9, 9, 16, 9, 25, 16 ] 4 [ '[5]', '[4]' ]
```

```js
const inflight = new Map();
let fetches = 0;
const load = (key) => {
  if (inflight.has(key)) return inflight.get(key);
  const p = new Promise((resolve) => setTimeout(() => {
    fetches++;
    resolve(`data:${key}`);
  }, 10)).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
};
const values = await Promise.all([load("user:1"), load("user:1"), load("user:1"), load("user:2")]);
console.log(values, fetches, inflight.size);
```

```text
▶ [ 'data:user:1', 'data:user:1', 'data:user:1', 'data:user:2' ] 2 0
```

## 6. Кеші в JS-екосистемі

- **`lru-cache`** (npm) — найпопулярніша реалізація: `max`, `maxSize` з `sizeCalculation`, `ttl`, `fetchMethod` для захисту від тисняви, `dispose` для звільнення ресурсів.
- **HTTP-кеш браузера** і `Cache-Control` — TTL і перевірка свіжості (`ETag`).
- **React Query, SWR, Apollo** — кеш відповідей з TTL (`staleTime`, `gcTime`) і фоновим оновленням.
- **`WeakMap`** — кеш, прив'язаний до життя об'єкта-ключа: запис зникає разом з ключем, без політики витіснення ([WeakMap.md](../WeakMap/WeakMap.md)). **`WeakRef`** + `FinalizationRegistry` — кеш, який віддає значення збирачу сміття ([WeakRef.md](../WeakRef/WeakRef.md)).
- **Redis** з `maxmemory-policy allkeys-lru` — наближений LRU за вибіркою ключів; **CDN** — LRU-подібні кеші на краю мережі.
- **Буферний пул бази даних** — LRU або CLOCK над сторінками B-дерева ([B-Tree.md](../B-Tree/B-Tree.md)).

## 7. Складність

| Операція | `Map`-LRU | хеш + двозв'язний список | масив з мітками часу |
|---|---|---|---|
| `get` | O(1) | O(1) | O(1) пошук + оновлення мітки, або O(n) без хешу |
| `set` | O(1) | O(1) | O(n) для витіснення |
| витіснення | O(1) | O(1) | O(n) |
| пам'ять | O(capacity) | O(capacity), ~3 посилання на запис | O(capacity) |

## 8. Найкраща можлива політика

Щоб судити, чи добрий LRU, потрібен еталон. **Політика Беладі** витісняє запис, який знадобиться **найпізніше**. Вона знає майбутнє, тож у програмі неможлива, але на записаному журналі її легко порахувати:

```js
const simulate = (trace, capacity, chooseVictim) => {
  const cache = new Map();
  let hits = 0;
  trace.forEach((key, now) => {
    if (cache.has(key)) {
      hits++;
      const meta = cache.get(key);
      meta.last = now;
      meta.count++;
      return;
    }
    if (cache.size === capacity) cache.delete(chooseVictim(cache, now, trace));
    cache.set(key, { added: now, last: now, count: 1 });
  });
  return hits;
};
const leastBy = (score) => (cache, now, trace) => [...cache].reduce((a, b) => (score(b, now, trace) < score(a, now, trace) ? b : a))[0];
const policies = {
  optimal: leastBy(([key], now, trace) => {
    const next = trace.indexOf(key, now);
    return next === -1 ? -Infinity : -next;
  }),
  lru: leastBy(([, meta]) => meta.last),
  fifo: leastBy(([, meta]) => meta.added),
  lfu: leastBy(([, meta]) => meta.count),
};
let seed = 4;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const traces = {
  popular: Array.from({ length: 2000 }, () => Math.min(random(100), random(100), random(100))),
  loop: Array.from({ length: 2000 }, (_, i) => i % 21),
  shifting: Array.from({ length: 2000 }, (_, i) => Math.floor(i / 200) * 10 + random(25)),
};
console.table(Object.fromEntries(Object.entries(traces).map(([name, trace]) => [name, Object.fromEntries(Object.entries(policies).map(([policy, choose]) => [policy, simulate(trace, 20, choose)]))])));
```

```text
▶ ┌──────────┬─────────┬──────┬──────┬─────┐
▶ │ (index)  │ optimal │ lru  │ fifo │ lfu │
▶ ├──────────┼─────────┼──────┼──────┼─────┤
▶ │ popular  │ 1288    │ 663  │ 636  │ 780 │
▶ │ loop     │ 1881    │ 0    │ 0    │ 0   │
▶ │ shifting │ 1790    │ 1506 │ 1501 │ 356 │
▶ └──────────┴─────────┴──────┴──────┴─────┘
```

- **Цикл на 21 ключ у кеші на 20** — катастрофа для LRU: щоразу викидається саме те, що зараз знадобиться. Нуль влучань, тоді як оптимум — майже всі.
- **Популярне** краще тримає LFU, **рухоме** — LRU.
- Відстань до оптимуму каже, чи варто взагалі ускладнювати політику.

## 9. Скільки пам'яті дати: крива влучань за один прохід

Щоб вибрати місткість, не треба запускати кеш для кожної. У LRU більший кеш **завжди містить** менший. Тому досить для кожного звернення знати, **яким за свіжістю** був ключ:

```js
const missCurve = (trace, sizes) => {
  const recent = [];
  const depths = new Map();
  for (const key of trace) {
    const depth = recent.indexOf(key);
    if (depth !== -1) {
      recent.splice(depth, 1);
      depths.set(depth, (depths.get(depth) ?? 0) + 1);
    }
    recent.unshift(key);
  }
  return sizes.map((size) => [...depths].reduce((hits, [depth, n]) => hits + (depth < size ? n : 0), 0));
};
const simulate = (trace, capacity) => {
  const cache = new Set();
  let hits = 0;
  for (const key of trace) {
    if (cache.delete(key)) hits++;
    else if (cache.size === capacity) cache.delete(cache.values().next().value);
    cache.add(key);
  }
  return hits;
};
let seed = 6;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const trace = Array.from({ length: 5000 }, () => Math.min(random(200), random(200)));
const sizes = [10, 25, 50, 100, 150, 200];
const curve = missCurve(trace, sizes);
console.log(curve.map((hits, i) => `${sizes[i]}: ${Math.round((hits / trace.length) * 100)}%`).join("  "));
console.log(curve.join() === sizes.map((size) => simulate(trace, size)).join());

const fifo = (requests, capacity) => {
  const queue = [];
  return requests.filter((x) => {
    if (queue.includes(x)) return false;
    if (queue.length === capacity) queue.shift();
    return queue.push(x);
  }).length;
};
const strange = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];
console.log("fifo misses:", fifo(strange, 3), fifo(strange, 4));
```

```text
▶ 10: 6%  25: 16%  50: 32%  100: 62%  150: 86%  200: 96%
▶ true
▶ fifo misses: 9 10
```

Крива показує точку, після якої пам'ять уже мало що дає. А останній рядок — **аномалія Беладі**: FIFO з **більшим** кешем промахнувся частіше. У LRU такого бути не може саме через вкладеність.

## 10. Стійкість до сканування: два відділення

Один прохід по архіву виштовхує з LRU все корисне. Лік — **випробувальний термін**: новий запис потрапляє в мале відділення й переходить до захищеного лише після **другого** звернення.

```js
class SegmentedLRU {
  #probation = new Map();
  #protected = new Map();
  constructor(probation, protectedSize) {
    this.sizes = [probation, protectedSize];
  }
  #put(map, key, value, limit) {
    map.set(key, value);
    if (map.size <= limit) return undefined;
    const [oldest] = map;
    map.delete(oldest[0]);
    return oldest;
  }
  get(key) {
    const inside = this.#protected.has(key) ? this.#protected : this.#probation.has(key) ? this.#probation : null;
    if (!inside) return undefined;
    const value = inside.get(key);
    inside.delete(key);
    const demoted = this.#put(this.#protected, key, value, this.sizes[1]);
    if (demoted) this.#put(this.#probation, ...demoted, this.sizes[0]);
    return value;
  }
  set(key, value) {
    if (this.#protected.has(key)) this.#protected.set(key, value);
    else {
      this.#probation.delete(key);
      this.#put(this.#probation, key, value, this.sizes[0]);
    }
  }
}
class LRU {
  #map = new Map();
  constructor(limit) {
    this.limit = limit;
  }
  get(key) {
    if (!this.#map.has(key)) return undefined;
    const value = this.#map.get(key);
    this.set(key, value);
    return value;
  }
  set(key, value) {
    this.#map.delete(key);
    this.#map.set(key, value);
    if (this.#map.size > this.limit) this.#map.delete(this.#map.keys().next().value);
  }
}
const run = (cache) => {
  let hits = 0;
  const read = (key) => {
    if (cache.get(key) !== undefined) return 1;
    cache.set(key, key);
    return 0;
  };
  for (let round = 0; round < 10; round++) {
    for (let i = 0; i < 100; i++) hits += read(`hot${Math.floor(i / 20) * 10 + (i % 10)}`);
    for (let i = 0; i < 200; i++) read(`scan${round}-${i}`);
  }
  return hits;
};
console.log("lru:      ", run(new LRU(80)), "of 1000");
console.log("segmented:", run(new SegmentedLRU(20, 60)), "of 1000");
```

```text
▶ lru:       500 of 1000
▶ segmented: 950 of 1000
```

П'ятдесят корисних ключів читають десятками, кожен десяток двічі поспіль, а потім іде сканування. Кеш тієї самої місткості пережив усі десять сканувань, бо одноразові ключі далі за випробувальне відділення не пройшли. На цій думці стоять буфер InnoDB у MySQL і W-TinyLFU, де суддею є ще й приблизний лічильник частот ([BloomFilter.md](../BloomFilter/BloomFilter.md)).

## 11. Застаріле, але негайно

Коли строк запису сплив, не конче змушувати когось чекати. **Stale-while-revalidate**: віддати старе зараз, а оновити у фоні — і лише одним запитом:

```js
const createCache = ({ fresh, stale, load, now }) => {
  const entries = new Map();
  const loading = new Map();
  const refresh = (key) => {
    if (!loading.has(key)) {
      const job = load(key)
        .then((value) => {
          entries.set(key, { value, at: now() });
          return value;
        })
        .finally(() => loading.delete(key));
      loading.set(key, job);
    }
    return loading.get(key);
  };
  return async (key) => {
    const entry = entries.get(key);
    const age = entry ? now() - entry.at : Infinity;
    if (age < fresh) return `${entry.value} (fresh)`;
    if (age < stale) {
      refresh(key).catch(() => {});
      return `${entry.value} (stale)`;
    }
    return `${await refresh(key)} (loaded)`;
  };
};
let time = 0;
let loads = 0;
const read = createCache({ fresh: 10, stale: 60, now: () => time, load: async () => `v${++loads}` });
console.log(await Promise.all([read("a"), read("a"), read("a")]), loads);
time = 5;
console.log(await read("a"));
time = 30;
console.log(await Promise.all([read("a"), read("a")]), loads);
await null;
await null;
console.log(await read("a"));
time = 500;
console.log(await read("a"));
```

```text
▶ [ 'v1 (loaded)', 'v1 (loaded)', 'v1 (loaded)' ] 1
▶ v1 (fresh)
▶ [ 'v1 (stale)', 'v1 (stale)' ] 2
▶ v2 (fresh)
▶ v3 (loaded)
```

Три одночасні запити на порожній кеш дали **одне** завантаження, два на застарілий — теж одне. Помилку фонового оновлення поглинуто навмисно: користувач уже отримав відповідь, а старий запис лишився до межі `stale`.

Так працюють заголовок `Cache-Control: stale-while-revalidate` і бібліотеки на кшталт React Query.

## Кілька способів зрозуміти

**1. Як черга з пріоритетом за часом.** LRU — черга, у якій кожне звернення переносить елемент у хвіст, а витіснення бере з голови. Хеш-таблиця потрібна лише для того, щоб знаходити елемент у черзі за O(1).

**2. Як стіл з документами.** Свіжі документи кладуть зверху, використаний документ витягають і знову кладуть зверху, а коли стіл заповнений — нижній іде в архів. Ніхто не рахує, скільки разів документ брали, важливо лише, коли востаннє.

**3. Як ставка на майбутнє.** Ідеальна політика (Беладі) витісняє запис, який знадобиться найпізніше в майбутньому, але майбутнє невідоме. LRU використовує минуле як прогноз: що давно не потрібне, ймовірно, не знадобиться і найближчим часом. Коли прогноз хибний (сканування, циклічний доступ трохи більший за ємність), LRU показує найгірший результат.

**4. Як дві структури, що дивляться на ті самі дані.** Хеш-таблиця індексує записи за ключем, список — за часом доступу. Кожна операція оновлює обидва індекси. Той самий прийом «кілька індексів над одними даними» лежить в основі LFU (хеш + списки за частотою), баз даних (таблиця + індекси) і купи з довільним видаленням.

### Ключовий приклад: обмежити кеш профілів — трьома способами

```js
const requests = ["ann", "bob", "ann", "cat", "dan", "ann", "bob"];
const measure = (read) => {
  let loads = 0;
  const load = (key) => (loads++, `profile ${key}`);
  for (const key of requests) read(key, load);
  return loads;
};

const unlimited = new Map();
console.log("unlimited:", measure((key, load) => {
  if (!unlimited.has(key)) unlimited.set(key, load(key));
}), "loads, size", unlimited.size);

const flushed = new Map();
console.log("flush:    ", measure((key, load) => {
  if (flushed.has(key)) return;
  if (flushed.size === 3) flushed.clear();
  flushed.set(key, load(key));
}), "loads, size", flushed.size);

const lru = new Map();
console.log("lru:      ", measure((key, load) => {
  const value = lru.has(key) ? lru.get(key) : load(key);
  lru.delete(key);
  lru.set(key, value);
  if (lru.size > 3) lru.delete(lru.keys().next().value);
}), "loads, size", [...lru.keys()].join(" "));
```

```text
▶ unlimited: 4 loads, size 4
▶ flush:     6 loads, size 3
▶ lru:       5 loads, size dan ann bob
```

- **Без межі** ✓ — якщо ключів скінченно й мало (країни, налаштування). Інакше це витік.
- **Очистити все, коли повно** ✓ — примітивно, зате без жодного обліку; годиться для мемоізації дешевих обчислень.
- **LRU** ✓ — межа й найменше зайвих завантажень серед обмежених.

**Урок:** перше питання до кеша — не «яка політика», а «**чи маю я право віддати старе?**». Якщо ні — жодна політика не врятує, потрібне скасування записів у мить зміни.

### Передбачте

1. LRU на 2: `set a, set b, get a, set c`. Хто лишився? 2. Кеш на 100, обходимо по колу 101 ключ. Частка влучань? 3. Чи має `has(key)` оновлювати свіжість?

*Міркування:* 1 — `a` і `c`. 2 — нуль. 3 — зазвичай ні: перевірка — не використання; головне — описати це в документації.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `get` не оновлює свіжість | кеш працює як FIFO | `delete` + `set` або перенесення вузла |
| оновлення існуючого ключа без перенесення | оновлений запис витісняється першим | `delete` перед `set` |
| витіснення до вставки нового ключа при оновленні | зайве витіснення, коли ключ уже був | перевіряти розмір після вставки |
| однозв'язний список | видалення з середини O(n) | двозв'язний список з вартовими |
| забути видалити ключ з хеш-таблиці при витісненні | витік пам'яті, «привиди» в `Map` | видаляти з обох структур |
| `if (cache.get(k))` для перевірки | `0`, `""`, `false` вважаються промахом | `has` або `!== undefined` |
| ключ — об'єкт аргументів | кожен виклик — новий ключ | серіалізований ключ або `WeakMap` |
| кешувати відхилені `Promise` | помилка повертається вічно | видаляти запис при відмові |
| кеш без обмеження розміру | необмежене зростання пам'яті | ємність, вага, TTL |

## Шпаргалка

```js
get: if (!map.has(k)) miss; v = map.get(k); map.delete(k); map.set(k, v); return v
set: map.delete(k); map.set(k, v); if (map.size > cap) map.delete(map.keys().next().value)
найстаріший — перший ключ Map; найсвіжіший — останній
двозв'язний список: head ⇄ … ⇄ tail; get = unlink + pushFront; витіснення = tail.prev
LFU — частоти; TTL — час; вага — сума розмірів; сканування ламає LRU
мемоізація: key = JSON.stringify(args); тиснява: Map ключ → Promise
```

## Задачі для закріплення

У задачах доступні `LRUCache` (методи `get`, `peek` — без оновлення свіжості, `has`, `set`, `delete`, `clear`, `size`, `keys()` — від найстарішого до найсвіжішого, лічильники `hits`, `misses` і масив `evicted`) та `run(capacity, ops)`, де операції — рядки `"s:key"`, `"s:key:value"` (set) і `"g:key"` (get).

### Рівень 1. Основи

**1.** Що виведе код?

```js
const c = new LRUCache(2);
c.set("a", 1);
c.set("b", 2);
c.set("c", 3);
console.log(c.keys(), c.get("a"), c.get("b"), c.evicted);
```

**2.** Що виведе код?

```js
const c = run(2, ["s:a", "s:b", "g:a", "s:c"]);
console.log(c.keys(), c.evicted, c.hits, c.misses);
```

**3.** Що виведе код?

```js
const c = run(2, ["s:a:1", "s:b:2", "s:a:10", "s:c:3"]);
console.log(c.keys(), c.peek("a"), c.evicted);
```

**4.** Що виведе код?

```js
const c = run(3, ["s:x", "s:y", "s:z"]);
c.peek("x");
c.has("y");
c.set("w", "w");
console.log(c.keys(), c.evicted);
```

**5.** Що виведе код?

```js
const c = run(3, ["s:a", "s:b", "s:c", "g:a", "g:b", "s:d", "s:e"]);
console.log(c.keys(), c.evicted);
```

**6.** Що виведе код?

```js
const c = new LRUCache(1);
c.set("a", 1).set("b", 2).set("b", 3);
console.log(c.keys(), c.get("b"), c.evicted, c.size);
```

**7.** Що виведе код?

```js
const errors = [0, -1, 1.5, "3", Infinity].map((cap) => {
  try {
    new LRUCache(cap);
    return "ok";
  } catch (e) {
    return e.name;
  }
});
console.log(errors);
```

**8.** Що виведе код?

```js
const c = new LRUCache(3);
c.set("zero", 0).set("empty", "").set("no", false);
const truthy = ["zero", "empty", "no", "missing"].map((k) => (c.get(k) ? "hit" : "miss"));
const proper = ["zero", "empty", "no", "missing"].map((k) => (c.has(k) ? "hit" : "miss"));
console.log(truthy, proper);
```

**9.** Що виведе код?

```js
const c = run(3, ["s:a", "s:b", "s:c"]);
console.log(c.delete("b"), c.delete("b"), c.size);
c.set("d", "d");
console.log(c.keys(), c.evicted);
c.clear();
console.log(c.size, c.get("a"), c.misses);
```

**10.** Що виведе код?

```js
const m = new Map([["a", 1], ["b", 2], ["c", 3]]);
m.set("a", 100);
const afterSet = [...m.keys()];
m.delete("a");
m.set("a", 100);
console.log(afterSet, [...m.keys()], m.keys().next().value);
```

**11.** Що виведе код?

```js
const c = run(3, ["s:a:1", "s:b:2"]);
const entries = c.keys().map((k) => [k, c.peek(k)]);
console.log(Object.fromEntries(entries), c.peek("zzz"), c.misses);
```

### Рівень 2. Послідовності доступу

**12.** Що виведе код?

```js
const c = new LRUCache(3);
for (const k of ["a", "b", "c", "a", "b", "c", "a", "b", "c"]) c.get(k) ?? c.set(k, k);
console.log(c.hits, c.misses);
```

**13.** Що виведе код?

```js
const c = new LRUCache(3);
for (let round = 0; round < 3; round++) for (const k of ["a", "b", "c", "d"]) c.get(k) ?? c.set(k, k);
console.log(c.hits, c.misses, c.evicted.join(""));
```

**14.** Що виведе код?

```js
const c = new LRUCache(4);
for (const k of ["a", "b", "c", "d", "c", "b", "a", "e", "d"]) c.get(k) ?? c.set(k, k);
console.log(c.keys(), c.hits, c.misses, c.evicted);
```

**15.** Що виведе код?

```js
const fifo = (capacity, seq) => {
  const q = [];
  let hits = 0;
  for (const k of seq) {
    if (q.includes(k)) hits++;
    else {
      q.push(k);
      if (q.length > capacity) q.shift();
    }
  }
  return hits;
};
const seq = ["a", "b", "a", "c", "a", "d", "a", "e", "a"];
const c = new LRUCache(2);
for (const k of seq) c.get(k) ?? c.set(k, k);
console.log(fifo(2, seq), c.hits);
```

**16.** Що виведе код?

```js
const belady = (capacity, seq) => {
  const cache = new Set();
  let hits = 0;
  seq.forEach((k, i) => {
    if (cache.has(k)) return hits++;
    if (cache.size === capacity) {
      let victim = null;
      let farthest = -1;
      for (const c of cache) {
        const next = seq.indexOf(c, i + 1);
        const dist = next === -1 ? Infinity : next;
        if (dist > farthest) {
          farthest = dist;
          victim = c;
        }
      }
      cache.delete(victim);
    }
    cache.add(k);
  });
  return hits;
};
const seq = "abcdabcdabcd".split("");
const lru = new LRUCache(3);
for (const k of seq) lru.get(k) ?? lru.set(k, k);
console.log(belady(3, seq), lru.hits);
```

**17.** Що виведе код?

```js
let seed = 1;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const zipf = () => Math.floor(1 / (rand() * 0.98 + 0.02));
const rates = [5, 10, 20].map((cap) => {
  const c = new LRUCache(cap);
  for (let i = 0; i < 5000; i++) {
    const k = zipf();
    c.get(k) ?? c.set(k, k);
  }
  return c.hits / (c.hits + c.misses);
});
console.log(rates.map((r) => r > 0.8), rates[0] <= rates[1] && rates[1] <= rates[2]);
```

**18.** Що виведе код?

```js
const c = run(3, ["s:a", "s:b", "s:c"]);
const order = [];
for (const k of c.keys()) {
  c.get(k);
  order.push(c.keys().join(""));
}
console.log(order);
```

**19.** Що виведе код?

```js
const c = new LRUCache(2);
c.set(1, "number").set("1", "string").set(1, "number again");
console.log(c.keys(), c.size, c.get(1), c.get("1"));
```

**20.** Що виведе код?

```js
const c = run(2, ["s:a", "g:a", "g:a", "g:b", "s:b", "g:b", "s:c", "g:a"]);
console.log(c.hits, c.misses, c.keys(), (c.hits / (c.hits + c.misses)).toFixed(2));
```

**21.** Що виведе код?

```js
const c = new LRUCache(3);
const trace = [];
for (const k of "abcbdae") {
  const hit = c.get(k) !== undefined;
  if (!hit) c.set(k, k);
  trace.push(hit ? k.toUpperCase() : k);
}
console.log(trace.join(""), c.keys().join(""), c.evicted.join(""));
```

**22.** Що виведе код?

```js
const results = [1, 2, 3, 4, 5].map((cap) => {
  const c = new LRUCache(cap);
  for (const k of "abcabdabeabf") c.get(k) ?? c.set(k, k);
  return c.hits;
});
console.log(results);
```

### Рівень 3. Двозв'язний список

У цьому рівні використовується `LinkedLRU` з розділу 3 (доступний і в прелюдії задач): `get`, `set`, `size`, `order()` (від найсвіжішого) і `backward()` (від найстарішого).

**23.** Що виведе код?

```js
const c = new LinkedLRU(3);
c.set("a", 1).set("b", 2).set("c", 3);
console.log(c.order(), c.backward());
c.get("a");
console.log(c.order(), c.backward());
```

**24.** Що виведе код?

```js
const c = new LinkedLRU(2);
c.set("a", 1).set("b", 2).set("a", 3).set("c", 4);
console.log(c.order(), c.get("a"), c.get("b"), c.size);
```

**25.** Що виведе код?

```js
const ops = ["s:a", "s:b", "g:a", "s:c", "s:d", "g:b", "g:c", "s:e", "g:a"];
const a = new LRUCache(3);
const b = new LinkedLRU(3);
const resA = [];
const resB = [];
for (const op of ops) {
  const [kind, key] = op.split(":");
  if (kind === "g") {
    resA.push(a.get(key) ?? "-");
    resB.push(b.get(key) ?? "-");
  } else {
    a.set(key, key);
    b.set(key, key);
  }
}
console.log(resA.join(""), resB.join(""), a.keys().reverse().join("") === b.order().join(""));
```

**26.** Що виведе код?

```js
const c = new LinkedLRU(1);
c.set("x", 1);
c.set("y", 2);
c.get("x");
console.log(c.order(), c.backward(), c.size);
```

**27.** Що виведе код?

```js
const c = new LinkedLRU(3);
c.set("a", 1).set("b", 2).set("c", 3);
c.get("b");
c.get("b");
c.get("c");
console.log(c.order(), c.backward().join("") === c.order().reverse().join(""));
```

**28.** Що виведе код?

```js
const c = new LinkedLRU(1000);
const t0 = performance.now();
for (let i = 0; i < 200_000; i++) {
  c.set(i % 1500, i);
  c.get((i * 7) % 1500);
}
const elapsed = performance.now() - t0;
console.log(c.size, elapsed < 1000);
```

### Рівень 4. Нюанси

**29.** Що виведе код?

```js
const c = new LRUCache(3);
c.set({ id: 1 }, "a");
console.log(c.has({ id: 1 }), c.size);
const key = { id: 2 };
c.set(key, "b");
console.log(c.get(key), c.size);
```

**30.** Що виведе код?

```js
const memo = new LRUCache(10);
const keyOf = (args) => JSON.stringify(args);
memo.set(keyOf([{ a: 1, b: 2 }]), "x");
console.log(memo.has(keyOf([{ a: 1, b: 2 }])), memo.has(keyOf([{ b: 2, a: 1 }])), keyOf([undefined]), keyOf([NaN]) === keyOf([null]));
```

**31.** Що виведе код?

```js
const c = new LRUCache(2);
c.set("a", 1).set("b", 2);
for (const k of c.keys()) c.set(k + "!", 0);
console.log(c.keys(), c.evicted);
```

**32.** Що виведе код?

```js
const c = new LRUCache(2);
const obj = { count: 0 };
c.set("obj", obj);
c.get("obj").count++;
obj.count++;
console.log(c.peek("obj").count, c.peek("obj") === obj);
```

**33.** Що виведе код?

```js
const cache = new Map();
let calls = 0;
const fetchUser = (id) => {
  if (cache.has(id)) return cache.get(id);
  calls++;
  const p = id < 0 ? Promise.reject(new Error("bad id")) : Promise.resolve({ id });
  cache.set(id, p);
  return p;
};
const r1 = await fetchUser(-1).catch((e) => e.message);
const r2 = await fetchUser(-1).catch((e) => e.message);
const u1 = await fetchUser(7);
const u2 = await fetchUser(7);
console.log(r1, r2, calls, u1 === u2);
```

**34.** Що виведе код?

```js
const cache = new Map();
let calls = 0;
const fetchUser = (id) => {
  if (cache.has(id)) return cache.get(id);
  calls++;
  const p = (id < 0 ? Promise.reject(new Error("bad id")) : Promise.resolve({ id })).catch((e) => {
    cache.delete(id);
    throw e;
  });
  cache.set(id, p);
  return p;
};
await fetchUser(-1).catch(() => {});
await fetchUser(-1).catch(() => {});
console.log(calls, cache.has(-1));
```

**35.** Що виведе код?

```js
const weak = new WeakMap();
let computed = 0;
const area = (rect) => {
  if (!weak.has(rect)) {
    computed++;
    weak.set(rect, rect.w * rect.h);
  }
  return weak.get(rect);
};
const r = { w: 2, h: 3 };
console.log(area(r), area(r), area({ w: 2, h: 3 }), computed);
r.w = 10;
console.log(area(r));
```

**36.** Що виведе код?

```js
const ttlCache = (ttl, now) => {
  const m = new Map();
  return {
    set: (k, v) => m.set(k, { v, exp: now() + ttl }),
    get: (k) => {
      const e = m.get(k);
      if (!e) return undefined;
      if (e.exp <= now()) {
        m.delete(k);
        return undefined;
      }
      return e.v;
    },
    size: () => m.size,
  };
};
let clock = 0;
const c = ttlCache(100, () => clock);
c.set("a", 1);
clock = 50;
c.set("b", 2);
clock = 100;
console.log(c.get("a"), c.get("b"), c.size());
clock = 150;
console.log(c.get("b"), c.size());
```

**37.** Що виведе код?

```js
const c = new LRUCache(3);
c.set("a", 1).set("b", 2).set("c", 3);
const snapshot = c.keys();
snapshot.push("z");
console.log(c.keys(), c.has("z"), Object.keys(c), typeof c.evicted);
```

**38.** Що виведе код?

```js
const lru = new LRUCache(4);
const seq = [];
for (let i = 0; i < 3; i++) seq.push("hot1", "hot2", "hot3");
for (let i = 0; i < 6; i++) seq.push(`scan${i}`);
seq.push("hot1", "hot2", "hot3");
for (const k of seq) lru.get(k) ?? lru.set(k, k);
const protectedCache = { probation: new LRUCache(3), main: new LRUCache(3) };
let hits = 0;
for (const k of seq) {
  if (protectedCache.main.has(k)) {
    protectedCache.main.get(k);
    hits++;
  } else if (protectedCache.probation.has(k)) {
    protectedCache.probation.delete(k);
    protectedCache.main.set(k, k);
    hits++;
  } else protectedCache.probation.set(k, k);
}
console.log(lru.hits, hits, protectedCache.main.keys());
```

**39.** Що виведе код?

```js
const lru = new LRUCache(2);
lru.set("NaN", 1);
lru.set(NaN, 2);
lru.set(-0, 3);
console.log(lru.keys(), lru.get(0), lru.get(NaN), lru.evicted);
```

**40.** Що виведе код?

```js
const c = new LRUCache(2);
c.set("a", undefined);
console.log(c.has("a"), c.get("a"), c.hits, c.misses, c.get("a") ?? "fallback");
```

### Рівень 5. Питання

**41.** Чому LRU-кеш потребує саме двох структур — хеш-таблиці й двозв'язного списку?

**42.** Чому реалізація на `Map` коректна і які в неї обмеження?

**43.** Коли LRU працює погано і що використовують замість нього?

**44.** Що таке «тиснява» кешу (cache stampede) і як її уникнути?

**45.** Чим відрізняються LRU, LFU і TTL і як їх поєднують?

**46.** Коли замість LRU-кешу варто використати `WeakMap` або `WeakRef`?

### Рівень 6. Практика

**47.** Реалізуйте `LFUCache(capacity)` з `get` і `set` за O(1): `Map` ключ → `{ value, freq }`, `Map` частота → `Set` ключів (у порядку вставки, щоб серед рівних частот витісняти найдавніший) і змінна `minFreq`. Перевірте на класичній послідовності й стрес-тестом проти наївної O(n) версії.

**48.** Реалізуйте `SizedLRU({ maxSize, sizeOf })` — LRU з обмеженням сумарного розміру значень (наприклад, довжини рядків у байтах): при вставці витісняються найстаріші записи, доки сума не вміститься; значення, більше за `maxSize`, не кешується зовсім. Додайте `onEvict(key, value, reason)` з причинами `"size"`, `"replaced"`, `"deleted"`.

**49.** Напишіть `cached(fn, { capacity, ttl, now })` — обгортку асинхронної функції з LRU-ємністю, TTL і дедуплікацією запитів у польоті: паралельні виклики з тим самим ключем чекають один `Promise`, відхилений проміс не кешується, протермінований запис перезавантажується. Поверніть також статистику `{ calls, hits }`.

**50.** Реалізуйте кеш **2Q** (спрощений): нові ключі потрапляють у FIFO-чергу `A1in` (25% ємності), витіснені з неї ключі запам'ятовуються лише як «привиди» в `A1out` (без значень, 50% ємності), а основний LRU `Am` приймає ключ лише тоді, коли до нього звернулися знову, будучи привидом. Порівняйте hit rate з простим LRU на навантаженні «гарячий набір + періодичні сканування».

### Рівень 7. Глибше

**51.** Середній час відповіді: влучання 95 %, кеш 1 мс, база 50 мс. А за 99 %?

```js
const average = (h) => h * 1 + (1 - h) * (1 + 50);
console.log(average(0.95).toFixed(2), average(0.99).toFixed(2));
```

**52.** CLOCK: наближення LRU з одним бітом.

```js
class Clock {
  constructor(n) {
    this.slots = Array(n).fill(null);
    this.at = new Map();
    this.hand = 0;
  }
  read(k) {
    if (this.at.has(k)) {
      this.slots[this.at.get(k)].used = true;
      return true;
    }
    while (this.slots[this.hand]?.used) {
      this.slots[this.hand].used = false;
      this.hand = (this.hand + 1) % this.slots.length;
    }
    if (this.slots[this.hand]) this.at.delete(this.slots[this.hand].k);
    this.slots[this.hand] = { k, used: false };
    this.at.set(k, this.hand);
    this.hand = (this.hand + 1) % this.slots.length;
    return false;
  }
}
const c = new Clock(3);
console.log(
  "abcadab"
    .split("")
    .map((k) => (c.read(k) ? "+" : "-"))
    .join(""),
  [...c.at.keys()].sort().join(""),
);
```

**53.** Чому помилку завантаження не варто кешувати надовго і зовсім не кешувати теж погано?

**54.** Додайте до строку випадковість, щоб записи не застарівали разом.

```js
let seed = 1;
const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const until = Array.from({ length: 5 }, () => Math.round(100 * (0.9 + 0.2 * r())));
console.log(
  until.every((t) => t >= 90 && t <= 110),
  new Set(until).size > 1,
);
```

**55.** Навіщо в ключі кеша номер версії: `user:7:v3`?

**56.** Порахуйте глибину LRU для кожного звернення.

```js
const depth = (list) => {
  const s = [];
  return list
    .map((k) => {
      const d = s.indexOf(k);
      if (d >= 0) s.splice(d, 1);
      s.unshift(k);
      return d === -1 ? "∞" : d;
    })
    .join(" ");
};
console.log(depth([..."abcab"]), "|", depth([..."aabb"]));
```

**57.** Кешувати `null` «користувача немає» чи ні?

```js
const cache = new Map();
let calls = 0;
const find = (id) => {
  if (!cache.has(id)) {
    calls++;
    cache.set(id, null);
  }
  return cache.get(id);
};
find(1);
find(1);
find(1);
console.log(calls);
```

### Відповіді

1. `▶ [ 'b', 'c' ] undefined 2 [ 'a' ]`

2. `▶ [ 'a', 'c' ] [ 'b' ] 1 0`

3. `▶ [ 'a', 'c' ] 10 [ 'b' ]`

4. `▶ [ 'y', 'z', 'w' ] [ 'x' ]`

5. `▶ [ 'b', 'd', 'e' ] [ 'c', 'a' ]`

6. `▶ [ 'b' ] 3 [ 'a' ] 1`

7. Результат:

   ```text
   ▶ [
   ▶   'RangeError',
   ▶   'RangeError',
   ▶   'RangeError',
   ▶   'RangeError',
   ▶   'RangeError'
   ▶ ]
   ```

8. `▶ [ 'miss', 'miss', 'miss', 'miss' ] [ 'hit', 'hit', 'hit', 'miss' ]`

9. Результат:

   ```text
   ▶ true false 2
   ▶ [ 'a', 'c', 'd' ] []
   ▶ 0 undefined 1
   ```

10. `▶ [ 'a', 'b', 'c' ] [ 'b', 'c', 'a' ] b`

11. `▶ { a: '1', b: '2' } undefined 0`

12. `▶ 6 3`

13. `▶ 0 12 abcdabcda`

14. `▶ [ 'b', 'a', 'e', 'd' ] 3 6 [ 'd', 'c' ]`

15. `▶ 2 4`

16. `▶ 6 0`

17. `▶ [ false, true, true ] true`

18. `▶ [ 'bca', 'cab', 'abc' ]`

19. `▶ [ '1', 1 ] 2 number again string`

20. `▶ 3 2 [ 'b', 'c' ] 0.60`

21. `▶ abcBdae dae acb`

22. `▶ [ 0, 0, 6, 6, 6 ]`

23. Результат:

   ```text
   ▶ [ 'c', 'b', 'a' ] [ 'a', 'b', 'c' ]
   ▶ [ 'a', 'c', 'b' ] [ 'b', 'c', 'a' ]
   ```

24. `▶ [ 'c', 'a' ] 3 undefined 2`

25. `▶ a-c- a-c- true`

26. `▶ [ 'y' ] [ 'y' ] 1`

27. `▶ [ 'c', 'b', 'a' ] true`

28. `▶ 1000 true`

29. Результат:

   ```text
   ▶ false 1
   ▶ b 2
   ```

30. `▶ true false [null] true`

31. `▶ [ 'a!', 'b!' ] [ 'a', 'b' ]`

32. `▶ 2 true`

33. `▶ bad id bad id 2 true`

34. `▶ 2 false`

35. Результат:

   ```text
   ▶ 6 6 6 2
   ▶ 6
   ```

36. Результат:

   ```text
   ▶ undefined 2 1
   ▶ undefined 0
   ```

37. `▶ [ 'a', 'b', 'c' ] false [ 'capacity', 'hits', 'misses', 'evicted' ] object`

38. `▶ 6 9 [ 'hot1', 'hot2', 'hot3' ]`

39. `▶ [ NaN, 0 ] 3 2 [ 'NaN' ]`

40. `▶ true undefined 1 0 fallback`

41. Потрібні дві швидкі операції над різними «вимірами» даних. Пошук за ключем — це хеш-таблиця: вона знаходить запис за O(1), але нічого не знає про порядок звернень. Підтримка порядку свіжості з видаленням найстарішого і перенесенням довільного запису в кінець — це список: голова і хвіст доступні за O(1), а вирізати вузол з середини можна за O(1), якщо список двозв'язний (вузол знає і попередника, і наступника) і ми вже маємо посилання на вузол. Хеш-таблиця зберігає саме посилання на вузли списку, тож `get` — пошук у таблиці плюс перенесення вузла, `set` — вставка в обидві структури плюс, за потреби, видалення хвоста з обох. Однозв'язний список дав би O(n) на видалення з середини, масив — O(n) на зсув, купа за часом — O(log n). Вартові вузли `head` і `tail` прибирають перевірки на `null` на краях. У JS `Map` уже поєднує хеш-таблицю з порядком вставки (усередині — хеш-таблиця з упорядкованим масивом записів), тому `delete` + `set` дає те саме в кілька рядків.

42. Специфікація гарантує, що `Map` ітерується в порядку вставки ключів, а повторний `set` для наявного ключа порядок не змінює. Тому для оновлення свіжості ключ спершу видаляють, а потім вставляють знову — він переходить у кінець. Найстаріший запис — перший ключ ітератора, `map.keys().next().value`, і отримати його можна за O(1). У V8 `Map` — детермінована хеш-таблиця (OrderedHashMap) з масивом записів у порядку вставки; видалення лише позначає запис порожнім, а при перехешуванні масив ущільнюється, тож операції O(1) амортизовано. Обмеження: немає вбудованої операції «перенести в кінець» без видалення і вставки (це зайва робота, але все одно швидко); ключі порівнюються за SameValueZero, тож об'єкти — за посиланням, а `1` і `"1"` — різні ключі; немає доступу до «сусідів» запису, тому складніші політики (LFU з кількома списками, 2Q) пишуть на власних списках або кількох `Map`. Для більшості застосунків `Map`-LRU — найкраще рішення.

43. LRU спирається на часову локальність, і погано працює, коли її немає. Головний випадок — сканування: одноразовий прохід по великій кількості унікальних ключів (звіт, бекап, індексація, краулер) заповнює кеш записами, які більше не знадобляться, і витісняє весь робочий набір. Другий — циклічний доступ до набору, трохи більшого за ємність: LRU щоразу витісняє саме той запис, що знадобиться наступним, і hit rate падає до нуля, тоді як навіть випадкове витіснення дало б частину влучань. Третій — коли важлива частота, а не свіжість: популярний запис, до якого звертаються рідко, але постійно, програє одноразовим. Тому використовують гібриди: 2Q і SLRU (новий запис спочатку йде в «пробаційну» чергу і потрапляє в основну лише при повторному зверненні), ARC (адаптивно балансує між свіжістю й частотою), LFU зі старінням, W-TinyLFU (маленьке вікно LRU плюс фільтр допуску за наближеною частотою, як у Caffeine), CLOCK і його варіанти в ОС і базах даних. Також допомагає просто більший кеш або окремий кеш для сканувань.

44. Тиснява виникає, коли популярний запис відсутній у кеші (ще не завантажений або щойно протермінувався), і багато одночасних запитів одночасно отримують промах і всі запускають ту саму дорогу операцію — запит до бази чи стороннього API. Навантаження на джерело різко зростає саме тоді, коли кеш мав би його захищати, і система може каскадно впасти. Основний захист у JS — кешувати не результат, а `Promise`: перший промах кладе в кеш проміс завантаження, а всі наступні запити до того самого ключа отримують той самий проміс і чекають одного виклику (дедуплікація запитів у польоті). Важливо видаляти запис, якщо проміс відхилено, інакше помилка кешується назавжди. Інші прийоми: «stale-while-revalidate» — віддавати застаріле значення й оновлювати його у фоні одним запитом; випадковий розкид TTL, щоб багато записів не протерміновувалися одночасно; ймовірнісне раннє оновлення до закінчення TTL; блокування на рівні розподіленого кешу (наприклад, Redis `SET NX`), щоб лише один процес оновлював значення.

45. LRU витісняє запис, до якого найдовше не зверталися, — він пам'ятає лише час останнього звернення і добре працює при часовій локальності. LFU витісняє запис з найменшою кількістю звернень — він тримає стабільно популярне, але без старіння лічильників колись популярні записи живуть вічно, а нові не можуть пробитися; O(1)-реалізація використовує хеш-таблицю і списки записів для кожної частоти. TTL — не політика витіснення за нестачею місця, а обмеження свіжості: запис стає недійсним після заданого часу незалежно від популярності, що потрібно, коли джерело змінюється. На практиці їх поєднують: кеш має ємність (кількість або сумарний розмір) з політикою LRU чи W-TinyLFU для витіснення і TTL для свіжості; протерміновані записи прибирають ліниво при читанні та періодичним проходом. Бібліотека `lru-cache` має саме таке поєднання: `max`/`maxSize` плюс `ttl`, а Redis дозволяє обрати `allkeys-lru`, `allkeys-lfu` чи `volatile-ttl` залежно від характеру даних.

46. `WeakMap` підходить, коли кешоване значення природно прив'язане до життя об'єкта-ключа: обчислені властивості DOM-вузла, метадані екземпляра класу, результат обробки конкретного об'єкта конфігурації. Запис зникає, щойно ключ стає недосяжним, тож не потрібні ні ємність, ні політика витіснення, і немає витоку пам'яті; але ключами можуть бути лише об'єкти (і незареєстровані символи), а перебрати записи чи дізнатися розмір неможливо. LRU потрібен, коли ключі — примітиви (рядки, id, URL), коли кеш має обмежений розмір незалежно від життя ключів або коли потрібна статистика й контроль витіснення. `WeakRef` разом з `FinalizationRegistry` дозволяє тримати значення, доки воно комусь потрібне, і віддати його збирачу сміття під тиском пам'яті — наприклад, кеш великих декодованих зображень за рядковим ключем; але момент збирання непередбачуваний, тож це доповнення до звичайного кешу, а не заміна. Поширена комбінація — невеликий сильний LRU для «гарячих» записів і слабкий рівень для решти.

47. Один з розв'язків:

   ```js
   class LFUCache {
     #entries = new Map();
     #buckets = new Map();
     #minFreq = 0;

     constructor(capacity) {
       this.capacity = capacity;
     }

     #touch(key, entry) {
       const bucket = this.#buckets.get(entry.freq);
       bucket.delete(key);
       if (bucket.size === 0) {
         this.#buckets.delete(entry.freq);
         if (this.#minFreq === entry.freq) this.#minFreq++;
       }
       entry.freq++;
       if (!this.#buckets.has(entry.freq)) this.#buckets.set(entry.freq, new Set());
       this.#buckets.get(entry.freq).add(key);
     }

     get(key) {
       const entry = this.#entries.get(key);
       if (!entry) return undefined;
       this.#touch(key, entry);
       return entry.value;
     }

     set(key, value) {
       if (this.capacity <= 0) return;
       const entry = this.#entries.get(key);
       if (entry) {
         entry.value = value;
         this.#touch(key, entry);
         return;
       }
       if (this.#entries.size >= this.capacity) {
         const bucket = this.#buckets.get(this.#minFreq);
         const victim = bucket.values().next().value;
         bucket.delete(victim);
         if (bucket.size === 0) this.#buckets.delete(this.#minFreq);
         this.#entries.delete(victim);
       }
       this.#entries.set(key, { value, freq: 1 });
       if (!this.#buckets.has(1)) this.#buckets.set(1, new Set());
       this.#buckets.get(1).add(key);
       this.#minFreq = 1;
     }

     keys() {
       return [...this.#entries.keys()].sort();
     }
   }

   class NaiveLFU {
     #items = new Map();
     #tick = 0;
     constructor(capacity) {
       this.capacity = capacity;
     }
     get(key) {
       const it = this.#items.get(key);
       if (!it) return undefined;
       it.freq++;
       it.used = ++this.#tick;
       return it.value;
     }
     set(key, value) {
       const it = this.#items.get(key);
       if (it) {
         it.value = value;
         it.freq++;
         it.used = ++this.#tick;
         return;
       }
       if (this.#items.size >= this.capacity) {
         let victim = null;
         for (const [k, v] of this.#items) {
           const best = victim === null ? null : this.#items.get(victim);
           if (!best || v.freq < best.freq || (v.freq === best.freq && v.used < best.used)) victim = k;
         }
         this.#items.delete(victim);
       }
       this.#items.set(key, { value, freq: 1, used: ++this.#tick });
     }
     keys() {
       return [...this.#items.keys()].sort();
     }
   }

   const c = new LFUCache(2);
   c.set(1, 1);
   c.set(2, 2);
   const a = c.get(1);
   c.set(3, 3);
   const b = c.get(2);
   const d = c.get(3);
   c.set(4, 4);
   const results = [a, b, d, c.get(1), c.get(3), c.get(4)];

   let seed = 5;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const fast = new LFUCache(20);
   const slow = new NaiveLFU(20);
   let same = true;
   for (let i = 0; i < 20000; i++) {
     const k = rand(60);
     if (rand(2)) same &&= fast.get(k) === slow.get(k);
     else {
       fast.set(k, i);
       slow.set(k, i);
     }
   }
   console.log(results, same && JSON.stringify(fast.keys()) === JSON.stringify(slow.keys()));
   ```

   Перевірка:

   ```text
   ▶ [ 1, undefined, 3, undefined, 3, 4 ] true
   ```

48. Один з розв'язків:

   ```js
   class SizedLRU {
     #map = new Map();
     #total = 0;

     constructor({ maxSize, sizeOf = () => 1, onEvict = () => {} }) {
       this.maxSize = maxSize;
       this.sizeOf = sizeOf;
       this.onEvict = onEvict;
     }

     get(key) {
       const e = this.#map.get(key);
       if (!e) return undefined;
       this.#map.delete(key);
       this.#map.set(key, e);
       return e.value;
     }

     set(key, value) {
       const size = this.sizeOf(value);
       if (size > this.maxSize) return false;
       const old = this.#map.get(key);
       if (old) {
         this.#map.delete(key);
         this.#total -= old.size;
         this.onEvict(key, old.value, "replaced");
       }
       this.#map.set(key, { value, size });
       this.#total += size;
       while (this.#total > this.maxSize) {
         const [oldestKey, oldest] = this.#map.entries().next().value;
         this.#map.delete(oldestKey);
         this.#total -= oldest.size;
         this.onEvict(oldestKey, oldest.value, "size");
       }
       return true;
     }

     delete(key) {
       const e = this.#map.get(key);
       if (!e) return false;
       this.#map.delete(key);
       this.#total -= e.size;
       this.onEvict(key, e.value, "deleted");
       return true;
     }

     get totalSize() {
       return this.#total;
     }

     keys() {
       return [...this.#map.keys()];
     }
   }

   const log = [];
   const encoder = new TextEncoder();
   const c = new SizedLRU({ maxSize: 20, sizeOf: (s) => encoder.encode(s).length, onEvict: (k, v, reason) => log.push(`${k}:${reason}`) });
   c.set("a", "hello");
   c.set("b", "привіт");
   c.set("c", "1234567");
   c.get("a");
   c.set("d", "abcdef");
   const tooBig = c.set("e", "x".repeat(21));
   c.set("a", "hi");
   c.delete("d");
   console.log(c.keys(), c.totalSize, tooBig, log);
   ```

   Перевірка:

   ```text
   ▶ [ 'c', 'a' ] 9 false [ 'a:size', 'b:size', 'd:deleted' ]
   ```

49. Один з розв'язків:

   ```js
   function cached(fn, { capacity = 100, ttl = Infinity, now = () => Date.now() } = {}) {
     const store = new Map();
     const stats = { calls: 0, hits: 0 };
     const wrapped = (...args) => {
       const key = JSON.stringify(args);
       const entry = store.get(key);
       if (entry && entry.expires > now()) {
         store.delete(key);
         store.set(key, entry);
         stats.hits++;
         return entry.promise;
       }
       if (entry) store.delete(key);
       stats.calls++;
       const promise = Promise.resolve()
         .then(() => fn(...args))
         .catch((err) => {
           if (store.get(key)?.promise === promise) store.delete(key);
           throw err;
         });
       store.set(key, { promise, expires: now() + ttl });
       if (store.size > capacity) store.delete(store.keys().next().value);
       return promise;
     };
     wrapped.stats = stats;
     wrapped.size = () => store.size;
     return wrapped;
   }

   let clock = 0;
   let failNext = true;
   const api = async (id) => {
     await new Promise((r) => setTimeout(r, 5));
     if (id === 13 && failNext) {
       failNext = false;
       throw new Error("flaky");
     }
     return { id, at: clock };
   };
   const getUser = cached(api, { capacity: 2, ttl: 100, now: () => clock });
   const parallel = await Promise.all([getUser(1), getUser(1), getUser(1)]);
   const first = await getUser(13).catch((e) => e.message);
   const second = await getUser(13);
   clock = 150;
   const refreshed = await getUser(1);
   await getUser(2);
   await getUser(3);
   console.log(parallel.every((u) => u === parallel[0]), first, second.id, refreshed.at, getUser.stats, getUser.size());
   ```

   Перевірка:

   ```text
   ▶ true flaky 13 150 { calls: 6, hits: 2 } 2
   ```

50. Один з розв'язків:

   ```js
   class TwoQueue {
     constructor(capacity) {
       this.kin = Math.max(1, Math.floor(capacity / 4));
       this.kout = Math.max(1, Math.floor(capacity / 2));
       this.am = new LRUCache(capacity - this.kin);
       this.a1in = new Map();
       this.a1out = new Map();
       this.hits = 0;
       this.misses = 0;
     }

     access(key, load) {
       if (this.am.has(key)) {
         this.hits++;
         return this.am.get(key);
       }
       if (this.a1in.has(key)) {
         this.hits++;
         return this.a1in.get(key);
       }
       this.misses++;
       const value = load(key);
       if (this.a1out.has(key)) {
         this.a1out.delete(key);
         this.am.set(key, value);
         return value;
       }
       this.a1in.set(key, value);
       if (this.a1in.size > this.kin) {
         const old = this.a1in.keys().next().value;
         this.a1in.delete(old);
         this.a1out.set(old, true);
         if (this.a1out.size > this.kout) this.a1out.delete(this.a1out.keys().next().value);
       }
       return value;
     }
   }

   const capacity = 40;
   const workload = [];
   let seed = 12;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   let scanId = 0;
   for (let round = 0; round < 200; round++) {
     for (let i = 0; i < 30; i++) workload.push(`hot${rand(30)}`);
     if (round % 10 === 0) for (let i = 0; i < 100; i++) workload.push(`scan${scanId++}`);
   }
   const lru = new LRUCache(capacity);
   for (const k of workload) lru.get(k) ?? lru.set(k, k);
   const twoQ = new TwoQueue(capacity);
   for (const k of workload) twoQ.access(k, (x) => x);
   const rate = (h, m) => h / (h + m);
   const lruRate = rate(lru.hits, lru.misses);
   const twoQRate = rate(twoQ.hits, twoQ.misses);
   console.log(workload.length, lruRate.toFixed(2), twoQRate.toFixed(2), twoQRate > lruRate);
   ```

   Перевірка:

   ```text
   ▶ 8000 0.67 0.72 true
   ```

51. `▶ 3.50 1.50`

   Чотири відсотки влучань зменшили час більш як удвічі: важить частка **промахів**.

52. `▶ ---+-+- abd`

   Читання лише ставить прапорець — ніяких переставлянь списку. Стрілка дає кожному «другий шанс».

53. Надовго — короткий збій стає довгим. Зовсім ні — під час збою кожен запит б'є по хворому серверу. Беруть короткий строк для помилок.

54. `▶ true true`

   Інакше тисяча ключів, створених разом, разом і промахнеться.

55. Щоб скасувати всі записи одним рухом: збільшили версію — старі ключі ніхто не питає, і їх витіснить політика. Не треба шукати й видаляти.

56. `▶ ∞ ∞ ∞ 2 2 | ∞ 0 ∞ 0`

   Кеш місткістю `k` влучає рівно там, де глибина менша за `k`.

57. `▶ 1`

   Так, із коротким строком: інакше запити на неіснуючі номери щоразу йдуть у базу. Перевіряйте `has`, а не `get(...) !== undefined`.
