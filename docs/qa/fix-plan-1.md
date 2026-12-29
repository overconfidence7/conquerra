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
3. **QA-1c (cloud): Nate's three calls** (`docs/prompts/qa-session-1c.md`): personal details out of the docs, no turn
   limit online with an end-by-agreement vote, and a lighter first visit.
4. **QA round 2 (cloud)** (`round-2-plan.md`): every round-1 check again as a regression, then the deeper plan.
5. Then the launch plan as before: session 36 (sign-in) on Nate's computer, 37, 38.

## Where each finding goes

| Finding | What | Home | Done when | Done |
| --- | --- | --- | --- | --- |
| QA1-23 | one junk order freezes a table | QA-1a part 1 | C6 passes in the main suite; a test for every order kind with each field missing; the alarm never throws | `d05fd70` |
| QA1-24 | missing deal terms void everyone's turn | QA-1a part 1 | terms checked when offered; a throwing seat loses only its own orders, and is told | `d05fd70` |
| QA1-01 | NaN gold, purse or troops from an order | QA-1a part 1 | A1 and C2 pass and live in the main suite; the three standard-fog checks unchanged | `d05fd70` |
| QA1-02 | the repository is public | **Nate: stays public**; QA-1c part 1 takes his email and the account details out of the docs | no personal address or account id in tracked docs (`wrangler.jsonc` keeps the id) | `e8b2f32` (the Windows user name left: QA2-08) |
| QA1-03 | big tables hit the 60-turn cap | **Nate: no hard limit online**; QA-1c part 2 (end by agreement, a safety cap once only bots are left) | room tests of the vote; single player and standard fog unchanged; game lengths with no cap measured | built Dec 29 (loop F1: `5dfd575`, `d76ec56`) |
| QA1-04 | launch list untouched since Oct 26 | sessions 36 and 37 (as planned) | — | |
| QA1-05 | lookalike names and chat | QA-1a part 2 | C4 passes; a test with each trick character | `a3a2f51` |
| QA1-06 | no nesting limit on orders | QA-1a part 1 | a 6-deep chain is dropped; the page's deepest preset still works | `d05fd70` |
| QA1-07 | raw error text to players | QA-1a part 2 | an unexpected error answers with the voice-guide line; the log keeps the real one | `a3a2f51` |
| QA1-08 | `$` in a name breaks the preview | QA-1a part 2 | a test with `$'`, `$&` and `` $` `` names | `a3a2f51` |
| QA1-09 | Settings off screen on ordinary phones | QA-1b part 1 | every top-bar button inside the screen at 320, 360, 384 and 412, in planning, replay and with purses || `396abd1` |
| QA1-10 | no security headers | QA-1b part 3 | headers in `_headers` and the Worker's HTML; Pixi's strict-page module so no `unsafe-eval`; zero CSP violations in a full headless game || `a16f3a3` |
| QA1-11 | dependency advisories | QA-1a part 3 | `pnpm audit` has no critical or high in packages we can update within their major | `8bdc13a` (10 left, each needs a new major) |
| QA1-12 | 2 players: seat 2 wins more | round 2 (2,000 games, two seeds), then a balance session if real | — | |
| QA1-13 | 12.4 MB first download | **Nate: download what's needed first**; QA-1c part 3 | first-visit MB before and after; offline still works for a map once played | not built (QA-1c stopped): QA2-01, QA-2b |
| QA1-14 | cut emoji | QA-1a part 2 | names and chat cut by code point | `a3a2f51` |
| QA1-15 | the fair line overclaims | QA-1a part 4 (the words) | the line says what it proves; the full record download goes to the "later" list | `4873096` |
| QA1-16 | debug hooks in the shipped page | QA-1a part 4 | hooks only with `?debug` or the labs build; the screenshot scripts pass `?debug` | `4873096` |
| QA1-17 | odd settings accepted quietly | QA-1a part 2 | 400 for wrong types; the page never sends one (a test) | `a3a2f51` |
| QA1-18 | one join counter per address | session 36 (with sign-in, count failed lookups only) | — | |
| QA1-19 | key refetch on unknown key ids | session 36 (Access goes) | — | |
| QA1-20 | keyboard play and markup | QA-1b parts 1 and 2 | a turn played with the keyboard alone in headless Chrome; axe has no serious problems || `396abd1` (markup), `0a6f80c` (keys) |
| QA1-21 | turnReplay from turn 1 | later (replays by link) | — | |
| QA1-22 | (cleared: it was QA1-25) | — | — | |
| QA1-25 | first tap on Lock in lost over the report | QA-1b part 1 | one tap locks in from the report on a phone (headless test) || `396abd1` |
| QA1-26 | reload mid-replay skips that report | QA-1b part 1 | the unseen report opens after Continue || `396abd1` |
| G2 | delete my account, download my data | session 36 (add to its prompt) | — | |
| G3 | browser errors reach nobody | QA-1b part 4 | `/api/oops` logs a capped number of errors per page; a thrown test error shows in `wrangler dev`'s log || `6bfcfb5` |
| G4 | admin view of reports | after 37 | — | |
| G5 | D1 backups never tried | a runbook line now (QA-1a part 4 writes it), a test restore at 36 | — | `4873096` (the runbook line; the test restore waits for 36) |
| G6 | saves only on the device | after 37 | — | |
| G7 | the turn cap isn't told to players | with QA1-03 | — | built Dec 29 (loop F1: `5dfd575`, `d76ec56`) |
| G8 | no support line | 37's front page | — | |

## Nate's answers (Dec 15)
1. The repo: **stay public**, and take his email and the account details out of the docs.
2. The turn cap: **no hard limit online** (a game ends when one House is left or everyone still playing agrees).
3. The first download: **download what's needed first**, the rest as it's used.
