# CDN, проксі й балансування

Адреса одна, а за нею — тисячі машин на п'яти континентах. Ви їх не бачите, і в цьому вся суть: між вами й програмою стоять посередники, кожен з яких прийняв за вас рішення. Хто вони, за яким правилом вибирають сервер — і чому «додати ще один сервер» іноді робить гірше?

Пов'язані нотатки: [[08 BGP і глобальна мережа]], [[15 HTTP — кеш, cookie й з'єднання]], [[12 Балансування навантаження в nginx]], [[18 Швидкість мережі]], [[Інтернет — зміст]].

---

## 1. Посередник, і на чийому він боці

- **Прямий проксі** (forward) — на боці **клієнта**: компанія випускає всіх через один вихід. Сервер бачить проксі.
- **Зворотний проксі** (reverse) — на боці **сервера**: приймає світ, роздає всередину. Клієнт не знає, що за ним.

Зворотний робить за вас нудне: TLS, HTTP/2 і /3, стиснення, обмеження швидкості, повільних клієнтів, журнали. Програмі лишається тільки програма.

Плата: справжня адреса клієнта зникає — для сервера всі запити «від проксі». Її передають заголовком:

```text
X-Forwarded-For: 203.0.113.9, 10.0.0.5
X-Forwarded-Proto: https
```

Кожен дописує **праворуч** того, від кого отримав. Клієнт може прислати свій `X-Forwarded-For` з чим завгодно, тож вірити можна лише тому, що дописали **ваші**:

```js
const clientOf = (header, socketAddress, trusted) => {
  const chain = [...(header ? header.split(",").map((s) => s.trim()) : []), socketAddress];
  while (chain.length > 1 && trusted.has(chain.at(-1))) chain.pop();
  return chain.at(-1);
};
const ours = new Set(["10.0.0.5", "10.0.0.6"]);
const header = "1.2.3.4, 203.0.113.9, 10.0.0.5";
console.log("leftmost (wrong):", header.split(",")[0], "| from the right:", clientOf(header, "10.0.0.6", ours));
console.log("someone came past the proxy:", clientOf("1.2.3.4", "198.51.100.77", ours));
```

```text
leftmost (wrong): 1.2.3.4 | from the right: 203.0.113.9
someone came past the proxy: 198.51.100.77
```

Взяли ліве — і будь-хто обійшов обмеження «100 запитів з адреси», вигадуючи нову щоразу.

## 2. L4 чи L7

| | L4 (транспорт) | L7 (HTTP) |
|---|---|---|
| Бачить | адреси, порти | шлях, заголовки, cookie |
| Ділить | **з'єднання** | **запити** |
| TLS | пропускає наскрізь | завершує |
| Повторити запит деінде | не може | може |
| Ціна | мізерна | розбирати кожен запит |

Великі сервіси мають обидва: L4 попереду приймає мільйони з'єднань і роздає L7.

Різниця вдаряє, щойно з'єднання довгі. HTTP/2 між службами — одне з'єднання на години: L4 раз вибрав сервер, і всі запити туди. Додали новий сервер — стоїть порожній.

## 3. Кому дати наступний

```js
const random = (seed) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const simulate = (choose, { servers = 10, slow = 1, load = 0.8, jobs = 60000 } = {}) => {
  const next = random(7);
  const speed = Array.from({ length: servers }, (_, i) => (i < slow ? 0.5 : 1));
  const queues = Array.from({ length: servers }, () => []);
  const waits = [];
  let now = 0;
  const total = speed.reduce((a, b) => a + b);
  for (let i = 0; i < jobs; i++) {
    now += -Math.log(1 - next()) / (load * total);
    for (const q of queues) while (q.length && q[0] <= now) q.shift();
    const s = choose({ i, queues, next, servers });
    const end = Math.max(now, queues[s].at(-1) ?? 0) - Math.log(1 - next()) / speed[s];
    queues[s].push(end);
    waits.push(end - now);
  }
  waits.sort((a, b) => a - b);
  return { median: +waits[jobs >> 1].toFixed(1), "99%": +waits[Math.floor(jobs * 0.99)].toFixed(1) };
};
const pick = ({ next, servers }) => Math.floor(next() * servers);
const strategies = {
  random: pick,
  "round robin": ({ i, servers }) => i % servers,
  "least busy": ({ queues }) => queues.reduce((best, q, i) => (q.length < queues[best].length ? i : best), 0),
  "best of two": (state) => {
    const [a, b] = [pick(state), pick(state)];
    return state.queues[a].length <= state.queues[b].length ? a : b;
  },
};
for (const [name, choose] of Object.entries(strategies)) console.log(name.padEnd(12), "equal servers", simulate(choose, { slow: 0 }), "| one is half as fast", simulate(choose));
```

