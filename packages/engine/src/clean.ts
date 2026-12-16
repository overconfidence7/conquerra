import { SPECIALIST_TYPES, type Rules } from "@conquerra/content";
import { SHARES } from "./amounts";
import { termsProblem } from "./diplomacy";
import { indexMap, type MapIndex } from "./mapIndex";
import {
  DEAL_KINDS,
  MILITARY_COMMANDS,
  STEWARD_COMMANDS,
  WORLD_EVENT_KINDS,
  type Condition,
  type DealTerms,
  type GameContext,
  type Instruction,
  type Offer,
  type Order,
  type PlayerId,
  type PresetId,
} from "./types";

/**
 * QA session 1a: the door every order comes through from a page (the online room, single player's worker, and the
 * Leaders' planning request). A page can send anything; the engine trusts the shape of what it's given. So each order
 * is rebuilt from its kind's own fields, each field checked (ids on this map, names in their lists, numbers finite,
 * whole and in range), its fallback and follow-up nested no deeper than the engine ever plays them. An order that
 * fails any check is dropped whole: nothing is guessed or repaired. The bots and the page never write one that fails
 * (a test plays 50 bot games' orders through it and counts no drops).
 */

/** At most this many orders in one queue (the room's cap since session 26). */
export const MAX_ORDERS = 400;
/** A fallback or follow-up chain nested deeper than this is refused (the engine plays 5 of each: resolve.ts). */
export const MAX_NESTING = 5;
/** Longest id (an order's, an offer's, a spy's or a deal's) and longest player id a page may send. */
const MAX_ID = 200;
/** Conditions on one order, and how deep "not" may nest. */
const MAX_CONDITIONS = 12;
const MAX_NOT = 3;
/** The biggest number an order may carry (troops, gold, influence): far beyond any game, short of overflow. */
const MAX_AMOUNT = 1_000_000_000;
/**
 * An offer's note, and a broken deal's: far above the page's own cap (protocol's NOTE_MAX, 120). Text is the room's
 * to cut and clean (QA session 1a, part 2); here a note only has to be a string of a sane length.
 */
const MAX_NOTE = 2000;

