import { AlertCircle, Send, Sparkles } from "lucide-react";
import { useState } from "react";
import { apiRequest } from "../lib/api";

const SUGGESTIONS = [
  "Who is the top scorer?",
  "What is the current score and run rate?",
  "Who has taken the most wickets?",
  "How many extras so far?",
  "What was Virat Kohli's 2019 World Cup score?",
];

export default function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function askQuestion(q) {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setQuestion(trimmed);
    setError("");
    setLoading(true);
    try {
      const data = await apiRequest(`/api/matches/${matchId}/ask`, {
        method: "POST",
        body: { question: trimmed },
      });
      setResult({ question: trimmed, ...data });
    } catch (err) {
      setError(err.message || "Could not answer that question right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="broadcast-card rounded-2xl p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#F59E0B]" />
          <h2 className="text-base font-semibold text-white">Ask the Match</h2>
        </div>
        <span className="rounded-full border border-[#334561] bg-[#172033] px-2.5 py-0.5 text-[10px] font-medium text-[#B8C2D1]">
          DB-Grounded Only
        </span>
      </div>

      <p className="mb-3 text-xs text-[#B8C2D1]">
        Answers use <strong className="text-white">only</strong> stored ball-by-ball PostgreSQL
        data. Unverifiable or external questions are politely refused.
      </p>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => askQuestion(s)}
            className="rounded-lg border border-[#334561] bg-[#172033] px-2.5 py-1 text-[11px] text-[#B8C2D1] transition hover:border-[#F59E0B]/60 hover:text-white focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={question}
          maxLength={400}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, run rate, top scorer, extras..."
          aria-label="Ask the Match question"
          className="flex-1 rounded-lg border border-[#334561] bg-[#172033] px-3 py-2 text-xs text-white placeholder-[#8ea0ba] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#FBBF24] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/60 disabled:opacity-60"
        >
          <Send className="h-3.5 w-3.5" />
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg border border-live-500/40 bg-live-500/10 px-3 py-2 text-xs text-red-200"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div
          className={`mt-3 rounded-xl border p-3.5 text-xs ${
            result.grounded
              ? "border-pitch-500/35 bg-pitch-500/10 text-white"
              : "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FCD34D]"
          }`}
          aria-live="polite"
        >
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">&ldquo;{result.question}&rdquo;</span>
            <span className="rounded bg-[#101827]/80 px-2 py-0.5 text-[10px] font-medium text-[#B8C2D1]">
              {result.grounded ? "Verified from Match Data" : "Out of Scope / Refused"} ·{" "}
              {result.source}
            </span>
          </div>
          <p className="leading-relaxed">{result.answer}</p>
        </div>
      )}
    </section>
  );
}
