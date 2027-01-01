# Межа між сервером і клієнтом

`"use client"` виглядає як наклейка «цей компонент клієнтський». Насправді це **двері**: місце, де один граф модулів переходить в інший. Від того, де ви поставите двері, залежить, скільки коду поїде в браузер, які дані стануть публічними й що можна буде вкласти всередину. Більшість труднощів із серверними компонентами — це двері не там.

Пов'язані нотатки: [03-mini-rsc-framework.md](03-mini-rsc-framework.md), [02-flight-protocol.md](02-flight-protocol.md), [07-rsc-data-fetching.md](07-rsc-data-fetching.md), [[Серверні компоненти — зміст]].

---

## 1. Навіщо взагалі явна позначка

Чи не міг би збирач сам здогадатися: є `useState` — отже, клієнтський? Міг би, але гірше з трьох причин.

**Межа — це публічний договір.** Усе, що проходить крізь неї, серіалізується й стає видимим у браузері. Якби межа переїжджала сама, щойно хтось у глибині додав `useState`, то разом із нею в браузер мовчки поїхали б дані, що доти не виходили з сервера. Явний рядок у коді робить це помітним у перегляді змін.

**Межу ставлять раз, а не в кожному файлі.** `"use client"` каже: «звідси й далі по імпортах — клієнт». Усе, що імпортує такий файл, уже в клієнтському графі, позначати його не треба. Тому позначка потрібна рівно там, де серверний код **імпортує** клієнтський, — у точці входу.

**Не все видно з коду.** Компонент без хуків, що читає `window`, або обгортка над бібліотекою, яка чекає на браузер, — теж клієнтські.

Звідси точне формулювання: `"use client"` позначає не компонент, а **модуль — вхід до клієнтського графа**.

```text
Page.jsx ──import──► Article.jsx ──import──► markdown.js        серверний граф
   │
   └──import──► Like.jsx  "use client"  ──import──► Icon.jsx, useLike.js
                └──────────── двері ────────────┘        клієнтський граф
```

`Icon.jsx` без жодної позначки тут клієнтський. А якщо його імпортує ще й `Article.jsx`, він існуватиме **двічі**: як серверний у серверному графі й як клієнтський у клієнтському. Це нормально: модуль без позначки — спільний.

## 2. Що бачить сервер на місці клієнтського модуля

Посилання. Не функцію компонента, а об'єкт, який знає свою адресу й ім'я. Викликати його, зазирнути в нього чи взяти з нього сталу не можна:

```jsx
import { createClientModuleProxy } from "react-server-dom-webpack/server.node";

const client = createClientModuleProxy("./tabs.js");
const attempt = (name, action) => {
  try {
    console.log(name.padEnd(12), String(action()).slice(0, 60));
  } catch (error) {
    console.log(name.padEnd(12), "throws:", error.message.split(". ")[0]);
  }
};
attempt("typeof", () => typeof client.Tabs);
attempt("id", () => client.Tabs.$$id);
attempt("call", () => client.Tabs());
attempt("read field", () => client.Tabs.Panel);
attempt("constant", () => client.MAX_TABS + 1);
```

```text
typeof       function
id           ./tabs.js#Tabs
call         throws: Attempted to call Tabs() from the server but Tabs is on the client
read field   throws: Cannot access Tabs.Panel on the server
constant     throws: Cannot access MAX_TABS.valueOf on the server
```

Звідси три правила, які інакше довелося б завчити.

1. **Складені компоненти з крапкою** (`<Tabs.Panel>`) не працюють із серверного боку: `Tabs` — посилання, поля `Panel` у нього нема. Експортуйте окремо: `TabsPanel`.
2. **Сталі й утиліти** не кладуть у файл із `"use client"`, якщо вони потрібні серверу: він отримає посилання замість числа. Їм місце в третьому файлі без позначки.
3. **Функцію з клієнтського файлу** сервер викликати не може, навіть якщо вона чиста.

## 3. Що проходить крізь двері

Пропси клієнтського компонента проходять серіалізацію Flight ([02-flight-protocol.md](02-flight-protocol.md)):

