# QA round 2: the report (Dec 17, 2026)

Build tested: `main` at `e8b2f32` (QA session 1c, part 1), the last push before this round. Nothing has been deployed
since Oct 26, so none of the QA fixes are live on the preview yet. Plan: `round-2-plan.md`. How to re-run:
`qa/round-2/README.md`. Evidence: `qa/round-2/out/`.

## The short version

**What got better since round 1.** Every fix QA sessions 1a and 1b made holds up, checked again two ways each
(in-process and on the real server software, or by script and in headless Chrome). The worst problem of round 1 is
gone: one junk order no longer freezes an online game (after 6.7 minutes of the clock on the real server software,
both people still open the game and play on). Gold and purses stay numbers, through a room restart too. Lookalike names
are refused. On a phone, Settings is on the screen and one tap on the seal locks in. A whole turn can be played with
the keyboard. axe finds nothing serious. Security headers are on every page. The standard game is byte for byte what it
was before the fixes (the three standard-fog checks).

Going deeper found no new way to break a game from outside: a grammar fuzzer sent 264,547 orders, real, half-right
and hostile, through the room's door into 150 bot games (5,366 turns; the door refused 44,436) and nothing threw,
nothing became "not a number", and every turn played the same twice. Single player and an online table play the same game, turn for turn. Two tabs, a dropped
connection, a pause voted down, a deal accepted a second before the clock and a person away for a whole turn all
behave.

**What's wrong, worst first:**
1. **Two of Nate's three calls from Dec 15 were never built** (QA2-01, high). QA session 1c ran out of its usage
   allowance after its first part (the personal details, done). So **online games still end at turn 60** (seen: a
   two-person table stopped at turn 60 on "turnCap"), there is no end-by-agreement vote, and **a first visit still
   downloads about 12.5 MB**. Nothing in `PROGRESS.md` says 1c stopped.
2. **The game's memory grows every turn** (QA2-02, high). On a phone profile the page's JavaScript memory went from
   112 MB at turn 1 to 916 MB at turn 16 (a game against Marshals); against Captains, 20 to 35 MB a turn. A phone's
   browser will slow down and can close the tab in a long game. What's kept is the map's drawing data; part of the
   cause is found (shapes thrown away keep their drawing data for a minute), part isn't (the map's own layers keep
   growing), so the fix session starts by finding it.
3. **Two-player games are often decided by the starting spot** (QA2-03, high). Among equal bots, on Wyrmland the
   safer of the two capitals wins **78.5%** of 2,000 games (two seeds agree: 77.8 and 79.3); on Embervale the more
   exposed one wins 58.8%. A one-on-one with a friend, or single player against one bot, is tilted from the start.
   Round 1's "seat 2 wins more" (QA1-12) turned out to be the bots' own way of negotiating (the first bot always
   proposes, the second always judges): it doesn't touch a person, and with diplomacy off it disappears.
4. **Colour-blind players can't tell some Houses apart on the map** (QA2-04, medium): for the most common kind
   (deuteranopia), Azure and Purpure become nearly the same colour (2.6 apart, where 10 is "hard to tell apart"), and
   both are among the first five Houses at a table. The Houses' patterns show on the territory pills at the middle
   zoom, not on the land or in the far view.
5. Smaller things: 13 numbers in the rules reference are out of date (QA2-05); some game rules have no test at all
   (QA2-06); the lobby on a phone turned sideways puts two buttons on top of each other (QA2-07); the turn's report
   can't be scrolled from the keyboard (QA2-11); an online room's alarm could stop for good in a rare case (QA2-09,
   not confirmed).

Counts: **0 critical, 3 high, 3 medium, 5 low (one not confirmed), 2 new product gaps.** Each finding below has what
happens, how to see it, where it starts, and the fix.

