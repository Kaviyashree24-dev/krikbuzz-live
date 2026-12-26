import { Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

export default function Leaderboard({ matchId, liveLeaderboard, currentUserId }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await apiRequest(`/api/matches/${matchId}/leaderboard`);
        if (active) {
          setEntries(data.leaderboard || []);
          setError("");
        }
      } catch (err) {
        if (active) setError(err.message || "Unable to load leaderboard.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [matchId]);

  // Apply live WebSocket leaderboard updates immediately
  useEffect(() => {
    if (Array.isArray(liveLeaderboard)) {
      setEntries(liveLeaderboard);
      setLoading(false);
    }
  }, [liveLeaderboard]);

  return (
    <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-400" />
          <h2 className="text-base font-semibold text-white">Live Leaderboard</h2>
        </div>
        <span className="text-[11px] text-slate-400">Updates each over</span>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-2 py-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-9 animate-pulse rounded-lg bg-navy-800" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-navy-600 py-6 text-center text-xs text-slate-400">
          No scored predictions yet. Pick the next over to get on the board!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-navy-700 text-slate-400">
                <th className="py-2 pr-2 font-medium">#</th>
                <th className="py-2 pr-2 font-medium">Fan</th>
                <th className="py-2 pr-2 text-right font-medium">Exact</th>
                <th className="py-2 text-right font-medium">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800">
              {entries.map((entry) => {
                const isMe = currentUserId && entry.user_id === currentUserId;
                return (
                  <tr
                    key={entry.user_id}
                    className={isMe ? "bg-pitch-500/10 text-white" : "text-slate-200"}
                  >
                    <td className="py-2.5 pr-2 font-bold tabular-nums text-amber-300">
                      {entry.rank}
                    </td>
                    <td className="py-2.5 pr-2 font-medium">
                      {entry.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-pitch-500/20 px-1.5 py-0.5 text-[10px] text-pitch-400">
                          You
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-right tabular-nums text-slate-300">
                      {entry.exact_hits}
                    </td>
                    <td className="py-2.5 text-right font-bold tabular-nums text-pitch-400">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
