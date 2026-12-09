# NestJS: кешування й обмеження частоти запитів

Обидві теми — про те, щоб застосунок не робив зайвої роботи. Кеш запам'ятовує результат дорогої операції й віддає його повторно, поки той не застарів. Обмеження частоти (rate limiting) не дає одному клієнтові змусити сервер працювати надто багато: підбирати паролі, вичерпувати платне API, валити базу. У Nest для цього є `@nestjs/cache-manager` (поверх `cache-manager` і Keyv) і `@nestjs/throttler`. Ця нотатка — про обидва пакети, про їхні неочевидні поведінки і про рішення, які доводиться приймати самому: що кешувати, під яким ключем, як інвалідувати, кого і як рахувати.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [interceptors.md](interceptors.md), [guards.md](guards.md), [dynamic-modules.md](dynamic-modules.md), [configuration.md](configuration.md), [http-features.md](http-features.md), [authentication.md](authentication.md), [database-typeorm.md](database-typeorm.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `GET /path` і `→ 200 …` — запит і відповідь (рядки під запитом — його заголовки, рядки з відступом під відповіддю — заголовки відповіді), `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Що і де кешувати

Кеш буває на кількох рівнях, і в застосунку Nest зазвичай поєднують кілька:

| Рівень | Хто зберігає | Чим керують | Приклад |
|---|---|---|---|
| HTTP-кеш клієнта, CDN, проксі | браузер, Cloudflare, nginx | заголовки `Cache-Control`, `ETag` | статичні довідники, публічні сторінки |
| кеш відповідей застосунку | процес Nest або Redis | `CacheInterceptor` | `GET /products` для всіх однаковий |
| кеш даних у сервісі | процес Nest або Redis | `Cache` з `CACHE_MANAGER` | курс валют, профіль, результат важкого запиту |
| кеш у базі | СУБД | індекси, матеріалізовані представлення | агрегати для звітів |

Будь-який кеш вимагає трьох рішень. **Ключ** — що саме визначає результат (URL? користувач? мова? версія даних?). **Час життя** (TTL) — скільки можна віддавати застарілі дані. **Інвалідація** — як прибрати запис, коли дані змінилися раніше, ніж минув TTL. Помилка в ключі дає витік даних між користувачами, помилка в інвалідації — застарілі дані, відсутність TTL — нескінченне зростання пам'яті.

---

## 2. `CacheModule` і API кешу

`CacheModule.register(options)` надає провайдер з токеном `CACHE_MANAGER` — об'єкт кешу з `cache-manager`. Пакет також експортує абстрактний клас `Cache`, зареєстрований як псевдонім (`useExisting: CACHE_MANAGER`): його можна вказати типом параметра конструктора без `@Inject`. За замовчуванням усе зберігається в пам'яті процесу.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register({ ttl: 100 })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);

await cache.set("rate:usd", 41.5);
await cache.set("config", { theme: "dark" }, 0);
console.log(await cache.get("rate:usd"), await cache.get("missing"));

await new Promise((resolve) => setTimeout(resolve, 150));
console.log(await cache.get("rate:usd"), await cache.get("config"));

await cache.del("config");
console.log(await cache.get("config"));
await app.close();
```

```text
▶ 41.5 undefined
▶ undefined { theme: 'dark' }
▶ undefined
```

- `ttl` — у **мілісекундах**, і в `register()`, і третім аргументом `set()`. `0` — без терміну. Якщо `ttl` не задано зовсім, записи вічні: кеш у пам'яті росте, доки процес живий.
- Промах — `undefined`. Тому кешувати `undefined` безглуздо: його не відрізнити від відсутності запису. «Немає даних» кешують явним значенням (`null` чи `{ found: false }`).
- `del(key)`, `mdel(keys)`, `clear()` — видалення; `wrap(key, fn, ttl)` — «взяти або обчислити» (розділ 3).

**Сховище в пам'яті зберігає посилання, а не копію.** Об'єкт, що повернув `get()`, — той самий, що потрапив у `set()`. Змінений після запису об'єкт змінює і запис у кеші, а зміна отриманого значення псує кеш для всіх наступних читачів:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";
import { Keyv } from "keyv";

class Price {
  constructor(public amount: number, public at: Date) {}
  label() {
    return `${this.amount} UAH`;
  }
}

@Module({ imports: [CacheModule.register()] })
class MemoryModule {}

@Module({ imports: [CacheModule.register({ stores: [new Keyv()] })] })
class KeyvModule {}

for (const root of [MemoryModule, KeyvModule]) {
  const app = await NestFactory.createApplicationContext(root);
  const cache = app.get<Cache>(CACHE_MANAGER);
  const price = new Price(100, new Date("2026-01-01T00:00:00Z"));
  await cache.set("price", price);
  price.amount = 999;
  const cached = await cache.get<Price>("price");
  console.log(root.name, cached?.amount, cached instanceof Price, typeof cached?.at);
  await app.close();
}
```

```text
▶ MemoryModule 999 true object
▶ KeyvModule 100 false string
```

Сховище за замовчуванням — посилання: зміна після запису видна в кеші, клас і `Date` збережені. Сховище Keyv (і Redis, і будь-яке зовнішнє) серіалізує в JSON: значення зафіксоване на момент запису, але екземпляр класу стає простим об'єктом, а `Date` — рядком. Код, що працює з кешем у пам'яті, може зламатися при переході на Redis. Безпечне правило для обох: кешувати прості JSON-сумісні дані і не змінювати їх після читання.

---

## 3. Кеш у сервісі: cache-aside і `wrap`

Найпоширеніший патерн — **cache-aside**: сервіс спершу дивиться в кеш, при промаху йде в джерело і кладе результат у кеш.

```ts
import { Controller, Get, Inject, Injectable, Module, Param } from "@nestjs/common";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Injectable()
class ExchangeRates {
  calls = 0;

  async fetch(currency: string) {
    this.calls++;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { currency, rate: currency === "usd" ? 41.5 : 48.2 };
  }
}

@Injectable()
class RatesService {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly api: ExchangeRates,
  ) {}

  async rate(currency: string) {
    return this.cache.wrap(`rate:${currency}`, () => this.api.fetch(currency), 60_000);
  }
}

@Controller("rates")
class RatesController {
  constructor(private readonly rates: RatesService, private readonly api: ExchangeRates) {}

  @Get(":currency")
  async one(@Param("currency") currency: string) {
    return { ...(await this.rates.rate(currency)), upstreamCalls: this.api.calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [RatesController], providers: [RatesService, ExchangeRates] })
class AppModule {}
```

```text
GET /rates/usd
→ 200 {"currency":"usd","rate":41.5,"upstreamCalls":2}
GET /rates/usd
→ 200 {"currency":"usd","rate":41.5,"upstreamCalls":2}
GET /rates/usd
→ 200 {"currency":"usd","rate":41.5,"upstreamCalls":2}
GET /rates/eur
→ 200 {"currency":"eur","rate":48.2,"upstreamCalls":2}
```

`wrap` робить дві речі: «взяти або обчислити» і **об'єднання паралельних промахів** — чотири одночасні запити дали лише два звернення до джерела: одне за `usd` (на три запити) і одне за `eur`. Наївна реалізація `get` → промах → `fetch` → `set` при одночасних запитах піде в джерело стільки разів, скільки прийшло запитів (cache stampede, «тиснява»). Для популярного ключа після закінчення TTL це сотні одночасних звернень до бази чи стороннього API — саме тоді, коли кеш мав їх захистити.

