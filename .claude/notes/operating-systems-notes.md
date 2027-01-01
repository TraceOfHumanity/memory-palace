---
name: operating-systems-notes
description: Operating systems course DONE 2027-01-01 - 22 notes + hub in computer-science/operating-systems, 198 tasks; file system, SSD and kernel simulators; what was not run
metadata:
  type: project
---

`computer-science/operating-systems/` 01–22 + hub «Операційні системи — зміст». It replaced six overview notes of 2026-12-25 (deleted, links redirected). Order: kernel → processes and scheduling → threads, locks, deadlock → memory → devices, disks, file systems → IPC, event loop, protection, virtualization → project (a kernel in JS).

**How it was verified:** every example and task answer ran on Node 24.12 and Apple clang 21 (arm64 macOS): JS for simulations, C for real OS behaviour. Timing claims print a yes/no comparison, not milliseconds.

**Not run:** anything Linux- or Windows-only (epoll, io_uring, namespaces, cgroups, seccomp, ext4 modes, perf of real HDD/SSD, real power loss). These are described in prose only.

**Gotchas**
- zsh does not split `$g` in `for g in "01 02"`: use `${=g}`.
- Files declared in a note's theory are used by its tasks: the runner must share them through the whole note.
- FIFO page replacement, RM scheduling above the bound and "best fit" claims: run first, then write the sentence; several first drafts were wrong.
- First-fit/worst-fit differences appear only when the simulated heap is nearly full.
- macOS `COPYFILE_FICLONE`, `F_FULLFSYNC`: see [[node-buffers-and-files-notes]].

**Boundaries:** hardware page walks, caches, memory ordering → `architecture/12–14`; C system calls in practice → `programming/c/23, 26–31`; Node files → its own course; containers in use → docker, kubernetes.
