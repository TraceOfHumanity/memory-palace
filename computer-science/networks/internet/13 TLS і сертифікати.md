# TLS і сертифікати

Ви вводите пароль у кав'ярні. Між вами й банком — чужий роутер, провайдер, ще десяток мереж, і кожна може читати та змінювати байти. За одну подорож туди й назад двоє, що ніколи не зустрічалися й говорять **уголос** при свідках, мають домовитися про таємницю — і ще й переконатися, що кожен говорить саме з тим, із ким думає. Це можливо, і відбувається мільярди разів на день.

Пов'язані нотатки: [[03 Криптографія для розробника]], [[10 TCP — з'єднання й надійність]], [[19 Безпека й приватність мережі]], [[17 HTTPS і TLS у nginx]], [[Інтернет — зміст]].

---

## 1. Три обіцянки

- **Таємність**: сторонній бачить шум.
- **Цілісність**: змінений дорогою байт помітять.
- **Справжність**: на тому кінці — власник імені.

Перші дві без третьої не варті нічого: можна бездоганно таємно розмовляти зі злодієм. Більша частина складності TLS — саме про третю.

Чого TLS **не** обіцяє: що сайт чесний, що сервер не зламано, що ніхто не знає, **з ким** ви говорите.

## 2. Таємниця при свідках

**Обмін Діффі — Геллмана.** Обидва беруть спільне відоме число g. Кожен загадує своє й показує **перетворене**. Перетворити легко, повернути назад — безнадійно:

```js
const power = (base, exponent, modulus) => {
  let result = 1n;
  for (base %= modulus; exponent > 0n; exponent >>= 1n, base = (base * base) % modulus) if (exponent & 1n) result = (result * base) % modulus;
  return result;
};
const [g, p] = [5n, 2147483647n];
const [client, server] = [123456n, 987654n];
const shownByClient = power(g, client, p);
const shownByServer = power(g, server, p);
console.log("everybody sees:", { g, p, shownByClient, shownByServer });
console.log("client computes:", power(shownByServer, client, p), "| server computes:", power(shownByClient, server, p));
let guess = 0n;
let value = 1n;
while (value !== shownByClient) (value = (value * g) % p), guess++;
console.log("listener tried", guess, "numbers — because ours is a toy");
```

```text
everybody sees: {
  g: 5n,
  p: 2147483647n,
  shownByClient: 631435365n,
  shownByServer: 1226847165n
}
client computes: 1068714411n | server computes: 1068714411n
listener tried 123456n numbers — because ours is a toy
```

(gᵃ)ᵇ = (gᵇ)ᵃ — от і весь фокус. У справжньому TLS числа замінено точками еліптичної кривої (X25519), і перебір забрав би більше часу, ніж існує всесвіт.

Кожне з'єднання загадує **нові** числа й потім їх забуває. Тому викравши ключ сервера через рік, записані розмови не розшифрувати: це **пряма таємність** (forward secrecy).

Квантовий комп'ютер, якщо з'явиться, зламає цю математику, а записати трафік можна вже сьогодні. Тому браузери вже поєднують X25519 із **ML-KEM** — постквантовим обміном. Ціна — зайвий кілобайт у першому пакеті.

Від чого обмін **не** захищає: злодій посередині проведе два обміни — з вами й із сервером. Обидва будуть бездоганно таємні. Потрібен доказ особи.

## 3. Хто ручається

Сервер показує **сертифікат**: «відкритий ключ такий-то належить `example.com`», підписаний кимось, кому ви довіряєте. Підпис робиться закритим ключем, перевіряється відкритим.

```text
кореневий CA      ← його відкритий ключ уже лежить у вашій системі
   └─ підписав → проміжний CA
                     └─ підписав → example.com, дійсний до …
```

Навіщо проміжний? Ключ кореня тримають у сейфі без мережі: відкликати корінь — оновити всі пристрої світу. Проміжний можна замінити.

Збудуймо власний центр сертифікації:

```text
$ openssl ecparam -name prime256v1 -genkey -noout -out root.key

$ openssl req -x509 -new -sha256 -key root.key -days 3650 -subj "/CN=My Root" -out root.crt

$ openssl ecparam -name prime256v1 -genkey -noout -out site.key

$ openssl req -new -sha256 -key site.key -subj "/CN=shop.test" -out site.csr

$ printf "subjectAltName=DNS:shop.test,DNS:*.shop.test" > san.txt

$ openssl x509 -req -sha256 -in site.csr -CA root.crt -CAkey root.key -CAcreateserial -days 30 -extfile san.txt -out site.crt 2>/dev/null

$ openssl verify -CAfile root.crt site.crt
site.crt: OK
$ openssl x509 -in site.crt -noout -subject -issuer
subject= /CN=shop.test
issuer= /CN=My Root
```

Зверніть увагу: закритий ключ сайту `site.key` центрові **не показували** — лише запит із відкритим.

Тепер справжня розмова з ним:

```js
import tls from "node:tls";
import { readFileSync } from "node:fs";
import { once } from "node:events";

const file = (name) => readFileSync(name);
const server = tls.createServer({ key: file("site.key"), cert: file("site.crt") }, (socket) => socket.end("secret")).on("tlsClientError", () => {});
await once(server.listen(0, "127.0.0.1"), "listening");
const visit = (options) => new Promise((resolve) => {
  const socket = tls.connect({ port: server.address().port, host: "127.0.0.1", ...options }, () => {
    resolve(`ok: ${socket.getProtocol()}, ${socket.getCipher().name}`);
    socket.destroy();
  });
  socket.on("error", ({ code }) => resolve(code));
});
const ca = file("root.crt");
console.log("trust my root:     ", await visit({ ca, servername: "shop.test" }));
console.log("any.shop.test:     ", await visit({ ca, servername: "any.shop.test" }));
console.log("a.b.shop.test:     ", await visit({ ca, servername: "a.b.shop.test" }));
console.log("another name:      ", await visit({ ca, servername: "bank.test" }));
console.log("root is not trusted:", await visit({ servername: "shop.test" }));
console.log("checks switched off:", await visit({ servername: "bank.test", rejectUnauthorized: false }));
server.close();
```

```text
trust my root:      ok: TLSv1.3, TLS_AES_256_GCM_SHA384
any.shop.test:      ok: TLSv1.3, TLS_AES_256_GCM_SHA384
a.b.shop.test:      ERR_TLS_CERT_ALTNAME_INVALID
another name:       ERR_TLS_CERT_ALTNAME_INVALID
root is not trusted: UNABLE_TO_VERIFY_LEAF_SIGNATURE
checks switched off: ok: TLSv1.3, TLS_AES_256_GCM_SHA384
```

Клієнт перевіряє чотири речі: ланцюжок до знайомого кореня; **ім'я** (зірочка — рівно один рівень); строк; і що сервер справді має закритий ключ. Останнє — підписом під **цією** розмовою: скопіювати чужий сертифікат марно.

Останній рядок — найнебезпечніший у всій нотатці. `rejectUnauthorized: false`, `curl -k`, «тимчасово вимкнути перевірку» лишають таємність, але без справжності: шифрована розмова з будь-ким.

## 4. Рукостискання TLS 1.3

```text
клієнт                                           сервер
ClientHello: версії, шифри, моя частка ключа,
             ім'я сайту (SNI), протоколи (ALPN) ──►
                              ◄── ServerHello: моя частка ключа
                              ◄── {сертифікат, підпис, Finished}   уже зашифровано
{Finished} {GET / …}         ──►
```

**Одна подорож.** Клієнт не питає, який обмін підтримують, а одразу вгадує й надсилає свою частку. Не вгадав — сервер попросить іншу, ще одна подорож.

- **SNI** — ім'я сайту. На одній адресі тисяча сайтів, і сервер мусить знати, чий сертифікат показати, **до** шифрування. Тому ім'я йде відкритим — і провайдер його бачить. **ECH** ховає його, шифруючи ключем, узятим із DNS.
- **ALPN** — домовитися про HTTP/2 чи HTTP/1.1 без зайвої подорожі.
- **Finished** — підсумок усього сказаного. Якби хтось дорогою викреслив сильні шифри («кажуть, вміють лише старе»), підсумки не збіглися б.

З TLS 1.2 викинули все, що роками ламали: RSA-обмін без прямої таємності, CBC, RC4, SHA-1, стиснення. Лишили п'ять шифрів, усі з перевіркою цілості (AEAD). **Менше вибору — менше помилок.**

