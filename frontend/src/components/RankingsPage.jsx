import { Award, Flame, Trophy } from "lucide-react";
import { useState } from "react";
import Leaderboard from "./Leaderboard";

export default function RankingsPage({ matchId, summary, liveLeaderboard, currentUserId }) {
  const [tab, setTab] = useState("fans");

  const batters = [...(summary?.batting_card_1 || []), ...(summary?.batting_card_2 || [])].sort(
    (a, b) => b.runs - a.runs || b.strike_rate - a.strike_rate
  );
  const bowlers = [...(summary?.bowling_card_1 || []), ...(summary?.bowling_card_2 || [])].sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Rankings & Leaderboard</h1>
          <p className="mt-0.5 text-xs text-[#B8C2D1]">
            Live rankings strictly computed from the active PostgreSQL demo match cycle.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#334561] bg-[#101827] p-1">
          {[
            { id: "fans", label: "Fans", Icon: Trophy },
            { id: "batters", label: "Batters", Icon: Award },
            { id: "bowlers", label: "Bowlers", Icon: Flame },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? "bg-[#F59E0B] text-[#101827]"
                  : "text-[#B8C2D1] hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "fans" && (
        <Leaderboard
          matchId={matchId}
          liveLeaderboard={liveLeaderboard}
          currentUserId={currentUserId}
        />
      )}

      {tab === "batters" && (
        <section className="broadcast-card rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Top Batters — Current Demo Cycle</h2>
            <span className="text-[11px] font-medium text-[#F59E0B]">Live DB Stats</span>
          </div>
          {batters.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#B8C2D1]">
              No batting statistics recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#334561] text-[#B8C2D1]">
                    <th className="py-2 pr-2 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Player</th>
                    <th className="py-2 px-2 text-right font-medium">Runs</th>
                    <th className="py-2 px-2 text-right font-medium">Balls</th>
                    <th className="py-2 px-2 text-right font-medium">4s/6s</th>
                    <th className="py-2 pl-2 text-right font-medium">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334561]/60">
                  {batters.map((p, idx) => (
                    <tr key={`${p.name}-${idx}`} className="text-[#e2e8f0] hover:bg-[#172033]/50">
                      <td className="py-2.5 pr-2 font-bold tabular-nums text-[#F59E0B]">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-white">{p.name}</td>
                      <td className="py-2.5 px-2 text-right font-extrabold tabular-nums text-white">
                        {p.runs}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                        {p.balls}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                        {p.fours}/{p.sixes}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-[#F59E0B]">
                        {p.strike_rate.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "bowlers" && (
        <section className="broadcast-card rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Top Bowlers — Current Demo Cycle</h2>
            <span className="text-[11px] font-medium text-pitch-400">Live DB Stats</span>
          </div>
          {bowlers.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#B8C2D1]">
              No bowling statistics recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#334561] text-[#B8C2D1]">
                    <th className="py-2 pr-2 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Bowler</th>
                    <th className="py-2 px-2 text-right font-medium">Wkts</th>
                    <th className="py-2 px-2 text-right font-medium">Overs</th>
                    <th className="py-2 px-2 text-right font-medium">Runs</th>
                    <th className="py-2 pl-2 text-right font-medium">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334561]/60">
                  {bowlers.map((bw, idx) => (
                    <tr key={`${bw.name}-${idx}`} className="text-[#e2e8f0] hover:bg-[#172033]/50">
                      <td className="py-2.5 pr-2 font-bold tabular-nums text-[#F59E0B]">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-white">{bw.name}</td>
                      <td className="py-2.5 px-2 text-right font-extrabold tabular-nums text-live-400">
                        {bw.wickets}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                        {bw.overs_display}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#B8C2D1]">
                        {bw.runs_conceded}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-pitch-400">
                        {bw.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
