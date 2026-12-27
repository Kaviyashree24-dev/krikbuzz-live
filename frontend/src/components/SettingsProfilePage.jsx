import { CheckCircle2, Info, LogIn, LogOut, MessageSquare, Newspaper, Shield, Trophy, User } from "lucide-react";
import { useState } from "react";

export default function SettingsProfilePage({
  mode = "settings",
  user,
  isAdmin,
  prefs,
  onSavePrefs,
  onOpenAuth,
  onRequestLogout,
  onNavigate,
}) {
  const [alertsEnabled, setAlertsEnabled] = useState(prefs.alertsEnabled);
  const [compactTimeline, setCompactTimeline] = useState(prefs.compactTimeline);
  const [defaultTab, setDefaultTab] = useState(prefs.defaultTab);
  const [savedBanner, setSavedBanner] = useState(false);

  function handleSave(e) {
    e.preventDefault();
    onSavePrefs({ alertsEnabled, compactTimeline, defaultTab });
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">
          {mode === "profile" ? "User Profile" : "Settings & Preferences"}
        </h1>
        <p className="mt-0.5 text-xs text-[#B8C2D1]">
          Manage your account session, live notification alerts, and quick navigation.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Profile Card */}
        <section className="broadcast-card rounded-2xl p-6 lg:col-span-2">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F59E0B] text-2xl font-extrabold text-[#101827]">
              {user ? user.name?.charAt(0)?.toUpperCase() : <User className="h-8 w-8" />}
            </div>
            <h2 className="mt-3 text-lg font-bold text-white">
              {user ? user.name : "Guest Viewer"}
            </h2>
            <p className="text-xs text-[#B8C2D1]">
              {user ? user.email : "Sign in to save predictions and join fan chat"}
            </p>
            {user && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FCD34D]">
                <Shield className="h-3 w-3" />
                {user.role}
              </span>
            )}
          </div>

          <div className="mt-5 border-t border-[#334561] pt-4">
            {user ? (
              <button
                type="button"
                onClick={onRequestLogout}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-live-500 py-2.5 text-xs font-bold text-white transition hover:bg-live-600"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAuth("login")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F59E0B] py-2.5 text-xs font-bold text-[#101827] transition hover:bg-[#FBBF24]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth("signup")}
                  className="rounded-lg border border-[#334561] bg-[#172033] py-2.5 text-xs font-semibold text-white transition hover:border-[#F59E0B]/60"
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>

          {/* Handy links (great for mobile "More" tab) */}
          <div className="mt-5 space-y-1.5 border-t border-[#334561] pt-4">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#B8C2D1]">
              Quick Access
            </p>
            {[
              { id: "rankings", label: "Rankings & Leaderboard", Icon: Trophy },
              { id: "ai", label: "News & AI Studio", Icon: Newspaper },
              { id: "chat", label: "Live Fan Chat", Icon: MessageSquare },
              { id: "about", label: "About Krikbuzz Live", Icon: Info },
              ...(isAdmin ? [{ id: "admin", label: "Admin Console", Icon: Shield }] : []),
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="flex w-full items-center gap-2.5 rounded-lg bg-[#172033] px-3 py-2 text-xs font-medium text-[#e2e8f0] transition hover:text-[#F59E0B]"
              >
                <Icon className="h-3.5 w-3.5 text-[#F59E0B]" />
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Preferences Form */}
        <section className="broadcast-card rounded-2xl p-6 lg:col-span-3">
          <h2 className="text-base font-bold text-white">Display & Alerts</h2>
          <p className="mt-0.5 text-xs text-[#B8C2D1]">
            Preferences are stored locally in your browser without altering match data.
          </p>

          {savedBanner && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-pitch-500/40 bg-pitch-500/15 px-3 py-2 text-xs font-semibold text-pitch-400">
              <CheckCircle2 className="h-4 w-4" />
              Settings saved successfully.
            </div>
          )}

          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-[#334561] bg-[#172033] p-4">
              <div>
                <p className="text-sm font-semibold text-white">Live Match Alerts</p>
                <p className="text-xs text-[#B8C2D1]">
                  Show unread badge counts for live wickets and sixes.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={alertsEnabled}
                onClick={() => setAlertsEnabled((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  alertsEnabled ? "bg-[#F59E0B]" : "bg-[#334561]"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                    alertsEnabled ? "left-5" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-[#334561] bg-[#172033] p-4">
              <div>
                <p className="text-sm font-semibold text-white">Compact Ball-by-Ball View</p>
                <p className="text-xs text-[#B8C2D1]">
                  Show tighter spacing in the Live Scores ball timeline.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={compactTimeline}
                onClick={() => setCompactTimeline((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  compactTimeline ? "bg-[#F59E0B]" : "bg-[#334561]"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                    compactTimeline ? "left-5" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="rounded-xl border border-[#334561] bg-[#172033] p-4">
              <label htmlFor="default-tab" className="block text-sm font-semibold text-white">
                Default Landing Page
              </label>
              <select
                id="default-tab"
                value={defaultTab}
                onChange={(e) => setDefaultTab(e.target.value)}
                className="mt-2 w-full rounded-lg border border-[#334561] bg-[#243247] px-3 py-2 text-xs text-white focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
              >
                <option value="home">Home</option>
                <option value="dashboard">Dashboard</option>
                <option value="live">Live Scores</option>
                <option value="matches">Matches</option>
                <option value="scorecard">Statistics</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#F59E0B] py-2.5 text-sm font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24]"
            >
              Save Changes
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
