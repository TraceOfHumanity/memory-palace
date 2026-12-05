# NestJS: логування

Лог — це те, що лишається від застосунку, коли щось пішло не так о третій ночі. Nest має вбудований `Logger`, яким сам пише про запуск, маршрути й необроблені винятки, і який можна використовувати у власному коді. У v12 він уміє все, що зазвичай потрібно в production: рівні, JSON по рядку на запис, структуровані параметри, маскування секретів. Ця нотатка розбирає, як ним користуватися, як він влаштований (статичний `Logger`, екземпляр `ConsoleLogger`, власний `LoggerService`), як підмінити його своїм класом через DI, як прив'язати рядки логу до запиту і як тестувати код, що пише в лог.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [configuration.md](configuration.md), [middleware.md](middleware.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md), [testing.md](testing.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log` або рядок JSON-логу, рядки `[Nest] …` — текстовий лог Nest (номер процесу, дату і `+Xms` вирівняно), `GET /path` і `→ 200 …` — запит і відповідь, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Стек викликів скорочено до першого рядка і `...`.

---

## 1. Перший погляд

```ts
import { Logger } from "@nestjs/common";

const logger = new Logger("Orders");
logger.log("Order created");
logger.warn("Stock is low");
logger.error("Payment failed");
logger.debug("Cart recalculated");
logger.verbose("Raw cart state");
logger.fatal("Database unreachable");
Logger.log("Static call", "Bootstrap");
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Orders] Order created
[Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [Orders] Stock is low
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Orders] Payment failed
[Nest] 12345  - 12/05/2026, 10:00:00 AM   DEBUG [Orders] Cart recalculated
[Nest] 12345  - 12/05/2026, 10:00:00 AM VERBOSE [Orders] Raw cart state
[Nest] 12345  - 12/05/2026, 10:00:00 AM   FATAL [Orders] Database unreachable
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Bootstrap] Static call
```

Формат рядка: префікс `[Nest]`, PID процесу, локальний час, рівень, **контекст** у квадратних дужках і повідомлення. Контекст — звідки рядок: конвенція — назва класу (`new Logger(OrdersService.name)`). Рівні від найважливішого: `fatal`, `error`, `warn`, `log`, `debug`, `verbose`. `error` і `fatal` пишуться в stderr, решта — у stdout.

Є два способи писати:

- **екземпляр** `new Logger(context)` — контекст зафіксовано один раз, звичайний вибір для класів;
- **статичні методи** `Logger.log(message, context)` — контекст передають останнім аргументом; зручно в `main.ts` і функціях поза класами.

Під капотом обидва звертаються до одного «системного» логера застосунку — за замовчуванням екземпляра `ConsoleLogger`. Якщо його замінити (розділи 5–6), зміниться і поведінка всіх `new Logger(...)` у коді: класи залежать від фасаду `Logger`, а не від реалізації.

### Логер у класі

```ts
import { Injectable, Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  create(id: number) {
    this.logger.log(`Order ${id} created`);
  }
}

@Module({ providers: [OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(OrdersService).create(1);
await app.close();
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [OrdersService] Order 1 created
```

Перші два рядки пише сам Nest під час запуску (контексти `NestFactory`, `InstanceLoader`). `+0ms` — час від попереднього рядка: за замовчуванням Nest показує його в системних повідомленнях.

`new Logger(...)` у полі класу — не залежність через DI, і це навмисно: логер не треба реєструвати в модулях, а підмінити його реалізацію все одно можна глобально.

## 2. Рівні

Рівні вмикають опцією `logger` у `NestFactory.create`. Масив працює **каскадом від найважливішого рівня в ньому**: усе, що важливіше за нього, теж увімкнено, а менш важливі рівні — лише явно перелічені:

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

const levels = ["fatal", "error", "warn", "log", "debug", "verbose"] as const;

Logger.overrideLogger(new ConsoleLogger({ logLevels: ["debug", "error"] }));
const logger = new Logger("L");
for (const level of levels) {
  logger[level](level);
}
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM   FATAL [L] fatal
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [L] error
[Nest] 12345  - 12/05/2026, 10:00:00 AM   DEBUG [L] debug
```

`["debug", "error"]` увімкнув `error` і все важливіше (`fatal`), а також `debug` — але не `warn` і `log`. Щоб не думати про це, масив будують функцією `filterLogLevels`, яка розуміє рядки — зручно для змінної оточення:

```ts
import { filterLogLevels } from "@nestjs/common";

console.log(filterLogLevels(">=warn"));
console.log(filterLogLevels(">warn"));
console.log(filterLogLevels("log,error"));
console.log(filterLogLevels("debug"));
console.log(filterLogLevels(""));
```

```text
▶ [ 'warn', 'error', 'fatal' ]
▶ [ 'error', 'fatal' ]
▶ [ 'log', 'error' ]
▶ [ 'debug' ]
▶ [ 'verbose', 'debug', 'log', 'warn', 'error', 'fatal' ]
```

Порожній рядок вмикає все.

Підключення в застосунку:

```ts
const app = await NestFactory.create(AppModule, {
  logger: filterLogLevels(process.env.LOG_LEVEL ?? ">=log"),
});
```

Навіть цього можна не писати: якщо рівні не передано в коді, `ConsoleLogger` читає змінну **`NEST_LOG_LEVEL`** у тих самих форматах. Запуск: `NEST_LOG_LEVEL='>=warn' node main.js`.

```ts
import { Logger } from "@nestjs/common";

const logger = new Logger("L");
logger.log("log");
logger.warn("warn");
logger.error("error");
logger.debug("debug");
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [L] warn
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [L] error
```

Змінна читається під час першої перевірки рівня, а не при імпорті, тож значення з `.env` (завантажене `ConfigModule`) теж підхоплюється.

Інші способи керувати рівнями:

| Що | Як |
|---|---|
| вимкнути всі логи | `NestFactory.create(AppModule, { logger: false })` |
| задати рівні при створенні | `logger: ["error", "warn"]` або `filterLogLevels(...)` |
| змінити рівні після створення | `app.useLogger(["log"])` |
| рівні власного `ConsoleLogger` | `new ConsoleLogger({ logLevels: [...] })` |
| перевірити, чи рівень увімкнено | `Logger.isLevelEnabled("debug")`, `consoleLogger.isLevelEnabled("debug")` |

`app.useLogger(levels)` зручний, коли рівень відомий лише після завантаження конфігурації:

```ts
import { Injectable, Logger, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Boot implements OnModuleInit {
  private readonly logger = new Logger("Boot");

  onModuleInit() {
    this.logger.log("init hook");
  }
}

@Module({ providers: [Boot] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ["warn"] });
app.useLogger(["log"]);
new Logger("After").log("visible now");
new Logger("After").debug("still hidden");
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [After] visible now
```

### Ліниві повідомлення

Якщо побудова повідомлення дорога (серіалізація великого об'єкта), передайте функцію: вона викличеться, лише коли рівень увімкнено.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ logLevels: ["log"] }));
let built = 0;
const logger = new Logger("Cache");
logger.debug(() => {
  built++;
  return `cache dump: ${JSON.stringify({ size: 10_000 })}`;
});
logger.log(() => {
  built++;
  return "cache warmed";
});
console.log("built:", built, "debug enabled:", Logger.isLevelEnabled("debug"));
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Cache] cache warmed
▶ built: 1 debug enabled: false
```

## 3. Аргументи: повідомлення, параметри, контекст

У v12 **звичайні об'єкти після повідомлення** — це структуровані параметри того самого запису:

```ts
import { Logger } from "@nestjs/common";

const logger = new Logger("Payments");
logger.log("Payment captured", { orderId: "o-17", amount: 4200 });
logger.log("Request handled", { method: "GET" }, { path: "/orders", durationMs: 12 });
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Payments] Payment captured { orderId: 'o-17', amount: 4200 }
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Payments] Request handled { method: 'GET', path: '/orders', durationMs: 12 }
```

- параметри з кількох об'єктів зливаються в один набір;
- об'єкт **першим** аргументом — це саме повідомлення, а не параметри;
- параметрами вважаються лише «плоскі» об'єкти; масиви, числа, екземпляри класів і `null` друкуються як окремі повідомлення.

Найчастіша пастка — **рядок останнім аргументом**. Для статичного `Logger` і для `ConsoleLogger` останній рядок — це контекст. Для екземпляра з контекстом Nest **сам дописує** свій контекст останнім, тож ваш рядок стає ще одним повідомленням:

```ts
import { Logger } from "@nestjs/common";

Logger.log("Static with context", "Bootstrap");
const logger = new Logger("Orders");
logger.log("Instance message", "Bootstrap");
logger.log(`Order ${42} shipped`);
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Bootstrap] Static with context
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Orders] Instance message
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Orders] Bootstrap
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Orders] Order 42 shipped
```

Друге повідомлення розпалося на два рядки. Дані інтерполюють у текст або передають об'єктом параметрів, а не додатковими рядками.

### `error()` і стек

`error(message, stack?, context?)` має окремий слот для стеку. Екземпляр з контекстом, якщо стек не передано, підставляє `undefined` на його місце і дописує контекст:

```ts
import { Logger } from "@nestjs/common";

const logger = new Logger("Orders");
const stack = "Error: connection refused\n    at Pool.connect (db.ts:10:5)\n    at OrdersService.create (orders.service.ts:22:9)";
logger.error("Failed to create order", stack);
logger.error(new Error("Card declined"));
logger.error("Message only");
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Orders] Failed to create order
Error: connection refused
    at Pool.connect (db.ts:10:5)
    ...
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Orders] Error: Card declined
    at main.js:5:14
    ...
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Orders] Message only
```

- рядок у слоті стеку друкується з нового рядка;
- `Error` першим аргументом друкує повідомлення помилки і її стек;
- стек — дуже корисна частина помилки, тож у `catch` передавайте або саму помилку, або `error.stack`, а не лише `error.message`.

## 4. JSON для production

Текстовий формат зручний очам, але агрегатор логів (CloudWatch, Loki, Datadog, Elasticsearch) хоче **один JSON-об'єкт на рядок**:

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true }));
const logger = new Logger("Payments");
logger.log("Payment captured", { orderId: "o-17", amount: 4200 });
logger.warn("Retrying", { attempt: 2 });
logger.log({ event: "object-as-message" });
const error = new Error("Card declined");
error.stack = "Error: Card declined\n    at charge (payments.ts:12:11)";
logger.error(error, { orderId: "o-18" });
```

```text
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Payment captured","context":"Payments","params":{"orderId":"o-17","amount":4200}}
▶ {"level":"warn","pid":12345,"timestamp":1764928800000,"message":"Retrying","context":"Payments","params":{"attempt":2}}
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":{"event":"object-as-message"},"context":"Payments"}
▶ {"level":"error","pid":12345,"timestamp":1764928800000,"message":"Card declined","context":"Payments","error":{"name":"Error","message":"Card declined","stack":"Error: Card declined\n    at charge (payments.ts:12:11)"},"params":{"orderId":"o-18"}}
```

Поля запису: `level`, `pid`, `timestamp` (мілісекунди від епохи), `message`, `context`, `params`, для помилок — `stack` або структурований `error` (`name`, `message`, `stack`, `cause`). У застосунку JSON вмикають одразу при створенні — тоді й системні рядки Nest стають JSON:

```ts
import { ConsoleLogger, Injectable, Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  create() {
    this.logger.log("Order created", { orderId: 1 });
    this.logger.debug("not in production");
  }
}

