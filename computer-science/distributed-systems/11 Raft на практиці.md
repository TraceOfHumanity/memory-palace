# Raft на практиці

Алгоритм із попередньої нотатки доведено правильним. Поставте його у виробництво як є — і за тиждень журнал з'їсть диск, клієнт двічі зніме гроші, читання покаже вчорашнє, а сервер, що повернувся з відрядження, щохвилини скидатиме здорового лідера. Тут — усе, що відділяє доведення від системи.

Пов'язані нотатки: [[10 Raft — вибори й журнал]], [[07 Моделі узгодженості]], [[02 Фізичний час і оренда]], [[28 Експлуатація кластера]], [[Розподілені системи — зміст]].

---

Код спирається на файли з попередніх нотаток: `sim.mjs` — [[01 Модель розподіленої системи]]; `linear.mjs` — [[07 Моделі узгодженості]]; `raft.mjs`, `judge.mjs` — [[10 Raft — вибори й журнал]].

## 1. Знімок замість журналу

Журнал росте вічно, а новий вузол мусив би програти його від початку часів. Тому час від часу вузол зберігає **стан** автомата й відрізає рядки, що в нього вже ввійшли. Лишає номер і термін останнього відрізаного — вони потрібні для перевірки «попереднього рядка».

Кожен робить знімок сам: усе в ньому закомічене, сперечатися нема про що. Але якщо послідовник відстав далі за початок журналу лідера, дописувати нічого — лідер шле **знімок цілком**. Отримувач приймає його, лише якщо він новіший за власний стан.

На справжніх даних знімок — гігабайти. Його пишуть збоку копіюванням під час запису, шлють шматками й нижчим пріоритетом, щоб серцебиття не чекали в черзі за ним.

## 2. Рівно раз: сеанси клієнтів

Лідер закомітив «+100», упав, не відповівши. Клієнт повторює новому лідерові — і команда опиняється в журналі **двічі**. Raft тут ні до чого: для нього це дві різні команди.

Тому кожна команда має (клієнт, номер), а **автомат** пам'ятає останній номер і відповідь кожного клієнта. Повтор не виконується, а дістає стару відповідь. Важливо: таблиця сеансів — частина стану, вона входить у знімок і однакова на всіх копіях. Тримати її в пам'яті лідера безглуздо: вона загинула б саме тоді, коли потрібна.

Забувати старі сеанси теж мусять усі однаково — за командою в журналі, а не за власним годинником.

## 3. Читання без журналу

Читання через журнал завжди правильне, але кожне коштує коміту й запису на диск. Прочитати просто в лідера? **Не можна:** він може бути вже не лідером і не знати цього.

- **ReadIndex.** Запам'ятай межу коміту; спитай більшість «я ще лідер?»; дочекайся, доки застосуєш до межі; відповідай. Без диска, одна дорога туди й назад, одна перевірка на пачку читань. І новий лідер спершу мусить закомітити рядок свого терміну — доти він не знає справжньої межі.
- **Оренда.** Більшість нещодавно підтвердила — отже, нового лідера не може бути ще стільки-то мілісекунд. Читання миттєве, але правильність тепер тримається на **годинниках** ([[02 Фізичний час і оренда]]). Потрібна ще одна умова: виборці не дають голосів, доки самі чують лідера.
- **З послідовника.** Він питає в лідера ReadIndex і чекає, доки наздожене. Навантаження розходиться, свіжість лишається.

## 4. Непрохані вибори

Відрізаний вузол щоразу збільшує термін: 7, 8, … 340. З'єднався — його термін найбільший, і здоровий лідер мусить поступитися. Дарма: журнал у того старий, виборів він не виграє.

**Попереднє голосування** (pre-vote): перш ніж збільшити термін, спитай «чи проголосували б ви за мене?». Хто чує живого лідера, каже «ні». Термін росте лише тоді, коли є шанс.

## 5. Зміна складу

