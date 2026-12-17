# QA session 2d (cloud): fair two-player games

**Run this session in a cloud workspace, not on Nate's computer.** The simulator, the map layouts and their tests:
no Wrangler login, no secrets, no deploy. It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and
carry on. **It changes standard fog at 2 players only**; the 4-player digest must not move.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. QA round 2 (`docs/qa/round-2-report.md`, QA2-03) found
that **two-player games are decided by the start**: among equal Marshals the safer of Wyrmland's two capitals wins
78.5% of 2,000 games, Embervale's more exposed one 58.8%, and on Rootholm, where the spots are near even, **seat 2**
wins 58.5% (Embervale 55.5%, Krakenmere's Captains 62% of 100). Every balance pass so far was at 4 or more players.

## Setup (cloud)
Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`. Work
on `main`; `git pull --rebase` before each push. 2 cores: the sims in the background with output to a file. **Leave a
trail first:** a one-line `PROGRESS.md` entry pushed after Part 1.

## Read first
`CLAUDE.md`; `docs/qa/round-2-report.md` (QA2-03, Part 6); `qa/round-2/out/p6-2p-*.log` and `p6-seat-*.log`;
`docs/prompts/orchestrator-13.md` (the sims and the noise: 300 games is about ±2.5 points by seat); the layout search
of sessions 20b and 34b (`apps/sim/scripts/s34b-layouts.ts`, `s34b-confirm.ts`, `s34b-pin.ts`, and
`docs/sim-results-m3-*.md`, `sim-results-m5-scale.md`); `packages/engine/src/setup.ts` (`layoutFor`, `dealSeats`),
`packages/content/data/maps/layout-versions.json`; `apps/sim/src/runGame.ts` and `packages/bots/src/diplomacy.ts` (who
proposes first: the bots negotiate in seat order).

## Part 1: why seat 2 wins (QA1-12)
The seats are dealt to spots and shuffled every turn (`resolve.ts:812`), yet seat 2 wins more on Rootholm with even
spots. Round 2 started the split (`p6-seat-rootholm-base.log`, `-nodiplomacy.log`, `-nodecks.log`: Rootholm, 2
Marshals, 1,000 games each with diplomacy off, and with the decks, the Fallen and spies off). Find the cause by
switching one thing at a time (who negotiates first, who is dealt which spot, ties broken by player id such as
`(a < b ? -1 : 1)` in `resolve.ts` and `diplomacy.ts`, the bots' memory keys) until seat 1 and seat 2 are within
noise on 2,000 games and two seeds. If the cause is in the engine or the bots, fix it so it doesn't depend on the
seat (the digest at 4 players may move: then it's a real fix, re-pin all three in the same commit and say why).
Commit and push.

## Part 2: the two-player layouts
For each official map at 2 players: by spot on 1,000 all-Marshal games and two seeds; where a spot wins more than 55%,
search a fairer pair the 20b/34b way (move the most uneven spot, keep a move when the gap shrinks, prove on fresh
games, pin only when 5 points fairer) as a new layout version for 2 players, kept with the game (running games keep
theirs). Commit and push per map, with the numbers in `docs/sim-results-m5-two-players.md`.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push. The 4-player digest `dc8962d4f8ba3bc6` and the Captain
  fingerprint `232617a30b1f8b47` unchanged unless Part 1's fix had to move them (then say why, in plain words).
- `PROGRESS.md`, `docs/decisions.md` (the new 2-player layouts), `docs/qa/fix-plan-2.md` (tick QA2-03, QA1-12). Copy
  changed docs to the Project "Strategy Game" if this session has the Project tool.
- End with **Done / Next / Questions for Nate / Risks** and a table: each map at 2 players, by seat and by spot, before
  and after. If the session can send Nate a message, send the summary.
