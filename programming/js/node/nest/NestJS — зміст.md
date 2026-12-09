# NestJS — зміст

Курс NestJS 12 від основ до професійного використання: як влаштований фреймворк, як запит проходить конвеєр, як працювати з даними, безпекою, транспортами й як будувати застосунок, що витримує збої в production. Кожна нотатка містить докладне пояснення, розділи «Кілька способів зрозуміти», «Типові помилки» і «Шпаргалка» та 50 задач із перевіреними відповідями.

Як читати приклади: під кодом стоїть блок результатів, отриманий реальним запуском.

- `▶` — що програма надрукувала в консоль;
- `[Nest] ... ERROR` — рядок логу Nest;
- `💥` — виняток, що завершив програму;
- `✗ рядок N, TSxxxx` — помилка компіляції TypeScript у рядку N цього блоку.

Усі приклади запускаються без зовнішніх сервісів: бази, брокери й Redis замінено сховищами в пам'яті та тестовими годинниками. Мова прикладів — TypeScript у режимі `strict` з декораторами; про декоратори й типи — у [TypeScript — зміст](../../typescript/TypeScript%20—%20зміст.md).

Рекомендований порядок — згори вниз: кожна тема спирається на попередні.

## 1. Основи фреймворку

| Тема | Нотатка | Спирається на |
|---|---|---|
| Перший застосунок, запуск, декоратори й метадані, `INestApplication`, HTTP-платформи, структура проєкту, Nest CLI | [overview.md](overview.md) | — |
| Контролери: маршрути, параметри, статуси, заголовки, версіонування | [controllers.md](controllers.md) | overview |
| Провайдери й впровадження залежностей: `@Injectable`, токени, `useClass`, `useValue`, `useFactory` | [providers-and-dependency-injection.md](providers-and-dependency-injection.md) | overview |
| Модулі: `imports`, `exports`, глобальні модулі, межі | [modules.md](modules.md) | providers |
| Динамічні модулі: `forRoot`, `register`, `ConfigurableModuleBuilder` | [dynamic-modules.md](dynamic-modules.md) | modules |
| Області видимості провайдерів, `ModuleRef`, request scope | [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md) | providers, modules |
| Хуки життєвого циклу, завершення роботи | [lifecycle-events.md](lifecycle-events.md) | modules |

## 2. Конвеєр запиту

| Тема | Нотатка | Спирається на |
|---|---|---|
| Middleware | [middleware.md](middleware.md) | controllers, modules |
| Pipes і валідація: `ValidationPipe`, `class-validator`, перетворення | [pipes-and-validation.md](pipes-and-validation.md) | controllers |
| Guards: автентифікація й дозвіл на рівні маршруту | [guards.md](guards.md) | controllers, providers |
| Interceptors: обгортання виклику, кешування, таймаути, відображення відповіді | [interceptors.md](interceptors.md) | controllers |
| Exception filters: перетворення помилок на відповіді | [exception-filters.md](exception-filters.md) | controllers |
| Повний порядок виконання: від middleware до filters | [request-lifecycle.md](request-lifecycle.md) | middleware, guards, interceptors, pipes, exception-filters |
| Власні декоратори, `ExecutionContext`, `Reflector`, метадані | [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md) | guards, interceptors |

## 3. Конфігурація й логування

| Тема | Нотатка | Спирається на |
|---|---|---|
| `@nestjs/config`: змінні середовища, схеми валідації, типізована конфігурація | [configuration.md](configuration.md) | dynamic-modules |
| Логування: `Logger`, JSON-логи, кореляційні ідентифікатори | [logging.md](logging.md) | lifecycle-events |

## 4. Дані й HTTP

