/**
 * The loop's P4: the three tables before (layout version 3) and after (version 4), all-Marshal games on the same fresh
 * seeds, wins by starting spot.
 *   npx tsx apps/sim/scripts/p4-sims.ts <map>:<players> <games> <3|4> [seed]
 */
import { defaultRules } from "@conquerra/content";
import { maps } from "@conquerra/content/maps";
import { dealPersonalities, makeMarshalBot } from "@conquerra/bots";
import { createGame, type GameSettings } from "@conquerra/engine";
import { runGame } from "@conquerra/simcore";

const [table, games, version, tag = "p4"] = process.argv.slice(2);
const [id, n] = [table!.split(":")[0]!, Number(table!.split(":")[1])];
const base = maps[id]!;
const map = { ...base, layoutVersions: (base.layoutVersions ?? []).filter((v) => v.version <= Number(version)) };
const ctx = { map, rules: defaultRules };
const settings: Partial<GameSettings> = { luck: defaultRules.combat.luck, mode: "classic", fog: true, fallen: true, spoils: true, fate: true, diplomacy: true, spies: true };
const wins = new Map<string, number>();
let turns = 0, draws = 0;
for (let i = 0; i < Number(games); i++) {
  const seed = `${tag}-${table}-${i}`;
  const seats = Array.from({ length: n }, (_, k) => `s${k}`);
  const dealt = dealPersonalities(seed, seats);
  const g = runGame(ctx, seed, n, settings, false, seats.map((s) => makeMarshalBot(dealt[s]!)));
  const start = createGame(ctx, { gameId: `sim-${seed}`, seed, players: seats.map((_, k) => ({ id: `p${k + 1}`, name: `Bot ${k + 1}` })), settings, startBonus: true, layouts: 4 });
  turns += g.turns;
  for (const p of start.players) if (!wins.has(p.capital)) wins.set(p.capital, 0);
  if (g.winnerSeat === null) draws++;
  else wins.set(start.players[g.winnerSeat]!.capital, wins.get(start.players[g.winnerSeat]!.capital)! + 1);
  if (i % 10 === 9) process.stderr.write(`${table} v${version}: ${i + 1}\n`);
}
const name = new Map(map.territories.map((t) => [t.id, t.name]));
const rows = [...wins].sort((a, b) => b[1] - a[1]);
const share = rows.map(([, w]) => w / Number(games));
console.log(`${table} version ${version}, ${games} games, ${(turns / Number(games)).toFixed(1)} turns, ${draws} draws; fair ${(100 / n).toFixed(1)}%; unevenness (sum of squared gaps from fair) ${share.reduce((a, s) => a + (s - 1 / n) ** 2, 0).toFixed(4)}`);
console.log(`  ${rows.map(([t, w]) => `${name.get(t)} ${((100 * w) / Number(games)).toFixed(0)}`).join(", ")}`);
