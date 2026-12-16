/**
 * QA session 1a (QA1-01, QA1-06, QA1-23, QA1-24): the order cleaner every page's orders come through. Each kind's real
 * shape passes unchanged; a missing field, a wrong type, a name from JavaScript's own (`__proto__`), a number that
 * isn't finite or whole, or nesting past 5 drops the order whole.
 */
import { describe, expect, it } from "vitest";
import { defaultRules } from "@conquerra/content";
import { cleanOffer, cleanOrder, cleanOrders, offerReadable, termsReadable, termsProblem, type CleanContext, type Order } from "../src";
import { lineMap } from "./helpers";

const ctx: CleanContext = { map: lineMap, rules: defaultRules, players: ["p1", "p2"] };

/** One order of every kind, with every field it can carry (the ones in [brackets] below are optional). */
const SAMPLES: Record<string, { order: Order; optional: string[] }> = {
  recruit: { order: { id: "r", kind: "recruit", territory: "a", count: 3 }, optional: [] },
  recruitAll: { order: { id: "r", kind: "recruit", territory: "a", count: "all" }, optional: [] },
  recruitShare: { order: { id: "r", kind: "recruit", territory: "a", count: { share: 0.5 } }, optional: [] },
  hire: { order: { id: "h", kind: "hire", territory: "a", specialist: "cavalry" }, optional: [] },
  hireSpy: { order: { id: "h", kind: "hireSpy", territory: "a" }, optional: [] },
  spy: { order: { id: "s", kind: "spy", spy: "spy1", to: "east" }, optional: [] },
  spyHome: { order: { id: "s", kind: "spy", spy: "spy1", to: null }, optional: [] },
  build: { order: { id: "b", kind: "build", territory: "a", building: "fort" }, optional: [] },
  invest: { order: { id: "i", kind: "invest", territory: "a" }, optional: [] },
  move: {
    order: {
      id: "m",
      kind: "move",
      from: "a",
      to: "c",
      via: "b",
      through: ["b"],
      troops: { share: 0.75 },
      specialists: ["cavalry"],
      withLeader: true,
      withGeneral: "p2",
      conditions: [{ kind: "odds", atLeast: "likely" }, { kind: "not", condition: { kind: "outnumbered", territory: "a" } }, { kind: "ownerIs", territory: "b", player: null }],
      fallback: { id: "m:f", kind: "retreat", from: "a" },
      then: { id: "m:t", kind: "advance", from: "c", withLeader: true },
      timing: "first",
      preset: { id: "followThrough", next: "d" },
      general: "p1",
    },
    optional: ["via", "through", "specialists", "withLeader", "withGeneral", "conditions", "fallback", "then", "timing", "preset", "general"],
  },
  moveEnough: { order: { id: "m", kind: "move", from: "a", to: "b", troops: "enough", steward: "p1" }, optional: ["steward"] },
  retreat: { order: { id: "t", kind: "retreat", from: "a" }, optional: [] },
  advance: { order: { id: "v", kind: "advance", from: "a", withLeader: false, withGeneral: "p2" }, optional: ["withLeader", "withGeneral"] },
  instruct: { order: { id: "n", kind: "instruct", general: "p1", role: "steward", instruction: { kind: "buildUp", province: "west" } }, optional: ["role"] },
  instructNone: { order: { id: "n", kind: "instruct", general: "p1", instruction: null }, optional: [] },
  instructFront: { order: { id: "n", kind: "instruct", general: "p1", instruction: { kind: "front", provinces: ["west", "mid"] } }, optional: [] },
  instructDefend: { order: { id: "n", kind: "instruct", general: "p1", instruction: { kind: "defend", territory: "c" } }, optional: [] },
  budget: { order: { id: "g", kind: "budget", general: "p1", role: "steward", budget: { share: 0.2 }, takeBack: 10, handBack: { keep: 12 } }, optional: ["role", "budget", "takeBack", "handBack"] },
  budgetGold: { order: { id: "g", kind: "budget", general: "p1", budget: { gold: 7 } }, optional: ["budget"] },
  release: { order: { id: "l", kind: "release", general: "p2", role: "steward" }, optional: ["role"] },
  worldEvent: { order: { id: "w", kind: "worldEvent", event: "storm", target: "b", across: "c", influence: 4 }, optional: ["across"] },
  spoils: { order: { id: "o", kind: "spoils", set: "mixed", territory: "b", building: "market" }, optional: ["territory", "building"] },
  propose: {
    order: { id: "p", kind: "propose", offer: { id: "o1", from: "p1", to: "p2", terms: { kind: "trade", give: { gold: 5, land: ["b"] }, get: { perTurn: 2 }, turns: 3 }, bond: "binding", counterTo: "x", note: "Fair's fair." } },
    optional: [],
  },
  proposeTruce: { order: { id: "p", kind: "propose", offer: { id: "o2", from: "p1", to: "p2", terms: { kind: "truce", scope: { kind: "borders", borders: [["b", "c"]] }, turns: 3, until: "p2" }, bond: "handshake" } }, optional: [] },
  proposeWar: { order: { id: "p", kind: "propose", offer: { id: "o3", from: "p1", to: "p2", terms: { kind: "passage", turns: 3, mutual: true }, bond: "handshake" } }, optional: [] },
  answer: { order: { id: "a", kind: "answer", from: "p2", offer: "o1", accept: true }, optional: [] },
  break: { order: { id: "k", kind: "break", deal: "d1", note: "Needs must." }, optional: ["note"] },
};

