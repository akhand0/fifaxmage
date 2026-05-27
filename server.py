"""
FIFAxMage — FastAPI Server

Serves the web frontend and provides REST API endpoints
that invoke the ADK agent for match data and simulation.
"""

from dotenv import load_dotenv
import os

# Load .env from the same directory as this file
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '.env'))

import json
import uuid
import asyncio
import warnings
warnings.filterwarnings("ignore", category=UserWarning, module="google.adk")

from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional

from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai.types import Content, Part
from google import genai

# Import tools for direct API access (no agent needed for basic data)
from tools.simulation_tools import (
    get_all_matches,
    get_match_details,
    get_match_state_at_minute,
    get_remaining_real_events,
    get_team_squad,
)

from tools.crawl_tools import (
    crawl_live_scores,
    crawl_standings,
    crawl_top_scorers,
    crawl_all,
    get_crawl_status,
    _get_es_client,
    LIVE_MATCHES_INDEX,
    LIVE_STANDINGS_INDEX,
    LIVE_SCORERS_INDEX,
)

# Import the agent
from agent import root_agent

# ──────────────────────────────────────────────────────────────
# FastAPI App Setup
# ──────────────────────────────────────────────────────────────

app = FastAPI(
    title="FIFAxMage",
    description="2026 World Cup What-If Tactical Simulator",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve frontend static files
FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "frontend")

# ──────────────────────────────────────────────────────────────
# ADK Runner Setup
# ──────────────────────────────────────────────────────────────

session_service = InMemorySessionService()
runner = Runner(
    agent=root_agent,
    app_name="fifaxmage",
    session_service=session_service,
)

# Store active sessions by user
active_sessions = {}


async def get_or_create_session(user_id: str):
    """Get an existing session or create a new one for the user."""
    if user_id in active_sessions:
        return active_sessions[user_id]

    session = await session_service.create_session(
        app_name="fifaxmage",
        user_id=user_id,
    )
    active_sessions[user_id] = session
    return session


async def run_agent(user_id: str, message: str) -> str:
    """Run the agent with a user message and return the response."""
    session = await get_or_create_session(user_id)

    content = Content(
        role="user",
        parts=[Part(text=message)],
    )

    response_text = ""
    async for event in runner.run_async(
        user_id=user_id,
        session_id=session.id,
        new_message=content,
    ):
        if event.content and event.content.parts:
            for part in event.content.parts:
                if part.text:
                    response_text += part.text

    return response_text


# ──────────────────────────────────────────────────────────────
# REST API Endpoints — Direct Data Access
# ──────────────────────────────────────────────────────────────

@app.get("/api/matches")
async def api_get_matches():
    """Get all available World Cup 2026 matches."""
    result = get_all_matches()
    return JSONResponse(content=result)


