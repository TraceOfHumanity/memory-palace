# Paxos

Троє суддів, глядачі кричать варіанти, судді часом непритомніють і забувають усе, крім записаного в блокноті. Листи губляться. Треба обрати **один** варіант — і щоб його вже ніколи не змінили, хоч би хто прокинувся. Лампорт описав розв'язок як історію грецького острова 1989 року; рецензенти не оцінили жарту, і стаття вийшла через дев'ять років. Сьогодні на цій ідеї стоїть половина інтернету.

Пов'язані нотатки: [[08 Неможливе і межі]], [[06 Розсилання і порядок]], [[10 Raft — вибори й журнал]], [[17 Транзакції між серверами]], [[Розподілені системи — зміст]].

---

Код спирається на файли з попередніх нотаток: `sim.mjs` — [[01 Модель розподіленої системи]].

## 1. Чому простіше не виходить

**Один суддя.** Упав — усе стоїть.

**Більшість, кожен приймає перше почуте.** Три варіанти по голосу — більшості нема, а голоси вже віддано. Отже, судді мусять мати змогу **передумати**.

**Передумувати вільно.** Тоді X дістав більшість, його оголошено, а потім більшість передумала на Y. Катастрофа.

Потрібне щось посередині: передумувати можна, **але** якщо якесь значення вже могло перемогти — новий голос мусить бути за нього. Уся хитрість Paxos — як дізнатися «могло перемогти», не маючи всіх на зв'язку.

## 2. Дві фази

Ролі: **заявник** (proposer) і **суддя** (acceptor); вузол зазвичай обидва. Кожна спроба має **номер**, унікальний і зростаючий: наприклад, раунд · n + номер вузла.

**Фаза 1. Підготовка.**
- Заявник: «готуйтеся до номера b».
- Суддя, якщо b більший за все, що обіцяв: **обіцяє** не приймати менших і повідомляє останнє, що прийняв (номер і значення).

**Фаза 2. Прийняття.**
- Заявник, маючи обіцянки більшості: якщо хтось щось прийняв — бере значення з **найбільшим номером**; інакше — своє. «Прийміть (b, v)».
- Суддя приймає, якщо не обіцяв більшого.

Прийняла більшість — значення **обране**. Навіть якщо про це ще ніхто не знає!

Обіцянку й прийняте суддя пише на диск **до** відповіді.

## 3. Чому це правильно

**Теорема.** Якщо (b, v) обрано, то в кожній спробі b′ > b значення теж v.

Хай Q — більшість, яка прийняла (b, v). Заявник b′ зібрав обіцянки більшості Q′. Вони мають спільного суддю s. Коли s обіцяв b′, він **уже** прийняв (b, v): інакше обіцянка заборонила б йому прийняти менший номер b потім. Отже, s розповів про (b, v). Найбільший номер серед розказаних — не менший за b; за індукцією в усіх спробах від b до b′ було v. Отже, заявник візьме v. ∎

Дві фази роблять дві речі водночас: **закривають** минуле (старі спроби вже не пройдуть) і **читають** його. Це той самий прийом, що огорожа з [[02 Фізичний час і оренда]].

`paxos.mjs`

```js
export const paxos = ({ ids, quorum = {}, bug, pause = (ctx) => 20 + ctx.random() * 80, onChosen = () => {} }) => (ctx) => {
  const { disk } = ctx;
  if (bug === "amnesia") Object.assign(disk, { promised: 0, accepted: null });
  disk.promised ??= 0;
  disk.accepted ??= null;
  disk.round ??= 0;
  const half = Math.floor(ids.length / 2) + 1;
  const need = { promise: half, accept: half, ...quorum };
  const all = (message) => ids.forEach((id) => ctx.send(id, message));
  let [attempt, chosen] = [null, null];
  const propose = (value) => {
    if (chosen) return;
    disk.round = Math.max(disk.round, Math.floor(disk.promised / ids.length)) + 1;
    const ballot = disk.round * ids.length + (bug === "same numbers" ? 0 : ids.indexOf(ctx.id));
    attempt = { ballot, value, mine: value, promises: new Map(), accepts: new Set() };
    all({ prepare: ballot });
    ctx.after(pause(ctx), () => attempt?.ballot === ballot && propose(value));
  };
  return {
    propose,
    receive(from, m) {
      if (m.prepare > disk.promised || (bug === "same numbers" && m.prepare === disk.promised)) {
        disk.promised = m.prepare;
        ctx.send(from, { promise: m.prepare, accepted: disk.accepted });
      }
      if (m.promise === attempt?.ballot && attempt) {
        attempt.promises.set(from, m.accepted);
        if (attempt.promises.size !== need.promise) return;
        const found = [...attempt.promises.values()].filter(Boolean).sort((a, b) => b.ballot - a.ballot)[0];
        if (found && bug !== "own value") attempt.value = found.value;
        all({ accept: attempt.ballot, value: attempt.value });
      }
      if (m.accept >= disk.promised) {
        disk.promised = m.accept;
        disk.accepted = { ballot: m.accept, value: m.value };
        ctx.send(from, { accepted: m.accept });
      }
      if (m.accepted === attempt?.ballot && attempt && m.promise === undefined) {
        attempt.accepts.add(from);
        if (attempt.accepts.size === need.accept) {
          onChosen(ctx.id, attempt.value, ctx.now());
          all({ chosen: attempt.value });
        }
      }
      if (m.chosen !== undefined) [chosen, attempt] = [{ value: m.chosen }, null];
    },
  };
};
```

