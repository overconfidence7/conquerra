import type { MarshalJudgement, Personality, SpecialistType } from "@conquerra/content";
import { expectBattle, fewestToTake, hardCap, investCost, isRecruitSiteIn, leaderAt, passageFor, type GameContext, type Order, type PlayerId, type PlayerView, type ReplayEvent, type TerritoryId } from "@conquerra/engine";
import { BREAKTHROUGH_MARGIN, chainOn, readBoard, type Board, type CaptainOptions } from "../board";
import { captainSpoils, missionPull, missionSpend, spoilsOrder } from "../cards";
import { respectDeals, withoutDeals } from "../diplomacy";
import { captainSpies } from "../spies";
import { marshalData } from "@conquerra/content";
import { startingStewardShare } from "@conquerra/engine";
import { planFinish, remnantRivals } from "./finish";
import { planSweep, type Goes } from "./sweep";
import { planHomeSweep } from "./home";
import { likelyLength, planSteward } from "./steward";
import { think, type Insight } from "./judge";
import type { MarshalMemory } from "./memory";
import { marshalBreaks } from "./talk";
import { knownCtx, provinceOpen } from "../known";

/**
 * What the Marshal's planner is asked to plan (session 17; session 18's leaders call it with a scope and a purse):
 *  - the whole realm (a Marshal bot's turn);
 *  - one army: the stack in `at` (its attack and the chain on from it, or where it marches);
 *  - one front: every army on our land facing `rival` (their attacks and chains);
 *  - the realm's building: spending only (troops, buildings, culture, specialists, spies).
 */
export type MarshalScope =
  | { kind: "realm" }
  | { kind: "army"; at: TerritoryId }
  | { kind: "front"; rival: PlayerId }
  | { kind: "build" }
  /** A leader's command (session 18): the armies and places it covers, what it may buy, what it's after (leaders.ts). */
  | { kind: "leader"; steer: Steer };

/**
 * How a leader's command steers the Marshal's planner (session 18): which armies it commands, what it may buy, what
 * it goes after, and how carefully. Everything else is the Marshal's own judgement (what wins).
 */
export interface Steer {
  /** Our territories whose armies it commands (others' troops stay put; recruits it buys anywhere are its own). */
  commands(t: TerritoryId): boolean;
  /** What it may buy from its purse: troops, specialists, and a barracks where it has nowhere to recruit. */
  buys: { troops: boolean; specialists: boolean; barracks: boolean };
  /** Where it may recruit (default: where it commands; with none there, the recruit site nearest its armies). */
  recruitAt?(t: TerritoryId): boolean;
  /** What taking `t` is worth to this command (null: not a target). `base` is the Marshal's own value. */
  aim?(t: TerritoryId, base: number): number | null;
  /** Contested land (`t` faces a rival army): it only goes where what arrives would hold, and keeps honest garrisons. */
  careful?(t: TerritoryId): boolean;
  /** Where its reinforcements may go (default: anywhere). */
  goal?(t: TerritoryId): boolean;
  /** It may use your Leader's Seize the Initiative and Lie in Wait (your own Leader's commands only). */
  timing: boolean;
  /** It keeps the capital guard (session 19): a command over the whole realm (Run the military) does; narrower ones don't. */
  guardsCapital?: boolean;
  /** Session 20: the rivals it finishes off (default: any rival down to a handful). */
  finishes?(rival: PlayerId): boolean;
  /** Session 20: Clean up (every rival is one to finish; Run the military does it unasked from `rules.leaders.cleanUpShare`). */
  cleanUp?: boolean;
  /** Session 20c: the Leader that goes with this command's main effort (where it stands, and what an order carrying it says). */
  rider?: { at: TerritoryId; goes: Goes } | null;
}

export interface MarshalRequest {
  ctx: GameContext;
  view: PlayerView;
  personality: Personality;
  judgement: MarshalJudgement;
  memory: MarshalMemory;
  lastTurn?: readonly ReplayEvent[];
  /** What to plan (the whole realm by default). */
  scope?: MarshalScope;
  /** Gold it may spend (the treasury by default; a leader's purse for a leader's command). */
  purse?: number;
  /** Already worked out this turn (several leaders of one player share one look at the board). */
  insight?: { insight: Insight; memory: MarshalMemory };
}

export interface MarshalPlan {
  orders: Order[];
  /** Session 20: the rivals it's finishing off this turn (with the land it knows they hold), for the Leaders panel. */
  finishing: { rival: PlayerId; land: number }[];
  /** Session 20: where it guesses a rival army will strike next and a fort would help (for the Steward). */
  fortsWanted: TerritoryId[];
  /** Session 20: gold it keeps in its purse, and what for (a leader never keeps gold without a reason it can name). */
  saving: { gold: number; for: "barracks"; at: TerritoryId | null } | null;
  /** Session 20c: the Leader already goes with the main effort (the finish's mass and sweep), so nobody else moves it. */
  leaderPlaced: boolean;
  /** The memory to keep for next turn (this turn taken in). */
  memory: MarshalMemory;
  insight: Insight;
}

/** Where each order came from, so a scope can keep just its part: spending, or an army (the territory it set out from). */
type Source = { spend: true } | { army: TerritoryId; first?: true };

/** The Captain's own settings the Marshal shares (its priorities 1 to 9 all on). */
const BASE: CaptainOptions = { chainMargin: 1.25 };

/** A rival's land in a joint war we're part of is worth this much more (we actually attack). */
const WAR_PULL = 1.6;
/** The runaway leader's land is worth this much more to every Marshal (on top of the Captain's priority 8). */
const LEADER_PULL = 1.4;
/** A leader's recruit whose site is lost tries this many other sites (the engine follows up to 5 fallbacks; the Marshal one, as before). */
const RECRUIT_FALLBACKS = 4;
/** One-front play: a rival that isn't the main target is worth this much (it still takes cheap land). */
const OFF_FRONT = 0.45;

/**
 * Session 33: a personality as it plays in this game. Under blackout fog its `blackout` values (content: attack, defend,
 * build) take the place of its own; with standard fog (or none set) it's exactly itself, the same object.
 */
export function forFog(P: Personality, view: Pick<PlayerView, "settings">): Personality {
  const B = view.settings.fog === "blackout" ? P.blackout : undefined;
  return B ? { ...P, attack: { ...P.attack, ...B.attack }, defend: { ...P.defend, ...B.defend }, build: { ...P.build, ...B.build } } : P;
}

/**
 * The Marshal (session 17): the hard level. It reads the board like the Captain (`readBoard`), with its own estimate of
 * land it can't see and its own runaway rule (memory.ts, judge.ts), and plays the Captain's priorities in its
 * personality's style: how far it chains, what it keeps back, what it builds, when it strikes, whom it hits. Every
 * personality plays by the same rules and gold. It only ever reads its own view, its memory and what it watched.
 */
export function planMarshal(req: MarshalRequest): MarshalPlan {
  const { judgement, lastTurn } = req;
  // (Session 33: under blackout, the personality's blackout values; the one place they're read.)
  const P = forFog(req.personality, req.view);
  const ctx = knownCtx(req.ctx, req.view);
  const { insight, memory } = req.insight ?? think(ctx, req.view, judgement, req.memory, lastTurn);
  const scope = req.scope ?? { kind: "realm" };
  // Deals: it keeps its word unless breaking a handshake deal clearly pays, by its own measure (the Schemer's is lower).
  const breaks = scope.kind === "realm" ? marshalBreaks(ctx, req.view, P, insight, lastTurn) : [];
  const view = withoutDeals(req.view, breaks.map((o) => (o.kind === "break" ? o.deal : "")));
  const sources = new Map<string, Source>();
  const steer = scope.kind === "leader" ? scope.steer : undefined;
  const finishing: MarshalPlan["finishing"] = [];
  const saving: { v: MarshalPlan["saving"] } = { v: null };
  const fortsWanted: TerritoryId[] = [];
  const placed = { v: false };
  const moves = planMoves(ctx, view, P, judgement, insight, lastTurn, req.purse ?? view.me.gold, sources, steer, finishing, saving, fortsWanted, placed);
  let kept = steer ? moves : moves.filter((o) => inScope(scope, sources.get(o.id), view, ctx));
  if (!steer && scope.kind === "realm") {
    // Its own Leader goes with the main attack out of where it stands (session 19, as your leaders' does).
    const at = judgement.leaderGoes && view.turn >= (judgement.leaderGoesFrom ?? 0) ? leaderAt(view.me, { kind: "leader", of: view.me.id }) : null;
    if (at && !placed.v) kept = carryLeader(kept, at, { withLeader: true }, null);
    // The leaders it captured go with its armies too (session 20c): on the biggest move out of where each stands.
    if (judgement.carryCaptured) for (const g of view.me.captured) kept = carryLeader(kept, g.territory, { withGeneral: g.of }, null);
    if (judgement.queue === "armies") kept = armiesFirst(kept, sources);
  }
  // Strikes that are ready before anyone can move (finishing a rival, session 20) go first of all.
  const first = (o: Order) => { const src = sources.get(o.id); return !!src && "army" in src && !!src.first; };
  kept = [...kept.filter(first), ...kept.filter((o) => !first(o))];
  return { orders: [...breaks, ...respectDeals(ctx, view, kept)], memory, insight, finishing, saving: saving.v, fortsWanted, leaderPlaced: placed.v };
}

