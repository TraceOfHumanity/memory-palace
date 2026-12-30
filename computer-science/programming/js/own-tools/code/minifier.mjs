import { parse } from "./parser.mjs";
import { analyze } from "./scope.mjs";
import { operators } from "./interpreter.mjs";
import { print } from "./printer.mjs";

export const transform = (node, visit) => {
  const change = (v) => {
    if (Array.isArray(v)) return v.flatMap((x) => change(x) ?? []);
    if (v?.type) return transform(v, visit);
    if (v?.value?.type) return { ...v, value: transform(v.value, visit) };
    return v;
  };
  const next = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, k === "comments" || k === "specifiers" ? v : change(v)]));
  return visit(next);
};

const isLiteral = (n) => n?.type === "Literal";
const toNode = (value, { start, end }) => {
  if (typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0))) return null;
  if (typeof value === "number" && value < 0) return { type: "UnaryExpression", operator: "-", argument: { type: "Literal", value: -value, start, end }, start, end };
  return { type: "Literal", value, start, end };
};
const stops = new Set(["ReturnStatement", "ThrowStatement", "BreakStatement", "ContinueStatement"]);
const empty = (n) => ({ type: "BlockStatement", body: [], start: n.start, end: n.end });

export const fold = (ast) => transform(ast, (n) => {
  if (n.type === "BinaryExpression" && isLiteral(n.left)) {
    if (n.operator === "&&") return n.left.value ? n.right : n.left;
    if (n.operator === "||") return n.left.value ? n.left : n.right;
    if (n.operator === "??") return n.left.value === null ? n.right : n.left;
    if (isLiteral(n.right) && n.operator !== "|>") {
      const folded = toNode(operators[n.operator](n.left.value, n.right.value), n);
      return folded && String(folded.value ?? "").length <= n.end - n.start ? folded : n;
    }
  }
  if (n.type === "UnaryExpression" && n.operator === "!" && isLiteral(n.argument)) return toNode(!n.argument.value, n);
  if (n.type === "ConditionalExpression" && isLiteral(n.test)) return n.test.value ? n.consequent : n.alternate;
  if (n.type === "IfStatement" && isLiteral(n.test)) return (n.test.value ? n.consequent : n.alternate) ?? empty(n);
  if (n.type === "Program" || n.type === "BlockStatement") {
    const i = n.body.findIndex((s) => stops.has(s.type));
    const kept = i === -1 ? n.body : [...n.body.slice(0, i + 1), ...n.body.slice(i + 1).filter((s) => s.type === "FunctionDeclaration")];
    return { ...n, body: kept.filter((s) => s.type !== "BlockStatement" || s.body.length) };
  }
  return n;
});

export const isPure = (n) => {
  if (["Literal", "ArrowFunctionExpression", "FunctionExpression"].includes(n.type)) return true;
  if (n.type === "ArrayExpression") return n.elements.every(isPure);
  if (n.type === "ObjectExpression") return n.properties.every((p) => isPure(p.value));
  if (n.type === "UnaryExpression") return isLiteral(n.argument);
  return n.type === "BinaryExpression" && isLiteral(n.left) && isLiteral(n.right);
};

export const dropUnused = (ast) => {
  let current = ast;
  for (;;) {
    const { variables } = analyze(current);
    const dead = new Set(variables.filter((v) => ["const", "let", "function"].includes(v.kind) && v.refs.every((r) => !r.write && inside(v, r.scope))).map((v) => v.id));
    let removed = 0;
    current = transform(current, (n) => {
      if (n.type !== "Program" && n.type !== "BlockStatement") return n;
      const body = n.body.filter((s) => {
        const drop = (s.type === "FunctionDeclaration" || (s.type === "VariableDeclaration" && (!s.init || isPure(s.init)))) && [...dead].some((id) => id.start === s.id.start);
        if (drop) removed++;
        return !drop;
      });
      return { ...n, body };
    });
    if (!removed) return current;
  }
};
const inside = (variable, scope) => {
  for (let s = scope; s; s = s.parent) if (s.node.type === "FunctionDeclaration" && s.node.id === variable.id) return true;
  return false;
};

const reserved = new Set("let const function return if else while for of break continue true false null throw try catch import export from as do in is new var".split(" "));
const nameAt = (i) => {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return (i >= letters.length ? nameAt(Math.floor(i / letters.length) - 1) : "") + letters[i % letters.length];
};

export const rename = (ast) => {
  const copy = structuredClone(ast);
  const { root } = analyze(copy);
  const fixed = new Set(copy.body.filter((s) => s.type === "ExportDeclaration").map((s) => s.declaration.id));
  const visit = (scope) => {
    const taken = new Set([...scope.used].filter((x) => typeof x === "string" || x.scope !== scope).map((x) => x.name ?? x));
    const own = [...scope.names.values()];
    own.filter((v) => fixed.has(v.id)).forEach((v) => taken.add(v.name));
    let i = 0;
    for (const v of own.filter((x) => !fixed.has(x.id)).sort((a, b) => b.refs.length - a.refs.length)) {
      while (taken.has(nameAt(i)) || reserved.has(nameAt(i))) i++;
      v.name = nameAt(i++);
      for (const n of [v.id, ...v.refs.map((r) => r.node)]) n.name = v.name;
    }
    scope.children.forEach(visit);
  };
  visit(root);
  return copy;
};

export const minify = (source) => print(rename(dropUnused(fold(parse(source)))), { compact: true });
