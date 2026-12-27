import { AlertTriangle, Pause, Play, RotateCcw, Shield, StepForward } from "lucide-react";
import { useState } from "react";
import { apiRequest } from "../lib/api";

const OUTCOMES = ["", "0", "1", "2", "3", "4", "6", "W", "WD", "NB", "B", "LB"];

export default function AdminPanel({ matchId, match, token, user, lastSeq = 0, onActionDone }) {
  const [outcome, setOutcome] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState("");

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
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white">Admin Console</h1>
        <p className="mt-0.5 text-xs text-[#B8C2D1]">
          Server-enforced simulator controls (`POST /api/matches/{matchId}/simulate`).
        </p>
      </div>

      {/* Live Telemetry Summary */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="broadcast-card rounded-xl p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#B8C2D1]">Status</p>
          <p className="mt-1 text-lg font-bold uppercase text-[#F59E0B]">{match?.status || "—"}</p>
        </div>
        <div className="broadcast-card rounded-xl p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#B8C2D1]">Cycle</p>
          <p className="mt-1 text-lg font-bold text-white tabular-nums">#{match?.cycle ?? 1}</p>
        </div>
        <div className="broadcast-card rounded-xl p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#B8C2D1]">Innings</p>
          <p className="mt-1 text-lg font-bold text-white tabular-nums">
            {match?.current_innings ?? 1} / 2
          </p>
        </div>
        <div className="broadcast-card rounded-xl p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#B8C2D1]">Last Seq</p>
          <p className="mt-1 font-mono text-lg font-bold text-pitch-400 tabular-nums">#{lastSeq}</p>
        </div>
      </div>

      <section className="broadcast-card rounded-2xl border-[#F59E0B]/40 p-5 sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-[#F59E0B]" />
            <h2 className="text-base font-semibold text-white">Simulator Controls</h2>
          </div>
          <span className="rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#FCD34D]">
            Admin Only (JWT Verified)
          </span>
        </div>

        <p className="mb-5 text-xs text-[#B8C2D1]">
          Control the simulated <strong className="text-white">{matchId}</strong> match. All
          requests are verified server-side with your admin JWT; fans receive HTTP 403.
        </p>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-live-500/40 bg-live-500/10 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {feedback && (
          <div className="mb-4 rounded-lg border border-pitch-500/35 bg-pitch-500/10 px-3 py-2 text-xs text-pitch-400">
            {feedback}
          </div>
        )}

        {/* Manual Step */}
        <div className="mb-5 rounded-xl border border-[#334561] bg-[#172033] p-4">
          <label htmlFor="admin-outcome" className="mb-2 block text-xs font-semibold text-white">
            Next Delivery Outcome (optional override)
          </label>
          <div className="flex flex-wrap gap-2">
            <select
              id="admin-outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              className="rounded-lg border border-[#334561] bg-[#243247] px-3 py-2 text-xs text-white focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#FBBF24] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/60 disabled:opacity-60"
            >
              <StepForward className="h-3.5 w-3.5" />
              Bowl Next Ball
            </button>

            {isPaused ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction("resume")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-pitch-500/40 bg-pitch-500/15 px-4 py-2 text-xs font-semibold text-pitch-400 transition hover:bg-pitch-500/25 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                Resume Auto-Sim
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction("pause")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-4 py-2 text-xs font-semibold text-[#FCD34D] transition hover:bg-[#F59E0B]/25 disabled:opacity-60"
              >
                <Pause className="h-3.5 w-3.5" />
                Pause Auto-Sim
              </button>
            )}
          </div>
        </div>

        {/* Reset Cycle with confirmation */}
        <div className="rounded-xl border border-live-500/35 bg-live-500/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">Start New Demo Cycle</p>
              <p className="text-[11px] text-[#B8C2D1]">
                Advances to Cycle #{(match?.cycle ?? 1) + 1} while preserving history and monotonic
                ball sequence numbers (`last_seq`).
              </p>
            </div>
            {!confirmReset ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-live-500/50 bg-live-500/15 px-3.5 py-2 text-xs font-semibold text-red-200 transition hover:bg-live-500/25 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Cycle
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FCD34D]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Confirm reset?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction("reset")}
                  className="rounded-lg bg-live-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-live-600 disabled:opacity-60"
                >
                  Yes, Reset Now
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-[#334561] bg-[#243247] px-3 py-1.5 text-xs text-[#B8C2D1] hover:text-white"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