/** `table[key]` only if the table has that key itself (never one of JavaScript's own, such as `__proto__`). */
export function own<T>(table: Readonly<Record<string, T>>, key: unknown): T | undefined {
  return typeof key === "string" && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** What the cleaner checks against: the map and rules, and (when known) who sits at the table. */
export interface CleanContext extends GameContext {
  /** The seats in the game. When given, every player id an order names must be one of them. */
  players?: readonly PlayerId[];
}

/** Thrown inside the cleaner to drop the order being cleaned (never escapes it). */
class Drop extends Error {}
const drop = (): never => {
  throw new Drop();
};

class Cleaner {
  readonly idx: MapIndex;
  readonly rules: Rules;
  readonly players: ReadonlySet<string> | null;
  constructor(ctx: CleanContext) {
    this.idx = indexMap(ctx.map);
    this.rules = ctx.rules;
    this.players = ctx.players ? new Set(ctx.players) : null;
  }

  obj(v: unknown): Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : drop();
  }
  str(v: unknown, max = MAX_ID): string {
    return typeof v === "string" && v.length <= max ? v : drop();
  }
  bool(v: unknown): boolean {
    return typeof v === "boolean" ? v : drop();
  }
  /** A whole number from `min` to `max`. */
  whole(v: unknown, min = 0, max = MAX_AMOUNT): number {
    return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : drop();
  }
  /** A finite number from `min` to `max` (not necessarily whole). */
  num(v: unknown, min: number, max: number): number {
    return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : drop();
  }
  territory(v: unknown): string {
    return typeof v === "string" && this.idx.byId.has(v) ? v : drop();
  }
  province(v: unknown): string {
    return typeof v === "string" && this.idx.provinceMembers.has(v) ? v : drop();
  }
  player(v: unknown): string {
    const id = this.str(v, 64);
    return !this.players || this.players.has(id) ? id : drop();
  }
  oneOf<T extends string>(v: unknown, list: readonly T[]): T {
    return typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : drop();
  }
  building(v: unknown): string {
    return typeof v === "string" && Object.hasOwn(this.rules.buildings, v) ? v : drop();
  }
  /** "all", "enough" (moves only), a share chip, or an exact whole number. */
  amount(v: unknown, enough: boolean): number | "all" | "enough" | { share: 0.25 | 0.5 | 0.75 } {
    if (v === "all" || (enough && v === "enough")) return v;
    if (typeof v === "number") return this.whole(v);
    const o = this.obj(v);
    if (Object.keys(o).length !== 1) drop();
    return { share: (SHARES as readonly number[]).includes(o.share as number) ? (o.share as 0.25 | 0.5 | 0.75) : drop() };
  }
  /** Optional fields: present (and checked) or absent. `undefined` counts as absent, as JSON would drop it. */
  opt<T>(o: Record<string, unknown>, key: string, check: (v: unknown) => T): Record<string, T> {
    return o[key] === undefined ? {} : { [key]: check(o[key]) };
  }
  list<T>(v: unknown, max: number, each: (x: unknown) => T): T[] {
    if (!Array.isArray(v) || v.length > max) drop();
    return (v as unknown[]).map(each);
  }

  condition(v: unknown, depth = 0): Condition {
    const c = this.obj(v);
    switch (c.kind) {
      case "owns":
      case "notOwns":
      case "enemyNotGrown":
      case "outnumbered":
      case "attackedThisTurn":
        return { kind: c.kind, territory: this.territory(c.territory) };
      case "ownerIs":
        return { kind: c.kind, territory: this.territory(c.territory), player: c.player === null ? null : this.player(c.player) };
      case "minTroops":
      case "maxTroops":
        return { kind: c.kind, territory: this.territory(c.territory), count: this.whole(c.count) };
      case "goldAtLeast":
        return { kind: c.kind, amount: this.whole(c.amount) };
      case "leaderAlive":
        return { kind: c.kind };
      case "odds":
        return { kind: c.kind, atLeast: this.oneOf(c.atLeast, ["likely", "guaranteed"] as const) };
      case "not":
        return depth >= MAX_NOT ? drop() : { kind: c.kind, condition: this.condition(c.condition, depth + 1) };
    }
    return drop();
  }

  instruction(v: unknown): Instruction | null {
    if (v === null) return null;
    const i = this.obj(v);
    const kind = this.oneOf(i.kind, [...new Set([...MILITARY_COMMANDS, ...STEWARD_COMMANDS])]);
    switch (kind) {
      case "hold":
      case "military":
      case "cleanup":
      case "economy":
      case "realm":
        return { kind };
      case "defend":
        return i.territory !== undefined ? { kind, territory: this.territory(i.territory) } : { kind, player: this.player(i.player) };
      case "push":
      case "expand":
        return { kind, territory: this.territory(i.territory) };
      case "raid":
      case "pushBack":
        return { kind, player: this.player(i.player) };
      case "front": {
        const provinces = this.list(i.provinces, this.idx.provinceMembers.size, (x) => this.province(x));
        return { kind, provinces };
      }
      case "report":
        return { kind, to: this.player(i.to) };
      case "buildUp":
      case "culture":
        return { kind, province: this.province(i.province) };
      case "fortify":
        return { kind, ...this.opt(i, "player", (x) => this.player(x)) };
    }
    return drop();
  }

  terms(v: unknown): DealTerms {
    const t = this.obj(v);
    const kind = this.oneOf(t.kind, DEAL_KINDS);
    const turns = () => this.whole(t.turns, 0, 10_000);
    switch (kind) {
      case "truce": {
        const s = this.obj(t.scope);
        const scope =
          s.kind === "all"
            ? { kind: "all" as const }
            : s.kind === "province"
              ? { kind: "province" as const, province: this.province(s.province) }
              : s.kind === "borders"
                ? { kind: "borders" as const, borders: this.list(s.borders, this.idx.ids.length * 6, (b) => this.list(b, 2, (x) => this.territory(x))).map((b) => (b.length === 2 ? (b as [string, string]) : drop())) }
                : drop();
        return { kind, scope, turns: turns(), ...this.opt(t, "until", (x) => this.player(x)) };
      }
      case "trade": {
        const side = (x: unknown) => {
          const s = this.obj(x);
          return { ...this.opt(s, "gold", (g) => this.whole(g)), ...this.opt(s, "perTurn", (g) => this.whole(g)), ...this.opt(s, "land", (l) => this.list(l, this.idx.ids.length, (y) => this.territory(y))) };
        };
        return { kind, give: side(t.give), get: side(t.get), ...this.opt(t, "turns", () => turns()) };
      }
      case "war":
        return { kind, target: this.player(t.target), turns: turns() };
      case "passage":
        return { kind, turns: turns(), mutual: this.bool(t.mutual) };
    }
    return drop();
  }

  offer(v: unknown): Offer {
    const o = this.obj(v);
    const terms = this.terms(o.terms);
    // (The same checks the engine makes as an offer is answered: lengths within the rules, amounts whole, something
    // to trade.)
    if (termsProblem(this.rules, terms)) drop();
    return {
      id: this.str(o.id),
      from: this.player(o.from),
      to: this.player(o.to),
      terms,
      bond: this.oneOf(o.bond, ["handshake", "binding"] as const),
      ...this.opt(o, "counterTo", (x) => this.str(x)),
      ...this.opt(o, "note", (x) => this.str(x, MAX_NOTE)),
    };
  }

  /** One order, rebuilt from its kind's fields; `fallbacks` and `thens` are how deep this one already sits. */
  order(v: unknown, fallbacks = 0, thens = 0): Order {
    const o = this.obj(v);
    const role = () => this.opt(o, "role", (x) => (x === "steward" ? ("steward" as const) : drop()));
    let body: Record<string, unknown>;
    switch (o.kind) {
      case "recruit":
        body = { kind: o.kind, territory: this.territory(o.territory), count: this.amount(o.count, false) };
        break;
      case "hire":
        body = { kind: o.kind, territory: this.territory(o.territory), specialist: this.oneOf(o.specialist, SPECIALIST_TYPES) };
        break;
      case "hireSpy":
      case "invest":
        body = { kind: o.kind, territory: this.territory(o.territory) };
        break;
      case "spy":
        body = { kind: o.kind, spy: this.str(o.spy), to: o.to === null ? null : this.province(o.to) };
        break;
      case "build":
        body = { kind: o.kind, territory: this.territory(o.territory), building: this.building(o.building) };
        break;
      case "move":
        body = {
          kind: o.kind,
          from: this.territory(o.from),
          to: this.territory(o.to),
          ...this.opt(o, "via", (x) => this.territory(x)),
          ...this.opt(o, "through", (x) => this.list(x, this.rules.diplomacy.passage.maxThrough, (y) => this.territory(y))),
          troops: this.amount(o.troops, true),
          ...this.opt(o, "specialists", (x) => (x === "all" ? x : this.list(x, SPECIALIST_TYPES.length, (y) => this.oneOf(y, SPECIALIST_TYPES)))),
          ...this.opt(o, "withLeader", (x) => this.bool(x)),
          ...this.opt(o, "withGeneral", (x) => this.player(x)),
        };
        break;
      case "retreat":
        body = { kind: o.kind, from: this.territory(o.from) };
        break;
      case "advance":
        body = { kind: o.kind, from: this.territory(o.from), ...this.opt(o, "withLeader", (x) => this.bool(x)), ...this.opt(o, "withGeneral", (x) => this.player(x)) };
        break;
      case "instruct":
        if (!("instruction" in o)) drop();
        body = { kind: o.kind, general: this.player(o.general), ...role(), instruction: this.instruction(o.instruction) };
        break;
      case "budget":
        body = {
          kind: o.kind,
          general: this.player(o.general),
          ...role(),
          ...this.opt(o, "budget", (x) => {
            const b = this.obj(x);
            if (Object.keys(b).length !== 1) drop();
            return "share" in b ? { share: this.num(b.share, 0, 1) } : { gold: this.whole(b.gold) };
          }),
          ...this.opt(o, "takeBack", (x) => this.num(x, 0, MAX_AMOUNT)),
          ...this.opt(o, "handBack", (x) => ({ keep: this.num(this.obj(x).keep, 0, MAX_AMOUNT) })),
        };
        break;
      case "release":
        body = { kind: o.kind, general: this.player(o.general), ...role() };
        break;
      case "worldEvent":
        body = {
          kind: o.kind,
          event: this.oneOf(o.event, WORLD_EVENT_KINDS),
          target: this.territory(o.target),
          ...this.opt(o, "across", (x) => this.territory(x)),
          // (Finite and not negative; the engine rounds it down. The Fallen bot pledges halves.)
          influence: this.num(o.influence, 0, MAX_AMOUNT),
        };
        break;
      case "spoils":
        body = {
          kind: o.kind,
          set: this.oneOf(o.set, ["sword", "tower", "laurel", "mixed"] as const),
          ...this.opt(o, "territory", (x) => this.territory(x)),
          ...this.opt(o, "building", (x) => this.building(x)),
        };
        break;
      case "propose":
        body = { kind: o.kind, offer: this.offer(o.offer) };
        break;
      case "answer":
        body = { kind: o.kind, from: this.player(o.from), offer: this.str(o.offer), accept: this.bool(o.accept) };
        break;
      case "break":
        body = { kind: o.kind, deal: this.str(o.deal), ...this.opt(o, "note", (x) => this.str(x, MAX_NOTE)) };
        break;
      default:
        return drop();
    }
    return {
      id: this.str(o.id),
      ...(body as object),
      ...this.opt(o, "conditions", (x) => this.list(x, MAX_CONDITIONS, (c) => this.condition(c))),
      ...this.opt(o, "fallback", (x) => (fallbacks >= MAX_NESTING ? drop() : this.order(x, fallbacks + 1, thens))),
      ...this.opt(o, "then", (x) => (thens >= MAX_NESTING ? drop() : this.order(x, fallbacks, thens + 1))),
      ...this.opt(o, "timing", (x) => this.oneOf(x, ["first", "last"] as const)),
      ...this.opt(o, "preset", (x) => {
        const p = this.obj(x);
        return { id: this.oneOf<PresetId>(p.id, ["onlyIfStronger", "holdIfThreatened", "retreatIfOutnumbered", "followThrough", "reinforceIfHit"]), ...this.opt(p, "next", (y) => this.territory(y)) };
      }),
      ...this.opt(o, "general", (x) => this.player(x)),
      ...this.opt(o, "steward", (x) => this.player(x)),
    } as Order;
  }
}

