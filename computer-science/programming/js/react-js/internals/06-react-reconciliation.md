# Порівняння: як React знаходить різницю

Було дерево, стало дерево. Найкоротший список правок між двома довільними деревами шукають за час порядку n³: для тисячі вузлів — мільярд кроків. React робить це за n — бо не шукає найкоротшого, а вірить двом припущенням.

Пов'язані нотатки: [05-lists-and-keys.md](../05-lists-and-keys.md), [03-react-fiber-tree.md](03-react-fiber-tree.md), [08-react-commit-phase.md](08-react-commit-phase.md), [[React зсередини — зміст]].

---

## 1. Два припущення

1. **Інший тип — інше дерево.** `<div>` став `<section>` — не порівнювати, прибрати й створити.
2. **Ключ каже, хто є хто** серед сусідів. Між різними батьками нікого не шукають.

Обидва бувають хибні — і тоді React зробить більше роботи, ніж міг би. Але результат завжди правильний.

```jsx
let born = 0;
const Row = () => {
  const [id] = useState(() => ++born);
  return <i>{id}</i>;
};
const App = ({ wrap }) => (wrap ? <section><Row /></section> : <div><Row /></div>);
await render(<App />);
console.log(text());
await render(<App wrap />);
console.log(text());
```

```text
1
2
```

`Row` той самий, але батько змінив тип: екземпляр новий, стан пропав.

## 2. Одна дитина

Новий вміст — один елемент. React іде старими дітьми:

- ключ **інший** → видалити цю, дивитися далі;
- ключ той самий, тип той самий → **узяти**, решту видалити;
- ключ той самий, тип інший → видалити всіх: власник ключа вже знайдений, і він не підходить.

Відсутній ключ — це ключ `null`, і він дорівнює іншому `null`.

## 3. Список: два проходи

**Прохід 1.** Іти паралельно: новий `i` проти старого `i`. Ключі збігаються — брати. Перша розбіжність — стоп. Більшість оновлень (змінився текст, додали в кінець) закінчуються тут.

**Прохід 2.** Решту старих скласти в `Map` за ключем (або за індексом) і для кожного нового дістати звідти. Що лишилося в `Map` — видалити.

**Переміщення.** Волокно пам'ятає старий індекс. Ідучи новим списком, React тримає `lastPlacedIndex` — найбільший старий індекс серед тих, що **стоять**:

- старий індекс **менший** → вузол опинився ліворуч від того, хто вже стоїть праворуч → перемістити;
- інакше → лишити на місці, `lastPlacedIndex` = його індекс.

`plan.js`

```js
export const plan = (before, after) => {
  const old = new Map(before.map((key, index) => [key, index]));
  const moved = [];
  const created = [];
  let lastPlaced = 0;
  for (const key of after) {
    const index = old.get(key);
    old.delete(key);
    if (index === undefined) created.push(key);
    else if (index < lastPlaced) moved.push(key);
    else lastPlaced = index;
  }
  return { moved, created, deleted: [...old.keys()] };
};
```

```jsx
import { plan } from "./plan.js";

const show = (a, b) => {
  const { moved, created, deleted } = plan([...a], [...b]);
  console.log(`${a} → ${b}`.padEnd(14), "move:", moved.join("") || "-", "| create:", created.join("") || "-", "| delete:", deleted.join("") || "-");
};
show("abcd", "abcd");
show("abcd", "xabcd");
show("abcd", "abd");
show("abcd", "bcda");
show("abcd", "dabc");
show("abcd", "dcba");
```

```text
abcd → abcd    move: - | create: - | delete: -
abcd → xabcd   move: - | create: x | delete: -
abcd → abd     move: - | create: - | delete: c
abcd → bcda    move: a | create: - | delete: -
abcd → dabc    move: abc | create: - | delete: -
abcd → dcba    move: cba | create: - | delete: -
```

Зверніть увагу на два останні рядки перед розворотом. Першого — в кінець (`bcda`): одне переміщення. Останнього — на початок (`dabc`): **три**, хоча досить одного. React іде зліва направо й не заглядає вперед.

## 4. Чи справді так робить React

Порахуймо вузли, які React вставляє, і порівняймо з нашим планом на випадкових перестановках:

```jsx
import { plan } from "./plan.js";

const list = (keys) => <ul>{keys.map((key) => <li key={key}>{key}</li>)}</ul>;
let seed = 7;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const shuffle = (keys) => keys.map((key) => [random(1000), key]).sort((a, b) => a[0] - b[0]).map(([, key]) => key);
let checked = 0;
for (let round = 0; round < 40; round++) {
  const before = shuffle([..."abcdefgh"]).slice(random(4));
  const after = shuffle([..."abcdefghij"]).slice(random(5));
  await render(list(before));
  const inserted = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) inserted.push(node.textContent);
  });
  observer.observe($("ul"), { childList: true });
  await render(list(after));
  observer.disconnect();
  const expected = plan(before, after);
  const same = [...inserted].sort().join("") === [...expected.moved, ...expected.created].sort().join("");
  if (same && text() === after.join("")) checked++;
}
console.log(checked, "of 40 agree");
```

```text
40 of 40 agree
```

## 5. Скільки можна було б

Найменше переміщень — коли на місці лишається **найдовша зростаюча підпослідовність** старих індексів. Так робить Vue 3. React свідомо ні: виграш рідкісний (переставити одне в початок довгого списку), а ціна — на кожному списку.

```jsx
import { plan } from "./plan.js";

const fewest = (before, after) => {
  const index = new Map(before.map((key, i) => [key, i]));
  const tails = [];
  const kept = after.filter((key) => index.has(key)).map((key) => index.get(key));
  for (const i of kept) {
    let at = tails.findIndex((tail) => tail >= i);
    if (at === -1) at = tails.length;
    tails[at] = i;
  }
  return kept.length - tails.length;
};
for (const [a, b] of [["abcdefgh", "habcdefg"], ["abcdefgh", "bcdefgha"], ["abcdefgh", "hgfedcba"]]) {
  console.log(a, b, "React:", plan([...a], [...b]).moved.length, "| possible:", fewest([...a], [...b]));
}
```

```text
abcdefgh habcdefg React: 7 | possible: 1
abcdefgh bcdefgha React: 1 | possible: 1
abcdefgh hgfedcba React: 7 | possible: 7
```

## 6. Тотожність — це шлях

Екземпляр визначають: батьки, місце серед дітей (або ключ) і тип. Не ім'я змінної і не пропси.

```jsx
let born = 0;
const Field = ({ label }) => {
  const [id] = useState(() => ++born);
  return <i>{label}#{id} </i>;
};
const Same = ({ b }) => <div>{b ? <Field label="B" /> : <Field label="A" />}</div>;
const Apart = ({ b }) => <div>{!b && <Field label="A" />}{b && <Field label="B" />}</div>;
const Keyed = ({ b }) => <div>{b ? <Field key="b" label="B" /> : <Field key="a" label="A" />}</div>;
for (const App of [Same, Apart, Keyed]) {
  born = 0;
  await render(<App key={App.name} />);
  const before = text();
  await render(<App key={App.name} b />);
  console.log(App.name.padEnd(6), before, "→", text());
}
```

```text
Same   A#1  → B#1 
Apart  A#1  → B#2 
Keyed  A#1  → B#2 
```

- `Same`: місце й тип ті самі → **той самий** екземпляр, стан перейшов від A до B.
- `Apart`: `false` теж займає місце. A на місці 0, B на місці 1 → різні.
- `Keyed`: ключ розрізнив.

## 7. Масиви й фрагменти

Кожен масив — окремий список зі своїми ключами: `{a.map(…)}{b.map(…)}` не конфліктують. Фрагмент без ключа на верхньому рівні прозорий; з ключем — звичайний учасник, і його діти порівнюються всередині.

## 8. Звідки n³ і чому вистачає n

Загальна задача — «відстань редагування дерев»: найменша кількість вставок, видалень і замін, що перетворює одне дерево на інше. Найкращі відомі загальні алгоритми потребують близько n³ кроків: треба порівняти кожне піддерево з кожним, бо шматок міг переїхати куди завгодно.

Економія React — у відмові розглядати більшість варіантів:

- піддерево ніколи не шукають на **іншому рівні** → порівнюємо лише дітей тих самих батьків;
- вузол іншого типу ніколи не вважають зміненим старим → не порівнюємо вміст;
- серед братів відповідність задає `key` → не шукаємо схожості, дивимось у словник.

Лишається один прохід. Це **евристика**: вона може пропустити коротший шлях. Перенесли абзац у сусідній блок — React видалить і створить, хоча досить було б пересунути. Але в інтерфейсах таке рідкість, а коли трапляється, неоптимальні правки коштують мілісекунди, тоді як точний алгоритм — хвилини.

Урок ширший за React: коли задача в загальному вигляді дорога, подивіться, яких входів **насправді** не буває.

