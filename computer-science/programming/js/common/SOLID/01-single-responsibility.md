# S — єдина відповідальність

На кухні один ніж ріже хліб, відкриває консерви й закручує шурупи. Доки він належить одній людині, усе гаразд. Щойно тесля його підточить під шурупи, хліб більше не ріжеться. **Принцип єдиної відповідальності** (*Single Responsibility Principle*, SRP) — про те, щоб різні люди не точили один ніж.

Пов'язані нотатки: [[SOLID — зміст]], [02-open-closed.md](02-open-closed.md), [04-interface-segregation.md](04-interface-segregation.md), [02-encapsulation.md](../OOP/02-encapsulation.md).

---

## 1. Що насправді сказано

> Модуль повинен мати **одну причину для змін**.

Найчастіше це чують як «клас має робити щось одне». Це інше правило, і воно нікуди не веде: «одне» можна розтягнути від `add(a, b)` до «керує магазином».

Роберт Мартін пізніше уточнив: модуль має відповідати перед **одним актором**. **Актор** — людина або група, яка просить про зміни: бухгалтерія, відділ кадрів, дизайнер, адміністратор бази.

Тож питання не «скільки тут дій?», а «**хто прийде просити це змінити?**»

| Код | Хто просить змін |
|---|---|
| Як рахувати знижку | маркетинг |
| Як виглядає чек | дизайнер, податкова |
| Де зберігати замовлення | команда інфраструктури |
| Яким листом повідомити | підтримка |

## 2. Чому це болить: спільний помічник

Класичний приклад. Зарплату просить бухгалтерія, звіт про години — кадри. Обидва методи користуються одним помічником, бо «не дублюймо код»:

```ts
class Employee {
  hours: number[];
  constructor(hours: number[]) {
    this.hours = hours;
  }
  private regularHours(): number {
    return this.hours.reduce((sum, h) => sum + Math.min(h, 8), 0);
  }
  calculatePay(rate: number): number {
    return this.regularHours() * rate;
  }
  reportHours(): string {
    return `${this.regularHours()} h`;
  }
}

const ann = new Employee([8, 10, 6]);
console.log(ann.calculatePay(10), ann.reportHours());
```

```
220 22 h
```

Кадри просять: «показуйте всі години, разом із понаднормовими». Розробник прибирає `Math.min`, звіт правильний, тести звіту зелені. А бухгалтерія тепер **платить** за понаднормові за звичайною ставкою й дізнається про це через місяць.

Код збігався **випадково**: сьогодні правила однакові, але належать різним людям. Це **хибне дублювання**.

```ts
type Shift = { hours: number };

const paidHours = (shifts: Shift[]) => shifts.reduce((sum, s) => sum + Math.min(s.hours, 8), 0);
const calculatePay = (shifts: Shift[], rate: number) => paidHours(shifts) * rate;

const reportHours = (shifts: Shift[]) => `${shifts.reduce((sum, s) => sum + s.hours, 0)} h`;

const shifts = [{ hours: 8 }, { hours: 10 }, { hours: 6 }];
console.log(calculatePay(shifts, 10), reportHours(shifts));
```

```
220 24 h
```

**Правило:** зливайте код, що збігається **і** змінюється з однієї причини. DRY — про спільне **знання**, а не про схожі рядки.

## 3. Зв'язність: як це побачити

**Зв'язність** (*cohesion*) — наскільки частини модуля потрібні одна одній. Випишіть, який метод які поля чіпає:

| Метод | `items` | `customer` | `db` | `template` |
|---|---|---|---|---|
| `addItem` | ✓ | | | |
| `total` | ✓ | | | |
| `save` | ✓ | ✓ | ✓ | |
| `render` | ✓ | ✓ | | ✓ |

Стовпці `db` і `template` потрібні по одному методу. Це острівці, які самі показують, де різати: замовлення, сховище, подання.

Інші ознаки:

- назва з «і» або нічого не каже: `UserManager`, `Utils`, `Helper`, `Processor`;
- щоб перевірити знижку, тест піднімає базу;
- імпорти з різних світів: `fs`, `react` і `stripe` в одному файлі;
- файл зачіпають у кожному другому коміті з різних приводів.

Останнє можна виміряти. Файли, які змінювали найчастіше:

```bash
git log --format= --name-only | sort | uniq -c | sort -rn | head
```

## 4. Дані, подання, сховище

