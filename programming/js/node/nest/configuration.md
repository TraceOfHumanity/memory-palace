# NestJS: конфігурація (`@nestjs/config`)

Один і той самий код запускається локально, у тестах, на staging і в production, і всюди йому потрібні різні адреси баз, ключі й прапорці. Правило [12-factor](https://12factor.net/config) каже тримати такі значення **в оточенні**, а не в коді. `@nestjs/config` дає для цього модуль: він читає `.env`, зливає його з `process.env`, перевіряє значення при запуску, групує їх у типізовані простори імен і віддає через DI. Ця нотатка розбирає, звідки береться кожне значення, у якому порядку все завантажується, як зробити конфігурацію типобезпечною і чому застосунок має падати при запуску, а не на першому запиті.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [modules.md](modules.md), [dynamic-modules.md](dynamic-modules.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [lifecycle-events.md](lifecycle-events.md), [testing.md](testing.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Блок «Файл `.env`» — вміст файлу поруч із застосунком; змінні оболонки, якщо вони потрібні, вказано в тексті перед прикладом.

---

## 1. Звідки береться значення

```bash
npm i @nestjs/config
```

Мінімальне підключення — `ConfigModule.forRoot()` у кореневому модулі. Він читає `.env` з поточної робочої директорії, зливає з `process.env` і реєструє `ConfigService`. Приклад нижче запущено як `SECRET=from-shell node main.js`:

Файл `.env`:

```dotenv
PORT=4000
DB_HOST=localhost
FEATURE_X=true
SECRET=from-file
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const config = app.get(ConfigService);

console.log(config.get("PORT"), typeof config.get("PORT"));
console.log(config.get("SECRET"));
console.log(config.get("FEATURE_X") === true, config.get("FEATURE_X") === "true");
console.log(config.get("MISSING"), config.get("MISSING", "fallback"));
console.log(process.env.DB_HOST);
```

```text
▶ 4000 string
▶ from-shell
▶ false true
▶ undefined fallback
▶ localhost
```

Що тут видно:

- **усе — рядки**. `.env` і `process.env` не мають типів, тож `"4000"` і `"true"` треба перетворювати (найкраще — у схемі валідації, розділ 3);
- **змінна оболонки перемагає файл**: `SECRET` з оточення не перезаписується `.env`. Це правильно для production: платформа задає справжні значення, а `.env` — лише локальні значення за замовчуванням;
- значення з `.env` **потрапляють у `process.env`**: їх бачить і код, що читає `process.env` напряму;
- `get(key, default)` повертає значення за замовчуванням лише для `undefined`.

### Кілька файлів і пріоритети

Файл `.env.local`:

```dotenv
X=local
```

Файл `.env`:

```dotenv
X=base
Y=base
```

Запуск: `Y=shell node main.js`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ envFilePath: [".env.local", ".env"] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("X"), config.get("Y"));
```

```text
▶ local shell
```

Порядок пріоритету за замовчуванням: **оболонка → перший файл у `envFilePath` → наступні файли**. Звичний набір: `envFilePath: [".env.${NODE_ENV}.local", ".env.${NODE_ENV}", ".env"]` — особисті налаштування розробника, налаштування середовища, спільні значення. Файлу, якого немає, модуль просто не читає — помилки не буде.

`override: true` перевертає правило: файл перемагає оболонку і перезаписує `process.env`:

Файл `.env`:

```dotenv
Y=file
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ override: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("Y"), process.env.Y);
```

```text
▶ file file
```

У production `override` майже завжди помилка: забутий у контейнері `.env` тихо перекриє секрети, задані платформою.

Інші опції джерел:

| Опція | Що робить |
|---|---|
| `envFilePath` | шлях або масив шляхів; за замовчуванням `<cwd>/.env` |
| `ignoreEnvFile: true` | не читати файлів, лише `process.env` (типово для production і для `node --env-file`) |
| `override: true` | файл перемагає оболонку |
| `parser` | власний парсер файлу замість `dotenv.parse` |
| `expandVariables` | підстановка `${VAR}` (розділ 6) |

Node.js з 20-ї версії сам уміє читати файл: `node --env-file=.env dist/main.js`. Тоді в `forRoot` ставлять `ignoreEnvFile: true`, а модуль лише валідує й роздає значення. Відмінності: при кількох `--env-file` перемагає **останній** файл (у `envFilePath` — перший), а парсер Node.js не повністю сумісний з dotenv (лапки, пробіли, `${VAR}`).

### `.env` не комітять

Справжні значення в репозиторій не потрапляють: `.env` додають у `.gitignore`, а поруч тримають `.env.example` з усіма ключами і безпечними значеннями. Схема валідації (розділ 3) — друга, виконувана документація того самого списку.

## 2. `ConfigService` і видимість модуля

`ConfigService` — звичайний провайдер. Щоб упровадити його в модулі-функціональності, модуль має імпортувати `ConfigModule`, або `forRoot` має бути глобальним:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Injectable()
class MailService {
  constructor(private readonly config: ConfigService) {}
}

@Module({ providers: [MailService] })
class MailModule {}

@Module({ imports: [ConfigModule.forRoot(), MailModule] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message.split("\n")[0]);
}
```

```text
▶ Nest can't resolve dependencies of the MailService (?). Please make sure that the argument ConfigService at index [0] is available in the MailModule module.
```

Два способи виправити:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Injectable()
class MailService {
  constructor(readonly config: ConfigService) {}
}

@Module({ imports: [ConfigModule], providers: [MailService] })
class MailModule {}

@Injectable()
class BillingService {
  constructor(readonly config: ConfigService) {}
}

@Module({ providers: [BillingService] })
class BillingModule {}

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, load: [() => ({ mail: { from: "noreply@example.com" } })] }), MailModule, BillingModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(MailService).config.get("mail.from"));
console.log(app.get(MailService).config === app.get(BillingService).config);
```

```text
▶ noreply@example.com
▶ true
```

- `imports: [ConfigModule]` (без `forRoot`) у модулі-функціональності дає **той самий** екземпляр сервісу з тими самими значеннями — `forRoot` викликають один раз у корені;
- `isGlobal: true` робить імпорт непотрібним. Для конфігурації це прийнятний виняток із правила «не зловживати `@Global`»: її потребує майже кожен модуль.

### `get`, `getOrThrow` і `main.ts`

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const config = app.get(ConfigService);
try {
  config.getOrThrow("DATABASE_URL");
} catch (error) {
  console.log((error as Error).name, (error as Error).message);
}
console.log(config.getOrThrow("DATABASE_URL", "postgres://localhost/dev"));
```

```text
▶ TypeError Configuration key "DATABASE_URL" does not exist
▶ postgres://localhost/dev
```

`getOrThrow` кидає `TypeError`, якщо значення `undefined`, і в типах прибирає `undefined`. Але він знаходить проблему лише в момент виклику — можливо, на першому запиті через годину після деплою. Перевіряти обов'язкові змінні треба при запуску (розділ 3), а `getOrThrow` лишити як страховку.

У `main.ts` сервіс дістають з контейнера застосунку:

```ts
const app = await NestFactory.create(AppModule);
const config = app.get(ConfigService);
await app.listen(config.get<number>("PORT", 3000));
```

## 3. Валідація при запуску