Судимо: кілька заявників, втрати, дублі, падіння й повернення. І три зіпсовані варіанти — перевірити, що кожна деталь справді потрібна.

```js
import { Sim } from "./sim.mjs";
import { paxos } from "./paxos.mjs";

const trial = (seed, { n = 3, ...options }) => {
  const ids = Array.from({ length: n }, (_, i) => `n${i}`);
  const sim = new Sim({ seed, loss: 0.15, twice: 0.1, delay: [1, 20] });
  const values = new Set();
  for (const id of ids) sim.add(id, paxos({ ids, onChosen: (_, v) => values.add(v), ...options }));
  ids.slice(0, 3).forEach((id, i) => sim.at(sim.int(60), () => sim.node(id)?.propose(`v${i}`)));
  for (let i = 0; i < 6; i++) sim.at(sim.int(300), () => {
    const id = sim.pick(ids);
    sim.crash(id);
    sim.after(sim.int(60), () => sim.start(id));
  });
  sim.at(310, () => ids.forEach((id) => sim.node(id)?.propose(`late ${id}`)));
  sim.run(3000);
  return values.size;
};
const report = (options) => {
  const sizes = Array.from({ length: 3000 }, (_, i) => trial(i + 1, options));
  return { "one value": sizes.filter((s) => s === 1).length, "TWO VALUES": sizes.filter((s) => s > 1).length, none: sizes.filter((s) => s === 0).length };
};
console.table({ correct: report({}), "5 nodes": report({ n: 5 }), "push own value": report({ bug: "own value" }), "forget promises in a crash": report({ bug: "amnesia" }), "equal ballot numbers": report({ bug: "same numbers" }) });
```

```text
┌────────────────────────────┬───────────┬────────────┬──────┐
│ (index)                    │ one value │ TWO VALUES │ none │
├────────────────────────────┼───────────┼────────────┼──────┤
│ correct                    │ 3000      │ 0          │ 0    │
│ 5 nodes                    │ 3000      │ 0          │ 0    │
│ push own value             │ 416       │ 2584       │ 0    │
│ forget promises in a crash │ 1124      │ 1876       │ 0    │
│ equal ballot numbers       │ 2717      │ 283        │ 0    │
└────────────────────────────┴───────────┴────────────┴──────┘
```

Правильний варіант не помилився жодного разу; кожна зіпсована деталь — різні «остаточні» рішення.

## 4. Двобій заявників

A готує 1. B готує 2 — і A вже не прийняти. A готує 3 — B не прийняти… Безпека ціла, поступу нема: це FLP в дії. Ліки — випадкова пауза, а краще **один** лідер, якому решта поступається.

```js
import { Sim } from "./sim.mjs";
import { paxos } from "./paxos.mjs";

const time = (pause, seed) => {
  const ids = ["a", "b", "c"];
  const sim = new Sim({ seed, delay: [9, 10] });
  let when = Infinity;
  for (const id of ids) sim.add(id, paxos({ ids, pause, onChosen: (_, v, now) => (when = Math.min(when, now)) }));
  sim.at(0, () => sim.node("a").propose("x"));
  sim.at(15, () => sim.node("b").propose("y"));
  sim.run(5000, () => when < Infinity);
  return when;
};
const report = (pause) => {
  const times = Array.from({ length: 500 }, (_, i) => time(pause, i + 1)).sort((a, b) => a - b);
  return { median: Math.round(times[250]), p99: Math.round(times[495]), "not decided in 5 s": times.filter((t) => t === Infinity).length };
};
console.table({ "retry after exactly 30 ms": report(() => 30), "retry after 30–130 ms": report((ctx) => 30 + ctx.random() * 100) });
```

```text
┌───────────────────────────┬──────────┬──────────┬────────────────────┐
│ (index)                   │ median   │ p99      │ not decided in 5 s │
├───────────────────────────┼──────────┼──────────┼────────────────────┤
│ retry after exactly 30 ms │ Infinity │ Infinity │ 500                │
│ retry after 30–130 ms     │ 53       │ 96       │ 0                  │
└───────────────────────────┴──────────┴──────────┴────────────────────┘
```

