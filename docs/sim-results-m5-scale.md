# Sim results, M5: bigger tables (session 34, Oct 19 to 20)

*All-Marshal tables (personalities dealt from each game's seed), fog on, the Fallen, Spoils, Fate, diplomacy and spies on, 100 games a run, seed `s34`, 19 processes on Nate's laptop. Two scripts: `pnpm sim --games 100 --players N --map M --bots marshal --seed s34` (by seat, the runaway rule, the Fallen, diplomacy, CPU) and `npx tsx apps/sim/scripts/s30-sims.ts M:N 100 --seed s34` (by spot, CPU per turn as the room would see it). Raw output: `docs/sims/s34-*.txt`.*

## What a big table is

- **Rootholm seats up to 20, Krakenmere up to 13.** The layouts for 11 and up are made from each map's own capital spots (32 and 28), so the map itself (its land, its castles, its file) doesn't change, and the map lab's fingerprint of every official map is the same. They live beside the map files (`packages/content/data/maps/big-tables.json`, made by `packages/mapgen/scripts/big-layouts.ts`) and every game joins them on load.
- **How they were chosen:** the map maker's capitals search (60 starts), then, because its paper check (every capital about as far from its nearest rival) can't hold for 12 or more capitals among a fixed set of spots, the layout whose exposure is most even (the random maps' own measure), never two capitals side by side. Each gets random map version 5's head start (troops graded by exposure, a market and a level of culture on the more exposed half) and its harder spots for the seat rule.

| Map, players | Exposure, most / least exposed (the band is 4.0) | Nearest rival (borders) |
|---|---|---|
| Rootholm 11 to 20 | 1.33, 1.52, 1.43, 1.69, 1.69, 2.00, 2.14, 2.57, 2.69, 3.86 | 2 to 6 |
| Krakenmere 11, 12, 13 | 2.06, 2.16, 2.73 | 3 to 7 |
| Krakenmere 14 | 5.71 (outside) | |
| Krakenmere 16 | 29.3 (a spot with almost no room) | |
| Krakenmere 18 to 20 | two capitals side by side | 1 |

So **Krakenmere stops at 13**. Seating it at 14 to 20 would need capitals off its 28 castle spots (a map change, Nate's call).

## Turns, CPU and the table (by seat)

"By seat" is the seat's number: seats are dealt to spots at random, so it's mostly noise (one standard error is about 2.2 points at 20 seats, 2.8 at 12).

| Table | Classic: avg turns, within 40, reached turn 60 | Conquest | By seat, fair, furthest | CPU per turn, avg / worst (one process) |
|---|---|---|---|---|
| Rootholm 12 | 47.4, 36%, 29% | | 8.3%, 15.0 (6.7 over) | 64 ms / 1.06 s |
| Rootholm 20 | 53.3 (median 60), 14%, 50% | 20 turns, 100% at its limit | 5.0%, 10.0 (2.0× fair); Conquest 9.0 | 73 ms / 0.43 s (Conquest 99 ms / 0.73 s) |
| Krakenmere 12 | 49.1, 23%, 31% | | 8.3%, 12.0 | 61 ms / 0.87 s |
| Krakenmere 13 | 48.9, 26%, 28% | 20 turns | 7.7%, 12.0 (1.6×) | 49 ms / 0.59 s |

**A 20-seat Classic on Rootholm runs 53 turns on average and half the games reach the engine's hard stop at turn 60** (it can't run past 60 on average: the cap ends it). Conquest is suggested from 8 players already and ends at its 20 turns. By the s30-sims CPU line (each game's turns, resolve plus all 20 bots' planning, one process): **Rootholm 20, 299 ms a turn on average, 1.65 s at the worst turn** (12 players 189 ms / 1.36 s; Krakenmere 13 230 ms / 1.13 s). The bar is the worst turn under 5 s; the room allows 30 s.

## By spot: the official 200s' layouts are uneven, the old ones too

On an official map the layout is the same every game, so "by exposure" is by spot: each spot's share of wins over 100 games.

| Table | Fair | The spots' shares (safest first by exposure) | Furthest |
|---|---|---|---|
| Rootholm 20 | 5.0% | 8 / 9 / 0 / 15 / 3 / 4 / 11 / 6 / 2 / 0 / 1 / 16 / 0 / 0 / 8 / 3 / 6 / 1 / 6 / 1 | 16% (3.2×) |
| Rootholm 20, no head start | 5.0% | 4 / 12 / 0 / 17 / 1 / 7 / 4 / 11 / 5 / 2 / 0 / 15 / 0 / 3 / 5 / 1 / 7 / 0 / 6 / 0 | 17% |
| Rootholm 12 | 8.3% | 3 / 2 / 2 / 2 / 19 / 9 / 3 / 29 / 1 / 27 / 2 / 1 | 29% (3.5×) |
| Krakenmere 12 | 8.3% | 4 / 3 / 1 / 0 / 29 / 6 / 1 / 2 / 9 / 41 / 1 / 3 | 41% (4.9×) |
| Krakenmere 12, no head start | 8.3% | 9 / 3 / 0 / 0 / 19 / 22 / 0 / 1 / 8 / 34 / 1 / 3 | 34% |
| Krakenmere 13 | 7.7% | 15 / 2 / 2 / 0 / 0 / 26 / 2 / 2 / 5 / 26 / 6 / 14 / 0 | 26% (3.4×) |
| *Rootholm 10 (its own, shipped since session 23)* | 10% | 28 / 23 / 10 / 7 / 15 / 0 / 7 / 0 / 6 / 4 | 28% (2.8×) |
| *Krakenmere 10 (its own)* | 10% | 50 / 4 / 8 / 6 / 23 / 6 / 2 / 1 / 0 / 0 | 50% (5×) |

**Reading:** a few spots on each of these maps win three to five times their share among equal Marshals, and it's the land around them (with or without the head start the same spots lead). The maps' own 10-seat layouts are as uneven, so this is older than the big tables. The seat rule deals harder spots to bots first, and people are dealt the rest at random. The fix is a layout chosen with the simulator, spot by spot (as session 20b did for the smaller maps), for the 200s at 8 to 20: a balance session of its own.

## The runaway rule, the Fallen, deals

| Table | Leader at halfway wins | Comebacks (winner not the leader after turn 10) | Joint wars on the leader a game | The Fallen's world events a game (and in % of games) | Deals a game |
|---|---|---|---|---|---|
| Rootholm 20 Classic | 29% | 82% | 20.7 | 32.8 (100%) | 146.5 |
| Rootholm 20 Conquest | 15% | 85% | 7.7 | 7.7 (100%) | 94.3 |
| Rootholm 12 | 43% | 76% | 13.9 | 28.9 | 70.4 |
| Krakenmere 13 | 44% | 78% | 16.7 | 28.5 | 87.3 |

The bots gang up on the leader more at bigger tables (21 joint wars a game at 20), and the leader at halfway wins less often (29% at 20, 43% at 12). The Merchant wins 35% of 20-seat Classic games (fair 16.7% a personality): the long game favours the gold-minded; in Conquest it's 23%.

## Random maps of 300 and 400 at big tables (random map version 6)

**How many seats.** A random map carries a capital layout for every table size it seats, and every one must pass, so each extra seat is one more way for a seed to fail. Seeds that make a fair map, of 50 (ten of each shape; `pnpm --filter @conquerra/mapgen exec tsx scripts/try-random.ts 10 300,400 all --seats N`, and `--paper 10` for the rule below):

| Seats | 300, paper check at every count | 300, paper check to 10 | 400, paper check at every count | 400, paper check to 10 |
|---|---|---|---|---|
| 10 (version 5) | 42 | | 42 | |
| 12 | 30 | 37 | 33 | 39 |
| 16 | 5 | 24 | 2 | 35 |
| 20 | | 9 | | 25 |

- **The paper check can't hold above 10** (every capital about as far from its nearest rival, gold within 30%): at 16 seats only 2 to 5 seeds in 50 passed. So **version 6 judges a layout for 11 and up by the exposure band alone** (4.0, as every random map), the same rule the official 200s' big layouts use; 10 and under are made exactly as version 5's (the same search and checks).
- **At 20 seats more than three in ten seeds fail** (the 300 passes 9 of 50, the 400 25 of 50, mostly "too unevenly exposed"). So version 6 seats **the 400 up to 16 (35 of 50 pass) and the 300 up to 12 (37 of 50)**. **Archipelagos stay at 10** at both sizes: at 16 seats none of ten passed, and a map carries every layout it seats, so it would fail a 10-player game too. Without the archipelagos, 35 of 40 pass at 400 and 33 of 40 at 300. The proposal for 20 seats on a 400 (Nate's call): a looser band for 13 and up (5.5, session 30's first band), measured the same way.
- **Making the map:** the extra layouts cost time on every 400, even for a 10-player game, so the search above 10 seats takes 6 starts instead of 60 (`BIG_STARTS`; the exposure band, not the paper check, decides those). One try (the one that passed, as the room and the pages are told it), this laptop: **400 at version 6 5.7 s (version 5 4.9 s), 300 3.8 s (3.6 s)**. With 60 starts it was 18.8 s. A phone is 3 to 5 times slower.

**The sims** (one game a map, the seeds as the 33b runs, archipelagos and failed seeds not played):

| Table | Played | Turns: avg, within 40, reached 60 | By seat, fair, furthest | By exposure (safest first) | Furthest | CPU per turn, avg / worst turn |
|---|---|---|---|---|---|---|
| 400, 16 players | 33 | 50.3, 18%, 30% | 6.3%, 15.2 | 12.1 / 6.1 / 15.2 / 15.2 / 3.0 / 6.1 / 9.1 / 9.1 / 9.1 / 0 / 3.0 / 0 / 3.0 / 3.0 / 0 / 6.1 | 15.2 (8.9 over, 2.4×) | 453 ms / **4.42 s** |
| 400, 12 players | 33 | 49.4, 27%, 36% | 8.3%, 18.2 | 15.2 / 15.2 / 9.1 / 15.2 / 3.0 / 3.0 / 9.1 / 18.2 / 6.1 / 3.0 / 3.0 / 0 | 18.2 (9.9 over) | 313 ms / 2.04 s |
| 300, 12 players | 34 | 47.1, 35%, 26% | 8.3%, 14.7 | 11.8 / 14.7 / 8.8 / 5.9 / 17.6 / 8.8 / 2.9 / 11.8 / 5.9 / 8.8 / 2.9 / 0 | 17.6 (9.3 over) | 254 ms / 1.11 s |

With 33 or 34 games a spot's share has a standard error of about 4.5 points, so these are wide; the head start by rank runs 0 / 1.7 / 2.6 ... 6.0 troops at 12. **The worst turn with 16 Marshals on a 400 was 4.42 s of CPU in one process**, under the 5 s bar and far under the room's 30 s, but the closest of any table; it's why 20 on a 400 waits for its own numbers.

## Live (wrangler dev, `node apps/web/scripts/big-table-harness.mjs 3 rootholm 20 10`)

Ten accounts at a 20-seat Rootholm table (Conquest): the table made in 74 ms, nine friends sat from the link, an eleventh was told "Ten people are already sitting here. The other seats go to bots.", everyone wrote a line in the table chat and every page read the other nine, Start pushed each page its own seat (18 ms), every page counted down to the same deadline, and the game was in all ten lists. Three turns, nine locking in early and the last a moment later (each page saw the nine ticks before it): **40, 49 and 77 ms from the last lock-in to all ten updates**, the room's own log 34, 41 and 66 ms for the turn's resolution and the next turn's planning; 137 to 151 KB a turn to the ten pages; a page's "where are we" 32 KB.

**The orchestrator's re-run (Oct 20, seed `o12t`, 20 Marshals on Rootholm, 30 games, 2 cores):** 53.6 turns on average (the median at the 60-turn cap, 7% within 40), the halfway leader wins 37%, comebacks 90%, CPU per turn 54 ms on average and 225 ms at worst (the session's 299 ms and 1.65 s on a laptop running 19 workers): the 5 s bar holds with room. **Nate's calls (Oct 20):** 20 seats on the random 400s and Krakenmere as far as its spots allow, with a looser band above 12 seats and the seat rule unsaid in the game; the 200s' layouts chosen with the simulator; both in session 34b.

## Session 34b: the 200s' layouts (Oct 20)

*Nate's call (Oct 20): the official 200s' capital layouts chosen with the simulator at 8 to 20 seats, as session 20b did for the smaller maps, and session 23's start bonus on them. Script: `npx tsx apps/sim/scripts/s34b-layouts.ts rootholm:8,...,krakenmere:13 --games 300 --budget 12` (all nine tables at once on one shared set of 19 workers, `apps/sim/src/pool.ts`), then `s34b-confirm.ts` (a second proof) and `s34b-pin.ts` (writes the pins). Raw: `docs/sims/s34b-layouts-<map><n>.txt`, `s34b-confirm.txt`.*

**How, per table:** all-Marshal tables, personalities dealt, fog and diplomacy on, **no head start at all** while searching (the spots themselves). (1) Each spot's share of wins on the current layout (its own at 8 and 10, session 34's above), 300 games, seed s34bF, the same games for every layout. (2) Session 20b's search: move the most uneven spots, one at a time and then two, to other castle spots that keep the paper check (10 and under), the exposure band (no looser than the start's) and no two capitals side by side; keep a move that narrows the gap between the best and the worst spot; 12 layouts at most. (3) **Fresh games** (s34bC, 300): the current layout and the best, bare; the best is pinned only if at least **5 points fairer** there. (4) **The start bonus, session 23's way**, on the layout that ships: every spot under half of fair gets +2, +4, +6 (the same fresh games), each keeps the smallest that brings it to half of fair without passing fair (else +6). (5) **The proof** on fresh games again (s34bP, 300): today's layout with today's head start against the new layout with its bonus; and (6) **a second proof** (s34bQ, 600) for every table the pin would change. A new layout ships where the proofs don't say it's worse; a kept layout changes its bonus only where the proofs (averaged) say at least 5 points fairer.

