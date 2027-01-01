# Домашня мережа: DHCP і NAT

Ви прийшли до друга, ввели пароль від Wi-Fi — і за секунду телефон знає свою адресу, адресу роутера й кого питати про імена. Ніхто нічого не налаштовував. А ще за хвилину п'ять пристроїв говорять зі світом **однією** адресою, і кожна відповідь потрапляє саме до того, хто питав. Обидва дива робить коробочка в коридорі.

Пов'язані нотатки: [[04 IP-адреси й підмережі]], [[05 Шлях пакета між роутерами]], [[09 Порти, сокети й UDP]], [[Інтернет — зміст]].

---

## 1. Що в коробці

«Роутер» з магазину — це п'ять пристроїв в одному корпусі:

- **комутатор** — кілька гнізд для кабелів (рівень 2);
- **точка доступу** — те саме для радіо;
- **роутер** — між домашньою мережею й провайдером (рівень 3);
- **DHCP-сервер** — роздає адреси;
- **NAT і файрвол** — підмінює адреси й не пускає незнайомих.

А ще відповідає на запити DNS, передаючи їх далі. Іноді сюди ж вбудовано **модем** або **ONT** — перетворювач світла на Ethernet.

Корисно тримати їх окремо в голові: «Wi-Fi є, інтернету немає» означає, що друга частина працює, а третя — ні.

## 2. DHCP: адреса в позичку

У телефона ще немає адреси, і він не знає, кого питати. Тому кричить усім: від `0.0.0.0` до `255.255.255.255`.

```text
телефон → усім     DISCOVER   є тут хто, хто дає адреси?
роутер  → йому     OFFER      візьми 192.168.0.23
телефон → усім     REQUEST    беру 192.168.0.23 у роутера 192.168.0.1
роутер  → йому     ACK        твоя на 24 години; маска /24; шлюз …1; DNS …1
```

Чому третій крок знову **усім**, якщо роутер уже відомий? Серверів могло відповісти кілька: решта почує, що обрали не їх, і поверне свої пропозиції в запас.

Чому **позичка**, а не подарунок? Гості приходять і йдуть, не прощаючись. Без строку адреси кав'ярні скінчилися б за день:

```js
const createDhcp = ({ pool, lease }) => {
  const taken = new Map();
  const free = (now) => pool.find((ip) => !(taken.get(ip)?.until > now));
  return {
    ask(mac, now) {
      const mine = [...taken].find(([, entry]) => entry.mac === mac)?.[0];
      const ip = mine && (taken.get(mine).mac === mac) ? mine : free(now);
      if (!ip) return "no answer";
      taken.set(ip, { mac, until: now + lease });
      return ip;
    },
  };
};
const pool = Array.from({ length: 50 }, (_, i) => `10.0.0.${i + 10}`);
const day = (lease) => {
  const dhcp = createDhcp({ pool, lease });
  let refused = 0;
  for (let minute = 0; minute < 600; minute++) if (minute % 3 === 0 && dhcp.ask(`guest-${minute}`, minute) === "no answer") refused++;
  return refused;
};
console.log("200 guests, 50 addresses, refused:", { "lease 24 h": day(1440), "lease 2 h": day(120) });
const home = createDhcp({ pool, lease: 60 });
console.log("same phone again:", home.ask("phone", 0), home.ask("laptop", 1), home.ask("phone", 200));
```

```text
200 guests, 50 addresses, refused: { 'lease 24 h': 150, 'lease 2 h': 0 }
same phone again: 10.0.0.10 10.0.0.11 10.0.0.10
```

На половині строку пристрій тихо продовжує позичку. Якщо сервер мовчить — користується до кінця, а тоді лишається ні з чим і вигадує собі `169.254.x.x`.

Роутер охоче віддає **ту саму** адресу знайомому. Якщо потрібна гарантія (принтер, домашній сервер) — закріпіть її за MAC у налаштуваннях роутера: це краще, ніж прописувати адресу в самому пристрої й колись отримати двох з однаковою.

