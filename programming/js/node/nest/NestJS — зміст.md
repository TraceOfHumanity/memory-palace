# NestJS — зміст

Курс NestJS 12 від основ до професійного використання: як влаштований фреймворк, як запит проходить конвеєр, як працювати з даними, безпекою, транспортами й як будувати застосунок, що витримує збої в production. Кожна нотатка містить докладне пояснення, розділи «Кілька способів зрозуміти», «Типові помилки» і «Шпаргалка» та 50 задач із перевіреними відповідями.

Як читати приклади: під кодом стоїть блок результатів, отриманий реальним запуском.

- `▶` — що програма надрукувала в консоль;
- `[Nest] ... ERROR` — рядок логу Nest;
- `💥` — виняток, що завершив програму;
- `✗ рядок N, TSxxxx` — помилка компіляції TypeScript у рядку N цього блоку.

Усі приклади запускаються без зовнішніх сервісів: бази, брокери й Redis замінено сховищами в пам'яті та тестовими годинниками. Мова прикладів — TypeScript у режимі `strict` з декораторами; про декоратори й типи — у [TypeScript — зміст](../../typescript/TypeScript%20—%20зміст.md).

Номер у назві файлу — порядок вивчення. Теми з однаковим першим числом (`06.1`, `06.2`, …) належать до одного етапу: їх можна читати в будь-якому порядку, але бажано всі до переходу на наступний етап. Теми з цілим номером (`01`, `02`, …) спираються на всі попередні.

## 1. Основи фреймворку

| Тема | Нотатка | Спирається на |
|---|---|---|
| Перший застосунок, запуск, декоратори й метадані, `INestApplication`, HTTP-платформи, структура проєкту, Nest CLI | [01-overview.md](01-overview.md) | — |
| Контролери: маршрути, параметри, статуси, заголовки, версіонування | [02-controllers.md](02-controllers.md) | overview |
| Провайдери й впровадження залежностей: `@Injectable`, токени, `useClass`, `useValue`, `useFactory` | [03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md) | overview |
| Модулі: `imports`, `exports`, глобальні модулі, межі | [04-modules.md](04-modules.md) | providers |
| Динамічні модулі: `forRoot`, `register`, `ConfigurableModuleBuilder` | [05.1-dynamic-modules.md](05.1-dynamic-modules.md) | modules |
| Області видимості провайдерів, `ModuleRef`, request scope | [05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md) | providers, modules |
| Хуки життєвого циклу, завершення роботи | [05.3-lifecycle-events.md](05.3-lifecycle-events.md) | modules |

## 2. Конвеєр запиту

| Тема | Нотатка | Спирається на |
|---|---|---|
| Middleware | [06.1-middleware.md](06.1-middleware.md) | controllers, modules |
| Pipes і валідація: `ValidationPipe`, `class-validator`, перетворення | [06.2-pipes-and-validation.md](06.2-pipes-and-validation.md) | controllers |
| Guards: автентифікація й дозвіл на рівні маршруту | [06.3-guards.md](06.3-guards.md) | controllers, providers |
| Interceptors: обгортання виклику, кешування, таймаути, відображення відповіді | [06.4-interceptors.md](06.4-interceptors.md) | controllers |
| Exception filters: перетворення помилок на відповіді | [06.5-exception-filters.md](06.5-exception-filters.md) | controllers |
| Повний порядок виконання: від middleware до filters | [07.1-request-lifecycle.md](07.1-request-lifecycle.md) | middleware, guards, interceptors, pipes, exception-filters |
| Власні декоратори, `ExecutionContext`, `Reflector`, метадані | [07.2-custom-decorators-and-execution-context.md](07.2-custom-decorators-and-execution-context.md) | guards, interceptors |

## 3. Конфігурація й логування

| Тема | Нотатка | Спирається на |
|---|---|---|
| `@nestjs/config`: змінні середовища, схеми валідації, типізована конфігурація | [08.1-configuration.md](08.1-configuration.md) | dynamic-modules |
| Логування: `Logger`, JSON-логи, кореляційні ідентифікатори | [08.2-logging.md](08.2-logging.md) | lifecycle-events |

## 4. Дані й HTTP