@app.get("/api/matches/{match_id}")
async def api_get_match(match_id: str):
    """Get full details for a specific match."""
    result = get_match_details(match_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return JSONResponse(content=result)


@app.get("/api/matches/{match_id}/state/{minute}")
async def api_get_match_state(match_id: str, minute: int):
    """Get match state at a specific minute."""
    result = get_match_state_at_minute(match_id, minute)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return JSONResponse(content=result)


@app.get("/api/matches/{match_id}/events-after/{minute}")
async def api_get_remaining_events(match_id: str, minute: int):
    """Get real match events after a given minute."""
    result = get_remaining_real_events(match_id, minute)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return JSONResponse(content=result)


@app.get("/api/squads/{team_name}")
async def api_get_squad(team_name: str):
    """Get full squad for a team."""
    result = get_team_squad(team_name)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return JSONResponse(content=result)


# ──────────────────────────────────────────────────────────────
# REST API Endpoints — Live Data Crawling
# ──────────────────────────────────────────────────────────────

@app.post("/api/crawl/{competition}")
async def api_crawl_all(competition: str = "WC"):
    """Crawl live scores, standings, and top scorers for a competition."""
    try:
        result = crawl_all(competition)
        return JSONResponse(content=result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Crawl failed: {str(e)}")


@app.get("/api/crawl/scores/{competition}")
async def api_crawl_scores(competition: str = "WC"):
    """Crawl live/recent match scores."""
    result = crawl_live_scores(competition)
    return JSONResponse(content=result)


@app.get("/api/crawl/standings/{competition}")
async def api_crawl_standings(competition: str = "WC"):
    """Crawl current standings."""
    result = crawl_standings(competition)
    return JSONResponse(content=result)


@app.get("/api/crawl/scorers/{competition}")
async def api_crawl_scorers(competition: str = "WC"):
    """Crawl top scorers."""
    result = crawl_top_scorers(competition)
    return JSONResponse(content=result)


@app.get("/api/crawl/status")
async def api_crawl_status():
    """Check recent crawl status."""
    result = get_crawl_status()
    return JSONResponse(content=result)


# ──────────────────────────────────────────────────────────────
# REST API Endpoints — Read Live Data from Elasticsearch
# ──────────────────────────────────────────────────────────────

@app.get("/api/live/competitions")
async def api_live_competitions():
    """Get list of competitions that have been crawled into ES."""
    es = _get_es_client()
    if not es:
        return JSONResponse(content={"competitions": []})
    try:
        if not es.indices.exists(index=LIVE_MATCHES_INDEX):
            return JSONResponse(content={"competitions": []})
        result = es.search(
            index=LIVE_MATCHES_INDEX,
            body={
                "size": 0,
                "aggs": {
                    "competitions": {
                        "terms": {"field": "competition_code", "size": 20}
                    }
                }
            },
        )
        comps = []
        for bucket in result["aggregations"]["competitions"]["buckets"]:
            code = bucket["key"]
            names = {
                "WC": "FIFA World Cup", "CL": "Champions League",
                "PL": "Premier League", "PD": "La Liga",
                "BL1": "Bundesliga", "SA": "Serie A", "FL1": "Ligue 1",
                "EC": "Euro Championship", "BSA": "Brasileirão",
                "DED": "Eredivisie", "PPL": "Primeira Liga", "ELC": "Championship",
            }
            comps.append({
                "code": code,
                "name": names.get(code, code),
                "match_count": bucket["doc_count"],
            })
        return JSONResponse(content={"competitions": comps})
    except Exception as e:
        return JSONResponse(content={"competitions": [], "error": str(e)})


@app.get("/api/live/matches/{competition}")
async def api_live_matches(competition: str):
    """Get live/recent matches for a competition from ES."""
    es = _get_es_client()
    if not es:
        return JSONResponse(content={"matches": [], "error": "ES not available"})
    try:
        if not es.indices.exists(index=LIVE_MATCHES_INDEX):
            return JSONResponse(content={"matches": []})
        result = es.search(
            index=LIVE_MATCHES_INDEX,
            body={
                "query": {"term": {"competition_code": competition}},
                "sort": [{"utc_date": {"order": "desc"}}],
                "size": 50,
            },
        )
        matches = [hit["_source"] for hit in result["hits"]["hits"]]
        return JSONResponse(content={"matches": matches, "total": result["hits"]["total"]["value"]})
    except Exception as e:
        return JSONResponse(content={"matches": [], "error": str(e)})


@app.get("/api/live/standings/{competition}")
async def api_live_standings(competition: str):
    """Get standings for a competition from ES."""
    es = _get_es_client()
    if not es:
        return JSONResponse(content={"standings": [], "error": "ES not available"})
    try:
        if not es.indices.exists(index=LIVE_STANDINGS_INDEX):
            return JSONResponse(content={"standings": []})
        result = es.search(
            index=LIVE_STANDINGS_INDEX,
            body={
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"competition_code": competition}},
                            {"term": {"type": "TOTAL"}},
                        ]
                    }
                },
                "sort": [{"position": {"order": "asc"}}],
                "size": 50,
            },
        )
        standings = [hit["_source"] for hit in result["hits"]["hits"]]
        return JSONResponse(content={"standings": standings})
    except Exception as e:
        return JSONResponse(content={"standings": [], "error": str(e)})