Був склад {a, b, c}, має бути {c, d, e}. Якщо просто роздати нові налаштування, якусь мить a, b вважатимуть більшістю старого складу, а d, e — нового. Двоє лідерів.

**По одному.** Якщо додати чи прибрати **один** вузол, будь-яка більшість старого складу перетинається з будь-якою більшістю нового. Склад — звичайний рядок журналу, але діє, щойно **дописаний**, не чекаючи коміту. Наступну зміну починають лише після коміту попередньої — і після коміту хоч одного рядка свого терміну (цю дірку знайшли в самій дисертації через рік).

**Спільний склад** (joint consensus): проміжний етап, де рішення потребує більшості **обох** складів. Дозволяє замінити все відразу.

Новачок порожній: додати його голосом — зменшити запас міцності. Тому спершу він **учень** (learner): отримує журнал, не голосує; наздогнав — стає виборцем.

```js
const subsets = (list) => Array.from({ length: 1 << list.length }, (_, m) => list.filter((_, i) => m & (1 << i)));
const most = (list) => subsets(list).filter((s) => s.length > list.length / 2);
const safe = (a, b) => most(a).every((x) => most(b).every((y) => x.some((id) => y.includes(id))));
for (const [a, b] of [["abc", "abcd"], ["abcd", "abcde"], ["abc", "ab"], ["abc", "abcde"], ["abc", "abd"]]) console.log(a, "→", b.padEnd(5), safe([...a], [...b]) ? "every two majorities meet" : "two separate majorities exist");
```

```text
abc → abcd  every two majorities meet
abcd → abcde every two majorities meet
abc → ab    every two majorities meet
abc → abcde two separate majorities exist
abc → abd   two separate majorities exist
```

Заміна одного вузла за один крок (abc → abd) теж небезпечна: це **дві** зміни.

## 6. Усе разом: сховище

`kv.mjs`