| Тема | Нотатка | Спирається на |
|---|---|---|
| TypeORM: підключення, сутності, репозиторії, зв'язки, транзакції, міграції | [09.1-database-typeorm.md](09.1-database-typeorm.md) | providers, modules |
| Серіалізація відповідей: `ClassSerializerInterceptor`, групи, `StandardSchemaSerializerInterceptor` | [09.2-serialization.md](09.2-serialization.md) | interceptors |
| Можливості HTTP: префікс і версії, cookies, тіло запиту, файли, потоки, SSE, CORS, стиснення | [09.3-http-features.md](09.3-http-features.md) | controllers, interceptors |
| Кешування й обмеження частоти: `CacheModule`, `ThrottlerModule` | [09.4-caching-and-rate-limiting.md](09.4-caching-and-rate-limiting.md) | interceptors, guards |
| OpenAPI: `@nestjs/swagger`, відповіді, похідні DTO, безпека в документі, CLI-плагін | [09.5-openapi.md](09.5-openapi.md) | controllers, pipes-and-validation |

## 5. Безпека

| Тема | Нотатка | Спирається на |
|---|---|---|
| Автентифікація: JWT вручну, паролі, `@nestjs/authentication`, сесії, токени для мобільних, Passport | [10-authentication.md](10-authentication.md) | guards, configuration |
| Авторизація: ролі й правила вручну, `@nestjs/authorization`, типізація перевірок | [11-authorization.md](11-authorization.md) | authentication, custom-decorators-and-execution-context |

## 6. API, транспорти й фонова робота

| Тема | Нотатка | Спирається на |
|---|---|---|
| GraphQL: code-first і schema-first, резолвери, DataLoader, підписки, захист | [12.1-graphql.md](12.1-graphql.md) | providers, request-lifecycle |
| WebSockets: gateway, socket.io і `ws`, кімнати, автентифікація, масштабування | [12.2-websockets.md](12.2-websockets.md) | request-lifecycle |
| Мікросервіси: транспорти, `send` і `emit`, помилки, гібридні застосунки, gRPC, брокери | [12.3-microservices.md](12.3-microservices.md) | providers, request-lifecycle |
| Події, планувальник і черги: `EventEmitter2`, `@Cron`, кілька екземплярів, BullMQ | [12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md) | providers, lifecycle-events |

## 7. Якість і надійність

| Тема | Нотатка | Спирається на |
|---|---|---|
| Тестування: Vitest, `Test.createTestingModule`, підміна залежностей, e2e, база даних у тестах | [13-testing.md](13-testing.md) | providers, modules |
| Архітектура: модулі за можливостями, порти й адаптери, CQRS, ALS, `DiscoveryService`, чеклист production | [14-architecture-and-best-practices.md](14-architecture-and-best-practices.md) | modules, dynamic-modules, injection-scopes-and-module-ref |
| Надійність: health checks, resilience, ідемпотентність, outbox, замки, workflows | [15-reliability.md](15-reliability.md) | architecture-and-best-practices, events-scheduling-and-queues, microservices |

## Як шукати відповідь

| Питання | Куди дивитися |
|---|---|
| Чому провайдер не знаходиться, цикл залежностей | [03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md), [04-modules.md](04-modules.md), [14-architecture-and-best-practices.md](14-architecture-and-best-practices.md) |
| У якому порядку виконуються guards, pipes, interceptors, filters | [07.1-request-lifecycle.md](07.1-request-lifecycle.md) |
| Чому валідація не спрацьовує чи не перетворює типи | [06.2-pipes-and-validation.md](06.2-pipes-and-validation.md) |
| Що повертається клієнту при помилці | [06.5-exception-filters.md](06.5-exception-filters.md), [12.1-graphql.md](12.1-graphql.md) |
| Як захистити маршрут | [06.3-guards.md](06.3-guards.md), [10-authentication.md](10-authentication.md), [11-authorization.md](11-authorization.md) |
| Як відправити подію й не втратити її | [15-reliability.md](15-reliability.md), [12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md) |
| Як не виконати cron у кількох екземплярах | [15-reliability.md](15-reliability.md) |
| Як повторний запит не списав гроші двічі | [15-reliability.md](15-reliability.md) |
| Як перевірити застосунок | [13-testing.md](13-testing.md) |
| Що зробити перед виходом у production | [14-architecture-and-best-practices.md](14-architecture-and-best-practices.md), [15-reliability.md](15-reliability.md) |
