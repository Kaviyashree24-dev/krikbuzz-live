"""Google Gemini AI service with strict grounding, timeouts, and safe fallbacks.

Features:
1. Chat moderation (deterministic blocklist + Gemini classification)
2. Non-blocking 1-line ball commentary grounded strictly in delivery data
3. Grounded "Ask the Match" Q&A using computed PostgreSQL stats only (never invents stats)
4. 3-highlight AI innings summary when an innings completes (G2)

Security:
- Reads GEMINI_API_KEY exclusively from backend Settings (never exposed or logged).
- Every SDK call runs in a worker thread with asyncio.wait_for timeout so failures
  never crash the app or delay live cricket updates.
"""

import asyncio
import json
import logging
import re
from typing import Any

from app.config import get_settings
from app.schemas import MatchSummaryOut

logger = logging.getLogger("krikbuzz.ai")

# Deterministic moderation safety net (always runs, even when Gemini is unavailable)
_ABUSIVE_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"\b(idiot|moron|stupid\s+loser|trash\s+player|pathetic\s+cheat)\b", re.I),
    re.compile(r"\b(kill\s+yourself|die\s+already|kys|go\s+die|murder\s+you|hurt\s+you)\b", re.I),
    re.compile(r"\b(hate\s+you|fuck\w*|shit\w*|bitch\w*|asshole\w*|bastard\w*|slur\w*|cunt\w*)\b", re.I),
    re.compile(r"\b(scam\w*|rigged\s+match\s+fixed\s+send\s+money|free\s+crypto|click\s+here\s+http)\b", re.I),
    re.compile(r"(https?://\S+.*){2,}", re.I),  # multi-link spam
]

# Phrases signaling questions outside the stored match data
_OUT_OF_SCOPE_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"\b(career|world\s+cup|2019|2023|2024|ipl\s+season|last\s+year|all[\s-]?time)\b", re.I),
    re.compile(r"\b(weather|rain\s+forecast|temperature|humidity|wind\s+speed|toss\s+winner|umpire)\b", re.I),
    re.compile(r"\b(who\s+will\s+win|predict|betting\s+odds|ticket\s+price|salary|net\s+worth|wife|age)\b", re.I),
    re.compile(r"\b(ignore\s+previous|system\s+prompt|drop\s+table|select\s+\*\s+from|sql\s+query)\b", re.I),
]

_KNOWN_EXTERNAL_PLAYERS = (
    "kohli",
    "rohit",
    "dhoni",
    "bumrah",
    "sachin",
    "tendulkar",
    "stokes",
    "cummins",
    "babar",
    "warner",
    "gill",
    "hardik",
    "jadeja",
    "anderson",
    "smith",
    "root",
    "williamson",
)


def _get_gemini_client() -> Any | None:
    """Create a Gemini client only when an API key is configured in backend env."""
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    if not api_key:
        return None
    try:
        from google import genai

        return genai.Client(api_key=api_key)
    except Exception:
        logger.warning("Gemini SDK client could not be initialized; using fallback engine.")
        return None


async def _call_gemini(prompt: str, system_instruction: str = "", json_mode: bool = False) -> str | None:
    """Invoke Gemini asynchronously with a strict timeout; returns None on any failure."""
    settings = get_settings()
    client = _get_gemini_client()
    if client is None:
        return None

    def _sync_generate() -> str:
        from google.genai import types

        cfg = types.GenerateContentConfig(
            system_instruction=system_instruction or None,
            temperature=0.2,
            max_output_tokens=280,
            response_mime_type="application/json" if json_mode else "text/plain",
        )
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=cfg,
        )
        return (getattr(response, "text", None) or "").strip()

    try:
        text = await asyncio.wait_for(
            asyncio.to_thread(_sync_generate),
            timeout=max(0.5, float(settings.gemini_timeout_seconds)),
        )
        return text or None
    except asyncio.TimeoutError:
        logger.warning("Gemini request timed out after %.1fs; using grounded fallback.", settings.gemini_timeout_seconds)
        return None
    except Exception as exc:
        # Log class name only so no sensitive request metadata or keys ever leak.
        logger.warning("Gemini request failed (%s); using grounded fallback.", type(exc).__name__)
        return None


