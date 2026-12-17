# QA round 2: the scripts

The report is `docs/qa/round-2-report.md`; the plan `docs/qa/round-2-plan.md`. Evidence is in `out/`.

## Setup (once per workspace)
```
pnpm install --frozen-lockfile && pnpm build
ln -sfn ../apps/web/node_modules qa/node_modules        # so scripts under qa/ can import @conquerra/* (not committed)
mkdir -p ~/scratch && cd ~/scratch && npm init -y && npm i axe-core@4.10.2 c8@10.1.3 @stryker-mutator/core@8.7.1 \
  @stryker-mutator/vitest-runner@8.7.1 typescript@5.7.3 @vitest/coverage-v8@3.2.7 vitest@3.2.7 cspell@8.17.1 source-map@0.7.4
cd - && mkdir -p node_modules/@vitest && ln -sfn ~/scratch/node_modules/@vitest/coverage-v8 node_modules/@vitest/coverage-v8
printf 'DEV_EMAIL=nate@qa.test\n' > apps/web/.dev.vars
npx wrangler d1 migrations apply conquerra_db --local --config apps/web/wrangler.jsonc
env -u HTTP_PROXY -u HTTPS_PROXY npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787 &
```
(The paths in the scripts assume `/home/claude/scratch`; set `AXE=`, `C8=` or edit `stryker/stryker.config.json`'s
`plugins` for another place. Anything that talks to 127.0.0.1 needs `HTTP_PROXY`/`HTTPS_PROXY` unset.)

## Part 0: regression
- `qa/round-2/p0-run.sh room|browser|all`: round 1's room checks (`api-abuse.mjs` as round 2's copy, `room-restart.mjs`
  both halves around a restart, `propose-poison.mjs`) and browser checks (`browser-e2e.mjs` E1 to E7, `reroll-probe.mjs`).
- The QA suite: `npx vitest run --config qa/vitest.qa.config.ts`.
- Standard fog: the digest, the Captain fingerprint and the seeded sim (`docs/prompts/orchestrator-13.md`).

## Part 1: test the tests
- `npx tsx qa/round-2/fuzz-orders.ts <games> <seed>`: the grammar fuzzer (exit 1 on any failure).
- `qa/round-2/fuzz-coverage.sh 4 15 50 150`: the fuzzer under c8, coverage at each size (`out/fuzz-coverage.txt`).
- The engine's own tests under coverage: `npx vitest run packages/engine --coverage.enabled --coverage.provider=v8
  --coverage.include='packages/engine/src/**' --coverage.reporter=json --coverage.reportsDirectory=qa/round-2/out/cov-engine-tests`.
- `node qa/round-2/uncovered-union.mjs <tests' coverage-final.json> <fuzzer's coverage-final.json>` (gunzip the
  committed `.json.gz` first): the branches neither reaches.
- `node ~/scratch/node_modules/@stryker-mutator/core/bin/stryker.js run qa/round-2/stryker/stryker.config.json`:
  mutation testing on `combat`, `economy`, `walls` (58 minutes on 2 cores; `stryker-survivors.txt` lists what lived).

## Part 2: do the two ways agree
- `apps/web/test/qa/parity.qa.ts`: single player against the room, state by state.
- `npx tsx qa/round-2/docs-vs-code.ts`: the rules reference's numbers against `rules.json` and the code.

## Part 3: a table under stress
- `apps/web/test/qa/table-stress.qa.ts`: S1 the deadline race (60 turns), S2 the cost of a 20-seat random 400.
- `node qa/round-2/table-day.mjs` (on wrangler dev): two tabs, a dropped socket, a pause voted down, a last-second
  deal, a person away; `RESTART=1` adds T6, a restart while paused (it restarts wrangler dev).

## Part 4: a slow phone
- `node qa/round-2/slow-phone.mjs F1,F2,F3,F4`: first and second visit, map draw, replay frames, memory over 40 turns.
- `node qa/round-2/heap-sampling.mjs <turns>`: what memory is kept and which code made it (serve a `vite build
  --sourcemap` build to map the frames back: `QA_URL=`).

## Part 5: what a person sees
- `node qa/round-2/visual-pass.mjs`: each screen at 412, 360, 320 and 1440, axe, layout checks, contact sheets.
- `node qa/round-2/house-colours.mjs`: the Houses under three kinds of colour blindness, two simulations.
- `apps/web/test/qa/voice-server.qa.ts`: the Worker's sentences through the voice checks.

## Part 6: balance
- `npx tsx apps/sim/scripts/s30-sims.ts <map>:2 1000 --fog on --seed qa2a|qa2b` (by seat and by spot), and the
  `pnpm sim` lines in `out/p6-*.log`'s first lines.
