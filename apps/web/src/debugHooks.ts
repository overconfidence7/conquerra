/**
 * QA session 1a (QA1-16): the window hooks the screenshot and check scripts drive the game with (`__conquerraStore`,
 * `__conquerraMap`, `__conquerraTimeline`, `__conquerraReplay`, `__conquerraReplayAt`, `__conquerraMusic`,
 * `__conquerraMixer`, `__conquerraAmbience`, `__conquerraSoundLog`). They show nothing a player can't already see, but
 * they make scripting a turn from the console trivial, so the shipped page has them only with `?debug` in its address.
 * The labs build (`pnpm build:labs`) and the dev server always have them. Every script that uses them adds `?debug`.
 */
export const DEBUG_HOOKS: boolean = (() => {
  if (import.meta.env.DEV || import.meta.env.VITE_LABS === "on") return true;
  try {
    return typeof location !== "undefined" && new URLSearchParams(location.search).has("debug");
  } catch {
    return false;
  }
})();

type Hooks = Record<string, unknown>;

/** Put `value` on `window[name]` for the scripts (only when the hooks are on). */
export function exposeHook(name: string, value: unknown): void {
  if (DEBUG_HOOKS && typeof window !== "undefined") (window as unknown as Hooks)[name] = value;
}

/** What a script put on `window[name]` (undefined unless the hooks are on). */
export function readHook<T>(name: string): T | undefined {
  return DEBUG_HOOKS && typeof window !== "undefined" ? ((window as unknown as Hooks)[name] as T | undefined) : undefined;
}