| Тема | Нотатка | Спирається на |
|---|---|---|
| TypeORM: підключення, сутності, репозиторії, зв'язки, транзакції, міграції | [database-typeorm.md](database-typeorm.md) | providers, modules |
| Серіалізація відповідей: `ClassSerializerInterceptor`, групи, `StandardSchemaSerializerInterceptor` | [serialization.md](serialization.md) | interceptors |
| Можливості HTTP: префікс і версії, cookies, тіло запиту, файли, потоки, SSE, CORS, стиснення | [http-features.md](http-features.md) | controllers, interceptors |
| Кешування й обмеження частоти: `CacheModule`, `ThrottlerModule` | [caching-and-rate-limiting.md](caching-and-rate-limiting.md) | interceptors, guards |
| OpenAPI: `@nestjs/swagger`, відповіді, похідні DTO, безпека в документі, CLI-плагін | [openapi.md](openapi.md) | controllers, pipes-and-validation |

## 5. Безпека

| Тема | Нотатка | Спирається на |
|---|---|---|
| Автентифікація: JWT вручну, паролі, `@nestjs/authentication`, сесії, токени для мобільних, Passport | [authentication.md](authentication.md) | guards, configuration |
| Авторизація: ролі й правила вручну, `@nestjs/authorization`, типізація перевірок | [authorization.md](authorization.md) | authentication, custom-decorators-and-execution-context |

## 6. API, транспорти й фонова робота

| Тема | Нотатка | Спирається на |
|---|---|---|
| GraphQL: code-first і schema-first, резолвери, DataLoader, підписки, захист | [graphql.md](graphql.md) | providers, request-lifecycle |
| WebSockets: gateway, socket.io і `ws`, кімнати, автентифікація, масштабування | [websockets.md](websockets.md) | request-lifecycle |
| Мікросервіси: транспорти, `send` і `emit`, помилки, гібридні застосунки, gRPC, брокери | [microservices.md](microservices.md) | providers, request-lifecycle |
| Події, планувальник і черги: `EventEmitter2`, `@Cron`, кілька екземплярів, BullMQ | [events-scheduling-and-queues.md](events-scheduling-and-queues.md) | providers, lifecycle-events |

## 7. Якість і надійність

| Тема | Нотатка | Спирається на |
|---|---|---|
| Тестування: Vitest, `Test.createTestingModule`, підміна залежностей, e2e, база даних у тестах | [testing.md](testing.md) | providers, modules |
| Архітектура: модулі за можливостями, порти й адаптери, CQRS, ALS, `DiscoveryService`, чеклист production | [architecture-and-best-practices.md](architecture-and-best-practices.md) | modules, dynamic-modules, injection-scopes-and-module-ref |
| Надійність: health checks, resilience, ідемпотентність, outbox, замки, workflows | [reliability.md](reliability.md) | architecture-and-best-practices, events-scheduling-and-queues, microservices |

## Як шукати відповідь

| Питання | Куди дивитися |
|---|---|
| Чому провайдер не знаходиться, цикл залежностей | [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [modules.md](modules.md), [architecture-and-best-practices.md](architecture-and-best-practices.md) |
| У якому порядку виконуються guards, pipes, interceptors, filters | [request-lifecycle.md](request-lifecycle.md) |
| Чому валідація не спрацьовує чи не перетворює типи | [pipes-and-validation.md](pipes-and-validation.md) |
| Що повертається клієнту при помилці | [exception-filters.md](exception-filters.md), [graphql.md](graphql.md) |
| Як захистити маршрут | [guards.md](guards.md), [authentication.md](authentication.md), [authorization.md](authorization.md) |
| Як відправити подію й не втратити її | [reliability.md](reliability.md), [events-scheduling-and-queues.md](events-scheduling-and-queues.md) |
| Як не виконати cron у кількох екземплярах | [reliability.md](reliability.md) |
| Як повторний запит не списав гроші двічі | [reliability.md](reliability.md) |
| Як перевірити застосунок | [testing.md](testing.md) |
| Що зробити перед виходом у production | [architecture-and-best-practices.md](architecture-and-best-practices.md), [reliability.md](reliability.md) |