Застосунок з неправильною конфігурацією не повинен стартувати. Якщо `DATABASE_URL` відсутній, краще впасти при деплої з чітким повідомленням, ніж відповідати 500 на кожен запит. `forRoot` приймає `validationSchema` — будь-яку схему стандарту [Standard Schema](https://standardschema.dev/) (Zod, Valibot, ArkType, Joi 18+):

Файл `.env`:

```dotenv
PORT=abc
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.url(),
});

@Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message);
}
```

```text
▶ Config validation error: PORT: Invalid input: expected number, received NaN
▶ DATABASE_URL: Invalid input: expected string, received undefined
```

Повідомлення містить **усі** помилки, а не лише першу, — по рядку `ШЛЯХ: повідомлення`. Зі схемою, що пройшла, `ConfigService` віддає вже **перетворені** значення:

Файл `.env`:

```dotenv
PORT=3001
DATABASE_URL=postgres://user:pass@db:5432/app
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.url(),
});

@Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("PORT"), typeof config.get("PORT"));
console.log(typeof process.env.PORT, process.env.NODE_ENV);
console.log(typeof config.get("HOME"));
```

```text
▶ 3001 number
▶ string development
▶ string
```

- `PORT` з `ConfigService` — число, а в `process.env` — рядок: оточення вміє зберігати лише рядки. Ще одна причина не читати `process.env` напряму;
- значення за замовчуванням зі схеми (`NODE_ENV`) записуються і в `process.env`;
- змінні, яких немає в схемі (`HOME`, `PATH`), лишаються доступними і не викликають помилки.

### Власна функція `validate`

Замість схеми можна передати **синхронну або асинхронну** функцію: вона отримує сирий об'єкт і повертає перевірений. Класичний варіант — `class-validator`, знайомий з DTO ([pipes-and-validation.md](pipes-and-validation.md)):

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { plainToInstance } from "class-transformer";
import { IsInt, IsString, Max, Min, validateSync } from "class-validator";

class EnvironmentVariables {
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number;

  @IsString()
  JWT_SECRET: string;
}

function validate(config: Record<string, unknown>) {
  const env = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length) {
    throw new Error(errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(", ")}`).join("\n"));
  }
  return env;
}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validate })] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message);
}
```

```text
▶ PORT: PORT must not be greater than 65535, PORT must not be less than 1, PORT must be an integer number
▶ JWT_SECRET: JWT_SECRET must be a string
```

`enableImplicitConversion` перетворює рядки на числа за типами властивостей, `skipMissingProperties: false` вимагає, щоб відсутні значення теж перевірялися.

### Що валідується, а що ні

Схема і `validate` перевіряють лише **змінні оточення**. Об'єкти з `load` і `registerAs` (розділ 4) не перевіряються — валідацію пишуть усередині фабрики. За замовчуванням перевіряються й змінні оболонки (`validatePredefined: true`); `validatePredefined: false` обмежує перевірку значеннями з файлів.

## 4. Конфігураційні фабрики і простори імен

Плоский список `DB_HOST`, `DB_PORT`, `JWT_SECRET`, `JWT_TTL` погано масштабується. `load` приймає фабрики, що повертають вкладені об'єкти; усередині фабрики `process.env` уже містить значення з `.env`:

Файл `.env`:

```dotenv
DB_HOST=db.local
DB_PORT=6543
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

const configuration = () => ({
  port: Number(process.env.PORT ?? 3000),
  database: {
    host: process.env.DB_HOST ?? "localhost",
    port: Number(process.env.DB_PORT ?? 5432),
  },
});

@Module({ imports: [ConfigModule.forRoot({ load: [configuration] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("database.host"), config.get("database.port"), typeof config.get("database.port"));
console.log(config.get("database"));
console.log(config.get("port"));
```

```text
▶ db.local 6543 number
▶ { host: 'db.local', port: 6543 }
▶ 3000
```

`get` проходить вкладеність через крапку і повертає як окремі значення, так і цілі гілки.

### `registerAs` і впровадження простору імен

`registerAs(namespace, factory)` робить те саме, але дає просторові імен власний DI-токен. Тоді сервіс отримує лише свою частину конфігурації, ще й із типом, виведеним з фабрики:

Файл `.env`:

```dotenv
DB_HOST=db.local
DB_PORT=6543
```

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService, ConfigType, registerAs } from "@nestjs/config";

const databaseConfig = registerAs("database", () => ({
  host: process.env.DB_HOST ?? "localhost",
  port: Number(process.env.DB_PORT ?? 5432),
}));

@Injectable()
class UsersRepository {
  constructor(
    @Inject(databaseConfig.KEY) private readonly db: ConfigType<typeof databaseConfig>,
    private readonly config: ConfigService,
  ) {}

  describe() {
    return `${this.db.host}:${this.db.port} / ${this.config.get("database.port")}`;
  }
}

@Module({ imports: [ConfigModule.forRoot({ load: [databaseConfig] })], providers: [UsersRepository] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(UsersRepository).describe());
console.log(String(databaseConfig.KEY));
```

```text
▶ db.local:6543 / 6543
▶ CONFIGURATION(database)
```

- `databaseConfig.KEY` — рядковий токен `CONFIGURATION(database)`;
- `ConfigType<typeof databaseConfig>` — тип, що повертає фабрика: `{ host: string; port: number }`. Помилка в назві поля ловиться компілятором, а не на production;
- той самий простір імен доступний і через `config.get("database.port")`.

Фабрика — природне місце для перетворення й перевірки: якщо значення неправильне, кинутий у фабриці виняток зупиняє запуск.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, registerAs } from "@nestjs/config";
import { z } from "zod";

const jwtConfig = registerAs("jwt", () =>
  z
    .object({
      secret: z.string().min(32),
      ttlSeconds: z.coerce.number().int().positive().default(900),
    })
    .parse({ secret: process.env.JWT_SECRET, ttlSeconds: process.env.JWT_TTL }),
);

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [jwtConfig] })] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).constructor.name, JSON.parse((error as Error).message)[0].path);
}
```

```text
▶ ZodError [ 'secret' ]
```

Фабрики можуть бути асинхронними: так підтягують конфігурацію із сервісу секретів чи віддаленого сховища. `ConfigService` стане доступним лише після того, як усі фабрики завершаться:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

const remoteConfig = async () => {
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { remote: { flag: "on" } };
};

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [remoteConfig] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("remote.flag"));
```

```text
▶ on
```

### Що перемагає: фабрика чи оточення

`get` спершу шукає у внутрішньому об'єкті (результати фабрик), потім у перевірених змінних і лише потім у `process.env`. Запуск: `PORT=9000 node main.js`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ PORT: 3000 })] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("PORT"), process.env.PORT);
```

```text
▶ 3000 9000
```

Ключ фабрики з тим самим ім'ям, що й змінна оточення, **затіняє** її. Тому фабрики повертають вкладені об'єкти з іменами в `camelCase` (`port`, `database.host`), а не дублюють `PORT`.

### `forFeature` і `asProvider`

Простір імен можна зареєструвати не в корені, а в модулі, якому він потрібен, — `ConfigModule.forFeature(databaseConfig)`. А `asProvider()` перетворює його на готові опції для `forRootAsync` іншого модуля:

Файл `.env`:

```dotenv
DB_HOST=db.local
DB_PORT=6543
```

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, registerAs } from "@nestjs/config";

type DatabaseOptions = { host: string; port: number };

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<DatabaseOptions>().setClassMethodName("forRoot").build();

@Injectable()
class DatabaseService {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: DatabaseOptions) {}
}

@Module({ providers: [DatabaseService], exports: [DatabaseService] })
class DatabaseModule extends ConfigurableModuleClass {}

const databaseConfig = registerAs("database", () => ({
  host: process.env.DB_HOST ?? "localhost",
  port: Number(process.env.DB_PORT ?? 5432),
}));

@Module({ imports: [ConfigModule.forRoot(), DatabaseModule.forRootAsync(databaseConfig.asProvider())] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(DatabaseService).options);
console.log(Object.keys(databaseConfig.asProvider()));
```

```text
▶ { host: 'db.local', port: 6543 }
▶ [ 'imports', 'useFactory', 'inject' ]
```

`asProvider()` повертає `{ imports: [ConfigModule.forFeature(databaseConfig)], useFactory: (c) => c, inject: [databaseConfig.KEY] }` — той самий шаблон, який інакше пишуть вручну для `TypeOrmModule.forRootAsync`, `JwtModule.registerAsync` тощо ([dynamic-modules.md](dynamic-modules.md)).

## 5. Типобезпечний доступ

`config.get("PORT")` без типів повертає `any`, а опечатка в ключі дає `undefined`. Є три рівні захисту.

**Перший — генерик `ConfigService<Env>` з `{ infer: true }`:**

```ts
import { ConfigService } from "@nestjs/config";

type Env = { PORT: number; DATABASE: { HOST: string } };

function setup(config: ConfigService<Env>) {
  const port: number = config.get("PORT", { infer: true });
}
```

```text
✗ рядок 6, TS2322: Type 'number | undefined' is not assignable to type 'number'.
```

З `strictNullChecks` результат `get` має тип `number | undefined`. Другий параметр генеріка `true` прибирає `undefined` — це твердження «усі значення перевірено при запуску»:

```ts
import { ConfigService } from "@nestjs/config";

type Env = { PORT: number; DATABASE: { HOST: string } };

function setup(config: ConfigService<Env, true>) {
  const port: number = config.get("PORT", { infer: true });
  const host: string = config.get("DATABASE.HOST", { infer: true });
  const url = config.get("URL", { infer: true });
}
```

```text
✗ рядок 8, TS2769: No overload matches this call.
```

Тип `Env` найзручніше виводити зі схеми: `type Env = z.infer<typeof envSchema>` — тоді схема і тип не розійдуться.

**Другий — простори імен з `ConfigType`** (розділ 4): кожен сервіс бачить лише свою частину з точними типами.

**Третій — власний сервіс конфігурації** з геттерами. Решта коду взагалі не знає про ключі:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  CORS_ORIGINS: z.string().default("").transform((s) => s.split(",").filter(Boolean)),
});

type Env = z.infer<typeof envSchema>;

@Injectable()
class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get port() {
    return this.config.get("PORT", { infer: true });
  }

  get isProduction() {
    return this.config.get("NODE_ENV", { infer: true }) === "production";
  }

  get corsOrigins() {
    return this.config.get("CORS_ORIGINS", { infer: true });
  }
}

@Module({
  imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validationSchema: envSchema })],
  providers: [AppConfig],
  exports: [AppConfig],
})
class AppConfigModule {}

const app = await NestFactory.createApplicationContext(AppConfigModule, { logger: false });
const appConfig = app.get(AppConfig);
console.log(appConfig.port, appConfig.isProduction, appConfig.corsOrigins);
```

```text
▶ 3000 false []
```

Запуск без змінних: схема підставила значення за замовчуванням, а `CORS_ORIGINS` перетворено на масив. У тестах достатньо підмінити `AppConfig`, не думаючи про ключі.

## 6. Додаткові можливості

### Підстановка змінних

Файл `.env`:

```dotenv
APP_URL=example.com
SUPPORT_EMAIL=support@${APP_URL}
API_URL=https://${APP_URL}/api
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ expandVariables: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("SUPPORT_EMAIL"));
console.log(config.get("API_URL"));
```

```text
▶ support@example.com
▶ https://example.com/api
```

Без `expandVariables: true` значення лишилися б буквальними `support@${APP_URL}`.

### `cache`, `skipProcessEnv`, `set` і `changes$`

Запуск: `Z=one node main.js`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, cache: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("Z"));
process.env.Z = "two";
console.log(config.get("Z"), process.env.Z);
config.set("Z", "three");
console.log(config.get("Z"), process.env.Z);
```

```text
▶ one
▶ one two
▶ three three
```

- `cache: true` запам'ятовує значення з `process.env` після першого читання: пізніші зміни `process.env` сервіс не побачить. Конфігурація має бути незмінною після запуску, тож це зазвичай саме те, що треба;
- `config.set(key, value)` змінює значення і в сервісі, і в `process.env`, а підписники `changes$` отримують подію:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ flags: { beta: false } })] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
config.changes$.subscribe((e) => console.log("change", e.path, e.oldValue, "→", e.newValue));
config.set("flags.beta", true);
console.log(config.get("flags.beta"));
```