## 5. Від одного рішення до журналу

Одне значення — іграшка. Для реплікації автомата потрібна **послідовність** рішень: окремий Paxos на кожну комірку журналу. Чотири листи на команду? Ні:

**Multi-Paxos.** Фазу 1 можна виконати **раз** для всіх комірок від k і далі: «готуйтеся до номера b для всього майбутнього». Лідер далі шле самі фази 2: один шлях туди й назад на команду. Змінився лідер — нова фаза 1, у якій він дізнається про недороблені комірки й **доробляє** їх; порожні заповнює командою «нічого».

Саме тут Paxos дістав погану славу: стаття описує одне рішення, а журнал, знімки, зміну складу й читання кожен дописував сам. Raft народився як відповідь: та сама суть, але зразу цілою системою ([[10 Raft — вибори й журнал]]).

**Родина:**

- **Fast Paxos:** клієнт шле прямо суддям, крок менше; але кворуми більші.
- **EPaxos:** лідера нема; команди, що не заважають одна одній, домовляються окремо.
- **Cheap, Vertical, Stoppable** — про заміну вузлів.

**Гнучкі кворуми** (Говард, 2016). У доведенні перетинаються лише кворуми **різних** фаз. Отже, досить Q₁ + Q₂ > n. При n = 10 можна приймати трьома, а готуватися — вісьмома: щоденна робота швидша, зміна лідера дорожча.

```js
import { Sim } from "./sim.mjs";
import { paxos } from "./paxos.mjs";

const bad = (n, promise, accept) => {
  let count = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const ids = Array.from({ length: n }, (_, i) => `n${i}`);
    const sim = new Sim({ seed, loss: 0.3, delay: [1, 30] });
    const values = new Set();
    for (const id of ids) sim.add(id, paxos({ ids, quorum: { promise, accept }, onChosen: (_, v) => values.add(v) }));
    ids.forEach((id) => sim.at(sim.int(80), () => sim.node(id).propose(id)));
    sim.run(1500);
    if (values.size > 1) count++;
  }
  return count;
};
for (const [n, p, a] of [[4, 3, 2], [4, 2, 2], [5, 4, 2], [5, 3, 2], [5, 2, 4]]) console.log(`n = ${n}: prepare ${p} + accept ${a} ${p + a > n ? ">" : "≤"} n → two values in ${bad(n, p, a)} of 1500`);
```

```text
n = 4: prepare 3 + accept 2 > n → two values in 0 of 1500
n = 4: prepare 2 + accept 2 ≤ n → two values in 88 of 1500
n = 5: prepare 4 + accept 2 > n → two values in 0 of 1500
n = 5: prepare 3 + accept 2 ≤ n → two values in 43 of 1500
n = 5: prepare 2 + accept 4 > n → two values in 0 of 1500
```

## Ключовий приклад: a, b прийняли (1, X), c нічого не знає. Заявник із номером 2 хоче Y й чує b та c. Що буде обрано?

**Спосіб 1 — за правилом.** b розповідає (1, X), c — нічого. Найбільший номер — X. Заявник пропонує (2, X).

**Спосіб 2 — за теоремою.** X уже прийняла більшість {a, b}: воно **обране**, хоч ніхто цього не знає. Будь-яка більшість містить a або b.

**Спосіб 3 — перебором: хто прийняв, кого чули.**

```js
const groups = [[0, 1], [0, 2], [1, 2]];
for (const took of [[0], [0, 1], [1, 2]]) {
  const outcome = groups.map((heard) => (heard.some((i) => took.includes(i)) ? "X" : "Y"));
  console.log(`X accepted by ${took.map((i) => "abc"[i]).join("")}: heard ab, ac, bc →`, outcome.join(" "), took.length > 1 ? "| chosen: always X" : "| not chosen: either is fine");
}
```

```text
X accepted by a: heard ab, ac, bc → X X Y | not chosen: either is fine
X accepted by ab: heard ab, ac, bc → X X X | chosen: always X
X accepted by bc: heard ab, ac, bc → X X X | chosen: always X
```

**Урок:** заявник не знає, чи X обране, — і не мусить. Правило «бери найновіше почуте» безпечне в обох випадках. Часом він дарма продовжить чужу недороблену справу — це ціна незнання.

## Кілька способів зрозуміти

- **Кворум — пам'ять без власника:** жоден не пам'ятає напевно, але будь-яка більшість — пам'ятає.
- **Фаза 1 — замок і читання, фаза 2 — запис.** Якщо замок перехопили, запис не пройде.
- **Покоління:** кожне нове покоління зобов'язане продовжити справу попереднього, якщо вона могла вдатися.

