# CRDT

Двоє редагують той самий документ у літаку без мережі. Сіли, з'єдналися — і документ зійшовся сам: нічого не загубилося, нікого не питали. Не тому, що програма розумно вгадала, а тому, що **самі дані** влаштовано так, що порядок і повтори не мають значення. Такі структури звуть CRDT — conflict-free replicated data types.

Пов'язані нотатки: [[06 Розсилання і порядок]], [[14 Реплікація без лідера]], [[03 Логічні годинники]], [[Розподілені системи — зміст]].

---

Код спирається на файли з попередніх нотаток: `sim.mjs` — [[01 Модель розподіленої системи]].

## 1. Три закони злиття

Хай копії обмінюються **станами** й зливають їх функцією m. Мережа переставляє листи, дублює, групує як завгодно. Щоб результат від цього не залежав, досить трьох законів:

- **Комутативність:** m(a, b) = m(b, a) — порядок двох не важить.
- **Асоціативність:** m(m(a, b), c) = m(a, m(b, c)) — групування не важить.
- **Ідемпотентність:** m(a, a) = a — повтори не важать.

Такі m — це «найменша спільна верхня межа» в **напівґратці** (semilattice). Кожна зміна посуває стан **угору**, злиття — найнижча точка над обома. Угору піднімаються різними шляхами, а вершина одна. max чисел, об'єднання множин — приклади; «+» — ні: 5 + 5 ≠ 5.

Дістаємо **сильну збіжність**: дві копії, що бачили **той самий набір** змін, однакові — одразу, без переговорів.

## 2. Збираємо з деталей

**Лічильник, що росте** (G-Counter). Одне число із max не годиться: двоє додали по 1 — max дасть 1. Тож кожен рахує **своє**, злиття — max по вузлах, значення — сума.

**Лічильник угору-вниз** — два таких: плюси й мінуси.

**Регістр «останній переміг»** — пара (мітка, значення), злиття — більша мітка. Чесний CRDT, який чесно губить дані.

**Множина OR-Set.** Об'єднання не вміє вилучати. Рішення: кожне додавання має **унікальну мітку**. Вилучити — означає стерти мітки, які я **бачив**. Якщо хтось паралельно додав знову, його мітка нова і виживе: «додавання перемагає».

Щоб не зберігати надгробків вічно: вектор «які мітки я колись бачив». Мітка є в нього, але нема серед моїх живих — отже, я її вилучив; нема і в векторі — отже, вона новина.

**Словник** — OR-Set ключів, значення — інші CRDT. Так із цеглинок виходить JSON.

`crdt.mjs`

```js
const max = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map((k) => [k, Math.max(a[k] ?? 0, b[k] ?? 0)]));
const sum = (c) => Object.values(c).reduce((a, b) => a + b, 0);
export const counter = {
  empty: () => ({ up: {}, down: {} }),
  add: (s, id, n) => (n < 0 ? { ...s, down: { ...s.down, [id]: (s.down[id] ?? 0) - n } } : { ...s, up: { ...s.up, [id]: (s.up[id] ?? 0) + n } }),
  merge: (a, b) => ({ up: max(a.up, b.up), down: max(a.down, b.down) }),
  value: (s) => sum(s.up) - sum(s.down),
};
export const lww = {
  empty: () => ({ stamp: [0, ""], value: null }),
  set: (s, id, value) => ({ stamp: [s.stamp[0] + 1, id], value }),
  merge: (a, b) => (b.stamp[0] > a.stamp[0] || (b.stamp[0] === a.stamp[0] && b.stamp[1] > a.stamp[1]) ? b : a),
  value: (s) => s.value,
};
export const orset = {
  empty: () => ({ live: {}, seen: {} }),
  add(s, id, item) {
    const n = (s.seen[id] ?? 0) + 1;
    const live = Object.fromEntries(Object.entries(s.live).filter(([, x]) => x !== item));
    return { live: { ...live, [`${id}:${n}`]: item }, seen: { ...s.seen, [id]: n } };
  },
  remove: (s, id, item) => ({ ...s, live: Object.fromEntries(Object.entries(s.live).filter(([, x]) => x !== item)) }),
  merge(a, b) {
    const known = (s, tag) => (s.seen[tag.split(":")[0]] ?? 0) >= Number(tag.split(":")[1]);
    const keep = (x, y) => Object.entries(x.live).filter(([tag]) => tag in y.live || !known(y, tag));
    return { live: Object.fromEntries([...keep(a, b), ...keep(b, a)].sort(([x], [y]) => (x < y ? -1 : 1))), seen: max(a.seen, b.seen) };
  },
  value: (s) => [...new Set(Object.values(s.live))].sort(),
};
```

