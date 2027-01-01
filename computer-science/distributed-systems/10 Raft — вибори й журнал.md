# Raft — вибори й журнал

П'ять серверів, у кожного — зошит із командами. Якщо зошити однакові рядок за рядком, то й стани однакові. Один помер, двоє відрізані, хтось прокинувся після години сну й упевнений, що він досі головний. Raft — набір правил, за якого дописаний більшістю рядок **ніколи** вже не зміниться. Його вигадали 2013 року з єдиною метою: щоб людина могла це зрозуміти.

Пов'язані нотатки: [[09 Paxos]], [[06 Розсилання і порядок]], [[11 Raft на практиці]], [[21 Журнал і відновлення]], [[02 Архітектура кластера]], [[Розподілені системи — зміст]].

---

Код спирається на файли з попередніх нотаток: `sim.mjs` — [[01 Модель розподіленої системи]].

## 1. Три думки

1. **Сильний лідер.** Рядки течуть лише від лідера до решти. Лідер ніколи не стирає свого.
2. **Терміни.** Час поділено на терміни — 1, 2, 3, … У кожному **не більш як один** лідер. Номер терміну — логічний годинник: побачив більший — ти відстав, стань послідовником.
3. **Більшість** для всього: для обрання і для коміту. Дві більшості мають спільного свідка.

Кожен вузол — **послідовник**, **кандидат** або **лідер**. На диску живуть три речі: термін, за кого голосував у ньому, журнал. Решту можна відновити.

## 2. Вибори

Послідовник не чує лідера довше за тайм-аут → збільшує термін, голосує за себе, просить голоси. Голос дають, якщо:

- у цьому терміні ще не голосували за іншого;
- журнал кандидата **не старіший** за мій: останній рядок має більший термін, або такий самий і журнал не коротший.

Більшість голосів — лідер; одразу шле серцебиття. Голоси розділилися — термін минає без лідера, спробують знову. Щоб не ділилися вічно, тайм-аут **випадковий**: хтось прокинеться першим.

Друга умова — серце безпеки. Закомічений рядок має більшість; кандидатові потрібна більшість; спільний виборець має цей рядок і не дасть голосу тому, в кого його нема.

## 3. Журнал

Лідер дописує команду собі й шле рядки разом із «перед ними стоїть рядок (номер, термін)». Послідовник:

- не має такого рядка — відмовляє; лідер відступає на крок;
- має — стирає все, що **суперечить** після нього, і дописує.

Звідси **властивість відповідності:** якщо в двох журналах рядок із тим самим номером має той самий термін, то команди в ньому **і все перед ним** однакові. (Один лідер на термін, один рядок на номер; далі — індукція за перевіркою попереднього.)

**Коміт:** рядок, що лежить у більшості, — закомічений; його застосовують до автомата й відповідають клієнтові.

## 4. Пастка старого терміну

Найтонше місце. Здається: «рядок у більшості — отже, назавжди». Ні!

S1 у терміні 2 записав рядок собі й S2. Упав. S5 у терміні 3 записав інший рядок лише собі. Упав. S1 повернувся лідером терміну 4 і дослав свій старий рядок на S3: тепер він у трьох із п'яти. Якщо оголосити його закоміченим, а S1 упаде — S5 має право виграти вибори (його останній термін 3 > 2) і **зітре** «закомічений» рядок.

Тому правило: лідер комітить рахуванням лише рядки **свого** терміну. Старі комітяться разом із першим новим: тоді термін 4 у більшості й S5 уже не виграє. На практиці новий лідер одразу пише порожній рядок.

## 5. Повний код

`raft.mjs`

