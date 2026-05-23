"""
FIFAxMage — Live Soccer Data Crawl Tools

Fetches live soccer data from free public APIs and ingests into Elasticsearch.
Supports multiple sources:
  1. football-data.org (free tier — 10 requests/min)
  2. Google search fallback via the agent's GoogleSearchTool

Data is written into Elasticsearch indices for the Match Analyst agent to query.
"""

import json
import os
import re
import requests
from datetime import datetime, timedelta
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env'))

# ── Elasticsearch connection ──
ELASTIC_MCP_URL = os.environ.get("ELASTIC_MCP_URL", "")
ELASTIC_API_KEY = os.environ.get("ELASTIC_API_KEY", "")
FOOTBALL_DATA_API_KEY = os.environ.get("FOOTBALL_DATA_API_KEY", "")

# Derive ES host from MCP URL
if "kb." in ELASTIC_MCP_URL:
    ELASTIC_HOST = ELASTIC_MCP_URL.replace("/api/agent_builder/mcp", "").replace(".kb.", ".es.")
else:
    ELASTIC_HOST = ELASTIC_MCP_URL.replace("/api/agent_builder/mcp", "")

# Index names for live data
LIVE_MATCHES_INDEX = "live-matches"
LIVE_STANDINGS_INDEX = "live-standings"
LIVE_SCORERS_INDEX = "live-top-scorers"
CRAWL_LOG_INDEX = "crawl-log"

# football-data.org competition codes
COMPETITIONS = {
    "WC": "FIFA World Cup",
    "CL": "UEFA Champions League",
    "PL": "Premier League",
    "PD": "La Liga",
    "BL1": "Bundesliga",
    "SA": "Serie A",
    "FL1": "Ligue 1",
}


def _get_es_client():
    """Create an Elasticsearch client."""
    try:
        from elasticsearch import Elasticsearch
        return Elasticsearch(ELASTIC_HOST, api_key=ELASTIC_API_KEY, request_timeout=30)
    except ImportError:
        return None
    except Exception:
        return None


def _football_data_request(endpoint: str) -> dict:
    """Make a request to football-data.org API."""
    base_url = "https://api.football-data.org/v4"
    headers = {}
    if FOOTBALL_DATA_API_KEY:
        headers["X-Auth-Token"] = FOOTBALL_DATA_API_KEY

    try:
        resp = requests.get(f"{base_url}{endpoint}", headers=headers, timeout=15)
        if resp.status_code == 200:
            return resp.json()
        elif resp.status_code == 429:
            return {"error": "Rate limit exceeded. Free tier allows 10 requests/minute. Wait and retry."}
        else:
            return {"error": f"API returned status {resp.status_code}: {resp.text[:200]}"}
    except requests.RequestException as e:
        return {"error": f"Request failed: {str(e)}"}


def _ingest_to_es(index: str, doc_id: str, document: dict) -> dict:
    """Write a document to Elasticsearch."""
    es = _get_es_client()
    if not es:
        return {"error": "Elasticsearch client not available. Install: pip install elasticsearch"}

    try:
        # Create index if it doesn't exist
        if not es.indices.exists(index=index):
            es.indices.create(index=index)

        es.index(index=index, id=doc_id, document=document)
        return {"success": True, "index": index, "id": doc_id}
    except Exception as e:
        return {"error": f"ES ingestion failed: {str(e)}"}


INDEX_MAPPINGS = {
    LIVE_MATCHES_INDEX: {
        "properties": {
            "competition_code": {"type": "keyword"},
            "competition": {"type": "text", "fields": {"keyword": {"type": "keyword"}}},
            "status": {"type": "keyword"},
            "winner": {"type": "keyword"},
            "home_team": {"type": "text", "fields": {"keyword": {"type": "keyword"}}},
            "away_team": {"type": "text", "fields": {"keyword": {"type": "keyword"}}},
            "utc_date": {"type": "date"},
            "home_score": {"type": "integer"},
            "away_score": {"type": "integer"},
            "matchday": {"type": "integer"},
            "stage": {"type": "keyword"},
            "crawled_at": {"type": "date"},
        }
    },
    LIVE_STANDINGS_INDEX: {
        "properties": {
            "competition_code": {"type": "keyword"},
            "type": {"type": "keyword"},
            "group": {"type": "keyword"},
            "position": {"type": "integer"},
            "team": {"type": "text", "fields": {"keyword": {"type": "keyword"}}},
            "played": {"type": "integer"},
            "won": {"type": "integer"},
            "draw": {"type": "integer"},
            "lost": {"type": "integer"},
            "goals_for": {"type": "integer"},
            "goals_against": {"type": "integer"},
            "goal_difference": {"type": "integer"},
            "points": {"type": "integer"},
            "crawled_at": {"type": "date"},
        }
    },
    LIVE_SCORERS_INDEX: {
        "properties": {
            "competition_code": {"type": "keyword"},
            "rank": {"type": "integer"},
            "player_name": {"type": "text", "fields": {"keyword": {"type": "keyword"}}},
            "team": {"type": "text", "fields": {"keyword": {"type": "keyword"}}},
            "goals": {"type": "integer"},
            "assists": {"type": "integer"},
            "penalties": {"type": "integer"},
            "played_matches": {"type": "integer"},
            "crawled_at": {"type": "date"},
        }
    },
}


