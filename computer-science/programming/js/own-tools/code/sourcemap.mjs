import { locate } from "./lexer.mjs";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export const encodeVlq = (n) => {
  let rest = n < 0 ? (-n << 1) | 1 : n << 1;
  let out = "";
  do {
    const digit = rest & 31;
    rest >>>= 5;
    out += alphabet[rest ? digit | 32 : digit];
  } while (rest);
  return out;
};

export const decodeVlq = (text) => {
  const numbers = [];
  let value = 0;
  let shift = 0;
  for (const c of text) {
    const digit = alphabet.indexOf(c);
    value |= (digit & 31) << shift;
    shift += 5;
    if (digit & 32) continue;
    numbers.push(value & 1 ? -(value >>> 1) : value >>> 1);
    value = shift = 0;
  }
  return numbers;
};

export const createMap = ({ file, sources, mappings }) => {
  const rows = [];
  const last = { source: 0, line: 0, column: 0 };
  let previous = null;
  const exact = mappings.filter((m, i) => m.line !== mappings[i + 1]?.line || m.column !== mappings[i + 1].column);
  for (const m of exact) {
    if (!previous || previous.line !== m.line) last.output = 0;
    const source = m.file ?? 0;
    const { line, column } = locate(sources[source].text, m.source);
    const numbers = [m.column - last.output, source - last.source, line - 1 - last.line, column - 1 - last.column];
    (rows[m.line] ??= []).push(numbers.map(encodeVlq).join(""));
    Object.assign(last, { output: m.column, source, line: line - 1, column: column - 1 });
    previous = m;
  }
  return {
    version: 3,
    file,
    sources: sources.map((s) => s.name),
    sourcesContent: sources.map((s) => s.text),
    names: [],
    mappings: Array.from(rows, (r) => (r ?? []).join(",")).join(";"),
  };
};

export const lookup = (map, line, column) => {
  let [source, sourceLine, sourceColumn] = [0, 0, 0];
  let found = null;
  for (const [i, row] of map.mappings.split(";").entries()) {
    let output = 0;
    for (const segment of row ? row.split(",") : []) {
      const [a, b, c, d] = decodeVlq(segment);
      output += a;
      source += b;
      sourceLine += c;
      sourceColumn += d;
      if (i === line - 1 && output <= column - 1) found = { source: map.sources[source], line: sourceLine + 1, column: sourceColumn + 1 };
    }
  }
  return found;
};
