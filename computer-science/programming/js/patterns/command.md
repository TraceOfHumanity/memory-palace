# Command — патерн «дія як об'єкт»

Звичайний виклик функції трапляється й зникає. Не можна спитати: «а що це щойно було?», не можна покласти його в кишеню, відкласти до завтра чи прокрутити назад. Редактор зі скасуванням, черга листів, макроси, журнал дій адміністратора потребують саме цього. Command перетворює виклик на **річ**.

Пов'язані нотатки: [memento](memento.md), [mediator](mediator.md) (шина команд), [[06 Ефекти як дані]], [[07 Функціональний стиль у проєкті]] (команди й події), [chain of responsibility](chain-of-responsibility.md), [[Патерни — зміст]].

---

## 1. Що таке Command

Command — поведінковий патерн: виклик перетворюють на **значення**, що описує, яку дію виконати і з чим. Значення можна покласти в чергу, записати в журнал, скасувати, повторити, надіслати на інший комп'ютер.

Виклик `text.insert(5, "abc")` склеює чотири рішення: **що** зробити, **з чим**, **коли** й **хто** це запускає. Патерн їх розклеює. Створення команди вирішує перші два, а «коли» й «хто» лишаються тому, в кого вона опинилася: кнопці, черзі, планувальникові, історії.

## 2. Проблема: виклик не залишає сліду

`text.insert(5, "abc")` спрацював — і зник. Щоб скасувати, треба знати, **що** було зроблено й **що** було до того. Щоб кнопка, меню й `Ctrl+B` робили одне й те саме, код дії доводиться дублювати в трьох обробниках.

## 3. Класична форма: `execute` і `undo`

```js
class InsertText {
  constructor(doc, at, text) {
    Object.assign(this, { doc, at, text });
  }
  execute() {
    this.doc.text = this.doc.text.slice(0, this.at) + this.text + this.doc.text.slice(this.at);
  }
  undo() {
    this.doc.text =
      this.doc.text.slice(0, this.at) + this.doc.text.slice(this.at + this.text.length);
  }
}
class DeleteText {
  constructor(doc, at, length) {
    Object.assign(this, { doc, at, length });
  }
  execute() {
    this.removed = this.doc.text.slice(this.at, this.at + this.length);
    this.doc.text = this.doc.text.slice(0, this.at) + this.doc.text.slice(this.at + this.length);
  }
  undo() {
    this.doc.text = this.doc.text.slice(0, this.at) + this.removed + this.doc.text.slice(this.at);
  }
}
class History {
  #done = [];
  #undone = [];
  run(command) {
    command.execute();
    this.#done.push(command);
    this.#undone.length = 0;
  }
  undo() {
    this.#move(this.#done, this.#undone, "undo");
  }
  redo() {
    this.#move(this.#undone, this.#done, "execute");
  }
  #move(from, to, method) {
    const command = from.pop();
    if (!command) return;
    command[method]();
    to.push(command);
  }
}
const doc = { text: "Hello" };
const history = new History();
history.run(new InsertText(doc, 5, ", world"));
history.run(new DeleteText(doc, 0, 1));
console.log(doc.text);
history.undo();
console.log(doc.text);
history.undo();
history.redo();
console.log(doc.text);
```

```text
ello, world
Hello, world
Hello, world
```

Ролі: **команда**, **отримувач** (`doc`), **той, хто запускає** (`History`). Історія не знає, що саме роблять команди.

Два правила скасування:

- команда запам'ятовує **потрібне для повернення** під час виконання (`removed`);
- нова дія після `undo` стирає гілку `redo`.

Чому `InsertText` не зберігає весь текст, а лише місце й рядок? Бо скасування тут — **обернена дія**, і вона дешева. Але обернена дія існує не завжди: після `toUpperCase` з `HELLO` не дізнатися, чи було `Hello`, чи `hello`. Тоді команда запам'ятовує попереднє значення (як `removed`) або просить [знімок](memento.md).

