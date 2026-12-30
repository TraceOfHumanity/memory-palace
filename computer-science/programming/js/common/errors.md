# Помилки і їх обробка

Програма працює з мережею, диском і людьми, тож щось неодмінно піде не так. Питання не «як уникнути помилок», а «хто про них дізнається, коли і з якими подробицями». Погано оброблена помилка гірша за необроблену: програма вдає, що все гаразд, і псує дані далі. Уся тема тримається на одному поділі: **це зламався світ чи зламався код?**

Пов'язані нотатки: [асинхронність](asynchronous/asynchronous.md), [колбеки](callbacks/callbacks.md), [[06 Як проєктувати функції]], [[04 Чисті функції і побічні дії]], [наслідування](OOP/04-inheritance.md), [фільтри винятків NestJS](../node/nest/06.5-exception-filters.md), [межа помилок у React](../react-js/08-suspense-and-errors.md).

---

## 1. Два різні лиха

| | Збій (очікуване) | Дефект (помилка в коді) |
|---|---|---|
| Приклади | немає мережі, файла, не той пароль, зайняте ім'я | `undefined.name`, забутий `await`, неправильний аргумент |
| Чия вина | нічия, так буває | програміста |
| Що робити | обробити: повторити, запитати, показати | **не ховати**: зупинити дію, записати, виправити код |
| Чи можна продовжувати | так | невідомо: стан міг зіпсуватися |

`try/catch` навколо всього з `console.log(e)` змішує обидва. Мережевий збій залишиться без повтору, а дефект — без виправлення.

## 2. Що таке помилка

`throw` може кинути що завгодно, але кидати треба **лише** об'єкти `Error`: тільки вони мають стек.

```js
const e = new Error("no such user", { cause: "db offline" });
console.log(e.name, "|", e.message, "|", e.cause, "|", typeof e.stack);
console.log(String(e), Object.keys(e), JSON.stringify(e));
for (const bad of ["text", null, { code: 1 }]) {
  try {
    throw bad;
  } catch (x) {
    console.log(x, x?.stack);
  }
}
```

```text
Error | no such user | db offline | string
Error: no such user [] {}
text undefined
null undefined
{ code: 1 } undefined
```

`message`, `stack` і `cause` неперелічувані. Тому `JSON.stringify(error)` дає `{}`, і журнал, що пише JSON, втрачає все. Поля дістають явно (розділ 11).

### Вбудовані типи

| Тип | Коли |
|---|---|
| `TypeError` | значення не того типу: виклик не функції, поле в `undefined` |
| `ReferenceError` | немає такої змінної або вона в мертвій зоні |
| `SyntaxError` | код, JSON чи регулярний вираз не розібрати |
| `RangeError` | тип той, значення поза межами; переповнення стека |
| `URIError` | `decodeURIComponent("%")` |
| `AggregateError` | кілька помилок разом: `Promise.any` |
| `SuppressedError` | помилка під час прибирання після помилки (`using`) |

```js
const tries = [
  () => null.x,
  () => missing,
  () => JSON.parse("{"),
  () => new Array(-1),
  () => decodeURIComponent("%"),
  () => (5)(),
  () => { const c = 1; c = 2; },
  () => 1n + 1,
];
for (const f of tries) {
  try {
    f();
  } catch (e) {
    console.log(`${e.name}: ${e.message}`);
  }
}
```

```text
TypeError: Cannot read properties of null (reading 'x')
ReferenceError: missing is not defined
SyntaxError: Expected property name or '}' in JSON at position 1 (line 1 column 2)
RangeError: Invalid array length
URIError: URI malformed
TypeError: 5 is not a function
TypeError: Assignment to constant variable.
TypeError: Cannot mix BigInt and other types, use explicit conversions
```

У браузерних і частині вузлових API є ще `DOMException`: розрізняють за `name` (`AbortError`, `TimeoutError`, `QuotaExceededError`).

## 3. Як летить виняток

`throw` перериває функцію, потім ту, що її викликала, і так угору, доки хтось не зловить. Усе пропущене **не виконається**.

```js
const log = [];
const inner = () => { log.push("inner"); throw new Error("x"); };
const middle = () => { inner(); log.push("never"); };
try {
  middle();
  log.push("never");
} catch {
  log.push("caught");
}
log.push("after");
console.log(log);
```

```text
[ 'inner', 'caught', 'after' ]
```

Дужки з іменем у `catch` можна опустити, якщо помилка не потрібна. Але питання «а якщо прийшла **інша**?» лишається.

**Ловіть вузько.** У `try` кладуть лише те, що може дати очікуваний збій:

```js
const readPort = (text) => {
  let config;
  try {
    config = JSON.parse(text);
  } catch (cause) {
    throw new Error("config is not valid JSON", { cause });
  }
  return config.server.port;
};
for (const text of ['{"server":{"port":80}}', "{", "{}"]) {
  try {
    console.log(readPort(text));
  } catch (e) {
    console.log(`${e.name}: ${e.message}`);
  }
}
```

```text
80
Error: config is not valid JSON
TypeError: Cannot read properties of undefined (reading 'port')
```

Якби `config.server.port` стояв у тому ж `try`, третій випадок теж назвали б «не JSON», і шукали б не там.

## 4. `finally`

Виконується завжди: після успіху, помилки, `return`, `break`.

```js
const f = (fail) => {
  const log = [];
  const run = () => {
    try {
      log.push("open");
      if (fail) throw new Error("x");
      return "result";
    } finally {
      log.push("close");
    }
  };
  try {
    log.push(run());
  } catch (e) {
    log.push(e.message);
  }
  return log;
};
console.log(f(false), f(true));
```

```text
[ 'open', 'close', 'result' ] [ 'open', 'close', 'x' ]
```

**Пастка:** `return` або `throw` у самому `finally` **стирають** усе, що було:

```js
const lost = () => {
  try {
    throw new Error("important");
  } finally {
    return "fine";
  }
};
console.log(lost());
```

