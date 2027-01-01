# Серверні компоненти: перевірка, пошук вад, вибір

Компонент виконався на сервері, його шматок приїхав потоком, інший оживає в браузері, третій узято з торішнього кешу. Щось не так — де шукати? Ця нотатка про три вміння, без яких модель лишається красивою теорією: перевіряти частини окремо, знаходити шар, у якому зламалося, і чесно вирішувати, чи вона вам узагалі потрібна.

Пов'язані нотатки: [02-flight-protocol.md](02-flight-protocol.md), [06-streaming-ssr-and-hydration.md](06-streaming-ssr-and-hydration.md), [09-next-caching.md](09-next-caching.md), [[Серверні компоненти — зміст]].

---

## 1. Що саме перевіряти

Застосунок на серверних компонентах розпадається на частини, які вже вміємо перевіряти, — якщо їх розділити:

| Частина | Що це насправді | Чим перевіряти |
|---|---|---|
| правила (ціна, права) | функції | звичайні тести |
| доступ до даних | функції + база | тести з тестовою базою |
| серверна дія | `async` функція від `FormData` | виклик функції |
| клієнтський компонент | звичайний React | Testing Library |
| серверний компонент | `async` функція → дерево | рендер у Flight або HTML |
| усе разом | HTTP і браузер | Playwright |

Головний висновок робиться ще до тестів: **що тонші компоненти й дії, то менше потрібно дивних тестів**. Дія, яка лише розбирає форму й кличе `updateNote(user, id, text)`, майже не потребує власної перевірки.

Чому ж просто не взяти Testing Library для всього? Вона малює через `react-dom/client`, а той `async`-компонентів не виконує: це робота серверного рендерера. Тож для серверних потрібен інший шлях.

## 2. Серверний компонент як функція

Найпростіше: викликати й подивитися на дерево. Але вкладені компоненти лишаться невиконаними — видно лише один рівень:

```jsx
import { isValidElement } from "react";

const Price = ({ value }) => <b>{value.toFixed(2)}</b>;
const Product = async ({ load, id }) => {
  const product = await load(id);
  return product ? <article><h1>{product.name}</h1><Price value={product.price} /></article> : <p>not found</p>;
};
const expand = async (node) => {
  if (Array.isArray(node)) return (await Promise.all(node.map(expand))).join("");
  if (node == null || typeof node === "boolean") return "";
  if (!isValidElement(node)) return String(node);
  if (typeof node.type === "function") return expand(await node.type(node.props));
  const inside = await expand(node.props.children);
  return typeof node.type === "string" ? `<${node.type}>${inside}</${node.type}>` : inside;
};
const load = async (id) => (id === 7 ? { name: "Tea", price: 12.5 } : null);
const tree = await Product({ load, id: 7 });
console.log(tree.type, tree.props.children[1].type.name);
console.log(await expand(tree));
console.log(await expand(<Product load={load} id={8} />));
```

```text
article Price
<article><h1>Tea</h1><b>12.50</b></article>
<p>not found</p>
```

`expand` — п'ятнадцять рядків, що роблять серверний рендер для тестів: розгортають функції, доки не лишаться теги. Хуків там немає (крім `cache`, `use`, `useId`), тож цього здебільшого досить.

Зверніть увагу на `load` пропсом. Передавати залежність не обов'язково, але без цього тест мусить підміняти модуль — дорожче й крихкіше.

## 3. Справжній рендер: Flight як знімок

Коли важливо, **що саме їде в браузер**, перевіряйте Flight. Це єдиний тест, здатний упіймати витік поля:

```jsx
import { PassThrough } from "node:stream";
import { registerClientReference, renderToPipeableStream } from "react-server-dom-webpack/server.node";

const UserMenu = registerClientReference(() => {}, "menu.js", "UserMenu");
const manifest = { "menu.js#UserMenu": { id: "menu.js", name: "UserMenu", chunks: [] } };
const user = { id: 1, name: "Ann", email: "ann@example.com", passwordHash: "x9f" };
const payload = async (tree) => {
  const stream = new PassThrough();
  renderToPipeableStream(tree, manifest).pipe(stream);
  return (await stream.toArray()).join("");
};
const leaks = (text, words) => words.filter((word) => text.includes(word));
const secrets = [user.passwordHash, user.email];
console.log("whole record:", leaks(await payload(<UserMenu user={user} />), secrets));
console.log("only a name: ", leaks(await payload(<UserMenu name={user.name} />), secrets));
```

