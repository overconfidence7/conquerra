/**
 * QA round 2: every number in the player-facing rules reference (docs/rules-reference.md) checked against the game.
 *
 * Each claim is { doc line, the doc's words, what the doc says, what the game says, where the game says it, ok }.
 * - The doc line is found by searching the doc for the quoted words (a quote that's no longer in the doc is reported).
 * - Balance values come from packages/content/data/*.json. Values that live only in TypeScript (engine formulas, the
 *   online server's limits, the page's timers and sounds) are read out of the source text by name (`konst`, `prop`),
 *   so the script needs no installed packages and follows the code if it changes. A formula is re-done here only where
 *   the doc gives a worked example, with the engine's file:line named.
 *
 * Run from the repo root:  npx tsx qa/round-2/docs-vs-code.ts > qa/round-2/out/docs-vs-code.txt
 * Nothing here changes game code or docs.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import rules from "../../packages/content/data/rules.json" with { type: "json" };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f: string) => readFileSync(resolve(ROOT, f), "utf8");
const json = <T = any>(f: string): T => JSON.parse(read(f)) as T;
const DOC_FILE = "docs/rules-reference.md";
const DOC = read(DOC_FILE).split("\n");

// ---------- Reading the truth ----------

interface Src {
  value: any;
  where: string;
}

/** A value at a dotted path in a JSON file, with the line it sits on (found by walking the keys down the text). */
function jsonAt(file: string, path: string): Src {
  const data = json(file);
  let v: any = data;
  for (const k of path.split(".")) {
    if (v == null || !(k in v)) throw new Error(`${file}: no ${path}`);
    v = v[k];
  }
  const lines = read(file).split("\n");
  let at = 0;
  for (const k of path.split(".")) {
    if (/^\d+$/.test(k)) continue;
    const i = lines.findIndex((l, n) => n >= at && l.includes(`"${k}"`));
    if (i >= 0) at = i;
  }
  return { value: v, where: `${file}:${at + 1}` };
}
const R = (path: string) => jsonAt("packages/content/data/rules.json", path);
const P = (path: string) => jsonAt("packages/content/data/personalities.json", path);
const LN = (key: string) => jsonAt("packages/content/data/lines.json", `limits.${key}`);

/** `const NAME ... = <expr>;` in a source file, evaluated (numbers, arrays, arithmetic, numeric separators). */
function konst(file: string, name: string): Src {
  const lines = read(file).split("\n");
  const re = new RegExp(`\\bconst ${name}\\b[^=]*=\\s*(.+?);\\s*(//.*)?$`);
  for (const [i, l] of lines.entries()) {
    const m = re.exec(l);
    if (m) return { value: Function(`"use strict"; return (${m[1]!.replace(/\s+as const\s*$/, "")});`)(), where: `${file}:${i + 1}` };
  }
  throw new Error(`${file}: no const ${name}`);
}

/** `key: <number>` inside the object literal `const OBJ = { ... }` (on its line or the lines after). */
function prop(file: string, obj: string, key: string): Src {
  const lines = read(file).split("\n");
  const start = lines.findIndex((l) => new RegExp(`\\bconst ${obj}\\b`).test(l));
  if (start < 0) throw new Error(`${file}: no const ${obj}`);
  const re = new RegExp(`\\b${key}:\\s*([-\\d._*\\s]+?)\\s*[,}\\n]`);
  for (let i = start; i < Math.min(lines.length, start + 60); i++) {
    const m = re.exec(lines[i]! + "\n");
    if (m) return { value: Function(`"use strict"; return (${m[1]});`)(), where: `${file}:${i + 1}` };
  }
  throw new Error(`${file}: no ${obj}.${key}`);
}

/** Whether a source file holds this exact code, and where (the value is the code itself, or "absent"). */
function code(file: string, needle: string): Src {
  const lines = read(file).split("\n");
  const i = lines.findIndex((l) => l.includes(needle));
  return { value: i >= 0 ? needle : "absent", where: `${file}:${i >= 0 ? i + 1 : "?"}` };
}

const both = (...xs: Src[]): Src => ({ value: xs.map((x) => x.value), where: xs.map((x) => x.where).join(", ") });
const calc = (value: any, where: string): Src => ({ value, where });

// ---------- Maps ----------

const MAPS_DIR = "packages/content/data/maps";
const catalog = json<{ id: string }[]>(`${MAPS_DIR}/catalog.json`);
const mapFile = (id: string) => `${MAPS_DIR}/${id}.json`;
function mapFacts(id: string) {
  const m = json(mapFile(id));
  const count = (t: string) => m.borders.filter((b: any) => b.type === t).length;
  return { t: m.territories.length, p: m.provinces.length, min: m.recommendedPlayers.min, max: m.recommendedPlayers.max, passes: count("pass"), sea: count("sea"), m };
}
const bigTables = json<Record<string, { maxPlayers: number; layouts: any[] }>>(`${MAPS_DIR}/big-tables.json`);
const layoutVersions = json<Record<string, Record<string, { maxPlayers: number; layouts: any[] }>>>(`${MAPS_DIR}/layout-versions.json`);
/** As packages/content/src/bigTables.ts:41 joins them: the most seats of the map, its big tables and every layout version. */
function seatsOf(id: string): number {
  const own = json(mapFile(id)).maxPlayers as number;
  const later = Object.values(layoutVersions).flatMap((v) => (v[id] ? [v[id]!.maxPlayers] : []));
  return Math.max(own, bigTables[id]?.maxPlayers ?? 0, ...later);
}
const provinceBonuses = catalog.flatMap((c) => json(mapFile(c.id)).provinces.map((p: any) => p.bonus as number));
const ownStartBonuses = new Set<number>();
for (const c of catalog) for (const l of json(mapFile(c.id)).capitalLayouts ?? []) for (const b of Object.values(l.bonus ?? {})) ownStartBonuses.add(b as number);
const allStartBonuses = new Set(ownStartBonuses);
for (const t of Object.values(bigTables)) for (const l of t.layouts) for (const b of Object.values(l.bonus ?? {})) allStartBonuses.add(b as number);
for (const v of Object.values(layoutVersions)) for (const t of Object.values(v)) for (const l of t.layouts) for (const b of Object.values(l.bonus ?? {})) allStartBonuses.add(b as number);
const sorted = (s: Iterable<number>) => [...s].sort((a, b) => a - b);

// ---------- Random maps (packages/mapgen/src/randomId.ts) ----------

const RID = "packages/mapgen/src/randomId.ts";
const randomMaps = json("packages/content/data/random-maps.json");
const current = randomMaps.versions[String(randomMaps.current)];
function randomPlayersFor(size: number, shape: string) {
  // RANDOM_PLAYERS (randomId.ts:30-38) read from the source, then randomPlayers()'s caps (randomId.ts:69-74).
  const big = konst(RID, "RANDOM_BIG_SEATS").value as number, most = konst(RID, "RANDOM_MAX_SEATS").value as number;
  const line = read(RID).split("\n").find((l) => new RegExp(`^\\s*${size}: players\\(`).test(l))!;
  const args = Function("RANDOM_BIG_SEATS", `return [${/players\(([^)]*)\)/.exec(line)![1]}]`)(big) as number[];
  const p = { min: args[3] ?? 2, max: args[0]!, rmin: args[1]!, rmax: args[2]! };
  if (size === 40 && shape === "archipelago") return { min: 2, max: 5, rmin: 3, rmax: 5 };
  const seatsNow = konst(RID, "RANDOM_SEATS_NOW").value[size] ?? most;
  return { ...p, max: Math.min(p.max, seatsNow, shape === "archipelago" ? most : p.max) };
}

// ---------- Combat (packages/engine/src/combat.ts:93-121), for the wall example ----------

function wallDefense(size: number): number {
  // combat.ts:68-75
  const w = rules.walls;
  if (!w.on || size <= 1) return 1;
  const bonus = w.stackPerTerritory * (size - 1);
  return 1 + Math.max(0, w.stackMax === null ? bonus : Math.min(w.stackMax as number, bonus));
}
/** The fewest attackers (plains, a normal border, no Leader) for whom a capture is "likely" (captureLikely, combat.ts:117). */
function fewestLikely(defenders: number, defenseMult: number): number {
  for (let a = 1; a < 10_000; a++) {
    const eDef = a * rules.troops.attack * rules.borders.normal.attackMult * rules.combat.attackKillRate;
    const eAtk = defenders * rules.troops.defense * defenseMult * rules.combat.defenseKillRate;
    if (eDef >= defenders && eAtk < a) return a;
  }
  return NaN;
}