```js
import { Raft } from "./raft.mjs";

const act = (data, { kind, key, value, old }) => {
  const now = data[key] ?? null;
  if (kind === "read") return now;
  if (kind === "cas" && now !== old) return false;
  data[key] = kind === "add" ? (now ?? 0) + value : value;
  return kind === "cas" ? true : kind === "add" ? data[key] : null;
};
export class KV extends Raft {
  constructor(ctx, options) {
    super(ctx, { ...options, apply: (command, i) => this.execute(command, i) });
    Object.assign(this, { read: "index", sessions: true, polite: true, limit: 40, ...options, apply: this.apply });
    this.restore();
    this.pending = new Map();
    this.checks = [];
    this.round = 0;
    this.acks = new Map();
  }
  restore() {
    const saved = this.disk.snapshot;
    this.state = saved ? structuredClone(saved.state) : { data: {}, last: {} };
  }
  act(op) {
    return act(this.state.data, op);
  }
  voters(from = this.last) {
    const { log, base, snapshot } = this.disk;
    for (let i = from; i > base; i--) if (log[i - base].command?.members) return log[i - base].command.members;
    return snapshot?.members ?? this.members ?? this.ids;
  }
  execute(command, index) {
    const { client, n, op, members } = command;
    let result = null;
    if (members) {
      if (this.role === "leader" && !members.includes(this.ctx.id)) this.follow(this.disk.term);
    } else if (this.sessions && this.state.last[client]?.n >= n) result = this.state.last[client].result;
    else {
      result = this.act(op);
      this.state.last[client] = { n, result };
    }
    const waiting = this.pending.get(index);
    this.pending.delete(index);
    if (waiting?.client === client && waiting?.n === n) this.ctx.send(client, { n, result });
    this.answer();
    if (this.applied - this.disk.base > this.limit) this.compact();
  }
  compact() {
    const { term } = this.entry(this.applied);
    const members = this.voters(this.applied);
    this.disk.snapshot = { index: this.applied, term, members, state: structuredClone(this.state) };
    this.disk.log = [{ term }, ...this.disk.log.slice(this.applied - this.disk.base + 1)];
    this.disk.base = this.applied;
  }
  on_request(from, { n, op }) {
    if (this.role !== "leader") return this.ctx.send(from, { n, leader: this.leader });
    if (op.kind !== "read" || this.read === "log") return this.pending.set(this.propose({ client: from, n, op }).index, { client: from, n });
    if (this.read === "trust") return this.ctx.send(from, { n, result: this.act(op) });
    if (this.entry(this.commit).term !== this.disk.term) return;
    if (this.read === "lease" && this.most((id) => id === this.ctx.id || this.ctx.now() - (this.acks.get(id) ?? -1e9) < this.patience[0] - 10)) return this.ctx.send(from, { n, result: this.act(op) });
    this.checks.push({ from, n, op, index: this.commit, round: ++this.round, yes: new Set([this.ctx.id]) });
    this.tell({ kind: "check", term: this.disk.term, round: this.round, sent: this.ctx.now() });
  }
  on_check(from, { term, round, sent }) {
    if (term === this.disk.term) {
      this.follow(term, from);
      this.wait();
    }
    this.ctx.send(from, { kind: "checked", term: this.disk.term, ok: term === this.disk.term, round, sent });
  }
  on_checked(from, { term, ok, round, sent }) {
    if (!ok || term !== this.disk.term || this.role !== "leader") return;
    this.acks.set(from, Math.max(this.acks.get(from) ?? 0, sent));
    for (const check of this.checks) if (check.round <= round) check.yes.add(from);
    this.answer();
  }
  answer() {
    if (this.role !== "leader") this.checks = [];
    this.checks = this.checks.filter((c) => {
      if (this.applied < c.index || !this.most((id) => c.yes.has(id))) return true;
      this.ctx.send(c.from, { n: c.n, result: this.act(c.op) });
    });
  }
  follow(term, leader = null) {
    if (leader) this.heard = this.ctx.now();
    super.follow(term, leader);
  }
  calm() {
    return this.polite && this.ctx.now() - (this.heard ?? -1e9) < this.patience[0];
  }
  receive(from, m) {
    if (m.kind === "vote" && this.calm()) return;
    super.receive(from, m);
  }
  campaign() {
    if (!this.polite) return super.campaign();
    this.maybe = { term: this.disk.term, yes: new Set([this.ctx.id]) };
    this.tell({ kind: "ask", at: this.disk.term, last: this.last, lastTerm: this.entry(this.last).term });
    if (this.most((id) => this.maybe.yes.has(id))) super.campaign();
  }
  on_ask(from, { at, last, lastTerm }) {
    const mine = this.entry(this.last).term;
    if (this.role !== "leader" && !this.calm() && (lastTerm > mine || (lastTerm === mine && last >= this.last))) this.ctx.send(from, { kind: "asked", at });
  }
  on_asked(from, { at }) {
    if (!this.maybe || at !== this.disk.term || this.role === "leader") return;
    this.maybe.yes.add(from);
    if (!this.most((id) => this.maybe.yes.has(id))) return;
    this.maybe = null;
    super.campaign();
  }
  ship(id) {
    if (this.next.get(id) > this.disk.base) return super.ship(id);
    this.ctx.send(id, { kind: "install", term: this.disk.term, snapshot: this.disk.snapshot });
  }
  on_install(from, { term, snapshot }) {
    if (term < this.disk.term) return this.ctx.send(from, { kind: "appended", term: this.disk.term, ok: false, match: 0 });
    this.follow(term, from);
    this.wait();
    if (snapshot.index > this.commit) {
      const keep = snapshot.index <= this.last && this.entry(snapshot.index).term === snapshot.term ? this.disk.log.slice(snapshot.index - this.disk.base + 1) : [];
      Object.assign(this.disk, { snapshot, base: snapshot.index, log: [{ term: snapshot.term }, ...keep] });
      this.commit = this.applied = snapshot.index;
      this.restore();
    }
    this.ctx.send(from, { kind: "appended", term, ok: true, match: snapshot.index });
  }
  change(members) {
    const ready = this.role === "leader" && this.entry(this.commit).term === this.disk.term;
    const busy = this.disk.log.slice(this.commit - this.disk.base + 1).some((e) => e.command?.members);
    return ready && !busy && Boolean(this.propose({ members }));
  }
}
export const kv = (options) => (ctx) => new KV(ctx, options);
```

