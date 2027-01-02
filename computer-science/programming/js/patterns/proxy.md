# Proxy — патерн «замісник»

Ви відкриваєте документ на двісті сторінок, і він з'являється миттєво, хоча зображення ще не завантажено: на їхньому місці — рамки, які знають розмір і підуть по малюнок, коли до них догортають. Рамка поводиться як зображення, але це не воно. Proxy — такий замісник: стоїть замість справжнього об'єкта й вирішує, **чи, коли й як** до нього звернутися.

Пов'язані нотатки: [decorator](decorator.md), [adapter](adapter.md), [flyweight](flyweight.md), [Proxy і Reflect](../common/data-structures/Proxy/Proxy.md) (засіб мови), [[07 Метапрограмування]], [[Патерни — зміст]].

---

## 1. Що таке Proxy

Proxy — структурний патерн: об'єкт із тією самою угодою, що й справжній, який **керує доступом** до нього.

Клієнт не знає, з ким говорить. Це дає замісникові владу: відкласти, заборонити, відповісти самому, передати на інший комп'ютер. За тим, що саме він робить, розрізняють види:

| Вид | Вирішує | Приклад |
|---|---|---|
| віртуальний | **коли** створити | ліниве завантаження |
| захисний | **чи** дозволити | права |
| кешувальний | **чи треба** питати | пам'ять на відповіді |
| віддалений | **де** насправді об'єкт | клієнт RPC |
| розумне посилання | що зробити **при звертанні** | лічильник, блокування |

Слово «Proxy» у JavaScript — ще й засіб мови, `new Proxy(target, handler)`. Він перехоплює операції над об'єктом і тому зручний для цього патерну, але патерн можна написати без нього, а ним — зробити багато іншого. Пастки, інваріанти й `Reflect` розібрано в [окремій нотатці](../common/data-structures/Proxy/Proxy.md); тут — про рішення.

## 2. Proxy чи Decorator?

Обгортка, той самий виклик — на вигляд одне й те саме. Три питання розводять їх.

- **Чи може внутрішній об'єкт узагалі не бути покликаний?** Декоратор додає до відповіді; замісник може відповісти сам або відмовити.
- **Хто знає про внутрішній?** Декораторові його **дають**. Замісник часто сам його створює, тримає й знищує.
- **Навіщо?** Більше вміти — декоратор; менше, пізніше або здалеку — замісник.

Межа розмита (кеш записують в обидва боки), і сперечатися про назву нема сенсу. Назва потрібна, щоб сказати колезі намір.

## 3. Вручну: два класи

```js
class RealUserApi {
  getUser(id) {
    console.log(`  [network] fetching user ${id}`);
    return { id, name: `User ${id}` };
  }
}

class CachingUserApi {
  #target;
  #cache = new Map();

  constructor(target) {
    this.#target = target;
  }

  getUser(id) {
    if (this.#cache.has(id)) {
      console.log(`  [cache] user ${id}`);
      return this.#cache.get(id);
    }
    const user = this.#target.getUser(id);
    this.#cache.set(id, user);
    return user;
  }
}

const api = new CachingUserApi(new RealUserApi());
api.getUser(1);
api.getUser(1);
api.getUser(2);
```

```text
  [network] fetching user 1
  [cache] user 1
  [network] fetching user 2
```

Замісник повторює всю угоду й тримає справжній об'єкт у приватному полі. Для однієї-двох функцій це найясніший варіант: звичайний код, добрі підказки редактора, ніякої магії.

**Кеш** у замісника має ту саму ваду, що й усюди: відповідь старіє. Той, хто **змінює** дані, мусить проходити крізь того самого замісника, інакше він про зміну не дізнається:

```js
const createApi = () => {
  const rows = new Map([[1, "Ann"]]);
  return {
    get: async (id) => rows.get(id),
    rename: async (id, name) => {
      rows.set(id, name);
    },
  };
};
const cached = (api) => {
  const seen = new Map();
  return {
    get(id) {
      if (!seen.has(id)) seen.set(id, api.get(id));
      return seen.get(id);
    },
    async rename(id, name) {
      await api.rename(id, name);
      seen.delete(id);
    },
  };
};
const real = createApi();
const api = cached(real);
await api.get(1);
await api.rename(1, "Anna");
console.log(await api.get(1));
await real.rename(1, "Anastasia");
console.log(await api.get(1), "| really:", await real.get(1));
```