// ---------- Spies (packages/engine/src/spies.ts:197-198) ----------

const spyOutcome = (defenders: number, spies: number) => {
  const max = rules.spies.maxPerProvince;
  const left = Math.min(3, Math.max(0, Math.min(max, defenders) - (Math.min(max, spies) - 1)));
  return ["in", "blocked", "killed", "fooled"][left]!;
};

// ---------- Claims ----------

interface Claim {
  quote: string;
  claim: string;
  expected: unknown;
  actual: Src;
  approx?: number;
  note?: string;
}
const claims: Claim[] = [];
const c = (quote: string, claim: string, expected: unknown, actual: Src, extra: Partial<Claim> = {}) => claims.push({ quote, claim, expected, actual, ...extra });

const spec = (k: string) => both(R(`specialists.${k}.cost`), R(`specialists.${k}.upkeep`), R(`specialists.${k}.cultureRequired`));
const fe = (id: string) => rules.fate.events.find((e) => e.id === id)! as any;
const feSrc = (id: string, key: string) => calc(fe(id)[key], `packages/content/data/rules.json (fate.events "${id}".${key})`);
const ms = (id: string) => rules.fate.missions.find((m) => m.id === id)! as any;
const msSrc = (id: string, v: unknown) => calc(v, `packages/content/data/rules.json (fate.missions "${id}")`);
const TIMER = "apps/web/src/logic/timer.ts";
const LG = "apps/web/src/host/localGame.ts";
const CHAT = "apps/web/src/host/chatRoom.ts";
const SAFE = "apps/web/src/host/safetyText.ts";

// §1 The goal
c("(20 unless the host picks another)", "Conquest turn limit default", 20, R("game.conquestTurnLimitDefault"));
c("Score = territories + 3 per full province + 1 per 10 gold", "score formula", "owned + provinces * 3 + Math.floor(gold / 10)", code("packages/engine/src/economy.ts", "owned + provinces * 3 + Math.floor(gold / 10)"));
c("**Conquest for 8 or more players**", "Conquest suggested from", 8, R("game.conquestSuggestedFromPlayers"));
c("Classic games also stop at turn 60", "hard turn cap", 60, R("game.maxTurnsHard"));

// §2 Setting up
c("**12 troops** there", "start troops", 12, R("setup.startTroops"));
c("**20 gold**, and their **Leader**", "start gold", 20, R("economy.startGold"));
c("(2, 4 or 6, never more than 6)", "head-start sizes on the maps' own layouts (2 to 10 players)", [2, 4, 6], calc(sorted(ownStartBonuses), `${MAPS_DIR}/*.json capitalLayouts[].bonus`));
c("(2, 4 or 6, never more than 6)", "head-start sizes incl. big tables and layout versions (11 to 20 players, sessions 34/34b)", [2, 4, 6], calc(sorted(allStartBonuses), `${MAPS_DIR}/big-tables.json, layout-versions.json layouts[].bonus`), {
  note: "max 6 holds; the big-table layouts also give 1, 3 and 5",
});
c("Every other territory starts neutral with **1 troop**", "neutral troops", 1, R("setup.neutralTroops"));
c("pick another of the ten in the lobby", "House colours a person can pick", 10, konst("apps/web/src/map/houses.ts", "PEOPLE_HOUSES"));
c("the **luck level** (30% by default)", "default luck", 0.3, R("combat.luck"));

// §3 A turn
c("**1, 3, 5 (default) or 10 minutes**", "single-player timer choices (s)", [60, 180, 300, 600], calc(konst(TIMER, "TIMER_CHOICES").value.filter((x: number | null) => x !== null), konst(TIMER, "TIMER_CHOICES").where));
c("**1, 3, 5 (default) or 10 minutes**", "default timer (s)", [300, 300], both(konst(TIMER, "DEFAULT_TIMER"), R("game.turnTimerSecondsDefault")));
c("(Longer timers, up to a week, come with online games.)", "longest online timer (s)", 604800, calc(Math.max(...konst(TIMER, "ONLINE_TIMER_CHOICES").value), konst(TIMER, "ONLINE_TIMER_CHOICES").where), {
  note: `rules.game.turnTimerSecondsMax is ${rules.game.turnTimerSecondsMax} (a week), but online offers at most 24 h`,
});
c("It turns **gold at 1 minute** left and **red at 15 seconds**", "timer gold / red (ms)", [60000, 15000], both(konst(TIMER, "GOLD_AT_MS"), konst(TIMER, "RED_AT_MS")));
c("plus 3 seconds to glance at the report", "single-player grace after replay (ms)", 3000, konst(LG, "REPORT_GRACE_MS"));
c("A typical turn takes about 10 to 20 seconds", "replay target max (ms)", 20000, konst("apps/web/src/replay/timeline.ts", "TARGET_MAX_MS"));
c("at most two a turn, only for what you saw", "title cards per turn", 2, konst("apps/web/src/replay/titles.ts", "MAX_CARDS"));
c("drums for an army of 20 or more on the march", "march drums from (troops)", 20, prop("apps/web/src/sound/plan.ts", "REPLAY_SOUND", "marchFrom"));
c("never more than two at once and one of each kind per moment", "replay sounds at once", [2, 2], both(prop("apps/web/src/sound/plan.ts", "REPLAY_SOUND", "maxAtOnce"), konst("apps/web/src/sound/mixer.ts", "MAX_STACK")));
c("soft ticks in the timer's last 10 seconds", "ticks from (ms left)", "left >= 10_000", code("apps/web/src/ui/TopBar.tsx", "left >= 10_000"));
c("Master (70%)", "default master volume", 0.7, prop("apps/web/src/sound/settings.ts", "SOUND_DEFAULTS", "master"));
c("Music (25%, so the music sits well under everything)", "default music volume", 0.25, prop("apps/web/src/sound/settings.ts", "SOUND_DEFAULTS", "music"), {
  note: "session 25b moved the Music slider's default to 50% on a new curve (settings.ts:9-12: 50% is about a fifth of session 24's level)",
});
c("Sound effects (80%)", "default effects volume", 0.8, prop("apps/web/src/sound/settings.ts", "SOUND_DEFAULTS", "effects"));
c("**Seize the Initiative**: one order goes before everyone else's. Then it rests for 3 turns.", "Initiative cooldown", 3, R("leader.seizeInitiativeCooldown"));
c("**Lie in Wait**: one order goes after everyone else's. Then it rests for 2 turns.", "Lie in Wait cooldown", 2, R("leader.lieInWaitCooldown"));

// §4 Orders
c("Buy troops (2 gold each)", "troop cost", 2, R("troops.cost"));
c("All, 3/4, 1/2 or 1/4 of your gold", "share chips", [0.75, 0.5, 0.25], konst("packages/engine/src/amounts.ts", "SHARES"));
c("Everyone except the 1 troop that must stay", "garrison left behind", 1, R("setup.minGarrison"));
c("A share always sends **at least 1** and always **leaves 1** behind", "garrison left behind", 1, R("setup.minGarrison"));
c("**Cavalry** still moves **2 territories inside one order**", "cavalry move", 2, R("specialists.cavalry.move"));
c("takes it along **by default** (+20%)", "Leader bonus", 0.2, R("leader.strengthBonus"));
c("band about 3 territories wide", "sweep band width", 3, R("path.sweepWidth"));
c("(up to 120 orders)", "sweep order cap", 120, konst("apps/web/src/logic/paths.ts", "MAX_SWEEP_ORDERS"));
c("(at most 3 territories in one move)", "passage through at most", 3, R("diplomacy.passage.maxThrough"));

// §6 Armies and specialists
c("plus **up to 2 specialists**", "specialists per army", 2, R("specialists.maxPerArmy"));
c("| **Cavalry** | 8 | 1 | none |", "cavalry cost/upkeep/culture", [8, 1, 0], spec("cavalry"));
c("| **Scouts** | 5 | 0 | none |", "scouts cost/upkeep/culture", [5, 0, 0], spec("scouts"));
c("| **Siege** | 10 | 1 | 2 |", "siege cost/upkeep/culture", [10, 1, 2], spec("siege"));
c("| **Engineers** | 8 | 1 | 2 |", "engineers cost/upkeep/culture", [8, 1, 2], spec("engineers"));
c("| **Healers** | 10 | 1 | 3 |", "healers cost/upkeep/culture", [10, 1, 3], spec("healers"));
c("| **Rangers** (session 15) | 9 | 1 | 4 |", "rangers cost/upkeep/culture", [9, 1, 4], spec("rangers"));
c("| **Standard-bearer** (session 15) | 12 | 1 | 6 |", "standard-bearer cost/upkeep/culture", [12, 1, 6], spec("standardBearer"));
c("The army **sees 1 territory further** through fog", "scouts vision", 1, R("specialists.scouts.vision"));
c("The army **loses 25% fewer troops** in battle (two healers: 40%, the cap)", "healer reduction / cap", [0.25, 0.4], both(R("specialists.healers.lossReduction"), R("specialists.healers.maxLossReduction")));
c("forest, hills and swamp **defend like plains**", "rangers' terrains", ["forest", "hills", "swamp"], R("specialists.rangers.terrains"));
c("This army **attacks 10% stronger**", "standard-bearer bonus", 0.1, R("specialists.standardBearer.attackBonus"));

