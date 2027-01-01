import { useEffect, useState } from "react";
import { create } from "zustand";
import type { PlayerView } from "@conquerra/engine";
import type { EndAct, EndView } from "../../host/protocol";
import { useGame } from "../../store";
import { isLongTurn } from "../../logic/longTurn";
import { Frame } from "../Frame";
import { list, nameIn, useLeft } from "./pause";

/**
 * Ending an online game by agreement (the loop's F1, Nate's call of Dec 15: no turn limit online). The card that asks
 * the table, the vote as each person sees it, and what the page says when it doesn't pass. The room decides everything;
 * this shows it. Online only, never in the start-up bundle.
 */

/** What the page says (the voice guide applies). */
export const END_UI = {
  score: "The highest score wins: 1 for each territory, 3 for each full province and 1 for every 10 gold (your leaders' purses count).",
  ask: "End the game here, on points? It ends only if everyone still playing agrees within a minute, and you can ask once a turn.",
  askLong: "End the game here, on points? It ends only if everyone still playing agrees before the turn's clock runs out. Anyone who's away is told, and the turn waits for their answer. You can ask once a turn.",
  askAlone: "End the game here, on points? You're the only person still playing, so it ends as soon as you say so.",
  asked: "You've asked this turn. You can ask again next turn.",
  asks: (who: string) => `${who} asks to end the game here, on points. If everyone agrees, it's over.`,
  waiting: (yes: string, waiting: string) => `The vote to end the game: ${yes} agreed. Waiting for ${waiting}.`,
  holds: (left: string) => `The turn waits for your answer, even if everyone has locked in. ${left} left.`,
  folded: (left: string) => `Vote on ending the game: ${left} left`,
  agreed: (who: string) => `${who} agreed too.`,
  no: (who: string) => `${who} voted to play on, so the game goes on.`,
  youNo: "You voted to play on, so the game goes on.",
  noAnswer: (who: string) => `${who} didn't answer the vote in time, so the game goes on.`,
  lapsed: "The vote ran out of time, so the game goes on.",
} as const;

interface EndVoteState {
  view: EndView | null;
  /** The confirm card before asking (Settings). */
  asking: boolean;
  act: ((a: EndAct) => Promise<void>) | null;
}

export const useEndVote = create<EndVoteState>(() => ({ view: null, asking: false, act: null }));

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The room's news about the vote, as a line for this page (everyone at the table hears who said what), or null. */
export function endVoteLine(e: EndView, view: PlayerView | null): string | null {
  const n = e.news;
  if (!n || !view || n.kind !== "failed") return null;
  if (n.why === "no") return n.who[0] === view.me.id ? END_UI.youNo : END_UI.no(nameIn(view, n.who[0]!));
  return n.who.length ? END_UI.noAnswer(capital(list(n.who.map((id) => nameIn(view, id))))) : END_UI.lapsed;
}

/** The cards: ask (confirm), and a vote to answer or wait on. */
export function EndCard({ top }: { top: number }) {
  const { view: e, asking, act } = useEndVote();
  const view = useGame((s) => s.view);
  const people = useGame((s) => s.people);
  const clock = useGame((s) => s.clock);
  const long = isLongTurn(clock?.turnMs);
  const [busy, setBusy] = useState(false);
  // A vote can be open for hours on a long turn: its card folds to one line, so you can see the map and plan.
  const [folded, setFolded] = useState<string | null>(null);
  const left = useLeft(e?.vote?.endsAt);
  // (Your own question is for the turn you opened it in.)
  const turn = view?.turn;
  useEffect(() => useEndVote.setState({ asking: false }), [turn]);
  if (!view || !act || view.winner) return null;
  const me = view.me.id;
  const run = (a: EndAct) => {
    setBusy(true);
    void act(a).finally(() => setBusy(false));
  };
  const style = { position: "absolute" as const, zIndex: 41, left: 8, right: 8, top, maxWidth: 520, margin: "0 auto" };
  // (Two lines of text over the buttons, not beside them: a notice is a row by default.)
  const tall = { ...style, flexDirection: "column" as const, alignItems: "stretch", gap: 6 };
  if (e?.vote) {
    const { by, yes } = e.vote;
    const agreed = yes.filter((id) => id !== by);
    const key = `${view.turn}:${by}`;
    if (long && folded === key && (e.vote.waiting.includes(me) || yes.includes(me)))
      return (
        <button className="vote-folded small" style={{ position: "absolute", zIndex: 41, right: 8, top }} onClick={() => setFolded(null)}>
          {END_UI.folded(left)}
        </button>
      );
    const fold = long && (
      <button className="link small" onClick={() => setFolded(key)}>
        {e.vote.waiting.includes(me) ? "Later" : "Hide"}
      </button>
    );
    if (e.vote.waiting.includes(me))
      return (
        <Frame className="slim notice pause-card" style={tall} role="alertdialog" label="A vote to end the game">
          <p className="small">{END_UI.asks(capital(nameIn(view, e.vote.by)))}</p>
          {agreed.length > 0 && <p className="small">{END_UI.agreed(capital(list(agreed.map((id) => nameIn(view, id)))))}</p>}
          <p className="small muted">{END_UI.score}</p>
          {long && <p className="small muted">{END_UI.holds(left)}</p>}
          <div className="dialog-actions">
            <button disabled={busy} onClick={() => run({ do: "yes", turn: view.turn, by })}>
              End it on points
            </button>
            <button disabled={busy} onClick={() => run({ do: "no", turn: view.turn, by })}>
              Play on
            </button>
            {fold || <span className="muted small">{left}</span>}
          </div>
        </Frame>
      );
    if (e.vote.yes.includes(me))
      return (
        <Frame className="slim notice pause-card" style={style} role="status">
          <p className="small">
            {END_UI.waiting(capital(list(e.vote.yes.map((id) => nameIn(view, id)))), list(e.vote.waiting.map((id) => nameIn(view, id))))} <span className="muted" aria-hidden>{left}</span>
          </p>
          {long && by === me && (
            <button className="link small" disabled={busy} onClick={() => run({ do: "no", turn: view.turn, by })}>
              Take it back
            </button>
          )}
          {fold}
        </Frame>
      );
    return null;
  }
  if (!asking) return null;
  const alone = !(people ?? []).some((id) => id !== me && view.players.find((p) => p.id === id)?.eliminatedTurn === null);
  return (
    <Frame className="slim notice pause-card" style={tall} role="dialog" label="End the game on points">
      <p className="small">{e?.asked ? END_UI.asked : alone ? END_UI.askAlone : long ? END_UI.askLong : END_UI.ask}</p>
      {!e?.asked && <p className="small muted">{END_UI.score}</p>}
      <div className="dialog-actions">
        <button disabled={busy || !!e?.asked} onClick={() => (useEndVote.setState({ asking: false }), run({ do: "ask", turn: view.turn, ...(alone ? { alone: true as const } : {}) }))}>
          {alone ? "End it on points" : "Ask the table"}
        </button>
        <button onClick={() => useEndVote.setState({ asking: false })}>Play on</button>
      </div>
    </Frame>
  );
}
