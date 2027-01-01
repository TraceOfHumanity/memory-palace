# Проєкт — мова SQL і планувальник

Знизу вже є сховище, що пережило сотні аварій. Поставимо на нього справжню мову: `SELECT` зі з'єднаннями, групуванням і впорядкуванням, індекси, транзакції — і планувальник, який сам вирішує, як відповідати. А щоб не вірити собі на слово, віддамо однакові випадкові запити нашій базі й SQLite: кожна розбіжність — наша помилка.

Пов'язані нотатки: [[22 Проєкт — сховище бази]], [[02 Реляційна алгебра і числення]], [[14 Алгоритми з'єднання]], [[17 Пошук плану]], [[22 Проєкт — власний компілятор]], [[Теорія баз даних — зміст]].

---

Код спирається на файли з попередніх нотаток: `disk.mjs`, `pager.mjs`, `codec.mjs`, `tree.mjs` — [[22 Проєкт — сховище бази]].

## 1. Від тексту до дерева

Розбір — рекурсивний спуск, а вирази — за силою зв'язування ([[22 Проєкт — власний компілятор]]). Результат — дані, в яких ще немає жодного рішення, **як** виконувати.

`sql.mjs`

```js
const TOKEN = /\s*(?:(\d+)|'((?:[^']|'')*)'|([A-Za-z_]\w*)|(<=|>=|<>|[-+*=<>(),.;]))/y;
export const tokenize = (text) => {
  const out = [];
  for (TOKEN.lastIndex = 0; text.slice(TOKEN.lastIndex).trim(); ) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) throw new Error(`unexpected character near: ${text.slice(at, at + 10).trim()}`);
    if (m[1] !== undefined) out.push({ value: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ value: m[2].replaceAll("''", "'") });
    else out.push({ word: (m[3] ?? m[4]).toLowerCase() });
  }
  return out;
};
const LEVELS = [["or"], ["and"], ["not"], ["=", "<>", "<", "<=", ">", ">="], ["+", "-"], ["*"]];
const AGGREGATES = ["count", "sum", "min", "max", "avg"];
const RESERVED = ["join", "on", "where", "group", "having", "order", "limit", "set", "from", "as"];
export const parse = (text) => {
  const tokens = tokenize(text);
  let at = 0;
  const peek = (...words) => words.every((w, i) => tokens[at + i]?.word === w);
  const accept = (...words) => peek(...words) && Boolean((at += words.length));
  const fail = () => {
    throw new Error(`syntax error near ${tokens[at]?.word ?? tokens[at]?.value ?? "end"}`);
  };
  const expect = (...words) => accept(...words) || fail();
  const name = () => (/^[a-z_]/.test(tokens[at]?.word ?? "") && !RESERVED.includes(tokens[at].word) ? tokens[at++].word : fail());
  const list = (item) => {
    const out = [item()];
    while (accept(",")) out.push(item());
    return out;
  };
  const inside = (item) => {
    expect("(");
    const out = item();
    expect(")");
    return out;
  };
  const primary = () => {
    if (tokens[at]?.value !== undefined) return { op: "value", value: tokens[at++].value };
    if (accept("null")) return { op: "value", value: null };
    if (accept("-")) return { op: "-", args: [{ op: "value", value: 0 }, primary()] };
    if (peek("(")) return inside(() => expression(0));
    const first = name();
    if (AGGREGATES.includes(first) && peek("(")) return { op: "aggregate", name: first, arg: inside(() => (accept("*") ? null : expression(0))) };
    return accept(".") ? { op: "column", table: first, name: name() } : { op: "column", name: first };
  };
  const expression = (level) => {
    if (level === LEVELS.length) return primary();
    if (level === 2) return accept("not") ? { op: "not", args: [expression(2)] } : expression(3);
    let left = expression(level + 1);
    for (;;) {
      const op = LEVELS[level].find((w) => peek(w));
      if (op) {
        at++;
        left = { op, args: [left, expression(level + 1)] };
      } else if (level === 3 && accept("is", "not", "null")) left = { op: "not", args: [{ op: "isnull", args: [left] }] };
      else if (level === 3 && accept("is", "null")) left = { op: "isnull", args: [left] };
      else if (level === 3 && accept("in")) left = inside(() => list(() => expression(4))).map((v) => ({ op: "=", args: [left, v] })).reduce((a, b) => ({ op: "or", args: [a, b] }));
      else return left;
    }
  };
  const where = () => (accept("where") ? expression(0) : null);
  const select = () => {
    const items = accept("*") ? null : list(() => ({ value: expression(0), name: accept("as") ? name() : null }));
    expect("from");
    const table = () => {
      const t = name();
      return { name: t, alias: tokens[at]?.word && !RESERVED.includes(tokens[at].word) && /^[a-z]/.test(tokens[at].word) ? name() : t };
    };
    const [tables, tests] = [[table()], []];
    while (accept("join")) {
      tables.push(table());
      expect("on");
      tests.push(expression(0));
    }
    const filter = where();
    if (filter) tests.push(filter);
    const group = accept("group", "by") ? list(() => expression(0)) : null;
    const having = accept("having") ? expression(0) : null;
    const order = accept("order", "by") ? list(() => ({ value: expression(0), desc: accept("desc") || (accept("asc"), false) })) : [];
    const limit = accept("limit") ? tokens[at++].value : Infinity;
    return { kind: "select", items, tables, tests, group, having, order, limit };
  };
  const statement = () => {
    if (accept("explain")) return { ...statement(), explain: true };
    if (accept("select")) return select();
    if (accept("create", "table")) return { kind: "table", name: name(), columns: inside(() => list(() => {
      const column = { name: name(), type: name(), key: false, required: false };
      for (;;) {
        if (accept("primary", "key")) column.key = true;
        else if (accept("not", "null")) column.required = true;
        else return column;
      }
    })) };
    const unique = accept("create", "unique", "index");
    if (unique || accept("create", "index")) {
      const index = { kind: "index", unique, name: name() };
      expect("on");
      return { ...index, table: name(), columns: inside(() => list(name)) };
    }
    if (accept("insert", "into")) {
      const table = name();
      const columns = peek("(") ? inside(() => list(name)) : null;
      expect("values");
      return { kind: "insert", table, columns, rows: list(() => inside(() => list(() => expression(0)))) };
    }
    if (accept("update")) {
      const table = name();
      expect("set");
      const set = list(() => {
        const column = name();
        expect("=");
        return [column, expression(0)];
      });
      return { kind: "update", table, set, test: where() };
    }
    if (accept("delete", "from")) return { kind: "delete", table: name(), test: where() };
    for (const kind of ["begin", "commit", "rollback", "analyze"]) if (accept(kind)) return { kind };
    return fail();
  };
  const out = [];
  while (at < tokens.length) {
    out.push(statement());
    if (at < tokens.length) expect(";");
  }
  return out;
};
```