// §7 Culture
c("**one culture number, from 0 to 5**", "culture max", 5, R("culture.max"));
c("**3, 4, 6, 8, 10** gold for levels 1 to 5", "culture costs", [3, 4, 6, 8, 10], R("culture.investCost"));
c("from 0 to 5 in a single turn for 31 gold", "culture 0 to 5 total", 31, calc(rules.culture.investCost.reduce((a, b) => a + b, 0), "packages/content/data/rules.json (sum of culture.investCost)"));
c("defend **6% better** (+30% at level 5)", "culture defence per level / at 5", [0.06, 0.3], calc([rules.culture.defensePerLevel, Math.round(rules.culture.defensePerLevel * rules.culture.max * 100) / 100], "packages/content/data/rules.json culture.defensePerLevel (× max)"));
c("**+1 gold per turn per level**", "culture income per level", 1, R("culture.incomePerLevel"));
c("grows by 0.5 per level of its average culture", "province bonus per culture level", 0.5, R("culture.provinceBonusPerLevel"));
c("each level blocks 15% of bad effects there (up to 75%)", "culture protection per level / cap", [0.15, 0.75], both(R("culture.protectionPerLevel"), R("culture.maxProtection")));
c("culture 5 and a fort make a territory walled", "wall needs culture / fort", [5, true], both(R("walls.culture"), R("walls.needsFort")));
c("(The share kept is `rules.culture.keptOnCapture`, 0.)", "culture kept on capture", 0, R("culture.keptOnCapture"));
c("| 0 | Cavalry, Scouts |", "ladder step 0", [0, 0], both(R("specialists.cavalry.cultureRequired"), R("specialists.scouts.cultureRequired")));
c("| 2 | Siege, Engineers |", "ladder step 2", [2, 2], both(R("specialists.siege.cultureRequired"), R("specialists.engineers.cultureRequired")));
c("| 3 | Healers |", "ladder step 3", 3, R("specialists.healers.cultureRequired"));
c("| 4 | **Rangers** |", "ladder step 4", 4, R("specialists.rangers.cultureRequired"));
c("| 6 | **Standard-bearer** |", "ladder step 6", 6, R("specialists.standardBearer.cultureRequired"));
const card2 = calc(
  [Math.round(100 * 2 * rules.culture.defensePerLevel), Math.round(100 * Math.min(rules.culture.maxProtection, 2 * rules.culture.protectionPerLevel)), 2 * rules.culture.incomePerLevel],
  "apps/web/src/map/card.ts:68 (defends level×defensePerLevel, shrugs off protection, +level×incomePerLevel gold)",
);
c("Culture 2: defends +12%, shrugs off 30% of unrest, +1 gold. Culture 4 in Pinemark", "card at culture 2: defends %, shrugs off %, gold", [12, 30, 1], card2, { note: "+1 gold a level since session 19, so culture 2 gives +2 (the card says +2)" });
c("Culture 2: defends +12%, shrugs off 30% of unrest, +1 gold, unlocks Siege", "card at culture 2: defends %, shrugs off %, gold", [12, 30, 1], card2, { note: "same example, same stale +1" });
c("Next: Standard-bearer at 6", "standard-bearer culture", 6, R("specialists.standardBearer.cultureRequired"));
c("(\"Needs 6 culture in this province\")", "standard-bearer culture", 6, R("specialists.standardBearer.cultureRequired"));
c("a Standard-bearer for a big army (20 or more)", "Captain's standard-bearer army size", "here.troops >= 20", code("packages/bots/src/captain.ts", "here.troops >= 20"));
c("\"No culture yet: raising it costs 3 gold\"", "first culture level cost", 3, R("culture.investCost.0"));

// §8 Gold, upkeep and unrest
c("plains 2, forest 1, hills 1, mountains 1, swamp 0", "terrain income", [2, 1, 1, 1, 0], both(R("terrain.plains.income"), R("terrain.forest.income"), R("terrain.hills.income"), R("terrain.mountains.income"), R("terrain.swamp.income")));
c("Your capital (if you still hold it): +8.", "capital income", 8, R("economy.capitalIncome"));
c("Each full province you hold: its bonus (2 to 3)", "province bonus range, official maps", [2, 3], calc([Math.min(...provinceBonuses), Math.max(...provinceBonuses)], `${MAPS_DIR}/<each catalog map>.json provinces[].bonus`), {
  note: `bonus 4 provinces: ${catalog.map((m) => `${m.id} ${json(mapFile(m.id)).provinces.filter((p: any) => p.bonus === 4).length}`).join(", ")}`,
});
c("A market: +2.", "market income", 2, R("buildings.market.income"));
c("your first 10 territories are free", "upkeep-free territories", 10, R("economy.upkeepFreeTerritories"));
c("(0.35 × extra territories^1.25, rounded)", "upkeep rate / exponent", [0.35, 1.25], both(R("economy.upkeepRate"), R("economy.upkeepExponent")));
c("(0.35 × extra territories^1.25, rounded)", "upkeep rounded", "Math.round(e.upkeepRate * Math.pow(over, e.upkeepExponent))", code("packages/engine/src/economy.ts", "Math.round(e.upkeepRate * Math.pow(over, e.upkeepExponent))"));

// §9 Combat
c("## 9. Combat (about 70% skill, 30% luck)", "default luck", 0.3, R("combat.luck"));
c("(river crossing ×0.8, mountain pass ×0.85, sea lane ×0.75)", "border attack multipliers", [0.8, 0.85, 0.75], both(R("borders.river.attackMult"), R("borders.pass.attackMult"), R("borders.sea.attackMult")));
c("× Leader bonus (+20% if your Leader goes along)", "Leader bonus", 0.2, R("leader.strengthBonus"));
c("(plains ×1.0, forest ×1.2, hills ×1.3, mountains ×1.6, swamp ×1.1)", "terrain defence", [1, 1.2, 1.3, 1.6, 1.1], both(R("terrain.plains.defenseMult"), R("terrain.forest.defenseMult"), R("terrain.hills.defenseMult"), R("terrain.mountains.defenseMult"), R("terrain.swamp.defenseMult")));
c("finished fort (×1.6, unless siege cancels it)", "fort defence", 1.6, R("buildings.fort.defenseMult"));
c("× culture (+6% a level, §7)", "culture defence per level", 0.06, R("culture.defensePerLevel"));
c("kills **1.0** defender", "attack kill rate", 1, R("combat.attackKillRate"));
c("kills **0.6** attackers", "defence kill rate", 0.6, R("combat.defenseKillRate"));
c("up to 30% either way around that average", "luck spread", 0.3, R("combat.luck"));
c("The host can set luck from 0% to 100%", "luck the lobby offers (min, max)", [0, 1], calc([Math.min(...luckChoices()), Math.max(...luckChoices())], "apps/web/src/logic/lobbyText.ts:7-12 (LUCK)"), {
  note: "the engine and server accept 0 to 1 (packages/engine/src/setup.ts:127, apps/web/server/online.ts:67), but the lobby's choices stop at 50% (None 0, Low 15, Normal 30, High 50)",
});

// §10 Buildings
c("| **Fort** | 8 | Ready at the end of next turn | Defense ×1.6 |", "fort cost / build turns / defence", [8, 2, 1.6], both(R("buildings.fort.cost"), R("buildings.fort.buildTurns"), R("buildings.fort.defenseMult")));
c("| **Market** | 6 | Ready at the end of this turn | +2 gold per turn |", "market cost / build turns / income", [6, 1, 2], both(R("buildings.market.cost"), R("buildings.market.buildTurns"), R("buildings.market.income")));
c("| **Barracks** | 6 | Ready at the end of this turn | Recruit and hire here |", "barracks cost / build turns", [6, 1], both(R("buildings.barracks.cost"), R("buildings.barracks.buildTurns")));
c("| **Watchtower** | 4 | Ready at the end of this turn | See 1 territory further |", "watchtower cost / build turns / vision", [4, 1, 1], both(R("buildings.watchtower.cost"), R("buildings.watchtower.buildTurns"), R("buildings.watchtower.vision")));

