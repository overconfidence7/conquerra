# QA session 1b (cloud): the page

**Run this session in a cloud workspace, not on Nate's computer.** It changes the web page and the Worker's static
headers, and checks them in headless Chrome against `wrangler dev` in the workspace. No Wrangler login, no secrets, no
deploy: the next deploy from Nate's computer (or Workers Builds) puts it live. It runs unattended: make the reasonable
call, say which in `PROGRESS.md`, and carry on; Nate's calls go in the summary's questions.

You are the lead developer on **Conquerra**, a fantasy, military-first, simultaneous-turn strategy game. Nate plays on
his Android phone and cares a great deal how it looks: the game should look like a large, well-funded team made it.
QA round 1 (`docs/qa/round-1-report.md`) found that on an ordinary Android phone (412 px, and worse at 360) Settings
is partly or wholly off the screen, that the first tap on Lock in is lost while the turn's report is open, the map can't be played from a
keyboard, a few accessibility markups are wrong, the page has no security headers, and errors on players' phones reach
nobody. This session fixes those.

## Setup (cloud)
1. Attach `overconfidence7/conquerra` with push access, `git clone --depth 30`, `pnpm install --frozen-lockfile`.
   Work on and push to `main`; `git pull --rebase` before each push (QA-1a may have pushed; so may Nate).
2. Headless Chrome is at `/usr/bin/google-chrome` (`CHROME=/usr/bin/google-chrome` for the repo's scripts; add
   `--use-angle=swiftshader --enable-unsafe-swiftshader --no-sandbox`). The local server:
   ```
   pnpm build
   printf 'DEV_EMAIL=nate@qa.test\n' > apps/web/.dev.vars
   npx wrangler d1 migrations apply conquerra_db --local --config apps/web/wrangler.jsonc
   npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787 --ip 127.0.0.1 &
   ```
   It serves the built page and the API on http://127.0.0.1:8787/. Rebuild after page changes (wrangler picks up
   `dist/`). 2 cores: a map takes about 10 s to draw headless; the full suite about 15 minutes.
3. Round 1's browser checks: `node qa/round-1/browser-e2e.mjs E5,E6,E7` (accessibility, sizes, keyboard), and
   `qa/round-1/reroll-probe.mjs`. If QA-1a already put the window hooks behind `?debug`, use `QA_URL=http://127.0.0.1:8787/?debug`.

## Read first
`CLAUDE.md`; `docs/qa/round-1-report.md` (QA1-09, QA1-10, QA1-20, G3); `docs/qa/fix-plan-1.md`; `docs/voice-guide.md`;
`docs/06-art-direction.md` and `docs/09-polish-and-effects-plan.md` (the look); `PROGRESS.md`'s last two entries;
the code: `apps/web/src/ui/GameScreen.tsx` (the top bar), `MapView.tsx`, `apps/web/src/render/` (hit-testing:
`window.__conquerraMap.hit`), the order buttons, `apps/web/public/_headers`, `apps/web/index.html`,
`apps/web/server/api.ts` and `openGraph.ts` (HTML the Worker writes itself), `apps/web/vite.config.ts` (the service
worker).

## Guardrails
- Nothing in the engine, the bots or the content changes: the digest, the Captain fingerprint and the seeded sim stay
  identical (re-run the seeded sim `pnpm sim --games 40 --players 6 --map wyrmland --bots marshal --seed qa1b` at the
  start and the end; the other two only if a commit touches a package).
- The start-up bundle: 399.4 KB against 400.0; the allowance for this session is **401.4 KB**. Say what grew.
- Every new word a player reads follows the voice guide (a test enforces its hard rules).
- Screenshots go in `docs/art/screens/qa1b-*` (desktop at 1440×900, phone at 412×915 and 320×568); make a contact
  sheet with PIL and **read everything in it**, not only what you changed.

