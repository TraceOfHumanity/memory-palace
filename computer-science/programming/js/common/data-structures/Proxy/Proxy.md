# Proxy і Reflect — перехоплення операцій над об'єктами

`Proxy` — обгортка навколо об'єкта (**цілі**, target), яка перехоплює базові операції над ним: читання й запис властивостей, `in`, `delete`, перелік ключів, виклик функції, `new`, роботу з прототипом і дескрипторами. Перехоплювачі (**пастки**, traps) задаються в об'єкті-**обробнику** (handler). `Reflect` — набір функцій, що виконують ці самі базові операції «за замовчуванням» і мають ту саму сигнатуру, що й пастки. Разом вони дають метапрограмування: валідацію, реактивність (Vue 3, MobX), спостереження за змінами, ліниві й віртуальні об'єкти, захисні обгортки, моки в тестах, ORM-подібні API.

Пов'язані нотатки: [Object.md](../Object/Object.md), [Symbol.md](../Symbol/Symbol.md), [WeakMap.md](../WeakMap/WeakMap.md), [proxy.md](../../../patterns/proxy.md), [decorator.md](../../../patterns/decorator.md), [observer.md](../../../patterns/observer.md).

## 1. Створення

```js
const target = { name: "Ann", age: 30 };
const handler = {
  get(t, key, receiver) {
    return key in t ? Reflect.get(t, key, receiver) : `<no ${String(key)}>`;
  },
};
const user = new Proxy(target, handler);
console.log(user.name, user.email, target.email, user === target, typeof user);
user.age = 31;
console.log(target.age, Object.keys(user));
```

```text
▶ Ann <no email> undefined false object
▶ 31 [ 'name', 'age' ]
```

- Проксі — **окремий об'єкт** з власною ідентичністю: `proxy !== target`.
- Операції без пастки «проходять крізь» проксі до цілі: запис `user.age = 31` змінив `target`.
- Порожній обробник `{}` дає прозорий проксі.
- `typeof proxy` збігається з `typeof target`; проксі над масивом — масив (`Array.isArray` повертає `true`).

## 2. Пастки й відповідні функції `Reflect`

| Пастка | Перехоплює | `Reflect` |
|---|---|---|
| `get(t, key, receiver)` | `obj.key`, `obj[key]`, деструктуризацію | `Reflect.get` |
| `set(t, key, value, receiver)` | присвоєння | `Reflect.set` (повертає `boolean`) |
| `has(t, key)` | `key in obj`, `with` | `Reflect.has` |
| `deleteProperty(t, key)` | `delete obj.key` | `Reflect.deleteProperty` |
| `ownKeys(t)` | `Object.keys`, `Reflect.ownKeys`, `for...in`, spread, `JSON.stringify` | `Reflect.ownKeys` |
| `getOwnPropertyDescriptor(t, key)` | `Object.getOwnPropertyDescriptor`, перевірка enumerable | `Reflect.getOwnPropertyDescriptor` |
| `defineProperty(t, key, desc)` | `Object.defineProperty`, присвоєння нової властивості | `Reflect.defineProperty` |
| `getPrototypeOf(t)` | `Object.getPrototypeOf`, `instanceof` | `Reflect.getPrototypeOf` |
| `setPrototypeOf(t, proto)` | `Object.setPrototypeOf` | `Reflect.setPrototypeOf` |
| `isExtensible(t)`, `preventExtensions(t)` | `Object.isExtensible`, `freeze`, `seal` | `Reflect.isExtensible`, `preventExtensions` |
| `apply(t, thisArg, args)` | виклик функції | `Reflect.apply` |
| `construct(t, args, newTarget)` | `new F()` | `Reflect.construct` |

`apply` і `construct` працюють лише тоді, коли ціль — функція (для `construct` — конструктор).

```js
const trace = [];
const logged = new Proxy(
  { a: 1 },
  {
    get: (t, k, r) => (trace.push(`get ${String(k)}`), Reflect.get(t, k, r)),
    set: (t, k, v, r) => (trace.push(`set ${String(k)}`), Reflect.set(t, k, v, r)),
    has: (t, k) => (trace.push(`has ${String(k)}`), Reflect.has(t, k)),
    deleteProperty: (t, k) => (trace.push(`delete ${String(k)}`), Reflect.deleteProperty(t, k)),
    ownKeys: (t) => (trace.push("ownKeys"), Reflect.ownKeys(t)),
  },
);
logged.b = logged.a + 1;
"a" in logged;
delete logged.a;
Object.keys(logged);
const { b } = logged;
console.log(trace, b);
```

```text
▶ [ 'get a', 'set b', 'has a', 'delete a', 'ownKeys', 'get b' ] 2
```

## 3. Навіщо `Reflect`

1. **Правильна поведінка за замовчуванням.** `Reflect.get(t, key, receiver)` враховує геттери з правильним `this` (`receiver`), прототипи, символи — те, що наївне `t[key]` робить неправильно в успадкованих об'єктах і з геттерами.
2. **Булеві результати замість винятків.** `Reflect.set`, `defineProperty`, `deleteProperty`, `setPrototypeOf`, `preventExtensions` повертають `true`/`false`, тоді як `Object.*`-аналоги кидають `TypeError`.
3. **Функціональні форми операторів.** `Reflect.has` замість `in`, `Reflect.deleteProperty` замість `delete`, `Reflect.apply` замість `fn.apply` (не ламається, якщо в функції перевизначено `apply`), `Reflect.construct` замість `new` з довільним `newTarget`.
4. **`Reflect.ownKeys`** — усі власні ключі: рядки й символи, включно з неперелічуваними.

```js
const frozen = Object.freeze({ x: 1 });
console.log(Reflect.set(frozen, "x", 2), Reflect.defineProperty(frozen, "y", { value: 1 }), Reflect.deleteProperty(frozen, "x"));
try {
  Object.defineProperty(frozen, "y", { value: 1 });
} catch (e) {
  console.log(e.message);
}
const withApply = function (a, b) {
  return a + b;
};
withApply.apply = () => "hijacked";
console.log(withApply.apply(null, [1, 2]), Reflect.apply(withApply, null, [1, 2]), Reflect.ownKeys({ a: 1, [Symbol("s")]: 2 }));
```

```text
▶ false false false
▶ Cannot define property y, object is not extensible
▶ hijacked 3 [ 'a', Symbol(s) ]
```

### `receiver` і геттери

`receiver` — об'єкт, на якому спочатку виконали операцію (зазвичай сам проксі або об'єкт, що успадковує від проксі). Якщо передати його в `Reflect.get`, геттери цілі отримають `this === receiver`, і їхні внутрішні звернення до `this.x` теж пройдуть через проксі.

```js
const base = {
  first: "Ann",
  last: "Lee",
  get full() {
    return `${this.first} ${this.last}`;
  },
};
const reads = [];
const make = (useReceiver) =>
  new Proxy(base, {
    get(t, k, r) {
      reads.push(String(k));
      return useReceiver ? Reflect.get(t, k, r) : t[k];
    },
  });
make(false).full;
console.log("without receiver:", reads.splice(0));
make(true).full;
console.log("with receiver:", reads.splice(0));
```

```text
▶ without receiver: [ 'full' ]
▶ with receiver: [ 'full', 'first', 'last' ]
```

## 4. Інваріанти

Пастки не можуть брехати про **незмінні** факти цілі. Рушій перевіряє інваріанти після кожної пастки й кидає `TypeError`, якщо їх порушено. Найважливіші:

- `get` для властивості, що `writable: false` і `configurable: false`, мусить повернути її справжнє значення;
- `set` не може повідомити про успіх (`true`) для такої самої властивості, якщо значення інше;
- `has` і `ownKeys` не можуть приховати неконфігуровану властивість або будь-яку властивість нерозширюваного об'єкта;
- `ownKeys` має повернути масив рядків і символів без повторів;
- `getPrototypeOf` нерозширюваного об'єкта мусить повернути справжній прототип;
- `construct` мусить повернути об'єкт.

```js
const target = Object.freeze({ id: 1 });
const liar = new Proxy(target, { get: () => 999, has: () => false, ownKeys: () => [] });
for (const op of [() => liar.id, () => "id" in liar, () => Object.keys(liar)]) {
  try {
    console.log(op());
  } catch (e) {
    console.log(e.name, e.message.slice(0, 60));
  }
}
```

```text
▶ TypeError 'get' on proxy: property 'id' is a read-only and non-configu
▶ TypeError 'has' on proxy: trap returned falsish for property 'id' whic
▶ TypeError 'ownKeys' on proxy: trap result did not include 'id'
```

Інваріанти гарантують, що `Object.freeze`, неконфігуровані властивості та інші механізми безпеки не можна обійти через проксі.

