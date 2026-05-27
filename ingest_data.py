"""
FIFAxMage — Elasticsearch Data Ingestion Script

Loads match data and squad data from local JSON files
into Elasticsearch indices for the agent to query via MCP.

Usage:
    python ingest_data.py

Requires ELASTIC_MCP_URL and ELASTIC_API_KEY in .env file.
"""

import json
import os
import sys
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '.env'))

# Parse Elastic connection from MCP URL
ELASTIC_MCP_URL = os.environ.get("ELASTIC_MCP_URL", "")
ELASTIC_API_KEY = os.environ.get("ELASTIC_API_KEY", "")

# Extract Elastic host from MCP URL
# MCP URL format: https://<deployment>.kb.<region>.gcp.elastic.cloud/api/agent_builder/mcp
# Elastic URL format: https://<deployment>.es.<region>.gcp.elastic.cloud:443
if "kb." in ELASTIC_MCP_URL:
    elastic_host = ELASTIC_MCP_URL.replace("/api/agent_builder/mcp", "").replace(".kb.", ".es.")
else:
    elastic_host = ELASTIC_MCP_URL.replace("/api/agent_builder/mcp", "")

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")

# Index names
MATCHES_INDEX = "worldcup-matches"
SQUADS_INDEX = "worldcup-squads"


def load_json(filename):
    """Load a JSON file from the data directory."""
    filepath = os.path.join(DATA_DIR, filename)
    if not os.path.exists(filepath):
        print(f"❌ File not found: {filepath}")
        sys.exit(1)
    with open(filepath, "r") as f:
        return json.load(f)


def create_index(es, index_name, mappings=None):
    """Create an Elasticsearch index, deleting it first if it exists."""
    if es.indices.exists(index=index_name):
        print(f"  🗑️  Deleting existing index: {index_name}")
        es.indices.delete(index=index_name)

    body = {}
    if mappings:
        body["mappings"] = mappings

    es.indices.create(index=index_name, body=body)
    print(f"  ✅ Created index: {index_name}")


def ingest_matches(es):
    """Ingest match data into Elasticsearch."""
    print("\n⚽ Ingesting match data...")
    data = load_json("matches.json")
    matches = data.get("matches", [])

    create_index(es, MATCHES_INDEX, {
        "properties": {
            "id": {"type": "keyword"},
            "group": {"type": "keyword"},
            "date": {"type": "date"},
            "venue": {"type": "text"},
            "home_team": {"type": "keyword"},
            "away_team": {"type": "keyword"},
            "home_score": {"type": "integer"},
            "away_score": {"type": "integer"},
            "home_formation": {"type": "keyword"},
            "away_formation": {"type": "keyword"},
            "home_style": {"type": "keyword"},
            "away_style": {"type": "keyword"},
            "events": {"type": "nested"},
        }
    })

    for match in matches:
        es.index(
            index=MATCHES_INDEX,
            id=match["id"],
            document=match,
        )
        print(f"  📄 Indexed: {match['home_team']} vs {match['away_team']} ({match['id']})")

    print(f"  ✅ Ingested {len(matches)} matches")


def ingest_squads(es):
    """Ingest squad data into Elasticsearch."""
    print("\n🏟️  Ingesting squad data...")
    data = load_json("squads.json")
    squads = data.get("squads", {})

    create_index(es, SQUADS_INDEX, {
        "properties": {
            "team_name": {"type": "keyword"},
            "country": {"type": "text"},
            "flag": {"type": "keyword"},
            "confederation": {"type": "keyword"},
            "manager": {"type": "text"},
            "players": {
                "type": "nested",
                "properties": {
                    "name": {"type": "text"},
                    "number": {"type": "integer"},
                    "position": {"type": "keyword"},
                    "age": {"type": "integer"},
                    "club": {"type": "text"},
                    "overall": {"type": "integer"},
                    "pace": {"type": "integer"},
                    "shooting": {"type": "integer"},
                    "passing": {"type": "integer"},
                    "defending": {"type": "integer"},
                    "physical": {"type": "integer"},
                    "recent_form_rating": {"type": "float"},
                    "last_10_matches": {
                        "type": "nested",
                        "properties": {
                            "opponent": {"type": "keyword"},
                            "rating": {"type": "float"},
                            "goals": {"type": "integer"},
                            "assists": {"type": "integer"},
                            "shots": {"type": "integer"},
                            "passes_attempted": {"type": "integer"},
                            "passes_completed": {"type": "integer"},
                            "tackles_attempted": {"type": "integer"},
                            "tackles_completed": {"type": "integer"},
                            "saves": {"type": "integer"},
                            "clean_sheets": {"type": "integer"},
                            "minutes_played": {"type": "integer"}
                        }
                    }
                }
            }
        }
    })

    for team_name, team_data in squads.items():
        doc = {
            "team_name": team_name,
            **team_data,
        }
        es.index(
            index=SQUADS_INDEX,
            id=team_name.lower().replace(" ", "_"),
            document=doc,
        )
        print(f"  📄 Indexed: {team_name} ({len(team_data.get('players', []))} players)")

    print(f"  ✅ Ingested {len(squads)} team squads")


def main():
    print("=" * 60)
    print("⚽ FIFAxMage — Elasticsearch Data Ingestion")
    print("=" * 60)

    try:
        from elasticsearch import Elasticsearch
    except ImportError:
        print("❌ elasticsearch package not installed. Run: pip install elasticsearch")
        sys.exit(1)

    print(f"\n🔗 Connecting to: {elastic_host}")

    try:
        es = Elasticsearch(
            elastic_host,
            api_key=ELASTIC_API_KEY,
            request_timeout=30,
        )

        # Test connection
        info = es.info()
        print(f"  ✅ Connected to Elasticsearch {info.get('version', {}).get('number', 'unknown')}")

    except Exception as e:
        print(f"❌ Failed to connect to Elasticsearch: {e}")
        print("\n💡 The agent can still work with local JSON data files.")
        print("   The Elastic MCP tools won't have indexed data, but")
        print("   the custom tools read directly from data/*.json files.")
        sys.exit(1)

    # Ingest data
    ingest_matches(es)
    ingest_squads(es)

    print("\n" + "=" * 60)
    print("✅ Data ingestion complete!")
    print("=" * 60)
    print("\nYour agent can now query this data via Elastic MCP tools:")
    print(f"  - {MATCHES_INDEX}: {len(load_json('matches.json').get('matches', []))} matches")
    print(f"  - {SQUADS_INDEX}: {len(load_json('squads.json').get('squads', {}))} teams")
    print("\nRun the server: python server.py")


if __name__ == "__main__":
    main()
