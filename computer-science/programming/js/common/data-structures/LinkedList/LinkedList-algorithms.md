# Алгоритми на зв'язних списках

Задачі на зв'язні списки — окремий жанр: немає доступу за індексом, немає довжини «безкоштовно», зате можна переставляти посилання за O(1) і робити все на місці з O(1) додаткової пам'яті. Майже всі такі задачі розв'язуються комбінацією кількох прийомів: **сторожовий вузол**, **два вказівники** (повільний і швидкий, або з відставанням на k), **розворот посилань**, **злиття** і **розрізання**. Ця нотатка розбирає прийоми й класичні алгоритми: середина списку, виявлення циклу Флойда та його початку, розворот цілого списку, частини й груп, злиття двох і k списків, сортування злиттям, перетин, паліндром. Базова модель — у [LinkedList.md](LinkedList.md), різновиди — у [LinkedList-variants.md](LinkedList-variants.md).

Пов'язані нотатки: [floyd-cycle-detection.md](../../../../../algorithms/techniques/floyd-cycle-detection.md), [two-pointers.md](../../../../../algorithms/techniques/two-pointers.md), [merge-sort.md](../../../../../algorithms/sorting/merge-sort.md), [Heap.md](../Heap/Heap.md), [Stack.md](../Stack/Stack.md).

У всіх прикладах використовуються допоміжні функції:

```js
const fromArray = (arr) => arr.reduceRight((next, value) => ({ value, next }), null);
const toArray = (head, limit = 1000) => {
  const out = [];
  for (let n = head; n && out.length < limit; n = n.next) out.push(n.value);
  return out;
};
```

## 1. Прийоми

| Прийом | Суть | Де |
|---|---|---|
| сторожовий вузол | `dummy.next = head`, відповідь — `dummy.next` | видалення, злиття, розбиття, будь-яка зміна голови |
| повільний і швидкий | один крокує на 1, інший на 2 | середина, цикл, розрізання навпіл |
| відставання на k | один вказівник іде на k кроків раніше | k-й з кінця, видалення n-го з кінця |
| розворот посилань | `prev`, `node`, `next` | розворот, паліндром, групи по k |
| злиття | сторож + порівняння голів | злиття відсортованих, сортування злиттям |
| вирівнювання довжин | пройти обидва списки, «перемикаючись» | перетин двох списків |

## 2. Середина списку

Швидкий вказівник іде вдвічі швидше, тож коли він дійшов до кінця, повільний — посередині. Умова циклу визначає, яку з двох середин отримаємо для парної довжини.

```js
const middle = (head, preferFirst = false) => {
  let slow = head;
  let fast = head;
  const ahead = preferFirst ? (f) => f.next && f.next.next : (f) => f && f.next;
  while (ahead(fast)) {
    slow = slow.next;
    fast = fast.next.next;
  }
  return slow.value;
};
console.log(middle(fromArray([1, 2, 3, 4, 5])), middle(fromArray([1, 2, 3, 4])), middle(fromArray([1, 2, 3, 4]), true));
```

```text
▶ 3 3 2
```

Перша середина потрібна для розрізання навпіл (сортування злиттям, паліндром): ліва половина закінчується на `slow`, права починається з `slow.next`.

## 3. Цикл: алгоритм Флойда

Якщо в списку є цикл, швидкий вказівник рано чи пізно «наздожене» повільного всередині циклу (відстань між ними щокроку зменшується на 1). Якщо циклу немає, швидкий дійде до `null`. Час O(n), пам'ять O(1) — на відміну від `Set` відвіданих вузлів (O(n) пам'яті).

**Початок циклу**: після зустрічі ставимо один вказівник на голову, і обидва йдуть по одному кроку — вони зустрінуться саме на вході в цикл. Пояснення: нехай до входу `a` кроків, зустріч на `b` кроків усередині циклу довжиною `c`. Повільний пройшов `a + b`, швидкий — `2(a + b)`, і різниця `a + b` кратна `c`. Тому від точки зустрічі ще `a` кроків ведуть рівно на вхід — стільки ж, скільки від голови.

```js
const findCycle = (head) => {
  let slow = head;
  let fast = head;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
    if (slow === fast) {
      let entry = head;
      while (entry !== slow) {
        entry = entry.next;
        slow = slow.next;
      }
      let length = 1;
      for (let n = entry.next; n !== entry; n = n.next) length++;
      return { entry: entry.value, length };
    }
  }
  return null;
};
const list = fromArray([1, 2, 3, 4, 5, 6]);
let last = list;
while (last.next) last = last.next;
last.next = list.next.next;
console.log(findCycle(list), findCycle(fromArray([1, 2, 3])), toArray(list, 9));
```

```text
▶ { entry: 3, length: 4 } null [
▶   1, 2, 3, 4, 5,
▶   6, 3, 4, 5
▶ ]
```

Детальніше — у [floyd-cycle-detection.md](../../../../../algorithms/techniques/floyd-cycle-detection.md); та сама ідея знаходить повторення в послідовностях `x → f(x)` (задача про дубль у масиві, генератори псевдовипадкових чисел, ρ-алгоритм Полларда).

## 4. k-й з кінця й видалення n-го з кінця

Вказівник `lead` відпускаємо на `n` кроків уперед, потім рухаємо обидва, поки `lead` не дійде до кінця: тоді відстаючий — рівно на потрібній позиції. Один прохід, O(1) пам'яті. Сторож потрібен, бо видаляти можна й голову.

```js
const removeNthFromEnd = (head, n) => {
  const dummy = { next: head };
  let lead = dummy;
  let lag = dummy;
  for (let i = 0; i <= n; i++) lead = lead.next;
  while (lead) {
    lead = lead.next;
    lag = lag.next;
  }
  lag.next = lag.next.next;
  return dummy.next;
};
console.log(toArray(removeNthFromEnd(fromArray([1, 2, 3, 4, 5]), 2)), toArray(removeNthFromEnd(fromArray([1, 2]), 2)), toArray(removeNthFromEnd(fromArray([1]), 1)));
```

```text
▶ [ 1, 2, 3, 5 ] [ 2 ] []
```

## 5. Розворот

Ітеративний розворот — три вказівники, O(1) пам'яті. Рекурсивний — коротший, але O(n) стека: розвертаємо хвіст, а потім причіплюємо поточний вузол у кінець розвернутого хвоста (`head.next.next = head`).

```js
const reverse = (head) => {
  let prev = null;
  while (head) {
    const next = head.next;
    head.next = prev;
    prev = head;
    head = next;
  }
  return prev;
};
```

```js
const reverseRec = (head) => {
  if (!head || !head.next) return head;
  const newHead = reverseRec(head.next);
  head.next.next = head;
  head.next = null;
  return newHead;
};
console.log(toArray(reverse(fromArray([1, 2, 3, 4]))), toArray(reverseRec(fromArray([1, 2, 3, 4]))), reverse(null));
```

```text
▶ [ 4, 3, 2, 1 ] [ 4, 3, 2, 1 ] null
```

### Розворот частини і груп по k

Розворот відрізка `[left, right]` (позиції з 1): доходимо до вузла перед відрізком і по одному переносимо наступні вузли на початок відрізка («вставка в голову»). Розворот групами по k — те саме в циклі, лише якщо в групі набирається k вузлів.

```js
const reverseBetween = (head, left, right) => {
  const dummy = { next: head };
  let before = dummy;
  for (let i = 1; i < left; i++) before = before.next;
  const first = before.next;
  for (let i = left; i < right; i++) {
    const moved = first.next;
    first.next = moved.next;
    moved.next = before.next;
    before.next = moved;
  }
  return dummy.next;
};
const reverseKGroup = (head, k) => {
  const dummy = { next: head };
  let before = dummy;
  for (;;) {
    let check = before;
    for (let i = 0; i < k; i++) {
      check = check.next;
      if (!check) return dummy.next;
    }
    const first = before.next;
    for (let i = 1; i < k; i++) {
      const moved = first.next;
      first.next = moved.next;
      moved.next = before.next;
      before.next = moved;
    }
    before = first;
  }
};
console.log(toArray(reverseBetween(fromArray([1, 2, 3, 4, 5]), 2, 4)), toArray(reverseKGroup(fromArray([1, 2, 3, 4, 5, 6, 7, 8]), 3)));
```

```text
▶ [ 1, 4, 3, 2, 5 ] [
▶   3, 2, 1, 6,
▶   5, 4, 7, 8
▶ ]
```

## 6. Злиття відсортованих списків

Сторож і «хвіст результату»: на кожному кроці причіплюємо меншу з двох голів. Нових вузлів не створюємо; в кінці причіплюємо залишок одного зі списків цілком. Знак `<=` робить злиття **стабільним**: з рівних першим іде вузол з першого списку.

