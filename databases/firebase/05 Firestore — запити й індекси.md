# Firestore — запити й індекси

Запит Firestore — фільтри за полями, сортування, обмеження і курсори над однією колекцією або групою колекцій з однаковим іменем. Кожен запит у хмарі обслуговує індекс, тому час відповіді залежить від розміру результату, а не від розміру колекції. Нотатка пояснює оператори `where`, як працюють відсутні поля й `null`, порядок значень різних типів, `orderBy` і `limit`, складені фільтри `or` і `and`, кілька нерівностей, курсори й посторінкову навігацію, `collectionGroup`, агрегації `count`, `sum`, `average`, одиночні й складені індекси, файл `firestore.indexes.json`, винятки з індексації і межі запитів.

Пов'язані нотатки: [[04 Firestore — модель даних і запис|Firestore — модель даних і запис]], [[07 Firestore — реальний час і офлайн|Firestore — реальний час і офлайн]], [[15 Моделювання даних і вартість|Моделювання даних і вартість]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти запити Firestore

### Запит — прохід по відсортованому списку

Індекс — відсортований список пар «значення поля → шлях документа». Запит `where('price', '>', 5)` знаходить у списку за `price` першу позицію з `> 5` і читає підряд. Тому Firestore вміє лише те, що зводиться до одного або кількох суцільних відрізків індексу: рівність, діапазон, «один з». `LIKE '%lamp%'`, `JOIN` і довільних функцій над полями немає.

### Запит — ціна, яку видно заздалегідь

Час і вартість запиту пропорційні кількості повернених документів: запит, що повертає 10 документів з колекції в мільйон, коштує 10 читань і виконується так само швидко, як із колекції в сотню. Протилежність SQL, де повільний запит з повним скануванням можна написати випадково. Firestore просто не дозволить запит, для якого немає індексу.

### Запит — фільтр, а не обчислення

Firestore фільтрує й сортує, але не перетворює дані: немає `GROUP BY`, обчислюваних полів, з'єднань. Агрегації обмежені `count`, `sum`, `average`. Усе інше обчислюють заздалегідь — при записі (денормалізація, лічильники, функції) — так, щоб потрібний результат лежав у полях і читався простим запитом.

### Ключовий приклад чотирма способами

Файл `products.mjs` наповнює колекцію і використовується в усіх прикладах нотатки:

```js
import { db } from './client.mjs';
import { collection, doc, setDoc } from 'firebase/firestore';

export const products = collection(db, 'products');

const data = {
  lamp: { name: 'Lamp', price: 25, category: 'home', tags: ['light', 'desk'], stock: 3 },
  chair: { name: 'Chair', price: 120, category: 'home', tags: ['desk'], stock: 0 },
  pen: { name: 'Pen', price: 2, category: 'office', tags: ['write'], stock: 100 },
  ink: { name: 'Ink', price: 8, category: 'office', stock: 10 },
  mug: { name: 'Mug', price: 8, category: null, tags: [], stock: 5 },
  box: { name: 'Box', category: 'office', stock: 1 },
};

for (const [id, fields] of Object.entries(data)) await setDoc(doc(products, id), fields);

export const ids = snapshot => snapshot.docs.map(d => d.id).join(',');
```

Одне питання — «недорогі товари» — чотирма запитами:

```js
import { products, ids } from './products.mjs';
import { query, where, orderBy, limit, getDocs, getCountFromServer } from 'firebase/firestore';

console.log('filter:   ', ids(await getDocs(query(products, where('price', '<', 10)))));
console.log('sorted:   ', ids(await getDocs(query(products, orderBy('price'), limit(3)))));
console.log('combined: ', ids(await getDocs(query(products, where('price', '<', 10), where('stock', '>', 0), orderBy('price', 'desc')))));
console.log('count:    ', (await getCountFromServer(query(products, where('price', '<', 10)))).data().count);
```

```text
filter:    pen,ink,mug
sorted:    pen,ink,mug
combined:  ink,mug,pen
count:     3
```

1. **Фільтр** `price < 10` повернув три товари в порядку `price`: нерівність неявно сортує за своїм полем. `box` без ціни не потрапив — документи без поля не входять в індекс за цим полем.
2. **Сортування з лімітом** — три найдешевші. Знову без `box`: `orderBy('price')` теж відкидає документи без поля.
3. **Комбінація** двох нерівностей і явного сортування — у хмарі для неї потрібен складений індекс.
4. **Підрахунок** не завантажує документи: сервер рахує записи індексу.

## 2. Оператори `where`

| Оператор | Значення | Що повертає |
|---|---|---|
| `==` | Будь-яке | Рівні; `== null` — поля зі значенням `null` |
| `!=` | Будь-яке | Не рівні; без документів, де поля немає або воно `null` |
| `<`, `<=`, `>`, `>=` | Того ж типу | Діапазон у межах одного типу |
| `array-contains` | Елемент | Масив містить елемент |
| `array-contains-any` | Масив до 30 | Масив містить хоч один |
| `in` | Масив до 30 | Поле дорівнює одному зі значень |
| `not-in` | Масив до 10 | Поле не дорівнює жодному; без відсутніх і `null` |

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';

