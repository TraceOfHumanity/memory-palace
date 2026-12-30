import { operators, lazy, checkKey } from "./interpreter.mjs";

const createEnv = (parent, names = []) => ({ parent, cells: new Map(names.map(([name, constant]) => [name, { ready: false, constant }])) });
const find = (env, name) => {
  for (let e = env; e; e = e.parent) if (e.cells.has(name)) return e.cells.get(name);
  throw new ReferenceError(`${name} is not defined`);
};
const ready = (cell, name) => {
  if (!cell.ready) throw new ReferenceError(`${name} is used before initialization`);
  return cell;
};
const init = (env, name, value) => Object.assign(env.cells.get(name), { ready: true, value });

export const createMachine = (functions, globals = {}) => {
  const closures = new WeakMap();
  const top = createEnv(null, Object.keys({ undefined, ...globals }).map((k) => [k, true]));
  for (const [name, value] of Object.entries({ undefined, ...globals })) init(top, name, value);

  const createFrame = ({ code, env }, args, f) => {
    const own = createEnv(env, [...code.params.map((p) => [p, false]), ...code.names, ...(code.self ? [[code.self, false]] : [])]);
    if (code.self) init(own, code.self, f);
    code.params.forEach((p, i) => init(own, p, args[i]));
    return { code, env: own, pc: 0, stack: [], handlers: [] };
  };

  const createThread = (first) => {
    const frames = [first];
    const thread = { frames, done: false, value: undefined, steps: 0 };

    const push = (v) => frames.at(-1).stack.push(v);
    const pop = () => frames.at(-1).stack.pop();
    const call = (f, self, args) => {
      if (typeof f !== "function") throw new TypeError("value is not a function");
      const closure = closures.get(f);
      if (closure) frames.push(createFrame(closure, args, f));
      else push(f.apply(self, args));
    };

    const ops = {
      const: push,
      pop,
      load: (name) => push(ready(find(frames.at(-1).env, name), name).value),
      init: (name) => init(frames.at(-1).env, name, pop()),
      store(name) {
        const cell = ready(find(frames.at(-1).env, name), name);
        if (cell.constant) throw new TypeError(`${name} is constant`);
        cell.value = frames.at(-1).stack.at(-1);
      },
      array: (n) => push(n ? frames.at(-1).stack.splice(-n) : []),
      object(keys) {
        const values = keys.length ? frames.at(-1).stack.splice(-keys.length) : [];
        push(Object.fromEntries(keys.map((k, i) => [k, values[i]])));
      },
      negate: () => push(-pop()),
      not: () => push(!pop()),
      binary(op) {
        const b = pop();
        push(operators[op](pop(), b));
      },
      pipe() {
        const f = pop();
        call(f, undefined, [pop()]);
      },
      jump: (to) => { frames.at(-1).pc = to; },
      jumpIfFalse: (to) => { if (!pop()) frames.at(-1).pc = to; },
      get() {
        const key = pop();
        const object = pop();
        if (object === null || object === undefined) throw new TypeError(`cannot read ${String(key)} of ${object}`);
        push(object[checkKey(key)]);
      },
      set() {
        const value = pop();
        const key = checkKey(pop());
        pop()[key] = value;
        push(value);
      },
      method() {
        const key = pop();
        const object = pop();
        push(object);
        push(object);
        push(key);
        ops.get();
      },
      call(n) {
        const args = n ? frames.at(-1).stack.splice(-n) : [];
        const f = pop();
        call(f, pop(), args);
      },
      closure(index) {
        const closure = { code: functions[index], env: frames.at(-1).env };
        const f = (...args) => finish(createThread(createFrame(closure, args, f)));
        Object.defineProperty(f, "name", { value: closure.code.name });
        closures.set(f, closure);
        push(f);
      },
      return() {
        const value = pop();
        frames.pop();
        if (frames.length) push(value);
        else Object.assign(thread, { done: true, value });
      },
      enter: (names) => { frames.at(-1).env = createEnv(frames.at(-1).env, names); },
      leave(n) { while (n--) frames.at(-1).env = frames.at(-1).env.parent; },
      iterate: () => push(pop()[Symbol.iterator]()),
      next(exit) {
        const { done, value } = frames.at(-1).stack.at(-1).next();
        if (done) frames.at(-1).pc = exit;
        else push(value);
      },
      throw() { throw pop(); },
      try(to) {
        const { handlers, stack, env } = frames.at(-1);
        handlers.push({ to, height: stack.length, env });
      },
      untry: (n) => frames.at(-1).handlers.splice(-n),
    };
    for (const [op, stops] of Object.entries(lazy)) {
      ops[`keep ${op}`] = (to) => {
        if (stops(frames.at(-1).stack.at(-1))) frames.at(-1).pc = to;
        else pop();
      };
    }

    thread.step = () => {
      const frame = frames.at(-1);
      const [op, arg] = frame.code.code[frame.pc++];
      thread.steps++;
      try {
        ops[op](arg);
      } catch (error) {
        while (frames.length && !frames.at(-1).handlers.length) frames.pop();
        if (!frames.length) {
          thread.done = true;
          throw error;
        }
        const top = frames.at(-1);
        const { to, height, env } = top.handlers.pop();
        top.stack.length = height;
        Object.assign(top, { env, pc: to });
        push(error);
      }
    };
    return thread;
  };

  const finish = (thread) => {
    while (!thread.done) thread.step();
    return thread.value;
  };

  const main = functions[0];
  return { start: () => createThread(createFrame({ code: main, env: top }, [])), finish };
};
