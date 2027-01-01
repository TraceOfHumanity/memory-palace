---
name: c-notes
description: "C language notes in computer-science/programming/c — 35 numbered notes + hub, clang-verified pipeline, DONE 2026-12-31"
metadata:
  type: project
---

User asked (2026-12-02) to write C notes in `computer-science/programming/c/`: "найголовніше і як можна детальніше", especially pointers, header files, data types, multi-file programs. Same style as TS notes ([[typescript-notes]]): «Кілька способів зрозуміти» with key example 4 ways, «Типові помилки», шпаргалка, exactly 50 tasks with answers (`CLAUDE.md`), no code comments (`CLAUDE.md`).

Planned notes (in order): c.md (overview, rewritten from old c.md), compilation-and-toolchain, data-types, operators-and-expressions, control-flow, functions, pointers, arrays, strings, dynamic-memory, structs-unions-enums, function-pointers-and-declarations, preprocessor, scope-lifetime-linkage, header-files-and-multi-file-programs, makefiles-and-libraries, input-output; hub `C — зміст.md`.

DONE 2026-12-04: all 17 notes + hub `C — зміст.md`, 50 tasks each. User committed the first 10 themselves (0133e90); the remaining 7 + hub and rebuilt files are uncommitted. Clang facts learned: Apple clang defaults to -fcommon (Linux -fno-common); macOS abort() flushes stdio; clang 21 makes chained comparisons and incompatible function-pointer assignment errors; make 3.81 needs `sleep 1` before `touch` in demos.

Pipeline (scratchpad, may vanish): `scratchpad/c/` — `ctool.mjs` (`ALL=1 node ctool.mjs name[:expect]`), drafts `src/<name>.md`. Block flags: ```c run/san/fail/skip, std=, cflags=, args=, stdin=; `file=X proj=P` + ```sh run proj=P (allowfail). `//!` marks expected diagnostic line. Tasks: `::: level T`, `::: task [diag]` … `why:`/`answer:` … `:::`; write tasks use ```c solution + ```c test (expect=, san). Clang 21 on arm64 macOS; results blocks ▶ ⚠ ✗ 💥 ↩.

2026-12-31 (part of [[university-gap-pass]]): old notes renamed with numbers 01–17, 18 new notes 18–35 (155 bigger tasks): UB, C23, errors, bytes, generic structures, allocators, testing/fuzzing, performance, files, processes, signals, threads, atomics, sockets, secure C (defensive only), ABI, project shell, project key-value store. New runner `ct.mjs` (session scratchpad `c2/`): ```c run san|tsan|std=|cc=|flags="", ```c file name [quiet], ```sh run prep="". Platform facts: macOS has no `<threads.h>`, `<stdbit.h>`, valgrind; Apple clang has no libFuzzer, Homebrew LLVM does. Not run on Linux/Windows.
