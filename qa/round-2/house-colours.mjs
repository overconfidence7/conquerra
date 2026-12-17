/**
 * QA round 2, Part 5: can colour-blind players tell the twenty Houses apart on the map?
 * Each House's land colour (`land` in apps/web/src/map/houses.ts: what owned territory is tinted) is put through the
 * Machado, Oliveira and Fernandes (2009) simulation of protanopia, deuteranopia and tritanopia at full strength, and
 * every pair is measured with CIEDE2000. Under 10 is "hard to tell apart side by side"; under 6 "the same colour" at a
 * glance on a busy map. (The Houses' patterns show on shields and the power graph, not on the land.)
 *   node qa/round-2/house-colours.mjs
 */
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../apps/web/src/map/houses.ts", import.meta.url), "utf8");
const houses = [...src.matchAll(/\{ name: "([^"]+)", color: "(#[0-9a-f]{6})", glow: "#[0-9a-f]{6}", land: "(#[0-9a-f]{6})"/gi)].map((m) => ({ name: m[1], land: m[3] })).filter((h) => h.name !== "Neutral");
if (houses.length !== 20) throw new Error(`expected 20 Houses, read ${houses.length}`);

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const M = {
  normal: null,
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  // A second way for the two common kinds: Viénot, Brettel and Mollon (1999), as DaltonLens gives it in linear RGB.
  "protanopia (Viénot)": [[0.11238, 0.88762, 0], [0.11238, 0.88762, 0], [0.00401, -0.00401, 1]],
  "deuteranopia (Viénot)": [[0.29275, 0.70725, 0], [0.29275, 0.70725, 0], [-0.02234, 0.02234, 1]],
};
function simulate(hex, kind) {
  const lin = hexRgb(hex).map(toLin);
  const m = M[kind];
  const out = m ? m.map((row) => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]) : lin;
  return out.map((c) => toSrgb(Math.max(0, c)));
}
function lab(rgb) {
  const [r, g, b] = rgb.map(toLin);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
function de2000([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b, a) => { const v = Math.atan2(b, a) / rad; return v < 0 ? v + 360 : v; };
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = h2p - h1p;
  if (C1p * C2p === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lb = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hb = h1p + h2p;
  if (C1p * C2p !== 0) hb = Math.abs(h1p - h2p) > 180 ? (hb + (hb < 360 ? 360 : -360)) / 2 : hb / 2;
  const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hb - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2), Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

for (const kind of Object.keys(M)) {
  const labs = houses.map((h) => lab(simulate(h.land, kind)));
  const pairs = [];
  for (let i = 0; i < houses.length; i++) for (let j = i + 1; j < houses.length; j++) pairs.push({ a: i, b: j, d: de2000(labs[i], labs[j]) });
  pairs.sort((x, y) => x.d - y.d);
  const close = pairs.filter((p) => p.d < 10);
  const same = pairs.filter((p) => p.d < 6);
  const firstTen = close.filter((p) => p.a < 10 && p.b < 10);
  console.log(`${kind}: closest ${pairs[0].d.toFixed(1)} (${houses[pairs[0].a].name}/${houses[pairs[0].b].name}); pairs under 10: ${close.length} (${firstTen.length} among the first ten, the people's); under 6: ${same.length}`);
  for (const p of close.slice(0, 12)) console.log(`   ${p.d.toFixed(1).padStart(5)}  ${houses[p.a].name} (${p.a + 1}) / ${houses[p.b].name} (${p.b + 1})`);
}
