# Command — патерн «дія як об'єкт»

## 1. Що таке Command

Command — поведінковий патерн: виклик перетворюють на **значення**, що описує, яку дію виконати і з чим. Значення можна покласти в чергу, записати в журнал, скасувати, повторити, надіслати на інший комп'ютер.

Коли корисно: скасування й повтор в редакторі; черга завдань; макроси; гарячі клавіші та меню, що роблять те саме; журнал «хто що зробив».

Пов'язані нотатки: [memento](memento.md), [[06 Ефекти як дані]], [[07 Функціональний стиль у проєкті]] (команди й події), [chain of responsibility](chain-of-responsibility.md), [[Патерни — зміст]].

## 2. Проблема: виклик не залишає сліду

`text.insert(5, "abc")` спрацював — і зник. Щоб скасувати, треба знати, **що** було зроблено й **що** було до того. Щоб кнопка, меню й `Ctrl+B` робили одне й те саме, код дії доводиться дублювати в трьох обробниках.

## 3. Класична форма: `execute` і `undo`

```js
class InsertText {
  constructor(doc, at, text) { Object.assign(this, { doc, at, text }); }
  execute() { this.doc.text = this.doc.text.slice(0, this.at) + this.text + this.doc.text.slice(this.at); }
  undo() { this.doc.text = this.doc.text.slice(0, this.at) + this.doc.text.slice(this.at + this.text.length); }
}
class DeleteText {
  constructor(doc, at, length) { Object.assign(this, { doc, at, length }); }
  execute() {
    this.removed = this.doc.text.slice(this.at, this.at + this.length);
    this.doc.text = this.doc.text.slice(0, this.at) + this.doc.text.slice(this.at + this.length);
  }
  undo() { this.doc.text = this.doc.text.slice(0, this.at) + this.removed + this.doc.text.slice(this.at); }
}
class History {
  #done = [];
  #undone = [];
  run(command) {
    command.execute();
    this.#done.push(command);
    this.#undone.length = 0;
  }
  undo() { this.#move(this.#done, this.#undone, "undo"); }
  redo() { this.#move(this.#undone, this.#done, "execute"); }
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

## 6. Макрос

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
const step = (name, fails) => ({ execute() { if (fails) throw new Error(`${name} failed`); log.push(`+${name}`); }, undo: () => log.push(`-${name}`) });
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

## 7. Чого не скасувати

Надісланий лист, списані гроші, відкриту в іншого вкладку. Там «скасувати» — це нова дія (повернення коштів) або **затримка**: Gmail не скасовує лист, а чекає кілька секунд перед відправленням.

## Підсумок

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
     ["bold", { title: "Bold", keys: "Ctrl+B", when: (c) => c.selection > 0, run: (c) => `<b>${c.selection}</b>` }],
     ["save", { title: "Save file", keys: "Ctrl+S", when: () => true, run: () => "saved" }],
   ]);
   const run = (id, ctx) => {
     const c = commands.get(id);
     return c?.when(ctx) ? c.run(ctx) : null;
   };
   const byKeys = (keys, ctx) => run([...commands].find(([, c]) => c.keys === keys)?.[0], ctx);
   const palette = (query, ctx) => [...commands.values()].filter((c) => c.when(ctx) && c.title.toLowerCase().includes(query)).map((c) => `${c.title} (${c.keys})`);
   console.log(byKeys("Ctrl+B", { selection: 3 }), byKeys("Ctrl+B", { selection: 0 }), palette("s", { selection: 0 }));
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
