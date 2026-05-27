import json
import os
import random

DATA_DIR = os.path.dirname(__file__)
SQUADS_PATH = os.path.join(DATA_DIR, "squads.json")

# Leagues and domestic rivals
LEAGUE_MAPS = {
    "Premier League": {
        "keywords": ["nottingham", "cardiff", "crystal", "palace", "fulham", "bournemouth", 
                     "leeds", "united", "newcastle", "wolverhampton", "wolves", "liverpool", 
                     "manchester", "everton", "arsenal", "chelsea", "southampton", "west ham", "qpr"],
        "opponents": ["Chelsea", "Arsenal", "Liverpool", "Manchester City", "Manchester United", "Tottenham", "Aston Villa", "West Ham"]
    },
    "La Liga": {
        "keywords": ["real madrid", "barcelona", "valladolid", "betis", "sevilla", "atletico"],
        "opponents": ["Real Madrid", "Barcelona", "Atletico Madrid", "Real Sociedad", "Real Betis", "Sevilla", "Valencia", "Villarreal"]
    },
    "Serie A": {
        "keywords": ["juventus", "milan", "napoli", "roma", "lazio", "inter"],
        "opponents": ["Inter Milan", "AC Milan", "Juventus", "Napoli", "AS Roma", "Lazio", "Fiorentina", "Atalanta"]
    },
    "Bundesliga": {
        "keywords": ["bayern", "dortmund", "gladbach", "leverkusen", "leipzig"],
        "opponents": ["Bayern Munich", "Borussia Dortmund", "Bayer Leverkusen", "RB Leipzig", "Eintracht Frankfurt", "VfL Wolfsburg"]
    },
    "Saudi Pro League": {
        "keywords": ["hilal", "shabab", "rayyan", "wehda", "nassr", "ittihad"],
        "opponents": ["Al-Hilal", "Al-Nassr", "Al-Ittihad", "Al-Ahli", "Al-Shabab", "Al-Ettifaq"]
    }
}

DEFAULT_LEAGUE_RIVALS = ["Benfica", "FC Porto", "Ajax", "PSV Eindhoven", "Feyenoord", "Sporting CP", "Galatasaray", "Fenerbahce", "Club Brugge"]

CHAMPIONS_LEAGUE_OPPONENTS = ["Real Madrid", "Manchester City", "Bayern Munich", "PSG", "Inter Milan", "Barcelona", "Arsenal", "Borussia Dortmund", "Atletico Madrid"]

WORLD_CUP_OPPONENTS = ["Argentina", "France", "Croatia", "Morocco", "Brazil", "England", "Netherlands", "Portugal", "Spain", "Germany", "Senegal", "Japan", "USA", "Mexico"]

def get_domestic_league_and_rivals(club_name):
    club_lower = club_name.lower()
    for league, data in LEAGUE_MAPS.items():
        for keyword in data["keywords"]:
            if keyword in club_lower:
                return league, data["opponents"]
    return "Domestic League", DEFAULT_LEAGUE_RIVALS