```js
const merge = (a, b) => {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    if (a.value <= b.value) {
      tail.next = a;
      a = a.next;
    } else {
      tail.next = b;
      b = b.next;
    }
    tail = tail.next;
  }
  tail.next = a ?? b;
  return dummy.next;
};
```

```js
console.log(toArray(merge(fromArray([1, 3, 5, 7]), fromArray([2, 3, 6]))));
```

```text
▶ [
▶   1, 2, 3, 3,
▶   5, 6, 7
▶ ]
```

**Злиття k списків**: попарне злиття «турніром» (розділяй і володарюй) дає O(N log k), де N — загальна кількість вузлів; так само — купа з k голів ([Heap.md](../Heap/Heap.md)). Послідовне злиття «по одному до результату» — O(N·k).

```js
const mergeK = (lists) => {
  if (!lists.length) return null;
  while (lists.length > 1) {
    const next = [];
    for (let i = 0; i < lists.length; i += 2) next.push(merge(lists[i], lists[i + 1] ?? null));
    lists = next;
  }
  return lists[0];
};
console.log(toArray(mergeK([fromArray([1, 4, 7]), fromArray([2, 5]), fromArray([0, 3, 9]), null])));
```

```text
▶ [
▶   0, 1, 2, 3,
▶   4, 5, 7, 9
▶ ]
```

## 7. Сортування злиттям

Для списків сортування злиттям природне: розрізати навпіл повільним і швидким вказівниками, рекурсивно відсортувати половини, злити. O(n log n) часу, злиття без додаткових масивів, стабільне. `Array.prototype.sort` тут не допоможе без копіювання у масив, а швидке сортування на списках незручне (немає довільного доступу).

```js
const mergeSort = (head) => {
  if (!head || !head.next) return head;
  let slow = head;
  let fast = head.next;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  const right = slow.next;
  slow.next = null;
  return merge(mergeSort(head), mergeSort(right));
};
console.log(toArray(mergeSort(fromArray([5, 1, 4, 2, 8, 0, 3]))));
```

```text
▶ [
▶   0, 1, 2, 3,
▶   4, 5, 8
▶ ]
```

Глибина рекурсії — O(log n), тому стек не переповнюється навіть для мільйонів вузлів. Існує й ітеративний варіант «знизу вгору» (зливати пари довжиною 1, 2, 4, ...) з O(1) пам'яті.

## 8. Перетин двох списків

Два списки можуть «злитися» в спільний хвіст (Y-форма). Шукаємо перший спільний **вузол** (не значення!). Прийом: два вказівники проходять свій список, а дійшовши до кінця, перемикаються на чужий. Кожен пройде `a + c + b` кроків, тому вони одночасно опиняться на точці перетину (або обидва на `null`, якщо перетину немає).

```js
const intersection = (a, b) => {
  let p = a;
  let q = b;
  while (p !== q) {
    p = p ? p.next : b;
    q = q ? q.next : a;
  }
  return p;
};
const common = fromArray(["x", "y"]);
const listA = { value: 1, next: { value: 2, next: common } };
const listB = { value: 9, next: common };
console.log(intersection(listA, listB)?.value, intersection(fromArray([1, 2]), fromArray([1, 2])));
```

```text
▶ x null
```

## 9. Паліндром за O(1) пам'яті

Знаходимо середину, розвертаємо другу половину, порівнюємо половини, а потім **відновлюємо** список — хороший тон, щоб функція-перевірка не мала побічних ефектів.

```js
const isPalindrome = (head) => {
  if (!head) return true;
  let slow = head;
  let fast = head;
  while (fast.next && fast.next.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  const secondHead = reverse(slow.next);
  let ok = true;
  for (let p = head, q = secondHead; q; p = p.next, q = q.next) if (p.value !== q.value) ok = false;
  slow.next = reverse(secondHead);
  return ok;
};
const pal = fromArray([..."racecar"]);
console.log(isPalindrome(pal), isPalindrome(fromArray([1, 2, 2, 1])), isPalindrome(fromArray([1, 2])), toArray(pal).join(""));
```

```text
▶ true true false racecar
```

## 10. Чому Флойд знаходить саме вхід: доведення на числах

Нехай до входу в цикл `a` кроків, а довжина циклу `c`. Коли вказівники зустрілися, повільний пройшов `s` кроків, швидкий — `2s`. Різниця `s` — ціла кількість кіл, тобто **`s` ділиться на `c`**.

Повільний стоїть за `s − a` кроків від входу всередині циклу. Якщо він пройде ще `a`, вийде `s` кроків від входу, а це цілі кола — тобто він **на вході**. Інший вказівник, пущений із голови, теж дійде до входу рівно за `a`. Там і зустріч.

```js
const build = (a, c) => {
  const nodes = Array.from({ length: a + c }, (_, id) => ({ id, next: null }));
  nodes.forEach((node, i) => (node.next = nodes[i + 1] ?? nodes[a]));
  return nodes[0];
};
const trace = (a, c) => {
  const head = build(a, c);
  let slow = head;
  let fast = head;
  let s = 0;
  do {
    slow = slow.next;
    fast = fast.next.next;
    s++;
  } while (slow !== fast);
  let finder = head;
  while (finder !== slow) {
    finder = finder.next;
    slow = slow.next;
  }
  return { a, c, s, divides: s % c === 0, entry: finder.id };
};
console.table([trace(3, 4), trace(0, 5), trace(10, 3), trace(2, 1)]);
let correct = true;
for (let a = 0; a < 40; a++) for (let c = 1; c < 40; c++) correct &&= trace(a, c).entry === a && trace(a, c).divides && trace(a, c).s <= a + c;
console.log(correct);
```

```text
▶ ┌─────────┬────┬───┬────┬─────────┬───────┐
▶ │ (index) │ a  │ c │ s  │ divides │ entry │
▶ ├─────────┼────┼───┼────┼─────────┼───────┤
▶ │ 0       │ 3  │ 4 │ 4  │ true    │ 3     │
▶ │ 1       │ 0  │ 5 │ 5  │ true    │ 0     │
▶ │ 2       │ 10 │ 3 │ 12 │ true    │ 10    │
▶ │ 3       │ 2  │ 1 │ 2  │ true    │ 2     │
▶ └─────────┴────┴───┴────┴─────────┴───────┘
▶ true
```

Остання умова показує й межу часу: зустріч стається не пізніше ніж за `a + c` кроків повільного — він не встигає пройти більше ніж одне коло.

## 11. Алгоритм Брента: менше кроків

Флойд за кожен крок читає три посилання. Брент рухає лише одного, а «черепаху» час від часу **телепортує** на місце зайця, щоразу подвоюючи терпіння:

```js
const build = (a, c) => {
  const nodes = Array.from({ length: a + c }, () => ({ next: null }));
  nodes.forEach((node, i) => (node.next = nodes[i + 1] ?? nodes[a]));
  return nodes[0];
};
const floyd = (head) => {
  let reads = 0;
  let slow = head;
  let fast = head;
  do {
    slow = slow.next;
    fast = fast.next.next;
    reads += 3;
  } while (slow !== fast);
  return reads;
};
const brent = (head) => {
  let reads = 1;
  let power = 1;
  let length = 1;
  let tortoise = head;
  let hare = head.next;
  while (tortoise !== hare) {
    if (power === length) {
      tortoise = hare;
      power *= 2;
      length = 0;
    }
    hare = hare.next;
    length++;
    reads++;
  }
  return { length, reads };
};
for (const [a, c] of [[0, 1000], [1000, 10], [500, 500]]) console.log(a, c, "floyd:", floyd(build(a, c)), "brent:", brent(build(a, c)));
```

```text
▶ 0 1000 floyd: 3000 brent: { length: 1000, reads: 2023 }
▶ 1000 10 floyd: 3000 brent: { length: 10, reads: 1033 }
▶ 500 500 floyd: 1500 brent: { length: 500, reads: 1011 }
```

Брент одразу дає й **довжину циклу**. Щоб знайти вхід, пускають двох із відривом рівно на цю довжину: зустрінуться на вході. Виграш відчутний, коли `next` дорогий — наприклад, коли це обчислення `f(x)` у пошуку колізій, а не читання з пам'яті.

## 12. Природне сортування злиттям

Список часто вже частково впорядкований. Замість різати навпіл — знайти готові відрізки й зливати їх, складаючи у «лічильник» (як у двійковому додаванні):

