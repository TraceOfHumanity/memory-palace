# Chain of Responsibility — патерн «ланцюг обробників»

Запит приходить на сервер. Його треба записати в журнал, перевірити, чи не зачасто, упізнати користувача, розібрати тіло, перевірити права — і лише тоді виконати. Зібрати все в одній функції можна, але тоді кожен обробник починатиметься з тих самих тридцяти рядків. Chain of Responsibility ставить їх у ряд: кожна ланка робить своє й вирішує, чи пускати далі.

Пов'язані нотатки: [decorator](decorator.md), [command](command.md), [strategy](strategy.md), [[05 Композиція і функції вищого порядку]] (`compose` для middleware), [[06.1-middleware]], [[Патерни — зміст]].

---

## 1. Що таке Chain of Responsibility

Chain of Responsibility — поведінковий патерн: запит іде вздовж ланцюга обробників, і кожен вирішує — обробити, передати далі або зробити й те, і те. Той, хто надсилає, не знає, хто відповість.

Розклеюються дві речі: **надіслати** й **відповісти**. Поки їх двоє, звичайний виклик кращий. Ланцюг має сенс, коли перелік тих, хто може відповісти, відомий не тому, хто питає: його складають в іншому місці, міняють за налаштуванням, доповнюють плагінами.

## 2. Два різновиди

| | Перший, хто зміг | Усі по черзі |
|---|---|---|
| Приклад | підтримка, пошук у кеші | middleware, перевірки |
| Далі йде | коли **не** зміг | коли все гаразд |
| Нагадує | `??`, `if … else if` | вкладені обгортки |

Різниця глибша, ніж здається. У першому різновиді ланки — **суперники**: відповість одна. У другому — **співробітники**: кожна додає своє. Сплутати їх легко: `return` замість `next()` у middleware перетворює співробітника на суперника, і решта ланцюга мовчки не виконується.

## 3. Перший, хто зміг

Класична форма — зв'язані об'єкти:

```js
class Handler {
  #next = null;
  then(next) {
    this.#next = next;
    return next;
  }
  handle(request) {
    return this.#next ? this.#next.handle(request) : `nobody can approve ${request.sum}`;
  }
}
class Approver extends Handler {
  constructor(name, limit) {
    super();
    Object.assign(this, { title: name, limit });
  }
  handle(request) {
    return request.sum <= this.limit
      ? `${this.title} approved ${request.sum}`
      : super.handle(request);
  }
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
const firstOf =
  (...handlers) =>
  (request) => {
    for (const h of handlers) {
      const result = h(request);
      if (result !== undefined) return result;
    }
    throw new Error("no handler");
  };
const fromEnv = (env) => (key) => env[key.toUpperCase()];
const fromObject = (o) => (key) => o[key];
const config = firstOf(
  fromEnv({ PORT: "8080" }),
  fromObject({ host: "example.com" }),
  fromObject({ host: "localhost", port: 3000, debug: false }),
);
console.log(config("port"), config("host"), config("debug"));
```

```text
8080 example.com false
```

`undefined` тут означає «не знаю». `debug: false` — чесна відповідь, тому порівнюємо саме з `undefined`, а не на хибність.

Часто ланки першого різновиду мають різну ціну: пам'ять — мікросекунди, диск — мілісекунди, мережа — сотні. Тоді порядок — від дешевого до дорогого, а ланка, що не знала відповіді, може її **запам'ятати** на зворотному шляху. Таким є кожен кеш із рівнями: процесор, браузер, CDN; задача 8 наприкінці саме про нього.

## 4. Усі по черзі: middleware

