---
name: compilers-notes
description: Compilers course DONE 2027-01-01 - 22 notes + hub in computer-science/compilers, 198 tasks; shared IR files, working compiler to ARM64; what was not run
metadata:
  type: project
---

`computer-science/compilers/` 01–22 + hub «Компілятори — зміст». It replaced three overview notes of 2026-12-25 (deleted, links redirected). Order: lexer and parsers → types → CFG, dataflow, SSA, optimizations → instruction selection, registers, calls → bytecode, JIT, GC → linking, correctness → project.

**Shared code:** notes 09–15 define one set of files (`ir`, `lower`, `tidy`, `dataflow`, `ssa`, `optimize`, `random`, `loops`, `registers`); 21 and 22 use them unchanged. After changing one of them rerun 09–15, 21 and 22. The notes name the files they need instead of repeating the code.

**How it was verified:** every example and task answer ran on Node 24.12 and Apple clang 21 (arm64 macOS). Each pass is compared with the IR interpreter on 400–1500 random programs; the project compiles 1500 random functions to ARM64, 4500 runs, no differences.

**Not run:** V8 tiers, LLVM pass tools (`opt`, `llc` are not installed), CompCert, Linux linkers (ELF, PLT), Java and Go collectors. Described in prose only. Speed claims print yes/no comparisons.

**Gotchas**
- IR arithmetic is 32-bit (`| 0`, `Math.imul`); `a % 0` returns `a` to match ARM64 `sdiv` + `msub`.
- A random generator must read loop variables only inside their loop, or the plain program reads an unset name.
- A naive "reuse any equal expression" bug was caught only by program 925: do not promise quick detection.
- Assembly listings depend on the clang version: recheck the prose next to them after an upgrade.
- Apple variadic calls pass arguments on the stack, so the project prints through a C runtime function.

**Boundaries:** practical JS language tools → `programming/js/own-tools`; formal languages → `mathematics/discrete/11`; V8 tuning → `programming/js/performance`; ARM64 itself → `programming/assembly/arm64`.
