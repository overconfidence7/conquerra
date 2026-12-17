# QA session 2a (cloud): no turn limit online, and ending by agreement (Nate's call 2, carried over from QA-1c)

**Run this session in a cloud workspace, not on Nate's computer.** Code, tests and docs only: no Wrangler login, no
secrets, no deploy. It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and carry on; anything
that's truly Nate's call goes on the "Questions for Nate" list in the summary.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. On Dec 15 he decided that **online games have no hard
turn limit**: an online game ends when one House is left, or when the people still playing agree to end it on points.
QA session 1c was to build it and ran out of its cloud allowance before it got there (QA round 2, QA2-01: an online
table of two people still ended at turn 60, `endReason: "turnCap"`). This session builds it.

## Setup (cloud)
1. Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`. Work
   on `main`; `git pull --rebase` before each push.
2. 2 cores: `pnpm test` about 15 minutes, the digest about 8; run long jobs in the background with their output in a
   file under `qa/round-2/out/` (untracked names) or the scratch folder, and check the file.
3. **Leave a trail first.** Before Part 2 starts, write a one-line `PROGRESS.md` entry ("Dec NN: QA session 2a (cloud),
   in progress: Part 1 done at <commit>") and push it, then fill it in at the end. (QA-1c stopped without one, and
   nobody could tell.)

## Read first
`CLAUDE.md`; `docs/qa/round-2-report.md` (QA2-01, QA2-09); `docs/prompts/qa-session-1c.md` (its Part 2 is this
session's spec, unchanged); `docs/decisions.md`'s Dec 15 lines; `docs/voice-guide.md`; `docs/rules-reference.md` (how a
game ends; "Online"); the code: `packages/engine/src/resolve.ts` (the victory block, line ~979, `rules.game.maxTurnsHard`),
`setup.ts`, `types.ts` (`endReason`), the bots' uses of `maxTurnsHard` (`packages/bots/src/marshal/leaders.ts:276`,
`plan.ts:387`), `apps/web/src/host/localGame.ts` and `roomCore.ts` (the pause vote, session 28, is the model for the
vote), the lobby's online card.

## Guardrails
- **Single player doesn't change**, nor does standard fog: the digest `dc8962d4f8ba3bc6`
  (`npx tsx apps/sim/scripts/s30-sims.ts --digest 4 20 --seed s30d`), the Captain fingerprint `232617a30b1f8b47`
  (`npx tsx apps/sim/scripts/captain-fingerprint.ts`) and the seeded sim (`pnpm sim --games 40 --players 6 --map
  wyrmland --bots marshal --seed qa2a`) identical before and after but for timing lines. The cap's default stays 60
  everywhere but new online tables.
- Only `viewFor` leaves the room (`fog-wire.test.ts`). A running online game survives a deploy: games made before this
  session keep their cap (they pinned their settings); only new tables get the new rule.
- The start-up bundle stays within 2 KB of 401.0 KB. Every new line a player reads follows the voice guide.

## Part 1: the engine (QA-1c Part 2, steps 1 and 2)
1. A game setting `turnCap: number | null` (default `rules.game.maxTurnsHard`, so nothing changes where it isn't set);
   `null` means no cap. A new end reason `"agreed"`: the game ends on score, ranked as the cap ranks today (a tie is a
   draw). The bots read the cap from the game's settings, not the rules (with no cap, the Steward plans as for a long
   game). Tests, and the determinism test.
2. New online tables get `turnCap: null`. The safety net for the room's CPU: once no person is still playing (all
   knocked out or resigned) and the bots play on, the cap comes back at the turn then plus 60. Single player keeps 60.
   Commit and push.

## Part 2: ending by agreement (QA-1c Part 2, steps 3 and 4)
1. Any person still playing can ask "End the game here, on points?"; everyone still playing must say yes within the
   vote's minute (the pause vote's pattern: one ask a player a turn at most, the table sees who said what, a "no" or
   silence ends it); then the game ends with `"agreed"` and the end screen says so. The bots don't vote. Room tests:
   two people and bots: yes and yes ends it; a no or a timeout doesn't; a knocked-out person isn't asked.
2. The words: the lobby's online card and the rules reference say plainly how an online game ends ("Online games have
   no turn limit. A game ends when one House is left, or when everyone still playing agrees to end it on points."),
   and single player's 60-turn line where the rules already state it (round 1's G7).
3. `apps/web/test/qa/table-stress.qa.ts` S1 logs "the game ended … turnCap" at turn 60 today: with this in, the race
   runs its 60 turns with no end (update the test's note). Commit and push.

## Part 3: the room's alarm, and the numbers
1. QA2-09: `RoomCore.alarm()` sets its retry alarm only when the game is loaded (`roomCore.ts:1080`). Set it whenever
   the room has a stored game, and log why; a room test with a store whose `get("game")` throws once: the next alarm
   comes a minute later and the turn then resolves.
2. Measure (QA-1c Part 2 step 5, with the new setting): 20 games of a 20-seat blackout table on Rootholm and 20 on a
   random 400 at 20 seats with `turnCap: null`: how long they run and how many never end by turn 200. Round 2's
   numbers to compare (with the cap at 300): Rootholm 20 Marshals blackout averaged 67.8 turns (median 62, longest
   124), Rootholm 10 Marshals 53.3 (longest 92), Krakenmere 2 Captains 53.3 (longest 126); none stalled. Write them in
   `docs/sim-results-m5-scale.md`. Commit and push.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; twice before the last. The three standard-fog checks at the end.
  The QA suite (`npx vitest run --config qa/vitest.qa.config.ts`): say which tests still fail and why.
- `PROGRESS.md`: fill in the entry, with "Things to test" for Nate (end an online game by agreement with a friend after
  the next deploy). `docs/decisions.md`: a line for call 2 as built. `docs/qa/fix-plan-2.md` and `fix-plan-1.md`: tick
  QA2-01 (call 2), QA1-03, G7 and QA2-09 with the commits.
- If this session has the claude.ai Project tool, copy every changed doc to the Project "Strategy Game" (`docs/X` is
  `claude/X`). If not, say so.
- Check GitHub's CI on your last push (`gh api "repos/overconfidence7/conquerra/actions/runs?head_sha=<sha>&per_page=1"`).
- End with **Done / Next / Questions for Nate / Risks**, the three standard-fog numbers and Part 3's game lengths. If
  the session can send Nate a message, send him the summary in plain language.
