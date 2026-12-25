# NestJS: надійність — health checks, resilience, idempotency, outbox, locks і workflows

У production залежності падають, відповідають повільно, повторюють запити, а застосунок працює у кількох екземплярах і перезапускається посеред роботи. Nest 12 має для цього шість офіційних пакетів: `@nestjs/terminus` (перевірки стану), `@nestjs/resilience` (таймаути, повтори, circuit breaker, bulkhead), `@nestjs/idempotency` (безпечні повтори запитів клієнтом), `@nestjs/outbox` (надійна публікація подій), `@nestjs/locks` (одна дія на один екземпляр) і `@nestjs/workflows` (довгі процеси, що переживають перезапуск). Ця нотатка пояснює, яку проблему розв'язує кожен, як вони влаштовані й де межі їхніх гарантій.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [14-architecture-and-best-practices.md](14-architecture-and-best-practices.md), [12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md), [12.3-microservices.md](12.3-microservices.md), [12.1-graphql.md](12.1-graphql.md), [05.3-lifecycle-events.md](05.3-lifecycle-events.md), [06.4-interceptors.md](06.4-interceptors.md), [06.5-exception-filters.md](06.5-exception-filters.md), [13-testing.md](13-testing.md), [09.1-database-typeorm.md](09.1-database-typeorm.md), [08.2-logging.md](08.2-logging.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `[Nest] ... ERROR` — рядок логу Nest, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Усі приклади працюють на вбудованих сховищах у пам'яті (`InMemory…Store`) і на ручних годинниках, тому не потребують ні бази, ні Redis.

---

## 1. Карта: яка проблема — який пакет

Кожен пакет відповідає на окреме питання про збій.

| Питання | Пакет | Головна ідея |
|---|---|---|
| Чи живий застосунок і чи готовий приймати трафік? | `@nestjs/terminus` | endpoint-и `live` і `ready`, індикатори залежностей, статуси `up` / `degraded` / `down` |
| Що робити, коли залежність повільна чи недоступна? | `@nestjs/resilience` | таймаут, повтор, circuit breaker, bulkhead, fallback як декоратори й політики |
| Що, коли клієнт повторив запит після обриву? | `@nestjs/idempotency` | `Idempotency-Key`: перша відповідь зберігається й відтворюється, handler не виконується вдруге |
| Як записати дані й повідомити про це, не загубивши подію? | `@nestjs/outbox` | повідомлення — рядок у тій самій транзакції, що й дані; relay доставляє з повторами |
| Як виконати дію лише на одному з N екземплярів? | `@nestjs/locks` | оренда (lease) у спільному сховищі, fencing-токен, лідерство |
| Як провести процес на дні й тижні, що переживе перезапуск? | `@nestjs/workflows` | журнал кроків у базі, відтворення з початку, компенсації |

Спільні риси, які варто засвоїти один раз:

- **Сховище за замовчуванням — у пам'яті.** Без зареєстрованого сховища `idempotency`, `outbox`, `locks` і `workflows` працюють на `InMemory…Store`: стан не ділиться між екземплярами й губиться при перезапуску. З `NODE_ENV=production` застосунок із таким станом **не стартує**, доки сховище не зареєстроване або не вказано `allowInMemoryStorage: true`.
- **Сховище реєструють у конструкторі провайдера** викликом `registerSource(this)` на `LocksStorage`, `IdempotencyStorage`, `OutboxStorage` чи `WorkflowStorage`; реєстр замикається під час ініціалізації модуля. Готові сховища на PostgreSQL, MySQL чи Redis пишуть самі, а для тестів підставляють `InMemory…Store`.
- **Час теж підміняється**: `ManualLockClock`, `ManualWorkflowClock` дають перевіряти оренди, таймери й затримки без очікування.
- **Події** (`…Events.events$`) і канали `node:diagnostics_channel` (`nestjs:<пакет>:<подія>`) показують, що відбувається: повтори, відкриття breaker, повторення відповіді, втрату оренди. Підписник не повинен кидати помилку: RxJS і Node перекинуть її як `uncaughtException`.
- **Гарантії — «щонайменше один раз»**, а не «рівно один». Дублікати гасять ідентифікатори: ключ ідемпотентності, `inbox` споживача, ключ кроку workflow.

---

## 2. Health checks: `@nestjs/terminus`

Оркестратор (Kubernetes) ставить два різні питання, тому endpoint-ів зазвичай два.

- **Liveness** — чи не зламаний процес. Якщо перевірка падає, контейнер перезапускають. Залежності тут **не перевіряють**: перезапуск не полагодить базу, що лежить.
- **Readiness** — чи може застосунок обслуговувати запити зараз. Якщо падає, трафік тимчасово не надсилають. Тут перевіряють залежності, без яких застосунок не працює.

```ts
@Controller("health")
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: DbHealthIndicator,
    private cache: CacheHealthIndicator,
  ) {}

  @Get("live")
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  @Get("ready")
  @HealthCheck()
  ready() {
    return this.health.check([
      () => this.db.isHealthy("db"),
      () => this.cache.isHealthy("cache").degradedOnFailure(),
    ]);
  }
}
```

`@HealthCheck()` перетворює результат на відповідь із кодом статусу, а `HealthCheckService.check()` виконує індикатори й складає об'єкт `{ status, info, error, details }`. Загальний статус випливає з індикаторів:

| Індикатори | `status` | HTTP |
|---|---|---|
| усі `up` | `ok` | 200 |
| є `degraded`, немає `down` | `degraded` | 200 |
| є хоч один `down` | `error` | 503 |

`info` містить індикатори в стані `up`/`degraded`, `error` — у стані `down`, `details` — усі. Якщо застосунок зупиняється, але ще приймає HTTP, статус — `shutting_down`; опція `TerminusModule.forRoot({ gracefulShutdownTimeoutMs })` на `SIGTERM` дає оркестратору час прибрати екземпляр із балансування, поки поточні запити завершуються.

### Власний індикатор

Більшість індикаторів — «виконай операцію, `up` якщо вдалася, `down` якщо ні». Це робить `HealthIndicatorService.check(key).attempt(fn)`:

```ts
@Injectable()
class DbIndicator {
  constructor(private readonly his: HealthIndicatorService) {}

  isHealthy(key: string) {
    return this.his
      .check(key)
      .attempt(({ signal }) => this.db.ping({ signal }))
      .withSuccessData((rows) => ({ rows }))
      .degradedAfter("50ms")
      .withTimeout("200ms");
  }
}
```

`attempt()` приймає синхронну чи асинхронну функцію й отримує `AbortSignal`, який переривається за таймаутом. Налаштування ланцюжком:

| Метод | Що робить |
|---|---|
| `withTimeout(d)` | після `d` індикатор `down` з повідомленням про таймаут, сигнал перериває операцію |
| `degradedAfter(d)` | вдала, але повільніша за `d` перевірка — `degraded`, а не `up` |
| `degradedOnFailure()` | збій чи таймаут дає `degraded`, а не `down` (залежність не критична) |
| `cacheFor(d)` | результат кешується; наступні виклики відповідають із кешу з `cachedResponse: true` |
| `withData`, `withSuccessData`, `withFailureData` | додають дані до результату |

Коли «здоровий» означає більше, ніж «не кинуло помилку», індикатор сам повертає `indicator.up(...)`, `indicator.down(...)` чи `indicator.degraded(...)`; аргумент — рядок (стане полем `message`) або об'єкт із додатковими даними. Помилка, кинута таким індикатором, — це баг: вона обриває всю перевірку.

Вбудовані індикатори — пам'ять (`MemoryHealthIndicator.checkHeap`, `checkRSS`), диск (`DiskHealthIndicator.checkStorage`), HTTP (`FetchHealthIndicator.pingCheck`), TypeORM та інші бази, мікросервіси, gRPC. Перевірки з `cacheFor` захищають залежність від шквалу опитувань оркестратора.

---

## 3. Стійкість викликів: `@nestjs/resilience`

Модуль реєструють один раз у кореневому модулі; він глобальний і додає один застосунковий interceptor.

```ts
ResilienceModule.forRoot({
  defaults: {
    timeout: "5s",
    retry: { attempts: 3, backoff: { delay: "200ms", maxDelay: "2s" } },
  },
  presets: {
    carrier: {
      timeout: "2s",
      retry: { attempts: 2 },
      circuitBreaker: { failureRateThreshold: 50, minimumCalls: 10, openDuration: "30s" },
    },
  },
})
```

`defaults` лише заповнюють поля етапів, які ввімкнув декоратор чи preset; самі вони нічого не вмикають. `presets` — іменовані набори етапів, зазвичай один на залежність; circuit breaker, bulkhead і ліміт вихідних викликів preset-а **спільні під його іменем** для всіх маршрутів і сервісів.

### Декоратори

| Декоратор | Що робить |
|---|---|
| `@Timeout("1.5s")` | бюджет на одну спробу; після нього `504 TIMEOUT` |
| `@Retry({ attempts, backoff, retryIf, idempotent })` | повтори; `attempts` рахує й першу спробу |
| `@CircuitBreaker({ name, minimumCalls, failureRateThreshold, openDuration })` | відкривається при високій частці збоїв, далі відхиляє виклики швидко |
| `@Bulkhead({ name, maxConcurrent, maxQueue, queueTimeout })` | обмежує паралельність, надлишок — у чергу чи відмова |
| `@Fallback("method")` | запасний результат, коли виклик не вдався |
| `@Resilience("preset")` | застосовує preset |
| `@Signal()` | параметр: `AbortSignal` поточної спроби |

Декоратори працюють **лише на точках входу** — методах контролера, резолвера чи gateway, бо їх читає interceptor. На методі звичайного сервісу декоратор нічого не робить, і при старті буде попередження. Усередині сервісів використовують **об'єкти політик**: `ResilienceService.preset("carrier")` чи `.create(options, name)` повертає політику з `execute(({ signal, attempt }) => ...)`. Політика не бачить HTTP-методу, тому її повтор застосовується **завжди** — обгортати слід лише дії, безпечні до повторення.

### Помилки, що їх бачить клієнт

| Помилка | Код | HTTP |
|---|---|---|
| `ResilienceTimeoutError` | `TIMEOUT` | 504 |
| `CircuitOpenError` | `CIRCUIT_OPEN` | 503 і `Retry-After` |
| `BulkheadFullError` | `BULKHEAD_FULL` | 503 |
| `OutboundRateLimitError` | `RATE_LIMITED` | 503 і `Retry-After` |

Для мікросервісних і WebSocket-обробників це `RpcException` / `WsException`, для GraphQL — `extensions` у помилці поля.

### Правила, які легко порушити

- **Повтор лише безпечного.** Interceptor повторює лише безпечні методи (`GET`, `HEAD`, `OPTIONS`, GraphQL-запити). Для `POST` повтор вмикається прапорцем `@Retry({ idempotent: true })` і разом із `@Idempotent()`; інакше при старті буде попередження.
- **Передавати `signal` у кожен I/O.** Без нього виклик, що минув таймаут, продовжує працювати у фоні й виходить із поля зору bulkhead.
- **Повторювати на одному рівні.** Маршрут із 3 спробами над сервісом із 3 спробами над SDK із 3 спробами — це до 27 запитів до залежності, яка й так не справляється.
- **Стан breaker-ів, bulkhead-ів і лімітів — у процесі.** Кожен екземпляр відкриває breaker сам, а ліміт діє на екземпляр.
- **Кожен breaker потрібен із таймаутом.** Breaker вчиться лише на завершених викликах; той, що завис, не рахується.
- **`IdempotencyModule` імпортують до `ResilienceModule`**, щоб повтор ішов усередині ідемпотентної обгортки.

Усі події (`retry`, `timeout`, `circuit-open`, `circuit-half-open`, `circuit-closed`, `circuit-rejected`, `bulkhead-rejected`, `rate-limited`, `fallback`) приходять у `ResilienceEvents.events$`.

---

## 4. Ідемпотентність: `@nestjs/idempotency`

Клієнт, який не отримав відповіді (обрив мережі, таймаут), не знає, чи виконався платіж, тому повторює запит. Без захисту картку спишуть двічі. Клієнт додає заголовок `Idempotency-Key`, а сервер гарантує: за одним ключем handler виконується не більше одного разу, а повтор отримує збережену відповідь.

```ts
IdempotencyModule.forRoot({
  scope: (req) => req.user?.id,
  ttl: "48h",
  lockTtl: "45s",
  retryAfter: "2s",
})

@Post(":id/pay")
@Idempotent({ required: true })
pay(@Param("id") id: string, @Body() dto: PayDto) {}
```

Що відбувається із запитом, який несе ключ:

1. Interceptor рахує **відбиток** запиту: SHA-256 від `scope`, методу, URL і тіла (з відсортованими ключами).
2. Атомарно бере блокування на ключ запису `<scope>:<key>`. Поки handler працює, блокування поновлюється кожні `lockTtl / 3`.
3. Після завершення блокування стає завершеним записом: статус, тіло й короткий список заголовків (`Location`, `Content-Type`, `Content-Language`, `Content-Location`, `ETag`, `Last-Modified`).

Відповіді на наступні запити з тим самим ключем:

| Ситуація | Відповідь |
|---|---|
| перший запит ще виконується | `409 IDEMPOTENCY_KEY_IN_USE` і `Retry-After` |
| перший запит завершився | збережені статус і тіло, заголовок `Idempotent-Replayed: true`, handler не виконується |
| той самий ключ, інше тіло чи URL | `422 IDEMPOTENCY_KEY_REUSED` |
| ключа немає, а `required: true` | `400 IDEMPOTENCY_KEY_REQUIRED` |
| ключ довший за 255 символів чи не ASCII | `400 IDEMPOTENCY_KEY_INVALID` |

Що саме зберігається. За замовчуванням — усе нижче 500: 2xx і детерміновані 4xx (валідація, `404`, `409 already paid`) відтворюються, а 5xx і невідомі помилки **не зберігаються**: ключ звільняється, і повтор запустить handler знову, бо більшість збоїв стається до побічного ефекту. Опція `storeIf(status, error)` змінює правило. Сам ключ без `@Idempotent()` ігнорується: інші маршрути не змінюють поведінки.

Інші поля:

- `scope` дає кожному користувачеві власний простір ключів; без нього чужий ключ може відтворити чужу відповідь. Якщо автентифікований користувач викликає handler без `scope`, модуль пише попередження.
- `ttl` (24 години за замовчуванням) — як довго завершений результат відтворюється; має перевищувати найдовший час, поки клієнт повторює спроби.
- `lockTtl` (60 секунд) — як довго блокування живе після падіння екземпляра; `maxLockHold` (1 година) — як довго поновлюється блокування зависшого handler-а.
- `fingerprint(payload, ctx)` обирає, що повтор мусить повторити: для HTTP `payload` — це тіло запиту, для GraphQL — аргументи поля, для мікросервісів — payload повідомлення (наприклад, тіло без клієнтської позначки часу); метод і URL враховуються завжди.
- `keyFrom` задає джерело ключа: заголовок (HTTP за замовчуванням), аргумент `idempotencyKey` (GraphQL), поле payload (мікросервіси) чи функція. Обробники подій дедуплікують через `keyFrom: { payload: "eventId" }`.
- `encryption: { keys }` шифрує збережені відповіді AES-256-GCM; перший ключ шифрує, усі розшифровують.

Ідемпотентність дедуплікує повтори **однієї спроби**. Два натискання кнопки з двома різними ключами — дві спроби, і перевірку стану («замовлення вже оплачене») слід робити в сервісі, найкраще умовним оновленням бази.

---

## 5. Надійна публікація подій: `@nestjs/outbox`

Збереження замовлення й публікація події — це два записи в дві системи, а спільної транзакції немає. Зберегти, потім опублікувати — подія губиться, якщо процес упав між кроками. Опублікувати, потім зберегти — клієнт отримує подяку за неіснуюче замовлення. Повторити публікацію при помилці — таймаут після успішної відправки породжує дубль. Це проблема подвійного запису; `EventEmitter2`, CQRS `EventBus` і `ClientProxy.emit()` публікують із пам'яті, тому мають її всі.

Transactional outbox перетворює подію на **рядок** таблиці. `outbox.add(tx, message)` вставляє повідомлення в тій самій транзакції, що й замовлення: зафіксуються обидва або жодне. Далі **relay** читає зафіксовані повідомлення, публікує їх, повторює невдачі з відступами й переносить безнадійні в таблицю мертвих листів.

```ts
await this.db.transaction(async (tx) => {
  await tx.insert(orders).values(order);
  await this.outbox.add(tx, [
    { topic: "order.placed", payload: order },
    { topic: "analytics.order.placed", key: order.id, payload: order },
  ]);
});
this.outbox.notify();
```

- `add(tx, ...)` приймає **handle транзакції**, а не базу: виклик із `db` писав би повідомлення в режимі autocommit — рівно той подвійний запис, якого позбуваються. Сховище відмовляє з `OutboxTransactionRequiredError`.
- `notify()` після коміту будить relay; без нього повідомлення піде при наступному опитуванні (`relay.pollInterval`).
- Кожне повідомлення має UUIDv7-`id`, за яким споживачі дедуплікують. Payload серіалізується одразу — «знімок».
- Повідомлення йде **в один транспорт**: `route(message)` обирає ім'я. Вбудований транспорт `local` запускає в процесі методи з `@OnOutboxMessage(topic, { consumer })`; `ClientProxyTransport(token)` публікує через клієнт мікросервісів.
- `key` — ключ порядку: повідомлення з однаковим ключем публікуються по одному, у порядку фіксації; повідомлення, що повторюється, утримує решту свого ключа.
- `delay` / `availableAt` відкладають публікацію.