def _bulk_ingest_to_es(index: str, documents: list) -> dict:
    """Bulk write documents to Elasticsearch."""
    es = _get_es_client()
    if not es:
        return {"error": "Elasticsearch client not available"}

    try:
        if not es.indices.exists(index=index):
            mapping = INDEX_MAPPINGS.get(index)
            body = {"mappings": mapping} if mapping else {}
            es.indices.create(index=index, body=body)

        from elasticsearch.helpers import bulk
        actions = []
        for doc in documents:
            actions.append({
                "_index": index,
                "_id": doc.get("_id", None),
                "_source": {k: v for k, v in doc.items() if k != "_id"},
            })

        success, errors = bulk(es, actions, raise_on_error=False)
        return {"success": True, "indexed": success, "errors": len(errors) if errors else 0}
    except Exception as e:
        return {"error": f"Bulk ingestion failed: {str(e)}"}


# ═══════════════════════════════════════════════════════
# Agent-callable tool functions
# ═══════════════════════════════════════════════════════

def crawl_live_scores(competition: str = "WC") -> dict:
    """
    Fetch today's live/recent match scores from football-data.org and ingest into Elasticsearch.

    This crawls real match data including scores, teams, status, venue, and match events.
    Data is stored in the 'live-matches' Elasticsearch index.

    Args:
        competition: Competition code. Options: WC (World Cup), CL (Champions League),
                     PL (Premier League), PD (La Liga), BL1 (Bundesliga),
                     SA (Serie A), FL1 (Ligue 1). Default: WC.

    Returns:
        dict: Summary of crawled matches and ingestion results.
    """
    comp_name = COMPETITIONS.get(competition, competition)

    # Fetch matches for today +/- 7 days
    today = datetime.utcnow()
    date_from = (today - timedelta(days=7)).strftime("%Y-%m-%d")
    date_to = (today + timedelta(days=7)).strftime("%Y-%m-%d")

    data = _football_data_request(
        f"/competitions/{competition}/matches?dateFrom={date_from}&dateTo={date_to}"
    )

    if "error" in data:
        return data

    matches = data.get("matches", [])
    if not matches:
        return {"message": f"No matches found for {comp_name} between {date_from} and {date_to}"}

    # Structure and ingest
    docs = []
    match_summaries = []
    for m in matches:
        doc = {
            "_id": f"live_{competition}_{m.get('id', '')}",
            "source": "football-data.org",
            "competition": comp_name,
            "competition_code": competition,
            "match_id": m.get("id"),
            "matchday": m.get("matchday"),
            "stage": m.get("stage"),
            "status": m.get("status"),  # SCHEDULED, LIVE, IN_PLAY, PAUSED, FINISHED, etc.
            "utc_date": m.get("utcDate"),
            "home_team": m.get("homeTeam", {}).get("name", "Unknown"),
            "away_team": m.get("awayTeam", {}).get("name", "Unknown"),
            "home_score": m.get("score", {}).get("fullTime", {}).get("home"),
            "away_score": m.get("score", {}).get("fullTime", {}).get("away"),
            "half_time_home": m.get("score", {}).get("halfTime", {}).get("home"),
            "half_time_away": m.get("score", {}).get("halfTime", {}).get("away"),
            "winner": m.get("score", {}).get("winner"),
            "venue": m.get("venue"),
            "referees": [r.get("name") for r in m.get("referees", [])],
            "crawled_at": datetime.utcnow().isoformat(),
        }
        docs.append(doc)

        status_emoji = {
            "FINISHED": "✅", "IN_PLAY": "🔴", "PAUSED": "⏸️",
            "SCHEDULED": "📅", "TIMED": "⏰",
        }.get(m.get("status"), "❓")

        score_str = ""
        if doc["home_score"] is not None:
            score_str = f"{doc['home_score']}-{doc['away_score']}"
        else:
            score_str = "vs"

        match_summaries.append(
            f"{status_emoji} {doc['home_team']} {score_str} {doc['away_team']} "
            f"({doc['status']}, {doc.get('utc_date', '')[:10]})"
        )

    # Ingest to ES
    result = _bulk_ingest_to_es(LIVE_MATCHES_INDEX, docs)

    # Log the crawl
    _ingest_to_es(CRAWL_LOG_INDEX, f"crawl_{competition}_{today.strftime('%Y%m%d%H%M%S')}", {
        "type": "live_scores",
        "competition": comp_name,
        "matches_found": len(matches),
        "ingested": result.get("indexed", 0),
        "timestamp": today.isoformat(),
    })

    return {
        "competition": comp_name,
        "matches_found": len(matches),
        "ingestion": result,
        "matches": match_summaries,
    }