@Module({ providers: [OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: new ConsoleLogger({ json: true, logLevels: ["log", "warn", "error", "fatal"] }),
});
app.get(OrdersService).create();
```

```text
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Starting Nest application...","context":"NestFactory"}
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"AppModule dependencies initialized","context":"InstanceLoader"}
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Order created","context":"OrdersService","params":{"orderId":1}}
```

Якщо агрегатор індексує лише поля верхнього рівня, `flattenParams: true` переносить параметри в корінь. Ключі, які вже зайняті (`level`, `message`), не перезаписуються:

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true, flattenParams: true }));
new Logger("Payments").log("Payment captured", { orderId: "o-17", amount: 4200, level: "fake" });
```

```text
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Payment captured","context":"Payments","orderId":"o-17","amount":4200}
```

### Маскування секретів

Заголовки, тіла запитів і помилки HTTP-клієнтів часто містять токени й паролі. Опція `redact` маскує властивості за назвою (на будь-якій глибині, без урахування регістру) або за шляхом з крапкою:

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true, redact: ["password", "authorization", "card.number"] }));
const logger = new Logger("Auth");
const payload = { email: "ann@example.com", password: "hunter2", headers: { Authorization: "Bearer abc" }, card: { number: "4111111111111111", last4: "1111" } };
logger.log("Sign in attempt", payload);
logger.log(`Sign in attempt for password=${payload.password}`);
console.log(payload.password);
```

```text
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Sign in attempt","context":"Auth","params":{"email":"ann@example.com","password":"[REDACTED]","headers":{"Authorization":"[REDACTED]"},"card":{"number":"[REDACTED]","last4":"1111"}}}
▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Sign in attempt for password=hunter2","context":"Auth"}
▶ hunter2
```

- маскуються параметри й нерядкові повідомлення; **рядки повідомлень друкуються як є**, тож секрет, вставлений у текст, маска не врятує;
- вихідний об'єкт не змінюється;
- власну заміну задають об'єктом: `redact: { paths: ["password"], censor: "***" }`.

## 5. Налаштування `ConsoleLogger` і розширення

| Опція | Що робить |
|---|---|
| `logLevels` | увімкнені рівні (інакше — `NEST_LOG_LEVEL` або всі) |
| `json` | JSON-рядок на запис |
| `flattenParams` | параметри в корені JSON |
| `redact` | маскування властивостей |
| `prefix` | замість `Nest` у текстовому форматі |
| `timestamp` | `+Xms` від попереднього рядка |
| `colors` | кольори; вимикаються в JSON і при `NO_COLOR` |
| `context` | контекст за замовчуванням |
| `forceConsole` | писати через `console.log`/`console.error` (для тестових раннерів, що перехоплюють `console`) |
| `compact`, `depth`, `breakLength`, `sorted`... | форматування об'єктів у тексті (`util.inspect`) |

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ prefix: "Shop", timestamp: true }));
const logger = new Logger("Cart");
logger.log("first");
logger.log("second");
```

```text
[Shop] 12345  - 12/05/2026, 10:00:00 AM     LOG [Cart] first
[Shop] 12345  - 12/05/2026, 10:00:00 AM     LOG [Cart] second +0ms
```

Те, чого немає в опціях, змінюють **наслідуванням** від `ConsoleLogger`, перевизначаючи захищені методи. Наприклад, час у форматі ISO 8601:

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

class IsoLogger extends ConsoleLogger {
  protected getTimestamp() {
    return new Date(Date.UTC(2026, 11, 5, 10)).toISOString();
  }
}

Logger.overrideLogger(new IsoLogger());
new Logger("Cart").log("iso timestamp");
```

```text
[Nest] 12345  - 2026-12-05T10:00:00.000Z     LOG [Cart] iso timestamp
```

Наслідування зберігає все, на що Nest розраховує (рівні, буферизацію, формат помилок), тож це перший вибір перед написанням логера з нуля. У перевизначених `log`/`error` викликайте `super`.

## 6. Власна реалізація і DI

Повністю власний логер реалізує інтерфейс `LoggerService`: `log`, `error`, `warn` обов'язкові, `debug`, `verbose`, `fatal`, `setLogLevels` — необов'язкові. Щоб він міг отримувати залежності (наприклад, `ConfigService`), його реєструють як провайдер і передають Nest через `app.useLogger(app.get(...))`:

```ts
import { Injectable, Logger, LoggerService, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class LineLogger implements LoggerService {
  log(message: unknown, ...rest: unknown[]) {
    console.log("LOG", message, JSON.stringify(rest));
  }

  error(message: unknown, ...rest: unknown[]) {
    console.log("ERR", message, JSON.stringify(rest));
  }

  warn(message: unknown, ...rest: unknown[]) {
    console.log("WARN", message, JSON.stringify(rest));
  }
}

@Injectable()
class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  create() {
    this.logger.log("Order created", { orderId: 1 });
    this.logger.error("Payment failed");
    this.logger.debug("debug line");
  }
}

@Module({ providers: [LineLogger, OrdersService] })
class AppModule {}