const run = async (label, ...filters) => console.log(label.padEnd(16), ids(await getDocs(query(products, ...filters))));

await run('== home', where('category', '==', 'home'));
await run('!= home', where('category', '!=', 'home'));
await run('== null', where('category', '==', null));
await run('not-in [home]', where('category', 'not-in', ['home']));
await run('in [2, 8]', where('price', 'in', [2, 8]));
await run('contains desk', where('tags', 'array-contains', 'desk'));
await run('any desk/write', where('tags', 'array-contains-any', ['desk', 'write']));
await run('map field', where('stock', '>=', 10));
```

```text
== home          chair,lamp
!= home          box,ink,pen
== null          mug
not-in [home]    box,ink,pen
in [2, 8]        ink,mug,pen
contains desk    chair,lamp
any desk/write   chair,lamp,pen
map field        ink,pen
```

Документ без фільтрованого поля не потрапляє в жоден результат за цим полем, навіть `!=`. Якщо поле важливе для запитів, його пишуть завжди — з `null` або значенням за замовчуванням.

### Порядок значень різних типів

Порівняння й сортування працюють у межах типу, а між типами діє фіксований порядок:

```js
import { db } from './client.mjs';
import { collection, doc, setDoc, query, orderBy, where, getDocs } from 'firebase/firestore';

const mixed = collection(db, 'mixed');
const values = { a: 'text', b: 3, c: null, d: true, e: [1], f: { k: 1 }, g: new Date(0), h: NaN };
for (const [id, v] of Object.entries(values)) await setDoc(doc(mixed, id), { v });

const order = (await getDocs(query(mixed, orderBy('v')))).docs.map(d => `${d.id}:${d.get('v') === null ? 'null' : d.get('v').constructor.name}`);
console.log(order.join(' '));
console.log('v > 0:', (await getDocs(query(mixed, where('v', '>', 0)))).docs.map(d => d.id));
```

```text
c:null d:Boolean h:Number b:Number g:Timestamp a:String e:Array f:Object
v > 0: [ 'b' ]
```

`null` < булеві < числа (`NaN` перед усіма) < мітки часу < рядки < байти < посилання < геоточки < масиви < map. Тому `where('v', '>', 0)` не поверне рядків: діапазон обмежено типом значення порівняння. Поле, що в різних документах має різні типи, — джерело тихих помилок у запитах.

### Префіксний пошук

Повнотекстового пошуку немає. Пошук за початком рядка — діапазон:

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';

const prefix = 'P';
console.log(ids(await getDocs(query(products, where('name', '>=', prefix), where('name', '<', prefix + '\uf8ff')))));
```

```text
pen
```

Він чутливий до регістру, тож поруч зберігають `nameLower`. Для справжнього пошуку — Algolia, Typesense, Elastic через розширення, або векторний пошук Firestore для семантичного.

## 3. `orderBy`, `limit`, `limitToLast`

```js
import { products, ids } from './products.mjs';
import { query, orderBy, limit, limitToLast, getDocs } from 'firebase/firestore';

console.log('no order:    ', ids(await getDocs(products)));
console.log('price asc:   ', ids(await getDocs(query(products, orderBy('price')))));
console.log('top 2:       ', ids(await getDocs(query(products, orderBy('price', 'desc'), limit(2)))));
console.log('last 2:      ', ids(await getDocs(query(products, orderBy('price'), limitToLast(2)))));
console.log('two fields:  ', ids(await getDocs(query(products, orderBy('price'), orderBy('name', 'desc')))));
try {
  await getDocs(query(products, limitToLast(2)));
} catch (e) {
  console.log(e.code);
}
```

```text
no order:     box,chair,ink,lamp,mug,pen
price asc:    pen,ink,mug,lamp,chair
top 2:        chair,lamp
last 2:       lamp,chair
two fields:   pen,mug,ink,lamp,chair
unimplemented
```

- Без `orderBy` документи йдуть за ID.
- `orderBy` за полем відкидає документи без поля.
- За однакових значень порядок визначає наступний `orderBy`, а потім ID документа (`__name__`).
- `limitToLast` бере останні N і повертає їх у прямому порядку; без `orderBy` не працює.

## 4. Складені фільтри і кілька нерівностей

```js
import { products, ids } from './products.mjs';
import { query, where, or, and, orderBy, getDocs } from 'firebase/firestore';

console.log('or:          ', ids(await getDocs(query(products, or(where('price', '<', 5), where('stock', '==', 0))))));
console.log('and/or:      ', ids(await getDocs(query(products, and(where('category', '==', 'home'), or(where('stock', '==', 0), where('price', '<', 30)))))));
console.log('2 ranges:    ', ids(await getDocs(query(products, where('price', '>', 5), where('stock', '>', 2)))));
console.log('range+order: ', ids(await getDocs(query(products, where('price', '>', 5), orderBy('stock')))));
```

