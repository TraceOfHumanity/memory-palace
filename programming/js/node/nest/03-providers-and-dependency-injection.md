# NestJS: провайдери і впровадження залежностей

**Провайдер** — будь-яке значення, яке Nest вміє створити і передати іншим: сервіс, репозиторій, фабрика, клієнт бази даних, об'єкт конфігурації, навіть число чи функція. **Впровадження залежностей** (dependency injection, DI) означає, що клас не створює свої залежності сам (`new MailService()`), а оголошує їх — і отримує готовими. Створює і зв'язує об'єкти **IoC-контейнер** (inversion of control — «інверсія керування»: не клас керує своїми залежностями, а фреймворк).

Ця нотатка — серце Nest. Модулі, guards, interceptors, pipes, репозиторії баз даних, конфігурація — усе це провайдери, і все отримується через той самий механізм.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [01-overview.md](01-overview.md), [04-modules.md](04-modules.md), [05.1-dynamic-modules.md](05.1-dynamic-modules.md), [05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md), [13-testing.md](13-testing.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток під час запуску, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Більшість прикладів створює контекст застосунку без HTTP (`NestFactory.createApplicationContext`) — DI в ньому той самий.

---

## 1. Навіщо DI

Без DI клас сам вирішує, яку реалізацію залежності взяти:

```ts
class OrdersService {
  private mail = new SmtpMailService("smtp.example.com", 587);
}
```

Наслідки: `OrdersService` знає про SMTP, хост і порт; у тесті не можна підставити фальшивий поштовий сервіс; кожен клас, що створює `SmtpMailService`, має свою копію з'єднання. З DI клас лише **оголошує**, що йому потрібно:

```ts
@Injectable()
class OrdersService {
  constructor(private readonly mail: MailService) {}
}
```

А **хто** саме буде `MailService` (SMTP, тестова заглушка, хмарний сервіс) і **скільки** екземплярів створити — вирішує конфігурація модуля. Клас стає простішим, тестованим і незалежним від деталей.

## 2. Сервіс і його реєстрація

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class PricesService {
  private prices = new Map([["apple", 3], ["pear", 5]]);

  priceOf(item: string) {
    return this.prices.get(item) ?? 0;
  }
}

@Injectable()
class CartService {
  constructor(private readonly prices: PricesService) {}

  total(items: string[]) {
    return items.reduce((sum, item) => sum + this.prices.priceOf(item), 0);
  }
}

@Module({ providers: [CartService, PricesService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(CartService).total(["apple", "pear", "apple"]));
await app.close();
```

```text
▶ 11
```

Три кроки:

1. `@Injectable()` позначає клас як провайдер і змушує TypeScript записати типи параметрів конструктора (`design:paramtypes`).
2. Конструктор оголошує залежність: `private readonly prices: PricesService`. Скорочення TypeScript (parameter property) одразу створює поле `this.prices`.
3. Клас реєструється в `providers` модуля. Запис `providers: [CartService]` — скорочення від `{ provide: CartService, useClass: CartService }`: «за **токеном** `CartService` створюй екземпляр класу `CartService`».

## 3. Як контейнер будує граф

Під час запуску Nest для кожного провайдера:

1. читає токени залежностей (з `design:paramtypes` або з `@Inject()`);
2. знаходить для кожного токена провайдер — у тому самому модулі або в експортах імпортованих модулів ([04-modules.md](04-modules.md));
3. рекурсивно створює залежності, потім сам клас;
4. запам'ятовує екземпляр — наступні запити того самого токена отримують його ж.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class DbService {
  readonly id = ++created;
  constructor() {
    console.log("DbService constructed");
  }
}

@Injectable()
class UsersRepo {
  constructor(readonly db: DbService) {
    console.log("UsersRepo constructed");
  }
}

@Injectable()
class OrdersRepo {
  constructor(readonly db: DbService) {
    console.log("OrdersRepo constructed");
  }
}

@Module({ providers: [OrdersRepo, UsersRepo, DbService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(UsersRepo).db === app.get(OrdersRepo).db, "instances of DbService:", created);
await app.close();
```

```text
▶ DbService constructed
▶ OrdersRepo constructed
▶ UsersRepo constructed
▶ true instances of DbService: 1
```

`DbService` створено один раз і передано обом репозиторіям: так спільно використовують пул з'єднань, кеш, клієнт API. Порядок у масиві `providers` значення не має. Усі одинаки створюються **жадібно** під час запуску, навіть якщо їх ніхто не просить: помилки конфігурації видно одразу, а не на першому запиті.

Одинак — поведінка за замовчуванням (`Scope.DEFAULT`). Інші області — `REQUEST` (екземпляр на кожен запит) і `TRANSIENT` (новий для кожного споживача) — у [05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md).

## 4. Токени

**Токен** — ключ, за яким контейнер шукає провайдер. Токеном може бути:

| Токен | Приклад | Як впровадити |
|---|---|---|
| клас | `CartService` | просто тип параметра |
| абстрактний клас | `abstract class Clock` | просто тип параметра |
| рядок | `"API_URL"` | `@Inject("API_URL")` |
| символ | `Symbol("CACHE")` | `@Inject(CACHE)` |

Тип параметра в TypeScript лише описує значення; токен для рядків і символів задає `@Inject()`.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const API_URL = "API_URL";
const RETRIES = Symbol("RETRIES");

@Injectable()
class HttpClient {
  constructor(@Inject(API_URL) private readonly baseUrl: string, @Inject(RETRIES) private readonly retries: number) {}

  describe() {
    return `${this.baseUrl} with ${this.retries} retries`;
  }
}

@Module({
  providers: [HttpClient, { provide: API_URL, useValue: "https://api.example.com" }, { provide: RETRIES, useValue: 3 }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(HttpClient).describe());
console.log(app.get(API_URL), app.get(RETRIES));
await app.close();
```

```text
▶ https://api.example.com with 3 retries
▶ https://api.example.com 3
```

Рядкові токени зручні, але два модулі можуть випадково обрати той самий рядок. `Symbol` унікальний за визначенням — для бібліотек і великих проєктів кращий вибір. Токени тримають у константах (`tokens.ts`), а не пишуть рядок у кожному `@Inject`.

### Інтерфейс як залежність

Інтерфейси зникають після компіляції, тому інтерфейс **не може** бути токеном. Два способи:

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface Notifier {
  notify(text: string): string;
}
const NOTIFIER = Symbol("NOTIFIER");

abstract class Clock {
  abstract now(): string;
}

@Injectable()
class EmailNotifier implements Notifier {
  notify(text: string) {
    return `email: ${text}`;
  }
}

@Injectable()
class FixedClock extends Clock {
  now() {
    return "2026-12-05T10:00:00Z";
  }
}

@Injectable()
class ReminderService {
  constructor(@Inject(NOTIFIER) private readonly notifier: Notifier, private readonly clock: Clock) {}

  remind() {
    return this.notifier.notify(`time is ${this.clock.now()}`);
  }
}

@Module({
  providers: [ReminderService, { provide: NOTIFIER, useClass: EmailNotifier }, { provide: Clock, useClass: FixedClock }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(ReminderService).remind());
await app.close();
```

```text
▶ email: time is 2026-12-05T10:00:00Z
```

- **інтерфейс + символ**: тип описує контракт, `@Inject(NOTIFIER)` — токен;
- **абстрактний клас**: він існує під час виконання, тож є і контрактом, і токеном; `@Inject` не потрібен.

## 5. Користувацькі провайдери

Повна форма провайдера — об'єкт `{ provide: токен, use…: … }`.

### `useValue` — готове значення

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const CONFIG = Symbol("CONFIG");
const config = { currency: "EUR", vat: 0.2 };

@Injectable()
class InvoiceService {
  constructor(@Inject(CONFIG) private readonly cfg: typeof config) {}

  gross(net: number) {
    return `${(net * (1 + this.cfg.vat)).toFixed(2)} ${this.cfg.currency}`;
  }
}

@Module({ providers: [InvoiceService, { provide: CONFIG, useValue: config }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(InvoiceService).gross(100));
console.log(app.get(CONFIG) === config);
await app.close();
```

```text
▶ 120.00 EUR
▶ true
```

Значення передається **як є**, без копіювання — це той самий об'єкт. Застосування: константи, конфігурація, готові клієнти бібліотек, і найчастіше — **заглушки в тестах**: `{ provide: MailService, useValue: { send: vi.fn() } }`.

### `useClass` — інший клас за тим самим токеном

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class Storage {
  abstract save(name: string): string;
}

@Injectable()
class S3Storage extends Storage {
  save(name: string) {
    return `s3://bucket/${name}`;
  }
}

@Injectable()
class DiskStorage extends Storage {
  save(name: string) {
    return `/tmp/${name}`;
  }
}

@Injectable()
class UploadService {
  constructor(private readonly storage: Storage) {}

  upload(name: string) {
    return this.storage.save(name);
  }
}

for (const env of ["production", "development"]) {
  @Module({
    providers: [UploadService, { provide: Storage, useClass: env === "production" ? S3Storage : DiskStorage }],
  })
  class AppModule {}

  const app = await NestFactory.createApplicationContext(AppModule);
  console.log(env, app.get(UploadService).upload("a.png"));
  await app.close();
}
```

```text
▶ production s3://bucket/a.png
▶ development /tmp/a.png
```

`UploadService` не змінюється — змінюється лише рядок реєстрації. Клас із `useClass` Nest створює сам і впроваджує йому залежності, як звичайному провайдеру.

### `useFactory` — значення, обчислене функцією

Фабрика потрібна, коли значення треба **обчислити**, особливо з інших провайдерів. Масив `inject` перелічує токени, які Nest передасть аргументами фабрики — у тому самому порядку:

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class ConfigService {
  get(key: string) {
    return ({ DB_HOST: "db.local", DB_PORT: "5432" } as Record<string, string>)[key];
  }
}

const DB_URL = Symbol("DB_URL");
const POOL = Symbol("POOL");

@Module({
  providers: [
    ConfigService,
    {
      provide: DB_URL,
      useFactory: (config: ConfigService) => `postgres://${config.get("DB_HOST")}:${config.get("DB_PORT")}`,
      inject: [ConfigService],
    },
    {
      provide: POOL,
      useFactory: async (url: string, size?: number) => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        console.log("pool connected");
        return { url, size: size ?? 10 };
      },
      inject: [DB_URL, { token: "POOL_SIZE", optional: true }],
    },
  ],
})
class AppModule {}

