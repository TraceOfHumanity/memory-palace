# NestJS: автентифікація

Автентифікація відповідає на питання «хто це?», авторизація — «що йому можна?». Ця нотатка про першу половину: як запит доводить, від чийого імені він прийшов (кукі сесії, bearer-токен, API-ключ), як Nest перевіряє це guard'ом до виклику обробника, як зберігати паролі, чим сесії відрізняються від JWT і чому refresh-токени обертаються. Спершу механізм збирається вручну з `@nestjs/jwt`, guard'а і двох декораторів — щоб було видно, з чого все складається. Потім той самий результат дає офіційний пакет `@nestjs/authentication` (Nest 12), який бере на себе сесії, хешування, токени, CSRF і десятки деталей, у яких легко помилитися. Наприкінці — Passport, на якому написано більшість наявних проєктів.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [06.3-guards.md](06.3-guards.md), [07.2-custom-decorators-and-execution-context.md](07.2-custom-decorators-and-execution-context.md), [11-authorization.md](11-authorization.md), [08.1-configuration.md](08.1-configuration.md), [06.5-exception-filters.md](06.5-exception-filters.md), [06.1-middleware.md](06.1-middleware.md), [13-testing.md](13-testing.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, рядки `[Nest] …` — лог Nest, `GET /path` і `→ 401 …` — запит і відповідь (під нею — вибрані заголовки), `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Приклади, що самі надсилають запити (`fetch`), запускають сервер на випадковому порту.

---

## 1. Що саме перевіряємо

HTTP не пам'ятає попередніх запитів, тож **кожен** запит мусить сам нести доказ особи — облікові дані (credentials). На практиці їх три види:

| Вид | Де їде | Що це | Для кого |
|---|---|---|---|
| Кукі сесії | `Cookie: sid=…` | випадковий ідентифікатор запису на сервері | браузер, вебзастосунок того ж сайту |
| Bearer-токен (JWT) | `Authorization: Bearer eyJ…` | підписаний самодостатній документ із твердженнями (claims) | мобільний застосунок, SPA на іншому домені, сервіс-сервіс |
| API-ключ | `Authorization: Bearer key_…` або `X-Api-Key` | довгоживучий секрет, прив'язаний до користувача | скрипти, інтеграції партнерів |

Відповідь, коли довести не вдалося, має два коди, і плутати їх не можна:

- **401 Unauthorized** — «я не знаю, хто ти»: даних немає або вони недійсні. Увійди (або онови токен) і повтори. Відповідь містить заголовок `WWW-Authenticate`, що каже, які дані сервер приймає.
- **403 Forbidden** — «я знаю, хто ти, і тобі не можна». Повторний вхід нічого не змінить. Це вже авторизація ([11-authorization.md](11-authorization.md)).

У Nest автентифікацію робить **guard** ([06.3-guards.md](06.3-guards.md)): він виконується після middleware і до interceptor'ів, pipes та обробника, має `ExecutionContext` (а отже, і метадані маршруту, як-от «цей маршрут публічний»), і може відмовити, кинувши виняток. Знайденого користувача guard кладе в `request.user`, а параметр-декоратор дістає його звідти в обробник.

## 2. Вручну: JWT, guard і два декоратори

### `JwtService`

`@nestjs/jwt` — тонка обгортка над бібліотекою `jsonwebtoken`, доступна через DI:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32), signOptions: { expiresIn: "15m", issuer: "api" } })] })
class AppModule {}

const jwt = (await NestFactory.createApplicationContext(AppModule)).get(JwtService);
const token = await jwt.signAsync({ sub: "u1", name: "Ann" });
const [header, payload, signature] = token.split(".");
console.log(JSON.parse(Buffer.from(header, "base64url").toString()));
console.log(Object.keys(JSON.parse(Buffer.from(payload, "base64url").toString())), signature.length);
const claims = await jwt.verifyAsync(token);
console.log(claims.sub, claims.exp - claims.iat, claims.iss);
```

```text
▶ { alg: 'HS256', typ: 'JWT' }
▶ [ 'sub', 'name', 'iat', 'exp', 'iss' ] 43
▶ u1 900 api
```

JWT — три частини в base64url через крапку: заголовок (алгоритм), тіло (claims) і підпис. Тіло **не зашифроване**: прочитати його може будь-хто, хто має токен. Підпис (HMAC-SHA256 із секретом для HS256) гарантує лише, що тіло не змінювали і що його видав власник секрету. Звідси правила: нічого секретного в payload; `sub` (ідентифікатор користувача), `iss` (хто видав), `aud` (для кого), `exp` (до коли), `iat` (коли видано) — стандартні поля.

`verifyAsync` перевіряє все, що робить токен довіреним:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32), signOptions: { expiresIn: "15m", issuer: "api" } })] })
class AppModule {}

const jwt = (await NestFactory.createApplicationContext(AppModule)).get(JwtService);
const good = await jwt.signAsync({ sub: "u1", roles: ["user"] });
const payload = jwt.decode(good);
const forgedBody = Buffer.from(JSON.stringify({ ...payload, roles: ["admin"] })).toString("base64url");
const unsigned = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");

const candidates = {
  tampered: good.split(".")[0] + "." + forgedBody + "." + good.split(".")[2],
  algNone: unsigned + "." + forgedBody + ".",
  expired: await jwt.signAsync({ sub: "u1" }, { expiresIn: -10 }),
  otherSecret: await jwt.signAsync({ sub: "u1" }, { secret: "o".repeat(32) }),
};
for (const [name, token] of Object.entries(candidates)) {
  try {
    await jwt.verifyAsync(token);
    console.log(name, "accepted");
  } catch (error) {
    console.log(name, (error as Error).name, (error as Error).message);
  }
}
console.log("decode ignores the signature:", jwt.decode(candidates.tampered).roles);
```

```text
▶ tampered JsonWebTokenError invalid signature
▶ algNone JsonWebTokenError jwt signature is required
▶ expired TokenExpiredError jwt expired
▶ otherSecret JsonWebTokenError invalid signature
▶ decode ignores the signature: [ 'admin' ]
```

`decode` лише розбирає base64 і **нічого не перевіряє** — він для відлагодження, а не для рішень. Перевірений токен — це тільки результат `verify`/`verifyAsync`.

### Guard, `@Public()` і `@CurrentUser()`

Типова схема: guard глобальний (усе закрито за замовчуванням), а відкриті маршрути явно позначено декоратором. Метадані читає `Reflector` ([06.3-guards.md](06.3-guards.md)), користувача дістає параметр-декоратор ([07.2-custom-decorators-and-execution-context.md](07.2-custom-decorators-and-execution-context.md)):

```ts
import { CanActivate, Controller, createParamDecorator, ExecutionContext, Get, Injectable, Module, Post, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD, NestFactory, Reflector } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";
import type { Request } from "express";

interface AuthUser {
  id: string;
  name: string;
}

const Public = Reflector.createDecorator<boolean>();

const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>().user);

@Injectable()
class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const [scheme, token] = request.headers.authorization?.split(" ") ?? [];
    if (scheme !== "Bearer" || !token) {
      throw new UnauthorizedException("Missing bearer token");
    }
    try {
      const claims = await this.jwt.verifyAsync<{ sub: string; name: string }>(token);
      request.user = { id: claims.sub, name: claims.name };
      return true;
    } catch {
      throw new UnauthorizedException("Invalid token");
    }
  }
}

@Controller()
class AppController {
  constructor(private readonly jwt: JwtService) {}

  @Public(true)
  @Post("login")
  async login() {
    return { accessToken: await this.jwt.signAsync({ sub: "u1", name: "Ann" }) };
  }

  @Public(true)
  @Get("health")
  health() {
    return "ok";
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}

@Module({
  imports: [JwtModule.register({ secret: "s".repeat(32), signOptions: { expiresIn: "15m" } })],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const { accessToken } = await (await fetch(`${url}/login`, { method: "POST" })).json();
for (const headers of [{}, { authorization: "Bearer nonsense" }, { authorization: `Bearer ${accessToken}` }] as Record<string, string>[]) {
  const res = await fetch(`${url}/me`, { headers });
  console.log(res.status, await res.text());
}
console.log((await fetch(`${url}/health`)).status);
await app.close();
```

```text
▶ 401 {"message":"Missing bearer token","error":"Unauthorized","statusCode":401}
▶ 401 {"message":"Invalid token","error":"Unauthorized","statusCode":401}
▶ 200 {"id":"u1","name":"Ann"}
▶ 200
```

Що тут важливо:

- `APP_GUARD` робить guard глобальним **через DI**, тож він може інжектувати `JwtService` і `Reflector`. `app.useGlobalGuards(new JwtAuthGuard(...))` у `main.ts` такої можливості не має.
- `getAllAndOverride` дивиться спершу на метод, потім на клас: `@Public()` можна поставити на весь контролер.
- Guard не просто відповідає «так/ні» — він **кидає** `UnauthorizedException` із поясненням. Якщо повернути `false`, Nest відповість 403 `Forbidden resource`, а це неправильний код для «не знаю, хто ти».
- `request.user` — домовленість, якої дотримуються Passport, `@nestjs/authentication` і `@nestjs/authorization`: наступні шари шукають користувача саме там.

Цей guard уже робочий, але в production бракує багато чого: відкликання токенів (вихід, зміна пароля), оновлення без повторного введення пароля, захисту від повторного використання refresh-токена, перевірки `iss`/`aud`, хешування паролів, сесій для браузера з захистом від CSRF. Усе це — далі.

## 3. Паролі

Пароль не зберігають ні відкритим текстом, ні шифрованим, ні швидким хешем (`sha256`): після витоку бази швидкий хеш перебирається на відеокарті мільярдами спроб на секунду. Потрібна **повільна функція з сіллю**: scrypt, argon2id або bcrypt. Сіль — випадкові байти, різні для кожного пароля, тож однакові паролі дають різні хеші, а заздалегідь пораховані таблиці не працюють. Порівнювати — за сталий час (`timingSafeEqual`), щоб час відповіді не підказував, скільки байтів збіглося.

Вручну зі вбудованим `node:crypto`:

```ts
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number, options: object) => Promise<Buffer>;
const params = { N: 2 ** 14, r: 8, p: 1 };

async function hash(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, params);
  return `${salt.toString("base64")}:${key.toString("base64")}`;
}

async function verify(password: string, stored: string) {
  const [salt, key] = stored.split(":").map((part) => Buffer.from(part, "base64"));
  const candidate = await scryptAsync(password, salt, key.length, params);
  return timingSafeEqual(candidate, key);
}

const a = await hash("correct horse");
const b = await hash("correct horse");
console.log(a === b, a.length);
console.log(await verify("correct horse", a), await verify("wrong", a));
```

```text
▶ false 69
▶ true false
```

`@nestjs/authentication` дає це готовим — `PasswordHasher` — і додає три речі, які вручну зазвичай забувають:

```ts
import { PasswordHasher } from "@nestjs/authentication";

const hasher = new PasswordHasher({ logN: 12 });
const stored = await hasher.hash("correct horse");
console.log(stored.split("$").slice(0, 3).join("$"));
console.log(await hasher.verify("correct horse", stored), await hasher.verify("wrong", stored));
console.log(await hasher.verify("anything", undefined), await hasher.verify("anything", null));
console.log(hasher.needsRehash(stored), new PasswordHasher({ logN: 13 }).needsRehash(stored));
```

```text
▶ $scrypt$ln=12,r=8,p=1
▶ true false
▶ false false
▶ false true
```

- Хеш записує свої параметри (`$scrypt$ln=12,r=8,p=1$…`). Коли вартість підвищують, `needsRehash()` каже, які хеші застаріли, і їх перехешовують у момент успішного входу — єдиний момент, коли сервер знає пароль.
- `verify(password, undefined)` повертає `false`, але витрачає той самий час на фіктивний хеш. Без цього «немає такого email» відповідало б миттєво, а «неправильний пароль» — за сотні мілісекунд, і різниця в часі розкривала б, які адреси зареєстровані.
- За замовчуванням `logN: 17` (рекомендація OWASP): близько 128 МіБ пам'яті на хеш, у пулі потоків libuv, тож цикл подій не блокується. У тестах вартість знижують (розділ 9).

## 4. `@nestjs/authentication`: будова

Пакет реєструє **глобальний guard**, після чого **кожен маршрут вимагає користувача**. Сам він користувачів не зберігає й не знає, як вони виглядають: він питає ваш код. Код, що впізнає облікові дані, — **провайдер облікових даних** (credential provider): клас, що розширює базовий (`SessionCookieProvider`, `JwtBearerProvider`, `ApiKeyProvider`) і реалізує `validate()` — «за цими перевіреними даними поверни користувача або `null`».

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, Public, TokenService, type JwtClaims } from "@nestjs/authentication";

interface User {
  id: string;
  email: string;
}

const users = new Map<string, User>([["u1", { id: "u1", email: "ann@example.com" }]]);

@Injectable()
class JwtAuth extends JwtBearerProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super({ realm: "shop" });
    registry.registerProvider(this);
  }

  validate({ sub }: JwtClaims) {
    return sub ? (users.get(sub) ?? null) : null;
  }
}

@Controller()
class AppController {
  @Public()
  @Get("catalog")
  catalog() {
    return ["kibble", "litter"];
  }

  @Get("me")
  me(@CurrentUser() user: User) {
    return user;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32), issuer: "https://api.example.com", audience: "app" } })],
  controllers: [AppController],
  providers: [JwtAuth],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ["log"] });
await app.listen(0);
const url = await app.getUrl();
const { accessToken } = await app.get(TokenService).issue("u1");
for (const [path, headers] of [["/catalog", {}], ["/me", {}], ["/me", { authorization: "Bearer a.b.c" }], ["/me", { authorization: `Bearer ${accessToken}` }]] as const) {
  const res = await fetch(url + path, { headers });
  console.log(path, res.status, res.headers.get("www-authenticate") ?? "-", await res.text());
}
await app.close();
```

```text
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestFactory] Starting Nest application...
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AppModule dependencies initialized +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [InstanceLoader] AuthenticationModule dependencies initialized +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RoutesResolver] AppController {/}: +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/catalog, GET} route +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [RouterExplorer] Mapped {/me, GET} route +0ms
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [AuthenticationModule] AuthenticationRegistry: providers JwtAuth
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [AuthenticationModule] AuthenticationStorage: in-memory stores (the default: state is lost on restart and not shared between instances)
[Nest] 12345  - 12/05/2026, 10:00:00 AM     LOG [NestApplication] Nest application successfully started +0ms
▶ /catalog 200 - ["kibble","litter"]
▶ /me 401 Bearer realm="shop" {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
▶ /me 401 Bearer realm="shop", error="invalid_token", error_description="malformed token" {"message":"malformed token","error":"Unauthorized","statusCode":401}
▶ /me 200 - {"id":"u1","email":"ann@example.com"}
```

Складники:

- **`AuthenticationModule.forRoot(options)`** приймає лише **значення**: тривалості, секрети, адреси сторінок. Класи (провайдери, сховища, обробники) — звичайні провайдери ваших модулів, які **самі реєструються** у конструкторі через `AuthenticationRegistry`. Так провайдер живе поруч із тим, що інжектує, а опції модуля лишаються простими даними. Модуль глобальний.
- **`registry.registerProvider(this, { order })`** додає провайдер у ланцюжок. Guard опитує провайдери за зростанням `order`; перший, що повернув користувача, перемагає. Провайдер, що не впізнав даних (немає кукі, немає заголовка), повертає `null` і передає хід далі. Після старту реєстр блокується й пише в лог, кого опитуватиме.
- **`validate()`** викликається на **кожен** автентифікований запит, уже після криптографічної перевірки. Тут завантажують актуального користувача: видалений або заблокований користувач втрачає доступ одразу, а не коли спливе токен.
- **Відповіді 401** структуровані: `errorCode: "missing_credentials"` для запиту без даних, опис помилки в `WWW-Authenticate` за RFC 6750 (`error="invalid_token", error_description="…"`) для поганого токена. За ним мобільний клієнт вирішує: оновити токен чи показати форму входу.

Конфігурацію пакет перевіряє на старті й зупиняє застосунок з поясненням, замість того щоб «тихо» працювати небезпечно:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, JwtBearerProvider, SessionCookieProvider } from "@nestjs/authentication";