```text
fine
```

Помилка зникла безслідно. У `finally` лише прибирають.

`using` робить прибирання автоматичним і не губить другої помилки: якщо впало і тіло, і закриття, обидві потраплять у `SuppressedError`. Подробиці — [Symbol.md](data-structures/Symbol/Symbol.md).

## 5. Чотири чесні відповіді

Зловили — зробіть **щось** із цього:

1. **Відновитися:** повторити, взяти запасне, показати людині.
2. **Перекласти:** додати зміст свого рівня і кинути далі з `cause`.
3. **Прибрати й пропустити:** `finally` або `throw e`.
4. **Закінчити:** на самому верху записати й завершити дію.

Не можете жодного — не ловіть. Рядок `catch (e) { console.log(e); }` посередині програми не робить нічого з переліку: далі код іде з порожніми даними.

```js
const isMissing = (e) => e instanceof Error && e.code === "ENOENT";
const { readFile } = await import("node:fs/promises");
const loadSettings = async (path) => {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (e) {
    if (isMissing(e)) return { theme: "light" };
    throw e;
  }
};
console.log(await loadSettings("no-such-file.json"));
await loadSettings("/").catch((e) => console.log(e.code));
```

```text
{ theme: 'light' }
EISDIR
```

Немає файла — звична річ, є замовчування. Усе інше (немає прав, зіпсований JSON) **летить далі**: мовчазне замовчування сховало б пошкоджені налаштування.

## 6. `cause`: ланцюжок причин

Кожен рівень знає своє. База знає «з'єднання закрито», служба — «не вдалося завантажити замовлення 7». Потрібні обидва.

```js
const query = () => { throw new Error("connection closed"); };
const loadOrder = (id) => {
  try {
    return query();
  } catch (cause) {
    throw new Error(`cannot load order ${id}`, { cause });
  }
};
const causes = (e) => {
  const out = [];
  for (let x = e; x instanceof Error; x = x.cause) out.push(x.message);
  return out;
};
try {
  loadOrder(7);
} catch (e) {
  console.log(causes(e));
}
```

```text
[ 'cannot load order 7', 'connection closed' ]
```

Без `cause` довелося б обирати: зрозумілий текст або справжня причина. Склеювати `new Error("cannot load: " + e.message)` гірше: стек і тип першої губляться.

Не загортайте на кожному рівні: лише там, де **додаєте** знання.

## 7. Власні класи

Навіщо: щоб той, хто ловить, вирішував за **типом**, а не за текстом. Текст змінять або перекладуть.

```js
class AppError extends Error {
  name = "AppError";
  constructor(message, { cause, ...details } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.details = details;
  }
}
class NotFoundError extends AppError {
  name = "NotFoundError";
  code = "NOT_FOUND";
}
class ValidationError extends AppError {
  name = "ValidationError";
  code = "VALIDATION";
}
const e = new NotFoundError("user not found", { id: 7 });
console.log(String(e), e.code, e.details, e instanceof AppError, "cause" in e);
```

```text
NotFoundError: user not found NOT_FOUND { id: 7 } true false
```

**Тип чи код?**

- `instanceof` зручний усередині програми.
- Ламається через межу: дві копії пакета, інший контекст, воркер, мережа.
- Рядковий `code` (`"NOT_FOUND"`) проходить усюди. Node робить саме так: `e.code === "ENOENT"`.

Найнадійніше мати обидва. Класів треба небагато: стільки, скільки **різних реакцій**. Двадцять класів, які ловлять однаково, — зайві.

```js
const vm = await import("node:vm");
const foreign = vm.runInNewContext("new TypeError('x')");
console.log(foreign instanceof Error, foreign.name, Error.isError(foreign), Error.isError({ name: "Error", message: "x" }));
```

```text
false TypeError true false
```

`Error.isError` упізнає справжні помилки з будь-якого контексту й не вірить підробкам.

## 8. Помилка як значення

`throw` не видно в підписі: той, хто викликає, дізнається про нього з падіння. Для очікуваних невдач можна повернути результат:

```js
const ok = (value) => ({ ok: true, value });
const fail = (error) => ({ ok: false, error });
const users = new Map([[1, { name: "Ann", blocked: false }], [2, { name: "Bo", blocked: true }]]);
const login = (id) => {
  const user = users.get(id);
  if (!user) return fail("unknown");
  if (user.blocked) return fail("blocked");
  return ok(user);
};
console.log([1, 2, 3].map(login).map((r) => (r.ok ? `hi ${r.value.name}` : `no: ${r.error}`)));
```

```text
[ 'hi Ann', 'no: blocked', 'no: unknown' ]
```

| | `throw` | значення |
|---|---|---|
| Видно в типі | ні | так, TypeScript змусить перевірити |
| Проходить крізь рівні | сам | треба передавати |
| Стек | є | немає |
| Забути обробити | впаде гучно | можна тихо проігнорувати |
| Добре для | дефектів, аварій | введення, пошуку, бізнес-правил |

Правило: якщо **кожен**, хто викликає, мусить передбачити невдачу, повертайте значення. Якщо майже ніхто не зможе нічого вдіяти — кидайте.

Обгортка для чужого коду, що кидає:

```js
const attempt = (f, ...args) => {
  try {
    return { ok: true, value: f(...args) };
  } catch (error) {
    return { ok: false, error };
  }
};
const good = attempt(JSON.parse, "[1]");
const bad = attempt(JSON.parse, "[1");
console.log(good, bad.ok, bad.error.name);
```

```text
{ ok: true, value: [ 1 ] } false SyntaxError
```

## 9. Асинхронні помилки

Правила ті самі, але «угору» тепер означає проміс, а не стек. Коротко найважливіше; повністю — у [нотатці про асинхронність](asynchronous/asynchronous.md).

**`try` ловить, лише якщо є `await`:**