```text
Anna
Anna | really: Anastasia
```

## 4. Віртуальний: створити, коли знадобиться

```js
class HeavyReport {
  constructor() {
    console.log("  [heavy HeavyReport initialization]");
    this.data = [1, 2, 3];
  }
  render() {
    return `Report: ${this.data.join(", ")}`;
  }
}

class LazyReport {
  #real = null;

  render() {

    this.#real ??= new HeavyReport();
    return this.#real.render();
  }
}

const lazy = new LazyReport();
console.log("proxy created");
console.log(lazy.render());
console.log(lazy.render());
```

```text
proxy created
  [heavy HeavyReport initialization]
Report: 1, 2, 3
Report: 1, 2, 3
```

Корисне тоді, коли об'єкт дорогий, а потрібен **не завжди**. Якщо потрібен завжди, лінь лише пересуває витрату в невдале місце: перший користувач почекає замість старту.

Тут є підступність: помилка створення тепер з'являється не на початку, а при першому зверненні, десь далеко. Сервер із лінивим з'єднанням запуститься з неправильним паролем і впаде вночі. Тому налаштування перевіряють відразу, а лінивим лишають саме важке.

Для універсального ледачого об'єкта зручний `new Proxy`:

```js
const lazy = (make) => {
  let real = null;
  const get = () => (real ??= make());
  return new Proxy(
    {},
    {
      get: (_, key) => {
        const v = Reflect.get(get(), key);
        return typeof v === "function" ? v.bind(get()) : v;
      },
      set: (_, key, value) => Reflect.set(get(), key, value),
      has: (_, key) => key in get(),
    },
  );
};
let made = 0;
const report = lazy(() => {
  made++;
  return {
    rows: [1, 2, 3],
    total() {
      return this.rows.reduce((a, b) => a + b);
    },
  };
});
console.log(made);
console.log(report.total(), "rows" in report, made);
console.log(Object.keys(report));
```

```text
0
6 true 1
[]
```

Останній рядок показує ціну неповного замісника: про `ownKeys` забули, і об'єкт «порожній». Удавати справжній об'єкт **повністю** важко; обіцяйте лише те, що зробили.

## 5. Захисний: дозволити чи ні

```js
class Document {
  read() {
    return "secret content";
  }
  delete() {
    return "deleted";
  }
}

class ProtectedDocument {
  #doc;
  #role;

  constructor(doc, role) {
    this.#doc = doc;
    this.#role = role;
  }

  read() {
    return this.#doc.read();
  }

  delete() {
    if (this.#role !== "admin") {
      throw new Error("Access denied: admin role required");
    }
    return this.#doc.delete();
  }
}

const guest = new ProtectedDocument(new Document(), "guest");
const admin = new ProtectedDocument(new Document(), "admin");

console.log(guest.read());
try {
  guest.delete();
} catch (err) {
  console.log(err.message);
}
console.log(admin.delete());
```

```text
secret content
Access denied: admin role required
deleted
```

Перевірка стоїть у єдиному місці, крізь яке йдуть усі. Якщо вона розсипана по кнопках, одну забудуть. Але це має силу лише тоді, коли іншого шляху **справді** немає: передали комусь сам документ — захист обійдено.

Правильний напрям — **видавати кожному лише дозволене**. Замість об'єкта з перевірками — об'єкт, у якому забороненого немає:

```js
const permissions = {
  guest: ["read"],
  editor: ["read", "write"],
  admin: ["read", "write", "remove"],
};
const viewFor = (role, target) =>
  Object.freeze(
    Object.fromEntries(
      (permissions[role] ?? []).map((name) => [name, (...args) => target[name](...args)]),
    ),
  );
const createDocument = (text) => ({
  read: () => text,
  write: (t) => {
    text = t;
  },
  remove: () => {
    text = null;
  },
});
const doc = createDocument("draft");
const guest = viewFor("guest", doc);
const editor = viewFor("editor", doc);
editor.write("final");
console.log(guest.read(), Object.keys(guest), typeof guest.remove);
```

```text
final [ 'read' ] undefined
```

Гостеві нема чого перевіряти: у нього просто немає `write`. Ця ідея зветься **можливостями** (capabilities): посилання і є дозвіл. Підробити його не можна, а відкликати — так:

```js
const { proxy: temp, revoke } = Proxy.revocable({ secret: 1 }, {});
console.log(temp.secret);
revoke();
try {
  temp.secret;
} catch (err) {
  console.log(err.name);
}
```

