# Порти, сокети й UDP

Пакет дійшов до комп'ютера. На ньому водночас браузер із двадцятьма вкладками, пошта, гра й музика. Кому віддати ці байти? І що буває, коли між вами й мережею немає **нічого**, крім відповіді на це запитання, — ні повторів, ні порядку, ні навіть звістки, що співрозмовник існує? Це UDP: найчесніший протокол в інтернеті.

Пов'язані нотатки: [[10 TCP — з'єднання й надійність]], [[06 Домашня мережа — DHCP і NAT]], [[08 Мережа нижче HTTP]], [сокети в C](../../programming/c/31-sockets.md), [[Інтернет — зміст]].

---

## 1. Порт

IP доставляє до комп'ютера, **порт** — до програми. Це число від 0 до 65535 в заголовку TCP чи UDP.

| Діапазон | Хто |
|---|---|
| 0–1023 | відомі служби: 22 SSH, 25 SMTP, 53 DNS, 80 HTTP, 123 NTP, 443 HTTPS; на Linux їх займає лише адміністратор |
| 1024–49151 | зареєстровані: 3306 MySQL, 5432 PostgreSQL, 6379 Redis |
| 49152–65535 | тимчасові: їх отримує **клієнт** на час розмови (Linux бере з 32768) |

Порт — не отвір у корпусі й не процес. Це запис у таблиці ядра: «хто просив байти з такою позначкою». «Відкритий порт» означає «хтось слухає», і небезпечний не порт, а та програма.

TCP і UDP мають **окремі** простори: 53/TCP і 53/UDP — різні речі.

## 2. Хто отримає: четвірка

Сервер слухає **один** порт 443 — а клієнтів тисячі. Як ядро відрізняє їх? За **четвіркою**: адреса й порт відправника, адреса й порт одержувача.

```js
import net from "node:net";
import { once } from "node:events";

const server = net.createServer((socket) => socket.on("error", () => {}));
await once(server.listen(0, "127.0.0.1"), "listening");
const { port } = server.address();
const clients = [1, 2, 3].map(() => net.connect(port, "127.0.0.1"));
await Promise.all(clients.map((c) => once(c, "connect")));
console.log("different client ports:", new Set(clients.map((c) => c.localPort)).size);
console.log("same server port:", clients.every((c) => c.remotePort === port));
const second = net.createServer().listen(port, "127.0.0.1");
const [{ code }] = await once(second, "error");
console.log("second listener:", code);
for (const c of clients) c.destroy();
server.close();
```

```text
different client ports: 3
same server port: true
second listener: EADDRINUSE
```

Звідси дві часті плутанини:

- **«Сервер має лише 65 тисяч портів, тож і клієнтів стільки»** — ні. Серверний порт один на всіх; різняться адреси й порти клієнтів. Межа — пам'ять.
- А от **клієнт**, що відкриває багато з'єднань до **одного** сервера (проксі до бази), справді впирається в кількість своїх тимчасових портів: три частини четвірки сталі.

UDP простіший: ядро дивиться лише на одержувача. Усі пакети на порт падають в **одну** скриньку, і розбиратися, від кого, — справа програми.

## 3. UDP: вісім байтів

```text
| порт звідки 2 | порт куди 2 | довжина 2 | сума 2 | дані |
```

Усе. Надіслав — і забув. Кожен `send` — рівно одна **датаграма**, кожен прийом — рівно одна: межі збережено, на відміну від TCP.

```js
import dgram from "node:dgram";
import { once } from "node:events";

const server = dgram.createSocket("udp4");
server.on("message", (data, { port }) => server.send(`got ${data.length} bytes`, port, "127.0.0.1"));
await once(server.bind(0, "127.0.0.1"), "listening");
const { port } = server.address();
const client = dgram.createSocket("udp4");
client.connect(port, "127.0.0.1");
await once(client, "connect");
for (const text of ["one", "three", ""]) client.send(text);
for (let i = 0; i < 3; i++) console.log((await once(client, "message"))[0].toString());
client.send(Buffer.alloc(70000), (error) => console.log("70000 bytes:", error.code));
await new Promise((resolve) => setTimeout(resolve, 20));
server.close();
await new Promise((resolve) => setTimeout(resolve, 20));
client.on("error", ({ code }) => (console.log("nobody listens:", code), client.close()));
client.send("hello?");
```

