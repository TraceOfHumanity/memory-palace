---
name: js-security-notes
description: DONE 2026-12-30 — js/security 01–10 + hub «Безпека JavaScript — зміст», 111 tasks, defensive focus; examples run on Node 24.12 and headless Chromium
metadata:
  type: project
---

js/security holds 10 numbered notes (trust boundary, XSS, CSP and Trusted Types, cookies/CSRF, tokens/OAuth, frames/postMessage, injections/SSRF/IDOR/races, denial of service, dependencies/secrets, security as a habit) and the hub. The short overview `networks/04 Захист вебзастосунків` stays and links to it.

**Why:** item 9 of the JS deep-dive list, see [[js-loops-notes]]. Next proposed: functional programming plus missing patterns (strategy, state, command, adapter, facade, mediator).

**How to apply:** keep it defensive, with harmless payloads, because the user asked for nothing forbidden. localhost and 127.0.0.1 on one port act as two sites, which makes SameSite testable locally. Gotcha: a custom `lookup` in `http.get` is skipped when the shared agent reuses a connection, so SSRF guards need their own Agent. Extend these notes instead of adding companions, see `CLAUDE.md`.
