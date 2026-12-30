# The loop's bookmark

*Read first, updated at every checkpoint. How it works: `README.md`.*

- **Status:** running (Dec 30, 11:40 UTC)
- **Cycle:** 1
- **Step:** FIX (the second of cycle 1's two)
- **Item:** F2 in `QUEUE.md`
- **Sessions started on this step:** 1 (this FIX is the second and last of cycle 1)
- **Last checkpoint:** Dec 30, 12:00 UTC: F2 part 1 (memory) done: 80 MB at turn 20, flat from turn 5. The layer was the Houses' borders
  (`realms.ts`): each capture retraced them and the old ones' drawing data stayed. Proof: `node qa/round-2/layer-probe.mjs 20 marshal skip`
- **Next action:** F2 part 2 (the lighter first visit: `apps/web/vite.config.ts`), then part 3 (the lobby on its side, the report by keyboard)
- **Next step after this one:** PLAYTEST (theme 1)

**The first lap is different.** Two high findings from round 2 hurt every long game, so cycle 1 has two FIX sessions (F1, then
F2) before its first PLAYTEST. Then FEATURE, then cycle 2 begins at TEST (QA round 3). Delete this paragraph when cycle 2
starts.

- **Next QA round:** 3 (`docs/qa/round-3-plan.md`)
- **Next playtest theme:** 1 (the list is in `sessions/playtest.md`)
- **Next REVIEW:** before cycle 5's TEST
- **Live build:** Nate deployed `d3f58c3` on Dec 29 (the tag `live`): everything up to Dec 28, so QA sessions 1a and 1b's fixes are on
  it. F1 (Dec 29) isn't yet.

## Log (newest first; keep 20, REVIEW trims the rest)

| Date | Cycle | Step | Result | Last commit |
| --- | --- | --- | --- | --- |
| Dec 29 | 1 | FIX | F1 done: no turn limit online, ending on points by vote, the alarm retry. P2 added for Nate | `d76ec56` and the docs after it |
| Dec 28 | 1 | (set up) | The loop written and scheduled | this one |
