# Memento — патерн «знімок стану»

## 1. Що таке Memento

Memento — поведінковий патерн: об'єкт віддає **знімок** свого стану, за яким його можна повернути, але нутрощів при цьому не показує. Хто зберігає знімок, не знає, що в ньому.

Коли корисно: скасування, чернетки й автозбереження, збереження гри, відкочування при помилці.

Пов'язані нотатки: [command](command.md), [prototype](prototype.md), [[02 Незмінні дані й лінзи]], [[Патерни — зміст]].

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

## 4. Знімок чи команда

| | Memento | [Command](command.md) |
|---|---|---|
| Зберігає | стан цілком | що зроблено |
| Скасувати | просто повернути | написати `undo` для кожної дії |
| Пам'ять | більше | менше |
| Показати «що змінилося» | порівнювати | видно |
| Кілька людей разом | ні: зітре чуже | так |

Часто поєднують: знімок кожні сто дій, а між ними — дії. Так працюють і журнали баз даних.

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

## Підсумок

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