```text
or:           pen,chair
and/or:       lamp,chair
2 ranges:     mug,ink,lamp
range+order:  chair,lamp,mug,ink
```

- `or` — диз'юнкція; разом з `and` дає довільну формулу. Сервер розкладає її в нормальну диз'юнктивну форму, і та має бути не більшою за 30 диз'юнкцій.
- Нерівності за кількома полями дозволено (до 10 полів). Неявне сортування — за полями нерівностей в алфавітному порядку їхніх назв, тому в `2 ranges` порядок за `price`, а при рівній ціні — за `stock`.
- `orderBy` за іншим полем, ніж нерівність, тепер дозволено. Але індекс тоді сканує всі документи діапазону нерівності: що вужча нерівність, то дешевший запит.

Що заборонено самим SDK ще до сервера:

```js
import { products } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';

const attempts = {
  'two array-contains': [where('tags', 'array-contains', 'a'), where('tags', 'array-contains-any', ['b'])],
  'in with 31 values': [where('price', 'in', Array.from({ length: 31 }, (_, i) => i))],
  'not-in and !=': [where('category', 'not-in', ['home']), where('price', '!=', 8)],
};
for (const [label, filters] of Object.entries(attempts)) {
  try { await getDocs(query(products, ...filters)); console.log(label, 'ok'); } catch (e) { console.log(label.padEnd(20), e.code); }
}
```

```text
two array-contains   failed-precondition
in with 31 values    invalid-argument
not-in and !=        invalid-argument
```

## 5. Курсори і посторінкова навігація

```js
import { products, ids } from './products.mjs';
import { query, orderBy, limit, startAfter, startAt, endAt, endBefore, getDocs } from 'firebase/firestore';

const byPrice = query(products, orderBy('price'));
console.log('startAt 8:    ', ids(await getDocs(query(byPrice, startAt(8)))));
console.log('startAfter 8: ', ids(await getDocs(query(byPrice, startAfter(8)))));
console.log('endAt 8:      ', ids(await getDocs(query(byPrice, endAt(8)))));
console.log('endBefore 8:  ', ids(await getDocs(query(byPrice, endBefore(8)))));

const page1 = await getDocs(query(byPrice, limit(2)));
const page2 = await getDocs(query(byPrice, startAfter(page1.docs.at(-1)), limit(2)));
const page3 = await getDocs(query(byPrice, startAfter(page2.docs.at(-1)), limit(2)));
console.log('pages:', ids(page1), '|', ids(page2), '|', ids(page3));
```

```text
startAt 8:     ink,mug,lamp,chair
startAfter 8:  lamp,chair
endAt 8:       pen,ink,mug
endBefore 8:   pen
pages: pen,ink | mug,lamp | chair
```

Курсор — позиція в індексі. Значення (`startAfter(8)`) пропускає **всі** документи з ціною 8 — і `ink`, і `mug`. Знімок документа (`startAfter(doc)`) пам'ятає значення всіх полів сортування і ID, тому сторінки не губляться на однакових цінах. Для сторінок завжди курсор зі знімком або з повним набором значень `orderBy` плюс ID.

`offset` є лише в Admin SDK і пропущені документи все одно оплачуються як прочитані: сторінка 100 з `offset(1000)` коштує 1010 читань.

## 6. `collectionGroup`

```js
import { db } from './client.mjs';
import { doc, setDoc, collectionGroup, query, where, orderBy, getDocs } from 'firebase/firestore';

await setDoc(doc(db, 'users/ann/orders/o1'), { total: 15, status: 'paid' });
await setDoc(doc(db, 'users/bob/orders/o2'), { total: 40, status: 'paid' });
await setDoc(doc(db, 'users/bob/orders/o3'), { total: 7, status: 'new' });
await setDoc(doc(db, 'archive/2025/orders/o0'), { total: 99, status: 'paid' });

const paid = await getDocs(query(collectionGroup(db, 'orders'), where('status', '==', 'paid'), orderBy('total')));
console.log(paid.docs.map(d => d.ref.path));
```

```text
[
  'users/ann/orders/o1',
  'users/bob/orders/o2',
  'archive/2025/orders/o0'
]
```

`collectionGroup('orders')` — усі колекції з ім'ям `orders` на будь-якій глибині, включно з `archive/2025/orders`. Ім'я підколекції стає частиною схеми: дві різні сутності з однаковою назвою підколекції змішаються в такому запиті. У хмарі запит за групою потребує індексу з областю `COLLECTION_GROUP`, а правила — `match /{path=**}/orders/{id}`.

## 7. Агрегації

```js
import { products } from './products.mjs';
import { query, where, getCountFromServer, getAggregateFromServer, sum, average, count } from 'firebase/firestore';

console.log((await getCountFromServer(products)).data());
console.log((await getCountFromServer(query(products, where('category', '==', 'office')))).data());
console.log((await getAggregateFromServer(products, { total: sum('price'), avg: average('price') })).data());
console.log((await getAggregateFromServer(products, { total: sum('price'), n: count() })).data());
```

