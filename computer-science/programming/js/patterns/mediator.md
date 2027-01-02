# Mediator — патерн «посередник»

У небі над аеропортом двадцять літаків. Якби кожен пілот домовлявся з кожним, вийшло б 190 розмов, і ніхто не бачив би картини цілком. Тому пілоти говорять лише з диспетчером, а він вирішує, хто сідає першим. Складність не зникла — вона **зібрана в одному місці**, де її видно. Mediator робить те саме з частинами програми.

Пов'язані нотатки: [observer](observer.md), [facade](facade.md), [command](command.md), [state](state.md), [[18 Саги, outbox та ідемпотентність]], [[Патерни — зміст]].

---

## 1. Що таке Mediator

Mediator — поведінковий патерн: частини не звертаються одна до одної напряму, а повідомляють **посередника**, і вже він вирішує, що має статися далі. Правила взаємодії збираються в одному місці.

Ключове слово — **взаємодії**. У кожної частини є своя робота (поле тримає текст, літак летить), і є правила, які не належать жодній із них окремо: «якщо змінилася країна, місто треба вибрати наново». Куди записати таке правило? У полі країни йому не місце: країна не мусить знати про місто. У полі міста — теж. Це правило **про двох**, і посередник — дім для таких правил.

## 2. Проблема: кожен знає кожного

```js
const links = (n) => (n * (n - 1)) / 2;
console.log([3, 5, 10, 20].map((n) => `${n} parts: ${links(n)} links direct, ${n} with mediator`));
```

```text
[
  '3 parts: 3 links direct, 3 with mediator',
  '5 parts: 10 links direct, 5 with mediator',
  '10 parts: 45 links direct, 10 with mediator',
  '20 parts: 190 links direct, 20 with mediator'
]
```

Поле «Країна» очищає «Місто», «Місто» вмикає «Доставку», «Доставка» перераховує «Суму», а «Сума» вмикає кнопку. Жодне поле не можна використати окремо, а відповісти «що станеться, коли змінити країну?» можна, лише прочитавши всі п'ять.

Число зв'язків — не найгірше. Гірше те, що реакції **чіпляються** одна за одну: змінили країну, вона змінила місто, місто змінило доставку. А якщо доставка колись змінить країну («самовивіз лише в Україні»), вийде коло:

```js
const a = { value: 0, set(v) { this.value = v; if (b.value !== v) b.set(v + 1); } };
const b = { value: 0, set(v) { this.value = v; if (a.value !== v) a.set(v + 1); } };
try {
  a.set(1);
} catch (e) {
  console.log(e.name);
}
```

```text
RangeError
```

Кожен окремо поводиться розумно («якщо сусід інший, вирівняй його»), разом вони не спиняться ніколи. Помилки немає в жодній із частин — вона **між** ними, тому її й шукають годинами.

## 3. Реалізація: форма

```js
const field = (name, notify) => ({
  name,
  value: "",
  enabled: true,
  set(value) {
    this.value = value;
    notify(name, value);
  },
});
const createCheckoutForm = (cities) => {
  const rules = {
    country(value) {
      fields.city.value = "";
      fields.city.options = cities[value] ?? [];
      fields.city.enabled = fields.city.options.length > 0;
    },
    city() {},
    agree() {},
  };
  const update = () => {
    submit.enabled = Boolean(fields.country.value && fields.city.value && fields.agree.value);
  };
  const notify = (name, value) => {
    rules[name](value);
    update();
  };
  const fields = Object.fromEntries(["country", "city", "agree"].map((n) => [n, field(n, notify)]));
  const submit = { enabled: false };
  return { fields, submit };
};
const { fields, submit } = createCheckoutForm({ UA: ["Kyiv", "Lviv"] });
fields.country.set("UA");
fields.city.set("Lviv");
fields.agree.set(true);
console.log(submit.enabled, fields.city.options);
fields.country.set("PL");
console.log(submit.enabled, fields.city.enabled);
```

```text
true [ 'Kyiv', 'Lviv' ]
false false
```

`field` не знає ні про країни, ні про кнопку, тож придатне для будь-якої форми. Усі правила читаються підряд.

У React ту саму роль грає **спільний батько**: діти кличуть `onChange`, а він тримає стан і вирішує («підняти стан»).

Порядок тут гарантований: спершу правило поля, потім одне перерахування кнопки. Поля не сповіщають одне одного, тож ланцюга реакцій немає, і кола не буде.

## 4. Дві форми посередника: правила й перерахування

У `createCheckoutForm` працюють два різні механізми, і їх корисно бачити окремо.