Об'єднання діє в межах **одного процесу**. Кілька екземплярів застосунку з Redis кожен окремо підуть у джерело; від цього рятують розподілене блокування або «м'яке» оновлення (віддавати старе значення, поки одне з'єднання оновлює запис).

---

## 4. `CacheInterceptor`: кеш відповідей

`CacheInterceptor` кешує результат обробника за ключем, похідним від запиту. Підключається як будь-який interceptor: на метод, контролер або глобально (`APP_INTERCEPTOR`).

```ts
import { Controller, Get, Header, Module, NotFoundException, Param, Post, Query, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

let calls = 0;

@Controller("products")
@UseInterceptors(CacheInterceptor)
class ProductsController {
  @Get()
  @Header("X-Source", "catalog")
  list(@Query("page") page = "1") {
    calls++;
    return { page, calls };
  }

  @Get(":id")
  one(@Param("id") id: string) {
    calls++;
    if (id === "0") throw new NotFoundException(`product 0, call ${calls}`);
    return null;
  }

  @Post()
  create() {
    calls++;
    return { calls };
  }
}

@Module({ imports: [CacheModule.register({ ttl: 60_000 })], controllers: [ProductsController] })
class AppModule {}
```

```text
GET /products
→ 200 {"page":"1","calls":1}
  x-source: catalog
GET /products
→ 200 {"page":"1","calls":1}
  x-source: catalog
GET /products?page=2
→ 200 {"page":"2","calls":2}
GET /products?page=2
→ 200 {"page":"2","calls":2}
GET /products/0
→ 404 {"message":"product 0, call 3","error":"Not Found","statusCode":404}
GET /products/0
→ 404 {"message":"product 0, call 4","error":"Not Found","statusCode":404}
GET /products/7
→ 200
GET /products/7
→ 200
POST /products
→ 201 {"calls":7}
POST /products
→ 201 {"calls":8}
```

Правила `CacheInterceptor`:

- Кешуються лише `GET`. `POST`, `PUT`, `DELETE` виконуються щоразу.
- Ключ — URL **разом із query-рядком**: `?page=2` — окремий запис. Порядок параметрів теж важливий: `?a=1&b=2` і `?b=2&a=1` — різні ключі.
- Винятки не кешуються: кожен запит за неіснуючим продуктом знову йде в обробник.
- `null` і `undefined` не кешуються — обробник викликався двічі для `/products/7`. Якщо «нічого не знайдено» теж дороге, кешують явне значення в сервісі.
- Заголовки з `@Header` ставляться і для відповіді з кешу: їх виставляє маршрутизатор, а не обробник.
- Маршрути з `@Res()` кешувати не можна: відповідь пише обробник сам, interceptor її не бачить.

**`@CacheKey` і `@CacheTTL`.** `@CacheTTL(ms)` на методі чи контролері перекриває TTL модуля (метод важливіший за контролер). `@CacheKey("key")` задає ключ явно — і **вимикає перевірку методу**: з `@CacheKey` кешується навіть `POST`.

```ts
import { Controller, Get, Module, Post, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheKey, CacheModule, CacheTTL } from "@nestjs/cache-manager";

let orders = 0;

@Controller()
@UseInterceptors(CacheInterceptor)
class OrdersController {
  @Post("orders")
  @CacheKey("orders:create")
  create() {
    orders++;
    return { orderNumber: orders };
  }

  @Get("stats")
  @CacheTTL(100)
  stats() {
    return { orders };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [OrdersController] })
class AppModule {}
```

```text
POST /orders
→ 201 {"orderNumber":1}
POST /orders
→ 201 {"orderNumber":1}
POST /orders
→ 201 {"orderNumber":1}
GET /stats
→ 200 {"orders":1}
```

Другий і третій «замовлення» отримали відповідь із кешу — номер того самого замовлення, а обробник не виконався. Для операцій, що змінюють стан, `@CacheKey` неприпустимий. Його місце — WebSocket- і мікросервісні обробники, де URL немає і без явного ключа `CacheInterceptor` нічого не кешує.

**Паралельні промахи.** На відміну від `wrap`, `CacheInterceptor` одночасних промахів не об'єднує:

```ts
import { Controller, Get, Module, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

let calls = 0;

@Controller()
@UseInterceptors(CacheInterceptor)
class ReportController {
  @Get("report")
  async report() {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [ReportController] })
class AppModule {}
```

```text
GET /report
→ 200 {"calls":3}
GET /report
→ 200 {"calls":3}
GET /report
→ 200 {"calls":3}
```

Три одночасні запити виконали обробник тричі. Для важких звітів і популярних ключів захист від тисняви роблять у сервісі через `wrap`.

---

## 5. Персональні відповіді й `trackBy`

Найнебезпечніша помилка з `CacheInterceptor` — кешувати за URL відповідь, що залежить від користувача. Ключ однаковий, тож другий користувач отримує дані першого:

```ts
import { Controller, Get, Headers, Module, UseInterceptors } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

@Controller("me")
class ProfileController {
  @Get()
  me(@Headers("x-user") user: string) {
    return { user, email: `${user}@example.com` };
  }
}

@Module({
  imports: [CacheModule.register()],
  controllers: [ProfileController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: CacheInterceptor }],
})
class AppModule {}
```

```text
GET /me
X-User: ann
→ 200 {"user":"ann","email":"ann@example.com"}
GET /me
X-User: bob
→ 200 {"user":"ann","email":"ann@example.com"}
```

Глобальний `CacheInterceptor` «для швидкодії» особливо підступний: він кешує **всі** `GET`, зокрема ті, що додадуть пізніше і про кеш не думатимуть. Рішення — власний interceptor з перевизначеним `trackBy(context)`: він повертає ключ або `undefined`, щоб не кешувати.

```ts
import { Controller, ExecutionContext, Get, Headers, Injectable, Module, SetMetadata } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

const PER_USER = "cache:per-user";
const PerUserCache = () => SetMetadata(PER_USER, true);

@Injectable()
class SafeCacheInterceptor extends CacheInterceptor {
  protected trackBy(context: ExecutionContext): string | undefined {
    const request = context.switchToHttp().getRequest();
    if (request.method !== "GET") return undefined;
    const user = request.headers["x-user"];
    const perUser = this.reflector.get<boolean>(PER_USER, context.getHandler());
    if (perUser) return user ? `user:${user}:${request.originalUrl}` : undefined;
    return user ? undefined : request.originalUrl;
  }
}

let hits = 0;

@Controller()
class AppController {
  @Get("me")
  @PerUserCache()
  me(@Headers("x-user") user: string) {
    hits++;
    return { user, hits };
  }

  @Get("catalog")
  catalog() {
    hits++;
    return { hits };
  }
}

@Module({
  imports: [CacheModule.register()],
  controllers: [AppController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: SafeCacheInterceptor }],
})
class AppModule {}
```

```text
GET /me
X-User: ann
→ 200 {"user":"ann","hits":1}
GET /me
X-User: bob
→ 200 {"user":"bob","hits":2}
GET /me
X-User: ann
→ 200 {"user":"ann","hits":1}
GET /catalog
→ 200 {"hits":3}
GET /catalog
→ 200 {"hits":3}
GET /catalog
X-User: ann
→ 200 {"hits":4}
```

Тут дві політики: маршрути з `@PerUserCache()` кешуються окремо для кожного користувача, решта — лише для анонімних запитів (у автентифікованих відповідь може залежати від прав). У реальному застосунку користувач береться не з заголовка, а з `request.user`, який виставив guard автентифікації. Interceptor'и виконуються **після** guard'ів, тож `request.user` у `trackBy` уже є.

---

## 6. Інвалідація

TTL гарантує, що застарілі дані колись зникнуть. Якщо застарілість неприйнятна (ціна, залишок на складі, права доступу), записи видаляють при зміні даних:

```ts
import { Body, Controller, Get, Inject, Injectable, Module, Param, Put } from "@nestjs/common";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Injectable()
class ProductsRepository {
  private readonly prices = new Map([["p1", 100]]);
  reads = 0;

  async price(id: string) {
    this.reads++;
    return this.prices.get(id) ?? null;
  }

  async setPrice(id: string, price: number) {
    this.prices.set(id, price);
  }
}

@Injectable()
class ProductsService {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly repo: ProductsRepository,
  ) {}

  private key(id: string) {
    return `product:${id}:price`;
  }

  price(id: string) {
    return this.cache.wrap(this.key(id), () => this.repo.price(id), 300_000);
  }

  async updatePrice(id: string, price: number) {
    await this.repo.setPrice(id, price);
    await this.cache.del(this.key(id));
  }
}

@Controller("products")
class ProductsController {
  constructor(private readonly products: ProductsService, private readonly repo: ProductsRepository) {}

  @Get(":id/price")
  async price(@Param("id") id: string) {
    return { price: await this.products.price(id), dbReads: this.repo.reads };
  }

  @Put(":id/price")
  update(@Param("id") id: string, @Body("price") price: number) {
    return this.products.updatePrice(id, price);
  }
}

@Module({ imports: [CacheModule.register()], controllers: [ProductsController], providers: [ProductsService, ProductsRepository] })
class AppModule {}
```

```text
GET /products/p1/price
→ 200 {"price":100,"dbReads":1}
GET /products/p1/price
→ 200 {"price":100,"dbReads":1}
PUT /products/p1/price {"price": 120}
→ 200
GET /products/p1/price
→ 200 {"price":120,"dbReads":2}
GET /products/p1/price
→ 200 {"price":120,"dbReads":2}
```

Ключ будує одна функція — і читання, і видалення використовують її, тож вони не розійдуться. Порядок важливий: спершу запис у джерело, потім `del`. Навпаки — між `del` і записом паралельний запит прочитає старе значення й покладе його в кеш на весь TTL.

Складніші випадки:

- **Один запис — багато ключів.** Ціна продукту входить у `GET /products?page=1`, `?page=2`, у пошук і категорії. Перелічити всі ключі неможливо. Рішення — **версія в ключі**: `products:v17:page=1`; зміна будь-якого продукту збільшує лічильник версії (`products:version`), і всі старі ключі стають недосяжними й зникають за TTL.
- **Кілька екземплярів застосунку.** `del` у кеші в пам'яті одного процесу не чіпає інших — там дані лишаються застарілими до TTL. Спільний кеш (Redis) або розсилка подій інвалідації (pub/sub) між екземплярами.
- **`CacheInterceptor` і інвалідація.** Ключі interceptor'а — URL, тож після зміни продукту треба видалити `/products/p1` і всі списки з усіма варіантами query. Для даних, що часто змінюються, кеш у сервісі з контрольованими ключами надійніший за кеш відповідей.

---

## 7. Redis, кілька сховищ і асинхронна конфігурація

Кеш у пам'яті не переживає перезапуску і не ділиться між екземплярами. Для продакшену з кількома екземплярами беруть Redis через адаптер Keyv:

```ts
import { createKeyv } from "@keyv/redis";
import { CacheableMemory } from "cacheable";
import { Keyv } from "keyv";

CacheModule.registerAsync({
  isGlobal: true,
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const redis = createKeyv(config.getOrThrow("REDIS_URL"), { namespace: "app" });
    redis.on("error", (error) => new Logger("Cache").error(error));
    return {
      ttl: config.get("CACHE_TTL_MS", 60_000),
      stores: [new Keyv({ store: new CacheableMemory({ ttl: 5_000, lruSize: 5_000 }) }), redis],
    };
  },
});
```

- `stores` — масив сховищ: перше — швидке локальне (L1), далі — спільне (L2). Читання йде по черзі, запис — в усі.
- Обробник `error` у Redis-сховища **обов'язковий**: без нього розрив з'єднання кидає виняток, що валить процес.
- `isGlobal: true` — щоб не імпортувати `CacheModule` у кожен модуль.
- `namespace` розділяє ключі різних застосунків в одному Redis.
- Значення в Redis — JSON (розділ 2): класи стають об'єктами, дати — рядками.
- Недоступний кеш не має валити запит: код, що читає кеш, має працювати й тоді, коли кеш повернув помилку чи промах. Кеш — оптимізація, а не джерело правди.

---

## 8. HTTP-кеш: `Cache-Control` і `ETag`

Найдешевший запит — той, що не дійшов до сервера. Заголовок `Cache-Control` дозволяє браузеру й CDN зберігати відповідь, а `ETag` — перевіряти, чи вона змінилася, без передачі тіла. Express за замовчуванням ставить слабкий `ETag` для відповідей і відповідає `304 Not Modified` на `If-None-Match` з тим самим значенням:

```ts
import { Controller, Get, Header, Module } from "@nestjs/common";

@Controller("countries")
class CountriesController {
  @Get()
  @Header("Cache-Control", "public, max-age=3600")
  list() {
    return ["UA", "PL", "DE"];
  }
}

@Module({ controllers: [CountriesController] })
class AppModule {}
```

```text
GET /countries
→ 200 ["UA","PL","DE"]
  cache-control: public, max-age=3600
  etag: W/"10-3iSn6YMgcBXN7ztZqLZHzkIJUgA"
GET /countries
If-None-Match: W/"10-3iSn6YMgcBXN7ztZqLZHzkIJUgA"
→ 304
  etag: W/"10-3iSn6YMgcBXN7ztZqLZHzkIJUgA"
```

Відповідь 304 без тіла: клієнт використовує збережену копію. `ETag` економить трафік, але не роботу сервера — обробник виконався, щоб обчислити тіло й хеш. `Cache-Control` з `max-age` економить і те, і те: протягом години браузер навіть не питає. Для персональних даних — `private` (лише браузер, не CDN) або `no-store`; для публічних довідників — `public, max-age=...`.

---

## 9. Обмеження частоти: `ThrottlerModule`

`@nestjs/throttler` рахує запити кожного клієнта до кожного маршруту і відповідає 429, коли ліміт вичерпано. Модуль задає ліміти, guard застосовує їх:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule, minutes } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("search")
  search() {
    return "results";
  }

  @Get("tags")
  tags() {
    return ["nest"];
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 2 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```text
GET /search
→ 200 results
  x-ratelimit-limit: 2
  x-ratelimit-remaining: 1
  x-ratelimit-reset: 60
GET /search
→ 200 results
  x-ratelimit-remaining: 0
GET /search
→ 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
  retry-after: 60
GET /tags
→ 200 ["nest"]
  x-ratelimit-remaining: 1
```

- `ttl` — вікно в **мілісекундах** (з v5); `seconds()`, `minutes()`, `hours()` з пакета роблять числа читабельними. `limit` — кількість запитів у вікні.
- Заголовки: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` (секунди до скидання) на кожну відповідь і `Retry-After` на 429. Чемний клієнт читає їх і чекає.
- Лічильник окремий для кожного **маршруту**: вичерпаний ліміт `/search` не зачепив `/tags`. Ключ за замовчуванням — клієнт + клас контролера + метод + ім'я набору лімітів.
- Тіло 429 — `ThrottlerException`, яку можна обробити фільтром, як будь-який `HttpException`.

**Кілька наборів лімітів.** «Не частіше 3 на секунду і 100 на хвилину» — два іменовані набори; запит проходить, лише якщо не вичерпано **жоден**. Заголовки мають суфікс з назвою набору:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule, minutes, seconds } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("feed")
  feed() {
    return "feed";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ name: "burst", ttl: seconds(1), limit: 2 }, { name: "sustained", ttl: minutes(1), limit: 3 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```text
GET /feed
→ 200 feed
  x-ratelimit-remaining-burst: 1
  x-ratelimit-remaining-sustained: 2
GET /feed
→ 200 feed
  x-ratelimit-remaining-burst: 0
  x-ratelimit-remaining-sustained: 1
GET /feed
→ 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
  retry-after-burst: 1
```

**Перевизначення на маршрутах.** `@Throttle({ name: { limit, ttl } })` змінює ліміт для методу чи контролера (ключ — назва набору, для безіменного — `default`). `@SkipThrottle()` вимикає обмеження; `@SkipThrottle({ default: false })` на методі всередині пропущеного контролера вмикає його знову.

```ts
import { Controller, Get, Module, Post } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { SkipThrottle, Throttle, ThrottlerGuard, ThrottlerModule, minutes } from "@nestjs/throttler";

@Controller("auth")
class AuthController {
  @Post("login")
  @Throttle({ default: { limit: 1, ttl: minutes(15) } })
  login() {
    return "token";
  }
}

@Controller("health")
@SkipThrottle()
class HealthController {
  @Get()
  check() {
    return "ok";
  }

  @Get("deep")
  @SkipThrottle({ default: false })
  deep() {
    return "deep ok";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 100 }])],
  controllers: [AuthController, HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```text
POST /auth/login
→ 201 token
POST /auth/login
→ 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
  retry-after: 900
GET /health
→ 200 ok
GET /health
→ 200 ok
GET /health
→ 200 ok
GET /health/deep
→ 200 deep ok
  x-ratelimit-limit: 100
```

---

## 10. Кого рахувати: трекер, проксі, ключі

**Трекер** — ідентифікатор клієнта, за яким ведеться рахунок. За замовчуванням — `req.ip` (для IPv6 — підмережа `/64`, `ipv6SubnetPrefix`, щоб клієнт не обходив ліміт, перебираючи адреси своєї підмережі).

**За проксі.** Якщо застосунок стоїть за nginx, балансувальником чи CDN, `req.ip` — адреса проксі. Тоді всі клієнти рахуються як один, і ліміт вичерпує весь світ разом. Без налаштування довіри до проксі `X-Forwarded-For` ігнорується:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("quote")
  quote() {
    return "quote";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```text
GET /quote
X-Forwarded-For: 203.0.113.1
→ 200 quote
GET /quote
X-Forwarded-For: 203.0.113.2
→ 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
```

Два різні клієнти — одна адреса проксі (тут — локальна), другий отримав 429. Довіра до проксі вмикається в адаптері: `app.set("trust proxy", ...)` в Express, `trustProxy` у Fastify й Node-адаптері. Значення — адреса чи діапазон **вашого** проксі, а не `true`: інакше будь-який клієнт підставить у `X-Forwarded-For` довільну адресу й обійде ліміт.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("quote")
  quote() {
    return "quote";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.set("trust proxy", "loopback");
await app.listen(3000);
```

```text
GET /quote
X-Forwarded-For: 203.0.113.1
→ 200 quote
GET /quote
X-Forwarded-For: 203.0.113.2
→ 200 quote
GET /quote
X-Forwarded-For: 203.0.113.1
→ 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
GET /quote
X-Forwarded-For: 198.51.100.7, 203.0.113.1
→ 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
```

Тепер клієнти рахуються окремо. Останній запит показує, чому довіряють лише своєму проксі: клієнт `203.0.113.1` дописав зліва чужу адресу, але Express бере найправішу адресу, якої не додав довірений проксі, — підробка не допомогла.

**Власний трекер.** Для API з ключами чи автентифікацією рахувати за IP погано: за одним NAT сидить цілий офіс, а один ключ можуть використовувати з сотні адрес. `getTracker` перевизначають у підкласі guard'а або в опціях модуля:

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule, minutes } from "@nestjs/throttler";

@Injectable()
class ApiKeyThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const key = req.headers["x-api-key"];
    return key ? `key:${key}` : `ip:${req.ip}`;
  }
}

@Controller()
class AppController {
  @Get("data")
  data() {
    return "data";
  }

  @Get("health")
  health() {
    return "ok";
  }
}

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: minutes(1), limit: 1, blockDuration: minutes(5) }],
      errorMessage: (context, detail) => `Rate limit exceeded: ${detail.totalHits}/${detail.limit} per minute`,
      skipIf: (context: ExecutionContext) => context.switchToHttp().getRequest().path === "/health",
    }),
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ApiKeyThrottlerGuard }],
})
class AppModule {}
```

```text
GET /data
X-Api-Key: alpha
→ 200 data
GET /data
X-Api-Key: beta
→ 200 data
GET /data
X-Api-Key: alpha
→ 429 {"statusCode":429,"message":"Rate limit exceeded: 2/1 per minute"}
  retry-after: 300
GET /health
→ 200 ok
GET /health
→ 200 ok
```

- `blockDuration` — скільки блокувати після перевищення (за замовчуванням — `ttl`). `Retry-After: 300` — п'ять хвилин, а не одна.
- `errorMessage` — текст 429 (рядок або функція з деталями: `totalHits`, `limit`, `ttl`, `timeToBlockExpire`).
- `skipIf` — обхід за умовою запиту (health-check'и балансувальника, внутрішні мережі).

**Де ставити guard.** `ThrottlerGuard` як `APP_GUARD` виконується в порядку реєстрації разом з іншими глобальними guard'ами. Якщо він стоїть **перед** автентифікацією, `getTracker` ще не бачить `request.user` — рахувати за користувачем не вийде; якщо **після** — невдалі спроби автентифікації (підбір токенів) не обмежуються, бо guard автентифікації кидає 401 раніше. Часто ставлять два рівні: грубий ліміт за IP першим, точний за користувачем — після автентифікації.

---

## 11. Кілька екземплярів і де ще обмежувати

Сховище лімітів за замовчуванням — у пам'яті процесу. При трьох екземплярах за балансувальником клієнт отримує втричі більший ліміт, а перезапуск обнуляє лічильники. Для спільного рахунку — сховище в Redis (реалізація інтерфейсу `ThrottlerStorage`, наприклад, `@nest-lab/throttler-storage-redis`), передане в опції `storage`.

Обмеження в застосунку — не єдиний рівень захисту:

- **На краю** (CDN, API-gateway, nginx `limit_req`) — грубі ліміти й захист від флуду: запит не доходить до Node взагалі.
- **У застосунку** — ліміти з бізнес-змістом: на вхід, відновлення пароля, надсилання SMS, платні операції, за ключем API й тарифом.
- **У самій операції** — блокування облікового запису після N невдалих спроб входу, капча, експоненційна затримка: ліміт за IP не зупиняє розподілений підбір пароля з тисяч адрес до одного облікового запису.

---

## 12. Практики

- Кешувати те, що дорого обчислювати й часто читають, і де застарілість у межах TTL прийнятна. Не кешувати дешеве (кеш теж коштує) і не кешувати те, що змінює стан.
- Ключ містить **усе**, від чого залежить результат: ресурс, параметри, користувача чи роль, мову, версію даних. Ключі будує одна функція.
- TTL є завжди; для важливих даних — ще й явна інвалідація після запису.
- Захист від тисняви — `wrap` (у процесі) або блокування (між процесами).
- Глобальний `CacheInterceptor` — лише з власним `trackBy`, що відмовляється кешувати персональні маршрути.
- Кеш — не джерело правди: його відмова чи очищення не мають ламати застосунок.
- Ліміти — у кожному публічному застосунку; окремо жорсткі — на вхід, реєстрацію, відновлення пароля, дорогі операції.
- За проксі — налаштована довіра саме до свого проксі; трекер — за ключем або користувачем, де це має зміст.
- Кілька екземплярів — спільне сховище і для кешу, і для лімітів.
- Тести з лімітами: або вимикати `ThrottlerGuard` у тестовому модулі (`overrideGuard` при `useExisting`), або давати великі ліміти через конфігурацію.

---

## Кілька способів зрозуміти

**1. Як кухня ресторану.** Кеш — заготовки: соус, зварений зранку, подають багатьом гостям, поки він свіжий (TTL). Персональна страва (з алергією гостя) як заготовка — отруєння (витік даних між користувачами). Коли рецепт змінився, стару заготовку виливають (інвалідація). Тиснява — коли соус закінчився, і десять кухарів одночасно починають варити новий; `wrap` — правило «варить один, решта чекає». Обмеження частоти — офіціант, що не приймає від одного столика більше трьох замовлень за хвилину, щоб кухня встигала для всіх.

**2. Через ключ і час.** І кеш, і ліміти — це словник «ключ → значення з терміном життя». У кеші значення — результат, у лімітах — лічильник запитів. Майже всі помилки — у ключі: кеш за URL для персональних даних, ліміт за IP проксі, ключ без query-параметрів чи мови. Друга частина помилок — у часі: TTL у секундах замість мілісекунд, без TTL взагалі, блокування довше за вікно.

**3. Через довіру.** Кеш вирішує, чи можна довіряти **збереженому** результату (не застарів? не чужий?). Rate limiting — чи можна довіряти **клієнту**, що він той, за кого себе видає: IP можна підробити через `X-Forwarded-For`, якщо довіряти всім проксі; ключ API — вкрасти; користувача — створити тисячу. Від того, як визначено «хто клієнт», залежить, чи працює ліміт узагалі.

**4. Через масштабування.** На одному процесі все просто: кеш і лічильники в пам'яті, `wrap` об'єднує запити. Друга копія застосунку ламає кожне припущення: кеш не спільний (інвалідація в одному процесі не видна в іншому), ліміти множаться на кількість копій, тиснява повертається. Тому продакшен-конфігурація майже завжди містить Redis для обох — і код, що переживає його недоступність.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `CacheInterceptor` на `/me` чи глобально | користувач бачить чужі дані | `trackBy` з користувачем або без кешу |
| `@CacheKey` на `POST` | операція не виконується, віддається старий результат | `@CacheKey` лише для читання |
| `ttl` у секундах (`ttl: 60`) | запис живе 60 мс | мілісекунди, `60_000` |
| без `ttl` | записи вічні, пам'ять росте | TTL завжди |
| зміна об'єкта з кешу | зіпсовано запис для всіх | не змінювати; копіювати |
| `instanceof`/методи класу після Redis | об'єкт простий, `Date` — рядок | кешувати прості дані |
| `get` → промах → `set` під навантаженням | тиснява на джерело | `wrap` або блокування |
| кешування `undefined` | не відрізнити від промаху | явне значення |
| `del` перед записом у базу | старе значення повертається в кеш | спершу запис, потім `del` |
| кеш у пам'яті з кількома екземплярами | інвалідація лише в одному | Redis / pub/sub |
| Redis без обробника `error` | падіння процесу при розриві | `store.on("error", ...)` |
| throttler за проксі без `trust proxy` | усі клієнти — один | довіра до свого проксі |
| `trust proxy: true` | клієнт підробляє IP | адреса чи діапазон проксі |
| ліміт за IP для входу | розподілений підбір пароля | ліміт за обліковим записом |
| ліміти в пам'яті на кількох екземплярах | ліміт × N, скидання при рестарті | спільне сховище |
| `ttl` throttler у секундах (як до v5) | вікно в 1000 разів коротше | мілісекунди / `seconds()` |

## Шпаргалка

```ts
CacheModule.register({ ttl: 60_000, isGlobal: true })
CacheModule.registerAsync({ inject: [ConfigService], useFactory: (c) => ({ ttl, stores: [memory, redis] }) })
@Inject(CACHE_MANAGER) cache: Cache   або   constructor(private readonly cache: Cache)
await cache.get<T>(key)  cache.set(key, value, ttlMs)  cache.del(key)  cache.clear()
await cache.wrap(key, () => load(), ttlMs)

@UseInterceptors(CacheInterceptor)  { provide: APP_INTERCEPTOR, useClass: CacheInterceptor }
@CacheTTL(5_000)  @CacheKey("key")
class MyCache extends CacheInterceptor { protected trackBy(ctx): string | undefined { ... } }

@Header("Cache-Control", "public, max-age=3600")

ThrottlerModule.forRoot([{ name: "burst", ttl: seconds(1), limit: 3 }, { name: "sustained", ttl: minutes(1), limit: 100 }])
ThrottlerModule.forRoot({ throttlers: [...], storage, errorMessage, skipIf, getTracker })
{ provide: APP_GUARD, useClass: ThrottlerGuard }
@Throttle({ default: { limit: 5, ttl: minutes(15), blockDuration: hours(1) } })  @SkipThrottle()  @SkipThrottle({ default: false })
class MyThrottler extends ThrottlerGuard { protected async getTracker(req) { return req.user?.id ?? req.ip; } }
app.set("trust proxy", "loopback")
```

```text
кеш: ключ + TTL (мс) + інвалідація; промах = undefined
пам'ять — посилання; Keyv/Redis — JSON
CacheInterceptor: лише GET, ключ = URL з query, без null/undefined/помилок, без об'єднання промахів
@CacheKey знімає обмеження GET
wrap — об'єднує паралельні промахи в процесі
throttler: ліміт на клієнта × маршрут × набір; 429 + Retry-After; ttl у мс
трекер = req.ip → за проксі потрібен trust proxy
```

## Задачі для закріплення

### Рівень 1. API кешу

**1.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register({ ttl: 60 })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);
await cache.set("session", "abc");
console.log(await cache.get("session"));
await new Promise((resolve) => setTimeout(resolve, 100));
console.log(await cache.get("session"));
await app.close();
```

**2.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);

let lookups = 0;
async function findUser(id: string) {
  const cached = await cache.get<{ name: string } | null>(`user:${id}`);
  if (cached !== undefined) return cached;
  lookups++;
  const user = id === "1" ? { name: "Ann" } : null;
  await cache.set(`user:${id}`, user);
  return user;
}

console.log(await findUser("1"), await findUser("1"), await findUser("2"), await findUser("2"), lookups);
await app.close();
```

**3.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);

await cache.set("menu", { items: ["soup", "salad"] });
const forAnn = await cache.get<{ items: string[] }>("menu");
forAnn?.items.push("ann's extra");
const forBob = await cache.get<{ items: string[] }>("menu");
console.log(forBob?.items);

await cache.set("menu2", { items: ["soup", "salad"] });
const copy = structuredClone(await cache.get<{ items: string[] }>("menu2"));
copy?.items.push("ann's extra");
console.log((await cache.get<{ items: string[] }>("menu2"))?.items);
await app.close();
```

**4.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";
import { Keyv } from "keyv";

class Session {
  constructor(public userId: string, public expiresAt: Date) {}

  isExpired(now: Date) {
    return now > this.expiresAt;
  }
}

@Module({ imports: [CacheModule.register({ stores: [new Keyv()] })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);
await cache.set("s1", new Session("u1", new Date("2030-01-01T00:00:00Z")));
const session = await cache.get<Session>("s1");
console.log(session, typeof session?.expiresAt, typeof session?.isExpired);
await app.close();
```

**5.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);

let upstream = 0;
const fetchWeather = async () => {
  upstream++;
  await new Promise((resolve) => setTimeout(resolve, 30));
  return { temp: 21, call: upstream };
};

const naive = async () => {
  const hit = await cache.get("weather:naive");
  if (hit) return hit;
  const value = await fetchWeather();
  await cache.set("weather:naive", value, 60_000);
  return value;
};

await Promise.all([naive(), naive(), naive(), naive()]);
console.log("naive", upstream);

upstream = 0;
const results = await Promise.all([1, 2, 3, 4].map(() => cache.wrap("weather:wrap", fetchWeather, 60_000)));
console.log("wrap", upstream, results.map((r) => r.call));
await app.close();
```

**6.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);

let attempts = 0;
const flaky = async () => {
  attempts++;
  if (attempts === 1) throw new Error("upstream timeout");
  return "fresh";
};

try {
  await cache.wrap("k", flaky, 60_000);
} catch (e) {
  console.log("first:", (e as Error).message);
}
console.log("second:", await cache.wrap("k", flaky, 60_000), "attempts:", attempts);
console.log("third:", await cache.wrap("k", flaky, 60_000), "attempts:", attempts);
await app.close();
```

**7.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Module({ imports: [CacheModule.register({ ttl: 50 })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const cache = app.get<Cache>(CACHE_MANAGER);

await cache.set("short", "module ttl");
await cache.set("long", "own ttl", 1_000);
await cache.set("forever", "no ttl", 0);
await cache.mset([{ key: "a", value: 1 }, { key: "b", value: 2, ttl: 1_000 }]);
await new Promise((resolve) => setTimeout(resolve, 100));
console.log(await cache.mget(["short", "long", "forever", "a", "b"]));
await app.close();
```

**8.** Що виведе програма?

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Injectable()
class Reports {
  constructor(readonly cache: Cache) {}
}

@Injectable()
class Exports {
  constructor(@Inject(CACHE_MANAGER) readonly cache: Cache) {}
}

@Module({ imports: [CacheModule.register()], providers: [Reports, Exports] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.get(Reports).cache.set("k", "shared");
console.log(app.get(Reports).cache === app.get(Exports).cache, await app.get(Exports).cache.get("k"));
await app.close();
```

### Рівень 2. `CacheInterceptor`

**9.** Що поверне сервер?

```ts
import { Controller, Get, Module, Query, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

let calls = 0;

@Controller("search")
@UseInterceptors(CacheInterceptor)
class SearchController {
  @Get()
  search(@Query("q") q: string, @Query("lang") lang = "en") {
    calls++;
    return { q, lang, calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [SearchController] })
class AppModule {}
```

```http
GET /search?q=nest&lang=uk
GET /search?lang=uk&q=nest
GET /search?q=nest&lang=uk
GET /search?q=nest
```

**10.** Що поверне сервер?

```ts
import { Controller, Get, Module, Param, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

let calls = 0;

@Controller("items")
@UseInterceptors(CacheInterceptor)
class ItemsController {
  @Get(":id")
  one(@Param("id") id: string) {
    calls++;
    if (id === "boom") throw new Error("database is down");
    if (id === "none") return undefined;
    return { id, calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [ItemsController] })
class AppModule {}
```

```http
GET /items/boom
GET /items/boom
GET /items/none
GET /items/none
GET /items/a
GET /items/a
```

**11.** Що поверне сервер?

```ts
import { Controller, Delete, Get, Module, Param, Put, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

let version = 1;

@Controller("docs")
@UseInterceptors(CacheInterceptor)
class DocsController {
  @Get(":id")
  read(@Param("id") id: string) {
    return { id, version };
  }

  @Put(":id")
  write() {
    version++;
    return { version };
  }

  @Delete(":id")
  remove() {
    return { deleted: true, version };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [DocsController] })
class AppModule {}
```

```http
GET /docs/1
PUT /docs/1
PUT /docs/1
GET /docs/1
DELETE /docs/1
```

**12.** Що поверне сервер?

```ts
import { Controller, Get, Module, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule, CacheTTL } from "@nestjs/cache-manager";

let a = 0;
let b = 0;

@Controller()
@UseInterceptors(CacheInterceptor)
@CacheTTL(60_000)
class AppController {
  @Get("a")
  first() {
    return ++a;
  }

  @Get("b")
  @CacheTTL(1)
  second() {
    return ++b;
  }
}

@Module({ imports: [CacheModule.register()], controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
GET /a
GET /b #wait=20
GET /a
GET /b
```

**13.** Що поверне сервер?

```ts
import { Controller, Get, Module, Res, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";
import type { Response } from "express";

let calls = 0;

@Controller()
@UseInterceptors(CacheInterceptor)
class ExportController {
  @Get("export")
  export(@Res() res: Response) {
    calls++;
    res.type("text/csv").send(`id,call\n1,${calls}`);
  }

  @Get("passthrough")
  passthrough(@Res({ passthrough: true }) res: Response) {
    calls++;
    res.setHeader("X-Calls", String(calls));
    return { calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [ExportController] })
class AppModule {}
```

```http
GET /export
GET /export
GET /passthrough #h=x-calls
GET /passthrough #h=x-calls
```

**14.** Що поверне сервер?

```ts
import { Controller, Get, Module, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheKey, CacheModule } from "@nestjs/cache-manager";

let calls = 0;

@Controller()
@UseInterceptors(CacheInterceptor)
class AppController {
  @Get("cats")
  @CacheKey("animals")
  cats() {
    calls++;
    return { kind: "cats", calls };
  }

  @Get("dogs")
  @CacheKey("animals")
  dogs() {
    calls++;
    return { kind: "dogs", calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [AppController] })
class AppModule {}
```

```http
GET /cats
GET /dogs
GET /dogs
```

**15.** Що поверне сервер? Кеш підключено глобально, а обробник — для двох мов.

```ts
import { Controller, Get, Headers, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

@Controller()
class GreetingController {
  @Get("greeting")
  greeting(@Headers("accept-language") lang = "en") {
    return lang.startsWith("uk") ? "Привіт" : "Hello";
  }
}

@Module({
  imports: [CacheModule.register()],
  controllers: [GreetingController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: CacheInterceptor }],
})
class AppModule {}
```

```http
GET /greeting
Accept-Language: uk-UA
GET /greeting
Accept-Language: en-US
```

**16.** Що поверне сервер?

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";
import { map } from "rxjs";

let calls = 0;

@Injectable()
class StampInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((data) => ({ ...data, servedAt: ++calls })));
  }
}

@Controller()
class AppController {
  @Get("outer")
  @UseInterceptors(StampInterceptor, CacheInterceptor)
  outer() {
    return { value: "x" };
  }

  @Get("inner")
  @UseInterceptors(CacheInterceptor, StampInterceptor)
  inner() {
    return { value: "y" };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [AppController] })
class AppModule {}
```

```http
GET /outer
GET /outer
GET /inner
GET /inner
```

**17.** Що поверне сервер?

```ts
import { Controller, ExecutionContext, Get, Injectable, Module, Query, UseInterceptors } from "@nestjs/common";
import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

@Injectable()
class NormalizedCacheInterceptor extends CacheInterceptor {
  protected trackBy(context: ExecutionContext): string | undefined {
    const request = context.switchToHttp().getRequest();
    if (request.method !== "GET") return undefined;
    const url = new URL(request.originalUrl, "http://local");
    url.searchParams.delete("utm_source");
    url.searchParams.sort();
    return `${url.pathname}?${url.searchParams}`;
  }
}

let calls = 0;

@Controller("products")
@UseInterceptors(NormalizedCacheInterceptor)
class ProductsController {
  @Get()
  list(@Query("sort") sort: string, @Query("page") page: string) {
    calls++;
    return { sort, page, calls };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [ProductsController] })
class AppModule {}
```

```http
GET /products?sort=price&page=2
GET /products?page=2&sort=price
GET /products?page=2&sort=price&utm_source=newsletter
GET /products?page=3&sort=price
```

### Рівень 3. Інвалідація, HTTP-кеш

**18.** Що поверне сервер?

```ts
import { Body, Controller, Get, Inject, Module, Post, UseInterceptors } from "@nestjs/common";
import { CACHE_MANAGER, Cache, CacheInterceptor, CacheModule } from "@nestjs/cache-manager";

const posts: string[] = ["hello"];

@Controller("posts")
class PostsController {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  @Get()
  @UseInterceptors(CacheInterceptor)
  list() {
    return [...posts];
  }

  @Post()
  async create(@Body("text") text: string) {
    posts.push(text);
    await this.cache.del("/posts");
    return { count: posts.length };
  }
}

@Module({ imports: [CacheModule.register()], controllers: [PostsController] })
class AppModule {}
```

```http
GET /posts
POST /posts {"text": "second"}
GET /posts
GET /posts?page=1
POST /posts {"text": "third"}
GET /posts?page=1
```

**19.** Що поверне сервер?

```ts
import { Body, Controller, Get, Inject, Injectable, Module, Post, Query } from "@nestjs/common";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Injectable()
class CatalogService {
  private readonly products = ["lamp", "desk"];
  queries = 0;

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  private async version() {
    return (await this.cache.get<number>("catalog:version")) ?? 1;
  }

  async page(page: number) {
    const key = `catalog:v${await this.version()}:page=${page}`;
    return this.cache.wrap(key, async () => {
      this.queries++;
      return { page, items: this.products.slice((page - 1) * 1, page * 1) };
    }, 600_000);
  }

  async add(name: string) {
    this.products.unshift(name);
    await this.cache.set("catalog:version", (await this.version()) + 1, 0);
  }
}

@Controller("catalog")
class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  async list(@Query("page") page = "1") {
    return { ...(await this.catalog.page(Number(page))), queries: this.catalog.queries };
  }

  @Post()
  add(@Body("name") name: string) {
    return this.catalog.add(name);
  }
}