```js
export class Raft {
  constructor(ctx, { ids, apply = () => {}, watch = {}, bug, beat = 40, patience = [150, 300] }) {
    Object.assign(this, { ctx, ids, apply, watch, bug, beat, patience });
    this.disk = ctx.disk;
    if (bug === "amnesia") this.disk.vote = null;
    this.disk.term ??= 0;
    this.disk.vote ??= null;
    this.disk.base ??= 0;
    this.disk.log ??= [{ term: 0 }];
    this.commit = this.applied = this.disk.base;
    this.role = "follower";
    this.leader = null;
    this.wait();
    this.clock();
  }
  get last() {
    return this.disk.base + this.disk.log.length - 1;
  }
  entry(i) {
    return this.disk.log[i - this.disk.base];
  }
  voters() {
    return this.ids;
  }
  most(has) {
    const voters = this.voters();
    return voters.filter(has).length > voters.length / 2;
  }
  tell(message) {
    for (const id of this.voters()) if (id !== this.ctx.id) this.ctx.send(id, message);
  }
  wait() {
    const [low, high] = this.patience;
    this.deadline = this.ctx.now() + low + this.ctx.random() * (high - low);
  }
  clock() {
    const left = this.deadline - this.ctx.now();
    if (left <= 0) {
      if (this.role !== "leader" && this.voters().includes(this.ctx.id)) this.campaign();
      this.wait();
    }
    this.ctx.after(Math.max(1, this.deadline - this.ctx.now()), () => this.clock());
  }
  follow(term, leader = null) {
    if (term > this.disk.term) Object.assign(this.disk, { term, vote: null });
    this.role = "follower";
    this.leader = leader;
  }
  campaign() {
    this.follow(this.disk.term + 1);
    this.role = "candidate";
    this.disk.vote = this.ctx.id;
    this.votes = new Set([this.ctx.id]);
    this.tell({ kind: "vote", term: this.disk.term, last: this.last, lastTerm: this.entry(this.last).term });
    this.count();
  }
  count() {
    if (this.role !== "candidate" || !this.most((id) => this.votes.has(id))) return;
    this.role = "leader";
    this.leader = this.ctx.id;
    this.watch.leader?.(this.ctx.id, this.disk.term);
    this.next = new Map(this.ids.map((id) => [id, this.last + 1]));
    this.match = new Map(this.ids.map((id) => [id, 0]));
    this.propose(null);
    this.pulse(this.disk.term);
  }
  pulse(term) {
    if (this.role !== "leader" || this.disk.term !== term) return;
    for (const id of this.voters()) if (id !== this.ctx.id) this.ship(id);
    this.ctx.after(this.beat, () => this.pulse(term));
  }
  propose(command) {
    if (this.role !== "leader") return null;
    this.disk.log.push({ term: this.disk.term, command });
    for (const id of this.voters()) if (id !== this.ctx.id && this.next.get(id) === this.last) this.ship(id);
    this.advance();
    return { index: this.last, term: this.disk.term };
  }
  ship(id) {
    const prev = this.next.get(id) - 1;
    const entries = this.disk.log.slice(prev + 1 - this.disk.base, prev + 101 - this.disk.base);
    this.ctx.send(id, { kind: "append", term: this.disk.term, prev, prevTerm: this.entry(prev).term, entries, commit: this.commit });
  }
  receive(from, m) {
    if (m.term > this.disk.term) this.follow(m.term);
    this[`on_${m.kind}`]?.(from, m);
  }
  on_vote(from, { term, last, lastTerm }) {
    const mine = this.entry(this.last).term;
    const fresh = this.bug === "any log" || lastTerm > mine || (lastTerm === mine && last >= this.last);
    const ok = term === this.disk.term && fresh && (this.disk.vote === null || this.disk.vote === from);
    if (ok) {
      this.disk.vote = from;
      this.wait();
    }
    this.ctx.send(from, { kind: "voted", term: this.disk.term, ok });
  }
  on_voted(from, { term, ok }) {
    if (term !== this.disk.term || !ok || this.role !== "candidate") return;
    this.votes.add(from);
    this.count();
  }
  on_append(from, { term, prev, prevTerm, entries, commit }) {
    const answer = (ok, match) => this.ctx.send(from, { kind: "appended", term: this.disk.term, ok, match });
    if (term < this.disk.term) return answer(false, 0);
    this.follow(term, from);
    this.wait();
    if (prev > this.last) return answer(false, this.last);
    if (prev >= this.disk.base && this.entry(prev).term !== prevTerm) {
      let back = prev - 1;
      while (back > this.commit && this.entry(back).term === this.entry(prev).term) back--;
      return answer(false, back);
    }
    entries.forEach((entry, k) => {
      const i = prev + 1 + k;
      if (i <= this.disk.base) return;
      if (i <= this.last && this.entry(i).term !== entry.term) this.disk.log.length = i - this.disk.base;
      if (i > this.last) this.disk.log.push(entry);
    });
    const match = prev + entries.length;
    this.commit = Math.max(this.commit, Math.min(commit, match));
    this.run();
    answer(true, match);
  }
  on_appended(from, { term, ok, match }) {
    if (term !== this.disk.term || this.role !== "leader") return;
    if (ok) {
      this.match.set(from, Math.max(this.match.get(from), match));
      this.next.set(from, Math.max(this.next.get(from), match + 1));
      this.advance();
      if (this.next.get(from) <= this.last) this.ship(from);
    } else {
      this.next.set(from, Math.max(this.match.get(from) + 1, Math.min(this.next.get(from) - 1, match + 1)));
      this.ship(from);
    }
  }
  advance() {
    for (let i = this.last; i > this.commit; i--) {
      if (this.bug !== "count old" && this.entry(i).term !== this.disk.term) break;
      if (!this.most((id) => id === this.ctx.id || this.match.get(id) >= i)) continue;
      this.commit = i;
      this.run();
      break;
    }
  }
  run() {
    while (this.applied < this.commit) {
      const i = ++this.applied;
      const { command } = this.entry(i);
      this.watch.apply?.(this.ctx.id, i, command);
      if (command !== null) this.apply(command, i, this.ctx.id);
    }
  }
}
export const raft = (options) => (ctx) => new Raft(ctx, options);
```