**The second check.** A fresh agent that hadn't seen the work read every finding against the code. It confirmed
QA2-05, 07, 09 and 10; corrected QA2-01 (12.5 MB, not 12.2; the rules reference does say Classic games stop at 60,
just not online ones), **QA2-02 (Pixi has its own collector for thrown-away shapes, so the first draft's single cause
couldn't explain growth that keeps going for eight minutes: the cause is now marked as partly found, and the probe it
asked for showed the map's own objects growing)**, QA2-03 (**it found why seat 2 wins in the simulator: the bots'
fixed negotiating order**, then confirmed by a run with diplomacy off), QA2-04 (the patterns do show on the pills at
the middle zoom; session 34's colour test measures the wrong colour), QA2-08 (69 files, not a dozen); and added a 13th
stale number to QA2-05 and a second alarm risk to QA2-09. Its corrections are marked in the findings.

---

## Part 0: every round-1 finding, again

The QA suite (33 of 33 pass), `qa/round-2/api-abuse.mjs` (round 1's, with Kit seated under his own name once the
lookalike is refused), `room-restart.mjs` both halves around a clean restart (the second try; Part 3 says why the first didn't count),
`propose-poison.mjs` on workerd,
`browser-e2e.mjs` E1 to E7 and `reroll-probe.mjs`.

| Finding | Was | Now | Commit | What guards it now |
| --- | --- | --- | --- | --- |
| QA1-23 | one junk order freezes a table | **fixed**: on workerd, 6.7 minutes of clock later both people open the game on turn 3 | `d05fd70` | `order-door.test.ts` C6, every kind with each field missing; `propose-poison.mjs` |
| QA1-24 | missing deal terms void everyone's turn | **fixed** (terms checked at the door) | `d05fd70` | `clean.test.ts` "an offer missing any part of its terms" |
| QA1-01 | NaN gold, purse, troops | **fixed**: Kit's gold 29 then 38 across a restart; fuzzer: no NaN in 150 games | `d05fd70` | `order-door.test.ts` C2, `clean.test.ts` hostile values |
| QA1-02 | personal details in a public repo | **fixed** in the docs for the email, account id, team domain and workers.dev name (`wrangler.jsonc` keeps the id and team domain, as decided); the Windows user name is still in 69 docs (QA2-08) | `e8b2f32` | none (a grep; QA2-08 suggests a test) |
| QA1-03 | big tables hit the 60-turn cap | **not built** (QA2-01): online tables still end at 60 | — | — |
| QA1-04 | launch list untouched | open (sessions 36, 37) | — | — |
| QA1-05 | lookalike names | **fixed**: `N\u200Bate` refused on workerd ("Someone at this table already goes by that name.") | `a3a2f51` | `names` tests, C4 |
| QA1-06 | no nesting limit | **fixed**: 4,000 and 8,000 deep dropped, the turn resolves | `d05fd70` | `order-door.test.ts` C1, C1b |
| QA1-07 | raw error text | **fixed** | `a3a2f51` | room tests |
| QA1-08 | `$` breaks the preview | **fixed** | `a3a2f51` | `open-graph.test.ts` |
| QA1-09 | Settings off screen | **fixed**: E6 at 320, and QA-1b's probe at 320 to 412 | `396abd1` | `qa1b-page.test.ts`, `qa/qa1b/part1.mjs` |
| QA1-10 | no security headers | **fixed**: CSP, frame-ancestors none, nosniff, referrer and permissions policy on `/` under wrangler dev | `a16f3a3` | `qa1b-headers.test.ts` |
| QA1-11 | dependency advisories | **fixed** within majors (10 left, each a new major) | `8bdc13a` | — |
| QA1-12 | 2 players: seat 2 wins more | **confirmed on Embervale and explained**: QA2-03 | — | — |
| QA1-13 | 12.4 MB first visit | **not built** (QA2-01): E4 cached 334 files, 12.5 MB; the build precaches 339 entries, 12,178 KiB (12.5 MB) | — | — |
| QA1-14 | cut emoji | **fixed** | `a3a2f51` | C4 |
| QA1-15 | the fair line | **fixed** | `4873096` | — |
| QA1-16 | debug hooks | **fixed** (the round's scripts pass `?debug`) | `4873096` | `labs-off.test.ts` |
| QA1-17 | odd settings accepted | **fixed**: text bots, 2.9 bots, luck 7, house 9.5 all answer 400 on workerd | `a3a2f51` | server tests |
| QA1-18 | one join counter per address | open (session 36) | — | — |
| QA1-19 | key refetch | open (session 36) | — | — |
| QA1-20 | keyboard play, markup | **fixed**: E7 tabs onto the map ("Wildford. Yours. 1"); E5 and axe clean | `396abd1`, `0a6f80c` | `keys.test.ts`, `qa/qa1b/part2-keys.mjs` |
| QA1-21 | turnReplay from turn 1 | open as planned: 393 ms for a late turn of a 45-turn game in-process (C5) | — | — |
| QA1-25 | first tap lost | **fixed** | `396abd1` | `qa1b-page.test.ts` |
| QA1-26 | reload skips the replay | **fixed**: E3, after Continue the replay plays | `396abd1` | `qa1b-page.test.ts` |
| G3 | browser errors reach nobody | **fixed** | `6bfcfb5` | `qa1b-oops.test.ts` |
| G5 | backups | the runbook line is in; the test restore waits for 36 | `4873096` | — |
| G7 | the cap isn't told | open with QA2-01 | — | — |

**Standard fog unchanged** at the tip: the digest **`dc8962d4f8ba3bc6`**, the Captain fingerprint
**`232617a30b1f8b47`** (15,639 orders), and `pnpm sim --games 40 --players 6 --map wyrmland --bots marshal --seed qa2`
identical at `911fbed` (round 1's build) and at the tip but for its timing lines.

**Nate's three calls:** (1) personal details: done but for the Windows user name (QA2-08); (2) no turn cap online and
end by agreement: not built; (3) a lighter first visit: not built. Both go to QA-2a and QA-2b.

**Round 1's scripts, two false alarms explained:** `GET /api/games/../me` and `GET /API/ME` answer 200 because `fetch`
turns the first into `/api/me` before sending, and the second is an ordinary page address (the game's page comes
back, not the API). Round 2's copy of the script says so. Round 1's own script also reported three "fails" this time
that were the fixes working (the lookalike name refused, so Kit never sat and the later checks ran without him).

---

## High

### QA2-01 · Two of Nate's three calls were never built: online games still stop at turn 60, and the first visit is still 12 MB
**Type:** process and product · **Confirmed:** two ways each.

**What happened.** QA session 1c (Dec 17, 01:47 UTC) did its Part 1 (the personal details, `e8b2f32`), then the cloud
run stopped on its usage limit at 01:59 UTC before Parts 2 and 3 (the scheduler's record of that run; the repository
itself only shows that nothing after `e8b2f32` was pushed). It wrote no `PROGRESS.md` entry and didn't tick the
fix plan, so nothing in the repository says the calls weren't built.
- **No turn cap online (call 2):** there is no `turnCap` setting, no `"agreed"` end and no vote. An online table of two
  people who only lock in ended as turn 60 resolved, `endReason: "turnCap"` (`apps/web/test/qa/table-stress.qa.ts`, S1;
  the cap is `packages/engine/src/resolve.ts:979`, `rules.game.maxTurnsHard`, 60 in `rules.json:485`, the same for
  every table). The rules reference says Classic games stop at turn 60 (`docs/rules-reference.md:11`, `:618`) but not
  that online games do too, and its "fewer than 1 in 100 games" reach it (`:11`) is out of date (QA2-05).
- **A lighter first visit (call 3):** the build still precaches 339 entries, 12,178 KiB, 12.5 MB (`apps/web/vite.config.ts:103`,
  `globPatterns` takes every painting, sprite and map), and E4 measured 334 files, 12.5 MB in the cache 28 s after a
  first visit.

**Fix.** QA-2a builds call 2 (`docs/prompts/qa-session-2a.md`: QA-1c's Part 2, unchanged), QA-2b builds call 3 (QA-1c's
Part 3). A cloud run that stops early should leave a line saying so: each fix prompt now says "write the PROGRESS entry
and push before starting the last part".

### QA2-02 · The page's memory grows every turn
**Type:** bug (performance, phones) · **Confirmed** (the growth) three ways: round 1's E1 (the JS heap after a forced
garbage collection), round 2's heap sampler, and a probe of the map's drawing objects. **The cause is only partly
found** *(corrected by the second check: the first draft named one cause with more certainty than the evidence gives)*.

**What happens.** In a single-player game on the phone profile, the page's JavaScript heap after a forced garbage
collection: **112 MB at turn 1, 292 at turn 6, 563 at turn 11, 916 at turn 16** (Wyrmland, 5 Marshals, about 33 s a
turn, `p0-browser-e2e.log`). Against 5 Captains: 106, 124, 154, 180 and 248 MB after turns 1 to 5
(`p4-heap-sampling.log`, about 35 MB a turn) and 65 to 107 MB over 5 turns in a third run (`p4-pixi-probe.log`). More
battles, more growth. QA-1b saw the same and showed the build before it grows the same way, so it isn't new. A phone's
browser gives a tab far less memory than a laptop: a long game will slow down and can be closed by the phone.

**What is known about the cause.**
- **What's kept is the map's drawing data.** The heap sampler (`qa/round-2/heap-sampling.mjs`, run against a build
  with source maps; the frames mapped back with `source-map`) finds about 60 of the 65 MB still alive after a forced
  collection allocated inside Pixi's graphics code: `buildLine` and `buildContextBatches` under
  `GraphicsContextSystem.updateGpuContext` (pixi.js 8.22).
- **Two things add to it.** (1) Shapes thrown away keep their drawing data for a while: Pixi's
  `Graphics.destroy(options)` (`pixi.js/lib/scene/graphics/shared/Graphics.mjs:145`) destroys the shape's own context
  only when called with no options, and the game calls `destroy({ children: true })`; six of those calls run during
  play, every turn or replay (`render/pixi/markers.ts:134, 152, 177, 390`, `info.ts:387`, `realms.ts:64`). Pixi 8.22
  has its own garbage collector that frees a context nobody has drawn for 60 s (the second check found it: `GCSystem`,
  on by default), and the probe saw it work: 90 s idle took the heap from 107 to 75 MB. So these pile up while someone
  plays quickly and drain when they stop. (2) **The map itself keeps growing:** over 5 turns the Graphics on the stage
  went from 28 to 91 and the stage's objects from 355 to 757 (`p4-pixi-probe.log`), and E1's growth to 916 MB over
  eight minutes is far more than a 60-second backlog. What adds them (more land seen, markers never taken down, a layer
  that only adds) isn't found yet.

**Fix (QA-2b).** First find (2): log, per turn, the stage's objects by layer (`render/pixi/*`'s roots) and the contexts
Pixi holds (`renderer.graphicsContext._managedContexts.items`, counting only the ones not yet freed), find the layer
that only grows, and make it reuse or take down what it drew. Then (1): one helper that destroys a container of shapes
with their contexts (`{ children: true, context: true, texture: false }`; the second check found no context or texture
shared between shapes in `apps/web/src`, so it's safe) at the six places. Done when E1's heap stays within 30 MB from
turn 5 to turn 20.

### QA2-03 · Two-player games are often decided by the starting spot (and the bots' seat order tilts their deals)
**Type:** balance · **Confirmed:** 2,000 all-Marshal games a map on two seeds (`p6-2p-*.log`), the seeds agree.

| Map, 2 players | Seat 1 / seat 2 (fair 50) | Safer spot / more exposed spot (fair 50) |
| --- | --- | --- |
| Embervale | 45.2 / 54.8 and 43.7 / 56.3 | 39.3 / 60.7 and 43.1 / 56.9 |
| Wyrmland | 48.7 / 51.3 and 47.7 / 52.3 | **77.8 / 22.2 and 79.3 / 20.7** |
| Rootholm | **39.7 / 60.3 and 43.4 / 56.6** | 51.4 / 48.6 and 53.9 / 46.1 |
| Krakenmere (100 Captain games, cap at 300) | 38.0 / 62.0 | (not measured) |

The standard error at 1,000 games is about 1.6 points. Two different things are going on.

**The spot (a real game's problem).** On Wyrmland the seats are even but whoever is dealt the safer capital wins
nearly four games in five; on Embervale the more exposed one wins 58.8%. The 2-player layouts carry no "harder" or
"strong" marks, so the seat rule (`botsFirst`) does nothing at 2 players and the spot is dealt at random in a real
game too (the second check read `setup.ts`'s `dealSeats` and the layouts): a person playing one bot, or a friend, on
Wyrmland gets the bad spot half the time and then wins about one game in five against an equal player.

**The seat (the simulator's, and the bots' among themselves).** Round 1's "seat 2 wins more" (QA1-12) is real in the
simulator: 58.5% on Rootholm over 2,000 games, where the two spots are even, 55.5% on Embervale, 62% of 100 Captain
games on Krakenmere. *(Found by the second check, then measured:)* the bots negotiate in a fixed order
(`packages/bots/src/diplomacy.ts:728-750`): the first bot proposes, the next one only judges, and the `engaged` key
(`:724, 734`) then stops it making its own offer of the same kind, so at 2 players seat 2 holds a veto on every deal
(and bots accept trades almost always). With diplomacy off the seats even out: **48.5 / 51.5** on 1,000 Rootholm
games (`p6-seat-rootholm-nodiplomacy.log`, against 40.5 / 59.5 with it on, `-base.log`). A person never goes through
that loop (they answer offers themselves, `localGame.ts:838`), so it doesn't tilt a person's game against a bot; but
at a real table of several bots, the bots earlier in seat order always propose first to the later ones. And every
"by seat" number in the balance write-ups so far carries it.

**Fix.** A balance session on the 2-player layouts of every official map, the way 20b and 34b did it (move the most
uneven spot, keep a move when the gap shrinks, prove on fresh games, pin when 5 points fairer). And the bots' negotiation: who proposes first rotates
with the game's seeded dice each turn, so no seat always leads (this moves the standard-fog digest at 4 players: the
session re-pins the three numbers and says why). QA-2d; Nate's call when (decision 3).

## Medium

### QA2-04 · Colour-blind players can't tell some Houses apart on the map
**Type:** accessibility · **Confirmed:** two simulations (Machado 2009 and Viénot 1999), `qa/round-2/house-colours.mjs`.

Each House's land colour (`apps/web/src/map/houses.ts:51-74`, `land`) through a simulation of colour blindness, every
pair measured with CIEDE2000 (under 10 is hard to tell apart side by side, under 6 looks the same at a glance):
- **Deuteranopia** (the most common, about 5% of men): **Azure and Purpure 2.6** (3.4 by the second method), Gules and
  Olive 3.7, Or and Chartreuse 3.7, Teal and Cendrée 4.2; 14 pairs under 10, 3 of them among the first ten Houses.
- **Protanopia:** **Gules and Brunâtre 3.7** (3.0), Teal and Cendrée 4.4, Sinople and Brunâtre 4.5; 12 pairs under 10.
- **Tritanopia:** Tenné and Carnation 5.5; 5 pairs under 10.
The Houses' patterns, there "so colourblind players can tell them apart" (`houses.ts:46`), do show at the middle zoom
and nearer: each owned territory's pill carries the patterned shield and banner (`render/pixi/markers.ts:269-296`),
and so do the replay's flags. *(Corrected by the second check: the first draft said the patterns were only on
shields.)* What has no pattern is the land itself and the far zoom's plain pill (`markers.ts:271-272`), which is how a
big map is read at a glance, and Azure's own pattern is "plain". The bots take Houses in order, so Azure (1) and
Purpure (5) meet at any table of five or more. **Nearby, from the second check:** session 34's test that every pair of
Houses is at least 17 apart (`apps/web/test/big-tables.test.ts:130-138`, and `houses.ts:47` says so) measures `color`,
but the map paints `land` (`render/pixi/info.ts:223`): by land colour, normal sight's closest pair is Murrey and
Sanguine at 14.9.

**Fix.** Either draw each House's pattern faintly on its land, or a "colour-blind friendly" setting that swaps the land colours for a set chosen to stay apart under all three simulations; and session 34's test
measuring `land` too, with the simulated distances for the first ten Houses. Nate's call (decision 4).

### QA2-05 · Thirteen numbers in the rules reference are out of date
**Type:** docs · **Confirmed:** `qa/round-2/docs-vs-code.ts` checks 277 claims against the rules and the code
(263 match), each mismatch read by hand.

`docs/rules-reference.md`: line 47 Music 25% (the default is 50%, `apps/web/src/sound/settings.ts:22`); 158 and 160
"Culture 2 … +1 gold" (+2: a gold a level, `map/card.ts:68`); 168 province bonus "2 to 3" (2 to 4 on every map but
Shattered Isles); 319 the Turtle Steward's "up to 3 levels of culture a turn" (2, `personalities.json:375`); 320
Greatmarch crowded "with 8 to 10" (from 7, `engine/src/leaders.ts:128`); 618 Krakenmere "up to 13" (14), random 400
"up to 16" and 300 "up to 12" (both 20); 256 the 300's and 400's seats "to 10" (20) and "no spot more than 4 times as
exposed" (6 above 12 seats); 17 head starts "2, 4 or 6" (big tables also give 1, 3 and 5); 31 "longer timers, up to a
week, come with online games" (online offers at most 24 hours, `logic/timer.ts:13`); 183 "luck from 0% to 100%" (the
lobby offers 0 to 50%); and, from the second check, line 11's "fewer than 1 in 100 games" reach turn 60, which line
618 itself contradicts ("half the games reach turn 60" at 20 seats on Rootholm; round 2 measured a median of 62 turns
there). All look like the doc falling behind the code, not code bugs. **Fix:** the words, in QA-2c,
and `docs-vs-code.ts` moved into the main suite so the doc can't drift again.

### QA2-06 · Game rules no test checks, and changes to the code no test notices
**Type:** test gaps · **Confirmed:** two ways: coverage (the engine's tests and the fuzzer together) and mutation testing.

- **Rules no test reaches:** 337 branch arms of the engine are reached neither by its 37 test files nor by 150 fuzzed
  games (`out/uncovered-union.txt`). Most are text or defaults; the game rules among them are listed under Part 1
  below (a wall lost when its land stops qualifying, an offer's checks, where a retreat goes, a House knocked out, the
  end ranking's tie-breaks, a Steward over the limit, the Mixed Spoils set).
- **Mutation testing** (Stryker on `combat.ts`, `economy.ts`, `walls.ts`; 490 changes to the code, each run against
  the engine's tests): **80.4%** caught, **80 not noticed** by any test, 16 in code no test runs
  (`out/stryker/mutation.json`, the list in `out/stryker-survivors.txt`). The ones that matter:
  - **The score that decides a capped game** (`economy.ts:128-142`, `scoreFor`, also Conquest mode and, after QA-2a,
    a game ended by agreement): no test checks it. Counting `provinces / 3` instead of `* 3`, or counting land
    backwards, passes every test.
  - **The odds the page shows before an attack** (`combat.ts:95-126`, `expectBattle`, which the "only if likely"
    condition and the presets also use): the defending Leader's bonus in the forecast (`:95`), and both edges of
    "likely" and "impossible" (`:124-125`) can change unnoticed.
  - **Walls:** how lent troops are rounded and ordered (`walls.ts:98-126`) and whether a wall counts only when it's
    still earned (`:32-36`).
  - Harmless ones: `b.attackers / rules.troops.attack` (`combat.ts:96`) and the like survive because the rule is 1;
    rounding against the dice at the exact edge (`:142`); optional chaining on values that always exist.

**Fix.** QA-2c: a test for each rule and each surviving mutant that isn't harmless, and Stryker again for the score.


## Low

### QA2-07 · A phone on its side: the lobby's two buttons on top of each other
**Type:** layout · **Confirmed:** E6 in round 1's script, twice (QA-1b's run and this one).

At 915x412, "Load a saved game" and "Start a new game" overlap in the lobby (`browser-e2e.mjs` E6: "buttons on top of
each other"). The game screen on its side is fine. **Fix:** the lobby's action row wraps (or stacks) below about 500 px
of height; E6 passes. QA-2c.

### QA2-08 · The Windows user name is still in tracked docs
**Type:** privacy (small) · **Confirmed:** a search of the tracked files.

`C:\Users\<name>\Claude\Projects\Strategy Game` (Nate's Windows user name, part of his surname) is in **69 tracked
files** *(corrected by the second check; the first draft said a dozen)*: `README.md:19, 24`, `PROGRESS.md:12`,
`docs/maps/wyrmland-sim-s11.txt:2`, 11 files in `docs/sims/`, and the session prompts 01 and 06 to 36, the
orchestrator prompts 01 to 13 and the art prompts. QA-1c's list (email, account id,
team domain, workers.dev name) didn't include it. The account id (`apps/web/wrangler.jsonc:8`) and the Access team
domain (`:41`, with the surname) stay there on purpose (Wrangler needs the first; the second goes with session 36). **Fix:** "the project folder" in the docs; Nate's call whether it
matters (decision 5).

### QA2-09 · An alarm that fails before the game is loaded is never set again
**Type:** robustness · **Not confirmed** (read in the code only; no way found to make the load fail from outside).

`RoomCore.alarm()` (`apps/web/src/host/roomCore.ts:1069-1081`) catches everything and sets the next alarm a minute
later, but only `if (this.game && !this.game.over)`. If `ensureLoaded()` itself throws (storage it can't read, a random
map's data missing), `this.game` is null, no alarm is set, and the table waits forever with nobody told. Today nothing
known makes the load fail from outside; the second check adds the ways it could happen without an attacker: a
deploy that drops a map version a stored game needs, or a save `readSave` rejects. One of the same kind, also not
confirmed: `GameRoom.room()` (`apps/web/server/gameRoom.ts:73`) keeps the promise of loading the room's code with
`??=`, so if that load fails once, every later request and alarm of that room instance fails the same way until it's
evicted, and `alarm()` there (`:229-234`) sits outside the core's catch. **Fix:** set the retry alarm whenever the room
has a stored game, loaded or not, and log the reason; forget `made` when the load fails; a room test with a store whose
`get("game")` throws once.

### QA2-10 · Watching a finished game's turn again still replays from turn 1 (QA1-21)
Still as planned for "replays by link": 393 ms for a late turn of a 45-turn game in-process (C5), and **4.4 s** for turn
58 of a 20-seat random 400 (S2). Only a finished game can be watched again (`roomCore.ts:1004`), so it can't slow a
live table; at launch, a cache of the last few states.

### QA2-11 · The turn's report can't be scrolled from the keyboard
**Type:** accessibility · **Confirmed:** axe at all four sizes (`p5-visual-pass.log`: `scrollable-region-focusable`,
serious, `.scroll`) and the code: the report's scrolling list (`apps/web/src/ui/TurnReport.tsx:67`, `<div
className="scroll">`) has no `tabIndex` and nothing focusable inside, so a keyboard player can't scroll a long report.
The same pattern is in `Cards.tsx:29` and `Chronicle.tsx:32` (not reached by the script). **Fix:** `tabIndex={0}`, a
`role="region"` and an `aria-label` ("Turn 3 report") on each; axe clean on the report. QA-2b.

---

## Part 1: test the tests

**The grammar fuzzer** (`qa/round-2/fuzz-orders.ts`): every order kind and field from `OrderBody`, with real ids this
seat can see, its own spies and deals, offers to real seats, and wrong values (prototype names, NaN, text for numbers,
chains 8 deep, unknown kinds), mixed into the Captains' own queues (one in ten of their orders mutated) on six maps
with every switch varied. 150 games, 5,366 turns, 264,547 orders, 44,436 refused at the door (17%): **no throw, no
non-number, no change to `Object.prototype`, every view and replay made, every fifth turn the same when played twice.**
The engine's branch coverage under the fuzzer rose 83.0% → 85.5% → 87.0% → 86.8% at 4, 15, 50 and 150 games (the
count reached kept growing slowly, 2,012 → 2,409 arms, the share flat): it has stopped rising.

**Branches no test reaches.** Against the engine's own tests (89.2% of branches; `cov-engine-tests`), the fuzzer reaches
56 more (24 of them in `clean.ts`'s checks: the tests try one bad value of each kind, the fuzzer every shape). **337
branch arms are reached by neither** (`qa/round-2/out/uncovered-union.txt`). Most are text (`explain.ts` 51,
`dealText.ts` 32, tested from the web app's side) or `?? []` defaults. The ones that are game rules nobody tests:
`walls.ts:148` (a wall lost when its territory stops qualifying); `diplomacy.ts`, 32 arms, among them an offer's
checks at 281 to 303 (a side already gone, a border truce on land that doesn't touch, a pact already in force, the
same land on both sides of a trade) and the tie-breaks at 450 to 480; `resolve.ts`, 31, among them where a retreat
goes (709 to 721), a House knocked out (737 to 752: its influence, its captor) and the end-of-game ranking's
tie-breaks (932 to 968); `spoils.ts`, 22 (the Mixed set's defaults); `fate.ts`, 28; `leaders.ts`, 18 (a Steward over
the limit released, report chains). QA-2c writes tests for the rule ones.

**Mutation testing:** QA2-06. Round 2 ran Stryker on three of the five planned files (`combat`, `economy`, `walls`: 58
minutes on 2 cores); `diplomacy.ts` and `clean.ts` (about 1,700 more changes, four hours here) go to round 3, and
`clean.ts` is the file the fuzzer exercises hardest.

## Part 2: do the two ways of running a game agree

- **Single player against the room** (`apps/web/test/qa/parity.qa.ts`): the same seed, settings, game id and orders
  through `LocalGame` and through `RoomCore` with one person: **the same state, turn for turn**, on Embervale (3
  Marshals, 7 turns until the person was knocked out), Wyrmland (4 Captains, blackout, the person attacking, 11 turns)
  and Rootholm (9 mixed bots, no fog, 16 turns). One thing to know: the Captains roll their dice on the game's id
  (`bots/src/captain.ts:72`), so the same seed under two ids is two different games, by design.
- **Docs against code:** QA2-05.
- **Saves across versions:** not run this round (time); round 3.

## Part 3: a table of people under stress

On `wrangler dev` (`qa/round-2/table-day.mjs`, two accounts and a bot) and in-process (`table-stress.qa.ts`):
- **Two tabs on one account:** by design the second replaces the first, which is closed with "This game is open
  somewhere else" (`gameRoom.ts:179`, code 4000); the second tab locks in and the turn resolves once. Pass.
- **A dropped connection:** Kit's socket closed with a queue saved; on reconnect his hello has turn 2 and the queue.
  Pass.
- **A pause vote with a "no":** both answered, the vote failed ("no", from Kit), the clock went on. Pass.
- **A deal accepted a second before the clock:** the truce started (Kit sees deal d1, turns 1 to 3) and the turn
  resolved once on the clock. Pass. **A person away for the whole turn:** his Leaders ran his House
  (`ranByLeaders: ["p2"]`). Pass.
- **The deadline race** (in-process, a fake clock): Kit's lock-in 50 ms before, at (both ways round) and 50 ms after
  the deadline, 60 turns: **every turn resolved exactly once**; a late lock-in is answered with the new turn and never
  carried into it.
- **A restart while paused** (`pause-restart.mjs`, the two halves around a restart made by hand): Nate's page opens the
  game on the same turn, still paused with the same end time and the pause counted (left 3, then 2). Pass. And round 1's
  `room-restart.mjs` around a clean restart: turn 3 kept, Kit's gold 29 then 38, no error. Pass. *(A harness note: the
  first tries left two `wrangler dev` servers on one local storage, because `pkill -f "wrangler dev"` doesn't match the
  process, whose command line reads `wrangler.js dev`; the scripts now stop it properly. The passes above are from
  clean restarts.)*
- **An alarm that throws:** not planted on workerd this round (round 3); read in the code: QA2-09.
- **The cost of a big table** (in-process, S2; measured while other jobs shared the 2 cores, so the times are high): one
  person and 19 Marshals on a random 400 under blackout, to turn 60 (where the cap ended it): the table made in 24.1 s
  (orchestrator-13's figure was 19.4 s against the 30 s a request may use: worth a quiet re-measure in round 3), a turn
  from lock-in to the next 390 ms median and 934 ms at worst, the biggest message to the person 188 KB, the stored
  game **4.9 MB** at turn 60 (split into pieces under the storage's 2 MB a value by `gameRoom.ts:22`, so it fits;
  with no cap it keeps growing about 80 KB a turn), and "watch turn 58 again" **4.4 s** (QA2-10).

## Part 4: how it feels on a slow phone

Headless Chrome on the phone profile with the CPU slowed 4x and "Slow 4G" (150 ms, 1.6 Mbit/s down)
(`qa/round-2/slow-phone.mjs`, `out/p4-slow-phone.log`). **Read the drawing numbers with care:** this workspace has no
GPU, so the map is drawn in software (SwiftShader); a real phone's GPU draws far faster, and these say little about it.
- **First visit, empty profile:** first paint 1.7 s, Start ready 2.8 s, 0.25 MB before Start. 30 s later the offline
  cache holds 334 files, 11.9 MB (QA2-01, call 3). **Second visit:** Start ready 2.2 s, 118 of 120 requests answered
  from the cache, nothing over the wire. Good.
- **Map drawn after Start:** Embervale 52.7 s, a random 400 248 s (software drawing, 4x slowed; on a laptop-class
  core unthrottled Embervale took 15.9 s in E1). Not a finding on its own: round 3 measures on a real GPU.
- **The replay:** 0.6 to 0.7 frames a second, with 8 to 13 long tasks over 200 ms a replay (up to 4 s). Software
  drawing again; but the long tasks are the page's own work, and worth a profile on a real phone (round 3).
- **Memory:** QA2-02 (F4's own 40-turn run ended at turn 8 when the autoplayer was knocked out: 108 MB at turn 6).

## Part 5: what a person sees

- **Visual pass** (`visual-pass.mjs`; contact sheets in `out/shots/sheet-*.jpg`, read in full): the lobby, the guide's
  first step, planning with a territory chosen, chat, the replay and the turn's report at 412, 360, 320 and 1440, in a
  real game. No page errors, nothing past the screen's edge, no sideways scroll. Seen: at 320x568 the lobby's sticky
  Start button sits over the Opponents row until you scroll (by design, a sticky button); on the report at 412 a bot's
  chat bubble ("Queen Isolde: I took Sunshire.") covers two lines of the report until it fades (cosmetic). Settings and
  a deal offer weren't reached by the script (their buttons are icons); round 1's E5 covers Settings. The rest of the
  screens (council, game over, each tutorial, the table screen) go to round 3.
- **axe on each screen:** clean everywhere but the turn's report, at all four sizes: `scrollable-region-focusable`
  (serious): QA2-11.
- **Colour blindness:** QA2-04.
- **Voice:** the voice test doesn't read the Worker (`apps/web/server`); a QA test does now (`voice-server.qa.ts`): 34
  sentences, none breaks a hard rule. A spelling check (cspell, British and American English) of the 3,916 strings the
  voice test reaches found nothing but names, CSS class names and one slang line on purpose ("The math isn't mathing").
- **The territory panel with odd data:** not run (QA1-01's `__proto__` building can't get in any more: the door drops
  it; a save file is the only way left, and it only harms the person who edits their own save). Round 3.

## Part 6: balance follow-ups

- **Two players:** QA2-03.
- **Game length with no cap** (QA1-03; the cap set to 300 so it never bites; `p6-cap-*.log`): Krakenmere, 2 Captains,
100 games: 53.3 turns on average, median 47, longest 126. Rootholm, 10 Marshals, 30 games: 53.3, median 51, longest 92.
Rootholm, 20 Marshals under blackout, 30 games: **67.8, median 62, longest 124**, so about half of the 20-seat games
would have been stopped by the 60-turn cap. Every game ended with one House left: no table stalled. At 5 minutes a
turn, a 20-seat game runs about 5.5 hours on average and up to 10. (QA-2a measures the same with its own setting.)

## Part 7: security, once sign-in exists

Session 36 (sign-in) hasn't landed, so every item moves to round 3's plan unchanged. The security headers were checked
under `wrangler dev` (Part 0), not on the preview (this workspace can't reach it).

## What passed (so the next round doesn't redo it)
- Every round-1 fix above, two ways each; standard fog unchanged three ways.
- The fuzzer: 264,547 orders, nothing broke. The parity of single player and the room. The deadline race.
- A table day on workerd: two tabs, a dropped socket, a pause voted down, a last-second deal, a person away.
- Accessibility: E5 and axe clean on the lobby, the game and Settings; the keyboard reaches the map; axe clean on
  the lobby, the guide, planning, chat and the replay at four sizes.
- The Worker's words follow the voice guide; no spelling mistakes.

## A note on this round's own pushes
CI's `pnpm typecheck` reads `apps/web/test/qa/`, and two loose types in this round's new QA tests turned GitHub's
check red from the round's first push (`9b1ccc6`) until `964dbe0` fixed them. Nothing in the game was affected; round
3's prompt now says to typecheck before pushing QA tests.

## Product gaps
Round 1's G1 (sign-in, purchase, front page), G2 (delete my account, download my data), G4 (admin view), G6 (saves on
the device only) and G8 (no support line) are unchanged and still go where round 1 put them. G7 (the cap told to
players) goes with QA2-01. New:

| # | Gap | Where it should go |
| --- | --- | --- |
| G9 | **Nobody knows when a cloud session stops early.** QA-1a and QA-1c both hit their usage limit; 1a's rerun finished, 1c's parts 2 and 3 were simply not done and nothing said so | every cloud prompt: the PROGRESS line first, then the work; the round's notification says which parts finished |
| G10 | **No colour-blind setting** (QA2-04) | with QA2-04 (Nate's decision 4), then a polish session |
