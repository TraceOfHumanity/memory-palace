# Flyweight — патерн «спільне для багатьох»

Роман на мільйон літер. Якщо кожна літера — об'єкт зі шрифтом, розміром, кольором і малюнком, книжка займе гігабайт. Але шрифтів у ній три, а кольорів два. Мільйон разів повторено ту саму дюжину поєднань. Flyweight помічає повтор і лишає одну копію, а в кожній літері — тільки те, що справді її власне.

Пов'язані нотатки: [factory](factory.md), [singleton](singleton.md), [prototype](prototype.md), [[02 Незмінні дані й лінзи]], [[05.2-memory-leaks]], [[03.1-hidden-classes]], [[Патерни — зміст]].

---

## 1. Що таке Flyweight

Flyweight — структурний патерн: коли об'єктів дуже багато і вони повторюють ті самі дані, спільну частину тримають **один раз**, а кожен об'єкт лише посилається на неї.

Це патерн про **пам'ять**, єдиний такий у класичному наборі. Решта робить код зрозумілішим; цей робить його складнішим заради місця. Тому й правило інше: його застосовують не «за ознаками в коді», а після виміру.

Англійська назва — найлегша вага в боксі: об'єкт стає таким легким, що їх можна мати мільйони.

## 2. Спільне й власне

- **Внутрішній** стан — однаковий у багатьох і незмінний: вид дерева, картинка, колір.
- **Зовнішній** — свій у кожного: координати, вік.

```js
const kinds = new Map();
const treeKind = (name, color, texture) => {
  const key = JSON.stringify([name, color, texture]);
  if (!kinds.has(key)) kinds.set(key, Object.freeze({ name, color, texture }));
  return kinds.get(key);
};
const forest = Array.from({ length: 10000 }, (_, i) => ({
  x: i % 100,
  y: Math.floor(i / 100),
  kind: treeKind(i % 3 ? "oak" : "pine", "green", "bark.png"),
}));
console.log(forest.length, kinds.size, forest[1].kind === forest[2].kind);
```

```text
10000 2 true
```

Фабрика з `Map` гарантує, що однакові — це **той самий** об'єкт. Заморозка обов'язкова: змінивши спільне, змінили б усі дерева.

Як вирішити, куди віднести поле? Спитайте: **чи стане це іншим деревом, якщо поле змінити?** Пересунули — те саме дерево в іншому місці: зовнішнє. Інша порода — інший вид: внутрішнє. Проміжний випадок — вік, що впливає на висоту: тримайте вік зовнішнім, а висоту **обчислюйте** з виду й віку.

Оскільки спільний об'єкт нічого не знає про окреме дерево, зовнішнє передають йому в кожен виклик: `kind.draw(x, y)`, а не `tree.draw()`.

## 3. Скільки заощаджено

`mem.mjs`

```js
const n = 200000;
const kind = { name: "oak", colors: ["green", "brown"], size: { w: 10, h: 20 } };
const measure = (make) => {
  gc();
  const before = process.memoryUsage().heapUsed;
  const list = Array.from({ length: n }, make);
  gc();
  return (process.memoryUsage().heapUsed - before) / list.length;
};
const copies = measure((_, i) => ({
  x: i,
  kind: { name: "oak", colors: ["green", "brown"], size: { w: 10, h: 20 } },
}));
const shared = measure((_, i) => ({ x: i, kind }));
console.log(shared < 50, copies > shared * 3);
```

```bash
node --expose-gc mem.mjs
```

```text
true true
```

Спершу поміряйте. Однакові **рядкові літерали** рушій і так зберігає раз, тож виграш дають вкладені об'єкти й масиви.

Звідки береться виграш, можна прикинути без запуску. Об'єкт у V8 — це заголовок (прихована форма, посилання на додаткові поля й елементи) та по комірці на поле; масив має свій об'єкт і ще один під елементи. Вид дерева з прикладу — чотири таких речі, разом близько 120 байтів на кожну копію. Спільний вид коштує кожному дереву одне посилання: у Node це 8 байтів, у Chrome, де посилання стиснуті, — 4.

Важливо, **що саме** повторюється:

```js
const n = 100000;
const grow = (make) => {
  gc();
  const before = process.memoryUsage().heapUsed;
  const list = Array.from({ length: n }, (_, i) => make(i));
  gc();
  const perItem = (process.memoryUsage().heapUsed - before) / n;
  return list.length && Math.round(perItem / 10) * 10;
};
grow((i) => ({ id: i }));
console.log(
  "literal string:",
  grow((i) => ({ id: i, kind: "oak tree with green leaves" })),
);
console.log(
  "built string:  ",
  grow((i) => ({ id: i, kind: ["oak tree", "green", `leaves ${i % 3}`].join(" ") })),
);
console.log(
  "nested object: ",
  grow((i) => ({ id: i, kind: { name: "oak", color: "green" } })),
);
```

```text
literal string: 50
built string:   90
nested object:  90
```

Літерал у коді вже спільний: рушій зберіг його раз, і поле коштує одне посилання. А рядки, **зібрані** під час роботи (розібраний JSON, склеювання, зрізи), — щоразу нові, хоч і однакові на вигляд. Тому мільйон рядків із файла, де в колонці «місто» лише двадцять різних значень, — найчастіше місце для цього патерну.

## 4. Спільні рядки й записи: інтернування

Для значень, які лише порівнюють і читають, Flyweight зветься **інтернуванням**, і це одна `Map`:

```js
const createInterner = () => {
  const pool = new Map();
  return (text) => pool.get(text) ?? (pool.set(text, text), text);
};
const n = 200000;
const cities = ["Kyiv", "Lviv", "Odesa", "Kharkiv"];
const heap = () => {
  gc();
  return process.memoryUsage().heapUsed;
};
const load = (keep) =>
  Array.from({ length: n }, (_, i) => ({
    id: i,
    city: keep(`${cities[i % 4]}, Ukraine, region ${i % 20}`.toUpperCase()),
  }));
load((x) => x);
const start = heap();
const plain = load((x) => x);
const middle = heap();
const interned = load(createInterner());
const end = heap();
console.log(
  plain.length === interned.length,
  "times smaller:",
  ((middle - start) / (end - middle)).toFixed(1),
);
```

```text
true times smaller: 1.9
```

Є й друга вигода. Якщо однакові записи — **той самий** об'єкт, порівняння стає миттєвим: `a === b` замість обходу полів, і об'єкт годиться ключем для `Map`. Для записів ключем пулу служить рядок з усіх полів у сталому порядку.

## 5. Реєстр, що забуває

Пул тримає все, що колись роздав. Якщо видів двадцять — байдуже. Якщо ключ містить те, що вводить користувач, пул росте вічно, і економія стає витоком. Вихід — слабкі посилання: пул пам'ятає об'єкт, лише поки ним користується хтось іще.

```js
const createWeakPool = (make) => {
  const refs = new Map();
  const cleanup = new FinalizationRegistry((key) => { if (!refs.get(key)?.deref()) refs.delete(key); });
  return {
    get(key) {
      const alive = refs.get(key)?.deref();
      if (alive) return alive;
      const value = Object.freeze(make(key));
      refs.set(key, new WeakRef(value));
      cleanup.register(value, key);
      return value;
    },
    get size() { return refs.size; },
  };
};
const pool = createWeakPool((key) => ({ key }));
const kept = pool.get("oak");
for (let i = 0; i < 1000; i++) pool.get(`temporary ${i}`);
console.log("shared:", pool.get("oak") === kept, "size:", pool.size);
await new Promise((r) => setTimeout(r, 10));
gc();
await new Promise((r) => setTimeout(r, 50));
console.log("size after collection:", pool.size);
```

```text
shared: true size: 1001
size after collection: 1
```

Коли саме прийде збирач, мова не обіцяє: тут його покликано навмисно. Тому на `FinalizationRegistry` не можна покладати нічого обов'язкового, лише прибирання. Простіший шлях — пул, що живе стільки, скільки документ: закрили документ — викинули пул цілком.

## 6. Де це вже працює

| Де | Спільне |
|---|---|
| методи класу | один `prototype` на всі екземпляри |
| `Symbol.for("x")` | реєстр символів |
| приховані класи V8 | форма об'єкта |
| `<symbol>` і `<use>` в SVG | один малюнок |
| делегування подій | один обробник на тисячу рядків |

```js
class A {
  shared() {}
  own = () => {};
}
const [a, b] = [new A(), new A()];
console.log(a.shared === b.shared, a.own === b.own, Symbol.for("x") === Symbol.for("x"));
```

```text
true false true
```

Стрілка в полі створює **нову** функцію на кожен екземпляр. Для мільйона об'єктів це помітно.

## 7. Крайній випадок: без об'єктів

Коли полів мало і це числа, найдешевше — типізовані масиви: «структура масивів» замість «масиву структур».

