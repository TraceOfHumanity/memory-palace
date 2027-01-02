# Observer — патерн «скажіть мені, коли зміниться»

Покупець зареєструвався. Треба надіслати лист, додати в розсилку, оновити лічильник, нарахувати бонус. Чи повинна функція реєстрації знати про бонуси? Якщо так, вона знатиме про все на світі: кожен відділ допише в неї свій рядок. Observer міняє напрям: не реєстрація кличе бонуси, а бонуси **просять повідомити** їх про реєстрацію.

Пов'язані нотатки: [mediator](mediator.md), [command](command.md), [proxy](proxy.md), [[02 EventEmitter]], [[04 Події]], [[callbacks]], [[19 Журнал подій і черги]], [[Патерни — зміст]].

---

## 1. Що таке Observer

Observer — поведінковий патерн: **видавець** тримає список **підписників** і повідомляє їх про зміни, не знаючи, хто вони.

Подивімося, хто від кого залежить. Без патерну реєстрація імпортує пошту, аналітику, бонуси. З патерном — вони імпортують її подію. Стрілку залежності **перевернуто**, хоча виклик іде туди ж, куди йшов. Тому стара, стабільна частина (реєстрація) не змінюється, коли з'являється нова, мінлива.

```js
const emailService = { send: (u) => console.log(`email for ${u}`) };
const analytics = { track: (u) => console.log(`analytics: ${u}`) };

function registerUserBad(name) {

  emailService.send(name);
  analytics.track(name);

}
registerUserBad("Olya");
```

```text
email for Olya
analytics: Olya
```

Є два боки, і користь має бути для обох. Підписник хоче знати про подію. Видавець **не хоче** знати про підписника. Якщо видавцеві важливо, що саме станеться (гроші мусять бути списані до відправлення), це вже не подія, а виклик.

## 2. Найменша реалізація

```js
class Subject {
  #observers = new Set();

  subscribe(observer) {
    this.#observers.add(observer);

    return () => this.unsubscribe(observer);
  }

  unsubscribe(observer) {
    this.#observers.delete(observer);
  }

  notify(data) {
    for (const observer of this.#observers) observer(data);
  }
}

const userRegistered = new Subject();

const unsubscribeEmail = userRegistered.subscribe((u) => console.log(`email for ${u}`));
userRegistered.subscribe((u) => console.log(`analytics: ${u}`));

userRegistered.notify("Olya");

unsubscribeEmail();
userRegistered.notify("Ivan");
```

```text
email for Olya
analytics: Olya
analytics: Ivan
```

Реалізація коротка, але в ній три рішення.

**`Set`, а не масив.** Двічі підписана функція спрацює раз, і відписка швидка. (`EventEmitter` вирішив інакше: там двічі — це двічі.)

**`subscribe` повертає відписку.** Не треба зберігати саму функцію й пам'ятати, де що. Стрілку, написану на місці, інакше не відписати взагалі.

**Дані передаються в `notify`.** Це «штовхання». Альтернатива — «тягнення»: сказати лише «змінилося», а хто хоче, спитає. Вони мають різний характер:

| | Штовхати дані | Сказати «змінилося» |
|---|---|---|
| Видавець вирішує | що цікаво підписникам | нічого |
| Кілька змін поспіль | кожну окремо | можна злити в одну |
| Застаріле | можливе: дані вже не ті | ні: читають поточне |
| Приклад | `order.paid` | сховища інтерфейсу, сигнали |

## 3. Що може піти не так під час розсилання

Розсилання — звичайний цикл, у якому працює **чужий код**. Він може підписати ще когось, відписатися, кинути помилку або викликати те саме сповіщення знову.

```js
const tricky = new Subject();
tricky.subscribe(() => {
  console.log("A");
  tricky.subscribe(() => console.log("B (added during dispatch)"));
});
tricky.notify();
```

```text
A
B (added during dispatch)
```

Новий підписник отримав подію, яка сталася **до** нього, бо цикл по `Set` бачить додане на ходу. Якби він підписував ще одного, цикл міг би не скінчитися.

```js
const fragile = new Subject();
fragile.subscribe(() => {
  throw new Error("subscriber failure");
});
fragile.subscribe(() => console.log("second subscriber"));
try {
  fragile.notify();
} catch (err) {
  console.log("dispatch interrupted:", err.message);
}
```

```text
dispatch interrupted: subscriber failure
```

