# QA session 2c (cloud): the tests the engine is missing, the rules reference's numbers, small words

**Run this session in a cloud workspace, not on Nate's computer.** Tests and docs, and code only where a test shows a
real bug: no Wrangler login, no secrets, no deploy. It runs unattended: make the reasonable call, say which in
`PROGRESS.md`, and carry on.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. QA round 2 (`docs/qa/round-2-report.md`) measured the
engine's tests: a grammar fuzzer, coverage, and mutation testing on `combat.ts`, `economy.ts` and `walls.ts`. It found game rules no test reaches and changes to the code no test notices (QA2-06), and thirteen numbers in
the rules reference that the code has moved past (QA2-05). This session closes those gaps.

## Setup (cloud)
1. Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`.
   Work on `main`; `git pull --rebase` before each push.
2. 2 cores: `pnpm test` about 15 minutes; long jobs in the background with output to a file.
3. **Leave a trail first:** a one-line `PROGRESS.md` entry ("in progress: Part 1 done at <commit>") pushed before Part 2.

## Read first
`CLAUDE.md`; `docs/decisions.md`'s newest lines (Nate's answer to round 2's decision 5, if any: without one, do the recommended option); `docs/qa/round-2-report.md` (QA2-05, QA2-06, QA2-08, and Part 1: "Branches no test reaches" and the
mutation results); `qa/round-2/out/uncovered-union.txt`; `qa/round-2/out/stryker/mutation.json` (each surviving
mutant: file, line, what was changed); `qa/round-2/docs-vs-code.ts` and `out/docs-vs-code.txt`; `docs/voice-guide.md`.

## Guardrails
- **Standard fog must not move** (tests only, and the docs): the digest `dc8962d4f8ba3bc6`, the Captain fingerprint
  `232617a30b1f8b47`, the seeded sim (`--seed qa2c`) identical at the start and the end. If a new test shows the code
  is wrong, fix it in its own commit, say so in `PROGRESS.md`, and re-pin only if Nate's game really changes (then it's
  a question for Nate, not a quiet re-pin).
- Every new test fails when the line it guards is broken (try it: break the line, watch the test fail, put it back).

## Part 1: tests for the surviving mutants (QA2-06)
Start with the score (`economy.ts:128-142`, `scoreFor`: it decides who wins a capped game and, after QA-2a, a game
ended by agreement, and no test checks it), then the battle forecast (`combat.ts:95-126`, `expectBattle`). The list:
`qa/round-2/out/stryker-survivors.txt` (round 2: 80.4% caught, 80 survived of 490). For each surviving mutant in `mutation.json` (`status: "Survived"`) in `combat.ts`, `economy.ts` and `walls.ts`: either a test that kills it (in the file's own test file under `packages/engine/test/`), or a one-line
comment in the report's list saying why it's harmless (an equivalent change, a default that can't be reached). Then
re-run Stryker on those files (`qa/round-2/stryker/stryker.config.json`; Stryker and its vitest runner 8.7.1 installed
in a scratch folder, see `qa/round-2/README.md`) and give the score before and after. Commit and push.

## Part 2: tests for the rules nobody tests (QA2-06)
From `uncovered-union.txt`, the game rules (not text, not `?? []` defaults) that neither the engine's tests nor the
fuzzer reach: `walls.ts:148` (a wall lost when its territory stops qualifying); `diplomacy.ts` 281 to 303 (an offer's
checks: a side already gone, a border truce on land that doesn't touch, a pact already in force, the same land on both
sides of a trade); `resolve.ts` 709 to 752 (where a retreat goes; a House knocked out: its influence, its captor) and
932 to 968 (the end ranking's tie-breaks); `leaders.ts` (a Steward over the limit released; report chains);
`spoils.ts` (the Mixed set's defaults). One test each that states the rule in its name. Commit and push.

## Part 3: the rules reference, and keeping it true (QA2-05)
1. Fix the thirteen numbers QA2-05 lists in `docs/rules-reference.md` (the doc follows the code: every one is the doc
   falling behind), in the voice guide's words.
2. Move `qa/round-2/docs-vs-code.ts`'s checks into the main suite as `packages/content/test/rules-reference.test.ts`
   (the claims that can be read from `rules.json` and the code's constants), so the doc can't drift again.
3. QA2-08: in the docs, the Windows path `C:\Users\<name>\Claude\Projects\Strategy Game` becomes "the project folder"
   (README, PROGRESS's "Where things live", the session and orchestrator prompts, `docs/sims/*.txt`, `docs/maps/wyrmland-sim-s11.txt`: 69 files). Leave
   `apps/web/wrangler.jsonc` as it is. If a tool refuses to edit those lines, list them for Nate instead.
4. Commit and push.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; twice before the last. The three standard-fog checks at the end.
- `PROGRESS.md` (plain words: "the engine's tests now catch N more kinds of mistake"), `docs/qa/fix-plan-2.md` (tick
  QA2-05, QA2-06, QA2-08). Copy changed docs to the Project "Strategy Game" if this session has the Project tool.
- Check CI on the last push. End with **Done / Next / Questions for Nate / Risks**, the mutation scores before and
  after, the test count, and the three standard-fog numbers. If the session can send Nate a message, send the summary.
