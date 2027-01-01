# Саги, outbox та ідемпотентність

Замовлення: списати гроші (банк), зарезервувати товар (склад), викликати кур'єра (інша компанія). Спільної транзакції не буде: банк не тримаватиме замок, доки кур'єр думає. Отже, проміжні стани **побачать**, кроки **впадуть** посередині, а листи прийдуть **двічі**. Це не аварія, а звичайний вівторок. Навчимося з цим жити.

Пов'язані нотатки: [[17 Транзакції між серверами]], [[01 Модель розподіленої системи]], [[19 Журнал подій і черги]], [[14 HTTP — повідомлення]], [[Розподілені системи — зміст]].

---

Код спирається на файли з попередніх нотаток: `sim.mjs` — [[01 Модель розподіленої системи]].

## 1. Ідемпотентність — фундамент

Дія **ідемпотентна**, якщо двічі — те саме, що раз. Мережа змушує повторювати, тож кожна дія на межі систем мусить бути такою.

- **Від природи:** «статус = оплачено», «вилучити рядок 7», запис за ключем.
- **Ні:** «баланс += 100», «надіслати лист», «створити замовлення».

Другі роблять ідемпотентними **ключем**: клієнт вигадує номер **до першої спроби** й не міняє його в повторах. Сервер в **одній** локальній транзакції робить дію й записує (ключ → відповідь).

Дрібниці, на яких падають:

- **Двоє водночас** із тим самим ключем: унікальний індекс пропустить одного, другий чекає або дістає «ще виконується».
- **Той самий ключ, інший зміст:** помилка клієнта — відмовити, а не повернути чужу відповідь. Зберігайте відбиток запиту.
- **Строк:** ключі колись стирають; повтор після того — нова дія. Строк має бути довший за найдовший повтор.
- **Помилки:** «недостатньо грошей» — відповідь, її запам'ятовують; «база впала» — ні, нехай повторить.

```js
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE payments (id INTEGER PRIMARY KEY, amount INTEGER); CREATE TABLE keys (key TEXT PRIMARY KEY, request TEXT NOT NULL, answer TEXT NOT NULL)");
const pay = (key, request) => {
  const text = JSON.stringify(request);
  db.exec("BEGIN IMMEDIATE");
  try {
    const known = db.prepare("SELECT request, answer FROM keys WHERE key = ?").get(key);
    if (known && known.request !== text) throw new Error("422: the key was used for another request");
    if (known) return { ...JSON.parse(known.answer), repeated: true };
    const { lastInsertRowid } = db.prepare("INSERT INTO payments (amount) VALUES (?)").run(request.amount);
    const answer = { payment: lastInsertRowid };
    db.prepare("INSERT INTO keys VALUES (?, ?, ?)").run(key, text, JSON.stringify(answer));
    return answer;
  } catch ({ message }) {
    return { error: message };
  } finally {
    db.exec("COMMIT");
  }
};
console.log(pay("k-1", { amount: 100 }), pay("k-1", { amount: 100 }), pay("k-1", { amount: 999 }), pay("k-2", { amount: 100 }));
console.log(db.prepare("SELECT count(*) AS payments FROM payments").get().payments);
```

```text
{ payment: 1 } { payment: 1, repeated: true } { error: '422: the key was used for another request' } { payment: 2 }
2
```

## 2. Подвійний запис — і outbox

Сервіс зберіг замовлення в базу й надсилає подію в чергу. Між двома діями — падіння:

- база, тоді черга: замовлення є, події **нема**, склад не дізнається ніколи;
- черга, тоді база: подія є, замовлення **нема** — привид.

Жоден порядок не рятує: це дві системи без спільної транзакції.

**Outbox:** подію пишуть **у ту саму базу тією самою транзакцією**, у таблицю «на відправлення». Окремий процес читає її й шле, доки не підтвердять. Виходить «не менш як раз» — дублі гасить ідемпотентний отримувач, що пам'ятає номери (**inbox**) у транзакції зі своєю дією.

Замість окремого процесу можна читати журнал самої бази (CDC): він уже містить усе закомічене в правильному порядку.

