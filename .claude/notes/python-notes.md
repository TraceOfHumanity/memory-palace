---
name: python-notes
description: "Python course in computer-science/programming/python — 36 numbered notes + hub, 246 tasks, DONE 2026-12-31; pipeline and version facts"
metadata:
  type: project
---

DONE 2026-12-31 (part of [[university-gap-pass]]): 01–08 basics, 09–13 language in full, 14–19 classes and types, 20–24 daily work, 25–28 internals/performance/concurrency, 29–34 NumPy, pandas, scripts, FastAPI, SQLAlchemy, security (defensive only), 35 async crawler project, 36 spreadsheet project. Old python.md merged into 01 and removed. Uncommitted, the user commits.

Runner `pt.mjs` (session scratchpad `py/`): ```py run [raw|once|flags=|stdin=], ```py repl, ```py file name [quiet], ```sh run; marks ▶ ✗ 💥 ↩; each block run twice to catch nondeterminism.

Facts met: CPython 3.14, pandas 3 (copy-on-write, `str` dtype), Starlette TestClient warns to use `httpx2`, `TopologicalSorter` still yields acyclic nodes after `CycleError`. A Hypothesis test found a real bug in the spreadsheet project; the story is kept in note 36. Packages were in a temporary venv, deleted after the checks. Not run on Linux/Windows, nor the free-threaded build; uv, Docker, Alembic commands are shown but were not run.