```js
import { parse } from "./sql.mjs";

const show = (e) => (e.op === "value" ? JSON.stringify(e.value) : e.op === "column" ? [e.table, e.name].filter(Boolean).join(".") : `(${e.args.length > 1 ? `${show(e.args[0])} ${e.op} ${show(e.args[1])}` : `${e.op} ${show(e.args[0])}`})`);
const [query] = parse("SELECT name FROM users u JOIN orders o ON u.id = o.user WHERE NOT age < 18 AND city IN ('Lviv', 'Kyiv') OR amount > 2 + 3 * 4");
console.log(query.tables, "\n" + query.tests.map(show).join("\n"));
```

```text
[ { name: 'users', alias: 'u' }, { name: 'orders', alias: 'o' } ] 
(u.id = o.user)
(((not (age < 18)) and ((city = "Lviv") or (city = "Kyiv"))) or (amount > (2 + (3 * 4))))
```

## 2. Вирази з «невідомо»

Кожен вираз перетворюємо на функцію від **середовища**: масиву, де на місці t лежить поточний рядок таблиці t. Тризначна логіка: істина — 1, хиба — 0, невідомо — null.

`eval.mjs`

```js
const rank = (v) => (v === null ? 0 : typeof v === "number" ? 1 : 2);
export const compare = (a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
const both = (fn) => (a, b) => (a === null || b === null ? null : Number(fn(a, b)));
const OPS = {
  "+": both((a, b) => a + b),
  "-": both((a, b) => a - b),
  "*": both((a, b) => a * b),
  "=": both((a, b) => compare(a, b) === 0),
  "<>": both((a, b) => compare(a, b) !== 0),
  "<": both((a, b) => compare(a, b) < 0),
  "<=": both((a, b) => compare(a, b) <= 0),
  ">": both((a, b) => compare(a, b) > 0),
  ">=": both((a, b) => compare(a, b) >= 0),
  and: (a, b) => (a === 0 || b === 0 ? 0 : a === null || b === null ? null : Number(a !== 0 && b !== 0)),
  or: (a, b) => ((a !== null && a !== 0) || (b !== null && b !== 0) ? 1 : a === null || b === null ? null : 0),
  not: (a) => (a === null ? null : Number(a === 0)),
  isnull: (a) => Number(a === null),
};
export const truthy = (v) => v !== null && v !== 0;
export const resolve = (tables) => (expr) => {
  const walk = (e) => {
    if (e.op === "aggregate") return { ...e, arg: e.arg && walk(e.arg) };
    if (e.op !== "column") return e.args ? { ...e, args: e.args.map(walk) } : e;
    const found = tables.flatMap((t, i) => (e.table && e.table !== t.alias ? [] : t.columns.flatMap((c, j) => (c.name === e.name ? [[i, j]] : []))));
    if (found.length !== 1) throw new Error(`${found.length ? "ambiguous" : "no such"} column: ${e.table ? `${e.table}.` : ""}${e.name}`);
    return { ...e, at: found[0] };
  };
  return walk(expr);
};
export const uses = (e, out = new Set()) => {
  if (e.at) out.add(e.at[0]);
  for (const child of [...(e.args ?? []), ...(e.arg ? [e.arg] : [])]) uses(child, out);
  return out;
};
export const compile = (e, aggregates) => {
  if (e.op === "value") return () => e.value;
  if (e.op === "column") return (env) => env[e.at[0]]?.[e.at[1]] ?? null;
  if (e.op === "aggregate") {
    if (!aggregates) throw new Error(`misuse of aggregate: ${e.name}()`);
    const i = aggregates.push({ name: e.name, arg: e.arg ? compile(e.arg) : () => 1 }) - 1;
    return (env) => env.totals[i];
  }
  const fn = OPS[e.op];
  const [a, b] = e.args.map((x) => compile(x, aggregates));
  return b ? (env) => fn(a(env), b(env)) : (env) => fn(a(env));
};
export const conjuncts = (e) => (e.op === "and" ? e.args.flatMap(conjuncts) : [e]);
```

## 3. Планувальник

Умови розсипаємо на **кон'юнкти** — і кожен спрацює на найранішому кроці, де вже відомі всі його таблиці: це й є «вибір донизу». Для кожної таблиці три шляхи:

