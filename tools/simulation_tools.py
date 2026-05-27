"""
FIFAxMage Simulation Tools

Custom ADK function tools for the What-If tactical simulator.
These tools handle match state computation and scenario simulation structuring.
"""

import json
import os

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")


def _load_matches():
    """Load match data from JSON file."""
    path = os.path.join(DATA_DIR, "matches.json")
    if not os.path.exists(path):
        return {"matches": []}
    with open(path, "r") as f:
        return json.load(f)


def _load_squads():
    """Load squad data from JSON file."""
    path = os.path.join(DATA_DIR, "squads.json")
    if not os.path.exists(path):
        return {"squads": {}}
    with open(path, "r") as f:
        return json.load(f)


def get_all_matches() -> dict:
    """
    Get a list of all available World Cup 2026 matches.

    Returns a summary of each match including teams, scores, venues, and dates.
    Use this to show the user what matches are available for tactical simulation.

    Returns:
        dict: A dictionary with a 'matches' key containing a list of match summaries.
    """
    data = _load_matches()
    summaries = []
    for m in data.get("matches", []):
        summaries.append({
            "id": m["id"],
            "group": m["group"],
            "date": m["date"],
            "venue": m["venue"],
            "home_team": m["home_team"],
            "away_team": m["away_team"],
            "home_score": m["home_score"],
            "away_score": m["away_score"],
            "home_formation": m["home_formation"],
            "away_formation": m["away_formation"],
        })
    return {"matches": summaries}


def get_match_details(match_id: str) -> dict:
    """
    Get full details for a specific match including lineups, bench, and all events.

    Args:
        match_id: The unique match identifier (e.g., 'match_1').

    Returns:
        dict: Complete match data including lineups, bench players, formations,
              styles, and minute-by-minute events. Returns an error if match not found.
    """
    data = _load_matches()
    for m in data.get("matches", []):
        if m["id"] == match_id:
            return m
    return {"error": f"Match '{match_id}' not found"}


def get_match_state_at_minute(match_id: str, minute: int) -> dict:
    """
    Compute the match state at a specific minute. This includes the current score,
    which players are on the pitch (accounting for substitutions), any cards given,
    and the current tactical setup for both teams.

    Use this to understand the match situation at the moment the fan wants to
    make their tactical changes.

    Args:
        match_id: The unique match identifier (e.g., 'match_1').
        minute: The minute to compute state for (0-120).

    Returns:
        dict: Match state including current score, players on pitch, cards,
              substitutions made, and recent events leading up to this minute.
    """
    data = _load_matches()
    match = None
    for m in data.get("matches", []):
        if m["id"] == match_id:
            match = m
            break

    if not match:
        return {"error": f"Match '{match_id}' not found"}

    # Compute score at this minute
    home_score = 0
    away_score = 0
    events_so_far = []
    subs_made = {"home": [], "away": []}
    cards = {"home": [], "away": []}
    current_home_formation = match["home_formation"]
    current_away_formation = match["away_formation"]
    current_home_style = match.get("home_style", "balanced")
    current_away_style = match.get("away_style", "balanced")

    for event in match.get("events", []):
        if event["minute"] > minute:
            break
        events_so_far.append(event)

        if event["type"] == "goal":
            if event.get("home_score") is not None:
                home_score = event["home_score"]
                away_score = event["away_score"]
            elif event.get("team") == match["home_team"]:
                home_score += 1
            else:
                away_score += 1

        elif event["type"] == "substitution":
            side = "home" if event.get("team") == match["home_team"] else "away"
            subs_made[side].append({
                "out": event.get("player_out"),
                "in": event.get("player_in"),
                "minute": event["minute"]
            })

        elif event["type"] == "yellow_card" or event["type"] == "red_card":
            side = "home" if event.get("team") == match["home_team"] else "away"
            cards[side].append({
                "player": event.get("player"),
                "type": event["type"],
                "minute": event["minute"]
            })

    # Compute current players on pitch
    home_on_pitch = [p["name"] for p in match["home_lineup"]]
    away_on_pitch = [p["name"] for p in match["away_lineup"]]

    for sub in subs_made["home"]:
        if sub["out"] in home_on_pitch:
            home_on_pitch.remove(sub["out"])
            home_on_pitch.append(sub["in"])

    for sub in subs_made["away"]:
        if sub["out"] in away_on_pitch:
            away_on_pitch.remove(sub["out"])
            away_on_pitch.append(sub["in"])

    # Available subs (bench minus already used)
    used_home_subs = [s["in"] for s in subs_made["home"]]
    used_away_subs = [s["in"] for s in subs_made["away"]]
    home_bench_available = [
        p for p in match.get("home_bench", [])
        if p["name"] not in used_home_subs
    ]
    away_bench_available = [
        p for p in match.get("away_bench", [])
        if p["name"] not in used_away_subs
    ]

    # Recent events (last 5 before this minute)
    recent = events_so_far[-5:] if len(events_so_far) > 5 else events_so_far

    return {
        "match_id": match_id,
        "minute": minute,
        "home_team": match["home_team"],
        "away_team": match["away_team"],
        "current_score": {
            "home": home_score,
            "away": away_score
        },
        "home_formation": current_home_formation,
        "away_formation": current_away_formation,
        "home_style": current_home_style,
        "away_style": current_away_style,
        "home_players_on_pitch": home_on_pitch,
        "away_players_on_pitch": away_on_pitch,
        "home_bench_available": home_bench_available,
        "away_bench_available": away_bench_available,
        "substitutions_made": subs_made,
        "cards": cards,
        "recent_events": recent,
        "total_events_so_far": len(events_so_far),
    }


