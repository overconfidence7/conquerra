# QA session 1a (cloud): the engine's and the server's input checks

**Run this session in a cloud workspace, not on Nate's computer.** It touches code and tests only: no Wrangler login,
no secrets, no deploy, no art, no sound. Its commits reach the preview with the next deploy from Nate's computer (or
Workers Builds once connected). It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and carry on;
anything that's truly Nate's call goes on the "Questions for Nate" list in the summary.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. QA round 1 (`docs/qa/round-1-report.md`) found that any
player can send the room orders the page never would, and that the room passes their fields to the engine unchecked.
**The worst of it (QA1-23): one order of kind `propose` with no offer, from any seated player, makes every other
player's Lock in fail and lets the clock play turns in silence.** This session closes that door, makes the room
survive whatever gets through anyway, then does the smaller server-side findings.

## Setup (cloud)
1. Attach the repository `overconfidence7/conquerra` with push access, clone it (`git clone --depth 30`), then
   `pnpm install --frozen-lockfile`. Work on `main` and push to `main` (`git -c push.negotiate=true push`). Before each
   push, `git pull --rebase`: Nate may have pushed from his computer.
2. The workspace has 2 cores. `pnpm test` takes about 15 minutes; run long jobs in the background with their output
   in a file, and check the file, not the process. The standard-fog digest takes about 8 minutes.
3. The QA suite: `npx vitest run --config qa/vitest.qa.config.ts` (tests in `apps/web/test/qa/*.qa.ts`, kept out of
   `pnpm test` on purpose; `docs/qa/README.md`).

## Read first
`CLAUDE.md`; `docs/qa/round-1-report.md` (QA1-01, 05 to 08, 11, 14 to 17, G5); `docs/qa/fix-plan-1.md`;
`docs/voice-guide.md` (every new line a player reads); `PROGRESS.md`'s last two entries; the code:
`apps/web/src/host/roomCore.ts` (`ordersOk`, the `message` switch and its catch), `apps/web/src/host/localGame.ts`
and `worker.ts` (single player's door), `packages/engine/src/types.ts` (`OrderBody`, every kind and field),
`packages/engine/src/resolve.ts`, `leaders.ts`, `apps/web/src/host/names.ts`, `chatRoom.ts` (`cleanText`),
`apps/web/server/openGraph.ts`, `online.ts` (`cleanNewGame`), `api.ts`.

## Guardrails
- **Standard fog must not move.** Valid orders play exactly as before, so all three checks stay identical, re-run at the
  start and before the last push: `npx tsx apps/sim/scripts/s30-sims.ts --digest 4 20 --seed s30d` gives
  `dc8962d4f8ba3bc6`; `npx tsx apps/sim/scripts/captain-fingerprint.ts` gives `232617a30b1f8b47`;
  `pnpm sim --games 40 --players 6 --map wyrmland --bots marshal --seed qa1a` identical before and after but for the
  timing lines. If one moves, the cleaner dropped something real: find it.
- Only `viewFor` leaves the room (`apps/web/test/fog-wire.test.ts` stays green).
- The bots and the page never send an order the cleaner drops: add a test that runs 50 bot games' orders (every kind
  the bots and Leaders write) through the cleaner and counts zero drops.
- Every engine change ships with tests; balance values stay in `packages/content`.

## Part 1: one door for orders, and a room that survives what gets through (QA1-23, QA1-24, QA1-01, QA1-06)
0. Read QA1-23, QA1-24 and QA1-01 in the report closely: the second check found `propose` with no offer
   (`localGame.ts:916` and `:777`), deal terms with no `scope`/`give`/`get` (`localGame.ts:834`, `diplomacy.ts:147`),
   the Fallen's `influence` (`fallen.ts:141`), and prototype lookups at `resolve.ts:363`, `resolve.ts:380` and
   `spoils.ts:134`. Reproduce each first (`apps/web/test/qa/propose-poison.qa.ts` is C6).
1. `cleanOrder(order, ctx)` in a new `packages/engine/src/clean.ts` (pure, no DOM): for each kind in `OrderBody`
   **including `propose`, `answer`, `break` and `spoils`** (and an offer's terms, through the same checks
   `termsProblem` makes, without throwing), keep
   only its fields, check each one (territory ids exist on this map, with `Object.hasOwn`; enums such as `building`,
   `specialist`, `event`, `role`, `timing`, presets' ids are in their lists; numbers finite, whole where they must be
   and in range; `troops` and `count` one of their real shapes; `through` at most `rules.diplomacy.passage.maxThrough`
   long), and nest `fallback` and `then` at most 5 levels (the engine's own `MAX_FALLBACK_DEPTH` and `MAX_CHAIN_DEPTH`). An order that fails is dropped (the engine already reports
   such orders as "invalid"; keep that wording). `cleanOrders(list, ctx)` keeps the 400 cap.
2. Call it in the room (`ordersOk` becomes the cleaner, for `saveOrders` and `lockIn`) and in single player's worker,
   and for `planGenerals`' instructions and purses.
