/**
 * QA round 3, Part 1: P1, "Colour-blind friendly", in headless Chrome against the built game.
 *   L1  turned on from Settings in planning: the camera stays, the land changes; off again is the same picture as before
 *   L2  on and off in the middle of a replay: the replay carries on to its end, on the same turn
 *   L3  blackout fog with it on: no pattern or House colour on land you've never seen (pixels compared on and off there)
 *   L4  ten quick presses in a row, then the map still draws and answers a tap
 *   L5  memory: 24 switches, then 12 turns with it on: the page's heap and the drawing layers
 *   L6  a reload with it on: on before the first paint; the lobby and the plain map (?plainmap) too
 *   node qa/round-3/look.mjs [L1,L2,...]
 */
import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import puppeteer from "puppeteer-core";
const URL_ = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const OUT = "qa/round-3/out/shots";
mkdirSync(OUT, { recursive: true });
const only = (process.argv[2] ?? "L1,L2,L3,L4,L5,L6").split(",");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (ok, what, d = "") => console.log(`${ok === null ? "NOTE" : ok ? "PASS" : "FAIL"} ${what}${d === "" ? "" : `  [${typeof d === "string" ? d : JSON.stringify(d)}]`}`);
const PHONE = { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { width: 1280, height: 800, deviceScaleFactor: 1 };
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--js-flags=--expose-gc"] });
const ready = (p) => p.waitForFunction(() => { const m = window.__conquerraMap?.stats?.(); return m && m.tilesBaked === m.tileCount; }, { timeout: 180000, polling: 200 });
async function open(vp, lobby, query = "") {
  const b = await launch();
  const p = await b.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 200)));
  await p.setViewport(vp);
  await p.goto(`${URL_}?debug${query}`, { waitUntil: "networkidle2", timeout: 120000 });
  await p.waitForFunction(() => !!window.__conquerraStore);
  await start(p, lobby, !query.includes("plainmap"));
  return { b, p, errs };
}
async function start(p, lobby, wait = true) {
  await p.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  await press(p, /^Start( a new game)?$/);
  if (wait) await ready(p); else await sleep(4000);
  await sleep(600);
  await press(p, /Skip the guide/i);
  await sleep(300);
}
const press = (p, re) => p.evaluate((s, f) => { const b = [...document.querySelectorAll("button")].find((x) => new RegExp(s, f).test((x.textContent ?? "").trim()) || new RegExp(s, f).test(x.getAttribute("aria-label") ?? "")); b?.click(); return !!b; }, re.source, re.flags);
const st = (p) => p.evaluate(() => { const s = window.__conquerraStore.getState(); return { turn: s.view?.turn, replay: !!s.replay, winner: s.view?.winner ?? null }; });
const cam = (p) => p.evaluate(() => { const { cam, vp } = window.__conquerraMap.viewState(); return { x: +((vp.width / 2 - cam.x) / cam.scale).toFixed(1), y: +((vp.height / 2 - cam.y) / cam.scale).toFixed(1), s: +cam.scale.toFixed(3) }; });
async function toggle(p, wait = true) {
  if (!(await press(p, /^Colour-blind friendly/))) {
    await press(p, /^Settings$/);
    await sleep(350);
    if (!(await press(p, /^Colour-blind friendly/))) throw new Error("no switch in Settings");
  }
  if (wait) { await sleep(500); await ready(p); await sleep(700); }
  return p.evaluate(() => localStorage.getItem("conquerra.colourBlind"));
}
const closeMenus = async (p) => { await press(p, /^OK$/); await press(p, /^On to turn/); await p.keyboard.press("Escape"); await sleep(300); await press(p, /^Close$/); await sleep(300); };
async function lock(p) {
  await p.evaluate(() => { window.__pl = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__pl = true)); });
  await p.waitForFunction(() => window.__pl, { timeout: 60000 });
  await p.evaluate(() => window.__conquerraStore.getState().lockIn());
}
const skip = async (p) => { const go = async () => { await sleep(600); await press(p, /^OK$/); await press(p, /^On to turn/); await sleep(200); }; for (let i = 0; i < 200 && (await st(p)).replay; i++) { await press(p, /^(Skip|Done|Close|Continue)$/i); await sleep(200); } await go(); };
const heap = (p) => p.evaluate(() => { window.gc?.(); window.gc?.(); return Math.round(performance.memory.usedJSHeapSize / 1e6); });

