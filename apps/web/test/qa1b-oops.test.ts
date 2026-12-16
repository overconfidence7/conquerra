/** QA session 1b (G3): errors from players' browsers, to the Worker's log, capped, never stored. */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanOops, oops, OOPS_LIMITS } from "../server/oops";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
const web = join(dirname(fileURLToPath(import.meta.url)), "..");

/** D1 over Node's SQLite with every migration applied (as safety.test.ts does). */
function d1() {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(join(web, "migrations")).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(web, "migrations", f), "utf8"));
  type V = string | number | null;
  const stmt = (sql: string, params: V[] = []) => ({
    bind: (...p: V[]) => stmt(sql, p),
    first: async <T>() => (db.prepare(sql).get(...params) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...params) as T[] }),
    run: async () => {
      if (/\bRETURNING\b/i.test(sql)) return { success: true, results: db.prepare(sql).all(...params), meta: { changes: 1 } };
      const r = db.prepare(sql).run(...params);
      return { success: true, results: [], meta: { changes: Number(r.changes) } };
    },
  });
  const d = { prepare: (sql: string) => stmt(sql), batch: async (list: { run(): Promise<unknown> }[]) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
  return { db, d1: d as unknown as D1Database };
}

const report = (over: Record<string, unknown> = {}) => ({ message: "TypeError: x is undefined", stack: ["TypeError: x is undefined", "    at a (https://conquerra.example/assets/GameScreen-abc.js:1:200)", "    at b (https://conquerra.example/assets/index-abc.js?game=secret123:1:9)", "3", "4", "5", "6"], build: "0.1.0 · 16 Dec · abc1234", screen: "game", ua: "Mozilla/5.0 (Linux; Android 14)", page: "pg12345678", ...over });

describe("G3: POST /api/oops", () => {
  it("writes one log line with the message, the stack's first 5 lines, the build, the screen and the browser, and stores nothing but the counters", async () => {
    const { db, d1: D } = d1();
    const lines: string[] = [];
    const res = await oops(D, "u1", report({ state: { gold: 99 }, view: { secret: true } }), 1_000_000, (l) => lines.push(l));
    expect(res.status).toBe(204);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^oops \{/);
    expect(lines[0]).not.toContain("\n");
    const logged = JSON.parse(lines[0]!.slice(5));
    expect(logged).toEqual({ user: "u1", build: "0.1.0 · 16 Dec · abc1234", screen: "game", message: "TypeError: x is undefined", stack: report().stack.slice(0, OOPS_LIMITS.lines).map((l) => l.replace("?game=secret123", "").trim()), ua: "Mozilla/5.0 (Linux; Android 14)" });
    // Nothing of the game, and no query strings (a game's id or an invite code).
    expect(lines[0]).not.toMatch(/gold|secret/);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    for (const { name } of tables) {
      const rows = JSON.stringify(db.prepare(`SELECT * FROM ${name}`).all());
      expect(rows, name).not.toContain("TypeError");
    }
  });

  it("at most 5 a page a minute and 50 an account a day; a new minute or another page carries on", async () => {
    const { d1: D } = d1();
    const lines: string[] = [];
    const send = (page: string, now: number) => oops(D, "u1", report({ page }), now, (l) => lines.push(l)).then((r) => r.status);
    const t = 10 * 86_400_000;
    const first = [];
    for (let i = 0; i < 7; i++) first.push(await send("pageaaaaaa", t + i));
    expect(first).toEqual([204, 204, 204, 204, 204, 429, 429]);
    expect(await send("pageaaaaaa", t + 60_000)).toBe(204);
    // Fresh pages: the day's 50 run out (the two refused above count toward it: a noisy page spends its own share).
    const later: number[] = [];
    for (let p = 0; p < 12; p++) for (let i = 0; i < 5; i++) later.push(await send(`page${String(p).padStart(6, "0")}`, t + 120_000 + p * 60_000 + i));
    expect(lines.length).toBe(OOPS_LIMITS.perAccountDay - 2);
    expect(later.slice(-10).every((s) => s === 429)).toBe(true);
    // The next day.
    expect(await send("pagezzzzzz", t + 86_400_000)).toBe(204);
  });

  it("refuses what isn't a report, and cuts what's too long", () => {
    for (const bad of [null, "text", {}, { message: "" , page: "pg12345678" }, { message: "x", page: "no" }, { message: "x", page: "../../etc" }]) expect(cleanOops(bad)).toBeNull();
    const long = cleanOops(report({ message: "m".repeat(5000), stack: "a\nb\nc\nd\ne\nf\ng", screen: "game<script>", ua: "u".repeat(900) }))!;
    expect(long.message).toHaveLength(OOPS_LIMITS.message);
    expect(long.stack).toEqual(["a", "b", "c", "d", "e"]);
    expect(long.screen).toBe("gamescript");
    expect(long.ua).toHaveLength(200);
  });

  it("the page sends uncaught errors and unhandled rejections once per message, and nothing offline", () => {
    const src = readFileSync(join(web, "src/oops.ts"), "utf8");
    expect(src).toMatch(/addEventListener\("error"/);
    expect(src).toMatch(/addEventListener\("unhandledrejection"/);
    expect(src).toMatch(/sent\.has\(message\)/);
    expect(src).toMatch(/!navigator\.onLine/);
    // The browser's muted "Script error." (another site's script, an extension) says nothing to act on: not sent.
    expect(src).toContain('message === "Script error."');
    expect(readFileSync(join(web, "src/main.tsx"), "utf8")).toContain("reportErrors(");
  });
});
