import { Award, BarChart3, Flame, Layers, ShieldAlert } from "lucide-react";
import { useState } from "react";

export default function ScorecardView({ summary, loading, error }) {
  const [selectedInnings, setSelectedInnings] = useState(1);

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-live-500/40 bg-live-500/10 p-5 text-sm text-red-200"
      >
        {error}
      </div>
    );
  }

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="broadcast-card h-36 animate-pulse rounded-2xl" />
        ))}
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="broadcast-card rounded-2xl border-dashed py-14 text-center text-sm text-[#B8C2D1]">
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

  const maxOverRuns = Math.max(12, ...overs.map((o) => o.runs));
  const chartBatters = [...(summary.batting_card_1 || []), ...(summary.batting_card_2 || [])]
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 5);
  const maxBatterRuns = Math.max(10, ...chartBatters.map((b) => b.runs));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Statistics & Scorecard</h1>
        <p className="mt-0.5 text-xs text-[#B8C2D1]">
          Live match analytics, charts, and scorecards computed directly from PostgreSQL deliveries.
        </p>
      </div>

      {/* Top Performers */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="broadcast-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#F59E0B]">
            <Award className="h-4 w-4" />
            Top Scorer (Current Cycle)
          </div>
          {summary.top_scorer ? (
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-base font-bold text-white">{summary.top_scorer.name}</p>
              <p className="text-lg font-extrabold text-[#F59E0B] tabular-nums">
                {summary.top_scorer.runs}{" "}
                <span className="text-xs font-medium text-[#B8C2D1]">
                  ({summary.top_scorer.balls}b · SR {summary.top_scorer.strike_rate})
                </span>
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#B8C2D1]">No runs recorded yet.</p>
          )}
        </div>

        <div className="broadcast-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-pitch-400">
            <Flame className="h-4 w-4" />
            Leading Wicket-Taker
          </div>
          {summary.top_wicket_taker && summary.top_wicket_taker.wickets > 0 ? (
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-base font-bold text-white">{summary.top_wicket_taker.name}</p>
              <p className="text-lg font-extrabold text-pitch-400 tabular-nums">
                {summary.top_wicket_taker.wickets}/{summary.top_wicket_taker.runs_conceded}{" "}
                <span className="text-xs font-medium text-[#B8C2D1]">
                  ({summary.top_wicket_taker.overs_display} ov)
                </span>
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#B8C2D1]">No wickets taken yet.</p>
          )}
        </div>
      </div>

      {/* Live Visual Charts (100% Real Data) */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="broadcast-card rounded-2xl p-5">
          <div className="mb-4 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-sm font-bold text-white">Top 5 Batters — Runs Scored</h2>
          </div>
          {chartBatters.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#B8C2D1]">
              Waiting for deliveries to plot batting runs.
            </p>
          ) : (
            <div className="flex h-44 items-end justify-around gap-3 pt-4">
              {chartBatters.map((b, i) => {
                const heightPct = Math.max(8, Math.round((b.runs / maxBatterRuns) * 100));
                const barColor =
                  i === 0
                    ? "bg-[#F59E0B]"
                    : i === 1
                    ? "bg-pitch-500"
                    : "bg-[#3b5984]";
                return (
                  <div key={`${b.name}-${i}`} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <span className="text-xs font-bold text-white tabular-nums">{b.runs}</span>
                    <div className="flex h-32 w-full max-w-[44px] items-end rounded-t-md bg-[#172033]">
                      <div
                        className={`w-full rounded-t-md transition-all duration-500 ${barColor}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="w-full truncate text-center text-[10px] font-medium text-[#B8C2D1]">
                      {b.name.split(" ")[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="broadcast-card rounded-2xl p-5">
          <div className="mb-4 flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-sm font-bold text-white">
              Runs per Over — Innings {selectedInnings}
            </h2>
          </div>
          {overs.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#B8C2D1]">
              No overs bowled in innings {selectedInnings} yet.
            </p>
          ) : (
            <div className="flex h-44 items-end justify-around gap-3 pt-4">
              {overs.map((ov) => {
                const heightPct = Math.max(8, Math.round((ov.runs / maxOverRuns) * 100));
                return (
                  <div key={ov.over} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <span className="text-xs font-bold text-white tabular-nums">{ov.runs}</span>
                    <div className="flex h-32 w-full max-w-[48px] items-end rounded-t-md bg-[#172033]">
                      <div
                        className={`w-full rounded-t-md transition-all duration-500 ${
                          ov.wickets > 0 ? "bg-live-500" : "bg-[#F59E0B]"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-[#B8C2D1]">Ov {ov.over}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Innings Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#334561] bg-[#101827] p-1">
          {[1, 2].map((inn) => {
            const card = inn === 1 ? summary.innings_1 : summary.innings_2;
            const active = selectedInnings === inn;
            return (
              <button
                key={inn}
                type="button"
                onClick={() => setSelectedInnings(inn)}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#F59E0B] ${
                  active
                    ? "bg-[#F59E0B] text-[#101827]"
                    : "text-[#B8C2D1] hover:text-white"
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
        <span className="text-[11px] font-medium text-[#FCD34D]">
          Demo simulation · Live PostgreSQL calculations
        </span>
      </div>

      {/* Batting Scorecard */}
      <section className="broadcast-card rounded-2xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">
            Batting Scorecard — {sb.batting_team}
          </h2>
          <span className="text-xs font-semibold text-[#F59E0B] tabular-nums">
            {sb.runs}/{sb.wickets} ({sb.overs_display} ov · RR {sb.run_rate.toFixed(2)})
          </span>
        </div>

        {batting.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#334561] py-8 text-center text-xs text-[#B8C2D1]">
            Innings {selectedInnings} has not started yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#334561] text-[#B8C2D1]">
                  <th className="py-2 pr-3 font-medium">Batter</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">B</th>
                  <th className="py-2 px-2 text-right font-medium">4s</th>
                  <th className="py-2 px-2 text-right font-medium">6s</th>
                  <th className="py-2 pl-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334561]/60">
                {batting.map((b) => (
                  <tr key={b.name} className="text-[#e2e8f0] hover:bg-[#172033]/50">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-white">
                        {b.name}
                        {!b.is_out && (
                          <span className="ml-1.5 text-[10px] font-semibold text-pitch-400">
                            not out
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#B8C2D1]">
                        {b.is_out ? b.dismissal : "batting"}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold tabular-nums text-white">
                      {b.runs}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {b.balls}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {b.fours}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {b.sixes}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-[#F59E0B]">
                      {b.strike_rate.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#334561] pt-3 text-xs">
          <span className="font-semibold text-white">Extras:</span>
          <span className="rounded-md bg-[#F59E0B] px-2.5 py-1 font-bold text-[#101827] tabular-nums">
            {sb.extras_total}
          </span>
          <span className="rounded-md border border-[#334561] bg-[#172033] px-2.5 py-1 text-[#B8C2D1] tabular-nums">
            WD: {extras.wides}
          </span>
          <span className="rounded-md border border-[#334561] bg-[#172033] px-2.5 py-1 text-[#B8C2D1] tabular-nums">
            NB: {extras.noballs}
          </span>
          <span className="rounded-md border border-[#334561] bg-[#172033] px-2.5 py-1 text-[#B8C2D1] tabular-nums">
            B: {extras.byes}
          </span>
          <span className="rounded-md border border-[#334561] bg-[#172033] px-2.5 py-1 text-[#B8C2D1] tabular-nums">
            LB: {extras.legbyes}
          </span>
        </div>
      </section>

      {/* Bowling Scorecard */}
      <section className="broadcast-card rounded-2xl p-5">
        <h2 className="mb-3 text-base font-semibold text-white">
          Bowling Scorecard — {sb.bowling_team}
        </h2>
        {bowling.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#334561] py-8 text-center text-xs text-[#B8C2D1]">
            No deliveries bowled in innings {selectedInnings} yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#334561] text-[#B8C2D1]">
                  <th className="py-2 pr-3 font-medium">Bowler</th>
                  <th className="py-2 px-2 text-right font-medium">O</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">W</th>
                  <th className="py-2 px-2 text-right font-medium">WD</th>
                  <th className="py-2 px-2 text-right font-medium">NB</th>
                  <th className="py-2 pl-2 text-right font-medium">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334561]/60">
                {bowling.map((bw) => (
                  <tr key={bw.name} className="text-[#e2e8f0] hover:bg-[#172033]/50">
                    <td className="py-2.5 pr-3 font-semibold text-white">{bw.name}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {bw.overs_display}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {bw.runs_conceded}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold tabular-nums text-live-400">
                      {bw.wickets}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {bw.wides}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                      {bw.noballs}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-[#F59E0B]">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2.5 text-[10px] text-[#8ea0ba]">
          Byes and leg-byes are excluded from bowler runs conceded; run-outs are not credited as bowler wickets.
        </p>
      </section>

      {/* Fall of Wickets */}
      <section className="broadcast-card rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-live-400" />
          <h2 className="text-base font-semibold text-white">Fall of Wickets</h2>
        </div>
        {fow.length === 0 ? (
          <p className="text-xs text-[#B8C2D1]">No wickets have fallen in this innings yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {fow.map((w) => (
              <div
                key={w.wicket_number}
                className="rounded-lg border border-live-500/35 bg-live-500/10 px-3 py-2 text-xs"
              >
                <span className="font-bold text-live-400 tabular-nums">
                  {w.score}-{w.wicket_number}
                </span>{" "}
                <span className="font-mono text-[11px] text-[#B8C2D1]">({w.overs_display})</span>
                <p className="mt-0.5 font-medium text-white">{w.batter}</p>
                <p className="text-[10px] text-[#B8C2D1]">{w.dismissal}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Over-by-Over Cards */}
      <section className="broadcast-card rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#F59E0B]" />
          <h2 className="text-base font-semibold text-white">Over-by-Over Summary</h2>
        </div>
        {overs.length === 0 ? (
          <p className="text-xs text-[#B8C2D1]">No overs bowled in this innings yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {overs.map((ov) => (
              <div
                key={`${ov.innings}-${ov.over}`}
                className="rounded-xl border border-[#334561] bg-[#172033] p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Over {ov.over}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      ov.is_complete
                        ? "bg-pitch-500/15 text-pitch-400"
                        : "bg-[#F59E0B]/15 text-[#FCD34D]"
                    }`}
                  >
                    {ov.is_complete ? "Complete" : "In Progress"}
                  </span>
                </div>
                <p className="mt-1 text-lg font-extrabold text-white tabular-nums">
                  {ov.runs} runs{" "}
                  <span className="text-xs font-medium text-[#B8C2D1]">
                    · {ov.wickets} wkt{ov.wickets !== 1 ? "s" : ""}
                  </span>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ov.events.map((ev, idx) => (
                    <span
                      key={idx}
                      className={`inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded px-1.5 text-[10px] font-bold ${
                        ev === "W"
                          ? "bg-live-500/25 text-red-200"
                          : ev === "6"
                          ? "bg-pitch-500/25 text-pitch-400"
                          : ev === "4"
                          ? "bg-[#F59E0B]/25 text-[#FCD34D]"
                          : "bg-[#243247] text-[#B8C2D1]"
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
