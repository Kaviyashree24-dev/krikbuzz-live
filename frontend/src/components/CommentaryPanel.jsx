import { Mic, Sparkles } from "lucide-react";

function badgeStyle(label) {
  if (label === "W") return "bg-live-500/20 text-red-200 border-live-500/40";
  if (label === "6") return "bg-pitch-500/20 text-pitch-400 border-pitch-500/40";
  if (label === "4") return "bg-[#F59E0B]/20 text-[#FCD34D] border-[#F59E0B]/40";
  if (label.includes("WD") || label.includes("NB")) {
    return "bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/30";
  }
  return "bg-[#172033] text-[#B8C2D1] border-[#334561]";
}

export default function CommentaryPanel({ balls }) {
  const ordered = [...balls].reverse().slice(0, 30);

  return (
    <section className="broadcast-card rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mic className="h-5 w-5 text-[#F59E0B]" />
          <h2 className="text-base font-semibold text-white">AI Ball Commentary & Updates</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[#334561] bg-[#172033] px-2.5 py-0.5 text-[10px] font-medium text-[#B8C2D1]">
          <Sparkles className="h-3 w-3 text-[#F59E0B]" />
          Grounded in Ball Data
        </span>
      </div>

      {ordered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#334561] py-10 text-center text-xs text-[#B8C2D1]">
          Commentary will appear automatically as soon as the next ball is bowled.
        </div>
      ) : (
        <ul className="max-h-[460px] divide-y divide-[#334561]/60 overflow-y-auto pr-1">
          {ordered.map((b) => (
            <li key={b.seq} className="space-y-1.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex h-7 min-w-[2.25rem] items-center justify-center rounded-md border px-1.5 text-[11px] font-bold tabular-nums ${badgeStyle(
                      b.event_label
                    )}`}
                  >
                    {b.event_label}
                  </span>
                  <span className="font-mono text-xs text-[#B8C2D1] tabular-nums">
                    Inn {b.innings} · {b.over_display}
                  </span>
                </div>
                <span className="rounded bg-[#172033] px-2 py-0.5 text-[10px] text-[#B8C2D1]">
                  {b.commentary_source === "gemini"
                    ? "Gemini AI"
                    : b.commentary
                    ? "Grounded Fallback"
                    : "Generating..."}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#e2e8f0]">
                {b.commentary || `${b.bowler} to ${b.batter} — preparing grounded commentary...`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
