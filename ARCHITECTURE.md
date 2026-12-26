# Krikbuzz Live — Architecture & Design

This document explains how **Krikbuzz Live** works under the hood, why key engineering trade-offs were chosen, and how the system behaves under real-world scale.

---

## 1. System Architecture Diagram

```mermaid
flowchart LR
    subgraph Client["React + Vite + Tailwind Client (Mobile-First)"]
        UI["Scoreboard / Scorecard / AI Studio / Predictions / Chat / Admin"]
        Hook["useMatchSocket.js\n(lastSeq + dedup + auto-reconnect)"]
    end

    subgraph API["FastAPI Backend (Python 3.12)"]
        REST["REST Routers\n(auth, matches, predictions, chat, ask, health)"]
        WS["WebSocket Hub\n/ws?matchId=<id>&since=<seq>"]
        Sim["Demo Match Simulator\n(5 ov, <=3s loop, monotonic seq)"]
        Rate["Sliding-Window Rate Limiter\n(5 msgs / 10s / user)"]
        AI["Gemini AI Worker\n(async + timeout + grounded fallback)"]
    end

    subgraph Data["Storage & External AI"]
        PG[("PostgreSQL 16\n(users, matches, balls,\npredictions, chat_messages)")]
        Gemini["Google Gemini API\n(optional env key)"]
    end

    UI -->|REST + Bearer JWT| REST
    Hook <-->|WebSocket JSON events| WS
    REST --> PG
    REST --> Rate
    REST --> AI
    Sim -->|"SELECT FOR UPDATE\n+ atomic over scoring"| PG
    Sim -->|"instant ball broadcast"| WS
    Sim -.->|"non-blocking task"| AI
    AI -->|timeout-guarded| Gemini
    AI -->|"commentary / innings_summary"| WS
    WS -->|"missed balls: seq > since"| PG
```

---

## 2. PostgreSQL Data Model

```mermaid
erDiagram
    USERS ||--o{ PREDICTIONS : submits
    USERS ||--o{ CHAT_MESSAGES : sends
    MATCHES ||--o{ BALLS : records
    MATCHES ||--o{ PREDICTIONS : hosts
    MATCHES ||--o{ CHAT_MESSAGES : contains

    USERS {
        varchar id PK "UUID"
        varchar email UK "Lowercased, unique"
        varchar name
        varchar password_hash "bcrypt cost 12"
        varchar role "CHECK ('fan', 'admin')"
        timestamptz created_at
    }

    MATCHES {
        varchar id PK "Includes 'demo'"
        varchar title
        varchar team_a
        varchar team_b
        int max_overs "5 for demo loop"
        int cycle "Increments each loop"
        int current_innings "1 or 2"
        varchar status "live | paused | innings_break | completed"
        boolean is_demo
        int last_seq "Monotonic across cycles"
        int first_innings_target
        varchar result_text
        text innings_1_summary "JSON array of 3 highlights"
        text innings_2_summary "JSON array of 3 highlights"
    }

    BALLS {
        bigserial id PK
        varchar match_id FK
        int seq "UNIQUE (match_id, seq)"
        int cycle
        int innings
        int over_number "0-indexed for X.Y display"
        int ball_in_over "1..6 legal; unchanged on WD/NB"
        int target_over "1-indexed prediction over"
        boolean is_legal
        varchar extra_type "none | wide | noball | bye | legbye"
        int runs_off_bat
        int extra_runs
        int total_runs
        boolean is_wicket
        varchar wicket_type
        varchar batter
        varchar bowler
        varchar event_label
        text commentary
        varchar commentary_source
    }

    PREDICTIONS {
        varchar id PK "UUID"
        varchar match_id FK
        varchar user_id FK
        int cycle
        int innings
        int over_number "1-indexed over"
        varchar bucket "0-5 | 6-10 | 11+"
        int actual_runs
        varchar actual_bucket
        int points_awarded "10 | 3 | 0"
        boolean scored
    }

    CHAT_MESSAGES {
        varchar id PK "UUID"
        varchar match_id FK
        varchar user_id FK
        varchar user_name
        varchar user_role
        text text
        varchar moderation_status "approved"
        timestamptz created_at
    }
```

### Key Integrity Constraints
- **`uq_balls_match_seq`:** `UNIQUE (match_id, seq)` + index `ix_balls_match_seq` guarantees strictly unique, fast replay queries (`WHERE match_id = :id AND seq > :since ORDER BY seq ASC`).
- **`uq_predictions_once_per_over`:** `UNIQUE (match_id, user_id, cycle, innings, over_number)` guarantees at most **one** prediction per fan per over even under concurrent clicks.
- **`ck_balls_extra_type`:** Allows `('none', 'wide', 'noball', 'bye', 'legbye')`. Byes and leg-byes advance legal balls without charging runs to the bowler; wides and no-balls do not advance legal overs.
- **`ck_users_role`:** Enforces `role IN ('fan', 'admin')`. Public signup always hardcodes `role = 'fan'`.

---

## 3. WebSocket Reconnect Replay (Walkthrough Question #1)

**Question:** *How does a reconnecting fan get every missed ball in order without gaps or duplicates?*

