/**
 * QA round 2, Part 1: a grammar fuzzer for orders, run with coverage on.
 *
 * Every game here is a real bot game (Captains, the Fallen when knocked out, deals between bots), and each turn every
 * seat's queue is mixed with orders built from `OrderBody`'s grammar: every kind, every field, values that are right
 * (ids this seat can see, its own spies and deals, offers to real seats) and values that are wrong (prototype names,
 * NaN, text for numbers, deep chains, unknown kinds). The queue goes through the room's door (`cleanOrders`, with the
 * table's seats), then the engine. Each turn it checks: nothing throws; troops, gold, purses and influence are whole,
 * finite and not negative; `Object.prototype` is untouched; every view and replay can be made; and (every 5th turn)
 * the same turn played twice gives the same state.
 *
 *   npx tsx qa/round-2/fuzz-orders.ts <games> <seed>          (prints a summary; exit 1 if any check failed)
 * Under coverage (c8 from a scratch folder, so nothing is added to the repo):
 *   NODE_V8_COVERAGE=qa/round-2/out/cov npx tsx qa/round-2/fuzz-orders.ts 40 a
 */
import { defaultRules, SPECIALIST_TYPES } from "@conquerra/content";
import { maps } from "@conquerra/content/maps";
import { captainBot, fallenBot } from "@conquerra/bots";
import {
  cleanOrders,
  createGame,
  indexMap,
  replayFor,
  resolveTurn,
  stateFingerprint,
  viewFor,
  DEAL_KINDS,
  WORLD_EVENT_KINDS,
  type GameContext,
  type GameState,
  type Order,
  type OrdersByPlayer,
} from "@conquerra/engine";

const games = Number(process.argv[2] ?? 20);
const seedArg = process.argv[3] ?? "qa2";

function rng(seedStr: string) {
  let s = 2166136261;
  for (const ch of seedStr) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
}

const BAD_IDS: unknown[] = ["__proto__", "constructor", "toString", "hasOwnProperty", "", "x".repeat(300), 7, null, {}, [], true];
const BAD_NUMS: unknown[] = [-1, 0.5, 1.5, -0.0001, 1e12, Number.NaN, Infinity, "5", "lots", null, {}, [], true];
const MAPS = ["embervale", "wyrmland", "rootholm", "krakenmere", "conquest", "greatmarch"].filter((m) => maps[m]);
const PRESETS = ["onlyIfStronger", "holdIfThreatened", "retreatIfOutnumbered", "followThrough", "reinforceIfHit", "__proto__"];
const INSTRUCTIONS = ["hold", "military", "cleanup", "economy", "realm", "defend", "push", "expand", "raid", "pushBack", "front", "report", "buildUp", "culture", "fortify", "attack"];
const CONDITIONS = ["owns", "notOwns", "enemyNotGrown", "outnumbered", "attackedThisTurn", "ownerIs", "minTroops", "maxTroops", "goldAtLeast", "leaderAlive", "odds", "not", "weird"];

let failures: string[] = [];
const stats = { games: 0, turns: 0, sent: 0, dropped: 0, kinds: {} as Record<string, number>, keptKinds: {} as Record<string, number>, ends: {} as Record<string, number> };