```text
▶ change flags.beta false → true
▶ true
```

`set` у робочому коді — рідкість (і небезпечна: значення, прочитані раніше, не оновляться); частіше — у тестах.

`skipProcessEnv: true` змушує `get` ігнорувати `process.env`. Пастка: значення з `.env` **теж** живуть у `process.env`, тож без схеми валідації зникають і вони. Запуск: `SHELL_ONLY=s node main.js`.

Файл `.env`:

```dotenv
FILE_ONLY=f
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ skipProcessEnv: true, load: [() => ({ app: { name: "demo" } })] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("FILE_ONLY"), config.get("SHELL_ONLY"), config.get("app.name"));
```

```text
▶ undefined undefined demo
```

Зі схемою валідації `get` повертає змінні, що пройшли через неї; без схеми лишаються тільки фабрики.

## 7. Порядок завантаження

`ConfigModule.forRoot()` у v12 — **асинхронний**: повертає `Promise<DynamicModule>`, і Nest чекає на нього під час сканування модулів. Через це виникає тонка пастка з кодом, який читає `process.env` під час **оголошення** модулів:

Файл `.env`:

```dotenv
A=1
```

```ts
import { ConfigModule } from "@nestjs/config";

const configModule = ConfigModule.forRoot();
console.log(configModule instanceof Promise);
console.log("right after forRoot():", process.env.A);
```

```text
▶ true
▶ right after forRoot(): 1
```

Файл `.env`:

```dotenv
B=2
```

```ts
import { ConfigModule } from "@nestjs/config";
import { z } from "zod";

const configModule = ConfigModule.forRoot({ validationSchema: z.object({ B: z.string() }) });
console.log("right after forRoot():", process.env.B);
await configModule;
console.log("after await:", process.env.B);
```

```text
▶ right after forRoot(): undefined
▶ after await: 2
```

Без схеми файл читається синхронно, і наступний рядок уже бачить значення; зі схемою валідація асинхронна, і значення з'являються в `process.env` пізніше. Тому код на кшталт

```ts
@Module({
  imports: [
    ConfigModule.forRoot({ validationSchema }),
    SomeModule.forRoot({ url: process.env.SOME_URL }),
  ],
})
export class AppModule {}
```

може отримати `undefined` — залежно від опцій, які навіть не стосуються `SomeModule`. Правильні способи:

- **`forRootAsync` з `inject: [ConfigService]`** — значення читаються, коли конфігурацію вже завантажено і перевірено:

```ts
SomeModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({ url: config.getOrThrow<string>("SOME_URL") }),
});
```

- **`await ConfigModule.envVariablesLoaded`** — проміс, який виконується після завантаження: для рідкісних випадків, коли від змінної залежить, **який** модуль імпортувати;
- **`ConditionalModule`** — готова обгортка для такого вибору (далі);
- **`node --env-file`** — змінні є в `process.env` ще до виконання першого рядка коду.

### `ConditionalModule`

`ConditionalModule.registerWhen(Module, "ENV_NAME")` підключає модуль, **якщо змінна не дорівнює `false`** (без урахування регістру), тобто і тоді, коли її немає. Другим аргументом можна передати функцію `(env) => boolean`. Запуск: `USE_REDIS=FALSE node main.js`.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConditionalModule, ConfigModule } from "@nestjs/config";

@Injectable()
class RedisInit implements OnModuleInit {
  onModuleInit() {
    console.log("redis on");
  }
}

@Module({ providers: [RedisInit] })
class RedisModule {}

@Injectable()
class MetricsInit implements OnModuleInit {
  onModuleInit() {
    console.log("metrics on");
  }
}

@Module({ providers: [MetricsInit] })
class MetricsModule {}

@Module({
  imports: [
    ConfigModule.forRoot({ ignoreEnvFile: true }),
    ConditionalModule.registerWhen(RedisModule, "USE_REDIS"),
    ConditionalModule.registerWhen(MetricsModule, (env) => env.NODE_ENV !== "test"),
  ],
})
class AppModule {}

await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log("started");
```

```text
▶ metrics on
▶ started
```

`ConditionalModule` чекає на `ConfigModule.envVariablesLoaded`; якщо `ConfigModule.forRoot` у застосунку немає, через 5 секунд (опція `timeout`) запуск обривається з помилкою.

## 8. Конфігурація в тестах

Тести не мають залежати від `.env` розробника. Два прийоми: власний `forRoot` з фіксованими значеннями або підміна провайдера простору імен:

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ConfigModule, ConfigService, ConfigType, registerAs } from "@nestjs/config";

const paymentsConfig = registerAs("payments", () => ({
  apiKey: process.env.PAYMENTS_API_KEY ?? "",
  currency: process.env.PAYMENTS_CURRENCY ?? "USD",
}));

@Injectable()
class PaymentsService {
  constructor(
    @Inject(paymentsConfig.KEY) private readonly payments: ConfigType<typeof paymentsConfig>,
    private readonly config: ConfigService,
  ) {}

  info() {
    return `${this.payments.currency}, key=${this.payments.apiKey}, env=${this.config.get("NODE_ENV")}`;
  }
}

@Module({ imports: [ConfigModule.forFeature(paymentsConfig)], providers: [PaymentsService] })
class PaymentsModule {}

const first = await Test.createTestingModule({
  imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ NODE_ENV: "test" })] }), PaymentsModule],
})
  .overrideProvider(paymentsConfig.KEY)
  .useValue({ apiKey: "test-key", currency: "EUR" })
  .compile();

console.log(first.get(PaymentsService).info());
```

```text
▶ EUR, key=test-key, env=test
```

- `ignoreEnvFile: true` відрізає локальний `.env`;
- `overrideProvider(namespace.KEY)` підміняє цілий простір імен типізованим об'єктом;
- сервіси, що залежать від власного `AppConfig` (розділ 5), підміняють ще простіше: `overrideProvider(AppConfig).useValue({ port: 0, isProduction: false })`.

Детальніше про тестування — у [testing.md](testing.md).

## 9. Практики

- **Одне джерело правди.** Увесь код читає конфігурацію через `ConfigService` / простори імен / `AppConfig`, ніхто не звертається до `process.env` напряму (виняток — `main.ts` до створення застосунку). Так значення перевірені, типізовані й підмінні в тестах.
- **Fail fast.** Усі обов'язкові змінні — у схемі; застосунок без них не стартує. `getOrThrow` — страховка, а не основний механізм.
- **Конфігурація незмінна після запуску.** `cache: true`, без `set` у робочому коді. Те, що змінюється під час роботи (feature flags з адмінки), — це дані, а не конфігурація.
- **Секрети — з оточення платформи** (Kubernetes Secrets, менеджер секретів хмари), а не з файлів у образі. `.env` — для локальної розробки; `.env.example` — у репозиторії.
- **Не логувати конфігурацію цілком.** `console.log(config)` або помилка, що містить `DATABASE_URL` з паролем, потрапить у логи. Якщо треба показати конфігурацію при запуску — лише безпечні поля.
- **Групувати за функціональністю.** `registerAs("database")`, `registerAs("jwt")`, `registerAs("mail")`: модуль отримує лише своє, і зв'язність видно з `@Inject(x.KEY)`.