/** Troops first (the Spoils, recruits), then the armies' moves, then everything else it buys (session 19). */
function armiesFirst(orders: Order[], sources: Map<string, Source>): Order[] {
  const rank = (o: Order) => (o.kind === "spoils" || o.kind === "recruit" ? 0 : sources.get(o.id) && "army" in sources.get(o.id)! ? 1 : 2);
  return orders.map((o, i) => ({ o, i })).sort((a, b) => rank(a.o) - rank(b.o) || a.i - b.i).map((x) => x.o);
}

/**
 * The leader goes with its army's main move (its own Leader adds +20%): the biggest attack out of where it stands (or,
 * `toward` a target, the one that gets closest), and on through that attack's chain. With no attack, a march carrying
 * most of the army takes it along. (Your leaders, session 18; the Marshal's own Leader, session 19.)
 */
export function carryLeader(orders: Order[], at: TerritoryId, goes: Partial<Order>, toward: Map<TerritoryId, number> | null): Order[] {
  const moves = orders.filter((o): o is Extract<Order, { kind: "move" }> => o.kind === "move" && o.from === at);
  if (!moves.length) return orders;
  const size = (o: Extract<Order, { kind: "move" }>) => (typeof o.troops === "number" ? o.troops : 1e6);
  const main = [...moves].sort((x, y) => (toward ? (toward.get(x.to) ?? 0) - (toward.get(y.to) ?? 0) : 0) || size(y) - size(x) || (x.to < y.to ? -1 : 1))[0]!;
  const along = new Set<string>([main.id]);
  let head = main.to;
  for (const o of orders) if (o.kind === "move" && o.from === head && o.troops === "all") (along.add(o.id), (head = o.to));
  return orders.map((o) => (along.has(o.id) ? ({ ...o, ...goes } as Order) : o));
}

function inScope(scope: MarshalScope, src: Source | undefined, view: PlayerView, ctx: GameContext): boolean {
  if (scope.kind === "realm" || scope.kind === "leader") return true;
  if (!src) return false;
  if (scope.kind === "build") return "spend" in src;
  if ("spend" in src) return false;
  if (scope.kind === "army") return src.army === scope.at;
  // A front: the army sets out from our land next to the rival's (as far as we know).
  const nbs = ctx.map.borders.flatMap((b) => (b.a === src.army ? [b.b] : b.b === src.army ? [b.a] : []));
  return nbs.some((t) => {
    const v = view.territories[t];
    return (v?.detail === "full" ? v.owner : v?.lastSeen?.owner) === scope.rival;
  });
}

/**
 * The Marshal's board: the Captain's reading, with its own runaway. Whom to attack and who's nearly beaten are judged
 * on the land it sees and remembers (a knocked-out player's going to whoever knocked them out), as the Captain does:
 * giving land it can't see to its neighbours made them look bigger than they are and cost it games (Part 2's tests);
 * that estimate is only for spotting a runaway leader.
 */
export function marshalBoard(ctx: GameContext, view: PlayerView, insight: Insight, lastTurn?: readonly ReplayEvent[], leaders = false): Board | null {
  ctx = knownCtx(ctx, view);
  // (Session 33: your leaders' boards take their own scout's drive, `explore.leaders`.)
  return readBoard(ctx, view, BASE, lastTurn, { knownLand: insight.known, runaway: insight.runaway, ...(leaders ? { explore: marshalData.explore.leaders.weight } : {}) });
}

