---
name: react-internals-and-rsc
description: React internals (13 notes) and Server Components/Next.js (12 notes) courses done 2027-01-01; runner design, React 19.3 and Next 16.5 facts
metadata:
  type: project
---

DONE 2027-01-01: computer-science/programming/js/react-js/internals 01–13 + hub «React зсередини — зміст» (67 tasks) and react-js/server-components 01–12 + hub «Серверні компоненти — зміст» (73 tasks); logged in covered.md. First course written with `CLAUDE.md` in mind (about 2000–2800 words per note).

**Facts that were easy to get wrong:** React 19.3 has 10 transition lanes; suspended fallbacks are throttled at 300 ms; React Compiler caches `Date.now()` forever and does not flag `list.push` on a prop; a class with `toJSON` (URL) silently becomes a string in Flight; notFound under a streamed shell keeps status 200; after `revalidateTag(tag, { expire: 0 })` from a route handler the partially prerendered page with params served the old shell once more.

**Pipeline (rebuild if needed):** temp npm folder with react, react-dom, react-server-dom-webpack, react-reconciler, babel-plugin-react-compiler, next, esbuild, jsdom; examples run in headless Chromium, in Node (`--conditions react-server`) and as real `next build --webpack` + `next start` with an HTTP client. Packages were deleted afterwards, as promised.

**Next in the queue:** Vue Router and Pinia, then English ([[university-gap-pass]]).
