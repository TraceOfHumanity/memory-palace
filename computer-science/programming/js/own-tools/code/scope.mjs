import { SourceError } from "./lexer.mjs";

export const children = (node) => Object.values(node).flat().flatMap((v) => [v, v?.value, v?.local].filter((x) => x?.type));

export const walk = (node, visitor, parents = []) => {
  if (visitor[node.type]?.(node, parents) === false) return;
  visitor.any?.(node, parents);
  for (const child of children(node)) walk(child, visitor, [...parents, node]);
};

export const analyze = (ast) => {
  const variables = [];
  const variableOf = new Map();
  const unresolved = [];
  const createScope = (parent, node) => {
    const scope = { parent, node, names: new Map(), used: new Set(), children: [] };
    parent?.children.push(scope);
    return scope;
  };
  const declare = (scope, id, kind) => {
    if (scope.names.has(id.name)) throw new SourceError(`${id.name} is already declared`, ast.source, id.start);
    const variable = { name: id.name, kind, id, scope, refs: [] };
    scope.names.set(id.name, variable);
    variables.push(variable);
    variableOf.set(id, variable);
  };
  const hoist = (body, scope) => {
    for (const s of body) {
      const d = s.type === "ExportDeclaration" ? s.declaration : s;
      if (d.type === "VariableDeclaration") declare(scope, d.id, d.kind);
      if (d.type === "FunctionDeclaration") declare(scope, d.id, "function");
      if (d.type === "ImportDeclaration") d.specifiers.forEach(({ local }) => declare(scope, local, "import"));
    }
  };
  const refer = (node, scope, write) => {
    let owner = scope;
    while (owner && !owner.names.has(node.name)) owner = owner.parent;
    const variable = owner?.names.get(node.name);
    for (let s = scope; s; s = s.parent) s.used.add(variable ?? node.name);
    if (!variable) return unresolved.push(node);
    variable.refs.push({ node, write, scope });
    return variableOf.set(node, variable);
  };
  const body = (list, scope) => {
    hoist(list, scope);
    list.forEach((s) => visit(s, scope));
  };
  const fn = (node, outer) => {
    const scope = createScope(outer, node);
    if (node.type === "FunctionExpression" && node.id) declare(createWrapper(scope), node.id, "function");
    node.params.forEach((p) => declare(scope, p, "param"));
    if (node.body.type === "BlockStatement") body(node.body.body, scope);
    else visit(node.body, scope);
  };
  const createWrapper = (scope) => {
    const wrapper = { parent: scope.parent, node: scope.node, names: new Map(), used: new Set(), children: [scope] };
    scope.parent.children.splice(scope.parent.children.indexOf(scope), 1, wrapper);
    scope.parent = wrapper;
    return wrapper;
  };
  const special = {
    Program: (n, s) => body(n.body, s),
    BlockStatement: (n, s) => body(n.body, createScope(s, n)),
    FunctionDeclaration: fn,
    FunctionExpression: fn,
    ArrowFunctionExpression: fn,
    ImportDeclaration: () => {},
    VariableDeclaration: (n, s) => n.init && visit(n.init, s),
    Identifier: (n, s) => refer(n, s, false),
    MemberExpression(n, s) {
      visit(n.object, s);
      if (n.computed) visit(n.property, s);
    },
    AssignmentExpression(n, s) {
      if (n.left.type === "Identifier") refer(n.left, s, true);
      else visit(n.left, s);
      visit(n.right, s);
    },
    ForOfStatement(n, s) {
      visit(n.right, s);
      const inner = createScope(s, n);
      declare(inner, n.id, n.kind);
      visit(n.body, inner);
    },
    TryStatement(n, s) {
      visit(n.block, s);
      const inner = createScope(s, n);
      if (n.param) declare(inner, n.param, "param");
      body(n.handler.body, inner);
    },
  };
  const visit = (node, scope) => (special[node.type] ? special[node.type](node, scope) : children(node).forEach((c) => visit(c, scope)));
  const root = createScope(null, ast);
  visit(ast, root);
  return { root, variables, variableOf, unresolved };
};