console.log("starting");
const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(POOL));
await app.close();
```

```text
▶ starting
▶ pool connected
▶ { url: 'postgres://db.local:5432', size: 10 }
```

- Фабрика може бути `async`: Nest **дочекається** Promise до того, як створювати тих, хто від неї залежить. Так застосунок не почне приймати запити, доки не підключиться до бази.
- `{ token, optional: true }` в `inject` — необов'язкова залежність: якщо такого провайдера немає, аргумент — `undefined`.
- Фабрика викликається один раз (провайдер — одинак).

### `useExisting` — псевдонім

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class LoggerService {
  readonly id = Math.random();
}

@Module({
  providers: [LoggerService, { provide: "LegacyLogger", useExisting: LoggerService }, { provide: "CopyLogger", useClass: LoggerService }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const main = app.get(LoggerService);
console.log("alias is same:", app.get("LegacyLogger") === main);
console.log("useClass is same:", app.get("CopyLogger") === main);
await app.close();
```

```text
▶ alias is same: true
▶ useClass is same: false
```

`useExisting` — друге ім'я для **того самого** екземпляра. `useClass` з тим самим класом створює **ще один** екземпляр. Псевдоніми потрібні при перейменуванні токенів і щоб один клас реалізовував кілька «інтерфейсних» токенів.

| Форма | Що дає | Типове застосування |
|---|---|---|
| `Cls` | екземпляр `Cls` | звичайні сервіси |
| `{ provide, useClass }` | екземпляр іншого класу | реалізація за середовищем, абстрактний токен |
| `{ provide, useValue }` | готове значення | константи, конфігурація, заглушки в тестах |
| `{ provide, useFactory, inject }` | результат функції (можна `async`) | з'єднання, клієнти, значення з конфігурації |
| `{ provide, useExisting }` | інший токен, той самий екземпляр | псевдоніми |

## 6. Необов'язкові залежності: `@Optional()`

