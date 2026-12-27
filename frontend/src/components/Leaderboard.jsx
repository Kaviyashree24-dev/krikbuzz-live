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

  useEffect(() => {
    if (Array.isArray(liveLeaderboard)) {
      setEntries(liveLeaderboard);
      setLoading(false);
    }
  }, [liveLeaderboard]);

  return (
    <section className="broadcast-card rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-[#F59E0B]" />
          <h2 className="text-base font-semibold text-white">Live Leaderboard</h2>
        </div>
        <span className="text-[11px] text-[#B8C2D1]">Updates each over</span>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-live-500/40 bg-live-500/10 px-3 py-2 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-2 py-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-9 animate-pulse rounded-lg bg-[#172033]" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#334561] py-6 text-center text-xs text-[#B8C2D1]">
          No scored predictions yet. Pick the next over to get on the board!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#334561] text-[#B8C2D1]">
                <th className="py-2 pr-2 font-medium">#</th>
                <th className="py-2 pr-2 font-medium">Fan</th>
                <th className="py-2 pr-2 text-right font-medium">Exact</th>
                <th className="py-2 text-right font-medium">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#334561]/60">
              {entries.map((entry) => {
                const isMe = currentUserId && entry.user_id === currentUserId;
                return (
                  <tr
                    key={entry.user_id}
                    className={isMe ? "bg-[#F59E0B]/15 text-white" : "text-[#e2e8f0] hover:bg-[#172033]/50"}
                  >
                    <td className="py-2.5 pr-2 font-bold tabular-nums text-[#F59E0B]">
                      {entry.rank}
                    </td>
                    <td className="py-2.5 pr-2 font-medium">
                      {entry.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-[#F59E0B]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#FCD34D]">
                          You
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-right tabular-nums text-[#B8C2D1]">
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
