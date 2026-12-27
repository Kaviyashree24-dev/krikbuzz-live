import { Activity, LogIn, RefreshCw, User, Wifi, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AboutPage from "./components/AboutPage";
import AdminPanel from "./components/AdminPanel";
import AskMatch from "./components/AskMatch";
import AuthModal from "./components/AuthModal";
import CommentaryPanel from "./components/CommentaryPanel";
import FanChat from "./components/FanChat";
import HomeDashboard from "./components/HomeDashboard";
import InningsSummary from "./components/InningsSummary";
import Leaderboard from "./components/Leaderboard";
import LogoutModal from "./components/LogoutModal";
import MatchesPage from "./components/MatchesPage";
import PredictionCard from "./components/PredictionCard";
import RankingsPage from "./components/RankingsPage";
import Scoreboard from "./components/Scoreboard";
import ScorecardView from "./components/ScorecardView";
import SettingsProfilePage from "./components/SettingsProfilePage";
import Sidebar from "./components/Sidebar";
import TopBar from "./components/TopBar";
import UserDashboard from "./components/UserDashboard";
import { apiRequest } from "./lib/api";
import { useMatchSocket } from "./lib/useMatchSocket";

const MATCH_ID = "demo";
const TOKEN_KEY = "krikbuzz_jwt";
const PREFS_KEY = "krikbuzz_prefs";

const DEFAULT_PREFS = {
  alertsEnabled: true,
  compactTimeline: false,
  defaultTab: "home",
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

function eventBadgeClass(label) {
  if (label === "W") return "bg-live-500/20 text-red-200 border-live-500/40";
  if (label === "6") return "bg-pitch-500/20 text-pitch-400 border-pitch-500/40";
  if (label === "4") return "bg-[#F59E0B]/20 text-[#FCD34D] border-[#F59E0B]/40";
  if (label.includes("WD") || label.includes("NB")) {
    return "bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/30";
  }
  return "bg-[#172033] text-[#B8C2D1] border-[#334561]";
}

export default function App() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const [activeTab, setActiveTab] = useState(() => loadPrefs().defaultTab || "home");
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [user, setUser] = useState(null);
  const [authModal, setAuthModal] = useState({ open: false, mode: "login" });
  const [logoutMode, setLogoutMode] = useState(null); // null | "confirm" | "success"

  const [matches, setMatches] = useState([]);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [myPredictionsCount, setMyPredictionsCount] = useState(0);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const lastAlertSeqRef = useRef(0);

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
      setMyPredictionsCount(0);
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

  // Fetch matches list for Matches and Dashboard pages
  useEffect(() => {
    let active = true;
    apiRequest("/api/matches")
      .then((data) => {
        if (active && Array.isArray(data?.matches)) {
          setMatches(data.matches);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [match?.cycle, match?.status]);

  // Fetch real prediction count for authenticated user's dashboard
  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest(`/api/matches/${MATCH_ID}/predictions/me`, { token })
      .then((data) => {
        if (active) setMyPredictionsCount((data?.predictions || []).length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, scoredTick, match?.cycle]);

  // Bounce non-admins away from Admin tab on logout
  useEffect(() => {
    if (activeTab === "admin" && !isAdmin) {
      setActiveTab("home");
    }
  }, [activeTab, isAdmin]);

  // Live wicket & six notifications
  useEffect(() => {
    if (!balls.length) return;
    const latest = balls[balls.length - 1];
    if (latest.seq <= lastAlertSeqRef.current) return;
    lastAlertSeqRef.current = latest.seq;
    if (latest.event_label === "W" || latest.event_label === "6") {
      setNotifications((prev) =>
        [
          {
            id: `ball-${latest.seq}`,
            title:
              latest.event_label === "W"
                ? `WICKET! ${latest.batter} out (${latest.wicket_type || "out"})`
                : `SIX! ${latest.batter} clears the rope`,
            subtitle: `Inn ${latest.innings} · Over ${latest.over_display} · ${latest.bowler}`,
          },
          ...prev,
        ].slice(0, 15)
      );
      if (prefs.alertsEnabled) {
        setUnreadCount((c) => c + 1);
      }
    }
  }, [balls, prefs.alertsEnabled]);

  // Fetch PostgreSQL-backed summary scorecard efficiently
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
    if (activeTab === "scorecard" || activeTab === "home" || activeTab === "rankings") {
      refreshSummary();
    }
  }, [activeTab, lastSeq, refreshSummary]);

  function openAuth(mode = "login") {
    setAuthModal({ open: true, mode });
  }

  function handleAuthenticated(newToken, newUser) {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  }

  function confirmLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setUser(null);
    setMyPredictionsCount(0);
    setLogoutMode("success");
    if (activeTab === "admin" || activeTab === "profile") {
      setActiveTab("home");
    }
  }

  function handleSavePrefs(next) {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {}
    if (!next.alertsEnabled) setUnreadCount(0);
  }

  const myLeaderboardEntry = useMemo(() => {
    if (!user || !Array.isArray(leaderboard)) return null;
    return leaderboard.find((e) => e.user_id === user.id) || null;
  }, [leaderboard, user]);

  const recentBalls = [...balls].reverse().slice(0, 20);
  const mobileStatusMeta = {
    live: { label: "LIVE", dot: "bg-pitch-500", text: "text-pitch-400", Icon: Wifi },
    connecting: { label: "SYNCING", dot: "bg-[#F59E0B]", text: "text-[#F59E0B]", Icon: Activity },
    reconnecting: {
      label: "RETRYING",
      dot: "bg-[#F59E0B] animate-pulse",
      text: "text-[#F59E0B]",
      Icon: RefreshCw,
    },
    offline: { label: "OFFLINE", dot: "bg-live-500", text: "text-live-400", Icon: WifiOff },
  }[status] || { label: "OFFLINE", dot: "bg-live-500", text: "text-live-400", Icon: WifiOff };
  const MobileStatusIcon = mobileStatusMeta.Icon;

  return (
    <div className="min-h-screen bg-[#172033] text-white">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isAdmin={isAdmin}
        wsStatus={status}
        lastSeq={lastSeq}
        user={user}
        onOpenAuth={openAuth}
        onRequestLogout={() => setLogoutMode("confirm")}
      />

      {/* Mobile Top Bar (#101827) */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#2b3a52] bg-[#101827]/95 px-4 py-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setActiveTab("home")}
          className="flex items-center gap-2.5 focus:outline-none"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#101827]">
            <Activity className="h-4 w-4 stroke-[2.5]" />
          </div>
          <span className="text-sm font-extrabold tracking-tight text-white">
            Krikbuzz <span className="text-[#F59E0B]">Live</span>
          </span>
        </button>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border border-[#334561] bg-[#243247] px-2.5 py-1 text-[10px] font-bold ${mobileStatusMeta.text}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${mobileStatusMeta.dot}`} />
            <MobileStatusIcon className="h-3 w-3" />
            {mobileStatusMeta.label}
          </span>

          {user ? (
            <button
              type="button"
              onClick={() => setActiveTab("profile")}
              className="inline-flex items-center gap-1 rounded-lg border border-[#334561] bg-[#243247] px-2 py-1 text-[11px] font-medium text-white"
            >
              <User className="h-3 w-3 text-[#F59E0B]" />
              <span className="max-w-[72px] truncate">{user.name}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuth("login")}
              className="inline-flex items-center gap-1 rounded-lg bg-[#F59E0B] px-3 py-1.5 text-[11px] font-bold text-[#101827]"
            >
              <LogIn className="h-3 w-3" />
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area (#172033) */}
      <main className="min-w-0 pb-24 lg:pl-60 lg:pb-10">
        <TopBar
          balls={balls}
          summary={summary}
          notifications={notifications}
          unreadCount={unreadCount}
          alertsEnabled={prefs.alertsEnabled}
          onClearNotifications={() => setUnreadCount(0)}
          user={user}
          onOpenAuth={openAuth}
          onNavigate={setActiveTab}
        />

        <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FCD34D] sm:text-sm"
            >
              {error}
            </div>
          )}

          {/* Home */}
          {activeTab === "home" && (
            <HomeDashboard
              match={match}
              summary={summary}
              balls={balls}
              lastSeq={lastSeq}
              wsStatus={status}
              liveSummaries={liveSummaries}
              onNavigate={setActiveTab}
            />
          )}

          {/* Compact score ticker on secondary pages */}
          {!["home", "live", "matches", "about", "settings", "profile"].includes(activeTab) &&
            match && (
              <div className="broadcast-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                  <span className="rounded bg-[#F59E0B]/15 px-2 py-0.5 text-[10px] font-bold text-[#FCD34D] ring-1 ring-[#F59E0B]/35">
                    DEMO
                  </span>
                  <span className="font-bold text-white">{match.score?.batting_short}</span>
                  <span className="font-extrabold text-[#F59E0B] tabular-nums">
                    {match.score?.runs ?? 0}/{match.score?.wickets ?? 0}
                  </span>
                  <span className="text-[#B8C2D1] tabular-nums">
                    ({match.score?.overs_display ?? "0.0"}/{match.max_overs}.0 ov · CRR{" "}
                    {(match.score?.run_rate ?? 0).toFixed(2)})
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#B8C2D1] tabular-nums">
                  seq #{lastSeq}
                </span>
              </div>
            )}

          {/* User Dashboard */}
          {activeTab === "dashboard" && (
            <UserDashboard
              user={user}
              match={match}
              matches={matches}
              notifications={notifications}
              myPredictionsCount={myPredictionsCount}
              myLeaderboardEntry={myLeaderboardEntry}
              onNavigate={setActiveTab}
              onOpenAuth={openAuth}
            />
          )}

          {/* Live Scores */}
          {activeTab === "live" && (
            <>
              <Scoreboard
                match={match}
                summary={summary}
                balls={balls}
                lastSeq={lastSeq}
                reconnectCount={reconnectCount}
                wsStatus={status}
                onSimulateDrop={simulateDropAndReconnect}
              />

              <InningsSummary match={match} liveSummaries={liveSummaries} />

              <div className="grid gap-6 xl:grid-cols-3">
                <div className="min-w-0 space-y-6 xl:col-span-2">
                  <section className="broadcast-card rounded-2xl p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-white">
                        Ball-by-Ball Timeline
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("scorecard")}
                        className="text-xs font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
                      >
                        View Statistics →
                      </button>
                    </div>

                    {recentBalls.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#334561] py-10 text-center text-sm text-[#B8C2D1]">
                        Waiting for the next live delivery from WebSocket...
                      </div>
                    ) : (
                      <ul className="divide-y divide-[#334561]/60">
                        {recentBalls.map((ball) => (
                          <li
                            key={ball.seq}
                            className={`space-y-1 ${prefs.compactTimeline ? "py-2" : "py-3"}`}
                          >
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
                                  <p className="text-xs text-[#B8C2D1]">
                                    Over {ball.over_display} · Inn {ball.innings}
                                    {ball.wicket_type ? ` · ${ball.wicket_type}` : ""}
                                    {ball.extra_type !== "none" ? ` · ${ball.extra_type}` : ""}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 rounded bg-[#172033] px-2 py-0.5 font-mono text-[11px] text-[#B8C2D1] tabular-nums">
                                #{ball.seq}
                              </span>
                            </div>
                            {ball.commentary && !prefs.compactTimeline && (
                              <p className="pl-14 text-xs leading-relaxed text-[#FCD34D]">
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
                    onRequireAuth={() => openAuth("login")}
                    onCountChange={setMyPredictionsCount}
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
                    onRequireAuth={() => openAuth("login")}
                  />
                </div>
              </div>
            </>
          )}

          {/* Matches */}
          {activeTab === "matches" && (
            <MatchesPage
              matches={matches}
              liveMatch={match}
              onOpenLive={() => setActiveTab("live")}
            />
          )}

          {/* Rankings */}
          {activeTab === "rankings" && (
            <RankingsPage
              matchId={MATCH_ID}
              summary={summary}
              liveLeaderboard={leaderboard}
              currentUserId={user?.id}
            />
          )}

          {/* Statistics & Scorecard */}
          {activeTab === "scorecard" && (
            <ScorecardView summary={summary} loading={summaryLoading} error={summaryError} />
          )}

          {/* News & AI Studio */}
          {activeTab === "ai" && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white">Match Updates & AI Studio</h1>
                <p className="mt-0.5 text-xs text-[#B8C2D1]">
                  Real-time innings highlights, AI ball-by-ball commentary, and DB-grounded Q&A.
                </p>
              </div>
              <InningsSummary match={match} liveSummaries={liveSummaries} />
              <div className="grid gap-6 lg:grid-cols-2">
                <AskMatch matchId={MATCH_ID} />
                <CommentaryPanel balls={balls} />
              </div>
            </div>
          )}

          {/* Predictions & Leaderboard */}
          {activeTab === "predictions" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-white">Over Predictions</h1>
                <p className="mt-0.5 text-xs text-[#B8C2D1]">
                  Predict the next over&apos;s run bucket before it locks to earn leaderboard points.
                </p>
              </div>
              <div className="grid gap-6 lg:grid-cols-2">
                <PredictionCard
                  matchId={MATCH_ID}
                  match={match}
                  token={token}
                  user={user}
                  scoredTick={scoredTick}
                  lastScoredOver={lastScoredOver}
                  onRequireAuth={() => openAuth("login")}
                  onCountChange={setMyPredictionsCount}
                />
                <Leaderboard
                  matchId={MATCH_ID}
                  liveLeaderboard={leaderboard}
                  currentUserId={user?.id}
                />
              </div>
            </div>
          )}

          {/* Fan Community Chat */}
          {activeTab === "chat" && (
            <div className="mx-auto max-w-3xl space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-white">Fan Chat</h1>
                <p className="mt-0.5 text-xs text-[#B8C2D1]">
                  Real-time community discussion with AI moderation and spam protection (5 msgs / 10s).
                </p>
              </div>
              <FanChat
                matchId={MATCH_ID}
                token={token}
                user={user}
                liveChatMessage={liveChatMessage}
                onRequireAuth={() => openAuth("login")}
              />
            </div>
          )}

          {/* About */}
          {activeTab === "about" && <AboutPage />}

          {/* Settings & User Profile */}
          {(activeTab === "settings" || activeTab === "profile") && (
            <SettingsProfilePage
              mode={activeTab}
              user={user}
              isAdmin={isAdmin}
              prefs={prefs}
              onSavePrefs={handleSavePrefs}
              onOpenAuth={openAuth}
              onRequestLogout={() => setLogoutMode("confirm")}
              onNavigate={setActiveTab}
            />
          )}

          {/* Admin Console (hidden from non-admins) */}
          {activeTab === "admin" && isAdmin && (
            <div className="mx-auto max-w-3xl">
              <AdminPanel
                matchId={MATCH_ID}
                match={match}
                token={token}
                user={user}
                lastSeq={lastSeq}
                onActionDone={refreshSummary}
              />
            </div>
          )}

          <footer className="border-t border-[#2b3a52] pt-5 text-center text-[11px] text-[#8ea0ba]">
            Krikbuzz Live · India AI Open Round 2 · Match{" "}
            <code className="text-[#F59E0B]">demo</code> is a continuously looping 5-over simulation
            backed by PostgreSQL & FastAPI WebSockets.
          </footer>
        </div>
      </main>

      <AuthModal
        isOpen={authModal.open}
        initialMode={authModal.mode}
        onClose={() => setAuthModal((a) => ({ ...a, open: false }))}
        onAuthenticated={handleAuthenticated}
      />

      <LogoutModal
        mode={logoutMode}
        onCancel={() => setLogoutMode(null)}
        onConfirm={confirmLogout}
        onDismissSuccess={() => setLogoutMode(null)}
      />
    </div>
  );
}