def get_remaining_real_events(match_id: str, after_minute: int) -> dict:
    """
    Get all real match events that happened AFTER a given minute.
    This is used to compare the real outcome with the simulated scenario.

    Args:
        match_id: The unique match identifier.
        after_minute: Return events after this minute.

    Returns:
        dict: Real events that occurred after the specified minute, plus the final score.
    """
    data = _load_matches()
    match = None
    for m in data.get("matches", []):
        if m["id"] == match_id:
            match = m
            break

    if not match:
        return {"error": f"Match '{match_id}' not found"}

    remaining_events = [
        e for e in match.get("events", [])
        if e["minute"] > after_minute
    ]

    return {
        "match_id": match_id,
        "after_minute": after_minute,
        "remaining_events": remaining_events,
        "final_score": {
            "home": match["home_score"],
            "away": match["away_score"]
        },
        "home_team": match["home_team"],
        "away_team": match["away_team"],
    }


def get_player_details(team_name: str, player_name: str) -> dict:
    """
    Get detailed attributes for a specific player from a team's squad.

    Args:
        team_name: The team name (e.g., 'Brazil', 'England').
        player_name: The player's name.

    Returns:
        dict: Player details including position, age, club, and all attributes
              (overall, pace, shooting, passing, defending, physical).
    """
    squads = _load_squads()
    team_data = squads.get("squads", {}).get(team_name)
    if not team_data:
        return {"error": f"Team '{team_name}' not found"}

    for player in team_data.get("players", []):
        if player["name"].lower() == player_name.lower():
            return {
                "team": team_name,
                "player": player,
            }

    return {"error": f"Player '{player_name}' not found in {team_name}"}


def get_team_squad(team_name: str) -> dict:
    """
    Get the full squad for a team, including all player details and attributes.

    Args:
        team_name: The team name (e.g., 'Brazil', 'USA').

    Returns:
        dict: Full squad data including manager, confederation, and all players
              with their attributes.
    """
    squads = _load_squads()
    team_data = squads.get("squads", {}).get(team_name)
    if not team_data:
        return {"error": f"Team '{team_name}' not found"}

    return {
        "team": team_name,
        "data": team_data,
    }


def _get_player_form_summary(team_name: str, player_name: str) -> dict:
    """Helper to extract a player's aggregated recent form and last 10 match stats."""
    squads = _load_squads()
    team_data = squads.get("squads", {}).get(team_name)
    if not team_data:
        return {}
        
    for p in team_data.get("players", []):
        if p["name"].lower() == player_name.lower() or player_name.lower() in p["name"].lower():
            last_10 = p.get("last_10_matches", [])
            recent_form_rating = p.get("recent_form_rating", 7.0)
            form_mult = round(1.0 + (recent_form_rating - 7.0) * 0.08, 3)
            
            if recent_form_rating >= 7.8:
                status = "HOT STREAK (🔥)"
            elif recent_form_rating <= 6.2:
                status = "SLUMP (❄️)"
            else:
                status = "SOLID (⚡)"
                
            goals = sum(m.get("goals", 0) for m in last_10)
            assists = sum(m.get("assists", 0) for m in last_10)
            shots = sum(m.get("shots", 0) for m in last_10)
            
            pass_att = sum(m.get("passes_attempted", 0) for m in last_10)
            pass_comp = sum(m.get("passes_completed", 0) for m in last_10)
            pass_pct = round((pass_comp / pass_att * 100.0), 1) if pass_att > 0 else 0.0
            
            tack_att = sum(m.get("tackles_attempted", 0) for m in last_10)
            tack_comp = sum(m.get("tackles_completed", 0) for m in last_10)
            tack_pct = round((tack_comp / tack_att * 100.0), 1) if tack_att > 0 else 0.0
            
            saves = sum(m.get("saves", 0) for m in last_10)
            
            return {
                "name": p["name"],
                "position": p["position"],
                "overall": p["overall"],
                "recent_form_rating": recent_form_rating,
                "form_multiplier": form_mult,
                "form_status": status,
                "recent_stats_last_10_matches": {
                    "goals": goals,
                    "assists": assists,
                    "shots": shots,
                    "pass_accuracy_pct": pass_pct,
                    "tackle_success_pct": tack_pct,
                    "saves": saves
                }
            }
    return {}


