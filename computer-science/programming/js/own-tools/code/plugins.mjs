export const createLoader = (readFile, plugins = []) => async (file) => {
  let text;
  for (const p of plugins) text ??= await p.load?.(file, readFile);
  text ??= await readFile(file);
  for (const p of plugins) text = (await p.transform?.(text, file)) ?? text;
  return text;
};

export const json = {
  load: async (file, readFile) => (file.endsWith(".json") ? `export const value = ${await readFile(file)};` : undefined),
};

export const virtual = (modules) => ({
  load: (file) => modules[file],
});

export const define = (values) => ({
  transform: (text, file) => (file.endsWith(".js") ? text.replace(new RegExp(`\\b(${Object.keys(values).join("|")})\\b`, "g"), (name) => JSON.stringify(values[name])) : undefined),
});

export const chunks = (entries, importsOf) => {
  const reachedBy = new Map();
  for (const entry of entries) {
    const queue = [entry];
    for (const file of queue) {
      const owners = reachedBy.get(file) ?? reachedBy.set(file, new Set()).get(file);
      if (owners.has(entry)) continue;
      owners.add(entry);
      queue.push(...importsOf(file));
    }
  }
  return Map.groupBy(reachedBy.keys(), (file) => [...reachedBy.get(file)].join(" + "));
};