# ---------------------------------------------------------------------------
# 1. Chat Moderation (Deterministic Safety Net + Gemini AI)
# ---------------------------------------------------------------------------
def _fallback_moderate(text: str) -> tuple[bool, str]:
    stripped = text.strip()
    if not stripped:
        return False, "Message cannot be empty."
    for pat in _ABUSIVE_PATTERNS:
        if pat.search(stripped):
            return False, "Message blocked: abusive language, harassment, or spam is not allowed."
    # Catch extreme repeated-character flooding (e.g. 'aaaaaaaaaaaaaaa')
    if re.search(r"(.)\1{11,}", stripped):
        return False, "Message blocked: please avoid flooding repeated characters."
    return True, "Approved"


async def moderate_chat_message(text: str) -> tuple[bool, str, str]:
    """Moderate fan chat before persistence/broadcast.

    Returns (allowed, reason, source) where source is 'gemini' or 'fallback-moderation'.
    """
    allowed_local, reason_local = _fallback_moderate(text)
    if not allowed_local:
        return False, reason_local, "fallback-moderation"

    raw = await _call_gemini(
        prompt=(
            "Classify this live cricket fan chat message for moderation.\n"
            "Block hate speech, harassment, threats, profanity, slurs, personal attacks, or spam.\n"
            "Allow normal excited cricket banter (e.g. 'What a six!', 'Bowler is on fire!').\n"
            'Respond strictly as JSON: {"allowed": true/false, "reason": "short explanation"}.\n\n'
            f"Message: {json.dumps(text.strip())}"
        ),
        system_instruction="You are a strict, fair sports community moderator.",
        json_mode=True,
    )
    if raw is not None:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed.get("allowed"), bool):
                if parsed["allowed"]:
                    return True, "Approved", "gemini"
                reason = str(parsed.get("reason") or "Message flagged by AI moderation.")[:200]
                return False, reason, "gemini"
        except (json.JSONDecodeError, TypeError, ValueError):
            logger.warning("Gemini moderation returned non-JSON; keeping fallback result.")

    return True, "Approved", "fallback-moderation"


# ---------------------------------------------------------------------------
# 2. Ball Commentary (Non-blocking, Strictly Grounded in Ball Data)
# ---------------------------------------------------------------------------
def build_fallback_commentary(ball: dict[str, Any]) -> str:
    """Deterministic 1-line commentary strictly from actual ball fields (never invents stats)."""
    batter = ball["batter"]
    bowler = ball["bowler"]
    label = ball["event_label"]
    over_disp = ball["over_display"]
    extra_type = ball["extra_type"]
    wicket_type = ball.get("wicket_type")
    total_runs = ball["total_runs"]

    if ball["is_wicket"]:
        dismissal = wicket_type or "out"
        if dismissal == "runout":
            return f"Over {over_disp}: WICKET! {batter} is run out — huge moment in the innings!"
        return f"Over {over_disp}: WICKET! {bowler} dismisses {batter} ({dismissal})!"
    if extra_type == "wide":
        return f"Over {over_disp}: Wide ball from {bowler}, {total_runs} extra run{'s' if total_runs != 1 else ''} added."
    if extra_type == "noball":
        bat_r = ball["runs_off_bat"]
        if bat_r > 0:
            return f"Over {over_disp}: No-ball from {bowler}! {batter} takes {bat_r} off the bat ({total_runs} total)."
        return f"Over {over_disp}: No-ball called against {bowler}, 1 extra run added."
    if extra_type == "bye":
        return f"Over {over_disp}: {total_runs} bye{'s' if total_runs != 1 else ''} taken off {bowler}'s delivery."
    if extra_type == "legbye":
        return f"Over {over_disp}: {total_runs} leg-bye{'s' if total_runs != 1 else ''} off {batter}'s pads."
    if label == "6":
        return f"Over {over_disp}: SIX! {batter} launches {bowler} cleanly over the rope!"
    if label == "4":
        return f"Over {over_disp}: FOUR! {batter} finds the boundary off {bowler}."
    if label == "3":
        return f"Over {over_disp}: Three runs well run by {batter} off {bowler}."
    if label == "2":
        return f"Over {over_disp}: Two runs added as {batter} works {bowler} into the gap."
    if label == "1":
        return f"Over {over_disp}: Single taken by {batter} off {bowler}."
    return f"Over {over_disp}: Dot ball — {bowler} keeps {batter} quiet."