for (const [label, accessToken] of [
  ["empty key", { key: process.env.MISSING_SECRET ?? "" }],
  ["short key", { key: "secret" }],
  ["numeric ttl", { key: "k".repeat(32), ttl: 3600 }],
] as const) {
  @Module({ imports: [AuthenticationModule.forRoot({ accessToken })] })
  class AppModule {}
  try {
    await (await NestFactory.createApplicationContext(AppModule, { logger: { log() {}, error() {}, warn: (message: string) => console.log("  warn:", message.split(". ")[0]) } })).close();
    console.log(label, "started");
  } catch (error) {
    console.log(label, "->", (error as Error).message.split(";")[0]);
  }
}

@Injectable()
class Cookies extends SessionCookieProvider<object> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate() {
    return null;
  }
}

@Injectable()
class Tokens extends JwtBearerProvider<object> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate() {
    return null;
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })], providers: [Cookies, Tokens] })
class TwoProviders {}

try {
  await NestFactory.createApplicationContext(TwoProviders);
} catch (error) {
  console.log((error as Error).message.split(". ")[0]);
}
```

```text
▶ empty key -> AuthenticationModule: `accessToken.key` is required (a secret of at least 32 bytes or a KeyObject), but it is empty: is the environment variable it reads set?
▶ short key -> AuthenticationModule: `accessToken`: the key is not a valid HS256 key
▶   warn: `accessToken.ttl` is 3600 milliseconds
▶   warn: AuthenticationRegistry: no credential provider is registered, so every route that is not @Public() answers 401
▶ numeric ttl started
▶ AuthenticationRegistry.registerProvider(): Cookies can't take order 0, Tokens has it
```

Зверніть увагу на `ttl: 3600`: у пакеті числові тривалості — **мілісекунди** (а в `@nestjs/jwt` — секунди), тож це 3,6 секунди. Пакет лише попереджає; надійніше писати рядками: `"15m"`, `"14d"`.

## 5. Декоратори і поточний користувач

| Декоратор | Що робить |
|---|---|
| `@Public()` | маршрут без автентифікації; облікові дані навіть не читаються |
| `@Authenticate({ optional: true })` | гостя пропускає з `null`, але **погані** дані все одно дають 401 |
| `@Authenticate({ verifiedEmail: true })` | лише з підтвердженою адресою, інакше 403 `email_unverified` |
| `@Authenticate({ mfa: true })` | лише після другого фактора, інакше 401 `mfa_required` |
| `@Authenticate({ providers: [SessionAuth] })` | лише вказані провайдери; дані інших вважаються відсутніми |
| `@CurrentUser()`, `@CurrentUser("id")` | користувач або його властивість |
| `@CurrentSession()` | сесія з погляду провайдера: запис сесії, claims токена, запис ключа |

Код глибше за контролер читає користувача з **`AuthenticationContext`** — singleton'а, що бере поточний запит з `AsyncLocalStorage`, який модуль відкриває навколо кожного обробника. Тож він коректний при будь-якій кількості паралельних запитів і не потребує request scope ([05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md)):

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Authenticate, AuthenticationContext, AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, TokenService, type JwtClaims } from "@nestjs/authentication";

interface User {
  id: string;
  email: string;
  emailVerified: boolean;
}

const users = new Map<string, User>([
  ["u1", { id: "u1", email: "ann@example.com", emailVerified: true }],
  ["u2", { id: "u2", email: "bob@example.com", emailVerified: false }],
]);

@Injectable()
class JwtAuth extends JwtBearerProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? (users.get(sub) ?? null) : null;
  }
}

@Injectable()
class OrdersService {
  constructor(private readonly auth: AuthenticationContext<User>) {}

  place() {
    return `order for ${this.auth.requireUser().email}`;
  }
}

@Controller()
class AppController {
  constructor(private readonly orders: OrdersService) {}

  @Get("greeting")
  @Authenticate({ optional: true })
  greeting(@CurrentUser() user: User | null) {
    return user ? `hi ${user.email}` : "hi guest";
  }

  @Get("order")
  @Authenticate({ verifiedEmail: true })
  order(@CurrentUser("id") id: string) {
    return `${id}: ${this.orders.place()}`;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })],
  controllers: [AppController],
  providers: [JwtAuth, OrdersService],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const tokens = app.get(TokenService);
const ann = `Bearer ${(await tokens.issue("u1")).accessToken}`;
const bob = `Bearer ${(await tokens.issue("u2")).accessToken}`;
const call = async (path: string, authorization?: string) => {
  const res = await fetch(url + path, { headers: authorization ? { authorization } : {} });
  console.log(path, res.status, await res.text());
};
await call("/greeting");
await call("/greeting", ann);
await call("/greeting", "Bearer broken");
await call("/order", ann);
await call("/order", bob);

const context = app.get(AuthenticationContext);
console.log(context.user, context.isAuthenticated);
try {
  app.get(OrdersService).place();
} catch (error) {
  console.log((error as Error).constructor.name, (error as Error).message);
}
console.log(context.run({ user: users.get("u2")! }, () => app.get(OrdersService).place()));
await app.close();
```

```text
▶ /greeting 200 hi guest
▶ /greeting 200 hi ann@example.com
▶ /greeting 401 {"message":"malformed token","error":"Unauthorized","statusCode":401}
▶ /order 200 u1: order for ann@example.com
▶ /order 403 {"message":"Email address not verified","error":"email_unverified","statusCode":403,"errorCode":"email_unverified"}
▶ null false
▶ AuthenticationError Unauthorized
▶ order for bob@example.com
```

- `requireUser()` кидає `AuthenticationError`, який модуль перетворює на 401 у будь-якому транспорті.
- Поза запитом (cron, споживач черги, скрипт) контекст порожній; `run(result, fn)` виконує код від імені заданого користувача — так само в тестах.
- Контекст порожній і в middleware, guard'ах та фільтрах винятків: вони працюють поза обробником.
- Тип користувача можна задати один раз для всього застосунку, доповнивши інтерфейс `AuthenticationTypes` у блоці `declare module "@nestjs/authentication"` (`user: User`); тоді `@CurrentUser("key")` приймає лише ключі `User`, а `AuthenticationContext` типізований без параметра.

## 6. Сесії через кукі

Для браузера найбезпечніший спосіб — **серверна сесія**: у кукі лежить лише випадковий непередбачуваний токен, а все інше (хто, коли увійшов, коли спливає) — на сервері. Сесію можна миттєво знищити (вихід, «вийти на всіх пристроях», зміна пароля), а JavaScript сторінки до кукі з `HttpOnly` не дістає, тож XSS не вкраде сесію.

Провайдер — `SessionCookieProvider`, вхід — `SignInService.signIn(userId)`:

```ts
import { Body, Controller, Get, HttpCode, Injectable, Module, Post, UnauthorizedException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentSession, CurrentUser, PasswordHasher, Public, SessionCookieProvider, SignInService, type SessionRecord } from "@nestjs/authentication";

interface User {
  id: string;
  email: string;
}

const rows = new Map<string, User & { passwordHash: string }>();

@Injectable()
class SessionAuth extends SessionCookieProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }

  validate(session: SessionRecord) {
    const row = rows.get(session.userId);
    return row ? { id: row.id, email: row.email } : null;
  }
}

@Public()
@Controller("auth")
class AuthController {
  constructor(private readonly hasher: PasswordHasher, private readonly signInService: SignInService) {}

  @Post("sign-up")
  async signUp(@Body() body: { email: string; password: string }) {
    const id = `u${rows.size + 1}`;
    rows.set(id, { id, email: body.email, passwordHash: await this.hasher.hash(body.password) });
    await this.signInService.signIn(id, { method: "password" });
    return { id };
  }

  @Post("sign-in")
  @HttpCode(200)
  async signIn(@Body() body: { email: string; password: string }) {
    const row = [...rows.values()].find((r) => r.email === body.email);
    const valid = await this.hasher.verify(body.password, row?.passwordHash);
    if (!valid || !row) {
      throw new UnauthorizedException("Invalid email or password");
    }
    await this.signInService.signIn(row.id, { method: "password" });
    return { ok: true };
  }
}

@Controller("me")
class MeController {
  @Get()
  me(@CurrentUser() user: User, @CurrentSession() session: SessionRecord) {
    return { user, session: Object.keys(session) };
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ session: { absoluteTtl: "14d", idleTtl: "3d" }, password: { logN: 12 } })],
  controllers: [AuthController, MeController],
  providers: [SessionAuth],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const post = (path: string, body: object, headers: Record<string, string> = {}) =>
  fetch(url + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

const up = await post("/auth/sign-up", { email: "ann@example.com", password: "correct horse battery" });
console.log(up.status, up.headers.get("set-cookie")!.replace(/=[^;]+/, "=<token>"));
const first = up.headers.get("set-cookie")!.split(";")[0];

const wrong = await post("/auth/sign-in", { email: "ann@example.com", password: "nope" });
console.log(wrong.status, await wrong.text());
const unknown = await post("/auth/sign-in", { email: "eve@example.com", password: "nope" });
console.log(unknown.status, await unknown.text());

const again = await post("/auth/sign-in", { email: "ann@example.com", password: "correct horse battery" }, { cookie: first });
const second = again.headers.get("set-cookie")!.split(";")[0];
console.log("new token:", first !== second);
for (const cookie of [first, second]) {
  const res = await fetch(`${url}/me`, { headers: { cookie } });
  console.log(res.status, await res.text());
}
await app.close();
```

```text
▶ 201 __Host-sid=<token>; Max-Age=1209600; Path=/; HttpOnly; Secure; SameSite=Lax
▶ 401 {"message":"Invalid email or password","error":"Unauthorized","statusCode":401}
▶ 401 {"message":"Invalid email or password","error":"Unauthorized","statusCode":401}
▶ new token: true
▶ 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
▶ 200 {"user":{"id":"u1","email":"ann@example.com"},"session":["id","userId","createdAt","expiresAt","lastActiveAt"]}
```

Що зробив `signIn()`, і чого не довелося писати вручну:

- Кукі `__Host-sid`: 256 випадкових бітів, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`. Префікс `__Host-` змушує браузер приймати кукі лише від цього хоста без `Domain`, тож піддомен не підкине свою сесію. У сховищі лежить лише SHA-256 токена: витік сховища не дає готових кук.
- Попередню сесію цього браузера **знищено** (захист від session fixation: зловмисник не може заздалегідь «підсадити» жертві відомий йому токен, який після входу стане автентифікованим). Тому перший кукі після повторного входу дає 401.
- Дві тривалості: `absoluteTtl` — максимум незалежно від активності, `idleTtl` — вихід після простою, подовжується запитами (`touchInterval` обмежує частоту записів у сховище).
- Відповідь на неправильний пароль і невідомий email однакова — і за текстом, і (завдяки `PasswordHasher`) за часом.
- `signIn()` сам ставить кукі у відповідь і на Express, і на Fastify, тож контролеру не потрібні `@Req()`/`@Res()`.

### CSRF

Браузер додає кукі до запиту на ваш сайт, навіть якщо форму відправила чужа сторінка. Це cross-site request forgery: зловмисна сторінка змушує браузер жертви виконати дію від її імені. Захист у пакеті — три шари: `SameSite=Lax` (браузер не надсилає кукі з більшості крос-сайтових запитів), ігнорування кукі сесії для `POST`/`PUT`/`PATCH`/`DELETE` і WebSocket-рукостискань **з іншого origin** (за `Sec-Fetch-Site`, `Origin`, `Host`) — такий запит стає анонімним, — і відмова 403 у вході з чужої сторінки (login CSRF: інакше чужа сторінка могла б залогінити браузер жертви в акаунт зловмисника):

```ts
import { Controller, HttpCode, Injectable, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentUser, Public, SessionCookieProvider, SessionService, SignInService, type SessionRecord } from "@nestjs/authentication";

