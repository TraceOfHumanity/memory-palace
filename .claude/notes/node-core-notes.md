---
name: node-core-notes
description: DONE 2026-12-30 — js/node/core-concepts 01–13 + hub «Node.js — зміст», 149 tasks, all examples run on Node 24.12; older buffers/streams/file-system notes kept and linked
metadata:
  type: project
---

js/node/core-concepts holds 13 numbered notes (architecture, EventEmitter, process, child processes, workers, cluster, HTTP, TCP/UDP/DNS, AsyncLocalStorage and observability, crypto and zlib, node:test, npm, production) and the hub «Node.js — зміст». The older `buffers/`, `streams/`, `file-system/` notes were not rewritten, only linked from the hub.

**Why:** item 8 of the JS deep-dive list the user confirms topic by topic, see [[js-loops-notes]]. Next proposed: JS security.

**How to apply:** examples ran as multi-file temp folders, six at a time. Gotchas: a timer from `AbortSignal.timeout` does not keep the process alive; after `server.close()` a keep-alive client holds the server until `keepAliveTimeout` unless the response says `Connection: close`; `--max-old-space-size` excludes the young generation, so `heap_size_limit` is larger. Extend these notes instead of adding companions, see `CLAUDE.md`.