```text
{ count: 6 }
{ count: 3 }
{ total: 163, avg: 32.6 }
{ total: 163, n: 5 }
```

- `count()` для всієї колекції повернув 6, а в парі з `sum('price')` — 5: якщо запит має кілька агрегацій, враховуються лише документи, що мають усі поля агрегацій. `box` без ціни випав.
- `average` нечислових і відсутніх значень не враховує; для порожнього набору — `null`.
- Ціна: одне читання за кожні до 1000 записів індексу, що потрапили в агрегацію. Для лічильників, які показують на кожній сторінці, дешевше тримати поле-лічильник.
- Агрегації не працюють у реальному часі (`onSnapshot`) і в офлайн-режимі.

## 8. Індекси

### Одиночні індекси

Для кожного поля кожного документа Firestore автоматично будує два одиночні індекси (за зростанням і спаданням) і для масивів — індекс `array-contains`. Вони обслуговують:

- рівність і діапазон за одним полем;
- `orderBy` за одним полем;
- кілька рівностей (`==`) за різними полями — злиттям одиночних індексів.

### Складені індекси

Складений індекс — відсортований список за кількома полями. Він потрібен, коли запит поєднує:

| Запит | Індекс |
|---|---|
| `where('category', '==', 'home'), orderBy('price')` | `category ASC, price ASC` |
| `where('category', '==', 'home'), where('price', '<', 50)` | `category ASC, price ASC` |
| `where('price', '>', 5), where('stock', '>', 2)` | `price ASC, stock ASC` |
| `where('tags', 'array-contains', 'desk'), orderBy('price', 'desc')` | `tags CONTAINS, price DESC` |
| `orderBy('price'), orderBy('name', 'desc')` | `price ASC, name DESC` |

Без індексу хмарний Firestore відповідає помилкою `failed-precondition` з посиланням на консоль, де індекс створюється одним кліком. Емулятор індексів не вимагає взагалі — цю помилку видно лише в хмарі, тому перед релізом запити проганяють проти справжнього dev-проєкту або звіряють з `firestore.indexes.json`.

### `firestore.indexes.json`

```json
{
  "indexes": [
    {
      "collectionGroup": "products",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "category", "order": "ASCENDING" },
        { "fieldPath": "price", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "orders",
      "queryScope": "COLLECTION_GROUP",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "total", "order": "ASCENDING" }
      ]
    }
  ],
  "fieldOverrides": [
    {
      "collectionGroup": "logs",
      "fieldPath": "payload",
      "indexes": []
    },
    {
      "collectionGroup": "posts",
      "fieldPath": "createdAt",
      "indexes": [{ "order": "DESCENDING", "queryScope": "COLLECTION" }]
    }
  ]
}
```

```bash
npx firebase deploy --only firestore:indexes
npx firebase firestore:indexes > firestore.indexes.json
```

- `indexes` — складені індекси.
- `fieldOverrides` — винятки з автоматичної індексації: великі тексти й вкладені об'єкти, за якими не шукають (`payload`), поля з монотонним значенням у колекціях з високою частотою запису (`createdAt`). Кожен запис індексу коштує місця і сповільнює запис, а межа — 40 000 записів індексу на документ.
- Друга команда вивантажує індекси, створені кліками в консолі, назад у файл, щоб файл лишався джерелом правди.

### Монотонні поля і гарячі точки

Індекс за полем, що лише зростає (мітка часу, лічильник), при великій частоті запису концентрує всі нові записи в кінці одного діапазону. Поріг — близько 500 записів на секунду в колекцію з таким полем. Рішення: вимкнути індексацію поля, якщо за ним не сортують, або додати до запитів поле-шард.

## 9. Межі запитів

| Що | Межа |
|---|---|
| Значень в `in`, `array-contains-any` | 30 |
| Значень у `not-in` | 10 |
| Диз'юнкцій після нормалізації `or` | 30 |
| `array-contains` / `array-contains-any` у запиті | Один |
| Поля з нерівностями | 10 |
| Складених індексів на базу | 1000 (Standard edition) |
| Записів індексу на документ | 40 000 |
| `!=` разом з `not-in` | Заборонено |

## 10. Admin SDK: проєкції, `offset`, потоки

```js
import { adminDb } from './admin.mjs';

await import('./products.mjs');
const col = adminDb.collection('products');
console.log((await col.select('name').orderBy('name').limit(2).get()).docs.map(d => d.data()));
console.log((await col.orderBy('price').offset(2).limit(2).get()).docs.map(d => d.id));
console.log((await col.where('category', '==', 'home').count().get()).data().count);

let n = 0;
for await (const snap of col.stream()) n++;
console.log('streamed', n);
```

```text
[ { name: 'Box' }, { name: 'Chair' } ]
[ 'mug', 'lamp' ]
2
streamed 6
```

`select` повертає лише вказані поля (у клієнтському SDK проєкцій немає, але ціна та сама: одне читання на документ). `stream()` віддає документи по одному — для обходу великих колекцій у скриптах без завантаження всього в пам'ять.

