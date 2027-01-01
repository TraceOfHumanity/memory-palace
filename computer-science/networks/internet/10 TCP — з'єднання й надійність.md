# TCP: з'єднання й надійність

Мережа губить пакети, подвоює їх і міняє місцями. Ви відкриваєте з'єднання — і байти приходять усі, по одному разу, по порядку. TCP будує надійне з ненадійного, маючи лише три речі: **номери, підтвердження й годинник**. Розберемо, як саме, — і чого він, попри загальну думку, **не** обіцяє.

Пов'язані нотатки: [[09 Порти, сокети й UDP]], [[11 TCP — вікна й перевантаження]], [[08 Мережа нижче HTTP]], [[Інтернет — зміст]].

---

## 1. Що обіцяно

Програма бачить **трубу байтів** в обидва боки:

- усе, що записано, прийде — або з'єднання помре з помилкою;
- у порядку, без дірок і повторів;
- не швидше, ніж одержувач устигає читати.

Чого не обіцяно:

- **меж** — два `write` можуть прийти одним шматком, один — трьома;
- строку;
- що **програма** на тому боці щось зробила: підтверджує ядро;
- що ви дізнаєтеся про смерть співрозмовника, якщо мовчите.

Третій і четвертий рядки — джерело найбільшої кількості помилок у мережевих програмах.

## 2. Заголовок

```text
| порт звідки      | порт куди        |
| SEQ — номер першого байта тут       |
| ACK — який байт чекаю наступним     |
| довжина | SYN ACK FIN RST PSH | вікно |
| сума             | терміново        |
| додаткове: MSS, масштаб вікна, SACK, мітки часу |
```

Ключове: нумеруються **байти**, а не пакети. `SEQ 1000, довжина 500` — байти 1000–1499. Відповідь `ACK 1500` — «усе **до** 1500 є, чекаю на 1500». Підтвердження **накопичувальне**: загублений ACK не біда, наступний скаже більше.

## 3. Рукостискання

```text
клієнт                          сервер
  SYN      seq=x        ──►
           ◄──      SYN+ACK  seq=y, ack=x+1
  ACK      ack=y+1      ──►     (тут уже можна нести дані)
```

**Чому три?** Кожен мусить знати, що **його** номер почули. Після двох повідомлень клієнт знає це про себе, а сервер — ні. Чим це небезпечно, покаже старий SYN, що заблукав і прийшов через хвилину після закриття:

```js
const server = (needsThird) => {
  const open = new Set();
  return {
    syn: (from) => (needsThird ? "half-open" : (open.add(from), "open")),
    ack: (from, valid) => valid && open.add(from),
    open,
  };
};
for (const steps of [2, 3]) {
  const s = server(steps === 3);
  s.syn("old duplicate");
  const clientKnowsIt = false;
  s.ack("old duplicate", clientKnowsIt);
  console.log(steps, "steps: server holds", s.open.size, "ghost connections");
}
```

```text
2 steps: server holds 1 ghost connections
3 steps: server holds 0 ghost connections
```

На несподіваний SYN+ACK живий клієнт відповість `RST` — «не знаю такого», — і привид зникне.

**Чому початкові номери випадкові?** Дві причини. Щоб запізнілі пакети попереднього з'єднання з тією самою четвіркою не влучили в нове. І щоб чужинець, не бачачи розмови, не вгадав номера й не вставив свого.

**Ціна** — одна подорож туди й назад до першого корисного байта. TLS додасть ще одну ([[13 TLS і сертифікати]]).

Між SYN і ACK сервер тримає напіввідкрите з'єднання. Потік SYN без продовження (**SYN flood**) вичерпує цю чергу. Захист дотепний — **SYN cookie**: сервер не запам'ятовує нічого, а ховає потрібне у свій початковий номер; чесний клієнт поверне його в ACK, і сервер відновить розмову з нього самого.

## 4. Чотири біди й одна відповідь

Зберемо приймач і передавач. Канал із минулої нотатки губить, подвоює й переставляє:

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

`tcp.mjs`

