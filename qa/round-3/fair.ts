/**
 * QA round 3, Part 6: is the game fair, at the table sizes nobody has measured? All-Marshal games with the
 * personalities dealt as in a real lobby, standard fog, everything on.
 *   npx tsx qa/round-3/fair.ts <map>:<players> <games> <seed> [seed...]
 * Prints, per seed and together: wins by seat, by starting spot (with its head start), and by personality (against its
 * fair share: 1 win in `players` for each seat it was dealt), the length of the games, and any that never ended.
 * One process (start several for several cores). JSON lines on qa/round-3/out/fair.jsonl for the next round to compare.
 */
import { appendFileSync } from "node:fs";
import { defaultRules } from "@conquerra/content";
import { LAYOUT_VERSION } from "@conquerra/content/bigTables";
import { maps } from "@conquerra/content/maps";
import { dealPersonalities, makeMarshalBot } from "@conquerra/bots";
import { createGame, layoutFor, type GameSettings } from "@conquerra/engine";
import { runGame } from "@conquerra/simcore";

const [table, gamesArg, ...seeds] = process.argv.slice(2);
const [id, n] = [table!.split(":")[0]!, Number(table!.split(":")[1])];
const games = Number(gamesArg);
const map = maps[id]!;
if (!map) throw new Error(`no map ${id}`);
const ctx = { map, rules: defaultRules };
const settings: Partial<GameSettings> = { luck: defaultRules.combat.luck, mode: "classic", fog: true, fallen: true, spoils: true, fate: true, diplomacy: true, spies: true };
const layout = layoutFor(map, n, LAYOUT_VERSION)!;
const name = new Map(map.territories.map((t) => [t.id, t.name]));

interface Tally { seat: number[]; spot: Record<string, number>; pers: Record<string, { won: number; seats: number }>; turns: number[]; ends: Record<string, number>; draws: number }
const fresh = (): Tally => ({ seat: Array(n).fill(0), spot: Object.fromEntries(layout.slots.map((s) => [s, 0])), pers: {}, turns: [], ends: {}, draws: 0 });
const pc = (k: number, of: number) => ((100 * k) / Math.max(1, of)).toFixed(1);

function show(title: string, t: Tally, count: number) {
  const ts = [...t.turns].sort((a, b) => a - b);
  console.log(`${table} ${title}: ${count} games, fair ${(100 / n).toFixed(1)}%, +-${(196 * Math.sqrt(((1 / n) * (1 - 1 / n)) / count)).toFixed(1)} (95%)`);
  console.log(`  seat   ${t.seat.map((w) => pc(w, count)).join(" / ")}`);
  console.log(`  spot   ${Object.entries(t.spot).sort((a, b) => b[1] - a[1]).map(([s, w]) => `${name.get(s)}${layout.bonus?.[s] ? ` (+${layout.bonus[s]})` : ""} ${pc(w, count)}`).join(", ")}`);
  console.log(`  bots   ${Object.entries(t.pers).map(([p, x]) => [p, (x.won * n) / Math.max(1, x.seats), x.seats] as const).sort((a, b) => b[1] - a[1]).map(([p, r, s]) => `${p} ${r.toFixed(2)}x (${s})`).join(", ")}`);
  console.log(`  turns  avg ${(ts.reduce((a, b) => a + b, 0) / count).toFixed(1)}, median ${ts[ts.length >> 1]}, ${ts[0]} to ${ts.at(-1)}; ends ${JSON.stringify(t.ends)}; draws ${t.draws}`);
}

const all = fresh();
for (const tag of seeds) {
  const t = fresh();
  const t0 = Date.now();
  for (let i = 0; i < games; i++) {
    const seed = `${tag}-${table}-${i}`;
    const seats = Array.from({ length: n }, (_, k) => `s${k}`);
    const dealt = dealPersonalities(seed, seats);
    const g = runGame(ctx, seed, n, settings, false, seats.map((s) => makeMarshalBot(dealt[s]!)));
    const start = createGame(ctx, { gameId: `sim-${seed}`, seed, players: seats.map((_, k) => ({ id: `p${k + 1}`, name: `Bot ${k + 1}` })), settings, startBonus: true, layouts: LAYOUT_VERSION });
    for (const x of [t, all]) {
      x.turns.push(g.turns);
      x.ends[String(g.endReason)] = (x.ends[String(g.endReason)] ?? 0) + 1;
      seats.forEach((s, k) => {
        const p = (x.pers[dealt[s]!] ??= { won: 0, seats: 0 });
        p.seats++;
        if (g.winnerSeat === k) p.won++;
      });
      if (g.winnerSeat === null) x.draws++;
      else {
        x.seat[g.winnerSeat]!++;
        const cap = start.players[g.winnerSeat]!.capital;
        if (!(cap in x.spot)) throw new Error(`winner's capital ${cap} isn't in the layout`);
        x.spot[cap]!++;
      }
    }
  }
  show(`seed ${tag} (${Math.round((Date.now() - t0) / 1000)} s)`, t, games);
  appendFileSync(new URL("./out/fair.jsonl", import.meta.url), JSON.stringify({ table, seed: tag, games, seat: t.seat, spot: t.spot, pers: t.pers, avgTurns: t.turns.reduce((a, b) => a + b, 0) / games, maxTurns: Math.max(...t.turns), ends: t.ends, draws: t.draws }) + "\n");
}
if (seeds.length > 1) show("both", all, games * seeds.length);