```js
import { Sim } from "./sim.mjs";

const trial = (seed, mode, dedupe) => {
  const sim = new Sim({ seed, loss: 0.1, twice: 0.1 });
  sim.add("shop", (ctx) => {
    const { disk } = ctx;
    disk.orders ??= [];
    disk.outbox ??= [];
    const ship = () => {
      disk.outbox.forEach((id) => ctx.send("stock", { id }));
      ctx.after(30, ship);
    };
    ctx.after(1, ship);
    return {
      order(id) {
        if (mode === "outbox") return void (disk.orders.push(id), disk.outbox.push(id));
        const steps = [() => disk.orders.push(id), () => ctx.send("stock", { id })];
        if (mode === "event first") steps.reverse();
        steps[0]();
        ctx.after(2, steps[1]);
      },
      receive: (_, { ack }) => (disk.outbox = disk.outbox.filter((id) => id !== ack)),
    };
  });
  sim.add("stock", ({ disk, send }) => {
    disk.taken ??= [];
    return { receive: (from, { id }) => ((dedupe && disk.taken.includes(id)) || disk.taken.push(id), send(from, { ack: id })) };
  });
  for (let i = 0; i < 50; i++) sim.at(i * 20 + sim.int(20), () => sim.node("shop")?.order(i));
  for (let i = 0; i < 12; i++) sim.at(sim.int(1000), () => {
    const id = sim.pick(["shop", "stock"]);
    sim.crash(id);
    sim.after(15, () => sim.start(id));
  });
  sim.run(3000);
  const [orders, taken] = [sim.hosts.get("shop").disk.orders, sim.hosts.get("stock").disk.taken];
  return { "order without event": orders.filter((id) => !taken.includes(id)).length, "event without order": new Set(taken.filter((id) => !orders.includes(id))).size, "taken twice": taken.length - new Set(taken).size };
};
const report = (...args) => Array.from({ length: 300 }, (_, i) => trial(i + 1, ...args)).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])));
console.table({ "base, then event": report("base first", true), "event, then base": report("event first", true), "outbox": report("outbox", false), "outbox + inbox": report("outbox", true) });
```

```text
┌──────────────────┬─────────────────────┬─────────────────────┬─────────────┐
│ (index)          │ order without event │ event without order │ taken twice │
├──────────────────┼─────────────────────┼─────────────────────┼─────────────┤
│ base, then event │ 2548                │ 0                   │ 0           │
│ event, then base │ 2308                │ 229                 │ 0           │
│ outbox           │ 0                   │ 0                   │ 3892        │
│ outbox + inbox   │ 0                   │ 0                   │ 0           │
└──────────────────┴─────────────────────┴─────────────────────┴─────────────┘
```

## 3. Сага

**Сага** (Ґарсія-Моліна, Салем, 1987) — ланцюг локальних транзакцій T₁ … Tₙ, де кожна має **компенсацію** Cᵢ. Упав крок k — виконуємо Cₖ₋₁ … C₁.

Компенсація — не відкат. Гроші не «ніколи не знімали», а **повернули**: у виписці два рядки. Лист не повернеш — лише надішлеш «вибачте».

Кроки бувають трьох видів, і це диктує порядок:

1. **Скасовні** — спершу: резерв, холд коштів.
2. **Поворотний** (pivot) — після нього лише вперед: справжнє списання.
3. **Повторювані** — в кінці: мусять колись удатися (лист, нарахування балів).

**Оркестрація:** диригент знає весь план і зберігає, де він є. Видно, легко лагодити. **Хореографія:** сервіси слухають події один одного. Гарно для двох-трьох кроків; далі ніхто не може сказати, де замовлення № 42.

### Три пастки, про які мовчать підручники

- **Тиша на кроці k.** Виконано чи ні? Невідомо — отже, компенсувати треба **й сам крок k**, а не лише попередні.
- **Скасування обігнало дію.** «Скасуй» прийшло, коли «зроби» ще їде. Сервіс каже «нема чого скасовувати», а тоді надходить «зроби» — і товар зарезервовано навіки. Скасування невідомого мусить лишити **слід**: «цього не робити».
- **Диригент упав.** Стан саги — на диску, крок записано **до** наступного листа.

`saga.mjs`