```js
const fromArray = (list) => list.reduceRight((next, value) => ({ value, next }), null);
const toArray = (node) => {
  const out = [];
  for (; node; node = node.next) out.push(node.value);
  return out;
};
let comparisons = 0;
const merge = (a, b) => {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    comparisons++;
    if (a.value <= b.value) [tail.next, a] = [a, a.next];
    else [tail.next, b] = [b, b.next];
    tail = tail.next;
  }
  tail.next = a ?? b;
  return dummy.next;
};
const naturalSort = (head) => {
  const slots = [];
  while (head) {
    let run = head;
    let last = head;
    while (last.next && (comparisons++, last.value <= last.next.value)) last = last.next;
    head = last.next;
    last.next = null;
    let i = 0;
    for (; slots[i]; i++) {
      run = merge(slots[i], run);
      slots[i] = null;
    }
    slots[i] = run;
  }
  return slots.reduce((result, run) => (run ? merge(run, result) : result), null);
};
const measure = (list) => {
  comparisons = 0;
  const result = toArray(naturalSort(fromArray(list)));
  return [result.every((x, i) => i === 0 || result[i - 1] <= x) && result.length === list.length, comparisons];
};
let seed = 5;
const random = Array.from({ length: 1000 }, () => (seed = (seed * 48271) % 2147483647) % 1000);
console.log("sorted:", measure([...Array(1000).keys()]), "one late:", measure([...Array(1000).keys(), 5]), "random:", measure(random));
```

```text
▶ sorted: [ true, 999 ] one late: [ true, 1007 ] random: [ true, 9241 ]
```

Комірка `i` тримає злиття приблизно `2ⁱ` відрізків, тож зливаються завжди схожі за розміром. Для впорядкованого списку — один прохід, O(n). Пам'ять — лише посилання на відрізки; схоже сортує списки ядро Linux.

Порядок аргументів `merge(slots[i], run)` важливий: старші відрізки йдуть першими, і рівні елементи не міняються місцями — сортування **стабільне**.

## Кілька способів зрозуміти

**1. Як робота з «вікном» з двох пальців.** Більшість прийомів — це два пальці на списку: один попереду, інший позаду, з фіксованою різницею (k-й з кінця) або різною швидкістю (середина, цикл). Вони замінюють знання довжини й доступ за індексом.

**2. Як переплітання ниток.** Злиття, розбиття, розворот і перестановки не створюють нових вузлів — вони перев'язують наявні. Тому пам'ять O(1), а головна небезпека — «упустити нитку»: втратити посилання на решту списку до того, як переприв'язати.

**3. Як рух по функціональному графу.** Список з можливим циклом — це послідовність `x, f(x), f(f(x)), ...`. Будь-яка така послідовність на скінченній множині колись зациклюється («ρ-форма»), і алгоритм Флойда знаходить і цикл, і вхід у нього, не зберігаючи відвідані стани.

**4. Як рекурсивна структура.** Список — це голова плюс список. Звідси рекурсивні розв'язки: розворот (розвернути хвіст і причепити голову в кінець), злиття (менша голова + злиття решти), сортування злиттям. Вони прозорі, але глибина рекурсії дорівнює довжині списку, тому в JavaScript для довгих списків їх переписують ітеративно, окрім сортування злиттям, де глибина лише log n.

### Ключовий приклад: чи є цикл — трьома способами

```js
const build = (a, c) => {
  const nodes = Array.from({ length: a + c }, (_, id) => ({ id, next: null }));
  nodes.forEach((node, i) => (node.next = nodes[i + 1] ?? (c ? nodes[a] : null)));
  return nodes[0];
};
const withSet = (head) => {
  const seen = new Set();
  for (let node = head; node; node = node.next) {
    if (seen.has(node)) return { entry: node.id, memory: seen.size };
    seen.add(node);
  }
  return { entry: null, memory: seen.size };
};
const floyd = (head) => {
  let slow = head;
  let fast = head;
  while (fast?.next) {
    slow = slow.next;
    fast = fast.next.next;
    if (slow !== fast) continue;
    for (slow = head; slow !== fast; slow = slow.next) fast = fast.next;
    return { entry: slow.id, memory: 2 };
  }
  return { entry: null, memory: 2 };
};
const byReversal = (head) => {
  const flip = (node) => {
    let previous = null;
    while (node) [node.next, previous, node] = [previous, node, node.next];
    return previous;
  };
  const end = flip(head);
  flip(end);
  return { cyclic: end === head && head.next !== null, memory: 2 };
};
for (const solve of [withSet, floyd, byReversal]) console.log(solve.name.padEnd(10), solve(build(3, 4)), solve(build(5, 0)));
```

```text
▶ withSet    { entry: 3, memory: 7 } { entry: null, memory: 5 }
▶ floyd      { entry: 3, memory: 2 } { entry: null, memory: 2 }
▶ byReversal { cyclic: true, memory: 2 } { cyclic: false, memory: 2 }
```

- **Множина відвіданих** ✓ — перше, що варто написати: зрозуміло й одразу дає вхід. O(n) пам'яті.
- **Флойд** ✓ — O(1) пам'яті, вхід теж знаходить.
- **Розворот** ✓ як трюк: якщо є цикл, розвернутий список повертає вас до **голови**. Та він змінює чужі дані, хоч і на мить.

**Урок:** спершу проста версія, потім економна. Різниця між ними — не «правильно» й «неправильно», а O(n) пам'яті, яка не завжди чогось варта.

### Передбачте

1. Швидкий робить три кроки, повільний один. Чи зустрінуться завжди? 2. Список із двох вузлів без циклу. Скільки кіл зробить Флойд? 3. Перетин списків, у яких рівні **значення**, але різні вузли?

*Міркування:* 1 — так: обидва виходять із голови, і після `s` кроків різниця `2s` ділиться на `c` для кожного кратного `c`; потрібно лише, щоб повільний уже був у циклі. 2 — одне: далі `fast` стає `null`. 3 — перетину немає: порівнюють вузли.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| змінити `node.next` до збереження `next` | решта списку втрачена | `const next = node.next` першим рядком |
| не обробити видалення голови | `null` або неправильна голова | сторожовий вузол |
| `fast.next.next` без перевірки `fast.next` | `TypeError` на списках парної довжини | `while (fast && fast.next)` |
| порівнювати значення замість вузлів у перетині | хибний «перетин» з однаковими значеннями | порівнювати посилання `p === q` |
| розрізати навпіл, не обнуливши `slow.next` | нескінченна рекурсія в сортуванні злиттям | `slow.next = null` |
| друга середина при розрізанні списку з двох вузлів | одна половина порожня, рекурсія не завершується | `fast = head.next` для першої середини |
| не відновити список після перевірки паліндрома | зовнішній код бачить зіпсований список | розвернути половину назад |
| `Set` відвіданих там, де можна Флойда | O(n) пам'яті | два вказівники |
| послідовне злиття k списків | O(N·k) | попарне злиття або купа, O(N log k) |
| рекурсивний розворот довгого списку | переповнення стека | ітеративний розворот |

## Шпаргалка

```js
середина: while (fast && fast.next) { slow = slow.next; fast = fast.next.next }
перша середина: fast = head.next або умова fast.next && fast.next.next
цикл: зустріч slow === fast → entry = head; крокувати обома по 1 до зустрічі
n-й з кінця: lead на n + 1 кроків від dummy, потім обидва до кінця; lag.next = lag.next.next
розворот: while (node) { const next = node.next; node.next = prev; prev = node; node = next }
відрізок: before; first = before.next; moved = first.next; first.next = moved.next; moved.next = before.next; before.next = moved
злиття: dummy, tail; менша голова в tail; tail.next = a ?? b
сортування: розрізати першою серединою, mergeSort(ліво), mergeSort(право), merge
перетин: p = p ? p.next : b; q = q ? q.next : a; поки p !== q
```

## Задачі для закріплення

У задачах використовуються `fromArray` і `toArray` з початку нотатки.

### Рівень 1. Два вказівники

**1.** Що виведе код?

```js
const mid = (head) => {
  let slow = head;
  let fast = head;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  return slow?.value;
};
console.log(mid(fromArray([1])), mid(fromArray([1, 2])), mid(fromArray([1, 2, 3])), mid(fromArray([1, 2, 3, 4, 5, 6])), mid(null));
```

**2.** Що виведе код?

```js
const mid = (head) => {
  let slow = head;
  let fast = head.next;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  return slow.value;
};
console.log(mid(fromArray([1])), mid(fromArray([1, 2])), mid(fromArray([1, 2, 3])), mid(fromArray([1, 2, 3, 4, 5, 6])));
```

**3.** Що виведе код?

```js
const hasCycle = (head) => {
  let slow = head;
  let fast = head;
  let steps = 0;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
    steps++;
    if (slow === fast) return steps;
  }
  return false;
};
const a = fromArray([1, 2, 3, 4]);
console.log(hasCycle(a));
a.next.next.next.next = a;
console.log(hasCycle(a));
const self = { value: 0, next: null };
self.next = self;
console.log(hasCycle(self));
```

**4.** Що виведе код?