| Проходить | Ні | Чому ні |
|---|---|---|
| рядки, числа, `bigint`, `boolean`, `null`, `undefined` | звичайні функції | замикання живе на сервері |
| масиви, прості об'єкти | екземпляри класів | у браузері немає методів |
| `Date`, `Map`, `Set`, типізовані масиви, `FormData` | `WeakMap`, `WeakSet` | тотожність не передати |
| проміси, `ReadableStream`, асинхронні ітератори | `Symbol("x")` | унікальний у своєму процесі |
| **елементи React**, зокрема серверні | `RegExp`, `Error` у продукті | не підтримано; текст помилки приховано |
| **серверні функції** (`"use server"`) | | їдуть номером |

Два жирні рядки й роблять модель гнучкою. Елемент — дані, тож його можна передати як пропс. Серверний компонент усередині нього вже виконано — клієнт отримує готову розмітку.

## 4. «Дірка» для серверного вмісту

Клієнтський компонент не може **імпортувати** серверний: увесь його граф клієнтський. Але може **прийняти** його результат через `children` або будь-який пропс:

`shell.jsx`

```jsx
"use client";

import { useState } from "react";

export const Collapsible = ({ title, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button onClick={() => setOpen(!open)}>{title}</button>
      <div hidden={!open}>{children}</div>
    </section>
  );
};
```

```jsx
import { Collapsible } from "./shell.jsx";

const Reviews = async ({ id }) => {
  const reviews = await db.reviews.find(id);
  return reviews.map((review) => <p key={review.id}>{review.text}</p>);
};

export const Product = ({ id }) => (
  <Collapsible title="Reviews">
    <Reviews id={id} />
  </Collapsible>
);
```

Хто тут чий? Корисно розрізняти два відношення:

- **Власник** — хто написав JSX: `Product` створив елемент `<Reviews>`. Від власника залежить, **де** компонент виконається.
- **Батько** — хто показує його в дереві: `Collapsible`. Від батька залежить, **коли** й чи взагалі його видно.

Власник серверний → `Reviews` серверний, хоч батько й клієнтський. Саме тому дерево може чергувати шари скільки завгодно разів, а граф імпортів — ні.

Ціна: `Reviews` виконано **завжди**, навіть якщо розділ не розгорнуть. Запит до бази зроблено, розмітка приїхала. Хочете справжньої лінивості — запит має починати клієнт.

Перевірмо, що стан оболонки й серверний вміст справді незалежні: сервер надіслав нову розмітку, а розділ лишився відкритим.

```jsx
import { Collapsible } from "./shell.jsx";

const fromServer = (reviews) => (
  <Collapsible title="Reviews">{reviews.map((text) => <p key={text}>{text}</p>)}</Collapsible>
);
await render(fromServer(["good"]));
$("button").click();
await settle();
console.log($("div").hidden, $("div").textContent);
await render(fromServer(["good", "bad"]));
console.log($("div").hidden, $("div").textContent);
```

```text
false good
false goodbad
```

## 5. Контекст

На сервері контексту немає: `createContext` у серверному графі просто не існує. Причина глибша, ніж «не зробили»: контекст — це спосіб **перемалювати** читачів, коли значення зміниться, а на сервері перемальовувати нічого.

Потреб насправді дві, і розв'язують їх по-різному.

**Клієнтським компонентам потрібен провайдер.** Робимо клієнтську обгортку й вкладаємо в неї серверний вміст через `children`. Сторінка від цього клієнтською не стає:

```jsx
"use client";

export const ThemeProvider = ({ initial, children }) => {
  const [theme, setTheme] = useState(initial);
  return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>;
};
```

**Серверним компонентам потрібне спільне значення** (поточний користувач, мова). Тут допомагає не контекст, а `cache`: функція, яку можна викликати звідусіль і яка за один запит виконається раз ([07-rsc-data-fetching.md](07-rsc-data-fetching.md)).

## 6. Де поставити двері

Головний прийом — **опускати межу до листка**. Сторінка з пошуком угорі:

```jsx
"use client";

export const Page = ({ articles }) => {
  const [query, setQuery] = useState("");
  return (
    <main>
      <Header />
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <Articles items={articles.filter((article) => article.title.includes(query))} />
      <Footer />
    </main>
  );
};
```

Стан потрібен полю й списку, а клієнтськими стали шапка, підвал і все, що вони імпортують. Варіант із межею нижче: `Page` серверна, `<SearchableList articles={…} />` клієнтський, `Header` і `Footer` лишилися на сервері.

Виміряймо різницю на моделі, де шапка тягне важку бібліотеку:

```jsx
import { writeFileSync } from "node:fs";
import { buildSync } from "esbuild";

const files = {
  "icons.js": `export const icons = ${JSON.stringify(Array.from({ length: 2000 }, (_, i) => `M${i} 0L${i} 9`))};`,
  "Header.jsx": `import { icons } from "./icons.js"; export const Header = () => <header>{icons.length}</header>;`,
  "Search.jsx": `import { useState } from "react"; export const Search = () => { const [q, setQ] = useState(""); return <input value={q} onChange={(e) => setQ(e.target.value)} />; };`,
  "PageClient.jsx": `import { Header } from "./Header.jsx"; import { Search } from "./Search.jsx"; export const Page = () => <main><Header /><Search /></main>;`,
};
for (const [name, source] of Object.entries(files)) writeFileSync(name, source);
const size = (entry) =>
  buildSync({ entryPoints: [entry], bundle: true, minify: true, write: false, jsx: "automatic", format: "esm", external: ["react", "react/*"] }).outputFiles[0].contents.length;
console.log("door on the page  over 20 kB:", size("PageClient.jsx") > 20_000);
console.log("door on the leaf  under 1 kB:", size("Search.jsx") < 1_000);
```

```text
door on the page  over 20 kB: true
door on the leaf  under 1 kB: true
```

Але «якомога нижче» — не закон. Якщо клієнтських острівців десяток і всі вони ділять стан, розсипати їх поодинці означає тягти дані крізь межу десять разів і зшивати стан іззовні. Тоді одні двері на цілий віджет — чесніше й простіше. Мірило таке: **що в цій гілці справді змінюється без сервера?**

## 7. Пастка: зайві дані

Серверний компонент бачить весь запис із бази. Клієнтський отримає рівно те, що ви передали, — і це можна прочитати у відповіді, навіть якщо на екрані немає.

```jsx
<UserCard user={user} />
```

Якщо `UserCard` клієнтський, у браузер поїхали й `passwordHash`, і `internalNotes`. Захист будують шарами:

1. **Вузькі пропси.** `<UserCard name={user.name} avatar={user.avatar} />`. Видно очима, що саме виходить.
2. **Шар доступу до даних.** Функції, що повертають уже відібрані поля (DTO) і самі перевіряють права: `getUserCard(id)`. Повний запис до компонентів узагалі не доходить.
3. **`import "server-only"`** на початку модуля з базою й секретами. Якщо він випадково потрапить у клієнтський граф, збірка впаде.

Останній пункт працює через ті самі умови пакетів, що й сам React:

```sh
mkdir -p node_modules/only-here
echo '{"name":"only-here","exports":{".":{"react-server":"./ok.js","default":"./fail.js"}}}' > node_modules/only-here/package.json
echo '' > node_modules/only-here/ok.js
echo 'throw new Error("This module belongs to the server layer");' > node_modules/only-here/fail.js
echo 'require("only-here"); console.log("loaded");' > data.cjs
node --conditions react-server data.cjs
node data.cjs 2>&1 | grep Error:
```

```text
$ mkdir -p node_modules/only-here

$ echo '{"name":"only-here","exports":{".":{"react-server":"./ok.js","default":"./fail.js"}}}' > node_modules/only-here/package.json

$ echo '' > node_modules/only-here/ok.js

$ echo 'throw new Error("This module belongs to the server layer");' > node_modules/only-here/fail.js

$ echo 'require("only-here"); console.log("loaded");' > data.cjs

$ node --conditions react-server data.cjs
loaded
$ node data.cjs 2>&1 | grep Error:
Error: This module belongs to the server layer
```

