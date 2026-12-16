/**
 * QA round 1, track A: the engine against a hostile client.
 * The existing property test (packages/engine/test/properties.test.ts) throws random move, recruit, hire, invest,
 * retreat, advance and build orders at Embervale with 3 players. This goes where it doesn't: every other order kind,
 * ids that are JavaScript's own property names, deep fallback and then chains, the 400-order cap filled, many seats,
 * and a save taken mid game and carried on.
 */
import { describe, expect, it } from "vitest";
import { defaultRules } from "@conquerra/content";
import { maps } from "@conquerra/content/maps";
import { createGame, indexMap, replayFor, resolveTurn, stateFingerprint, viewFor, type GameContext, type GameState, type Order, type OrdersByPlayer } from "@conquerra/engine";

const HOSTILE_IDS = ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty", "valueOf", "", " ", "x".repeat(5000), "0", "-1", "NaN", "null"];
const HOSTILE_NUMS: unknown[] = [-1, -1e9, 1e12, Number.NaN, Infinity, -Infinity, 0.5, "5", null, undefined, {}, [], true];

function rnd(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
}

function ctxFor(mapId: string): GameContext {
  return { map: maps[mapId]!, rules: defaultRules };
}

function newGame(ctx: GameContext, n: number, seed: string, extra: Partial<GameState["settings"]> = {}): GameState {
  return createGame(ctx, {
    gameId: "qa",
    seed,
    players: Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` })),
    settings: { diplomacy: true, ...extra } as Partial<GameState["settings"]>,
  });
}

/** One hostile order: any kind, fields drawn from real ids, hostile ids and hostile numbers. */
function hostileOrder(r: () => number, ids: string[], players: string[], i: number): Order {
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const id = () => (r() < 0.75 ? pick(ids) : pick(HOSTILE_IDS));
  const num = () => (r() < 0.6 ? Math.floor(r() * 20) : pick(HOSTILE_NUMS));
  const who = () => (r() < 0.7 ? pick(players) : pick(HOSTILE_IDS));
  const kinds = ["move", "recruit", "hire", "hireSpy", "spy", "build", "invest", "retreat", "advance", "instruct", "budget", "release", "worldEvent", "nonsense"];
  const kind = pick(kinds);
  const base = { id: r() < 0.9 ? `o${i}` : pick(HOSTILE_IDS) } as Record<string, unknown>;
  switch (kind) {
    case "move":
      return { ...base, kind, from: id(), to: id(), via: r() < 0.2 ? id() : undefined, through: r() < 0.2 ? [id(), id()] : undefined, troops: r() < 0.5 ? num() : pick(["all", "enough", { share: num() }]), withLeader: r() < 0.3, withGeneral: r() < 0.1 ? who() : undefined, specialists: r() < 0.2 ? pick(["all", ["healer", "scout"], [pick(HOSTILE_IDS)]]) : undefined, timing: r() < 0.1 ? pick(["first", "last", "never"]) : undefined } as unknown as Order;
    case "recruit":
      return { ...base, kind, territory: id(), count: r() < 0.5 ? num() : { share: num() } } as unknown as Order;
    case "hire":
      return { ...base, kind, territory: id(), specialist: pick(["healer", "scout", "engineer", "__proto__", "dragon"]) } as unknown as Order;
    case "hireSpy":
      return { ...base, kind, territory: id() } as unknown as Order;
    case "spy":
      return { ...base, kind, spy: pick(["s1", "p1-spy-1", ...HOSTILE_IDS]), to: r() < 0.3 ? null : id() } as unknown as Order;
    case "build":
      return { ...base, kind, territory: id(), building: pick(["fort", "market", "barracks", "watchtower", "wall", "__proto__", "castle"]) } as unknown as Order;
    case "invest":
    case "retreat":
    case "advance":
      return { ...base, kind, territory: id(), from: id() } as unknown as Order;
    case "instruct":
      return { ...base, kind, general: who(), role: r() < 0.3 ? "steward" : undefined, instruction: r() < 0.3 ? null : { kind: pick(["attack", "defend", "hold", "__proto__"]), target: id() } } as unknown as Order;
    case "budget":
      return { ...base, kind, general: who(), role: r() < 0.3 ? "steward" : undefined, budget: r() < 0.5 ? { share: num(), cap: num() } : num(), takeBack: num(), handBack: r() < 0.3 ? { keep: num() } : undefined } as unknown as Order;
    case "release":
      return { ...base, kind, general: who() } as unknown as Order;
    case "worldEvent":
      return { ...base, kind, event: pick(["plague", "storm", "uprising", "__proto__"]), target: id(), across: id(), influence: num() } as unknown as Order;
    default:
      return { ...base, kind: pick(HOSTILE_IDS) } as unknown as Order;
  }
}

function invariants(ctx: GameContext, s: GameState, ids: string[]): string[] {
  const bad: string[] = [];
  for (const id of ids) {
    const t = s.territories[id]!;
    if (!Number.isInteger(t.troops) || t.troops < 0) bad.push(`${id} troops ${t.troops}`);
    if (t.owner && !s.players.some((p) => p.id === t.owner)) bad.push(`${id} owner ${t.owner} unknown`);
  }
  for (const k of Object.keys(s.territories)) if (!ids.includes(k)) bad.push(`extra territory key "${k.slice(0, 20)}"`);
  for (const p of s.players) {
    if (!Number.isFinite(p.gold) || p.gold < 0) bad.push(`${p.id} gold ${p.gold}`);
    if (p.leader.alive && s.territories[p.leader.territory!]?.owner !== p.id) bad.push(`${p.id} leader off own land`);
  }
  if (JSON.stringify(s).includes("NaN") || JSON.stringify(s).includes("null,null,null,null,null")) {
    // (JSON turns NaN into null; look for numbers that went missing.)
  }
  const walk = (v: unknown, path: string, depth: number) => {
    if (depth > 12 || bad.length > 20) return;
    if (typeof v === "number" && !Number.isFinite(v)) bad.push(`non-finite number at ${path}`);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, depth + 1);
  };
  walk(s, "state", 0);
  void ctx;
  return bad;
}

const protoClean = () => {
  const o = {} as Record<string, unknown>;
  return o.owner === undefined && o.troops === undefined && o.kind === undefined && Object.keys(Object.prototype).length === 0;
};

describe("A1. hostile orders of every kind, on every official map", () => {
  const mapIds = Object.keys(maps).filter((m) => !m.startsWith("_"));
  for (const mapId of mapIds) {
    it(`${mapId}: 12 turns of hostile and junk orders keep every invariant, never throw, never pollute Object.prototype`, () => {
      const ctx = ctxFor(mapId);
      const ids = indexMap(ctx.map).ids;
      const n = Math.min(ctx.map.maxPlayers, 6);
      const r = rnd(mapId.length * 7919);
      let s = newGame(ctx, n, `chaos-${mapId}`);
      const players = s.players.map((p) => p.id);
      const problems: string[] = [];
      for (let turn = 0; turn < 12 && !s.winner; turn++) {
        const orders: OrdersByPlayer = {};
        for (const p of players) orders[p] = Array.from({ length: 1 + Math.floor(r() * 30) }, (_, i) => hostileOrder(r, ids, players, i));
        const before = s;
        let res;
        try {
          res = resolveTurn(ctx, s, orders);
        } catch (e) {
          problems.push(`turn ${s.turn} threw: ${(e as Error).message?.slice(0, 200)}`);
          break;
        }
        s = res.state;
        problems.push(...invariants(ctx, s, ids).map((x) => `turn ${s.turn}: ${x}`));
        for (const p of players) {
          try {
            viewFor(ctx, s, p);
            replayFor(ctx, before, res, p);
          } catch (e) {
            problems.push(`turn ${s.turn} view/replay for ${p} threw: ${(e as Error).message?.slice(0, 200)}`);
          }
        }
      }
      expect(protoClean(), "Object.prototype was polluted").toBe(true);
      expect(problems.slice(0, 15)).toEqual([]);
    });
  }
});

describe("A2. deep chains", () => {
  const ctx = ctxFor("embervale");
  const ids = indexMap(ctx.map).ids;
  for (const depth of [50, 500, 3000, 12000]) {
    for (const link of ["fallback", "then"] as const) {
      it(`a ${link} chain ${depth} deep is refused or played without a crash`, () => {
        const s = newGame(ctx, 4, "deep");
        const mine = ids.find((id) => s.territories[id]!.owner === "p1")!;
        let o: Order = { id: "leaf", kind: "recruit", territory: mine, count: 1 } as Order;
        for (let i = 0; i < depth; i++) o = { id: `d${i}`, kind: "move", from: "__proto__", to: mine, troops: "all", [link]: o } as unknown as Order;
        const t0 = performance.now();
        let threw = "";
        try {
          resolveTurn(ctx, s, { p1: [o] });
        } catch (e) {
          threw = `${(e as Error).name}: ${(e as Error).message}`.slice(0, 160);
        }
        const ms = performance.now() - t0;
        // (QA session 1a: the log's own JSON.stringify overflows at 12,000 deep, after the engine has played the turn.)
        let bytes = "too deep to measure";
        try {
          bytes = `${JSON.stringify(o).length} bytes`;
        } catch {
          /* the measurement, not the engine */
        }
        console.log(`[A2] ${link} depth ${depth}: ${threw || "ok"} in ${ms.toFixed(0)} ms (JSON ${bytes})`);
        expect(threw).toBe("");
      });
    }
  }
});

describe("A3. the 400-order cap filled, at a 20-seat table", () => {
  it("Rootholm 20: 20 seats x 400 legal-looking moves resolve under the room's 30 s with time to spare", () => {
    const ctx = ctxFor("rootholm");
    const idx = indexMap(ctx.map);
    let s = newGame(ctx, 20, "cap");
    const times: number[] = [];
    for (let turn = 0; turn < 3; turn++) {
      const orders: OrdersByPlayer = {};
      for (const p of s.players) {
        const mine = idx.ids.filter((id) => s.territories[id]!.owner === p.id);
        orders[p.id] = Array.from({ length: 400 }, (_, i) => {
          const from = mine[i % Math.max(1, mine.length)] ?? idx.ids[0]!;
          const nb = idx.neighbors.get(from)!;
          return { id: `m${i}`, kind: "move", from, to: nb[i % nb.length]!, troops: 1, fallback: { id: `f${i}`, kind: "move", from, to: nb[(i + 1) % nb.length]!, troops: "all" } } as Order;
        });
      }
      const t0 = performance.now();
      s = resolveTurn(ctx, s, orders).state;
      times.push(performance.now() - t0);
    }
    console.log(`[A3] Rootholm 20 x 400 orders: ${times.map((t) => t.toFixed(0)).join(", ")} ms a turn`);
    expect(Math.max(...times)).toBeLessThan(10_000);
  });
});

describe("A4. a game stored mid-way carries on the same", () => {
  for (const mapId of ["embervale", "wyrmland", "rootholm"]) {
    it(`${mapId}: through JSON at every turn, the next turn is byte for byte the same`, () => {
      const ctx = ctxFor(mapId);
      const ids = indexMap(ctx.map).ids;
      const r = rnd(42);
      let a = newGame(ctx, Math.min(6, ctx.map.maxPlayers), "store");
      const players = a.players.map((p) => p.id);
      const diffs: string[] = [];
      for (let t = 0; t < 10 && !a.winner; t++) {
        const orders: OrdersByPlayer = {};
        for (const p of players) orders[p] = Array.from({ length: 10 }, (_, i) => hostileOrder(r, ids, players, i));
        const stored = JSON.parse(JSON.stringify(a)) as GameState;
        const x = resolveTurn(ctx, a, JSON.parse(JSON.stringify(orders)));
        const y = resolveTurn(ctx, stored, JSON.parse(JSON.stringify(orders)));
        if (stateFingerprint(x.state) !== stateFingerprint(y.state)) diffs.push(`turn ${a.turn}`);
        a = x.state;
      }
      expect(diffs).toEqual([]);
    });
  }
});

describe("A5. orders don't change the state they were given", () => {
  it("resolveTurn leaves its input state and orders untouched", () => {
    const ctx = ctxFor("wyrmland");
    const ids = indexMap(ctx.map).ids;
    const r = rnd(7);
    const s = newGame(ctx, 6, "pure");
    const players = s.players.map((p) => p.id);
    const orders: OrdersByPlayer = {};
    for (const p of players) orders[p] = Array.from({ length: 20 }, (_, i) => hostileOrder(r, ids, players, i));
    const sBefore = JSON.stringify(s);
    const oBefore = JSON.stringify(orders);
    resolveTurn(ctx, s, orders);
    expect(JSON.stringify(s) === sBefore, "state was changed").toBe(true);
    expect(JSON.stringify(orders) === oBefore, "orders were changed").toBe(true);
  });
});