@Injectable()
class SessionAuth extends SessionCookieProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) {
    return { id: session.userId };
  }
}

@Controller()
class AppController {
  constructor(private readonly signInService: SignInService) {}

  @Post("transfer")
  @HttpCode(200)
  transfer(@CurrentUser("id") id: string) {
    return `transfer by ${id}`;
  }

  @Public()
  @Post("sign-in")
  @HttpCode(200)
  async signIn() {
    await this.signInService.signIn("u1", { method: "password" });
    return "signed in";
  }
}

@Module({ imports: [AuthenticationModule.forRoot({})], controllers: [AppController], providers: [SessionAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const { cookie } = await app.get(SessionService).create("u1");
const sid = cookie.split(";")[0];
const variants = {
  "same-origin page": { cookie: sid, origin: url, "sec-fetch-site": "same-origin" },
  "evil page": { cookie: sid, origin: "https://evil.example", "sec-fetch-site": "cross-site" },
  "mobile app / curl": { cookie: sid },
};
for (const [name, headers] of Object.entries(variants)) {
  const res = await fetch(`${url}/transfer`, { method: "POST", headers });
  console.log(name, res.status, await res.text());
}
const login = await fetch(`${url}/sign-in`, { method: "POST", headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } });
console.log("cross-site sign-in", login.status, await login.text());
await app.close();
```

```text
▶ same-origin page 200 transfer by u1
▶ evil page 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
▶ mobile app / curl 200 transfer by u1
▶ cross-site sign-in 403 {"message":"Cross-origin sign-in refused","error":"Forbidden","statusCode":403}
```

Якщо вебзастосунок живе на іншому origin, ніж API, його додають у `session.trustedOrigins`. У Nest 12.1+ `app.enableCsrfProtection()` у `main.ts` застосовує те саме рішення (403) до **всіх** маршрутів, зокрема публічних.

`SessionService.create(userId)` у прикладі — спосіб створити сесію без маршруту входу (у тестах і скриптах); поле `cookie` результату — готове значення `Set-Cookie`.

## 7. Токени для мобільного застосунку

Мобільному застосунку і SPA на іншому домені кукі не підходять. Схема з двома токенами:

- **access token** — короткоживучий JWT (`ttl: "15m"`) у заголовку `Authorization`. Його перевіряють криптографічно, без звернення до сховища сесій. Відкликати його не можна, тож він живе недовго.
- **refresh token** — довгоживучий **непрозорий** випадковий рядок (не JWT), що зберігається у сховищі як хеш. Ним отримують нову пару, коли access token спливає.

`TokenService.issue()` видає пару, `refresh()` обмінює refresh token на нову пару. Кожен refresh token **одноразовий** (ротація), а всі нащадки одного входу утворюють **сім'ю**. Якщо вже витрачений токен приходить знову, його мають двоє — застосунок і злодій, — і сервіс відкликає всю сім'ю:

```ts
import { Body, Controller, HttpCode, Injectable, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, JwtBearerProvider, Public, TokenService, type JwtClaims } from "@nestjs/authentication";

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub } : null;
  }
}

@Public()
@Controller("auth/token")
class TokensController {
  constructor(private readonly tokens: TokenService) {}

  @Post()
  @HttpCode(200)
  issue() {
    return this.tokens.issue("u1", { method: "password", claims: { amr: ["pwd"] } });
  }

  @Post("refresh")
  @HttpCode(200)
  refresh(@Body("refreshToken") refreshToken: string) {
    return this.tokens.refresh(refreshToken);
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32), issuer: "https://api.example.com", audience: "mobile", ttl: "15m" } })],
  controllers: [TokensController],
  providers: [JwtAuth],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const post = async (path: string, body?: object) => {
  const res = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return { status: res.status, body: await res.json() };
};

const first = (await post("/auth/token")).body;
console.log(Object.keys(first), first.expiresIn);
const claims = JSON.parse(Buffer.from(first.accessToken.split(".")[1], "base64url").toString());
console.log(Object.keys(claims).join(","), claims.amr, claims.exp - claims.iat);

const second = (await post("/auth/token/refresh", { refreshToken: first.refreshToken })).body;
console.log("rotated:", second.refreshToken !== first.refreshToken);

const replay = await post("/auth/token/refresh", { refreshToken: first.refreshToken });
console.log("replay:", replay.status, replay.body.message);
const victim = await post("/auth/token/refresh", { refreshToken: second.refreshToken });
console.log("family revoked:", victim.status, victim.body.message);
await app.close();
```

```text
▶ [ 'accessToken', 'refreshToken', 'expiresIn' ] 900
▶ iss,aud,jti,amr,sub,iat,exp [ 'pwd' ] 900
▶ rotated: true
▶ replay: 401 Refresh token reused
▶ family revoked: 401 Refresh token invalid
```

Що варто запам'ятати:

- `claims` при `issue()` зберігаються з сім'єю і потрапляють у кожен оновлений access token. Тому туди кладуть факти **про вхід** (як увійшов: `amr`), а **не** факти, що змінюються (ролі, тариф): вони б жили в токенах, поки живе сім'я. Актуального користувача завантажує `validate()`.
- `RefreshTokenError` (повторне використання, невідомий, прострочений) — це `AuthenticationError`, тож модуль сам відповідає 401: обробник `refresh` не потребує `try/catch`.
- Повторне використання ловить і «чесну» гонку: два паралельні оновлення одного токена (дві вкладки, повтор після таймауту) — для сервера теж reuse. Клієнт має серіалізувати оновлення.
- `refreshToken: false` у опціях вимикає refresh-токени: `issue()` повертає лише access token, клієнт входить знову, коли той спливає.
- HS256 зі спільним секретом підходить, коли той самий застосунок і видає, і перевіряє токени. Якщо перевіряють інші сервіси, ключ роблять приватним ES256: інші перевіряють публічною половиною. Токени зовнішнього провайдера (Auth0, Keycloak) приймають, передавши `super({ jwks, issuer, audience })`.

Обидва провайдери можна мати одночасно: вебзастосунок ходить з кукі, мобільний — з bearer. Порядок задають явно, бо порядок створення провайдерів Nest залежить від графа модулів:

```ts
registry.registerProvider(this);
registry.registerProvider(this, { order: 1 });
registry.registerProvider(this, { order: 2 });
```

## 8. Що ще є в пакеті

Розділи нижче — огляд того, що пакет робить за вас; кожна можливість вмикається опціями модуля і своїм обробником (handler) — класом, який ви пишете, щоб надіслати лист чи знайти користувача.

| Можливість | Опції | Що дає |
|---|---|---|
| Підтвердження email | `emailVerification: { url }` | одноразове посилання, `@Authenticate({ verifiedEmail: true })` |
| Скидання пароля | `passwordReset: { url }` | посилання на 1 год, після скидання — вихід на всіх пристроях |
| Двофакторна (TOTP) | `mfa: { encryption, issuer }` | застосунок-автентифікатор, коди відновлення, блокування після 5 помилок, `@Authenticate({ mfa: true })` |
| «Увійти з Google» | `oidc: { providers: { google: google(...) } }` | OpenID Connect з PKCE і перевіркою ID-токена |
| Passkeys (WebAuthn) | `passkey: { rpId, origins }` | вхід відбитком пальця чи ключем пристрою |
| Magic links | `magicLink: { url }` | вхід за посиланням із листа, опційно з кодом |
| API-ключі | `ApiKeyProvider` | ключі `prefix_id_secret`, у базі — лише SHA-256 |
| Керування сесіями | `SessionService`, `TokenService` | список сесій, вихід на всіх пристроях, `revokeAll()` |
| Аудит | `AuthenticationEvents` | події входу, виходу, reuse, помилок MFA |

Весь стан (сесії, сім'ї refresh-токенів, посилання) за замовчуванням лежить **у пам'яті** процесу: рестарт розлогінює всіх, а кілька екземплярів не бачать сесій одне одного. Для production реєструють **сховище** — ваш провайдер, що реалізує задокументовані інтерфейси (`SessionStore`, `RefreshTokenStore`…) поверх вашої бази і реєструється через `AuthenticationStorage.registerSource({ sessions: this, ... })`. З `NODE_ENV=production` модуль **відмовляється стартувати** без сховища для ввімкненої можливості. Методи, що вирішують «спрацює лише раз» (витратити refresh token, видалити сесію), мають бути **одним умовним SQL-запитом** (`UPDATE ... WHERE used_at IS NULL`, `DELETE ... RETURNING`), а не «прочитати, потім записати» — інакше два паралельні запити обидва виграють. Пакет постачає контрактні тести сховища (`@nestjs/authentication/testing`), зокрема на гонки (`concurrent: true`).

## 9. Тестування

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AuthenticationContext, AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, PasswordHasher, TokenService, type JwtClaims } from "@nestjs/authentication";

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub } : null;
  }
}

@Controller("me")
class MeController {
  @Get()
  me(@CurrentUser("id") id: string) {
    return { id };
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ accessToken: { key: "test-only-secret-of-at-least-32-bytes" } })],
  controllers: [MeController],
  providers: [JwtAuth],
})
class AppModule {}

const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(PasswordHasher)
  .useValue(new PasswordHasher({ logN: 10 }))
  .compile();
const app = moduleRef.createNestApplication({ logger: false });
await app.listen(0);
const url = await app.getUrl();

const { accessToken } = await app.get(TokenService).issue("u42");
const res = await fetch(`${url}/me`, { headers: { authorization: `Bearer ${accessToken}` } });
console.log(res.status, await res.text());
console.log((await fetch(`${url}/me`)).status);

const started = Date.now();
await app.get(PasswordHasher).hash("pw");
console.log("cheap hash:", Date.now() - started < 200);

const context = app.get(AuthenticationContext);
console.log(context.run({ user: { id: "u7" } }, () => context.user));
await app.close();
```

```text
▶ 200 {"id":"u42"}
▶ 401
▶ cheap hash: true
▶ { id: 'u7' }
```

- **Вхід без маршруту входу:** `TokenService.issue(userId)` — bearer-токен, `SessionService.create(userId)` — кукі. Тест перевіряє свій маршрут, а не щоразу проходить форму входу.
- **Дешевий хеш:** `PasswordHasher` із `logN: 10` замість 17 — тести не чекають сотні мілісекунд і не з'їдають по 128 МіБ на хеш.
- **Сервіси без HTTP:** `AuthenticationContext.run({ user }, fn)`.
- **Тестовий секрет** — окреме значення в конфігурації тестів, ніколи не production-секрет.

## 10. Passport

До Nest 12 стандартом був `@nestjs/passport`, обгортка над Passport.js з його сотнями «стратегій». Більшість наявних проєктів написано саме так, тож схему треба впізнавати:

```ts
import { Controller, Get, Injectable, Module, Req, UseGuards } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { AuthGuard, PassportModule, PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

@Injectable()
class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor() {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: "s".repeat(32), ignoreExpiration: false });
  }

  validate(payload: { sub: string; name: string }) {
    return { id: payload.sub, name: payload.name };
  }
}

@Controller("me")
class MeController {
  @UseGuards(AuthGuard("jwt"))
  @Get()
  me(@Req() request: { user: unknown }) {
    return request.user;
  }
}

@Module({
  imports: [PassportModule, JwtModule.register({ secret: "s".repeat(32) })],
  controllers: [MeController],
  providers: [JwtStrategy],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const token = await app.get(JwtService).signAsync({ sub: "u1", name: "Ann" });
for (const headers of [{}, { authorization: `Bearer ${token}` }] as Record<string, string>[]) {
  const res = await fetch(`${url}/me`, { headers });
  console.log(res.status, await res.text());
}
await app.close();
```

```text
▶ 401 {"message":"Unauthorized","statusCode":401}
▶ 200 {"id":"u1","name":"Ann"}
```

- **Стратегія** (`PassportStrategy(Strategy, "jwt")`) — аналог провайдера облікових даних: базовий клас перевіряє токен, ваш `validate()` повертає користувача, і Passport кладе його в `request.user`.
- **`AuthGuard("jwt")`** — guard, що запускає стратегію з такою назвою. Глобальним його роблять через `APP_GUARD` із підкласом, що перевіряє `@Public()`.
- Сесії, хешування, refresh-токени, CSRF, відкликання — усе це в Passport-проєктах написано вручну, і саме там зазвичай і живуть помилки.
- Новий код у Nest 12 варто писати на `@nestjs/authentication`; старий мігрують поступово, бо обидва ставлять користувача в `request.user`.

## 11. Практики

- Закрито за замовчуванням: глобальний guard, відкриті маршрути явно позначені `@Public()`. Забутий декоратор має закривати маршрут, а не відкривати.
- 401 — «хто ти?», 403 — «тобі не можна». Guard кидає `UnauthorizedException`, а не повертає `false`.
- Пароль — лише повільним хешем із сіллю (scrypt/argon2id/bcrypt), порівняння за сталий час, однакова відповідь для «немає email» і «неправильний пароль».
- Браузер — серверна сесія в кукі `HttpOnly; Secure; SameSite`; токени — для мобільних клієнтів і сервісів. JWT у `localStorage` вкраде будь-який XSS.
- Access token живе хвилини, refresh token одноразовий і ротується, повторне використання відкликає сім'ю.
- У JWT — `sub` і факти про вхід; не ролі, не персональні дані, не секрети. `decode` не перевіряє підпис.
- Секрети — з конфігурації ([08.1-configuration.md](08.1-configuration.md)), щонайменше 32 байти, окремі для тестів; ніколи в коді.
- Стан автентифікації — у спільному сховищі з атомарними операціями; `NODE_ENV=production` має бути встановлено.
- Після зміни пароля чи ввімкнення 2FA — завершити інші сесії і refresh-токени; на зміну привілеїв — ротація сесії.
- Обмеження частоти спроб входу ([09.4-caching-and-rate-limiting.md](09.4-caching-and-rate-limiting.md)) і аудит подій входу.

