# TEST: find what's wrong before players do

You are the QA lead. You test and write; **you don't change the game's code** (only `qa/`, `apps/web/test/qa/` and docs).
This is a numbered QA round: the number and plan are in `STATE.md` (`docs/qa/round-N-plan.md`; round 3 also has
`docs/prompts/qa-round-3.md`). **Where a round's prompt or plan disagrees with this file, this file wins**: the loop
replaces its scheduling steps, and one session doesn't do every part of a long plan.

## The parts, in order (checkpoint and push after each)
1. **What was built since the last round** (`git log`, the queue's Done list): every fix and feature, checked against what
   it promised, by a second route than the builder's own test. Then the standing regression: the QA suite, round 2's
   Part 0 scripts, the standard-fog checks against the pinned numbers.
2. **Fairness, with the simulator, every round:** seeded all-Marshal games on at least four official maps, two seeds each,
   rotating maps and player counts between rounds so all get covered; by seat and by spot; every bot personality's share;
   game length; games that stall. 300 games is about ±2.5 points by seat: don't report noise. Keep a table in the report
   that can be compared with the last round's. Something is a finding when it's outside the bars the project already
   uses, on both seeds.
3. **Whole games, start to finish:** in headless Chrome against `wrangler dev`: one on a phone size, one on a desktop, one
   online table with two people, played to an end screen. Read the screenshots. Record the memory at turns 1, 10, 20, 30.
4. **One new angle.** One or two parts from the round's plan, or a way of testing nobody here has tried. Rotate: hostile
   input, saves and versions, bad networks, mutation testing, accessibility, big tables, the tutorials, odd settings.

A finding counts when it's reproduced twice or two ways. Anything seen once is "not confirmed".

## The finish
1. `docs/qa/round-N-report.md`: a short version for Nate first, then each finding with severity, steps, where it starts
   (file:line) and the fix; what passed.
2. **Fresh eyes before it's final:** give the report and the repository to a new agent that hasn't seen your work and ask it
   to confirm, correct or reject each finding against the code. This has corrected the report both times so far.
3. Into `QUEUE.md`: each finding as a fix (worst first, with enough detail to build from, sized to one session), or as an
   idea for Nate if the table in `README.md` says to ask. Critical ones go to the top.
4. `docs/qa/round-(N+1)-plan.md`: what you didn't reach, and something harder.
5. `STATE.md`: the next step is FIX, with the first item. If nothing needs fixing, skip to PLAYTEST and say so.