```js
const boom = async () => { throw new Error("async"); };
const a = async () => {
  try {
    return boom();
  } catch {
    return "caught";
  }
};
const b = async () => {
  try {
    return await boom();
  } catch {
    return "caught";
  }
};
console.log(await a().catch((e) => `escaped: ${e.message}`), await b());
```

```text
escaped: async caught
```

**Таймер і подія — новий стек.** Помилка з колбека `setTimeout` не дійде до `try`, що його поставив: той давно завершився. Ловити треба всередині або обернути в проміс.

**Кілька разом:**

| Комбінатор | Коли відмовляє | Що в помилці |
|---|---|---|
| `Promise.all` | на першій | лише вона, решта губиться |
| `Promise.allSettled` | ніколи | усі результати |
| `Promise.any` | коли впали всі | `AggregateError.errors` |
| `Promise.race` | якщо перший завершений — відмова | вона |

```js
const jobs = [1, 2, 3].map(async (n) => {
  if (n > 1) throw new Error(`job ${n}`);
  return n;
});
const settled = await Promise.allSettled(jobs);
const errors = settled.filter((r) => r.status === "rejected").map((r) => r.reason);
const all = new AggregateError(errors, `${errors.length} of ${jobs.length} failed`);
console.log(all.message, all.errors.map((e) => e.message));
```

```text
2 of 3 failed [ 'job 2', 'job 3' ]
```

**Скасування — не збій.** `AbortError` означає, що ми самі передумали. Його не показують і не записують як аварію:

```js
const { setTimeout: sleep } = await import("node:timers/promises");
const describe = (e) => (e.name === "AbortError" ? "cancelled" : e.name === "TimeoutError" ? "too slow" : "failed");
const c = new AbortController();
const waiting = sleep(1000, null, { signal: c.signal });
c.abort();
console.log(await waiting.catch(describe));
const signal = AbortSignal.timeout(5);
await sleep(20);
try {
  signal.throwIfAborted();
} catch (e) {
  console.log(describe(e));
}
```

```text
cancelled
too slow
```

## 10. Повтор і запасний шлях

Повторювати можна, лише коли обидва «так»:

1. збій **тимчасовий** (мережа, 503, 429), а не вічний (404, хибний пароль, дефект);
2. дія **безпечна для повтору**: читання або запит з унікальним номером.

```js
const retry = async (f, { attempts = 4, base = 1, isTemporary, random = Math.random }) => {
  for (let n = 1; ; n++) {
    try {
      return await f(n);
    } catch (e) {
      if (n === attempts || !isTemporary(e)) throw e;
      await new Promise((r) => setTimeout(r, random() * base * 2 ** n));
    }
  }
};
const temporary = (e) => e.status >= 500;
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });
const calls = [];
const result = await retry(async (n) => { calls.push(n); if (n < 3) throw httpError(503); return "ok"; }, { isTemporary: temporary });
console.log(result, calls);
let count = 0;
await retry(async () => { count++; throw httpError(404); }, { isTemporary: temporary }).catch((e) => console.log(e.message, count));
```

```text
ok [ 1, 2, 3 ]
HTTP 404 1
```

Затримка росте вдвічі, щоб дати службі отямитися, і має **випадкову** частку, щоб тисяча клієнтів не прийшла одночасно.

**Вимикач.** Якщо служба лежить, не треба чекати на кожному запиті: після кількох невдач відмовляємо одразу, а згодом пробуємо раз.

```js
const breaker = (f, { limit = 2, pause = 100, now = Date.now } = {}) => {
  let failures = 0;
  let openUntil = 0;
  return async (...args) => {
    if (now() < openUntil) throw new Error("circuit open");
    try {
      const result = await f(...args);
      failures = 0;
      return result;
    } catch (e) {
      if (++failures >= limit) openUntil = now() + pause;
      throw e;
    }
  };
};
let time = 0;
let healthy = false;
const call = breaker(async () => { if (!healthy) throw new Error("down"); return "up"; }, { now: () => time });
const out = [];
for (const [at, ok] of [[0, false], [1, false], [2, false], [50, true], [150, true]]) {
  time = at;
  healthy = ok;
  out.push(await call().catch((e) => e.message));
}
console.log(out);
```

```text
[ 'down', 'down', 'circuit open', 'circuit open', 'up' ]
```

## 11. Межі: де ловити

Посередині програми помилка летить. Ловлять на **межах**, де відомо, що з нею робити:

| Межа | Що робить |
|---|---|
| обробник HTTP-запиту | перетворює на статус, решта запитів живуть |
| завдання черги | повтор або відкласти |
| частина сторінки (React Error Boundary) | показати запасний вигляд |
| команда в терміналі | коротке повідомлення і код виходу |
| увесь процес | записати й вийти |

Межа розділяє **два** повідомлення: людині — що сталося й що робити, журналу — усі подробиці.

```js
class PublicError extends Error {
  constructor(status, message, options) {
    super(message, options);
    this.status = status;
  }
}
const toLog = (e) =>
  Error.isError(e)
    ? { name: e.name, message: e.message, ...(e.code && { code: e.code }), ...(e.cause !== undefined && { cause: toLog(e.cause) }) }
    : { thrown: String(e) };
const handle = async (action, log) => {
  try {
    return { status: 200, body: await action() };
  } catch (e) {
    const known = e instanceof PublicError;
    const id = "req-1";
    log({ id, level: known ? "warn" : "error", ...toLog(e) });
    return { status: known ? e.status : 500, body: { error: known ? e.message : "Something went wrong", id } };
  }
};
const lines = [];
const log = (x) => lines.push(x);
console.log(await handle(() => { throw new PublicError(404, "Order not found"); }, log));
console.log(await handle(() => { throw new Error("password=123 rejected by db-7", { cause: new Error("timeout") }); }, log));
console.log(lines);
```

```text
{ status: 404, body: { error: 'Order not found', id: 'req-1' } }
{ status: 500, body: { error: 'Something went wrong', id: 'req-1' } }
[
  {
    id: 'req-1',
    level: 'warn',
    name: 'Error',
    message: 'Order not found'
  },
  {
    id: 'req-1',
    level: 'error',
    name: 'Error',
    message: 'password=123 rejected by db-7',
    cause: { name: 'Error', message: 'timeout' }
  }
]
```