Налаштування:

| Опція | Значення за замовчуванням |
|---|---|
| `relay.enabled` | `true` (вимикають в екземплярах, що лише пишуть) |
| `relay.pollInterval` | `1s` |
| `relay.lease` | `30s`: стільки relay утримує захоплену пачку |
| `relay.publishTimeout` | третина `lease` |
| `retry.attempts` | `20` разом із першою спробою |
| `retry.backoff` | з `1s`, подвоєння до `5m`, jitter `equal` |
| `retry.retryIf(error, attempt, message)` | `false` — одразу в мертві листи |

**Повтори й мертві листи.** Невдала публікація (обробник кинув помилку, таймаут, з'єднання відмовило) планує повтор. Після вичерпання `retry.attempts` повідомлення потрапляє в мертві листи з причиною `exhausted`, а `NonRetryableMessageError` (чи `retryIf` → `false`) відправляє його туди негайно з причиною `rejected`. Тема без жодного обробника повторюється, а не вмирає: під час поступового розгортання старий екземпляр може бачити тему, яку вміє обробляти лише нова версія. `OutboxDeadLetters` дозволяє переглядати (`list`, `get`), повертати (`requeue`) і видаляти (`purge`); `requeue` повертає повідомлення з **тим самим `id`** і свіжим бюджетом спроб.

**Inbox.** Обробник із `consumer` записує в таблицю `inbox` пару (споживач, `id` повідомлення); повторна доставка того самого повідомлення цьому споживачеві пропускається. Тому після `requeue` обробник, що вже виконався, не повторюється. Імена споживачів мають бути стабільними: перейменування робить усі минулі повідомлення «новими». `OutboxInbox.prune(olderThan)` слід викликати за розкладом самому.

**Гарантії.** Загальна — «щонайменше один раз»: relay, що впав після публікації, але до запису, породить дубль, який гасить inbox. Для TCP, Redis і core NATS «опубліковано» означає лише, що запис вийшов із процесу.

**Сховище живе у вашій базі**, бо повідомлення мусять фіксуватися разом з вашими рядками: `PostgresOutboxStore` і `MySqlOutboxStore` приймають виконавця (`fromDrizzle`, `fromTypeOrm`, `fromPrisma`, `fromKysely`, `fromPg`, `fromMysql2`). `InMemoryOutboxStore` — для тестів: він не вміє приєднатися до вашої транзакції, тому видає попередження, а для перевірки відкату має власний `store.transaction(work)`.

---

## 6. Одна дія на один екземпляр: `@nestjs/locks`

Cron, який виконується у трьох екземплярах, робить роботу тричі: бухгалтерія отримує три однакові рахунки. Прапорець `RUN_JOBS=true` ламається під час поступового розгортання, а `SET NX` у Redis — коли власник «завис» довше за TTL. `@nestjs/locks` бере на себе **оренду**: утримувач поновлює її кожні `ttl / 3`, а сховище, спільне для екземплярів, вирішує, хто власник.

```ts
@Cron("0 2 * * *")
@OnOneInstance({ key: "invoices:nightly-export" })
@WithoutOverlapping()
async exportInvoices() {}
```

- **`@OnOneInstance()`** бере оренду `<key>:owner` — «липку»: перший екземпляр, чий планувальник спрацював, володіє завданням і поновлює оренду, поки живий. На решті екземплярів виклик **пропускається** (метод не виконується, проміс виконується зі `undefined`). Якщо власник упав, оренда спливає через `ttl` (30 секунд за замовчуванням), і завдання підхоплює перший екземпляр, чий тік настав після цього. Пропущені тіки **не надолужуються**: пишіть завдання так, щоб воно робило «що належить зробити», а не «що має бути за цей тік».
- **`@WithoutOverlapping()`** бере другий замок `<key>` на час виконання: тік, що застав замок зайнятим, пропускається — на цьому екземплярі чи на будь-якому іншому.
- **`key`** за замовчуванням — `ClassName.methodName`. Для завдань, які не можна запускати двічі, задавайте його явно: перейменування класу під час поступового розгортання дасть дві різні оренди.
- **`@LeaderElection(key)`** на провайдері з `onLeadershipAcquired(lock)` і `onLeadershipLost()` обирає лідера для довгоживучої роботи (читання черги, підписка).
- **`Locks.acquire(key, { ttl, wait, signal })`** повертає `Lock` або `null`, **`Locks.withLock(key, fn, options)`** виконує `fn` під замком і кидає `LockNotAcquiredError`, якщо замок утримано. `wait` — як довго повторювати спроби з відступами. `Lock` має `key`, `owner`, `fencingToken`, `signal`, `held`, `release()` і підтримує `await using`.
- **Fencing-токен** зростає з кожним захопленням ключа. Утримувач, що «завис» довше за оренду (збирання сміття, обмін пам'яттю), після пробудження ще не знає, що втратив замок. Токен передають у запис і відхиляють запис із токеном меншим за вже бачений. `LocksContext` (`lock`, `fencingToken`, `signal`) віддає їх будь-якому сервісу, який викликає завдання, через `AsyncLocalStorage`.
- **`signal`** перериває роботу при втраті замка: причина — `LockLostError` з `detectedBy`: `"renewal"` (сховище відмовило в поновленні) чи `"deadline"` (минув `ttl` без підтвердження).

Помилки `LocksError`, `LockNotAcquiredError` (`key`, `waitMs`), `LockLostError`, `LockStoreTimeoutError` не мають HTTP-статусу: конфлікт — не помилка виклику, тож відповідь обирає обробник (наприклад, `409`). Події: `LocksEvents.events$` (`lock-lost`, `leadership-acquired`, `leadership-lost`) і окремий `jobSkips$` для лічильників пропущених тіків. Про `lock-lost` слід сповіщати: це означає, що поновлення не вдавалися довше за `ttl`, і інший екземпляр міг уже виконувати ту саму критичну секцію.

З `app.enableShutdownHooks()` чисте завершення віддає оренди одразу; завдання, що стартувало менше ніж секунду тому, утримує оренду до кінця цієї секунди.

---

## 7. Довгі процеси: `@nestjs/workflows`

Виконання замовлення — списати кошти, зарезервувати товар, чекати до трьох днів на вебхук перевізника, а потім або відшкодувати кошти, або через тиждень попросити відгук — триває дні. Процес має пережити розгортання й падіння, списати кошти **один раз** і скасувати вже зроблене при невдачі. Workflow — це один `async`-метод класу, а кожен побічний ефект — **крок**, результат якого записано в журнал у вашій базі. Після перезапуску метод виконується знову з початку, а завершені кроки повертають записані результати замість повторного виконання.

```ts
@Workflow("order-fulfilment")
class Fulfilment implements WorkflowRunner<Order, Result> {
  async run(ctx: WorkflowContext, order: Order) {
    const charge = await ctx.step("charge", ({ idempotencyKey }) => this.payments.charge(order, idempotencyKey), {
      retry: { attempts: 5, backoff: { delay: "2s" } },
      compensate: (c, { idempotencyKey }) => this.payments.refund(c.chargeId, idempotencyKey),
    });
    await ctx.step("reserve", () => this.stock.reserve(order), { compensate: (r) => this.stock.release(r) });
    const outcome = await ctx.waitForAny("await-delivery", {
      delivered: ctx.signalWait(delivered, { key: order.id }),
      returned: ctx.signalWait(returned, { key: order.id }),
      timedOut: ctx.timer("3d"),
    });
    if (outcome.key !== "delivered") ctx.fail("not delivered");
    ctx.commit("delivered");
    await ctx.sleep("before-review", "7d");
    await ctx.step("review-mail", () => this.mail.sendReviewRequest(order));
    return { tracking: outcome.value.tracking };
  }
}
```

**Кроки.** `ctx.step(name, fn, options)` виконується **щонайменше один раз**: якщо процес упав після списання, але до запису результату, крок виконається знову. Тому рушій передає кожному кроку стабільний `idempotencyKey` (`<id екземпляра>:<ім'я кроку>`), який передають зовнішній системі. `retry` задає `attempts` (з першою спробою) і `backoff`; `timeout` обмежує спробу; `NonRetryableStepError` припиняє повтори. `compensate` реєструється, коли крок завершується: якщо workflow пізніше провалиться чи його скасують, компенсації завершених кроків виконуються **у зворотному порядку**. Результати кроків мають бути JSON-серіалізованими.

**Очікування.** `ctx.sleep(name, "7d")` і `ctx.waitForSignal(name, signal, { key, timeout })` паркують екземпляр (`suspended`) у базі: ні пам'ять, ні таймер, ні воркер не зайняті. `ctx.waitForAny()` чекає на першу з умов (`signalWait`, `timer`) і журналює переможця. Сигнал — це іменований, типізований об'єкт `WorkflowSignal<T>`; `client.signal(signal, payload, { key })` зберігає його **надовго** і будить екземпляри, що чекають на той самий сигнал і ключ. Сигнал, надісланий до початку очікування, не втрачається.

**`ctx.commit(name)`** — точка неповернення: компенсації, зареєстровані до неї, відкидаються. Після доставки відшкодовувати кошти вже не можна, що б не сталося далі.

**Правила детермінізму.** Метод виконується з початку при кожному відновленні, тому код між кроками має щоразу ухвалювати те саме рішення. Усе, що торкається зовнішнього світу, — у кроці. Замість `Date.now()`, `Math.random()`, `randomUUID()` — `ctx.now()`, `ctx.random()`, `ctx.uuid()`: вони журналюються. Імена кроків, сну й очікувань унікальні в межах запуску (у циклі додавайте індекс). `Promise.race` і `Promise.any` не безпечні для повторного виконання; `Promise.all` над кроками — безпечний. Стан запуску зберігають у локальних змінних, а не в `this`: екземпляр класу один на всі замовлення.

**Версії.** Журнал прив'язаний до імен: ім'я кроку — контракт з усіма виконуваними екземплярами. Перейменування кроку призводить до того, що екземпляр завершується з помилкою «does not match its journal» і **без компенсацій**. Зміни, що змінюють послідовність кроків, випускають як нову версію: `@Workflow(name, { version: 2 })`, старий клас залишається зареєстрованим, поки його екземпляри не завершаться.

**Керування.** `WorkflowClient`: `start`, `startAndWait`, `result`, `getStatus(id, { journal: true })`, `list`, `cancel`, `terminate`, `retry`, `delete`, `purge`, `signal`. Статуси: `pending`, `running`, `suspended`, `compensating`, `completed`, `cancelled`, `failed`, `compensation_failed`. `cancel` виконує компенсації й завершує як `cancelled`; `terminate` зупиняє без компенсацій. `retry` перезапускає `failed`-екземпляр із журналу; `delete` видаляє завершений (незавершений — лише з `force`).

**Ідентифікатор і транзакція.** `start(Workflow, input, { id })` із наявним `id` і **тим самим** входом повертає `created: false`; з іншим входом — `WorkflowIdConflictError`. Параметр `transaction` дозволяє створити екземпляр у тій самій транзакції, що й замовлення; те саме для сигналів.

**Ліміти.** `concurrency: { limit, key }` обмежує кількість виконань одночасно: слот зайнятий лише під час виконання, а не під час сну чи очікування. `rateLimit: { max, duration }` обмежує початки виконань. `priority` від 1 до 2 097 151: менше — раніше; екземпляри без пріоритету йдуть перед усіма з пріоритетом. `timeout` у `@Workflow` обмежує увесь запуск, `timeout` кроку — одну спробу.

**Journal.** Журнал у базі росте: `journal.warnEntries` (1000) попереджає, `journal.maxEntries` (10 000) завершує екземпляр помилкою. Довгі цикли виносять у дочірні workflow (`ctx.executeChild`, `ctx.startChild`). Чутливі дані шифрують кодеком `codec` (`AesGcmPayloadCodec`).

Воркер опитує базу (`worker.pollInterval`, `worker.concurrency`, `leaseDuration`), а в тестах його вимикають (`worker: { enabled: false }`) і викликають `worker.drain()` вручну, перемикаючи час `ManualWorkflowClock.advance("3d")`.

---

## 8. Як це поєднується

Типовий платіжний сценарій складається з усіх шарів:

```text
клієнт  ── Idempotency-Key ──▶  @Idempotent() handler           (повтор клієнта не списує двічі)
                                   │
                                   ├─ @Resilience("payment-provider")  (таймаут, повтор, breaker)
                                   │
                                   └─ транзакція: замовлення + outbox.add(...)  (подія не губиться)
                                                   │
                                  relay ─▶ обробники з inbox  ─▶ workflow виконання замовлення
cron «звірка» ─ @OnOneInstance ─ @WithoutOverlapping ─ fencing-токен у запису
/health/ready ─ індикатори залежностей ─▶ оркестратор
```

Вибір інструмента:

| Ситуація | Інструмент |
|---|---|
| одна відкладена дія («скасувати, якщо не сплачено за годину») | відкладене завдання черги + статус у рядку |
| реакція на подію всередині процесу, втрата прийнятна | `EventEmitter2`, CQRS-сага |
| подію не можна втратити | outbox |
| повтор клієнтом того самого запиту | idempotency |
| завдання за розкладом у кількох екземплярах | locks |
| багато кроків, очікування днями, компенсації | workflows |
| залежність повільна чи недоступна | resilience |
| оркестратор має знати стан | terminus |

---

## 9. Тестування

- **Resilience:** підмінити клієнт залежності фейком, що чекає на `signal`; фальшиві таймери лише для `setTimeout`, `clearTimeout`, `Date`, щоб HTTP-сервер працював. `ResilienceService.circuitBreaker("name").trip()` відкриває breaker без десяти збоїв; кожен тестовий застосунок починає зі свіжого стану.
- **Idempotency:** `InMemoryIdempotencyStore` за замовчуванням; перевіряйте `Idempotent-Replayed`, `409`, `422` та події `IdempotencyEvents`.
- **Outbox:** `relay: { enabled: false }` і ручний `relay.runOnce()`; результат містить `claimed`, `published`, `retried`, `deadLettered`; `relay.stats()` — `pending`, `deadLetters`, `lagMs`.
- **Locks:** кілька застосунків в одному процесі ділять один `InMemoryLockStore` (реєструють його через `LocksStorage.registerSource`); «призупинений» процес — екземпляр, чий `ManualLockClock` не просувають.
- **Workflows:** `worker: { enabled: false }`, `ManualWorkflowClock`, `worker.drain()`; падіння процесу імітують закриттям застосунку з другим застосунком на тій самій базі.
- **Контракти сховищ:** власне сховище перевіряють готовими наборами з `@nestjs/<пакет>/testing` (`lockStoreContract`, `idempotencyStoreContract`, `outboxStoreContract`) із `concurrent: true` проти справжнього сервера.

---

## 10. Перед production

- Зареєстровані спільні сховища (база чи Redis) для idempotency, outbox, locks, workflows; з Redis — `maxmemory-policy noeviction`, інакше запис може бути витіснено.
- Міграції сховищ на базі виконані до старту нової версії (`npx @nestjs/outbox migrate`, `status`); на PostgreSQL рівень ізоляції за замовчуванням — `READ COMMITTED`.
- `app.enableShutdownHooks()`: відпускає оренди, дочекається relay і воркерів.
- Бюджет часу: час спроби × кількість спроб + відступи має поміститися в таймаут клієнта й балансувальника.
- Повтори — на одному рівні; `signal` передано в кожен I/O.
- `required: true` і `scope` на кожній ідемпотентній операції, що рухає гроші; `ttl` більший за вікно повторів клієнта; CORS: `Idempotency-Key` у `allowedHeaders`, `Idempotent-Replayed` і `Retry-After` у `exposedHeaders`.
- Алерти: `lagMs` і `deadLetters` outbox, `lock-lost`, `circuit-open`, `bulkhead-rejected`, `dead-lettered`.
- `OutboxInbox.prune()`, `WorkflowClient.purge()` і очищення записів ідемпотентності — за розкладом.
- Версіонування payload-ів outbox і workflow: повідомлення попереднього релізу доходять і після розгортання.
- Годинники екземплярів синхронізовано (NTP): термін спливання міряє годинник сховища, але утримувач рахує власний дедлайн.

---

## Кілька способів зрозуміти

**1. Через питання «що, коли це станеться вдруге?».** Майже кожен пакет відповідає на одне й те саме питання для різних дій: запит клієнта (idempotency), публікація події (outbox і inbox), тік планувальника (locks), крок процесу (workflows `idempotencyKey`), виклик залежності (resilience: повтор лише безпечного). У розподіленій системі «вдруге» — норма, а не виняток, тому надійність — це здатність вдруге нічого не зламати.

**2. Через час і оренди.** Нічого в розподіленій системі не відбувається «зараз» для всіх. Замки, блокування ключів ідемпотентності, оренда пачки relay, оренда екземпляра workflow — усе це лише «право діяти до моменту T», яке потрібно поновлювати. Їхні параметри (`ttl`, `lockTtl`, `lease`, `leaseDuration`) — це компроміс: коротші швидше передають роботу після падіння, довші менше залежать від пауз і затримок мережі. Fencing-токен дозволяє пережити ситуацію, коли власник пропустив свій дедлайн і не помітив цього.

**3. Через журнал.** Outbox, inbox, записи ідемпотентності й журнал workflow — це одна ідея: перетворити «щось відбулося» на рядок у надійному сховищі, який можна прочитати після падіння. Те, що записано в тій самій транзакції, що й дані, не розходиться з ними. Те, що записано окремо, потребує дедуплікації та повторів.

**4. Через градацію деградації.** Здоровий стан не двійковий. `degraded` у terminus, breaker у `half-open`, bulkhead з чергою, fallback зі статичним тарифом — це способи відповісти гірше, але відповісти. Мета не в тому, щоб нічого не ламалося, а в тому, щоб збій однієї залежності не став збоєм усього, а оркестратор і користувач бачили різницю між «працює гірше» і «не працює».

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| перевірка бази в liveness | база лягла — кожен екземпляр перезапускається по колу | залежності лише в readiness |
| некритична залежність у readiness без `degradedOnFailure()` | падіння кешу знімає застосунок із ротації | `degradedOnFailure()` або `degraded()` |
| декоратор resilience на методі сервісу | нічого не відбувається, лише попередження при старті | політика з `ResilienceService` |
| повтор на кількох рівнях (маршрут, сервіс, SDK) | множення запитів до залежності, що вже не справляється | повтор в одному місці |
| `@Retry` на `POST` без ідемпотентності | задвоєння побічного ефекту | `idempotent: true` разом з `@Idempotent()` чи ключем у провайдера |
| виклик без `signal` | після таймауту виклик працює в тіні й обходить bulkhead | передавати `signal` у кожен I/O |
| breaker без таймауту виклику | завислий виклик не рахується, breaker не відкривається | таймаут на кожен виклик |
| очікування, що breaker чи bulkhead спільні для кластера | кожен екземпляр має власний стан і ліміти | враховувати, що стан живе в процесі |
| `@Idempotent()` без `scope` | чужий ключ відтворює чужу відповідь | `scope: (req) => req.user?.id` |
| `ttl` ідемпотентності менший за вікно повторів клієнта | після `ttl` повтор виконується вдруге | `ttl` більший за найдовший повтор |
| 5xx після побічного ефекту | ключ звільнено, повтор повторює списання | `storeIf`, ключ провайдера платежів, outbox |
| `outbox.add(db, ...)` замість `tx` | запис поза транзакцією — той самий подвійний запис | передавати handle транзакції |
| нестабільне чи перейменоване ім'я `consumer` | усі минулі повідомлення стають «новими» | стабільні імена споживачів |
| не чистити inbox, мертві листи, журнали | таблиці ростуть безмежно | `prune`, `purge` за розкладом |
| один `key` на весь потік повідомлень | одне повідомлення, що повторюється, блокує весь потік | ключ на послідовність, порядок якої важливий |
| `@OnOneInstance` без явного `key` | перейменування класу під час розгортання дає дві оренди | явний `key` |
| завдання розраховує на кожен тік | пропущені тіки не надолужуються | робити «що належить», а не «що було за тік» |
| запис без fencing-токена | пробуджений власник перезаписує свіжий результат | токен у запису й відхилення меншого |
| in-memory сховища в production | стан не ділиться між екземплярами, застосунок не стартує | база чи Redis; Redis з `noeviction` |
| `Date.now()`, `Math.random()` у workflow | при відтворенні значення інші, рішення розходяться | `ctx.now()`, `ctx.random()`, `ctx.uuid()` |
| виклик зовнішнього сервісу поза кроком | побічний ефект повторюється при кожному відновленні | усе зовнішнє — у `ctx.step()` |
| перейменований крок запущеного workflow | екземпляр падає без компенсацій | нова версія `@Workflow(name, { version })` |
| крок без `idempotencyKey` для зовнішньої системи | повторне виконання списує двічі | передавати `idempotencyKey` провайдеру |
| стан запуску в `this` workflow | один екземпляр класу на всі замовлення | локальні змінні |

## Шпаргалка

```ts
TerminusModule  HealthCheckService.check([() => ind.isHealthy("k")])  @HealthCheck()  /health/live: []  /health/ready: [...]
HealthIndicatorService.check(k).attempt(fn).withTimeout("1s").degradedAfter("200ms").degradedOnFailure().cacheFor("5s")
indicator.up(data) | .down("msg") | .degraded({ ... })      статус: all up→ok 200, degraded→200, down→error 503

ResilienceModule.forRoot({ defaults, presets: { name: { timeout, retry, circuitBreaker, bulkhead, outboundRateLimit, fallback } } })
@Timeout("1s")  @Retry({ attempts: 3, backoff: { delay: "200ms", factor: 2 }, idempotent: true })  @Fallback("method")
@CircuitBreaker({ name, minimumCalls, failureRateThreshold, openDuration })  @Bulkhead({ name, maxConcurrent, maxQueue, queueTimeout })
@Resilience("preset")  @Signal() signal: AbortSignal      resilience.preset("p").execute(({ signal, attempt }) => ...)
TIMEOUT 504   CIRCUIT_OPEN 503+Retry-After   BULKHEAD_FULL 503   RATE_LIMITED 503   ResilienceEvents.events$

IdempotencyModule.forRoot({ scope, ttl, lockTtl, retryAfter })   @Idempotent({ required, keyFrom, fingerprint, storeIf, ttl })
IDEMPOTENCY_KEY_REQUIRED 400  _INVALID 400  _IN_USE 409+Retry-After  _REUSED 422     Idempotent-Replayed: true

OutboxModule.forRoot({ route, transports, relay: { enabled, pollInterval, lease }, retry: { attempts, backoff, retryIf } })
outbox.add(tx, { topic, payload, key, delay })   outbox.notify()   @OnOutboxMessage("topic", { consumer })   NonRetryableMessageError
relay.runOnce()  relay.stats()   OutboxDeadLetters.list/get/requeue/purge   OutboxInbox.process/prune   store.transaction(tx => ...)

LocksModule.forRoot({ ttl, storeTimeout, clock })   @OnOneInstance({ key })  @WithoutOverlapping()  @LeaderElection("k")
locks.acquire(k, { ttl, wait, signal }) → Lock | null   locks.withLock(k, fn, opts)   LockNotAcquiredError   lock.fencingToken  lock.signal  await using
LocksContext.lock / fencingToken / signal   LocksEvents.events$ / jobSkips$   InMemoryLockStore  ManualLockClock.advance("5m")

WorkflowsModule.forRoot({ worker: { enabled }, clock })   @Workflow("name", { version, timeout, concurrency, rateLimit })
ctx.step(name, fn, { retry, timeout, compensate })  ctx.sleep(name, "7d")  ctx.waitForSignal(name, sig, { key, timeout })
ctx.waitForAny(name, { a: ctx.signalWait(sig, { key }), t: ctx.timer("3d") })  ctx.commit("x")  ctx.fail("msg")  ctx.setStatus(x)
ctx.now() ctx.random() ctx.uuid()   NonRetryableStepError   client.start / signal / getStatus / cancel / terminate / retry / delete
worker.drain()  ManualWorkflowClock.advance("3d")   same id + same input → created:false, other input → WorkflowIdConflictError
```

## Задачі для закріплення

### Рівень 1. Здоров'я й стійкість

**1.** Що виведе програма?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { HealthCheck, HealthCheckService, HealthIndicatorService, TerminusModule } from "@nestjs/terminus";

let cache: "up" | "degraded" | "down" = "up";

@Injectable()
class CacheIndicator {
  constructor(private readonly his: HealthIndicatorService) {}

  isHealthy(key: string) {
    const indicator = this.his.check(key);
    if (cache === "down") return indicator.down("cache unreachable");
    if (cache === "degraded") return indicator.degraded({ note: "no cache" });
    return indicator.up({ hits: 3 });
  }
}

@Controller("health")
class HealthController {
  constructor(
    private health: HealthCheckService,
    private cacheIndicator: CacheIndicator,
  ) {}

  @Get("live")
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  @Get("ready")
  @HealthCheck()
  ready() {
    return this.health.check([() => this.cacheIndicator.isHealthy("cache")]);
  }
}

@Module({ imports: [TerminusModule], controllers: [HealthController], providers: [CacheIndicator] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function get(path: string) {
  const res = await fetch(url + path);
  const body = await res.json();
  return `${res.status} ${body.status} info=${Object.keys(body.info)} error=${Object.keys(body.error)}`;
}

console.log("live:", await get("/health/live"));
for (cache of ["up", "degraded", "down"] as const) {
  console.log(`ready, cache ${cache}:`, await get("/health/ready"));
}
await app.close();
```

**2.** Що виведе програма?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { HealthCheck, HealthCheckService, HealthIndicatorService, TerminusModule } from "@nestjs/terminus";

let delay = 0;
let broken = false;

@Injectable()
class DbIndicator {
  constructor(private readonly his: HealthIndicatorService) {}

  isHealthy(key: string) {
    return this.his
      .check(key)
      .attempt(async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (broken) throw new Error("connection refused");
        return 1;
      })
      .degradedAfter("50ms")
      .withTimeout("200ms");
  }
}

@Controller("health")
class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: DbIndicator,
  ) {}

  @Get("strict")
  @HealthCheck()
  strict() {
    return this.health.check([() => this.db.isHealthy("db")]);
  }

  @Get("soft")
  @HealthCheck()
  soft() {
    return this.health.check([() => this.db.isHealthy("db").degradedOnFailure()]);
  }
}

@Module({ imports: [TerminusModule], controllers: [HealthController], providers: [DbIndicator] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function get(path: string) {
  const res = await fetch(url + path);
  const body = await res.json();
  const entry = body.details.db;
  return `${res.status} ${body.status} db=${entry.status}${entry.message ? ` (${entry.message})` : ""}`;
}

for (const [label, d, b] of [["fast", 0, false], ["slow", 100, false], ["hung", 400, false], ["broken", 0, true]] as const) {
  delay = d;
  broken = b;
  console.log(`${label}: strict ${await get("/health/strict")} | soft ${await get("/health/soft")}`);
}
await app.close();
```

**3.** Що виведе програма?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { HealthCheck, HealthCheckService, HealthIndicatorService, TerminusModule } from "@nestjs/terminus";

let probes = 0;

@Injectable()
class ExpensiveIndicator {
  constructor(private readonly his: HealthIndicatorService) {}

  isHealthy(key: string) {
    return this.his
      .check(key)
      .attempt(() => {
        probes++;
        return probes;
      })
      .withSuccessData((n) => ({ probe: n }))
      .cacheFor("300ms");
  }
}

@Controller("health")
class HealthController {
  constructor(
    private health: HealthCheckService,
    private expensive: ExpensiveIndicator,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([() => this.expensive.isHealthy("expensive")]);
  }
}

@Module({ imports: [TerminusModule], controllers: [HealthController], providers: [ExpensiveIndicator] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function poll() {
  const body = await (await fetch(url + "/health")).json();
  const { probe, cachedResponse } = body.details.expensive;
  return `probe=${probe} cached=${cachedResponse ?? false} probes=${probes}`;
}

console.log(await poll());
console.log(await poll());
console.log(await poll());
await new Promise((resolve) => setTimeout(resolve, 350));
console.log(await poll());
await app.close();
```

**4.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ResilienceModule, Signal, Timeout } from "@nestjs/resilience";

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

let state = "not started";

@Controller("quotes")
class QuotesController {
  @Get("slow")
  @Timeout("100ms")
  async slow(@Signal() signal: AbortSignal) {
    state = "running";
    try {
      await sleep(1000, signal);
      state = "finished";
      return "quote";
    } catch (e) {
      state = "aborted";
      throw e;
    }
  }

  @Get("plain")
  plain() {
    return "plain";
  }
}

@Module({ imports: [ResilienceModule.forRoot({ defaults: { timeout: "5s" } })], controllers: [QuotesController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

const slow = await fetch(url + "/quotes/slow");
console.log(slow.status, await slow.text());
console.log("handler state:", state);
const plain = await fetch(url + "/quotes/plain");
console.log(plain.status, await plain.text());
await app.close();
```

**5.** Що виведе програма?

```ts
import { Controller, Get, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ResilienceModule, Retry } from "@nestjs/resilience";

const calls = { get: 0, post: 0 };

@Controller("carrier")
class CarrierController {
  @Get("quote")
  @Retry({ attempts: 3, backoff: { delay: "10ms", jitter: "none" } })
  quote() {
    calls.get++;
    if (calls.get < 3) throw new Error(`failure ${calls.get}`);
    return { attempts: calls.get };
  }

  @Post("shipment")
  @Retry({ attempts: 3, backoff: { delay: "10ms", jitter: "none" } })
  shipment() {
    calls.post++;
    throw new Error("carrier down");
  }
}

@Module({ imports: [ResilienceModule.forRoot({})], controllers: [CarrierController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

const quote = await fetch(url + "/carrier/quote");
console.log("GET", quote.status, await quote.text(), "calls:", calls.get);
const shipment = await fetch(url + "/carrier/shipment", { method: "POST" });
console.log("POST", shipment.status, "calls:", calls.post);
await app.close();
```

**6.** Що виведе програма?

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CircuitBreaker, ResilienceEvents, ResilienceModule } from "@nestjs/resilience";

let calls = 0;

@Controller("dep")
class DepController {
  @Get()
  @CircuitBreaker({ name: "dep", minimumCalls: 3, failureRateThreshold: 50, openDuration: "300ms" })
  call(@Query("ok") ok?: string) {
    calls++;
    if (ok) return "ok";
    throw new Error("down");
  }
}

@Module({ imports: [ResilienceModule.forRoot({})], controllers: [DepController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
const transitions: string[] = [];
app.get(ResilienceEvents).events$.subscribe((e) => transitions.push(e.type));
await app.listen(0);
const url = await app.getUrl();

const statuses: string[] = [];
for (let i = 0; i < 5; i++) {
  const res = await fetch(url + "/dep");
  statuses.push(res.status + (res.headers.get("retry-after") ? `(retry-after ${res.headers.get("retry-after")})` : ""));
}
console.log("statuses:", statuses.join(" "), "| handler calls:", calls);

await new Promise((resolve) => setTimeout(resolve, 350));
console.log("probe:", (await fetch(url + "/dep?ok=1")).status, "| next:", (await fetch(url + "/dep?ok=1")).status);
console.log("events:", transitions.join(", "));
await app.close();
```

**7.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Bulkhead, ResilienceModule } from "@nestjs/resilience";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Controller("exports")
class ExportsController {
  @Get("csv")
  @Bulkhead({ name: "csv", maxConcurrent: 1, maxQueue: 1, queueTimeout: "50ms" })
  async csv() {
    await sleep(150);
    return "csv";
  }

  @Get("wide")
  @Bulkhead({ name: "wide", maxConcurrent: 1, maxQueue: 1 })
  async wide() {
    await sleep(100);
    return "wide";
  }
}

@Module({ imports: [ResilienceModule.forRoot({})], controllers: [ExportsController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function burst(path: string) {
  const results = await Promise.all(
    [0, 10, 20].map(async (delay) => {
      await sleep(delay);
      const res = await fetch(url + path);
      return res.status;
    }),
  );
  return results.join(" ");
}

console.log("csv:", await burst("/exports/csv"));
console.log("wide:", await burst("/exports/wide"));
await app.close();
```

**8.** Що виведе програма?

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Fallback, ResilienceEvents, ResilienceModule, ResilienceService, Timeout } from "@nestjs/resilience";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Controller("shipping")
class ShippingController {
  @Get("quotes")
  @Timeout("50ms")
  @Fallback("flatRate")
  async quotes() {
    await sleep(500);
    return [{ service: "ground", price: 6.9 }];
  }

  flatRate(error: Error) {
    return [{ service: "flat-rate", price: 4.99, reason: error.constructor.name }];
  }
}

@Injectable()
class RepricingService {
  private readonly policy;

  constructor(resilience: ResilienceService) {
    this.policy = resilience.create(
      { retry: { attempts: 3, backoff: { delay: "5ms", jitter: "none" } }, timeout: "100ms" },
      "repricing",
    );
  }

  run(work: (attempt: number) => Promise<string>) {
    return this.policy.execute(({ attempt }) => work(attempt), { source: "RepricingService.run" });
  }
}

@Module({ imports: [ResilienceModule.forRoot({})], controllers: [ShippingController], providers: [RepricingService] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
const events: string[] = [];
app.get(ResilienceEvents).events$.subscribe((e) => events.push(`${e.type}@${e.policy}`));
await app.listen(0);
const url = await app.getUrl();

const res = await fetch(url + "/shipping/quotes");
console.log(res.status, await res.text());

const service = app.get(RepricingService);
console.log(await service.run(async (attempt) => {
  if (attempt < 3) throw new Error("flaky");
  return `ok on attempt ${attempt}`;
}));
try {
  await service.run(() => sleep(500).then(() => "too late"));
} catch (e) {
  console.log((e as Error).constructor.name, (e as { code: string }).code);
}
console.log(events.length, "events, first:", events[0], "| last:", events[events.length - 1]);
await app.close();
```

**9.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Idempotent, IdempotencyModule } from "@nestjs/idempotency";

let charges = 0;

@Controller("pay")
class PayController {
  @Post()
  @Idempotent({ required: true })
  pay(@Body() body: { amount: number }) {
    charges++;
    return { charged: body.amount, n: charges };
  }
}

@Module({
  imports: [IdempotencyModule.forRoot({ scope: (req: { headers: Record<string, string> }) => req.headers["x-user"] })],
  controllers: [PayController],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function pay(amount: number, key: string | undefined, user = "alice") {
  const headers: Record<string, string> = { "content-type": "application/json", "x-user": user };
  if (key) headers["idempotency-key"] = key;
  const res = await fetch(url + "/pay", { method: "POST", headers, body: JSON.stringify({ amount }) });
  const body = await res.json();
  return `${res.status} replayed=${res.headers.get("idempotent-replayed")} ${body.code ?? JSON.stringify(body)}`;
}

console.log("no key     :", await pay(5, undefined));
console.log("first      :", await pay(5, "k1"));
console.log("retry      :", await pay(5, "k1"));
console.log("other body :", await pay(6, "k1"));
console.log("other user :", await pay(5, "k1", "bob"));
console.log("charges:", charges);
await app.close();
```

**10.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Idempotent, IdempotencyEvents, IdempotencyModule } from "@nestjs/idempotency";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let charges = 0;

@Controller("pay")
class PayController {
  @Post()
  @Idempotent({ required: true })
  async pay(@Body() body: { amount: number }) {
    charges++;
    await sleep(150);
    return { charged: body.amount };
  }
}

@Module({ imports: [IdempotencyModule.forRoot({ retryAfter: "2s" })], controllers: [PayController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
const events: string[] = [];
app.get(IdempotencyEvents).events$.subscribe((e) => events.push("code" in e ? e.code : e.type));
await app.listen(0);
const url = await app.getUrl();

async function pay(key: string) {
  const res = await fetch(url + "/pay", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ amount: 7 }),
  });
  return `${res.status} retry-after=${res.headers.get("retry-after")} replayed=${res.headers.get("idempotent-replayed")}`;
}

const first = pay("k");
await sleep(30);
const second = await pay("k");
console.log("second:", second);
console.log("first :", await first);
console.log("third :", await pay("k"));
console.log("charges:", charges);
console.log("events:", events.join(", "));
await app.close();
```

### Рівень 2. Ідемпотентність, outbox, замки й workflows

**11.** Що виведе програма?

```ts
import { BadRequestException, Body, Controller, HttpException, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Idempotent, IdempotencyModule } from "@nestjs/idempotency";

let handlerCalls = 0;
let providerDown = true;

@Controller("orders")
class OrdersController {
  @Post()
  @Idempotent()
  create(@Body() body: { qty: number }) {
    handlerCalls++;
    if (body.qty < 0) throw new BadRequestException("negative quantity");
    if (providerDown) throw new HttpException("provider down", 503);
    return { ok: true, call: handlerCalls };
  }
}

@Module({ imports: [IdempotencyModule.forRoot({})], controllers: [OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function send(qty: number, key: string) {
  const res = await fetch(url + "/orders", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ qty }),
  });
  return `${res.status} replayed=${res.headers.get("idempotent-replayed")}`;
}

console.log("4xx first :", await send(-1, "a"));
console.log("4xx retry :", await send(-1, "a"));
console.log("5xx first :", await send(1, "b"));
console.log("5xx retry :", await send(1, "b"));
providerDown = false;
console.log("after fix :", await send(1, "b"));
console.log("handler calls:", handlerCalls);
await app.close();
```

**12.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Idempotent, IdempotencyModule } from "@nestjs/idempotency";

let calls = 0;

@Controller("c")
class AppController {
  @Post("keyed")
  @Idempotent({ ttl: "300ms", fingerprint: (body: { amount: number }) => ({ amount: body.amount }) })
  keyed(@Body() body: { amount: number; sentAt: number }) {
    return { call: ++calls };
  }

  @Post("plain")
  plain() {
    return { call: ++calls };
  }
}

@Module({ imports: [IdempotencyModule.forRoot({})], controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();

async function send(path: string, body: object, key: string) {
  const res = await fetch(url + path, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify(body),
  });
  return `${res.status} replayed=${res.headers.get("idempotent-replayed")} ${await res.text()}`;
}

console.log("1:", await send("/c/keyed", { amount: 1, sentAt: 100 }, "k"));
console.log("2:", await send("/c/keyed", { amount: 1, sentAt: 200 }, "k"));
console.log("3:", await send("/c/keyed", { amount: 2, sentAt: 200 }, "k"));
await new Promise((resolve) => setTimeout(resolve, 350));
console.log("4:", await send("/c/keyed", { amount: 1, sentAt: 300 }, "k"));
console.log("5:", await send("/c/plain", {}, "k"));
console.log("6:", await send("/c/plain", {}, "k"));
await app.close();
```

**13.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryOutboxStore, OnOutboxMessage, Outbox, OutboxModule, OutboxRelay, OutboxStorage } from "@nestjs/outbox";

const delivered: string[] = [];

@Injectable()
class EmailHandler {
  @OnOutboxMessage("order.placed", { consumer: "email" })
  send(order: { id: string }) {
    delivered.push(order.id);
  }
}

@Module({ imports: [OutboxModule.forRoot({ relay: { enabled: false } })], providers: [EmailHandler] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const outbox = app.get(Outbox);
const relay = app.get(OutboxRelay);
const store = app.get(OutboxStorage).messages as InMemoryOutboxStore;

await store.transaction((tx) => outbox.add(tx, { topic: "order.placed", payload: { id: "o1" } }));
console.log("committed, before relay:", delivered.length, "pending:", (await relay.stats()).pending);

try {
  await store.transaction(async (tx) => {
    await outbox.add(tx, { topic: "order.placed", payload: { id: "o2" } });
    throw new Error("insert failed");
  });
} catch (e) {
  console.log("transaction:", (e as Error).message);
}
console.log("pending after rollback:", (await relay.stats()).pending);

const run = await relay.runOnce();
console.log("claimed:", run.claimed, "published:", run.published);
console.log("delivered:", delivered.join(","));
await app.close();
```

**14.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { OnOutboxMessage, Outbox, OutboxEvents, OutboxModule, OutboxRelay, OutboxStorage, InMemoryOutboxStore, type OutboxHandlerContext } from "@nestjs/outbox";

let failures = 2;
const log: string[] = [];

@Injectable()
class FlakyHandler {
  @OnOutboxMessage("report", { consumer: "report" })
  handle(payload: { n: number }, ctx: OutboxHandlerContext) {
    if (failures-- > 0) throw new Error(`temporary ${ctx.attempt}`);
    log.push(`done:${payload.n}:attempt${ctx.attempt}`);
  }
}

@Module({
  imports: [OutboxModule.forRoot({ relay: { enabled: false }, retry: { attempts: 3, backoff: { delay: "10ms", jitter: "none" } } })],
  providers: [FlakyHandler],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const store = app.get(OutboxStorage).messages as InMemoryOutboxStore;
const relay = app.get(OutboxRelay);
const events: string[] = [];
app.get(OutboxEvents).events$.subscribe((e) => events.push(e.type));

await store.transaction((tx) => app.get(Outbox).add(tx, { topic: "report", payload: { n: 1 } }));

for (let i = 1; i <= 3; i++) {
  const run = await relay.runOnce();
  console.log(`run ${i}: claimed=${run.claimed} retried=${run.retried} published=${run.published}`);
  await new Promise((resolve) => setTimeout(resolve, 40));
}
console.log(log.join(","), "|", events.join(","));
await app.close();
```

**15.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryOutboxStore, NonRetryableMessageError, OnOutboxMessage, Outbox, OutboxDeadLetters, OutboxModule, OutboxRelay, OutboxStorage } from "@nestjs/outbox";

const log: string[] = [];
const stock = new Map([["salmon", 1]]);

@Injectable()
class Handlers {
  @OnOutboxMessage("order.placed", { consumer: "email" })
  email(order: { id: string }) {
    log.push(`email ${order.id}`);
  }

  @OnOutboxMessage("order.placed", { consumer: "stock" })
  reserve(order: { id: string; sku: string; qty: number }) {
    const left = stock.get(order.sku) ?? 0;
    if (left < order.qty) throw new NonRetryableMessageError(`not enough ${order.sku}`);
    stock.set(order.sku, left - order.qty);
    log.push(`reserved ${order.id}`);
  }
}

@Module({ imports: [OutboxModule.forRoot({ relay: { enabled: false } })], providers: [Handlers] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const store = app.get(OutboxStorage).messages as InMemoryOutboxStore;
const relay = app.get(OutboxRelay);
const deadLetters = app.get(OutboxDeadLetters);

await store.transaction((tx) => app.get(Outbox).add(tx, { topic: "order.placed", payload: { id: "o1", sku: "salmon", qty: 3 } }));
console.log("run:", JSON.stringify(await relay.runOnce()));

const [dead] = await deadLetters.list({});
console.log("dead:", dead.reason, "|", dead.lastError, "| attempts:", dead.attempts);

stock.set("salmon", 5);
console.log("requeued:", await deadLetters.requeue(dead.id));
console.log("run:", JSON.stringify(await relay.runOnce()));
console.log(log.join(" | "));
console.log("dead letters left:", (await deadLetters.list({})).length);
await app.close();
```

**16.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryOutboxStore, OnOutboxMessage, Outbox, OutboxModule, OutboxRelay, OutboxStorage } from "@nestjs/outbox";

const log: string[] = [];
let failSecondOnce = true;

@Injectable()
class SeqHandler {
  @OnOutboxMessage("step", { consumer: "seq" })
  handle(p: { key: string; n: number }) {
    if (p.key === "A" && p.n === 2 && failSecondOnce) {
      failSecondOnce = false;
      throw new Error("A2 fails once");
    }
    log.push(`${p.key}${p.n}`);
  }
}

@Module({
  imports: [OutboxModule.forRoot({ relay: { enabled: false }, retry: { attempts: 3, backoff: { delay: "10ms", jitter: "none" } } })],
  providers: [SeqHandler],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const store = app.get(OutboxStorage).messages as InMemoryOutboxStore;
const relay = app.get(OutboxRelay);

await store.transaction((tx) =>
  app.get(Outbox).add(tx, [
    { topic: "step", key: "A", payload: { key: "A", n: 1 } },
    { topic: "step", key: "A", payload: { key: "A", n: 2 } },
    { topic: "step", key: "A", payload: { key: "A", n: 3 } },
    { topic: "step", key: "B", payload: { key: "B", n: 1 } },
  ]),
);

await relay.runOnce();
console.log("after run 1:", log.join(" "));
await new Promise((resolve) => setTimeout(resolve, 30));
await relay.runOnce();
console.log("after run 2:", log.join(" "));
await app.close();
```

**17.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { LockNotAcquiredError, Locks, LocksModule } from "@nestjs/locks";

@Module({ imports: [LocksModule.forRoot({ ttl: "1s" })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const locks = app.get(Locks);

const first = await locks.acquire("export");
const second = await locks.acquire("export");
console.log("first held:", first?.held, "token:", first?.fencingToken, "| second:", second);

try {
  await locks.withLock("export", async () => "never runs");
} catch (e) {
  console.log((e as Error).constructor.name, e instanceof LockNotAcquiredError && e.key);
}

await first!.release();
console.log("held after release:", first!.held, "| aborted:", first!.signal.aborted, (first!.signal.reason as Error).name);

const tokens: number[] = [];
for (let i = 0; i < 3; i++) {
  await locks.withLock("export", async (lock) => {
    tokens.push(lock.fencingToken);
  });
}
console.log("tokens:", tokens.join(","));
await app.close();
```

**18.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Locks, LocksContext, LocksModule } from "@nestjs/locks";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Module({ imports: [LocksModule.forRoot({ ttl: "1s" })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const locks = app.get(Locks);
const context = app.get(LocksContext);

const holder = await locks.acquire("res");
const waiter = locks.withLock("res", async (lock) => `acquired with token ${lock.fencingToken}`, { wait: "2s" });
await sleep(100);
await holder!.release();
console.log(await waiter);

{
  await using scoped = await locks.acquire("scoped");
  console.log("inside block:", scoped!.held, "| another:", await locks.acquire("scoped"));
}
console.log("after block:", (await locks.acquire("scoped")) !== null);

const blocker = await locks.acquire("busy");
const controller = new AbortController();
const pending = locks.acquire("busy", { wait: "5s", signal: controller.signal });
setTimeout(() => controller.abort(new Error("request cancelled")), 50);
try {
  await pending;
} catch (e) {
  console.log("wait aborted:", (e as Error).message);
}
await blocker!.release();

const seen = await locks.withLock("job", async () => [context.lock?.key, typeof context.fencingToken, context.signal?.aborted]);
console.log("inside:", JSON.stringify(seen), "| outside:", context.lock);
await app.close();
```

**19.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryLockStore, LocksEvents, LocksModule, LocksStorage, OnOneInstance } from "@nestjs/locks";

const sharedStore = new InMemoryLockStore();
const runs: string[] = [];

function createInstance(name: string) {
  @Injectable()
  class Registrar {
    constructor(storage: LocksStorage) {
      storage.registerSource(sharedStore);
    }
  }

  @Injectable()
  class ExportJob {
    @OnOneInstance({ key: "nightly-export" })
    async run() {
      runs.push(name);
      return "ran";
    }
  }

  @Module({ imports: [LocksModule.forRoot({ ttl: "30s" })], providers: [Registrar, ExportJob] })
  class InstanceModule {}

  return NestFactory.createApplicationContext(InstanceModule, { logger: false }).then((app) => ({
    app,
    job: app.get(ExportJob),
    events: app.get(LocksEvents),
  }));
}

const instances = [await createInstance("A"), await createInstance("B"), await createInstance("C")];
const skips: string[] = [];
instances.forEach((instance, i) => {
  instance.events.jobSkips$.subscribe((e) => skips.push(`${"ABC"[i]}:${e.reason}`));
});

for (const tick of [1, 2]) {
  const results = [];
  for (const instance of instances) results.push(await instance.job.run());
  console.log(`tick ${tick}:`, results.map(String).join(", "));
}
console.log("runs:", runs.join(""));
console.log("skips:", skips.join(" "));
await Promise.all(instances.map((instance) => instance.app.close()));
```

**20.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryLockStore, LeaderElection, Lock, LocksModule, LocksStorage, type OnLeadershipAcquired, type OnLeadershipLost } from "@nestjs/locks";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const store = new InMemoryLockStore();
const log: string[] = [];

function createInstance(name: string) {
  @Injectable()
  class Registrar {
    constructor(storage: LocksStorage) {
      storage.registerSource(store);
    }
  }

  @Injectable()
  @LeaderElection("feed")
  class Feed implements OnLeadershipAcquired, OnLeadershipLost {
    onLeadershipAcquired(lock: Lock) {
      log.push(`+${name}`);
    }

    onLeadershipLost() {
      log.push(`-${name}`);
    }
  }

  @Module({ imports: [LocksModule.forRoot({ ttl: "900ms" })], providers: [Registrar, Feed] })
  class InstanceModule {}

  return NestFactory.createApplicationContext(InstanceModule, { logger: false });
}

const a = await createInstance("A");
await sleep(50);
const b = await createInstance("B");
await sleep(50);
console.log("leaders:", log.join(" "));

await a.close();
console.log("right after A closed:", log.join(" "));
await sleep(1100);
console.log("after 1.1s:", log.join(" "));
await b.close();
```

**21.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryLockStore, LockLostError, Locks, LocksEvents, LocksModule, LocksStorage, ManualLockClock } from "@nestjs/locks";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const store = new InMemoryLockStore();

function createInstance(clock?: ManualLockClock) {
  @Injectable()
  class Registrar {
    constructor(storage: LocksStorage) {
      storage.registerSource(store);
    }
  }

  @Module({ imports: [LocksModule.forRoot({ ttl: "900ms", ...(clock ? { clock } : {}) })], providers: [Registrar] })
  class InstanceModule {}

  return NestFactory.createApplicationContext(InstanceModule, { logger: false });
}

const pausedClock = new ManualLockClock();
const paused = await createInstance(pausedClock);
const events: string[] = [];
paused.get(LocksEvents).events$.subscribe((e) => events.push(e.type + (e.type === "lock-lost" ? `:${e.detectedBy}` : "")));

const stale = await paused.get(Locks).acquire("stock", { ttl: "300ms" });
console.log("paused holds:", stale!.held, "token:", stale!.fencingToken);

await sleep(500);
const active = await createInstance();
const fresh = await active.get(Locks).acquire("stock", { ttl: "300ms" });
console.log("active took over:", fresh !== null, "token:", fresh!.fencingToken);

await pausedClock.advance("1s");
const reason = stale!.signal.reason;
console.log("paused now:", stale!.held, "| aborted:", stale!.signal.aborted, "|", reason instanceof LockLostError && reason.detectedBy);
console.log("events:", events.join(","), "| newer token wins:", fresh!.fencingToken > stale!.fencingToken);

await fresh!.release();
await paused.close();
await active.close();
```

**22.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ManualWorkflowClock, Workflow, WorkflowClient, WorkflowSignal, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";

const delivered = new WorkflowSignal<{ tracking: string }>("shipment.delivered");
const sideEffects: string[] = [];
let runs = 0;

@Workflow("fulfilment")
class Fulfilment implements WorkflowRunner<{ id: string }, string> {
  async run(ctx: WorkflowContext, order: { id: string }) {
    runs++;
    await ctx.step("charge", ({ idempotencyKey }) => {
      sideEffects.push(`charge ${idempotencyKey}`);
    });
    const shipment = await ctx.waitForSignal("await-delivery", delivered, { key: order.id, timeout: "3d" });
    if (!shipment) ctx.fail("not delivered");
    await ctx.sleep("before-review", "7d");
    await ctx.step("review-mail", () => {
      sideEffects.push("review mail");
    });
    return shipment.tracking;
  }
}

const clock = new ManualWorkflowClock();

@Module({
  imports: [WorkflowsModule.forRoot({ worker: { enabled: false }, clock })],
  providers: [Fulfilment],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const client = app.get(WorkflowClient);
const worker = app.get(WorkflowWorker);

async function status() {
  const s = await client.getStatus("order-1");
  return s!.status + (s!.output ? ` ${JSON.stringify(s!.output)}` : "");
}

await client.start(Fulfilment, { id: "1" }, { id: "order-1" });
console.log("started:", await status());
await worker.drain();
console.log("after first run:", await status(), "| runs:", runs);
await client.signal(delivered, { tracking: "TRK-1" }, { key: "1" });
await worker.drain();
console.log("after signal:", await status(), "| runs:", runs);
clock.advance("7d");
await worker.drain();
console.log("after 7 days:", await status(), "| runs:", runs);
console.log(sideEffects.join(" | "));
const journal = (await client.getStatus("order-1", { journal: true }))!.journal;
console.log(journal.map((e) => `${e.kind}:${e.name}`).join(", "));
await app.close();
```

**23.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ManualWorkflowClock, NonRetryableStepError, Workflow, WorkflowClient, WorkflowSignal, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";

const delivered = new WorkflowSignal<{ tracking: string }>("delivered");
const returned = new WorkflowSignal<{ reason: string }>("returned");
const log: string[] = [];

@Workflow("fulfilment")
class Fulfilment implements WorkflowRunner<{ id: string; qty: number }, string> {
  async run(ctx: WorkflowContext, order: { id: string; qty: number }) {
    await ctx.step("charge", () => log.push("charge"), { compensate: () => void log.push("refund") });
    await ctx.step(
      "reserve",
      () => {
        log.push("reserve");
        if (order.qty > 5) throw new NonRetryableStepError("out of stock");
      },
      { compensate: () => void log.push("release") },
    );
    const outcome = await ctx.waitForAny("await-delivery", {
      delivered: ctx.signalWait(delivered, { key: order.id }),
      returned: ctx.signalWait(returned, { key: order.id }),
      timedOut: ctx.timer("3d"),
    });
    if (outcome.key === "timedOut") ctx.fail("not delivered in 3 days");
    if (outcome.key === "returned") ctx.fail(`returned: ${outcome.value.reason}`);
    return outcome.value.tracking;
  }
}

const clock = new ManualWorkflowClock();

@Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false }, clock })], providers: [Fulfilment] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const client = app.get(WorkflowClient);
const worker = app.get(WorkflowWorker);

async function scenario(name: string, order: { id: string; qty: number }, act: () => Promise<void>) {
  log.length = 0;
  await client.start(Fulfilment, order, { id: name });
  await worker.drain();
  await act();
  await worker.drain();
  const s = await client.getStatus(name);
  console.log(`${name}: ${s!.status} ${s!.output ?? s!.error?.message.split(":")[0]} | ${log.join(" ")}`);
}

await scenario("late", { id: "1", qty: 1 }, async () => {
  clock.advance("3d");
});
await scenario("stock", { id: "2", qty: 9 }, async () => {});
await scenario("damaged", { id: "3", qty: 1 }, async () => {
  await client.signal(returned, { reason: "damaged" }, { key: "3" });
  await client.signal(delivered, { tracking: "late" }, { key: "3" });
});
await scenario("happy", { id: "4", qty: 1 }, async () => {
  await client.signal(delivered, { tracking: "TRK-4" }, { key: "4" });
});
await app.close();
```

**24.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ManualWorkflowClock, Workflow, WorkflowClient, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";

const attempts: string[] = [];
let failures = 2;

@Workflow("charging")
class Charging implements WorkflowRunner<{ amount: number }, string> {
  async run(ctx: WorkflowContext, input: { amount: number }) {
    return ctx.step(
      "charge",
      ({ idempotencyKey, attempt }) => {
        attempts.push(`#${attempt} ${idempotencyKey}`);
        if (failures-- > 0) throw new Error("provider 503");
        return `charged ${input.amount}`;
      },
      { retry: { attempts: 3, backoff: { delay: "1s", factor: 1 } } },
    );
  }
}

const clock = new ManualWorkflowClock();

@Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false }, clock })], providers: [Charging] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const client = app.get(WorkflowClient);
const worker = app.get(WorkflowWorker);

