import { power } from "./parser.mjs";

const line = { line: " " };
const soft = { line: "" };
const hard = { line: "", hard: true };
const blank = { line: "", hard: true, blank: true };
const group = (...parts) => ({ group: parts });
const indent = (...parts) => ({ indent: parts });
const join = (items, separator) => items.flatMap((x, i) => (i ? [separator, x] : [x]));

export const render = (doc, width = 80) => {
  const mappings = [];
  let out = "";
  let row = 0;
  let column = 0;
  const write = (text) => {
    out += text;
    column += text.length;
  };
  const fits = (d) => {
    let room = width - column;
    const measure = (x) => {
      if (room < 0) return false;
      if (typeof x === "string") return (room -= x.length) >= 0;
      if (Array.isArray(x)) return x.every(measure);
      if (x.hard) return false;
      if ("line" in x) return measure(x.line);
      return "mark" in x || measure(x.group ?? x.indent);
    };
    return measure(d);
  };
  const go = (d, depth, broken) => {
    if (typeof d === "string") write(d);
    else if (Array.isArray(d)) d.forEach((x) => go(x, depth, broken));
    else if ("mark" in d) d.mark !== undefined && mappings.push({ line: row, column, source: d.mark });
    else if (d.group) go(d.group, depth, !fits(d.group));
    else if (d.indent) go(d.indent, depth + 1, broken);
    else if (!broken && !d.hard) write(d.line);
    else {
      out = `${out.trimEnd()}${d.blank ? "\n\n" : "\n"}${"  ".repeat(depth)}`;
      row += d.blank ? 2 : 1;
      column = depth * 2;
    }
  };
  go(doc, 0, true);
  return { code: out, mappings };
};

const level = (n) => ({ BinaryExpression: power[n.operator], UnaryExpression: 9, ArrowFunctionExpression: 0, ConditionalExpression: 0, AssignmentExpression: 0 })[n.type] ?? 11;
const first = (n) => {
  const next = n.left ?? n.test ?? n.callee ?? n.object;
  return next ? first(next) : n;
};
const isName = (key) => /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(key);