## 11. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| `!=` поверне всі документи, де поле не дорівнює значенню | Без документів, де поля немає або воно `null` |
| `orderBy` лише сортує | Також відкидає документи без поля |
| `where('v', '>', 0)` знайде й рядки | Діапазон діє в межах типу |
| `startAfter(8)` перейде на наступний документ після восьмого | Пропустить усі документи зі значенням 8; для сторінок — знімок |
| Запит без індексу просто повільніший | У хмарі — помилка `failed-precondition` |
| Якщо працює на емуляторі, індекс не потрібен | Емулятор індексів не вимагає |
| `count()` безкоштовний | Читання за кожну тисячу записів індексу |
| `count()` поруч з `sum` рахує всі документи | Лише ті, де є поля всіх агрегацій |
| `offset` економить читання | Пропущені документи оплачуються |
| Можна шукати підрядок | Лише префікс; для пошуку — зовнішній сервіс |
| `collectionGroup('orders')` бере лише підколекції користувачів | Усі колекції з таким ім'ям на будь-якій глибині |
| Документи без `orderBy` повертаються в порядку створення | У порядку ID |

## 12. Шпаргалка

| Що | Як |
|---|---|
| Фільтр | `query(col, where('f', '==', v))` |
| Діапазон | `where('price', '>=', 10), where('price', '<', 50)` |
| Множина | `where('f', 'in', [...])`, `array-contains`, `array-contains-any` |
| Або | `or(where(...), where(...))`, разом з `and(...)` |
| Сортування | `orderBy('f', 'desc')` |
| Перші / останні N | `limit(n)`, `orderBy(...) + limitToLast(n)` |
| Сторінка | `startAfter(lastDocSnapshot), limit(n)` |
| За ID | `where(documentId(), 'in', ids)` |
| Усі підколекції з іменем | `collectionGroup(db, 'orders')` |
| Кількість | `getCountFromServer(q)` |
| Сума, середнє | `getAggregateFromServer(q, { s: sum('f'), a: average('f') })` |
| Префікс | `where('name', '>=', p), where('name', '<', p + '\uf8ff')` |
| Складений індекс | `firestore.indexes.json` → `firebase deploy --only firestore:indexes` |
| Вимкнути індексацію поля | `fieldOverrides` з `"indexes": []` |
| Admin: поля, обхід | `col.select('a')`, `col.stream()` |

## Задачі для закріплення

Фрагменти — файли в `lab/`, дані перед кожним запуском очищено, `products.mjs` — з розділу 1. Нагадування про дані:

| ID | name | price | category | tags | stock |
|---|---|---|---|---|---|
| lamp | Lamp | 25 | home | light, desk | 3 |
| chair | Chair | 120 | home | desk | 0 |
| pen | Pen | 2 | office | write | 100 |
| ink | Ink | 8 | office | — | 10 |
| mug | Mug | 8 | `null` | порожній | 5 |
| box | Box | — | office | — | 1 |

### Рівень 1. Основи

**1.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('category', '==', 'office')))));
```

**2.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('price', '>=', 8)))));
```

**3.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, orderBy('stock', 'desc')))));
```

**4.** Що виведе скрипт?

```js
import { products } from './products.mjs';
import { query, orderBy, getDocs } from 'firebase/firestore';
const snap = await getDocs(query(products, orderBy('price')));
console.log(snap.size, snap.empty, snap.docs.some(d => d.id === 'box'));
```

**5.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('tags', 'array-contains', 'desk')))));
```

**6.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('category', '!=', 'office')))));
```

**7.** Чому в задачі 6 немає `mug` і `box`?

**8.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, limit, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, orderBy('name'), limit(3)))));
```

**9.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
const snap = await getDocs(query(products, where('price', '>', 1000)));
console.log(snap.size, snap.empty, JSON.stringify(ids(snap)));
```

**10.** Чому час виконання запиту Firestore не залежить від розміру колекції?

### Рівень 2. Оператори і типи

**11.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('price', 'in', [8, 25, 999])))));
```

**12.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('tags', 'array-contains-any', ['light', 'write'])))));
```

**13.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('tags', '==', [])))));
console.log(ids(await getDocs(query(products, where('tags', '==', ['desk'])))));
```

**14.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(JSON.stringify(ids(await getDocs(query(products, where('category', 'not-in', ['home', 'office']))))));
```

**15.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(JSON.stringify(ids(await getDocs(query(products, where('price', '>', '5'))))));
```

**16.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('name', '>=', 'L'), where('name', '<', 'M')))));
```

**17.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, documentId, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where(documentId(), 'in', ['pen', 'lamp', 'ghost'])))));
```

**18.** Як знайти всі товари, у яких поля `price` немає взагалі?

**19.** Що виведе скрипт?

```js
import { products } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
try {
  await getDocs(query(products, where('tags', 'array-contains', 'desk'), where('tags', 'array-contains', 'light')));
} catch (e) {
  console.log(e.code);
}
```