Помилка одного позбавила події решту. А ще вона вилетіла в `notify`, тобто у **видавця**, який ні в чому не винен: реєстрація «впала», бо зламалася аналітика. Надійніше розсилання враховує обидві:

```js
const createEvent = (onError = (e) => queueMicrotask(() => { throw e; })) => {
  const listeners = new Set();
  return {
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    emit(data) {
      for (const f of [...listeners]) {
        if (!listeners.has(f)) continue;
        try {
          f(data);
        } catch (e) {
          onError(e);
        }
      }
    },
  };
};
const problems = [];
const event = createEvent((e) => problems.push(e.message));
const log = [];
event.subscribe(() => { log.push("first"); stopThird(); });
event.subscribe(() => { throw new Error("broken"); });
const stopThird = event.subscribe(() => log.push("third"));
event.subscribe(() => { log.push("fourth"); event.subscribe(() => log.push("late")); });
event.emit();
console.log(log, problems);
```

```text
[ 'first', 'fourth' ] [ 'broken' ]
```

Копія списку відповідає на «додали під час», перевірка `has` — на «відписали під час»: той, кого відписали, не має отримати нічого, навіть якщо він був у черзі. Запасний `onError` не ковтає помилку, а кидає її окремо, як це робить браузер зі слухачами подій.

Є й третій варіант — **ланцюгова реакція**: підписник на зміну сам змінює те, за чим стежать. У найкращому разі зайва робота, у найгіршому — нескінченність. Ліки: сповіщати лише, коли значення **справді** інше, і не міняти джерело з підписника.

## 4. Сховище стану

```js
class Store {
  #state;
  #listeners = new Set();

  constructor(initial) {
    this.#state = initial;
  }

  getState() {
    return this.#state;
  }

  setState(patch) {
    const prev = this.#state;
    this.#state = { ...prev, ...patch };
    for (const listener of this.#listeners) listener(this.#state, prev);
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

const store = new Store({ count: 0 });
const stop = store.subscribe((next, prev) => console.log(`count: ${prev.count} → ${next.count}`));
store.setState({ count: 1 });
store.setState({ count: 2 });
stop();
store.setState({ count: 3 });
console.log(store.getState());
```

```text
count: 0 → 1
count: 1 → 2
{ count: 3 }
```

Так улаштовані Redux, Zustand, `useSyncExternalStore`. Стан замінюють цілком, тому підписник порівнює посиланням, чи змінилося **його**.

Перший недолік: кожен отримує **кожну** зміну. Лічильник у шапці перемальовується, коли змінили адресу. Тому підписуються на частину:

```js
const createStore = (initial) => {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      [...listeners].forEach((f) => f());
    },
    watch(select, f, same = Object.is) {
      let last = select(state);
      const check = () => {
        const next = select(state);
        if (same(next, last)) return;
        const before = last;
        last = next;
        f(next, before);
      };
      listeners.add(check);
      return () => listeners.delete(check);
    },
  };
};
const store = createStore({ items: ["tea"], address: "" });
let fresh = 0;
store.watch(
  (s) => s.items.length,
  (n, was) => console.log(`badge ${was} → ${n}`),
);
store.watch(
  (s) => s.items.filter((i) => i !== "gift"),
  () => fresh++,
);
store.set({ address: "Kyiv" });
store.set({ items: ["tea", "cup"] });
console.log("the filtering selector fired:", fresh);
```

```text
badge 1 → 2
the filtering selector fired: 2
```

Другий спостерігач спрацював і на зміну адреси: `filter` щоразу повертає новий масив. Це найвідоміша пастка таких сховищ; допомагає порівняння вмісту (`same`) або вибір, що повертає наявне.

## 5. Ромб і проміжні стани

Складніша хвороба — коли одне обчислене залежить від двох інших, а ті від спільного джерела:

```js
const value = (v) => {
  const subs = new Set();
  return {
    get: () => v,
    set(n) {
      if (n === v) return;
      v = n;
      subs.forEach((f) => f());
    },
    sub: (f) => subs.add(f),
  };
};
const derived = (sources, f) => {
  const out = value(f());
  sources.forEach((s) => s.sub(() => out.set(f())));
  return out;
};
const price = value(100);
const discounted = derived([price], () => price.get() * 0.9);
const tax = derived([price], () => price.get() * 0.2);
const total = derived([discounted, tax], () => discounted.get() + tax.get());
const seen = [total.get()];
total.sub(() => seen.push(total.get()));
price.set(200);
console.log(seen);
```

