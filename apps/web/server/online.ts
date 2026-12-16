import type { MapListing } from "@conquerra/content";
// Session 30: the raw files, not the content package's checked copies, so a cold request to the API doesn't build
// every schema first (the room still checks everything it loads).
import catalogJson from "@conquerra/content/data/maps/catalog.json";
import rulesJson from "@conquerra/content/data/rules.json";
import { LEADER_STYLES, STEWARD_STYLES, type LeaderStyle } from "@conquerra/engine/src/types";
import { cleanTyped } from "@conquerra/engine/src/text";
import { parseRandomId, randomPlayers, RANDOM_PREFIX } from "@conquerra/mapgen/randomId";
import { PEOPLE_HOUSES } from "../src/map/houses";
import type { BotChoice, LobbySettings, NewOnlineGame } from "../src/host/protocol";
import { ONLINE_TIMER_CHOICES } from "../src/logic/timer";

/**
 * What the API accepts when someone makes an online game (session 26): the lobby's settings, checked and cleaned (a
 * page can send anything). No Cloudflare here, so it's tested in Node.
 */

/** The official maps' listings (the API's copy; see above). */
export const mapCatalog: MapListing[] = catalogJson;

/** Session 30: a game's map from its id, an official one or a random one ("random:80-crescent-quiet-heron"), or null. */
export function mapListing(mapId: unknown): MapListing | null {
  if (typeof mapId !== "string") return null;
  if (mapId.startsWith(RANDOM_PREFIX)) {
    const r = parseRandomId(mapId);
    if (!r) return null;
    const p = randomPlayers(r.size, r.shape);
    // (The id as the map maker reads it: lower case, the seed's words joined by a hyphen.)
    return { id: `${RANDOM_PREFIX}${r.size}-${r.shape}-${r.seed}`, name: `Random, ${r.size} territories`, territories: r.size, minPlayers: p.min, maxPlayers: p.max, recommendedPlayers: p.recommended };
  }
  return mapCatalog.find((m) => m.id === mapId) ?? null;
}

/** A game's map as the lists name it: "Embervale", or "Random, 80 territories (quiet-heron)". */
export function mapNameOf(mapId: string): string {
  const r = mapId.startsWith(RANDOM_PREFIX) ? parseRandomId(mapId) : null;
  return r ? `Random, ${r.size} territories (${r.seed})` : (mapCatalog.find((m) => m.id === mapId)?.name ?? mapId);
}

const LEVELS: readonly BotChoice[] = ["recruit", "captain", "marshal", "mixed"];

/** A name for someone who just signed in, from their email ("nkurtz@gmail.com" → "Nkurtz"); they can change it later. */
export function nameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "").replace(/[._+-]+/g, " ").replace(/\d+/g, "").trim();
  const first = local.split(" ")[0] || "Player";
  return (first[0]!.toUpperCase() + first.slice(1)).slice(0, 24);
}

/** A Leader's or Steward's name from the lobby (QA session 1a: the shared cleaner for typed names). */
const str = (v: unknown, max: number) => cleanTyped(v, { max, name: true }) || undefined;
/** QA session 1a (QA1-17): the answer when a field the lobby sends is there but of the wrong type (a page's bug). */
export const SETTINGS_UNREADABLE = (field: string) => `The game's settings couldn't be read (${field}).`;
const whole = (v: unknown) => typeof v === "number" && Number.isInteger(v);
const styleOf = (v: unknown, allowed: readonly string[]): LeaderStyle | null => (typeof v === "string" && allowed.includes(v) ? (v as LeaderStyle) : null);

/** The game's settings from a page's request, or a sentence saying what's wrong. */
export function cleanNewGame(body: unknown): { settings: LobbySettings; leadersRun: boolean } | { error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Partial<NewOnlineGame>;
  const s = (b.settings && typeof b.settings === "object" ? b.settings : {}) as Partial<LobbySettings>;
  const map = mapListing(s.mapId);
  if (!map) return { error: "That map isn't one of the game's maps." };
  // (QA session 1a, QA1-17: a field that's there but of the wrong type is refused, so a page's own mistake shows up in
  // testing; a field that's missing keeps its default, as before.)
  const wrong = (
    [
      ["bots", s.bots !== undefined && !whole(s.bots)],
      ["luck", s.luck !== undefined && !(typeof s.luck === "number" && s.luck >= 0 && s.luck <= 1)],
      ["house", s.house !== undefined && !whole(s.house)],
      ["leaderName", s.leaderName !== undefined && typeof s.leaderName !== "string"],
      ["stewardName", s.stewardName !== undefined && typeof s.stewardName !== "string"],
    ] as const
  ).find(([, bad]) => bad);
  if (wrong) return { error: SETTINGS_UNREADABLE(wrong[0]) };
  const bots = Math.floor(Number(s.bots));
  // (Session 33b: and never fewer than the map's smallest table: a random 400 starts at 6 players.)
  const fewest = Math.max(1, map.minPlayers - 1);
  if (!Number.isFinite(bots) || bots < fewest || bots > map.maxPlayers - 1) return { error: `${map.name} takes ${fewest} to ${map.maxPlayers - 1} bots.` };
  if (!ONLINE_TIMER_CHOICES.includes(s.turnSeconds as number)) return { error: "Online games use a timer of 3, 5 or 10 minutes, or 1, 8 or 24 hours." };
  const level: BotChoice = LEVELS.includes(s.botLevel as BotChoice) ? (s.botLevel as BotChoice) : "marshal";
  const luck = typeof s.luck === "number" && s.luck >= 0 && s.luck <= 1 ? s.luck : rulesJson.combat.luck;
  const house = Number.isInteger(s.house) && s.house! >= 0 && s.house! < PEOPLE_HOUSES ? s.house! : 0;
  const leaderName = str(s.leaderName, 40);
  const stewardName = str(s.stewardName, 40);
  // Session 33b: a random map's try that passed on the host's page (one of the six), so the room makes it in one try.
  const attempt = Math.floor(Number(s.mapAttempt));
  const settings: LobbySettings = {
    mapId: map.id,
    ...(map.id.startsWith("random:") && attempt >= 2 && attempt <= 6 ? { mapAttempt: attempt } : {}),
    bots,
    botLevel: level,
    ...(level === "mixed" ? { marshals: Math.max(0, Math.min(bots, Math.floor(Number(s.marshals) || Math.ceil(bots / 2)))) } : {}),
    showPersonalities: !!s.showPersonalities,
    luck,
    // (Session 30: or "blackout", the map hidden until you explore it.)
    fog: s.fog === "blackout" ? "blackout" : s.fog !== false,
    mode: s.mode === "conquest" ? "conquest" : "classic",
    turnSeconds: s.turnSeconds as number,
    fate: s.fate !== false,
    diplomacy: s.diplomacy !== false,
    house,
    ...(leaderName ? { leaderName } : {}),
    ...(stewardName ? { stewardName } : {}),
    leaderPersonality: styleOf(s.leaderPersonality, LEADER_STYLES),
    stewardPersonality: styleOf(s.stewardPersonality, STEWARD_STYLES),
  };
  return { settings, leadersRun: b.leadersRun !== false };
}

/** A short game id for links ("k3f9q2m8w1xz"): 12 letters and digits from a random source. */
export function newGameId(): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b % abc.length]).join("");
}

/** An invite code for a table's link ("/?join=k3f9q2m8w1"): 10 letters and digits from a random source (about 50 bits). */
export function newInviteCode(): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => abc[b % abc.length]).join("");
}

/** A display name someone typed (session 27): the same rule as the room uses. */
export { cleanName } from "../src/host/names";