@Module({ imports: [CacheModule.register()], controllers: [CatalogController], providers: [CatalogService] })
class AppModule {}
```

```http
GET /catalog?page=1
GET /catalog?page=2
GET /catalog?page=1
POST /catalog {"name": "chair"}
GET /catalog?page=1
GET /catalog?page=2
```

**20.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";

let calls = 0;

@Controller()
class AppController {
  @Get("config")
  config() {
    calls++;
    return { theme: "dark" };
  }

  @Get("calls")
  count() {
    return calls;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /config #h=etag
GET /config
If-None-Match: W/"10-F47I8HvIrpzkDFJiIOXiECCrWRQ"
GET /config
If-None-Match: W/"stale"
GET /calls
```

**21.** Що поверне сервер?

```ts
import { Controller, Get, Header, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("public")
  @Header("Cache-Control", "public, max-age=86400, immutable")
  publicData() {
    return ["UA", "PL"];
  }

  @Get("private")
  @Header("Cache-Control", "private, no-cache")
  privateData() {
    return { balance: 100 };
  }

  @Get("secret")
  @Header("Cache-Control", "no-store")
  secret() {
    return { token: "abc" };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /public #h=cache-control,etag
GET /private #h=cache-control,etag
GET /secret #h=cache-control,etag
```

