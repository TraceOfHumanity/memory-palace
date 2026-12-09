# NestJS: WebSockets і шлюзи

HTTP працює за схемою «клієнт питає — сервер відповідає». Для чату, сповіщень, спільного редагування, біржових котирувань чи статусу доставки цього мало: сервер має сам надсилати дані, щойно щось змінилося. WebSocket — постійне двостороннє з'єднання, через яке обидві сторони пишуть коли завгодно. У Nest обробники WebSocket-повідомлень живуть у **шлюзах** (gateways): це провайдери, з тим самим DI, pipes, guards, interceptors і фільтрами, що й контролери, але з власними правилами відповіді, помилок і життєвого циклу з'єднання. Ця нотатка — про шлюзи на socket.io і на `ws`, кімнати, автентифікацію, валідацію, помилки й масштабування.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [guards.md](guards.md), [pipes-and-validation.md](pipes-and-validation.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md), [authentication.md](authentication.md), [http-features.md](http-features.md), [events-scheduling-and-queues.md](events-scheduling-and-queues.md).

Приклади запускають застосунок і підключаються до нього клієнтом у тій самій програмі. Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. WebSocket, socket.io і `ws`

WebSocket-з'єднання починається як HTTP-запит з заголовком `Upgrade: websocket`, після чого той самий TCP-сокет стає двостороннім каналом для повідомлень. Сам протокол передає лише «кадри» тексту чи байтів — без назв подій, без відповідей на конкретне повідомлення, без перепідключення.

Nest має два вбудовані адаптери:

| | socket.io (`@nestjs/platform-socket.io`) | ws (`@nestjs/platform-ws`) |
|---|---|---|
| Клієнт | лише бібліотека `socket.io-client` | будь-який WebSocket, зокрема браузерний `WebSocket` |
| Формат | власний протокол поверх WebSocket (чи HTTP long-polling) | `{ "event": "...", "data": ... }` у JSON (можна змінити) |
| Події з назвами, підтвердження (ack) | так | події — так, ack — ні |
| Кімнати, простори імен, широкомовлення | так | немає, робиться вручну |
| Перепідключення, heartbeat | вбудовані в клієнт | вручну |
| Масштабування на кілька процесів | адаптер Redis і подібні | вручну (pub/sub) |
| Накладні витрати | більші | мінімальні |

За замовчуванням використовується socket.io. `ws` обирають, коли клієнти — не JavaScript-застосунки (мобільні, IoT, інші мови), коли потрібен стандартний протокол чи максимальна продуктивність.

```bash
npm i @nestjs/websockets @nestjs/platform-socket.io
npm i socket.io-client
```

---

## 2. Перший шлюз

Шлюз — клас з `@WebSocketGateway()`, зареєстрований у `providers` модуля. Методи з `@SubscribeMessage(event)` обробляють повідомлення з цією назвою.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class EchoGateway {
  @SubscribeMessage("echo")
  echo(@MessageBody() data: unknown) {
    return data;
  }

  @SubscribeMessage("whoami")
  whoami(@ConnectedSocket() client: Socket, @MessageBody("lang") lang: string) {
    return { idLength: client.id.length, lang };
  }

  @SubscribeMessage("zero")
  zero() {
    return 0;
  }

  @SubscribeMessage("nothing")
  nothing() {
    return undefined;
  }
}

@Module({ providers: [EchoGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });

console.log(await socket.emitWithAck("echo", { text: "hello" }));
console.log(await socket.emitWithAck("whoami", { lang: "uk" }));
console.log(await socket.emitWithAck("zero"));
try {
  await socket.timeout(200).emitWithAck("nothing");
} catch (e) {
  console.log("nothing:", (e as Error).message);
}
socket.close();
await app.close();
```

```text
▶ { text: 'hello' }
▶ { idLength: 20, lang: 'uk' }
▶ 0
▶ nothing: operation has timed out
```

- Шлюз за замовчуванням слухає на **тому ж порту**, що й HTTP-сервер: `app.listen()` запускає обидва. `@WebSocketGateway(3001)` відкриває окремий порт.
- `@MessageBody()` — дані повідомлення, `@MessageBody("lang")` — одне поле. `@ConnectedSocket()` — об'єкт з'єднання конкретної бібліотеки (тут `Socket` з socket.io).
- Повернене значення стає **підтвердженням** (acknowledgement): клієнт отримує його, якщо надіслав повідомлення з колбеком чи через `emitWithAck`. Без колбека на клієнті відповідь просто нікуди не потрапляє.
- `undefined` і `null` — «не відповідати»: клієнт, що чекає підтвердження, отримає таймаут. Інші «хибні» значення (`0`, `false`, `""`) надсилаються.
- Шлюз — провайдер: йому впроваджують сервіси, і його самого можна впровадити в інші класи. Але шлюз, не зареєстрований у `providers`, не створюється, і його обробники не існують.

---

## 3. Способи відповісти

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Ack, ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WsResponse } from "@nestjs/websockets";
import { from, interval, map, take } from "rxjs";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class QuotesGateway {
  @SubscribeMessage("quote")
  quote(@MessageBody() symbol: string): WsResponse<{ symbol: string; price: number }> {
    return { event: "quote", data: { symbol, price: 187.5 } };
  }

  @SubscribeMessage("history")
  history() {
    return from([101, 102, 103]).pipe(map((price) => ({ event: "history", data: price })));
  }

  @SubscribeMessage("ticks")
  ticks() {
    return interval(20).pipe(take(3), map((n) => ({ event: "tick", data: n })));
  }

  @SubscribeMessage("save")
  async save(@MessageBody() draft: string, @Ack() ack: (response: unknown) => void) {
    ack({ status: "queued" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    return "ignored";
  }

  @SubscribeMessage("notify")
  notify(@ConnectedSocket() client: Socket) {
    client.emit("notice", "sent directly");
  }
}

@Module({ providers: [QuotesGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
for (const event of ["quote", "history", "tick", "notice"]) socket.on(event, (data: unknown) => console.log(`on ${event}:`, JSON.stringify(data)));

socket.emit("quote", "AAPL");
socket.emit("history");
socket.emit("ticks");
console.log("ack for save:", await socket.emitWithAck("save", "draft"));
socket.emit("notify");
await new Promise((resolve) => setTimeout(resolve, 150));
socket.close();
await app.close();
```

```text
▶ on quote: {"symbol":"AAPL","price":187.5}
▶ on history: 101
▶ on history: 102
▶ on history: 103
▶ ack for save: { status: 'queued' }
▶ on notice: "sent directly"
▶ on tick: 0
▶ on tick: 1
▶ on tick: 2
```

| Спосіб | Що отримує клієнт | Коли використовувати |
|---|---|---|
| `return value` | підтвердження на це повідомлення | запит-відповідь («зберегти й отримати id») |
| `return { event, data }` (`WsResponse`) | окрему подію `event` | відповідь, яку клієнт обробляє як звичайну подію; єдиний варіант для `ws` |
| `return Observable` | по події на кожне значення | потік відповідей на один запит (історія, прогрес) |
| `@Ack() ack` | підтвердження, коли викличете `ack()` | підтвердити одразу, а роботу продовжити; повернене значення ігнорується |
| `client.emit(...)` | подію, повз interceptors | надсилання поза відповіддю, кільком подіям, іншим клієнтам |

Підтвердження надсилається **один раз** — повторний `ack()` нічого не дає. Значення, надіслані через `client.emit` чи `server.emit`, не проходять крізь interceptors (ті бачать лише повернене значення), тож серіалізація й логування відповідей їх не торкаються.

---

## 4. Життєвий цикл шлюзу й сервер

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class PresenceGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly online = new Map<string, string>();

  afterInit(server: Server) {
    console.log("afterInit, same server:", server === this.server);
  }

  handleConnection(client: Socket) {
    const name = String(client.handshake.auth.name);
    this.online.set(client.id, name);
    this.server.emit("presence", [...this.online.values()]);
  }

  handleDisconnect(client: Socket) {
    this.online.delete(client.id);
    this.server.emit("presence", [...this.online.values()]);
  }
}