function makeGen(r: () => number, ctx: GameContext, s: GameState, me: string) {
  const idx = indexMap(ctx.map);
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const mine = idx.ids.filter((t) => s.territories[t]!.owner === me);
  const near = [...new Set(mine.flatMap((t) => idx.neighbors.get(t) ?? []))];
  const others = s.players.map((p) => p.id).filter((p) => p !== me);
  const provinces = [...idx.provinceMembers.keys()];
  const spies = (s.spies ?? []).filter((y) => y.owner === me).map((y) => y.id);
  const deals = s.deals.filter((d) => d.a === me || d.b === me).map((d) => d.id);
  const bad = (p: number) => r() < p;
  const terr = () => (bad(0.08) ? pick(BAD_IDS) : r() < 0.5 && mine.length ? pick(mine) : r() < 0.7 && near.length ? pick(near) : pick(idx.ids));
  const who = () => (bad(0.08) ? pick(BAD_IDS) : r() < 0.3 ? me : others.length ? pick(others) : me);
  const n = (hi = 12) => (bad(0.1) ? pick(BAD_NUMS) : Math.floor(r() * hi));
  const prov = () => (bad(0.08) ? pick(BAD_IDS) : pick(provinces));
  const amount = (enough: boolean) => (bad(0.08) ? pick(BAD_NUMS) : pick<unknown>(["all", ...(enough ? ["enough"] : []), { share: pick([0.25, 0.5, 0.75, 0.3]) }, n(15)]));
  const condition = (d = 0): unknown => {
    const kind = pick(CONDITIONS);
    switch (kind) {
      case "ownerIs":
        return { kind, territory: terr(), player: r() < 0.3 ? null : who() };
      case "minTroops":
      case "maxTroops":
        return { kind, territory: terr(), count: n() };
      case "goldAtLeast":
        return { kind, amount: n(30) };
      case "leaderAlive":
        return { kind };
      case "odds":
        return { kind, atLeast: pick(["likely", "guaranteed", "maybe"]) };
      case "not":
        return { kind, condition: d < 4 ? condition(d + 1) : { kind: "leaderAlive" } };
      default:
        return { kind, territory: terr() };
    }
  };
  const instruction = (): unknown => {
    if (r() < 0.15) return null;
    const kind = pick(INSTRUCTIONS);
    switch (kind) {
      case "defend":
        return r() < 0.5 ? { kind, territory: terr() } : { kind, player: who() };
      case "push":
      case "expand":
        return { kind, territory: terr() };
      case "raid":
      case "pushBack":
        return { kind, player: who() };
      case "front":
        return { kind, provinces: [prov(), prov()] };
      case "report":
        return { kind, to: who() };
      case "buildUp":
      case "culture":
        return { kind, province: prov() };
      case "fortify":
        return r() < 0.5 ? { kind } : { kind, player: who() };
      default:
        return { kind };
    }
  };
  const side = () => ({ ...(r() < 0.5 ? { gold: n(20) } : {}), ...(r() < 0.3 ? { perTurn: n(5) } : {}), ...(r() < 0.3 ? { land: [terr()] } : {}) });
  const terms = (): unknown => {
    const kind = bad(0.05) ? pick(BAD_IDS) : pick(DEAL_KINDS);
    switch (kind) {
      case "truce":
        return { kind, scope: pick<unknown>([{ kind: "all" }, { kind: "province", province: prov() }, { kind: "borders", borders: [[terr(), terr()]] }, { kind: "borders" }, {}]), turns: n(8), ...(r() < 0.2 ? { until: who() } : {}) };
      case "trade":
        return { kind, give: side(), get: side(), ...(r() < 0.4 ? { turns: n(6) } : {}) };
      case "war":
        return { kind, target: who(), turns: n(8) };
      case "passage":
        return { kind, turns: n(8), mutual: r() < 0.5 };
      default:
        return { kind };
    }
  };
  let k = 0;
  const order = (depth = 0): Record<string, unknown> => {
    const kinds = ["recruit", "hire", "hireSpy", "invest", "spy", "build", "move", "retreat", "advance", "instruct", "budget", "release", "worldEvent", "spoils", "propose", "answer", "break", "nonsense"];
    const kind = pick(kinds);
    let o: Record<string, unknown>;
    switch (kind) {
      case "recruit":
        o = { kind, territory: terr(), count: amount(false) };
        break;
      case "hire":
        o = { kind, territory: terr(), specialist: bad(0.1) ? pick(BAD_IDS) : pick(SPECIALIST_TYPES) };
        break;
      case "hireSpy":
      case "invest":
        o = { kind, territory: terr() };
        break;
      case "spy":
        o = { kind, spy: spies.length && r() < 0.8 ? pick(spies) : pick(["y1", "y2", ...BAD_IDS]), to: r() < 0.2 ? null : prov() };
        break;
      case "build":
        o = { kind, territory: terr(), building: bad(0.1) ? pick(BAD_IDS) : pick(Object.keys(ctx.rules.buildings)) };
        break;
      case "move": {
        const from = mine.length && r() < 0.8 ? pick(mine) : terr();
        const nb = typeof from === "string" && idx.byId.has(from) ? (idx.neighbors.get(from) ?? []) : [];
        o = { kind, from, to: nb.length && r() < 0.8 ? pick(nb) : terr(), troops: amount(true) };
        if (r() < 0.15) o.via = terr();
        if (r() < 0.1) o.through = [terr(), terr()];
        if (r() < 0.2) o.specialists = r() < 0.5 ? "all" : [pick(SPECIALIST_TYPES)];
        if (r() < 0.2) o.withLeader = r() < 0.8 ? true : "yes";
        if (r() < 0.05) o.withGeneral = who();
        break;
      }
      case "retreat":
        o = { kind, from: terr() };
        break;
      case "advance":
        o = { kind, from: terr(), ...(r() < 0.3 ? { withLeader: true } : {}), ...(r() < 0.05 ? { withGeneral: who() } : {}) };
        break;
      case "instruct":
        o = { kind, general: who(), ...(r() < 0.3 ? { role: r() < 0.9 ? "steward" : "boss" } : {}), instruction: instruction() };
        break;
      case "budget":
        o = { kind, general: who(), ...(r() < 0.3 ? { role: "steward" } : {}) };
        if (r() < 0.6) o.budget = r() < 0.5 ? { share: bad(0.1) ? pick(BAD_NUMS) : r() } : { gold: n(20) };
        if (r() < 0.3) o.takeBack = r() < 0.8 ? r() * 20 : pick(BAD_NUMS);
        if (r() < 0.3) o.handBack = { keep: r() < 0.8 ? r() * 20 : pick(BAD_NUMS) };
        break;
      case "release":
        o = { kind, general: who(), ...(r() < 0.3 ? { role: "steward" } : {}) };
        break;
      case "worldEvent":
        o = { kind, event: bad(0.05) ? pick(BAD_IDS) : pick(WORLD_EVENT_KINDS), target: terr(), ...(r() < 0.4 ? { across: terr() } : {}), influence: r() < 0.85 ? r() * 12 : pick(BAD_NUMS) };
        break;
      case "spoils":
        o = { kind, set: pick(["sword", "tower", "laurel", "mixed", "crown"]), ...(r() < 0.5 ? { territory: terr() } : {}), ...(r() < 0.4 ? { building: pick(Object.keys(ctx.rules.buildings)) } : {}) };
        break;
      case "propose":
        o = { kind, offer: { id: `f${k}`, from: r() < 0.85 ? me : who(), to: who(), terms: terms(), bond: pick(["handshake", "binding", "pinky"]), ...(r() < 0.2 ? { note: "a word \u202e" } : {}) } };
        break;
      case "answer":
        o = { kind, from: who(), offer: pick(["f1", "f2", `o${k}`, ...BAD_IDS]), accept: r() < 0.5 };
        break;
      case "break":
        o = { kind, deal: deals.length && r() < 0.8 ? pick(deals) : pick(["d1", ...BAD_IDS]), ...(r() < 0.3 ? { note: "no" } : {}) };
        break;
      default:
        o = { kind: pick(BAD_IDS) };
    }
    o = { id: r() < 0.97 ? `q${me}-${k++}` : pick(BAD_IDS), ...o };
    if (r() < 0.12) o.conditions = [condition(), ...(r() < 0.3 ? [condition()] : [])];
    if (r() < 0.1 && depth < 7) o.fallback = order(depth + 1);
    if (r() < 0.1 && depth < 7) o.then = order(depth + 1);
    if (r() < 0.05) o.timing = pick(["first", "last", "middle"]);
    if (r() < 0.05) o.preset = { id: pick(PRESETS), ...(r() < 0.5 ? { next: terr() } : {}) };
    if (r() < 0.03) o.general = who();
    if (r() < 0.03) o.steward = who();
    if (r() < 0.02) o.extra = { junk: true };
    const kk = typeof o.kind === "string" && o.kind.length < 20 ? o.kind : "(not a kind)";
    stats.kinds[kk] = (stats.kinds[kk] ?? 0) + 1;
    return o;
  };
  /** A real order with one field swapped for something else. */
  const mutate = (real: Order): unknown => {
    const o = structuredClone(real) as Record<string, unknown>;
    const keys = Object.keys(o).filter((x) => x !== "kind");
    const key = keys.length ? pick(keys) : "id";
    o[key] = pick<unknown>([...BAD_IDS, ...BAD_NUMS, terr(), who(), n()]);
    return o;
  };
  return { order, mutate };
}

