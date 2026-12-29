import { DurableObject } from "cloudflare:workers";
import type { MapDef } from "@conquerra/content";
import type { PlayerId } from "@conquerra/engine";
import type { RoomCore, RoomInfo, RoomSetup, RoomStore, TableSetup, Who } from "../src/host/roomCore";
import type { RoomMessage, RoomRequest, TableView } from "../src/host/protocol";
import { EmailMessage } from "cloudflare:email";
import { mirrorGame, mirrorTable } from "./mirror";
import { FROM, notifyTurn } from "./notify";
import { roomSafety } from "./safety";
import type { Env } from "./env";

/**
 * One online game (session 26): a Cloudflare Durable Object, one per game. It runs the game (`RoomCore`: the same
 * engine and bots as single player) and is the only thing that ever sees the whole board. Each player's page connects
 * over a WebSocket and gets only its own view. The room sleeps between messages (the WebSocket Hibernation API keeps
 * the connections open), its clock is an alarm, and the game is in its own SQLite storage, saved every turn.
 *
 * All the heavy work (the engine, the bots) happens here, where the Free plan allows 30 s of CPU per request; the
 * Worker in front only checks the sign-in and opens the room.
 */

/** Big saves are split into pieces this long (characters), under the storage's 2 MB a value. */
const CHUNK = 400_000;
/** A page's message larger than this is ignored (a turn's orders are a few KB). */
const MAX_MESSAGE = 256 * 1024;

/**
 * The room's own code (the engine, the bots, the slim maps), loaded the first time a room wakes in this isolate
 * (session 30). The Worker's API shares this script but never needs any of it, so a cold request to the API no
 * longer parses 1 MB of the room's data first.
 */
let roomCode: Promise<{ RoomCore: typeof RoomCore; roomMaps: (store: RoomStore) => (id: string, version?: number | null) => Promise<MapDef> }> | null = null;
const loadRoomCode = () =>
  (roomCode ??= Promise.all([import("../src/host/roomCore"), import("./slimMaps")]).then(([core, slim]) => ({ RoomCore: core.RoomCore, roomMaps: slim.roomMaps }))
    // (QA2-09: a load that failed is forgotten, so the next message or alarm tries again.)
    .catch((e: unknown) => {
      roomCode = null;
      throw e;
    }));

/** The room's storage: values as JSON text, a big one in pieces. */
function storeOver(storage: DurableObjectStorage): RoomStore {
  return {
    async get(key) {
      const n = await storage.get<number>(key);
      if (typeof n !== "number") return null;
      const parts = await storage.get<string>(Array.from({ length: n }, (_, i) => `${key}#${i}`));
      let text = "";
      for (let i = 0; i < n; i++) text += parts.get(`${key}#${i}`) ?? "";
      return JSON.parse(text) as unknown;
    },
    async put(key, value) {
      const text = JSON.stringify(value);
      const n = Math.max(1, Math.ceil(text.length / CHUNK));
      const old = (await storage.get<number>(key)) ?? 0;
      const entries: Record<string, unknown> = { [key]: n };
      for (let i = 0; i < n; i++) entries[`${key}#${i}`] = text.slice(i * CHUNK, (i + 1) * CHUNK);
      await storage.put(entries);
      if (old > n) await storage.delete(Array.from({ length: old - n }, (_, i) => `${key}#${n + i}`));
    },
  };
}

/** What each connection is: the account (session 27), and for a game from session 26 the seat from the database. */
interface Attachment {
  user?: string;
  name?: string;
  colour?: number | null;
  seat?: PlayerId | null;
}

export class GameRoom extends DurableObject<Env> {
  private made: Promise<RoomCore> | null = null;
  /** Set once `room()` has resolved (the callbacks below only run after that). */
  private core!: RoomCore;

  /** The game, made the first time this room is asked anything. */
  private room(): Promise<RoomCore> {
    return (this.made ??= loadRoomCode().then(({ RoomCore, roomMaps }) => (this.core = this.makeCore(RoomCore, roomMaps)))
      .catch((e: unknown) => {
        this.made = null;
        throw e;
      }));
  }

  /** The database's copies are written one after another: a table's "playing" never lands on top of the game's "over". */
  private lastMirror: Promise<void> = Promise.resolve();
  private mirrored(write: () => Promise<void>) {
    this.lastMirror = this.lastMirror.then(write);
    this.ctx.waitUntil(this.lastMirror);
  }

  private makeCore(Core: typeof RoomCore, roomMaps: (store: RoomStore) => (id: string, version?: number | null) => Promise<MapDef>): RoomCore {
    const { ctx, env } = this;
    const store = storeOver(ctx.storage);
    return new Core(store, roomMaps(store), {
      send: (seat, msg) => this.send(seat, msg),
      sendUser: (user, msg) => this.sendTo((a) => a.user === user, msg),
      users: () => [...new Set(this.sockets().flatMap(([, a]) => (a.user ? [a.user] : [])))],
      // The database's copy, for the lobby's lists (./mirror.ts).
      tableChanged: (m) => this.mirrored(() => mirrorTable(env.DB, m)),
      wakeAt: (at) => {
        if (at === null) void ctx.storage.deleteAlarm();
        else void ctx.storage.setAlarm(at);
      },
      listed: (info) => this.mirrored(() => mirrorGame(env.DB, info)),
      log: (line) => console.log(line),
      // Session 29: "your turn", in the background (./notify.ts).
      notify: (n) => this.later(notifyTurn(n, {
        db: env.DB,
        vapid: env.VAPID_PUBLIC && env.VAPID_PRIVATE ? { publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: `mailto:${FROM}` } : null,
        fetch: (req) => fetch(req),
        mail: env.EMAIL ? async (to, _subject, raw) => void (await env.EMAIL!.send(new EmailMessage(FROM, to, raw))) : null,
        now: Date.now(),
        log: (line) => console.log(line),
      }).then((r) => console.log(`"your turn": ${r.pushed} pushed, ${r.removed} gone, ${r.emailed} emailed`))),
      // Session 34: reports and blocks (./safety.ts).
      safety: roomSafety({
        db: env.DB,
        mail: env.EMAIL ? async (to, raw) => void (await env.EMAIL!.send(new EmailMessage(FROM, to, raw))) : null,
        reportsTo: env.REPORTS_TO,
        log: (line) => console.log(line),
      }),
    });
  }