```js
const list = fromArray(["a", "b", "c", "d", "e"]);
list.next.next.next.next.next = list.next.next;
let slow = list;
let fast = list;
do {
  slow = slow.next;
  fast = fast.next.next;
} while (slow !== fast);
let entry = list;
while (entry !== slow) {
  entry = entry.next;
  slow = slow.next;
}
console.log(entry.value, toArray(list, 8).join(""));
```

**5.** Що виведе код?

```js
const kthFromEnd = (head, k) => {
  let lead = head;
  for (let i = 0; i < k; i++) lead = lead?.next;
  let lag = head;
  while (lead) {
    lead = lead.next;
    lag = lag.next;
  }
  return lag?.value;
};
const l = fromArray([10, 20, 30, 40]);
console.log(kthFromEnd(l, 1), kthFromEnd(l, 4), kthFromEnd(l, 0), kthFromEnd(l, 2));
```

**6.** Що виведе код?

```js
const removeNth = (head, n) => {
  const dummy = { next: head };
  let lead = dummy;
  let lag = dummy;
  for (let i = 0; i <= n; i++) lead = lead.next;
  while (lead) {
    lead = lead.next;
    lag = lag.next;
  }
  lag.next = lag.next.next;
  return dummy.next;
};
console.log(toArray(removeNth(fromArray(["a", "b", "c", "d"]), 1)), toArray(removeNth(fromArray(["a", "b", "c", "d"]), 4)), toArray(removeNth(fromArray(["a", "b"]), 1)));
```

**7.** Що виведе код?

```js
const findDuplicate = (nums) => {
  let slow = nums[0];
  let fast = nums[0];
  do {
    slow = nums[slow];
    fast = nums[nums[fast]];
  } while (slow !== fast);
  slow = nums[0];
  while (slow !== fast) {
    slow = nums[slow];
    fast = nums[fast];
  }
  return slow;
};
console.log(findDuplicate([1, 3, 4, 2, 2]), findDuplicate([3, 1, 3, 4, 2]), findDuplicate([2, 2, 2, 2]));
```

**8.** Що виведе код?

```js
const isHappy = (n) => {
  const next = (x) => [...String(x)].reduce((s, d) => s + d * d, 0);
  let slow = n;
  let fast = next(n);
  while (fast !== 1 && slow !== fast) {
    slow = next(slow);
    fast = next(next(fast));
  }
  return fast === 1;
};
console.log([1, 7, 19, 2, 4, 100].map(isHappy));
```

### Рівень 2. Розворот

**9.** Що виведе код?

```js
const reverse = (head) => {
  let prev = null;
  let steps = 0;
  while (head) {
    const next = head.next;
    head.next = prev;
    prev = head;
    head = next;
    steps++;
  }
  return [prev, steps];
};
const list = fromArray([1, 2, 3]);
const [r, steps] = reverse(list);
console.log(toArray(r), steps, toArray(list), list.next);
```

**10.** Що виведе код?

```js
const brokenReverse = (head) => {
  let prev = null;
  while (head) {
    head.next = prev;
    prev = head;
    head = head.next;
  }
  return prev;
};
console.log(toArray(brokenReverse(fromArray([1, 2, 3, 4]))));
```

**11.** Що виведе код?

```js
const reverseRec = (head) => {
  if (!head || !head.next) return head;
  const h = reverseRec(head.next);
  head.next.next = head;
  head.next = null;
  return h;
};
console.log(toArray(reverseRec(fromArray(["a", "b", "c"]))));
try {
  reverseRec(fromArray(Array.from({ length: 100_000 }, (_, i) => i)));
} catch (e) {
  console.log(e.name);
}
```

**12.** Що виведе код?

```js
const reverseBetween = (head, left, right) => {
  const dummy = { next: head };
  let before = dummy;
  for (let i = 1; i < left; i++) before = before.next;
  const first = before.next;
  for (let i = left; i < right; i++) {
    const moved = first.next;
    first.next = moved.next;
    moved.next = before.next;
    before.next = moved;
  }
  return dummy.next;
};
console.log(toArray(reverseBetween(fromArray([1, 2, 3, 4, 5]), 1, 5)), toArray(reverseBetween(fromArray([1, 2, 3, 4, 5]), 3, 3)), toArray(reverseBetween(fromArray([1, 2, 3, 4, 5]), 4, 5)));
```

**13.** Що виведе код?

```js
const reverseKGroup = (head, k) => {
  const dummy = { next: head };
  let before = dummy;
  for (;;) {
    let check = before;
    for (let i = 0; i < k; i++) {
      check = check.next;
      if (!check) return dummy.next;
    }
    const first = before.next;
    for (let i = 1; i < k; i++) {
      const moved = first.next;
      first.next = moved.next;
      moved.next = before.next;
      before.next = moved;
    }
    before = first;
  }
};
console.log(toArray(reverseKGroup(fromArray([1, 2, 3, 4, 5]), 2)), toArray(reverseKGroup(fromArray([1, 2, 3, 4, 5]), 5)), toArray(reverseKGroup(fromArray([1, 2, 3]), 4)));
```

**14.** Що виведе код?

```js
const printReversed = (head, out = []) => {
  if (!head) return out;
  printReversed(head.next, out);
  out.push(head.value);
  return out;
};
const viaStack = (head) => {
  const st = [];
  for (let n = head; n; n = n.next) st.push(n.value);
  return st.reverse();
};
const list = fromArray([1, 2, 3]);
console.log(printReversed(list), viaStack(list), toArray(list));
```

**15.** Що виведе код?

```js
const reverse = (head) => {
  let prev = null;
  while (head) [head.next, prev, head] = [prev, head, head.next];
  return prev;
};
console.log(toArray(reverse(fromArray([1, 2, 3, 4]))));
```

### Рівень 3. Злиття й сортування

**16.** Що виведе код?

```js
const merge = (a, b) => {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    if (a.value <= b.value) {
      tail.next = a;
      a = a.next;
    } else {
      tail.next = b;
      b = b.next;
    }
    tail = tail.next;
  }
  tail.next = a ?? b;
  return dummy.next;
};
const a = fromArray([1, 2, 5]);
const b = fromArray([3, 4]);
const m = merge(a, b);
console.log(toArray(m), m === a, toArray(a), toArray(b));
```

**17.** Що виведе код?

```js
const merge = (a, b) => {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    if (a.value.k <= b.value.k) {
      tail.next = a;
      a = a.next;
    } else {
      tail.next = b;
      b = b.next;
    }
    tail = tail.next;
  }
  tail.next = a ?? b;
  return dummy.next;
};
const a = fromArray([{ k: 1, s: "a1" }, { k: 2, s: "a2" }]);
const b = fromArray([{ k: 1, s: "b1" }, { k: 2, s: "b2" }]);
console.log(toArray(merge(a, b)).map((x) => x.s).join(" "));
```

**18.** Що виведе код?

```js
const mergeRec = (a, b) => {
  if (!a || !b) return a ?? b;
  if (a.value < b.value) {
    a.next = mergeRec(a.next, b);
    return a;
  }
  b.next = mergeRec(a, b.next);
  return b;
};
console.log(toArray(mergeRec(fromArray([2, 4, 6]), fromArray([1, 3, 5, 7]))), toArray(mergeRec(null, null)));
```

**19.** Що виведе код?

```js
let comparisons = 0;
const merge = (a, b) => {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    comparisons++;
    if (a.value <= b.value) [tail.next, a] = [a, a.next];
    else [tail.next, b] = [b, b.next];
    tail = tail.next;
  }
  tail.next = a ?? b;
  return dummy.next;
};
const lists = [[1, 5], [2, 6], [3, 7], [4, 8]].map(fromArray);
let seq = null;
for (const l of lists) seq = merge(seq, l);
const seqCmp = comparisons;
comparisons = 0;
const lists2 = [[1, 5], [2, 6], [3, 7], [4, 8]].map(fromArray);
const tournament = merge(merge(lists2[0], lists2[1]), merge(lists2[2], lists2[3]));
console.log(toArray(seq), toArray(tournament), seqCmp, comparisons);
```

**20.** Що виведе код?

```js
const split = (head) => {
  let slow = head;
  let fast = head.next;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  const right = slow.next;
  slow.next = null;
  return [toArray(head), toArray(right)];
};
console.log(split(fromArray([1, 2, 3, 4, 5])), split(fromArray([1, 2])), split(fromArray([1])));
```

**21.** Що виведе код?

```js
let depth = 0;
let maxDepth = 0;
const merge = (a, b) => {
  const d = { next: null };
  let t = d;
  while (a && b) {
    if (a.value <= b.value) [t.next, a] = [a, a.next];
    else [t.next, b] = [b, b.next];
    t = t.next;
  }
  t.next = a ?? b;
  return d.next;
};
const sort = (head) => {
  if (!head || !head.next) return head;
  maxDepth = Math.max(maxDepth, ++depth);
  let slow = head;
  let fast = head.next;
  while (fast && fast.next) [slow, fast] = [slow.next, fast.next.next];
  const right = slow.next;
  slow.next = null;
  const res = merge(sort(head), sort(right));
  depth--;
  return res;
};
const big = fromArray(Array.from({ length: 1024 }, (_, i) => (i * 37) % 1024));
const sorted = toArray(sort(big), 2000);
console.log(sorted.slice(0, 5), sorted.length, sorted.every((x, i) => x === i), maxDepth);
```

