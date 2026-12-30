import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "./parser.mjs";
import { print } from "./printer.mjs";
import { run } from "./interpreter.mjs";
import { compile } from "./compiler.mjs";
import { createMachine } from "./vm.mjs";
import { minify } from "./minifier.mjs";
import { decodeVlq, encodeVlq } from "./sourcemap.mjs";
import { createProgram } from "./fuzz.mjs";

const observe = (execute) => {
  const seen = [];
  try {
    execute({ log: (...values) => seen.push(JSON.stringify(values)) });
  } catch (error) {
    seen.push(`threw ${error?.name ?? error}`);
  }
  return seen.join("\n");
};
const ways = {
  engine: (source) => ({ log }) => new Function("log", source)(log),
  tree: (source) => (globals) => run(parse(source), globals),
  machine: (source) => (globals) => {
    const m = createMachine(compile(parse(source)), globals);
    m.finish(m.start());
  },
  printed: (source) => ways.engine(print(parse(source)).code),
  minified: (source) => ways.engine(minify(source).code),
};
const programs = Array.from({ length: 400 }, (_, seed) => createProgram(seed));

for (const [name, way] of Object.entries(ways).slice(1)) {
  test(`${name} behaves like the engine`, () => {
    for (const source of programs) assert.equal(observe(way(source)), observe(ways.engine(source)), source);
  });
}

const shape = (ast) => JSON.stringify(ast.body, (key, value) => (key === "start" || key === "end" ? undefined : value));
test("printing keeps the tree", () => {
  for (const source of [...programs, "if (a) if (b) c(); else d();", "if (a) b(); else if (c) d(); else e();"]) {
    const ast = parse(source);
    for (const compact of [false, true]) assert.equal(shape(parse(print(ast, { compact }).code)), shape(ast));
  }
});

test("formatting twice changes nothing", () => {
  for (const source of programs) {
    const once = print(parse(source)).code;
    assert.equal(print(parse(once)).code, once);
  }
});

test("VLQ survives a round trip", () => {
  for (let n = -5000; n <= 5000; n += 7) assert.deepEqual(decodeVlq(encodeVlq(n)), [n]);
});
