# API як договір

Код усередині можна переписати за вечір. API, яким користуються чужі люди, — ні: кожна його дрібниця, навіть випадкова, вже на когось працює. Ви ніколи не обіцяли, що список іде в порядку створення, — але він так ішов, і коли порядок зміниться, у когось зламається звіт. Отже, API проєктують так, ніби правити його не вийде ніколи.

Пов'язані нотатки: [[04 Межі — модулі й сервіси]], [[14 HTTP — повідомлення]], [[18 Саги, outbox та ідемпотентність]], [[08 Ідентифікатори, лічильники й обмежувачі]], [[09.5-openapi]], [[12.1-graphql]], [[Проєктування систем — зміст]].

---

## 1. Почати з того боку

Напишіть спершу **код клієнта**, якого ще нема: «як би я хотів це викликати?» Потім — опис, і лише тоді реалізацію. Інакше API повторить будову ваших таблиць, а не потребу людини.

Закон Гайрама: за достатньої кількості користувачів **усе**, що можна помітити, хтось використовуватиме — порядок полів, текст помилки, навіть швидкість. Тому не показуйте того, чого не хочете підтримувати: вигадуйте непрозорі номери й курсори, перемішуйте порядок, якщо він не обіцяний.

## 2. Який стиль

| Стиль | Думка | Добре для | Болить |
|---|---|---|---|
| **REST** | ресурси й стандартні дії | публічні API, кешування | багато дрібних запитів |
| **RPC** (gRPC) | виклик функції за схемою | між своїми сервісами: швидко, типи, потоки | браузер, кеш |
| **GraphQL** | клієнт сам описує відповідь | багато різних екранів | вартість запиту непередбачувана, кеш складний |
| **Події, webhook** | «ми самі вас повідомимо» | інтеграції, довгі процеси | доставка, порядок, безпека |

Це не релігія: назовні REST, між сервісами RPC, інтеграторам webhook — звична комбінація.

## 3. Гортання

`?page=3` просте й хибне двічі. База мусить прочитати й викинути всі попередні рядки, тож сторінка 10 000 повільна. А якщо між запитами з'явився новий запис, усе зсувається: людина побачить той самий рядок двічі або **не побачить** якогось.

**Курсор:** «дай 20 після цього». Межа — ключ сортування плюс унікальний номер (бо дат однакових може бути багато). Клієнтові віддають його **непрозорим** рядком: завтра зміните зміст, і ніхто не помітить.

```js
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE post (id INTEGER PRIMARY KEY, day INTEGER); CREATE INDEX by_day ON post (day, id)");
const add = db.prepare("INSERT INTO post (day) VALUES (?)");
for (let i = 0; i < 200_000; i++) add.run(Math.floor(i / 7));
const offset = db.prepare("SELECT id, day FROM post ORDER BY day DESC, id DESC LIMIT 20 OFFSET ?");
const after = db.prepare("SELECT id, day FROM post WHERE (day, id) < (?, ?) ORDER BY day DESC, id DESC LIMIT 20");
const walk = (next, limit) => {
  const seen = [];
  for (let page = 0; page < limit; page++) {
    seen.push(...next(page, seen.at(-1)));
    if (page % 3 === 0) add.run(99_999);
  }
  return `${seen.length} rows shown, ${seen.length - new Set(seen.map((r) => r.id)).size} repeated`;
};
console.log("offset:", walk((page) => offset.all(page * 20), 30));
console.log("cursor:", walk((_, last) => after.all(last?.day ?? 1e9, last?.id ?? 1e9), 30));
const time = (work) => {
  const start = performance.now();
  for (let i = 0; i < 20; i++) work();
  return performance.now() - start;
};
const deep = time(() => offset.all(190_000));
const key = offset.all(190_000)[0];
console.log("page 9500: offset is slower", deep / time(() => after.all(key.day, key.id)) > 50 ? "more than 50 times" : "a little");
const pack = ({ day, id }) => Buffer.from(JSON.stringify([day, id])).toString("base64url");
console.log("what the client sees:", pack(key));
```