**22.** Чому порядок «записати в базу → видалити ключ кешу» безпечніший за «видалити ключ → записати в базу»? Які проблеми лишаються навіть при правильному порядку?

**23.** Що поверне сервер?

```ts
import { Controller, Get, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";

@Injectable()
class FeatureFlags implements OnModuleInit {
  loads = 0;

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async onModuleInit() {
    await this.refresh();
  }

  async refresh() {
    this.loads++;
    await this.cache.set("flags", { newCheckout: this.loads > 1 }, 0);
  }

  async get() {
    return (await this.cache.get<{ newCheckout: boolean }>("flags")) ?? { newCheckout: false };
  }
}

@Controller("flags")
class FlagsController {
  constructor(private readonly flags: FeatureFlags) {}

  @Get()
  async read() {
    return { ...(await this.flags.get()), loads: this.flags.loads };
  }

  @Get("refresh")
  async refresh() {
    await this.flags.refresh();
    return "ok";
  }
}

@Module({ imports: [CacheModule.register()], controllers: [FlagsController], providers: [FeatureFlags] })
class AppModule {}
```

```http
GET /flags
GET /flags
GET /flags/refresh
GET /flags
```

### Рівень 4. Обмеження частоти

**24.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("a")
  a() {
    return "a";
  }

  @Get("b")
  b() {
    return "b";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```http
GET /a
GET /b
GET /a
GET /b
GET /a
GET /b
```

**25.** Що поверне сервер?

```ts
import { Controller, ExecutionContext, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("a")
  a() {
    return "a";
  }

  @Get("b")
  b() {
    return "b";
  }
}

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 3 }],
      generateKey: (context: ExecutionContext, tracker: string, throttlerName: string) => `${throttlerName}:${tracker}`,
    }),
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```http
GET /a #h=x-ratelimit-remaining
GET /b #h=x-ratelimit-remaining
GET /a #h=x-ratelimit-remaining
GET /b
```

**26.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { SkipThrottle, Throttle, ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller("reports")
@Throttle({ default: { limit: 1, ttl: 60_000 } })
class ReportsController {
  @Get("daily")
  daily() {
    return "daily";
  }

  @Get("export")
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  export() {
    return "export";
  }

  @Get("ping")
  @SkipThrottle()
  ping() {
    return "pong";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }])],
  controllers: [ReportsController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```http
GET /reports/daily
GET /reports/daily
GET /reports/export
GET /reports/export
GET /reports/export
GET /reports/export
GET /reports/ping
GET /reports/ping
```

**27.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { SkipThrottle, ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("search")
  @SkipThrottle({ burst: true })
  search() {
    return "results";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ name: "burst", ttl: 1_000, limit: 1 }, { name: "daily", ttl: 86_400_000, limit: 3 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```http
GET /search #h=x-ratelimit-remaining-daily
GET /search #h=x-ratelimit-remaining-daily
GET /search #h=x-ratelimit-remaining-daily
GET /search #h=retry-after-daily
```

**28.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("a")
  a() {
    return "a";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 200, limit: 1, blockDuration: 600 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const hit = async () => {
  const res = await fetch(`${url}/a`);
  return `${res.status}${res.headers.get("retry-after") ? ` retry-after=${res.headers.get("retry-after")}` : ""}`;
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

console.log(await hit(), await hit());
await sleep(300);
console.log(await hit());
await sleep(400);
console.log(await hit());
await app.close();
```

**29.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("page")
  page() {
    return "page";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 1 }], ignoreUserAgents: [/uptimerobot/i] })],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```http
GET /page
User-Agent: UptimeRobot/2.0
GET /page
User-Agent: UptimeRobot/2.0
GET /page
User-Agent: Mozilla/5.0
GET /page
User-Agent: Mozilla/5.0
```