const first = await client.start(Charging, { amount: 10 }, { id: "pay-1" });
const again = await client.start(Charging, { amount: 10 }, { id: "pay-1" });
console.log("created:", first.created, again.created);
try {
  await client.start(Charging, { amount: 99 }, { id: "pay-1" });
} catch (e) {
  console.log((e as Error).constructor.name);
}

for (let i = 0; i < 3; i++) {
  await worker.drain();
  const s = await client.getStatus("pay-1");
  console.log(`after drain ${i + 1}:`, s!.status, s!.output ?? "");
  clock.advance("1s");
}
console.log(attempts.join(" | "));
await app.close();
```

**25.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InMemoryWorkflowStore, ManualWorkflowClock, Workflow, WorkflowClient, WorkflowStorage, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";

const store = new InMemoryWorkflowStore();
const clock = new ManualWorkflowClock();

@Injectable()
class Registrar {
  constructor(storage: WorkflowStorage) {
    storage.registerSource(store);
  }
}

@Workflow("order")
class OrderV1 implements WorkflowRunner<void, string> {
  async run(ctx: WorkflowContext) {
    await ctx.step("charge", () => "charged");
    await ctx.sleep("wait", "1h");
    return "v1 done";
  }
}

@Workflow("order")
class OrderRenamed implements WorkflowRunner<void, string> {
  async run(ctx: WorkflowContext) {
    await ctx.step("charge-card", () => "charged again?");
    await ctx.sleep("wait", "1h");
    return "renamed done";
  }
}

@Workflow("order", { version: 2 })
class OrderV2 implements WorkflowRunner<void, string> {
  async run(ctx: WorkflowContext) {
    await ctx.step("charge", () => "charged");
    await ctx.step("confirm", () => "confirmed");
    await ctx.sleep("wait", "1h");
    return "v2 done";
  }
}

async function boot(...workflows: (new () => object)[]) {
  @Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false }, clock })], providers: [Registrar, ...workflows] })
  class AppModule {}

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  return { app, client: app.get(WorkflowClient), worker: app.get(WorkflowWorker) };
}

async function status(client: WorkflowClient, id: string) {
  const s = (await client.getStatus(id))!;
  return `v${s.version} ${s.status}${s.error ? ` — ${s.error.message.split("\n")[0].slice(0, 60)}…` : ""}${s.output ? ` ${JSON.stringify(s.output)}` : ""}`;
}

const old = await boot(OrderV1);
await old.client.start(OrderV1, undefined, { id: "x1" });
await old.worker.drain();
console.log("deployed v1:", await status(old.client, "x1"));
await old.app.close();

clock.advance("1h");
const renamed = await boot(OrderRenamed);
await renamed.worker.drain();
console.log("renamed step:", await status(renamed.client, "x1"));
await renamed.app.close();

const both = await boot(OrderV1, OrderV2);
const fresh = await both.client.start("order", undefined, { id: "x2" });
const pinned = await both.client.start("order", undefined, { id: "x3", version: 1 });
console.log("new instance runs v" + fresh.version + ", pinned runs v" + pinned.version);
await both.worker.drain();
clock.advance("1h");
await both.worker.drain();
console.log("x2:", await status(both.client, "x2"));
console.log("x3:", await status(both.client, "x3"));
await both.app.close();
```

