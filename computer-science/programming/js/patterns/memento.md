# Memento — патерн «знімок стану»

Гра пропонує зберегтися перед босом. Ви програли — і повернулися рівно туди: те саме здоров'я, ті самі речі, та сама двер. Файл збереження не розуміє гри, а гра не дає меню копирсатися у файлі. Memento — про те, як зробити повний знімок об'єкта й повернутися до нього, **не виставляючи нутрощів назовні**.

Пов'язані нотатки: [command](command.md), [prototype](prototype.md), [[02 Незмінні дані й лінзи]], [[02-encapsulation]], [[Патерни — зміст]].

---

## 1. Що таке Memento

Memento — поведінковий патерн: об'єкт віддає **знімок** свого стану, за яким його можна повернути, але нутрощів при цьому не показує. Хто зберігає знімок, не знає, що в ньому.

Суперечність, яку він розв'язує, справжня. Щоб зберегти стан ззовні, треба його прочитати. Щоб прочитати, треба зробити поля відкритими. Але тоді будь-хто зможе записати туди безглуздя, і всі перевірки об'єкта втрачають силу. Вихід: знімок робить **сам об'єкт**, бо лише він знає, з чого складається, а назовні віддає закриту коробку.

## 2. Реалізація

```js
class Editor {
  #text = "";
  #cursor = 0;
  type(s) {
    this.#text = this.#text.slice(0, this.#cursor) + s + this.#text.slice(this.#cursor);
    this.#cursor += s.length;
  }
  moveTo(n) { this.#cursor = n; }
  toString() { return `${this.#text.slice(0, this.#cursor)}|${this.#text.slice(this.#cursor)}`; }
  save() { return new Editor.#Snapshot(this.#text, this.#cursor); }
  restore(snapshot) {
    if (!(snapshot instanceof Editor.#Snapshot)) throw new TypeError("not an Editor snapshot");
    [this.#text, this.#cursor] = snapshot.open();
  }
  static #Snapshot = class Snapshot {
    #state;
    constructor(...state) { this.#state = state; }
    open() { return this.#state; }
  };
}
const editor = new Editor();
editor.type("Hello");
const saved = editor.save();
editor.moveTo(0);
editor.type(">> ");
console.log(String(editor), Object.keys(saved));
editor.restore(saved);
console.log(String(editor));
```

```text
>> |Hello []
Hello|
```

Ролі: **творець** (`Editor`) робить і читає знімки, **хранитель** лише тримає. Підробити знімок ззовні не вийде.

Чому знімок можна прочитати лише редакторові? Клас `#Snapshot` приватний, тож назовні його імені немає, а `instanceof` не пропустить підробку. Метод `open` технічно може викликати хто завгодно; повністю закриту коробку дає `WeakMap`, де ключ — порожній знімок, а стан лежить окремо:

```js
const createEditor = () => {
  let text = "";
  const states = new WeakMap();
  return {
    type(s) { text += s; },
    get text() { return text; },
    save() {
      const ticket = Object.freeze({});
      states.set(ticket, text);
      return ticket;
    },
    restore(ticket) {
      if (!states.has(ticket)) throw new TypeError("not a snapshot of this editor");
      text = states.get(ticket);
    },
  };
};
const [a, b] = [createEditor(), createEditor()];
a.type("one");
const ticket = a.save();
a.type(" two");
console.log(ticket, a.text);
a.restore(ticket);
console.log(a.text);
try {
  b.restore(ticket);
} catch (e) {
  console.log(e.message);
}
```

```text
{} one two
one
not a snapshot of this editor
```

Знімок тут — квиток у гардероб: за ним віддадуть пальто, але самого пальта у квитку немає. Загубили квиток — збирач сміття прибере й стан. І квиток чужого редактора не спрацює, чого клас вище не помітив би.

## 3. Коли стан незмінний, знімок безкоштовний

```js
const history = [{ title: "a", tags: ["x"], body: { size: 1000 } }];
const update = (patch) => history.push({ ...history.at(-1), ...patch });
update({ title: "b" });
update({ title: "c" });
console.log(history.map((s) => s.title), history[0].body === history[2].body);
```

```text
[ 'a', 'b', 'c' ] true
```

Нічого копіювати: старе значення й так ціле. Тому в [[02 Незмінні дані й лінзи|незмінних даних]] патерн розчиняється, лишається масив.

Це стосується й вкладених структур, якщо міняти їх за правилом «нове замість зміни»: копіюється лише шлях від кореня до зміненого місця, решта спільна. Скільки це насправді коштує, легко порахувати:

```js
const make = (depth) =>
  depth === 0 ? { value: 0 } : { left: make(depth - 1), right: make(depth - 1) };
const setLeftmost = (node, value) =>
  node.left ? { ...node, left: setLeftmost(node.left, value) } : { value };
const collect = (node, seen) => {
  if (seen.has(node)) return seen;
  seen.add(node);
  if (node.left) {
    collect(node.left, seen);
    collect(node.right, seen);
  }
  return seen;
};
const first = make(12);
const second = setLeftmost(first, 1);
const before = collect(first, new Set()).size;
console.log(
  "nodes:",
  before,
  "new nodes in the second version:",
  collect(second, new Set(collect(first, new Set()))).size - before,
);
```

```text
nodes: 8191 new nodes in the second version: 13
```

Друга версія дерева з 8191 вузла додала тринадцять. Сто версій — тисяча триста вузлів, а не вісімсот тисяч.

## 4. Знімок чи команда

| | Memento | [Command](command.md) |
|---|---|---|
| Зберігає | стан цілком | що зроблено |
| Скасувати | просто повернути | написати `undo` для кожної дії |
| Пам'ять | більше | менше |
| Показати «що змінилося» | порівнювати | видно |
| Кілька людей разом | ні: зітре чуже | так |

Часто поєднують: знімок кожні сто дій, а між ними — дії. Так працюють і журнали баз даних.

Поєднання виглядає так: знімок кожні `n` дій, а між ними — самі дії. Щоб потрапити на крок `k`, беруть найближчий знімок перед ним і доганяють:

```js
const createTimeline = (initial, apply, every) => {
  const snapshots = new Map([[0, initial]]);
  const actions = [];
  let state = initial;
  let replayed = 0;
  return {
    do(action) {
      state = apply(state, action);
      actions.push(action);
      if (actions.length % every === 0) snapshots.set(actions.length, state);
    },
    at(step) {
      const from = step - (step % every);
      replayed = step - from;
      return actions.slice(from, step).reduce(apply, snapshots.get(from));
    },
    get stats() { return { actions: actions.length, snapshots: snapshots.size, replayed }; },
  };
};
const timeline = createTimeline(0, (sum, x) => sum + x, 100);
for (let i = 1; i <= 1000; i++) timeline.do(i);
console.log(timeline.at(250), timeline.stats);
```

```text
31375 { actions: 1000, snapshots: 11, replayed: 50 }
```

Число `every` — важіль між пам'яттю і часом: знімки на кожному кроці дають миттєвий перехід, без знімків довелося б повторити всі 250. Так влаштовані бази даних (журнал і контрольні точки), відео (опорні кадри) і Git (пакети з різницями).

Є умова: `apply` має бути **чистою**. Якщо вона читає час чи випадкове число, повторення дасть інший стан, ніж був.

## 5. Відкотити при помилці

```js
const attempt = (state, change) => {
  const snapshot = structuredClone(state);
  try {
    change(state);
    return true;
  } catch {
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, snapshot);
    return false;
  }
};
const cart = { items: ["tea"], total: 5 };
console.log(attempt(cart, (c) => { c.items.push("cup"); throw new Error("no price"); }), cart);
```

```text
false { items: [ 'tea' ], total: 5 }
```

Копія має бути **глибокою**: `{ ...state }` зберіг би посилання на той самий `items`, і відкочування не допомогло б.

Порівняйте з іншим способом: працювати **на копії** й підставити її наприкінці. Тоді відкочувати нічого, а ті, хто читає стан посеред зміни, не побачать половини:

```js
const transact = (store, change) => {
  const draft = structuredClone(store.state);
  change(draft);
  store.state = draft;
};
const store = { state: { items: ["tea"], total: 5 } };
try {
  transact(store, (d) => { d.items.push("cup"); throw new Error("no price"); });
} catch (e) {
  console.log(e.message, store.state);
}
transact(store, (d) => { d.items.push("cup"); d.total = 9; });
console.log(store.state);
```

```text
no price { items: [ 'tea' ], total: 5 }
{ items: [ 'tea', 'cup' ], total: 9 }
```

Ціна — посилання на `store.state` змінюється, тож не можна тримати старе в кишені. Порівняно з `attempt` це простіше: немає циклу з `delete` й немає миті, коли стан уже порожній, але ще не повернений.

## 6. Знімок на диск

Знімок, що переживе оновлення програми, потребує **версії**:

```js
const migrations = {
  1: (s) => ({ version: 2, title: s.name, tags: [] }),
  2: (s) => ({ ...s, version: 3, tags: s.tags.map((t) => ({ name: t })) }),
};
const load = (text) => {
  let state = JSON.parse(text);
  while (migrations[state.version]) state = migrations[state.version](state);
  return state;
};
console.log(load('{"version":1,"name":"Draft"}'));
console.log(load('{"version":2,"title":"T","tags":["a"]}'));
```

```text
{ version: 3, title: 'Draft', tags: [] }
{ version: 3, title: 'T', tags: [ { name: 'a' } ] }
```

Три правила для таких знімків. **Версія від першого дня**, навіть якщо вона одна: дописати її потім у старі файли не можна. **Перевіряти після читання**: файл міг зіпсувати хто завгодно. **Не переписувати на місці**: якщо програму вб'ють посеред запису, не лишиться ні старого, ні нового; пишуть поруч і перейменовують (див. [[08-safe-writes]]).

## 7. Що до стану не належить

Знімок беруть зі стану, а об'єкт часто тримає ще й інше. Питання «що класти?» вирішують так:

| Що | Класти? | Чому |
|---|---|---|
| введене користувачем | так | відновити ні з чого |
| виведене (суми, фільтри) | ні | перерахується, а збережене може розійтися |
| з'єднання, файли, таймери | ні | відновити значення не означає відновити зв'язок |
| позиція курсора, виділення | залежить | скасування без курсора збиває, але й рух курсора не мусить бути кроком історії |
| паролі, ключі | ні | знімок житиме довше, ніж треба |

Окрема пастка — **посилання назовні**. У знімку лежить `customer: { id: 7, name: "Ann" }`; за місяць клієнт змінив ім'я, а чернетка повернула старе. Кладіть `id`, а решту питайте знов — якщо, звісно, вам не треба пам'ятати саме тодішнє, як у рахунку.

## Ключовий приклад: скасування в редакторі таблиці

Таблиця — масив рядків. Змінюють клітинки, треба вміти повернутися.

**Спосіб 1. Глибока копія на кожен крок.**

```js
const table = [["a", 1], ["b", 2]];
const past = [];
const set = (r, c, v) => { past.push(structuredClone(table)); table[r][c] = v; };
const undo = () => { const prev = past.pop(); if (prev) table.splice(0, table.length, ...prev); };
set(0, 1, 10);
set(1, 1, 20);
undo();
console.log(table, past.length);
```

```text
[ [ 'a', 10 ], [ 'b', 2 ] ] 1
```

Просто й надійно. Для таблиці на мільйон клітинок кожна літера коштує мільйон копіювань.

**Спосіб 2. Спільні рядки.**

```js
let table = [["a", 1], ["b", 2]];
const past = [];
const set = (r, c, v) => { past.push(table); table = table.with(r, table[r].with(c, v)); };
set(0, 1, 10);
console.log(table, past[0], table[1] === past[0][1]);
table = past.pop();
console.log(table);
```

```text
[ [ 'a', 10 ], [ 'b', 2 ] ] [ [ 'a', 1 ], [ 'b', 2 ] ] true
[ [ 'a', 1 ], [ 'b', 2 ] ]
```

Копіюється один рядок і список рядків. Знімок — просто старе посилання.

**Спосіб 3. Зберігати лише різницю.**

```js
const table = [["a", 1], ["b", 2]];
const past = [];
const set = (r, c, v) => { past.push({ r, c, old: table[r][c] }); table[r][c] = v; };
const undo = () => { const p = past.pop(); if (p) table[p.r][p.c] = p.old; };
set(0, 1, 10);
set(0, 1, 11);
undo();
console.log(table, past);
```

```text
[ [ 'a', 10 ], [ 'b', 2 ] ] [ { r: 0, c: 1, old: 1 } ]
```

Найменше пам'яті, але це вже [command](command.md): для кожного роду зміни (вставити рядок, упорядкувати) потрібна своя різниця.

**Урок:** три способи — точки на одній шкалі «просто — ощадливо». Починайте з незмінних даних: вони майже такі прості, як перший, і майже такі дешеві, як третій.

## Кілька способів зрозуміти

- **Квиток у гардероб.** Показуєш — віддають твоє, а всередину не зазирнути.
- **Збереження у грі.** Повертає все відразу, не розповідаючи, що було між.
- **Точка на прямій часу.** Знімок — точка, команда — крок. Знаючи точку й кроки, дістанемося куди завгодно.
- **Присвоєння навпаки.** `save` — читання всього стану одним значенням, `restore` — запис його одним махом.

## Передбачте

**1.** `const saved = { ...state }; state.items.push("x")`. Чи зміниться `saved.items`?

*Міркування:* так: скопійовано лише посилання. Поверхневий знімок захищає тільки верхній рівень.

**2.** Історія тримає 50 знімків документа в незмінних даних. Користувач видалив зображення на 20 МБ. Коли звільниться пам'ять?

*Міркування:* коли з історії випаде останній знімок, що на нього посилається, — ще до п'ятдесяти дій. Спільна структура економить, але й утримує.

**3.** `structuredClone(editor)`, де `editor` — клас із приватними полями. Що в копії?

*Міркування:* звичайний об'єкт без приватних полів і методів: алгоритм бачить лише власні перелічувані властивості. Тому знімок робить сам клас.

```js
class Editor { #text = "secret"; title = "doc"; read() { return this.#text; } }
const copy = structuredClone(new Editor());
console.log(copy, copy instanceof Editor, typeof copy.read);
```

```text
{ title: 'doc' } false undefined
```

## Типові помилки

- **Поверхнева копія** вкладених даних.
- **Повернути знімок без копіювання**: `state = saved`, далі зміна `state` псує і сам знімок.
- **Знімок на кожну літеру** без злиття й межі.
- **Зберігати виведене**: після відновлення сума не збігається з рядками.
- **Вважати знімок скасуванням**, коли назовні щось уже пішло.
- **Формат на диску без версії.**

## Шпаргалка

- Знімок повертає стан, не розкриваючи нутрощів.
- З незмінними даними він безкоштовний.
- Обмежуйте кількість: історія без межі — витік пам'яті.
- Зі змінним станом копія глибока; на диск — із версією.
- Зовнішнього світу знімок не поверне: лист уже надіслано.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому хранитель не повинен читати знімок?

**2.** Які три речі знімок гри не поверне?

**3.** Коміт у Git — знімок чи дія?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const state = { list: [1] };
const history = [];
history.push({ ...state });
state.list.push(2);
history.push({ ...state });
console.log(history.map((s) => s.list.length));
```

**5.** Чому `JSON.parse(JSON.stringify(s))` — поганий знімок?

**6.** Документ на 10 МБ, автозбереження щосекунди. Як не зберігати 10 МБ щоразу?

### Рівень 3. Написати

**7.** Історія з межею та стрибком на будь-який крок.

**8.** Чернетка форми: зберегти, відновити, викинути застарілу.

### Відповіді

1. Інакше він залежить від нутрощів, і їх не можна буде змінити.

2. Надіслані повідомлення, витрачені гроші, стан інших гравців — усе поза об'єктом.

3. Знімок усього дерева; різницю `git diff` обчислює.

4. `[ 2, 2 ]` — обидва знімки тримають той самий масив.

5. Губить `undefined`, `Map`, `Set`, `BigInt` кидає виняток, дати стають рядками. `structuredClone` усе це вміє, крім функцій і прототипів.

6. Різниці або дії між рідкими повними знімками, і зберігати лише після змін із паузою.

7. Один з розв'язків:

   ```js
   const createHistory = (initial, limit = 3) => {
     let states = [initial];
     let i = 0;
     return {
       push(s) {
         states = [...states.slice(0, i + 1), s].slice(-limit);
         i = states.length - 1;
       },
       go(delta) {
         i = Math.min(states.length - 1, Math.max(0, i + delta));
         return states[i];
       },
       get size() { return states.length; },
     };
   };
   const h = createHistory("a");
   ["b", "c", "d"].forEach(h.push);
   console.log(h.size, h.go(-1), h.go(-10), h.go(1));
   h.push("x");
   console.log(h.go(-1), h.go(5), h.size);
   ```

   ```text
   3 c b c
   c x 3
   ```

8. Один з розв'язків:

   ```js
   const createDraft = (storage, key, { maxAge, now = Date.now }) => ({
     save: (data) => storage.set(key, JSON.stringify({ at: now(), data })),
     load() {
       const raw = storage.get(key);
       if (!raw) return null;
       const { at, data } = JSON.parse(raw);
       if (now() - at <= maxAge) return data;
       storage.delete(key);
       return null;
     },
   });
   let time = 0;
   const draft = createDraft(new Map(), "post", { maxAge: 100, now: () => time });
   draft.save({ title: "Tea" });
   time = 50;
   console.log(draft.load());
   time = 200;
   console.log(draft.load());
   ```

   ```text
   { title: 'Tea' }
   null
   ```
