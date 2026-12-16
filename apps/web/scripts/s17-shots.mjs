/**
 * Session 17 screenshots, on desktop (1440x900) and a 384 px phone:
 *  - the lobby's bot choice (a mixed table: "2 Marshals and 3 Captains", with Show personalities)
 *  - the game-over screen revealing each Marshal's personality ("Marshal, the Turtle"), Embervale against 5 Marshals
 *   node apps/web/scripts/s17-shots.mjs          -> docs/art/screens/s17-lobby-bots*.png, s17-game-over-personalities*.png
 * Wyrmland at Far with the uncluttered names: s17-far.mjs. Needs the built game running (`pnpm build`,
 * `pnpm --filter web preview`). Everything is played through the real game: your House does nothing until it's
 * knocked out, then "See the result" lets the bots finish.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = join(root, "docs/art/screens");
const URL = process.env.MAP_URL ?? "http://localhost:4173/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--enable-gpu", "--use-angle=d3d11"] });
for (const phone of [false, true]) {
  const sfx = phone ? "-phone" : "";
  const p = await browser.newPage();
  if (phone) await p.emulate({ viewport: { width: 384, height: 832, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36" });
  else await p.setViewport({ width: 1440, height: 900 });
  p.on("pageerror", (e) => console.log("page error:", e.message));
  await p.goto(URL + "?debug&debug", { waitUntil: "networkidle0" });

  // ---- The lobby: Mixed, 2 Marshals and 3 Captains, Show personalities ----
  await p.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "embervale", bots: 5, botLevel: "mixed", marshals: 2, showPersonalities: false, turnSeconds: null }));
  await sleep(400);
  await p.evaluate(() => document.querySelector(".mix-count")?.closest(".field")?.scrollIntoView({ block: "center" }));
  await sleep(600);
  await p.screenshot({ path: join(out, `s17-lobby-bots${sfx}.png`) });
  console.log("  saved", `s17-lobby-bots${sfx}.png`);

  // ---- The game-over screen: every bot a Marshal, personalities revealed ----
  await p.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "embervale", bots: 5, botLevel: "marshal", showPersonalities: false, turnSeconds: null }));
  await p.evaluate(() => window.__conquerraStore.getState().start());
  await p.waitForFunction(() => window.__conquerraStore.getState().view, { timeout: 60000 });
  for (let i = 0; i < 80; i++) {
    const done = await p.evaluate(() => { const v = window.__conquerraStore.getState().view; return v.me.eliminatedTurn !== null || v.winner !== null; });
    if (done) break;
    await p.evaluate(async () => {
      const st = window.__conquerraStore;
      st.setState({ queue: [] });
      await st.getState().lockIn();
      st.getState().endReplay();
      st.getState().setShowReport(false);
    });
  }
  await p.evaluate(() => window.__conquerraStore.getState().seeResult());
  await p.waitForFunction(() => window.__conquerraStore.getState().screen === "over", { timeout: 180000, polling: 500 });
  await sleep(2500);
  await p.evaluate((ph) => document.querySelector(".over .players")?.scrollIntoView({ block: ph ? "start" : "center" }), phone);
  await sleep(600);
  await p.screenshot({ path: join(out, `s17-game-over-personalities${sfx}.png`) });
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.evaluate(() => document.querySelector(".over h1")?.scrollIntoView({ block: "start" }));
  await sleep(400);
  await p.screenshot({ path: join(out, `s17-game-over-winner${sfx}.png`) });
  console.log("  saved", `s17-game-over-*${sfx}.png`);
  await p.close();
}
await browser.close();