```ts
import { Inject, Injectable, Module, Optional } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface RetryOptions {
  attempts: number;
}

@Injectable()
class HttpService {
  private readonly options: RetryOptions;

  constructor(@Optional() @Inject("RETRY_OPTIONS") options?: RetryOptions) {
    this.options = { attempts: 1, ...options };
  }

  attempts() {
    return this.options.attempts;
  }
}

for (const providers of [[HttpService], [HttpService, { provide: "RETRY_OPTIONS", useValue: { attempts: 5 } }]]) {
  @Module({ providers })
  class AppModule {}

  const app = await NestFactory.createApplicationContext(AppModule);
  console.log(app.get(HttpService).attempts());
  await app.close();
}
```

```text
▶ 1
▶ 5
```

Без `@Optional()` відсутній провайдер — помилка запуску; з ним — `undefined`, а значення за замовчуванням клас підставляє сам.

З v12 позначки `@Optional()` читаються з класу, який **оголошує** конструктор: підклас із власним конструктором має повторити `@Optional()`, інакше отримає помилку замість `undefined`.

## 7. Впровадження у властивість

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class AuditLog {
  record(action: string) {
    return `audit: ${action}`;
  }
}

abstract class BaseService {
  @Inject(AuditLog)
  protected readonly audit: AuditLog;
}

@Injectable()
class PaymentsService extends BaseService {
  pay() {
    return this.audit.record("pay");
  }
}