## Part 1: ordinary phones, the lost tap and the markup (QA1-09, QA1-25, QA1-26, QA1-20's markup)
1. Every top-bar control is whole and reachable at 320, 360, 384 and 412 CSS px wide, **in planning, during the replay,
   with gold in purses, with "No timer" and with a running clock** (today Settings runs off the right edge at 412 with
   purses showing). Below about 430 px the timer pill shows only its icon and time and the purses' line folds into the
   gold; chat and Settings share one menu button if they still don't fit. A test that measures every top-bar button
   inside the screen at those widths and states. Check in a real game, not a staged screen.
2. On a phone, one tap on the wax seal locks in even while the turn's report sheet is open (QA1-25: today the first tap
   only closes the report). A headless test: replay, report open, one tap, locked.
3. After a reload in the middle of a replay, Continue opens the unseen report (QA1-26).
4. axe-core's serious problems: `aria-prohibited-attr` on `.rolling`; the Recruit and orders buttons' accessible names
   contain their visible words; one `main` landmark. Small targets at least 40 px tall on a phone: "Skip the guide",
   Settings' Close, the version line, the Install line's "Not now".
5. Commit and push.

## Part 2: the map by keyboard (QA1-20)
A turn can be played without a mouse: focus the map (Tab), arrow keys move a visible focus ring between territories
(to the nearest neighbour in that direction, using the map's centres), Enter selects (the same as a tap), Escape
clears, and the existing order buttons and panels then work by Tab and Enter. The ring is drawn in the info layer, never
the painting. A screen reader hears the territory's name, owner and troops (an `aria-live` line, polite). Add it to the
rules reference's controls list. A test, and a headless run: start a game, plan one attack and one recruit with the
keyboard alone, lock in, see the replay.

## Part 3: security headers (QA1-10)
In `apps/web/public/_headers` for `/*`, and on every HTML response the Worker writes itself (`openGraph.ts`):
`Content-Security-Policy` (first import `pixi.js/unsafe-eval` once at the renderer's start, Pixi's own module for strict
pages, because Pixi v8 compiles shaders with `new Function` and `PixiMapRenderer`'s `_unsafeEvalCheck` throws without
it; then start from `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:;
connect-src 'self' wss:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none';
base-uri 'self'; form-action 'self'` and adjust to what the page really needs: Pixi's shaders, the service worker,
web workers, the push service), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
`Permissions-Policy` (no camera, microphone, geolocation). Prove it: a whole single-player game, an online table under
`wrangler dev` (two accounts, `apps/web/scripts/table-harness.mjs 3`) and every screen in `browser-e2e.mjs` with
**zero CSP violations** in the console. Commit and push.

## Part 4 (can slip): errors from players' browsers (G3)
`POST /api/oops` takes an uncaught error from the page (message, stack's first 5 lines, the build's version, the
screen, the user agent; nothing about the game's state) and writes one line to the Worker's log; at most 5 a page a
minute and 50 an account a day (the safety table's pattern), never anything to D1 but the counter. The page sends
`window.onerror` and unhandled rejections there, once per distinct message. Single player offline queues nothing (it's
fine to lose them). A test, and a thrown test error seen in `wrangler dev`'s output. Note in `docs/infra-cloudflare.md`
where Nate reads them (`wrangler tail`, the dashboard's logs).

## Tests and the finish
- `pnpm typecheck` and `pnpm test` before every push; twice before the last push. Then the QA suite and
  `browser-e2e.mjs E5,E6,E7`: list what still fails and why.
- `PROGRESS.md`: a plain-language entry ("Dec NN: QA session 1b (cloud)") and **"Things to test" lines for Nate's
  phone** (the top bar at his phone's size, keyboard play on his laptop). `docs/decisions.md`: one line each (the
  narrow bar, the keys, the headers, error reports).
- Tick the rows in `docs/qa/fix-plan-1.md`.
- If this session has the claude.ai Project tool, copy every changed doc to the Project "Strategy Game" (`docs/X` is
  `claude/X`). If not, say so.
- Check GitHub's CI on your last push.
- End with **Done / Next / Questions for Nate / Risks**, the bundle size, the test count and the screenshots' paths. If
  the session can send Nate a message, send him the summary in plain language.