const app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(LineLogger));
app.get(OrdersService).create();
await app.listen(0);
await app.close();
```

```text
▶ LOG Starting Nest application... ["NestFactory"]
▶ LOG AppModule dependencies initialized ["InstanceLoader"]
▶ LOG Order created [{"orderId":1},"OrdersService"]
▶ ERR Payment failed [null,"OrdersService"]
▶ LOG Nest application successfully started ["NestApplication"]
```

Що тут відбувається:

- провайдер `LineLogger` можна отримати лише після створення застосунку, а Nest пише логи вже під час створення. `bufferLogs: true` складає їх у буфер, і вони виходять через новий логер, а не через стандартний;
- буфер скидається сам: для HTTP-застосунку — у `app.listen()`, для контексту без HTTP — у `useLogger()`. Якщо запуск упав, буфер друкується одразу;
- `new Logger(OrdersService.name)` тепер **делегує** в `LineLogger`: контекст приходить останнім аргументом, а для `error` без стеку перед ним стоїть `undefined` (у JSON — `null`);
- `debug` пропав, бо `LineLogger` не має такого методу — фасад просто нічого не робить.

Пастка буферизації: якщо фабрика провайдера чи хук викличе `process.exit()` або запуск зависне назавжди (вічні спроби підключитися), буфер так і не надрукується. Кидайте винятки замість `process.exit`.

### Логер з контекстом через DI

Інколи логер хочуть упроваджувати в конструктор, а не створювати через `new`: щоб підмінити його в тестах чи додати власні методи. Тоді він має бути **transient** — інакше один екземпляр з одним контекстом ділитимуть усі класи. Контекст бере з `INQUIRER` — класу, який його запросив ([injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md)):

```ts
import { ConsoleLogger, Inject, Injectable, Module, Scope } from "@nestjs/common";
import { INQUIRER, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.TRANSIENT })
class AppLogger extends ConsoleLogger {
  constructor(@Inject(INQUIRER) parent: object) {
    super(parent?.constructor?.name ?? "App");
  }
}

@Injectable()
class UsersService {
  constructor(readonly logger: AppLogger) {}

  run() {
    this.logger.log("users job");
  }
}

@Injectable()
class OrdersService {
  constructor(readonly logger: AppLogger) {}

  run() {
    this.logger.warn("orders job");
  }
}

@Module({ providers: [AppLogger, UsersService, OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
app.get(UsersService).run();
app.get(OrdersService).run();
console.log(app.get(UsersService).logger === app.get(OrdersService).logger);
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [UsersService] users job
[Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [OrdersService] orders job
▶ false
```

`logger: false` вимкнув системний логер Nest, але `AppLogger` — окремий екземпляр `ConsoleLogger`, і він пише незалежно.

### Зовнішні бібліотеки

Pino чи Winston потрібні, коли вбудованого замало: кілька транспортів у процесі (файли, syslog, HTTP), власні серіалізатори, максимальна пропускна здатність. Підключають їх тим самим механізмом — класом, що реалізує `LoggerService`, або готовою інтеграцією (`nestjs-pino`), і `app.useLogger(...)`. Для більшості сервісів у контейнерах достатньо вбудованого JSON у stdout: збирання, ротацію й доставку робить платформа.

## 7. Логи запитів і кореляція

Interceptor бачить лише запити, що дійшли до обробника ([request-lifecycle.md](request-lifecycle.md)); відмови guard і 404 він пропустить. Повний журнал доступу пишуть у middleware через подію `finish` відповіді. А щоб рядки, записані **всередині** запиту, можна було зібрати разом, кожному запиту дають ідентифікатор і зберігають його в `AsyncLocalStorage`:

```ts
import { Controller, Get, Injectable, Logger, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

const requestContext = new AsyncLocalStorage<{ requestId: string }>();

@Injectable()
class AccessLogMiddleware implements NestMiddleware {
  private readonly logger = new Logger("HTTP");

  use(req: Request, res: Response, next: NextFunction) {
    const requestId = String(req.headers["x-request-id"] ?? "generated");
    res.on("finish", () => this.logger.log(`${req.method} ${req.originalUrl} ${res.statusCode}`, { requestId }));
    requestContext.run({ requestId }, next);
  }
}

@Controller()
class AppController {
  private readonly logger = new Logger(AppController.name);

  @Get("orders")
  orders() {
    this.logger.log("Loading orders", { requestId: requestContext.getStore()?.requestId });
    return [];
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AccessLogMiddleware).forRoutes("*path");
  }
}
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/orders, GET} route +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
GET /orders
x-request-id: r-1
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [AppController] Loading orders { requestId: 'r-1' }
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [HTTP] GET /orders 200 { requestId: 'r-1' }
→ 200 []
GET /missing
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [HTTP] GET /missing 404 { requestId: 'generated' }
→ 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
```

- рядок доступу для `/missing` теж є: middleware бачить і 404;
- щоб не передавати `requestId` вручну в кожен виклик, його додає сам логер: клас, що наслідує `ConsoleLogger`, читає `requestContext.getStore()` і доповнює параметри (задача в кінці нотатки);
- платформи трасування (OpenTelemetry, NestJS Observe) роблять те саме автоматично і додають `traceId` у кожен рядок.

### Що логує сам Nest

Нічого не обробивши, глобальний шар винятків логує **лише** помилки, що не є `HttpException`, — тобто справжні 500:

```ts
import { Controller, Get, HttpException, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("teapot")
  teapot() {
    throw new HttpException("I'm a teapot", 418);
  }

  @Get("crash")
  crash() {
    throw new Error("db down");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/teapot, GET} route +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/crash, GET} route +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
GET /teapot
→ 418 {"statusCode":418,"message":"I'm a teapot"}
GET /crash
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: db down
    at AppController.crash (main.js:16:15)
    ...
→ 500 {"statusCode":500,"message":"Internal server error"}
```

Очікувані помилки клієнта (400, 404, 418) не засмічують лог. Якщо їх теж треба бачити (наприклад, частоту 401), це робить журнал доступу або власний фільтр ([exception-filters.md](exception-filters.md)).

## 8. Логи в тестах

Тестовий модуль має власний метод `setLogger`: він замінює системний логер для цього модуля, а отже, і для всіх `new Logger(...)` у коді, що тестується. Так перевіряють, що потрібні рядки записано:

```ts
import { Injectable, Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class ImportService {
  private readonly logger = new Logger(ImportService.name);

  run(rows: number) {
    if (rows === 0) {
      this.logger.warn("Nothing to import");
    }
    return rows;
  }
}

const lines: string[] = [];
const moduleRef = await Test.createTestingModule({ providers: [ImportService] })
  .setLogger({
    log: () => {},
    error: () => {},
    warn: (message: unknown, context?: string) => lines.push(`${context}: ${message}`),
  })
  .compile();

moduleRef.get(ImportService).run(0);
console.log(lines);
```

```text
▶ [ 'ImportService: Nothing to import' ]
```

Інші варіанти: `Logger.overrideLogger(false)` щоб заглушити логи в усьому тестовому процесі, або `forceConsole: true`, якщо тестовий раннер перехоплює `console`, а не прямий запис у stdout.

## 9. Практики

- **Один рядок — одна подія, дані — параметрами.** `logger.log("Order created", { orderId })`, а не `"Order " + JSON.stringify(order) + " created"`: параметри можна шукати й агрегувати.
- **Контекст — назва класу.** `new Logger(OrdersService.name)` — рядки легко відфільтрувати.
- **Рівні за змістом.** `error` — щось зламалось і потребує уваги; `warn` — підозріло, але оброблено; `log` — значущі бізнес-події; `debug`/`verbose` — для розслідування, у production зазвичай вимкнені.
- **У production — JSON у stdout**, `logLevels` без `debug`, а рівень — з `NEST_LOG_LEVEL`/конфігурації, щоб тимчасово ввімкнути `debug` без перезбирання.
- **Жодних секретів і персональних даних** у тексті повідомлень; для параметрів — `redact`.
- **Помилка — разом зі стеком.** `logger.error(message, error.stack)` або сама помилка, але не лише `error.message`.
- **Не логувати одну помилку двічі.** Або обробляй і логуй, або прокидай далі (фільтр залогує) — інакше один збій дає три однакові записи на різних рівнях.

## Кілька способів зрозуміти

**1. Як розетка й прилад.** `Logger` у коді — розетка: класи вмикаються в неї і не знають, що всередині стіни. Реалізація (`ConsoleLogger`, JSON, власний `LoggerService`, Pino) — проводка, яку змінюють в одному місці, `main.ts`, не чіпаючи жодного класу.

**2. Як журнал на кораблі.** Кожен запис має час, хто писав (контекст), наскільки серйозно (рівень), що сталося (повідомлення) і факти (параметри). Корисний журнал — коли записи однакового формату й їх можна швидко переглянути за типом або рейсом (requestId).

**3. Як фільтр-сито.** Рівні — отвори сита: `>=warn` пропускає лише великі камені. Каскад означає, що сито не може пропустити дрібне, затримавши велике: `error` з'являється завжди, коли видно `warn`. Ліниві повідомлення — пісок, який навіть не насипають, якщо отвори його однаково не пропустять.

**4. Як дані, а не текст.** У production лог читає не людина, а програма: агрегатор шукає за `orderId`, рахує `level=error` за хвилину, будує сповіщення. Тому JSON, параметри замість інтерполяції, стабільні тексти повідомлень («Payment captured» без змінних частин) і маскування — не прикраси, а вимоги до формату даних.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `logger.log("msg", "extra")` в екземплярі з контекстом | `"extra"` стає окремим повідомленням | інтерполяція або об'єкт параметрів |
| `logger: ["debug"]` в очікуванні лише debug | вмикаються також `error`, `warn`, `log`, `fatal` (каскад) | `filterLogLevels` з явним виразом |
| `logger.error(error.message)` | губиться стек | `logger.error(message, error.stack)` або сама помилка |
| секрет інтерпольовано в текст | `redact` його не маскує | секрети не логувати; дані — параметрами |
| `useLogger(app.get(MyLogger))` без `bufferLogs` | рядки запуску вже вийшли стандартним логером | `bufferLogs: true` |
| `MyLogger` без `Scope.TRANSIENT` і `setContext` у конструкторі | усі класи ділять один контекст — останній встановлений | transient або `new Logger(Class.name)` |
| логування запитів в interceptor | немає рядків для 404 і відмов guard | middleware з `res.on("finish")` |
| `process.exit()` у фабриці провайдера при `bufferLogs` | лог помилки не друкується | кидати виняток |
| і обробляти, і прокидати помилку з логуванням на кожному рівні | дублікати в логах | логувати там, де помилку остаточно оброблено |
| `JSON.stringify` великих об'єктів у `debug` | витрати навіть при вимкненому рівні | ліниве повідомлення `() => ...` |

## Шпаргалка

```ts
const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({ json: true, logLevels: filterLogLevels(process.env.LOG_LEVEL ?? ">=log"), redact: ["password", "authorization"] }),
});

const app2 = await NestFactory.create(AppModule, { bufferLogs: true });
app2.useLogger(app2.get(MyLogger));
app2.useLogger(["error", "warn"]);

private readonly logger = new Logger(OrdersService.name);
this.logger.log("Order created", { orderId });
this.logger.error("Payment failed", error.stack);
this.logger.debug(() => `state: ${JSON.stringify(state)}`);
Logger.log("Listening", "Bootstrap");

class MyLogger extends ConsoleLogger {}
@Injectable({ scope: Scope.TRANSIENT }) class AppLogger extends ConsoleLogger {}

Test.createTestingModule({ ... }).setLogger(fakeLogger);
```

```text
рівні:  fatal > error > warn > log > debug > verbose
каскад: масив вмикає все, що важливіше за найважливіший рівень у ньому
filterLogLevels: ">=warn" | ">warn" | "log,error" | "debug" | "" (усе)
змінна: NEST_LOG_LEVEL (якщо рівні не задано в коді)
```

## Задачі для закріплення

### Рівень 1. Рівні

**1.** Що надрукує програма?

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ logLevels: ["warn"] }));
const logger = new Logger("App");
logger.log("log");
logger.warn("warn");
logger.error("error");
logger.debug("debug");
logger.fatal("fatal");
```

**2.** Що надрукує програма? Рівні `verbose` і `fatal` в одному масиві.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ logLevels: ["verbose", "fatal"] }));
const logger = new Logger("App");
for (const level of ["fatal", "error", "warn", "log", "debug", "verbose"] as const) {
  logger[level](level);
}
```

**3.** Що надрукує програма?

```ts
import { filterLogLevels } from "@nestjs/common";

