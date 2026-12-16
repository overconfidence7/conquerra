/**
 * QA round 1, track D (part 2): does a table survive the room being thrown away (a deploy, an eviction) after a
 * player sent a 4,000-deep order and a budget order whose handBack.keep is text? Run it twice:
 *   node qa/round-1/room-restart.mjs before     (makes the table, plays the poisoned turns, writes qa/round-1/out/restart.json)
 *   (restart wrangler dev)
 *   node qa/round-1/room-restart.mjs after      (opens the same table and reads the turn and Kit's gold)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787";
const FILE = new URL("./out/restart.json", import.meta.url);
mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function page(email, id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws${code ? `?code=${code}` : ""}`, { headers: { "X-Dev-Email": email } });
  let next = 1;
  const waiting = new Map();
  const pushes = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id));
    else pushes.push(m);
  };
  const open = new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = bad)));
  const send = (body) => {
    const id = next++;
    const p = new Promise((ok) => waiting.set(id, ok));
    ws.send(typeof body === "string" ? body.replace('"id":0', `"id":${id}`) : JSON.stringify({ ...body, id }));
    return p;
  };
  return { ws, open, pushes, send, ask: (b, ms = 20000) => Promise.race([send(b), sleep(ms).then(() => ({ timeout: true }))]) };
}
const turnOf = (h) => h?.start?.view?.turn ?? h?.start?.turn;
const goldOf = (h) => {
  const v = h?.start?.view;
  return v?.me?.gold ?? v?.you?.gold ?? v?.players?.find?.((p) => p.id === v?.me?.id)?.gold;
};

if (process.argv[2] === "before") {
  const NATE = `nate+r${Date.now()}@qa.test`, KIT = `kit+r${Date.now()}@qa.test`;
  const made = await (await fetch(`${BASE}/api/games`, { method: "POST", headers: { "content-type": "application/json", "X-Dev-Email": NATE }, body: JSON.stringify({ settings: { mapId: "embervale", bots: 3, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds: 3600 }, leadersRun: true }) })).json();
  const { id, code } = made;
  const n = page(NATE, id), k = page(KIT, id, code);
  await Promise.all([n.open, k.open]);
  await n.ask({ type: "hello" });
  await k.ask({ type: "hello" });
  await k.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: false } });
  await n.ask({ type: "table", act: { do: "start", withBots: true } });
  await sleep(1500);
  let hk = await k.ask({ type: "hello" });
  let turn = turnOf(hk);
  const land = Object.entries(hk.start.view.territories).find(([, t]) => t.owner === "p2")?.[0];
  // Turn A: the text handBack. Both lock in at once.
  const a = [k.ask({ type: "lockIn", orders: [{ id: "b", kind: "budget", general: "p2", handBack: { keep: "lots" } }], turn }), n.ask({ type: "lockIn", orders: [], turn })];
  const [ka] = await Promise.all(a);
  const goldWire = ka?.update?.view?.me?.gold ?? ka?.update?.view?.players?.find?.((p) => p.id === "p2")?.gold;
  console.log(`turn ${turn}: Kit's lock-in answer has gold ${JSON.stringify(goldWire)} (${JSON.stringify(ka).slice(0, 60)})`);
  hk = await k.ask({ type: "hello" });
  turn = turnOf(hk);
  console.log(`Kit's hello at turn ${turn}: gold ${JSON.stringify(goldOf(hk))}`);
  // Turn B: the deep order, saved as Kit's queue (no lock-in), Nate locked in.
  // (Written out by hand: JSON.stringify itself runs out of stack past about 4,500 levels.)
  const depth = Number(process.env.DEPTH ?? 4000);
  const deep = `${`{"id":"","kind":"retreat","from":"${land}","fallback":`.repeat(depth)}{"id":"","kind":"x"}${"}".repeat(depth)}`;
  console.log(`the deep order: ${depth} levels, ${deep.length} bytes`);
  k.ws.send(`{"id":900,"type":"saveOrders","orders":[${deep}],"turn":${turn},"now":true}`);
  await sleep(3000);
  k.ws.send(`{"id":901,"type":"lockIn","orders":[${deep}],"turn":${turn}}`);
  await n.ask({ type: "lockIn", orders: [], turn }, 15000);
  await sleep(1500);
  const hn = await n.ask({ type: "hello" });
  console.log(`after the deep order's turn: turn ${turnOf(hn)}`);
  writeFileSync(FILE, JSON.stringify({ id, code, NATE, KIT, turn: turnOf(hn), goldWire, goldHello: goldOf(hk) }));
  n.ws.close();
  k.ws.close();
} else {
  const saved = JSON.parse(readFileSync(FILE, "utf8"));
  const n = page(saved.NATE, saved.id), k = page(saved.KIT, saved.id);
  await Promise.all([n.open, k.open]);
  const hn = await n.ask({ type: "hello" });
  const hk = await k.ask({ type: "hello" });
  console.log(`after the room restarted: Nate sees turn ${turnOf(hn)} (was ${saved.turn}); Kit's gold ${JSON.stringify(goldOf(hk))} (was ${JSON.stringify(saved.goldHello)}); errors: ${JSON.stringify(hn.error ?? hk.error ?? null)}`);
  const lists = await (await fetch(`${BASE}/api/games`, { headers: { "X-Dev-Email": saved.NATE } })).json();
  console.log(`Nate's list: ${JSON.stringify(lists.games?.map((g) => ({ turn: g.turn, status: g.status })))}`);
  n.ws.close();
  k.ws.close();
}