**Реакція на зміну**: «коли країна змінилася, очисти місто». Записують, *що зробити*. Легко забути одну з причин: місто треба чистити ще й тоді, коли змінили мову.

**Перерахування**: «кнопка ввімкнена, якщо все заповнено». Записують, *яким має бути підсумок*, і рахують його наново після будь-якої зміни. Забути причину неможливо, бо причин не перелічують.

Звідси порада: **усе, що можна вивести з інших даних, виводьте**, а реакції лишайте для того, що вивести не можна. Та сама форма, переписана майже без реакцій:

```js
const cities = { UA: ["Kyiv", "Lviv"], PL: ["Krakow"] };
const view = ({ country, city, agree }) => {
  const options = cities[country] ?? [];
  const chosen = options.includes(city) ? city : "";
  return { options, city: chosen, canSubmit: Boolean(chosen && agree) };
};
const createForm = (onChange) => {
  let data = { country: "", city: "", agree: false };
  return { set(patch) { data = { ...data, ...patch }; onChange(view(data)); } };
};
const form = createForm((v) => console.log(v));
form.set({ country: "UA" });
form.set({ city: "Lviv", agree: true });
form.set({ country: "PL" });
```

```text
{ options: [ 'Kyiv', 'Lviv' ], city: '', canSubmit: false }
{ options: [ 'Kyiv', 'Lviv' ], city: 'Lviv', canSubmit: true }
{ options: [ 'Krakow' ], city: '', canSubmit: false }
```

Рядка «очисти місто» немає зовсім: Львова немає серед польських міст, тож він просто не дійсний. Повернете `UA` — вибір повернеться. Це та сама думка, що стоїть за React: стан у спільного батька, решта — функція від нього.

## 5. Кімната чату

```js
class Room {
  #members = new Map();
  join(user) {
    if (this.#members.has(user.name)) throw new Error("name is taken");
    this.#members.set(user.name, user);
    return {
      say: (text) =>
        this.#deliver(
          user,
          [...this.#members.values()].filter((m) => m !== user),
          text,
        ),
      whisper: (to, text) => this.#deliver(user, [this.#members.get(to)].filter(Boolean), text),
      leave: () => this.#members.delete(user.name),
    };
  }
  #deliver(from, to, text) {
    to.filter((m) => !m.blocked?.has(from.name)).forEach((m) => m.receive(from.name, text));
    return to.length;
  }
}
const user = (name, blocked) => ({
  name,
  blocked,
  receive: (from, text) => console.log(`${name} ← ${from}: ${text}`),
});
const room = new Room();
const ann = room.join(user("Ann"));
room.join(user("Bo", new Set(["Eve"])));
const eve = room.join(user("Eve"));
ann.say("hi");
eve.say("buy now");
ann.whisper("Bo", "secret");
```

```text
Bo ← Ann: hi
Eve ← Ann: hi
Ann ← Eve: buy now
Bo ← Ann: secret
```

Блокування, історія, межа частоти — усе додається в кімнаті, а учасники лишаються простими. І жоден не має посилання на іншого.

Зауважте, що `join` повертає **обмежений** об'єкт: сказати, шепнути, вийти. Учасник не отримує всієї кімнати й не може вигнати іншого. Посередник — зручне місце й для таких меж.

## 6. Шина команд

На сервері посередником звуть об'єкт, що зводить команду з **одним** обробником і накладає спільне:

```js
const createBus = (...middleware) => {
  const handlers = new Map();
  return {
    register(type, handler) {
      if (handlers.has(type)) throw new Error(`${type} already has a handler`);
      handlers.set(type, handler);
    },
    send(command) {
      const handler = handlers.get(command.type);
      if (!handler) throw new Error(`no handler for ${command.type}`);
      return middleware.reduceRight((next, m) => (c) => m(c, next), handler)(command);
    },
  };
};
const log = async (c, next) => {
  const r = await next(c);
  console.log(`${c.type} ok`);
  return r;
};
const auth = (c, next) => (c.user ? next(c) : Promise.reject(new Error("unauthorized")));
const bus = createBus(log, auth);
bus.register("createPost", async ({ title }) => ({ id: 1, title }));
console.log(await bus.send({ type: "createPost", title: "Tea", user: "ann" }));
await bus.send({ type: "createPost", title: "Tea" }).catch((e) => console.log(e.message));
```

```text
createPost ok
{ id: 1, title: 'Tea' }
unauthorized
```

Ціна: за викликом `bus.send({ type })` не перейти до визначення одним клацанням. У невеликому проєкті звичайний імпорт функції кращий.