- **scan** — уся таблиця;
- **search** — індексом: рівності зліва, далі один діапазон;
- **hash** — побудувати таблицю за рівністю з уже приєднаними.

Порядок обирає динамічне програмування по підмножинах, дерева — ліві.

`plan.mjs`

```js
import { compile, conjuncts, uses } from "./eval.mjs";

const FLIP = { "=": "=", "<": ">", "<=": ">=", ">": "<", ">=": "<=" };
const within = (set, mask) => [...set].every((t) => mask & (1 << t));
export const makePlan = (tables, tests) => {
  const facts = tests.flatMap(conjuncts).map((e) => ({ e, uses: uses(e), test: compile(e) }));
  const sides = facts.flatMap(({ e }) => (FLIP[e.op] ? [[e.args[0], e.op, e.args[1]], [e.args[1], FLIP[e.op], e.args[0]]] : [])).filter(([a]) => a.op === "column").map(([a, op, b]) => ({ table: a.at[0], column: a.at[1], op, other: b, uses: uses(b) })).filter((s) => !s.uses.has(s.table));
  const rows = (t) => tables[t].stats?.rows ?? 1000;
  const distinct = (t, c) => Math.max(1, tables[t].stats?.distinct[c] ?? (c === tables[t].key ? rows(t) : 10));
  const filled = (t, c) => tables[t].stats?.filled[c] ?? 1;
  const chance = ({ e }) => {
    const columns = (e.args ?? []).filter((a) => a.op === "column");
    if (e.op === "=") return columns.length ? 1 / Math.max(...columns.map((a) => distinct(...a.at))) : 0.5;
    return e.op === "isnull" ? 0.1 : e.op === "or" ? 0.5 : columns.reduce((p, a) => p * filled(...a.at), 1 / 3);
  };
  const size = (mask) => tables.reduce((n, _, t) => (mask & (1 << t) ? n * rows(t) : n), 1) * facts.filter((f) => f.uses.size && within(f.uses, mask)).reduce((p, f) => p * chance(f), 1);
  const ways = (t, mask, left) => {
    const ready = sides.filter((s) => s.table === t && within(s.uses, mask));
    const out = [{ how: "scan", cost: left * rows(t) }];
    const indexes = tables[t].indexes ?? [];
    for (const index of tables[t].key >= 0 ? [{ name: "primary key", columns: [tables[t].key], primary: true }, ...indexes] : indexes) {
      const equal = [];
      for (const c of index.columns) {
        const s = ready.find((r) => r.column === c && r.op === "=");
        if (!s) break;
        equal.push(s);
      }
      const next = index.columns[equal.length];
      const low = ready.find((s) => s.column === next && s.op[0] === ">");
      const high = ready.find((s) => s.column === next && s.op[0] === "<");
      if (!equal.length && !low && !high) continue;
      const matches = rows(t) * equal.reduce((p, s) => p / distinct(t, s.column), 1) * (low ? 1 / 3 : 1) * (high ? 1 / 3 : 1) * (low || high ? filled(t, next) : 1);
      out.push({ how: "search", cost: left * (3 + (index.primary ? 1 : 4) * matches), index, equal: equal.map((s) => compile(s.other)), low: low && compile(low.other), high: high && compile(high.other), depth: equal.length });
    }
    const keys = ready.filter((s) => s.op === "=" && s.uses.size);
    if (keys.length) out.push({ how: "hash", cost: 2 * rows(t) + left, keys: keys.map((s) => s.column), probes: keys.map((s) => compile(s.other)) });
    return out.reduce((a, b) => (b.cost < a.cost ? b : a));
  };
  const best = new Map([[0, { cost: 0, steps: [] }]]);
  for (let mask = 0; mask < (1 << tables.length) - 1; mask++) for (let t = 0; t < tables.length; t++) {
    if (mask & (1 << t)) continue;
    const { cost, steps } = best.get(mask);
    const way = ways(t, mask, mask ? size(mask) : 1);
    const now = mask | (1 << t);
    if (best.has(now) && best.get(now).cost <= cost + way.cost) continue;
    const fresh = facts.filter((f) => within(f.uses, now) && !(f.uses.size ? within(f.uses, mask) : mask));
    const own = fresh.filter((f) => [...f.uses].every((u) => u === t));
    best.set(now, { cost: cost + way.cost, steps: [...steps, { ...way, table: t, own: own.map((f) => f.test), tests: fresh.filter((f) => !own.includes(f)).map((f) => f.test), rows: size(now) }] });
  }
  return best.get((1 << tables.length) - 1);
};
export const explain = (tables, { steps }) => steps.map((s) => {
  const t = tables[s.table];
  const name = t.alias === t.name ? t.name : `${t.name} ${t.alias}`;
  const how = s.how === "search" ? `search ${name} by ${s.index.name} (${s.index.columns.slice(0, s.depth + (s.low || s.high ? 1 : 0)).map((c, i) => `${t.columns[c].name}${i < s.depth ? "=" : s.low && s.high ? "<>" : s.low ? ">" : "<"}`).join(" ")})` : s.how === "hash" ? `hash ${name} on ${s.keys.map((c) => t.columns[c].name).join(", ")}` : `scan ${name}`;
  return `${how}  ~${Math.max(1, Math.round(s.rows))} rows`;
});
```

## 4. База

Каталог — теж дерево, із коренем на сторінці 1. Рядок таблиці: ключ — закодований первинний ключ, значення — усі стовпці. Індекс: ключ — (стовпці…, первинний ключ), значення порожнє.

Виконання — генератори з [[15 Виконання запиту]]: кожен крок плану бере середовища й доповнює їх рядком своєї таблиці. Індексний пошук повертає **надмножину**, а всі умови перевіряються знову: так помилка в межах може коштувати швидкості, але не правильності — якщо межі не завузькі.