## Передбачте

1. Чи може значення бути обраним, а заявник — упасти, не дізнавшись?

*Міркування:* так. Наступний знайде його в обіцянках і доведе до відома.

2. Що буде, якщо суддя відповідає раніше, ніж записав на диск?

*Міркування:* падіння зітре обіцянку, і він прийме старий номер. У таблиці це рядок «forget promises».

3. Чи досить заявникові взяти **будь-яке** почуте значення, а не з найбільшим номером?

*Міркування:* ні: менший номер міг програти, а більший — бути обраним.

## Типові помилки

| Помилка | Правильно |
|---|---|
| обране = усі знають | обране, щойно прийняла більшість |
| заявник наполягає на своєму | бере найновіше почуте |
| номери повторюються | (раунд, вузол) |
| обіцянка лише в пам'яті | диск до відповіді |
| кворум = завжди більшість | досить перетину фаз |

## Шпаргалка

- Підготовка: обіцянка + розказати прийняте. Прийняття: найновіше почуте або своє.
- Безпека — спільний суддя двох більшостей.
- Живість — лідер або випадкові паузи.
- Multi-Paxos: фаза 1 раз на лідера.
- Q₁ + Q₂ > n.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Суддя обіцяв 7. Прийшло «прийміть (5, X)» і «готуйтеся до 9». Що він робить?

**2.** Обіцянки від трьох: нічого; (3, A); (5, B). Яке значення пропонувати?

**3.** Скільки листів коштує одне рішення в Paxos із 5 вузлів без збоїв і скільки — в Multi-Paxos зі сталим лідером?

```js
const n = 5;
console.log("two phases:", 4 * (n - 1), "| stable leader:", 2 * (n - 1));
```

### Рівень 2. Розуміння

**4.** Чому «прийміть» пропускають і тоді, коли номер **дорівнює** обіцяному?

**5.** Де в доведенні використано, що суддя після обіцянки b′ не приймає b < b′?

**6.** Чому в гнучких кворумах двом кворумам фази 2 не треба перетинатися?

### Рівень 3. Застосування

**7.** Прочитати обране значення, нічого не пропонуючи. Чи досить спитати більшість «що ви прийняли?»

```js
const read = (answers) => {
  const groups = Map.groupBy(answers, (a) => JSON.stringify(a));
  return [...groups.entries()].find(([key, list]) => key !== "null" && list.length >= 2)?.[0] ?? "unknown: run both phases";
};
console.log(read([[1, "X"], [1, "X"]]), "|", read([[1, "X"], null]));
```

**8.** Виведіть найменший розмір фази 1 для n = 7, якщо приймати вистачає двох. Скільки падінь тоді витримують щоденна робота і зміна лідера?

```js
const [n, accept] = [7, 2];
const promise = n - accept + 1;
console.log({ promise, "crashes while working": n - accept, "crashes while changing the leader": n - promise });
```

**9.** Зробіть журнал із трьох комірок, у якому новий лідер добудовує дірку командою «нічого».

```js
const promises = [
  { 1: [1, "a"], 3: [1, "c"] },
  { 1: [1, "a"] },
];
const last = Math.max(...promises.flatMap((p) => Object.keys(p).map(Number)));
const plan = Array.from({ length: last }, (_, i) => promises.map((p) => p[i + 1]).filter(Boolean).sort((a, b) => b[0] - a[0])[0]?.[1] ?? "noop");
console.log(plan);
```

### Відповіді

1. Першому відмовляє; друге обіцяє й повідомляє, що прийняв раніше.

2. B — найбільший номер.

3. `two phases: 16 | stable leader: 8` — рахуємо листи до інших чотирьох і назад; до себе — безкоштовно. Сповіщення «обрано» ідуть разом із наступною командою.

4. Саме на цей номер обіцянку й давали. Строго більший заборонив би заявникові власну другу фазу.

5. Щоб сказати: спільний суддя прийняв (b, v) **до** обіцянки, отже, встиг про нього розповісти.

6. У них різні номери, а значення новішої спроби визначено фазою 1, яка перетинається з усіма старішими фазами 2. Однаковий номер має лише один заявник.

7. `[1,"X"] | unknown: run both phases` — якщо більшість назвала той самий номер — обране. Інакше невідомо: третій суддя міг дати другий голос. Читач мусить сам завершити раунд.

8. Вивід:

   ```text
   {
     promise: 6,
     'crashes while working': 5,
     'crashes while changing the leader': 1
   }
   ```

   Працювати можна навіть удвох живих, але новий лідер потребує шести.

9. `[ 'a', 'noop', 'c' ]` — комірку 3 бачив один суддя — вона **могла** бути обраною, тож зберігаємо. Комірка 2 порожня: без «noop» журнал не можна виконувати далі.
