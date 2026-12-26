import { Mic, Sparkles } from "lucide-react";

function badgeStyle(label) {
  if (label === "W") return "bg-red-500/20 text-red-300 border-red-500/40";
  if (label === "6") return "bg-pitch-500/20 text-pitch-400 border-pitch-500/40";
  if (label === "4") return "bg-sky-500/20 text-sky-300 border-sky-500/40";
  if (label.includes("WD") || label.includes("NB")) {
    return "bg-amber-500/20 text-amber-300 border-amber-500/40";
  }
  return "bg-navy-800 text-slate-200 border-navy-600";
}

export default function CommentaryPanel({ balls }) {
  const ordered = [...balls].reverse().slice(0, 30);

  return (
    <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mic className="h-5 w-5 text-pitch-400" />
          <h2 className="text-base font-semibold text-white">AI Ball Commentary</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-navy-600 bg-navy-800 px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
          <Sparkles className="h-3 w-3 text-pitch-400" />
          Non-blocking · Grounded in Ball Data
        </span>
      </div>

      {ordered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-navy-600 py-10 text-center text-xs text-slate-400">
          Commentary will appear automatically as soon as the next ball is bowled.
        </div>
      ) : (
        <ul className="max-h-[460px] divide-y divide-navy-800 overflow-y-auto pr-1">
          {ordered.map((b) => (
            <li key={b.seq} className="space-y-1.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex h-7 min-w-[2.25rem] items-center justify-center rounded-lg border px-1.5 text-[11px] font-bold tabular-nums ${badgeStyle(
                      b.event_label
                    )}`}
                  >
                    {b.event_label}
                  </span>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    Inn {b.innings} · {b.over_display}
                  </span>
                </div>
                <span className="rounded bg-navy-950 px-2 py-0.5 text-[10px] text-slate-400">
                  {b.commentary_source === "gemini"
                    ? "Gemini AI"
                    : b.commentary
                    ? "Grounded Fallback"
                    : "Generating..."}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-200">
                {b.commentary || `${b.bowler} to ${b.batter} — preparing grounded commentary...`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
