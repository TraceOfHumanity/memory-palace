---
name: vue-notes
description: DONE 2026-12-29 — js/vue-js 01–15 general course + composition/ 01–19 + two hubs, Vue 3.5; old 18 notes removed; run-verified in headless Chromium
metadata:
  type: project
---

`computer-science/programming/js/vue-js/` holds 13 numbered general notes (09 and 10 became the courses in [[vue-router-and-pinia]]) and the hub «Vue — зміст»; `vue-js/composition/` holds 19 notes on Composition API functions and the hub «Composition API — зміст» (lab.js helpers and the "imports omitted" convention are explained there). 337 tasks in total. The old unnumbered notes were deleted as superseded.

**Why:** on 2026-12-29 the user asked for all Vue hooks, then general notes on the framework.
**How to apply:** vue 3.5, pinia 4, vue-router 5 were installed only in the session scratchpad with the user's approval and removed afterwards; ask again before reinstalling. Gotchas: `mount` of an options object adds `render` to it, so copies made afterwards keep the old template; the server renderer needs render functions or precompiled templates; `beforeEnter` does not run on param-only changes. See [[react-hooks]].
