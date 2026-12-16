/**
 * QA session 1a, part 2 (QA1-05, 07, 08, 14, 17): what players type, the room's errors, the invite preview's tags and
 * the API's new-game check.
 */
import { describe, expect, it } from "vitest";
import type { Order } from "@conquerra/engine";
import { cleanName } from "../src/host/names";
import { cleanText } from "../src/host/chatRoom";
import { UNEXPECTED_TEXT } from "../src/host/refusal";
import { TABLE_TEXT } from "../src/host/roomText";
import type { LobbySettings, RoomBody } from "../src/host/protocol";
import { withTags } from "../server/openGraph";
import { cleanNewGame, SETTINGS_UNREADABLE } from "../server/online";
import { hostSeat, KIT, NATE, settings, testRoom, WREN } from "./roomHelpers";

/** QA round 1's C4: each trick a person could type. */
const TRICKS = ["Nate\u202eetan", "N\u200bate", "Nate\u0000", "<img src=x onerror=alert(1)>", "\u{1F600}".repeat(200), "Ｎａｔｅ", "\u2066Kit\u2069", "Na\u0085te"];
const BAD = /[\u0000-\u001f\u007f-\u009f<>\p{Cf}！-～]|[\ud800-\udbff](?![\udc00-\udfff])/u;

async function table() {
  const t = testRoom();
  await t.room.createTable({ gameId: "typed", code: "tytytytyty", settings: { ...settings, bots: 3, diplomacy: true }, seed: "typed-seed", host: hostSeat(NATE, 0) });
  return t;
}

describe("names and chat (QA1-05, QA1-14)", () => {
  it("cleanName and cleanText leave none of C4's tricks", () => {
    for (const v of TRICKS) {
      const name = cleanName(v);
      if (name !== null) expect(name).not.toMatch(BAD);
      expect(cleanText(v) ?? "").not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\p{Cf}！-～]|[\ud800-\udbff](?![\udc00-\udfff])/u);
    }
    expect(cleanName("\u{1F600}".repeat(30) + "a")).toBeNull();
    expect(cleanName("a" + "\u{1F600}".repeat(30))).toBe("a" + "\u{1F600}".repeat(23));
  });

  it("at a table, a name that matches another seat's once cleaned is refused, with the voice line", async () => {
    const t = await table();
    for (const name of ["Nate", "nate", "N\u200bate", "Ｎａｔｅ", "N ate", "\u202eNate"]) {
      expect(await t.act(KIT, { do: "sit", house: 3, leadersRun: true, name })).toMatchObject({ ok: false, error: TABLE_TEXT.nameTaken });
    }
    expect(TABLE_TEXT.nameTaken).toBe("Someone at this table already goes by that name.");
    // Kit's own name is fine, and the next person can't take it either.
    const sat = await t.act(KIT, { do: "sit", house: 3, leadersRun: true, name: "Kit\u200b" });
    expect(t.tableOf(sat).seats.map((s) => s?.name)).toContain("Kit");
    expect(await t.act(WREN, { do: "sit", house: 5, leadersRun: true, name: "KIT" })).toMatchObject({ ok: false, error: TABLE_TEXT.nameTaken });
    // (With no name typed, their account's name is checked the same way.)
    expect(await t.act({ ...WREN, name: "kit" }, { do: "sit", house: 5, leadersRun: true })).toMatchObject({ ok: false, error: TABLE_TEXT.nameTaken });
  });

  it("Leader and Steward names at the table, a chat group's name and a deal's note are cleaned too", async () => {
    const t = await table();
    await t.act(KIT, { do: "sit", house: 3, leadersRun: true, leaderName: "Lord\u202e Ash<b>", stewardName: "\u200b\u200b" });
    const rec = (t.room as unknown as { tableRec: { sitters: { leaderName?: string; stewardName?: string }[] } }).tableRec.sitters[1]!;
    expect(rec.leaderName).toBe("Lord Ashb");
    expect(rec.stewardName).toBeUndefined();
    await t.act(NATE, { do: "start", withBots: true });
    await t.askAs(NATE, { type: "hello" });
    await t.askAs(KIT, { type: "hello" });
    const made = await t.askAs(NATE, { type: "chat", act: { do: "group", with: ["p2"], name: "War\u202e council\u0000" } } as unknown as RoomBody);
    const chats = (made as unknown as { chat: { chats: { name?: string }[] } }).chat.chats;
    expect(chats[0]!.name).toBe("War council");
    // A deal between people: its note is cleaned, and cut by code point to the page's 120.
    const g = t.room.table!;
    const offer = { id: "o1", from: "p1", to: "p2", terms: { kind: "truce", scope: { kind: "all" }, turns: 3 }, bond: "handshake", note: "Peace\u202e" + "\u{1F600}".repeat(200) };
    await t.askAs(NATE, { type: "propose", offer } as unknown as RoomBody);
    const note = g.peopleOffersFor("p2")[0]?.offer.note ?? "";
    expect(note.startsWith("Peace\u{1F600}")).toBe(true);
    expect(Array.from(note)).toHaveLength(120);
    expect(note).not.toMatch(BAD);
  });
});

