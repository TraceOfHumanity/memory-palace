---
name: docker-notes
description: Docker course (28 notes + hub) in computer-science/programming/docker; lab pipeline and verified Docker 29 gotchas
metadata:
  type: project
---

DONE 2026-12-29: `computer-science/programming/docker/` 01–28 + hub «Docker — зміст», logged in covered.md, row «Інструменти» in «Інформатика — зміст».

**Why:** user wants to pass any Docker interview; main emphasis is imperative (CLI) vs declarative (YAML) management. 27 = 142 questions, 28 = broken scenarios.

**How to apply:** when extending, run examples in a throw-away `docker:29-dind` container with a `registry:3` pull-through mirror, never on the user's own Docker objects; Kubernetes examples on a temporary kind cluster with its own kubeconfig. Ask before installing or starting Docker Desktop; remove everything afterwards. The `kind` network and `kindest/node` image belong to the user's Docker Desktop Kubernetes.

Gotchas (Docker 29, containerd store): WORKDIR dir is owned by the current USER; Compose does not recreate on bind-mounted file/config content change; unhealthy + restart: always does not restart; postgres 18 volume path is `/var/lib/postgresql`; `/tmp` in dind is tmpfs.

Related: [[bash-notes]], [[terminal-notes]], [[postgresql-notes]].