```text
[ 110, 200, 220 ]
```

Було 110, має стати 220. Але підписники побачили ще й 200: нова ціна зі знижкою плюс **старий** податок. Такої суми ніколи не існувало. Якби від неї залежало списання, списали б двічі, і перший раз неправильно. Це зветься **глюком** (glitch), і він неминучий, коли сповіщення миттєве й іде в довільному порядку.

Вихід — дві фази. Спершу лише **позначити** залежних застарілими, нічого не рахуючи. Потім рахувати, коли прочитають:

```js
let reader = null;
let queue = null;
const flush = () => {
  const jobs = queue;
  queue = null;
  jobs.forEach((run) => run());
};
const batch = (f) => {
  const outer = queue;
  queue ??= new Set();
  f();
  if (!outer) flush();
};
const signal = (v) => {
  const subs = new Set();
  return {
    get() {
      if (reader) subs.add(reader);
      return v;
    },
    set(n) {
      if (Object.is(n, v)) return;
      v = n;
      batch(() => [...subs].forEach((s) => s.stale()));
    },
  };
};
const track = (owner, f) => {
  const before = reader;
  reader = owner;
  try {
    return f();
  } finally {
    reader = before;
  }
};
const computed = (f) => {
  const subs = new Set();
  let dirty = true;
  let v;
  const self = {
    stale() {
      if (dirty) return;
      dirty = true;
      [...subs].forEach((s) => s.stale());
    },
  };
  return {
    get() {
      if (reader) subs.add(reader);
      if (dirty) {
        v = track(self, f);
        dirty = false;
      }
      return v;
    },
  };
};
const effect = (f) => {
  const self = { stale: () => queue.add(run) };
  const run = () => track(self, f);
  run();
};
const price = signal(100);
const tax = computed(() => price.get() * 0.2);
const total = computed(() => price.get() + tax.get());
const seen = [];
effect(() => seen.push(total.get()));
price.set(200);
batch(() => {
  price.set(1);
  price.set(300);
});
console.log(seen);
```

```text
[ 120, 240, 360 ]
```

Це крихітні **сигнали** — те, на чому стоять Vue, Solid і Preact Signals. Тут є дві ідеї понад звичайний Observer. Підписка **автоматична**: хто прочитав під час обчислення, той і залежить. І сповіщення — лише «ти застарів», а значення рахують раз, коли всі позначки поставлено. Справжні бібліотеки ще й відписуються від того, чого при новому обчисленні вже не читали.

## 6. Витік підписок

Видавець тримає посилання на підписника. Отже, поки живе видавець, живе й усе, до чого дотягується функція підписника. Вікно закрили, а воно лишилося в пам'яті — разом зі своїми даними — й далі **працює** на кожну подію.

```js
import { EventEmitter } from "node:events";
process.on("warning", (w) => console.log(w.name, w.type, w.count));
const clock = new EventEmitter();
const openWindow = () => { const rows = new Array(1000).fill("row"); clock.on("tick", () => rows.length); };
for (let i = 0; i < 12; i++) openWindow();
console.log(clock.listenerCount("tick"));
await new Promise((r) => setTimeout(r, 5));
```

```text
12
MaxListenersExceededWarning tick 11
```

Node попереджає після десяти слухачів однієї події саме тому, що частіше це витік, ніж намір.

Чотири звички, що рятують:

- підписка й відписка **поруч** в одному місці (`useEffect` повертає відписку);
- `AbortSignal`: один сигнал — і зникають усі підписки вікна;
- `once` для того, що чекають раз;
- тривалість підписника не довша за видавця — тоді й відписуватися не треба.

```js
const button = new EventTarget();
const view = new AbortController();
let clicks = 0;
button.addEventListener("click", () => clicks++, { signal: view.signal });
button.addEventListener("focus", () => clicks++, { signal: view.signal });
button.dispatchEvent(new Event("click"));
view.abort();
button.dispatchEvent(new Event("click"));
button.dispatchEvent(new Event("focus"));
console.log(clicks);
```

```text
1
```

## 7. Вбудовані видавці