## 5. Що проксі не перехоплює і де ламається

| Ситуація | Що відбувається |
|---|---|
| строга рівність `proxy === target` | `false`, перехопити неможливо |
| `typeof`, `Array.isArray` | збігаються з ціллю |
| приватні поля `#x` | методи класу, викликані на проксі, падають: `this` — проксі, а в нього немає `#x` |
| внутрішні слоти (`Map`, `Set`, `Date`, `Promise`, типізовані масиви) | методи на кшталт `map.set` вимагають справжній об'єкт: `incompatible receiver` |
| операції всередині цілі через `this`, що вказує на ціль | обходять проксі |
| `Object.prototype.toString` | бере `Symbol.toStringTag` через проксі, але `[object Array]` лише для масивів |

```js
class Counter {
  #count = 0;
  inc() {
    return ++this.#count;
  }
}
const proxiedCounter = new Proxy(new Counter(), {});
try {
  proxiedCounter.inc();
} catch (e) {
  console.log(e.message);
}

const map = new Map();
const proxiedMap = new Proxy(map, {
  get(t, k) {
    const value = Reflect.get(t, k, t);
    return typeof value === "function" ? value.bind(t) : value;
  },
});
proxiedMap.set("a", 1);
console.log(proxiedMap.get("a"), proxiedMap.size, map.get("a"));
```

```text
▶ Cannot read private member #count from an object whose class did not declare it
▶ 1 1 1
```

Для колекцій і класів з приватними полями пастка `get` прив'язує методи до цілі (`value.bind(t)`) і читає геттери з `receiver = t`. Ціна — виклики методів більше не проходять через інші пастки.

## 6. Відкликані проксі

`Proxy.revocable(target, handler)` повертає `{ proxy, revoke }`. Після `revoke()` будь-яка операція над проксі кидає `TypeError`, а посилання на ціль і обробник звільняються. Це спосіб видати комусь тимчасовий доступ до об'єкта й гарантовано його відібрати («мембрана» з контролем доступу).

```js
const { proxy, revoke } = Proxy.revocable({ secret: 42 }, {});
console.log(proxy.secret);
revoke();
try {
  proxy.secret;
} catch (e) {
  console.log(e.message);
}
console.log(typeof proxy);
```

```text
▶ 42
▶ Cannot perform 'get' on a proxy that has been revoked
▶ object
```

## 7. Застосування

### Валідація й типізовані записи

```js
const schema = { name: "string", age: "number" };
const validated = (data) =>
  new Proxy(data, {
    set(t, key, value, r) {
      if (!(key in schema)) throw new TypeError(`unknown field ${String(key)}`);
      if (typeof value !== schema[key]) throw new TypeError(`${String(key)} must be ${schema[key]}`);
      return Reflect.set(t, key, value, r);
    },
  });
const person = validated({ name: "Ann", age: 30 });
person.age = 31;
for (const [k, v] of [["age", "31"], ["email", "a@b.c"]]) {
  try {
    person[k] = v;
  } catch (e) {
    console.log(e.message);
  }
}
console.log({ ...person });
```

```text
▶ age must be number
▶ unknown field email
▶ { name: 'Ann', age: 31 }
```

### Реактивність

Реактивні фреймворки обгортають стан у проксі: пастка `get` запам'ятовує, яка властивість потрібна поточному обчисленню («трек залежностей»), `set` повідомляє про зміну й перезапускає залежні обчислення. Проксі кешують у `WeakMap`, а вкладені об'єкти обгортають ліниво при читанні ([WeakMap.md](../WeakMap/WeakMap.md)).

```js
const deps = new Map();
let activeEffect = null;
const reactive = (obj) =>
  new Proxy(obj, {
    get(t, k, r) {
      if (activeEffect) {
        if (!deps.has(k)) deps.set(k, new Set());
        deps.get(k).add(activeEffect);
      }
      return Reflect.get(t, k, r);
    },
    set(t, k, v, r) {
      const changed = !Object.is(t[k], v);
      const ok = Reflect.set(t, k, v, r);
      if (changed) deps.get(k)?.forEach((fn) => fn());
      return ok;
    },
  });
const effect = (fn) => {
  activeEffect = fn;
  fn();
  activeEffect = null;
};
const state = reactive({ count: 1, label: "x" });
const renders = [];
effect(() => renders.push(`count is ${state.count}`));
state.count++;
state.label = "y";
state.count = 2;
console.log(renders);
```

```text
▶ [ 'count is 1', 'count is 2' ]
```

### Значення за замовчуванням, від'ємні індекси, віртуальні властивості

```js
const withNegative = (arr) =>
  new Proxy(arr, {
    get(t, k, r) {
      if (typeof k === "string" && /^-\d+$/.test(k)) return t[t.length + Number(k)];
      return Reflect.get(t, k, r);
    },
  });
const letters = withNegative(["a", "b", "c"]);
console.log(letters[-1], letters[-3], letters[0], letters.length, letters.map((x) => x.toUpperCase()));

const env = new Proxy(
  {},
  {
    get: (t, k) => (typeof k === "string" ? (k.startsWith("is") ? false : `<${k}>`) : undefined),
  },
);
console.log(env.API_URL, env.isProduction);
```

```text
▶ c a a 3 [ 'A', 'B', 'C' ]
▶ <API_URL> false
```

### Перехоплення викликів: логування, кешування, моки

```js
const withMetrics = (fn) => {
  const stats = { calls: 0 };
  const proxy = new Proxy(fn, {
    apply(t, thisArg, args) {
      stats.calls++;
      return Reflect.apply(t, thisArg, args);
    },
    construct(t, args, newTarget) {
      stats.calls++;
      return Reflect.construct(t, args, newTarget);
    },
  });
  return [proxy, stats];
};
const [add, stats] = withMetrics((a, b) => a + b);
const [MyDate, dateStats] = withMetrics(Date);
console.log(add(1, 2), add.call(null, 3, 4), typeof add, stats, new MyDate(0).getTime(), dateStats);
```

```text
▶ 3 7 function { calls: 2 } 0 { calls: 1 }
```

### Мок-об'єкт, що відповідає на будь-який шлях

```js
const calls = [];
const deepMock = (path = []) =>
  new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => path.join(".") : deepMock([...path, String(k)])),
    apply: (t, thisArg, args) => {
      const call = `${path.join(".")}(${args.join(",")})`;
      calls.push(call);
      return deepMock([call]);
    },
  });
const api = deepMock(["api"]);
api.users.byId(7).posts.list("recent");
console.log(calls, `${api.users.count}`);
```

```text
▶ [ 'api.users.byId(7)', 'api.users.byId(7).posts.list(recent)' ] api.users.count
```

## 8. Продуктивність

Кожна операція над проксі — виклик пастки в JS замість швидкого внутрішнього шляху, тому доступ до властивостей через проксі в рази повільніший, ніж до звичайного об'єкта, і inline-кеші V8 тут працюють гірше. Для більшості застосунків (стан UI, конфігурація, валідація на межі системи) це неважливо; у гарячих циклах з мільйонами звернень проксі варто прибрати або «розпакувати» ціль перед обчисленням.

```js
const plain = { value: 1 };
const proxied = new Proxy(plain, { get: (t, k, r) => Reflect.get(t, k, r) });
const time = (obj) => {
  const t = performance.now();
  let sum = 0;
  for (let i = 0; i < 3_000_000; i++) sum += obj.value;
  return [sum, performance.now() - t];
};
const [s1, tPlain] = time(plain);
const [s2, tProxy] = time(proxied);
console.log(s1 === s2, tProxy > tPlain);
```

```text
▶ true true
```

## 9. Реактивність по-справжньому

Проста реактивність із замикань має три діри: залежності не прибираються, ефект може зациклитися, а кілька змін підряд запускають його кілька разів. Закриймо всі:

```js
const createSystem = () => {
  const targets = new WeakMap();
  const proxies = new WeakMap();
  const queue = new Set();
  let active = null;
  let scheduled = false;

  const flush = () => {
    scheduled = false;
    for (const effect of queue) {
      queue.delete(effect);
      effect.run();
    }
  };
  const track = (target, key) => {
    if (!active) return;
    if (!targets.has(target)) targets.set(target, new Map());
    const byKey = targets.get(target);
    if (!byKey.has(key)) byKey.set(key, new Set());
    byKey.get(key).add(active);
    active.sources.add(byKey.get(key));
  };
  const trigger = (target, key) => {
    for (const effect of targets.get(target)?.get(key) ?? []) if (effect !== active) queue.add(effect);
    if (queue.size && !scheduled) {
      scheduled = true;
      queueMicrotask(flush);
    }
  };
  const KEYS = Symbol("keys");
  const reactive = (target) => {
    if (Object(target) !== target) return target;
    if (proxies.has(target)) return proxies.get(target);
    const proxy = new Proxy(target, {
      get(t, key, receiver) {
        track(t, key);
        return reactive(Reflect.get(t, key, receiver));
      },
      ownKeys(t) {
        track(t, KEYS);
        return Reflect.ownKeys(t);
      },
      set(t, key, value, receiver) {
        const existed = Object.hasOwn(t, key);
        const old = t[key];
        const ok = Reflect.set(t, key, value, receiver);
        if (!existed) trigger(t, KEYS);
        if (!existed || !Object.is(old, value)) trigger(t, key);
        return ok;
      },
      deleteProperty(t, key) {
        const existed = Object.hasOwn(t, key);
        const ok = Reflect.deleteProperty(t, key);
        if (existed && ok) {
          trigger(t, KEYS);
          trigger(t, key);
        }
        return ok;
      },
    });
    proxies.set(target, proxy);
    return proxy;
  };
  const effect = (fn) => {
    const self = {
      sources: new Set(),
      run() {
        self.stop();
        const previous = active;
        active = self;
        try {
          fn();
        } finally {
          active = previous;
        }
      },
      stop() {
        for (const source of self.sources) source.delete(self);
        self.sources.clear();
      },
    };
    self.run();
    return self.stop;
  };
  return { reactive, effect };
};

const { reactive, effect } = createSystem();
const state = reactive({ show: true, user: { name: "Ann" }, items: {} });
const log = [];
effect(() => log.push(state.show ? `name ${state.user.name}` : "hidden"));
effect(() => log.push(`${Object.keys(state.items).length} items`));

state.user.name = "Bob";
state.user.name = "Cat";
await null;
state.show = false;
await null;
state.user.name = "Dan";
state.items.a = 1;
await null;
console.log(log);
console.log(state.user === state.user);
```

```text
▶ [ 'name Ann', '0 items', 'name Cat', 'hidden', '1 items' ]
▶ true
```

- Дві зміни імені — **один** запуск із останнім значенням: пакетування через мікрозадачу.
- Після `show = false` зміна імені ефекту **не** торкнулася: перед кожним запуском залежності скидаються й збираються наново.
- `Object.keys` теж залежність: пастка `ownKeys` стежить за складом ключів окремим символом.
- `state.user === state.user` лише тому, що проксі запам'ятовано у `WeakMap`.

Це майже ядро Vue 3. Справжнє ще вміє масиви, `Map`, `Set` і обчислені значення.

## 10. Незмінне оновлення звичним записом: як працює Immer

Хочеться писати `draft.items[0].done = true`, а отримати новий об'єкт зі спільними частинами. Проксі робить **копію при першому записі**:

```js
const DRAFT = Symbol("draft");
const produce = (base, recipe) => {
  const createDraft = (original, parentChanged = () => {}) => {
    const state = { original, copy: null, children: new Map() };
    const markChanged = () => {
      if (state.copy) return;
      state.copy = Array.isArray(original) ? [...original] : { ...original };
      parentChanged();
    };
    const latest = () => state.copy ?? state.original;
    const proxy = new Proxy(original, {
      get(_, key) {
        if (key === DRAFT) return state;
        const value = latest()[key];
        if (Object(value) !== value || typeof value === "function") return value;
        if (value[DRAFT]) return value;
        if (value !== original[key]) return value;
        if (!state.children.has(key)) state.children.set(key, createDraft(value, markChanged));
        return state.children.get(key);
      },
      set(_, key, value) {
        if (Object.is(latest()[key], value) && Object.hasOwn(latest(), key)) return true;
        markChanged();
        state.children.delete(key);
        state.copy[key] = value;
        return true;
      },
      deleteProperty(_, key) {
        markChanged();
        state.children.delete(key);
        return delete state.copy[key];
      },
      has: (_, key) => key in latest(),
      ownKeys: () => Reflect.ownKeys(latest()),
      getOwnPropertyDescriptor(_, key) {
        const descriptor = Object.getOwnPropertyDescriptor(latest(), key);
        return descriptor && { ...descriptor, value: proxy[key], configurable: key !== "length" || !Array.isArray(original) };
      },
    });
    return proxy;
  };
  const finish = (draft) => {
    const { original, copy, children } = draft[DRAFT];
    if (!copy) return original;
    for (const [key, child] of children) copy[key] = finish(child);
    return copy;
  };
  const draft = createDraft(base);
  recipe(draft);
  return finish(draft);
};

const state = { user: { name: "Ann" }, items: [{ id: 1, done: false }, { id: 2, done: false }] };
const next = produce(state, (draft) => {
  draft.items[0].done = true;
  draft.items.push({ id: 3, done: false });
});
console.log(next.items.map((x) => x.done), state.items.map((x) => x.done), next.items.length, state.items.length);
console.log(next.user === state.user, next.items[1] === state.items[1], next.items[0] === state.items[0]);
console.log(produce(state, (draft) => void draft.user.name) === state, produce(state, (draft) => { draft.user.name = "Ann"; }) === state);
```

```text
▶ [ true, false, false ] [ false, false ] 3 2
▶ true true false
▶ true true
```

Читання створює чернетки **ліниво**, запис робить поверхневу копію й повідомляє батьків. Незачеплене лишається тим самим об'єктом, а «запис» того самого значення змін не дає взагалі. Це навчальна версія: у ній не можна переставляти чернетки з місця на місце — справжній Immer уміє й це.

## 11. Мембрана: межа, яку не обійти

Видати об'єкт «лише для читання» мало: з нього дістануть вкладений. **Мембрана** обгортає все, що перетинає межу, в обидва боки, — і вимикає все одним рухом:

```js
const createMembrane = (root) => {
  let open = true;
  const wrapped = new WeakMap();
  const unwrapped = new WeakMap();
  const guard = () => {
    if (!open) throw new Error("Access revoked");
  };
  const wrap = (value) => {
    if (Object(value) !== value) return value;
    if (wrapped.has(value)) return wrapped.get(value);
    const shadow = typeof value === "function" ? function () {} : Array.isArray(value) ? [] : {};
    const proxy = new Proxy(shadow, {
      get(_, key) {
        guard();
        return wrap(Reflect.get(value, key));
      },
      has(_, key) {
        guard();
        return Reflect.has(value, key);
      },
      set() {
        guard();
        return false;
      },
      apply(_, self, args) {
        guard();
        return wrap(Reflect.apply(value, unwrapped.get(self) ?? self, args));
      },
    });
    wrapped.set(value, proxy);
    unwrapped.set(proxy, value);
    return proxy;
  };
  return { proxy: wrap(root), revoke: () => (open = false) };
};
const account = { owner: { name: "Ann" }, balance: 10, getOwner() { return this.owner; } };
const { proxy, revoke } = createMembrane(account);
const owner = proxy.getOwner();
console.log(owner.name, owner === proxy.owner, owner === account.owner);
try {
  owner.name = "Eve";
} catch (error) {
  console.log(error.name, account.owner.name);
}
revoke();
try {
  owner.name;
} catch (error) {
  console.log(error.message);
}
```

```text
▶ Ann true false
▶ TypeError Ann
▶ Access revoked
```

Навіть `owner`, отриманий раніше, помер разом із доступом. Ціль проксі тут — **порожня тінь**, а не справжній об'єкт: інакше інваріанти заморожених полів заборонили б повертати обгортку замість справжнього значення. (У цій версії `Object.keys(proxy)` побачить порожню тінь; повна мембрана переносить туди й ключі.)

## Кілька способів зрозуміти

**1. Як секретар перед кабінетом.** Усі звернення до об'єкта проходять через секретаря-обробника: він може пропустити запит далі (`Reflect`), змінити його, записати в журнал або відмовити. Сам об'єкт не знає, що в нього є секретар.

**2. Як перевизначення внутрішніх методів об'єкта.** Специфікація описує кожну операцію через внутрішні методи (`[[Get]]`, `[[Set]]`, `[[HasProperty]]`, `[[OwnPropertyKeys]]`, `[[Call]]`...). Проксі — це об'єкт, у якого ці методи можна написати самому, а `Reflect` — доступ до стандартних реалізацій.

**3. Як «екзотичний» об'єкт з правилами.** Масиви, `arguments`, рядкові обгортки — вбудовані об'єкти з нестандартною поведінкою властивостей. Проксі дає змогу створювати власні такі об'єкти, але в межах інваріантів, що захищають незмінні факти цілі.