## 9. Що буває, коли `key` бреше

`key` — твердження «це той самий предмет». Твердження можна зробити хибним двома способами, і наслідки протилежні.

**Той самий ключ для різних предметів** (індекс у списку, який змінюється). React чесно зберігає екземпляр і підставляє йому чужі дані. Пропси правильні, а все, що жило **всередині**, — чуже: введений текст, відкрите меню, незакінчена анімація, дані, завантажені в ефекті без `id` у залежностях.

**Різні ключі для того самого предмета** (`key={Math.random()}`, `key={JSON.stringify(item)}`). Кожен рендер знищує й створює: губиться фокус, стан, миготить, працюють усі ефекти.

```jsx
const log = [];
const Row = ({ name }) => {
  const [born] = useState(name);
  useEffect(() => {
    log.push(`+${name}`);
    return () => log.push(`-${name}`);
  }, []);
  return <li>{`${name}(${born}) `}</li>;
};
const check = async (label, keyOf) => {
  await render(<ul key={label}>{["a", "b"].map((name, i) => <Row key={keyOf(name, i)} name={name} />)}</ul>);
  log.length = 0;
  await render(<ul key={label}>{["x", "a", "b"].map((name, i) => <Row key={keyOf(name, i)} name={name} />)}</ul>);
  console.log(label.padEnd(7), text(), "|", log.join(" "));
};
let n = 0;
await check("index", (name, i) => i);
await check("random", () => ++n);
await check("id", (name) => name);
```

```text
index   x(a) a(b) b(b)  | +b
random  x(x) a(a) b(b)  | -a -b +x +a +b
id      x(x) a(a) b(b)  | +x
```

У дужках — ім'я, з яким рядок «народився». З індексом `x` живе в тілі `a`; з випадковим усі народилися двічі; зі справжнім номером додався рівно один.

Що робити, коли номера немає? Створити його **в мить появи** предмета (`crypto.randomUUID()` в обробнику «додати»), а не в мить показу. Якщо список ніколи не міняє порядку й не має стану всередині, індекс цілком годиться — і це єдиний такий випадок.

## 10. Тип — теж частина тотожності

Класична пастка — компонент, оголошений усередині іншого:

```jsx
let mounts = 0;
const useMountCount = () => useEffect(() => void mounts++, []);
const Outside = () => (useMountCount(), <input />);
const Page = ({ inner }) => {
  const [n, setN] = useState(0);
  const Inside = () => (useMountCount(), <input />);
  const Field = inner ? Inside : Outside;
  return <div><button onClick={() => setN(n + 1)}>{n}</button><Field /></div>;
};
for (const inner of [true, false]) {
  mounts = 0;
  await render(<Page key={String(inner)} inner={inner} />);
  for (let i = 0; i < 3; i++) {
    $("button").click();
    await settle();
  }
  console.log(inner ? "declared inside: " : "declared outside:", mounts, "mounts");
}
```

```text
declared inside:  4 mounts
declared outside: 1 mounts
```

Кожен рендер `Page` створює **нову функцію** `Inside`. Для React це новий тип — отже, інший компонент: старий геть, новий створити. Поле губить фокус на кожну літеру. Ліки: винести компонент за межі або **викликати** як звичайну функцію розмітки, якщо хуків у ній немає.

## Ключовий приклад: список, куди додають згори

Стрічка: нове повідомлення — на початок. 100 рядків, у кожному — поле з чернеткою відповіді.

**Спосіб 1 — ключ-індекс.** Ключі 0…99 «збіглися»: React змінить текст у всіх ста й створить один унизу. Чернетки роз'їдуться.

**Спосіб 2 — `Math.random()`.** Усі ключі нові: сто знищити, сто один створити.

**Спосіб 3 — `id`.** Одне створення.

```jsx
let mounts = 0;
let updates = 0;
const Row = memo(({ text }) => {
  useEffect(() => void mounts++, []);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) updates++;
    first.current = false;
  }, [text]);
  return <li>{text}</li>;
});
const before = Array.from({ length: 100 }, (_, i) => ({ id: i, text: `message ${i}` }));
const after = [{ id: 100, text: "new" }, ...before];
for (const [name, keyOf] of [["index", (m, i) => i], ["random", () => Math.random()], ["id", (m) => m.id]]) {
  const draw = (items) => render(<ul key={name}>{items.map((m, i) => <Row key={keyOf(m, i)} text={m.text} />)}</ul>);
  await draw(before);
  mounts = updates = 0;
  await draw(after);
  console.log(name.padEnd(7), "created:", mounts, "| changed:", updates);
}
```

