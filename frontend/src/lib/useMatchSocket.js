import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, getWsBaseUrl } from "./api";

/**
 * Reconnecting WebSocket hook for /ws?matchId={id}&since={lastSeq}.
 *
 * Guarantees:
 * - Tracks the highest received ball seq in lastSeqRef.
 * - Reconnects automatically with exponential backoff after drops.
 * - Sends ?since={lastSeq} so the backend replays every missed ball in order.
 * - Deduplicates incoming deliveries by seq and keeps them sorted ASC.
 */
export function useMatchSocket(matchId) {
  const [status, setStatus] = useState("connecting"); // connecting | live | reconnecting | offline
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [reconnectCount, setReconnectCount] = useState(0);
  const [error, setError] = useState(null);
  const [lastEventAt, setLastEventAt] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);
  const [lastScoredOver, setLastScoredOver] = useState(null);
  const [scoredTick, setScoredTick] = useState(0);
  const [liveChatMessage, setLiveChatMessage] = useState(null);
  const [liveSummaries, setLiveSummaries] = useState({});

  const wsRef = useRef(null);
  const seenSeqRef = useRef(new Set());
  const lastSeqRef = useRef(0);
  const retryTimerRef = useRef(null);
  const attemptRef = useRef(0);
  const unmountedRef = useRef(false);
  const connectRef = useRef(null);

  const resetState = useCallback(() => {
    seenSeqRef.current = new Set();
    lastSeqRef.current = 0;
    setBalls([]);
    setLastSeq(0);
    setMatch(null);
    setError(null);
  }, []);

  const loadInitialMatch = useCallback(async () => {
    try {
      const data = await apiRequest("/api/matches");
      const found = (data?.matches || []).find((m) => m.id === matchId);
      if (found && !unmountedRef.current) {
        setMatch(found);
      }
    } catch (err) {
      if (!unmountedRef.current) {
        setError(err.message || "Unable to load match info.");
      }
    }
  }, [matchId]);

  const applyBall = useCallback((ball) => {
    if (!ball || typeof ball.seq !== "number") return;
    if (seenSeqRef.current.has(ball.seq)) return;

    seenSeqRef.current.add(ball.seq);
    if (ball.seq > lastSeqRef.current) {
      lastSeqRef.current = ball.seq;
      setLastSeq(ball.seq);
    }
    setLastEventAt(new Date().toISOString());
    setBalls((prev) => {
      const next = [...prev, ball];
      next.sort((a, b) => a.seq - b.seq);
      return next.slice(-120);
    });
  }, []);

  const connect = useCallback(() => {
    if (unmountedRef.current || !matchId) return;

    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    const since = lastSeqRef.current;
    const url = `${getWsBaseUrl()}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
    setStatus(attemptRef.current === 0 ? "connecting" : "reconnecting");

    let socket;
    try {
      socket = new WebSocket(url);
    } catch {
      setStatus("offline");
      return;
    }
    wsRef.current = socket;

    socket.onopen = () => {
      if (unmountedRef.current) return;
      if (attemptRef.current > 0) {
        setReconnectCount((c) => c + 1);
      }
      attemptRef.current = 0;
      setStatus("live");
      setError(null);
    };

    socket.onmessage = (event) => {
      if (unmountedRef.current) return;
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      if (data.type === "ball") {
        applyBall(data);
      } else if (data.type === "commentary" && typeof data.seq === "number") {
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === data.seq
              ? { ...b, commentary: data.commentary, commentary_source: data.source }
              : b
          )
        );
      } else if (data.type === "match_status" && data.match) {
        setMatch(data.match);
        setLastEventAt(new Date().toISOString());
        if (data.match.cycle && data.match.current_innings === 1 && !data.match.innings_1_summary) {
          setLiveSummaries({});
        }
      } else if (data.type === "leaderboard" && Array.isArray(data.leaderboard)) {
        setLeaderboard(data.leaderboard);
      } else if (data.type === "prediction_scored") {
        setLastScoredOver(data);
        setScoredTick((t) => t + 1);
      } else if (data.type === "chat" && data.message) {
        setLiveChatMessage(data.message);
      } else if (data.type === "innings_summary" && data.innings && Array.isArray(data.highlights)) {
        setLiveSummaries((prev) => ({
          ...prev,
          [data.innings]: data,
        }));
      } else if (data.type === "error") {
        setError(data.message || "WebSocket error");
      }
    };

    socket.onerror = () => {
      if (!unmountedRef.current) {
        setError("Connection hiccup — retrying automatically.");
      }
    };

    socket.onclose = (evt) => {
      if (unmountedRef.current) return;
      // Do not loop forever on invalid match IDs
      if (evt.code === 4404 || evt.code === 4400) {
        setStatus("offline");
        return;
      }
      attemptRef.current += 1;
      const delayMs = Math.min(1000 * 2 ** (attemptRef.current - 1), 8000);
      setStatus("reconnecting");
      retryTimerRef.current = window.setTimeout(() => {
        connectRef.current?.();
      }, delayMs);
    };
  }, [applyBall, matchId]);

  connectRef.current = connect;

  useEffect(() => {
    unmountedRef.current = false;
    resetState();
    loadInitialMatch();
    connect();

    return () => {
      unmountedRef.current = true;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [matchId, resetState, loadInitialMatch, connect]);

  /** Lets users manually simulate a temporary drop and watch ?since= replay recover. */
  const simulateDropAndReconnect = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    attemptRef.current += 1;
    setStatus("reconnecting");
    retryTimerRef.current = window.setTimeout(() => {
      connectRef.current?.();
    }, 1500);
  }, []);

  return {
    status,
    match,
    balls,
    lastSeq,
    reconnectCount,
    error,
    lastEventAt,
    leaderboard,
    lastScoredOver,
    scoredTick,
    liveChatMessage,
    liveSummaries,
    simulateDropAndReconnect,
  };
}