```text
1
TypeError
```

Передали сторонньому коду відкличне посилання, дочекалися відповіді, відкликали. Якщо він його десь зберіг, воно вже мертве.

І найважливіше про захисних замісників у браузері: вони бережуть від **помилок**, а не від нападника. Код на сторінці в його руках. Справжні права перевіряє сервер.

## 6. Для будь-якого об'єкта

Ручний замісник пишуть на кожну угоду. `new Proxy` дозволяє один на всі:

```js
function withLogging(target, name = "obj") {
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args) => {
        console.log(`  → ${name}.${String(prop)}(${args.join(", ")})`);
        const result = value.apply(obj, args);
        console.log(`  ← ${JSON.stringify(result)}`);
        return result;
      };
    },
  });
}

const calc = withLogging({ add: (a, b) => a + b, mul: (a, b) => a * b }, "calc");
calc.add(2, 3);
calc.mul(4, 5);
```

```text
  → calc.add(2, 3)
  ← 5
  → calc.mul(4, 5)
  ← 20
```

`value.apply(obj, args)` викликає метод на **справжньому** об'єкті. Якби `this` лишився замісником, кожне звертання методу до своїх полів теж пішло б крізь пастку, а приватні поля зламалися б:

```js
class Counter {
  #count = 0;
  increment() {
    return ++this.#count;
  }
}

const brokenProxy = new Proxy(new Counter(), {});
try {
  brokenProxy.increment();
} catch (err) {
  console.log(err.name + ":", err.message.slice(0, 55));

}

const workingProxy = new Proxy(new Counter(), {
  get(target, prop) {
    const value = Reflect.get(target, prop, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
console.log(workingProxy.increment());
```

```text
TypeError: Cannot read private member #count from an object whose 
1
```

Приватне поле — не властивість, а запис «цей об'єкт належить класу». У замісника такого запису немає. З тієї самої причини не працює голий `new Proxy(new Map(), {})`.

`bind` лікує, але має свою ціну: внутрішні виклики йдуть повз замісника (та сама вада, що в [декоратора](decorator.md)), а кожне читання методу створює нову функцію, тож `p.add !== p.add`.

Дві типові форми:

```js
function withValidation(target, rules) {
  return new Proxy(target, {
    set(obj, prop, value) {
      const rule = rules[prop];
      if (rule && !rule(value)) {
        throw new TypeError(`Invalid value for "${String(prop)}": ${value}`);
      }
      return Reflect.set(obj, prop, value);
    },
  });
}

const person = withValidation(
  { name: "Olya", age: 20 },
  { age: (v) => Number.isInteger(v) && v >= 0 && v <= 150 },
);

person.age = 30;
console.log(person.age);
try {
  person.age = -5;
} catch (err) {
  console.log(err.message);
}
```

```text
30
Invalid value for "age": -5
```

Це захищає **місце запису**: помилка вкаже на рядок, де присвоїли погане значення, а не туди, де воно через годину все зламало.

```js
function memoize(fn) {
  const cache = new Map();
  return new Proxy(fn, {
    apply(target, thisArg, args) {
      const key = JSON.stringify(args);
      if (cache.has(key)) return cache.get(key);
      const result = Reflect.apply(target, thisArg, args);
      cache.set(key, result);
      return result;
    },
  });
}

let calls = 0;
const slowSquare = (n) => {
  calls++;
  return n * n;
};

const fastSquare = memoize(slowSquare);
console.log(fastSquare(9), fastSquare(9), fastSquare(9));
console.log("real calls:", calls);
```

```text
81 81 81
real calls: 1
```

## 7. Віддалений: об'єкт не тут

Код `remote.sum(2, 3)` виглядає як виклик методу, а насправді це подорож мережею:

```js
function createRemote(send) {
  return new Proxy(
    {},
    {
      get(_, method) {
        return (...args) => send(String(method), args);
      },
    },
  );
}

const fakeServer = async (method, args) => {
  const handlers = { sum: (a, b) => a + b, greet: (n) => `Hello, ${n}` };
  return handlers[method](...args);
};

const remote = createRemote(fakeServer);
remote.sum(2, 3).then((v) => console.log("remote.sum:", v));
remote.greet("Olya").then((v) => console.log("remote.greet:", v));
```

