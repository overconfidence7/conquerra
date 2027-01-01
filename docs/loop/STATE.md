# The loop's bookmark

*Read first, updated at every checkpoint. How it works: `README.md`.*

- **Status:** running
- **Cycle:** 1
- **Step:** FEATURE
- **Sessions started on this step:** 1
- **Last checkpoint:** Jan 1, 12:25 UTC: P2, P1 and P3 built, tested and on `main`. P4 is being measured and isn't pushed (if this session was cut off: make layout version 4 again, it's three layouts in `packages/content/data/maps/layout-versions.json`; `decisions.md` says what changes). Next: P4, a fresh agent's review, then the finish
- **Next action:** `sessions/build.md`: read the build board first (P5 to P11 are his to answer), then build from "Approved" in order: P2, P1, then P3 and P4,
  and whatever he has added. Expect P2, P1 and P3 to fill the session. The start-up bundle has 0.1 KB left of its 401.4 KB allowance, and P3's lobby lines are in it
- **Next step after this one:** cycle 2's TEST (QA round 3)
- The branch `loop/wip` holds nothing new (it's all in `main`; it can't be deleted from the cloud). Overwrite it freely

**The first lap is different.** Two high findings from round 2 hurt every long game, so cycle 1 has two FIX sessions (F1, then
F2) before its first PLAYTEST. Then FEATURE, then cycle 2 begins at TEST (QA round 3). Delete this paragraph when cycle 2
starts.

- **Next QA round:** 3 (`docs/qa/round-3-plan.md`)
- **Next playtest theme:** 2, the replay (the list is in `sessions/playtest.md`)
- **Next REVIEW:** before cycle 5's TEST
- **Live build:** Nate deployed `8fc5a7e` on Dec 30 (the tag `live`), so F1 and F2 are on it. Since then `main` has the end vote's second ask and the phone's
  map tap (playtest 1); the tap is worth a deploy, and the board asks.

## Log (newest first; keep 20, REVIEW trims the rest)

| Date | Cycle | Step | Result | Last commit |
| --- | --- | --- | --- | --- |
| Dec 31 | 1 | PLAYTEST | F1 and F2 hold; two breaks fixed (asking twice for the end vote, taps that went through the map). First scorecard; weakest: the first game, clarity, the phone. P5 to P11 sent to Nate; F8 to F11 added | the commits after `a14a09b` |
| Dec 30 | 1 | (with Nate) | The build board made; his deploy stopped on tests starved for time, fixed; his board answers recorded (P3, P4, sign-in in a month) | the commit after `eb31357` |
| Dec 30 | 1 | FIX | F2 done: memory flat (109 MB at turn 16, was 916), a first visit 3.2 MB (was 11.2), the lobby on its side, keyboard scrolling. F7 added | `561781c` and the docs after it |
| Dec 29 | 1 | FIX | F1 done: no turn limit online, ending on points by vote, the alarm retry. P2 added for Nate | `d76ec56` and the docs after it |
| Dec 28 | 1 | (set up) | The loop written and scheduled | this one |
