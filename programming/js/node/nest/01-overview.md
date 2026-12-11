# NestJS: огляд фреймворку

NestJS — фреймворк для серверних застосунків на Node.js і TypeScript. Він не замінює HTTP-сервер, а працює поверх нього: під капотом Express, Fastify або вбудований модуль `node:http`. Nest дає те, чого бракує мінімалістичним бібліотекам: обов'язкову структуру з **модулів**, контейнер **впровадження залежностей** (dependency injection, DI), **декоратори**, які описують маршрути й залежності, і чіткий **конвеєр обробки запиту** (middleware → guards → interceptors → pipes → handler → filters).

Ця нотатка — вхід у курс. Вона показує повний маленький застосунок, пояснює, що відбувається між `NestFactory.create()` і першою відповіддю, як декоратори перетворюються на метадані, які є HTTP-платформи, як влаштований проєкт і що робить CLI. Кожна тема тут лише намічена — детально вона розібрана в окремій нотатці.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [02-controllers.md](02-controllers.md), [03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md), [04-modules.md](04-modules.md), [07.1-request-lifecycle.md](07.1-request-lifecycle.md), [../../typescript/decorators.md](../../typescript/decorators.md).

Під прикладами стоїть блок результатів: рядки `GET /path` — запит до застосунку, `→ 200 …` — статус і тіло відповіді, `▶` — що надруковано в консоль, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript, `💥` — виняток під час запуску. Якщо в прикладі немає функції `bootstrap`, застосунок створено звичайним `NestFactory.create(AppModule)` і запущено на вільному порту.

---

## 1. Перший застосунок

Мінімальний Nest-застосунок складається з трьох видів класів:

- **провайдер** (`@Injectable()`) — клас з логікою, який Nest сам створює і передає тим, кому він потрібен;
- **контролер** (`@Controller()`) — клас, методи якого обробляють HTTP-маршрути;
- **модуль** (`@Module()`) — клас-контейнер, який каже Nest, які контролери й провайдери належать разом.

```ts
import { Controller, Get, Injectable, Module, Param } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class GreetingService {
  greet(name: string) {
    return `Hello, ${name}!`;
  }
}

@Controller("greetings")
class GreetingController {
  constructor(private readonly greetings: GreetingService) {}

  @Get()
  root() {
    return { message: this.greetings.greet("world") };
  }

  @Get(":name")
  one(@Param("name") name: string) {
    return this.greetings.greet(name);
  }
}

@Module({
  controllers: [GreetingController],
  providers: [GreetingService],
})
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
```

```text
GET /greetings
→ 200 {"message":"Hello, world!"}
GET /greetings/Ann
→ 200 Hello, Ann!
  content-type: text/html; charset=utf-8
GET /unknown
→ 404 {"message":"Cannot GET /unknown","error":"Not Found","statusCode":404}
```

Що тут видно:

1. `@Controller("greetings")` задає префікс шляху, `@Get(":name")` — решту шляху з параметром.
2. Повернутий об'єкт Nest серіалізує в JSON, рядок віддає як текст (`text/html` — так Express позначає рядок за замовчуванням).
3. Конструктор `GreetingController` просить `GreetingService` — і отримує його. Ніде немає `new GreetingService()`: екземпляр створив **IoC-контейнер** Nest.
4. Для невідомого шляху Nest сам відповідає `404` у стандартному форматі `{ message, error, statusCode }`.

## 2. Що відбувається під час запуску

Запуск складається з двох етапів.

`NestFactory.create(AppModule)`:

1. **Сканує граф модулів.** Починаючи з кореневого `AppModule`, читає метадані `@Module()` і рекурсивно обходить `imports`.
2. **Реєструє провайдери і контролери** кожного модуля в його контейнері.
3. **Створює екземпляри.** Для кожного класу читає типи параметрів конструктора, знаходить для них провайдери (створюючи їх першими) і викликає `new`. Кожен провайдер за замовчуванням — **одинак** (singleton): один екземпляр на весь застосунок.

`app.listen(port)` спершу викликає `app.init()` (якщо його ще не викликали явно):

4. **Будує маршрути**: реєструє middleware, проходить по методах контролерів, читає `@Get`/`@Post`… і реєструє обробники в Express (або іншій платформі).
5. **Викликає хуки життєвого циклу** `onModuleInit`, `onApplicationBootstrap` ([05.3-lifecycle-events.md](05.3-lifecycle-events.md)).
6. Лише тоді **відкриває порт**.

Порядок добре видно з логів Nest:

```ts
import { Controller, Get, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class ClockService implements OnModuleInit {
  constructor() {
    console.log("ClockService created");
  }
  onModuleInit() {
    console.log("ClockService ready");
  }
}

@Controller("clock")
class ClockController {
  constructor(private readonly clock: ClockService) {
    console.log("ClockController created");
  }

  @Get()
  now() {
    return "tick";
  }
}

@Module({ controllers: [ClockController], providers: [ClockService] })
class AppModule {}

const app = await NestFactory.create(AppModule);
console.log("before listen");
await app.listen(3000);
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
▶ ClockService created
▶ ClockController created
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
▶ before listen
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] ClockController {/clock}: +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/clock, GET} route +0ms
▶ ClockService ready
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
GET /clock
→ 200 tick
```

Логи `[Nest] …` за замовчуванням друкує вбудований `ConsoleLogger` ([08.2-logging.md](08.2-logging.md)): `InstanceLoader` — модуль ініціалізовано, `RoutesResolver` і `RouterExplorer` — знайдено контролер і змаплено маршрути. Сервіс створено раніше за контролер, бо контролер від нього залежить. Обидва конструктори відпрацювали ще в `create()`, а `onModuleInit` — уже всередині `listen()`, після реєстрації маршрутів.

## 3. Декоратори і метадані

Декоратор у Nest майже нічого не «робить» у момент виклику — він **записує метадані** на клас чи метод через `Reflect.defineMetadata` (бібліотека `reflect-metadata`). Пізніше Nest читає ці метадані й будує з них застосунок. Тому декоратори — це декларативний опис, а не код, що виконується на кожен запит.