**30.** Що поверне сервер?

```ts
import { CanActivate, Controller, ExecutionContext, Injectable, Module, Post, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Injectable()
class AuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (ctx.switchToHttp().getRequest().headers.authorization !== "Bearer good") throw new UnauthorizedException();
    return true;
  }
}

@Controller()
class AppController {
  @Post("transfer")
  transfer() {
    return "done";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
class AppModule {}
```

```http
POST /transfer
Authorization: Bearer guess1
POST /transfer
Authorization: Bearer guess2
POST /transfer
Authorization: Bearer guess3
POST /transfer
Authorization: Bearer good
POST /transfer
Authorization: Bearer good
POST /transfer
Authorization: Bearer good
```

**31.** Що поверне сервер?

```ts
import { Catch, Controller, ExceptionFilter, ArgumentsHost, Get, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerException, ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import type { Response } from "express";

@Catch(ThrottlerException)
class RateLimitFilter implements ExceptionFilter {
  catch(exception: ThrottlerException, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    res.status(429).json({ error: "rate_limited", message: "Try again later", retryAfterSeconds: Number(res.getHeader("Retry-After")) });
  }
}

@Controller()
class AppController {
  @Get("a")
  a() {
    return "a";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 30_000, limit: 1 }])],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: RateLimitFilter },
  ],
})
class AppModule {}
```

```http
GET /a
GET /a #h=retry-after
```

**32.** Що поверне сервер? Застосунок за проксі, довіру до якого не налаштовано, але трекер перевизначено.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Injectable()
class NaiveProxyThrottler extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const forwarded = req.headers["x-forwarded-for"];
    return forwarded ? String(forwarded).split(",")[0].trim() : req.ip;
  }
}

@Controller()
class AppController {
  @Get("login")
  login() {
    return "attempt";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1 }])],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: NaiveProxyThrottler }],
})
class AppModule {}
```

```http
GET /login
X-Forwarded-For: 10.0.0.1
GET /login
X-Forwarded-For: 10.0.0.2
GET /login
X-Forwarded-For: 10.0.0.3
GET /login
X-Forwarded-For: 10.0.0.3
```

**33.** Що поверне сервер? Ліміт для входу рахується за обліковим записом з тіла запиту.

```ts
import { Body, Controller, Injectable, Module, Post } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule, minutes } from "@nestjs/throttler";

@Injectable()
class LoginThrottler extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    return email ? `login:${email}` : `ip:${req.ip}`;
  }
}

@Controller("auth")
class AuthController {
  @Post("login")
  login(@Body("email") email: string) {
    return { checked: email };
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: minutes(15), limit: 2 }])],
  controllers: [AuthController],
  providers: [{ provide: APP_GUARD, useClass: LoginThrottler }],
})
class AppModule {}
```

```http
POST /auth/login {"email": "ann@example.com"}
POST /auth/login {"email": "ANN@example.com "}
POST /auth/login {"email": "ann@example.com"}
POST /auth/login {"email": "bob@example.com"}
```

**34.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

@Controller()
class AppController {
  @Get("internal")
  internal() {
    return "internal";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 1 }], setHeaders: false })],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class AppModule {}
```

```http
GET /internal #h=x-ratelimit-limit,x-ratelimit-remaining
GET /internal #h=retry-after
```

### Рівень 5. Питання

**35.** Чому глобальний `CacheInterceptor` небезпечний і як зробити кеш відповідей безпечним за замовчуванням?

**36.** Чим відрізняються стратегії cache-aside, read-through і write-through, і що з них дають `wrap` та `CacheInterceptor`?

**37.** Як працює алгоритм `@nestjs/throttler` і чим фіксоване вікно відрізняється від ковзного вікна та «відра з токенами»?

**38.** Чому сховища кешу й лімітів у пам'яті не підходять для кількох екземплярів застосунку і що змінюється з Redis?

**39.** Як обрати TTL для кешованих даних?

**40.** Де в архітектурі ставити обмеження частоти і чим ліміт у застосунку відрізняється від захисту від DDoS?

### Рівень 6. Практика

**41.** Напишіть сервіс `GeoService.country(ip)`, що звертається до повільного «зовнішнього API» (функція з затримкою 20 мс і лічильником викликів) і кешує результат через `wrap` на 10 хвилин. Невідомі IP (API повертає `null`) кешуйте як `{ country: null }` на 1 хвилину, щоб не питати повторно. Зробіть паралельно 3 запити для `"1.1.1.1"` і 2 послідовні для `"10.0.0.1"` (невідомий) і виведіть результати та кількість викликів API.

**42.** Напишіть `UserAwareCacheInterceptor extends CacheInterceptor`, де `trackBy`: не кешує не-`GET`; для запитів із заголовком `x-user-id` будує ключ `u:<id>:<url>`; для анонімних — `anon:<url>`. Підключіть глобально. `GET /dashboard` повертає `{ user, renders }` (лічильник викликів). Перевірте: Ann двічі, Bob раз, анонім двічі.

**43.** Напишіть `ProductsService` з методами `get(id)` (кешує на 5 хвилин через `wrap` під ключем `product:<id>`, рахує читання «бази») і `rename(id, name)` (оновлює «базу» і записує в кеш **нове** значення — write-through — замість видалення). Перевірте: `get`, `get`, `rename`, `get` — і виведіть назви й кількість читань.

**44.** Налаштуйте `ThrottlerModule` з двома наборами — `burst` (2 запити за секунду) і `hourly` (5 за годину) — і глобальний guard. Маршрут `POST /sms` має ліміт `hourly` 2 замість 5; `GET /status` не обмежується зовсім. Покажіть: 3 запити `POST /sms` (третій — 429, з заголовком `retry-after-hourly`) і 3 запити `GET /status`.

**45.** Напишіть guard `TieredThrottlerGuard extends ThrottlerGuard`, що рахує за ключем API (`x-api-key`) і дає різні ліміти за тарифом: ключі з префіксом `pro_` — 3 запити на хвилину, решта — 1. Використайте перевизначення `handleRequest`, змінюючи `limit` у `requestProps` перед викликом `super.handleRequest`. Перевірте двома ключами `free_1` і `pro_1` по три запити, показуючи `x-ratelimit-limit` і статус.

**46.** Напишіть функцію `withJitter(ttl, spread)`, що повертає TTL у діапазоні `[ttl*(1-spread), ttl*(1+spread)]`, і сервіс, що кешує 1000 ключів через `cache.set(key, value, withJitter(1000, 0.2))`. Щоб результат був відтворюваним, використайте детермінований генератор випадкових чисел (наприклад, `mulberry32` з початковим значенням 42). Виведіть мінімальний і максимальний TTL та кількість різних значень TTL з точністю до 50 мс.

**47.** Напишіть e2e-тест (як програму) для застосунку з глобальним `ThrottlerGuard`, зареєстрованим через `useExisting`, щоб у тестах його можна було вимкнути. Перевірте: у звичайному тестовому модулі третій запит до `GET /ping` з лімітом 2 — 429; у модулі з `overrideProvider(ThrottlerGuard).useValue({ canActivate: () => true })` усі п'ять запитів — 200.

**48.** Напишіть «запобіжник» для зовнішнього API на основі кешу: `SafeQuotes.quote(symbol)` кешує успішні відповіді на 1 хвилину, а при помилці API кешує маркер `{ error: true }` на 200 мс і в цей час одразу повертає `null`, не звертаючись до API (захист лежачого сервісу від повторних запитів). Змоделюйте API, що падає при першому виклику. Зробіть виклики: одразу двічі, потім після паузи 250 мс — двічі. Виведіть результати й кількість викликів API.

**49.** Напишіть контролер `PricesController` з `GET /prices/:id` під `CacheInterceptor` (обробник рахує виклики) і `PUT /prices/:id`, що змінює ціну й видаляє з кешу ключ `/prices/:id`, отриманий з того самого шляху, що й у `CacheInterceptor`. Перевірте: `GET`, `GET`, `PUT` з новою ціною, `GET`.

**50.** Налаштуйте `ThrottlerModule.forRootAsync` так, щоб ліміт брався з провайдера `LimitsConfig` (клас з полями `perMinute = 2` і `exempt = ["10.0.0.0"]`) окремого модуля `LimitsModule`. Підключіть глобальний guard і перевірте три запити до `GET /ping`.

### Відповіді

1. Результат:

   ```text
   ▶ abc
   ▶ undefined
   ```
   `ttl` у `CacheModule` — у мілісекундах. Автор мав на увазі хвилину, а отримав 60 мс: через 100 мс запису вже немає. Ця помилка часто приходить з попередніх версій `cache-manager` (де TTL був у секундах) і з `@nestjs/throttler` до v5.

