/**
 * The loop's P4 (Nate, Dec 30): the head start comes off the three strong spots he was shown (Brightfield on Rootholm 12 and
 * 20, Rookton on Krakenmere 13), as layout version 4 beside version 3: their troops, market and culture go, and
 * nothing else of those three layouts changes. A running game keeps the version it was dealt from.
 *   npx tsx apps/sim/scripts/p4-strong-plain.ts        (writes packages/content/data/maps/layout-versions.json)
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { BigTable } from "@conquerra/content/bigTables";

const FILE = new URL("../../../packages/content/data/maps/layout-versions.json", import.meta.url);
const versions = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Record<string, BigTable>>;
export const PLAIN = [["krakenmere", 13, "t194"], ["rootholm", 12, "t190"], ["rootholm", 20, "t190"]] as const;

const without = <T>(o: Record<string, T> | undefined, k: string) => o && Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
const v4: Record<string, BigTable> = {};
for (const [map, players, spot] of PLAIN) {
  const from = versions["3"]![map]!;
  const l = from.layouts.find((x) => x.players === players)!;
  const entry = (v4[map] ??= { maxPlayers: from.maxPlayers, layouts: [] });
  entry.layouts.push({ ...l, bonus: without(l.bonus, spot)!, ...(l.buildings ? { buildings: without(l.buildings, spot)! } : {}), ...(l.culture ? { culture: without(l.culture, spot)! } : {}) });
}
writeFileSync(FILE, `${JSON.stringify({ ...versions, "4": v4 }, null, 1)}\n`);
console.log(Object.entries(v4).map(([m, e]) => `${m}: ${e.layouts.map((l) => l.players).join(", ")}`).join("; "));