```ts
import "reflect-metadata";
import { Controller, Get, Injectable } from "@nestjs/common";

@Injectable()
class UsersService {}

@Controller("users")
class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get("active")
  active() {
    return [];
  }
}

console.log(Reflect.getMetadataKeys(UsersController));
console.log(Reflect.getMetadata("path", UsersController));
console.log(Reflect.getMetadata("design:paramtypes", UsersController));
console.log(Reflect.getMetadata("path", UsersController.prototype.active));
console.log(Reflect.getMetadata("method", UsersController.prototype.active));
```

```text
▶ [
▶   'design:paramtypes',
▶   '__controller__',
▶   'path',
▶   'host',
▶   'scope:options',
▶   '__version__'
▶ ]
▶ users
▶ [ [class UsersService] ]
▶ active
▶ 0
```

Видно службові ключі Nest: `__controller__` (клас — контролер), `path` (префікс), `host` (піддомен), `scope:options` (область видимості), `__version__` (версія API). Найважливіший ключ — `design:paramtypes`. Його записує **не Nest, а компілятор TypeScript**, коли в `tsconfig.json` увімкнено `emitDecoratorMetadata` і клас має хоч один декоратор. Саме з цього масиву Nest дізнається, що конструктору треба `UsersService`. `method: 0` — це `RequestMethod.GET` з переліку методів.

Без `emitDecoratorMetadata` (або під інструментом, що його не підтримує, наприклад `tsx`/esbuild) типів параметрів немає, і DI ламається:

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class GreetingService {
  greet() {
    return "hi";
  }
}

@Controller()
class AppController {
  constructor(private readonly greetings: GreetingService) {}

  @Get()
  root() {
    return { hasService: this.greetings !== undefined };
  }
}

@Module({ controllers: [AppController], providers: [GreetingService] })
class AppModule {}
```

```text
GET /
→ 200 {"hasService":false}
```

Nest не падає — він просто не знає, що передати, і конструктор отримує `undefined`. Перша спроба викликати `this.greetings.greet()` закінчилася б помилкою `500`. Тому в `tsconfig.json` Nest-проєкту завжди є:

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

Nest використовує **експериментальні** (legacy) декоратори TypeScript, а не стандартні декоратори ECMAScript: лише вони підтримують декоратори параметрів (`@Param()`, `@Body()`, `@Inject()`) і метадані типів. Різницю пояснено в [../../typescript/decorators.md](../../typescript/decorators.md).

## 4. Застосунок: `INestApplication`

`NestFactory.create()` повертає об'єкт застосунку. Основні методи:

| Метод | Що робить |
|---|---|
| `listen(port, host?)` | запускає HTTP-сервер |
| `setGlobalPrefix("api")` | додає префікс до всіх маршрутів |
| `enableCors(options?)` | вмикає CORS |
| `enableVersioning(options)` | версіонування API ([09.3-http-features.md](09.3-http-features.md)) |
| `useGlobalPipes / Guards / Interceptors / Filters(...)` | глобальні компоненти конвеєра |
| `use(middleware)` | глобальне middleware платформи |
| `get(Token)` | дістати провайдер з контейнера |
| `enableShutdownHooks()` | реагувати на `SIGTERM`/`SIGINT` |
| `close()` | зупинити сервер і викликати хуки завершення |
| `getHttpAdapter()`, `getHttpServer()` | адаптер платформи і «сирий» `http.Server` |

Налаштування в `main.ts` виконуються **до** `listen()`:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("health")
class HealthController {
  @Get()
  check() {
    return { status: "ok" };
  }
}

@Module({ controllers: [HealthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
app.enableCors({ origin: "https://example.com" });
await app.listen(3000);
```

```text
GET /api/health
→ 200 {"status":"ok"}
  access-control-allow-origin: https://example.com
GET /health
→ 404 [HTML] Cannot GET /health
```

Запит `/health` без префікса взагалі не дійшов до Nest: маршруту немає, і відповів сам Express своєю HTML-сторінкою 404 (у блоці результатів показано її текст).

`create()` приймає другим аргументом опції застосунку. Найуживаніші:

| Опція | Значення |
|---|---|
| `logger` | `false`, масив рівнів (`["error", "warn"]`) або власний логер |
| `cors` | те саме, що `enableCors()` |
| `bufferLogs` | тримати логи до підключення власного логера |
| `abortOnError` | `true` (типово) — при помилці запуску завершити процес з кодом 1; `false` — кинути виняток |
| `rawBody` | зберігати сире тіло запиту (для перевірки підписів вебхуків) |
| `routeConflictPolicy`, `routeResolutionStrategy` | діагностика конфліктів маршрутів (з v12, [02-controllers.md](02-controllers.md)) |

## 5. Застосунок без класу `AppModule`

З версії 12 маленький застосунок може передати метадані кореневого модуля прямо в `create()` — Nest сам створить клас `AppModule`:

```ts
import { Controller, Get } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller()
class PingController {
  @Get("ping")
  ping() {
    return "pong";
  }
}

const app = await NestFactory.create({ controllers: [PingController] });
await app.listen(3000);
```

```text
GET /ping
→ 200 pong
```

Власний клас модуля потрібен, коли кореневий модуль має middleware (метод `configure()`), хуки життєвого циклу або на нього треба послатися (`app.select(AppModule)`).

## 6. HTTP-платформи

Код контролерів не залежить від платформи. Платформу обирають одним аргументом `create()`:

| Пакет | Адаптер | Тип застосунку | Коли |
|---|---|---|---|
| `@nestjs/platform-express` | типовий | `NestExpressApplication` | за замовчуванням, найбільша екосистема middleware |
| `@nestjs/platform-fastify` | `FastifyAdapter` | `NestFastifyApplication` | швидкий, свої плагіни |
| `@nestjs/platform-node` | `NodeAdapter` | `NestNodeApplication` | з v12.3 — рекомендований для нових проєктів, найшвидший, `node:http` + Express-подібні помічники |

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NodeAdapter } from "@nestjs/platform-node";
import { FastifyAdapter } from "@nestjs/platform-fastify";

@Controller()
class InfoController {
  @Get()
  info() {
    return { ok: true };
  }
}

@Module({ controllers: [InfoController] })
class AppModule {}