```text
offset: 600 rows shown, 10 repeated
cursor: 600 rows shown, 0 repeated
page 9500: offset is slower more than 50 times
what the client sees: WzE0MzEsMTAwMjBd
```

## 4. Повтори

Клієнт не дочекався відповіді й повторив. `GET`, `PUT`, `DELETE` повторювати безпечно за змістом; `POST` «створи платіж» — ні. Тому для дій, що створюють чи списують, **вимагайте** ключа ідемпотентності в заголовку ([[18 Саги, outbox та ідемпотентність]]) або дозвольте клієнтові самому вигадати номер: `PUT /orders/{uuid}`.

**Одночасне редагування.** Двоє відкрили картку, обоє зберегли — останній затер першого. Ліки — версія: віддали `ETag`, вимагаємо `If-Match`; не збігається — 412, і клієнт перечитує.

## 5. Довгі дії

Звіт готується дві хвилини. Тримати запит відкритим не можна: проміжні сервери обірвуть. Відповідь — **202** і посилання на роботу:

```text
POST /reports           → 202  Location: /reports/81
GET  /reports/81        → 200  {"state": "running", "done": 40}
GET  /reports/81        → 200  {"state": "finished", "file": "/files/9c"}
```

Робота стає ресурсом: її можна скасувати, переглянути, повторити. Замість опитування — webhook.

**Webhook** — ваш виклик **у чужий** сервер, тож: підпис тіла спільним секретом і час (щоб не підробили й не повторили старе), номер події (доставка — не менш як раз), повтори з паузами, коротке тіло з посиланням. І обережно: адресу дає користувач, а запит іде з вашої мережі — забороняйте внутрішні адреси.

## 6. Помилки — теж договір

Клієнт-програма мусить відрізнити: **моя** вина (4xx — не повторюй), **ваша** (5xx — можна повторити), **зажди** (429, 503 з `Retry-After`). Для цього потрібен сталий машинний код, а не лише текст:

```text
{"type": "card_declined", "detail": "The bank refused the card", "field": "card", "request": "req_7f3a"}
```

Помилки перевірки віддавайте **всі разом**, а не по одній. `request` — номер, за яким ви знайдете слід у журналах.

## 7. Зміни, що не ламають

Клієнти оновлюються, коли захочуть, — або ніколи. Тому старий і новий договори живуть водночас.

**Безпечно:** додати необов'язкове поле в запит; додати поле у відповідь; додати новий метод. **Ламає:** прибрати чи перейменувати поле; зробити необов'язкове обов'язковим; звузити дозволене; змінити тип, одиниці, сенс; додати нове значення переліку, яке клієнт не вміє обробити.

Перевіряє це машина:

```js
const breaks = (before, after) => {
  const found = [];
  for (const [name, f] of Object.entries(before.answer)) {
    const now = after.answer[name];
    if (!now) found.push(`answer.${name} disappeared`);
    else if (now.type !== f.type) found.push(`answer.${name}: ${f.type} → ${now.type}`);
    else if (now.values?.some((v) => !f.values.includes(v))) found.push(`answer.${name} can have an unknown value`);
  }
  for (const [name, f] of Object.entries(after.request)) {
    const old = before.request[name];
    if (!old && f.required) found.push(`request.${name} is new and required`);
    if (old && !old.required && f.required) found.push(`request.${name} became required`);
    if (old && f.max < (old.max ?? Infinity)) found.push(`request.${name} got a smaller limit`);
  }
  for (const name of Object.keys(before.request)) if (!after.request[name]) found.push(`request.${name} is ignored now`);
  return found;
};
const v1 = { request: { city: { required: true }, limit: { max: 100 } }, answer: { price: { type: "number" }, state: { type: "string", values: ["new", "paid"] } } };
const good = { request: { ...v1.request, currency: {} }, answer: { ...v1.answer, discount: { type: "number" } } };
const bad = { request: { city: { required: true }, limit: { max: 50 }, currency: { required: true } }, answer: { price: { type: "string" }, state: { type: "string", values: ["new", "paid", "refunded"] } } };
console.log("good:", breaks(v1, good));
console.log("bad:", breaks(v1, bad));
```

