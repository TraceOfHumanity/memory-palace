# Flight: мова між сервером і браузером

JSON не вміє промісів, дат, `Map`, посилань на компоненти й порціями не ходить. React має власний формат — **Flight**. Читати його очима доводиться рідко, але тоді без нього ніяк: «чому сторінка важить мегабайт» і «чи не витекло щось зайве» видно саме тут.

Пов'язані нотатки: [01-rsc-model.md](01-rsc-model.md), [04-client-server-boundary.md](04-client-server-boundary.md), [01-streams-overview.md](../../node/core-concepts/streams/01-streams-overview.md), [[Серверні компоненти — зміст]].

---

## 1. Рядки

Відповідь — рядки `номер:вид дані`. Рядок 0 — корінь. Номер — куди покласти; порядок довільний: посилатися можна на те, що ще не прийшло.

`renderToText` — помічник із [01-rsc-model.md](01-rsc-model.md).

```jsx
import { renderToText } from "./render.js";

console.log(await renderToText(<p className="hi">Hello, <b key="name">Ann</b></p>));
```

```text
0:["$","p",null,{"className":"hi","children":["Hello, ",["$","b","name",{"children":"Ann"}]]}]
```

Елемент — масив `["$", тип, ключ, пропси]`. Рядок, що починається з `$`, — завжди щось особливе; справжній долар подвоюють.

| Запис | Значення |
|---|---|
| `"$"` на початку масиву | елемент |
| `"$L3"` | ліниво: компонент або шматок із рядка 3 |
| `"$@3"` | проміс |
| `"$3"` | значення з рядка 3 |
| `"$D2026-…"` | `Date` |
| `"$n12"` | `BigInt` |
| `"$Q3"`, `"$W3"` | `Map`, `Set` |
| `"$undefined"`, `"$NaN"`, `"$-0"` | те, чого немає в JSON |
| `"$h3"` | серверна функція |
| `"$$5"` | рядок «$5» |

| Вид рядка | |
|---|---|
| немає | модель (JSON із наведеними знаками) |
| `I` | імпорт клієнтського модуля |
| `E` | помилка |
| `T` | довгий текст, як є |
| `H` | підказка: завантажити стиль, шрифт |

```jsx
import { renderToText } from "./render.js";

const shared = { city: "Kyiv" };
const values = {
  date: new Date(0),
  big: 12n,
  map: new Map([["a", 1]]),
  set: new Set([1, 2]),
  missing: undefined,
  zero: -0,
  price: "$5",
  one: shared,
  two: shared,
  later: Promise.resolve("ready"),
};
console.log(await renderToText(values));
```

```text
1:[["a",1]]
2:[1,2]
0:{"date":"$D1970-01-01T00:00:00.000Z","big":"$n12","map":"$Q1","set":"$W2","missing":"$undefined","zero":"$-0","price":"$$5","one":{"city":"Kyiv"},"two":"$0:one","later":"$@3"}
3:"ready"
```

`two` — посилання на `one`: той самий об'єкт **не** дублюється й у браузері теж буде одним.

## 2. Чого передати не можна

```jsx
import { renderToText } from "./render.js";

class Money {
  constructor(n) {
    this.n = n;
  }
}
for (const [name, value] of Object.entries({ function: () => {}, class: new Money(5), symbol: Symbol("x"), global: Symbol.for("x"), url: new URL("https://example.com") })) {
  let message = "ok";
  const text = await renderToText({ value }, {}, { onError: (error) => void (message = error.message.split(/[.\n]/)[0]) });
  console.log(name.padEnd(9), message);
}
```

```text
function  Functions cannot be passed directly to Client Components unless you explicitly expose it by marking it with "use server"
class     Only plain objects, and a few built-ins, can be passed to Client Components from Server Components
symbol    Only global symbols received from Symbol
global    ok
url       ok
```

Функцію не можна: її замикання живе на сервері. Клас — бо в браузері немає його методів. Обидві заборони — захист від тихої помилки.

А `URL` пройшов — і це пастка. У нього є `toJSON`, тож у браузер приїде **рядок**, а не `URL`: `value.pathname` там буде `undefined`. Так поводиться кожен клас із `toJSON`, крім `Date`, який формат знає окремо.

## 3. Потоком

```jsx
import { Suspense } from "react";
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-server-dom-webpack/server.node";

const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));
const Part = async ({ ms }) => <i>{await after(ms, ms)}</i>;
const stream = new PassThrough();
renderToPipeableStream(
  <main>
    <Suspense fallback="a"><Part ms={120} /></Suspense>
    <Suspense fallback="b"><Part ms={40} /></Suspense>
  </main>,
).pipe(stream);
for await (const chunk of stream) console.log(String(chunk).trimEnd(), "\n---");
```