```text
remote.sum: 5
remote.greet: Hello, Olya
```

Так побудовано tRPC та обгортки над воркерами (Comlink). Зручність справжня, але угода **бреше** у чотирьох місцях, і це давно відома пастка «віддалене, вдягнене як місцеве»:

- виклик триває не наносекунди, а мілісекунди: цикл на сто звернень — секунди;
- він може не вдатися, коли робота **зроблена**, а відповідь загублено;
- аргументи копіюються: зміна об'єкта на тому боці сюди не дійде;
- функцій і класів не передати.

Тому добрий віддалений замісник усе повертає промісами, приймає межу часу й сигнал скасування, а великі дані бере пачкою, а не по одному.

Є й суто технічна пастка: `await` питає в об'єкта метод `then`. Універсальний замісник радо його «має»:

```js
const remote = (send, known) =>
  new Proxy(
    {},
    {
      get: (_, method) => (known.has(method) ? (...args) => send(method, args) : undefined),
    },
  );
const naive = new Proxy(
  {},
  {
    get:
      (_, method) =>
      (...args) =>
        `called ${String(method)} with ${args.length} args`,
  },
);
console.log(naive.then(1, 2));
const api = remote(async (m, a) => `${m}(${a})`, new Set(["sum"]));
const same = await Promise.resolve(api);
console.log(await same.sum(1, 2), api.smu);
```

```text
called then with 2 args
sum(1,2) undefined
```

Повернутий з `async`-функції `naive` завис би назавжди: мова покликала б його `then` і чекала відповіді. Перелік відомих методів заразом ловить друкарські помилки.

## 8. Скільки це коштує

Пастки обходять швидкі шляхи рушія. Порядок величини легко поміряти:

```js
const target = { value: 1 };
const manual = { get value() { return target.value; } };
const proxied = new Proxy(target, { get: (t, k, r) => Reflect.get(t, k, r) });
const read = (o) => { let s = 0; for (let i = 0; i < 3e6; i++) s += o.value; return s; };
const time = (o) => { const t = performance.now(); read(o); return performance.now() - t; };
for (let i = 0; i < 3; i++) [target, manual, proxied].forEach((o) => read(o));
const [direct, viaProxy] = [time(target), time(proxied)];
console.log("a trap is at least 3 times slower than a plain read:", viaProxy / direct > 3);
console.log("but 1000 trapped reads take under 1 ms:", (viaProxy / 3e6) * 1000 < 1);
```

```text
a trap is at least 3 times slower than a plain read: true
but 1000 trapped reads take under 1 ms: true
```

Висновок звичний: на межі (налаштування, виклик сервісу) ціни не помітити, у внутрішньому циклі по мільйону елементів — не ставте.

## 9. Замісники довкола вас

- **Vue 3, MobX**: замісник помічає, хто що **читав**, і при записі перемальовує лише їх.
- **Immer**: замісник збирає зміни «чернетки», не чіпаючи оригіналу ([[02 Незмінні дані й лінзи]]).
- **Тести**: `vi.spyOn` підставляє замісника методу.
- **Мережа**: CDN — кешувальний замісник сервера, nginx — захисний і розподільчий, ServiceWorker — віртуальна мережа в браузері. Ті самі види, інший масштаб.
- **ORM**: `user.orders`, яке при звертанні йде в базу, — віртуальний замісник; саме звідси хвороба «N + 1 запит».

## Ключовий приклад: важкий словник

Перевірка правопису потребує словника на 50 МБ. Більшість користувачів її не вмикає.

```js
let loads = 0;
class Dictionary {
  #words;
  constructor() { loads++; this.#words = new Set(["tea", "cup"]); }
  has(word) { return this.#words.has(word); }
}
```

**Спосіб 1. Завантажити на старті.**

```js
const dictionary = new Dictionary();
const check = (text) => text.split(" ").filter((w) => !dictionary.has(w));
console.log(loads, check("tea cupp"));
```

```text
1 [ 'cupp' ]
```

Платять усі, навіть хто не користується.

**Спосіб 2. Перевірка в кожному місці.**

```js
let dictionary = null;
const check = (text) => {
  dictionary ??= new Dictionary();
  return text.split(" ").filter((w) => !dictionary.has(w));
};
const suggest = (word) => {
  dictionary ??= new Dictionary();
  return dictionary.has(word) ? [] : ["tea"];
};
console.log(loads, check("tea cupp"), suggest("te"), loads);
```

