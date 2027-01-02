/**
 * QA round 3: one of the Fallen on a phone, aiming a world event. How much of the map can a finger reach?
 *   node qa/round-3/fallen-phone.mjs        (QA_URL, default wrangler dev on 8787)
 */
import puppeteer from "puppeteer-core";
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const press = (p, re) => p.evaluate((s) => { const r = new RegExp(s); const b = [...document.querySelectorAll("button:not([disabled])")].find((x) => r.test((x.textContent ?? "").trim()) && x.getBoundingClientRect().width); b?.click(); return !!b; }, re.source);
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
for (const [w, h] of [[412, 915], [360, 740]]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}?debug`, { waitUntil: "networkidle2" });
  await p.waitForFunction(() => !!window.__conquerraStore);
  await p.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "embervale", bots: 3, botLevel: "marshal", turnSeconds: null }));
  await press(p, /^Start( a new game)?$/);
  await p.waitForFunction(() => window.__conquerraMap?.stats?.().tilesBaked === window.__conquerraMap?.stats?.().tileCount && window.__conquerraMap?.stats, { timeout: 180000, polling: 300 });
  await sleep(500);
  await press(p, /Skip the guide/);
  const s = () => p.evaluate(() => { const g = window.__conquerraStore.getState(), v = g.view; return { turn: v.turn, replay: !!g.replay, out: v.players.find((x) => x.id === v.me.id).eliminatedTurn !== null, win: v.winner }; });
  // Locking in with no orders: out soon.
  for (let i = 0; i < 40; i++) {
    let x = await s();
    if (x.out || x.win) break;
    await p.evaluate(() => window.__conquerraStore.getState().lockIn());
    for (let k = 0; k < 300; k++) { const y = await s(); if (y.win || (y.turn > x.turn && !y.replay)) break; await press(p, /^Skip/); await sleep(200); }
    await sleep(300);
    await press(p, /^OK$/); await press(p, /^On to turn/);
  }
  const x = await s();
  await sleep(600);
  await press(p, /^Strike as one of the Fallen$/);
  await sleep(600);
  const reach = () => p.evaluate(() => {
    // Every 8 px: would a tap here land on the map?
    const map = document.querySelector("canvas")?.closest("[tabindex]") ?? document.querySelector("canvas")?.parentElement;
    let on = 0, all = 0;
    for (let y = 56; y < innerHeight; y += 8) for (let x = 4; x < innerWidth; x += 8) { all++; const e = document.elementFromPoint(x, y); if (e && map && (map.contains(e) || e === map)) on++; }
    const f = document.querySelector(".fallen-panel")?.getBoundingClientRect();
    return { mapReachable: `${Math.round((100 * on) / all)}%`, panel: f && { top: Math.round(f.top), bottom: Math.round(f.bottom), width: Math.round(f.width) }, maxHeight: f && getComputedStyle(document.querySelector(".fallen-panel")).maxHeight };
  });
  console.log(`${w}x${h}, out on turn ${x.turn}: ${JSON.stringify(await reach())}`);
  const picked = await press(p, /^(Storm|Famine|Mercenaries)/);
  await sleep(500);
  console.log(`  aiming (${picked}): ${JSON.stringify(await reach())}`);
  await p.screenshot({ path: `qa/round-3/out/shots/fallen-aim-${w}.png` });
  await p.close();
}
await b.close();
