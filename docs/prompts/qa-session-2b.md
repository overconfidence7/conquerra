# QA session 2b (cloud): the page's memory, a lighter first visit, the lobby on its side

**Run this session in a cloud workspace, not on Nate's computer.** Code, tests and docs only: no Wrangler login, no
secrets, no deploy. It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and carry on.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. QA round 2 (`docs/qa/round-2-report.md`) found that **the
page's memory grows every turn** (QA2-02: 112 MB at turn 1 to 916 MB at turn 16 on a phone
profile), and that Nate's call 3 from Dec 15, **the first visit downloads only what it needs**, was never built
(QA2-01: still 12.5 MB precached). This session fixes both, the memory first.

## Setup (cloud)
1. Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`,
   `pnpm build`. Work on `main`; `git pull --rebase` before each push.
2. 2 cores: run long jobs in the background with output to a file. Headless Chrome (`/usr/bin/google-chrome`) and
   `wrangler dev --local`: `docs/qa/README.md` (`printf 'DEV_EMAIL=nate@qa.test\n' > apps/web/.dev.vars`, migrations,
   `npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787`, with `HTTP_PROXY`/`HTTPS_PROXY` unset for
   anything that talks to 127.0.0.1). One headless page at a time.
3. **Leave a trail first:** a one-line `PROGRESS.md` entry ("in progress: Part 1 done at <commit>") pushed before Part 2.

## Read first
`CLAUDE.md`; `docs/qa/round-2-report.md` (QA2-02, QA2-01, QA2-07); `docs/prompts/qa-session-1c.md` (its Part 3 is
this session's Part 2, unchanged); `qa/round-2/heap-sampling.mjs` and `pixi-probe.mjs`; `apps/web/vite.config.ts` (the service worker);
`apps/web/src/render/pixi/` (`markers.ts`, `info.ts`, `realms.ts`, `fxLayer.ts`, `replayLayer.ts`, `living.ts`,
`labels.ts`, `world.ts`); Pixi's `Graphics.destroy` (`node_modules/.pnpm/pixi.js@8.22.0/node_modules/pixi.js/lib/scene/graphics/shared/Graphics.mjs:145`).

## Guardrails
- No engine, bot or content change: the seeded sim (`pnpm sim --games 40 --players 6 --map wyrmland --bots marshal
  --seed qa2b`) identical at the start and the end but for timing lines.
- The start-up bundle stays within 2 KB of 401.0 KB. The map looks the same (the screenshot scripts, before and after).
- Offline still works for what's been used.

## Part 1: the memory (QA2-02)
1. Reproduce: `node qa/round-1/browser-e2e.mjs E1` (round 2: 112, 292, 563, 916 MB at turns 1, 6, 11, 16 against
   Marshals), `node qa/round-2/heap-sampling.mjs 6` and `node qa/round-2/pixi-probe.mjs 5` against `wrangler dev`, or
   against a build with source maps served statically (`cd apps/web && npx vite build --sourcemap --outDir
   <scratch>/dist-maps`, `python3 -m http.server 8790` in it, `QA_URL=http://127.0.0.1:8790/`).
2. **Find the layer that only grows.** Round 2 saw the stage's Graphics go from 28 to 91 and its objects from 355 to
   757 over 5 turns, and the memory kept is Pixi's drawing data (`buildLine`/`buildContextBatches` under
   `GraphicsContextSystem.updateGpuContext`). Extend `pixi-probe.mjs` to count objects and instructions per layer
   (each root in `render/pixi/`: markers, info, realms, fx, replay, living, labels, world) and the contexts Pixi still
   holds (only the entries not yet freed), turn by turn; the layer whose count rises every turn is the one to fix
   (reuse what it drew, or take it down). Say in `PROGRESS.md` what it was.
3. **Shapes thrown away.** Pixi 8.22's `Graphics.destroy(options)` destroys the shape's own context only when called
   with **no** options, and the game calls `destroy({ children: true })`; six such calls run during play
   (`markers.ts:134, 152, 177, 390`, `info.ts:387`, `realms.ts:64`; the rest are teardown). Pixi's own GC frees a
   context unused for 60 s, so these pile up while someone plays fast. One helper (for example `destroyDeep(obj)`:
   `obj.destroy({ children: true, context: true, texture: false })`; round 2's second check found no context or texture
   shared between shapes in `apps/web/src`) at those places, and a unit test that it leaves no context alive.
4. Prove it: E1's heap within 30 MB from turn 5 to turn 20, and `heap-sampling.mjs 20`. Commit and push.

## Part 2: a lighter first visit (QA2-01, call 3; QA-1c Part 3)
1. The service worker precaches only what the lobby needs to open and start a game: the start-up bundle, the page,
   fonts, the manifest and icons, the lobby's map thumbnails. Everything else (paintings, sprites, sound, each map's
   data and art, the lazy chunks) is cached the first time it's used (Workbox `runtimeCaching`: cache-first for hashed
   files, stale-while-revalidate for unhashed art), in size-capped caches.
2. Offline still works for what's been used: one game on Embervale, offline, reload, another Embervale game. The rules
   reference's "Install" part says a map plays offline once it's been played once.
3. Measure with an empty profile: `node qa/round-1/browser-e2e.mjs E4` (round 2: 334 files, 12.5 MB) and
   `node qa/round-2/slow-phone.mjs F1` (round 2: the cache held 334 files, 11.9 MB 30 s after a first visit; Start
   ready in 2.8 s on 4x CPU and Slow 4G). Before and after. Commit and push.

## Part 3: the lobby on a phone on its side (QA2-07), and the report by keyboard (QA2-11)
At 915x412 "Load a saved game" and "Start a new game" sit on top of each other (`browser-e2e.mjs E6`): the lobby's
action row wraps or stacks below about 500 px of height. E6 passes. And QA2-11: the scrolling lists in `TurnReport.tsx:67`, `Cards.tsx:29` and `Chronicle.tsx:32`
get `tabIndex={0}`, `role="region"` and an `aria-label`; `node qa/round-2/visual-pass.mjs` shows axe clean on the
report. Commit and push.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; twice before the last. `qa/qa1b/part1.mjs` and
  `browser-e2e.mjs E1,E3,E4,E5,E6` at the end.
- `PROGRESS.md` (with "Things to test" for Nate: a long game on his phone; the first visit on mobile data),
  `docs/decisions.md` (call 3 as built), `docs/qa/fix-plan-2.md` and `fix-plan-1.md` (tick QA2-02, QA2-01's call 3,
  QA1-13, QA2-07). Copy changed docs to the Project "Strategy Game" if this session has the Project tool.
- Check CI on the last push. End with **Done / Next / Questions for Nate / Risks**, the heap numbers before and after,
  and the first visit's files and MB before and after. If the session can send Nate a message, send the summary.