```text
0 [ 'cupp' ] [ 'tea' ] 1
```

Лінь є, але кожен новий користувач словника мусить про неї пам'ятати.

**Спосіб 3. Замісник.**

```js
const lazyDictionary = (load) => { let real; return { has: (word) => (real ??= load()).has(word) }; };
const dictionary = lazyDictionary(() => new Dictionary());
const check = (text, { has }) => text.split(" ").filter((w) => !has(w));
console.log(loads, check("tea cupp", dictionary), check("tea", dictionary), loads);
console.log(check("any words", { has: () => true }));
```

```text
0 [ 'cupp' ] [] 1
[]
```

**Урок:** знання «коли завантажувати» зібрано в замісникові, а решта просто питає `has`. І звичайного об'єкта вистачило: `new Proxy` беруть, коли методів багато або вони заздалегідь невідомі.

## Кілька способів зрозуміти

- **Секретар.** Дзвоните директорові, а відповідає він: щось скаже сам, когось не з'єднає, когось з'єднає пізніше.
- **Чек замість грошей.** Поводиться як гроші, а гроші лежать у банку.
- **Турнікет.** Той самий вхід, але з правилом.
- **Посилання з розумом.** Звичайне посилання каже «де об'єкт», замісник — «що зробити, коли до нього йдуть».

## Передбачте

**1.** Захисний замісник повертає `doc.pages` — справжній масив. Що зможе гість?

*Міркування:* `guest.pages.push(…)`: замісник захистив документ, але віддав нутрощі. Треба віддати копію або обгорнути й їх (це зветься мембраною).

**2.** `const set = new Set([obj]); set.has(new Proxy(obj, {}))`?

*Міркування:* `false`: для мови це два різні об'єкти. У Vue це спливає, коли шукають сирий об'єкт серед реактивних.

**3.** Кешувальний замісник зберіг проміс, який закінчився помилкою. Що отримає наступний запит?

*Міркування:* ту саму помилку, довіку. Невдалі проміси треба прибирати.

```js
const doc = { pages: ["one"] };
const guest = { get pages() { return doc.pages; } };
guest.pages.push("graffiti");
console.log(doc.pages);
console.log(new Set([doc]).has(new Proxy(doc, {})));
```

```text
[ 'one', 'graffiti' ]
false
```

## Типові помилки

- **Правила справи в замісникові**: знижка, що застосовується «сама» при читанні ціни.
- **Кеш без старіння** і без очищення при запису.
- **`this`, що лишився замісником**, і зламані `#поля`.
- **Неповний замісник**: працює `o.x`, а `Object.keys(o)` порожній.
- **Забутий `then`** у замісника з довільними методами.
- **Вважати віддалений виклик місцевим.**
- **Захист на клієнті замість сервера.**

## Шпаргалка

- Той самий виклик; замісник вирішує, чи, коли, де.
- Одна-дві функції — звичайний об'єкт; будь-які — `new Proxy`.
- Методи кличуть на справжньому об'єкті.
- Ліниве: перевірте налаштування одразу, важке — потім.
- Права: краще видати вужчий об'єкт, ніж перевіряти в кожному методі.
- Віддалене: проміси, межа часу, пачки.

## Задачі для закріплення

### Рівень 1. Основи

**1.** До якого виду належить: CDN, `React.lazy`, `Proxy.revocable`, клієнт gRPC?

**2.** Чому замісник повинен мати ту саму угоду?