describe("the room's errors (QA1-07)", () => {
  it("a RangeError inside the room never reaches the page: one plain line, and the real message in the log", async () => {
    const t = await table();
    await t.act(KIT, { do: "sit", house: 3, leadersRun: true });
    await t.act(NATE, { do: "start", withBots: true });
    await t.askAs(NATE, { type: "hello" });
    const g = t.room.table!;
    g.lockInFor = () => {
      throw new RangeError("Maximum call stack size exceeded");
    };
    const r = await t.askAs(NATE, { type: "lockIn", orders: [] as Order[], turn: g.turn } as RoomBody);
    expect(r).toMatchObject({ ok: false, error: UNEXPECTED_TEXT });
    expect(JSON.stringify(t.inbox(NATE.user))).not.toContain("Maximum call stack");
    expect(t.logs.some((l) => l.includes("Maximum call stack size exceeded"))).toBe(true);
    expect(UNEXPECTED_TEXT).toBe("Something went wrong on our side. Your orders are kept. Try again in a moment.");
  });

  it("a sentence the room means keeps its words", async () => {
    const t = await table();
    await t.act(NATE, { do: "start", withBots: true });
    await t.askAs(NATE, { type: "hello" });
    expect(await t.askAs(NATE, { type: "lockIn", orders: "nope" as unknown as Order[], turn: 1 } as RoomBody)).toMatchObject({ ok: false, error: "Those orders couldn't be read." });
    expect(await t.askAs(NATE, { type: "nonsense" } as unknown as RoomBody)).toMatchObject({ ok: false, error: "An online game can't do that." });
  });
});

describe("the invite preview's tags (QA1-08)", () => {
  it("a host named with $', $& or $` gets exactly their name in the tags", () => {
    const page = '<title>Conquerra</title><meta property="og:title" content="x" /><meta name="description" content="y" /><meta property="og:description" content="z" />';
    // (As the tags escape it: & and ' become entities, the $ stays a $.)
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/'/g, "&#39;");
    for (const host of ["Nate$'", "Nate$&", "Nate$`", "$1$2 Nate"]) {
      const out = withTags(page, `${host} invites you`, `${host} plays`);
      const h = esc(host);
      expect(out).toBe(`<title>${h} invites you</title><meta property="og:title" content="${h} invites you" /><meta name="description" content="${h} plays" /><meta property="og:description" content="${h} plays" />`);
      expect(out).not.toContain("<title>Conquerra");
    }
  });
});

describe("POST /api/games (QA1-17)", () => {
  /** The lobby's own request, as `remoteHost.start` sends the store's default lobby settings. */
  const lobby: LobbySettings = { mapId: "embervale", bots: 3, botLevel: "marshal", luck: 0.3, fog: true, mode: "classic", turnSeconds: 300, fate: true, diplomacy: true, house: 0, leaderName: "Lord Ash", leaderPersonality: null, stewardPersonality: null };

  it("the lobby's own request passes, and fields that are missing keep their defaults", () => {
    expect(cleanNewGame(JSON.parse(JSON.stringify({ settings: lobby, leadersRun: true })))).toMatchObject({ settings: { mapId: "embervale", bots: 3, luck: 0.3, house: 0, leaderName: "Lord Ash" }, leadersRun: true });
    expect(cleanNewGame({ settings: { ...lobby, botLevel: "mixed", marshals: 2, mapAttempt: undefined } })).toMatchObject({ settings: { marshals: 2 } });
    const { luck: _l, house: _h, ...bare } = lobby;
    expect(cleanNewGame({ settings: bare })).toMatchObject({ settings: { luck: 0.3, house: 0 } });
  });

  it("a field of the wrong type is refused, by name", () => {
    const cases: [string, Partial<Record<keyof LobbySettings, unknown>>][] = [
      ["bots", { bots: "3" }],
      ["bots", { bots: 2.9 }],
      ["luck", { luck: 7 }],
      ["luck", { luck: "0.3" }],
      ["house", { house: 9.5 }],
      ["house", { house: "2" }],
      ["leaderName", { leaderName: 5 }],
      ["stewardName", { stewardName: { a: 1 } }],
    ];
    for (const [field, bad] of cases) expect(cleanNewGame({ settings: { ...lobby, ...bad } })).toEqual({ error: SETTINGS_UNREADABLE(field) });
    expect(SETTINGS_UNREADABLE("bots")).toBe("The game's settings couldn't be read (bots).");
  });

  it("Leader and Steward names from the lobby go through the cleaner", () => {
    expect(cleanNewGame({ settings: { ...lobby, leaderName: "Lord\u200b Ash\u202e", stewardName: "x".repeat(5000) } })).toMatchObject({ settings: { leaderName: "Lord Ash", stewardName: "x".repeat(40) } });
  });
});
