# Граф

**Граф** — множина **вершин** і **ребер**, що їх з'єднують. Це найзагальніша зі структур зв'язків: список — граф-ланцюжок, дерево — зв'язний граф без циклів, а соціальна мережа, карта доріг, залежності пакетів у `node_modules`, посилання між вебсторінками, граф модулів у бандлері, стани скінченного автомата, переходи між екранами — довільні графи. Структура даних «граф» відповідає на два питання: як **зберігати** вершини й ребра і як **обходити** їх. Алгоритми на графах (найкоротші шляхи, остовні дерева, компоненти сильної зв'язності) мають окремі нотатки в [graphs/](../../../../../algorithms/graphs/bfs.md); тут — представлення, базові операції, обходи і типові прийоми, на яких ці алгоритми будуються.

Пов'язані нотатки: [bfs.md](../../../../../algorithms/graphs/bfs.md), [dfs.md](../../../../../algorithms/graphs/dfs.md), [dijkstra.md](../../../../../algorithms/graphs/dijkstra.md), [topological-sort.md](../../../../../algorithms/graphs/topological-sort.md), [union-find.md](../../../../../algorithms/graphs/union-find.md), [kruskal.md](../../../../../algorithms/graphs/kruskal.md), [tarjan-scc.md](../../../../../algorithms/graphs/tarjan-scc.md), [BinaryTree.md](../BinaryTree/BinaryTree.md), [Map.md](../Map/Map.md), [Set.md](../Set/Set.md), [Queue.md](../Queue/Queue.md), [Stack.md](../Stack/Stack.md), [Heap.md](../Heap/Heap.md).

## 1. Термінологія

| Термін | Значення |
|---|---|
| неорієнтований граф | ребро `{u, v}` працює в обидва боки (дружба) |
| орієнтований (digraph) | дуга `u → v` має напрямок (підписка, залежність) |
| зважений | ребро має вагу: відстань, ціну, час |
| степінь вершини | кількість інцидентних ребер; в орграфі — вхідний і вихідний степені |
| шлях | послідовність вершин, сусідні з'єднані ребрами; простий — без повторів вершин |
| цикл | шлях, що повертається в початок |
| зв'язний | між будь-якими двома вершинами є шлях; компонента зв'язності — максимальна зв'язна частина |
| сильно зв'язний (орграф) | з кожної вершини є орієнтований шлях у кожну |
| DAG | орієнтований ациклічний граф — залежності, розклади, версії |
| дерево | зв'язний граф без циклів, рівно `V − 1` ребер |
| щільний / розріджений | `E` близько до `V²` / `E` близько до `V` |
| петля, кратні ребра | ребро `v → v`; кілька ребер між тією самою парою (мультиграф) |
| двочастковий | вершини діляться на дві частини, ребра лише між частинами |

`V` — кількість вершин, `E` — ребер. У простому неорієнтованому графі `E ≤ V(V − 1) / 2`, а сума степенів дорівнює `2E` (кожне ребро рахується двічі) — **лема про рукостискання**.

## 2. Представлення

| Представлення | Пам'ять | Чи є ребро u–v | Сусіди v | Коли |
|---|---|---|---|---|
| список суміжності `Map<v, Set/Map>` | O(V + E) | O(1) з `Set` | O(deg v) | майже завжди: реальні графи розріджені |
| матриця суміжності `V × V` | O(V²) | O(1) | O(V) | щільні графи, малі V, Флойд-Воршелл |
| список ребер `[u, v, w][]` | O(E) | O(E) | O(E) | Крускал, Беллман-Форд, серіалізація |
| CSR (стиснені рядки: `offsets` + `targets` у typed arrays) | O(V + E) | O(log deg) | O(deg v) | великі статичні графи, продуктивність |

```js
const edges = [["a", "b"], ["a", "c"], ["b", "c"], ["c", "d"]];
const list = new Map();
for (const [u, v] of edges) {
  if (!list.has(u)) list.set(u, new Set());
  if (!list.has(v)) list.set(v, new Set());
  list.get(u).add(v);
  list.get(v).add(u);
}
const names = [...list.keys()];
const index = new Map(names.map((n, i) => [n, i]));
const matrix = names.map(() => new Array(names.length).fill(0));
for (const [u, v] of edges) matrix[index.get(u)][index.get(v)] = matrix[index.get(v)][index.get(u)] = 1;
console.log(Object.fromEntries([...list].map(([k, s]) => [k, [...s]])));
console.log(matrix.map((row) => row.join("")).join(" "), [...list.values()].reduce((s, n) => s + n.size, 0) / 2);
```

```text
▶ { a: [ 'b', 'c' ], b: [ 'a', 'c' ], c: [ 'a', 'b', 'd' ], d: [ 'c' ] }
▶ 0110 1010 1101 0010 4
```

Ключами `Map` можуть бути будь-які значення — рядки, числа, об'єкти; для об'єктів важливо, що ключ порівнюється за посиланням ([Map.md](../Map/Map.md)). Якщо вершини — числа `0..V−1`, замість `Map` швидше використовувати масив масивів.

## 3. Клас Graph

```js
class Graph {
  #adj = new Map();
  #edgeCount = 0;

  constructor({ directed = false } = {}) {
    this.directed = directed;
  }

  addVertex(v) {
    if (!this.#adj.has(v)) this.#adj.set(v, new Map());
    return this;
  }

  addEdge(u, v, weight = 1) {
    this.addVertex(u).addVertex(v);
    if (!this.#adj.get(u).has(v)) this.#edgeCount++;
    this.#adj.get(u).set(v, weight);
    if (!this.directed) this.#adj.get(v).set(u, weight);
    return this;
  }

  removeEdge(u, v) {
    if (!this.#adj.get(u)?.delete(v)) return false;
    if (!this.directed) this.#adj.get(v).delete(u);
    this.#edgeCount--;
    return true;
  }

  removeVertex(v) {
    if (!this.#adj.has(v)) return false;
    for (const u of [...this.#adj.keys()]) if (u !== v && this.#adj.get(u).has(v)) this.removeEdge(u, v);
    if (this.directed) this.#edgeCount -= this.#adj.get(v).size;
    else if (this.#adj.get(v).has(v)) this.#edgeCount--;
    this.#adj.delete(v);
    return true;
  }

  hasVertex(v) {
    return this.#adj.has(v);
  }

  hasEdge(u, v) {
    return this.#adj.get(u)?.has(v) ?? false;
  }

  weight(u, v) {
    return this.#adj.get(u)?.get(v);
  }

  neighbors(v) {
    return [...(this.#adj.get(v)?.keys() ?? [])];
  }

  degree(v) {
    return this.#adj.get(v)?.size ?? 0;
  }

  inDegree(v) {
    let d = 0;
    for (const m of this.#adj.values()) if (m.has(v)) d++;
    return d;
  }

  get vertices() {
    return [...this.#adj.keys()];
  }

  get order() {
    return this.#adj.size;
  }

  get size() {
    return this.#edgeCount;
  }

  *edges() {
    const seen = new Set();
    for (const [u, m] of this.#adj) {
      for (const [v, w] of m) {
        if (!this.directed) {
          if (seen.has(v)) continue;
        }
        yield [u, v, w];
      }
      seen.add(u);
    }
  }

  reverse() {
    const r = new Graph({ directed: true });
    for (const v of this.#adj.keys()) r.addVertex(v);
    for (const [u, v, w] of this.edges()) r.addEdge(v, u, w);
    return r;
  }
}
const graph = (edges, options) => {
  const g = new Graph(options);
  for (const [u, v, w] of edges) g.addEdge(u, v, w);
  return g;
};
```

```js
const g = graph([["a", "b"], ["a", "c"], ["b", "c"], ["c", "d"]]);
console.log(g.order, g.size, g.neighbors("c"), g.degree("c"), g.hasEdge("d", "c"), [...g.edges()].map(([u, v]) => u + v));
const d = graph([["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"]], { directed: true });
console.log(d.neighbors("c"), d.inDegree("a"), d.hasEdge("b", "a"), d.reverse().neighbors("a"), d.size);
```

```text
▶ 4 4 [ 'a', 'b', 'd' ] 3 true [ 'ab', 'ac', 'bc', 'cd' ]
▶ [ 'a', 'd' ] 1 false [ 'c' ] 4
```

Для неорієнтованого графа ребро зберігається двічі (у списках обох кінців), але рахується як одне. `edges()` для неорієнтованого графа віддає кожне ребро один раз.

## 4. Обходи

**BFS** (у ширину) відвідує вершини хвилями за відстанню від старту і використовує **чергу**. У незваженому графі BFS знаходить **найкоротші шляхи** за кількістю ребер. **DFS** (у глибину) йде якнайглибше, потім повертається, і використовує **стек** (явний або стек викликів). DFS — основа пошуку циклів, топологічного сортування, компонент, мостів і точок зчленування. Обидва — O(V + E). На відміну від дерева, у графі є цикли, тому обов'язкова множина **відвіданих** вершин.

```js
const bfs = (g, start) => {
  const dist = new Map([[start, 0]]);
  const parent = new Map([[start, null]]);
  const queue = [start];
  for (let h = 0; h < queue.length; h++) {
    const u = queue[h];
    for (const v of g.neighbors(u)) {
      if (dist.has(v)) continue;
      dist.set(v, dist.get(u) + 1);
      parent.set(v, u);
      queue.push(v);
    }
  }
  return { order: queue, dist, parent };
};
const pathTo = (parent, target) => {
  if (!parent.has(target)) return null;
  const path = [];
  for (let v = target; v !== null; v = parent.get(v)) path.push(v);
  return path.reverse();
};
const dfs = (g, start) => {
  const order = [];
  const seen = new Set();
  const stack = [start];
  while (stack.length) {
    const u = stack.pop();
    if (seen.has(u)) continue;
    seen.add(u);
    order.push(u);
    const ns = g.neighbors(u);
    for (let i = ns.length - 1; i >= 0; i--) if (!seen.has(ns[i])) stack.push(ns[i]);
  }
  return order;
};
```

