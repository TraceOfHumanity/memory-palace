---
name: kubernetes-notes
description: Kubernetes course — DONE 2026-12-29, 31 notes + hub in computer-science/programming/kubernetes; how it was verified, lab gotchas
metadata:
  type: project
---

DONE 2026-12-29: `computer-science/programming/kubernetes/` 01–31 + hub «Kubernetes — зміст», logged in `covered.md`, linked from «Інформатика — зміст» and the Docker hub. Continues [[docker-notes]].

- Verified on a temporary kind cluster (Kubernetes 1.37, 3 nodes) with Traefik, metrics-server and Argo CD; all core manifests passed a server dry-run, third-party ones were checked only against their CRDs.
- Not run: kubeadm upgrade, etcd restore, Flux, KEDA, VPA, Argo Rollouts, cert-manager, cloud identity.
- Facts: ingress-nginx is retired (use Traefik or Gateway API); kindnet enforces NetworkPolicy.
- Lab gotchas: CPU-heavy notes run in parallel starve the kind API server, so cap workers with `docker update --cpus`; busybox `nslookup` in scripts needs the full service name.

**Why:** the user wants to pass any Kubernetes interview, with commands and YAML side by side.
**How to apply:** extend these notes instead of adding companions (`CLAUDE.md`); the cluster, kind and helm were removed, so ask before installing them again.