// §11 Fog of war
c("Watchtowers and scouts see 1 territory further", "watchtower / scouts vision", [1, 1], both(R("buildings.watchtower.vision"), R("specialists.scouts.vision")));
c("(about a third of a second)", "fog fade (ms)", 333, konst("apps/web/src/render/pixi/PixiMapRenderer.ts", "FOG_FADE_MS"), { approx: 0.15 });

// §12 The map
c("at least a quarter of a typical one", "shortest border / typical (~90 units, checks.ts:202)", 0.25, calc(konst("packages/mapgen/src/checks.ts", "MIN_BORDER_CHECK").value / 90, konst("packages/mapgen/src/checks.ts", "MIN_BORDER_CHECK").where), { approx: 0.15 });
c("an opening at least about a third of a territory wide", "narrowest pass / typical border", 0.333, calc(konst("packages/mapgen/src/checks.ts", "MIN_PASS_CHECK").value / 90, konst("packages/mapgen/src/checks.ts", "MIN_PASS_CHECK").where), { approx: 0.15 });
c("attack strength ×0.75 (an army landing from boats)", "sea lane", 0.75, R("borders.sea.attackMult"));
c("Attacking through a pass: ×0.85", "pass", 0.85, R("borders.pass.attackMult"));
c("just very easy to defend (defense ×1.6)", "mountains defence", 1.6, R("terrain.mountains.defenseMult"));
c("Attacking across a river: ×0.8", "river", 0.8, R("borders.river.attackMult"));
c("A fort on a pass or a sea-lane landing (defense ×1.6", "fort defence", 1.6, R("buildings.fort.defenseMult"));
for (const [quote, id, exp] of [
  ["**Embervale**: 40 territories, 8 provinces, suits 4 to 6 players. 3 passes, 3 sea lanes.", "embervale", [40, 8, 4, 6, 3, 3]],
  ["**Greatmarch**: 80 territories, 20 provinces, suits 8 to 10 players. 8 passes, 3 sea lanes.", "greatmarch", [80, 20, 8, 10, 8, 3]],
] as const) {
  const f = mapFacts(id);
  c(quote, `${id}: territories, provinces, suits min-max, passes, sea lanes`, exp, calc([f.t, f.p, f.min, f.max, f.passes, f.sea], mapFile(id)));
}
for (const [quote, id, exp] of [
  ["**Ashwing** (a phoenix, 160 territories, suits 6 to 8)", "ashwing", [160, 6, 8]],
  ["**The Sundered Crowns** (twin continents, 160, suits 6 to 8)", "sundered-crowns", [160, 6, 8]],
  ["**Krakenmere** (a kraken, 200, suits 8 to 10)", "krakenmere", [200, 8, 10]],
  ["**Rootholm** (a tree of life, 200, suits 8 to 10)", "rootholm", [200, 8, 10]],
] as const) {
  const f = mapFacts(id);
  c(quote, `${id}: territories, suits min-max`, exp, calc([f.t, f.min, f.max], mapFile(id)));
}
c("Pick a **size** (40, 80, 120, 200, 300 or 400 territories)", "random map sizes", [40, 80, 120, 200, 300, 400], konst(RID, "RANDOM_SIZES"));
c("A seed gets six tries", "tries per seed", 6, konst("packages/mapgen/src/seed.ts", "RANDOM_TRIES"));
c("at least 1.5 times as exposed as the middle spot", "harder spot threshold", 1.5, konst("packages/mapgen/src/random.ts", "HARDER_THAN_MIDDLE"));
c("a third of the table at most", "harder spots cap", ".slice(0, Math.floor(l.players / 3))", code("packages/mapgen/src/random.ts", ".slice(0, Math.floor(l.players / 3))"));
c("**Exposed spots start with extra troops (up to 6)**", "graded head start cap", 6, calc(current.grade.cap, `packages/content/data/random-maps.json (version ${randomMaps.current}).grade.cap`));
c("+3 gold a turn and +6% defence there", "market + 1 culture: gold, defence", [3, 0.06], calc([rules.buildings.market.income * (current.start.market ? 1 : 0) + current.start.culture * rules.culture.incomePerLevel, current.start.culture * rules.culture.defensePerLevel], `packages/content/data/random-maps.json (version ${randomMaps.current}).start + rules.json`));
c("No capital spot is more than 4 times as exposed as the safest", "exposure band (current version)", 4, calc(current.band, `packages/content/data/random-maps.json (version ${randomMaps.current}).band`));
c("No capital spot is more than 4 times as exposed as the safest", "exposure band above 12 players (current version)", 4, calc(current.bandAbove?.band ?? current.band, `packages/content/data/random-maps.json (version ${randomMaps.current}).bandAbove`), {
  note: `layouts for more than ${current.bandAbove?.players} players are judged by the looser band (sessions 34b/35)`,
});
const rp = (size: number, shape = "island") => randomPlayersFor(size, shape);
c("40 territories, 2 to 6 players (an archipelago 2 to 5)", "40: min, max, archipelago max", [2, 6, 5], calc([rp(40).min, rp(40).max, rp(40, "archipelago").max], `${RID}:30-41,69-74`));
c("80 and 120, 2 to 8", "80 and 120: min, max", [2, 8, 2, 8], calc([rp(80).min, rp(80).max, rp(120).min, rp(120).max], `${RID}:30-41`));
c("200, 2 to 10", "200: min, max", [2, 10], calc([rp(200).min, rp(200).max], `${RID}:30-41`));
c("**300, 4 to 10 (8 to 10 suggested), and 400, 6 to 10 (10 suggested)**", "300: min, max, suggested min-max", [4, 10, 8, 10], calc([rp(300).min, rp(300).max, rp(300).rmin, rp(300).rmax], `${RID}:37,67 (RANDOM_SEATS_NOW)`), {
  note: "session 34 to 35 raised the big sizes' seats (random map version 8: seats 300 → 20, 400 → 20)",
});
c("**300, 4 to 10 (8 to 10 suggested), and 400, 6 to 10 (10 suggested)**", "400: min, max, suggested min-max", [6, 10, 10, 10], calc([rp(400).min, rp(400).max, rp(400).rmin, rp(400).rmax], `${RID}:38,67 (RANDOM_SEATS_NOW)`));

