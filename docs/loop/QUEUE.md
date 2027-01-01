# The loop's queue

*One line of plain words per item, then the detail a builder needs or where to find it. Sizes: S (under an hour), M (most of
a session), L (more than one: split it). Take from the top. Ids never get reused.*

## Nate's notes
*From his own play. These come first. Empty for now.*

## Waiting for Nate
*Ideas and decisions he hasn't answered. The playtest sends these. Not to be built.*

*From playtest 1 (Dec 31). P5 to P10 were answered on Dec 31 (Approved, below); this one is still open on the build board.*

- **P11. Land that holds** (L, the bold one; not yet). Evidence: 52 lands lost in 17 turns in one game, 25 of them held by 1 troop and 37 by 1 or 2, so the map swaps hands more than it's won.
  Plan, first slice only: a militia number in the rules, 0 by default: land held for 3 turns or more defends as if it had 1 or 2 extra troops who never march. Run it in the simulator at
  4, 6 and 8 players for game length, seat fairness and swaps a turn, and bring Nate the numbers. Nothing changes in the game until he says so. Risk: longer games and more
  turtling. Recommended after P5 has been played, since a warning may be all it needs.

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

*From playtest 1, evidence in `playtests/cycle-1.md`. P5, P6 and P7 first: they're about the same twenty minutes of a new player's life.*

- **P5. A warning before you lock in** (M). Evidence: the stranger lost its capital to 3 troops with 1 at home; the desktop game lost
  7 lands in a turn. Plan: when your queue is as you'd lock it, look at your capital (then full provinces) after your own orders: if a rival
  army **you can see** next to it (or across a lane) would likely take it, one line by the seal, "Wildford will have 1 troop. Isolde's 11 can reach
  it.", with "Show me" and "Keep 5 home" (edits the order that empties it, or recruits there first). Capital first, at most one line, never twice for the
  same threat in a turn; Settings can turn it off. Lock in is never blocked. Built only from `viewFor`, last-seen troops worded as such, so no fog leak
  (add it to the fog tests). Use the odds preview's own maths. Risk: nagging; late in a war it's always true, hence the capital-first limit.
  **Nate, Dec 31 (the build board): yes.**
- **P6. A first game you can win** (M). Evidence: defaults to Marshal (hard); the guide never teaches attacking; the goal is only in the lobby's
  folded Rules. Plan: for a device with no games played, Start uses Recruit bots and says so ("Your first game is against Recruits. Marshals can wait."), any choice
  of your own wins; the Marshal stays everyone else's default (Nate's call of Oct 7). The guide gains two cards: tap a neighbour, then Add attack; and a
  first card with the goal, by mode ("Be the last House standing." in Classic). Settings gets a "How you win" line for the mode being played. Words follow the voice guide. Do F9's
  guide repair with it. The start-up bundle has 0.1 KB left: the lobby's part must fit or move something out. Risk: a strong player finds the first game
  easy; it's one tap to change.
  **Nate, Dec 31 (the build board): yes.**
- **P7. Attacking on a phone without hunting for the button** (S to M). Evidence: "Add attack" is below the edge on nearly every attack and the sheet covers the
  target. Plan: pin the main button to the sheet's bottom (`Panel.tsx`, sticky); when the sheet opens or the target changes, glide the map so both
  places are above the sheet (`ringTo` in `MapView.tsx` has the check); move "Just select X instead" up beside the title. Desktop unchanged. Update the tap-count
  test. Risk: the map moving under your finger, so only when a place is hidden.
  **Nate, Dec 31 (the build board): yes.**
- **P8. A replay about you** (M). Evidence: turn 14 was half fog pings; the Leader's death was one small banner; the big flag was for an enemy.
  Plan: fogged events gather into one short beat with one line ("Elsewhere: 10 battles in the fog"), and the camera stops panning to them; your Leader falling gets a
  title card; your captures get a bigger flourish than anyone else's (today every House's flag is the same size); the report opens with one plain sentence ("You lost 7 lands, 4 of them to Isolde, and took 1.").
  Nothing hidden is shown, and the full list stays below. It changes two camera choices sessions made (`decisions.md`, search "camera"). Timing notes: `timeline.ts` `buildTimeline`, `camera.ts` `FOLLOWED`, `titles.ts`. Risk: a
  gathered beat out of order must keep the step-by-step board right (its tests are strict).
  **Nate, Dec 31 (the build board): yes.**