def generate_player_match_history(player):
    pos = player.get("position", "CM").upper()
    ovr = player.get("overall", 75)
    club = player.get("club", "National Team")
    
    # Base rating is centered around overall
    base_rating = 6.2 + ((ovr - 60) / 40.0) * 1.8
    
    # Get domestic league details
    league_name, rivals = get_domestic_league_and_rivals(club)
    
    matches = []
    total_rating = 0.0
    
    # Define exactly 10 matches with mixed competitions:
    # 1-3: 2022 FIFA World Cup
    # 4-6: UEFA Champions League (or elite cup)
    # 7-10: Domestic League
    comps = [
        {"type": "world_cup", "competition": "2022 FIFA World Cup", "pool": WORLD_CUP_OPPONENTS},
        {"type": "world_cup", "competition": "2022 FIFA World Cup", "pool": WORLD_CUP_OPPONENTS},
        {"type": "world_cup", "competition": "2022 FIFA World Cup", "pool": WORLD_CUP_OPPONENTS},
        {"type": "champions_league", "competition": "UEFA Champions League", "pool": CHAMPIONS_LEAGUE_OPPONENTS},
        {"type": "champions_league", "competition": "UEFA Champions League", "pool": CHAMPIONS_LEAGUE_OPPONENTS},
        {"type": "champions_league", "competition": "UEFA Champions League", "pool": CHAMPIONS_LEAGUE_OPPONENTS},
        {"type": "league", "competition": league_name, "pool": rivals},
        {"type": "league", "competition": league_name, "pool": rivals},
        {"type": "league", "competition": league_name, "pool": rivals},
        {"type": "league", "competition": league_name, "pool": rivals},
    ]
    
    # Shuffle matches to make the timeline look natural
    random.shuffle(comps)
    
    for idx, comp in enumerate(comps):
        opponent = random.choice([o for o in comp["pool"] if o.lower() != club.lower()])
        
        # Add random variance
        match_rating = round(random.uniform(base_rating - 1.1, base_rating + 1.5), 1)
        match_rating = max(4.5, min(9.9, match_rating))
        total_rating += match_rating
        
        minutes = random.choice([90] * 8 + [random.randint(55, 89) for _ in range(2)])
        
        # Position-specific stats
        goals = 0
        assists = 0
        shots = 0
        passes_att = 0
        passes_comp = 0
        tackles_att = 0
        tackles_comp = 0
        saves = 0
        clean_sheets = 0
        
        if pos == "GK":
            saves = random.randint(1, 6)
            if match_rating >= 7.5:
                saves = random.randint(4, 8)
                clean_sheets = random.choice([0, 1, 1])
            else:
                clean_sheets = random.choice([0, 0, 1])
            passes_att = random.randint(18, 32)
            passes_comp = int(passes_att * random.uniform(0.60, 0.82))
            
        elif pos in ["CB", "LB", "RB", "LWB", "RWB"]:
            tackles_att = random.randint(2, 6)
            tackles_comp = int(tackles_att * random.uniform(0.55, 0.88))
            passes_att = random.randint(35, 65)
            passes_comp = int(passes_att * random.uniform(0.78, 0.93))
            shots = random.choice([0, 0, 0, 0, 1, 2])
            if shots > 0 and random.random() < 0.15:
                goals = 1
            if random.random() < 0.08:
                assists = 1
            clean_sheets = random.choice([0, 0, 1]) if match_rating < 7.5 else random.choice([0, 1, 1])
            
        elif pos in ["CDM", "CM", "CAM", "AM"]:
            tackles_att = random.randint(1, 4)
            tackles_comp = int(tackles_att * random.uniform(0.50, 0.80))
            passes_att = random.randint(48, 82)
            passes_comp = int(passes_att * random.uniform(0.80, 0.94))
            shots = random.randint(0, 3)
            
            goal_roll = random.random()
            if goal_roll < 0.08:
                goals = 1
            elif goal_roll < 0.10:
                goals = 2
                
            assist_roll = random.random()
            if assist_roll < 0.15:
                assists = 1
            elif assist_roll < 0.18:
                assists = 2
                
        else: # Forwards
            shots = random.randint(1, 5)
            passes_att = random.randint(20, 42)
            passes_comp = int(passes_att * random.uniform(0.68, 0.88))
            
            goal_roll = random.random()
            if goal_roll < 0.35:
                goals = 1
            elif goal_roll < 0.45:
                goals = 2
            elif goal_roll < 0.48:
                goals = 3
                
            assist_roll = random.random()
            if assist_roll < 0.25:
                assists = 1
            elif assist_roll < 0.30:
                assists = 2
                
            tackles_att = random.choice([0, 0, 1, 2])
            tackles_comp = int(tackles_att * random.uniform(0.30, 0.70))
            
        matches.append({
            "opponent": opponent,
            "rating": match_rating,
            "goals": goals,
            "assists": assists,
            "shots": shots,
            "passes_attempted": passes_att,
            "passes_completed": passes_comp,
            "tackles_attempted": tackles_att,
            "tackles_completed": tackles_comp,
            "saves": saves,
            "clean_sheets": clean_sheets,
            "minutes_played": minutes,
            "type": comp["type"],
            "competition": comp["competition"]
        })
        
    avg_rating = round(total_rating / 10.0, 2)
    return matches, avg_rating

def main():
    if not os.path.exists(SQUADS_PATH):
        print(f"❌ File not found: {SQUADS_PATH}")
        return
        
    with open(SQUADS_PATH, "r") as f:
        data = json.load(f)
        
    squads = data.get("squads", {})
    player_count = 0
    
    for team_name, team_data in squads.items():
        print(f"Enriching team with mixed competitions: {team_name}...")
        for player in team_data.get("players", []):
            matches, avg_rating = generate_player_match_history(player)
            player["last_10_matches"] = matches
            player["recent_form_rating"] = avg_rating
            player_count += 1
            
    with open(SQUADS_PATH, "w") as f:
        json.dump(data, f, indent=2)
        
    print(f"✅ Enriched {player_count} players with realistic World Cup & Domestic League statistics successfully!")

if __name__ == "__main__":
    main()
