import { Activity, LogIn, User, Wifi, WifiOff, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import AdminPanel from "./components/AdminPanel";
import AskMatch from "./components/AskMatch";
import AuthModal from "./components/AuthModal";
import CommentaryPanel from "./components/CommentaryPanel";
import FanChat from "./components/FanChat";
import InningsSummary from "./components/InningsSummary";
import Leaderboard from "./components/Leaderboard";
import PredictionCard from "./components/PredictionCard";
import Scoreboard from "./components/Scoreboard";
import ScorecardView from "./components/ScorecardView";
import Sidebar from "./components/Sidebar";
import { apiRequest } from "./lib/api";
import { useMatchSocket } from "./lib/useMatchSocket";

const MATCH_ID = "demo";
const TOKEN_KEY = "krikbuzz_jwt";

function eventBadgeClass(label) {
  if (label === "W") return "bg-red-500/20 text-red-300 border-red-500/40";
  if (label === "6") return "bg-pitch-500/20 text-pitch-400 border-pitch-500/40";
  if (label === "4") return "bg-sky-500/20 text-sky-300 border-sky-500/40";
  if (label.includes("WD") || label.includes("NB")) {
    return "bg-amber-500/20 text-amber-300 border-amber-500/40";
  }
  return "bg-navy-700 text-slate-200 border-navy-600";
}

export default function App() {
  const [activeTab, setActiveTab] = useState("live");
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");

  const {
    status,
    match,
    balls,
    lastSeq,
    reconnectCount,
    error,
    leaderboard,
    lastScoredOver,
    scoredTick,
    liveChatMessage,
    liveSummaries,
    simulateDropAndReconnect,
  } = useMatchSocket(MATCH_ID);

  const isAdmin = user?.role === "admin";

  // Verify saved token on startup
  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }
    let active = true;
    apiRequest("/api/auth/me", { token })
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) {
          localStorage.removeItem(TOKEN_KEY);
          setToken("");
          setUser(null);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  // If an admin logs out while on the Admin tab, bounce safely back to Live Centre
  useEffect(() => {
    if (activeTab === "admin" && !isAdmin) {
      setActiveTab("live");
    }
  }, [activeTab, isAdmin]);

  // Fetch PostgreSQL-backed summary scorecard whenever seq/cycle/innings advances
  const refreshSummary = useCallback(async () => {
    try {
      const data = await apiRequest(`/api/matches/${MATCH_ID}/summary`);
      setSummary(data);
      setSummaryError("");
    } catch (err) {
      setSummaryError(err.message || "Unable to load match scorecard.");
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSummary();
  }, [refreshSummary, match?.cycle, match?.current_innings, match?.status, scoredTick]);

  useEffect(() => {
    if (activeTab === "scorecard") {
      refreshSummary();
    }
  }, [activeTab, lastSeq, refreshSummary]);

  function handleAuthenticated(newToken, newUser) {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setUser(null);
  }

  const recentBalls = [...balls].reverse().slice(0, 20);
  const mobileStatusMeta = {
    live: { label: "LIVE", dot: "bg-pitch-400", text: "text-pitch-400", Icon: Wifi },
    connecting: { label: "SYNCING", dot: "bg-amber-400", text: "text-amber-300", Icon: Activity },
    reconnecting: {
      label: "RETRYING",
      dot: "bg-amber-400 animate-pulse",
      text: "text-amber-300",
      Icon: RefreshCw,
    },
    offline: { label: "OFFLINE", dot: "bg-red-400", text: "text-red-300", Icon: WifiOff },
  }[status] || { label: "OFFLINE", dot: "bg-red-400", text: "text-red-300", Icon: WifiOff };
  const MobileStatusIcon = mobileStatusMeta.Icon;

  return (
    <div className="min-h-screen bg-navy-950 text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isAdmin={isAdmin}
        wsStatus={status}
        lastSeq={lastSeq}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-navy-800 bg-navy-900/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-pitch-400 to-pitch-600 text-navy-950">
            <Activity className="h-4 w-4 stroke-[2.5]" />
          </div>
          <span className="text-sm font-extrabold tracking-tight text-white">
            Krikbuzz <span className="text-pitch-400">Live</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border border-navy-700 bg-navy-800 px-2.5 py-1 text-[10px] font-bold ${mobileStatusMeta.text}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${mobileStatusMeta.dot}`} />
            <MobileStatusIcon className="h-3 w-3" />
            {mobileStatusMeta.label}
          </span>

          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              title={`Logged in as ${user.name} (${user.role}) — tap to sign out`}
              className="inline-flex items-center gap-1 rounded-lg border border-navy-700 bg-navy-800 px-2 py-1 text-[11px] font-medium text-slate-200"
            >
              <User className="h-3 w-3 text-pitch-400" />
              <span className="max-w-[72px] truncate">{user.name}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-pitch-500 px-2.5 py-1.5 text-[11px] font-bold text-navy-950"
            >
              <LogIn className="h-3 w-3" />
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="min-w-0 pb-24 lg:pl-64 lg:pb-10">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-7">
          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 sm:text-sm"
            >
              {error}
            </div>
          )}

          {/* Always show hero live scoreboard on Live Centre; compact banner elsewhere */}
          {activeTab === "live" && (
            <Scoreboard
              match={match}
              summary={summary}
              balls={balls}
              lastSeq={lastSeq}
              reconnectCount={reconnectCount}
              wsStatus={status}
              onSimulateDrop={simulateDropAndReconnect}
            />
          )}

          {activeTab !== "live" && match && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-navy-700 bg-navy-900/90 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/30">
                  DEMO
                </span>
                <span className="font-bold text-white">{match.score?.batting_short}</span>
                <span className="font-extrabold text-pitch-400 tabular-nums">
                  {match.score?.runs ?? 0}/{match.score?.wickets ?? 0}
                </span>
                <span className="text-slate-400 tabular-nums">
                  ({match.score?.overs_display ?? "0.0"}/{match.max_overs}.0 ov · CRR{" "}
                  {(match.score?.run_rate ?? 0).toFixed(2)})
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                seq #{lastSeq}
              </span>
            </div>
          )}

          {/* TAB: Live Match Centre */}
          {activeTab === "live" && (
            <>
              <InningsSummary match={match} liveSummaries={liveSummaries} />

              <div className="grid gap-6 xl:grid-cols-3">
                <div className="min-w-0 space-y-6 xl:col-span-2">
                  {/* Ball-by-Ball Timeline */}
                  <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-white">
                        Ball-by-Ball Timeline
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("scorecard")}
                        className="text-xs font-semibold text-pitch-400 hover:text-pitch-300 focus:outline-none focus:underline"
                      >
                        View Full Scorecard →
                      </button>
                    </div>

                    {recentBalls.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-navy-600 py-10 text-center text-sm text-slate-400">
                        Waiting for the next live delivery from WebSocket...
                      </div>
                    ) : (
                      <ul className="divide-y divide-navy-800">
                        {recentBalls.map((ball) => (
                          <li key={ball.seq} className="space-y-1.5 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  className={`inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${eventBadgeClass(
                                    ball.event_label
                                  )}`}
                                >
                                  {ball.event_label}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-white">
                                    {ball.bowler} to {ball.batter}
                                  </p>
                                  <p className="text-xs text-slate-400">
                                    Over {ball.over_display} · Inn {ball.innings}
                                    {ball.wicket_type ? ` · ${ball.wicket_type}` : ""}
                                    {ball.extra_type !== "none" ? ` · ${ball.extra_type}` : ""}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 rounded bg-navy-800 px-2 py-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                                #{ball.seq}
                              </span>
                            </div>
                            {ball.commentary && (
                              <p className="pl-14 text-xs leading-relaxed text-pitch-300/90">
                                {ball.commentary}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <AskMatch matchId={MATCH_ID} />
                </div>

                <div className="min-w-0 space-y-6">
                  <PredictionCard
                    matchId={MATCH_ID}
                    match={match}
                    token={token}
                    user={user}
                    scoredTick={scoredTick}
                    lastScoredOver={lastScoredOver}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                  <Leaderboard
                    matchId={MATCH_ID}
                    liveLeaderboard={leaderboard}
                    currentUserId={user?.id}
                  />
                  <FanChat
                    matchId={MATCH_ID}
                    token={token}
                    user={user}
                    liveChatMessage={liveChatMessage}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                </div>
              </div>
            </>
          )}

          {/* TAB: Detailed Scorecard */}
          {activeTab === "scorecard" && (
            <ScorecardView summary={summary} loading={summaryLoading} error={summaryError} />
          )}

          {/* TAB: Dedicated AI Studio */}
          {activeTab === "ai" && (
            <div className="space-y-6">
              <InningsSummary match={match} liveSummaries={liveSummaries} />
              <div className="grid gap-6 lg:grid-cols-2">
                <AskMatch matchId={MATCH_ID} />
                <CommentaryPanel balls={balls} />
              </div>
            </div>
          )}

          {/* TAB: Predictions & Leaderboard */}
          {activeTab === "predictions" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <PredictionCard
                matchId={MATCH_ID}
                match={match}
                token={token}
                user={user}
                scoredTick={scoredTick}
                lastScoredOver={lastScoredOver}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
              <Leaderboard
                matchId={MATCH_ID}
                liveLeaderboard={leaderboard}
                currentUserId={user?.id}
              />
            </div>
          )}

          {/* TAB: Fan Community Chat */}
          {activeTab === "chat" && (
            <div className="mx-auto max-w-3xl">
              <FanChat
                matchId={MATCH_ID}
                token={token}
                user={user}
                liveChatMessage={liveChatMessage}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            </div>
          )}

          {/* TAB: Admin Simulator Controls (hidden from regular fans) */}
          {activeTab === "admin" && isAdmin && (
            <div className="mx-auto max-w-3xl">
              <AdminPanel
                matchId={MATCH_ID}
                match={match}
                token={token}
                user={user}
                onActionDone={refreshSummary}
              />
            </div>
          )}

          <footer className="border-t border-navy-800/80 pt-5 text-center text-[11px] text-slate-500">
            Krikbuzz Live · India AI Open Round 2 · Match <code className="text-slate-400">demo</code>{" "}
            is a continuously looping 5-over simulation backed by PostgreSQL & FastAPI WebSockets.
          </footer>
        </div>
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