console.log(filterLogLevels(">=log"));
console.log(filterLogLevels(">error"));
console.log(filterLogLevels("warn,debug"));
try {
  filterLogLevels(">=loud");
} catch (error) {
  console.log((error as Error).message);
}
```

**4.** Що надрукує програма? Запуск: `NEST_LOG_LEVEL=error node main.js`.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

const fromEnv = new Logger("Env");
fromEnv.warn("warn via env");
fromEnv.error("error via env");

const explicit = new ConsoleLogger("Explicit", { logLevels: ["log"] });
explicit.warn("warn explicit");
explicit.log("log explicit");
```

**5.** Що надрукує програма? `logger: false` і власні виклики `Logger`.

```ts
import { Injectable, Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Jobs {
  private readonly logger = new Logger(Jobs.name);

  run() {
    this.logger.error("job failed");
    console.log("job done");
  }
}

@Module({ providers: [Jobs] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
app.get(Jobs).run();
```

**6.** Що надрукує програма? Скільки разів виконається дорога функція?

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

let serialized = 0;
const expensive = () => {
  serialized++;
  return JSON.stringify({ items: 3 });
};

Logger.overrideLogger(new ConsoleLogger({ logLevels: ["log"] }));
const logger = new Logger("Cart");
logger.debug(`eager ${expensive()}`);
logger.debug(() => `lazy ${expensive()}`);
if (Logger.isLevelEnabled("debug")) {
  logger.debug(`guarded ${expensive()}`);
}
console.log("serialized:", serialized);
```

**7.** Що надрукує програма? Зміна рівнів після створення.

```ts
import { Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
const logger = new Logger("Runtime");
logger.log("before");
app.useLogger(["debug"]);
logger.log("after");
logger.debug("debug after");
logger.verbose("verbose after");
```

**8.** Чому рівень логування зручно задавати змінною оточення, а не константою в коді? Які рівні вмикати в production?

### Рівень 2. Аргументи і формат

**9.** Що надрукує програма?

```ts
import { Logger } from "@nestjs/common";

const logger = new Logger("Users");
logger.log("User registered", { userId: 7 });
logger.log("User registered", "Auth");
logger.log("User registered", 7);
```

**10.** Що надрукує програма? Статичні виклики.

```ts
import { Logger } from "@nestjs/common";

Logger.log("Listening on 3000", "Bootstrap");
Logger.log("No context");
Logger.warn("Deprecated config", { key: "DB_HOST" }, "Config");
Logger.error("Crashed", "Bootstrap");
```

**11.** Що надрукує програма? `ConsoleLogger` напряму і `setContext`.

```ts
import { ConsoleLogger } from "@nestjs/common";

const logger = new ConsoleLogger("Initial");
logger.log("one");
logger.setContext("Changed");
logger.log("two");
logger.log("three", "PerCall");
logger.resetContext();
logger.log("four");
```

**12.** Що надрукує програма? Порядок кількох параметрів з однаковим ключем.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true }));
new Logger("Merge").log("merged", { a: 1, b: 1 }, { b: 2, c: 3 });
```

**13.** Що надрукує програма? Екземпляр класу як параметр.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

class Order {
  constructor(readonly id: number) {}
}

Logger.overrideLogger(new ConsoleLogger({ json: true }));
const logger = new Logger("Orders");
logger.log("plain object", { id: 1 });
logger.log("class instance", new Order(2));
```

**14.** Що надрукує програма? `error` у текстовому режимі.

```ts
import { Logger } from "@nestjs/common";

const logger = new Logger("Db");
logger.error("Query failed", "not a stack, just text");
logger.error("Query failed", "Error: timeout\n    at query (db.ts:3:1)");
```

**15.** Що надрукує програма? `timestamp: true` в екземпляра.

```ts
import { Logger } from "@nestjs/common";

const timed = new Logger("Timed", { timestamp: true });
const plain = new Logger("Plain");
timed.log("first");
plain.log("second");
timed.log("third");
```

**16.** Що надрукує програма? Наслідування від `Logger` замість `ConsoleLogger`.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

class Good extends ConsoleLogger {}
class Bad extends Logger {}

Logger.overrideLogger(new Good());
new Logger("App").log("good logger works");
try {
  Logger.overrideLogger(new Bad());
} catch (error) {
  console.log("thrown:", (error as Error).message);
}
```

**17.** Що надрукує програма? Повідомлення-об'єкт у тексті з `compact`.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ compact: true, colors: false }));
new Logger("Stats").log({ users: 3, active: 2 });
new Logger("Stats").log("with params", { users: 3 });
```

**18.** Чому параметри краще передавати об'єктом, а не вставляти в текст повідомлення?

### Рівень 3. JSON і маскування

**19.** Що надрукує програма?

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true }));
Logger.log("static", "Boot");
new Logger("Svc").warn("no params");
new Logger("Svc").log("with array", [1, 2]);
```

**20.** Що надрукує програма? `flattenParams` і колізія ключів.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true, flattenParams: true }));
new Logger("Svc").log("flat", { userId: 1, context: "fake", message: "fake", traceId: "t-1" });
```

**21.** Що надрукує програма? Маскування за назвою і за шляхом.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true, redact: ["token", "db.password"] }));
new Logger("Cfg").log("loaded", {
  token: "a",
  auth: { Token: "b" },
  db: { password: "c", user: "app" },
  password: "d",
  users: [{ token: "e" }],
});
```