```js
const g = graph([[1, 2], [1, 3], [2, 4], [3, 4], [4, 5], [6, 7]]);
const { order, dist, parent } = bfs(g, 1);
console.log(order, Object.fromEntries(dist), pathTo(parent, 5), pathTo(parent, 6), dfs(g, 1));
```

```text
▶ [ 1, 2, 3, 4, 5 ] { '1': 0, '2': 1, '3': 1, '4': 2, '5': 3 } [ 1, 2, 4, 5 ] null [ 1, 2, 4, 3, 5 ]
```

Ітеративний DFS з `seen` при **знятті** зі стека дає той самий порядок, що й рекурсивний, якщо сусідів класти у зворотному порядку. Позначати вершину при **додаванні** до черги (у BFS) обов'язково: інакше одна вершина потрапить у чергу багато разів.

### Шаблон «відвідати всі компоненти»

```js
const g = graph([["a", "b"], ["b", "c"], ["d", "e"]]);
g.addVertex("f");
const components = [];
const seen = new Set();
for (const v of g.vertices) {
  if (seen.has(v)) continue;
  const comp = bfs(g, v).order;
  comp.forEach((x) => seen.add(x));
  components.push(comp);
}
console.log(components);
```

```text
▶ [ [ 'a', 'b', 'c' ], [ 'd', 'e' ], [ 'f' ] ]
```

## 5. Типові задачі на графах

| Задача | Інструмент |
|---|---|
| найкоротший шлях без ваг | BFS |
| найкоротший шлях з невід'ємними вагами | Дейкстра (BFS з купою) — [dijkstra.md](../../../../../algorithms/graphs/dijkstra.md) |
| від'ємні ваги, виявлення від'ємного циклу | Беллман-Форд — [bellman-ford.md](../../../../../algorithms/graphs/bellman-ford.md) |
| усі пари | Флойд-Воршелл — [floyd-warshall.md](../../../../../algorithms/graphs/floyd-warshall.md) |
| евристичний пошук на карті | A* — [a-star.md](../../../../../algorithms/graphs/a-star.md) |
| порядок виконання залежностей, цикл у залежностях | топологічне сортування — [topological-sort.md](../../../../../algorithms/graphs/topological-sort.md) |
| компоненти, динамічне об'єднання | BFS/DFS або union-find — [union-find.md](../../../../../algorithms/graphs/union-find.md) |
| мінімальне остовне дерево | Крускал, Прим — [kruskal.md](../../../../../algorithms/graphs/kruskal.md), [prim.md](../../../../../algorithms/graphs/prim.md) |
| компоненти сильної зв'язності | Тарʼян, Косараджу — [tarjan-scc.md](../../../../../algorithms/graphs/tarjan-scc.md) |
| двочастковість, розфарбування у 2 кольори | BFS/DFS з кольорами |

### Цикли

- **Неорієнтований граф**: цикл є, якщо DFS/BFS зустрічає вже відвідану вершину, яка не є батьком поточної. Або: компонента з `V` вершин має цикл, якщо в ній понад `V − 1` ребер.
- **Орієнтований граф**: «відвідана» недостатньо — потрібні три стани: білий (не бачили), сірий (у поточному шляху рекурсії), чорний (оброблено). Ребро в сіру вершину — цикл.

```js
const hasCycleDirected = (g) => {
  const state = new Map();
  const visit = (u) => {
    state.set(u, "gray");
    for (const v of g.neighbors(u)) {
      if (state.get(v) === "gray") return true;
      if (!state.has(v) && visit(v)) return true;
    }
    state.set(u, "black");
    return false;
  };
  return g.vertices.some((v) => !state.has(v) && visit(v));
};
const dag = graph([["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]], { directed: true });
const cyclic = graph([["a", "b"], ["b", "c"], ["c", "a"]], { directed: true });
console.log(hasCycleDirected(dag), hasCycleDirected(cyclic));
```

```text
▶ false true
```

У DAG «ромб» `a → b → d`, `a → c → d` вершина `d` досягається двічі, але циклу немає — тому проста перевірка «вже відвідана» в орграфі дала б хибний результат.

### Топологічне сортування (Кан)

```js
const topo = (g) => {
  const indeg = new Map(g.vertices.map((v) => [v, 0]));
  for (const [, v] of g.edges()) indeg.set(v, indeg.get(v) + 1);
  const queue = g.vertices.filter((v) => indeg.get(v) === 0);
  for (let h = 0; h < queue.length; h++) {
    for (const v of g.neighbors(queue[h])) {
      indeg.set(v, indeg.get(v) - 1);
      if (indeg.get(v) === 0) queue.push(v);
    }
  }
  return queue.length === g.order ? queue : null;
};
const deps = graph([["types", "utils"], ["utils", "core"], ["types", "core"], ["core", "app"], ["utils", "app"]], { directed: true });
console.log(topo(deps), topo(graph([["x", "y"], ["y", "x"]], { directed: true })));
```

```text
▶ [ 'types', 'utils', 'core', 'app' ] null
```

### Неявні графи

Часто граф не зберігають явно: вершини — стани, а сусіди обчислюються функцією. Клітинки сітки (сусіди — 4 напрямки), слова (сусіди — відрізняються однією літерою), позиції в грі, конфігурації головоломки.

```js
const grid = ["S.#.", "..#.", "#...", "...E"];
const find = (ch) => {
  const r = grid.findIndex((row) => row.includes(ch));
  return [r, grid[r].indexOf(ch)];
};
const [sr, sc] = find("S");
const key = (r, c) => `${r},${c}`;
const dist = new Map([[key(sr, sc), 0]]);
const queue = [[sr, sc]];
for (let h = 0; h < queue.length; h++) {
  const [r, c] = queue[h];
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nr = r + dr;
    const nc = c + dc;
    if (grid[nr]?.[nc] === undefined || grid[nr][nc] === "#" || dist.has(key(nr, nc))) continue;
    dist.set(key(nr, nc), dist.get(key(r, c)) + 1);
    queue.push([nr, nc]);
  }
}
console.log(dist.get(key(...find("E"))), dist.size);
```

```text
▶ 6 13
```

## 6. Складність

| Операція | Список суміжності (`Map` + `Map`/`Set`) | Матриця | Список ребер |
|---|---|---|---|
| пам'ять | O(V + E) | O(V²) | O(E) |
| додати вершину | O(1) | O(V²) (перевиділення) | O(1) |
| додати ребро | O(1) | O(1) | O(1) |
| видалити ребро | O(1) | O(1) | O(E) |
| видалити вершину | O(V + E) (або O(deg) із зворотними списками) | O(V²) | O(E) |
| чи є ребро | O(1) | O(1) | O(E) |
| перебрати сусідів | O(deg v) | O(V) | O(E) |
| BFS / DFS | O(V + E) | O(V²) | O(V · E) |

## 7. Граф у двох масивах

`Map` множин зручна, але на мільйоні ребер це мільйони об'єктів. **CSR** (стиснуті рядки) — два масиви: усі сусіди поспіль і межі, де чиї починаються.

```js
const buildCsr = (n, edges) => {
  const offsets = new Uint32Array(n + 1);
  for (const [from] of edges) offsets[from + 1]++;
  for (let v = 0; v < n; v++) offsets[v + 1] += offsets[v];
  const targets = new Uint32Array(edges.length);
  const next = offsets.slice(0, n);
  for (const [from, to] of edges) targets[next[from]++] = to;
  return { offsets, targets };
};
const small = buildCsr(4, [[0, 1], [2, 3], [0, 2], [1, 3], [2, 0]]);
console.log([...small.offsets], [...small.targets]);

const bfs = ({ offsets, targets }, start) => {
  const distance = new Int32Array(offsets.length - 1).fill(-1);
  const queue = new Uint32Array(offsets.length - 1);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  distance[start] = 0;
  while (head < tail) {
    const v = queue[head++];
    for (let i = offsets[v]; i < offsets[v + 1]; i++) {
      const to = targets[i];
      if (distance[to] !== -1) continue;
      distance[to] = distance[v] + 1;
      queue[tail++] = to;
    }
  }
  return distance;
};
let seed = 4;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const N = 100_000;
const edges = Array.from({ length: 5 * N }, () => [random(N), random(N)]);
const graph = buildCsr(N, edges);
const lists = new Map();
for (const [from, to] of edges) {
  if (!lists.has(from)) lists.set(from, new Set());
  lists.get(from).add(to);
}
const slow = new Map([[0, 0]]);
for (const [v, d] of slow) for (const to of lists.get(v) ?? []) if (!slow.has(to)) slow.set(to, d + 1);
const fast = bfs(graph, 0);
console.log("same distances:", fast.every((d, v) => (slow.get(v) ?? -1) === d), "farthest:", Math.max(...slow.values()));
console.log("megabytes:", (graph.offsets.byteLength + graph.targets.byteLength) / 1e6);
```

```text
▶ [ 0, 2, 3, 5, 5 ] [ 1, 2, 3, 3, 0 ]
▶ same distances: true farthest: 11
▶ megabytes: 2.400004
```

Сусіди вершини `v` — це `targets` від `offsets[v]` до `offsets[v + 1]`. Побудова — **сортування підрахунком** за початком ребра. Чергу теж узято з масиву: кожна вершина потрапляє туди раз, тож місця рівно `n`.

Ціна щільності — незмінність: додати ребро означає зсунути все. Тому CSR будують для читання: карти, аналітика, посилання між сторінками.

## 8. Зустрічний пошук

Найкоротший шлях між двома людьми в соцмережі. BFS з одного боку охоплює `bᵈ` вершин, де `b` — друзів у кожного. А з двох боків — двічі по `b^(d/2)`:

```js
let seed = 12;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const N = 50_000;
const friends = Array.from({ length: N }, () => new Set());
for (let i = 0; i < N * 5; i++) {
  const a = random(N);
  const b = random(N);
  if (a === b) continue;
  friends[a].add(b);
  friends[b].add(a);
}
const oneSided = (from, to) => {
  const distance = new Map([[from, 0]]);
  for (const [v, d] of distance) {
    if (v === to) return { d, seen: distance.size };
    for (const next of friends[v]) if (!distance.has(next)) distance.set(next, d + 1);
  }
  return { d: -1, seen: distance.size };
};
const twoSided = (from, to) => {
  if (from === to) return { d: 0, seen: 1 };
  let near = { seen: new Map([[from, 0]]), edge: [from] };
  let far = { seen: new Map([[to, 0]]), edge: [to] };
  while (near.edge.length && far.edge.length) {
    if (near.edge.length > far.edge.length) [near, far] = [far, near];
    const next = [];
    let best = Infinity;
    for (const v of near.edge) {
      const d = near.seen.get(v) + 1;
      for (const w of friends[v]) {
        if (far.seen.has(w)) best = Math.min(best, d + far.seen.get(w));
        if (near.seen.has(w)) continue;
        near.seen.set(w, d);
        next.push(w);
      }
    }
    if (best < Infinity) return { d: best, seen: near.seen.size + far.seen.size };
    near.edge = next;
  }
  return { d: -1, seen: near.seen.size + far.seen.size };
};
const pairs = Array.from({ length: 30 }, () => [random(N), random(N)]);
const one = pairs.map(([a, b]) => oneSided(a, b));
const two = pairs.map(([a, b]) => twoSided(a, b));
const total = (list) => list.reduce((sum, { seen }) => sum + seen, 0);
console.log("same answers:", one.every(({ d }, i) => d === two[i].d), "| typical distance:", one[0].d);
console.log("work saved more than 10 times:", total(one) > 10 * total(two));
```

```text
▶ same answers: true | typical distance: 6
▶ work saved more than 10 times: true
```

Дві деталі, на яких помиляються: розширювати треба **цілий рівень**, а не першу зустріч приймати за відповідь; і щоразу рухати **меншу** хвилю.

## 9. Шлях через усі ребра: Ейлер

Чи можна намалювати фігуру, не відриваючи олівця? Кожен захід у вершину потребує виходу, тож непарних вершин має бути **нуль** (коло) або **дві** (початок і кінець). Ця умова ще й достатня, а шлях знаходить алгоритм Гіргольцера:

```js
const euler = (edges) => {
  const links = new Map();
  edges.forEach(([a, b], id) => {
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!links.has(from)) links.set(from, []);
      links.get(from).push({ to, id });
    }
  });
  const odd = [...links].filter(([, list]) => list.length % 2 === 1).map(([v]) => v);
  if (odd.length > 2) return null;
  const used = new Set();
  const stack = [odd[0] ?? edges[0][0]];
  const path = [];
  while (stack.length) {
    const list = links.get(stack.at(-1));
    while (list.length && used.has(list.at(-1).id)) list.pop();
    if (list.length) {
      const { to, id } = list.pop();
      used.add(id);
      stack.push(to);
    } else path.push(stack.pop());
  }
  return path.length === edges.length + 1 ? path.join("") : null;
};
console.log("envelope:", euler([..."AB BC CD DA AC BD DE EC".split(" ")].map((e) => [...e])));
console.log("bridges: ", euler(["AB", "AB", "AC", "AC", "AD", "BD", "CD"].map((e) => [...e])));
```

```text
▶ envelope: BADCBDECA
▶ bridges:  null
```

Другий граф — сім мостів Кенігсберга, з яких почалася теорія графів: чотири непарні вершини, шляху немає. Йдемо навмання, доки не застрягнемо, а відступаючи, записуємо вершини: обхідні петлі вставляються самі.

Порівняйте: обійти всі **ребра** — O(E), а всі **вершини** по разу (Гамільтонів шлях) — NP-складна задача.

## 10. Випадковий мандрівник: важливість вершин

Хто важливіший у графі посилань? Не той, на кого більше посилаються, а той, на кого посилаються **важливі**. Означення по колу, і розв'язують його повторенням: мандрівник клацає навмання, а зрідка стрибає куди завгодно.

```js
const links = { home: ["docs", "blog"], docs: ["home", "api"], api: ["docs"], blog: ["home"], orphan: ["home"], pdf: [] };
const names = Object.keys(links);
const rank = (damping = 0.85) => {
  let score = new Map(names.map((name) => [name, 1 / names.length]));
  for (let round = 1; ; round++) {
    const dangling = names.filter((name) => links[name].length === 0).reduce((sum, name) => sum + score.get(name), 0);
    const base = (1 - damping + damping * dangling) / names.length;
    const next = new Map(names.map((name) => [name, base]));
    for (const name of names) for (const to of links[name]) next.set(to, next.get(to) + (damping * score.get(name)) / links[name].length);
    const change = names.reduce((sum, name) => sum + Math.abs(next.get(name) - score.get(name)), 0);
    score = next;
    if (change < 1e-9) return { score, round };
  }
};
const { score, round } = rank();
console.log([...score].sort((a, b) => b[1] - a[1]).map(([name, x]) => `${name} ${x.toFixed(3)}`).join(", "));
console.log("sum:", [...score.values()].reduce((a, b) => a + b, 0).toFixed(6), "converged:", round < 200);
```

```text
▶ home 0.322, docs 0.298, blog 0.166, api 0.156, orphan 0.029, pdf 0.029
▶ sum: 1.000000 converged: true
```

`pdf` — глухий кут: без окремого обліку його частка щокроку **витікала** б, і сума меншала. Стрибки навмання гарантують, що відповідь одна, хоч звідки почни. Математично це власний вектор матриці переходів.

## 11. Транзитивне замикання: хто до кого може дійти

Питання «чи є шлях із u у v» для **всіх** пар одразу. Обхід із кожної вершини коштує O(V·(V+E)). Алгоритм Воршелла думає інакше: дозволимо проходити через вершину 0, потім через 0 і 1, і так далі. Якщо `i` доходить до `k`, то `i` доходить до всього, до чого доходить `k`.

```js
const closure = (n, edges) => {
  const reach = Array.from({ length: n }, () => 0n);
  for (const [u, v] of edges) reach[u] |= 1n << BigInt(v);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      if ((reach[i] >> BigInt(k)) & 1n) reach[i] |= reach[k];
    }
  }
  return reach.map((row) => [...Array(n).keys()].filter((v) => (row >> BigInt(v)) & 1n));
};
console.log(closure(5, [[0, 1], [1, 2], [2, 0], [3, 4]]));
```

```text
▶ [ [ 0, 1, 2 ], [ 0, 1, 2 ], [ 0, 1, 2 ], [ 4 ], [] ]
```

Рядок таблиці — одне число, де біт `v` означає «дійду до v», тож внутрішній цикл став одним «або». Вершина, що є у власному рядку, лежить на циклі: тут це 0, 1 і 2.

Де це трапляється: «від чого залежить цей пакет», «які права успадковує роль», «які клітинки таблиці перерахувати».

Потоки в мережах, розрізи й паросполучення винесено в окремі нотатки — [[10 Найбільший потік]] і [[11 Паросполучення]].

## Кілька способів зрозуміти

**1. Як узагальнення дерева й списку.** Список — кожна вершина має одного наступника; дерево — одного батька й кількох дітей, без циклів; граф знімає всі обмеження. Тому всі прийоми з дерев (рекурсія, обходи) працюють і тут, але потрібна множина відвіданих — бо до вершини можна дійти кількома шляхами.

**2. Як відношення.** Ребро — це факт «u пов'язаний з v»: дружить, залежить, посилається, переходить. Неорієнтований граф — симетричне відношення, орієнтований — довільне, DAG — частковий порядок, топологічне сортування — його лінеаризація.

**3. Як хвилі й лабіринт.** BFS — камінь у воді: хвиля розходиться рівномірно, і вершина відвідується тоді, коли до неї дійшла найкоротша хвиля. DFS — дослідник лабіринту з ниткою Аріадни: іде, доки може, потім повертається до останньої розвилки.

**4. Як матриця.** Матриця суміжності A — лінійна алгебра: елемент `(A^k)[i][j]` — кількість шляхів довжини k з i в j, транспонування — розворот ребер, симетрична матриця — неорієнтований граф. Багато графових алгоритмів (PageRank, спектральна кластеризація) — операції з цією матрицею.

### Ключовий приклад: кого порадити в друзі — трьома способами

Людей на відстані рівно 2, спершу з найбільшою кількістю спільних друзів.

```js
const friends = { ann: ["bob", "cat"], bob: ["ann", "cat", "dan"], cat: ["ann", "bob", "dan", "eve"], dan: ["bob", "cat"], eve: ["cat"] };

const withSets = (person) => {
  const mine = new Set(friends[person]);
  const common = new Map();
  for (const friend of mine) for (const other of friends[friend]) if (other !== person && !mine.has(other)) common.set(other, (common.get(other) ?? 0) + 1);
  return [...common].sort((a, b) => b[1] - a[1]);
};
console.log("count:  ", withSets("ann"));

const withBfs = (person) => {
  const distance = new Map([[person, 0]]);
  for (const [v, d] of distance) if (d < 2) for (const next of friends[v]) if (!distance.has(next)) distance.set(next, d + 1);
  return [...distance].filter(([, d]) => d === 2).map(([v]) => v);
};
console.log("bfs:    ", withBfs("ann"));

const names = Object.keys(friends);
const matrix = names.map((a) => names.map((b) => (friends[a].includes(b) ? 1 : 0)));
const squared = matrix.map((row) => names.map((_, j) => row.reduce((sum, x, k) => sum + x * matrix[k][j], 0)));
const me = names.indexOf("ann");
console.log("matrix: ", names.flatMap((name, j) => (j !== me && !matrix[me][j] && squared[me][j] ? [[name, squared[me][j]]] : [])));
```