**22.** Що виведе код?

```js
const insertionSort = (head) => {
  const dummy = { next: null };
  let shifts = 0;
  while (head) {
    const next = head.next;
    let prev = dummy;
    while (prev.next && prev.next.value < head.value) {
      prev = prev.next;
      shifts++;
    }
    head.next = prev.next;
    prev.next = head;
    head = next;
  }
  return [toArray(dummy.next), shifts];
};
console.log(insertionSort(fromArray([3, 1, 2])), insertionSort(fromArray([1, 2, 3, 4])), insertionSort(fromArray([4, 3, 2, 1])));
```

### Рівень 4. Інші класичні задачі

**23.** Що виведе код?

```js
const intersection = (a, b) => {
  let p = a;
  let q = b;
  let steps = 0;
  while (p !== q) {
    p = p ? p.next : b;
    q = q ? q.next : a;
    steps++;
  }
  return [p?.value ?? null, steps];
};
const tail = fromArray([7, 8]);
const a = { value: 1, next: { value: 2, next: { value: 3, next: tail } } };
const b = { value: 9, next: tail };
console.log(intersection(a, b), intersection(fromArray([1]), fromArray([1])), intersection(a, a));
```

**24.** Що виведе код?

```js
const isPal = (head) => {
  const values = toArray(head);
  return values.join() === values.toReversed().join();
};
console.log(isPal(fromArray([1, 2, 1])), isPal(fromArray([1, 22, 1])), isPal(fromArray([12, 1])), isPal(null));
```

**25.** Що виведе код?

```js
const reorder = (head) => {
  let slow = head;
  let fast = head;
  while (fast.next && fast.next.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  let second = slow.next;
  slow.next = null;
  let prev = null;
  while (second) [second.next, prev, second] = [prev, second, second.next];
  for (let a = head, b = prev; b; ) {
    const an = a.next;
    const bn = b.next;
    a.next = b;
    b.next = an;
    a = an;
    b = bn;
  }
  return toArray(head);
};
console.log(reorder(fromArray([1, 2, 3, 4])), reorder(fromArray([1, 2, 3, 4, 5])), reorder(fromArray([1])));
```

**26.** Що виведе код?

```js
const dedupe = (head) => {
  const dummy = { next: head };
  let prev = dummy;
  while (prev.next) {
    let n = prev.next;
    if (n.next && n.next.value === n.value) {
      while (n.next && n.next.value === n.value) n = n.next;
      prev.next = n.next;
    } else prev = prev.next;
  }
  return dummy.next;
};
console.log(toArray(dedupe(fromArray([1, 2, 3, 3, 4, 4, 5]))), toArray(dedupe(fromArray([1, 1, 1, 2, 3]))), toArray(dedupe(fromArray([7, 7]))));
```

**27.** Що виведе код?

```js
const twinSum = (head) => {
  const vals = toArray(head);
  let best = -Infinity;
  for (let i = 0; i < vals.length / 2; i++) best = Math.max(best, vals[i] + vals[vals.length - 1 - i]);
  return best;
};
console.log(twinSum(fromArray([5, 4, 2, 1])), twinSum(fromArray([4, 2, 2, 3])), twinSum(fromArray([1, 100000])));
```

**28.** Що виведе код?

```js
const binaryToNumber = (head) => {
  let n = 0;
  for (let node = head; node; node = node.next) n = n * 2 + node.value;
  return n;
};
console.log(binaryToNumber(fromArray([1, 0, 1])), binaryToNumber(fromArray([0])), binaryToNumber(fromArray([1, 1, 1, 1, 1, 1, 1, 1])));
```

**29.** Що виведе код?

```js
const swapKth = (head, k) => {
  let first = head;
  for (let i = 1; i < k; i++) first = first.next;
  let lead = first;
  let second = head;
  while (lead.next) {
    lead = lead.next;
    second = second.next;
  }
  [first.value, second.value] = [second.value, first.value];
  return toArray(head);
};
console.log(swapKth(fromArray([1, 2, 3, 4, 5]), 2), swapKth(fromArray([1, 2, 3]), 2), swapKth(fromArray([1, 2]), 1));
```

**30.** Що виведе код?

```js
const cycleLength = (head) => {
  let slow = head;
  let fast = head;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
    if (slow === fast) {
      let len = 1;
      for (let n = slow.next; n !== slow; n = n.next) len++;
      return len;
    }
  }
  return 0;
};
const l = fromArray([1, 2, 3, 4, 5, 6]);
l.next.next.next.next.next.next = l.next;
console.log(cycleLength(l), cycleLength(fromArray([1, 2])));
```

**31.** Що виведе код?

```js
const seen = new Set();
const l = fromArray(["a", "b", "c"]);
l.next.next.next = l.next;
let n = l;
while (n && !seen.has(n)) {
  seen.add(n);
  n = n.next;
}
console.log(n?.value, seen.size);
```

**32.** Що виведе код?

```js
const reverseAlternateK = (head, k) => {
  const vals = toArray(head);
  const out = [];
  for (let i = 0; i < vals.length; i += k) {
    const chunk = vals.slice(i, i + k);
    out.push(...((i / k) % 2 === 0 ? chunk.reverse() : chunk));
  }
  return out;
};
console.log(reverseAlternateK(fromArray([1, 2, 3, 4, 5, 6, 7, 8]), 2), reverseAlternateK(fromArray([1, 2, 3, 4, 5]), 3));
```

**33.** Що виведе код?

```js
const mergeAlternate = (a, b) => {
  const head = a;
  while (a && b) {
    const an = a.next;
    const bn = b.next;
    a.next = b;
    b.next = an ?? bn;
    a = an;
    b = bn;
  }
  return toArray(head);
};
console.log(mergeAlternate(fromArray([1, 3, 5]), fromArray([2, 4])), mergeAlternate(fromArray([1]), fromArray([2, 3, 4])));
```

**34.** Що виведе код?

```js
const sortedToBalanced = (head) => {
  if (!head) return null;
  if (!head.next) return { v: head.value };
  let prev = null;
  let slow = head;
  let fast = head;
  while (fast && fast.next) {
    prev = slow;
    slow = slow.next;
    fast = fast.next.next;
  }
  prev.next = null;
  return { v: slow.value, l: sortedToBalanced(head), r: sortedToBalanced(slow.next) };
};
console.log(JSON.stringify(sortedToBalanced(fromArray([1, 2, 3, 4, 5]))));
```

**35.** Що виведе код?

```js
const nextGreater = (head) => {
  const vals = toArray(head);
  const res = Array(vals.length).fill(0);
  const st = [];
  vals.forEach((v, i) => {
    while (st.length && vals[st.at(-1)] < v) res[st.pop()] = v;
    st.push(i);
  });
  return res;
};
console.log(nextGreater(fromArray([2, 7, 4, 3, 5])), nextGreater(fromArray([5, 4, 3])));
```

**36.** Що виведе код?

```js
const deleteMiddle = (head) => {
  if (!head.next) return null;
  let slow = head;
  let fast = head.next.next;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  slow.next = slow.next.next;
  return head;
};
console.log(toArray(deleteMiddle(fromArray([1, 3, 4, 7, 1, 2, 6]))), toArray(deleteMiddle(fromArray([1, 2, 3, 4]))), toArray(deleteMiddle(fromArray([2, 1]))), deleteMiddle(fromArray([1])));
```

### Рівень 5. Питання

**37.** Як алгоритм Флойда знаходить цикл і вхід у нього і чому це працює?

**38.** Чому в задачах на списки так часто використовують сторожовий вузол?

**39.** Як за один прохід видалити n-й вузол з кінця і чому тут потрібен сторож?

**40.** Чому сортування злиттям — найкращий вибір для зв'язних списків?

**41.** Як знайти перетин двох списків за O(1) пам'яті?

**42.** Як перевірити, що список — паліндром, за O(n) часу й O(1) пам'яті, і чому варто відновити список?

### Рівень 6. Практика

**43.** Напишіть `detectCycle(head)`, що повертає `{ start, length, tail }` (значення входу в цикл, довжина циклу, значення останнього вузла перед поверненням) або `null`, і `breakCycle(head)`, що розриває цикл (робить список лінійним) за O(1) пам'яті.

