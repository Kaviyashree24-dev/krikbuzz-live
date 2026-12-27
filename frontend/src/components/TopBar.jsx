import { Bell, LogIn, Search, Shield, User, X } from "lucide-react";
import { useMemo, useState } from "react";

export default function TopBar({
  balls,
  summary,
  notifications,
  unreadCount,
  alertsEnabled = true,
  onClearNotifications,
  user,
  onOpenAuth,
  onNavigate,
}) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { players: [], deliveries: [] };

    const batters = [
      ...(summary?.batting_card_1 || []),
      ...(summary?.batting_card_2 || []),
    ];
    const bowlers = [
      ...(summary?.bowling_card_1 || []),
      ...(summary?.bowling_card_2 || []),
    ];
    const seen = new Set();
    const players = [];
    for (const b of batters) {
      if (b.name.toLowerCase().includes(q) && !seen.has(b.name)) {
        seen.add(b.name);
        players.push({ name: b.name, stat: `${b.runs} (${b.balls}b)` });
      }
    }
    for (const bw of bowlers) {
      if (bw.name.toLowerCase().includes(q) && !seen.has(bw.name)) {
        seen.add(bw.name);
        players.push({
          name: bw.name,
          stat: `${bw.wickets}/${bw.runs_conceded} (${bw.overs_display})`,
        });
      }
    }

    const deliveries = [...(balls || [])]
      .reverse()
      .filter(
        (b) =>
          b.batter.toLowerCase().includes(q) ||
          b.bowler.toLowerCase().includes(q) ||
          b.event_label.toLowerCase().includes(q) ||
          (b.commentary || "").toLowerCase().includes(q)
      )
      .slice(0, 5);

    return { players: players.slice(0, 4), deliveries };
  }, [query, balls, summary]);

  const hasResults = searchResults.players.length > 0 || searchResults.deliveries.length > 0;

  return (
    <div className="sticky top-0 z-20 hidden items-center justify-between gap-4 border-b border-[#2b3a52] bg-[#101827]/95 px-6 py-3 backdrop-blur lg:flex">
      {/* Live Search */}
      <div className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8ea0ba]" />
        <input
          type="text"
          value={query}
          onFocus={() => setSearchOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setSearchOpen(true);
          }}
          placeholder="Search players, overs, commentary..."
          aria-label="Search live match players and deliveries"
          className="w-full rounded-lg border border-[#334561] bg-[#172033] py-2 pl-10 pr-9 text-xs text-white placeholder-[#8ea0ba] transition focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSearchOpen(false);
            }}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#B8C2D1] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {searchOpen && query.trim() && (
          <div className="broadcast-card absolute left-0 right-0 top-11 z-50 rounded-xl p-3">
            {!hasResults ? (
              <p className="py-3 text-center text-xs text-[#B8C2D1]">
                No matching players or deliveries in the current live feed.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                {searchResults.players.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                      Players
                    </p>
                    <ul className="space-y-1">
                      {searchResults.players.map((p) => (
                        <li key={p.name}>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              onNavigate("scorecard");
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition hover:bg-[#172033]"
                          >
                            <span className="font-medium text-white">{p.name}</span>
                            <span className="font-mono text-[11px] text-[#F59E0B] tabular-nums">
                              {p.stat}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {searchResults.deliveries.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                      Deliveries
                    </p>
                    <ul className="space-y-1">
                      {searchResults.deliveries.map((b) => (
                        <li key={b.seq}>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              onNavigate("live");
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-[#172033]"
                          >
                            <span className="truncate text-[#B8C2D1]">
                              <strong className="text-white">{b.event_label}</strong> · {b.bowler}{" "}
                              to {b.batter}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-[#8ea0ba]">
                              {b.over_display}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-3">
        {user?.role === "admin" && (
          <button
            type="button"
            onClick={() => onNavigate("admin")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-1.5 text-xs font-semibold text-[#F59E0B] transition hover:bg-[#F59E0B]/20"
          >
            <Shield className="h-3.5 w-3.5" />
            Admin
          </button>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setBellOpen((o) => !o);
              if (!bellOpen && unreadCount > 0) onClearNotifications?.();
            }}
            aria-label="Live wicket and six notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#334561] bg-[#243247] text-[#B8C2D1] transition hover:border-[#F59E0B]/50 hover:text-white focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/40"
          >
            <Bell className="h-4 w-4" />
            {alertsEnabled && unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-live-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {bellOpen && (
            <div className="broadcast-card absolute right-0 top-11 z-50 w-72 rounded-xl p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-bold text-white">Live Match Alerts</p>
                <button
                  type="button"
                  onClick={() => setBellOpen(false)}
                  className="text-[#B8C2D1] hover:text-white"
                  aria-label="Close alerts"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {notifications.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#B8C2D1]">
                  Wickets and sixes from the live stream appear here.
                </p>
              ) : (
                <ul className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
                  {notifications.slice(0, 8).map((n) => (
                    <li
                      key={n.id}
                      className="rounded-lg border border-[#334561] bg-[#172033] px-3 py-2"
                    >
                      <p className="font-semibold text-white">{n.title}</p>
                      <p className="mt-0.5 text-[11px] text-[#B8C2D1]">{n.subtitle}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {user ? (
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            className="inline-flex items-center gap-2 rounded-lg border border-[#334561] bg-[#243247] py-1 pl-1.5 pr-3 text-xs text-white transition hover:border-[#F59E0B]/50"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F59E0B] text-[11px] font-extrabold text-[#101827]">
              {user.name?.charAt(0)?.toUpperCase() || <User className="h-3.5 w-3.5" />}
            </span>
            <span className="max-w-[110px] truncate font-medium">{user.name}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenAuth("login")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-2 text-xs font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24]"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
        )}
      </div>
    </div>
  );
}