```text
▶ count:   [ [ 'dan', 2 ], [ 'eve', 1 ] ]
▶ bfs:     [ 'dan', 'eve' ]
▶ matrix:  [ [ 'dan', 2 ], [ 'eve', 1 ] ]
```

- **Друзі друзів із лічильником** ✓ — відразу й список, і порядок. Для продукту — саме воно.
- **BFS до глибини 2** ✓ — легко узагальнити до «знайомі через три рукостискання», але спільних друзів не рахує.
- **Квадрат матриці** ✓ — `A²[i][j]` і є кількість шляхів довжини 2, тобто спільних друзів. Рахує для **всіх** відразу.

**Урок:** те саме питання можна поставити мовою множин, хвиль і матриць. Виберіть ту, де відповідь виходить без додаткових кроків.

### Передбачте

1. Граф із 6 вершин і 7 ребер. Чи є цикл? 2. Чи може в графі бути рівно одна вершина непарного степеня? 3. Скільки ребер додати до трьох окремих компонент, щоб граф став зв'язним?

*Міркування:* 1 — так: без циклів ребер щонайбільше 5. 2 — ні: сума степенів парна. 3 — два.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| обхід без множини відвіданих | нескінченний цикл або експоненційний час | `Set` відвіданих |
| у BFS позначати вершину при знятті з черги | вершина потрапляє в чергу багато разів | позначати при додаванні |
| пошук циклу в орграфі через «вже відвідана» | ромб у DAG вважається циклом | три стани: білий, сірий, чорний |
| у неорієнтованому графі вважати батька циклом | будь-яке ребро «знаходить цикл» | пропускати батька (але не кратні ребра) |
| обходити лише з однієї вершини | незв'язні компоненти пропущено | цикл по всіх вершинах |
| ключі `Map` — масиви `[r, c]` | кожен масив — новий ключ, пошук не працює | рядок `"r,c"` або число `r * cols + c` |
| `queue.shift()` на великих графах | O(n) на кожне зняття | індекс голови або дек ([Queue.md](../Queue/Queue.md)) |
| рекурсивний DFS на довгих ланцюжках | `RangeError: Maximum call stack size exceeded` | ітеративний DFS |
| матриця для розрідженого графа | O(V²) пам'яті й часу | список суміжності |
| Дейкстра з від'ємними вагами | неправильні відстані | Беллман-Форд |

## Шпаргалка

```js
adj = new Map(); addEdge(u, v): adj.get(u).add(v); неорієнтований — і adj.get(v).add(u)
сума степенів = 2E; дерево: E = V − 1; простий граф: E ≤ V(V − 1)/2
BFS: queue = [s]; seen = {s}; for (h…) for v of adj(u) if !seen → seen.add(v), queue.push(v)
DFS: stack або рекурсія; seen; три кольори для циклів в орграфі
компоненти: for v of vertices if !seen → обхід
шлях: parent у BFS, потім від цілі до старту і reverse
топосорт (Кан): вхідні степені, черга нулів; не всі вершини → цикл
сітка: вершина "r,c", сусіди — 4 напрямки, перевірка меж і стін
```

## Задачі для закріплення

У задачах доступні `Graph` (методи `addVertex`, `addEdge(u, v, w = 1)`, `removeEdge`, `removeVertex`, `hasVertex`, `hasEdge`, `weight`, `neighbors`, `degree`, `inDegree`, `vertices`, `order` — кількість вершин, `size` — кількість ребер, генератор `edges()`, `reverse()`), `graph(edges, { directed })`, `bfs(g, start)` → `{ order, dist, parent }`, `pathTo(parent, target)` і `dfs(g, start)` (порядок обходу).

### Рівень 1. Будова і представлення

**1.** Що виведе код?

```js
const g = graph([[1, 2], [2, 3], [3, 1], [3, 4]]);
const degrees = g.vertices.map((v) => g.degree(v));
console.log(degrees, degrees.reduce((a, b) => a + b, 0), g.size * 2, g.order);
```

**2.** Що виведе код?

```js
const g = graph([["a", "b"], ["a", "b"], ["b", "a"]]);
const d = graph([["a", "b"], ["a", "b"], ["b", "a"]], { directed: true });
console.log(g.size, d.size, g.neighbors("a"), d.neighbors("b"));
```

**3.** Що виведе код?

```js
const g = graph([["x", "y", 5], ["y", "z", 2]]);
g.addEdge("x", "y", 7);
console.log(g.weight("x", "y"), g.weight("y", "x"), g.weight("x", "z"), g.size, [...g.edges()]);
```

**4.** Що виведе код?

```js
const g = graph([["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"]]);
console.log(g.removeEdge("a", "b"), g.removeEdge("a", "b"), g.size, g.removeVertex("c"), g.size, g.vertices, g.neighbors("d"));
```

**5.** Що виведе код?

```js
const d = graph([["a", "b"], ["b", "c"], ["c", "a"], ["a", "d"]], { directed: true });
console.log(d.vertices.map((v) => `${v}:${d.inDegree(v)}/${d.degree(v)}`).join(" "), d.reverse().neighbors("a"), d.reverse().size);
```

**6.** Що виведе код?

```js
const g = new Graph();
g.addEdge("a", "a");
g.addEdge("a", "b");
console.log(g.degree("a"), g.size, g.neighbors("a"), [...g.edges()].length);
g.removeVertex("a");
console.log(g.size, g.vertices);
```

**7.** Що виведе код?

```js
const V = 6;
const edges = [[0, 1], [0, 2], [1, 2], [3, 4]];
const matrix = Array.from({ length: V }, () => new Array(V).fill(0));
for (const [u, v] of edges) matrix[u][v] = matrix[v][u] = 1;
const listCells = V + 2 * edges.length;
console.log(matrix[1].join(""), matrix[5].join(""), V * V, listCells, matrix.flat().filter(Boolean).length);
```

**8.** Що виведе код?

```js
const n = 4;
const offsets = new Uint32Array([0, 2, 3, 4, 4]);
const targets = new Uint32Array([1, 2, 2, 3]);
const neighborsOf = (v) => [...targets.subarray(offsets[v], offsets[v + 1])];
console.log(Array.from({ length: n }, (_, v) => neighborsOf(v)), offsets.at(-1));
```

**9.** Що виведе код?

```js
const a = { name: "a" };
const b = { name: "b" };
const g = graph([[a, b]]);
console.log(g.hasEdge(a, b), g.hasEdge({ name: "a" }, b), g.order);
const grid = new Graph();
grid.addEdge([0, 0], [0, 1]);
console.log(grid.hasVertex([0, 0]), grid.order);
```

**10.** Що виведе код?

```js
const completeEdges = (V) => (V * (V - 1)) / 2;
const isTreeShape = (g) => g.size === g.order - 1;
const t = graph([[1, 2], [1, 3], [3, 4]]);
const c = graph([[1, 2], [2, 3], [3, 1]]);
const f = graph([[1, 2], [3, 4]]);
f.addVertex(5);
console.log(completeEdges(5), completeEdges(1000), isTreeShape(t), isTreeShape(c), isTreeShape(f));
```

### Рівень 2. Обходи

**11.** Що виведе код?

```js
const g = graph([["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"], ["d", "e"]]);
console.log(bfs(g, "a").order, dfs(g, "a"), bfs(g, "e").order, dfs(g, "e"));
```

**12.** Що виведе код?

```js
const g = graph([[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [1, 6]]);
const { dist, parent } = bfs(g, 1);
console.log(Object.fromEntries(dist), pathTo(parent, 4), pathTo(parent, 5));
```

**13.** Що виведе код?

```js
const d = graph([["a", "b"], ["b", "c"], ["d", "a"]], { directed: true });
console.log(bfs(d, "a").order, bfs(d, "d").order, bfs(d, "c").order, bfs(d.reverse(), "c").order);
```

**14.** Що виведе код?

```js
const g = graph([[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [1, 2]]);
let pushes = 0;
const seen = new Set();
const queue = [0];
for (let h = 0; h < queue.length; h++) {
  const u = queue[h];
  if (seen.has(u)) continue;
  seen.add(u);
  for (const v of g.neighbors(u)) {
    if (!seen.has(v)) {
      queue.push(v);
      pushes++;
    }
  }
}
console.log(pushes, queue.length, seen.size);
```

**15.** Що виведе код?

```js
const g = graph([[1, 2], [1, 3], [2, 4], [2, 5], [3, 6]]);
const rec = [];
const seen = new Set();
const visit = (u) => {
  seen.add(u);
  rec.push(u);
  for (const v of g.neighbors(u)) if (!seen.has(v)) visit(v);
};
visit(1);
console.log(rec, dfs(g, 1), JSON.stringify(rec) === JSON.stringify(dfs(g, 1)));
```

**16.** Що виведе код?

```js
const g = graph([["a", "b"], ["b", "c"], ["d", "e"], ["f", "f"]]);
g.addVertex("g");
const seen = new Set();
const sizes = [];
for (const v of g.vertices) {
  if (seen.has(v)) continue;
  const comp = bfs(g, v).order;
  comp.forEach((x) => seen.add(x));
  sizes.push(comp.join(""));
}
console.log(sizes);
```

**17.** Що виведе код?

```js
const g = graph([[1, 2], [2, 3], [3, 4], [5, 6]]);
const pre = [];
const post = [];
const seen = new Set();
const visit = (u) => {
  seen.add(u);
  pre.push(u);
  for (const v of g.neighbors(u)) if (!seen.has(v)) visit(v);
  post.push(u);
};
for (const v of g.vertices) if (!seen.has(v)) visit(v);
console.log(pre.join(""), post.join(""));
```

**18.** Що виведе код?

```js
const g = new Graph();
for (let i = 0; i < 30000; i++) g.addEdge(i, i + 1);
const visit = (u, seen = new Set()) => {
  seen.add(u);
  for (const v of g.neighbors(u)) if (!seen.has(v)) visit(v, seen);
  return seen.size;
};
let result;
try {
  result = visit(0);
} catch (e) {
  result = e.constructor.name;
}
console.log(result, dfs(g, 0).length, bfs(g, 0).dist.get(30000));
```

