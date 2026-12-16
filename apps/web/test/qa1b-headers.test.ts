/** QA session 1b (QA1-10): the security headers, on what Cloudflare serves by itself and on what the Worker returns. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { worker } from "../server/api";
import type { Env } from "../server/env";
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from "../server/securityHeaders";

const lobby = "<!doctype html><title>Conquerra</title>";
const ASSETS = { fetch: async (req: Request) => new Response(new URL(req.url).pathname.endsWith(".js") ? "export {}" : lobby, { status: 200, headers: { "content-type": new URL(req.url).pathname.endsWith(".js") ? "text/javascript" : "text/html" } }) };
const env = { ASSETS } as unknown as Env;
const get = (path: string, ua = "Mozilla/5.0") => worker.fetch(new Request(`https://conquerra.overconfidenceonline.com${path}`, { headers: { "user-agent": ua } }), env);

describe("QA1-10: security headers", () => {
  it("the policy allows nothing from elsewhere, no eval, no framing, and keeps what the page needs", () => {
    const d = Object.fromEntries(CONTENT_SECURITY_POLICY.split("; ").map((x) => [x.split(" ")[0], x.split(" ").slice(1)]));
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["script-src"]).toEqual(["'self'"]);
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-eval");
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    // Workers from the page's own files and one blob: URL (Pixi's image loader); the room's WebSocket.
    expect(d["worker-src"]).toEqual(["'self'", "blob:"]);
    expect(d["connect-src"]).toContain("'self'");
    for (const v of Object.values(d) as string[][]) for (const src of v) expect(src).toMatch(/^('self'|'none'|'unsafe-inline'|data:|blob:|wss:)$/);
    expect(SECURITY_HEADERS["Permissions-Policy"]).toMatch(/camera=\(\).*microphone=\(\).*geolocation=\(\)/);
  });

  it("_headers puts the same headers on every file Cloudflare serves by itself", () => {
    const file = readFileSync(join(__dirname, "../public/_headers"), "utf8");
    const block = file.split(/\n(?=\S)/).find((b) => b.startsWith("/*\n"))!;
    const got = Object.fromEntries(
      block
        .split("\n")
        .slice(1)
        .filter((l) => l.trim())
        .map((l) => [l.trim().slice(0, l.trim().indexOf(":")), l.trim().slice(l.trim().indexOf(":") + 1).trim()]),
    );
    expect(got).toEqual(SECURITY_HEADERS);
  });

  it("the Worker adds them to the page it returns (/, a game link, an invite preview, a built file)", async () => {
    for (const path of ["/", "/?game=abc123", "/assets/index-abc.js"]) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(res.headers.get(k), `${path} ${k}`).toBe(v);
    }
    // A chat app's crawler (the invite preview's HTML, written by the Worker).
    const bot = await get("/?join=x", "Slackbot-LinkExpanding 1.0");
    expect(bot.headers.get("content-security-policy")).toBe(CONTENT_SECURITY_POLICY);
    // A missing built file: a 404 with them too.
    const gone = await worker.fetch(new Request("https://conquerra.overconfidenceonline.com/assets/x.js"), { ASSETS: { fetch: async () => new Response("no", { status: 404 }) } } as unknown as Env);
    expect([gone.status, gone.headers.get("x-content-type-options")]).toEqual([404, "nosniff"]);
  });
});
