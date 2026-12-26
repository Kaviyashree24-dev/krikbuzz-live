import { Award, Flame, Layers, ShieldAlert } from "lucide-react";
import { useState } from "react";

export default function ScorecardView({ summary, loading, error }) {
  const [selectedInnings, setSelectedInnings] = useState(1);

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-200"
      >
        {error}
      </div>
    );
  }

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl bg-navy-900 border border-navy-700" />
        ))}
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="rounded-2xl border border-dashed border-navy-600 bg-navy-900/50 py-14 text-center text-sm text-slate-400">
        Waiting for scorecard data from PostgreSQL...
      </div>
    );
  }

  const isInn1 = selectedInnings === 1;
  const sb = isInn1 ? summary.innings_1 : summary.innings_2;
  const batting = isInn1 ? summary.batting_card_1 : summary.batting_card_2;
  const bowling = isInn1 ? summary.bowling_card_1 : summary.bowling_card_2;
  const fow = (isInn1 ? summary.fall_of_wickets_1 : summary.fall_of_wickets_2) || [];
  const overs = (summary.over_summaries || []).filter((o) => o.innings === selectedInnings);
  const extras = sb?.extras_breakdown || { wides: 0, noballs: 0, byes: 0, legbyes: 0 };

  return (
    <div className="space-y-6">
      {/* Top Performers */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-navy-700 bg-navy-900 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-pitch-400">
            <Award className="h-4 w-4" />
            Top Scorer (Current Cycle)
          </div>
          {summary.top_scorer ? (
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-base font-bold text-white">{summary.top_scorer.name}</p>
              <p className="text-lg font-extrabold text-pitch-400 tabular-nums">
                {summary.top_scorer.runs}{" "}
                <span className="text-xs font-medium text-slate-400">
                  ({summary.top_scorer.balls}b · SR {summary.top_scorer.strike_rate})
                </span>
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No runs recorded yet.</p>
          )}
        </div>

        <div className="rounded-2xl border border-navy-700 bg-navy-900 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-300">
            <Flame className="h-4 w-4" />
            Leading Wicket-Taker
          </div>
          {summary.top_wicket_taker && summary.top_wicket_taker.wickets > 0 ? (
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-base font-bold text-white">{summary.top_wicket_taker.name}</p>
              <p className="text-lg font-extrabold text-amber-300 tabular-nums">
                {summary.top_wicket_taker.wickets}/{summary.top_wicket_taker.runs_conceded}{" "}
                <span className="text-xs font-medium text-slate-400">
                  ({summary.top_wicket_taker.overs_display} ov)
                </span>
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No wickets taken yet.</p>
          )}
        </div>
      </div>

      {/* Innings Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-navy-700 bg-navy-900 p-1">
          {[1, 2].map((inn) => {
            const card = inn === 1 ? summary.innings_1 : summary.innings_2;
            const active = selectedInnings === inn;
            return (
              <button
                key={inn}
                type="button"
                onClick={() => setSelectedInnings(inn)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-pitch-500 ${
                  active
                    ? "bg-pitch-500/20 text-pitch-400 ring-1 ring-pitch-500/40"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {card.batting_short}{" "}
                <span className="ml-1 tabular-nums">
                  {card.runs}/{card.wickets} ({card.overs_display})
                </span>
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-medium text-amber-300/90">
          Demo simulation · Live PostgreSQL calculations
        </span>
      </div>

      {/* Batting Scorecard */}
      <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">
            Batting Scorecard — {sb.batting_team}
          </h2>
          <span className="text-xs font-semibold text-pitch-400 tabular-nums">
            {sb.runs}/{sb.wickets} ({sb.overs_display} ov · RR {sb.run_rate.toFixed(2)})
          </span>
        </div>

        {batting.length === 0 ? (
          <p className="rounded-xl border border-dashed border-navy-600 py-8 text-center text-xs text-slate-400">
            Innings {selectedInnings} has not started yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead>
                <tr className="border-b border-navy-700 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Batter</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">B</th>
                  <th className="py-2 px-2 text-right font-medium">4s</th>
                  <th className="py-2 px-2 text-right font-medium">6s</th>
                  <th className="py-2 pl-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800">
                {batting.map((b) => (
                  <tr key={b.name} className="text-slate-200">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-white">
                        {b.name}
                        {!b.is_out && (
                          <span className="ml-1.5 text-[10px] font-medium text-pitch-400">
                            not out
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {b.is_out ? b.dismissal : "batting"}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold tabular-nums text-white">
                      {b.runs}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-300">
                      {b.balls}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-300">
                      {b.fours}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-300">
                      {b.sixes}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-pitch-400">
                      {b.strike_rate.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Extras Breakdown */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-navy-800 pt-3 text-xs">
          <span className="font-semibold text-slate-300">Extras:</span>
          <span className="rounded-lg bg-navy-800 px-2.5 py-1 font-bold text-white tabular-nums">
            {sb.extras_total}
          </span>
          <span className="rounded-lg bg-navy-950 px-2.5 py-1 text-slate-300 tabular-nums">
            WD: {extras.wides}
          </span>
          <span className="rounded-lg bg-navy-950 px-2.5 py-1 text-slate-300 tabular-nums">
            NB: {extras.noballs}
          </span>
          <span className="rounded-lg bg-navy-950 px-2.5 py-1 text-slate-300 tabular-nums">
            B: {extras.byes}
          </span>
          <span className="rounded-lg bg-navy-950 px-2.5 py-1 text-slate-300 tabular-nums">
            LB: {extras.legbyes}
          </span>
        </div>
      </section>

      {/* Bowling Scorecard */}
      <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
        <h2 className="mb-3 text-base font-semibold text-white">
          Bowling Scorecard — {sb.bowling_team}
        </h2>
        {bowling.length === 0 ? (
          <p className="rounded-xl border border-dashed border-navy-600 py-8 text-center text-xs text-slate-400">
            No deliveries bowled in innings {selectedInnings} yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead>
                <tr className="border-b border-navy-700 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Bowler</th>
                  <th className="py-2 px-2 text-right font-medium">O</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">W</th>
                  <th className="py-2 px-2 text-right font-medium">WD</th>
                  <th className="py-2 px-2 text-right font-medium">NB</th>
                  <th className="py-2 pl-2 text-right font-medium">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800">
                {bowling.map((bw) => (
                  <tr key={bw.name} className="text-slate-200">
                    <td className="py-2.5 pr-3 font-semibold text-white">{bw.name}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-300">
                      {bw.overs_display}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-300">
                      {bw.runs_conceded}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold tabular-nums text-amber-300">
                      {bw.wickets}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-400">
                      {bw.wides}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-400">
                      {bw.noballs}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-pitch-400">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2.5 text-[10px] text-slate-500">
          Byes and leg-byes are excluded from bowler runs conceded; run-outs are not credited as bowler wickets.
        </p>
      </section>

      {/* Fall of Wickets */}
      <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-red-400" />
          <h2 className="text-base font-semibold text-white">Fall of Wickets</h2>
        </div>
        {fow.length === 0 ? (
          <p className="text-xs text-slate-400">No wickets have fallen in this innings yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {fow.map((w) => (
              <div
                key={w.wicket_number}
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs"
              >
                <span className="font-bold text-red-300 tabular-nums">
                  {w.score}-{w.wicket_number}
                </span>{" "}
                <span className="font-mono text-[11px] text-slate-400">({w.overs_display})</span>
                <p className="mt-0.5 font-medium text-white">{w.batter}</p>
                <p className="text-[10px] text-slate-400">{w.dismissal}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Over-by-Over Summaries */}
      <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
        <div className="mb-3 flex items-center gap-2">
          <Layers className="h-4 w-4 text-pitch-400" />
          <h2 className="text-base font-semibold text-white">Over-by-Over Summary</h2>
        </div>
        {overs.length === 0 ? (
          <p className="text-xs text-slate-400">No overs bowled in this innings yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {overs.map((ov) => (
              <div
                key={`${ov.innings}-${ov.over}`}
                className="rounded-xl border border-navy-700 bg-navy-950/70 p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Over {ov.over}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      ov.is_complete
                        ? "bg-pitch-500/15 text-pitch-400"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {ov.is_complete ? "Complete" : "In Progress"}
                  </span>
                </div>
                <p className="mt-1 text-lg font-extrabold text-white tabular-nums">
                  {ov.runs} runs{" "}
                  <span className="text-xs font-medium text-slate-400">
                    · {ov.wickets} wkt{ov.wickets !== 1 ? "s" : ""}
                  </span>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ov.events.map((ev, idx) => (
                    <span
                      key={idx}
                      className={`inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md px-1.5 text-[10px] font-bold ${
                        ev === "W"
                          ? "bg-red-500/25 text-red-200"
                          : ev === "6"
                          ? "bg-pitch-500/25 text-pitch-300"
                          : ev === "4"
                          ? "bg-sky-500/25 text-sky-300"
                          : "bg-navy-800 text-slate-300"
                      }`}
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