DHCP вірить усім. Чужий сервер у мережі може роздати свій шлюз і свій DNS — і весь трафік піде крізь нього. У компаніях комутатори пропускають відповіді DHCP лише з дозволених портів.

## 3. NAT: одна адреса на всіх

Провайдер дав одну публічну адресу, пристроїв п'ять. Приватні адреси в інтернеті не ходять ([[04 IP-адреси й підмережі]]). Роутер робить хитрість: підставляє **свою** адресу й **новий порт** і записує, хто за цим портом.

`nat.mjs`

```js
export const createNat = (publicAddress, { first = 40000, timeout = 120, strict = true } = {}) => {
  const byInside = new Map();
  const byPort = new Map();
  let next = first;
  const fixed = new Map();
  return {
    forward: (port, inside) => fixed.set(port, inside),
    out({ from, to }, now = 0) {
      let entry = byInside.get(from);
      if (!entry || now - entry.seen > timeout) {
        entry = { inside: from, port: next++, peers: new Set() };
        byInside.set(from, entry);
        byPort.set(entry.port, entry);
      }
      entry.seen = now;
      entry.peers.add(to);
      return { from: `${publicAddress}:${entry.port}`, to };
    },
    in({ from, to }, now = 0) {
      const port = Number(to.split(":")[1]);
      if (fixed.has(port)) return { from, to: fixed.get(port) };
      const entry = byPort.get(port);
      if (!entry || now - entry.seen > timeout) return "dropped: nobody asked";
      if (strict && !entry.peers.has(from)) return "dropped: a stranger";
      return { from, to: entry.inside };
    },
  };
};
```

```js
import { createNat } from "./nat.mjs";

const nat = createNat("203.0.113.50");
const site = "198.51.100.7:443";
console.log("phone out: ", nat.out({ from: "192.168.0.23:50000", to: site }));
console.log("laptop out:", nat.out({ from: "192.168.0.9:50000", to: site }));
console.log("reply:     ", nat.in({ from: site, to: "203.0.113.50:40001" }));
console.log("stranger:  ", nat.in({ from: "192.0.2.66:1234", to: "203.0.113.50:40001" }));
console.log("no record: ", nat.in({ from: site, to: "203.0.113.50:22" }));
nat.forward(8080, "192.168.0.9:3000");
console.log("forwarded: ", nat.in({ from: "192.0.2.66:1234", to: "203.0.113.50:8080" }));
console.log("10 min later:", nat.in({ from: site, to: "203.0.113.50:40000" }, 600));
```

```text
phone out:  { from: '203.0.113.50:40000', to: '198.51.100.7:443' }
laptop out: { from: '203.0.113.50:40001', to: '198.51.100.7:443' }
reply:      { from: '198.51.100.7:443', to: '192.168.0.9:50000' }
stranger:   dropped: a stranger
no record:  dropped: nobody asked
forwarded:  { from: '192.0.2.66:1234', to: '192.168.0.9:3000' }
10 min later: dropped: nobody asked
```

Телефон і ноутбук обрали однаковий порт 50000, і це не завадило: зовні вони 40000 і 40001.

Три наслідки, від яких болить голова:

**Ззовні не постукати.** Немає запису — немає кому віддати. Щоб пустити гостей, запис додають руками: **переадресація порту**.

**Запис старіє.** Роутер не знає, чи розмова закінчена, і забуває мовчазних: TCP — за години, UDP — часто за пів хвилини. Тому чати й ігри шлють «я тут», навіть коли мовчать.

**Одна адреса — багато людей.** Сайт, що блокує «за IP», карає весь гуртожиток.

NAT **не файрвол**, хоч і схожий: незнайомих він не пускає не з обережності, а тому, що не знає, куди їх подіти. А те, що ви самі запустили всередину, він випустить назовні охоче.

## 4. CGNAT: NAT за NAT

Адрес бракує й провайдерові. Тоді він дає вашому роутеру адресу з `100.64.0.0/10` і робить **ще один** NAT — спільний для сотень домів.

