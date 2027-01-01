---
name: js-browser-notes
description: DONE 2026-12-30 — js/browser 01–14 + hub «Браузер — зміст», 190 tasks, verified in headless Chromium over raw CDP; url.md and canvas.md kept separate
metadata:
  type: project
---

js/browser holds 14 numbered notes (page loading, DOM, DOM changes, events, input and focus, forms, observers, animation, storage, streams/SSE/WebSocket, workers, service worker, web components, page features) and the hub «Браузер — зміст». `url.md` (URL, fetch, CORS) and `canvas.md` stay as large separate notes and are linked from the hub.

**Why:** item 7 of the JS deep-dive list the user confirms topic by topic, see [[js-loops-notes]].

**How to apply:** examples ran in the Playwright headless shell already in `~/Library/Caches/ms-playwright`, driven over CDP with Node's built-in WebSocket plus a small local server (JSON, SSE, WebSocket echo), nothing installed. Real clicks and keys were sent through CDP and are hidden from the note, so the prose must say what the person did. Headless reports `prefers-reduced-motion: reduce` unless emulated. Extend these notes instead of adding companions, see `CLAUDE.md`.