`database.mjs`

```js
import { decode, encode } from "./codec.mjs";
import { compare, compile, resolve, truthy } from "./eval.mjs";
import { Pager } from "./pager.mjs";
import { explain, makePlan } from "./plan.mjs";
import { parse } from "./sql.mjs";
import { nodes, Tree } from "./tree.mjs";

const starts = (key, prefix) => key.length >= prefix.length && key.subarray(0, prefix.length).equals(prefix);
const START = {
  count: [0, (n) => n + 1],
  sum: [null, (s, v) => (s ?? 0) + v],
  min: [null, (m, v) => (m === null || compare(v, m) < 0 ? v : m)],
  max: [null, (m, v) => (m === null || compare(v, m) > 0 ? v : m)],
  avg: [null, (s, v) => [(s?.[0] ?? 0) + v, (s?.[1] ?? 0) + 1]],
};
export class Database {
  constructor(name, options) {
    this.pager = new Pager(name, nodes, options);
    if (this.pager.count < 2) {
      Tree.create(this.pager);
      this.pager.commit();
    }
    this.catalog = new Tree(this.pager, 1);
    this.open = false;
    this.read = 0;
    this.load();
  }
  load() {
    this.tables = new Map([...this.catalog.scan()].map(([, v]) => JSON.parse(v)).map((t) => [t.name, t]));
  }
  save(table) {
    this.tables.set(table.name, table);
    this.catalog.set(encode([table.name]), Buffer.from(JSON.stringify(table)));
  }
  table(name) {
    const found = this.tables.get(name);
    if (!found) throw new Error(`no such table: ${name}`);
    return found;
  }
  tree(root) {
    return new Tree(this.pager, root);
  }
  exec(text) {
    let result = { columns: [], rows: [] };
    for (const statement of parse(text)) result = this.run(statement) ?? { columns: [], rows: [] };
    return result;
  }
  query(text) {
    const { columns, rows } = this.exec(text);
    return rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
  }
  run(s) {
    if (s.kind === "begin") return void (this.open = true);
    if (s.kind === "commit" || s.kind === "rollback") {
      this.open = false;
      this.pager[s.kind]();
      return void this.load();
    }
    if (s.kind === "select") return this.select(s);
    const point = this.open ? this.pager.savepoint() : null;
    try {
      this[{ table: "createTable", index: "createIndex" }[s.kind] ?? s.kind](s);
      if (!this.open) this.pager.commit();
    } catch (error) {
      point ? this.pager.restore(point) : this.pager.rollback();
      this.load();
      throw error;
    }
  }
  createTable({ name, columns }) {
    if (this.tables.has(name)) throw new Error(`table ${name} already exists`);
    this.save({ name, columns: columns.map(({ name, type, required }) => ({ name, type, required })), key: columns.findIndex((c) => c.key), root: Tree.create(this.pager).root, indexes: [] });
  }
  createIndex({ name, table: on, columns, unique }) {
    const table = structuredClone(this.table(on));
    const index = { name, unique, columns: columns.map((c) => resolve([{ ...table, alias: on }])({ op: "column", name: c }).at[1]), root: Tree.create(this.pager).root };
    table.indexes.push(index);
    for (const row of this.rows(table)) this.link(table, index, row);
    this.save(table);
  }
  link(table, index, row) {
    const values = index.columns.map((c) => row[c]);
    const key = encode(values);
    const tree = this.tree(index.root);
    if (index.unique && !values.includes(null)) for (const [found] of tree.scan(key)) {
      if (starts(found, key)) throw new Error(`UNIQUE constraint failed: ${index.columns.map((c) => `${table.name}.${table.columns[c].name}`).join(", ")}`);
      break;
    }
    tree.set(Buffer.concat([key, row.id]), Buffer.alloc(0));
  }
  put(table, row) {
    row.forEach((value, i) => {
      const { name, type, required } = table.columns[i];
      if (value === null && (required || i === table.key)) throw new Error(`NOT NULL constraint failed: ${table.name}.${name}`);
      if (value !== null && (type === "integer" ? !Number.isInteger(value) : typeof value !== "string")) throw new Error(`wrong type for ${table.name}.${name}`);
    });
    const tree = this.tree(table.root);
    row.id ??= encode([table.key >= 0 ? row[table.key] : this.next(tree)]);
    if (tree.get(row.id)) throw new Error(`UNIQUE constraint failed: ${table.name}.${table.columns[table.key]?.name}`);
    for (const index of table.indexes) this.link(table, index, row);
    tree.set(row.id, encode(row));
  }
  next(tree) {
    const last = tree.last();
    return last ? decode(last)[0] + 1 : 1;
  }
  take(table, row) {
    this.tree(table.root).delete(row.id);
    for (const index of table.indexes) this.tree(index.root).delete(Buffer.concat([encode(index.columns.map((c) => row[c])), row.id]));
  }
  insert({ table: name, columns, rows }) {
    const table = this.table(name);
    const places = columns?.map((c) => resolve([{ ...table, alias: name }])({ op: "column", name: c }).at[1]) ?? table.columns.map((_, i) => i);
    for (const values of rows) {
      if (values.length !== places.length) throw new Error(`${name} needs ${places.length} values`);
      const row = Array(table.columns.length).fill(null);
      values.forEach((v, i) => (row[places[i]] = compile(v)([])));
      if (table.key >= 0) row[table.key] ??= this.next(this.tree(table.root));
      this.put(table, row);
    }
  }
  find(name, test) {
    const tables = [{ ...this.table(name), alias: name }];
    return [...this.execute(tables, makePlan(tables, test ? [resolve(tables)(test)] : []))].map(([row]) => row);
  }
  update({ table: name, set, test }) {
    const table = this.table(name);
    const look = resolve([{ ...table, alias: name }]);
    const changes = set.map(([c, e]) => [look({ op: "column", name: c }).at[1], compile(look(e))]);
    const rows = this.find(name, test);
    for (const row of rows) this.take(table, row);
    for (const row of rows) {
      const fresh = [...row];
      for (const [c, value] of changes) fresh[c] = value([row]);
      if (table.key < 0) fresh.id = row.id;
      this.put(table, fresh);
    }
  }
  delete({ table, test }) {
    for (const row of this.find(table, test)) this.take(this.table(table), row);
  }
  analyze() {
    for (const table of this.tables.values()) {
      const rows = [...this.rows(table)];
      this.save({ ...table, stats: { rows: rows.length, distinct: table.columns.map((_, c) => new Set(rows.map((r) => r[c])).size), filled: table.columns.map((_, c) => rows.filter((r) => r[c] !== null).length / (rows.length || 1)) } });
    }
  }
  *rows(table) {
    for (const [id, value] of this.tree(table.root).scan()) {
      this.read++;
      yield Object.assign(decode(value), { id });
    }
  }
  *search(table, { index, equal, low, high }, env) {
    const values = equal.map((fn) => fn(env));
    const [from, to] = [low?.(env), high?.(env)];
    if (values.includes(null) || from === null || to === null) return;
    const prefix = encode(values);
    const first = from !== undefined ? Buffer.concat([prefix, encode([from])]) : to !== undefined ? Buffer.concat([prefix, Buffer.from([1])]) : prefix;
    const last = to === undefined ? null : Buffer.concat([prefix, encode([to])]);
    const main = this.tree(table.root);
    for (const [key, value] of this.tree(index.primary ? table.root : index.root).scan(first)) {
      if (!starts(key, prefix) || (last && Buffer.compare(key.subarray(0, last.length), last) > 0)) return;
      this.read++;
      const id = index.primary ? key : encode([decode(key).at(-1)]);
      yield Object.assign(decode(index.primary ? value : main.get(id)), { id });
    }
  }
  *step(input, tables, s) {
    const table = tables[s.table];
    const pass = (tests, env) => tests.every((test) => truthy(test(env)));
    let hash = null;
    if (s.how === "hash") {
      hash = new Map();
      for (const row of this.rows(table)) {
        const key = s.keys.map((c) => row[c]);
        if (key.includes(null) || !pass(s.own, Array(tables.length).fill(null).with(s.table, row))) continue;
        const text = JSON.stringify(key);
        hash.has(text) ? hash.get(text).push(row) : hash.set(text, [row]);
      }
    }
    for (const env of input) {
      const found = hash ? (hash.get(JSON.stringify(s.probes.map((p) => p(env)))) ?? []) : s.how === "search" ? this.search(table, s, env) : this.rows(table);
      for (const row of found) {
        const next = env.with(s.table, row);
        if ((hash || pass(s.own, next)) && pass(s.tests, next)) yield next;
      }
    }
  }
  execute(tables, plan) {
    return plan.steps.reduce((input, s) => this.step(input, tables, s), [Array(tables.length).fill(null)]);
  }
  *group(input, keys, aggregates) {
    const groups = new Map();
    for (const env of input) {
      const key = JSON.stringify(keys.map((k) => k(env)));
      if (!groups.has(key)) groups.set(key, { env, totals: aggregates.map((a) => START[a.name][0]) });
      const { totals } = groups.get(key);
      aggregates.forEach(({ name, arg }, i) => {
        const value = arg(env);
        if (value !== null) totals[i] = START[name][1](totals[i], value);
      });
    }
    if (!groups.size && !keys.length) groups.set("", { env: [], totals: aggregates.map((a) => START[a.name][0]) });
    for (const { env, totals } of groups.values()) yield Object.assign([...env], { totals: totals.map((t) => (Array.isArray(t) ? t[0] / t[1] : t)) });
  }
  select({ items, tables: names, tests, group, having, order, limit, explain: show }) {
    const tables = names.map(({ name, alias }) => ({ ...this.table(name), alias }));
    const look = resolve(tables);
    const wanted = items ?? tables.flatMap((t) => t.columns.map((c) => ({ value: { op: "column", table: t.alias, name: c.name }, name: c.name })));
    const named = (e) => wanted.find((w) => e.op === "column" && !e.table && w.name === e.name)?.value ?? e;
    const plan = makePlan(tables, tests.map(look));
    if (show) return { columns: ["plan"], rows: explain(tables, plan).map((line) => [line]) };
    const aggregates = [];
    const values = wanted.map((w) => compile(look(w.value), aggregates));
    const sorts = order.map(({ value, desc }) => [compile(look(named(value)), aggregates), desc ? -1 : 1]);
    const filter = having && compile(look(having), aggregates);
    let input = this.execute(tables, plan);
    if (group || aggregates.length) input = this.group(input, (group ?? []).map((g) => compile(look(named(g)))), aggregates);
    if (filter) input = Iterator.from(input).filter((env) => truthy(filter(env)));
    if (sorts.length) input = [...input].map((env) => [env, sorts.map(([fn]) => fn(env))]).sort(([, a], [, b]) => sorts.reduce((r, [, sign], i) => r || sign * compare(a[i], b[i]), 0)).map(([env]) => env);
    const rows = [...Iterator.from(input).take(limit)].map((env) => values.map((fn) => fn(env)));
    return { columns: wanted.map((w, i) => w.name ?? (w.value.op === "column" ? w.value.name : `column${i + 1}`)), rows };
  }
  close() {
    this.pager.close();
  }
}
```