/** Guarded: a chain far deeper than any order may be is dropped before it is walked (no stack is spent on it). */
function tooDeep(v: unknown): boolean {
  // Walk fallback and then links iteratively: an order is a tree of at most two links per node.
  const stack: { v: unknown; f: number; t: number }[] = [{ v, f: 0, t: 0 }];
  let seen = 0;
  while (stack.length) {
    const { v: x, f, t } = stack.pop()!;
    if (f > MAX_NESTING || t > MAX_NESTING || ++seen > 4096) return true;
    if (typeof x !== "object" || x === null) continue;
    const o = x as Record<string, unknown>;
    if (o.fallback !== undefined) stack.push({ v: o.fallback, f: f + 1, t });
    if (o.then !== undefined) stack.push({ v: o.then, f, t: t + 1 });
  }
  return false;
}

/**
 * The rebuilt value with its keys in the order the page sent them, so an order that was fine to begin with comes back
 * exactly as it was, to the byte (and so plays, saves and replays exactly as before).
 */
function inOrderOf(src: unknown, out: unknown): unknown {
  if (Array.isArray(out)) return out.map((x, i) => inOrderOf((src as unknown[])[i], x));
  if (typeof out !== "object" || out === null || typeof src !== "object" || src === null) return out;
  const o = out as Record<string, unknown>;
  const keys = [...Object.keys(src).filter((k) => Object.hasOwn(o, k)), ...Object.keys(o).filter((k) => !Object.hasOwn(src, k))];
  return Object.fromEntries(keys.map((k) => [k, inOrderOf((src as Record<string, unknown>)[k], o[k])]));
}