@Module({ providers: [AuditLog, PaymentsService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(PaymentsService).pay());
await app.close();
```

```text
▶ audit: pay
```

Корисно в базових класах: нащадкам не треба передавати залежність у `super(...)`. Ціна — залежність не видно в конструкторі, і поле **недоступне в самому конструкторі** (Nest заповнює його після `new`). Якщо клас ні від чого не успадковується — використовуйте конструктор.

## 8. Будь-яке значення — провайдер

Провайдером може бути що завгодно, не лише клас:

```ts
import { Controller, Get, Inject, Module } from "@nestjs/common";

const NOW = "NOW";
const FEATURES = "FEATURES";

@Controller("info")
class InfoController {
  constructor(@Inject(NOW) private readonly now: () => Date, @Inject(FEATURES) private readonly features: string[]) {}

  @Get()
  info() {
    return { year: this.now().getUTCFullYear(), features: this.features };
  }
}

@Module({
  controllers: [InfoController],
  providers: [
    { provide: NOW, useValue: () => new Date(Date.UTC(2030, 0, 1)) },
    { provide: FEATURES, useFactory: () => ["search", "export"] },
  ],
})
class AppModule {}
```

```text
GET /info
→ 200 {"year":2030,"features":["search","export"]}
```

Впроваджена функція `now` — класичний прийом, щоб у тестах «заморозити» час.

## 9. Циклічні залежності

Якщо `A` залежить від `B`, а `B` — від `A`, контейнер не може створити жоден першим:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class UsersService {
  constructor(private readonly orders: OrdersService) {}
}

@Injectable()
class OrdersService {
  constructor(private readonly users: UsersService) {}
}

@Module({ providers: [UsersService, OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
```

```text
💥 ReferenceError: Cannot access 'OrdersService' before initialization
```

Застосунок навіть не дійшов до Nest. Декоратор записує метадані `design:paramtypes` у момент оголошення класу `UsersService`, а в них — посилання на `OrdersService`, який ще не оголошено. В ESM класи, як і `let`, до оголошення перебувають у «тимчасовій мертвій зоні», і звернення до них кидає `ReferenceError`. Те саме стається між **файлами** з циклічними імпортами: `users.service.ts` імпортує `orders.service.ts`, а той — `users.service.ts`.

Розв'язання складається з двох частин:

1. **Не дати TypeScript записати клас у метадані.** Для цього тип параметра загортають у псевдонім `type Ref<T> = T`: для такого типу компілятор записує `Object` і не звертається до класу. Той самий прийом використовують ORM (`Relation<T>` у TypeORM, `Rel<T>` у MikroORM).
2. **Сказати Nest токен «пізніше»**: `@Inject(forwardRef(() => OrdersService))`. Функція виконається, коли обидва класи вже існують, а Nest створить один з об'єктів через проміжну заглушку.

```ts
import { forwardRef, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

type Ref<T> = T;

@Injectable()
class UsersService {
  constructor(@Inject(forwardRef(() => OrdersService)) private readonly orders: Ref<OrdersService>) {}
  name() {
    return "users";
  }
  peer() {
    return this.orders.name();
  }
}

@Injectable()
class OrdersService {
  constructor(@Inject(forwardRef(() => UsersService)) private readonly users: Ref<UsersService>) {}
  name() {
    return "orders";
  }
  peer() {
    return this.users.name();
  }
}

@Module({ providers: [UsersService, OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(UsersService).peer(), app.get(OrdersService).peer());
await app.close();
```

```text
▶ orders users
```

Важливо: у конструкторі ще не можна користуватися циклічною залежністю (порядок створення не визначено) — лише в методах. Крім того, клас із `forwardRef`-залежністю Nest підміняє заздалегідь створеною заглушкою, на яку копіює поля: такий клас не може мати `#private`-полів, а `this`, захоплений у конструкторі (таймер, слухач події), вказує не на той об'єкт. Але `forwardRef` — пластир. Цикл зазвичай означає, що два сервіси мають спільну відповідальність, яку варто винести в третій, або що один має повідомляти інший подією ([12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md)). Цикли між **модулями** розв'язують так само: `imports: [forwardRef(() => UsersModule)]` ([04-modules.md](04-modules.md)).

## 10. Дістати провайдер вручну

Зазвичай провайдер отримують через конструктор. Поза класами (у `main.ts`, скриптах, тестах) — через `app.get()`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class SeedService {
  run() {
    return "seeded 3 users";
  }
}

@Module({ providers: [SeedService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(SeedService).run());
try {
  app.get("UNKNOWN");
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

```text
▶ seeded 3 users
▶ UnknownElementException
```

Якщо токена немає, `get()` кидає `UnknownElementException`; `{ strict: false }` (типово) лише дозволяє шукати в усіх модулях, а не повертає `undefined`. Всередині класів для динамічного пошуку використовують `ModuleRef` ([05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md)).

## 11. DI вручну і в Nest

Усе, що робить контейнер, можна зробити руками — це допомагає побачити, що Nest не магія:

```ts
class Db {
  query() {
    return ["ann"];
  }
}

class UsersRepo {
  constructor(private readonly db: Db) {}
  all() {
    return this.db.query();
  }
}

class UsersService {
  constructor(private readonly repo: UsersRepo) {}
  names() {
    return this.repo.all().map((n) => n.toUpperCase());
  }
}

const db = new Db();
const service = new UsersService(new UsersRepo(db));
console.log(service.names());
```

```text
▶ [ 'ANN' ]
```

Це «ручний DI» (composition root): усі `new` в одному місці. Він ідеально працює на трьох класах, але на сотні класів треба вручну стежити за порядком, одинаками, підміною для тестів і середовищ. Контейнер Nest робить це з метаданих.

---

## Кілька способів зрозуміти

Ключовий приклад — `UploadService` залежить від абстрактного `Storage`, а модуль реєструє `{ provide: Storage, useClass: S3Storage }`.

**1. Як розетка і вилка.** Конструктор `UploadService` — розетка певної форми (`Storage`). Модуль вирішує, яку вилку вставити: S3, диск чи тестову заглушку. Розетці байдуже, що за вилка, аби підходила за формою.

**2. Як словник.** Контейнер модуля — це `Map<токен, рецепт>`: `Storage → new S3Storage()`, `UploadService → new UploadService(get(Storage))`. Запуск — обхід словника з запам'ятовуванням результатів. `useValue`, `useClass`, `useFactory`, `useExisting` — чотири види рецептів.

**3. Через питання «хто вирішує».** Без DI `UploadService` сам вирішує, що створити, — і відповідальність за інфраструктуру розмазана по коду. З DI вирішує одне місце — модуль. Тому зміна сховища — це одна зміна в реєстрації, а не пошук `new S3Storage()` по всьому проєкту.

**4. Через тест.** Перевірка, чи DI зроблено правильно: чи можна протестувати `UploadService`, підставивши `{ provide: Storage, useValue: { save: () => "fake" } }`, не змінивши жодного рядка класу? Якщо клас десь робить `new S3Storage()`, відповідь «ні».

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| Провайдер не в `providers` і не імпортований | `UnknownDependenciesException` при запуску | зареєструвати або імпортувати модуль з `exports` |
| Інтерфейс як тип залежності без `@Inject` | у метаданих `Object`, Nest не знає токена | символ + `@Inject` або абстрактний клас |
| Рядок-токен з помилкою в одному місці | `UnknownDependenciesException` | токени в константах |
| Однаковий рядок-токен у різних модулях | один провайдер «перекриває» інший | `Symbol` |
| `useClass: X` замість `useExisting: X` для псевдоніма | два різні екземпляри, розсинхронізований стан | `useExisting` |
| Стан користувача в полі одинака | дані «протікають» між запитами | локальні змінні або `Scope.REQUEST` |
| Використання впровадженої властивості в конструкторі | `undefined` | constructor injection або `onModuleInit` |
| Цикл між сервісами | `undefined` у метаданих / помилка запуску | перепроєктувати; `forwardRef` як крайній засіб |
| `new Service()` всередині іншого сервісу | обхід контейнера, неможлива підміна | впровадити через конструктор |
| Повільна `async`-фабрика | застосунок довго стартує | це очікувано; обмежити тайм-аутом підключення |

## Шпаргалка

```ts
@Injectable()
export class CatsService {
  constructor(
    private readonly repo: CatsRepository,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(CACHE) private readonly cache?: Cache,
    @Inject(forwardRef(() => DogsService)) private readonly dogs: DogsService,
  ) {}
}

export const CONFIG = Symbol("CONFIG");

@Module({
  providers: [
    CatsService,
    { provide: CONFIG, useValue: { pageSize: 20 } },
    { provide: Storage, useClass: process.env.NODE_ENV === "production" ? S3Storage : DiskStorage },
    { provide: DB, useFactory: async (cfg: ConfigService) => connect(cfg.get("DB_URL")), inject: [ConfigService] },
    { provide: "OldName", useExisting: CatsService },
  ],
})
export class CatsModule {}
```

## Задачі для закріплення

### Рівень 1. Основи DI

**1.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class TaxService {
  rate = 0.1;
}

@Injectable()
class CheckoutService {
  constructor(private readonly tax: TaxService) {}
  total(net: number) {
    return net * (1 + this.tax.rate);
  }
}

@Module({ providers: [CheckoutService, TaxService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(CheckoutService).total(200));
await app.close();
```

**2.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class CounterService {
  count = 0;
}

@Injectable()
class A {
  constructor(readonly counter: CounterService) {
    counter.count++;
  }
}

@Injectable()
class B {
  constructor(readonly counter: CounterService) {
    counter.count++;
  }
}

@Module({ providers: [A, B, CounterService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(CounterService).count);
await app.close();
```

**3.** Що надрукує програма? Ніхто не просить `LazyService`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class LazyService {
  constructor() {
    console.log("LazyService created");
  }
}

@Module({ providers: [LazyService] })
class AppModule {}

console.log("before");
const app = await NestFactory.createApplicationContext(AppModule);
console.log("after");
await app.close();
```

**4.** Що станеться при запуску?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Mailer {}

@Injectable()
class SignupService {
  constructor(private readonly mailer: Mailer) {}
}

@Module({ providers: [SignupService] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**5.** Чим запис `providers: [CatsService]` відрізняється від `providers: [{ provide: CatsService, useClass: CatsService }]`?

**6.** Чому DI полегшує тестування? Поясніть на прикладі сервісу, що надсилає листи.

**7.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Engine {
  constructor() {
    console.log("Engine");
  }
}

@Injectable()
class Wheels {
  constructor() {
    console.log("Wheels");
  }
}

@Injectable()
class Car {
  constructor(engine: Engine, wheels: Wheels) {
    console.log("Car");
  }
}

@Module({ providers: [Car, Wheels, Engine] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**8.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Settings {
  theme = "light";
}

@Injectable()
class Ui {
  constructor(readonly settings: Settings) {}
}

@Module({ providers: [Settings, Ui] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(Settings).theme = "dark";
console.log(app.get(Ui).settings.theme);
await app.close();
```

**9.** Напишіть модуль із сервісом `SlugService` (метод `slug("Hello World!")` повертає `"hello-world"`) і сервісом `ArticlesService`, що отримує `SlugService` через конструктор і має метод `create(title)`, який повертає `{ title, slug }`. Надрукуйте `create("Nest DI Basics")`.

**10.** Що надрукує програма? Параметр конструктора не має `private`/`readonly`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Dep {
  value = 42;
}

@Injectable()
class Consumer {
  constructor(dep: Dep) {}

  read() {
    return (this as any).dep;
  }
}

@Module({ providers: [Consumer, Dep] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Consumer).read());
await app.close();
```

### Рівень 2. Токени і користувацькі провайдери

**11.** Що надрукує програма?

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Greeter {
  constructor(@Inject("GREETING") private readonly greeting: string) {}
  greet(name: string) {
    return `${this.greeting}, ${name}`;
  }
}

@Module({ providers: [Greeter, { provide: "GREETING", useValue: "Hi" }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Greeter).greet("Ann"));
await app.close();
```

**12.** Що станеться? Токен-рядок у `@Inject` написано з іншим регістром.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Greeter {
  constructor(@Inject("greeting") private readonly greeting: string) {}
}

@Module({ providers: [Greeter, { provide: "GREETING", useValue: "Hi" }] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**13.** Що надрукує програма? Два символи з однаковим описом.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const A = Symbol("TOKEN");
const B = Symbol("TOKEN");

@Module({ providers: [{ provide: A, useValue: "a" }, { provide: B, useValue: "b" }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(A), app.get(B));
await app.close();
```

**14.** Що надрукує програма? Два провайдери з тим самим рядковим токеном.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "TOKEN", useValue: "first" }, { provide: "TOKEN", useValue: "second" }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("TOKEN"));
await app.close();
```

**15.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const settings = { level: 1 };

@Module({ providers: [{ provide: "SETTINGS", useValue: settings }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
settings.level = 2;
console.log(app.get("SETTINGS").level, app.get("SETTINGS") === settings);
await app.close();
```

**16.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class PaymentGateway {
  abstract charge(amount: number): string;
}

@Injectable()
class StripeGateway extends PaymentGateway {
  charge(amount: number) {
    return `stripe charged ${amount}`;
  }
}

@Injectable()
class FakeGateway extends PaymentGateway {
  charge(amount: number) {
    return `fake charged ${amount}`;
  }
}

@Injectable()
class BillingService {
  constructor(private readonly gateway: PaymentGateway) {}
  bill() {
    return this.gateway.charge(10);
  }
}

@Module({ providers: [BillingService, { provide: PaymentGateway, useClass: FakeGateway }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(BillingService).bill());
await app.close();
```

**17.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let calls = 0;

@Module({
  providers: [
    {
      provide: "ID",
      useFactory: () => ++calls,
    },
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("ID"), app.get("ID"), calls);
await app.close();
```

**18.** Що надрукує програма? Порядок у `inject` важливий.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    { provide: "HOST", useValue: "localhost" },
    { provide: "PORT", useValue: 8080 },
    {
      provide: "URL",
      useFactory: (port: number, host: string) => `http://${host}:${port}`,
      inject: ["HOST", "PORT"],
    },
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("URL"));
await app.close();
```

**19.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    {
      provide: "CONNECTION",
      useFactory: async () => {
        console.log("connecting...");
        await new Promise((resolve) => setTimeout(resolve, 20));
        console.log("connected");
        return { ready: true };
      },
    },
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("app ready", app.get("CONNECTION"));
await app.close();
```

**20.** Що станеться, якщо асинхронна фабрика відхилить Promise?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    {
      provide: "CONNECTION",
      useFactory: async () => {
        throw new Error("ECONNREFUSED db:5432");
      },
    },
  ],
})
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**21.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Cache {
  store = new Map<string, string>();
}

@Module({
  providers: [Cache, { provide: "SessionCache", useExisting: Cache }, { provide: "OtherCache", useClass: Cache }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(Cache).store.set("k", "v");
console.log(app.get("SessionCache").store.get("k"), app.get("OtherCache").store.get("k"));
await app.close();
```

**22.** Що надрукує програма? Фабрика з необов'язковою залежністю.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    {
      provide: "TIMEOUT",
      useFactory: (override?: number) => override ?? 5000,
      inject: [{ token: "TIMEOUT_OVERRIDE", optional: true }],
    },
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("TIMEOUT"));
await app.close();
```

**23.** Напишіть модуль, у якому токен `CLOCK` (символ) надає функцію `() => Date`, а `TokenService` з методом `expiresAt(seconds)` повертає ISO-рядок часу `now + seconds`. Зареєструйте `CLOCK` так, щоб він завжди повертав `2026-01-01T00:00:00Z`, і надрукуйте `expiresAt(90)`.

**24.** Напишіть фабричний провайдер `DB_OPTIONS`, що залежить від класу `EnvService` (метод `get(key)` повертає значення з об'єкта `{ DB_HOST: "db", DB_POOL: "4" }`) і повертає `{ host: "db", pool: 4 }` (число). Надрукуйте значення провайдера.

**25.** Що таке інверсія керування (IoC) і як вона пов'язана з DI в Nest?

**26.** Що поверне запит? Символ-токен впроваджено в контролер.

```ts
import { Controller, Get, Inject, Module } from "@nestjs/common";

const VERSION = Symbol("VERSION");

@Controller("version")
class VersionController {
  constructor(@Inject(VERSION) private readonly version: string) {}

  @Get()
  get() {
    return { version: this.version };
  }
}

@Module({ controllers: [VersionController], providers: [{ provide: VERSION, useValue: "1.4.2" }] })
class AppModule {}
```

```http
GET /version
```

### Рівень 3. Метадані, `@Optional`, властивості

**27.** Що станеться? Залежність описано інтерфейсом без `@Inject`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface Repo {
  find(): string[];
}

@Injectable()
class ListService {
  constructor(private readonly repo: Repo) {}
}

@Module({ providers: [ListService, { provide: "Repo", useValue: { find: () => [] } }] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**28.** Що надрукує програма?

```ts
import { Inject, Injectable, Module, Optional } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Reporter {
  constructor(@Optional() @Inject("SENTRY") private readonly sentry?: { capture(e: string): void }) {}

  report(error: string) {
    if (!this.sentry) return `local log: ${error}`;
    this.sentry.capture(error);
    return "sent";
  }
}

@Module({ providers: [Reporter] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Reporter).report("boom"));
await app.close();
```

**29.** Що надрукує програма? `@Optional()` на класовій залежності, яку зареєстровано.

```ts
import { Injectable, Module, Optional } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Metrics {
  name = "metrics";
}

@Injectable()
class Worker {
  constructor(@Optional() readonly metrics?: Metrics) {}
}

@Module({ providers: [Worker, Metrics] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Worker).metrics?.name ?? "none");
await app.close();
```

**30.** Що надрукує програма? Впроваджена властивість читається в конструкторі.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Logger {
  log(text: string) {
    return `log: ${text}`;
  }
}

@Injectable()
class Service {
  @Inject(Logger)
  private readonly logger: Logger;

  constructor() {
    console.log("in constructor:", this.logger === undefined ? "undefined" : "ready");
  }

  run() {
    return this.logger.log("run");
  }
}

@Module({ providers: [Service, Logger] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Service).run());
await app.close();
```

**31.** Що надрукує програма? Метадані конструктора з токеном `@Inject`.

```ts
import "reflect-metadata";
import { Inject, Injectable } from "@nestjs/common";

@Injectable()
class Service {
  constructor(@Inject("A") a: string, b: Date) {}
}

console.log(Reflect.getMetadata("design:paramtypes", Service));
console.log(Reflect.getMetadata("self:paramtypes", Service));
```

**32.** Що надрукує програма? Підклас без власного конструктора.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Http {
  name = "http";
}

@Injectable()
class BaseClient {
  constructor(readonly http: Http) {}
}

@Injectable()
class GithubClient extends BaseClient {
  repo() {
    return `${this.http.name}: github`;
  }
}

@Module({ providers: [GithubClient, Http] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(GithubClient).repo());
await app.close();
```

**33.** Що надрукує програма? Підклас має власний конструктор з додатковою залежністю.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Http {
  name = "http";
}

@Injectable()
class Cache {
  name = "cache";
}

@Injectable()
class BaseClient {
  constructor(readonly http: Http) {}
}

@Injectable()
class CachedClient extends BaseClient {
  constructor(http: Http, readonly cache: Cache) {
    super(http);
  }
  describe() {
    return `${this.http.name} + ${this.cache.name}`;
  }
}

@Module({ providers: [CachedClient, Http, Cache] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(CachedClient).describe());
await app.close();
```

**34.** Що станеться з `@Optional()` у батьківському конструкторі, якщо підклас перевизначив конструктор без нього (Nest 12)?

```ts
import { Inject, Injectable, Module, Optional } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Base {
  constructor(@Optional() @Inject("OPTIONS") readonly options?: object) {}
}

@Injectable()
class Child extends Base {
  constructor(@Inject("OPTIONS") options?: object) {
    super(options);
  }
}

@Module({ providers: [Child] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**35.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [{ provide: "FLAG", useValue: false }, { provide: "ZERO", useValue: 0 }, { provide: "NULL", useValue: null }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("FLAG"), app.get("ZERO"), app.get("NULL"));
await app.close();
```

### Рівень 4. Цикли, проєктування, пастки

**36.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class A {
  constructor(readonly b: B) {}
}

@Injectable()
class B {
  constructor(readonly a: A) {}
}

@Module({ providers: [A, B] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**37.** Що станеться? Циклу немає, але `First` оголошено раніше за свою залежність `Second`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class First {
  constructor(readonly second: Second) {}
}

@Injectable()
class Second {
  name = "second";
}

@Module({ providers: [First, Second] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(First).second?.name ?? "undefined");
await app.close();
```

**38.** Що надрукує програма з `forwardRef`, якщо в конструкторі звернутися до циклічної залежності?

```ts
import { forwardRef, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

type Ref<T> = T;

@Injectable()
class A {
  constructor(@Inject(forwardRef(() => B)) readonly b: Ref<B>) {
    console.log("A sees b:", typeof b);
  }
}

@Injectable()
class B {
  constructor(@Inject(forwardRef(() => A)) readonly a: Ref<A>) {
    console.log("B sees a:", typeof a);
  }
}

@Module({ providers: [A, B] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(A).b === app.get(B), app.get(B).a === app.get(A));
await app.close();
```

**39.** Сервіси `OrdersService` і `InvoicesService` викликають методи один одного. Як прибрати цикл без `forwardRef`? Наведіть два способи.

**40.** Що надрукує програма? Стан користувача зберігається в полі одинака.

```ts
import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";

@Injectable()
class CurrentUser {
  name = "";
}

@Controller("hello")
class HelloController {
  constructor(private readonly user: CurrentUser) {}

  @Get("login")
  login(@Query("name") name: string) {
    this.user.name = name;
    return "ok";
  }

  @Get()
  hello() {
    return `hello, ${this.user.name}`;
  }
}

@Module({ controllers: [HelloController], providers: [CurrentUser] })
class AppModule {}
```

```http
GET /hello/login?name=alice
GET /hello
```

**41.** Що надрукує програма? `useValue` з екземпляром класу, який має залежність.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Clock {
  now() {
    return "noon";
  }
}

@Injectable()
class Alarm {
  constructor(readonly clock?: Clock) {}
  ring() {
    return this.clock ? `ring at ${this.clock.now()}` : "no clock";
  }
}

@Module({ providers: [Clock, { provide: Alarm, useValue: new Alarm() }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Alarm).ring());
await app.close();
```

**42.** Що надрукує програма? Фабрика повертає `undefined`.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Consumer {
  constructor(@Inject("MAYBE") readonly value: unknown) {}
}

@Module({ providers: [Consumer, { provide: "MAYBE", useFactory: () => undefined }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Consumer).value);
await app.close();
```

**43.** Що надрукує програма? `useClass` з класом, що має свою залежність.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Config {
  bucket = "photos";
}

abstract class Storage {
  abstract where(): string;
}

@Injectable()
class S3 extends Storage {
  constructor(private readonly config: Config) {
    super();
  }
  where() {
    return `s3://${this.config.bucket}`;
  }
}

@Module({ providers: [Config, { provide: Storage, useClass: S3 }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Storage).where());
console.log(app.get(Storage) instanceof S3);
await app.close();
```

**44.** Що надрукує програма? `app.get` за класом, зареєстрованим лише через `useClass` під іншим токеном.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class Storage {}

@Injectable()
class S3 extends Storage {}

@Module({ providers: [{ provide: Storage, useClass: S3 }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Storage).constructor.name);
try {
  app.get(S3);
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

**45.** Напишіть «перемикач реалізації»: абстрактний клас `Translator` з методом `t(key)`, дві реалізації `EnTranslator` (`"hello" → "Hello"`) і `DeTranslator` (`"hello" → "Hallo"`), і фабричний провайдер для токена `Translator`, що обирає реалізацію за значенням провайдера `"LANG"`. Зареєструйте `"LANG"` зі значенням `"de"` і надрукуйте `t("hello")`.

**46.** Що надрукує програма? Провайдер-функція впроваджується в контролер.

```ts
import { Controller, Get, Inject, Module } from "@nestjs/common";

type IdGenerator = () => string;

@Controller("ids")
class IdsController {
  constructor(@Inject("ID_GEN") private readonly nextId: IdGenerator) {}

  @Get()
  id() {
    return { id: this.nextId() };
  }
}

let n = 0;

@Module({ controllers: [IdsController], providers: [{ provide: "ID_GEN", useValue: () => `id-${++n}` }] })
class AppModule {}
```

```http
GET /ids
GET /ids
```

**47.** Що надрукує програма? `useExisting` на неіснуючий токен.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({ providers: [{ provide: "ALIAS", useExisting: "MISSING" }] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**48.** Що надрукує програма? Ланцюжок фабрик.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    { provide: "A", useFactory: (b: number) => b + 1, inject: ["B"] },
    { provide: "B", useFactory: (c: number) => c * 10, inject: ["C"] },
    { provide: "C", useValue: 4 },
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get("A"), app.get("B"), app.get("C"));
await app.close();
```

**49.** Що надрукує програма? `app.get` з `strict: false` і без.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Helper {
  name = "helper";
}

@Module({ providers: [Helper] })
class ChildModule {}

@Module({ imports: [ChildModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Helper).name);
console.log(app.get(Helper, { strict: false }).name);
try {
  app.select(AppModule).get(Helper, { strict: true });
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

**50.** Що надрукує програма? `app.get` для провайдера, оголошеного з `useFactory: async`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [{ provide: "ASYNC", useFactory: async () => "resolved value" }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const value = app.get("ASYNC");
console.log(typeof value, value);
await app.close();
```

### Відповіді

1. `▶ 220.00000000000003`. `200 * 1.1` у двійковій арифметиці з плаваючою комою дає не рівно `220`. Гроші рахують у копійках цілими числами.

2. `▶ 2`. Обидва класи отримали той самий екземпляр `CounterService`.

3. Результат:

   ```text
   ▶ before
   ▶ LazyService created
   ▶ after
   ```
   Одинаки створюються під час запуску, навіть без споживачів.

4. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the SignupService (?). Please make sure that the argument Mailer at index [0] is available in the AppModule module.`

5. Нічим: перший — скорочена форма другого. Токеном є клас `CatsService`, і за цим токеном створюється екземпляр того самого класу.

6. Сервіс отримує поштовий клієнт через конструктор, тож у тесті модуль реєструє замість справжнього клієнта заглушку (`{ provide: MailService, useValue: { send: vi.fn() } }`). Код сервісу не змінюється, листи не відправляються, а тест може перевірити, з якими аргументами викликано `send`. Якби сервіс робив `new SmtpMailService()` усередині, підмінити його без хитрощів з модулями було б неможливо.

7. Результат:

   ```text
   ▶ Wheels
   ▶ Engine
   ▶ Car
   ```
   Залежності створено раніше за `Car`, але порядок між незалежними `Engine` і `Wheels` визначає реалізація контейнера — покладатися на нього не можна.

8. `▶ dark`

9. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class SlugService {
     slug(text: string) {
       return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
     }
   }
   
   @Injectable()
   class ArticlesService {
     constructor(private readonly slugs: SlugService) {}
   
     create(title: string) {
       return { title, slug: this.slugs.slug(title) };
     }
   }
   
   @Module({ providers: [ArticlesService, SlugService] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(ArticlesService).create("Nest DI Basics"));
   await app.close();
   ```

10. `▶ undefined`. Без модифікатора (`private`, `readonly`, `public`) параметр — лише аргумент конструктора, а не поле класу. Nest його передав, але клас його не зберіг.

11. `▶ Hi, Ann`

12. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Greeter (?). Please make sure that the argument "greeting" at index [0] is available in the AppModule module.`. Рядкові токени порівнюються точно. Константи замість рядків захищають від таких помилок.

13. `▶ a b`. Кожен `Symbol()` унікальний незалежно від опису.

14. `▶ second`. Пізніша реєстрація того самого токена в модулі мовчки замінює попередню.

15. `▶ 2 true`. `useValue` не копіює об'єкт — контейнер тримає посилання на той самий.

16. `▶ fake charged 10`

17. `▶ 1 1 1`

18. `▶ http://8080:localhost`. Аргументи фабрики заповнюються за позицією в `inject`, а не за іменами. Тут `port` отримав `"localhost"`, а `host` — `8080`.

19. Результат:

   ```text
   ▶ connecting...
   ▶ connected
   ▶ app ready { ready: true }
   ```

20. `💥 Error: ECONNREFUSED db:5432`. Помилка фабрики зупиняє запуск — застосунок не стартує з непрацюючою базою.

21. `▶ v undefined`. `useExisting` — той самий екземпляр, тож бачить записане значення; `useClass` створив окремий `Cache` з порожньою `Map`.

22. `▶ 5000`

23. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   const CLOCK = Symbol("CLOCK");
   
   @Injectable()
   class TokenService {
     constructor(@Inject(CLOCK) private readonly now: () => Date) {}
   
     expiresAt(seconds: number) {
       return new Date(this.now().getTime() + seconds * 1000).toISOString();
     }
   }
   
   @Module({
     providers: [TokenService, { provide: CLOCK, useValue: () => new Date("2026-01-01T00:00:00Z") }],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(TokenService).expiresAt(90));
   await app.close();
   ```

24. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class EnvService {
     private env: Record<string, string> = { DB_HOST: "db", DB_POOL: "4" };
     get(key: string) {
       return this.env[key];
     }
   }
   
   @Module({
     providers: [
       EnvService,
       {
         provide: "DB_OPTIONS",
         useFactory: (env: EnvService) => ({ host: env.get("DB_HOST"), pool: Number(env.get("DB_POOL")) }),
         inject: [EnvService],
       },
     ],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get("DB_OPTIONS"));
   await app.close();
   ```

25. IoC — принцип, за яким не клас керує створенням і життєвим циклом своїх залежностей, а зовнішній механізм (фреймворк). DI — конкретний спосіб реалізувати IoC: залежності передаються класу ззовні (у Nest — через конструктор). IoC-контейнер Nest читає метадані, створює об'єкти в правильному порядку, тримає одинаки і викликає хуки життєвого циклу.

26. Результат:

   ```text
   GET /version
   → 200 {"version":"1.4.2"}
   ```

27. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the ListService (?). Please make sure that the argument at index [0] is available in the current module.`. Для інтерфейсу TypeScript записує `Object`, тож Nest шукає провайдер з токеном `Object` — і не знаходить. Рядок `"Repo"` не має зв'язку з іменем інтерфейсу.

28. `▶ local log: boom`

29. `▶ metrics`. `@Optional()` впливає лише на випадок, коли провайдера немає.

30. Результат:

   ```text
   ▶ in constructor: undefined
   ▶ log: run
   ```

31. Результат:

   ```text
   ▶ [ [Function: String], [Function: Date] ]
   ▶ [ { index: 0, param: 'A' } ]
   ```
   `design:paramtypes` записує TypeScript, а `@Inject` додає власні метадані `self:paramtypes` з індексом параметра і токеном. Nest бере токен з `self:paramtypes`, якщо він є, інакше — тип з `design:paramtypes`.

32. `▶ http: github`. Підклас без конструктора успадковує метадані параметрів батьківського класу, тож Nest передає `Http` в успадкований конструктор.

33. `▶ http + cache`

34. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Child (?). Please make sure that the argument "OPTIONS" at index [0] is available in the AppModule module.`. З v12 позначки `@Optional()` беруться з класу, що оголошує конструктор. `Child` має власний конструктор без `@Optional()`, тож відсутній токен — помилка. Рішення: повторити `@Optional()` у підкласі.

35. `▶ false 0 null`. «Хибні» значення — повноцінні провайдери.

36. `💥 ReferenceError: Cannot access 'B' before initialization`. В ESM обидва класи в одному файлі, і метадані `A` звертаються до ще не оголошеного `B` — помилка виникає ще до Nest. У CommonJS-проєкті з класами в різних файлах Nest повідомив би, що не може визначити залежність (`undefined` у метаданих), і порадив би `forwardRef`.

37. `💥 ReferenceError: Cannot access 'Second' before initialization`. Метадані `First` записуються в момент оголошення класу, коли `Second` ще в «тимчасовій мертвій зоні». В одному файлі залежність має бути оголошена раніше; в окремих файлах порядок забезпечують імпорти, доки вони не циклічні.

38. Результат:

   ```text
   ▶ A sees b: object
   ▶ B sees a: object
   ▶ true true
   ```
   Обидва конструктори отримують об'єкти, але один з них ще не завершив створення. Тому в конструкторі циклічну залежність не використовують — лише в методах.

39. (1) Винести спільну логіку, яка потрібна обом, у третій сервіс (наприклад, `PricingService`), від якого залежать обидва, а вони один від одного — ні. (2) Замінити прямий виклик однієї зі сторін подією: `OrdersService` публікує `order.created`, а `InvoicesService` підписується і створює рахунок; тоді залежність лишається лише в одному напрямку (або взагалі через шину подій).

40. Результат:

   ```text
   GET /hello/login?name=alice
   → 200 ok
   GET /hello
   → 200 hello, alice
   ```
   Цей `GET /hello` міг надіслати зовсім інший користувач — і він теж побачить `alice`. Одинак спільний для всіх запитів; дані запиту передають аргументами або через `Scope.REQUEST` чи `AsyncLocalStorage`.

41. `▶ no clock`. `useValue` віддає об'єкт як є: Nest не викликає конструктор і не впроваджує залежності. Для класів із залежностями — `useClass` або фабрика з `inject`.

42. `▶ undefined`. `undefined` — допустиме значення провайдера; помилки немає, бо провайдер зареєстровано.

43. Результат:

   ```text
   ▶ s3://photos
   ▶ true
   ```

44. Результат:

   ```text
   ▶ S3
   ▶ UnknownElementException
   ```
   Зареєстровано лише токен `Storage`; `S3` — це рецепт, а не токен.

45. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   abstract class Translator {
     abstract t(key: string): string;
   }
   
   @Injectable()
   class EnTranslator extends Translator {
     t(key: string) {
       return ({ hello: "Hello" } as Record<string, string>)[key] ?? key;
     }
   }
   
   @Injectable()
   class DeTranslator extends Translator {
     t(key: string) {
       return ({ hello: "Hallo" } as Record<string, string>)[key] ?? key;
     }
   }
   
   @Module({
     providers: [
       EnTranslator,
       DeTranslator,
       { provide: "LANG", useValue: "de" },
       {
         provide: Translator,
         useFactory: (lang: string, en: EnTranslator, de: DeTranslator) => (lang === "de" ? de : en),
         inject: ["LANG", EnTranslator, DeTranslator],
       },
     ],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   console.log(app.get(Translator).t("hello"));
   await app.close();
   ```
   Обидві реалізації зареєстровано як провайдери, тож Nest створює їх і впроваджує їм залежності, а фабрика лише обирає одну.

46. Результат:

   ```text
   GET /ids
   → 200 {"id":"id-1"}
   GET /ids
   → 200 {"id":"id-2"}
   ```

47. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the ALIAS (?). Please make sure that the argument "MISSING" at index [0] is available in the AppModule module.`

48. `▶ 41 40 4`. Порядок реєстрації не важливий: Nest обчислює залежності фабрик рекурсивно.

49. Результат:

   ```text
   ▶ helper
   ▶ helper
   ▶ UnknownElementException
   ```
   `app.get()` за замовчуванням шукає по всіх модулях. `strict: true` обмежує пошук модулем, вибраним через `select()`; `Helper` належить `ChildModule` і не експортується.

50. `▶ string resolved value`. Після запуску асинхронні провайдери вже обчислено: `get()` повертає значення, а не Promise.