| | Звідки | Особливість |
|---|---|---|
| `EventTarget` | браузер і Node | спливання, скасування, `signal`; помилка слухача не спиняє решту |
| `EventEmitter` | Node | іменовані події, синхронно; `error` без слухача кидає |
| `Observable` (RxJS) | бібліотека | холодний: починає працювати при підписці; оператори |
| асинхронний ітератор | мова | **тягне** споживач, тож є тиск назад |
| `MutationObserver`, `IntersectionObserver` | браузер | сповіщають пачкою |

Усі перелічені, крім передостаннього рядка, **штовхають**: якщо подій більше, ніж підписник устигає, вони накопичаться в нього. Ітератор, навпаки, просить наступне, коли готовий. Для потоків даних це вирішальна різниця: [[04-piping-and-backpressure]].

## 8. Синхронно чи ні

`notify` із прикладів синхронний: `emit` повернеться, коли **всі** підписники скінчать. Це передбачувано (після `emit` реакції вже сталися), але підписник гальмує видавця, а стек викликів росте.

Якщо підписник — `async`, видавець не дізнається про його долю: проміс відкинуто, помилка стане необробленою. Чесних варіантів три: підписник сам ловить свої помилки; видавець збирає проміси й чекає (`Promise.allSettled`), і тоді це вже не зовсім «повідомив і забув»; подію кладуть у чергу.

Третій — єдиний, що переживає падіння програми. Подія в пам'яті зникне разом із процесом. Якщо втратити її не можна (нараховані бонуси), її записують **тією самою транзакцією**, що й сам факт: [[18 Саги, outbox та ідемпотентність]].

## 9. Observer, Pub/Sub, Mediator

```js
class EventBus {
  #topics = new Map();

  on(topic, handler) {
    if (!this.#topics.has(topic)) this.#topics.set(topic, new Set());
    this.#topics.get(topic).add(handler);
    return () => this.#topics.get(topic)?.delete(handler);
  }

  emit(topic, payload) {
    for (const handler of this.#topics.get(topic) ?? []) handler(payload);
  }
}

const bus = new EventBus();
bus.on("user.created", (u) => console.log("welcome email for", u));
bus.on("user.created", (u) => console.log("audit log entry for", u));
bus.emit("user.created", "Olya");

bus.emit("order.paid", 1);
```

```text
welcome email for Olya
audit log entry for Olya
```

В Observer підписуються **на об'єкт**: треба мати на нього посилання. У Pub/Sub — на **назву теми** в посередника: сторони не знають навіть про існування одна одної, і можуть бути на різних комп'ютерах. За це платять: друкарська помилка в назві теми — не помилка, а тиша; хто слухає тему, видно лише пошуком.

Від [mediator](mediator.md) обидва відрізняються тим, **хто вирішує**: тут кожен підписник сам, там — посередник.

## Ключовий приклад: кошик і все, що на нього дивиться

Змінився кошик — мають оновитися лічильник, сума й збережена копія.

**Спосіб 1. Кошик знає всіх.**

```js
const badge = { set: (n) => console.log("badge", n) };
const storage = { save: (items) => console.log("saved", items.length) };
const cart = {
  items: [],
  add(x) {
    this.items.push(x);
    badge.set(this.items.length);
    storage.save(this.items);
  },
};
cart.add("tea");
```

```text
badge 1
saved 1
```

Тест кошика потребує лічильника й сховища. Новий показ — правка кошика.

**Спосіб 2. Підписка на подію.**

```js
const createCart = () => {
  const items = [];
  const listeners = new Set();
  return {
    add(x) { items.push(x); [...listeners].forEach((f) => f([...items])); },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
  };
};
const cart = createCart();
cart.subscribe((items) => console.log("badge", items.length));
const stop = cart.subscribe((items) => console.log("saved", items));
cart.add("tea");
stop();
cart.add("cup");
```

```text
badge 1
saved [ 'tea' ]
badge 2
```

**Спосіб 3. Стан і похідні.**

```js
const createCart = () => {
  let items = [];
  const listeners = new Set();
  let scheduled = false;
  const changed = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      [...listeners].forEach((f) => f());
    });
  };
  return {
    add(x) {
      items = [...items, x];
      changed();
    },
    get: () => items,
    subscribe(f) {
      listeners.add(f);
      f();
      return () => listeners.delete(f);
    },
  };
};
const cart = createCart();
cart.subscribe(() => console.log("badge", cart.get().length));
["tea", "cup", "pot"].forEach((x) => cart.add(x));
await null;
console.log("done");
```

