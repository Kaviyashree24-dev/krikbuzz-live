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
    <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-pitch-400" />
          <h2 className="text-base font-semibold text-white">Ask the Match</h2>
        </div>
        <span className="rounded-full border border-navy-600 bg-navy-800 px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
          DB-Grounded Only
        </span>
      </div>

      <p className="mb-3 text-xs text-slate-400">
        Answers use <strong className="text-slate-200">only</strong> stored ball-by-ball PostgreSQL
        data. Unverifiable or external questions are politely refused.
      </p>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => askQuestion(s)}
            className="rounded-lg border border-navy-600 bg-navy-800 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-pitch-500/50 hover:text-white focus:outline-none focus:ring-2 focus:ring-pitch-500"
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
          className="flex-1 rounded-xl border border-navy-600 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-pitch-500 focus:outline-none focus:ring-2 focus:ring-pitch-500/30"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-pitch-500 px-3.5 py-2 text-xs font-semibold text-navy-950 transition hover:bg-pitch-400 focus:outline-none focus:ring-2 focus:ring-pitch-400 disabled:opacity-60"
        >
          <Send className="h-3.5 w-3.5" />
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div
          className={`mt-3 rounded-xl border p-3.5 text-xs ${
            result.grounded
              ? "border-pitch-500/30 bg-pitch-500/10 text-slate-100"
              : "border-amber-500/30 bg-amber-500/10 text-amber-100"
          }`}
          aria-live="polite"
        >
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">“{result.question}”</span>
            <span className="rounded bg-navy-950/70 px-2 py-0.5 text-[10px] font-medium text-slate-300">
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
