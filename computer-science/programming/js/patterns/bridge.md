# Bridge — патерн «міст між двома вимірами»

Є термінове сповіщення й щоденний огляд. Є пошта, SMS і Telegram. Якщо кожне поєднання — клас, їх шість. Додали «нагадування» — дев'ять. Додали Slack — дванадцять. Код множиться, хоча знань лише `3 + 4`. Bridge розрізає множення на додавання.

Пов'язані нотатки: [strategy](strategy.md), [adapter](adapter.md), [dependency injection](dependency-injection.md), [[06-composition]], [[ООП — зміст]], [[Патерни — зміст]].

---

## 1. Що таке Bridge

Bridge — структурний патерн: якщо річ змінюється у **двох незалежних напрямках**, їх розділяють на дві частини, і одна тримає посилання на другу. Замість добутку варіантів отримуємо суму.

У книзі «банди чотирьох» його описано як «відокремити абстракцію від реалізації, щоб обидві могли змінюватися незалежно». Слова тут не зовсім звичні: «абстракція» — те, **про що** думає користувач (вид сповіщення), «реалізація» — **чим** воно здійснюється (канал). Не йдеться про інтерфейс і клас, що його реалізує.

Як упізнати два виміри? Спробуйте назвати клас. Якщо назва складається з двох незалежних слів — `UrgentEmail`, `RoundSvgButton`, `PdfMonthlyReport` — у ній склеєно два рішення.

## 2. Проблема: добуток класів

`UrgentEmail`, `UrgentSms`, `UrgentPush`, `DigestEmail`, `DigestSms`… Три види й чотири канали — 12 класів. Новий канал додає ще три.

```js
const [kinds, channels] = [3, 4];
console.log(
  kinds * channels,
  kinds + channels,
  "| +1 channel:",
  kinds * (channels + 1),
  kinds + channels + 1,
);
```

```text
12 7 | +1 channel: 15 8
```

Множаться не лише файли. Правка «у терміновому має бути позначка часу» торкається чотирьох класів, і один забудуть. А головне, **нових поєднань не можна створити під час роботи**: клас `UrgentSlack` треба написати наперед.

Звідси й причина, чому спадкування тут безсиле: у класу **один** предок. Воно вміє описати лише один напрямок змін; другий доводиться або копіювати, або передавати полем. Bridge — це і є «передати полем».

## 3. Реалізація

```js
const email = { send: (to, { title, body }) => `email to ${to}: [${title}] ${body}` };
const sms = { send: (to, { title }) => `sms to ${to}: ${title.slice(0, 20)}` };

class Notification {
  constructor(channel) {
    this.channel = channel;
  }
  message() {
    throw new Error("not implemented");
  }
  notify(user) {
    return this.channel.send(user, this.message());
  }
}
class Urgent extends Notification {
  constructor(channel, text) {
    super(channel);
    this.text = text;
  }
  message() {
    return { title: `URGENT: ${this.text}`, body: "act now" };
  }
}
class Digest extends Notification {
  constructor(channel, items) {
    super(channel);
    this.items = items;
  }
  message() {
    return { title: `${this.items.length} updates`, body: this.items.join("; ") };
  }
}
for (const n of [
  new Urgent(email, "disk full"),
  new Urgent(sms, "disk full"),
  new Digest(email, ["a", "b"]),
])
  console.log(n.notify("ann"));
```

```text
email to ann: [URGENT: disk full] act now
sms to ann: URGENT: disk full
email to ann: [2 updates] a; b
```

**Абстракція** (вид сповіщення) каже **що**, **реалізація** (канал) — **як**. Обидві ростуть незалежно.

Функціями те саме коротше:

```js
const urgent = (text) => ({ title: `URGENT: ${text}`, body: "act now" });
const digest = (items) => ({ title: `${items.length} updates`, body: items.join("; ") });
const email = (to) => ({ title, body }) => `email to ${to}: [${title}] ${body}`;
const sms = (to) => ({ title }) => `sms to ${to}: ${title}`;
const channels = [email("ann"), sms("+380")];
console.log(channels.flatMap((send) => [urgent("disk full"), digest(["a", "b"])].map(send)));
```

```text
[
  'email to ann: [URGENT: disk full] act now',
  'email to ann: [2 updates] a; b',
  'sms to +380: URGENT: disk full',
  'sms to +380: 2 updates'
]
```

Мостом стала **форма повідомлення** `{ title, body }`: одні її роблять, інші доставляють.

## 4. Як знайти угоду

Угода посередині — це набір **найпростіших дій**, з яких можна скласти все, що робить ліва сторона. Добрий спосіб знайти її — виписати, що потрібно кожному лівому, і що вміє кожен правий, і шукати слова, зрозумілі обом.

