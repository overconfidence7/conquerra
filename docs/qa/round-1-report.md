# QA round 1: the report (Dec 15, 2026)

Build tested: `main` at `911fbed` (the last commit, Oct 26: session 35 plus the orchestrator's review). Nothing has
been pushed since, so this is also what's live on the preview. Plan: `round-1-plan.md`. How to re-run: `README.md`.

## The short version

The game held up well against most of what was thrown at it. Across about 800 bot games on odd tables, 150 random
clicks, 34 kinds of junk sent into a live room, hostile orders on all twelve maps and a room thrown away and
reloaded, nothing crashed the page, the fog never leaked, no screen went blank and the console stayed clean. Offline
works, reloading mid-turn keeps your orders, and the keyboard can start a game.

Then a second, independent check of this report (a fresh agent that hadn't seen the work, reading the code behind each
finding) found the worst problem of the round, which the first pass had missed. What the round found, worst first:

1. **One bad order from any player bricks an online game for everyone** (QA1-23, critical). An order of kind
   `propose` with nothing in it makes every other player's Lock in fail with a raw JavaScript error; on the real
   server, once the clock runs out nobody can even open the game again. The online part of the game was never
   played by strangers, so nobody has hit it, but anyone with the browser's console could. Close relatives void every person's orders for a turn (QA1-24).
2. **A player can turn their own gold, a Leader's purse or (as one of the Fallen) a territory's troops into "not a
   number"** (QA1-01). Same root cause: the room checks only that an order has an id and a kind, and the engine trusts
   the rest. One fix (an order cleaner at the door) closes 01, 06, 23 and 24 together.
3. **On an ordinary Android phone, Settings is partly or wholly off the screen** (QA1-09): at 412 px wide it's clipped
   in planning and gone in some states; at 360 and 320 it's gone. Settings is the only way to Resign, Leave or save.
4. **The repository is public** (QA1-02), though every doc calls it private. Nate's call.
5. **Big tables often don't finish** (QA1-03): half of 20-seat blackout games hit the 60-turn cap.
6. **The launch list hasn't moved since Oct 26** (QA1-04).
7. Smaller things, each with a fix: lookalike names, the invite preview broken by a `$` in a name, raw error text,
   no keyboard play on the map, a lost first tap on Lock in over the report, 12.4 MB on a first visit, no security
   headers (and the map needs `unsafe-eval` under a CSP), dependency advisories.

Counts: **2 critical, 3 high, 10 medium, 10 low (and one suspicion cleared), 8 product gaps.** Each finding below has what happens, how to see it,
where it starts, and the fix. Findings the second check corrected say so.

---

## Critical

### QA1-23 · One junk order from any player freezes an online table for everyone
**Type:** bug (input checking, room robustness) · **Found by:** the second check · **Confirmed:** in-process
(`apps/web/test/qa/propose-poison.qa.ts`) and on real workerd (`qa/round-1/propose-poison.mjs`).

**What happens.** Kit locks in `[{ id: "a", kind: "propose" }]` (a deal order with no offer; the page never sends one,
any client can). `ordersOk` lets it through (it has an id and a kind). When the turn resolves, `withPeopleDeals`
(`apps/web/src/host/localGame.ts:916`) reads `o.offer.to` and throws. `resolveTable` catches that and re-plays the
turn with no orders from any person, but the next step (`startClock` → `generalOrders` → `agreed()` →
`withPeopleDeals`, `localGame.ts:777`) reads the same saved junk outside the catch and throws again. So:
- **Nate's own Lock in answers** `"Cannot read properties of undefined (reading 'to')"` (workerd, turn 1). He can't play.
- **The clock plays on in silence**: in-process, three alarm ticks took the table from turn 1 to turn 5, each tick
  threw, and neither person got a single update.
- **On real workerd it's worse: the game is bricked.** After the 3-minute clock ran out twice, Nate's page sent the
  game's hello and got the same error back: he can't open the game at all. No update reached his page in 6.7
  minutes, and his list still says turn 1 (`qa/round-1/out/log-P.txt`).

**Fix.** The order cleaner of QA1-01 drops it at the door. And the room must never let one saved queue take the table
down: `resolveTable`'s fallback must cover planning the next turn too, a seat whose orders throw has just its orders
dropped (with a line telling them), and `alarm()` catches, logs and still delivers. Tests: C6 in the main suite, plus one
for each order kind with every field missing.

### QA1-24 · A deal with missing terms voids every person's orders for that turn
**Type:** bug · **Found by:** the second check, verified in-process there.

A truce offered between people with no `scope` (or a trade with no `give`/`get`) is copied unchecked
(`localGame.ts:834`, `terms: raw.terms`). When it's accepted, `termsProblem` (`packages/engine/src/diplomacy.ts:147`)
throws reading `kind`, and `resolveTable`'s catch re-plays the turn **with no orders from any person**: everyone at the
table loses their turn, and nobody is told why. **Fix:** check terms when an offer is made (the cleaner, and
`propose`'s handler), and the per-seat fallback above.

---

## High

### QA1-01 · One message can turn gold, a Leader's purse or (as one of the Fallen) another player's troops into "not a number"
**Type:** bug (engine input checking) · **Where:** online and single player · **Confirmed:** in-process (tracks A and
C) and on real workerd (track D), twice each.

**What happens.** Two order shapes the page never sends, but any client can:
- `{ kind: "budget", general: "p2", handBack: { keep: "lots" } }`: `packages/engine/src/leaders.ts:288` does
  `Math.floor(r.purse - Math.max(0, o.handBack.keep))`. `Math.max(0, "lots")` is NaN, so the purse and then the
  treasury become NaN.
- `{ kind: "build", territory: <yours>, building: "__proto__" }` (or `"constructor"`, `"toString"`…):
  `packages/engine/src/resolve.ts:380` looks the building up with `rules.buildings[o.building]`, which finds
  JavaScript's own `Object.prototype`, so the check `if (!def)` passes; `def.cost` is undefined and `w.spend(undefined)`
  makes the gold NaN. It also starts building a "`__proto__`" on that territory.

**What a player sees** (workerd, `qa/round-1/room-restart.mjs`): after the turn, their gold arrives on the wire as
`null` (JSON has no NaN). The next turn it reads 9 again, because the stored copy says `null` and the sums treat that
as 0, but the Leader's purse stays `null` for good, even after the room is restarted. In the room's memory it's NaN,
in storage it's null: the same game is two different games depending on whether the room was evicted (C2: 7
`"gold":null` in storage while memory says NaN). Comparisons with NaN are always false, so anything that ranks or
compares gold (scores, the end-of-game ranking, deals that move gold) can go wrong quietly.

**How to see it.** `npx vitest run --config qa/vitest.qa.config.ts -t "A1|C2"` (A1 fails on 6 of 12 maps, all traced
to these two orders by removing orders one at a time), or `node qa/round-1/room-restart.mjs before` against
`wrangler dev`.

**More of the same, from the second check** (all reading order values with no check):
- **A third path, troops:** one of the Fallen pledging `influence: "lots"` on a world event (`packages/engine/src/fallen.ts:141`,
  `Math.floor("lots")` is NaN, and `NaN <= 0` is false, so the pledge goes through) fires a free plague and **makes the
  target territory's troops NaN**: another player's army. Verified in-process by the second check; the code reads so.
- The `__proto__` building never finishes (its finishing turn is NaN, stored as null), so that territory can never be
  built on again, and other players are sent the construction in `viewFor`; `Panel.tsx:487` renders
  `BUILDING_NAME["__proto__"]` (an object) as text, which likely breaks the territory panel for anyone who taps it (not
  run yet: round 2).
- `spoils.ts:134` (a Spoils turn-in naming a building) has the same prototype flaw and can place a finished
  `"__proto__"` building; `report.ts:119` would then throw on its name. `resolve.ts:363`
  (`rules.specialists[o.specialist]`) has it too, saved only by accident.

**Why it matters.** The room's own comment (`roomCore.ts:205`) says the engine "ignores orders that can't be carried
out", and the room's
`ordersOk` (`apps/web/src/host/roomCore.ts:206`) checks only that each order has a string id and kind. So every field
inside an order reaches the engine unchecked, and the engine has at least two places that trust them. There will be
more of the same shape: every `rules.x[userValue]` lookup and every sum on a number from an order.

**Fix.** (1) One `cleanOrder` at the room's door (and in the single-player worker) that checks every order against
its kind's shape: ids are strings that exist on the map, enums are in their lists (`Object.hasOwn`), numbers are
finite and in range, nesting is at most a few levels (see QA1-06), unknown fields dropped. Orders that fail are
dropped with the existing "fizzled: invalid" reason. (2) In the engine, look up rules with `Object.hasOwn` (a tiny
`ruleFor(table, key)` helper) and guard the two sums. (3) Move A1 and C2 into the main suite.

### QA1-02 · The repository is public
**Type:** product and business risk · **Confirmed:** GitHub's API says `"private": false, "visibility": "public"`.

Every orchestrator doc says `overconfidence7/conquerra` is private. It isn't. Anyone can read and copy the whole game
(engine, bots, the Worker), the art and sound in the repo, the screenshots, every design and plan doc including the
$9.99 launch plan and the play-test notes, and `docs/infra-cloudflare.md` with Nate's Gmail address and the
Cloudflare account id. No passwords, keys or tokens are in it (checked: no private keys, no `.dev.vars`, no API
tokens; `.env.labs` only switches the map lab on). Nothing has been starred or forked.

**Nate's call.** Making it private stops the copying but GitHub's free plan then counts CI minutes (2,000 a month;
a CI run here is roughly 20 minutes, so about 100 pushes a month before CI stops). Options: private plus a paid plan,
private with CI on fewer pushes, or stay public on purpose (some indie games do) and move the personal details out.

### QA1-09 · On an ordinary Android phone, Settings is partly or wholly off the screen
**Type:** layout · **Confirmed:** headless Chrome in a real game, several widths and states
(`qa/round-1/out/e6-320x568-game.jpg`, `bar-412.jpg`, `phone-probe-1.jpg`).

The game's top bar doesn't fit. At **412 px** (Pixel and many Samsung phones) with a 5-minute timer, the Settings button
runs from 383 to 427, so its right side is cut; in planning with gold in purses and "No timer" showing, the chat
button is a sliver and **Settings is off the screen**. At 360 px (Galaxy S-series) and 320 px it's gone. The bar
doesn't scroll. Settings is the only way to Resign, Leave, change sound, save to a file or sign out. **Fix:** below
about 430 px, the timer pill shows its icon and time only and the purses' line folds into the gold's tooltip; chat and
Settings share one menu button if they still don't fit; a test that measures every top-bar button inside the screen at
320, 360, 384 and 412 in planning, replay and with purses.

---

## Medium

### QA1-03 · Big tables often hit the 60-turn cap and end on a score
**Type:** balance and product · **Confirmed:** simulator, `qa/round-1/soak.sh`.

`rules.game.maxTurnsHard` is 60 for every table (`packages/engine/src/resolve.ts:972`). In this round:
| Table | Games | Ended at the cap | Average length |
| --- | --- | --- | --- |
| Rootholm, 20 Marshals, blackout | 10 | **50%** (and 10% draws) | 55.9 turns |
| Rootholm, 10 seats (5 Recruits, 5 Marshals) | 20 | **35%** | 49.2 |
| Krakenmere, 2 Captains | 60 | 13% | 48.9 |
| Rootholm, 2 Recruits | 10 | 10% | 50.5 |

Nate's call on Oct 19 was "a Classic 400 may run 50 turns or more", but a hard stop at 60 cuts many of those games off
before anyone wins, and online at 5 minutes a turn that's about five hours. Two questions for Nate: should the cap grow
with the table (say 60 + 2 a seat past 8), and does the lobby say plainly that a game ends at turn 60 on score? (The
sample at 20 seats is small: round 2 runs 60 games.)

### QA1-04 · Product gaps on the way to 1.0 (see "Product gaps" for the full list)
The launch plan's sessions 36 (sign-in), 37 (the purchase, the front page, terms and privacy) and Workers Builds are
untouched since Oct 26, and the play-test lists after sessions 28 to 35 are still open. This is the real blocker to a
launch, more than any bug here.

### QA1-05 · Names can impersonate someone with invisible or direction-flipping characters
**Type:** safety · **Confirmed:** in-process (C4) and on workerd (D: Kit sat at the table as `"N​ate"`, which reads
as "Nate"; `PATCH /api/me` kept `"‮etan"`, which shows as "nate" backwards-flipped).

`cleanName` (`apps/web/src/host/names.ts`) removes control characters and angle brackets but keeps Unicode "format"
characters: zero-width spaces and joiners, bidirectional overrides (U+202A–202E, U+2066–2069), and full-width
lookalikes ("Ｎａｔｅ"). The same holds for chat (`cleanText`, `apps/web/src/host/chatRoom.ts:106`). The second check adds: Leader and Steward
names (`online.ts:65-66`, the engine's `leaders.ts:78-81`) only trim and cut, with no character cleaning at all (not
even `<>` or control characters), and they're shown to other players; so are chat group names (`chatRoom.ts:295, 318`)
and offer notes (`localGame.ts:833`). C1 control characters (U+0080 to 009F) also pass. At a table with a
stranger, someone can sit as "Nate", or flip the rest of a chat line. **Fix:** normalise with NFKC, drop the `\p{Cf}`
category, and refuse a name that matches another seat's once normalised and with spaces removed.

### QA1-06 · No limit on how deep an order's fallback or then chain goes
**Type:** robustness · **Confirmed:** in-process; workerd survived the worst case the message cap allows.

*Corrected by the second check:* the engine itself only ever runs 5 fallbacks and 5 chain steps (`MAX_FALLBACK_DEPTH`
and `MAX_CHAIN_DEPTH`, `resolve.ts:45-46`); what has no limit is the copying and saving of an order, and
`expandPreset` (`presets.ts:24-27`), which walks the whole tree. And an engine throw doesn't stall the table, it voids
every person's orders for the turn (QA1-24's path). An order can nest fallbacks without limit. In Node, `structuredClone` fails on a 4,000-deep chain (204 KB, under the
room's 256 KB message cap), `JSON.stringify` at about 4,500, and the engine itself at about 7,000. On real workerd a
5,050-deep chain (257 KB, the deepest that fits) played, stored and survived a restart, so today the cap and
workerd's bigger stack keep it safe. One platform change (a bigger cap, a smaller stack, a move to structured clone)
and one message stalls a table at every save. **Fix:** in `cleanOrder` (QA1-01), refuse nesting past the engine's own 5
levels.

### QA1-07 · Internal error text goes straight to the player
**Type:** polish and safety · **Confirmed:** in-process (C1b).

When the room hits an unexpected error, the player reads the raw JavaScript message: the deep chain answered
`"Maximum call stack size exceeded"`. `roomCore.ts:1048`'s catch replies with `e.message` for every error (QA1-23's Lock in answered Nate with `"Cannot read properties of undefined (reading 'to')"`), ours and the
runtime's. That's off-voice and can tell a curious player about the server. **Fix:** errors the room throws on
purpose carry a flag (or a class); anything else becomes one voice-guide line ("Something went wrong on our side. Your
orders are kept. Try again.") and the real message goes to the log.

### QA1-08 · The invite preview breaks when the host's name has a `$` in it
**Type:** bug · **Confirmed:** in-process.

`withTags` in `apps/web/server/openGraph.ts` puts the escaped title into `String.replace` as a replacement string, where
`$&`, `` $` `` and `$'` mean "the match", "before" and "after". A host named `Nate$'` or `Nate$&` produces broken tags
with chunks of the page's own HTML inside the `content` attribute (output in the round's log). Only chat apps'
crawlers get this page, and only after Access goes (session 36), so it's harmless today and visible the day it
matters. **Fix:** pass a function as the replacement (`(_, a, b) => a + t + b`), plus a test with `$'` in the name.

### QA1-10 · No security headers on the page
**Type:** security (before going public) · **Confirmed:** `curl -I` on `/` under wrangler dev; `public/_headers` sets
only cache rules.

No `Content-Security-Policy`, no `frame-ancestors` / `X-Frame-Options`, no `X-Content-Type-Options`, no
`Referrer-Policy`, no `Permissions-Policy`. Today Access stands in front of everything; after session 36 the page is
public, and anyone can put it in a frame on their own site and trick a signed-in player into clicks (Resign is two
clicks). The page has no inline scripts or styles (checked by the second check), **but Pixi v8 compiles shaders with
`new Function`**: a CSP without `'unsafe-eval'` breaks the map unless the app imports `pixi.js/unsafe-eval` (Pixi's
own module for strict pages). Two web workers load from `/assets` and one `blob:` URL is used. **Fix:** add the
headers in `_headers` for `/*` and in the Worker's own HTML responses (the open-graph route), as part of session 36.

### QA1-11 · Dependency advisories
**Type:** security hygiene · **Confirmed:** `pnpm audit`.

37 advisories (3 critical, 11 high), nearly all in tools that never ship to players: vitest's `tinypool`, Wrangler's
`undici` and `ws`, `cross-spawn` (Windows command injection, and Nate builds on Windows), `vite` 7.3.6, `sharp`
(art import). One is in a runtime package: `zod` < 4.6.6 (memory on oversized collections), which the content schemas
use; untrusted input doesn't reach zod today, but update it. **Fix:** `pnpm update` the flagged packages within
their majors, re-run the suite and the three standard-fog checks, commit the lockfile.

### QA1-12 · Two-player tables seem to favour the second seat
**Type:** balance (suspected, not confirmed) · **Seen in:** `soak.sh`, 400 two-player games over 12 maps.

Seat 2 won **56.8%** of 400 two-player games (Rootholm 67.5% of 40, Conquest 63% of 60, Greatmarch, Twin Realms
60%), against 50% fair; that's about 2.7 standard errors. All-Marshal tables put the same bot in each seat, so
the difference is the seat, not the bot. The seat rule and every balance sim so far were at 4 or more players.
Round 2 runs 2,000 two-player games on two seeds before calling it.

### QA1-13 · First visit downloads 12.4 MB into the offline cache
**Type:** performance and product · **Confirmed:** headless Chrome (E4: 333 files, 12.4 MB cached 23 s after the
first visit; the build's own count is 338 entries, 12.1 MB).

The service worker precaches every painting, sprite and sound on the first visit, on a phone's data plan, before the
player has decided they like the game. The game itself starts long before that finishes (the start-up bundle is
399 KB), so the cost is data and battery, not waiting. **Nate's call:** keep (offline from the first visit) or cache
the start-up bundle plus the map in play, and the rest as it's used.

---

## Low

### QA1-14 · Long names and chat lines can be cut in the middle of an emoji
`cleanName` (24) and `cleanText` (300) use `.slice`, which counts UTF-16 units, so a cut can split an emoji and leave
a broken "�" character. **Fix:** slice by code points (`[...s].slice(0, n).join("")`) or by grapheme with
`Intl.Segmenter`.

### QA1-15 · The "Fair play" line claims more than it proves
`GameOver.tsx:125` says the published fingerprint means "nothing was changed along the way". It proves the seed
wasn't changed. It doesn't let anyone check that the dice were applied honestly, because nobody else has every
player's orders. **Fix:** either soften the line ("the dice's seed was fixed before turn 1") or, after the game,
offer the full record (seed and every order) so anyone can replay it with the open engine.

### QA1-16 · The game and its renderer are reachable from the browser's console in the shipped page
`window.__conquerraStore` (`main.tsx:91`) and `window.__conquerraMap` (`MapView.tsx:171`) are there for the
screenshot scripts, and so are `__conquerraTimeline`, `__conquerraReplay`, `__conquerraReplayAt` (which freezes a
replay from the console), `__conquerraMusic`, `__conquerraMixer` and `__conquerraSoundLog` (`useReplay.ts`,
`sound/music.ts`, `sound/mixer.ts`). They show nothing a player can't already see (only `viewFor` reaches the page), but they make
scripting a turn trivial. **Fix:** only expose them when a `?debug` flag or the labs build asks.

### QA1-17 · `POST /api/games` quietly accepts and fixes odd values
Bots as the text `"3"` or `2.9` (floored to 2), luck 7 (replaced by the default), a 5 KB Leader name (cut to 40),
house 9.5 (replaced by 0): each made a table. Not harmful, but a page bug would go unnoticed. **Fix:** answer 400 for a
wrong type, so the page's own mistakes show up in testing.

### QA1-18 · Guessing invite codes and joining share one counter per address
The 10-a-minute gate is per address, so on one network (a family's Wi-Fi, an office) one person's mistyped codes lock
everyone else out of joining for a minute. Under `wrangler dev` every caller is "local", which is how this showed up.
Fine for now; at launch, count failed lookups only.

### QA1-19 · A token with an unknown key id makes the Worker fetch Access's keys every time
`verifyAccess` refetches the certs whenever a token names a key it doesn't have, with no pause. Access stands in front,
so nobody outside can send such tokens; it goes away with session 36. Listed so 36's sign-in doesn't copy the pattern.

### QA1-20 · Accessibility: the map can't be played by keyboard, and three markup problems
E7: Tab reaches the lobby's controls in a sensible order with visible focus rings, and Enter on Start starts the game.
In the game, Tab reaches the top bar, the Houses and Leaders and the order buttons, but **no territory can be chosen by
keyboard**, so a turn can't be played without a mouse or touch. axe-core on a phone: `aria-prohibited-attr` on
`.rolling` (serious), `label-content-name-mismatch` on the Recruit and orders buttons (their names don't contain
their visible words, so voice control can't find them), no `main` landmark. Tap targets under 40 px: "Skip the guide"
29 px tall, Settings' Close 31 px, the version line, the Install line's "Not now". **Fix:** arrow keys move a focus
ring between territories on the map (neighbours first), Enter selects, the existing order buttons act; plus the three
markup fixes and taller small buttons.

### QA1-21 · Watching a finished game's turn again replays the game up to that turn each time
`turnReplay` (`localGame.ts:1317`) re-runs the game from turn 1 up to the turn asked for, on each request. A 22-turn Wyrmland game: 132 ms for
a late turn. A 60-turn 20-seat 400 will be several seconds of the room's CPU per request, and a player can send 30
requests in 10 s. Fine on the paid plan's 30 s; worth a cache of the last few states when replays by link come.

### QA1-22 · Checked: the guided first game and reloads don't lose turns
Both suspicions from the first pass are explained. The "swallowed lock-in" was QA1-25 below (on a phone the first tap
on the seal closes the turn's report); the guide wasn't involved. And a reload in the middle of a replay keeps the
played turn (3 of 3 tries kept it; no re-rolling a bad battle by reloading).

### QA1-25 · On a phone, the first tap on Lock in is lost while the turn's report is open
After a replay the phone shows the turn's report sheet; the wax seal stays visible below it, but tapping it only closes
the report. The second tap locks in (`qa/round-1/_phone-probe.mjs`, three turns). A player who taps once and puts the
phone down misses the turn. **Fix:** the seal locks in from any state where it's visible (closing the report as it
does), or is hidden while the report covers the turn.

### QA1-26 · A reload during the replay skips the rest of that replay and its report
The played turn is kept, but after Continue the game opens on the next turn's planning with the replay and the report
not shown again (3 of 3). Small, since Watch again exists. **Fix:** the saved game remembers the last report wasn't
seen and opens it.

---

## What passed (so the next round doesn't redo it)
- **Engine:** 25 hostile-order runs (all 12 maps, every order kind, prototype ids) never threw and never polluted
  `Object.prototype`; ownership, troops, Leaders and specialists kept every invariant apart from QA1-01's gold. A game
  stored through JSON at every turn played on byte for byte the same on three maps. `resolveTurn` never touched its
  inputs. 20 seats × 400 orders: 73 to 96 ms a turn.
- **Room:** 34 kinds of junk from a seated player: never threw, every request answered, the game went on. Offers with
  negative or huge gold refused. A non-host can't start a table; a stranger can't open a game or resign a seat;
  resigning twice is harmless; junk and 300 KB frames don't drop a socket. The table survived a restart with every
  stored detail.
- **Simulator:** about 800 games on 18 odd configurations, 0 crashes. Luck 0 and luck 1 both play out (24 to 25 turns).
- **Page:** no console errors, warnings or failed requests on any screen tried. 150 random actions: no blank screen, no
  hang. Reload mid-planning keeps the queued orders (5 of 5); reload mid-replay keeps the played turn (3 of 3). Offline after one visit: the lobby opens and a game
  starts. Small phone lobby, a phone on its side's lobby and a 2560 screen lay out without sideways scrolling.
- **Repo:** no keys, tokens or private keys committed. CI green on the last two commits.

## Product gaps (what a paying stranger expects that isn't planned or built)
| # | Gap | Where it should go |
| --- | --- | --- |
| G1 | Sign-in, the purchase, a front page, terms and privacy (planned: 36, 37) | as planned |
| G2 | **Delete my account** and **download my data** (needed once strangers sign in; GDPR and California law expect both) | 36 |
| G3 | **Errors from players' browsers reach nobody.** A crash on someone's phone is invisible; there's no error reporting and no page-load or turn-time measures | before launch: a small `/api/oops` the page posts uncaught errors to (rate-capped), logged in the Worker |
| G4 | **No admin view of reports.** Reports arrive as emails; there's no list of them, of a player's tables, or a way to remove a name or close a table | after 37 |
| G5 | **No backups drill for D1.** D1 keeps 30 days of Time Travel on the paid plan; nobody has tried restoring | a runbook line in `infra-cloudflare.md` and one test restore |
| G6 | **Single-player saves live only on the device.** A new phone loses every saved game and the lobby's settings; once sign-in exists, an account could carry them | after 37 |
| G7 | **The turn cap isn't told to players** (QA1-03) and a capped game's "winner on score" isn't explained in the rules | with QA1-03 |
| G8 | **No support or contact line** on the page (the report button is for players, not for "I paid and it doesn't work") | 37's front page |
| (later) | Ratings and matchmaking, spectators, replays by link, other languages, the map builder | already in the "later" list |
