---
name: vue-router-and-pinia
description: Vue Router and Pinia courses (js/vue-js/router, js/vue-js/pinia) — status, runner, version facts and gotchas
metadata:
  type: project
---

DONE 2027-01-01: `computer-science/programming/js/vue-js/router` 01–12 + hub «Vue Router — зміст» (109 tasks) and `vue-js/pinia` 01–12 + hub «Pinia — зміст» (108 tasks). Old `09-vue-router.md` and `10-pinia.md` were deleted; numbers 11–15 in vue-js kept. Hub of Router holds `lab.js` and the "how to run" section for both.

**Why:** user asked «Vue Router і Pinia» as the next deep topic, see `CLAUDE.md`.

**How to apply (facts for edits):**
- Versions: Vue 3.5, Vue Router 5.7, Pinia 4.1, @pinia/testing 2; examples ran in headless Chromium and Node 24. Packages were temporary and removed.
- Not run: Playwright sample in router/11, HMR snippet in pinia/04, `@pinia/colada` sample in pinia/06.
- Guard that returns any value is treated as an address (infinite loop); use braces.
- `const entry = (entries[id] ??= {…})` on a `reactive` gives the raw object, so changes are not tracked.
- Pinia plugins run only after `app.use(pinia)`; `$patch` merges plain objects and replaces arrays, Set and Map.
- `$reset` in setup stores throws in dev; subscriptions in plugins need `{ detached: true }`.
- When checking a claim "without X it breaks", run the variant without X: the first random test did not show the defect.

Related: [[vue-notes]], [[university-gap-pass]].
