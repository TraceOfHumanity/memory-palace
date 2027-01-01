# DNS: від імені до адреси

Людина пам'ятає `wikipedia.org`, пакетові потрібно число. Між ними — найбільша розподілена база на світі: сотні мільйонів імен, ніхто не має всієї, жоден сервер не є головним, а відповідь приходить за кілька мілісекунд. А ще вона тихо визначає, чи працює все інше: коли падає DNS, «падає інтернет», хоча всі кабелі цілі.

Пов'язані нотатки: [[09 Порти, сокети й UDP]], [[13 TLS і сертифікати]], [[21 Від адреси до сторінки]], [[Інтернет — зміст]].

---

## 1. Чому не один список

Спочатку був. Файл `HOSTS.TXT` вели вручну в одному інституті, і всі качали його щоночі. До 1983 року він не встигав: імена з'являлися швидше, ніж файл розходився, а двоє могли взяти однакове.

Пол Мокапетріс поділив не файл, а **відповідальність**. Ім'я читають справа наліво:

```text
www.example.com.
 │     │     │  └─ корінь: крапка, яку зазвичай не пишуть
 │     │     └──── com     — веде Verisign
 │     └────────── example — веде власник
 └──────────────── www     — що захоче власник
```

Кожен рівень знає лише, **хто відповідає за наступний**. Це **делегування**. Щоб додати `shop.example.com`, не питають ні `com`, ні корінь.

Ділянка, за яку відповідає один господар, — **зона**. Зона `example.com` містить усе під ним, крім того, що він делегував далі.

## 2. Хто питає, хто відповідає

- **Заглушка** (stub) у вашій системі — вміє лише запитати одного й чекати.
- **Рекурсивний резолвер** — провайдера, компанії або 1.1.1.1, 8.8.8.8. Робить усю біганину й **пам'ятає**.
- **Авторитетні сервери** — мають зону й відповідають лише за неї.

`dns-tree.mjs`

```js
export const servers = {
  root: { "com.": { ns: "com-server", ttl: 172800 }, "ua.": { ns: "ua-server", ttl: 172800 } },
  "com-server": { "example.com.": { ns: "example-server", ttl: 172800 }, "cdn.com.": { ns: "cdn-server", ttl: 172800 } },
  "example-server": {
    "example.com.": { A: "203.0.113.7", ttl: 300 },
    "www.example.com.": { CNAME: "site.cdn.com.", ttl: 300 },
  },
  "cdn-server": { "site.cdn.com.": { A: "198.51.100.5", ttl: 20 } },
  "ua-server": {},
};
const parents = (name) => {
  const parts = name.split(".").slice(0, -1);
  return parts.map((_, i) => `${parts.slice(i).join(".")}.`);
};
export const createResolver = ({ log = () => {}, tree = servers } = {}) => {
  const cache = new Map();
  const clock = { now: 0 };
  const fresh = (key) => (cache.get(key)?.until > clock.now ? cache.get(key).value : undefined);
  const keep = (key, value, ttl) => cache.set(key, { value, until: clock.now + ttl });
  const resolve = (name, depth = 0) => {
    if (depth > 8) return "SERVFAIL (alias loop)";
    const known = fresh(`A ${name}`);
    if (known) return log(`cache: ${name}`), known;
    const start = parents(name).find((zone) => fresh(`NS ${zone}`));
    let server = start ? fresh(`NS ${start}`) : "root";
    while (true) {
      log(`ask ${server} about ${name}`);
      const zone = tree[server];
      const answer = zone[name];
      if (answer?.A) return keep(`A ${name}`, answer.A, answer.ttl), answer.A;
      if (answer?.CNAME) return resolve(answer.CNAME, depth + 1);
      const next = parents(name).find((part) => zone[part]?.ns);
      if (!next) return keep(`A ${name}`, "NXDOMAIN", 60), "NXDOMAIN";
      keep(`NS ${next}`, zone[next].ns, zone[next].ttl);
      server = zone[next].ns;
    }
  };
  return { resolve, clock };
};
```

```js
import { createResolver } from "./dns-tree.mjs";

const { resolve, clock } = createResolver({ log: (line) => console.log("  ", line) });
const ask = (name) => console.log(name, "=", resolve(name));
ask("www.example.com.");
ask("www.example.com.");
clock.now += 30;
ask("www.example.com.");
ask("nothing.example.com.");
ask("nothing.example.com.");
```