Малюнки: є коло, прямокутник, стрілка; малюють на SVG і в текст. Якщо взяти за угоду `drawCircle`, `drawArrow`, кожна нова фігура змусить дописати метод у **кожен** спосіб малювання: знов добуток. Якщо взяти нижче — «лінія» й «текст», то фігури складаються з них, і способи малювання більше не знають про фігури:

```js
const svg = () => {
  const out = [];
  return {
    line: (x1, y1, x2, y2) => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`),
    text: (x, y, s) => out.push(`<text x="${x}" y="${y}">${s}</text>`),
    result: () => out.join(""),
  };
};
const grid = (w, h) => {
  const rows = Array.from({ length: h }, () => Array(w).fill(" "));
  const put = (x, y, c) => {
    if (rows[y]?.[x] !== undefined) rows[y][x] = c;
  };
  return {
    line(x1, y1, x2, y2) {
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      for (let i = 0; i <= steps; i++)
        put(
          Math.round(x1 + ((x2 - x1) * i) / steps),
          Math.round(y1 + ((y2 - y1) * i) / steps),
          y1 === y2 ? "-" : "|",
        );
    },
    text: (x, y, s) => [...s].forEach((c, i) => put(x + i, y, c)),
    result: () => rows.map((r) => r.join("").trimEnd()).join("\n"),
  };
};
const box = (x, y, w, h, label) => (pen) => {
  pen.line(x, y, x, y + h);
  pen.line(x + w, y, x + w, y + h);
  pen.line(x, y, x + w, y);
  pen.line(x, y + h, x + w, y + h);
  pen.text(x + 2, y + 1, label);
};
const connect = (x1, x2, y) => (pen) => {
  pen.line(x1, y, x2, y);
  pen.text(x2, y, ">");
};
const draw = (pen, ...shapes) => {
  shapes.forEach((s) => s(pen));
  return pen.result();
};
const scene = [box(0, 0, 8, 2, "what"), connect(9, 13, 1), box(14, 0, 8, 2, "how")];
console.log(draw(grid(24, 3), ...scene));
console.log(draw(svg(), ...scene).length, "characters of svg");
```

```text
---------     ---------
| what  |---->| how   |
---------     ---------
409 characters of svg
```

Нова фігура — одна функція, новий спосіб — дві дії. Занизити теж можна: угода з самих «точок» підійде всім, але SVG перетвориться на тисячі крихітних квадратів і втратить свою перевагу.

## 5. Угода посередині — найважче

Мала вміти найслабша реалізація, але не втратити можливостей сильної:

| Рішення | Ціна |
|---|---|
| лише спільне (`title`) | канал із кнопками не використати |
| усе, що вміє хтось | інші мовчки гублять |
| спільне + необов'язкове (`actions?`) з чесним описом | трохи складніше, зазвичай найкраще |

## 6. Можливості, які є не в усіх

Третій рядок таблиці варто розгорнути. Канал каже, що вміє, а загальна частина вирішує, як обійтися без того, чого він не вміє:

```js
const telegram = {
  can: new Set(["buttons", "bold"]),
  limit: 4096,
  send: (m) => `telegram ${JSON.stringify(m)}`,
};
const sms = { can: new Set(), limit: 40, send: (m) => `sms ${JSON.stringify(m)}` };
const fit = (text, limit) => (text.length <= limit ? text : `${text.slice(0, limit - 1)}…`);
const deliver = (channel, { text, actions = [] }) => {
  if (channel.can.has("buttons"))
    return channel.send({ text: fit(text, channel.limit), buttons: actions.map((a) => a.label) });
  const links = actions.map((a) => `${a.label}: ${a.url}`).join(" ");
  const room = channel.limit - (links ? links.length + 1 : 0);
  return channel.send({ text: [fit(text, room), links].filter(Boolean).join(" ") });
};
const message = {
  text: "Your table for two is waiting tonight",
  actions: [{ label: "Confirm", url: "ex.am/7" }],
};
console.log(deliver(telegram, message));
console.log(deliver(sms, message));
```

```text
telegram {"text":"Your table for two is waiting tonight","buttons":["Confirm"]}
sms {"text":"Your table for two is … Confirm: ex.am/7"}
```

Ліва сторона знає лише «є дія „Підтвердити“». Заміна кнопки посиланням і обрізання тексту так, щоб **посилання вціліло**, — рішення моста, одне на всі канали без кнопок. Порівняйте з `if (channel === sms)` у `Urgent`: там про SMS знав би кожен вид сповіщення.

## 7. Міст як двигун

Чимало відомих бібліотек — це міст, у якого одна сторона спільна, а другу пишуть для кожного середовища.

| Спільне («що») | Угода | Місця («як») |
|---|---|---|
| React | створити, вставити, змінити, прибрати вузол | `react-dom`, `react-native`, власні рендерери |
| Vue | `nodeOps` у `createRenderer` | DOM, canvas, тести |
| ORM | надіслати запит, прочитати рядки | драйвери баз |
| журнал | записати рядок | файл, термінал, мережа |
| драйвери в ОС | прочитати блок, записати блок | диск, SSD, мережевий диск |

Для тестів це найбільший подарунок: до кожного такого моста можна дописати місце, яке просто **запам'ятовує**, що йому сказали.

## 8. Схожі патерни

- **[Strategy](strategy.md)** — механіка та сама, але змінюється **один** алгоритм. У моста своє життя мають обидві сторони.
- **[Adapter](adapter.md)** — рятує, коли частини **вже** не збігаються. Міст закладають наперед.
- **[Dependency injection](dependency-injection.md)** — спосіб передати реалізацію в абстракцію.

Живі приклади: React і `react-dom` / `react-native`; ORM і драйвери баз; журнал і місця запису (`pino` і transports).

## Ключовий приклад: звіт для різних людей у різних форматах

Керівникові — підсумок, бухгалтерові — всі рядки. Форматів два: текст і HTML.

```js
const sales = [{ name: "Tea", sum: 90 }, { name: "Cup", sum: 40 }];
const total = (rows) => rows.reduce((s, r) => s + r.sum, 0);
```

**Спосіб 1. Функція на кожне поєднання.**

```js
const summaryText = (rows) => `Total: ${total(rows)}`;
const summaryHtml = (rows) => `<h1>Total: ${total(rows)}</h1>`;
const fullText = (rows) => [...rows.map((r) => `${r.name}: ${r.sum}`), `Total: ${total(rows)}`].join("\n");
const fullHtml = (rows) => `<ul>${rows.map((r) => `<li>${r.name}: ${r.sum}</li>`).join("")}</ul>`;
console.log(summaryHtml(sales), fullHtml(sales));
```

```text
<h1>Total: 130</h1> <ul><li>Tea: 90</li><li>Cup: 40</li></ul>
```

У `fullHtml` підсумок забули. Четверта функція з чотирьох — і вже розбіжність.

**Спосіб 2. Формат — параметр.**

```js
const full = (rows, format) => {
  const lines = rows.map((r) => `${r.name}: ${r.sum}`);
  if (format === "html")
    return `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul><p>Total: ${total(rows)}</p>`;
  return [...lines, `Total: ${total(rows)}`].join("\n");
};
console.log(full(sales, "html"));
```

```text
<ul><li>Tea: 90</li><li>Cup: 40</li></ul><p>Total: 130</p>
```

Дані спільні, але кожен новий звіт повторить `if (format === …)`.

**Спосіб 3. Міст: звіт робить опис, формат його показує.**

```js
const summary = (rows) => [{ title: `Total: ${total(rows)}` }];
const full = (rows) => [
  { title: "Sales" },
  { list: rows.map((r) => `${r.name}: ${r.sum}`) },
  { line: `Total: ${total(rows)}` },
];
const text = {
  title: (s) => s.toUpperCase(),
  line: (s) => s,
  list: (xs) => xs.map((x) => `- ${x}`).join("\n"),
  join: "\n",
};
const html = {
  title: (s) => `<h1>${s}</h1>`,
  line: (s) => `<p>${s}</p>`,
  list: (xs) => `<ul>${xs.map((x) => `<li>${x}</li>`).join("")}</ul>`,
  join: "",
};
const show = (format, blocks) =>
  blocks
    .map((b) => {
      const [[kind, value]] = Object.entries(b);
      return format[kind](value);
    })
    .join(format.join);