// §13 Bots
c("chaining on whenever the next hop is likely to win, up to 6 hops", "Marshal max hops", [6, 6], both(P("judgement.attackFloor.maxHops"), P("judgement.opening.maxHops")));
c("It **expands hardest in the first 14 turns**", "Marshal opening turns", 14, P("judgement.opening.turns"));
c("From 6 players a third of the map, or 22% and 1.6 times anyone else", "big-table runaway: from, share, min share, lead", [6, 0.33, 0.22, 1.6], both(P("judgement.runaway.bigTable"), P("judgement.runaway.bigShare"), P("judgement.runaway.bigMinShare"), P("judgement.runaway.bigLead")));
c("it gained the most land in the last 3 turns, twice as fast as the next, and holds 18% already", "pace runaway: turns, lead, share", [3, 2, 0.18], both(P("judgement.runaway.paceTurns"), P("judgement.runaway.paceLead"), P("judgement.runaway.paceMinShare")));
c("and keeps naming it for 3 turns", "runaway stick turns", 3, P("judgement.runaway.stickTurns"));
c("proposes a **joint war** against it at once, for 6 turns", "runaway joint war length", [6, "turns: rules.diplomacy.war.maxTurns"], both(R("diplomacy.war.maxTurns"), code("packages/bots/src/marshal/talk.ts", "turns: rules.diplomacy.war.maxTurns")));
c("half of the biggest rival army it knows of within 3 steps, and for the first 3 turns half its own stack", "capital guard: reach, steps, turns, opening", [0.5, 3, 3, 0.5], both(P("judgement.capitalGuard.reach"), P("judgement.capitalGuard.steps"), P("judgement.capitalGuard.turns"), P("judgement.capitalGuard.opening")));
c("(6 or fewer, or a tenth of its own, and it holds at least three times as much", "finish: territories, share", [6, 0.1], both(R("leaders.finish.territories"), R("leaders.finish.share")));
c("(6 or fewer, or a tenth of its own, and it holds at least three times as much", "finish: three times as much", "land * 3 <= ours", code("packages/bots/src/marshal/finish.ts", "land * 3 <= ours"));
c("strikes their armies first with half as much again as it takes", "finish strike margin", 1.5, P("judgement.finish.margin"));
c("Once it holds 75% of the map it treats every rival that way", "clean-up share", 0.75, R("leaders.cleanUpShare"));
c("For each rival army of 3 or more it can see next to its land", "counter min army", 3, P("judgement.counter.minArmy"));
c("on a roomy table (more than 12 territories a player)", "crowded table threshold", 12, R("leaders.crowdedTerritories"));
c("your Steward's default share times 1 (Conqueror, Schemer), 1.5 (Turtle, Merchant), 0.75 (Opportunist) or 0.25 (Blitzer)", "Marshal realm share: conqueror, schemer, turtle, merchant, opportunist, blitzer", [1, 1, 1.5, 1.5, 0.75, 0.25], (() => {
  const byId = (id: string) => (json("packages/content/data/personalities.json").personalities as any[]).find((p) => p.id === id).build.realm;
  return calc(["conqueror", "schemer", "turtle", "merchant", "opportunist", "blitzer"].map(byId), "packages/content/data/personalities.json personalities[].build.realm");
})());
c("it moves 3 troops into each territory of its own that army could take", "home sweep troops", 3, P("judgement.homeSweep.troops"));
c("**Its Leader goes with its main effort from turn 15:**", "leader goes from turn", 15, P("judgement.leaderGoesFrom"));
const pers = (id: string, path: string) => calc(path.split(".").reduce((o: any, k) => o[k], (json("packages/content/data/personalities.json").personalities as any[]).find((p) => p.id === id)), `packages/content/data/personalities.json (${id}.${path})`);
c("attacks rivals only with a big edge until turn 14, then strikes", "Turtle strike turn", 14, pers("turtle", "attack.strikeTurn"));
c("and up to 3 spies", "Schemer spies", 3, pers("schemer", "build.spies"));
c("**The Merchant:** markets from turn 1", "Merchant markets from", 1, pers("merchant", "build.marketsFrom"));
c("attacks rivals only with an edge until turn 10, then a rich push", "Merchant strike turn", 10, pers("merchant", "attack.strikeTurn"));
c("(half as much again as the attack needs)", "Captain breakthrough margin", 1.5, konst("packages/bots/src/board.ts", "BREAKTHROUGH_MARGIN"));
c("comfortably more (1.25 times) than the next hop needs", "Captain chain margin", 1.25, konst("packages/bots/src/board.ts", "CAPTAIN_CHAIN_MARGIN"));
c("about **40% of the land**, or at least a quarter of it and **1.75 times anyone else's**", "Captain runaway share, min share, lead", [0.4, 0.25, 1.75], both(konst("packages/bots/src/board.ts", "RUNAWAY_SHARE"), konst("packages/bots/src/board.ts", "RUNAWAY_MIN_SHARE"), konst("packages/bots/src/board.ts", "RUNAWAY_LEAD")));
c("rival taking **2 or more of its territories**", "Captain fast attacker captures", 2, konst("packages/bots/src/board.ts", "RAID_CAPTURES"));
c("once it holds 1.25 times the land of the next", "Fallen bots' clear lead", 1.25, konst("packages/bots/src/fallen.ts", "CLEAR_LEAD"));

// §14 Leaders and Stewards
c("**an exact amount** (up to 99 gold a turn)", "max gold budget", 99, R("leaders.maxGoldBudget"));
c("It keeps two turns of its budget", "steward hand-back keeps (turns)", 2, P("leaders.steward.handBackTurns"));
c("Less than 5 gold isn't worth the trip", "steward hand-back minimum", 5, P("leaders.steward.handBackMin"));
c("(forts wherever an army of 3 or more stands next door", "Turtle Steward fort threat", 3, P("leaders.steward.styles.turtle.fortThreat"));
c("and up to 3 levels of culture a turn where they protect", "Turtle Steward culture a turn", 3, P("leaders.steward.styles.turtle.culture"), {
  note: "used as .slice(0, turtle.culture) on one-level culture wishes (packages/bots/src/marshal/steward.ts:318, 326)",
});
c("with 20% of your income** (session 19: **10% on a crowded table**, 12 or fewer territories a player", "steward share, crowded share, crowded at", [0.2, 0.1, 12], both(R("leaders.stewardShare"), R("leaders.stewardShareCrowded"), R("leaders.crowdedTerritories")));
const crowdedFrom = (id: string) => {
  const t = mapFacts(id).t;
  for (let n = 2; n <= 20; n++) if (t / n <= rules.leaders.crowdedTerritories) return n;
  return NaN;
};
c("such as Embervale with 4 or more or Greatmarch with 8 to 10", "crowded from (players): Embervale, Greatmarch", [4, 8], calc([crowdedFrom("embervale"), crowdedFrom("greatmarch")], "packages/engine/src/leaders.ts:128 (territories / players <= crowdedTerritories)"), {
  note: "80 / 7 = 11.4, so Greatmarch is crowded from 7 players",
});
c("Offered once you hold 75% of the map (`rules.leaders.cleanUpShare`)", "clean-up share", 0.75, R("leaders.cleanUpShare"));
c("(with 80% given away, 0, 10 and 20%)", "chips left with 80% given", [0, 0.1, 0.2], calc(rules.leaders.shareChips.filter((x) => x <= 0.2 + 1e-9), "packages/content/data/rules.json leaders.shareChips (≤ 20%)"));
c("**tries up to four other sites of yours**", "recruit fallbacks", 4, konst("packages/bots/src/marshal/plan.ts", "RECRUIT_FALLBACKS"));
c("it builds that barracks as soon as it can pay for it (6 gold)", "barracks cost", 6, R("buildings.barracks.cost"));
c("(a troop costs 2)", "troop cost", 2, R("troops.cost"));
c("transfers from land they can't reach bring 3 troops into every territory", "security blanket troops", 3, P("judgement.sweep.blanket"));
c("A small remnant elsewhere (3 territories or fewer)", "ring up to", 3, P("judgement.sweep.ringUpTo"));
c("Settings: `judgement.sweep.fog` (2)", "sweep fog steps", 2, P("judgement.sweep.fog"));
c("**Budget** (chips: 0, 10, 20, 30, 50%", "budget chips", [0, 0.1, 0.2, 0.3, 0.5], R("leaders.shareChips"));
c("(31 + 8 gold)", "culture 0→5 + fort", [31, 8], calc([rules.culture.investCost.reduce((a, b) => a + b, 0), rules.buildings.fort.cost], "packages/content/data/rules.json culture.investCost, buildings.fort.cost"));
c("With 40 gold a Steward takes your capital from culture 0 to 5 and starts its fort", "31 + 8 fits in 40", true, calc(rules.culture.investCost.reduce((a, b) => a + b, 0) + rules.buildings.fort.cost <= 40, "packages/content/data/rules.json"));
c("the fort first (it takes two turns to build)", "fort build turns", 2, R("buildings.fort.buildTurns"));
c("(a rival army of 4 or more within 2 steps of your capital's province", "steward threat army", 4, P("leaders.steward.plan.threat"));
c("keeps **4 troops in each walled territory of a wall that faces a rival**", "wall garrison", 4, P("judgement.wallGarrison"));
c("At most **one line per leader a turn and three a report**", "leader lines per leader / per report", [1, 3], both(LN("perLeaderPerTurn"), LN("perReport")));
c("at most once every 4 turns, never on an order a leader wrote, and not while you hold 4 territories or fewer", "judge every / quiet at", [4, 4], both(LN("judgeEvery"), LN("judgeQuietAt")));
c("a rival army within 2 steps of your capital's province, a captured leader's first report", "threat steps", 2, LN("threatSteps"));

// §15 Captured leaders
c("**Up to 4 of each kind, your own included**", "max leaders of a kind", 4, R("leaders.maxOfKind"));