**44.** Напишіть ітеративне сортування злиттям «знизу вгору» для списку (зливати групи розміром 1, 2, 4, ... без рекурсії) з O(1) додаткової пам'яті. Перевірте стабільність і порівняйте з `Array.prototype.toSorted` на випадкових даних.

**45.** Напишіть `mergeKLists(lists)` з мінімальною купою на масиві (власна реалізація `push`/`pop`), що зберігає голови списків. Порівняйте результат і кількість порівнянь з турнірним злиттям на 8 списках по 100 елементів.

**46.** Напишіть `isPalindromeInPlace(head)` з O(1) пам'яті, що відновлює список після перевірки, і доведіть тестом, що після виклику кожен вузол лишився на місці (ті самі об'єкти в тому самому порядку).

**47.** Напишіть `rotateAndSplit(head, k, parts)`: спочатку поверніть список праворуч на `k` позицій (`k` може бути більшим за довжину), а потім розріжте на `parts` послідовних частин якомога рівнішого розміру (перші частини на 1 довші), повернувши масив голів (порожні частини — `null`). Без копіювання вузлів.

**48.** Напишіть `addTwoNumbersForward(a, b)` — додавання чисел, цифри яких зберігаються від старшої до молодшої (`7 -> 2 -> 4 -> 3` — це 7243), без розвороту вхідних списків і без перетворення в число (через стеки). Перевірте на великих числах проти `BigInt`.

**49.** Напишіть `removeZeroSumSublists(head)`: повторно видаляйте з списку послідовні відрізки вузлів із сумою 0, доки такі є, за O(n) за допомогою префіксних сум і `Map` префікс → останній вузол з цим префіксом.

**50.** Порівняйте сортування списку з 200 000 вузлів двома способами: власне сортування злиттям на місці проти «скопіювати в масив, `sort`, переписати значення у вузли». Виведіть, чи результати однакові і чи кількість вузлів збереглася.

### Рівень 7. Глибше

**51.** Знайдіть повторене число серед `1..n` у масиві з `n + 1` елемента, не змінюючи його й без пам'яті.

```js
const duplicate = (a) => {
  let s = a[0],
    f = a[a[0]];
  while (s !== f) {
    s = a[s];
    f = a[a[f]];
  }
  for (s = 0; s !== f;) {
    s = a[s];
    f = a[f];
  }
  return s;
};
console.log(duplicate([1, 3, 4, 2, 2]), duplicate([3, 1, 3, 4, 2]));
```

**52.** Довжина періоду дробу `1/n`.

```js
const period = (n) => {
  const next = (r) => (r * 10) % n;
  let power = 1,
    len = 1,
    t = 1 % n,
    h = next(t);
  while (t !== h) {
    if (power === len) {
      t = h;
      power *= 2;
      len = 0;
    }
    h = next(h);
    len++;
  }
  return h === 0 ? 0 : len;
};
console.log([3, 7, 8, 13, 97].map(period));
```

**53.** Чи є число «щасливим»: сума квадратів цифр зрештою дає 1?

```js
const happy = (n) => {
  const f = (x) => [...String(x)].reduce((s, d) => s + d * d, 0);
  let s = n,
    q = f(n);
  while (q !== 1 && s !== q) {
    s = f(s);
    q = f(f(q));
  }
  return q === 1;
};
console.log([19, 7, 4, 2].map(happy));
```

**54.** Чому `merge` з `<` замість `<=` ламає стабільність?

**55.** Відсортуйте список із нулів, одиниць і двійок за один прохід.

```js
const sort3 = (head) => {
  const d = [0, 1, 2].map(() => ({ next: null }));
  const t = [...d];
  for (let n = head; n; n = n.next) t[n.value] = t[n.value].next = n;
  t[2].next = null;
  t[1].next = d[2].next;
  t[0].next = d[1].next ?? d[2].next;
  return d[0].next ?? d[1].next ?? d[2].next;
};
const out = [];
for (let n = sort3([2, 0, 1, 2, 0].reduceRight((next, value) => ({ value, next }), null)); n; n = n.next)
  out.push(n.value);
console.log(out);
```

**56.** Приберіть повтори в **невпорядкованому** списку: з пам'яттю й без.

```js
const dedupe = (head) => {
  for (let a = head; a; a = a.next)
    for (let b = a; b.next;)
      if (b.next.value === a.value) b.next = b.next.next;
      else b = b.next;
  return head;
};
const out = [];
for (let n = dedupe([3, 1, 3, 2, 1].reduceRight((next, value) => ({ value, next }), null)); n; n = n.next)
  out.push(n.value);
console.log(out);
```

### Відповіді

1. `▶ 1 2 2 4 undefined`

2. `▶ 1 1 2 3`

3. Результат:

   ```text
   ▶ false
   ▶ 4
   ▶ 1
   ```

4. `▶ c abcdecde`

5. `▶ 40 10 undefined 30`

6. `▶ [ 'a', 'b', 'c' ] [ 'b', 'c', 'd' ] [ 'a' ]`

7. `▶ 2 3 2`

8. `▶ [ true, true, true, false, false, true ]`

9. `▶ [ 3, 2, 1 ] 3 [ 1 ] null`

10. `▶ [ 1 ]`

11. Результат:

   ```text
   ▶ [ 'c', 'b', 'a' ]
   ▶ RangeError
   ```

12. `▶ [ 5, 4, 3, 2, 1 ] [ 1, 2, 3, 4, 5 ] [ 1, 2, 3, 5, 4 ]`

13. `▶ [ 2, 1, 4, 3, 5 ] [ 5, 4, 3, 2, 1 ] [ 1, 2, 3 ]`

14. `▶ [ 3, 2, 1 ] [ 3, 2, 1 ] [ 1, 2, 3 ]`

15. `▶ [ 4, 3, 2, 1 ]`

16. `▶ [ 1, 2, 3, 4, 5 ] true [ 1, 2, 3, 4, 5 ] [ 3, 4, 5 ]`

17. `▶ a1 b1 a2 b2`

18. Результат:

   ```text
   ▶ [
   ▶   1, 2, 3, 4,
   ▶   5, 6, 7
   ▶ ] []
   ```

19. Результат:

   ```text
   ▶ [
   ▶   1, 2, 3, 4,
   ▶   5, 6, 7, 8
   ▶ ] [
   ▶   1, 2, 3, 4,
   ▶   5, 6, 7, 8
   ▶ ] 15 12
   ```

20. `▶ [ [ 1, 2, 3 ], [ 4, 5 ] ] [ [ 1 ], [ 2 ] ] [ [ 1 ], [] ]`

21. `▶ [ 0, 1, 2, 3, 4 ] 1024 true 10`

22. `▶ [ [ 1, 2, 3 ], 1 ] [ [ 1, 2, 3, 4 ], 6 ] [ [ 1, 2, 3, 4 ], 0 ]`

23. `▶ [ 7, 7 ] [ null, 1 ] [ 1, 0 ]`

24. `▶ true true false true`

25. `▶ [ 1, 4, 2, 3 ] [ 1, 5, 2, 4, 3 ] [ 1 ]`

26. `▶ [ 1, 2, 5 ] [ 2, 3 ] []`

27. `▶ 6 7 100001`

28. `▶ 5 0 255`

29. `▶ [ 1, 4, 3, 2, 5 ] [ 1, 2, 3 ] [ 2, 1 ]`

30. `▶ 5 0`

31. `▶ b 3`

32. Результат:

   ```text
   ▶ [
   ▶   2, 1, 3, 4,
   ▶   6, 5, 7, 8
   ▶ ] [ 3, 2, 1, 4, 5 ]
   ```

33. `▶ [ 1, 2, 3, 4, 5 ] [ 1, 2, 3, 4 ]`

34. `▶ {"v":3,"l":{"v":2,"l":{"v":1},"r":null},"r":{"v":5,"l":{"v":4},"r":null}}`

35. `▶ [ 7, 0, 5, 5, 0 ] [ 0, 0, 0 ]`

36. `▶ [ 1, 3, 4, 1, 2, 6 ] [ 1, 2, 4 ] [ 2 ] null`

37. Повільний вказівник робить один крок, швидкий — два. Якщо циклу немає, швидкий дійде до `null`. Якщо цикл є, обидва потраплять у нього, і там відстань від швидкого до повільного (у напрямку руху) щокроку зменшується на одиницю, тож вони гарантовано зустрінуться менш ніж за довжину циклу кроків після входу повільного. Для входу: нехай від голови до входу `a` кроків, точка зустрічі на `b` кроків далі від входу, довжина циклу `c`. Повільний пройшов `a + b`, швидкий — удвічі більше, `2(a + b)`, і різниця `a + b` — ціла кількість обертів, тобто кратна `c`. Значить, від точки зустрічі ще `a` кроків приведуть до входу (бо `b + a` кратне `c`). Тому ставимо один вказівник на голову, другий лишаємо в точці зустрічі й рухаємо обидва по кроку — вони зустрінуться саме на вході. Довжину циклу отримуємо, обійшовши цикл від входу. Час O(n), пам'ять O(1).

