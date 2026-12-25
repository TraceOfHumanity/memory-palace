# NestJS: модулі

**Модуль** — клас з декоратором `@Module()`, який групує пов'язані контролери й провайдери і визначає **межі видимості**: що модуль має всередині, що він бере в інших і що віддає назовні. Застосунок — це граф модулів з коренем `AppModule`. Модулі роблять великий проєкт керованим: кожна предметна область (користувачі, замовлення, платежі) живе у своєму модулі з явним публічним API, а випадкові залежності між частинами коду неможливі — Nest не дасть впровадити те, що модуль не експортував.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md), [05.1-dynamic-modules.md](05.1-dynamic-modules.md), [05.3-lifecycle-events.md](05.3-lifecycle-events.md), [14-architecture-and-best-practices.md](14-architecture-and-best-practices.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток під час запуску. Якщо в прикладі немає власного запуску, застосунок створено з `AppModule` звичайним `NestFactory.create()`.

---

## 1. Чотири властивості `@Module()`

| Властивість | Що означає |
|---|---|
| `providers` | провайдери, які **створює і тримає** цей модуль; доступні всередині модуля |
| `controllers` | контролери модуля; Nest створює їх і реєструє маршрути |
| `imports` | модулі, чиї **експорти** потрібні цьому модулю |
| `exports` | підмножина провайдерів (або імпортованих модулів), яку модуль **дозволяє** використовувати тим, хто його імпортує |

Інших властивостей немає — помилка в назві (`provider`, `export`) дає помилку запуску.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class UsersRepository {
  private users = [{ id: 1, name: "Ann" }];
  findAll() {
    return this.users;
  }
}

@Injectable()
class UsersService {
  constructor(private readonly repo: UsersRepository) {}
  names() {
    return this.repo.findAll().map((u) => u.name);
  }
}

@Controller("users")
class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.names();
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService, UsersRepository],
  exports: [UsersService],
})
class UsersModule {}

@Module({ imports: [UsersModule] })
class AppModule {}
```

```text
GET /users
→ 200 ["Ann"]
```

`AppModule` нічого не знає про контролер користувачів — достатньо імпортувати `UsersModule`, і його маршрути зареєстровано. `UsersRepository` — внутрішня деталь модуля, `UsersService` — його публічний API.

## 2. Інкапсуляція: модуль бачить лише своє і чуже експортоване

Провайдер доступний модулю, якщо він:

1. зареєстрований у власних `providers` модуля, або
2. експортований модулем, який цей модуль **прямо** імпортує, або
3. експортований **глобальним** модулем ([§6](#6-глобальні-модулі-global)).

Усе інше — невидиме, навіть якщо клас фізично існує і створений в іншому модулі:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class UsersRepository {}

@Injectable()
class UsersService {}

@Module({ providers: [UsersService, UsersRepository], exports: [UsersService] })
class UsersModule {}

@Injectable()
class ReportsService {
  constructor(private readonly repo: UsersRepository) {}
}

@Module({ imports: [UsersModule], providers: [ReportsService] })
class ReportsModule {}

@Module({ imports: [ReportsModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
💥 UnknownDependenciesException: Nest can't resolve dependencies of the ReportsService (?). Please make sure that the argument UsersRepository at index [0] is available in the ReportsModule module.
```

Повідомлення називає модуль, у якому Nest шукав (`ReportsModule`), і підказує три типові причини. Тут — `UsersRepository` не експортовано. Правильне рішення — **не** експортувати репозиторій, а використовувати `UsersService`: межа модуля і є сенсом модуля.

## 3. Один екземпляр на всіх, хто імпортує

Модулі — одинаки. Якщо `UsersModule` імпортують десять модулів, він створюється один раз, і всі отримують той самий `UsersService`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class CounterService {
  value = 0;
}

@Module({ providers: [CounterService], exports: [CounterService] })
class SharedModule {}

@Injectable()
class A {
  constructor(readonly counter: CounterService) {
    counter.value++;
  }
}
@Module({ imports: [SharedModule], providers: [A] })
class AModule {}