Два місця, де помиляються самописні реалізації. Послідовник стирає лише рядки, що **суперечать**: старий запізнілий лист не повинен відрізати новіші рядки. І межа коміту — не більше за те, що **цей** лист підтвердив: далі в послідовника може лежати чужий хвіст.

## 6. Суд

**Суддя** дивиться на всі вузли водночас (сам алгоритм так не може) і ловить два злочини: двоє лідерів в одному терміні та різні команди під тим самим номером.

`judge.mjs`

```js
export const judge = () => {
  const [leaders, lines] = [new Map(), new Map()];
  const found = { "two leaders": 0, "different lines": 0, leaders: 0, committed: 0 };
  return {
    found,
    watch: {
      leader(id, term) {
        found.leaders++;
        if (leaders.has(term) && leaders.get(term) !== id) found["two leaders"]++;
        leaders.set(term, id);
      },
      apply(id, index, command) {
        const text = JSON.stringify(command);
        if (!lines.has(index)) lines.set(index, text), found.committed++;
        else if (lines.get(index) !== text) found["different lines"]++;
      },
    },
  };
};
export const trouble = (sim, ids, { until, every = 250, heal = 0.4, down = 400 }) => {
  const step = () => {
    if (sim.now > until) {
      sim.heal();
      for (const id of ids) sim.start(id);
      return;
    }
    const dice = sim.random();
    if (dice < 0.5) {
      const id = sim.pick(ids);
      sim.crash(id);
      sim.after(sim.random() * down, () => sim.start(id));
    } else if (dice < 1 - heal / 2) {
      const side = ids.filter(() => sim.random() < 0.5);
      sim.split(side, ids.filter((id) => !side.includes(id)));
    } else sim.heal();
    sim.after(sim.random() * 2 * every, step);
  };
  sim.after(300, step);
};
```

```js
import { Sim } from "./sim.mjs";
import { raft } from "./raft.mjs";
import { judge, trouble } from "./judge.mjs";

const trial = (seed, bug) => {
  const ids = ["a", "b", "c", "d", "e"];
  const sim = new Sim({ seed, loss: 0.05, twice: 0.05, delay: [1, 15] });
  const { found, watch } = judge();
  for (const id of ids) sim.add(id, raft({ ids, watch, bug }));
  trouble(sim, ids, { until: 6000, every: 120 });
  let n = 0;
  const load = () => (sim.now < 6500 && sim.after(15, load), sim.alive.forEach((id) => sim.node(id).propose(`x${n++}`)));
  load();
  sim.run(8000);
  const same = new Set(ids.map((id) => sim.node(id).commit)).size === 1 && ids.every((id) => JSON.stringify(sim.hosts.get(id).disk.log) === JSON.stringify(sim.hosts.get("a").disk.log));
  return { ...found, "logs equal at the end": Number(same) };
};
const report = (bug) => Array.from({ length: 150 }, (_, i) => trial(i + 1, bug)).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])));
console.table({ correct: report(), "vote for any log": report("any log"), "forget own vote": report("amnesia"), "count old terms": report("count old") });
```