```text
index   created: 1 | changed: 100
random  created: 101 | changed: 0
id      created: 1 | changed: 0
```

**Урок:** ключ — не щоб замовкло попередження, а щоб відповісти «хто це».

## Кілька способів зрозуміти

- **Перекличка.** Учитель іде рядами зі старим планом. Доки збігається — швидко. Перша розбіжність — питає імена.
- **Diff у Git.** Рядок перемістили — Git бачить «видалено» й «додано». Ключі дають React те, чого бракує Git: імена рядків.

## Передбачте

1. `<Row key="a" />` перенесли з лівої колонки в праву. Чи збережеться стан?

*Міркування:* ні: батько інший. Стан треба підняти.

2. Два однакові ключі в списку. Що станеться?

*Міркування:* попередження, і поведінка не визначена: у `Map` один затре другого; рядок може подвоїтися чи пропасти.

3. `key={index}` у списку, який лише росте в кінець. Погано?

*Міркування:* ні: індекс там і є тотожністю.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Компонент оголошено всередині іншого | новий `type` щорендеру | винести |
| `key={Math.random()}` | усе наново | `id` |
| Обгортка то є, то немає | стан пропадає | стала обгортка, міняти стиль |
| Одна форма на різних людей | чужа чернетка | `key={person.id}` |

## Шпаргалка

- Тип інший → наново. Ключ — лише серед сусідів.
- Прохід 1 — поряд, прохід 2 — `Map`.
- Старий індекс < `lastPlacedIndex` → рухати.
- Вперед — дорого (рухає решту), у кінець — дешево.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Кого React перемістить: `abcde` → `aebcd`?

**2.** `null`, `false`, `""` у дітях — чи займають місце?

### Рівень 2. Прокрутіть у голові

**3.** Що надрукує?

```jsx
let born = 0;
const Id = () => <i>{useState(() => ++born)[0]}</i>;
await render(<div><Id key="a" /><Id key="b" /></div>);
await render(<div><Id key="b" /><Id key="a" /><Id /></div>);
console.log(text());
await render(<div><Id /></div>);
console.log(text());
```

### Рівень 3. Написати

**4.** Застосуйте план до масиву: функція, що з `before` робить `after` лише операціями `delete` та `insertBefore`, як фіксація.

### Рівень 4. Глибше

**5.** Чому б не порівнювати піддерева за вмістом, щоб упізнати переміщене між батьками?

### Відповіді

1. B, c, d: `e` (4) став найбільшим, а їхні індекси менші. Досить було б одного.

2. Так, усі: місце — це індекс у масиві дітей. Тому `{x && <A />}<B />` не зсуває `B`, коли `x` стає хибним.

3. Результат:

   ```text
   213
   3
   ```

   B і a помінялися місцями, третій — новий. Потім ключ `null` збігся з третім: його й узято.

4. Один з розв'язків:

   ```jsx
   import { plan } from "./plan.js";

   const apply = (before, after) => {
     const { moved, created, deleted } = plan(before, after);
     const placed = new Set([...moved, ...created]);
     let list = before.filter((key) => !deleted.includes(key));
     let operations = deleted.length;
     for (let i = 0; i < after.length; i++) {
       const key = after[i];
       if (!placed.has(key)) continue;
       const anchor = after.slice(i + 1).find((other) => !placed.has(other));
       list = list.filter((other) => other !== key);
       const at = anchor === undefined ? list.length : list.indexOf(anchor);
       list.splice(at, 0, key);
       operations++;
     }
     return { list: list.join(""), operations };
   };
   for (const [a, b] of [["abcd", "dxba"], ["abc", ""], ["", "abc"], ["abcdef", "fbxace"]]) {
     const { list, operations } = apply([...a], [...b]);
     console.log(JSON.stringify(a), "→", JSON.stringify(list), list === b, operations);
   }
   ```

   ```text
   "abcd" → "dxba" true 4
   "abc" → "" true 3
   "" → "abc" true 3
   "abcdef" → "fbxace" true 6
   ```
   Якір — найближчий праворуч сусід, який **не рухається**. У React це `getHostSibling`.

5. Довелося б хешувати або порівнювати вміст кожного піддерева — роботи більше, ніж просто створити. А головне, тотожність стала б здогадом: дві однакові на вигляд форми з різними чернетками могли б помінятися станом. Явний ключ передбачуваний.
