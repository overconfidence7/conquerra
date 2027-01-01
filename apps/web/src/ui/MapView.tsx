import { isUnknown } from "../map/status";
import type { GameContext, Order, PlayerId, PlayerView, TerritoryId } from "@conquerra/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { isAttack, moveTargets, oddsAreEstimate, oddsFor, passageOpen, planQueue, type MoveDraft } from "../logic/orders";
import type { Insets } from "../map/camera";
import { TerritoryCard } from "./TerritoryCard";
import type { MapRenderer, MapScene, OrderArrow } from "../render/types";
import { exposeHook } from "../debugHooks";
import { firstFocus, isArrow, nextTerritory, spokenTerritory } from "../map/mapKeys";
import { useHouseLook } from "../map/houseLook";
import { useGame } from "../store";
import "./mapKeys.css";

interface Props {
  ctx: GameContext;
  /** Menus over the map: fit and panning use the rest of the screen. */
  insets?: Insets;
  /** Tactical view (owned by the game screen's settings). */
  tactical: boolean;
  /** Shared handle on the renderer (for the minimap and the replay). */
  rendererRef?: React.MutableRefObject<MapRenderer | null>;
  onViewMoved?(rect: { x: number; y: number; width: number; height: number }): void;
  /** Zoom buttons on the map (the game screen has its own). */
  tools?: boolean;
  view: PlayerView;
  queue: readonly Order[];
  selected: TerritoryId | null;
  draft: MoveDraft | null;
  /** Show who could be reached from the selected territory. */
  showTargets: boolean;
  /** Territories to glow gold (recruit sites while the Recruit panel is open). */
  glow?: readonly TerritoryId[];
  /** Truce borders to draw (where you can see them). */
  truces?: MapScene["truces"];
  /** Provinces a leader's command covers, outlined (session 18). */
  area?: readonly string[];
  /** Passage land to draw, and whose land you may march through (right of passage). */
  passage?: MapScene["passage"];
  open?: readonly PlayerId[];
  onTap(t: TerritoryId): void;
  onBackground?(): void;
}

const TACTICAL_KEY = "conquerra.tactical";
export const readTactical = () => {
  try {
    return localStorage.getItem(TACTICAL_KEY) === "1";
  } catch {
    return false;
  }
};
export const saveTactical = (on: boolean) => {
  try {
    localStorage.setItem(TACTICAL_KEY, on ? "1" : "0");
  } catch {
    // Private browsing: the choice just isn't remembered.
  }
};

/** Builds what the map shows from the game screen's state. */
export function buildScene(
  ctx: GameContext,
  view: PlayerView,
  queue: readonly Order[],
  selected: TerritoryId | null,
  draft: MoveDraft | null,
  showTargets: boolean,
  glow: readonly TerritoryId[] = [],
  truces: MapScene["truces"] = [],
  passage: MapScene["passage"] = [],
  open: readonly PlayerId[] = passageOpen(view),
  area: readonly string[] = [],
): MapScene {
  // Your spies, one badge per place (and kind).
  const spyAt = new Map<string, NonNullable<MapScene["spies"]>[number]>();
  for (const s of view.spies ?? []) {
    const k = `${s.at}|${s.status}`;
    const b = spyAt.get(k);
    if (b) b.count++;
    else spyAt.set(k, { territory: s.at, status: s.status, count: 1 });
  }
  // Walk the queue step by step, so each arrow is an attack or a move as it will be when it plays.
  const arrows: OrderArrow[] = [];
  queue.forEach((o, i) => {
    if (o.kind !== "move") return;
    const before = planQueue(ctx, view, queue.slice(0, i));
    arrows.push({ key: o.id, from: o.from, to: o.to, ...(o.via ? { via: o.via } : {}), ...(o.through?.length ? { through: o.through } : {}), n: i + 1, hop: null, attack: isAttack(view, o, before), draft: false });
  });
  const plan = planQueue(ctx, view, queue);
  for (const a of arrows) a.hop = plan.hop[a.n - 1] ?? null;
  if (draft) arrows.push({ key: "draft", from: draft.from, to: draft.to, ...(draft.via ? { via: draft.via } : {}), ...(draft.through ? { through: draft.through } : {}), n: 0, hop: null, attack: isAttack(view, draft, plan), draft: true });
  return {
    view,
    selected,
    targets: showTargets && selected ? moveTargets(ctx, view, selected, plan, open).map((t) => t.to) : [],
    glow: [...glow],
    arrows,
    // Only where an attack should capture (or a hop pushes on from): the plain moves already show on your own markers.
    arriving: [...plan.captured].map((t) => ({ territory: t, troops: plan.arriving.get(t) ?? 0 })),
    odds: draft && isAttack(view, draft, plan) ? { target: draft.to, odds: oddsFor(ctx, view, plan, draft), estimate: oddsAreEstimate(plan, draft) } : null,
    truces,
    passage,
    spies: [...spyAt.values()],
    // The territory you tapped last (an attack's target while you draft it) lights up its province.
    province: ctx.map.territories.find((t) => t.id === (draft?.to ?? selected))?.province ?? null,
    area,
  };
}