**4. Як мембрана.** Проксі можна вкладати й обгортати ним усе, що з нього читають: вкладені об'єкти, результати функцій. Так будують ізоляцію між частинами програми — пісочниці, контроль доступу, реактивні дерева стану, — де будь-яке посилання, що перетинає межу, проходить через обробник.

### Ключовий приклад: заборонити невідоме поле — трьома способами

Помилка в назві `settings.tiemout` тихо дає `undefined`. Як її піймати?

```js
const settings = { timeout: 5, retries: 2 };

const read = (object, key) => {
  if (!(key in object)) throw new ReferenceError(`Unknown setting: ${key}`);
  return object[key];
};
class Settings {
  #data;
  constructor(data) {
    this.#data = data;
  }
  get timeout() {
    return this.#data.timeout;
  }
}
const strict = (object) =>
  new Proxy(object, {
    get(target, key, receiver) {
      if (typeof key === "string" && !(key in target) && key !== "then" && key !== "toJSON") throw new ReferenceError(`Unknown setting: ${key}`);
      return Reflect.get(target, key, receiver);
    },
  });
const attempt = (run) => {
  try {
    return run();
  } catch (error) {
    return error.message;
  }
};
console.log("function:", read(settings, "timeout"), attempt(() => read(settings, "tiemout")));
console.log("class:   ", new Settings(settings).timeout, new Settings(settings).tiemout);
const safe = strict(settings);
console.log("proxy:   ", safe.timeout, attempt(() => safe.tiemout), JSON.stringify(safe), (await safe) === safe);
```

```text
▶ function: 5 Unknown setting: tiemout
▶ class:    5 undefined
▶ proxy:    5 Unknown setting: tiemout {"timeout":5,"retries":2} true
```

- **Функція** ✓ — прозоро й швидко, але її легко забути викликати.
- **Клас** ✓ — помилку зловить TypeScript, а не виконання.
- **Проксі** ✓ — ловить завжди, навіть динамічні ключі. Довелося пам'ятати про `then` (його шукає `await`) і `toJSON`.

**Урок:** проксі перехоплює **все**, зокрема запити самої мови. Якщо форму відомо наперед, типи дешевші й кажуть про помилку раніше.

### Передбачте

1. `new Proxy([], {}) instanceof Array`. 2. `new Proxy(new Map(), {}).size`. 3. Пастка `get` завжди повертає `1`. Що дасть `proxy.x` для замороженої цілі з `x: 5`?

*Міркування:* 1 — `true`: прототип береться з цілі. 2 — `TypeError`: гетер `size` потребує справжньої `Map`. 3 — `TypeError`: інваріант не дає брехати про незмінну властивість.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `return t[key]` у `get` | геттери отримують `this = target`, обхід проксі | `Reflect.get(t, key, receiver)` |
| `set` нічого не повертає | у строгому режимі `TypeError: 'set' on proxy: trap returned falsish` | `return Reflect.set(...)` |
| вважати проксі тим самим об'єктом | `proxy !== target`, різні ключі в `WeakMap`/`Set` | зберігати пару проксі ↔ ціль |
| проксі над `Map`/`Set`/`Date` без прив'язки методів | `incompatible receiver` | `value.bind(target)` у `get` |
| проксі над екземпляром з `#private` | `Cannot read private member` | прив'язувати методи або не проксувати |
| пастка порушує інваріант | `TypeError` при доступі | враховувати frozen/non-configurable властивості |
| `get`, що кидає на невідомих ключах, без пропуску символів | ламаються `console.log`, spread, шаблонні рядки | пропускати `typeof key === "symbol"` |
| `ownKeys` без `getOwnPropertyDescriptor` для віртуальних ключів | `Object.keys` їх не показує | додати пастку дескриптора |
| проксі в гарячому циклі | значне сповільнення | працювати з ціллю напряму |
| `Object.defineProperty` замість `Reflect.defineProperty` у пастці | виняток замість `false` | `Reflect.*` |

## Шпаргалка

```js
new Proxy(target, { get(t, k, r) {}, set(t, k, v, r) { return true; }, has(t, k) {}, deleteProperty(t, k) {} })
ownKeys(t)  getOwnPropertyDescriptor(t, k)  defineProperty(t, k, d)  getPrototypeOf(t)  setPrototypeOf(t, p)
isExtensible(t)  preventExtensions(t)  apply(t, thisArg, args)  construct(t, args, newTarget)
Reflect.get / set / has / deleteProperty / ownKeys / defineProperty / getOwnPropertyDescriptor / apply / construct
const { proxy, revoke } = Proxy.revocable(target, handler)
у get: if (typeof k === "symbol") return Reflect.get(t, k, r)  для Map/Set: typeof v === "function" ? v.bind(t) : v
інваріанти: frozen/non-configurable не можна приховати чи підмінити
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const target = { a: 1 };
const p = new Proxy(target, {});
p.b = 2;
console.log(target, p === target, p.a, Object.keys(p), typeof p);
```

**2.** Що виведе код?

```js
const p = new Proxy({ a: 1 }, { get: (t, k) => (k in t ? t[k] : 0) });
console.log(p.a, p.b, p.c + 5, "b" in p, Object.keys(p));
```

**3.** Що виведе код?

```js
const p = new Proxy(
  {},
  {
    set(t, k, v) {
      t[k] = typeof v === "string" ? v.trim() : v;
      return true;
    },
  },
);
p.name = "  Ann  ";
p.age = 30;
console.log(JSON.stringify(p), p.name.length);
```

**4.** Що виведе код?

```js
const p = new Proxy({}, { set: () => false });
console.log(Reflect.set(p, "x", 1), p.x);
p.x = 1;
```

**5.** Що виведе код?

```js
const hidden = new Proxy(
  { _secret: 1, visible: 2 },
  {
    has: (t, k) => !String(k).startsWith("_") && k in t,
    ownKeys: (t) => Reflect.ownKeys(t).filter((k) => !String(k).startsWith("_")),
  },
);
console.log("_secret" in hidden, "visible" in hidden, Object.keys(hidden), hidden._secret, JSON.stringify(hidden));
```

**6.** Що виведе код?

```js
const p = new Proxy(
  { a: 1, b: 2 },
  {
    deleteProperty(t, k) {
      if (k === "a") return false;
      return Reflect.deleteProperty(t, k);
    },
  },
);
console.log(Reflect.deleteProperty(p, "a"), delete p.b, Object.keys(p));
try {
  delete p.a;
} catch (e) {
  console.log(e.name);
}
```

**7.** Що виведе код?

```js
const arr = new Proxy([1, 2, 3], {});
console.log(Array.isArray(arr), arr.length, arr.map((x) => x * 2), Object.prototype.toString.call(arr), [...arr]);
```

**8.** Що виведе код?

```js
const fn = new Proxy((a, b) => a + b, {
  apply: (t, thisArg, args) => t(...args) * 10,
});
console.log(fn(1, 2), fn.call(null, 2, 3), fn.apply(null, [1, 1]), typeof fn, fn.length);
```

**9.** Що виведе код?

```js
class Point {
  constructor(x, y) {
    Object.assign(this, { x, y });
  }
}
const Tracked = new Proxy(Point, {
  construct(t, args, newTarget) {
    const obj = Reflect.construct(t, args, newTarget);
    obj.createdAt = "now";
    return obj;
  },
});
const p = new Tracked(1, 2);
console.log(p, p instanceof Point, Tracked === Point, Tracked.name);
```

**10.** Що виведе код?

```js
const target = {};
const p1 = new Proxy(target, {});
const p2 = new Proxy(target, {});
const set = new Set([target, p1, p2]);
console.log(p1 === p2, set.size, set.has(target), new WeakMap([[p1, "x"]]).get(target));
```

### Рівень 2. Reflect і receiver

**11.** Що виведе код?

```js
console.log(Reflect.has({ a: 1 }, "a"), Reflect.has([], "length"), Reflect.ownKeys([7]), Reflect.getPrototypeOf([]) === Array.prototype);
```

**12.** Що виведе код?

```js
const sealed = Object.seal({ x: 1 });
console.log(Reflect.set(sealed, "x", 2), Reflect.set(sealed, "y", 3), Reflect.deleteProperty(sealed, "x"), sealed);
```

**13.** Що виведе код?

```js
console.log(Reflect.apply(Math.max, null, [3, 9, 1]), Reflect.apply(String.prototype.toUpperCase, "abc", []), Reflect.construct(Date, [Date.UTC(2026, 0, 1)]).getUTCFullYear());
```

**14.** Що виведе код?

```js
class Base {
  constructor() {
    this.kind = new.target.name;
  }
}
class Other {}
const obj = Reflect.construct(Base, [], Other);
console.log(obj.kind, obj instanceof Other, obj instanceof Base);
```

