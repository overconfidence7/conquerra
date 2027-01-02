# The loop's bookmark

*Read first, updated at every checkpoint. How it works: `README.md`.*

- **Status:** running (TEST, started Jan 2, 11:40 UTC)
- **Cycle:** 2
- **Step:** TEST
- **Sessions started on this step:** 1
- **Last checkpoint:** Jan 2, 12:16 UTC: TEST (QA round 3). Done: Part 0's room half and standard fog, P1 (the switch: L1 to L6), P2 on the real server, P4 as a real table is dealt it, games under way across a deploy (`old-games.ts`), damaged saves (`saves.qa.ts`), 3-player fairness on six maps (**the big finding: Twin Realms 3 goes 91 / 9 / 0 by starting spot**; Crownlands 8 is as bad). Going: round 1's browser checks (`out/p0-browser-e2e.log`). Next: `whole-games.mjs`, a census of every table size (`fair.ts`), then the report
- **Next action:** `sessions/test.md`: QA round 3, from `docs/qa/round-3-plan.md`. Add to its re-checks what this FEATURE built: the long vote (P2: two people
  on 8-hour turns on the real server, one away), the colour-blind switch (P1: on and off mid-replay, blackout fog, memory with it on) and layout version 4 (P4)
- **Next step after this one:** FIX (F3 first). Then PLAYTEST, and the next FEATURE takes P5, P6 and P7, which Nate approved on Dec 31
- The branch `loop/wip` holds nothing new (it's all in `main`). Force-pushing over it was refused on Jan 1: use a new branch name for unfinished work

- **Next QA round:** 3 (`docs/qa/round-3-plan.md`)
- **Next playtest theme:** 2, the replay (the list is in `sessions/playtest.md`)
- **Next REVIEW:** before cycle 5's TEST
- **Live build:** Nate deployed `8fc5a7e` on Dec 30 (the tag `live`), so F1 and F2 are on it. Since then `main` has the end vote's second ask and the phone's
  map tap (playtest 1); the tap is worth a deploy, and the board asks. Jan 1 adds P1 to P4.

## Log (newest first; keep 20, REVIEW trims the rest)

| Date | Cycle | Step | Result | Last commit |
| --- | --- | --- | --- | --- |
| Jan 1 | 1 | FEATURE | P2, P1, P3 and P4 built and reviewed by a fresh agent. Nate's yes to P5 to P10 recorded. P12 added for him. The start-up bundle is 399.5 KB of 401.4 (the end screen's styles moved out), room for P6 | the commits after `8bed2eb` |
| Dec 31 | 1 | PLAYTEST | F1 and F2 hold; two breaks fixed (asking twice for the end vote, taps that went through the map). First scorecard; weakest: the first game, clarity, the phone. P5 to P11 sent to Nate; F8 to F11 added | the commits after `a14a09b` |
| Dec 30 | 1 | (with Nate) | The build board made; his deploy stopped on tests starved for time, fixed; his board answers recorded (P3, P4, sign-in in a month) | the commit after `eb31357` |
| Dec 30 | 1 | FIX | F2 done: memory flat (109 MB at turn 16, was 916), a first visit 3.2 MB (was 11.2), the lobby on its side, keyboard scrolling. F7 added | `561781c` and the docs after it |
| Dec 29 | 1 | FIX | F1 done: no turn limit online, ending on points by vote, the alarm retry. P2 added for Nate | `d76ec56` and the docs after it |
| Dec 28 | 1 | (set up) | The loop written and scheduled | this one |