**26.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Workflow, WorkflowClient, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let active = 0;
let peak = 0;
const finished: string[] = [];

async function work(label: string) {
  active++;
  peak = Math.max(peak, active);
  await sleep(40);
  active--;
  finished.push(label);
}

@Workflow("capped", { concurrency: { limit: 1 } })
class Capped implements WorkflowRunner<{ n: number }, number> {
  async run(ctx: WorkflowContext, input: { n: number }) {
    await ctx.step("work", () => work(`capped${input.n}`));
    return input.n;
  }
}

@Workflow("open")
class Open implements WorkflowRunner<{ n: number }, number> {
  async run(ctx: WorkflowContext, input: { n: number }) {
    await ctx.step("work", () => work(`open${input.n}`));
    return input.n;
  }
}

@Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false } })], providers: [Capped, Open] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const client = app.get(WorkflowClient);
const worker = app.get(WorkflowWorker);

for (const n of [1, 2, 3]) await client.start(Capped, { n }, { id: `c${n}` });
await worker.drain();
console.log("capped: peak", peak);

peak = 0;
for (const n of [1, 2, 3]) await client.start(Open, { n }, { id: `o${n}` });
await worker.drain();
console.log("open: peak", peak);

finished.length = 0;
await client.start(Capped, { n: 10 }, { id: "p1", priority: 3 });
await client.start(Capped, { n: 11 }, { id: "p2", priority: 1 });
await client.start(Capped, { n: 12 }, { id: "p3", priority: 2 });
await client.start(Capped, { n: 13 }, { id: "p4" });
await worker.drain();
console.log("order:", finished.join(" "));
await app.close();
```

### Рівень 3. Питання

**27.** Чим liveness-перевірка відрізняється від readiness-перевірки і що в кожній із них перевіряти?

**28.** Чому декоратори `@Retry`, `@Timeout` та інші з `@nestjs/resilience` не працюють на методах звичайних сервісів і як це обійти?

**29.** Опишіть життєвий цикл circuit breaker і що потрібно налаштувати, щоб він не був шкідливим.

**30.** Як працює `@Idempotent()`: що таке відбиток, блокування й запис, і що саме відтворюється при повторі?

**31.** Що таке проблема подвійного запису і чому `EventEmitter2` чи CQRS `EventBus` її не розв'язують?

**32.** Чому outbox дає лише «щонайменше один раз», а не «рівно один», і що робить дублікати безпечними?

**33.** Чому лише оренди (lease) недостатньо для взаємного виключення і навіщо потрібен fencing-токен?

**34.** Коли вибирати workflows, а коли чергу чи сагу CQRS?

**35.** Які правила коду workflow і чому перейменування кроку небезпечне?

### Рівень 4. Практика

**36.** Зробіть health-контролер з двома endpoint-ами. `GET /health/live` — без індикаторів. `GET /health/ready` перевіряє базу (критична залежність: збій або відповідь довше 100 мс — `down`, відповідь довше 30 мс — `degraded`) і кеш (некритична: збій дає `degraded`). Перемикайте стан залежностей змінними й виведіть для кожного сценарію код і загальний статус `/health/ready`.

**37.** Напишіть індикатор черги, що сам вирішує стан за довжиною черги: до 10 повідомлень — `up`, від 11 до 100 — `degraded`, більше — `down` з повідомленням `queue overflow`. У всіх станах результат має містити поле `waiting`. Виведіть код відповіді та вміст `details.queue` для довжин 5, 50 і 500.

**38.** Налаштуйте preset `carrier` (таймаут 100 мс, 2 спроби з відступом 5 мс, circuit breaker із `minimumCalls: 2` і `openDuration: "200ms"`). Маршрут `GET /quotes` використовує його через `@Resilience("carrier")`, а `RepricingService` — через `ResilienceService.preset("carrier")`. Доведіть, що breaker **спільний**: зламайте перевізника, зробіть кілька викликів із сервісу й покажіть, що маршрут одразу отримує 503, не дійшовши до перевізника.

**39.** Зробіть `GET /quotes` із `@Fallback`, який повертає фіксований тариф, коли виклик перевізника не вдався, і порахуйте: скільки разів перевізник викликався, поки breaker `carrier` відкритий вручну (`ResilienceService.circuitBreaker("carrier").trip()`). Виведіть тіло відповіді з відкритим breaker, кількість викликів перевізника й стан breaker до й після `trip()`.

**40.** `POST /orders` створює замовлення, відповідає `201` із заголовком `Location: /orders/1` і тілом `{ id }`. Зробіть його ідемпотентним (`required: true`, ключ у заголовку) і доведіть, що повтор з тим самим ключем не створює друге замовлення та відтворює і тіло, і заголовок `Location`. Виведіть статус, `Location`, `Idempotent-Replayed` і кількість замовлень.

**41.** Ендпоінт платежу іноді падає з `503` **після** того, як картку вже списано. За замовчуванням ключ у такому випадку звільняється, і повтор спише гроші вдруге. Налаштуйте `storeIf` так, щоб 503 зберігався й відтворювався, а інші 5xx — ні. Покажіть: спроба 1 (503 після списання), повтор з тим самим ключем (відтворення, без нового списання) і сторонній збій `500`, який дозволяє повтор.

**42.** `OrdersService.place(tx, order)` зберігає замовлення в масив і додає до outbox два повідомлення: `order.placed` і `inventory.reserve` (обидва з `key` — id замовлення). Обидва мають обробники в процесі (`route` усе спрямовує в `local`). Викличте `place` для `o1` у транзакції, що фіксується, і для `o2` у транзакції, що відкочується на помилці після `add`. Виведіть, що отримали обробники, і стан `relay.stats()`.

**43.** Обробник `report.generate` падає з `TypeError`, якщо payload некоректний, і з `Error("storage unavailable")`, якщо сховище тимчасово недоступне. Налаштуйте `retry.retryIf` так, щоб `TypeError` не повторювався й одразу потрапляв у мертві листи, а тимчасова помилка — повторювалася. Додайте два повідомлення (некоректне й коректне при недоступному сховищі) і виведіть, що вийшло після кількох запусків relay: причину мертвого листа та скільки повторів знадобилося коректному.

**44.** `POST /exports` запускає експорт під замком `nightly-export` через `Locks.withLock` без очікування. Якщо замок зайнятий, відповісти `409` із текстом `An export is already running`, інакше `200` з `{ exported: true }`. Експорт триває 200 мс. Надішліть два запити майже одночасно й третій після завершення; виведіть статуси за порядком надсилання.

**45.** Два екземпляри ділять сховище замків. Екземпляр A бере замок `stock` і «зависає» (його `ManualLockClock` не рухається), екземпляр B через 500 мс бере замок після спливання. Обидва пишуть значення в репозиторій із fencing-захистом: запис приймається, лише якщо токен не менший за вже збережений. Пробуджений A намагається записати останнім. Виведіть токени, результати записів і підсумкове значення.

**46.** Метод `rebuild()` важкий і не повинен перетинатися із самим собою, навіть коли його викликають одночасно з двох екземплярів, які ділять сховище. Позначте його `@WithoutOverlapping()` (без `@OnOneInstance`), викличте з обох екземплярів одночасно й виведіть результати (що повернув кожен виклик, скільки разів метод справді виконався) та причину пропуску з `jobSkips$`.

**47.** Workflow `Invoice` викликає `ctx.now()` і `ctx.random()`, потім спить 1 годину і знову викликає їх. Метод `run` виконується двічі (початок і після сну). Збережіть значення, які бачить код при кожному виконанні, і доведіть, що значення, отримані до сну, при повторному виконанні **не змінюються**, а після сну — нові й відрізняються. Виведіть, скільки разів виконався `run`, і порівняння значень.

**48.** Workflow `Shipping` має два кроки з компенсаціями (`charge` → refund, `pack` → unpack) і очікує сигнал `ship`. Запустіть два екземпляри: один скасуйте (`cancel`), другий зупиніть без компенсацій (`terminate`). Виведіть лог побічних ефектів кожного й підсумкові статуси та повідомлення про помилку.

**49.** Крок `reserve` workflow `Order` падає з `NonRetryableStepError`, поки на складі немає товару. Запустіть екземпляр (він має провалитися), «поповніть склад» і повторіть його через `client.retry`. Доведіть, що крок `charge` (до `reserve`) не виконується вдруге, і виведіть статуси та лог кроків. Додайте `ctx.setStatus("paid")` після `charge` і виведіть `customStatus` на кожному етапі.

**50.** Зберіть усе разом: `POST /payments` ідемпотентний (`required: true`), у **одній** транзакції рахує платіж і додає в outbox повідомлення `payment.captured`; обробник у процесі надсилає квитанцію. Клієнт надсилає той самий запит тричі (з тим самим ключем), а потім запит з новим ключем. Виведіть статуси відповідей, кількість списань, кількість повідомлень, що дійшли до обробника, і `pending` до й після `runOnce()`.

### Відповіді

1. Результат:

   ```text
   ▶ live: 200 ok info= error=
   ▶ ready, cache up: 200 ok info=cache error=
   ▶ ready, cache degraded: 200 degraded info=cache error=
   ▶ ready, cache down: 503 error info= error=cache
   ```
   Liveness-перевірка без індикаторів завжди `ok` з кодом 200: вона лише показує, що процес відповідає, і залежності тут навмисно не перевіряються. Readiness складається з індикаторів: `up` дає `ok`, `degraded` — загальний статус `degraded`, але **код усе ще 200** (застосунок працює, просто гірше, тому оркестратор не знімає трафік), а `down` дає `error` і **503**. У відповіді `info` містить індикатори, що ще обслуговують (`up` і `degraded`), а `error` — лише ті, що `down`; тому при `degraded` кеш лежить в `info`, а при `down` — у `error`.

2. Результат:

   ```text
   ▶ fast: strict 200 ok db=up | soft 200 ok db=up
   ▶ slow: strict 200 degraded db=degraded | soft 200 degraded db=degraded
   ▶ hung: strict 503 error db=down (timeout of 200ms exceeded) | soft 200 degraded db=degraded (timeout of 200ms exceeded)
   ▶ broken: strict 503 error db=down (connection refused) | soft 200 degraded db=degraded (connection refused)
   ```
   `withTimeout("200ms")` перетворює завислу перевірку на `down` з повідомленням `timeout of 200ms exceeded` (і перериває `AbortSignal`), а `degradedAfter("50ms")` позначає вдалу, але повільну перевірку як `degraded`: 100 мс — вже не `up`, але ще й не `down`. Звичайна помилка (`connection refused`) у суворому варіанті дає `down` і 503. `degradedOnFailure()` змінює саме це: збій чи таймаут некритичної залежності стає `degraded` із тим самим повідомленням, і код лишається 200. Тож критичні залежності перевіряють суворо, а некритичні — з `degradedOnFailure()`, щоб їхній збій було видно, але не знімало застосунок із ротації.

3. Результат:

   ```text
   ▶ probe=1 cached=false probes=1
   ▶ probe=1 cached=true probes=1
   ▶ probe=1 cached=true probes=1
   ▶ probe=2 cached=false probes=2
   ```
   `cacheFor("300ms")` кешує результат спроби: перший виклик справді виконує функцію (`probes=1`), другий і третій відповідають із кешу з `cachedResponse: true`, не чіпаючи залежність, а після спливання часу функція виконується знову (`probe=2`). Так захищають дорогі перевірки від частих опитувань оркестратора. Зверніть увагу, що `cachedResponse` з'являється лише в закешованих відповідях, тому для свіжої — `false` у цьому виводі лише через `?? false`.

4. Результат:

   ```text
   ▶ 504 {"statusCode":504,"error":"Gateway Timeout","message":"The operation timed out","code":"TIMEOUT"}
   ▶ handler state: aborted
   ▶ 200 plain
   ```
   `@Timeout("100ms")` дає бюджет на спробу: коли він вичерпався, клієнт отримує **504** з кодом `TIMEOUT`, а `AbortSignal`, який handler взяв через `@Signal()`, переривається — обробник дізнається про це й завершує роботу (`aborted`). Без передачі `signal` у I/O виклик, що минув таймаут, продовжував би працювати у фоні. Маршрут без декораторів проходить повз interceptor як є.

5. Результат:

   ```text
   ▶ GET 200 {"attempts":3} calls: 3
   ▶ POST 500 calls: 1
   ```
   Interceptor повторює лише **безпечні** методи: `GET` повторився й вдався з третьої спроби (`calls: 3`), а `POST` з тим самим `@Retry(3)` виконався **один раз** і віддав 500, бо повтор небезпечного запиту може задвоїти дію. Щоб повторювати `POST`, треба явно заявити, що він ідемпотентний (`@Retry({ idempotent: true })`) і захистити його `@Idempotent()`.

6. Результат:

   ```text
   ▶ statuses: 500 500 500 503(retry-after 1) 503(retry-after 1) | handler calls: 3
   ▶ probe: 200 | next: 200
   ▶ events: circuit-open, circuit-rejected, circuit-rejected, circuit-half-open, circuit-closed
   ```
   Breaker накопичує статистику й після `minimumCalls` (3) збоїв з часткою вище 50% **відкривається**: перші три виклики дійшли до handler-а й повернули 500, а четвертий і п'ятий відхилені одразу (`503` з `Retry-After: 1`, handler не викликався: `calls` лишився 3). Через `openDuration` breaker переходить у `half-open`, пропускає один пробний виклик, і коли той вдається, закривається — наступний виклик проходить звичайно. Послідовність подій `circuit-open → circuit-rejected → circuit-half-open → circuit-closed` — те, на що варто повісити сповіщення.

7. Результат:

   ```text
   ▶ csv: 200 503 503
   ▶ wide: 200 200 503
   ```
   Bulkhead обмежує паралельність: `maxConcurrent: 1` пускає один виклик, `maxQueue: 1` дозволяє одному чекати. У `csv` другий виклик стояв у черзі, але `queueTimeout` (50 мс) сплив раніше, ніж перший звільнив місце, тому він відхилений; третій не знайшов місця в черзі зовсім — обидва 503 із кодом `BULKHEAD_FULL`. У `wide` черга без часового обмеження: другий дочекався й виконався, відхилено лише третього. Причина відмови (`full` чи `queue-timeout`) є в події `bulkhead-rejected`.

8. Результат:

   ```text
   ▶ 200 [{"service":"flat-rate","price":4.99,"reason":"ResilienceTimeoutError"}]
   ▶ ok on attempt 3
   ▶ ResilienceTimeoutError TIMEOUT
   ▶ 9 events, first: timeout@ShippingController.quotes | last: timeout@repricing
   ```
   `@Fallback("flatRate")` викликає метод того ж класу з помилкою, коли основний виклик не вдався (тут — таймаут), тож клієнт отримує 200 із запасним тарифом замість 504. Усередині сервісів декоратори не працюють, тому `ResilienceService.create()` повертає **об'єкт політики**: `execute()` передає номер спроби й `signal`. Політика повторила невдалі спроби (на третій успіх), а завислий виклик закінчився `ResilienceTimeoutError` з кодом `TIMEOUT` після трьох таймаутів по 100 мс. Усі подробиці видно в `ResilienceEvents`: 2 події від маршруту (`timeout`, `fallback`) і 7 від політики (по повтору й таймауту).

9. Результат:

   ```text
   ▶ no key     : 400 replayed=null IDEMPOTENCY_KEY_REQUIRED
   ▶ first      : 201 replayed=null {"charged":5,"n":1}
   ▶ retry      : 201 replayed=true {"charged":5,"n":1}
   ▶ other body : 422 replayed=null IDEMPOTENCY_KEY_REUSED
   ▶ other user : 201 replayed=null {"charged":5,"n":2}
   ▶ charges: 2
   ```
   Відбиток запиту — це scope, метод, URL і тіло. Без ключа `required: true` відхиляє запит (`400 IDEMPOTENCY_KEY_REQUIRED`) ще до handler-а. Перший запит з ключем виконується (`n: 1`), а **повтор** отримує збережені статус і тіло, а заголовок `Idempotent-Replayed: true` показує, що handler не викликався. Той самий ключ з іншим тілом — `422 IDEMPOTENCY_KEY_REUSED`. Через `scope` по користувачу ключ `k1` у Bob не має нічого спільного з ключем Alice, тому його запит виконується окремо: списань усього два.

10. Результат:

   ```text
   ▶ second: 409 retry-after=2 replayed=null
   ▶ first : 201 retry-after=null replayed=null
   ▶ third : 201 retry-after=null replayed=true
   ▶ charges: 1
   ▶ events: IDEMPOTENCY_KEY_IN_USE, replayed
   ```
   Поки перший запит виконується, ключ заблокований: другий запит із тим самим ключем одразу отримує `409 IDEMPOTENCY_KEY_IN_USE`, а `Retry-After` береться з опції `retryAfter` (`2` секунди). Handler не запускається вдруге: списання одне. Коли перший завершився, ключ перетворюється на збережений запис, і третій запит відтворює відповідь (`replayed=true`). Події зручні для метрик: `rejected` з кодом конфлікту й `replayed` зі статусом.

11. Результат:

   ```text
   ▶ 4xx first : 400 replayed=null
   ▶ 4xx retry : 400 replayed=true
   ▶ 5xx first : 503 replayed=null
   ▶ 5xx retry : 503 replayed=null
   ▶ after fix : 201 replayed=null
   ▶ handler calls: 4
   ```
   Детерміновані відповіді клієнтської помилки зберігаються: `400` відтворився з `replayed=true`, handler не виконувався вдруге. `503` не зберігається: ключ звільняється, і повтор знову запускає handler, бо більшість збоїв стається до побічного ефекту. Після відновлення залежності той самий ключ `b` нарешті дав `201`. Усього handler виконався 4 рази: `a` (1), `b` тричі (по разу на кожну спробу). Правило змінюється опцією `storeIf(status, error)`; зберігати 5xx варто лише тоді, коли збій стається вже після побічного ефекту.

12. Результат:

   ```text
   ▶ 1: 201 replayed=null {"call":1}
   ▶ 2: 201 replayed=true {"call":1}
   ▶ 3: 422 replayed=null {"statusCode":422,"error":"Unprocessable Entity","code":"IDEMPOTENCY_KEY_REUSED","message":"This idempotency key was already used for a different request."}
   ▶ 4: 201 replayed=null {"call":2}
   ▶ 5: 201 replayed=null {"call":3}
   ▶ 6: 201 replayed=null {"call":4}
   ```
   Опція `fingerprint` отримує **тіло запиту** (для HTTP) і вирішує, що повтор має повторити: відмінна `sentAt` не заважає (2 — повтор із відтворенням), а інша `amount` — це вже інший запит із тим самим ключем, `422 IDEMPOTENCY_KEY_REUSED` (3). Метод і URL у відбиток входять завжди. Після `ttl` (300 мс) запис забутий, і той самий ключ знову виконує handler (`call: 2`). Маршрут без `@Idempotent()` ключ ігнорує: обидва виклики виконалися.

13. Результат:

   ```text
   ▶ committed, before relay: 0 pending: 1
   ▶ transaction: insert failed
   ▶ pending after rollback: 1
   ▶ claimed: 1 published: 1
   ▶ delivered: o1
   ```
   Повідомлення фіксується разом з даними й не публікується, доки relay не обробить його: після коміту доставок ще 0, а `pending` — 1. Якщо транзакція відкочується (тут — помилка після `add`), повідомлення зникає разом з нею, тому `pending` лишився 1 (лише `o1`), а `o2` не буде опубліковано ніколи. `InMemoryOutboxStore` не вміє приєднатися до транзакції вашої бази, тому для перевірки відкату має власний `store.transaction(work)`, чий handle приймає `outbox.add`. `relay.runOnce()` обробляє одну пачку й повертає статистику.

14. Результат:

   ```text
   ▶ run 1: claimed=1 retried=1 published=0
   ▶ run 2: claimed=1 retried=1 published=0
   ▶ run 3: claimed=1 retried=0 published=1
   ▶ done:1:attempt3 | retry-scheduled,retry-scheduled,published
   ```
   Кожна невдала спроба планує повтор з відступом (`retried=1`), а наступний `runOnce()` бере повідомлення знову, коли відступ минув (тут 10 мс, тому пауза 40 мс між запусками достатня). `ctx.attempt` у обробнику росте, тому успіх зафіксовано на спробі 3, а `OutboxEvents` бачить два `retry-scheduled` і `published`. Бюджет — `retry.attempts: 3` разом з першою спробою; на ще одній невдачі повідомлення пішло б у мертві листи.

15. Результат:

   ```text
   ▶ run: {"claimed":1,"published":0,"retried":0,"deadLettered":1,"released":0,"leaseLost":0}
   ▶ dead: rejected | NonRetryableMessageError: not enough salmon | attempts: 1
   ▶ requeued: 1
   ▶ run: {"claimed":1,"published":1,"retried":0,"deadLettered":0,"released":0,"leaseLost":0}
   ▶ email o1 | reserved o1
   ▶ dead letters left: 0
   ```
   `NonRetryableMessageError` не повторюється: повідомлення одразу потрапило в мертві листи з причиною `rejected` (спроба одна). Важливо, що обробник `email` до того вже відпрацював для цього повідомлення. Після `requeue` (те саме `id`, свіжий бюджет спроб) relay доставив повідомлення знову: `email` пропущено завдяки inbox-у споживача (лист не надіслано вдруге), а `stock` цього разу виконався, бо запас поповнили. Звідси порада: ім'я `consumer` має бути стабільним, а побічні ефекти кожного споживача — під його власним inbox.

16. Результат:

   ```text
   ▶ after run 1: A1 B1
   ▶ after run 2: A1 B1 A2 A3
   ```
   Повідомлення з однаковим `key` публікуються по одному в порядку додавання, тому невдача `A2` **утримує** `A3`, навіть якщо `A3` готове, а повідомлення з іншим ключем (`B1`) проходить без перешкод. Коли відступ минув, наступний запуск виконав `A2` і одразу `A3`. Один ключ на послідовність, порядок якої важливий (наприклад, id замовлення); спільний ключ для всього потоку перетворив би outbox на чергу з єдиним споживачем.

17. Результат:

   ```text
   ▶ first held: true token: 1 | second: null
   ▶ LockNotAcquiredError export
   ▶ held after release: false | aborted: true AbortError
   ▶ tokens: 2,3,4
   ```
   `acquire()` повертає `Lock`, а коли ключ зайнятий, — `null`. `withLock()` у тій самій ситуації кидає `LockNotAcquiredError` із `key`. Після `release()` замок `held === false`, а його `signal` перервано з `AbortError` (на відміну від втрати замка, де причина — `LockLostError`). Fencing-токен зростає з кожним захопленням ключа в сховищі, тому три послідовні `withLock` дали 2, 3, 4 (токен 1 належав першому замку); сховище в пам'яті має один лічильник на всі ключі.

18. Результат:

   ```text
   ▶ acquired with token 2
   ▶ inside block: true | another: null
   ▶ after block: true
   ▶ wait aborted: request cancelled
   ▶ inside: ["job","number",false] | outside: undefined
   ```
   `wait` дозволяє чекати звільнення: `withLock` із `wait: "2s"` захопив замок, щойно його віддали (токен 2). `await using` звільняє замок наприкінці блоку, всередині блоку інше захоплення повертає `null`. `signal` у `LockOptions` перериває очікування (причина — те, що передано в `abort`). `LocksContext` у `AsyncLocalStorage` віддає `lock`, `fencingToken` і `signal` будь-якому коду всередині `withLock`; поза ним усе `undefined`.

19. Результат:

   ```text
   ▶ tick 1: ran, undefined, undefined
   ▶ tick 2: ran, undefined, undefined
   ▶ runs: AA
   ▶ skips: B:ownership-unavailable C:ownership-unavailable B:ownership-unavailable C:ownership-unavailable
   ```
   `@OnOneInstance()` обирає власника «липкою» орендою `nightly-export:owner`: екземпляр A виконав обидва тіки, а B і C **пропустили** їх — метод не викликався, виклик повернув `undefined`. Кожен пропуск видно в `LocksEvents.jobSkips$` з причиною `ownership-unavailable`: ці події призначені для лічильників, а не для сповіщень, бо пропускає кожен екземпляр, крім власника. Усі екземпляри мусять ділити одне сховище: тут це спільний `InMemoryLockStore`, зареєстрований через `LocksStorage.registerSource`; у production — база чи Redis.

20. Результат:

   ```text
   ▶ leaders: +A
   ▶ right after A closed: +A -A
   ▶ after 1.1s: +A -A +B
   ```
   `@LeaderElection(key)` на провайдері викликає `onLeadershipAcquired(lock)`, коли екземпляр став лідером, і `onLeadershipLost()`, коли перестав. Лідером став A, а B чекає: інші екземпляри пробують захопити лідерство періодично (кожні `ttl / 3`), тому коли A закрився (`-A`), перехід до B не миттєвий — у виведенні B став лідером у межах наступної секунди. Для довгоживучих завдань (читання черги, підписка) це замінює cron + оренду: код стартує в `onLeadershipAcquired` і зупиняється за `lock.signal`.

21. Результат:

   ```text
   ▶ paused holds: true token: 1
   ▶ active took over: true token: 2
   ▶ paused now: false | aborted: true | renewal
   ▶ events: lock-lost:renewal | newer token wins: true
   ```
   Замок підтримується поновленнями кожні `ttl / 3`. «Призупинений» процес моделює екземпляр, чий `ManualLockClock` не рухається: він нічого не поновлює, тож сховище на реальному годиннику вважає замок простроченим, і інший екземпляр бере його з **більшим** токеном. Поки пробуджений процес не знає про втрату, `held` ще `true`; щойно його годинник просунувся, поновлення відхилено — замок втрачено (`detectedBy: "renewal"`), `signal` перервано з `LockLostError`, а `LocksEvents` видав `lock-lost`. На цій події слід сповіщати; а запис у сховище захищають токеном: запис із токеном, меншим за вже бачений, відхиляють.

22. Результат:

   ```text
   ▶ started: pending
   ▶ after first run: suspended | runs: 1
   ▶ after signal: suspended | runs: 2
   ▶ after 7 days: completed "TRK-1" | runs: 3
   ▶ charge order-1:charge | review mail
   ▶ step:charge, signal:await-delivery, sleep:before-review, step:review-mail
   ```
   Workflow — це `async`-метод, який виконується з початку при кожному відновленні: `run` викликався тричі (старт, після сигналу, після сну), а побічні ефекти — по одному разу, бо завершені кроки повертають записані результати. Крок отримує стабільний `idempotencyKey` (`order-1:charge`), який передають зовнішній системі. Очікування сигналу й сон паркують екземпляр (`suspended`) у сховищі без зайнятих таймерів чи воркерів, а `ManualWorkflowClock` дозволяє «прожити» сім днів одним `advance`. Журнал показує все, що було записано: крок, очікування сигналу, сон, крок.

23. Результат:

   ```text
   ▶ late: failed not delivered in 3 days | charge reserve release refund
   ▶ stock: failed Step "reserve" failed after 1 attempt(s) | charge reserve refund
   ▶ damaged: failed returned | charge reserve release refund
   ▶ happy: completed TRK-4 | charge reserve
   ```
   Компенсації завершених кроків виконуються **у зворотному порядку**. У `late` таймер на 3 дні виграв, `ctx.fail` запустив `release`, а потім `refund`. У `stock` крок `reserve` кинув `NonRetryableStepError` на першій спробі: він не завершився, тому його компенсація не реєструвалась, і відкотився лише `charge` (`refund`). У `damaged` обидва сигнали були вже записані, коли екземпляр дійшов до очікування, і виграв той, що записаний першим (`returned`). Успішний `happy` завершується без компенсацій.

24. Результат:

   ```text
   ▶ created: true false
   ▶ WorkflowIdConflictError
   ▶ after drain 1: suspended 
   ▶ after drain 2: suspended 
   ▶ after drain 3: completed charged 10
   ▶ #1 pay-1:charge | #2 pay-1:charge | #3 pay-1:charge
   ```
   `start()` із наявним `id` і тим самим входом нічого не створює (`created: false`), а з іншим входом кидає `WorkflowIdConflictError`: ідентифікатор екземпляра ідемпотентний щодо входу, тож повтор запиту «створити оплату» не задвоїть процес. Невдалий крок повторюється за `retry`: першу спробу нічого не очікувало, після невдачі екземпляр паркується до кінця `backoff` (`suspended`), а `ManualWorkflowClock.advance` наближає цей момент. `idempotencyKey` однаковий у всіх спробах (`pay-1:charge`), саме тому зовнішня система може відрізнити повтор від нового платежу.

25. Результат:

   ```text
   ▶ deployed v1: v1 suspended
   ▶ renamed step: v1 failed — Instance "x1" of workflow "order@1" does not match its journ…
   ▶ new instance runs v2, pinned runs v1
   ▶ x2: v2 completed "v2 done"
   ▶ x3: v1 completed "v1 done"
   ```
   Журнал прив'язаний до **імен** кроків. Новий клас із перейменованим кроком (`charge-card` замість `charge`) знайшов у журналі записи, яких не досягнув, і екземпляр завершився з `failed` до першого нового кроку: інакше картку списали б вдруге під ключем, якого провайдер не бачив. Компенсації тут не виконуються, бо їх задає код, що перестав збігатися. Правильний шлях — нова версія: `@Workflow("order", { version: 2 })` разом зі старим класом; нові екземпляри запускаються на найвищій версії (`v2`), `version: 1` у `start()` закріплює потрібну, а екземпляри `v1` доживають до кінця на старому коді.

26. Результат:

   ```text
   ▶ capped: peak 1
   ▶ open: peak 3
   ▶ order: capped13 capped11 capped12 capped10
   ```
   `concurrency: { limit: 1 }` дозволяє виконуватися одному екземпляру одночасно (`peak 1`), решта чекає на слот; без ліміту три виконалися паралельно (`peak 3`). Пріоритет — ціле від 1 до 2 097 151: менше число раніше (`11`, потім `12`, потім `10`), а екземпляр **без** пріоритету йде перед усіма, що його мають (`13`). Слот лімітів зайнятий лише під час виконання, а не під час сну чи очікування, тож екземпляр, запаркований на дні, нікого не блокує.

27. Liveness відповідає на питання «чи не зламаний процес»: якщо вона падає, оркестратор перезапускає контейнер. Тому в ній **не перевіряють залежності** (база, що лежить, не полагодиться перезапуском застосунку, а перезапуск лише додасть навантаження), максимум — показники самого процесу (наприклад, купа пам'яті). Readiness відповідає на питання «чи може застосунок обслуговувати запити зараз»: якщо вона падає, трафік тимчасово не надсилають, але контейнер не вбивають. Тут перевіряють залежності, без яких застосунок не працює (база, критичні зовнішні API), з таймаутами, а некритичні — з `degradedOnFailure()`. Результат `degraded` дає код 200 (застосунок працює, тільки гірше), а `down` — 503. Дорогі перевірки кешують через `cacheFor()`, щоб опитування оркестратора не навантажували залежність, а `gracefulShutdownTimeoutMs` дає час прибрати екземпляр з балансування при зупинці.

28. Декоратори — це лише метадані, які читає один глобальний interceptor, а interceptor-и в Nest виконуються навколо **точок входу** (методів контролера, резолвера, gateway чи обробника повідомлення). Метод звичайного провайдера не обгорнутий interceptor-ом, тому декоратор там нічого не робить (при старті буде попередження); обгортання довільних методів провайдерів не зачепило б request-scoped і transient екземпляри, які Nest створює після старту, а повтори, сховані глибоко в сервісах, множаться. Усередині сервісів використовують **об'єкт політики**: `ResilienceService.preset("name")` чи `.create(options, name)` повертає політику, а `policy.execute(({ signal, attempt }) => ...)` виконує виклик із таймаутом, повтором, breaker-ом і bulkhead-ом. Політика створюється один раз (у конструкторі), а breaker preset-а спільний із маршрутами, що його використовують. Оскільки політика не знає HTTP-методу, її повтор застосовується завжди — обгортати слід лише безпечні до повторення дії.

29. У стані **closed** виклики проходять, а breaker ковзним вікном (останні N викликів чи за часом) рахує частку збоїв. Коли викликів не менше `minimumCalls`, а частка збоїв — не менша за `failureRateThreshold`, він переходить в **open**: виклики відхиляються одразу з `CircuitOpenError` (`503` із `Retry-After`), залежність не навантажується. Після `openDuration` breaker стає **half-open** і пропускає обмежену кількість пробних викликів (`halfOpenMaxCalls`): успіх закриває його, збій знову відкриває. Налаштування: `minimumCalls` достатньо високий, щоб кілька нічних помилок не відкривали breaker; `openDuration` близький до типового часу відновлення залежності; `recordIf` виключає помилки, що не є збоєм залежності (клієнтські 4xx); обов'язковий таймаут на кожен виклик, бо breaker вчиться лише на завершених викликах, а завислий виклик не рахується й може тримати half-open. Стан breaker-а — у процесі, тож кожен екземпляр відкриває його сам, і в разі спільного breaker-а preset-а — один на залежність у межах екземпляра.

30. За ключем `Idempotency-Key` interceptor рахує відбиток запиту (SHA-256 від scope, методу, URL і тіла з відсортованими ключами) і атомарно бере блокування на запис `<scope>:<key>` у сховищі. Поки handler працює, блокування поновлюється кожні `lockTtl / 3`, а якщо екземпляр упав, воно спливає, і повтор може перехопити ключ. Після завершення блокування стає записом зі статусом, тілом і коротким списком заголовків (`Location`, `Content-Type`, `Content-Language`, `Content-Location`, `ETag`, `Last-Modified`). Повтор із тим самим ключем: якщо перший ще виконується — `409 IDEMPOTENCY_KEY_IN_USE` із `Retry-After`; якщо завершився — збережена відповідь із `Idempotent-Replayed: true`, а handler не виконується; якщо відбиток інший — `422 IDEMPOTENCY_KEY_REUSED`. Зберігаються 2xx і детерміновані 4xx; 5xx і невідомі помилки звільняють ключ (змінюється `storeIf`). Це захищає від повторів **однієї спроби**; дві різні спроби з різними ключами — окремі, тому стан («замовлення вже оплачене») перевіряє сервіс.

31. Збереження даних і публікація події — два записи в дві різні системи (база й брокер чи пам'ять), а спільної транзакції немає. Якщо спершу зберегти, а потім опублікувати, падіння між кроками губить подію; якщо спершу опублікувати, а потім зберегти, подія може повідомити про неіснуюче замовлення; повтор публікації при помилці породжує дублікат, бо таймаут після успіху виглядає як збій. `EventEmitter2`, CQRS `EventBus` і `ClientProxy.emit()` публікують **з пам'яті процесу**, тому подія зникає разом із процесом і не залежить від того, чи зафіксувалася транзакція. Outbox перетворює подію на рядок у **тій самій транзакції**, що й дані: або фіксується все, або нічого. Далі relay публікує зафіксовані рядки з повторами й мертвими листами, а гарантія — «щонайменше один раз», тож споживачі дедуплікують через inbox за `id` повідомлення.

32. Relay публікує повідомлення й лише потім позначає його опублікованим. Якщо він упав у проміжку між двома кроками, інший relay (після спливання оренди пачки `relay.lease`) опублікує повідомлення знову. Таймаут публікації теж не відрізняє «доставлено» від «не доставлено». «Рівно один» у розподіленій системі без дедуплікації неможливий, тому дублікат вважають нормою. Безпечним його робить **споживач**: обробник із `consumer` пише в таблицю inbox пару (споживач, `id` повідомлення) в тій самій транзакції (`processInTransaction`), тож повторна доставка того самого `id` тому самому споживачеві пропускається. Імена споживачів мають бути стабільними, inbox очищають за розкладом (`prune`), а для зовнішніх систем без транзакцій передають ключ ідемпотентності (`id` повідомлення). Порядок гарантується лише в межах `key`.

33. Оренда спливає за часом, а власник може «зависнути» довше за `ttl` (збирання сміття, обмін пам'яті, міграція ВМ, зупинка в налагоджувачі), нічого не поновлюючи; тим часом інший екземпляр бере оренду й починає працювати. Коли перший прокидається, він ще не знає, що втратив замок, і його запис, що вже в дорозі, може перезаписати свіжіший результат. Тому замок гарантує виключення лише «за умови, що власник живий і встигає поновлювати». Fencing-токен — це число, що зростає з кожним захопленням ключа: утримувач передає його разом із записом, а сховище (база) відхиляє запис із токеном, меншим за вже бачений (`WHERE token <= :token` в одному запиті з записом). Крім того, `Lock.signal` переривається при втраті замка (`LockLostError`), а подію `lock-lost` слід винести в сповіщення: вона означає, що поновлення не вдавалися довше за `ttl`.

34. Черга (BullMQ) — одна одиниця фонової роботи за раз (надіслати лист, перекодувати відео) з паралельністю, пріоритетами й відкладеними завданнями; один відкладений крок на кшталт «скасувати замовлення, якщо не сплачено за годину» — це відкладене завдання та статус у рядку. Сага CQRS перетворює події на команди всередині процесу й підходить там, де втрата стану під час перезапуску прийнятна. Workflow потрібен для процесу з кількох кроків, що чекає годинами чи днями на таймери й зовнішні події, мусить пережити перезапуск і розгортання та має скасувати вже зроблене при невдачі чи скасуванні: стан у журналі в базі, крок виконується щонайменше раз із стабільним `idempotencyKey`, компенсації йдуть у зворотному порядку, а початок workflow можна зафіксувати в тій самій транзакції, що й замовлення. Платою є дисципліна детермінізму коду й версіонування.

35. `run()` виконується з початку при кожному відновленні (після сну, сигналу, повтору, падіння), тож код між кроками має щоразу ухвалювати однакові рішення: усе, що торкається зовнішнього світу, — у кроці; замість `Date.now()`, `Math.random()` і `randomUUID()` — `ctx.now()`, `ctx.random()`, `ctx.uuid()` (їх значення журналюються); імена кроків, сну й очікувань унікальні в межах запуску (у циклі з індексом); `Promise.race` і `Promise.any` не безпечні, а `Promise.all` над кроками безпечний; стан запуску — у локальних змінних, а не в `this`; усередині кроку не викликають методи `ctx`. Журнал прив'язаний до імен кроків, і ім'я входить в `idempotencyKey`: після перейменування запущений екземпляр не знайде в журналі запису для нового імені й повторив би списання під ключем, якого зовнішня система не бачила, тому рушій завершує його помилкою «does not match its journal» без компенсацій. Зміни послідовності кроків випускають як нову версію `@Workflow(name, { version })` і тримають старий клас зареєстрованим, поки його екземпляри не завершаться.

36. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { HealthCheck, HealthCheckService, HealthIndicatorService, TerminusModule } from "@nestjs/terminus";
   
   const state = { dbDelay: 0, dbBroken: false, cacheBroken: false };
   const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
   
   @Injectable()
   class DbIndicator {
     constructor(private readonly his: HealthIndicatorService) {}
   
     isHealthy(key: string) {
       return this.his
         .check(key)
         .attempt(async () => {
           await sleep(state.dbDelay);
           if (state.dbBroken) throw new Error("db down");
         })
         .degradedAfter("30ms")
         .withTimeout("100ms");
     }
   }
   
   @Injectable()
   class CacheIndicator {
     constructor(private readonly his: HealthIndicatorService) {}
   
     isHealthy(key: string) {
       return this.his
         .check(key)
         .attempt(async () => {
           if (state.cacheBroken) throw new Error("cache down");
         })
         .degradedOnFailure();
     }
   }
   
   @Controller("health")
   class HealthController {
     constructor(
       private health: HealthCheckService,
       private db: DbIndicator,
       private cache: CacheIndicator,
     ) {}
   
     @Get("live")
     @HealthCheck()
     live() {
       return this.health.check([]);
     }
   
     @Get("ready")
     @HealthCheck()
     ready() {
       return this.health.check([() => this.db.isHealthy("db"), () => this.cache.isHealthy("cache")]);
     }
   }
   
   @Module({ imports: [TerminusModule], controllers: [HealthController], providers: [DbIndicator, CacheIndicator] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   
   async function ready(label: string) {
     const res = await fetch(url + "/health/ready");
     const body = await res.json();
     console.log(`${label}: ${res.status} ${body.status}`);
   }
   
   await ready("all fine");
   state.cacheBroken = true;
   await ready("cache broken");
   state.dbDelay = 60;
   await ready("cache broken, db slow");
   state.dbDelay = 300;
   await ready("db hung");
   state.dbDelay = 0;
   state.dbBroken = true;
   await ready("db broken");
   console.log("live:", (await fetch(url + "/health/live")).status);
   await app.close();
   ```

37. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { HealthCheck, HealthCheckService, HealthIndicatorService, TerminusModule } from "@nestjs/terminus";
   
   let waiting = 0;
   
   @Injectable()
   class QueueIndicator {
     constructor(private readonly his: HealthIndicatorService) {}
   
     isHealthy(key: string) {
       const indicator = this.his.check(key);
       if (waiting > 100) return indicator.down({ waiting, message: "queue overflow" });
       if (waiting > 10) return indicator.degraded({ waiting });
       return indicator.up({ waiting });
     }
   }
   
   @Controller("health")
   class HealthController {
     constructor(
       private health: HealthCheckService,
       private queue: QueueIndicator,
     ) {}
   
     @Get()
     @HealthCheck()
     check() {
       return this.health.check([() => this.queue.isHealthy("queue")]);
     }
   }
   
   @Module({ imports: [TerminusModule], controllers: [HealthController], providers: [QueueIndicator] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   
   for (waiting of [5, 50, 500]) {
     const res = await fetch(url + "/health");
     const body = await res.json();
     console.log(res.status, JSON.stringify(body.details.queue));
   }
   await app.close();
   ```

38. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Resilience, ResilienceModule, ResilienceService } from "@nestjs/resilience";
   
   let carrierCalls = 0;
   let carrierUp = false;
   
   class Carrier {
     static async getQuote() {
       carrierCalls++;
       if (!carrierUp) throw new Error("carrier 500");
       return 4.99;
     }
   }
   
   @Controller("quotes")
   class QuotesController {
     @Get()
     @Resilience("carrier")
     quote() {
       return Carrier.getQuote();
     }
   }
   
   @Injectable()
   class RepricingService {
     private readonly policy;
   
     constructor(resilience: ResilienceService) {
       this.policy = resilience.preset("carrier");
     }
   
     async reprice() {
       try {
         return await this.policy.execute(() => Carrier.getQuote());
       } catch (e) {
         return (e as Error).constructor.name;
       }
     }
   }
   
   @Module({
     imports: [
       ResilienceModule.forRoot({
         presets: {
           carrier: {
             timeout: "100ms",
             retry: { attempts: 2, backoff: { delay: "5ms", jitter: "none" } },
             circuitBreaker: { minimumCalls: 2, failureRateThreshold: 50, openDuration: "200ms" },
           },
         },
       }),
     ],
     controllers: [QuotesController],
     providers: [RepricingService],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   const service = app.get(RepricingService);
   
   console.log("service:", await service.reprice(), "| carrier calls:", carrierCalls);
   console.log("service:", await service.reprice(), "| carrier calls:", carrierCalls);
   const before = carrierCalls;
   const res = await fetch(url + "/quotes");
   console.log("route:", res.status, "| reached carrier:", carrierCalls !== before, "| retry-after:", res.headers.get("retry-after"));
   console.log("breaker:", app.get(ResilienceService).circuitBreaker("carrier").state);
   
   carrierUp = true;
   await new Promise((resolve) => setTimeout(resolve, 250));
   const probe = await fetch(url + "/quotes");
   console.log("after openDuration:", probe.status, await probe.text(), "| breaker:", app.get(ResilienceService).circuitBreaker("carrier").state);
   await app.close();
   ```

39. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Fallback, Resilience, ResilienceModule, ResilienceService } from "@nestjs/resilience";
   
   let carrierCalls = 0;
   
   @Controller("quotes")
   class QuotesController {
     @Get()
     @Resilience("carrier")
     @Fallback("flatRate")
     async quote() {
       carrierCalls++;
       return { service: "ground", price: 6.9 };
     }
   
     flatRate(error: Error) {
       return { service: "flat-rate", price: 4.99, reason: error.constructor.name };
     }
   }
   
   @Module({
     imports: [ResilienceModule.forRoot({ presets: { carrier: { circuitBreaker: { openDuration: "10s" } } } })],
     controllers: [QuotesController],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   const breaker = app.get(ResilienceService).circuitBreaker("carrier");
   
   async function quote() {
     const res = await fetch(url + "/quotes");
     return `${res.status} ${await res.text()}`;
   }
   
   console.log("closed:", breaker.state, "|", await quote(), "| calls:", carrierCalls);
   breaker.trip();
   console.log("open  :", breaker.state, "|", await quote(), "| calls:", carrierCalls);
   await app.close();
   ```

40. Один з розв'язків:

   ```ts
   import { Controller, Header, Module, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Idempotent, IdempotencyModule } from "@nestjs/idempotency";
   
   const orders: number[] = [];
   
   @Controller("orders")
   class OrdersController {
     @Post()
     @Idempotent({ required: true })
     @Header("Location", "/orders/1")
     create() {
       orders.push(orders.length + 1);
       return { id: orders.length };
     }
   }
   
   @Module({ imports: [IdempotencyModule.forRoot({})], controllers: [OrdersController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   
   async function create(key: string) {
     const res = await fetch(url + "/orders", { method: "POST", headers: { "idempotency-key": key } });
     console.log(res.status, "location:", res.headers.get("location"), "replayed:", res.headers.get("idempotent-replayed"), "body:", await res.text());
   }
   
   await create("order-1");
   await create("order-1");
   await create("order-2");
   console.log("orders created:", orders.length);
   await app.close();
   ```

41. Один з розв'язків:

   ```ts
   import { Controller, HttpException, Module, Post, Query } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Idempotent, IdempotencyModule } from "@nestjs/idempotency";
   
   let charges = 0;
   
   @Controller("pay")
   class PayController {
     @Post()
     @Idempotent({ storeIf: (status) => status < 500 || status === 503 })
     pay(@Query("fail") fail?: string) {
       if (fail === "after-charge") {
         charges++;
         throw new HttpException("markPaid failed", 503);
       }
       if (fail === "crash") throw new Error("boom");
       charges++;
       return { ok: true };
     }
   }
   
   @Module({ imports: [IdempotencyModule.forRoot({})], controllers: [PayController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   
   async function pay(key: string, fail?: string) {
     const res = await fetch(url + "/pay" + (fail ? `?fail=${fail}` : ""), { method: "POST", headers: { "idempotency-key": key } });
     return `${res.status} replayed=${res.headers.get("idempotent-replayed")}`;
   }
   
   console.log("503 first :", await pay("a", "after-charge"));
   console.log("503 retry :", await pay("a", "after-charge"));
   console.log("500 first :", await pay("b", "crash"));
   console.log("500 retry :", await pay("b"));
   console.log("charges:", charges);
   await app.close();
   ```

42. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InMemoryOutboxStore, OnOutboxMessage, Outbox, OutboxModule, OutboxRelay, OutboxStorage } from "@nestjs/outbox";
   
   interface Order {
     id: string;
   }
   
   const orders: Order[] = [];
   const received: string[] = [];
   
   @Injectable()
   class OrdersService {
     constructor(private readonly outbox: Outbox) {}
   
     async place(tx: unknown, order: Order, failAfter = false) {
       orders.push(order);
       await this.outbox.add(tx, [
         { topic: "order.placed", key: order.id, payload: order },
         { topic: "inventory.reserve", key: order.id, payload: order },
       ]);
       if (failAfter) throw new Error("constraint violation");
     }
   }
   
   @Injectable()
   class Handlers {
     @OnOutboxMessage("order.placed", { consumer: "email" })
     email(order: Order) {
       received.push(`email ${order.id}`);
     }
   
     @OnOutboxMessage("inventory.reserve", { consumer: "inventory" })
     reserve(order: Order) {
       received.push(`reserve ${order.id}`);
     }
   }
   
   @Module({
     imports: [OutboxModule.forRoot({ relay: { enabled: false }, route: () => "local" })],
     providers: [OrdersService, Handlers],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const store = app.get(OutboxStorage).messages as InMemoryOutboxStore;
   const service = app.get(OrdersService);
   const relay = app.get(OutboxRelay);
   
   await store.transaction((tx) => service.place(tx, { id: "o1" }));
   try {
     await store.transaction(async (tx) => {
       await service.place(tx, { id: "o2" }, true);
     });
   } catch (e) {
     console.log("o2 failed:", (e as Error).message);
     orders.pop();
   }
   
   console.log("pending:", (await relay.stats()).pending, "| orders:", orders.map((o) => o.id).join(","));
   console.log("run:", JSON.stringify(await relay.runOnce()));
   console.log(received.join(" | "));
   await app.close();
   ```

43. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InMemoryOutboxStore, OnOutboxMessage, Outbox, OutboxDeadLetters, OutboxModule, OutboxRelay, OutboxStorage } from "@nestjs/outbox";
   
   let storageUp = false;
   const generated: string[] = [];
   
   @Injectable()
   class ReportHandler {
     @OnOutboxMessage("report.generate", { consumer: "reports" })
     generate(payload: { name?: string }) {
       if (typeof payload.name !== "string") throw new TypeError("name must be a string");
       if (!storageUp) throw new Error("storage unavailable");
       generated.push(payload.name);
     }
   }
   
   @Module({
     imports: [
       OutboxModule.forRoot({
         relay: { enabled: false },
         retry: {
           attempts: 5,
           backoff: { delay: "10ms", jitter: "none" },
           retryIf: (error) => !(error instanceof TypeError),
         },
       }),
     ],
     providers: [ReportHandler],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const store = app.get(OutboxStorage).messages as InMemoryOutboxStore;
   const relay = app.get(OutboxRelay);
   
   await store.transaction((tx) =>
     app.get(Outbox).add(tx, [
       { topic: "report.generate", payload: {} },
       { topic: "report.generate", payload: { name: "march" } },
     ]),
   );
   
   let retried = 0;
   for (let i = 1; i <= 4; i++) {
     const run = await relay.runOnce();
     retried += run.retried;
     if (i === 2) storageUp = true;
     console.log(`run ${i}: claimed=${run.claimed} retried=${run.retried} published=${run.published} deadLettered=${run.deadLettered}`);
     await new Promise((resolve) => setTimeout(resolve, 30));
   }
   const dead = await app.get(OutboxDeadLetters).list({});
   console.log("dead letters:", dead.map((d) => `${d.reason}/${d.attempts}`).join(","));
   console.log("generated:", generated.join(","), "| total retries:", retried);
   await app.close();
   ```

44. Один з розв'язків:

   ```ts
   import { ConflictException, Controller, HttpCode, Injectable, Module, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { LockNotAcquiredError, Locks, LocksModule } from "@nestjs/locks";
   
   const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
   let runs = 0;
   
   @Injectable()
   class ExportService {
     async run() {
       runs++;
       await sleep(200);
       return { exported: true };
     }
   }
   
   @Controller("exports")
   class ExportsController {
     constructor(
       private readonly locks: Locks,
       private readonly exportService: ExportService,
     ) {}
   
     @Post()
     @HttpCode(200)
     async start() {
       try {
         return await this.locks.withLock("nightly-export", () => this.exportService.run());
       } catch (e) {
         if (e instanceof LockNotAcquiredError) throw new ConflictException("An export is already running");
         throw e;
       }
     }
   }
   
   @Module({ imports: [LocksModule.forRoot({})], controllers: [ExportsController], providers: [ExportService] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   
   async function start() {
     const res = await fetch(url + "/exports", { method: "POST" });
     return `${res.status} ${(await res.json()).message ?? "exported"}`;
   }
   
   const first = start();
   await sleep(20);
   const second = start();
   console.log("first :", await first);
   console.log("second:", await second);
   console.log("third :", await start());
   console.log("runs:", runs);
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InMemoryLockStore, Locks, LocksModule, LocksStorage, ManualLockClock } from "@nestjs/locks";
   
   const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
   const store = new InMemoryLockStore();
   
   class FencedRepository {
     private value = "";
     private token = 0;
   
     write(value: string, token: number) {
       if (token < this.token) return false;
       this.value = value;
       this.token = token;
       return true;
     }
   
     read() {
       return this.value;
     }
   }
   
   function createInstance(clock?: ManualLockClock) {
     @Injectable()
     class Registrar {
       constructor(storage: LocksStorage) {
         storage.registerSource(store);
       }
     }
   
     @Module({ imports: [LocksModule.forRoot({ ttl: "900ms", ...(clock ? { clock } : {}) })], providers: [Registrar] })
     class InstanceModule {}
   
     return NestFactory.createApplicationContext(InstanceModule, { logger: false });
   }
   
   const repository = new FencedRepository();
   const pausedClock = new ManualLockClock();
   const a = await createInstance(pausedClock);
   const lockA = await a.get(Locks).acquire("stock", { ttl: "300ms" });
   const staleValue = "A: stale count";
   console.log("A token:", lockA!.fencingToken);
   
   await sleep(500);
   const b = await createInstance();
   const lockB = await b.get(Locks).acquire("stock", { ttl: "300ms" });
   console.log("B token:", lockB!.fencingToken);
   console.log("B write:", repository.write("B: fresh count", lockB!.fencingToken));
   
   console.log("A write after waking:", repository.write(staleValue, lockA!.fencingToken));
   console.log("value:", repository.read());
   
   await lockB!.release();
   await a.close();
   await b.close();
   ```

46. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InMemoryLockStore, LocksEvents, LocksModule, LocksStorage, WithoutOverlapping } from "@nestjs/locks";
   
   const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
   const sharedStore = new InMemoryLockStore();
   let executions = 0;
   
   function createInstance() {
     @Injectable()
     class Registrar {
       constructor(storage: LocksStorage) {
         storage.registerSource(sharedStore);
       }
     }
   
     @Injectable()
     class IndexJob {
       @WithoutOverlapping({ key: "rebuild" })
       async rebuild() {
         executions++;
         await sleep(150);
         return "rebuilt";
       }
     }
   
     @Module({ imports: [LocksModule.forRoot({})], providers: [Registrar, IndexJob] })
     class InstanceModule {}
   
     return NestFactory.createApplicationContext(InstanceModule, { logger: false }).then((app) => ({
       app,
       job: app.get(IndexJob),
       events: app.get(LocksEvents),
     }));
   }
   
   const [a, b] = [await createInstance(), await createInstance()];
   const skips: string[] = [];
   for (const instance of [a, b]) instance.events.jobSkips$.subscribe((e) => skips.push(e.reason));
   
   const results = await Promise.all([a.job.rebuild(), b.job.rebuild()]);
   console.log("results:", results.map(String).join(", "), "| executions:", executions);
   console.log("skips:", skips.join(","));
   console.log("later:", await a.job.rebuild(), "| executions:", executions);
   await a.app.close();
   await b.app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ManualWorkflowClock, Workflow, WorkflowClient, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";
   
   const seen: { phase: string; now: number; random: number }[] = [];
   
   @Workflow("invoice")
   class Invoice implements WorkflowRunner<void, string> {
     async run(ctx: WorkflowContext) {
       seen.push({ phase: "before", now: ctx.now(), random: ctx.random() });
       await ctx.sleep("nap", "1h");
       seen.push({ phase: "after", now: ctx.now(), random: ctx.random() });
       return "done";
     }
   }
   
   const clock = new ManualWorkflowClock();
   
   @Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false }, clock })], providers: [Invoice] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const client = app.get(WorkflowClient);
   const worker = app.get(WorkflowWorker);
   
   await client.start(Invoice, undefined, { id: "inv-1" });
   await worker.drain();
   clock.advance("1h");
   await worker.drain();
   
   const [first, replayBefore, replayAfter] = seen;
   console.log("executions:", seen.map((s) => s.phase).join(", "));
   console.log("before is stable on replay:", first.now === replayBefore.now && first.random === replayBefore.random);
   console.log("after differs from before:", replayAfter.now !== first.now && replayAfter.random !== first.random);
   console.log("hour apart:", (replayAfter.now - first.now) / 3_600_000);
   console.log("status:", (await client.getStatus("inv-1"))!.status);
   await app.close();
   ```

48. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Workflow, WorkflowClient, WorkflowSignal, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";
   
   const ship = new WorkflowSignal<void>("ship");
   const log: string[] = [];
   
   @Workflow("shipping")
   class Shipping implements WorkflowRunner<{ id: string }, string> {
     async run(ctx: WorkflowContext, input: { id: string }) {
       await ctx.step("charge", () => void log.push(`charge ${input.id}`), { compensate: () => void log.push(`refund ${input.id}`) });
       await ctx.step("pack", () => void log.push(`pack ${input.id}`), { compensate: () => void log.push(`unpack ${input.id}`) });
       await ctx.waitForSignal("await-ship", ship, { key: input.id });
       return "shipped";
     }
   }
   
   @Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false } })], providers: [Shipping] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const client = app.get(WorkflowClient);
   const worker = app.get(WorkflowWorker);
   
   await client.start(Shipping, { id: "a" }, { id: "a" });
   await client.start(Shipping, { id: "b" }, { id: "b" });
   await worker.drain();
   
   console.log("cancel accepted:", (await client.cancel("a", "customer asked")).accepted);
   console.log("terminate accepted:", (await client.terminate("b", "refunded by hand")).accepted);
   await worker.drain();
   
   for (const id of ["a", "b"]) {
     const s = (await client.getStatus(id))!;
     console.log(`${id}: ${s.status} (${s.error?.message})`);
   }
   console.log(log.join(" | "));
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { NonRetryableStepError, Workflow, WorkflowClient, WorkflowsModule, WorkflowWorker, type WorkflowContext, type WorkflowRunner } from "@nestjs/workflows";
   
   let inStock = false;
   const log: string[] = [];
   
   @Workflow("order")
   class Order implements WorkflowRunner<void, string> {
     async run(ctx: WorkflowContext) {
       await ctx.step("charge", () => void log.push("charge"));
       ctx.setStatus("paid");
       await ctx.step("reserve", () => {
         log.push("reserve");
         if (!inStock) throw new NonRetryableStepError("out of stock");
       });
       return "reserved";
     }
   }
   
   @Module({ imports: [WorkflowsModule.forRoot({ worker: { enabled: false } })], providers: [Order] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const client = app.get(WorkflowClient);
   const worker = app.get(WorkflowWorker);
   
   async function show(label: string) {
     const s = (await client.getStatus("o1"))!;
     console.log(`${label}: ${s.status} custom=${JSON.stringify(s.customStatus)}${s.output ? ` output=${s.output}` : ""}`);
   }
   
   await client.start(Order, undefined, { id: "o1" });
   await worker.drain();
   await show("first run");
   inStock = true;
   await client.retry("o1");
   await show("after retry()");
   await worker.drain();
   await show("after drain");
   console.log("steps:", log.join(" → "));
   await app.close();
   ```

50. Один з розв'язків:

   ```ts
   import { Body, Controller, Injectable, Module, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Idempotent, IdempotencyModule } from "@nestjs/idempotency";
   import { InMemoryOutboxStore, OnOutboxMessage, Outbox, OutboxModule, OutboxRelay, OutboxStorage } from "@nestjs/outbox";
   
   const captured: number[] = [];
   const receipts: string[] = [];
   
   @Injectable()
   class PaymentsService {
     constructor(
       private readonly outbox: Outbox,
       private readonly storage: OutboxStorage,
     ) {}
   
     async capture(amount: number) {
       const store = this.storage.messages as InMemoryOutboxStore;
       return store.transaction(async (tx) => {
         captured.push(amount);
         await this.outbox.add(tx, { topic: "payment.captured", key: `p${captured.length}`, payload: { amount } });
         return { id: captured.length, amount };
       });
     }
   }
   
   @Controller("payments")
   class PaymentsController {
     constructor(private readonly payments: PaymentsService) {}
   
     @Post()
     @Idempotent({ required: true })
     pay(@Body() body: { amount: number }) {
       return this.payments.capture(body.amount);
     }
   }
   
   @Injectable()
   class ReceiptHandler {
     @OnOutboxMessage("payment.captured", { consumer: "receipts" })
     send(payload: { amount: number }) {
       receipts.push(`receipt for ${payload.amount}`);
     }
   }
   
   @Module({
     imports: [IdempotencyModule.forRoot({}), OutboxModule.forRoot({ relay: { enabled: false } })],
     controllers: [PaymentsController],
     providers: [PaymentsService, ReceiptHandler],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   
   async function pay(key: string, amount: number) {
     const res = await fetch(url + "/payments", {
       method: "POST",
       headers: { "content-type": "application/json", "idempotency-key": key },
       body: JSON.stringify({ amount }),
     });
     return `${res.status}${res.headers.get("idempotent-replayed") === "true" ? " (replayed)" : ""}`;
   }
   
   const statuses = [await pay("k1", 100), await pay("k1", 100), await pay("k1", 100), await pay("k2", 250)];
   console.log("responses:", statuses.join(", "));
   console.log("captured:", captured.join(","));
   
   const relay = app.get(OutboxRelay);
   console.log("pending before relay:", (await relay.stats()).pending);
   await relay.runOnce();
   console.log("pending after relay:", (await relay.stats()).pending);
   console.log("receipts:", receipts.join(" | "));
   await app.close();
   ```
