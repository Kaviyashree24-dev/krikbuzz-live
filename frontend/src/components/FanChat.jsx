import { MessageSquare, Send, ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";

export default function FanChat({ matchId, token, user, liveChatMessage, onRequireAuth }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null); // { kind: 'moderation' | 'ratelimit' | 'generic', text }
  const seenIdsRef = useRef(new Set());
  const listEndRef = useRef(null);

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const data = await apiRequest(`/api/matches/${matchId}/chat?limit=50`);
        if (!active) return;
        const list = data.messages || [];
        seenIdsRef.current = new Set(list.map((m) => m.id));
        setMessages(list);
      } catch (err) {
        if (active) {
          setError({ kind: "generic", text: err.message || "Unable to load fan chat." });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadHistory();
    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    if (!liveChatMessage?.id || seenIdsRef.current.has(liveChatMessage.id)) return;
    seenIdsRef.current.add(liveChatMessage.id);
    setMessages((prev) => [...prev, liveChatMessage].slice(-80));
  }, [liveChatMessage]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!token) {
      onRequireAuth?.();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setSending(true);
    try {
      const saved = await apiRequest(`/api/matches/${matchId}/chat`, {
        method: "POST",
        token,
        body: { text: trimmed },
      });
      if (!seenIdsRef.current.has(saved.id)) {
        seenIdsRef.current.add(saved.id);
        setMessages((prev) => [...prev, saved].slice(-80));
      }
      setText("");
    } catch (err) {
      if (err.status === 422) {
        setError({
          kind: "moderation",
          text: err.message || "Message blocked by AI moderation.",
        });
      } else if (err.status === 429) {
        setError({
          kind: "ratelimit",
          text: err.message || "Rate limit: max 5 messages every 10 seconds.",
        });
      } else {
        setError({ kind: "generic", text: err.message || "Could not send message." });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border border-navy-700 bg-navy-900 p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-pitch-400" />
          <h2 className="text-base font-semibold text-white">Live Fan Chat</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-navy-600 bg-navy-800 px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
          <ShieldCheck className="h-3 w-3 text-pitch-400" />
          AI Moderated · 5/10s
        </span>
      </div>

      <div className="mb-3 h-64 overflow-y-auto rounded-xl border border-navy-800 bg-navy-950/70 p-3">
        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-10 animate-pulse rounded-lg bg-navy-800" />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-500">
            No messages yet. Cheer on the teams!
          </p>
        ) : (
          <ul className="space-y-2.5">
            {messages.map((m) => {
              const isMe = user && m.user_id === user.id;
              return (
                <li
                  key={m.id}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    isMe ? "bg-pitch-500/15 ring-1 ring-pitch-500/30" : "bg-navy-800/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {m.user_name}
                      {m.user_role === "admin" && (
                        <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] uppercase text-amber-300">
                          Admin
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-slate-200">{m.text}</p>
                </li>
              );
            })}
            <div ref={listEndRef} />
          </ul>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.kind === "moderation"
              ? "border-red-500/40 bg-red-500/10 text-red-200"
              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? "Say something about the match..." : "Sign in to join fan chat..."}
          aria-label="Fan chat message"
          className="flex-1 rounded-xl border border-navy-600 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-pitch-500 focus:outline-none focus:ring-2 focus:ring-pitch-500/30"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send chat message"
          className="inline-flex items-center gap-1.5 rounded-xl bg-pitch-500 px-3.5 py-2 text-xs font-semibold text-navy-950 transition hover:bg-pitch-400 focus:outline-none focus:ring-2 focus:ring-pitch-400 disabled:opacity-60"
        >
          <Send className="h-3.5 w-3.5" />
          {user ? "Send" : "Sign In"}
        </button>
      </form>
    </section>
  );
}
