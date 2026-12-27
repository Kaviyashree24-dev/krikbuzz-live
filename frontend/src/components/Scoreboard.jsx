import { Radio, RefreshCw, Sparkles } from "lucide-react";

function ballPillStyle(label) {
  if (label === "W") return "bg-live-500 text-white border-live-400";
  if (label === "6") return "bg-pitch-500 text-[#101827] border-pitch-400";
  if (label === "4") return "bg-[#F59E0B] text-[#101827] border-[#FBBF24]";
  if (label.includes("WD") || label.includes("NB")) {
    return "bg-[#F59E0B]/20 text-[#FCD34D] border-[#F59E0B]/40";
  }
  if (label.includes("B")) {
    return "bg-[#334561] text-white border-[#4a6285]";
  }
  return "bg-[#172033] text-[#B8C2D1] border-[#334561]";
}

export default function Scoreboard({
  match,
  summary,
  balls,
  lastSeq,
  reconnectCount,
  wsStatus,
  onSimulateDrop,
}) {
  if (!match) {
    return (
      <section className="scoreboard-glow rounded-2xl p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-5 w-52 rounded-full bg-[#334561]" />
          <div className="h-14 w-64 rounded-xl bg-[#334561]" />
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-8 w-8 rounded-full bg-[#334561]" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  const score = match.score;
  const inn1 = summary?.innings_1 || match.innings_scores?.[0];
  const recentStrip = [...balls].slice(-10);
  const statusPill = {
    live: { label: "LIVE NOW", cls: "bg-live-500 text-white" },
    paused: { label: "PAUSED", cls: "bg-[#D97706] text-white" },
    innings_break: {
      label: "INNINGS BREAK",
      cls: "bg-[#334561] text-white",
    },
    completed: {
      label: "MATCH COMPLETE",
      cls: "bg-pitch-600 text-white",
    },
  }[match.status] || { label: match.status?.toUpperCase(), cls: "bg-[#334561] text-white" };

  return (
    <section
      aria-live="polite"
      className="scoreboard-glow relative overflow-hidden rounded-2xl p-5 sm:p-7"
    >
      {/* Top badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide ${statusPill.cls}`}
          >
            <Radio className="h-3 w-3" />
            {statusPill.label}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-1 text-[11px] font-semibold text-[#FCD34D]">
            DEMO SIMULATION · ID: {match.id}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#B8C2D1] tabular-nums">
          <span>
            Cycle <strong className="text-white">#{match.cycle}</strong>
          </span>
          <span className="text-[#4a6285]">•</span>
          <span>
            Seq <strong className="font-mono text-white">{lastSeq}</strong>
          </span>
          <span className="text-[#4a6285]">•</span>
          <span>
            WS:{" "}
            <strong
              className={
                wsStatus === "live"
                  ? "text-pitch-400"
                  : wsStatus === "offline"
                  ? "text-live-400"
                  : "text-[#F59E0B]"
              }
            >
              {wsStatus.toUpperCase()}
            </strong>
          </span>
          {reconnectCount > 0 && (
            <>
              <span className="text-[#4a6285]">•</span>
              <span>
                Reconnects: <strong className="text-white">{reconnectCount}</strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Main score row */}
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-[#B8C2D1]">
            {match.venue}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <span className="rounded-md border border-[#F59E0B]/40 bg-[#101827] px-2 py-0.5 text-xs font-bold text-[#F59E0B]">
              {match.team_a_short}
            </span>
            <span className="text-sm font-semibold text-white">{match.team_a}</span>
            <span className="text-xs font-semibold text-[#B8C2D1]">vs</span>
            <span className="rounded-md border border-[#334561] bg-[#101827] px-2 py-0.5 text-xs font-bold text-white">
              {match.team_b_short}
            </span>
            <span className="text-sm font-semibold text-white">{match.team_b}</span>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
            <span className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
              {score?.runs ?? 0}/{score?.wickets ?? 0}
            </span>
            <span className="text-xl font-bold text-[#F59E0B] sm:text-2xl">
              ({score?.overs_display ?? "0.0"} / {match.max_overs}.0 ov)
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#B8C2D1]">
            <span>
              Innings <strong className="text-white">{match.current_innings}</strong>:{" "}
              <strong className="text-white">{score?.batting_team}</strong>
            </span>
            <span>
              CRR:{" "}
              <strong className="font-mono text-[#F59E0B] tabular-nums">
                {(score?.run_rate ?? 0).toFixed(2)}
              </strong>
            </span>
            {match.current_innings === 2 &&
              match.first_innings_target != null &&
              (() => {
                const reqRuns = Math.max(0, match.first_innings_target - (score?.runs ?? 0));
                const ballsLeft = Math.max(
                  0,
                  match.max_overs * 6 - (score?.legal_balls ?? 0)
                );
                const rrr = ballsLeft > 0 ? reqRuns / (ballsLeft / 6) : 0;
                return (
                  <>
                    <span>
                      Target:{" "}
                      <strong className="font-mono text-white tabular-nums">
                        {match.first_innings_target}
                      </strong>
                    </span>
                    {match.status === "live" && (
                      <span>
                        Need <strong className="text-white tabular-nums">{reqRuns}</strong> in{" "}
                        <strong className="text-white tabular-nums">{ballsLeft}</strong> balls ·
                        RRR:{" "}
                        <strong className="font-mono text-[#FCD34D] tabular-nums">
                          {rrr.toFixed(2)}
                        </strong>
                      </span>
                    )}
                  </>
                );
              })()}
            {match.current_innings === 2 && inn1 && (
              <span className="text-[#B8C2D1]">
                ({inn1.batting_short}: {inn1.runs}/{inn1.wickets} in {inn1.overs_display})
              </span>
            )}
          </div>

          {match.result_text && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-pitch-500/40 bg-pitch-500/15 px-3.5 py-2 text-sm font-bold text-pitch-400">
              <Sparkles className="h-4 w-4" />
              {match.result_text}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSimulateDrop}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#334561] bg-[#172033] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#F59E0B]/60 hover:text-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Test Replay (since={lastSeq})
        </button>
      </div>

      {/* Recent Ball Sequence Strip */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#334561] pt-4">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-[#B8C2D1]">
          Recent Balls
        </span>
        {recentStrip.length === 0 ? (
          <span className="text-xs text-[#8ea0ba]">Waiting for first delivery...</span>
        ) : (
          recentStrip.map((b) => (
            <span
              key={b.seq}
              title={`seq #${b.seq} · Over ${b.over_display} · ${b.bowler} to ${b.batter}`}
              className={`inline-flex h-8 min-w-[2rem] items-center justify-center rounded-full border px-2 text-xs font-bold tabular-nums ${ballPillStyle(
                b.event_label
              )}`}
            >
              {b.event_label}
            </span>
          ))
        )}
      </div>
    </section>
  );
}