```text
whole record: [ 'x9f', 'ann@example.com' ]
only a name:  []
```

Шукаємо **значення**, а не назви полів: витік може сховатися під іншим ім'ям. Покладіть у тестову базу впізнавані секрети (`LEAK-password`) і перевіряйте кожну сторінку одним правилом — дешево й назавжди.

## 4. Дія як функція

```jsx
import test from "node:test";
import assert from "node:assert/strict";

const createRename = ({ getUser, notes }) => async (previous, formData) => {
  const user = await getUser();
  if (!user) return { error: "sign in" };
  const note = notes.get(Number(formData.get("id")));
  if (note?.ownerId !== user.id) return { error: "not found" };
  note.text = String(formData.get("text")).trim();
  return { error: null };
};
const form = (fields) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const setup = (user) => {
  const notes = new Map([[1, { ownerId: "ann", text: "old" }]]);
  return { notes, rename: createRename({ getUser: async () => user, notes }) };
};
const results = [];
const check = async (name, run) => {
  await run();
  results.push(name);
};
await check("owner renames", async () => {
  const { notes, rename } = setup({ id: "ann" });
  assert.deepEqual(await rename(null, form({ id: 1, text: " new " })), { error: null });
  assert.equal(notes.get(1).text, "new");
});
for (const user of [null, { id: "bob" }]) {
  await check(`${user?.id ?? "guest"} cannot`, async () => {
    const { notes, rename } = setup(user);
    assert.ok((await rename(null, form({ id: 1, text: "x" }))).error);
    assert.equal(notes.get(1).text, "old");
  });
}
console.log(results);
```

```text
[ 'owner renames', 'guest cannot', 'bob cannot' ]
```

Негативні випадки перевіряють **і відповідь, і базу**. Дія, що повернула помилку, але встигла записати, — справжня вада.

Для Next.js `cookies()` і `updateTag` поза запитом кидають виняток — ще одна причина тримати їх на тонкому краю, а зміст — у функції без каркаса.

## 5. Наскрізний тест

Межі шарів не перевірить ніщо, крім справжнього запуску: чи вся збірка зійшлася, чи працює форма до гідратації, чи новий список прийшов після дії. Мало, але обов'язково: вхід, головна дія, одна сторінка з потоком.

Дві звички Playwright особливо доречні:

- `javaScriptEnabled: false` — той самий сценарій без скриптів: чи справді форма жива сама по собі;
- **збірка для продукту**, а не режим розробки: кеш, попереднє завантаження й оболонка існують лише там.

## 6. Де шукати ваду

Перше питання завжди одне: **у якому шарі це сталося?**

| Ознака | Шар | Куди дивитися |
|---|---|---|
| збій із `digest` у браузері | RSC або дія | журнал сервера за тим самим `digest` |
| `useState is not a function`, `createContext…` | імпорт у серверний граф | хто перший імпортує файл без `"use client"` |
| «Functions cannot be passed directly…» | межа | пропси клієнтського компонента |
| «Hydration failed» | SSR ≠ браузер | час, мова, `localStorage`, вкладеність тегів |
| дані старі після оновлення сторінки | кеш на сервері | мітка, `cacheLife` |
| дані старі лише при переході | кеш у браузері | чи була дія; `router.refresh()` |
| сторінка приходить цілою | буфер по дорозі | `curl -N` спершу напряму |
| збірка: маршрут блокує | `await` поза `Suspense` | стек у повідомленні |

Ланцюг перевіряють із середини. Візьміть Flight сторінки:

```bash
curl -sN -H 'RSC: 1' http://localhost:3000/shop/7
```

Дані там правильні — вада в браузері. Неправильні — на сервері. Одна команда відсікає половину можливих причин.

## 7. Прочитати вагу сторінки

Маленький інструмент: розібрати Flight і показати, які клієнтські компоненти отримали найбільше даних.