2. `▶ { name: 'Ann' } { name: 'Ann' } null null 2`. Промах кешу — `undefined`, тож явне `null` («користувача немає») можна зберегти й відрізнити від промаху. Обидва запити за `"2"` після першого обслуговує кеш: `lookups` — 2. Якби функція перевіряла `if (cached)`, кожен запит за неіснуючим користувачем ішов би в базу.

3. Результат:

   ```text
   ▶ [ 'soup', 'salad', "ann's extra" ]
   ▶ [ 'soup', 'salad' ]
   ```
   Сховище в пам'яті повертає той самий об'єкт, тож зміна, зроблена для одного запиту, потрапляє в кеш і її бачать усі наступні. Перед зміною значення з кешу копіюють (`structuredClone`) або взагалі вважають його незмінним.

4. `▶ { userId: 'u1', expiresAt: '2030-01-01T00:00:00.000Z' } string undefined`. Keyv-сховище серіалізує значення в JSON: від `Session` лишається простий об'єкт без методів, а `Date` стає рядком. Тип `Cache.get<Session>` — лише обіцянка TypeScript, що не перевіряється під час виконання; виклик `session.isExpired()` впав би. З кешу читають прості дані й за потреби відновлюють класи явно.

5. Результат:

   ```text
   ▶ naive 4
   ▶ wrap 1 [ 1, 1, 1, 1 ]
   ```
   Чотири одночасні промахи в наївній реалізації — чотири звернення до джерела: кожен перевіряє кеш до того, як перший встиг записати результат. `wrap` об'єднує паралельні виклики з тим самим ключем в один — джерело викликано раз, і всі отримали той самий результат.

6. Результат:

   ```text
   ▶ first: upstream timeout
   ▶ second: fresh attempts: 2
   ▶ third: fresh attempts: 2
   ```
   Помилка функції в `wrap` передається викликачу і в кеш не потрапляє — наступний виклик пробує знову. Після успіху значення кешується, і третій виклик джерела не чіпає. Якщо треба кешувати й невдачі (щоб не бомбардувати лежачий сервіс), це роблять явно, коротким TTL для значення-маркера помилки.

7. `▶ [ undefined, 'own ttl', 'no ttl', undefined, 2 ]`. TTL модуля діє для записів без власного TTL (`short`, `a`), власний TTL у `set`/`mset` перекриває його, `0` — безстроково. `mget` повертає масив у порядку ключів, з `undefined` на місці промахів.

8. `▶ true shared`. Клас `Cache` з `@nestjs/cache-manager` — не лише тип, а й токен: модуль реєструє його як псевдонім `CACHE_MANAGER` через `useExisting`. Тож упровадження за типом і через `@Inject(CACHE_MANAGER)` дають той самий екземпляр. Важливо імпортувати `Cache` саме з `@nestjs/cache-manager`: інтерфейс `Cache` з `cache-manager` під час виконання не існує, і Nest не зміг би визначити залежність.

9. Результат:

   ```text
   GET /search?q=nest&lang=uk
   → 200 {"q":"nest","lang":"uk","calls":1}
   GET /search?lang=uk&q=nest
   → 200 {"q":"nest","lang":"uk","calls":2}
   GET /search?q=nest&lang=uk
   → 200 {"q":"nest","lang":"uk","calls":1}
   GET /search?q=nest
   → 200 {"q":"nest","lang":"en","calls":3}
   ```
   Ключ `CacheInterceptor` — URL як рядок. Ті самі параметри в іншому порядку — інший ключ, і обробник викликається знову. Повтор точно того самого URL — з кешу. Для API, де порядок параметрів довільний, ключ нормалізують у `trackBy` (сортують параметри).

10. Результат:

   ```text
   GET /items/boom
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /items/boom
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /items/none
   → 200
   GET /items/none
   → 200
   GET /items/a
   → 200 {"id":"a","calls":5}
   GET /items/a
   → 200 {"id":"a","calls":5}
   ```
   Винятки не кешуються: збій бази не «закріплюється» на весь TTL, і наступний запит пробує знову (лічильник росте з кожним викликом). `undefined` теж не кешується — порожня відповідь щоразу виконує обробник. Звичайне значення кешується з першого разу.

11. Результат:

   ```text
   GET /docs/1
   → 200 {"id":"1","version":1}
   PUT /docs/1
   → 200 {"version":2}
   PUT /docs/1
   → 200 {"version":3}
   GET /docs/1
   → 200 {"id":"1","version":1}
   DELETE /docs/1
   → 200 {"deleted":true,"version":3}
   ```
   Змінні методи (`PUT`, `DELETE`) не кешуються, тож запис виконується щоразу. Але `GET` повертає закешовану версію 1, хоча документ уже двічі змінено: `CacheInterceptor` нічого не знає про зв'язок між `PUT /docs/1` і `GET /docs/1`. Інвалідацію доводиться робити самому — видаляти ключ `/docs/1` після запису.

12. Результат:

   ```text
   GET /a
   → 200 1
   GET /b
   → 200 1
   GET /a
   → 200 1
   GET /b
   → 200 2
   GET /a
   → 200 1
   GET /b
   → 200 3
   ```
   `@CacheTTL` на контролері задає TTL для всіх його маршрутів, на методі — перекриває для одного. `/a` живе хвилину й повертає 1 щоразу. `/b` живе 1 мс: між запитами минає більше, тож кожен запит — промах і новий виклик обробника.

13. Результат:

   ```text
   GET /export
   → 200 id,call
   1,1
   GET /export
   → 200 id,call
   1,2
   GET /passthrough
   → 200 {"calls":3}
     x-calls: 3
   GET /passthrough
   → 200 {"calls":3}
   ```
   З `@Res()` обробник сам пише відповідь і нічого не повертає — interceptor'у нічого кешувати, тож кожен запит виконує обробник. З `passthrough: true` значення повертається звичайно і кешується. Але заголовок, поставлений через `res.setHeader` в обробнику, у відповіді з кешу відсутній: з кешу повертається лише тіло, обробник не виконувався.

14. Результат:

   ```text
   GET /cats
   → 200 {"kind":"cats","calls":1}
   GET /dogs
   → 200 {"kind":"cats","calls":1}
   GET /dogs
   → 200 {"kind":"cats","calls":1}
   ```
   `@CacheKey` замінює ключ повністю, без URL. Два маршрути з однаковим ключем ділять один запис: `/dogs` повертає котів. Явні ключі мають бути унікальними — і, якщо відповідь залежить від параметрів, містити їх, що `@CacheKey` зі статичним рядком зробити не може.

15. Результат:

   ```text
   GET /greeting
   Accept-Language: uk-UA
   → 200 Привіт
   GET /greeting
   Accept-Language: en-US
   → 200 Привіт
   ```
   Відповідь залежить від заголовка, а ключ — лише від URL. Хто перший прийшов, той і визначив мову для всіх. Те саме з будь-якими заголовками, кукі, користувачем. У HTTP для цього є `Vary`, але `CacheInterceptor` його не враховує — ключ треба розширювати в `trackBy`.

16. Результат:

   ```text
   GET /outer
   → 200 {"value":"x","servedAt":1}
   GET /outer
   → 200 {"value":"x","servedAt":2}
   GET /inner
   → 200 {"value":"y","servedAt":3}
   GET /inner
   → 200 {"value":"y","servedAt":3}
   ```
   Interceptor'и вкладаються як цибуля: перший у списку — зовнішній. Якщо `StampInterceptor` зовнішній, кешується «сира» відповідь, а штамп додається щоразу (1, потім 2). Якщо зовнішній `CacheInterceptor`, кешується вже проштампована відповідь, і другий запит отримує той самий штамп 3. Порядок визначає, що саме потрапляє в кеш.

17. Результат:

   ```text
   GET /products?sort=price&page=2
   → 200 {"sort":"price","page":"2","calls":1}
   GET /products?page=2&sort=price
   → 200 {"sort":"price","page":"2","calls":1}
   GET /products?page=2&sort=price&utm_source=newsletter
   → 200 {"sort":"price","page":"2","calls":1}
   GET /products?page=3&sort=price
   → 200 {"sort":"price","page":"3","calls":2}
   ```
   `trackBy` нормалізує ключ: сортує параметри і прибирає ті, що на відповідь не впливають (мітки розсилок). Три перші запити дають один ключ і один виклик обробника. Без нормалізації кожна розсилка з новою міткою створювала б окремі записи й промахи.

18. Результат:

   ```text
   GET /posts
   → 200 ["hello"]
   POST /posts {"text": "second"}
   → 201 {"count":2}
   GET /posts
   → 200 ["hello","second"]
   GET /posts?page=1
   → 200 ["hello","second"]
   POST /posts {"text": "third"}
   → 201 {"count":3}
   GET /posts?page=1
   → 200 ["hello","second"]
   ```
   Ключ `CacheInterceptor` — URL, тож після створення допису видаляють `/posts`, і список оновлюється. Але `/posts?page=1` — окремий ключ, який `del("/posts")` не зачепив: після третього допису він показує старий стан. Інвалідація кешу відповідей вимагає знати всі варіанти URL — тому для списків зручніша версія в ключі.

19. Результат:

   ```text
   GET /catalog?page=1
   → 200 {"page":1,"items":["lamp"],"queries":1}
   GET /catalog?page=2
   → 200 {"page":2,"items":["desk"],"queries":2}
   GET /catalog?page=1
   → 200 {"page":1,"items":["lamp"],"queries":2}
   POST /catalog {"name": "chair"}
   → 201
   GET /catalog?page=1
   → 200 {"page":1,"items":["chair"],"queries":3}
   GET /catalog?page=2
   → 200 {"page":2,"items":["lamp"],"queries":4}
   ```
   Усі ключі сторінок містять номер версії каталогу. Додавання товару збільшує версію — і всі сторінки одночасно стають промахами, без переліку ключів. Старі записи (`v1`) ніхто не видаляє: вони стають недосяжними й зникнуть за TTL.

20. Результат:

   ```text
   GET /config
   → 200 {"theme":"dark"}
     etag: W/"10-F47I8HvIrpzkDFJiIOXiECCrWRQ"
   GET /config
   If-None-Match: W/"10-F47I8HvIrpzkDFJiIOXiECCrWRQ"
   → 304
   GET /config
   If-None-Match: W/"stale"
   → 200 {"theme":"dark"}
   GET /calls
   → 200 3
   ```
   Express рахує `ETag` з тіла відповіді й відповідає 304 без тіла, якщо клієнт надіслав той самий `If-None-Match`. Інший `ETag` — звичайна 200. Але лічильник показує, що обробник виконався всі три рази: `ETag` економить трафік, а не роботу сервера. Щоб не виконувати обробник, потрібен кеш у застосунку або `Cache-Control` з `max-age`, через який браузер не прийде зовсім.

21. Результат:

   ```text
   GET /public
   → 200 ["UA","PL"]
     cache-control: public, max-age=86400, immutable
     etag: W/"b-0AesiJsvo/8Nc5w2UKW1WhC/2cw"
   GET /private
   → 200 {"balance":100}
     cache-control: private, no-cache
     etag: W/"f-PeNkRRCs1ATVdTbZvIqT/bp8cYM"
   GET /secret
   → 200 {"token":"abc"}
     cache-control: no-store
     etag: W/"f-O0zI3eugr2lUbaDkWqfXsG4HKXQ"
   ```
   `Cache-Control` визначає, хто й скільки може зберігати відповідь: `public, max-age` — будь-хто, включно з CDN; `private, no-cache` — лише браузер і з перевіркою через `ETag` перед кожним використанням; `no-store` — ніде. `ETag` Express додає до всіх трьох — він не скасовує `no-store`, бо браузер просто не збереже відповідь, щоб надіслати `If-None-Match`.

22. При «видалити → записати» між двома кроками може прийти читання: промах кешу, читання **старого** значення з бази (запис ще не відбувся), запис старого значення в кеш на весь TTL — зміна «зникла». При «записати → видалити» вікно менше: читання після запису бере вже нове значення. Але гонка лишається: читач, що прочитав базу **до** запису, може покласти старе значення в кеш **після** `del` (повільний читач). Її закривають коротким TTL, повторним видаленням із затримкою (delayed double delete), версіями в ключі або записом нового значення в кеш тим, хто змінює дані (write-through). Також лишаються: збій між записом і `del` (кеш застарілий до TTL — потрібен TTL або outbox для інвалідації), кілька екземплярів з локальним кешем (`del` лише в одному), реплікація бази з затримкою (читач з репліки бере старе значення й кешує його).