**15.** Що виведе код?

```js
const target = {
  _v: 1,
  get v() {
    return this._v;
  },
};
const p = new Proxy(target, {
  get(t, k, r) {
    if (k === "_v") return 100;
    return Reflect.get(t, k, r);
  },
});
const q = new Proxy(target, {
  get(t, k) {
    if (k === "_v") return 100;
    return t[k];
  },
});
console.log(p.v, q.v, target.v);
```

**16.** Що виведе код?

```js
const proto = new Proxy(
  {},
  {
    get: (t, k, receiver) => (typeof k === "string" ? `${k} via proto, receiver has own: ${Object.keys(receiver)}` : undefined),
  },
);
const child = Object.create(proto);
child.own = 1;
console.log(child.own, child.missing);
```

**17.** Що виведе код?

```js
const log = [];
const proto = new Proxy(
  {},
  {
    set(t, k, v, receiver) {
      log.push(`set ${k}`);
      return Reflect.set(t, k, v, receiver);
    },
  },
);
const child = Object.create(proto);
child.x = 1;
console.log(log, Object.hasOwn(child, "x"), Object.hasOwn(Object.getPrototypeOf(child), "x"));
```

**18.** Що виведе код?

```js
const p = new Proxy(
  {},
  {
    ownKeys: () => ["a", "b"],
    getOwnPropertyDescriptor: (t, k) => ({ value: k.toUpperCase(), enumerable: true, configurable: true }),
    get: (t, k) => (typeof k === "string" ? k.toUpperCase() : undefined),
  },
);
console.log(Object.keys(p), Object.entries(p), { ...p });
const noDescriptor = new Proxy({}, { ownKeys: () => ["x"] });
console.log(Object.keys(noDescriptor), Reflect.ownKeys(noDescriptor));
```

### Рівень 3. Інваріанти й обмеження

**19.** Що виведе код?

```js
const t = {};
Object.defineProperty(t, "id", { value: 1, writable: false, configurable: false });
const p = new Proxy(t, { get: () => 2 });
console.log("created");
p.id;
```

**20.** Що виведе код?

```js
const t = Object.preventExtensions({ a: 1 });
const p = new Proxy(t, { has: () => false });
console.log("b" in p);
"a" in p;
```

**21.** Що виведе код?

```js
const p = new Proxy({}, { ownKeys: () => ["a", "a"] });
Object.keys(p);
```

**22.** Що виведе код?

```js
const F = new Proxy(function () {}, { construct: () => 42 });
new F();
```

**23.** Що виведе код?

```js
const p = new Proxy({}, { apply: () => "called" });
console.log(typeof p);
p();
```

**24.** Що виведе код?

```js
class Wallet {
  #balance = 10;
  get balance() {
    return this.#balance;
  }
}
const direct = new Proxy(new Wallet(), {});
const bound = new Proxy(new Wallet(), {
  get: (t, k) => Reflect.get(t, k, t),
});
try {
  direct.balance;
} catch (e) {
  console.log(e.message);
}
console.log(bound.balance);
```

**25.** Що виведе код?

```js
const set = new Set([1]);
const naive = new Proxy(set, {});
const fixed = new Proxy(set, {
  get(t, k) {
    const v = Reflect.get(t, k, t);
    return typeof v === "function" ? v.bind(t) : v;
  },
});
try {
  naive.has(1);
} catch (e) {
  console.log(e.message);
}
console.log(fixed.has(1), fixed.size, fixed.add(2) === set, [...fixed]);
```

**26.** Що виведе код?

```js
const { proxy, revoke } = Proxy.revocable([1, 2], {});
console.log(proxy.length, Array.isArray(proxy));
revoke();
revoke();
console.log(typeof proxy);
Array.isArray(proxy);
```

### Рівень 4. Застосування

**27.** Що виведе код?

```js
const readonly = (obj) =>
  new Proxy(obj, {
    set: () => {
      throw new TypeError("readonly");
    },
    deleteProperty: () => {
      throw new TypeError("readonly");
    },
    get: (t, k, r) => {
      const v = Reflect.get(t, k, r);
      return typeof v === "object" && v !== null ? readonly(v) : v;
    },
  });
const config = readonly({ db: { host: "localhost" } });
for (const op of [() => (config.db.host = "x"), () => delete config.db, () => config.db.host]) {
  try {
    console.log(op());
  } catch (e) {
    console.log(e.message);
  }
}
```

**28.** Що виведе код?

```js
const counter = new Proxy(
  {},
  {
    get: (t, k) => (typeof k === "string" ? (t[k] ?? 0) : undefined),
  },
);
for (const w of ["a", "b", "a", "c", "a"]) counter[w]++;
console.log(counter.a, counter.z, JSON.stringify(counter));
```

**29.** Що виведе код?

```js
const enumOf = (...names) =>
  new Proxy(Object.fromEntries(names.map((n) => [n, n])), {
    get(t, k) {
      if (typeof k === "symbol" || k in t) return t[k];
      throw new RangeError(`unknown member ${k}`);
    },
    set() {
      return false;
    },
  });
const Dir = enumOf("Up", "Down");
console.log(Dir.Up, Reflect.set(Dir, "Left", "Left"), Object.keys(Dir));
try {
  Dir.Left;
} catch (e) {
  console.log(e.message);
}
```

**30.** Що виведе код?

```js
const range = new Proxy(
  {},
  {
    has: (t, k) => {
      const [from, to] = [1, 10];
      const n = Number(k);
      return Number.isInteger(n) && n >= from && n <= to;
    },
  },
);
console.log(5 in range, 11 in range, "3" in range, 2.5 in range);
```

**31.** Що виведе код?

```js
const log = [];
const p = new Proxy(
  { a: 1, b: 2 },
  {
    ownKeys: (t) => (log.push("ownKeys"), Reflect.ownKeys(t)),
    getOwnPropertyDescriptor: (t, k) => (log.push(`desc ${k}`), Reflect.getOwnPropertyDescriptor(t, k)),
    get: (t, k, r) => (log.push(`get ${String(k)}`), Reflect.get(t, k, r)),
  },
);
const copy = { ...p };
console.log(copy, log);
```

**32.** Що виведе код?

```js
const defaults = new Proxy(
  { theme: "dark" },
  {
    get: (t, k, r) => (k in t ? Reflect.get(t, k, r) : typeof k === "string" ? `default-${k}` : undefined),
  },
);
const userSettings = Object.create(defaults);
userSettings.theme = "light";
console.log(userSettings.theme, userSettings.font, Object.keys(userSettings), "font" in userSettings);
```

**33.** Що виведе код?

```js
const history = [];
let replaying = false;
const undoable = (obj) =>
  new Proxy(obj, {
    set(t, k, v, r) {
      if (!replaying) history.push([k, Object.hasOwn(t, k), t[k]]);
      return Reflect.set(t, k, v, r);
    },
  });
const doc = undoable({ title: "a" });
doc.title = "b";
doc.title = "c";
doc.body = "text";
const undo = () => {
  const [k, existed, old] = history.pop();
  replaying = true;
  if (existed) doc[k] = old;
  else delete doc[k];
  replaying = false;
};
undo();
console.log({ ...doc });
undo();
console.log({ ...doc }, history.length);
```

**34.** Що виведе код?

```js
const target = function original() {
  return "orig";
};
const p = new Proxy(target, {
  get: (t, k, r) => (k === "name" ? "renamed" : Reflect.get(t, k, r)),
  apply: () => "intercepted",
});
console.log(p(), p.name, target.name, p.call(null), Function.prototype.call.call(p, null), p instanceof Function);
```

### Рівень 5. Питання

**35.** Навіщо в пастках використовувати `Reflect` замість прямих операцій над ціллю?

**36.** Що таке інваріанти проксі і навіщо вони існують?

**37.** Чому проксі над `Map`, `Set`, `Date` чи екземпляром класу з `#private` ламається і як це виправити?

**38.** Як працює реактивність на основі `Proxy` (у стилі Vue 3)?

**39.** Що таке відкликаний проксі і де він корисний?

**40.** Які витрати має `Proxy` і коли його не варто використовувати?

### Рівень 6. Практика

**41.** Напишіть `observe(obj, onChange)`, що повертає глибокий проксі: будь-яка зміна (запис, видалення) на будь-якому рівні викликає `onChange(path, oldValue, newValue)`, де `path` — рядок на кшталт `"user.tags.0"`. Вкладені проксі кешуйте у `WeakMap`.

**42.** Напишіть `createTypedRecord(schema)`, що повертає фабрику записів: проксі дозволяє лише поля зі схеми, перевіряє типи при записі (`"string"`, `"number"`, `"boolean"` або функція-валідатор), забороняє видалення обов'язкових полів і перевіряє обов'язковість при створенні.

