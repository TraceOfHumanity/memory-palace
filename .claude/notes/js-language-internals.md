---
name: js-language-internals
description: DONE 2026-12-30 — js/language 01–09 + hub «Мова зсередини — зміст», 86 tasks (reading the spec, realms, engine, TC39, metaprogramming, codegen, decorators and DSLs)
metadata:
  type: project
---

`js/language/` has 9 numbered notes and a hub. V8 tiers, hidden classes and Proxy/Symbol details stay in js/performance and data-structures; these notes link there.

**Why:** item 11 of the JS deep-dive list, see [[js-loops-notes]]. Next proposed (item 12, last): own tools — parser, interpreter, small bundler; this also covers the Interpreter pattern missing from [[js-functional-and-patterns]].

**How to apply:** TC39 status in note 06 was read from the tc39/proposals repository on 2026-12-30: decorators listed at stage 2.7 (not 3), Temporal and `using` finished for ES2027. Recheck before repeating it. Runner gotcha: examples run as strict ES modules, so sloppy behaviour needs `new Function`.
