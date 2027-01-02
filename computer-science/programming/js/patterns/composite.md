# Composite — патерн «частина й ціле однакові»

Скільки важить папка? Стільки, скільки всі файли в ній, а якщо серед них є папки — стільки, скільки файли в **них**, і так далі. Питання «скільки важиш?» однаково зрозуміле й файлові, і папці. Composite будує на цьому дерева, в яких не треба щоразу питати, з чим маєш справу: з однією річчю чи з цілою купою.

Пов'язані нотатки: [visitor](visitor.md), [decorator](decorator.md), [interpreter](interpreter.md), [iterator](../common/data-structures/iterator/iterator.md), [[05 Рекурсія, згортки й лінивість]], [[Патерни — зміст]].

---

## 1. Що таке Composite

Composite — структурний патерн: об'єкти складають у дерево, де **окремий елемент** (листок) і **група елементів** (вузол) мають однакову угоду.

Ключ — у рекурсивному означенні. «Папка — це список речей, кожна з яких файл **або папка**». «Вираз — це число або дія над двома **виразами**». «Компонент — це текст або набір **компонентів**». Щоразу, коли в означенні з'являється саме означуване слово, перед вами Composite.

Однаковість дає просту властивість: операцію пишуть двічі — для листка й для вузла, а працює вона на дереві будь-якої глибини. Рекурсія в коді повторює рекурсію в означенні.

## 2. Проблема й будова

Без спільної угоди обхід пишуть у кожному місці:

```js
function totalSizeBad(node) {
  if (node.children) {
    let sum = 0;
    for (const child of node.children) sum += totalSizeBad(child);
    return sum;
  }
  return node.size;
}
console.log(totalSizeBad({ children: [{ size: 10 }, { children: [{ size: 5 }, { size: 7 }] }] }));
```

```text
22
```

Формально це теж обробка дерева, і для однієї операції вона добра. Біда, коли таких функцій десять і кожна сама вгадує ознаку вузла: одна дивиться на `children`, інша — чи є `size`. Дамо обом видам однакові методи:

```js
class FileNode {
  constructor(name, size) {
    this.name = name;
    this.size = size;
  }

  getSize() {
    return this.size;
  }

  print(indent = 0) {
    console.log(`${"  ".repeat(indent)}📄 ${this.name} (${this.size} KB)`);
  }
}

class Folder {
  #children = [];

  constructor(name) {
    this.name = name;
  }

  add(...nodes) {
    this.#children.push(...nodes);
    return this;
  }

  remove(node) {
    const i = this.#children.indexOf(node);
    if (i !== -1) this.#children.splice(i, 1);
  }

  getSize() {

    return this.#children.reduce((sum, child) => sum + child.getSize(), 0);
  }

  print(indent = 0) {
    console.log(`${"  ".repeat(indent)}📁 ${this.name} (${this.getSize()} KB)`);
    for (const child of this.#children) child.print(indent + 1);
  }

  *[Symbol.iterator]() {
    for (const child of this.#children) {
      yield child;
      if (child instanceof Folder) yield* child;
    }
  }
}

const root = new Folder("project").add(
  new FileNode("README.md", 4),
  new Folder("src").add(
    new FileNode("index.js", 12),
    new FileNode("utils.js", 8),
    new Folder("lib").add(new FileNode("core.js", 30)),
  ),
  new Folder("docs").add(new FileNode("guide.md", 20)),
);

root.print();

console.log(root.getSize());

const parts = [new FileNode("a.txt", 1), new Folder("empty")];
console.log(parts.map((p) => p.getSize()));
```

```text
📁 project (74 KB)
  📄 README.md (4 KB)
  📁 src (50 KB)
    📄 index.js (12 KB)
    📄 utils.js (8 KB)
    📁 lib (30 KB)
      📄 core.js (30 KB)
  📁 docs (20 KB)
    📄 guide.md (20 KB)
74
[ 1, 0 ]
```