describe("cleanOrder: every kind's real shape passes as it is", () => {
  for (const [name, { order }] of Object.entries(SAMPLES))
    it(name, () => {
      expect(cleanOrder(order, ctx)).toEqual(order);
    });
});

describe("cleanOrder: each field missing, one at a time", () => {
  for (const [name, { order, optional }] of Object.entries(SAMPLES))
    it(`${name}: a missing field drops the order (an optional one doesn't)`, () => {
      for (const key of Object.keys(order)) {
        const { [key]: _gone, ...rest } = order as unknown as Record<string, unknown>;
        const out = cleanOrder(rest, ctx);
        if (optional.includes(key)) expect(out, `${name} without ${key}`).toEqual(rest);
        else expect(out, `${name} without ${key}`).toBeNull();
      }
    });
  it("an offer missing any part of its terms is dropped (QA1-24)", () => {
    const offer = (SAMPLES.proposeTruce!.order as Extract<Order, { kind: "propose" }>).offer;
    for (const key of Object.keys(offer)) {
      const { [key]: _gone, ...rest } = offer as unknown as Record<string, unknown>;
      expect(cleanOrder({ id: "p", kind: "propose", offer: rest }, ctx), key).toBeNull();
    }
    for (const terms of [{ kind: "truce", turns: 3 }, { kind: "truce", scope: {}, turns: 3 }, { kind: "trade", give: { gold: 5 } }, { kind: "trade", get: { gold: 5 } }, { kind: "war", turns: 3 }, { kind: "passage", turns: 3 }])
      expect(cleanOrder({ id: "p", kind: "propose", offer: { ...offer, terms } }, ctx), JSON.stringify(terms)).toBeNull();
  });
});

describe("cleanOrder: hostile values", () => {
  const HOSTILE = ["__proto__", "constructor", "toString", "hasOwnProperty", "maxPerArmy", "", "zz"];
  it("names from JavaScript's own (or the rules' own keys) are never a territory, building, specialist or event", () => {
    for (const x of HOSTILE) {
      expect(cleanOrder({ id: "b", kind: "build", territory: "a", building: x }, ctx), `building ${x}`).toBeNull();
      expect(cleanOrder({ id: "b", kind: "build", territory: x, building: "fort" }, ctx), `territory ${x}`).toBeNull();
      expect(cleanOrder({ id: "h", kind: "hire", territory: "a", specialist: x }, ctx), `specialist ${x}`).toBeNull();
      expect(cleanOrder({ id: "w", kind: "worldEvent", event: x, target: "b", influence: 3 }, ctx), `event ${x}`).toBeNull();
      expect(cleanOrder({ id: "s", kind: "spy", spy: "s1", to: x }, ctx), `province ${x}`).toBeNull();
      expect(cleanOrder({ id: "o", kind: "spoils", set: x }, ctx), `set ${x}`).toBeNull();
    }
  });
  it("numbers that aren't finite, whole or in range (QA1-01's handBack, influence and budgets)", () => {
    for (const n of [NaN, Infinity, -Infinity, -1, "5", "lots", null, {}, [], true, 1e12, 1.5]) {
      expect(cleanOrder({ id: "r", kind: "recruit", territory: "a", count: n }, ctx), `count ${String(n)}`).toBeNull();
      expect(cleanOrder({ id: "m", kind: "move", from: "a", to: "b", troops: n }, ctx), `troops ${String(n)}`).toBeNull();
      // (Influence and gold kept back or taken back need only be finite and not negative: the engine rounds them down.)
      if (n === 1.5) continue;
      expect(cleanOrder({ id: "w", kind: "worldEvent", event: "plague", target: "b", influence: n }, ctx), `influence ${String(n)}`).toBeNull();
      expect(cleanOrder({ id: "g", kind: "budget", general: "p1", handBack: { keep: n } }, ctx), `keep ${String(n)}`).toBeNull();
      expect(cleanOrder({ id: "g", kind: "budget", general: "p1", takeBack: n }, ctx), `takeBack ${String(n)}`).toBeNull();
    }
    for (const share of [0.3, 1, 0, -0.5, "0.5", NaN]) expect(cleanOrder({ id: "m", kind: "move", from: "a", to: "b", troops: { share } }, ctx), `share ${String(share)}`).toBeNull();
    expect(cleanOrder({ id: "g", kind: "budget", general: "p1", budget: { share: 1.5 } }, ctx)).toBeNull();
    expect(cleanOrder({ id: "g", kind: "budget", general: "p1", budget: { share: 0.5, gold: 3 } }, ctx)).toBeNull();
  });
  it("a player who isn't at the table, a passage longer than the rules allow, an unknown kind or timing", () => {
    expect(cleanOrder({ id: "g", kind: "release", general: "p9" }, ctx)).toBeNull();
    expect(cleanOrder({ id: "m", kind: "move", from: "a", to: "e", through: ["b", "c", "d", "c"], troops: "all" }, ctx)).toBeNull();
    expect(cleanOrder({ id: "x", kind: "nonsense" }, ctx)).toBeNull();
    expect(cleanOrder({ id: "m", kind: "move", from: "a", to: "b", troops: "all", timing: "never" }, ctx)).toBeNull();
    expect(cleanOrder({ id: 5, kind: "invest", territory: "a" }, ctx)).toBeNull();
    for (const junk of [null, undefined, 5, "move", [], [{ id: "a", kind: "invest", territory: "a" }]]) expect(cleanOrder(junk, ctx)).toBeNull();
  });
  it("fields an order doesn't have are left out, and a known field of the wrong type drops it", () => {
    expect(cleanOrder({ id: "i", kind: "invest", territory: "a", gold: 1e9, __proto__: { owner: "p1" }, x: 1 } as unknown, ctx)).toEqual({ id: "i", kind: "invest", territory: "a" });
    expect(cleanOrder({ id: "m", kind: "move", from: "a", to: "b", troops: 1, withLeader: "yes" }, ctx)).toBeNull();
    expect(cleanOrder({ id: "m", kind: "move", from: "a", to: "b", troops: 1, conditions: "all" }, ctx)).toBeNull();
  });
  it("the shape checks the engine makes on offers never throw, whatever they're given", () => {
    for (const junk of [undefined, null, 5, "x", [], {}, { kind: "truce" }, { kind: "truce", scope: 5 }, { kind: "trade", give: null, get: [] }, { kind: "trade", give: { land: "abc" }, get: {} }, { kind: "truce", scope: { kind: "borders", borders: [["a"]] }, turns: 2 }]) {
      expect(termsReadable(junk)).toBe(false);
      expect(offerReadable({ id: "o", from: "p1", to: "p2", bond: "handshake", terms: junk })).toBe(false);
      expect(termsProblem(defaultRules, junk as never)).toBe("invalid");
    }
    expect(cleanOffer({ id: "o", from: "p1", to: "p2", bond: "handshake", terms: { kind: "war", target: "p2", turns: 99 } }, ctx)).toBeNull();
  });
});

