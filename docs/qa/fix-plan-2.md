# QA round 2: the fix plan

Every finding in `round-2-report.md` has a home below: a cloud session, one of Nate's calls, or a session that already
exists in the launch plan. Four cloud sessions do the work, one a day, then round 3. None needs Nate's computer and none
deploys (the next deploy from Nate's computer, or Workers Builds once it's connected, puts their work on the preview).
Each now writes a `PROGRESS.md` line and pushes it after its first part, so a run that stops early leaves a trace
(QA-1a and QA-1c both stopped on their usage limit; 1c's stop went unnoticed: QA2-01).

## Order
1. **QA-2a (cloud): no turn limit online, and ending by agreement** (`docs/prompts/qa-session-2a.md`): Nate's call 2,
   carried over from QA-1c, and the room's alarm retry (QA2-09).
2. **QA-2b (cloud): the page's memory, a lighter first visit, the lobby on its side** (`qa-session-2b.md`): QA2-02
   first (a long game on a phone), then Nate's call 3 (carried over), then QA2-07.
3. **QA-2c (cloud): the tests the engine is missing, the rules reference's numbers** (`qa-session-2c.md`): QA2-06,
   QA2-05, QA2-08.
4. **QA-2d (cloud): fair two-player games** (`qa-session-2d.md`): QA2-03 and QA1-12. Nate's decision 3 can move it.
5. **QA round 3 (cloud)** (`round-3-plan.md`, `docs/prompts/qa-round-3.md`).
6. Then the launch plan as before: session 36 (sign-in) on Nate's computer, 37, 38.

## Where each finding goes

| Finding | What | Home | Done when | Done |
| --- | --- | --- | --- | --- |
| QA2-01 | calls 2 and 3 never built | QA-2a (call 2), QA-2b (call 3) | an online table runs past turn 60 and ends by a vote; the first visit's cache holds only the start-up files | |
| QA2-02 | the page's memory grows every turn | QA-2b part 1 | the growing layer found and fixed; E1's heap within 30 MB from turn 5 to turn 20; a unit test on the destroy helper | |
| QA2-03 | two-player games decided by the start | QA-2d (Nate's decision 3) | by seat and by spot within 55% on every official map at 2 players, 2,000 games | |
| QA2-04 | Houses colour-blind players can't tell apart | **Nate's decision 4**, then a polish session | the first ten Houses at least 10 apart under all three simulations, or patterns on the land | |
| QA2-05 | thirteen stale numbers in the rules reference | QA-2c part 3 | the doc fixed; its checks in the main suite | |
| QA2-06 | tests the engine is missing | QA-2c parts 1 and 2 | every surviving mutant killed or explained; a test for each rule listed | |
| QA2-07 | the lobby on its side: two buttons overlap | QA-2b part 3 | E6 passes | |
| QA2-08 | the Windows user name in docs | QA-2c part 3 (Nate's decision 5 can stop it) | "the project folder" in the docs | |
| QA2-09 | an alarm that fails before loading isn't set again | QA-2a part 3 | a room test with a store that throws once | |
| QA2-10 | turnReplay from turn 1 (QA1-21) | later (replays by link), as round 1 planned | — | |
| QA1-03, G7 | the cap told to players | with QA2-01 (QA-2a) | | |
| QA1-12 | 2 players: seat 2 wins more | with QA2-03 (QA-2d) | | |
| QA1-13 | 12.4 MB first visit | with QA2-01 (QA-2b) | | |
| QA1-04, 18, 19, G1, G2, G8 | the launch list, sign-in's counters and keys, delete my account | sessions 36 and 37 (as planned) | — | |
| G4, G6 | admin view, saves on the device | after 37 | — | |
| G9 | nobody knows when a cloud run stops early | every cloud prompt from now on (done in 2a to 2d and round 3's) | the PROGRESS line first | |
| G10 | no colour-blind setting | with QA2-04 | | |

## Nate's decisions
TODO-DECISIONS
