import { tokenize, SourceError } from "./lexer.mjs";

export const power = { "|>": 1, "??": 2, "||": 3, "&&": 4, "===": 5, "!==": 5, "<": 6, ">": 6, "<=": 6, ">=": 6, "+": 7, "-": 7, "*": 8, "/": 8, "%": 8, "**": 10 };

export const parse = (source) => {
  const { tokens, comments } = tokenize(source);
  let i = 0;
  const peek = () => tokens[i];
  const fail = (message, token = peek()) => { throw new SourceError(message, source, token.start); };
  const is = (value) => ["punct", "keyword", "name"].includes(peek().type) && peek().value === value;
  const eat = (value) => (is(value) ? tokens[i++] : null);
  const need = (value) => eat(value) ?? fail(`expected ${value}, got ${peek().value}`);
  const node = (type, start, fields) => ({ type, start, end: tokens[i - 1].end, ...fields });
  const semicolon = () => {
    if (!eat(";") && !is("}") && !peek().newline) fail(`expected ;, got ${peek().value}`);
  };
  const identifier = () => {
    if (peek().type !== "name") fail(`expected a name, got ${peek().value}`);
    const t = tokens[i++];
    return node("Identifier", t.start, { name: t.value });
  };
  const list = (close, item) => {
    const items = [];
    while (!is(close)) {
      items.push(item());
      if (!eat(",")) break;
    }
    need(close);
    return items;
  };

  const block = () => {
    const { start } = need("{");
    const body = [];
    while (!is("}")) body.push(statement());
    need("}");
    return node("BlockStatement", start, { body });
  };

  const functionRest = (type, start, id) => {
    need("(");
    const params = list(")", identifier);
    return node(type, start, { id, params, body: block() });
  };

  const statement = () => {
    const { start, type, value } = peek();
    if (type === "punct" && value === "{") return block();
    if (type !== "keyword") {
      const expr = expression();
      semicolon();
      return node("ExpressionStatement", start, { expression: expr });
    }
    if (value in statements) {
      i++;
      return statements[value](start);
    }
    const expr = expression();
    semicolon();
    return node("ExpressionStatement", start, { expression: expr });
  };

  const variable = (kind) => (start) => {
    const id = identifier();
    const init = eat("=") ? expression() : null;
    if (kind === "const" && !init) fail("const needs a value");
    semicolon();
    return node("VariableDeclaration", start, { kind, id, init });
  };

  const statements = {
    __proto__: null,
    let: variable("let"),
    const: variable("const"),
    function: (start) => functionRest("FunctionDeclaration", start, identifier()),
    return(start) {
      const argument = is(";") || is("}") || peek().newline ? null : expression();
      semicolon();
      return node("ReturnStatement", start, { argument });
    },
    if(start) {
      need("(");
      const test = expression();
      need(")");
      const consequent = statement();
      const alternate = eat("else") ? statement() : null;
      return node("IfStatement", start, { test, consequent, alternate });
    },
    while(start) {
      need("(");
      const test = expression();
      need(")");
      return node("WhileStatement", start, { test, body: statement() });
    },
    for(start) {
      need("(");
      const kind = eat("const") ? "const" : need("let").value;
      const id = identifier();
      need("of");
      const right = expression();
      need(")");
      return node("ForOfStatement", start, { kind, id, right, body: statement() });
    },
    break: (start) => (semicolon(), node("BreakStatement", start)),
    continue: (start) => (semicolon(), node("ContinueStatement", start)),
    throw(start) {
      const argument = expression();
      semicolon();
      return node("ThrowStatement", start, { argument });
    },
    try(start) {
      const body = block();
      need("catch");
      const param = eat("(") ? identifier() : null;
      if (param) need(")");
      return node("TryStatement", start, { block: body, param, handler: block() });
    },
    import(start) {
      need("{");
      const specifiers = list("}", () => {
        const imported = identifier();
        return { imported: imported.name, local: is("as") ? (i++, identifier()) : imported };
      });
      need("from");
      const from = tokens[i++];
      if (from.type !== "str") fail("expected a module path", from);
      semicolon();
      return node("ImportDeclaration", start, { specifiers, source: from.value });
    },
    export(start) {
      if (!is("const") && !is("let") && !is("function")) fail("only declarations can be exported");
      return node("ExportDeclaration", start, { declaration: statement() });
    },
  };

  const isArrow = () => {
    if (peek().type === "name") return tokens[i + 1].value === "=>" && tokens[i + 1].type === "punct";
    if (!is("(")) return false;
    let depth = 0;
    for (let k = i; tokens[k].type !== "end"; k++) {
      if (tokens[k].type !== "punct") continue;
      if ("([{".includes(tokens[k].value)) depth++;
      if (")]}".includes(tokens[k].value) && --depth === 0) return tokens[k + 1].type === "punct" && tokens[k + 1].value === "=>";
    }
    return false;
  };

  const arrow = () => {
    const { start } = peek();
    const params = eat("(") ? list(")", identifier) : [identifier()];
    need("=>");
    const body = is("{") ? block() : expression();
    return node("ArrowFunctionExpression", start, { params, body });
  };

  const expression = () => {
    if (isArrow()) return arrow();
    const { start } = peek();
    const left = binary(0);
    if (eat("?")) {
      const consequent = expression();
      need(":");
      return node("ConditionalExpression", start, { test: left, consequent, alternate: expression() });
    }
    if (is("=")) {
      if (left.type !== "Identifier" && left.type !== "MemberExpression") fail("invalid assignment target", tokens[i]);
      i++;
      return node("AssignmentExpression", start, { left, right: expression() });
    }
    return left;
  };

  const binary = (min) => {
    const { start } = peek();
    let left = unary();
    while (peek().type === "punct" && power[peek().value] > min) {
      const operator = tokens[i++].value;
      const right = isArrow() ? arrow() : binary(operator === "**" ? power[operator] - 1 : power[operator]);
      left = node("BinaryExpression", start, { operator, left, right });
    }
    return left;
  };

  const unary = () => {
    const { start } = peek();
    if (!is("-") && !is("!")) return postfix(primary(), start);
    const operator = tokens[i++].value;
    const argument = unary();
    if (is("**")) fail("put parentheses around the unary expression");
    return node("UnaryExpression", start, { operator, argument });
  };

  const postfix = (object, start) => {
    for (;;) {
      if (eat(".")) {
        const t = tokens[i++];
        if (t.type !== "name" && t.type !== "keyword") fail("expected a property name", t);
        object = node("MemberExpression", start, { object, property: node("Literal", t.start, { value: t.value }), computed: false });
      } else if (eat("[")) {
        const property = expression();
        need("]");
        object = node("MemberExpression", start, { object, property, computed: true });
      } else if (is("(")) {
        i++;
        const args = list(")", expression);
        object = node("CallExpression", start, { callee: object, arguments: args });
      } else return object;
    }
  };

  const property = () => {
    const t = tokens[i++];
    if (!["name", "keyword", "str"].includes(t.type)) fail("expected a property name", t);
    if (eat(":")) return { key: t.value, start: t.start, value: expression() };
    if (t.type !== "name") fail("expected :");
    return { key: t.value, start: t.start, value: node("Identifier", t.start, { name: t.value }) };
  };

  const literals = { true: true, false: false, null: null };
  const primary = () => {
    const t = tokens[i++];
    if (t.type === "num" || t.type === "str") return node("Literal", t.start, { value: t.value });
    if (t.type === "name") return node("Identifier", t.start, { name: t.value });
    if (t.type === "keyword" && t.value in literals) return node("Literal", t.start, { value: literals[t.value] });
    if (t.type === "keyword" && t.value === "function") return functionRest("FunctionExpression", t.start, is("(") ? null : identifier());
    if (t.type === "punct" && t.value === "(") {
      const inner = expression();
      need(")");
      return inner;
    }
    if (t.type === "punct" && t.value === "[") return node("ArrayExpression", t.start, { elements: list("]", expression) });
    if (t.type === "punct" && t.value === "{") return node("ObjectExpression", t.start, { properties: list("}", property) });
    return fail(`unexpected ${t.value}`, t);
  };

  const body = [];
  while (peek().type !== "end") body.push(statement());
  return { type: "Program", start: 0, end: source.length, body, comments, source };
};