Ознака: адреса на зовнішньому боці роутера не збігається з тією, яку бачать сайти. Переадресація порту тоді не допоможе: вона відкриває ваші двері, а замкнено ще й під'їзд. Виходи — IPv6, платна публічна адреса або тунель назовні.

Скільки людей може жити за однією адресою? Портів 64 тисячі, телефон тримає сотню-дві з'єднань:

```js
for (const each of [100, 200, 500]) console.log(`${each} connections per phone: ${Math.floor((65536 - 1024) / each)} phones behind one address`);
```

```text
100 connections per phone: 645 phones behind one address
200 connections per phone: 322 phones behind one address
500 connections per phone: 129 phones behind one address
```

Насправді більше: той самий зовнішній порт можна вживати до **різних** серверів водночас, бо з'єднання — це четвірка адрес і портів ([[09 Порти, сокети й UDP]]).

## 5. Двоє за NAT хочуть говорити

Відеодзвінок: обидва вдома, обох ззовні не видно. Сервер посередині міг би передавати все, але це дорого й довго. Тому роблять **пробивання отвору** (hole punching):

1. Обоє питають спільний сервер **STUN**: «якою ти мене бачиш?» — і дізнаються свої зовнішні адреси й порти.
2. Обмінюються ними через нього ж.
3. Обоє **водночас** шлють одне одному. Перший пакет, може, загине об чужий NAT — зате створить запис у **власному**. Наступний пройде.

```js
import { createNat } from "./nat.mjs";

const meet = ({ symmetric = false } = {}) => {
  const ann = createNat("203.0.113.1");
  const bob = createNat("198.51.100.2");
  const inside = { ann: "192.168.0.5:7000", bob: "10.0.0.5:7000" };
  const stun = "192.0.2.10:3478";
  const annSeen = ann.out({ from: inside.ann, to: stun }).from;
  const bobSeen = bob.out({ from: inside.bob, to: stun }).from;
  const from = (nat, address, to) => nat.out({ from: symmetric ? `${address}/${to}` : address, to });
  const log = [];
  const first = from(ann, inside.ann, bobSeen);
  log.push(`ann → bob: ${JSON.stringify(bob.in(first))}`);
  const second = from(bob, inside.bob, annSeen);
  log.push(`bob → ann: ${JSON.stringify(ann.in(second))}`);
  log.push(`ann → bob: ${JSON.stringify(bob.in(from(ann, inside.ann, bobSeen)))}`);
  return log.join("\n");
};
console.log(meet());
console.log("— a new port for every destination —");
console.log(meet({ symmetric: true }));
```

```text
ann → bob: "dropped: a stranger"
bob → ann: {"from":"198.51.100.2:40000","to":"192.168.0.5:7000"}
ann → bob: {"from":"203.0.113.1:40000","to":"10.0.0.5:7000"}
— a new port for every destination —
ann → bob: "dropped: a stranger"
bob → ann: "dropped: a stranger"
ann → bob: "dropped: a stranger"
```

Другий випадок — **симетричний** NAT: для кожного співрозмовника новий порт. Те, що побачив STUN, не стосується Боба, і отвір не збігається. Тоді лишається посередник — **TURN**. Програма пробує все по черзі; цю процедуру звуть **ICE**, і на ній стоїть WebRTC.

## 6. Файрвол

Файрвол вирішує не «куди», а «чи можна». Домашній — **зі станом**: пам'ятає, хто почав розмову.

- Почато зсередини → відповіді пропускати.
- Почато ззовні → ні, крім дозволеного.

Без пам'яті довелося б дозволити «усе з порту 443» — і нападник просто слав би зі свого порту 443.

Правила читають згори вниз до першого збігу, останнє — «заборонити решту». Порядок і є змістом:

```js
const decide = (rules, packet) => rules.find(({ when }) => when(packet)).then;
const deny = { when: () => true, then: "deny" };
const web = { when: ({ port }) => port === 443, then: "allow" };
const badGuest = { when: ({ from }) => from.startsWith("192.0.2."), then: "deny" };
const packet = { from: "192.0.2.66", port: 443 };
console.log("ban first:", decide([badGuest, web, deny], packet), "| ban last:", decide([web, badGuest, deny], packet));
```

