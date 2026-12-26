import { Radio, RefreshCw, Sparkles } from "lucide-react";

function ballPillStyle(label) {
  if (label === "W") return "bg-red-500 text-white border-red-400";
  if (label === "6") return "bg-pitch-500 text-navy-950 border-pitch-400";
  if (label === "4") return "bg-sky-500 text-navy-950 border-sky-400";
  if (label.includes("WD") || label.includes("NB")) {
    return "bg-amber-500/20 text-amber-300 border-amber-500/40";
  }
  if (label.includes("B")) {
    return "bg-purple-500/20 text-purple-200 border-purple-500/40";
  }
  return "bg-navy-800 text-slate-200 border-navy-600";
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
      <section className="scoreboard-glow rounded-3xl border border-navy-700 p-6 shadow-2xl">
        <div className="animate-pulse space-y-4">
          <div className="h-5 w-52 rounded-full bg-navy-700" />
          <div className="h-14 w-64 rounded-xl bg-navy-700" />
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-8 w-8 rounded-full bg-navy-700" />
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
    live: { label: "LIVE NOW", cls: "bg-pitch-500/15 text-pitch-400 ring-pitch-500/35" },
    paused: { label: "PAUSED", cls: "bg-amber-500/15 text-amber-300 ring-amber-500/35" },
    innings_break: {
      label: "INNINGS BREAK",
      cls: "bg-sky-500/15 text-sky-300 ring-sky-500/35",
    },
    completed: {
      label: "MATCH COMPLETE",
      cls: "bg-emerald-500/20 text-emerald-300 ring-emerald-400/40",
    },
  }[match.status] || { label: match.status?.toUpperCase(), cls: "bg-navy-700 text-slate-300 ring-navy-600" };

  return (
    <section
      aria-live="polite"
      className="scoreboard-glow relative overflow-hidden rounded-3xl border border-navy-700/90 p-5 shadow-2xl sm:p-7"
    >
      {/* Top badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide ring-1 ${statusPill.cls}`}
          >
            <Radio className="h-3 w-3" />
            {statusPill.label}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
            DEMO SIMULATION · ID: {match.id}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
          <span>
            Cycle <strong className="text-slate-200">#{match.cycle}</strong>
          </span>
          <span className="text-navy-600">•</span>
          <span>
            Seq <strong className="font-mono text-white">{lastSeq}</strong>
          </span>
          <span className="text-navy-600">•</span>
          <span>
            WS:{" "}
            <strong
              className={
                wsStatus === "live"
                  ? "text-pitch-400"
                  : wsStatus === "offline"
                  ? "text-red-300"
                  : "text-amber-300"
              }
            >
              {wsStatus.toUpperCase()}
            </strong>
          </span>
          {reconnectCount > 0 && (
            <>
              <span className="text-navy-600">•</span>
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
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {match.venue}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-navy-800 px-2 py-0.5 text-xs font-bold text-pitch-400 ring-1 ring-navy-600">
              {match.team_a_short}
            </span>
            <span className="text-sm font-semibold text-white">{match.team_a}</span>
            <span className="text-xs font-semibold text-slate-500">vs</span>
            <span className="rounded-lg bg-navy-800 px-2 py-0.5 text-xs font-bold text-sky-400 ring-1 ring-navy-600">
              {match.team_b_short}
            </span>
            <span className="text-sm font-semibold text-white">{match.team_b}</span>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
            <span className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
              {score?.runs ?? 0}/{score?.wickets ?? 0}
            </span>
            <span className="text-xl font-bold text-pitch-400 sm:text-2xl">
              ({score?.overs_display ?? "0.0"} / {match.max_overs}.0 ov)
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
            <span>
              Innings <strong className="text-white">{match.current_innings}</strong>:{" "}
              <strong className="text-white">{score?.batting_team}</strong>
            </span>
            <span>
              CRR:{" "}
              <strong className="font-mono text-pitch-400 tabular-nums">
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
                        Need{" "}
                        <strong className="text-white tabular-nums">{reqRuns}</strong> in{" "}
                        <strong className="text-white tabular-nums">{ballsLeft}</strong> balls ·
                        RRR:{" "}
                        <strong className="font-mono text-amber-300 tabular-nums">
                          {rrr.toFixed(2)}
                        </strong>
                      </span>
                    )}
                  </>
                );
              })()}
            {match.current_innings === 2 && inn1 && (
              <span className="text-slate-400">
                ({inn1.batting_short}: {inn1.runs}/{inn1.wickets} in {inn1.overs_display})
              </span>
            )}
          </div>

          {match.result_text && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-pitch-500/20 px-3.5 py-2 text-sm font-bold text-pitch-300 ring-1 ring-pitch-500/40">
              <Sparkles className="h-4 w-4" />
              {match.result_text}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSimulateDrop}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-navy-600 bg-navy-800/90 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-pitch-500/50 hover:text-white focus:outline-none focus:ring-2 focus:ring-pitch-500"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Test Replay (since={lastSeq})
        </button>
      </div>

      {/* Recent Ball Sequence Strip */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-navy-700/70 pt-4">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Recent Balls
        </span>
        {recentStrip.length === 0 ? (
          <span className="text-xs text-slate-500">Waiting for first delivery...</span>
        ) : (
          recentStrip.map((b) => (
            <span
              key={b.seq}
              title={`seq #${b.seq} · Over ${b.over_display} · ${b.bowler} to ${b.batter}`}
              className={`inline-flex h-8 min-w-[2rem] items-center justify-center rounded-full border px-2 text-xs font-bold tabular-nums shadow-sm ${ballPillStyle(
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