## 5. Вдруге швидше

Після першої розмови сервер дає **квиток**. Наступного разу клієнт показує його — і сертифікат із підписом не потрібні. Подорожей стільки ж, а роботи й байтів менше (справжні ланцюги важать 3–5 КБ, не як наш один сертифікат):

```js
import net from "node:net";
import tls from "node:tls";
import { readFileSync } from "node:fs";
import { once } from "node:events";

const server = tls.createServer({ key: readFileSync("site.key"), cert: readFileSync("site.crt") }, (socket) => socket.end("x"));
await once(server.listen(0, "127.0.0.1"), "listening");
const visit = (session) => new Promise((resolve) => {
  let ticket;
  const wire = net.connect(server.address().port, "127.0.0.1");
  const socket = tls.connect({ socket: wire, servername: "shop.test", ca: readFileSync("root.crt"), session });
  socket.on("session", (data) => (ticket = data));
  socket.on("end", () => resolve({ reused: socket.isSessionReused(), bytes: wire.bytesRead, ticket }));
  socket.resume();
});
const first = await visit();
const second = await visit(first.ticket);
console.log("first: ", first.reused, first.bytes, "bytes from the server");
console.log("second:", second.reused, second.bytes, "bytes from the server");
server.close();
```

```text
first:  false 2380 bytes from the server
second: true 1376 bytes from the server
```

Є й сміливіше — **0-RTT**: вкласти запит у найперший пакет разом із квитком. Нуль подорожей! Але хто записав цей пакет, може надіслати його **ще раз**, і сервер не відрізнить. Тому 0-RTT лише для того, що безпечно повторювати: `GET`, але не «переказати гроші».

## 6. Чому довіряють центрам — і що, коли даремно

У вашій системі — понад сотня кореневих центрів. **Кожен** може видати сертифікат на **будь-яке** ім'я. Ланцюг міцний, як найслабша ланка: 2011 року зламали голландський DigiNotar і видали фальшивий сертифікат Google.

Відповіддю стали:

- **Прозорість сертифікатів (CT).** Кожен виданий записують у відкриті журнали, з яких нічого не викреслити; без доказу запису браузер не повірить. Підробити можна, **непомітно** — ні. Побічне: усі імена ваших піддоменів видно всьому світові.
- **CAA** в DNS: «лише цей центр».
- **Короткий строк.** Давали на роки; тепер 200 днів, далі ще менше — до 47 у 2029-му. Чому? Бо **відкликання** так і не запрацювало: списки великі, запитувати щоразу довго, а якщо відповіді немає — браузер зазвичай пускає. Простіше, щоб викрадене саме швидко вмирало.

