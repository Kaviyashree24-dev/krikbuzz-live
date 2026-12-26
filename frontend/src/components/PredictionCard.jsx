import { CheckCircle2, Clock, Lock, Target } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

const BUCKETS = [
  { id: "0-5", label: "0–5 runs", hint: "Tight over / wicket" },
  { id: "6-10", label: "6–10 runs", hint: "Balanced over" },
  { id: "11+", label: "11+ runs", hint: "Big hitting over" },
];

function scoreBadge(points) {
  if (points === 10) {
    return { text: "+10 Exact", cls: "bg-pitch-500/20 text-pitch-400 border-pitch-500/40" };
  }
  if (points === 3) {
    return { text: "+3 Close", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" };
  }
  return { text: "0 pts", cls: "bg-navy-700 text-slate-300 border-navy-600" };
}

export default function PredictionCard({
  matchId,
  match,
  token,
  user,
  scoredTick,
  lastScoredOver,
  onRequireAuth,
}) {
  const [myPredictions, setMyPredictions] = useState([]);
  const [openOver, setOpenOver] = useState(1);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState("");

  const currentInnings = match?.current_innings ?? 1;
  const maxOvers = match?.max_overs ?? 5;
  const legalBalls = match?.score?.legal_balls ?? 0;
  const ballsLeftInCurrentOver = 6 - (legalBalls % 6);
  const currentCycle = match?.cycle ?? 1;

  // Derive live open over directly from match state as well as API response
  const computedOpenOver =
    legalBalls === 0 ? 1 : Math.floor(legalBalls / 6) + (legalBalls % 6 === 0 ? 1 : 2);
  const targetOver = Math.min(Math.max(openOver, computedOpenOver), maxOvers + 1);
  const isAllOversLocked = targetOver > maxOvers || match?.status === "completed";

  const fetchMyPredictions = useCallback(async () => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions/me`, { token });
      setMyPredictions(data.predictions || []);
      setOpenOver(data.current_open_over ?? 1);
    } catch (err) {
      if (err.status === 401) {
        setMyPredictions([]);
      }
    } finally {
      setLoading(false);
    }
  }, [matchId, token]);

  useEffect(() => {
    fetchMyPredictions();
  }, [fetchMyPredictions, scoredTick, match?.current_innings, match?.cycle]);

  const activePick = myPredictions.find(
    (p) => p.cycle === currentCycle && p.innings === currentInnings && p.over === targetOver
  );

  async function handlePick(bucket) {
    if (!token) {
      onRequireAuth?.();
      return;
    }
    setError("");
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: "POST",
        token,
        body: { innings: currentInnings, over: targetOver, bucket },
      });
      setFeedback(
        res.updated
          ? `Updated prediction for Over ${res.over} to ${res.bucket}.`
          : `Saved prediction for Over ${res.over}: ${res.bucket}.`
      );
      await fetchMyPredictions();
    } catch (err) {
      setError(err.message || "Could not save prediction.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-navy-700 bg-navy-900 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-5 w-5 text-pitch-400" />
          <h2 className="text-base font-semibold text-white">Predict Next Over</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-navy-600 bg-navy-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 tabular-nums">
          {isAllOversLocked ? (
            <>
              <Lock className="h-3 w-3 text-amber-400" />
              All overs locked
            </>
          ) : (
            <>
              <Clock className="h-3 w-3 text-pitch-400" />
              Locks in {ballsLeftInCurrentOver} legal {ballsLeftInCurrentOver === 1 ? "ball" : "balls"}
            </>
          )}
        </span>
      </div>

      <p className="mb-4 text-xs text-slate-400">
        Exact bucket = <strong className="text-pitch-400">10 pts</strong> · Adjacent ={" "}
        <strong className="text-amber-300">3 pts</strong> · Includes all extras (demo simulation).
      </p>

      {lastScoredOver && (
        <div className="mb-3 rounded-xl border border-pitch-500/30 bg-pitch-500/10 px-3 py-2 text-xs text-pitch-300">
          Inn {lastScoredOver.innings} · Over {lastScoredOver.over} finished:{" "}
          <strong>{lastScoredOver.actual_runs} runs</strong> ({lastScoredOver.actual_bucket}) —
          leaderboard updated!
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-pitch-500/30 bg-pitch-500/10 px-3 py-2 text-xs text-pitch-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {isAllOversLocked ? (
        <div className="rounded-xl border border-dashed border-navy-600 py-5 text-center text-xs text-slate-400">
          Final over of this innings is already underway. Predictions reopen next innings!
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">
              Innings {currentInnings} · Over {targetOver}
            </span>
            {activePick ? (
              <span className="text-pitch-400">
                Your pick: <strong>{activePick.bucket}</strong> (tap to change before lock)
              </span>
            ) : (
              <span className="text-slate-400">
                {user ? "Choose one bucket" : "Sign in to lock your pick"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const selected = activePick?.bucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => handlePick(b.id)}
                  className={`rounded-xl border px-3 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-pitch-500 disabled:opacity-60 ${
                    selected
                      ? "border-pitch-500 bg-pitch-500/15 text-white ring-1 ring-pitch-500/40"
                      : "border-navy-600 bg-navy-800 text-slate-200 hover:border-pitch-500/50 hover:bg-navy-700"
                  }`}
                >
                  <p className="text-sm font-bold tabular-nums">{b.label}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">{b.hint}</p>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Personal prediction history */}
      {token && (
        <div className="mt-4 border-t border-navy-800 pt-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Your Prediction Results
          </h3>
          {loading ? (
            <p className="text-xs text-slate-500">Loading your predictions...</p>
          ) : myPredictions.length === 0 ? (
            <p className="text-xs text-slate-500">No predictions submitted yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {myPredictions.slice(0, 5).map((p) => {
                const badge = p.scored ? scoreBadge(p.points_awarded) : null;
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-navy-950/70 px-3 py-2 text-xs"
                  >
                    <span className="text-slate-300 tabular-nums">
                      C{p.cycle} · Inn {p.innings} Ov {p.over} — picked{" "}
                      <strong className="text-white">{p.bucket}</strong>
                      {p.scored && (
                        <span className="text-slate-400">
                          {" "}
                          (actual: {p.actual_runs} / {p.actual_bucket})
                        </span>
                      )}
                    </span>
                    {badge ? (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                      >
                        {badge.text}
                      </span>
                    ) : (
                      <span className="rounded-full border border-navy-600 bg-navy-800 px-2 py-0.5 text-[10px] text-slate-300">
                        Pending
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