### Рівень 3. Цикли, порядок, двочастковість

**19.** Що виведе код?

```js
const hasCycle = (g) => {
  const seen = new Set();
  for (const s of g.vertices) {
    if (seen.has(s)) continue;
    const stack = [[s, null]];
    seen.add(s);
    while (stack.length) {
      const [u, p] = stack.pop();
      for (const v of g.neighbors(u)) {
        if (v === p) continue;
        if (seen.has(v)) return true;
        seen.add(v);
        stack.push([v, u]);
      }
    }
  }
  return false;
};
console.log(hasCycle(graph([[1, 2], [2, 3], [3, 4]])), hasCycle(graph([[1, 2], [2, 3], [3, 1]])), hasCycle(graph([[1, 2], [3, 4], [4, 5], [5, 3]])));
```

**20.** Що виведе код?

```js
const naive = (g) => {
  const seen = new Set();
  const visit = (u) => {
    if (seen.has(u)) return true;
    seen.add(u);
    return g.neighbors(u).some(visit);
  };
  return g.vertices.some((v) => !seen.has(v) && visit(v));
};
const colors = (g) => {
  const state = new Map();
  const visit = (u) => {
    state.set(u, 1);
    for (const v of g.neighbors(u)) {
      if (state.get(v) === 1) return true;
      if (!state.has(v) && visit(v)) return true;
    }
    state.set(u, 2);
    return false;
  };
  return g.vertices.some((v) => !state.has(v) && visit(v));
};
const diamond = graph([["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]], { directed: true });
const loop = graph([["a", "b"], ["b", "a"]], { directed: true });
console.log(naive(diamond), colors(diamond), naive(loop), colors(loop));
```

**21.** Що виведе код?

```js
const topo = (g) => {
  const indeg = new Map(g.vertices.map((v) => [v, 0]));
  for (const [, v] of g.edges()) indeg.set(v, indeg.get(v) + 1);
  const queue = g.vertices.filter((v) => indeg.get(v) === 0);
  for (let h = 0; h < queue.length; h++) {
    for (const v of g.neighbors(queue[h])) {
      indeg.set(v, indeg.get(v) - 1);
      if (indeg.get(v) === 0) queue.push(v);
    }
  }
  return queue.length === g.order ? queue : `cycle among ${g.vertices.filter((v) => indeg.get(v) > 0)}`;
};
const course = graph([["math", "physics"], ["math", "cs"], ["cs", "ml"], ["physics", "ml"], ["english", "ml"]], { directed: true });
const bad = graph([["a", "b"], ["b", "c"], ["c", "b"], ["c", "d"]], { directed: true });
console.log(topo(course), topo(bad));
```

**22.** Що виведе код?

```js
const order = [];
const seen = new Set();
const d = graph([["shirt", "tie"], ["tie", "jacket"], ["pants", "shoes"], ["pants", "belt"], ["belt", "jacket"], ["socks", "shoes"]], { directed: true });
const visit = (u) => {
  seen.add(u);
  for (const v of d.neighbors(u)) if (!seen.has(v)) visit(v);
  order.push(u);
};
for (const v of d.vertices) if (!seen.has(v)) visit(v);
console.log(order.reverse());
```

**23.** Що виведе код?

```js
const bipartite = (g) => {
  const color = new Map();
  for (const s of g.vertices) {
    if (color.has(s)) continue;
    color.set(s, 0);
    const queue = [s];
    for (let h = 0; h < queue.length; h++) {
      const u = queue[h];
      for (const v of g.neighbors(u)) {
        if (!color.has(v)) {
          color.set(v, 1 - color.get(u));
          queue.push(v);
        } else if (color.get(v) === color.get(u)) return null;
      }
    }
  }
  return [...color].filter(([, c]) => c === 0).map(([v]) => v);
};
console.log(bipartite(graph([[1, 2], [2, 3], [3, 4], [4, 1]])), bipartite(graph([[1, 2], [2, 3], [3, 1]])), bipartite(graph([[1, 2], [3, 4]])));
```

**24.** Що виведе код?

```js
const g = graph([["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"], ["d", "e"]]);
const cycleEdges = g.size - g.order + 1;
const bridges = [];
for (const [u, v] of [...g.edges()]) {
  g.removeEdge(u, v);
  if (!bfs(g, u).dist.has(v)) bridges.push(`${u}-${v}`);
  g.addEdge(u, v);
}
console.log(cycleEdges, bridges);
```

**25.** Що виведе код?

```js
const d = graph([[1, 2], [2, 3], [3, 1], [3, 4], [4, 5], [5, 4]], { directed: true });
const reach = (g, s) => new Set(bfs(g, s).order);
const r = d.reverse();
const scc = [];
const assigned = new Set();
for (const v of d.vertices) {
  if (assigned.has(v)) continue;
  const fwd = reach(d, v);
  const comp = [...reach(r, v)].filter((x) => fwd.has(x));
  comp.forEach((x) => assigned.add(x));
  scc.push(comp.sort());
}
console.log(scc);
```

**26.** Що виведе код?

```js
const g = graph([[1, 2], [2, 3], [3, 4], [4, 5], [2, 6]]);
const ecc = (v) => Math.max(...bfs(g, v).dist.values());
const eccs = g.vertices.map((v) => [v, ecc(v)]);
const radius = Math.min(...eccs.map(([, e]) => e));
console.log(eccs.map(([v, e]) => `${v}:${e}`).join(" "), Math.max(...eccs.map(([, e]) => e)), eccs.filter(([, e]) => e === radius).map(([v]) => v));
```

**27.** Що виведе код?

```js
const g = graph([["a", "b"], ["b", "d"], ["a", "c"], ["c", "d"], ["a", "e"], ["e", "d"], ["d", "f"]]);
const countPaths = (s, t) => {
  const { dist } = bfs(g, s);
  const ways = new Map([[s, 1]]);
  for (const u of [...dist.keys()].sort((x, y) => dist.get(x) - dist.get(y))) {
    for (const v of g.neighbors(u)) if (dist.get(v) === dist.get(u) + 1) ways.set(v, (ways.get(v) ?? 0) + ways.get(u));
  }
  return ways.get(t);
};
console.log(countPaths("a", "d"), countPaths("a", "f"), countPaths("b", "c"));
```

**28.** Що виведе код?

```js
const A = [[0, 1, 1, 0], [1, 0, 1, 0], [1, 1, 0, 1], [0, 0, 1, 0]];
const mul = (X, Y) => X.map((row) => Y[0].map((_, j) => row.reduce((s, x, k) => s + x * Y[k][j], 0)));
const A2 = mul(A, A);
const A3 = mul(A2, A);
const triangles = A3.reduce((s, row, i) => s + row[i], 0) / 6;
console.log(A2[0], A2[3][3], triangles);
```

**29.** Що виведе код?

```js
const d = graph([["a", "b"], ["b", "c"], ["c", "a"], ["b", "d"]], { directed: true });
const reachableFrom = (v) => bfs(d, v).order.slice(1).sort().join("");
const closure = Object.fromEntries(d.vertices.map((v) => [v, reachableFrom(v)]));
console.log(closure);
```

### Рівень 4. Ваги й неявні графи

**30.** Що виведе код?

```js
const g = graph([["a", "b", 1], ["b", "c", 1], ["a", "c", 5], ["c", "d", 1]]);
const dijkstra = (g, s) => {
  const dist = new Map([[s, 0]]);
  const done = new Set();
  while (done.size < g.order) {
    let u = null;
    for (const [v, d] of dist) if (!done.has(v) && (u === null || d < dist.get(u))) u = v;
    if (u === null) break;
    done.add(u);
    for (const v of g.neighbors(u)) {
      const nd = dist.get(u) + g.weight(u, v);
      if (nd < (dist.get(v) ?? Infinity)) dist.set(v, nd);
    }
  }
  return Object.fromEntries(dist);
};
console.log(dijkstra(g, "a"), Object.fromEntries(bfs(g, "a").dist));
```

**31.** Що виведе код?

```js
const grid = ["..#", ".##", "..."];
const neighbors = (r, c) =>
  [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]].filter(([nr, nc]) => grid[nr]?.[nc] === ".");
const key = (r, c) => r * 3 + c;
const dist = new Map([[0, 0]]);
const queue = [[0, 0]];
for (let h = 0; h < queue.length; h++) {
  const [r, c] = queue[h];
  for (const [nr, nc] of neighbors(r, c)) {
    if (dist.has(key(nr, nc))) continue;
    dist.set(key(nr, nc), dist.get(key(r, c)) + 1);
    queue.push([nr, nc]);
  }
}
console.log(dist.get(key(2, 2)), dist.has(key(0, 2)), neighbors(1, 0));
```

**32.** Що виведе код?

```js
const grid = ["11000", "11010", "00100", "00011"];
const seen = new Set();
let islands = 0;
const sizes = [];
for (let r = 0; r < grid.length; r++) {
  for (let c = 0; c < grid[0].length; c++) {
    if (grid[r][c] !== "1" || seen.has(`${r},${c}`)) continue;
    islands++;
    let size = 0;
    const stack = [[r, c]];
    seen.add(`${r},${c}`);
    while (stack.length) {
      const [x, y] = stack.pop();
      size++;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (grid[nx]?.[ny] === "1" && !seen.has(`${nx},${ny}`)) {
          seen.add(`${nx},${ny}`);
          stack.push([nx, ny]);
        }
      }
    }
    sizes.push(size);
  }
}
console.log(islands, sizes);
```

**33.** Що виведе код?

