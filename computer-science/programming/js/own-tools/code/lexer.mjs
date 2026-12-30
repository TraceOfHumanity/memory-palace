export class SourceError extends Error {
  name = "SourceError";
  constructor(message, source, pos) {
    const { line, column } = locate(source, pos);
    super(`${message} (${line}:${column})`);
    Object.assign(this, { source, pos, line, column });
  }
}

export const locate = (source, pos) => {
  const before = source.slice(0, pos);
  return { line: before.split("\n").length, column: pos - before.lastIndexOf("\n") };
};

const keywords = new Set("let const function return if else while for of break continue true false null throw try catch import export from".split(" "));
const contextual = new Set(["of", "from"]);
const rules = /(?<space>\s+)|(?<comment>\/\/[^\n]*|\/\*[^]*?\*\/)|(?<num>\d+(?:\.\d+)?)|(?<str>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(?<name>[\p{ID_Start}$_][\p{ID_Continue}$]*)|(?<punct>===|!==|=>|\*\*|\?\?|&&|\|\||<=|>=|\|>|\.\.\.|[-+*/%<>=!?:.,;(){}[\]])/uy;
const escapes = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };
const unescape = (text) => text.replace(/\\(u[\da-f]{4}|.)/gi, (_, c) => (c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : escapes[c] ?? c));

export const tokenize = (source) => {
  const tokens = [];
  const comments = [];
  let newline = false;
  let pos = 0;
  while (pos < source.length) {
    rules.lastIndex = pos;
    const match = rules.exec(source);
    if (!match) {
      const quote = /["']/.test(source[pos]);
      throw new SourceError(quote ? "unterminated string" : `unexpected character ${source[pos]}`, source, pos);
    }
    const [type, text] = Object.entries(match.groups).find(([, v]) => v !== undefined);
    const start = pos;
    pos = rules.lastIndex;
    if (type === "space" || type === "comment") {
      newline ||= text.includes("\n");
      if (type === "comment") comments.push({ text, start, end: pos });
      continue;
    }
    const token = { type, value: text, start, end: pos, newline };
    if (type === "num") token.value = Number(text);
    if (type === "str") token.value = unescape(text.slice(1, -1));
    if (type === "name" && keywords.has(text) && !contextual.has(text)) token.type = "keyword";
    tokens.push(token);
    newline = false;
  }
  tokens.push({ type: "end", value: "end of file", start: pos, end: pos, newline: true });
  return { tokens, comments };
};