// §16 The Fallen
c("you start with **8 Influence**", "start influence", 8, R("fallen.startInfluence"));
c("you have 9 or more on your first turn", "influence on first turn out", 9, calc(rules.fallen.startInfluence + rules.fallen.influenceBase, "packages/content/data/rules.json fallen.startInfluence + influenceBase"));
c("enough for a storm, a famine or mercenaries", "storm, famine, mercenaries cost ≤ 9", [6, 8, 9], both(R("fallen.events.storm.cost"), R("fallen.events.famine.cost"), R("fallen.events.mercenaries.cost")));
c("earns 1 Influence a turn, plus 0.5 for each other Fallen player", "influence base / per other Fallen", [1, 0.5], both(R("fallen.influenceBase"), R("fallen.influencePerOtherFallen")));
c("makes it stronger, up to 1.5 times", "max strength", 1.5, R("fallen.maxStrength"));
c("| **Plague** | 12 | 4 turns | 25% of", "plague cost / cooldown / share", [12, 4, 0.25], both(R("fallen.events.plague.cost"), R("fallen.events.plague.cooldown"), R("fallen.events.plague.share")));
c("| **Storm** | 6 | 3 turns |", "storm cost / cooldown", [6, 3], both(R("fallen.events.storm.cost"), R("fallen.events.storm.cooldown")));
c("| **Uprising** | 12 | 5 turns | 4 rebels rise against land held by 4 or fewer troops.", "uprising cost / cooldown / rebels / max troops", [12, 5, 4, 4], both(R("fallen.events.uprising.cost"), R("fallen.events.uprising.cooldown"), R("fallen.events.uprising.rebels"), R("fallen.events.uprising.maxTroops")));
c("| **Mercenaries** | 9 | 4 turns | 6 neutral troops", "mercenaries cost / cooldown / troops", [9, 4, 6], both(R("fallen.events.mercenaries.cost"), R("fallen.events.mercenaries.cooldown"), R("fallen.events.mercenaries.troops")));
c("| **Famine** | 8 | 5 turns | The target loses 25%", "famine cost / cooldown / share", [8, 5, 0.25], both(R("fallen.events.famine.cost"), R("fallen.events.famine.cooldown"), R("fallen.events.famine.share")));
c("**Culture protects:** each level blocks 15% of the effect", "culture protection per level", 0.15, R("culture.protectionPerLevel"));

// §17 Saved games
c("**Save game** (Settings): three slots", "save slots", 3, calc(konst("apps/web/src/host/slots.ts", "SLOTS").value.length, konst("apps/web/src/host/slots.ts", "SLOTS").where));

// §18 Spoils
c("| Three Swords | 8 troops, spread over your most threatened territories, and 4 gold |", "swords troops / gold", [8, 4], both(R("spoils.sword.troops"), R("spoils.sword.gold")));
c("| Three Towers | a finished fort on land you choose (land without a building), 2 troops there, and 4 gold |", "towers garrison / gold", [2, 4], both(R("spoils.tower.garrison"), R("spoils.tower.gold")));
c("| Three Laurels | +1 culture on 3 territories in a province you choose, and 4 gold |", "laurels culture / territories / gold", [1, 3, 4], both(R("spoils.laurel.culture"), R("spoils.laurel.territories"), R("spoils.laurel.gold")));
c("| **One of each (the best)** | 6 troops spread over your front", "mixed troops / gold", [6, 10], both(R("spoils.mixed.troops"), R("spoils.mixed.gold")));
c("**Hand limit 5:** at 5 cards", "hand limit", 5, R("spoils.handLimit"));
c("(8 territories or more at its height)", "comeback min peak", 8, konst("apps/web/src/logic/comeback.ts", "COMEBACK_MIN_PEAK"));

// §19 Fate
c("the first draw comes at the end of turn 3", "first draw turn", 3, R("fate.firstDrawTurn"));
c("**About 7 in 10 are events.**", "event share", 0.7, calc(Math.round((1 - rules.fate.missionShare) * 100) / 100, R("fate.missionShare").where + " (1 − missionShare)"));
c("| A bountiful harvest | good | The holder gains 4 gold |", "harvest gold", 4, feSrc("harvest", "amount"));
c("| A wandering band | good | 3 troops join", "wanderers troops", 3, feSrc("wanderers", "amount"));
c("| Pilgrims | good | +1 culture there |", "pilgrims culture", 1, feSrc("pilgrims", "amount"));
c("| A hidden hoard (strong) | good | The holder gains 10 gold |", "hoard gold", 10, feSrc("hoard", "amount"));
c("| Veterans return (strong) | good | 6 troops join the holder there |", "veterans troops", 6, feSrc("veterans", "amount"));
c("| Camp fever | bad | 25% of the troops there die", "fever share", 0.25, feSrc("fever", "share"));
c("| Blight | bad | The holder loses 4 gold |", "blight gold", -4, feSrc("blight", "amount"));
c("| Plague (strong) | bad | The Fallen's plague: 25%", "fate plague share", 0.25, feSrc("plague", "share"));
c("| An uprising (strong) | bad | The Fallen's uprising: 4 rebels against land held by 4 or fewer", "uprising rebels / max troops", [4, 4], both(R("fallen.events.uprising.rebels"), R("fallen.events.uprising.maxTroops")));
c("**About 3 in 10 are missions**", "mission share", 0.3, R("fate.missionShare"));
c("a goal, a deadline (2 to 4 turns) and a reward", "mission deadlines min / max", [2, 4], calc([Math.min(...rules.fate.missions.map((m) => m.turns)), Math.max(...rules.fate.missions.map((m) => m.turns))], "packages/content/data/rules.json fate.missions[].turns"));
c("| Take any territory in a province next to you | +8 gold |", "takeIn reward gold", 8, msSrc("takeIn", ms("takeIn").reward.gold));
c("| Take a territory from a rival next to you | +5 troops at your capital |", "takeFrom reward troops", 5, msSrc("takeFrom", ms("takeFrom").reward.troops));
c("| Take 3 territories | +10 gold |", "spree need / gold", [3, 10], msSrc("spree", [ms("spree").need, ms("spree").reward.gold]));
c("| Win a battle across a mountain pass | A free Siege at your capital |", "crossPass reward", "siege", msSrc("crossPass", ms("crossPass").reward.specialist));
c("| Win a battle across a river | +6 gold |", "crossRiver reward gold", 6, msSrc("crossRiver", ms("crossRiver").reward.gold));
c("| Hold a frontier territory (2 turns) | +1 culture there |", "hold turns / culture", [2, 1], msSrc("hold", [ms("hold").turns, ms("hold").reward.culture]));
c("| Lose no land (2 turns) | +6 gold |", "noLoss turns / gold", [2, 6], msSrc("noLoss", [ms("noLoss").turns, ms("noLoss").reward.gold]));
c("| Hold all of a province you mostly hold (4 turns) | +10 gold |", "whole turns / gold", [4, 10], msSrc("whole", [ms("whole").turns, ms("whole").reward.gold]));
c("| Build a fort on a frontier territory | +4 troops there |", "fort reward troops", 4, msSrc("fort", ms("fort").reward.troops));
c("| Raise culture in a province you hold | +1 more culture there |", "culture reward", 1, msSrc("culture", ms("culture").reward.culture));
c("At most 2 missions open", "max missions", 2, R("fate.maxMissions"));
c("scores a little higher (×1.3)", "mission pull", 1.3, konst("packages/bots/src/cards.ts", "MISSION_PULL"));

// §20 Diplomacy
c("For 2 to 8 turns (3 by default), or until a player you name is knocked out (8 turns at most)", "truce min / max / default / until-KO max", [2, 8, 3, 8], both(R("diplomacy.truce.minTurns"), R("diplomacy.truce.maxTurns"), R("diplomacy.truce.defaultTurns"), R("diplomacy.maxTurns")));
c("gold each turn (for up to 5 turns), or land (up to 3 territories in a deal", "trade per-turn turns / land", [5, 3], both(R("diplomacy.trade.maxPerTurnTurns"), R("diplomacy.trade.maxLand")));
c("You both name the same rival for 2 to 6 turns (4 by default)", "war min / max / default", [2, 6, 4], both(R("diplomacy.war.minTurns"), R("diplomacy.war.maxTurns"), R("diplomacy.war.defaultTurns")));
c("(both ways if you pick **Both ways**) for 2 to 6 turns (4 by default)", "passage min / max / default", [2, 6, 4], both(R("diplomacy.passage.minTurns"), R("diplomacy.passage.maxTurns"), R("diplomacy.passage.defaultTurns")));
c("The army marches through **up to 3** of the partner's territories", "passage through", 3, R("diplomacy.passage.maxThrough"));
c("public **Oathbreaker** mark for 5 turns", "oathbreaker mark turns", 5, R("diplomacy.oathbreaker.markTurns"));
c("**The fine is 4 gold + 1.4 per point of size, and up to 0.8 troops per point desert**", "fine base / per size / unrest per size", [4, 1.4, 0.8], both(R("diplomacy.oathbreaker.fineBase"), R("diplomacy.oathbreaker.finePerSize"), R("diplomacy.oathbreaker.unrestPerSize")));
{
  // dealSize for a truce: land × perTerritory + turns × perTurn (packages/engine/src/diplomacy.ts:113); oathPenalty rounds (:132).
  const z = rules.diplomacy.size, o = rules.diplomacy.oathbreaker;
  const size = 6 * z.perTerritory + 3 * z.perTurn;
  c("A truce everywhere for 3 turns over 6 territories (size 9) costs about 17 gold and 7 troops", "size, fine, troops", [9, 17, 7], calc([size, Math.round(o.fineBase + o.finePerSize * size), Math.round(o.unrestPerSize * size)], "packages/engine/src/diplomacy.ts:113,132 with rules.json diplomacy.size/oathbreaker"));
  c("\"Handshake: free. Breaking it brings the Oathbreaker mark, about 17 gold and unrest.\"", "fine for the default truce example", 17, calc(Math.round(o.fineBase + o.finePerSize * size), "packages/engine/src/diplomacy.ts:132"));
}
c("every deal ends after 8 turns at most", "deal max turns", 8, R("diplomacy.maxTurns"));
c("a counteroffer for the usual 4 turns when it's asked for longer", "passage default turns", 4, R("diplomacy.passage.defaultTurns"));
c("Each bot makes at most one offer a turn, and you get at most one offer a turn from all of them together", "bot offers per turn / to you", [1, 1], both(R("diplomacy.bots.offersPerTurn"), R("diplomacy.bots.offersToYouPerTurn")));
c("when the gain is at least twice the penalty", "break gain", 2, R("diplomacy.bots.breakGain"));