```js
export const service = ({ refuses = () => false, tomb = true }) => (ctx) => {
  const { disk } = ctx;
  return {
    receive(from, { act, undo }) {
      if (act !== undefined) {
        disk[act] ??= refuses(act) ? "refused" : "done";
        return ctx.send(from, { id: act, state: disk[act] });
      }
      if (disk[undo] === "done" || (tomb && disk[undo] === undefined)) disk[undo] = "undone";
      ctx.send(from, { id: undo, state: disk[undo] === "refused" ? "refused" : "undone" });
    },
  };
};
export const conductor = ({ steps, patience = 120, undoCurrent = true, durable = true }) => (ctx) => {
  if (!durable) ctx.disk.sagas = {};
  const sagas = (ctx.disk.sagas ??= {});
  const push = (id) => {
    const s = sagas[id];
    if (!s || s.state !== "running") return;
    if (!s.back && ctx.now() - s.since > patience) retreat(id, undoCurrent ? s.at : s.at - 1);
    if (s.state !== "running") return;
    ctx.send(steps[s.at], s.back ? { undo: id } : { act: id });
    ctx.after(30, () => push(id));
  };
  const retreat = (id, from) => {
    const s = sagas[id];
    Object.assign(s, { back: true, at: from });
    if (from < 0) s.state = "cancelled";
  };
  for (const id of Object.keys(sagas)) ctx.after(1, () => push(id));
  return {
    begin(id) {
      sagas[id] = { at: 0, back: false, state: "running", since: ctx.now() };
      push(id);
    },
    receive(from, { id, state }) {
      const s = sagas[id];
      if (!s || s.state !== "running" || steps[s.at] !== from) return;
      if (s.back) {
        if (state === "done") return;
        if (--s.at < 0) s.state = "cancelled";
        else ctx.send(steps[s.at], { undo: id });
      } else if (state === "refused" || state === "undone") retreat(id, s.at - 1);
      else if (state === "done") {
        s.since = ctx.now();
        if (++s.at === steps.length) s.state = "finished";
        else ctx.send(steps[s.at], { act: id });
      }
    },
  };
};
```

```js
import { Sim } from "./sim.mjs";
import { conductor, service } from "./saga.mjs";

const trial = (seed, { tomb, ...options }) => {
  const steps = ["pay", "stock", "courier"];
  const sim = new Sim({ seed, loss: 0.25, twice: 0.1, delay: [1, 90] });
  for (const name of steps) sim.add(name, service({ tomb, refuses: (id) => (Number(id.slice(1)) * 7 + name.length) % 10 === 0 }));
  sim.add("boss", conductor({ steps, ...options }));
  const ids = Array.from({ length: 30 }, (_, i) => `o${i}`);
  ids.forEach((id, i) => sim.at(i * 30, () => sim.node("boss")?.begin(id)));
  for (let t = 50; t < 900; t += 200) sim.at(t + sim.int(150), () => (sim.crash("boss"), sim.after(40, () => sim.start("boss"))));
  sim.run(10_000);
  const count = { finished: 0, cancelled: 0, "half done": 0 };
  for (const id of ids) {
    const done = steps.filter((name) => sim.hosts.get(name).disk[id] === "done").length;
    count[done === 3 ? "finished" : done ? "half done" : "cancelled"]++;
  }
  return count;
};
const report = (options) => Array.from({ length: 200 }, (_, i) => trial(i + 1, options)).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])));
console.table({ "correct": report({}), "silent step is not undone": report({ undoCurrent: false }), "undo leaves no trace": report({ tomb: false }), "conductor keeps state in memory": report({ durable: false }) });
```

```text
┌─────────────────────────────────┬──────────┬───────────┬───────────┐
│ (index)                         │ finished │ cancelled │ half done │
├─────────────────────────────────┼──────────┼───────────┼───────────┤
│ correct                         │ 1071     │ 4929      │ 0         │
│ silent step is not undone       │ 1076     │ 2201      │ 2723      │
│ undo leaves no trace            │ 1070     │ 4929      │ 1         │
│ conductor keeps state in memory │ 363      │ 2069      │ 3568      │
└─────────────────────────────────┴──────────┴───────────┴───────────┘
```

