/**
 * QA session 1a: QA round 1's engine-chaos tracks A1 and A2 (apps/web/test/qa/engine-chaos.qa.ts), now in the main
 * suite. The engine is given hostile orders straight (no cleaner in front of it: belt and braces) of every kind, the
 * deal kinds and the Fallen's world events too, on every official map. It must never throw, never let a number go
 * NaN, and never touch Object.prototype. And chains thousands deep are refused or played, never thrown.
 */
import { describe, expect, it } from "vitest";
import { defaultRules } from "@conquerra/content";
import { maps } from "@conquerra/content/maps";
import { createGame, indexMap, replayFor, resolveTurn, viewFor, type GameContext, type GameState, type Order, type OrdersByPlayer } from "../src";

const HOSTILE_IDS = ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty", "valueOf", "maxPerArmy", "", " ", "x".repeat(500), "0", "-1", "NaN", "null"];
const HOSTILE_NUMS: unknown[] = [-1, -1e9, 1e12, Number.NaN, Infinity, -Infinity, 0.5, "5", "lots", null, undefined, {}, [], true];

function rnd(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
}

/** A game with diplomacy, and (with `fallen`) its last seat already knocked out with influence to spend: one of the Fallen. */
function newGame(ctx: GameContext, n: number, seed: string, fallen: boolean): GameState {
  const s = createGame(ctx, { gameId: "chaos", seed, players: Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` })), settings: { diplomacy: true } as Partial<GameState["settings"]> });
  if (!fallen) return s;
  s.settings.fallen = true;
  const out = s.players[n - 1]!;
  for (const t of Object.values(s.territories)) if (t.owner === out.id) t.owner = s.players[0]!.id;
  out.eliminatedTurn = 0;
  out.leader = { alive: false, territory: null };
  out.influence = 40;
  return s;
}

/** One hostile order: any kind, fields drawn from real ids, hostile ids and hostile numbers. */
function hostileOrder(r: () => number, ids: string[], players: string[], i: number): Order {
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const id = () => (r() < 0.75 ? pick(ids) : pick(HOSTILE_IDS));
  const num = () => (r() < 0.6 ? Math.floor(r() * 20) : pick(HOSTILE_NUMS));
  const who = () => (r() < 0.7 ? pick(players) : pick(HOSTILE_IDS));
  const maybe = <T,>(v: () => T, p = 0.5) => (r() < p ? v() : undefined);
  const terms = () =>
    pick<unknown>([
      undefined,
      null,
      { kind: "truce" },
      { kind: "truce", scope: pick([undefined, null, 5, { kind: "all" }, { kind: "province", province: id() }, { kind: "borders", borders: pick([[[id(), id()]], [[id()]], "x", []]) }]), turns: num(), until: maybe(who, 0.2) },
      { kind: "trade" },
      { kind: "trade", give: pick([undefined, null, { gold: num() }, { land: pick([[id()], "abc", 5]) }]), get: pick([undefined, { perTurn: num() }, {}]), turns: num() },
      { kind: "war", target: who(), turns: num() },
      { kind: "war", turns: num() },
      { kind: "passage", turns: num(), mutual: pick([true, false, "yes"]) },
      { kind: pick(HOSTILE_IDS) },
    ]);
  const kinds = ["move", "recruit", "hire", "hireSpy", "spy", "build", "invest", "retreat", "advance", "instruct", "budget", "release", "worldEvent", "spoils", "propose", "answer", "break", "nonsense"];
  const kind = pick(kinds);
  const base = {
    id: r() < 0.9 ? `o${i}` : pick(HOSTILE_IDS),
    ...(r() < 0.1 ? { conditions: pick<unknown>([5, "x", [null], [{ kind: "owns", territory: id() }], [{ kind: "not", condition: pick([null, 5, { kind: "minTroops", territory: id(), count: num() }]) }], [{ kind: "goldAtLeast", amount: num() }]]) } : {}),
    ...(r() < 0.05 ? { preset: pick<unknown>(["x", 5, null, { id: pick(["followThrough", "retreatIfOutnumbered", "__proto__"]), next: id() }]) } : {}),
    ...(r() < 0.05 ? { timing: pick(["first", "last", "never", 5]) } : {}),
  } as Record<string, unknown>;
  switch (kind) {
    case "move":
      return { ...base, kind, from: id(), to: id(), via: maybe(id, 0.2), through: maybe(() => pick<unknown>([[id(), id()], "ab", 5]), 0.2), troops: r() < 0.5 ? num() : pick(["all", "enough", { share: num() }]), withLeader: r() < 0.3, withGeneral: maybe(who, 0.1), specialists: maybe(() => pick(["all", ["cavalry", "scouts"], [pick(HOSTILE_IDS)], "x"]), 0.2) } as unknown as Order;
    case "recruit":
      return { ...base, kind, territory: id(), count: r() < 0.5 ? num() : { share: num() } } as unknown as Order;
    case "hire":
      return { ...base, kind, territory: id(), specialist: pick(["cavalry", "scouts", "engineers", "__proto__", "maxPerArmy", "dragon"]) } as unknown as Order;
    case "hireSpy":
      return { ...base, kind, territory: id() } as unknown as Order;
    case "spy":
      return { ...base, kind, spy: pick(["s1", "p1-spy-1", ...HOSTILE_IDS]), to: r() < 0.3 ? null : id() } as unknown as Order;
    case "build":
      return { ...base, kind, territory: id(), building: pick(["fort", "market", "barracks", "watchtower", "wall", "__proto__", "constructor", "castle"]) } as unknown as Order;
    case "invest":
    case "retreat":
    case "advance":
      return { ...base, kind, territory: id(), from: id() } as unknown as Order;
    case "instruct":
      return { ...base, kind, general: who(), role: r() < 0.3 ? "steward" : undefined, instruction: r() < 0.3 ? null : pick<unknown>([5, "x", { kind: pick(["push", "defend", "hold", "front", "report", "__proto__"]), territory: id(), player: who(), provinces: pick([[id()], "x"]), to: who() }]) } as unknown as Order;
    case "budget":
      return { ...base, kind, general: who(), role: r() < 0.3 ? "steward" : undefined, budget: r() < 0.5 ? { share: num(), gold: num() } : num(), takeBack: num(), handBack: r() < 0.3 ? pick<unknown>([{ keep: num() }, 5, "x"]) : undefined } as unknown as Order;
    case "release":
      return { ...base, kind, general: who() } as unknown as Order;
    case "worldEvent":
      return { ...base, kind, event: pick(["plague", "storm", "uprising", "mercenaries", "famine", "__proto__"]), target: id(), across: maybe(id), influence: num() } as unknown as Order;
    case "spoils":
      return { ...base, kind, set: pick(["sword", "tower", "laurel", "mixed", "__proto__", 5]), territory: maybe(id), building: maybe(() => pick(["fort", "__proto__", "toString", 5])) } as unknown as Order;
    case "propose":
      return { ...base, kind, offer: r() < 0.2 ? pick([undefined, null, 5, "x"]) : { id: pick(["o1", "o2", ...HOSTILE_IDS]), from: who(), to: who(), terms: terms(), bond: pick(["handshake", "binding", "x", undefined]), note: pick([undefined, "Fair.", 5, {}]) } } as unknown as Order;
    case "answer":
      return { ...base, kind, from: who(), offer: pick(["o1", "o2", 5, undefined]), accept: pick([true, false, "yes", undefined]) } as unknown as Order;
    case "break":
      return { ...base, kind, deal: pick(["d1", "d2", 5, undefined, "__proto__"]), note: pick([undefined, "Sorry.", 5, {}]) } as unknown as Order;
    default:
      return { ...base, kind: pick(HOSTILE_IDS) } as unknown as Order;
  }
}

function invariants(s: GameState, ids: string[]): string[] {
  const bad: string[] = [];
  for (const id of ids) {
    const t = s.territories[id]!;
    if (!Number.isInteger(t.troops) || t.troops < 0) bad.push(`${id} troops ${t.troops}`);
    if (t.owner && !s.players.some((p) => p.id === t.owner)) bad.push(`${id} owner ${t.owner} unknown`);
    if (t.building && !Object.hasOwn(defaultRules.buildings, t.building)) bad.push(`${id} building ${String(t.building)}`);
    if (t.construction && !Object.hasOwn(defaultRules.buildings, t.construction.building)) bad.push(`${id} construction ${String(t.construction.building)}`);
  }
  for (const k of Object.keys(s.territories)) if (!ids.includes(k)) bad.push(`extra territory key "${k.slice(0, 20)}"`);
  for (const p of s.players) {
    if (!Number.isFinite(p.gold) || p.gold < 0) bad.push(`${p.id} gold ${p.gold}`);
    for (const l of p.leaders ?? []) if (!Number.isFinite(l.purse) || l.purse < 0) bad.push(`${p.id} ${l.kind} purse ${l.purse}`);
    if (p.eliminatedTurn === null && p.leader.alive && s.territories[p.leader.territory!]?.owner !== p.id) bad.push(`${p.id} leader off own land`);
  }
  const walk = (v: unknown, path: string, depth: number) => {
    if (depth > 12 || bad.length > 20) return;
    if (typeof v === "number" && !Number.isFinite(v)) bad.push(`non-finite number at ${path}`);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, depth + 1);
  };
  walk(s, "state", 0);
  return bad;
}

const protoClean = () => {
  const o = {} as Record<string, unknown>;
  return o.owner === undefined && o.troops === undefined && o.kind === undefined && Object.keys(Object.prototype).length === 0;
};

describe("A1 (QA round 1). hostile orders of every kind, on every official map", () => {
  const mapIds = Object.keys(maps).filter((m) => !m.startsWith("_"));
  for (const mapId of mapIds) {
    for (const fallen of [false, true]) {
      it(`${mapId}${fallen ? ", with one of the Fallen" : ""}: 12 turns of hostile orders keep every invariant, never throw, never touch Object.prototype`, () => {
        const ctx: GameContext = { map: maps[mapId]!, rules: defaultRules };
        const ids = indexMap(ctx.map).ids;
        const n = Math.min(ctx.map.maxPlayers, 6);
        const r = rnd(mapId.length * 7919 + (fallen ? 17 : 0));
        let s = newGame(ctx, n, `chaos-${mapId}`, fallen);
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
          problems.push(...invariants(s, ids).map((x) => `turn ${s.turn}: ${x}`));
          for (const p of players) {
            try {
              JSON.stringify(viewFor(ctx, s, p));
              JSON.stringify(replayFor(ctx, before, res, p));
            } catch (e) {
              problems.push(`turn ${s.turn} view/replay for ${p} threw: ${(e as Error).message?.slice(0, 200)}`);
            }
          }
        }
        expect(protoClean(), "Object.prototype was polluted").toBe(true);
        expect(problems.slice(0, 15)).toEqual([]);
      });
    }
  }
});

describe("A2 (QA round 1). deep chains are refused or played, never thrown", () => {
  const ctx: GameContext = { map: maps.embervale!, rules: defaultRules };
  const ids = indexMap(ctx.map).ids;
  for (const depth of [50, 3000, 12000]) {
    for (const link of ["fallback", "then"] as const) {
      it(`a ${link} chain ${depth} deep`, () => {
        const s = newGame(ctx, 4, "deep", false);
        const mine = ids.find((id) => s.territories[id]!.owner === "p1")!;
        let o: Order = { id: "leaf", kind: "recruit", territory: mine, count: 1 };
        for (let i = 0; i < depth; i++) o = { id: `d${i}`, kind: "move", from: "__proto__", to: mine, troops: "all", [link]: o } as unknown as Order;
        let threw = "";
        try {
          resolveTurn(ctx, s, { p1: [o] });
        } catch (e) {
          threw = `${(e as Error).name}: ${(e as Error).message}`.slice(0, 160);
        }
        expect(threw).toBe("");
      });
    }
  }
});
