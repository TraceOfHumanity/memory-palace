import path from "node:path";
import { parse } from "./parser.mjs";
import { SourceError } from "./lexer.mjs";
import { analyze } from "./scope.mjs";
import { isPure } from "./minifier.mjs";
import { print } from "./printer.mjs";

const unwrap = (s) => (s.type === "ExportDeclaration" ? s.declaration : s);

export const buildGraph = async (entry, readFile) => {
  const modules = new Map();
  const load = async (file) => {
    if (modules.has(file)) return;
    const m = { file, order: 0 };
    modules.set(file, m);
    m.ast = parse(await readFile(file));
    Object.assign(m, analyze(m.ast));
    m.imports = m.ast.body.filter((s) => s.type === "ImportDeclaration").map((s) => ({ ...s, file: path.posix.join(path.posix.dirname(file), s.source) }));
    m.exports = new Map(m.ast.body.filter((s) => s.type === "ExportDeclaration").map((s) => [s.declaration.id.name, m.variableOf.get(s.declaration.id)]));
    await Promise.all(m.imports.map((i) => load(i.file)));
  };
  await load(entry);
  const sorted = [];
  const visit = (file) => {
    const m = modules.get(file);
    if (m.order) return;
    m.order = 1;
    m.imports.forEach((i) => visit(i.file));
    sorted.push(m);
  };
  visit(entry);
  return sorted;
};

const link = (modules) => {
  const byFile = new Map(modules.map((m) => [m.file, m]));
  const target = new Map();
  for (const m of modules) {
    for (const i of m.imports) {
      for (const { imported, local } of i.specifiers) {
        const variable = byFile.get(i.file).exports.get(imported);
        if (!variable) throw new SourceError(`${i.file} does not export ${imported}`, m.ast.source, local.start);
        target.set(m.variableOf.get(local), variable);
      }
    }
  }
  return (v) => target.get(v) ?? v;
};

const hasEffects = (s, source) => {
  if (s.type === "FunctionDeclaration" || s.type === "ImportDeclaration") return false;
  if (s.type !== "VariableDeclaration") return true;
  return Boolean(s.init) && !isPure(s.init) && !/@__PURE__\s*\*\/\s*$/.test(source.slice(0, s.init.start));
};

const shake = (modules, entry, real) => {
  const statements = modules.flatMap((m) => m.ast.body.map((s) => {
    const node = unwrap(s);
    const uses = new Set();
    for (const v of m.variables) v.refs.forEach((r) => { if (r.node.start >= s.start && r.node.end <= s.end) uses.add(real(v)); });
    return { module: m, statement: s, defines: node.id && m.variableOf.get(node.id), uses, effects: hasEffects(node, m.ast.source) };
  }));
  const owner = new Map(statements.filter((s) => s.defines).map((s) => [s.defines, s]));
  const kept = new Set();
  const queue = statements.filter((s) => s.effects || (s.module === entry && s.statement.type === "ExportDeclaration"));
  for (const s of queue) {
    if (kept.has(s)) continue;
    kept.add(s);
    for (const v of s.uses) if (owner.has(v)) queue.push(owner.get(v));
  }
  return statements.filter((s) => kept.has(s) && s.statement.type !== "ImportDeclaration");
};

export const bundle = async (entryFile, readFile, options = {}) => {
  const modules = await buildGraph(entryFile, readFile);
  const entry = modules.at(-1);
  const real = link(modules);
  const kept = shake(modules, entry, real);

  const busy = new Set(modules.flatMap((m) => [...m.unresolved.map((n) => n.name), ...m.variables.filter((v) => v.scope !== m.root).map((v) => v.name)]));
  const names = new Map();
  for (const m of [entry, ...modules.filter((x) => x !== entry)]) {
    for (const v of m.root.names.values()) {
      if (real(v) !== v) continue;
      let name = v.name;
      for (let i = 1; busy.has(name) && !(m === entry && m.exports.get(name) === v); i++) name = `${v.name}$${i}`;
      busy.add(name);
      names.set(v, name);
    }
  }
  for (const m of modules) {
    for (const v of m.variables) {
      const name = names.get(real(v));
      if (name) [v.id, ...v.refs.map((r) => r.node)].forEach((n) => { n.name = name; });
    }
  }

  let code = "";
  let row = 0;
  const mappings = [];
  for (const [index, m] of modules.entries()) {
    const body = kept.filter((s) => s.module === m).map(({ statement }) => (m === entry ? statement : unwrap(statement)));
    if (!body.length) continue;
    const part = print({ ...m.ast, body, comments: [] }, options);
    if (code && options.compact) {
      code += "\n";
      row++;
    }
    part.mappings.forEach((x) => mappings.push({ ...x, line: x.line + row, file: index }));
    code += part.code;
    row += part.code.split("\n").length - 1;
  }
  return { code, mappings, sources: modules.map((m) => ({ name: m.file, text: m.ast.source })) };
};
