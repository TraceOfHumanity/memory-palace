---
name: typescript-notes
description: "TypeScript course notes in computer-science/programming/js/typescript — 25 notes + hub, tsc-verified pipeline, conventions"
metadata:
  type: project
---

User asked (2026-11-28) to check and deepen their advanced-TS course notes in `computer-science/programming/js/typescript/` so they can answer any question, with ~50 tasks each, same style as math/physics ([[physics-notes]], `CLAUDE.md`).

DONE 2026-11-28: hub `TypeScript — зміст.md` + 25 notes (10 original rewritten: basic-types, union-and-intersection-types, narrowing-and-type-guards, interface-vs-type, enums, const-assertions, generics, typeof-and-keyof, infer, utility-types; 15 new: objects-and-structural-typing, functions, satisfies, type-assertions, classes, indexed-access-types, conditional-types, mapped-types, template-literal-types, recursive-types, type-compatibility-and-variance, branded-types, modules-and-declaration-files, decorators, tsconfig-and-strict). Each: «Кілька способів зрозуміти» + key example 4 ways, «Типові помилки», шпаргалка, exactly 50 tasks. Links in notes are markdown `[x.md](x.md)`, not wikilinks. Nothing committed.

Conventions: code blocks have NO comments (`CLAUDE.md`); compiler results go in a following ```text block (`name: type`, `✗ рядок N, TSxxxx: msg`, `▶ output`). Only `// @ts-expect-error` directives appear, in tsconfig note.

Pipeline (scratchpad, may vanish): `scratchpad/ts/` — `tool.mjs` (TS 5.9 compiler API from ~/.npm-global, strict, markers `//?` type, `//!` expected error), `tasks.mjs` (T/E/R/K/W tasks, finish(name) builds note, fails if diagnostics ≠ markers), `src/<name>.md` drafts with ```ts flags run/emit/multi/script/skip/opts={...}, `src/<name>.t.mjs`. Original notes backed up in `orig/`.