```js
const words = ["hit", "hot", "dot", "dog", "cog", "lot", "log"];
const dict = new Set(words);
const neighbors = (w) => {
  const out = [];
  for (let i = 0; i < w.length; i++) {
    for (const ch of "abcdefghijklmnopqrstuvwxyz") {
      const next = w.slice(0, i) + ch + w.slice(i + 1);
      if (next !== w && dict.has(next)) out.push(next);
    }
  }
  return out;
};
const parent = new Map([["hit", null]]);
const queue = ["hit"];
for (let h = 0; h < queue.length && !parent.has("cog"); h++) {
  for (const n of neighbors(queue[h])) {
    if (!parent.has(n)) {
      parent.set(n, queue[h]);
      queue.push(n);
    }
  }
}
console.log(neighbors("hot"), pathTo(parent, "cog"));
```

**34.** Що виведе код?

```js
const target = "0202";
const dead = new Set(["0201", "0101", "0102", "1212", "2002"]);
const turn = (s) => {
  const out = [];
  for (let i = 0; i < 4; i++) {
    for (const d of [1, 9]) out.push(s.slice(0, i) + ((Number(s[i]) + d) % 10) + s.slice(i + 1));
  }
  return out;
};
const dist = new Map([["0000", 0]]);
const queue = ["0000"];
for (let h = 0; h < queue.length; h++) {
  const u = queue[h];
  if (u === target) break;
  for (const v of turn(u)) {
    if (dead.has(v) || dist.has(v)) continue;
    dist.set(v, dist.get(u) + 1);
    queue.push(v);
  }
}
console.log(turn("0000").length, dist.get(target), dist.size > 100);
```

**35.** Що виведе код?

```js
const flights = graph([["KBP", "WAW", 100], ["WAW", "LHR", 150], ["KBP", "LHR", 400], ["KBP", "VIE", 120], ["VIE", "LHR", 90]], { directed: true });
const routes = [];
const walk = (u, path, cost) => {
  if (u === "LHR") return routes.push(`${path.join(">")}=${cost}`);
  for (const v of flights.neighbors(u)) if (!path.includes(v)) walk(v, [...path, v], cost + flights.weight(u, v));
};
walk("KBP", ["KBP"], 0);
console.log(routes, routes.map((r) => Number(r.split("=")[1])).sort((a, b) => a - b)[0]);
```

### Рівень 5. Нюанси

**36.** Що виведе код?

```js
const g = graph([[1, 2], [1, 3], [1, 4]]);
const order1 = bfs(g, 1).order;
const h = graph([[1, 4], [1, 3], [1, 2]]);
console.log(order1, bfs(h, 1).order, g.neighbors(1), h.neighbors(1));
```

**37.** Що виведе код?

```js
const g = graph([[1, 2], [2, 3]]);
const visited = [];
for (const v of g.vertices) {
  visited.push(v);
  if (v === 1) g.addEdge(3, 4);
}
console.log(visited, g.vertices);
```

**38.** Що виведе код?

```js
const g = graph([["1", "2"], [1, 2]]);
console.log(g.order, g.vertices, g.hasEdge("1", 2));
```

**39.** Що виведе код?

```js
const queueShift = (n) => {
  const q = Array.from({ length: n }, (_, i) => i);
  const t0 = performance.now();
  while (q.length) q.shift();
  return performance.now() - t0;
};
const queueIndex = (n) => {
  const q = Array.from({ length: n }, (_, i) => i);
  const t0 = performance.now();
  for (let h = 0; h < q.length; h++);
  return performance.now() - t0;
};
const n = 100_000;
console.log(queueIndex(n) <= queueShift(n));
```

**40.** Що виведе код?

```js
const g = graph([["a", "b"], ["b", "c"]]);
const snapshot = g.neighbors("b");
snapshot.push("z");
console.log(g.neighbors("b"), g.hasEdge("b", "z"), g.degree("missing"), g.neighbors("missing"));
```

### Рівень 6. Питання

**41.** Як вибрати представлення графа — список суміжності, матрицю чи список ребер?

**42.** Чому BFS знаходить найкоротші шляхи в незваженому графі, а DFS — ні?

**43.** Чим відрізняється пошук циклу в неорієнтованому й орієнтованому графі?

**44.** Що таке топологічне сортування і де воно трапляється в JS-екосистемі?

**45.** Чому обхід графа без множини відвіданих вершин небезпечний навіть для DAG?

**46.** Що таке неявний граф і як його обходити?

### Рівень 7. Практика

**47.** Реалізуйте функцію `shortestPath(g, start, end)` на базі Дейкстри з бінарною купою (власна мінімальна купа з парами `[distance, vertex]` і лінивим видаленням застарілих записів), що повертає `{ distance, path }` або `null`. Перевірте на графі доріг і на випадковому графі проти простого O(V²) Дейкстри.

**48.** Реалізуйте `cloneGraph(node)` — глибоке копіювання зв'язного графа вузлів `{ val, neighbors: [] }` (з циклами) через BFS і `Map` «оригінал → копія», та функцію `serialize(node)`, що повертає список суміжності за `val` у порядку BFS. Перевірте, що копія має ту саму структуру й не містить жодного оригінального вузла.

**49.** Напишіть `buildOrder(packages)` для монорепозиторію: вхід — об'єкт `{ name: [dependencies] }`, вихід — «хвилі» пакетів, які можна збирати паралельно (кожна хвиля залежить лише від попередніх), або помилка з одним знайденим циклом у вигляді `a -> b -> a`. Використайте алгоритм Кана для хвиль і DFS з кольорами для пошуку циклу.

**50.** Реалізуйте алгоритм пошуку **мостів** (ребер, видалення яких збільшує кількість компонент) за O(V + E) через DFS з часом входу `tin` і найменшим досяжним часом `low`, ітеративно (без рекурсії). Порівняйте з наївним методом «видалити ребро і перевірити зв'язність» на випадковому графі.

### Рівень 8. Глибше

**51.** Скільки шляхів довжини 3 з A до A у трикутнику?

```js
const A = [
  [0, 1, 1],
  [1, 0, 1],
  [1, 1, 0],
];
const mul = (x, y) => x.map((r) => y[0].map((_, j) => r.reduce((s, v, k) => s + v * y[k][j], 0)));
const cube = mul(mul(A, A), A);
console.log(cube[0][0], (cube[0][0] + cube[1][1] + cube[2][2]) / 6);
```

**52.** Чи двочастковий граф? Поверніть частини.

```js
const parts = (g) => {
  const c = new Map();
  for (const s of Object.keys(g)) {
    if (c.has(s)) continue;
    c.set(s, 0);
    const q = [s];
    for (const v of q)
      for (const w of g[v]) {
        if (!c.has(w)) {
          c.set(w, 1 - c.get(v));
          q.push(w);
        } else if (c.get(w) === c.get(v)) return null;
      }
  }
  return [...c]
    .filter(([, x]) => x === 0)
    .map(([v]) => v)
    .join("");
};
console.log(
  parts({ a: ["x", "y"], b: ["y"], x: ["a"], y: ["a", "b"] }),
  parts({ a: ["b", "c"], b: ["a", "c"], c: ["a", "b"] }),
);
```

**53.** Виконайте задачі паралельно: які можна робити разом на кожному кроці?

```js
const layers = (deps) => {
  const left = new Map(Object.entries(deps).map(([k, v]) => [k, new Set(v)]));
  const out = [];
  while (left.size) {
    const ready = [...left].filter(([, d]) => d.size === 0).map(([k]) => k);
    if (!ready.length) throw new Error("Cycle");
    for (const k of ready) left.delete(k);
    for (const d of left.values()) for (const k of ready) d.delete(k);
    out.push(ready.join("+"));
  }
  return out.join(" > ");
};
console.log(layers({ types: [], utils: ["types"], ui: ["types"], app: ["utils", "ui"] }));
```

**54.** Чому в зустрічному пошуку перша зустріч не завжди дає найкоротший шлях?

**55.** Зберіть слово: з пар літер відновіть ланцюжок (кожну пару вжито раз).

```js
const chain = (pairs) => {
  const g = Map.groupBy(pairs, (p) => p[0]);
  const ins = new Set(pairs.map((p) => p[1]));
  const s = [pairs.map((p) => p[0]).find((v) => !ins.has(v)) ?? pairs[0][0]],
    out = [];
  while (s.length) {
    const list = g.get(s.at(-1));
    if (list?.length) s.push(list.pop()[1]);
    else out.push(s.pop());
  }
  return out.reverse().join("");
};
console.log(chain(["el", "he", "lo", "ll"]));
```

**56.** Чи є в CSR ребро `u → v` швидше ніж за O(степеня)?

```js
const has = (o, t, u, v) => {
  let a = o[u],
    b = o[u + 1];
  while (a < b) {
    const m = (a + b) >> 1;
    if (t[m] < v) a = m + 1;
    else b = m;
  }
  return a < o[u + 1] && t[a] === v;
};
console.log(has([0, 3, 4], [1, 5, 9, 2], 0, 5), has([0, 3, 4], [1, 5, 9, 2], 1, 5));
```

**57.** Чому прості числа вхідних посилань легко накрутити, а PageRank важче?

**58.** Чому в алгоритмі Воршелла цикл за `k` мусить бути зовнішнім?

### Відповіді

1. `▶ [ 2, 2, 3, 1 ] 8 8 4`

2. `▶ 1 2 [ 'b' ] [ 'a' ]`

3. `▶ 7 7 undefined 2 [ [ 'x', 'y', 7 ], [ 'y', 'z', 2 ] ]`

4. `▶ true false 3 true 0 [ 'a', 'b', 'd' ] []`

5. `▶ a:1/2 b:1/1 c:1/1 d:1/0 [ 'c' ] 4`

6. Результат:

   ```text
   ▶ 2 2 [ 'a', 'b' ] 2
   ▶ 0 [ 'b' ]
   ```

7. `▶ 101000 000000 36 14 8`

8. `▶ [ [ 1, 2 ], [ 2 ], [ 3 ], [] ] 4`

9. Результат:

   ```text
   ▶ true false 2
   ▶ false 2
   ```

