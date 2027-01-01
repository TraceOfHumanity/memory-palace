---
name: playwright-notes
description: "DONE 2026-12-22: computer-science/programming/testing/playwright 01–18 + hub «Playwright — зміст», old playwright.md removed, covered.md updated; Playwright 1.66 gotchas"
metadata:
  type: project
---

Playwright series finished 2026-12-22 in computer-science/programming/testing/playwright: 18 numbered notes plus «Playwright — зміст». The old computer-science/programming/testing/playwright.md was removed with git rm. Vitest links now point to `[[Playwright — зміст|Playwright]]`. covered.md has a «### Playwright» section after Vitest. Nothing was committed: the user commits themselves.

**Why:** the user asked to cover Playwright at a professional level, then log it in covered.md so the topic is never revisited (`CLAUDE.md`).

**How to apply:** do not rewrite this series. If asked about E2E testing, link to the hub. The pipeline lived in the session scratchpad (`gen.py` + `ptool.mjs`, real runs of @playwright/test 1.66.1, Chromium) and is gone. Playwright 1.66 facts that surprised during verification:
- `pauseAt` must be later than the install time: "Cannot fast-forward to the past".
- `devices['iPhone…']` carries `defaultBrowserType: 'webkit'`. It works in `test.use` only at the top level of a file.
- `playwright.request.newContext()` inside a test inherits the project's `storageState`.
- A string `data` that is invalid JSON with a JSON content-type is serialized. Send raw bytes as a `Buffer`.
- An ARIA snapshot generated from an empty template needs `--update-source-method=overwrite`. The default `patch` only writes a `.patch` file.
- Shard blob files are named `report-<hash>-N.zip`.

Same conventions as [[vitest-notes]].