**20.** Як знайти товари, що мають і тег `desk`, і тег `light`, якщо два `array-contains` заборонено?

### Рівень 3. Сортування, складені фільтри

**21.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, orderBy('price', 'desc'), orderBy('name')))));
```

**22.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, orderBy, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('category', '==', 'home'), orderBy('price', 'desc')))));
```

**23.** Який складений індекс потрібен запиту з задачі 22 у хмарі?

**24.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, or, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, or(where('category', '==', 'home'), where('price', '<', 5))))));
```

**25.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, or, and, getDocs } from 'firebase/firestore';
const q = query(products, and(where('stock', '>', 0), or(where('category', '==', 'office'), where('tags', 'array-contains', 'desk'))));
console.log(ids(await getDocs(q)));
```

**26.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('stock', '>=', 3), where('price', '<', 30)))));
```

**27.** Чому в задачі 26 документи впорядковано саме так?

**28.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, where, orderBy, limit, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, where('price', '<', 100), orderBy('stock', 'desc'), limit(2)))));
```

**29.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, limitToLast, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, orderBy('stock'), limitToLast(3)))));
```

**30.** Що виведе скрипт?

```js
import { products } from './products.mjs';
import { query, where, getDocs } from 'firebase/firestore';
const values = Array.from({ length: 11 }, (_, i) => `c${i}`);
try {
  await getDocs(query(products, where('category', 'not-in', values)));
} catch (e) {
  console.log(e.code);
}
```

### Рівень 4. Курсори, групи, агрегації

**31.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, startAt, endBefore, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, orderBy('price'), startAt(8), endBefore(120)))));
```