## 5. Спробуймо

```js
import { Database } from "./database.mjs";

const db = new Database("shop.db");
db.exec(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT);
  CREATE TABLE orders (id INTEGER PRIMARY KEY, user INTEGER NOT NULL, amount INTEGER);
  CREATE INDEX orders_user ON orders (user);
  INSERT INTO users VALUES (1, 'Ann', 'Lviv'), (2, 'Bob', 'Kyiv'), (3, 'Eve', NULL);
  INSERT INTO orders (user, amount) VALUES (1, 50), (1, 70), (2, 20), (1, NULL)
`);
console.table(db.query("SELECT name, count(*) AS orders, sum(amount) AS total FROM users u JOIN orders o ON o.user = u.id GROUP BY name ORDER BY total DESC"));
db.exec("BEGIN; DELETE FROM orders; ROLLBACK");
for (const bad of ["INSERT INTO users VALUES (4, 'Kim', NULL), (1, 'Dup', NULL)", "SELECT nope FROM users", "SELECT id FROM users u JOIN orders o ON o.user = u.id", "SELECT FROM"]) {
  try {
    db.exec(bad);
  } catch ({ message }) {
    console.log(message);
  }
}
db.close();
const again = new Database("shop.db");
console.log(again.query("SELECT count(*) AS users, max(id) AS last FROM users"), again.query("SELECT count(*) AS orders FROM orders"));
```

```text
┌─────────┬───────┬────────┬───────┐
│ (index) │ name  │ orders │ total │
├─────────┼───────┼────────┼───────┤
│ 0       │ 'Ann' │ 3      │ 120   │
│ 1       │ 'Bob' │ 1      │ 20    │
└─────────┴───────┴────────┴───────┘
UNIQUE constraint failed: users.id
no such column: nope
ambiguous column: id
syntax error near from
[ { users: 3, last: 3 } ] [ { orders: 4 } ]
```

Kim не збережено: інструкція — теж «усе або нічого».

## 6. Чи думає планувальник

```js
import { Database } from "./database.mjs";

