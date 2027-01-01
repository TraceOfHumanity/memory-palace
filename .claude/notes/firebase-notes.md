---
name: firebase-notes
description: "DONE 2026-12-22: computer-science/databases/firebase 01–16 + hub «Firebase — зміст», old firebase.md removed; emulator-only verification pipeline and gotchas"
metadata:
  type: project
---

Firebase series finished 2026-12-22 in `computer-science/databases/firebase`: 16 numbered notes (01 Firebase як платформа … 15 Моделювання даних і вартість, 16 Практика) + hub «Firebase — зміст»; covered.md «### Firebase» added after Playwright; old single `firebase.md` was `git rm`-ed (nothing linked to it). Not committed by Claude — the user commits.

**Why:** the user wants every series verified by real runs without real cloud projects or credentials.

**How to apply (if extending or re-verifying):**
- Verify only with Firebase Emulator Suite and a `demo-*` project id; never real projects or credentials. Ask before installing packages; remove installed deps after testing (the user asked for this explicitly).
- firebase-tools 16 needs JDK 25+; the Storage emulator keeps ONE ruleset for all projects (run Storage rule tests serially); rules for collectionGroup queries need a `match /{path=**}/…` rule.
- Functions emulator: blocking auth functions register only at emulator start; an unhandled error in a trigger kills the worker and can drop later events — guard `update` on possibly deleted docs.
- Same note conventions as [[vitest-notes]] and [[playwright-notes]]; numbering and covered.md per `CLAUDE.md`, 50 tasks per `CLAUDE.md`.
