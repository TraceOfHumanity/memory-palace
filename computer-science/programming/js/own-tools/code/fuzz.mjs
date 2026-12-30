import { parse } from "./parser.mjs";
import { print } from "./printer.mjs";
import { children } from "./scope.mjs";
import { transform } from "./minifier.mjs";

export const createRandom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

export const createProgram = (seed) => {
  const random = createRandom(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  let id = 0;
  const expression = (names, depth) => {
    const leaf = [() => String(Math.floor(random() * 5)), () => pick(names) ?? "1", () => pick(['"a"', "true", "null", "[1, 2]"])];
    const deep = [
      () => `(${expression(names, depth - 1)} ${pick(["+", "-", "*", "%", "<", "===", "!==", "&&", "||", "??"])} ${expression(names, depth - 1)})`,
      () => `(${expression(names, depth - 1)} ${pick(["+", "-", "*", "%"])} ${expression(names, depth - 1)})`,
      () => `(${expression(names, depth - 1)} ? ${expression(names, depth - 1)} : ${expression(names, depth - 1)})`,
      () => `${pick(["-", "!"])}(${expression(names, depth - 1)})`,
      () => `((p) => ${expression([...names, "p"], depth - 1)})(${expression(names, depth - 1)})`,
      () => `[${expression(names, depth - 1)}, ${expression(names, depth - 1)}][0]`,
      () => `({ k: ${expression(names, depth - 1)} }).k`,
    ];
    return pick(depth > 0 ? [...leaf, ...deep, ...deep] : leaf)();
  };
  const block = (names, depth, loop) => {
    const known = [...names];
    const rows = [];
    for (let i = 0; i < 2 + random() * 4; i++) rows.push(statement(known, depth, loop));
    return rows.join("\n");
  };
  const statement = (names, depth, loop) => {
    const flat = [
      () => {
        const name = `v${id++}`;
        const text = `let ${name} = ${expression(names, 2)};`;
        names.push(name);
        return text;
      },
      () => (names.length ? `${pick(names)} = ${expression(names, 2)};` : "log(0);"),
      () => `log(${expression(names, 3)});`,
    ];
    const deep = [
      () => `if (${expression(names, 2)}) {\n${block(names, depth - 1, loop)}\n} else {\n${block(names, depth - 1, loop)}\n}`,
      () => {
        const name = `v${id++}`;
        return `for (const ${name} of [1, 2, 3]) {\nlog(${name});\n${block(names, depth - 1, true)}\n}`;
      },
      () => `try {\n${block(names, depth - 1, loop)}\nthrow ${expression(names, 1)};\n} catch (e) {\nlog("caught");\n${block(names, depth - 1, loop)}\n}`,
    ];
    if (loop) flat.push(() => `if (${expression(names, 1)}) ${pick(["break", "continue"])};`);
    return pick(depth > 0 ? [...flat, ...deep] : flat)();
  };
  return block([], 2, false);
};

const isStatement = (n) => /Statement$|Declaration$/.test(n.type);
const simpler = (n) => {
  const inner = children(n).filter((c) => isStatement(c) === isStatement(n));
  return isStatement(n) ? [[], ...inner] : inner;
};

export const shrink = (source, isBad) => {
  let ast = { ...parse(source), source: "", comments: [] };
  const attempt = (index, option) => {
    let i = 0;
    let known = true;
    const next = transform(ast, (n) => {
      if (n.type === "Program" || i++ !== index) return n;
      const options = simpler(n);
      known = option < options.length;
      return known ? options[option] : n;
    });
    if (index >= i) return "end";
    if (!known) return "next";
    try {
      if (!isBad(print(next).code)) return "no";
    } catch {
      return "no";
    }
    ast = next;
    return "yes";
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (let index = 0, option = 0; ; ) {
      const result = attempt(index, option);
      if (result === "end") break;
      if (result === "yes") {
        changed = true;
        option = 0;
      } else if (result === "no") option++;
      else {
        index++;
        option = 0;
      }
    }
  }
  return print(ast).code;
};