3. **The room survives an order that throws anyway.** In `localGame.ts`, a turn whose resolution throws is played
   again with **only the throwing seat's orders dropped** (find it by trying each person's orders alone), and that
   person gets a line in the voice ("Your orders this turn couldn't be played, so your House held its ground."); the
   same guard covers planning the next turn (`startClock`, `generalOrders`, `agreed()`), which today has none.
   `RoomCore.alarm()` catches, logs and still delivers whatever it can, so a Durable Object alarm never throws.
   Tests: C6 in the main suite; every order kind with each of its fields missing, one at a time, through a two-person
   table, and the other person's turn still plays and their updates still arrive.
4. In the engine, belt and braces: a small `own(table, key)` helper (`Object.hasOwn(table, key) ? table[key] : undefined`)
   for every `rules.<table>[<value from an order>]` lookup (start with `rules.buildings[o.building]` in `resolve.ts:380`;
   search for the rest), and `Number.isFinite` guards on the sums in `leaders.ts` (`handBack`, `takeBack`, budgets).
5. Move the QA tests that now pass into the main suite (a copy under `packages/engine/test/` or `apps/web/test/`):
   engine-chaos A1 (all maps), A2 (deep chains: refused, never thrown), room-abuse C1 and C2, propose-poison C6, and
   add the Fallen (a knocked-out seat with influence) and the deal kinds to A1's generator. Commit and push.

## Part 2: what players type (QA1-05, 07, 08, 14, 17)
1. Names (`cleanName`), chat (`cleanText`), **Leader and Steward names** (`online.ts:65-66`, the engine's
   `leaders.ts:78-81`), chat group names (`chatRoom.ts:295, 318`) and offer notes (`localGame.ts:833`): one shared
   cleaner that removes C0 and C1 controls and `<>` where names are concerned, normalises with NFKC, drop the `\p{Cf}` category (zero-width, direction
   overrides and isolates), cut by code point, not UTF-16 unit. At a table, refuse a name that matches another seat's
   once normalised, lower-cased and with spaces removed (a voice-guide line: "Someone at this table already goes by that
   name."). Tests with each trick from C4.
2. The room's catch: errors the room throws on purpose (a class `RoomRefusal`, or a flag) keep their sentence; anything
   else answers one line in the voice ("Something went wrong on our side. Your orders are kept. Try again in a
   moment.") and the real message goes to `io.log`. A test that a thrown `RangeError` never reaches the page.
3. `withTags` in `openGraph.ts`: a function replacer. A test with `$'`, `$&` and `` $` `` in the host's name.
4. `cleanNewGame`: answer 400 when a field has the wrong type (`bots` not a whole number, `luck` outside 0 to 1, `house`
   not a whole number), keeping today's defaults for fields that are missing. A test that the lobby's own request passes.
5. Commit and push.

## Part 3: dependencies (QA1-11)
`pnpm audit`; update the flagged packages within their major versions (`pnpm update <name>`; for transitive ones,
`pnpm.overrides` in the root `package.json` only if the parent can't be updated). Then `pnpm typecheck`, `pnpm test`,
`pnpm build` and the bundle check (`node apps/web/scripts/bundle-size.mjs`: the start-up bundle is 399.4 KB against
400.0; it shouldn't move), and the three standard-fog checks. Note any advisory left and why. Commit and push.

## Part 4 (can slip): the small ones (QA1-15, QA1-16, G5)
1. The fair-play line (`GameOver.tsx`): say what the fingerprint proves ("The dice came from the seed … Its fingerprint
   … was shown before turn 1, so the seed was fixed from the start."). Add "a downloadable record of every order, to
   replay the game yourself" to the "Later" list in `docs/11-launch-plan.md`.
2. The window hooks (`__conquerraStore`, `__conquerraMap`, `__conquerraTimeline`, `__conquerraReplay`,
   `__conquerraReplayAt`, `__conquerraMusic`, `__conquerraMixer`, `__conquerraSoundLog`): only with `?debug` in the address or the labs build; every
   script in `apps/web/scripts/` and `qa/round-1/` that uses them adds `?debug` to its address.
3. A "Backups" paragraph in `docs/infra-cloudflare.md`: D1's Time Travel (on Workers Paid, 30 days), the one command to
   restore to a time (`wrangler d1 time-travel restore conquerra_db --timestamp=…`), and that nobody has tried it yet
   (a test restore belongs to session 36, on a copy).
4. Commit and push.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; the full suite twice before the last push. The QA suite once at
  the end: list which QA tests still fail and why (some belong to QA-1b or Nate's calls).
- `PROGRESS.md`: a short, plain-language entry ("Dec NN: QA session 1a (cloud)") with what changed for a player (nothing
  visible but safer names and clearer errors) and the QA findings closed. `docs/decisions.md`: one line each for the
  order cleaner's rules (8 levels, what's dropped), the name rule.
- `docs/qa/fix-plan-1.md`: tick the rows you closed (a "Done" column with the commit).
- If this session has the claude.ai Project tool, copy every changed doc to the Project "Strategy Game" (`docs/X` is
  `claude/X`, `PROGRESS.md` is `claude/PROGRESS.md`). If it doesn't, say so in the summary.
- Check GitHub's CI on your last push: `gh api "repos/overconfidence7/conquerra/actions/runs?head_sha=<full sha>&per_page=1"`.
- End with the summary: **Done / Next / Questions for Nate / Risks**, plus the three standard-fog numbers, the suite's
  test count, and the QA suite's pass and fail counts. If the session has a way to send Nate a message, send him the
  summary in plain language.
