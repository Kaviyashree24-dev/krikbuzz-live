import { AlertTriangle, Pause, Play, RotateCcw, Shield, StepForward } from "lucide-react";
import { useState } from "react";
import { apiRequest } from "../lib/api";

const OUTCOMES = ["", "0", "1", "2", "3", "4", "6", "W", "WD", "NB", "B", "LB"];

export default function AdminPanel({ matchId, match, token, user, onActionDone }) {
  const [outcome, setOutcome] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState("");

  // Defense-in-depth UI check (server also strictly enforces require_admin -> 403)
  if (!user || user.role !== "admin") {
    return null;
  }

  async function runAction(action, extra = {}) {
    setBusy(true);
    setError("");
    setFeedback(null);
    try {
      const body = { action, ...extra };
      if (action === "step" && outcome) {
        body.outcome = outcome;
      }
      const data = await apiRequest(`/api/matches/${matchId}/simulate`, {
        method: "POST",
        token,
        body,
      });
      setFeedback(data.message || `Action '${action}' completed.`);
      if (action === "reset") {
        setConfirmReset(false);
      }
      onActionDone?.();
    } catch (err) {
      setError(err.message || "Admin action failed.");
    } finally {
      setBusy(false);
    }
  }

  const isPaused = match?.status === "paused";

  return (
    <section className="rounded-2xl border border-amber-500/35 bg-navy-900 p-5 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-amber-400" />
          <h2 className="text-base font-semibold text-white">Admin Simulator Controls</h2>
        </div>
        <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300 ring-1 ring-amber-500/30">
          Server-Enforced Admin Only
        </span>
      </div>

      <p className="mb-5 text-xs text-slate-400">
        Control the simulated <strong className="text-slate-200">{matchId}</strong> match. All
        requests are verified server-side with your admin JWT; fans receive HTTP 403.
      </p>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div className="mb-4 rounded-xl border border-pitch-500/35 bg-pitch-500/10 px-3 py-2 text-xs text-pitch-300">
          {feedback}
        </div>
      )}

      {/* Manual Step + Optional Forced Outcome */}
      <div className="mb-5 rounded-xl border border-navy-700 bg-navy-950/70 p-4">
        <label htmlFor="admin-outcome" className="mb-2 block text-xs font-semibold text-slate-200">
          Next Delivery Outcome (optional override)
        </label>
        <div className="flex flex-wrap gap-2">
          <select
            id="admin-outcome"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            className="rounded-xl border border-navy-600 bg-navy-900 px-3 py-2 text-xs text-white focus:border-pitch-500 focus:outline-none focus:ring-2 focus:ring-pitch-500/30"
          >
            {OUTCOMES.map((code) => (
              <option key={code || "random"} value={code}>
                {code ? `Force: ${code}` : "Weighted Random Delivery"}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busy}
            onClick={() => runAction("step")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pitch-500 px-4 py-2 text-xs font-bold text-navy-950 transition hover:bg-pitch-400 focus:outline-none focus:ring-2 focus:ring-pitch-400 disabled:opacity-60"
          >
            <StepForward className="h-3.5 w-3.5" />
            Bowl Next Ball
          </button>

          {isPaused ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction("resume")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-pitch-500/40 bg-pitch-500/15 px-4 py-2 text-xs font-semibold text-pitch-300 transition hover:bg-pitch-500/25 focus:outline-none focus:ring-2 focus:ring-pitch-500 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              Resume Auto-Sim
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction("pause")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause Auto-Sim
            </button>
          )}
        </div>
      </div>

      {/* Destructive Action with Explicit Confirmation */}
      <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-red-200">Start New Demo Cycle</p>
            <p className="text-[11px] text-slate-400">
              Advances to Cycle #{(match?.cycle ?? 1) + 1} while preserving history and monotonic
              ball sequence numbers (`last_seq`).
            </p>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/20 focus:outline-none focus:ring-2 focus:ring-red-400 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Cycle
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                Confirm reset?
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction("reset")}
                className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-400 focus:outline-none focus:ring-2 focus:ring-red-400 disabled:opacity-60"
              >
                Yes, Reset Now
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-navy-600 bg-navy-800 px-3 py-1.5 text-xs text-slate-300 hover:text-white focus:outline-none focus:ring-2 focus:ring-pitch-500"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
