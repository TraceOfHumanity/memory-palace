---
name: react-hooks
description: DONE 2026-12-29 — js/react-js/hooks 01–20 + hub «Хуки React — зміст», 337 tasks, React 19.3; old hook notes removed; headless-Chromium pipeline and React gotchas
metadata:
  type: project
---

`computer-science/programming/js/react-js/hooks/` holds 20 numbered notes and the hub «Хуки React — зміст.md» (lab.jsx helpers and the "imports omitted" convention are explained there). The old unnumbered React 18 notes and `react-js/useEffect.md` were deleted as superseded; `reactivity.md` was replaced by `04-rendering.md` of the general course: `react-js/` 01–15 + hub «React — зміст» (196 tasks, DONE 2026-12-29).

**Why:** user asked «максимально розпиши всі хуки react» on 2026-12-29.
**How to apply:** examples ran in the Playwright headless Chromium with react/react-dom copied from the user's `three-js` project (nothing installed). Facts found by running: default-priority updates (timers, `root.render`) do NOT interrupt a transition, only discrete input does; client-only `useId` is a global counter, collisions between roots appear only with server rendering; Suspense reveals are throttled (~300 ms), so wait 400+ ms in examples. Suspense, Activity, ViewTransition and server components are covered in the general course. See [[js-common-notes]], [[vue-notes]].
