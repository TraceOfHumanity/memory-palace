# Bridge — патерн «міст між двома вимірами»

## 1. Що таке Bridge

Bridge — структурний патерн: якщо річ змінюється у **двох незалежних напрямках**, їх розділяють на дві частини, і одна тримає посилання на другу. Замість добутку варіантів отримуємо суму.

Коли корисно: вид сповіщення × канал доставки; фігура × спосіб малювання; звіт × формат.

Пов'язані нотатки: [strategy](strategy.md), [adapter](adapter.md), [dependency injection](dependency-injection.md), [[ООП — зміст]], [[Патерни — зміст]].

## 2. Проблема: добуток класів

`UrgentEmail`, `UrgentSms`, `UrgentPush`, `DigestEmail`, `DigestSms`… Три види й чотири канали — 12 класів. Новий канал додає ще три.

```js
const [kinds, channels] = [3, 4];
console.log(kinds * channels, kinds + channels, "| +1 channel:", kinds * (channels + 1), kinds + channels + 1);
```

```text
12 7 | +1 channel: 15 8
```

## 3. Реалізація

```js
const email = { send: (to, { title, body }) => `email to ${to}: [${title}] ${body}` };
const sms = { send: (to, { title }) => `sms to ${to}: ${title.slice(0, 20)}` };

class Notification {
  constructor(channel) { this.channel = channel; }
  message() { throw new Error("not implemented"); }
  notify(user) { return this.channel.send(user, this.message()); }
}
class Urgent extends Notification {
  constructor(channel, text) {
    super(channel);
    this.text = text;
  }
  message() { return { title: `URGENT: ${this.text}`, body: "act now" }; }
}
class Digest extends Notification {
  constructor(channel, items) {
    super(channel);
    this.items = items;
  }
  message() { return { title: `${this.items.length} updates`, body: this.items.join("; ") }; }
}
for (const n of [new Urgent(email, "disk full"), new Urgent(sms, "disk full"), new Digest(email, ["a", "b"])]) console.log(n.notify("ann"));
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

## 4. Угода посередині — найважче

Мала вміти найслабша реалізація, але не втратити можливостей сильної:

| Рішення | Ціна |
|---|---|
| лише спільне (`title`) | канал із кнопками не використати |
| усе, що вміє хтось | інші мовчки гублять |
| спільне + необов'язкове (`actions?`) з чесним описом | трохи складніше, зазвичай найкраще |

## 5. Схожі патерни

- **[Strategy](strategy.md)** — механіка та сама, але змінюється **один** алгоритм. У моста своє життя мають обидві сторони.
- **[Adapter](adapter.md)** — рятує, коли частини **вже** не збігаються. Міст закладають наперед.
- **[Dependency injection](dependency-injection.md)** — спосіб передати реалізацію в абстракцію.

Живі приклади: React і `react-dom` / `react-native`; ORM і драйвери баз; журнал і місця запису (`pino` і transports).

## Підсумок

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
   const sales = (rows) => ({ title: "Sales", columns: ["city", "sum"], rows: rows.map((r) => [r.city, r.sum]) });
   const stock = (map) => ({ title: "Stock", columns: ["sku", "left"], rows: Object.entries(map) });
   const markdown = ({ title, columns, rows }) => [`## ${title}`, ...[columns, columns.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`)].join("\n");
   const text = ({ title, columns, rows }) => [title, ...rows.map((r) => r.map((v, i) => `${columns[i]}=${v}`).join(" "))].join("\n");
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
     return { rect: (x, y, w, h) => parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`), end: () => `<svg>${parts.join("")}</svg>` };
   };
   const ascii = (w, h) => {
     const grid = Array.from({ length: h }, () => Array(w).fill("."));
     return { rect: (x, y, rw, rh) => { for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) grid[j][i] = "#"; }, end: () => grid.map((r) => r.join("")).join("\n") };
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