  /** Work that finishes after the answer (a push): kept alive, and waited for before the room sleeps. */
  private outbox: Promise<unknown>[] = [];
  private later(p: Promise<unknown>) {
    const kept = p.catch((e) => console.log(`notify failed: ${e instanceof Error ? e.message : String(e)}`));
    this.outbox.push(kept);
    this.ctx.waitUntil(kept);
  }
  private async drain() {
    const out = this.outbox;
    this.outbox = [];
    await Promise.allSettled(out);
  }

  private sockets(): [WebSocket, Attachment][] {
    return this.ctx.getWebSockets().map((ws) => [ws, (ws.deserializeAttachment() as Attachment | null) ?? {}]);
  }

  /** To the pages that match (never anyone else's). */
  private sendTo(match: (a: Attachment) => boolean, msg: RoomMessage): boolean {
    let sent = false;
    const text = JSON.stringify(msg);
    for (const [ws, a] of this.sockets()) {
      if (!match(a)) continue;
      try {
        ws.send(text);
        sent = true;
      } catch {
        // Closing: the next hello catches it up.
      }
    }
    return sent;
  }

  /** To a seat's page (the account sitting there; a game from session 26: the seat its connection came with). */
  private send(seat: PlayerId, msg: RoomMessage): boolean {
    const user = this.core.userOf(seat);
    return this.sendTo((a) => (user ? a.user === user : a.seat === seat), msg);
  }

  /** The lobby's "Leave this game" (session 27): this account resigns its seat. */
  async resignUser(user: string, seat: PlayerId | null): Promise<boolean> {
    const core = await this.room();
    const done = await core.resignUser(user, seat);
    await core.flush();
    return done;
  }

  /** Make a table (the Worker calls this once, right after writing the game's row). Session 27. */
  async createTable(setup: TableSetup): Promise<TableView> {
    return (await this.room()).createTable(setup);
  }

  /** Session 26: make a game straight away (one person against bots). Kept for the tests' sake; the API makes tables now. */
  async create(setup: RoomSetup): Promise<{ info: RoomInfo; players: { id: string; name: string; house: number }[] }> {
    const core = await this.room();
    const info = await core.create(setup);
    const start = core.hello(setup.people[0]!.id);
    return { info, players: start.view.players.map((p) => ({ id: p.id, name: p.name, house: p.house })) };
  }

  /**
   * A page opens the game (the Worker has checked the sign-in: `X-User`, `X-Name`, `X-Colour`; and, for a game from
   * session 26, found the seat: `X-Seat`).
   */
  async fetch(request: Request): Promise<Response> {
    const user = request.headers.get("X-User") ?? "";
    const seat = request.headers.get("X-Seat");
    if (request.headers.get("Upgrade") !== "websocket" || (!user && !seat)) return new Response("Expected a WebSocket", { status: 426 });
    // One connection per account: a second one (another tab, the phone) replaces the first.
    for (const [old, a] of this.sockets()) {
      if (!(user ? a.user === user : a.seat === seat)) continue;
      try {
        old.close(4000, "Opened somewhere else");
      } catch {
        // Already closing.
      }
    }
    const colour = Number(request.headers.get("X-Colour"));
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ user, name: decodeName(request.headers.get("X-Name")), colour: request.headers.get("X-Colour") && Number.isInteger(colour) ? colour : null, seat } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  private who(ws: WebSocket): Who | null {
    const a = (ws.deserializeAttachment() as Attachment | null) ?? {};
    if (!a.user && !a.seat) return null;
    return { user: a.user ?? "", name: a.name ?? "Player", colour: a.colour ?? null, seat: a.seat ?? null };
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const who = this.who(ws);
    if (!who || typeof message !== "string" || message.length > MAX_MESSAGE) return;
    let req: RoomRequest;
    try {
      req = JSON.parse(message) as RoomRequest;
    } catch {
      return;
    }
    const core = await this.room();
    await core.receive(who, req);
    await core.flush();
    await this.drain();
  }

  async webSocketClose(ws: WebSocket) {
    const who = this.who(ws);
    if (!who) return;
    const core = await this.room();
    const seat = core.seatOf(who.user) ?? who.seat;
    if (seat) core.disconnected(seat);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  /** The turn's clock ran out (whether anyone is connected or not). */
  async alarm() {
    let core: RoomCore;
    try {
      core = await this.room();
    } catch (e) {
      // (The room's code didn't load: the core can't set the clock again, so it's done here.)
      console.log(`the alarm couldn't load the room, trying again in a minute: ${e instanceof Error ? e.message : String(e)}`);
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
      return;
    }
    await core.alarm();
    await core.flush();
    await this.drain();
  }
}

/** The account's name, as the Worker sent it (encoded: a header holds only plain characters). */
function decodeName(raw: string | null): string {
  try {
    return raw ? decodeURIComponent(raw) : "Player";
  } catch {
    return "Player";
  }
}