Закони перевіряємо на випадкових станах — і для порівняння на «природному» злитті, яке їм не кориться.

```js
import { generator } from "./sim.mjs";
import { counter, lww, orset } from "./crdt.mjs";

const sorted = (x) => JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const average = { empty: () => 0, step: (s, id, r) => s + Math.floor(r() * 10), merge: (a, b) => (a + b) / 2 };
const steps = {
  counter: (s, id, r) => counter.add(s, id, Math.floor(r() * 9) - 4),
  lww: (s, id, r) => lww.set(s, id, Math.floor(r() * 100)),
  orset: (s, id, r) => orset[r() < 0.6 ? "add" : "remove"](s, id, "xyz"[Math.floor(r() * 3)]),
  average: average.step,
};
const broken = {};
for (const [name, type] of Object.entries({ counter, lww, orset, average })) {
  const r = generator(1);
  broken[name] = { commutative: 0, associative: 0, idempotent: 0 };
  for (let i = 0; i < 3000; i++) {
    const copies = { a: type.empty(), b: type.empty(), c: type.empty() };
    for (let k = 0; k < 15; k++) {
      const id = "abc"[Math.floor(r() * 3)];
      copies[id] = r() < 0.3 ? type.merge(copies[id], copies["abc"[Math.floor(r() * 3)]]) : steps[name](copies[id], id, r);
    }
    const { a, b, c } = copies;
    const same = (x, y) => sorted(x) === sorted(y);
    if (!same(type.merge(a, b), type.merge(b, a))) broken[name].commutative++;
    if (!same(type.merge(type.merge(a, b), c), type.merge(a, type.merge(b, c)))) broken[name].associative++;
    if (!same(type.merge(a, a), a)) broken[name].idempotent++;
  }
}
console.log("violations in 3000 random states:");
console.table(broken);
```

```text
violations in 3000 random states:
┌─────────┬─────────────┬─────────────┬────────────┐
│ (index) │ commutative │ associative │ idempotent │
├─────────┼─────────────┼─────────────┼────────────┤
│ counter │ 0           │ 0           │ 0          │
│ lww     │ 0           │ 0           │ 0          │
│ orset   │ 0           │ 0           │ 0          │
│ average │ 0           │ 2957        │ 0          │
└─────────┴─────────────┴─────────────┴────────────┘
```

## 3. Стани, операції, дельти

- **Станами:** шлемо все; мережа може бути будь-якою. Дорого для великих даних.
- **Операціями:** шлемо «додати x із міткою a:7». Мало, але мережа мусить доставити **кожну рівно раз** і в **причинному** порядку ([[06 Розсилання і порядок]]), а паралельні операції — комутувати.
- **Дельтами:** шлемо шматок стану, що змінився; зливаємо тією самою m. Повтори не шкодять, обсяг малий. Найкраще з обох.

## 4. Текст

Найцікавіше: двоє вставили в ту саму точку. Позиція «після 5-го символу» безглузда — поки ваша вставка їхала, п'ятий став восьмим. Тому кожен символ дістає вічне **ім'я**, а вставка каже: «після символу a:7». Вилучений лишається невидимим — на нього можуть посилатися.

Якщо двоє вставили після **того самого** — порядок вирішують мітки, однаково в усіх: більша мітка ближче до предка. Так працює **RGA**:

`text.mjs`

