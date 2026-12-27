import { ArrowRight, Calendar, MapPin, Radio } from "lucide-react";
import { useState } from "react";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "live", label: "Live" },
  { id: "completed", label: "Completed" },
];

export default function MatchesPage({ matches, liveMatch, onOpenLive }) {
  const [filter, setFilter] = useState("all");

  // Merge latest WS state over the REST matches list so scores stay live
  const merged = (matches?.length ? matches : liveMatch ? [liveMatch] : []).map((m) =>
    liveMatch && m.id === liveMatch.id ? liveMatch : m
  );

  const filtered = merged.filter((m) => {
    if (filter === "live") return m.status === "live" || m.status === "innings_break" || m.status === "paused";
    if (filter === "completed") return m.status === "completed";
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Matches</h1>
          <p className="mt-0.5 text-xs text-[#B8C2D1]">
            Live match directory backed by PostgreSQL (`GET /api/matches`).
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#334561] bg-[#101827] p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === f.id
                  ? "bg-[#F59E0B] text-[#101827]"
                  : "text-[#B8C2D1] hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="broadcast-card rounded-2xl py-12 text-center">
          <Calendar className="mx-auto mb-2 h-6 w-6 text-[#F59E0B]" />
          <p className="text-sm font-medium text-white">No matches in this filter right now</p>
          <p className="mt-1 text-xs text-[#B8C2D1]">
            Switch back to &ldquo;All&rdquo; to view the continuously looping demo match.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((m) => {
            const isLive = m.status === "live";
            const statusClass = isLive
              ? "bg-live-500 text-white"
              : m.status === "completed"
              ? "bg-pitch-600 text-white"
              : "bg-[#D97706] text-white";

            return (
              <article key={m.id} className="broadcast-card flex flex-col justify-between rounded-2xl p-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusClass}`}
                      >
                        <Radio className="h-3 w-3" />
                        {m.status}
                      </span>
                      <span className="rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#FCD34D]">
                        SIMULATED DEMO
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#B8C2D1]">
                      ID: {m.id} · Cycle #{m.cycle}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-bold text-white">
                        {m.team_a} <span className="text-[#F59E0B]">vs</span> {m.team_b}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[#B8C2D1]">
                        <MapPin className="h-3.5 w-3.5 text-[#F59E0B]" />
                        {m.venue} · {m.max_overs}-over format
                      </p>
                    </div>
                    {m.score && (
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-2xl font-extrabold text-white">
                          {m.score.runs}/{m.score.wickets}
                        </p>
                        <p className="text-xs text-[#F59E0B]">
                          {m.score.overs_display} / {m.max_overs}.0 ov
                        </p>
                      </div>
                    )}
                  </div>

                  {m.result_text && (
                    <p className="mt-3 rounded-lg border border-pitch-500/30 bg-pitch-500/10 px-3 py-1.5 text-xs font-semibold text-pitch-400">
                      {m.result_text}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#334561] pt-3">
                  <span className="text-[11px] text-[#B8C2D1] tabular-nums">
                    CRR {(m.score?.run_rate ?? 0).toFixed(2)} · seq #{m.last_seq ?? 0}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenLive}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#FBBF24]"
                  >
                    Open Match Centre
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