```js
const compose =
  (...layers) =>
  (final) =>
    layers.reduceRight((next, layer) => (ctx) => layer(ctx, () => next(ctx)), final);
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
const app = compose(
  timing,
  auth,
)(async (ctx) => {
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

## 5. Як `compose` будує ланцюг

Рядок із `reduceRight` короткий, але в ньому вся механіка, тож розгорнімо його. Три шари `a`, `b`, `c` і кінець `f`:

```js
const f = (ctx) => `f(${ctx})`;
const a = (ctx, next) => `a(${next()})`;
const b = (ctx, next) => `b(${next()})`;
const c = (ctx, next) => `c(${next()})`;
const step1 = (ctx) => c(ctx, () => f(ctx));
const step2 = (ctx) => b(ctx, () => step1(ctx));
const step3 = (ctx) => a(ctx, () => step2(ctx));
const compose =
  (...layers) =>
  (final) =>
    layers.reduceRight((next, layer) => (ctx) => layer(ctx, () => next(ctx)), final);
console.log(step3("x"), compose(a, b, c)(f)("x"));
```

```text
a(b(c(f(x)))) a(b(c(f(x))))
```

Починають із кінця, бо кожному шарові треба дати **вже готовий** `next`. Результат — одна функція, яка зовні нічим не відрізняється від `f`. Тому зібраний ланцюг можна знову вкласти в інший ланцюг: так роутер із власними шарами стає одним шаром застосунку.

Звідси ж видно, що стек викликів справді вкладений: `a` ще не скінчилася, коли працює `f`. Через це `try … catch` навколо `await next()` у найпершому шарі ловить помилки **всіх** наступних, а змінна `start`, оголошена до `next()`, жива після нього.

## 6. Дві угоди: Koa і Express

Бібліотеки по-різному відповіли на питання «що таке `next`».

| | `next()` у Koa, Hono | `next()` в Express |
|---|---|---|
| Що повертає | проміс решти ланцюга | нічого корисного |
| Код після `next()` | виконується, коли решта скінчилася | одразу, решта може ще працювати |
| Помилка | звичайний виняток, `try … catch` | `next(err)`, окремі обробники з чотирма параметрами |
| Виміряти час | дві стрічки навколо `await next()` | подія `finish` у відповіді |

Різницю видно на двох крихітних реалізаціях:

```js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const onion = (...layers) => (ctx) => {
  const go = async (i) => layers[i]?.(ctx, () => go(i + 1));
  return go(0);
};
const line = (...layers) => (ctx) => {
  const go = (i) => { layers[i]?.(ctx, () => go(i + 1)); };
  go(0);
};
const handler = async (ctx) => { await sleep(5); ctx.log.push("handler done"); };
const timer = async (ctx, next) => { await next(); ctx.log.push("timer stops"); };
for (const build of [onion, line]) {
  const ctx = { log: [] };
  await build(timer, handler)(ctx);
  await sleep(10);
  console.log(build.name, ctx.log);
}
```

```text
onion [ 'handler done', 'timer stops' ]
line [ 'timer stops', 'handler done' ]
```

У «лінії» таймер зупинився раніше за роботу: `await next()` чекав на `undefined`. Той самий код, перенесений між бібліотеками, перестає міряти — без жодної помилки.

## 7. Що ланки передають одна одній

Спільний `ctx` зручний і небезпечний: кожен може дописати що завгодно, а залежність між ланками ніде не записана. Допомагають три звички.

**Одне ім'я — один власник.** `ctx.user` пише лише вхід; решта читає.

**Перевіряти при складанні, а не при запиті.** Якщо ланка каже, чого потребує і що дає, помилковий порядок видно на старті:

```js
const layer = (name, { needs = [], gives = [] } = {}) => ({ name, needs, gives });
const check = (layers) => {
  const have = new Set();
  for (const { name, needs, gives } of layers) {
    const missing = needs.filter((n) => !have.has(n));
    if (missing.length) throw new Error(`"${name}" needs ${missing.join(", ")}, put it later`);
    gives.forEach((g) => have.add(g));
  }
  return layers.map((l) => l.name).join(" → ");
};
const session = layer("session", { gives: ["user"] });
const roles = layer("roles", { needs: ["user"], gives: ["can"] });
const body = layer("body", { gives: ["body"] });
console.log(check([session, roles, body]));
try {
  check([roles, session]);
} catch (e) {
  console.log(e.message);
}
```

```text
session → roles → body
"roles" needs user, put it later
```

**Не міняти, а передати нове.** `next({ ...ctx, user })` замість присвоєння: тоді ланка бачить лише те, що отримала, і паралельні запити не зачеплять одне одного.

## 8. У браузері ланцюг готовий

Подія спливає від кнопки до `document`, а кожен предок може обробити й спинити через `stopPropagation`. Ланцюг прототипів — теж: властивість шукають у об'єкті, тоді вище й вище.

Дві різні зупинки варто розрізняти: `stopPropagation` не пускає подію до **наступного вузла**, але решта слухачів цього самого вузла спрацює; `stopImmediatePropagation` спиняє і їх. Обидві ламають чужий код, якому подія потрібна вище (закриття меню, статистика), тому замість зупинки частіше позначають: `event.defaultPrevented` каже «хтось уже обробив». Це рішення на користь другого різновиду: усі бачать запит, але знають, що відповідь є. Докладніше — [[04 Події]].

## 9. Порядок: як його виводять

Список «журнал, помилки, межа, вхід, права, тіло, обробник» не треба завчати, кожна пара має причину.

- **Журнал зовні всього**: він має бачити й відмови.
- **Перехоплення помилок одразу під ним**: журнал запише вже готову відповідь 500, а не виняток.
- **Межа частоти до входу**: перевірка пароля навмисне повільна, і без межі її легко завантажити.
- **Вхід до прав**: права питають «чиї?».
- **Права до розбору великого тіла**: навіщо приймати 50 МБ від того, кому не можна.
- **Перевірка даних останньою**: вона вже про зміст, а не про того, хто прийшов.

Загальне правило: **спершу дешеве й те, що відсіює; потім дороге й те, що потребує попереднього**.

## 10. Небезпеки

- **Ніхто не відповів.** Останнім ставте обробник за замовчуванням: 404 або виняток, а не тишу.
- **Забули `await next()`.** Відповідь піде раніше, ніж упаде помилка.
- **Прихована залежність.** Обробник чекає `ctx.user`, який кладе попередній. Переставили — зламалося. Перевіряйте явно.
- **Довгий ланцюг важко налагоджувати.** Давайте шарам імена.

## Ключовий приклад: чи можна зробити знижку

Знижку просять на касі. Касир може до 5%, менеджер до 15%, директор до 40%. На товари з розпродажу — ніколи.

**Спосіб 1. Одна функція.**

```js
const approve = ({ percent, onSale }) => {
  if (onSale) return "refused: already on sale";
  if (percent <= 5) return "cashier";
  if (percent <= 15) return "manager";
  if (percent <= 40) return "director";
  return "refused: too much";
};
console.log([{ percent: 3 }, { percent: 12 }, { percent: 60 }, { percent: 3, onSale: true }].map(approve));
```

```text
[
  'cashier',
  'manager',
  'refused: too much',
  'refused: already on sale'
]
```

Для сталих правил — найкраще: шість рядків, усе видно. Патерн тут ще не потрібен.

**Спосіб 2. Масив ланок.**

```js
const level = (who, limit) => ({ percent }) => (percent <= limit ? who : undefined);
const noSale = ({ onSale }) => (onSale ? "refused: already on sale" : undefined);
const firstOf = (...links) => (request) => {
  for (const link of links) {
    const answer = link(request);
    if (answer !== undefined) return answer;
  }
  return "refused: too much";
};
const shop = firstOf(noSale, level("cashier", 5), level("manager", 15), level("director", 40));
const kiosk = firstOf(level("owner", 50));
console.log(shop({ percent: 12 }), "|", shop({ percent: 3, onSale: true }), "|", kiosk({ percent: 12 }));
```

```text
manager | refused: already on sale | owner
```

Тепер ланцюг — **дані**: у кіоску інший, у неділю без менеджера — ще інший.

**Спосіб 3. Ланцюг, що пояснює.**

```js
const level = (who, limit) => ({
  name: who,
  answer: ({ percent }) => (percent <= limit ? `approved by ${who}` : undefined),
});
const traced =
  (...links) =>
  (request) => {
    const asked = [];
    for (const { name, answer } of links) {
      asked.push(name);
      const result = answer(request);
      if (result !== undefined) return { result, asked };
    }
    return { result: "refused", asked };
  };