@Module({ providers: [PresenceGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const ann = io(url, { auth: { name: "ann" }, transports: ["websocket"] });
ann.on("presence", (users: string[]) => console.log("ann sees", users));
await new Promise((resolve) => setTimeout(resolve, 50));
const bob = io(url, { auth: { name: "bob" }, transports: ["websocket"] });
await new Promise((resolve) => setTimeout(resolve, 50));
bob.close();
await new Promise((resolve) => setTimeout(resolve, 50));
ann.close();
await app.close();
```

```text
▶ afterInit, same server: true
▶ ann sees [ 'ann' ]
▶ ann sees [ 'ann', 'bob' ]
▶ ann sees [ 'ann' ]
```

- `afterInit(server)` — сервер готовий; тут налаштовують проміжні обробники з'єднання (розділ 7).
- `handleConnection(client)` / `handleDisconnect(client)` — підключення і відключення клієнта. `client.handshake` містить заголовки, query й `auth` з рукостискання.
- `@WebSocketServer()` дає сервер бібліотеки (для простору імен — об'єкт `Namespace`). `server.emit` надсилає всім підключеним.
- Стан у полях шлюзу (`online`) живе в пам'яті одного процесу. На кількох екземплярах кожен бачить лише своїх клієнтів — розділ 11.

**Надсилання з інших частин застосунку.** Шлюз — провайдер, тож HTTP-контролер чи сервіс може його впровадити й надіслати подію клієнтам:

```ts
import { Body, Controller, Injectable, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class NotificationsGateway {
  @WebSocketServer()
  server: Server;

  orderCreated(order: { id: number }) {
    this.server.emit("order.created", order);
  }
}

@Injectable()
class OrdersService {
  constructor(private readonly notifications: NotificationsGateway) {}

  create(id: number) {
    const order = { id };
    this.notifications.orderCreated(order);
    return order;
  }
}

@Controller("orders")
class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@Body("id") id: number) {
    return this.orders.create(id);
  }
}

@Module({ controllers: [OrdersController], providers: [OrdersService, NotificationsGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const dashboard = io(url, { transports: ["websocket"] });
dashboard.on("order.created", (order: unknown) => console.log("dashboard got", order));
await new Promise((resolve) => setTimeout(resolve, 50));
const res = await fetch(`${url}/orders`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: 7 }) });
console.log("http", res.status, await res.json());
await new Promise((resolve) => setTimeout(resolve, 50));
dashboard.close();
await app.close();
```

```text
▶ dashboard got { id: 7 }
▶ http 201 { id: 7 }
```

Щоб доменні сервіси не залежали від транспорту, між ними часто ставлять подію (`@nestjs/event-emitter`): сервіс публікує `order.created`, а шлюз її слухає і пересилає клієнтам.

---

## 5. Кімнати й простори імен

**Простір імен** (namespace) — окремий канал на тому самому з'єднанні: `/chat`, `/admin`. У кожного свої обробники, проміжні обробники й кімнати. `@WebSocketGateway({ namespace: "chat" })` прив'язує шлюз до простору імен; клієнт підключається до `url + "/chat"`.

**Кімната** (room) — довільна група сокетів у просторі імен. Сокет приєднується (`client.join(room)`) і виходить (`client.leave(room)`), а сервер надсилає повідомлення в кімнату (`server.to(room).emit`). Кожен сокет автоматично перебуває в кімнаті зі своїм `id`, тож `server.to(socketId)` — це особисте повідомлення.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Namespace, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway({ namespace: "chat" })
class ChatGateway {
  @WebSocketServer()
  namespace: Namespace;

  @SubscribeMessage("join")
  async join(@MessageBody() room: string, @ConnectedSocket() client: Socket) {
    await client.join(room);
    client.to(room).emit("system", `${client.handshake.auth.name} joined ${room}`);
    return [...client.rooms].filter((r) => r !== client.id);
  }

  @SubscribeMessage("say")
  say(@MessageBody() message: { room: string; text: string }, @ConnectedSocket() client: Socket) {
    this.namespace.to(message.room).emit("message", `${client.handshake.auth.name}: ${message.text}`);
  }

  @SubscribeMessage("shout")
  shout(@MessageBody() text: string, @ConnectedSocket() client: Socket) {
    client.broadcast.emit("message", `${client.handshake.auth.name} (to everyone else): ${text}`);
  }
}

@Module({ providers: [ChatGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const connect = (name: string) => {
  const socket = io(`${url}/chat`, { auth: { name }, transports: ["websocket"] });
  socket.on("message", (m: string) => console.log(`  ${name} ← ${m}`));
  socket.on("system", (m: string) => console.log(`  ${name} ← [system] ${m}`));
  return socket;
};
const ann = connect("ann");
const bob = connect("bob");
const eve = connect("eve");
await new Promise((resolve) => setTimeout(resolve, 50));

console.log("ann rooms", await ann.emitWithAck("join", "nest"));
console.log("bob rooms", await bob.emitWithAck("join", "nest"));
await eve.emitWithAck("join", "rust");
console.log("ann says in nest:");
ann.emit("say", { room: "nest", text: "hi" });
await new Promise((resolve) => setTimeout(resolve, 50));
console.log("eve shouts:");
eve.emit("shout", "anyone?");
await new Promise((resolve) => setTimeout(resolve, 50));
for (const s of [ann, bob, eve]) s.close();
await app.close();
```

```text
▶ ann rooms [ 'nest' ]
▶   ann ← [system] bob joined nest
▶ bob rooms [ 'nest' ]
▶ ann says in nest:
▶   ann ← ann: hi
▶   bob ← ann: hi
▶ eve shouts:
▶   ann ← eve (to everyone else): anyone?
▶   bob ← eve (to everyone else): anyone?
```

| Вираз | Кому надходить |
|---|---|
| `client.emit(e, d)` | лише цьому клієнту |
| `client.broadcast.emit(e, d)` | усім у просторі імен, крім цього клієнта |
| `client.to(room).emit(e, d)` | усім у кімнаті, крім цього клієнта |
| `server.to(room).emit(e, d)` | усім у кімнаті, включно з відправником, якщо він там |
| `server.to(socketId).emit(e, d)` | одному сокету за id |
| `server.emit(e, d)` | усім у просторі імен |
| `server.except(room).emit(e, d)` | усім, крім кімнати |

Кімнати не зберігаються: після перепідключення сокет має новий `id` і жодної кімнати, тож клієнт має приєднатися знову (типово — в обробнику події `connect` на клієнті). Кімната «користувач `<id>`» (`client.join("user:" + userId)` при з'єднанні) дає зручний спосіб надіслати повідомлення всім вкладкам і пристроям одного користувача.

---

## 6. Pipes і валідація

Pipes працюють так само, як для HTTP, з однією важливою різницею: клієнт бачить власне повідомлення помилки, лише якщо це `WsException`. `BadRequestException`, який кидають вбудовані pipes, доходить до клієнта як «Internal server error».

```ts
import { Module, ParseIntPipe, UsePipes, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
import { IsInt, IsString, Length, Min } from "class-validator";
import { io } from "socket.io-client";

class PlaceBidDto {
  @IsString()
  @Length(1, 20)
  lot: string;

  @IsInt()
  @Min(1)
  amount: number;
}

const wsValidation = new ValidationPipe({
  transform: true,
  exceptionFactory: (errors) => new WsException(errors.flatMap((e) => Object.values(e.constraints ?? {}))),
});

@WebSocketGateway()
class AuctionGateway {
  @SubscribeMessage("bid")
  @UsePipes(wsValidation)
  bid(@MessageBody() dto: PlaceBidDto) {
    return { accepted: dto.amount, isDto: dto instanceof PlaceBidDto };
  }

  @SubscribeMessage("bid-default")
  @UsePipes(new ValidationPipe())
  bidDefault(@MessageBody() dto: PlaceBidDto) {
    return dto;
  }

  @SubscribeMessage("lot")
  lot(@MessageBody("id", ParseIntPipe) id: number) {
    return id;
  }
}

@Module({ providers: [AuctionGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("exception", (e: unknown) => console.log("  exception:", JSON.stringify(e)));
const send = async (event: string, data: unknown) => {
  try {
    console.log(event, "→", JSON.stringify(await socket.timeout(200).emitWithAck(event, data)));
  } catch {
    console.log(event, "→ no ack");
  }
};
await send("bid", { lot: "vase", amount: 50 });
await send("bid", { lot: "", amount: 0 });
await send("bid-default", { lot: "vase", amount: 0 });
await send("lot", { id: "x" });
socket.close();
await app.close();
```

```text
▶ bid → {"accepted":50,"isDto":true}
▶   exception: ["lot must be longer than or equal to 1 characters","amount must not be less than 1"]
▶ bid → no ack
▶   exception: {"status":"error","message":"Internal server error","cause":{"pattern":"bid-default","data":{"lot":"vase","amount":0}}}
▶ bid-default → no ack
▶   exception: {"status":"error","message":"Internal server error","cause":{"pattern":"lot","data":{"id":"x"}}}
▶ lot → no ack
```

- Помилка не приходить у підтвердження: клієнт отримує окрему подію `exception`, а підтвердження немає (таймаут). Клієнт, що чекає `emitWithAck`, має обробляти обидва канали — або сервер має повертати помилки в тілі підтвердження (`{ ok: false, errors }`), що часто зручніше.
- `WsException(object)` надсилається як є, без обгортки `{ status, message, cause }` — тут масив повідомлень валідації.
- Глобальні pipes (`useGlobalPipes`, `APP_PIPE`) застосовуються й до шлюзів — і їхні `BadRequestException` теж стають «Internal server error». Для шлюзів зручно мати окремий `ValidationPipe` з `exceptionFactory`, що повертає `WsException`.
- Pipe на рівні методу (`@UsePipes`) застосовується до **всіх** параметрів, зокрема до `@ConnectedSocket()` — `ValidationPipe` пропускає їх, бо метатип не є DTO, а власні pipes мають це враховувати. Pipe для одного параметра — `@MessageBody(new ParseIntPipe())`, `@MessageBody("id", ParseIntPipe)` чи `@MessageBody({ schema })` зі Standard Schema.

---

## 7. Автентифікація

У WebSocket немає заголовків на кожне повідомлення: є лише рукостискання при з'єднанні. Токен передають у `auth` (socket.io), у query-рядку чи cookie. Перевіряти його можна на трьох рівнях — і лише два з них справді захищають.

**`handleConnection` — не ворота.** Nest не чекає на асинхронний `handleConnection`, перш ніж обробляти повідомлення клієнта:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { OnGatewayConnection, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class AdminGateway implements OnGatewayConnection {
  async handleConnection(client: Socket) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (client.handshake.auth.token !== "valid") client.disconnect(true);
  }

  @SubscribeMessage("delete-all-users")
  deleteAll() {
    console.log("server: deleted all users!");
    return "done";
  }
}

@Module({ providers: [AdminGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const attacker = io(await app.getUrl(), { auth: { token: "forged" }, transports: ["websocket"] });
attacker.on("connect", () => attacker.emit("delete-all-users"));
attacker.on("disconnect", (reason: string) => console.log("attacker disconnected:", reason));
await new Promise((resolve) => setTimeout(resolve, 150));
await app.close();
```

```text
▶ server: deleted all users!
▶ attacker disconnected: io server disconnect
```

Перевірка (з `await` — запит до бази, перевірка підпису) ще тривала, а повідомлення вже оброблене. Відключення в `handleConnection` прибирає клієнта, але не захищає від того, що він встиг надіслати.

**Проміжний обробник з'єднання (connection middleware)** — `server.use()` у `afterInit`. Він виконується **до** того, як з'єднання встановлено: відхилене з'єднання не може надіслати жодного повідомлення, а клієнт отримує `connect_error`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, OnGatewayInit, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@Injectable()
class TokenService {
  private readonly tokens = new Map([["t-ann", { id: 1, name: "ann", role: "admin" }], ["t-bob", { id: 2, name: "bob", role: "user" }]]);

  async verify(token: unknown) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return typeof token === "string" ? this.tokens.get(token) : undefined;
  }
}

@WebSocketGateway()
class SecureGateway implements OnGatewayInit {
  constructor(private readonly tokens: TokenService) {}

  afterInit(server: Server) {
    server.use(async (socket, next) => {
      const user = await this.tokens.verify(socket.handshake.auth.token);
      if (!user) return next(new Error("unauthorized"));
      socket.data.user = user;
      next();
    });
  }

  @SubscribeMessage("me")
  me(@ConnectedSocket() client: Socket) {
    return client.data.user;
  }
}

@Module({ providers: [SecureGateway, TokenService] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const ann = io(url, { auth: { token: "t-ann" }, transports: ["websocket"] });
const eve = io(url, { auth: { token: "forged" }, transports: ["websocket"] });
eve.on("connect_error", (e: Error) => console.log("eve connect_error:", e.message));
await new Promise((resolve) => setTimeout(resolve, 100));
console.log("ann me:", await ann.emitWithAck("me"));
console.log("eve connected:", eve.connected);
ann.close();
eve.close();
await app.close();
```

```text
▶ eve connect_error: unauthorized
▶ ann me: { id: 1, name: 'ann', role: 'admin' }
▶ eve connected: false
```

`socket.data` — місце для даних конкретного з'єднання (користувач, тенант, мова), доступне в усіх обробниках.

**Guards** — перевірка на кожне повідомлення: права на конкретну дію, ролі, а також токен, якщо його надсилають у кожному повідомленні. Guard, що повернув `false`, дає `WsException("Forbidden resource")`; глобальні guards (`APP_GUARD`) застосовуються й до шлюзів.

```ts
import { CanActivate, ExecutionContext, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
import { NestFactory, Reflector } from "@nestjs/core";
import { OnGatewayInit, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

const Roles = (...roles: string[]) => SetMetadata("roles", roles);

@Injectable()
class WsRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const roles = this.reflector.get<string[]>("roles", context.getHandler()) ?? [];
    const user = context.switchToWs().getClient<Socket>().data.user;
    if (!user) throw new WsException("not authenticated");
    return roles.length === 0 || roles.includes(user.role);
  }
}

@WebSocketGateway()
@UseGuards(WsRolesGuard)
class ModerationGateway implements OnGatewayInit {
  afterInit(server: Server) {
    server.use((socket, next) => {
      const role = socket.handshake.auth.role;
      if (role) socket.data.user = { role };
      next();
    });
  }

  @SubscribeMessage("read")
  read() {
    return "messages";
  }

  @SubscribeMessage("ban")
  @Roles("moderator")
  ban() {
    return "banned";
  }
}

@Module({ providers: [ModerationGateway, WsRolesGuard] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const run = async (name: string, auth: object) => {
  const socket = io(url, { auth, transports: ["websocket"] });
  socket.on("exception", (e: { message: string }) => console.log(`  ${name} exception: ${e.message}`));
  for (const event of ["read", "ban"]) {
    try {
      console.log(`  ${name} ${event}:`, await socket.timeout(200).emitWithAck(event));
    } catch {
      console.log(`  ${name} ${event}: no ack`);
    }
  }
  socket.close();
};
await run("moderator", { role: "moderator" });
await run("user", { role: "user" });
await run("anonymous", {});
await app.close();
```

```text
▶   moderator read: messages
▶   moderator ban: banned
▶   user read: messages
▶   user exception: Forbidden resource
▶   user ban: no ack
▶   anonymous exception: not authenticated
▶   anonymous read: no ack
▶   anonymous exception: not authenticated
▶   anonymous ban: no ack
```

Типова схема: проміжний обробник з'єднання перевіряє токен і кладе користувача в `socket.data`, guards на обробниках перевіряють права. Окремо — **термін дії токена**: з'єднання може жити годинами, довше за токен. Сервер має або відключати сокет, коли токен закінчується (таймер на `exp`), або вимагати від клієнта оновлення токена спеціальним повідомленням.

---

## 8. Помилки й фільтри

Будь-який виняток з обробника стає подією `exception` для клієнта. `WsException` передає своє повідомлення, решта — «Internal server error» (деталі не витікають). Структура: `{ status: "error", message, cause: { pattern, data } }`, де `cause` — назва й дані повідомлення, що спричинило помилку.

```ts
import { ArgumentsHost, Catch, ExceptionFilter, Module, UseFilters, NotFoundException } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { BaseWsExceptionFilter, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@Catch()
class GlobalHttpFilter implements ExceptionFilter {
  catch(_exception: unknown, host: ArgumentsHost) {
    console.log("global filter called for", host.getType());
  }
}

@Catch(NotFoundException)
class WsNotFoundFilter extends BaseWsExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    const client = host.switchToWs().getClient<Socket>();
    client.emit("error-response", { code: "NOT_FOUND", message: exception.message, event: host.switchToWs().getPattern() });
  }
}

@WebSocketGateway()
@UseFilters(WsNotFoundFilter)
class ProductsGateway {
  @SubscribeMessage("ws-error")
  wsError() {
    throw new WsException("product is locked");
  }

  @SubscribeMessage("ws-error-object")
  wsErrorObject() {
    throw new WsException({ code: "LOCKED", retryIn: 30 });
  }

  @SubscribeMessage("crash")
  crash() {
    throw new Error("connection string: postgres://admin:secret@db");
  }

  @SubscribeMessage("missing")
  missing() {
    throw new NotFoundException("product 42 not found");
  }
}

@Module({ providers: [ProductsGateway, { provide: APP_FILTER, useClass: GlobalHttpFilter }] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("exception", (e: unknown) => console.log("exception:", JSON.stringify(e)));
socket.on("error-response", (e: unknown) => console.log("error-response:", JSON.stringify(e)));
for (const event of ["ws-error", "ws-error-object", "crash", "missing"]) socket.emit(event, { id: 42 });
await new Promise((resolve) => setTimeout(resolve, 100));
socket.close();
await app.close();
```

```text
▶ exception: {"status":"error","message":"product is locked","cause":{"pattern":"ws-error","data":{"id":42}}}
▶ exception: {"code":"LOCKED","retryIn":30}
▶ exception: {"status":"error","message":"Internal server error","cause":{"pattern":"crash","data":{"id":42}}}
▶ error-response: {"code":"NOT_FOUND","message":"product 42 not found","event":"missing"}
```

- Глобальні фільтри (`useGlobalFilters`, `APP_FILTER`) на шлюзи **не діють** — фільтри для WebSocket прив'язують `@UseFilters()` на шлюзі чи методі.
- `BaseWsExceptionFilter` — вбудована логіка; власний фільтр може наслідувати її й викликати `super.catch()` для решти випадків. Опції конструктора: `includeCause: false` прибирає `cause`, `causeFactory(pattern, data)` змінює його вигляд.
- Повідомлення звичайних помилок не витікає клієнту — секрет з рядка підключення лишився на сервері. HTTP-винятки (`NotFoundException`) без фільтра теж стають «Internal server error», тож сервіси, спільні для HTTP і WebSocket, потребують фільтра, що перекладає їх.

---

## 9. Interceptors, `ExecutionContext` і серіалізація

Interceptors працюють, як для HTTP, і бачать повернене значення. `ExecutionContext.getType()` повертає `"ws"`, а `switchToWs()` дає `getClient()`, `getData()` і `getPattern()` — назву події.

```ts
import { CallHandler, ClassSerializerInterceptor, ExecutionContext, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Exclude } from "class-transformer";
import { tap } from "rxjs";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@Injectable()
class TimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const ws = context.switchToWs();
    return next.handle().pipe(tap((result) => console.log(`[${context.getType()}] ${ws.getPattern()} ${JSON.stringify(ws.getData())} → ${JSON.stringify(result)}`)));
  }
}

class Profile {
  id = 1;
  name = "ann";

  @Exclude()
  passwordHash = "secret";
}

@WebSocketGateway()
@UseInterceptors(TimingInterceptor, ClassSerializerInterceptor)
class ProfileGateway {
  @SubscribeMessage("profile")
  profile() {
    return new Profile();
  }

  @SubscribeMessage("profile-event")
  profileEvent() {
    return { event: "profile", data: new Profile() };
  }

  @SubscribeMessage("profile-direct")
  profileDirect(@ConnectedSocket() client: Socket) {
    client.emit("profile", new Profile());
  }
}

@Module({ providers: [ProfileGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("profile", (p: unknown) => console.log("on profile:", JSON.stringify(p)));
console.log("ack:", JSON.stringify(await socket.emitWithAck("profile", { v: 1 })));
socket.emit("profile-event");
socket.emit("profile-direct");
await new Promise((resolve) => setTimeout(resolve, 100));
socket.close();
await app.close();
```

```text
▶ [ws] profile {"v":1} → {"id":1,"name":"ann"}
▶ ack: {"id":1,"name":"ann"}
▶ [ws] profile-event undefined → {"event":"profile","data":{"id":1,"name":"ann"}}
▶ [ws] profile-direct undefined → undefined
▶ on profile: {"id":1,"name":"ann","passwordHash":"secret"}
▶ on profile: {"id":1,"name":"ann"}
```

`ClassSerializerInterceptor` прибрав `passwordHash` з поверненого екземпляра і з екземпляра всередині `{ event, data }`, але не з того, що надіслано `client.emit` повз interceptor: поле з хешем пароля пішло клієнту. Усе, що надсилається вручну, треба серіалізувати вручну (`instanceToPlain`) — або повертати значення з обробника.

---

## 10. Scope на з'єднання

Провайдер з `Scope.REQUEST`, впроваджений у шлюз, створюється **на кожне з'єднання** (а не на кожне повідомлення) і живе, поки живе сокет. Ін'єкція `REQUEST` дає сам сокет. Шлюз, що залежить від такого провайдера, теж стає «на з'єднання».

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory, REQUEST } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class ConversationState {
  readonly instance = ++created;
  private readonly history: string[] = [];

  constructor(@Inject(REQUEST) private readonly client: Socket) {}

  add(message: string) {
    this.history.push(message);
    return { instance: this.instance, user: this.client.handshake.auth.name, history: this.history };
  }
}

@WebSocketGateway()
class AssistantGateway {
  constructor(private readonly state: ConversationState) {}

  @SubscribeMessage("ask")
  ask(client: Socket, question: string) {
    return this.state.add(question);
  }
}

@Module({ providers: [AssistantGateway, ConversationState] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const ann = io(url, { auth: { name: "ann" }, transports: ["websocket"] });
const bob = io(url, { auth: { name: "bob" }, transports: ["websocket"] });
console.log(await ann.emitWithAck("ask", "what is a gateway?"));
console.log(await bob.emitWithAck("ask", "hello"));
console.log(await ann.emitWithAck("ask", "and a room?"));
ann.close();
bob.close();
await app.close();
```

```text
▶ { instance: 1, user: 'ann', history: [ 'what is a gateway?' ] }
▶ { instance: 2, user: 'bob', history: [ 'hello' ] }
▶ {
▶   instance: 1,
▶   user: 'ann',
▶   history: [ 'what is a gateway?', 'and a room?' ]
▶ }
```

Стан розмови, що накопичується в межах сокета, не змішується між клієнтами. Ціна — створення графа провайдерів на кожне з'єднання; для простих даних з'єднання достатньо `socket.data`. Зверніть увагу і на інший спосіб отримати сокет і дані: без декораторів обробник отримує `(client, data)` першими двома аргументами, але такий код важче тестувати й читати.

---

## 11. Адаптер `ws`

`WsAdapter` з `@nestjs/platform-ws` працює зі стандартним WebSocket: клієнт — браузерний `WebSocket`, будь-яка мова. Повідомлення — JSON `{ "event": "...", "data": ... }`; відповідь з `{ event, data }` надсилається так само, а просте значення — як JSON-рядок без назви події.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
import { WsAdapter } from "@nestjs/platform-ws";
import type { WebSocket as ServerSocket } from "ws";

@WebSocketGateway({ path: "/live" })
class LiveGateway {
  @SubscribeMessage("ping")
  ping(@MessageBody() data: unknown) {
    return { event: "pong", data };
  }

  @SubscribeMessage("plain")
  plain() {
    return "just a value";
  }

  @SubscribeMessage("fail")
  fail() {
    throw new WsException("not allowed");
  }

  @SubscribeMessage("raw")
  raw(@ConnectedSocket() client: ServerSocket) {
    client.send("raw text, sent directly");
  }
}

@Module({ providers: [LiveGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useWebSocketAdapter(new WsAdapter(app));
await app.listen(0);
const base = (await app.getUrl()).replace("http", "ws");

const socket = new WebSocket(`${base}/live`);
const received: string[] = [];
socket.onmessage = (message) => received.push(String(message.data));
await new Promise((resolve) => (socket.onopen = resolve));
socket.send(JSON.stringify({ event: "ping", data: { n: 1 } }));
socket.send(JSON.stringify({ event: "plain" }));
socket.send(JSON.stringify({ event: "fail", data: 5 }));
socket.send(JSON.stringify({ event: "raw" }));
socket.send(JSON.stringify({ event: "no-such-event" }));
socket.send("not json at all");
await new Promise((resolve) => setTimeout(resolve, 150));
console.log(received.sort());
console.log("still open:", socket.readyState === WebSocket.OPEN);

const wrongPath = new WebSocket(`${base}/other`);
wrongPath.onclose = (e) => console.log("wrong path closed with code", e.code);
await new Promise((resolve) => setTimeout(resolve, 1_300));
socket.close();
await app.close();
```

```text
▶ [
▶   '"just a value"',
▶   'raw text, sent directly',
▶   '{"event":"exception","data":{"status":"error","message":"not allowed","cause":{"pattern":"fail","data":5}}}',
▶   '{"event":"pong","data":{"n":1}}'
▶ ]
▶ still open: true
▶ wrong path closed with code 1006
```

- Невідомі події й повідомлення, що не є JSON, мовчки ігноруються, з'єднання лишається відкритим.
- Відповіді надсилаються в міру готовності, а не в порядку надходження повідомлень (тут вони відсортовані для читабельності). Без ack-механізму клієнт зіставляє запит і відповідь сам — зазвичай полем `requestId` у даних.
- Немає просторів імен: різні шлюзи вішають на різні шляхи (`path`). З'єднання на шлях без шлюзу закривається приблизно через секунду.
- Формат повідомлень змінюється опцією `messageParser`; розмір повідомлення обмежено `maxPayload` (1 МіБ за замовчуванням), більше — відключення з кодом 1009.
- `gracefulShutdown: true` дає дочекатися обробки поточних повідомлень під час `app.close()`.

---

## 12. Масштабування і надійність

**Кілька екземплярів.** Кожен процес знає лише своїх клієнтів: `server.to("room:42").emit` з процесу A не дійде до учасників, підключених до процесу B. Для socket.io рішення — адаптер (`@socket.io/redis-adapter`, Postgres-адаптер тощо): `server.emit` публікує повідомлення в спільний канал, і кожен процес доставляє його своїм клієнтам. Підключається через власний `IoAdapter`, що перевизначає `createIOServer` і викликає `server.adapter(...)`. Додатково socket.io потребує або «липких» сесій на балансувальнику (якщо дозволений HTTP long-polling), або лише транспорту `websocket` на клієнтах.

**Стан.** Усе, що лежить у полях шлюзу (`online`, лічильники), — локальне для процесу. Присутність, лічильники учасників кімнат, історію зберігають у Redis чи базі.

**Перепідключення.** Клієнти відключаються постійно: мобільна мережа, сон ноутбука, розгортання сервера. Після перепідключення сокет новий, кімнати порожні, а повідомлення, надіслані поки клієнт був офлайн, **втрачені** — socket.io не гарантує доставку. Надійна схема: джерело правди — сервер (база); WebSocket лише сповіщає «змінилось»; клієнт після перепідключення догружає пропущене (за останнім ідентифікатором чи часом) через HTTP або спеціальне повідомлення.

**Обмеження.** Адаптери обмежують кількість одночасно оброблюваних повідомлень одного клієнта (`maxConcurrentMessages`, 1000 за замовчуванням), `IoAdapter` відключає клієнта з понад 10000 повідомлень в очікуванні (`maxWaitingMessages`). Додатково варто обмежувати частоту повідомлень на рівні застосунку (guard з лічильником), розмір повідомлень і кількість з'єднань з однієї адреси.

**Завершення.** `app.close()` закриває шлюзи після `onModuleDestroy` і `beforeApplicationShutdown`, але до `onApplicationShutdown` — ресурси, потрібні обробникам повідомлень (з'єднання з базою), звільняють в `onApplicationShutdown`.

---

## 13. Тестування шлюзів

Шлюз — клас: його методи можна викликати напряму в модульних тестах, якщо вони використовують декоратори параметрів, а не платформні об'єкти. Для інтеграційних тестів застосунок запускають на випадковому порту й підключаються справжнім клієнтом.

```ts
import { Injectable, Module } from "@nestjs/common";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Test } from "@nestjs/testing";
import { io } from "socket.io-client";

@Injectable()
class PricingService {
  price(sku: string) {
    return sku === "A1" ? 100 : 0;
  }
}

@WebSocketGateway()
class PricesGateway {
  constructor(private readonly pricing: PricingService) {}

  @SubscribeMessage("price")
  price(@MessageBody("sku") sku: string) {
    return { sku, price: this.pricing.price(sku) };
  }
}

@Module({ providers: [PricesGateway, PricingService] })
class AppModule {}

const unit = await Test.createTestingModule({ providers: [PricesGateway, { provide: PricingService, useValue: { price: () => 999 } }] }).compile();
console.log("unit:", unit.get(PricesGateway).price("A1"));

const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
const app = moduleRef.createNestApplication();
await app.listen(0);
const client = io(await app.getUrl(), { transports: ["websocket"] });
console.log("e2e:", await client.emitWithAck("price", { sku: "A1" }));
client.close();
await app.close();
```

```text
▶ unit: { sku: 'A1', price: 999 }
▶ e2e: { sku: 'A1', price: 100 }
```

Для інтеграційного тесту потрібен саме `app.listen()`, а не `app.init()`: шлюз на спільному з HTTP порту починає приймати з'єднання лише разом з HTTP-сервером.

---

## Кілька способів зрозуміти

**1. Як телефонна розмова проти листування.** HTTP — листи: кожне питання — окремий конверт з адресою й підписом (заголовки, токен), відповідь — на той самий лист. WebSocket — телефонний дзвінок: представились один раз на початку (рукостискання), далі говорять обидві сторони без представлення. Звідси головні наслідки: автентифікацію перевіряють на початку дзвінка, а розмова може тривати довше, ніж дійсний пропуск; якщо зв'язок обірвався, сказане в цей час втрачено, і після передзвону треба уточнити, що пропустили.

**2. Шлюз як «контролер для подій».** Те, що знаєте про контролери, переноситься майже повністю: `@SubscribeMessage` замість `@Get`, `@MessageBody` замість `@Body`, той самий DI, guards, pipes, interceptors. Відмінності — у краях: відповідь — це ack чи окрема подія, помилка — подія `exception`, а не статус-код, глобальні фільтри не діють, `HttpException` не перекладається, і є стан з'єднання, якого немає в HTTP.

**3. Через напрям даних.** У шлюзу три потоки: клієнт → сервер (обробники повідомлень), сервер → клієнт у відповідь (повернене значення, ack), і сервер → клієнти з ініціативи сервера (`server.emit`, `to(room)`), що часто запускається не з шлюзу, а з HTTP-контролера, задачі черги чи події домену. Більшість реальних застосунків використовує WebSocket переважно для третього потоку, а дії клієнта надсилає звичайним HTTP.

**4. Через масштабування.** На одному процесі шлюз простий: сокети, кімнати, стан у пам'яті. Друга копія ламає все, що спирається на пам'ять: широкомовлення не доходить до чужих клієнтів, присутність показує половину користувачів, лічильники розходяться. Тому від початку варто розділяти «транспорт» (сокети процесу) і «стан» (спільне сховище, адаптер pub/sub).

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| шлюз не в `providers` | обробники не існують, клієнт без відповіді | зареєструвати шлюз |
| клієнт без колбека чи `emitWithAck` | повернене значення ніхто не отримує | ack на клієнті або `{ event, data }` |
| `return null` як «порожня відповідь» | ack не надсилається, клієнт чекає до таймауту | повернути `{ ok: true }` |
| перевірка токена в async `handleConnection` | повідомлення обробляються до відключення | `server.use()` в `afterInit`, guards |
| `HttpException` у шлюзі | клієнт бачить «Internal server error» | `WsException` чи фільтр-перекладач |
| `ValidationPipe` без `exceptionFactory` | помилки валідації не видно клієнту | `exceptionFactory` з `WsException` |
| глобальний `APP_FILTER` для шлюзів | фільтр не викликається | `@UseFilters` на шлюзі |
| очікування помилки в ack | ack не надходить, помилка — подія `exception` | слухати `exception` або помилки в тілі ack |
| `client.emit` з сутністю | серіалізація оминається, витік полів | повертати значення або `instanceToPlain` |
| стан у полях шлюзу на кількох екземплярах | кожен процес бачить частину клієнтів | Redis / база, адаптер pub/sub |
| `server.emit` на кількох екземплярах без адаптера | повідомлення доходить лише до «своїх» клієнтів | Redis-адаптер socket.io |
| розраховувати на кімнати після перепідключення | новий сокет без кімнат | приєднуватися знову при `connect` |
| вважати WebSocket гарантованою доставкою | повідомлення під час офлайну втрачено | сервер — джерело правди, догрузка пропущеного |
| токен перевірено лише при з'єднанні | з'єднання живе після закінчення токена | таймер на `exp`, оновлення токена |
| порядок відповідей у `ws` | відповіді приходять не по черзі | `requestId` у даних |
| однакова подія у двох шлюзах одного простору імен | виконуються обидва, клієнт отримує одну відповідь | унікальні назви подій |
| нотифікація про вихід у `handleDisconnect` | кімнати сокета вже порожні | подія `disconnecting` |
| без шлюзу в `providers` взагалі | `connect_error` без помилки в лозі | зареєструвати шлюз |

## Шпаргалка

```ts
@WebSocketGateway()  @WebSocketGateway(3001, { namespace: "chat", cors: { origin: [...] } })
@WebSocketGateway({ path: "/live" })
@WebSocketServer() server: Server | Namespace
@SubscribeMessage("event") handler(@MessageBody() data, @MessageBody("id", ParseIntPipe) id, @ConnectedSocket() client, @Ack() ack)
return value  |  return { event, data }  |  return observable$  |  ack(value)  |  client.emit(e, d)
afterInit(server)  handleConnection(client)  handleDisconnect(client)
server.use((socket, next) => next(new Error("unauthorized")))  socket.data.user
await client.join(room)  client.leave(room)  client.to(room).emit()  server.to(room).emit()  client.broadcast.emit()
throw new WsException("msg" | object)
@UseFilters(new MyWsFilter())  class F extends BaseWsExceptionFilter
@UsePipes(new ValidationPipe({ exceptionFactory: (errors) => new WsException(errors) }))
context.getType() === "ws"; context.switchToWs().getClient() / getData() / getPattern()
@Injectable({ scope: Scope.REQUEST }) + @Inject(REQUEST) socket
app.useWebSocketAdapter(new WsAdapter(app, { maxPayload, messageParser, gracefulShutdown: true }))
class RedisIoAdapter extends IoAdapter { createIOServer(port, options) { const s = super.createIOServer(port, options); s.adapter(adapter); return s; } }
```

```text
шлюз = провайдер; порт HTTP за замовчуванням; без providers — не існує
відповідь: ack (повернене значення) або подія; null/undefined — без відповіді
помилка → подія exception { status, message, cause }; лише WsException зі своїм текстом
глобальні pipes/guards/interceptors діють, глобальні фільтри — ні
handleConnection не блокує повідомлення → server.use() + guards
REQUEST scope = на з'єднання; REQUEST = сокет
кілька процесів → адаптер pub/sub; WebSocket не гарантує доставку
```

## Задачі для закріплення

### Рівень 1. Основи шлюзу

**1.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway()
class MathGateway {
  @SubscribeMessage("double")
  double(@MessageBody() n: number) {
    return n * 2;
  }
}

@Module({ providers: [] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"], reconnection: false });
socket.on("connect_error", (e: Error) => console.log("connect_error:", e.message));
await new Promise((resolve) => setTimeout(resolve, 300));
console.log("connected:", socket.connected);
socket.close();
await app.close();
```

**2.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway()
class FlagsGateway {
  @SubscribeMessage("check")
  check(@MessageBody() value: unknown) {
    if (value === "null") return null;
    if (value === "false") return false;
    if (value === "empty") return "";
    return value;
  }
}

@Module({ providers: [FlagsGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
for (const value of ["null", "false", "empty", "x"]) {
  try {
    console.log(value, "→", JSON.stringify(await socket.timeout(200).emitWithAck("check", value)));
  } catch {
    console.log(value, "→ timeout");
  }
}
socket.close();
await app.close();
```

**3.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway()
class GreetGateway {
  @SubscribeMessage("greet")
  greet(@MessageBody("name") name: string, @MessageBody() all: unknown) {
    return { greeting: `hi ${name}`, all };
  }
}

@Module({ providers: [GreetGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("greet", (d: unknown) => console.log("event greet:", d));
socket.emit("greet", { name: "ann" });
console.log("ack:", await socket.emitWithAck("greet", { name: "bob" }));
await new Promise((resolve) => setTimeout(resolve, 50));
socket.close();
await app.close();
```

**4.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Ack, MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway()
class UploadGateway {
  @SubscribeMessage("upload")
  async upload(@MessageBody() file: string, @Ack() ack: (response: unknown) => void) {
    ack({ status: "received", file });
    await new Promise((resolve) => setTimeout(resolve, 30));
    ack({ status: "processed", file });
    return { status: "returned" };
  }
}

@Module({ providers: [UploadGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.emit("upload", "photo.jpg", (response: unknown) => console.log("ack:", response));
await new Promise((resolve) => setTimeout(resolve, 100));
socket.close();
await app.close();
```

**5.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { interval, map, take } from "rxjs";
import { io } from "socket.io-client";

@WebSocketGateway()
class ProgressGateway {
  @SubscribeMessage("export")
  export() {
    return interval(20).pipe(take(3), map((i) => ({ event: "progress", data: `${(i + 1) * 33}%` })));
  }

  @SubscribeMessage("export-ack")
  exportAck() {
    return interval(20).pipe(take(3), map((i) => (i + 1) * 33));
  }
}

@Module({ providers: [ProgressGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("progress", (p: string) => console.log("progress", p));
socket.emit("export");
await new Promise((resolve) => setTimeout(resolve, 120));
console.log("ack:", await socket.emitWithAck("export-ack"));
socket.close();
await app.close();
```

**6.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { OnGatewayConnection, OnGatewayDisconnect, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class CounterGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private connected = 0;

  handleConnection(client: Socket) {
    this.connected++;
    client.emit("welcome", { you: client.handshake.query.device, online: this.connected });
  }

  handleDisconnect() {
    this.connected--;
    console.log("online after disconnect:", this.connected);
  }
}

@Module({ providers: [CounterGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const phone = io(url, { query: { device: "phone" }, transports: ["websocket"] });
phone.on("welcome", (d: unknown) => console.log("phone:", d));
await new Promise((resolve) => setTimeout(resolve, 50));
const laptop = io(url, { query: { device: "laptop" }, transports: ["websocket"] });
laptop.on("welcome", (d: unknown) => console.log("laptop:", d));
await new Promise((resolve) => setTimeout(resolve, 50));
phone.close();
await new Promise((resolve) => setTimeout(resolve, 50));
laptop.close();
await new Promise((resolve) => setTimeout(resolve, 50));
await app.close();
```

**7.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway({ namespace: "admin" })
class AdminGateway {
  @SubscribeMessage("stats")
  stats() {
    return "admin stats";
  }
}

@WebSocketGateway()
class PublicGateway {
  @SubscribeMessage("stats")
  stats() {
    return "public stats";
  }
}

@Module({ providers: [AdminGateway, PublicGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const root = io(url, { transports: ["websocket"] });
const admin = io(`${url}/admin`, { transports: ["websocket"] });
const other = io(`${url}/reports`, { transports: ["websocket"] });
other.on("connect_error", (e: Error) => console.log("/reports:", e.message));
console.log("/ :", await root.emitWithAck("stats"));
console.log("/admin:", await admin.emitWithAck("stats"));
await new Promise((resolve) => setTimeout(resolve, 100));
for (const s of [root, admin, other]) s.close();
await app.close();
```

**8.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class DangerGateway {
  @SubscribeMessage("delete-project")
  async deleteProject(@ConnectedSocket() client: Socket) {
    try {
      const confirmed = await client.timeout(100).emitWithAck("confirm", "delete project?");
      return confirmed ? "deleted" : "cancelled";
    } catch (e) {
      return `no answer: ${(e as Error).message}`;
    }
  }
}

@Module({ providers: [DangerGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const careful = io(url, { transports: ["websocket"] });
careful.on("confirm", (question: string, answer: (ok: boolean) => void) => answer(false));
const silent = io(url, { transports: ["websocket"] });
silent.on("confirm", () => {});
console.log("careful:", await careful.emitWithAck("delete-project"));
console.log("silent:", await silent.emitWithAck("delete-project"));
careful.close();
silent.close();
await app.close();
```

**9.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class RoomsCleanupGateway implements OnGatewayConnection, OnGatewayDisconnect {
  handleConnection(client: Socket) {
    client.on("disconnecting", () => console.log("disconnecting, rooms:", [...client.rooms].filter((r) => r !== client.id)));
  }

  handleDisconnect(client: Socket) {
    console.log("handleDisconnect, rooms:", client.rooms.size);
  }

  @SubscribeMessage("join")
  async join(@MessageBody() rooms: string[], @ConnectedSocket() client: Socket) {
    await client.join(rooms);
    return client.rooms.size;
  }
}

@Module({ providers: [RoomsCleanupGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
console.log("rooms incl. own id:", await socket.emitWithAck("join", ["game-1", "chat-1"]));
socket.close();
await new Promise((resolve) => setTimeout(resolve, 50));
await app.close();
```

**10.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { finalize, interval, map } from "rxjs";
import { io } from "socket.io-client";

let produced = 0;

@WebSocketGateway()
class FeedGateway {
  @SubscribeMessage("subscribe-feed")
  subscribe() {
    return interval(20).pipe(
      map((n) => {
        produced++;
        return { event: "feed", data: n };
      }),
      finalize(() => console.log("server: feed stopped")),
    );
  }
}

@Module({ providers: [FeedGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
let received = 0;
socket.on("feed", () => received++);
socket.emit("subscribe-feed");
await new Promise((resolve) => setTimeout(resolve, 110));
socket.close();
const atClose = produced;
await new Promise((resolve) => setTimeout(resolve, 100));
console.log("received before close:", received);
console.log("produced after client left:", produced - atClose);
await app.close();
```

**11.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway({ namespace: /^\/tenant-\d+$/ })
class TenantGateway {
  @SubscribeMessage("whoami")
  whoami(@ConnectedSocket() client: Socket) {
    return client.nsp.name;
  }
}

@Module({ providers: [TenantGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const acme = io(`${url}/tenant-1`, { transports: ["websocket"] });
const globex = io(`${url}/tenant-42`, { transports: ["websocket"] });
const bad = io(`${url}/tenant-x`, { transports: ["websocket"] });
bad.on("connect_error", (e: Error) => console.log("tenant-x:", e.message));
console.log("acme:", await acme.emitWithAck("whoami"));
console.log("globex:", await globex.emitWithAck("whoami"));
await new Promise((resolve) => setTimeout(resolve, 50));
[acme, globex, bad].forEach((s) => s.close());
await app.close();
```

### Рівень 2. Кімнати й широкомовлення

**12.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class BoardGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage("join")
  async join(@MessageBody() board: string, @ConnectedSocket() client: Socket) {
    await client.join(board);
    return "ok";
  }

  @SubscribeMessage("move-a")
  moveA(@MessageBody() board: string, @ConnectedSocket() client: Socket) {
    client.to(board).emit("moved", `A from ${client.handshake.auth.name}`);
  }

  @SubscribeMessage("move-b")
  moveB(@MessageBody() board: string, @ConnectedSocket() client: Socket) {
    this.server.to(board).emit("moved", `B from ${client.handshake.auth.name}`);
  }
}

@Module({ providers: [BoardGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const users = ["ann", "bob"].map((name) => {
  const socket = io(url, { auth: { name }, transports: ["websocket"] });
  socket.on("moved", (m: string) => console.log(`${name} ← ${m}`));
  return socket;
});
for (const socket of users) await socket.emitWithAck("join", "board-1");
users[0].emit("move-a", "board-1");
await new Promise((resolve) => setTimeout(resolve, 50));
users[0].emit("move-b", "board-1");
await new Promise((resolve) => setTimeout(resolve, 50));
users.forEach((s) => s.close());
await app.close();
```

**13.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class RoomsGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage("join")
  join(@MessageBody() room: string, @ConnectedSocket() client: Socket) {
    client.join(room);
  }

  @SubscribeMessage("members")
  async members(@MessageBody() room: string) {
    return (await this.server.in(room).fetchSockets()).length;
  }
}

@Module({ providers: [RoomsGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const first = io(url, { transports: ["websocket"] });
await new Promise((resolve) => first.on("connect", () => resolve(undefined)));
first.emit("join", "lobby");
await new Promise((resolve) => setTimeout(resolve, 50));
console.log("before reconnect:", await first.emitWithAck("members", "lobby"));
first.disconnect();
first.connect();
await new Promise((resolve) => first.on("connect", () => resolve(undefined)));
console.log("after reconnect:", await first.emitWithAck("members", "lobby"));
first.close();
await app.close();
```

**14.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, OnGatewayConnection, SubscribeMessage, WebSocketGateway, WebSocketServer, MessageBody } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class InboxGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    client.join(`user:${client.handshake.auth.userId}`);
  }

  @SubscribeMessage("dm")
  dm(@MessageBody() message: { to: number; text: string }, @ConnectedSocket() client: Socket) {
    this.server.to(`user:${message.to}`).emit("dm", `${client.handshake.auth.userId}: ${message.text}`);
  }
}

@Module({ providers: [InboxGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const open = (label: string, userId: number) => {
  const socket = io(url, { auth: { userId }, transports: ["websocket"] });
  socket.on("dm", (m: string) => console.log(`${label} ← ${m}`));
  return socket;
};
const annPhone = open("ann phone", 1);
const annLaptop = open("ann laptop", 1);
const bob = open("bob", 2);
await new Promise((resolve) => setTimeout(resolve, 50));
bob.emit("dm", { to: 1, text: "lunch?" });
await new Promise((resolve) => setTimeout(resolve, 50));
[annPhone, annLaptop, bob].forEach((s) => s.close());
await app.close();
```

**15.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class AnnounceGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage("join-vip")
  joinVip(@ConnectedSocket() client: Socket) {
    client.join("vip");
  }

  @SubscribeMessage("announce")
  announce(@ConnectedSocket() client: Socket) {
    client.broadcast.emit("news", "broadcast");
    this.server.except("vip").emit("news", "except vip");
  }
}

@Module({ providers: [AnnounceGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const sockets = ["sender", "vip", "regular"].map((name) => {
  const socket = io(url, { transports: ["websocket"] });
  socket.on("news", (m: string) => console.log(`${name} ← ${m}`));
  return socket;
});
await new Promise((resolve) => setTimeout(resolve, 50));
sockets[1].emit("join-vip");
await new Promise((resolve) => setTimeout(resolve, 30));
sockets[0].emit("announce");
await new Promise((resolve) => setTimeout(resolve, 50));
sockets.forEach((s) => s.close());
await app.close();
```

**16.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class TagsGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage("follow")
  async follow(@MessageBody() tags: string[], @ConnectedSocket() client: Socket) {
    await client.join(tags.map((t) => `tag:${t}`));
    return true;
  }

  @SubscribeMessage("publish")
  publish(@MessageBody() post: { title: string; tags: string[] }) {
    this.server.to(post.tags.map((t) => `tag:${t}`)).emit("post", post.title);
  }
}

@Module({ providers: [TagsGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const reader = async (name: string, tags: string[]) => {
  const socket = io(url, { transports: ["websocket"] });
  socket.on("post", (title: string) => console.log(`${name} ← ${title}`));
  await socket.emitWithAck("follow", tags);
  return socket;
};
const ann = await reader("ann", ["nest", "node"]);
const bob = await reader("bob", ["rust"]);
ann.emit("publish", { title: "NestJS gateways", tags: ["nest", "node"] });
await new Promise((resolve) => setTimeout(resolve, 50));
[ann, bob].forEach((s) => s.close());
await app.close();
```

**17.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class MatchGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage("queue")
  async queue(@ConnectedSocket() client: Socket) {
    await client.join("lobby");
    return true;
  }

  @SubscribeMessage("start-match")
  async start(@MessageBody() match: string) {
    this.server.in("lobby").socketsJoin(match);
    this.server.in("lobby").socketsLeave("lobby");
    const players = await this.server.in(match).fetchSockets();
    this.server.to(match).emit("match-started", { match, players: players.length });
    return players.length;
  }

  @SubscribeMessage("end-match")
  end(@MessageBody() match: string) {
    this.server.in(match).disconnectSockets();
  }
}

@Module({ providers: [MatchGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const players = await Promise.all(
  ["p1", "p2"].map(async (name) => {
    const socket = io(url, { transports: ["websocket"] });
    socket.on("match-started", (m: unknown) => console.log(`${name}:`, m));
    socket.on("disconnect", (reason: string) => console.log(`${name} disconnected: ${reason}`));
    await socket.emitWithAck("queue");
    return socket;
  }),
);
const admin = io(url, { transports: ["websocket"] });
console.log("players moved:", await admin.emitWithAck("start-match", "match-7"));
admin.emit("end-match", "match-7");
await new Promise((resolve) => setTimeout(resolve, 100));
console.log("admin still connected:", admin.connected);
[...players, admin].forEach((s) => s.close());
await app.close();
```

### Рівень 3. Помилки, pipes, guards

**18.** Що виведе програма?

```ts
import { Module, NotFoundException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway()
class OrdersGateway {
  @SubscribeMessage("order")
  order(@MessageBody() id: number) {
    if (id === 1) throw new NotFoundException(`order ${id} not found`);
    if (id === 2) throw new WsException(`order ${id} not found`);
    if (id === 3) throw new WsException({ code: "NOT_FOUND", id });
    return { id };
  }
}

@Module({ providers: [OrdersGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("exception", (e: unknown) => console.log("exception:", JSON.stringify(e)));
for (const id of [1, 2, 3, 4]) {
  try {
    console.log("ack:", JSON.stringify(await socket.timeout(150).emitWithAck("order", id)));
  } catch {
    console.log("no ack for", id);
  }
}
socket.close();
await app.close();
```

**19.** Що виведе програма?

```ts
import { Module, UsePipes, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { IsInt, Max, Min } from "class-validator";
import { io } from "socket.io-client";

class RateDto {
  @IsInt()
  @Min(1)
  @Max(5)
  stars: number;
}

@WebSocketGateway()
class ReviewsGateway {
  @SubscribeMessage("rate")
  @UsePipes(new ValidationPipe())
  rate(@MessageBody() dto: RateDto) {
    return `rated ${dto.stars}`;
  }
}

@Module({ providers: [ReviewsGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("exception", (e: { message: string }) => console.log("exception:", e.message));
console.log(await socket.emitWithAck("rate", { stars: 4 }));
socket.emit("rate", { stars: 10 });
await new Promise((resolve) => setTimeout(resolve, 100));
socket.close();
await app.close();
```

**20.** Що виведе програма?

```ts
import { ArgumentsHost, Catch, ExceptionFilter, Module, UseFilters } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { BaseWsExceptionFilter, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@Catch()
class EverywhereFilter implements ExceptionFilter {
  catch(_exception: unknown, host: ArgumentsHost) {
    console.log("APP_FILTER called for", host.getType());
  }
}

@Catch()
class LoggingWsFilter extends BaseWsExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("gateway filter:", (exception as Error).message);
    super.catch(exception, host);
  }
}

@WebSocketGateway()
class GlobalGateway {
  @SubscribeMessage("fail")
  fail() {
    throw new Error("disk full");
  }
}

@WebSocketGateway({ namespace: "filtered" })
@UseFilters(LoggingWsFilter)
class FilteredGateway {
  @SubscribeMessage("fail")
  fail() {
    throw new Error("disk full");
  }
}

@Module({ providers: [GlobalGateway, FilteredGateway, { provide: APP_FILTER, useClass: EverywhereFilter }] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
for (const path of ["", "/filtered"]) {
  const socket = io(`${url}${path}`, { transports: ["websocket"] });
  socket.on("exception", (e: { message: string }) => console.log(`client ${path || "/"} exception:`, e.message));
  socket.emit("fail");
  await new Promise((resolve) => setTimeout(resolve, 50));
  socket.close();
}
await app.close();
```

**21.** Що виведе програма?

```ts
import { CanActivate, ExecutionContext, Injectable, Module, UseGuards } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@Injectable()
class GlobalLogGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log("APP_GUARD:", context.getType(), context.switchToWs().getPattern());
    return true;
  }
}

@Injectable()
class PremiumGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    return context.switchToWs().getClient<Socket>().handshake.auth.plan === "premium";
  }
}

@WebSocketGateway()
class VideoGateway {
  @SubscribeMessage("stream-hd")
  @UseGuards(PremiumGuard)
  hd() {
    return "hd stream";
  }
}

@Module({ providers: [VideoGateway, { provide: APP_GUARD, useClass: GlobalLogGuard }] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
for (const plan of ["premium", "free"]) {
  const socket = io(url, { auth: { plan }, transports: ["websocket"] });
  socket.on("exception", (e: { message: string }) => console.log(`${plan} exception:`, e.message));
  try {
    console.log(`${plan}:`, await socket.timeout(150).emitWithAck("stream-hd"));
  } catch {
    console.log(`${plan}: no ack`);
  }
  socket.close();
}
await app.close();
```

**22.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, OnGatewayInit, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

@WebSocketGateway()
class WalletGateway implements OnGatewayInit {
  afterInit(server: Server) {
    server.use((socket, next) => {
      if (socket.handshake.auth.token !== "valid") return next(new Error("invalid token"));
      socket.data.userId = 42;
      next();
    });
  }

  @SubscribeMessage("balance")
  balance(@ConnectedSocket() client: Socket) {
    console.log("balance handled for", client.data.userId);
    return 100;
  }
}

@Module({ providers: [WalletGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const attacker = io(url, { auth: { token: "forged" }, transports: ["websocket"] });
attacker.on("connect_error", (e: Error) => console.log("attacker:", e.message));
attacker.emit("balance");
const owner = io(url, { auth: { token: "valid" }, transports: ["websocket"] });
console.log("owner:", await owner.emitWithAck("balance"));
await new Promise((resolve) => setTimeout(resolve, 100));
attacker.close();
owner.close();
await app.close();
```

**23.** Що виведе програма?

```ts
import { ArgumentMetadata, Injectable, Module, PipeTransform, UsePipes } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

@Injectable()
class TracePipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata) {
    console.log(`pipe: type=${metadata.type} data=${metadata.data ?? "-"} metatype=${metadata.metatype?.name} value=${typeof value}`);
    return value;
  }
}

@WebSocketGateway()
class TraceGateway {
  @SubscribeMessage("trace")
  @UsePipes(TracePipe)
  trace(@MessageBody("text") text: string, @ConnectedSocket() client: Socket) {
    return `${text} from ${client.constructor.name}`;
  }
}

@Module({ providers: [TraceGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
console.log(await socket.emitWithAck("trace", { text: "hi" }));
socket.close();
await app.close();
```

**24.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { io } from "socket.io-client";

@WebSocketGateway()
class LegacyStatusGateway {
  @SubscribeMessage("status")
  status() {
    console.log("legacy handler ran");
    return "legacy";
  }
}

@WebSocketGateway()
class NewStatusGateway {
  @SubscribeMessage("status")
  status() {
    console.log("new handler ran");
    return "new";
  }
}

@Module({ providers: [LegacyStatusGateway, NewStatusGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("status", (s: string) => console.log("event:", s));
socket.emit("status", (s: string) => console.log("ack:", s));
await new Promise((resolve) => setTimeout(resolve, 100));
socket.close();
await app.close();
```

### Рівень 4. Серіалізація, scope, `ws`

**25.** Що виведе програма?

```ts
import { ClassSerializerInterceptor, Module, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConnectedSocket, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Exclude } from "class-transformer";
import { Server, Socket } from "socket.io";
import { io } from "socket.io-client";

class Account {
  id = 7;
  email = "ann@example.com";

  @Exclude()
  passwordHash = "$argon2id$...";
}

@WebSocketGateway()
@UseInterceptors(ClassSerializerInterceptor)
class AccountGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage("account")
  account() {
    return new Account();
  }

  @SubscribeMessage("account-broadcast")
  broadcast(@ConnectedSocket() client: Socket) {
    this.server.emit("account-updated", new Account());
  }
}

@Module({ providers: [AccountGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const socket = io(await app.getUrl(), { transports: ["websocket"] });
socket.on("account-updated", (a: unknown) => console.log("broadcast:", a));
console.log("ack:", await socket.emitWithAck("account"));
socket.emit("account-broadcast");
await new Promise((resolve) => setTimeout(resolve, 50));
socket.close();
await app.close();
```

**26.** Що виведе програма?

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory, REQUEST } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { Socket } from "socket.io";
import { io } from "socket.io-client";

let gateways = 0;

@Injectable({ scope: Scope.REQUEST })
class RateWindow {
  private sent = 0;

  constructor(@Inject(REQUEST) private readonly client: Socket) {}

  hit() {
    this.sent++;
    return this.sent <= 2;
  }
}

@WebSocketGateway()
class SpamGateway {
  readonly instance = ++gateways;

  constructor(private readonly window: RateWindow) {}

  @SubscribeMessage("post")
  post() {
    return this.window.hit() ? `posted (gateway ${this.instance})` : `rate limited (gateway ${this.instance})`;
  }
}

@Module({ providers: [SpamGateway, RateWindow] })
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(0);
const url = await app.getUrl();
const ann = io(url, { transports: ["websocket"] });
const bob = io(url, { transports: ["websocket"] });
for (let i = 0; i < 3; i++) console.log("ann", await ann.emitWithAck("post"));
console.log("bob", await bob.emitWithAck("post"));
ann.close();
bob.close();
await app.close();
```

**27.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { WsAdapter } from "@nestjs/platform-ws";

@WebSocketGateway({ path: "/game" })
class GameGateway {
  @SubscribeMessage("move")
  move(@MessageBody() data: { requestId: number; delay: number }) {
    return new Promise((resolve) => setTimeout(() => resolve({ event: "moved", data: data.requestId }), data.delay));
  }
}

@Module({ providers: [GameGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useWebSocketAdapter(new WsAdapter(app));
await app.listen(0);
const socket = new WebSocket(`${(await app.getUrl()).replace("http", "ws")}/game`);
socket.onmessage = (message) => console.log("got", String(message.data));
await new Promise((resolve) => (socket.onopen = resolve));
socket.send(JSON.stringify({ event: "move", data: { requestId: 1, delay: 60 } }));
socket.send(JSON.stringify({ event: "move", data: { requestId: 2, delay: 10 } }));
await new Promise((resolve) => setTimeout(resolve, 150));
socket.close();
await app.close();
```

**28.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { WsAdapter } from "@nestjs/platform-ws";

@WebSocketGateway({ path: "/files" })
class FilesGateway {
  @SubscribeMessage("upload")
  upload() {
    return { event: "uploaded", data: "ok" };
  }
}

@Module({ providers: [FilesGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useWebSocketAdapter(new WsAdapter(app, { maxPayload: 1_000 }));
await app.listen(0);
const socket = new WebSocket(`${(await app.getUrl()).replace("http", "ws")}/files`);
socket.onmessage = (message) => console.log("got", String(message.data));
socket.onclose = (event) => console.log("closed with code", event.code);
await new Promise((resolve) => (socket.onopen = resolve));
socket.send(JSON.stringify({ event: "upload", data: "x".repeat(100) }));
await new Promise((resolve) => setTimeout(resolve, 50));
socket.send(JSON.stringify({ event: "upload", data: "x".repeat(5_000) }));
await new Promise((resolve) => setTimeout(resolve, 100));
await app.close();
```

**29.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { WsAdapter } from "@nestjs/platform-ws";

@WebSocketGateway({ path: "/legacy" })
class LegacyGateway {
  @SubscribeMessage("sum")
  sum(@MessageBody() numbers: number[]) {
    return { event: "sum", data: numbers.reduce((a, b) => a + b, 0) };
  }
}

@Module({ providers: [LegacyGateway] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useWebSocketAdapter(
  new WsAdapter(app, {
    messageParser: (raw) => {
      const [event, ...data] = String(raw).split(":");
      return { event, data: data.map(Number) };
    },
  }),
);
await app.listen(0);
const socket = new WebSocket(`${(await app.getUrl()).replace("http", "ws")}/legacy`);
socket.onmessage = (message) => console.log("got", String(message.data));
await new Promise((resolve) => (socket.onopen = resolve));
socket.send("sum:1:2:3");
socket.send(JSON.stringify({ event: "sum", data: [10] }));
await new Promise((resolve) => setTimeout(resolve, 100));
socket.close();
await app.close();
```

### Рівень 5. Питання

**30.** Коли обирати WebSocket, а коли Server-Sent Events чи опитування (polling)?

**31.** Чому перевірка токена в `handleConnection` недостатня і як правильно автентифікувати WebSocket-з'єднання?

**32.** Як масштабувати застосунок з WebSocket на кілька екземплярів?

**33.** Чому WebSocket не гарантує доставку повідомлень і як будувати надійні оновлення в реальному часі?

**34.** Чим відрізняються pipes, guards, interceptors і фільтри для шлюзів від HTTP-версій?

**35.** Як організувати код, щоб доменна логіка не залежала від WebSocket?

**36.** Коли використовувати окремий простір імен, кімнату чи окремий шлюз?

**37.** Як реалізувати «хто онлайн» для застосунку з кількома вкладками на користувача й кількома екземплярами сервера?

**38.** Що відбувається з WebSocket-з'єднаннями під час розгортання нової версії і як зробити це м'яко?

**39.** Які атаки й зловживання специфічні для WebSocket і як від них захиститися в Nest?

### Рівень 6. Практика

**40.** Напишіть шлюз «індикатор набору тексту» в просторі імен `typing`: повідомлення `join` (назва кімнати) приєднує сокет, `typing` з `{ room, isTyping }` надсилає іншим у кімнаті подію `typing` з `{ user, isTyping }` (ім'я з `handshake.auth.name`), відправник свою подію не отримує. Перевірте трьома клієнтами: ann і bob в кімнаті `doc-1`, eve — в `doc-2`; ann починає й закінчує набір.

**41.** Напишіть шлюз з автентифікацією в `server.use()`: токени `t-ann` → `{ id: 1, name: "ann" }` і `t-bob` → `{ id: 2, name: "bob" }` (з мапи), користувача кладіть у `socket.data.user` і приєднуйте до кімнати `user:<id>`. HTTP-маршрут `POST /notify/:userId` з тілом `{ text }` надсилає подію `notification` у кімнату користувача й повертає кількість сокетів у ній. Перевірте: ann з двох пристроїв, bob з одного, клієнт з поганим токеном; сповіщення для ann.

**42.** Напишіть `WsValidationPipe` — підклас `ValidationPipe` з `transform: true`, `whitelist: true` і `exceptionFactory`, що повертає `WsException({ code: "VALIDATION", errors })`, де `errors` — масив рядків `<поле>: <повідомлення>`. Застосуйте його до обробника `create-room` з DTO (`name` — рядок 3–20 символів, `capacity` — ціле від 2 до 50). Перевірте коректний запит (з зайвим полем `admin`) і некоректний.

**43.** Напишіть фільтр `DomainToWsFilter`, що перекладає HTTP-винятки зі спільних сервісів у формат WebSocket: для `HttpException` надсилає клієнту подію `exception` з `{ status: "error", code: <status-код>, message }`, а все інше передає `BaseWsExceptionFilter`. Сервіс `TicketsService.book(id)` кидає `NotFoundException` для id 0, `ConflictException` для id 1 і `Error` для id 2. Перевірте всі три випадки й успішний.

**44.** Напишіть шлюз з лімітом частоти: guard `WsThrottleGuard` дозволяє не більше 3 повідомлень `chat` на клієнта за 1 секунду (лічильник у `Map` за `client.data.userId`, що виставляється в `server.use()` з `auth.userId`), понад ліміт кидає `WsException("slow down")`. Ліміт рахується за користувачем, тож перепідключення його не скидає. Перевірте: 5 повідомлень, потім перепідключення того самого користувача й ще одне повідомлення.

**45.** Напишіть шлюз «спільний лічильник» з надійним відновленням: сервер зберігає масив змін `{ seq, delta }`, повідомлення `increment` додає зміну й надсилає всім подію `changed` з `{ seq, value }`, а `sync` з `{ afterSeq }` повертає всі зміни після вказаного номера й поточне значення. Змоделюйте клієнта, що відключився, поки інший зробив дві зміни, і після перепідключення догрузив пропущене.

**46.** Напишіть інтеграційний тест шлюзу через `Test.createTestingModule` з підміною сервісу: шлюз `WeatherGateway` має обробник `forecast` з `@MessageBody("city")`, що повертає `await this.weather.forecast(city)`. Підмініть `WeatherService` об'єктом, що повертає `{ city, temp: 21 }`, запустіть застосунок на випадковому порту, підключіться клієнтом і перевірте відповідь; окремо викличте метод шлюзу напряму, без сокета.

**47.** Напишіть шлюз на `WsAdapter` з шляхом `/rpc`, що реалізує запит-відповідь з `requestId`: обробник `call` отримує `{ requestId, method, params }`, викликає метод з об'єкта `methods` (`add` — сума, `slow` — повертає `"done"` через 50 мс) і повертає подію `result` з `{ requestId, result }` або `error` з `{ requestId, message }` для невідомого методу. На клієнті зберіть `Map` очікуваних запитів і зіставляйте відповіді. Надішліть `slow`, `add` і невідомий метод одночасно.

**48.** Напишіть interceptor `AckEnvelopeInterceptor`, що загортає результат обробника в `{ ok: true, data }`, а будь-яку помилку — в підтвердження `{ ok: false, error }`, де `error` — повідомлення `WsException` чи `"internal"` для решти. Так клієнт отримує помилку в тій самій відповіді, на яку чекає `emitWithAck`. Перевірте на успішному обробнику, `WsException` і звичайній помилці.

**49.** Напишіть шлюз присутності, що враховує кілька вкладок: при з'єднанні сокет додається до множини з'єднань користувача (`auth.userId`), і лише перше з'єднання розсилає всім подію `presence` з `{ userId, online: true }`; при відключенні — лише останнє з'єднання розсилає `{ userId, online: false }`. Перевірте: ann відкриває дві вкладки, bob — одну, потім ann закриває вкладки по одній.

**50.** Напишіть шлюз на `WsAdapter` з автентифікацією під час рукостискання: опція `verifyClient` шлюзу перевіряє токен у query-рядку (`?token=secret`) і заголовок `Origin` (дозволено лише `https://app.example.com`), відхиляючи з'єднання з кодом 401 чи 403. Підключіться через бібліотеку `ws` (вона дозволяє задати `Origin`) трьома клієнтами: правильним, без токена й з чужого сайту.

### Відповіді

1. Результат:

   ```text
   ▶ connect_error: websocket error
   ▶ connected: false
   ```
   Шлюз не зареєстровано в `providers`, тож Nest його не створює. А сервер socket.io адаптер створює лише для шлюзів: без жодного шлюзу HTTP-сервер не обробляє WebSocket-рукостискання, і клієнт отримує `connect_error` без пояснень. Помилка в стартовому лозі відсутня — легко шукати причину не там (CORS, проксі, порт).

2. Результат:

   ```text
   ▶ null → timeout
   ▶ false → false
   ▶ empty → ""
   ▶ x → "x"
   ```
   Лише `null` і `undefined` означають «не відповідати». `false` і порожній рядок — звичайні значення, і клієнт отримує їх як підтвердження. Обробник, що повертає `null` як «немає даних», залишає клієнта без відповіді до таймауту, тож «порожню» відповідь краще передавати явно (`{ found: false }`).

3. `▶ ack: { greeting: 'hi bob', all: { name: 'bob' } }`. Повернене значення — це підтвердження, а не подія: клієнт, що надіслав `emit` без колбека, нічого не отримує, і слухач `on("greet")` на клієнті не спрацьовує. Відповідь приходить лише тому виклику, що чекає підтвердження. Щоб отримати відповідь як подію, обробник повертає `{ event: "greet", data }`.

4. `▶ ack: { status: 'received', file: 'photo.jpg' }`. З `@Ack()` Nest не надсилає повернене значення — підтвердженням керує обробник. Але підтвердження в socket.io одноразове: другий виклик `ack` ігнорується. Щоб повідомити про завершення обробки пізніше, надсилають окрему подію (`client.emit("upload.processed", ...)`).

5. Результат:

   ```text
   ▶ progress 33%
   ▶ progress 66%
   ▶ progress 99%
   ▶ ack: 33
   ```
   Observable з `{ event, data }` надсилає подію на кожне значення — так передають прогрес. Observable з простими значеннями на запит з підтвердженням дає лише одне підтвердження з першим значенням: решту нікуди надіслати, бо ack одноразовий.

6. Результат:

   ```text
   ▶ phone: { you: 'phone', online: 1 }
   ▶ laptop: { you: 'laptop', online: 2 }
   ▶ online after disconnect: 1
   ▶ online after disconnect: 0
   ```
   `handleConnection` викликається для кожного з'єднання, `handleDisconnect` — при його закритті. `handshake.query` містить параметри підключення. Шлюз — singleton, тож поле `connected` спільне для всіх клієнтів; але це пам'ять одного процесу — на кількох екземплярах кожен рахує лише своїх.

7. Результат:

   ```text
   ▶ /reports: Invalid namespace
   ▶ / : public stats
   ▶ /admin: admin stats
   ```
   Однакова назва події в різних просторах імен — різні обробники: клієнт простору `/admin` потрапляє лише в `AdminGateway`. Підключення до простору імен, для якого немає шлюзу, socket.io відхиляє з помилкою `Invalid namespace`. Простори імен часто використовують для розділення ролей (`/admin`) з окремою автентифікацією в проміжному обробнику кожного.

8. Результат:

   ```text
   ▶ careful: cancelled
   ▶ silent: no answer: operation has timed out
   ```
   Підтвердження працюють в обидва боки: сервер може надіслати клієнту подію й чекати відповіді (`client.timeout(ms).emitWithAck`), а клієнт відповідає останнім аргументом-колбеком слухача. Без таймауту сервер чекав би вічно на клієнта, що не відповідає, тож `timeout` обов'язковий. Обробник при цьому лишається відкритим, поки не прийде відповідь, — довгі діалоги краще будувати як окремі події.

9. Результат:

   ```text
   ▶ rooms incl. own id: 3
   ▶ disconnecting, rooms: [ 'game-1', 'chat-1' ]
   ▶ handleDisconnect, rooms: 0
   ```
   Кожен сокет одразу перебуває в кімнаті зі своїм `id`, тож після приєднання до двох кімнат їх три. На момент `handleDisconnect` сокет уже вийшов з усіх кімнат — тут не дізнатися, кого сповістити про вихід гравця. Для цього є подія сокета `disconnecting`: вона спрацьовує раніше, коли кімнати ще на місці.

10. Результат:

   ```text
   ▶ server: feed stopped
   ▶ received before close: 4
   ▶ produced after client left: 0
   ```
   Nest відписується від Observable, коли клієнт відключається (`finalize` спрацьовує одразу), тож нескінченний потік не продовжує працювати для «мертвого» сокета. Але відписатися від потоку, не розриваючи з'єднання, клієнт не може — для «підписатися/відписатися» на живому з'єднанні використовують кімнати (`join`/`leave`) і окреме джерело подій.

11. Результат:

   ```text
   ▶ tenant-x: Invalid namespace
   ▶ acme: /tenant-1
   ▶ globex: /tenant-42
   ```
   Простір імен можна задати регулярним виразом — так роблять динамічні простори імен на кшталт «один на тенанта». Один шлюз обслуговує всі збіги, а конкретний простір доступний як `client.nsp.name`. Рядок, що не збігся з виразом, відхиляється як невідомий простір імен.

12. Результат:

   ```text
   ▶ bob ← A from ann
   ▶ ann ← B from ann
   ▶ bob ← B from ann
   ```
   `client.to(room)` надсилає всім у кімнаті, **крім** відправника, а `server.to(room)` — усім, включно з ним. Для «показати іншим мій хід» — перший варіант; для «оновити стан дошки в усіх», коли відправник теж має отримати підтверджений сервером стан, — другий.

13. Результат:

   ```text
   ▶ before reconnect: 1
   ▶ after reconnect: 0
   ```
   Членство в кімнатах прив'язане до сокета на сервері. Після відключення сокет видаляється з усіх кімнат, а перепідключення — це новий сокет з новим `id` і без кімнат. Клієнт має повторно приєднуватися (у слухачі `connect`), а сервер — не розраховувати, що кімнати переживуть обрив зв'язку.

14. Результат:

   ```text
   ▶ ann phone ← 2: lunch?
   ▶ ann laptop ← 2: lunch?
   ```
   Кімната `user:<id>` об'єднує всі з'єднання одного користувача — телефон, ноутбук, кілька вкладок. Повідомлення «користувачу» надсилається в його кімнату, а не на конкретний `socket.id`, який змінюється з кожним перепідключенням і не охоплює інші пристрої.

15. Результат:

   ```text
   ▶ vip ← broadcast
   ▶ regular ← broadcast
   ▶ regular ← except vip
   ▶ sender ← except vip
   ```
   `client.broadcast.emit` — усім, крім відправника. `server.except(room).emit` — усім, крім учасників кімнати, включно з відправником. Комбінації `to`, `except` і `broadcast` дозволяють точно задати адресатів без ручного перебору сокетів.

16. `▶ ann ← NestJS gateways`. `to()` приймає кілька кімнат, і socket.io надсилає повідомлення об'єднанню їхніх учасників, кожному сокету — один раз. Ann підписана на обидва теги допису, але отримує його одноразово. Ручний цикл `for (tag of tags) server.to(tag).emit(...)` дав би дублікати.

17. Результат:

   ```text
   ▶ p1: { match: 'match-7', players: 2 }
   ▶ p2: { match: 'match-7', players: 2 }
   ▶ players moved: 2
   ▶ p1 disconnected: io server disconnect
   ▶ p2 disconnected: io server disconnect
   ▶ admin still connected: true
   ```
   Сервер керує кімнатами чужих сокетів без їхньої участі: `in(room).socketsJoin()` і `socketsLeave()` переводять усіх учасників однієї кімнати в іншу, `fetchSockets()` повертає їх (з адаптером — з усіх екземплярів), `disconnectSockets()` відключає. Клієнт бачить причину `io server disconnect` — і після неї socket.io-client **не** перепідключається сам, на відміну від обриву мережі. Порядок рядків тут визначає мережа: `players moved` прийшов після подій гравцям, бо підтвердження надсилається після повернення з обробника.

18. Результат:

   ```text
   ▶ exception: {"status":"error","message":"Internal server error","cause":{"pattern":"order","data":1}}
   ▶ no ack for 1
   ▶ exception: {"status":"error","message":"order 2 not found","cause":{"pattern":"order","data":2}}
   ▶ no ack for 2
   ▶ exception: {"code":"NOT_FOUND","id":3}
   ▶ no ack for 3
   ▶ ack: {"id":4}
   ```
   `HttpException` у шлюзі не перекладається — клієнт бачить «Internal server error». `WsException` з рядком дає стандартну структуру з `cause`, а з об'єктом — сам об'єкт без обгортки. В усіх випадках помилки клієнт не отримує підтвердження: помилка приходить окремою подією `exception`.

19. Результат:

   ```text
   ▶ rated 4
   ▶ exception: Internal server error
   ```
   `ValidationPipe` кидає `BadRequestException`, а для шлюзу це не `WsException` — клієнт отримує «Internal server error» без жодних деталей про те, що не так. Для шлюзів pipe налаштовують з `exceptionFactory`, що повертає `WsException` з повідомленнями валідації.

20. Результат:

   ```text
   ▶ client / exception: Internal server error
   ▶ gateway filter: disk full
   ▶ client /filtered exception: Internal server error
   ```
   Глобальний фільтр (`APP_FILTER`) не викликається для шлюзів зовсім, і помилка йде клієнту стандартною дорогою. Фільтр, прив'язаний `@UseFilters` до шлюзу, працює; наслідуючи `BaseWsExceptionFilter` і викликаючи `super.catch`, він додає логування, не змінюючи відповіді клієнту.

21. Результат:

   ```text
   ▶ APP_GUARD: ws stream-hd
   ▶ premium: hd stream
   ▶ APP_GUARD: ws stream-hd
   ▶ free exception: Forbidden resource
   ▶ free: no ack
   ```
   Глобальні guards (`APP_GUARD`) застосовуються до шлюзів — на відміну від глобальних фільтрів. `ExecutionContext.getType()` для них — `"ws"`, тож глобальний guard, написаний для HTTP (з `switchToHttp().getRequest()`), у шлюзі зламається; такі guards перевіряють тип контексту. Guard, що повернув `false`, дає клієнту `exception` з «Forbidden resource».

22. Результат:

   ```text
   ▶ attacker: invalid token
   ▶ balance handled for 42
   ▶ owner: 100
   ```
   Проміжний обробник у `server.use()` виконується під час рукостискання, до встановлення з'єднання. Відхилене з'єднання не встановлюється взагалі: клієнт отримує `connect_error`, а повідомлення, яке він намагався надіслати, лишається в буфері клієнта й до сервера не доходить. Це, на відміну від `handleConnection`, справжні ворота.

23. Результат:

   ```text
   ▶ pipe: type=custom data=- metatype=Socket value=object
   ▶ pipe: type=body data=text metatype=String value=string
   ▶ hi from Socket
   ```
   Pipe на рівні методу отримує кожен параметр. Тіло повідомлення приходить з `type` `"body"` і назвою поля в `data`, а `@ConnectedSocket()` — з `type` `"custom"`. Pipe, що перетворює все підряд (наприклад, «обрізати пробіли в рядках» чи «замінити null»), має перевіряти `metadata.type`, інакше зіпсує сокет.

24. Результат:

   ```text
   ▶ legacy handler ran
   ▶ new handler ran
   ▶ ack: legacy
   ```
   Два шлюзи в одному просторі імен з однаковою подією не конфліктують при старті: Nest підписує на подію обидва обробники, і обидва виконуються. Але підтвердження одноразове — клієнт отримує лише першу відповідь, а друга губиться мовчки. Назви подій у просторі імен мають бути унікальними, як маршрути в HTTP.

25. Результат:

   ```text
   ▶ ack: { id: 7, email: 'ann@example.com' }
   ▶ broadcast: { id: 7, email: 'ann@example.com', passwordHash: '$argon2id$...' }
   ```
   Interceptors бачать лише повернене значення. `server.emit` надсилає екземпляр класу повз `ClassSerializerInterceptor`, socket.io серіалізує його як звичайний об'єкт, і поле з хешем пароля йде всім підключеним клієнтам. Особливо небезпечно саме при широкомовленні: одна помилка — витік до всіх. Перед `emit` об'єкт перетворюють через `instanceToPlain`.

26. Результат:

   ```text
   ▶ ann posted (gateway 1)
   ▶ ann posted (gateway 1)
   ▶ ann rate limited (gateway 1)
   ▶ bob posted (gateway 2)
   ```
   Request-scoped залежність у шлюзі живе стільки ж, скільки з'єднання, і шлюз, що від неї залежить, теж створюється на кожне з'єднання. Тож лічильник Ann накопичується між її повідомленнями, а Bob має власний. Так тримають стан «на з'єднання» без ручних мап `socket.id → стан`. Але такий ліміт скидається з перепідключенням — для захисту від зловмисника ліміт рахують за користувачем чи IP у спільному сховищі.

27. Результат:

   ```text
   ▶ got {"event":"moved","data":2}
   ▶ got {"event":"moved","data":1}
   ```
   `WsAdapter` обробляє повідомлення одного клієнта паралельно й надсилає відповідь, щойно вона готова: швидша відповідь на друге повідомлення прийшла першою. Без механізму підтверджень клієнт зіставляє відповідь із запитом сам — за ідентифікатором у даних.

28. Результат:

   ```text
   ▶ got {"event":"uploaded","data":"ok"}
   ▶ closed with code 1009
   ```
   `maxPayload` обмежує розмір одного повідомлення від клієнта. Перевищення не дає помилки в обробнику, а розриває з'єднання з кодом 1009 («Message Too Big»). Без обмеження один клієнт міг би надіслати повідомлення на сотні мегабайтів і вичерпати пам'ять сервера.

29. `▶ got {"event":"sum","data":6}`. `messageParser` перетворює вхідне повідомлення у формат `{ event, data }` — так підключають клієнтів зі старим чи чужим протоколом. Парсер замінює стандартний JSON-формат повністю: JSON-повідомлення тепер теж проходить через нього, перетворюється на подію з назвою `{"event"` і ніким не обробляється. Відповіді ж і далі надсилаються як JSON.

30. Опитування (клієнт питає раз на N секунд) — найпростіше, працює скрізь, кешується і масштабується як звичайний HTTP; добре, коли затримка в секунди прийнятна, а оновлення рідкісні (статус замовлення, нові листи раз на хвилину). SSE (`@Sse` у Nest) — односпрямований потік сервер → клієнт поверх звичайного HTTP: автоматичне перепідключення з `Last-Event-ID`, проходить через проксі й HTTP/2, автентифікація як у звичайному запиті; добре для сповіщень, прогресу, стрічок, котирувань, коли клієнт надсилає дії звичайними HTTP-запитами. WebSocket — двосторонній канал з мінімальними накладними витратами на повідомлення; потрібен, коли клієнт часто надсилає дані в реальному часі (чат з індикатором набору, ігри, спільне редагування, курсори), або коли потрібні кімнати й складна маршрутизація повідомлень. Ціна WebSocket — окремий стан з'єднань, власна автентифікація, складніше масштабування (липкі сесії, pub/sub-адаптер), окремі правила помилок і моніторингу.

31. Nest не чекає на завершення асинхронного `handleConnection` перед обробкою повідомлень: поки триває перевірка токена (запит до бази, перевірка підпису з отриманням ключів), клієнт уже надсилає повідомлення, і вони обробляються; відключення відбувається пізніше. Правильно: перевіряти в проміжному обробнику рукостискання (socket.io `server.use()` в `afterInit`, для `ws` — `verifyClient`), де відхилене з'єднання не встановлюється взагалі, і класти користувача в `socket.data`; на обробниках — guards, що перевіряють наявність користувача й права на конкретну дію. Токен передавати в `auth` рукостискання (socket.io) чи в cookie, не в query-рядку (потрапляє в логи проксі). Окремо обробляти термін дії: з'єднання живе довше за токен — потрібен таймер, що відключає сокет на `exp`, або протокол оновлення токена з повторною перевіркою; при відкликанні сесії (вихід, бан) — відключати сокети користувача через кімнату `user:<id>`.

32. Проблеми: кожен процес знає лише своїх клієнтів, тож широкомовлення й повідомлення в кімнати не доходять до клієнтів інших процесів; стан у пам'яті (присутність, лічильники) розходиться; socket.io з HTTP long-polling потребує, щоб усі запити клієнта йшли в той самий процес. Рішення: адаптер socket.io на спільному каналі (Redis pub/sub, Redis Streams, Postgres) — `server.to(room).emit` публікується, і кожен процес доставляє своїм; липкі сесії на балансувальнику або лише транспорт `websocket`; стан — у Redis чи базі; для `ws` — власна схема pub/sub. Також: балансувальник має підтримувати `Upgrade` і довгі з'єднання (таймаути простою), а розгортання — завершувати з'єднання м'яко (клієнти перепідключаються до інших екземплярів; `gracefulShutdown`). Ємність рахують у кількості одночасних з'єднань на процес (пам'ять на сокет, дескриптори файлів), а не в запитах за секунду.

33. Повідомлення, надіслане сокету, що саме відключився (мобільна мережа, сон пристрою, розгортання сервера, перевантажений клієнт), губиться: socket.io буферизує лише на клієнті вихідні повідомлення, а сервер не зберігає вхідні для відсутніх клієнтів; підтвердження є лише для повідомлень клієнт → сервер з ack. Надійна схема: джерело правди — база; кожна зміна має монотонний ідентифікатор чи версію; WebSocket лише сповіщає про зміну (з ідентифікатором), а клієнт, помітивши пропуск чи після перепідключення, догружає зміни «після останнього відомого id» через HTTP чи спеціальне повідомлення; операції клієнта ідемпотентні (з `requestId`), щоб повтор після обриву не дублював дію. Для критичних повідомлень (чат) — зберігати їх і позначати прочитання, а не покладатися на доставку в момент надсилання. Socket.io має опцію відновлення стану з'єднання (connection state recovery) на короткий проміжок, але вона не замінює догрузки з бази.

34. Механізм той самий — шлюзи використовують ту саму ланку обробки, що й контролери, з `ExecutionContext` типу `"ws"` (`switchToWs()`: `getClient`, `getData`, `getPattern`). Відмінності: помилки мають бути `WsException`, інакше клієнт бачить «Internal server error» — це стосується і `BadRequestException` з `ValidationPipe`, і `ForbiddenException` з guards, і `HttpException` з сервісів; guard, що повернув `false`, дає `WsException("Forbidden resource")`; глобальні pipes, guards й interceptors (`useGlobal*`, `APP_*`) застосовуються до шлюзів, а глобальні фільтри — ні, фільтри прив'язують `@UseFilters` на шлюзі чи методі; помилка надходить клієнту подією `exception`, а не в підтвердження; interceptors бачать лише повернене значення, а не `client.emit`; middleware Nest (`MiddlewareConsumer`) до WebSocket-повідомлень не застосовується — його роль виконує проміжний обробник бібліотеки (`server.use`). Спільні для HTTP і WS guards та interceptors мають перевіряти `context.getType()`.

35. Шлюз — тонкий транспортний шар, як контролер: розбирає повідомлення, перевіряє права, викликає сервіс і перетворює результат у відповідь чи подію. Доменні сервіси не впроваджують шлюз і не знають про сокети й кімнати: вони публікують доменні події (через `@nestjs/event-emitter` чи шину) або повертають результат. Окремий «notifier» (шлюз чи сервіс поруч із ним) слухає доменні події й вирішує, кому що надіслати (`to("user:" + id)`, `to("order:" + id)`), серіалізуючи дані через ті самі DTO, що й HTTP. Так та сама дія доступна через HTTP, WS, чергу, CLI; тести сервісів не потребують сокетів; зміна транспорту (socket.io → `ws`, SSE) зачіпає лише крайній шар; а при кількох екземплярах доменна подія може йти через спільну шину, і кожен екземпляр сповіщає своїх клієнтів.

36. Простір імен — окремий «застосунок» на тому самому з'єднанні: свої обробники, свої проміжні обробники (автентифікація, наприклад суворіша для `/admin`), свої кімнати; клієнт підключається до нього явно, і одне фізичне з'єднання мультиплексує кілька просторів. Підходить для різних ролей чи підсистем (`/chat`, `/admin`, `/tenant-<id>`). Кімната — динамічна група сокетів усередині простору для адресації повідомлень: документ, гра, тема, користувач; приєднання й вихід — серверні операції, клієнт не бачить кімнат і не може надіслати в кімнату сам. Окремий шлюз — це лише організація коду: кілька шлюзів можуть ділити один простір імен (події мають бути унікальними) або кожен мати свій. Правило: права доступу й набір подій відрізняються — простір імен; змінюється лише «кому надсилати» — кімната; розростається код — ще один шлюз.

37. Присутність — властивість користувача, а не сокета: користувач онлайн, поки має хоча б одне з'єднання на будь-якому екземплярі. Тому зберігають лічильник чи множину з'єднань на користувача в спільному сховищі (Redis: `SADD presence:<userId> <socketId>` при з'єднанні, `SREM` при відключенні; користувач стає онлайн, коли множина з порожньої стала непорожньою, і офлайн — коли спорожніла), а подію `presence` розсилають через адаптер усім екземплярам. Аварійне падіння процесу не викликає `handleDisconnect`, тож записи мають мати TTL, який процес періодично подовжує (heartbeat), або записи групують за екземпляром і прибирають при його зникненні. Для відображення «був у мережі» окремо зберігають час останньої активності. Короткі обриви (перезавантаження сторінки) згладжують затримкою перед оголошенням «офлайн», щоб статус не блимав.

38. Старий процес зупиняється, і всі його з'єднання розриваються — тисячі клієнтів одночасно перепідключаються до нових екземплярів («thundering herd»), кожен проходить рукостискання й автентифікацію, приєднується до кімнат і догружає пропущене. М'який варіант: балансувальник перестає надсилати новим з'єднанням трафік на старий екземпляр (readiness-перевірка повертає «не готовий»), сервер викликає `app.close()` з увімкненими `enableShutdownHooks`, адаптер закриває з'єднання з нормальним кодом (з `WsAdapter` — `gracefulShutdown` і `gracePeriod`, щоб дочекатися обробки поточних повідомлень), а клієнти перепідключаються з випадковою затримкою й експоненційним відступом (у socket.io-client — `reconnectionDelay`, `randomizationFactor`). Сервер не повинен тримати стан, що втрачається з процесом: кімнати клієнт відновлює сам, дані — з бази. Нова версія має підтримувати старий протокол повідомлень, поки старі клієнти (відкриті вкладки) не оновилися.

39. Cross-Site WebSocket Hijacking: браузер надсилає cookies під час WebSocket-рукостискання з будь-якого сайту, а CORS-обмеження, як для `fetch`, тут не діють — якщо автентифікація на cookies, чужа сторінка відкриє з'єднання від імені користувача. Захист: перевіряти заголовок `Origin` (опція `cors.origin` шлюзу для socket.io, `verifyClient` для `ws`) або передавати токен явно в `auth`, а не покладатися на cookies. Вичерпання ресурсів: обмежити розмір повідомлень (`maxHttpBufferSize` у socket.io, `maxPayload` у `ws`), кількість з'єднань з адреси чи користувача, частоту повідомлень (guard з лічильником у спільному сховищі), кількість кімнат на сокет, тривалість з'єднання без автентифікації. Довіра до клієнта: кожне повідомлення валідувати (pipe з `WsException`), права перевіряти на кожну дію, а не лише при з'єднанні, не давати клієнту обирати кімнату без перевірки доступу до неї (`join` у `order:<id>` чужого замовлення). Витік даних: серіалізувати все, що надсилається через `emit`, і не надсилати внутрішні помилки.

40. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
   import { Socket } from "socket.io";
   import { io } from "socket.io-client";
   
   @WebSocketGateway({ namespace: "typing" })
   class TypingGateway {
     @SubscribeMessage("join")
     async join(@MessageBody() room: string, @ConnectedSocket() client: Socket) {
       await client.join(room);
       return true;
     }
   
     @SubscribeMessage("typing")
     typing(@MessageBody() message: { room: string; isTyping: boolean }, @ConnectedSocket() client: Socket) {
       client.to(message.room).emit("typing", { user: client.handshake.auth.name, isTyping: message.isTyping });
     }
   }
   
   @Module({ providers: [TypingGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   const connect = async (name: string, room: string) => {
     const socket = io(`${url}/typing`, { auth: { name }, transports: ["websocket"] });
     socket.on("typing", (e: unknown) => console.log(`${name} sees`, e));
     await socket.emitWithAck("join", room);
     return socket;
   };
   const ann = await connect("ann", "doc-1");
   const bob = await connect("bob", "doc-1");
   const eve = await connect("eve", "doc-2");
   ann.emit("typing", { room: "doc-1", isTyping: true });
   ann.emit("typing", { room: "doc-1", isTyping: false });
   await new Promise((resolve) => setTimeout(resolve, 100));
   [ann, bob, eve].forEach((s) => s.close());
   await app.close();
   ```

41. Один з розв'язків:

   ```ts
   import { Body, Controller, Module, Param, ParseIntPipe, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { OnGatewayInit, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
   import { Server } from "socket.io";
   import { io } from "socket.io-client";
   
   const tokens = new Map([
     ["t-ann", { id: 1, name: "ann" }],
     ["t-bob", { id: 2, name: "bob" }],
   ]);
   
   @WebSocketGateway()
   class NotificationsGateway implements OnGatewayInit {
     @WebSocketServer()
     server: Server;
   
     afterInit(server: Server) {
       server.use((socket, next) => {
         const user = tokens.get(socket.handshake.auth.token);
         if (!user) return next(new Error("unauthorized"));
         socket.data.user = user;
         socket.join(`user:${user.id}`);
         next();
       });
     }
   
     async notify(userId: number, text: string) {
       const room = `user:${userId}`;
       this.server.to(room).emit("notification", text);
       return (await this.server.in(room).fetchSockets()).length;
     }
   }
   
   @Controller("notify")
   class NotifyController {
     constructor(private readonly gateway: NotificationsGateway) {}
   
     @Post(":userId")
     async notify(@Param("userId", ParseIntPipe) userId: number, @Body("text") text: string) {
       return { delivered: await this.gateway.notify(userId, text) };
     }
   }
   
   @Module({ controllers: [NotifyController], providers: [NotificationsGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   const open = (label: string, token: string) => {
     const socket = io(url, { auth: { token }, transports: ["websocket"] });
     socket.on("notification", (text: string) => console.log(`${label} ← ${text}`));
     socket.on("connect_error", (e: Error) => console.log(`${label}: ${e.message}`));
     return socket;
   };
   const sockets = [open("ann phone", "t-ann"), open("ann laptop", "t-ann"), open("bob", "t-bob"), open("intruder", "t-x")];
   await new Promise((resolve) => setTimeout(resolve, 100));
   const res = await fetch(`${url}/notify/1`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "your order shipped" }) });
   console.log("http:", await res.json());
   await new Promise((resolve) => setTimeout(resolve, 50));
   sockets.forEach((s) => s.close());
   await app.close();
   ```

42. Один з розв'язків:

   ```ts
   import { Module, UsePipes, ValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { MessageBody, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
   import { IsInt, IsString, Length, Max, Min } from "class-validator";
   import { io } from "socket.io-client";
   
   class WsValidationPipe extends ValidationPipe {
     constructor() {
       super({
         transform: true,
         whitelist: true,
         exceptionFactory: (errors) =>
           new WsException({
             code: "VALIDATION",
             errors: errors.flatMap((e) => Object.values(e.constraints ?? {}).map((message) => `${e.property}: ${message}`)),
           }),
       });
     }
   }
   
   class CreateRoomDto {
     @IsString()
     @Length(3, 20)
     name: string;
   
     @IsInt()
     @Min(2)
     @Max(50)
     capacity: number;
   }
   
   @WebSocketGateway()
   class RoomsGateway {
     @SubscribeMessage("create-room")
     @UsePipes(WsValidationPipe)
     create(@MessageBody() dto: CreateRoomDto) {
       return { created: dto, isDto: dto instanceof CreateRoomDto };
     }
   }
   
   @Module({ providers: [RoomsGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const socket = io(await app.getUrl(), { transports: ["websocket"] });
   socket.on("exception", (e: unknown) => console.log("exception:", JSON.stringify(e)));
   console.log(await socket.emitWithAck("create-room", { name: "nest-fans", capacity: 10, admin: true }));
   socket.emit("create-room", { name: "x", capacity: 100 });
   await new Promise((resolve) => setTimeout(resolve, 100));
   socket.close();
   await app.close();
   ```

43. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, ConflictException, HttpException, Injectable, Module, NotFoundException, UseFilters } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { BaseWsExceptionFilter, MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
   import { Socket } from "socket.io";
   import { io } from "socket.io-client";
   
   @Catch()
   class DomainToWsFilter extends BaseWsExceptionFilter {
     catch(exception: unknown, host: ArgumentsHost) {
       if (exception instanceof HttpException) {
         host.switchToWs().getClient<Socket>().emit("exception", { status: "error", code: exception.getStatus(), message: exception.message });
         return;
       }
       super.catch(exception, host);
     }
   }
   
   @Injectable()
   class TicketsService {
     book(id: number) {
       if (id === 0) throw new NotFoundException("event not found");
       if (id === 1) throw new ConflictException("sold out");
       if (id === 2) throw new Error("payment provider timeout");
       return { ticket: `T-${id}` };
     }
   }
   
   @WebSocketGateway()
   @UseFilters(DomainToWsFilter)
   class TicketsGateway {
     constructor(private readonly tickets: TicketsService) {}
   
     @SubscribeMessage("book")
     book(@MessageBody() id: number) {
       return this.tickets.book(id);
     }
   }
   
   @Module({ providers: [TicketsGateway, TicketsService] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const socket = io(await app.getUrl(), { transports: ["websocket"] });
   socket.on("exception", (e: unknown) => console.log("exception:", JSON.stringify(e)));
   for (const id of [0, 1, 2]) socket.emit("book", id);
   await new Promise((resolve) => setTimeout(resolve, 100));
   console.log("ack:", await socket.emitWithAck("book", 5));
   socket.close();
   await app.close();
   ```

44. Один з розв'язків:

   ```ts
   import { CanActivate, ExecutionContext, Injectable, Module, UseGuards } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { MessageBody, OnGatewayInit, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
   import { Server, Socket } from "socket.io";
   import { io } from "socket.io-client";
   
   @Injectable()
   class WsThrottleGuard implements CanActivate {
     private readonly hits = new Map<string, number[]>();
   
     canActivate(context: ExecutionContext) {
       const userId = String(context.switchToWs().getClient<Socket>().data.userId);
       const now = Date.now();
       const recent = (this.hits.get(userId) ?? []).filter((t) => now - t < 1_000);
       recent.push(now);
       this.hits.set(userId, recent);
       if (recent.length > 3) throw new WsException("slow down");
       return true;
     }
   }
   
   @WebSocketGateway()
   class ChatGateway implements OnGatewayInit {
     afterInit(server: Server) {
       server.use((socket, next) => {
         socket.data.userId = socket.handshake.auth.userId;
         next();
       });
     }
   
     @SubscribeMessage("chat")
     @UseGuards(WsThrottleGuard)
     chat(@MessageBody() text: string) {
       return `sent: ${text}`;
     }
   }
   
   @Module({ providers: [ChatGateway, WsThrottleGuard] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   const send = async (socket: ReturnType<typeof io>, text: string) => {
     try {
       console.log(await socket.timeout(150).emitWithAck("chat", text));
     } catch {
       console.log(`${text}: rejected`);
     }
   };
   let socket = io(url, { auth: { userId: 7 }, transports: ["websocket"] });
   socket.on("exception", (e: { message: string }) => console.log("  exception:", e.message));
   for (let i = 1; i <= 5; i++) await send(socket, `m${i}`);
   socket.close();
   socket = io(url, { auth: { userId: 7 }, transports: ["websocket"] });
   await send(socket, "after reconnect");
   socket.close();
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
   import { Server } from "socket.io";
   import { io } from "socket.io-client";
   
   @WebSocketGateway()
   class CounterGateway {
     @WebSocketServer()
     server: Server;
   
     private readonly changes: { seq: number; delta: number }[] = [];
     private value = 0;
   
     @SubscribeMessage("increment")
     increment(@MessageBody() delta: number) {
       const change = { seq: this.changes.length + 1, delta };
       this.changes.push(change);
       this.value += delta;
       this.server.emit("changed", { seq: change.seq, value: this.value });
       return change.seq;
     }
   
     @SubscribeMessage("sync")
     sync(@MessageBody("afterSeq") afterSeq: number) {
       return { missed: this.changes.filter((c) => c.seq > afterSeq), value: this.value };
     }
   }
   
   @Module({ providers: [CounterGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   let lastSeq = 0;
   const viewer = io(url, { transports: ["websocket"] });
   viewer.on("changed", (e: { seq: number; value: number }) => {
     lastSeq = e.seq;
     console.log("viewer live:", e);
   });
   const editor = io(url, { transports: ["websocket"] });
   await editor.emitWithAck("increment", 5);
   await new Promise((resolve) => setTimeout(resolve, 50));
   viewer.disconnect();
   await editor.emitWithAck("increment", 3);
   await editor.emitWithAck("increment", -1);
   viewer.connect();
   await new Promise((resolve) => viewer.once("connect", () => resolve(undefined)));
   console.log("viewer sync:", await viewer.emitWithAck("sync", { afterSeq: lastSeq }));
   viewer.close();
   editor.close();
   await app.close();
   ```

46. Один з розв'язків:

   ```ts
   import { Injectable } from "@nestjs/common";
   import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
   import { Test } from "@nestjs/testing";
   import { io } from "socket.io-client";
   
   @Injectable()
   class WeatherService {
     async forecast(city: string) {
       throw new Error(`real API call for ${city}`);
     }
   }
   
   @WebSocketGateway()
   class WeatherGateway {
     constructor(private readonly weather: WeatherService) {}
   
     @SubscribeMessage("forecast")
     forecast(@MessageBody("city") city: string) {
       return this.weather.forecast(city);
     }
   }
   
   const moduleRef = await Test.createTestingModule({ providers: [WeatherGateway, WeatherService] })
     .overrideProvider(WeatherService)
     .useValue({ forecast: async (city: string) => ({ city, temp: 21 }) })
     .compile();
   
   console.log("direct:", await moduleRef.get(WeatherGateway).forecast("Kyiv"));
   const app = moduleRef.createNestApplication();
   await app.listen(0);
   const client = io(await app.getUrl(), { transports: ["websocket"] });
   console.log("over socket:", await client.emitWithAck("forecast", { city: "Lviv" }));
   client.close();
   await app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { MessageBody, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
   import { WsAdapter } from "@nestjs/platform-ws";
   
   const methods: Record<string, (params: number[]) => unknown> = {
     add: (params) => params.reduce((a, b) => a + b, 0),
     slow: () => new Promise((resolve) => setTimeout(() => resolve("done"), 50)),
   };
   
   @WebSocketGateway({ path: "/rpc" })
   class RpcGateway {
     @SubscribeMessage("call")
     async call(@MessageBody() message: { requestId: number; method: string; params: number[] }) {
       const handler = methods[message.method];
       if (!handler) return { event: "error", data: { requestId: message.requestId, message: `unknown method ${message.method}` } };
       return { event: "result", data: { requestId: message.requestId, result: await handler(message.params) } };
     }
   }
   
   @Module({ providers: [RpcGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.useWebSocketAdapter(new WsAdapter(app));
   await app.listen(0);
   const socket = new WebSocket(`${(await app.getUrl()).replace("http", "ws")}/rpc`);
   await new Promise((resolve) => (socket.onopen = resolve));
   
   const pending = new Map<number, (value: string) => void>();
   const arrival: number[] = [];
   socket.onmessage = (message) => {
     const { event, data } = JSON.parse(String(message.data));
     arrival.push(data.requestId);
     pending.get(data.requestId)?.(event === "result" ? `ok ${JSON.stringify(data.result)}` : `error ${data.message}`);
     pending.delete(data.requestId);
   };
   let nextId = 1;
   const call = (method: string, params: number[] = []) =>
     new Promise<string>((resolve) => {
       const requestId = nextId++;
       pending.set(requestId, resolve);
       socket.send(JSON.stringify({ event: "call", data: { requestId, method, params } }));
     });
   
   console.log(await Promise.all([call("slow"), call("add", [2, 3]), call("divide", [1, 0])]));
   console.log("arrival order:", arrival);
   socket.close();
   await app.close();
   ```

48. Один з розв'язків:

   ```ts
   import { CallHandler, ExecutionContext, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { MessageBody, SubscribeMessage, WebSocketGateway, WsException } from "@nestjs/websockets";
   import { catchError, map, of } from "rxjs";
   import { io } from "socket.io-client";
   
   @Injectable()
   class AckEnvelopeInterceptor implements NestInterceptor {
     intercept(_context: ExecutionContext, next: CallHandler) {
       return next.handle().pipe(
         map((data) => ({ ok: true, data })),
         catchError((error) => of({ ok: false, error: error instanceof WsException ? error.message : "internal" })),
       );
     }
   }
   
   @WebSocketGateway()
   @UseInterceptors(AckEnvelopeInterceptor)
   class CartGateway {
     @SubscribeMessage("add-item")
     async add(@MessageBody() sku: string) {
       if (sku === "gone") throw new WsException("out of stock");
       if (sku === "boom") throw new Error("db down");
       return { sku, quantity: 1 };
     }
   }
   
   @Module({ providers: [CartGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const socket = io(await app.getUrl(), { transports: ["websocket"] });
   socket.on("exception", () => console.log("exception event received"));
   for (const sku of ["A1", "gone", "boom"]) console.log(sku, "→", JSON.stringify(await socket.timeout(200).emitWithAck("add-item", sku)));
   socket.close();
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { OnGatewayConnection, OnGatewayDisconnect, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
   import { Server, Socket } from "socket.io";
   import { io } from "socket.io-client";
   
   @WebSocketGateway()
   class PresenceGateway implements OnGatewayConnection, OnGatewayDisconnect {
     @WebSocketServer()
     server: Server;
   
     private readonly connections = new Map<string, Set<string>>();
   
     handleConnection(client: Socket) {
       const userId = String(client.handshake.auth.userId);
       const sockets = this.connections.get(userId) ?? new Set<string>();
       sockets.add(client.id);
       this.connections.set(userId, sockets);
       if (sockets.size === 1) this.server.emit("presence", { userId, online: true });
     }
   
     handleDisconnect(client: Socket) {
       const userId = String(client.handshake.auth.userId);
       const sockets = this.connections.get(userId);
       sockets?.delete(client.id);
       if (sockets?.size === 0) {
         this.connections.delete(userId);
         this.server.emit("presence", { userId, online: false });
       }
     }
   }
   
   @Module({ providers: [PresenceGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   await app.listen(0);
   const url = await app.getUrl();
   const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
   const observer = io(url, { auth: { userId: "observer" }, transports: ["websocket"] });
   observer.on("presence", (p: { userId: string; online: boolean }) => {
     if (p.userId !== "observer") console.log("presence:", p);
   });
   await pause();
   const annTab1 = io(url, { auth: { userId: "ann" }, transports: ["websocket"] });
   await pause();
   const annTab2 = io(url, { auth: { userId: "ann" }, transports: ["websocket"] });
   await pause();
   const bob = io(url, { auth: { userId: "bob" }, transports: ["websocket"] });
   await pause();
   console.log("ann closes tab 1");
   annTab1.close();
   await pause();
   console.log("ann closes tab 2");
   annTab2.close();
   await pause();
   [bob, observer].forEach((s) => s.close());
   await app.close();
   ```

50. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
   import { WsAdapter } from "@nestjs/platform-ws";
   import { IncomingMessage } from "node:http";
   import WebSocket from "ws";
   
   type VerifyCallback = (result: boolean, code?: number, message?: string) => void;
   
   @WebSocketGateway({
     path: "/secure",
     verifyClient: (info: { origin: string; req: IncomingMessage }, done: VerifyCallback) => {
       const token = new URL(info.req.url ?? "", "http://localhost").searchParams.get("token");
       if (token !== "secret") return done(false, 401, "Unauthorized");
       if (info.origin !== "https://app.example.com") return done(false, 403, "Forbidden");
       done(true);
     },
   })
   class SecureGateway {
     @SubscribeMessage("hello")
     hello() {
       return { event: "hello", data: "welcome" };
     }
   }
   
   @Module({ providers: [SecureGateway] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.useWebSocketAdapter(new WsAdapter(app));
   await app.listen(0);
   const base = `${(await app.getUrl()).replace("http", "ws")}/secure`;
   const attempt = (label: string, query: string, origin: string) =>
     new Promise<void>((resolve) => {
       const socket = new WebSocket(`${base}${query}`, { origin });
       socket.on("unexpected-response", (_req, res) => {
         console.log(`${label}: rejected ${res.statusCode}`);
         resolve();
       });
       socket.on("open", () => socket.send(JSON.stringify({ event: "hello" })));
       socket.on("message", (data) => {
         console.log(`${label}: ${data}`);
         socket.close();
         resolve();
       });
     });
   await attempt("valid", "?token=secret", "https://app.example.com");
   await attempt("no token", "", "https://app.example.com");
   await attempt("evil site", "?token=secret", "https://evil.example");
   await app.close();
   ```