const db = new Database("plans.db");
db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, city INTEGER, age INTEGER); CREATE TABLE orders (id INTEGER PRIMARY KEY, user INTEGER, amount INTEGER); CREATE TABLE cities (id INTEGER PRIMARY KEY, name TEXT)");
const insert = (table, rows) => db.exec(`INSERT INTO ${table} VALUES ${rows.map((r) => `(${r.join()})`).join()}`);
insert("cities", Array.from({ length: 50 }, (_, i) => [i, `'city ${i}'`]));
insert("users", Array.from({ length: 2000 }, (_, i) => [i, i % 50, (i * 7) % 90]));
insert("orders", Array.from({ length: 10_000 }, (_, i) => [i, (i * 7919) % 2000, i % 100]));
const ask = (text) => {
  db.read = 0;
  const { rows } = db.exec(text);
  const { read } = db;
  console.log(`${text}\n  ${db.exec(`EXPLAIN ${text}`).rows.join("\n  ")}\n  rows ${rows.length}, read ${read}`);
};
const query = "SELECT o.id FROM orders o JOIN users u ON o.user = u.id JOIN cities c ON u.city = c.id WHERE c.name = 'city 7' AND u.age < 10";
db.exec("ANALYZE");
ask(query);
db.exec("CREATE INDEX users_city ON users (city, age); CREATE INDEX orders_user ON orders (user); ANALYZE");
ask(query);
ask("SELECT id FROM orders WHERE id > 9990 AND amount = 95");
```

```text
SELECT o.id FROM orders o JOIN users u ON o.user = u.id JOIN cities c ON u.city = c.id WHERE c.name = 'city 7' AND u.age < 10
  scan cities c  ~1 rows
  scan users u  ~13 rows
  hash orders o on user  ~67 rows
  rows 20, read 12050
SELECT o.id FROM orders o JOIN users u ON o.user = u.id JOIN cities c ON u.city = c.id WHERE c.name = 'city 7' AND u.age < 10
  scan cities c  ~1 rows
  search users u by users_city (city= age<)  ~13 rows
  search orders o by orders_user (user=)  ~67 rows
  rows 20, read 74
SELECT id FROM orders WHERE id > 9990 AND amount = 95
  search orders by primary key (id>)  ~33 rows
  rows 1, read 10
```

Ми не сказали жодного слова про порядок, а він сам почав із міста, хоча в запиті воно останнє. Після появи індексів та сама відповідь коштує 74 прочитані рядки замість дванадцяти тисяч.

## 7. Суд: SQLite

Тисячі випадкових інструкцій двом базам. Зміни, скасування, індекси, NULL, з'єднання до трьох таблиць, групування.

`versus.mjs`

```js
import { DatabaseSync } from "node:sqlite";
import { Database } from "./database.mjs";

