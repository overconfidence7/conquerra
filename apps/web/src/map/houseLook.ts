import { create } from "zustand";
import { HOUSES, type House } from "./houses";

/**
 * Settings, "Colour-blind friendly" (P1, QA2-04; Nate, Dec 29), remembered on this device. On, every House's pattern shows
 * on its land, and the colours that look alike to colour-blind eyes move apart (Azure and Purpure were nearly the same
 * to the commonest kind). Off is the look Nate chose, unchanged. Loaded before the first paint only when it's on (main.tsx),
 * otherwise with the game: none of it is in the start-up bundle.
 */
export const LOOK_KEY = "conquerra.colourBlind";

/**
 * The colours when it's on, in HOUSES' order: each keeps its hue and its name ("blue", "dark green"), and mostly its lightness
 * moves. Searched for (Jan 1) so that, in normal sight and under five simulations of colour blindness, the first
 * ten Houses are all at least 12.5 apart (CIEDE2000; 10 is hard to tell apart, and the normal look has pairs at 2.6) and
 * all twenty at least 9. house-look.test.ts measures them.
 */
export const FRIENDLY: readonly string[] = [
  "#377cf9", "#aa0305", "#ecb51d", "#219d5b", "#7b35b5", "#bd5d00", "#00cdcf", "#962e5a", "#999999", "#2c2c2c",
  "#f892c1", "#245135", "#a6ffe9", "#a19d25", "#dbf858", "#7c7181", "#85644e", "#1b207f", "#e57a74", "#5d0710",
];

const NORMAL: readonly House[] = HOUSES.map((h) => h);

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** A share of the way to white: the border's glow, and the marks on the land. */
const lighter = (h: string, t: number) => `#${rgb(h).map((c) => Math.round(c + (255 - c) * t).toString(16).padStart(2, "0")).join("")}`;
const luminance = (h: string) => {
  const [r, g, b] = rgb(h).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The friendly House for a normal one. */
export function friendlyHouse(i: number): House {
  const h = NORMAL[i]!, color = FRIENDLY[i]!;
  return { ...h, color, land: color, glow: lighter(color, 0.5), ink: luminance(color) > 0.24 ? "#14181f" : "#ffffff" };
}

const read = () => {
  try {
    return localStorage.getItem(LOOK_KEY) === "1";
  } catch {
    return false;
  }
};

/** Everything that draws a House reads HOUSES: the list itself changes, and whoever shows one draws again. */
function apply(on: boolean) {
  (HOUSES as House[]).splice(0, NORMAL.length, ...NORMAL.map((h, i) => (on ? friendlyHouse(i) : h)));
}

export const useHouseLook = create<{ on: boolean; set(on: boolean): void }>((set) => {
  const on = read();
  if (on) apply(true);
  return {
    on,
    set(v) {
      try {
        if (v) localStorage.setItem(LOOK_KEY, "1");
        else localStorage.removeItem(LOOK_KEY);
      } catch {
        // Private browsing: it lasts for this visit.
      }
      apply(v);
      set({ on: v });
    },
  };
});