## Кілька способів зрозуміти

**1. Як прохідна на заводі.** Охоронець (guard) стоїть на вході до кожного цеху й перевіряє перепустку. Перепустки бувають різні: постійна картка в базі охорони (сесія — охоронець звіряє номер зі списком і може його викреслити), разовий підписаний папірець з печаткою (JWT — охоронець перевіряє печатку і термін, у базу не дивиться, а тому й не може анулювати раніше терміну), ключ підрядника (API-ключ). Охоронець не вирішує, що робити в цеху, — лише «хто ти». Чи можна тобі до цього верстата — питання майстра (авторизація).

**2. Як ланцюжок консультантів.** Guard по черзі питає провайдери: «ти впізнаєш цей запит?» Кожен або відповідає користувачем, або каже «не моє» (`null`), і питання переходить далі. Ніхто не впізнав — 401 з переліком того, що сервер приймає (`WWW-Authenticate`). Тому новий спосіб входу — це ще один консультант у ланцюжку, а не переписаний guard.

**3. Як ключ від номера в готелі.** Refresh token — ключ, що міняється щоразу, коли ним користуються: віддав старий, отримав новий. Якщо хтось прийшов зі старим ключем, отже, існує копія. Готель міняє замок для всього номера (відкликає сім'ю), і обидва власники ключа мусять звернутися на рецепцію (увійти знову).

**4. Через загрози.** Кожна деталь — відповідь на конкретну атаку. Сіль і повільний хеш — на витік бази. Сталий час і фіктивний хеш — на перебір адрес. `HttpOnly` — на XSS. `SameSite` і перевірка `Origin` — на CSRF. Нова сесія при вході — на fixation. `__Host-` — на підкидання кукі з піддомену. Короткий access token і ротація refresh — на крадіжку токена. Атомарні операції сховища — на гонки. Якщо деталь здається зайвою, варто знайти атаку, від якої вона захищає.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| guard повертає `false` для невідомого користувача | 403 замість 401, клієнт не знає, що треба увійти | кидати `UnauthorizedException` |
| `jwt.decode(token)` для перевірки | підроблений токен приймається | `verify`/`verifyAsync` |
| ролі в payload JWT | зміна ролі не діє до закінчення токена й усієї сім'ї | завантажувати користувача у `validate()` |
| `sha256(password)` | перебір на GPU після витоку | scrypt/argon2id/bcrypt з сіллю |
| різні відповіді «немає email» / «неправильний пароль» | перебір зареєстрованих адрес | однакова відповідь і час (`verify(pw, undefined)`) |
| `ttl: 3600` у `@nestjs/authentication` | 3,6 секунди: це мілісекунди | `"1h"` |
| JWT у `localStorage` у браузері | XSS читає токен | сесія в `HttpOnly`-кукі |
| глобальний guard через `useGlobalGuards(new ...)` | немає DI, не працює `@Public()` через `Reflector` | `APP_GUARD` |
| сховище сесій у пам'яті в production | рестарт розлогінює всіх, екземпляри не бачать сесій | своє `SessionStore`, `NODE_ENV=production` |
| «прочитати, потім записати» у сховищі refresh-токенів | два паралельні refresh обидва вдалі | один умовний `UPDATE ... WHERE used_at IS NULL` |
| два провайдери без `order` | застосунок не стартує | `registerProvider(this, { order: 1 })` |
| той самий секрет у тестах і production | секрет у репозиторії | окреме тестове значення |

## Шпаргалка

```ts
AuthenticationModule.forRootAsync({
  useFactory: (config: ConfigService) => ({
    session: { absoluteTtl: "14d", idleTtl: "3d", trustedOrigins: ["https://app.example.com"] },
    accessToken: { key: config.getOrThrow("JWT_SECRET"), issuer: "https://api.example.com", audience: "mobile", ttl: "15m" },
    refreshToken: { ttl: "30d", absoluteTtl: "90d" },
  }),
  inject: [ConfigService],
});

@Injectable()
class SessionAuth extends SessionCookieProvider<User> {
  constructor(private readonly users: UsersRepository, registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) { return this.users.findById(session.userId); }
}

@Injectable()
class JwtAuth extends JwtBearerProvider<User> {
  constructor(private readonly users: UsersRepository, registry: AuthenticationRegistry) {
    super({ realm: "api" });
    registry.registerProvider(this, { order: 1 });
  }
  validate({ sub }: JwtClaims) { return sub ? this.users.findById(sub) : null; }
}

await this.passwordHasher.hash(password);
await this.passwordHasher.verify(password, row?.passwordHash);
this.passwordHasher.needsRehash(hash);
await this.signInService.signIn(user.id, { method: "password" });
await this.tokenService.issue(user.id, { claims: { amr: ["pwd"] } });
await this.tokenService.refresh(refreshToken);

@Public() @Authenticate({ optional: true }) @Authenticate({ verifiedEmail: true, mfa: true })
@CurrentUser() user  @CurrentUser("id") id  @CurrentSession() session
this.authenticationContext.requireUser();
this.authenticationContext.run({ user }, () => job());
```

```text
401 — немає/погані облікові дані (WWW-Authenticate)   403 — відомий, але не можна
кукі сесії: __Host-sid; HttpOnly; Secure; SameSite=Lax
access token: JWT, хвилини, без звернення до сховища, не відкликається
refresh token: непрозорий, одноразовий, сім'я відкликається при reuse
тривалості в пакеті: мс або "15m"/"14d"; у @nestjs/jwt — секунди

## Задачі для закріплення

### Рівень 1. Guard і коди відповіді

**1.** Що поверне сервер? Guard повертає `false`, коли заголовка немає.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class TokenGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    return Boolean(context.switchToHttp().getRequest().headers.authorization);
  }
}

@Controller("profile")
@UseGuards(TokenGuard)
class ProfileController {
  @Get()
  get() {
    return "profile";
  }
}

@Module({ controllers: [ProfileController] })
class AppModule {}
```

```http
GET /profile
GET /profile
Authorization: Bearer anything
```

**2.** Що поверне сервер? `@Public()` стоїть на контролері, а guard читає метадані лише з методу.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";

const Public = Reflector.createDecorator<boolean>();

@Injectable()
class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    if (this.reflector.get(Public, context.getHandler())) {
      return true;
    }
    throw new UnauthorizedException();
  }
}

@Public(true)
@Controller("catalog")
class CatalogController {
  @Get()
  list() {
    return ["kibble"];
  }

  @Public(true)
  @Get("featured")
  featured() {
    return ["litter"];
  }
}

@Module({ controllers: [CatalogController], providers: [{ provide: APP_GUARD, useClass: AuthGuard }] })
class AppModule {}
```

```http
GET /catalog
GET /catalog/featured
```

**3.** Що поверне сервер? Guard не перехоплює помилку перевірки токена.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Injectable()
class JwtGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    request.user = await this.jwt.verifyAsync(request.headers.authorization?.replace("Bearer ", "") ?? "");
    return true;
  }
}

@Controller("me")
@UseGuards(JwtGuard)
class MeController {
  @Get()
  me() {
    return "me";
  }
}

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32) })], controllers: [MeController] })
class AppModule {}
```

```http
GET /me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.mavjzIJLny1PNir8cN7MntReCuxfSLHASaFFFo8gYyw
GET /me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4iLCJleHAiOjEwMDAwMDAwMDB9.RvTfeoDAo4xbk-sdwBdFwKNV98NxdSB-lJEpYrKuveU
GET /me
```

**4.** Що поверне сервер? Користувача ставить middleware, а guard лише перевіряє.

```ts
import { CanActivate, Controller, createParamDecorator, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestModule, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const CurrentUser = createParamDecorator((key: string | undefined, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest().user;
  return key ? user?.[key] : user;
});

@Injectable()
class SignedIn implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (!context.switchToHttp().getRequest().user) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

@Controller("me")
@UseGuards(SignedIn)
class MeController {
  @Get()
  me(@CurrentUser("name") name: string, @CurrentUser() user: object) {
    return { name, user };
  }
}

@Module({ controllers: [MeController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request & { user?: object }, _res: Response, next: NextFunction) => {
        const name = req.headers["x-demo-user"];
        if (typeof name === "string") {
          req.user = { name, roles: [] };
        }
        next();
      })
      .forRoutes("*");
  }
}
```

```http
GET /me
X-Demo-User: ann
GET /me
```

**5.** Що поверне сервер? Глобальний guard, зареєстрований через `useGlobalGuards`, і guard через `APP_GUARD`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory, Reflector } from "@nestjs/core";

const Public = Reflector.createDecorator<boolean>();
const order: string[] = [];

@Injectable()
class ViaProvider implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    order.push(`provider(public=${!!this.reflector.get(Public, context.getHandler())})`);
    return true;
  }
}

class ViaUse implements CanActivate {
  constructor(private readonly reflector?: Reflector) {}
  canActivate() {
    order.push(`use(reflector=${!!this.reflector})`);
    return true;
  }
}

@Controller()
class AppController {
  @Public(true)
  @Get()
  get() {
    return order;
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_GUARD, useClass: ViaProvider }] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalGuards(new ViaUse());
await app.listen(3000);
```

```http
GET /
```

**6.** Що поверне сервер? Схема в заголовку написана малими літерами.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UnauthorizedException, UseGuards } from "@nestjs/common";

@Injectable()
class BearerGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const [scheme, token] = context.switchToHttp().getRequest().headers.authorization?.split(" ") ?? [];
    if (scheme !== "Bearer" || !token) {
      throw new UnauthorizedException(`scheme=${scheme}`);
    }
    return true;
  }
}

@Controller()
@UseGuards(BearerGuard)
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
Authorization: Bearer t1
GET /
Authorization: bearer t1
GET /
Authorization: Basic dXNlcjpwYXNz
```

**7.** Поясніть різницю між 401 і 403 на прикладах: немає токена; токен прострочений; токен дійсний, але користувача видалили; користувач є, але не адміністратор; адреса не підтверджена; маршрут вимагає 2FA, а вхід був лише з паролем.

### Рівень 2. JWT

**8.** Що надрукує програма? `expiresIn` числом і рядком у `@nestjs/jwt`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32) })] })
class AppModule {}

const jwt = (await NestFactory.createApplicationContext(AppModule)).get(JwtService);
for (const expiresIn of [60, "60", "60s", "1h"] as const) {
  const { iat, exp } = jwt.decode(await jwt.signAsync({ sub: "u1" }, { expiresIn: expiresIn as never }));
  console.log(JSON.stringify(expiresIn), exp - iat);
}
```

**9.** Що надрукує програма? Перевірка `audience` та `issuer`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32), signOptions: { issuer: "auth.example.com", audience: "web" } })] })
class AppModule {}

const jwt = (await NestFactory.createApplicationContext(AppModule)).get(JwtService);
const token = await jwt.signAsync({ sub: "u1" });
for (const options of [{}, { audience: "web" }, { audience: "mobile" }, { issuer: "evil.example.com" }]) {
  try {
    await jwt.verifyAsync(token, options);
    console.log(JSON.stringify(options), "ok");
  } catch (error) {
    console.log(JSON.stringify(options), (error as Error).message);
  }
}
```

**10.** Що надрукує програма? `notBefore`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32) })] })
class AppModule {}

const jwt = (await NestFactory.createApplicationContext(AppModule)).get(JwtService);
const later = await jwt.signAsync({ sub: "u1" }, { notBefore: "1h" });
try {
  await jwt.verifyAsync(later);
} catch (error) {
  console.log((error as Error).name, (error as Error).message);
}
console.log((await jwt.verifyAsync(later, { clockTimestamp: Math.floor(Date.now() / 1000) + 7200 })).sub);
```

**11.** Що поверне сервер? Токен, підписаний іншим секретом, і токен із зайвими пробілами.

```ts
import { Controller, Get, Headers, Module, UnauthorizedException } from "@nestjs/common";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Controller("me")
class MeController {
  constructor(private readonly jwt: JwtService) {}

  @Get()
  async me(@Headers("authorization") header = "") {
    try {
      const { sub } = await this.jwt.verifyAsync(header.slice("Bearer ".length));
      return { sub };
    } catch (error) {
      throw new UnauthorizedException((error as Error).message);
    }
  }
}

@Module({ imports: [JwtModule.register({ secret: "s".repeat(32) })], controllers: [MeController] })
class AppModule {}
```

```http
GET /me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.mavjzIJLny1PNir8cN7MntReCuxfSLHASaFFFo8gYyw
GET /me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.wLSB5mfuJy8ayu1VCQlEkb_rcgkyScT2pvz-z3Iy9kI
GET /me
Authorization: Bearer  eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.mavjzIJLny1PNir8cN7MntReCuxfSLHASaFFFo8gYyw
```

**12.** Що надрукує програма? Що видно в тілі токена без секрету.

```ts
const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1NDIiLCJlbWFpbCI6ImFubkBleGFtcGxlLmNvbSIsInBhc3N3b3JkSGFzaCI6IiRzY3J5cHQkLi4uIn0.signature";
console.log(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()));
```

**13.** Що станеться при запуску? `JwtModule.registerAsync` з `ConfigService`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule, JwtService } from "@nestjs/jwt";

@Module({
  imports: [
    ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ JWT_SECRET: "c".repeat(32), JWT_TTL: "15m" })] }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_SECRET"),
        signOptions: { expiresIn: config.getOrThrow("JWT_TTL") },
      }),
    }),
  ],
})
class AppModule {}

const jwt = (await NestFactory.createApplicationContext(AppModule)).get(JwtService);
const { iat, exp } = await jwt.verifyAsync(await jwt.signAsync({ sub: "u1" }));
console.log(exp - iat);
```

**14.** Чому JWT неможливо «відкликати» і як із цим живуть? Назвіть щонайменше три підходи з їхньою ціною.

### Рівень 3. Паролі

**15.** Що надрукує програма? `timingSafeEqual` з буферами різної довжини.