```ts
class BlogPost {
  readonly title: string;
  readonly content: string;
  constructor(title: string, content: string) {
    if (title.trim() === '') throw new Error('Title cannot be empty');
    this.title = title;
    this.content = content;
  }
  rename(title: string): BlogPost {
    return new BlogPost(title, this.content);
  }
}

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const toHtml = (post: BlogPost) => `<h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.content)}</p>`;
const toJson = (post: BlogPost) => JSON.stringify({ title: post.title, content: post.content });

class PostRepository {
  #posts = new Map<string, BlogPost>();
  save(post: BlogPost): void {
    this.#posts.set(post.title, post);
  }
  find(title: string): BlogPost | undefined {
    return this.#posts.get(title);
  }
}

const post = new BlogPost('Draft', 'a < b').rename('Hello');
const repository = new PostRepository();
repository.save(post);
console.log(toHtml(post));
console.log(toJson(repository.find('Hello')!));
```

```
<h1>Hello</h1><p>a &lt; b</p>
{"title":"Hello","content":"a < b"}
```

Правило «заголовок не порожній» **лишилося в пості**: воно належить йому. SRP не вимагає вичистити з об'єкта всю поведінку. Клас без жодного правила, до якого сусіди лізуть із перевірками, — інша хвороба: **анемічна модель**.

## 5. Функції: обчислення окремо, дії окремо

На рівні функцій SRP звучить так: **рішення** відділіть від **дій**. Рішення — чиста функція: ті самі дані, той самий результат. Дії — мережа, база, годинник.

```ts
type Invoice = { email: string; due: string; paid: boolean };
type Letter = { to: string; text: string };

const planReminders = (invoices: Invoice[], today: string): Letter[] =>
  invoices
    .filter((invoice) => !invoice.paid && invoice.due < today)
    .map((invoice) => ({ to: invoice.email, text: `Overdue since ${invoice.due}` }));

const sendReminders = async (load: () => Promise<Invoice[]>, send: (letter: Letter) => Promise<void>, today: string) => {
  for (const letter of planReminders(await load(), today)) await send(letter);
};

const invoices: Invoice[] = [
  { email: 'ann@example.com', due: '2026-01-10', paid: false },
  { email: 'bob@example.com', due: '2026-01-10', paid: true },
  { email: 'cat@example.com', due: '2026-03-01', paid: false },
];
await sendReminders(async () => invoices, async (letter) => console.log(letter.to, '-', letter.text), '2026-02-01');
```

```
ann@example.com - Overdue since 2026-01-10
```

Уся логіка — у `planReminders`, і для її перевірки не треба ні пошти, ні бази, ні очікування лютого. Обгортка тонка, у ній майже нема чому ламатися. Прийом зветься **функціональне ядро, імперативна оболонка**.

## 6. Той самий принцип на інших рівнях

| Рівень | Змішано | Розділено |
|---|---|---|
| Функція | `validateAndSave` | `validate`, `save` |
| React | компонент вантажить, рахує й малює | хук із даними + компонент подання |
| Обробник HTTP | розбір запиту, правила, SQL | контролер → сервіс → сховище |
| Файл | `utils.ts` на 2000 рядків | модулі за темою |
| Сервіс | «усе про користувача» | вхід, профіль, рахунки — якщо їх ведуть різні команди |

**Розрізайте за темою, а не за технікою.** Теки `orders/`, `payments/` тримають разом те, що змінюють разом. Теки `controllers/`, `services/`, `models/` розкидають одну зміну по всьому проєкту.

## 7. Дві протилежні хвороби

- **Розбіжні зміни** (*divergent change*): один файл правлять із багатьох причин → **ділити**.
- **Стрілянина дробом** (*shotgun surgery*): одна причина змушує правити багато файлів → **зливати**.

SRP має дві половини: **збери разом те, що змінюється з однієї причини, і розведи те, що змінюється з різних**. Другу згадують завжди, першу забувають — і роблять тридцять класів по одному методу.

Коли ділити **не** треба:

- частини завжди змінюють разом;
- код короткий, актор один;
- поділ змусить передавати між шматками п'ять параметрів — вони, мабуть, одне ціле.

## 8. Як ділити живий код

1. Напишіть тест на теперішню поведінку.
2. Витягніть одну відповідальність у функцію чи клас.
3. Старий клас лишіть **фасадом**, який кличе новий код: ті, хто ним користується, нічого не помітять.
4. Переведіть їх по одному на новий код, потім приберіть фасад.

```ts
type Line = { price: number; count: number };

const total = (lines: Line[]) => lines.reduce((sum, line) => sum + line.price * line.count, 0);
const receipt = (lines: Line[]) => [...lines.map((l) => `${l.count} x ${l.price}`), `total ${total(lines)}`].join(' | ');

class Order {
  lines: Line[] = [];
  add(line: Line): this {
    this.lines.push(line);
    return this;
  }
  total(): number {
    return total(this.lines);
  }
  print(): string {
    return receipt(this.lines);
  }
}
console.log(new Order().add({ price: 5, count: 2 }).add({ price: 3, count: 1 }).print());
```