@app.get("/api/live/scorers/{competition}")
async def api_live_scorers(competition: str):
    """Get top scorers for a competition from ES."""
    es = _get_es_client()
    if not es:
        return JSONResponse(content={"scorers": [], "error": "ES not available"})
    try:
        if not es.indices.exists(index=LIVE_SCORERS_INDEX):
            return JSONResponse(content={"scorers": []})
        result = es.search(
            index=LIVE_SCORERS_INDEX,
            body={
                "query": {"term": {"competition_code": competition}},
                "sort": [{"rank": {"order": "asc"}}],
                "size": 25,
            },
        )
        scorers = [hit["_source"] for hit in result["hits"]["hits"]]
        return JSONResponse(content={"scorers": scorers})
    except Exception as e:
        return JSONResponse(content={"scorers": [], "error": str(e)})


# ──────────────────────────────────────────────────────────────
# REST API Endpoints — Agent-Powered Simulation
# ──────────────────────────────────────────────────────────────

class SimulationRequest(BaseModel):
    match_id: str
    minute: int
    team: str
    changes: dict  # {formation, substitutions, style, instructions}
    user_id: Optional[str] = None


class ChatRequest(BaseModel):
    message: str
    user_id: Optional[str] = None


@app.post("/api/simulate")
async def api_simulate(request: SimulationRequest):
    """
    Run a What-If simulation using the AI agent.

    The agent will:
    1. Analyze the match state at the specified minute
    2. Apply the tactical changes
    3. Simulate the alternate outcome
    4. Compare with reality
    """
    user_id = request.user_id or f"user_{uuid.uuid4().hex[:8]}"

    # Build a natural language prompt for the agent
    changes_desc = []
    if request.changes.get("formation"):
        changes_desc.append(f"change formation to {request.changes['formation']}")
    if request.changes.get("substitutions"):
        for sub in request.changes["substitutions"]:
            changes_desc.append(f"substitute {sub['out']} for {sub['in']}")
    if request.changes.get("style"):
        changes_desc.append(f"switch to {request.changes['style']} style")
    if request.changes.get("instructions"):
        changes_desc.append(f"apply instructions: {', '.join(request.changes['instructions'])}")

    changes_text = "; ".join(changes_desc) if changes_desc else "no changes"

    # Get match details for context
    match = get_match_details(request.match_id)
    if "error" in match:
        raise HTTPException(status_code=404, detail=match["error"])

    prompt = (
        f"I want to simulate a What-If scenario for the match {match['home_team']} vs {match['away_team']} "
        f"(match ID: {request.match_id}). "
        f"At minute {request.minute}, I want to make the following changes for {request.team}: {changes_text}. "
        f"\n\nPlease use the scenario_simulator to simulate what would happen. "
        f"Pass these exact parameters to build_simulation_context:\n"
        f"- match_id: {request.match_id}\n"
        f"- minute: {request.minute}\n"
        f"- team: {request.team}\n"
        f"- new_formation: {request.changes.get('formation', 'no_change')}\n"
        f"- substitutions: {json.dumps(request.changes.get('substitutions', []))}\n"
        f"- playing_style: {request.changes.get('style', 'no_change')}\n"
        f"- tactical_instructions: {','.join(request.changes.get('instructions', [])) or 'no_change'}\n"
        f"\nGenerate an exciting simulation with the JSON result block."
    )

    try:
        response = await run_agent(user_id, prompt)

        # Try to extract JSON from the response
        simulation_data = None
        if "```json" in response:
            json_start = response.index("```json") + 7
            json_end = response.index("```", json_start)
            json_str = response[json_start:json_end].strip()
            try:
                simulation_data = json.loads(json_str)
            except json.JSONDecodeError:
                pass

        return JSONResponse(content={
            "success": True,
            "narrative": response,
            "simulation": simulation_data,
            "match_id": request.match_id,
            "team": request.team,
            "minute": request.minute,
        })

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Simulation failed: {str(e)}"
        )


