import { describe, expect, it } from "vitest";
import { defaultRules } from "@conquerra/content";
import { LAYOUT_VERSION, layoutVersions } from "@conquerra/content/bigTables";
import { maps } from "@conquerra/content/maps";
import { createGame, layoutFor, stateFingerprint } from "@conquerra/engine";

/**
 * The loop's P4 (Nate, Dec 30): layout version 4. Three strong spots lose their head start (Brightfield on Rootholm 12 and
 * 20, Rookton on Krakenmere 13). Nothing else changes, and a game already running keeps its deal.
 */
const TABLES = [["rootholm", 12, "t190", "Brightfield"], ["rootholm", 20, "t190", "Brightfield"], ["krakenmere", 13, "t194", "Rookton"]] as const;
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, ...(i ? { bot: true } : {}) }));
const deal = (map: string, n: number, layouts: number) => createGame({ map: maps[map]!, rules: defaultRules }, { gameId: "p4", seed: `p4-${map}-${n}`, players: players(n), startBonus: true, seatRule: "botsFirst", layouts });

describe("layout version 4: three strong spots start like any other (P4)", () => {
  it("is the newest version, and lists only the three tables", () => {
    expect(LAYOUT_VERSION).toBe(4);
    expect(Object.entries(layoutVersions["4"]!).flatMap(([m, e]) => e.layouts.map((l) => `${m} ${l.players}`)).sort()).toEqual(["krakenmere 13", "rootholm 12", "rootholm 20"]);
  });

  it.each(TABLES)("%s %i: %s (%s) has no extra troops, market or culture; every other spot is as it was, and it's still a strong spot", (map, n, spot, name) => {
    expect(maps[map]!.territories.find((t) => t.id === spot)!.name).toBe(name);
    const was = layoutFor(maps[map]!, n, 3)!, now = layoutFor(maps[map]!, n, 4)!;
    expect(was.bonus![spot]).toBeGreaterThan(0);
    const put = (o: Record<string, unknown> | undefined, from: Record<string, unknown> | undefined) => ({ ...o, ...(from?.[spot] !== undefined ? { [spot]: from[spot] } : {}) });
    expect({ ...now, bonus: put(now.bonus, was.bonus), buildings: put(now.buildings, was.buildings), culture: put(now.culture, was.culture) }).toEqual(was);
    for (const o of [now.bonus, now.buildings, now.culture]) expect(o).not.toHaveProperty(spot);
    expect(now.strong).toContain(spot);

    const s = deal(map, n, 4);
    const at = s.players.find((p) => p.capital === spot)!;
    expect(s.territories[spot]).toMatchObject({ troops: defaultRules.setup.startTroops, building: null, culture: 0 });
    expect(at.startBonus).toBeUndefined();
    // The same seats as version 3, and it still goes to a bot.
    expect(s.players.map((p) => p.capital)).toEqual(deal(map, n, 3).players.map((p) => p.capital));
    expect(at.id).not.toBe("p1");
  });

  it("every other table is dealt exactly as version 3 deals it", () => {
    for (const [map, n] of [["rootholm", 8], ["rootholm", 10], ["rootholm", 16], ["krakenmere", 12], ["krakenmere", 14], ["embervale", 4]] as const)
      expect(stateFingerprint(deal(map, n, 4))).toBe(stateFingerprint(deal(map, n, 3)));
  });
});
