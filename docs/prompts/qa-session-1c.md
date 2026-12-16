# QA session 1c (cloud): Nate's three calls from QA round 1

**Run this session in a cloud workspace, not on Nate's computer.** Code, tests and docs only: no Wrangler login, no
secrets, no deploy. It runs unattended: make the reasonable call, say which in `PROGRESS.md`, and carry on.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. The owner is
Nate, who directs the project but isn't a full-time developer. After QA round 1 (`docs/qa/round-1-report.md`) he made
three calls on Dec 15 (`docs/decisions.md`):
1. **The repository stays public** (QA1-02); his email address and Cloudflare account details come out of the docs.
2. **No hard turn limit in online games** (QA1-03): an online game ends when one House is left or the people still
   playing agree to end it.
3. **The first visit downloads only what it needs** (QA1-13): the start-up and the map in play first, the rest as it's
   used (today the service worker caches 12.4 MB on a first visit).

## Setup (cloud)
Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`. Push to
`main`; `git pull --rebase` before each push (QA sessions 1a and 1b ran today and pushed). 2 cores: `pnpm test` about
15 minutes, the digest about 8; long jobs in the background, output to a file. Headless Chrome and `wrangler dev
--local`: `docs/qa/README.md` and `docs/prompts/qa-session-1b.md`'s setup.

## Read first
`CLAUDE.md`; `docs/qa/round-1-report.md` (QA1-02, QA1-03, QA1-13); `docs/decisions.md`'s last lines;
`docs/voice-guide.md`; `docs/rules-reference.md` (how a game ends; "Online"); the code: `packages/engine/src/resolve.ts`
(the victory block, `rules.game.maxTurnsHard`), `setup.ts` (settings), `types.ts` (`endReason`), the bots' uses of
`maxTurnsHard` (`packages/bots/src/marshal/leaders.ts`, `plan.ts`), `apps/web/src/host/localGame.ts` and `roomCore.ts`
(the pause vote is the model for a vote), `apps/web/vite.config.ts` (the service worker's precache), the lobby's words.

## Guardrails
- **Single player doesn't change**, and neither does standard fog: the digest `dc8962d4f8ba3bc6`, the Captain
  fingerprint `232617a30b1f8b47` and the seeded sim (`pnpm sim --games 40 --players 6 --map wyrmland --bots marshal
  --seed qa1c`) identical before and after. The cap's default stays 60 everywhere but online games.
- Only `viewFor` leaves the room (`fog-wire.test.ts`). A running online game survives a deploy: games made before this
  session keep their old cap (they pinned their settings); only new tables get the new rule.
- The start-up bundle stays within 2 KB of the last session's number. Every new line a player reads follows the voice
  guide.

## Part 1: personal details out of the docs (call 1)
In every tracked file except `apps/web/wrangler.jsonc`: Nate's personal email address becomes "Nate's Gmail" (in docs)
or an `example.com` address (in tests and code comments, updating what the tests expect); the Cloudflare account's
display name becomes "your Cloudflare account" and its 32-character id is removed from the docs; the Access team domain
and the workers.dev subdomain in docs become generic words. Leave `wrangler.jsonc` as it is (Wrangler needs the account
id to deploy, Cloudflare doesn't treat it as secret, and the Access team domain goes with session 36). Add one line to
`docs/infra-cloudflare.md`: the repository is public on purpose (Nate, Dec 15), so nothing personal or secret goes in
it, and earlier commits still hold the old text (rewriting history isn't worth it). **If a tool in this session refuses
to edit lines that hold the address** (a privacy guard refused it in the session that wrote this prompt), don't work
round it: list the files and lines in the summary for Nate's next session on his computer, and go on to Part 2.
Commit and push.

## Part 2: no turn limit online (call 2)
1. **The engine:** a game setting `turnCap: number | null` (the hard cap, default `rules.game.maxTurnsHard` so nothing
   changes where it isn't set); `null` means no cap. A new end reason `"agreed"`: the game ends on score, ranked as the
   cap ranks today (a tie is a draw). The bots read the cap from the game's settings, not the rules (the Steward's
   planning looks at the turns left; with no cap it plans as for a long game). Tests, and the determinism test.
2. **Online tables:** new tables get `turnCap: null`. A safety net for the room's CPU: once no person is still playing
   (all knocked out or resigned) and the bots play on, the cap comes back at the turn then plus 60. Single player keeps 60.
3. **Ending by agreement:** any person still playing can ask "End the game here, on points?"; everyone still playing
   must say yes within the vote's minute (the pause vote's pattern: one ask a player a turn at most, the table sees who
   said what, a "no" or silence ends it); then the game ends with `"agreed"` and the end screen says so. The bots don't
   vote. Tests through the room (two people and bots: yes and yes ends it, a no or a timeout doesn't, a knocked-out
   person isn't asked).
4. **The words:** the lobby's online card and the rules reference say plainly how an online game ends ("Online games
   have no turn limit. A game ends when one House is left, or when everyone still playing agrees to end it on points.");
   single player's 60-turn line where the rules already state it. Commit and push.
5. Measure: 20 games of a 20-seat blackout table on Rootholm and 20 on a random 400 at 20 seats with `turnCap: null`
   (the sim's `--rules game.maxTurnsHard=1000` or a flag you add): how long they run, and how many never end by turn
   200. Write the numbers in `docs/sim-results-m5-scale.md` and the summary: if bots-only tables stall, the safety net
   matters; if tables with people would run past 100 turns, Nate should know.

## Part 3: a lighter first visit (call 3)
1. The service worker precaches only what the lobby needs to open and start a game: the start-up bundle, the page,
   fonts, the manifest and icons, the lobby's map thumbnails. Everything else (the paintings, sprites, the sound, each
   map's data and art, the lazy chunks) is cached the first time it's used (Workbox `runtimeCaching`, cache-first for
   built files with hashes, stale-while-revalidate for unhashed art), with a size-capped cache so a phone doesn't grow
   without end.
2. Offline still works for what's been used: play one game online-free on Embervale, go offline, reload, start
   another Embervale game. Say in the rules reference's "Install" part that a map plays offline once it's been played
   once.
3. Measure with headless Chrome and an empty profile (`qa/round-1/browser-e2e.mjs E4` prints it): the files and MB the
   first visit stores, before and after; a first game's start time on a phone profile, before and after. Commit and push.

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; twice before the last. The three standard-fog checks at the end.
- `PROGRESS.md`: a plain-language entry ("Dec NN: QA session 1c (cloud)"), with "Things to test" for Nate (end an
  online game by agreement with a friend later; offline after one game on his phone). `docs/decisions.md`: a line for
  each call as built. Tick QA1-02, QA1-03 and QA1-13 in `docs/qa/fix-plan-1.md`.
- If this session has the claude.ai Project tool, copy every changed doc to the Project "Strategy Game" (`docs/X` is
  `claude/X`). If not, say so.
- Check GitHub's CI on your last push.
- End with **Done / Next / Questions for Nate / Risks**, the three standard-fog numbers, the first-visit MB before and
  after, and Part 2's game lengths. If the session can send Nate a message, send him the summary in plain language.