## Кілька способів зрозуміти

**1. Як шари прозорої плівки.** Знизу — значення за замовчуванням зі схеми, вище — останній файл з `envFilePath`, ще вище — перший, зверху — змінні оболонки. Видно верхнє непорожнє значення. `override: true` перекладає файли над оболонкою, а фабрики `load` — окремий аркуш, який лежить над усіма (ключ фабрики затіняє змінну з тим самим ім'ям).

**2. Як митний контроль.** Сирі рядки з оточення проходять кордон один раз — при запуску. Схема перевіряє документи, перетворює рядки на числа й масиви, відправляє назад усіх, хто без паспорта (з повним списком проблем). Усередині країни (у сервісах) значення вже перевірені й мають правильні типи, і ніхто не перевіряє їх повторно.

**3. Як залежність, а не глобальна змінна.** `process.env` — глобальний змінюваний об'єкт рядків. `ConfigService` і `@Inject(databaseConfig.KEY)` перетворюють конфігурацію на звичайну залежність: її видно в конструкторі, вона типізована, її можна підмінити в тесті так само, як репозиторій.

**4. Через час.** Є три моменти: оголошення модулів (виконання файлу — `process.env` може бути ще не заповнений), завантаження конфігурації (`forRoot` читає файли, валідує, виконує фабрики) і створення провайдерів (усе вже готове). Читати конфігурацію безпечно лише в третьому моменті — тому `forRootAsync` з `inject: [ConfigService]`, а не `process.env` в аргументах декоратора.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `config.get("FEATURE_X") === true` | завжди `false`: значення — рядок `"true"` | перетворення в схемі (`z.stringbool()`, `transform`) або порівняння з `"true"` |
| `process.env.X` в аргументах `SomeModule.forRoot(...)` | `undefined` залежно від опцій `ConfigModule` | `forRootAsync` з `inject: [ConfigService]` |
| обов'язкова змінна читається лише в обробнику | застосунок стартує і падає на першому запиті | схема валідації в `forRoot` |
| `override: true` у production | `.env` в образі перекриває секрети платформи | `override` лише локально або `ignoreEnvFile: true` у production |
| `ConfigService` у модулі без імпорту `ConfigModule` | `Nest can't resolve dependencies` | `imports: [ConfigModule]` або `isGlobal: true` |
| повторний `ConfigModule.forRoot()` у модулі-функціональності | зайве читання файлів, різні опції в різних місцях | `forRoot` один раз у корені, далі `ConfigModule` чи `forFeature` |
| фабрика `load` повертає `{ PORT: 3000 }` | затіняє змінну оточення `PORT` | вкладені ключі в `camelCase` |
| очікування, що схема перевірить `registerAs` | фабрики не валідуються | перевірка всередині фабрики |
| `skipProcessEnv: true` без схеми | зникають і змінні з `.env` | схема або фабрики для всього потрібного |
| `.env` у репозиторії | секрети в історії git | `.gitignore` + `.env.example` |
| логування `config` чи `process.env` | паролі в логах | логувати лише безпечні поля |

## Шпаргалка

```ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: [".env.local", ".env"],
  ignoreEnvFile: false,
  override: false,
  expandVariables: true,
  cache: true,
  validationSchema: envSchema,
  load: [databaseConfig, jwtConfig],
});

const databaseConfig = registerAs("database", () => ({ host: process.env.DB_HOST ?? "localhost" }));

constructor(@Inject(databaseConfig.KEY) db: ConfigType<typeof databaseConfig>) {}
constructor(config: ConfigService<Env, true>) {}

config.get("database.host");
config.get("PORT", 3000);
config.get("PORT", { infer: true });
config.getOrThrow("DATABASE_URL");

TypeOrmModule.forRootAsync(databaseConfig.asProvider());
SomeModule.forRootAsync({ inject: [ConfigService], useFactory: (c: ConfigService) => ({ url: c.getOrThrow("URL") }) });
ConditionalModule.registerWhen(RedisModule, "USE_REDIS");
await ConfigModule.envVariablesLoaded;
```

```text
пріоритет get(): фабрики load → перевірені схемою значення → process.env (оболонка → 1-й файл → 2-й файл) → default
```

## Задачі для закріплення

### Рівень 1. Джерела і пріоритети

**1.** Що надрукує програма?

Файл `.env`:

```dotenv
RETRIES=3
DEBUG=false
EMPTY=
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot()] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("RETRIES") + 1);
console.log(Boolean(config.get("DEBUG")));
console.log(JSON.stringify(config.get("EMPTY")), config.get("EMPTY", "default"));
```

**2.** Що надрукує програма? Запуск: `MODE=shell node main.js`.

Файл `.env.development`:

```dotenv
MODE=development
LEVEL=debug
```

Файл `.env`:

```dotenv
MODE=base
LEVEL=info
NAME=app
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ envFilePath: [".env.development", ".env"] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("MODE"), config.get("LEVEL"), config.get("NAME"));
```

**3.** Що надрукує програма? Файли в іншому порядку.

Файл `.env.development`:

```dotenv
LEVEL=debug
```

Файл `.env`:

```dotenv
LEVEL=info
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ envFilePath: [".env", ".env.development"] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("LEVEL"));
```

**4.** Що надрукує програма? Файлу `.env` немає.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ envFilePath: [".env.local", ".env"] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log("started", config.get("ANYTHING", "default"));
```

**5.** Що надрукує програма? `ignoreEnvFile` при наявному файлі.

Файл `.env`:

```dotenv
TOKEN=from-file
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("TOKEN"), process.env.TOKEN);
```

**6.** Що надрукує програма? Запуск: `API_KEY=real node main.js`.

Файл `.env`:

```dotenv
API_KEY=dev-key
TIMEOUT=5000
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ override: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("API_KEY"), config.get("TIMEOUT"));
```

**7.** Що надрукує програма? Підстановка змінних зі значенням за замовчуванням.

Файл `.env`:

```dotenv
HOST=api.local
BASE_URL=https://${HOST}:${PORT:-8080}
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ expandVariables: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("BASE_URL"));
```

**8.** Що надрукує програма? Підстановка без `expandVariables`.

Файл `.env`:

```dotenv
HOST=api.local
BASE_URL=https://${HOST}
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot()] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("BASE_URL"));
```

**9.** Що надрукує програма? Значення в лапках, коментарі й пробіли.

Файл `.env`:

```dotenv
GREETING="hello world"
SINGLE='a # not a comment'
PLAIN=value # comment
MULTI="line1\nline2"
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot()] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(JSON.stringify([config.get("GREETING"), config.get("SINGLE"), config.get("PLAIN"), config.get("MULTI")]));
```

**10.** Які файли конфігурації комітять у репозиторій, а які — ні, і як забезпечити, щоб новий розробник знав про всі потрібні змінні?

### Рівень 2. ConfigService і модулі

**11.** Що надрукує програма? Модуль-функціональність імпортує `ConfigModule` без `forRoot`.

Файл `.env`:

```dotenv
SMTP_HOST=smtp.local
```

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Injectable()
class MailService {
  constructor(readonly config: ConfigService) {}
}

@Module({ imports: [ConfigModule], providers: [MailService] })
class MailModule {}

@Module({ imports: [ConfigModule.forRoot({ load: [() => ({ mail: { from: "noreply@example.com" } })] }), MailModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const mail = app.get(MailService);
console.log(mail.config.get("SMTP_HOST"), mail.config.get("mail.from"));
```

**12.** Що надрукує програма? `ConfigModule.forRoot()` викликано у двох модулях з різними фабриками.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Injectable()
class ReportsService {
  constructor(readonly config: ConfigService) {}
}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ reports: { limit: 10 } })] })], providers: [ReportsService] })
class ReportsModule {}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ app: { name: "shop" } })] }), ReportsModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const root = app.get(ConfigService);
const reports = app.get(ReportsService).config;
console.log(root.get("reports.limit"), root.get("app.name"));
console.log(reports.get("reports.limit"), reports.get("app.name"));
console.log(root === reports);
```

**13.** Що надрукує програма? `get` з об'єктом-значенням і ланцюжок крапок.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({
  imports: [
    ConfigModule.forRoot({
      ignoreEnvFile: true,
      load: [() => ({ cache: { ttl: 60, stores: ["memory", "redis"], redis: { host: "r1" } } })],
    }),
  ],
})
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("cache.ttl"), config.get("cache.stores.1"), config.get("cache.redis.host"));
console.log(config.get("cache.redis.port", 6379), config.get("cache.missing.deep"));
```