describe("cleanOrder: nesting (QA1-06)", () => {
  const chain = (link: "fallback" | "then", depth: number): Order => {
    let o: Order = { id: "leaf", kind: "recruit", territory: "a", count: 1 };
    for (let i = 0; i < depth; i++) o = { id: `d${i}`, kind: "move", from: "a", to: "b", troops: "all", [link]: o } as Order;
    return o;
  };
  for (const link of ["fallback", "then"] as const) {
    it(`${link}: 5 deep is kept, 6 deep is dropped`, () => {
      expect(cleanOrder(chain(link, 5), ctx)).toEqual(chain(link, 5));
      expect(cleanOrder(chain(link, 6), ctx)).toBeNull();
    });
    it(`${link}: 100,000 deep is dropped at once, without walking it`, () => {
      const t0 = performance.now();
      expect(cleanOrder(chain(link, 100_000), ctx)).toBeNull();
      expect(performance.now() - t0).toBeLessThan(1000);
    });
  }
  it("the deepest the page writes (a preset's fallback and follow-up, each with their own) is kept", () => {
    const o: Order = { id: "m", kind: "move", from: "a", to: "b", troops: "all", preset: { id: "retreatIfOutnumbered" }, fallback: { id: "f", kind: "move", from: "a", to: "c", troops: 1, fallback: { id: "g", kind: "retreat", from: "a" } }, then: { id: "t", kind: "move", from: "b", to: "c", troops: "all", then: { id: "u", kind: "advance", from: "c" } } };
    expect(cleanOrder(o, ctx)).toEqual(o);
  });
  it("'not' nested more than 3 deep is dropped", () => {
    let c: unknown = { kind: "leaderAlive" };
    for (let i = 0; i < 4; i++) c = { kind: "not", condition: c };
    expect(cleanOrder({ id: "i", kind: "invest", territory: "a", conditions: [c] }, ctx)).toBeNull();
  });
});

describe("cleanOrders", () => {
  it("drops only the orders that fail, keeps the rest in order, and refuses more than 400 or a non-list", () => {
    const good: Order = { id: "i", kind: "invest", territory: "a" };
    const out = cleanOrders([good, { id: "a", kind: "propose" }, { ...good, id: "j" }, null], ctx);
    expect(out).toEqual({ orders: [good, { ...good, id: "j" }], dropped: 2 });
    expect(cleanOrders(Array.from({ length: 400 }, () => good), ctx)?.orders.length).toBe(400);
    expect(cleanOrders(Array.from({ length: 401 }, () => good), ctx)).toBeNull();
    expect(cleanOrders("all", ctx)).toBeNull();
    expect(cleanOrders({ length: 1, 0: good }, ctx)).toBeNull();
  });
});
