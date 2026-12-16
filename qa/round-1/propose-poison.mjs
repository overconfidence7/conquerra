/** QA round 1, C6 on real workerd: one person locks in {kind:"propose"} with no offer. What do the others see? */
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function page(email, id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws${code ? `?code=${code}` : ""}`, { headers: { "X-Dev-Email": email } });
  let next = 1; const waiting = new Map(); const pushes = [];
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id)); else pushes.push(m); };
  const open = new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = bad)));
  return { ws, open, pushes, ask: (b, ms = 15000) => Promise.race([new Promise((ok) => { const id = next++; waiting.set(id, ok); ws.send(JSON.stringify({ ...b, id })); }), sleep(ms).then(() => ({ timeout: true }))]) };
}
const turnOf = (h) => h?.start?.view?.turn;
const NATE = `nate+p${Date.now()}@qa.test`, KIT = `kit+p${Date.now()}@qa.test`;
const { id, code } = await (await fetch(`${BASE}/api/games`, { method: "POST", headers: { "content-type": "application/json", "X-Dev-Email": NATE }, body: JSON.stringify({ settings: { mapId: "embervale", bots: 3, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds: 180 }, leadersRun: true }) })).json();
const n = page(NATE, id), k = page(KIT, id, code);
await Promise.all([n.open, k.open]);
await n.ask({ type: "hello" }); await k.ask({ type: "hello" });
await k.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: false } });
await n.ask({ type: "table", act: { do: "start", withBots: true } });
await sleep(1500);
const t0 = turnOf(await n.ask({ type: "hello" }));
const kAns = k.ask({ type: "lockIn", orders: [{ id: "a", kind: "propose" }], turn: t0 }, 10000);
await sleep(500);
const nAns = await n.ask({ type: "lockIn", orders: [], turn: t0 }, 10000);
console.log(`turn ${t0}: Nate's lock-in answer: ${JSON.stringify(nAns).slice(0, 140)}; Kit's: ${JSON.stringify(await kAns).slice(0, 100)}`);
const pushesBefore = n.pushes.length;
console.log("waiting out the 3-minute clock twice...");
await sleep(400_000);
const h = await n.ask({ type: "hello" });
const list = await (await fetch(`${BASE}/api/games`, { headers: { "X-Dev-Email": NATE } })).json();
console.log(`after 6.7 minutes: Nate's hello says turn ${turnOf(h)} (error ${JSON.stringify(h.error ?? null)}); pushes to Nate's page since: ${n.pushes.length - pushesBefore} (${n.pushes.slice(pushesBefore).map((p) => Object.keys(p).join("/")).join(", ").slice(0, 200)}); his list says turn ${list.games?.[0]?.turn}`);
n.ws.close(); k.ws.close();