```
2 x 5 | 1 x 3 | total 13
```

## 9. Кілька способів думати

| Модель | Питання |
|---|---|
| **Актор** | хто прийде просити це змінити? |
| **Речення** | чи можна описати модуль без «і»? |
| **Острівці** | чи всі методи чіпають спільні дані? |
| **Газета** | чи не змішано на одній сторінці спорт і некрологи? |

## 10. Ключовий приклад: реєстрація користувача — трьома способами

```ts
type User = { name: string; email: string };
type Result = { ok: true } | { ok: false; error: string };

const users: User[] = [];
const outbox: string[] = [];

const registerAll = (name: string, email: string): Result => {
  if (!email.includes('@')) return { ok: false, error: 'bad email' };
  if (users.some((user) => user.email === email)) return { ok: false, error: 'taken' };
  users.push({ name, email });
  outbox.push(`To ${email}: Hello, ${name}!`);
  return { ok: true };
};

const checkUser = (user: User, isTaken: boolean): Result => {
  if (!user.email.includes('@')) return { ok: false, error: 'bad email' };
  return isTaken ? { ok: false, error: 'taken' } : { ok: true };
};
const greeting = (user: User) => `To ${user.email}: Hello, ${user.name}!`;
const registerSplit = (name: string, email: string): Result => {
  const user = { name, email };
  const result = checkUser(user, users.some((other) => other.email === email));
  if (result.ok) {
    users.push(user);
    outbox.push(greeting(user));
  }
  return result;
};

type Listener = (user: User) => void;
const listeners: Listener[] = [(user) => outbox.push(greeting(user))];
const registerWithEvent = (name: string, email: string): Result => {
  const user = { name, email };
  const result = checkUser(user, users.some((other) => other.email === email));
  if (result.ok) {
    users.push(user);
    for (const listener of listeners) listener(user);
  }
  return result;
};

console.log(registerAll('Ann', 'ann@example.com'), registerSplit('Ann', 'ann@example.com'));
console.log(registerSplit('Bob', 'bob@example.com'), registerWithEvent('Cat', 'cat'));
console.log(registerWithEvent('Dan', 'dan@example.com'), outbox.length);
```

```
{ ok: true } { ok: false, error: 'taken' }
{ ok: true } { ok: false, error: 'bad email' }
{ ok: true } 3
```

**Спосіб 1 — усе разом** ✓. Сім рядків, легко читати. Для маленької програми це **правильна** відповідь.

**Спосіб 2 — рішення окремо** ✓. `checkUser` і `greeting` чисті, їх перевіряють без бази й пошти.

**Спосіб 3 — подія** ✓. Реєстрація не знає про листи. Маркетинг додасть свого слухача, не відкриваючи цього файла. Ціна: щоб зрозуміти, що станеться після реєстрації, треба знайти всіх слухачів.

**Урок:** ділять не «бо так правильно», а коли з'явився **другий актор**. Кожен поділ купує незалежність змін і платить за неї стрибками між файлами.

## Передбачте

1. Клас `Date` має понад сорок методів. Чи порушує він SRP? 2. Дві функції мають однакові три рядки: перевірка віку для кредиту й для алкоголю. Злити?

*Міркування:* 1 — кількість методів ні про що не каже: усі про одне, про момент часу. (Хоча розбір рядків і місцеві формати справді варті окремого місця.) 2 — ні: число збіглося випадково, правила встановлюють різні закони.

## Типові помилки

| Помилка | Правильно |
|---|---|
| «Один клас — один метод» | один актор |
| Злити схожий код різних акторів | дозволити дублювання |
| Винести всі правила з об'єкта | правила даних лишаються з даними |
| Ділити за технікою: `controllers/`, `models/` | за темою: `orders/`, `payments/` |
| Поділити й передавати п'ять параметрів | можливо, це одне ціле |
| `Utils` як сховок для всього | назвати за змістом |

## Коротко

- Одна причина для змін = один актор.
- Збігатися може код, а не знання: хибне дублювання зливати не можна.
- Рішення — у чисті функції, дії — у тонку оболонку.
- Те, що змінюють разом, має жити разом.
- Поділ має ціну; найкращий привід — другий актор.

---

## Задачі для закріплення

20 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Код задач — звичайний JavaScript для Node.js 24.

### Рівень 1. Основи

**1.** Сформулюйте SRP через актора.

**2.** Клас рахує знижку, зберігає в базу й надсилає лист. Скільки акторів?

**3.** Клас має двадцять методів. Чи це порушення?

