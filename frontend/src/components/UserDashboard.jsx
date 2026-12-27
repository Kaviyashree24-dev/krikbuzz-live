import {
  Activity,
  ArrowRight,
  Bell,
  Calendar,
  LogIn,
  Radio,
  Target,
  Trophy,
  User,
} from "lucide-react";

export default function UserDashboard({
  user,
  match,
  matches,
  notifications,
  myPredictionsCount = 0,
  myLeaderboardEntry,
  onNavigate,
  onOpenAuth,
}) {
  const liveCount = (matches || []).filter((m) => m.status === "live").length || (match?.status === "live" ? 1 : 0);
  const score = match?.score;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="broadcast-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] text-xl font-extrabold text-[#101827]">
            {user ? user.name?.charAt(0)?.toUpperCase() : <User className="h-7 w-7" />}
          </div>
          <div>
            <h1 className="text-xl font-bold text-white sm:text-2xl">
              {user ? `Welcome back, ${user.name}` : "Welcome to Your Dashboard"}
            </h1>
            <p className="mt-0.5 text-xs text-[#B8C2D1] sm:text-sm">
              {user
                ? `Signed in as ${user.email} · Role: ${user.role.toUpperCase()}`
                : "Sign in to track your predictions, points, and live alerts."}
            </p>
          </div>
        </div>

        {!user ? (
          <button
            type="button"
            onClick={() => onOpenAuth("login")}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#F59E0B] px-5 py-2.5 text-xs font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24]"
          >
            <LogIn className="h-4 w-4" />
            Login / Sign Up
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#334561] bg-[#172033] px-4 py-2 text-xs font-semibold text-white transition hover:border-[#F59E0B]/60 hover:text-[#F59E0B]"
          >
            View Profile
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </section>

      {/* KPI Tiles (100% Real Data) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate("matches")}
          className="broadcast-card rounded-2xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#B8C2D1]">Live Matches</span>
            <Radio className="h-4 w-4 text-live-400" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-white tabular-nums">{liveCount}</p>
          <p className="mt-1 text-[11px] text-[#B8C2D1]">Active demo stream</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("predictions")}
          className="broadcast-card rounded-2xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#B8C2D1]">My Predictions</span>
            <Target className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-white tabular-nums">
            {user ? myPredictionsCount : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#B8C2D1]">
            {user ? "Submitted in DB" : "Sign in to track"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("rankings")}
          className="broadcast-card rounded-2xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#B8C2D1]">My Points</span>
            <Trophy className="h-4 w-4 text-pitch-400" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-white tabular-nums">
            {user ? myLeaderboardEntry?.points ?? 0 : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#B8C2D1]">
            {myLeaderboardEntry ? `Rank #${myLeaderboardEntry.rank}` : "From live leaderboard"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("live")}
          className="broadcast-card rounded-2xl p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#B8C2D1]">Match Alerts</span>
            <Bell className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-white tabular-nums">
            {notifications.length}
          </p>
          <p className="mt-1 text-[11px] text-[#B8C2D1]">Wickets & sixes</p>
        </button>
      </div>

      {/* Active Match & Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="broadcast-card rounded-2xl p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Active Match</h2>
            <button
              type="button"
              onClick={() => onNavigate("live")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
            >
              Open Match Centre <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {match ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#334561] bg-[#172033] p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-live-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    {match.status === "live" ? "Live" : match.status}
                  </span>
                  <span className="text-[11px] font-semibold text-[#F59E0B]">
                    DEMO · Cycle #{match.cycle}
                  </span>
                </div>
                <p className="mt-2 text-lg font-bold text-white">
                  {match.team_a} vs {match.team_b}
                </p>
                <p className="text-xs text-[#B8C2D1]">{match.venue}</p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-2xl font-extrabold text-white">
                  {score?.runs ?? 0}/{score?.wickets ?? 0}
                </p>
                <p className="text-xs text-[#F59E0B]">
                  {score?.overs_display ?? "0.0"} / {match.max_overs}.0 ov · CRR{" "}
                  {(score?.run_rate ?? 0).toFixed(2)}
                </p>
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-[#B8C2D1]">Loading active match...</p>
          )}
        </section>

        <section className="broadcast-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-bold text-white">Quick Actions</h2>
          <div className="space-y-2">
            {[
              { id: "live", label: "Watch Live Ball-by-Ball", Icon: Activity },
              { id: "matches", label: "Browse All Matches", Icon: Calendar },
              { id: "predictions", label: "Submit Over Prediction", Icon: Target },
              { id: "rankings", label: "View Rankings & Board", Icon: Trophy },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="flex w-full items-center justify-between rounded-lg border border-[#334561] bg-[#172033] px-3.5 py-2.5 text-xs font-medium text-white transition hover:border-[#F59E0B]/60 hover:text-[#FCD34D]"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-[#F59E0B]" />
                  {label}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#8ea0ba]" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