```text
got 3 bytes
got 5 bytes
got 0 bytes
70000 bytes: EMSGSIZE
nobody listens: ECONNREFUSED
```

Порожня датаграма — теж датаграма. Завелика — помилка одразу (не більше 65507 байтів даних; розумно ж — до 1200, щоб не різати в дорозі).

Останній рядок примітний: `ECONNREFUSED` прийшов не від UDP, а від **ICMP** «порт недосяжний». І лише тому, що сервер на тому самому комп'ютері й ніхто дорогою не з'їв скаргу. У житті частіше — тиша.

Отже, в UDP тиша означає що завгодно: загублено запит, загублено відповідь, сервера немає, файрвол.

## 4. Навіщо комусь ненадійне

**DNS.** Запит і відповідь по одному пакету. Рукостискання коштувало б більше, ніж сама розмова. Не відповіли — спитай ще раз.

**Голос, відео, ігри.** Запізніле гірше за втрачене ([ключовий приклад](#ключовий-приклад-де-зараз-гравець)).

**Крик усім.** TCP — розмова двох; DHCP чи пошук принтера — звертання до всіх, і тут лише датаграми.

**Свій транспорт.** QUIC, WireGuard: потрібна не ненадійність, а **чистий аркуш**, на якому можна написати власні правила без дозволу ядра й роутерів.

А чого від вас вимагає UDP натомість:

- **Повтори** й тайм-аути — якщо важлива доставка.
- **Номери** — помічати загублене, подвоєне й переставлене.
- **Стриманість.** TCP сповільнюється, коли мережі тісно. Програма, що лупить датаграмами без міри, забирає канал у всіх.
- **Перевірка, хто говорить.** Адресу відправника легко підробити: рукостискання немає.

Останнє породило атаки **підсилення**: маленький запит «від імені» жертви — велика відповідь на неї. Тому пристойний протокол на UDP не відповідає більше, ніж отримав, доки не переконається, що співрозмовник справжній (QUIC — не більш як утричі).

## 5. Побудуємо надійність

Найпростіше: надіслав — чекай підтвердження — не дочекався — повтори. Канал губить, подвоює й переставляє:

`channel.mjs`

```js
export const createChannel = ({ loss = 0, duplicate = 0, delay = 10, jitter = 0, seed = 1 } = {}) => {
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const queue = [];
  let now = 0;
  let order = 0;
  const at = (time, run) => {
    queue.push({ time, order: order++, run });
    queue.sort((a, b) => a.time - b.time || a.order - b.order);
  };
  return {
    sent: 0,
    get now() {
      return now;
    },
    send(data, receive) {
      this.sent++;
      const copies = random() < loss ? 0 : random() < duplicate ? 2 : 1;
      for (let i = 0; i < copies; i++) at(now + delay + random() * jitter, () => receive(data));
    },
    after: (ms, run) => at(now + ms, run),
    run() {
      while (queue.length) {
        const { time, run } = queue.shift();
        now = time;
        run();
      }
    },
  };
};
```

```js
import { createChannel } from "./channel.mjs";

const transfer = (words, options, { numbers }) => {
  const net = createChannel(options);
  const received = [];
  let expected = 0;
  const receive = ({ n, word }) => {
    if (!numbers || n === expected) received.push(word), expected++;
    net.send({ ack: n }, confirm);
  };
  let current = 0;
  const confirm = ({ ack }) => {
    if (numbers && ack !== current) return;
    current++;
    push();
  };
  const push = () => {
    if (current >= words.length) return;
    const n = current;
    net.send({ n, word: words[n] }, receive);
    net.after(50, () => current === n && push());
  };
  push();
  net.run();
  return `${received.join(" ")} | ${net.sent} packets`;
};
const words = ["pay", "Bob", "ten"];
console.log("quiet network, no numbers:", transfer(words, {}, { numbers: false }));
console.log("lossy network, no numbers:", transfer(words, { loss: 0.3, seed: 7 }, { numbers: false }));
console.log("lossy network, numbers:   ", transfer(words, { loss: 0.3, seed: 7 }, { numbers: true }));
```

```text
quiet network, no numbers: pay Bob ten | 6 packets
lossy network, no numbers: pay Bob ten ten ten | 11 packets
lossy network, numbers:    pay Bob ten | 11 packets
```

Без номерів повтор, спричинений загубленим **підтвердженням**, для одержувача — нове слово. Це не дрібниця: відправник **не може** відрізнити «не дійшло» від «дійшло, та відповідь пропала». Тому будь-який повтор вимагає, щоб друга сторона вміла впізнати повторене. Те саме правило ви зустрінете в оплатах і чергах.

## 6. Чому «надіслав — чекай» не годиться

Один пакет за подорож. На відстані 100 мс — десять пакетів за секунду, хоч би яким широким був канал:

```js
const speed = ({ rtt, window, packet = 1200 }) => (window * packet * 8) / (rtt / 1000) / 1e6;
for (const window of [1, 10, 100, 1000]) console.log(`${String(window).padStart(4)} packets in flight, 100 ms: ${speed({ rtt: 100, window }).toFixed(1).padStart(6)} Mbit/s`);
```

```text
   1 packets in flight, 100 ms:    0.1 Mbit/s
  10 packets in flight, 100 ms:    1.0 Mbit/s
 100 packets in flight, 100 ms:    9.6 Mbit/s
1000 packets in flight, 100 ms:   96.0 Mbit/s
```

Треба слати наперед, не чекаючи, — **вікном**. Тоді постає питання, що робити з дірою: повторити все від неї (*go-back-N*) чи лише її (*вибірково*).

```js
import { createChannel } from "./channel.mjs";

const transfer = (count, window, { selective, loss, seed = 3 }) => {
  const net = createChannel({ loss, seed, delay: 50 });
  const got = new Set();
  const acked = new Set();
  let base = 0;
  let next = 0;
  const receive = (n) => {
    const firstGap = () => { let i = 0; while (got.has(i)) i++; return i; };
    if (selective || n === firstGap()) got.add(n);
    const gap = firstGap();
    net.send(selective ? [n] : Array.from({ length: gap }, (_, i) => i), confirm);
  };
  const confirm = (list) => {
    list.forEach((n) => acked.add(n));
    while (acked.has(base)) base++;
    fill();
  };
  const post = (n) => {
    net.send(n, receive);
    net.after(150, () => {
      if (acked.has(n)) return;
      if (selective) post(n);
      else if (n === base) for (let i = base; i < next; i++) post(i);
    });
  };
  const fill = () => { while (next < count && next < base + window) post(next++); };
  fill();
  net.run();
  return { packets: net.sent, ms: Math.round(net.now) };
};
for (const loss of [0, 0.02, 0.1]) console.log(`loss ${loss * 100}%`.padEnd(9), "one by one", transfer(100, 1, { selective: true, loss }), "| repeat all", transfer(100, 20, { selective: false, loss }), "| only holes", transfer(100, 20, { selective: true, loss }));
```

```text
loss 0%   one by one { packets: 200, ms: 10050 } | repeat all { packets: 200, ms: 550 } | only holes { packets: 200, ms: 550 }
loss 2%   one by one { packets: 205, ms: 10650 } | repeat all { packets: 278, ms: 850 } | only holes { packets: 207, ms: 900 }
loss 10%  one by one { packets: 229, ms: 13350 } | repeat all { packets: 449, ms: 1650 } | only holes { packets: 233, ms: 1600 }
```

Вікно прискорило в десятки разів. А різниця між двома способами зростає разом із втратами: повторювати все означає множити навантаження саме тоді, коли мережі й так зле.

Ви щойно винайшли половину TCP. Друга половина — вгадати розмір вікна й час очікування — у [[11 TCP — вікна й перевантаження]].

## 7. Один — багатьом

- **Broadcast** — усім у моїй мережі (`255.255.255.255`). Далі роутера не йде.
- **Multicast** — усім, хто **підписався** на групову адресу (`224.0.0.0/4`). Так сусідні пристрої знаходять одне одного: `printer.local` — це mDNS, запит у групу 224.0.0.251.

Через увесь інтернет групова розсилка не прижилася: ніхто не захотів тримати чужі підписки у своїх роутерах. Тому телебачення через мережу роблять інакше — копіями біля глядачів ([[17 CDN, проксі й балансування]]).

## Ключовий приклад: де зараз гравець

Гра 20 разів на секунду каже, де гравець. Дорога 40 мс, втрати 2 %. Наскільки застаріле бачить суперник?

**Спосіб 1 — міркування.** UDP: загублене замінить наступне за 50 мс. TCP: загублене треба **повторити** (щонайменше ще одна подорож туди-назад), а всі новіші тим часом лежать у ядрі й чекають своєї черги.

**Спосіб 2 — оцінка.** Повтор відбудеться через ~200 мс, за них накопичиться 4 позиції. Потім вони приходять разом: гравець завмер і стрибнув.

**Спосіб 3 — модель.**

```js
const random = (seed) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const next = random(9);
const [step, trip, retry, loss, count] = [50, 40, 200, 0.02, 20000];
const sent = Array.from({ length: count }, (_, i) => {
  let extra = 0;
  const lost = next() < loss;
  if (lost) do extra += retry; while (next() < loss);
  return { at: i * step, lost, late: i * step + trip + extra };
});
const age = (arrivals) => {
  const ages = [];
  let i = 0;
  let newest = 0;
  for (let t = 1000; t < count * step; t += 10) {
    while (i < arrivals.length && arrivals[i].seen <= t) newest = Math.max(newest, arrivals[i++].at);
    ages.push(t - newest);
  }
  ages.sort((a, b) => a - b);
  return { median: ages[ages.length >> 1], "99%": ages[Math.floor(ages.length * 0.99)], worst: ages.at(-1) };
};
const udp = sent.filter(({ lost }) => !lost).map(({ at }) => ({ at, seen: at + trip }));
let front = 0;
const tcp = sent.map(({ at, late }) => ({ at, seen: (front = Math.max(front, late)) }));
console.log("UDP", age(udp));
console.log("TCP", age(tcp));
```

```text
UDP { median: 60, '99%': 110, worst: 180 }
TCP { median: 60, '99%': 270, worst: 680 }
```

Медіана однакова — тому «на моєму комп'ютері все добре». Різниця в хвості, а саме хвіст гравці й звуть «лагає».

**Урок:** питання не «чи потрібна надійність», а «чи потрібне **старе**, коли вже є нове». Стан (позиція, звук) — ні. Події (постріл, повідомлення) — так.

## Кілька способів зрозуміти

- **Під'їзд і квартира.** IP — будинок, порт — квартира. Кур'єр лишає посилку під дверима: UDP не дзвонить.
- **Листівка й телефон.** Листівці досить адреси; телефон вимагає, щоб підняли слухавку.
- **Чистий аркуш.** UDP — не «гірший TCP», а те, на чому TCP можна написати.

## Передбачте

1. Двоє слухають порт 8080: один TCP, другий UDP.

*Міркування:* не заважають: різні простори.

2. Датаграма 3000 байтів через Wi-Fi.

*Міркування:* IP розріже на три; загине один шматок — пропаде вся. Тому тримайтеся 1200.

3. Сервер відповів, але клієнт уже закрив сокет.

*Міркування:* ICMP «порт недосяжний» сервером здебільшого ігнорується; UDP не має «закрито».

4. Той самий клієнт надіслав дві датаграми. Чи прийдуть у порядку?

*Міркування:* зазвичай так, але не обіцяно: інший шлях, черга, повтор на Wi-Fi. Номер усередині — єдина гарантія.

## Типові помилки

| Помилка | Насправді |
|---|---|
| UDP швидший | не має зайвих подорожей; самі пакети летять так само |
| `send` без помилки — дійшло | лише віддано ядру |
| Закрити порт — захиститися | важить програма й файрвол |
| 65 тисяч — межа клієнтів сервера | межа з'єднань одного клієнта до одного сервера |
| Повтор безпечний | лише коли повторене впізнають |

## Шпаргалка

- З'єднання TCP = четвірка; скринька UDP = порт.
- Датаграма — ціла або ніяка; до 1200 байтів.
- Повтор + номер + вікно + стриманість = надійність.
- Стан — UDP, події — надійно.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які порти в HTTPS, SSH, DNS, PostgreSQL?

**2.** Чим датаграма відрізняється від порції даних у TCP?

**3.** Що означає `EADDRINUSE`?

### Рівень 2. Розуміння

**4.** Чому ненадійність DNS поверх UDP не проблема?

**5.** Проксі відкриває 40 000 з'єднань до одного сервера бази й далі отримує помилки. Чому, і що робити?

**6.** Чому не можна просто чекати підтвердження необмежено довго?

### Рівень 3. Застосування

**7.** Напишіть запит із трьома спробами до сервера, який губить перші дві датаграми.

```js
import dgram from "node:dgram";
import { once } from "node:events";

const server = dgram.createSocket("udp4");
let seen = 0;
server.on("message", (data, { port }) => ++seen > 2 && server.send(`answer to ${data}`, port));
await once(server.bind(0), "listening");
const ask = async (text, port, tries = 4) => {
  const socket = dgram.createSocket("udp4");
  try {
    for (let i = 1; i <= tries; i++) {
      socket.send(text, port);
      const wait = AbortSignal.timeout(20 * 2 ** i);
      const reply = await once(socket, "message", { signal: wait }).catch(() => null);
      if (reply) return `${reply[0]} (try ${i})`;
    }
    throw new Error("no answer");
  } finally {
    socket.close();
  }
};
console.log(await ask("42", server.address().port));
server.close();
```

**8.** Упорядкуйте датаграми з номерами, пропускаючи ті, що спізнилися більш як на два номери.

```js
const createBuffer = (size, play) => {
  const held = new Map();
  let next = 0;
  return (n, data) => {
    if (n < next) return;
    held.set(n, data);
    while (held.has(next) || Math.max(...held.keys(), -1) - next >= size) {
      play(held.has(next) ? held.get(next) : "·");
      held.delete(next++);
    }
  };
};
const heard = [];
const receive = createBuffer(2, (x) => heard.push(x));
[[0, "h"], [2, "l"], [1, "e"], [5, "!"], [4, "o"], [3, "l"]].forEach(([n, x]) => receive(n, x));
console.log(heard.join(""));
```

**9.** Скільки тимчасових портів потрібно, щоб щосекунди відкривати 1000 коротких з'єднань до одного сервера, якщо порт після закриття відпочиває 60 с?

```js
console.log(1000 * 60, "needed,", 60999 - 32768 + 1, "available on Linux by default,", Math.floor((60999 - 32768 + 1) / 60), "connections per second possible");
```

### Відповіді

1. 443, 22, 53, 5432.

2. Має межі: один `send` — одне повідомлення. TCP — суцільний потік.

3. Четвірка чи порт уже зайняті: інша програма (часто попередній запуск тієї самої) слухає.

4. Запит можна безпечно повторити: він лише читає. Клієнт повторює за секунду-дві або питає інший сервер.

5. Скінчилися тимчасові порти: три частини четвірки сталі. Перевикористовувати з'єднання (пул), додати другу адресу серверу чи собі.

6. Загублений пакет ніхто не підтвердить: без тайм-ауту обидва чекатимуть вічно.

7. `answer to 42 (try 3)` — пауза зростає вдвічі: якщо мережі тісно, часті повтори зроблять гірше.

8. `hel·o!` — це буфер тремтіння (jitter buffer) голосових дзвінків: трохи затримки в обмін на рівність, а безнадійно пізнє — тиша.

9. `60000 needed, 28232 available on Linux by default, 470 connections per second possible` — звідси порада тримати з'єднання відкритими. Про відпочинок — TIME_WAIT, наступна нотатка.