Клієнт шле запит, не дочекався — повторює **з тим самим номером** іншому. І записує історію для перевірки.

`client.mjs`

```js
export const client = ({ ids, history, keys = ["x", "y"], until, think = 40 }) => (ctx) => {
  let [n, tries, target, op] = [0, 0, ids[0], null];
  const pick = (list) => list[Math.floor(ctx.random() * list.length)];
  const send = () => {
    const mine = ++tries;
    const { kind, key, value, old } = op;
    ctx.send(target, { kind: "request", n, op: { kind, key, value, old } });
    ctx.after(120, () => mine === tries && op && ((target = pick(ids)), send()));
  };
  const next = () => {
    if (ctx.now() > until) return;
    n++;
    const kind = pick(["read", "read", "write", "cas"]);
    op = { client: ctx.id, key: pick(keys), kind, start: ctx.now(), end: Infinity };
    if (kind !== "read") op.value = `${ctx.id}${n}`;
    if (kind === "cas") op.old = pick([null, ...history.filter((h) => h.key === op.key && h.value).slice(-3).map((h) => h.value)]);
    history.push(op);
    send();
  };
  ctx.after(200 + ctx.random() * 100, next);
  return {
    receive(_, m) {
      if (!op || m.n !== n) return;
      if ("leader" in m) {
        target = m.leader ?? pick(ids);
        const mine = ++tries;
        return ctx.after(15, () => mine === tries && op && send());
      }
      op.end = ctx.now();
      if (op.kind !== "write") op.result = m.result;
      op = null;
      ctx.after(ctx.random() * think, next);
    },
  };
};
```

Тепер головний іспит. Падіння, розриви, втрати, дублі, знімки — і перевірка **лінеаризовності** всієї історії очима клієнтів.

```js
import { Sim } from "./sim.mjs";
import { kv } from "./kv.mjs";
import { client } from "./client.mjs";
import { judge, trouble } from "./judge.mjs";
import { byKey, linearizable } from "./linear.mjs";

const trial = (seed, options) => {
  const ids = ["a", "b", "c", "d", "e"];
  const sim = new Sim({ seed, loss: 0.03, twice: 0.03, delay: [1, 12] });
  const { found, watch } = judge();
  const history = [];
  for (const id of ids) sim.add(id, kv({ ids, watch, ...options }));
  for (let c = 0; c < 4; c++) sim.add(`k${c}`, client({ ids, history, until: 4500 }));
  trouble(sim, ids, { until: 4000, every: 200 });
  const connected = sim.connected.bind(sim);
  sim.connected = (x, y) => x[0] === "k" || y[0] === "k" || connected(x, y);
  sim.run(6500);
  const done = history.filter((o) => o.end < Infinity);
  return { operations: done.length, unanswered: history.length - done.length, "not linearizable": Number(!byKey(history, linearizable)), "logs differ": found["different lines"], "longest log": Math.max(...ids.map((id) => sim.hosts.get(id).disk.log.length)) };
};
const report = (options) => Array.from({ length: 60 }, (_, i) => trial(i + 1, options)).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, k === "longest log" ? Math.max(a[k], b[k]) : a[k] + b[k]])));
console.table({ "read index": report({}), "reads in the log": report({ read: "log" }), "lease": report({ read: "lease" }), "trust the leader": report({ read: "trust" }), "no sessions": report({ sessions: false }) });
```