**The spread on fresh games** (the best spot's share of wins minus the worst's; "today" is each table as it shipped before this session, with its head start):

| Table (fair) | The search: start, best (s34bF) | Check, bare (s34bC) | Layout | Proof: today, new (s34bP, 300) | Second proof (s34bQ, 600) | Shipped |
|---|---|---|---|---|---|---|
| Rootholm 8 (12.5%) | 31.3, 24.3 | 28.7, 24.3 | kept (4.4 points) | 27.7, 27.7 | | **as before** |
| Rootholm 10 (10%) | 23.7, 21.7 | 27.3, 22.0 | **new** (5.3) | 24.3, 24.0 | 24.7, 21.8 | **new spots and bonus** |
| Rootholm 12 (8.3%) | 29.7, 26.3 | 27.7, 31.0 | kept | 32.3, 32.0 | | **as before** |
| Rootholm 16 (6.3%) | 33.7, 24.0 | 26.3, 19.0 | **new** (7.3) | 28.7, 17.7 | 24.8, 16.0 | **new spots and bonus** |
| Rootholm 20 (5%) | 12.0 (no move inside the band was fairer; 5 measured) | 15.7 | kept | 20.0, 14.7 | 15.2, 15.0 | **as before** (the bonus's gain didn't hold) |
| Krakenmere 8 (12.5%) | 54.0, 42.7 | 48.7, 52.3 | kept | 53.0, 53.0 | | **as before** |
| Krakenmere 10 (10%) | 50.0, 44.3 | 52.3, 47.0 | **new** (5.3) | 51.3, 48.0 | 49.8, 44.8 | **new spots and bonus** |
| Krakenmere 12 (8.3%) | 31.0, 29.7 | 27.3, 27.3 | kept | 40.0, 29.3 | 41.5, 28.7 | **its spots, session 23's bonus** |
| Krakenmere 13 (7.7%) | 25.0, 23.7 | 26.0, 32.3 | kept | 22.7, 26.3 | | **as before** |