```js
const above = ([a, x], [b, y]) => a > b || (a === b && x > y);
export class Text {
  constructor(id) {
    Object.assign(this, { id, time: 0, cells: [{ name: [0, ""], gone: true }], waiting: [] });
  }
  find(name) {
    return this.cells.findIndex((c) => c.name[0] === name[0] && c.name[1] === name[1]);
  }
  visible() {
    return this.cells.filter((c) => !c.gone);
  }
  insert(at, char) {
    const after = at ? this.visible()[at - 1].name : [0, ""];
    const op = { after, name: [this.time + 1, this.id], char };
    this.apply(op);
    return op;
  }
  remove(at) {
    const op = { gone: this.visible()[at].name };
    this.apply(op);
    return op;
  }
  apply(op) {
    if (this.find(op.gone ?? op.after) < 0) return void this.waiting.push(op);
    if (op.gone) this.cells[this.find(op.gone)].gone = true;
    else if (this.find(op.name) < 0) {
      let i = this.find(op.after) + 1;
      while (i < this.cells.length && above(this.cells[i].name, op.name)) i++;
      this.cells.splice(i, 0, { name: op.name, char: op.char });
      this.time = Math.max(this.time, op.name[0]);
    }
    for (const next of this.waiting.splice(0)) this.apply(next);
  }
  toString() {
    return this.visible().map((c) => c.char).join("");
  }
}
```

```js
import { Sim } from "./sim.mjs";
import { Text } from "./text.mjs";

const [ann, bob] = [new Text("ann"), new Text("bob")];
const type = (doc, at, word) => [...word].map((ch, i) => doc.insert(at + i, ch));
type(ann, 0, "Hello!").forEach((op) => bob.apply(op));
const [fromAnn, fromBob] = [type(ann, 5, " Kyiv"), [bob.remove(0), ...type(bob, 0, "h"), ...type(bob, 5, " world")]];
fromAnn.reverse().forEach((op) => bob.apply(op));
fromBob.forEach((op) => ann.apply(op));
console.log(String(ann), "|", String(bob), "| equal:", String(ann) === String(bob));

let different = 0;
for (let seed = 1; seed <= 500; seed++) {
  const ids = ["a", "b", "c"];
  const sim = new Sim({ seed, delay: [1, 200], twice: 0.3 });
  const docs = {};
  for (const id of ids) sim.add(id, (ctx) => {
    const doc = (docs[id] = new Text(id));
    const edit = () => {
      const size = doc.visible().length;
      const op = size && ctx.random() < 0.3 ? doc.remove(sim.int(size)) : doc.insert(sim.int(size + 1), "abcdefgh"[sim.int(8)]);
      ids.forEach((to) => to !== id && ctx.send(to, op));
      if (ctx.now() < 400) ctx.after(ctx.random() * 20, edit);
    };
    ctx.after(1, edit);
    return { receive: (_, op) => doc.apply(op) };
  });
  sim.run();
  if (new Set(ids.map((id) => String(docs[id]))).size > 1) different++;
}
console.log("random editing by three people: documents differ in", different, "of 500");
```

```text
hello world Kyiv! | hello world Kyiv! | equal: true
random editing by three people: documents differ in 0 of 500
```

Слова не перемішалися по літері, бо кожна літера чіпляється за попередню **свого** автора. Справжні бібліотеки (Yjs, Automerge) зливають сусідні символи в блоки, тож документ зі 100 000 літер — не 100 000 об'єктів.

**Альтернатива — OT** (operational transformation, Google Docs): операції переписують одна під одну, а порядок задає сервер. Менше службових даних, але без центру правильність дуже важка: чимало опублікованих алгоритмів виявилися хибними.

## 5. Чого CRDT не вміє

Він гарантує, що копії **однакові**, а не що результат **має сенс**.

- **Умови на кілька змін:** «залишок ≥ 0», «у кімнаті одна бронь». Двоє паралельно зняли по 80 зі 100: кожна дія правильна, разом −60. Жодне злиття не поверне видані гроші.
- **Унікальність:** двоє взяли те саме ім'я.
- **Зміст:** двоє по-різному переписали речення — вийде суміш.

Загальний закон (CALM, Геллерстайн): без координації можна робити рівно **монотонне** — те, що від нових фактів лише росте. «Є щонайменше 5» — монотонне. «Нема нікого іншого» — ні, потрібна домовленість.