@Injectable()
class B {
  constructor(readonly counter: CounterService) {
    counter.value++;
  }
}
@Module({ imports: [SharedModule], providers: [B] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(A).counter === app.get(B).counter, app.get(CounterService).value);
await app.close();
```

```text
▶ true 2
```

А от якщо **зареєструвати** той самий клас у `providers` двох модулів, буде два незалежні екземпляри:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class CacheService {
  readonly id = Math.random();
}

@Injectable()
class A {
  constructor(readonly cache: CacheService) {}
}
@Module({ providers: [A, CacheService] })
class AModule {}

@Injectable()
class B {
  constructor(readonly cache: CacheService) {}
}
@Module({ providers: [B, CacheService] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(A).cache === app.get(B).cache);
await app.close();
```

```text
▶ false
```

Це часта помилка: «кеш не працює» або «дані розсинхронізовані», бо кожен модуль має власну копію сервісу. Правило: **клас реєструється в `providers` рівно одного модуля**, а інші його імпортують.

## 4. `imports` не транзитивні

Якщо `A` імпортує `B`, а `B` імпортує `C`, то `A` **не** бачить експорти `C`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class DatabaseService {}

@Module({ providers: [DatabaseService], exports: [DatabaseService] })
class DatabaseModule {}

@Module({ imports: [DatabaseModule] })
class CoreModule {}

@Injectable()
class OrdersService {
  constructor(private readonly db: DatabaseService) {}
}

@Module({ imports: [CoreModule], providers: [OrdersService] })
class OrdersModule {}

@Module({ imports: [OrdersModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
💥 UnknownDependenciesException: Nest can't resolve dependencies of the OrdersService (?). Please make sure that the argument DatabaseService at index [0] is available in the OrdersModule module.
```

Два способи виправити: `OrdersModule` імпортує `DatabaseModule` сам, або `CoreModule` **повторно експортує** його.

## 5. Повторний експорт модуля

У `exports` можна вказати не лише провайдер, а й **імпортований модуль** — тоді все, що він експортує, стає доступним тим, хто імпортує поточний модуль. Так будують «фасадні» модулі на кшталт `CoreModule`, що збирає інфраструктуру:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class DatabaseService {
  name = "db";
}
@Module({ providers: [DatabaseService], exports: [DatabaseService] })
class DatabaseModule {}

@Injectable()
class MailService {
  name = "mail";
}
@Module({ providers: [MailService], exports: [MailService] })
class MailModule {}

@Module({ imports: [DatabaseModule, MailModule], exports: [DatabaseModule, MailModule] })
class CoreModule {}

@Injectable()
class OrdersService {
  constructor(private readonly db: DatabaseService, private readonly mail: MailService) {}
  deps() {
    return [this.db.name, this.mail.name];
  }
}

@Module({ imports: [CoreModule], providers: [OrdersService] })
class OrdersModule {}

@Module({ imports: [OrdersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(OrdersService).deps());
await app.close();
```

```text
▶ [ 'db', 'mail' ]
```

Експортувати можна:

- провайдер з власних `providers` (за класом або токеном: `exports: [UsersService, "CONFIG"]`);
- імпортований модуль цілком (окремий провайдер чужого модуля експортувати не можна — лише модуль, що його надає);

Експортувати провайдер, якого модуль не має, не можна:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Ghost {}

@Module({ exports: [Ghost] })
class BrokenModule {}

@Module({ imports: [BrokenModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
💥 UnknownExportException: Nest cannot export a provider/module that is not a part of the currently processed module (BrokenModule). Please verify whether the exported Ghost is available in this particular context.
```

## 6. Глобальні модулі: `@Global()`

Деякі провайдери потрібні майже всюди: конфігурація, логер, клієнт бази. Щоб не імпортувати їхній модуль у кожен фіче-модуль, модуль позначають `@Global()`:

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class AppConfig {
  currency = "EUR";
}

@Global()
@Module({ providers: [AppConfig], exports: [AppConfig] })
class ConfigModule {}

@Injectable()
class PricesService {
  constructor(private readonly config: AppConfig) {}
  format(amount: number) {
    return `${amount} ${this.config.currency}`;
  }
}

@Module({ providers: [PricesService] })
class PricesModule {}

@Module({ imports: [ConfigModule, PricesModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(PricesService).format(10));
await app.close();
```

```text
▶ 10 EUR
```

`PricesModule` не імпортує `ConfigModule`, але бачить `AppConfig`. Правила:

- глобальний модуль імпортують **один раз** (зазвичай у корені), інакше Nest про нього не дізнається;
- `@Global()` робить доступними лише **експорти** модуля, а не всі провайдери;
- глобальність — виняток, а не норма: явні `imports` документують залежності модуля. Глобальними роблять інфраструктуру (конфігурація, логування, база), але не доменні модулі.

Динамічний модуль може стати глобальним полем `global: true` у результаті `forRoot()` — так влаштовані `ConfigModule.forRoot({ isGlobal: true })` і подібні ([05.1-dynamic-modules.md](05.1-dynamic-modules.md)).

## 7. Модуль як клас: впровадження і хуки

Клас модуля — теж учасник DI: його конструктор може отримувати провайдери (свої або імпортовані), а сам клас може мати хуки життєвого циклу і метод `configure()` для middleware ([06.1-middleware.md](06.1-middleware.md)).

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class MigrationsService {
  run() {
    return "migrations applied";
  }
}

@Module({ providers: [MigrationsService] })
class DatabaseModule implements OnModuleInit {
  constructor(private readonly migrations: MigrationsService) {}

  onModuleInit() {
    console.log(this.migrations.run());
  }
}

@Module({ imports: [DatabaseModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("ready");
await app.close();
```

```text
▶ migrations applied
▶ ready
```

Сам клас модуля впровадити в провайдер **не можна** — він не провайдер.

## 8. Порядок ініціалізації

Nest обходить граф імпортів від листків до кореня: модуль, від якого залежать інші, ініціалізується першим. Порядок створення провайдерів і виклику хуків `onModuleInit` слідує цьому графу:

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class LoggerModule implements OnModuleInit {
  onModuleInit() {
    console.log("LoggerModule init");
  }
}

@Module({ imports: [LoggerModule] })
class DatabaseModule implements OnModuleInit {
  onModuleInit() {
    console.log("DatabaseModule init");
  }
}

@Module({ imports: [DatabaseModule, LoggerModule] })
class UsersModule implements OnModuleInit {
  onModuleInit() {
    console.log("UsersModule init");
  }
}

@Module({ imports: [UsersModule] })
class AppModule implements OnModuleInit {
  onModuleInit() {
    console.log("AppModule init");
  }
}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

```text
▶ LoggerModule init
▶ DatabaseModule init
▶ UsersModule init
▶ AppModule init
```

Тому модуль може покладатися на те, що імпортовані модулі вже ініціалізовано, коли викликається його `onModuleInit`. Детально — [05.3-lifecycle-events.md](05.3-lifecycle-events.md).

## 9. Циклічні імпорти модулів

Якщо `UsersModule` імпортує `OrdersModule`, а той — `UsersModule`, потрібен `forwardRef` з **обох** боків:

```ts
import { forwardRef, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

type Ref<T> = T;

@Injectable()
class UsersService {
  constructor(@Inject(forwardRef(() => OrdersService)) private readonly orders: Ref<OrdersService>) {}
  ordersOf(user: string) {
    return this.orders.forUser(user);
  }
  exists(user: string) {
    return user === "ann";
  }
}

@Module({ imports: [forwardRef(() => OrdersModule)], providers: [UsersService], exports: [UsersService] })
class UsersModule {}

@Injectable()
class OrdersService {
  constructor(@Inject(forwardRef(() => UsersService)) private readonly users: Ref<UsersService>) {}
  forUser(user: string) {
    return this.users.exists(user) ? ["order-1"] : [];
  }
}

@Module({ imports: [forwardRef(() => UsersModule)], providers: [OrdersService], exports: [OrdersService] })
class OrdersModule {}

@Module({ imports: [UsersModule, OrdersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(UsersService).ordersOf("ann"));
await app.close();
```

```text
▶ [ 'order-1' ]
```

`forwardRef(() => OrdersModule)` у `imports` потрібен, бо в момент виконання декоратора `UsersModule` клас `OrdersModule` ще не існує. Цикл між модулями — сильніший сигнал поганої архітектури, ніж цикл між сервісами: зазвичай спільну частину виносять в окремий модуль, від якого залежать обидва.

## 10. Типи модулів у реальному проєкті

| Тип | Що містить | Приклад |
|---|---|---|
| кореневий | лише `imports` фіче- та інфраструктурних модулів, глобальні налаштування | `AppModule` |
| фіче-модуль | контролери, сервіси, репозиторії однієї предметної області | `UsersModule`, `OrdersModule` |
| спільний (shared) | утиліти без стану, потрібні кільком фічам | `CommonModule` |
| інфраструктурний | доступ до бази, пошти, черг, кешу; часто динамічний і глобальний | `DatabaseModule`, `MailModule` |
| фасадний (core) | реекспорт набору інфраструктурних модулів | `CoreModule` |

Ознаки здорового графу модулів:

- фіче-модулі не імпортують один одного по колу;
- кожен модуль експортує мінімум (сервіс, а не репозиторій);
- немає «модуля-смітника», який імпортують усі і який імпортує все.

## 11. Кореневий модуль без класу

Для маленьких застосунків з v12 кореневий модуль можна передати метаданими:

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class HealthService {
  check() {
    return { db: "up" };
  }
}

@Module({ providers: [HealthService], exports: [HealthService] })
class HealthModule {}

@Controller("health")
class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  check() {
    return this.health.check();
  }
}

const app = await NestFactory.create({ imports: [HealthModule], controllers: [HealthController] });
await app.listen(3000);
```

```text
GET /health
→ 200 {"db":"up"}
```

Nest сам створює клас `AppModule` з цими метаданими. Власний клас потрібен для `configure()` (middleware), хуків або щоб послатися на модуль (`app.select(AppModule)`).

## 12. Вибір модуля: `app.select()`

`app.get(Token)` шукає провайдер у всьому застосунку. `app.select(Module).get(Token, { strict: true })` — лише в конкретному модулі, з урахуванням інкапсуляції. Корисно, коли той самий токен зареєстровано в різних модулях:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "NAME", useValue: "from A" }] })
class AModule {}

@Module({ providers: [{ provide: "NAME", useValue: "from B" }] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.select(AModule).get("NAME", { strict: true }));
console.log(app.select(BModule).get("NAME", { strict: true }));
await app.close();
```

```text
▶ from A
▶ from B
```

---

## Кілька способів зрозуміти

Ключовий приклад — `UsersModule` з `providers: [UsersService, UsersRepository]`, `exports: [UsersService]`, і `OrdersModule`, що його імпортує.

**1. Як пакет у мові програмування.** Модуль — як пакет: `providers` — усе, що в ньому оголошено, `exports` — те, що позначено `export`, `imports` — `import` інших пакетів. Код поза пакетом бачить лише експортоване. `UsersRepository` — неекспортована функція: використовувати її ззовні неможливо.

**2. Як відділи компанії.** `UsersModule` — відділ, `UsersService` — його вікно прийому, `UsersRepository` — внутрішній архів. Інші відділи (`OrdersModule`) звертаються лише у вікно. Відділ створюють один раз, і всі ходять в одне вікно — це одинак.

**3. Як граф.** Модулі — вершини, `imports` — ребра. Nest ініціалізує граф від листків до кореня; цикл у графі вимагає `forwardRef`. Транзитивності немає: щоб бачити вершину через одну, треба або пряме ребро, або реекспорт.

**4. Через помилку.** `Nest can't resolve dependencies of X (?) ... in the Y module` читається як: «у модулі Y немає провайдера для цього параметра — ні власного, ні експортованого імпортованим модулем, ні глобального». Три можливі виправлення в підказці — це три пункти правила видимості з §2.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| Сервіс з іншого модуля не в `exports` | `UnknownDependenciesException` | експортувати сервіс |
| Імпортовано модуль, але не той, що експортує | помилка при запуску | імпортувати модуль-власник або реекспортувати |
| Розраховувати на транзитивні імпорти | помилка при запуску | імпортувати прямо або реекспорт |
| Один клас у `providers` кількох модулів | кілька екземплярів, різний стан | реєструвати в одному модулі, експортувати |
| Імпортувати **сервіс** у `imports` | помилка: очікується модуль | у `imports` лише модулі |
| `@Global()` без імпорту в корені | провайдери недоступні | імпортувати глобальний модуль один раз |
| Усе глобальне | неявні залежності, важко тестувати | глобальною лише інфраструктуру |
| Експорт репозиторію замість сервісу | інші модулі обходять бізнес-правила | експортувати фасад-сервіс |
| Циклічний імпорт модулів | `undefined` у метаданих або помилка | спільне — в третій модуль; `forwardRef` як крайній засіб |
| Barrel-файли (`index.ts`) всередині модуля | приховані циклічні імпорти | імпортувати файли напряму |

## Шпаргалка

```ts
@Module({
  imports: [DatabaseModule, forwardRef(() => OrdersModule)],
  controllers: [UsersController],
  providers: [UsersService, UsersRepository],
  exports: [UsersService],
})
export class UsersModule {}

@Global()
@Module({ providers: [AppConfig], exports: [AppConfig] })
export class ConfigModule {}

@Module({ imports: [DatabaseModule, MailModule], exports: [DatabaseModule, MailModule] })
export class CoreModule {}

app.select(UsersModule).get(UsersService, { strict: true });
```

## Задачі для закріплення

### Рівень 1. Видимість

**1.** Що поверне запит?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class CatsService {
  all() {
    return ["Tom"];
  }
}

@Controller("cats")
class CatsController {
  constructor(private readonly cats: CatsService) {}

  @Get()
  all() {
    return this.cats.all();
  }
}

@Module({ controllers: [CatsController], providers: [CatsService] })
class CatsModule {}

@Module({ imports: [CatsModule] })
class AppModule {}
```

```http
GET /cats
```

**2.** Що станеться? `CatsService` не експортовано.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class CatsService {}

@Module({ providers: [CatsService] })
class CatsModule {}

@Injectable()
class ShelterService {
  constructor(private readonly cats: CatsService) {}
}

@Module({ imports: [CatsModule], providers: [ShelterService] })
class ShelterModule {}

@Module({ imports: [ShelterModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**3.** Виправте попередню задачу мінімальною зміною і надрукуйте `typeof` впровадженої залежності.

**4.** Що станеться? Модуль експортує сервіс, але його ніхто не імпортує.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class MailService {}

@Module({ providers: [MailService], exports: [MailService] })
class MailModule {}

@Injectable()
class SignupService {
  constructor(private readonly mail: MailService) {}
}

@Module({ providers: [SignupService] })
class SignupModule {}

@Module({ imports: [MailModule, SignupModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**5.** Що станеться? Сервіс поклали в `imports`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class MailService {}

@Module({ imports: [MailService as any] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**6.** Що надрукує програма? Модуль імпортує модуль, який імпортує третій.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Logger {}

@Module({ providers: [Logger], exports: [Logger] })
class LoggerModule {}

@Module({ imports: [LoggerModule] })
class DatabaseModule {}

@Injectable()
class UsersService {
  constructor(private readonly logger: Logger) {}
}

@Module({ imports: [DatabaseModule], providers: [UsersService] })
class UsersModule {}

@Module({ imports: [UsersModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**7.** Що надрукує програма? `DatabaseModule` тепер реекспортує `LoggerModule`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Logger {
  name = "logger";
}

@Module({ providers: [Logger], exports: [Logger] })
class LoggerModule {}

@Module({ imports: [LoggerModule], exports: [LoggerModule] })
class DatabaseModule {}

@Injectable()
class UsersService {
  constructor(readonly logger: Logger) {}
}

@Module({ imports: [DatabaseModule], providers: [UsersService] })
class UsersModule {}

@Module({ imports: [UsersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(UsersService).logger.name);
await app.close();
```

**8.** Що надрукує програма? Контролер модуля використовує неекспортований провайдер свого ж модуля.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class SecretRepo {
  read() {
    return "internal";
  }
}

@Controller("secret")
class SecretController {
  constructor(private readonly repo: SecretRepo) {}

  @Get()
  read() {
    return this.repo.read();
  }
}

@Module({ controllers: [SecretController], providers: [SecretRepo] })
class SecretModule {}

@Module({ imports: [SecretModule] })
class AppModule {}
```

```http
GET /secret
```

**9.** Які три джерела провайдерів перевіряє Nest, коли впроваджує залежність у клас модуля M?

**10.** Що надрукує програма? Модуль експортує токен-рядок.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "API_KEY", useValue: "k-123" }], exports: ["API_KEY"] })
class SecretsModule {}

@Injectable()
class Client {
  constructor(@Inject("API_KEY") readonly key: string) {}
}

@Module({ imports: [SecretsModule], providers: [Client] })
class ClientModule {}

@Module({ imports: [ClientModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Client).key);
await app.close();
```

**11.** Що станеться? Модуль експортує провайдер, отриманий з імпортованого модуля.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Http {
  name = "http";
}

@Module({ providers: [Http], exports: [Http] })
class HttpModule {}

@Module({ imports: [HttpModule], exports: [Http] })
class ApiModule {}

@Injectable()
class Consumer {
  constructor(readonly http: Http) {}
}

@Module({ imports: [ApiModule], providers: [Consumer] })
class ConsumerModule {}

@Module({ imports: [ConsumerModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Consumer).http.name);
await app.close();
```

### Рівень 2. Екземпляри і глобальність

**12.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let instances = 0;

@Injectable()
class Pool {
  constructor() {
    instances++;
  }
}

@Module({ providers: [Pool], exports: [Pool] })
class DbModule {}

@Module({ imports: [DbModule] })
class UsersModule {}

@Module({ imports: [DbModule] })
class OrdersModule {}

@Module({ imports: [DbModule] })
class ReportsModule {}

@Module({ imports: [UsersModule, OrdersModule, ReportsModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(instances);
await app.close();
```

**13.** Що надрукує програма? `Pool` зареєстровано в трьох модулях.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let instances = 0;

@Injectable()
class Pool {
  constructor() {
    instances++;
  }
}

@Module({ providers: [Pool] })
class UsersModule {}

@Module({ providers: [Pool] })
class OrdersModule {}

@Module({ providers: [Pool] })
class ReportsModule {}

@Module({ imports: [UsersModule, OrdersModule, ReportsModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(instances);
await app.close();
```

**14.** Що надрукує програма?

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Clock {
  now() {
    return "12:00";
  }
}

@Global()
@Module({ providers: [Clock], exports: [Clock] })
class ClockModule {}

@Injectable()
class Scheduler {
  constructor(private readonly clock: Clock) {}
  next() {
    return `next run at ${this.clock.now()}`;
  }
}

@Module({ providers: [Scheduler] })
class SchedulerModule {}

@Module({ imports: [SchedulerModule, ClockModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Scheduler).next());
await app.close();
```

**15.** Що станеться? Глобальний модуль ніде не імпортовано.

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Clock {}

@Global()
@Module({ providers: [Clock], exports: [Clock] })
class ClockModule {}

@Injectable()
class Scheduler {
  constructor(private readonly clock: Clock) {}
}

@Module({ providers: [Scheduler] })
class SchedulerModule {}

@Module({ imports: [SchedulerModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**16.** Що станеться? Глобальний модуль не експортує провайдер.

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Clock {}

@Global()
@Module({ providers: [Clock] })
class ClockModule {}

@Injectable()
class Scheduler {
  constructor(private readonly clock: Clock) {}
}

@Module({ providers: [Scheduler] })
class SchedulerModule {}

@Module({ imports: [ClockModule, SchedulerModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**17.** Чому не варто робити всі модулі глобальними?

**18.** Що надрукує програма? Той самий модуль імпортовано двічі в одному масиві.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class Service {
  constructor() {
    created++;
  }
}

@Module({ providers: [Service], exports: [Service] })
class SharedModule {}

@Module({ imports: [SharedModule, SharedModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(created);
await app.close();
```

**19.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "LABEL", useValue: "a" }], exports: ["LABEL"] })
class AModule {}

@Module({ providers: [{ provide: "LABEL", useValue: "b" }], exports: ["LABEL"] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.select(AModule).get("LABEL"), app.select(BModule).get("LABEL"));
console.log(app.select(AModule).get("LABEL", { strict: true }), app.select(BModule).get("LABEL", { strict: true }));
await app.close();
```

**20.** Що надрукує програма? Модуль імпортує два модулі, що експортують той самий токен.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "LABEL", useValue: "a" }], exports: ["LABEL"] })
class AModule {}

@Module({ providers: [{ provide: "LABEL", useValue: "b" }], exports: ["LABEL"] })
class BModule {}

@Injectable()
class Reader {
  constructor(@Inject("LABEL") readonly label: string) {}
}

@Module({ imports: [AModule, BModule], providers: [Reader] })
class ReaderModule {}

@Module({ imports: [ReaderModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Reader).label);
await app.close();
```

**21.** Напишіть `CoreModule`, що реекспортує `ConfigModule` (провайдер `Config` з полем `env = "prod"`) і `LoggerModule` (провайдер `Logger` з методом `log(msg)` → `"[log] msg"`), і фіче-модуль `BillingModule` з сервісом `BillingService`, який імпортує лише `CoreModule` і має метод `run()` → `Logger.log("billing in " + env)`. Надрукуйте `run()`.

### Рівень 3. Клас модуля, порядок, цикли

**22.** Що надрукує програма?

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class A implements OnModuleInit {
  onModuleInit() {
    console.log("A");
  }
}

@Module({ imports: [A] })
class B implements OnModuleInit {
  onModuleInit() {
    console.log("B");
  }
}

@Module({ imports: [B] })
class C implements OnModuleInit {
  onModuleInit() {
    console.log("C");
  }
}

@Module({ imports: [C] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**23.** Що надрукує програма? Хук є і в модулі, і в його провайдері.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Repo implements OnModuleInit {
  onModuleInit() {
    console.log("Repo init");
  }
}

@Module({ providers: [Repo] })
class RepoModule implements OnModuleInit {
  constructor() {
    console.log("RepoModule constructed");
  }
  onModuleInit() {
    console.log("RepoModule init");
  }
}

@Module({ imports: [RepoModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**24.** Що станеться? Клас модуля намагаються впровадити в сервіс.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class FeatureModule {}

@Injectable()
class Service {
  constructor(private readonly feature: FeatureModule) {}
}

@Module({ imports: [FeatureModule], providers: [Service] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**25.** Що надрукує програма? Модуль впроваджує власний провайдер у конструктор.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Settings {
  mode = "strict";
}

@Module({ providers: [Settings] })
class FeatureModule {
  constructor(settings: Settings) {
    console.log("FeatureModule mode:", settings.mode);
  }
}

@Module({ imports: [FeatureModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**26.** Що станеться? Циклічний імпорт модулів без `forwardRef`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ imports: [(globalThis as any).BModuleRef] })
class AModule {}

@Module({ imports: [AModule] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**27.** Що надрукує програма? Цикл модулів через `forwardRef`.

```ts
import { forwardRef, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ imports: [forwardRef(() => BModule)] })
class AModule implements OnModuleInit {
  onModuleInit() {
    console.log("A init");
  }
}

@Module({ imports: [forwardRef(() => AModule)] })
class BModule implements OnModuleInit {
  onModuleInit() {
    console.log("B init");
  }
}

@Module({ imports: [AModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("started");
await app.close();
```

**28.** Що поверне запит? Контролер оголошено в модулі, який ніхто не імпортує.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("orphan")
class OrphanController {
  @Get()
  get() {
    return "found";
  }
}

@Module({ controllers: [OrphanController] })
class OrphanModule {}

@Controller("main")
class MainController {
  @Get()
  get() {
    return "main";
  }
}

@Module({ controllers: [MainController] })
class AppModule {}
```

```http
GET /main
GET /orphan
```

**29.** Що поверне запит? Той самий контролер зареєстровано у двох модулях.

```ts
import { Controller, Get, Module } from "@nestjs/common";

let created = 0;

@Controller("twice")
class TwiceController {
  readonly n = ++created;

  @Get()
  get() {
    return { n: this.n, created };
  }
}

@Module({ controllers: [TwiceController] })
class AModule {}

@Module({ controllers: [TwiceController] })
class BModule {}

@Module({ imports: [AModule, BModule] })
class AppModule {}
```

```http
GET /twice
```

**30.** Що надрукує програма? Порядок ініціалізації для «ромба» залежностей.

```ts
import { Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class Shared implements OnModuleInit {
  onModuleInit() {
    console.log("Shared");
  }
}

@Module({ imports: [Shared] })
class Left implements OnModuleInit {
  onModuleInit() {
    console.log("Left");
  }
}

@Module({ imports: [Shared] })
class Right implements OnModuleInit {
  onModuleInit() {
    console.log("Right");
  }
}

@Module({ imports: [Left, Right] })
class AppModule implements OnModuleInit {
  onModuleInit() {
    console.log("App");
  }
}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**31.** Чому Nest не радить використовувати barrel-файли (`index.ts`, що реекспортують усе з папки) для модулів і провайдерів?

### Рівень 4. Проєктування

**32.** Що надрукує програма? `app.get` проти `select` зі `strict`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Internal {
  name = "internal";
}

@Module({ providers: [Internal] })
class FeatureModule {}

@Module({ imports: [FeatureModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Internal).name);
console.log(app.select(FeatureModule).get(Internal, { strict: true }).name);
try {
  app.select(AppModule).get(Internal, { strict: true });
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

**33.** Що поверне запит? Кореневий модуль задано метаданими з `imports`.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Version {
  value = "2.0";
}

@Module({ providers: [Version], exports: [Version] })
class VersionModule {}

@Controller()
class VersionController {
  constructor(private readonly version: Version) {}

  @Get("version")
  get() {
    return this.version.value;
  }
}

const app = await NestFactory.create({ imports: [VersionModule], controllers: [VersionController] });
await app.listen(3000);
```

```http
GET /version
```

**34.** Вам потрібно, щоб `OrdersModule` міг перевірити існування користувача, але не мав доступу до `UsersRepository`. Як організувати модулі?

**35.** Що надрукує програма? Модуль-фасад реекспортує сам себе через інший модуль.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Cache {
  name = "cache";
}

@Module({ providers: [Cache], exports: [Cache] })
class CacheModule {}

@Module({ imports: [CacheModule], exports: [CacheModule] })
class InfraModule {}

@Module({ imports: [InfraModule], exports: [InfraModule] })
class CoreModule {}

@Injectable()
class Feature {
  constructor(readonly cache: Cache) {}
}

@Module({ imports: [CoreModule], providers: [Feature] })
class FeatureModule {}

@Module({ imports: [FeatureModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Feature).cache.name);
await app.close();
```

**36.** Напишіть два фіче-модулі: `ProductsModule` (сервіс `ProductsService` з методом `price(id)`, що повертає `10` для `"p1"` і `0` для інших) і `CartModule` з контролером `GET /cart/total?ids=p1,p1,p2`, що повертає `{ "total": 20 }`, використовуючи `ProductsService`. `AppModule` імпортує лише `CartModule`.

**37.** Що надрукує програма? Глобальний модуль імпортовано в глибоко вкладений фіче-модуль, а не в корінь.

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Tracer {
  name = "tracer";
}

@Global()
@Module({ providers: [Tracer], exports: [Tracer] })
class TracingModule {}

@Module({ imports: [TracingModule] })
class DeepModule {}

@Module({ imports: [DeepModule] })
class MiddleModule {}

@Injectable()
class Other {
  constructor(readonly tracer: Tracer) {}
}

@Module({ providers: [Other] })
class OtherModule {}

@Module({ imports: [MiddleModule, OtherModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Other).tracer.name);
await app.close();
```

**38.** Що надрукує програма? Порядок створення провайдерів з різних модулів.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Db {
  constructor() {
    console.log("Db");
  }
}
@Module({ providers: [Db], exports: [Db] })
class DbModule {}

@Injectable()
class Users {
  constructor(db: Db) {
    console.log("Users");
  }
}
@Module({ imports: [DbModule], providers: [Users], exports: [Users] })
class UsersModule {}

@Injectable()
class Orders {
  constructor(users: Users, db: Db) {
    console.log("Orders");
  }
}
@Module({ imports: [UsersModule, DbModule], providers: [Orders] })
class OrdersModule {}

@Module({ imports: [OrdersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**39.** Що поверне запит? Модуль експортує контролер.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("x")
class XController {
  @Get()
  x() {
    return "x";
  }
}

@Module({ controllers: [XController], exports: [XController] })
class XModule {}

@Module({ imports: [XModule] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(3000);
```

**40.** Опишіть структуру модулів для інтернет-магазину з користувачами, каталогом, кошиком, замовленнями, оплатою, поштою і базою даних. Які модулі глобальні, хто кого імпортує?

**41.** Що надрукує програма? Модуль не має жодних метаданих, крім імпорту.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Svc {
  ok = true;
}

@Module({ providers: [Svc], exports: [Svc] })
class InnerModule {}

@Module({ imports: [InnerModule] })
class EmptyModule {}

@Injectable()
class User {
  constructor(readonly svc: Svc) {}
}

@Module({ imports: [EmptyModule], providers: [User] })
class AppModule {}

try {
  const app = await NestFactory.createApplicationContext(AppModule);
  console.log(app.get(User).svc.ok);
} catch (e) {
  console.log((e as Error).constructor.name);
}
```

**42.** Що надрукує програма? Модуль імпортує сам себе через `forwardRef`.

```ts
import { forwardRef, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S {
  name = "s";
}

@Module({ imports: [forwardRef(() => SelfModule)], providers: [S], exports: [S] })
class SelfModule {}

@Module({ imports: [SelfModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(S).name);
await app.close();
```

**43.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class A {
  name = "a";
}

@Module({ providers: [A], exports: [A] })
class AModule {}

@Module({ imports: [AModule], providers: [A], exports: [A] })
class BModule {}

@Injectable()
class Consumer {
  constructor(readonly a: A) {}
}

@Module({ imports: [BModule], providers: [Consumer] })
class CModule {}

@Module({ imports: [AModule, CModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Consumer).a === app.select(AModule).get(A, { strict: true }));
console.log(app.get(Consumer).a === app.select(BModule).get(A, { strict: true }));
await app.close();
```

**44.** Чим модуль Nest відрізняється від папки з файлами?

**45.** Що надрукує програма? Фабрика модуля залежить від провайдера імпортованого модуля.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Env {
  get(key: string) {
    return key === "REGION" ? "eu-west-1" : "";
  }
}

@Module({ providers: [Env], exports: [Env] })
class EnvModule {}

@Module({
  imports: [EnvModule],
  providers: [{ provide: "S3_URL", useFactory: (env: Env) => `https://s3.${env.get("REGION")}.amazonaws.com`, inject: [Env] }],
  exports: ["S3_URL"],
})
class StorageModule {}

@Module({ imports: [StorageModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("S3_URL"));
await app.close();
```

**46.** Що поверне запит? Контролер імпортованого модуля використовує провайдер, який його модуль отримав з іншого модуля.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

@Injectable()
class Clock {
  now() {
    return "10:00";
  }
}

@Module({ providers: [Clock], exports: [Clock] })
class ClockModule {}

@Controller("time")
class TimeController {
  constructor(private readonly clock: Clock) {}

  @Get()
  now() {
    return { now: this.clock.now() };
  }
}

@Module({ imports: [ClockModule], controllers: [TimeController] })
class TimeModule {}

@Module({ imports: [TimeModule] })
class AppModule {}
```

```http
GET /time
```

**47.** Напишіть глобальний модуль `SettingsModule` з провайдером `Settings` (поле `locale = "uk-UA"`) і два фіче-модулі `AModule`, `BModule` з сервісами `AService`, `BService`, які впроваджують `Settings`, не імпортуючи `SettingsModule`. Надрукуйте, чи отримали обидва сервіси той самий екземпляр, і значення `locale`.

**48.** Що надрукує програма? Модуль експортує і модуль, і власний провайдер.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Db {
  name = "db";
}
@Module({ providers: [Db], exports: [Db] })
class DbModule {}

@Injectable()
class UsersRepo {
  constructor(readonly db: Db) {}
}

@Module({ imports: [DbModule], providers: [UsersRepo], exports: [UsersRepo, DbModule] })
class PersistenceModule {}

@Injectable()
class Service {
  constructor(readonly repo: UsersRepo, readonly db: Db) {}
}

@Module({ imports: [PersistenceModule], providers: [Service] })
class FeatureModule {}

@Module({ imports: [FeatureModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const service = app.get(Service);
console.log(service.repo.db === service.db, service.db.name);
await app.close();
```

**49.** Коли варто розділити один великий модуль на кілька?

**50.** Що поверне запит? Маршрути двох модулів з однаковим префіксом контролерів.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("api")
class UsersController {
  @Get("users")
  users() {
    return "users";
  }
}
@Module({ controllers: [UsersController] })
class UsersModule {}

@Controller("api")
class OrdersController {
  @Get("orders")
  orders() {
    return "orders";
  }
}
@Module({ controllers: [OrdersController] })
class OrdersModule {}

@Module({ imports: [UsersModule, OrdersModule] })
class AppModule {}
```

```http
GET /api/users
GET /api/orders
```

### Відповіді

1. Результат:

   ```text
   GET /cats
   → 200 ["Tom"]
   ```

2. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the ShelterService (?). Please make sure that the argument CatsService at index [0] is available in the ShelterModule module.`

3. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class CatsService {}
   
   @Module({ providers: [CatsService], exports: [CatsService] })
   class CatsModule {}
   
   @Injectable()
   class ShelterService {
     constructor(readonly cats: CatsService) {}
   }
   
   @Module({ imports: [CatsModule], providers: [ShelterService] })
   class ShelterModule {}
   
   @Module({ imports: [ShelterModule] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(typeof app.get(ShelterService).cats);
   await app.close();
   ```

4. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the SignupService (?). Please make sure that the argument MailService at index [0] is available in the SignupModule module.`. `AppModule` імпортує обидва модулі, але це не робить `MailService` видимим для `SignupModule`. Кожен модуль сам перелічує свої `imports`.

5. `💥 InvalidClassModuleException: "MailService" is decorated with @Injectable() and cannot appear in the "imports" array of a module. Please move "MailService" to the "providers" array of the importing module instead.`

6. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the UsersService (?). Please make sure that the argument Logger at index [0] is available in the UsersModule module.`

7. `▶ logger`

8. Результат:

   ```text
   GET /secret
   → 200 internal
   ```
   `exports` обмежує лише доступ ззовні; усередині модуля доступне все з `providers`.

9. (1) власні `providers` модуля M; (2) експорти модулів, які M прямо імпортує (зокрема реекспортовані ними модулі); (3) експорти глобальних модулів (`@Global()` або `global: true`), імпортованих будь-де в застосунку.

10. `▶ k-123`

11. `💥 UnknownExportException: Nest cannot export a provider/module that is not a part of the currently processed module (ApiModule). Please verify whether the exported Http is available in this particular context.`. Експортувати можна лише власні провайдери або імпортований модуль цілком. Тут треба `exports: [HttpModule]`.

12. `▶ 1`

13. `▶ 3`

14. `▶ next run at 12:00`

15. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Scheduler (?). Please make sure that the argument Clock at index [0] is available in the SchedulerModule module.`. Nest дізнається про модулі лише через граф `imports`; `@Global()` не реєструє модуль автоматично.

16. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Scheduler (?). Please make sure that the argument Clock at index [0] is available in the SchedulerModule module.`

17. Глобальність ховає залежності: з `imports` модуля вже не видно, чим він користується, і будь-який сервіс може випадково почати залежати від будь-якого іншого. Важче тестувати (тестовий модуль мусить знати про всі глобальні модулі), важче виносити фічу в окремий сервіс чи бібліотеку, легше отримати цикли. Тому глобальними роблять лише справді наскрізну інфраструктуру — конфігурацію, логування, підключення до бази.

18. `▶ 1`

19. Результат:

   ```text
   ▶ b b
   ▶ a b
   ```
   Кожен модуль має власний контейнер, тож однаковий рядковий токен у двох модулях — два різні провайдери. Але без `strict: true` метод `get()` шукає по всьому застосунку навіть після `select()`, і повертає провайдер іншого модуля; лише `strict` прив'язує пошук до вибраного модуля.

20. `▶ a`. Конфлікт токенів не дає помилки: Nest бере провайдер з першого імпортованого модуля, де його знайшов. Саме тому для бібліотек краще символи.

21. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class Config {
     env = "prod";
   }
   @Module({ providers: [Config], exports: [Config] })
   class ConfigModule {}
   
   @Injectable()
   class Logger {
     log(msg: string) {
       return `[log] ${msg}`;
     }
   }
   @Module({ providers: [Logger], exports: [Logger] })
   class LoggerModule {}
   
   @Module({ imports: [ConfigModule, LoggerModule], exports: [ConfigModule, LoggerModule] })
   class CoreModule {}
   
   @Injectable()
   class BillingService {
     constructor(private readonly config: Config, private readonly logger: Logger) {}
     run() {
       return this.logger.log(`billing in ${this.config.env}`);
     }
   }
   
   @Module({ imports: [CoreModule], providers: [BillingService] })
   class BillingModule {}
   
   @Module({ imports: [BillingModule] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(BillingService).run());
   await app.close();
   ```

22. Результат:

   ```text
   ▶ A
   ▶ B
   ▶ C
   ```

23. Результат:

   ```text
   ▶ RepoModule constructed
   ▶ Repo init
   ▶ RepoModule init
   ```
   Усередині модуля хуки спершу викликаються для провайдерів, а потім для самого класу модуля.

24. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Service (?). Please make sure that the argument FeatureModule at index [0] is available in the AppModule module.`

25. `▶ FeatureModule mode: strict`

26. Результат:

   ```text
   💥 UndefinedModuleException: Nest cannot create the AModule instance.
      The module at index [0] of the AModule "imports" array is undefined.
   ```
   У момент виконання декоратора `AModule` клас `BModule` ще не існує, тож у `imports` потрапляє `undefined`. Nest повідомляє, що елемент `imports` дорівнює `undefined` (тут `undefined` змодельовано явно, бо в одному ESM-файлі звернення до неоголошеного класу кинуло б `ReferenceError` ще раніше).

27. Результат:

   ```text
   ▶ B init
   ▶ A init
   ▶ started
   ```
   `forwardRef` відкладає обчислення класу до моменту, коли обидва вже оголошені. Порядок хуків у циклі визначає контейнер, тому покладатися на нього не варто.

28. Результат:

   ```text
   GET /main
   → 200 main
   GET /orphan
   → 404 {"message":"Cannot GET /orphan","error":"Not Found","statusCode":404}
   ```
   Модуль, якого немає в графі `imports` від кореня, для Nest не існує: його контролери не реєструються.

29. Результат:

   ```text
   GET /twice
   → 200 {"n":1,"created":2}
   ```
   Кожен модуль створює свій екземпляр контролера і реєструє маршрут; обидва маршрути однакові, і відповідає перший зареєстрований.

30. Результат:

   ```text
   ▶ Shared
   ▶ Left
   ▶ Right
   ▶ App
   ```
   Спільний модуль ініціалізовано один раз і першим; корінь — останнім.

31. Barrel-файли легко створюють приховані циклічні імпорти: `cats.controller.ts` імпортує з `./index.ts`, а той — з `cats.controller.ts`. У циклі один з класів на момент виконання декоратора ще не ініціалізований: в ESM це `ReferenceError`, у CommonJS — `undefined` у метаданих, і Nest не може визначити залежність. Тому класи модулів і провайдерів імпортують з конкретних файлів.

32. Результат:

   ```text
   ▶ internal
   ▶ internal
   ▶ UnknownElementException
   ```
   `app.get()` за замовчуванням ігнорує інкапсуляцію — зручно в скриптах і тестах. `strict: true` перевіряє, чи провайдер справді належить вибраному модулю.

33. Результат:

   ```text
   GET /version
   → 200 2.0
   ```

34. `UsersModule` реєструє `UsersService` і `UsersRepository` у `providers`, але експортує лише `UsersService` (з методом на кшталт `exists(id)`). `OrdersModule` імпортує `UsersModule` і впроваджує `UsersService`. Репозиторій лишається деталлю реалізації модуля користувачів, і правила доступу до даних користувачів зосереджені в одному сервісі.

35. `▶ cache`. Реекспорт може бути багаторівневим: `CoreModule` → `InfraModule` → `CacheModule`.

36. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";
   
   @Injectable()
   class ProductsService {
     price(id: string) {
       return id === "p1" ? 10 : 0;
     }
   }
   
   @Module({ providers: [ProductsService], exports: [ProductsService] })
   class ProductsModule {}
   
   @Controller("cart")
   class CartController {
     constructor(private readonly products: ProductsService) {}
   
     @Get("total")
     total(@Query("ids") ids = "") {
       const total = ids.split(",").filter(Boolean).reduce((sum, id) => sum + this.products.price(id), 0);
       return { total };
     }
   }
   
   @Module({ imports: [ProductsModule], controllers: [CartController] })
   class CartModule {}
   
   @Module({ imports: [CartModule] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /cart/total?ids=p1,p1,p2
   → 200 {"total":20}
   GET /cart/total
   → 200 {"total":0}
   ```

37. `▶ tracer`. Неважливо, де саме імпортовано глобальний модуль: щойно він потрапив у граф, його експорти видно всім. Але таке розміщення збиває з пантелику — глобальні модулі імпортують у корені.

38. Результат:

   ```text
   ▶ Db
   ▶ Users
   ▶ Orders
   ```

39. `💥 UnknownExportException: Nest cannot export a provider/module that is not a part of the currently processed module (XModule). Please verify whether the exported XController is available in this particular context.`. Експортувати можна лише провайдери і модулі; контролер не є провайдером.

40. Інфраструктура: `ConfigModule` (глобальний), `DatabaseModule` (глобальний або імпортований у фіче-модулі), `MailModule`. Фіче-модулі: `UsersModule` (експортує `UsersService`), `CatalogModule` (експортує `ProductsService`), `CartModule` (імпортує `CatalogModule`), `OrdersModule` (імпортує `CartModule`, `UsersModule`, `PaymentsModule`, `MailModule`), `PaymentsModule` (інтеграція з платіжною системою, експортує `PaymentsService`). `AppModule` імпортує інфраструктуру і фіче-модулі. Залежності спрямовані в один бік (від замовлень до каталогу), без циклів; реакції на події (лист після оплати) краще робити подіями, а не прямими імпортами у зворотному напрямку.

41. `▶ UnknownDependenciesException`. `EmptyModule` імпортує `InnerModule`, але не реекспортує — для `AppModule` `Svc` недоступний.

42. `▶ s`. Самоімпорт безглуздий, але не шкодить: модуль-одинак уже є в графі.

43. Результат:

   ```text
   ▶ false
   ▶ true
   ```
   `BModule` має власний `A` у `providers` — він «перекриває» імпортований. `CModule` отримує екземпляр `BModule`, а не `AModule`.

44. Папка — лише організація файлів, вона ніяк не впливає на виконання: будь-який файл може імпортувати будь-який клас. Модуль — сутність під час виконання: власний контейнер провайдерів, межа видимості (`exports`), одиниця ініціалізації і хуків. Клас, який фізично лежить у папці `users/`, але не зареєстрований у `UsersModule`, для Nest до цього модуля не належить. Зазвичай одна папка відповідає одному модулю, але це конвенція.

45. `▶ https://s3.eu-west-1.amazonaws.com`. `inject` фабрики підкоряється тим самим правилам видимості, що й конструктор: `Env` доступний, бо `StorageModule` імпортує `EnvModule`.

46. Результат:

   ```text
   GET /time
   → 200 {"now":"10:00"}
   ```

47. Один з розв'язків:

   ```ts
   import { Global, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class Settings {
     locale = "uk-UA";
   }
   
   @Global()
   @Module({ providers: [Settings], exports: [Settings] })
   class SettingsModule {}
   
   @Injectable()
   class AService {
     constructor(readonly settings: Settings) {}
   }
   @Module({ providers: [AService] })
   class AModule {}
   
   @Injectable()
   class BService {
     constructor(readonly settings: Settings) {}
   }
   @Module({ providers: [BService] })
   class BModule {}
   
   @Module({ imports: [SettingsModule, AModule, BModule] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(AService).settings === app.get(BService).settings, app.get(AService).settings.locale);
   await app.close();
   ```

48. `▶ true db`

49. Коли в модулі співіснують кілька предметних областей з різними причинами змінюватися (наприклад, профіль користувача і білінг), коли частину модуля хочуть використовувати інші модулі без решти, коли модуль має багато залежностей, потрібних лише частині його класів, або коли тести модуля вимагають піднімати зайву інфраструктуру. Ознака — `exports` модуля розростається, а різні споживачі використовують різні, не пов'язані між собою частини.

50. Результат:

   ```text
   GET /api/users
   → 200 users
   GET /api/orders
   → 200 orders
   ```
   Модулі не створюють власних префіксів шляхів: маршрути всіх модулів потрапляють в одну таблицю. Префікс за модулем дає `RouterModule` ([09.3-http-features.md](09.3-http-features.md)).
