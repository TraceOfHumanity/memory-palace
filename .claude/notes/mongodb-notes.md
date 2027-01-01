---
name: mongodb-notes
description: MongoDB notes series DONE 2026-12-23 — computer-science/databases/mongodb 01–20 + hub, old mongodb.md removed; verified gotchas for mongosh, driver 8, Mongoose 9
metadata:
  type: project
---

Series complete 2026-12-23: computer-science/databases/mongodb 01–20 + hub «MongoDB — зміст», covered.md «### MongoDB», old mongodb.md removed (user commits). Verified on mongod 8.2.3, mongosh 2.5, driver 8.0, Mongoose 9.13; 9.0 was current. MongoDB Search / `$vectorSearch` examples (note 12) were not run (need `mongot`).

**Why:** the user wants each topic at a professional level with really executed examples.
**How to apply:** when extending, note these verified facts:
- Driver 8: `timeoutMS` is deprecated and has no effect; use `maxTimeMS` + `signal`.
- mongosh: `?.map` breaks in its async rewriter; `commitTransaction()` returns nothing; explain helper has `update(..., {multi:true})`, not `updateMany`.
- 8.x oplog groups `deleteMany` into one `applyOps` entry (ns `admin.$cmd`) — matters for point-in-time restore.
- Mongoose `save()` validates all loaded paths, not only modified ones (`validateModifiedOnly`).
- `numInitialChunks` has no effect in 8.x.
- All temporary npm packages, Database Tools and servers were removed; Homebrew mongosh and mongod/mongos belong to the user.
Format as in [[firebase-notes]].
