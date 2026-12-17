# Cloudflare Setup: What Exists and What Conquerra Needs

*Checked in Nate's Cloudflare dashboard, Oct 2, 2026. No changes were made.*

**The repository is public on purpose** (Nate, Dec 15, QA1-02), so nothing personal or secret goes in it: no email addresses, account names, passwords, keys or tokens (secrets go in with `wrangler secret put`). Earlier commits still hold the old text (Nate's Gmail, the account's name and id); rewriting the history isn't worth it. `apps/web/wrangler.jsonc` keeps the account id, because Wrangler needs it to deploy and Cloudflare doesn't treat it as secret.

## What Nate already has

| Item | Current setup | Matters for Conquerra? |
|---|---|---|
| Account | Your Cloudflare account (Wrangler reads its id from `apps/web/wrangler.jsonc`) | Same account |
| Domain | `overconfidenceonline.com`, active, Free plan, DNS on Cloudflare | `conquerra.overconfidenceonline.com` goes here |
| Main site | The domain root and `www` point to a Pages project, `overconfidence-online`, which deploys automatically from GitHub `overconfidence7/overconfidence-online` | A pattern to copy: deploy from GitHub |
| Other apps | Workers **keel** (`keel.` subdomain) and **curse-of-stats** (`curseofstats.` subdomain), deployed with Wrangler, not connected to GitHub | Same subdomain pattern |
| Workers plan | **Free** ($5 Paid is not active) | See "the one cost decision" below |
| Durable Objects | One SQLite-backed namespace in use (curse-of-stats). Works on the Free plan | Our game rooms use the same thing |
| D1 databases | `keel_db`, `curse-of-stats` | We add `conquerra_db` |
| R2 buckets | `keel-files`, `curse-of-stats-assets` (both empty, $0) | We add `conquerra-replays` |
| Zero Trust (Access) | Free plan, team domain `<team>.cloudflareaccess.com`, **Google login already configured**, 1 app (Keel), 2 of 50 seats used | The friends beta reuses this: Google sign-in with zero new setup |
| Email | Email Routing on the domain; Keel sends from `keel@overconfidenceonline.com` | Optional later: "your turn" emails from `conquerra@...` |
| API tokens | None | Needed only if we deploy from GitHub Actions (see below) |

## What Conquerra needs, by milestone

### M1 (engine): nothing.

