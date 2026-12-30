import { usedArt } from "./art/book";

/**
 * "A map plays offline once it's been played once" (loop F2). The service worker keeps what a page fetches from the moment
 * it's running, but on a first visit a game can start before that, and the engine's worker fetches the map by itself. So
 * once the map is on screen, this goes over what the game loaded (the map's data, its pictures) and asks again for
 * whatever isn't kept yet: the browser mostly has it at hand, and the service worker keeps it on the way through.
 */

/** What isn't kept yet, of what a game on this map needs. */
export async function missing(urls: Iterable<string>, kept: (url: string) => Promise<unknown>): Promise<string[]> {
  const all = [...new Set(urls)];
  const have = await Promise.all(all.map(kept));
  return all.filter((_, i) => !have[i]);
}

/** The service worker, once it's running this page (false: it never came, for example in a private window). */
async function running(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  if (navigator.serviceWorker.controller) return true;
  return new Promise((done) => {
    const t = setTimeout(() => done(false), 120_000);
    navigator.serviceWorker.addEventListener("controllerchange", () => (clearTimeout(t), done(true)), { once: true });
  });
}

export async function keepForOffline(mapId: string) {
  // (With the browser's data saver on, only what passed through anyway is kept.)
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  if (!import.meta.env.PROD || !(await running())) return;
  try {
    const maps = (await (await fetch("/map-files.json")).json()) as Record<string, string[]>;
    const wanted = await missing([...usedArt, ...(maps[mapId] ?? [])], (u) => caches.match(u));
    // The map itself first (taken from the end), a few at a time: a game is being played.
    const next = async () => {
      for (let u = wanted.pop(); u; u = wanted.pop()) await fetch(u).then((r) => r.blob());
    };
    await Promise.all([next(), next(), next()]);
  } catch {
    // Offline, or the browser is out of room: the next game on this map tries again.
  }
}