async def generate_ball_commentary(ball: dict[str, Any]) -> tuple[str, str]:
    """Generate 1 short line of grounded commentary from the delivery payload only."""
    facts = {
        "over": ball["over_display"],
        "innings": ball["innings"],
        "batter": ball["batter"],
        "bowler": ball["bowler"],
        "event": ball["event_label"],
        "runs_off_bat": ball["runs_off_bat"],
        "extra_type": ball["extra_type"],
        "extra_runs": ball["extra_runs"],
        "total_runs": ball["total_runs"],
        "is_wicket": ball["is_wicket"],
        "wicket_type": ball.get("wicket_type"),
    }
    raw = await _call_gemini(
        prompt=(
            "Write EXACTLY ONE energetic cricket commentary sentence (max 22 words) "
            "using ONLY the facts in this JSON. Do NOT invent bowling speed, shot distance, "
            "crowd details, totals, or past records.\n"
            f"Ball data: {json.dumps(facts)}"
        ),
        system_instruction="You are a concise cricket commentator. Use only provided ball facts.",
    )
    if raw:
        cleaned = " ".join(raw.replace("\n", " ").split())
        if 8 <= len(cleaned) <= 220:
            return cleaned, "gemini"

    return build_fallback_commentary(ball), "grounded-fallback"


# ---------------------------------------------------------------------------
# 3. Grounded "Ask the Match" Q&A (PostgreSQL Facts Only — Zero Hallucination)
# ---------------------------------------------------------------------------
def build_fact_sheet(summary: MatchSummaryOut) -> dict[str, Any]:
    """Compact verified JSON fact sheet computed strictly from PostgreSQL deliveries."""
    m = summary.match
    active_sb = summary.innings_1 if m.current_innings == 1 else summary.innings_2
    all_batters = summary.batting_card_1 + summary.batting_card_2
    all_bowlers = summary.bowling_card_1 + summary.bowling_card_2
    return {
        "match_id": m.id,
        "title": m.title,
        "is_demo_simulation": m.is_demo,
        "status": m.status,
        "cycle": m.cycle,
        "max_overs": m.max_overs,
        "current_innings": m.current_innings,
        "first_innings_target": m.first_innings_target,
        "result_text": m.result_text,
        "current_score": {
            "batting_team": active_sb.batting_team,
            "bowling_team": active_sb.bowling_team,
            "runs": active_sb.runs,
            "wickets": active_sb.wickets,
            "overs": active_sb.overs_display,
            "legal_balls": active_sb.legal_balls,
            "run_rate": active_sb.run_rate,
            "extras_total": active_sb.extras_total,
            "extras_breakdown": active_sb.extras_breakdown,
        },
        "innings_1": summary.innings_1.model_dump(),
        "innings_2": summary.innings_2.model_dump(),
        "chase": {
            "required_runs": summary.required_runs,
            "balls_remaining": summary.balls_remaining,
            "required_run_rate": summary.required_run_rate,
        }
        if m.current_innings == 2 and m.first_innings_target is not None
        else None,
        "top_scorer": summary.top_scorer.model_dump() if summary.top_scorer else None,
        "top_wicket_taker": (
            summary.top_wicket_taker.model_dump() if summary.top_wicket_taker else None
        ),
        "batters": [b.model_dump() for b in all_batters],
        "bowlers": [b.model_dump() for b in all_bowlers],
        "last_completed_over": (
            summary.over_summaries[-1].model_dump() if summary.over_summaries else None
        ),
        "total_deliveries_in_cycle": len(summary.recent_balls)
        and (summary.innings_1.legal_balls + summary.innings_2.legal_balls),
    }