- **P9. One name for each rival** (S). Evidence: "Or captures Embercrest" read as a typo; the key was found on turn 9. Plan: the replay's toasts and titles, the
  offers and the report say the person ("Queen Isolde captures Embercrest"), in their colour; the House name stays on the Houses panel and in your own
  House's pick. Check lengths at 320 px. Risk: less heraldry in the replay, which is part of the look, so it's Nate's.
  **Nate, Dec 31 (the build board): yes, and: "Yes but use both the player and their leaders named where appropriate".** So not the person alone: the House (the player) and its
  ruler both, where there's room and it helps ("Queen Isolde of House Or captures Embercrest" the first time in a replay, the short name after). The plan above says person only; his words win.
- **P10. Your Leader notices** (S to M). Evidence: he died and seven lands fell, and he asked for a share of income. Plan: two situations in the line library, "fell
  and came back" and "a bad turn" (3 or more lands lost), in all seven voices, ahead of the purse question. Words only. Risk: Nate likes to pick the words, so the new lines go to him.
  **Nate, Dec 31 (the build board): yes.** The new lines go to him to look over, as the board's card promised.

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
- **F8. Wrong words** (low; playtest 1; S). "Baron Krell through you's land" (`packages/engine/src/dealText.ts:47`, a possessive for "you"). Retaking your own capital is
  announced as "Wildford falls to House Gules", you (`replay/titles.ts:55`: test your own capture first; "Wildford is yours again"). "Move Dawnrest from Wildford with
  33" (`logic/text.ts:82`: "Move 33 from A to B" for moves). The Merchant thanks you for a deal it offered (`lines.json:2316`). Single-player chat is stamped 7:00 PM
  (`localChat.ts:13` puts the turn where a time goes; show the turn).
- **F9. Small traps on the phone** (medium; playtest 1; S). Leaving the Recruit panel by another tab leaves it on, so a tap on your own land moves the recruit there
  (`GameScreen.tsx:903`, `:943`, `:967`: close it when leaving; not by an effect on `tab`). The guide is gone for good if you leave on turn 1 (`tutorials/guide.ts:22`, `learned.ts:57`),
  and can carry into another game. A rival's speech bubble and the turn banner cover the report's first lines.
- **F10. Bots say things that aren't true** (medium; playtest 1; S). "Nearly beaten" is said of a rival they've barely seen (`packages/bots/src/diplomacy.ts:555`); "running away with the
  map" of one who just lost five lands. Words only: keep those lines for when the estimate backs them, and don't change what the bots do (the seeded sim must stay identical).
- **F11. A leader told to take the capital back marches in circles** (medium; playtest 1; M). Embercrest, Elderhurst, Ironby and back. Reproduce it first. Likely two stacks' marches
  crossing in `packages/bots/src/marshal/plan.ts:844`. "Yes, take it back" also gives "push back that rival" (`council.ts:101`), which never aims at the capital if someone
  else holds it. Changes how leaders play: needs the sims.
- **F6. The Continue line says "saved oct 19"** (low; S). Capital letter on the month.

F1 and F2 (done) to F4 follow the recommended options in `docs/qa/fix-plan-2.md` (Nate's decisions 2, 3 and 5), as that plan says to when
he hasn't chosen otherwise.

## Turned down
*With his reason. Don't propose again unless something real has changed, and then say what.*

## Done
*Newest first: id, what, commit. REVIEW trims this.*

- **Playtest 1's two quick fixes:** you can ask to end the game again next turn; a tap on the phone's map no longer presses the sheet that opens under it
  (Dec 31, `a14a09b`)
- **F2. The page's memory stays flat; a first visit is 3.2 MB, not 11.2; the lobby on its side; lists scroll by keyboard**
  (Dec 30, `e17d299`, `aab793d`, `561781c`)
- **F1. Online games have no turn limit; the table can agree to end on points; the room's alarm always retries** (Dec 29,
  `5dfd575`, `d76ec56`)