Є й тонша умова. `undo` правильний лише тоді, коли документ **точно такий**, яким його лишив `execute`. Якщо між ними текст змінив хтось повз історію, місце `at` указує вже не туди:

```js
class Insert {
  constructor(doc, at, text) {
    Object.assign(this, { doc, at, text });
  }
  execute() {
    this.doc.text = this.doc.text.slice(0, this.at) + this.text + this.doc.text.slice(this.at);
  }
  undo() {
    this.doc.text =
      this.doc.text.slice(0, this.at) + this.doc.text.slice(this.at + this.text.length);
  }
}
const doc = { text: "world" };
const hello = new Insert(doc, 0, "hello ");
hello.execute();
doc.text = `>> ${doc.text}`;
hello.undo();
console.log(JSON.stringify(doc.text));
```

```text
"lo world"
```

Мало бути `">> world"`. Звідси правило: **усі** зміни йдуть командами. Одна зміна повз історію псує скасування решти.

## 4. Форма JavaScript: замикання або дані

**Замикання** — коли команда живе в пам'яті:

```js
const setValue = (target, key, value) => {
  const had = Object.hasOwn(target, key);
  const before = target[key];
  return {
    execute: () => { target[key] = value; },
    undo: () => { if (had) target[key] = before; else delete target[key]; },
  };
};
const settings = { theme: "light" };
const commands = [setValue(settings, "theme", "dark"), setValue(settings, "font", 14)];
commands.forEach((c) => c.execute());
console.log(settings);
commands.toReversed().forEach((c) => c.undo());
console.log(settings);
```

```text
{ theme: 'dark', font: 14 }
{ theme: 'light' }
```

**Дані** — коли команду треба зберегти чи передати. Функцію в JSON не покладеш, а об'єкт — так:

```js
const handlers = {
  resize: ({ id, width }) => `image ${id} → ${width}px`,
  email: ({ to }) => `mail to ${to}`,
};
const execute = ({ type, ...data }) => {
  if (!Object.hasOwn(handlers, type)) throw new Error(`unknown command ${type}`);
  return handlers[type](data);
};
const queue = JSON.stringify([{ type: "resize", id: 7, width: 300 }, { type: "email", to: "a@example.com" }]);
console.log(JSON.parse(queue).map(execute));
```

```text
[ 'image 7 → 300px', 'mail to a@example.com' ]
```

| | Замикання | Дані |
|---|---|---|
| Написати | коротше | потрібен обробник |
| Зберегти, надіслати | ні | так |
| Показати в журналі | назва | усе |
| Після оновлення коду | — | подбати про старі форми |

## 5. Черга завдань

Команда-дані — основа будь-якої черги (BullMQ, RabbitMQ, таблиця в базі). Мережа ненадійна, тож та сама команда може прийти **двічі**. Рятує ключ:

```js
const done = new Map();
let charged = 0;
const once = (handler) => (command) => {
  if (done.has(command.id)) return done.get(command.id);
  const result = handler(command);
  done.set(command.id, result);
  return result;
};
const charge = once(({ sum }) => { charged += sum; return { receipt: `r-${charged}` }; });
const command = { id: "c-1", type: "charge", sum: 100 };
console.log(charge(command), charge(command), charged);
```

```text
{ receipt: 'r-100' } { receipt: 'r-100' } 100
```

У справжній системі `done` лежить у базі, і запис робиться тією самою транзакцією, що й дія.

## 6. Історія, зручна людині

Справжній редактор додає до двох стосів ще три речі.

**Злиття.** Набране слово — п'ять команд, а скасовують його одним натисканням. Сусідні вставлення зливають, якщо вони поспіль і майже одночасні.

**Групування.** «Замінити все» — сто змін і один крок історії. Це макрос (далі).

