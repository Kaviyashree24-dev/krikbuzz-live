import {
  Activity,
  BarChart3,
  MessageSquare,
  Shield,
  Sparkles,
  Target,
  Wifi,
  WifiOff,
  RefreshCw,
} from "lucide-react";

const BASE_ITEMS = [
  { id: "live", label: "Live Centre", shortLabel: "Live", Icon: Activity },
  { id: "scorecard", label: "Scorecard", shortLabel: "Card", Icon: BarChart3 },
  { id: "ai", label: "AI Studio", shortLabel: "AI", Icon: Sparkles },
  { id: "predictions", label: "Predictions", shortLabel: "Predict", Icon: Target },
  { id: "chat", label: "Fan Chat", shortLabel: "Chat", Icon: MessageSquare },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  isAdmin,
  wsStatus,
  lastSeq,
  user,
  onOpenAuth,
  onLogout,
}) {
  const items = isAdmin
    ? [...BASE_ITEMS, { id: "admin", label: "Admin Controls", shortLabel: "Admin", Icon: Shield }]
    : BASE_ITEMS;

  const statusConfig = {
    live: { label: "LIVE WS", dot: "bg-pitch-400", text: "text-pitch-400", Icon: Wifi },
    connecting: {
      label: "CONNECTING",
      dot: "bg-amber-400",
      text: "text-amber-300",
      Icon: Activity,
    },
    reconnecting: {
      label: "RECONNECTING",
      dot: "bg-amber-400 animate-pulse",
      text: "text-amber-300",
      Icon: RefreshCw,
    },
    offline: { label: "OFFLINE", dot: "bg-red-400", text: "text-red-300", Icon: WifiOff },
  }[wsStatus] || { label: "OFFLINE", dot: "bg-red-400", text: "text-red-300", Icon: WifiOff };
  const StatusIcon = statusConfig.Icon;

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-navy-700/80 bg-navy-900/95 backdrop-blur lg:flex"
      >
        <div className="flex items-center gap-3 border-b border-navy-800 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pitch-400 to-pitch-600 text-navy-950 shadow-lg shadow-pitch-500/20">
            <Activity className="h-5 w-5 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold tracking-tight text-white">
              Krikbuzz <span className="text-pitch-400">Live</span>
            </p>
            <p className="truncate text-[11px] font-medium text-slate-400">
              AI Cricket Match Centre
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Match Views
          </p>
          {items.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-pitch-500 ${
                  active
                    ? "bg-pitch-500/15 text-pitch-400 ring-1 ring-pitch-500/30"
                    : "text-slate-300 hover:bg-navy-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-navy-800 p-4">
          <div className="rounded-xl border border-navy-700 bg-navy-950/70 p-3">
            <div className="flex items-center justify-between">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${statusConfig.text}`}
              >
                <span className={`h-2 w-2 rounded-full ${statusConfig.dot}`} />
                <StatusIcon className="h-3 w-3" />
                {statusConfig.label}
              </span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                seq #{lastSeq}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-slate-500">
              Demo simulation · PostgreSQL backed
            </p>
          </div>

          {user ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-navy-700 bg-navy-800/70 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                <p className="text-[10px] uppercase tracking-wide text-pitch-400">{user.role}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg border border-navy-600 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-red-500/40 hover:text-red-300 focus:outline-none focus:ring-2 focus:ring-pitch-500"
              >
                Logout
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full rounded-xl bg-pitch-500 py-2.5 text-xs font-bold text-navy-950 shadow-lg shadow-pitch-500/15 transition hover:bg-pitch-400 focus:outline-none focus:ring-2 focus:ring-pitch-400"
            >
              Sign In / Create Account
            </button>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-navy-700/90 bg-navy-900/95 backdrop-blur pb-safe lg:hidden"
      >
        <div className="flex items-stretch justify-around px-1 pt-1.5">
          {items.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-pitch-500 ${
                  active ? "text-pitch-400" : "text-slate-400 hover:text-slate-200"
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