// §21 Spies
c("(in Spend, next to the specialists): **8 gold**", "spy cost", 8, R("spies.cost"));
c("**1 gold a turn** while it's travelling", "spy upkeep away / at home", [1, 0], both(R("spies.upkeep"), R("spies.upkeepAtHome")));
c("You may have **up to 5**", "spies max", 5, R("spies.max"));
c("The others travel **2 territories** toward the province", "spy travel", 2, R("spies.travel"));
c("the fog lifts **2 territories** around it", "spy sight", 2, R("spies.sight"));
c("At most **3 spies a side** count in one province", "spies per province", 3, R("spies.maxPerProvince"));
c("| 3 (3 defenders against 1 spy) | **Fooled:**", "3 defenders v 1 spy", "fooled", calc(spyOutcome(3, 1), "packages/engine/src/spies.ts:197-198"));
c("Examples: 2 defenders against 1 spy: killed. 2 against 3: in. 3 against 2: killed. 1 against 2: in.", "2v1, 2v3, 3v2, 1v2", ["killed", "in", "killed", "in"], calc([spyOutcome(2, 1), spyOutcome(2, 3), spyOutcome(3, 2), spyOutcome(1, 2)], "packages/engine/src/spies.ts:197-198"));
c("| 1 | **Blocked:** they come home |", "1 defender left v 1 spy", "blocked", calc(spyOutcome(1, 1), "packages/engine/src/spies.ts:197-198"));
c("**The Captain** hires one spy when it has gold to spare (from turn 6, keeping 24 gold for troops)", "bot spies max / from turn / reserve", [1, 6, 24], both(R("spies.bots.max"), R("spies.bots.fromTurn"), R("spies.bots.reserve")));

// §24 Walls
c("a territory with **culture 5 and a fort** is walled", "wall culture / fort", [5, true], both(R("walls.culture"), R("walls.needsFort")));
c("(at any distance along it, Nate's call. `reach`)", "wall reach (null = any)", null, R("walls.reach"));
c("lends its **spare troops** (all but the 1 that holds its land. `lendAll`)", "lend all / garrison", [true, 1], both(R("walls.lendAll"), R("setup.minGarrison")));
c("three walled territories with 4 troops each, one attacked: **the attacker faces 10**", "defenders faced", 10, calc(4 + 2 * (4 - rules.setup.minGarrison), "rules.json walls.lendAll + setup.minGarrison (packages/engine/src/walls.ts wallDefenders)"));
c("`oneBattleATurn: false`", "one battle a turn", false, R("walls.oneBattleATurn"));
c("defends +10% for each other territory in its wall, with no cap", "stack per territory / cap", [0.1, null], both(R("walls.stackPerTerritory"), R("walls.stackMax")));
c("(a wall of 2: +10%, of 3: +20%, of 5: +40%, of 8: +70%.", "wall bonus at 2, 3, 5, 8", [0.1, 0.2, 0.4, 0.7], calc([2, 3, 5, 8].map((n) => Math.round((wallDefense(n) - 1) * 100) / 100), "packages/engine/src/combat.ts:68-75"));
c("+20% for 3 walled", "wall bonus at 3", 0.2, calc(Math.round((wallDefense(3) - 1) * 100) / 100, "packages/engine/src/combat.ts:68-75"));
{
  const defenders = 10 + 4 * (10 - rules.setup.minGarrison);
  const base = rules.terrain.plains.defenseMult * rules.buildings.fort.defenseMult * (1 + rules.culture.max * rules.culture.defensePerLevel);
  c("A wall of 5 with 10 troops in each takes about 81 attackers to break, not 58", "fewest attackers for a likely capture (plains): with / without the wall bonus", [81, 58], calc([fewestLikely(defenders, base * wallDefense(5)), fewestLikely(defenders, base)], "packages/engine/src/combat.ts:93-121 (captureLikely)"));
}
c("needs at most 18 gold more, session 20b's way", "build-up wall near", 18, P("leaders.steward.walls.near"));
c("Your Leader keeps 4 troops in walled land facing a rival", "wall garrison", 4, P("judgement.wallGarrison"));

