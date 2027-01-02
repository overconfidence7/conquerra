/**
 * QA round 1, follow-ups from track E:
 *   R  Reload during a turn's replay, then Continue: is the turn that was just played kept, or played again (a way to
 *      re-roll a bad battle in single player)?
 *   L  A phone on its side (915x412): does a game start and its map draw at all?
 */
import puppeteer from "puppeteer-core";
const URL = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const which = process.argv[2] ?? "R,L";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, protocolTimeout: 600000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });

async function start(page, lobby) {
  await page.goto(URL + "?debug&debug", { waitUntil: "networkidle0" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle0" });
  await page.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Start")?.click());
}
const S = (page) => page.evaluate(() => {
  const s = window.__conquerraStore.getState();
  const v = s.view;
  return { screen: s.screen, turn: v?.turn, replay: !!s.replay, mine: v ? Object.values(v.territories).filter((t) => t.owner === v.me.id).length : null, troops: v ? Object.values(v.territories).filter((t) => t.owner === v.me.id).reduce((a, t) => a + (t.troops ?? 0), 0) : null };
});

if (which.includes("R")) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await start(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  await page.waitForFunction(() => window.__conquerraStore.getState().view, { timeout: 120000 });
  await sleep(3000);
  // Skip the guide if it's up.
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent))?.click());
  const results = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    // (Round 3: the seal does nothing while the last turn's replay plays, which read as "the turn is gone".)
    for (let i = 0; i < 300 && (await S(page)).replay; i++) { await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Skip/.test(b.textContent.trim()))?.click()); await sleep(300); }
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^On to turn/.test(b.textContent.trim()))?.click());
    await sleep(500);
    const before = await S(page);
    await page.evaluate(() => {
      window.__planned = false;
      void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true));
    });
    await page.waitForFunction(() => window.__planned, { timeout: 60000 });
    await page.click(".seal");
    await page.waitForFunction(() => window.__conquerraStore.getState().replay, { timeout: 60000 }).catch(() => {});
    const during = await S(page);
    await sleep(800);
    await page.reload({ waitUntil: "networkidle0" });
    await sleep(1500);
    const lobby = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).find((t) => /^Continue/.test(t)) ?? null);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Continue/i.test(b.textContent.trim()))?.click());
    await sleep(5000);
    const after = await S(page);
    results.push({ before, during, lobby, after });
    console.log(`[R] try ${attempt + 1}: locked in on turn ${before.turn} (${before.mine} lands, ${before.troops} troops); replay showing: ${during.replay}; the lobby said "${lobby}"; after Continue: turn ${after.turn}, replay ${after.replay}, ${after.mine} lands, ${after.troops} troops`);
    if (after.turn === before.turn) console.log("[R]   the turn that was played is gone: the same turn is up again (orders can be locked in again for a new roll)");
    else console.log("[R]   the played turn was kept");
    if (after.replay === false && after.turn !== before.turn) console.log("[R]   ...but its replay and report weren't shown again after the reload");
  }
  await page.close();
}

if (which.includes("L")) {
  const page = await browser.newPage();
  await page.emulate({ viewport: { width: 915, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile" });
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e.message)));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await start(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  for (let i = 0; i < 24; i++) {
    await sleep(5000);
    const st = await page.evaluate(() => ({ screen: window.__conquerraStore.getState().screen, stats: window.__conquerraMap?.stats?.(), canvas: [...document.querySelectorAll("canvas")].map((c) => `${c.width}x${c.height} css ${Math.round(c.getBoundingClientRect().width)}x${Math.round(c.getBoundingClientRect().height)}`) }));
    if (i % 4 === 0 || st.stats?.tilesBaked === st.stats?.tileCount) console.log(`[L] ${(i + 1) * 5} s: screen ${st.screen}, tiles ${st.stats?.tilesBaked}/${st.stats?.tileCount}, canvases ${JSON.stringify(st.canvas)}`);
    if (st.stats && st.stats.tilesBaked === st.stats.tileCount) break;
  }
  await page.screenshot({ path: new URL("./out/l-landscape-game.png", import.meta.url).pathname });
  console.log(`[L] errors: ${JSON.stringify(errs.slice(0, 5))}`);
}
await browser.close();
