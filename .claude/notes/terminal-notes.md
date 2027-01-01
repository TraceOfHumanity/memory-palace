---
name: terminal-notes
description: DONE 2026-12-20 — computer-science/programming/terminal 01–11 + hub «Термінал — зміст»: shell basics to full VPS admin; sandbox verification gotchas
metadata:
  type: project
---

On 2026-12-20 a new series `computer-science/programming/terminal/` was written because the user wants to control any computer (servers included) only from the terminal; they study Vim/Neovim in parallel ([[vim-practice]]). Notes: 01 Термінал і оболонка — перші кроки, 02 Файлова система і навігація, 03 Файли і теки — створення, копіювання, переміщення, 04 Перегляд і редагування файлів, 05 Шаблони імен і пошук, 06 Потоки, перенаправлення і конвеєри, 07 Права доступу, користувачі і sudo, 08 Процеси і ресурси системи, 09 Мережа, SSH і віддалене керування, 10 Пакети, архіви і середовище, 11 Керування сервером — практичний сценарій. Each has «Кілька способів», mistakes table, cheatsheet, 50 tasks + answers; logged in covered.md «### Термінал».

**Why:** the existing `computer-science/programming/bash/Bash.md` is a scripting reference, not a guide to everyday command-line control.

**How to apply:** verify commands in a scratchpad sandbox on macOS and mark GNU vs BSD differences (BSD `cp -r dir/` copies contents, `sed -i ''`, no `head -n -N`, no `tac`/`nproc`, openrsync, bash 3.2 without globstar, zsh errors on unmatched globs). The Bash tool blocks `bash -c '…rm…'` scripts — run removals as plain literal-path commands. Linux-only commands (systemctl, apt, ss, free) are written from knowledge, not run. Possible next topics: Docker CLI, Neovim config, shell scripting course replacing Bash.md.

Extended 2026-12-30 with note 12 (curl): local Node lab server inside the note, checked with macOS curl 8.7.1; options newer than that (`--follow`, `--out-null`, `--skip-existing`) come from the manual only. macOS curl rejects `--tlsv1.3` (exit 4); `-b name=value` follows redirects to other hosts.