```text
good: []
bad: [
  'answer.price: number → string',
  'answer.state can have an unknown value',
  'request.limit got a smaller limit',
  'request.currency is new and required'
]
```

З боку читача — **терпимість**: ігнорувати невідомі поля, мати гілку «інше» для переліків.

Якщо ламати треба — нова версія (`/v2` або заголовок). Але версія коштує подвійної підтримки роками; старі запити краще **перекладати** на нову модель на межі, ніж тримати дві логіки. Вимикання: оголосити → попереджати заголовком → виміряти, хто ще користується → короткі навмисні вимкнення → кінець.

## 8. Захист від клієнта

Кожен API зустріне помилку в чужому циклі. Тому від першого дня: межа розміру сторінки й тіла, межа частоти ([[08 Ідентифікатори, лічильники й обмежувачі]]), тайм-аут. Для GraphQL — межа **вартості** запиту: вкладеність «друзі друзів друзів» — це експонента.

**Балакучість.** Екран із 40 запитів на мобільному — секунди. Ліки: пакетний метод («дай ці 50 номерів»), вибір полів, або окремий шар під клієнта (BFF — backend for frontend), що збирає відповідь поруч із сервісами.

## Ключовий приклад: «лайк». `POST /posts/5/like` чи `PUT /posts/5/likes/me`?

**Спосіб 1 — повтором.** Мобільна мережа, клієнт надіслав двічі. `POST … like` як «+1» додасть два. `PUT … likes/me` — стан «мій лайк є»; удруге нічого не змінить.

**Спосіб 2 — скасуванням.** У першому треба вигадати `unlike`. У другому — `DELETE` того самого ресурсу.

**Спосіб 3 — кодом.**

```js
const traffic = ["like", "like", "unlike", "like", "like"];
let counter = 0;
const people = new Set();
for (const t of traffic) {
  counter += t === "like" ? 1 : -1;
  t === "like" ? people.add("me") : people.delete("me");
}
console.log("one person, network repeated two requests | counter:", counter, "| set of people:", people.size);
```

```text
one person, network repeated two requests | counter: 3 | set of people: 1
```

**Урок:** описуйте **бажаний стан**, а не дію. Стан можна повторювати, порівнювати, кешувати; дію — ні.

## Кілька способів зрозуміти

- **Розетка:** стандарт простий, за стіною можна замінити все. Міняти форму вилки — катастрофа.
- **Меню ресторану:** у ньому страви, а не будова кухні.
- **Закон:** зворотної сили не має.

## Передбачте

1. Сортування за датою, курсор — лише дата. Що не так?

*Міркування:* кілька записів із тією самою датою на межі сторінки: частина зникне або повториться. Додати номер.

2. Поле `status` додало значення `on_hold`. Старий застосунок на телефоні впав.

*Міркування:* додати значення переліку у **відповідь** — ламає тих, хто не мав гілки «інше». Домовляйтеся про неї в документації з першого дня.

3. 200 OK із тілом `{"error": "not found"}`.

*Міркування:* кеші збережуть це як успіх, моніторинг побачить 100 % вдалих, повтори не спрацюють.

## Типові помилки

| Помилка | Правильно |
|---|---|
| API = таблиці бази | потреба клієнта |
| `page` та `offset` | непрозорий курсор |
| `POST` без ключа для грошей | ключ ідемпотентності |
| текст помилки замість коду | сталий машинний код |
| межі «потім» | розмір, частота, час — одразу |

## Шпаргалка