function checkState(s: GameState, ctx: GameContext, where: string) {
  const bad: string[] = [];
  const whole = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;
  for (const [id, t] of Object.entries(s.territories)) if (!whole(t.troops)) bad.push(`${id}.troops=${t.troops}`);
  for (const p of s.players) {
    if (!whole(p.gold)) bad.push(`${p.id}.gold=${p.gold}`);
    const any = p as unknown as Record<string, unknown>;
    if (any.influence !== undefined && !(typeof any.influence === "number" && Number.isFinite(any.influence) && (any.influence as number) >= 0)) bad.push(`${p.id}.influence=${String(any.influence)}`);
  }
  const deep = (v: unknown, path: string, depth = 0): void => {
    if (depth > 6) return;
    if (typeof v === "number" && !Number.isFinite(v)) bad.push(`${path}=${v}`);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) deep(x, `${path}.${k}`, depth + 1);
  };
  deep(s, "state");
  if (Object.keys(Object.prototype).length || ({} as Record<string, unknown>).kind !== undefined) bad.push("Object.prototype polluted");
  for (const t of Object.keys(s.territories)) if (!indexMap(ctx.map).byId.has(t)) bad.push(`unknown territory key ${t}`);
  if (bad.length) failures.push(`${where}: ${bad.slice(0, 6).join("; ")}`);
}