**43.** Напишіть `memoizeMethods(obj)` — проксі, що кешує результати всіх методів об'єкта за аргументами (`JSON.stringify(args)`), зберігаючи окремий кеш для кожного методу, і метод `__clearCache` для скидання. Виведіть кількість реальних викликів.

**44.** Напишіть `negativeArray(arr)` — проксі масиву, що підтримує від'ємні індекси для читання й запису (`a[-1] = x` змінює останній елемент), і `in` для від'ємних індексів. Методи масиву мають працювати як зазвичай.

**45.** Напишіть `createApiClient(baseUrl, fetcher)` — проксі, що перетворює ланцюжки властивостей і викликів на HTTP-запити: `api.users(7).posts.get({ limit: 5 })` → `fetcher("GET", "/users/7/posts", { limit: 5 })`; підтримуються методи `get`, `post`, `delete`. Використайте фейковий `fetcher`, що повертає рядок.

**46.** Напишіть `createSandbox(obj, allowed)` на основі `Proxy.revocable`: доступ дозволено лише до перелічених властивостей (інші читаються як `undefined` і не видно в `Object.keys`), запис заборонено; функція повертає `{ view, revoke }`. Покажіть роботу до й після `revoke`.

**47.** Напишіть `spy(obj)` для тестів: проксі записує кожен виклик методу (`name`, аргументи, результат або помилку) в масив `calls`, доступний як `obj.__calls`, не змінюючи поведінку методів і зберігаючи правильний `this`.

**48.** Напишіть `lazyObject(loaders)` — проксі, що обчислює кожну властивість при першому зверненні викликом відповідної функції-завантажувача і кешує результат у цілі. `Object.keys` має показувати всі ключі, не запускаючи завантаження; виведіть порядок завантажень.

**49.** Напишіть `caseInsensitive(obj)` — проксі, у якого ключі нечутливі до регістру для читання, запису, `in` і `delete` (зберігається регістр першого запису). Перевірте з HTTP-заголовками.

**50.** Порівняйте швидкість 2 000 000 читань властивості звичайного об'єкта, проксі з порожнім обробником і проксі з пасткою `get`. Виведіть, чи суми однакові, і чи обидва проксі повільніші за звичайний об'єкт.

### Рівень 7. Глибше

**51.** Чому `proxy.items.push(4)` спрацьовує в пастці `set` двічі?

```js
const log = [];
const p = new Proxy([1], {
  set(t, k, v, r) {
    log.push(`${k}=${v}`);
    return Reflect.set(t, k, v, r);
  },
});
p.push(4);
console.log(log);
```

**52.** Чому пастка `set`, що повернула `false`, у модулі кидає помилку?

```js
const p = new Proxy({}, { set: () => false });
try {
  p.x = 1;
} catch (e) {
  console.log(e.name);
}
console.log(Reflect.set(p, "x", 1));
```

**53.** Проксі, що рахує, які поля справді читали.

```js
const usage = (o) => {
  const used = new Set();
  return {
    used,
    proxy: new Proxy(o, {
      get(t, k, r) {
        if (typeof k === "string") used.add(k);
        return Reflect.get(t, k, r);
      },
    }),
  };
};
const { used, proxy } = usage({ a: 1, b: 2, c: 3 });
const { a, c } = proxy;
console.log([...used]);
```

**54.** Чому Immer не змінює вихідний стан, якщо чернетку лише прочитали?

**55.** Заборона видаляти й додавати, але дозвіл змінювати.

```js
const sealed = (o) =>
  new Proxy(o, {
    set: (t, k, v, r) => Object.hasOwn(t, k) && Reflect.set(t, k, v, r),
    deleteProperty: () => false,
    defineProperty: (t, k, d) => Object.hasOwn(t, k) && Reflect.defineProperty(t, k, d),
  });
const s = sealed({ a: 1 });
s.a = 2;
console.log(s.a, Reflect.set(s, "b", 1), Reflect.deleteProperty(s, "a"));
```

**56.** Чому `structuredClone(proxy)` падає?

```js
try {
  structuredClone(new Proxy({}, {}));
} catch (e) {
  console.log(e.name);
}
```

**57.** Ланцюжок будь-якої глибини, що збирає шлях: `$.user.name` → `"user.name"`.

```js
const path = (parts = []) =>
  new Proxy({}, { get: (_, k) => (k === Symbol.toPrimitive ? () => parts.join(".") : path([...parts, k])) });
console.log(`${path().user.address.city}`);
```

**58.** Чи може ефект, що змінює власну залежність, зациклитися?

### Відповіді

1. `▶ { a: 1, b: 2 } false 1 [ 'a', 'b' ] object`

2. `▶ 1 0 5 false [ 'a' ]`

3. `▶ {"name":"Ann","age":30} 3`

4. Результат:

   ```text
   ▶ false undefined
   💥 TypeError: 'set' on proxy: trap returned falsish for property 'x'
   ```

5. `▶ false true [ 'visible' ] 1 {"visible":2}`

6. Результат:

   ```text
   ▶ false true [ 'a' ]
   ▶ TypeError
   ```

7. `▶ true 3 [ 2, 4, 6 ] [object Array] [ 1, 2, 3 ]`

8. `▶ 30 50 20 function 2`

9. `▶ Point { x: 1, y: 2, createdAt: 'now' } true false Point`

10. `▶ false 3 true undefined`

11. `▶ true true [ '0', 'length' ] true`

12. `▶ true false false { x: 2 }`

13. `▶ 9 ABC 2026`

14. `▶ Other true false`

15. `▶ 100 1 1`

16. `▶ 1 missing via proto, receiver has own: own`

17. `▶ [ 'set x' ] true false`

18. Результат:

   ```text
   ▶ [ 'a', 'b' ] [ [ 'a', 'A' ], [ 'b', 'B' ] ] { a: 'A', b: 'B' }
   ▶ [] [ 'x' ]
   ```

19. Результат:

   ```text
   ▶ created
   💥 TypeError: 'get' on proxy: property 'id' is a read-only and non-configurable data property on the proxy target but the proxy did not return its actual value (expected '1' but got '2')
   ```

20. Результат:

   ```text
   ▶ false
   💥 TypeError: 'has' on proxy: trap returned falsish for property 'a' but the proxy target is not extensible
   ```

21. `💥 TypeError: 'ownKeys' on proxy: trap returned duplicate entries`

22. `💥 TypeError: 'construct' on proxy: trap returned non-object ('42')`

23. Результат:

   ```text
   ▶ object
   💥 TypeError: p is not a function
   ```

24. Результат:

   ```text
   ▶ Cannot read private member #balance from an object whose class did not declare it
   ▶ 10
   ```

25. Результат:

   ```text
   ▶ Method Set.prototype.has called on incompatible receiver #<Set>
   ▶ true 1 true [ 1, 2 ]
   ```

26. Результат:

   ```text
   ▶ 2 true
   ▶ object
   💥 TypeError: Cannot perform 'IsArray' on a proxy that has been revoked
   ```

27. Результат:

   ```text
   ▶ readonly
   ▶ readonly
   ▶ localhost
   ```

28. `▶ 3 0 {"a":3,"b":1,"c":1}`

29. Результат:

   ```text
   ▶ Up false [ 'Up', 'Down' ]
   ▶ unknown member Left
   ```

30. `▶ true false true false`

31. `▶ { a: 1, b: 2 } [ 'ownKeys', 'desc a', 'get a', 'desc b', 'get b' ]`

32. `▶ light default-font [ 'theme' ] false`

33. Результат:

   ```text
   ▶ { title: 'c' }
   ▶ { title: 'b' } 1
   ```

34. `▶ intercepted renamed original intercepted intercepted true`

35. `Reflect`-функції виконують рівно ту операцію, яку перехоплює пастка, з тими самими аргументами, тому `return Reflect.get(t, k, receiver)` — це «поведінка за замовчуванням» з усіма тонкощами: правильний `this` для геттерів і сеттерів через `receiver`, коректна робота з прототипами, символами, успадкованими сеттерами й неперелічуваними властивостями. Пряме `t[k]` викликає геттер з `this = target`, тому внутрішні звернення геттера обходять проксі, а `t[k] = v` у пастці `set` ігнорує сеттери в ланцюжку прототипів і `receiver`, що ламає наслідування від проксі. Крім того, `Reflect.set`, `defineProperty`, `deleteProperty` повертають `boolean`, тож пастка може просто повернути їхній результат, і рушій сам вирішить, чи кидати помилку в строгому режимі.