```text
┌──────────────────┬─────────────┬─────────────────┬─────────┬───────────┬───────────────────────┐
│ (index)          │ two leaders │ different lines │ leaders │ committed │ logs equal at the end │
├──────────────────┼─────────────┼─────────────────┼─────────┼───────────┼───────────────────────┤
│ correct          │ 0           │ 0               │ 1177    │ 43053     │ 150                   │
│ vote for any log │ 0           │ 61174           │ 1286    │ 37742     │ 143                   │
│ forget own vote  │ 0           │ 0               │ 1172    │ 43000     │ 150                   │
│ count old terms  │ 0           │ 0               │ 1177    │ 43053     │ 150                   │
└──────────────────┴─────────────┴─────────────────┴─────────┴───────────┴───────────────────────┘
```

## 7. Чому «пастка» майже невидима

Порахуйте в останньому рядку розбіжності: випадкові збої могли її й **не знайти** — потрібний ланцюжок із кількох точних збігів. Саме такі помилки роками живуть у виробництві. Розіграємо сцену руками, крок за кроком.

```js
import { Sim } from "./sim.mjs";
import { raft } from "./raft.mjs";
import { judge } from "./judge.mjs";

const play = (bug) => {
  const ids = ["s1", "s2", "s3", "s4", "s5"];
  const line = (term, command) => ({ term, command });
  const sim = new Sim({ delay: [1, 2] });
  const { found, watch } = judge();
  const logs = { s1: [line(1, null), line(2, "old")], s2: [line(1, null), line(2, "old")], s3: [line(1, null)], s4: [line(1, null)], s5: [line(1, null), line(3, "other")] };
  for (const id of ids) {
    sim.add(id, raft({ ids, watch, bug, patience: [1e6, 2e6] }));
    Object.assign(sim.hosts.get(id).disk, { term: 3, log: [{ term: 0 }, ...logs[id]] });
  }
  sim.split(["s1", "s2", "s3"], ["s4", "s5"]);
  const s1 = sim.node("s1");
  const send = s1.ship.bind(s1);
  s1.ship = (id) => {
    const whole = s1.disk.log;
    s1.disk.log = whole.slice(0, 3);
    if (s1.next.get(id) <= 3) send(id);
    s1.disk.log = whole;
  };
  s1.campaign();
  sim.run(30);
  console.log(`${bug ?? "correct"}: s1 leads term ${s1.disk.term}, "old" is on`, ids.filter((id) => sim.hosts.get(id).disk.log[2]?.command === "old").join(" "), "| s1 committed up to", s1.commit);
  sim.crash("s1");
  sim.split(["s2", "s3", "s4", "s5"]);
  sim.node("s5").campaign();
  sim.run(40);
  sim.node("s5").campaign();
  sim.run(200);
  console.log("  then s5 leads:", sim.node("s5").role, "| line 2 now:", sim.hosts.get("s2").disk.log[2].command, "| different lines:", found["different lines"]);
};
play("count old");
play();
```

```text
count old: s1 leads term 4, "old" is on s1 s2 s3 | s1 committed up to 2
  then s5 leads: leader | line 2 now: other | different lines: 2
correct: s1 leads term 4, "old" is on s1 s2 s3 | s1 committed up to 0
  then s5 leads: leader | line 2 now: other | different lines: 0
```

В обох випадках s5 законно стер рядок `old`. Різниця в тому, що правильний s1 **не обіцяв** його клієнтові.

Забутий голос теж уникнув випадкового пошуку. Сцена для нього коротша: b голосує за a, падає, прокидається без спогадів — і в тому самому терміні голосує за c.

