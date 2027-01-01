---
name: webassembly-notes
description: WebAssembly notes 01–22 + hub, done 2026-12-29; pipeline facts and tool gotchas for wasm examples
metadata:
  type: project
---

DONE 2026-12-29: `computer-science/programming/assembly/webassembly/` 01–22 + hub «WebAssembly — зміст», 50 tasks each, logged in covered.md. Old `webassembly.md` removed.

**Why:** the user asked for full coverage of WebAssembly in the vault.

**How to apply:** treat as covered, extend the matching note only (`CLAUDE.md`). Gotchas for examples:
- clang with -O1+ silently runs `wasm-opt` when it is in PATH and drops the `name` section; use `--no-wasm-opt`.
- wabt cannot assemble WasmGC and `call_ref`; use binaryen `wasm-as -all`.
- Node 24.12 needs `--experimental-wasm-exnref` and `--experimental-wasm-jspi`.
- `wasm32-wasip2-clang … -Wl,--component-type,a.wit` builds a real component without wit-bindgen.
- Rust, Emscripten, Wasmtime, jco and wac parts were written without running them (not installed; user approved only npm wabt, binaryen, assemblyscript and WASI SDK in scratch).

Related: [[university-gap-pass]], [[c-notes]].