```text
┌──────────────────┬────────────┬────────────┬──────────────────┬─────────────┬─────────────┐
│ (index)          │ operations │ unanswered │ not linearizable │ logs differ │ longest log │
├──────────────────┼────────────┼────────────┼──────────────────┼─────────────┼─────────────┤
│ read index       │ 11831      │ 0          │ 0                │ 0           │ 41          │
│ reads in the log │ 12999      │ 0          │ 0                │ 0           │ 41          │
│ lease            │ 13949      │ 0          │ 0                │ 0           │ 41          │
│ trust the leader │ 14538      │ 0          │ 4                │ 0           │ 40          │
│ no sessions      │ 11831      │ 0          │ 30               │ 0           │ 41          │
└──────────────────┴────────────┴────────────┴──────────────────┴─────────────┴─────────────┘
```

Три способи читання витримали. «Довіримо лідерові» і «обійдемося без сеансів» ламають обіцянку — причому журнали лишаються ідеально однаковими. Суддя з попередньої нотатки нічого не помітив би: **правильний консенсус ще не є правильною системою**.

## 7. Чи заважає той, хто повернувся

```js
import { Sim } from "./sim.mjs";
import { kv } from "./kv.mjs";

for (const polite of [false, true]) {
  let [changes, terms] = [0, 0];
  for (let seed = 1; seed <= 50; seed++) {
    const ids = ["a", "b", "c"];
    const sim = new Sim({ seed });
    for (const id of ids) sim.add(id, kv({ ids, polite }));
    sim.run(1000);
    const lead = () => ids.find((id) => sim.node(id).role === "leader");
    const before = lead();
    const lost = ids.find((id) => id !== before);
    for (let i = 0; i < 5; i++) {
      const old = sim.hosts.get(lead()).disk.term;
      sim.split([lost], ids.filter((id) => id !== lost));
      sim.run(sim.now + 2000);
      sim.heal();
      sim.run(sim.now + 1000);
      if (sim.hosts.get(lead()).disk.term !== old) changes++;
    }
    terms += sim.hosts.get(lead()).disk.term;
  }
  console.log(polite ? "pre-vote:" : "no pre-vote:", `healthy leader thrown out ${changes} of 250 times, final term ${(terms / 50).toFixed(1)}`);
}
```

```text
no pre-vote: healthy leader thrown out 250 of 250 times, final term 34.8
pre-vote: healthy leader thrown out 0 of 250 times, final term 1.0
```

## 8. Переїзд на нові машини наживо

```js
import { Sim } from "./sim.mjs";
import { kv } from "./kv.mjs";
import { client } from "./client.mjs";
import { judge } from "./judge.mjs";
import { byKey, linearizable } from "./linear.mjs";

let [moved, bad, operations] = [0, 0, 0];
for (let seed = 1; seed <= 40; seed++) {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const sim = new Sim({ seed, loss: 0.02, delay: [1, 10] });
  const { found, watch } = judge();
  const history = [];
  for (const id of ids) sim.add(id, kv({ ids, members: ["a", "b", "c"], watch }));
  for (let c = 0; c < 3; c++) sim.add(`k${c}`, client({ ids, history, until: 5000 }));
  const plan = ["abcd", "bcd", "bcde", "cde", "cdef", "def"];
  const step = () => {
    const leader = ids.map((id) => sim.node(id)).find((n) => n?.role === "leader");
    if (leader?.voters().join("") === plan[0]) plan.shift();
    if (plan.length) leader?.change([...plan[0]]);
    sim.after(100, step);
  };
  sim.at(500, step);
  sim.at(4000, () => ["a", "b", "c"].forEach((id) => sim.crash(id)));
  sim.run(7000);
  if (!plan.length && ["d", "e", "f"].some((id) => sim.node(id).role === "leader")) moved++;
  if (found["different lines"] || !byKey(history, linearizable)) bad++;
  operations += history.filter((o) => o.end < Infinity).length;
}
console.log({ "moved to d, e, f": moved, "wrong histories": bad, operations });
```