**3.** Чим `viewFor("guest", doc)` кращий за `if (role !== "admin") throw`?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const p = new Proxy({ a: 1 }, { get: (t, k) => (k in t ? t[k] : `no ${String(k)}`) });
console.log(p.a, p.b, "b" in p, Object.keys(p));
```

**5.** `new Proxy(new Map(), {}).set(1, 2)` падає. Чому, і як виправити?

**6.** Користувач звільнився, а його сесія ще жива. Як захисний замісник може діяти одразу?

### Рівень 3. Написати

**7.** Замісник лише для читання на всю глибину, що не обманює `===` для тих самих вкладених об'єктів.

**8.** Розумне посилання: з'єднання закривається, коли ним перестали користуватися всі, хто брав.

**9.** Клієнт віддаленого сервісу, що збирає виклики однієї миті в один запит.

### Відповіді

1. Кешувальний; віртуальний; захисний; віддалений.

2. Щоб його можна було підставити, нічого не міняючи в клієнтах. Інакше це перехідник.

3. Забороненого просто немає: нема чого забути перевірити, а `Object.keys` показує дозволене, тож інтерфейс може намалювати лише потрібні кнопки.

4. `1 no b false [ 'a' ]`. Перехоплено лише читання; `in` і `Object.keys` кажуть правду.

5. `set` працює з внутрішнім слотом справжньої `Map`, а `this` — замісник без такого слота. У пастці `get` повертати `value.bind(target)`.

6. Питати права **при кожному зверненні**, а не раз при створенні, або відкликати посилання (`revoke`) у мить звільнення.

7. Один із розв'язків:

   ```js
   const readonly = () => {
     const wrappers = new WeakMap();
     const refuse = () => {
       throw new TypeError("read only");
     };
     const wrap = (value) => {
       if (typeof value !== "object" || value === null) return value;
       if (!wrappers.has(value))
         wrappers.set(
           value,
           new Proxy(value, {
             get: (t, k, r) => wrap(Reflect.get(t, k, r)),
             set: refuse,
             deleteProperty: refuse,
             defineProperty: refuse,
           }),
         );
       return wrappers.get(value);
     };
     return wrap;
   };
   const view = readonly()({ user: { name: "Ann", tags: ["a"] } });
   console.log(view.user === view.user, view.user.name);
   for (const attempt of [
     () => {
       view.user.name = "x";
     },
     () => view.user.tags.push("b"),
   ]) {
     try {
       attempt();
     } catch (e) {
       console.log(e.message);
     }
   }
   ```

   ```text
   true Ann
   read only
   read only
   ```

   `WeakMap` пам'ятає обгортки, тож вкладене щоразу те саме, а пам'ять звільняється разом з оригіналом.

8. Один із розв'язків:

   ```js
   const shared = (open) => {
     let users = 0;
     let resource = null;
     return () => {
       resource ??= open();
       users++;
       const mine = resource;
       let released = false;
       return {
         use: (...args) => {
           if (released) throw new Error("already released");
           return mine.query(...args);
         },
         [Symbol.dispose]() {
           if (released) return;
           released = true;
           if (--users === 0) {
             mine.close();
             resource = null;
           }
         },
       };
     };
   };
   const log = [];
   const acquire = shared(() => {
     log.push("open");
     return { query: (q) => `ran ${q}`, close: () => log.push("close") };
   });
   const [a, b] = [acquire(), acquire()];
   console.log(a.use("q1"));
   a[Symbol.dispose]();
   a[Symbol.dispose]();
   console.log(b.use("q2"), log);
   b[Symbol.dispose]();
   console.log(log);
   ```

   ```text
   ran q1
   ran q2 [ 'open' ]
   [ 'open', 'close' ]
   ```

   Подвійне звільнення одним користувачем не повинно закрити чуже: тому прапорець `released` у кожного свій.

9. Один із розв'язків:

   ```js
   const batchingClient = (sendAll, methods) => {
     let queue = null;
     const call = (method, args) =>
       new Promise((resolve, reject) => {
         if (!queue) {
           queue = [];
           queueMicrotask(async () => {
             const batch = queue;
             queue = null;
             try {
               const answers = await sendAll(
                 batch.map(({ method: m, args: a }) => ({ method: m, args: a })),
               );
               batch.forEach((c, i) =>
                 "error" in answers[i]
                   ? c.reject(new Error(answers[i].error))
                   : c.resolve(answers[i].value),
               );
             } catch (e) {
               batch.forEach((c) => c.reject(e));
             }
           });
         }
         queue.push({ method, args, resolve, reject });
       });
     return Object.fromEntries(methods.map((m) => [m, (...args) => call(m, args)]));
   };
   let requests = 0;
   const server = async (calls) => {
     requests++;
     return calls.map(({ method, args }) =>
       method === "sum" ? { value: args[0] + args[1] } : { error: "no access" },
     );
   };
   const api = batchingClient(server, ["sum", "drop"]);
   console.log(
     await Promise.allSettled([api.sum(1, 2), api.drop("users"), api.sum(3, 4)]).then((r) =>
       r.map((x) => x.value ?? x.reason.message),
     ),
     requests,
   );
   ```

   ```text
   [ 3, 'no access', 7 ] 1
   ```

   Помилка одного виклику не зачіпає інших, хоча запит був один.
