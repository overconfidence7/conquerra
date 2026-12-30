# The loop's queue

*One line of plain words per item, then the detail a builder needs or where to find it. Sizes: S (under an hour), M (most of
a session), L (more than one: split it). Take from the top. Ids never get reused.*

## Nate's notes
*From his own play. These come first. Empty for now.*

## Waiting for Nate
*Ideas and decisions he hasn't answered. The playtest sends these. Not to be built.*

(none right now)

## Approved
*Nate said yes. FEATURE sessions take these in order.*

- **P2. Ending a long-turn game by agreement** (seen building F1; S). The vote to end an online game on points lasts a
  minute, like the pause's. On 1, 8 and 24 hour turns people are rarely there in the same minute, and those games no
  longer stop at turn 60. (a) **Recommended:** on turns of an hour or more the vote stays open until the turn's clock runs
  out, and the "your turn" notice mentions it; (b) leave it at a minute, and friends agree a time in chat.
  **Nate, Dec 29: yes, option (a).**
- **P1. Colour-blind players can't tell some Houses apart** (QA2-04; S to M). Azure and Purpure look nearly the same to
  the most common kind. (a) **Recommended:** a "colour-blind friendly" switch in Settings that draws each House's pattern
  on its land and moves the closest colours apart, so the normal look stays as Nate chose it; (b) faint patterns for
  everyone; (c) leave it.
  **Nate, Dec 29: yes, option (a).**

- **P3. Nate's picks from the first twenty lines a new player reads** (S). Eleven lines change to their alternative: 4, 5, 7, 8, 9, 10,
  12, 14, 17, 18 and 19; the rest stay. The words: `docs/voice/lines-for-nate-s35.md`; the picks: `docs/voice/nate-picks-s35.md`.
  The lobby's lines are in the start-up bundle, which has 0.1 KB left.
  **Nate, Dec 30 (the build board).**
- **P4. The head start comes off the three strong spots that carry one** (S to M): Rootholm 12's and 20's Brightfield, Krakenmere 13's
  Rookton. As session 36's Step 0, item 3 describes (a new layout version, running games keep their deal, a by-spot run on each).
  **Nate, Dec 30 (the build board): yes, take the bonus off.** It was waiting for session 36, which he has put off.

## Fixes ready
*No approval needed. FIX sessions take these in order; FEATURE sessions too when "Approved" is empty.*

- **F3. Two-player games are often decided by the starting spot** (high; QA2-03, QA1-12; M).
  `docs/prompts/qa-session-2d.md`. Moves the pinned standard-fog numbers once, on purpose.
- **F4. Some engine rules have no test, and the rules reference has 13 old numbers** (medium; QA2-05, 06, 08; M).
  `docs/prompts/qa-session-2c.md`
- **F5. "Update now" needs a second reload to show the new build** (low; seen Oct 25; S). It should wait for the new
  service worker to take over (`controllerchange`) before it reloads. It was session 36's Step 0.
- **F7. Offline, each sound that isn't on the device is an uncaught error in the browser's console** (low; seen in F2; S).
  Nothing breaks and nothing shows: `sound/mixer.ts` should treat a sound it can't fetch as silence.
- **F6. The Continue line says "saved oct 19"** (low; S). Capital letter on the month.

F1 and F2 (done) to F4 follow the recommended options in `docs/qa/fix-plan-2.md` (Nate's decisions 2, 3 and 5), as that plan says to when
he hasn't chosen otherwise.

## Turned down
*With his reason. Don't propose again unless something real has changed, and then say what.*

## Done
*Newest first: id, what, commit. REVIEW trims this.*

- **F2. The page's memory stays flat; a first visit is 3.2 MB, not 11.2; the lobby on its side; lists scroll by keyboard**
  (Dec 30, `e17d299`, `aab793d`, `561781c`)
- **F1. Online games have no turn limit; the table can agree to end on points; the room's alarm always retries** (Dec 29,
  `5dfd575`, `d76ec56`)