```text
{ 'moved to d, e, f': 40, 'wrong histories': 0, operations: 10958 }
```

Усі три старі машини вимкнено, жодної неправильної відповіді. Паузи були лише на вибори, коли зі складу йшов сам лідер; їх скорочують **передаванням лідерства**: старий лідер сам просить найсвіжішого послідовника почати вибори негайно.

## 9. Швидкість

Коміт = дорога до найближчої більшості + запис на диск. Прискорюють так:

- **Пачками:** за один `fsync` — усі команди, що накопичилися.
- **Конвеєром:** слати наступні, не чекаючи підтвердження попередніх.
- **Паралельно:** лідер пише на свій диск **водночас** із розсиланням; його власний голос рахується після запису.
- **Багато груп:** один лідер — одна машина на всі записи. Дані ділять на тисячі груп Raft із різними лідерами ([[16 Розподіл даних між серверами]], [[23 Проєкт — розподілене сховище]]).

Більше вузлів у групі **не** додає швидкості записам, навпаки. П'ять — майже завжди досить.

## Ключовий приклад: чи можна прочитати в лідера, який секунду тому отримав підтвердження більшості?

**Спосіб 1 — часом.** Тайм-аут виборів від 150 мс. За секунду могли обрати іншого. Ні.

**Спосіб 2 — орендою.** Підтверджено на лист, надісланий < 140 мс тому, і виборці не голосують 150 мс, відколи чули лідера: нового лідера ще нема. Можна, якщо годинники йдуть з однаковою швидкістю в межах запасу.

**Спосіб 3 — ReadIndex.** Спитати ще раз. Завжди можна, без жодного годинника.

```js
const lease = 140;
const timeout = 150;
for (const drift of [0, 0.01, 0.05, 0.1]) console.log(`leader's clock ${drift * 100}% slow: lease really lasts ${(lease / (1 - drift)).toFixed(1)} ms`, lease / (1 - drift) < timeout ? "safe" : "STALE READ POSSIBLE");
```

```text
leader's clock 0% slow: lease really lasts 140.0 ms safe
leader's clock 1% slow: lease really lasts 141.4 ms safe
leader's clock 5% slow: lease really lasts 147.4 ms safe
leader's clock 10% slow: lease really lasts 155.6 ms STALE READ POSSIBLE
```

**Урок:** оренда обмінює дорогу листа на віру в годинник. Запас — це і є ціна віри.

## Кілька способів зрозуміти

- **Raft — двигун, система — автомобіль:** гальма (сеанси), дзеркала (ReadIndex), заправка (знімки) — окремі деталі.
- **Знімок — рівність:** стан = згортка журналу. Ліву частину можна викинути, якщо маєте праву.
- **Перевіряй на межі:** правильність визначає те, що бачить клієнт, а не внутрішні журнали.

## Передбачте

1. Новий лідер щойно обраний. Чому він ще не може відповідати на читання?

*Міркування:* його межа коміту може відставати від справжньої. Закомітить свій порожній рядок — тоді знатиме.

2. Клієнт без номера повторює «записати 5». Хіба це не однаково?

*Міркування:* між спробами хтось записав 7; повтор поверне 5. Історія неможлива.

3. Кластер із трьох утратив два диски назавжди. Чи врятує третій?

*Міркування:* автоматично — ні: більшості нема, і невідомо, чи в нього все закомічене. Людина може примусово зробити кластер з одного, погодившись на можливу втрату.

## Типові помилки

| Помилка | Правильно |
|---|---|
| таблиця сеансів у пам'яті лідера | частина стану автомата |
| склад у знімку — останній у журналі | останній **застосований** |
| забувати сеанси за своїм годинником | командою в журналі |
| замінити вузол одним кроком | додати, тоді прибрати |
| додати порожнього виборця | спершу учень |
| 7–9 вузлів «для швидкості» | 3 або 5; масштаб — групами |

## Шпаргалка

- Знімок: стан + (номер, термін) + склад + сеанси.
- Команда: (клієнт, номер); повтор — стара відповідь.
- Читання: ReadIndex; оренда — з годинниками; «просто з лідера» — ні.
- Pre-vote проти зайвих термінів.
- Склад: по одному, діє від дописування.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що, крім даних, мусить бути у знімку?

**2.** Кластер із трьох. Як безпечно замінити мертвий c на d?

**3.** Скільки дорік листа коштує ReadIndex і скільки — запис?

### Рівень 2. Розуміння

**4.** Чому склад діє від дописування, а не від коміту?

**5.** Чому для оренди потрібно, щоб виборці мовчали, доки чують лідера?

**6.** Чому знімок можна робити, ні з ким не домовляючись?

### Рівень 3. Застосування

**7.** Порахуйте найбільшу кількість записів на секунду: fsync 2 мс, дорога 1 мс. По одній команді й пачками по 100.

```js
for (const batch of [1, 100]) console.log(`batch ${batch}:`, Math.round((batch * 1000) / (2 + 1)), "per second without a pipeline,", Math.round((batch * 1000) / 2), "with one");
```

**8.** Покажіть, як та сама команда подвоюється без сеансу.

```js
import { Sim } from "./sim.mjs";
import { kv } from "./kv.mjs";