10. `▶ 10 499500 true false false`

11. `▶ [ 'a', 'b', 'c', 'd', 'e' ] [ 'a', 'b', 'd', 'c', 'e' ] [ 'e', 'd', 'b', 'c', 'a' ] [ 'e', 'd', 'b', 'a', 'c' ]`

12. `▶ { '1': 0, '2': 1, '3': 2, '4': 3, '5': 2, '6': 1 } [ 1, 2, 3, 4 ] [ 1, 6, 5 ]`

13. `▶ [ 'a', 'b', 'c' ] [ 'd', 'a', 'b', 'c' ] [ 'c' ] [ 'c', 'b', 'a', 'd' ]`

14. `▶ 6 7 5`

15. `▶ [ 1, 2, 4, 5, 3, 6 ] [ 1, 2, 4, 5, 3, 6 ] true`

16. `▶ [ 'abc', 'de', 'f', 'g' ]`

17. `▶ 123456 432165`

18. `▶ RangeError 30001 30000`

19. `▶ false true true`

20. `▶ true false true true`

21. `▶ [ 'math', 'english', 'physics', 'cs', 'ml' ] cycle among b,c,d`

22. Результат:

   ```text
   ▶ [
   ▶   'socks',  'pants',
   ▶   'belt',   'shoes',
   ▶   'shirt',  'tie',
   ▶   'jacket'
   ▶ ]
   ```

23. `▶ [ 1, 3 ] null [ 1, 3 ]`

24. `▶ 1 [ 'c-d', 'd-e' ]`

25. `▶ [ [ 1, 2, 3 ], [ 4, 5 ] ]`

26. `▶ 1:4 2:3 3:2 4:3 5:4 6:4 4 [ 3 ]`

27. `▶ 3 3 2`

28. `▶ [ 2, 1, 1, 1 ] 1 1`

29. `▶ { a: 'bcd', b: 'acd', c: 'abd', d: '' }`

30. `▶ { a: 0, b: 1, c: 2, d: 3 } { a: 0, b: 1, c: 1, d: 2 }`

31. `▶ 4 false [ [ 2, 0 ], [ 0, 0 ] ]`

32. `▶ 4 [ 4, 1, 1, 2 ]`

33. `▶ [ 'dot', 'lot', 'hit' ] [ 'hit', 'hot', 'dot', 'dog', 'cog' ]`

34. `▶ 8 6 true`

35. `▶ [ 'KBP>WAW>LHR=250', 'KBP>LHR=400', 'KBP>VIE>LHR=210' ] 210`

36. `▶ [ 1, 2, 3, 4 ] [ 1, 4, 3, 2 ] [ 2, 3, 4 ] [ 4, 3, 2 ]`

37. `▶ [ 1, 2, 3 ] [ 1, 2, 3, 4 ]`

38. `▶ 4 [ '1', '2', 1, 2 ] false`

39. `▶ true`

40. `▶ [ 'a', 'c' ] false 0 []`

41. Список суміжності (у JS — `Map` вершини на `Set` або `Map` сусідів) займає O(V + E) пам'яті, перебирає сусідів вершини за O(степеня) і перевіряє ребро за O(1) у середньому, якщо сусіди — множина. Реальні графи (соцмережі, дороги, залежності) розріджені, тому це представлення за замовчуванням, і на ньому BFS і DFS працюють за O(V + E). Матриця суміжності займає O(V²) пам'яті незалежно від кількості ребер, зате перевірка ребра — один доступ до масиву, а деякі алгоритми (Флойд-Воршелл, піднесення матриці до степеня для підрахунку шляхів, щільні задачі з малим V) природно працюють з нею; для розрідженого графа вона марнує пам'ять, і перебір сусідів коштує O(V). Список ребер — найкомпактніший і найпростіший формат для зберігання й передачі, його використовують алгоритми, що перебирають усі ребра (Крускал після сортування за вагою, Беллман-Форд), але пошук сусідів у ньому — O(E). Для великих статичних графів застосовують CSR — масиви зсувів і цілей у typed arrays, що дає компактність і локальність пам'яті.

42. BFS обробляє вершини в порядку черги: спочатку старт (відстань 0), потім усіх його сусідів (відстань 1), потім їхніх ще не бачених сусідів (відстань 2) і так далі. Черга завжди містить вершини щонайбільше двох сусідніх рівнів, і вершина отримує відстань у момент першого виявлення — від вершини, що сама була на найменшій відстані. Тому жодна вершина не може бути виявлена «пізніше, ніж треба»: якби існував коротший шлях, вершина була б знайдена на попередньому рівні. Масив батьків дає й сам шлях. DFS іде однією гілкою якомога глибше і може дійти до вершини довгим обхідним шляхом раніше, ніж коротким, а позначивши її відвіданою, більше не повернеться до неї коротшим шляхом. Тому DFS корисний для структурних питань (досяжність, цикли, топологічний порядок, компоненти), але не для відстаней. Для зважених графів і BFS не підходить — потрібен Дейкстра (BFS з чергою з пріоритетом) або, при вагах 0 і 1, BFS з деком.

43. У неорієнтованому графі кожне ребро видно з обох кінців, тому при обході ми завжди «бачимо» батька, з якого прийшли, як уже відвідану вершину. Отже, цикл є тоді, коли обхід натрапляє на відвідану вершину, яка не є батьком поточної (окремо треба обробляти кратні ребра й петлі, якщо вони дозволені). Еквівалентно: компонента з k вершинами — дерево тоді й лише тоді, коли в ній рівно k − 1 ребро. Union-find теж знаходить цикл: ребро між вершинами, що вже в одній множині, замикає цикл. В орієнтованому графі вершина може бути досягнута кількома шляхами без циклу (ромб у DAG), тож ознака «вже відвідана» нічого не означає. Потрібні три стани: не відвідана, «у процесі» (на поточному шляху рекурсії DFS) і завершена. Цикл існує тоді, коли DFS знаходить ребро у вершину в стані «у процесі» — тобто ребро назад до предка. Альтернатива — алгоритм Кана: якщо топологічне сортування не включило всі вершини, решта лежить на циклах.

44. Топологічне сортування орієнтованого ациклічного графа — лінійний порядок вершин, у якому кожне ребро u → v веде вперед, тобто u стоїть перед v. Воно існує тоді й лише тоді, коли граф ацикличний, і зазвичай не єдине. Алгоритм Кана рахує вхідні степені, кладе в чергу всі вершини з нульовим степенем, виймає їх по одній, додає в результат і зменшує степені сусідів; якщо врешті не всі вершини в результаті — є цикл. Варіант на DFS додає вершину в список після обробки всіх її нащадків і розвертає список. У JS-світі це порядок встановлення й збирання пакетів з урахуванням залежностей (npm, pnpm, монорепозиторії з Nx чи Turborepo, де задачі запускаються після задач залежностей), порядок обчислення модулів ES (з виявленням циклічних імпортів), порядок ініціалізації провайдерів у DI-контейнерах на кшталт NestJS, перерахунок обчислюваних значень у реактивних системах і таблицях, планування міграцій баз даних і кроків CI.

45. Якщо в графі є цикл, обхід без позначок ходитиме по ньому нескінченно: черга BFS чи стек DFS ніколи не спорожніють, або рекурсія переповнить стек. Але навіть у графі без циклів до однієї вершини може вести багато шляхів, і без множини відвіданих вершина обробляється стільки разів, скільки шляхів до неї веде. Кількість шляхів може зростати експоненційно: ланцюжок з k «ромбів» (кожен — розгалуження на дві гілки, що знову сходяться) має 2^k шляхів від початку до кінця, тож обхід без позначок робить 2^k кроків замість O(V + E). Тому позначка відвіданості — не оптимізація, а умова лінійності. У BFS вершину позначають при додаванні в чергу, а не при знятті, інакше вона може потрапити в чергу кілька разів. Для задач, де справді потрібні всі шляхи (перебір маршрутів), відвіданість відстежують лише на поточному шляху з поверненням назад, свідомо погоджуючись на експоненційний час.

46. Неявний граф не зберігається як список вершин і ребер; замість цього є правило, що для стану повертає сусідні стани. Приклади: клітинки сітки (сусіди — до чотирьох або восьми клітинок, якщо вони в межах і не стіни), слова, що відрізняються однією літерою, положення кодового замка (кожне колесо на ±1), стани головоломки, позиції в грі, конфігурації в задачах планування. Такий граф може бути величезним або нескінченним, тож будувати його повністю наперед непотрібно і часто неможливо. Обходять його тими самими BFS і DFS: замість `g.neighbors(u)` викликають функцію генерації сусідів, а множину відвіданих тримають для станів, які вже бачили. Важливо мати хороший ключ стану для `Set`/`Map`: рядок `"r,c"` або число `r * cols + c` замість масиву, бо масиви порівнюються за посиланням. BFS дає найменшу кількість ходів; для великих просторів станів допомагають двосторонній BFS, A* з евристикою та обмеження глибини.

