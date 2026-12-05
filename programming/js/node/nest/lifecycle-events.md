# NestJS: життєвий цикл застосунку і хуки

Nest не просто створює об'єкти — він веде застосунок через фази: **ініціалізація** (створити екземпляри, підключитися до бази, прогріти кеш), **робота** (обробка запитів) і **завершення** (дочекатися поточних запитів, закрити з'єднання, звільнити ресурси). На кожну фазу є **хуки** — методи з фіксованими іменами, які Nest викликає у провайдерах, контролерах і самих класах модулів. Від правильного використання хуків залежить, чи застосунок коректно стартує в Kubernetes, чи не губить повідомлення з черги під час деплою і чи не «висить» процес після тестів.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [modules.md](modules.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md), [overview.md](overview.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Послідовність подій

| Фаза | Що відбувається | Хук |
|---|---|---|
| створення | `NestFactory.create()`: сканування модулів, створення всіх одинаків (конструктори) | — |
| ініціалізація | `app.init()` (його викликає `listen()`): реєстрація маршрутів, потім хуки | `onModuleInit()` → `onApplicationBootstrap()` |
| робота | `listen()` відкриває порт | — |
| завершення | `app.close()` або сигнал ОС при `enableShutdownHooks()` | `onModuleDestroy()` → `beforeApplicationShutdown(signal)` → (закриття сервера) → `onApplicationShutdown(signal)` |

Кожен хук має інтерфейс: `OnModuleInit`, `OnApplicationBootstrap`, `OnModuleDestroy`, `BeforeApplicationShutdown`, `OnApplicationShutdown`. Інтерфейси необов'язкові (після компіляції їх немає, Nest шукає метод за назвою), але захищають від одруківок.

```ts
import {
  BeforeApplicationShutdown,
  Controller,
  Get,
  Injectable,
  Module,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Database implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
  constructor() {
    console.log("constructor");
  }
  onModuleInit() {
    console.log("onModuleInit");
  }
  onApplicationBootstrap() {
    console.log("onApplicationBootstrap");
  }
  onModuleDestroy() {
    console.log("onModuleDestroy");
  }
  beforeApplicationShutdown(signal?: string) {
    console.log("beforeApplicationShutdown", signal);
  }
  onApplicationShutdown(signal?: string) {
    console.log("onApplicationShutdown", signal);
  }
}

@Controller()
class AppController {
  @Get()
  ping() {
    console.log("handling request");
    return "pong";
  }
}

@Module({ controllers: [AppController], providers: [Database] })
class AppModule {}

const app = await NestFactory.create(AppModule);
console.log("created");
await app.listen(3000);
console.log("listening");
```

```text
▶ constructor
▶ created
▶ onModuleInit
▶ onApplicationBootstrap
▶ listening
GET /
▶ handling request
→ 200 pong
▶ onModuleDestroy
▶ beforeApplicationShutdown undefined
▶ onApplicationShutdown undefined
```

Зверніть увагу:

- конструктори працюють у `create()`, а хуки ініціалізації — лише в `listen()` (через `init()`);
- `signal` у хуках завершення — `undefined`, якщо завершення почалося з `app.close()`, а не з сигналу ОС.

Для standalone-застосунку (`createApplicationContext`) ініціалізація відбувається одразу всередині виклику, окремий `init()` не потрібен.

## 2. Навіщо хук, якщо є конструктор

Конструктор не може бути `async`: створення об'єкта синхронне. А ініціалізація зазвичай асинхронна — підключення до бази, завантаження довідників, перевірка міграцій. Хуки `onModuleInit` і `onApplicationBootstrap` можуть повертати Promise, і Nest **чекає** на нього, перш ніж продовжити запуск:

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class CurrencyRates implements OnModuleInit {
  private rates = new Map<string, number>();

  async onModuleInit() {
    console.log("loading rates...");
    await new Promise((resolve) => setTimeout(resolve, 30));
    this.rates.set("EUR", 0.92).set("UAH", 41.5);
    console.log("rates loaded");
  }

  convert(usd: number, currency: string) {
    return usd * (this.rates.get(currency) ?? NaN);
  }
}

@Module({ providers: [CurrencyRates] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("app ready:", app.get(CurrencyRates).convert(10, "UAH"));
await app.close();
```

```text
▶ loading rates...
▶ rates loaded
▶ app ready: 415
```

Друга причина: у конструкторі залежності вже є, але **їхні** хуки ініціалізації ще не виконані. В `onApplicationBootstrap` усі модулі вже ініціалізовані — це безпечне місце для дій, що зачіпають кілька модулів (наприклад, зареєструвати обробники в шині подій іншого модуля).

## 3. Порядок між модулями і провайдерами

Хуки ініціалізації викликаються **модуль за модулем**: спочатку найглибше імпортовані модулі (і глобальні), кореневий — останнім. Хуки кожного модуля дочікуються, перш ніж Nest переходить до наступного. Завершення йде у **зворотному** порядку.

```ts
import { Injectable, Module, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

function hooks(name: string) {
  @Injectable()
  class Service implements OnModuleInit, OnModuleDestroy {
    onModuleInit() {
      console.log("init", name);
    }
    onModuleDestroy() {
      console.log("destroy", name);
    }
  }
  Object.defineProperty(Service, "name", { value: `${name}Service` });
  return Service;
}

const DbService = hooks("Db");
const UsersService = hooks("Users");
const AppService = hooks("App");

@Module({ providers: [DbService], exports: [DbService] })
class DbModule {}

@Module({ imports: [DbModule], providers: [UsersService] })
class UsersModule {}

@Module({ imports: [UsersModule], providers: [AppService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log("---");
await app.close();
```

```text
▶ init Db
▶ init Users
▶ init App
▶ ---
▶ destroy App
▶ destroy Users
▶ destroy Db
```

Порядок гарантує: коли викликається `onModuleInit` у `UsersService`, `DbService` уже пройшов свій `onModuleInit` (з'єднання відкрите). А при завершенні `UsersService` встигне дописати дані, поки `DbService` ще не закрив з'єднання.

Усередині одного модуля Nest 12 упорядковує хуки **за залежностями**: спершу ті, від кого залежать інші, потім їхні споживачі; клас модуля — останнім. Незалежні один від одного класи йдуть у порядку реєстрації (контролери раніше за провайдери):

```ts
import { Controller, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class A implements OnModuleInit {
  onModuleInit() {
    console.log("provider A");
  }
}

@Injectable()
class B implements OnModuleInit {
  onModuleInit() {
    console.log("provider B");
  }
}

@Controller()
class AppController implements OnModuleInit {
  onModuleInit() {
    console.log("controller");
  }
}

@Module({ controllers: [AppController], providers: [B, A] })
class AppModule implements OnModuleInit {
  onModuleInit() {
    console.log("module class");
  }
}

await NestFactory.createApplicationContext(AppModule);
```

```text
▶ controller
▶ provider B
▶ provider A
▶ module class
```

Тут ніхто ні від кого не залежить, тому контролер іде першим. Але якщо контролер інжектить сервіс, `onModuleInit` сервісу гарантовано виконається раніше (задачі нижче це показують). Завершення йде у зворотному порядку: споживач зупиняється раніше за свою залежність.

## 4. Помилки під час ініціалізації

Виняток в `onModuleInit` зупиняє запуск: `listen()`/`createApplicationContext()` відхиляється з цією помилкою, наступні хуки не викликаються.

```ts
import { Injectable, Module, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Broker implements OnModuleInit {
  async onModuleInit() {
    throw new Error("connect ECONNREFUSED 127.0.0.1:5672");
  }
}

@Injectable()
class Worker implements OnApplicationBootstrap {
  onApplicationBootstrap() {
    console.log("worker started");
  }
}

@Module({ providers: [Broker, Worker] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
💥 Error: connect ECONNREFUSED 127.0.0.1:5672
```

Це бажана поведінка: краще впасти на старті (і дати оркестратору перезапустити під), ніж працювати без брокера. Якщо ж ресурс необов'язковий, ловіть помилку всередині хука і переходьте в деградований режим.

## 5. Завершення: `app.close()` і сигнали

`app.close()` запускає хуки завершення і закриває HTTP-сервер:

1. `onModuleDestroy()` — у всіх (корінь першим), почати зупинку: перестати брати нові задачі;
2. `beforeApplicationShutdown(signal)` — після всіх `onModuleDestroy`, ще до закриття сервера;
3. закриття HTTP-сервера;
4. `onApplicationShutdown(signal)` — останній крок: закрити з'єднання з базою, брокером.

Асинхронні хуки дочікуються. Виняток у хуку завершення Nest записує в лог і продовжує послідовність — решта ресурсів однаково звільняються. `app.close()` **не завершує процес**: якщо лишилися таймери чи відкриті сокети, Node.js продовжить працювати.

### `enableShutdownHooks()`

Коли процес отримує `SIGTERM` (так Kubernetes, Docker, systemd просять процес завершитися) або `SIGINT` (Ctrl+C), Node.js за замовчуванням просто вбиває процес — хуки не викликаються. Щоб Nest перехопив сигнал і виконав `close()`, треба явно ввімкнути слухачі:

```ts
import { BeforeApplicationShutdown, Injectable, Module, OnApplicationShutdown, OnModuleDestroy } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class QueueConsumer implements OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
  onModuleDestroy() {
    console.log("stop taking new jobs");
  }
  async beforeApplicationShutdown(signal?: string) {
    console.log("waiting for running jobs, signal:", signal);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  onApplicationShutdown(signal?: string) {
    console.log("connection closed, signal:", signal);
  }
}

@Module({ providers: [QueueConsumer] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.enableShutdownHooks();
console.log("SIGTERM listeners:", process.listenerCount("SIGTERM"));
setInterval(() => {}, 1000);
process.kill(process.pid, "SIGTERM");
```

```text
▶ SIGTERM listeners: 1
▶ stop taking new jobs
▶ waiting for running jobs, signal: SIGTERM
▶ connection closed, signal: SIGTERM
(процес завершився сигналом SIGTERM)
```

Після хуків Nest повторно надсилає процесу той самий сигнал, тому процес завершується з кодом, що відповідає сигналу (143 для `SIGTERM`), — оркестратор бачить коректне завершення.

Чому слухачі вимкнені за замовчуванням: кожен застосунок додає слухачів до `process`; у тестах, де в одному процесі створюються десятки застосунків, Node.js попереджатиме про витік слухачів. Можна передати список сигналів: `app.enableShutdownHooks(["SIGTERM"])`.

Windows: `SIGTERM` там не працює взагалі (завершення процесу безумовне), надійно лише `SIGINT` і `SIGBREAK`.

## 6. Graceful shutdown у Kubernetes

Коли Kubernetes видаляє под, він одночасно надсилає `SIGTERM` і прибирає под з балансувальника — але прибирання поширюється кілька секунд. Типовий рецепт:

1. у `beforeApplicationShutdown` перевести readiness-перевірку в «не готовий» і почекати кілька секунд, щоб балансувальник перестав надсилати трафік;
2. дати HTTP-серверу закритися — він дочекається поточних запитів;
3. в `onApplicationShutdown` закрити пули з'єднань.

```ts
import { BeforeApplicationShutdown, Controller, Get, HttpCode, Injectable, Module, OnApplicationShutdown, ServiceUnavailableException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Lifecycle implements BeforeApplicationShutdown, OnApplicationShutdown {
  shuttingDown = false;

  async beforeApplicationShutdown(signal?: string) {
    this.shuttingDown = true;
    console.log("readiness -> 503, draining", signal ?? "manual");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  onApplicationShutdown() {
    console.log("db pool closed");
  }
}

@Controller("health")
class HealthController {
  constructor(private readonly lifecycle: Lifecycle) {}

  @Get("ready")
  @HttpCode(200)
  ready() {
    if (this.lifecycle.shuttingDown) throw new ServiceUnavailableException("shutting down");
    return { status: "ok" };
  }
}

@Module({ controllers: [HealthController], providers: [Lifecycle] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(3000);
```

```text
GET /health/ready
→ 200 {"status":"ok"}
▶ readiness -> 503, draining manual
▶ db pool closed
```

У продакшені для перевірок здоров'я є `@nestjs/terminus` ([architecture-and-best-practices.md](architecture-and-best-practices.md)), а тривалість паузи задають трохи меншою за `terminationGracePeriodSeconds` пода.

### Довгі з'єднання

HTTP-сервер при закритті чекає, поки завершаться відкриті з'єднання. Keep-alive з'єднання й SSE-потоки можуть тримати його довго. Опція `NestFactory.create(AppModule, { forceCloseConnections: true })` примусово закриває їх під час `app.close()`.

## 7. Де хуки не викликаються

| Випадок | Чому |
|---|---|
| request-scoped провайдери і контролери | живуть лише в межах запиту, не прив'язані до застосунку |
| провайдери ліниво завантажених модулів (`LazyModuleLoader`) | модуль підключається після ініціалізації |
| класи, створені через `moduleRef.create()` | не є частиною графа провайдерів |
| `create()` без `init()`/`listen()` | ініціалізація ще не відбулася |
| процес убито `SIGKILL` або сигналом без `enableShutdownHooks()` | Nest не отримує керування |

Транзієнтні провайдери хуки **отримують**: кожен екземпляр, створений для споживача під час запуску, проходить ініціалізацію.

```ts
import { Injectable, Module, OnModuleInit, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let n = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Tracker implements OnModuleInit {
  readonly id = ++n;
  onModuleInit() {
    console.log("Tracker init", this.id);
  }
}

@Injectable()
class A {
  constructor(readonly t: Tracker) {}
}

@Injectable()
class B {
  constructor(readonly t: Tracker) {}
}

@Module({ providers: [Tracker, A, B] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

```text
▶ Tracker init 1
▶ Tracker init 2
```

---

## Кілька способів зрозуміти

Ключовий приклад — `Database` з усіма п'ятьма хуками з §1.

**1. Як конструктор і деструктор, розтягнуті в часі.** У мовах з деструкторами об'єкт сам прибирає за собою. У JavaScript деструкторів немає, а збирач сміття не закриває сокети. Хуки — явна пара «відкрити / закрити», яку викликає власник об'єктів — контейнер.

**2. Як дві хвилі по графу модулів.** Ініціалізація — хвиля від листків до кореня: залежності готові раніше, ніж ті, хто їх використовує. Завершення — хвиля назад, від кореня до листків: споживачі зупиняються раніше, ніж те, від чого вони залежать.

**3. Як протокол з оркестратором.** Kubernetes каже «готуйся завершитися» сигналом `SIGTERM` і дає N секунд. `enableShutdownHooks` перетворює сигнал на `app.close()`, хуки виконують упорядковане прибирання, а повторно надісланий сигнал повідомляє оркестратору, що процес завершився сам.

**4. Через фази «прийняти — обробити — відпустити».** `onModuleInit`: я можу підготуватися. `onApplicationBootstrap`: усі готові, можна почати активну роботу (споживати чергу, запускати таймери). `onModuleDestroy`: перестаю брати нову роботу. `beforeApplicationShutdown`: доробляю почате. `onApplicationShutdown`: віддаю ресурси.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| Асинхронна ініціалізація в конструкторі без `await` | застосунок стартує, поки ресурс ще не готовий; помилка стає unhandled rejection | `async onModuleInit()` |
| Забули `enableShutdownHooks()` | при `SIGTERM` процес убито без закриття з'єднань і доробки задач | викликати в `main.ts` |
| `enableShutdownHooks()` у кожному тесті | попередження про витік слухачів | у тестах — явний `app.close()` |
| Очікувати, що `app.close()` завершить процес | процес «висить» через таймери | прибирати таймери в `onModuleDestroy` |
| Хуки в request-scoped провайдері | не викликаються | ініціалізація в конструкторі або винести в одинак |
| Покладатися на порядок реєстрації в `providers` | порядок незалежних провайдерів — деталь реалізації | явна залежність через конструктор або окремий модуль |
| Закрити з'єднання з базою в `onModuleDestroy` | інші модулі ще доробляють запити до бази | закривати в `onApplicationShutdown` |
| Запускати споживання черги в `onModuleInit` | повідомлення приходять, поки інші модулі не готові | `onApplicationBootstrap` |
| Ковтати помилку підключення в `onModuleInit` без плану | застосунок працює «напівживим» | падати на старті або явний деградований режим |

## Шпаргалка

```ts
@Injectable()
class X implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
  async onModuleInit() {}
  async onApplicationBootstrap() {}
  async onModuleDestroy() {}
  async beforeApplicationShutdown(signal?: string) {}
  async onApplicationShutdown(signal?: string) {}
}

const app = await NestFactory.create(AppModule, { forceCloseConnections: true });
app.enableShutdownHooks();
app.enableShutdownHooks(["SIGTERM"]);
await app.init();
await app.listen(3000);
await app.close();
```

Порядок: конструктори → (маршрути) → `onModuleInit` (листки → корінь; у модулі — залежності раніше за споживачів, клас модуля останнім) → `onApplicationBootstrap` → `listen` … `onModuleDestroy` (корінь → листки) → `beforeApplicationShutdown` → закриття сервера → `onApplicationShutdown`.

## Задачі для закріплення

### Рівень 1. Порядок хуків

**1.** Що надрукує програма?

```ts
import { Injectable, Module, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S implements OnModuleInit, OnApplicationBootstrap {
  constructor() {
    console.log("ctor");
  }
  onApplicationBootstrap() {
    console.log("bootstrap");
  }
  onModuleInit() {
    console.log("init");
  }
}

@Module({ providers: [S] })
class AppModule {}

console.log("start");
const app = await NestFactory.createApplicationContext(AppModule);
console.log("ready");
await app.close();
```

**2.** Що надрукує програма? `create()` без `listen()`.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S implements OnModuleInit {
  constructor() {
    console.log("ctor");
  }
  onModuleInit() {
    console.log("init");
  }
}

@Module({ providers: [S] })
class AppModule {}

const app = await NestFactory.create(AppModule);
console.log("created");
await app.init();
console.log("initialized");
await app.init();
console.log("again");
await app.close();
```

**3.** Що надрукує програма? Ланцюжок імпортів і хуки ініціалізації та завершення.

```ts
import { Injectable, Module, OnApplicationShutdown, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Leaf implements OnModuleInit, OnApplicationShutdown {
  onModuleInit() {
    console.log("init Leaf");
  }
  onApplicationShutdown() {
    console.log("shutdown Leaf");
  }
}
@Module({ providers: [Leaf], exports: [Leaf] })
class LeafModule {}

@Injectable()
class Middle implements OnModuleInit, OnApplicationShutdown {
  onModuleInit() {
    console.log("init Middle");
  }
  onApplicationShutdown() {
    console.log("shutdown Middle");
  }
}
@Module({ imports: [LeafModule], providers: [Middle] })
class MiddleModule {}

@Injectable()
class Root implements OnModuleInit, OnApplicationShutdown {
  onModuleInit() {
    console.log("init Root");
  }
  onApplicationShutdown() {
    console.log("shutdown Root");
  }
}

@Module({ imports: [MiddleModule], providers: [Root] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**4.** Що надрукує програма? Глобальний модуль, імпортований у корені.

```ts
import { Global, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Config implements OnModuleInit {
  onModuleInit() {
    console.log("init Config");
  }
}
@Global()
@Module({ providers: [Config], exports: [Config] })
class ConfigModule {}

@Injectable()
class Users implements OnModuleInit {
  onModuleInit() {
    console.log("init Users");
  }
}
@Module({ providers: [Users] })
class UsersModule {}

@Injectable()
class App implements OnModuleInit {
  onModuleInit() {
    console.log("init App");
  }
}

@Module({ imports: [UsersModule, ConfigModule], providers: [App] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**5.** Що надрукує програма? `onApplicationBootstrap` іде після **всіх** `onModuleInit`.

```ts
import { Injectable, Module, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Inner implements OnModuleInit, OnApplicationBootstrap {
  onModuleInit() {
    console.log("Inner init");
  }
  onApplicationBootstrap() {
    console.log("Inner bootstrap");
  }
}
@Module({ providers: [Inner] })
class InnerModule {}

@Injectable()
class Outer implements OnModuleInit, OnApplicationBootstrap {
  onModuleInit() {
    console.log("Outer init");
  }
  onApplicationBootstrap() {
    console.log("Outer bootstrap");
  }
}

@Module({ imports: [InnerModule], providers: [Outer] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**6.** Що надрукує програма? Хуки в класі модуля.

```ts
import { Module, OnApplicationShutdown, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class FeatureModule implements OnModuleInit, OnModuleDestroy {
  onModuleInit() {
    console.log("FeatureModule init");
  }
  onModuleDestroy() {
    console.log("FeatureModule destroy");
  }
}

@Module({ imports: [FeatureModule] })
class AppModule implements OnModuleInit, OnApplicationShutdown {
  onModuleInit() {
    console.log("AppModule init");
  }
  onApplicationShutdown() {
    console.log("AppModule shutdown");
  }
}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**7.** Що надрукує програма? Повний цикл хуків завершення у двох модулях.

```ts
import { BeforeApplicationShutdown, Injectable, Module, OnApplicationShutdown, OnModuleDestroy } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

function make(name: string) {
  @Injectable()
  class S implements OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
    onModuleDestroy() {
      console.log("destroy", name);
    }
    beforeApplicationShutdown() {
      console.log("before", name);
    }
    onApplicationShutdown() {
      console.log("shutdown", name);
    }
  }
  return S;
}

const DbS = make("Db");
const ApiS = make("Api");

@Module({ providers: [DbS] })
class DbModule {}

@Module({ imports: [DbModule], providers: [ApiS] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**8.** Що надрукує програма? Асинхронні хуки ініціалізації у двох провайдерах одного модуля.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
class Slow implements OnModuleInit {
  async onModuleInit() {
    console.log("slow start");
    await sleep(30);
    console.log("slow end");
  }
}

@Injectable()
class Fast implements OnModuleInit {
  async onModuleInit() {
    console.log("fast start");
    await sleep(5);
    console.log("fast end");
  }
}

@Module({ providers: [Slow, Fast] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
console.log("ready");
```

**9.** Що надрукує програма? Асинхронні хуки в різних модулях.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
class Slow implements OnModuleInit {
  async onModuleInit() {
    console.log("slow start");
    await sleep(30);
    console.log("slow end");
  }
}
@Module({ providers: [Slow] })
class SlowModule {}

@Injectable()
class Fast implements OnModuleInit {
  async onModuleInit() {
    console.log("fast start");
    await sleep(5);
    console.log("fast end");
  }
}

@Module({ imports: [SlowModule], providers: [Fast] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**10.** Чому підключення до бази краще робити в `onModuleInit`, а не в конструкторі?

### Рівень 2. Помилки і особливі випадки

**11.** Що станеться? Помилка в `onApplicationBootstrap`.

```ts
import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Migrations implements OnApplicationBootstrap {
  async onApplicationBootstrap() {
    throw new Error("pending migrations: 3");
  }
}

@Module({ providers: [Migrations] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
console.log("never printed");
```

**12.** Що надрукує програма? Помилка в `onModuleInit` перехоплена в `main`.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Cache implements OnModuleInit {
  onModuleInit() {
    throw new Error("redis unavailable");
  }
}

@Module({ providers: [Cache] })
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule);
} catch (e) {
  console.log("startup failed:", (e as Error).message);
}
```

**13.** Що надрукує програма? Деградований режим.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Recommendations implements OnModuleInit {
  private available = false;

  async onModuleInit() {
    try {
      await Promise.reject(new Error("ml-service timeout"));
      this.available = true;
    } catch (e) {
      console.log("recommendations disabled:", (e as Error).message);
    }
  }

  forUser() {
    return this.available ? ["personalized"] : ["bestsellers"];
  }
}

@Module({ providers: [Recommendations] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Recommendations).forUser());
await app.close();
```

**14.** Що надрукує програма? Request-scoped провайдер з хуками.

```ts
import { Injectable, Module, OnModuleDestroy, OnModuleInit, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.REQUEST })
class PerRequest implements OnModuleInit, OnModuleDestroy {
  onModuleInit() {
    console.log("init");
  }
  onModuleDestroy() {
    console.log("destroy");
  }
}

@Module({ providers: [PerRequest] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.resolve(PerRequest);
console.log("resolved");
await app.close();
console.log("closed");
```

**15.** Що надрукує програма? Хук з одруківкою в назві.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S {
  onModuleInt() {
    console.log("init");
  }
}

@Module({ providers: [S] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
console.log("done");
```

**16.** Що покаже компілятор? Та сама одруківка, але з інтерфейсом.

```ts
import { Injectable, OnModuleInit } from "@nestjs/common";

@Injectable()
class S implements OnModuleInit {
  onModuleInt() {
    console.log("init");
  }
}
```

**17.** Що надрукує програма? Ліниво завантажений модуль з хуками.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { LazyModuleLoader, NestFactory } from "@nestjs/core";

@Injectable()
class Lazy implements OnModuleInit {
  ready = false;
  onModuleInit() {
    this.ready = true;
  }
}
@Module({ providers: [Lazy] })
class LazyModule {}

@Module({})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = await app.get(LazyModuleLoader).load(() => LazyModule);
console.log(ref.get(Lazy).ready);
await app.close();
```

**18.** Що надрукує програма? Провайдер-значення (`useValue`) з методом хука.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

const client = {
  connected: false,
  onModuleInit() {
    this.connected = true;
    console.log("value provider init");
  },
};

@Module({ providers: [{ provide: "CLIENT", useValue: client }] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get<typeof client>("CLIENT").connected);
await app.close();
```

**19.** Що надрукує програма? Фабричний провайдер повертає об'єкт з хуком завершення.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({
  providers: [
    {
      provide: "POOL",
      useFactory: async () => {
        console.log("pool opened");
        return {
          async onApplicationShutdown() {
            console.log("pool closed");
          },
        };
      },
    },
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**20.** Напишіть провайдер `Heartbeat`, який в `onApplicationBootstrap` запускає `setInterval` кожні 10 мс (друкує `beat` не більше двох разів, рахуючи удари), а в `onModuleDestroy` зупиняє таймер і друкує `heartbeat stopped`. Після створення контексту почекайте 35 мс і закрийте застосунок.

### Рівень 3. Завершення і сигнали

**21.** Що надрукує програма? `signal` при ручному `close()`.

```ts
import { Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S implements OnApplicationShutdown {
  onApplicationShutdown(signal?: string) {
    console.log("signal:", signal);
  }
}

@Module({ providers: [S] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**22.** Що надрукує програма? Сигнал `SIGINT` з увімкненими хуками.

```ts
import { Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S implements OnApplicationShutdown {
  onApplicationShutdown(signal?: string) {
    console.log("shutdown with", signal);
  }
}

@Module({ providers: [S] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.enableShutdownHooks();
setInterval(() => {}, 1000);
process.kill(process.pid, "SIGINT");
```

**23.** Що надрукує програма? Слухачі сигналів до і після `enableShutdownHooks`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(process.listenerCount("SIGTERM"), process.listenerCount("SIGINT"), process.listenerCount("SIGHUP"));
app.enableShutdownHooks(["SIGTERM"]);
console.log(process.listenerCount("SIGTERM"), process.listenerCount("SIGINT"), process.listenerCount("SIGHUP"));
await app.close();
console.log(process.listenerCount("SIGTERM"));
```

**24.** Що надрукує програма? Асинхронний `onModuleDestroy`, що чекає на поточну задачу.

```ts
import { Injectable, Module, OnApplicationShutdown, OnModuleDestroy } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Worker implements OnModuleDestroy, OnApplicationShutdown {
  private current?: Promise<void>;

  start() {
    this.current = new Promise((resolve) => setTimeout(() => {
      console.log("job finished");
      resolve();
    }, 30));
  }

  async onModuleDestroy() {
    console.log("waiting for job");
    await this.current;
  }

  onApplicationShutdown() {
    console.log("closed");
  }
}

@Module({ providers: [Worker] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(Worker).start();
await app.close();
console.log("after close");
```

**25.** Що надрукує програма? Помилка в хуку завершення.

```ts
import { Injectable, Module, OnApplicationShutdown, OnModuleDestroy } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Broken implements OnModuleDestroy {
  onModuleDestroy() {
    throw new Error("flush failed");
  }
}

@Injectable()
class Db implements OnApplicationShutdown {
  onApplicationShutdown() {
    console.log("db closed");
  }
}

@Module({ providers: [Broken, Db] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
try {
  await app.close();
} catch (e) {
  console.log("close failed:", (e as Error).message);
}
```

**26.** Що надрукує програма? HTTP-сервер приймає запит, а потім застосунок закривається.

```ts
import { Controller, Get, Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Pool implements OnApplicationShutdown {
  onApplicationShutdown() {
    console.log("pool closed");
  }
}

@Controller()
class AppController {
  constructor(readonly pool: Pool) {}

  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [Pool] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(3000);
console.log("listening");
```

```http
GET /
```

**27.** Що надрукує програма? Подвійний `close()`.

```ts
import { Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let calls = 0;

@Injectable()
class S implements OnApplicationShutdown {
  onApplicationShutdown() {
    calls++;
  }
}

@Module({ providers: [S] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
await app.close();
console.log(calls);
```

**28.** Чому `enableShutdownHooks()` не ввімкнено за замовчуванням і де його варто викликати?

**29.** Ваш сервіс у Kubernetes під час деплою віддає частину 502 відповідей. Хуки завершення є, `enableShutdownHooks()` викликано. Що найімовірніше відбувається і як виправити?

**30.** Напишіть провайдер `GracefulShutdown`, який у `beforeApplicationShutdown` друкує `draining <signal або "manual">`, чекає 20 мс і друкує `drained`, а в `onApplicationShutdown` друкує `resources released`. Створіть standalone-контекст і викличте `app.close()`.

**31.** Що надрукує програма? Таймер, який не прибрали.

```ts
import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Poller implements OnApplicationBootstrap {
  onApplicationBootstrap() {
    setTimeout(() => console.log("poll after close"), 30);
  }
}

@Module({ providers: [Poller] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
console.log("closed");
```

**32.** Що надрукує програма? Провайдери в одному модулі, зареєстровані «не в тому» порядку.

```ts
import { Injectable, Module, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Connection implements OnModuleInit, OnModuleDestroy {
  onModuleInit() {
    console.log("init Connection");
  }
  onModuleDestroy() {
    console.log("destroy Connection");
  }
}

@Injectable()
class Repository implements OnModuleInit, OnModuleDestroy {
  constructor(readonly connection: Connection) {}
  onModuleInit() {
    console.log("init Repository");
  }
  onModuleDestroy() {
    console.log("destroy Repository");
  }
}

@Module({ providers: [Repository, Connection] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**33.** Що надрукує програма? Аргументи хуків завершення при сигналі.

```ts
import { BeforeApplicationShutdown, Injectable, Module, OnApplicationShutdown, OnModuleDestroy } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class S implements OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
  onModuleDestroy(...args: unknown[]) {
    console.log("destroy", args);
  }
  beforeApplicationShutdown(...args: unknown[]) {
    console.log("before", args);
  }
  onApplicationShutdown(...args: unknown[]) {
    console.log("shutdown", args);
  }
}

@Module({ providers: [S] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.enableShutdownHooks();
setInterval(() => {}, 1000);
process.kill(process.pid, "SIGTERM");
```

**34.** Що надрукує програма? Два застосунки в одному процесі.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class AppModule {}

const first = await NestFactory.createApplicationContext(AppModule);
const second = await NestFactory.createApplicationContext(AppModule);
first.enableShutdownHooks();
second.enableShutdownHooks();
console.log(process.listenerCount("SIGTERM"));
await first.close();
await second.close();
console.log(process.listenerCount("SIGTERM"));
```

**35.** Що надрукує програма? Провайдер, експортований і використаний у трьох модулях.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Shared implements OnModuleInit {
  onModuleInit() {
    console.log("Shared init");
  }
}
@Module({ providers: [Shared], exports: [Shared] })
class SharedModule {}

@Module({ imports: [SharedModule] })
class AModule {}
@Module({ imports: [SharedModule] })
class BModule {}
@Module({ imports: [SharedModule] })
class CModule {}

@Module({ imports: [AModule, BModule, CModule] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**36.** Що надрукує програма? Помилка в хуку завершення і власний логер.

```ts
import { Injectable, LoggerService, Module, OnModuleDestroy } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Broken implements OnModuleDestroy {
  onModuleDestroy() {
    throw new Error("flush failed");
  }
}

@Module({ providers: [Broken] })
class AppModule {}

const logger: LoggerService = {
  log() {},
  warn() {},
  error(message: unknown) {
    console.log("logged error:", message instanceof Error ? message.message : message);
  },
};

const app = await NestFactory.createApplicationContext(AppModule, { logger });
await app.close();
console.log("close resolved");
```

**37.** Чим відрізняються `onModuleInit` і `onApplicationBootstrap`? Наведіть приклад, коли важливо обрати саме другий.

**38.** Після e2e-тестів Vitest/Jest повідомляє, що процес не завершився через відкриті ресурси. Застосунок використовує інтервал для оновлення кешу і пул з'єднань. Що перевірити?

**39.** Напишіть `CacheWarmer`, який залежить від `RedisClient`. `RedisClient` в асинхронному `onModuleInit` після 10 мс «підключається» (`connected = true`, друкує `redis connected`), а в `onApplicationShutdown` друкує `redis quit`. `CacheWarmer` в `onModuleInit` друкує `warming cache, redis connected: <connected>`, а в `onModuleDestroy` — `cache warmer stopped`. Обидва провайдери в одному модулі, причому `CacheWarmer` зареєстрований першим.

### Рівень 4. Проєктування

**40.** Що надрукує програма? Споживач черги стартує в `onApplicationBootstrap`, а обробник реєструє інший модуль в `onModuleInit`.

```ts
import { Injectable, Module, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Bus implements OnApplicationBootstrap {
  private handlers: string[] = [];
  register(name: string) {
    this.handlers.push(name);
  }
  onApplicationBootstrap() {
    console.log("consuming with handlers:", this.handlers);
  }
}
@Module({ providers: [Bus], exports: [Bus] })
class BusModule {}

@Injectable()
class EmailHandler implements OnModuleInit {
  constructor(private readonly bus: Bus) {}
  onModuleInit() {
    this.bus.register("email");
  }
}
@Module({ imports: [BusModule], providers: [EmailHandler] })
class EmailModule {}

@Injectable()
class SmsHandler implements OnModuleInit {
  constructor(private readonly bus: Bus) {}
  onModuleInit() {
    this.bus.register("sms");
  }
}
@Module({ imports: [BusModule], providers: [SmsHandler] })
class SmsModule {}

@Module({ imports: [EmailModule, SmsModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**41.** Що надрукує програма? Той самий `Bus`, але споживання стартує в `onModuleInit`.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Bus implements OnModuleInit {
  private handlers: string[] = [];
  register(name: string) {
    this.handlers.push(name);
  }
  onModuleInit() {
    console.log("consuming with handlers:", this.handlers);
  }
}
@Module({ providers: [Bus], exports: [Bus] })
class BusModule {}

@Injectable()
class EmailHandler implements OnModuleInit {
  constructor(private readonly bus: Bus) {}
  onModuleInit() {
    this.bus.register("email");
  }
}
@Module({ imports: [BusModule], providers: [EmailHandler] })
class EmailModule {}

@Module({ imports: [EmailModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**42.** Напишіть модуль з провайдером `Db` (в `onModuleInit` друкує `db connected`, в `onApplicationShutdown` — `db disconnected`) і модуль, що імпортує його, з провайдером `UsersRepo` (в `onModuleInit` друкує `users repo ready`, в `onModuleDestroy` — `users repo flushing`). Створіть контекст з кореневим модулем, що імпортує модуль `UsersRepo`, і закрийте його.

**43.** Що надрукує програма? `onModuleInit` у провайдера, який ніхто не інжектить.

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Unused implements OnModuleInit {
  onModuleInit() {
    console.log("Unused init");
  }
}

@Module({ providers: [Unused] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**44.** Що надрукує програма? `onModuleInit` у контролері й провайдері, від якого він залежить.

```ts
import { Controller, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Service implements OnModuleInit {
  ready = false;
  onModuleInit() {
    this.ready = true;
  }
}

@Controller()
class AppController implements OnModuleInit {
  constructor(private readonly service: Service) {}
  onModuleInit() {
    console.log("service ready when controller inits:", this.service.ready);
  }
}

@Module({ controllers: [AppController], providers: [Service] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**45.** Що надрукує програма? Контролер використовує `onApplicationBootstrap`.

```ts
import { Controller, Injectable, Module, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Service implements OnModuleInit {
  ready = false;
  onModuleInit() {
    this.ready = true;
  }
}

@Controller()
class AppController implements OnApplicationBootstrap {
  constructor(private readonly service: Service) {}
  onApplicationBootstrap() {
    console.log("service ready:", this.service.ready);
  }
}

@Module({ controllers: [AppController], providers: [Service] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**46.** Що надрукує програма? Транзієнтний провайдер з хуком завершення.

```ts
import { Injectable, Module, OnModuleDestroy, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let n = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Conn implements OnModuleDestroy {
  readonly id = ++n;
  onModuleDestroy() {
    console.log("destroy conn", this.id);
  }
}

@Injectable()
class A {
  constructor(readonly conn: Conn) {}
}

@Injectable()
class B {
  constructor(readonly conn: Conn) {}
}

@Module({ providers: [Conn, A, B] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
await app.close();
```

**47.** Напишіть `ReferenceData` з методом `get(code)`, який в асинхронному `onModuleInit` «завантажує» довідник `{ UA: "Ukraine", PL: "Poland" }` (після затримки 10 мс) і друкує `reference data loaded (2)`. Після створення контексту надрукуйте `get("UA")` і `get("DE") ?? "unknown"`.

**48.** У якому хуку що робити? Розподіліть дії: (а) відкрити пул з'єднань до бази; (б) почати споживати повідомлення з RabbitMQ; (в) перестати брати нові повідомлення; (г) дочекатися обробки поточних повідомлень; (ґ) закрити пул з'єднань.

**49.** Що надрукує програма? Хуки в динамічному модулі.

```ts
import { DynamicModule, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Client implements OnModuleInit {
  constructor(@Inject("URL") private readonly url: string) {}
  onModuleInit() {
    console.log("connect", this.url);
  }
}

@Module({ providers: [Client], exports: [Client] })
class ClientModule {
  static register(url: string): DynamicModule {
    return { module: ClientModule, providers: [{ provide: "URL", useValue: url }] };
  }
}

@Module({ imports: [ClientModule.register("redis://a"), ClientModule.register("redis://b")] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule);
```

**50.** Що надрукує програма? `init()` викликано до `listen()`.

```ts
import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let boots = 0;

@Injectable()
class S implements OnApplicationBootstrap {
  onApplicationBootstrap() {
    boots++;
  }
}

@Module({ providers: [S] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.init();
await app.listen(3000);
console.log("bootstraps:", boots);
```

### Відповіді

1. Результат:

   ```text
   ▶ start
   ▶ ctor
   ▶ init
   ▶ bootstrap
   ▶ ready
   ```
   Порядок викликів визначає Nest, а не порядок методів у класі.

2. Результат:

   ```text
   ▶ ctor
   ▶ created
   ▶ init
   ▶ initialized
   ▶ again
   ```
   Повторний `init()` нічого не робить — застосунок уже ініціалізовано.

3. Результат:

   ```text
   ▶ init Leaf
   ▶ init Middle
   ▶ init Root
   ▶ shutdown Root
   ▶ shutdown Middle
   ▶ shutdown Leaf
   ```

4. Результат:

   ```text
   ▶ init Config
   ▶ init Users
   ▶ init App
   ```
   Глобальні модулі ініціалізуються серед перших, незалежно від місця в `imports`, бо їх можуть використовувати будь-які модулі.

5. Результат:

   ```text
   ▶ Inner init
   ▶ Outer init
   ▶ Inner bootstrap
   ▶ Outer bootstrap
   ```

6. Результат:

   ```text
   ▶ FeatureModule init
   ▶ AppModule init
   ▶ FeatureModule destroy
   ▶ AppModule shutdown
   ```

7. Результат:

   ```text
   ▶ destroy Api
   ▶ destroy Db
   ▶ before Api
   ▶ before Db
   ▶ shutdown Api
   ▶ shutdown Db
   ```
   Кожен етап завершення проходить по всіх модулях (від кореня до листків), і лише потім починається наступний етап.

8. Результат:

   ```text
   ▶ slow start
   ▶ fast start
   ▶ fast end
   ▶ slow end
   ▶ ready
   ```
   Хуки провайдерів одного модуля запускаються разом (`Promise.all`), а Nest чекає, поки завершаться всі, перш ніж перейти до наступного модуля.

9. Результат:

   ```text
   ▶ slow start
   ▶ slow end
   ▶ fast start
   ▶ fast end
   ```

10. Конструктор синхронний: `await` у ньому неможливий, тож асинхронне підключення почнеться, але Nest не чекатиме його — застосунок відкриє порт, поки база ще не підключена, а помилка підключення стане необробленим відхиленням Promise замість зупинки запуску. `async onModuleInit()` Nest дочікується: залежні модулі ініціалізуються вже після підключення, а помилка зупиняє запуск. До того ж у конструкторі залежності ще не пройшли власну ініціалізацію.

11. `💥 Error: pending migrations: 3`

12. `▶ startup failed: redis unavailable`

13. Результат:

   ```text
   ▶ recommendations disabled: ml-service timeout
   ▶ [ 'bestsellers' ]
   ```

14. Результат:

   ```text
   ▶ resolved
   ▶ closed
   ```

15. `▶ done`. Nest шукає метод за точною назвою. Інтерфейс `OnModuleInit` перетворив би одруківку на помилку компіляції.

16. `✗ рядок 4, TS2420: Class 'S' incorrectly implements interface 'OnModuleInit'.`

17. `▶ false`

18. Результат:

   ```text
   ▶ value provider init
   ▶ true
   ```
   Nest викликає хуки на будь-якому екземплярі провайдера, у якого є метод з потрібною назвою, — не лише на класах.

19. Результат:

   ```text
   ▶ pool opened
   ▶ pool closed
   ```

20. Один з розв'язків:

   ```ts
   import { Injectable, Module, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class Heartbeat implements OnApplicationBootstrap, OnModuleDestroy {
     private timer?: NodeJS.Timeout;
     private beats = 0;
   
     onApplicationBootstrap() {
       this.timer = setInterval(() => {
         if (this.beats < 2) {
           this.beats++;
           console.log("beat");
         }
       }, 10);
     }
   
     onModuleDestroy() {
       clearInterval(this.timer);
       console.log("heartbeat stopped");
     }
   }
   
   @Module({ providers: [Heartbeat] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   await new Promise((resolve) => setTimeout(resolve, 35));
   await app.close();
   ```

21. `▶ signal: undefined`

22. Результат:

   ```text
   ▶ shutdown with SIGINT
   (процес завершився сигналом SIGINT)
   ```

23. Результат:

   ```text
   ▶ 0 0 0
   ▶ 1 0 0
   ▶ 0
   ```
   `close()` прибирає слухачів, тому в тестах, де застосунки закриваються, витоку немає.

24. Результат:

   ```text
   ▶ waiting for job
   ▶ job finished
   ▶ closed
   ▶ after close
   ```

25. `▶ db closed`. Помилку в хуку завершення Nest записує в лог (рівень `ERROR`) і продовжує послідовність: решта хуків виконуються, а `close()` завершується успішно, тому `catch` не спрацьовує. Це захищає від ситуації, коли одна збійна операція залишила б відкритими з'єднання з базою; але й означає, що про проблему ви дізнаєтеся лише з логів.

26. Результат:

   ```text
   ▶ listening
   GET /
   → 200 ok
   ▶ pool closed
   ```

27. `▶ 2`

28. Кожен виклик реєструє слухачів сигналів на глобальному `process`. Якщо в одному процесі створюється багато застосунків (паралельні e2e-тести), слухачів стає багато, і Node.js попереджає про можливий витік (`MaxListenersExceededWarning`); до того ж перехоплення сигналу змінює поведінку процесу за замовчуванням. Викликати його треба в `main.ts` продакшен-застосунку (особливо в Docker/Kubernetes, де зупинка — це `SIGTERM`), а в тестах — завершувати застосунки явним `app.close()`.

29. Під отримує `SIGTERM` одночасно з тим, як його прибирають з балансувальника; поки зміни поширюються (кілька секунд), трафік ще йде на под, а застосунок уже закрив HTTP-сервер — звідси 502. Виправлення: у `beforeApplicationShutdown` перевести readiness-ендпоінт у 503 і почекати кілька секунд (менше за `terminationGracePeriodSeconds`), щоб балансувальник перестав надсилати запити; лише потім дати серверу закритися, дочекавшись поточних запитів; з'єднання з базою закривати в `onApplicationShutdown`. Для довгих keep-alive з'єднань — `forceCloseConnections: true`.

30. Один з розв'язків:

   ```ts
   import { BeforeApplicationShutdown, Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class GracefulShutdown implements BeforeApplicationShutdown, OnApplicationShutdown {
     async beforeApplicationShutdown(signal?: string) {
       console.log(`draining ${signal ?? "manual"}`);
       await new Promise((resolve) => setTimeout(resolve, 20));
       console.log("drained");
     }
   
     onApplicationShutdown() {
       console.log("resources released");
     }
   }
   
   @Module({ providers: [GracefulShutdown] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   await app.close();
   ```

31. Результат:

   ```text
   ▶ closed
   ▶ poll after close
   ```
   `close()` викликає хуки, але не зупиняє таймерів, створених вашим кодом. Процес живе, доки є активні таймери, тож таймер спрацьовує вже після `close()`.

32. Результат:

   ```text
   ▶ init Connection
   ▶ init Repository
   ▶ destroy Repository
   ▶ destroy Connection
   ```
   Порядок визначають залежності, а не порядок у масиві `providers`: залежність ініціалізується першою і завершується останньою.

33. Результат:

   ```text
   ▶ destroy []
   ▶ before [ 'SIGTERM' ]
   ▶ shutdown [ 'SIGTERM' ]
   (процес завершився сигналом SIGTERM)
   ```

34. Результат:

   ```text
   ▶ 2
   ▶ 0
   ```

35. `▶ Shared init`

36. Результат:

   ```text
   ▶ logged error: flush failed
   ▶ close resolved
   ```

37. `onModuleInit` викликається для модуля, щойно ініціалізовано його залежності, — інші модулі (особливо ті, що імпортують цей) ще можуть бути не готові. `onApplicationBootstrap` викликається, коли `onModuleInit` відпрацював у **всіх** модулях. Приклад: шина подій або споживач черги, куди інші модулі реєструють обробники у своїх `onModuleInit`. Якщо почати споживати повідомлення в `onModuleInit` самої шини (вона ініціалізується першою, бо її імпортують інші), обробників ще не буде і перші повідомлення загубляться.

38. Що кожен тест (або `afterAll`) викликає `await app.close()` — інакше хуки завершення не виконаються. Що інтервал створюється в `onApplicationBootstrap`/`onModuleInit` і прибирається `clearInterval` в `onModuleDestroy` — `close()` сам не зупиняє ваші таймери. Що пул з'єднань закривається в `onApplicationShutdown` (або це робить офіційна інтеграція, наприклад `TypeOrmModule`). Також варто не викликати `enableShutdownHooks()` у тестах, щоб не накопичувати слухачів сигналів.

39. Один з розв'язків:

   ```ts
   import { Injectable, Module, OnApplicationShutdown, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class RedisClient implements OnModuleInit, OnApplicationShutdown {
     connected = false;
     async onModuleInit() {
       await new Promise((resolve) => setTimeout(resolve, 10));
       this.connected = true;
       console.log("redis connected");
     }
     onApplicationShutdown() {
       console.log("redis quit");
     }
   }
   
   @Injectable()
   class CacheWarmer implements OnModuleInit, OnModuleDestroy {
     constructor(private readonly redis: RedisClient) {}
     onModuleInit() {
       console.log(`warming cache, redis connected: ${this.redis.connected}`);
     }
     onModuleDestroy() {
       console.log("cache warmer stopped");
     }
   }
   
   @Module({ providers: [CacheWarmer, RedisClient] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   await app.close();
   ```

40. `▶ consuming with handlers: [ 'email', 'sms' ]`. `BusModule` ініціалізується першим, тож якби він почав споживати в `onModuleInit`, жодного обробника ще не було б. `onApplicationBootstrap` гарантує, що всі `onModuleInit` уже відпрацювали.

41. `▶ consuming with handlers: []`

42. Один з розв'язків:

   ```ts
   import { Injectable, Module, OnApplicationShutdown, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class Db implements OnModuleInit, OnApplicationShutdown {
     onModuleInit() {
       console.log("db connected");
     }
     onApplicationShutdown() {
       console.log("db disconnected");
     }
   }
   @Module({ providers: [Db], exports: [Db] })
   class DbModule {}
   
   @Injectable()
   class UsersRepo implements OnModuleInit, OnModuleDestroy {
     constructor(readonly db: Db) {}
     onModuleInit() {
       console.log("users repo ready");
     }
     onModuleDestroy() {
       console.log("users repo flushing");
     }
   }
   @Module({ imports: [DbModule], providers: [UsersRepo] })
   class UsersModule {}
   
   @Module({ imports: [UsersModule] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   await app.close();
   ```

43. `▶ Unused init`. Nest створює всі одинаки, зареєстровані в модулях, незалежно від того, чи їх хтось використовує, і викликає їхні хуки. Так працюють «самореєстровані» провайдери — слухачі подій, cron-задачі.

44. `▶ service ready when controller inits: true`. Nest 12 впорядковує хуки за ієрархією залежностей і всередині модуля: `Service` — залежність контролера, тому його `onModuleInit` виконується першим.

45. `▶ service ready: true`

46. Результат:

   ```text
   ▶ destroy conn 1
   ▶ destroy conn 2
   ```

47. Один з розв'язків:

   ```ts
   import { Injectable, Module, OnModuleInit } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class ReferenceData implements OnModuleInit {
     private countries = new Map<string, string>();
   
     async onModuleInit() {
       await new Promise((resolve) => setTimeout(resolve, 10));
       this.countries = new Map(Object.entries({ UA: "Ukraine", PL: "Poland" }));
       console.log(`reference data loaded (${this.countries.size})`);
     }
   
     get(code: string) {
       return this.countries.get(code);
     }
   }
   
   @Module({ providers: [ReferenceData] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const data = app.get(ReferenceData);
   console.log(data.get("UA"), data.get("DE") ?? "unknown");
   await app.close();
   ```

48. (а) `onModuleInit` модуля бази — до того, як ним скористаються інші модулі. (б) `onApplicationBootstrap` — коли всі модулі ініціалізовані й обробники зареєстровані. (в) `onModuleDestroy` — перший етап завершення. (г) `beforeApplicationShutdown` — після того, як усі модулі припинили брати нову роботу, але до закриття сервера і ресурсів. (ґ) `onApplicationShutdown` — останнім, коли ніхто вже не користується базою.

49. Результат:

   ```text
   ▶ connect redis://a
   ▶ connect redis://b
   ```

50. `▶ bootstraps: 1`. `listen()` викликає `init()`, але лише якщо застосунок ще не ініціалізовано. Явний `init()` корисний у тестах і serverless, де порт не відкривають.
