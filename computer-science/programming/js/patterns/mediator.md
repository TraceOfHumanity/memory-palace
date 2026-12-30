# Mediator — патерн «посередник»

## 1. Що таке Mediator

Mediator — поведінковий патерн: частини не звертаються одна до одної напряму, а повідомляють **посередника**, і вже він вирішує, що має статися далі. Правила взаємодії збираються в одному місці.

Коли корисно: форма, де поля впливають одне на одне; кімната чату; кілька віджетів на сторінці; літаки й диспетчер.

Пов'язані нотатки: [observer](observer.md), [facade](facade.md), [command](command.md), [state](state.md), [[Патерни — зміст]].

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

## 4. Кімната чату

```js
class Room {
  #members = new Map();
  join(user) {
    if (this.#members.has(user.name)) throw new Error("name is taken");
    this.#members.set(user.name, user);
    return {
      say: (text) => this.#deliver(user, [...this.#members.values()].filter((m) => m !== user), text),
      whisper: (to, text) => this.#deliver(user, [this.#members.get(to)].filter(Boolean), text),
      leave: () => this.#members.delete(user.name),
    };
  }
  #deliver(from, to, text) {
    to.filter((m) => !m.blocked?.has(from.name)).forEach((m) => m.receive(from.name, text));
    return to.length;
  }
}
const user = (name, blocked) => ({ name, blocked, receive: (from, text) => console.log(`${name} ← ${from}: ${text}`) });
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

## 5. Шина команд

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

## 6. Mediator, Observer, Facade

| | Хто знає про кого | Хто вирішує |
|---|---|---|
| [Observer](observer.md) | видавець не знає підписників | кожен підписник сам |
| **Mediator** | усі знають посередника | **посередник** |
| [Facade](facade.md) | частини не знають фасад | частини, фасад лише кличе |

Коли реакції **незалежні** (лист, статистика) — події. Коли це **узгоджений процес** із порядком і умовами — посередник: інакше сценарій розсипається по підписниках, і ніде не видно його цілим. Ті самі два підходи між сервісами звуть **хореографією** й **оркестрацією**.

## 7. Небезпека: він знає все

Складність не зникає, а переїжджає. Щоб посередник не став звалищем:

- один на **один сценарій**, а не на застосунок;
- координація в ньому, розрахунки — у чистих функціях;
- частини надсилають **що сталося** (`countryChanged`), а не що робити (`clearCity`).

## Підсумок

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
     { name: "pay", run: async () => ({ payment: "p1" }), undo: async (c) => log.push(`refund ${c.payment}`) },
     { name: "reserve", run: async () => ({ reserve: "r1" }), undo: async (c) => log.push(`release ${c.reserve}`) },
     { name: "ship", run: async (c) => { if (c.city === "Mars") throw new Error("no route"); return { track: "t1" }; }, undo: async () => {} },
   ]);
   console.log(await order({ city: "Kyiv" }));
   console.log(await order({ city: "Mars" }), log);
   ```

   ```text
   { ok: true, city: 'Kyiv', payment: 'p1', reserve: 'r1', track: 't1' }
   { ok: false, failed: 'ship', reason: 'no route' } [ 'release r1', 'refund p1' ]
   ```