38. Багато операцій можуть змінити голову: видалення першого елемента, вставка перед ним, злиття, розбиття, розворот відрізка, що починається з першого вузла. Без сторожа кожна така операція потребує окремої гілки «а якщо це голова» і окремої змінної для нової голови, а саме на цих гілках найчастіше трапляються помилки. Сторож `dummy` з `dummy.next = head` дає кожному реальному вузлу попередника, тому код однаковий для всіх позицій, а відповідь — завжди `dummy.next`. В алгоритмах, що будують новий список, сторож дає місце, до якого чіпляється перший вузол результату, тож цикл `tail.next = node; tail = tail.next` не потребує перевірки, чи результат ще порожній. Ціна — один об'єкт.

39. Довжина невідома, тож замість двох проходів (порахувати довжину, потім дійти до позиції) використовують два вказівники з відставанням: обидва стартують зі сторожа, ведучий спочатку робить `n + 1` кроків, а потім обидва рухаються разом, поки ведучий не стане `null`. У цей момент відстаючий стоїть рівно перед вузлом, який треба видалити (між ними весь час `n + 1` вузол), тож `lag.next = lag.next.next`. Сторож потрібен, бо видаляти можна і голову (коли `n` дорівнює довжині): тоді відстаючий лишається на сторожі, і видалення голови виконується тим самим присвоєнням. Відповідь — `dummy.next`. Без сторожа довелося б окремо обробляти цей випадок.

40. Сортування злиттям потребує лише послідовного доступу: розрізати список навпіл (повільним і швидким вказівниками), рекурсивно відсортувати половини і злити їх, на кожному кроці порівнюючи лише голови. Злиття списків виконується на місці переставлянням посилань, без допоміжного масиву, тому додаткова пам'ять — лише стек рекурсії глибини O(log n), а ітеративний варіант знизу вгору обходиться O(1). Складність гарантовано O(n log n) у найгіршому випадку, і сортування стабільне. Швидке сортування на списках незручне (вибір опорного елемента і розбиття гірше працюють без довільного доступу, а найгірший випадок — O(n²)), пірамідальне вимагає довільного доступу, а сортування вставками — O(n²). Альтернатива — скопіювати значення в масив, відсортувати вбудованим `sort` і перебудувати список: часто швидше на практиці, але потребує O(n) пам'яті.

41. Перетин — це перший спільний вузол (за посиланням, не за значенням), після якого списки мають спільний хвіст. Нехай перший список має `a` власних вузлів, другий — `b`, спільний хвіст — `c`. Запускаємо два вказівники по своїх списках, а дійшовши до кінця, кожен перемикається на голову іншого списку. Тоді обидва пройдуть однакову відстань `a + c + b` до точки перетину і опиняться в ній одночасно; якщо перетину немає (`c = 0`), обидва одночасно стануть `null` після `a + b` кроків. Альтернативи: порахувати довжини й вирівняти старт (теж O(1) пам'яті, але два проходи), або `Set` вузлів першого списку (O(a) пам'яті).

42. Знаходимо першу середину повільним і швидким вказівниками, розвертаємо другу половину на місці, а потім ідемо двома вказівниками — від голови і від голови розвернутої половини — порівнюючи значення; при непарній довжині середній елемент лишається в лівій половині й ні з чим не порівнюється. Часу O(n), пам'яті O(1), бо нових вузлів не створюємо. Але перевірка змінила структуру: зовнішній код, що тримає посилання на список, побачить його обрізаним. Тому після порівняння другу половину розвертають назад і причіплюють до середини — функція перевірки не повинна мати побічних ефектів. Простіша альтернатива — скопіювати значення в масив і порівняти з кінців: O(n) пам'яті, зате без мутацій.

43. Один з розв'язків:

   ```js
   function detectCycle(head) {
     let slow = head;
     let fast = head;
     while (fast && fast.next) {
       slow = slow.next;
       fast = fast.next.next;
       if (slow === fast) {
         let entry = head;
         while (entry !== slow) {
           entry = entry.next;
           slow = slow.next;
         }
         let length = 1;
         let last = entry;
         while (last.next !== entry) {
           last = last.next;
           length++;
         }
         return { entry, last, length };
       }
     }
     return null;
   }

   function breakCycle(head) {
     const info = detectCycle(head);
     if (info) info.last.next = null;
     return head;
   }

   const describe = (head) => {
     const info = detectCycle(head);
     return info && { start: info.entry.value, length: info.length, tail: info.last.value };
   };

   const make = (values, cycleTo) => {
     const head = fromArray(values);
     if (cycleTo >= 0) {
       let last = head;
       let target = null;
       for (let i = 0, n = head; n; n = n.next, i++) {
         if (i === cycleTo) target = n;
         last = n;
       }
       last.next = target;
     }
     return head;
   };

   const cases = [make([1, 2, 3, 4, 5], 2), make([1, 2], 0), make([1], 0), make([1, 2, 3], -1)];
   console.log(cases.map(describe), cases.map((c) => toArray(breakCycle(c), 10)));
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   { start: 3, length: 3, tail: 5 },
   ▶   { start: 1, length: 2, tail: 2 },
   ▶   { start: 1, length: 1, tail: 1 },
   ▶   null
   ▶ ] [ [ 1, 2, 3, 4, 5 ], [ 1, 2 ], [ 1 ], [ 1, 2, 3 ] ]
   ```

44. Один з розв'язків:

   ```js
   function mergeSortBottomUp(head) {
     let length = 0;
     for (let n = head; n; n = n.next) length++;
     const dummy = { next: head };

     const cut = (node, size) => {
       for (let i = 1; node && i < size; i++) node = node.next;
       if (!node) return null;
       const rest = node.next;
       node.next = null;
       return rest;
     };

     const mergeInto = (tail, a, b) => {
       while (a && b) {
         if (a.value.key <= b.value.key) {
           tail.next = a;
           a = a.next;
         } else {
           tail.next = b;
           b = b.next;
         }
         tail = tail.next;
       }
       tail.next = a ?? b;
       while (tail.next) tail = tail.next;
       return tail;
     };

     for (let size = 1; size < length; size *= 2) {
       let tail = dummy;
       let cur = dummy.next;
       while (cur) {
         const left = cur;
         const right = cut(left, size);
         cur = cut(right, size);
         tail = mergeInto(tail, left, right);
       }
     }
     return dummy.next;
   }

   let seed = 3;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const items = Array.from({ length: 1000 }, (_, id) => ({ key: rand(50), id }));
   const sortedList = toArray(mergeSortBottomUp(fromArray(items)), 2000);
   const expected = items.toSorted((a, b) => a.key - b.key);
   const same = sortedList.every((x, i) => x === expected[i]);
   console.log(same, sortedList.length, toArray(mergeSortBottomUp(fromArray([{ key: 2, id: "x" }, { key: 1, id: "y" }]))).map((x) => x.id), mergeSortBottomUp(null));
   ```

   Перевірка:

   ```text
   ▶ true 1000 [ 'y', 'x' ] null
   ```

45. Один з розв'язків:

   ```js
   class MinHeap {
     #a = [];
     comparisons = 0;
     constructor(less) {
       this.less = (x, y) => (this.comparisons++, less(x, y));
     }
     get size() {
       return this.#a.length;
     }
     push(x) {
       const a = this.#a;
       a.push(x);
       for (let i = a.length - 1; i > 0; ) {
         const p = (i - 1) >> 1;
         if (!this.less(a[i], a[p])) break;
         [a[i], a[p]] = [a[p], a[i]];
         i = p;
       }
     }
     pop() {
       const a = this.#a;
       const top = a[0];
       const last = a.pop();
       if (a.length) {
         a[0] = last;
         for (let i = 0; ; ) {
           const l = 2 * i + 1;
           const r = l + 1;
           let m = i;
           if (l < a.length && this.less(a[l], a[m])) m = l;
           if (r < a.length && this.less(a[r], a[m])) m = r;
           if (m === i) break;
           [a[i], a[m]] = [a[m], a[i]];
           i = m;
         }
       }
       return top;
     }
   }

   function mergeKLists(lists) {
     const heap = new MinHeap((x, y) => x.value < y.value);
     for (const l of lists) if (l) heap.push(l);
     const dummy = { next: null };
     let tail = dummy;
     while (heap.size) {
       const node = heap.pop();
       tail = tail.next = node;
       if (node.next) heap.push(node.next);
     }
     tail.next = null;
     return [dummy.next, heap.comparisons];
   }

   let tournamentCmp = 0;
   const merge = (a, b) => {
     const d = { next: null };
     let t = d;
     while (a && b) {
       tournamentCmp++;
       if (a.value <= b.value) [t.next, a] = [a, a.next];
       else [t.next, b] = [b, b.next];
       t = t.next;
     }
     t.next = a ?? b;
     return d.next;
   };
   const tournament = (lists) => {
     while (lists.length > 1) {
       const next = [];
       for (let i = 0; i < lists.length; i += 2) next.push(merge(lists[i], lists[i + 1] ?? null));
       lists = next;
     }
     return lists[0] ?? null;
   };

   let seed = 11;
   const rand = () => (seed = (seed * 16807) % 2147483647) % 10000;
   const raw = Array.from({ length: 8 }, () => Array.from({ length: 100 }, rand).sort((a, b) => a - b));
   const [viaHeap, heapCmp] = mergeKLists(raw.map(fromArray));
   const viaTournament = tournament(raw.map(fromArray));
   const expected = raw.flat().sort((a, b) => a - b);
   console.log(JSON.stringify(toArray(viaHeap)) === JSON.stringify(expected), JSON.stringify(toArray(viaTournament)) === JSON.stringify(expected), heapCmp > 0, tournamentCmp <= 800 * 3, mergeKLists([null, null])[0]);
   ```

   Перевірка:

   ```text
   ▶ true true true true null
   ```