**14.** Що надрукує програма? Дві фабрики повертають один і той самий ключ верхнього рівня.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

const base = () => ({ http: { port: 3000, host: "0.0.0.0" } });
const local = () => ({ http: { port: 4000 } });

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [base, local] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("http"));
```

**15.** Що надрукує програма? `getOrThrow` для значення `null` і порожнього рядка.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ a: null, b: "", c: 0 })] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
for (const key of ["a", "b", "c", "d"]) {
  try {
    console.log(key, JSON.stringify(config.getOrThrow(key)));
  } catch (error) {
    console.log(key, (error as Error).message);
  }
}
```

**16.** Що поверне сервер? Контролер читає конфігурацію.

Файл `.env`:

```dotenv
APP_NAME=shop
APP_VERSION=1.4.2
```

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Controller("health")
class HealthController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  check() {
    return { name: this.config.get("APP_NAME"), version: this.config.get("APP_VERSION"), commit: this.config.get("GIT_SHA", "unknown") };
  }
}

@Module({ imports: [ConfigModule.forRoot()], controllers: [HealthController] })
class AppModule {}
```

```http
GET /health
```

**17.** Що надрукує програма? Фабрика читає `process.env` під час виконання.

Файл `.env`:

```dotenv
REGION=eu
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService, registerAs } from "@nestjs/config";

const outer = process.env.REGION;

const storage = registerAs("storage", () => ({ region: process.env.REGION ?? "us", bucket: `files-${process.env.REGION ?? "us"}` }));

@Module({ imports: [ConfigModule.forRoot({ load: [storage] })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(outer, config.get("storage"));
```

**18.** Що надрукує програма? `cache: true` і зміна `process.env` до першого читання.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, cache: true })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
process.env.LEVEL = "debug";
console.log(config.get("LEVEL"));
process.env.LEVEL = "warn";
console.log(config.get("LEVEL"));
```

### Рівень 3. Валідація

**19.** Що надрукує програма?

Файл `.env`:

```dotenv
PORT=70000
LOG_LEVEL=verbose
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),
  LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
  JWT_SECRET: z.string().min(32),
});

@Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message);
}
```

**20.** Що надрукує програма? Булеві значення в схемі.

Файл `.env`:

```dotenv
A=true
B=false
C=0
D=yes
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  A: z.coerce.boolean(),
  B: z.coerce.boolean(),
  C: z.stringbool(),
  D: z.stringbool(),
});

@Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("A"), config.get("B"), config.get("C"), config.get("D"));
```

**21.** Що надрукує програма? Перетворення в схемі і `process.env`.

Файл `.env`:

```dotenv
ALLOWED_ORIGINS=https://a.com, https://b.com
TIMEOUT_MS=2500
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  ALLOWED_ORIGINS: z.string().transform((s) => s.split(",").map((x) => x.trim())),
  TIMEOUT_MS: z.coerce.number(),
});

@Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("ALLOWED_ORIGINS"), config.get("TIMEOUT_MS"));
console.log(JSON.stringify(process.env.ALLOWED_ORIGINS), JSON.stringify(process.env.TIMEOUT_MS));
```

**22.** Що надрукує програма? Змінна оболонки не проходить схему. Запуск: `PORT=abc node main.js`.

Файл `.env`:

```dotenv
PORT=3000
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { z } from "zod";

@Module({ imports: [ConfigModule.forRoot({ validationSchema: z.object({ PORT: z.coerce.number() }) })] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
  console.log("started");
} catch (error) {
  console.log((error as Error).message);
}
```

**23.** Що надрукує програма? Та сама ситуація з `validatePredefined: false`. Запуск: `PORT=abc node main.js`.

Файл `.env`:

```dotenv
PORT=3000
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

@Module({ imports: [ConfigModule.forRoot({ validatePredefined: false, validationSchema: z.object({ PORT: z.coerce.number() }) })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(JSON.stringify(config.get("PORT")));
```

**24.** Що надрукує програма? Функція `validate` повертає новий об'єкт.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";

function validate(raw: Record<string, unknown>) {
  const workers = Number(raw.WORKERS ?? 1);
  if (!Number.isInteger(workers) || workers < 1) {
    throw new Error("WORKERS must be a positive integer");
  }
  return { WORKERS: workers, MODE: workers > 1 ? "cluster" : "single" };
}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validate })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("WORKERS"), typeof config.get("WORKERS"), config.get("MODE"), process.env.MODE);
```

**25.** Що надрукує програма? Як падає справжній запуск з неправильною конфігурацією.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { z } from "zod";

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validationSchema: z.object({ DATABASE_URL: z.url() }) })] })
class AppModule {}

process.on("exit", (code) => console.log("exit code", code));
const app = await NestFactory.create(AppModule, { logger: ["error"] });
console.log("listening");
```

**26.** Що надрукує програма? Схема Valibot замість Zod.

Файл `.env`:

```dotenv
PORT=8080
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import * as v from "valibot";

const envSchema = v.object({
  PORT: v.pipe(v.string(), v.transform(Number), v.integer()),
  REGION: v.optional(v.picklist(["eu", "us"]), "eu"),
});

@Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("PORT"), typeof config.get("PORT"), config.get("REGION"));
```

**27.** Чому валідація конфігурації при запуску краща за `getOrThrow` у місці використання? Чи є сенс у `getOrThrow`, якщо є схема?

### Рівень 4. Простори імен і фабрики

**28.** Що надрукує програма? Два простори імен через `@Inject(KEY)`.

Файл `.env`:

```dotenv
JWT_SECRET=super-secret-value
JWT_TTL=600
MAIL_FROM=noreply@shop.dev
```

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigType, registerAs } from "@nestjs/config";

const jwtConfig = registerAs("jwt", () => ({ secret: process.env.JWT_SECRET ?? "", ttl: Number(process.env.JWT_TTL ?? 900) }));
const mailConfig = registerAs("mail", () => ({ from: process.env.MAIL_FROM ?? "noreply@localhost" }));

@Injectable()
class TokenService {
  constructor(@Inject(jwtConfig.KEY) private readonly jwt: ConfigType<typeof jwtConfig>) {}
  describe() {
    return `ttl=${this.jwt.ttl}, secret length=${this.jwt.secret.length}`;
  }
}

@Injectable()
class MailService {
  constructor(@Inject(mailConfig.KEY) private readonly mail: ConfigType<typeof mailConfig>) {}
  describe() {
    return `from=${this.mail.from}`;
  }
}

@Module({ imports: [ConfigModule.forRoot({ load: [jwtConfig, mailConfig] })], providers: [TokenService, MailService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(TokenService).describe());
console.log(app.get(MailService).describe());
```

**29.** Що станеться при компіляції? Неправильне поле простору імен.

```ts
import { Inject, Injectable } from "@nestjs/common";
import { ConfigType, registerAs } from "@nestjs/config";

const cacheConfig = registerAs("cache", () => ({ ttl: Number(process.env.CACHE_TTL ?? 60), host: process.env.REDIS_HOST ?? "localhost" }));

@Injectable()
class CacheService {
  constructor(@Inject(cacheConfig.KEY) private readonly cache: ConfigType<typeof cacheConfig>) {}

  url() {
    return `redis://${this.cache.host}:${this.cache.port}`;
  }
}
```

**30.** Що надрукує програма? Простір імен не завантажено через `load`.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigType, registerAs } from "@nestjs/config";

const s3Config = registerAs("s3", () => ({ bucket: "files" }));

@Injectable()
class FilesService {
  constructor(@Inject(s3Config.KEY) readonly s3: ConfigType<typeof s3Config>) {}
}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true })], providers: [FilesService] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message.split("\n")[0]);
}
```

**31.** Що надрукує програма? `forFeature` у модулі-функціональності.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService, ConfigType, registerAs } from "@nestjs/config";

const s3Config = registerAs("s3", () => ({ bucket: "files" }));

@Injectable()
class FilesService {
  constructor(@Inject(s3Config.KEY) readonly s3: ConfigType<typeof s3Config>) {}
}

@Module({ imports: [ConfigModule.forFeature(s3Config)], providers: [FilesService] })
class FilesModule {}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true }), FilesModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(FilesService).s3, app.get(ConfigService).get("s3.bucket"));
```

**32.** Що надрукує програма? Скільки разів викликається фабрика простору імен.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigType, registerAs } from "@nestjs/config";

let calls = 0;
const appConfig = registerAs("app", () => {
  calls++;
  return { name: "shop" };
});

@Injectable()
class A {
  constructor(@Inject(appConfig.KEY) readonly cfg: ConfigType<typeof appConfig>) {}
}

@Injectable()
class B {
  constructor(@Inject(appConfig.KEY) readonly cfg: ConfigType<typeof appConfig>) {}
}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [appConfig] })], providers: [A, B] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(calls, app.get(A).cfg === app.get(B).cfg);
```