export const versus = (seed, steps) => {
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = (...list) => list[random(list.length)];
  const [ours, theirs] = [new Database(`v${seed}.db`, { limit: 50 }), new DatabaseSync(":memory:")];
  const count = { queries: 0, rows: 0, changes: 0, "same errors": 0, different: 0 };
  const ask = (text) => {
    const statement = theirs.prepare(text);
    statement.setReturnArrays(true);
    return statement.all();
  };
  const both = (text) => {
    const results = [() => ours.exec(text).rows, () => (/^SELECT/.test(text) ? ask(text) : (theirs.exec(text), []))].map((fn) => {
      try {
        return fn();
      } catch ({ message }) {
        return /(UNIQUE|NOT NULL) constraint failed: [\w.]+/.exec(message)?.[0] ?? `error: ${message}`;
      }
    });
    const [a, b] = results.map((r) => JSON.stringify(Array.isArray(r) && !/ORDER BY/.test(text) ? r.map((x) => JSON.stringify(x)).sort() : r));
    if (a !== b) {
      count.different++;
      count.example ??= [text, a.slice(0, 200), b.slice(0, 200)];
    }
    else if (!Array.isArray(results[0])) count["same errors"]++;
    return results[0];
  };
  for (const t of ["t", "s"]) both(`CREATE TABLE ${t} (id INTEGER PRIMARY KEY, a INTEGER, b INTEGER, c TEXT)`);
  both("CREATE TABLE n (a INTEGER NOT NULL, c TEXT)");
  const value = (c) => (random(6) === 0 ? "NULL" : c === "c" ? pick("'x'", "'y'", "'zz'", "''") : String(random(12)));
  const test = (names, depth = 2) => {
    if (depth && random(3)) return random(5) ? `(${test(names, depth - 1)} ${pick("AND", "AND", "OR")} ${test(names, depth - 1)})` : `NOT ${test(names, depth - 1)}`;
    const name = pick(...names);
    const column = pick("a", "c", ...(name === "n" ? [] : ["id", "b"]));
    const other = pick(...names);
    if (random(4) === 0) return `${name}.${column} IS ${pick("", "NOT ")}NULL`;
    if (random(5) === 0) return `${name}.${column} IN (${value(column)}, ${value(column)})`;
    if (random(3) === 0) return column === "c" ? `${name}.c ${pick("=", "<")} ${other}.c` : `${name}.${column} ${pick("=", "<", ">=")} ${other}.a + ${random(3)}`;
    return `${name}.${column} ${pick("=", "=", "<", "<=", ">", ">=", "<>")} ${value(column)}`;
  };
  let open = false;
  for (let i = 0; i < steps; i++) {
    const t = pick("t", "s");
    const kind = random(12);
    if (kind < 3) both(`INSERT INTO ${t} VALUES ${Array.from({ length: 1 + random(3) }, () => `(${random(8) ? random(60) : "NULL"}, ${value("a")}, ${value("b")}, ${value("c")})`).join()}`);
    else if (kind === 3) both(`INSERT INTO n VALUES (${value("a")}, ${value("c")})`);
    else if (kind === 4) both(`UPDATE ${t} SET a = b + 1, c = ${value("c")} WHERE ${test([t])}`);
    else if (kind === 5 && random(2)) both(`DELETE FROM ${t} WHERE ${test([t])} AND id < 20`);
    else if (kind === 6 && random(3) === 0) {
      both(open ? pick("COMMIT", "ROLLBACK") : "BEGIN");
      open = !open;
    } else if (kind === 7 && i % 5 === 0) {
      if (ours.tables.get(t).indexes.length < 3) both(`CREATE INDEX i${i} ON ${t} (${pick("a", "a, b", "c, a", "b, c")})`);
      if (!open) ours.exec("ANALYZE");
    } else {
      const names = pick(["t"], ["s"], ["t", "s"], ["s", "t"], ["t", "n"], ["n", "s", "t"]);
      const from = names.map((x, j) => (j ? `JOIN ${x} ON ${test([names[j - 1], x], 1)}` : x)).join(" ");
      const where = `FROM ${from} WHERE ${test(names)}`;
      const result = both(random(4) ? `SELECT * ${where}` : random(2) ? `SELECT ${names[0]}.c, count(*), sum(${names.at(-1)}.a), min(${names[0]}.a), max(${names.at(-1)}.c), avg(${names[0]}.a) ${where} GROUP BY ${names[0]}.c HAVING count(*) > 1 ORDER BY ${names[0]}.c DESC` : `SELECT count(*), count(${names[0]}.a), sum(${names[0]}.a) ${where}`);
      count.queries++;
      count.rows += result.length;
      continue;
    }
    count.changes++;
  }
  return count;
};
```

```js
import { versus } from "./versus.mjs";

const total = {};
for (let seed = 1; seed <= 12; seed++) for (const [k, v] of Object.entries(versus(seed * 101, 500))) total[k] = typeof v === "number" ? (total[k] ?? 0) + v : v;
console.log(total);
```

```text
{
  queries: 3015,
  rows: 157021,
  changes: 2985,
  'same errors': 841,
  different: 0
}
```

## Ключовий приклад: чому пошук індексом для `a < 5` починається не з початку?

**Спосіб 1 — наївно.** Від початку індексу до 5. Але першими там стоять NULL — їх прочитаємо марно.

**Спосіб 2 — міркуванням.** NULL < 5 — невідомо, отже, такі рядки не потрібні. У кодуванні NULL — байт 0, числа — байт 1. Починаємо з байта 1.

**Спосіб 3 — виміром.**

```js
import { Database } from "./database.mjs";