const r0 = rng(seedArg);
for (let g = 0; g < games; g++) {
  const r = rng(`${seedArg}-${g}`);
  const mapId = MAPS[g % MAPS.length]!;
  const ctx: GameContext = { map: maps[mapId]!, rules: defaultRules };
  const players = 2 + Math.floor(r0() * 4);
  const settings = { diplomacy: r() < 0.8, fallen: r() < 0.8, spoils: r() < 0.8, fate: r() < 0.7, spies: r() < 0.7, fog: r() < 0.7 ? true : r() < 0.5 ? "blackout" : false, luck: r() < 0.2 ? 0 : 0.3 } as const;
  let s = createGame(ctx, { gameId: `fz${g}`, seed: `${seedArg}-${g}`, players: Array.from({ length: players }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` })), settings: settings as never, startBonus: true });
  const ids = s.players.map((p) => p.id);
  stats.games++;
  let turn = 0;
  while (!s.winner && turn < 45) {
    turn++;
    const raw: Record<string, unknown[]> = {};
    for (const p of s.players) {
      const v = viewFor(ctx, s, p.id);
      const gen = makeGen(r, ctx, s, p.id);
      const real = p.eliminatedTurn === null ? captainBot.plan(ctx, v) : s.settings.fallen ? fallenBot.plan(ctx, v) : [];
      const q: unknown[] = [];
      for (const o of real) q.push(r() < 0.1 ? gen.mutate(o) : o);
      const extra = Math.floor(r() * 8);
      for (let i = 0; i < extra; i++) q.push(gen.order());
      raw[p.id] = q;
    }
    const orders: OrdersByPlayer = {};
    for (const [pid, q] of Object.entries(raw)) {
      let cleaned;
      try {
        cleaned = cleanOrders(JSON.parse(JSON.stringify(q)), { ...ctx, players: ids });
      } catch (e) {
        failures.push(`g${g} t${turn} cleanOrders threw: ${(e as Error).message}`);
        continue;
      }
      if (!cleaned) continue;
      stats.sent += q.length;
      stats.dropped += cleaned.dropped;
      for (const o of cleaned.orders) stats.keptKinds[o.kind] = (stats.keptKinds[o.kind] ?? 0) + 1;
      orders[pid] = cleaned.orders;
    }
    let res;
    const before = s;
    try {
      res = resolveTurn(ctx, s, orders);
    } catch (e) {
      failures.push(`g${g} ${mapId} t${turn} resolveTurn threw: ${(e as Error).stack?.split("\n").slice(0, 3).join(" | ")}`);
      break;
    }
    if (turn % 5 === 0) {
      const again = resolveTurn(ctx, JSON.parse(JSON.stringify(before)), JSON.parse(JSON.stringify(orders)));
      if (stateFingerprint(again.state) !== stateFingerprint(res.state)) failures.push(`g${g} t${turn}: the same turn twice gave two states`);
    }
    s = res.state;
    checkState(s, ctx, `g${g} ${mapId} t${turn}`);
    for (const p of s.players) {
      try {
        viewFor(ctx, s, p.id);
        replayFor(ctx, before, res, p.id);
      } catch (e) {
        failures.push(`g${g} t${turn} view/replay for ${p.id} threw: ${(e as Error).message}`);
      }
    }
    stats.turns++;
  }
  stats.ends[String(s.endReason ?? "running")] = (stats.ends[String(s.endReason ?? "running")] ?? 0) + 1;
}

failures = [...new Set(failures)];
console.log(JSON.stringify({ seed: seedArg, ...stats, dropShare: +(stats.dropped / Math.max(1, stats.sent)).toFixed(3), failures: failures.length }, null, 1));
for (const f of failures.slice(0, 40)) console.log("FAIL", f);
process.exit(failures.length ? 1 : 0);