«Half done» — це списані гроші без товару. Дві пастки дають їх тисячами. А «скасування без сліду» схибило **один раз** на шість тисяч саг: тест із сотнею замовлень сказав би, що все гаразд.

## 4. Без ізоляції

Сага дає атомарність «колись», але не ізоляцію: усі бачать проміжне. Двоє зарезервують останній квиток, а тоді один скасує — і третьому вже відмовили дарма. Засоби:

- **Статус замість факту:** «очікує оплати», а не «оплачено». Це **семантичний замок**: інші бачать і поводяться обережно.
- **Резерв зі строком:** місце тримаємо 15 хвилин. Диригент загинув — резерв сам розтане.
- **Комутативні зміни:** «+5», а не «= 37».
- **Перечитати** перед поворотним кроком: чи не змінилося те, на що спираємося.

Схема **TCC** (try — confirm — cancel) — сага, де перший крок скрізь «резерв зі строком».

## 5. Де це живе

Рушії довгих процесів (Temporal, AWS Step Functions, Camunda) — це диригент, написаний раз і назавжди. Temporal зберігає **журнал** результатів кожного кроку й після падіння програє вашу функцію заново, підставляючи старі результати. Тому код процесу мусить бути **детермінованим** — те саме правило, що в [[06 Розсилання і порядок]].

## Ключовий приклад: оплата — 200 мс, далі тиша. Повторити, скасувати чи чекати?

**Спосіб 1 — повторити з новим номером.** Якщо перша вдалася — дві оплати.

**Спосіб 2 — скасувати попередні кроки й забути.** Якщо перша вдалася — гроші знято, замовлення нема.

**Спосіб 3 — з тим самим ключем:** повторювати, доки не стане відомо; вичерпали терпіння — скасувати **її саму**, повторюючи скасування до відповіді.

```js
const worlds = { "request lost": { done: 0, late: false }, "answer lost": { done: 1, late: false }, "request is late": { done: 0, late: true } };
const plans = {
  "retry, new id": ({ done, late }) => done + 1 + late,
  "forget it": ({ done, late }) => done + late,
  "retry, same id": () => 1,
  "undo with a trace": () => 0,
};
console.log("payments taken in each world (an order needs exactly 1, a cancelled one exactly 0):");
console.table(Object.fromEntries(Object.entries(plans).map(([name, plan]) => [name, Object.fromEntries(Object.entries(worlds).map(([w, x]) => [w, plan(x)]))])));
```

```text
payments taken in each world (an order needs exactly 1, a cancelled one exactly 0):
┌───────────────────┬──────────────┬─────────────┬─────────────────┐
│ (index)           │ request lost │ answer lost │ request is late │
├───────────────────┼──────────────┼─────────────┼─────────────────┤
│ retry, new id     │ 1            │ 2           │ 2               │
│ forget it         │ 0            │ 1           │ 1               │
│ retry, same id    │ 1            │ 1           │ 1               │
│ undo with a trace │ 0            │ 0           │ 0               │
└───────────────────┴──────────────┴─────────────┴─────────────────┘
```

**Урок:** добрий план дає **однакове** число в усіх світах, яких ви не розрізняєте.

## Кілька способів зрозуміти

- **Подорож:** квиток, готель, авто. Авто нема — здаємо готель, тоді квиток. Дзвінок у готель «скасуйте» має спрацювати, навіть якщо бронь ще не дійшла.
- **Бухгалтерія:** помилку не витирають, а сторнують новим рядком.
- **Ключ ідемпотентності — номер квитанції:** скільки разів не показуй, товар один.

## Передбачте

1. Компенсація не вдається (рахунок закрито). Що далі?

*Міркування:* повторювати, а після межі — людині. Сага мусить мати стан «потребує уваги», а не зникати.

2. Чи можна ключ ідемпотентності порахувати як хеш запиту?

*Міркування:* небезпечно: дві справжні однакові покупки кави стануть однією.

3. Чому inbox пишуть у транзакції з дією, а не до неї?

*Міркування:* записали номер, упали, дію не зробили — повтор буде відкинуто, подію втрачено.

## Типові помилки