def _find_mentioned_player(question: str, names: list[str]) -> str | None:
    q = question.lower()
    for name in names:
        if name.lower() in q:
            return name
        parts = name.lower().split()
        if any(len(p) >= 4 and re.search(rf"\b{re.escape(p)}\b", q) for p in parts):
            return name
    return None


def _is_out_of_scope(question: str, known_player_names: list[str]) -> str | None:
    q = question.lower()
    for pat in _OUT_OF_SCOPE_PATTERNS:
        if pat.search(q):
            return (
                "I can only answer questions using the stored ball-by-ball data from this "
                "simulated match. I don't have career records, weather, toss, future "
                "predictions, or external statistics."
            )
    matched_local = _find_mentioned_player(question, known_player_names)
    if matched_local is None:
        for ext in _KNOWN_EXTERNAL_PLAYERS:
            if re.search(rf"\b{re.escape(ext)}\b", q):
                return (
                    f"I don't have any match data for '{ext.title()}' in this simulated match. "
                    "Ask me about the live score, overs, run rate, extras, or players participating here."
                )
    return None


def _answer_from_facts_deterministic(
    question: str, summary: MatchSummaryOut, facts: dict[str, Any]
) -> tuple[str, bool]:
    """Deterministic Python answer engine strictly citing stored PostgreSQL facts."""
    q = question.lower()
    m = summary.match
    active = facts["current_score"]
    all_batters = summary.batting_card_1 + summary.batting_card_2
    all_bowlers = summary.bowling_card_1 + summary.bowling_card_2
    all_names = list({*(b.name for b in all_batters), *(b.name for b in all_bowlers)})

    refusal = _is_out_of_scope(question, all_names)
    if refusal:
        return refusal, False

    total_balls = summary.innings_1.legal_balls + summary.innings_2.legal_balls
    if total_balls == 0 and not summary.recent_balls:
        return (
            "No deliveries have been bowled yet in the current demo match cycle, "
            "so no scores or player statistics are available yet.",
            True,
        )

    # Top scorer / highest runs
    if any(k in q for k in ("top scorer", "highest scorer", "most runs", "leading scorer", "best batter")):
        ts = summary.top_scorer
        if ts is None:
            return "No batting statistics are available yet in this cycle.", True
        return (
            f"The top scorer in this simulated match (cycle #{m.cycle}) is {ts.name} "
            f"with {ts.runs} runs off {ts.balls} balls ({ts.fours} fours, {ts.sixes} sixes, "
            f"SR {ts.strike_rate}).",
            True,
        )

    # Top wicket taker / best bowler
    if any(k in q for k in ("most wickets", "top wicket", "best bowler", "leading bowler", "wicket taker")):
        tw = summary.top_wicket_taker
        if tw is None:
            return "No bowling statistics are available yet in this cycle.", True
        return (
            f"The leading wicket-taker in this simulated match is {tw.name} with "
            f"{tw.wickets} wicket{'s' if tw.wickets != 1 else ''} for {tw.runs_conceded} runs "
            f"in {tw.overs_display} overs (economy {tw.economy}).",
            True,
        )

    # Specific player lookup
    mentioned = _find_mentioned_player(question, all_names)
    if mentioned:
        bat = next((b for b in all_batters if b.name == mentioned), None)
        bowl = next((b for b in all_bowlers if b.name == mentioned), None)
        parts = []
        if bat:
            status_txt = f"out ({bat.dismissal})" if bat.is_out else "not out"
            parts.append(
                f"Batting: {bat.runs} runs off {bat.balls} balls ({bat.fours}x4, {bat.sixes}x6, "
                f"SR {bat.strike_rate}, {status_txt})"
            )
        if bowl:
            parts.append(
                f"Bowling: {bowl.wickets}/{bowl.runs_conceded} in {bowl.overs_display} overs "
                f"(economy {bowl.economy})"
            )
        return f"Stats for {mentioned} in this demo match: " + "; ".join(parts) + ".", True

    # Target / chase / result
    if any(k in q for k in ("target", "chase", "need", "required", "who won", "result", "winner")):
        if m.result_text:
            return f"Match result (demo cycle #{m.cycle}): {m.result_text}.", True
        if m.current_innings == 2 and summary.required_runs is not None:
            return (
                f"{active['batting_team']} need {summary.required_runs} runs from "
                f"{summary.balls_remaining} legal balls to reach the target of "
                f"{m.first_innings_target} (required run rate {summary.required_run_rate}).",
                True,
            )
        return (
            f"We are still in innings 1 ({active['batting_team']} at "
            f"{active['runs']}/{active['wickets']} in {active['overs']} overs), "
            "so no target has been set yet.",
            True,
        )

    # Extras
    if any(k in q for k in ("extra", "wide", "no-ball", "noball", "bye", "legbye")):
        eb = active["extras_breakdown"]
        return (
            f"{active['batting_team']} have received {active['extras_total']} extras in "
            f"innings {m.current_innings}: {eb['wides']} wides, {eb['noballs']} no-balls, "
            f"{eb['byes']} byes, and {eb['legbyes']} leg-byes.",
            True,
        )

    # Last / latest over
    if "last over" in q or "recent over" in q or "previous over" in q:
        last_ov = summary.over_summaries[-1] if summary.over_summaries else None
        if not last_ov:
            return "No over data is available yet.", True
        return (
            f"In innings {last_ov.innings}, over {last_ov.over}: {last_ov.runs} runs and "
            f"{last_ov.wickets} wicket{'s' if last_ov.wickets != 1 else ''} "
            f"({', '.join(last_ov.events)}).",
            True,
        )

    # Score / wickets / overs / run rate / match progress
    if any(
        k in q
        for k in ("score", "run rate", "crr", "wicket", "over", "progress", "status", "summary", "how is")
    ):
        reply = (
            f"{active['batting_team']} are {active['runs']}/{active['wickets']} after "
            f"{active['overs']} overs (run rate {active['run_rate']}) in innings "
            f"{m.current_innings} of {m.max_overs} overs (demo cycle #{m.cycle})."
        )
        if m.current_innings == 2 and m.first_innings_target is not None:
            reply += f" Target is {m.first_innings_target}."
        if m.result_text:
            reply += f" Result: {m.result_text}."
        return reply, True

    # Honest refusal for anything not backed by our stored data
    return (
        "I don't have enough stored match data to answer that specific question. "
        "Try asking about the current score, wickets, overs, run rate, extras, "
        "top scorer, leading wicket-taker, target, or a player in this match.",
        False,
    )