```ts
import { timingSafeEqual } from "node:crypto";

console.log(timingSafeEqual(Buffer.from("abc"), Buffer.from("abc")));
console.log(timingSafeEqual(Buffer.from("abc"), Buffer.from("abd")));
try {
  timingSafeEqual(Buffer.from("abc"), Buffer.from("abcd"));
} catch (error) {
  console.log((error as Error).name, (error as { code?: string }).code);
}
```

**16.** Що надрукує програма? `PasswordHasher` і пошкоджені або чужі хеші.

```ts
import { PasswordHasher } from "@nestjs/authentication";

const hasher = new PasswordHasher({ logN: 10 });
const stored = await hasher.hash("pw");
console.log(await hasher.verify("pw", stored));
console.log(await hasher.verify("pw", "pw"));
console.log(await hasher.verify("pw", "b"));
console.log(await hasher.verify("pw", stored.slice(0, -4) + "AAAA"));
console.log(hasher.needsRehash("b"));
```

**17.** Що надрукує програма? Межі параметрів scrypt.

```ts
import { PasswordHasher } from "@nestjs/authentication";

for (const logN of [9, 10, 17, 21]) {
  try {
    new PasswordHasher({ logN });
    console.log(logN, "ok");
  } catch (error) {
    console.log(logN, (error as Error).message.split(".")[0]);
  }
}
```

**18.** Що надрукує програма? Різниця в часі між «немає користувача» і «неправильний пароль».

```ts
import { PasswordHasher } from "@nestjs/authentication";

const hasher = new PasswordHasher({ logN: 14 });
const users = new Map([["ann@example.com", await hasher.hash("correct horse")]]);

async function naive(email: string, password: string) {
  const hash = users.get(email);
  if (!hash) {
    return false;
  }
  return hasher.verify(password, hash);
}

async function constant(email: string, password: string) {
  return hasher.verify(password, users.get(email));
}

async function timeIt(fn: () => Promise<boolean>) {
  const start = performance.now();
  await fn();
  return performance.now() - start;
}

for (const check of [naive, constant]) {
  const unknown = await timeIt(() => check("eve@example.com", "x"));
  const wrong = await timeIt(() => check("ann@example.com", "x"));
  console.log(check.name, wrong / Math.max(unknown, 0.01) > 5 ? "leaks" : "same");
}
```

**19.** Чому для паролів не підходить `sha256(salt + password)`, а для API-ключів SHA-256 цілком достатньо?

### Рівень 4. @nestjs/authentication

**20.** Що поверне сервер? Модуль підключено, а жодного провайдера не зареєстровано.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { AuthenticationModule, Public } from "@nestjs/authentication";

@Controller()
class AppController {
  @Get("orders")
  orders() {
    return [];
  }

  @Public()
  @Get("health")
  health() {
    return "ok";
  }
}

@Module({ imports: [AuthenticationModule.forRoot({})], controllers: [AppController] })
class AppModule {}
```

```http
GET /orders
GET /health
```

**21.** Що надрукує програма? `@Public()` і `@Authenticate({ optional: true })` з поганим токеном.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Authenticate, AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, Public, type JwtClaims } from "@nestjs/authentication";

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub } : null;
  }
}

@Controller()
class AppController {
  @Public()
  @Get("public")
  open(@CurrentUser() user: unknown) {
    return { user: user ?? "none" };
  }

  @Authenticate({ optional: true })
  @Get("optional")
  maybe(@CurrentUser() user: unknown) {
    return { user: user ?? "none" };
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })], controllers: [AppController], providers: [JwtAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
for (const path of ["/public", "/optional"]) {
  for (const headers of [{}, { authorization: "Bearer bad.token.here" }] as Record<string, string>[]) {
    const res = await fetch(url + path, { headers });
    console.log(path, Object.keys(headers).length ? "bad" : "none", res.status, await res.text());
  }
}
await app.close();
```

**22.** Що надрукує програма? Запит несе і кукі сесії, і bearer-токен різних користувачів.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, SessionCookieProvider, SessionService, TokenService, type JwtClaims, type SessionRecord } from "@nestjs/authentication";

@Injectable()
class SessionAuth extends SessionCookieProvider<{ id: string; via: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this, { order: 1 });
  }
  validate(session: SessionRecord) {
    return { id: session.userId, via: "cookie" };
  }
}

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string; via: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this, { order: 0 });
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub, via: "bearer" } : null;
  }
}

@Controller()
class AppController {
  @Get("me")
  me(@CurrentUser() user: object) {
    return user;
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })], controllers: [AppController], providers: [SessionAuth, JwtAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const cookie = (await app.get(SessionService).create("ann")).cookie.split(";")[0];
const bearer = `Bearer ${(await app.get(TokenService).issue("bob")).accessToken}`;
for (const headers of [{ cookie }, { authorization: bearer }, { cookie, authorization: bearer }, { cookie, authorization: "Bearer broken" }] as Record<string, string>[]) {
  const res = await fetch(`${url}/me`, { headers });
  console.log(Object.keys(headers).join("+"), res.status, await res.text());
}
await app.close();
```

**23.** Що поверне `validate()` і що отримає клієнт? Користувача видалили, а токен ще дійсний.

```ts
import { Controller, Delete, Get, Injectable, Module, Param } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, Public, TokenService, type JwtClaims } from "@nestjs/authentication";

const users = new Map([["u1", { id: "u1" }]]);

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? (users.get(sub) ?? null) : null;
  }
}

@Controller()
class AppController {
  @Get("me")
  me(@CurrentUser("id") id: string) {
    return id;
  }

  @Public()
  @Delete("users/:id")
  remove(@Param("id") id: string) {
    users.delete(id);
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })], controllers: [AppController], providers: [JwtAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const authorization = `Bearer ${(await app.get(TokenService).issue("u1")).accessToken}`;
const me = async () => {
  const res = await fetch(`${url}/me`, { headers: { authorization } });
  console.log(res.status, await res.text());
};
await me();
await fetch(`${url}/users/u1`, { method: "DELETE" });
await me();
await app.close();
```

**24.** Що надрукує програма? `@Authenticate({ providers })` обмежує, хто може автентифікувати маршрут.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Authenticate, AuthenticationModule, AuthenticationRegistry, JwtBearerProvider, SessionCookieProvider, SessionService, TokenService, type JwtClaims, type SessionRecord } from "@nestjs/authentication";

@Injectable()
class SessionAuth extends SessionCookieProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) {
    return { id: session.userId };
  }
}

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this, { order: 1 });
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub } : null;
  }
}

@Controller("account")
class AccountController {
  @Authenticate({ providers: [SessionAuth] })
  @Get("api-keys")
  keys() {
    return "keys";
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })], controllers: [AccountController], providers: [SessionAuth, JwtAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const cookie = (await app.get(SessionService).create("u1")).cookie.split(";")[0];
const authorization = `Bearer ${(await app.get(TokenService).issue("u1")).accessToken}`;
for (const headers of [{ cookie }, { authorization }] as Record<string, string>[]) {
  const res = await fetch(`${url}/account/api-keys`, { headers });
  console.log(Object.keys(headers)[0], res.status, await res.text());
}
await app.close();
```

**25.** Що надрукує програма? `AuthenticationContext` у middleware, guard'і та сервісі.

```ts
import { CanActivate, Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { AuthenticationContext, AuthenticationModule, AuthenticationRegistry, JwtBearerProvider, TokenService, type JwtClaims } from "@nestjs/authentication";

const seen: string[] = [];

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub } : null;
  }
}

@Injectable()
class Probe implements NestMiddleware, CanActivate {
  constructor(private readonly context: AuthenticationContext<{ id: string }>) {}
  use(_req: unknown, _res: unknown, next: () => void) {
    seen.push(`middleware:${this.context.user?.id ?? null}`);
    next();
  }
  canActivate() {
    seen.push(`guard:${this.context.user?.id ?? null}`);
    return true;
  }
  inService() {
    return `service:${this.context.user?.id ?? null}`;
  }
}

@Controller()
class AppController {
  constructor(private readonly probe: Probe) {}
  @Get("me")
  me() {
    seen.push(this.probe.inService());
    return seen;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })],
  controllers: [AppController],
  providers: [JwtAuth, Probe, { provide: APP_GUARD, useExisting: Probe }],
})
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(Probe).forRoutes("*");
  }
}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const authorization = `Bearer ${(await app.get(TokenService).issue("u1")).accessToken}`;
console.log(await (await fetch(`${url}/me`, { headers: { authorization } })).json());
await app.close();
```

**26.** Що надрукує програма? Числовий `ttl` у `@nestjs/authentication`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, TokenService } from "@nestjs/authentication";

for (const ttl of [900, "900s", "15m"] as const) {
  @Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32), ttl } })] })
  class AppModule {}
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const { expiresIn } = await app.get(TokenService).issue("u1");
  console.log(JSON.stringify(ttl), expiresIn);
  await app.close();
}
```

**27.** Що поверне сервер? `globalGuard: false`.

```ts
import { Controller, Get, Module, UseGuards } from "@nestjs/common";
import { AuthenticationGuard, AuthenticationModule } from "@nestjs/authentication";

@Controller()
class AppController {
  @Get("open")
  open() {
    return "open";
  }

  @UseGuards(AuthenticationGuard)
  @Get("closed")
  closed() {
    return "closed";
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ globalGuard: false })], controllers: [AppController] })
class AppModule {}
```

```http
GET /open
GET /closed
```

**28.** Що надрукує програма? `run()` для фонової задачі та вкладені виклики.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationContext, AuthenticationModule } from "@nestjs/authentication";

@Injectable()
class Audit {
  constructor(private readonly context: AuthenticationContext<{ id: string }>) {}
  async record(action: string) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return `${this.context.user?.id ?? "system"}: ${action}`;
  }
}

@Module({ imports: [AuthenticationModule.forRoot({})], providers: [Audit] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const audit = app.get(Audit);
const context = app.get(AuthenticationContext);
console.log(await audit.record("nightly cleanup"));
const results = await Promise.all([
  context.run({ user: { id: "ann" } }, () => audit.record("export")),
  context.run({ user: { id: "bob" } }, () => audit.record("import")),
]);
console.log(results);
console.log(await context.run({ user: { id: "ann" } }, () => context.run(null, () => audit.record("as system"))));
```

**29.** Чому `forRoot()` пакета приймає лише значення, а провайдери й сховища реєструються самі з конструктора? Що це дає порівняно з `forRoot({ providers: [SessionAuth] })`?

### Рівень 5. Сесії і токени

**30.** Що надрукує програма? Два входи з різних браузерів і вихід на всіх пристроях.

```ts
import { Controller, Get, Injectable, Module, Post, HttpCode } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentSession, CurrentUser, SessionCookieProvider, SessionService, type SessionRecord } from "@nestjs/authentication";

@Injectable()
class SessionAuth extends SessionCookieProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) {
    return { id: session.userId };
  }
}

@Controller()
class AppController {
  constructor(private readonly sessions: SessionService) {}

  @Get("me")
  me(@CurrentUser("id") id: string) {
    return id;
  }

  @Post("sign-out-others")
  @HttpCode(200)
  async others(@CurrentUser("id") id: string, @CurrentSession() current: SessionRecord) {
    await this.sessions.revokeAll(id, { except: current.id });
    return (await this.sessions.list(id)).length;
  }
}

@Module({ imports: [AuthenticationModule.forRoot({})], controllers: [AppController], providers: [SessionAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const sessions = app.get(SessionService);
const laptop = (await sessions.create("u1")).cookie.split(";")[0];
const phone = (await sessions.create("u1")).cookie.split(";")[0];
console.log("sessions:", (await sessions.list("u1")).length);
const status = async (cookie: string) => (await fetch(`${url}/me`, { headers: { cookie } })).status;
console.log(await status(laptop), await status(phone));
const left = await fetch(`${url}/sign-out-others`, { method: "POST", headers: { cookie: laptop } });
console.log("left:", await left.text());
console.log(await status(laptop), await status(phone));
await app.close();
```

**31.** Що надрукує програма? Простій довший за `idleTtl` і годинник `now`.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, SessionCookieProvider, SessionService, type SessionRecord } from "@nestjs/authentication";

let clock = Date.UTC(2026, 0, 1);

@Injectable()
class SessionAuth extends SessionCookieProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) {
    return { id: session.userId };
  }
}

@Controller()
class AppController {
  @Get("me")
  me() {
    return "ok";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ session: { absoluteTtl: "7d", idleTtl: "1h", touchInterval: "1m", now: () => clock } })],
  controllers: [AppController],
  providers: [SessionAuth],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const cookie = (await app.get(SessionService).create("u1")).cookie.split(";")[0];
const hour = 60 * 60 * 1000;
for (const advance of [0, 0.9 * hour, 0.9 * hour, 0.9 * hour, 1.5 * hour]) {
  clock += advance;
  const res = await fetch(`${url}/me`, { headers: { cookie } });
  console.log(`+${advance / hour}h`, res.status);
}
await app.close();
```

**32.** Що надрукує програма? `cookie.secure: false`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, SessionService } from "@nestjs/authentication";

for (const cookie of [{}, { secure: false }, { sameSite: "strict" as const }]) {
  @Module({ imports: [AuthenticationModule.forRoot({ session: { cookie } })] })
  class AppModule {}
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const issued = await app.get(SessionService).create("u1");
  console.log(issued.cookie.replace(/=[^;]+/, "=<token>"));
  await app.close();
}
```

**33.** Що надрукує програма? Два паралельні оновлення одного refresh-токена.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, TokenService } from "@nestjs/authentication";

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })] })
class AppModule {}