def crawl_standings(competition: str = "WC") -> dict:
    """
    Fetch current league/group standings from football-data.org and ingest into Elasticsearch.

    Retrieves the complete standings table including points, wins, draws, losses,
    goals for/against, and goal difference for each team.

    Args:
        competition: Competition code. Options: WC, CL, PL, PD, BL1, SA, FL1. Default: WC.

    Returns:
        dict: Standings data and ingestion results.
    """
    comp_name = COMPETITIONS.get(competition, competition)
    data = _football_data_request(f"/competitions/{competition}/standings")

    if "error" in data:
        return data

    standings_data = data.get("standings", [])
    if not standings_data:
        return {"message": f"No standings found for {comp_name}"}

    docs = []
    standings_summary = []

    for table in standings_data:
        group = table.get("group", table.get("stage", "Overall"))
        table_type = table.get("type", "TOTAL")

        for entry in table.get("table", []):
            team_name = entry.get("team", {}).get("name", "Unknown")
            doc = {
                "_id": f"standing_{competition}_{team_name.replace(' ', '_')}_{table_type}",
                "source": "football-data.org",
                "competition": comp_name,
                "competition_code": competition,
                "group": group,
                "type": table_type,
                "position": entry.get("position"),
                "team": team_name,
                "team_crest": entry.get("team", {}).get("crest"),
                "played": entry.get("playedGames"),
                "won": entry.get("won"),
                "draw": entry.get("draw"),
                "lost": entry.get("lost"),
                "goals_for": entry.get("goalsFor"),
                "goals_against": entry.get("goalsAgainst"),
                "goal_difference": entry.get("goalDifference"),
                "points": entry.get("points"),
                "form": entry.get("form"),
                "crawled_at": datetime.utcnow().isoformat(),
            }
            docs.append(doc)

            if table_type == "TOTAL":
                standings_summary.append(
                    f"  {entry.get('position')}. {team_name} — "
                    f"{entry.get('points')}pts (W{entry.get('won')} D{entry.get('draw')} L{entry.get('lost')}) "
                    f"GD:{entry.get('goalDifference'):+d}"
                )

    result = _bulk_ingest_to_es(LIVE_STANDINGS_INDEX, docs)

    return {
        "competition": comp_name,
        "groups": len(standings_data),
        "teams": len(docs),
        "ingestion": result,
        "standings": standings_summary,
    }


def crawl_top_scorers(competition: str = "WC") -> dict:
    """
    Fetch the top scorers for a competition from football-data.org and ingest into Elasticsearch.

    Args:
        competition: Competition code. Options: WC, CL, PL, PD, BL1, SA, FL1. Default: WC.

    Returns:
        dict: Top scorers data and ingestion results.
    """
    comp_name = COMPETITIONS.get(competition, competition)
    data = _football_data_request(f"/competitions/{competition}/scorers?limit=20")

    if "error" in data:
        return data

    scorers = data.get("scorers", [])
    if not scorers:
        return {"message": f"No scorer data found for {comp_name}"}

    docs = []
    scorer_summary = []

    for i, s in enumerate(scorers):
        player = s.get("player", {})
        team = s.get("team", {})
        doc = {
            "_id": f"scorer_{competition}_{player.get('id', i)}",
            "source": "football-data.org",
            "competition": comp_name,
            "competition_code": competition,
            "rank": i + 1,
            "player_name": player.get("name"),
            "player_nationality": player.get("nationality"),
            "player_position": player.get("position"),
            "player_dob": player.get("dateOfBirth"),
            "team": team.get("name"),
            "goals": s.get("goals", 0),
            "assists": s.get("assists", 0),
            "penalties": s.get("penalties", 0),
            "played_matches": s.get("playedMatches", 0),
            "crawled_at": datetime.utcnow().isoformat(),
        }
        docs.append(doc)
        scorer_summary.append(
            f"  {i+1}. {player.get('name')} ({team.get('name')}) — "
            f"{s.get('goals', 0)} goals, {s.get('assists', 0)} assists"
        )

    result = _bulk_ingest_to_es(LIVE_SCORERS_INDEX, docs)

    return {
        "competition": comp_name,
        "scorers_found": len(scorers),
        "ingestion": result,
        "top_scorers": scorer_summary,
    }