# ──────────────────────────────────────────────────────────────
# Streaming AI Commentary
# ──────────────────────────────────────────────────────────────

class CommentaryRequest(BaseModel):
    match_id: str
    team: str
    minute: int
    changes: dict
    home_team: str = ""
    away_team: str = ""
    home_score: int = 0
    away_score: int = 0
    target_home_score: Optional[int] = None
    target_away_score: Optional[int] = None


@app.post("/api/commentary/stream")
async def api_commentary_stream(request: CommentaryRequest):
    """
    Stream AI-generated match commentary as Server-Sent Events.
    Each event is a JSON line with: minute, text, event (pitch action type).
    """
    # Build context for the AI
    changes_parts = []
    if request.changes.get("formation"):
        changes_parts.append(f"formation changed to {request.changes['formation']}")
    if request.changes.get("substitutions"):
        for sub in request.changes["substitutions"]:
            changes_parts.append(f"{sub.get('out','')} substituted for {sub.get('in','')}")
    if request.changes.get("style"):
        changes_parts.append(f"playing style: {request.changes['style']}")
    if request.changes.get("instructions"):
        changes_parts.append(f"instructions: {', '.join(request.changes['instructions'])}")
    changes_text = "; ".join(changes_parts) if changes_parts else "minor tactical tweaks"

    home = request.home_team or "Home"
    away = request.away_team or "Away"
    score = f"{request.home_score}-{request.away_score}"

    target_home = request.target_home_score
    target_away = request.target_away_score

    goal_rules = ""
    if target_home is not None and target_away is not None:
        home_goals_needed = max(0, target_home - request.home_score)
        away_goals_needed = max(0, target_away - request.away_score)

        goal_rules = f"""- You MUST generate EXACTLY {home_goals_needed} goals for {home} (use "event": "goal_home" for each one).
- You MUST generate EXACTLY {away_goals_needed} goals for {away} (use "event": "goal_away" for each one).
- The final score of the match in your commentary must end up being EXACTLY {target_home} for {home} and {target_away} for {away}.
- Do NOT generate any other goals besides these.
- Space these goals realistically through the remaining minutes, and describe them dramatically in your commentary."""
    else:
        goal_rules = f"""- Use "goal_home" when {home} scores a goal. Use "goal_away" when {away} scores.
- Include 1-3 goals total."""

    prompt = f"""You are a dramatic, passionate football match commentator narrating a live tactical simulation.

Match: {home} vs {away} (current score: {score})
The manager of {request.team} makes changes at minute {request.minute}: {changes_text}

Generate EXACTLY 16 commentary lines covering minute {request.minute} through minute 93 (full time).
Each line must be a JSON object on its own line, with these fields:
- "min": the match minute (integer, ascending from {request.minute} to 93)
- "text": dramatic commentary text (one sentence, include emoji at start)
- "event": one of these pitch animation events: kickoff, settle, chance, press, intensity, halftime, secondhalf, subs, attack, nerves, stoppage, fulltime, goal_home, goal_away, injury, tackle

IMPORTANT COMMENTARY & CREATIVITY RULES:
1. **Dynamic Goals**: Describe goals with absolute energy! Specify the player scoring, the type of shot (e.g., a bullet header, a thumping volley, a curling free-kick into the top bin), and the teammate who provided the assist.
   - Example: "⚽ GOOOAL!!! Neymar curls a majestic free-kick into the top corner after a quick assist from Vinicius! absolute bedlam in the stadium!"
2. **Spectacular Goalkeeper Saves**: In at least 2 'chance' events, describe the goalkeeper making an incredible stop. Name the goalkeeper and detail their save (e.g. diving to tip it wide, diving bravely at the striker's feet, or catching a rocket).
   - Example: "🧤 SENSATIONAL SAVE! Alisson flies to his top corner and somehow tips the thunderous strike over the bar!"
3. **Ball Winning & Interceptions**: In 'tackle' or 'press' events, focus on ball winning. Name the defender or midfielder winning the ball back, intercepting a crucial pass, dispossessing the striker, or blocking a goalbound shot.
   - Example: "💥 WHAT A TACKLE! Casemiro slides in cleanly, dispossesses Messi, wins the ball back, and launches a rapid counter-attack!"
4. **Emoji Variety**: Always begin the commentary text with a relevant emoji (e.g., ⚽, 🧤, 💥, 🏥, 🏃, 🟨, 🟥, 📋, ⚡, 🏁, ⏱️).

IMPORTANT event rules:
{goal_rules}
- Include at least 2 "chance" events.
- Include at least 1 "injury" event (e.g. player goes down clutching their hamstring, medical staff rushes on).
- Include at least 2 "tackle" events (clean interceptions or slide tackles).
- The last line must have "event":"fulltime" at minute 93.
- If minute {request.minute} < 45, include a "halftime" event around minute 45.

Space the minutes roughly evenly. Reference the actual team lineups, specific players, formation shifts, and manager tactics.
Make it feel like a world-class broadcast — build mounting tension, describe physical clashes, and analyze tactical shapes.
The first line should comment on the changes being made.

Output ONLY the 16 JSON lines, nothing else. No markdown, no code fences, no extra text."""

    async def generate_commentary():
        try:
            client = genai.Client()

            # Use streaming to get lines as they're generated
            buffer = ""
            sent_count = 0

            response = client.models.generate_content_stream(
                model="gemini-3.5-flash",
                contents=prompt,
            )

            for chunk in response:
                if not chunk.text:
                    continue

                buffer += chunk.text

                # Try to extract complete JSON lines from buffer
                while "\n" in buffer:
                    line, buffer = buffer.split("\n", 1)
                    line = line.strip().strip(",").strip()

                    # Clean up markdown artifacts
                    if line.startswith("["):
                        line = line[1:]
                    if line.endswith("]"):
                        line = line[:-1]
                    line = line.strip().strip(",")

                    if not line.startswith("{"):
                        continue

                    try:
                        parsed = json.loads(line)
                        if "min" in parsed and "text" in parsed and "event" in parsed:
                            yield f"data: {json.dumps(parsed)}\n\n"
                            sent_count += 1
                            # Pace lines so they don't all arrive at once
                            await asyncio.sleep(0.3)
                    except json.JSONDecodeError:
                        continue

            # Process any remaining content in buffer
            if buffer.strip():
                line = buffer.strip().strip(",").strip()
                if line.startswith("["):
                    line = line[1:]
                if line.endswith("]"):
                    line = line[:-1]
                line = line.strip().strip(",")
                if line.startswith("{"):
                    try:
                        parsed = json.loads(line)
                        if "min" in parsed and "text" in parsed and "event" in parsed:
                            yield f"data: {json.dumps(parsed)}\n\n"
                            sent_count += 1
                    except json.JSONDecodeError:
                        pass

            yield "data: {\"done\": true}\n\n"

        except Exception as e:
            yield f"data: {{\"error\": \"{str(e)}\"}}\n\n"

    return StreamingResponse(
        generate_commentary(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/chat")
async def api_chat(request: ChatRequest):
    """
    General chat with the FIFAxMage agent.
    Used for free-form conversation about matches, tactics, etc.
    """
    user_id = request.user_id or f"user_{uuid.uuid4().hex[:8]}"

    try:
        response = await run_agent(user_id, request.message)
        return JSONResponse(content={
            "success": True,
            "response": response,
        })
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Chat failed: {str(e)}"
        )


# ──────────────────────────────────────────────────────────────
# Voice Command Parser
# ──────────────────────────────────────────────────────────────

class VoiceCommandRequest(BaseModel):
    transcript: str
    players_on_pitch: list = []
    bench_players: list = []
    current_formation: str = "4-3-3"
    current_style: str = "balanced"
    current_instructions: list = []


@app.post("/api/voice/command")
async def api_voice_command(request: VoiceCommandRequest):
    """
    Parse a natural language voice command into structured tactical actions
    using Gemini AI.
    """
    prompt = f"""You are a football tactical assistant parsing voice commands into structured JSON actions.

The user said: "{request.transcript}"

Current tactical state:
- Formation: {request.current_formation}
- Playing style: {request.current_style}
- Active instructions: {', '.join(request.current_instructions) if request.current_instructions else 'none'}
- Players on pitch: {', '.join(request.players_on_pitch) if request.players_on_pitch else 'unknown'}
- Bench players: {', '.join(request.bench_players) if request.bench_players else 'unknown'}

Parse the voice command into a JSON object with ONLY the fields that need to change. Valid values:

FORMATIONS: "4-3-3", "4-4-2", "3-5-2", "4-2-3-1", "5-3-2", "3-4-3", "5-4-1"
STYLES: "ultra_defensive", "defensive", "balanced", "attacking", "ultra_attacking"
INSTRUCTIONS (can toggle on/off): "high_press", "counter_attack", "possession", "long_ball", "wing_play"
SUBSTITUTIONS: Match player names to the closest available player from the lists above.

Return ONLY a valid JSON object with these possible fields (omit fields that aren't changing):
{{
  "formation": "4-4-2",
  "style": "attacking",
  "instructions_on": ["high_press"],
  "instructions_off": ["possession"],
  "substitutions": [{{"out": "Player Name", "in": "Player Name"}}],
  "feedback": "A brief, enthusiastic confirmation of what was changed (1-2 sentences, use football terminology)"
}}

IMPORTANT RULES:
- If the user says something unrelated to tactics, return: {{"feedback": "I didn't catch a tactical command. Try saying something like 'switch to 4-4-2' or 'play attacking'.", "error": true}}
- For player names, use fuzzy matching to find the closest match from the available lists.
- The "feedback" field is ALWAYS required.
- Return ONLY the JSON, no markdown, no code fences, no extra text."""

    try:
        client = genai.Client()
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
        )

        result_text = response.text.strip()
        # Clean up any markdown artifacts
        if result_text.startswith("```"):
            result_text = result_text.split("\n", 1)[1] if "\n" in result_text else result_text[3:]
        if result_text.endswith("```"):
            result_text = result_text[:-3]
        result_text = result_text.strip()

        try:
            parsed = json.loads(result_text)
        except json.JSONDecodeError:
            parsed = {
                "feedback": "I had trouble understanding that. Try saying something like 'change to 4-4-2' or 'play defensive'.",
                "error": True
            }

        return JSONResponse(content={
            "success": True,
            "actions": parsed,
            "transcript": request.transcript,
        })

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Voice command parsing failed: {str(e)}"
        )


# ──────────────────────────────────────────────────────────────
# Frontend Serving
# ──────────────────────────────────────────────────────────────

# Serve static files from frontend directory
if os.path.exists(FRONTEND_DIR):
    app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

    @app.get("/")
    async def serve_frontend():
        """Serve the main frontend page."""
        return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))

    @app.get("/{path:path}")
    async def serve_static(path: str):
        """Serve static frontend files."""
        file_path = os.path.join(FRONTEND_DIR, path)
        if os.path.exists(file_path) and os.path.isfile(file_path):
            response = FileResponse(file_path)
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
            return response
        return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))


# ──────────────────────────────────────────────────────────────
# Main Entry Point
# ──────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    print("\n⚽ FIFAxMage Server Starting...")
    print("🌐 Frontend: http://localhost:8000")
    print("📡 API Docs: http://localhost:8000/docs")
    print("🧙 What If? Tactical Simulator for 2026 World Cup\n")
    uvicorn.run(app, host="0.0.0.0", port=8000)