```js
export const createReceiver = (reply, deliver) => {
  let expected = null;
  const held = new Map();
  return (segment) => {
    if (segment.syn) expected ??= segment.seq + 1;
    if (expected === null) return;
    if (segment.data && segment.seq + segment.data.length > expected) held.set(segment.seq, segment.data);
    for (let moved = true; moved; ) {
      moved = false;
      for (const [seq, data] of held) {
        if (seq > expected) continue;
        held.delete(seq);
        const fresh = data.slice(expected - seq);
        if (fresh) deliver(fresh), (expected += fresh.length), (moved = true);
      }
    }
    reply({ ack: expected, sack: [...held].map(([seq, data]) => [seq, seq + data.length]) });
  };
};

export const createSender = (net, transmit, text, { mss = 4, window = 16, rto = 60, start = 1000, log = () => {} } = {}) => {
  let base = start;
  let next = start + 1;
  let duplicates = 0;
  const end = start + 1 + text.length;
  const slice = (seq) => ({ seq, data: text.slice(seq - start - 1, seq - start - 1 + mss) });
  const post = (segment, why) => {
    log(net.now, why, segment);
    transmit(segment);
    net.after(rto, () => base <= segment.seq && post(segment, "timeout"));
  };
  const fill = () => {
    while (next < end && next < base + window) {
      const segment = slice(next);
      post(segment, "send");
      next += segment.data.length;
    }
  };
  post({ seq: start, syn: true }, "send");
  return ({ ack }) => {
    if (ack > base) {
      base = ack;
      duplicates = 0;
      fill();
    } else if (ack === base && ack < next && ++duplicates === 3) {
      log(net.now, "three duplicate ACKs", slice(base));
      transmit(slice(base));
    }
  };
};
```

```js
import { createChannel } from "./channel.mjs";
import { createReceiver, createSender } from "./tcp.mjs";

const talk = (text, options, show) => {
  const net = createChannel(options);
  let received = "";
  let acknowledge;
  const receiver = createReceiver((ack) => net.send(ack, (a) => acknowledge(a)), (data) => (received += data));
  acknowledge = createSender(net, (segment) => net.send(segment, receiver), text, { log: show ? (now, why, { seq, syn, data }) => console.log(`${now.toFixed(0).padStart(4)} ms ${why.padEnd(20)} ${syn ? "SYN" : `${seq} ${JSON.stringify(data)}`}`) : undefined });
  net.run();
  return received;
};
console.log(talk("hello, network!!", { loss: 0.2, jitter: 15, seed: 21 }, true));
let wrong = 0;
const text = "the quick brown fox jumps over the lazy dog".repeat(4);
for (let seed = 1; seed <= 500; seed++) if (talk(text, { loss: 0.25, duplicate: 0.2, jitter: 40, seed }) !== text) wrong++;
console.log("500 awful networks, damaged transfers:", wrong);
```

```text
   0 ms send                 SYN
  60 ms timeout              SYN
 103 ms send                 1001 "hell"
 103 ms send                 1005 "o, n"
 103 ms send                 1009 "etwo"
 103 ms send                 1013 "rk!!"
 163 ms timeout              1009 "etwo"
 163 ms timeout              1013 "rk!!"
hello, network!!
500 awful networks, damaged transfers: 0
```

Кожна біда зустріла свою відповідь:

| Біда | Чим знято |
|---|---|
| загублено | тайм-аут → повтор |
| подвоєно | номер менший за очікуваний → ігнорувати |
| переставлено | притримати, доки не заповниться діра |
| загублено ACK | наступний ACK накопичувальний |

Зверніть увагу на `data.slice(expected - seq)`: повторений шматок може **перекриватися** з отриманим. Оскільки номеруються байти, нове просто відрізають.

## 5. Скільки чекати

Тайм-аут малий — зайві повтори; великий — довгі паузи. Відстань буває 1 мс, а буває 300, і коливається. Тому TCP **вимірює**: згладжене середнє SRTT і згладжене відхилення RTTVAR.

$$RTO = SRTT + 4\cdot RTTVAR$$

