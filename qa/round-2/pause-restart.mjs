/**
 * QA round 2, Part 3: a deploy while a table is paused. Two halves, with a restart of wrangler dev between them
 * (as round 1's room-restart.mjs):
 *   node qa/round-2/pause-restart.mjs before     (a table of Nate, Kit and a bot; Nate asks for a pause, Kit agrees)
 *   (restart wrangler dev)
 *   node qa/round-2/pause-restart.mjs after      (Nate's page opens the game again: the turn, the pause, any error)
 */
import { readFileSync, writeFileSync } from "node:fs";
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787";
const FILE = new URL("./out/pause-restart.json", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function page(email, id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws${code ? `?code=${code}` : ""}`, { headers: { "X-Dev-Email": email } });
  let next = 1;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id));
  };
  const open = new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = (e) => bad(new Error(`socket error: ${e?.message ?? "?"}`)))));
  return { ws, open, ask: (b, ms = 15000) => Promise.race([new Promise((ok) => { const i = next++; waiting.set(i, ok); ws.send(JSON.stringify({ ...b, id: i })); }), sleep(ms).then(() => ({ timeout: true }))]) };
}
const pauseOf = (m) => JSON.stringify(m?.start?.pause ?? m?.start?.pauseInfo ?? m?.pause ?? null).slice(0, 200);
if (process.argv[2] === "before") {
  const stamp = Date.now();
  const NATE = `nate+pr${stamp}@qa.test`, KIT = `kit+pr${stamp}@qa.test`;
  const r = await fetch(`${BASE}/api/games`, { method: "POST", headers: { "content-type": "application/json", "X-Dev-Email": NATE }, body: JSON.stringify({ settings: { mapId: "rootholm", bots: 1, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds: 180 }, leadersRun: false }) });
  const { id, code } = await r.json();
  const n = page(NATE, id), k = page(KIT, id, code);
  await Promise.all([n.open, k.open]);
  await n.ask({ type: "hello" });
  await k.ask({ type: "hello" });
  await k.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: true } });
  await n.ask({ type: "table", act: { do: "start" } });
  await sleep(1500);
  const ask = await n.ask({ type: "pause", act: "ask" });
  const yes = await k.ask({ type: "pause", act: "yes" });
  await sleep(1500);
  const h = await n.ask({ type: "hello" });
  console.log(`before: turn ${h?.start?.view?.turn}; ask ${JSON.stringify(ask).slice(0, 120)}; yes ${JSON.stringify(yes).slice(0, 160)}; pause in hello ${pauseOf(h)}`);
  writeFileSync(FILE, JSON.stringify({ id, code, NATE, KIT, turn: h?.start?.view?.turn }));
  n.ws.close();
  k.ws.close();
} else {
  const t = JSON.parse(readFileSync(FILE, "utf8"));
  let opened = false;
  let h = null;
  let err = null;
  for (let i = 0; i < 5 && !opened; i++) {
    try {
      const n = page(t.NATE, t.id);
      await n.open;
      opened = true;
      h = await n.ask({ type: "hello" });
      n.ws.close();
    } catch (e) {
      err = String(e.message ?? e);
      await sleep(3000);
    }
  }
  const http = await fetch(`${BASE}/api/games`, { headers: { "X-Dev-Email": t.NATE } }).then(async (r) => `${r.status} ${(await r.text()).slice(0, 200)}`, (e) => String(e));
  console.log(`after: socket opened ${opened}${err ? ` (last error ${err})` : ""}; turn ${h?.start?.view?.turn} (was ${t.turn}); error ${JSON.stringify(h?.error ?? null)}; pause ${pauseOf(h)}; Nate's list: ${http}`);
}