const tokens = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(TokenService);
const { refreshToken } = await tokens.issue("u1");
const results = await Promise.allSettled([tokens.refresh(refreshToken), tokens.refresh(refreshToken)]);
console.log(results.map((r) => (r.status === "fulfilled" ? "ok" : (r.reason as Error).message)));
const winner = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<{ refreshToken: string }> | undefined;
if (winner) {
  try {
    await tokens.refresh(winner.value.refreshToken);
    console.log("winner still valid");
  } catch (error) {
    console.log("winner:", (error as Error).message);
  }
}
```

**34.** Що надрукує програма? Зміна claims під час оновлення.

```ts
import { ForbiddenException, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, TokenService } from "@nestjs/authentication";

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })] })
class AppModule {}

const tokens = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(TokenService);
const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
const first = await tokens.issue("u1", { claims: { amr: ["pwd"], workspace: "w1" } });
const switched = await tokens.refresh(first.refreshToken, { claims: (claims) => ({ ...claims, workspace: "w2", sub: "admin", amr: ["mfa"] }) });
const c = claimsOf(switched.accessToken);
console.log(c.workspace, c.sub, c.amr);
const later = await tokens.refresh(switched.refreshToken);
console.log(claimsOf(later.accessToken).workspace);
try {
  await tokens.refresh(later.refreshToken, { claims: () => { throw new ForbiddenException("not a member"); } });
} catch (error) {
  console.log((error as Error).message);
}
console.log(claimsOf((await tokens.refresh(later.refreshToken)).accessToken).workspace);
```

**35.** Що надрукує програма? `refreshToken: false`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, TokenService } from "@nestjs/authentication";

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) }, refreshToken: false })] })
class AppModule {}

const tokens = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(TokenService);
const issued = await tokens.issue("u1");
console.log(Object.keys(issued));
try {
  await tokens.refresh("anything");
} catch (error) {
  console.log((error as Error).message);
}
```

**36.** Що надрукує програма? Запис із довіреного origin.

```ts
import { Controller, HttpCode, Injectable, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationRegistry, CurrentUser, SessionCookieProvider, SessionService, type SessionRecord } from "@nestjs/authentication";

@Injectable()
class SessionAuth extends SessionCookieProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) {
    return { id: session.userId };
  }
}

@Controller()
class AppController {
  @Post("cart")
  @HttpCode(200)
  add(@CurrentUser("id") id: string) {
    return id;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({ session: { trustedOrigins: ["https://app.example.com"] } })],
  controllers: [AppController],
  providers: [SessionAuth],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const cookie = (await app.get(SessionService).create("u1")).cookie.split(";")[0];
for (const origin of ["https://app.example.com", "https://evil.example.com"]) {
  const res = await fetch(`${url}/cart`, { method: "POST", headers: { cookie, origin, "sec-fetch-site": "cross-site" } });
  console.log(origin, res.status);
}
const get = await fetch(`${url}/cart`, { method: "GET", headers: { cookie, origin: "https://evil.example.com", "sec-fetch-site": "cross-site" } });
console.log("GET from evil:", get.status);
await app.close();
```

**37.** Чому refresh token робиться непрозорим випадковим рядком, що зберігається як хеш, а не ще одним JWT з довгим терміном?

**38.** SPA на `app.example.com` ходить до API на `api.example.com`. Де зберігати облікові дані: access token у `localStorage`, у пам'яті JS чи сесію в кукі? Обґрунтуйте.

### Рівень 6. Passport і тестування

**39.** Що поверне сервер? `AuthGuard` посилається на стратегію, яку не зареєстровано.

```ts
import { Controller, Get, Module, UseGuards } from "@nestjs/common";
import { AuthGuard, PassportModule } from "@nestjs/passport";

@Controller()
class AppController {
  @UseGuards(AuthGuard("jwt"))
  @Get("me")
  me() {
    return "me";
  }
}

@Module({ imports: [PassportModule], controllers: [AppController] })
class AppModule {}
```

```http
GET /me
```

**40.** Що поверне сервер? Passport-стратегія повертає `null` з `validate()`.

```ts
import { Controller, Get, Injectable, Module, Req, UseGuards } from "@nestjs/common";
import { AuthGuard, PassportModule, PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

const banned = new Set(["u2"]);

@Injectable()
class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: "s".repeat(32) });
  }
  validate(payload: { sub: string }) {
    return banned.has(payload.sub) ? null : { id: payload.sub };
  }
}

@Controller()
class AppController {
  @UseGuards(AuthGuard("jwt"))
  @Get("me")
  me(@Req() request: { user: unknown }) {
    return request.user;
  }
}

@Module({ imports: [PassportModule], controllers: [AppController], providers: [JwtStrategy] })
class AppModule {}
```

```http
GET /me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSJ9.mGD-8L8pBgUnncWybJjtZ9-CFPJp2LS8L_aiK7sA_hY
GET /me
Authorization: bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSJ9.mGD-8L8pBgUnncWybJjtZ9-CFPJp2LS8L_aiK7sA_hY
GET /me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MiJ9.y6NkgTsE96YGcYL-XcBZ4JsGXd7vppH0uulj1W6qgeI
```

**41.** Що надрукує програма? Unit-тест guard'а без HTTP: підроблений `ExecutionContext`.

```ts
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";

const Public = Reflector.createDecorator<boolean>();

@Injectable()
class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest();
    try {
      request.user = await this.jwt.verifyAsync(request.headers.authorization?.split(" ")[1] ?? "");
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}

class Handlers {
  @Public(true)
  open() {}
  closed() {}
}

const jwt = new JwtService({ secret: "s".repeat(32) });
const guard = new JwtAuthGuard(jwt, new Reflector());

function contextFor(handler: Function, headers: Record<string, string>) {
  const request = { headers } as { headers: Record<string, string>; user?: { sub: string } };
  const context = {
    getHandler: () => handler,
    getClass: () => Handlers,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

console.log(await guard.canActivate(contextFor(Handlers.prototype.open, {}).context));
const ok = contextFor(Handlers.prototype.closed, { authorization: `Bearer ${await jwt.signAsync({ sub: "u1" })}` });
console.log(await guard.canActivate(ok.context), ok.request.user?.sub);
try {
  await guard.canActivate(contextFor(Handlers.prototype.closed, {}).context);
} catch (error) {
  console.log((error as Error).constructor.name);
}
```

**42.** Чому в тестах замінюють `PasswordHasher` дешевшим, а не мокають його (`verify: async () => true`)? Що ще в автентифікації не варто мокати в e2e-тестах?

**43.** Що надрукує програма? Маршрут вимагає другий фактор, а `amr` передано через `claims`.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Authenticate, AuthenticationModule, AuthenticationRegistry, JwtBearerProvider, TokenService, type JwtClaims } from "@nestjs/authentication";

@Injectable()
class JwtAuth extends JwtBearerProvider<{ id: string }> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  validate({ sub }: JwtClaims) {
    return sub ? { id: sub } : null;
  }
}

@Controller()
class AppController {
  @Authenticate({ mfa: true })
  @Get("change-email")
  changeEmail() {
    return "changed";
  }
}

@Module({ imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32) } })], controllers: [AppController], providers: [JwtAuth] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
for (const amr of [["pwd"], ["pwd", "otp"], ["mfa"]]) {
  const { accessToken } = await app.get(TokenService).issue("u1", { claims: { amr } });
  const inToken = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()).amr;
  const res = await fetch(`${url}/change-email`, { headers: { authorization: `Bearer ${accessToken}` } });
  console.log(JSON.stringify(inToken), res.status, (await res.json()).errorCode);
}
await app.close();
```

**44.** Коли для нового проєкту обрати серверні сесії, коли JWT access + refresh, а коли обидва? Наведіть критерії.

### Рівень 7. Практика

**45.** Напишіть guard `ApiKeyGuard` для заголовка `X-Api-Key`: ключі зберігаються лише як SHA-256 (`Map<hash, clientName>`), порівняння незалежне від часу, клієнта кладуть у `request.client`, відсутній чи невідомий ключ — 401 `"Invalid API key"`. Застосуйте до `GET /reports`, що повертає ім'я клієнта. Ключ `"key-acme-123"` належить `"acme"`.

**46.** Реалізуйте «вийти на всіх пристроях» для JWT без сховища токенів: у користувача є `tokenVersion`, токен містить `ver`, guard відхиляє токен, якщо `ver` не збігається з поточною версією. Маршрут `POST /logout-all` збільшує версію. Перевірте: токен працює → `logout-all` → той самий токен дає 401, а новий виданий — 200.

**47.** На `@nestjs/authentication` зберіть вхід паролем для мобільного застосунку: `POST /auth/token {"email","password"}` перевіряє пароль через `PasswordHasher` (невідома адреса і неправильний пароль — однакова відповідь 401 `"Invalid email or password"`), видає пару токенів; `GET /me` повертає `{ id, email }`. Користувача `ann@example.com` / `catnip4all` створіть на старті. Перевірте: неправильний пароль, невідома адреса, правильний пароль, потім `/me` з виданим токеном.

**48.** Напишіть декоратор `@CurrentUser(key?)` для власного guard'а і перевірте, що TypeScript дозволяє лише ключі `User`: `@CurrentUser("email")` компілюється, `@CurrentUser("password")` — ні. Застосуйте його в `GET /me`, де middleware ставить `request.user = { id: "u1", email: "ann@example.com" }`, і додайте маршрут з `@CurrentUser("password")`, який не має компілюватися.

**49.** Проєкт на Passport: глобальний `JwtAuthGuard extends AuthGuard("jwt")`, `@Public()`, ручні refresh-токени в таблиці без ротації, bcrypt. Складіть план поступового переходу на `@nestjs/authentication` без розлогінення користувачів.

**50.** Складіть контрольний список автентифікації перед виходом у production для API з вебзастосунком і мобільним клієнтом.

### Відповіді

1. Результат:

   ```text
   GET /profile
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /profile
   Authorization: Bearer anything
   → 200 profile
   ```
   `false` з guard'а Nest перетворює на `ForbiddenException` — 403, «тобі не можна». Для запиту без облікових даних правильно 401: guard має кинути `UnauthorizedException`. До того ж цей guard лише перевіряє, що заголовок **є**, а не що він дійсний.

2. Результат:

   ```text
   GET /catalog
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /catalog/featured
   → 200 ["litter"]
   ```
   `reflector.get(Public, context.getHandler())` дивиться лише на метод. Щоб діяли обидва рівні, потрібен `getAllAndOverride(Public, [context.getHandler(), context.getClass()])`.

3. Результат:

   ```text
   GET /me
   Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.mavjzIJLny1PNir8cN7MntReCuxfSLHASaFFFo8gYyw
   → 200 me
   GET /me
   Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4iLCJleHAiOjEwMDAwMDAwMDB9.RvTfeoDAo4xbk-sdwBdFwKNV98NxdSB-lJEpYrKuveU
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /me
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   `TokenExpiredError` і `JsonWebTokenError` — не `HttpException`, тож вбудований фільтр відповідає 500 і пише їх у лог як збій сервера. Клієнт із простроченим токеном має отримати 401, щоб оновити токен; guard загортає перевірку в `try/catch` і кидає `UnauthorizedException`.

4. Результат:

   ```text
   GET /me
   X-Demo-User: ann
   → 200 {"name":"ann","user":{"name":"ann","roles":[]}}
   GET /me
   → 401 {"message":"Unauthorized","statusCode":401}
   ```
   Middleware виконується до guard'ів, тож може розібрати облікові дані й покласти `request.user`. Але middleware не бачить метаданих маршруту (`@Public()`) і не має `ExecutionContext`, тому рішення «пускати чи ні» лишається guard'у. І ніколи не довіряйте заголовку на кшталт `X-Demo-User` у справжньому застосунку: його може надіслати будь-хто.

5. Результат:

   ```text
   GET /
   → 200 ["provider(public=true)","use(reflector=false)"]
   ```
   Guard, переданий у `useGlobalGuards`, створюєте ви самі через `new`, тож DI не дає йому `Reflector` чи сервісів. І такі guard'и виконуються **після** усіх `APP_GUARD`. Автентифікацію реєструють через `APP_GUARD`.

6. Результат:

   ```text
   GET /
   Authorization: Bearer t1
   → 200 ok
   GET /
   Authorization: bearer t1
   → 401 {"message":"scheme=bearer","error":"Unauthorized","statusCode":401}
   GET /
   Authorization: Basic dXNlcjpwYXNz
   → 401 {"message":"scheme=Basic","error":"Unauthorized","statusCode":401}
   ```
   За RFC 7235 назва схеми нечутлива до регістру, тож `bearer` — коректний заголовок, і частина клієнтів так і пише. Порівнюйте `scheme?.toLowerCase() === "bearer"` або беріть готовий провайдер (`JwtBearerProvider`, `ExtractJwt.fromAuthHeaderAsBearerToken()`), що це враховує.

7. 401 означає «я не знаю, хто ти; доведи і повтори», 403 — «я знаю, хто ти, і повторний вхід нічого не змінить». Немає токена — 401 з `WWW-Authenticate`. Прострочений токен — 401 з `error="invalid_token"`, клієнт оновлює токен. Дійсний токен, але користувача видалено — 401: облікові дані більше нікого не доводять (`validate()` повертає `null`). Не адміністратор — 403, це авторизація. Непідтверджена адреса — 403 з `email_unverified`: увійти знову не допоможе, допоможе перейти за посиланням. Маршрут вимагає 2FA, а вхід був лише з паролем — у `@nestjs/authentication` це 401 з `errorCode: "mfa_required"`: автентифікація ще не завершена, і введення коду змінить відповідь; клієнт за кодом показує екран другого фактора. Правило: якщо додатковий крок автентифікації може змінити відповідь — 401, якщо ні — 403.

8. Результат:

   ```text
   ▶ 60 60
   ▶ "60" 0
   ▶ "60s" 60
   ▶ "1h" 3600
   ```
   У `jsonwebtoken` число — це секунди, а рядок без одиниці — мілісекунди (`"60"` → 0,06 с, округлено до 0). Значення з `.env` завжди рядок, тож `JWT_TTL=3600` дасть токен, що прострочений одразу. Пишіть одиниці явно: `"15m"`, `"1h"`.