**Позначка збереженого.** Зірочка біля назви файла зникає не коли історія порожня, а коли поточне місце збігається з місцем останнього збереження. І якщо після скасування зробили нову дію, збережений стан може стати **недосяжним**.

```js
class History {
  #steps = [];
  #at = 0;
  #saved = 0;
  constructor(limit = 100) { this.limit = limit; }
  run(command) {
    command.execute();
    if (this.#saved > this.#at) this.#saved = -1;
    this.#steps.length = this.#at;
    const merged = this.#saved !== this.#at && this.#steps.at(-1)?.merge?.(command);
    if (merged) this.#steps[this.#at - 1] = merged;
    else this.#steps.push(command);
    if (this.#steps.length > this.limit) {
      this.#steps.shift();
      this.#saved--;
    }
    this.#at = this.#steps.length;
  }
  undo() { if (this.#at > 0) this.#steps[--this.#at].undo(); }
  redo() { if (this.#at < this.#steps.length) this.#steps[this.#at++].execute(); }
  save() { this.#saved = this.#at; }
  get dirty() { return this.#saved !== this.#at; }
  get size() { return this.#steps.length; }
}
const type = (doc, text) => ({
  text,
  execute() { doc.text += text; },
  undo() { doc.text = doc.text.slice(0, -text.length); },
  merge: (next) => (next.text && !text.endsWith(" ") ? type(doc, text + next.text) : null),
});
const doc = { text: "" };
const history = new History();
for (const c of "big cat") history.run(type(doc, c));
console.log(history.size, history.dirty);
history.save();
history.undo();
console.log(JSON.stringify(doc.text), history.dirty);
history.redo();
console.log(JSON.stringify(doc.text), history.dirty);
history.undo();
history.run(type(doc, "dog"));
console.log(JSON.stringify(doc.text), history.dirty);
```

```text
2 true
"big " true
"big cat" false
"big dog" true
```

Сім натискань стали двома кроками: пробіл закрив перше слово. Після скасування й `dog` позначка лишається назавжди, доки не збережуть знову: до `big cat` дороги вже немає. Умова `#saved !== #at` перед злиттям теж не випадкова: злити нову літеру зі **збереженим** кроком означало б утратити місце збереження.

## 7. Скасування, коли працюють кілька людей

Ви набрали слово, колега — речення, ви натискаєте `Ctrl+Z`. Скасувати останню зміну документа означало б стерти чуже речення. Тому спільні редактори мають **історію на кожного**: скасовують *вашу* останню дію, хоча після неї були інші.

Простий `undo` тут ламається через умову з попереднього розділу: документ уже не той. Вставлення на місці 5 після чужих десяти літер на початку лежить на місці 15. Команду треба **перерахувати** відносно всього, що сталося після неї (це зветься operational transformation) або називати не місця, а сталі позначки літер (CRDT, див. [[15 CRDT]]). Якщо ви проєктуєте спільне редагування, вирішуйте це з першого дня: дописати потім не вийде.

## 8. Макрос

Кілька команд — теж команда. Якщо одна впала, попередні скасовують у зворотному порядку:

```js
const macro = (...commands) => ({
  execute() {
    const done = [];
    try {
      for (const c of commands) {
        c.execute();
        done.push(c);
      }
    } catch (e) {
      done.reverse().forEach((c) => c.undo());
      throw e;
    }
  },
  undo: () => commands.toReversed().forEach((c) => c.undo()),
});
const log = [];
const step = (name, fails) => ({
  execute() {
    if (fails) throw new Error(`${name} failed`);
    log.push(`+${name}`);
  },
  undo: () => log.push(`-${name}`),
});
try {
  macro(step("hotel"), step("flight"), step("car", true)).execute();
} catch (e) {
  console.log(e.message, log);
}
```

```text
car failed [ '+hotel', '+flight', '-flight', '-hotel' ]
```

Для сервісів це **сага**: бронювання, яке не можна відкотити транзакцією, скасовують окремою дією.