```text
   ask root about www.example.com.
   ask com-server about www.example.com.
   ask example-server about www.example.com.
   ask com-server about site.cdn.com.
   ask cdn-server about site.cdn.com.
www.example.com. = 198.51.100.5
   ask example-server about www.example.com.
   cache: site.cdn.com.
www.example.com. = 198.51.100.5
   ask example-server about www.example.com.
   ask cdn-server about site.cdn.com.
www.example.com. = 198.51.100.5
   ask example-server about nothing.example.com.
nothing.example.com. = NXDOMAIN
   cache: nothing.example.com.
nothing.example.com. = NXDOMAIN
```

Перший запит — п'ять питань. Другий — нуль біганини (для `www` зберегти сам псевдонім наш резолвер полінувався, тому спитав авторитетний). Через пів хвилини адреса CDN застаріла (TTL 20), але **шлях** до його сервера ще відомий: корінь і `com` не турбують.

Саме тому корінь витримує весь світ: його питають раз на дві доби про кожну зону першого рівня. «Немає такого» теж запам'ятовують — інакше друкарська помилка в популярній програмі поклала б чийсь сервер.

Ще одна задача «курка і яйце»: сервер зони `example.com` зветься `ns1.example.com`. Щоб дізнатися його адресу, треба спитати… його. Тому `com` разом з іменем дає й адресу — **клейовий запис** (glue).

## 3. Пакет

Заголовок 12 байтів, тоді питання й відповіді. Ім'я пишуть шматками «довжина + літери», у кінці — нуль:

`dns-packet.mjs`

```js
export const types = { A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28 };
export const writeName = (name) => Buffer.concat([...name.replace(/\.$/, "").split(".").filter(Boolean).map((part) => Buffer.concat([Buffer.from([part.length]), Buffer.from(part)])), Buffer.from([0])]);
export const readName = (packet, at) => {
  const parts = [];
  let end = null;
  for (let jumps = 0; packet[at]; ) {
    if ((packet[at] & 0xc0) === 0xc0) {
      if (++jumps > 10) throw new Error("pointer loop");
      end ??= at + 2;
      at = packet.readUInt16BE(at) & 0x3fff;
      continue;
    }
    parts.push(packet.toString("latin1", at + 1, at + 1 + packet[at]));
    at += packet[at] + 1;
  }
  return { name: `${parts.join(".")}.`, end: end ?? at + 1 };
};
export const query = (id, name, type) => {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(id, 0);
  head.writeUInt16BE(0x0100, 2);
  head.writeUInt16BE(1, 4);
  return Buffer.concat([head, writeName(name), Buffer.from([0, types[type], 0, 1])]);
};
export const read = (packet) => {
  const flags = packet.readUInt16BE(2);
  let at = 12;
  const questions = Array.from({ length: packet.readUInt16BE(4) }, () => {
    const { name, end } = readName(packet, at);
    at = end + 4;
    return { name, type: packet.readUInt16BE(end) };
  });
  const answers = Array.from({ length: packet.readUInt16BE(6) }, () => {
    const { name, end } = readName(packet, at);
    const type = packet.readUInt16BE(end);
    const ttl = packet.readUInt32BE(end + 4);
    const size = packet.readUInt16BE(end + 8);
    const start = end + 10;
    at = start + size;
    const data = type === 1 ? [...packet.subarray(start, at)].join(".") : type === 5 || type === 2 ? readName(packet, start).name : packet.toString("hex", start, at);
    return { name, type: Object.keys(types).find((key) => types[key] === type) ?? type, ttl, data };
  });
  return { id: packet.readUInt16BE(0), reply: Boolean(flags & 0x8000), truncated: Boolean(flags & 0x0200), code: ["ok", "FORMERR", "SERVFAIL", "NXDOMAIN", "NOTIMP", "REFUSED"][flags & 15], questions, answers };
};
```