Двадцять символів конфігурації — і межу охороняє не уважність, а збирач. Пакет `client-only` — те саме навпаки.

## 8. Бібліотеки без позначки

Бібліотека з хуками, написана до серверних компонентів, `"use client"` не має. Імпорт із серверного файлу впаде: у серверному `react` немає `useState`. Не треба робити клієнтською всю сторінку — зробіть двері з одного рядка:

```jsx
"use client";

export { Carousel } from "old-carousel";
```

А якщо автор бібліотеки — ви: збирач, що зливає все в один файл, губить позначки. Або лишайте модулі окремо, або збирайте клієнтський вхід окремо (`your-lib/client`).

## Ключовий приклад: таблиця з сортуванням

Тисяча рядків із бази; натиск на заголовок сортує.

**Спосіб 1 — вся таблиця клієнтська.** Дані їдуть повністю, сортування миттєве. Годиться, коли рядків небагато, а полів рівно стільки, скільки видно.

**Спосіб 2 — сортування на сервері.** Заголовок — посилання `?sort=price`, таблиця серверна. Жодного клієнтського коду, працює кнопка «Назад», можна ділитися адресою, база сортує мільйони. Ціна — запит на кожен натиск.

**Спосіб 3 — рядки серверні, порядок клієнтський.** Сервер малює рядки як елементи, клієнт лише переставляє їх за ключами. Підходить, коли комірки дорого малювати (форматування, підсвічування), а порядок міняють часто:

```jsx
const SortableRows = ({ rows }) => {
  const [by, setBy] = useState("name");
  const sorted = rows.toSorted((a, b) => (a.keys[by] > b.keys[by] ? 1 : -1));
  return (
    <>
      <button onClick={() => setBy("price")}>price</button>
      <ul>{sorted.map((row) => row.element)}</ul>
    </>
  );
};
const products = [{ id: 1, name: "ant", price: 30 }, { id: 2, name: "bee", price: 10 }, { id: 3, name: "cat", price: 20 }];
const rows = products.map(({ id, name, price }) => ({
  keys: { name, price },
  element: <li key={id}>{`${name} `}</li>,
}));
await render(<SortableRows rows={rows} />);
console.log($("ul").textContent);
await click("price");
console.log($("ul").textContent);
```

```text
ant bee cat 
bee cat ant 
```

Клієнт не знає, **що** в рядку, — лише за чим його порівняти.

**Урок:** межа — не «сервер або клієнт», а питання, яку саме дрібку поведінки забирає клієнт. Найчастіше вистачає значно меншої, ніж здається.

## Кілька способів зрозуміти

- **Митниця.** Крізь кордон ідуть речі, які можна описати в декларації (дані, готова розмітка, номер серверної функції). Живу функцію із замиканням не задекларуєш. І все задеклароване прочитає будь-хто.
- **Рамка й картина.** Клієнтський компонент — рамка з кнопками; картину вставили ззовні, і рамці байдуже, хто її намалював.
- **Два графи й одне дерево.** Граф імпортів каже, **де** код виконається; дерево елементів — **де** він опиниться на екрані. Плутанина майже завжди від змішування цих двох.

## Передбачте

1. `Button.jsx` без позначки має `onClick={() => alert(1)}` і його імпортує серверна сторінка. Що буде?

*Міркування:* помилка серіалізації: серверний компонент віддає `<button onClick={функція}>`, а функцію передати не можна. `useState` тут немає, але компонент усе одно клієнтський за змістом.

2. Той самий `Button.jsx` імпортують із `"use client"` форми.

*Міркування:* працює: він у клієнтському графі.

3. `"use client"` поставили і в батька, і в кожної дитини, яку той імпортує. Чи зашкодить?

*Міркування:* ні, лише зайве. Відчутно стане тоді, коли хтось візьме дитину прямо із серверного файлу: тепер її пропси мусять серіалізуватися.

4. Серверний компонент передає клієнтському `icon={<Logo />}` і `Icon={Logo}`. Що спрацює?