/** One order from a page, rebuilt with only its own fields and every one checked; null if anything about it is wrong. */
export function cleanOrder(order: unknown, ctx: CleanContext): Order | null {
  return cleanWith(new Cleaner(ctx), order);
}

function cleanWith(c: Cleaner, order: unknown): Order | null {
  if (tooDeep(order)) return null;
  try {
    return inOrderOf(order, c.order(order)) as Order;
  } catch (e) {
    if (e instanceof Drop) return null;
    throw e;
  }
}

/**
 * A page's queue: each order cleaned, the ones that fail dropped (in order, the rest kept), at most `MAX_ORDERS` of
 * them. Not a list at all, or longer than the cap: null (the whole message is refused).
 */
export function cleanOrders(list: unknown, ctx: CleanContext): { orders: Order[]; dropped: number } | null {
  if (!Array.isArray(list) || list.length > MAX_ORDERS) return null;
  const c = new Cleaner(ctx);
  const orders: Order[] = [];
  for (const o of list) {
    const x = cleanWith(c, o);
    if (x) orders.push(x);
  }
  return { orders, dropped: list.length - orders.length };
}

/** An offer from a page (a deal between people): rebuilt and checked like a `propose` order's; null if it's wrong. */
export function cleanOffer(offer: unknown, ctx: CleanContext): Offer | null {
  const c = new Cleaner(ctx);
  try {
    return inOrderOf(offer, c.offer(offer)) as Offer;
  } catch (e) {
    if (e instanceof Drop) return null;
    throw e;
  }
}

/** A Leader's command from a page (the Leaders panel's planning request): checked; undefined if it's wrong. */
export function cleanInstruction(v: unknown, ctx: CleanContext): Instruction | null | undefined {
  const c = new Cleaner(ctx);
  try {
    return c.instruction(v);
  } catch (e) {
    if (e instanceof Drop) return undefined;
    throw e;
  }
}
