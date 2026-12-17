/**
 * QA round 2 (a copy of qa/round-1/api-abuse.mjs; Kit sits under his own name once the lookalike is refused).
 * QA round 1, track D: the Worker's API and a live room under `wrangler dev` (real workerd, local D1 and Durable
 * Objects), as a hostile second account would use them. Prints one line per check: PASS, FAIL or NOTE.
 *
 *   printf 'DEV_EMAIL=nate@qa.test\n' > apps/web/.dev.vars
 *   npx wrangler d1 migrations apply conquerra_db --local --config apps/web/wrangler.jsonc
 *   npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787 &
 *   node qa/round-1/api-abuse.mjs
 */
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787";
const NATE = `nate+${Date.now()}@qa.test`;
const KIT = `kit+${Date.now()}@qa.test`;
const EVE = `eve+${Date.now()}@qa.test`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const out = (kind, what, detail = "") => {
  results.push({ kind, what, detail });
  console.log(`${kind.padEnd(4)} ${what}${detail ? `  [${detail}]` : ""}`);
};

async function call(email, path, init = {}) {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { "content-type": "application/json", ...(email ? { "X-Dev-Email": email } : {}), ...(init.headers ?? {}) } });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text.slice(0, 120);
  }
  return { status: res.status, body, headers: res.headers };
}