Зверніть увагу, **хто що знає**. `Folder.getSize` не питає, хто його діти: кожен відповість сам. Додамо `Shortcut` чи `Archive` із методом `getSize`, і папка працюватиме з ними без жодної правки.

Дерево тут ще й ітероване. `yield*` пропускає крізь себе все, що віддає вкладений генератор, тому зовні це плоска послідовність:

```js
const names = [...root].map((n) => n.name);
console.log(names);

function* findFiles(folder, predicate) {
  for (const node of folder) {
    if (node instanceof FileNode && predicate(node)) yield node;
  }
}
console.log([...findFiles(root, (f) => f.name.endsWith(".js"))].map((f) => f.name));
```

```text
[
  'README.md', 'src',
  'index.js',  'utils.js',
  'lib',       'core.js',
  'docs',      'guide.md'
]
[ 'index.js', 'utils.js', 'core.js' ]
```

`findFiles` лінива: якщо взяти лише перший знайдений, решти дерева не торкнуться.

## 3. Форма JavaScript: дані й функції

Часто дерево приходить готовим — JSON, меню, дерево коду, — і класів у ньому немає. Тоді угода — це **форма даних**, а операції — звичайні рекурсивні функції:

```js
const menu = {
  label: "File",
  items: [
    { label: "New" },
    { label: "Open", items: [{ label: "From disk" }, { label: "From cloud" }] },
  ],
};

function countItems(node) {
  const children = node.items ?? [];
  return 1 + children.reduce((sum, child) => sum + countItems(child), 0);
}
console.log(countItems(menu));

function flatten(node, path = []) {
  const current = [...path, node.label];
  const children = node.items ?? [];
  return children.length ? children.flatMap((c) => flatten(c, current)) : [current.join(" → ")];
}
console.log(flatten(menu));
```

```text
5
[ 'File → New', 'File → Open → From disk', 'File → Open → From cloud' ]
```

Що обрати? Те саме питання, що й у [visitor](visitor.md): методи у вузлах, коли додаються **види**, окремі функції — коли додаються **операції**. Для даних із мережі функції природніші: відповідь сервера методів не має.

Усі такі функції схожі: «обробити дітей, зібрати, додати своє». Цей спільний каркас можна винести раз:

```js
const fold = (combine) =>
  function go(node) {
    return combine(node, (node.items ?? []).map(go));
  };
const menu = {
  label: "File",
  items: [{ label: "New" }, { label: "Open", items: [{ label: "Disk" }, { label: "Cloud" }] }],
};
const count = fold((_, kids) => 1 + kids.reduce((a, b) => a + b, 0));
const depth = fold((_, kids) => 1 + Math.max(0, ...kids));
const find = (label) =>
  fold((node, kids) =>
    node.label === label
      ? [node.label]
      : (kids.filter(Boolean).map((path) => [node.label, ...path])[0] ?? null),
  );
const outline = fold((node, kids) => [node.label, ...kids.flat().map((line) => `  ${line}`)]);
console.log(count(menu), depth(menu), find("Cloud")(menu));
console.log(outline(menu).join("\n"));
```

```text
5 3 [ 'File', 'Open', 'Cloud' ]
File
  New
  Open
    Disk
    Cloud
```

Операція тепер — одна формула: як з'єднати вузол із **уже готовими** відповідями дітей. Це згортка дерева, рідна сестра `reduce`.

## 4. Згори чи знизу

Дані в дереві течуть двома напрямками, і багато плутанини — від їх змішування.

**Знизу вгору**: розмір, кількість, глибина. Вузол чекає на дітей. Це те, що повертають.

**Згори вниз**: відступ, шлях, успадковані права, тема. Вузол каже дітям. Це те, що передають параметром.

