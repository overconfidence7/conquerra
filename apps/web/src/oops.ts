import { BUILD } from "./ui/VersionLine";

/**
 * QA session 1b (G3): an uncaught error on this page, or a promise nobody caught, goes to `POST /api/oops` once per
 * distinct message (5 a page at most), with the stack's first lines, the build, the screen and the browser. Nothing
 * of the game. Offline, or not signed in to play online, it goes nowhere, and that's fine.
 */
export function reportErrors(screen: () => string) {
  const page = Math.random().toString(36).slice(2, 12);
  const sent = new Set<string>();
  const send = (message: string, stack?: string) => {
    // ("Script error." is all a browser says about another site's script, a browser extension's say: nothing to act on.)
    if (!message || message === "Script error." || sent.has(message) || sent.size >= 5 || !navigator.onLine) return;
    sent.add(message);
    const body = JSON.stringify({ message, stack: (stack ?? "").split("\n").slice(0, 5), build: BUILD, screen: screen(), ua: navigator.userAgent, page });
    fetch("/api/oops", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(() => {});
  };
  addEventListener("error", (e) => send(String(e.message || e.error?.message || ""), e.error?.stack));
  addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { message?: string; stack?: string } | undefined;
    send(String(r?.message ?? r ?? ""), r?.stack);
  });
}