```text
1:"$Sreact.suspense"
0:["$","main",null,{"children":[["$","$1",null,{"fallback":"a","children":"$L2"}],["$","$1",null,{"fallback":"b","children":"$L3"}]]}] 
---
3:["$","i",null,{"children":40}] 
---
2:["$","i",null,{"children":120}] 
---
```

Швидша частина прийшла раніше, хоча в дереві вона друга. Кожна знає своє місце за номером.

## 4. Помилка

```jsx
import { Suspense } from "react";
import { renderToText } from "./render.js";

const Broken = async () => {
  throw new Error("connect postgres://admin:qwerty@db failed");
};
console.log(await renderToText(<main><h1>ok</h1><Suspense><Broken /></Suspense></main>, {}, { onError: () => "E-1042" }));
```

```text
1:"$Sreact.suspense"
0:["$","main",null,{"children":[["$","h1",null,{"children":"ok"}],["$","$1",null,{"children":"$L2"}]]}]
2:E{"digest":"E-1042"}
```

Текст помилки у продукті **не виходить** назовні — лише `digest`, що повернув `onError`. За ним шукають запис у журналі. У режимі розробки — навпаки, видно все, зі слідом. Решта сторінки ціла: `h1` на місці.

## 5. Написати рукою

Формат простий настільки, що сторінку можна надрукувати самому. У браузері його читає `createFromReadableStream`; клієнтські модулі він просить у `__webpack_require__` — підставимо свою:

```jsx
const modules = {
  "counter.js": {
    Counter: ({ start }) => {
      const [n, setN] = useState(start);
      return <button onClick={() => setN(n + 1)}>{n}</button>;
    },
  },
};
globalThis.__webpack_require__ = (id) => modules[id];
const { createFromReadableStream } = await import("react-server-dom-webpack/client.browser");

const connection = new TransformStream();
const writer = connection.writable.getWriter();
const send = (line) => writer.write(new TextEncoder().encode(line + "\n"));
const tree = createFromReadableStream(connection.readable);

send('1:I["counter.js",[],"Counter"]');
send('0:["$","main",null,{"children":[["$","$L1","c",{"start":5}]," ",["$","$8","s",{"fallback":"wait","children":"$L2"}]]}]');
send('8:"$Sreact.suspense"');
await render(<Suspense fallback="empty">{tree}</Suspense>);
await sleep(400);
console.log(text());
$("button").click();
await settle();
send('2:["$","i",null,{"children":"arrived"}]');
await sleep(400);
console.log(text());
writer.close();
```

```text
5 wait
6 arrived
```

Жодного сервера — лише рядки. Лічильник натиснули, **поки** потік ще йшов: сторінка жива до кінця завантаження.

## 6. Скільки це важить

Що роздуває відповідь:

1. **Зайві поля** в пропсах клієнтських компонентів.
2. **Довгі списки** розмітки: кожен рядок — повний опис елемента.
3. `className` на сто символів у кожному рядку (стиснення це майже прибирає).
4. Те саме у HTML і Flight на першому показі.

```jsx
import { gzipSync } from "node:zlib";
import { registerClientReference } from "react-server-dom-webpack/server.node";
import { renderToText } from "./render.js";

const Table = registerClientReference(() => {}, "t.js", "Table");
const manifest = { "t.js#Table": { id: "t.js", chunks: [], name: "Table" } };
const rows = Array.from({ length: 500 }, (_, id) => ({ id, name: `item ${id}`, description: `long text about item number ${id} `.repeat(4), secret: `k${id * 7919}` }));
const className = "px-4 py-2 border-b border-gray-200 text-sm text-gray-700 hover:bg-gray-50";
const size = async (name, tree) => {
  const text = await renderToText(tree, manifest);
  console.log(name.padEnd(15), `${Math.round(text.length / 1024)} kB, gzip ${Math.round(gzipSync(text).length / 1024)} kB`);
};
await size("whole records", <Table rows={rows} />);
await size("needed fields", <Table rows={rows.map(({ id, name }) => ({ id, name }))} />);
await size("server markup", <ul>{rows.map(({ id, name }) => <li key={id} className={className}>{name}</li>)}</ul>);
```

```text
whole records   94 kB, gzip 8 kB
needed fields   14 kB, gzip 2 kB
server markup   68 kB, gzip 5 kB
```