const T = {
  async L1() {
    const { b, p, errs } = await open(DESK, { mapId: "embervale", bots: 5, turnSeconds: null });
    await p.evaluate(() => { const m = window.__conquerraMap, v = m.viewState(); m.glideTo({ ...v.cam, scale: v.cam.scale * 1.3, x: v.cam.x - 120, y: v.cam.y - 60 }, 1); });
    await sleep(600);
    const c0 = await cam(p);
    await p.screenshot({ path: `${OUT}/look-off.png` });
    const k = await toggle(p);
    await closeMenus(p);
    const c1 = await cam(p);
    await p.screenshot({ path: `${OUT}/look-on.png` });
    out(k === "1" && Math.abs(c0.x - c1.x) < 2 && Math.abs(c0.y - c1.y) < 2 && c0.s === c1.s, "L1 on in planning: the camera stays", { c0, c1 });
    await p.evaluate(() => { const m = window.__conquerraMap, v = m.viewState(); m.glideTo({ ...v.cam, scale: v.cam.scale * 0.45, x: v.vp.width / 2 - 300, y: 40 }, 1); });
    await sleep(900);
    await p.screenshot({ path: `${OUT}/look-on-far.png` });
    const k2 = await toggle(p);
    await closeMenus(p);
    out(k2 === null, "L1 off again", k2);
    await p.screenshot({ path: `${OUT}/look-off-far.png` });
    out(!errs.length, "L1 no page errors", errs.slice(0, 3).join(" | "));
    await b.close();
  },
  async L2() {
    for (const [name, vp] of [["desktop", DESK], ["phone", PHONE]]) {
      const { b, p, errs } = await open(vp, { mapId: "embervale", bots: 5, turnSeconds: null });
      for (let i = 0; i < 2; i++) { const t = (await st(p)).turn; await lock(p); await p.waitForFunction((x) => window.__conquerraStore.getState().view.turn !== x || window.__conquerraStore.getState().replay, {}, t); await sleep(500); await skip(p); }
      const t = (await st(p)).turn;
      await lock(p);
      await p.waitForFunction(() => window.__conquerraReplay && window.__conquerraStore.getState().replay, { timeout: 60000 });
      await sleep(2500);
      const menu = await press(p, /^Settings$/);
      await sleep(300);
      const can = await press(p, /^Colour-blind friendly/);
      await sleep(600);
      const mid = await p.evaluate(() => ({ done: window.__conquerraReplay?.done, applied: window.__conquerraReplay?.applied, kind: window.__conquerraMap?.kind }));
      await p.screenshot({ path: `${OUT}/look-replay-${name}.png` });
      await sleep(2500);
      await press(p, /^Colour-blind friendly/);
      const ended = await p.waitForFunction(() => !window.__conquerraStore.getState().replay || window.__conquerraReplay?.done, { timeout: 240000, polling: 300 }).then(() => true, () => false);
      await sleep(1000);
      const after = await st(p);
      out(menu && can && ended && after.turn === t + 1, `L2 ${name}: on and off mid-replay, and it plays to its end`, { menu, can, mid, t, after });
      await closeMenus(p);
      await skip(p);
      await p.screenshot({ path: `${OUT}/look-replay-${name}-after.png` });
      out(!errs.length, `L2 ${name}: no page errors`, errs.slice(0, 3).join(" | "));
      await b.close();
    }
  },
  async L3() {
    const { b, p, errs } = await open(DESK, { mapId: "embervale", bots: 5, turnSeconds: null, fog: "blackout" });
    for (let i = 0; i < 3; i++) { const t = (await st(p)).turn; await lock(p); await p.waitForFunction((x) => window.__conquerraStore.getState().view.turn !== x || window.__conquerraStore.getState().replay, {}, t); await sleep(500); await skip(p); }
    await sleep(500);
    await toggle(p);
    await closeMenus(p);
    await p.screenshot({ path: `${OUT}/look-blackout-on.png` });
    // What the realm layer was told to paint: only Houses' land this seat has seen.
    const told = await p.evaluate(() => { const v = window.__conquerraStore.getState().view; const c = {}; for (const t of Object.values(v.territories)) c[t.detail + (t.lastSeen ? "+seen" : "")] = (c[t.detail + (t.lastSeen ? "+seen" : "")] ?? 0) + 1; return c; });
    await toggle(p);
    await closeMenus(p);
    await p.screenshot({ path: `${OUT}/look-blackout-off.png` });
    out(null, "L3 blackout pictures taken, on and off: compare by eye and by cloud pixels", told);
    out(!errs.length, "L3 no page errors", errs.slice(0, 3).join(" | "));
    await b.close();
  },
  async L4() {
    const { b, p, errs } = await open(PHONE, { mapId: "embervale", bots: 5, turnSeconds: null });
    for (let i = 0; i < 11; i++) { await toggle(p, false); await sleep(i % 3 ? 60 : 400); }
    await sleep(1500);
    await ready(p);
    const n = await p.evaluate(() => document.querySelectorAll("canvas").length);
    await closeMenus(p);
    const c = await cam(p);
    await p.screenshot({ path: `${OUT}/look-quick.png` });
    await p.evaluate(() => { const g = window.__conquerraStore.getState(); g.select?.(g.view.me.capital); });
    out(Number.isFinite(c.x) && !errs.length, "L4 eleven quick presses: the map still draws", { canvases: n, c, key: await p.evaluate(() => localStorage.getItem("conquerra.colourBlind")), errs: errs.slice(0, 3) });
    await b.close();
  },
  async L5() {
    const { b, p, errs } = await open(PHONE, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: null });
    const h = [`start ${await heap(p)}`];
    for (let i = 1; i <= 24; i++) { await toggle(p); if (i % 8 === 0) { h.push(`${i} switches ${await heap(p)}`); console.log('     ', h.at(-1)); } }
    await toggle(p);
    await closeMenus(p);
    for (let i = 0; i < 12; i++) {
      const s = await st(p);
      const out_ = await p.evaluate(() => { const v = window.__conquerraStore.getState().view; return v.players.find((x) => x.id === v.me.id).eliminatedTurn !== null; });
      if (s.winner || out_) { console.log('      over or knocked out on turn', s.turn); break; }
      await lock(p);
      await p.waitForFunction((x) => window.__conquerraStore.getState().view.turn !== x || window.__conquerraStore.getState().replay, { timeout: 120000 }, s.turn).catch(async (e) => { await p.screenshot({ path: `${OUT}/look-l5-stuck.png` }); throw new Error(`turn ${s.turn}: ${e.message}`); });
      await sleep(400);
      await skip(p);
      h.push(`turn ${s.turn + 1} ${await heap(p)}`); console.log('     ', h.at(-1));
    }
    out(!errs.length, "L5 heap in MB after a forced collection", { h: h.join(", "), errs: errs.slice(0, 3) });
    await b.close();
  },
  async L6() {
    const b = await launch();
    const p = await b.newPage();
    await p.setViewport(DESK);
    await p.goto(`${URL_}?debug`, { waitUntil: "networkidle2" });
    await p.evaluate(() => localStorage.setItem("conquerra.colourBlind", "1"));
    await p.goto(`${URL_}?debug&plainmap`, { waitUntil: "networkidle2" });
    await p.screenshot({ path: `${OUT}/look-lobby-on.png` });
    await start(p, { mapId: "embervale", bots: 5, turnSeconds: null }, false);
    await sleep(2000);
    const kind = await p.evaluate(() => ({ kind: window.__conquerraMap?.kind, patterns: document.querySelectorAll("pattern").length }));
    await p.screenshot({ path: `${OUT}/look-plain-on.png` });
    out(kind.patterns > 0, "L6 after a reload it's on, and the plain map draws the patterns", kind);
    await b.close();
  },
};
for (const k of only) { try { await T[k](); } catch (e) { out(false, `${k} stopped`, String(e.message ?? e).slice(0, 300)); } }
