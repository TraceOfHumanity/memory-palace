---
name: js-functional-and-patterns
description: DONE 2027-01-02 — js/common/functional 01–07 + hub; js/patterns deep pass, 29 notes + hub «Патерни — зміст», 257 tasks
metadata:
  type: project
---

`js/common/functional/` has 7 numbered notes (thinking, immutability and lenses, Option/Result, monoid/functor/monad, recursion and laziness, effects as data, FP in a project). `js/patterns/` got strategy, state, command, adapter, facade, mediator, template-method, chain-of-responsibility, memento, visitor, flyweight, bridge; its files keep unnumbered English names because many notes link to them.

**Why:** item 10 of the JS deep-dive list, see [[js-loops-notes]]. Next proposed: metaprogramming, reading the spec, engine and TC39; after that own tools (parser, interpreter, bundler).

**How to apply:** `pipe`, currying, transducers live in functions/05, so extend there and do not repeat them in functional/. See `CLAUDE.md`.

**Deep pass 2027-01-02:** all 22 pattern notes rewritten to one structure (forces → mechanism → JS form → cost → key example three ways → 9 tasks), plus repository, specification, plugin, interpreter, null-object, choosing-patterns, patterns-project (an editor core: immutable tree, commands with inverses, history with merge keys, mouse automaton, shape registry, file migrations). Iterator stays in data-structures; a full language lives in own-tools.

**Gotchas:** blocks run as strict ES modules, so assigning to a frozen object throws; `EventTarget` ignores duplicate listeners while `EventEmitter` does not; a diamond shows a glitch only when two derived values feed a third; a `Proxy` with arbitrary methods needs to return `undefined` for `then`; `unref()` on the only timer ends a top-level await early; `node:sqlite` is enough for SQL examples. Node v24.12, TypeScript snippets checked with `tsc --strict`.