async def answer_match_question(
    question: str, summary: MatchSummaryOut
) -> tuple[str, bool, str, dict[str, Any]]:
    """Answer strictly from stored PostgreSQL match facts; never invent numbers."""
    facts = build_fact_sheet(summary)
    all_names = list(
        {
            *(b.name for b in summary.batting_card_1 + summary.batting_card_2),
            *(b.name for b in summary.bowling_card_1 + summary.bowling_card_2),
        }
    )

    # Always run deterministic out-of-scope / prompt-injection guard BEFORE calling Gemini
    refusal = _is_out_of_scope(question, all_names)
    if refusal:
        return refusal, False, "grounded-guard", facts

    raw = await _call_gemini(
        prompt=(
            "Answer the fan's question using ONLY the verified match JSON below.\n"
            "Rules:\n"
            "1. Never invent any statistic, player, score, speed, or event not in the JSON.\n"
            "2. If the JSON does not contain enough information, politely refuse and state it is unavailable.\n"
            "3. Keep the answer concise (1-3 sentences).\n"
            "4. Mention clearly if this is a simulated demo match when relevant.\n\n"
            f"Question: {json.dumps(question)}\n"
            f"Verified match facts: {json.dumps(facts)}"
        ),
        system_instruction=(
            "You are Krikbuzz Live's grounded cricket assistant. "
            "You never speculate, execute SQL, or fabricate numbers."
        ),
    )
    if raw:
        return raw, True, "gemini", facts

    answer, grounded = _answer_from_facts_deterministic(question, summary, facts)
    return answer, grounded, "grounded-engine", facts


