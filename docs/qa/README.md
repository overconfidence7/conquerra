# QA rounds

Independent test rounds for Conquerra, run in the cloud (no need for Nate's computer). Each round tries ways of
testing the game that the sessions and their reviews don't already use, writes down every problem it finds with
steps to see it again, and ends with a fix plan and a harder plan for the next round.

| Round | Plan | Report | Fixes | Next |
| --- | --- | --- | --- | --- |
| 1 (Dec 15) | `round-1-plan.md` | `round-1-report.md` | `fix-plan-1.md` (`docs/prompts/qa-session-1a.md`, `1b`, `1c`) | `round-2-plan.md` (`docs/prompts/qa-round-2.md`) |
| 2 (Dec 17) | `round-2-plan.md` | `round-2-report.md` | `fix-plan-2.md` (`docs/prompts/qa-session-2a.md`, `2b`, `2c`, `2d`) | `round-3-plan.md` (`docs/prompts/qa-round-3.md`) |

**From Dec 28, rounds run inside the daily loop** (`docs/loop/README.md`): its TEST step is the next numbered round, and
findings go to `docs/loop/QUEUE.md`. No separate fix sessions are scheduled.

## Running round 1's checks yourself (any Linux box or a cloud session)

```
pnpm install --frozen-lockfile
pnpm build
printf 'DEV_EMAIL=nate@qa.test\n' > apps/web/.dev.vars
npx wrangler d1 migrations apply conquerra_db --local --config apps/web/wrangler.jsonc
npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787 &     # serves dist/ and the API, local D1 and rooms

npx vitest run --config qa/vitest.qa.config.ts          # tracks A (engine) and C (room): apps/web/test/qa/*.qa.ts
node qa/round-1/api-abuse.mjs                            # track D: the Worker and a live room (about 5 minutes)
node qa/round-1/room-restart.mjs before && (restart wrangler) && node qa/round-1/room-restart.mjs after
node qa/round-1/browser-e2e.mjs E1,E2,E3,E4,E5,E6,E7    # track E: headless Chrome (CHROME=/path/to/chrome)
node qa/round-1/reroll-probe.mjs R,L                     # track E follow-ups
node qa/round-1/propose-poison.mjs                       # QA1-23 on workerd (about 7 minutes)
node qa/round-1/phone-lockin-probe.mjs; node qa/round-1/topbar-probe.mjs   # QA1-25, QA1-09
qa/round-1/soak.sh                                       # track B: odd tables in the simulator
```

The QA suite is kept out of `pnpm test` on purpose: its tests are written to find problems, so some fail until the
problem is fixed. When a fix lands, the fixing session moves the matching QA test (or a smaller copy of it) into the
main suite so it can't come back.

Evidence from round 1 (logs, small screenshots, the simulator's output) is in `qa/round-1/out/`.

Round 2's scripts (the fuzzer, coverage and mutation testing, single player against the room, a table day on
`wrangler dev`, a slow phone, the memory probes, the visual pass, colour blindness, two-player balance) and how to
set them up: `qa/round-2/README.md`; their evidence is in `qa/round-2/out/`. To stop `wrangler dev` cleanly, match its
real command line (`pkill -f "[w]rangler.js dev"`, then the `workerd` processes): `pkill -f "wrangler dev"` doesn't, and
leaves two servers on one local storage.
