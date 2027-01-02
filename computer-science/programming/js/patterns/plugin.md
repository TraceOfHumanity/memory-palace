# Plugin — патерн «місця, куди можна вставити своє»

Редактор коду не знає мови Rust, збирач не знає Sass, а магазин не знає правил доставки у вашому місті. Проте все це в них працює, і додали це не автори. Plugin — спосіб побудувати програму так, щоб її розширювали **сторонні люди, після випуску, не правлячи її коду**.

Пов'язані нотатки: [template method](template-method.md), [observer](observer.md), [chain of responsibility](chain-of-responsibility.md), [dependency injection](dependency-injection.md), [[02-open-closed]], [[11 Плагіни й сервер розробки]], [modules](../common/modules.md), [[Патерни — зміст]].

---

## 1. Що таке Plugin

Plugin — архітектурний патерн: маленьке **ядро** має означені **точки розширення**, а можливості додають окремі частини, про які ядро нічого не знає.

Від [strategy](strategy.md) це відрізняється тим, **хто й коли** вибирає. Стратегію обирає програміст із відомого переліку. Плагін пише невідома людина, а вмикає — користувач. Звідси всі особливості: чужому коду не можна довіряти порядок, помилки, доступ і сумісність, і про все це має подбати ядро.

Якщо ядро зовсім мале, а навіть основні можливості зроблено плагінами, кажуть про **мікроядро**. Так побудовані VS Code, ESLint, Rollup, Fastify.

## 2. Найменше ядро

Плагін — функція, яка отримує **вузький інструмент** і реєструє через нього своє:

```js
const createEditor = () => {
  const commands = new Map();
  const api = {
    addCommand: (name, run) => {
      if (commands.has(name)) throw new Error(`command "${name}" already exists`);
      commands.set(name, run);
    },
  };
  return {
    use(plugin, options) {
      plugin(api, options);
      return this;
    },
    run(name, text) {
      const c = commands.get(name);
      if (!c) throw new Error(`no command "${name}"`);
      return c(text);
    },
    commands: () => [...commands.keys()],
  };
};
const upper = (api) => api.addCommand("upper", (t) => t.toUpperCase());
const wrap = (api, { left, right }) => api.addCommand("wrap", (t) => left + t + right);
const editor = createEditor().use(upper).use(wrap, { left: "«", right: "»" });
console.log(editor.commands(), editor.run("wrap", editor.run("upper", "tea")));
```

```text
[ 'upper', 'wrap' ] «TEA»
```

Плагін не отримує редактора. Він отримує `api` — рівно те, що йому дозволено. Ця відмінність вирішує майбутнє проєкту: усе, до чого плагін **може** дотягнутися, хтось використає, і змінити це потім не вдасться. jQuery дав плагінам увесь `$.fn`, webpack — внутрішні об'єкти збирача, і обидва роками не могли змінити нутрощів.

## 3. Види точок розширення

Точки звуть **гачками** (hooks), і поводяться вони по-різному. Відмінність у тому, що роблять із відповідями:

| Гачок | Відповіді | Приклад |
|---|---|---|
| сповіщення | відкидають | «файл збережено» |
| перетворення | передають наступному | «текст перед показом» |
| перший, хто знає | спиняються на першій | «де лежить модуль?» |
| збирання | складають разом | «пункти меню» |
| обгортка | кожен вирішує, чи кликати далі | «обробка запиту» |

```js
const createHooks = (kinds) => {
  const taps = new Map(Object.keys(kinds).map((name) => [name, []]));
  const runners = {
    notify: (fs, value) => {
      for (const f of fs) f(value);
    },
    transform: (fs, value, ...rest) => fs.reduce((v, f) => f(v, ...rest) ?? v, value),
    first: (fs, ...args) => {
      for (const f of fs) {
        const r = f(...args);
        if (r != null) return r;
      }
      return null;
    },
    collect: (fs, ...args) => fs.flatMap((f) => f(...args) ?? []),
  };
  const known = (name) => {
    if (!taps.has(name))
      throw new Error(`unknown hook "${name}", expected one of: ${[...taps.keys()].join(", ")}`);
    return taps.get(name);
  };
  return {
    tap(name, f) {
      const list = known(name);
      list.push(f);
      return () => {
        const i = list.indexOf(f);
        if (i >= 0) list.splice(i, 1);
      };
    },
    call: (name, ...args) => runners[kinds[name]]([...known(name)], ...args),
  };
};
```

