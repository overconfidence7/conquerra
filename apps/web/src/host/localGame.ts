import {
  agreedIn,
  answerOrder,
  captainBot,
  dealPersonalities,
  fallenBot,
  judgeBy,
  leadersRunHouse,
  makeMarshalBot,
  negotiate,
  personality,
  PERSONALITY_IDS,
  freshMemory,
  planLeaders,
  recruitBot,
  think,
  withAgreed,
  type Answer,
  type Bot,
  type LeaderNote,
  type MarshalBot,
  type MarshalMemory,
} from "@conquerra/bots";
import { defaultRules, marshalData, type MapDef, type PersonalityId } from "@conquerra/content";
import { LAYOUT_VERSION } from "@conquerra/content/bigTables";
import {
  cleanInstruction,
  cleanOffer,
  cleanOrders,
  cleanTyped,
  createGame,
  LEADER_STYLES,
  STEWARD_STYLES,
  type LeaderStyle,
  Rng,
  seedRng,
  makeSave,
  termsProblem,
  replayFor,
  resolveTurn,
  viewFor,
  endByAgreement,
  withTurnCap,
  type GameHistory,
  type GameContext,
  type GameState,
  type Budget,
  type Instruction,
  type NewGameOptions,
  type Offer,
  type PlayerId,
  type Order,
  type OrdersByPlayer,
  type PlayerView,
  type ReplayEvent,
  type SaveFile,
  type CleanContext,
} from "@conquerra/engine";
import { buildTimeline } from "../replay/timeline";
import { chronicleOf } from "../logic/chronicleKeep";
import { comebackStep, ownLand } from "../logic/comeback";
import { leaderVoices, type VoiceMemory } from "../logic/voices";
import { councilTurn } from "../logic/council";
import { chatVoiceOf, tableTalk, type ChatBot } from "./botChat";
import { BOT_NAMES } from "./names";
import { RoomRefusal } from "./refusal";
import { isLongTurn } from "../logic/longTurn";
import { DEFAULT_HOUSE } from "../map/houses";
import { NOTE_MAX, type BotChoice, type BotLevel, type HostStart, type HostUpdate, type LobbySettings, type PeopleOffer, type SeatInfo, type TurnReport } from "./protocol";

export { NOTE_MAX };
import type { TurnClock } from "../logic/timer";

export { BOT_NAMES };

export const HUMAN_ID = "you";

/** The Recruit and the Captain: one bot plays every seat of that level. (A Marshal is one bot per seat: it has a personality and a memory.) */
export const BOTS: Record<Exclude<BotLevel, "marshal">, Bot> = { recruit: recruitBot, captain: captainBot };
const LEVELS: readonly BotLevel[] = ["recruit", "captain", "marshal"];
const PERSONALITY_SET = new Set<string>(PERSONALITY_IDS);

/** A bot seat: its level, a Marshal's personality, and the bot that plays it. */
interface BotSeat {
  level: BotLevel;
  personality?: SeatPersonality;
  bot: Bot;
}

/**
 * Session 27: a Marshal that takes a person's seat (after three missed turns, or when they resign) plays with the
 * Neutral style, your own leaders' (`marshalData.leaders.style`), not one of the six personalities.
 */
export const NEUTRAL = "neutral";
type SeatPersonality = PersonalityId | typeof NEUTRAL;
/** Missed turns in a row before a Marshal takes the seat for the rest of the game (the plan §3). */
export const TAKEOVER_MISSES = 3;

/** The bot for a seat of this level (a Marshal gets its own, with its personality). */
function seatBot(level: BotLevel, p?: SeatPersonality): BotSeat {
  if (level === "marshal") {
    if (p === NEUTRAL) return { level, personality: NEUTRAL, bot: makeMarshalBot(marshalData.leaders.style) };
    const id = p ?? "conqueror";
    return { level, personality: id, bot: makeMarshalBot(id) };
  }
  return { level, bot: BOTS[level] };
}

/**
 * Each bot seat's level for a new game: one level for all, or a mixed table (`marshals` Marshals, the rest Captains,
 * seated at random from the game's seed); Marshals' personalities dealt from the seed (no two alike until all six
 * are used).
 */