function planMoves(
  ctx: GameContext,
  view: PlayerView,
  P: Personality,
  J: MarshalJudgement,
  insight: Insight,
  lastTurn: readonly ReplayEvent[] | undefined,
  purse: number,
  sources: Map<string, Source>,
  steer?: Steer,
  finishing: MarshalPlan["finishing"] = [],
  saving: { v: MarshalPlan["saving"] } = { v: null },
  fortsWanted: TerritoryId[] = [],
  placed: { v: boolean } = { v: false },
): Order[] {
  ctx = knownCtx(ctx, view);
  const b = marshalBoard(ctx, view, insight, lastTurn, !!steer);
  if (!b) return [];
  const { rules, idx, me, garrison, seen, owned, rivalAt, troopsAt, specsAt, mine, crossing, isFrontier, frontier, enemyPressure, biggestEnemyNear } = b;
  const { endgame, raider, runaway, shieldsLeader, facesRival, facesRaider, holdNeed, chokeHolder, capital, capThreatened, needFor } = b;
  const D = { ...P.defend, frontGarrison: P.defend.frontGarrison * (J.garrisonScale ?? 1) }, B = P.build;
  const crowdedTable = b.size / Math.max(1, view.players.length) <= (rules.leaders.crowdedTerritories ?? 12);
  // Reading the border (hold what matters, session 20): on roomy tables, unless it says crowded ones too; and not
  // while it cleans up (75% of the map: finishing the game comes first).
  const cleaningUp = !!steer?.cleanUp || mine.length >= rules.leaders.cleanUpShare * b.size;
  if (J.anticipate && ((crowdedTable && !J.anticipate.crowded) || cleaningUp)) J = { ...J, anticipate: undefined };
  const lean = !!J.crowdedLean && crowdedTable && !steer;
  // The opening: every Marshal expands at least this hard for the first few turns (what the sims found wins).
  const o = J.opening && view.turn <= J.opening.turns ? J.opening : null;
  // And all game, every Marshal attacks at least as hard as the shared floor (what the sims found wins).
  const floor = (a: Personality["attack"], f: { chainMargin: number; sendShare: number; maxHops: number; followThroughSpare: number } | null | undefined) =>
    f ? { ...a, chainMargin: Math.min(a.chainMargin, f.chainMargin), sendShare: Math.max(a.sendShare, f.sendShare), maxHops: Math.max(a.maxHops, f.maxHops), followThroughSpare: Math.min(a.followThroughSpare, f.followThroughSpare) } : a;
  const A = floor(floor(P.attack, J.attackFloor), o);
  /** Building for the long run waits until the opening's over, if the shared judgement says so. */
  const longRun = view.turn >= (J.buildFrom ?? 0) && !lean;
  const orders: Order[] = [];
  let n = 0;
  const id = () => `${me.id}-t${view.turn}-m${n++}`;
  const spend = (o: Order) => (orders.push(o), sources.set(o.id, { spend: true }));
  const army = (o: Order, from: TerritoryId, first?: boolean) => (orders.push(o), sources.set(o.id, first ? { army: from, first: true } : { army: from }));
  const calm = A.strikeTurn > 0 && view.turn < A.strikeTurn && !capThreatened;

  // ---------- Whom it's after ----------
  // Its main target: the runaway leader if it borders it, a joint war's target it borders, a rival raiding it, the
  // Captain's focus; for a one-front personality (once it strikes), the rival it faces that's easiest to beat.
  const facingTroops = (r: PlayerId) => b.facing.get(r) ?? 0;
  const oursFacing = (r: PlayerId) => frontier.filter((t) => facesRival(t, r)).reduce((a, t) => a + troopsAt(t), 0);
  const warTarget = [...insight.warTargets].find((r) => b.facing.has(r)) ?? null;
  let main: PlayerId | null = runaway && b.facing.has(runaway) ? runaway : warTarget ?? raider ?? b.focus;
  const atPeace = (r: PlayerId) => view.deals.some((d) => (d.kind === "truce" || d.kind === "war") && ((d.a === me.id && d.b === r) || (d.b === me.id && d.a === r)));
  if (!main && A.oneFront && !calm)
    main =
      [...b.facing.keys()]
        .filter((r) => !shieldsLeader.has(r) && !atPeace(r))
        .sort((x, y) => oursFacing(y) / Math.max(1, facingTroops(y)) - oursFacing(x) / Math.max(1, facingTroops(x)) || (x < y ? -1 : 1))[0] ?? null;
  const facesMain = (t: TerritoryId) => !!main && facesRival(t, main);
  /** One spearhead on the main front (one-front play, and the endgame): where the main rival's armies are weakest. */
  const opposition = (t: TerritoryId) => idx.neighbors.get(t)!.reduce((m, x) => (rivalAt(x) === main ? Math.max(m, troopsAt(x)) : m), 0);
  const spearhead = main && (A.oneFront || endgame) && !calm ? (frontier.filter(facesMain).sort((x, y) => opposition(x) - opposition(y) || (x < y ? -1 : 1))[0] ?? null) : null;
  // Whole provinces (Nate): what each province is missing, and the land of the ones it holds whole.
  const provinceOf = (t: TerritoryId) => idx.byId.get(t)!.province;
  const missing = (prov: string) => (idx.provinceMembers.get(prov) ?? []).filter((m) => !owned(m)).length + (provinceOpen(ctx.map, prov) ? 1 : 0);
  const whole = (t: TerritoryId) => owned(t) && missing(provinceOf(t)) === 0;
  const bonusOf = new Map(ctx.map.provinces.map((p) => [p.id, p.bonus]));
  const value = (t: TerritoryId) => {
    let v = b.valueOf(t);
    if (J.provinceDrive && !owned(t)) {
      const left = missing(provinceOf(t)) - 1;
      if (left <= 2) v += (J.provinceDrive * (bonusOf.get(provinceOf(t)) ?? 0) * (3 - left)) / 3;
    }
    const owner = b.look(t).owner;
    if (owner && owner !== me.id) {
      if (owner === runaway) v *= J.pull?.leader ?? LEADER_PULL;
      if (insight.warTargets.has(owner)) v *= J.pull?.war ?? WAR_PULL;
      if (A.vulture && insight.fought.has(owner)) v *= 1 + A.vulture * 0.5;
      if (A.oneFront && main && owner !== main && !calm) v *= OFF_FRONT;
    }
    if (threatens.has(t)) v *= 1 + J.counter!.strike;
    if (region?.has(provinceOf(t))) v *= J.region!.pull;
    return v;
  };

  // ---------- The best region (session 20, a one-change test) ----------
  let region: Set<string> | null = null;
  if (J.region && !steer && mine.length >= J.region.from * b.size) {
    const near = new Map<string, Set<string>>();
    for (const bd of ctx.map.borders) {
      const pa = provinceOf(bd.a), pb = provinceOf(bd.b);
      if (pa === pb) continue;
      (near.get(pa) ?? near.set(pa, new Set()).get(pa)!).add(pb);
      (near.get(pb) ?? near.set(pb, new Set()).get(pb)!).add(pa);
    }
    let best: { set: Set<string>; score: number; id: string } | null = null;
    for (const p of ctx.map.provinces) {
      const members = idx.provinceMembers.get(p.id) ?? [];
      if (!members.some(owned)) continue;
      const set = new Set([p.id, ...(near.get(p.id) ?? [])]);
      let score = 0;
      for (const q of set) {
        score += bonusOf.get(q) ?? 0;
        for (const t of idx.provinceMembers.get(q) ?? []) score += rules.terrain[idx.byId.get(t)!.terrain].income + (owned(t) ? 0.5 : 0) - (rivalAt(t) ? troopsAt(t) * 0.1 : 0);
      }
      if (!best || score > best.score || (score === best.score && p.id < best.id)) best = { set, score, id: p.id };
    }
    region = best?.set ?? null;
  }
  const inRegion = (t: TerritoryId) => !region || region.has(provinceOf(t));

  // ---------- Anticipate and counter (session 20, Nate) ----------
  // Each rival army it can see next to its land: where would it strike next? (The territory of ours it would most
  // likely take, worth the most for the fewest troops: what a person would guess.) Only from what it sees.
  /** Our territory -> the biggest rival army we guess will strike it next. */
  const predicted = new Map<TerritoryId, number>();
  /** Rival armies we guess will strike next (striking them first is worth more). */
  const threatens = new Set<TerritoryId>();
  if (J.counter)
    for (const x of idx.ids) {
      const r = rivalAt(x);
      if (!r || atPeace(r) || troopsAt(x) < J.counter.minArmy) continue;
      const attackers = troopsAt(x) - garrison;
      let best: { t: TerritoryId; score: number } | null = null;
      for (const t of idx.neighbors.get(x)!) {
        if (!owned(t)) continue;
        const v = seen(t)!;
        const takes = expectBattle(rules, {
          attackers, attackerSpecialists: seen(x)!.specialists.map((s) => s.type), attackerLeader: seen(x)!.leaders.includes(r), defenders: b.wallDefend(t) ?? v.troops, defenderSpecialists: v.specialists.map((s) => s.type),
          defenderLeader: v.leaders.includes(me.id), terrain: idx.byId.get(t)!.terrain, building: v.building, culture: v.culture, wallSize: b.wallSize(t), border: b.border(x, t), luck: view.settings.luck,
        }).captureLikely;
        if (!takes) continue;
        const score = (b.valueOf(t) + (t === capital ? 10 : 0)) / Math.max(1, v.troops);
        if (!best || score > best.score || (score === best.score && t < best.t)) best = { t, score };
      }
      if (!best) continue;
      predicted.set(best.t, Math.max(predicted.get(best.t) ?? 0, troopsAt(x)));
      threatens.add(x);
    }

  // ---------- Whom it finishes off (session 20) ----------
  // A rival down to a handful of territories (or, cleaning up, every rival): it goes and ends them.
  const cleanUp = !!steer?.cleanUp || mine.length >= rules.leaders.cleanUpShare * b.size;
  // (Not in the opening, unless it's cleaning up: early on every rival is small, and the opening plays as before.
  // Cleaning up, session 20d: every rival is one to finish, even one that borders whoever it reads as running away;
  // holding 75% of the map, nobody is shielding anyone from us.)
  const toFinish = J.finish && !calm && (cleanUp || view.turn > (J.opening?.turns ?? 0))
    ? remnantRivals(b, rules.leaders.finish, cleanUp, steer ? (J.sweep?.fog ?? 2) : null).filter((r) => !atPeace(r) && (cleanUp || !shieldsLeader.has(r)) && (steer?.finishes ? steer.finishes(r) : !steer?.aim || idx.ids.some((t) => b.look0(t) === r && steer.aim!(t, 1) !== null)))
    : [];
  /** How far each of our territories is from their land, through our own (for recruiting near them). */
  const toRemnant = new Map<TerritoryId, number>();
  if (toFinish.length) {
    const q = mine.filter((t) => idx.neighbors.get(t)!.some((x) => toFinish.includes(b.look0(x) ?? "")));
    for (const t of q) toRemnant.set(t, 0);
    for (let h = 0; h < q.length; h++)
      for (const nb of idx.neighbors.get(q[h]!)!)
        if (owned(nb) && !toRemnant.has(nb)) (toRemnant.set(nb, toRemnant.get(q[h]!)! + 1), q.push(nb));
  }

  // ---------- Spending ----------
  // A leader spends its own purse (session 18); the realm's planner, the treasury.
  let gold = steer ? purse : Math.min(purse, me.gold);
  const troopCost = rules.troops.cost;
  const building = (t: TerritoryId) => !!seen(t)!.building || !!seen(t)!.construction;
  // Spoils and missions are yours, not a leader's.
  const turnIn = steer ? null : spoilsOrder(view, id, captainSpoils(b));
  if (turnIn) spend(turnIn);
  const errand = steer ? null : missionSpend(b, gold);
  if (errand) {
    spend(errand.kind === "fort" ? { id: id(), kind: "build", territory: errand.territory, building: "fort" } : { id: id(), kind: "invest", territory: errand.territory });
    gold -= errand.cost;
  }

  // Building like the Steward (session 20): a share of the treasury goes to what "Run the realm" would buy, in its own
  // style (the Turtle and the Merchant more, the Blitzer least), in place of its own markets and culture.
  // (Not while it cleans up: buildings would pay back after the game's over.)
  const realmShare = !steer && J.realm && B.realm && (J.realmCrowded || !crowdedTable) && !cleaningUp ? Math.min(1, B.realm * startingStewardShare(rules, b.size, view.players.length)) : 0;
  if (realmShare > 0) {
    const asked = new Set([...predicted.keys()].filter((t) => holdNeed(t) > troopsAt(t)));
    if (region) for (const t of frontier) if (inRegion(t) && idx.neighbors.get(t)!.some((x) => !inRegion(x) && rivalAt(x))) asked.add(t);
    const taken = new Set<TerritoryId>();
    const budget = Math.floor(gold * realmShare);
    // (Session 23: with `realmPlan`, the Steward's plan, its Leader's province walled too; the Turtle keeps its forts first.)
    const lesson = !!J.lesson && P.id !== "turtle";
    const plan = J.realmPlan ? { planned: true, leaderAt: me.leader.alive ? me.leader.territory : null, lesson } : { lesson };
    const RP = typeof J.realmPlan === "object" ? J.realmPlan : null;
    const S = marshalData.leaders.steward;
    const cfg = RP && S.plan ? { ...S, plan: { ...S.plan, rush: RP.rush, steady: RP.steady } } : S;
    for (const o of planSteward(b, cfg, { kind: "realm" }, budget, id, taken, hardCap(rules, view.settings) ?? Infinity, asked, null, B.walls, plan)) {
      spend(o);
      gold -= o.kind === "build" ? rules.buildings[o.building].cost : o.kind === "invest" ? (investCost(rules, seen(o.territory)!.culture) ?? 0) : 0;
      if (o.kind === "recruit" && typeof o.count === "number") gold -= o.count * troopCost;
    }
  }

  // Forts: the Captain's (its threatened capital, a choke point facing a rival army), plus the personality's own on
  // fronts facing a big enough army, up to its number of forts on the frontier.
  const fortsUp = frontier.filter((t) => seen(t)!.building === "fort" || seen(t)!.construction?.building === "fort").length;
  const fortSpots = [
    ...(capThreatened && capital ? [capital] : []),
    ...frontier.filter((t) => chokeHolder(t) && biggestEnemyNear(t) >= 4),
    ...(B.fortAt > 0 && fortsUp < B.forts && longRun ? frontier.filter((t) => biggestEnemyNear(t) >= B.fortAt) : []),
    // Reading the border (Nate): a fort where a province held whole (or the capital) faces an army it can't hold off.
    ...(J.anticipate?.fort ? frontier.filter((t) => (whole(t) || t === capital) && biggestEnemyNear(t) >= 5 && holdNeed(t) > troopsAt(t)) : []),
  ].filter((t) => !building(t));
  const fortBuilding = mine.some((t) => seen(t)!.construction?.building === "fort") || errand?.kind === "fort";
  const fortAt = fortSpots.sort((a, c) => (a === capital ? -1 : c === capital ? 1 : 0) || biggestEnemyNear(c) - biggestEnemyNear(a) || (a < c ? -1 : 1))[0];
  // (Forts are the Steward's, not a military leader's.)
  const buyFort = () => {
    if (!steer && fortAt && (!fortBuilding || B.fortAt > 0 || J.anticipate?.fort) && gold >= rules.buildings.fort.cost + troopCost * 3) {
      spend({ id: id(), kind: "build", territory: fortAt, building: "fort" });
      gold -= rules.buildings.fort.cost;
    }
  };
  // The Merchant's lesson (session 23): a fort that isn't urgent (its capital threatened, or a rival army next door that
  // could take the land) waits behind a market that pays for itself. The Turtle keeps its forts first.
  const fortWaits = !!J.lesson && !steer && !realmShare && P.id !== "turtle" && !!fortAt && !(fortAt === capital && capThreatened) && holdNeed(fortAt) <= troopsAt(fortAt);
  if (!fortWaits) buyFort();

  // Barracks, recruit and hire sites: as the Captain. A leader recruits where it commands (else the site nearest its armies).
  const anySite = mine.filter((t) => isRecruitSiteIn(ctx, view, t));
  const recruitSites = steer ? leaderSites(b, anySite, steer) : anySite;
  const hireSite = (t: TerritoryId) => t === me.capital || seen(t)?.building === "barracks";
  const frontRank = (t: TerritoryId) => (facesRaider(t) ? 2000 : 0) + (facesMain(t) ? 1000 : 0) + (t === spearhead ? 500 : 0) + enemyPressure(t);
  const hotFront = [...frontier].sort((a, c) => frontRank(c) - frontRank(a) || (a < c ? -1 : 1))[0];
  const nearSite = (t: TerritoryId) => recruitSites.some((r) => r === t || idx.neighbors.get(t)!.includes(r));
  const barracksBuilding = mine.some((t) => seen(t)!.construction?.building === "barracks");
  const homeless = !recruitSites.length && !barracksBuilding;
  const commandsHere = (t: TerritoryId) => !steer || steer.commands(t);
  const shelter = homeless ? [...mine].filter((t) => !building(t) && commandsHere(t)).sort((a, c) => enemyPressure(a) - enemyPressure(c) || troopsAt(c) - troopsAt(a) || (a < c ? -1 : 1))[0] : undefined;
  if (steer && !steer.buys.barracks) {
    // (No building for this leader.)
  } else if (steer) {
    // A leader with nowhere of its own to recruit puts a barracks at its hottest front, if the purse allows and troops are left after.
    const own = recruitSites.some((t) => steer.commands(t));
    const spot = frontier.filter((t) => steer.commands(t) && !building(t)).sort((a, c) => frontRank(c) - frontRank(a) || (a < c ? -1 : 1))[0];
    // (With nowhere at all to recruit, session 20d, it builds one as soon as it can pay for it: the gold couldn't buy troops anyway.)
    if (!own && !barracksBuilding && spot && gold >= rules.buildings.barracks.cost + (recruitSites.length ? troopCost * 4 : 0)) {
      spend({ id: id(), kind: "build", territory: spot, building: "barracks" });
      gold -= rules.buildings.barracks.cost;
      if (!recruitSites.length && gold >= troopCost) saving.v = { gold, for: "barracks", at: spot };
    } else if (!recruitSites.length && gold >= troopCost) saving.v = { gold, for: "barracks", at: mine.find((t) => seen(t)!.construction?.building === "barracks") ?? spot ?? null };
  } else if (shelter && gold >= rules.buildings.barracks.cost) {
    spend({ id: id(), kind: "build", territory: shelter, building: "barracks" });
    gold -= rules.buildings.barracks.cost;
  } else if (hotFront && !nearSite(hotFront) && !barracksBuilding && mine.length >= 5 && !building(hotFront) && gold >= rules.buildings.barracks.cost + troopCost * 4) {
    spend({ id: id(), kind: "build", territory: hotFront, building: "barracks" });
    gold -= rules.buildings.barracks.cost;
  }

  // Markets on safe land (no rival next to it as far as it knows), up to its number, keeping gold for troops.
  const quiet = (t: TerritoryId) => idx.neighbors.get(t)!.every((x) => owned(x) || b.look0(x) === null);
  const markets = mine.filter((t) => seen(t)!.building === "market" || seen(t)!.construction?.building === "market").length;
  // (With the lesson, session 23: only a market that pays for itself before the game is likely to end.)
  const L = J.lesson ? marshalData.leaders.steward.lesson : undefined;
  const pays = !L || rules.buildings.market.buildTurns + rules.buildings.market.cost / rules.buildings.market.income + L.spare <= likelyLength(L.lengths, b.size) - view.turn;
  if (!steer && !realmShare && view.turn >= B.marketsFrom && longRun && markets < B.markets && !capThreatened && pays) {
    const spot = mine.filter((t) => !building(t) && quiet(t)).sort((a, c) => Number(isFrontier(a)) - Number(isFrontier(c)) || (a < c ? -1 : 1))[0];
    if (spot && gold >= rules.buildings.market.cost + troopCost * B.marketReserve) {
      spend({ id: id(), kind: "build", territory: spot, building: "market" });
      gold -= rules.buildings.market.cost;
    }
  }
  if (fortWaits) buyFort();

  // Specialists: as the Captain.
  const byFront = (a: TerritoryId, c: TerritoryId) => Number(isFrontier(c)) - Number(isFrontier(a)) || frontRank(c) - frontRank(a) || (a < c ? -1 : 1);
  const site = steer ? (steer.buys.troops ? [...recruitSites].sort(byFront)[0] : undefined) : capThreatened ? capital! : [...recruitSites].sort(byFront)[0];
  const hireAt = site && hireSite(site) ? site : recruitSites.filter(hireSite).sort(byFront)[0];
  if (hireAt && (!steer || steer.buys.specialists)) {
    const here = seen(hireAt)!;
    const room = rules.specialists.maxPerArmy - here.specialists.length;
    const has = (t: SpecialistType) => here.specialists.some((s) => s.type === t);
    const provinceCulture = (idx.provinceMembers.get(idx.byId.get(hireAt)!.province) ?? []).filter(owned).reduce((a, t) => a + seen(t)!.culture, 0);
    const unlocked = (t: SpecialistType) => rules.specialists[t].cultureRequired <= provinceCulture;
    const fortAhead = idx.neighbors.get(hireAt)!.some((x) => rivalAt(x) && seen(x)!.building === "fort");
    const rough = rules.specialists.rangers.terrains;
    const roughFront = idx.neighbors.get(hireAt)!.some((x) => !!rivalAt(x) && rough.includes(idx.byId.get(x)!.terrain) && troopsAt(x) >= 3);
    let want: SpecialistType | null = null;
    // Session 32, blackout: early on, with most of the map still cloud, Scouts first (vision +1: the army sees further,
    // so its chains can go further), unless an army of ours has them already. Never with standard fog.
    const X = steer ? marshalData.explore.leaders : marshalData.explore;
    const scouting = b.cloudShare > 0 && b.cloudShare >= X.scoutCloud && view.turn <= X.scoutTurn && unlocked("scouts") && !mine.some((t) => seen(t)!.specialists.some((s) => s.type === "scouts"));
    if (scouting) want = "scouts";
    else if (fortAhead && !has("siege") && unlocked("siege")) want = "siege";
    else if (roughFront && !has("rangers") && unlocked("rangers") && here.troops >= 8) want = "rangers";
    else if (!has("standardBearer") && unlocked("standardBearer") && here.troops >= 20) want = "standardBearer";
    else if (unlocked("healers") && !has("healers") && here.troops >= 15) want = "healers";
    // (No cavalry on a whim, as the Captain hires it: session 19 found it cost the Marshal about 3 points in 10.)
    if (want && room > 0 && gold >= rules.specialists[want].cost + troopCost * 4) {
      spend({ id: id(), kind: "hire", territory: hireAt, specialist: want });
      gold -= rules.specialists[want].cost;
    }
  }

  // Culture: where it means to hold (its capital and choke points facing a rival, with enough troops there for the
  // bonus to pay), from its turn and keeping its reserve; a culture-minded personality also raises safe land.
  // (Culture is the Steward's, not a military leader's.)
  if (!steer && !realmShare && !lean && view.turn >= B.cultureFrom) {
    const worth = (t: TerritoryId) => {
      const cost = investCost(rules, seen(t)!.culture);
      return cost !== null && troopsAt(t) * rules.culture.defensePerLevel * 4 >= cost / troopCost;
    };
    const shortAtFront = mine.some((t) => chokeHolder(t) && holdNeed(t) > troopsAt(t));
    const hold = shortAtFront
      ? undefined
      : mine
          .filter((t) => (t === capital || chokeHolder(t)) && biggestEnemyNear(t) > garrison && worth(t) && seen(t)!.culture < rules.culture.max)
          .sort((a, c) => seen(a)!.culture - seen(c)!.culture || Number(c === capital) - Number(a === capital) || (a < c ? -1 : 1))[0];
    const safe = B.cultureEverywhere && longRun ? mine.filter((t) => quiet(t) && seen(t)!.culture < rules.culture.max).sort((a, c) => seen(a)!.culture - seen(c)!.culture || Number(c === capital) - Number(a === capital) || (a < c ? -1 : 1))[0] : undefined;
    const spot = hold ?? safe;
    const cost = spot ? investCost(rules, seen(spot)!.culture) : null;
    if (spot && cost !== null && gold >= cost + troopCost * B.cultureReserve) {
      spend({ id: id(), kind: "invest", territory: spot });
      gold -= cost;
    }
  }

  // Spies: the Captain's choices of where (its main target's province, a province of ours to guard), its own number.
  if (!steer && !lean && B.spies > 0) {
    const spying = captainSpies(b, id, gold, { max: B.spies, fromTurn: B.spiesFrom, reserve: troopCost * B.spyReserve });
    for (const o of spying.orders) spend(o);
    gold -= spying.spent;
  }

  let recruited = 0;
  /** Troops recruited this turn, by site. */
  const recruitedAt = new Map<TerritoryId, number>();
  // Finishing (session 20): recruits at the sites nearest their land, shared out, so they march straight in.
  // (A site their armies could take before the recruits arrive comes last.)
  const holds = (t: TerritoryId) => troopsAt(t) >= holdNeed(t);
  // Cleaning up (session 20c): a site that can't be lost before its recruit runs comes first (the capital, a barracks,
  // or a province none of whose land touches theirs: one territory taken from a province stops it recruiting).
  const sweeping = cleanUp && !!J.sweep;
  const robust = (t: TerritoryId) => t === me.capital || seen(t)!.building === "barracks" || (idx.provinceMembers.get(provinceOf(t)) ?? []).every((m) => !idx.neighbors.get(m)!.some((x) => toFinish.includes(b.look0(x) ?? "")));
  let finishSites = toFinish.length && J.finish ? recruitSites.filter((t) => toRemnant.has(t) && (!steer || steer.buys.troops)).sort((a, c) => (sweeping ? Number(robust(c)) - Number(robust(a)) : 0) || Number(holds(c)) - Number(holds(a)) || toRemnant.get(a)! - toRemnant.get(c)! || (a < c ? -1 : 1)).slice(0, J.finish.sites) : [];
  // The Leader goes with the mass (session 20c): where it stands with no army to go with, some of the troops are
  // recruited there, so it marches to the staging territory with them.
  const own = leaderAt(me, { kind: "leader", of: me.id });
  const rider = steer ? (steer.rider ?? null) : own ? { at: own, goes: { withLeader: true } } : null;
  if (sweeping && finishSites.length && rider && troopsAt(rider.at) <= garrison * 2 && recruitSites.includes(rider.at) && (!steer || steer.buys.troops)) finishSites = [rider.at, ...finishSites.filter((t) => t !== rider.at)].slice(0, J.finish!.sites);
  /**
   * Never hoard (session 20; session 20d, Nate: recruit wherever it can, not only where it's safe): a recruit whose site
   * is lost before it's paid for recruits at the next site instead, the safest first, through every site we have (a
   * leader's purse may recruit at any of ours: the troops are its own to march), up to the engine's fallbacks.
   */
  const bySafety = [...new Set([...recruitSites, ...(steer && steer.buys.troops ? anySite : [])])].sort(
    (a, c) => (sweeping ? Number(robust(c)) - Number(robust(a)) : 0) || Number(isFrontier(a)) - Number(isFrontier(c)) || enemyPressure(a) - enemyPressure(c) || troopsAt(c) - troopsAt(a) || (a < c ? -1 : 1),
  );
  const recruitOrder = (t: TerritoryId, count: number): Order => {
    let fb: Order | undefined;
    // (The Marshal keeps its one fallback, to the safest site, as before.)
    const alts = steer ? bySafety.filter((x) => x !== t).slice(0, RECRUIT_FALLBACKS) : bySafety[0] && bySafety[0] !== t ? [bySafety[0]] : [];
    for (const alt of [...alts].reverse()) fb = { id: "", kind: "recruit", territory: alt, count, ...(fb ? { fallback: fb } : {}) } as Order;
    const withIds = (o: Order | undefined): Order | undefined => (o ? ({ ...o, id: id(), ...(o.fallback ? { fallback: withIds(o.fallback) } : {}) } as Order) : undefined);
    const first = { id: id(), kind: "recruit", territory: t, count } as Order;
    return fb ? ({ ...first, fallback: withIds(fb) } as Order) : first;
  };
  if (finishSites.length && gold >= troopCost) {
    const all = Math.floor(gold / troopCost);
    finishSites.forEach((t, i) => {
      const n = Math.floor(all / finishSites.length) + (i < all % finishSites.length ? 1 : 0);
      if (n > 0) (recruitedAt.set(t, n), spend(recruitOrder(t, n)));
    });
    recruited = all;
    gold -= all * troopCost;
  } else if (site && gold >= troopCost) {
    recruited = Math.floor(gold / troopCost);
    recruitedAt.set(site, recruited);
    spend(recruitOrder(site, recruited));
    gold -= recruited * troopCost;
  }

  // ---------- What each army keeps back ----------
  // A guard at the capital (session 19): against any rival army it knows of that could reach it this turn, and in the
  // first turns (while it can't see that far) a share of its own stack.
  const G = J.capitalGuard;
  let capGuard = 0;
  if (G && capital && (!steer || steer.guardsCapital)) {
    const d = new Map<TerritoryId, number>([[capital, 0]]);
    const q = [capital];
    let reach = 0;
    for (let h = 0; h < q.length; h++) {
      const cur = q[h]!;
      if (d.get(cur)! >= G.steps) continue;
      for (const nb of idx.neighbors.get(cur)!) {
        if (d.has(nb)) continue;
        d.set(nb, d.get(cur)! + 1);
        q.push(nb);
        const g = b.look(nb);
        if (g.owner && g.owner !== me.id && !atPeace(g.owner)) reach = Math.max(reach, g.troops);
      }
    }
    capGuard = Math.ceil(reach * G.reach);
    const crowded = G.crowded === undefined || b.size / view.players.length <= G.crowded;
    if (crowded && view.turn <= G.turns) capGuard = Math.max(capGuard, Math.ceil((troopsAt(capital) + (recruitedAt.get(capital) ?? 0)) * G.opening));
  }
  // A real garrison inside our walls (session 20d, Nate: the wall lends spare troops, so a garrisoned wall is the point):
  // a leader keeps `wallGarrison` in each walled territory of a wall that faces a rival (not while it cleans up).
  // (Session 23: the Marshal's own Leader too, once its realm builds with the plan.)
  // (Session 25: with walls that pay back, the Marshal's own armies can keep `marshalWallGarrison` there too.)
  const wallKeep = cleaningUp ? 0 : (steer || (J.realmPlan && (typeof J.realmPlan !== "object" || J.realmPlan.garrison))) && J.wallGarrison ? J.wallGarrison : !steer ? (J.marshalWallGarrison ?? 0) : 0;
  const garrisoned = new Set<TerritoryId>();
  if (wallKeep > 0)
    for (const w of view.walls ?? [])
      if (w.owner === me.id && w.territories.some((t) => idx.neighbors.get(t)!.some((x) => !!rivalAt(x)))) for (const t of w.territories) if (owned(t) && (!steer || steer.commands(t))) garrisoned.add(t);
  const keep = (t: TerritoryId) => Math.max(keep0(t), t === capital ? capGuard : 0, garrisoned.has(t) ? wallKeep : 0);
  const keep0 = (t: TerritoryId) => {
    if (t === capital && capThreatened) return holdNeed(t);
    // A careful command keeps honest garrisons where it's contested (it takes and holds, not a thin line).
    if (steer?.careful?.(t) && idx.neighbors.get(t)!.some((x) => rivalAt(x))) return Math.max(garrison, holdNeed(t));
    if (chokeHolder(t)) return holdNeed(t);
    // Reading the border (Nate): a province held whole keeps its bonus only if its border holds.
    if (J.anticipate?.guard && whole(t) && biggestEnemyNear(t) > garrison) return Math.max(garrison, holdNeed(t));
    if (runaway && facesRival(t, runaway)) return Math.max(garrison, holdNeed(t));
    // Its style: a share of what it takes to hold any front facing a rival (the Turtle more, the Blitzer nothing).
    if (D.frontGarrison > 0 && idx.neighbors.get(t)!.some((x) => rivalAt(x))) return Math.max(garrison, Math.ceil(holdNeed(t) * D.frontGarrison));
    return garrison;
  };
  const free = new Map<TerritoryId, number>();
  for (const t of mine)
    // A leader moves only the armies it commands, and the troops it recruited this turn.
    free.set(t, steer && !steer.commands(t) ? (recruitedAt.get(t) ?? 0) : Math.max(0, troopsAt(t) + (recruitedAt.get(t) ?? 0) - keep(t)));

  // ---------- Finishing them off (session 20) ----------
  const targeted = new Set<TerritoryId>();
  let usedInitiative = false;
  if (toFinish.length && J.finish && cleanUp && J.sweep) {
    // Cleaning up (session 20c): mass and sweep, with the security blanket; a small remnant gets the ring.
    const timing = me.leader.alive && me.cooldowns.seize === 0 && (!steer || steer.timing);
    const f = planSweep(b, toFinish, free, targeted, id, army, {
      margin: J.finish.margin,
      reach: J.sweep.reach,
      blanket: J.sweep.blanket,
      ringUpTo: J.sweep.ringUpTo,
      ...(J.sweep.fog ? { fog: J.sweep.fog } : {}),
      ...(J.sweep.more ? { more: true } : {}),
      ...(J.sweep.massCap ? { massCap: J.sweep.massCap } : {}),
      ...(steer ? { commands: (t: TerritoryId) => steer.commands(t) || recruitedAt.has(t) } : {}),
      initiative: timing,
      recruited: recruitedAt,
      leader: rider && owned(rider.at) ? rider : null,
    });
    usedInitiative = f.usedInitiative && timing;
    placed.v = f.leaderPlaced;
    finishing.push(...f.targets);
  } else if (toFinish.length && J.finish) {
    const f = planFinish(b, toFinish, free, targeted, id, army, {
      margin: J.finish.margin,
      hops: J.finish.hops,
      ...(steer ? { commands: (t: TerritoryId) => steer.commands(t) || recruitedAt.has(t) } : {}),
      initiative: me.leader.alive && me.cooldowns.seize === 0 && (!steer || steer.timing),
      recruited: recruitedAt,
      bringAll: cleanUp,
      maxHops: A.maxHops,
      followThroughSpare: A.followThroughSpare,
    });
    usedInitiative = f.usedInitiative && me.leader.alive && me.cooldowns.seize === 0 && (!steer || steer.timing);
    finishing.push(...f.targets);
  }

  // ---------- A sweep of our own land before the attack (session 20c, Nate) ----------
  // A rival army it can see could get behind the front: a few troops step into the land it could take, from land it
  // can't reach (not while cleaning up: the security blanket does that).
  let homeOrders: Order[] = [];
  if (J.homeSweep && !(cleanUp && J.sweep && toFinish.length)) {
    homeOrders = planHomeSweep(b, free, id, { troops: J.homeSweep.troops, reach: J.sweep?.reach ?? 6, ...(steer ? { commands: (t: TerritoryId) => steer.commands(t) } : {}), atPeace }).orders;
    if (J.homeSweep.first) for (const o of homeOrders) army(o, (o as { from: TerritoryId }).from, true);
  }

  // ---------- Attacks ----------
  type Plan = { from: TerritoryId; to: TerritoryId; troops: number; score: number; vsPlayer: boolean; breakthrough: boolean; through?: TerritoryId[] };
  const candidates: Plan[] = [];
  const staging = new Map<TerritoryId, number>();
  for (const from of mine) {
    const avail = free.get(from)!;
    for (const to of idx.neighbors.get(from)!) {
      const tv = seen(to);
      if (!tv || tv.owner === me.id) continue;
      const rival = tv.owner;
      if (rival && shieldsLeader.has(rival) && to !== me.capital) continue;
      if (b.blocked(from, to)) continue;
      // Near a front a fast attacker is pushing through: fight it, don't grab neutral land.
      if (raider && facesRaider(from) && rival === null && !steer?.aim) continue;
      const v0 = value(to);
      const v = steer?.aim ? steer.aim(to, v0) : v0;
      if (v === null) continue;
      if (crossing(from, to)) {
        const need = needFor(from, to, Math.max(avail, troopsAt(from) * 4));
        if (need === null) continue;
        const real = Math.ceil(need * Math.max(BREAKTHROUGH_MARGIN, rival && calm ? A.calmMargin : 1));
        if (avail >= real) candidates.push({ from, to, troops: avail, score: (v * 1.25 * missionPull(b, from, to)) / real, vsPlayer: rival !== null, breakthrough: true });
        else if (rival === main || rival === null || tv.troops <= 3) staging.set(from, Math.max(staging.get(from) ?? 0, v));
        continue;
      }
      if (avail <= 0) continue;
      const need = needFor(from, to, avail);
      if (need === null) continue;
      // Careful where it's contested: only where what arrives would hold (and, with a region picked, outside it).
      if ((steer?.careful?.(to) || !inRegion(to)) && b.exposed(to, avail - b.expectAt(from, to, avail, specsAt(from)).expectedAttackerLosses)) continue;
      // Calm play: rival land only with a big margin; neutral land only where the army that takes it would be safe.
      if (calm && rival && avail < need * A.calmMargin) continue;
      if (calm && !o && !rival && b.exposed(to, Math.max(1, avail - need))) continue;
      candidates.push({ from, to, troops: need, score: (v * missionPull(b, from, to)) / Math.max(1, need), vsPlayer: rival !== null, breakthrough: false });
    }
  }
  // Right of passage: through a partner's land to a front it wants (as the Captain).
  const open = passageFor(view.deals.filter((d) => d.terms).map((d) => ({ a: d.a, b: d.b, terms: d.terms! })), me.id);
  if (open.length && !calm && !steer) {
    const wanted = (p: PlayerId | null) => !!p && !open.includes(p) && (b.wantsFront(p) || insight.warTargets.has(p));
    const max = rules.diplomacy.passage.maxThrough;
    for (const from of mine) {
      const avail = free.get(from)!;
      if (avail <= 0) continue;
      const ways = new Map<TerritoryId, TerritoryId[]>();
      const q: TerritoryId[] = [];
      for (const x of idx.neighbors.get(from)!) if (open.includes(b.look0(x) ?? "")) (ways.set(x, [x]), q.push(x));
      while (q.length) {
        const t = q.shift()!;
        const way = ways.get(t)!;
        for (const to of idx.neighbors.get(t)!) {
          const owner = b.look0(to);
          if (open.includes(owner ?? "")) {
            if (way.length < max && !ways.has(to) && to !== from) (ways.set(to, [...way, to]), q.push(to));
            continue;
          }
          if (owned(to) || !wanted(owner) || b.blocked(t, to)) continue;
          const need = fewestToTake((troops) => b.expectAt(t, to, troops, specsAt(from)).captureLikely, avail);
          if (need === null) continue;
          candidates.push({ from, to, troops: need, score: (value(to) * 0.9) / Math.max(1, need), vsPlayer: true, breakthrough: false, through: way });
        }
      }
    }
  }
  candidates.sort((a, c) => c.score - a.score || (a.to < c.to ? -1 : 1));
  const riderAt0 = steer ? (steer.rider?.at ?? null) : me.leader.alive ? leaderAt(me, { kind: "leader", of: me.id }) : null;
  /** The Leader leads the main effort (session 20c): marching to it and taking the Initiative there, after the opening. */
  const leaderLeads = !!J.leaderGoes && view.turn >= (J.leaderGoesFrom ?? 0);
  /** (The attacks it will make, as far as troops allow: for whether the Leader has one.) */
  const queued0 = (() => {
    const left0 = new Map(free);
    const out: Plan[] = [];
    for (const c of candidates) {
      if (targeted.has(c.to) || (left0.get(c.from) ?? 0) < c.troops) continue;
      left0.set(c.from, left0.get(c.from)! - c.troops);
      out.push(c);
    }
    return out;
  })();
  const attackedFrom = new Set<TerritoryId>();
  const queued: { order: Order; from: TerritoryId; to: TerritoryId; troops: number; attackFrom?: TerritoryId }[] = [];
  for (const c of candidates) {
    if (targeted.has(c.to)) continue;
    const avail = free.get(c.from)!;
    if (avail < c.troops || avail <= 0) continue;
    const extra = c.breakthrough ? avail - c.troops : attackedFrom.has(c.from) ? 0 : Math.floor((avail - c.troops) * A.sendShare);
    const send = c.troops + extra;
    free.set(c.from, avail - send);
    targeted.add(c.to);
    attackedFrom.add(c.from);
    const o: Order = { id: id(), kind: "move", from: c.from, to: c.to, troops: send, preset: { id: "onlyIfStronger" }, ...(c.through ? { through: c.through } : {}) };
    // The Initiative goes with the Leader (session 20c): on an attack from where it stands, if there's one on a rival.
    const leaderFirst = leaderLeads && riderAt0 && queued0.some((x) => x.from === riderAt0 && x.vsPlayer);
    if (!usedInitiative && c.vsPlayer && me.leader.alive && me.cooldowns.seize === 0 && (!steer || steer.timing) && (!leaderFirst || c.from === riderAt0)) {
      o.timing = "first";
      usedInitiative = true;
    }
    army(o, c.from);
    queued.push({ order: o, from: c.from, to: c.to, troops: send, ...(c.through ? { attackFrom: c.through[c.through.length - 1]! } : {}) });
    staging.delete(c.from);
  }
  // Chain on from where each attack should arrive, as far as its style goes.
  // Ending on defensible ground (Nate): a hop is worth more where few open borders would face the army that stops there.
  const openSides = (t: TerritoryId) => idx.neighbors.get(t)!.filter((x) => !owned(x) && !targeted.has(x) && !crossing(t, x)).length;
  const chainValue = J.endSafe ? (t: TerritoryId) => value(t) + J.endSafe! * (openSides(t) === 0 ? 1 : openSides(t) === 1 ? 0.5 : 0) : value;
  const chainB: Board = { ...b, valueOf: steer?.aim ? (t) => steer.aim!(t, chainValue(t)) ?? -1e9 : chainValue };
  const steered = steer
    ? {
        ...(steer.aim ? { allowed: (_f: TerritoryId, t: TerritoryId) => steer.aim!(t, value(t)) !== null } : {}),
        ...(steer.careful ? { safe: (t: TerritoryId, arriving: number) => !steer.careful!(t) || !b.exposed(t, arriving) } : {}),
      }
    : {};
  // Defensible pauses (session 20c, Nate): a chain doesn't stop where a rival army next to it would throw it out.
  const pause = J.pause && A.pauses !== false ? { back: J.pause.back, ok: (t: TerritoryId, arriving: number) => !b.exposed(t, arriving) } : undefined;
  for (const first of queued)
    chainOn(chainB, first, targeted, calm ? Math.max(A.chainMargin, A.calmMargin) : A.chainMargin, id, (o) => army(o, first.from), { maxHops: A.maxHops, followThroughSpare: A.followThroughSpare, ...steered, ...(pause ? { pause } : {}) });

  if (J.homeSweep && !J.homeSweep.first) for (const o of homeOrders) army(o, (o as { from: TerritoryId }).from);

  // ---------- Reinforcements ----------
  const goals = new Map<TerritoryId, number>();
  const want = (t: TerritoryId, w: number) => (steer?.goal && !steer.goal(t) ? goals : goals.set(t, Math.max(goals.get(t) ?? 0, w)));
  if (capThreatened && capital && holdNeed(capital) > troopsAt(capital) + (recruitedAt.get(capital) ?? 0)) want(capital, 100);
  for (const t of frontier) {
    if (chokeHolder(t)) {
      if (holdNeed(t) > troopsAt(t)) want(t, facesRaider(t) ? 70 : 50);
      continue;
    }
    if (facesRaider(t)) want(t, 45 + enemyPressure(t) / 10);
    else if (t === spearhead) want(t, 60);
    else if (spearhead && facesMain(t)) want(t, 3 + enemyPressure(t) / 30);
    else if (facesMain(t)) want(t, 30 + enemyPressure(t) / 10);
    else want(t, enemyPressure(t) > 0 ? 5 + enemyPressure(t) / 20 : 1);
  }
  for (const [t, v] of staging) want(t, 40 + v);
  // Walled land short of its garrison draws troops (session 20d).
  for (const t of garrisoned) if (troopsAt(t) + (recruitedAt.get(t) ?? 0) < wallKeep) want(t, 20);
  // Anticipate and counter (session 20): where a rival army will likely strike next and we didn't strike it first,
  // troops go there (and it asks for a fort).
  if (J.counter)
    for (const [t, army0] of predicted) {
      const struck = idx.neighbors.get(t)!.some((x) => threatens.has(x) && targeted.has(x));
      if (struck || holdNeed(t) <= troopsAt(t) + (recruitedAt.get(t) ?? 0)) continue;
      want(t, J.counter.block + army0 / 10);
      if (!building(t)) fortsWanted.push(t);
    }
  // Reading the border (Nate): the capital and land of a province held whole draw troops when a rival army two steps
  // away could reach it next turn (it would arrive bigger than what stands there).
  if (J.anticipate?.reach)
    for (const t of frontier) {
      if (t !== capital && !whole(t)) continue;
      let far = 0;
      for (const x of idx.neighbors.get(t)!) if (!owned(x)) for (const y of idx.neighbors.get(x)!) if (y !== t && rivalAt(y)) far = Math.max(far, troopsAt(y));
      if (Math.max(far, biggestEnemyNear(t)) > troopsAt(t) * 1.5) want(t, 25 + Math.max(far, biggestEnemyNear(t)) / 10);
    }
  const distFrom = new Map<TerritoryId, Map<TerritoryId, number>>();
  for (const g of goals.keys()) {
    const d = new Map<TerritoryId, number>([[g, 0]]);
    const q = [g];
    for (let h = 0; h < q.length; h++) {
      const cur = q[h]!;
      for (const nb of idx.neighbors.get(cur)!)
        if (owned(nb) && !d.has(nb)) {
          d.set(nb, d.get(cur)! + 1);
          q.push(nb);
        }
    }
    distFrom.set(g, d);
  }
  let reserveUsed = false;
  // The Leader goes with the main effort (session 20c, Nate): standing where nothing attacks this turn, its spare troops
  // march with it through our own land (as many hops as it takes) to where the biggest attack this turn sets out.
  const riderAt = steer ? (steer.rider?.at ?? null) : J.leaderGoes && me.leader.alive ? leaderAt(me, { kind: "leader", of: me.id }) : null;
  const riderGoes: Goes = (steer ? steer.rider?.goes : null) ?? { withLeader: true };
  const mainFrom = queued.length ? [...queued].sort((x, y) => y.troops - x.troops || (x.from < y.from ? -1 : 1))[0]!.from : null;
  for (const t of mine) {
    const avail = free.get(t)!;
    if (avail <= 0 || attackedFrom.has(t) || t === spearhead) continue;
    if (t === riderAt && mainFrom && mainFrom !== t && !placed.v && leaderLeads) {
      const dm = new Map<TerritoryId, number>([[mainFrom, 0]]);
      const q = [mainFrom];
      for (let h = 0; h < q.length; h++) for (const nb of idx.neighbors.get(q[h]!)!) if (owned(nb) && commandsHere(nb) && !dm.has(nb)) (dm.set(nb, dm.get(q[h]!)! + 1), q.push(nb));
      if (dm.has(t)) {
        for (let at = t; at !== mainFrom; ) {
          const next = idx.neighbors.get(at)!.filter((nb) => dm.get(nb) === dm.get(at)! - 1).sort()[0]!;
          army({ id: id(), kind: "move", from: at, to: next, troops: avail, ...riderGoes }, at);
          at = next;
        }
        placed.v = true;
        continue;
      }
    }
    let send = avail;
    if (isFrontier(t) && !chokeHolder(t)) {
      // A front stack shifts sideways only toward a spearhead (it keeps what it needs to hold its own stretch).
      if (!spearhead || goals.get(t)! >= 30) continue;
      send = Math.min(avail, troopsAt(t) + (recruitedAt.get(t) ?? 0) - Math.max(keep(t), holdNeed(t)));
      if (send <= 0) continue;
    } else if (goals.has(t) && !spearhead) continue;
    let best: { g: TerritoryId; score: number; d: number } | null = null;
    for (const [g, w] of goals) {
      const d = distFrom.get(g)!.get(t);
      if (d === undefined || d === 0) continue;
      const score = w / (1 + d);
      if (!best || score > best.score || (score === best.score && g < best.g)) best = { g, score, d };
    }
    if (!best) continue;
    const dg = distFrom.get(best.g)!;
    const step = idx.neighbors.get(t)!.filter((nb) => owned(nb) && dg.get(nb) === best!.d - 1).sort()[0];
    if (!step) continue;
    if (!reserveUsed && best.d === 1 && !goals.has(capital ?? "") && biggestEnemyNear(step) > troopsAt(step) && me.leader.alive && me.cooldowns.lie === 0 && (!steer || steer.timing)) {
      reserveUsed = true;
      army({ id: id(), kind: "move", from: t, to: step, troops: send, preset: { id: "reinforceIfHit" }, timing: "last" }, t);
      continue;
    }
    army({ id: id(), kind: "move", from: t, to: step, troops: send }, t);
    // Marching on (session 20): through its own land toward the goal, one order a hop, as far as `march` goes.
    let at = step, d = best.d - 1;
    for (let hop = 1; hop < (J.march ?? 1) && d > 0; hop++) {
      const next = idx.neighbors.get(at)!.filter((nb) => owned(nb) && commandsHere(nb) && dg.get(nb) === d - 1).sort()[0];
      if (!next || !commandsHere(at)) break;
      army({ id: id(), kind: "move", from: at, to: next, troops: send }, at);
      at = next;
      d--;
    }
  }

  // ---------- Pull back stacks that would be crushed ----------
  if (D.retreatAt > 0)
    for (const t of frontier) {
      if (t === capital || attackedFrom.has(t) || chokeHolder(t) || (steer && !steer.commands(t))) continue;
      // Never away from a rival it's finishing off (session 20): that border is the ring.
      if (idx.neighbors.get(t)!.some((x) => toFinish.includes(rivalAt(x) ?? ""))) continue;
      const here = troopsAt(t);
      if (here >= 6 && biggestEnemyNear(t) >= here * D.retreatAt) army({ id: id(), kind: "retreat", from: t, preset: { id: "retreatIfOutnumbered" } }, t);
    }
  return orders;
}

/**
 * Where a leader recruits (session 18): recruit sites where it commands (or where its command allows); with none,
 * the site of ours nearest its armies (through our own land), so its recruits can march to them.
 */
function leaderSites(b: Board, sites: readonly TerritoryId[], steer: Steer): TerritoryId[] {
  const may = steer.recruitAt ?? steer.commands;
  const here = sites.filter((t) => may(t));
  if (here.length || steer.recruitAt) return here;
  const d = new Map<TerritoryId, number>();
  const q: TerritoryId[] = b.mine.filter((t) => steer.commands(t));
  for (const t of q) d.set(t, 0);
  for (let h = 0; h < q.length; h++)
    for (const nb of b.idx.neighbors.get(q[h]!)!)
      if (b.owned(nb) && !d.has(nb)) {
        d.set(nb, d.get(q[h]!)! + 1);
        q.push(nb);
      }
  const near = [...sites].filter((t) => d.has(t)).sort((x, y) => d.get(x)! - d.get(y)! || (x < y ? -1 : 1))[0];
  return near ? [near] : [];
}