(One standard error on a spot's share is about 1.9 points at 300 games and 12.5% fair, 1.3 at 5%; the spread, the best of many spots minus the worst, carries more. That's why a layout needs 5 points on fresh games, and why the changes got a second proof.)

**By spot, the four tables that changed** (the proof's fresh games, s34bP, in %; the start bonus in brackets):

| Table | Today (its layout and head start) | New (version 2) |
|---|---|---|
| Rootholm 10 | Wolfhold 24.0, Emberwick 7.3, Hallowmarch (+6) 1.3, Mistmark 9.7, Nettlehold (+6) 3.0, Kingshelm 10.7, Silverfield (+6) 0.7, Deepton 25.0, Kingsmarch 11.7, Fenbury 6.7 | Yewcrest 24.0, Glenleigh (+2) 3.7, Hallowmarch (+6) 2.3, Mistmark 16.3, Nettlehold (+6) 2.0, Frosthaven 11.7, Silverfield (+6) 0.3, Deepton 24.3, Kingsmarch 11.3, Fenbury 4.0 |
| Rootholm 16 | Wolfhold (+1) 1.3, Emberwick (+6) 9.7, Greyfield (+6) 1.7, Mistwell (+2) 10.7, Yewmouth (+1) 1.3, Mistmark (+1) 0.7, Frosthaven (+1) 3.3, Nettlehold (+1) 1.3, Coldreach (+6) 7.7, Kingshelm (+6) 9.0, Brighthaven (+6) 0.0, Roseton (+3) 1.7, Silverfield 3.0, Deepton (+2) 2.3, Brightfield (+4) 17.3, **Fenbury (+1) 28.7** | Wolfhold 1.3, Emberwick 6.0, Greyfield (+6) 1.3, Mistwell 14.3, Yewmouth (+2) 3.0, Mistmark (+6) 2.0, Frosthaven 3.3, Nettlehold 3.0, Coldreach 10.7, Kingshelm (+6) 6.3, Coldwick 4.3, Roseton (+6) 0.3, Silverfield (+6) 0.3, Deepton 16.0, Brightfield 9.7, Nettlehelm 18.0 |
| Krakenmere 10 | Dundale (+6) 1.7, Moonford (+6) 0.3, Willowfall 6.3, Rookstone (+6) 0.3, Oldfell (+2) 7.7, Stagwood (+6) 0.7, Glenby 3.3, **Rookton 51.7**, Coldwick 3.7, Emberfall 24.3 | Dundale (+6) 1.0, Moonford (+6) 0.3, Willowfall 8.7, Willowstead (+6) 0.0, Oldfell 7.3, Stagwood (+6) 1.7, Glenby 4.0, **Amberhaven 48.0**, Coldwick 5.3, Emberfall 23.7 |
| Krakenmere 12 | Winterhold 5.7, Moonford (+1) 3.0, Rookstone (+2) 1.0, Stagwood (+6) 0.0, Harrowhurst (+4) 6.7, Northshire (+4) 0.3, Goldrest (+6) 2.3, Glenby (+6) 3.3, Rushdale (+6) 6.7, Redstead (+4) 30.0, **Amberhaven (+6, a market and culture) 40.0**, Deepdale (+6) 1.0 | Winterhold 4.3, Moonford (+6) 4.3, Rookstone (+6) 0.7, Stagwood (+6) 0.7, Harrowhurst 17.7, Northshire (+6) 3.0, Goldrest (+6) 1.7, Glenby (+6) 6.3, Rushdale 4.3, Redstead 25.7, Amberhaven 30.0, Deepdale (+6) 1.3 |

**What it found:**
- **Rootholm 16 is the clear win** (the spread from about 26 to 17 points on two sets of fresh games): Fenbury, the spot that won 29%, is off the table; the best spot now wins 16 to 18%.
- **Krakenmere 12's head start was feeding its strongest spot.** Session 34 graded the big layouts' head start by the exposure check, and Amberhaven, which the check calls exposed, got +6 troops, a market and culture and won 40%. Session 23's bonus goes by the spots' measured wins instead: Amberhaven gets nothing and wins 30%; the spread from about 41 to 29.
- **Krakenmere 10 and Rootholm 10 gain a little** (4 and 2 points on average over the two proofs). On Krakenmere 10 the search swapped Rookton (52%) for a castle nearby, Amberhaven, which wins 48%: one corner of Krakenmere wins about half the 10-seat games whichever castle sits there. **The spots are what they are** (session 20b's finding): no layout from Krakenmere's 28 castles comes near the bars at 8 or 10.
- **Five tables stay as they were:** at Rootholm 8, 12 and 20 and Krakenmere 8 and 13 no layout the checks allow was 5 points fairer on fresh games, and the bonus sized on today's spots wasn't 5 points fairer than today's head start (Rootholm 20 looked 5 points fairer in the first proof and the same in the second).
- **The bars** (the best spot under 2 × fair, the worst above half of fair): **no table reaches them**, before or after. The best spot runs 2.3 to 4.8 times fair, the worst 0 to 0.7%. At 16 and 20 seats the worst-spot bar can't be read from 300 games anyway: with 16 or 20 spots at 5 or 6% each, even a perfectly fair table usually shows its weakest spot under half of fair by chance. A +6 start bonus rarely lifts a spot that wins 0 to 2% (session 23 found the same): the lever after this one is the maps' own castle spots (a map change, Nate's call).
- **The seat rule** deals the bonus spots to bots first, as before (version 2's layouts mark them by their bonus, as the 8 and 10 layouts always did).
- **Turns and CPU didn't move:** the proofs' tables ran 46.5 to 54.6 turns against today's 47.2 to 54.2 (Rootholm 16: 52.5 against 48.9, a fairer table running a little longer), CPU per turn 53 to 107 ms on average against 54 to 112 ms, the worst turn under 0.9 s (one process of 19).

**Where they live, and how a running game keeps its spots:** version 2 sits beside the map files in `packages/content/data/maps/layout-versions.json` (as `big-tables.json` does); `withBigTables` attaches it to the map as `layoutVersions`, and the engine's `layoutFor(map, players, version)` picks the layout. A new game's setup records `layouts: 2`; a setup with none (every game made before this session, and its history) is dealt from version 1's layouts and head start, so a game already running on the server keeps its spots across the deploy, and its turns replay exactly.

## Session 34b: 20 seats (Oct 20)

*Nate's call (Oct 20): the big tables to 20 seats, the random 400s (and 300s where the seeds allow) and Krakenmere as far as its castles allow, with a looser fairness band above 12 seats; the less fair spots still go to bots first, said nowhere in the game. Raw: `docs/sims/s34b-random*`.*

**The band, by the seeds** (`pnpm --filter @conquerra/mapgen exec tsx scripts/try-random.ts 10 300,400 all --seats N --band-above 12:B`; 50 seeds a size, ten of each shape, the paper check to 10 seats as in version 6; archipelagos stay at 10 seats whatever the band, so theirs is their own number):

| Seats | Band above 12 | 300 | 400 | (non-archipelago) |
|---|---|---|---|---|
| 16 | 4.0 (session 34) | 24 | 35 | |
| 16 | **5.5** | **40** | **41** | 32 of 40, 36 of 40 |
| 20 | 4.0 (session 34) | 9 | 25 | |
| 20 | **5.5** | 32 | **40** | 24 of 40, 35 of 40 |
| 20 | 6.0 | 35 | | 27 of 40 |

**Shipped, random map version 7:** the band **4.0 up to 12 seats and 5.5 above** (content: `bandAbove` in `data/random-maps.json`), **the 400 up to 20 seats** (40 of 50 seeds pass, the bar was seven in ten) and **the 300 up to 16** (40 of 50; at 20 it's 32 of 50 at 5.5 and 35 at 6.0, so 20 on a 300 waits for a looser band, Nate's call). The archipelagos stay at 10. The grade and the income head start are version 6's (troops by exposure up to 6, a market and culture on the more exposed half). Versions 2 to 6 build exactly their maps (their pins pass); version 7's 400 and 300 are pinned on one cheap seed each. **Building one try** (the room and the pages are told the try that passed): a 400 in 6.7 s at version 7 against 5.0 s at version 6 on this laptop, a 300 in 4.4 s against 3.4 s (the four or five more layouts).

**Krakenmere stays at 13.** Its most even layout at each count from its 28 castles (`packages/mapgen/scripts/krakenmere-max.ts`, 300 starts): 13 seats 2.73 times as exposed (most to least), **14 seats 5.71** (just outside 5.5), 15 seats 9.3, 16 seats 29 (a spot with 2 territories of room), 17 seats 52, and from 18 two capitals touch. So 5.5 stops it at 13; a band of 6.0 would let it seat 14 (and the 300 reach 20): a question for Nate, not shipped.

**The sims** (`npx tsx apps/sim/scripts/s30-sims.ts --random 400:all:50 20 --seed s34b --version 7`, one game a map, all Marshals; 34 maps played: the ten archipelagos seat 10 and six seeds didn't make a fair map):

| Table | Turns: avg, within 40, before the 60 cap | By exposure, safest first (fair 5.0%) | Furthest rank | The seat rule's harder spots | CPU per turn, avg / worst turn |
|---|---|---|---|---|---|
| 400, 20 players | 54.4, 9%, 44% | 5.9 / 8.8 / 5.9 / 0 / 0 / 8.8 / 11.8 / 5.9 / 5.9 / 8.8 / 2.9 / 5.9 / 11.8 / 2.9 / 0 / 0 / 2.9 / 5.9 / 2.9 / 2.9 | 11.8% (**2.4 × fair**) | 1.6 a map; won 5.0% (fair 8.0%) | 407 ms / **2.36 s** |
| 400, 20, blackout | 59.0, 0%, 18% | 8.8 / 8.8 / 11.8 / 8.8 / 14.7 / 0 / 5.9 / 5.9 / 0 / 2.9 / 5.9 / 5.9 / 2.9 / 0 / 0 / 0 / 5.9 / 5.9 / 0 / 5.9 | 14.7% (2.9 ×) | won 15.0% (fair 8.0%) | 358 ms / 1.40 s |
| 300, 16 players | 51.3, 21%, 56% | 11.8 / 5.9 / 5.9 / 8.8 / 14.7 / 14.7 / 0 / 8.8 / 5.9 / 8.8 / 0 / 2.9 / 2.9 / 2.9 / 5.9 / 0 (fair 6.3%) | 14.7% (2.3 ×) | 1.5 a map; won 10.5% (fair 9.5%) | 223 ms / 0.72 s |

With 34 games a rank's share carries about 3.7 points of noise (one win is 2.9 points), so these rows say little beyond "no rank runs away": the furthest rank is two to three times fair, as at 16 seats in session 34 (2.4 ×). **CPU: the worst turn with 20 Marshals on a 400 was 2.36 s in one process** (the machine running other sims beside it), under the 5 s bar and far under the room's 30 s; session 34's 16 seats had 4.42 s at the worst on a busier machine. **Under blackout** a seat had seen half the map by turn 38.7 on average (17% of seats ever did; at 400 territories and 20 seats most seats are out first), all of it by 55.1 (1%); four in five blackout games reach the 60-turn cap in Classic (Conquest, 20 turns, is suggested from 8 players).

**Nothing said about it in the game:** the lobby's seat count follows (a 400 now offers up to 19 bots, a 300 up to 15); the random-map card keeps its one line on the head start; the seat rule is unsaid.

**Live on the preview (`7919473`, Nate's Chrome, an online table so nothing of his was touched):** the lobby offers up to 19 bots on a random 400 and says "20 players, this map suits 10 to 10" (Conquest suggested); the seed `quiet-heron` (one island) built its picture in about 30 s in this tab (the browser extension's debugger slows the page about fourfold). "Make a game link": the table screen came up 22 s after the click, 20 seats in two columns (`docs/art/screens/s34b-random400-20-table.jpg`). **The room made the table in 19.4 s of CPU (21.1 s wall)** by `wrangler tail` ("table …: made on random:400-island-quiet-heron with 20 seats"), under the brief's 22 s flag and the room's 30 s (session 34's 16 seats at version 6: 17.8 s; one try of the map is 6.7 s against 5.0 on the desktop, which is about the difference). "Start now with bots": turn 1 up 7.1 s after the click (the room's start 53 ms of CPU), the map painted with twenty Houses in the panel and the capital's card saying "3 of them extra at the start: an exposed spot" (`s34b-random400-20-turn1.jpg`). The first turn (recruit 10, lock in): **the room resolved turn 1 and planned turn 2 for 20 seats in 174 ms of CPU** (239 ms wall; turn 2 then 324 ms, turn 3 320 ms); the page showed turn 2 after the replay (`s34b-random400-20-turn2.jpg`). Then Resign ("A Marshal since turn 2 (resigned)") and Leave; the Online list is empty and Nate's lobby is back on Rootholm with 7 bots, his saved game untouched. (The tab had been held on `b12d329` by the old offline cache through two deploys, "Update now" included; clearing the site's offline cache brought `7919473`. Nate's own Chrome may need the same: Settings has no button for it; a reload twice, or the "Update ready" button when it shows, usually does it.)

**The orchestrator's re-run of 34b (Oct 20, seed `o12u`, Krakenmere 10, layout version 2, 100 fresh games, all Marshals):** by spot (the safest first by exposure) 58 / 8 / 4 / 6 / 17 / 4 / 2 / 0 / 0 / 1 (fair 10%); the four weak spots (+6, dealt to bots first) 3% between them; 49.6 turns. The session's proofs read the best spot at 45 to 48% (300 and 600 games); within noise, the same picture: one spot decides Krakenmere 10 among equal Marshals, from its own castle spots. **Nate's calls (Oct 20, evening):** the strong spots (over twice their share by the simulator) are marked per layout and dealt to bots first like the weak ones, unsaid in the game; the band above 12 seats goes to 6.0 (a 300 to 20 seats, Krakenmere to 14). Both in session 35's Step 0.

## Session 35: Krakenmere 14 and the strong spots (Oct 25)

*Nate's calls (Oct 20): the band above 12 seats goes to 6.0 (Krakenmere to 14, a random 300 to 20: `sim-results-m5-random-maps.md`, version 8), and the strong spots (those the simulator says win more than twice their share) go to bots first, before the weak ones, said nowhere in the game. Raw: `docs/sims/s35-*`.*

**Krakenmere 14, found as 34b found its tables.** `krakenmere-max.ts 14 14 300`: the most even 14-seat layout from its 28 castles is 5.71 times as exposed (inside 6.0), nearest rival 3. From it, 34b's search (`s34b-layouts.ts krakenmere:14 --games 300 --budget 12 --band 6 --tag s35 --from 3`: the files and the games' seeds are tagged s35, the start layout read from layout version 3), 12 layouts in 32 minutes, all moves inside 6.0 and no two capitals side by side: **Amberhaven (t188), which won 21 to 22%, swapped for Amberhelm (t198)**. Fresh games, bare: spread 28.3 to 21.0 points (pinned). Session 23's start bonus on it: +2 on Dundale, +6 on seven spots that win under half of fair (six of them still under 2% with it: +6 rarely lifts a spot that wins nothing, as 34b found). **Proof** (s35P, 300): the most-even layout bare 29.7 points, the pin with its bonus 25.7; **second proof** (s35Q, 600): 31.0 against 27.7. Turns 49.3, CPU a turn 91 ms average, 0.33 s at worst. Krakenmere 14 is still far from the bars (the best spot, Ashmark, wins 27% of a fair 7.1%): like its other tables, the castles are what they are.

**The strong spots** (`npx tsx apps/sim/scripts/s35-strong.ts`): for each table 34b measured, the shares on fresh games of the layout as it ships (the proof's 300 games, with the second proof's 600 where there is one), and every spot above twice fair is marked `strong`:

| Table (fair) | Games | Strong spots (share of wins) |
|---|---|---|
| Rootholm 8 (12.5%) | 300 | Westerford 28.0, Nettlehelm 26.0 |
| Rootholm 10 (10%) | 900 | Yewcrest 22.5, Deepton 22.8 |
| Rootholm 12 (8.3%) | 300 | Yewhurst 23.3, Deepton 18.7, Brightfield 32.3 (it has +3 and a market and culture from the graded head start) |
| Rootholm 16 (6.3%) | 900 | Deepton 16.0, Nettlehelm 16.3 |
| Rootholm 20 (5%) | 900 | Brightfield 15.8 (it has +6), Fairfall 16.7, Nettlehelm 11.1 |
| Krakenmere 8 (12.5%) | 300 | Amberhaven 53.0 |
| Krakenmere 10 (10%) | 900 | Amberhaven 45.9, Emberfall 25.4 |
| Krakenmere 12 (8.3%) | 900 | Harrowhurst 21.4, Redstead 22.6, Amberhaven 29.5 |
| Krakenmere 13 (7.7%) | 300 | Oldfell 22.0, Redstead 23.0, Rookton 21.0 (it has +6) |
| Krakenmere 14 (7.1%) | 900 | Ashmark 27.2, Harrowhurst 19.2, Emberfall 18.0 |

**Shipped as layout version 3** beside the map files (`data/maps/layout-versions.json`): each of these ten tables' layouts as it ships now (the same spots and head start as version 2), with `strong` beside it, and Krakenmere's new 14. A game made before keeps version 2's deal (its setup says `layouts: 2`), so its history replays. The other tables of the two maps (Rootholm 9, 11, 13 to 15, 17 to 19; Krakenmere 9 and 11) weren't measured by 34b and carry no marks. No 4-player table anywhere changes, so standard fog's digest is the same.

**The seat rule** (`dealSeats`, the engine): after the seeded shuffle, a person on a strong spot swaps with the first bot not on one; then, as before, a person on a weak spot (a start bonus, or a random map's `harder`) swaps with the first bot on an unmarked spot. A spot both strong and weak counts as strong. With no bots, or no strong marks, the deal is exactly session 25's (a test). Every marked table keeps at least one unmarked spot, so one person with bots always gets an unmarked spot; with more people than unmarked spots, the strong spots still go to bots first. Nothing in the game says so.

**Found, for the orchestrator:** three strong spots carry a head start (Rootholm 12's Brightfield, +3 with a market and culture; Rootholm 20's Brightfield, +6; Krakenmere 13's Rookton, +6): the graded head start of session 34's big tables, which 34b kept where its own bonus wasn't 5 points fairer. With the rule they go to bots, so no person gets both; taking the head start off them is a balance call (34b found the same on Krakenmere 12 and fixed that one).

## How long games run with no turn limit (Dec 29, the loop's F1)

All Marshals, 20 seats, blackout fog, a cap of 200 (`s30-sims.ts ... --fog blackout --cap 200 --seed f1`).

| Table | Games | Average | Median | Shortest to longest | Past turn 60 | Past turn 100 | Never ended by 200 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rootholm | 20 | 70.8 | 67 | 40 to 152 | 12 | 2 | 0 |
| A random 400 (inland sea) | 9 | 75.1 | 68 | 55 to 130 | 7 | 1 | 0 |

- **None stalled:** every game ended with one House standing. Round 2's games with the cap at 300 said the same (Rootholm 20: 67.8 turns on average, the longest 124).
- **The random 400 is 9 games, not the 20 planned:** making a fair 400 for 20 seats takes minutes a map, and one seed in ten made none.
- **For tables with people:** these are bots only, and Nate's own games run much shorter. A 20-seat table can pass turn 100 now and then, which is what the vote to end on points is for.

## Three strong spots without their head start (Jan 1, the loop's P4; Nate's call of Dec 30)

All Marshals, standard fog, the same fresh seeds before (layout version 3) and after (version 4): `p4-sims.ts <table> <games> <3|4>`.
Share of wins, per cent. "Unevenness" is the sum of each spot's squared gap from a fair share (0 is perfectly even).

| Table (fair) | Games | The spot, before | After | Who wins more now | Unevenness, before and after |
| --- | --- | --- | --- | --- | --- |
| Rootholm 12 (8.3) | 250 | Brightfield 30 | 11 | Deepton 11 to 32 (Yewhurst 33 to 32) | 0.146, 0.149 |
| Rootholm 12 (8.3), another 100 seeds | 100 | Brightfield 32 | 12 | Deepton 13 to 30, Yewhurst 25 to 34 | 0.115, 0.148 |
| Rootholm 20 (5.0) | 100 | Brightfield 14 | 8 | Nettlehelm 9 to 12 | 0.044, 0.048 |
| Krakenmere 13 (7.7) | 100 | Rookton 18 | 5 | Glenby 1 to 10, Winterhold 0 to 8 | 0.140, 0.088 |

- **Each of the three spots now wins near its fair share, and Krakenmere 13 is clearly more even.** Game length doesn't change.
- **Rootholm 12 isn't more even:** Brightfield's wins went to the two strong spots beside it, and they have head starts too
  (Yewhurst +3 with a market and culture, Deepton +1). So do Fairfall (+4) and Nettlehelm (+1) on Rootholm 20, and Redstead (+4) on
  Krakenmere 13. Nate was asked about three spots, so only those changed; the rest is P12 in the loop's queue.