| Помилка | Правильно |
|---|---|
| записати в базу й надіслати подію | outbox або CDC |
| новий ключ на кожну спробу | один на намір |
| компенсувати лише «відомо виконані» | і той, що мовчить |
| скасування невідомого — ігнорувати | лишити слід |
| лист клієнтові на початку | після поворотного кроку |

## Шпаргалка

- Повтор + ключ + запис разом із дією = рівно один **ефект**.
- Outbox → не менш як раз → inbox.
- Сага: скасовні → поворотний → повторювані.
- Тиша ≠ ні. Скасування може обігнати дію.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього ідемпотентне: `PUT /user/7`, `POST /orders`, `DELETE /user/7`, «збільшити на 1»?

**2.** Розставте кроки: лист клієнтові, резерв товару, списання, холд коштів.

**3.** Що лежить в outbox і хто звідти стирає?

### Рівень 2. Розуміння

**4.** Чому «рівно раз» доставити неможливо, а «рівно один ефект» — можна?

**5.** Чому CDC надійніше за «відправити подію після COMMIT»?

**6.** У чому небезпека саги для звітів?

### Рівень 3. Застосування

**7.** Спрогнозуйте: сага з 5 кроків, кожен відмовляє в 2 %. Яка частка саг скасується?

```js
console.log(`${(100 * (1 - 0.98 ** 5)).toFixed(1)}%`);
```

**8.** Напишіть резерв зі строком: місце звільняється саме.

```js
const room = (size, hold) => {
  const held = new Map();
  const sold = new Set();
  const free = (now) => size - sold.size - [...held.values()].filter((until) => until > now).length;
  return {
    reserve: (id, now) => (held.get(id) > now || free(now) > 0) && Boolean(held.set(id, now + hold)),
    confirm: (id, now) => held.get(id) > now && held.delete(id) && Boolean(sold.add(id)),
  };
};
const hall = room(1, 15);
console.log(hall.reserve("ann", 0), hall.reserve("bob", 5), hall.reserve("bob", 16), hall.confirm("ann", 17), hall.confirm("bob", 20));
```

**9.** Детермінований процес із журналом: після падіння функція виконується знову, але зовнішні виклики — ні.

```js
const execute = (workflow, log, crashAt) => {
  let i = 0;
  const call = (name, effect) => {
    if (i < log.length) return log[i++].result;
    if (i === crashAt) throw new Error("power off");
    const result = effect();
    log.push({ name, result });
    i++;
    return result;
  };
  return workflow(call);
};
let charged = 0;
const order = (call) => {
  const pay = call("pay", () => ++charged);
  const box = call("stock", () => `box for payment ${pay}`);
  return call("ship", () => `${box} sent`);
};
const log = [];
for (const crashAt of [1, 2, -1]) {
  try {
    console.log(execute(order, log, crashAt), "| charged", charged);
  } catch ({ message }) {
    console.log(message, "after", log.length, "steps");
  }
}
```

### Відповіді

1. PUT і DELETE. Стан після другого разу той самий, хоча код відповіді може відрізнятися.

2. Холд коштів, резерв товару, списання (поворотний), лист.

3. Події, записані тією самою транзакцією, що й зміна. Стирає чи позначає відправник — після підтвердження від черги.

4. Доставка впирається у двох генералів: відправник не знає, чи дійшло. Ефект рахує отримувач, і він може запам'ятати номер разом із дією.

5. Журнал бази містить подію рівно тоді, коли транзакція закомічена. Після COMMIT програма може впасти, а журнал нікуди не дінеться.

6. Звіт бачить проміжне: холд є, резерву нема. Рахуйте за статусами, а не за наявністю рядків.

7. `9.6%` — скасування — звичайний шлях, а не виняток; його тестують так само, як успішний.

8. `true false true false true` — Ann не встигла: підтвердження після строку мусить **відмовити**, інакше місце продано двічі.

9. Вивід:

   ```text
   power off after 1 steps
   power off after 2 steps
   box for payment 1 sent | charged 1
   ```

   Результати кроків беруться з журналу. Між дією та її записом усе ще є щілина, тому кроки теж мають бути ідемпотентні.