## 7. Чому не взяли готовий формат

Вимоги до формату диктує сам рендер, і разом вони дивні:

- **Потік із невпорядкованими частинами.** Повільне приходить пізніше, але місце йому вказано раніше. JSON — одне ціле: доки немає останньої дужки, розібрати його не можна.
- **Посилання**, зокрема вперед: на ще не надіслане.
- **Тотожність**: один об'єкт у двох пропсах мусить лишитися одним, інакше `memo` і залежності ефектів побачать різні.
- **Посилання на код**, а не сам код.
- **Безпека розбору**: дані з бази, що випадково починаються з `$`, не повинні стати командою. Звідси подвоєння `$$`.
- **Дешевий розбір** у браузері: більша частина — звичайний `JSON.parse`, написаний на C++.

Останнє пояснює, чому формат — «JSON із домовленостями», а не щось двійкове. Protocol Buffers були б коротші, але їх довелося б розбирати JavaScript'ом, а після gzip різниця в розмірі мізерна.

Схожий рядковий прийом — у NDJSON (кожен рядок — окремий JSON) і Server-Sent Events. Flight додає до нього номери.

## 8. Межа довіри

Напрямок має значення. **Сервер → браузер**: джерело ваше, небезпека — сказати зайве. **Браузер → сервер**: джерело чуже, небезпека — повірити.

Друге важливіше, ніж здається: розбирач на сервері отримує рядок, що його склав хто завгодно, і мусить відтворити з нього об'єкти, проміси, посилання. Такий код — улюблена ціль: у грудні 2025 року саме в розборі запитів до серверних функцій знайшли критичну вразливість (CVE-2025-55182), через яку сервер можна було змусити виконати чужий код без жодного входу. Виправлення вийшло за лічені дні, але оновитися мусив кожен.

Практичні висновки:

- оновлення `react-server-dom-*` і каркаса з позначкою безпеки — **того самого дня**;
- тип аргументу серверної функції перевіряють завжди: формат уміє передати більше, ніж ви чекали;
- сервер застосунку працює з найменшими правами — щоб навіть успішний напад мало що дав.

## 9. Читати чужу відповідь

Навичка, що рятує години. Відкрийте Network, зробіть перехід, виберіть запит із типом `text/x-component` і ставте питання по черзі:

1. Рядок `0` — який загальний вигляд? Чи та це сторінка?
2. Які `I` — які клієнтські модулі й чи не забагато? Несподіване ім'я означає, що `"use client"` стоїть вище, ніж ви думали.
3. Пропси біля `$L…` — чи лише потрібні поля?
4. Які рядки прийшли останніми — хто повільний?
5. Є `E` — шукайте `digest` у журналі.

У режимі розробки рядків удвічі більше: там ще й імена компонентів, сліди викликів і час. Вагу оцінюйте лише в збірці для продукту.

## Ключовий приклад: передати дату й суму

З бази: `{ paid: Date, total: BigInt }`. Показати в клієнтському компоненті.

**Спосіб 1 — JSON вручну.** `Date` стане рядком, `BigInt` кине помилку.

**Спосіб 2 — як є.** Flight збереже обидва типи.

**Спосіб 3 — відформатувати на сервері.** Рядок `"1 200 ₴"` — найменше роботи клієнтові й немає розбіжності поясів.

```jsx
import { renderToText } from "./render.js";

const row = { paid: new Date("2026-12-31T22:30:00Z"), total: 120000n };
try {
  JSON.stringify(row);
} catch (error) {
  console.log(error.message.split(" (")[0]);
}
console.log(await renderToText(row));
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/Kyiv" }).format(row.paid);
console.log(await renderToText({ paid: date, total: Number(row.total) / 100 }));
```

```text
Do not know how to serialize a BigInt
0:{"paid":"$D2026-12-31T22:30:00.000Z","total":"$n120000"}
0:{"paid":"1 Jan 2027","total":1200}
```

**Урок:** що клієнт лише показує — рахуйте на сервері. Типи передавайте, коли клієнт із ними працює.

## Кілька способів зрозуміти

- **Меблі з інструкцією.** Не готова шафа (HTML) і не дошки (JSON), а опис: «полиця тут, сюди — деталь №3, її привезуть окремо».
- **Git.** Рядки — об'єкти за номерами, що посилаються один на одного.

## Передбачте

1. Одне значення на сторінці в десяти клієнтських компонентах: `user`. Скільки копій?

*Міркування:* одна, якщо це **той самий** об'єкт. Десять запитів, що дали десять рівних об'єктів, — десять.