**33.** Що надрукує програма? Зміна об'єкта простору імен.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService, ConfigType, registerAs } from "@nestjs/config";

const limitsConfig = registerAs("limits", () => ({ maxUpload: 10 }));

@Injectable()
class Uploader {
  constructor(@Inject(limitsConfig.KEY) readonly limits: ConfigType<typeof limitsConfig>) {}
}

@Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [limitsConfig] })], providers: [Uploader] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
app.get(Uploader).limits.maxUpload = 999;
console.log(app.get(ConfigService).get("limits.maxUpload"));
```

**34.** Що надрукує програма? `asProvider()` з `forRootAsync` власного модуля.

Файл `.env`:

```dotenv
CACHE_TTL=120
```

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, registerAs } from "@nestjs/config";

type CacheOptions = { ttl: number; namespace: string };

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<CacheOptions>().setClassMethodName("forRoot").build();

@Injectable()
class CacheService {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: CacheOptions) {}
}

@Module({ providers: [CacheService], exports: [CacheService] })
class CacheModule extends ConfigurableModuleClass {}

const cacheConfig = registerAs("cache", () => ({ ttl: Number(process.env.CACHE_TTL ?? 60), namespace: "shop" }));

@Module({ imports: [ConfigModule.forRoot(), CacheModule.forRootAsync(cacheConfig.asProvider())] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(CacheService).options);
```

**35.** Що надрукує програма? Фабрика з валідацією всередині.

Файл `.env`:

```dotenv
RATE_LIMIT=-5
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, registerAs } from "@nestjs/config";

const rateConfig = registerAs("rate", () => {
  const limit = Number(process.env.RATE_LIMIT ?? 100);
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new Error(`RATE_LIMIT must be a positive integer, got "${process.env.RATE_LIMIT}"`);
  }
  return { limit };
});

@Module({ imports: [ConfigModule.forRoot({ load: [rateConfig] })] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message);
}
```

**36.** Що надрукує програма? `forRootAsync` з `ConfigService` у `inject`.

Файл `.env`:

```dotenv
QUEUE_URL=amqp://queue.local
QUEUE_PREFETCH=20
```

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

type QueueOptions = { url: string; prefetch: number };

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<QueueOptions>().setClassMethodName("forRoot").build();

@Injectable()
class QueueClient {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: QueueOptions) {}
}

@Module({ providers: [QueueClient], exports: [QueueClient] })
class QueueModule extends ConfigurableModuleClass {}

const envSchema = z.object({ QUEUE_URL: z.string(), QUEUE_PREFETCH: z.coerce.number() });

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    QueueModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ url: config.getOrThrow("QUEUE_URL"), prefetch: config.getOrThrow("QUEUE_PREFETCH") }),
    }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const { options } = app.get(QueueClient);
console.log(options, typeof options.prefetch);
```

### Рівень 5. Порядок, типи і тести

**37.** Що надрукує програма? `process.env` в аргументах сусіднього модуля.

Файл `.env`:

```dotenv
QUEUE_URL=amqp://queue.local
```

```ts
import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { z } from "zod";

type QueueOptions = { url?: string };

const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<QueueOptions>().setClassMethodName("forRoot").build();

@Injectable()
class QueueClient {
  constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: QueueOptions) {}
}

@Module({ providers: [QueueClient], exports: [QueueClient] })
class QueueModule extends ConfigurableModuleClass {}

@Module({
  imports: [
    ConfigModule.forRoot({ validationSchema: z.object({ QUEUE_URL: z.string() }) }),
    QueueModule.forRoot({ url: process.env.QUEUE_URL }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get(QueueClient).options, process.env.QUEUE_URL);
```

**38.** Що надрукує програма? `ConfigModule.envVariablesLoaded` для вибору модуля.

Файл `.env`:

```dotenv
STORAGE=s3
```

```ts
import { DynamicModule, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";

@Injectable()
class S3Storage {
  name = "s3";
}

@Injectable()
class DiskStorage {
  name = "disk";
}

@Module({ providers: [{ provide: "STORAGE", useClass: S3Storage }], exports: ["STORAGE"] })
class S3StorageModule {}

@Module({ providers: [{ provide: "STORAGE", useClass: DiskStorage }], exports: ["STORAGE"] })
class DiskStorageModule {}

async function storageModule(): Promise<DynamicModule> {
  await ConfigModule.envVariablesLoaded;
  return { module: process.env.STORAGE === "s3" ? S3StorageModule : DiskStorageModule };
}

@Module({ imports: [ConfigModule.forRoot(), storageModule()] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log(app.get<{ name: string }>("STORAGE").name);
```

**39.** Що надрукує програма? `ConditionalModule` з різними значеннями.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConditionalModule, ConfigModule } from "@nestjs/config";

function feature(name: string) {
  @Injectable()
  class Init implements OnModuleInit {
    onModuleInit() {
      console.log(name, "on");
    }
  }
  @Module({ providers: [Init] })
  class FeatureModule {}
  return FeatureModule;
}

@Module({
  imports: [
    ConfigModule.forRoot({ ignoreEnvFile: true }),
    ConditionalModule.registerWhen(feature("A"), "FEATURE_A"),
    ConditionalModule.registerWhen(feature("B"), "FEATURE_B"),
    ConditionalModule.registerWhen(feature("C"), "FEATURE_C"),
    ConditionalModule.registerWhen(feature("D"), "FEATURE_D"),
  ],
})
class AppModule {}

await NestFactory.createApplicationContext(AppModule, { logger: false });
```

**40.** Що станеться при компіляції? Тип оточення виведено зі схеми.

```ts
import { ConfigService } from "@nestjs/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number(),
  NODE_ENV: z.enum(["development", "production"]),
});

type Env = z.infer<typeof envSchema>;

function setup(config: ConfigService<Env, true>) {
  const port: number = config.get("PORT", { infer: true });
  const env: "development" | "production" = config.get("NODE_ENV", { infer: true });
  const isTest = config.get("NODE_ENV", { infer: true }) === "test";
}
```

**41.** Що надрукує програма? Тест з підміною простору імен і власного `AppConfig`.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ConfigModule, ConfigType, registerAs } from "@nestjs/config";

const featureConfig = registerAs("features", () => ({ newCheckout: process.env.NEW_CHECKOUT === "true" }));

@Injectable()
class CheckoutService {
  constructor(@Inject(featureConfig.KEY) private readonly features: ConfigType<typeof featureConfig>) {}

  flow() {
    return this.features.newCheckout ? "new" : "legacy";
  }
}

@Module({ imports: [ConfigModule.forFeature(featureConfig)], providers: [CheckoutService] })
class CheckoutModule {}

for (const newCheckout of [false, true]) {
  const moduleRef = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true }), CheckoutModule] })
    .overrideProvider(featureConfig.KEY)
    .useValue({ newCheckout })
    .compile();
  console.log(moduleRef.get(CheckoutService).flow());
}
```

**42.** Що надрукує програма? Тест з `load` замість `.env`.

Файл `.env`:

```dotenv
DISCOUNT=50
```

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Injectable()
class PricingService {
  constructor(private readonly config: ConfigService) {}

  price(base: number) {
    return base - (base * Number(this.config.get("DISCOUNT", 0))) / 100;
  }
}

const isolated = await Test.createTestingModule({
  imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ DISCOUNT: 10 })] })],
  providers: [PricingService],
}).compile();
console.log(isolated.get(PricingService).price(200));
```

**43.** Що надрукує програма? `skipProcessEnv` разом зі схемою. Запуск: `REGION=eu node main.js`.

Файл `.env`:

```dotenv
PORT=8080
EXTRA=from-file
```

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { z } from "zod";

@Module({ imports: [ConfigModule.forRoot({ skipProcessEnv: true, validationSchema: z.object({ PORT: z.coerce.number(), REGION: z.string() }) })] })
class AppModule {}

