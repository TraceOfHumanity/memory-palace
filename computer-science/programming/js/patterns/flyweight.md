# Flyweight — патерн «спільне для багатьох»

## 1. Що таке Flyweight

Flyweight — структурний патерн: коли об'єктів дуже багато і вони повторюють ті самі дані, спільну частину тримають **один раз**, а кожен об'єкт лише посилається на неї.

Коли корисно: сотні тисяч дерев на карті, клітинок таблиці, літер у редакторі, частинок у грі. Для тисячі об'єктів — не потрібно.

Пов'язані нотатки: [factory](factory.md), [singleton](singleton.md), [[02 Незмінні дані й лінзи]], [[Патерни — зміст]].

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
const forest = Array.from({ length: 10000 }, (_, i) => ({ x: i % 100, y: Math.floor(i / 100), kind: treeKind(i % 3 ? "oak" : "pine", "green", "bark.png") }));
console.log(forest.length, kinds.size, forest[1].kind === forest[2].kind);
```

```text
10000 2 true
```

Фабрика з `Map` гарантує, що однакові — це **той самий** об'єкт. Заморозка обов'язкова: змінивши спільне, змінили б усі дерева.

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
const copies = measure((_, i) => ({ x: i, kind: { name: "oak", colors: ["green", "brown"], size: { w: 10, h: 20 } } }));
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

## 4. Де це вже працює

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

## 5. Крайній випадок: без об'єктів

Коли полів мало і це числа, найдешевше — типізовані масиви: «структура масивів» замість «масиву структур».

```js
const createParticles = (n) => {
  const x = new Float32Array(n);
  const speed = new Float32Array(n).fill(2);
  return { x, step: (dt) => { for (let i = 0; i < n; i++) x[i] += speed[i] * dt; }, bytes: x.byteLength + speed.byteLength };
};
const p = createParticles(1000);
p.step(0.5);
console.log(p.x[999], p.bytes);
```

```text
1 8000
```

## 6. Небезпеки

- **Реєстр росте.** `Map` тримає об'єкти вічно. Якщо варіантів необмежено, потрібна межа або `WeakRef`.
- **Код складніший.** Без вимірів — зайва робота.
- **Ключ.** Конкатенація `a + b` сплутає `"ab" + "c"` і `"a" + "bc"`.

## Підсумок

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