```js
const hooks = createHooks({
  saved: "notify",
  render: "transform",
  resolve: "first",
  menu: "collect",
});
hooks.tap("render", (t) => t.replaceAll(":)", "🙂"));
hooks.tap("render", (t) => `<p>${t}</p>`);
hooks.tap("resolve", (id) => (id.startsWith("@/") ? id.replace("@/", "/src/") : null));
hooks.tap("resolve", (id) => `/node_modules/${id}`);
hooks.tap("menu", () => ["Export"]);
hooks.tap("menu", () => ["Print", "Share"]);
console.log(
  hooks.call("render", "hi :)"),
  hooks.call("resolve", "@/app.js"),
  hooks.call("resolve", "react"),
  hooks.call("menu"),
);
try {
  hooks.tap("rendr", () => {});
} catch (e) {
  console.log(e.message);
}
```

```text
<p>hi 🙂</p> /src/app.js /node_modules/react [ 'Export', 'Print', 'Share' ]
unknown hook "rendr", expected one of: saved, render, resolve, menu
```

Три рішення варті уваги. Вид гачка записано **в ядрі**, бо це угода: плагін мусить знати, чи його відповідь піде далі. `?? v` пробачає забутий `return` у перетворенні. А невідома назва — помилка відразу: мовчазне «ніхто не слухає» коштує плагіну годин пошуку.

## 4. Порядок

Перетворення «сховати паролі» має йти після «розгорнути змінні». Автори цих плагінів не знайомі. Порядок підключення — найпростіша відповідь, але вона перекладає знання на користувача. Кращі дві: групи (`pre`, звичайні, `post`) або явні залежності.

```js
const order = (plugins) => {
  const byName = new Map(plugins.map((p) => [p.name, p]));
  const result = [];
  const state = new Map();
  const visit = (p, path) => {
    if (state.get(p.name) === "done") return;
    if (state.get(p.name) === "open") throw new Error(`cycle: ${[...path, p.name].join(" → ")}`);
    state.set(p.name, "open");
    for (const need of p.after ?? []) {
      if (byName.has(need)) visit(byName.get(need), [...path, p.name]);
      else if (!p.optional?.includes(need)) throw new Error(`"${p.name}" needs "${need}"`);
    }
    state.set(p.name, "done");
    result.push(p.name);
  };
  plugins.forEach((p) => visit(p, []));
  return result;
};
console.log(
  order([
    { name: "hide-secrets", after: ["expand-vars"] },
    { name: "minify", after: ["hide-secrets"] },
    { name: "expand-vars" },
  ]),
);
for (const bad of [
  [{ name: "a", after: ["b"] }],
  [
    { name: "a", after: ["b"] },
    { name: "b", after: ["a"] },
  ],
]) {
  try {
    order(bad);
  } catch (e) {
    console.log(e.message);
  }
}
```

```text
[ 'expand-vars', 'hide-secrets', 'minify' ]
"a" needs "b"
cycle: a → b → a
```

Це топологічне сортування. Плагін каже, **після кого** він, а не «я сьомий». Числа пріоритету спершу зручні, а потім починаються перегони: 10, 100, 9999.

## 5. Життя плагіна

Плагін вмикають, вимикають і оновлюють під час роботи. Отже, все, що він зробив, треба вміти **скасувати**. Покладатися на його акуратність не варто — ядро може саме записувати, що зареєстровано:

```js
const createHost = (kinds) => {
  const hooks = createHooks(kinds);
  const active = new Map();
  return {
    call: hooks.call,
    enable(plugin) {
      if (active.has(plugin.name)) throw new Error(`"${plugin.name}" is already on`);
      const undo = [];
      const api = {
        tap: (name, f) => undo.push(hooks.tap(name, f)),
        onDispose: (f) => undo.push(f),
      };
      const cleanup = () => {
        while (undo.length) undo.pop()();
      };
      try {
        plugin.setup(api);
      } catch (e) {
        cleanup();
        throw new Error(`plugin "${plugin.name}" failed to start`, { cause: e });
      }
      active.set(plugin.name, cleanup);
    },
    disable(name) {
      active.get(name)?.();
      return active.delete(name);
    },
  };
};
const host = createHost({ menu: "collect" });
host.enable({
  name: "print",
  setup(api) {
    api.tap("menu", () => ["Print"]);
    api.onDispose(() => console.log("printer released"));
  },
});
try {
  host.enable({
    name: "broken",
    setup(api) {
      api.tap("menu", () => ["Ghost"]);
      throw new Error("no license");
    },
  });
} catch (e) {
  console.log(e.message, "←", e.cause.message);
}
console.log(host.call("menu"));
host.disable("print");
console.log(host.call("menu"));
```

```text
plugin "broken" failed to start ← no license
[ 'Print' ]
printer released
[]
```

Плагін `broken` встиг зареєструвати пункт меню, перш ніж упав. Ядро прибрало й це: напівживих плагінів не буває. Прибирають у зворотному порядку, бо пізніше могло спиратися на раніше.

## 6. Помилка плагіна — чия вона?

Користувач бачить, що «редактор зламався», і винним вважає редактор. Тому ядро мусить підписати кожну помилку іменем і вирішити, що далі.

```js
const guard = (limit = 3) => {
  const failures = new Map();
  return (plugin, f, fallback) => (...args) => {
    if ((failures.get(plugin) ?? 0) >= limit) return fallback(...args);
    try {
      return f(...args);
    } catch (e) {
      const n = (failures.get(plugin) ?? 0) + 1;
      failures.set(plugin, n);
      console.log(`[${plugin}] ${e.message}${n === limit ? " — switched off" : ""}`);
      return fallback(...args);
    }
  };
};
const protect = guard(2);
const render = protect("emoji", () => { throw new Error("bad table"); }, (t) => t);
console.log([render("a"), render("b"), render("c")]);
```

```text
[emoji] bad table
[emoji] bad table — switched off
[ 'a', 'b', 'c' ]
```

Чи можна продовжувати — залежить від гачка. Не намалювався смайлик — обійдемося. Упала перевірка прав — треба **спинити** дію, а не пропустити її. Отже, запасна дія — частина означення гачка.

Ще одна відмінність чужого коду: він може просто не відповісти. Асинхронним гачкам дають межу часу. Від нескінченного циклу в тому самому потоці не рятує ніщо, крім окремого потоку чи процесу.

## 7. Чи можна довіряти

Звичайний плагін у JavaScript — код у **тому самому** середовищі: він читає файли, змінні, мережу. Вузький `api` береже від помилок, а не від умислу: плагін і без нього може зробити `import "node:fs"`. Вибір такий:

| Де працює | Ізоляція | Ціна |
|---|---|---|
| той самий модуль | ніякої | нуль |
| воркер або процес | падіння, зависання | копіювання даних, усе асинхронне |
| `iframe` іншого походження | DOM, сховище, мережа сайту | складний зв'язок |
| WebAssembly | бачить лише передане | окрема мова й збирання |

`node:vm` у цей перелік не потрапив навмисно: його документація прямо каже, що це не засіб безпеки. VS Code тримає розширення в окремому процесі — передусім щоб вони не гальмували вікно, — а Figma виконує плагіни в ізольованому середовищі. Там, де ізоляції немає, лишаються огляд коду, підписи й довіра до автора: [[09 Залежності, секрети й чужий код]].