Що робити, коли впаде саме **скасування**? Обірвати решту не можна: тоді частина кроків лишиться зробленою. Збирають помилки всіх скасувань, доходять до кінця й повідомляють разом (`AggregateError`). У довгих процесах невдале скасування ще й повторюють, тому кожне має бути безпечним для повторення.

## 9. Чого не скасувати

Надісланий лист, списані гроші, відкриту в іншого вкладку. Там «скасувати» — це нова дія (повернення коштів) або **затримка**: Gmail не скасовує лист, а чекає кілька секунд перед відправленням.

## 10. Команда й запит, команда й подія

Слово «команда» вживають ще у двох близьких значеннях, і їх варто не плутати.

**Команда і запит (CQS).** Правило Бертрана Меєра: метод або **змінює** щось, або **відповідає** на питання, але не те й те. Тоді питати можна скільки завгодно, без страху щось зрушити. `stack.pop()` це правило порушує — і тому його не можна покликати «просто подивитися».

**Команда і подія.** Команда — прохання: `PlaceOrder`. Її виконує один, і може **відмовити**. Подія — факт: `OrderPlaced`. Слухачів скільки завгодно, і відмовитися від минулого вже не можна.

| | Команда | Подія |
|---|---|---|
| Граматика | зробіть | сталося |
| Отримувачів | один | нуль і більше |
| Можна відхилити | так | ні |
| Хто знає кого | надсилач — про дію | ніхто ні про кого |

## Ключовий приклад: малюнок із фігур і `Ctrl+Z`

Фігури додають, рухають, видаляють. Потрібне скасування й повтор.

**Спосіб 1. Знімок усього після кожної дії.**

```js
let shapes = [];
const past = [];
const change = (f) => { past.push(shapes); shapes = f(shapes); };
const undo = () => { shapes = past.pop() ?? shapes; };
change((s) => [...s, { id: 1, x: 0 }]);
change((s) => s.map((f) => (f.id === 1 ? { ...f, x: 50 } : f)));
undo();
console.log(shapes);
```

```text
[ { id: 1, x: 0 } ]
```

Шість рядків, і кожна нова дія скасовується даром. Але історія не знає, **що** сталося: меню не напише «Скасувати переміщення».

**Спосіб 2. Команда з `undo`.**

```js
const shapes = new Map();
const add = (shape) => ({
  label: "add",
  execute: () => shapes.set(shape.id, shape),
  undo: () => shapes.delete(shape.id),
});
const move = (id, dx) => ({
  label: "move",
  execute: () => {
    shapes.get(id).x += dx;
  },
  undo: () => {
    shapes.get(id).x -= dx;
  },
});
const done = [];
const run = (c) => {
  c.execute();
  done.push(c);
};
run(add({ id: 1, x: 0 }));
run(move(1, 50));
console.log(`Undo ${done.at(-1).label}`);
done.pop().undo();
console.log([...shapes.values()]);
```

```text
Undo move
[ { id: 1, x: 0 } ]
```

Є назви, мало пам'яті. Ціна — написати й перевірити `undo` для кожної дії.

**Спосіб 3. Команда-дані й обернена до неї.**

```js
const apply = (shapes, c) => {
  switch (c.type) {
    case "add":
      return [[...shapes, c.shape], { type: "remove", id: c.shape.id }];
    case "remove":
      return [
        shapes.filter((s) => s.id !== c.id),
        { type: "add", shape: shapes.find((s) => s.id === c.id) },
      ];
    case "move":
      return [
        shapes.map((s) => (s.id === c.id ? { ...s, x: s.x + c.dx } : s)),
        { type: "move", id: c.id, dx: -c.dx },
      ];
    default:
      throw new Error(`unknown ${c.type}`);
  }
};
let shapes = [];
const inverse = [];
for (const c of [
  { type: "add", shape: { id: 1, x: 0 } },
  { type: "move", id: 1, dx: 50 },
  { type: "remove", id: 1 },
]) {
  const [next, back] = apply(shapes, c);
  shapes = next;
  inverse.push(back);
}
console.log(shapes, inverse.at(-1));
[shapes] = apply(shapes, inverse.pop());
console.log(shapes);
```