```js
const createParticles = (n) => {
  const x = new Float32Array(n);
  const speed = new Float32Array(n).fill(2);
  return {
    x,
    step: (dt) => {
      for (let i = 0; i < n; i++) x[i] += speed[i] * dt;
    },
    bytes: x.byteLength + speed.byteLength,
  };
};
const p = createParticles(1000);
p.step(0.5);
console.log(p.x[999], p.bytes);
```

```text
1 8000
```

## 8. Flyweight, пул, кеш, singleton

Усі чотири «повертають наявне замість нового», і їх плутають.

| | Скільки користувачів в об'єкта одночасно | Навіщо | Можна міняти |
|---|---|---|---|
| **Flyweight** | багато | пам'ять | ні |
| Пул об'єктів | один, потім повертає | дороге створення (з'єднання) | так, із очищенням |
| Кеш | багато | час обчислення | ні, але старіє |
| [Singleton](singleton.md) | усі | єдиний ресурс | зазвичай так |

Пул звичайних об'єктів у JavaScript майже ніколи не потрібен: короткоживучі об'єкти збирач прибирає дуже дешево, а пул переводить їх у довгоживучі. Пули виправдані для з'єднань, воркерів і великих буферів.

## 9. Небезпеки

- **Реєстр росте.** `Map` тримає об'єкти вічно. Якщо варіантів необмежено, потрібна межа або `WeakRef`.
- **Код складніший.** Без вимірів — зайва робота.
- **Ключ.** Конкатенація `a + b` сплутає `"ab" + "c"` і `"a" + "bc"`.

## Ключовий приклад: таблиця на 200 000 клітинок зі стилями

Клітинка має значення й стиль: жирність, колір, вирівнювання. Різних стилів — десяток.

**Спосіб 1. Стиль у кожній клітинці.**

```js
const cells = Array.from({ length: 200000 }, (_, i) => ({
  value: i,
  style: { bold: i % 10 === 0, color: "black", align: "right" },
}));
cells[0].style.color = "red";
console.log(new Set(cells.map((c) => c.style)).size, cells[10].style.color);
```

```text
200000 black
```

Двісті тисяч об'єктів стилю. Міняти один безпечно.

**Спосіб 2. Спільні стилі.**

```js
const styles = new Map();
const style = (s) => {
  const full = { bold: false, color: "black", align: "right", ...s };
  const key = JSON.stringify([full.bold, full.color, full.align]);
  if (!styles.has(key)) styles.set(key, Object.freeze(full));
  return styles.get(key);
};
const cells = Array.from({ length: 200000 }, (_, i) => ({ value: i, style: style({ bold: i % 10 === 0 }) }));
cells[0] = { ...cells[0], style: style({ ...cells[0].style, color: "red" }) };
console.log(styles.size, cells[0].style.color, cells[10].style.color);
```

```text
3 red black
```

Три стилі на всю таблицю. «Зробити червоним» означає взяти **інший** стиль, а не перефарбувати спільний.

**Спосіб 3. Номери стилів у типізованому масиві.**

```js
const palette = [
  { bold: false, color: "black" },
  { bold: true, color: "black" },
  { bold: true, color: "red" },
];
const styleOf = Uint8Array.from({ length: 200000 }, (_, i) => (i % 10 === 0 ? 1 : 0));
styleOf[0] = 2;
const bold = styleOf.reduce((n, id) => n + (palette[id].bold ? 1 : 0), 0);
console.log(styleOf.byteLength, palette[styleOf[0]].color, bold);
```

```text
200000 red 20000
```

Один байт на клітинку. Саме так зберігають файли електронних таблиць: список стилів і номер у кожній клітинці.

**Урок:** спершу відділіть спільне від власного (спосіб 2) — це вже дає головний виграш і не псує коду. Номери замість посилань беріть, коли рахунок іде на мільйони.

## Кілька способів зрозуміти

- **Друкарські літери.** Одна металева «а» на весь наклад; на сторінці — лише місце, де її притиснули.
- **Нормалізація таблиці.** Замість назви міста в кожному рядку — ключ у таблицю міст. Flyweight — зовнішній ключ у пам'яті.
- **Палітра зображення.** Піксель зберігає номер кольору, а не сам колір.
- **Посилання замість копії.** Весь патерн — рішення, де поставити стрілку, а де значення.

## Передбачте

**1.** Спільний `kind` не заморожено, і хтось написав `tree.kind.color = "red"`. Скільки дерев почервоніє?

*Міркування:* усі цього виду, а помітять це в іншому місці програми. `Object.freeze` робить із цього помилку (в строгому режимі) просто там, де її зробили.