```text
ban first: deny | ban last: allow
```

Про **викинути** (drop) чи **відмовити** (reject): перше лишає того, хто стукає, чекати тайм-аут, друге відповідає одразу. Усередині компанії відмовляйте — колеги не ламатимуть голову.

## 7. IPv6 удома

Провайдер дає цілий префікс, кожен пристрій має публічну адресу, NAT не потрібен — а файрвол зі станом лишається й робить ту саму справу **чесно**. Дзвінки з'єднуються прямо, переадресація зводиться до «дозволити».

Про приватність: друга половина адреси тимчасова, але перша — спільна на дім, як і публічна IPv4 сьогодні.

## Ключовий приклад: «сервер у мене працює, а друг не бачить»

Гра слухає порт 3000 на ноутбуці. Друг з іншого міста дістає тайм-аут.

**Спосіб 1 — зсередини назовні.** Перевірити кожну двері по черзі: слухає `0.0.0.0`, а не `127.0.0.1`? Файрвол ноутбука дозволяє? Роутер переадресовує 3000? Чи роутер має справжню публічну адресу?

**Спосіб 2 — за видом відмови.** «Відмовлено» одразу — дійшло до комп'ютера, та ніхто не слухає. Тайм-аут — хтось мовчки викинув: файрвол або NAT.

**Спосіб 3 — програма, що називає перші замкнені двері.**

```js
const doors = [
  ["program listens on all interfaces", ({ listen }) => listen !== "127.0.0.1", "refused"],
  ["laptop firewall allows it", ({ firewall }) => firewall, "timeout"],
  ["router forwards the port", ({ forward }) => forward, "timeout"],
  ["router has a public address", ({ wan }) => !/^(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(wan), "timeout"],
];
const check = (setup) => {
  const shut = doors.filter(([, open]) => !open(setup));
  return shut.length ? `friend sees ${[...shut].reverse()[0][2]}; shut: ${shut.map(([name]) => name).join("; ")}` : "works";
};
const setup = { listen: "127.0.0.1", firewall: true, forward: true, wan: "203.0.113.50" };
console.log(check(setup));
console.log(check({ ...setup, listen: "0.0.0.0", forward: false }));
console.log(check({ ...setup, listen: "0.0.0.0", wan: "100.72.3.4" }));
console.log(check({ ...setup, listen: "0.0.0.0" }));
```

```text
friend sees refused; shut: program listens on all interfaces
friend sees timeout; shut: router forwards the port
friend sees timeout; shut: router has a public address
works
```

**Урок:** «відмовлено» і «тайм-аут» — дві різні підказки. Перша каже, що шлях **чистий**.

## Кілька способів зрозуміти

- **Секретарка.** Усі листи йдуть від імені фірми. Вона пам'ятає, хто кому писав, і роздає відповіді. Лист невідомо кому — у кошик.
- **Гардероб.** DHCP видає номерок: поки ви тут, він ваш; пішли — віддадуть іншому.
- **Готельний телефон.** З кімнати дзвоните куди завгодно; ззовні вам — лише через рецепцію.

## Передбачте

1. Ви змінили пароль Wi-Fi. Чи зміняться адреси пристроїв?

*Міркування:* ні: DHCP пам'ятає за MAC. Якщо телефон не вигадав нової.

2. Чат через Wi-Fi приходить із запізненням, коли телефон лежить.

*Міркування:* або NAT забув з'єднання, або телефон приспав радіо. Рятує рідкий «я тут» і системні сповіщення — одне з'єднання на всі програми.

3. Ноутбук звертається до **зовнішньої** адреси свого ж роутера, щоб потрапити на свій сервер.

*Міркування:* багато роутерів не вміють завернути пакет назад (hairpin). Ззовні працює, зсередини — ні. Перевіряйте з мобільного інтернету.

4. Двоє роутерів послідовно, обидва роблять NAT.