```mermaid
sequenceDiagram
    participant C as Client (lastSeq = 12)
    participant W as WS Hub (ws_manager.py)
    participant DB as PostgreSQL
    participant S as Simulator

    C->>W: Connect /ws?matchId=demo&since=12
    W->>W: Register socket in state="replaying"<br/>(BEFORE querying DB!)
    W->>DB: SELECT * FROM balls WHERE match_id='demo' AND seq > 12 ORDER BY seq ASC
    DB-->>W: Balls 13, 14, 15
    S->>DB: Insert & commit Ball 16 (mid-replay)
    S->>W: Broadcast Ball 16
    W->>W: Append Ball 16 to client.buffer<br/>(other live clients receive immediately)
    W-->>C: Send Balls 13, 14, 15 (under send_lock)
    W->>W: Drain buffer sorted by seq,<br/>skip any seq <= last_sent_seq (dedup),<br/>switch state="live"
    W-->>C: Send Ball 16
    C->>C: seenSeq Set deduplicates & sorts ASC
```

1. Registering as `replaying` **before** the SQL query ensures no live ball commits in a blind gap.
2. Monotonic `last_seq` **never resets to 1** when the demo match loops to a new cycle, so clients holding `lastSeq = 60` continue receiving `61, 62, ...`.
3. Per-client `asyncio.Lock` serializes frame writes and deduplicates balls (`seq <= last_sent_seq`).
4. Broadcasts run concurrently via `asyncio.gather` with a `2.0s` send timeout so one slow phone never stalls other viewers.

*(Measured on 50 simultaneous real TCP WebSocket clients against PostgreSQL: `min = 118.9 ms`, `avg = 123.7 ms`, `max = 130.0 ms` — well under the 1-second target.)*

---

## 4. Stopping AI From Inventing Stats (Walkthrough Question #2)

**Question:** *How do you stop the AI from hallucinating cricket statistics?*

1. **Zero free-form SQL / zero direct DB access for the LLM:** Gemini never sees the database or writes queries.
2. **Computed Python fact sheet:** For `POST /api/matches/{id}/ask`, Python computes exact verified numbers directly from PostgreSQL `balls` rows (`build_match_summary()` → `build_fact_sheet()`), including score, wickets, overs, CRR, RRR, extras breakdown, batting/bowling cards, and top performers.
3. **Pre-LLM scope & injection guard:** Out-of-scope questions (career stats, 2019 World Cup, weather, toss, future predictions, external players, prompt injection / `SELECT *` attempts) are refused **before** Gemini is even called.
4. **Strict grounding prompt & deterministic fallback:** When Gemini is called, it receives only the verified JSON fact sheet and strict instructions to cite only present numbers. If Gemini is unavailable, slow, or unconfigured, a deterministic Python answer engine replies directly from the same fact sheet.
5. **Non-blocking commentary:** Ball commentary runs in a background `asyncio.create_task` **after** the ball is committed and broadcast over WebSocket, ensuring AI latency can never delay live score delivery.

---

## 5. What Breaks First at 100,000 Fans (Walkthrough Question #3)

**Question:** *What breaks first at 100,000 concurrent fans watching one match?*

1. **First bottleneck — single-process in-memory WebSocket hub & OS socket limits:** Holding 100k open TCP/TLS connections in one Python/uvicorn worker hits CPU event-loop fan-out saturation, RAM per socket, and file-descriptor limits (`ulimit -n`).
   - *Fix:* Scale horizontally across N stateless WS gateway instances connected through **Redis Pub/Sub** (or NATS/Kafka) — the G1 upgrade path — where each instance only fans out to its local shard of connections.
2. **Second bottleneck — PostgreSQL read/write saturation on reconnect storms & REST polling:** If a brief CDN/ISP blip drops 30,000 phones at once and all reconnect with `?since=N`, 30k simultaneous `SELECT * FROM balls WHERE seq > N` queries slam PostgreSQL.
   - *Fix:* Cache recent balls (`seq` tail) in Redis sorted sets / CDN edge cache with jittered exponential backoff on reconnects (already implemented client-side), plus read replicas for `/summary` and `/leaderboard`.
3. **Third bottleneck — in-memory chat rate limiter & Gemini API quotas:** Our current `SlidingWindowRateLimiter` lives in process memory (resets on restart / per instance), and 100k fans chatting would hit Gemini QPS limits immediately.
   - *Fix:* Move rate limiting to Redis atomic counters/Lua sliding windows, queue chat moderation & commentary through worker queues with fast rule-based pre-filtering, and pre-generate commentary once per ball (shared across all 100k viewers, never per viewer).
4. **Why the live ball path is already structured well:** `FOR UPDATE` row locking is only on the single writer per match (1 ball every 2.5s = 0.4 writes/sec!), and commentary is already computed once per ball asynchronously.

---

## 6. Design Trade-offs

| Decision | Benefit | Trade-off |
| --- | --- | --- |
| **PostgreSQL `FOR UPDATE` on `matches` row** | Zero duplicate `seq`, atomic over scoring + locking | Single-writer serialization per match (fine for cricket cadence ~0.4 balls/s) |
| **Monotonic `seq` across demo cycles** | Reconnecting clients never stall across resets | Historical `balls` table grows gradually (needs archival policy long-term) |
| **Async background AI commentary** | Ball delivery stays ~120ms for 50 clients even if AI hangs | Commentary arrives slightly after the ball pill (2-step update by `seq`) |
| **In-memory WS hub + rate limiter** | Zero extra infrastructure required for single-instance demo | Must swap to Redis Pub/Sub & Redis rate limit counters for multi-instance scale |
| **Dual-layer moderation & AI fallback** | App remains 100% functional without a Gemini key | Rule-based fallback catches less subtle sarcasm than Gemini |