## 8. Сумісність

Після випуску угода перестає бути вашою. Від неї залежать люди, яких ви не знаєте.

- **Плагін називає версію**, з якою працює, і ядро перевіряє її при вмиканні, а не падає посередині.
- **Додавати** можна: нові гачки, нові необов'язкові поля.
- **Прибирати** — через стан «застаріле» з попередженням і заміною.
- **Передавати об'єктом**: `render({ text, user })` дозволить додати поле. Позиційні аргументи — ні.
- **Не віддавати нутрощів**: копія, замороження, вужчий об'єкт.

```js
const hostVersion = "2.3.0";
const parse = (v) => v.split(".").map(Number);
const supports = (range) => {
  const [M, m] = parse(hostVersion);
  const [needM, needM2 = 0] = parse(range.replace("^", ""));
  return M === needM && m >= needM2;
};
const accept = (p) =>
  supports(p.engine) ? "ok" : `"${p.name}" needs ${p.engine}, this is ${hostVersion}`;
console.log(
  [
    { name: "a", engine: "^2.1" },
    { name: "b", engine: "^2.9" },
    { name: "c", engine: "^1.0" },
  ].map(accept),
);
```

```text
[
  'ok',
  '"b" needs ^2.9, this is 2.3.0',
  '"c" needs ^1.0, this is 2.3.0'
]
```

Найкраща перевірка угоди — написати кілька **власних** можливостей плагінами. Якщо вам самим бракує гачка й ви лізете в нутрощі, інші бракуватимуть його теж.

## 9. Коли не треба

Плагіни — зобов'язання на роки: документація, сумісність, підтримка чужих помилок. Якщо розширювати збирається лише ваша команда, досить модулів і [стратегій](strategy.md). Починайте з внутрішнього реєстру, а відкривайте його, коли з'явиться **третій** сторонній охочий.

## Ключовий приклад: експорт звіту

Формати: CSV, JSON, а клієнт хоче ще свій.

**Спосіб 1. `switch`.**

```js
const exportReport = (rows, format) => {
  switch (format) {
    case "json": return JSON.stringify(rows);
    case "csv": return rows.map((r) => Object.values(r).join(",")).join("\n");
    default: throw new Error(`unknown format ${format}`);
  }
};
console.log(exportReport([{ a: 1, b: 2 }], "csv"));
```

```text
1,2
```

Кожен новий формат — ваша робота й ваш випуск.

**Спосіб 2. Реєстр.**

```js
const formats = new Map([
  ["json", (rows) => JSON.stringify(rows)],
  ["csv", (rows) => rows.map((r) => Object.values(r).join(",")).join("\n")],
]);
const exportReport = (rows, format) => {
  const f = formats.get(format);
  if (!f) throw new Error(`unknown format "${format}", have: ${[...formats.keys()]}`);
  return f(rows);
};
formats.set("lines", (rows) => rows.map((r) => JSON.stringify(r)).join("\n"));
console.log(exportReport([{ a: 1 }, { a: 2 }], "lines"));
```

```text
{"a":1}
{"a":2}
```

Розширюється, але будь-хто може замінити `json` мовчки, і ніхто не знає, хто саме.

**Спосіб 3. Плагіни.**

```js
const createExporter = () => {
  const formats = new Map();
  return {
    use({ name, setup }) {
      setup({
        addFormat(id, { extension, write }) {
          if (formats.has(id))
            throw new Error(
              `"${name}" cannot replace format "${id}" from "${formats.get(id).owner}"`,
            );
          formats.set(id, { extension, write, owner: name });
        },
      });
      return this;
    },
    list: () => [...formats].map(([id, f]) => `${id} (*.${f.extension}) by ${f.owner}`),
    run(id, rows) {
      const f = formats.get(id);
      try {
        return f.write(structuredClone(rows));
      } catch (e) {
        throw new Error(`format "${id}" from "${f.owner}" failed`, { cause: e });
      }
    },
  };
};
const core = {
  name: "core",
  setup: (api) => api.addFormat("json", { extension: "json", write: JSON.stringify }),
};
const acme = {
  name: "acme",
  setup: (api) =>
    api.addFormat("total", {
      extension: "txt",
      write: (rows) => String(rows.reduce((s, r) => s + r.sum, 0)),
    }),
};
const exporter = createExporter().use(core).use(acme);
console.log(exporter.list(), exporter.run("total", [{ sum: 2 }, { sum: 3 }]));
try {
  exporter.use({ name: "rogue", setup: core.setup });
} catch (e) {
  console.log(e.message);
}
```