Проміжні шари (`log`, `auth`) — це [chain of responsibility](chain-of-responsibility.md), а сама команда — [command](command.md). Посередник тут найпростіший: він лише знаходить адресата. Чому тоді не прямий виклик? Бо шина дає **одну точку**, крізь яку проходить усе: журнал, права, транзакція, повтор. Якщо спільного немає, шина — зайвий поворот.

## 7. Mediator, Observer, Facade

| | Хто знає про кого | Хто вирішує |
|---|---|---|
| [Observer](observer.md) | видавець не знає підписників | кожен підписник сам |
| **Mediator** | усі знають посередника | **посередник** |
| [Facade](facade.md) | частини не знають фасад | частини, фасад лише кличе |

Коли реакції **незалежні** (лист, статистика) — події. Коли це **узгоджений процес** із порядком і умовами — посередник: інакше сценарій розсипається по підписниках, і ніде не видно його цілим. Ті самі два підходи між сервісами звуть **хореографією** й **оркестрацією**.

## 8. Процес у часі: оркестратор

Найкорисніший посередник у серверному коді веде **процес**, що триває хвилини або дні: оплатили → зарезервували → відправили. Події приходять із різних боків, іноді не по порядку, іноді двічі, а програма може перезапуститися посередині. Отже, стан процесу має бути явним і записаним:

```js
const createProcess = (store, send) => {
  const rules = {
    new: { orderPlaced: (p, e) => [{ ...p, step: "awaitingPayment", sum: e.sum }, [["charge", e.sum]]] },
    awaitingPayment: {
      paid: (p) => [{ ...p, step: "awaitingStock" }, [["reserve"]]],
      paymentFailed: (p) => [{ ...p, step: "cancelled" }, [["notify", "payment failed"]]],
    },
    awaitingStock: {
      reserved: (p) => [{ ...p, step: "done" }, [["ship"]]],
      outOfStock: (p) => [{ ...p, step: "cancelled" }, [["refund", p.sum], ["notify", "out of stock"]]],
    },
    done: {},
    cancelled: {},
  };
  return (event) => {
    const process = store.get(event.order) ?? { step: "new" };
    const rule = rules[process.step][event.type];
    if (!rule) return `${event.type} ignored in ${process.step}`;
    const [next, commands] = rule(process, event);
    store.set(event.order, next);
    commands.forEach((c) => send(event.order, ...c));
    return next.step;
  };
};
const sent = [];
const handle = createProcess(new Map(), (order, ...c) => sent.push(c.join(" ")));
for (const e of [
  { order: 1, type: "orderPlaced", sum: 500 },
  { order: 1, type: "paid" },
  { order: 1, type: "paid" },
  { order: 1, type: "outOfStock" },
]) console.log(handle(e));
console.log(sent);
```

```text
awaitingPayment
awaitingStock
paid ignored in awaitingStock
cancelled
[ 'charge 500', 'reserve', 'refund 500', 'notify out of stock' ]
```

Повторне `paid` не зарезервувало товар удруге: у стані `awaitingStock` такої події немає. Це посередник, складений зі [state](state.md) і [command](command.md). Одне не показано: запис стану й відправлення команд мають бути **неподільні**, інакше падіння між ними загубить команду; для цього є outbox.

Порівняйте з хореографією, де склад сам слухає «оплачено», а доставка — «зарезервовано». Додати нового слухача там легше, але відповіді на питання «де зараз замовлення 1 і що буде далі?» не має ніхто.

## 9. Небезпека: він знає все

Складність не зникає, а переїжджає. Щоб посередник не став звалищем:

- один на **один сценарій**, а не на застосунок;
- координація в ньому, розрахунки — у чистих функціях;
- частини надсилають **що сталося** (`countryChanged`), а не що робити (`clearCity`).

## Ключовий приклад: два фільтри й список

Є вибір категорії, поле пошуку, список товарів і лічильник. Зміна категорії скидає пошук.

```js
const goods = [
  { name: "green tea", kind: "drink" },
  { name: "black tea", kind: "drink" },
  { name: "tea pot", kind: "dish" },
];
```

**Спосіб 1. Частини знають одна одну.**

```js
const list = {
  show(kind, text) {
    this.rows = goods.filter((g) => g.kind === kind && g.name.includes(text)).map((g) => g.name);
    counter.set(this.rows.length);
  },
};
const counter = {
  set(n) {
    this.text = `found ${n}`;
  },
};
const search = {
  text: "",
  set(t) {
    this.text = t;
    list.show(category.kind, t);
  },
};
const category = {
  kind: "drink",
  set(k) {
    this.kind = k;
    search.text = "";
    list.show(k, "");
  },
};
search.set("green");
console.log(list.rows, counter.text);
category.set("dish");
console.log(list.rows, counter.text);
```