46. Один з розв'язків:

   ```js
   const reverse = (head) => {
     let prev = null;
     while (head) {
       const next = head.next;
       head.next = prev;
       prev = head;
       head = next;
     }
     return prev;
   };

   function isPalindromeInPlace(head) {
     if (!head || !head.next) return true;
     let slow = head;
     let fast = head;
     while (fast.next && fast.next.next) {
       slow = slow.next;
       fast = fast.next.next;
     }
     const second = reverse(slow.next);
     let result = true;
     for (let p = head, q = second; q; p = p.next, q = q.next) {
       if (p.value !== q.value) {
         result = false;
         break;
       }
     }
     slow.next = reverse(second);
     return result;
   }

   const nodesOf = (head) => {
     const out = [];
     for (let n = head; n; n = n.next) out.push(n);
     return out;
   };

   const results = ["", "a", "ab", "aa", "aba", "abba", "abca", "racecar", "racecat"].map((s) => {
     const head = fromArray([...s]);
     const before = nodesOf(head);
     const res = isPalindromeInPlace(head);
     const after = nodesOf(head);
     const intact = before.length === after.length && before.every((n, i) => n === after[i]);
     return `${s || "∅"}:${res}${intact ? "" : "!"}`;
   });
   console.log(results.join(" "));
   ```

   Перевірка:

   ```text
   ▶ ∅:true a:true ab:false aa:true aba:true abba:true abca:false racecar:true racecat:false
   ```

47. Один з розв'язків:

   ```js
   function rotateRight(head, k) {
     if (!head) return head;
     let len = 1;
     let tail = head;
     while (tail.next) {
       tail = tail.next;
       len++;
     }
     k %= len;
     if (k === 0) return head;
     tail.next = head;
     let newTail = head;
     for (let i = 1; i < len - k; i++) newTail = newTail.next;
     const newHead = newTail.next;
     newTail.next = null;
     return newHead;
   }

   function splitParts(head, parts) {
     let len = 0;
     for (let n = head; n; n = n.next) len++;
     const base = Math.floor(len / parts);
     let extra = len % parts;
     const out = [];
     let cur = head;
     for (let p = 0; p < parts; p++) {
       const size = base + (extra-- > 0 ? 1 : 0);
       out.push(size ? cur : null);
       for (let i = 1; i < size; i++) cur = cur.next;
       if (size) {
         const next = cur.next;
         cur.next = null;
         cur = next;
       }
     }
     return out;
   }

   const rotateAndSplit = (head, k, parts) => splitParts(rotateRight(head, k), parts);

   console.log(
     rotateAndSplit(fromArray([1, 2, 3, 4, 5, 6, 7]), 2, 3).map((h) => toArray(h)),
     rotateAndSplit(fromArray([1, 2]), 5, 4).map((h) => toArray(h)),
     rotateAndSplit(null, 3, 2),
   );
   ```

   Перевірка:

   ```text
   ▶ [ [ 6, 7, 1 ], [ 2, 3 ], [ 4, 5 ] ] [ [ 2 ], [ 1 ], [], [] ] [ null, null ]
   ```

48. Один з розв'язків:

   ```js
   function addTwoNumbersForward(a, b) {
     const sa = [];
     const sb = [];
     for (let n = a; n; n = n.next) sa.push(n.value);
     for (let n = b; n; n = n.next) sb.push(n.value);
     let carry = 0;
     let head = null;
     while (sa.length || sb.length || carry) {
       const sum = (sa.pop() ?? 0) + (sb.pop() ?? 0) + carry;
       carry = sum >= 10 ? 1 : 0;
       head = { value: sum % 10, next: head };
     }
     return head ?? { value: 0, next: null };
   }

   const digits = (s) => fromArray([...s].map(Number));
   const asString = (h) => toArray(h).join("");
   const x = "9".repeat(30);
   const y = "123456789012345678901234567890";
   const a = digits("7243");
   console.log(asString(addTwoNumbersForward(a, digits("564"))), asString(a), asString(addTwoNumbersForward(digits("0"), digits("0"))), asString(addTwoNumbersForward(digits(x), digits(y))) === String(BigInt(x) + BigInt(y)));
   ```

   Перевірка:

   ```text
   ▶ 7807 7243 0 true
   ```

49. Один з розв'язків:

   ```js
   function removeZeroSumSublists(head) {
     const dummy = { value: 0, next: head };
     const lastWithPrefix = new Map();
     let sum = 0;
     for (let n = dummy; n; n = n.next) {
       sum += n.value;
       lastWithPrefix.set(sum, n);
     }
     sum = 0;
     for (let n = dummy; n; n = n.next) {
       sum += n.value;
       n.next = lastWithPrefix.get(sum).next;
     }
     return dummy.next;
   }

   console.log(toArray(removeZeroSumSublists(fromArray([1, 2, -3, 3, 1]))), toArray(removeZeroSumSublists(fromArray([1, 2, 3, -3, 4]))), toArray(removeZeroSumSublists(fromArray([1, 2, 3, -3, -2]))), toArray(removeZeroSumSublists(fromArray([1, -1]))));
   ```

   Перевірка:

   ```text
   ▶ [ 3, 1 ] [ 1, 2, 4 ] [ 1 ] []
   ```

50. Один з розв'язків:

   ```js
   const merge = (a, b) => {
     const d = { next: null };
     let t = d;
     while (a && b) {
       if (a.value <= b.value) {
         t.next = a;
         a = a.next;
       } else {
         t.next = b;
         b = b.next;
       }
       t = t.next;
     }
     t.next = a ?? b;
     return d.next;
   };

   const mergeSort = (head) => {
     if (!head || !head.next) return head;
     let slow = head;
     let fast = head.next;
     while (fast && fast.next) {
       slow = slow.next;
       fast = fast.next.next;
     }
     const right = slow.next;
     slow.next = null;
     return merge(mergeSort(head), mergeSort(right));
   };

   const viaArray = (head) => {
     const values = [];
     for (let n = head; n; n = n.next) values.push(n.value);
     values.sort((a, b) => a - b);
     let i = 0;
     for (let n = head; n; n = n.next) n.value = values[i++];
     return head;
   };

   const N = 200_000;
   let seed = 5;
   const data = Array.from({ length: N }, () => (seed = (seed * 16807) % 2147483647) % 1_000_000);
   const time = (fn) => {
     const t = performance.now();
     const r = fn();
     return [r, performance.now() - t];
   };
   const [a] = time(() => toArray(mergeSort(fromArray(data)), N));
   const [b] = time(() => toArray(viaArray(fromArray(data)), N));
   console.log(a.length === N && b.length === N, a.every((x, i) => x === b[i]), a[0] <= a[N - 1]);
   ```

   Перевірка:

   ```text
   ▶ true true true
   ```

51. `▶ 2 3`

   Масив — це список, де `next(i) = a[i]`. Повторене значення — два вузли з однаковим наступним, тобто вхід у цикл.

52. `▶ [ 1, 6, 0, 6, 96 ]`

   Остачі від ділення — послідовність `r → 10r mod n`; період дробу — її цикл.

53. `▶ [ true, true, false, false ]`

54. За рівності він узяв би елемент із правого списку раніше за лівий, хоч лівий стояв першим.

55. `▶ [ 0, 0, 1, 2, 2 ]`

   `t[1].next` задають **після** `t[2]`, а `t[0]` — останнім; якщо одиниць немає, `d[1].next` порожній і беремо двійки.

56. `▶ [ 3, 1, 2 ]`

   Без пам'яті — O(n²). Із `Set` відвіданих значень — O(n) часу й O(n) пам'яті.