def crawl_match_details(match_id: int) -> dict:
    """
    Fetch detailed info for a specific live match by its football-data.org match ID,
    including head-to-head stats, and ingest into Elasticsearch.

    Args:
        match_id: The football-data.org match ID (numeric).

    Returns:
        dict: Match details and ingestion result.
    """
    data = _football_data_request(f"/matches/{match_id}")

    if "error" in data:
        return data

    home = data.get("homeTeam", {}).get("name", "Unknown")
    away = data.get("awayTeam", {}).get("name", "Unknown")
    score = data.get("score", {})

    doc = {
        "source": "football-data.org",
        "match_id": match_id,
        "competition": data.get("competition", {}).get("name"),
        "status": data.get("status"),
        "matchday": data.get("matchday"),
        "stage": data.get("stage"),
        "utc_date": data.get("utcDate"),
        "home_team": home,
        "away_team": away,
        "home_score_fulltime": score.get("fullTime", {}).get("home"),
        "away_score_fulltime": score.get("fullTime", {}).get("away"),
        "home_score_halftime": score.get("halfTime", {}).get("home"),
        "away_score_halftime": score.get("halfTime", {}).get("away"),
        "winner": score.get("winner"),
        "venue": data.get("venue"),
        "referees": [r.get("name") for r in data.get("referees", [])],
        "home_lineup": data.get("homeTeam", {}).get("lineup", []),
        "away_lineup": data.get("awayTeam", {}).get("lineup", []),
        "home_bench": data.get("homeTeam", {}).get("bench", []),
        "away_bench": data.get("awayTeam", {}).get("bench", []),
        "home_coach": data.get("homeTeam", {}).get("coach", {}).get("name"),
        "away_coach": data.get("awayTeam", {}).get("coach", {}).get("name"),
        "goals": data.get("goals", []),
        "bookings": data.get("bookings", []),
        "substitutions": data.get("substitutions", []),
        "crawled_at": datetime.utcnow().isoformat(),
    }

    result = _ingest_to_es(LIVE_MATCHES_INDEX, f"live_detail_{match_id}", doc)

    return {
        "match": f"{home} vs {away}",
        "status": data.get("status"),
        "score": f"{score.get('fullTime', {}).get('home', '?')}-{score.get('fullTime', {}).get('away', '?')}",
        "ingestion": result,
        "details": doc,
    }


def crawl_all(competition: str = "WC") -> dict:
    """
    Run a full crawl for a competition: live scores, standings, and top scorers.
    All data is ingested into Elasticsearch.

    Args:
        competition: Competition code. Options: WC, CL, PL, PD, BL1, SA, FL1. Default: WC.

    Returns:
        dict: Summary of all crawled data.
    """
    comp_name = COMPETITIONS.get(competition, competition)
    results = {
        "competition": comp_name,
        "timestamp": datetime.utcnow().isoformat(),
    }

    results["scores"] = crawl_live_scores(competition)
    results["standings"] = crawl_standings(competition)
    results["top_scorers"] = crawl_top_scorers(competition)

    return results


def ingest_custom_data(index_name: str, doc_id: str, data_json: str) -> dict:
    """
    Ingest custom structured data into Elasticsearch. Use this when you have
    parsed data from Google Search or other sources that needs to be stored.

    Args:
        index_name: The Elasticsearch index to write to (e.g., 'live-transfers', 'live-injuries').
        doc_id: A unique document ID.
        data_json: A JSON string containing the data to ingest.

    Returns:
        dict: Ingestion result.
    """
    try:
        document = json.loads(data_json)
    except json.JSONDecodeError as e:
        return {"error": f"Invalid JSON: {str(e)}"}

    document["crawled_at"] = datetime.utcnow().isoformat()
    document["source"] = "agent_crawl"

    return _ingest_to_es(index_name, doc_id, document)


def get_crawl_status() -> dict:
    """
    Check the status of recent crawls by reading the crawl-log index.

    Returns:
        dict: Recent crawl logs showing what was crawled and when.
    """
    es = _get_es_client()
    if not es:
        return {"error": "Elasticsearch client not available"}

    try:
        if not es.indices.exists(index=CRAWL_LOG_INDEX):
            return {"message": "No crawl logs found. Run a crawl first."}

        result = es.search(
            index=CRAWL_LOG_INDEX,
            body={
                "sort": [{"timestamp": {"order": "desc"}}],
                "size": 10,
            },
        )

        logs = []
        for hit in result.get("hits", {}).get("hits", []):
            src = hit["_source"]
            logs.append({
                "type": src.get("type"),
                "competition": src.get("competition"),
                "matches_found": src.get("matches_found"),
                "timestamp": src.get("timestamp"),
            })

        return {"recent_crawls": logs}
    except Exception as e:
        return {"error": f"Failed to read crawl logs: {str(e)}"}