for (const format of [text, html]) console.log(show(format, full(sales)));
console.log(show(html, summary(sales)));
```

```text
SALES
- Tea: 90
- Cup: 40
Total: 130
<h1>Sales</h1><ul><li>Tea: 90</li><li>Cup: 40</li></ul><p>Total: 130</p>
<h1>Total: 130</h1>
```

**Урок:** міст — це **мова посередині**: заголовок, рядок, список. Ліві говорять нею, праві її розуміють, і ніхто нікого не знає. Саме мову й проєктуйте; решта складеться сама.

## Кілька способів зрозуміти

- **Пульт і прилад.** Пульти різні, прилади різні, а кнопки «гучніше» й «вимкнути» спільні.
- **Добуток проти суми.** Клітинки таблиці `m × n` не пишуть, пишуть її краї.
- **Strategy з двома живими сторонами.**
- **Мова-посередник.** Десять мов перекладають між собою через одну: двадцять словників замість дев'яноста.

## Передбачте

**1.** П'ять видів звітів і один формат. Чи дає міст виграш?

*Міркування:* ні: 5 · 1 = 5, а 5 + 1 = 6. Він має сенс, коли обидва числа ростуть. Але угоду все одно добре тримати на думці.

**2.** До каналу додали `sendImage`. Скільки видів сповіщень зміниться?

*Міркування:* лише ті, що хочуть зображення. Але якщо `sendImage` зробили обов'язковим, зміняться всі **канали**. Тому можливість — необов'язкова й оголошена.

**3.** Вимірів виявилося три: вид, канал, мова. Що робити?

*Міркування:* те саме: мова — ще одна незалежна частина, яку передають у вид. Три суми замість добутку трьох. Але якщо тексти для SMS **інші**, ніж для пошти, виміри вже не незалежні, і міст почне тріщати.

## Типові помилки

- **Міст, коли напрямок один**: зайва частина без користі.
- **Угода з методами лівої сторони** (`drawArrow`): кожна нова річ ліворуч правитиме всі праворуч.
- **`if` за видом реалізації** в абстракції.
- **Мовчки губити невміле** замість оголошених можливостей.
- **Вважати залежні виміри незалежними.** Якщо поєднань із винятками багато, їх легше описати таблицею.

## Шпаргалка

- Два незалежні напрямки — дві ієрархії й посилання між ними.
- `m × n` перетворюється на `m + n`.
- Суть — у добрій угоді посередині.
- Один напрямок змінюється? Досить стратегії.

## Задачі для закріплення

### Рівень 1. Основи

**1.** 5 фігур, 3 способи малювання. Скільки класів без моста і з ним?

**2.** Що з цього «що», а що «як»: пульт і телевізор?

**3.** Чи потрібен міст, якщо канал один?

### Рівень 2. Розібратися

**4.** Канал Telegram уміє кнопки, SMS — ні. Як показати дію «Підтвердити»?

**5.** У `Urgent` з'явилося `if (this.channel === sms)`. Що сталося?

### Рівень 3. Написати

**6.** Звіти × формати.

**7.** Малюнок, що однаково вміє SVG і текст.

### Відповіді

1. 15 і 8.

2. Пульт — абстракція (гучніше, далі), телевізор — реалізація.

3. Поки ні. Функція `send` параметром уже лишає двері прочиненими.

4. Необов'язкове `actions` у повідомленні: Telegram намалює кнопку, SMS допише посилання. Канал вирішує, **як**, але не губить змісту.

5. Міст зруйновано: абстракція знає реалізацію. Відмінність треба перенести в канал або в угоду.

6. Один з розв'язків:

   ```js
   const sales = (rows) => ({
     title: "Sales",
     columns: ["city", "sum"],
     rows: rows.map((r) => [r.city, r.sum]),
   });
   const stock = (map) => ({ title: "Stock", columns: ["sku", "left"], rows: Object.entries(map) });
   const markdown = ({ title, columns, rows }) =>
     [
       `## ${title}`,
       ...[columns, columns.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`),
     ].join("\n");
   const text = ({ title, columns, rows }) =>
     [title, ...rows.map((r) => r.map((v, i) => `${columns[i]}=${v}`).join(" "))].join("\n");
   console.log(markdown(sales([{ city: "Kyiv", sum: 100 }])));
   console.log(text(stock({ TEA: 5, CUP: 0 })));
   ```

   ```text
   ## Sales
   | city | sum |
   | --- | --- |
   | Kyiv | 100 |
   Stock
   sku=TEA left=5
   sku=CUP left=0
   ```
   Посередині — проста таблиця `{ title, columns, rows }`.

7. Один з розв'язків:

   ```js
   const svg = () => {
     const parts = [];
     return {
       rect: (x, y, w, h) => parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`),
       end: () => `<svg>${parts.join("")}</svg>`,
     };
   };
   const ascii = (w, h) => {
     const grid = Array.from({ length: h }, () => Array(w).fill("."));
     return {
       rect: (x, y, rw, rh) => {
         for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) grid[j][i] = "#";
       },
       end: () => grid.map((r) => r.join("")).join("\n"),
     };
   };
   const bars = (values) => (canvas) => {
     values.forEach((v, i) => canvas.rect(0, i, v, 1));
     return canvas.end();
   };
   const chart = bars([3, 5, 1]);
   console.log(chart(ascii(5, 3)));
   console.log(chart(svg()));
   ```

   ```text
   ###..
   #####
   #....
   <svg><rect x="0" y="0" width="3" height="1"/><rect x="0" y="1" width="5" height="1"/><rect x="0" y="2" width="1" height="1"/></svg>
   ```