```text
[ 'json (*.json) by core', 'total (*.txt) by acme' ] 5
"rogue" cannot replace format "json" from "core"
```

**Урок:** від реєстру до плагінів веде не механізм (це та сама `Map`), а **відповідальність**: хто власник, що при конфлікті, хто винен у помилці, що можна чіпати. Якщо ці питання ще не постали, вистачить реєстру.

## Кілька способів зрозуміти

- **Розетки в стіні.** Будинок не знає, що ввімкнуть; він обіцяє форму й напругу.
- **Конструктор із пазами.** Паз — угода, деталь — будь-яка.
- **[Template method](template-method.md) для незнайомців.** Кроки порожні, заповнюють їх сторонні.
- **Операційна система.** Ядро мале, решта — програми з обмеженим доступом.

## Передбачте

**1.** Два плагіни перетворення: «обгорнути в `<b>`» і «екранувати HTML». Який порядок безпечний?

*Міркування:* спершу екранувати. Навпаки — теги `<b>` стануть видимим текстом. А якщо екранування взагалі залежить від того, чи ввімкнули плагін, воно не мало бути плагіном.

**2.** Плагін зберіг переданий `rows` і змінив його за хвилину. Чи це видно ядру?

*Міркування:* так, якщо передали сам масив. Тому вище стоїть `structuredClone`.

**3.** Гачок «перший, хто знає», і два плагіни відповідають на те саме. Хто переможе?

*Міркування:* раніше підключений. Це варто показати: додайте режим, що називає власника відповіді.

```js
const escape = (t) => t.replaceAll("<", "&lt;");
const bold = (t) => `<b>${t}</b>`;
console.log(bold(escape("a<b")), escape(bold("a<b")));
```

```text
<b>a&lt;b</b> &lt;b>a&lt;b&lt;/b>
```

## Типові помилки

- **Передати плагіну все ядро.**
- **Неназваний винуватець** у помилці.
- **Вимкнути неможливо**: сліди лишилися.
- **Гачків забагато й наперед**: кожен — обіцянка. Додавайте, коли є хто просить.
- **Надія на вузький `api` як на захист.**
- **Числа пріоритету** замість «після кого».

## Шпаргалка

- Ядро мале; плагін отримує вузький `api`, а не ядро.
- Вид гачка: сповістити, перетворити, перший, зібрати, обгорнути.
- Порядок — через залежності, коло й нестача — помилка.
- Ядро записує все зареєстроване й прибирає саме.
- Помилку підписують, запасну дію визначає гачок.
- Ізоляцію дає інший процес, воркер, `iframe`, WebAssembly.
- Перевіряйте угоду власними плагінами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим плагін відрізняється від стратегії?

**2.** Якого виду гачки: «перед відправленням форми — можна скасувати», «які є мови?», «сторінку закрито»?