### M2 (browser alpha vs bots): optional private preview
- The alpha runs entirely in the browser, so it can be hosted as static files at `conquerra.overconfidenceonline.com`, behind Access, so only Nate (and invited friends) can open it, on phone or laptop.
- Cost: $0.
- Setup (built in session 5; see the README, "The private preview"):
  - A Worker `conquerra` serving the built game as static assets (`apps/web/wrangler.jsonc`), deployed with Wrangler from Nate's computer (`pnpm deploy:preview`). Deploying from GitHub waits until M4.
  - No public address: `workers_dev = false`, preview URLs off. Only the custom domain `conquerra.overconfidenceonline.com`.
  - A new Access application "Conquerra" using the existing Google login, allowing only Nate's Gmail, created before the domain goes live. Session duration 1 month, so the installed app doesn't ask to sign in every day.
  - **Done Oct 4:** the Access app "Conquerra" exists (Google sign-in only, instant sign-in, 1 month, policy "Conquerra players" allowing only Nate's email). **Live Oct 4** (deployed in session 6, lock verified by the orchestrator). The Worker's DNS record took over an hour to appear the first time. Update with `pnpm deploy:preview`.
  - **Session 6 (Oct 4):** Wrangler logged in on Nate's computer; the Worker `conquerra` is uploaded (versions `2751944d`, then `095343fd`). Cloudflare confirms: workers.dev address **off**, preview addresses **off**, custom domain `conquerra.overconfidenceonline.com` attached with a certificate. **But the address doesn't answer yet:** the zone's own nameservers have no record for `conquerra` (keel resolves fine), so nobody can open it, which is safe. Next: look in the dashboard (DNS → Records, and Workers → conquerra → Domains & Routes) for why the record is missing, then re-run `pnpm check:preview`.
  - `wrangler deployments list --config apps/web/wrangler.jsonc` works.

### M4 (online with friends): the real backend (built in session 26)
- **Built, session 26 (Oct 13):** the Worker `conquerra` now has a script (`apps/web/server/`): static files as before, plus the online API under `/api` (only `/api/*` runs the Worker's code: `run_worker_first`). Bindings: the Durable Object `GameRoom` (SQLite storage, migration tag `v1`), D1 `conquerra_db` (id `eed2c38b-1ca4-4e45-8b0b-b3c808183a6c`, migrations in `apps/web/migrations/`), the variables `ACCESS_TEAM` (`<team>.cloudflareaccess.com`) and `ACCESS_AUD` (the Conquerra app's AUD tag, in `apps/web/wrangler.jsonc`). Workers Logs on (observability). No R2 yet.
- **Deploy:** `pnpm deploy:preview` runs the tests, builds, applies any new D1 migration (`wrangler d1 migrations apply conquerra_db --remote`), deploys (which creates the Durable Object's storage the first time), and runs the lock check (every page, the API and a real WebSocket must be refused without signing in).
- **Local:** `npx wrangler dev --config apps/web/wrangler.jsonc` (after `pnpm build`), with `DEV_EMAIL=you@example.com` in `apps/web/.dev.vars` (git-ignored, never uploaded) standing in for the sign-in, and `npx wrangler d1 migrations apply conquerra_db --local` once.
- **"Your turn" pushes (session 29):** the room signs each push with its VAPID key. The public half is the variable `VAPID_PUBLIC` in `apps/web/wrangler.jsonc`. The private half is the secret `VAPID_PRIVATE`, set with `wrangler secret put` straight from `node apps/web/scripts/vapid-keys.mjs` (it's never printed or written to a file, and isn't in `.dev.vars`, so a local `wrangler dev` sends no pushes). Making a new pair means every browser turns the setting on again, so only if the private key is lost or leaked. Subscriptions live in D1 (`push_subs`, migration `0004_push.sql`). `npx tsx apps/web/scripts/push-check.ts` sends a test push through Google's real push service to a throwaway Chrome profile (a Chrome window opens for a few seconds) with a throwaway key.
- **Abuse limits (session 34), migration `0005_safety.sql`:** D1 tables `reports` (game, line, reporter, author and the name they had, chat kind, the line's text, reason, words, when: one row a reporter and line), `blocks` (user, blocked, the name they had, when) and `join_hits` (address, minute, count; old minutes cleared as it goes), and an index on `games(host_user, created)` for the daily table cap. **A report's email** goes through the same `send_email` binding to the secret **`REPORTS_TO`** (Nate's address, set with `wrangler secret put REPORTS_TO`; unset, the report is kept in D1 and logged). Plain text, subject "Conquerra report: abuse (Kit)", body: the line, who wrote it (name and email) and when, which chat and game (its map's name), the reason and the reporter's words, who reported it (name and email) and when. Nothing a player typed goes in a header. On the Free plan it reaches only verified addresses, as the turn emails. To list reports: `npx wrangler d1 execute conquerra_db --remote --command "SELECT * FROM reports ORDER BY made DESC"`.
- **Email for long turns (session 29):** the binding `send_email` (`EMAIL`), sending plain text from `conquerra@overconfidenceonline.com` through Email Routing. On the Free plan it delivers only to **destination addresses verified in Nate's account** (Email Routing). Anyone else's fails quietly (logged once). Workers Paid with Email Sending (M5) opens it to anyone; this account's Email Sending answered "Unauthorized" on Oct 15.

#### Nate's steps for M4 (copy-paste simple)
**1. The AUD tag (once, session 26).** The Worker checks every API call's sign-in against the Conquerra Access app's "audience" tag. It isn't a secret (it's inside every sign-in token).
   1. Open https://one.dash.cloudflare.com and pick your Cloudflare account.
   2. Left menu: **Access controls → Applications** (on older layouts: **Access → Applications**).
   3. Find **Conquerra**, click the three dots (or its name), then **Edit** / **Configure**.
   4. Open the **Additional settings** tab, find **Application Audience (AUD) Tag**, and click the copy button next to it. It's a long string of letters and digits.
   5. Paste it to Claude Code (it goes into `apps/web/wrangler.jsonc`, `"ACCESS_AUD"`), or put it there yourself and run `pnpm deploy:preview`.
   Until it's set, the lobby's Online block says "not switched on yet" and single player is unaffected.
   **Done Oct 14:** read from the dashboard (Claude in Chrome, with Nate signed in; nothing changed there) and set in `wrangler.jsonc`. If the Access app is ever made again, its tag changes: repeat these steps.

**2. Deploys from GitHub (Workers Builds, session 26; about 5 minutes, once).** After this, every push to `main` builds, tests and deploys the preview by itself, the way the main site does. The GitHub authorization is yours, so this one is a dashboard job:
   1. Open https://dash.cloudflare.com → **Workers & Pages** → **conquerra** → **Settings** → **Build** → **Connect**.
   2. Choose **GitHub**. If asked, authorize the **Cloudflare Workers and Pages** app for your GitHub account and give it the **overconfidence7/conquerra** repository (only that one is fine).
   3. Pick the repository **overconfidence7/conquerra**, branch **main**.
   4. Fill in, exactly:
      - **Build command:** `pnpm test && pnpm build && node apps/web/scripts/bundle-size.mjs`
      - **Deploy command:** `npx wrangler deploy --config apps/web/wrangler.jsonc && node apps/web/scripts/check-preview.mjs`
      - **Root directory:** `/` (leave it as the top of the repo)
      - **Build variables:** add `NODE_VERSION` = `22`
      - **Build watch paths:** include `*`, exclude `docs/*` and `*.md` (a push that only changes docs then doesn't deploy at all)
      - **API token:** let it create a new one (it can deploy Workers; it can't touch the database, see below)
      - **Builds for non-production branches:** off
   5. **Save and deploy.** The first build takes about 3 minutes. Its log is under **Deployments → View build**. When it's done, open the preview: the version line at the top of the lobby shows the commit it built (for example "0.1.0 · 14 Oct · 0d539f9").
   - **What it doesn't do:** apply a database change. A session that adds a migration (a new file in `apps/web/migrations/`) says so and runs `pnpm deploy:preview` once, which applies it, then deploys. Every other push needs nothing.
   - **The fallback:** `pnpm deploy:preview` from this computer always works, Workers Builds or not.
   - **Session 27:** `pnpm deploy:preview` now stops if anything is uncommitted ("Commit them first"), so the version line at the top of the lobby always names the build that's live. Workers Builds builds from the commit anyway.
   - **Status Oct 14 (session 27): not connected yet.** No push made a deployment; every deploy in session 27 was `pnpm deploy:preview` (it also applied migration `0002_tables.sql`, the tables and invite codes). When you connect it, check the version line after the next push shows that push's commit.
   - **If a build fails:** the preview keeps the last good version (nothing half-deployed). The build log says why; paste it to Claude Code.

**3. Friends (session 27): add a friend to the guest list (about 2 minutes, once per friend).** Someone whose email isn't on the list can't open the preview at all, link or not. The game link only gives a seat at one table; signing in is always Access.
   1. Open https://one.dash.cloudflare.com and pick your Cloudflare account.
   2. Left menu: **Access controls → Applications** (on older layouts: **Access → Applications**).
   3. Find **Conquerra**, click the three dots (or its name), then **Edit** / **Configure**, and open the **Policies** tab.
   4. Click the policy **Conquerra players**, then **Edit**.
   5. Under **Include**, in the **Emails** rule, type the friend's email (the one they sign in to Google with) and press Enter. (If there's no Emails rule yet: **Add include → Selector: Emails**.)
   6. **Save**. It works at once: send them the game link.
   - The first time they open the link, Access's sign-in page asks them to sign in (with the same email you added).
   - Free up to 50 people in all (shared with Keel). To remove someone, delete their email from the same rule.

**4. Email for long turns (session 29): a verified address (about 2 minutes, once per address).** On the Free plan Cloudflare only delivers the game's emails to addresses verified in your account.
   1. Open https://dash.cloudflare.com and pick your Cloudflare account.
   2. Left menu: **Compute → Email Service → Email Routing** (on older layouts: pick the site **overconfidenceonline.com**, then **Email → Email Routing**).
   3. Open **Destination addresses** and click **Add destination address**.
   4. Type the address (for you: Nate's Gmail) and **Save**.
   5. Open the email Cloudflare sends to that address and click its verify link.
   - **Already done for Nate's Gmail** (verified Aug 20, from the routing rule): the session's test email reached your inbox on Oct 15. Repeat these steps for a friend's address when they want turn emails.

#### What M4 needed, as planned
- **Worker** `conquerra`: serves the web app and the API on `conquerra.overconfidenceonline.com`.
- **Durable Object** `GameRoom` (SQLite storage): one per game. Its alarms run the 5-minute timers; WebSockets carry the live replay.
- **D1** `conquerra_db`: users, games, results.
- **R2** `conquerra-replays`: saved replays and map files.
- **Access app** "Conquerra" (Google login, friends' emails). Free up to 50 people in total, shared with Keel.
- **Deploys:** connect the GitHub repo through Cloudflare's built-in Git integration (Workers Builds), the same way the main site deploys. No API tokens to manage. If we ever need GitHub Actions to deploy instead, Nate creates a scoped API token himself and adds it as a GitHub secret.

### M5 (public): changes
- Access is for invited users, not public sign-up. Public launch replaces it with regular Google sign-in inside the app.
- Upgrade to Workers Paid if not already done (see below).
- Stripe for the one-time purchase.

### Session 35: the preview tags' route, and the load test
- **The Worker now runs for the page itself** (`run_worker_first` gains `/` beside `/api/*` and `/assets/*`). A request for `/` from a chat app's crawler (its user agent: Slack, Facebook and Messenger, iMessage, WhatsApp, Discord, Telegram, X, LinkedIn and the like, `server/openGraph.ts`) gets the lobby's HTML with an invite's own title and description when the link is `/?join=<code>` of a table still waiting for players ("Nate invites you to a game of Conquerra on Rootholm, 8 seats."): one D1 lookup and a few string replacements, counted against the address's 10 invite lookups a minute. Any other request for `/` (a person, or a crawler without a live invite) gets the page as before. The lobby's own tags and the 1200 by 630 painting (`/og/conquerra.jpg`, 114 KB) are static.
- **Cloudflare Access answers a crawler first** (a 302 to its sign-in page), so no chat app shows the preview until session 36 retires Access. Tested in `wrangler dev`: `curl -A "Slackbot-LinkExpanding 1.0" "http://127.0.0.1:8787/?join=<code>"` gives the table's tags; a browser's user agent gives the page unchanged.
- **Every visit to `/` is now a Worker request** (a few hundred a day at this size, against 100,000), taking well under a millisecond of CPU.
- **The load test's method:** `apps/web/scripts/load-test-page.js` in a signed-in tab of the preview, `npx wrangler tail conquerra --format json` beside it; see `docs/10-online-plan.md` §9 for the numbers (20 tables, every turn under 0.33 s, the Worker's handlers at most 10 ms, no 1102 or 1027).

### Backups (QA session 1a, product gap G5)
- **D1 keeps its own history: Time Travel.** On Workers Paid it can put the whole database back as it was at any minute of the last 30 days (7 days on the Free plan). Nothing to switch on.
- **The one command** (from the repository's folder, signed in with `npx wrangler login`): `npx wrangler d1 time-travel restore conquerra_db --timestamp=2026-12-01T12:00:00Z` (any time inside the window, in UTC). It replaces everything in the database with that moment's copy, so anything written after it is gone. `npx wrangler d1 time-travel info conquerra_db` shows the bookmark for "now" first, to come back to.
- **The games themselves** live in each game's room (its Durable Object storage), not in D1. D1 holds accounts, tables, the game lists and blocks.
- **Nobody has tried a restore yet.** A test restore, on a copy of the database and never on the real one, belongs to session 36.

### Security headers (QA session 1b, QA1-10)
- **Every response carries them:** `apps/web/public/_headers` for the files Cloudflare serves by itself, and `apps/web/server/securityHeaders.ts` for what the Worker returns (the page at `/`, built files, the invite preview), because `_headers` doesn't reach a Worker's own responses. A test keeps the two the same.
- **The policy:** everything from the game's own address only, no `unsafe-eval` (the map loads Pixi's strict-page module), no framing by other sites, no camera, microphone or location. If a future feature needs something from another address (a font service, an analytics script, an image host), the policy has to name it first, or the browser blocks it and says "Refused to load" in the console.
- **Checked:** `qa/qa1b/csp-check.mjs` (a whole single-player game, an online table) and `qa/round-1/browser-e2e.mjs` show no violations under `wrangler dev`, which sends the real headers. On the preview: `curl -sI https://conquerra.overconfidenceonline.com/` lists them.

### Errors from players' browsers (QA session 1b, product gap G3)
- **What arrives:** an uncaught error on a signed-in player's page (or a promise nobody caught) is posted to `POST /api/oops` once per distinct message: the message, the stack's first 5 lines, the build ("0.1.0 · 16 Dec · abc1234"), the screen (lobby, game, table, over) and the browser's user agent. Nothing of the game. The Worker writes it as one log line starting `oops {`. At most 5 a page a minute and 50 an account a day; D1 keeps only those counters (`oops_hits`, migration `0006_oops.sql`, applied by `pnpm deploy:preview` like the others), never the error. Single player offline sends nothing.
- **Where Nate reads them:** live, from the repository's folder: `npx wrangler tail conquerra --format pretty --search oops` (signed in with `npx wrangler login`). Afterwards: the Cloudflare dashboard, Workers & Pages, `conquerra`, **Logs** (Workers Logs is on), search for `oops`. Workers Logs keeps 3 days on the Free plan and 7 on Workers Paid.
- **Locally:** under `wrangler dev`, the line shows in the terminal that runs it.

## The one cost decision: Workers Paid ($5/month). Not needed for M4 (corrected Oct 13)
- The Free plan's real limit is **10 ms of CPU per request on the Worker itself**. Resolving a turn with the bots planning takes 15 to 40 ms, so the Oct 2 note assumed the upgrade at the start of M4.
- **Checked Oct 13 against Cloudflare's limits pages:** a **Durable Object gets 30 seconds of CPU per request on the Free plan too** (an HTTP request, a WebSocket message or an alarm each reset it). The game room is a Durable Object, and all the heavy work (the engine, the bots) happens inside it. The Worker's own handlers (checking the Access sign-in, opening the room) take well under a millisecond.
- **What the Free plan caps, for a table of friends:** 100,000 requests a day (outgoing WebSocket messages are free; incoming ones count 20 for 1), 13,000 GB-seconds of room time a day (about 28 hours of a room actively working; rooms sleep between turns), 5 GB of storage in all (a saved game is tens of KB). Nowhere near.
- **Rule for the code:** the engine and bots run only inside the room, never in the Worker's request handlers.
- **If a limit is ever hit:** Cloudflare returns error 1102 (CPU) or 1027 (requests); the game is saved every turn; the upgrade is a dashboard switch with no code change. **Upgrade at the public launch (M5)**, for volume and storage, not before.

## Steps only Nate can do (when the time comes)
1. M2 or M4: approve creating the Worker, custom domain and Access app. Claude Code can do this with Wrangler once Nate logs in (`npx wrangler login` opens a browser).
2. M4: nothing to pay (see above). M5: switch to Workers Paid ($5/month) under Workers plans → Upgrade.
3. M4: add friends' emails to the Conquerra Access policy (and, for turn emails, verify their address: step 4 above).
4. M5: Stripe account for payments.
