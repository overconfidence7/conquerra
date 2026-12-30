import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { dirname, join, resolve } from "node:path";
import { defineConfig } from "vite";

/** "0.1.0 · Oct 4 · 8b6d540": shown in Settings, so we can tell which version a phone is running. */
function buildLabel() {
  // The stale-build check (scripts/s21-stale-build.mjs) builds a second, "newer" version under another label.
  if (process.env.CONQUERRA_BUILD) return process.env.CONQUERRA_BUILD;
  let commit = "local";
  try {
    commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    // A build with uncommitted changes says so ("8b6d540+"): it isn't exactly that commit (deploys refuse one).
    if (execSync("git status --porcelain", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()) commit += "+";
  } catch {
    // Not a git checkout.
  }
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${process.env.npm_package_version ?? "0.1.0"} · ${date} · ${commit}`;
}
import { VitePWA } from "vite-plugin-pwa";
import type { Plugin } from "vite";
import { NETWORK_ONLY_NAVIGATIONS } from "./src/logic/freshness";
import catalog from "../../packages/content/data/maps/catalog.json";

// Each map's data is its own file (`loadMap`; one copy for the page, one for the engine's worker). None is fetched up
// front (loop F2; Embervale and Greatmarch were): a map is kept for offline play once a game on it has started.
const MAPS = catalog.map((m) => m.id);

const BUILD = buildLabel();

/**
 * `version.json`: which build is live (session 21). The app fetches it on every load, past the offline cache, and
 * compares it with the build it's running, so an old build can't hide behind an update check that failed.
 */
function versionFile(): Plugin {
  return {
    name: "conquerra-version-file",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: `${JSON.stringify({ build: BUILD })}
` });
    },
  };
}

/**
 * Loop F2: what the offline cache needs to know about this build, written once its files are out and before the service
 * worker's list is made.
 *  - `art/manifest.json` gets each picture's fingerprint (`castle.webp?v=1a2b3c4d`): a picture's address changes when the
 *    picture does, so the cache can keep it for good and never ask the server about it again.
 *  - `map-files.json`: which built file holds each map for the engine's worker, the one a game played offline reads (the
 *    page has a copy of its own, for online games), so `src/offline.ts` can keep the map in play.
 */
function offlineLists(): Plugin {
  return {
    name: "conquerra-offline-lists",
    apply: "build",
    writeBundle({ dir }, bundle) {
      const art = join(dir!, "art");
      const at = join(art, "manifest.json");
      if (existsSync(at)) {
        const stamp = (file: string) => `${file}?v=${createHash("sha256").update(readFileSync(join(art, file))).digest("hex").slice(0, 8)}`;
        const manifest = JSON.parse(readFileSync(at, "utf8")) as { assets: Record<string, { file: string; tintMask?: string; hd?: { file: string } }> };
        for (const e of Object.values(manifest.assets)) {
          e.file = stamp(e.file);
          if (e.tintMask) e.tintMask = stamp(e.tintMask);
          if (e.hd) e.hd.file = stamp(e.hd.file);
        }
        writeFileSync(at, JSON.stringify(manifest));
      }
      const built = readdirSync(join(dir!, "assets")).filter((f) => bundle[`assets/${f}`]?.type !== "chunk");
      const files = Object.fromEntries(MAPS.map((id) => [id, built.filter((f) => MAP_FILE.exec(f)?.[1] === id).map((f) => `/assets/${f}`)]));
      writeFileSync(join(dir!, "map-files.json"), JSON.stringify(files));
    },
  };
}
/** A map's built file: its id, then Vite's hash (eight characters, which can hold a dash itself). */
const MAP_FILE = new RegExp(String.raw`^(${MAPS.join("|")})-[\w-]{8}\.js$`);

/**
 * Session 34: the check pages (`src/lab/`, `?lab=...`) are out of the deployed build. `main.tsx` already never opens
 * them there, but Vite still read their code and wrote out the known-map worker it starts; so outside `pnpm dev` and
 * `pnpm build:labs` (`--mode labs`), any import of `src/lab/` is an empty module.
 */
const NO_LABS = "\0conquerra-no-labs";
function noLabs(on: boolean): Plugin {
  return {
    name: "conquerra-no-labs",
    enforce: "pre",
    resolveId(source, importer) {
      if (on || !importer) return null;
      const target = source.startsWith(".") ? resolve(dirname(importer), source) : source;
      return /[\\/]src[\\/]lab[\\/]/.test(target) ? NO_LABS : null;
    },
    load(id) {
      return id === NO_LABS ? "export {};" : null;
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [
    noLabs(command === "serve" || mode === "labs"),
    react(),
    versionFile(),
    offlineLists(),
    // The installable app: a manifest (name, colours, icons) and offline caching, so single player works with no
    // connection once a map has been played (`src/offline.ts`). New versions wait for "Update ready" instead of reloading mid-game.
    VitePWA({
      registerType: "prompt",
      // The preview sits behind Cloudflare Access: the manifest must be fetched with the login cookie, or the
      // browser gets the sign-in page instead and won't offer to install the app.
      useCredentials: true,
      includeAssets: ["icons/favicon-64.png"],
      // (The big icons are the phone's, for installing: it fetches the one it wants.)
      includeManifestIcons: false,
      manifest: {
        name: "Conquerra",
        short_name: "Conquerra",
        description: "A fantasy strategy game: set your orders, lock in, and watch everyone's plans collide.",
        theme_color: "#0f1620",
        background_color: "#0f1620",
        display: "standalone",
        orientation: "any",
        // (Session 35: the installed app opens on the lobby; its id is the one Chrome already gave it, so a copy installed
        // before stays the same app.)
        id: "/",
        scope: "/",
        start_url: "/",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Loop F2 (Nate, Dec 15: the first visit downloads only what it needs; it was 12.5 MB): up front come the page, all
        // of the game's code, the letters it's written in, and the lobby's thumbnails. The code is all here, menus too: a
        // game that's open when a new build goes out must never need a file the server no longer has. The pictures, the
        // sounds and each map's data are kept as they're used.
        globPatterns: ["**/*.{js,css,html,json}", "assets/*-latin-*.woff2", "icons/icon-192.png"],
        // version.json is never cached: it's how the app finds out a newer build is live.
        globIgnores: [...MAPS.map((id) => `**/assets/${id}-*.js`), "version.json"],
        // The very first visit too: what the page fetches goes through the cache as soon as it's running, not from the
        // next visit on.
        clientsClaim: true,
        runtimeCaching: [
          // The game's sounds (session 24) aren't fetched up front: each is kept once it has played, and refreshed in the
          // background (a replaced sound keeps its name).
          {
            urlPattern: /\/sound\/[\w-]+\.mp3$/,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "sound", expiration: { maxEntries: 120, purgeOnQuotaError: true } },
          },
          {
            urlPattern: new RegExp(String.raw`/assets/(${MAPS.join("|")})-[\w-]+\.js$`),
            handler: "CacheFirst",
            options: { cacheName: "maps", expiration: { maxEntries: 40, purgeOnQuotaError: true } },
          },
          // Pictures: about 190 of them, and the address says which version (`offlineLists`), so a kept one is right.
          {
            urlPattern: /\/art\/[\w.-]+\.webp\?v=\w+$/,
            handler: "CacheFirst",
            options: {
              cacheName: "art",
              expiration: { maxEntries: 400, purgeOnQuotaError: true },
              // Pictures only: a missing file is answered with the lobby's page, which must never be kept as one.
              cacheableResponse: { statuses: [200], headers: { "content-type": "image/webp" } },
            },
          },
          // Letters of other alphabets, the first time a name or a chat needs them.
          {
            urlPattern: /\/assets\/[\w-]+\.woff2$/,
            handler: "CacheFirst",
            options: { cacheName: "letters", expiration: { maxEntries: 40, purgeOnQuotaError: true } },
          },
        ],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: "/index.html",
        // "Sign in again" and Cloudflare Access's own pages must reach the server, or the sign-in never happens.
        navigateFallbackDenylist: NETWORK_ONLY_NAVIGATIONS,
        cleanupOutdatedCaches: true,
        // Session 29: "your turn" pushes (public/push-sw.js), loaded into this same service worker: its caching and
        // updates stay exactly as generated, and the push code is a few plain lines beside them.
        importScripts: ["push-sw.js"],
      },
    }),
  ],
  define: { __BUILD__: JSON.stringify(BUILD) },
  worker: { format: "es" },
  server: { open: true },
}));