**2.** `JSON.parse` прочитав 100 000 записів зі словом `"active"` у полі `status`. Скільки рядків у пам'яті?

*Міркування:* не обіцяно нічим. Короткі значення рушій часто зводить до одного сам, довгі — ні. Отже, міряти на своїх даних, а не вгадувати.

**3.** Після `structuredClone(forest)` чи лишиться вид спільним?

*Міркування:* так, усередині копії: алгоритм пам'ятає, що вже бачив об'єкт, і спільне посилання збережеться. А `JSON.parse(JSON.stringify(forest))` зробить окрему копію на кожне дерево.

```js
const kind = { name: "oak" };
const forest = [{ kind }, { kind }];
const a = structuredClone(forest);
const b = JSON.parse(JSON.stringify(forest));
console.log(a[0].kind === a[1].kind, b[0].kind === b[1].kind);
```

```text
true false
```

## Типові помилки

- **Застосувати без виміру** до кількох тисяч об'єктів.
- **Змінне спільне.**
- **Зовнішній стан у спільному об'єкті**: `kind.x = tree.x; kind.draw()` — працює, доки не з'явиться другий, хто малює.
- **Ключ, що сплутує значення**: склеювання без роздільника.
- **Пул без межі** для введеного користувачем.
- **Економити на рядкових літералах**, які й так спільні.

## Шпаргалка

- Спільне незмінне — один раз, власне — у кожного.
- Роздає фабрика з `Map`.
- Лише для десятків тисяч об'єктів і після вимірів.
- Далі — типізовані масиви.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Шаховий застосунок: що спільне, а що власне у фігури?

**2.** Чим відрізняється від [Singleton](singleton.md)?

**3.** Чому спільне має бути незмінним?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const grid = Array(2).fill({ alive: false });
grid[0].alive = true;
console.log(grid[1].alive);
```

**5.** Реєстр має мільйон записів на два мільйони об'єктів. Чи є користь?

**6.** Чи допоможе патерн, якщо список на екрані гальмує через 50 000 вузлів DOM?

### Рівень 3. Написати

**7.** Текст зі стилями: спільні стилі й проміжки замість стилю на літеру.

**8.** Реєстр, що не заважає збирачеві сміття.

### Відповіді

1. Спільне — вид, колір, картинка, правила ходу; власне — клітинка.

2. Спільних об'єктів кілька — по одному на **різновид**, і вони незмінні.

3. Зміна для одного стане зміною для всіх.

4. `true` — `fill` поклав той самий об'єкт у всі клітинки: спільне, яке мало бути власним.

5. Майже ні: спільного мало, а `Map` теж коштує пам'яті.

6. Не він: треба малювати лише видиме (віртуалізація) й повторно використовувати вузли.

7. Один з розв'язків:

   ```js
   const createText = (text) => {
     const styles = new Map();
     const runs = [];
     const style = (s) => {
       const key = JSON.stringify(Object.entries(s).toSorted());
       if (!styles.has(key)) styles.set(key, Object.freeze({ ...s }));
       return styles.get(key);
     };
     return {
       mark: (from, to, s) => runs.push({ from, to, style: style(s) }),
       at: (i) => Object.assign({}, ...runs.filter((r) => r.from <= i && i < r.to).map((r) => r.style)),
       count: () => [runs.length, styles.size],
     };
   };
   const t = createText("Hello, world");
   t.mark(0, 5, { bold: true, size: 12 });
   t.mark(7, 12, { size: 12, bold: true });
   t.mark(3, 9, { italic: true });
   console.log(t.at(4), t.at(6), t.count());
   ```

   ```text
   { bold: true, size: 12, italic: true } { italic: true } [ 3, 2 ]
   ```

8. Один з розв'язків:

   ```js
   const intern = (create) => {
     const refs = new Map();
     const cleanup = new FinalizationRegistry((key) => { if (!refs.get(key)?.deref()) refs.delete(key); });
     return (key) => {
       const alive = refs.get(key)?.deref();
       if (alive) return alive;
       const value = create(key);
       refs.set(key, new WeakRef(value));
       cleanup.register(value, key);
       return value;
     };
   };
   const icon = intern((name) => ({ name, pixels: new Uint8Array(16) }));
   console.log(icon("star") === icon("star"), icon("star") === icon("moon"));
   ```

   ```text
   true false
   ```
   Коли іконка нікому не потрібна, збирач її прибере, а реєстр забуде ключ.