**32.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, limit, startAfter, getDocs } from 'firebase/firestore';
const first = await getDocs(query(products, orderBy('price'), limit(2)));
const byValue = await getDocs(query(products, orderBy('price'), startAfter(first.docs.at(-1).get('price')), limit(2)));
const bySnap = await getDocs(query(products, orderBy('price'), startAfter(first.docs.at(-1)), limit(2)));
console.log(ids(first), '|', ids(byValue), '|', ids(bySnap));
```

**33.** Поясніть різницю між другою і третьою сторінками задачі 32.

**34.** Що виведе скрипт?

```js
import { products, ids } from './products.mjs';
import { query, orderBy, startAfter, getDocs } from 'firebase/firestore';
console.log(ids(await getDocs(query(products, orderBy('price'), orderBy('name'), startAfter(8, 'Ink')))));
```

**35.** Що виведе скрипт?

```js
import { db } from './client.mjs';
import { doc, setDoc, collectionGroup, getDocs, query, where } from 'firebase/firestore';
await setDoc(doc(db, 'posts/p1/comments/c1'), { author: 'ann' });
await setDoc(doc(db, 'posts/p2/comments/c2'), { author: 'bob' });
await setDoc(doc(db, 'videos/v1/comments/c3'), { author: 'ann' });
const snap = await getDocs(query(collectionGroup(db, 'comments'), where('author', '==', 'ann')));
console.log(snap.docs.map(d => d.ref.parent.parent.path));
```

**36.** Що виведе скрипт?

```js
import { products } from './products.mjs';
import { query, where, getCountFromServer } from 'firebase/firestore';
const all = (await getCountFromServer(products)).data().count;
const inStock = (await getCountFromServer(query(products, where('stock', '>', 0)))).data().count;
console.log(all, inStock);
```

**37.** Що виведе скрипт?

```js
import { products } from './products.mjs';
import { query, where, getAggregateFromServer, sum, average, count } from 'firebase/firestore';
const office = query(products, where('category', '==', 'office'));
console.log((await getAggregateFromServer(office, { stock: sum('stock'), avgPrice: average('price') })).data());
console.log((await getAggregateFromServer(office, { n: count() })).data());
```

**38.** Що виведе скрипт?

```js
import { products } from './products.mjs';
import { query, where, getAggregateFromServer, average } from 'firebase/firestore';
console.log((await getAggregateFromServer(query(products, where('price', '>', 1000)), { avg: average('price') })).data());
```

**39.** Скільки читань коштує `getCountFromServer` для колекції з 2500 документів?

**40.** Що виведе скрипт?

```js
import { adminDb } from './admin.mjs';
await import('./products.mjs');
const page = await adminDb.collection('products').orderBy('name').offset(4).get();
console.log(page.docs.map(d => d.id), page.size);
```

### Рівень 5. Практика

**41.** Напишіть функцію `pages(baseQuery, size)`, асинхронний генератор, що віддає сторінки результату за курсорами, і пройдіть нею всі товари з ціною по 2.

**42.** Напишіть пошук товарів за префіксом назви без урахування регістру. Дані можна доповнити полем.

**43.** Складіть `firestore.indexes.json` для запитів: товари категорії, відсортовані за ціною спаданням; товари з тегом, відсортовані за назвою; замовлення будь-якого користувача (група `orders`) за статусом і датою.

**44.** Напишіть запит «товари в наявності (`stock > 0`) дешевше 50, найдешевші першими» і поясніть, скільки документів прочитає сервер.

**45.** Потрібно показувати «12 товарів на сторінці, сторінки 1..N з номерами». Чому Firestore погано підходить для довільного переходу на сторінку N, і що можна зробити?

**46.** Напишіть функцію `getByIds(col, ids)`, що завантажує документи за довільною кількістю ID (більше 30), розбиваючи на порції.

**47.** Колекція `logs` отримує 2000 записів на секунду з полем `createdAt`. Що станеться з індексом і як це виправити?

**48.** Напишіть запит, що повертає три найдорожчі товари категорії `home` або `office`, і поясніть, чому `null`-категорія не потрапить.

**49.** Напишіть агрегацію, що рахує загальну вартість складу (`price × stock`). Чому прямо в Firestore це неможливо і як змінити дані?

**50.** Опишіть, які поля й індекси потрібні для стрічки «пости моїх друзів, нові першими», якщо друзів до 500.

### Відповіді

**1.**

```text
box,ink,pen
```

**2.**

```text
ink,mug,lamp,chair
```

**3.**

```text
pen,ink,mug,lamp,box,chair
```

**4.**

```text
5 false false
```

**5.**

```text
chair,lamp
```

**6.**

```text
chair,lamp
```

**7.** `!=` повертає лише документи, де поле є і не дорівнює значенню. У `mug` поле `null` — воно виключається з `!=` і `not-in`. У `box` поле є, але дорівнює `office`.

**8.**

```text
box,chair,ink
```

**9.**

```text
0 true ""
```

**10.** Запит читає відрізок відсортованого індексу: пошук початку відрізка займає логарифмічний час, далі — підряд стільки записів, скільки документів у результаті. Решта колекції не переглядається.

**11.**

```text
ink,lamp,mug
```

**12.**

```text
lamp,pen
```

**13.**

```text
mug
chair
```

`==` з масивом порівнює масив цілком, з порядком елементів.

**14.**

```text
""
```

`mug` має `null`, а `null` виключається з `not-in` так само, як відсутнє поле.

**15.**

```text
""
```

Значення порівняння — рядок, а ціни — числа: діапазон за рядками не містить чисел.

**16.**

```text
lamp
```

**17.**

```text
lamp,pen
```

**18.** Запитом — ніяк: документи без поля не входять в індекс за ним. Варіанти: писати поле завжди (`price: null`) і шукати `== null`; або обійти колекцію Admin SDK і перевірити `snap.get('price') === undefined`.

**19.**

```text
failed-precondition
```

**20.** Зберегти теги також як map `tagMap: { desk: true, light: true }` і шукати двома рівностями: `where('tagMap.desk', '==', true), where('tagMap.light', '==', true)`. Або взяти `array-contains` за одним тегом і відфільтрувати другий на клієнті.

**21.**

```text
chair,lamp,ink,mug,pen
```

**22.**

```text
chair,lamp
```

**23.** `category ASC, price DESC` для колекції `products`.

**24.**

```text
pen,lamp,chair
```

**25.**

```text
box,lamp,ink,pen
```

**26.**

```text
pen,mug,ink,lamp
```

**27.** Неявне сортування при кількох нерівностях — за полями нерівностей в алфавітному порядку назв: спершу `price`, потім `stock`, потім ID.

**28.**

```text
pen,ink
```

**29.**

```text
mug,ink,pen
```

**30.**

```text
invalid-argument
```

**31.**

```text
ink,mug,lamp
```

**32.**

```text
pen,ink | lamp,chair | mug,lamp
```

**33.** Курсор зі значенням `8` пропустив усі документи з ціною 8, тож `mug` (друга вісімка) загубився. Знімок документа `ink` пам'ятає і ціну, і ID, тому продовжив саме після `ink` — з `mug`.

**34.**

```text
mug,lamp,chair
```

**35.**

```text
[ 'posts/p1', 'videos/v1' ]
```

**36.**

```text
6 5
```

**37.**

```text
{ stock: 110, avgPrice: 5 }
{ n: 3 }
```

У першій агрегації враховано лише документи з обома полями: `box` без ціни випав, тож сума запасу — 110, а не 111.

**38.**

```text
{ avg: null }
```

**39.** Три: одне читання за кожні до 1000 записів індексу — 1000 + 1000 + 500.

**40.**

```text
[ 'mug', 'pen' ] 2
```

**41.**

```js
import { products } from './products.mjs';
import { query, orderBy, limit, startAfter, getDocs } from 'firebase/firestore';

async function* pages(baseQuery, size) {
  let cursor = null;
  while (true) {
    const q = cursor ? query(baseQuery, startAfter(cursor), limit(size)) : query(baseQuery, limit(size));
    const snap = await getDocs(q);
    if (snap.empty) return;
    yield snap.docs;
    if (snap.size < size) return;
    cursor = snap.docs.at(-1);
  }
}