const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
console.log(config.get("PORT"), config.get("REGION"), config.get("EXTRA"), config.get("HOME"));
```

**44.** Коли конфігурацію описують схемою `validationSchema`, а коли — фабриками `load`/`registerAs`? Чи можна поєднувати?

### Рівень 6. Практика

**45.** Напишіть схему Zod для змінних `NODE_ENV` (`development`/`production`/`test`, за замовчуванням `development`), `PORT` (ціле 1–65535, за замовчуванням 3000), `DATABASE_URL` (обов'язковий URL) і `ENABLE_SWAGGER` (булеве з рядка, за замовчуванням `false`). Підключіть її в `ConfigModule.forRoot` і надрукуйте `PORT`, `ENABLE_SWAGGER` та їхні типи для наведеного `.env`.

Файл `.env`:

```dotenv
DATABASE_URL=postgres://app:app@localhost:5432/app
ENABLE_SWAGGER=yes
```

**46.** Напишіть простір імен `database` через `registerAs`, який будує `{ host, port, name, ssl }` з `DB_HOST`, `DB_PORT` (число, за замовчуванням 5432), `DB_NAME` і `DB_SSL` (`"true"` → `true`), і кидає помилку `DB_HOST is required`, якщо хоста немає. Сервіс `DbInfo` з методом `url()` має повертати `postgres://host:port/name?ssl=true|false`, отримуючи простір імен через `@Inject(KEY)`.

Файл `.env`:

```dotenv
DB_HOST=db.internal
DB_NAME=shop
DB_SSL=true
```

**47.** Напишіть типобезпечний сервіс `AppConfig` над `ConfigService<Env, true>`, де `Env` виведено зі схеми, з геттерами `port`, `isProduction` і `corsOrigins` (масив зі списку через кому, без порожніх елементів). Надрукуйте значення трьох геттерів для наведеного `.env`.

Файл `.env`:

```dotenv
NODE_ENV=production
CORS_ORIGINS=https://a.com,,https://b.com
```

**48.** Напишіть функцію `validate` для `ConfigModule.forRoot`, яка вимагає `API_KEY` довжиною щонайменше 16 символів, а в повідомленні про помилку **не показує** саме значення, лише довжину: `API_KEY is too short (5 chars)`. Перевірте із запуском `API_KEY=short node main.js`, друкуючи повідомлення помилки.

**49.** Напишіть модуль `MailModule` з `ConfigurableModuleBuilder` (опції `{ host: string; port: number; from: string }`) і підключіть його через `forRootAsync` з простором імен `mail` (`registerAs`) і `asProvider()`. Значення беруться з `.env`: `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`. Надрукуйте опції, які отримав `MailService`.

Файл `.env`:

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
MAIL_FROM=Shop <noreply@example.com>
```

**50.** Команда пише `process.env.X` по всьому коду, а в production застосунок раз на кілька деплоїв падає на запитах через забуту змінну. Опишіть план переходу на `@nestjs/config` без «великого вибуху».

### Відповіді

1. Результат:

   ```text
   ▶ 31
   ▶ true
   ▶ "" 
   ```
   Усі значення — рядки: `"3" + 1` — конкатенація, а `"false"` — непорожній рядок, тож `Boolean` дає `true`. Порожнє значення — це `""`, а не `undefined`, тож значення за замовчуванням не підставляється.

2. `▶ shell debug app`

3. `▶ info`. У `envFilePath` перемагає **перший** файл, тож найконкретніший файл має стояти першим, а загальний `.env` — останнім.

4. `▶ started default`

5. `▶ undefined undefined`

6. `▶ dev-key 5000`. З `override: true` файл перекриває оболонку — справжній ключ, заданий платформою, тихо замінено ключем розробника. Саме тому `override` не вмикають у production.

7. `▶ https://api.local:8080`

8. `▶ https://${HOST}`

9. `▶ ["hello world","a # not a comment","value","line1\nline2"]`

10. У репозиторій потрапляють `.env.example` (усі ключі з безпечними чи порожніми значеннями й коротким описом) і, за потреби, файли з несекретними значеннями за замовчуванням для середовищ (`.env.test` з фіктивними ключами для тестів). `.env`, `.env.local`, `.env.*.local` та будь-які файли зі справжніми секретами — у `.gitignore`. Про потрібні змінні новий розробник дізнається з двох джерел: `.env.example` (скопіювати в `.env`) і схеми валідації, яка при запуску перелічить усі відсутні чи неправильні змінні за раз. Схема — виконувана документація: на відміну від README, вона не застаріває, бо без неї застосунок не стартує. Секрети production задаються платформою (Kubernetes Secrets, менеджер секретів), а не файлами.

11. `▶ smtp.local noreply@example.com`

12. Результат:

   ```text
   ▶ 10 shop
   ▶ 10 shop
   ▶ true
   ```
   Усі `forRoot` пишуть у спільне внутрішнє сховище, а `ConfigService` — один екземпляр, тож обидва модулі бачать обидві фабрики. Ізоляції немає, а порядок і опції розкидано по коду — тому `forRoot` викликають один раз у корені, а модулі-функціональності використовують `forFeature`.

13. Результат:

   ```text
   ▶ 60 redis r1
   ▶ 6379 undefined
   ```

14. `▶ { port: 4000 }`

15. Результат:

   ```text
   ▶ a null
   ▶ b ""
   ▶ c 0
   ▶ d Configuration key "d" does not exist
   ```
   `getOrThrow` перевіряє лише `undefined`: `null`, `""` і `0` — це «значення є». Порожній рядок у змінній оточення — часта причина помилок, тому схема має вимагати непорожнього рядка (`z.string().min(1)`).

16. Результат:

   ```text
   GET /health
   → 200 {"name":"shop","version":"1.4.2","commit":"unknown"}
   ```

17. `▶ undefined { region: 'eu', bucket: 'files-eu' }`. Рядок `const outer = process.env.REGION` виконується ще до `forRoot`, коли файл не прочитано. Фабрика ж викликається пізніше, вже після злиття `.env` з `process.env`. Читайте змінні лише всередині фабрик чи через `ConfigService`.

18. Результат:

   ```text
   ▶ debug
   ▶ debug
   ```
   Запуск: `LEVEL=info node main.js`. Кеш заповнюється при першому **читанні**, а не при запуску: зміна до першого `get` ще видна, після — вже ні.

19. Результат:

   ```text
   ▶ Config validation error: PORT: Too big: expected number to be <=65535
   ▶ LOG_LEVEL: Invalid option: expected one of "error"|"warn"|"info"|"debug"
   ▶ JWT_SECRET: Invalid input: expected string, received undefined
   ```

20. `▶ true true false true`. `z.coerce.boolean()` — це `Boolean(value)`, а будь-який непорожній рядок, зокрема `"false"`, дає `true`. Для змінних оточення потрібен `z.stringbool()`, що розуміє `true/false`, `1/0`, `yes/no`, `on/off`.

21. Результат:

   ```text
   ▶ [ 'https://a.com', 'https://b.com' ] 2500
   ▶ undefined "2500"
   ```
   `ConfigService` віддає результат схеми, а в `process.env` потрапляють лише рядки, числа й булеві значення (як рядки). Масив туди не записується, а вихідний рядок з файлу — теж: замість нього модуль записує результат схеми. Тож код, що читає `process.env.ALLOWED_ORIGINS` напряму, цієї змінної взагалі не побачить.

22. `▶ Config validation error: PORT: Invalid input: expected number, received NaN`

23. `▶ "abc"`. Схема перевірила лише файл (`3000` — коректно), а `get` повернув значення оболонки, яке перемагає файл, — неперевірене `"abc"`. Вимикати перевірку змінних оболонки варто лише свідомо.

24. `▶ 4 number cluster cluster`. Запуск: `WORKERS=4 node main.js`. Повернутий об'єкт стає джерелом для `get`, тож `validate` може і перевіряти, і обчислювати похідні значення. Нові рядкові ключі на кшталт `MODE` теж записуються в `process.env`.

25. Результат:

   ```text
   💥 Error: Config validation error: DATABASE_URL: Invalid input: expected string, received undefined
   ▶ exit code 1
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionHandler] Error: Config validation error: DATABASE_URL: Invalid input: expected string, received undefined
   ```

26. `▶ 8080 number eu`

27. Схема перевіряє все **один раз і до** того, як застосунок почне приймати трафік: деплой з неправильною конфігурацією падає одразу, оркестратор не переводить на нову версію, а помилка містить **повний** список проблем. `getOrThrow` виявляє проблему лише тоді, коли виконується конкретний код: можливо, рідкісний обробник через години після деплою, коли стара версія вже вимкнена, і лише одну змінну за раз. Крім того, схема перетворює типи (рядок → число, булеве значення, масив), а `getOrThrow` повертає сирий рядок. Зі схемою `getOrThrow` лишається корисним як страховка і для типів: повертає значення без `undefined` там, де генерик `ConfigService<Env, true>` не використовується, і захищає від ключів поза схемою (фабрики, змінні, додані пізніше).

28. Результат:

   ```text
   ▶ ttl=600, secret length=18
   ▶ from=noreply@shop.dev
   ```

29. `✗ рядок 11, TS2339: Property 'port' does not exist on type '{ ttl: number; host: string; }'.`

30. `▶ Nest can't resolve dependencies of the FilesService (?). Please make sure that the argument "CONFIGURATION(s3)" at index [0] is available in the AppModule module.`