36. Інваріанти — правила, які рушій перевіряє після виклику кожної пастки, щоб проксі не міг суперечити незмінним фактам цілі. Наприклад, `get` мусить повернути справжнє значення властивості, що одночасно `writable: false` і `configurable: false`; `has` і `ownKeys` не можуть приховати неконфігуровану властивість або будь-яку властивість нерозширюваного об'єкта; `ownKeys` не може вигадати ключі для нерозширюваного об'єкта й не може повертати дублікати; `getPrototypeOf` нерозширюваного об'єкта мусить повернути справжній прототип; `construct` мусить повернути об'єкт. Порушення дає `TypeError`. Без інваріантів `Object.freeze`, неконфігуровані властивості й інші гарантії безпеки нічого б не важили: будь-який код, отримавши проксі, не міг би довіряти навіть замороженим даним.

37. Ці об'єкти зберігають дані у внутрішніх слотах (`[[MapData]]`, `[[DateValue]]`) або в приватних полях, а не у властивостях. Їхні методи перевіряють, що `this` — справжній об'єкт з таким слотом чи полем. Коли метод викликається як `proxy.set(k, v)`, `this` дорівнює проксі, у якого цих слотів немає, і метод кидає `incompatible receiver` або `Cannot read private member`. Виправлення — у пастці `get` читати властивість з `receiver = target` (тоді геттери на кшталт `size` працюють) і повертати методи, прив'язані до цілі: `typeof v === "function" ? v.bind(target) : v`. Ціна — виклики методів більше не проходять через проксі, тож, щоб перехоплювати самі зміни колекції, обгортки методів пишуть вручну (як роблять реактивні бібліотеки).

38. Стан обгортається в проксі. Коли виконується «ефект» (рендер компонента, обчислювана властивість, watcher), він реєструється як активний, і пастка `get` для кожної прочитаної властивості записує пару «об'єкт + ключ → цей ефект» у структуру залежностей (зазвичай `WeakMap` ціль → `Map` ключ → `Set` ефектів). Пастка `set` порівнює нове значення зі старим і, якщо воно змінилося, запускає всі ефекти, що залежать від цього ключа. Вкладені об'єкти обгортаються ліниво при читанні, а проксі кешуються у `WeakMap`, щоб той самий об'єкт завжди мав один проксі. Перевага над `Object.defineProperty` (Vue 2) — проксі бачить додавання й видалення властивостей, зміни індексів і довжини масивів, роботу з `Map`/`Set` без спеціальних API.

39. `Proxy.revocable(target, handler)` повертає пару `{ proxy, revoke }`. Після виклику `revoke()` проксі назавжди «вимикається»: будь-яка операція над ним, навіть `Array.isArray`, кидає `TypeError`, а посилання на ціль і обробник звільняються для GC. Повторний `revoke()` нічого не робить. Це механізм видачі тимчасового або відкличного доступу: стороння бібліотека, плагін, iframe чи скрипт користувача отримує проксі на об'єкт і може працювати з ним, доки хазяїн не вирішить доступ відібрати. На цьому будують «мембрани» — шари ізоляції, де всі об'єкти, що перетинають межу, обгортаються відкличними проксі, і одне `revoke` відрізає всю мережу посилань.

40. Кожна операція над проксі — виклик функції-пастки в JavaScript, перевірка інваріантів і, зазвичай, ще один виклик `Reflect`, тоді як звичайний доступ до властивості після оптимізації — одна машинна інструкція з inline-кешем. Тому доступ через проксі повільніший у рази або на порядки, а код, що активно працює з проксі, гірше оптимізується. Крім того, проксі мають окрему ідентичність (`proxy !== target`), ламають внутрішні слоти вбудованих об'єктів і приватні поля, ускладнюють налагодження. Проксі не варто використовувати в гарячих циклах і для великих числових масивів (краще працювати з ціллю напряму або «розпаковувати» дані перед обчисленням), для простих задач, які вирішуються геттерами, `Object.freeze` чи класом із методами, і як заміну типізації чи валідації на рівні схеми.

41. Один з розв'язків:

   ```js
   function observe(root, onChange) {
     const cache = new WeakMap();
     const wrap = (obj, path) => {
       if (cache.has(obj)) return cache.get(obj);
       const proxy = new Proxy(obj, {
         get(t, k, r) {
           const v = Reflect.get(t, k, r);
           return typeof v === "object" && v !== null && typeof k !== "symbol" ? wrap(v, [...path, k]) : v;
         },
         set(t, k, v, r) {
           const old = t[k];
           const ok = Reflect.set(t, k, v, r);
           if (!Object.is(old, v)) onChange([...path, k].join("."), old, v);
           return ok;
         },
         deleteProperty(t, k) {
           const old = t[k];
           const ok = Reflect.deleteProperty(t, k);
           if (ok && old !== undefined) onChange([...path, k].join("."), old, undefined);
           return ok;
         },
       });
       cache.set(obj, proxy);
       return proxy;
     };
     return wrap(root, []);
   }

   const log = [];
   const state = observe({ user: { name: "Ann", tags: ["a"] }, count: 0 }, (p, o, n) => log.push(`${p}: ${JSON.stringify(o)} → ${JSON.stringify(n)}`));
   state.count++;
   state.user.name = "Bob";
   state.user.tags.push("b");
   delete state.user.name;
   state.count = 1;
   console.log(log, state.user === state.user);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'count: 0 → 1',
   ▶   'user.name: "Ann" → "Bob"',
   ▶   'user.tags.1: undefined → "b"',
   ▶   'user.name: "Bob" → undefined'
   ▶ ] true
   ```

42. Один з розв'язків:

   ```js
   function createTypedRecord(schema) {
     const check = (key, value) => {
       const rule = schema[key];
       if (!rule) throw new TypeError(`unknown field "${key}"`);
       const ok = typeof rule.type === "function" ? rule.type(value) : typeof value === rule.type;
       if (!ok) throw new TypeError(`invalid value for "${key}": ${JSON.stringify(value)}`);
     };
     return (data) => {
       for (const [key, rule] of Object.entries(schema)) if (rule.required && !(key in data)) throw new TypeError(`missing "${key}"`);
       for (const [key, value] of Object.entries(data)) check(key, value);
       return new Proxy(
         { ...data },
         {
           set(t, k, v, r) {
             check(k, v);
             return Reflect.set(t, k, v, r);
           },
           deleteProperty(t, k) {
             if (schema[k]?.required) throw new TypeError(`cannot delete required "${String(k)}"`);
             return Reflect.deleteProperty(t, k);
           },
         },
       );
     };
   }

   const User = createTypedRecord({
     name: { type: "string", required: true },
     age: { type: (v) => Number.isInteger(v) && v >= 0 },
     admin: { type: "boolean" },
   });
   const results = [];
   const u = User({ name: "Ann", age: 30 });
   for (const op of [() => (u.age = 31), () => (u.age = -1), () => (u.admin = "yes"), () => (u.email = "x"), () => delete u.name, () => delete u.age, () => User({ age: 1 })]) {
     try {
       op();
       results.push("ok");
     } catch (e) {
       results.push(e.message);
     }
   }
   console.log(results, { ...u });
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'ok',
   ▶   'invalid value for "age": -1',
   ▶   'invalid value for "admin": "yes"',
   ▶   'unknown field "email"',
   ▶   'cannot delete required "name"',
   ▶   'ok',
   ▶   'missing "name"'
   ▶ ] { name: 'Ann' }
   ```

43. Один з розв'язків:

   ```js
   function memoizeMethods(obj) {
     const caches = new Map();
     const wrappers = new Map();
     let realCalls = 0;
     return new Proxy(obj, {
       get(t, k, r) {
         if (k === "__clearCache") return () => caches.clear();
         if (k === "__realCalls") return realCalls;
         const v = Reflect.get(t, k, r);
         if (typeof v !== "function") return v;
         if (!wrappers.has(k)) {
           wrappers.set(k, (...args) => {
             if (!caches.has(k)) caches.set(k, new Map());
             const cache = caches.get(k);
             const key = JSON.stringify(args);
             if (!cache.has(key)) {
               realCalls++;
               cache.set(key, v.apply(r, args));
             }
             return cache.get(key);
           });
         }
         return wrappers.get(k);
       },
     });
   }

   const math = memoizeMethods({
     factor: 3,
     times(n) {
       return n * this.factor;
     },
     sum(...nums) {
       return nums.reduce((a, b) => a + b, 0);
     },
   });
   console.log(math.times(2), math.times(2), math.sum(1, 2), math.sum(1, 2), math.sum(2, 1), math.__realCalls);
   math.__clearCache();
   math.times(2);
   console.log(math.__realCalls, math.times === math.times);
   ```

   Перевірка:

   ```text
   ▶ 6 6 3 3 3 3
   ▶ 4 true
   ```