```js
const estimator = ({ min = 0 } = {}) => {
  let srtt, dev;
  return (sample) => {
    if (srtt === undefined) [srtt, dev] = [sample, sample / 2];
    else {
      dev = 0.75 * dev + 0.25 * Math.abs(srtt - sample);
      srtt = 0.875 * srtt + 0.125 * sample;
    }
    return Math.max(min, Math.round(srtt + 4 * dev));
  };
};
const calm = estimator();
const shaky = estimator();
console.log("steady 100:      ", Array.from({ length: 12 }, () => calm(100)).join(" "));
console.log("100 and 140 mixed:", Array.from({ length: 12 }, (_, i) => shaky(i % 2 ? 140 : 100)).join(" "));
console.log("one spike of 300: ", [100, 300, 100, 100, 100, 100].map(calm).join(" "));
```

```text
steady 100:       300 250 213 184 163 147 136 127 120 115 111 108
100 and 140 mixed: 300 295 252 255 226 233 213 221 206 214 203 210
one spike of 300:  106 330 300 275 253 233
```

Чому не просто «подвійне середнє»? Бо важить **розкид**: рівна мережа дозволяє чекати майже рівно стільки, скільки треба, а нервова вимагає запасу. Це відхилення додали 1988 року, після того як інтернет ліг від зайвих повторів.

Дві тонкощі:

- **Повторений** пакет не вимірюють: невідомо, на яку з копій прийшла відповідь (правило Карна). Мітки часу в заголовку знімають сумнів.
- Після кожного невдалого повтору RTO **подвоюють**. Linux не чекає менше ніж 200 мс — тому одна втрата в кінці розмови коштує дорого.

## 6. Швидше за годинник

Годинник повільний. Є краща підказка: після загубленого пакета дійшли наступні, і на кожен приймач каже **те саме**: «досі чекаю 1500». Три такі дублікати — і повторюють, не чекаючи тайм-ауту (**швидкий повтор**). Чому три, а не один? Один-два бувають від простої перестановки.

Чого не вистачає: накопичувальний ACK каже, де **перша** діра, і мовчить про решту. **SACK** додає: «маю ще 2000–2999 і 4000–4499». Відправник латає рівно дірки.

Швидкий повтор потребує, щоб **після** втрати щось ішло. Загублено останній пакет відповіді — дублікатам нема звідки взятися, і лишається годинник. Сучасні ядра шлють «пробу хвоста» (TLP), щоб викликати відповідь.

## 7. Прощання

Кожен бік закриває **свою** половину: «більше не скажу», але слухати може.

```text
A ── FIN ──► B      A: усе сказав
A ◄── ACK ── B
A ◄── дані ─ B      B ще говорить
A ◄── FIN ── B
A ── ACK ──► B      A чекає в TIME_WAIT
```

Хто закрив **перший**, входить у **TIME_WAIT** на хвилину (Linux). Навіщо тримати мерця?

1. Його останній ACK міг загубитися: B повторить FIN, і хтось має відповісти.
2. Запізнілі пакети мусять вимерти, перш ніж та сама четвірка почне нову розмову.

Десятки тисяч TIME_WAIT на завантаженому проксі — не помилка, а ознака, що він відкриває коротке з'єднання на кожен запит. Ліки — тримати з'єднання, а не «налаштувати ядро».

Інший стан, на який варто реагувати, — **CLOSE_WAIT**: співрозмовник закрив, а **ваша** програма — ні. Ядро чекатиме на неї вічно. Сотні CLOSE_WAIT — це забуте `close()` у вашому коді.

**RST** — обрив без прощання: «такого з'єднання немає». Його шле ядро, коли порт ніхто не слухає, або програма, яка закрила сокет, не дочитавши. Отримане, але не прочитане, при цьому **гине**:

```js
import net from "node:net";
import { once } from "node:events";

const meet = async (close) => {
  const server = net.createServer((socket) => {
    socket.on("error", () => {});
    close(socket);
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  const client = net.connect(server.address().port, "127.0.0.1");
  const events = [];
  client.on("data", (d) => events.push(`data ${d}`));
  client.on("end", () => events.push("end"));
  client.on("error", ({ code }) => events.push(code));
  await new Promise((resolve) => client.on("close", resolve));
  server.close();
  return events.join(", ");
};
console.log("end():            ", await meet((s) => s.end("bye")));
console.log("resetAndDestroy():", await meet((s) => s.resetAndDestroy()));
const lonely = net.connect(1, "127.0.0.1");
lonely.on("error", ({ code }) => console.log("nobody listens:   ", code));
```

```text
end():             data bye, end
resetAndDestroy(): ECONNRESET
nobody listens:    ECONNREFUSED
```