47. Один з розв'язків:

   ```js
   class MinHeap {
     #a = [];
     get size() {
       return this.#a.length;
     }
     push(item) {
       const a = this.#a;
       a.push(item);
       let i = a.length - 1;
       while (i > 0) {
         const p = (i - 1) >> 1;
         if (a[p][0] <= a[i][0]) break;
         [a[p], a[i]] = [a[i], a[p]];
         i = p;
       }
     }
     pop() {
       const a = this.#a;
       const top = a[0];
       const last = a.pop();
       if (a.length) {
         a[0] = last;
         let i = 0;
         for (;;) {
           const l = 2 * i + 1;
           const r = l + 1;
           let m = i;
           if (l < a.length && a[l][0] < a[m][0]) m = l;
           if (r < a.length && a[r][0] < a[m][0]) m = r;
           if (m === i) break;
           [a[m], a[i]] = [a[i], a[m]];
           i = m;
         }
       }
       return top;
     }
   }

   function shortestPath(g, start, end) {
     const dist = new Map([[start, 0]]);
     const parent = new Map([[start, null]]);
     const heap = new MinHeap();
     heap.push([0, start]);
     while (heap.size) {
       const [d, u] = heap.pop();
       if (d > dist.get(u)) continue;
       if (u === end) return { distance: d, path: pathTo(parent, end) };
       for (const v of g.neighbors(u)) {
         const nd = d + g.weight(u, v);
         if (nd < (dist.get(v) ?? Infinity)) {
           dist.set(v, nd);
           parent.set(v, u);
           heap.push([nd, v]);
         }
       }
     }
     return null;
   }

   function simpleDijkstra(g, s) {
     const dist = new Map(g.vertices.map((v) => [v, Infinity]));
     dist.set(s, 0);
     const done = new Set();
     for (let k = 0; k < g.order; k++) {
       let u = null;
       for (const v of g.vertices) if (!done.has(v) && (u === null || dist.get(v) < dist.get(u))) u = v;
       if (dist.get(u) === Infinity) break;
       done.add(u);
       for (const v of g.neighbors(u)) dist.set(v, Math.min(dist.get(v), dist.get(u) + g.weight(u, v)));
     }
     return dist;
   }

   const roads = graph([["Kyiv", "Zhytomyr", 140], ["Zhytomyr", "Rivne", 190], ["Rivne", "Lviv", 210], ["Kyiv", "Vinnytsia", 270], ["Vinnytsia", "Khmelnytskyi", 120], ["Khmelnytskyi", "Ternopil", 110], ["Ternopil", "Lviv", 130], ["Zhytomyr", "Khmelnytskyi", 180]]);
   let seed = 17;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const random = new Graph({ directed: true });
   for (let i = 0; i < 300; i++) random.addVertex(i);
   for (let i = 0; i < 2000; i++) random.addEdge(rand(300), rand(300), 1 + rand(50));
   const ref = simpleDijkstra(random, 0);
   const agree = random.vertices.every((v) => {
     const r = shortestPath(random, 0, v);
     return r ? r.distance === ref.get(v) : ref.get(v) === Infinity;
   });
   console.log(shortestPath(roads, "Kyiv", "Lviv"), shortestPath(roads, "Lviv", "Nowhere"), agree);
   ```

   Перевірка:

   ```text
   ▶ { distance: 540, path: [ 'Kyiv', 'Zhytomyr', 'Rivne', 'Lviv' ] } null true
   ```

48. Один з розв'язків:

   ```js
   function cloneGraph(node) {
     if (!node) return null;
     const copies = new Map([[node, { val: node.val, neighbors: [] }]]);
     const queue = [node];
     for (let h = 0; h < queue.length; h++) {
       const u = queue[h];
       for (const v of u.neighbors) {
         if (!copies.has(v)) {
           copies.set(v, { val: v.val, neighbors: [] });
           queue.push(v);
         }
         copies.get(u).neighbors.push(copies.get(v));
       }
     }
     return copies.get(node);
   }

   function serialize(node) {
     const out = {};
     const seen = new Set([node]);
     const queue = [node];
     for (let h = 0; h < queue.length; h++) {
       const u = queue[h];
       out[u.val] = u.neighbors.map((n) => n.val);
       for (const v of u.neighbors) if (!seen.has(v)) {
         seen.add(v);
         queue.push(v);
       }
     }
     return out;
   }

   const collect = (node) => {
     const seen = new Set([node]);
     const queue = [node];
     for (let h = 0; h < queue.length; h++) for (const v of queue[h].neighbors) if (!seen.has(v)) {
       seen.add(v);
       queue.push(v);
     }
     return seen;
   };

   const nodes = [1, 2, 3, 4].map((val) => ({ val, neighbors: [] }));
   const link = (a, b) => {
     nodes[a - 1].neighbors.push(nodes[b - 1]);
     nodes[b - 1].neighbors.push(nodes[a - 1]);
   };
   link(1, 2);
   link(2, 3);
   link(3, 4);
   link(4, 1);
   const copy = cloneGraph(nodes[0]);
   const originals = collect(nodes[0]);
   const copied = collect(copy);
   const sc = structuredClone(nodes[0]);
   console.log(serialize(copy), JSON.stringify(serialize(copy)) === JSON.stringify(serialize(nodes[0])), [...copied].some((n) => originals.has(n)), copied.size, collect(sc).size, cloneGraph(null));
   ```

   Перевірка:

   ```text
   ▶ { '1': [ 2, 4 ], '2': [ 1, 3 ], '3': [ 2, 4 ], '4': [ 3, 1 ] } true false 4 4 null
   ```

49. Один з розв'язків:

   ```js
   function buildOrder(packages) {
     const g = new Graph({ directed: true });
     for (const [name, deps] of Object.entries(packages)) {
       g.addVertex(name);
       for (const d of deps) g.addEdge(d, name);
     }
     const indeg = new Map(g.vertices.map((v) => [v, g.inDegree(v)]));
     const waves = [];
     let current = g.vertices.filter((v) => indeg.get(v) === 0).sort();
     let placed = 0;
     while (current.length) {
       waves.push(current);
       placed += current.length;
       const next = [];
       for (const u of current) {
         for (const v of g.neighbors(u)) {
           indeg.set(v, indeg.get(v) - 1);
           if (indeg.get(v) === 0) next.push(v);
         }
       }
       current = next.sort();
     }
     if (placed === g.order) return waves;
     const state = new Map();
     const stack = [];
     let cycle = null;
     const visit = (u) => {
       state.set(u, "gray");
       stack.push(u);
       for (const v of g.neighbors(u)) {
         if (cycle) return;
         if (state.get(v) === "gray") {
           cycle = [...stack.slice(stack.indexOf(v)), v];
           return;
         }
         if (!state.has(v)) visit(v);
       }
       stack.pop();
       state.set(u, "black");
     };
     for (const v of g.vertices) if (!state.has(v) && !cycle) visit(v);
     throw new Error(`cycle: ${cycle.join(" -> ")}`);
   }

   const repo = {
     app: ["ui", "api-client", "utils"],
     ui: ["utils", "tokens"],
     "api-client": ["utils", "types"],
     utils: ["types"],
     types: [],
     tokens: [],
     docs: ["ui"],
   };
   console.log(buildOrder(repo));
   try {
     buildOrder({ a: ["b"], b: ["c"], c: ["a"], d: [] });
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ [
   ▶   [ 'tokens', 'types' ],
   ▶   [ 'utils' ],
   ▶   [ 'api-client', 'ui' ],
   ▶   [ 'app', 'docs' ]
   ▶ ]
   ▶ cycle: a -> c -> b -> a
   ```

50. Один з розв'язків:

   ```js
   function bridges(g) {
     const tin = new Map();
     const low = new Map();
     const result = [];
     let timer = 0;
     for (const root of g.vertices) {
       if (tin.has(root)) continue;
       tin.set(root, timer);
       low.set(root, timer++);
       const stack = [[root, null, g.neighbors(root), 0]];
       while (stack.length) {
         const frame = stack.at(-1);
         const [u, parent, ns] = frame;
         if (frame[3] < ns.length) {
           const v = ns[frame[3]++];
           if (v === parent) continue;
           if (tin.has(v)) low.set(u, Math.min(low.get(u), tin.get(v)));
           else {
             tin.set(v, timer);
             low.set(v, timer++);
             stack.push([v, u, g.neighbors(v), 0]);
           }
         } else {
           stack.pop();
           if (parent !== null) {
             low.set(parent, Math.min(low.get(parent), low.get(u)));
             if (low.get(u) > tin.get(parent)) result.push([parent, u].sort((a, b) => a - b).join("-"));
           }
         }
       }
     }
     return result.sort();
   }

   function naiveBridges(g) {
     const out = [];
     const components = () => {
       const seen = new Set();
       let count = 0;
       for (const v of g.vertices) {
         if (seen.has(v)) continue;
         count++;
         bfs(g, v).order.forEach((x) => seen.add(x));
       }
       return count;
     };
     const base = components();
     for (const [u, v] of [...g.edges()]) {
       g.removeEdge(u, v);
       if (components() > base) out.push([u, v].sort((a, b) => a - b).join("-"));
       g.addEdge(u, v);
     }
     return out.sort();
   }

   const sample = graph([[1, 2], [2, 3], [3, 1], [3, 4], [4, 5], [5, 6], [6, 4], [6, 7]]);
   let seed = 3;
   const rand = (m) => (seed = (seed * 16807) % 2147483647) % m;
   const random = new Graph();
   for (let i = 0; i < 60; i++) random.addVertex(i);
   for (let i = 0; i < 75; i++) {
     const u = rand(60);
     const v = rand(60);
     if (u !== v) random.addEdge(u, v);
   }
   console.log(bridges(sample), JSON.stringify(bridges(random)) === JSON.stringify(naiveBridges(random)), bridges(random).length > 0);
   ```

   Перевірка:

   ```text
   ▶ [ '3-4', '6-7' ] true true
   ```

51. `▶ 2 1`

   Два: за годинниковою стрілкою й проти. Слід куба, поділений на 6, — кількість трикутників у графі.

52. `▶ ab null`

53. `▶ types > utils+ui > app`

54. Усередині одного рівня вершини мають різну відстань до **іншого** боку. Треба закінчити рівень і взяти найменшу суму.

55. `▶ hello`

   Ейлерів шлях у графі літер. Так само збирають ДНК із коротких уривків.

56. `▶ true false`

   Якщо сусідів кожної вершини відсортовано — двійковим пошуком.

57. Тисяча порожніх сторінок має мізерний власний ранг і передає майже нічого. Накручувати треба посилання з уже важливих сторінок.

58. Після кроку `k` таблиця знає всі шляхи з проміжними вершинами 0…k. Якщо `k` усередині, пара `i`, `j` розглядається один раз, коли потрібних відрізків ще може не бути, і частину шляхів буде пропущено.