for (const sessions of [false, true]) {
  const ids = ["a", "b", "c"];
  const sim = new Sim({ seed: 2 });
  for (const id of ids) sim.add(id, kv({ ids, sessions }));
  sim.run(1000);
  const request = { kind: "request", n: 1, op: { kind: "add", key: "money", value: 100 } };
  const ask = () => ids.forEach((id) => sim.node(id) && sim.send("ann", id, request));
  ask();
  sim.run(1015);
  sim.crash(ids.find((id) => sim.node(id).role === "leader"));
  sim.run(2000);
  ask();
  sim.run(3000);
  console.log(sessions ? "sessions:" : "no sessions:", sim.node(sim.alive[0]).state.data);
}
```

**9.** Чи переживе кластер із п'яти вузлів у трьох центрах даних (2 + 2 + 1) утрату будь-якого центру? А у двох (3 + 2)?

```js
const survive = (sites) => sites.map((lost) => sites.reduce((a, b) => a + b) - lost > sites.reduce((a, b) => a + b) / 2);
console.log(survive([2, 2, 1]), survive([3, 2]));
```

### Відповіді

1. Номер і термін останнього рядка, склад кластера, таблиця сеансів.

2. abc → ab → abd або abc → abcd → abd. Перший шлях кращий для мертвого c: у складі abcd потрібні троє, а живих саме троє — запасу нема.

3. Обидва — одну дорогу туди й назад до більшості. Але запис ще чекає диски.

4. Щоб закомітити рядок про новий склад, лідер уже мусить знати, **чию** більшість рахувати. А послідовник не знає, коли рядок закомічено, і міг би діяти за старим складом надто довго.

5. Інакше вузол, у якого сплив тайм-аут (скажімо, він один не чув лідера), міг би зібрати голоси тих, хто щойно підтвердив оренду.

6. Він охоплює лише закомічене й застосоване, а воно вже однакове скрізь.

7. Вивід:

   ```text
   batch 1: 333 per second without a pipeline, 500 with one
   batch 100: 33333 per second without a pipeline, 50000 with one
   ```

   Конвеєр не чекає дороги, межею стає диск; пачка множить усе.

8. Вивід:

   ```text
   no sessions: { money: 200 }
   sessions: { money: 100 }
   ```

   Перша спроба встигла закомітитися, відповідь загинула з лідером.

9. `[ true, true, true ] [ false, true ]` — два центри ніколи не дають витривалості: утрата більшого вбиває більшість. Потрібен третій, хоча б із одним голосом.