**3.** Чому аргументи гачка краще передавати об'єктом?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const taps = [(v) => v + 1, () => {}, (v) => v * 10];
console.log(taps.reduce((v, f) => f(v) ?? v, 1), taps.reduce((v, f) => f(v), 1));
```

**5.** Плагін просить у `api` доступ до внутрішнього масиву «лише прочитати». Що відповісти?

**6.** Після вимкнення плагіна його таймер далі оновлює панель. Хто мав це передбачити?

### Рівень 3. Написати

**7.** Гачок-обгортка: кожен плагін отримує `next` і може змінити вхід, вихід або не пустити.

**8.** Асинхронний гачок «зібрати» з межею часу на плагін: повільних і зламаних пропустити й назвати.

**9.** Плагін, що оголошує налаштування (тип, замовчування), а ядро перевіряє їх перед запуском.

### Відповіді

1. Стратегії пише й вибирає той самий автор із відомого набору; плагін — сторонній, після випуску. Тому потрібні угода, версії, ізоляція помилок.

2. Обгортка або «перший» (хто сказав «ні»); збирання; сповіщення.

3. Можна додати поле, не зламавши старих плагінів, а кожен бере лише потрібне.

4. `20 NaN`. Із `??` порожня відповідь пропускається: (1 + 1) · 10. Без нього `undefined * 10`.

5. Дати метод, що повертає копію або вузький вигляд. Масив, виданий раз, стане частиною угоди, і його вже не перебудувати.

6. Обидва, але надійніше ядро: дати в `api` свій `setInterval`, який запам'ятовує таймери й прибирає їх при вимкненні.

7. Один із розв'язків:

   ```js
   const wrapHook = (core) => {
     const layers = [];
     return {
       tap: (f) => layers.push(f),
       call: (input) => layers.reduceRight((next, f) => (x) => f(x, next), core)(input),
     };
   };
   const send = wrapHook((m) => `sent: ${m}`);
   send.tap((m, next) => (m.includes("spam") ? "blocked" : next(m)));
   send.tap((m, next) => next(m.trim()).toUpperCase());
   console.log(send.call("  hello "), send.call("spam"));
   ```

   ```text
   SENT: HELLO blocked
   ```

8. Один із розв'язків:

   ```js
   const collect = async (taps, ms, ...args) => {
     const late = (name) =>
       new Promise((_, reject) => setTimeout(reject, ms, new Error(`${name} took too long`)));
     const settled = await Promise.allSettled(
       taps.map(({ name, f }) => Promise.race([Promise.resolve().then(() => f(...args)), late(name)])),
     );
     return {
       items: settled.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
       problems: settled.flatMap((r, i) =>
         r.status === "rejected" ? [`${taps[i].name}: ${r.reason.message}`] : [],
       ),
     };
   };
   console.log(
     await collect(
       [
         { name: "local", f: () => ["word"] },
         { name: "slow", f: () => new Promise((r) => setTimeout(r, 500, ["late"]).unref()) },
         {
           name: "broken",
           f: () => {
             throw new Error("no index");
           },
         },
       ],
       20,
       "wo",
     ),
   );
   ```

   ```text
   {
     items: [ 'word' ],
     problems: [ 'slow: slow took too long', 'broken: no index' ]
   }
   ```

   `Promise.resolve().then(…)` перетворює й синхронне падіння на відхилений проміс.

9. Один із розв'язків:

   ```js
   const configure = (plugin, given = {}) => {
     const errors = [];
     const options = {};
     for (const key of Object.keys(given))
       if (!Object.hasOwn(plugin.options, key)) errors.push(`unknown option "${key}"`);
     for (const [key, { type, default: fallback, required }] of Object.entries(plugin.options)) {
       const value = given[key] ?? fallback;
       if (value === undefined) {
         if (required) errors.push(`"${key}" is required`);
         continue;
       }
       if (typeof value !== type) errors.push(`"${key}" must be a ${type}`);
       options[key] = value;
     }
     if (errors.length) throw new Error(`${plugin.name}: ${errors.join("; ")}`);
     return Object.freeze(options);
   };
   const spell = {
     name: "spell",
     options: { language: { type: "string", required: true }, limit: { type: "number", default: 10 } },
   };
   console.log(configure(spell, { language: "uk" }));
   try {
     configure(spell, { limit: "5", lang: "uk" });
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   { language: 'uk', limit: 10 }
   spell: unknown option "lang"; "language" is required; "limit" must be a number
   ```