```jsx
import { PassThrough } from "node:stream";
import { registerClientReference, renderToPipeableStream } from "react-server-dom-webpack/server.node";

const report = (flight) => {
  const names = new Map();
  const sizes = new Map();
  const visit = (value) => {
    if (!Array.isArray(value)) return void (value && typeof value === "object" && Object.values(value).forEach(visit));
    const name = value[0] === "$" && names.get(String(value[1]).replace("$L", ""));
    if (name) sizes.set(name, (sizes.get(name) ?? 0) + JSON.stringify(value[3]).length);
    value.forEach(visit);
  };
  for (const line of flight.trim().split("\n")) {
    const [, id, kind, body] = line.match(/^(\w*):([A-Z]?)(.*)$/);
    if (kind === "I") names.set(id, JSON.parse(body)[2]);
    else if (!kind) visit(JSON.parse(body));
  }
  return [...sizes].sort((a, b) => b[1] - a[1]);
};
const reference = (name) => registerClientReference(() => {}, `${name}.js`, name);
const [Table, Like] = [reference("Table"), reference("Like")];
const manifest = Object.fromEntries(["Table", "Like"].map((name) => [`${name}.js#${name}`, { id: `${name}.js`, name, chunks: [] }]));
const rows = Array.from({ length: 50 }, (_, id) => ({ id, title: `row ${id}`, body: "text ".repeat(20) }));
const stream = new PassThrough();
renderToPipeableStream(<main><Table rows={rows} /><Like id={1} /><Like id={2} /></main>, manifest).pipe(stream);
console.log(report((await stream.toArray()).join("")));
```

```text
[ [ 'Table', 6840 ], [ 'Like', 16 ] ]
```

Таблиця отримала кілограм тексту, який, можливо, не показує. Так знаходять, що обрізати.

## 8. Коли серверні компоненти не потрібні

Чесне питання на початку проєкту. Вони виграють, коли:

- багато вмісту, мало взаємодії: медіа, документація, крамниця, блог;
- важливі перший показ і пошуковики;
- важкі бібліотеки потрібні лише для малювання;
- команда пише і сервер, і клієнт однією мовою.

Вони мало дають або заважають, коли:

- застосунок — інструмент за входом: редактор, дошка, графіки наживо; майже все клієнтське, сервер — API;
- є готовий API іншою мовою й окрема команда;
- потрібна робота без мережі;
- розміщення — лише статичні файли (хоча RSC під час **збірки** працює й там);
- команді бракує сил на ще один шар понять.

Вибір каркаса: Next.js — повний набір; React Router — серверні компоненти поступово поверх завантажувачів; Waku, плагін RSC для Vite — ближче до «заліза». Без каркаса — лише заради навчання, як у [03-mini-rsc-framework.md](03-mini-rsc-framework.md).

## Ключовий приклад: «у мене працює, у продукті старі дані»

Автор змінив назву статті. У розробці нова назва видна одразу, у продукті — ні.

**Спосіб 1 — здогад.** Додати `export const dynamic`, вимкнути кеш скрізь. Вада зникне, разом зі швидкістю; причина лишиться невідомою.

**Спосіб 2 — поділ навпіл.** База: нова назва є. Flight через `curl`: стара. Отже, сервер, не браузер. Читання статті — під `"use cache"` з міткою `article:7`. Дія знімає `article-7`. Знайдено: друкарська різниця.

**Спосіб 3 — зробити ваду неможливою.** Імена міток — функції в одному файлі:

```js
const tags = {
  article: (id) => `article:${id}`,
  articles: () => "articles",
};
const cached = { tags: [tags.article(7), tags.articles()] };
const invalidate = (tag) => cached.tags.includes(tag);
console.log(invalidate("article-7"), invalidate(tags.article(7)));
```

```text
false true
```

У розробці вади не видно, бо там кеш здебільшого не живе довго, — ще один доказ, що перевіряти треба збірку для продукту.

**Урок:** спершу знайти шар, тоді причину, а тоді зробити так, щоб та сама помилка не могла повторитися.

## Кілька способів зрозуміти

- **Електрик.** Світла немає: щиток, проводка, вимикач, лампа. Вимірюють посередині, а не міняють усе підряд.
- **Тест як клієнт.** Сервер не знає, хто стукає — ваш інтерфейс, тест чи зловмисник. Тест, що йде по HTTP, перевіряє саме те, що бачить третій.

## Передбачте

1. Тест серверного компонента викликає `cache`-функцію двічі поза рендером.

*Міркування:* два виконання: пам'ять є лише в рендері.

2. Знімок Flight після оновлення React змінився.

*Міркування:* формат не сталий. Перевіряйте наявність і відсутність значень, а не весь текст.

3. Модуль із `import "server-only"` у Vitest.

*Міркування:* кине помилку без умови `react-server`; у налаштуванні тестів його підміняють порожнім.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Перевіряти лише в режимі розробки | кеш і оболонку не побачено | збірка для продукту |
| Мокати половину Next.js | тест перевіряє мок | винести зміст із каркаса |
| Знімки цілих сторінок | падають від дрібниць | точні твердження |
| Лише «щасливі» випадки дії | дірка в правах | гість і чужий у кожному наборі |

## Шпаргалка

- Зміст — у функціях; каркас — на краю.
- Серверний: `expand` або Flight; клієнтський: Testing Library; шлях: Playwright.
- Вада: `curl` із `RSC: 1` посередині.
- Секрети-мітки в тестовій базі ловлять витоки.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Помилка видна лише при переході за посиланням, а після `F5` усе гаразд. Які шари виключено?

**2.** `F5` показує помилку гідратації, перехід — ні. Чому?

### Рівень 2. Знайти помилку

**3.** Тест зелений, а права не працюють. Що пропущено?

```js
test("stranger gets an error", async () => {
  const result = await removeNote(stranger, 1);
  assert.ok(result.error);
});
```

### Рівень 3. Написати

**4.** Перевірка за джерелами: кожна експортована функція у файлах `"use server"` має звертатися до сесії.

**5.** `expand` із розділу 2 не показує порядку показу. Додайте `Suspense`: поверніть дві версії — оболонку й повну.

### Рівень 4. Глибше

**6.** Чи не є «все на сервері» просто поверненням до PHP?

### Відповіді

1. База, RSC і серверний кеш: `F5` їх проходить. Лишається кеш дерев у браузері або стан клієнтського компонента, що пережив перехід.

2. Гідратація є лише на першому показі; при переході клієнтські компоненти малюються одразу в браузері.

3. Не перевірено, що нотатка лишилася. Функція могла спершу видалити, а тоді сказати «не можна».

4. Один з розв'язків:

   ```js
   const files = {
     "actions.js": `"use server";
   export const save = async (data) => { const user = await requireUser(); return db.save(user, data); };
   export const clear = async () => db.clear();`,
     "lib.js": `export const clear = () => {};`,
   };
   const unguarded = Object.entries(files)
     .filter(([, source]) => /^\s*"use server"/.test(source))
     .flatMap(([file, source]) =>
       source
         .split(/(?=export const )/)
         .filter((part) => part.startsWith("export const ") && !/requireUser\(|publicAction\(/.test(part))
         .map((part) => `${file}: ${part.match(/export const (\w+)/)[1]}`),
     );
   console.log(unguarded);
   ```

   ```text
   ["actions.js: clear"]
   ```
   Грубо, але як перевірка в CI — дієво: або виклик, або явна позначка `publicAction`, що доступ відкрито навмисно.

5. Один з розв'язків:

   ```jsx
   import { isValidElement, Suspense } from "react";

   const expand = async (node, shell) => {
     if (Array.isArray(node)) return (await Promise.all(node.map((child) => expand(child, shell)))).join("");
     if (node == null || typeof node === "boolean") return "";
     if (!isValidElement(node)) return String(node);
     if (node.type === Suspense && shell) return expand(node.props.fallback, shell);
     if (typeof node.type === "function") return expand(await node.type(node.props), shell);
     const inside = await expand(node.props.children, shell);
     return typeof node.type === "string" ? `<${node.type}>${inside}</${node.type}>` : inside;
   };
   const Slow = async () => <p>{await new Promise((done) => setTimeout(done, 10, "reviews"))}</p>;
   const Page = () => <main><h1>Tea</h1><Suspense fallback={<i>wait</i>}><Slow /></Suspense></main>;
   console.log(await expand(<Page />, true));
   console.log(await expand(<Page />, false));
   ```

   ```text
   <main><h1>Tea</h1><i>wait</i></main>
   <main><h1>Tea</h1><p>reviews</p></main>
   ```
   Спрощення: тут **кожна** межа показує заглушку, навіть якщо вміст готовий одразу.

6. За місцем виконання — так, і добрі риси ті самі: дані поруч, нуль коду в браузері. Різниця у двох речах. По-перше, результат — дерево, а не текст: нова відповідь зливається зі сторінкою, зберігаючи стан і фокус. По-друге, інтерактивне й статичне — одна мова компонентів і одне дерево, а не шаблон плюс окремі скрипти, що шукають свої елементи за класами. Ціна — складніший інструментарій. Якщо ні перше, ні друге не потрібне, шаблон на сервері лишається чудовим рішенням.