// §25 Online
c("**3, 5 or 10 minutes, or long turns of 1, 8 or 24 hours**", "online timers (s)", [180, 300, 600, 3600, 28800, 86400], konst(TIMER, "ONLINE_TIMER_CHOICES"));
c("each of the ten House colours goes to one person at most", "people's House colours", 10, konst("apps/web/src/map/houses.ts", "PEOPLE_HOUSES"));
c("a big table has twenty Houses", "Houses in all", 20, calc((/export const HOUSES[^]*?\n\];/.exec(read("apps/web/src/map/houses.ts"))?.[0].match(/\{ name: "/g) ?? []).length, "apps/web/src/map/houses.ts:51-75 (HOUSES)"));
c("Rootholm seats up to 20", "Rootholm seats", 20, calc(seatsOf("rootholm"), "packages/content/src/bigTables.ts:41 (rootholm.json, big-tables.json, layout-versions.json)"));
c("random maps of 400 territories seat up to 16 and of 300 up to 12 (an archipelago 10)", "random 400 / 300 / archipelago seats", [16, 12, 10], calc([rp(400).max, rp(300).max, rp(400, "archipelago").max], `${RID}:67 (RANDOM_SEATS_NOW), random-maps.json version ${randomMaps.current} seats`), {
  note: "random map version 7 (34b) seated 400 up to 20 and 300 up to 16; version 8 (session 35) seats 300 up to 20 too",
});
c("Krakenmere up to 13", "Krakenmere seats", 13, calc(seatsOf("krakenmere"), "packages/content/src/bigTables.ts:41 + packages/content/data/maps/layout-versions.json (version 3 krakenmere.maxPlayers)"), {
  note: "layout version 3 (session 34b) adds a 14-player Krakenmere layout",
});
c("At most **10 people** at one table", "people per table", 10, konst("apps/web/src/host/roomCore.ts", "MAX_PEOPLE"));
c("The lobby suggests Conquest from 8 players.", "Conquest suggested from", 8, R("game.conquestSuggestedFromPlayers"));
c("ones you left, kept for a week", "finished kept (ms)", 7 * 24 * 3600 * 1000, konst("apps/web/server/api.ts", "FINISHED_KEPT_MS"));
c("**longest replay at the table plus 10 seconds**", "online grace (ms)", 10000, konst(LG, "ONLINE_GRACE_MS"));
c("your Leader runs the military on 80% of your income and your Steward the realm on 20%", "missed-turn leader share (steward gets 1 − 0.8)", "leaderShare = 0.8): { orders", code("packages/bots/src/delegateSeat.ts", "leaderShare = 0.8): { orders"));
c("**Three missed turns in a row (session 27):**", "takeover misses", 3, konst(LG, "TAKEOVER_MISSES"));
c("a note of your own if you like (120 characters at most)", "deal note max", 120, konst("apps/web/src/host/protocol.ts", "NOTE_MAX"));
c("you can make at most three offers to one person a turn", "offers per person", 3, konst(LG, "OFFERS_PER_PERSON"));
c("give it a name if you like (24 characters)", "group name max", 24, konst(CHAT, "CHAT_NAME_MAX"));
c("shows for 6 seconds at the top of the map", "chat popup (ms)", 6000, konst("apps/web/src/ui/chat/ChatBits.tsx", "POPUP_MS"));
c("300 characters at most, one every 2 seconds", "chat text max / gap (ms)", [300, 2000], both(konst(CHAT, "CHAT_TEXT_MAX"), konst(CHAT, "CHAT_GAP_MS")));
c("The game keeps a game's last 2,000 messages", "chat kept", 2000, konst(CHAT, "CHAT_MAX"));
c("Three reports a day, and a line once", "reports per day", 3, prop(SAFE, "SAFETY_LIMITS", "reportsPerDay"));
c("20 tables a day", "tables per day", 20, prop(SAFE, "SAFETY_LIMITS", "tablesPerDay"));
c("10 links looked up a minute from one address", "joins per minute", 10, prop(SAFE, "SAFETY_LIMITS", "joinsPerMinute"));
c("(more than 30 in 10 seconds)", "messages per window / window (ms)", [30, 10000], both(prop(SAFE, "SAFETY_LIMITS", "messagesPerWindow"), prop(SAFE, "SAFETY_LIMITS", "windowMs")));
c("Chat keeps its own limit of one message every 2 seconds", "chat gap (ms)", 2000, konst(CHAT, "CHAT_GAP_MS"));
c("at most one line from a bot to you a turn, two from all the bots, and the same bot at least three turns apart", "bot chat per bot / per turn / gap", [1, 2, 3], both(LN("chatPerBot"), LN("chatPerTurn"), LN("chatGap")));
c("A bot answers two of your lines a turn", "bot free answers", 2, LN("chatFree"));
c("**Give it 10% of income**, **20%**, or **Leave it**", "council budget choices 10% / 20%", "budget: { share: 0.1 } }, { label: COUNCIL_UI.share(20), budget: { share: 0.2 } }", code("apps/web/src/logic/council.ts", "budget: { share: 0.1 } }, { label: COUNCIL_UI.share(20), budget: { share: 0.2 } }"));
c("At most one question a turn, none in the first two turns, at least three turns apart, and the same kind of question at most once in ten turns", "council every / repeat", [3, 10], both(LN("councilEvery"), LN("councilRepeat")));
c("At most one question a turn, none in the first two turns", "no question before turn 2 has played", "turn >= 2 && !after.winner", code("apps/web/src/logic/council.ts", "turn >= 2 && !after.winner"));
c("**Email me when it's my turn in a long game** (1 hour turns or longer)", "long turn (s)", 3600, konst("apps/web/src/logic/longTurn.ts", "LONG_TURN_S"));
c("(\"Kit asks for a pause, 15 minutes at most. Agree?\")", "pause max (ms)", 15 * 60_000, konst(LG, "PAUSE_MAX_MS"));
c("The pause starts only if everyone agrees within a minute", "pause vote (ms)", 60_000, konst(LG, "PAUSE_VOTE_MS"));
c("Each player may start three pauses a game", "pauses each", 3, konst(LG, "PAUSES_EACH"));

// §26 Learn
{
  const dir = "packages/content/data/tutorials";
  const files = readdirSync(resolve(ROOT, dir)).filter((f) => f.endsWith(".json"));
  const kinds = files.map((f) => json(`${dir}/${f}`));
  c("**seven short lessons**", "lessons", 7, calc(kinds.filter((t: any) => t.kind === "tutorial").length, `${dir}/*.json (kind "tutorial")`));
  const siege = kinds.find((t: any) => t.kind === "scenario");
  c("(take Highmouth and all of Rush March from a Captain in 10 turns)", "Siege of Highmouth turns", 10, calc(siege?.goal?.turns, `${dir}/08-siege-of-highmouth.json goal.turns`));
}

// ---------- Not located (numbers in the doc with no fixed value in code to read) ----------

const notLocated: { quote: string; why: string }[] = [
  { quote: "In testing, fewer than 1 in 100 games got there.", why: "a simulator result, not a value in code" },
  { quote: "Embervale 4 in session 19. 13 more in 20b", why: "history of which layouts were replaced (14 in all), not checkable from the data" },
  { quote: "A custom one takes a few (the map 2, the bots 2 each, a rule 3", why: "tap counts (UI flow), not a value" },
  { quote: "On a phone: 4 taps for the shortest way, 5 for the full sweep.", why: "tap counts" },
  { quote: "without the guard, 14% of Marshals were knocked out on turn 1", why: "simulator result" },
  { quote: "It matches or beats a Marshal planning the same seat on 9 turns in 10.", why: "simulator result" },
  { quote: "about 100 a turn while finishing on Wyrmland, up to about 300 on Rootholm", why: "simulator observation (the engine's own cap is MAX_ORDERS 400, packages/engine/src/clean.ts:30)" },
  { quote: "from up to two steps away, where that's enough", why: "inside the finishing planner's logic, no named setting" },
  { quote: "each from the territory of yours next to it that can gather the most within 3 steps", why: "inside sweep.ts logic, no named setting" },
  { quote: "| **Hold here** |", why: "the command table's tap counts (3, 4, 4 + 1 a province, 5) are UI flow" },
  { quote: "since session 20d your Steward walls in about three games in four, from about turn 13", why: "simulator result" },
  { quote: "(Rootholm with 20: about 53 turns, half the games reach turn 60)", why: "simulator result" },
  { quote: "then \"and 12 more\"", why: "an example of the phone's Houses panel, depends on the table" },
  { quote: "Or jump in: a 4-player game on Embervale", why: "the line is built from the lobby's current map and bots (apps/web/src/ui/Lobby.tsx:356); its default table wasn't found as one constant" },
  { quote: "Send takes 3 taps", why: "tap count" },
  { quote: "(4 taps from opening the Players panel on a phone)", why: "tap count" },
  { quote: "about 5 minutes each", why: "lesson length is a design target, not a value" },
  { quote: "One spy about pays for itself.", why: "simulator result" },
];

// ---------- Report ----------

function docLine(quote: string): number {
  return DOC.findIndex((l) => l.includes(quote)) + 1;
}
const show = (v: unknown) => JSON.stringify(v);
function same(a: unknown, b: unknown, approx?: number): boolean {
  if (approx !== undefined && typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= approx * Math.max(Math.abs(a), Math.abs(b));
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i], approx));
  return show(a) === show(b);
}
function luckChoices(): number[] {
  const text = read("apps/web/src/logic/lobbyText.ts");
  const block = text.slice(text.indexOf("export const LUCK"), text.indexOf("];", text.indexOf("export const LUCK")));
  return [...block.matchAll(/value:\s*([\d.]+)/g)].map((m) => Number(m[1]));
}

const rows = claims.map((x) => {
  const line = docLine(x.quote);
  const ok = line > 0 && same(x.expected, x.actual.value, x.approx);
  return { line, ok, ...x };
});
rows.sort((a, b) => a.line - b.line);
const bad = rows.filter((r) => !r.ok);
const missing = rows.filter((r) => r.line === 0);

console.log(`Docs vs code: ${DOC_FILE} against the game's values`);
console.log(`Claims checked: ${rows.length}. OK: ${rows.length - bad.length}. Mismatches: ${bad.length - missing.length}. Quotes not found in the doc: ${missing.length}.`);
console.log("");
console.log("== Mismatches ==");
for (const r of bad.filter((r) => r.line > 0)) {
  console.log(`- doc:${r.line}  "${r.quote}"`);
  console.log(`    ${r.claim}: doc ${show(r.expected)}, code ${show(r.actual.value)}  (${r.actual.where})`);
  if (r.note) console.log(`    note: ${r.note}`);
}
if (missing.length) {
  console.log("");
  console.log("== Quotes not found in the doc (fix the script) ==");
  for (const r of missing) console.log(`- "${r.quote}"`);
}
console.log("");
console.log("== Not located in code ==");
for (const n of notLocated) console.log(`- doc:${docLine(n.quote) || "?"}  "${n.quote}": ${n.why}`);
console.log("");
console.log("== Every claim ==");
for (const r of rows) {
  console.log(`${r.ok ? "ok  " : "BAD "} doc:${String(r.line).padEnd(4)} ${r.claim}: doc ${show(r.expected)} | code ${show(r.actual.value)}  (${r.actual.where})${r.approx ? `  [within ${r.approx * 100}%]` : ""}`);
  console.log(`      "${r.quote}"`);
}