```text
random       equal servers { median: 3.4, '99%': 23.4 } | one is half as fast { median: 3.3, '99%': 3662.3 }
round robin  equal servers { median: 2.1, '99%': 15 } | one is half as fast { median: 2, '99%': 3824.2 }
least busy   equal servers { median: 1, '99%': 5.9 } | one is half as fast { median: 1, '99%': 7.3 }
best of two  equal servers { median: 1.7, '99%': 8.1 } | one is half as fast { median: 1.8, '99%': 10.5 }
```

- **По колу** не знає, що один сервер повільний, — його черга росте безкінечно.
- **Найменш зайнятий** найкращий, якщо балансувальник **один**. Кілька незалежних мають застарілі дані: усі бачать, що сервер 3 вільний, і кидаються на нього разом.
- **Кращий із двох навмання** майже такий самий добрий, знає лише про двох і не створює табуна. Один додатковий погляд змінює все.

**Липкість** (sticky): той самий клієнт — той самий сервер. Потрібна, якщо сервер тримає стан у пам'яті. Краще винести стан: липкість робить навантаження нерівним, а смерть сервера — помітною.

## 4. Хеш, який не розсипається

Кеш на кількох машинах: ключ має завжди йти на ту саму. `hash % n` працює, доки n не змінилося:

```js
import { createHash } from "node:crypto";

const hash = (text) => createHash("md5").update(text).digest().readUInt32BE(0);
const modulo = (key, servers) => servers[hash(key) % servers.length];
const ring = (servers, points = 200) => {
  const marks = servers.flatMap((s) => Array.from({ length: points }, (_, i) => [hash(`${s}#${i}`), s])).sort((a, b) => a[0] - b[0]);
  return (key) => {
    const h = hash(key);
    let [low, high] = [0, marks.length];
    while (low < high) {
      const mid = (low + high) >> 1;
      if (marks[mid][0] < h) low = mid + 1;
      else high = mid;
    }
    return marks[low % marks.length][1];
  };
};
const keys = Array.from({ length: 20000 }, (_, i) => `/img/${i}`);
const [five, six] = [5, 6].map((n) => Array.from({ length: n }, (_, i) => `s${i}`));
const moved = (before, after) => `${Math.round((keys.filter((k) => before(k) !== after(k)).length / keys.length) * 100)}% of keys moved`;
console.log("modulo:", moved((k) => modulo(k, five), (k) => modulo(k, six)));
console.log("ring:  ", moved(ring(five), ring(six)));
```

```text
modulo: 84% of keys moved
ring:   14% of keys moved
```

Додали один сервер — і за `% n` майже весь кеш виявився «не там»: джерело отримує всі запити відразу. **Узгоджене хешування** розставляє сервери на колі; ключ іде до найближчого за годинниковою стрілкою. Новий забирає лише свою частку — шосту.

## 5. Чи живий сервер

Балансувальник питає `/health` кожні кілька секунд. Три пастки:

- **Перевірка надто глибока.** Вона питає базу. База на мить забарилася — **усі** сервери «хворі», і сайт зник, хоча міг би показувати кеш. Згадайте Facebook ([[08 BGP і глобальна мережа]]). Запобіжник: якщо хворих понад половину, не вірити перевірці.
- **Надто поверхова.** Порт відкрито, а програма повертає 500. Тому зважають ще й на **справжні** відповіді.
- **Повернення.** Щойно ожилому не давати одразу повної частки: холодні кеші вб'ють його знову.

Перед вимкненням сервер **зливають** (draining): нових запитів не дають, старим дозволяють скінчитися.

## 6. Повтори, що добивають

Сервер відповів помилкою — спробуймо іншого? Розумно, доки не погано **всім**:

```js
const amplify = (layers, tries) => tries ** layers;
console.log("three layers, three tries each:", amplify(3, 3), "requests to the database from one click");
const day = (budget) => {
  const capacity = 100;
  let waiting = 0;
  const served = [];
  for (let t = 0; t < 30; t++) {
    const fresh = t >= 5 && t < 8 ? 150 : 80;
    const incoming = fresh + Math.min(waiting, budget * fresh);
    const good = incoming <= capacity ? incoming : Math.max(0, capacity - (incoming - capacity) * 0.5);
    waiting = (incoming - good) * 2;
    served.push(Math.round(good));
  }
  return served.join(" ");
};
console.log("unlimited retries:", day(Infinity));
console.log("at most 10% extra:", day(0.1));
```

```text
three layers, three tries each: 27 requests to the database from one click
unlimited retries: 80 80 80 80 80 75 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0
at most 10% extra: 80 80 80 80 80 75 68 68 88 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80 80
```

Сплеск тривав три кроки, а сервіс із необмеженими повторами не підвівся **ніколи**: повтори самі стали навантаженням. Це **метастабільна відмова**. Правила:

- повторює **один** рівень, а не кожен;
- лише те, що безпечно ([[14 HTTP — повідомлення]]);
- пауза зростає вдвічі й має **випадкову** частину, щоб усі не прийшли разом;
- **бюджет**: повторів не більше 10 % від запитів;
- **запобіжник** (circuit breaker): після низки невдач якийсь час не питати зовсім.

## 7. CDN

Світло не прискорити — отже, скорочують відстань. **Мережа доставки** має сотні майданчиків (PoP) поруч із людьми.

Як людина потрапляє до близького:

- **Anycast** — та сама адреса всюди, вирішує BGP.
- **DNS** — різна відповідь залежно від того, звідки питають. Вада: видно адресу резолвера, а не людини (частково лікує ECS).

Що дає CDN:

1. **Статика** з кешу поруч. Джерело її не бачить.
2. **Ближче рукостискання.** Навіть якщо відповідь не кешована, TCP і TLS відбуваються з сусіднім містом, а до джерела йде **тепле** з'єднання з великим вікном:

```js
const trips = (bytes, window) => { let [left, n] = [Math.ceil(bytes / 1460), 0]; for (; left > 0; window *= 2, n++) left -= window; return n; };
const direct = ({ rtt, bytes, think }) => 2 * rtt + trips(bytes, 10) * rtt + think;
const throughEdge = ({ near, rtt, bytes, think }) => 2 * near + near + (rtt - near) * trips(bytes, 200) + think + near * (trips(bytes, 10) - 1);
const page = { rtt: 180, near: 10, bytes: 100000, think: 50 };
console.log({ direct: direct(page), "through the edge, not cached": throughEdge(page), "cached at the edge": 2 * page.near + trips(page.bytes, 10) * page.near });
```

```text
{
  direct: 950,
  'through the edge, not cached': 270,
  'cached at the edge': 50
}
```

3. **Щит.** Напад розмазується по сотнях майданчиків.
4. **Код на краю** — дрібні рішення (перенаправлення, мова, перевірка входу) без подорожі додому.

**Ярусний кеш**: сотні майданчиків не йдуть до джерела кожен сам, а питають один спільний. І **злиття запитів**: тисяча людей одночасно питає те, чого немає в кеші, — до джерела йде один запит, решта чекає на нього. Без цього закінчення строку популярної сторінки б'є джерело лавиною:

```js
const createEdge = (origin, { coalesce }) => {
  const [cache, pending] = [new Map(), new Map()];
  return async (key) => {
    if (cache.has(key)) return cache.get(key);
    if (coalesce && pending.has(key)) return pending.get(key);
    const promise = origin(key).then((value) => (cache.set(key, value), pending.delete(key), value));
    pending.set(key, promise);
    return promise;
  };
};
for (const coalesce of [false, true]) {
  let calls = 0;
  const get = createEdge(async (key) => (calls++, await new Promise((r) => setTimeout(r, 20)), key), { coalesce });
  await Promise.all(Array.from({ length: 1000 }, () => get("/news")));
  console.log({ coalesce, originCalls: calls });
}
```

```text
{ coalesce: false, originCalls: 1000 }
{ coalesce: true, originCalls: 1 }
```

Плата за CDN: ще один, хто бачить ваш трафік розшифрованим, ще одне місце, де може зламатися, і строки кешу, про які треба думати.

## 8. Один вхід — одна точка відмови?

Балансувальник не дає впасти серверам. А хто не дає впасти **йому**?

- **Двоє з однією адресою:** один працює, другий слухає його «я живий»; замовк — забирає адресу собі (VRRP) і сповіщає комутатори.
- **Багато з однією адресою:** роутер ділить між ними за хешем (ECMP); хто помер — зник із таблиці. Щоб пакети однієї розмови не пішли до іншого після зміни списку, — знову узгоджене хешування.
- **Кілька адрес у DNS** — найгрубіше: мертва лишається в кешах.

## Ключовий приклад: скільки серверів треба

Піковий потік — 900 запитів/с, сервер витримує 100. Скільки ставити?

**Спосіб 1 — поділити:** 9. Але тоді завантаження 100 % і черга безкінечна ([[05 Шлях пакета між роутерами]]).

**Спосіб 2 — із запасом на чергу:** тримаймося 70 % → 900 / 70 ≈ 13.

**Спосіб 3 — із запасом на смерть.** Машини в трьох зонах; зникла ціла зона — решта двох мають витримати. 13 у двох зонах → 7 на зону → **21**.

```js
const need = ({ rate, each, target, zones }) => {
  const working = Math.ceil(rate / (each * target));
  const perZone = Math.ceil(working / (zones - 1));
  return { working, total: perZone * zones, normalLoad: `${Math.round((rate / (perZone * zones * each)) * 100)}%`, withoutZone: `${Math.round((rate / (perZone * (zones - 1) * each)) * 100)}%` };
};
for (const zones of [2, 3, 5]) console.log(zones, "zones:", need({ rate: 900, each: 100, target: 0.7, zones }));
```

```text
2 zones: { working: 13, total: 26, normalLoad: '35%', withoutZone: '69%' }
3 zones: { working: 13, total: 21, normalLoad: '43%', withoutZone: '64%' }
5 zones: { working: 13, total: 20, normalLoad: '45%', withoutZone: '56%' }
```

**Урок:** ставлять не стільки, скільки треба сьогодні, а стільки, скільки треба **в поганий день**. Що більше зон, то дешевший запас.

## Кілька способів зрозуміти

- **Адміністратор ресторану.** Зустрічає, дивиться, де вільно, садить. Клієнт не обирає офіціанта.
- **Склади.** CDN — крамниця за рогом замість заводу. Те, що беруть часто, лежить поруч.
- **Дві черги в супермаркеті.** Гляньте на дві навмання й станьте в коротшу: майже так само добре, як оглянути всі.

## Передбачте

1. Балансувальник по колу, один сервер миттєво повертає `500`.

*Міркування:* з «найменш зайнятим» буде ще гірше: він завжди вільний, тож **притягує** запити. Звідси потреба виводити за помилками.

2. Сайт за CDN лежить, а CDN показує сторінки.

*Міркування:* `stale-if-error`: кеш рятує читання. Запис не врятує.

3. Обмеження «10 запитів/с з адреси» на сервері за CDN.

*Міркування:* усі «адреси» — адреси CDN. Заблокуєте всіх разом.

4. Нападник дізнався справжню адресу джерела.

*Міркування:* обійде CDN. Джерело має приймати лише від CDN: за списком адрес або з mTLS.

## Типові помилки

| Помилка | Насправді |
|---|---|
| Лівий `X-Forwarded-For` — клієнт | його пише хто завгодно |
| `hash % n` для кешу | зміна n скидає все |
| Здоров'я = база жива | одна база вимкне всіх |
| Повтор на кожному рівні | множення |
| L4 для gRPC | усе на одному сервері |

## Шпаргалка

- L4 — з'єднання, L7 — запити.
- Кращий із двох навмання.
- Узгоджене хешування — для кешів.
- Повтори: один рівень, бюджет, випадкова пауза.
- CDN: близько, щит, злиття запитів.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим прямий проксі відрізняється від зворотного?

**2.** Що таке draining?

**3.** Як anycast і DNS ведуть людину до близького майданчика?

### Рівень 2. Розуміння

**4.** Чому CDN корисна навіть для відповідей, які не можна кешувати?

**5.** Чому паузу між повторами роблять випадковою?

**6.** Чим небезпечна липкість сеансів під час викладення нової версії?

### Рівень 3. Застосування

**7.** Напишіть обмеження «відро жетонів»: 5 на секунду, запас 10.

```js
const createBucket = (rate, size) => {
  let [tokens, last] = [size, 0];
  return (now) => {
    tokens = Math.min(size, tokens + (now - last) * rate);
    last = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
};
const allow = createBucket(5, 10);
const burst = Array.from({ length: 20 }, () => allow(0)).filter(Boolean).length;
let steady = 0;
for (let t = 1; t <= 10; t += 0.05) if (allow(t)) steady++;
console.log({ burst, "10 s at 20 per second": steady });
```

**8.** Напишіть запобіжник: 3 невдачі поспіль — пауза 10 с, потім одна проба.

```js
const createBreaker = (limit, pause) => {
  let [failures, openedAt] = [0, null];
  return (now, call) => {
    if (openedAt !== null && now - openedAt < pause) return "skipped";
    const ok = call();
    if (ok) (failures = 0), (openedAt = null);
    else if (++failures >= limit) openedAt = now;
    return ok ? "ok" : "failed";
  };
};
const run = createBreaker(3, 10);
console.log([0, 1, 2, 3, 8, 12, 13, 22, 23].map((t) => `${t}s ${run(t, () => t >= 20)}`).join(" | "));
```

**9.** Частка влучень у кеш зросла з 90 до 95 %. Як змінилося навантаження на джерело?

```js
const origin = (hit) => 10000 * (1 - hit);
console.log(Math.round(origin(0.9)), "→", Math.round(origin(0.95)), "| and from 99% to 98%:", Math.round(origin(0.99)), "→", Math.round(origin(0.98)));
```

### Відповіді

1. Перший діє за клієнтів, другий — за сервери.

2. Сервер перестає отримувати нове, але закінчує розпочате, і тоді його вимикають.

3. Однаковою адресою, маршрут до якої обирає BGP; або різними адресами у відповіді DNS.

4. Рукостискання й повільний старт проходять поруч, далеку частину несе тепле з'єднання.

5. Інакше всі, кому відмовлено водночас, прийдуть водночас знову.

6. Вимкнений сервер забирає сеанси своїх людей. Якщо стан у спільному сховищі, ніхто не помітить.

7. `{ burst: 10, '10 s at 20 per second': 49 }` — сплеск дозволено в межах запасу, далі — середня швидкість. За першу секунду паузи накопичилося 5 жетонів, решта — по 5 за секунду.

8. `0s failed | 1s failed | 2s failed | 3s skipped | 8s skipped | 12s failed | 13s skipped | 22s ok | 23s ok` — проба на 12-й секунді невдала — одразу нова пауза, а не ще три спроби.

9. `1000 → 500 | and from 99% to 98%: 100 → 200` — удвічі менше. Дивіться на **промахи**: падіння «лише на один відсоток» з 99 до 98 подвоює роботу джерела.