```js
const tree = {
  name: "company", allow: ["director"],
  children: [
    { name: "plans", children: [{ name: "2027" }] },
    { name: "payroll", deny: ["director"], allow: ["accountant"], children: [{ name: "march" }] },
  ],
};
const access = (node, inherited = new Set(), path = "") => {
  const allowed = new Set(inherited).union(new Set(node.allow ?? [])).difference(new Set(node.deny ?? []));
  const here = `${path}/${node.name}`;
  return [[here, [...allowed]], ...(node.children ?? []).flatMap((c) => access(c, allowed, here))];
};
for (const [path, who] of access(tree)) console.log(path, who);
```

```text
/company [ 'director' ]
/company/plans [ 'director' ]
/company/plans/2027 [ 'director' ]
/company/payroll [ 'accountant' ]
/company/payroll/march [ 'accountant' ]
```

Множину дозволів **копіюють** на кожному рівні. Якби змінювали спільну, правило однієї гілки просочилося б у сусідню. Саме тому CSS, контекст React і права у файловій системі описують як «успадковано згори, перекрито тут».

## 5. Два боки угоди: прозора й безпечна

Чи має листок мати метод `add`? Книга лишає вибір.

| | Прозора | Безпечна |
|---|---|---|
| `add` є | у всіх | лише у вузлів |
| Клієнт розрізняє | ні | так, коли змінює |
| Помилка «додав у файл» | під час роботи | методу немає |

Прозора обіцяє більше, ніж виконує: у файла `add` може хіба що кинути виняток, а це порушує [[03-liskov-substitution]]. Практичне правило: у спільну угоду кладіть лише те, що має сенс **для обох**. Читати (`getSize`, `render`) — спільне; змінювати склад — справа вузла.

## 6. Посилання на батька й тотожність

Часто потрібно піднятися: «у якій я папці?». Тоді вузол тримає `parent`, і тепер є **два** записи про одне: у батька — дитина, у дитини — батько. Вони мусять мінятися разом, тож робить це одне місце:

```js
class Node {
  #children = [];
  #parent = null;
  constructor(name) {
    this.name = name;
  }
  get parent() {
    return this.#parent;
  }
  get children() {
    return [...this.#children];
  }
  get path() {
    return this.#parent ? `${this.#parent.path}/${this.name}` : this.name;
  }
  add(child) {
    for (let p = this; p; p = p.#parent)
      if (p === child) throw new Error(`"${child.name}" cannot contain itself`);
    child.#parent?.remove(child);
    this.#children.push(child);
    child.#parent = this;
    return this;
  }
  remove(child) {
    const i = this.#children.indexOf(child);
    if (i < 0) return;
    this.#children.splice(i, 1);
    child.#parent = null;
  }
}
const [root, docs, old, file] = ["root", "docs", "old", "a.txt"].map((n) => new Node(n));
root.add(docs.add(file)).add(old);
old.add(file);
console.log(file.path, docs.children.length);
try {
  docs.add(root);
} catch (e) {
  console.log(e.message);
}
```

```text
root/old/a.txt 0
"root" cannot contain itself
```

Тут розв'язано одразу дві біди. Вузол не може опинитися у двох батьків: `add` спершу забирає його зі старого місця (точно так поводиться `appendChild` у DOM). І коло неможливе: перед додаванням піднімаємося до кореня й перевіряємо, чи не додаємо предка. Без цієї перевірки перший же `getSize` не скінчився б:

```js
const loopy = new Folder("loopy");
loopy.add(loopy);
try {
  loopy.getSize();
} catch (err) {
  console.log(err.name);
}
```

```text
RangeError
```

## 7. Великі дерева

**Кеш підсумків.** `getSize` кореня щоразу обходить усе. Якщо питають часто, а міняють рідко, тримають готову суму. Зміна листка тоді робить застарілими всіх **предків** — і лише їх:

```js
let computed = 0;
class Folder {
  #children = [];
  #size = null;
  parent = null;
  add(child) {
    child.parent = this;
    this.#children.push(child);
    this.changed();
    return this;
  }
  changed() {
    for (let p = this; p && p.#size !== null; p = p.parent) p.#size = null;
  }
  get size() {
    if (this.#size === null) {
      computed++;
      this.#size = this.#children.reduce((s, c) => s + c.size, 0);
    }
    return this.#size;
  }
}
class File {
  #size;
  parent = null;
  constructor(size) {
    this.#size = size;
  }
  get size() {
    return this.#size;
  }
  set size(n) {
    this.#size = n;
    this.parent?.changed();
  }
}
const file = new File(5);
const root = new Folder();
for (let i = 0; i < 100; i++) root.add(new Folder().add(new File(1)));
root.add(new Folder().add(file));
console.log(root.size, computed);
computed = 0;
file.size = 10;
console.log(root.size, computed);
```

```text
105 102
110 2
```

Перерахували дві папки зі ста двох. Цикл у `changed` спиняється, щойно натрапив на вже застарілого: вище нього всі вже позначені.

**Глибина.** Рекурсія тримає стек, тож дерево в сотні тисяч рівнів її переповнить. Тоді обходять зі своїм стеком — приклад у [visitor](visitor.md).

**Ширина.** Список на мільйон рядків не треба малювати весь: показують видиме вікно, а решту рахують із кешованих висот.

## 8. Де це живе

- **DOM**: `Element` і `Text` — обидва `Node`; `textContent` працює на будь-якому.
- **React, Vue**: компонент малює компоненти, аж до тексту.
- **Дерево коду** в Babel, ESLint, TypeScript.
- **Права**: група містить користувачів і групи.
- **Макрос** із [command](command.md): команда з команд. **Правила** зі [specification](specification.md): умова з умов. Обидва — Composite, де замість «папки» дія й умова.

Останнє спостереження найкорисніше: щойно дві речі можна **скласти в річ того самого роду**, маєте Composite, навіть якщо дерева ніхто не малював.

## Ключовий приклад: знижка на замовлення

Замовлення складається з товарів і наборів; набір має знижку й може містити набори.

**Спосіб 1. Розрізняти види на місці.**

```js
const order = [
  { price: 100 },
  { discount: 10, items: [{ price: 50 }, { discount: 50, items: [{ price: 20 }] }] },
];
let total = 0;
for (const line of order) {
  if (line.items)
    total += line.items.reduce((s, i) => s + (i.price ?? 0), 0) * (1 - line.discount / 100);
  else total += line.price;
}
console.log(total);
```

```text
145
```

Вкладений набір мовчки оцінено в нуль. Правильна відповідь 154.

**Спосіб 2. Спільна угода.**

```js
const item = (price) => ({ total: () => price });
const bundle = (discount, ...parts) => ({
  total: () => parts.reduce((s, p) => s + p.total(), 0) * (1 - discount / 100),
});
const order = bundle(0, item(100), bundle(10, item(50), bundle(50, item(20))));
console.log(order.total());
```

```text
154
```

Набір не знає, що всередині. Саме замовлення — теж набір, зі знижкою нуль.

**Спосіб 3. Дані й згортка.**

```js
const order = {
  items: [
    { price: 100 },
    { discount: 10, items: [{ price: 50 }, { discount: 50, items: [{ price: 20 }] }] },
  ],
};
const fold = (f) =>
  function go(node) {
    return f(node, node.items?.map(go));
  };
const total = fold((n, parts) =>
  parts ? parts.reduce((a, b) => a + b, 0) * (1 - (n.discount ?? 0) / 100) : n.price,
);
const goods = fold((n, parts) => (parts ? parts.reduce((a, b) => a + b, 0) : 1));
console.log(total(order), goods(order));
```

```text
154 3
```

**Урок:** помилка першого способу — не в неуважності, а в тому, що в ньому глибину записано **кодом** (один цикл — один рівень). Рекурсивні дані потребують рекурсивної обробки, хоч методами, хоч функцією.

## Кілька способів зрозуміти

- **Матрьошки з кількома всередині.** Питання до кожної однакове, розмір неважливий.
- **Армія.** Наказ взводу й наказ дивізії звучать однаково; далі кожен передає своїм.
- **Рекурсивне означення.** `T = листок | список T`.
- **Алгебра.** Операція, що бере кілька `T` і дає `T`. Сума чисел — число; група фігур — фігура.

## Передбачте

**1.** Порожня папка: що мають повернути `size`, `depth`, «чи всі файли текстові»?

*Міркування:* 0; 1 (сама папка); **так** — про порожню множину правдиве будь-яке «всі» (`[].every(…)` дає `true`). Якщо «так» тут дивує, перевіряйте порожність окремо.

**2.** Той самий об'єкт файла додали у дві папки (без перевірки батька). Що буде з розміром кореня?

*Міркування:* файл порахують двічі. Це вже не дерево, а граф без кіл. Інколи так і треба (ярлики), але тоді «розмір» треба означити наново.

**3.** Вузол видаляє себе під час `for (const c of this.#children)`. Чим ризикуємо?

*Міркування:* масив зсунувся, і наступну дитину пропустять. Ідіть по копії.

```js
const kids = ["a", "b", "c"];
const visited = [];
for (const k of kids) { visited.push(k); if (k === "a") kids.splice(0, 1); }
console.log(visited, Math.max(0, ...[]), [].every(Boolean));
```

```text
[ 'a', 'c' ] 0 true
```

## Типові помилки

- **Перевірка виду в клієнті**: `if (node instanceof Folder)` для того, що мало б бути в угоді.
- **Глибина, зашита циклами.**
- **Коло**, яке ніхто не заборонив.
- **Два батьки** в одного вузла.
- **`Math.max(...порожній)`** дає `-Infinity`: додавайте нуль.
- **Змінювана річ, передана вниз** спільною для всіх гілок.
- **Угода, що росте** заради одного виду вузлів.

## Шпаргалка

- Означення містить саме себе — це Composite.
- Листок відповідає сам, вузол питає дітей і збирає.
- Повертають знизу вгору, передають згори вниз (копією).
- `add` — лише у вузлів; перевіряйте коло й старого батька.
- Генератор із `yield*` робить дерево послідовністю; згортка — формулою.
- Кеш підсумків: зміна позначає предків.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Наведіть три рекурсивні означення з програмування, крім папок.

**2.** Які дані у файловому менеджері йдуть знизу вгору, а які згори вниз?

**3.** Чому `add` не варто давати листкові?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const node = (n, ...kids) => ({ n, *[Symbol.iterator]() { for (const k of kids) yield* k; yield this.n; } });
console.log([...node("a", node("b", node("c")), node("d"))].join(""));
```

**5.** Меню з трьома рівнями малює кожен пункт, питаючи `isEnabled()` у всіх предків. Чим це погано і як інакше?

**6.** У якому випадку дерево краще зберігати плоским списком `{ id, parentId }`?

### Рівень 3. Написати

**7.** Дерево з плоского списку, з помилкою на сиріт і кола.

**8.** Обхід у ширину й обхід углиб одним генератором, що різняться лише тим, звідки беруть наступного.

**9.** Композит перевірок форми: `field`, `group`, `all`, що повертає шляхи всіх помилок.

### Відповіді

1. JSON-значення (число, рядок або масив чи об'єкт **значень**); інструкція (`if` містить інструкції); компонент інтерфейсу; вираз; проміс, виконаний промісом.

2. Вгору: розмір, кількість, дата найновішої зміни. Вниз: шлях, права, відступ, фільтр показу.

3. Він може лише кинути виняток, тобто угода обіцяла те, чого немає. Ліпше, щоб методу не було.

4. `cbda`: спершу діти, потім сам вузол — це обхід «після».

5. Кожен пункт проходить шлях до кореня, тобто ту саму роботу повторюють. Передавайте «увімкнено» згори вниз параметром: батько вимкнений — дітям уже кажуть `false`.

6. Коли зберігають у базі, часто переносять гілки або завантажують частинами: перенесення — зміна одного поля. Для обходу його збирають у дерево.

7. Один із розв'язків:

   ```js
   const toTree = (rows) => {
     const nodes = new Map(rows.map((r) => [r.id, { ...r, children: [] }]));
     const roots = [];
     for (const node of nodes.values()) {
       if (node.parentId == null) {
         roots.push(node);
         continue;
       }
       const parent = nodes.get(node.parentId);
       if (!parent) throw new Error(`${node.id}: no parent ${node.parentId}`);
       parent.children.push(node);
     }
     const size = (n) => 1 + n.children.reduce((s, c) => s + size(c), 0);
     const reached = roots.reduce((s, r) => s + size(r), 0);
     if (reached !== rows.length) throw new Error(`${rows.length - reached} rows form a cycle`);
     return roots;
   };
   console.log(
     JSON.stringify(
       toTree([
         { id: 2, parentId: 1 },
         { id: 1, parentId: null },
         { id: 3, parentId: 2 },
       ]).map(function short(n) {
         return [n.id, ...n.children.map(short)];
       }),
     ),
   );
   for (const rows of [
     [{ id: 1, parentId: 9 }],
     [{ id: 1 }, { id: 2, parentId: 3 }, { id: 3, parentId: 2 }],
   ]) {
     try {
       toTree(rows);
     } catch (e) {
       console.log(e.message);
     }
   }
   ```

   ```text
   [[1,[2,[3]]]]
   1: no parent 9
   2 rows form a cycle
   ```

   Коло недосяжне з коренів, тож його видно за різницею в кількості.

8. Один із розв'язків:

   ```js
   function* walk(root, { breadth = false } = {}) {
     const waiting = [root];
     while (waiting.length) {
       const node = breadth ? waiting.shift() : waiting.pop();
       yield node.n;
       const kids = node.kids ?? [];
       waiting.push(...(breadth ? kids : kids.toReversed()));
     }
   }
   const tree = { n: "a", kids: [{ n: "b", kids: [{ n: "d" }] }, { n: "c", kids: [{ n: "e" }] }] };
   console.log([...walk(tree)].join(""), [...walk(tree, { breadth: true })].join(""));
   ```

   ```text
   abdce abcde
   ```

   Стек дає глибину, черга — ширину; решта однакова. Для великих дерев `shift` замінюють на індекс голови.

9. Один із розв'язків:

   ```js
   const field =
     (test, message) =>
     (value, path = []) =>
       test(value) ? [] : [{ path: path.join("."), message }];
   const all =
     (...checks) =>
     (value, path) =>
       checks.flatMap((c) => c(value, path));
   const group =
     (shape) =>
     (value, path = []) =>
       Object.entries(shape).flatMap(([k, check]) => check(value?.[k], [...path, k]));
   const listOf =
     (check) =>
     (value, path = []) =>
       Array.isArray(value)
         ? value.flatMap((v, i) => check(v, [...path, i]))
         : [{ path: path.join("."), message: "not a list" }];
   const text = field((v) => typeof v === "string" && v !== "", "required");
   const order = group({
     customer: group({
       name: text,
       phone: all(
         text,
         field((v) => /^\+\d+$/.test(v), "bad phone"),
       ),
     }),
     lines: listOf(group({ count: field((n) => n > 0, "must be positive") })),
   });
   console.log(order({ customer: { name: "", phone: "123" }, lines: [{ count: 1 }, { count: 0 }] }));
   ```

   ```text
   [
     { path: 'customer.name', message: 'required' },
     { path: 'customer.phone', message: 'bad phone' },
     { path: 'lines.1.count', message: 'must be positive' }
   ]
   ```

   Перевірка поля, групи й списку мають один виклик `(value, path) → помилки`, тому вкладаються як завгодно.