**22.** Що надрукує програма? Власна заміна в `redact` і текстовий режим.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ redact: { paths: ["apiKey"], censor: "***" } }));
const settings = { apiKey: "sk-live-123", region: "eu" };
new Logger("Client").log("configured", settings);
console.log(settings.apiKey);
```

**23.** Що надрукує програма? Помилка з `cause` у JSON.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true }));
const cause = new Error("ECONNREFUSED");
cause.stack = "Error: ECONNREFUSED";
const error = new Error("Payment provider unavailable", { cause });
error.stack = "Error: Payment provider unavailable";
new Logger("Payments").error(error);
```

**24.** Що надрукує програма? Маскування в помилці.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

class ApiError extends Error {
  constructor(message: string, readonly request: { headers: Record<string, string> }) {
    super(message);
    this.stack = `ApiError: ${message}`;
  }
}

Logger.overrideLogger(new ConsoleLogger({ json: true, redact: ["authorization"] }));
new Logger("Http").error(new ApiError("401 from upstream", { headers: { authorization: "Bearer secret" } }));
```

**25.** Чому в контейнерах логи пишуть у stdout у форматі JSON, а не у файли з ротацією зсередини застосунку?

### Рівень 4. Власні логери і DI

**26.** Що надрукує програма? Делегування з фасаду у власний логер.

```ts
import { Logger, LoggerService } from "@nestjs/common";

class ArgsLogger implements LoggerService {
  log(message: unknown, ...rest: unknown[]) {
    console.log("log", JSON.stringify([message, ...rest]));
  }
  error(message: unknown, ...rest: unknown[]) {
    console.log("error", JSON.stringify([message, ...rest]));
  }
  warn(message: unknown, ...rest: unknown[]) {
    console.log("warn", JSON.stringify([message, ...rest]));
  }
}