```text
[ 'green tea' ] found 1
[ 'tea pot' ] found 1
```

Працює, але `list` не можна показати без `counter`, а `category` знає і про пошук, і про список.

**Спосіб 2. Події між частинами.**

```js
const listeners = {};
const on = (type, f) => (listeners[type] ??= []).push(f);
const emit = (type, data) => (listeners[type] ?? []).forEach((f) => f(data));
const state = { kind: "drink", text: "" };
let shown = 0;
const render = () => {
  shown++;
  return goods
    .filter((g) => g.kind === state.kind && g.name.includes(state.text))
    .map((g) => g.name);
};
on("category", (k) => {
  state.kind = k;
  emit("search", "");
});
on("search", (t) => {
  state.text = t;
});
on("category", render);
on("search", render);
emit("category", "dish");
console.log("renders:", shown, render());
```

```text
renders: 2 [ 'tea pot' ]
```

Прямих посилань немає, але список намальовано двічі: категорія спричинила `search`, а далі свою. Хто за ким — видно лише, якщо прочитати всі підписки.

**Спосіб 3. Посередник.**

```js
const createCatalog = (render) => {
  let state = { kind: "drink", text: "" };
  const update = (patch) => {
    state = { ...state, ...patch };
    const rows = goods.filter((g) => g.kind === state.kind && g.name.includes(state.text)).map((g) => g.name);
    render({ rows, counter: `found ${rows.length}`, search: state.text });
  };
  return { categoryChanged: (kind) => update({ kind, text: "" }), searchChanged: (text) => update({ text }) };
};
const catalog = createCatalog((view) => console.log(view));
catalog.searchChanged("green");
catalog.categoryChanged("dish");
```

```text
{ rows: [ 'green tea' ], counter: 'found 1', search: 'green' }
{ rows: [ 'tea pot' ], counter: 'found 1', search: '' }
```

**Урок:** правило «категорія скидає пошук» у першому способі сховане в `category`, у другому — розсипане, у третьому — один рядок. Посередник потрібен тоді, коли є **правила про кількох**; якщо їх немає, досить подій.

## Кілька способів зрозуміти

- **Зірка замість павутини.** Ті самі вершини, `n` ребер замість `n(n − 1) / 2`.
- **Диригент.** Музиканти грають самі, але темп і вступ — його.
- **Дім для правил про двох.** Якщо правило не належить жодній частині, воно належить їхньому посередникові.
- **Функція «подія → що далі».** Без класів посередник — редюсер зі списком дій.

## Передбачте

**1.** До форми з прикладу додають четверте поле, яке впливає лише на кнопку. Скільки рядків зміниться в `field`?

*Міркування:* жодного. Додасться ім'я в переліку й умова в `update`. Саме це й купують патерном.

**2.** Посередник у відповідь на `cityChanged` кличе `fields.city.set("")`, а `set` сповіщає посередника. Що станеться?

*Міркування:* нова подія з того самого поля, і посередник знову викличе `set` — нескінченна рекурсія. Тому у формі вище він присвоює `value` напряму, минаючи сповіщення.

**3.** Оркестратор отримав `reserved` раніше, ніж `paid` (мережа переставила). Що зробить код вище?

*Міркування:* проігнорує `reserved`, а після `paid` попросить склад **ще раз** і чекатиме. Якщо склад відповідає на повтор тим самим, процес дійде кінця; якщо ні — застрягне. Потрібні межа часу й ідемпотентний склад.

## Типові помилки

- **Один посередник на весь застосунок.**
- **Частини, що командують**: `mediator.clearCity()` замість «країну змінено». Тоді рішення знов у частині.
- **Розрахунки всередині** замість чистих функцій поруч.
- **Посередник для двох частин**, одна з яких просто кличе другу.
- **Стан процесу лише в пам'яті**: після перезапуску половина замовлень зависла.
- **Сповіщення на кожну внутрішню зміну** — повторне малювання і кола.

## Шпаргалка

- Зв'язки «кожен із кожним» стають «кожен із посередником».
- Частини прості й придатні деінде; правила — в одному місці.
- Незалежні реакції — Observer, узгоджений сценарій — Mediator.
- Стежте за розміром: один сценарій — один посередник.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки прямих зв'язків між вісьмома частинами? А з посередником?

**2.** Чому диспетчер, а не розмови між пілотами?