Невідомій помилці **не вірять**: у її тексті можуть бути паролі, адреси, запити до бази. Людина отримує номер, за яким у журналі знайдуть решту. Паролі й токени не мають потрапляти і в журнал: їх маскують перед записом.

**Записувати один раз.** Якщо кожен рівень пише в журнал і кидає далі, одна подія виглядає як п'ять. Пише той, хто **зупиняє** політ.

## 12. Останній рубіж

Помилка, яку ніхто не зловив, у Node завершує процес із кодом 1. Відхилений проміс — так само.

```js
const { spawnSync } = await import("node:child_process");
const run = (code) => {
  const r = spawnSync(process.execPath, ["-e", code], { encoding: "utf8" });
  return [r.status, r.stdout.trim()];
};
console.log(run("throw new Error('x')"));
console.log(run("Promise.reject(new Error('x')); setTimeout(() => console.log('alive'), 50)"));
console.log(run("process.on('uncaughtException', (e) => { console.log('last words:', e.message); process.exitCode = 1; }); setTimeout(() => { throw new Error('x') })"));
```

```text
[ 1, '' ]
[ 1, '' ]
[ 1, 'last words: x' ]
```

`uncaughtException` — для останнього запису, а не для «жити далі». Після невідомого винятку невідомо, що встигло змінитися. Правильно: записати, перестати брати нові запити, дати поточним завершитися, вийти. Нову копію підніме середовище: Docker, Kubernetes, systemd.

У браузері сторінка не закривається; події `error` і `unhandledrejection` на `window` дають надіслати звіт. Для чужих скриптів без CORS замість подробиць буде лише `Script error.`

`process.exit()` обриває незаписане. Краще `process.exitCode = 1` і дати процесові закінчити самому.

## 13. Стек: як читати

```js
const names = (e) => e.stack.split("\n").slice(1).map((l) => l.trim().split(" ")[1]).slice(0, 3);
function first() { second(); }
function second() { third(); }
function third() { throw new Error("deep"); }
try {
  first();
} catch (e) {
  console.log(names(e));
}
```

```text
[ 'third', 'second', 'first' ]
```

- Перший рядок — тип і текст. Далі — хто кого викликав, **найсвіжіший зверху**.
- Шукайте перший рядок **свого** коду, а не бібліотеки.
- Стек записують у мить **створення** помилки, а не кидання. Тому не тримайте одну готову помилку в сталій.
- V8 зберігає десять рядків; більше — `Error.stackTraceLimit = 50` або `node --stack-trace-limit=50`.
- Після стискання коду потрібні карти: `node --enable-source-maps`, а в браузері — файли `.map`.

Свою допоміжну функцію можна прибрати зі стека, щоб він починався з винуватця:

```js
function assert(condition, message) {
  if (condition) return;
  const e = new Error(message);
  Error.captureStackTrace?.(e, assert);
  throw e;
}
function pay(sum) { assert(sum > 0, "sum must be positive"); }
try {
  pay(-1);
} catch (e) {
  console.log(e.message, e.stack.split("\n")[1].trim().split(" ")[1]);
}
```

```text
sum must be positive pay
```

**Скільки коштує.** `try` майже безплатний. Дороге створення `Error`: рушій записує стек. У гарячому циклі з мільйоном «не знайдено» повертайте значення.

## 14. Перевірки: падати рано

Чим далі помилка від причини, тим довше шукати. `undefined`, що пройшов п'ять функцій, впаде там, де ніхто не винен.

- На **вході** в систему перевіряйте все: форма, мережа, файл, змінні оточення. Збирайте всі помилки разом, а не по одній.
- **Усередині** — лише те, що «не може статися»: `assert`.
- **Конфігурацію** — під час запуску. Краще не стартувати, ніж упасти вночі.

```js
const readEnv = (env) => {
  const problems = [];
  const need = (key, test, hint) => {
    if (!test(env[key] ?? "")) problems.push(`${key}: ${hint}`);
    return env[key];
  };
  const config = {
    port: Number(need("PORT", (v) => /^\d+$/.test(v), "expected a number")),
    url: need("DB_URL", URL.canParse, "expected a URL"),
  };
  if (problems.length) throw new Error(`bad configuration\n  ${problems.join("\n  ")}`);
  return config;
};
try {
  readEnv({ PORT: "abc" });
} catch (e) {
  console.log(e.message);
}
```

```text
bad configuration
  PORT: expected a number
  DB_URL: expected a URL
```

## 15. TypeScript і `catch`

Кинути можна будь-що, тож `e` у `catch` чесно має тип `unknown` (з `strict`). Перед використанням перевіряють:

```ts
try {
  await save(user);
} catch (e) {
  if (e instanceof ValidationError) return showFields(e.details);
  throw e;
}
```

Типів для `throw` у мові немає: з підпису не дізнатися, що функція кидає. Для очікуваного це ще один довід на користь значень. Перевірка вичерпності ловить забуті варіанти ще до запуску: `const _never: never = result.error`.

Лінтер, який окупається: `no-floating-promises` (забутий `await`), `only-throw-error`, `no-empty`, `no-unsafe-finally`.

## 16. Перевіряти невдачі

Шлях помилки виконується рідко, тож ламається непомітно. Пишіть перевірки, що помилка **сталася**, правильна і нічого не лишила по собі:

```js
const assert = (await import("node:assert/strict")).default;
const parseAge = (text) => {
  if (!/^\d+$/.test(text)) throw new RangeError(`invalid age: ${text}`);
  return Number(text);
};
assert.throws(() => parseAge("x"), { name: "RangeError", message: /invalid age/ });
await assert.rejects(async () => parseAge("-1"), RangeError);
try {
  assert.throws(() => parseAge("5"));
} catch (e) {
  console.log(e.message);
}
```

