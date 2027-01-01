/**
 * The game's start-up bundle: what index.html loads before the lobby shows (the entry script, anything it
 * preloads, and the stylesheet), raw and gzipped. Also fails if any map-lab or bench code got into it.
 *
 *   pnpm build && node apps/web/scripts/bundle-size.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const dist = join(dirname(fileURLToPath(import.meta.url)), "../dist");
const html = readFileSync(join(dist, "index.html"), "utf8");
const files = [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
// Static imports between the start-up chunks (Vite hoists shared code into chunks the entry imports).
const seen = new Set();
const queue = [...files];
while (queue.length) {
  const f = queue.shift();
  if (seen.has(f)) continue;
  seen.add(f);
  if (!f.endsWith(".js")) continue;
  const code = readFileSync(join(dist, f), "utf8");
  for (const m of code.matchAll(/(?:^|[;\n}])\s*import\s*(?:[\w${},\s*]+from\s*)?["']\.\/([^"']+\.js)["']/g)) queue.push(`assets/${m[1]}`);
}
let raw = 0, gz = 0;
const rows = [];
let leaked = [];
for (const f of seen) {
  const buf = readFileSync(join(dist, f));
  raw += buf.length;
  const g = gzipSync(buf).length;
  gz += g;
  rows.push(`  ${f.padEnd(44)} ${(buf.length / 1024).toFixed(1).padStart(7)} KB  (gzip ${(g / 1024).toFixed(1)} KB)`);
  const text = buf.toString("utf8");
  for (const marker of ["Map lab", "Art test bench", "Sound bench", "generateMap", "Sim this map", "What a bot knew"]) if (text.includes(marker)) leaked.push(`${f} contains "${marker}"`);
}
// Session 34: the deployed build has none of the check pages (the map lab, what a bot knew, the benches): built without
// `--mode labs`, no file of the whole build mentions them.
const labMarkers = ["Map lab", "Art test bench", "Sound bench", "Sim this map", "What a bot knew"];
const labFiles = readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js") && labMarkers.some((m) => readFileSync(join(dist, "assets", f), "utf8").includes(m)));
if (labFiles.length && !process.env.LABS_BUILD) {
  console.error(`The build has the check pages in it (${labFiles.join(", ")}). Build it with \`pnpm build\`, not \`pnpm build:labs\`.`);
  process.exit(1);
}
console.log(`Start-up bundle (what loads before the lobby):\n${rows.join("\n")}\n  total ${(raw / 1024).toFixed(1)} KB, gzip ${(gz / 1024).toFixed(1)} KB`);
// Session 32: the allowance is Step 0's size (396.2 KB, once Zod left the start-up code: the content data is used as it
// stands, checked by a test) plus 2 KB. (Session 31: 468.1 plus 2.) A deploy stops above it.
// Session 34: 400.0 for this session (the opponents to 19 and the twenty Houses add a little; the report and block
// panels load with the game or the table).
// QA session 1b: 401.4 (the store remembers which replay you saw, one main landmark, the small-button and hidden-text
// rules; the CSP's strict-page module for Pixi loads with the map, not here).
// Jan 1 (the loop): the end screen's styles moved out (ui/over.css), which left about 2.5 KB for the first game to come (P6).
const ALLOWANCE_KB = 401.4;
if (raw / 1024 > ALLOWANCE_KB) {
  console.log(`
The start-up bundle is over its allowance of ${ALLOWANCE_KB} KB. Move something out of the lobby's first paint.`);
  process.exit(1);
}
if (leaked.length) {
  console.log(`\nLab code leaked into the start-up bundle:\n  ${leaked.join("\n  ")}`);
  process.exit(1);
}
// Loop F2: what the service worker fetches on a first visit (it was 12.2 MB; Nate, Dec 15: only what it needs). Pictures,
// sounds and maps are kept as they're used (vite.config.ts), so only code should make this grow.
const PRECACHE_KB = 3300;
const listed = [...new Set([...readFileSync(join(dist, "sw.js"), "utf8").matchAll(/url:"([^"]+)"/g)].map((m) => m[1]))];
const kept = listed.reduce((a, f) => a + readFileSync(join(dist, f)).length, 0) / 1024;
console.log(`\nA first visit keeps ${listed.length} files, ${kept.toFixed(0)} KB (allowance ${PRECACHE_KB} KB)`);
if (!listed.length || kept > PRECACHE_KB) {
  console.log(listed.length ? "That's over the allowance: something other than code is being fetched up front." : "No list found in sw.js: has the service worker's build changed?");
  process.exit(1);
}
