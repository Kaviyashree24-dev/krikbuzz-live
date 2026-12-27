import {
  ArrowRight,
  BarChart3,
  Cpu,
  Radio,
  Star,
  Trophy,
  Zap,
} from "lucide-react";

function parseSummaryList(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function computeMomentumPct(match) {
  const score = match?.score;
  if (!score) return { team: match?.team_a || "Team A", pct: 50, note: "Waiting for first ball" };
  const maxBalls = (match.max_overs || 5) * 6;

  if (match.status === "completed" && match.result_text) {
    const bWon = match.result_text.startsWith(match.team_b);
    const tied = match.result_text.toLowerCase().includes("tied");
    if (tied) return { team: "Match Tied", pct: 50, note: "Scores level after both innings" };
    return {
      team: bWon ? match.team_b : match.team_a,
      pct: 100,
      note: match.result_text,
    };
  }

  if (match.current_innings === 2 && match.first_innings_target != null) {
    const runsNeeded = Math.max(0, match.first_innings_target - score.runs);
    const ballsLeft = Math.max(0, maxBalls - score.legal_balls);
    const wktsLeft = Math.max(0, 10 - score.wickets);
    if (runsNeeded <= 0) return { team: match.team_b, pct: 99, note: "Target reached" };
    if (ballsLeft <= 0 || wktsLeft <= 0) {
      return { team: match.team_a, pct: 99, note: "Target defended" };
    }
    const rrr = runsNeeded / (ballsLeft / 6);
    const crr = score.run_rate || 7.5;
    const raw = 50 + (crr - rrr) * 4.5 + (wktsLeft - 5) * 4;
    const pct = Math.min(92, Math.max(8, Math.round(raw)));
    if (pct >= 50) {
      return {
        team: match.team_b,
        pct,
        note: `Formula from live RRR ${rrr.toFixed(2)} & ${wktsLeft} wkts left`,
      };
    }
    return {
      team: match.team_a,
      pct: 100 - pct,
      note: `Defending ${match.first_innings_target} (${runsNeeded} needed)`,
    };
  }

  const crr = score.run_rate || 0;
  const raw = 50 + (crr - 9.0) * 4 - score.wickets * 5;
  const pct = Math.min(88, Math.max(12, Math.round(raw)));
  return {
    team: match.team_a,
    pct,
    note: `Innings 1 formula vs 9.0 RPO par (${score.wickets} wkt${score.wickets !== 1 ? "s" : ""} lost)`,
  };
}

export default function HomeDashboard({
  match,
  summary,
  balls,
  lastSeq,
  wsStatus,
  liveSummaries,
  onNavigate,
}) {
  const score = match?.score;
  const inn1 = summary?.innings_1 || match?.innings_scores?.[0];
  const inn2 = summary?.innings_2 || match?.innings_scores?.[1];
  const highlightsRaw =
    liveSummaries?.[2]?.highlights ||
    parseSummaryList(match?.innings_2_summary) ||
    liveSummaries?.[1]?.highlights ||
    parseSummaryList(match?.innings_1_summary);

  const keyMoments = [...(balls || [])]
    .reverse()
    .filter((b) => b.event_label === "W" || b.event_label === "6" || b.event_label === "4")
    .slice(0, 3);

  const topBatters = [...(summary?.batting_card_1 || []), ...(summary?.batting_card_2 || [])]
    .sort((a, b) => b.runs - a.runs || b.strike_rate - a.strike_rate)
    .slice(0, 3);

  const recentOvers = [...(summary?.over_summaries || [])].slice(-4).reverse();
  const momentum = computeMomentumPct(match);

  const reqRuns =
    match?.current_innings === 2 && match?.first_innings_target != null
      ? Math.max(0, match.first_innings_target - (score?.runs ?? 0))
      : null;
  const ballsLeft =
    match?.current_innings === 2
      ? Math.max(0, (match.max_overs || 5) * 6 - (score?.legal_balls ?? 0))
      : null;

  return (
    <div className="space-y-4">
      {/* Row 1: Executive Navy & Gold Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#334561] bg-[#101827] shadow-card">
        <img
          src="/images/hero-stadium.jpg"
          alt="Cricket batter playing a lofted shot under stadium floodlights"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="absolute inset-0 h-full w-full object-cover object-right opacity-45 sm:opacity-65"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#101827] via-[#101827]/90 to-[#101827]/35"
        />

        <div className="relative z-10 flex flex-col justify-center px-6 py-6 sm:px-8 sm:py-7 lg:max-w-[65%]">
          <div className="mb-2.5 inline-flex w-fit items-center gap-2 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-0.5 text-[11px] font-semibold text-[#FCD34D]">
            <Radio className="h-3 w-3 text-[#F59E0B]" />
            SIMULATED DEMO MATCH · 5-OVER LOOP
          </div>

          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
            Krikbuzz <span className="text-[#F59E0B]">Live</span>
          </h1>
          <p className="mt-1 text-base font-medium text-white/95 sm:text-lg">
            Your Ultimate Cricket Companion
          </p>
          <p className="mt-1 text-xs text-[#B8C2D1] sm:text-sm">
            Live Scores • Grounded AI Analysis • Real-Time Predictions
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate("live")}
              className="inline-flex items-center gap-2 rounded-lg bg-[#F59E0B] px-5 py-2.5 text-sm font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/60"
            >
              Explore Live Matches
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("ai")}
              className="inline-flex items-center gap-2 rounded-lg border border-[#334561] bg-[#243247]/90 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#F59E0B]/60 hover:text-[#FCD34D]"
            >
              Ask the Match
            </button>
          </div>
        </div>
      </section>

      {/* Row 2: Live Match + Match Highlights + Live Match Pulse */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        {/* Live Match Card */}
        <article className="broadcast-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-4 md:col-span-2 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${
                  match?.status === "paused"
                    ? "bg-[#D97706]"
                    : match?.status === "completed"
                    ? "bg-pitch-600"
                    : "bg-live-500"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
                {match?.status === "paused"
                  ? "Paused"
                  : match?.status === "completed"
                  ? "Final"
                  : "Live"}
              </span>
              <span className="truncate text-xs font-semibold text-[#B8C2D1]">
                Demo T5 · Cycle #{match?.cycle ?? 1}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("live")}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
            >
              View All <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 py-1">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#F59E0B]/60 bg-[#101827] text-xs font-extrabold text-white sm:h-14 sm:w-14 sm:text-sm">
                {match?.team_a_short || "MUM"}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#B8C2D1]">
                  {match?.team_a_short || "MUM"}
                </p>
                <p className="text-2xl font-extrabold text-white tabular-nums sm:text-3xl">
                  {inn1 ? `${inn1.runs}/${inn1.wickets}` : "0/0"}
                </p>
                <p className="text-[11px] text-[#B8C2D1] tabular-nums">
                  ({inn1?.overs_display ?? "0.0"} ov)
                </p>
              </div>
            </div>

            <span className="shrink-0 rounded-md bg-[#172033] px-2 py-1 text-xs font-extrabold text-[#F59E0B]">
              VS
            </span>

            <div className="flex min-w-0 flex-1 items-center justify-end gap-3 text-right">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#B8C2D1]">
                  {match?.team_b_short || "BLR"}
                </p>
                <p className="text-2xl font-extrabold text-white tabular-nums sm:text-3xl">
                  {inn2 ? `${inn2.runs}/${inn2.wickets}` : "—"}
                </p>
                <p className="text-[11px] text-[#B8C2D1] tabular-nums">
                  ({inn2?.overs_display ?? "0.0"} ov)
                </p>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#3b4f6e] bg-[#101827] text-xs font-extrabold text-white sm:h-14 sm:w-14 sm:text-sm">
                {match?.team_b_short || "BLR"}
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-[#334561] pt-3 text-center text-xs font-semibold text-[#FCD34D]">
            {match?.result_text
              ? match.result_text
              : match?.current_innings === 2 && reqRuns != null
              ? `${match.team_b} need ${reqRuns} runs in ${ballsLeft} balls`
              : `${score?.batting_team || match?.team_a || "Mumbai Mavericks"} batting · CRR ${(
                  score?.run_rate ?? 0
                ).toFixed(2)}`}
          </div>
        </article>

        {/* Match Highlights Card */}
        <article className="broadcast-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-4 xl:col-span-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
              <h2 className="text-sm font-bold text-white">Match Highlights</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("ai")}
              className="text-xs font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
            >
              News & AI →
            </button>
          </div>

          {highlightsRaw && highlightsRaw.length > 0 ? (
            <ul className="space-y-2 text-xs text-white">
              {highlightsRaw.slice(0, 3).map((line, i) => (
                <li
                  key={i}
                  className="flex min-w-0 items-start gap-2 rounded-lg border border-[#334561] bg-[#172033] px-3 py-2"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/20 text-[10px] font-bold text-[#F59E0B]">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 line-clamp-2 leading-snug text-[#e2e8f0]">{line}</span>
                </li>
              ))}
            </ul>
          ) : keyMoments.length > 0 ? (
            <ul className="space-y-2 text-xs text-white">
              {keyMoments.map((b) => (
                <li
                  key={b.seq}
                  className="flex min-w-0 items-center gap-2.5 rounded-lg border border-[#334561] bg-[#172033] px-3 py-2"
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold ${
                      b.event_label === "W"
                        ? "bg-live-500 text-white"
                        : b.event_label === "6"
                        ? "bg-pitch-500 text-[#101827]"
                        : "bg-[#F59E0B] text-[#101827]"
                    }`}
                  >
                    {b.event_label}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[#e2e8f0]">
                    {b.commentary || `${b.bowler} to ${b.batter} (${b.over_display})`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-dashed border-[#334561] py-8 text-center text-xs text-[#B8C2D1]">
              Live boundaries, wickets & AI innings highlights appear here automatically.
            </div>
          )}
        </article>

        {/* Live Match Pulse Card */}
        <article className="broadcast-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-4 xl:col-span-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-sm font-bold text-white">Live Match Pulse</h2>
          </div>

          <div className="mt-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#B8C2D1]">
              Current Run Rate
            </p>
            <p className="mt-0.5 text-4xl font-extrabold text-white tabular-nums">
              {(score?.run_rate ?? 0).toFixed(2)}
            </p>
            <div className="mt-3 space-y-1.5 border-t border-[#334561] pt-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#B8C2D1]">WebSocket</span>
                <span
                  className={`font-bold ${
                    wsStatus === "live"
                      ? "text-pitch-400"
                      : wsStatus === "offline"
                      ? "text-live-400"
                      : "text-[#F59E0B]"
                  }`}
                >
                  {wsStatus.toUpperCase()}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#B8C2D1]">Sequence</span>
                <span className="font-mono font-semibold text-white tabular-nums">#{lastSeq}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#B8C2D1]">Progress</span>
                <span className="text-[#B8C2D1] tabular-nums">
                  Inn {match?.current_innings ?? 1} · {score?.overs_display ?? "0.0"}/
                  {match?.max_overs ?? 5}.0
                </span>
              </div>
            </div>
          </div>
        </article>
      </div>

      {/* Row 3: Top Players + Over Summary + AI Predictions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        {/* Top Players */}
        <article className="broadcast-card min-w-0 overflow-hidden rounded-2xl p-4 xl:col-span-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#F59E0B]" />
              <h2 className="text-sm font-bold text-white">Top Players</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("rankings")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
            >
              Rankings <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {topBatters.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#334561] py-7 text-center text-xs text-[#B8C2D1]">
              Waiting for batting stats from PostgreSQL...
            </p>
          ) : (
            <ul className="space-y-2">
              {topBatters.map((p, idx) => (
                <li
                  key={`${p.name}-${idx}`}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[#334561] bg-[#172033] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-xs font-bold text-[#FCD34D]">
                      {p.name
                        .split(" ")
                        .map((w) => w[0])
                        .join("")
                        .slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">{p.name}</p>
                      <p className="text-[10px] text-[#B8C2D1] tabular-nums">
                        {p.fours}x4 · {p.sixes}x6 · SR {p.strike_rate.toFixed(1)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-white tabular-nums">
                    {p.runs}{" "}
                    <span className="text-[10px] font-medium text-[#B8C2D1]">({p.balls}b)</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Over Summary */}
        <article className="broadcast-card min-w-0 overflow-hidden rounded-2xl p-4 xl:col-span-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#F59E0B]" />
              <h2 className="text-sm font-bold text-white">Over Summary</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("scorecard")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
            >
              Statistics <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {recentOvers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#334561] py-7 text-center text-xs text-[#B8C2D1]">
              No overs recorded in this cycle yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#334561] text-[11px] text-[#B8C2D1]">
                    <th className="py-1.5 pr-2 font-medium">Over</th>
                    <th className="py-1.5 px-2 text-center font-medium">Inn</th>
                    <th className="py-1.5 px-2 text-center font-medium">Wkts</th>
                    <th className="py-1.5 pl-2 text-right font-medium">Runs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334561]/60">
                  {recentOvers.map((ov) => (
                    <tr key={`${ov.innings}-${ov.over}`} className="text-[#e2e8f0]">
                      <td className="py-2 pr-2 font-semibold text-white tabular-nums">
                        Over {ov.over}{" "}
                        <span className="ml-1 text-[10px] font-normal text-pitch-400">
                          {ov.is_complete ? "✓" : "•"}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums text-[#B8C2D1]">
                        {ov.innings}
                      </td>
                      <td className="py-2 px-2 text-center font-semibold tabular-nums text-live-400">
                        {ov.wickets}
                      </td>
                      <td className="py-2 pl-2 text-right font-extrabold tabular-nums text-[#F59E0B]">
                        {ov.runs}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        {/* AI Predictions Card */}
        <article className="broadcast-card relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-4 md:col-span-2 xl:col-span-4">
          <img
            src="/images/trophy-glow.jpg"
            alt="Golden cricket championship trophy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="pointer-events-none absolute -bottom-2 -right-3 h-36 w-36 object-contain opacity-85 mix-blend-lighten sm:h-40 sm:w-40"
          />

          <div className="relative z-10 max-w-[66%]">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#F59E0B]" />
              <h2 className="text-sm font-bold text-white">AI Predictions</h2>
            </div>

            <p className="mt-3 text-base font-medium leading-snug text-[#e2e8f0]">
              <span className="font-bold text-[#F59E0B]">{momentum.team}</span>{" "}
              {match?.status === "completed" ? (
                "holds the result!"
              ) : (
                <>
                  at{" "}
                  <span className="text-2xl font-extrabold text-white tabular-nums">
                    {momentum.pct}%
                  </span>{" "}
                  momentum
                </>
              )}
            </p>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#101827] ring-1 ring-[#334561]">
              <div
                className="h-full rounded-full bg-[#F59E0B] transition-all duration-500"
                style={{ width: `${momentum.pct}%` }}
              />
            </div>

            <p className="mt-2 text-[10px] leading-snug text-[#B8C2D1]">{momentum.note}</p>
          </div>

          <div className="relative z-10 mt-4">
            <button
              type="button"
              onClick={() => onNavigate("predictions")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B] bg-[#172033] px-4 py-2 text-xs font-semibold text-[#F59E0B] transition hover:bg-[#F59E0B] hover:text-[#101827]"
            >
              Predict Next Over
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