Короткий строк неможливий без автомата. **ACME** (Let's Encrypt): «доведи, що володієш іменем» — центр дає випадкове слово, ви кладете його за певною адресою на сайті або в DNS, він перевіряє з кількох місць світу й видає.

Звідси межа того, що доводить замок: «цей, хто відповідає, **керує цим іменем**». Чи це ваш банк — ні. У `bаnk.com` із кириличною «а» теж чудовий замок.

## 7. Взаємний TLS

Зазвичай особу доводить лише сервер. У **mTLS** сертифікат показує й клієнт. Між службами це краще за спільний пароль: закритий ключ ніколи не йде мережею, а сертифікат живе годину й оновлюється сам. Так працюють service mesh.

Людям mTLS незручний; для них ту саму ідею — підпис замість пароля — втілюють **passkeys**.

## 8. Скільки коштує

```js
import { performance } from "node:perf_hooks";
import { createCipheriv, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const data = randomBytes(64 * 1024 * 1024);
const start = performance.now();
createCipheriv("aes-128-gcm", randomBytes(16), randomBytes(12)).update(data);
const gigabits = (data.length * 8) / ((performance.now() - start) / 1000) / 1e9;
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const from = performance.now();
let signs = 0;
while (performance.now() - from < 200) sign("sha256", Buffer.from("x"), privateKey), signs++;
console.log("one core encrypts more than 5 Gbit/s:", gigabits > 5, "| signs more than 3000 handshakes a second:", signs * 5 > 3000);
```

```text
one core encrypts more than 5 Gbit/s: true | signs more than 3000 handshakes a second: true
```

Процесор майже не помітить. Помітить **годинник**: одна подорож на кожне нове з'єднання. Тому головна оптимізація TLS — тримати з'єднання й завершувати його ближче до людини ([[17 CDN, проксі й балансування]]).

## Ключовий приклад: «сертифікат недійсний» лише в декого

У браузері сайт відкривається, а `curl` і стара програма кажуть «не вдалося перевірити».

**Спосіб 1 — намалювати ланцюг.** Корінь → проміжний → сайт. Клієнт має корінь. Сайт — від сервера. Проміжний… мусить надіслати теж **сервер**.

**Спосіб 2 — чому в браузері добре?** Він завантажує бракуючий сам або пам'ятає з іншого сайту. Отже, сервер налаштовано неправильно, а браузер це ховає.

**Спосіб 3 — відтворити.**

```text
$ openssl ecparam -name prime256v1 -genkey -noout -out mid.key

$ openssl req -new -sha256 -key mid.key -subj "/CN=My Intermediate" -out mid.csr

$ printf "basicConstraints=critical,CA:TRUE" > ca.txt

$ openssl x509 -req -sha256 -in mid.csr -CA root.crt -CAkey root.key -CAcreateserial -days 365 -extfile ca.txt -out mid.crt 2>/dev/null

$ openssl x509 -req -sha256 -in site.csr -CA mid.crt -CAkey mid.key -CAcreateserial -days 30 -extfile san.txt -out leaf.crt 2>/dev/null

$ openssl verify -CAfile root.crt leaf.crt 2>&1 | grep -o 'error 20.*'
error 20 at 0 depth lookup:unable to get local issuer certificate
$ openssl verify -CAfile root.crt -untrusted mid.crt leaf.crt
leaf.crt: OK
$ cat leaf.crt mid.crt > fullchain.crt

```

```js
import tls from "node:tls";
import { readFileSync } from "node:fs";
import { once } from "node:events";

for (const cert of ["leaf.crt", "fullchain.crt"]) {
  const server = tls.createServer({ key: readFileSync("site.key"), cert: readFileSync(cert) }, (s) => s.end()).on("tlsClientError", () => {});
  await once(server.listen(0, "127.0.0.1"), "listening");
  const result = await new Promise((resolve) => {
    const socket = tls.connect({ port: server.address().port, host: "127.0.0.1", servername: "shop.test", ca: readFileSync("root.crt") }, () => (resolve("ok"), socket.destroy()));
    socket.on("error", ({ code }) => resolve(code));
  });
  console.log(cert.padEnd(14), result);
  server.close();
}
```

```text
leaf.crt       UNABLE_TO_VERIFY_LEAF_SIGNATURE
fullchain.crt  ok
```

**Урок:** сервер надсилає **весь ланцюг, крім кореня** (`fullchain`, а не `cert`). Перевіряйте не браузером, а інструментом, який нічого не вгадує.

## Кілька способів зрозуміти

- **Паспорт.** Не важливо, чи знаєте ви людину, — важливо, чи довіряєте тому, хто видав, і чи схоже фото. Фото тут — володіння ключем.
- **Змішування фарб.** Кожен додає таємний колір у спільний, і міняються сумішами. Розділити суміш не можна, а додати свій колір ще раз — можна, і вийде однакове.
- **Запечатаний конверт.** Поштар бачить, кому й звідки й якої товщини, але не зміст.

## Передбачте

1. Провайдер бачить HTTPS-трафік. Що він знає?

*Міркування:* адресу, ім'я (SNI, DNS), час, розміри. Не шлях, не зміст. За розмірами інколи вгадують і сторінку.

2. Корпоративний антивірус читає HTTPS. Як?

*Міркування:* на комп'ютер поставлено **корінь компанії**, і проксі видає сертифікати на льоту. Довіра до кореня = дозвіл підміняти.

3. Годинник ноутбука скинуто на 2020 рік.

*Міркування:* усі сертифікати «ще не дійсні». Незрозумілі помилки TLS — перевірте дату.

4. Програма перевіряє сертифікат сервера, але звертається за IP.

*Міркування:* ім'я не збіжиться, якщо адреси немає в сертифікаті. Вимикати перевірку — не розв'язок; передайте `servername`.

## Типові помилки

| Помилка | Насправді |
|---|---|
| Замок — сайт чесний | керує іменем, не більше |
| Вимкнути перевірку «на час тестів» | дайте свій CA в `ca` |
| Центр має мій закритий ключ | бачить лише відкритий |
| `*.example.com` покриває все | один рівень, і не сам `example.com` |
| Надіслати лише свій сертифікат | разом із проміжним |

## Шпаргалка

- Обмін (таємниця) + сертифікат (хто) + AEAD (шифр і цілість).
- TLS 1.3 — одна подорож; квиток — без сертифікатів; 0-RTT — лише повторюване.
- Перевіряють: ланцюг, ім'я, строк, володіння ключем.
- SNI видно, якщо немає ECH.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які три речі дає TLS?

**2.** Що містить сертифікат і чого там немає?

**3.** Навіщо SNI?

### Рівень 2. Розуміння

**4.** Чому сертифікат можна показувати всім, і його крадіжка нічого не дає?

**5.** Закритий ключ сервера вкрали сьогодні. Чи прочитають учорашні записані розмови?

**6.** Чому через 0-RTT не можна приймати замовлення?

### Рівень 3. Застосування

**7.** Напишіть перевірку імені з зірочкою за правилами.

```js
const matches = (pattern, name) => {
  const [a, b] = [pattern, name].map((s) => s.toLowerCase().split("."));
  return a.length === b.length && a.every((part, i) => part === b[i] || (i === 0 && part === "*" && a.length > 2));
};
for (const [p, n] of [["*.shop.test", "a.shop.test"], ["*.shop.test", "shop.test"], ["*.shop.test", "a.b.shop.test"], ["*.com", "shop.com"], ["Shop.test", "shop.TEST"]]) console.log(p.padEnd(12), n.padEnd(14), matches(p, n));
```

**8.** Покажіть, що AEAD помічає зміну одного біта.

```js
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const [key, nonce] = [randomBytes(16), randomBytes(12)];
const cipher = createCipheriv("aes-128-gcm", key, nonce);
const body = Buffer.concat([cipher.update("pay 100"), cipher.final()]);
const tag = cipher.getAuthTag();
const open = (bytes) => {
  const d = createDecipheriv("aes-128-gcm", key, nonce).setAuthTag(tag);
  const text = d.update(bytes).toString();
  try {
    d.final();
    return text;
  } catch {
    return "rejected";
  }
};
const changed = Buffer.from(body);
changed[4] ^= 8;
console.log(open(body), "|", open(changed));
```

**9.** Сертифікати живуть 90 днів, поновлення пробують за 30 до кінця щодня, спроба невдала з імовірністю 20 %. Чи варто хвилюватися? А якщо строк 47 днів і запас 5?

```js
for (const days of [30, 5]) console.log(`${days} tries:`, (0.2 ** days).toExponential(1));
```

### Відповіді

1. Таємність, цілісність, справжність.

2. Імена, відкритий ключ, строк, видавця, підпис. Закритого ключа немає.

3. Щоб сервер із багатьма сайтами на одній адресі знав, який сертифікат показати.

4. Треба ще підписати поточну розмову закритим ключем.

5. З TLS 1.3 — ні: ключі розмов були тимчасові. Але злодій зможе вдавати сервер надалі, тож сертифікат відкликають і міняють.

6. Записаний пакет можна відтворити; сервер виконає його вдруге.

7. Вивід:

   ```text
   *.shop.test  a.shop.test    true
   *.shop.test  shop.test      false
   *.shop.test  a.b.shop.test  false
   *.com        shop.com       false
   Shop.test    shop.TEST      true
   ```

   Зірочка лише найлівіша, на один рівень, і не над цілою зоною.

8. `pay 100 | rejected` — самого шифрування було б замало: змінений біт перетворив би `100` на `900`, і ніхто б не помітив.

9. Вивід:

   ```text
   30 tries: 1.1e-21
   5 tries: 3.2e-4
   ```

   За випадкових невдач — ні в першому випадку; у другому — один із трьох тисяч, і це вже помітно на великому парку. Але справжні невдачі не випадкові (змінили DNS, закрили порт), тож потрібне сповіщення за кілька днів до кінця.
