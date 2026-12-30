import { parse } from "./parser.mjs";
import { analyze, walk } from "./scope.mjs";
import { locate } from "./lexer.mjs";

const lists = { Program: "body", BlockStatement: "body" };
const stops = new Set(["ReturnStatement", "ThrowStatement", "BreakStatement", "ContinueStatement"]);

export const rules = {
  "no-undef": ({ unresolved, globals, report }) => {
    for (const n of unresolved) if (!globals.has(n.name)) report(n, `${n.name} is not defined`);
  },
  "no-unused": ({ variables, ast, report }) => {
    const exported = new Set(ast.body.filter((s) => s.type === "ExportDeclaration").map((s) => s.declaration.id));
    for (const v of variables) {
      if (v.name.startsWith("_") || exported.has(v.id)) continue;
      if (!v.refs.some((r) => !r.write)) report(v.id, `${v.name} is never used`);
    }
  },
  "no-const-assign": ({ variables, report }) => {
    for (const v of variables.filter((x) => x.kind === "const" || x.kind === "import")) v.refs.filter((r) => r.write).forEach((r) => report(r.node, `${v.name} is constant`));
  },
  "prefer-const": ({ variables, declarations, ast, report }) => {
    for (const v of variables.filter((x) => x.kind === "let" && !x.refs.some((r) => r.write))) {
      const d = declarations.get(v.id);
      if (d.type === "VariableDeclaration" && !d.init) continue;
      const start = ast.source.indexOf("let", d.start);
      report(v.id, `${v.name} is never reassigned, use const`, { start, end: start + 3, text: "const" });
    }
  },
  "no-unreachable": ({ ast, report }) => {
    walk(ast, { any(n) {
      const body = lists[n.type] ? n[lists[n.type]] : [];
      const i = body.findIndex((s) => stops.has(s.type));
      const next = body.slice(i + 1).find((s) => s.type !== "FunctionDeclaration");
      if (i !== -1 && next) report(next, "unreachable code");
    } });
  },
  "no-constant-condition": ({ ast, report }) => {
    walk(ast, { IfStatement: (n) => { if (n.test.type === "Literal") report(n.test, "condition is constant"); } });
  },
};

export const lint = (source, { globals = [], enabled = Object.keys(rules) } = {}) => {
  let ast;
  let info;
  try {
    ast = parse(source);
    info = analyze(ast);
  } catch (e) {
    if (e.name !== "SourceError") throw e;
    return [{ rule: "syntax", message: e.message.replace(/ \(\d+:\d+\)$/, ""), line: e.line, column: e.column }];
  }
  const declarations = new Map();
  walk(ast, { VariableDeclaration: (n) => { declarations.set(n.id, n); }, ForOfStatement: (n) => { declarations.set(n.id, n); } });
  const ignored = new Map(ast.comments.flatMap(({ text, end }) => {
    const names = /lint-ignore ([\w\s,-]+)/.exec(text)?.[1].trim().split(/[\s,]+/);
    return names ? [[locate(source, end).line + 1, new Set(names)]] : [];
  }));
  const problems = [];
  for (const rule of enabled) {
    const report = (node, message, fix) => {
      const { line, column } = locate(source, node.start);
      if (!ignored.get(line)?.has(rule)) problems.push({ rule, message, line, column, ...(fix && { fix }) });
    };
    rules[rule]({ ...info, ast, declarations, globals: new Set(["undefined", ...globals]), report });
  }
  return problems.sort((a, b) => a.line - b.line || a.column - b.column);
};

export const applyFixes = (source, problems) => {
  let out = source;
  let limit = Infinity;
  for (const { start, end, text } of problems.flatMap((p) => p.fix ?? []).sort((a, b) => b.start - a.start)) {
    if (end > limit) continue;
    out = out.slice(0, start) + text + out.slice(end);
    limit = start;
  }
  return out;
};
