# The loop's bookmark

*Read first, updated at every checkpoint. How it works: `README.md`.*

- **Status:** running (since Dec 31, 11:40 UTC)
- **Cycle:** 1
- **Step:** PLAYTEST (theme 1: the first ten minutes of someone who has never seen it)
- **Sessions started on this step:** 1
- **Last checkpoint:** Dec 31, 12:45 UTC: part 1 done. F1 works on phone and desktop but for one break, fixed ("You've asked this turn" stuck for the rest of the game); F2 holds (3.24 MB first visit, offline after one game, 98 to 135 MB over 31 turns, lobby on its side). Also fixed: on a phone a tap on the lower map pressed whatever the sheet put under the finger. Both on `loop/wip` until the full tests pass, then `main`. The fresh-eyes game is played (`playtests/cycle-1/stranger-notes.md`). The report, scorecard and ideas P5 to P11 are written and checked. Next: only the finish (board, push to Nate, bookmark). Was: the critic's desktop game (Greatmarch, 5 mixed bots), the scorecard, the list. Nate's deploy of Dec 30 worked: `live` is `8fc5a7e` (settle the board's `deploy-dec30b`)
- **Next action:** `sessions/playtest.md` part 1: verify F1 (the end vote, no turn limit online) and F2 (memory, the first visit, offline after
  one game, the lobby on its side) as a player would, phone and desktop; then play
- **Next step after this one:** FEATURE (P2, P1, then P3 and P4, all approved). The start-up bundle has 0.1 KB left of its 401.4 KB allowance

**The first lap is different.** Two high findings from round 2 hurt every long game, so cycle 1 has two FIX sessions (F1, then
F2) before its first PLAYTEST. Then FEATURE, then cycle 2 begins at TEST (QA round 3). Delete this paragraph when cycle 2
starts.

- **Next QA round:** 3 (`docs/qa/round-3-plan.md`)
- **Next playtest theme:** 1 (the list is in `sessions/playtest.md`)
- **Next REVIEW:** before cycle 5's TEST
- **Live build:** Nate deployed `d3f58c3` on Dec 29 (the tag `live`): everything up to Dec 28, so QA sessions 1a and 1b's fixes are on
  it. F1 (Dec 29) and F2 (Dec 30) aren't yet; both are worth a deploy, so the playtest's message says so.

## Log (newest first; keep 20, REVIEW trims the rest)

| Date | Cycle | Step | Result | Last commit |
| --- | --- | --- | --- | --- |
| Dec 30 | 1 | (with Nate) | The build board made; his deploy stopped on tests starved for time, fixed; his board answers recorded (P3, P4, sign-in in a month) | the commit after `eb31357` |
| Dec 30 | 1 | FIX | F2 done: memory flat (109 MB at turn 16, was 916), a first visit 3.2 MB (was 11.2), the lobby on its side, keyboard scrolling. F7 added | `561781c` and the docs after it |
| Dec 29 | 1 | FIX | F1 done: no turn limit online, ending on points by vote, the alarm retry. P2 added for Nate | `d76ec56` and the docs after it |
| Dec 28 | 1 | (set up) | The loop written and scheduled | this one |
