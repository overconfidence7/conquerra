# QA round 1: the fix plan

Every finding in `round-1-report.md` has a home below: a cloud session, one of Nate's calls, or a session that already
exists in the launch plan. Two cloud sessions do the code work; neither needs Nate's computer, and neither deploys
(the next session on Nate's computer, or Workers Builds once it's connected, puts their work on the preview).

## Order
1. **QA-1a (cloud): the engine's and the server's input checks** (`docs/prompts/qa-session-1a.md`). Scheduled first,
   because QA1-23 lets any player at a table freeze it for everyone, and QA1-01 and QA1-24 come from the same open door.
2. **QA-1b (cloud): the page** (`docs/prompts/qa-session-1b.md`). The top bar on ordinary phones, the lost first tap
   on Lock in, keyboard play on the map, the accessibility markup, security headers, and error reports from players'
   browsers.
3. **QA round 2 (cloud)** (`round-2-plan.md`): every round-1 check again as a regression, then the deeper plan.
4. Then the launch plan as before: session 36 (sign-in) on Nate's computer, 37, 38.

## Where each finding goes

| Finding | What | Home | Done when |
| --- | --- | --- | --- |
| QA1-23 | one junk order freezes a table | QA-1a part 1 | C6 passes in the main suite; a test for every order kind with each field missing; the alarm never throws |
| QA1-24 | missing deal terms void everyone's turn | QA-1a part 1 | terms checked when offered; a throwing seat loses only its own orders, and is told |
| QA1-01 | NaN gold, purse or troops from an order | QA-1a part 1 | A1 and C2 pass and live in the main suite; the three standard-fog checks unchanged |
| QA1-02 | the repository is public | **Nate's call** (question below) | his answer is in `decisions.md` |
| QA1-03 | big tables hit the 60-turn cap | **Nate's call**, then a rules session | his answer; round 2 measures 60 games at 20 seats first |
| QA1-04 | launch list untouched since Oct 26 | sessions 36 and 37 (as planned) | — |
| QA1-05 | lookalike names and chat | QA-1a part 2 | C4 passes; a test with each trick character |
| QA1-06 | no nesting limit on orders | QA-1a part 1 | a 6-deep chain is dropped; the page's deepest preset still works |
| QA1-07 | raw error text to players | QA-1a part 2 | an unexpected error answers with the voice-guide line; the log keeps the real one |
| QA1-08 | `$` in a name breaks the preview | QA-1a part 2 | a test with `$'`, `$&` and `` $` `` names |
| QA1-09 | Settings off screen on ordinary phones | QA-1b part 1 | every top-bar button inside the screen at 320, 360, 384 and 412, in planning, replay and with purses |
| QA1-10 | no security headers | QA-1b part 3 | headers in `_headers` and the Worker's HTML; Pixi's strict-page module so no `unsafe-eval`; zero CSP violations in a full headless game |
| QA1-11 | dependency advisories | QA-1a part 3 | `pnpm audit` has no critical or high in packages we can update within their major |
| QA1-12 | 2 players: seat 2 wins more | round 2 (2,000 games, two seeds), then a balance session if real | — |
| QA1-13 | 12.4 MB first download | **Nate's call** | his answer; QA-1b or a later session does it |
| QA1-14 | cut emoji | QA-1a part 2 | names and chat cut by code point |
| QA1-15 | the fair line overclaims | QA-1a part 4 (the words) | the line says what it proves; the full record download goes to the "later" list |
| QA1-16 | debug hooks in the shipped page | QA-1a part 4 | hooks only with `?debug` or the labs build; the screenshot scripts pass `?debug` |
| QA1-17 | odd settings accepted quietly | QA-1a part 2 | 400 for wrong types; the page never sends one (a test) |
| QA1-18 | one join counter per address | session 36 (with sign-in, count failed lookups only) | — |
| QA1-19 | key refetch on unknown key ids | session 36 (Access goes) | — |
| QA1-20 | keyboard play and markup | QA-1b parts 1 and 2 | a turn played with the keyboard alone in headless Chrome; axe has no serious problems |
| QA1-21 | turnReplay from turn 1 | later (replays by link) | — |
| QA1-22 | (cleared: it was QA1-25) | — | — |
| QA1-25 | first tap on Lock in lost over the report | QA-1b part 1 | one tap locks in from the report on a phone (headless test) |
| QA1-26 | reload mid-replay skips that report | QA-1b part 1 | the unseen report opens after Continue |
| G2 | delete my account, download my data | session 36 (add to its prompt) | — |
| G3 | browser errors reach nobody | QA-1b part 4 | `/api/oops` logs a capped number of errors per page; a thrown test error shows in `wrangler dev`'s log |
| G4 | admin view of reports | after 37 | — |
| G5 | D1 backups never tried | a runbook line now (QA-1a part 4 writes it), a test restore at 36 | — |
| G6 | saves only on the device | after 37 | — |
| G7 | the turn cap isn't told to players | with QA1-03 | — |
| G8 | no support line | 37's front page | — |

## Questions for Nate (to ask in chat)
1. **The repo (QA1-02):** make it private and pay for CI minutes (recommended: GitHub Pro is $4 a month and gives
   3,000), private with CI only on the last push of a session, or keep it public and move your email and the account
   id out of the docs?
2. **The turn cap (QA1-03):** grow it with the table (60, plus 2 a seat past 8: 84 at 20 seats; recommended), keep 60
   and say so in the lobby, or no hard cap online (a game ends when one House is left or everyone agrees)?
3. **The first download (QA1-13):** cache the start-up and the map in play first and the rest as it's used
   (recommended: a first visit downloads a few MB instead of 12), or keep caching everything for offline?
