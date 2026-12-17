# QA session 2d (cloud): fair two-player games

**Run this session in a cloud workspace, not on Nate's computer.** The simulator, the map layouts and their tests:
no Wrangler login, no secrets, no deploy. It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and
carry on. **Part 1 changes standard fog** (on purpose, re-pinned in the same commit); Part 2 only the 2-player layouts.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. QA round 2 (`docs/qa/round-2-report.md`, QA2-03) found
that **two-player games are decided by the start**: among equal Marshals the safer of Wyrmland's two capitals wins
78.5% of 2,000 games, Embervale's more exposed one 58.8%, and on Rootholm, where the spots are near even, **seat 2**
wins 58.5% in the simulator (the bots' negotiating order: Part 1). Every balance pass so far was at 4 or more players.

## Setup (cloud)
Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`. Work
on `main`; `git pull --rebase` before each push. 2 cores: the sims in the background with output to a file. **Leave a
trail first:** a one-line `PROGRESS.md` entry pushed after Part 1.

## Read first
`CLAUDE.md`; `docs/decisions.md`'s newest lines (Nate's answers to round 2's decisions 2 and 3, in `docs/qa/fix-plan-2.md`: without one, do the recommended option; 2(b) skips Part 1, 3(b) or 3(c) skips Part 2); `docs/qa/round-2-report.md` (QA2-03, Part 6); `qa/round-2/out/p6-2p-*.log` and `p6-seat-*.log`;
`docs/prompts/orchestrator-13.md` (the sims and the noise: 300 games is about ±2.5 points by seat); the layout search
of sessions 20b and 34b (`apps/sim/scripts/s34b-layouts.ts`, `s34b-confirm.ts`, `s34b-pin.ts`, and
`docs/sim-results-m3-*.md`, `sim-results-m5-scale.md`); `packages/engine/src/setup.ts` (`layoutFor`, `dealSeats`),
`packages/content/data/maps/layout-versions.json`; `apps/sim/src/runGame.ts` and `packages/bots/src/diplomacy.ts` (who
proposes first: the bots negotiate in seat order).

## Part 1: the bots' negotiating order (QA1-12)
Round 2 found why seat 2 wins more in the simulator: the bots negotiate in a fixed order
(`packages/bots/src/diplomacy.ts:728-750`); the first proposes, the next only judges, and the `engaged` key (`:724,
734`) stops it making its own offer of the same kind. With diplomacy off, Rootholm's seats even out (48.5 / 51.5 on
1,000 games, against 40.5 / 59.5 with it on: `p6-seat-rootholm-*.log`). Make the order fair: who proposes first
rotates with the game's seeded dice each turn (in `negotiate`, the same for the simulator and `localGame.ts`'s bots),
or offers are gathered from every bot before any is judged. Then 2,000 games and two seeds at 2 players on Rootholm
and Embervale: by seat within noise. **This moves standard fog**: re-pin the digest, the Captain fingerprint and the
seeded sim in the same commit, and say in plain words why. Commit and push.

## Part 2: the two-player layouts
For each official map at 2 players: by spot on 1,000 all-Marshal games and two seeds; where a spot wins more than 55%,
search a fairer pair the 20b/34b way (move the most uneven spot, keep a move when the gap shrinks, prove on fresh
games, pin only when 5 points fairer) as a new layout version for 2 players, kept with the game (running games keep
theirs). Commit and push per map, with the numbers in `docs/sim-results-m5-two-players.md`.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push. Part 1 re-pins the digest (`dc8962d4f8ba3bc6` today), the
  Captain fingerprint (`232617a30b1f8b47`) and the seeded sim, with the reason in plain words; Part 2 then leaves all
  three as Part 1 pinned them (the 2-player layouts aren't in the 4-player digest). Also re-run the by-seat check at 4
  players (`npx tsx apps/sim/scripts/s30-sims.ts embervale:4 1000 --fog on --seed qa2d`) before and after Part 1.
- `PROGRESS.md`, `docs/decisions.md` (the new 2-player layouts), `docs/qa/fix-plan-2.md` (tick QA2-03, QA1-12). Copy
  changed docs to the Project "Strategy Game" if this session has the Project tool.
- End with **Done / Next / Questions for Nate / Risks** and a table: each map at 2 players, by seat and by spot, before
  and after. If the session can send Nate a message, send the summary.
