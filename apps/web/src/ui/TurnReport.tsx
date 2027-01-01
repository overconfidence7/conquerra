import type { GameContext, PlayerView } from "@conquerra/engine";
import type { TurnReport as Report } from "../host/protocol";
import { groupReport } from "../logic/report";
import type { LogLine } from "../logic/text";
import { namer, voiceText } from "../logic/text";
import { useGame } from "../store";
import { Frame } from "./Frame";
import { LessonReportLine } from "./Lesson";
import { GuideReportLine } from "./Guide";

function Lines({ lines }: { lines: LogLine[] }) {
  return (
    <ul className="log">
      {lines.map((l, i) => (
        <li key={i} className={`tone-${l.tone}`} style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
          {l.text}
        </li>
      ))}
    </ul>
  );
}

/** The turn report, grouped: your gains and losses, then what you saw, then the fog. */
export function ReportBody({ ctx, view, report }: { ctx: GameContext; view: PlayerView; report: Report }) {
  // Your view while you planned this turn, so a called-off attack can say what you planned for.
  const before = useGame((s) => s.lastBefore);
  const g = groupReport(ctx, report.events, namer(ctx, view, before?.turn === report.turn ? before : null));
  return (
    <>
      {/* Session 31: in a lesson, the goal's state comes first. */}
      <LessonReportLine />
      <GuideReportLine />
      <section className="report-group">
        <h3>Your gains and losses</h3>
        {g.yours.length ? <Lines lines={g.yours} /> : <p className="muted small">Nothing happened to you this turn. Enjoy it while it lasts.</p>}
      </section>
      {!!report.voices?.length && (
        <section className="report-group voices">
          <h3>Your leaders</h3>
          <Lines lines={report.voices.map((v) => ({ text: voiceText(v), tone: "info" }))} />
        </section>
      )}
      {g.seen.length > 0 && (
        <section className="report-group">
          <h3>What you saw</h3>
          <Lines lines={g.seen} />
        </section>
      )}
      {g.fog.length > 0 && (
        <section className="report-group">
          <h3>What came out of the fog</h3>
          <Lines lines={g.fog} />
        </section>
      )}
    </>
  );
}

/** Online (session 26): you missed the turn and your leaders played it for you. */
const ranByLeaders = (view: PlayerView, report: Report) => !!report.ranByLeaders?.includes(view.me.id);

export function TurnReportDialog({ ctx, view, report, autoLocked, onClose, onWatchAgain }: { ctx: GameContext; view: PlayerView; report: Report; autoLocked: boolean; onClose(): void; onWatchAgain(): void }) {
  return (
    // (QA session 1b: on a phone the overlay stops above the bottom bar, so one tap on the wax seal locks in: QA1-25.)
    <div className="overlay report-overlay" onClick={onClose}>
      <Frame className="dialog" role="dialog" label="Turn report" title={`Turn ${report.turn} report`}>
        <div className="scroll" tabIndex={0} role="region" aria-label={`Turn ${report.turn} report`} onClick={(e) => e.stopPropagation()}>
          {autoLocked && !ranByLeaders(view, report) && <p className="tcard-intel">Time ran out, so your orders were locked in for you.</p>}
          {report.ranByLeaders?.map((p) => (
            <p key={p} className="tcard-intel">
              {p === view.me.id
                ? "Your leaders ran your House this turn: you sent no orders before time ran out. Your Leader runs the military on 80% of your income and your Steward the realm on 20%, until you change it."
                : `${view.players.find((x) => x.id === p)?.name ?? p}'s leaders ran their House this turn.`}
            </p>
          ))}
          <ReportBody ctx={ctx} view={view} report={report} />
        </div>
        <div className="dialog-actions" onClick={(e) => e.stopPropagation()}>
          <button onClick={onWatchAgain}>Watch again</button>
          <button className="primary" onClick={onClose} autoFocus>
            On to turn {view.turn}
          </button>
        </div>
      </Frame>
    </div>
  );
}