23. Результат:

   ```text
   GET /flags
   → 200 {"newCheckout":false,"loads":1}
   GET /flags
   → 200 {"newCheckout":false,"loads":1}
   GET /flags/refresh
   → 200 ok
   GET /flags
   → 200 {"newCheckout":true,"loads":2}
   ```
   Це «прогрів» кешу і явне оновлення: значення завантажується при старті в `onModuleInit` і живе без TTL, а оновлюється за подією (тут — маршрутом, у житті — повідомленням з шини чи вебхуком). Запити ніколи не платять за промах. Важливо мати значення за замовчуванням на випадок порожнього кешу (`?? { newCheckout: false }`), бо кеш можуть очистити.

24. Результат:

   ```text
   GET /a
   → 200 a
   GET /b
   → 200 b
   GET /a
   → 200 a
   GET /b
   → 200 b
   GET /a
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   GET /b
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
   Ліміт діє окремо для кожного маршруту: ключ містить контролер і метод. Тож клієнт може зробити по 2 запити до **кожного** маршруту, а не 2 загалом. Загальний ліміт на клієнта (незалежно від маршруту) потребує власного `generateKey`, що не враховує маршрут.

25. Результат:

   ```text
   GET /a
   → 200 a
     x-ratelimit-remaining: 2
   GET /b
   → 200 b
     x-ratelimit-remaining: 1
   GET /a
   → 200 a
     x-ratelimit-remaining: 0
   GET /b
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
   Власний `generateKey` без маршруту дає один лічильник на клієнта для всього застосунку: три запити до різних маршрутів вичерпали спільний ліміт. Так роблять загальний «бюджет» клієнта; ліміти окремих чутливих маршрутів задають окремими наборами чи `@Throttle`.

26. Результат:

   ```text
   GET /reports/daily
   → 200 daily
   GET /reports/daily
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   GET /reports/export
   → 200 export
   GET /reports/export
   → 200 export
   GET /reports/export
   → 200 export
   GET /reports/export
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   GET /reports/ping
   → 200 pong
   GET /reports/ping
   → 200 pong
   ```
   `@Throttle` на контролері перекриває ліміт модуля для всіх маршрутів класу, на методі — перекриває ліміт контролера. `@SkipThrottle()` на методі вимикає обмеження лише для нього. Пріоритет: метод → клас → модуль.

27. Результат:

   ```text
   GET /search
   → 200 results
     x-ratelimit-remaining-daily: 2
   GET /search
   → 200 results
     x-ratelimit-remaining-daily: 1
   GET /search
   → 200 results
     x-ratelimit-remaining-daily: 0
   GET /search
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
     retry-after-daily: 86400
   ```
   `@SkipThrottle({ burst: true })` вимикає лише набір `burst`: кілька запитів поспіль тепер дозволені, але набір `daily` рахує далі й на четвертому запиті повертає 429. З кількома наборами пропускають саме той, що заважає, а не всі.

28. Результат:

   ```text
   ▶ 200 429 retry-after=1
   ▶ 429 retry-after=1
   ▶ 200
   ```
   Перевищення ліміту блокує клієнта на `blockDuration` (600 мс), а не до кінця вікна `ttl` (200 мс): через 300 мс вікно вже минуло, але блокування ще діє. Через ще 400 мс (разом 700) блокування знято. `Retry-After` округлено до цілих секунд угору.

29. Результат:

   ```text
   GET /page
   User-Agent: UptimeRobot/2.0
   → 200 page
   GET /page
   User-Agent: UptimeRobot/2.0
   → 200 page
   GET /page
   User-Agent: Mozilla/5.0
   → 200 page
   GET /page
   User-Agent: Mozilla/5.0
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
   `ignoreUserAgents` пропускає запити, чий `User-Agent` збігається з виразом, повз лічильник. Зручно для моніторингу, але `User-Agent` вказує сам клієнт: будь-хто може назватися `UptimeRobot` і обійти ліміт. Для довірених систем надійніше `skipIf` за перевіреною ознакою (внутрішня мережа, підписаний заголовок).

30. Результат:

   ```text
   POST /transfer
   Authorization: Bearer guess1
   → 401 {"message":"Unauthorized","statusCode":401}
   POST /transfer
   Authorization: Bearer guess2
   → 401 {"message":"Unauthorized","statusCode":401}
   POST /transfer
   Authorization: Bearer guess3
   → 401 {"message":"Unauthorized","statusCode":401}
   POST /transfer
   Authorization: Bearer good
   → 201 done
   POST /transfer
   Authorization: Bearer good
   → 201 done
   POST /transfer
   Authorization: Bearer good
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
   Глобальні guard'и виконуються в порядку реєстрації. `AuthGuard` стоїть першим і кидає 401 до того, як `ThrottlerGuard` порахує запит, — невдалі спроби вгадати токен необмежені. Ліміт рахує лише автентифіковані запити. Для захисту від підбору `ThrottlerGuard` (принаймні грубий, за IP) ставлять першим.

31. Результат:

   ```text
   GET /a
   → 200 a
   GET /a
   → 429 {"error":"rate_limited","message":"Try again later","retryAfterSeconds":30}
     retry-after: 30
   ```
   `ThrottlerException` — звичайний `HttpException`, тож фільтр перетворює його на формат помилок застосунку. Заголовок `Retry-After` guard ставить **до** того, як кинути виняток, тому фільтр може прочитати його з відповіді і продублювати в тілі.

32. Результат:

   ```text
   GET /login
   X-Forwarded-For: 10.0.0.1
   → 200 attempt
   GET /login
   X-Forwarded-For: 10.0.0.2
   → 200 attempt
   GET /login
   X-Forwarded-For: 10.0.0.3
   → 200 attempt
   GET /login
   X-Forwarded-For: 10.0.0.3
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
   Перша адреса з `X-Forwarded-For` — те, що написав клієнт, а не те, що бачив проксі. Атакувальник міняє її в кожному запиті й отримує новий лічильник щоразу — ліміт не працює. Довіряти можна лише адресам, доданим своїм проксі: це робить налаштування `trust proxy` з адресою проксі, після якого `req.ip` уже правильний.

33. Результат:

   ```text
   POST /auth/login {"email": "ann@example.com"}
   → 201 {"checked":"ann@example.com"}
   POST /auth/login {"email": "ANN@example.com "}
   → 201 {"checked":"ANN@example.com "}
   POST /auth/login {"email": "ann@example.com"}
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   POST /auth/login {"email": "bob@example.com"}
   → 201 {"checked":"bob@example.com"}
   ```
   Тіло вже розібране, коли виконуються guard'и, тож трекером може бути обліковий запис. Нормалізація (регістр, пробіли) не дає обійти ліміт варіантами написання. Такий ліміт захищає від розподіленого підбору пароля до одного облікового запису з різних адрес — те, чого ліміт за IP не помітить. Мінус: атакувальник може навмисно заблокувати вхід чужому обліковому запису, тому поєднують із лімітом за IP і не блокують надовго.

34. Результат:

   ```text
   GET /internal
   → 200 internal
   GET /internal
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
   `setHeaders: false` прибирає заголовки `X-RateLimit-*` і `Retry-After`, але не саме обмеження: другий запит усе одно отримує 429. Заголовки вимикають, коли не хочуть розкривати ліміти, але тоді чемний клієнт не знає, скільки чекати.

35. Глобальний `CacheInterceptor` кешує кожен `GET` за URL — і ті маршрути, що віддають персональні дані (`/me`, `/orders`, `/notifications`), і ті, що залежать від заголовків (мова, валюта), і ті, що додадуть пізніше розробники, які не знають про кеш. Наслідок — витік даних між користувачами, який легко не помітити в тестах (у тестах зазвичай один користувач). Безпечно за замовчуванням: або вмикати кеш явно лише на маршрутах, де він потрібен, або власний interceptor із `trackBy`, що повертає `undefined` для автентифікованих запитів і для маршрутів без явної позначки (декоратор на кшталт `@PublicCache()`), а для персональних — включає в ключ ідентифікатор користувача. До того ж — тест, що робить той самий запит від двох користувачів і порівнює відповіді.

36. Cache-aside — застосунок сам читає кеш, при промаху йде в джерело й записує результат; запис у джерело йде повз кеш, а кеш інвалідують. Read-through — те саме, але логіку «при промаху завантажити» інкапсулює сам кеш (застосунок завжди питає кеш). Write-through — запис іде через кеш: значення одночасно записується в джерело й у кеш, тож після зміни кеш одразу свіжий. `cache.wrap(key, loader)` — read-through у межах виклику (і з об'єднанням паралельних промахів); `CacheInterceptor` — read-through для HTTP-відповідей з ключем за URL. Write-through у Nest роблять вручну: після запису в базу — `cache.set` нового значення замість `del`. Write-through дає менше промахів, але ризикує записати в кеш значення, яке потім не закомітилось у базі.

37. Вбудоване сховище рахує запити за ключем протягом `ttl` від першого запиту у вікні: лічильник росте, і коли перевищує `limit`, клієнт блокується на `blockDuration`; після закінчення вікна лічильник скидається. Це варіант фіксованого вікна: на межі вікон клієнт може зробити до `2 × limit` запитів за короткий час (кінець одного вікна + початок наступного). Ковзне вікно рахує запити за останні `ttl` мілісекунд від поточного моменту — без сплеску на межі, але дорожче (треба зберігати мітки часу або зважувати два вікна). Відро з токенами наповнюється з постійною швидкістю до місткості, кожен запит забирає токен: дозволяє короткі сплески (місткість) при обмеженій середній швидкості. Комбінація кількох наборів у throttler (`burst` на секунду + `sustained` на хвилину) наближає поведінку відра. Точні алгоритми зазвичай реалізують у сховищі (Redis-скрипти) або на gateway.

38. Кожен процес має власну пам'ять. Кеш: дані дублюються в кожному процесі (менше влучань), інвалідація `del` діє лише в процесі, що її виконав (інші віддають застаріле до TTL), рестарт очищає все. Ліміти: кожен процес рахує свою частку запитів, тож реальний ліміт множиться на кількість екземплярів, а балансувальник ще й розподіляє запити непередбачувано; рестарт обнуляє блокування. З Redis кеш і лічильники спільні: інвалідація видна всім, ліміт точний. Ціна — мережевий виклик на кожне звернення (тому для кешу роблять дворівневу схему: короткий L1 у пам'яті + Redis), нова точка відмови (код має переживати недоступність Redis: кеш — пропускати, ліміти — вирішувати, чи пропускати запити), атомарність лічильників (інкремент і TTL одним скриптом) і серіалізація значень у JSON.

39. TTL — компроміс між свіжістю і навантаженням. Питання: наскільки шкідливі застарілі дані (ціна в кошику — дуже, кількість лайків — ні)? Як часто дані змінюються і чи є явна інвалідація (з нею TTL може бути довгим, як страховка)? Скільки коштує промах (важкий звіт — довший TTL)? Скільки пам'яті займатимуть записи? Практичні прийоми: додавати випадковий розкид (jitter) до TTL, щоб записи, створені одночасно, не закінчувалися одночасно (масова тиснява); для даних з явною інвалідацією — довгий TTL; для даних без неї — короткий, рівний допустимій застарілості; для «негативних» записів («не знайдено») — коротший, ніж для знайдених; для зовнішніх API — з урахуванням їхніх лімітів і заголовків `Cache-Control`. Ніколи — без TTL у кеші, що росте з кількістю ключів.

40. Захист від DDoS і флуду — на краю мережі (CDN, хмарний WAF, балансувальник, nginx `limit_req`): трафік має відсікатися до того, як дійде до Node, бо кожен запит, що дійшов до застосунку, вже коштує пам'яті, з'єднань і процесорного часу, а ліміт у застосунку при масованій атаці сам стає вузьким місцем. Ліміт у застосунку — про бізнес-правила й справедливість: ліміти тарифу для ключів API, захист чутливих операцій (вхід, SMS, відновлення пароля, платежі), ліміти за користувачем, які на краю невідомі (там немає автентифікації). Додатково — захист у самих операціях: блокування облікового запису, капча після N спроб, ідемпотентність платежів. Добре влаштована система має всі три рівні: грубий на краю, змістовний у застосунку, специфічний в операції.

41. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";
   
   @Injectable()
   class GeoApi {
     calls = 0;
   
     async lookup(ip: string): Promise<string | null> {
       this.calls++;
       await new Promise((resolve) => setTimeout(resolve, 20));
       return ip.startsWith("10.") ? null : "AU";
     }
   }
   
   @Injectable()
   class GeoService {
     constructor(
       @Inject(CACHE_MANAGER) private readonly cache: Cache,
       private readonly api: GeoApi,
     ) {}
   
     async country(ip: string) {
       const key = `geo:${ip}`;
       const cached = await this.cache.get<{ country: string | null }>(key);
       if (cached) return cached;
       return this.cache.wrap(key, async () => ({ country: await this.api.lookup(ip) }), (value: { country: string | null }) =>
         value.country === null ? 60_000 : 600_000,
       );
     }
   }
   
   @Module({ imports: [CacheModule.register()], providers: [GeoService, GeoApi] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const geo = app.get(GeoService);
   console.log(await Promise.all([geo.country("1.1.1.1"), geo.country("1.1.1.1"), geo.country("1.1.1.1")]));
   console.log(await geo.country("10.0.0.1"), await geo.country("10.0.0.1"));
   console.log("api calls:", app.get(GeoApi).calls);
   await app.close();
   ```

42. Один з розв'язків:

   ```ts
   import { Controller, ExecutionContext, Get, Headers, Injectable, Module } from "@nestjs/common";
   import { APP_INTERCEPTOR } from "@nestjs/core";
   import { CacheInterceptor, CacheModule } from "@nestjs/cache-manager";
   
   @Injectable()
   class UserAwareCacheInterceptor extends CacheInterceptor {
     protected trackBy(context: ExecutionContext): string | undefined {
       const request = context.switchToHttp().getRequest();
       if (request.method !== "GET") return undefined;
       const userId = request.headers["x-user-id"];
       return userId ? `u:${userId}:${request.originalUrl}` : `anon:${request.originalUrl}`;
     }
   }
   
   let renders = 0;
   
   @Controller()
   class DashboardController {
     @Get("dashboard")
     dashboard(@Headers("x-user-id") user?: string) {
       renders++;
       return { user: user ?? "guest", renders };
     }
   }
   
   @Module({
     imports: [CacheModule.register()],
     controllers: [DashboardController],
     providers: [{ provide: APP_INTERCEPTOR, useClass: UserAwareCacheInterceptor }],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /dashboard
   X-User-Id: ann
   → 200 {"user":"ann","renders":1}
   GET /dashboard
   X-User-Id: ann
   → 200 {"user":"ann","renders":1}
   GET /dashboard
   X-User-Id: bob
   → 200 {"user":"bob","renders":2}
   GET /dashboard
   → 200 {"user":"guest","renders":3}
   GET /dashboard
   → 200 {"user":"guest","renders":3}
   ```

43. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";
   
   interface Product {
     id: string;
     name: string;
   }
   
   @Injectable()
   class ProductsService {
     private readonly db = new Map<string, Product>([["p1", { id: "p1", name: "Lamp" }]]);
     reads = 0;
   
     constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}
   
     private key(id: string) {
       return `product:${id}`;
     }
   
     get(id: string) {
       return this.cache.wrap(this.key(id), async () => {
         this.reads++;
         return { ...this.db.get(id)! };
       }, 300_000);
     }
   
     async rename(id: string, name: string) {
       const updated = { ...this.db.get(id)!, name };
       this.db.set(id, updated);
       await this.cache.set(this.key(id), { ...updated }, 300_000);
       return updated;
     }
   }
   
   @Module({ imports: [CacheModule.register()], providers: [ProductsService] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const products = app.get(ProductsService);
   console.log((await products.get("p1")).name, (await products.get("p1")).name);
   await products.rename("p1", "Desk lamp");
   console.log((await products.get("p1")).name, "reads:", products.reads);
   await app.close();
   ```

44. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Post } from "@nestjs/common";
   import { APP_GUARD } from "@nestjs/core";
   import { SkipThrottle, Throttle, ThrottlerGuard, ThrottlerModule, hours, seconds } from "@nestjs/throttler";
   
   @Controller()
   class AppController {
     @Post("sms")
     @Throttle({ hourly: { limit: 2, ttl: hours(1) } })
     sms() {
       return "sent";
     }
   
     @Get("status")
     @SkipThrottle({ burst: true, hourly: true })
     status() {
       return "ok";
     }
   }
   
   @Module({
     imports: [ThrottlerModule.forRoot([{ name: "burst", ttl: seconds(1), limit: 2 }, { name: "hourly", ttl: hours(1), limit: 5 }])],
     controllers: [AppController],
     providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /sms
   → 201 sent
   POST /sms
   → 201 sent
   POST /sms
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
     retry-after-hourly: 3600
   GET /status
   → 200 ok
   GET /status
   → 200 ok
   GET /status
   → 200 ok
   ```

45. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module } from "@nestjs/common";
   import { APP_GUARD } from "@nestjs/core";
   import { ThrottlerGuard, ThrottlerModule, ThrottlerRequest, minutes } from "@nestjs/throttler";
   
   @Injectable()
   class TieredThrottlerGuard extends ThrottlerGuard {
     protected async getTracker(req: Record<string, any>): Promise<string> {
       return req.headers["x-api-key"] ?? req.ip;
     }
   
     protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
       const key: string = requestProps.context.switchToHttp().getRequest().headers["x-api-key"] ?? "";
       return super.handleRequest({ ...requestProps, limit: key.startsWith("pro_") ? 3 : 1 });
     }
   }
   
   @Controller()
   class AppController {
     @Get("data")
     data() {
       return "data";
     }
   }
   
   @Module({
     imports: [ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 1 }])],
     controllers: [AppController],
     providers: [{ provide: APP_GUARD, useClass: TieredThrottlerGuard }],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /data
   X-Api-Key: free_1
   → 200 data
     x-ratelimit-limit: 1
   GET /data
   X-Api-Key: free_1
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   GET /data
   X-Api-Key: pro_1
   → 200 data
     x-ratelimit-limit: 3
   GET /data
   X-Api-Key: pro_1
   → 200 data
     x-ratelimit-limit: 3
   GET /data
   X-Api-Key: pro_1
   → 200 data
     x-ratelimit-limit: 3
   GET /data
   X-Api-Key: pro_1
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```

46. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";
   
   function mulberry32(seed: number) {
     return () => {
       seed |= 0;
       seed = (seed + 0x6d2b79f5) | 0;
       let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
       t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
       return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
     };
   }
   
   const random = mulberry32(42);
   
   function withJitter(ttl: number, spread: number) {
     return Math.round(ttl * (1 - spread + random() * 2 * spread));
   }
   
   @Module({ imports: [CacheModule.register()] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const cache = app.get<Cache>(CACHE_MANAGER);
   const ttls: number[] = [];
   for (let i = 0; i < 1000; i++) {
     const ttl = withJitter(1000, 0.2);
     ttls.push(ttl);
     await cache.set(`k${i}`, i, ttl);
   }
   console.log(Math.min(...ttls) >= 800, Math.max(...ttls) <= 1200, new Set(ttls.map((t) => Math.floor(t / 50))).size);
   await app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { APP_GUARD } from "@nestjs/core";
   import { Test } from "@nestjs/testing";
   import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
   import request from "supertest";
   
   @Controller()
   class PingController {
     @Get("ping")
     ping() {
       return "pong";
     }
   }
   
   @Module({
     imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
     controllers: [PingController],
     providers: [ThrottlerGuard, { provide: APP_GUARD, useExisting: ThrottlerGuard }],
   })
   class AppModule {}
   
   async function statuses(override: boolean, count: number) {
     let builder = Test.createTestingModule({ imports: [AppModule] });
     if (override) builder = builder.overrideProvider(ThrottlerGuard).useValue({ canActivate: () => true });
     const moduleRef = await builder.compile();
     const app = moduleRef.createNestApplication();
     await app.init();
     const result: number[] = [];
     for (let i = 0; i < count; i++) result.push((await request(app.getHttpServer()).get("/ping")).status);
     await app.close();
     return result;
   }
   
   console.log(await statuses(false, 3));
   console.log(await statuses(true, 5));
   ```

48. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { CACHE_MANAGER, Cache, CacheModule } from "@nestjs/cache-manager";
   
   @Injectable()
   class QuotesApi {
     calls = 0;
   
     async fetch(symbol: string) {
       this.calls++;
       if (this.calls <= 1) throw new Error("503");
       return { symbol, price: 187.5 };
     }
   }
   
   type Cached = { price: number } | { error: true };
   
   @Injectable()
   class SafeQuotes {
     constructor(
       @Inject(CACHE_MANAGER) private readonly cache: Cache,
       private readonly api: QuotesApi,
     ) {}
   
     async quote(symbol: string) {
       const key = `quote:${symbol}`;
       const cached = await this.cache.get<Cached>(key);
       if (cached) return "error" in cached ? null : cached.price;
       try {
         const { price } = await this.api.fetch(symbol);
         await this.cache.set(key, { price }, 60_000);
         return price;
       } catch {
         await this.cache.set(key, { error: true }, 200);
         return null;
       }
     }
   }
   
   @Module({ imports: [CacheModule.register()], providers: [SafeQuotes, QuotesApi] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const quotes = app.get(SafeQuotes);
   console.log(await quotes.quote("AAPL"), await quotes.quote("AAPL"));
   await new Promise((resolve) => setTimeout(resolve, 250));
   console.log(await quotes.quote("AAPL"), await quotes.quote("AAPL"));
   console.log("api calls:", app.get(QuotesApi).calls);
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import { Body, Controller, Get, Inject, Module, Param, Put, UseInterceptors } from "@nestjs/common";
   import { CACHE_MANAGER, Cache, CacheInterceptor, CacheModule } from "@nestjs/cache-manager";
   
   const prices = new Map<string, number>([["p1", 100]]);
   let reads = 0;
   
   @Controller("prices")
   class PricesController {
     constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}
   
     @Get(":id")
     @UseInterceptors(CacheInterceptor)
     read(@Param("id") id: string) {
       reads++;
       return { id, price: prices.get(id), reads };
     }
   
     @Put(":id")
     async update(@Param("id") id: string, @Body("price") price: number) {
       prices.set(id, price);
       await this.cache.del(`/prices/${id}`);
       return { id, price };
     }
   }
   
   @Module({ imports: [CacheModule.register()], controllers: [PricesController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /prices/p1
   → 200 {"id":"p1","price":100,"reads":1}
   GET /prices/p1
   → 200 {"id":"p1","price":100,"reads":1}
   PUT /prices/p1 {"price": 120}
   → 200 {"id":"p1","price":120}
   GET /prices/p1
   → 200 {"id":"p1","price":120,"reads":2}
   ```

50. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module } from "@nestjs/common";
   import { APP_GUARD } from "@nestjs/core";
   import { ThrottlerGuard, ThrottlerModule, minutes } from "@nestjs/throttler";
   
   @Injectable()
   class LimitsConfig {
     perMinute = 2;
     exempt = ["10.0.0.0"];
   }
   
   @Module({ providers: [LimitsConfig], exports: [LimitsConfig] })
   class LimitsModule {}
   
   @Controller()
   class PingController {
     @Get("ping")
     ping() {
       return "pong";
     }
   }
   
   @Module({
     imports: [
       ThrottlerModule.forRootAsync({
         imports: [LimitsModule],
         inject: [LimitsConfig],
         useFactory: (limits: LimitsConfig) => ({
           throttlers: [{ ttl: minutes(1), limit: limits.perMinute }],
           skipIf: (context) => limits.exempt.includes(context.switchToHttp().getRequest().ip),
         }),
       }),
     ],
     controllers: [PingController],
     providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /ping
   → 200 pong
     x-ratelimit-limit: 2
   GET /ping
   → 200 pong
   GET /ping
   → 429 {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}
   ```