```text
badge 0
badge 3
done
```

Три додавання — одне оновлення. Новий підписник відразу показує поточне, не чекаючи події.

**Урок:** подія каже «**сталося**» — для реакцій, де важлива кожна (лист, бонус). Стан каже «**тепер так**» — для показу, де важливе останнє. Сплутаєте — або намалюєте тричі, або нарахуєте бонус раз замість трьох.

## Кілька способів зрозуміти

- **Передплата газети.** Редакція не знає читачів в обличчя, лише адреси; відмовитися можна будь-коли.
- **Перевернута стрілка.** Виклик іде від видавця, залежність — до нього.
- **Список колбеків.** Один колбек — параметр, багато — Observer.
- **Формула в таблиці.** `=A1+B1` не питає, чи змінилося A1: комірка оновлюється сама.

## Передбачте

**1.** `emitter.on("x", f)` викликали двічі з тією самою `f`. А `target.addEventListener("x", f)` двічі?

*Міркування:* `EventEmitter` покличе двічі, `EventTarget` — раз: там повторна підписка не рахується.

**2.** Підписник отримує об'єкт `user` і робить `user.name = "x"`. Хто ще це побачить?

*Міркування:* усі наступні підписники й сам видавець: об'єкт спільний. Дані події мають бути незмінними або копією.

**3.** Підписалися **після** того, як подія сталася. Чи дізнаються про неї?

*Міркування:* ні: подія минає. Тому «готово» ліпше робити промісом: він пам'ятає результат і віддає його й тим, хто прийшов пізно.

```js
import { EventEmitter } from "node:events";
const [emitter, target] = [new EventEmitter(), new EventTarget()];
let [n, m] = [0, 0];
const f = () => n++;
const g = () => m++;
emitter.on("x", f).on("x", f).emit("x");
target.addEventListener("x", g);
target.addEventListener("x", g);
target.dispatchEvent(new Event("x"));
console.log(n, m);
const ready = Promise.resolve("ready");
await ready;
console.log(await ready);
```

```text
2 1
ready
```

## Типові помилки

- **Забута відписка.**
- **Покладатися на порядок підписників.** Якщо порядок важить, це сценарій, а не події.
- **Подія-наказ**: `emit("sendEmail")`. Це виклик, у якого не видно, чи його почули.
- **Помилка підписника у видавця.**
- **Змінювані дані в події.**
- **Ланцюги подій** на три рівні, які ніхто не може простежити.
- **Подія в пам'яті для грошей.**

## Шпаргалка

- Видавець знає список функцій, і більше нічого.
- `subscribe` повертає відписку; `AbortSignal` прибирає все відразу.
- Розсилати по копії, пропускати відписаних, ловити помилку кожного окремо.
- Сповіщати лише про справжню зміну.
- Подія — «сталося», стан — «тепер так».
- Похідні рахувати після того, як усі позначено застарілими.
- Втратити не можна — у чергу й базу.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що саме перевертає Observer: напрям виклику чи напрям залежності?

**2.** Подія чи стан: «товар додано», «кількість у кошику», «платіж надійшов», «користувач у мережі»?

