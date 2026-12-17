# QA session 2b (cloud): the page's memory, a lighter first visit, the lobby on its side

**Run this session in a cloud workspace, not on Nate's computer.** Code, tests and docs only: no Wrangler login, no
secrets, no deploy. It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and carry on.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. QA round 2 (`docs/qa/round-2-report.md`) found that **the
page's memory grows every turn and is never given back** (QA2-02: 112 MB at turn 1 to 916 MB at turn 16 on a phone
profile), and that Nate's call 3 from Dec 15, **the first visit downloads only what it needs**, was never built
(QA2-01: still 12.2 MB precached). This session fixes both, the memory first.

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
this session's Part 2, unchanged); `qa/round-2/heap-sampling.mjs`; `apps/web/vite.config.ts` (the service worker);
`apps/web/src/render/pixi/` (`markers.ts`, `info.ts`, `realms.ts`, `fxLayer.ts`, `replayLayer.ts`, `living.ts`,
`labels.ts`, `world.ts`); Pixi's `Graphics.destroy` (`node_modules/.pnpm/pixi.js@8.22.0/node_modules/pixi.js/lib/scene/graphics/shared/Graphics.mjs:145`).

## Guardrails
- No engine, bot or content change: the seeded sim (`pnpm sim --games 40 --players 6 --map wyrmland --bots marshal
  --seed qa2b`) identical at the start and the end but for timing lines.
- The start-up bundle stays within 2 KB of 401.0 KB. The map looks the same (the screenshot scripts, before and after).
- Offline still works for what's been used.

## Part 1: the memory (QA2-02)
1. Reproduce: `node qa/round-2/heap-sampling.mjs 6` against `wrangler dev` (or against a build with source maps served
   statically: `cd apps/web && npx vite build --sourcemap --outDir <scratch>/dist-maps`, `python3 -m http.server 8790`
   in it, `QA_URL=http://127.0.0.1:8790/`). Round 2: 106, 124, 154 MB after turns 1 to 3 against Captains, the kept
   memory in Pixi's `buildLine`/`buildContextBatches` under `GraphicsContextSystem.updateGpuContext`.
2. The cause: Pixi 8.22's `Graphics.destroy(options)` destroys the shape's own context only when called with **no**
   options; the game calls `destroy({ children: true })` at 17 places (`markers.ts:134, 152, 177, 390, 564`,
   `info.ts:387, 782`, `realms.ts:64, 139`, `fxLayer.ts:197`, `replayLayer.ts:584, 585`, `living.ts:245, 246`,
   `labels.ts:64`, `world.ts:828, 829`), so each thrown-away shape keeps its drawing data. One helper (for example
   `destroyDeep(obj)`: `obj.destroy({ children: true, context: true, texture: false })`, leaving shared textures alone)
   used everywhere a container of shapes is thrown away. Check for shapes removed without any destroy too
   (`removeChildren()` whose result isn't destroyed).
3. Prove it: the heap after turn 5 and after turn 20 within 30 MB of each other (`heap-sampling.mjs 20`, and
   `qa/round-1/browser-e2e.mjs E1`'s heap line), and a unit test that a container of Graphics destroyed through the
   helper leaves no context alive. Commit and push.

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

## Part 3: the lobby on a phone on its side (QA2-07)
At 915x412 "Load a saved game" and "Start a new game" sit on top of each other (`browser-e2e.mjs E6`): the lobby's
action row wraps or stacks below about 500 px of height. E6 passes. Commit and push.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; twice before the last. `qa/qa1b/part1.mjs` and
  `browser-e2e.mjs E1,E3,E4,E5,E6` at the end.
- `PROGRESS.md` (with "Things to test" for Nate: a long game on his phone; the first visit on mobile data),
  `docs/decisions.md` (call 3 as built), `docs/qa/fix-plan-2.md` and `fix-plan-1.md` (tick QA2-02, QA2-01's call 3,
  QA1-13, QA2-07). Copy changed docs to the Project "Strategy Game" if this session has the Project tool.
- Check CI on the last push. End with **Done / Next / Questions for Nate / Risks**, the heap numbers before and after,
  and the first visit's files and MB before and after. If the session can send Nate a message, send the summary.