```js
import { query, read } from "./dns-packet.mjs";

const packet = query(0x1234, "www.example.com", "A");
console.log(packet.length, "bytes:", packet.toString("hex").replace(/../g, "$& "));
const name = "c00c";
const reply = Buffer.concat([Buffer.from("123481800001000200000000", "hex"), packet.subarray(12), Buffer.from(`${name}000500010000012c0006`, "hex"), Buffer.from("0363646ec010", "hex"), Buffer.from(`c02d000100010000012c0004cb007107`, "hex")]);
console.log(read(reply).answers);
```

```text
33 bytes: 12 34 01 00 00 01 00 00 00 00 00 00 03 77 77 77 07 65 78 61 6d 70 6c 65 03 63 6f 6d 00 00 01 00 01 
[
  {
    name: 'www.example.com.',
    type: 'CNAME',
    ttl: 300,
    data: 'cdn.example.com.'
  },
  {
    name: 'cdn.example.com.',
    type: 'A',
    ttl: 300,
    data: '203.0.113.7'
  }
]
```

33 байти — і це весь запит. `c0 0c` у відповіді — не ім'я, а **посилання**: «читай із 12-го байта». Ім'я повторюється в кожному записі, і так його пишуть раз. Посилання, що показує саме на себе, — класичний спосіб завісити наївний розбір; звідси лічильник стрибків.

Запитаймо справжній сервер власним пакетом:

```js
import dgram from "node:dgram";
import { once } from "node:events";
import { query, read } from "./dns-packet.mjs";

const ask = async (name, type, server = "1.1.1.1") => {
  const socket = dgram.createSocket("udp4");
  const id = Math.floor(Math.random() * 65536);
  socket.send(query(id, name, type), 53, server);
  const [packet] = await once(socket, "message", { signal: AbortSignal.timeout(3000) });
  socket.close();
  const reply = read(packet);
  if (reply.id !== id) throw new Error("not our answer");
  return reply;
};
const good = await ask("example.com", "A");
console.log(good.code, good.answers.length > 0, good.answers.every(({ ttl, data }) => ttl <= 300 && /^\d+(\.\d+){3}$/.test(data)));
console.log((await ask("does-not-exist-at-all.invalid", "A")).code);
```

```text
ok true true
NXDOMAIN
```

Ці тридцять рядків — повноцінний DNS-клієнт.

UDP вибрано свідомо ([[09 Порти, сокети й UDP]]). Якщо відповідь не влазить, сервер ставить прапорець «обрізано», і клієнт повторює через TCP. Сьогодні межу домовляють (EDNS), зазвичай 1232 байти, щоб не різати пакета дорогою.

## 4. Записи

| Тип | Каже | Приклад |
|---|---|---|
| `A`, `AAAA` | адреса IPv4, IPv6 | `203.0.113.7` |
| `CNAME` | «я — псевдонім, спитайте про того» | `www → site.cdn.com.` |
| `NS` | хто відповідає за зону | `ns1.example.com.` |
| `MX` | куди нести пошту, з пріоритетом | `10 mail.example.com.` |
| `TXT` | будь-який текст: SPF, DKIM, доказ володіння | `"v=spf1 -all"` |
| `SOA` | паспорт зони: версія, строки | |
| `CAA` | хто має право видавати сертифікати | `0 issue "letsencrypt.org"` |
| `PTR` | навпаки: з адреси ім'я | `7.113.0.203.in-addr.arpa` |
| `HTTPS`, `SVCB` | як саме з'єднуватися: HTTP/3, ключ ECH | `1 . alpn=h3` |

Три тонкощі, на яких спотикаються:

**CNAME не терпить сусідів.** Він каже «про мене — все там», тож інших записів на тому ж імені бути не може. А на самому `example.com` завжди є NS і SOA — отже, CNAME туди **не можна**. Провайдери обходять це, самі розв'язуючи псевдонім і видаючи A (ALIAS, flattening).

**Пошта без MX не чекає, а йде на A.** Якщо пошти немає, кажіть прямо: `MX 0 .`.

**Піддомен — не копія.** `*.example.com` відповідає лише за імена, яких **немає**. Додали `a.example.com` TXT — і зірочка для нього вже не діє, навіть для A.

## 5. TTL — єдиний важіль

Записи не розсилають. Їх **забувають** — через стільки секунд, скільки ви дозволили. «DNS поширюється 48 годин» — міф: нічого не поширюється, просто хтось іще пам'ятає старе.

Переїзд робиться так:

```js
const visitors = ({ ttl, changeAt, hours = 30, loweredAt = null, low = 60 }) => {
  const people = Array.from({ length: 2000 }, (_, i) => ({ at: (i * 7919) % 86400, until: 0, sees: "old" }));
  let lost = 0;
  for (const p of people) for (let t = p.at; t < hours * 3600; t += 1800) {
    if (t >= p.until) {
      p.sees = t >= changeAt ? "new" : "old";
      p.until = t + (loweredAt !== null && t >= loweredAt ? low : ttl);
    }
    if (t >= changeAt && p.sees === "old") lost++;
  }
  return lost;
};
const change = 26 * 3600;
console.log("visits to the dead server:", { "ttl 1 day": visitors({ ttl: 86400, changeAt: change, hours: 50 }), "ttl 5 min": visitors({ ttl: 300, changeAt: change, hours: 50 }), "1 day, lowered a day before": visitors({ ttl: 86400, changeAt: change, loweredAt: 3600, hours: 50 }) });
```

```text
visits to the dead server: {
  'ttl 1 day': 46986,
  'ttl 5 min': 0,
  '1 day, lowered a day before': 0
}
```

Знижують TTL **за старий TTL до переїзду** — інакше хтось збереже запис ще зі старим строком. Після переїзду старий сервер тримають увімкненим, доки є відвідувачі: деякі програми на TTL не зважають (Java колись пам'ятала вічно).

Чому тоді не 5 секунд завжди? Кожен промах — зайва подорож для відвідувача, а коли ваш DNS упаде, великий TTL — це час, протягом якого ніхто не помітить.

## 6. Чому не можна вірити

Звичайний DNS нічим не підписаний. Хто встиг відповісти першим із правильним номером, того й правда. Резолвер із підробленим записом дає його **всім** своїм клієнтам — це **отруєння кешу**.

2008 року Ден Камінський показав, що це роблять за секунди: номер запиту — лише 16 бітів, а питати можна про безліч вигаданих піддоменів, щоразу маючи нову спробу. Терміново додали друге випадкове число — **порт відправника**:

```js
const chance = (bits, forged, rounds) => 1 - (1 - forged / 2 ** bits) ** rounds;
for (const [name, bits] of [["id only, 16 bits", 16], ["id and port, 32 bits", 32]]) console.log(name.padEnd(21), `after 1000 races with 100 forged replies each: ${(chance(bits, 100, 1000) * 100).toFixed(3)}%`);
```

```text
id only, 16 bits      after 1000 races with 100 forged replies each: 78.282%
id and port, 32 bits  after 1000 races with 100 forged replies each: 0.002%
```

Захисти різного роду, їх часто плутають:

- **DNSSEC** — **підписи**. Кожна зона підписує свої записи, а батьківська підтверджує її ключ; ланцюжок тягнеться до кореня. Доводить, що відповідь **справжня**. Не приховує нічого. Ціна — складність: прострочений підпис робить домен недосяжним для тих, хто перевіряє.
- **DoH / DoT** — **шифрування** дороги до резолвера (через HTTPS чи TLS). Провайдер не бачить і не підмінює ваших питань. Але резолвер бачить усі: ви обрали, **кому** довіряти, а не перестали довіряти.
- **QNAME minimisation** — резолвер питає корінь лише про `com`, а не про повне ім'я. Менше знають — менше витече.

Остання межа — TLS: якщо вас і завели на чужу адресу, сертифіката на ваше ім'я там немає ([[13 TLS і сертифікати]]).

## 7. Що робить ваш комп'ютер

Програма кличе `getaddrinfo`, і система дивиться по черзі: **файл `hosts`** → власний кеш → резолвер із DHCP. Браузер має ще й свій кеш поверх.

Тому `dig` і браузер можуть відповідати **різне**: `dig` не читає `hosts` і йде просто до сервера. У Node те саме роздвоєння:

- `dns.lookup` — шлях системи, з `hosts`; працює в пулі потоків, тож повільний DNS здатен пригальмувати й читання файлів ([[01 Як влаштований Node]]);
- `dns.resolve4` — справжній запит DNS, `hosts` не бачить.

```js
import dns from "node:dns/promises";

console.log("lookup: ", (await dns.lookup("broadcasthost")).address);
console.log("resolve:", await dns.resolve4("broadcasthost").catch(({ code }) => code));
```

```text
lookup:  255.255.255.255
resolve: ENOTFOUND
```

(`broadcasthost` записано в `hosts` кожного macOS; на Linux візьміть будь-яке ім'я зі свого файлу.)

Ще одна пастка — **домени пошуку**. У Kubernetes ім'я `api` пробують як `api.default.svc.cluster.local` і ще кількома способами; зовнішнє `example.com` спершу теж — і це кілька марних запитів на кожне з'єднання. Крапка в кінці (`example.com.`) каже: ім'я повне, нічого не дописуй.

## Ключовий приклад: «у мене працює, а в колеги старий сайт»

Ви змінили A-запис годину тому. TTL був 3600.

**Спосіб 1 — міркування.** Хто спитав за хвилину до зміни, пам'ятатиме ще 59 хвилин. Хто після — бачить нове. Обидва праві.

**Спосіб 2 — спитати джерело.** Питаємо авторитетний сервер, тоді резолвер колеги. У першого нове, у другого старе з TTL, що зменшується, — отже, чекати рівно стільки.

```bash
dig +short NS example.com
```

```bash
dig @1.1.1.1 example.com A
```

**Спосіб 3 — таблиця можливих відповідей.**

```js
const diagnose = ({ authority, resolver, system, wanted }) => {
  if (authority !== wanted) return "the change was not made (or made in another zone)";
  if (resolver !== wanted) return "the resolver still remembers: wait for its TTL";
  if (system !== wanted) return "hosts file, system or browser cache";
  return "DNS is fine, look at HTTP caches";
};
const wanted = "new";
console.log(diagnose({ wanted, authority: "new", resolver: "old", system: "old" }));
console.log(diagnose({ wanted, authority: "new", resolver: "new", system: "old" }));
console.log(diagnose({ wanted, authority: "old", resolver: "old", system: "old" }));
console.log(diagnose({ wanted, authority: "new", resolver: "new", system: "new" }));
```

```text
the resolver still remembers: wait for its TTL
hosts file, system or browser cache
the change was not made (or made in another zone)
DNS is fine, look at HTTP caches
```

**Урок:** рухайтеся від джерела до себе. Перше місце, де відповідь стала старою, і є причина; «почистити все» лише ховає її.

## Кілька способів зрозуміти

- **Довідкове бюро.** Корінь не знає вулиці, але знає, хто знає країну.
- **Дерево папок навпаки.** `/com/example/www`, де кожна папка — на чужому комп'ютері.
- **Чутка зі строком придатності.** Скільки пам'ятати, вирішує той, хто сказав.

## Передбачте

1. Корінь недоступний годину. Що помітять люди?

*Міркування:* майже нічого: `com` і `ua` резолвери пам'ятають дві доби.

2. Ім'я має три записи A. Кому піде клієнт?

*Міркування:* зазвичай першому, а порядок щоразу інший. Це дешевий розподіл, але мертвий сервер зі списку ніхто сам не викине.

3. Додали новий піддомен, а він «не існує» ще 5 хвилин, хоч раніше його не було зовсім.

*Міркування:* хтось (може, ви) запитав його **до** створення, і запам'яталося «немає». Строк — у SOA.

4. Компанія має `git.corp.example.com`, видимий лише зсередини.

*Міркування:* два різні набори відповідей (split horizon). Увімкнув у браузері DoH — і внутрішнє ім'я зникло.

## Типові помилки

| Помилка | Насправді |
|---|---|
| Зміни «поширюються» | старе забувають |
| Знизити TTL у момент переїзду | за старий TTL до нього |
| CNAME на кореневому імені домену | заборонено |
| DNSSEC приховує запити | підписує; приховує DoH |
| `dig` показує те саме, що браузер | не бачить `hosts` і кешів |

## Шпаргалка

- Корінь → TLD → зона; кожен знає наступного.
- Заглушка → резолвер (кеш) → авторитетні.
- NXDOMAIN — імені немає; порожня відповідь — ім'я є, типу немає; SERVFAIL — зламалося (часто DNSSEC).
- Від джерела до себе.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Хто що робить: заглушка, резолвер, авторитетний сервер?

**2.** Яким записом: а) пошта; б) адреса IPv6; в) обмежити, хто видає сертифікати?

