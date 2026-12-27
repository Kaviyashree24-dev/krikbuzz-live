import { ListChecks, Sparkles } from "lucide-react";

function parseSummary(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export default function InningsSummary({ match, liveSummaries }) {
  const inn1 = liveSummaries?.[1]?.highlights || parseSummary(match?.innings_1_summary);
  const inn2 = liveSummaries?.[2]?.highlights || parseSummary(match?.innings_2_summary);

  if (!inn1 && !inn2) {
    return null;
  }

  const cards = [
    inn1 && {
      innings: 1,
      team: liveSummaries?.[1]?.batting_team || match?.team_a || "Innings 1",
      highlights: inn1,
      source: liveSummaries?.[1]?.source || "grounded-ai",
    },
    inn2 && {
      innings: 2,
      team: liveSummaries?.[2]?.batting_team || match?.team_b || "Innings 2",
      highlights: inn2,
      source: liveSummaries?.[2]?.source || "grounded-ai",
    },
  ].filter(Boolean);

  return (
    <section className="space-y-3">
      {cards.map((card) => (
        <article
          key={card.innings}
          className="broadcast-card rounded-2xl border-[#F59E0B]/35 p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#F59E0B]" />
              <h3 className="text-sm font-semibold text-white">
                Innings {card.innings} AI Summary — {card.team}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/35 bg-[#F59E0B]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#FCD34D]">
              <ListChecks className="h-3 w-3" />3 Highlights · {card.source}
            </span>
          </div>
          <ul className="space-y-2 text-xs text-[#e2e8f0]">
            {card.highlights.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-lg border border-[#334561] bg-[#172033] px-3 py-2"
              >
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/20 text-[10px] font-bold text-[#F59E0B]">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}