const shop = traced(level("cashier", 5), level("manager", 15), level("director", 40));
console.log(shop({ percent: 12 }), shop({ percent: 60 }));
```

```text
{ result: 'approved by manager', asked: [ 'cashier', 'manager' ] } { result: 'refused', asked: [ 'cashier', 'manager', 'director' ] }
```

**Урок:** ланцюг купують заради **зміни складу** без правки коду. Поки склад сталий, `if` чесніший. Щойно ланок багато, додайте сліди: питання «чому відмовлено?» поставлять обов'язково.

## Кілька способів зрозуміти

- **Технічна підтримка.** Перша лінія, друга, інженер: питання йде далі, поки хтось не впорається.
- **Цибуля.** Запит проходить шари до серцевини, відповідь — ті самі шари назад.
- **`??` на стероїдах.** `a() ?? b() ?? c()` — ланцюг першого різновиду, записаний мовою.
- **Сита одне під одним.** Кожне затримує своє.
- **Вкладені обгортки.** Другий різновид — це [декоратори](decorator.md), складені списком.

## Передбачте

**1.** `config("debug")`, де в першому джерелі `debug: undefined` записано явно, а в другому `true`. Що поверне `firstOf` із розділу 3?

*Міркування:* `true`: `undefined` означає «не знаю», і відрізнити «немає» від «записано `undefined`» неможливо. Якщо різниця важлива, ланка повертає `{ found, value }`.

**2.** Шар робить `next()` без `await`, а обробник кидає помилку через 10 мс. Хто її зловить?

*Міркування:* ніхто: проміс відкинуто, а на нього ніхто не чекає. Node завершить процес через `unhandledRejection`, хоча зовні є `try … catch`.

**3.** Ланку кешу поставили **перед** перевіркою прав. Що станеться?

*Міркування:* відповідь, збережена для адміністратора, дістанеться гостеві. Кеш ставлять після прав або додають користувача в ключ.

```js
process.on("unhandledRejection", (e) => console.log("unhandled:", e.message));
const layer = async (ctx, next) => { next(); return "sent"; };
const handler = () => new Promise((_, no) => setTimeout(() => no(new Error("late failure")), 10));
try {
  console.log(await layer({}, handler));
} catch {
  console.log("caught");
}
```

```text
sent
unhandled: late failure
```

## Типові помилки

- **Забутий `await`** перед `next()`.
- **Забутий `next()`** — запит висить, поки не вийде час.
- **Виклик `next()` і після відмови**: відповідь 401 надіслано, а обробник однаково виконався. Після відмови — `return`.
- **Ланцюг без кінця** за замовчуванням.
- **Дані в `ctx` без власника.**
- **Ланцюг для сталих трьох перевірок**, які легше прочитати підряд.

## Шпаргалка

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
   await compose([
     async (c, next) => {
       await next();
       log.push("a");
     },
     async () => log.push("b"),
   ])({});
   await compose([
     async (c, next) => {
       await next();
       await next();
     },
     async () => log.push("c"),
   ])({}).catch((e) => log.push(e.message));
   console.log(log);
   ```

   ```text
   [ 'b', 'a', 'c', 'next() called twice' ]
   ```

8. Один з розв'язків:

   ```js
   const layered =
     (...levels) =>
     async (key) => {
       for (const [i, level] of levels.entries()) {
         const value = await level.get(key);
         if (value === undefined) continue;
         await Promise.all(levels.slice(0, i).map((l) => l.set?.(key, value)));
         return { value, from: level.name };
       }
       return undefined;
     };
   const store = (name, data = new Map()) => ({
     name,
     get: async (k) => data.get(k),
     set: async (k, v) => data.set(k, v),
   });
   const get = layered(store("memory"), store("redis"), {
     name: "db",
     get: async (k) => (k === "a" ? 1 : undefined),
   });
   console.log(await get("a"), await get("a"), await get("z"));
   ```

   ```text
   { value: 1, from: 'db' } { value: 1, from: 'memory' } undefined
   ```