export const print = (ast, { width = 80, compact = false } = {}) => {
  const comments = compact ? [] : [...(ast.comments ?? [])];
  const source = ast.source ?? "";
  const space = compact ? "" : " ";
  const newline = compact ? "" : hard;
  const stretch = compact ? "" : line;
  const edge = compact ? "" : soft;

  const expression = (n, min = 0) => {
    const text = [{ mark: n.start }, expressions[n.type](n)];
    return level(n) < min ? ["(", text, ")"] : text;
  };
  const items = (open, list, close, pad = edge) => (list.length ? group(open, indent(pad, join(list, [",", stretch])), pad, close) : open + close);
  const params = (list) => items("(", list.map((p) => expression(p)), ")");
  const mixes = (parent, child) => child.type === "BinaryExpression" && (parent === "??") !== (child.operator === "??") && [parent, child.operator].every((o) => ["??", "||", "&&"].includes(o));

  const expressions = {
    Literal: (n) => (typeof n.value === "string" ? JSON.stringify(n.value) : String(n.value)),
    Identifier: (n) => n.name,
    ArrayExpression: (n) => items("[", n.elements.map((e) => expression(e)), "]"),
    ObjectExpression: (n) => items("{", n.properties.map(({ key, start, value }) => {
      const name = isName(key) ? key : JSON.stringify(key);
      return value.type === "Identifier" && value.name === key ? expression(value) : [{ mark: start }, name, ":", space, expression(value)];
    }), "}", stretch),
    ArrowFunctionExpression(n) {
      const head = compact && n.params.length === 1 ? expression(n.params[0]) : params(n.params);
      const body = n.body.type === "BlockStatement" ? block(n.body) : expression(n.body);
      return [head, space, "=>", space, first(n.body).type === "ObjectExpression" ? ["(", body, ")"] : body];
    },
    FunctionExpression: (n) => ["function", n.id ? [" ", expression(n.id)] : space, params(n.params), space, block(n.body)],
    UnaryExpression: (n) => [n.operator, n.argument.operator === "-" && n.argument.type === "UnaryExpression" ? " " : "", expression(n.argument, n.argument.type === "UnaryExpression" ? 9 : 11)],
    ConditionalExpression: (n) => group(expression(n.test, 1), indent(stretch, "?", space, expression(n.consequent), stretch, ":", space, expression(n.alternate))),
    BinaryExpression(n) {
      const p = power[n.operator];
      const rightFirst = n.operator === "**";
      const side = (child, min) => (mixes(n.operator, child) ? ["(", expression(child), ")"] : expression(child, min));
      const start = first(n.right);
      const gap = n.operator === "-" && start.type === "UnaryExpression" && start.operator === "-" ? " " : stretch;
      return group(side(n.left, rightFirst ? p + 1 : p), space, n.operator, indent(gap, side(n.right, rightFirst ? p : p + 1)));
    },
    MemberExpression(n) {
      const object = expression(n.object, 11);
      const wrapped = typeof n.object.value === "number" && !n.computed ? ["(", object, ")"] : object;
      return [wrapped, n.computed ? ["[", expression(n.property), "]"] : [".", { mark: n.property.start }, n.property.value]];
    },
    AssignmentExpression: (n) => [expression(n.left), space, "=", space, expression(n.right)],
    CallExpression: (n) => [expression(n.callee, 11), items("(", n.arguments.map((a) => expression(a)), ")")],
  };

  const statements = {
    ExpressionStatement(n) {
      const e = expression(n.expression);
      return [["ObjectExpression", "FunctionExpression"].includes(first(n.expression).type) ? ["(", e, ")"] : e, ";"];
    },
    VariableDeclaration: (n) => [n.kind, " ", expression(n.id), n.init ? [space, "=", space, expression(n.init)] : "", ";"],
    FunctionDeclaration: (n) => ["function ", expression(n.id), params(n.params), space, block(n.body)],
    ReturnStatement: (n) => ["return", n.argument ? [" ", expression(n.argument)] : "", ";"],
    ThrowStatement: (n) => ["throw ", expression(n.argument), ";"],
    BreakStatement: () => "break;",
    ContinueStatement: () => "continue;",
    BlockStatement: (n) => block(n),
    IfStatement: (n) => ["if", space, "(", expression(n.test), ")", space, n.alternate && dangling(n.consequent) ? braces(n.consequent) : statement(n.consequent), n.alternate ? [space, "else", n.alternate.type === "BlockStatement" ? space : " ", statement(n.alternate)] : ""],
    WhileStatement: (n) => ["while", space, "(", expression(n.test), ")", space, statement(n.body)],
    ForOfStatement: (n) => ["for", space, `(${n.kind} `, expression(n.id), " of ", expression(n.right), ")", space, statement(n.body)],
    TryStatement: (n) => ["try", space, block(n.block), space, "catch", space, n.param ? ["(", expression(n.param), ")", space] : "", block(n.handler)],
    ImportDeclaration: (n) => ["import", space, items("{", n.specifiers.map((s) => (s.imported === s.local.name ? expression(s.local) : [s.imported, " as ", expression(s.local)])), "}", stretch), space, "from", space, JSON.stringify(n.source), ";"],
    ExportDeclaration: (n) => ["export ", statement(n.declaration)],
  };
  const statement = (n) => [{ mark: n.start }, statements[n.type](n)];
  const dangling = (n) => (n.type === "IfStatement" ? !n.alternate || dangling(n.alternate) : ["WhileStatement", "ForOfStatement"].includes(n.type) && dangling(n.body));
  const braces = (n) => block(n.type === "BlockStatement" ? n : { body: [n], end: n.end });

  const body = (list, end) => {
    const rows = [];
    let last = null;
    const add = (doc, start, stop) => {
      if (last !== null) rows.push(!compact && source.slice(last, start).split("\n").length > 2 ? blank : newline);
      rows.push(doc);
      last = stop;
    };
    const flush = (limit) => {
      while (comments.length && comments[0].start < limit) {
        const c = comments.shift();
        if (last !== null && !source.slice(last, c.start).includes("\n")) rows.push(" ", c.text);
        else add(c.text, c.start, c.end);
        last = c.end;
      }
    };
    for (const s of list) {
      flush(s.start);
      add(statement(s), s.start, s.end);
    }
    flush(end);
    return rows;
  };
  const block = (n) => {
    const rows = body(n.body, n.end);
    return rows.length ? ["{", indent(newline, rows), newline, "}"] : "{}";
  };

  const result = render(body(ast.body, Infinity), compact ? Infinity : width);
  return { ...result, code: compact ? result.code : `${result.code}\n` };
};
