---
name: html-css-notes
description: HTML and CSS course 01–24 + hub in computer-science/programming/html-css, done 2027-01-01; every example measured in headless Chromium over CDP, runner design, Chromium facts
metadata:
  type: project
---

**DONE 2027-01-01.** 24 notes + hub «HTML і CSS — зміст», 216 tasks. Groups: HTML 01–06, language 07–09, layout 10–16, look and motion 17–19, mastery 20–24. The five short notes of 2026-12-25 were removed. Script-side topics stay in `js/browser` (events, FormData, rAF, FLIP, Shadow DOM).

**Runner (scratch, removed after the course).** Node 24 without packages drives the headless shell that Playwright keeps in its cache, over raw CDP with the built-in WebSocket; a small local server gives pages, SVG pictures of any size (`/img/600x400.png?ms=300`) and delayed CSS. Blocks: `html page` loads a page (standard doctype and viewport are added when there is none), `js probe` runs in the page and its console output goes under the block, `js lib` is declared once and prepended to later probes, `css add` appends a style and reloads. HTML comments in the source are directives, removed from the note: `ax` (accessibility tree), `press`, `click`, `size`, `media`, `reload`, `wait`, `shot`, `pages` (page count of a PDF).

**Gotchas**
- `const` does not survive between two probes; `function` declarations do. Async functions in a block do not.
- Headless reports `prefers-reduced-motion: reduce`: emulate `no-preference`.
- Timing results are printed as comparisons («at least 3 times»), never as milliseconds.
- Chromium 161: `q` has no Ukrainian quotes, set `quotes`; Escape on a dialog sets `returnValue` to an empty string, `close()` without an argument keeps the old one; one Escape closes several dialogs opened without a user action; flat low-entropy pictures are not LCP candidates; a counter in `::before` is in the tree but not in the heading name; an empty block of zero height does not create overflow.
- A flex item keeps its padding on top of an equal share even with `border-box`.
- Georgia has no tabular digits; `system-ui` has.

**Own models checked against the browser:** HTML tree builder (01), selector matching (08), width equation (10), line box height (11), flex distribution (13), `fr` (14), OKLCH (18), cubic-bezier and spring (19), CLS (20).

**Length:** 1800–3000 words a note, below the 3000–6000 guide in CLAUDE.md. Candidates for deepening: 02, 05, 06, 16, 17, 21, 22, 23.

**Not run:** Safari and Firefox, real screen readers, real phones (`svh`/`dvh`, on-screen keyboard), forced colours on Windows, real photos in AVIF/WebP, video files. Claims about them are general knowledge; the Safari list role and the iPhone zoom are marked in the text as not checked.
