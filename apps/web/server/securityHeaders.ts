/**
 * QA session 1b (QA1-10): the page's security headers. `public/_headers` sets the same on every file Cloudflare
 * serves by itself (a test checks the two match); the Worker adds them to what it returns itself (the page at `/`,
 * which runs the Worker first, and the invite preview's HTML), because `_headers` doesn't reach those.
 *
 * The policy, in plain words: scripts, styles, workers, fonts and data only from the game's own address; pictures
 * and sound also from the page's own blob: and data: URLs (a map being drawn, a save being downloaded), and fonts
 * from data: too (the build inlines two small ones); the game's own WebSocket; no plugins; nobody may put the page in
 * a frame (so no click-tricks on Resign); forms and <base> only to itself. No 'unsafe-eval': the map loads Pixi's
 * strict-page module (`pixi.js/unsafe-eval`). Inline styles stay allowed (React's style attributes); inline scripts
 * don't.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' wss:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

/** The response with the security headers added (a copy: a fetched response's headers can't be changed). */
export function withSecurityHeaders(res: Response): Response {
  // (A WebSocket's 101 and a body-less redirect pass as they are.)
  if (res.status === 101 || (res as Response & { webSocket?: unknown }).webSocket) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}