```text
Missing expected exception.
```

Поширена пастка — тест із `try { f(); } catch (e) { check(e); }`: якщо `f` **не** кинула, тест зелений.

## Ключовий приклад: оплата замовлення

Списати гроші, зберегти, надіслати лист. Упасти може кожен крок.

**Спосіб 1. Один `try` на все.** `catch { return "payment failed" }`. Якщо впав лист, гроші вже списано, а людина чує «не вдалося» й платить удруге.

**Спосіб 2. Кожному кроку своя відповідь.**

```js
const pay = async (order, { charge, save, refund, mail, warn }) => {
  const payment = await charge(order);
  try {
    await save(order, payment);
  } catch (cause) {
    await refund(payment);
    throw new Error(`order ${order.id} was not saved, money returned`, { cause });
  }
  await mail(order).catch((e) => warn(`mail for ${order.id}: ${e.message}`));
  return "paid";
};
const no = (text) => async () => { throw new Error(text); };
const log = [];
const deps = { charge: async () => "p1", save: async () => {}, refund: async (p) => log.push(`refund ${p}`), mail: async () => {}, warn: (t) => log.push(t) };
console.log(await pay({ id: 1 }, { ...deps, mail: no("smtp down") }));
console.log(await pay({ id: 2 }, { ...deps, save: no("disk full") }).catch((e) => `${e.message} <- ${e.cause.message}`));
console.log(await pay({ id: 3 }, { ...deps, charge: no("card declined") }).catch((e) => e.message));
console.log(log);
```

```text
paid
order 2 was not saved, money returned <- disk full
card declined
[ 'mail for 1: smtp down', 'refund p1' ]
```

**Спосіб 3. Записати намір, а потім діяти.** Процес може зникнути **між** списанням і збереженням, і жоден `catch` не виконається. Тому спершу зберігають замовлення зі станом `pending`, списують з унікальним номером, що робить повтор безпечним, а лист відправляє окрема черга.

**Урок:** обробка помилок — це не `try/catch`, а відповідь на питання «у якому стані світ, якщо зупинитися саме тут».

## Кілька способів зрозуміти

- **Лікарня.** Застуду (збій) лікують на місці. Невідому хворобу (дефект) не замальовують косметикою, а відправляють до того, хто вміє.
- **Запобіжник.** Він вимикає одну кімнату, щоб не згорів будинок. Межі ставлять так, щоб кімнати були невеликі.
- **Ліфт, що падає вгору.** `throw` минає поверхи, поки не знайде відчинених дверей. Відчиняйте двері лише там, де є кому зустріти.
- **Матрьошка.** `cause` вкладає технічну помилку в змістовну. Людині показують зовнішню, інженер відкриває всі.

## Передбачте

```js
const f = async () => {
  try {
    [1, 2].forEach(async (x) => {
      if (x === 2) throw new Error("two");
    });
    return "done";
  } catch {
    return "caught";
  } finally {
    console.log("finally");
  }
};
process.on("unhandledRejection", (e) => console.log("nobody caught:", e.message));
console.log(await f());
await new Promise((r) => setTimeout(r));
```

```text
finally
done
nobody caught: two
```

*Міркування:* `forEach` викинув проміс із помилкою, `try` нічого не побачив. Без обробника процес би впав.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Порожній `catch` | помилка зникла | обробити або не ловити |
| `throw "text"` | немає стека | `throw new Error("text")` |
| `catch` і `console.log` посередині | далі порожні дані | пропустити вгору |
| `new Error(e.message)` | причина загубилася | `{ cause: e }` |
| Порівнювати текст | ламається від перекладу | `code` чи клас |
| `return` у `finally` | стирає помилку | лише прибирання |
| `return f()` у `try` | `catch` не спрацює | `return await f()` |
| Повторювати все | подвійні платежі | лише тимчасове й безпечне |
| `e.message` клієнтові | витік подробиць | власний текст і номер |
| `JSON.stringify(e)` | `{}` | дістати поля |

## Шпаргалка

