# QA round 1: the test plan (Dec 15, 2026)

Every review so far has checked the same things the same way: the three standard-fog fingerprints, a planted leak on
the wire, a planted cheat in the bots, balance sims at the official counts, and a few turns in Nate's Chrome. Those
stay the orchestrator's job. This round deliberately looks somewhere else: at what a hostile or careless person can do,
at the tables and screens nobody shoots, and at what a stranger paying $9.99 would expect that isn't there.

Everything runs in a cloud workspace (2 cores, Linux, headless Chrome): the engine and room in-process, the real
Worker under `wrangler dev` (workerd, local D1 and Durable Objects), the built page served by that Worker.

## Track A: the engine against a hostile client (`apps/web/test/qa/engine-chaos.qa.ts`)
The existing property test throws seven order kinds at Embervale with 3 players. This adds:
- **A1** every order kind (hireSpy, spy, instruct, budget, release, worldEvent, nonsense kinds too), with fields drawn from
  real ids, JavaScript's own property names (`__proto__`, `constructor`, `toString`…) and hostile numbers, on **all
  twelve official maps** at up to 6 seats, 12 turns each. Invariants: whole non-negative troops, known owners, no extra
  territory keys, finite gold, Leaders on their own land, no non-finite number anywhere in the state, and
  `Object.prototype` untouched.
- **A2** fallback and then chains 50, 500, 3,000 and 12,000 deep.
- **A3** the 400-order cap filled by all 20 seats at Rootholm, three turns, timed.
- **A4** a game stored through JSON at every turn plays on byte for byte the same (what a deploy does to a room).
- **A5** `resolveTurn` never changes the state or orders it was handed.

## Track B: the tables nobody balance-tests (`qa/round-1/soak.sh`)
Two players on every official map; blackout at 2 and at 20 seats; luck 0 and luck 1; every option switched off;
Conquest at 2; Recruits on Ringsea; a 10-seat mixed Rootholm. Read: crashes, how games end (turn cap), length, and
seat shares.

## Track C: the room against a seated player who sends anything (`apps/web/test/qa/room-abuse.qa.ts`)
- **C1** a queue the engine can't play, saved and left to the clock, with storage that copies values the way a Durable
  Object does.
- **C2** a gold value that isn't a number, then the room's memory against its storage.
- **C3** 34 kinds of junk request (wrong types, someone else's seat, prototype keys, a 100 KB chat line, a load or
  start sent into a running game…), then a normal turn.
- **C4** names and chat built to fool a reader: direction overrides, zero-width spaces, control characters,
  full-width lookalikes, markup.
- **C5** the cost of "watch turn N again" on a finished game.

## Track D: the Worker and a live room, as a second account (`qa/round-1/api-abuse.mjs`, `room-restart.mjs`)
Methods and paths the API doesn't serve; 15 bad or boundary table settings; a stranger resigning or opening a game;
guessing invite codes; a non-host starting the table; junk and oversized frames on a live socket; the deep queue and
the text gold on real workerd storage, then **the room thrown away and loaded again** (a deploy); names through
`PATCH /api/me`; security headers on the page.

## Track E: the built page in headless Chrome (`qa/round-1/browser-e2e.mjs`, `reroll-probe.mjs`)
- **E1** a whole game on a phone: console errors, memory after GC every 5 turns, turn round trips.
- **E2** a monkey: 150 random clicks, taps and keys, watching for a blank page, a hang or a thrown error.
- **E3** reload in the middle of planning and in the middle of a replay, then Continue.
- **E4** one visit, then offline: does the game open and start; how much the first visit downloads.
- **E5** accessibility (axe-core) on the lobby, the game and Settings on a phone; tap targets under 40 px.
- **E6** sizes nobody shoots: 320×568, a phone on its side (915×412), 2560×1440, 200% zoom.
- **E7** keyboard only: can the lobby start a game, and can a turn be played, without a mouse.

## Track F: static audits
Secrets and personal data in the repository (and whether it's public), dependency advisories (`pnpm audit`),
debugging hooks left in the shipped page, the invite preview's HTML builder.

## Track G: product gaps
What 1.0 (`docs/11-launch-plan.md` §1) still needs, and what a stranger who pays expects that no plan has yet.

## What counts as a finding
Reproduced at least twice, or in two different ways (in-process and on workerd), with the file and line where it
starts. Anything seen once, or that only fails in the harness, is written down as "not confirmed" with why.