```js
import { Sim } from "./sim.mjs";
import { raft } from "./raft.mjs";
import { judge } from "./judge.mjs";

const play = (bug) => {
  const ids = ["a", "b", "c"];
  const sim = new Sim({ delay: [1, 2] });
  const { found, watch } = judge();
  for (const id of ids) sim.add(id, raft({ ids, watch, bug, patience: [1e6, 2e6] }));
  sim.split(["a", "b"], ["c"]);
  sim.node("a").campaign();
  sim.run(50, () => sim.node("a").role === "leader");
  sim.split(["a"], ["b", "c"]);
  sim.crash("b");
  sim.start("b");
  sim.node("c").campaign();
  sim.run(60);
  return found["two leaders"];
};
console.log("vote on disk, two leaders:", play(), "| vote forgotten, two leaders:", play("amnesia"));
```

```text
vote on disk, two leaders: 0 | vote forgotten, two leaders: 1
```

## Ключовий приклад: журнали (терміни) s1: 1 1 2, s2: 1 1 2 2, s3: 1 1 3. Хто може стати лідером?

**Спосіб 1 — порівнянням.** s3 має останній термін 3: новіший за всіх, голоси s1, s2, s3. s2: новіший за s1 (довший), але не за s3: голоси s1, s2 — більшість. s1: лише власний голос.

**Спосіб 2 — від закоміченого.** Рядок 3 терміну 2 є у двох із трьох — чи не закомічений він? Ні. Рядок терміну 3 у s3 означає, що в терміні 3 був лідер, обраний більшістю, тобто з голосом s1 або s2. Той виборець тоді ще **не мав** рядка терміну 2, інакше відмовив би. Отже, другу копію він дістав пізніше, від лідера терміну 4 чи далі. Це рівно пастка з розділу 4: у більшості, але не закомічено. Тому s3 має право його стерти.

**Спосіб 3 — кодом.**

```js
const logs = { s1: [1, 1, 2], s2: [1, 1, 2, 2], s3: [1, 1, 3] };
const fresh = (a, b) => a.at(-1) > b.at(-1) || (a.at(-1) === b.at(-1) && a.length >= b.length);
for (const [id, log] of Object.entries(logs)) {
  const votes = Object.keys(logs).filter((other) => fresh(log, logs[other]));
  console.log(id, "gets votes of", votes.join(" "), votes.length > 1 ? "→ can lead" : "");
}
```

```text
s1 gets votes of s1 
s2 gets votes of s1 s2 → can lead
s3 gets votes of s1 s2 s3 → can lead
```

**Урок:** «новіший» — це за **терміном**, а не за довжиною. Довгий журнал може бути довгим саме тому, що його ніхто не підтвердив.

## Кілька способів зрозуміти

- **Літопис із печаткою:** рядок без печатки більшості може зникнути; з печаткою — ніколи.
- **Raft = Multi-Paxos з обмеженням:** термін — номер спроби, вибори — фаза 1, дописування — фаза 2. Замість збирати прийняте новим лідером обирають того, у кого **вже** все є.
- **Git:** лідер робить `push --force` до спільного предка, але гілку, яку більшість уже прийняла, переписати не може.

## Передбачте

1. Лідер відрізаний у меншості й приймає команди. Що з ними?

*Міркування:* не закомітяться. Коли з'єднають, він побачить більший термін, а його хвіст зітруть. Клієнтам він відповіді не давав.

2. Скільки падінь переживуть 6 вузлів?

*Міркування:* більшість — 4, отже, два. Як і 5.

3. Чи може вузол із **найдовшим** журналом програти вибори завжди?

*Міркування:* так, якщо його хвіст зі старого терміну.

## Типові помилки

| Помилка | Правильно |
|---|---|
| у більшості ⇒ закомічено | лише рядок поточного терміну |
| послідовник стирає все після prev | лише те, що суперечить |
| голос не на диску | проголосує двічі |
| однаковий тайм-аут | випадковий, у кілька разів більший за дорогу |
| відповісти після запису в журнал лідера | після коміту й застосування |

## Шпаргалка

- Диск: термін, голос, журнал.
- Голос: раз на термін, лише не старішому журналу.
- Дописування: збіг попереднього рядка; суперечне — геть.
- Коміт: більшість + поточний термін.
- дорога ≪ тайм-аут виборів ≪ час між збоями.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Послідовник терміну 5 отримав серцебиття терміну 4. Що робить?

