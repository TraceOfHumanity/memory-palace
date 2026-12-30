export const operators = {
  "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b, "**": (a, b) => a ** b,
  "===": (a, b) => a === b, "!==": (a, b) => a !== b, "<": (a, b) => a < b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, ">=": (a, b) => a >= b,
  "|>": (a, f) => f(a),
};
export const lazy = { "&&": (a) => !a, "||": (a) => Boolean(a), "??": (a) => a !== null && a !== undefined };

const hidden = new Set(["constructor", "__proto__", "prototype", "caller", "callee", "arguments"]);
export const checkKey = (key) => {
  const name = typeof key === "symbol" ? key : String(key);
  if (hidden.has(name)) throw new TypeError(`access to ${name} is not allowed`);
  return name;
};

class Scope {
  #names = new Map();
  constructor(parent) { this.parent = parent; }
  declare(name, constant = false) { this.#names.set(name, { ready: false, constant }); }
  init(name, value) { Object.assign(this.#names.get(name), { ready: true, value }); }
  #find(name) {
    for (let s = this; s; s = s.parent) if (s.#names.has(name)) return s.#names.get(name);
    throw new ReferenceError(`${name} is not defined`);
  }
  get(name) {
    const cell = this.#find(name);
    if (!cell.ready) throw new ReferenceError(`${name} is used before initialization`);
    return cell.value;
  }
  set(name, value) {
    const cell = this.#find(name);
    if (!cell.ready) throw new ReferenceError(`${name} is used before initialization`);
    if (cell.constant) throw new TypeError(`${name} is constant`);
    cell.value = value;
  }
}

const NORMAL = { type: "normal" };

export const run = (ast, globals = {}, { steps = 1e6 } = {}) => {
  let left = steps;

  const createFunction = (node, outer) => {
    const name = node.id?.name ?? "";
    let home = outer;
    const f = (...args) => {
      const scope = new Scope(home);
      node.params.forEach((p, i) => {
        scope.declare(p.name);
        scope.init(p.name, args[i]);
      });
      if (node.body.type !== "BlockStatement") return evaluate(node.body, scope);
      const done = runBody(node.body.body, scope);
      return done.type === "return" ? done.value : undefined;
    };
    if (node.type === "FunctionExpression" && name) {
      home = new Scope(outer);
      home.declare(name);
      home.init(name, f);
    }
    return Object.defineProperty(f, "name", { value: name });
  };

  const runBody = (body, scope) => {
    for (const s of body) {
      const d = s.type === "ExportDeclaration" ? s.declaration : s;
      if (d.type === "VariableDeclaration") scope.declare(d.id.name, d.kind === "const");
      if (d.type === "FunctionDeclaration") {
        scope.declare(d.id.name);
        scope.init(d.id.name, createFunction(d, scope));
      }
    }
    for (const s of body) {
      const done = execute(s, scope);
      if (done.type !== "normal") return done;
    }
    return NORMAL;
  };

  const loop = (done) => {
    if (done.type === "break") return NORMAL;
    if (done.type === "return") return done;
    return null;
  };

  const statements = {
    ExpressionStatement: (n, s) => (evaluate(n.expression, s), NORMAL),
    VariableDeclaration: (n, s) => (s.init(n.id.name, n.init ? evaluate(n.init, s) : undefined), NORMAL),
    FunctionDeclaration: () => NORMAL,
    ExportDeclaration: (n, s) => execute(n.declaration, s),
    BlockStatement: (n, s) => runBody(n.body, new Scope(s)),
    ReturnStatement: (n, s) => ({ type: "return", value: n.argument ? evaluate(n.argument, s) : undefined }),
    BreakStatement: () => ({ type: "break" }),
    ContinueStatement: () => ({ type: "continue" }),
    IfStatement(n, s) {
      if (evaluate(n.test, s)) return execute(n.consequent, s);
      return n.alternate ? execute(n.alternate, s) : NORMAL;
    },
    WhileStatement(n, s) {
      while (evaluate(n.test, s)) {
        const stop = loop(execute(n.body, s));
        if (stop) return stop;
      }
      return NORMAL;
    },
    ForOfStatement(n, s) {
      for (const item of evaluate(n.right, s)) {
        const inner = new Scope(s);
        inner.declare(n.id.name, n.kind === "const");
        inner.init(n.id.name, item);
        const stop = loop(execute(n.body, inner));
        if (stop) return stop;
      }
      return NORMAL;
    },
    ThrowStatement(n, s) { throw evaluate(n.argument, s); },
    TryStatement(n, s) {
      try {
        return execute(n.block, s);
      } catch (e) {
        if (e instanceof LimitError) throw e;
        const inner = new Scope(s);
        if (n.param) {
          inner.declare(n.param.name);
          inner.init(n.param.name, e);
        }
        return runBody(n.handler.body, inner);
      }
    },
  };

  const reference = (n, s) => [evaluate(n.object, s), evaluate(n.property, s)];
  const read = (object, key) => {
    if (object === null || object === undefined) throw new TypeError(`cannot read ${String(key)} of ${object}`);
    return object[checkKey(key)];
  };

  const expressions = {
    Literal: (n) => n.value,
    Identifier: (n, s) => s.get(n.name),
    ArrayExpression: (n, s) => n.elements.map((e) => evaluate(e, s)),
    ObjectExpression: (n, s) => Object.fromEntries(n.properties.map((p) => [p.key, evaluate(p.value, s)])),
    ArrowFunctionExpression: createFunction,
    FunctionExpression: createFunction,
    UnaryExpression: (n, s) => (n.operator === "-" ? -evaluate(n.argument, s) : !evaluate(n.argument, s)),
    ConditionalExpression: (n, s) => evaluate(evaluate(n.test, s) ? n.consequent : n.alternate, s),
    BinaryExpression(n, s) {
      const a = evaluate(n.left, s);
      if (lazy[n.operator]) return lazy[n.operator](a) ? a : evaluate(n.right, s);
      return operators[n.operator](a, evaluate(n.right, s));
    },
    MemberExpression: (n, s) => read(...reference(n, s)),
    AssignmentExpression(n, s) {
      if (n.left.type === "Identifier") {
        const value = evaluate(n.right, s);
        s.set(n.left.name, value);
        return value;
      }
      const [object, key] = reference(n.left, s);
      return (object[checkKey(key)] = evaluate(n.right, s));
    },
    CallExpression(n, s) {
      const member = n.callee.type === "MemberExpression";
      const [object, key] = member ? reference(n.callee, s) : [];
      const f = member ? read(object, key) : evaluate(n.callee, s);
      if (typeof f !== "function") throw new TypeError(`${member ? String(key) : n.callee.name ?? "value"} is not a function`);
      return f.apply(object, n.arguments.map((a) => evaluate(a, s)));
    },
  };

  const tick = () => {
    if (--left < 0) throw new LimitError("too many steps");
  };
  const evaluate = (node, scope) => (tick(), expressions[node.type](node, scope));
  const execute = (node, scope) => (tick(), statements[node.type](node, scope));

  const top = new Scope(null);
  for (const [name, value] of Object.entries({ undefined, ...globals })) {
    top.declare(name, true);
    top.init(name, value);
  }
  const program = new Scope(top);
  runBody(ast.body, program);
  const exported = ast.body.filter((s) => s.type === "ExportDeclaration").map((s) => s.declaration.id.name);
  return Object.fromEntries(exported.map((name) => [name, program.get(name)]));
};

export class LimitError extends Error {
  name = "LimitError";
}
