# NestJS: динамічні модулі

Звичайний (статичний) модуль завжди однаковий: його `providers` і `exports` записані в декораторі раз і назавжди. Але модулю бази даних потрібні адреса й пароль, модулю пошти — SMTP-сервер, модулю JWT — секрет. Ці значення знає **той, хто імпортує** модуль, а не сам модуль. **Динамічний модуль** — модуль, метадані якого обчислює статичний метод під час імпорту: `DatabaseModule.forRoot({ url })`, `JwtModule.register({ secret })`, `TypeOrmModule.forFeature([User])`. Майже всі офіційні пакети Nest (`@nestjs/config`, `@nestjs/typeorm`, `@nestjs/jwt`, `@nestjs/throttler`…) підключаються саме так, і щоб упевнено ними користуватися — і писати власні бібліотечні модулі, — треба розуміти механізм.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [modules.md](modules.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [configuration.md](configuration.md), [database-typeorm.md](database-typeorm.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток під час запуску, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Об'єкт `DynamicModule`

Динамічний модуль — це звичайний клас модуля плюс об'єкт з додатковими метаданими:

```ts
interface DynamicModule {
  module: Type;
  providers?: Provider[];
  controllers?: Type[];
  imports?: (Type | DynamicModule | Promise<DynamicModule> | ForwardReference)[];
  exports?: (string | symbol | Provider | Type | DynamicModule)[];
  global?: boolean;
}
```

Поле `module` вказує, **який** клас модуля налаштовується, решта — ті самі властивості, що в `@Module()`. Їх можна повертати з будь-якого статичного методу, і вони **доповнюють** (а не замінюють) метадані декоратора.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const GREETING_OPTIONS = Symbol("GREETING_OPTIONS");

interface GreetingOptions {
  greeting: string;
}

@Injectable()
class GreetingService {
  constructor(@Inject(GREETING_OPTIONS) private readonly options: GreetingOptions) {}
  greet(name: string) {
    return `${this.options.greeting}, ${name}!`;
  }
}

@Module({ providers: [GreetingService], exports: [GreetingService] })
class GreetingModule {
  static register(options: GreetingOptions): DynamicModule {
    return {
      module: GreetingModule,
      providers: [{ provide: GREETING_OPTIONS, useValue: options }],
    };
  }
}

@Module({ imports: [GreetingModule.register({ greeting: "Hello" })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(GreetingService).greet("Ann"));
await app.close();
```

```text
▶ Hello, Ann!
```

Що сталося:

1. `GreetingModule.register(...)` — звичайний виклик функції під час оголошення `AppModule`, ще до запуску Nest. Він повертає об'єкт.
2. Nest бачить у `imports` об'єкт з `module: GreetingModule` і об'єднує метадані: `providers` з декоратора (`GreetingService`) плюс `providers` з об'єкта (`GREETING_OPTIONS`); `exports` — з декоратора.
3. `GreetingService` отримує опції через звичайний токен. Опції — деталь модуля: їх не експортовано.

Без виклику методу (просто `imports: [GreetingModule]`) провайдера опцій не буде, і запуск впаде:

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const GREETING_OPTIONS = Symbol("GREETING_OPTIONS");

@Injectable()
class GreetingService {
  constructor(@Inject(GREETING_OPTIONS) private readonly options: object) {}
}

@Module({ providers: [GreetingService], exports: [GreetingService] })
class GreetingModule {
  static register(options: object): DynamicModule {
    return { module: GreetingModule, providers: [{ provide: GREETING_OPTIONS, useValue: options }] };
  }
}

@Module({ imports: [GreetingModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
💥 UnknownDependenciesException: Nest can't resolve dependencies of the GreetingService (?). Please make sure that the argument Symbol(GREETING_OPTIONS) at index [0] is available in the GreetingModule module.
```

## 2. Кілька конфігурацій одного модуля

Кожен виклик `register()` з **іншими** опціями дає окремий екземпляр модуля з власними провайдерами. Так можна мати два HTTP-клієнти з різними базовими адресами:

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const HTTP_OPTIONS = Symbol("HTTP_OPTIONS");

@Injectable()
class HttpClient {
  constructor(@Inject(HTTP_OPTIONS) private readonly options: { baseUrl: string }) {}
  url(path: string) {
    return this.options.baseUrl + path;
  }
}

@Module({ providers: [HttpClient], exports: [HttpClient] })
class HttpClientModule {
  static register(options: { baseUrl: string }): DynamicModule {
    return { module: HttpClientModule, providers: [{ provide: HTTP_OPTIONS, useValue: options }] };
  }
}

@Injectable()
class GithubService {
  constructor(private readonly http: HttpClient) {}
  repos() {
    return this.http.url("/user/repos");
  }
}
@Module({ imports: [HttpClientModule.register({ baseUrl: "https://api.github.com" })], providers: [GithubService] })
class GithubModule {}

@Injectable()
class StripeService {
  constructor(private readonly http: HttpClient) {}
  charges() {
    return this.http.url("/v1/charges");
  }
}
@Module({ imports: [HttpClientModule.register({ baseUrl: "https://api.stripe.com" })], providers: [StripeService] })
class StripeModule {}

@Module({ imports: [GithubModule, StripeModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(GithubService).repos());
console.log(app.get(StripeService).charges());
await app.close();
```

```text
▶ https://api.github.com/user/repos
▶ https://api.stripe.com/v1/charges
```

Як Nest вирішує, чи два імпорти — це один модуль? Починаючи з v11 — **за посиланням на об'єкт**: кожен виклик `register()` повертає новий об'єкт, тому навіть два виклики з **однаковими** опціями дають два окремі модулі з двома наборами одинаків. Щоб поділитися одним екземпляром, є три шляхи:

- зберегти результат у константу і імпортувати саме її: `const Http = HttpClientModule.register({...})`;
- імпортувати модуль один раз у «фасад» і реекспортувати його ([§7](#7-реекспорт-динамічного-модуля));
- повернути старий алгоритм порівняння за вмістом: `NestFactory.create(AppModule, { moduleIdGeneratorAlgorithm: "deep-hash" })` — тоді метадані серіалізуються і однакові опції дають один модуль (повільніше на великих конфігураціях).

## 3. `register`, `forRoot`, `forFeature`

Назва методу — лише конвенція, але офіційні пакети дотримуються таких правил:

| Метод | Сенс | Приклад |
|---|---|---|
| `register()` | конфігурація лише для модуля, що імпортує | `HttpModule.register({ timeout })`, `JwtModule.register({ secret })` |
| `forRoot()` | одна конфігурація на весь застосунок, імпортується раз у корені | `ConfigModule.forRoot()`, `TypeOrmModule.forRoot({ … })` |
| `forFeature()` | частина конфігурації `forRoot` для конкретного фіче-модуля | `TypeOrmModule.forFeature([User])` |

Кожен має асинхронну пару: `registerAsync()`, `forRootAsync()`, `forFeatureAsync()` — опції обчислюються через DI ([§5](#5-асинхронна-конфігурація-forrootasync)).

### `forRoot` + `forFeature`

Типова пара: `forRoot` створює спільний ресурс (з'єднання з базою), `forFeature` — провайдери для конкретних сутностей поверх нього:

```ts
import { DynamicModule, Global, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const CONNECTION = Symbol("CONNECTION");

class Connection {
  constructor(readonly url: string) {}
  table(name: string) {
    return `${this.url}/${name}`;
  }
}

function repositoryToken(entity: string) {
  return `${entity}Repository`;
}

@Global()
@Module({})
class DbCoreModule {
  static forRoot(url: string): DynamicModule {
    return {
      module: DbCoreModule,
      providers: [{ provide: CONNECTION, useValue: new Connection(url) }],
      exports: [CONNECTION],
    };
  }
}

@Module({})
class DbModule {
  static forRoot(url: string): DynamicModule {
    return { module: DbModule, imports: [DbCoreModule.forRoot(url)] };
  }

  static forFeature(entities: string[]): DynamicModule {
    const providers = entities.map((entity) => ({
      provide: repositoryToken(entity),
      useFactory: (connection: Connection) => ({ table: connection.table(entity.toLowerCase()) }),
      inject: [CONNECTION],
    }));
    return { module: DbModule, providers, exports: providers };
  }
}

@Injectable()
class UsersService {
  constructor(@Inject(repositoryToken("User")) private readonly users: { table: string }) {}
  where() {
    return this.users.table;
  }
}
@Module({ imports: [DbModule.forFeature(["User"])], providers: [UsersService] })
class UsersModule {}

@Module({ imports: [DbModule.forRoot("postgres://db"), UsersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(UsersService).where());
await app.close();
```

```text
▶ postgres://db/user
```

Так влаштовано `TypeOrmModule`: `forRoot` реєструє глобальне з'єднання, `forFeature([User])` — провайдер `Repository<User>` з токеном, який повертає `getRepositoryToken(User)`, а `@InjectRepository(User)` — скорочення для `@Inject(getRepositoryToken(User))`.

## 4. Глобальний динамічний модуль

Поле `global: true` в об'єкті робить модуль глобальним — так само, як `@Global()`:

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const APP_CONFIG = Symbol("APP_CONFIG");

@Module({})
class AppConfigModule {
  static forRoot(config: Record<string, string>, options: { isGlobal?: boolean } = {}): DynamicModule {
    return {
      module: AppConfigModule,
      global: options.isGlobal,
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
    };
  }
}

@Injectable()
class ReportService {
  constructor(@Inject(APP_CONFIG) private readonly config: Record<string, string>) {}
  title() {
    return `Report for ${this.config.COMPANY}`;
  }
}
@Module({ providers: [ReportService] })
class ReportModule {}

@Module({ imports: [AppConfigModule.forRoot({ COMPANY: "Acme" }, { isGlobal: true }), ReportModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(ReportService).title());
await app.close();
```

```text
▶ Report for Acme
```

Це той самий прийом, що й `ConfigModule.forRoot({ isGlobal: true })`. Перевага над `@Global()` — глобальність обирає той, хто імпортує.

## 5. Асинхронна конфігурація: `forRootAsync`

Часто опції самі залежать від інших провайдерів: секрет JWT читають з `ConfigService`, адресу бази — з сервісу секретів. Тоді метод приймає не опції, а **рецепт провайдера** опцій — `useFactory` + `inject` + `imports`:

```ts
import { DynamicModule, Inject, Injectable, Module, ModuleMetadata } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const MAIL_OPTIONS = Symbol("MAIL_OPTIONS");

interface MailOptions {
  host: string;
  from: string;
}

interface MailAsyncOptions extends Pick<ModuleMetadata, "imports"> {
  useFactory: (...args: any[]) => MailOptions | Promise<MailOptions>;
  inject?: any[];
}

@Injectable()
class MailService {
  constructor(@Inject(MAIL_OPTIONS) private readonly options: MailOptions) {}
  send(to: string) {
    return `${this.options.from} -> ${to} via ${this.options.host}`;
  }
}

@Module({ providers: [MailService], exports: [MailService] })
class MailModule {
  static forRoot(options: MailOptions): DynamicModule {
    return { module: MailModule, providers: [{ provide: MAIL_OPTIONS, useValue: options }] };
  }

  static forRootAsync(options: MailAsyncOptions): DynamicModule {
    return {
      module: MailModule,
      imports: options.imports ?? [],
      providers: [{ provide: MAIL_OPTIONS, useFactory: options.useFactory, inject: options.inject ?? [] }],
    };
  }
}

@Injectable()
class SecretsService {
  async get(key: string) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return ({ SMTP_HOST: "smtp.example.com" } as Record<string, string>)[key];
  }
}
@Module({ providers: [SecretsService], exports: [SecretsService] })
class SecretsModule {}

@Module({
  imports: [
    MailModule.forRootAsync({
      imports: [SecretsModule],
      useFactory: async (secrets: SecretsService) => ({ host: await secrets.get("SMTP_HOST"), from: "noreply@example.com" }),
      inject: [SecretsService],
    }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(MailService).send("ann@example.com"));
await app.close();
```

```text
▶ noreply@example.com -> ann@example.com via smtp.example.com
```

Ключовий момент — `imports` усередині `forRootAsync`. Фабрика виконується **в контексті динамічного модуля** `MailModule`, тож `SecretsService` має бути видимим саме йому, а не `AppModule`. Без `imports: [SecretsModule]` запуск упаде з тією самою помилкою «не можу визначити залежності», де модулем названо `MailModule`.

Інші форми асинхронних опцій, які підтримують офіційні пакети:

- `useClass: MailConfigService` — клас з методом на кшталт `createMailOptions()`; Nest створить його і викличе метод;
- `useExisting: MailConfigService` — те саме, але з уже зареєстрованим провайдером.

## 6. `ConfigurableModuleBuilder`

Писати вручну `register`, `registerAsync`, `useFactory`/`useClass`/`useExisting`, типи опцій і токен — багато шаблонного коду. `ConfigurableModuleBuilder` генерує все це:

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface IdOptions {
  prefix: string;
}

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN, OPTIONS_TYPE, ASYNC_OPTIONS_TYPE } = new ConfigurableModuleBuilder<IdOptions>().build();

@Injectable()
class IdGenerator {
  private n = 0;
  constructor(@Inject(MODULE_OPTIONS_TOKEN) private readonly options: IdOptions) {}
  next() {
    return `${this.options.prefix}_${++this.n}`;
  }
}

@Module({ providers: [IdGenerator], exports: [IdGenerator] })
class IdModule extends ConfigurableModuleClass {}

@Injectable()
class OrdersService {
  constructor(readonly ids: IdGenerator) {}
}
@Module({ imports: [IdModule.register({ prefix: "ord" })], providers: [OrdersService] })
class OrdersModule {}

@Injectable()
class UsersService {
  constructor(readonly ids: IdGenerator) {}
}
@Module({
  imports: [IdModule.registerAsync({ useFactory: async () => ({ prefix: "usr" }) })],
  providers: [UsersService],
})
class UsersModule {}

@Module({ imports: [OrdersModule, UsersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(OrdersService).ids.next(), app.get(OrdersService).ids.next(), app.get(UsersService).ids.next());
console.log(typeof MODULE_OPTIONS_TOKEN, Object.keys(OPTIONS_TYPE ?? {}), Object.keys(ASYNC_OPTIONS_TYPE ?? {}));
await app.close();
```

```text
▶ ord_1 ord_2 usr_1
▶ string [] []
```

`build()` повертає:

| Що | Навіщо |
|---|---|
| `ConfigurableModuleClass` | базовий клас зі статичними `register()` і `registerAsync()` |
| `MODULE_OPTIONS_TOKEN` | токен провайдера опцій (рядок, згенерований будівником) |
| `OPTIONS_TYPE`, `ASYNC_OPTIONS_TYPE` | **лише для типів**: `typeof OPTIONS_TYPE` — тип аргументу `register()`; під час виконання вони порожні |

Налаштування будівника:

- `.setClassMethodName("forRoot")` — методи називатимуться `forRoot()`/`forRootAsync()`;
- `.setFactoryMethodName("createIdOptions")` — ім'я методу класу для `useClass`/`useExisting` (типово `create`);
- `.setExtras({ isGlobal: false }, (definition, extras) => ({ ...definition, global: extras.isGlobal }))` — додаткові поля (як `isGlobal`), які змінюють сам модуль, а не потрапляють в опції.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface CacheOptions {
  ttl: number;
}

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<CacheOptions>()
  .setClassMethodName("forRoot")
  .setExtras({ isGlobal: false }, (definition, extras) => ({ ...definition, global: extras.isGlobal }))
  .build();

@Injectable()
class CacheService {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: CacheOptions) {}
}

@Module({ providers: [CacheService], exports: [CacheService] })
class CacheModule extends ConfigurableModuleClass {}

@Injectable()
class ProductsService {
  constructor(readonly cache: CacheService) {}
}
@Module({ providers: [ProductsService] })
class ProductsModule {}

@Module({ imports: [CacheModule.forRoot({ ttl: 60, isGlobal: true }), ProductsModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(ProductsService).cache.options);
await app.close();
```

```text
▶ { ttl: 60 }
```

`isGlobal` не потрапило в опції — його «з'їла» функція `setExtras` і перетворила на `global: true`.

### `useClass` для асинхронних опцій

```ts
import { ConfigurableModuleBuilder, ConfigurableModuleOptionsFactory, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface ApiOptions {
  url: string;
}

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<ApiOptions>().build();

@Injectable()
class ApiClient {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: ApiOptions) {}
}

@Module({ providers: [ApiClient], exports: [ApiClient] })
class ApiModule extends ConfigurableModuleClass {}

@Injectable()
class ApiConfig implements ConfigurableModuleOptionsFactory<ApiOptions, "create"> {
  create() {
    return { url: "https://api.example.com/v2" };
  }
}

@Module({ imports: [ApiModule.registerAsync({ useClass: ApiConfig })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(ApiClient).options);
await app.close();
```

```text
▶ { url: 'https://api.example.com/v2' }
```

### Розширення згенерованих методів

Згенерований метод можна перевизначити і доповнити метадані — наприклад, додати провайдер, що залежить від опцій:

```ts
import { ConfigurableModuleBuilder, DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface FeatureOptions {
  flags: string[];
}

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN, OPTIONS_TYPE } = new ConfigurableModuleBuilder<FeatureOptions>().build();

@Injectable()
class Flags {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) private readonly options: FeatureOptions) {}
  isOn(flag: string) {
    return this.options.flags.includes(flag);
  }
}

@Module({ providers: [Flags], exports: [Flags] })
class FlagsModule extends ConfigurableModuleClass {
  static register(options: typeof OPTIONS_TYPE): DynamicModule {
    const base = super.register(options);
    return { ...base, providers: [...(base.providers ?? []), { provide: "FLAG_COUNT", useValue: options.flags.length }], exports: ["FLAG_COUNT"] };
  }
}

@Module({ imports: [FlagsModule.register({ flags: ["beta", "dark-mode"] })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Flags).isOn("beta"), app.get(Flags).isOn("ai"), app.get("FLAG_COUNT"));
await app.close();
```

```text
▶ true false 2
```

## 7. Реекспорт динамічного модуля

Щоб сконфігурувати модуль один раз і поділитися ним, його імпортують у «фасад» і реекспортують **за класом**:

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const OPTIONS = Symbol("OPTIONS");

@Injectable()
class Storage {
  constructor(@Inject(OPTIONS) readonly options: { bucket: string }) {}
}

@Module({ providers: [Storage], exports: [Storage] })
class StorageModule {
  static register(bucket: string): DynamicModule {
    return { module: StorageModule, providers: [{ provide: OPTIONS, useValue: { bucket } }] };
  }
}

@Module({ imports: [StorageModule.register("media")], exports: [StorageModule] })
class CoreModule {}

@Injectable()
class AvatarService {
  constructor(readonly storage: Storage) {}
}
@Module({ imports: [CoreModule], providers: [AvatarService] })
class UsersModule {}

@Module({ imports: [UsersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(AvatarService).storage.options.bucket);
await app.close();
```

```text
▶ media
```

У `exports` пишуть `StorageModule` (клас), а не `StorageModule.register(...)` — повторний виклик створив би інший об'єкт.

## 8. Ліниве завантаження модулів

За замовчуванням усі модулі завантажуються під час запуску. Для serverless-функцій, де важливий холодний старт, рідко потрібні модулі можна завантажувати на вимогу через `LazyModuleLoader`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { LazyModuleLoader, NestFactory } from "@nestjs/core";

@Injectable()
class PdfService {
  constructor() {
    console.log("PdfService created");
  }
  render() {
    return "%PDF-1.7";
  }
}

@Module({ providers: [PdfService] })
class PdfModule {}

@Injectable()
class ReportsService {
  constructor(private readonly lazy: LazyModuleLoader) {}

  async pdf() {
    const moduleRef = await this.lazy.load(() => PdfModule);
    return moduleRef.get(PdfService).render();
  }
}

@Module({ providers: [ReportsService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("app started");
const reports = app.get(ReportsService);
console.log(await reports.pdf());
console.log(await reports.pdf());
await app.close();
```

```text
▶ app started
▶ PdfService created
▶ %PDF-1.7
▶ %PDF-1.7
```

`PdfService` створено лише при першому `load()`; повторне завантаження повертає кешований модуль. Обмеження: хуки життєвого циклу в ліниво завантажених модулях **не викликаються**, а контролери, шлюзи й резолвери в них не реєструються (маршрути будуються під час запуску). У звичайному сервері лінивість не дає переваг — усе одно все завантажиться.

---

## Кілька способів зрозуміти

Ключовий приклад — `GreetingModule.register({ greeting: "Hello" })`.

**1. Як конструктор модуля.** Статичний модуль — це константа; динамічний — функція, що повертає модуль. `register(options)` схожий на `new GreetingModule(options)`: той самий «клас», різні параметри, різні екземпляри.

**2. Як злиття об'єктів.** Результат — `{ ...метадані @Module(), ...об'єкт з register() }` з об'єднанням масивів `providers`, `imports`, `exports`. Нічого магічного: `register()` — звичайна функція, яка повертає звичайний об'єкт ще до запуску Nest.

**3. Як передача значення через DI.** Опції не можна передати сервісу через конструктор напряму — його створює контейнер. Тому опції кладуть у контейнер як провайдер (`useValue` або `useFactory`) з окремим токеном, а сервіс отримує їх через `@Inject(TOKEN)`. Динамічний модуль — лише зручна обгортка для реєстрації цього провайдера.

**4. Через асинхронний варіант.** `forRootAsync({ useFactory, inject, imports })` — це той самий провайдер опцій, але з `useFactory` замість `useValue`. Усе, що ви знаєте про фабричні провайдери (`inject`, порядок аргументів, `async`), тут працює без змін; `imports` додає модулі, щоб фабрика бачила потрібні провайдери.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `imports: [MailModule]` замість `MailModule.forRoot(...)` | немає провайдера опцій, помилка запуску | викликати статичний метод |
| `forRootAsync` без `imports` для залежностей фабрики | помилка «не можу визначити залежності» в динамічному модулі | `imports: [ConfigModule]` всередині виклику |
| `forRoot()` у кожному фіче-модулі | кілька з'єднань, кілька пулів | `forRoot` раз у корені, у фічах — `forFeature` або реекспорт |
| Реекспорт через `exports: [X.register(...)]` | новий екземпляр модуля | `exports: [X]` |
| Поле `global` в опціях потрапляє в сервіс | змішано метадані модуля й опції | `setExtras` або окремий параметр |
| Експорт токена опцій назовні | внутрішні деталі модуля стають API | експортувати сервіс, а не опції |
| Мутація об'єкта опцій після `register()` | змінюються опції вже створеного модуля | передавати незмінні значення |
| Очікувати хуки в ліниво завантаженому модулі | `onModuleInit` не викликається | ініціалізувати явно після `load()` |

## Шпаргалка

```ts
export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN, OPTIONS_TYPE, ASYNC_OPTIONS_TYPE } =
  new ConfigurableModuleBuilder<MailOptions>()
    .setClassMethodName("forRoot")
    .setExtras({ isGlobal: false }, (def, extras) => ({ ...def, global: extras.isGlobal }))
    .build();

@Module({ providers: [MailService], exports: [MailService] })
export class MailModule extends ConfigurableModuleClass {}

MailModule.forRoot({ host: "smtp", isGlobal: true });
MailModule.forRootAsync({
  imports: [ConfigModule],
  useFactory: (config: ConfigService) => ({ host: config.getOrThrow("SMTP_HOST") }),
  inject: [ConfigService],
});

static register(options: Options): DynamicModule {
  return { module: X, global: false, imports: [], providers: [{ provide: TOKEN, useValue: options }], exports: [XService] };
}
```

## Задачі для закріплення

### Рівень 1. Механізм

**1.** Що надрукує програма?

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Tax {
  constructor(@Inject("RATE") private readonly rate: number) {}
  apply(x: number) {
    return x + x * this.rate;
  }
}

@Module({ providers: [Tax], exports: [Tax] })
class TaxModule {
  static register(rate: number): DynamicModule {
    return { module: TaxModule, providers: [{ provide: "RATE", useValue: rate }] };
  }
}

@Module({ imports: [TaxModule.register(0.5)] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Tax).apply(10));
await app.close();
```

**2.** Що надрукує програма? `register()` викликається до запуску Nest.

```ts
import { DynamicModule, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class LogModule {
  static register(name: string): DynamicModule {
    console.log("register called for", name);
    return { module: LogModule };
  }
}

@Module({ imports: [LogModule.register("app")] })
class AppModule {}

console.log("before create");
const app = await NestFactory.createApplicationContext(AppModule);
console.log("after create");
await app.close();
```

**3.** Що надрукує програма? Метадані декоратора і динамічного об'єкта об'єднуються.

```ts
import { DynamicModule, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "STATIC", useValue: "s" }], exports: ["STATIC"] })
class MixedModule {
  static register(): DynamicModule {
    return { module: MixedModule, providers: [{ provide: "DYNAMIC", useValue: "d" }], exports: ["DYNAMIC"] };
  }
}

@Module({ imports: [MixedModule.register()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("STATIC"), app.get("DYNAMIC"));
await app.close();
```

**4.** Що надрукує програма? Динамічний об'єкт перевизначає провайдер, зареєстрований у декораторі, тим самим токеном.

```ts
import { DynamicModule, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "MODE", useValue: "default" }], exports: ["MODE"] })
class ModeModule {
  static register(mode: string): DynamicModule {
    return { module: ModeModule, providers: [{ provide: "MODE", useValue: mode }] };
  }
}

@Module({ imports: [ModeModule.register("custom")] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("MODE"));
await app.close();
```

**5.** Що надрукує програма? Модуль імпортовано двічі з однаковими опціями.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Client {
  constructor(@Inject("URL") readonly url: string) {
    created++;
  }
}

@Module({ providers: [Client], exports: [Client] })
class ClientModule {
  static register(url: string): DynamicModule {
    return { module: ClientModule, providers: [{ provide: "URL", useValue: url }] };
  }
}

@Module({ imports: [ClientModule.register("https://a")] })
class AModule {}

@Module({ imports: [ClientModule.register("https://a")] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(created);
await app.close();
```

**6.** Що надрукує програма? Ті самі модулі, але опції різні.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Client {
  constructor(@Inject("URL") readonly url: string) {
    created++;
  }
}

@Module({ providers: [Client], exports: [Client] })
class ClientModule {
  static register(url: string): DynamicModule {
    return { module: ClientModule, providers: [{ provide: "URL", useValue: url }] };
  }
}

@Injectable()
class A {
  constructor(readonly client: Client) {}
}
@Module({ imports: [ClientModule.register("https://a")], providers: [A] })
class AModule {}

@Injectable()
class B {
  constructor(readonly client: Client) {}
}
@Module({ imports: [ClientModule.register("https://b")], providers: [B] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(created, app.get(A).client.url, app.get(B).client.url);
await app.close();
```

**7.** Що станеться? Об'єкт динамічного модуля без поля `module`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ imports: [{ providers: [{ provide: "X", useValue: 1 }] } as any] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**8.** Чим відрізняються `register()`, `forRoot()` і `forFeature()` за конвенцією офіційних пакетів Nest?

**9.** Що надрукує програма? `register()` може повертати Promise.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Banner {
  constructor(@Inject("TEXT") readonly text: string) {}
}

@Module({ providers: [Banner], exports: [Banner] })
class BannerModule {
  static async register(): Promise<DynamicModule> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { module: BannerModule, providers: [{ provide: "TEXT", useValue: "loaded async" }] };
  }
}

@Module({ imports: [BannerModule.register()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Banner).text);
await app.close();
```

**10.** Напишіть динамічний модуль `PrefixModule` з методом `register(prefix: string)` і сервісом `Prefixer` (метод `apply(s)` → `prefix + s`), опції передайте через символ-токен. Імпортуйте `PrefixModule.register("> ")` у `AppModule` і надрукуйте `apply("hello")`.

**11.** Що надрукує програма? Результат `register()` збережено в константу.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Client {
  constructor(@Inject("URL") readonly url: string) {
    created++;
  }
}

@Module({ providers: [Client], exports: [Client] })
class ClientModule {
  static register(url: string): DynamicModule {
    return { module: ClientModule, providers: [{ provide: "URL", useValue: url }] };
  }
}

const SharedClient = ClientModule.register("https://a");

@Module({ imports: [SharedClient] })
class AModule {}

@Module({ imports: [SharedClient] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(created);
await app.close();
```

**12.** Що надрукує програма? Два виклики з однаковими опціями, але з алгоритмом `deep-hash`.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Client {
  constructor(@Inject("URL") readonly url: string) {
    created++;
  }
}

@Module({ providers: [Client], exports: [Client] })
class ClientModule {
  static register(url: string): DynamicModule {
    return { module: ClientModule, providers: [{ provide: "URL", useValue: url }] };
  }
}

@Module({ imports: [ClientModule.register("https://a")] })
class AModule {}

@Module({ imports: [ClientModule.register("https://a")] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { moduleIdGeneratorAlgorithm: "deep-hash" });
console.log(created);
await app.close();
```

**13.** Чому в Nest 12 `HttpModule.register({ timeout: 5000 })`, імпортований у три фіче-модулі, створює три екземпляри `HttpService`, і як зробити один?

### Рівень 2. Асинхронна конфігурація і глобальність

**14.** Що станеться? Фабрика `forRootAsync` залежить від провайдера, модуль якого не передано в `imports`.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Env {
  get() {
    return "value";
  }
}
@Module({ providers: [Env], exports: [Env] })
class EnvModule {}

@Module({})
class FeatureModule {
  static forRootAsync(options: { imports?: any[]; useFactory: (...args: any[]) => unknown; inject?: any[] }): DynamicModule {
    return {
      module: FeatureModule,
      imports: options.imports ?? [],
      providers: [{ provide: "OPTIONS", useFactory: options.useFactory, inject: options.inject ?? [] }],
      exports: ["OPTIONS"],
    };
  }
}

@Module({ imports: [EnvModule, FeatureModule.forRootAsync({ useFactory: (env: Env) => env.get(), inject: [Env] })] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**15.** Виправте попередню задачу і надрукуйте значення провайдера `OPTIONS`.

**16.** Що надрукує програма? Асинхронна фабрика опцій.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Db {
  constructor(@Inject("DB_OPTIONS") readonly options: { url: string }) {
    console.log("Db created with", options.url);
  }
}

@Module({ providers: [Db], exports: [Db] })
class DbModule {
  static forRootAsync(useFactory: () => Promise<{ url: string }>): DynamicModule {
    return { module: DbModule, providers: [{ provide: "DB_OPTIONS", useFactory }] };
  }
}

@Module({
  imports: [
    DbModule.forRootAsync(async () => {
      console.log("resolving options");
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { url: "postgres://secret-host" };
    }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("ready");
await app.close();
```

**17.** Що надрукує програма? `global: true` і модуль, що не імпортує.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class FlagsModule {
  static forRoot(flags: string[], isGlobal: boolean): DynamicModule {
    return { module: FlagsModule, global: isGlobal, providers: [{ provide: "FLAGS", useValue: flags }], exports: ["FLAGS"] };
  }
}

@Injectable()
class Feature {
  constructor(@Inject("FLAGS") readonly flags: string[]) {}
}
@Module({ providers: [Feature] })
class FeatureModule {}

for (const isGlobal of [true, false]) {
  @Module({ imports: [FlagsModule.forRoot(["beta"], isGlobal), FeatureModule] })
  class AppModule {}
  try {
    const app = await NestFactory.createApplicationContext(AppModule);
    console.log(isGlobal, app.get(Feature).flags);
    await app.close();
  } catch (e) {
    console.log(isGlobal, (e as Error).constructor.name);
  }
}
```

**18.** Що надрукує програма? Фабрика опцій отримує `ConfigService`-подібний провайдер з глобального модуля.

```ts
import { DynamicModule, Global, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Config {
  get(key: string) {
    return key === "JWT_SECRET" ? "s3cr3t" : undefined;
  }
}
@Global()
@Module({ providers: [Config], exports: [Config] })
class ConfigModule {}

@Injectable()
class Jwt {
  constructor(@Inject("JWT_OPTIONS") readonly options: { secret: string }) {}
}

@Module({ providers: [Jwt], exports: [Jwt] })
class JwtModule {
  static registerAsync(options: { useFactory: (...args: any[]) => { secret: string }; inject: any[] }): DynamicModule {
    return { module: JwtModule, providers: [{ provide: "JWT_OPTIONS", ...options }] };
  }
}

@Module({
  imports: [ConfigModule, JwtModule.registerAsync({ useFactory: (config: Config) => ({ secret: config.get("JWT_SECRET")! }), inject: [Config] })],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Jwt).options);
await app.close();
```

**19.** Що надрукує програма? Варіант `useClass` для опцій.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface Options {
  retries: number;
}

interface OptionsFactory {
  createOptions(): Options;
}

@Injectable()
class Client {
  constructor(@Inject("CLIENT_OPTIONS") readonly options: Options) {}
}

@Module({ providers: [Client], exports: [Client] })
class ClientModule {
  static registerAsync(options: { useClass: new (...args: any[]) => OptionsFactory }): DynamicModule {
    return {
      module: ClientModule,
      providers: [
        options.useClass,
        { provide: "CLIENT_OPTIONS", useFactory: (factory: OptionsFactory) => factory.createOptions(), inject: [options.useClass] },
      ],
    };
  }
}

@Injectable()
class ClientConfig implements OptionsFactory {
  createOptions() {
    return { retries: 3 };
  }
}

@Module({ imports: [ClientModule.registerAsync({ useClass: ClientConfig })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Client).options);
await app.close();
```

**20.** Що надрукує програма? Помилка в асинхронній фабриці опцій.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Db {
  constructor(@Inject("DB_OPTIONS") readonly options: object) {}
}

@Module({ providers: [Db], exports: [Db] })
class DbModule {
  static forRootAsync(useFactory: () => Promise<object>): DynamicModule {
    return { module: DbModule, providers: [{ provide: "DB_OPTIONS", useFactory }] };
  }
}

@Module({
  imports: [
    DbModule.forRootAsync(async () => {
      throw new Error("DB_URL is not set");
    }),
  ],
})
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**21.** Навіщо в асинхронних методах (`forRootAsync`) окреме поле `imports`?

### Рівень 3. `ConfigurableModuleBuilder`

**22.** Що надрукує програма?

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ name: string }>().build();

@Injectable()
class Hello {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) private readonly options: { name: string }) {}
  say() {
    return `hello from ${this.options.name}`;
  }
}

@Module({ providers: [Hello], exports: [Hello] })
class HelloModule extends ConfigurableModuleClass {}

@Module({ imports: [HelloModule.register({ name: "builder" })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Hello).say());
await app.close();
```

**23.** Що надрукує програма? Метод перейменовано.

```ts
import { ConfigurableModuleBuilder, Module } from "@nestjs/common";

const { ConfigurableModuleClass } = new ConfigurableModuleBuilder<{ url: string }>().setClassMethodName("forRoot").build();

@Module({})
class DbModule extends ConfigurableModuleClass {}

const m = DbModule as any;
console.log(typeof m.forRoot, typeof m.forRootAsync, typeof m.register);
```

**24.** Що надрукує програма? `registerAsync` з `inject` і `imports`.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ region: string }>().build();

@Injectable()
class S3 {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: { region: string }) {}
}
@Module({ providers: [S3], exports: [S3] })
class S3Module extends ConfigurableModuleClass {}

@Injectable()
class Env {
  region = "eu-central-1";
}
@Module({ providers: [Env], exports: [Env] })
class EnvModule {}

@Module({
  imports: [S3Module.registerAsync({ imports: [EnvModule], useFactory: (env: Env) => ({ region: env.region }), inject: [Env] })],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(S3).options);
await app.close();
```

**25.** Що надрукує програма? `setExtras` з полем, якого немає в опціях.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ level: string }>()
  .setExtras({ isGlobal: false }, (definition, extras) => ({ ...definition, global: extras.isGlobal }))
  .build();

@Injectable()
class Logger {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: object) {}
}
@Module({ providers: [Logger], exports: [Logger] })
class LoggerModule extends ConfigurableModuleClass {}

const definition = LoggerModule.register({ level: "debug", isGlobal: true });
console.log(definition.global);

@Module({ imports: [definition] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Logger).options);
await app.close();
```

**26.** Що надрукує програма? Тип `OPTIONS_TYPE` під час виконання.

```ts
import { ConfigurableModuleBuilder } from "@nestjs/common";

const { OPTIONS_TYPE, ASYNC_OPTIONS_TYPE, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ a: number }>().build();
console.log(OPTIONS_TYPE, ASYNC_OPTIONS_TYPE, typeof MODULE_OPTIONS_TOKEN);
```

**27.** Що покаже компілятор? Виклик `register()` з неправильними опціями.

```ts
import { ConfigurableModuleBuilder, Module } from "@nestjs/common";

const { ConfigurableModuleClass } = new ConfigurableModuleBuilder<{ ttl: number }>().build();

@Module({})
class CacheModule extends ConfigurableModuleClass {}

CacheModule.register({ ttl: "60" });
```

**28.** Що надрукує програма? `useClass` з власною назвою методу фабрики.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface MailOptions {
  host: string;
}

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<MailOptions>().setFactoryMethodName("createMailOptions").build();

@Injectable()
class Mailer {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: MailOptions) {}
}
@Module({ providers: [Mailer], exports: [Mailer] })
class MailModule extends ConfigurableModuleClass {}

@Injectable()
class MailConfig {
  createMailOptions() {
    return { host: "smtp.internal" };
  }
}

@Module({ imports: [MailModule.registerAsync({ useClass: MailConfig })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Mailer).options);
await app.close();
```

**29.** Напишіть за допомогою `ConfigurableModuleBuilder` модуль `RateLimitModule` з методами `forRoot`/`forRootAsync` і опцією `limit: number`, сервісом `Limiter` з методом `allow(count)` → `count <= limit`. Підключіть `RateLimitModule.forRootAsync({ useFactory: () => ({ limit: 3 }) })` і надрукуйте `allow(2)` і `allow(5)`.

**30.** Що надрукує програма? Перевизначений `register` додає провайдер.

```ts
import { ConfigurableModuleBuilder, DynamicModule, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, OPTIONS_TYPE } = new ConfigurableModuleBuilder<{ names: string[] }>().build();

@Module({})
class NamesModule extends ConfigurableModuleClass {
  static register(options: typeof OPTIONS_TYPE): DynamicModule {
    const base = super.register(options);
    const providers = options.names.map((name) => ({ provide: `name:${name}`, useValue: name.toUpperCase() }));
    return { ...base, providers: [...(base.providers ?? []), ...providers], exports: providers.map((p) => p.provide) };
  }
}

@Module({ imports: [NamesModule.register({ names: ["ann", "bob"] })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("name:ann"), app.get("name:bob"));
await app.close();
```

**31.** Що станеться? Extras з `isGlobal`, але значення не передано.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ url: string }>()
  .setExtras({ isGlobal: false }, (definition, extras) => ({ ...definition, global: extras.isGlobal }))
  .build();

@Injectable()
class Bus {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: { url: string }) {}
}
@Module({ providers: [Bus], exports: [Bus] })
class BusModule extends ConfigurableModuleClass {}

@Injectable()
class Orders {
  constructor(readonly bus: Bus) {}
}
@Module({ providers: [Orders] })
class OrdersModule {}

@Module({ imports: [BusModule.register({ url: "amqp://bus" }), OrdersModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**32.** Що надрукує програма? `useExisting` бере вже зареєстрований провайдер з імпортованого модуля.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ bucket: string }>().build();

@Injectable()
class Uploader {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: { bucket: string }) {}
}
@Module({ providers: [Uploader], exports: [Uploader] })
class UploadModule extends ConfigurableModuleClass {}

let created = 0;

@Injectable()
class AppSettings {
  constructor() {
    created++;
  }
  create() {
    return { bucket: "user-files" };
  }
}
@Module({ providers: [AppSettings], exports: [AppSettings] })
class SettingsModule {}

@Module({ imports: [SettingsModule, UploadModule.registerAsync({ imports: [SettingsModule], useExisting: AppSettings })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Uploader).options, created);
await app.close();
```

**33.** Напишіть модуль `MetricsModule` з методом `forFeature(names: string[])`, який для кожного імені реєструє і експортує провайдер з токеном `counter:<name>` і значенням-об'єктом `{ name, value: 0 }`. У `AppModule` імпортуйте `MetricsModule.forFeature(["requests", "errors"])`, збільште `value` лічильника `requests` двічі і надрукуйте обидва об'єкти через `app.get`.

### Рівень 4. `forFeature`, реекспорт, лінивість

**34.** Що надрукує програма? Простий `forFeature`, що створює провайдер на кожну сутність.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const token = (entity: string) => `REPO_${entity}`;

@Module({})
class RepoModule {
  static forFeature(entities: string[]): DynamicModule {
    const providers = entities.map((entity) => ({ provide: token(entity), useValue: { entity, rows: [] as unknown[] } }));
    return { module: RepoModule, providers, exports: providers };
  }
}

@Injectable()
class Service {
  constructor(@Inject(token("User")) readonly users: { entity: string }, @Inject(token("Post")) readonly posts: { entity: string }) {}
}

@Module({ imports: [RepoModule.forFeature(["User", "Post"])], providers: [Service] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const service = app.get(Service);
console.log(service.users.entity, service.posts.entity);
await app.close();
```

**35.** Що станеться? Фіче-модуль просить репозиторій, який не потрапив у його `forFeature`.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const token = (entity: string) => `REPO_${entity}`;

@Module({})
class RepoModule {
  static forFeature(entities: string[]): DynamicModule {
    const providers = entities.map((entity) => ({ provide: token(entity), useValue: { entity } }));
    return { module: RepoModule, providers, exports: providers };
  }
}

@Injectable()
class Service {
  constructor(@Inject(token("Comment")) readonly comments: object) {}
}

@Module({ imports: [RepoModule.forFeature(["User"])], providers: [Service] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**36.** Що надрукує програма? Реекспорт динамічного модуля за класом.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Queue {
  constructor(@Inject("QUEUE_NAME") readonly name: string) {
    created++;
  }
}

@Module({ providers: [Queue], exports: [Queue] })
class QueueModule {
  static register(name: string): DynamicModule {
    return { module: QueueModule, providers: [{ provide: "QUEUE_NAME", useValue: name }] };
  }
}

@Module({ imports: [QueueModule.register("emails")], exports: [QueueModule] })
class SharedModule {}

@Injectable()
class A {
  constructor(readonly queue: Queue) {}
}
@Module({ imports: [SharedModule], providers: [A] })
class AModule {}

@Injectable()
class B {
  constructor(readonly queue: Queue) {}
}
@Module({ imports: [SharedModule], providers: [B] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(created, app.get(A).queue === app.get(B).queue, app.get(A).queue.name);
await app.close();
```

**37.** Що надрукує програма? Ліниво завантажений модуль з хуком.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { LazyModuleLoader, NestFactory } from "@nestjs/core";

@Injectable()
class Heavy implements OnModuleInit {
  constructor() {
    console.log("Heavy created");
  }
  onModuleInit() {
    console.log("Heavy init");
  }
}

@Module({ providers: [Heavy] })
class HeavyModule {}

@Module({})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("started");
const loader = app.get(LazyModuleLoader);
const ref = await loader.load(() => HeavyModule);
console.log(ref.get(Heavy) instanceof Heavy);
await app.close();
```

**38.** Що надрукує програма? Повторне ліниве завантаження.

```ts
import { Injectable, Module } from "@nestjs/common";
import { LazyModuleLoader, NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Report {
  constructor() {
    created++;
  }
}

@Module({ providers: [Report] })
class ReportModule {}

@Module({})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const loader = app.get(LazyModuleLoader);
const a = await loader.load(() => ReportModule);
const b = await loader.load(() => ReportModule);
console.log(created, a === b, a.get(Report) === b.get(Report));
await app.close();
```

**39.** Що надрукує програма? Ліниво завантажений модуль отримує провайдер з глобального модуля застосунку.

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { LazyModuleLoader, NestFactory } from "@nestjs/core";

@Injectable()
class Config {
  env = "prod";
}
@Global()
@Module({ providers: [Config], exports: [Config] })
class ConfigModule {}

@Injectable()
class Exporter {
  constructor(readonly config: Config) {}
}
@Module({ providers: [Exporter] })
class ExportModule {}

@Module({ imports: [ConfigModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = await app.get(LazyModuleLoader).load(() => ExportModule);
console.log(ref.get(Exporter).config.env, ref.get(Exporter).config === app.get(Config));
await app.close();
```

**40.** Коли варто використовувати ліниве завантаження модулів, а коли воно не має сенсу?

### Рівень 5. Проєктування

**41.** Що надрукує програма? Динамічний модуль з контролером, шлях якого задається опцією.

```ts
import { Controller, DynamicModule, Get, Module } from "@nestjs/common";

@Module({})
class HealthModule {
  static register(path: string): DynamicModule {
    @Controller(path)
    class HealthController {
      @Get()
      check() {
        return { status: "ok", path };
      }
    }
    return { module: HealthModule, controllers: [HealthController] };
  }
}

@Module({ imports: [HealthModule.register("healthz")] })
class AppModule {}
```

```http
GET /healthz
GET /health
```

**42.** Що надрукує програма? Опції змінено після `register()`.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Paginator {
  constructor(@Inject("PAGE_OPTIONS") readonly options: { size: number }) {}
}

@Module({ providers: [Paginator], exports: [Paginator] })
class PageModule {
  static register(options: { size: number }): DynamicModule {
    return { module: PageModule, providers: [{ provide: "PAGE_OPTIONS", useValue: options }] };
  }
}

const options = { size: 10 };

@Module({ imports: [PageModule.register(options)] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
options.size = 999;
console.log(app.get(Paginator).options.size);
await app.close();
```

**43.** Що надрукує програма? `register()` нормалізує опції значеннями за замовчуванням.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface RetryOptions {
  attempts?: number;
  delayMs?: number;
}

@Injectable()
class Retry {
  constructor(@Inject("RETRY") readonly options: Required<RetryOptions>) {}
}

@Module({ providers: [Retry], exports: [Retry] })
class RetryModule {
  static register(options: RetryOptions = {}): DynamicModule {
    const value: Required<RetryOptions> = Object.freeze({ attempts: 3, delayMs: 100, ...options });
    return { module: RetryModule, providers: [{ provide: "RETRY", useValue: value }] };
  }
}

@Module({ imports: [RetryModule.register({ delayMs: 500 })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Retry).options, Object.isFrozen(app.get(Retry).options));
await app.close();
```

**44.** Чому токен опцій модуля зазвичай не експортують?

**45.** Ви пишете бібліотеку `@acme/payments` для кількох проєктів. Користувачі хочуть задавати API-ключ одразу або читати його з `ConfigService`, а також інколи робити модуль глобальним. Як ви спроєктуєте модуль?

**46.** Що надрукує програма? Динамічний модуль імпортує інший динамічний модуль.

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Http {
  constructor(@Inject("BASE") readonly base: string) {}
}
@Module({ providers: [Http], exports: [Http] })
class HttpModule {
  static register(base: string): DynamicModule {
    return { module: HttpModule, providers: [{ provide: "BASE", useValue: base }] };
  }
}

@Injectable()
class Weather {
  constructor(private readonly http: Http) {}
  url(city: string) {
    return `${this.http.base}/weather?city=${city}`;
  }
}
@Module({ providers: [Weather], exports: [Weather] })
class WeatherModule {
  static forRoot(apiUrl: string): DynamicModule {
    return { module: WeatherModule, imports: [HttpModule.register(apiUrl)] };
  }
}

@Module({ imports: [WeatherModule.forRoot("https://weather.example")] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Weather).url("Kyiv"));
await app.close();
```

**47.** Напишіть динамічний модуль `FeatureFlagsModule` з методом `forRoot(flags: Record<string, boolean>)`, що реєструє сервіс `FeatureFlags` з методом `isEnabled(name)` і робить модуль глобальним. Підключіть `FeatureFlagsModule.forRoot({ search: true, chat: false })` у корені, а в окремому `SearchModule` (без імпорту флагів) сервіс `SearchService` з методом `available()`, що повертає `isEnabled("search")`. Надрукуйте `available()` і `isEnabled("chat")`.

**48.** Що надрукує програма? Порядок ініціалізації динамічного модуля і того, хто його імпортує.

```ts
import { DynamicModule, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Conn implements OnModuleInit {
  constructor(@Inject("URL") readonly url: string) {}
  onModuleInit() {
    console.log("Conn init", this.url);
  }
}

@Module({ providers: [Conn], exports: [Conn] })
class ConnModule {
  static forRoot(url: string): DynamicModule {
    return { module: ConnModule, providers: [{ provide: "URL", useValue: url }] };
  }
}

@Injectable()
class Users implements OnModuleInit {
  constructor(readonly conn: Conn) {}
  onModuleInit() {
    console.log("Users init");
  }
}

@Module({ imports: [ConnModule.forRoot("db://main")], providers: [Users] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**49.** Що надрукує програма? Сервіс з `@Optional()` опцій у динамічному модулі, імпортованому статично.

```ts
import { DynamicModule, Inject, Injectable, Module, Optional } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Formatter {
  constructor(@Optional() @Inject("FORMAT_OPTIONS") private readonly options?: { currency: string }) {}
  format(n: number) {
    return `${n.toFixed(2)} ${this.options?.currency ?? "USD"}`;
  }
}

@Module({ providers: [Formatter], exports: [Formatter] })
class FormatModule {
  static register(options: { currency: string }): DynamicModule {
    return { module: FormatModule, providers: [{ provide: "FORMAT_OPTIONS", useValue: options }] };
  }
}

@Injectable()
class A {
  constructor(readonly formatter: Formatter) {}
}
@Module({ imports: [FormatModule], providers: [A] })
class AModule {}

@Injectable()
class B {
  constructor(readonly formatter: Formatter) {}
}
@Module({ imports: [FormatModule.register({ currency: "EUR" })], providers: [B] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(A).formatter.format(5), "|", app.get(B).formatter.format(5));
await app.close();
```

**50.** Що надрукує програма? `ConfigurableModuleBuilder` з `isGlobal` через extras і фіче-модуль без імпорту.

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{ dsn: string }>()
  .setClassMethodName("forRoot")
  .setExtras({ isGlobal: false }, (definition, extras) => ({ ...definition, global: extras.isGlobal }))
  .build();

@Injectable()
class Sentry {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: { dsn: string }) {}
}
@Module({ providers: [Sentry], exports: [Sentry] })
class SentryModule extends ConfigurableModuleClass {}

@Injectable()
class Payments {
  constructor(readonly sentry: Sentry) {}
}
@Module({ providers: [Payments] })
class PaymentsModule {}

@Module({ imports: [SentryModule.forRootAsync({ useFactory: () => ({ dsn: "https://key@sentry.example/1" }), isGlobal: true }), PaymentsModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Payments).sentry.options.dsn);
await app.close();
```

### Відповіді

1. `▶ 15`

2. Результат:

   ```text
   ▶ register called for app
   ▶ before create
   ▶ after create
   ```
   `register()` виконується в момент оголошення класу `AppModule` (при обчисленні аргументу декоратора), тобто під час завантаження файлу.

3. `▶ s d`

4. `▶ custom`. Провайдери з динамічного об'єкта додаються після провайдерів декоратора, і пізніша реєстрація того самого токена перемагає. Так роблять значення за замовчуванням, які можна перевизначити.

5. `▶ 2`. Ключ динамічного модуля — посилання на об'єкт, а кожен виклик `register()` повертає новий об'єкт. Однакові опції не роблять модулі однаковими.

6. `▶ 2 https://a https://b`

7. `💥 TypeError: metatype is not a constructor`

8. `register()` налаштовує модуль лише для того модуля, що його імпортує (кожен імпорт — своя конфігурація). `forRoot()` налаштовує модуль один раз для всього застосунку і зазвичай імпортується в корені (з'єднання з базою, конфігурація). `forFeature()` використовує спільну конфігурацію з `forRoot()` і додає провайдери для конкретного фіче-модуля (наприклад, репозиторії певних сутностей).

9. `▶ loaded async`. `imports` приймає й Promise динамічного модуля; Nest дочекається його під час сканування.

10. Один з розв'язків:

   ```ts
   import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   const PREFIX = Symbol("PREFIX");
   
   @Injectable()
   class Prefixer {
     constructor(@Inject(PREFIX) private readonly prefix: string) {}
     apply(s: string) {
       return this.prefix + s;
     }
   }
   
   @Module({ providers: [Prefixer], exports: [Prefixer] })
   class PrefixModule {
     static register(prefix: string): DynamicModule {
       return { module: PrefixModule, providers: [{ provide: PREFIX, useValue: prefix }] };
     }
   }
   
   @Module({ imports: [PrefixModule.register("> ")] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(Prefixer).apply("hello"));
   await app.close();
   ```

11. `▶ 1`. Той самий об'єкт — той самий ключ модуля, тому `Client` створено один раз.

12. `▶ 1`. `deep-hash` серіалізує метадані модуля і порівнює рядки, тож однакові опції дають один модуль. Так працював Nest до v11.

13. Ключ динамічного модуля за замовчуванням — посилання на об'єкт, який повернув `register()`; три виклики дають три різні об'єкти, тобто три модулі з власними одинаками. Щоб мати один екземпляр: зберегти результат у константу й імпортувати її, або імпортувати `HttpModule.register(...)` в один спільний модуль і реекспортувати `HttpModule`, або (рідко) увімкнути `moduleIdGeneratorAlgorithm: "deep-hash"`.

14. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the OPTIONS (?). Please make sure that the argument Env at index [0] is available in the FeatureModule module.`. Фабрика виконується в контексті `FeatureModule`, а не `AppModule`. Те, що `AppModule` імпортує `EnvModule`, для `FeatureModule` нічого не значить.

15. Один з розв'язків:

   ```ts
   import { DynamicModule, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class Env {
     get() {
       return "value";
     }
   }
   @Module({ providers: [Env], exports: [Env] })
   class EnvModule {}
   
   @Module({})
   class FeatureModule {
     static forRootAsync(options: { imports?: any[]; useFactory: (...args: any[]) => unknown; inject?: any[] }): DynamicModule {
       return {
         module: FeatureModule,
         imports: options.imports ?? [],
         providers: [{ provide: "OPTIONS", useFactory: options.useFactory, inject: options.inject ?? [] }],
         exports: ["OPTIONS"],
       };
     }
   }
   
   @Module({ imports: [FeatureModule.forRootAsync({ imports: [EnvModule], useFactory: (env: Env) => env.get(), inject: [Env] })] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get("OPTIONS"));
   await app.close();
   ```

16. Результат:

   ```text
   ▶ resolving options
   ▶ Db created with postgres://secret-host
   ▶ ready
   ```

17. Результат:

   ```text
   ▶ true [ 'beta' ]
   ▶ false UnknownDependenciesException
   ```

18. `▶ { secret: 's3cr3t' }`. Провайдери глобального модуля видно всім модулям, зокрема динамічному `JwtModule`, тому `imports` у `registerAsync` тут не потрібен. Саме тому `ConfigModule.forRoot({ isGlobal: true })` такий зручний.

19. `▶ { retries: 3 }`. Саме так реалізовано `useClass` в офіційних пакетах: клас реєструється як провайдер у динамічному модулі, а фабрика опцій викликає його метод.

20. `💥 Error: DB_URL is not set`

21. Фабрика опцій реєструється як провайдер **усередині** динамічного модуля, тому її `inject` бачить лише те, що видно цьому модулю: його власні провайдери, експорти імпортованих ним модулів і глобальні модулі. Поле `imports` додає потрібні модулі (наприклад, `ConfigModule`) саме до динамічного модуля, щоб фабрика могла отримати `ConfigService`.

22. `▶ hello from builder`

23. `▶ function function undefined`

24. `▶ { region: 'eu-central-1' }`

25. Результат:

   ```text
   ▶ true
   ▶ { level: 'debug' }
   ```

26. `▶ {} {} string`. `OPTIONS_TYPE` і `ASYNC_OPTIONS_TYPE` — «носії типу»: їх використовують лише як `typeof OPTIONS_TYPE` в анотаціях. Під час виконання їхні значення порожні.

27. `✗ рядок 8, TS2322: Type 'string' is not assignable to type 'number'.`. Будівник типізований: `register()` приймає саме тип, переданий у `ConfigurableModuleBuilder<…>`.

28. `▶ { host: 'smtp.internal' }`

29. Один з розв'язків:

   ```ts
   import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   interface RateLimitOptions {
     limit: number;
   }
   
   const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<RateLimitOptions>().setClassMethodName("forRoot").build();
   
   @Injectable()
   class Limiter {
     constructor(@Inject(MODULE_OPTIONS_TOKEN) private readonly options: RateLimitOptions) {}
     allow(count: number) {
       return count <= this.options.limit;
     }
   }
   
   @Module({ providers: [Limiter], exports: [Limiter] })
   class RateLimitModule extends ConfigurableModuleClass {}
   
   @Module({ imports: [RateLimitModule.forRootAsync({ useFactory: () => ({ limit: 3 }) })] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const limiter = app.get(Limiter);
   console.log(limiter.allow(2), limiter.allow(5));
   await app.close();
   ```

30. `▶ ANN BOB`

31. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Orders (?). Please make sure that the argument Bus at index [0] is available in the OrdersModule module.`. Перший аргумент `setExtras` — значення за замовчуванням. Без `isGlobal: true` модуль звичайний, і `OrdersModule` має імпортувати його сам.

32. `▶ { bucket: 'user-files' } 1`. На відміну від `useClass`, `useExisting` не створює новий екземпляр, а використовує провайдер, видимий модулю (тому потрібен `imports`).

33. Один з розв'язків:

   ```ts
   import { DynamicModule, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Module({})
   class MetricsModule {
     static forFeature(names: string[]): DynamicModule {
       const providers = names.map((name) => ({ provide: `counter:${name}`, useFactory: () => ({ name, value: 0 }) }));
       return { module: MetricsModule, providers, exports: providers.map((p) => p.provide) };
     }
   }
   
   @Module({ imports: [MetricsModule.forFeature(["requests", "errors"])] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const requests = app.get<{ name: string; value: number }>("counter:requests");
   requests.value++;
   requests.value++;
   console.log(app.get("counter:requests"), app.get("counter:errors"));
   await app.close();
   ```

34. `▶ User Post`. Масив `exports` може містити об'єкти провайдерів — Nest бере з них токени.

35. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Service (?). Please make sure that the argument "REPO_Comment" at index [0] is available in the AppModule module.`. Та сама помилка трапляється з `TypeOrmModule.forFeature([User])`, коли в сервісі просять `@InjectRepository(Comment)`: сутність треба додати у `forFeature` цього модуля.

36. `▶ 1 true emails`

37. Результат:

   ```text
   ▶ started
   ▶ Heavy created
   ▶ true
   ```

38. `▶ 1 true true`

39. `▶ prod true`. Ліниві модулі приєднуються до того самого графу модулів, тож бачать глобальні провайдери і ділять з застосунком одинаки.

40. Воно корисне для serverless-функцій і воркерів, де важливий час холодного старту, а частина модулів потрібна лише для окремих викликів (генерація PDF, рідкісний імпорт даних). У звичайному довгоживучому HTTP-сервері сенсу мало: запуск відбувається раз, а ліниві модулі не можуть містити контролерів (маршрути будуються при запуску) і не отримують хуків життєвого циклу.

41. Результат:

   ```text
   GET /healthz
   → 200 {"status":"ok","path":"healthz"}
   GET /health
   → 404 {"message":"Cannot GET /health","error":"Not Found","statusCode":404}
   ```
   Динамічний модуль може повертати і контролери, зокрема класи, створені всередині методу. Так бібліотеки дозволяють налаштовувати шляхи своїх маршрутів.

42. `▶ 999`. `useValue` тримає посилання на той самий об'єкт. Захист — копіювати й заморожувати опції в `register()`: `useValue: Object.freeze({ ...options })`.

43. `▶ { attempts: 3, delayMs: 500 } true`

44. Опції — внутрішня деталь модуля, яку використовують його провайдери. Якщо їх експортувати, інші модулі почнуть залежати від форми опцій, і будь-яка зміна конфігурації стане зміною публічного API. Назовні експортують сервіси, що надають поведінку; якщо комусь потрібні значення конфігурації, їх беруть з `ConfigService`.

45. `ConfigurableModuleBuilder<PaymentsOptions>()` з `.setClassMethodName("forRoot")` і `.setExtras({ isGlobal: false }, (def, extras) => ({ ...def, global: extras.isGlobal }))`. Модуль `PaymentsModule extends ConfigurableModuleClass` реєструє і експортує `PaymentsService`, який отримує опції через `@Inject(MODULE_OPTIONS_TOKEN)`. Користувачі викликають `PaymentsModule.forRoot({ apiKey, isGlobal: true })` або `PaymentsModule.forRootAsync({ imports: [ConfigModule], useFactory: (c: ConfigService) => ({ apiKey: c.getOrThrow("PAY_KEY") }), inject: [ConfigService] })`. Токен опцій не експортується, тип опцій експортується для користувачів.

46. `▶ https://weather.example/weather?city=Kyiv`

47. Один з розв'язків:

   ```ts
   import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   const FLAGS = Symbol("FLAGS");
   
   @Injectable()
   class FeatureFlags {
     constructor(@Inject(FLAGS) private readonly flags: Record<string, boolean>) {}
     isEnabled(name: string) {
       return this.flags[name] === true;
     }
   }
   
   @Module({})
   class FeatureFlagsModule {
     static forRoot(flags: Record<string, boolean>): DynamicModule {
       return {
         module: FeatureFlagsModule,
         global: true,
         providers: [{ provide: FLAGS, useValue: Object.freeze({ ...flags }) }, FeatureFlags],
         exports: [FeatureFlags],
       };
     }
   }
   
   @Injectable()
   class SearchService {
     constructor(private readonly flags: FeatureFlags) {}
     available() {
       return this.flags.isEnabled("search");
     }
   }
   @Module({ providers: [SearchService] })
   class SearchModule {}
   
   @Module({ imports: [FeatureFlagsModule.forRoot({ search: true, chat: false }), SearchModule] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(SearchService).available(), app.get(FeatureFlags).isEnabled("chat"));
   await app.close();
   ```

48. Результат:

   ```text
   ▶ Conn init db://main
   ▶ Users init
   ```

49. `▶ 5.00 USD | 5.00 EUR`. Статичний `FormatModule` і `FormatModule.register(...)` — два різні модулі з різними екземплярами `Formatter`. Так модуль може працювати і без конфігурації, зі значеннями за замовчуванням.

50. `▶ https://key@sentry.example/1`. Extras працюють і для асинхронного методу.
