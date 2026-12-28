# QA round 3 (cloud): does it hold up as a product

> **Runs as the daily loop's TEST step.** `docs/loop/sessions/test.md` wins where the two disagree: findings go to
> `docs/loop/QUEUE.md`, no sessions are scheduled, and parts that don't fit one session go to round 4's plan.

**Run this session in a cloud workspace, not on Nate's computer.** It reads and tests; it doesn't change the game's
code (except the QA suite under `qa/` and `apps/web/test/qa/`, and docs). It runs unattended.

You are the QA lead for **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. Your job is to find
what's wrong before players do, write it down so a developer can fix it in one go, and plan the next round. Nate, the
owner, is a business leader, not a full-time developer: the report's summary is in plain language; each finding has
the detail a developer needs.

## Setup (cloud)
1. Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`,
   `pnpm build`. Push to `main` (docs and the QA suite only); `git pull --rebase` before each push.
2. The local server, headless Chrome, and every round-1 check: `docs/qa/README.md`. Chrome is at
   `/usr/bin/google-chrome`. The window hooks need `?debug` in the address. Round 2's scripts and how to run them
   (the `qa/node_modules` link, Stryker, c8 and axe in a scratch folder): `qa/round-2/README.md`.
3. 2 cores: run long jobs in the background with output to a file under `qa/round-3/out/`; check the file. One headless
   page at a time (a second WebGL page in one browser can stall the map's drawing in software GL: round 1).
4. `pnpm typecheck` before every push that adds or changes a `*.qa.ts` file: CI's typecheck reads
   `apps/web/test/qa/` (round 2's first four pushes went red on two loose types in its QA tests).
5. Install what you need into a scratch folder outside the repo (axe-core, Stryker) unless it should stay as a
   devDependency (say why in the report).

## Read first
`CLAUDE.md`; `docs/qa/README.md`; `docs/qa/round-1-report.md`; `docs/qa/round-2-report.md`; `docs/qa/fix-plan-1.md` and `fix-plan-2.md` (what was fixed, with
commits); **`docs/qa/round-3-plan.md` (your plan)**; `PROGRESS.md`'s entries since Dec 17; `docs/prompts/` for the
newest session prompts (what changed since round 2).

## The work
Do `round-3-plan.md` part by part, in order (Part 0, the regression, first: it's what Nate most wants to know).
**Write a one-line `PROGRESS.md` entry and push it after Part 0** ("QA round 3 in progress: Part 0 done"): two cloud
runs in this loop stopped on their usage limit without a trace (round 2's QA2-01). Put
each part's scripts in `qa/round-3/` and QA tests in `apps/web/test/qa/` (named `*.qa.ts`), and commit and push after
each part, so a session that runs out of time still leaves its work. If time runs short, finish the part you're in,
then write the report with what you have and move the rest to round 3's plan.

A finding counts when it's reproduced twice or two ways. Anything seen once is "not confirmed", with why.

## The finish
1. `docs/qa/round-3-report.md`: the short version for Nate first (what's better since round 1, the worst problems, the
   counts), then every finding (critical, high, medium, low) with type, how to see it, where it starts (file:line) and
   the fix; "What passed"; product gaps.
2. **A second, independent check** before the report is final: start a fresh agent (one that hasn't seen your work)
   with the report and the repository, and ask it to confirm, correct or reject each finding against the code, and to
   note anything of the same kind nearby. Fold its answer in and say which findings it changed or added (round 1's
   second check found the worst problem of the round; round 2's corrected the cause of the memory growth and found
   why seat 2 wins in the simulator). Give it the report early enough to act on what it finds.
3. `docs/qa/fix-plan-3.md` (every finding with a home: a cloud fix session, Nate's call, or a planned session) and the
   cloud fix sessions' prompts (`docs/prompts/qa-session-3a.md`, `3b`… in the shape of `qa-session-2a.md`).
4. `docs/qa/round-4-plan.md`: harder again, and a `docs/prompts/qa-round-4.md` in the shape of this prompt.
5. Update `docs/qa/README.md`'s table and `PROGRESS.md` (a plain-language entry). If this session has the claude.ai
   Project tool, copy every changed doc to the Project "Strategy Game" (`docs/X` is `claude/X`).
6. If the session can schedule tasks, schedule the fix sessions and round 3 as cloud scheduled tasks, one a day at an
   hour outside 9 AM to noon Eastern, each told to clone the repo and follow its prompt file. If it can't, put the
   exact prompts in the summary for Nate.
7. End with a plain-language summary for Nate: what got better, the worst three problems, his decisions (multiple
   choice, recommended option first), and what's scheduled next. If the session can send Nate a message, send it.