**3.** Чим NXDOMAIN відрізняється від порожньої відповіді?

### Рівень 2. Розуміння

**4.** Чому резолвер питає корінь, а не тримає список усіх серверів `com`?

**5.** Чому TTL в NS для `com` — дві доби, а в CDN — 20–60 секунд?

**6.** Домен працює у всіх, крім тих, хто користується 1.1.1.1. Що підозрювати?

### Рівень 3. Застосування

**7.** Перевірте зону на три помилки: CNAME із сусідами, CNAME на вершині, посилання в нікуди.

```js
const zone = [["@", "SOA", "…"], ["@", "CNAME", "site.cdn.com."], ["www", "CNAME", "app"], ["www", "TXT", "hello"], ["api", "A", "203.0.113.7"]];
const names = new Set(zone.map(([name]) => name));
const problems = zone.filter(([, type]) => type === "CNAME").flatMap(([name, , target]) => [
  ...(name === "@" ? ["CNAME at the top of the zone"] : []),
  ...(name !== "@" && zone.some(([n, t]) => n === name && t !== "CNAME") ? [`${name}: CNAME has neighbours`] : []),
  ...(!target.endsWith(".") && !names.has(target) ? [`${name}: points to missing ${target}`] : []),
]);
console.log(problems);
```

**8.** Напишіть DNS-сервер, що відповідає на `hello.test`, і спитайте його вашим клієнтом.

