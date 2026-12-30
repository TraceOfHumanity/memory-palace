# Chain of Responsibility — патерн «ланцюг обробників»

## 1. Що таке Chain of Responsibility

Chain of Responsibility — поведінковий патерн: запит іде вздовж ланцюга обробників, і кожен вирішує — обробити, передати далі або зробити й те, і те. Той, хто надсилає, не знає, хто відповість.

Коли корисно: проміжна обробка HTTP-запитів, підтримка з рівнями, пошук значення в кількох джерелах, перевірки одна за одною.

Пов'язані нотатки: [decorator](decorator.md), [command](command.md), [[05 Композиція і функції вищого порядку]] (`compose` для middleware), [[Патерни — зміст]].

## 2. Два різновиди

| | Перший, хто зміг | Усі по черзі |
|---|---|---|
| Приклад | підтримка, пошук у кеші | middleware, перевірки |
| Далі йде | коли **не** зміг | коли все гаразд |
| Нагадує | `??`, `if … else if` | вкладені обгортки |

## 3. Перший, хто зміг

Класична форма — зв'язані об'єкти:

```js
class Handler {
  #next = null;
  then(next) {
    this.#next = next;
    return next;
  }
  handle(request) { return this.#next ? this.#next.handle(request) : `nobody can approve ${request.sum}`; }
}
class Approver extends Handler {
  constructor(name, limit) {
    super();
    Object.assign(this, { title: name, limit });
  }
  handle(request) { return request.sum <= this.limit ? `${this.title} approved ${request.sum}` : super.handle(request); }
}
const lead = new Approver("lead", 100);
lead.then(new Approver("manager", 1000)).then(new Approver("director", 10000));
for (const sum of [50, 500, 5000, 50000]) console.log(lead.handle({ sum }));
```

```text
lead approved 50
manager approved 500
director approved 5000
nobody can approve 50000
```

У JavaScript зв'язки не потрібні: ланцюг — це **масив**.

```js
const firstOf = (...handlers) => (request) => {
  for (const h of handlers) {
    const result = h(request);
    if (result !== undefined) return result;
  }
  throw new Error("no handler");
};
const fromEnv = (env) => (key) => env[key.toUpperCase()];
const fromObject = (o) => (key) => o[key];
const config = firstOf(fromEnv({ PORT: "8080" }), fromObject({ host: "example.com" }), fromObject({ host: "localhost", port: 3000, debug: false }));
console.log(config("port"), config("host"), config("debug"));
```

```text
8080 example.com false
```

`undefined` тут означає «не знаю». `debug: false` — чесна відповідь, тому порівнюємо саме з `undefined`, а не на хибність.

## 4. Усі по черзі: middleware

```js
const compose = (...layers) => (final) => layers.reduceRight((next, layer) => (ctx) => layer(ctx, () => next(ctx)), final);
const log = [];
const timing = async (ctx, next) => {
  log.push("→ timing");
  await next();
  log.push("← timing");
};
const auth = async (ctx, next) => {
  if (!ctx.user) {
    ctx.status = 401;
    return;
  }
  await next();
};
const app = compose(timing, auth)(async (ctx) => {
  ctx.status = 200;
  log.push("handler");
});
const [good, bad] = [{ user: "ann" }, {}];
await app(good);
await app(bad);
console.log(good.status, bad.status, log);
```

```text
200 401 [ '→ timing', 'handler', '← timing', '→ timing', '← timing' ]
```

Не викликав `next()` — ланцюг обірвано, але зовнішні шари все одно завершили своє: `← timing` є і для відмови. Запит іде всередину, відповідь — назад, тими самими шарами.

**Порядок важить**: журнал і перехоплення помилок зовні, далі межа частоти, вхід, права, розбір тіла, обробник.

## 5. У браузері ланцюг готовий

Подія спливає від кнопки до `document`, а кожен предок може обробити й спинити через `stopPropagation`. Ланцюг прототипів — теж: властивість шукають у об'єкті, тоді вище й вище.

## 6. Небезпеки

- **Ніхто не відповів.** Останнім ставте обробник за замовчуванням: 404 або виняток, а не тишу.
- **Забули `await next()`.** Відповідь піде раніше, ніж упаде помилка.
- **Прихована залежність.** Обробник чекає `ctx.user`, який кладе попередній. Переставили — зламалося. Перевіряйте явно.
- **Довгий ланцюг важко налагоджувати.** Давайте шарам імена.

## Підсумок

- Запит іде вздовж обробників; надсилач не знає, хто відповість.
- Два різновиди: перший, хто зміг, і всі по черзі.
- У JavaScript — масив функцій, а не зв'язані об'єкти.
- Порядок — частина поведінки, кінець ланцюга — обов'язковий.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який різновид: пошук перекладу «мова користувача → англійська → ключ»?

**2.** Що станеться, якщо middleware не викличе `next` і не дасть відповіді?

**3.** Чим відрізняється від [Decorator](decorator.md)?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const chain = [(x) => (x > 10 ? "big" : undefined), (x) => (x === 0 ? 0 : undefined), () => "default"];
const loose = (x) => chain.reduce((r, h) => r || h(x), undefined);
const strict = (x) => chain.reduce((r, h) => r ?? h(x), undefined);
console.log(loose(0), strict(0));
```

**5.** Обробник помилок поставили останнім, і він не ловить нічого. Чому?

**6.** Обробник двічі викликав `next()`. Наслідок?

### Рівень 3. Написати

**7.** `compose`, що забороняє другий `next()`.

**8.** Багаторівневий кеш: знайдене внизу записати у верхні рівні.

### Відповіді

1. Перший, хто зміг.

2. У Express запит повисне до межі часу.

3. Декоратор завжди додає й кличе далі; обробник у ланцюгу має право **спинити**. Механіка схожа, намір інший.

4. `default 0` — `||` прийняв законну відповідь `0` за «не знаю».

5. У ланцюгу з `next` він має обгортати решту, тобто бути **першим**. В Express навпаки: там обробник помилок — окремий вид із чотирма параметрами, і його реєструють наприкінці.

6. Решта ланцюга виконалася двічі. Koa за це кидає помилку.

7. Один з розв'язків:

   ```js
   const compose = (layers) => (ctx) => {
     let last = -1;
     const run = async (i) => {
       if (i <= last) throw new Error("next() called twice");
       last = i;
       await layers[i]?.(ctx, () => run(i + 1));
     };
     return run(0);
   };
   const log = [];
   await compose([async (c, next) => { await next(); log.push("a"); }, async () => log.push("b")])({});
   await compose([async (c, next) => { await next(); await next(); }, async () => log.push("c")])({}).catch((e) => log.push(e.message));
   console.log(log);
   ```

   ```text
   [ 'b', 'a', 'c', 'next() called twice' ]
   ```

8. Один з розв'язків:

   ```js
   const layered = (...levels) => async (key) => {
     for (const [i, level] of levels.entries()) {
       const value = await level.get(key);
       if (value === undefined) continue;
       await Promise.all(levels.slice(0, i).map((l) => l.set?.(key, value)));
       return { value, from: level.name };
     }
     return undefined;
   };
   const store = (name, data = new Map()) => ({ name, get: async (k) => data.get(k), set: async (k, v) => data.set(k, v) });
   const get = layered(store("memory"), store("redis"), { name: "db", get: async (k) => (k === "a" ? 1 : undefined) });
   console.log(await get("a"), await get("a"), await get("z"));
   ```

   ```text
   { value: 1, from: 'db' } { value: 1, from: 'memory' } undefined
   ```
