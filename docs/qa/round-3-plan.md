# QA round 3: the plan

Runs after QA-2a to 2d (or on its date even if they slipped: then it reports what's still open, and says which cloud
runs stopped early). Cloud only. The session prompt is `docs/prompts/qa-round-3.md`; it writes
`docs/qa/round-3-report.md`, `fix-plan-3.md` and `round-4-plan.md`, so the loop carries on.

Round 1 asked "what breaks if someone sends junk?", round 2 "do the tests catch bugs, do the two ways of running a game
agree, how does it feel on a slow phone?". Round 3 asks: **does it hold up as a product a stranger pays for**: signed
in, on a real network, for a whole evening, after a deploy, and is the game fair at every table size?

## Part 0: regression (every round-1 and round-2 finding, again)
- The QA suite (`npx vitest run --config qa/vitest.qa.config.ts`), round 2's scripts (`qa/round-2/p0-run.sh all`,
  `api-abuse.mjs`, `table-day.mjs` with `RESTART=1`, `fuzz-orders.ts 150`, `heap-sampling.mjs 20`,
  `slow-phone.mjs F1,F4`, `house-colours.mjs`, `docs-vs-code.ts`), and round 1's `browser-e2e.mjs` E1 to E7. A table of
  every QA1 and QA2 finding: fixed (commit and the test that guards it), still open (where it's scheduled), Nate's call.
- The three calls of Dec 15, as built by QA-2a and 2b: an online table with no cap that ends by agreement (two people
  say yes; a no; a timeout; a knocked-out person not asked), the bots-only safety cap, the first visit's MB on an empty
  profile (round 2: 334 files, 12.5 MB) and offline after one game.
- The memory: the heap flat from turn 5 to turn 30 on the phone profile (round 2: +50 MB a turn against Marshals).
- The three standard-fog checks at the tip against the pinned numbers (or QA-2d's re-pin, with its reason).

## Part 1: test the tests, the rest of the engine
- Stryker on `clean.ts`, `diplomacy.ts`, `resolve.ts`, `leaders.ts`, `spoils.ts` and `fate.ts` (round 2 did `combat`,
  `economy` and `walls`: 80.4%), one file a run so it fits 2 cores (about 5 changes a minute here); the score of round
  2's three after QA-2c's tests.
- The fuzzer extended to people's diplomacy through the room (offers, answers, counters, withdrawals sent as messages,
  not orders) and to the Leaders panel's planning request (`planGenerals` with odd purses and commands).

## Part 2: saves and versions
- Every save fixture in the repo (sessions 13 to 24 and the newest) loads and plays 5 turns; a save made at round 3's
  tip loads after a reload; round 2's online tables (kept in the local D1 and Durable Object storage) still open after
  QA-2a's turn-cap change (they pinned their settings).
- A single-player save edited by hand (an unknown building, a `__proto__` key, a negative troop count, a missing map):
  the lobby refuses it with the voice-guide line, or loads it and the territory panel still draws.

## Part 3: sign-in and the paying stranger (if session 36 has landed; else carry to round 4)
- The session cookie: fixation, expiry, sign out everywhere; CSRF on every POST, PATCH and DELETE; a magic link reused,
  expired, or opened on another device; the open-graph route as a way round sign-in; rate caps on every endpoint;
  delete my account and download my data (G2); the security headers on the live preview.
- QA1-18 and QA1-19 as 36 rebuilt them.

## Part 4: an evening on a real network
- A 6-person online table on `wrangler dev` driven by six headless pages for 30 turns at the 3-minute timer, with
  `tc`-style trouble on two of them (drops every few minutes, 2 s of latency): nobody misses a turn they locked in, the
  replays match, the chat arrives once.
- A deploy mid-resolution: restart `wrangler dev` while a 20-seat table resolves; plant one throw in a copy of the
  room's alarm (not committed) and watch what workerd does (retries, then silence?).
- The cost at 20 seats on a random 400 to turn 100 with no cap (round 2 stopped at the cap): the room's CPU a turn,
  the biggest message, the stored game, "watch turn N again" at turn 100 (QA1-21).

## Part 5: a phone, for real
- If Nate's next session on his computer can plug in his Android phone: Chrome's remote debugging, a 40-turn game, the
  heap and the frame rate during the replay on a real GPU (round 2's headless numbers were software rendering: 0.6
  fps under 4x throttling says nothing about a phone). Otherwise the same on headless Chrome with a GPU if the cloud
  offers one; else carry it.
- The visual pass on every screen not reached in round 2 (council, game over, each tutorial step, a deal between
  people, the table screen), at 412, 360, 320 and 1440, contact sheets read in full; axe on each.
- `prefers-reduced-motion` respected by the replay's effects (count the effects drawn with it on and off).
- Colour blindness after QA2-04's fix (whichever Nate chose): every pair of the first ten Houses at least 10 apart
  under all three simulations.

## Part 6: balance at every table size
- After QA-2d: 2 players on all twelve maps, by seat and by spot, 1,000 games and two seeds each.
- 3 players (never measured): the same on the six maps that suggest it.
- Online with no cap: the share of 20-seat tables that run past 100 turns, and how long a game takes in hours at 5
  minutes a turn.

## What the session hands over
`round-3-report.md` (same shape: the short version for Nate, critical to low, each with steps, where it starts and the
fix; what passed; product gaps), `fix-plan-3.md`, `round-4-plan.md`, the prompts for any cloud fix sessions
(`docs/prompts/qa-session-3a.md`…), and a short message for Nate. A second, independent agent re-checks the report's
findings against the code before it's final.
