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
   first (a long game on a phone), then Nate's call 3 (carried over), then QA2-07 and QA2-11.
3. **QA-2c (cloud): the tests the engine is missing, the rules reference's numbers** (`qa-session-2c.md`): QA2-06,
   QA2-05, QA2-08.
4. **QA-2d (cloud): fair two-player games** (`qa-session-2d.md`): QA2-03 and QA1-12. Nate's decision 3 can move it.
5. **QA round 3 (cloud)** (`round-3-plan.md`, `docs/prompts/qa-round-3.md`).
6. Then the launch plan as before: session 36 (sign-in) on Nate's computer, 37, 38.

## Where each finding goes

| Finding | What | Home | Done when | Done |
| --- | --- | --- | --- | --- |
| QA2-01 | calls 2 and 3 never built | QA-2a (call 2), QA-2b (call 3) | an online table runs past turn 60 and ends by a vote; the first visit's cache holds only the start-up files | call 2 done Dec 29 (loop F1: `5dfd575`, `d76ec56`); call 3 done Dec 30 (loop F2: `aab793d`) |
| QA2-02 | the page's memory grows every turn | QA-2b part 1 | the growing layer found and fixed; E1's heap within 30 MB from turn 5 to turn 20; a unit test on the destroy helper | done Dec 30 (loop F2: `e17d299`, `561781c`; E1: 104 MB at turn 6, 109 at turn 16) |
| QA2-03 | two-player games decided by the start | QA-2d (Nate's decision 3) | by seat and by spot within 55% on every official map at 2 players, 2,000 games | |
| QA2-04 | Houses colour-blind players can't tell apart | **Nate's decision 4**, then a polish session | the first ten Houses at least 10 apart under all three simulations, or patterns on the land | |
| QA2-05 | thirteen stale numbers in the rules reference | QA-2c part 3 | the doc fixed; its checks in the main suite | |
| QA2-06 | tests the engine is missing | QA-2c parts 1 and 2 | every surviving mutant killed or explained; a test for each rule listed | |
| QA2-07 | the lobby on its side: two buttons overlap | QA-2b part 3 | E6 passes | done Dec 30 (loop F2: `aab793d`) |
| QA2-08 | the Windows user name in docs | QA-2c part 3 (Nate's decision 5 can stop it) | "the project folder" in the docs | |
| QA2-09 | an alarm that fails before loading isn't set again | QA-2a part 3 | a room test with a store that throws once | done Dec 29 (loop F1: `5dfd575`, `d76ec56`) |
| QA2-10 | turnReplay from turn 1 (QA1-21) | later (replays by link), as round 1 planned | — | |
| QA2-11 | the turn's report can't be scrolled by keyboard | QA-2b part 3 | axe clean on the report, Cards and the Chronicle | done Dec 30 (loop F2: `aab793d`) |
| QA1-03, G7 | the cap told to players | with QA2-01 (QA-2a) | | done Dec 29 (loop F1: `5dfd575`, `d76ec56`) |
| QA1-12 | 2 players: seat 2 wins more | with QA2-03 (QA-2d) | | |
| QA1-13 | 12.4 MB first visit | with QA2-01 (QA-2b) | | done Dec 30 (loop F2: `aab793d`) |
| QA1-04, 18, 19, G1, G2, G8 | the launch list, sign-in's counters and keys, delete my account | sessions 36 and 37 (as planned) | — | |
| G4, G6 | admin view, saves on the device | after 37 | — | |
| G9 | nobody knows when a cloud run stops early | every cloud prompt from now on (done in 2a to 2d and round 3's) | the PROGRESS line first | |
| G10 | no colour-blind setting | with QA2-04 | | |

## Nate's decisions
Each with the recommended option first. Once booked, nothing waits on them: each session does the
recommended option unless `docs/decisions.md` (or the session's prompt) has Nate's other answer by the time it runs.
Decision 4 is the exception: it goes to a later polish session once Nate picks.

1. **The fix sessions' schedule.** A scheduled run can't create scheduled tasks without Nate's say-so, so round 2
   couldn't book them. (a) Book QA-2a to 2d and round 3 one a night, Dec 18 to Dec 22 at 9:43 PM Eastern (recommended:
   none needs his computer; reply "schedule them" in round 2's conversation, or paste the prompts below into new
   scheduled tasks); (b) book only 2a and 2b now and hold the rest; (c) hold them all until after session 36.
2. **The bots' negotiating order** (QA2-03's seat effect). (a) Make it fair in QA-2d (who proposes first rotates each
   turn), knowing it moves the standard-fog numbers once and every balance number a little (recommended: it only
   changes how bots deal with each other, and every "by seat" result since session 14 carries the tilt); (b) leave it.
3. **Two-player fairness** (QA2-03). (a) QA-2d searches fairer two-player starts on every official map now, before
   launch (recommended: one-on-one is how friends will try the game); (b) after launch; (c) don't fix the starts,
   but have the lobby suggest 3 or more players.
4. **Colour-blind players** (QA2-04). (a) A "colour-blind friendly" switch in Settings that draws each House's pattern
   on its land and moves the closest colours apart (recommended: the look Nate chose stays as it is for everyone else);
   (b) faint patterns on the land for everyone; (c) leave it (the patterns on the pills at the middle zoom are enough).
5. **The Windows user name in 69 docs** (QA2-08). (a) Replace it with "the project folder" in QA-2c (recommended:
   it follows his Dec 15 call); (b) leave it.

## The scheduled tasks' prompts (to book them)
One-time cloud tasks, each in a fresh session, push notification on. Dates at 9:43 PM Eastern: QA-2a Dec 18, QA-2b
Dec 19, QA-2c Dec 20, QA-2d Dec 21, round 3 Dec 22. Each prompt is the same but for its name and file:

> You are running QA session **2a** for Conquerra, Nate Kurtz's online strategy game. Nate asked on Dec 15, 2026 for a
> test-fix-retest loop that runs entirely in cloud sessions; QA round 2 (Dec 17) wrote this session's prompt. Nobody is
> watching this run: never ask questions or wait for input; make the reasonable call, write down which, and carry on.
> 1. Attach the GitHub repository overconfidence7/conquerra with push access (add_repo), then clone it as the tool
> instructs but with `--depth 30`, and run `pnpm install --frozen-lockfile` in it.
> 2. Read **`docs/prompts/qa-session-2a.md`** in the repository and do exactly what it says, part by part, committing
> and pushing to main after each part (git pull --rebase before each push). Write the one-line PROGRESS.md entry and
> push it after the first part, as the prompt says, so a run that stops early leaves a trace.
> 3. Do not deploy anything, do not touch Cloudflare, secrets or Nate's computer. If a part runs out of time, stop at a
> part boundary, push, and note where you stopped in PROGRESS.md.
> 4. Finish with a push notification to Nate (PushNotification, under 200 characters, plain words) saying what got done
> and what's left, and a final reply in the prompt's Done / Next / Questions for Nate / Risks format.

For 2b, 2c and 2d, change the session's name and the file (`qa-session-2b.md`, `2c`, `2d`). For round 3: "You are
running **QA round 3** … Read `docs/prompts/qa-round-3.md` … do what it says: the plan is `docs/qa/round-3-plan.md`,
starting with Part 0 … before the report is final, have a fresh agent that hasn't seen your work check each finding
against the code … write the round-3 report, the next fix plan and fix-session prompts, and the round-4 plan … finish
with a push notification to Nate (what got better since round 2 and the worst new problem) and a plain-language final
reply with his decisions as multiple choice, recommended option first."