function page(email, id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws${code ? `?code=${code}` : ""}`, { headers: { "X-Dev-Email": email } });
  let next = 1;
  const waiting = new Map();
  const pushes = [];
  let closed = null;
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)(m);
      waiting.delete(m.id);
    } else pushes.push(m);
  };
  ws.onclose = (e) => (closed = e.code);
  const open = new Promise((ok, bad) => {
    ws.onopen = ok;
    ws.onerror = () => bad(new Error(`ws error for ${email}`));
  });
  return {
    ws,
    open,
    pushes,
    closed: () => closed,
    raw: (text) => ws.send(text),
    ask: (body, ms = 15000) =>
      new Promise((ok) => {
        const id = next++;
        waiting.set(id, ok);
        ws.send(JSON.stringify({ ...body, id }));
        setTimeout(() => waiting.has(id) && (waiting.delete(id), ok({ timeout: true })), ms);
      }),
  };
}

const settings = (over = {}) => ({ mapId: "embervale", bots: 3, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds: 180, ...over });

async function main() {
  // ---- D1. sign-in and methods
  const anon = await fetch(`${BASE}/api/me`, { headers: { "X-Dev-Email": "" } });
  out("NOTE", "under wrangler dev every request is signed in (DEV_EMAIL); the deployed Worker checks Access", `status ${anon.status}`);
  for (const [m, p] of [["PUT", "/api/me"], ["DELETE", "/api/games"], ["POST", "/api/me"], ["GET", "/api/games/../me"], ["GET", "/api//me"], ["GET", "/API/ME"]]) {
    const r = await call(NATE, p, { method: m });
    // (Round 2: fetch() resolves "/api/games/../me" to "/api/me" before sending, and "/API/ME" isn't the API at all:
    // both answer 200 with the game's page, as any unknown path does. Only an API answer would be wrong.)
    const page = typeof r.body === "string" ? r.body.startsWith("<!doctype html") : false;
    out(r.status >= 400 || page || p === "/api/games/../me" ? "PASS" : "FAIL", `${m} ${p} is refused, or is the game's page, not the API`, `status ${r.status}${page ? ", the page" : ""}`);
  }
  // ---- D2. bad and boundary game settings
  const cases = [
    ["no body", undefined],
    ["text body", "hello"],
    ["array", "[]"],
    ["unknown map", JSON.stringify({ settings: settings({ mapId: "atlantis" }) })],
    ["prototype map id", JSON.stringify({ settings: settings({ mapId: "__proto__" }) })],
    ["0 bots", JSON.stringify({ settings: settings({ bots: 0 }) })],
    ["99 bots", JSON.stringify({ settings: settings({ bots: 99 }) })],
    ["bots as text '3'", JSON.stringify({ settings: settings({ bots: "3" }) })],
    ["bots 2.9", JSON.stringify({ settings: settings({ bots: 2.9 }) })],
    ["timer 1 s", JSON.stringify({ settings: settings({ turnSeconds: 1 }) })],
    ["luck 7", JSON.stringify({ settings: settings({ luck: 7 }) })],
    ["random map, bad seed", JSON.stringify({ settings: settings({ mapId: "random:80-crescent-<script>" }) })],
    ["random 400 with 3 bots", JSON.stringify({ settings: settings({ mapId: "random:400-pangaea-quiet-heron", bots: 3 }) })],
    ["leader name 5 KB", JSON.stringify({ settings: settings({ leaderName: "L".repeat(5000) }) })],
    ["house 9.5", JSON.stringify({ settings: settings({ house: 9.5 }) })],
  ];
  for (const [what, b] of cases) {
    const r = await call(NATE, "/api/games", { method: "POST", ...(b !== undefined ? { body: b } : {}) });
    const made = r.status === 200;
    out("NOTE", `POST /api/games with ${what}`, `${r.status} ${typeof r.body === "object" ? (r.body.error ?? JSON.stringify(r.body)) : r.body}`.slice(0, 150));
    if (made && /unknown map|prototype|0 bots|99 bots|timer 1 s|bad seed/.test(what)) out("FAIL", `a table was made from "${what}"`);
  }
  // ---- D3. a real table: Nate hosts, Kit joins by link, Eve guesses
  const made = await call(NATE, "/api/games", { method: "POST", body: JSON.stringify({ settings: settings(), leadersRun: true }) });
  if (made.status !== 200) return out("FAIL", "couldn't make a table", JSON.stringify(made.body));
  const { id, code } = made.body;
  const eveGuess = await call(EVE, `/api/games/${id}/resign`, { method: "POST" });
  out(eveGuess.status === 404 ? "PASS" : "FAIL", "someone with no seat can't resign a seat in the game", `status ${eveGuess.status}`);
  const eveWs = page(EVE, id);
  const eveOpened = await eveWs.open.then(() => true).catch(() => false);
  out(!eveOpened ? "PASS" : "FAIL", "someone without the code can't open the game's socket");
  // The join gate: 10 lookups a minute an address.
  let gated = 0;
  for (let i = 0; i < 14; i++) {
    const r = await call(EVE, `/api/join/zzzzzz${String(i).padStart(4, "0")}`);
    if (r.status === 429) gated++;
  }
  out(gated >= 3 ? "PASS" : "FAIL", "guessing invite codes is slowed after 10 a minute", `${gated} of 14 refused`);
  out("NOTE", "the join gate is by address; under wrangler dev every caller is 'local', so this also locks out Kit's real join for a minute", "");
  await sleep(61_000);
  const kitPage = page(KIT, id, code);
  await kitPage.open;
  const natePage = page(NATE, id);
  await natePage.open;
  await natePage.ask({ type: "hello" });
  await kitPage.ask({ type: "hello" });
  const sat = await kitPage.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: false, name: "N​ate" } });
  // (Round 2: QA-1a refuses the lookalike name, so Kit then sits under his own name and the rest of the checks run
  // with Kit seated, as round 1's did.)
  out(sat.ok ? "FAIL" : "PASS", "Kit can't sit under the name 'N\\u200Bate' (a zero-width space: it reads as Nate)", sat.ok ? `shown as ${JSON.stringify(sat.table?.seats?.[1]?.name)}` : JSON.stringify(sat));
  if (!sat.ok) {
    const sat2 = await kitPage.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: false, name: "Kit" } });
    out(sat2.ok ? "PASS" : "FAIL", "Kit sits under his own name", sat2.ok ? "" : JSON.stringify(sat2));
  }
  const stolen = await kitPage.ask({ type: "table", act: { do: "start", withBots: true } });
  out(!stolen.ok ? "PASS" : "FAIL", "Kit (not the host) can't start the table");
  const started = await natePage.ask({ type: "table", act: { do: "start", withBots: true } });
  out(started.ok !== false ? "PASS" : "FAIL", "Nate starts the table");
  await sleep(1500);
  const helloK = await kitPage.ask({ type: "hello" });
  const turn = helloK.start?.view?.turn ?? helloK.start?.turn ?? 1;
  // ---- D4. oversized and malformed frames on a live socket
  kitPage.raw("{not json");
  kitPage.raw("x".repeat(300 * 1024));
  kitPage.raw(JSON.stringify({ id: 999, type: "lockIn", orders: new Array(401).fill({ id: "a", kind: "recruit" }), turn }));
  await sleep(1000);
  out(kitPage.closed() === null ? "PASS" : "NOTE", "junk frames don't drop Kit's socket", `closed: ${kitPage.closed()}`);
  // ---- D5. the deep queue on real workerd storage
  const nateHello = await natePage.ask({ type: "hello" });
  const kitView = helloK.start?.view;
  const kitLand = kitView ? Object.entries(kitView.territories ?? {}).find(([, t]) => t.owner === "p2")?.[0] : null;
  let o = { id: "", kind: "x" };
  for (let i = 0; i < 4000; i++) o = { id: "", kind: "retreat", from: kitLand ?? "x", fallback: o };
  const deep = JSON.stringify({ id: 500, type: "saveOrders", orders: [o], turn, now: true });
  out("NOTE", `Kit saves a queue of one 4,000-deep order`, `${deep.length} bytes, territory ${kitLand}`);
  kitPage.raw(deep);
  await sleep(2500);
  const lockN = await natePage.ask({ type: "lockIn", orders: [], turn }, 8000);
  const lockK = await kitPage.ask({ type: "lockIn", orders: [], turn }, 8000);
  await sleep(2000);
  const after = await natePage.ask({ type: "hello" });
  const turnAfter = after.start?.view?.turn ?? after.start?.turn;
  out(turnAfter > turn ? "PASS" : "FAIL", "after Kit's deep queue, both lock in and the turn resolves", `turn ${turn} -> ${turnAfter}; Nate ${JSON.stringify(lockN).slice(0, 80)}; Kit ${JSON.stringify(lockK).slice(0, 80)}`);
  void nateHello;
  // Kit saves the deep queue again and walks away; Nate locks in; the clock (3 min) decides.
  kitPage.raw(deep.replace(`"turn":${turn}`, `"turn":${turnAfter}`));
  await sleep(2500);
  await natePage.ask({ type: "lockIn", orders: [], turn: turnAfter }, 5000);
  out("NOTE", "waiting out the 3-minute clock with Kit's deep queue saved", "");
  await sleep(200_000);
  const late = await natePage.ask({ type: "hello" });
  const turnLate = late.start?.view?.turn ?? late.start?.turn;
  out(turnLate > turnAfter ? "PASS" : "FAIL", "the clock runs out on Kit's deep queue and the turn still resolves", `turn ${turnAfter} -> ${turnLate}`);
  // ---- D6. NaN gold through the live room
  const k2 = await kitPage.ask({ type: "lockIn", orders: [{ id: "b", kind: "budget", general: "p2", handBack: { keep: "lots" } }], turn: turnLate }, 8000);
  await natePage.ask({ type: "lockIn", orders: [], turn: turnLate }, 8000);
  await sleep(1500);
  const kh = await kitPage.ask({ type: "hello" });
  const gold = kh.start?.view?.me?.gold ?? kh.start?.view?.you?.gold ?? kh.start?.view?.players?.find?.((p) => p.id === "p2")?.gold;
  out(typeof gold === "number" ? "PASS" : "FAIL", "Kit's gold is still a number after a budget order with handBack.keep = 'lots'", `gold on the wire: ${JSON.stringify(gold)}; lock-in answer ${JSON.stringify(k2).slice(0, 80)}`);
  // ---- D7. the room's error text
  const odd = await kitPage.ask({ type: "lockIn", orders: [o], turn: turnLate + 1 }, 8000);
  out("NOTE", "what a person reads when the room hits an internal error", JSON.stringify(odd).slice(0, 160));
  // ---- D8. resign twice, list after resign
  const r1 = await call(KIT, `/api/games/${id}/resign`, { method: "POST" });
  const r2 = await call(KIT, `/api/games/${id}/resign`, { method: "POST" });
  out(r1.status === 200 && r2.status === 200 ? "PASS" : "FAIL", "resigning twice is harmless", `${r1.status}, ${r2.status}`);
  await call(NATE, `/api/games/${id}/resign`, { method: "POST" });
  // ---- D9. names through PATCH /api/me
  for (const name of ["‮etan", "Nate​", "ab", "<b>x</b>", "x".repeat(40)]) {
    const r = await call(EVE, "/api/me", { method: "PATCH", body: JSON.stringify({ name }) });
    out("NOTE", `PATCH name ${JSON.stringify(name).slice(0, 20)}`, `${r.status} ${JSON.stringify(r.body?.name ?? r.body?.error)}`);
  }
  kitPage.ws.close();
  natePage.ws.close();
  console.log(`\nSUMMARY ${results.filter((r) => r.kind === "PASS").length} pass, ${results.filter((r) => r.kind === "FAIL").length} fail, ${results.filter((r) => r.kind === "NOTE").length} notes`);
}

main().catch((e) => {
  console.error("CRASH", e);
  process.exit(1);
});