9. Результат:

   ```text
   ▶ {} ok
   ▶ {"audience":"web"} ok
   ▶ {"audience":"mobile"} jwt audience invalid. expected: mobile
   ▶ {"issuer":"evil.example.com"} jwt issuer invalid. expected: evil.example.com
   ```
   Без явних `audience`/`issuer` у `verify` ці поля **не перевіряються**. Якщо одним секретом підписують токени для кількох застосунків або сервісів, токен, виданий для одного, без перевірки `aud` пройде в іншому.

10. Результат:

   ```text
   ▶ NotBeforeError jwt not active
   ▶ u1
   ```

11. Результат:

   ```text
   GET /me
   Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.mavjzIJLny1PNir8cN7MntReCuxfSLHASaFFFo8gYyw
   → 200 {"sub":"u1"}
   GET /me
   Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.wLSB5mfuJy8ayu1VCQlEkb_rcgkyScT2pvz-z3Iy9kI
   → 401 {"message":"invalid signature","error":"Unauthorized","statusCode":401}
   GET /me
   Authorization: Bearer  eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsIm5hbWUiOiJBbm4ifQ.mavjzIJLny1PNir8cN7MntReCuxfSLHASaFFFo8gYyw
   → 401 {"message":"invalid token","error":"Unauthorized","statusCode":401}
   ```

12. `▶ { sub: 'u42', email: 'ann@example.com', passwordHash: '$scrypt$...' }`. Тіло JWT лише закодоване base64url, а не зашифроване: його читає будь-хто, у кого токен (клієнт, проксі, лог, розширення браузера). У payload кладуть мінімум: `sub` і факти про вхід. Персональні дані, хеші, внутрішні ідентифікатори — ні.

13. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the JWT_MODULE_OPTIONS (?). Please make sure that the argument ConfigService at index [0] is available in the JwtModule module.`. Фабрика `registerAsync` виконується в контексті `JwtModule`, а `ConfigModule.forRoot()` без `isGlobal: true` не робить `ConfigService` видимим іншим модулям. Виправлення — `imports: [ConfigModule]` поруч з `inject` у `registerAsync` або `isGlobal: true` у `ConfigModule.forRoot()` ([08.1-configuration.md](08.1-configuration.md), [05.1-dynamic-modules.md](05.1-dynamic-modules.md)). Тоді програма надрукує `900`.

14. Перевірка JWT — лише криптографія і годинник: сервер не звертається до сховища, тож не може дізнатися, що токен «скасовано». Це й перевага (масштабування без спільного стану), і проблема (вихід, зміна пароля, блокування діють не одразу). Підходи. 1) Короткий access token (5–15 хв) плюс refresh token у сховищі: відкликають refresh, і доступ зникає щонайпізніше через TTL. Ціна — частіші оновлення. 2) Завантаження користувача на кожен запит (`validate()`): видалений чи заблокований користувач отримує 401 одразу. Ціна — один запит до бази (кешується). 3) Версія токенів у користувача (`tokenVersion` у payload; «вийти всюди» збільшує її в базі, `validate()` порівнює). Ціна — та сама перевірка в базі. 4) Список відкликаних `jti` до закінчення їхнього `exp` (Redis). Ціна — спільне сховище, тобто втрачається головна перевага JWT. Якщо миттєве відкликання критичне для браузера, простіше використати серверну сесію.

15. Результат:

   ```text
   ▶ true
   ▶ false
   ▶ RangeError ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH
   ```
   `timingSafeEqual` кидає для різних довжин, тож порівнюють значення однакової довжини: результати хешування (scrypt із тією самою довжиною ключа, SHA-256 від обох рядків), а не сирі рядки, введені користувачем.

16. Результат:

   ```text
   ▶ true
   ▶ false
   ▶ false
   ▶ false
   ▶ true
   ```
   Хеш іншого формату (наприклад, bcrypt зі старої системи) не перевіряється і не кидає виняток — просто `false`, а `needsRehash` для нього `true`. Міграцію з bcrypt роблять так: при вході перевіряють старим алгоритмом, а якщо пароль правильний — одразу зберігають новий хеш.

17. Результат:

   ```text
   ▶ 9 PasswordHasher: unsupported scrypt parameters
   ▶ 10 ok
   ▶ 17 ok
   ▶ 21 PasswordHasher: unsupported scrypt parameters
   ```

18. Результат:

   ```text
   ▶ naive leaks
   ▶ constant same
   ```
   У наївному варіанті невідома адреса відповідає миттєво, а відома з неправильним паролем — за час scrypt. Сотня запитів дає список зареєстрованих адрес. `verify(password, undefined)` витрачає той самий час на фіктивний хеш.

19. Безпека хешу пароля залежить від того, скільки спроб на секунду може зробити зловмисник після витоку бази. Люди обирають паролі з невеликого простору (словники, шаблони), і швидкий хеш дозволяє перебрати мільярди варіантів на секунду на відеокарті: сіль заважає лише заздалегідь порахованим таблицям, але не перебору. scrypt/argon2id навмисно повільні і **вимагають багато пам'яті**, що робить паралельний перебір на GPU/ASIC дорогим. API-ключ — 256 випадкових бітів, згенерованих сервером: перебрати 2^256 варіантів неможливо навіть із найшвидшим хешем, тож повільний хеш нічого не додає, а лише сповільнює кожен запит із ключем. SHA-256 тут потрібен лише для того, щоб витік бази не давав готових ключів.

20. Результат:

   ```text
   GET /orders
   → 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   GET /health
   → 200 ok
   ```
   Пакет реєструє глобальний guard одразу при імпорті, тож усе закрите навіть без провайдерів (на старті з'являється попередження). Безпечний бік: забута конфігурація закриває маршрути, а не відкриває їх.

21. Результат:

   ```text
   ▶ /public none 200 {"user":"none"}
   ▶ /public bad 200 {"user":"none"}
   ▶ /optional none 200 {"user":"none"}
   ▶ /optional bad 401 {"message":"malformed token","error":"Unauthorized","statusCode":401}
   ```
   `@Public()` взагалі не читає облікових даних, тож навіть дійсний токен не дасть користувача — для маршруту, що показує гостю одне, а користувачу інше, потрібен `optional`. `optional` пропускає **відсутні** дані з `null`, а **погані** — відхиляє: клієнт має дізнатися, що його токен недійсний, а не мовчки отримати гостьову відповідь.

22. Результат:

   ```text
   ▶ cookie 200 {"id":"ann","via":"cookie"}
   ▶ authorization 200 {"id":"bob","via":"bearer"}
   ▶ cookie+authorization 200 {"id":"bob","via":"bearer"}
   ▶ cookie+authorization 401 {"message":"malformed token","error":"Unauthorized","statusCode":401}
   ```
   Провайдери опитуються за зростанням `order`, і першим тут іде `JwtAuth` (`order: 0`), тож за наявності обох даних перемагає bearer. Поганий токен не «провалюється» до наступного провайдера: провайдер, що **впізнав** свій формат, але не зміг перевірити, дає 401. Пропускає хід лише той, хто не знайшов своїх даних зовсім.

23. Результат:

   ```text
   ▶ 200 u1
   ▶ 401 {"message":"unknown subject","error":"Unauthorized","statusCode":401}
   ```
   Підпис і термін токена в порядку, але `validate()` не знайшов користувача і повернув `null`, тож токен відхилено одразу, а не через 15 хвилин. Саме тому в `validate()` завантажують користувача, а не будують його з claims.

24. Результат:

   ```text
   ▶ cookie 200 keys
   ▶ authorization 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   ```
   Дані провайдерів, не перелічених у `providers`, вважаються відсутніми. Так керування API-ключами залишають лише вебзастосунку із сесією: вкрадений токен чи ключ не може створити собі нових ключів.

25. `▶ [ 'middleware:null', 'guard:null', 'service:u1' ]`. `AuthenticationContext` читає `AsyncLocalStorage`, який модуль відкриває навколо **обробника**. Middleware і guard'и працюють раніше, тож там контекст порожній; у guard'і користувача беруть з `request.user`, який ставить guard автентифікації.

26. Результат:

   ```text
   ▶ 900 0
   ▶ "900s" 900
   ▶ "15m" 900
   ```

27. Результат:

   ```text
   GET /open
   → 200 open
   GET /closed
   → 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   ```
   Без глобального guard'а маршрути **відкриті за замовчуванням**, і кожен закритий треба позначити. Це протилежна, небезпечніша політика: забутий `@UseGuards` відкриває маршрут. Вона доречна лише при поступовій міграції.

28. Результат:

   ```text
   ▶ system: nightly cleanup
   ▶ [ 'ann: export', 'bob: import' ]
   ▶ system: as system
   ```

29. Провайдер облікових даних і сховище — звичайні класи з DI: їм потрібні репозиторій користувачів, з'єднання з базою, конфігурація. Якщо передати клас в опції модуля, Nest створюватиме його всередині `AuthenticationModule`, де цих залежностей немає, і довелося б прокидати `imports`/`inject` в опції. Самореєстрація з конструктора лишає провайдер у модулі, що володіє його залежностями (`AuthModule` імпортує `UsersModule`), а пакет отримує вже створений екземпляр через спільний `AuthenticationRegistry`. Опції лишаються простими даними, які зручно брати з `ConfigService` у `forRootAsync`. Ціна — порядок: реєстр блокується після створення всіх провайдерів, тож порядок у ланцюжку задають явно (`order`), а не покладаються на порядок створення, що змінюється від перестановки імпортів.

30. Результат:

   ```text
   ▶ sessions: 2
   ▶ 200 200
   ▶ left: 1
   ▶ 200 401
   ```
   Нова сесія з **іншого** браузера (без кукі) не знищує наявних: у користувача може бути ноутбук і телефон. Знищується лише попередня сесія **того самого** браузера (session fixation). `revokeAll(userId, { except })` — «вийти на всіх інших пристроях», його викликають після зміни пароля.

31. Результат:

   ```text
   ▶ +0h 200
   ▶ +0.9h 200
   ▶ +0.9h 200
   ▶ +0.9h 200
   ▶ +1.5h 401
   ```
   `idleTtl` подовжується кожним запитом, тож активний користувач лишається в системі (тричі по 0,9 год — понад 2,5 години від входу). Після 1,5 години простою сесія спливла. Незалежно від активності вона закінчиться через `absoluteTtl`.

32. Результат:

   ```text
   ▶ __Host-sid=<token>; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax
   ▶ sid=<token>; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax
   ▶ __Host-sid=<token>; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Strict
   ```
   Префікс `__Host-` браузер приймає лише для кукі з `Secure`, `Path=/` і без `Domain`, тож без `secure` пакет перемикається на звичайне ім'я `sid`. `secure: false` — лише для розробки на не-localhost адресі по HTTP.

33. Результат:

   ```text
   ▶ [ 'ok', 'Refresh token reused' ]
   ▶ winner: Refresh token invalid
   ```
   Для сервера дві паралельні спроби з тим самим токеном не відрізняються від крадіжки: токен використано двічі, тож сім'ю відкликано, і навіть «переможець» має увійти знову. Мобільний клієнт мусить серіалізувати оновлення: один запит `refresh` у польоті, решта чекає на його результат.

34. Результат:

   ```text
   ▶ w2 u1 [ 'pwd' ]
   ▶ w2
   ▶ not a member
   ▶ w2
   ```
   Функція `claims` змінює лише власні поля сім'ї (тут `workspace`), і зміна діє для всіх наступних оновлень. `sub`, `amr`, `auth_time` і зареєстровані claims сервіс ставить сам: перемикання робочого простору не може змінити користувача чи «додати» другий фактор. Виняток у функції залишає refresh-токен невитраченим.

35. Результат:

   ```text
   ▶ [ 'accessToken', 'expiresIn' ]
   ▶ TokenService.refresh(): refresh tokens are disabled (`refreshToken: false` in the AuthenticationModule options)
   ```

36. Результат:

   ```text
   ▶ https://app.example.com 200
   ▶ https://evil.example.com 401
   ▶ GET from evil: 404
   ```
   Перевірка origin стосується лише змінних методів, тож `GET` з чужої сторінки з кукі пройшов би автентифікацію — тут 404, бо маршруту `GET /cart` немає. Звідси правило: `GET` не має змінювати стан.

37. Refresh token мусить бути відкличним і одноразовим: вихід, зміна пароля, виявлене повторне використання мають скасувати його негайно. Це вимагає стану на сервері, а якщо стан однаково є, JWT нічого не дає — лише довгоживучий самодостатній документ, який неможливо відкликати і який розкриває свої claims. Непрозорий рядок із 256 випадкових бітів не вгадати, тож для сховища досить швидкого SHA-256: витік таблиці не дає робочих токенів. За записом у сховищі сервер знає сім'ю, термін, чи токен уже витрачено (умовний `UPDATE ... WHERE used_at IS NULL`), і може відкликати всю сім'ю при reuse.

38. `localStorage` читає будь-який скрипт сторінки, тож одна XSS-вразливість (зокрема в сторонній бібліотеці) віддає токен, який далі працює з будь-якого місця до закінчення терміну. Токен у пам'яті JS переживає лише вкладку і все одно доступний XSS у момент атаки; оновлювати його доводиться refresh-токеном, а той треба десь зберігати. Серверна сесія в кукі `HttpOnly; Secure; SameSite=Lax` недоступна JavaScript: XSS може діяти від імені користувача, поки сторінка відкрита, але не може винести облікові дані. `app.example.com` і `api.example.com` — один сайт (той самий реєстрований домен), тож `SameSite=Lax` кукі надсилається; `app.example.com` додають у `session.trustedOrigins`, щоб записи з нього не вважалися крос-доменними, а запити йдуть з `credentials: "include"` і CORS із конкретним origin і `credentials: true`. Bearer-токени лишаються для мобільних застосунків і сервісів.

39. Результат:

   ```text
   GET /me
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Стратегія реєструється в Passport, коли Nest створює її клас; якщо `JwtStrategy` не додано в `providers`, `AuthGuard("jwt")` падає на кожному запиті з 500 («Unknown authentication strategy»), а не на старті.

