/**
 * QA round 3, Part 3: whole games, start to finish, in headless Chrome (wrangler dev on 8787 for the online one).
 *   G1  a phone (412 x 915), Embervale with 3 Marshals, colour-blind friendly on from turn 5
 *   G2  a desktop, Rootholm with 7 mixed bots under blackout (the biggest map, the most drawing)
 *   G3  online, two people in two browsers (a phone and a desktop) and two bots, chat, a deal card, to the end by vote
 * Orders are the game's own Suggest. Heap after a forced collection at turns 1, 10, 20, 30 and the end; every page error
 * and console error; a picture every few turns and of the end screen.
 *   node qa/round-3/whole-games.mjs [G1,G2,G3]
 */
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const OUT = "qa/round-3/out/shots";
mkdirSync(OUT, { recursive: true });
const only = (process.argv[2] ?? "G1,G2,G3").split(",");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (k, x) => console.log(`[${k}] ${x}`);
const PHONE = { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { width: 1440, height: 900, deviceScaleFactor: 1 };
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 900_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--js-flags=--expose-gc"] });
const press = (p, re) => p.evaluate((s, f) => { const r = new RegExp(s, f); const b = [...document.querySelectorAll("button:not([disabled])")].find((x) => (r.test((x.textContent ?? "").trim()) || r.test(x.getAttribute("aria-label") ?? "")) && x.getBoundingClientRect().width); b?.click(); return b ? (b.textContent ?? "").trim() : null; }, re.source, re.flags);
const st = (p) => p.evaluate(() => { const s = window.__conquerraStore.getState(), v = s.view; const me = v?.players.find((x) => x.id === v.me.id); return { turn: v?.turn, replay: !!s.replay, winner: v?.winner ?? null, end: v?.endReason ?? null, out: !!me && me.eliminatedTurn !== null, lands: v ? Object.values(v.territories).filter((t) => t.owner === v.me.id).length : 0 }; });
const heap = (p) => p.evaluate(() => { window.gc?.(); window.gc?.(); return Math.round(performance.memory.usedJSHeapSize / 1e6); });
const mapReady = (p) => p.waitForFunction(() => { const m = window.__conquerraMap?.stats?.(); return m && m.tilesBaked === m.tileCount; }, { timeout: 240000, polling: 300 });
function watch(p) { const errs = []; p.on("pageerror", (e) => errs.push(`pageerror ${String(e.message).slice(0, 160)}`)); p.on("console", (m) => m.type() === "error" && errs.push(`console ${m.text().slice(0, 160)}`)); return errs; }
const layout = (p) => p.evaluate(() => ({ sideways: document.documentElement.scrollWidth > innerWidth + 1, cut: [...document.querySelectorAll("button, h1, h2")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1); }).map((e) => e.textContent.trim().slice(0, 24)).slice(0, 5) }));
/** Everything between two planning windows: the replay, the report, the notices. */
async function toPlanning(p, t, online) {
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const s = await st(p);
    if (s.winner) return s;
    if (s.turn > t && !s.replay) {
      await press(p, /^OK$/);
      await press(p, /^(On to turn|Close$)/);
      return s;
    }
    if (s.replay) await press(p, /^Skip/);
    await sleep(online ? 400 : 200);
  }
  throw new Error(`stuck after turn ${t}: ${JSON.stringify(await st(p))}`);
}
const plan = async (p) => { await p.evaluate(() => { window.__pl = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__pl = true), () => (window.__pl = true)); }); await p.waitForFunction(() => window.__pl, { timeout: 90000 }); };
async function solo(tag, vp, lobby, { look = false, max = 90 } = {}) {
  const b = await launch();
  const p = await b.newPage();
  const errs = watch(p);
  await p.setViewport(vp);
  await p.goto(`${BASE}?debug`, { waitUntil: "networkidle2", timeout: 120000 });
  await p.waitForFunction(() => !!window.__conquerraStore);
  await p.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  await press(p, /^Start( a new game)?$/);
  await mapReady(p);
  await sleep(600);
  await press(p, /Skip the guide/i);
  const mem = [`turn 1 ${await heap(p)}`];
  let s = await st(p), watched = 0;
  for (let i = 0; i < max && !s.winner; i++) {
    if (s.out) {
      if (!watched++) { await sleep(1500); await p.screenshot({ path: `${OUT}/${tag}-out.png` }); log(tag, `knocked out on turn ${s.turn}; the choice: ${await press(p, /^(Strike as one of the Fallen|Watch to the end)$/)}`); await sleep(1500); await p.screenshot({ path: `${OUT}/${tag}-fallen.png` }); log(tag, `as one of the Fallen picks: ${await press(p, /^Storm/)}`); await sleep(900); await p.screenshot({ path: `${OUT}/${tag}-fallen-aim.png` }); await press(p, /^Cancel$/); }
      if (watched > 1 || i) { const k = await press(p, /^(Next turn|Lock in)/); if (!k) await p.evaluate(() => { const g = window.__conquerraStore.getState(); (g.watchNext ?? g.lockIn)(); }); }
      watched++;
      if (watched > 6) { let k = null; for (let j = 0; j < 200 && !k; j++) { await press(p, /^Skip ?▸|^Skip ?⏩|^Skip$/); k = await press(p, /^(Skip to the end|Leave the game|See the result)/); await sleep(300); } log(tag, `skips to the end: ${k}`); await p.waitForFunction(() => window.__conquerraStore.getState().view.winner, { timeout: 400000, polling: 500 }).catch(() => {}); await sleep(2000); s = await st(p); if (!s.winner) { await p.screenshot({ path: `${OUT}/${tag}-stuck.png` }); log(tag, "no end after skipping"); break; } continue; }
    } else {
      await plan(p);
      await p.evaluate(() => window.__conquerraStore.getState().lockIn());
    }
    s = await toPlanning(p, s.turn).catch(async (e) => { await p.screenshot({ path: `${OUT}/${tag}-stuck.png` }); throw e; });
    if (look && s.turn === 5) { await press(p, /^Settings$/); await sleep(400); log(tag, `turn 5: ${await press(p, /^Colour-blind friendly/)}`); await sleep(800); await mapReady(p); await press(p, /^Close$/); }
    if ([10, 20, 30, 40].includes(s.turn)) { mem.push(`turn ${s.turn} ${await heap(p)}`); await p.screenshot({ path: `${OUT}/${tag}-t${s.turn}.png` }); log(tag, `turn ${s.turn}, ${s.lands} lands, heap ${mem.at(-1)}`); }
  }
  // The last replay, then the end screen.
  for (let i = 0; i < 100 && (await st(p)).replay; i++) { await press(p, /^Skip/); await sleep(300); }
  await sleep(3500);
  mem.push(`end (turn ${s.turn}) ${await heap(p)}`);
  await p.screenshot({ path: `${OUT}/${tag}-end.png` });
  log(tag, `ended: ${JSON.stringify(s)}; layout ${JSON.stringify(await layout(p))}`);
  log(tag, `the end screen says: ${(await p.evaluate(() => (document.querySelector("[role=dialog], .game-over, .overlay")?.innerText ?? document.body.innerText).replace(/\s+/g, " "))).slice(0, 500)}`);
  log(tag, `heap in MB: ${mem.join(", ")}`);
  log(tag, errs.length ? `errors (${errs.length}): ${[...new Set(errs)].slice(0, 8).join(" | ")}` : "no page or console errors");
  await b.close();
}
const T = {
  G1: () => solo("g1-phone", PHONE, { mapId: "embervale", bots: 3, botLevel: "marshal", turnSeconds: null }, { look: true }),
  G2: () => solo("g2-desktop", DESK, { mapId: "rootholm", bots: 7, botLevel: "mixed", turnSeconds: null, fog: "blackout" }),
  async G3() {
    const stamp = Date.now(), who = [`nate+g${stamp}@qa.test`, `kit+g${stamp}@qa.test`];
    const made = await (await fetch(`${BASE}api/games`, { method: "POST", headers: { "content-type": "application/json", "X-Dev-Email": who[0] }, body: JSON.stringify({ settings: { mapId: "embervale", bots: 3, botLevel: "captain", luck: 0.3, fog: true, mode: "classic", turnSeconds: 180 }, leadersRun: true }) })).json();
    const bs = [], ps = [], errs = [];
    for (const [i, vp] of [PHONE, DESK].entries()) {
      const b = await launch();
      const p = await b.newPage();
      errs.push(watch(p));
      await p.setViewport(vp);
      // (Who you are, for the page's fetches and its socket: wrangler dev's stand-in for sign-in.)
      await p.setCookie({ name: "dev_email", value: encodeURIComponent(who[i]), url: BASE });
      await p.goto(`${BASE}?debug&${i ? `join=${made.code}` : `game=${made.id}`}`, { waitUntil: "networkidle2", timeout: 120000 });
      await sleep(2500);
      bs.push(b), ps.push(p);
    }
    await ps[1].screenshot({ path: `${OUT}/g3-join.png` });
    log("G3", `Kit's page offers: ${JSON.stringify(await ps[1].evaluate(() => [...document.querySelectorAll("button")].map((x) => x.textContent.trim()).filter(Boolean).slice(0, 14)))}`);
    log("G3", `Kit sits: ${await press(ps[1], /^Take a seat$/)}`);
    await sleep(1500);
    await ps[0].screenshot({ path: `${OUT}/g3-table-phone.png` });
    log("G3", `Nate starts: ${await press(ps[0], /^Start/i)}`);
    await sleep(1500);
    for (const p of ps) { await p.waitForFunction(() => window.__conquerraStore.getState().view?.turn >= 1, { timeout: 60000 }); await mapReady(p); await press(p, /Skip the guide/i); }
    const mem = [[], []];
    let s = await st(ps[0]);
    for (let i = 0; i < 12 && !s.winner; i++) {
      const t = s.turn;
      for (const p of ps) { const x = await st(p); if (x.out) continue; await plan(p); }
      // (Each locks in with the seal once the window is open; the replay's time comes first.)
      for (const p of ps) for (let k = 0; k < 90; k++) { const x = await st(p); if (x.out || x.turn !== t || x.winner) break; await p.evaluate(() => window.__conquerraStore.getState().lockIn()); await sleep(900); if (await p.evaluate(() => { const g = window.__conquerraStore.getState(); return g.ready.includes(g.view.me.id); })) break; }
      const both = await Promise.all(ps.map((p) => toPlanning(p, t, true)));
      s = both[0];
      if (both[0].turn !== both[1].turn) log("G3", `the pages disagree: ${JSON.stringify(both)}`);
      if (i % 3 === 0) { for (const [k, p] of ps.entries()) { mem[k].push(`t${s.turn} ${await heap(p)}`); await p.screenshot({ path: `${OUT}/g3-${k ? "desktop" : "phone"}-t${s.turn}.png` }); } log("G3", `turn ${s.turn}`); }
      if (both.some((x) => x.out)) break;
    }
    if (!s.winner) {
      for (let k = 0; k < 60; k++) { await press(ps[0], /^Settings$/); await sleep(500); if (await press(ps[0], /^End on points/)) break; await sleep(1500); }
      await sleep(700);
      await ps[0].screenshot({ path: `${OUT}/g3-ask.png` });
      log("G3", `Nate asks: ${await press(ps[0], /^Ask the table$/)}`);
      await sleep(1500);
      await ps[1].screenshot({ path: `${OUT}/g3-vote.png` });
      log("G3", `Kit answers: ${await press(ps[1], /^End it on points$/)}`);
      await sleep(5000);
    }
    for (const [k, p] of ps.entries()) {
      const e = await st(p);
      await p.screenshot({ path: `${OUT}/g3-end-${k ? "desktop" : "phone"}.png` });
      log("G3", `${k ? "Kit, desktop" : "Nate, phone"}: ${JSON.stringify(e)}; layout ${JSON.stringify(await layout(p))}; heap ${mem[k].join(", ")}; ${errs[k].length ? `errors: ${[...new Set(errs[k])].slice(0, 6).join(" | ")}` : "no errors"}`);
      await bs[k].close();
    }
  },
};
for (const k of only) { try { await T[k](); } catch (e) { log(k, `STOPPED: ${String(e.message ?? e).slice(0, 300)}`); } }
process.exit(0);
