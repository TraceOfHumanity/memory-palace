---
name: js-functional-and-patterns
description: DONE 2026-12-30 — js/common/functional 01–07 + hub, and 12 missing GoF patterns + hub «Патерни — зміст» in js/patterns, 174 tasks
metadata:
  type: project
---

`js/common/functional/` has 7 numbered notes (thinking, immutability and lenses, Option/Result, monoid/functor/monad, recursion and laziness, effects as data, FP in a project). `js/patterns/` got strategy, state, command, adapter, facade, mediator, template-method, chain-of-responsibility, memento, visitor, flyweight, bridge; its files keep unnumbered English names because many notes link to them.

**Why:** item 10 of the JS deep-dive list, see [[js-loops-notes]]. Next proposed: metaprogramming, reading the spec, engine and TC39; after that own tools (parser, interpreter, bundler).

**How to apply:** `pipe`, currying, transducers live in functions/05, so extend there and do not repeat them in functional/. The 10 older pattern notes were not rewritten. See `CLAUDE.md`.
