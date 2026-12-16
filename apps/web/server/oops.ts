/**
 * QA session 1b (G3): errors from players' browsers. The page posts an uncaught error to `POST /api/oops` (the
 * message, the stack's first 5 lines, the build, the screen and the browser's user agent; nothing of the game's state)
 * and the Worker writes it as one line to its log, where `wrangler tail` and the dashboard's logs show it
 * (docs/infra-cloudflare.md). At most 5 a page a minute and 50 an account a day, counted in D1 as the safety table
 * counts joins (session 34); the error itself is never stored.
 */

export const OOPS_LIMITS = { perPageMinute: 5, perAccountDay: 50, message: 300, line: 200, lines: 5 } as const;

/** What the page sends, checked and cut to size; null if it isn't one. */
export interface OopsReport {
  message: string;
  stack: string[];
  build: string;
  screen: string;
  ua: string;
  page: string;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "");
// (A query string in a stack line could carry a game's id or an invite code: dropped.)
const noQuery = (s: string) => s.replace(/\?[^\s:)]*/g, "");

export function cleanOops(body: unknown): OopsReport | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const message = noQuery(text(b.message, OOPS_LIMITS.message));
  const page = text(b.page, 40);
  if (!message || !/^[a-z0-9-]{6,40}$/i.test(page)) return null;
  const stack = (Array.isArray(b.stack) ? b.stack : typeof b.stack === "string" ? b.stack.split("\n") : [])
    .map((l) => noQuery(text(l, OOPS_LIMITS.line)))
    .filter(Boolean)
    .slice(0, OOPS_LIMITS.lines);
  return { message, stack, build: text(b.build, 60), screen: text(b.screen, 20).replace(/[^a-z-]/gi, ""), ua: text(b.ua, 200), page };
}

/** Counts this report; the reason it's refused (over a cap), or null. */
export async function oopsGate(db: D1Database, user: string, page: string, now: number): Promise<string | null> {
  const minute = Math.floor(now / 60_000), day = Math.floor(now / 86_400_000);
  const pageKey = `page:${user}:${page}`, dayKey = `day:${user}`;
  const res = await db.batch<{ n: number }>([
    db.prepare("DELETE FROM oops_hits WHERE (key = ? AND bucket < ?) OR (key = ? AND bucket < ?)").bind(pageKey, minute, dayKey, day),
    db.prepare("INSERT INTO oops_hits (key, bucket, n) VALUES (?, ?, 1) ON CONFLICT(key, bucket) DO UPDATE SET n = n + 1 RETURNING n").bind(pageKey, minute),
    db.prepare("INSERT INTO oops_hits (key, bucket, n) VALUES (?, ?, 1) ON CONFLICT(key, bucket) DO UPDATE SET n = n + 1 RETURNING n").bind(dayKey, day),
  ]);
  if ((res[1]?.results?.[0]?.n ?? 0) > OOPS_LIMITS.perPageMinute) return "page";
  if ((res[2]?.results?.[0]?.n ?? 0) > OOPS_LIMITS.perAccountDay) return "day";
  return null;
}

/** The log line: one line, starting "oops", easy to find in `wrangler tail`. */
export const oopsLine = (user: string, r: OopsReport) => `oops ${JSON.stringify({ user, build: r.build, screen: r.screen, message: r.message, stack: r.stack, ua: r.ua })}`;

/** POST /api/oops: 204 when logged, 400 for something that isn't a report, 429 over a cap (the page doesn't retry). */
export async function oops(db: D1Database, user: string, body: unknown, now: number, log: (line: string) => void = console.log): Promise<Response> {
  const r = cleanOops(body);
  if (!r) return new Response(null, { status: 400 });
  if (await oopsGate(db, user, r.page, now)) return new Response(null, { status: 429 });
  log(oopsLine(user, r));
  return new Response(null, { status: 204 });
}