*Міркування:* звичайний вебперегляд працює, вхідні з'єднання — лише з переадресацією на обох. Другий краще перевести в режим точки доступу.

## Типові помилки

| Помилка | Насправді |
|---|---|
| NAT — це захист | побічна дія; захищає файрвол |
| «Моя IP» — 192.168.0.9 | світ бачить адресу роутера |
| Переадресація завжди допомагає | не за CGNAT |
| Блокування за IP влучне | зачіпає всіх за NAT |
| Закрите з'єднання NAT помітить | UDP забувають просто за часом |

## Шпаргалка

- DORA: Discover, Offer, Request, Ack; адреса — у позичку.
- NAT: (приватна:порт) ↔ (публічна:новий порт), запис створює **вихідний** пакет.
- STUN — дізнатися, TURN — передавати, ICE — спробувати все.
- Refused — дійшло; timeout — викинули.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що, крім адреси, каже DHCP?

**2.** Телефон має `169.254.10.3`. Що сталося?

**3.** Чому двоє за одним NAT можуть користуватися тим самим вихідним портом?

### Рівень 2. Розуміння

**4.** Чому NAT мусить змінювати контрольну суму TCP?

**5.** Чому NAT заважає протоколам, які передають адресу **всередині** даних (старий FTP, SIP)?

**6.** Навіщо симетричний NAT, якщо він ламає дзвінки?

### Рівень 3. Застосування

**7.** Порахуйте, як часто слати «я тут», щоб запис UDP із невідомим строком вижив. Строки роутерів: 30, 60, 120, 180 с із частками 10, 30, 40, 20 %.

```js
const routers = [[30, 0.1], [60, 0.3], [120, 0.4], [180, 0.2]];
for (const every of [25, 50, 110]) {
  const alive = routers.filter(([limit]) => limit > every).reduce((sum, [, part]) => sum + part, 0);
  console.log(`every ${every} s: ${Math.round(alive * 100)}% stay connected, ${Math.round(86400 / every)} packets a day`);
}
```

**8.** Відтворіть вичерпання портів і покажіть, чому рятує облік за одержувачем.

```js
const open = (ports, connections, perDestination) => {
  const used = new Set();
  let failed = 0;
  for (let i = 0; i < connections; i++) {
    const target = `server-${i % 20}`;
    const port = Array.from({ length: ports }, (_, p) => p).find((p) => !used.has(perDestination ? `${p}>${target}` : p));
    if (port === undefined) failed++;
    else used.add(perDestination ? `${port}>${target}` : port);
  }
  return failed;
};
console.log("failed of 500 with 100 ports:", open(100, 500, false), "| per destination:", open(100, 500, true));
```

**9.** Дім із IPv6 без файрвола. Чи легко сторонньому знайти ваш принтер перебором?

```js
console.log((2 ** 64 / 1e6 / 31557600).toFixed(0), "years at a million probes per second");
```

### Відповіді

1. Маску, шлюз, сервери DNS, строк позички.

2. DHCP не відповів, адресу вигадано. Шукайте причину в роутері або в сигналі.

3. Роутер дає кожному інший зовнішній.

4. Вона враховує IP-адреси. Без виправлення одержувач викине пакет як зіпсований.

5. Роутер міняє заголовки, а в тексті лишається приватна адреса, недосяжна для співрозмовника.

6. Простіший облік і більше з'єднань на ту саму адресу; часто трапляється в компаніях і мобільних операторів.

7. Вивід:

   ```text
   every 25 s: 100% stay connected, 3456 packets a day
   every 50 s: 90% stay connected, 1728 packets a day
   every 110 s: 60% stay connected, 785 packets a day
   ```

   Звідси типові 25 секунд у WireGuard. Ціна — батарея телефона.

8. `failed of 500 with 100 ports: 400 | per destination: 0` — ключ запису стає четвіркою. Але якщо всі пішли до **одного** сервера, межа та сама.

9. `584542 years at a million probes per second` — перебором — ні. Але адреса стає відома кожному, з ким пристрій говорив, тож файрвол однаково потрібен.
