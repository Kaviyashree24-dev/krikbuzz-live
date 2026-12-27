import {
  Activity,
  BarChart3,
  Calendar,
  Home,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  Newspaper,
  RefreshCw,
  Settings,
  Shield,
  Target,
  Trophy,
  User,
  Wifi,
  WifiOff,
} from "lucide-react";

const NAV_GROUPS = [
  {
    label: "Match Centre",
    items: [
      { id: "home", label: "Home", Icon: Home },
      { id: "dashboard", label: "Dashboard", Icon: LayoutDashboard },
      { id: "live", label: "Live Scores", Icon: Activity, liveDot: true },
      { id: "matches", label: "Matches", Icon: Calendar },
      { id: "rankings", label: "Rankings", Icon: Trophy },
      { id: "ai", label: "News & AI", Icon: Newspaper },
      { id: "scorecard", label: "Statistics", Icon: BarChart3 },
    ],
  },
  {
    label: "Community",
    items: [
      { id: "predictions", label: "Predictions", Icon: Target },
      { id: "chat", label: "Fan Chat", Icon: MessageSquare },
    ],
  },
  {
    label: "Platform",
    items: [
      { id: "about", label: "About", Icon: Info },
      { id: "settings", label: "Settings", Icon: Settings },
    ],
  },
];

const MOBILE_ITEMS = [
  { id: "home", shortLabel: "Home", Icon: Home },
  { id: "live", shortLabel: "Live", Icon: Activity },
  { id: "matches", shortLabel: "Matches", Icon: Calendar },
  { id: "scorecard", shortLabel: "Stats", Icon: BarChart3 },
  { id: "predictions", shortLabel: "Predict", Icon: Target },
  { id: "settings", shortLabel: "More", Icon: Settings },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  isAdmin,
  wsStatus,
  lastSeq,
  user,
  onOpenAuth,
  onRequestLogout,
}) {
  const statusConfig = {
    live: { label: "LIVE WS", dot: "bg-pitch-500", text: "text-pitch-400", Icon: Wifi },
    connecting: {
      label: "CONNECTING",
      dot: "bg-gold-500",
      text: "text-gold-400",
      Icon: Activity,
    },
    reconnecting: {
      label: "RETRYING",
      dot: "bg-gold-500",
      text: "text-gold-400",
      Icon: RefreshCw,
    },
    offline: { label: "OFFLINE", dot: "bg-live-500", text: "text-live-400", Icon: WifiOff },
  }[wsStatus] || { label: "OFFLINE", dot: "bg-live-500", text: "text-live-400", Icon: WifiOff };
  const StatusIcon = statusConfig.Icon;

  return (
    <>
      {/* Desktop Sidebar (#101827) */}
      <aside
        aria-label="Primary navigation"
        className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-[#2b3a52] bg-[#101827] lg:flex"
      >
        {/* Brand Header */}
        <div className="flex items-center gap-3 border-b border-[#243247] px-5 py-5">
          <button
            type="button"
            onClick={() => onSelectTab("home")}
            className="group flex items-center gap-3 text-left focus:outline-none"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] text-[#101827] shadow-gold transition group-hover:bg-[#FBBF24]">
              <Activity className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <p className="text-lg font-extrabold leading-none tracking-tight text-white">
                Krikbuzz
              </p>
              <p className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F59E0B]">
                Live
              </p>
            </div>
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8091ab]">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map(({ id, label, Icon, liveDot }) => {
                  const active = activeTab === id;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => onSelectTab(id)}
                        aria-current={active ? "page" : undefined}
                        className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/50 ${
                          active
                            ? "bg-[#243247] text-white"
                            : "text-[#B8C2D1] hover:bg-[#1a2538] hover:text-white"
                        }`}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#F59E0B]"
                          />
                        )}
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-[#F59E0B]" : "text-[#8ea0ba]"
                          }`}
                        />
                        <span className="flex-1 truncate text-left">{label}</span>
                        {liveDot && (
                          <span
                            className="h-2 w-2 rounded-full bg-live-500"
                            title="Live simulation stream"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          {isAdmin && (
            <div>
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F59E0B]">
                Administration
              </p>
              <button
                type="button"
                onClick={() => onSelectTab("admin")}
                aria-current={activeTab === "admin" ? "page" : undefined}
                className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/50 ${
                  activeTab === "admin"
                    ? "bg-[#243247] text-white"
                    : "text-[#B8C2D1] hover:bg-[#1a2538] hover:text-white"
                }`}
              >
                {activeTab === "admin" && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#F59E0B]"
                  />
                )}
                <Shield
                  className={`h-4 w-4 shrink-0 ${
                    activeTab === "admin" ? "text-[#F59E0B]" : "text-[#F59E0B]/80"
                  }`}
                />
                <span className="truncate">Admin Console</span>
              </button>
            </div>
          )}
        </nav>

        {/* Bottom Status + Account Footer */}
        <div className="space-y-2.5 border-t border-[#243247] px-3 py-4">
          <div className="flex items-center justify-between rounded-lg border border-[#334561] bg-[#172033] px-3 py-2 text-[10px]">
            <span className={`inline-flex items-center gap-1.5 font-bold ${statusConfig.text}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dot}`} />
              <StatusIcon className="h-3 w-3" />
              {statusConfig.label}
            </span>
            <span className="font-mono text-[#B8C2D1] tabular-nums">#{lastSeq}</span>
          </div>

          {user ? (
            <div className="rounded-xl border border-[#334561] bg-[#172033] p-2.5">
              <button
                type="button"
                onClick={() => onSelectTab("profile")}
                className="flex w-full items-center gap-2.5 text-left focus:outline-none"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] text-xs font-extrabold text-[#101827]">
                  {user.name?.charAt(0)?.toUpperCase() || <User className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#F59E0B]">
                    {user.role}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={onRequestLogout}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#334561] bg-[#243247] py-1.5 text-[11px] font-medium text-[#B8C2D1] transition hover:border-live-500/50 hover:text-live-400"
              >
                <LogOut className="h-3 w-3" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F59E0B] py-2.5 text-xs font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/60"
            >
              <LogIn className="h-3.5 w-3.5" />
              Login / Sign Up
            </button>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2b3a52] bg-[#101827] pb-safe lg:hidden"
      >
        <div className="flex items-stretch justify-around px-1 pt-1.5">
          {MOBILE_ITEMS.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id || (id === "settings" && ["about", "profile", "chat", "ai", "rankings", "dashboard", "admin"].includes(activeTab));
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={activeTab === id ? "page" : undefined}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#F59E0B] ${
                  active ? "text-[#F59E0B]" : "text-[#B8C2D1] hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
