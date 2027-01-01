---
name: vitest-notes
description: "DONE 2026-12-21: computer-science/programming/testing/vitest 01–19 + hub «Vitest — зміст»; old vitest.md removed; pipeline and Vitest 5 gotchas"
metadata:
  type: project
---

Vitest series is finished (2026-12-21): 19 numbered notes plus the hub «Vitest — зміст» in computer-science/programming/testing/vitest. The old computer-science/programming/testing/vitest.md was git-rm'ed, and playwright.md and nest/13-testing.md now link to the hub. The series is logged in covered.md under «### Vitest». Nothing has been committed yet; the user commits.

**Why:** the user asked for full coverage of writing tests with Vitest, from theory to a professional level (`CLAUDE.md`, `CLAUDE.md`).

**How to apply:** don't redo this topic. If you extend it:

- The pipeline was the scratchpad vtool.mjs, which runs every code block and puts the real output into the note. Answers use @N.
  - Only the last `task=N` run is kept for @N. Put solution runs without `task=`, with hidden support files.
- Vitest is 5.1.2 on Node 24; MSW is 3.0.13.
- Agent env vars (AI_AGENT, CLAUDECODE) switch the Vitest reporter to "minimal" and turn colors off. Strip them before generating outputs.
- MSW 3:
  - The option is `onUnhandledFrame`. `onUnhandledRequest` is silently ignored.
  - MSW does not match handlers for happy-dom's own fetch. Use jsdom for UI+MSW.
  - In jsdom, `new Request(url, req)` lost the method.
- `--typecheck.only` from the CLI does not reach `projects`. Use a dedicated project with `typecheck: { enabled, only }`.
- `-t` does not filter type tests.
- `test.each` passes no fixtures context. Use `test.for`.
- `vitest list` shows each-tables as one entry.
- `--bail=N` is approximate for N > 1.
- The json reporter writes `.vitest/json/output.json`.
- `--lastFailed` with nothing failed prints "No failed tests found" and exits 1. The cache lives in the shared node_modules/.vite, so set `cacheDir` per project.
- Git commits in probes need `-c commit.gpgsign=false`, because the user's signing key needs a passphrase.