const NO_GLOW: readonly TerritoryId[] = [];
const NO_TRUCES: MapScene["truces"] = [];
const NO_PASSAGE: MapScene["passage"] = [];
const NO_AREA: readonly string[] = [];

interface CardState {
  id: TerritoryId;
  x: number;
  y: number;
  how: "hover" | "hold";
}

export function MapView({ ctx, view, queue, selected, draft, showTargets, glow = NO_GLOW, truces = NO_TRUCES, passage = NO_PASSAGE, area = NO_AREA, open, onTap, onBackground, insets, tactical, rendererRef, onViewMoved, tools = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const ownRef = useRef<MapRenderer | null>(null);
  const renderer = rendererRef ?? ownRef;
  const [kind, setKind] = useState<MapRenderer["kind"] | null>(null);
  const [card, setCard] = useState<CardState | null>(null);
  // QA session 1b (QA1-20): the keyboard's focus ring, while the map has the keyboard.
  const [keyFocus, setKeyFocus] = useState<TerritoryId | null>(null);
  const built = useMemo(() => buildScene(ctx, view, queue, selected, draft, showTargets, glow, truces, passage, open, area), [ctx, view, queue, selected, draft, showTargets, glow, truces, passage, open, area]);
  const scene = useMemo(() => (keyFocus ? { ...built, keyFocus } : built), [built, keyFocus]);
  // Latest handlers and scene, for the renderer's callbacks and its async start.
  const live = useRef({ onTap, onBackground, scene, onViewMoved, insets, tactical });
  live.current = { onTap, onBackground, scene, onViewMoved, insets, tactical };

  // (The colour-blind friendly switch changes every House's colour and marks: the map is made afresh, where you left it.)
  const look = useHouseLook((s) => s.on);
  const lastCam = useRef<{ x: number; y: number; scale: number; map: string } | null>(null);
  useEffect(() => {
    const el = host.current!;
    let cancelled = false;
    let made: MapRenderer | null = null;
    const opts = {
      ctx,
      host: el,
      tactical: live.current.tactical,
      focus: view.me.capital,
      ...(live.current.insets ? { insets: live.current.insets } : {}),
      events: {
        tap: (t0: TerritoryId | null) => {
          setCard(null);
          // (Session 30, blackout fog: land you've never seen can't be picked or looked at; it's cloud.)
          const t = t0 && !isUnknown(live.current.scene.view, t0) ? t0 : null;
          if (t) live.current.onTap(t);
          else live.current.onBackground?.();
        },
        inspect: (t: TerritoryId | null, at: { x: number; y: number }, how: "hover" | "hold") => setCard(t && !isUnknown(live.current.scene.view, t) ? { id: t, x: at.x, y: at.y, how } : null),
        viewMoved: (r: { x: number; y: number; width: number; height: number }) => live.current.onViewMoved?.(r),
      },
    };
    (async () => {
      const { webglAvailable, createIllustratedRenderer } = await import("../render/pixi/PixiMapRenderer");
      let r: MapRenderer;
      // "?plainmap" in the address forces the plain map (what browsers without WebGL get), for testing.
      const plain = new URLSearchParams(location.search).has("plainmap");
      if (webglAvailable() && !plain) {
        try {
          r = await createIllustratedRenderer(opts);
        } catch (e) {
          console.warn("Illustrated map failed to start; using the Tactical map", e);
          const { createSvgRenderer } = await import("../render/svg/SvgMapRenderer");
          r = createSvgRenderer(opts);
        }
      } else {
        const { createSvgRenderer } = await import("../render/svg/SvgMapRenderer");
        r = createSvgRenderer(opts);
      }
      made = r;
      if (cancelled) return r.destroy();
      renderer.current = r;
      // For the perf/screenshot script and a quick look in the browser console.
      exposeHook("__conquerraMap", r);
      setKind(r.kind);
      r.setScene(live.current.scene);
      const was = lastCam.current;
      if (was && was.map === ctx.map.id) {
        const { cam, vp } = r.viewState();
        r.glideTo({ ...cam, scale: was.scale, x: vp.width / 2 - was.x * was.scale, y: vp.height / 2 - was.y * was.scale }, 1);
      }
      lastCam.current = null;
      // Loop F2: once all of it has arrived, keep this map for playing offline.
      // (An online game can't be played offline, so it fetches nothing for it.)
      if (!useGame.getState().online) void Promise.all([import("../offline"), r.settled]).then(([m]) => m.keepForOffline(ctx.map.id));
    })();
    return () => {
      cancelled = true;
      if (made) {
        const { cam, vp } = made.viewState();
        lastCam.current = { x: (vp.width / 2 - cam.x) / cam.scale, y: (vp.height / 2 - cam.y) / cam.scale, scale: cam.scale, map: ctx.map.id };
      }
      made?.destroy();
      renderer.current = null;
      // (So the next one is given the Tactical switch and the insets as they are by then.)
      setKind(null);
    };
    // One renderer per map; everything else is passed through setScene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.map, look]);

  useEffect(() => {
    renderer.current?.setScene(scene);
  }, [scene, kind]);

  useEffect(() => {
    renderer.current?.setTactical(tactical);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tactical, kind]);

  const insetKey = insets ? `${insets.top},${insets.right},${insets.bottom},${insets.left}` : "";
  useEffect(() => {
    if (insets) renderer.current?.setInsets(insets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insetKey, kind]);

  const hostW = host.current?.clientWidth ?? 800;

  /** Move the ring: glide the map so it's on screen, and show its card beside it (as a mouse hover would). */
  const ringTo = (t: TerritoryId) => {
    setKeyFocus(t);
    const r = renderer.current;
    const at = ctx.map.geometry?.territories.find((x) => x.id === t)?.label;
    if (!r || !at) return;
    const { cam, vp } = r.viewState();
    const ins = vp.insets ?? insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
    let sx = at.x * cam.scale + cam.x, sy = at.y * cam.scale + cam.y;
    if (sx < ins.left + 40 || sx > vp.width - ins.right - 40 || sy < ins.top + 40 || sy > vp.height - ins.bottom - 40) {
      r.centreOn(at.x, at.y);
      // (The glide ends there: the card goes where the territory will be.)
      sx = (vp.width - ins.left - ins.right) / 2 + ins.left;
      sy = (vp.height - ins.top - ins.bottom) / 2 + ins.top;
    }
    setCard({ id: t, x: sx, y: sy, how: "hover" });
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    // An open attack, move, path or Recruit box keeps its own keys (session 20): Enter on the ring at the attack's
    // target, or with a path drawn, confirms it as shown, and Escape closes the box. The game screen handles those.
    const g = useGame.getState();
    const done = () => (e.preventDefault(), e.stopPropagation());
    if (isArrow(e.key)) {
      done();
      ringTo(keyFocus ? nextTerritory(ctx, view, keyFocus, e.key) : firstFocus(ctx, view, selected));
    } else if ((e.key === "Enter" || e.key === " ") && keyFocus) {
      if (e.key === "Enter" && (g.path || (draft && draft.to === keyFocus))) return;
      done();
      setCard(null);
      if (!isUnknown(view, keyFocus)) onTap(keyFocus);
    } else if (e.key === "Escape") {
      setCard(null);
      if (g.draft || g.path || g.recruit || g.pathPick) return;
      done();
      onBackground?.();
    }
  };

  return (
    <div
      className="map-host"
      ref={host}
      data-renderer={kind ?? "loading"}
      tabIndex={0}
      role="application"
      aria-roledescription="map"
      aria-label="The map. Arrow keys move between territories, Enter picks one, Escape clears."
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        // (Only a keyboard's focus brings the ring: a click on the map focuses it too.)
        if (e.target === e.currentTarget && e.currentTarget.matches(":focus-visible") && !keyFocus) ringTo(firstFocus(ctx, view, selected));
      }}
      onBlur={(e) => {
        if (e.target === e.currentTarget) {
          setKeyFocus(null);
          setCard((c) => (c?.how === "hover" ? null : c));
        }
      }}
    >
      <div className="sr-only" aria-live="polite">
        {keyFocus ? spokenTerritory(ctx, view, keyFocus) : ""}
      </div>
      {!kind && <div className="map-loading">Unrolling the map…</div>}
      {tools && (
        <div className="map-tools" style={{ top: 8, right: 8 }}>
          <button onClick={() => renderer.current?.zoomBy(1.4)} aria-label="Zoom in">
            +
          </button>
          <button onClick={() => renderer.current?.zoomBy(1 / 1.4)} aria-label="Zoom out">
            −
          </button>
          <button onClick={() => renderer.current?.fit()} aria-label="Fit the whole map">
            ⤢
          </button>
        </div>
      )}
      {card && (
        <div
          className={`hovercard ${card.how === "hold" && card.y > 300 ? "above" : ""}`}
          role="tooltip"
          // Beside the mouse; above the finger on a phone (below it near the top), so it never hides the territory.
          style={{ left: Math.max(4, Math.min(card.x + (card.how === "hold" ? -118 : 14), hostW - 240)), top: card.how === "hold" ? (card.y > 300 ? card.y - 28 : card.y + 36) : card.y + 14 }}
        >
          <TerritoryCard ctx={ctx} view={view} id={card.id} compact={card.how === "hover"} />
        </div>
      )}
    </div>
  );
}