def build_simulation_context(
    match_id: str,
    minute: int,
    team: str,
    new_formation: str,
    substitutions: str,
    playing_style: str,
    tactical_instructions: str,
) -> dict:
    """
    Build the complete context needed for the AI to simulate a "What If?" scenario.
    This gathers match state, player details, and structures the tactical changes
    into a format the Scenario Simulator agent can reason about.

    Call this tool to prepare everything before generating the simulation narrative.

    Args:
        match_id: The match identifier (e.g., 'match_1').
        minute: The minute at which changes are made (e.g., 65).
        team: The team making changes (e.g., 'Brazil').
        new_formation: The new formation to switch to (e.g., '3-4-3'). Use 'no_change' to keep current.
        substitutions: JSON string of substitutions, e.g., '[{"out": "Neymar", "in": "Endrick"}]'. Use '[]' for no subs.
        playing_style: The new playing style: 'ultra_defensive', 'defensive', 'balanced', 'attacking', 'ultra_attacking'. Use 'no_change' to keep current.
        tactical_instructions: Comma-separated tactical instructions, e.g., 'high_press,wing_play'. Options: high_press, counter_attack, possession, long_ball, wing_play, park_the_bus, tiki_taka. Use 'no_change' to keep current.

    Returns:
        dict: Complete simulation context including match state, player attributes
              for involved players, the tactical changes, and the real outcome
              for comparison.
    """
    # Get match state at the specified minute
    match_state = get_match_state_at_minute(match_id, minute)
    if "error" in match_state:
        return match_state

    # Get real remaining events for comparison
    real_outcome = get_remaining_real_events(match_id, minute)

    # Parse substitutions
    try:
        subs = json.loads(substitutions) if substitutions != "[]" else []
    except json.JSONDecodeError:
        subs = []

    # Get player details for substitutions
    sub_details = []
    for sub in subs:
        player_out = get_player_details(team, sub.get("out", ""))
        player_in = get_player_details(team, sub.get("in", ""))
        sub_details.append({
            "player_out": player_out.get("player", {"name": sub.get("out")}),
            "player_in": player_in.get("player", {"name": sub.get("in")}),
        })

    # Parse tactical instructions
    instructions_list = []
    if tactical_instructions and tactical_instructions != "no_change":
        instructions_list = [t.strip() for t in tactical_instructions.split(",")]

    # Minutes remaining
    minutes_remaining = 90 - minute

    # Build form and attributes summaries for all players on the pitch
    player_form_summaries = {}
    home_team = match_state.get("home_team")
    away_team = match_state.get("away_team")
    
    for p_name in match_state.get("home_players_on_pitch", []):
        summary = _get_player_form_summary(home_team, p_name)
        if summary:
            player_form_summaries[p_name] = summary
            
    for p_name in match_state.get("away_players_on_pitch", []):
        summary = _get_player_form_summary(away_team, p_name)
        if summary:
            player_form_summaries[p_name] = summary

    return {
        "simulation_request": {
            "match_id": match_id,
            "intervention_minute": minute,
            "minutes_remaining": minutes_remaining,
            "team_making_changes": team,
            "changes": {
                "new_formation": new_formation if new_formation != "no_change" else None,
                "substitutions": sub_details,
                "playing_style": playing_style if playing_style != "no_change" else None,
                "tactical_instructions": instructions_list if instructions_list else None,
            },
        },
        "match_state_at_intervention": match_state,
        "real_outcome_after_intervention": real_outcome,
        "player_form_and_attributes": player_form_summaries,
    }