for (const adapter of [undefined, new NodeAdapter(), new FastifyAdapter()]) {
  const app = adapter ? await NestFactory.create(AppModule, adapter) : await NestFactory.create(AppModule);
  await app.init();
  console.log(app.getHttpAdapter().getType());
  await app.close();
}
```

```text
▶ express
▶ node
▶ fastify
```

`app.init()` ініціалізує застосунок без запуску сервера — так роблять у тестах. Якщо передати адаптер, тип `app` (з v12.6) виводиться з нього, і доступні методи саме цієї платформи. Без адаптера тип можна вказати явно: `NestFactory.create<NestExpressApplication>(AppModule)`.

Прив'язуватися до платформи варто якомога менше: `@Req()`/`@Res()` дають об'єкти Express чи Fastify, і код з ними вже не переноситься ([02-controllers.md](02-controllers.md)).

## 7. Контекст застосунку без HTTP

Не кожен процес — HTTP-сервер. Для скриптів, cron-задач, CLI-утиліт, воркерів черг є **standalone application**: той самий DI-контейнер і модулі, але без маршрутів і сервера.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class ReportService {
  build() {
    return ["users: 3", "orders: 7"];
  }
}

@Module({ providers: [ReportService] })
class ReportModule {}

const ctx = await NestFactory.createApplicationContext(ReportModule);
const report = ctx.get(ReportService);
console.log(report.build().join(", "));
console.log(report === ctx.get(ReportService));
await ctx.close();
```

```text
▶ users: 3, orders: 7
▶ true
```

`ctx.get()` повертає той самий одинак, що отримують усі інші класи. У HTTP-застосунку `app.get()` працює так само.

## 8. Помилки під час запуску

Найчастіша помилка новачка — провайдер не зареєстровано в модулі:

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class MailService {}

@Controller()
class SignupController {
  constructor(private readonly mail: MailService) {}

  @Get()
  root() {
    return "ok";
  }
}