**Виверт — поділити право наперед.** Залишок 100 ділимо: 50 копії A, 50 копії B; кожна знімає зі свого запасу сама, а мало — просить у сусіда. Це **ескроу**: координація рідко й заздалегідь, а не на кожну дію.

```js
import { generator } from "./sim.mjs";

const run = (mode) => {
  const random = generator(5);
  const quota = [50, 50];
  let [sold, refused, talks] = [0, 0, 0];
  for (let i = 0; i < 300; i++) {
    const me = random() < 0.8 ? 0 : 1;
    if (mode === "counter") {
      if (i < 200 || sold < 100) sold++;
      else refused++;
      continue;
    }
    if (!quota[me] && quota[1 - me]) {
      talks++;
      const half = Math.ceil(quota[1 - me] / 2);
      [quota[me], quota[1 - me]] = [half, quota[1 - me] - half];
    }
    quota[me] ? (quota[me]--, sold++) : refused++;
  }
  return { tickets: 100, sold, refused, talks };
};
console.table({ "counter, copies apart for 200 sales": run("counter"), "escrow": run("escrow") });
```

```text
┌─────────────────────────────────────┬─────────┬──────┬─────────┬───────┐
│ (index)                             │ tickets │ sold │ refused │ talks │
├─────────────────────────────────────┼─────────┼──────┼─────────┼───────┤
│ counter, copies apart for 200 sales │ 100     │ 200  │ 100     │ 0     │
│ escrow                              │ 100     │ 100  │ 200     │ 5     │
└─────────────────────────────────────┴─────────┴──────┴─────────┴───────┘
```

## Ключовий приклад: Ann вилучила «молоко», Bob паралельно додав його знову. Що лишиться?

**Спосіб 1 — об'єднання зі списком вилучених.** «Молоко» у вилучених — зникло назавжди, навіть якщо додати ще раз. Це двофазна множина: вилучене не повертається.

**Спосіб 2 — OR-Set.** Ann стерла мітку b:1, яку бачила; Bob додав b:2. Лишається b:2: молоко є.

**Спосіб 3 — кодом.**

```js
import { orset } from "./crdt.mjs";

let bob = orset.add(orset.empty(), "b", "milk");
let ann = orset.merge(orset.empty(), bob);
ann = orset.remove(ann, "a", "milk");
bob = orset.add(bob, "b", "milk");
console.log(orset.value(orset.merge(ann, bob)), JSON.stringify(orset.merge(ann, bob)));
console.log("only removed:", orset.value(orset.merge(ann, orset.add(orset.add(orset.empty(), "c", "tea"), "c", "tea"))));
```

```text
[ 'milk' ] {"live":{"b:2":"milk"},"seen":{"b":2}}
only removed: [ 'tea' ]
```

**Урок:** «що правильно» — рішення людини, а не математики. CRDT лише змушує записати його **один раз** у правилі злиття. Для кошика «додавання перемагає», для списку доступів безпечніше навпаки.

## Кілька способів зрозуміти

- **Вода в долину навпаки:** усі стани течуть угору до однієї вершини.
- **Підписи під петицією:** у якому порядку збирали аркуші й чи склали один двічі — список той самий.
- **Вектор + стан:** «чого нема» розрізняється на «ще не чув» і «вже вилучив».

## Передбачте

1. Чи CRDT — множина, де злиття — перетин?

*Міркування:* закони виконано (перетин — теж напівґратка), але «росте» вона вниз: можна лише вилучати.

2. Лічильник переглядів: вузол утратив диск і почав з нуля під тим самим іменем.

*Міркування:* його нові +1 сховаються під старим max інших. Потрібне нове ім'я.

3. Чи можна прибрати невидимі символи тексту?

*Міркування:* лише коли всі копії точно бачили вилучення — знову потрібна домовленість або знання про всіх.

## Типові помилки

| Помилка | Правильно |
|---|---|
| злиття додаванням | max по вузлах |
| LWW без думки про втрати | братів показати або інша структура |
| CRDT береже інваріанти | лише збіжність |
| операції через звичайну мережу | рівно раз і причинно |
| позиція числом у тексті | ім'я символу |