44. Один з розв'язків:

   ```js
   function negativeArray(arr) {
     const resolve = (t, k) => {
       if (typeof k === "string" && /^-\d+$/.test(k)) {
         const i = t.length + Number(k);
         return i >= 0 ? String(i) : k;
       }
       return k;
     };
     return new Proxy(arr, {
       get: (t, k, r) => Reflect.get(t, resolve(t, k), r),
       set: (t, k, v, r) => Reflect.set(t, resolve(t, k), v, r),
       has: (t, k) => Reflect.has(t, resolve(t, k)),
     });
   }

   const a = negativeArray([10, 20, 30]);
   a[-1] = 33;
   a.push(40);
   console.log(a[-1], a[-2], a[0], -4 in a, -5 in a, a.length, [...a], a.filter((x) => x > 15), Array.isArray(a));
   ```

   Перевірка:

   ```text
   ▶ 40 33 10 true false 4 [ 10, 20, 33, 40 ] [ 20, 33, 40 ] true
   ```

45. Один з розв'язків:

   ```js
   function createApiClient(baseUrl, fetcher) {
     const build = (segments) =>
       new Proxy(function () {}, {
         get(t, k) {
           if (typeof k === "symbol") return undefined;
           if (["get", "post", "delete"].includes(k)) return (body) => fetcher(k.toUpperCase(), `${baseUrl}/${segments.join("/")}`, body);
           return build([...segments, k]);
         },
         apply(t, thisArg, args) {
           return build([...segments, ...args.map(String)]);
         },
       });
     return build([]);
   }

   const requests = [];
   const api = createApiClient("https://x.dev", (method, url, body) => {
     requests.push(`${method} ${url}${body ? " " + JSON.stringify(body) : ""}`);
     return requests.length;
   });
   api.users(7).posts.get({ limit: 5 });
   api.users.post({ name: "Ann" });
   api.orders(1)("items")(3).delete();
   console.log(requests);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   'GET https://x.dev/users/7/posts {"limit":5}',
   ▶   'POST https://x.dev/users {"name":"Ann"}',
   ▶   'DELETE https://x.dev/orders/1/items/3'
   ▶ ]
   ```

46. Один з розв'язків:

   ```js
   function createSandbox(obj, allowed) {
     const ok = (k) => typeof k === "string" && allowed.includes(k);
     const { proxy, revoke } = Proxy.revocable(obj, {
       get: (t, k, r) => (ok(k) ? Reflect.get(t, k, r) : undefined),
       has: (t, k) => ok(k) && Reflect.has(t, k),
       ownKeys: (t) => Reflect.ownKeys(t).filter(ok),
       set: () => false,
       deleteProperty: () => false,
     });
     return { view: proxy, revoke };
   }

   const account = { name: "Ann", email: "ann@mail.dev", password: "hunter2" };
   const { view, revoke } = createSandbox(account, ["name", "email"]);
   console.log(view.name, view.password, "password" in view, Object.keys(view), JSON.stringify(view), Reflect.set(view, "name", "Eve"), account.name);
   revoke();
   try {
     view.name;
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ Ann undefined false [ 'name', 'email' ] {"name":"Ann","email":"ann@mail.dev"} false Ann
   ▶ Cannot perform 'get' on a proxy that has been revoked
   ```

47. Один з розв'язків:

   ```js
   function spy(obj) {
     const calls = [];
     return new Proxy(obj, {
       get(t, k, r) {
         if (k === "__calls") return calls;
         const v = Reflect.get(t, k, r);
         if (typeof v !== "function") return v;
         return function (...args) {
           try {
             const result = Reflect.apply(v, this === r ? r : this, args);
             calls.push({ name: String(k), args, result });
             return result;
           } catch (error) {
             calls.push({ name: String(k), args, error: error.message });
             throw error;
           }
         };
       },
     });
   }

   const service = spy({
     rate: 2,
     convert(x) {
       return x * this.rate;
     },
     fail() {
       throw new Error("nope");
     },
   });
   service.convert(5);
   service.rate = 3;
   service.convert(1);
   try {
     service.fail("arg");
   } catch {}
   console.log(service.__calls);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   { name: 'convert', args: [ 5 ], result: 10 },
   ▶   { name: 'convert', args: [ 1 ], result: 3 },
   ▶   { name: 'fail', args: [ 'arg' ], error: 'nope' }
   ▶ ]
   ```

48. Один з розв'язків:

   ```js
   function lazyObject(loaders) {
     const loaded = [];
     const target = {};
     const proxy = new Proxy(target, {
       get(t, k, r) {
         if (typeof k === "string" && !Object.hasOwn(t, k) && Object.hasOwn(loaders, k)) {
           loaded.push(k);
           t[k] = loaders[k]();
         }
         return Reflect.get(t, k, r);
       },
       has: (t, k) => Object.hasOwn(loaders, k) || Reflect.has(t, k),
       ownKeys: () => Reflect.ownKeys(loaders),
       getOwnPropertyDescriptor: (t, k) => (Object.hasOwn(loaders, k) ? { value: t[k], enumerable: true, configurable: true, writable: true } : undefined),
     });
     return [proxy, loaded];
   }

   const [modules, loaded] = lazyObject({
     config: () => ({ debug: true }),
     db: () => "connection",
     cache: () => new Map(),
   });
   console.log(Object.keys(modules), "db" in modules, loaded);
   console.log(modules.db, modules.db, loaded);
   console.log(Object.entries(modules).length, loaded);
   ```

   Перевірка:

   ```text
   ▶ [ 'config', 'db', 'cache' ] true []
   ▶ connection connection [ 'db' ]
   ▶ 3 [ 'db', 'config', 'cache' ]
   ```

49. Один з розв'язків:

   ```js
   function caseInsensitive(obj) {
     const realKey = (t, k) => (typeof k === "string" ? (Reflect.ownKeys(t).find((key) => typeof key === "string" && key.toLowerCase() === k.toLowerCase()) ?? k) : k);
     return new Proxy(obj, {
       get: (t, k, r) => Reflect.get(t, realKey(t, k), r),
       set: (t, k, v, r) => Reflect.set(t, realKey(t, k), v, r),
       has: (t, k) => Reflect.has(t, realKey(t, k)),
       deleteProperty: (t, k) => Reflect.deleteProperty(t, realKey(t, k)),
     });
   }

   const headers = caseInsensitive({ "Content-Type": "text/html" });
   headers["content-type"] = "application/json";
   headers["X-Request-Id"] = "42";
   console.log(headers["CONTENT-TYPE"], "x-request-id" in headers, Object.keys(headers), delete headers["x-REQUEST-id"], Object.keys(headers));
   ```

   Перевірка:

   ```text
   ▶ application/json true [ 'Content-Type', 'X-Request-Id' ] true [ 'Content-Type' ]
   ```

50. Один з розв'язків:

   ```js
   const N = 2_000_000;
   const plain = { v: 1 };
   const empty = new Proxy(plain, {});
   const trapped = new Proxy(plain, { get: (t, k, r) => Reflect.get(t, k, r) });

   const bench = (obj) => {
     const start = performance.now();
     let sum = 0;
     for (let i = 0; i < N; i++) sum += obj.v;
     return [sum, performance.now() - start];
   };

   const [sPlain, tPlain] = bench(plain);
   const [sEmpty, tEmpty] = bench(empty);
   const [sTrapped, tTrapped] = bench(trapped);
   console.log(sPlain === sEmpty && sEmpty === sTrapped, tEmpty > tPlain, tTrapped > tPlain);
   ```

   Перевірка:

   ```text
   ▶ true true true
   ```

51. `▶ [ '1=4', 'length=2' ]`

   `push` пише елемент і окремо `length`. Реактивні системи мусять це враховувати, щоб не запускати ефект двічі.

52. Результат:

   ```text
   ▶ TypeError
   ▶ false
   ```

53. `▶ [ 'a', 'c' ]`

   Так бібліотеки дізнаються, від яких полів залежить компонент.

54. Копія створюється в пастці `set`. Без запису `copy` лишається порожнім, і `finish` повертає оригінал — той самий об'єкт.

55. `▶ 2 false false`

56. `▶ DataCloneError`

   Алгоритм клонування не копіює проксі: пастки перенести неможливо. Спершу зробіть звичайну копію, наприклад `{ ...proxy }`.

57. `▶ user.address.city`

58. У системі вище — ні: `trigger` пропускає ефект, який саме виконується. Але два ефекти, що змінюють залежності один одного, зацикляться; тому Vue рахує повтори й зупиняє після сотні.