31. `▶ { bucket: 'files' } files`. `forFeature` реєструє простір імен там, де він потрібен, і додає його в спільне сховище — тому значення видно і через `ConfigService` у кореневому модулі. Модулі стають самодостатніми: не треба перелічувати всі фабрики в `forRoot`.

32. `▶ 1 true`

33. `▶ 999`. Сервіс отримує той самий об'єкт, що лежить у сховищі, тож зміна в одному сервісі видна всім. Щоб уникнути таких випадковостей, фабрика може повернути `Object.freeze({...})` (для вкладених об'єктів — глибоке заморожування), а тип — `Readonly<...>`.

34. `▶ { ttl: 120, namespace: 'shop' }`

35. `▶ RATE_LIMIT must be a positive integer, got "-5"`

36. `▶ { url: 'amqp://queue.local', prefetch: 20 } number`

37. `▶ { url: undefined } amqp://queue.local`. Масив `imports` обчислюється одразу при оголошенні класу. `forRoot` зі схемою асинхронний, тож на момент обчислення `QueueModule.forRoot(...)` значення ще не записане в `process.env` — модуль отримав `undefined`. Наприкінці запуску змінна вже є, але опції модуля зафіксовано раніше.

38. `▶ s3`

39. Результат:

   ```text
   ▶ B on
   ▶ D on
   ```
   Запуск: `FEATURE_A=false FEATURE_B=0 FEATURE_C=False node main.js`. Рядкова умова вимикає модуль лише значенням `false` без урахування регістру; `"0"` і відсутня змінна вмикають його. Для іншої логіки передайте функцію: `(env) => env.FEATURE_B === "1"`.

40. `✗ рядок 14, TS2367: This comparison appears to be unintentional because the types '"development" | "production"' and '"test"' have no overlap.`

41. Результат:

   ```text
   ▶ legacy
   ▶ new
   ```

42. `▶ 180`. `ignoreEnvFile: true` відрізає `.env` розробника, а фабрика `load` задає значення явно — і, як ключ внутрішнього сховища, перемагає навіть змінну оточення з тим самим ім'ям. Тест дає однаковий результат на будь-якій машині.

43. `▶ 8080 eu from-file undefined`. Зі схемою `get` бачить усе, що пройшло валідацію: оголошені в схемі змінні (з файлу чи оболонки) і неоголошені змінні з файлу. Відкинуто лише неоголошені змінні оболонки на кшталт `HOME`, тобто сервіс віддає тільки те, що застосунок сам описав або приніс у `.env`.

44. Схема працює з **плоским** списком змінних оточення: перевіряє наявність і формат, перетворює рядки на числа, булеві значення, масиви, підставляє значення за замовчуванням і падає при запуску з повним списком помилок. Фабрики будують **структуру** для коду: групують змінні за функціональністю (`database`, `jwt`), обчислюють похідні значення (URL з частин, мілісекунди з секунд), дають DI-токени й типи через `ConfigType`, можуть бути асинхронними (менеджер секретів). Найкраще поєднувати: схема — вхідний контроль сирих змінних, фабрики — читання вже перевірених значень і подача їх модулям. Варто пам'ятати, що фабрика читає `process.env`, де навіть після схеми лежать **рядки** (числа перетворені лише в `ConfigService`), тож значення в фабриці треба перетворювати ще раз або валідувати безпосередньо в ній власною схемою простору імен.

45. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ConfigModule, ConfigService } from "@nestjs/config";
   import { z } from "zod";
   
   const envSchema = z.object({
     NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
     PORT: z.coerce.number().int().min(1).max(65535).default(3000),
     DATABASE_URL: z.url(),
     ENABLE_SWAGGER: z.stringbool().default(false),
   });
   
   @Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })] })
   class AppModule {}
   
   const config = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(ConfigService);
   console.log(config.get("PORT"), typeof config.get("PORT"), config.get("ENABLE_SWAGGER"), typeof config.get("ENABLE_SWAGGER"));
   ```

46. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ConfigModule, ConfigType, registerAs } from "@nestjs/config";
   
   const databaseConfig = registerAs("database", () => {
     const host = process.env.DB_HOST;
     if (!host) {
       throw new Error("DB_HOST is required");
     }
     return {
       host,
       port: Number(process.env.DB_PORT ?? 5432),
       name: process.env.DB_NAME ?? "app",
       ssl: process.env.DB_SSL === "true",
     };
   });
   
   @Injectable()
   class DbInfo {
     constructor(@Inject(databaseConfig.KEY) private readonly db: ConfigType<typeof databaseConfig>) {}
   
     url() {
       return `postgres://${this.db.host}:${this.db.port}/${this.db.name}?ssl=${this.db.ssl}`;
     }
   }
   
   @Module({ imports: [ConfigModule.forRoot({ load: [databaseConfig] })], providers: [DbInfo] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   console.log(app.get(DbInfo).url());
   ```

47. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ConfigModule, ConfigService } from "@nestjs/config";
   import { z } from "zod";
   
   const envSchema = z.object({
     NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
     PORT: z.coerce.number().int().default(3000),
     CORS_ORIGINS: z.string().default("").transform((s) => s.split(",").filter(Boolean)),
   });
   
   type Env = z.infer<typeof envSchema>;
   
   @Injectable()
   class AppConfig {
     constructor(private readonly config: ConfigService<Env, true>) {}
   
     get port() {
       return this.config.get("PORT", { infer: true });
     }
   
     get isProduction() {
       return this.config.get("NODE_ENV", { infer: true }) === "production";
     }
   
     get corsOrigins() {
       return this.config.get("CORS_ORIGINS", { infer: true });
     }
   }
   
   @Module({ imports: [ConfigModule.forRoot({ validationSchema: envSchema })], providers: [AppConfig] })
   class AppModule {}
   
   const appConfig = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(AppConfig);
   console.log(appConfig.port, appConfig.isProduction, appConfig.corsOrigins);
   ```

48. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ConfigModule } from "@nestjs/config";
   
   function validate(raw: Record<string, unknown>) {
     const apiKey = typeof raw.API_KEY === "string" ? raw.API_KEY : "";
     if (apiKey.length < 16) {
       throw new Error(`API_KEY is too short (${apiKey.length} chars)`);
     }
     return raw;
   }
   
   @Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validate })] })
   class AppModule {}
   
   try {
     await NestFactory.createApplicationContext(AppModule, { logger: false });
   } catch (error) {
     console.log((error as Error).message);
   }
   ```
   Повідомлення про помилки конфігурації потрапляють у логи деплою і системи моніторингу; секрет у тексті помилки — це витік. Деякі бібліотеки схем включають отримане значення у повідомлення, тож для секретів варто перевіряти, що саме вони пишуть.

49. Один з розв'язків:

   ```ts
   import { ConfigurableModuleBuilder, Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ConfigModule, registerAs } from "@nestjs/config";
   
   type MailOptions = { host: string; port: number; from: string };
   
   const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<MailOptions>().setClassMethodName("forRoot").build();
   
   @Injectable()
   class MailService {
     constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: MailOptions) {}
   }
   
   @Module({ providers: [MailService], exports: [MailService] })
   class MailModule extends ConfigurableModuleClass {}
   
   const mailConfig = registerAs("mail", (): MailOptions => ({
     host: process.env.SMTP_HOST ?? "localhost",
     port: Number(process.env.SMTP_PORT ?? 25),
     from: process.env.MAIL_FROM ?? "noreply@localhost",
   }));
   
   @Module({ imports: [ConfigModule.forRoot(), MailModule.forRootAsync(mailConfig.asProvider())] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   console.log(app.get(MailService).options);
   ```

50. 1) Додати `ConfigModule.forRoot({ isGlobal: true, cache: true, validationSchema })` зі схемою, у якій спершу лише змінні, без яких застосунок точно не працює; деплой із неповною конфігурацією тепер падає при запуску з повним списком. 2) Пошуком `process.env.` скласти перелік усіх змінних, додати їх у схему (з `default` для необов'язкових) і в `.env.example`. 3) Згрупувати змінні в простори імен (`registerAs("database")`, `"jwt"`, `"mail"`) і переводити модулі по одному: сервіси отримують `@Inject(x.KEY)` з `ConfigType`, модулі сторонніх бібліотек — `forRootAsync(x.asProvider())` або `inject: [ConfigService]` замість `process.env` в аргументах декораторів. 4) Додати правило лінтера (`no-process-env` або `no-restricted-properties`), що забороняє `process.env` поза конфігураційними файлами та `main.ts`. 5) У тестах — `ignoreEnvFile: true` і `overrideProvider(x.KEY)`. Кожен крок окремо безпечний для деплою, а схема з першого ж кроку прибирає падіння на запитах.
