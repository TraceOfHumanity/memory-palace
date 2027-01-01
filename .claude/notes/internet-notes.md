---
name: internet-notes
description: Internet course DONE 2027-01-01 - 23 notes + hub in computer-science/networks/internet, 207 tasks; single home for networking theory, other notes link here; Node/LibreSSL gotchas
metadata:
  type: project
---

`computer-science/networks/internet/` 01–23 + hub «Інтернет — зміст» (with an interview question table). It replaced `internet.md`, `http-https.md`, `01 TCP зсередини`, `02 Маршрутизація і фізика каналу` (deleted). `networks/03` (cryptography) and `networks/04` (web app protection) stayed next to it.

**Why:** the user asked for one place with the full explanation and only links elsewhere.

**How to apply:** new networking theory goes into this course; notes about a tool (nginx, docker, kubernetes, curl, Node `net`, sockets in C) keep only what is specific to the tool and link here.

Gotchas:
- macOS LibreSSL: pass `-sha256` to `openssl req` and `openssl x509`, otherwise Node rejects the certificate with "ca md too weak".
- `once(socket, "close")` rejects on `error`; register the promise before writing, or `end` fires first.
- `dns.resolve4("localhost")` may be answered by the resolver itself; to show `/etc/hosts` the note uses `broadcasthost`.
- TLS resumption is measured in bytes on the raw socket, not in milliseconds: localhost is too fast.
- Note 23 is a simulator in five files with virtual time. Retransmit only the first unacknowledged segment; a timer per segment exhausts the shared try counter and kills healthy connections.
- Not run: `dig`, `ping -D`, `tcpdump`, `curl -w` command samples shown as plain `bash`.
- Use only documentation addresses (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24); never real addresses or provider hops of the user.

Related: [[node-core-notes]], [[nginx-notes]], [[js-security-notes]]