```js
import dgram from "node:dgram";
import { once } from "node:events";
import { query, read } from "./dns-packet.mjs";

const zone = { "hello.test.": "203.0.113.99" };
const server = dgram.createSocket("udp4");
server.on("message", (packet, { port }) => {
  const { questions } = read(packet);
  const ip = zone[questions[0].name];
  const head = Buffer.from(packet.subarray(0, 12));
  head.writeUInt16BE(ip ? 0x8180 : 0x8183, 2);
  head.writeUInt16BE(ip ? 1 : 0, 6);
  const answer = ip ? Buffer.concat([Buffer.from("c00c000100010000003c0004", "hex"), Buffer.from(ip.split(".").map(Number))]) : Buffer.alloc(0);
  server.send(Buffer.concat([head, packet.subarray(12), answer]), port);
});
await once(server.bind(0, "127.0.0.1"), "listening");
const client = dgram.createSocket("udp4");
for (const name of ["hello.test", "nobody.test"]) {
  client.send(query(7, name, "A"), server.address().port, "127.0.0.1");
  const { code, answers } = read((await once(client, "message"))[0]);
  console.log(name, code, answers);
}
client.close();
server.close();
```

**9.** Домен питають 50 000 резолверів, TTL 60 с. Скільки запитів за секунду отримає авторитетний сервер щонайбільше, і скільки — за TTL 3600?

```js
for (const ttl of [60, 3600]) console.log(ttl, Math.round(50000 / ttl), "per second");
```

### Відповіді

1. Питає одного; бігає деревом і пам'ятає; відповідає за свою зону.

2. MX; AAAA; CAA.

3. Перше — такого імені немає зовсім; друге — ім'я є, але запису цього типу немає.

4. Він і тримає — у кеші. Корінь потрібен, щоб список міг змінитися без зміни програм.

5. `com` майже не змінюється. CDN через DNS веде людей до живого сервера, тож мусить перевести їх швидко.

6. Зламаний DNSSEC: 1.1.1.1 перевіряє підписи й відповідає SERVFAIL, інші — ні.

7. Вивід:

   ```text
   [
     'CNAME at the top of the zone',
     'www: CNAME has neighbours',
     'www: points to missing app'
   ]
   ```

   Ще одна класика, яку ловить остання перевірка, — забута крапка: `site.cdn.com` без неї означає `site.cdn.com.example.com`.

8. Вивід:

   ```text
   hello.test ok [ { name: 'hello.test.', type: 'A', ttl: 60, data: '203.0.113.99' } ]
   nobody.test NXDOMAIN []
   ```

   Питання повертають у відповіді: за ним клієнт звіряє, чи це справді про нього.

9. Вивід:

   ```text
   60 833 per second
   3600 14 per second
   ```

   TTL — це ще й регулятор навантаження.