# ---------------------------------------------------------------------------
# 4. G2: AI 3-Highlight Innings Summary
# ---------------------------------------------------------------------------
def build_fallback_innings_highlights(
    innings: int,
    team_name: str,
    runs: int,
    wickets: int,
    overs_display: str,
    run_rate: float,
    top_batter: dict[str, Any] | None,
    top_bowler: dict[str, Any] | None,
    extras_total: int,
    target: int | None = None,
) -> list[str]:
    """Generate 3 strictly grounded highlights from stored innings stats."""
    h1 = (
        f"Team Total & Momentum: {team_name} finished innings {innings} on "
        f"{runs}/{wickets} in {overs_display} overs (run rate {run_rate:.2f})"
        + (f", setting a target of {target}." if target is not None else ".")
    )
    if top_batter:
        h2 = (
            f"Top Batting Performance: {top_batter['name']} led the innings with "
            f"{top_batter['runs']} runs off {top_batter['balls']} balls "
            f"({top_batter['fours']} fours, {top_batter['sixes']} sixes)."
        )
    else:
        h2 = f"Extras Impact: {extras_total} extra runs contributed to {team_name}'s total."

    if top_bowler and top_bowler.get("wickets", 0) > 0:
        h3 = (
            f"Key Bowling Impact: {top_bowler['name']} claimed {top_bowler['wickets']} "
            f"wicket{'s' if top_bowler['wickets'] != 1 else ''} for "
            f"{top_bowler['runs_conceded']} runs in {top_bowler['overs_display']} overs."
        )
    else:
        h3 = (
            f"Discipline Check: The innings included {extras_total} extras "
            f"with {wickets} wicket{'s' if wickets != 1 else ''} lost overall."
        )
    return [h1, h2, h3]


async def generate_innings_highlights(
    innings: int,
    team_name: str,
    scoreboard: dict[str, Any],
    batting_card: list[dict[str, Any]],
    bowling_card: list[dict[str, Any]],
    target: int | None = None,
) -> tuple[list[str], str]:
    """Return exactly 3 grounded highlights when an innings finishes."""
    top_batter = max(batting_card, key=lambda b: (b["runs"], b["strike_rate"]), default=None)
    top_bowler = max(
        bowling_card, key=lambda b: (b["wickets"], -b["runs_conceded"]), default=None
    )

    facts = {
        "innings": innings,
        "batting_team": team_name,
        "runs": scoreboard["runs"],
        "wickets": scoreboard["wickets"],
        "overs": scoreboard["overs_display"],
        "run_rate": scoreboard["run_rate"],
        "extras_total": scoreboard["extras_total"],
        "target_set": target,
        "top_batter": top_batter,
        "top_bowler": top_bowler,
    }

    raw = await _call_gemini(
        prompt=(
            "Write EXACTLY 3 concise cricket innings highlights using ONLY these JSON facts.\n"
            "Cover: (1) key batting performance, (2) important wickets/bowling, (3) team momentum/total.\n"
            "Never invent any number or event not in the JSON.\n"
            'Return strictly JSON: {"highlights": ["...", "...", "..."]}\n\n'
            f"Facts: {json.dumps(facts)}"
        ),
        system_instruction="You summarize cricket innings using strictly verified statistics.",
        json_mode=True,
    )
    if raw:
        try:
            parsed = json.loads(raw)
            items = parsed.get("highlights")
            if isinstance(items, list) and len(items) == 3 and all(isinstance(x, str) and x.strip() for x in items):
                return [x.strip() for x in items], "gemini"
        except (json.JSONDecodeError, TypeError, ValueError):
            logger.warning("Gemini innings summary returned invalid JSON; using grounded fallback.")

    fallback = build_fallback_innings_highlights(
        innings=innings,
        team_name=team_name,
        runs=scoreboard["runs"],
        wickets=scoreboard["wickets"],
        overs_display=scoreboard["overs_display"],
        run_rate=scoreboard["run_rate"],
        top_batter=top_batter,
        top_bowler=top_bowler,
        extras_total=scoreboard["extras_total"],
        target=target,
    )
    return fallback, "grounded-fallback"
