---
name: js-own-tools
description: DONE 2026-12-30 — js/own-tools 01–12 + hub «Власні інструменти — зміст» + runnable code/ folder, 99 tasks (Mini language toolchain written from scratch)
metadata:
  type: project
---

`js/own-tools/` has 12 numbered notes, a hub and `code/*.mjs`: a dependency-free toolchain for Mini, a subset of JavaScript plus `|>`. Notes quote excerpts of those files, so a change in `code/` must be repeated in the note that quotes it.

**Why:** item 12, the last one, of the JS deep-dive list in [[js-loops-notes]]; closes the Interpreter pattern gap from [[js-functional-and-patterns]]. Theory stays in computer-science/compilers.

**How to apply:** run `node --test tools.test.mjs` in `code/` after any change (random programs compared with the real engine, about 7 s). See [[js-language-internals]] for the neighbouring course.
