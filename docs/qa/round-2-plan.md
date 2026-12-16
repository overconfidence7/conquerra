# QA round 2: the deeper plan

Runs after QA-1a, QA-1b and QA-1c (or on its date even if they slipped: then it reports what's still open). Cloud only.
The session prompt is `docs/prompts/qa-round-2.md`; it writes `docs/qa/round-2-report.md`, `fix-plan-2.md` and
`round-3-plan.md`, so the loop carries on.

Round 1 asked "what breaks if someone sends junk?". Round 2 asks harder questions: do the tests themselves catch bugs,
do the two ways of running a game agree, does a real table of people survive a bad network and a deploy, and how does
the game feel on a slow phone.

## Part 0: regression (every round-1 finding, again)
- The QA suite (`npx vitest run --config qa/vitest.qa.config.ts`), `qa/round-1/api-abuse.mjs`,
  `propose-poison.mjs`, `room-restart.mjs` (both halves, with a restart), `browser-e2e.mjs` E1 to E7 and
  `reroll-probe.mjs`. A table of every QA1 finding: fixed (with the commit and the test that now guards it), still
  open (and where it's scheduled), or Nate's call.
- Nate's three calls as QA-1c built them: no personal address or account id left in tracked docs; an online table
  with no turn cap that ends by agreement (two people say yes; a no; a timeout; a knocked-out person not asked) and the
  bots-only safety cap; the first visit's MB on an empty profile (round 1: 12.4) and offline after one game.
- The three standard-fog checks at the tip, against the numbers pinned in `docs/prompts/orchestrator-13.md` (or a newer
  orchestrator prompt), so the fixes are proven to have moved nothing.

## Part 1: test the tests
- **A grammar fuzzer with coverage.** Build orders from `OrderBody`'s types (every kind, every field, valid and
  invalid values, deals and terms, the Fallen, Spoils), run them through the room's door and the engine with
  coverage on (`vitest --coverage`, v8), and keep going until the engine's branch coverage stops rising. Report the
  branches no test ever reaches.
- **Mutation testing** on the engine's hottest files (`combat.ts`, `economy.ts`, `walls.ts`, `diplomacy.ts`,
  `clean.ts` from QA-1a) with Stryker (`@stryker-mjs/core` and the vitest runner; scoped to those files and their
  tests so it fits 2 cores). Every surviving mutant is either a missing test (list it with the line) or harmless.

## Part 2: do the two ways of running a game agree
- **Single player vs the room.** The same seed, the same settings and the same orders through `LocalGame` in the
  worker's path and through `RoomCore` in-process: byte for byte the same state each turn, the same reports for each
  seat. Any difference is a bug in one of them.
- **Saves across versions.** Every save fixture in the repo (sessions 13 to 24 and the newest) loads and plays 5
  turns; a save made at round 2's tip loads after a reload; an old online game's room storage (round 1's
  `restart.json` table, kept in the local D1 and Durable Object storage) opens.
- **Docs against code.** Every number in `docs/rules-reference.md` (wall bonus, culture costs, timers, caps, deal
  lengths) checked against `packages/content/data/rules.json` and the engine by a script. A mismatch is a finding.

## Part 3: a real table of people, under stress (wrangler dev, three accounts)
- Two tabs on one account; a socket dropped in the middle of a replay and reopened; a person offline for a whole
  turn with their leaders running the House, then back; a pause vote with one "no"; a group chat and a block seen from
  the other side; a deal accepted at the last second of the clock.
- **The deadline race:** lock-ins sent 50 ms before, at, and 50 ms after the deadline, 20 times each; the turn resolves
  exactly once each time.
- **A deploy mid-turn:** restart `wrangler dev` during a resolution and during a pause; the table carries on with
  nothing lost. Measure what an alarm that throws does on workerd (retries, then silence?), now that QA1-23 is fixed,
  by planting one throw.
- **Cost:** a 20-seat random 400 played to turn 60 by bots in a room; the room's CPU a turn, the largest message, the
  storage size; `turnReplay` at turn 60 (QA1-21).

## Part 4: how it feels on a slow phone
Headless Chrome with CPU throttled 4× and "Slow 4G" through the DevTools protocol, on the phone profile:
- the lobby's time to first paint and to interactive, a map's time to draw, on Embervale and a random 400;
- the replay's frame rate (frames counted over a 20-second replay) and long tasks over 200 ms;
- memory after garbage collection every 5 turns over a 40-turn game (round 1's E1 couldn't finish: QA1-25 ate its
  taps); a leak is anything that grows turn on turn;
- the first visit's bytes and time with an empty cache, and the second visit's.

## Part 5: what a person sees
- **Visual pass:** every screen (lobby, each Settings page, the table screen, planning, replay, report, chat, deals,
  council, game over, each tutorial) at 412×915, 360×800, 320×568 and 1440×900, in a real game. Contact sheets read
  in full; compare with round 1's shots.
- **Accessibility, deeper:** axe on every one of those screens; `prefers-reduced-motion` respected by the replay's
  effects; the twenty House colours checked for colour-blind distinctness (simulated protanopia, deuteranopia and
  tritanopia; any two Houses at a table closer than a set distance is a finding); a whole turn by keyboard (QA-1b).
- **Voice:** every string a player can read, including the server's errors and the API's sentences, through the voice
  scanner (`packages/content/test/voiceScan.ts`) and a spelling check.
- **The territory panel with odd data:** a territory with a building or construction the page doesn't know (QA1-01's
  `__proto__`, before the fix lands, through a save file) must not break the panel.

## Part 6: balance follow-ups
- **Two players (QA1-12):** 1,000 all-Marshal games on each of two seeds at 2 players, on Embervale, Wyrmland and
  Rootholm: seat 2's share with its error bars. If it's real, find why (who resolves first on a tie?).
- **The turn cap (QA1-03):** 60 games at 20 seats under blackout, 60 at 10 seats, 100 at 2 on Krakenmere: the share
  that hits the cap, the length, and what the cap Nate picks would change.

## Part 7: security, once sign-in exists
If session 36 has landed by then: the session cookie (fixation, expiry, sign out everywhere), CSRF on every POST,
PATCH and DELETE, a magic link reused or expired, the open-graph route as a way round sign-in, rate caps on every
endpoint, and the security headers from QA-1b on the live preview. If 36 hasn't landed, list these as round 3's.

## What the session hands over
`round-2-report.md` (same shape as round 1's: critical to low, each with steps to see it, where it starts and the
fix), `fix-plan-2.md` (every finding with a home), `round-3-plan.md` (harder again), the prompts for any cloud fix
sessions (`docs/prompts/qa-session-2a.md`…), and a short message for Nate. A second, independent agent re-checks the
report's findings against the code before it's final, as in round 1 (it found the worst problem of round 1).