Запам'ятайте різницю: `ECONNREFUSED` — RST на SYN, ніхто не слухає; `ECONNRESET` — RST посеред розмови; `EPIPE` — пишете в уже закрите; `ETIMEDOUT` — ніхто не відповідає взагалі.

## 8. Тиша

Якщо обоє мовчать, TCP не шле **нічого**. Витягніть кабель на годину, вставте — розмова триває. Це гарно — і небезпечно: якщо співрозмовник зник без FIN (вимкнули світло), ви не дізнаєтеся, доки не спробуєте щось сказати. Сервер збирає мертві з'єднання роками.

- **TCP keepalive** — порожні проби, типово після **двох годин** тиші. Скорочують.
- **Власне «ти тут?»** на рівні програми — краще: перевіряє, чи жива **програма**, а не ядро, і підтримує запис у NAT ([[06 Домашня мережа — DHCP і NAT]]).
- **Тайм-аут на кожну операцію** — обов'язково. «Безмежно» — типове значення в багатьох бібліотеках.

## Ключовий приклад: чи дійшло?

Клієнт надіслав «переказати 100» і отримав `ECONNRESET` перед відповіддю. Чи переказано?

**Спосіб 1 — переглянути випадки.** Запит не дійшов → ні. Дійшов, сервер упав до запису → ні. Записав, упав до відповіді → **так**. Відповів, відповідь загинула → **так**. Клієнт бачить усі чотири **однаково**.

**Спосіб 2 — спробувати зробити TCP розумнішим.** «Хай ACK означатиме виконано»: але ACK теж може загубитися. Ще одне підтвердження — і воно теж. Це задача двох генералів: скінченною кількістю повідомлень через ненадійний канал спільної певності не досягти.

**Спосіб 3 — зробити повтор безпечним.** Дати переказові номер; сервер виконує кожен номер раз.

```js
const createBank = (remembers) => {
  const done = new Map();
  const bank = { moved: 0, pay(id) { if (remembers && done.has(id)) return done.get(id); bank.moved += 100; done.set(id, "ok"); return "ok"; } };
  return bank;
};
const random = (seed) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const run = ({ remembers, retries }) => {
  const next = random(2);
  const bank = createBank(remembers);
  for (let id = 0; id < 1000; id++) for (let i = 0; i <= retries; i++) {
    const arrived = next() > 0.05;
    if (arrived) bank.pay(id);
    if (arrived && next() > 0.05) break;
  }
  return bank.moved / 100;
};
console.log("1000 payments were meant. done:", { "never repeat": run({ remembers: false, retries: 0 }), "repeat blindly": run({ remembers: false, retries: 5 }), "repeat with a number": run({ remembers: true, retries: 5 }) });
```

```text
1000 payments were meant. done: {
  'never repeat': 940,
  'repeat blindly': 1045,
  'repeat with a number': 1000
}
```

**Урок:** «рівно один раз» — це «принаймні раз» плюс «впізнай повторене». TCP робить це для **пакетів**; для **справ** мусите зробити ви.

## Кілька способів зрозуміти

- **Книжка частинами.** «Маю до 7-ї сторінки, шли з 8-ї». Сторінку 9 притримаю, доки не прийде 8-ма.
- **Телефонна розмова.** «Алло?» — «Алло, чую» — «І я вас чую». Потім «у мене все» — «і в мене все».
- **Касова стрічка.** Кожен байт має номер на нескінченній стрічці. Повтор — той самий відрізок, дірка — видимий пропуск.

## Передбачте

1. Клієнт тричі написав по 100 байтів. Скільки разів спрацює `data` на сервері?

*Міркування:* від одного до скількох завгодно. Межі ставить програма: довжина попереду або роздільник ([[08 Мережа нижче HTTP]]).

2. `write` повернувся без помилки, а сервер уже мертвий.

*Міркування:* байти лягли в буфер ядра. Помилка прийде на **наступному** записі або читанні.

3. Ноутбук заснув на 10 хвилин із відкритим SSH.

*Міркування:* TCP вижив би, але NAT дорогою, можливо, забув запис — тоді зависання. Допомагають проби частіші за пам'ять NAT.

4. Сервер перезапустили — «адреса зайнята».