**3.** Навіщо `subscribe` повертає функцію?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
import { EventEmitter } from "node:events";
const e = new EventEmitter();
const log = [];
e.on("x", () => { log.push(1); e.on("x", () => log.push("late")); });
e.on("x", () => log.push(2));
e.emit("x");
e.emit("x");
console.log(log);
```

**5.** Після відкриття й закриття вікна десять разів кнопка «Зберегти» надсилає десять запитів. Чому?

**6.** `emit("paid")` розіслано до того, як транзакцію зафіксовано. Чим це скінчиться, якщо вона відкотиться?

### Рівень 3. Написати

**7.** Шина з шаблонами: `order.*` ловить `order.paid`, `**` — усе; відписка працює.

**8.** Перетворити видавця на асинхронний ітератор із чергою, межею й відпискою при `break`.

**9.** Підписник «останнє й не частіше, ніж раз на n мс», з керованим годинником.

### Відповіді

1. Залежності. Викликає й далі видавець, але знає про інших уже підписник.

2. Подія; стан; подія; стан. Перевірка: якщо пропущене неважливе, досить останнього, — стан.

3. Щоб відписка не потребувала посилання на ту саму функцію й видавця: усе вже в замиканні, а покласти її можна в будь-яке прибирання.

4. `[ 1, 2, 1, 2, 'late' ]`. `EventEmitter` розсилає по копії: доданий під час першого `emit` спрацює лише з другого. За другим разом додався ще один, але теж «наступного разу».

5. Кожне відкриття підписує, а закриття не відписує. Усі десять вікон живі й слухають.

6. Лист «оплачено» піде про платіж, якого немає. Повідомляти треба після фіксації або писати подію в ту саму транзакцію (outbox).

7. Один із розв'язків:

   ```js
   const createBus = () => {
     const entries = new Set();
     const toTest = (pattern) => {
       if (pattern === "**") return () => true;
       const parts = pattern.split(".");
       return (topic) => {
         const t = topic.split(".");
         return t.length === parts.length && parts.every((p, i) => p === "*" || p === t[i]);
       };
     };
     return {
       on(pattern, f) {
         const entry = { test: toTest(pattern), f };
         entries.add(entry);
         return () => entries.delete(entry);
       },
       emit(topic, data) {
         const hit = [...entries].filter((e) => e.test(topic));
         hit.forEach((e) => e.f(data, topic));
         return hit.length;
       },
     };
   };
   const bus = createBus();
   const log = [];
   const stop = bus.on("order.*", (_, t) => log.push(t));
   bus.on("**", (_, t) => log.push(`all:${t}`));
   console.log(bus.emit("order.paid"), bus.emit("user.created"));
   stop();
   console.log(bus.emit("order.paid"), log);
   ```

   ```text
   2 1
   1 [
     'order.paid',
     'all:order.paid',
     'all:user.created',
     'all:order.paid'
   ]
   ```

   `emit` повертає кількість почутих: нуль допомагає помітити друкарську помилку в темі.

8. Один із розв'язків:

   ```js
   const iterate = (subscribe, { limit = 100 } = {}) => ({
     [Symbol.asyncIterator]() {
       const queue = [];
       let wake = null;
       let dropped = 0;
       const stop = subscribe((v) => {
         if (wake) {
           wake({ value: v, done: false });
           wake = null;
           return;
         }
         if (queue.length === limit) {
           queue.shift();
           dropped++;
         }
         queue.push(v);
       });
       return {
         next: () =>
           queue.length
             ? Promise.resolve({ value: queue.shift(), done: false })
             : new Promise((r) => {
                 wake = r;
               }),
         return: async () => {
           stop();
           return { value: dropped, done: true };
         },
       };
     },
   });
   const listeners = new Set();
   const source = (f) => {
     listeners.add(f);
     return () => listeners.delete(f);
   };
   const emit = (v) => [...listeners].forEach((f) => f(v));
   setTimeout(() => [1, 2, 3, 4, 5].forEach(emit), 1);
   const got = [];
   for await (const v of iterate(source, { limit: 2 })) {
     got.push(v);
     if (v === 5) break;
   }
   console.log(got, listeners.size);
   ```

   ```text
   [ 1, 4, 5 ] 0
   ```

   Перше значення забрали одразу, у черзі на два місця вціліли два останні. `break` викликав `return`, і підписки не лишилося.

9. Один із розв'язків:

   ```js
   const throttleLatest = (ms, f, { now, later }) => {
     let last = -Infinity;
     let pending = null;
     return (v) => {
       const wait = last + ms - now();
       if (pending) {
         pending.value = v;
         return;
       }
       if (wait <= 0) {
         last = now();
         f(v);
         return;
       }
       pending = { value: v };
       later(() => {
         const { value } = pending;
         pending = null;
         last = now();
         f(value);
       }, wait);
     };
   };
   const clock = (() => {
     let t = 0;
     const jobs = [];
     return {
       now: () => t,
       later: (f, ms) => jobs.push({ at: t + ms, f }),
       tick(ms) {
         t += ms;
         jobs.splice(0).forEach((j) => (j.at <= t ? j.f() : jobs.push(j)));
       },
     };
   })();
   const seen = [];
   const push = throttleLatest(100, (v) => seen.push(`${v}@${clock.now()}`), clock);
   push("a");
   clock.tick(30);
   push("b");
   push("c");
   clock.tick(70);
   clock.tick(200);
   push("d");
   console.log(seen);
   ```

   ```text
   [ 'a@0', 'c@100', 'd@300' ]
   ```

   Проміжне `b` загублено, останнє `c` — ні. Саме так оновлюють показ цін.
