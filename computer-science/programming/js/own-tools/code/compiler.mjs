export const compile = (ast) => {
  const functions = [];

  const compileFunction = (params, body, name, self) => {
    const code = [];
    const loops = [];
    let scopes = 0;
    let handlers = 0;
    const emit = (op, arg) => code.push([op, arg]) - 1;
    const patch = (at) => { code[at][1] = code.length; };

    const expression = (n) => {
      switch (n.type) {
        case "Literal": return emit("const", n.value);
        case "Identifier": return emit("load", n.name);
        case "ArrayExpression":
          n.elements.forEach(expression);
          return emit("array", n.elements.length);
        case "ObjectExpression":
          n.properties.forEach((p) => expression(p.value));
          return emit("object", n.properties.map((p) => p.key));
        case "UnaryExpression":
          expression(n.argument);
          return emit(n.operator === "-" ? "negate" : "not");
        case "BinaryExpression": {
          expression(n.left);
          if (["&&", "||", "??"].includes(n.operator)) {
            const jump = emit(`keep ${n.operator}`);
            expression(n.right);
            return patch(jump);
          }
          expression(n.right);
          return n.operator === "|>" ? emit("pipe") : emit("binary", n.operator);
        }
        case "ConditionalExpression": {
          expression(n.test);
          const no = emit("jumpIfFalse");
          expression(n.consequent);
          const end = emit("jump");
          patch(no);
          expression(n.alternate);
          return patch(end);
        }
        case "MemberExpression":
          expression(n.object);
          expression(n.property);
          return emit("get");
        case "AssignmentExpression":
          if (n.left.type === "Identifier") {
            expression(n.right);
            return emit("store", n.left.name);
          }
          expression(n.left.object);
          expression(n.left.property);
          expression(n.right);
          return emit("set");
        case "CallExpression":
          if (n.callee.type === "MemberExpression") {
            expression(n.callee.object);
            expression(n.callee.property);
            emit("method");
          } else {
            emit("const", undefined);
            expression(n.callee);
          }
          n.arguments.forEach(expression);
          return emit("call", n.arguments.length);
        case "ArrowFunctionExpression": return emit("closure", compileFunction(n.params, n.body, "", null));
        case "FunctionExpression": return emit("closure", compileFunction(n.params, n.body, n.id?.name ?? "", n.id?.name));
        default: throw new Error(`cannot compile ${n.type}`);
      }
    };

    const inScope = (names, run) => {
      emit("enter", names);
      scopes++;
      run();
      scopes--;
      emit("leave", 1);
    };

    const list = (statements) => {
      for (const s of statements) {
        const d = s.type === "ExportDeclaration" ? s.declaration : s;
        if (d.type !== "FunctionDeclaration") continue;
        emit("closure", compileFunction(d.params, d.body, d.id.name, null));
        emit("init", d.id.name);
      }
      statements.forEach(statement);
    };
    const namesOf = (statements) => statements.map((s) => s.declaration ?? s).filter((s) => s.id).map((s) => [s.id.name, s.kind === "const"]);
    const block = (statements) => {
      const names = namesOf(statements);
      if (names.length) inScope(names, () => list(statements));
      else list(statements);
    };

    const leaveLoop = (key) => {
      const l = loops.at(-1);
      if (!l) throw new SyntaxError(`${key} outside of a loop`);
      if (handlers > l.handlers) emit("untry", handlers - l.handlers);
      if (scopes > l.scopes) emit("leave", scopes - l.scopes);
      l[key].push(emit("jump"));
    };

    const loop = (start, run) => {
      const l = { scopes, handlers, break: [], continue: [] };
      loops.push(l);
      run();
      loops.pop();
      l.continue.forEach(patch);
      emit("jump", start);
      return l;
    };

    const statement = (n) => {
      switch (n.type) {
        case "ExpressionStatement":
          expression(n.expression);
          return emit("pop");
        case "VariableDeclaration":
          if (n.init) expression(n.init);
          else emit("const", undefined);
          return emit("init", n.id.name);
        case "FunctionDeclaration": return null;
        case "ExportDeclaration": return statement(n.declaration);
        case "BlockStatement": return block(n.body);
        case "ReturnStatement":
          if (n.argument) expression(n.argument);
          else emit("const", undefined);
          return emit("return");
        case "BreakStatement": return leaveLoop("break");
        case "ContinueStatement": return leaveLoop("continue");
        case "IfStatement": {
          expression(n.test);
          const no = emit("jumpIfFalse");
          statement(n.consequent);
          if (!n.alternate) return patch(no);
          const end = emit("jump");
          patch(no);
          statement(n.alternate);
          return patch(end);
        }
        case "WhileStatement": {
          const start = code.length;
          expression(n.test);
          const exit = emit("jumpIfFalse");
          const l = loop(start, () => statement(n.body));
          patch(exit);
          return l.break.forEach(patch);
        }
        case "ForOfStatement": {
          expression(n.right);
          emit("iterate");
          const start = code.length;
          const exit = emit("next");
          const l = loop(start, () => inScope([[n.id.name, n.kind === "const"]], () => {
            emit("init", n.id.name);
            statement(n.body);
          }));
          patch(exit);
          l.break.forEach(patch);
          return emit("pop");
        }
        case "ThrowStatement":
          expression(n.argument);
          return emit("throw");
        case "TryStatement": {
          const guard = emit("try");
          handlers++;
          block(n.block.body);
          handlers--;
          emit("untry", 1);
          const end = emit("jump");
          patch(guard);
          if (n.param) inScope([[n.param.name, false]], () => (emit("init", n.param.name), block(n.handler.body)));
          else {
            emit("pop");
            block(n.handler.body);
          }
          return patch(end);
        }
        default: throw new Error(`cannot compile ${n.type}`);
      }
    };

    const index = functions.push(null) - 1;
    const isBody = Array.isArray(body) || body.type === "BlockStatement";
    const statements = Array.isArray(body) ? body : body.body;
    if (isBody) {
      list(statements);
      emit("const", undefined);
    } else expression(body);
    emit("return");
    functions[index] = { name, self, params: params.map((p) => p.name), names: isBody ? namesOf(statements) : [], code };
    return index;
  };

  compileFunction([], ast.body, "main", null);
  return functions;
};