*Міркування:* його старі з'єднання в TIME_WAIT. Сервери вмикають `SO_REUSEADDR` (Node — сам).

## Типові помилки

| Помилка | Насправді |
|---|---|
| Один `send` — один `recv` | потік без меж |
| ACK — програма обробила | отримало ядро |
| TIME_WAIT треба «лікувати» | це захист; тримайте з'єднання |
| CLOSE_WAIT — вина мережі | ваш код не закрив сокет |
| Обрив видно одразу | лише коли щось шлете |

## Шпаргалка

- SEQ — байт, ACK — «чекаю на цей»; накопичувально.
- SYN, SYN+ACK, ACK; FIN + ACK з кожного боку.
- Повтор: RTO = SRTT + 4·RTTVAR або три дублікати.
- Тайм-аут на все; номер на кожну справу.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Надіслано SEQ 5000, 1200 байтів. Який ACK прийде?

**2.** Отримано байти 1–1000 і 2001–3000. Що скаже приймач?

**3.** Що означають `ECONNREFUSED` і `ETIMEDOUT`?

### Рівень 2. Розуміння

**4.** Чому TIME_WAIT лишається в того, хто закрив першим, і чому через це клієнтам краще закривати самим?

**5.** Чому відхилення беруть із множником 4?

**6.** Мережа переставляє кожен десятий пакет на одне місце. Чи будуть хибні повтори?

### Рівень 3. Застосування

**7.** Розберіть перші 20 байтів TCP-заголовка.

```js
const b = Buffer.from("c35001bb000003e8000000005002faf01c460000", "hex");
const flags = ["FIN", "SYN", "RST", "PSH", "ACK"].filter((_, i) => b[13] & (1 << i));
console.log({ from: b.readUInt16BE(0), to: b.readUInt16BE(2), seq: b.readUInt32BE(4), ack: b.readUInt32BE(8), header: (b[12] >> 4) * 4, flags, window: b.readUInt16BE(14) });
```

**8.** Напишіть SYN cookie: сервер не пам'ятає нічого, але впізнає свій номер.

```js
import { createHmac } from "node:crypto";

const secret = "server-secret";
const cookie = (client, minute) => createHmac("sha256", secret).update(`${client}|${minute}`).digest().readUInt32BE(0);
const accept = (client, ack, minute) => [minute, minute - 1].some((m) => cookie(client, m) + 1 === ack);
const given = cookie("192.0.2.1:50000", 100);
console.log(accept("192.0.2.1:50000", given + 1, 101), accept("192.0.2.2:50000", given + 1, 101), accept("192.0.2.1:50000", given + 1, 105));
```

**9.** Порівняйте час до відновлення загубленого пакета: посередині потоку і в самому кінці. RTT 50 мс, пакети щомілісекунди, RTO 250 мс.

```js
const rtt = 50;
const middle = 3 * 1 + rtt;
console.log("middle:", middle, "ms until the repeat is sent | last packet:", 250, "ms");
```

### Відповіді

1. 6200.

2. ACK 1001 і SACK 2001–3001: «чекаю на 1001, але маю і той шматок».

3. Перше — комп'ютер відповів, що ніхто не слухає; друге — жодної відповіді: немає комп'ютера, обрив або файрвол мовчки викидає.

4. Останній ACK шле саме він. Якщо першим закриває сервер, тисячі мертвих записів збираються в нього; у клієнтів — по одному.

5. Емпіричний запас: менше — часті хибні повтори при коливаннях, більше — зайве чекання. У рівній мережі відхилення прямує до нуля, і множник не шкодить.

6. Ні: один дублікат ACK, а поріг — три.

7. Вивід:

   ```text
   {
     from: 50000,
     to: 443,
     seq: 1000,
     ack: 0,
     header: 20,
     flags: [ 'SYN' ],
     window: 64240
   }
   ```

   Перший пакет розмови з HTTPS-сервером.

8. `true false false` — чужа адреса й застаріле — відмова. Справжній cookie ще ховає в тих самих 32 бітах розмір сегмента.

9. `middle: 53 ms until the repeat is sent | last packet: 250 ms` — у п'ять разів довше. Для коротких відповідей хвіст — це майже вся відповідь, тому вебсайти так страждають навіть від малих втрат.