## Шпаргалка

- Комутативно, асоціативно, ідемпотентно ⇒ сильна збіжність.
- G-Counter: max по вузлах, сума.
- OR-Set: мітка на додавання, вилучаю бачене.
- Текст: «після символу з ім'ям».
- CALM: без координації — лише монотонне; межу ділити ескроу.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Злийте лічильники {a: 3, b: 1} і {a: 2, b: 4}. Яке значення?

```js
import { counter } from "./crdt.mjs";

const s = counter.merge({ up: { a: 3, b: 1 }, down: {} }, { up: { a: 2, b: 4 }, down: {} });
console.log(s.up, counter.value(s));
```

**2.** Які з функцій годяться для злиття: min, +, об'єднання, середнє, AND?

**3.** Чим злиття OR-Set відрізняє «новину» від «уже вилученого»?

### Рівень 2. Розуміння

**4.** Чому операційним CRDT потрібен причинний порядок?

**5.** Чому «хто перший зайняв ім'я» не може бути CRDT без координації?

**6.** Чому дельти безпечні при повторах, а операції — ні?

### Рівень 3. Застосування

**7.** Зробіть множину, де перемагає **вилучення**, і порівняйте з OR-Set.

```js
const merge = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => {
  const [x, y] = [a[k] ?? { n: 0 }, b[k] ?? { n: 0 }];
  return [k, x.n !== y.n ? (x.n > y.n ? x : y) : { n: x.n, on: Boolean(x.on && y.on) }];
}));
const start = { ann: { n: 1, on: true } };
const revoked = { ann: { n: 2, on: false } };
const renewed = { ann: { n: 2, on: true } };
console.log(merge(revoked, renewed), merge(renewed, revoked), merge(start, renewed));
```

**8.** Реалізуйте «найбільший десяток» (топ-k) як CRDT і доведіть кодом ідемпотентність.

```js
import { generator } from "./sim.mjs";

const random = generator(2);
const top = (list) => [...new Set(list)].sort((a, b) => b - a).slice(0, 10);
const merge = (a, b) => top([...a, ...b]);
const make = () => top(Array.from({ length: 30 }, () => Math.floor(random() * 1000)));
let bad = 0;
for (let i = 0; i < 2000; i++) {
  const [a, b, c] = [make(), make(), make()];
  if (String(merge(a, b)) !== String(merge(b, a)) || String(merge(merge(a, b), c)) !== String(merge(a, merge(b, c))) || String(merge(a, a)) !== String(a)) bad++;
}
console.log("violations:", bad);
```

**9.** Порахуйте службові витрати: 10 000 літер, ім'я — 12 байтів, 40 % вилучено. А якщо друкували суцільними шматками по 50?

```js
const [letters, name] = [10_000, 12];
const all = Math.round(letters / 0.6);
console.log("per letter:", (((letters + all * name) / letters).toFixed(1)), "bytes per visible letter | blocks of 50:", ((letters + (all / 50) * (name + 4)) / letters).toFixed(1));
```

### Відповіді

1. `{ a: 3, b: 4 } 7` — покоординатний максимум, тоді сума.

2. min, об'єднання, AND. «+» не ідемпотентне, середнє не асоціативне.

3. Вектором баченого: мітка в ньому є, а серед живих нема — вилучено.

4. «вилучити мітку b:1» може прийти раніше за «додати b:1». Або тримати в очікуванні (як `waiting` у тексті), або доставляти причинно.

5. Відповідь «ти перший» може стати хибною, коли надійде давніша заявка: не монотонно.

6. Дельта — теж стан, її вливають ідемпотентною m. Операція «+1» двічі дасть +2.

7. `{ ann: { n: 2, on: false } } { ann: { n: 2, on: false } } { ann: { n: 2, on: true } }` — за однакової версії виграє `false`. Для прав доступу помилка в бік «заборонено» безпечніша.

8. `violations: 0` — відкинуте число ніколи не повернулося б у десятку, тож забувати його безпечно.

9. `per letter: 21.0 bytes per visible letter | blocks of 50: 1.5` — блоки роблять CRDT-текст майже таким самим малим, як звичайний.