*Міркування:* перше: елемент — дані. Друге — функція `Logo`, помилка, якщо `Logo` серверний. Якщо ж `Logo` клієнтський, то це посилання, і воно пройде.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `"use client"` на кореневому макеті заради теми | усе стало клієнтським | провайдер окремо, вміст через `children` |
| Стала в клієнтському файлі | на сервері посилання замість числа | третій файл |
| `user={user}` | зайві поля в браузері | вузькі пропси, DTO |
| Серверний компонент усередині клієнтського через `import` | запит до бази в браузері або збій збірки | `children` |
| Умова `typeof window !== "undefined"` замість межі | розбіжність гідратації | ефект або `useSyncExternalStore` |

## Шпаргалка

- `"use client"` = вхід у клієнтський граф; далі по імпортах — без позначок.
- Крізь межу: дані, проміси, елементи, серверні функції.
- Клієнтський показує серверне через `children`.
- Провайдер — клієнтська обгортка; спільне на сервері — `cache`.
- `server-only` у файлах із секретами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** `utils.js` без позначки імпортують і серверний, і клієнтський файли. Скільки разів він у браузері й на сервері?

**2.** Чи можна передати клієнтському компонентові `onSave={async (data) => { "use server"; … }}`?

### Рівень 2. Знайти помилку

**3.** Сторінка серверна. Чому впаде?

```jsx
import { Tabs } from "./Tabs.jsx";

export const Page = () => <Tabs render={(tab) => <p>{tab}</p>} />;
```

**4.** Після додавання `import { formatPrice } from "./PriceInput.jsx"` у серверний файл на сторінці замість ціни — помилка «Attempted to call formatPrice() from the server».

### Рівень 3. Написати

**5.** Напишіть перевірку, що в пропсах для клієнта немає заборонених полів, і покажіть, де вона ловить.

**6.** Клієнтське меню з важким вмістом, який не варто малювати, доки не відкрили. Вміст — із бази. Запропонуйте дві будови.

### Рівень 4. Глибше

**7.** Чому позначено клієнтське, а не серверне? Адже простіше було б лишити все, як є, і позначати нове.

### Відповіді

1. У клієнтській збірці раз; на сервері — у серверному графі та ще раз у графі SSR. Стан верхнього рівня (`let counter = 0`) у них **різний**.

2. Так: це серверна функція, вона їде номером.

3. Render-проп — функція. Передайте готові панелі: `panels={{ a: <p>a</p>, b: <p>b</p> }}` — або винесіть функцію в клієнтський файл.

4. `PriceInput.jsx` має `"use client"`, отже `formatPrice` — посилання. Винести функцію в `format-price.js` без позначки.

5. Один з розв'язків:

   ```js
   const forbidden = new Set(["passwordHash", "token", "internalNotes"]);
   const assertPublic = (value, path = "props") => {
     if (value === null || typeof value !== "object") return value;
     for (const [key, inner] of Object.entries(value)) {
       if (forbidden.has(key)) throw new Error(`${path}.${key} must not leave the server`);
       assertPublic(inner, `${path}.${key}`);
     }
     return value;
   };
   console.log(assertPublic({ user: { name: "Ann" } }));
   try {
     assertPublic({ post: { author: { name: "Ann", token: "t" } } });
   } catch (error) {
     console.log(error.message);
   }
   ```

   ```text
   { user: { name: "Ann" } }
   props.post.author.token must not leave the server
   ```
   Це сітка на випадок недогляду, а не заміна DTO: нове секретне поле з новою назвою вона пропустить.

6. 1) серверний вміст через `children` — найпростіше, але запит іде завжди; 2) клієнт під час відкриття кличе серверну функцію чи змінює адресу (`?menu=1`), і сервер домальовує гілку. Перше — коли відкривають часто, друге — коли рідко.

7. Бо типовим має бути дешевше й безпечніше. Якщо забути позначку тепер, код лишиться на сервері, а збірка скаже про `useState`. Якби позначали серверне, забута позначка відправила б у браузер зайвий код і, можливо, секрети — мовчки. До того ж серверне — це «звичайний» рух даних: від бази вниз, а клієнтське — вхід до іншого середовища, тож і позначають вхід.