**4.** Яка з функцій чиста?

```js
const log = [];
const add = (a, b) => a + b;
const save = (x) => { log.push(x); };
console.log(add(1, 2), save(3), log);
```

**5.** Що підказує назва `OrderAndInvoiceManager`?

### Рівень 2. Розділіть

**6.** Розрахунок і форматування окремо.

```js
const total = (items) => items.reduce((sum, x) => sum + x.price * x.count, 0);
const format = (n) => `${n.toFixed(2)} UAH`;
console.log(format(total([{ price: 10, count: 2 }, { price: 5.5, count: 1 }])));
```

**7.** Перевірка окремо від збереження.

```js
const validate = (user) => [!user.name && 'name', !/^\S+@\S+$/.test(user.email ?? '') && 'email'].filter(Boolean);
const save = (store, user) => store.push(user);
const store = [];
const user = { name: 'Ann', email: 'a@b.c' };
console.log(validate({}), validate(user), save(store, user));
```

**8.** Збір статистики окремо від показу.

```js
const collect = (rows) => ({ count: rows.length, sum: rows.reduce((a, x) => a + x, 0) });
const render = ({ count, sum }) => `n=${count} sum=${sum}`;
console.log(render(collect([1, 2, 3])));
```

**9.** Логування окремо від логіки.

```js
const withLog = (fn, sink) => (...args) => { const result = fn(...args); sink(`${fn.name}(${args}) = ${result}`); return result; };
const add = (a, b) => a + b;
withLog(add, console.log)(2, 3);
```

**10.** Обчислення окремо від HTTP-відповіді.

```js
const compute = (x) => x * 2;
const toResponse = (body) => ({ status: 200, body: JSON.stringify({ result: body }) });
console.log(toResponse(compute(21)));
```

### Рівень 3. Рішення й дії

**11.** Винесіть годинник: привітання за годиною.

```js
const greeting = (hour) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
console.log(greeting(9), '|', greeting(15), '|', greeting(20));
```

**12.** Що надіслати, вирішує чиста функція.

```js
const plan = (tasks, today) => tasks.filter((t) => t.due === today).map((t) => `Today: ${t.title}`);
for (const text of plan([{ title: 'pay', due: 1 }, { title: 'call', due: 2 }], 1)) console.log(text);
```

**13.** Розбір, правило, вивід — конвеєром.

```js
const parse = (text) => text.split(',').map(Number);
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const show = (n) => `average ${n.toFixed(1)}`;
console.log(show(average(parse('1,2,6'))));
```

**14.** Чому тест для `planReminders` не потребує підробок?

**15.** `validateEmail` надсилає лист, якщо адреса правильна. Що не так?

### Рівень 4. Судження

**16.** Дві однакові функції `isAdult` для кредиту й для алкоголю. Злити?

**17.** Щоб додати поле «телефон», правлять дев'ять файлів. Яка це хвороба?

**18.** Один файл правлять і дизайнер, і бухгалтер, і адміністратор. А це?

**19.** Скрипт на сорок рядків читає файл, рахує й друкує. Чи ділити на класи?

**20.** Як розділити великий клас, не зламавши тих, хто ним користується?

### Відповіді

1. Модуль відповідає перед однією людиною чи групою, яка просить про зміни.
2. Щонайменше троє: маркетинг, інфраструктура, підтримка чи відділ листування.
3. Невідомо. Важливо, чи просять змін ті самі люди, а не скільки методів.
4. `3 undefined [ 3 ]` — `add`; `save` змінює зовнішній масив
5. «And» — дві теми, «Manager» — розмита роль. Ймовірно, там щонайменше два модулі.
6. `25.50 UAH`.
7. `[ 'name', 'email' ] [] 1`.
8. `n=3 sum=6`.
9. `add(2,3) = 5`.
10. `{ status: 200, body: '{"result":42}' }`.
11. `Good morning | Good afternoon | Good evening` — чиста функція; `new Date().getHours()` викличе оболонка
12. `Today: pay`.
13. `average 3.0`.
14. Вона не чіпає ні мережі, ні годинника: усе потрібне приходить аргументами, а результат повертається.
15. Назва обіцяє питання, а функція виконує дію. Розділіть питання й команду.
16. Ні: межі встановлюють різні закони, вони розійдуться. Це хибне дублювання.
17. Стрілянина дробом. Те, що змінюється разом, розкидано; зберіть його ближче.
18. Розбіжні зміни. Розділіть за акторами.
19. Ні. Актор один, код короткий. Досить двох-трьох функцій, якщо вони допомагають читати.
20. Тест на поведінку, витягти частину, старий клас лишити фасадом, перевести користувачів по одному, прибрати фасад.
