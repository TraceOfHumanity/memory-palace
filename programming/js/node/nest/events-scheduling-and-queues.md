# NestJS: події, розклад і черги

Не вся робота застосунку — це «прийшов запит, віддали відповідь». Після оформлення замовлення треба надіслати лист, оновити аналітику й повідомити склад, але користувач не має чекати на все це. Щоночі треба вивантажити рахунки, щогодини — почистити прострочені сесії. Перекодування відео займає хвилини й не може жити в HTTP-запиті. Для таких задач Nest має три інструменти: **події** в процесі (`@nestjs/event-emitter`), **розклад** (`@nestjs/schedule`) і **черги** (`@nestjs/bullmq`). Поруч — `@nestjs/locks`, без якого розклад ламається, щойно застосунок запущено в кількох екземплярах. Ця нотатка — про те, як вони працюють, де їхні межі і як обрати між ними.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [lifecycle-events.md](lifecycle-events.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [logging.md](logging.md), [testing.md](testing.md), [caching-and-rate-limiting.md](caching-and-rate-limiting.md), [microservices.md](microservices.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `GET /path` і `→ 200 …` — запит і відповідь (рядки під запитом — його заголовки), `[Nest] … ERROR` — рядки логера Nest, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Три інструменти й чим вони відрізняються

| | Події (`event-emitter`) | Розклад (`schedule`) | Черги (`bullmq`) |
|---|---|---|---|
| Що запускає роботу | виклик `emit()` у коді | годинник | `queue.add()` у будь-якому процесі |
| Де виконується | у тому ж процесі, зазвичай синхронно | у кожному процесі застосунку | у воркері, будь-якому з підключених |
| Переживає падіння процесу | ні | ні (пропущений запуск втрачено) | так, задача лежить у сховищі |
| Повторні спроби | ні | ні | так (`attempts`, `backoff`) |
| Масштабування | ні | ні, лише дублювання | так, кілька воркерів ділять задачі |
| Потрібна інфраструктура | нічого | нічого (для кількох екземплярів — сховище блокувань) | Redis або PostgreSQL |

Коротко: подія — це **виклик функцій**, записаних в інших модулях, без прямої залежності між ними. Розклад — це **таймер**. Черга — це **збережене доручення**, яке виконають, навіть якщо процес, що його створив, уже впав. Типова помилка — використовувати подію там, де потрібна черга: «надіслати лист» у слухачі події зникне разом із процесом, якщо той перезапуститься посередині.

---

## 2. Події: `EventEmitterModule`

`EventEmitterModule.forRoot()` створює один екземпляр `EventEmitter2` на застосунок (модуль глобальний). Код, що публікує подію, впроваджує `EventEmitter2` і викликає `emit(name, payload)`. Слухачі — методи провайдерів чи контролерів з `@OnEvent(name)`.

```ts
import { Body, Controller, Injectable, Module, Post } from "@nestjs/common";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

class OrderCreatedEvent {
  constructor(public readonly orderId: number, public readonly email: string) {}
}

@Injectable()
class OrdersService {
  private nextId = 1;

  constructor(private readonly events: EventEmitter2) {}

  create(email: string) {
    const order = { id: this.nextId++, email };
    const delivered = this.events.emit("order.created", new OrderCreatedEvent(order.id, email));
    console.log("emit returned", delivered);
    return order;
  }
}

@Injectable()
class NotificationsListener {
  @OnEvent("order.created")
  sendConfirmation(event: OrderCreatedEvent) {
    console.log(`mail to ${event.email} about order ${event.orderId}`);
  }
}

@Injectable()
class AnalyticsListener {
  @OnEvent("order.created")
  track(event: OrderCreatedEvent) {
    console.log("analytics", event instanceof OrderCreatedEvent);
  }
}

@Controller("orders")
class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@Body("email") email: string) {
    return this.orders.create(email);
  }
}

@Module({
  imports: [EventEmitterModule.forRoot()],
  controllers: [OrdersController],
  providers: [OrdersService, NotificationsListener, AnalyticsListener],
})
class AppModule {}
```

```text
POST /orders {"email": "ann@example.com"}
▶ mail to ann@example.com about order 1
▶ analytics true
▶ emit returned true
→ 201 {"id":1,"email":"ann@example.com"}
```

Що тут видно:

- `OrdersService` нічого не знає про листи й аналітику — новий слухач додається без зміни сервісу. Це й є головна користь подій: **розв'язати модулі**, що не мають залежати один від одного.
- Обидва слухачі виконались **до** того, як `emit` повернув керування: звичайний `emit` викликає слухачів синхронно, один за одним, у тому самому стеку. Час відповіді — сума часу всіх синхронних слухачів.
- `emit` повертає `true`, якщо хоч один слухач був, і `false`, якщо подію ніхто не слухав.
- Корисне навантаження передається **посиланням**: клас зберігся (`instanceof` — `true`), а зміна об'єкта в одному слухачі видна наступним. Тому події роблять незмінними (`readonly`).
- Слухачі шукаються серед провайдерів і контролерів усіх модулів застосунку. Клас з `@OnEvent`, не зареєстрований як провайдер, нічого не слухає.

Назву події зручно тримати в константі чи в статичному полі класу події, щоб не розійшлися рядки в `emit` і `@OnEvent`.

---

## 3. Помилки й асинхронні слухачі

Nest обгортає кожен слухач у `try/catch` (опція `suppressErrors`, за замовчуванням `true`): виняток логується, а наступні слухачі виконуються далі. Асинхронний слухач (`async`-метод) починається синхронно, але все після першого `await` виконується вже після повернення з `emit`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class Listeners {
  @OnEvent("user.registered")
  first() {
    console.log("first");
  }

  @OnEvent("user.registered")
  broken() {
    throw new Error("crm is down");
  }

  @OnEvent("user.registered")
  async slow() {
    console.log("slow: started");
    await new Promise((resolve) => setTimeout(resolve, 20));
    console.log("slow: finished");
  }

  @OnEvent("user.registered", { async: true })
  deferred() {
    console.log("deferred");
  }

  @OnEvent("user.registered")
  last() {
    console.log("last");
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [Listeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(EventEmitter2).emit("user.registered", { id: 1 });
console.log("emit returned");
await new Promise((resolve) => setTimeout(resolve, 50));
await app.close();
```

```text
▶ first
▶ slow: started
▶ last
▶ emit returned
▶ deferred
▶ slow: finished
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Event] crm is down
```

- Виняток `broken` не зупинив `last` і не дійшов до того, хто викликав `emit`: він лише записаний у лог з контекстом `Event`. Код, що публікує подію, **не дізнається** про збій слухача.
- `slow` почався до повернення `emit`, а закінчився після. Ніхто не чекає на його завершення — якщо процес зупиниться в цей момент, робота обірветься.
- `{ async: true }` відкладає весь виклик слухача на наступний тік: він виконується після повернення `emit`, навіть якщо метод синхронний. Так довгий синхронний слухач не затримує відповідь, але й не стає надійнішим.

**`emitAsync`** чекає на всі слухачі (зокрема асинхронні) і повертає масив їхніх результатів. Помилка, перехоплена Nest, дає на місці результату `undefined`. З `suppressErrors: false` виняток не логується, а передається далі — і тоді `emitAsync` його відхиляє:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class Validators {
  @OnEvent("document.uploaded")
  async scanSize(doc: { size: number }) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return doc.size < 1_000 ? "size ok" : "too big";
  }

  @OnEvent("document.uploaded")
  scanType() {
    return "type ok";
  }

  @OnEvent("document.virus-scan", { suppressErrors: false })
  async scanVirus() {
    throw new Error("antivirus unavailable");
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [Validators] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
console.log(await events.emitAsync("document.uploaded", { size: 500 }));
try {
  await events.emitAsync("document.virus-scan", {});
} catch (e) {
  console.log("rejected:", (e as Error).message);
}
await app.close();
```

```text
▶ [ 'size ok', 'type ok' ]
▶ rejected: antivirus unavailable
```

Не плутайте: `suppressErrors: false` зі звичайним `emit` — небезпечна комбінація. Обгортка Nest асинхронна, тож помилка стає відхиленим промісом, на який ніхто не чекає, тобто необробленим відхиленням, і процес Node падає. `suppressErrors: false` має сенс лише разом з `emitAsync` і `try/catch` навколо нього.

---

## 4. Шаблони назв, пріоритет, `waitFor`

З `wildcard: true` назви діляться на сегменти (роздільник — `.`). `*` відповідає рівно одному сегменту, `**` — будь-якій кількості. Без цієї опції `order.*` — це просто назва події з зірочкою, і вона нічому не відповідає.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class AuditListener {
  constructor(private readonly events: EventEmitter2) {}

  @OnEvent("order.*")
  oneLevel() {
    console.log("  order.*  ←", (this.events as unknown as { event: string }).event);
  }

  @OnEvent("order.**")
  anyDepth() {
    console.log("  order.** ←", (this.events as unknown as { event: string }).event);
  }

  @OnEvent("**")
  everything() {
    console.log("  **       ←", (this.events as unknown as { event: string }).event);
  }
}

@Module({ imports: [EventEmitterModule.forRoot({ wildcard: true })], providers: [AuditListener] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
for (const name of ["order.created", "order.payment.failed", "user.deleted"]) {
  console.log(name);
  events.emit(name);
}
await app.close();
```

```text
▶ order.created
▶   order.*  ← order.created
▶   order.** ← order.created
▶   **       ← order.created
▶ order.payment.failed
▶   order.** ← order.payment.failed
▶   **       ← order.payment.failed
▶ user.deleted
▶   **       ← user.deleted
```

Під час виконання слухача `this.events.event` містить назву події, що спрацювала, — так один слухач на `**` веде журнал усіх подій.

**Пріоритет.** Слухачі однієї події викликаються в порядку виявлення (модулі, потім провайдери в порядку оголошення). `priority` змінює порядок: більший — раніше, за замовчуванням `0`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class CheckoutListeners {
  @OnEvent("checkout.completed", { priority: -10 })
  analytics() {
    console.log("3. analytics");
  }

  @OnEvent("checkout.completed")
  warehouse() {
    console.log("2. warehouse");
  }

  @OnEvent("checkout.completed", { priority: 10 })
  fraudCheck() {
    console.log("1. fraud check");
    throw new Error("suspicious order");
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [CheckoutListeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(EventEmitter2).emit("checkout.completed", { orderId: 1 });
await app.close();
```

```text
▶ 1. fraud check
▶ 2. warehouse
▶ 3. analytics
```

Перевірка шахрайства виконалась першою і кинула виняток, але склад однаково отримав замовлення: пріоритет визначає **порядок**, а не те, чи виконуватиметься наступний слухач. Рішення «пропустити далі чи ні» подіями не будується — для цього потрібен явний виклик сервісу перевірки до публікації події.

**`waitFor(event, timeout)`** повертає проміс, що виконається з аргументами першої такої події, — зручно в тестах і для координації («дочекатися, поки кеш прогріється»).

---

## 5. Події під час старту і scope слухачів

Слухачі реєструються в `onApplicationBootstrap` модуля подій — **після** того, як усі `onModuleInit` уже виконались. Подія, опублікована в конструкторі чи `onModuleInit`, нікому не доходить:

```ts
import { Injectable, Module, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, EventEmitterReadinessWatcher, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class CatalogLoader implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly events: EventEmitter2,
    private readonly readiness: EventEmitterReadinessWatcher,
  ) {}

  onModuleInit() {
    console.log("onModuleInit emit:", this.events.emit("catalog.loaded", "from onModuleInit"));
  }

  async onApplicationBootstrap() {
    await this.readiness.waitUntilReady();
    console.log("onApplicationBootstrap emit:", this.events.emit("catalog.loaded", "after waitUntilReady"));
  }
}

@Injectable()
class SearchIndexer {
  @OnEvent("catalog.loaded")
  reindex(source: string) {
    console.log("reindex", source);
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [CatalogLoader, SearchIndexer] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

```text
▶ onModuleInit emit: false
▶ reindex after waitUntilReady
▶ onApplicationBootstrap emit: true
```

`EventEmitterReadinessWatcher.waitUntilReady()` чекає на реєстрацію всіх слухачів. Без нього порядок `onApplicationBootstrap` між модулями вирішує, чи дійде подія, — тобто працює випадково.

**Scope.** Слухач у провайдері з `Scope.REQUEST` отримує **новий екземпляр на кожну подію**, а ін'єкція `REQUEST` дає корисне навантаження події. Слухач, що тримає стан у полях, у звичайному (singleton) провайдері ділить цей стан між усіма подіями.

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory, REQUEST } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class ImportHandler {
  readonly instance = ++created;

  constructor(@Inject(REQUEST) private readonly payload: { file: string }) {}

  @OnEvent("import.requested")
  handle(event: { file: string }) {
    console.log(`instance ${this.instance}: ${event.file}, injected ${this.payload.file}`);
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [ImportHandler] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
events.emit("import.requested", { file: "a.csv" });
events.emit("import.requested", { file: "b.csv" });
await new Promise((resolve) => setTimeout(resolve, 20));
await app.close();
```

```text
▶ instance 1: a.csv, injected a.csv
▶ instance 2: b.csv, injected b.csv
```

Екземпляр створюється асинхронно, тож тіло такого слухача виконується вже **після** повернення `emit`, і пріоритет на нього не діє.

---

## 6. Межі подій у процесі

`@nestjs/event-emitter` — це виклик функцій через посередника, а не повідомлення між системами:

- **Без збереження.** Подія живе лише в пам'яті. Падіння процесу між `emit` і завершенням асинхронного слухача — і робота втрачена без сліду.
- **Без повторів.** Збій слухача логується, і все. Немає «спробувати ще раз через хвилину».
- **Без транзакційності.** Якщо `emit` стоїть усередині транзакції бази даних, слухачі виконуються до коміту: лист «замовлення прийнято» піде, навіть якщо транзакція потім відкотиться. Події публікують **після** успішного коміту.
- **Лише в процесі.** Інші екземпляри застосунку й інші сервіси подію не бачать.

Події добре підходять для побічних дій, втрата яких прийнятна або які можна перерахувати: інвалідація кешу, метрики, логування, оновлення локальних структур. Для дій, що **мають** відбутися (лист, списання, повідомлення іншого сервісу), подія — лише тригер, що ставить задачу в чергу або пише запис в outbox-таблицю в тій самій транзакції.

---

## 7. Розклад: `@Cron`, `@Interval`, `@Timeout`

`ScheduleModule.forRoot()` знаходить у провайдерах методи з декораторами розкладу й запускає їх в `onApplicationBootstrap`. `app.close()` зупиняє всі задачі.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Cron, CronExpression, Interval, ScheduleModule, SchedulerRegistry, Timeout } from "@nestjs/schedule";

@Injectable()
class MaintenanceJobs {
  polls = 0;

  @Cron("0 30 9 * * 1-5", { name: "standup-reminder", timeZone: "Asia/Tokyo" })
  remind() {
    console.log("standup!");
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, { name: "nightly-cleanup", disabled: true })
  cleanup() {}

  @Interval("poll-inbox", 100)
  pollInbox() {
    this.polls++;
  }

  @Timeout("warm-up", 50)
  warmUp() {
    throw new Error("warm-up failed");
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [MaintenanceJobs] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const registry = app.get(SchedulerRegistry);
const reminder = registry.getCronJob("standup-reminder");
console.log("crons:", [...registry.getCronJobs().keys()]);
console.log("intervals:", registry.getIntervals(), "timeouts:", registry.getTimeouts());
console.log("next reminder (UTC):", reminder.nextDate().toUTC().toFormat("cccc HH:mm"));
console.log("active:", reminder.isActive, registry.getCronJob("nightly-cleanup").isActive);
await new Promise((resolve) => setTimeout(resolve, 350));
console.log("polls:", app.get(MaintenanceJobs).polls);
await app.close();
```

```text
▶ crons: [ 'standup-reminder', 'nightly-cleanup' ]
▶ intervals: [ 'poll-inbox' ] timeouts: [ 'warm-up' ]
▶ next reminder (UTC): Thursday 00:30
▶ active: true false
▶ polls: 3
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Scheduler] Error: warm-up failed
```

**Cron-вираз** має 6 полів (перше, секунди, необов'язкове): `секунди хвилини години день-місяця місяць день-тижня`. `*` — будь-яке значення, `1-5` — діапазон, `1,15` — список, `*/10` — крок. `CronExpression` містить готові вирази (`EVERY_MINUTE`, `EVERY_DAY_AT_2AM` тощо). `timeZone` прив'язує розклад до поясу — без нього час береться в поясі процесу, а сервер у хмарі зазвичай живе в UTC. Перехід на літній час у поясах, де він є, може пропустити чи повторити запуск між 2:00 і 3:00 ночі.

- `@Interval(ms)` — `setInterval`, `@Timeout(ms)` — `setTimeout` від моменту старту. Ім'я (перший аргумент) потрібне, щоб керувати задачею через `SchedulerRegistry`; безіменні отримують випадковий ідентифікатор.
- Виняток у задачі логується з контекстом `Scheduler` і не зупиняє ні застосунок, ні наступні запуски.
- `disabled: true` — задача зареєстрована, але не запущена; `nextDate()` показує наступний момент спрацювання (об'єкт Luxon `DateTime`, `toJSDate()` дає звичайну `Date`).

**Обмеження й помилки конфігурації:**

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Cron, ScheduleModule } from "@nestjs/schedule";

@Injectable({ scope: Scope.REQUEST })
class TenantReports {
  @Cron("0 0 6 * * *")
  build() {}
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [TenantReports] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [Scheduler] Cannot register cron job "TenantReports@build" because it is defined in a non static provider.
```

Задачі розкладу мають жити в singleton-провайдерах: у request-scoped провайдері немає екземпляра, на якому їх викликати, тож задача пропускається з попередженням. Неправильний вираз зупиняє старт застосунку — і це добре, бо помилка видна одразу, а не вночі:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Cron, ScheduleModule } from "@nestjs/schedule";

@Injectable()
class Reports {
  @Cron("0 0 25 * * *")
  daily() {}
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [Reports] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
💥 CronError: Field value (25) is out of range
```

**`forRoot()` лише один раз.** Кожен імпорт `ScheduleModule.forRoot()` реєструє всі задачі застосунку ще раз:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Interval, ScheduleModule } from "@nestjs/schedule";

let runs = 0;

@Injectable()
class Heartbeat {
  @Interval(100)
  beat() {
    runs++;
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [Heartbeat] })
class MonitoringModule {}

@Module({ imports: [ScheduleModule.forRoot(), MonitoringModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await new Promise((resolve) => setTimeout(resolve, 250));
await app.close();
const atClose = runs;
await new Promise((resolve) => setTimeout(resolve, 250));
console.log("runs in 250 ms:", atClose, "after close:", runs - atClose);
```

```text
▶ runs in 250 ms: 4 after close: 0
```

За 250 мс інтервал у 100 мс мав спрацювати двічі, а спрацював чотири рази: модуль функціональності теж імпортував `forRoot()`. `forRoot()` — лише в кореневому модулі.

---

## 8. Накладання запусків

Розклад не знає, чи закінчився попередній запуск. Асинхронна задача, що триває довше за інтервал, виконується в кількох копіях одночасно:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Cron, Interval, ScheduleModule } from "@nestjs/schedule";

const stats = { interval: { active: 0, max: 0 }, plain: { active: 0, max: 0 }, waiting: { active: 0, max: 0 } };

async function work(key: keyof typeof stats, ms: number) {
  stats[key].active++;
  stats[key].max = Math.max(stats[key].max, stats[key].active);
  await new Promise((resolve) => setTimeout(resolve, ms));
  stats[key].active--;
}

@Injectable()
class SyncJobs {
  @Interval(30)
  syncInventory() {
    return work("interval", 100);
  }

  @Cron("* * * * * *")
  syncPrices() {
    return work("plain", 2_500);
  }

  @Cron("* * * * * *", { waitForCompletion: true })
  syncRates() {
    return work("waiting", 2_500);
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [SyncJobs] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await new Promise((resolve) => setTimeout(resolve, 3_600));
console.log("max parallel runs:", stats.interval.max, stats.plain.max, stats.waiting.max);
await app.close();
```

```text
▶ max parallel runs: 4 3 1
```

Накладання означає подвійні записи, гонки за ті самі рядки й лавиноподібне навантаження, коли зовнішній сервіс сповільнюється (кожен новий запуск ще більше його сповільнює). `waitForCompletion: true` у `@Cron` пропускає запуски, поки попередній триває; для `@Interval` і для кількох екземплярів — `@WithoutOverlapping()` з `@nestjs/locks` (розділ 10).

---

## 9. Динамічний розклад: `SchedulerRegistry`

`SchedulerRegistry` дає доступ до іменованих задач і дозволяє створювати нові під час роботи — коли розклад задає користувач або конфігурація з бази:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ScheduleModule, SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";

@Injectable()
class ReportSchedules {
  readonly fired: string[] = [];

  constructor(private readonly registry: SchedulerRegistry) {}

  schedule(tenant: string, expression: string) {
    const job = CronJob.from({ cronTime: expression, onTick: () => { this.fired.push(tenant); }, timeZone: "UTC" });
    this.registry.addCronJob(`report:${tenant}`, job);
    job.start();
  }

  unschedule(tenant: string) {
    this.registry.deleteCronJob(`report:${tenant}`);
  }

  pollEvery(name: string, ms: number) {
    this.registry.addInterval(name, setInterval(() => this.fired.push(name), ms));
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [ReportSchedules] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const schedules = app.get(ReportSchedules);
const registry = app.get(SchedulerRegistry);

schedules.schedule("acme", "0 0 8 * * *");
schedules.schedule("globex", "0 30 7 * * 1");
console.log([...registry.getCronJobs().keys()]);
console.log(registry.getCronJob("report:globex").nextDates(2).map((d) => d.toFormat("ccc HH:mm")));

try {
  schedules.schedule("acme", "0 0 9 * * *");
} catch (e) {
  console.log((e as Error).message);
}

await registry.getCronJob("report:acme").fireOnTick();
schedules.unschedule("acme");
schedules.pollEvery("queue-depth", 40);
await new Promise((resolve) => setTimeout(resolve, 100));
registry.deleteInterval("queue-depth");
console.log(schedules.fired, [...registry.getCronJobs().keys()], registry.getIntervals());
await app.close();
```

```text
▶ [ 'report:acme', 'report:globex' ]
▶ [ 'Mon 07:30', 'Mon 07:30' ]
▶ Cron Job with the given name (report:acme) already exists. Ignored.
▶ [ 'acme', 'queue-depth', 'queue-depth' ] [ 'report:globex' ] []
```

- `addCronJob` з наявним ім'ям кидає виняток — перед оновленням розкладу стару задачу видаляють.
- `CronJob.from({ cronTime, onTick, timeZone, start })` з пакета `cron` створює задачу. Без `start: true` вона не працює, доки не викликано `start()`.
- `deleteCronJob` зупиняє й прибирає задачу, `deleteInterval` / `deleteTimeout` викликають `clearInterval` / `clearTimeout`.
- `fireOnTick()` виконує задачу негайно — так тестують задачі розкладу, не чекаючи на годинник.
- Динамічні задачі живуть лише в пам'яті. Після перезапуску їх відновлюють із джерела правди (бази) в `onApplicationBootstrap`.

---

## 10. Кілька екземплярів: `@nestjs/locks`

Розклад виконує кожну задачу в **кожному** процесі. Три екземпляри за балансувальником — три нічні вивантаження рахунків і три листи-нагадування кожному клієнтові. Популярні «латки» мають діри: змінна `RUN_JOBS=true` на одному екземплярі ламається, коли під час розгортання їх два або коли саме цей екземпляр впав; ключ `SET NX` у Redis на початку задачі не захищає від процесу, що «заснув» довше за TTL ключа.

`@nestjs/locks` додає **оренду** (lease) у спільному сховищі: екземпляр, що першим узяв задачу, поновлює оренду, поки живий; інші пропускають свої запуски; якщо власник упав, після `ttl` задачу перебирає інший.

- `@OnOneInstance({ key })` — задача виконується лише на одному екземплярі.
- `@WithoutOverlapping({ key })` — пропускати запуск, поки попередній ще триває (на будь-якому екземплярі, що ділить сховище).
- `Locks.acquire(key)` / `Locks.withLock(key, fn)` — блокування вручну, наприклад для запуску тієї самої задачі з адмінського маршруту.
- `LocksContext` всередині задачі дає `fencingToken` — число, що зростає з кожним новим власником. Записуючи результат, сховище відкидає записи з меншим токеном: процес, що «прокинувся» після втрати оренди, не перезапише свіжіші дані.

Сховище — провайдер, що реалізує `LockStore` (`acquire`, `renew`, `release`) на спільній базі чи Redis і реєструє себе через `LocksStorage.registerSource(this)`. Без зареєстрованого сховища модуль використовує `InMemoryLockStore`, що виключає виклики лише в одному процесі (а з `NODE_ENV=production` відмовляється стартувати). Нижче три «екземпляри» застосунку в одному процесі ділять один об'єкт сховища — так само, як справжні ділили б таблицю в базі:

```ts
import { Injectable, Module } from "@nestjs/common";
import { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Interval, ScheduleModule } from "@nestjs/schedule";
import { InMemoryLockStore, LocksContext, LocksModule, LocksStorage, OnOneInstance, WithoutOverlapping } from "@nestjs/locks";

const sharedStore = new InMemoryLockStore();
const exports: string[] = [];
let activeCounts = 0;
let maxActiveCounts = 0;

@Injectable()
class SharedLockStore {
  constructor(storage: LocksStorage) {
    storage.registerSource(sharedStore);
  }
}

@Injectable()
class InventoryJobs {
  static created = 0;
  readonly instance = ++InventoryJobs.created;

  constructor(private readonly locks: LocksContext) {}

  @Interval("invoice-export", 50)
  @OnOneInstance({ key: "invoice-export" })
  async exportInvoices() {
    exports.push(`instance ${this.instance}, token ${this.locks.fencingToken}`);
  }

  @Interval("stock-count", 20)
  @WithoutOverlapping({ key: "stock-count" })
  async countStock() {
    activeCounts++;
    maxActiveCounts = Math.max(maxActiveCounts, activeCounts);
    await new Promise((resolve) => setTimeout(resolve, 80));
    activeCounts--;
  }
}

@Module({
  imports: [ScheduleModule.forRoot(), LocksModule.forRoot({ ttl: "1s" })],
  providers: [SharedLockStore, InventoryJobs],
})
class AppModule {}

const instances: INestApplicationContext[] = [];
for (let i = 0; i < 3; i++) instances.push(await NestFactory.createApplicationContext(AppModule));
await new Promise((resolve) => setTimeout(resolve, 260));
console.log(new Set(exports), "runs:", exports.length > 2);
console.log("max parallel stock counts across 3 instances:", maxActiveCounts);
for (const instance of instances) await instance.close();
```

```text
▶ Set(1) { 'instance 1, token 2' } runs: true
▶ max parallel stock counts across 3 instances: 1
```

Усі вивантаження виконав один екземпляр з одним токеном, а підрахунки не накладались навіть між трьома процесами. Для реальних екземплярів потрібне лише справжнє спільне сховище.

---

## 11. Черги: BullMQ

Черга зберігає задачі у сховищі (Redis, або PostgreSQL через підключуваний бекенд). **Продюсер** додає задачу (`queue.add`), **воркер** забирає її, виконує й позначає результат. Задача переживає падіння обох: якщо воркер упав посеред роботи, задачу «застряглою» (stalled) підхопить інший. Невдача — повтор за `attempts` і `backoff`. Кілька воркерів на різних машинах ділять потік задач.

Підключення до Redis:

```ts
BullModule.forRoot({
  connection: { host: "localhost", port: 6379 },
  prefix: "shop",
  defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 1_000 }, removeOnComplete: 1_000 },
});
```

PostgreSQL замість Redis — бекенд-фабрика й рядок підключення; решта коду (продюсери, воркери) не змінюється. `migrate: true` створює таблиці BullMQ у власній схемі `bullmq` при старті. Приклади нижче використовують цей бекенд:

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { BullModule, InjectQueue, OnWorkerEvent, Processor, WorkerHost } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

interface WelcomeEmail {
  to: string;
}

@Processor("emails")
class EmailsProcessor extends WorkerHost {
  async process(job: Job<WelcomeEmail>) {
    if (job.data.to.endsWith("@down.example")) throw new Error("smtp timeout");
    return `sent to ${job.data.to}`;
  }

  @OnWorkerEvent("completed")
  completed(job: Job, result: string) {
    console.log(`job ${job.id} completed: ${result}`);
  }

  @OnWorkerEvent("failed")
  failed(job: Job, error: Error) {
    console.log(`job ${job.id} attempt ${job.attemptsMade} failed: ${error.message}`);
  }
}

@Controller("users")
class UsersController {
  constructor(@InjectQueue("emails") private readonly emails: Queue<WelcomeEmail>) {}

  @Post()
  async register(@Body("email") email: string) {
    const job = await this.emails.add("welcome", { to: email }, { attempts: 3, backoff: { type: "fixed", delay: 50 } });
    return { registered: email, jobId: job.id };
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "emails" }),
  ],
  controllers: [UsersController],
  providers: [EmailsProcessor],
})
class AppModule {}
```

```text
POST /users {"email": "ann@example.com"}
▶ job 1 completed: sent to ann@example.com
→ 201 {"registered":"ann@example.com","jobId":"1"}
POST /users {"email": "bob@down.example"}
▶ job 2 attempt 1 failed: smtp timeout
▶ job 2 attempt 2 failed: smtp timeout
▶ job 2 attempt 3 failed: smtp timeout
→ 201 {"registered":"bob@down.example","jobId":"2"}
```

Будова:

- `BullModule.forRoot()` — спільні налаштування підключення, `registerQueue({ name })` — черга. Назва черги — і токен для `@InjectQueue(name)`, і аргумент `@Processor(name)`. Черги з однаковою назвою в різних процесах, підключених до того самого сховища, — **одна** черга.
- Воркер — клас з `@Processor`, що наслідує `WorkerHost` і реалізує `process(job)`. Його треба зареєструвати як провайдер, інакше задачі ніхто не обробить. Повернене значення зберігається в `job.returnvalue`.
- Відповідь HTTP пішла одразу, лист надсилається у фоні. Користувач не чекає на SMTP, а збій SMTP не ламає реєстрацію.
- `@OnWorkerEvent` — події **цього** воркера (`active`, `completed`, `failed`, `progress`, `stalled`…). `job.attemptsMade` — кількість уже зроблених спроб.
- Nest не логує винятки з `process`: невдача записується в задачу (`failedReason`, `stacktrace`) і видна лише через подію `failed`, стан черги чи моніторинг. Без обробника `failed` збої тихі.

Один процесор на чергу. Різні типи задач в одній черзі розрізняють за `job.name` у `switch` всередині `process` (декоратор `@Process(name)` був у старому `@nestjs/bull` і в BullMQ не працює).

---

## 12. Параметри задач

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

const processed: string[] = [];

@Processor("reports")
class ReportsProcessor extends WorkerHost {
  async process(job: Job) {
    processed.push(job.name);
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "reports" }),
  ],
  providers: [ReportsProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("reports"));

await queue.pause();
await queue.add("monthly-low", {}, { priority: 10 });
await queue.add("monthly-high", {}, { priority: 1 });
await queue.add("regular-1", {});
await queue.add("regular-2", {});
await queue.add("in-200ms", {}, { delay: 200 });
const first = await queue.add("invoice", { v: 1 }, { jobId: "invoice-2026-12" });
const second = await queue.add("invoice-again", { v: 2 }, { jobId: "invoice-2026-12" });
console.log(first.id, second.id, (await queue.getJob("invoice-2026-12"))?.name);
console.log(await queue.getJobCounts("waiting", "prioritized", "delayed"));

await queue.resume();
await new Promise((resolve) => setTimeout(resolve, 500));
console.log(processed);
await app.close();
```

```text
▶ invoice-2026-12 invoice-2026-12 invoice
▶ { waiting: 3, prioritized: 2, delayed: 1 }
▶ [
▶   'regular-1',
▶   'regular-2',
▶   'invoice',
▶   'monthly-high',
▶   'monthly-low',
▶   'in-200ms'
▶ ]
```

- `priority` — від 1 (найвищий) і більше. Задачі **без** пріоритету обробляються раніше за будь-які пріоритетні: пріоритет не «піднімає» задачу над звичайними, а ставить у окрему чергу.
- `delay` — мілісекунди до того, як задача стане доступною (стан `delayed`).
- `jobId` — власний ідентифікатор. Задача з наявним `jobId` **не додається**, а `add` повертає об'єкт з переданими даними, хоча в черзі лишилась перша задача (`invoice`, а не `invoice-again`). Це основа ідемпотентності: «рахунок за грудень» ставлять у чергу з ключем `invoice-2026-12`, і подвійне натискання кнопки не створить двох задач.
- `pause()` / `resume()` — призупинити й відновити обробку (додавання працює й на паузі).
- Також: `attempts`, `backoff` (`fixed` або `exponential`), `lifo`, `removeOnComplete` / `removeOnFail` (`true`, кількість або `{ age, count }`), `deduplication`.

**Невідновні помилки.** Деякі збої повторювати безглуздо: неправильні вхідні дані не стануть правильними за хвилину. `UnrecoverableError` переводить задачу в `failed` одразу, незважаючи на залишок `attempts`:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, OnWorkerEvent, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, UnrecoverableError, createPostgresBackend } from "bullmq";

@Processor("payments")
class PaymentsProcessor extends WorkerHost {
  async process(job: Job<{ amount: number }>) {
    if (job.data.amount <= 0) throw new UnrecoverableError("amount must be positive");
    if (job.attemptsMade < 2) throw new Error("gateway timeout");
    return "charged";
  }

  @OnWorkerEvent("failed")
  failed(job: Job, error: Error) {
    console.log(`${job.name} failed after ${job.attemptsMade}: ${error.message}`);
  }
}

@Module({
  imports: [
    BullModule.forRoot({
      backendFactory: createPostgresBackend,
      connection: { connectionString: process.env.DATABASE_URL, migrate: true },
      defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 20 } },
    }),
    BullModule.registerQueue({ name: "payments" }),
  ],
  providers: [PaymentsProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("payments"));
await queue.add("charge-ok", { amount: 100 });
await queue.add("charge-bad", { amount: -5 });
await new Promise((resolve) => setTimeout(resolve, 600));
const ok = (await queue.getJobs(["completed"]))[0];
const bad = (await queue.getJobs(["failed"]))[0];
console.log(ok.name, ok.returnvalue, ok.attemptsMade);
console.log(bad.name, bad.failedReason, bad.attemptsMade);
await app.close();
```

```text
▶ charge-ok failed after 1: gateway timeout
▶ charge-bad failed after 1: amount must be positive
▶ charge-ok failed after 2: gateway timeout
▶ charge-ok charged 3
▶ charge-bad amount must be positive 1
```

`defaultJobOptions` у `forRoot()` застосовується до всіх задач, власні опції в `add` їх перекривають. Експоненційна затримка (20, 40, 80 мс…) не дає повторам добивати сервіс, що вже лежить.

---

## 13. Воркер: паралельність, дані, scope

**Паралельність.** `@Processor(name, { concurrency: n })` дозволяє одному воркеру обробляти до `n` задач одночасно. Це має сенс для задач, що чекають на мережу; для обчислень, що завантажують процесор, паралельність у тому самому процесі лише заважає (event loop один) — їх виносять в окремі процеси (sandboxed processors) або окремі сервіси.

**Дані задачі серіалізуються в JSON.** Клас стає простим об'єктом, `Date` — рядком, `BigInt` не серіалізується зовсім. Задача зберігає **ідентифікатори** й мінімум даних, а свіжий стан воркер читає з бази — дані на момент обробки можуть відрізнятися від даних на момент додавання.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

class InvoiceRequest {
  constructor(public readonly orderId: number, public readonly issuedAt: Date) {}

  label() {
    return `invoice for ${this.orderId}`;
  }
}

let active = 0;
let maxActive = 0;

@Processor("invoices", { concurrency: 3 })
class InvoicesProcessor extends WorkerHost {
  async process(job: Job<InvoiceRequest>) {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 50));
    active--;
    return { kind: typeof job.data.issuedAt, isInstance: job.data instanceof InvoiceRequest, hasLabel: typeof job.data.label };
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "invoices" }),
  ],
  providers: [InvoicesProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("invoices"));
for (let id = 1; id <= 6; id++) await queue.add("issue", new InvoiceRequest(id, new Date("2026-12-01T00:00:00Z")));
await new Promise((resolve) => setTimeout(resolve, 600));
const [done] = await queue.getJobs(["completed"]);
console.log(done.returnvalue, "max parallel:", maxActive);
await app.close();
```

```text
▶ { kind: 'string', hasLabel: 'undefined', isInstance: false } max parallel: 3
```

**Request-scoped воркер.** З `scope: Scope.REQUEST` для кожної задачі створюється новий екземпляр класу (і новий граф його request-scoped залежностей), а поточну задачу можна впровадити через токен `JOB_REF`:

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, JOB_REF, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

@Injectable({ scope: Scope.REQUEST })
class TenantContext {
  constructor(@Inject(JOB_REF) private readonly job: Job<{ tenant: string }>) {}

  get tenant() {
    return this.job.data.tenant;
  }
}

let instances = 0;

@Processor({ name: "imports", scope: Scope.REQUEST })
class ImportsProcessor extends WorkerHost {
  readonly instance = ++instances;

  constructor(private readonly context: TenantContext) {
    super();
  }

  async process(job: Job) {
    console.log(`processor #${this.instance} imports ${job.name} for ${this.context.tenant}`);
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "imports" }),
  ],
  providers: [ImportsProcessor, TenantContext],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("imports"));
await queue.add("customers.csv", { tenant: "acme" });
await queue.add("orders.csv", { tenant: "globex" });
await new Promise((resolve) => setTimeout(resolve, 300));
await app.close();
```

```text
▶ processor #1 imports customers.csv for acme
▶ processor #2 imports orders.csv for globex
```

Так у фонових задачах відтворюють «контекст запиту» — тенант, мову, ідентифікатор трасування — без передавання їх через усі виклики.

---

## 14. Повторювані задачі, події черги, окремі процеси

**Планувальник задач (job scheduler)** — розклад, що зберігається в самій черзі: задачі створює черга, тож кілька екземплярів застосунку не дублюють їх, і розклад переживає перезапуск. Це альтернатива `@Cron` + `@OnOneInstance` для фонової роботи, яку все одно виконує черга.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

const seen: string[] = [];

@Processor("maintenance")
class MaintenanceProcessor extends WorkerHost {
  async process(job: Job<{ version: number }>) {
    seen.push(`${job.name} v${job.data.version}`);
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "maintenance" }),
  ],
  providers: [MaintenanceProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("maintenance"));
await queue.upsertJobScheduler("purge-sessions", { every: 100 }, { name: "purge", data: { version: 1 } });
await queue.upsertJobScheduler("purge-sessions", { every: 100 }, { name: "purge", data: { version: 2 } });
await queue.upsertJobScheduler("nightly-report", { pattern: "0 0 3 * * *", tz: "Europe/Kyiv" }, { name: "report", data: { version: 1 } });
await new Promise((resolve) => setTimeout(resolve, 450));
console.log((await queue.getJobSchedulers()).map((s) => s.key).sort());
console.log(new Set(seen), seen.length >= 3);
await queue.removeJobScheduler("purge-sessions");
await app.close();
```

```text
▶ [ 'nightly-report', 'purge-sessions' ]
▶ Set(1) { 'purge v2' } true
```

`upsertJobScheduler(id, repeat, template)` створює або **оновлює** розклад з тим самим ідентифікатором — тож виклик при кожному старті застосунку не множить розклади, а друга версія даних замінила першу ще до першого запуску. `repeat` — `{ every: ms }` або `{ pattern: cron, tz }`.

**Події черги** приходять з усіх воркерів, а не лише з поточного процесу. Вони потрібні, щоб, наприклад, API-процес дізнався про завершення задачі, яку виконав воркер на іншій машині:

```ts
@QueueEventsListener("emails")
export class EmailsEventsListener extends QueueEventsHost {
  @OnQueueEvent("completed")
  onCompleted({ jobId, returnvalue }: { jobId: string; returnvalue: string }) {
    this.logger.log(`job ${jobId} done: ${returnvalue}`);
  }

  @OnQueueEvent("failed")
  onFailed({ jobId, failedReason }: { jobId: string; failedReason: string }) {
    this.alerts.notify(`job ${jobId} failed: ${failedReason}`);
  }
}

const job = await queue.add("render", { reportId });
const result = await job.waitUntilFinished(queueEvents, 30_000);
```

`waitUntilFinished` перетворює чергу на «віддалений виклик з очікуванням» — це зручно для скриптів, але в HTTP-обробнику повертає назад проблему, від якої черга рятувала: запит знову чекає на важку роботу. Для довгих задач API повертає `jobId` (`202 Accepted`), а клієнт дізнається результат через опитування `GET /jobs/:id`, SSE чи WebSocket.

**Окремі процеси.** Обчислювальна робота (обробка зображень, PDF, архіви) блокує event loop воркера — він перестає поновлювати блокування задач, і ті вважаються застряглими. `processors: [path]` у `registerQueue` запускає обробник у дочірньому процесі. Там немає DI-контейнера Nest: обробник сам створює потрібні залежності.

```ts
BullModule.registerQueue({
  name: "thumbnails",
  processors: [{ path: join(import.meta.dirname, "thumbnails.processor.js"), concurrency: 2 }],
});
```

Для великих систем воркери часто запускають **окремим застосунком** (`NestFactory.createApplicationContext(WorkerModule)` без HTTP), щоб масштабувати API і фонову обробку незалежно.

---

## 15. Надійність фонових задач

Черга гарантує «хоча б один раз» (at-least-once), а не «рівно один раз». Задача, воркер якої впав після відправлення листа, але до позначення `completed`, виконається знову. Тому:

- **Ідемпотентні обробники.** Перед дією перевіряють, чи вона вже зроблена (запис у базі з унікальним ключем, ідентифікатор ідемпотентності в платіжному шлюзі).
- **`jobId` для дедуплікації** на вході — щоб та сама бізнес-дія не потрапила в чергу двічі.
- **Outbox.** Якщо задачу треба поставити разом зі зміною в базі, запис про неї кладуть у таблицю outbox у тій самій транзакції, а окремий процес переносить записи в чергу. Інакше можливі обидва збої: зміна закомічена, а задача не додана (впав між кроками), або задача додана, а транзакція відкотилась.
- **Обмеження повторів і `failed` як сигнал.** Після вичерпання `attempts` задача лежить у `failed` — це «черга мертвих листів», яку треба моніторити й розбирати, а не чистити наосліп.
- **Таймаути на зовнішні виклики** всередині обробника: зависла задача тримає слот паралельності.
- **Корректне завершення.** `app.close()` (чи `enableShutdownHooks` + SIGTERM) дає воркеру дочекатися поточних задач. Довгі задачі розбивають на кроки або зберігають прогрес (`job.updateProgress`), щоб після перезапуску не починати з нуля.
- **Моніторинг.** Кількість `waiting` (черга не встигає?), час очікування окремо від часу виконання, частка `failed`, «тиша» задач розкладу (задача, що перестала запускатися, не кидає помилок).

---

## 16. Як обрати

| Ситуація | Інструмент |
|---|---|
| Після дії оновити кеш, метрику, лог у тому ж процесі | подія |
| Розв'язати модулі, що реагують на ту саму дію, і втрата прийнятна | подія |
| Дія мусить відбутися: лист, вебхук, списання | черга (подія лише ставить задачу) |
| Довга чи важка робота, що не вміщається в HTTP-запит | черга, відповідь `202` + `jobId` |
| Регулярна легка робота на одному екземплярі | `@Cron` / `@Interval` |
| Регулярна робота при кількох екземплярах | `@Cron` + `@OnOneInstance`, або планувальник задач черги |
| Робота, що не має накладатись | `waitForCompletion`, `@WithoutOverlapping` |
| Розклад, що задають користувачі | `SchedulerRegistry` + збереження в базі, або планувальник черги |
| Обмін повідомленнями між сервісами | транспорт мікросервісів чи брокер ([microservices.md](microservices.md)) |

---

## Кілька способів зрозуміти

**1. Як офіс.** Подія — оголошення вголос у кімнаті: всі присутні почули й зреагували, хто не встиг почути (ще не прийшов на роботу — не зареєстрований слухач) чи вийшов (процес упав), той пропустив, і записів не лишилось. Розклад — будильник на столі кожного працівника: якщо працівників троє, дзвонять три будильники. Черга — лоток з дорученнями: доручення лежить, поки хтось його не візьме, а якщо виконавець захворів посеред роботи, доручення повертається в лоток для іншого.

**2. Через питання «що буде, якщо процес упаде зараз?»** Для кожного рядка фонової роботи варто поставити це питання. Подія між `emit` і кінцем асинхронного слухача — втрачена. Задача розкладу посеред виконання — пропущена до наступного запуску. Задача черги — повториться (тож має бути ідемпотентною). Інструмент обирають за тим, яка відповідь прийнятна.

**3. Через зв'язність.** Подія знімає залежність **коду** (сервіс замовлень не імпортує сервіс листів), але не часу й процесу: усе відбувається тут і зараз. Черга знімає ще й залежність у часі та місці: продюсер і воркер можуть бути різними програмами, запущеними в різний час. Розклад знімає залежність від ініціатора: роботу запускає годинник, а не користувач.

**4. Через кількість копій.** На одному екземплярі все просто й «працює». Дві копії застосунку ламають розклад (подвійні запуски) і локальні події (кожна копія бачить лише свої), а черга з самого початку розрахована на багато воркерів. Звідси правило: усе, що має виконатися один раз на систему, а не один раз на процес, потребує спільного сховища — блокувань або черги.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| лист чи платіж у слухачі події | втрачається при падінні, без повторів | подія ставить задачу в чергу |
| `emit` в `onModuleInit` | `false`, слухачі ще не зареєстровані | `waitUntilReady()` в `onApplicationBootstrap` |
| очікування, що `emit` чекає на `async`-слухачів | робота триває після відповіді | `emitAsync`, якщо результат потрібен |
| `suppressErrors: false` з `emit` | необроблене відхилення, падіння процесу | лише з `emitAsync` і `try/catch` |
| `order.*` без `wildcard: true` | слухач не спрацьовує | `forRoot({ wildcard: true })` |
| пріоритет як «охоронець» | наступні слухачі виконуються попри виняток | явна перевірка до `emit` |
| `emit` усередині транзакції | слухачі бачать незакомічені дані, лист при відкаті | публікувати після коміту / outbox |
| `ScheduleModule.forRoot()` у кількох модулях | кожна задача запускається кілька разів | лише в кореневому модулі |
| `@Cron` у request-scoped провайдері | задача не реєструється | singleton-провайдер |
| cron без `timeZone` | запуск у поясі сервера (UTC) | явний `timeZone` |
| довга задача в `@Interval` | накладання запусків | `@WithoutOverlapping`, `waitForCompletion` |
| `@Cron` на кількох екземплярах | дублі вивантажень і листів | `@OnOneInstance` / планувальник черги |
| `InMemoryLockStore` на кількох екземплярах | блокування не діє між процесами | спільне сховище (`LockStore`) |
| воркер не в `providers` | задачі не обробляються | зареєструвати процесор |
| класи й дати в `job.data` | приходять простим об'єктом і рядком | ідентифікатори й JSON-дані |
| неідемпотентний обробник | подвійна дія при повторі | ідемпотентність, `jobId` |
| без обробника `failed` | збої задач тихі | подія `failed`, моніторинг, алерти |
| `waitUntilFinished` в HTTP-обробнику | запит знову чекає на важку роботу | `202` + `jobId` + статус |

## Шпаргалка

```ts
EventEmitterModule.forRoot({ wildcard: true, delimiter: "." })
constructor(private readonly events: EventEmitter2) {}
this.events.emit("order.created", new OrderCreatedEvent(id))
await this.events.emitAsync("doc.uploaded", doc)
@OnEvent("order.created", { async: true, priority: 10, suppressErrors: true })
await readiness.waitUntilReady()
await events.waitFor("cache.ready", 5_000)

ScheduleModule.forRoot()
@Cron("0 30 9 * * 1-5", { name, timeZone: "Europe/Kyiv", waitForCompletion: true, disabled })
@Cron(CronExpression.EVERY_HOUR)  @Interval("name", 10_000)  @Timeout("name", 5_000)
registry.getCronJob(name).stop() / start() / nextDate() / fireOnTick()
registry.addCronJob(name, CronJob.from({ cronTime, onTick, timeZone })); job.start()
registry.addInterval(name, setInterval(fn, ms))  registry.deleteCronJob(name)

LocksModule.forRoot({ ttl: "30s" })
@OnOneInstance({ key })  @WithoutOverlapping({ key })
await locks.withLock(key, async (lock) => ...)  locksContext.fencingToken

BullModule.forRoot({ connection: { host, port }, defaultJobOptions })
BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString, migrate: true } })
BullModule.registerQueue({ name: "emails" })
@InjectQueue("emails") queue: Queue
await queue.add(name, data, { attempts, backoff: { type: "exponential", delay }, delay, priority, jobId, removeOnComplete })
@Processor("emails", { concurrency: 5 }) class P extends WorkerHost { async process(job: Job) {} }
@OnWorkerEvent("failed")  @QueueEventsListener("emails") + @OnQueueEvent("completed")
throw new UnrecoverableError("bad input")
@Processor({ name, scope: Scope.REQUEST }) + @Inject(JOB_REF) job: Job
await queue.upsertJobScheduler(id, { pattern, tz } | { every }, { name, data })
```

```text
подія: синхронний виклик слухачів у процесі; без збереження, повторів, транзакцій
emit → true/false; помилки слухачів логуються; async-слухачі не очікуються
слухачі реєструються в onApplicationBootstrap
розклад: у кожному процесі; forRoot один раз; помилки логуються; накладання можливі
кілька екземплярів → @nestjs/locks зі спільним сховищем або розклад черги
черга: збережено, повтори, кілька воркерів, at-least-once → ідемпотентність
job.data — JSON; один процесор на чергу; switch за job.name
```

## Задачі для закріплення

### Рівень 1. Події

**1.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

class PasswordChanged {
  constructor(public readonly userId: number) {}
}

class SecurityMailer {
  @OnEvent("password.changed")
  notify(event: PasswordChanged) {
    console.log("mail to user", event.userId);
  }
}

@Injectable()
class AuditLog {
  @OnEvent("password.changed")
  record(event: PasswordChanged) {
    console.log("audit", event.userId);
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [AuditLog] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(EventEmitter2).emit("password.changed", new PasswordChanged(7)));
console.log(app.get(EventEmitter2).emit("password.reset", new PasswordChanged(7)));
await app.close();
```

**2.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class CartListeners {
  @OnEvent("cart.checkout")
  applyDiscount(cart: { total: number }) {
    cart.total = cart.total * 0.9;
  }

  @OnEvent("cart.checkout")
  charge(cart: { total: number }) {
    console.log("charging", cart.total);
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [CartListeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cart = { total: 200 };
app.get(EventEmitter2).emit("cart.checkout", cart);
console.log("after emit", cart.total);
await app.close();
```

**3.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class ReportListener {
  @OnEvent("report.requested")
  async build(id: number) {
    console.log("build start", id);
    await new Promise((resolve) => setTimeout(resolve, 30));
    console.log("build done", id);
    return `report-${id}`;
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [ReportListener] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
console.log("emit:", events.emit("report.requested", 1));
console.log("emitAsync:", await events.emitAsync("report.requested", 2));
await app.close();
```

**4.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class StockListeners {
  @OnEvent("stock.low")
  async reorder() {
    throw new Error("supplier api 503");
  }

  @OnEvent("stock.low")
  alert() {
    return "alert sent";
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [StockListeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const results = await app.get(EventEmitter2).emitAsync("stock.low", { sku: "A1" });
console.log(results);
await app.close();
```

**5.** Що виведе програма?

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class ConfigLoader implements OnModuleInit {
  constructor(private readonly events: EventEmitter2) {}

  async onModuleInit() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    console.log("config.loaded delivered:", this.events.emit("config.loaded", { theme: "dark" }));
  }
}

@Injectable()
class ThemeService {
  theme = "light";

  @OnEvent("config.loaded")
  apply(config: { theme: string }) {
    this.theme = config.theme;
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [ConfigLoader, ThemeService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("theme:", app.get(ThemeService).theme);
await app.close();
```

**6.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class Listeners {
  @OnEvent("invoice.*")
  anyInvoice() {
    console.log("invoice.* fired");
  }

  @OnEvent("invoice.paid")
  paid() {
    console.log("invoice.paid fired");
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [Listeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
events.emit("invoice.paid");
console.log("---");
events.emit("invoice.*");
await app.close();
```

**7.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class Listeners {
  @OnEvent("user.*")
  oneSegment() {
    console.log("  user.*");
  }

  @OnEvent("user.**")
  anySegments() {
    console.log("  user.**");
  }

  @OnEvent(["user", "profile", "updated"])
  exact() {
    console.log("  [user, profile, updated]");
  }
}

@Module({ imports: [EventEmitterModule.forRoot({ wildcard: true })], providers: [Listeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
for (const name of ["user.created", "user.profile.updated", "user"]) {
  console.log(name);
  events.emit(name);
}
await app.close();
```

**8.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class Listeners {
  @OnEvent("deploy.finished", { priority: -1 })
  cleanup() {
    console.log("cleanup");
  }

  @OnEvent("deploy.finished", { async: true, priority: 100 })
  slack() {
    console.log("slack");
  }

  @OnEvent("deploy.finished")
  metrics() {
    console.log("metrics");
  }

  @OnEvent("deploy.finished", { priority: 5 })
  cache() {
    console.log("cache purge");
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [Listeners] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(EventEmitter2).emit("deploy.finished");
console.log("emit returned");
await new Promise((resolve) => setTimeout(resolve, 10));
await app.close();
```

**9.** Що поверне сервер і що виведе програма?

```ts
import { Body, Controller, Injectable, Module, Post } from "@nestjs/common";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

const db: { id: number; email: string }[] = [];

@Injectable()
class WelcomeMailer {
  @OnEvent("user.created")
  send(user: { id: number; email: string }) {
    console.log("welcome mail to", user.email, "| user in db:", db.some((u) => u.id === user.id));
  }
}

@Controller("users")
class UsersController {
  constructor(private readonly events: EventEmitter2) {}

  @Post()
  create(@Body("email") email: string) {
    const user = { id: db.length + 1, email };
    this.events.emit("user.created", user);
    if (!email.includes("@")) throw new Error("invalid email");
    db.push(user);
    return user;
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], controllers: [UsersController], providers: [WelcomeMailer] })
class AppModule {}
```

```http
POST /users {"email": "ann@example.com"}
POST /users {"email": "not-an-email"}
```

**10.** Що виведе програма?

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class SingletonCounter {
  handled: string[] = [];

  @OnEvent("file.uploaded")
  track(name: string) {
    this.handled.push(name);
    console.log("singleton sees", this.handled);
  }
}

@Injectable({ scope: Scope.REQUEST })
class ScopedCounter {
  handled: string[] = [];

  @OnEvent("file.uploaded")
  track(name: string) {
    this.handled.push(name);
    console.log("scoped sees", this.handled);
  }
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [SingletonCounter, ScopedCounter] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
events.emit("file.uploaded", "a.png");
events.emit("file.uploaded", "b.png");
await new Promise((resolve) => setTimeout(resolve, 20));
await app.close();
```

**11.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class Indexer {
  @OnEvent("product.saved")
  async reindex(id: number) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    this.events.emit("index.updated", id);
  }

  constructor(private readonly events: EventEmitter2) {}
}

@Module({ imports: [EventEmitterModule.forRoot()], providers: [Indexer] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const events = app.get(EventEmitter2);
const updated = events.waitFor("index.updated", 500);
events.emit("product.saved", 42);
console.log("index updated for", await updated);
try {
  await events.waitFor("index.rebuilt", 50);
} catch (e) {
  console.log((e as Error).message);
}
await app.close();
```

### Рівень 2. Розклад і блокування

**12.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Interval, ScheduleModule, Timeout } from "@nestjs/schedule";

const log: string[] = [];

@Injectable()
class Jobs {
  constructor() {
    log.push("constructor");
  }

  onModuleInit() {
    log.push("onModuleInit");
  }

  @Timeout(0)
  immediately() {
    log.push("timeout fired");
  }

  @Interval(1_000)
  everySecond() {
    log.push("interval fired");
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [Jobs] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
log.push("app created");
await new Promise((resolve) => setTimeout(resolve, 30));
await app.close();
console.log(log);
```

**13.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Cron, ScheduleModule, SchedulerRegistry } from "@nestjs/schedule";

@Injectable()
class Billing {
  @Cron("0 0 2 1 * *", { name: "monthly-invoices", timeZone: "Asia/Tokyo" })
  invoices() {}

  @Cron("0 15 10 * * 1-5", { name: "weekday-digest", timeZone: "UTC" })
  digest() {}
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [Billing] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const registry = app.get(SchedulerRegistry);
const invoices = registry.getCronJob("monthly-invoices").nextDates(2).map((d) => d.toUTC().toFormat("d HH:mm"));
const digest = registry.getCronJob("weekday-digest").nextDates(6).map((d) => d.toFormat("ccc"));
console.log(invoices, new Set(digest));
await app.close();
```

**14.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Interval, ScheduleModule } from "@nestjs/schedule";

let attempts = 0;

@Injectable()
class Sync {
  @Interval(40)
  async pull() {
    attempts++;
    if (attempts <= 2) throw new Error(`upstream failed #${attempts}`);
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [Sync] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await new Promise((resolve) => setTimeout(resolve, 190));
await app.close();
console.log("attempts:", attempts);
```

**15.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Interval, ScheduleModule } from "@nestjs/schedule";

const runs: Record<string, number> = {};

@Injectable()
class CleanupJob {
  @Interval(100)
  purge() {
    runs.purge = (runs.purge ?? 0) + 1;
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [CleanupJob], exports: [CleanupJob] })
class CleanupModule {}

@Module({ imports: [CleanupModule] })
class UsersModule {}

@Module({ imports: [CleanupModule] })
class OrdersModule {}

@Module({ imports: [ScheduleModule.forRoot(), UsersModule, OrdersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await new Promise((resolve) => setTimeout(resolve, 250));
await app.close();
console.log(runs);
```

**16.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Interval, ScheduleModule } from "@nestjs/schedule";
import { LocksModule, WithoutOverlapping } from "@nestjs/locks";

const stats = { plain: { active: 0, max: 0, runs: 0 }, guarded: { active: 0, max: 0, runs: 0 } };

async function slowSync(kind: "plain" | "guarded") {
  const s = stats[kind];
  s.runs++;
  s.active++;
  s.max = Math.max(s.max, s.active);
  await new Promise((resolve) => setTimeout(resolve, 100));
  s.active--;
}

@Injectable()
class Jobs {
  @Interval(25)
  plain() {
    return slowSync("plain");
  }

  @Interval(25)
  @WithoutOverlapping({ key: "guarded-sync" })
  guarded() {
    return slowSync("guarded");
  }
}

@Module({ imports: [ScheduleModule.forRoot(), LocksModule.forRoot()], providers: [Jobs] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await new Promise((resolve) => setTimeout(resolve, 330));
await app.close();
console.log(`plain: max ${stats.plain.max} parallel; guarded: max ${stats.guarded.max} parallel, fewer runs: ${stats.guarded.runs < stats.plain.runs}`);
```

**17.** Що виведе програма?

```ts
import { INestApplicationContext, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ScheduleModule, SchedulerRegistry, Cron } from "@nestjs/schedule";
import { LocksModule, OnOneInstance } from "@nestjs/locks";

const sent: number[] = [];

@Injectable()
class Reminders {
  static count = 0;
  readonly instance = ++Reminders.count;

  @Cron("0 0 9 * * *", { name: "reminders" })
  @OnOneInstance({ key: "reminders" })
  async send() {
    sent.push(this.instance);
  }
}

@Module({ imports: [ScheduleModule.forRoot(), LocksModule.forRoot()], providers: [Reminders] })
class AppModule {}

const instances: INestApplicationContext[] = [];
for (let i = 0; i < 3; i++) instances.push(await NestFactory.createApplicationContext(AppModule));
await Promise.all(instances.map((app) => app.get(SchedulerRegistry).getCronJob("reminders").fireOnTick()));
await new Promise((resolve) => setTimeout(resolve, 50));
console.log("reminder batches sent by instances:", sent);
for (const app of instances) await app.close();
```

**18.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Locks, LocksModule } from "@nestjs/locks";

@Injectable()
class ExportService {
  constructor(private readonly locks: Locks) {}

  async runExport(caller: string) {
    const lock = await this.locks.acquire("invoice-export");
    if (!lock) return `${caller}: skipped, export already running`;
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return `${caller}: exported with token ${lock.fencingToken}`;
    } finally {
      await lock.release();
    }
  }
}

@Module({ imports: [LocksModule.forRoot()], providers: [ExportService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const service = app.get(ExportService);
console.log(await Promise.all([service.runExport("cron"), service.runExport("admin button")]));
console.log(await service.runExport("admin button, later"));
await app.close();
```

**19.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Cron, ScheduleModule, SchedulerRegistry } from "@nestjs/schedule";

let runs = 0;

@Injectable()
class Backup {
  @Cron("0 0 3 * * *", { name: "backup", disabled: true })
  run() {
    runs++;
  }
}

@Module({ imports: [ScheduleModule.forRoot()], providers: [Backup] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const job = app.get(SchedulerRegistry).getCronJob("backup");
console.log("active:", job.isActive, "last run:", job.lastDate());
await job.fireOnTick();
console.log("runs after fireOnTick:", runs, "active:", job.isActive);
job.start();
console.log("active after start:", job.isActive);
job.stop();
await app.close();
```

**20.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Locks, LocksContext, LocksModule } from "@nestjs/locks";

@Injectable()
class StockWriter {
  private lastToken = 0;
  readonly writes: string[] = [];

  write(value: number, token: number) {
    if (token < this.lastToken) {
      this.writes.push(`rejected ${value} (token ${token} < ${this.lastToken})`);
      return;
    }
    this.lastToken = token;
    this.writes.push(`stored ${value} (token ${token})`);
  }
}

@Injectable()
class Reconciler {
  constructor(private readonly locks: Locks, private readonly context: LocksContext, private readonly writer: StockWriter) {}

  async reconcile(value: number) {
    return this.locks.withLock("stock", async () => {
      const token = this.context.fencingToken!;
      return async () => this.writer.write(value, token);
    });
  }
}

@Module({ imports: [LocksModule.forRoot()], providers: [StockWriter, Reconciler] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const reconciler = app.get(Reconciler);
const paused = await reconciler.reconcile(100);
const fresh = await reconciler.reconcile(250);
await fresh();
await paused();
console.log(app.get(StockWriter).writes);
await app.close();
```

### Рівень 3. Черги

**21.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

@Processor("thumbnails")
class ThumbnailsProcessor extends WorkerHost {
  async process(job: Job<{ file: string }>) {
    return `thumb-${job.data.file}`;
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "thumbnails" }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("thumbnails"));
await queue.add("resize", { file: "cat.png" });
await new Promise((resolve) => setTimeout(resolve, 300));
console.log(await queue.getJobCounts("waiting", "active", "completed"));
await app.close();
```

**22.** Що станеться під час запуску?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, InjectQueue } from "@nestjs/bullmq";
import { Queue, createPostgresBackend } from "bullmq";

@Injectable()
class NotificationsService {
  constructor(@InjectQueue("notifications") private readonly queue: Queue) {}
}

@Module({ providers: [NotificationsService] })
class NotificationsModule {}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "notifications" }),
    NotificationsModule,
  ],
})
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**23.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, OnWorkerEvent, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

let calls = 0;

@Processor("webhooks")
class WebhooksProcessor extends WorkerHost {
  async process(job: Job<{ url: string }>) {
    calls++;
    if (calls < 3) throw new Error(`HTTP 502 from ${job.data.url}`);
    return "delivered";
  }

  @OnWorkerEvent("failed")
  failed(job: Job, error: Error) {
    console.log(`attempt ${job.attemptsMade}: ${error.message}`);
  }

  @OnWorkerEvent("completed")
  completed(job: Job, result: string) {
    console.log(`completed after ${job.attemptsMade} attempts: ${result}`);
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "webhooks" }),
  ],
  providers: [WebhooksProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("webhooks"));
await queue.add("deliver", { url: "https://partner.example/hook" });
await queue.add("deliver-with-retries", { url: "https://partner.example/hook" }, { attempts: 4, backoff: { type: "fixed", delay: 30 } });
await new Promise((resolve) => setTimeout(resolve, 600));
console.log(await queue.getJobCounts("completed", "failed"));
await app.close();
```

**24.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

const order: string[] = [];

@Processor("support")
class SupportProcessor extends WorkerHost {
  async process(job: Job) {
    order.push(job.name);
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "support" }),
  ],
  providers: [SupportProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("support"));
await queue.pause();
await queue.add("free-1", {});
await queue.add("vip", {}, { priority: 1 });
await queue.add("free-2", {});
await queue.add("enterprise", {}, { priority: 2 });
await queue.add("free-3", {}, { lifo: true });
await queue.resume();
await new Promise((resolve) => setTimeout(resolve, 400));
console.log(order);
await app.close();
```

**25.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

let charges = 0;

@Processor("payments")
class PaymentsProcessor extends WorkerHost {
  async process(job: Job<{ orderId: number; amount: number }>) {
    charges++;
    return `charged ${job.data.amount} for order ${job.data.orderId}`;
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "payments" }),
  ],
  providers: [PaymentsProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("payments"));
const clicks = [100, 100, 120];
for (const amount of clicks) {
  const job = await queue.add("charge", { orderId: 501, amount }, { jobId: "charge-order-501" });
  console.log("add returned", job.id, job.data.amount);
}
await new Promise((resolve) => setTimeout(resolve, 300));
const stored = await queue.getJob("charge-order-501");
console.log(stored?.returnvalue, "charges:", charges);
await app.close();
```

**26.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

class ExportJob {
  constructor(public readonly userId: number, public readonly from: Date, public readonly filters: Map<string, string>) {}
}

@Processor("exports")
class ExportsProcessor extends WorkerHost {
  async process(job: Job<ExportJob>) {
    const { from, filters } = job.data;
    return { fromType: typeof from, filters, sameClass: job.data instanceof ExportJob };
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "exports" }),
  ],
  providers: [ExportsProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("exports"));
const job = await queue.add("csv", new ExportJob(1, new Date("2026-11-01T00:00:00Z"), new Map([["status", "paid"]])));
await new Promise((resolve) => setTimeout(resolve, 300));
console.log((await queue.getJob(job.id!))?.returnvalue);
await app.close();
```

**27.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, UnrecoverableError, createPostgresBackend } from "bullmq";

let calls = 0;

@Processor("imports")
class ImportsProcessor extends WorkerHost {
  async process(job: Job<{ rows: unknown }>) {
    calls++;
    if (!Array.isArray(job.data.rows)) throw new UnrecoverableError("rows must be an array");
    throw new Error("database busy");
  }
}

@Module({
  imports: [
    BullModule.forRoot({
      backendFactory: createPostgresBackend,
      connection: { connectionString: process.env.DATABASE_URL, migrate: true },
      defaultJobOptions: { attempts: 3 },
    }),
    BullModule.registerQueue({ name: "imports" }),
  ],
  providers: [ImportsProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("imports"));
await queue.add("malformed", { rows: "oops" });
await new Promise((resolve) => setTimeout(resolve, 300));
console.log("calls after malformed:", calls);
await queue.add("busy", { rows: [] });
await new Promise((resolve) => setTimeout(resolve, 400));
const failed = await queue.getJobs(["failed"]);
console.log("calls total:", calls, failed.map((j) => `${j.name}: ${j.failedReason} (${j.attemptsMade})`).sort());
await app.close();
```

**28.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

let active = 0;
let maxActive = 0;

async function track() {
  active++;
  maxActive = Math.max(maxActive, active);
  await new Promise((resolve) => setTimeout(resolve, 60));
  active--;
}

@Processor("scrape")
class SerialProcessor extends WorkerHost {
  async process() {
    await track();
  }
}

@Processor("scrape-parallel", { concurrency: 4 })
class ParallelProcessor extends WorkerHost {
  async process() {
    await track();
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "scrape" }, { name: "scrape-parallel" }),
  ],
  providers: [SerialProcessor, ParallelProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
for (let i = 0; i < 6; i++) await app.get<Queue>(getQueueToken("scrape")).add("page", { i });
await new Promise((resolve) => setTimeout(resolve, 600));
console.log("default concurrency, max parallel:", maxActive);
maxActive = 0;
for (let i = 0; i < 8; i++) await app.get<Queue>(getQueueToken("scrape-parallel")).add("page", { i });
await new Promise((resolve) => setTimeout(resolve, 600));
console.log("concurrency 4, max parallel:", maxActive);
await app.close();
```

**29.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

@Processor("media")
class MediaProcessor extends WorkerHost {
  async process(job: Job<{ id: number }>) {
    switch (job.name) {
      case "transcode":
        return `transcoded ${job.data.id}`;
      case "thumbnail":
        return `thumbnail for ${job.data.id}`;
      default:
        throw new Error(`unknown job ${job.name}`);
    }
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "media" }),
  ],
  providers: [MediaProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("media"));
await queue.add("transcode", { id: 1 });
await queue.add("thumbnail", { id: 1 });
await queue.add("transcod", { id: 2 });
await new Promise((resolve) => setTimeout(resolve, 400));
console.log((await queue.getJobs(["completed"])).map((j) => j.returnvalue).sort());
console.log((await queue.getJobs(["failed"])).map((j) => j.failedReason));
await app.close();
```

**30.** Що виведе програма?

```ts
import { Module, OnApplicationBootstrap } from "@nestjs/common";
import { Injectable } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, InjectQueue, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Queue, createPostgresBackend } from "bullmq";

@Processor("digest")
class DigestProcessor extends WorkerHost {
  async process() {}
}

@Injectable()
class DigestScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue("digest") private readonly queue: Queue) {}

  async onApplicationBootstrap() {
    await this.queue.add("weekly", {}, { repeat: { pattern: "0 0 9 * * 1" } } as never).catch((e: Error) => console.log("add with repeat:", e.message.slice(0, 40)));
    await this.queue.upsertJobScheduler("weekly-digest", { pattern: "0 0 9 * * 1", tz: "Europe/Kyiv" }, { name: "weekly" });
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "digest" }),
  ],
  providers: [DigestProcessor, DigestScheduler],
})
class AppModule {}

for (let restart = 1; restart <= 3; restart++) {
  const app = await NestFactory.createApplicationContext(AppModule);
  const schedulers = await app.get<Queue>(getQueueToken("digest")).getJobSchedulers();
  console.log(`after start ${restart}:`, schedulers.map((s) => `${s.key} ${s.pattern} ${s.tz}`));
  await app.close();
}
```

**31.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

let processed = 0;

@Processor("receipts")
class ReceiptsProcessor extends WorkerHost {
  async process() {
    processed++;
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "receipts" }),
  ],
  providers: [ReceiptsProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("receipts"));
await queue.add("kept", {}, { jobId: "receipt-1" });
await queue.add("removed", {}, { jobId: "receipt-2", removeOnComplete: true });
await new Promise((resolve) => setTimeout(resolve, 300));
await queue.add("kept-again", {}, { jobId: "receipt-1" });
await queue.add("removed-again", {}, { jobId: "receipt-2", removeOnComplete: true });
await new Promise((resolve) => setTimeout(resolve, 300));
console.log("processed:", processed, "completed kept:", (await queue.getJobs(["completed"])).map((j) => j.name));
await app.close();
```

**32.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
import { Job, Queue, createPostgresBackend } from "bullmq";

const t0 = Date.now();
const log: string[] = [];

@Processor("reminders")
class RemindersProcessor extends WorkerHost {
  async process(job: Job) {
    log.push(`${job.name} after ~${Math.round((Date.now() - t0) / 100) * 100} ms`);
  }
}

@Module({
  imports: [
    BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
    BullModule.registerQueue({ name: "reminders" }),
  ],
  providers: [RemindersProcessor],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const queue = app.get<Queue>(getQueueToken("reminders"));
const late = await queue.add("in-400ms", {}, { delay: 400 });
await queue.add("now", {});
await new Promise((resolve) => setTimeout(resolve, 150));
console.log("state of delayed job:", await late.getState());
await new Promise((resolve) => setTimeout(resolve, 500));
console.log(log);
await app.close();
```

### Рівень 4. Питання

**33.** Чим подія в `@nestjs/event-emitter` відрізняється від задачі в черзі, і як поєднати їх, щоб після оформлення замовлення надійно надіслати лист?

**34.** Чому `@Cron` у застосунку з кількома екземплярами — проблема, і які є рішення з їхніми недоліками?

**35.** Що означає «at-least-once» для черги і як написати ідемпотентний обробник?

**36.** Чому задача розкладу, що перестала запускатися, небезпечніша за задачу, що падає, і як це помітити?

**37.** Коли варто виносити воркери черги в окремий застосунок чи процес?

**38.** Як тестувати код з подіями, розкладом і чергами?

### Рівень 5. Практика

**39.** Напишіть доменну подію `OrderPlaced` (клас з `orderId` і `total`) і два слухачі: `LoyaltyListener` нараховує бали (1 бал за кожні 10 одиниць суми) в мапі `points`, а `LargeOrderListener` з пріоритетом 10 друкує `large order <id>` для сум від 1000. Сервіс `OrdersService.place(id, total)` публікує подію через `emitAsync` і повертає кількість слухачів, що відпрацювали. Перевірте двома замовленнями: 250 і 1500.

**40.** Напишіть `CacheInvalidator`, що слухає всі події `product.**` (з `wildcard: true`) і видаляє з мапи-кешу ключ `product:<id>`, де `id` береться з корисного навантаження, а також друкує назву події. Перевірте: заповніть кеш ключами `product:1` і `product:2`, опублікуйте `product.price.changed` для 1 і `user.updated` для 2, виведіть ключі, що лишились.

**41.** Напишіть сервіс `SessionCleanup` з методом `purge()`, позначеним `@Cron("0 */15 * * * *", { name: "session-cleanup" })`, що видаляє з масиву сесії з `expiresAt` у минулому й повертає кількість видалених. Протестуйте без очікування годинника: отримайте задачу з `SchedulerRegistry`, викличте `fireOnTick()`, виведіть кількість сесій до й після, а також наступні три запуски у форматі `HH:mm` (UTC). Час «зараз» для сесій зафіксуйте змінною.

**42.** Напишіть сервіс `TenantReports`, що в `onApplicationBootstrap` створює через `SchedulerRegistry` cron-задачі для тенантів з «бази» (`[{ tenant: "acme", cron: "0 0 8 * * *" }, { tenant: "globex", cron: "0 0 18 * * 5" }]`) з іменами `report:<tenant>`, і метод `reschedule(tenant, cron)`, що безпечно замінює розклад (видаляє стару задачу, створює нову). Виведіть назви задач, змініть розклад `acme` на `"0 30 7 * * *"` і виведіть наступний запуск `acme` у форматі `HH:mm` (часовий пояс UTC).

**43.** Напишіть HTTP API фонової генерації звітів: `POST /reports` додає задачу `render` у чергу `reports` з `jobId` `report-<name>` (BullMQ не приймає `:` у власних ідентифікаторах) і повертає `202` з `{ jobId }`; `GET /reports/:id` повертає `{ state, result }` задачі (`404`, якщо задачі немає). Процесор повертає `"<name>.pdf"`. Перевірте: створення, повторне створення того самого звіту, статус одразу й після паузи, запит неіснуючої задачі.

**44.** Напишіть процесор черги `sms` з `defaultJobOptions: { attempts: 4, backoff: { type: "exponential", delay: 20 } }`, що імітує шлюз: номери, що починаються з `+000`, — невалідні (`UnrecoverableError`), а решта перші два рази падають з «gateway timeout». Через `@OnWorkerEvent("failed")` збирайте журнал `<name>#<attemptsMade>`. Додайте задачі `valid` і `invalid`, дочекайтесь і виведіть журнал (відсортований), стани задач і результат `valid`.

**45.** Напишіть ідемпотентний процесор `welcome-emails`: перед «надсиланням» він перевіряє множину `sentFor` (як таблицю з унікальним ключем) і, якщо лист для `userId` уже надіслано, повертає `"already sent"`. Змоделюйте збій «після надсилання, до завершення»: при першій спробі для користувача 1 процесор додає `userId` у `sentFor`, а потім кидає помилку. Задачі мають `attempts: 3`. Виведіть кількість фактично надісланих листів і результати задач.

**46.** Напишіть процесор `audit` з `scope: Scope.REQUEST`, що отримує поточну задачу через `JOB_REF` у request-scoped сервісі `AuditContext` (метод `actor()` повертає `job.data.actor`), і пише в журнал рядок `<actor>: <job.name>`. Також порахуйте кількість створених екземплярів процесора. Додайте три задачі від двох користувачів і виведіть журнал (відсортований) і кількість екземплярів.

**47.** Напишіть сервіс `SignupService.register(email)`, що додає в чергу `emails` задачу `welcome` з даними `{ email }`, `attempts: 5` і `jobId` `welcome-<email>`. Протестуйте його модульно з `Test.createTestingModule`, підмінивши чергу через `getQueueToken("emails")` об'єктом з функцією `add`, що записує свої аргументи. Сховище черги при цьому не потрібне. Виведіть записані аргументи.

**48.** Напишіть сервіс `CheckoutService.complete(orderId)`, що публікує подію `checkout.completed` через `emitAsync` і повертає масив результатів слухачів. Слухачі: `InventoryListener` (повертає `"reserved <id>"`), `InvoiceListener` з `suppressErrors: false`, що для замовлення 13 кидає `Error("invoice service down")`, інакше повертає `"invoiced <id>"`. Сервіс має перехоплювати помилку й повертати `{ ok: false, error }`. Перевірте замовлення 7 і 13.

**49.** Напишіть задачу розкладу `PriceSync.sync()` з `@Cron("* * * * * *", { name: "price-sync", waitForCompletion: true })`, що триває 1500 мс і рахує запуски та максимальну кількість одночасних виконань. Через 3500 мс після старту виведіть, чи запусків менше, ніж тіків годинника (3), і максимальну паралельність.

**50.** Напишіть адмінський маршрут `POST /admin/queues/:name/pause` і `POST /admin/queues/:name/resume` для черги `exports` (невідома назва → `404`), а також `GET /admin/queues/exports` з `{ paused, counts }`, де `counts` — кількості `waiting` і `completed`. Процесор нічого не робить. Перевірте: пауза, додавання двох задач через `POST /exports`, статус, відновлення, статус після паузи.

### Відповіді

1. Результат:

   ```text
   ▶ audit 7
   ▶ true
   ▶ false
   ```
   Слухачі шукаються лише серед провайдерів і контролерів модулів. `SecurityMailer` не зареєстрований — його `@OnEvent` нічого не слухає, і лист про зміну пароля мовчки не надсилається. `emit` повертає `true`, бо був хоча б один слухач (`AuditLog`), і `false` для події без слухачів. Перевірка «чи хтось слухає» за результатом `emit` не допомагає знайти загублений слухач, якщо поруч є інший.

2. Результат:

   ```text
   ▶ charging 180
   ▶ after emit 180
   ```
   Корисне навантаження передається посиланням, а слухачі виконуються послідовно в порядку реєстрації. Перший слухач змінив об'єкт — другий і код після `emit` бачать змінене значення. Бізнес-логіка, розмазана по слухачах, що змінюють спільний об'єкт, залежить від порядку їхнього оголошення. Події мають бути незмінними повідомленнями «що сталося», а не каналом для обчислень.

3. Результат:

   ```text
   ▶ build start 1
   ▶ emit: true
   ▶ build start 2
   ▶ build done 1
   ▶ build done 2
   ▶ emitAsync: [ 'report-2' ]
   ```
   `emit` викликає асинхронний слухач, але не чекає на нього: «build start 1» друкується синхронно, а «build done 1» — пізніше, вже під час `emitAsync`. `emitAsync` чекає на всі слухачі й повертає масив їхніх результатів. Якби програма закрилась одразу після `emit`, друга половина першого звіту могла б не виконатися.

4. Результат:

   ```text
   ▶ [ undefined, 'alert sent' ]
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Event] supplier api 503
   ```
   За замовчуванням (`suppressErrors: true`) Nest перехоплює виняток слухача і логує його, тож `emitAsync` не відхиляється, а на місці результату невдалого слухача стоїть `undefined`. Той, хто публікує подію, може відрізнити збій лише за відсутністю результату — тобто фактично не може. Повторного замовлення у постачальника не буде.

5. Результат:

   ```text
   ▶ config.loaded delivered: false
   ▶ theme: light
   ```
   Слухачі реєструються в `onApplicationBootstrap`, а всі `onModuleInit` виконуються раніше — навіть асинхронні, з `await`. Подію опубліковано, коли слухачів ще немає: `emit` повертає `false`, тема лишається світлою. Події при старті публікують в `onApplicationBootstrap` після `await readiness.waitUntilReady()`.

6. Результат:

   ```text
   ▶ invoice.paid fired
   ▶ ---
   ▶ invoice.* fired
   ```
   Без `wildcard: true` зірочка — звичайний символ у назві: слухач `invoice.*` реагує лише на подію, буквально названу `invoice.*`. Шаблони вмикаються опцією `EventEmitterModule.forRoot({ wildcard: true })`.

7. Результат:

   ```text
   ▶ user.created
   ▶   user.*
   ▶   user.**
   ▶ user.profile.updated
   ▶   [user, profile, updated]
   ▶   user.**
   ▶ user
   ▶   user.**
   ```
   `*` відповідає рівно одному сегменту, `**` — будь-якій кількості, включно з нулем. Тому подія `user` підходить під `user.**`, але не під `user.*`. Назва-масив — ті самі сегменти, тож `["user", "profile", "updated"]` дорівнює `user.profile.updated`. Шаблон `prefix.**` ловить і саму подію `prefix`, що легко пропустити, коли ним рахують лише «дочірні» події.

8. Результат:

   ```text
   ▶ cache purge
   ▶ metrics
   ▶ cleanup
   ▶ emit returned
   ▶ slack
   ```
   Синхронні слухачі йдуть за пріоритетом: 5, потім 0, потім -1. Слухач з `async: true` відкладається на наступний тік, тож виконується після повернення `emit`, попри найвищий пріоритет 100. Пріоритет упорядковує лише слухачів, що стартують синхронно.

9. Результат:

   ```text
   POST /users {"email": "ann@example.com"}
   ▶ welcome mail to ann@example.com | user in db: false
   → 201 {"id":1,"email":"ann@example.com"}
   POST /users {"email": "not-an-email"}
   ▶ welcome mail to not-an-email | user in db: false
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Подію опубліковано до того, як дані збережено, тож слухач бачить стан «ще не в базі», а для другого запиту лист пішов користувачу, якого так і не створено. Те саме відбувається з `emit` усередині транзакції, яку потім відкочено. Подію публікують після того, як зміна остаточно збережена (після коміту), а критичні дії переносять у чергу через outbox.

10. Результат:

   ```text
   ▶ singleton sees [ 'a.png' ]
   ▶ singleton sees [ 'a.png', 'b.png' ]
   ▶ scoped sees [ 'a.png' ]
   ▶ scoped sees [ 'b.png' ]
   ```
   Singleton-слухач — один екземпляр на застосунок: стан у полях накопичується між подіями (і між користувачами, і між паралельними обробками). Request-scoped слухач отримує новий екземпляр на кожну подію — його поля порожні щоразу. Крім того, request-scoped слухачі виконуються асинхронно (екземпляр створюється перед викликом), тож їхній вивід іде після синхронних.

11. Результат:

   ```text
   ▶ index updated for [ 42 ]
   ▶ timeout
   ```
   `waitFor` повертає проміс, що виконується масивом аргументів першої відповідної події, а за таймаутом відхиляється. Його зручно використовувати в тестах, щоб дочекатися побічного ефекту асинхронного слухача, замість довільного `sleep`.

12. `▶ [ 'constructor', 'onModuleInit', 'app created', 'timeout fired' ]`. Задачі запускаються в `onApplicationBootstrap` — після конструкторів і `onModuleInit`, але ще до того, як `createApplicationContext` повернув керування: таймер на 0 мс запланований, однак спрацює лише в наступному тіку, тобто після «app created». `@Interval(1000)` не встиг спрацювати жодного разу: інтервал не виконує задачу одразу при старті, а лише через перший проміжок.

13. `▶ [ '31 17:00', '31 17:00' ] Set(5) { 'Thu', 'Fri', 'Mon', 'Tue', 'Wed' }`. «О 2:00 першого числа за Токіо» — це 17:00 UTC останнього дня попереднього місяця (Токіо — UTC+9), тож у UTC дата «з'їжджає» на інший день. Діапазон `1-5` у полі дня тижня — понеділок…п'ятниця, тож серед наступних шести запусків немає вихідних. Перевірка `nextDates` — швидкий спосіб переконатися, що cron-вираз означає саме те, що задумано.

14. Результат:

   ```text
   ▶ attempts: 4
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Scheduler] Error: upstream failed #1
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Scheduler] Error: upstream failed #2
   ```
   Виняток у задачі розкладу (зокрема відхилений проміс) логується з контекстом `Scheduler` і не зупиняє ні інтервал, ні застосунок — наступні запуски відбуваються за розкладом. Але й сповіщення, крім рядка в лозі, немає: задача може падати щогодини місяцями. Збої задач розкладу потрібно відстежувати окремо (метрики, алерти).

15. `▶ { purge: 4 }`. Модуль `CleanupModule` імпортовано двічі, але він один (модулі — singletons), тож двічі його імпорт задачу не множить. Множить її `ScheduleModule.forRoot()`: він є і в `CleanupModule`, і в `AppModule`, і кожен реєструє всі задачі застосунку. Замість двох запусків за 250 мс — чотири. `forRoot()` імпортують лише в кореневому модулі.

16. `▶ plain: max 4 parallel; guarded: max 1 parallel, fewer runs: true`. Інтервал запускає задачу кожні 25 мс незалежно від того, чи закінчилась попередня (100 мс), тож копії накладаються. `@WithoutOverlapping` пропускає запуски, поки попередній триває: пропущені не ставляться в чергу, а просто не відбуваються, тому запусків менше. Без зареєстрованого сховища `@nestjs/locks` працює в пам'яті, і це захищає лише в межах одного процесу.

17. `▶ reminder batches sent by instances: [ 1, 2, 3 ]`. `@OnOneInstance` захищає лише тоді, коли всі екземпляри ділять сховище блокувань. Тут кожен застосунок має власний `InMemoryLockStore` (жоден `LockStore` не зареєстровано), тож кожен «бере» блокування в себе і всі троє надсилають нагадування. Саме так і поводяться три справжні процеси з налаштуваннями за замовчуванням, тому в продакшені модуль без сховища відмовляється стартувати.

18. Результат:

   ```text
   ▶ [
   ▶   'cron: exported with token 1',
   ▶   'admin button: skipped, export already running'
   ▶ ]
   ▶ admin button, later: exported with token 2
   ```
   `acquire` без `wait` не чекає: якщо блокування зайняте, він одразу повертає `null`, і другий виклик пропускає експорт замість того, щоб запустити його паралельно. Після `release` блокування вільне, і наступний виклик отримує новий, більший `fencingToken`. `finally` гарантує звільнення навіть при винятку (а якщо процес упаде, блокування звільниться після `ttl`).

19. Результат:

   ```text
   ▶ active: false last run: null
   ▶ runs after fireOnTick: 1 active: false
   ▶ active after start: true
   ```
   `disabled: true` реєструє задачу, але не запускає її таймер. `fireOnTick()` виконує обробник напряму, незалежно від того, активна задача чи ні, — так задачу запускають вручну (з адмінського маршруту чи в тесті). `start()` вмикає розклад під час роботи — наприклад, за прапорцем конфігурації.

20. `▶ [ 'stored 250 (token 2)', 'rejected 100 (token 1 < 2)' ]`. Кожен новий власник блокування отримує більший `fencingToken`. Тут перший «процес» узяв блокування, підготував запис і «заснув», а записав уже після того, як другий власник записав свіжіше значення. Сховище, що пам'ятає найбільший побачений токен, відкидає запізнілий запис зі старим токеном. Саме блокування цього не гарантує — гарантує перевірка токена там, куди пишуть.

21. `▶ { waiting: 1, active: 0, completed: 0 }`. Клас з `@Processor` не зареєстровано в `providers`, тож Nest не створює воркера: задача додається і лежить у `waiting`, нічого не відбувається, і помилки немає. Це одна з найчастіших причин «черга не працює».

22. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the NotificationsService (?). Please make sure that the argument "BullQueue_notifications" at index [0] is available in the NotificationsModule module.`. `registerQueue` — звичайний динамічний модуль, що експортує провайдер черги тому модулю, який його імпортував. `AppModule` імпортував чергу, а `NotificationsModule` — ні, тож токен `BullQueue_notifications` у ньому недоступний. `BullModule.registerQueue({ name })` імпортують у тому модулі, де чергу впроваджують.

23. Результат:

   ```text
   ▶ attempt 1: HTTP 502 from https://partner.example/hook
   ▶ attempt 1: HTTP 502 from https://partner.example/hook
   ▶ completed after 2 attempts: delivered
   ▶ { completed: 1, failed: 1 }
   ```
   За замовчуванням `attempts` — 1: перша задача впала один раз і лишилась у `failed` назавжди. Друга мала чотири спроби. Лічильник `calls` спільний, тож перша задача вже «з'їла» одну невдачу: у другої впала лише перша спроба, а друга вдалася (`attemptsMade` — 2). Повтори вмикаються явно — в опціях задачі або в `defaultJobOptions` модуля.

24. `▶ [ 'free-3', 'free-1', 'free-2', 'vip', 'enterprise' ]`. Задачі без пріоритету обробляються раніше за будь-які пріоритетні: «VIP з пріоритетом 1» чекає на всі звичайні. Серед звичайних `lifo: true` ставить задачу на початок, серед пріоритетних менше число — раніше. Щоб VIP справді обходили інших, або всім задачам дають пріоритет (звичайним — більше число), або заводять окрему чергу з окремими воркерами.

25. Результат:

   ```text
   ▶ add returned charge-order-501 100
   ▶ add returned charge-order-501 100
   ▶ add returned charge-order-501 120
   ▶ charged 100 for order 501 charges: 1
   ```
   Задача з наявним `jobId` не додається повторно — подвійне натискання «Оплатити» не дає подвійного списання. Але `add` повертає об'єкт з тими даними, що передали, а не збережену задачу: «add returned … 120» вводить в оману, бо в черзі лишилась сума 100. Перевіряти, що саме збережено, треба через `getJob`. Дедуплікація за `jobId` діє, поки задача існує в черзі; після видалення (`removeOnComplete`) той самий `jobId` знову можна додати.

26. `▶ { filters: {}, fromType: 'string', sameClass: false }`. Дані задачі проходять через JSON: клас втрачається, `Date` стає рядком, а `Map` — порожнім об'єктом (у JSON немає `Map`), тобто фільтри мовчки зникли. Те саме з результатом задачі. У задачу кладуть прості JSON-дані: числа, рядки, масиви, об'єкти, дати — як ISO-рядки, які обробник перетворює назад.

27. Результат:

   ```text
   ▶ calls after malformed: 1
   ▶ calls total: 4 [ 'busy: database busy (3)', 'malformed: rows must be an array (1)' ]
   ```
   `UnrecoverableError` переводить задачу в `failed` після першої спроби, незважаючи на `attempts: 3`, — некоректні дані не стануть коректними від повторів. Звичайна помилка повторюється до вичерпання спроб. Розрізнення «тимчасова / постійна» помилка — обов'язок обробника.

28. Результат:

   ```text
   ▶ default concurrency, max parallel: 1
   ▶ concurrency 4, max parallel: 4
   ```
   За замовчуванням воркер обробляє одну задачу за раз. `concurrency` дозволяє кілька одночасно в тому самому процесі — це прискорює задачі, що чекають на мережу (тут — `setTimeout`), але не допомагає обчислювальним: у них один потік, і паралельність лише чергує їх.

29. Результат:

   ```text
   ▶ [ 'thumbnail for 1', 'transcoded 1' ]
   ▶ [ 'unknown job transcod' ]
   ```
   У BullMQ одна черга — один метод `process`, а типи задач розрізняють за `job.name`. Гілка `default`, що кидає виняток, робить одруківку в назві видимою: задача потрапляє в `failed` з поясненням. Без неї вона «успішно» завершилась би з `undefined`, і помилку ніхто б не помітив.

30. Результат:

   ```text
   ▶ after start 1: [ 'weekly-digest 0 0 9 * * 1 Europe/Kyiv' ]
   ▶ after start 2: [ 'weekly-digest 0 0 9 * * 1 Europe/Kyiv' ]
   ▶ after start 3: [ 'weekly-digest 0 0 9 * * 1 Europe/Kyiv' ]
   ```
   Сучасний BullMQ не приймає опцію `repeat` у `add` — повторювані задачі створюють через `upsertJobScheduler`. Розклад зберігається в самій черзі, а «upsert» за ідентифікатором робить виклик при кожному старті безпечним: після трьох перезапусків (чи трьох екземплярів) розклад один.

31. `▶ processed: 3 completed kept: [ 'kept' ]`. Дедуплікація за `jobId` діє, поки задача є в черзі. Завершена `receipt-1` лишилась у `completed`, тож повторне додавання проігноровано. `receipt-2` видалено одразу після завершення (`removeOnComplete: true`), і той самий ідентифікатор додано й оброблено ще раз. Якщо `jobId` захищає від дублів бізнес-дії, завершені задачі мають зберігатися довше, ніж можливий повтор (`removeOnComplete: { age }`), а обробник однаково має бути ідемпотентним.

32. Результат:

   ```text
   ▶ state of delayed job: delayed
   ▶ [ 'now after ~0 ms', 'in-400ms after ~400 ms' ]
   ```
   Задача з `delay` спершу лежить у стані `delayed` і стає доступною воркеру лише після затримки, тож звичайна задача, додана пізніше, виконується першою. Затримка — найпростіший спосіб відкласти дію («нагадати через годину», «скасувати неоплачене замовлення через 30 хвилин»). Точність залежить від годинників процесів і від того, чи є вільний воркер.

33. Подія — синхронний (чи асинхронний без очікування) виклик функцій у пам'яті поточного процесу: без збереження, без повторів, без зв'язку з транзакцією. Задача в черзі — запис у сховищі, який виконає будь-який воркер, з повторами за `attempts`/`backoff`, що переживає падіння продюсера й воркера (at-least-once). Надійна схема: у транзакції, що створює замовлення, записати рядок в outbox-таблицю (`type: "order.created", payload`); після коміту окремий процес (чи `@Interval` з `@OnOneInstance`) читає outbox і ставить задачу `send-confirmation` у чергу з `jobId`, похідним від ідентифікатора замовлення (дедуплікація), позначаючи рядок обробленим; воркер надсилає лист ідемпотентно (перевіряє, чи лист для цього замовлення вже надіслано). Подія в процесі може бути зручним тригером «після коміту» для швидкого шляху, але не єдиним механізмом: при падінні між комітом і `queue.add` лист загубився б, а outbox цю дірку закриває.

34. `@nestjs/schedule` запускає таймери в кожному процесі, тож N екземплярів виконують кожну задачу N разів: дублі листів, подвійні вивантаження, гонки в базі. Рішення: окремий екземпляр з прапорцем `RUN_JOBS` — простий, але під час розгортання їх може бути два, а падіння саме цього екземпляра зупиняє всі задачі; ключ `SET NX` з TTL у Redis — не захищає від процесу, що «заснув» довше за TTL (GC-пауза, мережа) і прокинувся, вважаючи, що все ще власник; `@nestjs/locks` з `@OnOneInstance` — оренда з поновленням і fencing token у спільному сховищі, автоматичне перебирання після падіння власника, але потребує реалізації `LockStore` на базі чи Redis і уважного використання токена під час запису; планувальник задач черги (`upsertJobScheduler`) — розклад у сховищі черги, задачі створюються один раз і виконуються будь-яким воркером, з повторами, але потрібна інфраструктура черги; зовнішній планувальник (Kubernetes CronJob, хмарний scheduler), що викликає захищений маршрут чи запускає окремий процес, — надійний і видимий, але виносить логіку розкладу з кодового репозиторію застосунку в інфраструктуру.

35. Черга гарантує, що задачу буде виконано хоча б раз, але не рівно раз: воркер може виконати дію і впасти (чи втратити блокування задачі через довгу паузу) до того, як позначить задачу завершеною, — тоді задачу виконає інший воркер повторно. Також повтор відбувається при `attempts > 1`, якщо помилка сталася після частково виконаної дії. Ідемпотентний обробник дає той самий результат при повторному виконанні: перед дією перевіряє, чи її вже зроблено (унікальний ключ у таблиці «надіслані листи», статус замовлення), виконує дію з ключем ідемпотентності у зовнішній системі (платіжні API приймають `Idempotency-Key`), записує результат атомарно з позначкою «зроблено» (вставка з `ON CONFLICT DO NOTHING`), розбиває довгу задачу на кроки зі збереженням прогресу. Дедуплікація `jobId` на вході зменшує дублі, але не замінює ідемпотентності обробника.

36. Задача, що падає, лишає сліди: рядки ERROR у логах, події `failed`, метрики помилок — на них налаштовують алерти. Задача, що перестала запускатися, не робить нічого: процес упав і не піднявся, контейнер переплановано на вузол без задач, у розгортанні змінився cron-вираз чи `disabled`, блокування зависло, черга на паузі. Помилок немає, бо немає виконання, і проблему помічають за наслідками (немає звіту, не надіслано рахунки). Виявляють її моніторингом «тиші»: кожен запуск задачі відзначається (heartbeat у зовнішній сервіс, метрика «час останнього успішного запуску», запис у базі), а алерт спрацьовує, якщо від останнього запуску минуло більше за очікуваний інтервал з запасом. Корисно також перевіряти `nextDate()` задач при старті й логувати розклад, щоб помилки в cron-виразах було видно одразу.

37. Коли робота воркерів конкурує з обробкою HTTP за ресурси: обчислювальні задачі (зображення, PDF, архіви, шифрування) блокують event loop, і API починає відповідати повільно, а сам воркер не встигає поновлювати блокування задач, і ті вважаються застряглими. Коли потрібно масштабувати незалежно: API — за кількістю запитів, воркери — за довжиною черги. Коли воркери мають інші вимоги до середовища (більше пам'яті, GPU, інші секрети) чи інший цикл розгортання. Коли падіння воркера не має зачіпати API. Варіанти: sandboxed processors (`processors: [path]`) — дочірні процеси без DI; окремий застосунок Nest без HTTP (`createApplicationContext(WorkerModule)`) з тим самим кодом сервісів і модулем, що реєструє лише процесори; окремий сервіс. Для невеликих систем з легкими задачами спільний процес простіший і цілком прийнятний.

38. Події: модульні тести слухачів викликають методи напряму як звичайні функції; інтеграційні — створюють `TestingModule` з `EventEmitterModule.forRoot()`, викликають `init()` (слухачі реєструються в `onApplicationBootstrap`), публікують подію через `emitAsync` (щоб дочекатися асинхронних слухачів) або чекають на побічний ефект через `waitFor`. Розклад: не чекати на годинник — отримати задачу з `SchedulerRegistry` і викликати `fireOnTick()` або метод провайдера напряму; cron-вирази перевіряти через `nextDates()`; у e2e-тестах задачі вимикати (`disabled` з конфігурації або не імпортувати `ScheduleModule`), щоб вони не заважали. Блокування: `InMemoryLockStore` за замовчуванням і `ManualLockClock` для керування часом; кілька екземплярів у тесті зі спільним об'єктом сховища. Черги: продюсер тестують з підміненою чергою (`overrideProvider(getQueueToken("name")).useValue({ add: vi.fn() })`) і перевіряють назву, дані й опції задачі; процесор — викликом `process` з фейковим об'єктом `Job`; інтеграційні тести — зі справжнім сховищем (Redis у контейнері чи PostgreSQL) і очікуванням стану задачі.

39. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";
   
   class OrderPlaced {
     static readonly event = "order.placed";
   
     constructor(public readonly orderId: number, public readonly total: number) {}
   }
   
   const points = new Map<number, number>();
   
   @Injectable()
   class LoyaltyListener {
     @OnEvent(OrderPlaced.event)
     award(event: OrderPlaced) {
       points.set(event.orderId, Math.floor(event.total / 10));
       console.log(`points for ${event.orderId}: ${points.get(event.orderId)}`);
     }
   }
   
   @Injectable()
   class LargeOrderListener {
     @OnEvent(OrderPlaced.event, { priority: 10 })
     check(event: OrderPlaced) {
       if (event.total >= 1000) console.log(`large order ${event.orderId}`);
     }
   }
   
   @Injectable()
   class OrdersService {
     constructor(private readonly events: EventEmitter2) {}
   
     async place(orderId: number, total: number) {
       const results = await this.events.emitAsync(OrderPlaced.event, new OrderPlaced(orderId, total));
       return results.length;
     }
   }
   
   @Module({ imports: [EventEmitterModule.forRoot()], providers: [OrdersService, LoyaltyListener, LargeOrderListener] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const orders = app.get(OrdersService);
   console.log("listeners:", await orders.place(1, 250));
   console.log("listeners:", await orders.place(2, 1500));
   await app.close();
   ```

40. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";
   
   const cache = new Map<string, unknown>();
   
   @Injectable()
   class CacheInvalidator {
     constructor(private readonly events: EventEmitter2) {}
   
     @OnEvent("product.**")
     invalidate(payload: { id: number }) {
       const name = (this.events as unknown as { event: string }).event;
       cache.delete(`product:${payload.id}`);
       console.log(`invalidated product:${payload.id} on ${name}`);
     }
   }
   
   @Module({ imports: [EventEmitterModule.forRoot({ wildcard: true })], providers: [CacheInvalidator] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   cache.set("product:1", { price: 10 });
   cache.set("product:2", { price: 20 });
   const events = app.get(EventEmitter2);
   events.emit("product.price.changed", { id: 1 });
   events.emit("user.updated", { id: 2 });
   console.log([...cache.keys()]);
   await app.close();
   ```

41. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Cron, ScheduleModule, SchedulerRegistry } from "@nestjs/schedule";
   
   const now = new Date("2026-12-08T12:00:00Z");
   let sessions = [
     { id: "a", expiresAt: new Date("2026-12-08T11:00:00Z") },
     { id: "b", expiresAt: new Date("2026-12-08T13:00:00Z") },
     { id: "c", expiresAt: new Date("2026-12-07T00:00:00Z") },
   ];
   
   @Injectable()
   class SessionCleanup {
     removed = 0;
   
     @Cron("0 */15 * * * *", { name: "session-cleanup", timeZone: "UTC" })
     purge() {
       const before = sessions.length;
       sessions = sessions.filter((s) => s.expiresAt > now);
       this.removed = before - sessions.length;
       return this.removed;
     }
   }
   
   @Module({ imports: [ScheduleModule.forRoot()], providers: [SessionCleanup] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const job = app.get(SchedulerRegistry).getCronJob("session-cleanup");
   console.log("before:", sessions.length);
   await job.fireOnTick();
   console.log("after:", sessions.length, "removed:", app.get(SessionCleanup).removed);
   console.log(job.nextDates(3).map((d) => d.toUTC().toFormat("mm")).every((m) => ["00", "15", "30", "45"].includes(m)));
   await app.close();
   ```

42. Один з розв'язків:

   ```ts
   import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ScheduleModule, SchedulerRegistry } from "@nestjs/schedule";
   import { CronJob } from "cron";
   
   const tenantSchedules = [
     { tenant: "acme", cron: "0 0 8 * * *" },
     { tenant: "globex", cron: "0 0 18 * * 5" },
   ];
   
   @Injectable()
   class TenantReports implements OnApplicationBootstrap {
     constructor(private readonly registry: SchedulerRegistry) {}
   
     onApplicationBootstrap() {
       for (const { tenant, cron } of tenantSchedules) this.add(tenant, cron);
     }
   
     reschedule(tenant: string, cron: string) {
       const name = `report:${tenant}`;
       if (this.registry.doesExist("cron", name)) this.registry.deleteCronJob(name);
       this.add(tenant, cron);
     }
   
     private add(tenant: string, cron: string) {
       const job = CronJob.from({ cronTime: cron, onTick: () => console.log(`report for ${tenant}`), timeZone: "UTC" });
       this.registry.addCronJob(`report:${tenant}`, job);
       job.start();
     }
   }
   
   @Module({ imports: [ScheduleModule.forRoot()], providers: [TenantReports] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const registry = app.get(SchedulerRegistry);
   console.log([...registry.getCronJobs().keys()]);
   app.get(TenantReports).reschedule("acme", "0 30 7 * * *");
   console.log([...registry.getCronJobs().keys()], registry.getCronJob("report:acme").nextDate().toFormat("HH:mm"));
   await app.close();
   ```

43. Один з розв'язків:

   ```ts
   import { Body, Controller, Get, HttpCode, Module, NotFoundException, Param, Post } from "@nestjs/common";
   import { BullModule, InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
   import { Job, Queue, createPostgresBackend } from "bullmq";
   
   @Processor("reports")
   class ReportsProcessor extends WorkerHost {
     async process(job: Job<{ name: string }>) {
       await new Promise((resolve) => setTimeout(resolve, 100));
       return `${job.data.name}.pdf`;
     }
   }
   
   @Controller("reports")
   class ReportsController {
     constructor(@InjectQueue("reports") private readonly queue: Queue) {}
   
     @Post()
     @HttpCode(202)
     async create(@Body("name") name: string) {
       const job = await this.queue.add("render", { name }, { jobId: `report-${name}` });
       return { jobId: job.id };
     }
   
     @Get(":id")
     async status(@Param("id") id: string) {
       const job = await this.queue.getJob(id);
       if (!job) throw new NotFoundException(`job ${id} not found`);
       return { state: await job.getState(), result: job.returnvalue ?? null };
     }
   }
   
   @Module({
     imports: [
       BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
       BullModule.registerQueue({ name: "reports" }),
     ],
     controllers: [ReportsController],
     providers: [ReportsProcessor],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /reports {"name": "q4-sales"}
   → 202 {"jobId":"report-q4-sales"}
   POST /reports {"name": "q4-sales"}
   → 202 {"jobId":"report-q4-sales"}
   GET /reports/report-q4-sales
   → 200 {"state":"completed","result":"q4-sales.pdf"}
   GET /reports/report-unknown
   → 404 {"message":"job report-unknown not found","error":"Not Found","statusCode":404}
   ```

44. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { BullModule, OnWorkerEvent, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
   import { Job, Queue, UnrecoverableError, createPostgresBackend } from "bullmq";
   
   const failures: string[] = [];
   
   @Processor("sms")
   class SmsProcessor extends WorkerHost {
     async process(job: Job<{ phone: string; text: string }>) {
       if (job.data.phone.startsWith("+000")) throw new UnrecoverableError(`invalid number ${job.data.phone}`);
       if (job.attemptsMade < 2) throw new Error("gateway timeout");
       return `sms to ${job.data.phone}`;
     }
   
     @OnWorkerEvent("failed")
     failed(job: Job) {
       failures.push(`${job.name}#${job.attemptsMade}`);
     }
   }
   
   @Module({
     imports: [
       BullModule.forRoot({
         backendFactory: createPostgresBackend,
         connection: { connectionString: process.env.DATABASE_URL, migrate: true },
         defaultJobOptions: { attempts: 4, backoff: { type: "exponential", delay: 20 } },
       }),
       BullModule.registerQueue({ name: "sms" }),
     ],
     providers: [SmsProcessor],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const queue = app.get<Queue>(getQueueToken("sms"));
   const valid = await queue.add("valid", { phone: "+380501112233", text: "code 1234" });
   const invalid = await queue.add("invalid", { phone: "+0001", text: "code 1234" });
   await new Promise((resolve) => setTimeout(resolve, 700));
   console.log(failures.sort());
   console.log(await (await queue.getJob(valid.id!))?.getState(), await (await queue.getJob(invalid.id!))?.getState());
   console.log((await queue.getJob(valid.id!))?.returnvalue);
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { BullModule, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
   import { Job, Queue, createPostgresBackend } from "bullmq";
   
   const sentFor = new Set<number>();
   let mailsSent = 0;
   
   @Processor("welcome-emails")
   class WelcomeEmailsProcessor extends WorkerHost {
     async process(job: Job<{ userId: number }>) {
       const { userId } = job.data;
       if (sentFor.has(userId)) return "already sent";
       mailsSent++;
       sentFor.add(userId);
       if (userId === 1 && job.attemptsMade === 0) throw new Error("worker crashed after sending");
       return "sent";
     }
   }
   
   @Module({
     imports: [
       BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
       BullModule.registerQueue({ name: "welcome-emails" }),
     ],
     providers: [WelcomeEmailsProcessor],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const queue = app.get<Queue>(getQueueToken("welcome-emails"));
   const first = await queue.add("welcome", { userId: 1 }, { attempts: 3 });
   const second = await queue.add("welcome", { userId: 2 }, { attempts: 3 });
   await new Promise((resolve) => setTimeout(resolve, 500));
   console.log("mails sent:", mailsSent);
   console.log((await queue.getJob(first.id!))?.returnvalue, (await queue.getJob(second.id!))?.returnvalue);
   await app.close();
   ```

46. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module, Scope } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { BullModule, JOB_REF, Processor, WorkerHost, getQueueToken } from "@nestjs/bullmq";
   import { Job, Queue, createPostgresBackend } from "bullmq";
   
   const journal: string[] = [];
   let processors = 0;
   
   @Injectable({ scope: Scope.REQUEST })
   class AuditContext {
     constructor(@Inject(JOB_REF) private readonly job: Job<{ actor: string }>) {}
   
     actor() {
       return this.job.data.actor;
     }
   }
   
   @Processor({ name: "audit", scope: Scope.REQUEST })
   class AuditProcessor extends WorkerHost {
     constructor(private readonly context: AuditContext) {
       super();
       processors++;
     }
   
     async process(job: Job) {
       journal.push(`${this.context.actor()}: ${job.name}`);
     }
   }
   
   @Module({
     imports: [
       BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
       BullModule.registerQueue({ name: "audit" }),
     ],
     providers: [AuditProcessor, AuditContext],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const queue = app.get<Queue>(getQueueToken("audit"));
   await queue.add("login", { actor: "ann" });
   await queue.add("export", { actor: "bob" });
   await queue.add("logout", { actor: "ann" });
   await new Promise((resolve) => setTimeout(resolve, 400));
   console.log(journal.sort(), "processor instances:", processors);
   await app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { Injectable } from "@nestjs/common";
   import { InjectQueue, getQueueToken } from "@nestjs/bullmq";
   import { Test } from "@nestjs/testing";
   import type { Queue } from "bullmq";
   
   @Injectable()
   class SignupService {
     constructor(@InjectQueue("emails") private readonly emails: Queue) {}
   
     async register(email: string) {
       await this.emails.add("welcome", { email }, { attempts: 5, jobId: `welcome-${email}` });
       return { email };
     }
   }
   
   const calls: unknown[][] = [];
   const moduleRef = await Test.createTestingModule({
     providers: [SignupService, { provide: getQueueToken("emails"), useValue: { add: async (...args: unknown[]) => calls.push(args) } }],
   }).compile();
   
   await moduleRef.get(SignupService).register("ann@example.com");
   console.log(calls);
   ```

48. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";
   
   @Injectable()
   class InventoryListener {
     @OnEvent("checkout.completed")
     reserve(orderId: number) {
       return `reserved ${orderId}`;
     }
   }
   
   @Injectable()
   class InvoiceListener {
     @OnEvent("checkout.completed", { suppressErrors: false })
     async invoice(orderId: number) {
       if (orderId === 13) throw new Error("invoice service down");
       return `invoiced ${orderId}`;
     }
   }
   
   @Injectable()
   class CheckoutService {
     constructor(private readonly events: EventEmitter2) {}
   
     async complete(orderId: number) {
       try {
         return { ok: true, results: await this.events.emitAsync("checkout.completed", orderId) };
       } catch (e) {
         return { ok: false, error: (e as Error).message };
       }
     }
   }
   
   @Module({ imports: [EventEmitterModule.forRoot()], providers: [CheckoutService, InventoryListener, InvoiceListener] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const checkout = app.get(CheckoutService);
   console.log(await checkout.complete(7));
   console.log(await checkout.complete(13));
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Cron, ScheduleModule } from "@nestjs/schedule";
   
   @Injectable()
   class PriceSync {
     runs = 0;
     active = 0;
     maxActive = 0;
   
     @Cron("* * * * * *", { name: "price-sync", waitForCompletion: true })
     async sync() {
       this.runs++;
       this.active++;
       this.maxActive = Math.max(this.maxActive, this.active);
       await new Promise((resolve) => setTimeout(resolve, 1_500));
       this.active--;
     }
   }
   
   @Module({ imports: [ScheduleModule.forRoot()], providers: [PriceSync] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   await new Promise((resolve) => setTimeout(resolve, 3_500));
   const sync = app.get(PriceSync);
   console.log("runs:", sync.runs < 3, "max parallel:", sync.maxActive);
   await app.close();
   ```

50. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, NotFoundException, Param, Post } from "@nestjs/common";
   import { BullModule, InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
   import { Queue, createPostgresBackend } from "bullmq";
   
   @Processor("exports")
   class ExportsProcessor extends WorkerHost {
     async process() {}
   }
   
   @Controller()
   class AdminController {
     constructor(@InjectQueue("exports") private readonly exportsQueue: Queue) {}
   
     private queue(name: string) {
       if (name !== "exports") throw new NotFoundException(`queue ${name} not found`);
       return this.exportsQueue;
     }
   
     @Post("admin/queues/:name/pause")
     async pause(@Param("name") name: string) {
       await this.queue(name).pause();
       return { paused: true };
     }
   
     @Post("admin/queues/:name/resume")
     async resume(@Param("name") name: string) {
       await this.queue(name).resume();
       return { paused: false };
     }
   
     @Get("admin/queues/:name")
     async status(@Param("name") name: string) {
       const queue = this.queue(name);
       return { paused: await queue.isPaused(), counts: await queue.getJobCounts("waiting", "completed") };
     }
   
     @Post("exports")
     async create() {
       const job = await this.exportsQueue.add("csv", {});
       return { jobId: job.id };
     }
   }
   
   @Module({
     imports: [
       BullModule.forRoot({ backendFactory: createPostgresBackend, connection: { connectionString: process.env.DATABASE_URL, migrate: true } }),
       BullModule.registerQueue({ name: "exports" }),
     ],
     controllers: [AdminController],
     providers: [ExportsProcessor],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /admin/queues/exports/pause
   → 201 {"paused":true}
   POST /exports
   → 201 {"jobId":"1"}
   POST /exports
   → 201 {"jobId":"2"}
   GET /admin/queues/exports
   → 200 {"paused":true,"counts":{"waiting":2,"completed":0}}
   POST /admin/queues/imports/pause
   → 404 {"message":"queue imports not found","error":"Not Found","statusCode":404}
   POST /admin/queues/exports/resume
   → 201 {"paused":false}
   GET /admin/queues/exports
   → 200 {"paused":false,"counts":{"waiting":0,"completed":2}}
   ```