**2.** Чи дасть голос вузол із журналом термінів 1 2 2 кандидатові з 1 1 1 1 1?

**3.** Скільки шляхів туди й назад проходить команда від клієнта до відповіді?

### Рівень 2. Розуміння

**4.** Доведіть, що в терміні не більш як один лідер.

**5.** Чому новий лідер пише порожній рядок?

**6.** Чому тайм-аут виборів не можна робити ні дуже малим, ні дуже великим?

### Рівень 3. Застосування

**7.** Виміряйте простій: скільки минає від смерті лідера до першого нового коміту?

```js
import { Sim } from "./sim.mjs";
import { raft } from "./raft.mjs";

const gaps = [];
for (let seed = 1; seed <= 200; seed++) {
  const ids = ["a", "b", "c", "d", "e"];
  const sim = new Sim({ seed, delay: [1, 5] });
  let [died, back] = [0, 0];
  const watch = { apply: () => died && !back && (back = sim.now) };
  for (const id of ids) sim.add(id, raft({ ids, watch }));
  sim.run(1000);
  sim.crash(sim.alive.find((id) => sim.node(id).role === "leader"));
  sim.run(1030);
  died = sim.now - 30;
  sim.run(5000, () => back);
  gaps.push(back - died);
}
gaps.sort((a, b) => a - b);
console.log("median", Math.round(gaps[100]), "ms, p99", Math.round(gaps[198]), "ms");
```

**8.** Порівняйте розділені голоси за вузького й широкого проміжку тайм-аутів.

```js
import { Sim } from "./sim.mjs";
import { raft } from "./raft.mjs";

for (const patience of [[150, 155], [150, 200], [150, 300]]) {
  let terms = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const ids = ["a", "b", "c", "d", "e"];
    const sim = new Sim({ seed, delay: [5, 15] });
    let won = 0;
    for (const id of ids) sim.add(id, raft({ ids, patience, watch: { leader: (_, term) => (won ||= term) } }));
    sim.run(20_000, () => won);
    terms += won;
  }
  console.log(patience.join("–"), "ms: terms before the first leader", terms / 200);
}
```

**9.** Знайдіть у журналах s1: 1 1 4 4 та s2: 1 1 2 2 2 3, звідки лідер s1 почне дописувати s2 і що зітруть.

```js
const [leader, other] = [[1, 1, 4, 4], [1, 1, 2, 2, 2, 3]];
let match = 0;
while (match < leader.length && leader[match] === other[match]) match++;
console.log("common:", match, "| erased:", other.slice(match).join(" "), "| result:", [...other.slice(0, match), ...leader.slice(match)].join(" "));
```

### Відповіді

1. Відмовляє й повідомляє свій термін; старий лідер стане послідовником.

2. Ні: 1 < 2, довжина не важить.

3. Два: клієнт ↔ лідер і лідер ↔ найближча більшість. Про коміт послідовники дізнаються з наступним листом.

4. Лідер має голоси більшості; дві більшості мають спільний вузол; він голосує раз на термін, і голос на диску переживає падіння.

5. Щоб закомітити щось **своє** й разом — усе старе. Без цього на тихому кластері старі рядки висіли б незакоміченими, а лідер не знав би справжньої межі.

6. Малий — живих лідерів скидають через дрібну затримку; великий — довгий простій після справжньої смерті. Дорога 1 мс — тайм-аут 150–300 мс; між континентами — секунди.

7. `median 174 ms, p99 383 ms` — майже весь час — чекання тайм-ауту; самі вибори займають одну-дві дороги. Повільний хвіст — розділені голоси.

8. Вивід:

   ```text
   150–155 ms: terms before the first leader 15.345
   150–200 ms: terms before the first leader 1.145
   150–300 ms: terms before the first leader 1.025
   ```

   Коли проміжок менший за дорогу листа, всі стартують разом і ділять голоси.

9. `common: 2 | erased: 2 2 2 3 | result: 1 1 4 4` — чотири рядки старих термінів ніколи не були закомічені — інакше лідер мав би їх.