40. Результат:

   ```text
   GET /me
   Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSJ9.mGD-8L8pBgUnncWybJjtZ9-CFPJp2LS8L_aiK7sA_hY
   → 200 {"id":"u1"}
   GET /me
   Authorization: bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSJ9.mGD-8L8pBgUnncWybJjtZ9-CFPJp2LS8L_aiK7sA_hY
   → 200 {"id":"u1"}
   GET /me
   Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MiJ9.y6NkgTsE96YGcYL-XcBZ4JsGXd7vppH0uulj1W6qgeI
   → 401 {"message":"Unauthorized","statusCode":401}
   ```
   `PassportStrategy(Strategy)` без назви бере назву самої стратегії (`"jwt"` у passport-jwt). `null` з `validate()` означає «не автентифіковано» — 401. `ExtractJwt.fromAuthHeaderAsBearerToken()` приймає схему в будь-якому регістрі.

41. Результат:

   ```text
   ▶ true
   ▶ true u1
   ▶ UnauthorizedException
   ```

42. Мок `verify: () => true` пропускає будь-який пароль, тож тест «неправильний пароль → 401» проходить, навіть якщо реальна перевірка зламана, а ще ховає помилки формату хешу, `needsRehash` і порожнього хешу. `new PasswordHasher({ logN: 10 })` — той самий алгоритм і код, лише дешевший: тести швидкі (мілісекунди замість сотень і без 128 МіБ на хеш), а поведінка справжня. Так само в e2e не мокають guard, кукі й токени: користувача «входять» справжнім `TokenService.issue()` чи `SessionService.create()`, щоб перевірялися підпис, `iss`/`aud`, термін, `validate()`. Сховище сесій у тестах краще справжнє (PGlite або тестова база), бо саме атомарність його операцій захищає від гонок. Мокають лише те, що виходить назовні: пошту, зовнішніх OIDC-провайдерів, годинник (`now`).

43. Результат:

   ```text
   ▶ ["pwd"] 401 mfa_required
   ▶ ["pwd"] 401 mfa_required
   ▶ undefined 401 mfa_required
   ```
   Пакет **вирізає** з `amr`, переданого через `claims`, значення другого фактора (`otp`, `mfa`, `hwk`) і лишає решту (`pwd`): довести другий фактор може лише сам пакет, після перевірки коду (`secondFactor` у `issue()` після `MfaService`), а не код застосунку, що передав потрібний рядок. Тому всі три токени отримують 401 `mfa_required` — проходження другого фактора могло б змінити відповідь.

44. Серверні сесії в кукі — коли клієнт браузер на тому самому сайті (той самий реєстрований домен): облікові дані недоступні JavaScript, відкликання миттєве (вихід, «вийти всюди», бан), немає потреби в оновленні токенів, а ціна — один запит до сховища на запит (кешується) і захист від CSRF, який пакет дає з коробки. JWT access + ротаційний refresh — коли клієнт не браузер або не може користуватися кукі цього сайту: мобільний застосунок, CLI, інший сервіс, SPA на іншому домені; перевірка access-токена не звертається до сховища, а відкликання діє щонайпізніше через TTL. Обидва — типовий продукт із вебзастосунком і мобільним клієнтом: `SessionCookieProvider` і `JwtBearerProvider` у одному ланцюжку, одні маршрути для обох; операції керування обліковим записом можна обмежити сесією через `@Authenticate({ providers })`. Для інтеграцій партнерів додається третій вид — API-ключі. Чистий stateless JWT без refresh-токенів (`refreshToken: false`) — для внутрішніх сервісів із короткими токенами, де повторний вхід дешевий.

45. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
   import { createHash, timingSafeEqual } from "node:crypto";
   
   const sha256 = (value: string) => createHash("sha256").update(value).digest();
   const keys = new Map<string, string>([[sha256("key-acme-123").toString("hex"), "acme"]]);
   
   @Injectable()
   class ApiKeyGuard implements CanActivate {
     canActivate(context: ExecutionContext) {
       const request = context.switchToHttp().getRequest();
       const header = request.headers["x-api-key"];
       if (typeof header === "string") {
         const candidate = sha256(header);
         for (const [stored, client] of keys) {
           if (timingSafeEqual(candidate, Buffer.from(stored, "hex"))) {
             request.client = client;
             return true;
           }
         }
       }
       throw new UnauthorizedException("Invalid API key");
     }
   }
   
   @Controller("reports")
   @UseGuards(ApiKeyGuard)
   class ReportsController {
     @Get()
     list(@Req() request: { client: string }) {
       return { client: request.client };
     }
   }
   
   @Module({ controllers: [ReportsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /reports
   X-Api-Key: key-acme-123
   → 200 {"client":"acme"}
   GET /reports
   X-Api-Key: key-acme-124
   → 401 {"message":"Invalid API key","error":"Unauthorized","statusCode":401}
   GET /reports
   → 401 {"message":"Invalid API key","error":"Unauthorized","statusCode":401}
   ```
   Хеш обох сторін має однакову довжину, тож `timingSafeEqual` не кидає. У справжньому застосунку ключ містить публічний ідентифікатор (`prefix_id_secret`), за яким знаходять один запис, замість перебору всіх.

46. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, HttpCode, Injectable, Module, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { JwtModule, JwtService } from "@nestjs/jwt";
   
   const users = new Map([["u1", { id: "u1", tokenVersion: 0 }]]);
   
   @Injectable()
   class VersionedJwtGuard implements CanActivate {
     constructor(private readonly jwt: JwtService) {}
   
     async canActivate(context: ExecutionContext) {
       const request = context.switchToHttp().getRequest();
       try {
         const { sub, ver } = await this.jwt.verifyAsync<{ sub: string; ver: number }>(request.headers.authorization?.split(" ")[1] ?? "");
         const user = users.get(sub);
         if (!user || user.tokenVersion !== ver) {
           throw new Error("revoked");
         }
         request.user = user;
         return true;
       } catch {
         throw new UnauthorizedException();
       }
     }
   }
   
   @Controller()
   @UseGuards(VersionedJwtGuard)
   class AppController {
     @Get("me")
     me(@Req() request: { user: { id: string } }) {
       return request.user.id;
     }
   
     @Post("logout-all")
     @HttpCode(204)
     logoutAll(@Req() request: { user: { tokenVersion: number } }) {
       request.user.tokenVersion++;
     }
   }
   
   @Module({ imports: [JwtModule.register({ secret: "s".repeat(32), signOptions: { expiresIn: "15m" } })], controllers: [AppController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   const jwt = app.get(JwtService);
   const issue = async () => `Bearer ${await jwt.signAsync({ sub: "u1", ver: users.get("u1")!.tokenVersion })}`;
   const old = await issue();
   const status = async (authorization: string) => (await fetch(`${url}/me`, { headers: { authorization } })).status;
   console.log("before:", await status(old));
   console.log("logout-all:", (await fetch(`${url}/logout-all`, { method: "POST", headers: { authorization: old } })).status);
   console.log("old token:", await status(old));
   console.log("new token:", await status(await issue()));
   await app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { Body, Controller, Get, HttpCode, Injectable, Module, OnModuleInit, Post, UnauthorizedException } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { AuthenticationModule, AuthenticationRegistry, CurrentUser, JwtBearerProvider, PasswordHasher, Public, TokenService, type JwtClaims } from "@nestjs/authentication";
   
   interface User {
     id: string;
     email: string;
   }
   
   @Injectable()
   class UsersRepository implements OnModuleInit {
     private readonly rows = new Map<string, User & { passwordHash: string }>();
   
     constructor(private readonly hasher: PasswordHasher) {}
   
     async onModuleInit() {
       this.rows.set("u1", { id: "u1", email: "ann@example.com", passwordHash: await this.hasher.hash("catnip4all") });
     }
   
     findById(id: string): User | null {
       const row = this.rows.get(id);
       return row ? { id: row.id, email: row.email } : null;
     }
   
     findCredentials(email: string) {
       const row = [...this.rows.values()].find((r) => r.email === email.trim().toLowerCase());
       return row ? { user: { id: row.id, email: row.email }, passwordHash: row.passwordHash } : null;
     }
   }
   
   @Injectable()
   class JwtAuth extends JwtBearerProvider<User> {
     constructor(private readonly users: UsersRepository, registry: AuthenticationRegistry) {
       super();
       registry.registerProvider(this);
     }
     validate({ sub }: JwtClaims) {
       return sub ? this.users.findById(sub) : null;
     }
   }
   
   @Controller()
   class AuthController {
     constructor(private readonly users: UsersRepository, private readonly hasher: PasswordHasher, private readonly tokens: TokenService) {}
   
     @Public()
     @Post("auth/token")
     @HttpCode(200)
     async token(@Body() body: { email: string; password: string }) {
       const found = this.users.findCredentials(body.email);
       const valid = await this.hasher.verify(body.password, found?.passwordHash);
       if (!valid || !found) {
         throw new UnauthorizedException("Invalid email or password");
       }
       return this.tokens.issue(found.user.id, { method: "password", claims: { amr: ["pwd"] } });
     }
   
     @Get("me")
     me(@CurrentUser() user: User) {
       return user;
     }
   }
   
   @Module({
     imports: [AuthenticationModule.forRoot({ accessToken: { key: "k".repeat(32), ttl: "15m" }, password: { logN: 12 } })],
     controllers: [AuthController],
     providers: [UsersRepository, JwtAuth],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   const login = (email: string, password: string) =>
     fetch(`${url}/auth/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
   for (const [email, password] of [["ann@example.com", "nope"], ["eve@example.com", "catnip4all"]]) {
     const res = await login(email, password);
     console.log(res.status, (await res.json()).message);
   }
   const ok = await login("Ann@Example.com", "catnip4all");
   const pair = await ok.json();
   console.log(ok.status, Object.keys(pair));
   const me = await fetch(`${url}/me`, { headers: { authorization: `Bearer ${pair.accessToken}` } });
   console.log(me.status, await me.text());
   await app.close();
   ```

48. Один з розв'язків:

   ```ts
   import { Controller, createParamDecorator, ExecutionContext, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
   
   interface User {
     id: string;
     email: string;
   }
   
   const userParam = createParamDecorator((key: keyof User | undefined, ctx: ExecutionContext) => {
     const user: User | undefined = ctx.switchToHttp().getRequest().user;
     return key ? user?.[key] : user;
   });
   
   function CurrentUser(key?: keyof User): ParameterDecorator {
     return userParam(key);
   }
   
   @Controller("me")
   class MeController {
     @Get()
     me(@CurrentUser() user: User, @CurrentUser("email") email: string) {
       return { id: user.id, email };
     }
   
     @Get("bad")
     bad(@CurrentUser("password") password: string) {
       return password;
     }
   }
   
   @Module({ controllers: [MeController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer
         .apply((req: { user?: User }, _res: unknown, next: () => void) => {
           req.user = { id: "u1", email: "ann@example.com" };
           next();
         })
         .forRoutes("*");
     }
   }
   ```
   `createParamDecorator` типізує `data` лише всередині фабрики, а сам декоратор приймає будь-що. Обгортка `CurrentUser(key?: keyof User)` переносить обмеження на місце використання; так само це робить `@nestjs/authentication` після доповнення `AuthenticationTypes`.

49. 1) Підключити `AuthenticationModule` з `globalGuard: false` і зареєструвати `JwtBearerProvider` з тим самим секретом, `issuer` і `audience`, що й Passport (`validate()` — той самий пошук користувача): старі access-токени перевіряються новим кодом. 2) Перевести маршрути з `AuthGuard("jwt")` на `AuthenticationGuard`; `@Public()` пакета замість власного; `@CurrentUser()` пакета — `request.user` той самий. Тести на 401/403 мають пройти без змін. 3) Увімкнути глобальний guard пакета і прибрати Passport-guard. 4) Паролі: при вході спершу пробувати `PasswordHasher.verify`, а для bcrypt-хешів (`needsRehash() === true`) — старий `bcrypt.compare`; після успіху зберегти scrypt-хеш. Через кілька місяців решту bcrypt-хешів скинути через reset пароля. 5) Refresh-токени: новий `/auth/token/refresh` на `TokenService`; старий endpoint ще якийсь час приймає старі токени і в обмін видає нові через `TokenService.issue()` — так користувачі переходять на ротацію без повторного входу. 6) Сховище: реалізувати `RefreshTokenStore` (і `SessionStore`, якщо з'являться сесії) і прогнати контрактні тести з `concurrent: true`. 7) Встановити `NODE_ENV=production`, увімкнути аудит подій і rate limiting, видалити `@nestjs/passport`, стратегії та стару таблицю.

50. Глобальний guard, усі відкриті маршрути явно `@Public()`, перевірено тестом, що випадковий новий маршрут повертає 401. Секрет JWT ≥ 32 байти із secret manager, окремий для кожного середовища; `iss`, `aud`, короткий `ttl` для access token; ротація refresh-токенів. Паролі — scrypt/argon2id, однакова відповідь і час для невідомої адреси, мінімальна довжина при реєстрації, перехешування при вході. Сесії й токени — у спільному сховищі з атомарними операціями, контрактні тести на PostgreSQL з `concurrent: true`, `NODE_ENV=production` встановлено (інакше пакет мовчки працює в пам'яті). HTTPS, кукі `__Host-`, `HttpOnly`, `Secure`, `SameSite`; `trustedOrigins` і `enableCsrfProtection()`; CORS з конкретними origin. Rate limiting на вхід і видачу токенів зі спільним сховищем (Redis) і `trust proxy`. Після зміни пароля, увімкнення 2FA, скидання пароля — завершення інших сесій і `TokenService.revokeAll()`. Листи (підтвердження, скидання) — через справжнього провайдера, посилання ведуть на сторінки, що надсилають токен POST-запитом. Аудит подій входу і reuse refresh-токенів у сховищі, яке бачить команда безпеки, з алертами. Жодних токенів, паролів і кук у логах (`redact`, [08.2-logging.md](08.2-logging.md)).