**3.** Після реєстрації треба надіслати лист і записати статистику. Події чи посередник?

### Рівень 2. Розібратися

**4.** Чи є помилка в поєднанні?

```js
let depth = 0;
const a = { v: 0, set(v) { this.v = v; if (++depth < 5) mediator("a", v); } };
const b = { v: 0, set(v) { this.v = v; if (++depth < 5) mediator("b", v); } };
const mediator = (from, v) => (from === "a" ? b.set(v + 1) : a.set(v + 1));
a.set(1);
console.log(a.v, b.v, depth);
```

**5.** Чи є Redux посередником?

**6.** Замовлення: оплата → склад → доставка, зі скасуванням при збої. Хореографія чи оркестрація?

**7.** Посередник має 900 рядків. З чого почати?

### Рівень 3. Написати

**8.** Лише один програвач на сторінці грає одночасно.

**9.** Диспетчер ресурсу: видає по одному, решта в черзі.

**10.** Оркестратор замовлення з відкочуванням виконаних кроків.

### Відповіді

1. 28 і 8.

2. Рішення потребує картини **всіх** літаків, а кожен пілот бачить лише свій.

3. Події: реакції незалежні й порядок не важить.

4. `5 4 5` — `a` змінює `b`, а `b` — `a`: коло, яке спинила лише межа. Посередник має міняти стан напряму, без нового повідомлення, або нічого не робити, якщо значення те саме.

5. Радше сховищем зі [спостерігачами](observer.md): рішення приймає редюсер. Спільне — частини не знають одна одної.

6. Оркестрація: порядок і відкочування треба бачити цілими. Сервіси при цьому не знають одне про одного.

7. Винести розрахунки в чисті функції, тоді поділити за сценаріями; стани описати [таблицею](state.md).

8. Один з розв'язків:

   ```js
   const createPlayers = () => {
     let current = null;
     return (name) => {
       const player = {
         name,
         playing: false,
         play() {
           if (current && current !== player) current.playing = false;
           player.playing = true;
           current = player;
         },
         pause() {
           player.playing = false;
           if (current === player) current = null;
         },
       };
       return player;
     };
   };
   const create = createPlayers();
   const [a, b] = [create("a"), create("b")];
   a.play();
   b.play();
   console.log(a.playing, b.playing);
   ```

   ```text
   false true
   ```

9. Один з розв'язків:

   ```js
   const createTower = () => {
     const waiting = [];
     let busy = null;
     const give = () => {
       if (busy || !waiting.length) return;
       busy = waiting.shift();
       busy.resolve(() => {
         busy = null;
         give();
       });
     };
     return { request: (name) => new Promise((resolve) => { waiting.push({ name, resolve }); give(); }) };
   };
   const tower = createTower();
   const log = [];
   const land = async (name, ms) => {
     const release = await tower.request(name);
     log.push(`${name} lands`);
     await new Promise((r) => setTimeout(r, ms));
     log.push(`${name} clear`);
     release();
   };
   await Promise.all([land("A", 10), land("B", 1), land("C", 1)]);
   console.log(log);
   ```

   ```text
   [ 'A lands', 'A clear', 'B lands', 'B clear', 'C lands', 'C clear' ]
   ```
   Літаки не знають одне про одного, і смуга ніколи не зайнята двома.

10. Один з розв'язків:

   ```js
   const saga = (steps) => async (ctx) => {
     const done = [];
     for (const step of steps) {
       try {
         Object.assign(ctx, await step.run(ctx));
         done.push(step);
       } catch (e) {
         for (const s of done.reverse()) await s.undo(ctx);
         return { ok: false, failed: step.name, reason: e.message };
       }
     }
     return { ok: true, ...ctx };
   };
   const log = [];
   const order = saga([
     {
       name: "pay",
       run: async () => ({ payment: "p1" }),
       undo: async (c) => log.push(`refund ${c.payment}`),
     },
     {
       name: "reserve",
       run: async () => ({ reserve: "r1" }),
       undo: async (c) => log.push(`release ${c.reserve}`),
     },
     {
       name: "ship",
       run: async (c) => {
         if (c.city === "Mars") throw new Error("no route");
         return { track: "t1" };
       },
       undo: async () => {},
     },
   ]);
   console.log(await order({ city: "Kyiv" }));
   console.log(await order({ city: "Mars" }), log);
   ```

   ```text
   { ok: true, city: 'Kyiv', payment: 'p1', reserve: 'r1', track: 't1' }
   { ok: false, failed: 'ship', reason: 'no route' } [ 'release r1', 'refund p1' ]
   ```