```text
[] { type: 'add', shape: { id: 1, x: 50 } }
[ { id: 1, x: 50 } ]
```

`apply` повертає новий стан і **обернену команду**. Обидві — звичайні дані: їх можна зберегти, надіслати колезі, показати в журналі. Скасування — та сама `apply`.

**Урок:** спитайте, що з дією робитимуть потім. Лише скасувати — досить знімків. Назвати й заощадити пам'ять — команди-функції. Зберегти або переслати — команди-дані.

## Кілька способів зрозуміти

- **Замовлення в кафе.** Офіціант не готує, він записує. Папірець можна поставити в чергу, виправити, викинути.
- **Іменник замість дієслова.** «Вставити» стало «вставлення»: про нього можна говорити.
- **Відкладений виклик.** Функція з уже даними аргументами, яку ще не покликали: `() => f(a, b)`.
- **Рух у просторі станів.** Команда — стрілка між станами, `undo` — стрілка назад; історія — пройдений шлях.

## Передбачте

**1.** Черга доставила `{ type: "addBonus", userId: 1, amount: 50 }` двічі. А `{ type: "setBonus", userId: 1, amount: 50 }`?

*Міркування:* перша нарахує 100, друга — 50. Команда «стало» безпечна для повторення, «додай» — ні. Якщо можна, формулюйте через кінцевий стан; якщо ні — додавайте ключ.

**2.** У команду поклали посилання на об'єкт: `move(shape, 50)`. Фігуру видалили, потім скасували видалення, створивши копію. Чи спрацює скасування попереднього `move`?

*Міркування:* ні, воно посуне **старий** об'єкт, якого вже немає в малюнку. Команди мають пам'ятати `id`, а не посилання.

**3.** Ліміт історії — 100 кроків, кожен пам'ятає видалений абзац. Чого може забракнути?

*Міркування:* пам'яті, якщо «абзаци» по 50 МБ. Межу ставлять і за розміром, а не лише за кількістю.

## Типові помилки

- **Зміна повз історію** — скасування псує дані.
- **`execute` двічі запам'ятовує «до».** При повторі (`redo`) старе значення перезаписують уже новим. Запам'ятовуйте попереднє при **кожному** виконанні безпосередньо перед зміною або лише один раз — і перевірте `undo → redo → undo`.
- **Команда з логікою.** У ній має бути «що зробити», а правила — у предметній частині.
- **Функція в даних.** `JSON.stringify` мовчки викине її з команди.
- **Команда на кожен дріб'язок.** Якщо дію не зберігають, не передають і не скасовують, викличте функцію.
- **Таємниці в журналі.** Команда `changePassword` із самим паролем, записана «для історії», — витік.

## Шпаргалка

- Дія стає значенням: чергу, журнал, скасування отримуєте майже даром.
- `undo` потребує пам'яті про стан **до**.
- У пам'яті — замикання; через мережу чи диск — дані й таблиця обробників.
- Команда може прийти двічі: ключ і запис про виконане.
- Не робіть команду з кожного виклику: потрібна, коли її зберігають, передають або скасовують.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому нова дія після `undo` очищає `redo`?

**2.** Команда чи подія: `SendInvoice`, `InvoiceSent`?

**3.** Чому макрос скасовують у зворотному порядку?

### Рівень 2. Розібратися

**4.** Що не так зі скасуванням?

```js
const toggle = (o) => ({ execute: () => { o.on = !o.on; }, undo: () => { o.on = false; } });
const o = { on: true };
const c = toggle(o);
c.execute();
c.undo();
console.log(o.on);
```