- Спершу код клієнта.
- Усе помітне хтось використає.
- Курсор = (поле сортування, номер), непрозоро.
- Бажаний стан, а не дія.
- Додавати можна, прибирати й звужувати — ні.
- Довге — 202 і ресурс роботи.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які зміни ламають клієнтів: а) нове поле у відповіді; б) `age` з числа став рядком; в) новий обов'язковий параметр; г) ліміт сторінки зі 100 став 500?

**2.** Оберіть код: а) невірний формат дати; б) база недоступна; в) забагато запитів; г) версія картки застаріла.

**3.** Звіт триває 5 хвилин. Опишіть обмін.

### Рівень 2. Розуміння

**4.** Чому непрозорий курсор кращий за відкритий `?after_date=…&after_id=…`?

**5.** Чому підпису webhook замало без часу?

**6.** Чому GraphQL важче захистити від перевантаження, ніж REST?

### Рівень 3. Застосування

**7.** Реалізуйте оптимістичне редагування з версією.

```js
const cards = new Map([[7, { version: 1, name: "Ann" }]]);
const save = (id, version, change) => {
  const card = cards.get(id);
  if (card.version !== version) return { status: 412, version: card.version };
  cards.set(id, { ...card, ...change, version: version + 1 });
  return { status: 200, version: version + 1 };
};
console.log(save(7, 1, { name: "Anna" }), save(7, 1, { name: "Annie" }), save(7, 2, { name: "Annie" }));
```

**8.** Порахуйте вартість запиту GraphQL до виконання й відхиліть дорогий.

```js
const cost = ({ first = 1, fields = {} }) => first * (1 + Object.values(fields).reduce((s, f) => s + cost(f), 0));
const small = { fields: { posts: { first: 10, fields: { author: {} } } } };
const huge = { fields: { friends: { first: 100, fields: { friends: { first: 100, fields: { posts: { first: 50 } } } } } } };
for (const q of [small, huge]) console.log(cost(q), cost(q) > 10_000 ? "rejected" : "allowed");
```

**9.** Підпишіть webhook і перевірте його стійко до повтору й підробки.

```js
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = "test-secret";
const sign = (time, body) => createHmac("sha256", secret).update(`${time}.${body}`).digest();
const seen = new Set();
const check = (now, { time, body, signature }) => {
  if (Math.abs(now - time) > 300) return "too old";
  if (!timingSafeEqual(sign(time, body), signature)) return "forged";
  const { id } = JSON.parse(body);
  return seen.has(id) ? "repeated, answer 200" : (seen.add(id), "accepted");
};
const body = '{"id":"evt_1","type":"paid"}';
const event = { time: 1000, body, signature: sign(1000, body) };
console.log(check(1010, event), "|", check(1020, event), "|", check(9999, event), "|", check(1010, { ...event, body: body.replace("paid", "free") }));
```

### Відповіді

1. Б) і в). Межу розширено — старі запити чинні.

2. А) 400 або 422; б) 503; в) 429; г) 412.

3. `POST /reports` → 202 і адреса роботи; клієнт питає стан з паузами або дістає webhook; готовий результат — окреме посилання.

4. Відкритий стане частиною договору: клієнти почнуть складати його самі, і змінити сортування чи сховище вже не вийде.

5. Перехоплений справжній лист можна надіслати знову. Час у підписаному тілі разом із пам'яттю номерів робить повтор помітним.

6. Один запит може коштувати як десять тисяч. Рахувати кількість запитів замало, треба оцінювати вартість кожного до виконання.

7. `{ status: 200, version: 2 } { status: 412, version: 2 } { status: 200, version: 3 }` — друге збереження відхилено, клієнт перечитує картку й вирішує.

8. Вивід:

   ```text
   21 allowed
   510101 rejected
   ```

   Множники вкладеності перемножуються, тому межа на глибину сама нічого не гарантує.

9. `accepted | repeated, answer 200 | too old | forged` — на повтор відповідають успіхом: інакше відправник повторюватиме далі.