Logger.overrideLogger(new ArgsLogger());
const logger = new Logger("Svc");
logger.log("a");
logger.log("b", { x: 1 });
logger.error("c");
logger.error("d", "stack-text");
Logger.warn("e", "StaticCtx");
logger.debug("f");
```

**27.** Що надрукує програма? Власний логер без `bufferLogs`.

```ts
import { Injectable, LoggerService, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class TagLogger implements LoggerService {
  log(message: unknown, context?: string) {
    console.log(`[tag] ${context}: ${message}`);
  }
  error(message: unknown) {
    console.log(`[tag] error ${message}`);
  }
  warn(message: unknown) {
    console.log(`[tag] warn ${message}`);
  }
}

@Module({ providers: [TagLogger] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useLogger(app.get(TagLogger));
await app.listen(0);
await app.close();
```

**28.** Що надрукує програма? Той самий код з `bufferLogs: true`.

```ts
import { Injectable, LoggerService, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class TagLogger implements LoggerService {
  log(message: unknown, context?: string) {
    console.log(`[tag] ${context}: ${message}`);
  }
  error(message: unknown) {
    console.log(`[tag] error ${message}`);
  }
  warn(message: unknown) {
    console.log(`[tag] warn ${message}`);
  }
}

@Module({ providers: [TagLogger] })
class AppModule {}

const app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(TagLogger));
await app.listen(0);
await app.close();
```

**29.** Що надрукує програма? Логер-singleton з `setContext`.

```ts
import { ConsoleLogger, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class SharedLogger extends ConsoleLogger {}

@Injectable()
class UsersService {
  constructor(private readonly logger: SharedLogger) {
    this.logger.setContext("UsersService");
  }
  run() {
    this.logger.log("users");
  }
}

@Injectable()
class OrdersService {
  constructor(private readonly logger: SharedLogger) {
    this.logger.setContext("OrdersService");
  }
  run() {
    this.logger.log("orders");
  }
}

@Module({ providers: [SharedLogger, UsersService, OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
app.get(UsersService).run();
app.get(OrdersService).run();
```

**30.** Що надрукує програма? Власний логер з `ConfigService` через DI.

```ts
import { ConsoleLogger, Injectable, Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Injectable()
class AppLogger extends ConsoleLogger {
  constructor(config: ConfigService) {
    super({ json: config.get("LOG_FORMAT") === "json", logLevels: ["log", "warn", "error", "fatal"] });
  }
}

@Module({
  imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ LOG_FORMAT: "json" })] })],
  providers: [AppLogger],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
app.useLogger(app.get(AppLogger));
new Logger("Main").log("ready");
new Logger("Main").debug("hidden");
```

**31.** Що надрукує програма? Запуск падає, а логи буферизовано.

```ts
import { Injectable, LoggerService, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    {
      provide: "DB",
      useFactory: () => {
        throw new Error("Cannot connect to database");
      },
    },
  ],
})
class AppModule {}

await NestFactory.create(AppModule, { bufferLogs: true });
```

**32.** Що надрукує програма? Transient-логер у двох екземплярах одного класу.

```ts
import { ConsoleLogger, Inject, Injectable, Module, Scope } from "@nestjs/common";
import { INQUIRER, NestFactory } from "@nestjs/core";

let created = 0;

@Injectable({ scope: Scope.TRANSIENT })
class AppLogger extends ConsoleLogger {
  constructor(@Inject(INQUIRER) parent: object) {
    super(`${parent?.constructor?.name}#${++created}`);
  }
}

@Injectable()
class A {
  constructor(readonly first: AppLogger, readonly second: AppLogger) {}
}

@Module({ providers: [AppLogger, A] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const a = app.get(A);
a.first.log("first");
a.second.log("second");
console.log("created:", created);
```

### Рівень 5. Запити, помилки і тести

**33.** Що поверне сервер і що буде в лозі? Guard відмовляє, а логування — в interceptor.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Logger, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import { tap } from "rxjs";

@Injectable()
class LogInterceptor implements NestInterceptor {
  private readonly logger = new Logger("HTTP");
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(tap(() => this.logger.log(`${req.method} ${req.url}`)));
  }
}

@Injectable()
class DenyGuard implements CanActivate {
  canActivate() {
    return false;
  }
}

@Controller()
@UseInterceptors(LogInterceptor)
class AppController {
  @Get("open")
  open() {
    return "open";
  }

  @Get("closed")
  @UseGuards(DenyGuard)
  closed() {
    return "closed";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /open
GET /closed
```

**34.** Що поверне сервер і що буде в лозі? Фільтр обробив помилку сам.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch()
class SilentFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(500).json({ error: "internal" });
  }
}

@Controller()
class AppController {
  @Get("fail")
  @UseFilters(SilentFilter)
  fail() {
    throw new Error("disk full");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /fail
```

**35.** Що надрукує програма? Тест перевіряє рядки логу.

```ts
import { Injectable, Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  charge(amount: number) {
    if (amount > 1000) {
      this.logger.warn("Large payment", { amount });
    }
    this.logger.log("Charged", { amount });
  }
}

const calls: unknown[][] = [];
const moduleRef = await Test.createTestingModule({ providers: [PaymentsService] })
  .setLogger({
    log: (...args: unknown[]) => calls.push(["log", ...args]),
    warn: (...args: unknown[]) => calls.push(["warn", ...args]),
    error: () => {},
  })
  .compile();

moduleRef.get(PaymentsService).charge(5000);
console.log(JSON.stringify(calls));
```

**36.** Що надрукує програма? `Logger.overrideLogger(false)`.

```ts
import { Logger } from "@nestjs/common";

Logger.overrideLogger(false);
new Logger("Quiet").error("you will not see this");
Logger.log("nor this");
console.log("enabled:", Logger.isLevelEnabled("error"));
```

**37.** Що поверне сервер і що буде в лозі? Журнал доступу з тривалістю.

```ts
import { Controller, Get, Injectable, Logger, MiddlewareConsumer, Module, NestMiddleware, NestModule, UnauthorizedException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class AccessLog implements NestMiddleware {
  private readonly logger = new Logger("Access");
  use(req: Request, res: Response, next: NextFunction) {
    res.on("finish", () => {
      const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "log";
      this.logger[level](`${req.method} ${req.originalUrl}`, { status: res.statusCode });
    });
    next();
  }
}

@Controller()
class AppController {
  @Get("ok")
  ok() {
    return "ok";
  }

  @Get("private")
  private() {
    throw new UnauthorizedException();
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AccessLog).forRoutes("*path");
  }
}
```

```http
GET /ok
GET /private
```

**38.** Що надрукує програма? Подвійне логування однієї помилки.

```ts
import { Controller, Get, Injectable, InternalServerErrorException, Logger, Module } from "@nestjs/common";

@Injectable()
class Repo {
  private readonly logger = new Logger(Repo.name);
  find() {
    try {
      throw new Error("connection reset");
    } catch (error) {
      this.logger.error("Query failed");
      throw error;
    }
  }
}

@Controller()
class AppController {
  private readonly logger = new Logger(AppController.name);
  constructor(private readonly repo: Repo) {}

  @Get("items")
  items() {
    try {
      return this.repo.find();
    } catch (error) {
      this.logger.error("Cannot load items");
      throw error;
    }
  }
}

@Module({ controllers: [AppController], providers: [Repo] })
class AppModule {}
```

```http
GET /items
```

**39.** Що надрукує програма? `requestId` з `AsyncLocalStorage` у паралельних операціях.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";

const context = new AsyncLocalStorage<{ requestId: string }>();

class ContextLogger extends ConsoleLogger {
  log(message: unknown, ...rest: unknown[]) {
    const requestId = context.getStore()?.requestId;
    super.log(message, ...(requestId ? [{ requestId }] : []), ...rest);
  }
}

Logger.overrideLogger(new ContextLogger({ json: true }));
const logger = new Logger("Worker");

async function handle(id: string, delay: number) {
  await new Promise((resolve) => setTimeout(resolve, delay));
  logger.log("step 1");
  await new Promise((resolve) => setTimeout(resolve, delay));
  logger.log("step 2");
}

await Promise.all([context.run({ requestId: "A" }, () => handle("A", 10)), context.run({ requestId: "B" }, () => handle("B", 15))]);
logger.log("outside");
```

**40.** Що розумніше логувати при неочікуваній помилці в обробнику і чого не логувати?

**41.** Що надрукує програма? `isLevelEnabled` у статичного логера і в екземпляра `ConsoleLogger`.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

const own = new ConsoleLogger("Own", { logLevels: ["error"] });
Logger.overrideLogger(new ConsoleLogger({ logLevels: ["debug"] }));
console.log(Logger.isLevelEnabled("debug"), Logger.isLevelEnabled("log"), Logger.isLevelEnabled("fatal"));
console.log(own.isLevelEnabled("debug"), own.isLevelEnabled("fatal"));
```

**42.** Що надрукує програма? Помилка першим аргументом у тексті і JSON-параметри.

```ts
import { ConsoleLogger, Logger } from "@nestjs/common";

Logger.overrideLogger(new ConsoleLogger({ json: true }));
const error = new TypeError("amount must be a number");
error.stack = "TypeError: amount must be a number";
new Logger("Billing").error("Charge failed", error.stack, { orderId: 9 });
new Logger("Billing").error(error);
```

**43.** Що поверне сервер і що буде в лозі? `HttpException` з причиною 500.

```ts
import { Controller, Get, InternalServerErrorException, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("a")
  a() {
    throw new InternalServerErrorException("Payment provider failed");
  }

  @Get("b")
  b() {
    throw new TypeError("Cannot read properties of undefined");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
```

**44.** Чим відрізняється `new Logger(Context.name)` у полі класу від упровадженого через конструктор transient-логера? Що обрати за замовчуванням?

### Рівень 6. Практика

**45.** Напишіть `ContextLogger extends ConsoleLogger`, який до **кожного** запису рівнів `log`, `warn` і `error` додає параметр `requestId` з `AsyncLocalStorage` (якщо він є). Підключіть його через `Logger.overrideLogger` з `json: true` і перевірте: виклик усередині `als.run({ requestId: "r-42" }, ...)` з `warn("slow query", { ms: 900 })` і виклик поза контекстом `log("idle")`.

**46.** Напишіть middleware `AccessLogMiddleware`, що після завершення відповіді пише через `new Logger("Access")` рядок `<METHOD> <url> <status>`. Рівень: `error` для 5xx, `warn` для 4xx, `log` для решти. Підключіть до всіх маршрутів; обробник `GET /ok` повертає `"ok"`, `GET /boom` кидає `Error`.

**47.** Напишіть `PrefixedJsonLogger extends ConsoleLogger`, який у JSON-режимі додає до кожного запису поле `service` з назвою сервісу, переданою в конструктор, — через перевизначення захищеного методу `getJsonLogObject`. Підключіть з `json: true` для сервісу `orders-api` і зробіть `new Logger("Orders").log("created", { orderId: 1 })`.

**48.** Напишіть transient-логер `AppLogger extends ConsoleLogger`, контекст якого — назва класу-споживача з `INQUIRER`, і з власним методом `audit(action: string, params: object)`, що пише `log` з повідомленням `audit: <action>`. Використайте його в `BillingService.refund(id)` і викличте `refund(5)` у контексті застосунку з `logger: false`.

**49.** Напишіть тест-перевірку без бібліотек: модуль з `ImportService`, що логує `warn("Skipped rows", { count })`, якщо в масиві є `null`, і `log("Imported", { count })` для решти. Через `setLogger` зберіть виклики `warn` у масив і надрукуйте його для вхідних даних `[1, null, 2, null]`.

**50.** Ви підключаєте логування до нового сервісу, що працюватиме в Kubernetes. Опишіть конфігурацію логів від `main.ts` до коду сервісів.

### Відповіді

1. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [App] warn
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [App] error
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   FATAL [App] fatal
   ```

2. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   FATAL [App] fatal
   [Nest] 12345  - 12/05/2026, 10:00:00 AM VERBOSE [App] verbose
   ```
   Каскад іде від **найважливішого** рівня в масиві, тобто `fatal`, а над ним нічого немає. `verbose` — найменш важливий рівень і вмикається лише сам. Порядок елементів у масиві значення не має.

3. Результат:

   ```text
   ▶ [ 'log', 'warn', 'error', 'fatal' ]
   ▶ [ 'fatal' ]
   ▶ [ 'warn', 'debug' ]
   ▶ parse error (unknown log level): >=loud
   ```

4. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Env] error via env
   [Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [Explicit] warn explicit
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Explicit] log explicit
   ```
   Без явних рівнів `ConsoleLogger` читає `NEST_LOG_LEVEL`, а одиночний рівень вмикає себе й усе важливіше. Рівні, задані в коді, мають пріоритет над змінною.

5. `▶ job done`. `logger: false` вимикає системний логер, а з ним і всі виклики через фасад `Logger`, навіть `error`. Тому вимикати логи повністю в production небезпечно: зникнуть і повідомлення про справжні збої.

6. `▶ serialized: 1`. Шаблонний рядок обчислюється **до** виклику `debug`, навіть якщо рівень вимкнено. Функція або перевірка `isLevelEnabled` відкладають роботу.

7. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Runtime] after
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   DEBUG [Runtime] debug after
   ```

8. Рівень — це конфігурація середовища, а не логіки: локально хочеться бачити `debug`, у production — лише важливе, а під час розслідування інциденту — тимчасово ввімкнути `debug` на одному сервісі без нової збірки. Змінна (`NEST_LOG_LEVEL` або власна через `filterLogLevels(process.env.LOG_LEVEL)`) дає це перезапуском з іншим значенням. У production зазвичай `>=log` (або `>=warn` для дуже навантажених сервісів): `log` — бізнес-події, `warn` і `error` — проблеми, `fatal` — аварії; `debug` і `verbose` вимкнені, бо вони дорогі за обсягом і часто містять чутливі деталі. Важливо, що каскад гарантує: обравши рівень, ви ніколи не втратите важливіших за нього.

9. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Users] User registered { userId: 7 }
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Users] User registered
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Users] Auth
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Users] User registered
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Users] 7
   ```

10. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Bootstrap] Listening on 3000
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG No context
   [Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [Config] Deprecated config { key: 'DB_HOST' }
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Bootstrap] Crashed
   ```

11. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Initial] one
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Changed] two
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [PerCall] three
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Initial] four
   ```

12. `▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"merged","context":"Merge","params":{"a":1,"b":2,"c":3}}`

13. Результат:

   ```text
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"plain object","context":"Orders","params":{"id":1}}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"class instance","context":"Orders"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":{"id":2},"context":"Orders"}
   ```
   Параметрами вважаються лише «плоскі» об'єкти (літерали, `Object.create(null)`). Екземпляр класу друкується як окреме повідомлення — окремим записом. Сутності ORM, DTO й помилки варто розкладати в плоский об'єкт: `{ orderId: order.id }`.

14. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Db] Query failed
   ▶ not a stack, just text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Db] Query failed
   Error: timeout
       at query (db.ts:3:1)
       ...
   ```
   Екземпляр з контекстом передає в `ConsoleLogger` два аргументи — `(stack, context)`, тож другий рядок завжди потрапляє в слот стеку і друкується окремим рядком як є, навіть якщо це не стек. Вгадування «стек чи контекст» працює лише тоді, коли після повідомлення рівно один рядок (статичний виклик або `ConsoleLogger` напряму).

15. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Timed] first
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Plain] second
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Timed] third +0ms
   ```

16. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [App] good logger works
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR Using the "extends Logger" instruction is not allowed in Nest v9. Please, use "extends ConsoleLogger" instead.
   ▶ thrown: Using the "extends Logger" instruction is not allowed in Nest v9. Please, use "extends ConsoleLogger" instead.
   ```
   `Logger` — фасад, який сам делегує системному логеру; розширюють реалізацію, `ConsoleLogger`. Nest перевіряє це під час виконання, пише помилку поточним логером і кидає виняток.

17. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Stats] Object(2) { users: 3, active: 2 }
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Stats] with params { users: 3 }
   ```

18. Текст `Order 17 for user 5 failed after 3 retries` агрегатор бачить як унікальний рядок: його не згрупувати з подібними, не відфільтрувати за `userId = 5`, не порахувати середню кількість спроб. Стабільне повідомлення `Order failed` з параметрами `{ orderId: 17, userId: 5, retries: 3 }` дає однаковий текст для всіх подібних подій (групування й сповіщення за текстом) і окремі поля, за якими шукають і будують графіки. До того ж параметри проходять через `redact`, а текст — ні, тож секрет у параметрах можна замаскувати, а в тексті — ні. Інтерполяція доречна лише для коротких, справді людських деталей, які ніхто не шукатиме.

19. Результат:

   ```text
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"static","context":"Boot"}
   ▶ {"level":"warn","pid":12345,"timestamp":1764928800000,"message":"no params","context":"Svc"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"with array","context":"Svc"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":[1,2],"context":"Svc"}
   ```

20. `▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"flat","context":"Svc","userId":1,"traceId":"t-1"}`

21. `▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"loaded","context":"Cfg","params":{"token":"[REDACTED]","auth":{"Token":"[REDACTED]"},"db":{"password":"[REDACTED]","user":"app"},"password":"d","users":[{"token":"[REDACTED]"}]}}`. Ім'я без крапки маскує властивість на будь-якій глибині і без урахування регістру (`Token`), заходячи й у масиви. Шлях `db.password` маскує лише `password` усередині `db` — верхньорівневий `password` лишився відкритим.

22. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Client] configured { apiKey: '***', region: 'eu' }
   ▶ sk-live-123
   ```

23. `▶ {"level":"error","pid":12345,"timestamp":1764928800000,"message":"Payment provider unavailable","context":"Payments","error":{"name":"Error","message":"Payment provider unavailable","stack":"Error: Payment provider unavailable","cause":{"name":"Error","message":"ECONNREFUSED","stack":"Error: ECONNREFUSED"}}}`

24. `▶ {"level":"error","pid":12345,"timestamp":1764928800000,"message":"401 from upstream","context":"Http","error":{"name":"Error","message":"401 from upstream","stack":"ApiError: 401 from upstream"}}`. Власні поля помилки (`request`) у запис не потрапляють узагалі: серіалізуються лише `name`, `message`, `stack` і `cause`. Секрет не витік, але й корисні деталі зникли — передавайте їх окремим параметром, і тоді `redact` їх замаскує. Зверніть увагу й на `name`: це `"Error"`, бо клас не встановив `this.name`.

25. Контейнер — короткоживучий і замінний: файли всередині зникають разом з ним, а диск може переповнитися. Платформа (Docker, Kubernetes, ECS, Cloud Run) уже збирає stdout/stderr кожного контейнера і доставляє в агрегатор; ротація, буферизація, повтори при збоях мережі — її відповідальність, а не застосунку. Якщо писати у файли чи напряму в мережу з процесу, з'являються проблеми, які платформа вже вирішила: блокування при повільному диску, втрата логів при падінні, конфігурація транспортів у кожному сервісі. JSON — бо агрегатор має розібрати запис на поля (рівень, контекст, параметри, `traceId`) без крихких регулярних виразів; один рядок на запис гарантує, що багаторядковий стек не розпадеться на кілька записів.

26. Результат:

   ```text
   ▶ log ["a","Svc"]
   ▶ log ["b",{"x":1},"Svc"]
   ▶ error ["c",null,"Svc"]
   ▶ error ["d","stack-text","Svc"]
   ▶ warn ["e","StaticCtx"]
   ```

27. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   ▶ [tag] NestApplication: Nest application successfully started
   ```
   Без `bufferLogs` рядки створення застосунку вже надруковано стандартним логером ще до `useLogger`; власний формат почався лише з `listen`. У production це дає змішаний формат (текст і JSON) на початку кожного запуску.

28. Результат:

   ```text
   ▶ [tag] NestFactory: Starting Nest application...
   ▶ [tag] InstanceLoader: AppModule dependencies initialized
   ▶ [tag] NestApplication: Nest application successfully started
   ```

29. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [OrdersService] users
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [OrdersService] orders
   ```
   `SharedLogger` — singleton, тож обидва сервіси отримали один екземпляр, і другий `setContext` перезаписав перший. Звідси вимога `Scope.TRANSIENT` для логерів з контекстом через DI.

30. Результат:

   ```text
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"Starting Nest application...","context":"NestFactory"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"ConfigLoadedModule dependencies initialized","context":"InstanceLoader"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"ConfigHostModule dependencies initialized","context":"InstanceLoader"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"ConfigModule dependencies initialized","context":"InstanceLoader"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"AppModule dependencies initialized","context":"InstanceLoader"}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"ready","context":"Main"}
   ```

31. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionHandler] Error: Cannot connect to database
       at InstanceWrapper.useFactory [as metatype] (main.js:17:27)
       ...
   💥 Error: Cannot connect to database
   ```
   Провайдер не створився, власний логер підключити не встигли, тож Nest друкує буфер і помилку стандартним `ConsoleLogger`. Без цього механізму `bufferLogs` ховав би саме ту помилку, через яку запуск зламався.

32. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [A#1] first
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [A#1] second
   ▶ created: 1
   ```
   Transient-провайдер створюється окремо для кожного класу-споживача, а не для кожного параметра: обидва параметри `A` отримали один екземпляр. Для різних споживачів (`UsersService`, `OrdersService`) екземпляри були б різні.

33. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/open, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/closed, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
   GET /open
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [HTTP] GET /open
   → 200 open
   GET /closed
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

34. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/fail, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
   GET /fail
   → 500 {"error":"internal"}
   ```
   Стандартний рядок `ExceptionsHandler` пише `BaseExceptionFilter`. Власний фільтр, що не наслідує його і не логує сам, робить справжні збої невидимими: клієнт отримав 500, а в лозі — нічого.

35. `▶ [["log","RootTestModule dependencies initialized","InstanceLoader"],["warn","Large payment",{"amount":5000},"PaymentsService"],["log","Charged",{"amount":5000},"PaymentsService"]]`. Фейковий логер отримує і системні рядки самого тестового модуля (`InstanceLoader`), тож перевіряють конкретні виклики (фільтр за контекстом чи повідомленням), а не загальну кількість. Контекст `new Logger(...)` завжди приходить останнім аргументом.

36. `▶ enabled: false`

37. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/ok, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/private, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
   GET /ok
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Access] GET /ok { status: 200 }
   → 200 ok
   GET /private
   [Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [Access] GET /private { status: 401 }
   → 401 {"message":"Unauthorized","statusCode":401}
   ```

38. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/items, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
   GET /items
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Repo] Query failed
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [AppController] Cannot load items
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: connection reset
       at Repo.find (main.js:16:19)
       ...
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Одна проблема дала три записи на трьох рівнях, і лише останній містить стек. При розслідуванні це виглядає як три різні помилки. Правило: або обробити помилку і залогувати, або прокинути без логування, а логує той, хто її остаточно обробляє (тут — глобальний фільтр).

39. Результат:

   ```text
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"step 1","context":"Worker","params":{"requestId":"A"}}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"step 1","context":"Worker","params":{"requestId":"B"}}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"step 2","context":"Worker","params":{"requestId":"A"}}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"step 2","context":"Worker","params":{"requestId":"B"}}
   ▶ {"level":"log","pid":12345,"timestamp":1764928800000,"message":"outside","context":"Worker"}
   ```

40. Логувати варто те, що допоможе відтворити і знайти причину: повідомлення і стек помилки (з `cause`), ідентифікатор запиту/трасування, маршрут і метод, ідентифікатори сутностей (`orderId`, `userId`), назву операції, тривалість, кількість спроб, статус відповіді зовнішнього сервісу. Не варто логувати паролі, токени, ключі API, заголовок `Authorization`, cookie, повні номери карток, персональні дані понад потрібне (email, телефон, адреса — лише якщо це справді необхідно, і з урахуванням GDPR), а також цілі тіла запитів і відповідей: там найчастіше й ховаються секрети, до того ж це дорого за обсягом. Захист — дані тільки параметрами, `redact` для відомих імен полів і код-рев'ю на нові рядки логу.

41. Результат:

   ```text
   ▶ true true true
   ▶ false true
   ```

42. Результат:

   ```text
   ▶ {"level":"error","pid":12345,"timestamp":1764928800000,"message":"Charge failed","context":"Billing","stack":"TypeError: amount must be a number","params":{"orderId":9}}
   ▶ {"level":"error","pid":12345,"timestamp":1764928800000,"message":"amount must be a number","context":"Billing","error":{"name":"TypeError","message":"amount must be a number","stack":"TypeError: amount must be a number"}}
   ```

43. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/a, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/b, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
   GET /a
   → 500 {"message":"Payment provider failed","error":"Internal Server Error","statusCode":500}
   GET /b
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] TypeError: Cannot read properties of undefined
       at AppController.b (main.js:16:15)
       ...
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Стандартний шар винятків логує лише помилки, що **не** є `HttpException`. `InternalServerErrorException` — теж `HttpException`, тож явно кинута 500 не логується зовсім. Якщо ви перетворюєте збій на `InternalServerErrorException`, залогуйте причину самі або передайте її в `cause` і логуйте у фільтрі.

44. `new Logger(...)` — фасад без DI: його не треба реєструвати в модулях, контекст задано одразу, а реалізацію все одно можна замінити глобально (`useLogger`, `overrideLogger`, `setLogger` у тестах). Мінуси — не можна додати власних методів (на кшталт `audit()`) і підмінити логер для одного класу. Упроваджений `Scope.TRANSIENT` логер (з контекстом з `INQUIRER`) — звичайна залежність: видно в конструкторі, легко підмінити в тесті конкретного класу, можна мати власні методи й залежності (конфігурацію, `AsyncLocalStorage`-сервіс). Мінуси — його треба експортувати з модуля, а transient-провайдер зі своїми залежностями ускладнює граф. За замовчуванням — `new Logger(Class.name)`: просто і достатньо в більшості сервісів; DI-логер — коли потрібні власні методи або підміна на рівні класу.

45. Один з розв'язків:

   ```ts
   import { ConsoleLogger, Logger } from "@nestjs/common";
   import { AsyncLocalStorage } from "node:async_hooks";
   
   const als = new AsyncLocalStorage<{ requestId: string }>();
   
   class ContextLogger extends ConsoleLogger {
     private withContext(rest: unknown[]) {
       const requestId = als.getStore()?.requestId;
       return requestId ? [{ requestId }, ...rest] : rest;
     }
   
     log(message: unknown, ...rest: unknown[]) {
       super.log(message, ...this.withContext(rest));
     }
   
     warn(message: unknown, ...rest: unknown[]) {
       super.warn(message, ...this.withContext(rest));
     }
   
     error(message: unknown, ...rest: unknown[]) {
       super.error(message, ...this.withContext(rest));
     }
   }
   
   Logger.overrideLogger(new ContextLogger({ json: true }));
   const logger = new Logger("Db");
   als.run({ requestId: "r-42" }, () => logger.warn("slow query", { ms: 900 }));
   logger.log("idle");
   ```

46. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Logger, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
   import type { NextFunction, Request, Response } from "express";
   
   @Injectable()
   class AccessLogMiddleware implements NestMiddleware {
     private readonly logger = new Logger("Access");
   
     use(req: Request, res: Response, next: NextFunction) {
       res.on("finish", () => {
         const line = `${req.method} ${req.originalUrl} ${res.statusCode}`;
         if (res.statusCode >= 500) {
           this.logger.error(line);
         } else if (res.statusCode >= 400) {
           this.logger.warn(line);
         } else {
           this.logger.log(line);
         }
       });
       next();
     }
   }
   
   @Controller()
   class AppController {
     @Get("ok")
     ok() {
       return "ok";
     }
   
     @Get("boom")
     boom() {
       throw new Error("boom");
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(AccessLogMiddleware).forRoutes("*path");
     }
   }
   ```

   Перевірка:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/ok, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/boom, GET} route +0ms
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
   GET /ok
   [Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [Access] GET /ok 200
   → 200 ok
   GET /nope
   [Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [Access] GET /nope 404
   → 404 {"message":"Cannot GET /nope","error":"Not Found","statusCode":404}
   ```

47. Один з розв'язків:

   ```ts
   import { ConsoleLogger, ConsoleLoggerOptions, Logger } from "@nestjs/common";
   
   class PrefixedJsonLogger extends ConsoleLogger {
     constructor(
       private readonly service: string,
       options: ConsoleLoggerOptions,
     ) {
       super(options);
     }
   
     protected getJsonLogObject(message: unknown, options: Parameters<ConsoleLogger["getJsonLogObject"]>[1]) {
       return { ...super.getJsonLogObject(message, options), service: this.service };
     }
   }
   
   Logger.overrideLogger(new PrefixedJsonLogger("orders-api", { json: true }));
   new Logger("Orders").log("created", { orderId: 1 });
   ```

48. Один з розв'язків:

   ```ts
   import { ConsoleLogger, Inject, Injectable, Module, Scope } from "@nestjs/common";
   import { INQUIRER, NestFactory } from "@nestjs/core";
   
   @Injectable({ scope: Scope.TRANSIENT })
   class AppLogger extends ConsoleLogger {
     constructor(@Inject(INQUIRER) parent: object) {
       super(parent?.constructor?.name ?? "App");
     }
   
     audit(action: string, params: object) {
       this.log(`audit: ${action}`, params);
     }
   }
   
   @Injectable()
   class BillingService {
     constructor(private readonly logger: AppLogger) {}
   
     refund(id: number) {
       this.logger.audit("refund", { paymentId: id });
     }
   }
   
   @Module({ providers: [AppLogger, BillingService] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   app.get(BillingService).refund(5);
   ```

49. Один з розв'язків:

   ```ts
   import { Injectable, Logger } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   
   @Injectable()
   class ImportService {
     private readonly logger = new Logger(ImportService.name);
   
     run(rows: (number | null)[]) {
       const skipped = rows.filter((row) => row === null).length;
       if (skipped) {
         this.logger.warn("Skipped rows", { count: skipped });
       }
       this.logger.log("Imported", { count: rows.length - skipped });
     }
   }
   
   const warnings: unknown[][] = [];
   const moduleRef = await Test.createTestingModule({ providers: [ImportService] })
     .setLogger({ log: () => {}, error: () => {}, warn: (...args: unknown[]) => warnings.push(args) })
     .compile();
   
   moduleRef.get(ImportService).run([1, null, 2, null]);
   console.log(JSON.stringify(warnings));
   ```

50. У `main.ts`: `NestFactory.create(AppModule, { bufferLogs: true })`, далі `app.useLogger(app.get(AppLogger))`, де `AppLogger extends ConsoleLogger` — провайдер, що бере з `ConfigService` формат (`json: true` у production, текст локально), рівні (`filterLogLevels(config.get("LOG_LEVEL") ?? ">=log")`) і `redact` для `password`, `token`, `authorization`, `cookie`; він же додає `requestId`/`traceId` з `AsyncLocalStorage` та поле `service`. Middleware на всі маршрути створює чи бере `x-request-id`, кладе його в `AsyncLocalStorage`, повертає в заголовку відповіді і пише журнал доступу на `finish` (рівень за статусом, тривалість). Сервіси використовують `private readonly logger = new Logger(Class.name)` і пишуть стабільні повідомлення з параметрами. Глобальний фільтр або стандартний `ExceptionsHandler` логує лише 5xx зі стеком; очікувані 4xx видно в журналі доступу. Усе йде в stdout, збирання й доставку робить кластер (Fluent Bit, агент хмари). У тестах — `setLogger` з фейком або `Logger.overrideLogger(false)`.