**5.** Користувач набрав слово з п'яти літер, а `Ctrl+Z` стирає по одній. Як зробити зручніше?

**6.** Черга містить команди старої версії: `{ type: "email", to }`, а код чекає `recipients`. Що робити?

### Рівень 3. Написати

**7.** Злиття сусідніх вставлень в історії.

**8.** Реєстр команд для меню, клавіш і пошуку в одному місці.

**9.** Черга, що повторює невдалі команди й відкладає безнадійні.

### Відповіді

1. Скасовані команди розраховані на стан, якого вже немає: позиції в тексті зсунулися.

2. Команда — прохання, його можна відхилити; подія — факт.

3. Пізніші команди спираються на результат раніших.

4. `false` — `undo` вгадує старе значення замість запам'ятати. Для перемикача скасування — той самий `execute`.

5. Зливати сусідні вставлення в одну команду, якщо вони поруч і паузи між ними малі.

6. Обробник має розуміти обидві форми, доки старі не вичерпаються, або версія в команді й перетворення на вході.

7. Один з розв'язків:

   ```js
   const createHistory = () => {
     const done = [];
     return {
       push(c) {
         const last = done.at(-1);
         if (last && last.at + last.text.length === c.at && c.time - last.time < 500) {
           done[done.length - 1] = { at: last.at, text: last.text + c.text, time: c.time };
         } else done.push(c);
       },
       get list() { return done.map((c) => c.text); },
     };
   };
   const h = createHistory();
   [..."tea"].forEach((text, i) => h.push({ at: i, text, time: i * 100 }));
   h.push({ at: 3, text: "!", time: 5000 });
   console.log(h.list);
   ```

   ```text
   [ 'tea', '!' ]
   ```

8. Один з розв'язків:

   ```js
   const commands = new Map([
     [
       "bold",
       {
         title: "Bold",
         keys: "Ctrl+B",
         when: (c) => c.selection > 0,
         run: (c) => `<b>${c.selection}</b>`,
       },
     ],
     ["save", { title: "Save file", keys: "Ctrl+S", when: () => true, run: () => "saved" }],
   ]);
   const run = (id, ctx) => {
     const c = commands.get(id);
     return c?.when(ctx) ? c.run(ctx) : null;
   };
   const byKeys = (keys, ctx) => run([...commands].find(([, c]) => c.keys === keys)?.[0], ctx);
   const palette = (query, ctx) =>
     [...commands.values()]
       .filter((c) => c.when(ctx) && c.title.toLowerCase().includes(query))
       .map((c) => `${c.title} (${c.keys})`);
   console.log(
     byKeys("Ctrl+B", { selection: 3 }),
     byKeys("Ctrl+B", { selection: 0 }),
     palette("s", { selection: 0 }),
   );
   ```

   ```text
   <b>3</b> null [ 'Save file (Ctrl+S)' ]
   ```
   Так побудована палітра команд у VS Code.

9. Один з розв'язків:

   ```js
   const drain = async (queue, handle, limit = 3) => {
     const dead = [];
     while (queue.length) {
       const c = queue.shift();
       try {
         await handle(c);
       } catch (e) {
         const attempts = (c.attempts ?? 0) + 1;
         if (attempts < limit) queue.push({ ...c, attempts });
         else dead.push({ id: c.id, error: e.message });
       }
     }
     return dead;
   };
   const seen = [];
   const handle = async (c) => {
     seen.push(c.id);
     if (c.id === "bad") throw new Error("invalid");
     if (c.id === "flaky" && !c.attempts) throw new Error("503");
   };
   console.log(await drain([{ id: "ok" }, { id: "flaky" }, { id: "bad" }], handle), seen);
   ```

   ```text
   [ { id: 'bad', error: 'invalid' } ] [ 'ok', 'flaky', 'bad', 'flaky', 'bad', 'bad' ]
   ```