| Питання | Відповідь |
|---|---|
| Кинути чи повернути? | кожен мусить передбачити — повернути; інакше кинути |
| Ловити тут? | лише якщо можу відновити, доповнити, прибрати або завершити |
| Який тип? | неправильний тип — `TypeError`, межі — `RangeError`, своє — клас із `code` |
| Що в журнал? | тип, текст, код, стек, `cause`, номер запиту; один раз |
| Що людині? | що сталося, що робити, номер |
| Невідома помилка процесу? | записати й вийти |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const f = () => { try { return "a"; } finally { console.log("b"); } };
console.log(f());
```

**2.** Що виведе код?

```js
const f = () => { try { throw new Error("x"); } catch { return 1; } finally { return 2; } };
console.log(f());
```

**3.** Якого типу буде помилка?

```js
const type = (f) => { try { f(); } catch (e) { return e.name; } };
console.log([() => undefined.x, () => y, () => "a".repeat(-1), () => new RegExp("("), () => ({}).f(), () => Symbol() + ""].map(type));
```

**4.** Що виведе код?

```js
const e = new Error("x");
e.code = "A1";
console.log(JSON.stringify(e), Object.keys(e), `${e}`);
```

**5.** Збій чи дефект: немає мережі; `user.nmae`; зайнятий логін; виклик `pay()` без суми; диск повний?

**6.** Чому `throw "not found"` — погана ідея?

**7.** Що виведе код?

```js
try {
  try {
    throw new Error("first");
  } catch (e) {
    throw new Error("second", { cause: e });
  }
} catch (e) {
  console.log(e.message, e.cause.message, e.cause.cause);
}
```

**8.** Що виведе код?

```js
class A extends Error {}
const e = new A("x");
console.log(e.name, String(e), e instanceof A, e.constructor.name);
```

**9.** Що виведе код?

```js
const f = (x) => {
  try {
    if (x) return "early";
    throw new Error("late");
  } catch (e) {
    return e.message;
  }
};
console.log(f(1), f(0));
```

**10.** Що виведе код?

```js
try {
  JSON.parse("");
} catch ({ name, message }) {
  console.log(name, "|", message);
}
```

### Рівень 2. Ловити правильно

**11.** Що не так: `try { await save(); show("Saved"); } catch { show("No network"); }`?

**12.** Що виведе код?

```js
const f = async () => { throw new Error("x"); };
const g = async () => { try { f(); return "ok"; } catch { return "caught"; } };
process.on("unhandledRejection", () => console.log("lost"));
console.log(await g());
await new Promise((r) => setTimeout(r));
```

**13.** Чому `try/catch` навколо `setTimeout(() => { throw … })` не працює?

**14.** Що виведе код?

```js
const r = await Promise.any([Promise.reject(new Error("a")), Promise.reject(new Error("b"))]).catch((e) => [e.name, e.errors.map((x) => x.message)]);
console.log(r);
```

**15.** Перепишіть, щоб не ховати дефектів: `const get = (o) => { try { return o.user.name; } catch { return null; } }`.

**16.** Що виведе код?

```js
const log = [];
const step = async (n, bad) => { log.push(n); if (bad) throw new Error(n); };
await Promise.all([step("a"), step("b", true), step("c")]).catch((e) => log.push(`!${e.message}`));
console.log(log);
```

**17.** Де має бути запис у журнал, якщо помилка проходить три рівні?

**18.** Чому після `uncaughtException` не варто працювати далі?

**19.** Що виведе код?

```js
const log = [];
for (const x of [1, 2, 3]) {
  try {
    if (x === 2) continue;
    if (x === 3) throw new Error("three");
    log.push(x);
  } catch (e) {
    log.push(e.message);
  } finally {
    log.push(`f${x}`);
  }
}
console.log(log);
```

**20.** Що виведе код?

```js
const load = async () => { throw new Error("offline"); };
const a = await load().catch(() => []);
const b = await load().then((x) => x, (e) => e.message);
console.log(a, b);
```

### Рівень 3. Проєктувати

**21.** Кинути чи повернути: `findUser(id)` не знайшла; `parseDate("abc")` із форми; `sort(null)`; закінчилося місце на диску?

**22.** Які збої варто повторювати: 400, 401, 404, 429, 500, 503, обрив з'єднання?

**23.** Навіщо випадковість у затримці?

**24.** Що показати людині, коли впав невідомий виняток?

**25.** Навіщо `code`, якщо є класи?

**26.** `AbortError` прийшов у загальний обробник. Що робити?

### Рівень 4. Написати

**27.** Функція `rootCause(e)`, стійка до кола в ланцюжку.

**28.** `tryAsync(promise)`, що повертає `[error, value]`.

**29.** `withTimeout(promise, ms)` з власною помилкою.

**30.** Перевірка форми, що повертає всі помилки за полями.

**31.** Серіалізувати помилку для журналу разом зі стеком, `cause` і вкладеними.

**32.** Виконати кілька прибирань, навіть якщо якесь упало, і повідомити про всі.

**33.** Межа, що перетворює доменні коди на HTTP-статуси.

**34.** `retry`, що кидає всі причини, коли спроби скінчилися.

**35.** Виконати всі завдання; якщо впала більшість, кинути, інакше віддати успіхи.

**36.** Відкотити вже зроблені кроки, якщо наступний упав.

**37.** Обгортка для обробника подій: помилка одного слухача не зупиняє решти.

### Рівень 5. Глибше

**38.** Що виведе код?

```js
const make = () => new Error("x");
function thrower(e) { throw e; }
const e = make();
try {
  thrower(e);
} catch (x) {
  console.log(x === e, x.stack.includes("make"), x.stack.includes("thrower"));
}
```

**39.** Що виведе код?

```js
const resource = (name) => ({ [Symbol.dispose]() { throw new Error(`close ${name}`); } });
const f = () => { using r = resource("a"); throw new Error("body"); };
try {
  f();
} catch (e) {
  console.log(e.name, e.error.message, e.suppressed.message);
}
```

**40.** Що виведе код?

```js
const p = Promise.reject(new Error("x"));
p.catch(() => console.log("handled"));
p.finally(() => {}).catch(() => console.log("second branch"));
await new Promise((r) => setTimeout(r));
```

**41.** Чому `process.exit(1)` одразу після запису в журнал небезпечний?

**42.** Що виведе код?

```js
const f = function* () { try { yield 1; yield 2; } catch (e) { yield `got ${e.message}`; } finally { console.log("cleanup"); } };
const it = f();
console.log(it.next().value, it.throw(new Error("x")).value, it.next().done);
```

**43.** Чому помилка `Maximum call stack size exceeded` — погана кандидатка для `catch`?

**44.** Чому перевірка `e instanceof ValidationError` інколи хибна для «тієї самої» помилки?

**45.** Скільки рядків у стеку глибокої рекурсії?

```js
const depth = (n) => (n ? depth(n - 1) : new Error("x"));
const lines = depth(100).stack.split("\n").length - 1;
Error.stackTraceLimit = 0;
console.log(lines, depth(100).stack);
```

**46.** Чи можна «відновитися» після `await`, якщо відмова вже була показана як необроблена?

**47.** Що виведе код?

```js
const f = async () => { throw new Error("sync part"); };
const g = () => { throw new Error("real sync"); };
const r = [];
try { f().catch((e) => r.push(e.message)); } catch { r.push("never"); }
try { g(); } catch (e) { r.push(e.message); }
await Promise.try(g).catch((e) => r.push(`try: ${e.message}`));
console.log(r);
```

**48.** Чим погана функція, яка інколи кидає, а інколи повертає проміс із відмовою?

**49.** Чому «перехопити все й перезапустити» — іноді правильна стратегія?

**50.** Що виведе код?

```js
class MyError extends Error { name = "MyError"; }
const e = new MyError("x");
const copy = structuredClone(e);
console.log(copy instanceof Error, copy instanceof MyError, copy.name, copy.message);
```

### Відповіді

1. Вивід:

   ```text
   b
   a
   ```

2. `2` — `return` у `finally` перебив попередній.

3. Вивід:

   ```text
   [
     'TypeError',
     'ReferenceError',
     'RangeError',
     'SyntaxError',
     'TypeError',
     'TypeError'
   ]
   ```

4. `{"code":"A1"} [ 'code' ] Error: x` — своє поле перелічуване, вбудовані — ні.

5. Збій; дефект; збій; дефект; збій.

6. Немає стека, `name` і `cause`, а `e.message` у `catch` дасть `undefined`.

7. `second first undefined`

8. `Error Error: x true A` — `name` успадковано від `Error.prototype`, його треба задати самому.

9. `early late`

10. `SyntaxError | Unexpected end of JSON input` — у `catch` можна деструктуризувати.

11. Будь-яку помилку, зокрема дефект у `show` чи відмову в правах, названо мережею. Треба перевірити тип і решту кинути далі.

12. Вивід:

   ```text
   ok
   lost
   ```

   Бракує `await`.

13. Колбек виконується пізніше, з порожнього стека. `try` уже завершився.

14. `[ 'AggregateError', [ 'a', 'b' ] ]`

15. `const get = (o) => o.user?.name ?? null`. Дозволено лише відсутнього `user`; хибний `o` впаде, і це правильно.

16. `[ 'a', 'b', 'c', '!b' ]` — `Promise.all` не скасовує решту: `c` теж почалася.

17. Лише там, де політ закінчується. Середні рівні додають `cause`.

18. Дію перервано в невідомому місці: замки не знято, дані змінено наполовину.

19. `[ 1, 'f1', 'f2', 'three', 'f3' ]` — `finally` спрацьовує і на `continue`.

20. `[] offline` — значення з `catch` стає результатом. Порожній масив тут приховав збій: далі ніхто не відрізнить «немає даних» від «не завантажилося».

21. Повернути `undefined`; повернути результат з помилкою; кинути `TypeError`; кинути й обробити на межі.

22. 429 (за `Retry-After`), 503, обрив; 500 — обережно. 400, 401, 404 повтор не змінить. Запис — лише з ключем ідемпотентності.

23. Без неї всі клієнти, що впали одночасно, повернуться теж одночасно й покладуть службу знову.

24. Просту фразу, що робити далі, і номер події. Текст помилки — лише в журнал.

25. Він переживає мережу, воркер, дві копії пакета й переклад тексту.

26. Нічого не показувати й не рахувати аварією: дію скасували навмисно.

27. Один з розв'язків:

   ```js
   const rootCause = (e) => {
     const seen = new Set();
     let x = e;
     while (x?.cause instanceof Error && !seen.has(x)) {
       seen.add(x);
       x = x.cause;
     }
     return x;
   };
   const a = new Error("a");
   const b = new Error("b", { cause: a });
   console.log(rootCause(new Error("c", { cause: b })).message);
   a.cause = b;
   console.log(rootCause(b).message);
   ```

   ```text
   a
   b
   ```

28. Один з розв'язків:

   ```js
   const tryAsync = async (promise) => {
     try {
       return [null, await promise];
     } catch (e) {
       return [e instanceof Error ? e : new Error(String(e)), null];
     }
   };
   const [e1, v1] = await tryAsync(Promise.resolve(5));
   const [e2] = await tryAsync(Promise.reject("text"));
   console.log(e1, v1, e2.message);
   ```

   ```text
   null 5 text
   ```
   Перетворення на `Error` потрібне, щоб відмова зі значенням `null` не виглядала успіхом.

29. Один з розв'язків:

   ```js
   class TimeoutError extends Error { name = "TimeoutError"; }
   const withTimeout = (promise, ms) => {
     let timer;
     const limit = new Promise((_, reject) => {
       timer = setTimeout(() => reject(new TimeoutError(`no answer in ${ms} ms`)), ms);
     });
     return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
   };
   const after = (ms, v) => new Promise((r) => setTimeout(r, ms, v));
   console.log(await withTimeout(after(1, "fast"), 100));
   await withTimeout(after(50), 5).catch((e) => console.log(String(e)));
   ```

   ```text
   fast
   TimeoutError: no answer in 5 ms
   ```
   Саму роботу це не зупиняє: для того потрібен `AbortSignal`.

30. Один з розв'язків:

   ```js
   const rules = {
     email: [[(v) => v.includes("@"), "must contain @"]],
     password: [[(v) => v.length >= 8, "at least 8 characters"], [(v) => /\d/.test(v), "needs a digit"]],
   };
   const validate = (form) => {
     const errors = {};
     for (const [field, checks] of Object.entries(rules)) {
       const failed = checks.filter(([test]) => !test(form[field] ?? "")).map(([, text]) => text);
       if (failed.length) errors[field] = failed;
     }
     return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
   };
   console.log(validate({ email: "a", password: "abc" }), validate({ email: "a@b", password: "abcdefg1" }));
   ```

   ```text
   {
     ok: false,
     errors: {
       email: [ 'must contain @' ],
       password: [ 'at least 8 characters', 'needs a digit' ]
     }
   } { ok: true }
   ```

31. Один з розв'язків:

   ```js
   const serialize = (e, depth = 5) => {
     if (!Error.isError(e)) return { thrown: String(e) };
     if (depth === 0) return { truncated: true };
     const out = { name: e.name, message: e.message, ...e };
     out.stack = e.stack.split("\n").length > 1;
     if (e.cause !== undefined) out.cause = serialize(e.cause, depth - 1);
     if (Array.isArray(e.errors)) out.errors = e.errors.map((x) => serialize(x, depth - 1));
     return out;
   };
   const e = new AggregateError([new Error("a"), "b"], "many", { cause: Object.assign(new Error("root"), { code: "E1" }) });
   console.log(JSON.stringify(serialize(e)));
   ```

   ```text
   {"name":"AggregateError","message":"many","stack":true,"cause":{"name":"Error","message":"root","code":"E1","stack":true},"errors":[{"name":"Error","message":"a","stack":true},{"thrown":"b"}]}
   ```
   Тут замість стека записано лише, чи він є; у журнал кладуть `e.stack` цілим.

32. Один з розв'язків:

   ```js
   const cleanupAll = async (...tasks) => {
     const errors = [];
     for (const t of tasks) {
       try {
         await t();
       } catch (e) {
         errors.push(e);
       }
     }
     if (errors.length) throw new AggregateError(errors, "cleanup failed");
   };
   const done = [];
   await cleanupAll(() => done.push("a"), () => { throw new Error("b"); }, () => done.push("c")).catch((e) => console.log(done, e.errors.length));
   ```

   ```text
   [ 'a', 'c' ] 1
   ```

33. Один з розв'язків:

   ```js
   const statuses = { NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409 };
   const toResponse = (e) =>
     Object.hasOwn(statuses, e?.code)
       ? { status: statuses[e.code], error: e.message }
       : { status: 500, error: "Internal error" };
   const err = (code, m) => Object.assign(new Error(m), { code });
   console.log(toResponse(err("CONFLICT", "email taken")), toResponse(err("ECONNREFUSED", "10.0.0.5")), toResponse(null));
   ```

   ```text
   { status: 409, error: 'email taken' } { status: 500, error: 'Internal error' } { status: 500, error: 'Internal error' }
   ```
   Правила програми не знають про HTTP, а HTTP — про правила.

34. Один з розв'язків:

   ```js
   const retryAll = async (f, attempts) => {
     const errors = [];
     for (let i = 1; i <= attempts; i++) {
       try {
         return await f(i);
       } catch (e) {
         errors.push(e);
       }
     }
     throw new AggregateError(errors, `failed after ${attempts} attempts`);
   };
   await retryAll(async (i) => { throw new Error(`try ${i}`); }, 3).catch((e) => console.log(e.message, e.errors.map((x) => x.message)));
   ```

   ```text
   failed after 3 attempts [ 'try 1', 'try 2', 'try 3' ]
   ```

35. Один з розв'язків:

   ```js
   const majority = async (promises) => {
     const settled = await Promise.allSettled(promises);
     const values = settled.filter((r) => r.status === "fulfilled").map((r) => r.value);
     const errors = settled.filter((r) => r.status === "rejected").map((r) => r.reason);
     if (errors.length > values.length) throw new AggregateError(errors, `${errors.length} of ${settled.length} failed`);
     return values;
   };
   const bad = () => Promise.reject(new Error("x"));
   console.log(await majority([1, bad(), 3]), await majority([1, bad(), bad()]).catch((e) => e.message));
   ```

   ```text
   [ 1, 3 ] 2 of 3 failed
   ```

36. Один з розв'язків:

   ```js
   const saga = async (steps) => {
     const undo = [];
     try {
       for (const { run, revert } of steps) {
         await run();
         undo.unshift(revert);
       }
     } catch (cause) {
       for (const revert of undo) await revert();
       throw new Error("rolled back", { cause });
     }
   };
   const log = [];
   const step = (n, bad) => ({ run: async () => { if (bad) throw new Error(n); log.push(`+${n}`); }, revert: async () => log.push(`-${n}`) });
   await saga([step("seat"), step("hotel"), step("card", true)]).catch((e) => log.push(e.cause.message));
   console.log(log);
   ```

   ```text
   [ '+seat', '+hotel', '-hotel', '-seat', 'card' ]
   ```
   Відкочують у зворотному порядку. Відкат теж може впасти, тож у справжній системі його записують і повторюють.

37. Один з розв'язків:

   ```js
   const emit = (listeners, value, onError) => {
     for (const f of listeners) {
       try {
         f(value);
       } catch (e) {
         onError(e);
       }
     }
   };
   const log = [];
   emit([(x) => log.push(x), () => { throw new Error("bad listener"); }, (x) => log.push(x * 2)], 5, (e) => log.push(e.message));
   console.log(log);
   ```

   ```text
   [ 5, 'bad listener', 10 ]
   ```

38. `true true false` — стек записано при створенні.

39. `SuppressedError close a body` — `error` — нова, з прибирання; `suppressed` — та, що була раніше. З `finally` перша зникла б.

40. Вивід:

   ```text
   handled
   second branch
   ```

   `finally` створює **новий** проміс з тією ж відмовою, і його теж треба обробити.

41. Запис у файл чи мережу може бути асинхронним, і процес зникне раніше. Дочекайтеся запису або задайте `process.exitCode`.

42. Вивід:

   ```text
   cleanup
   1 got x true
   ```

   Аргументи обчислено до друку: спершу `cleanup`, тоді весь рядок.

43. Це майже завжди дефект (рекурсія без бази), а місце, де стек скінчився, випадкове: будь-яка дія могла лишитися недоробленою.

44. У дереві залежностей дві копії пакета, отже, два різні класи. Або помилка прийшла з воркера чи мережі й утратила прототип. Рятує `code`.

45. `10 Error: x` — стандартна межа V8 — десять. З нулем лишається тільки заголовок.

46. `catch`, доданий пізніше, спрацює, але Node вже повідомив `unhandledRejection` і без обробника завершив процес. Вішайте `catch` або чекайте одразу після створення проміса.

47. `[ 'real sync', 'sync part', 'try: real sync' ]` — `Promise.try` дає один шлях для синхронних і асинхронних помилок.

48. Тому, хто викликає, потрібні обидва способи: `try` і `.catch`. Зробіть її `async`, і шлях стане один.

49. Після дефекту чистий стан надійніший за залатаний. Умова: робота розбита на незалежні шматки, стан у базі, а повтор безпечний. Так живуть Erlang і контейнери.

50. `true false Error x` — клон — справжня помилка з текстом, але власний клас і невідоме ім'я втрачено. Саме це стається на шляху з воркера.