2. Чи можна кешувати відповідь Flight як файл?

*Міркування:* так — статичні сторінки саме так і живуть. Але вона зв'язана з версією збірки: номери модулів.

3. Чи можна розібрати Flight у своїй програмі, як публічний API?

*Міркування:* не варто: формат внутрішній і міняється. Для інших — звичайний JSON.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Передати екземпляр ORM | помилка або зайві поля | вибрати поля |
| Передати `onClick` із серверного | помилка | серверна функція або клієнтський компонент |
| Не писати `onError` | загадкові помилки без сліду | журнал + `digest` |
| Порівнювати `Date` після межі через `===` | інший об'єкт | `getTime()` |

## Шпаргалка

- `номер:вид дані`, корінь — 0.
- `$L` ліниво, `$@` проміс, `$D` дата, `I` модуль, `E` помилка.
- Дивитися: вкладка Network, запит із `text/x-component`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Розшифруйте: `0:["$","a",null,{"href":"/x","children":"$L1"}]`.

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів `Ann` буде у відповіді?

```jsx
import { renderToText } from "./render.js";

const user = { name: "Ann" };
const same = await renderToText([user, user]);
const equal = await renderToText([{ name: "Ann" }, { name: "Ann" }]);
console.log(same, equal);
```

### Рівень 3. Написати

**3.** Міні-Flight: `encode(value)` і `decode(text)` для простих значень, дат і промісів, рядками.

### Рівень 4. Глибше

**4.** Чому б не слати HTML-фрагменти, як htmx? Він коротший і браузер його розуміє.

### Відповіді

1. Посилання `<a href="/x">`, вміст якого ще не прийшов: чекаємо на рядок 1.

2. `0:[{"name":"Ann"},"$0:0"] 0:[{"name":"Ann"},{"name":"Ann"}]`. Один і два: зважає тотожність, а не рівність.

3. Один з розв'язків:

   ```jsx
   const encode = async function* (root) {
     let next = 1;
     const waiting = new Map();
     const model = (value) =>
       JSON.stringify(value, function (key) {
         const raw = this[key];
         if (raw instanceof Date) return `$D${raw.toISOString()}`;
         if (raw instanceof Promise) {
           const id = next++;
           waiting.set(id, raw.then((result) => [id, result]));
           return `$@${id}`;
         }
         return typeof raw === "string" && raw.startsWith("$") ? `$${raw}` : raw;
       });
     yield `0:${model(root)}`;
     while (waiting.size) {
       const [id, result] = await Promise.race(waiting.values());
       waiting.delete(id);
       yield `${id}:${model(result)}`;
     }
   };
   const decode = async (lines) => {
     const slots = new Map();
     const slot = (id) => slots.get(id) ?? slots.set(id, Promise.withResolvers()).get(id);
     const revive = (key, value) => {
       if (typeof value !== "string" || value[0] !== "$") return value;
       if (value[1] === "D") return new Date(value.slice(2));
       if (value[1] === "@") return slot(Number(value.slice(2))).promise;
       return value.slice(1);
     };
     const read = async () => {
       for await (const line of lines) {
         const colon = line.indexOf(":");
         slot(Number(line.slice(0, colon))).resolve(JSON.parse(line.slice(colon + 1), revive));
       }
     };
     read();
     return slot(0).promise;
   };
   const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));
   const log = async function* (lines) {
     for await (const line of lines) {
       console.log("wire:", line);
       yield line;
     }
   };
   const result = await decode(log(encode({ at: new Date(0), price: "$5", slow: after(30, { nested: after(10, "deep") }), fast: after(5, 1) })));
   console.log(result.at.getTime(), result.price, await result.fast, await (await result.slow).nested);
   ```

   ```text
   wire: 0:{"at":"$D1970-01-01T00:00:00.000Z","price":"$$5","slow":"$@1","fast":"$@2"}
   wire: 2:1
   wire: 1:{"nested":"$@3"}
   wire: 3:"deep"
   0 $5 1 deep
   ```
   `function` у `JSON.stringify` потрібен заради `this[key]`: до заміни `Date` уже перетворено на рядок його власним `toJSON`.

4. HTML описує вигляд, а не дерево компонентів: не скаже, **який** клієнтський компонент тут і з якими пропсами, тож зберегти його стан чи передати йому проміс неможливо. Flight — дані для узгоджувача: той порівняє нове зі старим і змінить лише різницю. Де клієнтських острівців немає, htmx справді простіший.