for await (const page of pages(query(products, orderBy('price')), 2)) console.log(page.map(d => d.id));
```

```text
[ 'pen', 'ink' ]
[ 'mug', 'lamp' ]
[ 'chair' ]
```

**42.**

```js
import { products } from './products.mjs';
import { getDocs, updateDoc, query, where } from 'firebase/firestore';

for (const d of (await getDocs(products)).docs) await updateDoc(d.ref, { nameLower: d.get('name').toLowerCase() });

async function searchByPrefix(text) {
  const p = text.toLowerCase();
  const snap = await getDocs(query(products, where('nameLower', '>=', p), where('nameLower', '<', p + '\uf8ff')));
  return snap.docs.map(d => d.get('name'));
}

console.log(await searchByPrefix('L'), await searchByPrefix('pE'), await searchByPrefix('z'));
```

```text
[ 'Lamp' ] [ 'Pen' ] []
```

**43.**

```json
{
  "indexes": [
    {
      "collectionGroup": "products",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "category", "order": "ASCENDING" },
        { "fieldPath": "price", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "products",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "tags", "arrayConfig": "CONTAINS" },
        { "fieldPath": "name", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "orders",
      "queryScope": "COLLECTION_GROUP",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```

**44.**

```js
import { products, ids } from './products.mjs';
import { query, where, orderBy, getDocs } from 'firebase/firestore';

console.log(ids(await getDocs(query(products, where('stock', '>', 0), where('price', '<', 50), orderBy('price')))));
```

```text
pen,mug,ink,lamp
```

Оплачується стільки читань, скільки документів повернуто (мінімум одне для порожнього результату). Але з двома нерівностями сервер сканує індекс `price, stock` у діапазоні `price < 50` і відкидає записи зі `stock = 0` — час залежить від ширини діапазону першого поля. Якщо «в наявності» — частий фільтр, краще булеве поле `inStock` і рівність.

**45.** Курсор знає лише «після цього документа», тож перейти на сторінку 50 можна, тільки прочитавши 49 попередніх (або `offset`, який теж оплачує пропущені). Рішення: нескінченна прокрутка або «вперед/назад» замість номерів; кількість сторінок — через `count()`; для справжньої нумерації — номер позиції в самому документі (дорого підтримувати) або зовнішній пошуковий індекс.

**46.**

```js
import { products } from './products.mjs';
import { query, where, documentId, getDocs } from 'firebase/firestore';

async function getByIds(col, ids) {
  const chunks = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const snaps = await Promise.all(chunks.map(chunk => getDocs(query(col, where(documentId(), 'in', chunk)))));
  return snaps.flatMap(s => s.docs);
}

const wanted = [...Array.from({ length: 40 }, (_, i) => `missing-${i}`), 'pen', 'lamp'];
console.log((await getByIds(products, wanted)).map(d => d.id).sort());
```

```text
[ 'lamp', 'pen' ]
```

**47.** Автоматичний індекс за `createdAt` отримує всі нові записи в кінець діапазону — гаряча точка; вище ~500 записів на секунду зростають затримки і з'являються помилки конфліктів. Якщо за `createdAt` не сортують у запитах — вимкнути індексацію поля через `fieldOverrides`. Якщо сортують — додати поле `shard` (наприклад, 0–9 випадково) і запитувати по шардах, або писати логи в Cloud Logging/BigQuery замість Firestore.

**48.**

```js
import { products, ids } from './products.mjs';
import { query, where, orderBy, limit, getDocs } from 'firebase/firestore';

console.log(ids(await getDocs(query(products, where('category', 'in', ['home', 'office']), orderBy('price', 'desc'), limit(3)))));
```

```text
chair,lamp,ink
```

`in` — рівність з одним зі значень, а `null` не дорівнює ні `home`, ні `office`.

**49.** Агрегації рахують лише `sum`, `average`, `count` над одним полем — множення полів немає. Варто зберігати похідне поле `stockValue = price * stock`, оновлюване при кожній зміні ціни чи запасу (у тому ж записі або тригером), і рахувати `sum('stockValue')`.

```js
import { products } from './products.mjs';
import { getDocs, updateDoc, getAggregateFromServer, sum } from 'firebase/firestore';

for (const d of (await getDocs(products)).docs) await updateDoc(d.ref, { stockValue: (d.get('price') ?? 0) * d.get('stock') });
console.log((await getAggregateFromServer(products, { value: sum('stockValue') })).data());
```

```text
{ value: 395 }
```

**50.** Варіант «fan-out при записі»: функція при створенні поста пише копію-посилання в `feeds/{friendUid}/items/{postId}` з полями `authorId`, `createdAt`; стрічка — `query(collection(db, 'feeds', uid, 'items'), orderBy('createdAt', 'desc'), limit(20))`, одиночного індексу досить. Варіант «читання з фільтром»: `where('authorId', 'in', friendsChunk)` з `orderBy('createdAt', 'desc')` — складений індекс `authorId ASC, createdAt DESC`, але до 30 друзів на запит, тобто 17 запитів і злиття на клієнті. За 500 друзів fan-out дешевший при читанні, дорожчий при записі.