const db = new Database("nulls.db");
db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, a INTEGER); CREATE INDEX by_a ON t (a)");
db.exec(`INSERT INTO t VALUES ${Array.from({ length: 1000 }, (_, i) => `(${i}, ${i % 10 ? "NULL" : i})`).join()}`);
db.exec("ANALYZE");
db.read = 0;
console.log(db.query("SELECT count(*) AS n FROM t WHERE a < 50"), "entries read:", db.read, "|", db.exec("EXPLAIN SELECT * FROM t WHERE a < 50").rows[0][0]);
```

```text
[ { n: 5 } ] entries read: 6 | search t by by_a (a<)  ~33 rows
```

**Урок:** тризначна логіка — не лише про правильність: знаючи, що умова відкидає NULL, план може їх **не читати**.

## Кілька способів зрозуміти

- **Три мови:** SQL каже «що», план — «у якому порядку», генератори — «роби».
- **Компілятор:** розбір, зв'язування імен, оптимізація, виконання — ті самі етапи, і межі між ними — ті самі дані.

## Передбачте

1. `UPDATE t SET id = id + 1`. У нас працює, а в SQLite — помилка унікальності.

*Міркування:* ми спершу забираємо всі старі рядки, тоді кладемо нові. SQLite міняє по одному й наштовхується на ще не зсунутого сусіда. Стандарт на нашому боці.

2. Що станеться з планом, якщо не робити ANALYZE?

*Міркування:* усі таблиці вважаються по тисячі рядків; відповідь правильна, порядок — навмання.

3. Чому `find` збирає рядки в масив, перш ніж міняти?

*Міркування:* інакше змінений рядок міг би переїхати вперед по індексу й трапитися ще раз — «проблема Геловіну» (1976): підняли зарплату всім, хто має менше 25 тисяч, і піднімали, доки всі не мали 25.

## Типові помилки

| Помилка | Правильно |
|---|---|
| міняти дерево, яким ідеш | спершу зібрати |
| вузькі межі індексу | краще надмножина й повторна перевірка |
| `false` замість «невідомо» | NOT перетворить його на істину |
| порівнювати впорядковані результати без ORDER BY | сортувати перед звірянням |
| `structuredClone` вузла з `Buffer` | стане `Uint8Array` без `equals`; копіювати масиви |

## Чого тут немає

LEFT JOIN, підзапитів, DROP, зовнішніх ключів, паралельних з'єднань, скидання сортування на диск. Кожне — добра вправа, і для кожного в курсі є нотатка.

## Шпаргалка

- Текст → дерево → імена → кон'юнкти → DP → генератори.
- Індекс: рівності зліва, один діапазон; умови перевірити знову.
- Звіряти з готовою базою випадковими запитами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому індекс зберігає в ключі ще й первинний ключ?

**2.** Що поверне `SELECT sum(a) FROM t WHERE 1 = 0`?

```js
import { Database } from "./database.mjs";

const db = new Database("empty.db");
db.exec("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
console.log(db.query("SELECT sum(a) AS sum, count(*) AS count FROM t WHERE 1 = 0"));
```

**3.** Куди потрапить умова `u.age > o.amount` у з'єднанні u, o?

### Рівень 2. Розуміння

**4.** Чому помилка в оцінках не робить відповідь хибною?

**5.** Чому хеш-з'єднання відкидає рядки з NULL у ключі?

**6.** Чому для інструкції всередині BEGIN потрібна точка збереження?

### Рівень 3. Застосування

**7.** Покажіть проблему Геловіну: що було б, якби міняти рядки під час обходу індексу?

```js
const index = [10, 20, 30];
let raises = 0;
for (let i = 0; i < index.length && index[i] < 50; i++) {
  const pay = index[i] + 15;
  index.splice(i--, 1);
  index.push(pay);
  index.sort((a, b) => a - b);
  raises++;
}
console.log(index.join(" "), "| raises:", raises, "instead of 3");
```

**8.** Порівняйте кількість прочитаних рядків за складеного індексу (a, b) і окремих.

```js
import { Database } from "./database.mjs";

for (const columns of [["a"], ["b"], ["a, b"]]) {
  const db = new Database(`i${columns}.db`);
  db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, a INTEGER, b INTEGER)");
  db.exec(`INSERT INTO t VALUES ${Array.from({ length: 5000 }, (_, i) => `(${i}, ${i % 50}, ${(i * 7) % 100})`).join()}`);
  db.exec(`CREATE INDEX x ON t (${columns}); ANALYZE`);
  db.read = 0;
  const { rows } = db.exec("SELECT id FROM t WHERE a = 7 AND b > 90");
  console.log(`(${columns})`.padEnd(7), "rows", rows.length, "read", db.read);
}
```

**9.** Переконайтеся, що база переживає обрив посеред змін: відкрийте файл другою копією до COMMIT і після.

```js
import { Database } from "./database.mjs";

const db = new Database("crash.db");
db.exec("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
db.exec("BEGIN; INSERT INTO t VALUES (2); INSERT INTO t VALUES (3)");
const count = () => new Database("crash.db").query("SELECT count(*) AS n FROM t")[0].n;
const before = count();
db.exec("COMMIT");
console.log(before, "→", count());
```

### Відповіді

1. Щоб однакові значення були різними ключами і щоб знайти рядок.

2. `[ { sum: null, count: 0 } ]` — група без GROUP BY існує, навіть коли рядків немає.

3. На крок, де приєднано другу з таблиць: раніше обчислити нічим.

4. План змінює лише порядок і спосіб читання; усі умови перевіряються в будь-якому плані.

5. NULL = NULL — невідомо, пари не буде.

6. Невдала інструкція мусить зникнути цілком, але попередні зміни транзакції — лишитися.

7. `50 55 60 | raises: 7 instead of 3` — змінений рядок знову опинявся попереду обходу.

8. Вивід:

   ```text
   (a)     rows 50 read 100
   (b)     rows 50 read 5000
   (a, b)  rows 50 read 50
   ```

   Складений читає рівно те, що потрібно.

9. `1 → 3` — нова копія читає лише те, що в журналі до останнього commit, — саме так виглядав би файл після аварії.