export function seatLevels(choice: BotChoice, marshals: number, seats: readonly PlayerId[], seed: string): Record<PlayerId, { level: BotLevel; personality?: PersonalityId }> {
  let levels: BotLevel[];
  if (choice === "mixed") {
    const k = Math.max(0, Math.min(seats.length, Math.floor(marshals)));
    const order = seats.map((_, i) => i);
    const rng = new Rng(seedRng(`${seed}|mixed`));
    for (let i = order.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const chosen = new Set(order.slice(0, k));
    levels = seats.map((_, i) => (chosen.has(i) ? "marshal" : "captain"));
  } else levels = seats.map(() => (LEVELS.includes(choice) ? choice : "captain"));
  const dealt = dealPersonalities(seed, seats.filter((_, i) => levels[i] === "marshal"));
  return Object.fromEntries(seats.map((s, i) => [s, levels[i] === "marshal" ? { level: "marshal" as const, personality: dealt[s]! } : { level: levels[i]! }]));
}

/** Session 29: a council question says what these lines of its leader would have, so they give way to it. */
const COVERED: Partial<Record<string, string[]>> = { purse: ["purseEmpty"], capital: ["threatened", "threatenedYours"] };

/** Session 27: what a person whose seat a Marshal plays now is told if their page tries to give orders. */
export const SEAT_LEFT_TEXT = "A Marshal plays your seat now. You can watch the game from it.";

/** After the replay, a moment to read the turn report before the countdown starts. */
export const REPORT_GRACE_MS = 3000;
/** Online (session 26, the plan §3): the next window opens after the longest replay at the table plus 10 s for everyone. */
export const ONLINE_GRACE_MS = 10_000;

/** What the host keeps for one person at an online table (single player keeps yours in `LocalHostData` itself). */
export interface PersonData {
  /** The orders they'd queued but not locked in, with the generals whose army they took back. */
  queued?: { turn: number; orders: Order[]; paused: PlayerId[] };
  /** Their Chronicle: every turn's report as they saw it, trimmed to what the Chronicle shows. */
  chronicle?: TurnReport[];
  /** What their leaders remember (for their plans), as this turn's planning began. */
  leaderMemory?: MarshalMemory;
  /** What their leaders remember for what they say. */
  voiceMemory?: VoiceMemory;
  /** They sent orders this turn (a missed turn is one where they never did). */
  touched?: boolean;
  /** They locked in this turn. */
  locked?: boolean;
  /** The last turn's replay as they saw it (their view before it, and their report), for a player coming back. */
  last?: { before: PlayerView; report: TurnReport };
  /** Nate, Oct 12: "If I miss a turn with no orders, my leaders run my House". */
  leadersRun?: boolean;
  /** Their own commands and budgets from before their leaders ran a missed turn (back when they play one themselves). */
  own?: OwnLeaders;
  /** Session 27: turns in a row they missed (no orders at all). */
  missed?: number;
  /** Session 27: their seat left them (they resigned, or a Marshal took it after missed turns), and on which turn. */
  left?: SeatLeft;
}

/** A person's seat a Marshal plays now (session 27): why, and from which turn. They can still watch. */
export interface SeatLeft {
  why: "resigned" | "taken";
  turn: number;
}

/**
 * A person's own commands and budgets for their Leader and Steward, by leader key ("leader:p1"), kept while their
 * leaders run their House on missed turns (session 27: the 80/20 stands in for those turns only).
 */
export type OwnLeaders = Record<string, { command: Instruction | null; budget: Budget }>;

/** What this host keeps in a save besides the game itself (`SaveFile.host`). */
export interface LocalHostData {
  /** The lobby's choice (kept for saves from before session 17, whose seats all played at this level). */
  botLevel: BotChoice;
  /** Each bot seat's level and, for a Marshal, its personality (session 17). */
  seats?: Record<PlayerId, { level: BotLevel; personality?: SeatPersonality }>;
  /** What each Marshal remembers (session 17): so a loaded game plays on exactly as it would have. */
  memories?: Record<PlayerId, MarshalMemory>;
  /** "Show personalities" (session 17): the Marshals' personalities are shown during play, not only at the end. */
  showPersonalities?: boolean;
  /** The turn timer in seconds, or null for No timer. */
  turnSeconds: number | null;
  /** What each seat watched in the last replay (its own view), for the bots' and your generals' next plans. */
  lastTurn: Record<PlayerId, ReplayEvent[]>;
  /**
   * The orders you'd queued but not locked in (Nate, Oct 6: Continue keeps them), with the generals whose army you
   * took back. Only used if the save is still on that turn.
   */
  queued?: { turn: number; orders: Order[]; paused: PlayerId[] };
  /** This turn's diplomacy among the bots and their answers to you (session 14), so Continue keeps it too. */
  talk?: Talk;
  /** The Chronicle (session 16): every turn's report as you saw it, trimmed to what the Chronicle shows. */
  chronicle?: TurnReport[];
  /** What your leaders remember (session 18: the Marshal's memory, for reading a runaway), as this turn's planning began. */
  leaderMemory?: MarshalMemory;
  /** What your leaders remember for what they say (session 22: grudges, when your Leader last judged a move of yours). */
  voiceMemory?: VoiceMemory;
  /**
   * QA session 1b (QA1-26): the last turn's replay as you saw it, so Continue after a reload in the middle of it can
   * play it (and its report) again. Older saves don't have it, and carry on without.
   */
  last?: { before: PlayerView; report: TurnReport };
  /**
   * An online game (session 26): each person at the table, by player id in seat order (single player keeps you in
   * the fields above instead, so its saves are as they were), and the room's clock.
   */
  people?: Record<PlayerId, PersonData>;
  online?: { deadline: number | null; opensAt: number | null; pause?: PauseState; end?: EndState };
}

/** The bots' diplomacy for one turn: their propose/answer orders, and the offers they made to people. */
interface Talk {
  turn: number;
  orders: OrdersByPlayer;
  toHuman: Offer[];
  /** Session 28: offers between people this turn, as the room relayed them (only their two sides ever hear of them). */
  between?: PeopleOffer[];
}

/** Session 28, pause by vote (Nate, Oct 12): 60 s to agree, 15 minutes at most, three a player a game. */
export const PAUSE_VOTE_MS = 60_000;
export const PAUSE_MAX_MS = 15 * 60_000;
export const PAUSES_EACH = 3;

/**
 * Session 28: pause by vote, as the room keeps it (in the save, so a deploy can't lose it). A vote is open for 60 s;
 * a pause holds the clock until it runs out or everyone still playing says they're ready; `used` counts the pauses
 * that started, by who asked.
 */
export interface PauseState {
  vote?: { by: PlayerId; endsAt: number; yes: PlayerId[] };
  paused?: { by: PlayerId; startedAt: number; endsAt: number; ready: PlayerId[] };
  used: Record<PlayerId, number>;
}

/** What happened to a vote or a pause (the room tells the table). */
export type PauseNews = { kind: "asked" | "started" | "ready" } | { kind: "failed"; why: "no" | "time"; who: PlayerId[] } | { kind: "ended"; early: boolean };

/** Session 28: why a pause can't be asked for or answered (the voice guide applies). */
export const PAUSE_TEXT = {
  notNow: "A pause can be asked for during the planning window only.",
  busy: "A pause is already being asked for, or is on.",
  voting: "The table is voting on whether to end the game. Ask when that's done.",
  used: `You've used your ${PAUSES_EACH} pauses this game.`,
  noVote: "There's no pause to answer.",
  notPaused: "The game isn't paused.",
} as const;

/**
 * The loop's F1 (Nate, Dec 15): online games have no turn limit. They end when one House is left, or when everyone still
 * playing agrees to end it on points. The ask works as the pause's: a minute to answer, one at a time, and one ask a
 * person a turn. `asked`: who has asked this turn. On turns of an hour or more (P2; Nate, Dec 29) people are rarely there
 * in the same minute, so the vote stays open until the turn's clock runs out.
 */
export const END_VOTE_MS = PAUSE_VOTE_MS;
export interface EndState {
  vote?: { by: PlayerId; endsAt: number; yes: PlayerId[] };
  asked: PlayerId[];
}

/** What happened to an ask to end the game (the room tells the table). `time`: silence until its minute (or the turn's clock) ran out. */
export type EndNews = { kind: "asked" } | { kind: "ended" } | { kind: "failed"; why: "no" | "time"; who: PlayerId[] };

/** Why the game can't be ended on points right now (the voice guide applies). */
export const END_TEXT = {
  notNow: "You can ask to end the game during the planning window only.",
  tooSoon: "Everyone starts level, so there's nothing to score yet. You can ask from turn 2.",
  busy: "The table is already voting, or paused. Ask when that's done.",
  asked: "You've already asked this turn. You can ask again next turn.",
  noVote: "That vote is over.",
  movedOn: "The turn has moved on. Ask again if you still want to end it.",
  alone: "You're the only person still playing now. Ask again to end it at once.",
} as const;

/** Online: with only bots left, the game still ends: at most this many turns more. */
export const BOTS_ONLY_TURNS = 60;

/**
 * QA session 1a (QA1-23): told to a person whose orders made the turn fail to play (the room found whose by trying each
 * person's alone): the turn was played without them.
 */
export const ORDERS_UNREADABLE = "Those orders couldn't be read.";
export const HELD_GROUND_TEXT = "Your orders this turn couldn't be played, so your House held its ground.";

/** Session 28: at most this many offers from one person to another in one turn (counters aside). */
export const OFFERS_PER_PERSON = 3;

/** Session 28: why an offer, answer or counter between people can't be made (the voice guide applies). */
export const PEOPLE_DEAL_TEXT = {
  cant: "That offer can't be made.",
  youLocked: "You've locked in, so new offers wait for next turn.",
  lockedIn: (name: string) => `${name} has locked in, so offers to them wait for next turn.`,
  tooMany: (name: string) => `That's ${OFFERS_PER_PERSON} offers to ${name} this turn. The next one waits for next turn.`,
  notOpen: "That offer isn't open any more.",
  noSecondCounter: "A counteroffer can be accepted or declined, not countered again.",
  counterLocked: (name: string) => `${name} has locked in, so a counter can't be answered. Accept or decline instead.`,
} as const;

/** A person at an online table (session 26), as the room seats them. */
export interface PersonSeat {
  id: PlayerId;
  name: string;
  house: number;
  leaderName?: string;
  stewardName?: string;
  leaderPersonality?: LeaderStyle | null;
  stewardPersonality?: LeaderStyle | null;
  /** "If I miss a turn with no orders, my leaders run my House" (on by default). */
  leadersRun: boolean;
}

/** An online game (session 26): its id and the people at the table, in seat order (the bots sit after them). */
export interface TableSetup {
  gameId: string;
  people: PersonSeat[];
}

export interface LocalGameOptions {
  /** Carry on from a save instead of starting a new game (`settings` and `seed` are then ignored). */
  restore?: SaveFile;
  /** Called with a fresh save at the start of every turn's planning (the worker writes it to the device). */
  autosave?: (save: SaveFile) => void;
  /** An online game: who sits where (a new game only; a restored one brings its table). */
  table?: TableSetup;
  /** Session 29: your council asks questions (on unless this says false). */
  council?: boolean;
}

/** One person at the table: what the host keeps for them between their requests. */
interface Person {
  id: PlayerId;
  /** Their orders as they build them (the page keeps sending them), locked in when time runs out. */
  saved: Order[];
  /** Generals whose army they took back this turn (the page sends them with the orders; kept for Continue). */
  savedPaused: PlayerId[];
  /** Their queue as a save brought it back (Continue), sent to the page once with the first update. */
  restored: { orders: Order[]; paused: PlayerId[] } | null;
  /** What their leaders remember (session 18), as this turn's planning began. */
  leaderMemory: MarshalMemory;
  /** What their leaders remember for what they say (session 22). */
  voiceMemory: VoiceMemory;
  /** What each of their leaders said it's up to, the last time they planned (session 20). */
  leaderNotes: Record<string, LeaderNote>;
  /** Their Chronicle (session 16): every turn so far, only what they were allowed to see. */
  chronicle: TurnReport[];
  /** Online: sent orders this turn. */
  touched: boolean;
  /** Online: locked in this turn. */
  locked: boolean;
  /** Online: the last turn's replay as they saw it. */
  last: { before: PlayerView; report: TurnReport } | null;
  leadersRun: boolean;
  /** Online: their own commands and budgets, while a missed turn's 80/20 stands in (null: nothing to give back). */
  own: OwnLeaders | null;
  /** Online: turns in a row they missed. */
  missed: number;
  /** Online: a Marshal plays their seat now (they watch). */
  left: SeatLeft | null;
}

const newPerson = (id: PlayerId, leadersRun = true): Person => ({ id, saved: [], savedPaused: [], restored: null, leaderMemory: freshMemory(), voiceMemory: {}, leaderNotes: {}, chronicle: [], touched: false, locked: false, last: null, leadersRun, own: null, missed: 0, left: null });

/**
 * Session 27: a Marshal that took a person's seat plans from the treasury, never through the leaders' purses: their
 * budgets go to nothing and the gold in them comes back (only where there's something to change).
 */
export function pursesHome(view: PlayerView): Order[] {
  return (view.me.leaders ?? [])
    .filter((l) => l.of === view.me.id && (l.purse > 0 || ("share" in l.budget ? l.budget.share > 0 : l.budget.gold > 0)))
    .map((l) => ({ id: `${view.me.id}-t${view.turn}-home-${l.kind}`, kind: "budget", general: l.of, ...(l.kind === "steward" ? { role: "steward" as const } : {}), budget: { share: 0 }, ...(l.purse > 0 ? { takeBack: l.purse } : {}) }));
}

/** A person's Leader's and Steward's commands and budgets as they stand. */
function ownLeaders(view: PlayerView): OwnLeaders {
  const own: OwnLeaders = {};
  for (const l of view.me.leaders ?? []) if (l.of === view.me.id) own[`${l.kind}:${l.of}`] = { command: l.command ?? null, budget: l.budget };
  return own;
}

/**
 * The orders that put a person's own commands and budgets back (the page's own ids, so they read as changes the
 * person made): only where the 80/20 changed them.
 */
export function leadersBackOrders(view: PlayerView, own: OwnLeaders): Order[] {
  const orders: Order[] = [];
  for (const [k, o] of Object.entries(own)) {
    const [kind, of] = k.split(":") as ["leader" | "steward", PlayerId];
    const now = view.me.leaders?.find((l) => l.kind === kind && l.of === of);
    if (!now) continue;
    const role = kind === "steward" ? { role: "steward" as const } : {};
    if (JSON.stringify(now.command ?? null) !== JSON.stringify(o.command)) orders.push({ id: `instruct-${kind}-${of}`, kind: "instruct", general: of, ...role, instruction: o.command });
    if (JSON.stringify(now.budget) !== JSON.stringify(o.budget)) orders.push({ id: `budget-${kind}-${of}`, kind: "budget", general: of, ...role, budget: o.budget });
  }
  return orders;
}

/**
 * A whole game: the full state, the bots and turn resolution, for a table of people (single player: you alone) and
 * bots. In single player it lives inside the Web Worker; online (session 26) in the game's room on the server. Either
 * way the page never holds the full state: each person only gets `viewFor` + `replayFor` from their own seat.
 */
export class LocalGame {
  readonly ctx: GameContext;
  private state: GameState;
  private turnMs: number | null;
  /** When the current turn's orders lock in automatically (null: no timer, nothing to lock, or paused). */
  private deadline: number | null = null;
  /** Online: when the planning window opens (after the longest replay at the table and the grace). */
  private opensAt: number | null = null;
  /** Paused: the time that was left on the clock (null: not paused). */
  private pausedLeft: number | null = null;
  /** The people at the table, in seat order (single player: you alone). */
  private people = new Map<PlayerId, Person>();
  /** An online game: the clock waits for the longest replay plus 10 s, and missed turns follow the plan's rules. */
  readonly online: boolean;
  /** Each bot seat's level, personality and bot (session 17: tables can mix levels). */
  private seats = new Map<PlayerId, BotSeat>();
  private readonly botLevel: BotChoice;
  private readonly showPersonalities: boolean;
  /** How the game was set up, the rules and every turn's orders, so `pnpm sim --replay` can play a save back. */
  private history: GameHistory | null;
  private readonly autosave?: (save: SaveFile) => void;
  /** What each seat watched in the last replay (from its own seat): the bots', and the people's for their generals. */
  private lastTurn = new Map<string, ReplayEvent[]>();
  /** This turn's diplomacy: the bots' offers and answers (to each other and to people), worked out as planning starts. */
  private talk: Talk = { turn: 0, orders: {}, toHuman: [] };
  /** Online: whose leaders ran their House on the turn being resolved (the card tells the table). */
  private ranNow: PlayerId[] = [];
  /** Online (session 28): a pause vote, a pause, and who has used how many. */
  private pauseState: PauseState = { used: {} };
  /** Online: an ask to end the game on points, and who has asked this turn. */
  private endState: EndState = { asked: [] };
  /** Online: the turn resolved with a pause vote still open (the room tells the table, so no card stays up), taken once. */
  private cutShort = false;
  /** Session 29: your council asks questions (online; single player once it has the council chat). */
  council: boolean;

  constructor(
    /** The map to play on (the worker loads it with `loadMap`; tests pass it straight from `maps`). */
    map: MapDef,
    settings: LobbySettings,
    seed: string,
    /** The host's clock (ms). Injected so tests can move time; the engine itself never reads a clock. */
    private now: () => number = () => Date.now(),
    opts: LocalGameOptions = {},
  ) {
    this.ctx = { map, rules: defaultRules };
    this.autosave = opts.autosave;
    const restore = opts.restore;
    const host = (restore?.host ?? {}) as Partial<LocalHostData>;
    if (restore) {
      // Carry on from a save: the game as it stood, under today's rules.
      if (restore.mapId !== map.id || restore.mapVersion !== (map.generator?.version ?? null))
        throw new RoomRefusal("This save's map has changed since it was saved, so it can't be loaded.");
      this.botLevel = host.botLevel && (LEVELS.includes(host.botLevel as BotLevel) || host.botLevel === "mixed") ? host.botLevel : "captain";
      this.showPersonalities = !!host.showPersonalities;
      this.state = restore.state;
      this.online = !!host.online;
      // The people at the table: an online game's from its record; single player's, you.
      if (host.people) for (const [id, d] of Object.entries(host.people)) this.people.set(id, personFrom(id, d));
      else
        this.people.set(
          HUMAN_ID,
          personFrom(HUMAN_ID, { ...(Array.isArray(host.chronicle) ? { chronicle: host.chronicle } : {}), ...(host.leaderMemory ? { leaderMemory: host.leaderMemory } : {}), ...(host.voiceMemory ? { voiceMemory: host.voiceMemory } : {}), ...(host.last ? { last: host.last } : {}) }),
        );
      // Each seat as it was saved (a save from before session 17: every bot at the game's one level).
      for (const p of this.state.players) {
        if (this.people.has(p.id)) continue;
        const saved = host.seats?.[p.id];
        const level = saved && LEVELS.includes(saved.level) ? saved.level : this.botLevel === "mixed" ? "captain" : this.botLevel;
        const known = saved?.personality && (PERSONALITY_SET.has(saved.personality) || saved.personality === NEUTRAL) ? saved.personality : undefined;
        const seat = seatBot(level, known);
        const mem = host.memories?.[p.id];
        if (mem && seat.level === "marshal") (seat.bot as MarshalBot).restore(this.state.gameId, p.id, mem);
        this.seats.set(p.id, seat);
      }
      const seconds = host.turnSeconds === undefined ? null : host.turnSeconds;
      this.turnMs = seconds === null ? null : seconds * 1000;
      this.lastTurn = new Map(Object.entries(host.lastTurn ?? {}));
      if (host.talk && host.talk.turn === restore.state.turn) this.talk = host.talk;
      // The history only replays exactly under the rules it was played with; a game carried on under new ones drops it.
      const h = restore.history;
      this.history = h && JSON.stringify(h.rules) === JSON.stringify(defaultRules) ? h : null;
    } else {
      this.botLevel = LEVELS.includes(settings.botLevel as BotLevel) || settings.botLevel === "mixed" ? settings.botLevel : "captain";
      this.showPersonalities = !!settings.showPersonalities;
      const table = opts.table;
      this.online = !!table;
      const people = table?.people ?? [];
      const bots = Math.max(table ? 0 : 1, Math.min(map.maxPlayers - Math.max(1, people.length), BOT_NAMES.length, Math.floor(settings.bots)));
      // Who plays each bot seat (dealt from the seed, before the game exists: a Marshal's leaders carry its personality).
      const botIds = BOT_NAMES.slice(0, bots).map((_, i) => `bot${i + 1}`);
      const levels = seatLevels(this.botLevel, settings.marshals ?? Math.ceil(bots / 2), botIds, seed);
      const style = (p: unknown): LeaderStyle | null => (typeof p === "string" && (LEADER_STYLES as readonly string[]).concat(STEWARD_STYLES).includes(p) ? (p as LeaderStyle) : null);
      // A person's seat: the names (and, session 20c, the personalities) they gave their Leader and Steward. Their
      // Steward starts running the realm (session 18).
      const personPlayer = (p: Omit<PersonSeat, "leadersRun">) => ({
        id: p.id,
        name: p.name,
        house: p.house,
        delegate: true,
        ...(p.leaderName ? { leaderName: p.leaderName } : {}),
        ...(p.stewardName ? { stewardName: p.stewardName } : {}),
        ...(style(p.leaderPersonality) ? { leaderPersonality: style(p.leaderPersonality) } : {}),
        ...(style(p.stewardPersonality) ? { stewardPersonality: style(p.stewardPersonality) } : {}),
      });
      const you: Omit<PersonSeat, "leadersRun"> = {
        // You are Gules (red) unless you chose another House; the bots take the rest in order.
        id: HUMAN_ID,
        name: "You",
        house: settings.house ?? DEFAULT_HOUSE,
        ...(settings.leaderName ? { leaderName: settings.leaderName } : {}),
        ...(settings.stewardName ? { stewardName: settings.stewardName } : {}),
        leaderPersonality: settings.leaderPersonality ?? null,
        stewardPersonality: settings.stewardPersonality ?? null,
      };
      const players = [
        ...(table ? people : [you]).map(personPlayer),
        ...BOT_NAMES.slice(0, bots).map((name, i) => {
          const p = levels[botIds[i]!]?.level === "marshal" ? style(levels[botIds[i]!]!.personality) : null;
          return { id: botIds[i]!, name, bot: true, ...(p ? { leaderPersonality: p, stewardPersonality: p } : {}) };
        }),
      ];
      if (table) for (const p of people) this.people.set(p.id, newPerson(p.id, p.leadersRun));
      else this.people.set(HUMAN_ID, newPerson(HUMAN_ID));
      const setup: NewGameOptions = {
        gameId: table?.gameId ?? `local-${seed.slice(0, 8)}`,
        seed,
        players,
        settings: {
          mode: settings.mode,
          luck: settings.luck,
          fog: settings.fog,
          // The engine just stores the timer; "No timer" is stored as the longest allowed.
          turnTimerSeconds: settings.turnSeconds ?? defaultRules.game.turnTimerSecondsMax,
          fate: settings.fate ?? true,
          diplomacy: settings.diplomacy ?? true,
          // Online there's no turn limit (Nate, Dec 15). Single player says nothing, so it keeps the rules' own.
          ...(table ? { turnCap: null } : {}),
        },
        // A harder capital spot starts with extra troops (session 23), and goes to a bot before a person (session 25;
        // always since 25b, no lobby row). The setup keeps the rule, so a save replays as it was played.
        startBonus: true,
        seatRule: "botsFirst",
        // Session 34b: the capital layouts the game is dealt from (the 200s' simulator-chosen ones), kept with the game.
        layouts: LAYOUT_VERSION,
      };
      this.state = createGame(this.ctx, setup);
      for (const [id, s] of Object.entries(levels)) this.seats.set(id, seatBot(s.level, s.personality));
      this.history = { setup, rules: defaultRules, turns: [] };
      this.turnMs = settings.turnSeconds === null || settings.turnSeconds === undefined ? null : settings.turnSeconds * 1000;
    }
    // (Session 29, Part 4: single player has your council too. `council: false` turns it off, for a test's sake.)
    this.council = opts.council ?? true;
    // A game just loaded doesn't save itself again until its next turn starts.
    this.startClock(0, !restore);
    // Online: the room's clock as it stood (a room that slept between turns carries on with the same deadline).
    if (restore && this.online && host.online) {
      this.deadline = host.online.deadline;
      this.opensAt = host.online.opensAt;
      if (host.online.pause) this.pauseState = host.online.pause;
      if (host.online.end) this.endState = host.online.end;
    }
    // Continue puts back the orders each person had queued on this turn (and, online, whether they'd locked in).
    for (const person of this.people.values()) {
      const d = host.people?.[person.id];
      const queued = d ? d.queued : person.id === HUMAN_ID ? host.queued : undefined;
      // (QA session 1a: through the cleaner too, so a queue a room saved before it had one can't stop the game.)
      const clean = queued && queued.turn === this.state.turn ? this.cleanQueue(queued.orders) : null;
      if (queued && clean && !this.state.winner && !this.isOut(person.id)) {
        queued.orders = clean;
        person.saved = clean;
        person.savedPaused = Array.isArray(queued.paused) ? queued.paused : [];
        person.restored = { orders: queued.orders, paused: person.savedPaused };
        if (d) {
          person.touched = !!d.touched;
          person.locked = !!d.locked;
        }
      }
    }
  }

  /** Carry on from a save (already read and brought up to date with `readSave`). */
  static restore(map: MapDef, save: SaveFile, now: () => number = () => Date.now(), autosave?: (save: SaveFile) => void): LocalGame {
    // (The lobby settings and seed aren't used: everything comes from the save.)
    const unused: LobbySettings = { mapId: map.id, bots: 1, botLevel: "captain", luck: 0, fog: true, mode: "classic", turnSeconds: null };
    return new LocalGame(map, unused, "", now, { restore: save, ...(autosave ? { autosave } : {}) });
  }

  /** The people at the table, in seat order (single player: just you). */
  get peopleIds(): PlayerId[] {
    return [...this.people.keys()];
  }

  private person(id: PlayerId): Person {
    const p = this.people.get(id);
    if (!p) throw new RoomRefusal("You don't have a seat in this game.");
    return p;
  }

  // ---------- QA session 1a: what comes in from a page ----------

  /** What a page's orders are checked against: this map and rules, and the seats in this game. */
  private cleanContext(): CleanContext {
    return { ...this.ctx, players: this.state.players.map((p) => p.id) };
  }

  /**
   * A page's queue through the engine's order cleaner (`cleanOrders`): each order rebuilt from its own fields and
   * checked, the ones that fail dropped. Null if it isn't a list of orders at all (or is over the 400 cap).
   */
  cleanQueue(orders: unknown): Order[] | null {
    const clean = cleanOrders(orders, this.cleanContext())?.orders;
    // (A broken deal's note is read by the other side: typed text, cleaned like any other.)
    const notes = (o: Order): Order => {
      const out = o.kind === "break" && o.note !== undefined ? { ...o, note: cleanTyped(o.note, { max: NOTE_MAX }) } : o;
      return { ...out, ...(o.fallback ? { fallback: notes(o.fallback) } : {}), ...(o.then ? { then: notes(o.then) } : {}) };
    };
    return clean ? clean.map((o) => (o.kind === "break" || o.fallback || o.then ? notes(o) : o)) : null;
  }

  /** The Leaders panel's planning request: commands checked like an order's, purses whole and not negative. */
  private cleanPlan(instructions: unknown, purses: unknown): { instructions: Record<string, Instruction | null>; purses?: Record<string, number> } {
    const ctx = this.cleanContext();
    const seats = new Set(ctx.players);
    const keyOk = (k: string) => {
      const m = /^(leader|steward):(.{1,64})$/.exec(k);
      return !!m && seats.has(m[2]!);
    };
    const entries = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? Object.entries(v).filter(([k]) => keyOk(k)).slice(0, 64) : []);
    const commands: Record<string, Instruction | null> = {};
    for (const [k, v] of entries(instructions)) {
      const i = cleanInstruction(v, ctx);
      if (i !== undefined) commands[k] = i;
    }
    if (purses === undefined || purses === null) return { instructions: commands };
    const gold: Record<string, number> = {};
    for (const [k, v] of entries(purses)) if (typeof v === "number" && Number.isFinite(v) && v >= 0) gold[k] = Math.min(v, 1e9);
    return { instructions: commands, purses: gold };
  }

  /**
   * A new turn's planning starts: start the countdown (after `replayMs` of replay plus a moment for the report; online,
   * the longest replay at the table plus 10 s), and save the game (Continue, or the room's storage, picks it up).
   */
  private startClock(replayMs: number, autosave = true) {
    this.capBots();
    // The bots talk first (offers between them answered at once; offers to people wait for them), then each person's
    // generals plan.
    if (this.talk.turn !== this.state.turn) this.botTalks();
    // (QA session 1a: last turn's queues are over: nobody's leaders plan from them, whatever was in them.)
    for (const p of this.people.values()) p.saved = [];
    for (const p of this.people.values()) {
      // Their generals' orders go in even if they never touch the turn.
      p.saved = this.generalOrders({}, undefined, p.id);
      p.savedPaused = [];
      p.touched = false;
      p.locked = false;
    }
    this.pausedLeft = null;
    const grace = this.online ? ONLINE_GRACE_MS : REPORT_GRACE_MS;
    // Online (session 27): with nobody at the table still playing (all knocked out, resigned or taken over), the bots
    // play on by themselves, a turn as soon as the last one's replay and the 10 s are over, so the game finishes.
    const nobody = this.online && this.living.length === 0;
    const running = this.turnMs !== null && !this.state.winner && (this.online || !this.isOut(HUMAN_ID));
    this.opensAt = running ? this.now() + replayMs + (replayMs ? grace : 0) : null;
    this.deadline = this.opensAt !== null ? this.opensAt + (nobody ? 0 : this.turnMs!) : null;
    // (Single player's autosave goes when the game ends; an online room keeps its game to the end, session 27: a room
    // that wakes after a deploy must find the game over, not the turn before it.)
    if (autosave && !this.trying && (!this.state.winner || this.online)) this.autosave?.(this.snapshot());
  }

  /**
   * Online, the room's safety net: nobody at the table is still playing, so nobody can agree to end it: the hard cap
   * comes back, and the bots play on for `BOTS_ONLY_TURNS` turns at most. (A game made before online games lost their
   * cap has its own still.)
   */
  private capBots() {
    if (!this.online || this.state.winner || this.state.settings.turnCap !== null || this.living.length) return;
    const capped = { turn: this.state.turn, cap: this.state.turn + BOTS_ONLY_TURNS };
    this.state = withTurnCap(this.state, capped.cap);
    if (this.history) this.history = { ...this.history, capped };
  }

  /** The current turn's clock, for the page's countdown (with the time left while paused). */
  get clock(): TurnClock | null {
    if (this.turnMs === null) return null;
    // Online, paused (session 28): the time left stands still until the pause ends.
    const p = this.pauseState.paused;
    if (p && this.deadline !== null) {
      const left = Math.max(0, this.deadline - p.startedAt);
      return { endsAt: this.now() + left, turnMs: this.turnMs, pausedLeft: left };
    }
    if (this.pausedLeft !== null) return { endsAt: this.now() + this.pausedLeft, turnMs: this.turnMs, pausedLeft: this.pausedLeft };
    return this.deadline === null ? null : { endsAt: this.deadline, turnMs: this.turnMs };
  }

  /**
   * Pause the turn timer (single player). Planning goes on; nothing locks in until you resume. A host action, so
   * M4's pause by vote can wrap it. With no timer running there's nothing to pause.
   */
  pause(): HostUpdate {
    if (this.deadline !== null) {
      this.pausedLeft = Math.max(0, this.deadline - this.now());
      this.deadline = null;
    }
    return this.update();
  }

  resume(): HostUpdate {
    if (this.pausedLeft !== null) {
      this.deadline = this.now() + this.pausedLeft;
      this.pausedLeft = null;
    }
    return this.update();
  }

  get isPaused(): boolean {
    return this.pausedLeft !== null;
  }

  get over(): boolean {
    return this.state.winner !== null;
  }

  /** The turn being planned. */
  get turn(): number {
    return this.state.turn;
  }

  /** The whole board: the host's own eyes (and the fog tests'). Never sent to anyone: pages get `viewFor` only. */
  get fullState(): GameState {
    return this.state;
  }

  /** Who won (null while the game goes on). */
  get winner(): PlayerId | null {
    return this.state.winner;
  }

  /** Online: when the planning window opens (ms, the room's clock), or null. */
  get windowOpensAt(): number | null {
    return this.opensAt;
  }

  /** The turn's length (s), or null with No timer. */
  get turnSeconds(): number | null {
    return this.turnMs === null ? null : this.turnMs / 1000;
  }

  /** The first message: the map and rules, plus this person's opening view. */
  start(id: PlayerId = HUMAN_ID): HostStart {
    const p = this.person(id);
    const restored = p.restored;
    p.restored = null;
    // Single player (QA session 1b): the last replay comes along, not marked to play; the page knows whether you saw
    // it (online, the room keeps that and adds `replay` itself).
    const last = !this.online && p.last && p.last.report.turn === this.state.turn - 1 ? { replay: { ...p.last, play: false } } : {};
    return { ...this.update(null, 0, id), map: this.ctx.map, rules: this.ctx.rules, chronicle: p.chronicle, ...(restored ? { queued: restored } : {}), ...last };
  }

  /** What this person gets: their own fogged view and report, and nothing from anyone else's seat. */
  update(report: HostUpdate["report"] = null, fastForwarded = 0, id: PlayerId = HUMAN_ID): HostUpdate {
    const p = this.person(id);
    const view = viewFor(this.ctx, this.state, id);
    const back = this.leadersBack(id, view);
    return {
      playerId: id,
      view,
      report,
      fastForwarded,
      clock: this.clock,
      // Back after a missed turn: your leaders plan with your own commands again (the page shows them as your changes).
      generalOrders: this.generalOrders(back ? this.backCommands(id) : {}, undefined, id),
      ...(back ? { leadersBack: back } : {}),
      leaderNotes: p.leaderNotes,
      offers: this.talk.turn === this.state.turn && !p.left ? [...this.talk.toHuman.filter((o) => o.to === id), ...this.openTo(id)] : [],
      ...(this.online && this.peopleOffersFor(id).length ? { talks: this.peopleOffersFor(id) } : {}),
      ...(this.state.winner || this.showPersonalities ? { seats: this.seatInfo() } : {}),
    };
  }

  /** Session 28: offers (and counters) from other people still waiting on this person's answer. */
  private openTo(id: PlayerId): Offer[] {
    // (Session 34: without its note if this reader blocks its sender.)
    return this.between.flatMap((r) => [...(r.offer.to === id && r.state === "open" ? [this.quiet(id, r.offer)] : []), ...(r.counter && r.counter.to === id && r.counterState === "open" ? [this.quiet(id, r.counter)] : [])]);
  }

  /** Online: the orders that give this person their own commands and budgets back, if a missed turn changed them. */
  private leadersBack(id: PlayerId, view: PlayerView = viewFor(this.ctx, this.state, id)): Order[] | null {
    const own = this.person(id).own;
    if (!own || this.state.winner || this.isOut(id)) return null;
    const orders = leadersBackOrders(view, own);
    return orders.length ? orders : null;
  }

  /** Their own commands, by leader key (what their leaders plan with once they're back). */
  private backCommands(id: PlayerId): Record<string, Instruction | null> {
    return Object.fromEntries(Object.entries(this.person(id).own ?? {}).map(([k, o]) => [k, o.command]));
  }

  /** Each bot seat's level and personality ("the Turtle"), for the game-over screen (or "Show personalities"). */
  private seatInfo(): Record<PlayerId, SeatInfo> {
    return Object.fromEntries([...this.seats].map(([id, s]) => [id, { level: s.level, ...(s.personality ? { personality: s.personality === NEUTRAL ? "Neutral" : personality(s.personality).title } : {}) }]));
  }

  /** How a seat talks: a Marshal with its own diplomacy, the others by their level. */
  private diplomatOf(id: PlayerId) {
    const s = this.seats.get(id);
    return s?.bot.diplomat ?? (s?.level === "recruit" ? ("recruit" as const) : ("captain" as const));
  }

  /** The people still in the game and still playing their seat (not knocked out, not left to a Marshal). */
  private get living(): PlayerId[] {
    return this.peopleIds.filter((id) => !this.isOut(id) && !this.person(id).left);
  }

  /** Is this seat played by a person right now (session 27: not one a Marshal took over)? */
  private playing(id: PlayerId): boolean {
    const p = this.people.get(id);
    return !!p && !p.left;
  }

  /** Online: the people playing their seats (the players panel marks them). */
  get playingIds(): PlayerId[] {
    return this.peopleIds.filter((id) => this.playing(id));
  }

  /** Online (session 27): the seats people left to a Marshal, why and when (public: the players panel says so). */
  get leftSeats(): Record<PlayerId, SeatLeft> {
    return Object.fromEntries([...this.people.values()].flatMap((p) => (p.left ? [[p.id, p.left] as const] : [])));
  }

  /** Online: seats that left their person on the turn just resolved (the room tells the table), taken once. */
  private leftNow: { id: PlayerId; why: SeatLeft["why"] }[] = [];
  takeLeftNow(): { id: PlayerId; why: SeatLeft["why"] }[] {
    const out = this.leftNow;
    this.leftNow = [];
    return out;
  }

  /**
   * Session 27: a Marshal (Neutral) takes this person's seat for the rest of the game: they resigned, or missed three
   * turns in a row. They can still open the game and watch it from their seat. Returns false if it already happened.
   */
  private handOver(id: PlayerId, why: SeatLeft["why"]): boolean {
    const p = this.person(id);
    if (p.left || this.isOut(id) || this.state.winner) return false;
    p.left = { why, turn: this.state.turn };
    this.lapseFor(id);
    p.saved = [];
    p.savedPaused = [];
    p.touched = false;
    p.locked = false;
    p.own = null;
    this.seats.set(id, seatBot("marshal", NEUTRAL));
    this.leftNow.push({ id, why });
    return true;
  }

  /**
   * Online: this person resigns. A Marshal plays their seat from this turn on (their orders this turn are dropped).
   * If everyone still playing has locked in, the turn resolves now: each person's update, else null.
   */
  resign(id: PlayerId): Map<PlayerId, HostUpdate> | null {
    if (!this.handOver(id, "resigned")) return null;
    // (Nobody left playing, or everyone still playing has locked in: nothing to wait for. A vote to end the game that
    // waited on them comes first: the room settles it next.)
    return this.allIn() ? this.resolveTable(false) : null;
  }

  /**
   * Diplomacy, as planning starts (a host action: in M4 the same offers travel between people). Each bot, in seat
   * order, proposes; an offer to another bot is answered at once; one to a person waits for them.
   */
  private botTalks() {
    this.talk = { turn: this.state.turn, orders: {}, toHuman: [] };
    if (!this.state.settings.diplomacy || this.state.winner) return;
    const bots = this.state.players.filter((p) => !this.playing(p.id) && p.eliminatedTurn === null).map((p) => ({ id: p.id, level: this.diplomatOf(p.id) }));
    const living = this.living;
    // (Single player passes you alone, as it always has.)
    const humans = this.online ? living : living.length ? HUMAN_ID : null;
    const t = negotiate(this.ctx, bots, (id) => viewFor(this.ctx, this.state, id), (id) => this.lastTurn.get(id), humans);
    this.talk = { turn: this.state.turn, orders: t.orders, toHuman: t.toHuman };
  }

  /** Deals both sides have confirmed this planning phase (the people's with the bots' answers, and the bots' own). */
  private agreed(people: Record<PlayerId, readonly Order[]> = this.savedOrders()): Offer[] {
    return agreedIn({ ...this.talk.orders, ...this.withPeopleDeals(people) });
  }

  // ---------- Session 28: deals between people ----------

  /** This turn's offers between people (empty on a new turn: they lapse with it). */
  private get between(): PeopleOffer[] {
    if (this.talk.turn !== this.state.turn) return [];
    return (this.talk.between ??= []);
  }

  /** Seats whose offers changed (the room tells them), taken once. */
  private talkChanged = new Set<PlayerId>();
  takeTalkChanges(): PlayerId[] {
    const out = [...this.talkChanged];
    this.talkChanged.clear();
    return out;
  }

  /**
   * Session 34: does this reader block that seat's person? (The room sets it.) A deal from them still reaches the
   * reader, as the game's own business, but without its note: their words are chat, and a block stops their words.
   */
  blocks: (reader: PlayerId, from: PlayerId) => boolean = () => false;

  /** The offers between people this seat is a side of (never anyone else's). */
  peopleOffersFor(id: PlayerId): PeopleOffer[] {
    const mine = this.between.filter((r) => r.offer.from === id || r.offer.to === id);
    return mine.map((r) => ({ ...r, offer: this.quiet(id, r.offer), ...(r.counter ? { counter: this.quiet(id, r.counter) } : {}) }));
  }

  /** Session 34: an offer as this reader gets it (without its note if they block its sender). */
  private quiet(id: PlayerId, o: Offer): Offer {
    return o.from !== id && o.note !== undefined && this.blocks(id, o.from) ? (({ note: _n, ...rest }) => rest)(o) : o;
  }

  private nameOf(id: PlayerId): string {
    return this.state.players.find((p) => p.id === id)?.name ?? id;
  }

  /** Can this person take part in a deal between people right now (playing, still in, the game going on)? */
  private dealing(id: PlayerId): boolean {
    return this.online && this.playing(id) && !this.isOut(id) && !this.state.winner && this.state.settings.diplomacy !== false;
  }

  /**
   * A person's offer (or counteroffer) to another person: the room keeps it and relays it to the other side at once.
   * Null if it went, else the sentence saying why not. Nothing is answered for anyone: the other person answers in
   * their own planning window, or the offer lapses when they lock in.
   */
  offerToPerson(sent: Offer, from: PlayerId): string | null {
    // (QA session 1a, QA1-24: rebuilt from its own fields and every one checked, terms too, before it's kept.)
    const raw = cleanOffer(sent, this.cleanContext());
    if (!raw) return PEOPLE_DEAL_TEXT.cant;
    const to = raw.to;
    if (raw.from !== from || to === from || !this.dealing(from) || !this.people.has(to) || !this.dealing(to)) return PEOPLE_DEAL_TEXT.cant;
    if (termsProblem(this.ctx.rules, raw.terms)) return PEOPLE_DEAL_TEXT.cant;
    if (this.person(from).locked) return PEOPLE_DEAL_TEXT.youLocked;
    // (QA session 1a: the shared cleaner for typed text, cut by code point.)
    const note = cleanTyped(raw.note, { max: NOTE_MAX }) || undefined;
    const offer: Offer = { id: raw.id.slice(0, 60), from, to, terms: raw.terms, bond: raw.bond, ...(raw.counterTo ? { counterTo: String(raw.counterTo) } : {}), ...(note ? { note } : {}) };
    const all = this.between;
    if (all.some((r) => (r.offer.from === from && r.offer.id === offer.id) || (r.counter?.from === from && r.counter.id === offer.id))) return PEOPLE_DEAL_TEXT.cant;
    if (offer.counterTo) {
      const r = all.find((x) => x.offer.id === offer.counterTo && x.offer.from === to && x.offer.to === from);
      if (!r) {
        // A counter to a counter: it's answered, never countered again.
        return all.some((x) => x.counter?.id === offer.counterTo && x.counter?.from === to) ? PEOPLE_DEAL_TEXT.noSecondCounter : PEOPLE_DEAL_TEXT.notOpen;
      }
      if (r.state !== "open" || r.counter) return PEOPLE_DEAL_TEXT.notOpen;
      if (this.person(to).locked) return PEOPLE_DEAL_TEXT.counterLocked(this.nameOf(to));
      r.state = "countered";
      r.counter = offer;
      r.counterState = "open";
    } else {
      if (this.person(to).locked) return PEOPLE_DEAL_TEXT.lockedIn(this.nameOf(to));
      if (all.filter((x) => x.offer.from === from && x.offer.to === to).length >= OFFERS_PER_PERSON) return PEOPLE_DEAL_TEXT.tooMany(this.nameOf(to));
      all.push({ offer, state: "open" });
    }
    this.talkChanged.add(from).add(to);
    return null;
  }

  /** A person answers another person's offer (or their counter to it): yes or no. Null if taken, else why not. */
  answerPerson(proposer: PlayerId, offerId: string, accept: boolean, by: PlayerId): string | null {
    if (!this.dealing(by)) return PEOPLE_DEAL_TEXT.cant;
    if (this.person(by).locked) return PEOPLE_DEAL_TEXT.youLocked;
    for (const r of this.between) {
      if (r.offer.from === proposer && r.offer.id === offerId && r.offer.to === by) {
        if (r.state !== "open") return PEOPLE_DEAL_TEXT.notOpen;
        r.state = accept ? "accepted" : "declined";
      } else if (r.counter && r.counter.from === proposer && r.counter.id === offerId && r.counter.to === by) {
        if (r.counterState !== "open") return PEOPLE_DEAL_TEXT.notOpen;
        r.counterState = accept ? "accepted" : "declined";
      } else continue;
      this.talkChanged.add(proposer).add(by);
      return null;
    }
    return PEOPLE_DEAL_TEXT.notOpen;
  }

  /** The proposer takes their offer (or counter) back before locking in. Null if done, else why not. */
  withdrawOffer(offerId: string, by: PlayerId): string | null {
    if (!this.dealing(by) || this.person(by).locked) return PEOPLE_DEAL_TEXT.notOpen;
    for (const r of this.between) {
      if (r.offer.from === by && r.offer.id === offerId && (r.state === "open" || r.state === "accepted")) {
        r.state = "withdrawn";
        this.talkChanged.add(by).add(r.offer.to);
        return null;
      }
      if (r.counter && r.counter.from === by && r.counter.id === offerId && (r.counterState === "open" || r.counterState === "accepted")) {
        r.counterState = "withdrawn";
        this.talkChanged.add(by).add(r.counter.to);
        return null;
      }
    }
    return PEOPLE_DEAL_TEXT.notOpen;
  }

  /** Someone locked in (or left): what still waited on their answer lapses now, and its proposer is told. */
  private lapseFor(id: PlayerId) {
    for (const r of this.between) {
      if (r.offer.to === id && r.state === "open") {
        r.state = "lapsed";
        this.talkChanged.add(id).add(r.offer.from);
      }
      if (r.counter && r.counter.to === id && r.counterState === "open") {
        r.counterState = "lapsed";
        this.talkChanged.add(id).add(r.counter.from);
      }
    }
  }

  /**
   * The people's diplomacy as the room holds it, as orders: each offer it relayed (and not withdrawn) as its
   * proposer's `propose`, each answer it took as the answerer's `answer`. A page's own propose and answer orders between
   * people are replaced by these: a deal between people starts only from what the room relayed and both sides said.
   */
  private withPeopleDeals(orders: Record<PlayerId, readonly Order[]>): Record<PlayerId, Order[]> {
    const out: Record<PlayerId, Order[]> = Object.fromEntries(Object.entries(orders).map(([id, o]) => [id, [...o]]));
    if (!this.online) return out;
    const people = new Set(this.peopleIds);
    for (const id of Object.keys(out)) out[id] = out[id]!.filter((o) => !(o.kind === "propose" && people.has(o.offer?.to)) && !(o.kind === "answer" && people.has(o.from)));
    const add = (p: PlayerId, o: Order) => void out[p]?.push(o);
    for (const r of this.between) {
      const { offer, counter } = r;
      if (r.state !== "withdrawn") add(offer.from, { id: `propose-${offer.id}`, kind: "propose", offer });
      if (r.state === "accepted" || r.state === "declined" || r.state === "countered") add(offer.to, answerOrder(offer, r.state === "accepted"));
      if (counter && r.counterState !== "withdrawn") {
        add(counter.from, { id: `propose-${counter.id}`, kind: "propose", offer: counter });
        if (r.counterState === "accepted" || r.counterState === "declined") add(counter.to, answerOrder(counter, r.counterState === "accepted"));
      }
    }
    return out;
  }

  /** Each person's orders as they stand. */
  private savedOrders(): Record<PlayerId, Order[]> {
    return Object.fromEntries([...this.people.values()].map((p) => [p.id, p.saved]));
  }

  /**
   * A person offers a bot a deal: it answers at once, from its own view, with its reason (and maybe a counteroffer).
   * Its answer is kept as its order for this turn; the offer goes in with the person's orders (the page adds it).
   */
  propose(sent: Offer, from: PlayerId = HUMAN_ID): Answer {
    // (QA session 1a: a page's offer, rebuilt and checked first.)
    const offer = cleanOffer(sent, this.cleanContext());
    const bot = offer && this.state.players.find((p) => p.id === offer.to);
    if (!offer || offer.from !== from || !this.playing(from) || !bot || this.playing(bot.id) || bot.eliminatedTurn !== null || this.state.winner || this.isOut(from) || !this.state.settings.diplomacy)
      return { accept: false, reason: "That offer can't be made." };
    const view = withAgreed(viewFor(this.ctx, this.state, bot.id), this.agreed());
    const answer = judgeBy(this.ctx, this.diplomatOf(bot.id), view, offer, this.lastTurn.get(bot.id));
    // A later answer to the same offer replaces an earlier one.
    const list = (this.talk.orders[bot.id] ?? []).filter((o) => !(o.kind === "answer" && o.from === from && o.offer === offer.id) && !(o.kind === "propose" && o.offer.counterTo === offer.id));
    list.push(answerOrder(offer, answer.accept));
    if (answer.counter) list.push({ id: `propose-${answer.counter.id}`, kind: "propose", offer: answer.counter });
    this.talk.orders[bot.id] = list;
    return answer;
  }

  /**
   * Your leaders' orders for this turn (session 18), written from your view as planning starts (and again when you
   * change a command: `instructions` overrides the standing ones, by leader key; `purses` after gold you take back).
   * The same view, memory and commands always give the same orders, so it doesn't matter whether they're worked out
   * here, on the page, or (M4) on the server.
   */
  generalOrders(instructions: Record<string, Instruction | null> = {}, purses?: Record<string, number>, id: PlayerId = HUMAN_ID): Order[] {
    return this.leaderOrders(instructions, purses, id).orders;
  }

  /** Your leaders' orders, and what each is up to this turn (a line for the Leaders panel). */
  leaderOrders(sentInstructions: Record<string, Instruction | null> = {}, sentPurses?: Record<string, number>, id: PlayerId = HUMAN_ID): { orders: Order[]; notes: Record<string, LeaderNote> } {
    const p = this.person(id);
    // (QA session 1a: what a page asks its leaders to plan with is checked like its orders.)
    const { instructions, purses } = this.cleanPlan(sentInstructions, sentPurses);
    // (Session 32: no leaders planning, no notes either: a knocked-out person was sent last turn's notes.)
    if (this.state.winner || this.isOut(id) || p.left) return { orders: [], notes: (p.leaderNotes = {}) };
    // Your leaders plan knowing the deals you've agreed this turn (they start before any move).
    const view = withAgreed(viewFor(this.ctx, this.state, id), this.agreed());
    const last = this.lastTurn.get(id);
    const plan = planLeaders({ ctx: this.ctx, view, memory: p.leaderMemory, commands: instructions, ...(purses ? { purses } : {}), ...(last ? { lastTurn: last } : {}) });
    p.leaderNotes = plan.notes;
    return { orders: plan.orders, notes: plan.notes };
  }

  /** Is this person out of the game while it goes on? */
  isOut(id: PlayerId): boolean {
    return this.state.players.find((p) => p.id === id)!.eliminatedTurn !== null;
  }

  private botOrders(people: Record<PlayerId, readonly Order[]>): OrdersByPlayer {
    const orders: OrdersByPlayer = {};
    // What everyone agreed this planning phase: each bot plans its moves knowing it (the deals start before any move).
    const now = this.talk.turn === this.state.turn;
    const agreed = now ? this.agreed(people) : [];
    for (const p of this.state.players) {
      if (this.playing(p.id)) continue;
      if (p.eliminatedTurn === null)
        orders[p.id] = [
          // A seat a Marshal took from a person (session 27): its leaders' purses come home first.
          ...(this.people.get(p.id)?.left ? pursesHome(viewFor(this.ctx, this.state, p.id)) : []),
          ...((now && this.talk.orders[p.id]) || []),
          ...(this.seats.get(p.id)?.bot ?? captainBot).plan(this.ctx, withAgreed(viewFor(this.ctx, this.state, p.id), agreed), this.lastTurn.get(p.id)),
        ];
      // Knocked-out bots are the Fallen: they play world events against whoever leads.
      else if (this.state.settings.fallen) orders[p.id] = fallenBot.plan(this.ctx, viewFor(this.ctx, this.state, p.id));
    }
    return orders;
  }

  /**
   * Resolve one turn with each person's orders (null: nobody at the table orders anything, as when the bots play on
   * to the end) and return each person's report of it.
   *
   * QA session 1a (QA1-23): a turn that can't be played (resolving it, or planning the next, throws) never stops the
   * table. Everything is put back as it was, each person's orders are tried alone to find whose stop it, and the turn
   * is played without just those (each of them is told: `takeHeldGround`). Only if it still can't be played with
   * nobody's orders at all does the error go on.
   */
  private play(peopleOrders: Record<PlayerId, Order[]> | null, beforeNextTurn?: () => void): Map<PlayerId, TurnReport> {
    const cp = this.checkpoint();
    try {
      return this.playOnce(peopleOrders, beforeNextTurn);
    } catch (e) {
      this.rollback(cp);
      this.log(`turn ${this.state.turn} couldn't be played as ordered: ${errorText(e)}`);
      if (!peopleOrders) throw e;
      const ids = Object.keys(peopleOrders);
      const alone = (id: PlayerId) => Object.fromEntries(ids.map((x) => [x, x === id ? peopleOrders[x]! : []]));
      const seats = ids.filter((id) => peopleOrders[id]!.length > 0);
      const blocked = seats.filter((id) => !this.trial(alone(id), beforeNextTurn));
      // (Nobody's alone: it's how they meet. Then nobody's orders go in, as before session 1a.)
      const drop = new Set(blocked.length ? blocked : seats);
      const without = (gone: Set<PlayerId>) => Object.fromEntries(ids.map((x) => [x, gone.has(x) ? [] : peopleOrders[x]!]));
      let reports: Map<PlayerId, TurnReport>;
      try {
        reports = this.playOnce(without(drop), beforeNextTurn);
      } catch {
        this.rollback(cp);
        seats.forEach((x) => drop.add(x));
        try {
          reports = this.playOnce(without(drop), beforeNextTurn);
        } catch (again) {
          // (Not the people's orders at all: the game stays exactly as it was, and the error goes on.)
          this.rollback(cp);
          throw again;
        }
      }
      this.log(`turn ${cp.state.turn} played without the orders of ${[...drop].join(", ")}`);
      this.ranNow = this.ranNow.filter((x) => !drop.has(x));
      for (const id of drop) if (!this.heldGround.includes(id)) this.heldGround.push(id);
      return reports;
    }
  }

  /** People whose orders a turn was played without (QA session 1a); the room tells each of them, once. */
  private heldGround: PlayerId[] = [];
  takeHeldGround(): PlayerId[] {
    const out = this.heldGround;
    this.heldGround = [];
    return out;
  }

  /** Where the room's log lines go (the room sets it; single player says nothing). */
  log: (line: string) => void = () => {};

  /** Does the turn play with these orders? Tried on the game as it stands, then everything is put back. */
  private trial(peopleOrders: Record<PlayerId, Order[]>, beforeNextTurn?: () => void): boolean {
    const cp = this.checkpoint();
    this.trying = true;
    try {
      this.playOnce(peopleOrders, beforeNextTurn);
      return true;
    } catch {
      return false;
    } finally {
      this.rollback(cp);
      this.trying = false;
    }
  }

  /** A trial run is going on: nothing is saved. */
  private trying = false;

  /** Everything a turn's play changes, so a turn that throws can be put back as if it never started. */
  private checkpoint() {
    return {
      state: this.state,
      lastTurn: this.lastTurn,
      talk: { ...this.talk, ...(this.talk.between ? { between: this.talk.between.map((r) => ({ ...r })) } : {}) },
      talkChanged: new Set(this.talkChanged),
      ranNow: [...this.ranNow],
      pauseState: this.pauseState,
      endState: this.endState,
      cutShort: this.cutShort,
      cloudLifted: this.cloudLifted,
      history: this.history,
      turns: this.history?.turns.length ?? 0,
      clock: { deadline: this.deadline, opensAt: this.opensAt, pausedLeft: this.pausedLeft },
      leftNow: this.leftNow.length,
      people: [...this.people.values()].map((p) => ({ p, copy: { ...p }, chronicle: p.chronicle.length })),
      seats: new Map(this.seats),
      memories: [...this.seats].flatMap(([id, seat]) => (seat.level === "marshal" ? [{ id, bot: seat.bot as MarshalBot, memory: (seat.bot as MarshalBot).memoryOf(this.state.gameId, id) }] : [])),
    };
  }

  private rollback(cp: ReturnType<LocalGame["checkpoint"]>) {
    this.state = cp.state;
    this.lastTurn = cp.lastTurn;
    this.talk = cp.talk;
    this.talkChanged = cp.talkChanged;
    this.ranNow = cp.ranNow;
    this.pauseState = cp.pauseState;
    this.cloudLifted = cp.cloudLifted;
    this.endState = cp.endState;
    this.cutShort = cp.cutShort;
    this.history = cp.history;
    if (this.history) this.history.turns.length = cp.turns;
    ({ deadline: this.deadline, opensAt: this.opensAt, pausedLeft: this.pausedLeft } = cp.clock);
    this.leftNow.length = cp.leftNow;
    for (const { p, copy, chronicle } of cp.people) {
      Object.assign(p, copy);
      p.chronicle.length = chronicle;
    }
    this.seats = cp.seats;
    for (const m of cp.memories) m.bot.restore(this.state.gameId, m.id, m.memory ?? freshMemory());
  }

  /** One try at the turn (see `play`). */
  private playOnce(sent: Record<PlayerId, Order[]> | null, beforeNextTurn?: () => void): Map<PlayerId, TurnReport> {
    // (Online, the people's deals as the room relayed them stand in for their own propose and answer orders.)
    const peopleOrders = sent ? this.withPeopleDeals(sent) : null;
    const before = this.state;
    // Their leaders take this turn in (what they remember for next turn's plans).
    for (const p of this.people.values())
      if (!this.isOut(p.id) && !p.left) p.leaderMemory = think(this.ctx, viewFor(this.ctx, before, p.id), marshalData.judgement, p.leaderMemory, this.lastTurn.get(p.id)).memory;
    const orders = peopleOrders ? { ...this.botOrders(peopleOrders), ...peopleOrders } : this.botOrders({});
    const result = resolveTurn(this.ctx, before, orders);
    this.history?.turns.push(orders);
    this.state = result.state;
    // What each seat watched in this turn's replay (only its own view), for its next plan.
    this.lastTurn = new Map(this.state.players.filter((p) => p.eliminatedTurn === null).map((p) => [p.id, replayFor(this.ctx, before, result, p.id)]));
    // Session 33, blackout: the bots whose own map went from mostly cloud to mostly seen this turn (seen land stays
    // seen, so once a game each), for their one line about it in the table chat. Only how much of it is cloud.
    const cloudy = (s: GameState, id: PlayerId) => Object.values(viewFor(this.ctx, s, id).territories).filter((t) => t.detail === "fogged" && t.unknown).length * 2 >= this.ctx.map.territories.length;
    this.cloudLifted = before.settings.fog === "blackout" ? this.chatBots().filter((b) => b.voice && cloudy(before, b.id) && !cloudy(this.state, b.id)).map((b) => b.id) : [];
    const reports = new Map<PlayerId, TurnReport>();
    let longest = 0;
    for (const p of this.people.values()) {
      const events = this.lastTurn.get(p.id) ?? replayFor(this.ctx, before, result, p.id);
      // (Knocked out, or watching a Marshal play their seat: their leaders say nothing.)
      const out = this.isOut(p.id) || !!p.left;
      // What their leaders say about the turn, from their own view and replay only (session 22).
      const said = out ? null : leaderVoices(this.ctx, viewFor(this.ctx, before, p.id), viewFor(this.ctx, this.state, p.id), events, p.voiceMemory);
      if (said) p.voiceMemory = said.memory;
      // Session 29, your council: a question now and then (and a line when the last one lapsed), from the same view.
      const council = out || !this.council ? null : councilTurn({ ctx: this.ctx, before: viewFor(this.ctx, before, p.id), after: viewFor(this.ctx, this.state, p.id), events, memory: p.voiceMemory, orders: peopleOrders?.[p.id] ?? [], spoken: said?.lines ?? [] });
      if (council) p.voiceMemory = council.memory;
      // (A question covers its leader's own warning that turn: "Purse is empty." then "Purse is empty. A share?")
      const covered = council?.ask ? COVERED[council.ask.situation] : undefined;
      const voices = [...(said?.lines ?? []).filter((v) => !(covered?.includes(v.situation) && v.leader === council!.ask!.leader)), ...(council?.lines ?? [])];
      // Their comeback (session 23), from their own land only.
      const back = out ? null : comebackStep(p.voiceMemory.comeback, ownLand(viewFor(this.ctx, this.state, p.id)), before.turn);
      if (back) p.voiceMemory = { ...p.voiceMemory, comeback: back.memory };
      // Session 29, Part 4: single player's table chat: what the bots say to you about the turn, from your own replay
      // (online, the room says it through chat instead). Words only.
      let table: TurnReport["table"];
      if (!this.online && !out && this.council) {
        const bots = this.chatBots();
        const said = tableTalk({ ctx: this.ctx, game: this.state.gameId, reader: p.id, before: viewFor(this.ctx, before, p.id), after: viewFor(this.ctx, this.state, p.id), events, bots, last: p.voiceMemory.botLast ?? {}, cloud: this.cloudLifted });
        if (said.length) {
          p.voiceMemory = { ...p.voiceMemory, botLast: { ...(p.voiceMemory.botLast ?? {}), ...Object.fromEntries(said.map((s) => [s.bot, before.turn])) } };
          table = said.map((s) => {
            const b = bots.find((x) => x.id === s.bot)!;
            return { bot: s.bot, name: b.name, house: b.house, text: s.text };
          });
        }
      }
      const report: TurnReport = {
        turn: before.turn,
        events,
        ...(voices.length ? { voices } : {}),
        ...(council?.ask ? { ask: council.ask } : {}),
        ...(table ? { table } : {}),
        ...(back?.card ? { comeback: true as const } : {}),
        ...(this.ranNow.length ? { ranByLeaders: [...this.ranNow] } : {}),
      };
      p.chronicle.push(chronicleOf(report));
      // (Single player too since QA session 1b: Continue plays a replay a reload cut short.)
      p.last = { before: viewFor(this.ctx, before, p.id), report };
      reports.set(p.id, report);
      longest = Math.max(longest, buildTimeline(report.events).total);
    }
    this.ranNow = [];
    // (A vote or pause belongs to the planning window that just ended. A pause's still open didn't pass; the turn
    // waits for one to end the game: `allIn`.)
    this.cutShort ||= !!this.pauseState.vote;
    this.pauseState = { used: this.pauseState.used };
    this.endState = { asked: [] };
    beforeNextTurn?.();
    this.startClock(longest);
    return reports;
  }

  /** Lock in your orders for `turn`. If that turn has already been locked in (the timer beat you to it), nothing changes. */
  lockIn(sent: Order[], turn: number = this.state.turn): HostUpdate {
    if (this.state.winner) throw new RoomRefusal("The game is over");
    if (this.isOut(HUMAN_ID)) throw new RoomRefusal("You've been knocked out");
    const humanOrders = this.cleanQueue(sent);
    if (!humanOrders) throw new RoomRefusal(ORDERS_UNREADABLE);
    if (turn !== this.state.turn) return this.update();
    return this.update(this.play({ [HUMAN_ID]: humanOrders }).get(HUMAN_ID)!);
  }

  /**
   * Online: a person locks in their orders for `turn`. The turn resolves once everyone still in the game has (the plan:
   * a turn ends early when everyone has locked in). Returns each person's update if it resolved, or null if the table
   * is still waiting on someone (or the turn has already moved on).
   */
  lockInFor(id: PlayerId, sent: Order[], turn: number): Map<PlayerId, HostUpdate> | null {
    const p = this.person(id);
    if (this.state.winner) throw new RoomRefusal("The game is over");
    if (this.isOut(id)) throw new RoomRefusal("You've been knocked out");
    if (p.left) throw new RoomRefusal(SEAT_LEFT_TEXT);
    const orders = this.cleanQueue(sent);
    if (!orders) throw new RoomRefusal(ORDERS_UNREADABLE);
    if (turn !== this.state.turn) return null;
    p.saved = orders;
    p.touched = true;
    p.locked = true;
    // (Offers still waiting on their answer lapse now: they can't answer once locked in.)
    this.lapseFor(id);
    return this.allIn() ? this.resolveTable(false) : null;
  }

  /** Online: who the table is still waiting on this turn (people still in the game who haven't locked in). */
  get waitingOn(): PlayerId[] {
    return this.state.winner ? [] : this.living.filter((id) => !this.person(id).locked);
  }

  /** Online (session 27): the people still playing who have locked in this turn (public: the players panel ticks them). */
  get readyIds(): PlayerId[] {
    return this.state.winner ? [] : this.living.filter((id) => this.person(id).locked);
  }

  /** Online: has this person locked in this turn? */
  lockedIn(id: PlayerId): boolean {
    return this.person(id).locked;
  }

  /**
   * Online: resolve the turn with everyone's orders. Someone who never sent any this turn missed it: with "my leaders
   * run my House" on, their Leader and Steward play it (Run the military 80%, Run the realm 20%); with it off, their
   * House holds still. Anyone else's queue goes in as they left it.
   */
  private resolveTable(auto: boolean): Map<PlayerId, HostUpdate> {
    const orders: Record<PlayerId, Order[]> = {};
    this.ranNow = [];
    // Missed turns in a row: three, and a Marshal takes the seat once this turn has resolved.
    const takeOver: PlayerId[] = [];
    for (const p of this.people.values()) {
      if (this.isOut(p.id) || p.left) continue;
      p.missed = p.locked || p.touched ? 0 : p.missed + 1;
      if (p.missed >= TAKEOVER_MISSES) takeOver.push(p.id);
    }
    for (const p of this.people.values()) {
      if (this.isOut(p.id) || p.left) continue;
      if (p.locked || p.touched) orders[p.id] = p.saved;
      else if (p.leadersRun) {
        const last = this.lastTurn.get(p.id);
        const view = viewFor(this.ctx, this.state, p.id);
        // Their own commands and budgets, kept from the first missed turn in a row (they come back with the person).
        p.own ??= ownLeaders(view);
        // (QA session 1a: if their leaders can't plan, the House holds still rather than the table stopping.)
        try {
          orders[p.id] = leadersRunHouse(this.ctx, withAgreed(view, this.agreed()), p.leaderMemory, last).orders;
          this.ranNow.push(p.id);
        } catch (e) {
          this.log(`leaders couldn't run ${p.id}'s House: ${errorText(e)}`);
          orders[p.id] = [];
        }
      } else orders[p.id] = [];
    }
    const locked = new Set(this.peopleIds.filter((id) => this.person(id).locked));
    // Someone who played this turn themselves sent their own commands back with it (or chose new ones).
    for (const p of this.people.values()) if (p.locked || p.touched) p.own = null;
    // (The Marshal takes over between this turn's resolution and the next turn's planning.)
    const handOver = () => takeOver.forEach((id) => this.handOver(id, "taken"));
    // (QA session 1a: if the turn can't be played, `play` finds whose orders stop it and plays it without them.)
    const reports = this.play(orders, handOver);
    return new Map(this.peopleIds.map((id) => [id, { ...this.update(reports.get(id)!, 0, id), ...(auto && !locked.has(id) ? { autoLocked: true } : {}) }]));
  }

  /**
   * The page's latest orders for this turn; these lock in if time runs out, and Continue puts them back. Returns
   * whether they were for this turn (so the host knows to save them).
   */
  saveOrders(sent: Order[], turn: number, paused: PlayerId[] = [], id: PlayerId = HUMAN_ID): boolean {
    const p = this.person(id);
    if (turn !== this.state.turn || this.state.winner || this.isOut(id) || p.locked || p.left) return false;
    const orders = this.cleanQueue(sent);
    if (!orders) return false;
    p.saved = orders;
    p.savedPaused = Array.isArray(paused) ? paused.filter((x) => typeof x === "string").slice(0, 64) : [];
    p.touched = true;
    return true;
  }

  /** When the timer should next be checked (ms, host clock), or null if there's no countdown. */
  get nextDeadline(): number | null {
    return this.deadline;
  }

  // ---------- Session 28: pause by vote ----------

  /** When the room must wake next: the deadline, or sooner a vote's 60 s or a pause's end. */
  get alarmAt(): number | null {
    if (this.state.winner) return null;
    if (this.pauseState.paused) return this.pauseState.paused.endsAt;
    // (One vote at a time: a pause's, or one to end the game.)
    const v = this.pauseState.vote?.endsAt ?? this.endState.vote?.endsAt ?? null;
    if (v !== null && this.deadline !== null) return Math.min(v, this.deadline);
    return v ?? this.deadline;
  }

  get pauseInfo(): Readonly<PauseState> {
    return this.pauseState;
  }

  get isPausedOnline(): boolean {
    return !!this.pauseState.paused;
  }

  /** Is the planning window open (the countdown running, not the replay or its 10 s)? */
  private planning(): boolean {
    return this.online && !this.state.winner && this.deadline !== null && (this.opensAt === null || this.now() >= this.opensAt) && this.now() < this.deadline;
  }

  /** Someone asks for a pause. Null if the vote is open (or the pause started at once), else why not. */
  askPause(by: PlayerId): { error: string } | { news: PauseNews } {
    if (!this.living.includes(by)) return { error: PAUSE_TEXT.notNow };
    if (!this.planning()) return { error: PAUSE_TEXT.notNow };
    if (this.pauseState.vote || this.pauseState.paused) return { error: PAUSE_TEXT.busy };
    if (this.endState.vote) return { error: PAUSE_TEXT.voting };
    if ((this.pauseState.used[by] ?? 0) >= PAUSES_EACH) return { error: PAUSE_TEXT.used };
    this.pauseState.vote = { by, endsAt: this.now() + PAUSE_VOTE_MS, yes: [by] };
    // Bots agree at once; with nobody else to ask, it starts now.
    return { news: this.settleVote() ?? { kind: "asked" } };
  }

  /** A person answers the vote. One No and it fails; everyone yes and the pause starts. */
  answerPause(by: PlayerId, yes: boolean): { error: string } | { news: PauseNews | null } {
    const v = this.pauseState.vote;
    if (!v || !this.living.includes(by)) return { error: PAUSE_TEXT.noVote };
    if (!yes) {
      delete this.pauseState.vote;
      return { news: { kind: "failed", why: "no", who: [by] } };
    }
    if (!v.yes.includes(by)) v.yes.push(by);
    return { news: this.settleVote() };
  }

  /** Everyone still playing has agreed: the pause starts (and counts against whoever asked). */
  private settleVote(): PauseNews | null {
    const v = this.pauseState.vote;
    if (!v) return null;
    if (!this.living.every((id) => v.yes.includes(id))) return null;
    delete this.pauseState.vote;
    const now = this.now();
    this.pauseState.paused = { by: v.by, startedAt: now, endsAt: now + PAUSE_MAX_MS, ready: [] };
    this.pauseState.used[v.by] = (this.pauseState.used[v.by] ?? 0) + 1;
    return { kind: "started" };
  }

  /** Someone says they're ready to go on (or pressed Lock in while paused). Everyone ready ends it early. */
  readyPause(by: PlayerId): { error: string } | { news: PauseNews } {
    const p = this.pauseState.paused;
    if (!p || !this.living.includes(by)) return { error: PAUSE_TEXT.notPaused };
    if (!p.ready.includes(by)) p.ready.push(by);
    if (this.living.every((id) => p.ready.includes(id))) return { news: this.endPause(true) };
    return { news: { kind: "ready" } };
  }

  /** The pause ends: the deadline moves on by the time it lasted. */
  private endPause(early: boolean): PauseNews {
    const p = this.pauseState.paused!;
    const lasted = Math.max(0, Math.min(this.now(), p.endsAt) - p.startedAt);
    if (this.deadline !== null) this.deadline += lasted;
    delete this.pauseState.paused;
    return { kind: "ended", early };
  }

  /**
   * The room woke: a vote whose 60 s are up fails, a pause whose 15 minutes are up ends, someone who left the table
   * no longer holds things up. What happened, or null.
   */
  tickPause(): PauseNews | null {
    const now = this.now();
    const v = this.pauseState.vote;
    if (v) {
      const settled = this.settleVote();
      if (settled) return settled;
      if (now >= v.endsAt) {
        delete this.pauseState.vote;
        return { kind: "failed", why: "time", who: this.living.filter((id) => !v.yes.includes(id)) };
      }
    }
    const p = this.pauseState.paused;
    if (p) {
      if (now >= p.endsAt) return this.endPause(false);
      if (this.living.every((id) => p.ready.includes(id))) return this.endPause(true);
    }
    return null;
  }

  // ---------- The loop's F1: ending an online game by agreement ----------

  get endInfo(): Readonly<EndState> {
    return this.endState;
  }

  /** Did the last turn resolve with a pause vote open? (Once.) */
  takeCutShort(): boolean {
    const out = this.cutShort;
    this.cutShort = false;
    return out;
  }

  /**
   * Nothing to wait for this turn: everyone still playing has locked in, and no vote to end the game is open (the turn
   * waits for it, a minute at most, or on long turns until its clock runs out: locking in right after asking must not
   * throw the question away, and one "Play on" lets the turn go).
   */
  private allIn(): boolean {
    const v = this.endState.vote;
    const living = this.living;
    return living.every((id) => this.person(id).locked) && !(living.length && v && this.now() < v.endsAt);
  }

  /** A vote that held the turn is over and the game goes on: the turn resolves now if everyone had locked in. */
  resolveHeld(): Map<PlayerId, HostUpdate> | null {
    return !this.state.winner && this.living.length && this.allIn() ? this.resolveTable(false) : null;
  }

  /**
   * Someone still playing asks to end the game here, on points, in the turn their page was on. Alone with bots, it ends
   * at once (bots don't vote), but only if their page knew they were alone (`alone`): someone may have just left.
   */
  askEnd(by: PlayerId, turn: number, alone = false): { error: string } | { news: EndNews } {
    if (turn !== this.state.turn) return { error: END_TEXT.movedOn };
    if (!this.living.includes(by) || !this.planning()) return { error: END_TEXT.notNow };
    if (this.state.turn < 2) return { error: END_TEXT.tooSoon };
    if (this.pauseState.vote || this.pauseState.paused || this.endState.vote) return { error: END_TEXT.busy };
    if (this.endState.asked.includes(by)) return { error: END_TEXT.asked };
    if (!alone && this.living.length === 1) return { error: END_TEXT.alone };
    // (The vote is over when the turn is, if that's sooner than its minute; on a long turn it has the whole turn.)
    const closes = isLongTurn(this.turnMs) ? Infinity : this.now() + END_VOTE_MS;
    this.endState = { asked: [...this.endState.asked, by], vote: { by, endsAt: Math.min(closes, this.deadline!), yes: [by] } };
    return { news: this.settleEnd() ?? { kind: "asked" } };
  }

  /**
   * A person answers the vote they were shown: `vote`, whose and on which turn (one each a turn, so that names it). An
   * answer that arrives late (a page back from a lost connection sends again) never counts in another vote. One No and
   * the game goes on; everyone still playing yes, and it's over.
   */
  answerEnd(by: PlayerId, yes: boolean, vote: { turn: number; by: PlayerId }): { error: string } | { news: EndNews | null } {
    const v = this.endState.vote;
    if (!v || v.by !== vote.by || vote.turn !== this.state.turn || !this.living.includes(by)) return { error: END_TEXT.noVote };
    // (A minute that ran out before its alarm came: silence already answered.)
    if (this.now() >= v.endsAt) return { news: this.tickEnd() };
    if (!yes) {
      this.endState = { asked: this.endState.asked };
      return { news: { kind: "failed", why: "no", who: [by] } };
    }
    if (!v.yes.includes(by)) this.endState = { ...this.endState, vote: { ...v, yes: [...v.yes, by] } };
    return { news: this.settleEnd() };
  }

  /** The room woke, or someone left: does an open vote end the game now, or is its minute up? What happened, or null. */
  tickEnd(): EndNews | null {
    const v = this.endState.vote;
    if (!v) return null;
    if (this.now() < v.endsAt) return this.settleEnd();
    this.endState = { asked: this.endState.asked };
    return { kind: "failed", why: "time", who: this.living.filter((id) => !v.yes.includes(id)) };
  }

  /** Everyone still playing has agreed: the game is over here, on score, and saved so. */
  private settleEnd(): EndNews | null {
    const v = this.endState.vote;
    const living = this.living;
    if (!v || !living.length || !living.every((id) => v.yes.includes(id))) return null;
    this.state = endByAgreement(this.ctx, this.state);
    if (this.history) this.history = { ...this.history, agreed: true };
    this.endState = { asked: [] };
    this.deadline = this.opensAt = null;
    // (The turn being planned is never played: its orders and locks go.)
    for (const p of this.people.values()) Object.assign(p, { saved: [], savedPaused: [], touched: false, locked: false });
    this.autosave?.(this.snapshot());
    return { kind: "ended" };
  }

  /**
   * Time's up? Then lock in your saved orders, exactly as if you had pressed Lock in, and return the result for
   * the page. Otherwise null.
   */
  expireIfDue(): HostUpdate | null {
    if (this.online) throw new Error("An online game's clock runs out with expireTable");
    if (this.deadline === null || this.now() < this.deadline || this.state.winner || this.isOut(HUMAN_ID)) return null;
    return { ...this.update(this.play({ [HUMAN_ID]: this.person(HUMAN_ID).saved }).get(HUMAN_ID)!), autoLocked: true };
  }

  /** Online: time's up? Then the turn resolves with everyone's orders as they stand (each person's update), else null. */
  expireTable(): Map<PlayerId, HostUpdate> | null {
    if (this.pauseState.paused) return null;
    if (this.deadline === null || this.now() < this.deadline || this.state.winner) return null;
    return this.resolveTable(true);
  }

  /**
   * Online: nobody at the table is still in the game, so nothing waits on anyone: the bots play `turns` more turns at
   * once (Infinity: to the end). Each person's update, with the last turn's report.
   */
  playOnline(turns: number): Map<PlayerId, HostUpdate> {
    if (this.living.length) throw new RoomRefusal("The game goes on while others play: you'll see the result when it ends.");
    let reports = new Map<PlayerId, TurnReport>();
    let n = 0;
    while (!this.state.winner && n < turns) {
      reports = this.play({});
      n++;
    }
    return new Map(this.peopleIds.map((id) => [id, this.update(reports.get(id) ?? null, turns === Infinity ? n : 0, id)]));
  }

  /**
   * Online (session 27): any turn's replay as this person saw it (their view before it and their fog-trimmed events),
   * worked out again from the game's recorded orders (the engine only: no bot plans again). Null if the game's record
   * can't replay it (it was carried on under changed rules) or there's no such turn.
   */
  turnReplay(id: PlayerId, turn: number): { before: PlayerView; report: TurnReport } | null {
    this.person(id);
    if (!this.history || !Number.isInteger(turn) || turn < 1) return null;
    let s = createGame(this.ctx, this.history.setup);
    for (const orders of this.history.turns) {
      if (s.winner) break;
      const capped = this.history.capped;
      if (capped?.turn === s.turn) s = withTurnCap(s, capped.cap);
      const r = resolveTurn(this.ctx, s, orders);
      if (s.turn === turn) return { before: viewFor(this.ctx, s, id), report: { turn, events: replayFor(this.ctx, s, r, id) } };
      s = r.state;
    }
    return null;
  }

  /** Session 29: this person's own view as the game stands (what chat may build a line from). */
  viewOf(id: PlayerId): PlayerView {
    return viewFor(this.ctx, this.state, id);
  }

  /** Session 29: the bots at the table, as chat knows them: still in the game, and the voice each talks in. */
  chatBots(): ChatBot[] {
    return this.state.players
      .filter((p) => !this.people.has(p.id) && p.eliminatedTurn === null)
      .map((p) => {
        const s = this.seats.get(p.id);
        return { id: p.id, name: p.name, house: p.house, voice: chatVoiceOf(s?.level ?? "captain", s?.personality) };
      });
  }

  /** Session 33, blackout: the bots whose own map went from mostly cloud to mostly seen in the last turn (see `play`). */
  cloudLifted: PlayerId[] = [];

  /** Session 29: the bots' offers to this person this turn (the same ones their Deals panel shows). */
  botOffersTo(id: PlayerId): Offer[] {
    return this.talk.turn === this.state.turn && !this.person(id).left ? this.talk.toHuman.filter((o) => o.to === id) : [];
  }

  /** Online: this person's last replay (their view before it and their report), for someone coming back. */
  lastReplay(id: PlayerId): { before: PlayerView; report: TurnReport } | null {
    return this.person(id).last;
  }

  /** Online: their orders as they left them this turn (for "where are we"), or null if they haven't sent any. */
  queuedFor(id: PlayerId): { orders: Order[]; paused: PlayerId[] } | null {
    const p = this.person(id);
    return p.touched ? { orders: p.saved, paused: p.savedPaused } : null;
  }

  /** Their Chronicle so far. */
  chronicleOf(id: PlayerId): TurnReport[] {
    return this.person(id).chronicle;
  }

  /**
   * Knocked out and watching: the bots play one turn. As one of the Fallen you see the political map, and `orders`
   * are your world events for the turn (Influence put toward them).
   */
  watchNext(orders: Order[] = []): HostUpdate {
    if (this.state.winner) throw new RoomRefusal("The game is over");
    if (!this.isOut(HUMAN_ID)) throw new RoomRefusal("You're still in the game");
    return this.update(this.play({ [HUMAN_ID]: (this.cleanQueue(orders) ?? []).filter((o) => o.kind === "worldEvent") }).get(HUMAN_ID)!);
  }

  /**
   * The game as it stands, as a save: the snapshot (it loads under future rules), what this host keeps between turns,
   * and the history so `pnpm sim --replay` can play it back. Single player only (it holds the secret seed and
   * everyone's orders); online, only the room keeps it.
   */
  snapshot(notes?: Record<string, string>): SaveFile {
    const memories: Record<PlayerId, MarshalMemory> = {};
    for (const [id, s] of this.seats) {
      const m = s.level === "marshal" ? (s.bot as MarshalBot).memoryOf(this.state.gameId, id) : null;
      if (m) memories[id] = m;
    }
    const queuedOf = (p: Person) => ({ turn: this.state.turn, orders: p.saved, paused: p.savedPaused });
    const base = {
      botLevel: this.botLevel,
      seats: Object.fromEntries([...this.seats].map(([id, s]) => [id, { level: s.level, ...(s.personality ? { personality: s.personality } : {}) }])),
      memories,
      showPersonalities: this.showPersonalities,
      turnSeconds: this.turnMs === null ? null : this.turnMs / 1000,
      lastTurn: Object.fromEntries(this.lastTurn),
    };
    let host: LocalHostData;
    if (this.online) {
      const people: Record<PlayerId, PersonData> = {};
      for (const p of this.people.values())
        people[p.id] = { queued: queuedOf(p), chronicle: p.chronicle, leaderMemory: p.leaderMemory, voiceMemory: p.voiceMemory, touched: p.touched, locked: p.locked, leadersRun: p.leadersRun, ...(p.last ? { last: p.last } : {}), ...(p.own ? { own: p.own } : {}), ...(p.missed ? { missed: p.missed } : {}), ...(p.left ? { left: p.left } : {}) };
      host = { ...base, talk: this.talk, people, online: { deadline: this.deadline, opensAt: this.opensAt, ...(this.pauseState.vote || this.pauseState.paused || Object.keys(this.pauseState.used).length ? { pause: this.pauseState } : {}), ...(this.endState.vote || this.endState.asked.length ? { end: this.endState } : {}) } };
    } else {
      const you = this.person(HUMAN_ID);
      host = { ...base, queued: queuedOf(you), talk: this.talk, chronicle: you.chronicle, leaderMemory: you.leaderMemory, voiceMemory: you.voiceMemory, ...(you.last ? { last: you.last } : {}) };
    }
    return makeSave(this.ctx, this.state, this.peopleIds[0]!, this.now(), {
      host: host as unknown as Record<string, unknown>,
      ...(this.history ? { history: this.history } : {}),
      notes: { bots: this.botLevel, ...notes },
    });
  }

  /** A bot's orders for you this turn (the Captain; the Recruit at a Recruit table), planned from your own view only. */
  suggest(id: PlayerId = HUMAN_ID): Order[] {
    if (this.state.winner || this.isOut(id)) return [];
    return (this.botLevel === "recruit" ? recruitBot : captainBot).plan(this.ctx, viewFor(this.ctx, this.state, id));
  }

  /** Knocked out: the bots play on to the end (single player's turn cap guarantees one). */
  finish(): HostUpdate {
    if (!this.isOut(HUMAN_ID) && !this.state.winner) throw new RoomRefusal("You're still in the game");
    let report: HostUpdate["report"] = null;
    let turns = 0;
    while (!this.state.winner) {
      report = this.play(null).get(HUMAN_ID)!;
      turns++;
    }
    return this.update(report, turns);
  }
}

/** A person as a save kept them. */
function personFrom(id: PlayerId, d: PersonData): Person {
  const p = newPerson(id, d.leadersRun ?? true);
  if (Array.isArray(d.chronicle)) p.chronicle = d.chronicle;
  if (d.leaderMemory) p.leaderMemory = d.leaderMemory;
  if (d.voiceMemory) p.voiceMemory = d.voiceMemory;
  if (d.last) p.last = d.last;
  if (d.own) p.own = d.own;
  if (typeof d.missed === "number") p.missed = d.missed;
  if (d.left) p.left = d.left;
  return p;
}

/** An error's message, for a log line. */
function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
