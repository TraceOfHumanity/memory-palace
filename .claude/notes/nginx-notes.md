---
name: nginx-notes
description: Nginx course — DONE 2026-12-29, 31 notes + hub in computer-science/programming/nginx; how it was verified, version facts, lab gotchas
metadata:
  type: project
---

DONE 2026-12-29: `computer-science/programming/nginx/` 01–31 + hub «Nginx — зміст», logged in `covered.md`, linked from «Інформатика — зміст», the Docker and Kubernetes hubs. Follows [[docker-notes]] and [[kubernetes-notes]].

- Verified on nginx 1.31.11 (mainline) in one-off Docker containers: each note's configs and commands ran start to finish, certificates came from a local Pebble ACME server.
- Not run: Kubernetes manifests of note 27, the `nginx-unprivileged` Compose example, real Let's Encrypt, systemd units, SELinux.
- Version facts: upstream keepalive + HTTP/1.1 default since 1.29.7, `add_header_inherit` 1.29.3, `resolve` free since 1.27.3, control API and `location $var` 1.31.5.
- Gotchas: njs with `js_engine qjs` reuses contexts (module variables leak between requests), `require` does not work there, use `import`; limit, cache and upstream zones share one namespace; `kill -HUP` returns 0 even if the config is rejected.

**Why:** the user wants the same depth as the Docker/Kubernetes courses, including interviews.
**How to apply:** extend these notes instead of adding companions (`CLAUDE.md`); the lab images were removed, ask before pulling again.