@Module({ controllers: [SignupController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { abortOnError: false });
await app.listen(3000);
```

```text
💥 UnknownDependenciesException: Nest can't resolve dependencies of the SignupController (?). Please make sure that the argument MailService at index [0] is available in the AppModule module.
```

Повідомлення називає клас (`SignupController`), позицію параметра (`?` у списку, `index [0]`) і модуль, де Nest шукав. З типовим `abortOnError: true` Nest друкує ту саму помилку в лог і завершує процес з кодом 1; з `false` — кидає виняток, який можна перехопити.

## 9. Структура проєкту

`nest new my-app` створює проєкт такого вигляду:

```text
my-app/
├── src/
│   ├── app.controller.ts
│   ├── app.controller.spec.ts
│   ├── app.module.ts
│   ├── app.service.ts
│   └── main.ts
├── test/
│   └── app.e2e-spec.ts
├── nest-cli.json
├── package.json
├── tsconfig.json
├── tsconfig.build.json
└── vitest.config.ts
```

З версії 12:

- CLI питає систему модулів: **ESM** (типово, тести на **Vitest**) або **CommonJS** (тести на Jest). Пакети самого Nest — лише ESM; CommonJS-застосунок завантажує їх через `require(esm)` (Node.js 20.19+ / 22.12+).
- В ESM-проєкті відносні імпорти пишуть з розширенням `.js`: `import { AppModule } from "./app.module.js"` — навіть коли файл `.ts`. Так вимагає `module: "nodenext"`. Замість `__dirname` — `import.meta.dirname`.
- `main.ts` закінчується `await bootstrap()` — top-level await у модулі ESM.
- Лінтер — **oxlint**, форматер — Prettier, TypeScript 6.
- `nest new` може підключити `@nestjs/observe` (хмарний сервіс моніторингу від авторів Nest) — модуль `ObserveModule` в `AppModule` і опцію `instrument` у `create()`. Для навчання їх можна прибрати.
- `nest new app --minimal` створює застосунок з одного файлу `src/main.ts`.

Великий проєкт ділять на **фіче-модулі** — по папці на предметну область:

```text
src/
├── main.ts
├── app.module.ts
├── users/
│   ├── users.module.ts
│   ├── users.controller.ts
│   ├── users.service.ts
│   ├── dto/
│   │   ├── create-user.dto.ts
│   │   └── update-user.dto.ts
│   └── entities/user.entity.ts
└── common/
    ├── guards/
    ├── interceptors/
    └── filters/
```

Імена файлів — `назва.тип.ts` (`users.service.ts`), класи — `UsersService`. Це конвенція CLI, а не вимога фреймворку.

## 10. Nest CLI

| Команда | Що робить |
|---|---|
| `nest new app` | новий проєкт (`--type esm\|cjs`, `--minimal`, `--skip-tests`, `--package-manager`) |
| `nest generate <schematic> <name>` (`nest g`) | згенерувати файл і зареєструвати його в модулі |
| `nest g resource users` | модуль + контролер + сервіс + DTO + сутність для CRUD |
| `nest start` / `--watch` / `--debug` | зібрати й запустити, з перезапуском при змінах |
| `nest build` | зібрати в `dist/` (`-b swc` — швидкий збирач SWC) |
| `nest info` | версії Node, Nest-пакетів, ОС |
| `nest upgrade` | перевести всі `@nestjs/*` на нову мажорну версію |

Основні схеми для `nest g`: `module` (`mo`), `controller` (`co`), `service` (`s`), `provider` (`pr`), `guard` (`gu`), `interceptor` (`itc`), `pipe` (`pi`), `filter` (`f`), `middleware` (`mi`), `decorator` (`d`), `gateway` (`ga`), `resolver` (`r`), `resource` (`res`), `library` (`lib`). Прапорець `--dry-run` показує, що буде створено, без запису; `--no-spec` — без тестового файлу; `--flat` — без окремої папки.

## 11. Конвеєр запиту одним поглядом

Між надходженням запиту і відповіддю він проходить фіксований ланцюг:

```text
запит
  → middleware          (функції у стилі Express: логування, cookies, CORS)
  → guards              (чи можна взагалі: автентифікація, ролі)
  → interceptors (до)   (обгортка навколо обробника: час, кеш, трансформація)
  → pipes               (перетворення і валідація аргументів)
  → обробник у контролері
  → interceptors (після)
  → exception filters   (якщо десь кинуто виняток — перетворити на відповідь)
відповідь
```

Кожна ланка має свою нотатку, а порядок і способи прив'язки (глобально, на контролер, на метод) зведено в [07.1-request-lifecycle.md](07.1-request-lifecycle.md).

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, NestMiddleware, PipeTransform, Query, UseGuards, UseInterceptors, MiddlewareConsumer, NestModule } from "@nestjs/common";
import { tap } from "rxjs";

class LogMiddleware implements NestMiddleware {
  use(req: unknown, res: unknown, next: () => void) {
    console.log("1 middleware");
    next();
  }
}

class AllowGuard implements CanActivate {
  canActivate() {
    console.log("2 guard");
    return true;
  }
}

class TimingInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    console.log("3 interceptor before");
    return next.handle().pipe(tap(() => console.log("6 interceptor after")));
  }
}

@Injectable()
class UpperPipe implements PipeTransform {
  transform(value: string) {
    console.log("4 pipe");
    return value.toUpperCase();
  }
}

@Controller("echo")
class EchoController {
  @Get()
  @UseGuards(AllowGuard)
  @UseInterceptors(TimingInterceptor)
  echo(@Query("text", UpperPipe) text: string) {
    console.log("5 handler");
    return text;
  }
}

@Module({ controllers: [EchoController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LogMiddleware).forRoutes("*");
  }
}
```

```text
GET /echo?text=hi
▶ 1 middleware
▶ 2 guard
▶ 3 interceptor before
▶ 4 pipe
▶ 5 handler
▶ 6 interceptor after
→ 200 HI
```

## 12. Nest чи «голий» Express

| | Express | Nest |
|---|---|---|
| Структура | будь-яка | модулі, контролери, провайдери |
| Залежності | `require`/`import` і ручне створення | IoC-контейнер, впровадження через конструктор |
| Валідація, авторизація | бібліотеки middleware на вибір | pipes, guards — частина фреймворку |
| Тестування | вручну підміняти модулі | `Test.createTestingModule` з підміною провайдерів |
| Транспорт | HTTP | HTTP, WebSocket, мікросервіси, GraphQL з тими самими компонентами |
| Поріг входу | низький | вищий: декоратори, DI, RxJS в interceptors |
| Коли | маленький сервіс, прототип | командна розробка, довге життя коду, багато доменів |

Nest не «повільніший Express»: накладні витрати на маршрутизацію незначні порівняно з роботою з базою, а з `NodeAdapter` чи Fastify він швидший за Express-застосунок.

---

## Кілька способів зрозуміти

Ключовий приклад — `UsersController`, що отримує `UsersService` через конструктор.

**1. Як креслення будинку.** Декоратори — це креслення: «тут кімната (маршрут), сюди підвести воду (залежність)». `NestFactory.create()` — будівельник, що читає креслення і зводить будинок. Самі креслення нічого не будують.

**2. Як таблиця в пам'яті.** Після запуску в Nest є дві таблиці: «токен → екземпляр» (контейнер: `UsersService → {…}`) і «метод + шлях → обробник» (маршрутизатор: `GET /users → UsersController.findAll`). Запит лише шукає рядок у другій таблиці; екземпляри з першої давно створено.

**3. Через порівняння з ручним кодом.** Усе, що робить Nest, можна написати руками:

```ts
const usersService = new UsersService();
const usersController = new UsersController(usersService);
expressApp.get("/users", (req, res) => res.json(usersController.findAll()));
```

Nest генерує цей «клей» з метаданих. Чим більше класів, тим більше клею він економить — і тим важливіше, що порядок створення він обчислює сам.

**4. Через метадані.** `Reflect.getMetadata("design:paramtypes", UsersController)` повертає `[UsersService]` — це і є «запит» контролера до контейнера. `Reflect.getMetadata("path", UsersController)` повертає `"users"` — це «адреса» контролера. Увесь Nest — читач цих метаданих.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| Провайдер не додано в `providers` модуля | `UnknownDependenciesException` під час запуску | зареєструвати провайдер або імпортувати модуль, що його експортує |
| Немає `emitDecoratorMetadata` / запуск через `tsx` | залежності конструктора — `undefined` | запускати через `nest start` або `tsc`/SWC з метаданими |
| Забули `@Injectable()` на класі із залежностями | Nest не знає типів параметрів конструктора | позначати декоратором кожен провайдер |
| Відносний імпорт без `.js` в ESM | `ERR_MODULE_NOT_FOUND` при запуску | `./app.module.js` |
| Налаштування після `listen()` | глобальний префікс чи pipe не діє | усе налаштовувати до `listen()` |
| `@Res()` у звичайному обробнику | відповідь не відправляється, запит висить | повертати значення або `@Res({ passthrough: true })` |
| Логіка в контролері | дублювання, важко тестувати | контролер лише приймає запит і делегує сервісу |
| `new Service()` вручну всередині класу | обхід контейнера: інший екземпляр, неможливо підмінити в тестах | отримувати через конструктор |

## Шпаргалка

```ts
@Injectable()
export class CatsService {}

@Controller("cats")
export class CatsController {
  constructor(private readonly cats: CatsService) {}
  @Get(":id") findOne(@Param("id") id: string) {}
}

@Module({ imports: [], controllers: [CatsController], providers: [CatsService], exports: [] })
export class CatsModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
await app.listen(process.env.PORT ?? 3000);

const ctx = await NestFactory.createApplicationContext(AppModule);
ctx.get(CatsService);
```

```sh
nest new app --type esm
nest g resource cats
nest start --watch
```

## Задачі для закріплення

### Рівень 1. Перший застосунок

**1.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("hello")
class HelloController {
  @Get()
  hello() {
    return { text: "hi" };
  }
}

@Module({ controllers: [HelloController] })
class AppModule {}
```

```http
GET /hello
```

**2.** Що поверне запит? Зверніть увагу на шлях.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("hello")
class HelloController {
  @Get("world")
  hello() {
    return "hi";
  }
}

@Module({ controllers: [HelloController] })
class AppModule {}
```

```http
GET /hello
GET /hello/world
```

**3.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller()
class NumbersController {
  @Get("numbers")
  list() {
    return [1, 2, 3];
  }

  @Get("count")
  count() {
    return 3;
  }
}

@Module({ controllers: [NumbersController] })
class AppModule {}
```

```http
GET /numbers
GET /count #h=content-type
```

**4.** Які три види класів становлять мінімальний Nest-застосунок і за що відповідає кожен?

**5.** Що надрукує програма?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class CounterService {
  value = 0;
  next() {
    return ++this.value;
  }
}

@Controller("counter")
class CounterController {
  constructor(private readonly counter: CounterService) {}

  @Get()
  next() {
    return this.counter.next();
  }
}

@Module({ controllers: [CounterController], providers: [CounterService] })
class AppModule {}
```

```http
GET /counter
GET /counter
GET /counter
```

**6.** Що поверне запит?

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("users")
class UsersController {
  @Get(":id")
  one(@Param("id") id: string) {
    return { id, type: typeof id };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/42
```

**7.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("items")
class ItemsController {
  @Get()
  list() {
    return undefined;
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```http
GET /items #h=content-length
```

**8.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("time")
class TimeController {
  @Get()
  async now() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { done: true };
  }
}

@Module({ controllers: [TimeController] })
class AppModule {}
```

```http
GET /time
```

**9.** Напишіть застосунок з маршрутом `GET /sum?a=2&b=3`, що повертає `{ "sum": 5 }`. Логіку додавання винесіть у сервіс `MathService`. Підказка: `@Query("a")` дає рядок.

**10.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("a")
class AController {
  @Get()
  a() {
    return "A";
  }
}

@Controller("b")
class BController {
  @Get()
  b() {
    return "B";
  }
}

@Module({ controllers: [AController, BController] })
class AppModule {}
```

```http
GET /a
GET /b
GET /c
```

**11.** Що поверне запит? Метод `hidden` не має декоратора маршруту.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("x")
class XController {
  @Get()
  visible() {
    return this.hidden();
  }

  hidden() {
    return "secret";
  }
}

@Module({ controllers: [XController] })
class AppModule {}
```

```http
GET /x
GET /x/hidden
```

### Рівень 2. Запуск і метадані

**12.** У якому порядку з'являться рядки?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class A {
  constructor() {
    console.log("A");
  }
}

@Injectable()
class B {
  constructor(private readonly a: A) {
    console.log("B");
  }
}

@Controller()
class C {
  constructor(private readonly b: B) {
    console.log("C");
  }
}

@Module({ controllers: [C], providers: [B, A] })
class AppModule {}

console.log("start");
const app = await NestFactory.create(AppModule);
console.log("created");
await app.close();
```

**13.** Що надрукує програма?

```ts
import "reflect-metadata";
import { Injectable } from "@nestjs/common";

class Logger {}
class Repo {}

@Injectable()
class Service {
  constructor(logger: Logger, repo: Repo, name: string) {}
}

console.log(Reflect.getMetadata("design:paramtypes", Service));
```

**14.** Що надрукує програма? Клас не має жодного декоратора.

```ts
import "reflect-metadata";

class Logger {}

class Service {
  constructor(logger: Logger) {}
}

console.log(Reflect.getMetadata("design:paramtypes", Service));
```

**15.** Що надрукує програма?

```ts
import "reflect-metadata";
import { Controller, Delete, Get, Post } from "@nestjs/common";

@Controller("orders")
class OrdersController {
  @Get()
  list() {}

  @Post()
  create() {}

  @Delete(":id")
  remove() {}
}

const proto = OrdersController.prototype;
console.log(Reflect.getMetadata("path", OrdersController));
console.log(Reflect.getMetadata("method", proto.list), Reflect.getMetadata("method", proto.create), Reflect.getMetadata("method", proto.remove));
console.log(Reflect.getMetadata("path", proto.list), Reflect.getMetadata("path", proto.remove));
```

**16.** Чому під `tsx` (esbuild) Nest-застосунок запускається, але сервіси в конструкторах контролерів дорівнюють `undefined`?

**17.** Що поверне запит, якщо скомпілювати код без `emitDecoratorMetadata`, але з явним `@Inject()`?

```ts
import { Controller, Get, Inject, Injectable, Module } from "@nestjs/common";

@Injectable()
class GreetingService {
  greet() {
    return "hi";
  }
}

@Controller()
class AppController {
  constructor(@Inject(GreetingService) private readonly greetings: GreetingService) {}

  @Get()
  root() {
    return this.greetings.greet();
  }
}

@Module({ controllers: [AppController], providers: [GreetingService] })
class AppModule {}
```

```http
GET /
```

**18.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class IdService {
  id = Math.random();
}

@Module({ providers: [IdService] })
class AppModule {}

const ctx = await NestFactory.createApplicationContext(AppModule);
const a = ctx.get(IdService);
const b = ctx.get(IdService);
console.log(a === b);
await ctx.close();
```

**19.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

class NotRegistered {}

@Module({})
class AppModule {}

const ctx = await NestFactory.createApplicationContext(AppModule);
try {
  ctx.get(NotRegistered);
} catch (e) {
  console.log((e as Error).constructor.name);
}
await ctx.close();
```

**20.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("users")
class UsersController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api/v1");
await app.listen(3000);
```

```http
GET /api/v1/users
GET /users
```

**21.** Що надрукує програма?

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class DbService implements OnModuleInit {
  connected = false;
  onModuleInit() {
    this.connected = true;
  }
}

@Module({ providers: [DbService] })
class AppModule {}

const ctx = await NestFactory.createApplicationContext(AppModule);
console.log(ctx.get(DbService).connected);
await ctx.close();
```

**22.** Що поверне запит? Кореневий модуль задано метаданими.

```ts
import { Controller, Get, Injectable } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class NameService {
  name = "nest";
}

@Controller()
class NameController {
  constructor(private readonly names: NameService) {}

  @Get("name")
  name() {
    return this.names.name;
  }
}

const app = await NestFactory.create({ controllers: [NameController], providers: [NameService] });
await app.listen(3000);
```

```http
GET /name
```

**23.** Напишіть standalone-скрипт: модуль з провайдером `PriceService` (метод `total(items: number[])` повертає суму), створіть контекст застосунку, надрукуйте `total([10, 20, 12])` і закрийте контекст.

### Рівень 3. Платформи, проєкт і CLI

**24.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";

@Module({})
class AppModule {}

const app = await NestFactory.create(AppModule, new FastifyAdapter());
await app.init();
console.log(app.getHttpAdapter().getType());
await app.close();
```

**25.** Що поверне запит на Node-адаптері?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NodeAdapter } from "@nestjs/platform-node";

@Controller("p")
class PController {
  @Get()
  p() {
    return { platform: "node" };
  }
}

@Module({ controllers: [PController] })
class AppModule {}

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(3000);
```

```http
GET /p
GET /missing
```

**26.** Чому в ESM-проєкті Nest пишуть `import { AppModule } from "./app.module.js"`, хоча файл називається `app.module.ts`?

**27.** Що створює `nest g resource users` для REST?

**28.** Які дві опції `tsconfig.json` обов'язкові для Nest і навіщо кожна?

**29.** Що надрукує програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller()
class AController {
  @Get()
  a() {
    return 1;
  }
}

@Module({ controllers: [AController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.init();
console.log(typeof app.getHttpServer().listen, app.getHttpServer().listening);
await app.close();
```

**30.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("data")
class DataController {
  @Get()
  data() {
    return { ok: true };
  }
}

@Module({ controllers: [DataController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { cors: true });
await app.listen(3000);
```

```http
GET /data #h=access-control-allow-origin
Origin: https://shop.example
```

**31.** Що поверне запит? Префікс задано після `listen()`.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("users")
class UsersController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(3000);
app.setGlobalPrefix("api");
```

```http
GET /users
GET /api/users
```

**32.** Для чого `NestFactory.createApplicationContext()` і чим він відрізняється від `create()`?

### Рівень 4. Пастки і розуміння

**33.** Що станеться при запуску?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class TokenService {}

@Controller()
class AuthController {
  constructor(private readonly tokens: TokenService) {}

  @Get()
  root() {
    return "ok";
  }
}

@Module({ controllers: [AuthController] })
class AppModule {}
```

```http
GET /
```

**34.** Що поверне запит? Клас сервісу без `@Injectable()`, але без залежностей.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class PlainService {
  value() {
    return "plain";
  }
}

@Controller()
class AppController {
  constructor(private readonly plain: PlainService) {}

  @Get()
  root() {
    return this.plain.value();
  }
}

@Module({ controllers: [AppController], providers: [PlainService] })
class AppModule {}
```

```http
GET /
```

**35.** Що поверне запит? У `Wrapper` немає `@Injectable()`, але є залежність.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class Inner {
  name = "inner";
}

class Wrapper {
  constructor(public readonly inner: Inner) {}
}

@Controller()
class AppController {
  constructor(private readonly wrapper: Wrapper) {}

  @Get()
  root() {
    return { inner: this.wrapper.inner ?? null };
  }
}

@Module({ controllers: [AppController], providers: [Inner, Wrapper] })
class AppModule {}
```

```http
GET /
```

**36.** Що поверне запит? Обробник змінює поле контролера.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("visits")
class VisitsController {
  private visits = 0;

  @Get()
  visit() {
    this.visits++;
    return this.visits;
  }
}

@Module({ controllers: [VisitsController] })
class AppModule {}
```

```http
GET /visits
GET /visits
```

**37.** Що поверне запит, якщо обробник кидає звичайну помилку?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("boom")
class BoomController {
  @Get()
  boom() {
    throw new Error("database is down");
  }
}

@Module({ controllers: [BoomController] })
class AppModule {}
```

```http
GET /boom
```

**38.** Що надрукує програма і який буде статус відповіді?

```ts
import { CanActivate, Controller, Get, Module, UseGuards } from "@nestjs/common";

class DenyGuard implements CanActivate {
  canActivate() {
    console.log("guard");
    return false;
  }
}

@Controller("secret")
class SecretController {
  @Get()
  @UseGuards(DenyGuard)
  secret() {
    console.log("handler");
    return "data";
  }
}

@Module({ controllers: [SecretController] })
class AppModule {}
```

```http
GET /secret
```

**39.** Що поверне запит? Два методи з однаковим маршрутом.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("dup")
class DupController {
  @Get()
  first() {
    return "first";
  }

  @Get()
  second() {
    return "second";
  }
}

@Module({ controllers: [DupController] })
class AppModule {}
```

```http
GET /dup
```

**40.** Що станеться при запуску з `routeConflictPolicy`?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("dup")
class DupController {
  @Get()
  first() {
    return "first";
  }

  @Get()
  second() {
    return "second";
  }
}

@Module({ controllers: [DupController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { routeConflictPolicy: { duplicate: "error" } });
await app.listen(3000);
```

**41.** Що поверне запит? Порядок `:id` і `me` важливий.

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("users")
class UsersController {
  @Get(":id")
  one(@Param("id") id: string) {
    return `user ${id}`;
  }

  @Get("me")
  me() {
    return "current user";
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/me
GET /users/7
```

**42.** Що поверне запит з `routeResolutionStrategy: "specificity"`?

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("users")
class UsersController {
  @Get(":id")
  one(@Param("id") id: string) {
    return `user ${id}`;
  }

  @Get("me")
  me() {
    return "current user";
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { routeResolutionStrategy: "specificity" });
await app.listen(3000);
```

```http
GET /users/me
GET /users/7
```

**43.** Що надрукує програма?

```ts
import { Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class QueueService implements OnApplicationShutdown {
  onApplicationShutdown() {
    console.log("queue drained");
  }
}

@Module({ providers: [QueueService] })
class AppModule {}

const ctx = await NestFactory.createApplicationContext(AppModule);
console.log("working");
await ctx.close();
console.log("exit");
```

**44.** Чому в Nest радять тримати бізнес-логіку в сервісах, а не в контролерах? Наведіть три причини.

**45.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("users")
class UsersController {
  @Get()
  list() {
    return ["ann"];
  }
}

@Controller()
class HealthController {
  @Get("health")
  health() {
    return "ok";
  }
}

@Module({ controllers: [UsersController, HealthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api", { exclude: ["health"] });
await app.listen(3000);
```

```http
GET /api/users
GET /health
GET /api/health
```

**46.** Що станеться? У метаданих кореневого модуля помилка в назві властивості.

```ts
import { Controller, Get } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller()
class PingController {
  @Get()
  ping() {
    return "pong";
  }
}

const app = await NestFactory.create({ controller: [PingController] } as any, { abortOnError: false });
await app.listen(3000);
```

**47.** Ви запускаєте `node dist/main.js` і бачите `Cannot find module '.../dist/app.module'`. Код імпорту: `import { AppModule } from "./app.module"`. У чому причина і як виправити?

**48.** Що надрукує програма? Порівняйте `design:paramtypes` для інтерфейсу і класу.

```ts
import "reflect-metadata";
import { Injectable } from "@nestjs/common";

interface Clock {
  now(): number;
}

class SystemClock implements Clock {
  now() {
    return 0;
  }
}

@Injectable()
class A {
  constructor(clock: Clock) {}
}

@Injectable()
class B {
  constructor(clock: SystemClock) {}
}

console.log(Reflect.getMetadata("design:paramtypes", A));
console.log(Reflect.getMetadata("design:paramtypes", B));
```

**49.** Напишіть застосунок з префіксом `api` для всіх маршрутів, контролером `StatusController` на `GET /api/status`, що повертає `{ "up": true }`, і створенням застосунку на `NodeAdapter`.

**50.** Що надрукує програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return [];
  }

  @Get(":id")
  one() {
    return {};
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.init();
const router = app.getHttpAdapter().getInstance().router;
const paths = router.stack.filter((layer: any) => layer.route).map((layer: any) => `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
console.log(paths);
await app.close();
```

### Відповіді

1. Результат:

   ```text
   GET /hello
   → 200 {"text":"hi"}
   ```

2. Результат:

   ```text
   GET /hello
   → 404 {"message":"Cannot GET /hello","error":"Not Found","statusCode":404}
   GET /hello/world
   → 200 hi
   ```
   Метод обробляє лише `/hello/world`; для `/hello` маршруту немає.

3. Результат:

   ```text
   GET /numbers
   → 200 [1,2,3]
   GET /count
   → 200 3
     content-type: text/html; charset=utf-8
   ```
   Масив Nest серіалізує в JSON, а число, як і рядок, Express-адаптер відправляє текстом з `text/html`.

4. Провайдер (`@Injectable()`) містить логіку і створюється контейнером; контролер (`@Controller()`) приймає HTTP-запити і делегує роботу провайдерам; модуль (`@Module()`) групує контролери й провайдери та описує зв'язки з іншими модулями.

5. Результат:

   ```text
   GET /counter
   → 200 1
   GET /counter
   → 200 2
   GET /counter
   → 200 3
   ```
   Сервіс — одинак, тому стан зберігається між запитами.

6. Результат:

   ```text
   GET /users/42
   → 200 {"id":"42","type":"string"}
   ```
   Параметри шляху завжди приходять рядками; перетворення робить pipe ([06.2-pipes-and-validation.md](06.2-pipes-and-validation.md)).

7. Результат:

   ```text
   GET /items
   → 200
     content-length: 0
   ```
   `undefined` дає порожнє тіло зі статусом 200.

8. Результат:

   ```text
   GET /time
   → 200 {"done":true}
   ```
   Якщо обробник повертає Promise, Nest чекає на нього і відправляє результат.

9. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";
   
   @Injectable()
   class MathService {
     sum(a: number, b: number) {
       return a + b;
     }
   }
   
   @Controller("sum")
   class SumController {
     constructor(private readonly math: MathService) {}
   
     @Get()
     sum(@Query("a") a: string, @Query("b") b: string) {
       return { sum: this.math.sum(Number(a), Number(b)) };
     }
   }
   
   @Module({ controllers: [SumController], providers: [MathService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /sum?a=2&b=3
   → 200 {"sum":5}
   GET /sum?a=10&b=-4
   → 200 {"sum":6}
   ```

10. Результат:

   ```text
   GET /a
   → 200 A
   GET /b
   → 200 B
   GET /c
   → 404 {"message":"Cannot GET /c","error":"Not Found","statusCode":404}
   ```

11. Результат:

   ```text
   GET /x
   → 200 secret
   GET /x/hidden
   → 404 {"message":"Cannot GET /x/hidden","error":"Not Found","statusCode":404}
   ```
   Маршрутом стає лише метод з `@Get`/`@Post`…; звичайні методи контролера недоступні ззовні.

12. Результат:

   ```text
   ▶ start
   ▶ A
   ▶ B
   ▶ C
   ▶ created
   ```
   Порядок у масиві `providers` не важливий: Nest створює залежності раніше за тих, кому вони потрібні.

13. `▶ [ [class Logger], [class Repo], [Function: String] ]`. Компілятор записує конструктор типу кожного параметра; для `string` це `String`.

14. `▶ undefined`. TypeScript записує `design:paramtypes` лише для класів з декоратором — тому `@Injectable()` потрібен навіть там, де Nest начебто «і так знає» клас.

15. Результат:

   ```text
   ▶ orders
   ▶ 0 1 3
   ▶ / :id
   ```
   Метод HTTP зберігається як число з переліку `RequestMethod` (`GET = 0`, `POST = 1`, `DELETE = 3`), шлях без аргументу — `"/"`.

16. esbuild не реалізує `emitDecoratorMetadata`, тому метадані `design:paramtypes` не записуються. Nest не знає типів параметрів конструктора і передає `undefined`. Потрібен компілятор з підтримкою метаданих: `tsc`, SWC (`nest start -b swc`) або явні `@Inject(Token)` на кожному параметрі.

17. Результат:

   ```text
   GET /
   → 200 hi
   ```
   `@Inject(Token)` записує токен явно, тож метадані типів не потрібні.

18. `▶ true`

19. `▶ UnknownElementException`

20. Результат:

   ```text
   GET /api/v1/users
   → 200 []
   GET /users
   → 404 [HTML] Cannot GET /users
   ```

21. `▶ true`. `createApplicationContext()` завершується лише після хуків `onModuleInit`.

22. Результат:

   ```text
   GET /name
   → 200 nest
   ```

23. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class PriceService {
     total(items: number[]) {
       return items.reduce((sum, x) => sum + x, 0);
     }
   }
   
   @Module({ providers: [PriceService] })
   class AppModule {}
   
   const ctx = await NestFactory.createApplicationContext(AppModule);
   console.log(ctx.get(PriceService).total([10, 20, 12]));
   await ctx.close();
   ```

24. `▶ fastify`

25. Результат:

   ```text
   GET /p
   → 200 {"platform":"node"}
   GET /missing
   → 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
   ```
   Код контролера той самий, що й на Express; змінився лише адаптер.

26. З `module: "nodenext"` TypeScript не переписує шляхи імпорту, а Node.js в ESM вимагає повний шлях з розширенням. Після компіляції файл стане `app.module.js`, тому в імпорті одразу пишуть `.js`; TypeScript розуміє, що це відповідає `app.module.ts`.

27. Папку `src/users/` з `users.module.ts`, `users.controller.ts` (CRUD-маршрути `POST /users`, `GET /users`, `GET /users/:id`, `PATCH /users/:id`, `DELETE /users/:id`), `users.service.ts`, `dto/create-user.dto.ts`, `dto/update-user.dto.ts`, `entities/user.entity.ts` і тестові файли; `UsersModule` додається в `imports` кореневого модуля.

28. `experimentalDecorators` — вмикає legacy-декоратори TypeScript, зокрема декоратори параметрів (`@Body()`, `@Inject()`), на яких побудовано Nest; `emitDecoratorMetadata` — змушує компілятор записувати `design:paramtypes`, з якого Nest дізнається типи залежностей конструктора.

29. `▶ function false`. `init()` будує застосунок і маршрути, але не відкриває порт: сервер існує, проте не слухає.

30. Результат:

   ```text
   GET /data
   Origin: https://shop.example
   → 200 {"ok":true}
     access-control-allow-origin: *
   ```
   `cors: true` дозволяє будь-яке джерело.

31. Результат:

   ```text
   GET /users
   → 200 []
   GET /api/users
   → 404 {"message":"Cannot GET /api/users","error":"Not Found","statusCode":404}
   ```
   Маршрути зареєстровано під час `listen()` (через `init()`); пізніший префікс на них не впливає.

32. Він будує модулі, провайдери і викликає хуки життєвого циклу, але не створює HTTP-сервер і не реєструє маршрути контролерів. Використовують для скриптів, міграцій, cron-задач, CLI та воркерів, яким потрібен DI-контейнер без HTTP.

33. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the AuthController (?). Please make sure that the argument TokenService at index [0] is available in the AppModule module.`. `TokenService` не зареєстровано в `providers`, тож контейнеру нема чого передати.

34. Результат:

   ```text
   GET /
   → 200 plain
   ```
   Без залежностей Nest створює клас простим `new`; декоратор потрібен, щоб записати типи параметрів конструктора. Але `@Injectable()` все одно ставлять завжди — щойно з'явиться залежність, без нього вона стане `undefined`.

35. Результат:

   ```text
   GET /
   → 200 {"inner":null}
   ```

36. Результат:

   ```text
   GET /visits
   → 200 1
   GET /visits
   → 200 2
   ```
   Контролер теж одинак: поле спільне для всіх запитів і всіх користувачів. Тому стан у полях контролерів і сервісів — джерело помилок у багатокористувацькому застосунку.

37. Результат:

   ```text
   GET /boom
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Вбудований фільтр винятків перетворює невідому помилку на `500` і не розкриває її текст клієнту ([06.5-exception-filters.md](06.5-exception-filters.md)).

38. Результат:

   ```text
   GET /secret
   ▶ guard
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   Guard повернув `false`, тож обробник не викликано, а Nest відповів `403`.

39. Результат:

   ```text
   GET /dup
   → 200 first
   ```
   Маршрути реєструються в порядку оголошення, і Express віддає запит першому збігу. З v12 таку ситуацію можна перетворити на помилку запуску опцією `routeConflictPolicy: { duplicate: "error" }`.

40. Результат:

   ```text
   💥 RouteConflictException: Conflicting HTTP routes detected:
        - Duplicate route: GET /dup is registered by both DupController#first and DupController#second.
      Adjust route declarations or relax the 'routeConflictPolicy' option passed to NestFactory.create() to allow the application to start.
   ```

41. Результат:

   ```text
   GET /users/me
   → 200 user me
   GET /users/7
   → 200 user 7
   ```
   `:id` оголошено першим, і він перехоплює `me`. Статичні маршрути треба оголошувати перед параметризованими або ввімкнути `routeResolutionStrategy: "specificity"`.

42. Результат:

   ```text
   GET /users/me
   → 200 current user
   GET /users/7
   → 200 user 7
   ```

43. Результат:

   ```text
   ▶ working
   ▶ queue drained
   ▶ exit
   ```

44. (1) Сервіс можна перевикористати з різних контролерів, з WebSocket-шлюзу, мікросервісу чи cron-задачі — контролер прив'язаний до HTTP. (2) Сервіс легко тестувати без HTTP: створити тестовий модуль і викликати метод, підмінивши залежності. (3) Контролер лишається тонким описом API (шляхи, статуси, валідація), а логіка — в одному місці, без дублювання.

45. Результат:

   ```text
   GET /api/users
   → 200 ["ann"]
   GET /health
   → 200 ok
   GET /api/health
   → 404 {"message":"Cannot GET /api/health","error":"Not Found","statusCode":404}
   ```
   `exclude` залишає вказані маршрути без префікса.

46. `💥 Error: Invalid property 'controller' passed into the @Module() decorator.`

47. Проєкт зібрано як ESM, а Node.js в ESM не підставляє розширення автоматично: шукає файл `app.module` без `.js`. Треба писати `import { AppModule } from "./app.module.js"` (TypeScript з `module: "nodenext"` сам вимагатиме цього під час компіляції).

48. Результат:

   ```text
   ▶ [ [Function: Object] ]
   ▶ [ [class SystemClock] ]
   ```
   Інтерфейси зникають під час компіляції, тому замість типу записано `Object` — Nest не може впровадити залежність за інтерфейсом. Потрібен токен-рядок чи символ і `@Inject(TOKEN)` ([03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md)).

49. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { NodeAdapter } from "@nestjs/platform-node";
   
   @Controller("status")
   class StatusController {
     @Get()
     status() {
       return { up: true };
     }
   }
   
   @Module({ controllers: [StatusController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, new NodeAdapter());
   app.setGlobalPrefix("api");
   await app.listen(process.env.PORT ?? 3000);
   ```

   Перевірка:

   ```text
   GET /api/status
   → 200 {"up":true}
   GET /status
   → 404 Cannot GET /status
   ```
   Запит поза глобальним префіксом не доходить до обробника 404 від Nest: відповідає сам адаптер (`NodeAdapter` — текстом, Express — HTML-сторінкою).

50. `▶ [ 'GET /cats', 'GET /cats/:id' ]`. `getInstance()` повертає «сирий» екземпляр Express, у маршрутизаторі якого Nest зареєстрував обробники.
