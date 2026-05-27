/* =====================================================
   FIFAxMage — Main Application Logic
   ===================================================== */

const App = (() => {
  const API_BASE = '';

  // State
  let matches = [];
  let selectedMatch = null;
  let matchState = null;
  let selectedTeamSide = 'home';
  let subCount = 1;
  let activeCompetition = 'WC2026';  // 'WC2026' = local data, others = live from ES
  let liveCompetitions = [];

  // Pause/Resume simulation state
  let simAnimFrameId = null;
  let isPaused = false;
  let pausedMinute = 0;

  let initialSimulationStartMinute = 0;
  let simulationSegments = [];
  let simStartTime = 0;
  let simTotalDuration = 12000;
  let simStartMinute = 0;
  let currentSimApiPromise = null;
  let simSpeedFactor = 150; // default speed multiplier: 150x
  let currentSimSeconds = 0;
  let lastTickTime = 0;
  let shownCount = 0;
  let usingFallback = false;
  let fallbackIndex = 0;
  let warmupTimerId = null;

  let telemetryIntervalId = null;

  // Team colors
  const TEAM_COLORS = {
    'USA':          { primary: '#002868', alt: '#BF0A30' },
    'Mexico':       { primary: '#006847', alt: '#CE1126' },
    'South Africa': { primary: '#007749', alt: '#FFB81C' },
    'Paraguay':     { primary: '#DA121A', alt: '#0038A8' },
    'Brazil':       { primary: '#FFDF00', alt: '#009739' },
    'Morocco':      { primary: '#006233', alt: '#C1272D' },
    'Netherlands':  { primary: '#FF6600', alt: '#FFFFFF' },
    'Japan':        { primary: '#002868', alt: '#BC002D' },
    'Spain':        { primary: '#AA151B', alt: '#F1BF00' },
    'Cape Verde':   { primary: '#003893', alt: '#CF2027' },
    'France':       { primary: '#002395', alt: '#EF4135' },
    'Senegal':      { primary: '#00853F', alt: '#FDEF42' },
    'Argentina':    { primary: '#75AADB', alt: '#FFFFFF' },
    'Algeria':      { primary: '#006233', alt: '#FFFFFF' },
    'England':      { primary: '#FFFFFF', alt: '#CF081F' },
    'Croatia':      { primary: '#FF0000', alt: '#171796' },
  };

  const TEAM_FLAGS = {
    'USA': '\u{1F1FA}\u{1F1F8}', 'Mexico': '\u{1F1F2}\u{1F1FD}',
    'South Africa': '\u{1F1FF}\u{1F1E6}', 'Paraguay': '\u{1F1F5}\u{1F1FE}',
    'Brazil': '\u{1F1E7}\u{1F1F7}', 'Morocco': '\u{1F1F2}\u{1F1E6}',
    'Netherlands': '\u{1F1F3}\u{1F1F1}', 'Japan': '\u{1F1EF}\u{1F1F5}',
    'Spain': '\u{1F1EA}\u{1F1F8}', 'Cape Verde': '\u{1F1E8}\u{1F1FB}',
    'France': '\u{1F1EB}\u{1F1F7}', 'Senegal': '\u{1F1F8}\u{1F1F3}',
    'Argentina': '\u{1F1E6}\u{1F1F7}', 'Algeria': '\u{1F1E9}\u{1F1FF}',
    'England': '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}',
    'Croatia': '\u{1F1ED}\u{1F1F7}',
  };

  const STYLE_LABELS = [
    'Ultra Defensive', 'Defensive', 'Balanced', 'Attacking', 'Ultra Attacking'
  ];

  // DOM refs
  const $ = (id) => document.getElementById(id);

  // Competition metadata (strictly limited to World Cup)
  const COMP_META = {
    WC2026: { name: 'World Cup 2026', icon: '🏆', local: true },
    WC:     { name: 'World Cup', icon: '🌍' },
  };

  // ── Init ──
  async function init() {
    initParticles();
    await loadLiveCompetitions();
    renderCompetitionPills();
    await loadMatches();
    bindEvents();
    initScrollReveal();
    initCardTilt();
    initButtonRipple();
    VoiceControl.init();
  }

  // ── Load available live competitions from ES ──
  async function loadLiveCompetitions() {
    try {
      const res = await fetch(`${API_BASE}/api/live/competitions`);
      const data = await res.json();
      // Keep only 'WC' (World Cup) live data from Elasticsearch
      liveCompetitions = (data.competitions || []).filter(comp => comp.code === 'WC');
    } catch (err) {
      console.log('No live competitions available:', err);
      liveCompetitions = [];
    }
  }

  // ── Render competition pills ──
  function renderCompetitionPills() {
    const container = $('competition-pills');
    container.innerHTML = '';

    // WC2026 pill (always present — local data)
    const wc2026 = document.createElement('button');
    wc2026.className = `comp-pill ${activeCompetition === 'WC2026' ? 'active' : ''}`;
    wc2026.dataset.comp = 'WC2026';
    wc2026.innerHTML = `<span class="comp-pill-icon">🏆</span> World Cup 2026`;
    wc2026.addEventListener('click', () => switchCompetition('WC2026'));
    container.appendChild(wc2026);

    // Live competition pills from ES
    liveCompetitions.forEach((comp) => {
      const meta = COMP_META[comp.code] || { name: comp.name, icon: '⚽' };
      const pill = document.createElement('button');
      pill.className = `comp-pill ${activeCompetition === comp.code ? 'active' : ''}`;
      pill.dataset.comp = comp.code;
      pill.innerHTML = `
        <span class="comp-pill-icon">${meta.icon}</span> ${meta.name}
        <span class="pill-count">${comp.match_count}</span>
      `;
      pill.addEventListener('click', () => switchCompetition(comp.code));
      container.appendChild(pill);
    });
  }

  // ── Switch competition ──
  async function switchCompetition(code) {
    activeCompetition = code;
    renderCompetitionPills();
    await loadMatches();
  }

  // ── Load matches ──
  async function loadMatches() {
    const grid = $('match-grid');
    grid.innerHTML = '<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>';

    try {
      if (activeCompetition === 'WC2026') {
        // Local World Cup 2026 data
        const res = await fetch(`${API_BASE}/api/matches`);
        const data = await res.json();
        matches = data.matches || [];
        renderMatchGrid();
        $('live-extra').classList.add('hidden');
      } else {
        // Live data from Elasticsearch
        const res = await fetch(`${API_BASE}/api/live/matches/${activeCompetition}`);
        const data = await res.json();
        matches = data.matches || [];
        renderLiveMatchGrid();
        await loadLiveExtra();
      }
    } catch (err) {
      console.error('Failed to load matches:', err);
      grid.innerHTML = '<p style="color:var(--accent-red)">Failed to load matches. Is the server running?</p>';
    }
  }

  // ── Load standings + scorers for live competition ──
  async function loadLiveExtra() {
    const extraSection = $('live-extra');
    extraSection.classList.remove('hidden');

    // Standings
    try {
      const res = await fetch(`${API_BASE}/api/live/standings/${activeCompetition}`);
      const data = await res.json();
      renderStandings(data.standings || []);
    } catch (err) {
      $('standings-table').innerHTML = '<p style="color:var(--text-muted)">No standings data</p>';
    }

    // Scorers
    try {
      const res = await fetch(`${API_BASE}/api/live/scorers/${activeCompetition}`);
      const data = await res.json();
      renderScorers(data.scorers || []);
    } catch (err) {
      $('scorers-list').innerHTML = '<p style="color:var(--text-muted)">No scorer data</p>';
    }
  }

  // ── Render standings table ──
  function renderStandings(standings) {
    const container = $('standings-table');
    if (!standings.length) {
      container.innerHTML = '<p style="color:var(--text-muted)">No standings available. Hit "Refresh Live" to crawl.</p>';
      return;
    }

    let html = `<table>
      <thead><tr>
        <th class="num">#</th><th>Team</th>
        <th class="num">P</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>
        <th class="num">GF</th><th class="num">GA</th><th class="num">GD</th><th class="num">Pts</th>
      </tr></thead><tbody>`;

    standings.forEach((s) => {
      const gd = s.goal_difference >= 0 ? `+${s.goal_difference}` : s.goal_difference;
      html += `<tr>
        <td class="num pos-cell"><div class="pos-indicator">${s.position}</div></td>
        <td class="team-cell">${s.team}</td>
        <td class="num">${s.played}</td><td class="num">${s.won}</td>
        <td class="num">${s.draw}</td><td class="num">${s.lost}</td>
        <td class="num">${s.goals_for}</td><td class="num">${s.goals_against}</td>
        <td class="num">${gd}</td><td class="pts-cell">${s.points}</td>
      </tr>`;
    });

    html += '</tbody></table>';
    container.innerHTML = html;
  }

  // ── Render top scorers ──
  function renderScorers(scorers) {
    const container = $('scorers-list');
    if (!scorers.length) {
      container.innerHTML = '<p style="color:var(--text-muted)">No scorer data available. Hit "Refresh Live" to crawl.</p>';
      return;
    }

    container.innerHTML = '';
    scorers.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'scorer-row';
      
      const rankClass = s.rank <= 3 ? `top-${s.rank}` : '';
      
      row.innerHTML = `
        <span class="scorer-rank ${rankClass}">${s.rank}</span>
        <div class="scorer-info">
          <div class="scorer-name">${s.player_name}</div>
          <div class="scorer-team">${s.team}</div>
        </div>
        <div class="scorer-stats">
          <span class="stat-goals">${s.goals} Goals</span>
          <span class="stat-assists">${s.assists ?? 0} Ast</span>
        </div>
      `;
      container.appendChild(row);
    });
  }

  // ── Render live match cards (from ES) ──
  function renderLiveMatchGrid() {
    const grid = $('match-grid');
    grid.innerHTML = '';

    if (!matches.length) {
      grid.innerHTML = '<p style="color:var(--text-muted)">No matches found. Hit "Refresh Live" to crawl this competition.</p>';
      return;
    }

    // Sort: live first, then by date descending
    const sorted = [...matches].sort((a, b) => {
      const statusOrder = { IN_PLAY: 0, PAUSED: 1, LIVE: 2, TIMED: 3, SCHEDULED: 4, FINISHED: 5 };
      const oa = statusOrder[a.status] ?? 9;
      const ob = statusOrder[b.status] ?? 9;
      if (oa !== ob) return oa - ob;
      return (b.utc_date || '').localeCompare(a.utc_date || '');
    });

    sorted.forEach((m) => {
      const card = document.createElement('div');
      card.className = 'match-card';

      const statusClass = ['IN_PLAY', 'PAUSED', 'LIVE'].includes(m.status) ? 'status-live'
        : m.status === 'FINISHED' ? 'status-finished' : 'status-scheduled';

      const statusLabel = m.status === 'IN_PLAY' ? 'LIVE' : m.status;
      const score = m.home_score != null ? `${m.home_score} - ${m.away_score}` : 'vs';
      const matchDate = m.utc_date ? formatDate(m.utc_date.split('T')[0]) : '';
      
      const homeFlag = TEAM_FLAGS[m.home_team] || '🏳️';
      const awayFlag = TEAM_FLAGS[m.away_team] || '🏳️';

      card.innerHTML = `
        <div class="match-card-top">
          <span class="match-status ${statusClass}">${statusLabel}</span>
          <span class="match-date">${matchDate}</span>
        </div>
        <div class="match-teams">
          <div class="team-info">
            <div class="flag-wrapper">
              <span class="team-flag">${homeFlag}</span>
            </div>
            <span class="team-name" title="${m.home_team}">${m.home_team}</span>
          </div>
          
          <div class="vs-badge">
            <span class="match-score">${score}</span>
            <span class="vs-text">VS</span>
          </div>
          
          <div class="team-info">
            <div class="flag-wrapper">
              <span class="team-flag">${awayFlag}</span>
            </div>
            <span class="team-name" title="${m.away_team}">${m.away_team}</span>
          </div>
        </div>
        <div class="match-venue">${m.venue || m.competition || ''}</div>
      `;
      grid.appendChild(card);
    });
  }

  // ── Render match cards ──
  function renderMatchGrid() {
    const grid = $('match-grid');
    grid.innerHTML = '';

    matches.forEach((m, idx) => {
      const homeFlag = TEAM_FLAGS[m.home_team] || '🏳️';
      const awayFlag = TEAM_FLAGS[m.away_team] || '🏳️';

      const card = document.createElement('div');
      card.className = `match-card reveal stagger-${Math.min(idx, 8)}`;
      card.dataset.matchId = m.id;
      card.innerHTML = `
        <div class="card-shine"></div>
        <div class="match-card-top">
          <span class="match-group">Group ${m.group}</span>
          <span class="match-date">${formatDate(m.date)}</span>
        </div>
        <div class="match-teams">
          <div class="team-info">
            <div class="flag-wrapper">
              <span class="team-flag">${homeFlag}</span>
            </div>
            <span class="team-name" title="${m.home_team}">${m.home_team}</span>
          </div>

          <div class="vs-badge">
            <span class="match-score">${m.home_score} - ${m.away_score}</span>
            <span class="vs-text">VS</span>
          </div>

          <div class="team-info">
            <div class="flag-wrapper">
              <span class="team-flag">${awayFlag}</span>
            </div>
            <span class="team-name" title="${m.away_team}">${m.away_team}</span>
          </div>
        </div>
        <div class="match-venue">${m.venue}</div>
        <div class="match-card-cta">SIMULATE MATCH</div>
      `;
      card.addEventListener('click', () => selectMatch(m.id));
      grid.appendChild(card);
    });
  }

  // ── Select match ──
  async function selectMatch(matchId) {
    try {
      const res = await fetch(`${API_BASE}/api/matches/${matchId}`);
      selectedMatch = await res.json();
    } catch (err) {
      console.error('Failed to load match details:', err);
      return;
    }

    switchSection('tactical-board', ['competition-section', 'results-section']);

    const mic = $('voice-mic-btn');
    if (mic) mic.classList.remove('hidden');

    $('tactical-match-title').textContent =
      `${selectedMatch.home_team} ${selectedMatch.home_score}-${selectedMatch.away_score} ${selectedMatch.away_team}`;

    selectedTeamSide = 'home';
    subCount = 1;

    renderTeamTabs();
    initPitch();
    resetControls();
    updateMatchState(0);
    $('tactical-board').scrollIntoView({ behavior: 'smooth' });
  }

  // ── Team tabs ──
  function renderTeamTabs() {
    const container = $('team-selector-tabs');
    container.innerHTML = '';

    ['home', 'away'].forEach((side) => {
      const team = selectedMatch[`${side}_team`];
      const btn = document.createElement('button');
      btn.className = `team-tab ${side === selectedTeamSide ? 'active' : ''}`;
      btn.textContent = team;
      btn.addEventListener('click', () => {
        selectedTeamSide = side;
        renderTeamTabs();
        resetControls();
        const minute = parseInt($('minute-slider').value, 10);
        updateMatchState(minute);
        renderPitchFormation();
      });
      container.appendChild(btn);
    });
  }

  // ── Pitch ──
  function initPitch() {
    PitchRenderer.init('pitch-svg-container');
    PitchRenderer.registerOnPlayerClick((index) => {
      const lineup = selectedMatch[`${selectedTeamSide}_lineup`];
      if (lineup && lineup[index]) {
        showPlayerFormCard(lineup[index].name);
      }
    });
    renderPitchFormation();
  }

  function renderPitchFormation() {
    const formation = $('formation-select').value;
    const lineup = selectedMatch[`${selectedTeamSide}_lineup`];
    const team = selectedMatch[`${selectedTeamSide}_team`];
    const colors = TEAM_COLORS[team] || { primary: '#42a5f5', alt: '#ff9800' };

    PitchRenderer.renderFormation(formation, lineup, colors.primary, colors.alt);
    $('current-formation-badge').textContent = formation;
  }

  // ── Controls ──
  function resetControls() {
    const formation = selectedMatch[`${selectedTeamSide}_formation`];
    $('formation-select').value = formation;
    $('current-formation-badge').textContent = formation;

    $('style-slider').value = 50;
    $('style-value-label').textContent = 'Balanced';

    document.querySelectorAll('.tactics-grid input[type="checkbox"]').forEach((cb) => {
      cb.checked = false;
    });

    // Reset substitutions
    const subsContainer = $('substitutions-container');
    subsContainer.innerHTML = '';
    subCount = 0;
    addSubstitutionRow();
  }

  // ── Minute slider / match state ──
  async function updateMatchState(minute) {
    $('minute-value').textContent = `${minute}'`;

    if (!selectedMatch) return;

    try {
      const res = await fetch(`${API_BASE}/api/matches/${selectedMatch.id}/state/${minute}`);
      matchState = await res.json();
      renderMatchStatePanel();
      populateSubSelects();
    } catch (err) {
      console.error('Failed to load match state:', err);
    }
  }

  function renderMatchStatePanel() {
    if (!matchState) return;

    const stateEl = $('match-state');
    const { current_score, home_team, away_team, recent_events } = matchState;

    let html = `<div class="state-score">${home_team} ${current_score.home} - ${current_score.away} ${away_team}</div>`;

    if (recent_events && recent_events.length > 0) {
      recent_events.forEach((e) => {
        const icon = getEventIcon(e.type);
        html += `<div class="event-item">${icon} <strong>${e.minute}'</strong> ${e.description || e.type}</div>`;
      });
    }

    stateEl.innerHTML = html;
  }

  // ── Substitution rows ──
  function addSubstitutionRow() {
    if (subCount >= 5) return;
    subCount++;

    const container = $('substitutions-container');
    const row = document.createElement('div');
    row.className = 'sub-row';
    row.innerHTML = `
      <div class="sub-field">
        <label>OUT</label>
        <select id="sub-out-${subCount}" class="styled-select sub-select"><option value="">-- Select --</option></select>
      </div>
      <span class="sub-arrow">→</span>
      <div class="sub-field">
        <label>IN</label>
        <select id="sub-in-${subCount}" class="styled-select sub-select"><option value="">-- Select --</option></select>
      </div>
    `;
    container.appendChild(row);
    populateSubSelects();
  }

  function populateSubSelects() {
    if (!matchState) return;

    const side = selectedTeamSide;
    const onPitch = matchState[`${side}_players_on_pitch`] || [];
    const bench = matchState[`${side}_bench_available`] || [];

    for (let i = 1; i <= subCount; i++) {
      const outSel = $(`sub-out-${i}`);
      const inSel = $(`sub-in-${i}`);
      if (!outSel || !inSel) continue;

      const prevOut = outSel.value;
      const prevIn = inSel.value;

      outSel.innerHTML = '<option value="">-- Select --</option>';
      onPitch.forEach((name) => {
        outSel.innerHTML += `<option value="${name}">${name}</option>`;
      });
      if (prevOut) outSel.value = prevOut;

      inSel.innerHTML = '<option value="">-- Select --</option>';
      bench.forEach((p) => {
        const name = p.name || p;
        inSel.innerHTML += `<option value="${name}">${name}</option>`;
      });
      if (prevIn) inSel.value = prevIn;
    }
  }

  // ── Gather tactical changes ──
  function gatherChanges() {
    const formation = $('formation-select').value;
    const origFormation = selectedMatch[`${selectedTeamSide}_formation`];

    const subs = [];
    for (let i = 1; i <= subCount; i++) {
      const out = $(`sub-out-${i}`)?.value;
      const inp = $(`sub-in-${i}`)?.value;
      if (out && inp) subs.push({ out, in: inp });
    }

    const styleVal = parseInt($('style-slider').value, 10);
    let style = 'balanced';
    if (styleVal <= 12) style = 'ultra_defensive';
    else if (styleVal <= 37) style = 'defensive';
    else if (styleVal <= 62) style = 'balanced';
    else if (styleVal <= 87) style = 'attacking';
    else style = 'ultra_attacking';

    const instructions = [];
    document.querySelectorAll('.tactics-grid input:checked').forEach((cb) => {
      instructions.push(cb.value);
    });

    return {
      formation: formation !== origFormation ? formation : undefined,
      substitutions: subs.length > 0 ? subs : undefined,
      style: style !== 'balanced' ? style : undefined,
      instructions: instructions.length > 0 ? instructions : undefined,
    };
  }

  // ── Fallback Commentary Lines (used if AI stream fails) ──
  const FALLBACK_COMMENTS = [
    { min: 0,  text: '⚡ Kick-off! The simulation begins…',              event: 'kickoff' },
    { min: 5,  text: '🔄 Teams adjusting to the new tactical setup…',    event: 'settle' },
    { min: 10, text: '📐 Formation is settling in, players finding space', event: 'settle' },
    { min: 18, text: '⚽ First real chance of the match!',                event: 'chance' },
    { min: 25, text: '🎯 Pressing triggers a turnover in the final third', event: 'press' },
    { min: 32, text: '🔥 Intensity building as both sides create chances', event: 'intensity' },
    { min: 40, text: '⏱️ Approaching half-time, tension on the pitch',   event: 'nerves' },
    { min: 45, text: '📋 Half-time! Managers making tactical adjustments', event: 'halftime' },
    { min: 52, text: '🏃 Second half underway — fresh energy from both sides', event: 'secondhalf' },
    { min: 60, text: '🔄 Substitutions are making an impact',            event: 'subs' },
    { min: 70, text: '💪 Late push — all-out attack incoming',           event: 'attack' },
    { min: 80, text: '⏰ Final 10 minutes — nerves are shredding',       event: 'nerves' },
    { min: 88, text: '🔚 Stoppage time approaching, last-gasp drama…',  event: 'stoppage' },
    { min: 93, text: '🏁 Full time! Computing final result…',            event: 'fulltime' },
  ];

  // Active commentary stream controller (for aborting on stop/pause)
  let commentaryAbortController = null;
  let commentaryLines = [];       // AI-generated lines received so far
  let commentaryStreamDone = false;

  // Live simulation score tracking
  let simHomeScore = 0;
  let simAwayScore = 0;
  let simulatedPlaybackEvents = [];

  // Start AI commentary stream in the background
  function startCommentaryStream(minute, changes, targetScore) {
    commentaryLines = [];
    commentaryStreamDone = false;
    commentaryAbortController = new AbortController();

    const body = {
      match_id: selectedMatch.id,
      team: selectedMatch[`${selectedTeamSide}_team`],
      minute,
      changes,
      home_team: selectedMatch.home_team,
      away_team: selectedMatch.away_team,
      home_score: (minute === 0) ? 0 : ((matchState && matchState.current_score) ? matchState.current_score.home : 0),
      away_score: (minute === 0) ? 0 : ((matchState && matchState.current_score) ? matchState.current_score.away : 0),
      target_home_score: targetScore ? targetScore.home : null,
      target_away_score: targetScore ? targetScore.away : null,
    };

    fetch(`${API_BASE}/api/commentary/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: commentaryAbortController.signal,
    })
      .then(response => {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        function readChunk() {
          reader.read().then(({ done, value }) => {
            if (done) {
              commentaryStreamDone = true;
              return;
            }

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // keep incomplete line in buffer

            for (const line of lines) {
              if (!line.startsWith('data: ')) continue;
              const jsonStr = line.slice(6).trim();
              if (!jsonStr) continue;

              try {
                const data = JSON.parse(jsonStr);
                if (data.done) {
                  commentaryStreamDone = true;
                  return;
                }
                if (data.error) {
                  console.warn('Commentary stream error:', data.error);
                  commentaryStreamDone = true;
                  return;
                }
                if (data.min != null && data.text && data.event) {
                  const minStartSec = data.min * 60;
                  let lastAssignedSec = minute * 60;
                  if (commentaryLines.length > 0) {
                    lastAssignedSec = commentaryLines[commentaryLines.length - 1].gameSecond;
                  }
                  let targetSec = minStartSec + Math.floor(Math.random() * 45) + 5; // e.g. between :05 and :50
                  if (targetSec <= lastAssignedSec) {
                    targetSec = lastAssignedSec + 1;
                  }
                  data.gameSecond = Math.min(targetSec, minStartSec + 59);
                  commentaryLines.push(data);
                }
              } catch (e) { /* skip malformed */ }
            }

            readChunk();
          }).catch(() => {
            commentaryStreamDone = true;
          });
        }

        readChunk();
      })
      .catch(() => {
        commentaryStreamDone = true;
      });
  }

  function stopCommentaryStream() {
    if (commentaryAbortController) {
      commentaryAbortController.abort();
      commentaryAbortController = null;
    }
  }

  function startSimOverlay(minute, isResume = false) {
    const overlay = $('sim-overlay');
    overlay.classList.remove('hidden');
    overlay.classList.remove('paused');
    isPaused = false;

    const mic = $('voice-mic-btn');
    if (mic) mic.classList.add('hidden');


    // Hide strategy editor, show live panels and pause button
    $('sim-strategy-editor').classList.add('hidden');
    $('sim-action-card').classList.remove('hidden');
    $('sim-commentary-container').classList.remove('hidden');
    $('sim-pause-btn').style.display = '';

    // Set team names
    $('sim-home-name').textContent = selectedMatch.home_team;
    $('sim-away-name').textContent = selectedMatch.away_team;

    if (!isResume) {
      $('sim-progress-fill').style.width = '0%';
      $('sim-minute-display').textContent = `${minute.toString().padStart(2, '0')}:00`;
      startSimulatingTelemetry(false);
      simulationSegments = [];
      
      // Initialize live score based on starting minute (0-0 for minute 0, or current score at minute M)
      simHomeScore = (minute === 0) ? 0 : ((matchState && matchState.current_score) ? matchState.current_score.home : 0);
      simAwayScore = (minute === 0) ? 0 : ((matchState && matchState.current_score) ? matchState.current_score.away : 0);
      $('sim-live-score').textContent = `${simHomeScore} - ${simAwayScore}`;
    } else {
      startSimulatingTelemetry(true);
    }

    // Synchronize speed selector buttons active states
    document.querySelectorAll('.sim-speed-btn').forEach(btn => {
      const speed = parseInt(btn.getAttribute('data-speed'), 10);
      if (speed === simSpeedFactor) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Get current formation + lineup
    const formation = isResume ? $('sim-formation-select').value : $('formation-select').value;
    const lineup = selectedMatch[`${selectedTeamSide}_lineup`];
    const teamName = selectedMatch[`${selectedTeamSide}_team`];
    const colors = TEAM_COLORS[teamName] || { primary: '#42a5f5', alt: '#ff9800' };

    // Start animated pitch instantly
    PitchRenderer.startSimAnimation(
      'sim-pitch-container',
      formation,
      lineup,
      colors.primary,
      colors.alt,
    );
  }

  function runSimPlayback(minute, targetScore, isResume = false) {
    if (isPaused) return;

    if (telemetryIntervalId) {
      clearInterval(telemetryIntervalId);
      telemetryIntervalId = null;
    }

    // Clear "AI is analysing..."
    $('sim-commentary').innerHTML = '';

    if (!isResume) {
      addSimComment('⚡ Kick-off! The simulation begins…');
    } else {
      addSimComment(`🔄 Strategy changed at ${minute}' — simulation resuming…`);
    }
    PitchRenderer.triggerSimEvent('kickoff');

    // Start AI commentary stream in the background with the target score
    const changes = gatherChanges();
    startCommentaryStream(minute, changes, targetScore);

    // Track which commentary lines we've shown
    shownCount = 0;
    usingFallback = false;
    fallbackIndex = 0;
    while (fallbackIndex < FALLBACK_COMMENTS.length && FALLBACK_COMMENTS[fallbackIndex].min < minute) {
      fallbackIndex++;
    }

    // Assign second offsets to fallback comments starting from this minute
    let lastFallbackSec = minute * 60;
    FALLBACK_COMMENTS.forEach((comment) => {
      const minStartSec = comment.min * 60;
      let targetSec = minStartSec + Math.floor(Math.random() * 45) + 5;
      if (targetSec <= lastFallbackSec) {
        targetSec = lastFallbackSec + 1;
      }
      comment.gameSecond = Math.min(targetSec, minStartSec + 59);
      lastFallbackSec = comment.gameSecond;
    });

    // Initialize delta-time variables
    simStartTime = performance.now();
    simStartMinute = minute;
    currentSimSeconds = minute * 60;
    lastTickTime = performance.now();

    // Fallback timeout: if no AI lines arrive within 5s, switch to static
    if (warmupTimerId) clearTimeout(warmupTimerId);
    warmupTimerId = setTimeout(() => {
      if (shownCount === 0 && commentaryLines.length === 0) {
        usingFallback = true;
      }
    }, 5000);

    if (simAnimFrameId) cancelAnimationFrame(simAnimFrameId);
    simAnimFrameId = requestAnimationFrame(tickSim);
  }

  function tickSim() {
    if (isPaused) return;

    const now = performance.now();
    const dt = (now - lastTickTime) / 1000; // in actual seconds
    lastTickTime = now;

    // Accumulate game seconds
    currentSimSeconds += dt * simSpeedFactor;

    // Clamp at full time (93')
    if (currentSimSeconds >= 93 * 60) {
      currentSimSeconds = 93 * 60;
    }

    const currentMin = Math.floor(currentSimSeconds / 60);
    const currentSec = Math.floor(currentSimSeconds % 60);

    // Update minutes and seconds clock in scoreboard display
    const minStr = currentMin.toString().padStart(2, '0');
    const secStr = currentSec.toString().padStart(2, '0');
    $('sim-minute-display').textContent = `${minStr}:${secStr}`;

    // Update progress bar
    const overallProgress = (currentMin / 93) * 100;
    $('sim-progress-fill').style.width = `${overallProgress}%`;


    if (usingFallback) {
      while (fallbackIndex < FALLBACK_COMMENTS.length && FALLBACK_COMMENTS[fallbackIndex].gameSecond <= currentSimSeconds) {
        const comment = FALLBACK_COMMENTS[fallbackIndex];
        addSimComment(comment.text, comment.event);
        if (comment.event) PitchRenderer.triggerSimEvent(comment.event);
        fallbackIndex++;
      }
    } else {
      // Show remaining AI commentary lines gated by simulated second
      while (shownCount < commentaryLines.length) {
        const line = commentaryLines[shownCount];
        if (line.gameSecond > currentSimSeconds) break;
        addSimComment(line.text, line.event);
        if (line.event) PitchRenderer.triggerSimEvent(line.event);
        shownCount++;
      }

      // Fill remaining with fallback if stream ended early
      if (commentaryStreamDone && shownCount >= commentaryLines.length && currentMin < 90) {
        while (fallbackIndex < FALLBACK_COMMENTS.length && FALLBACK_COMMENTS[fallbackIndex].min <= currentMin) {
          fallbackIndex++;
        }
        if (fallbackIndex < FALLBACK_COMMENTS.length) {
          usingFallback = true;
        }
      }
    }

    if (currentSimSeconds < 93 * 60) {
      simAnimFrameId = requestAnimationFrame(tickSim);
    } else {
      // Match finished! Open results screen automatically
      if (simAnimFrameId) cancelAnimationFrame(simAnimFrameId);
      simAnimFrameId = null;

      stopSimOverlay();

      const sortedSegments = [...simulationSegments].sort((a, b) => a.fromMinute - b.fromMinute);
      const lastSeg = sortedSegments[sortedSegments.length - 1];
      if (lastSeg && lastSeg.data.success) {
        showResults(lastSeg.data, initialSimulationStartMinute);
      }
    }
  }

  function addSimComment(text, eventType) {
    const container = $('sim-commentary');
    const prev = container.querySelector('.sim-comment.active');
    if (prev) prev.classList.remove('active');

    const bubble = document.createElement('div');
    bubble.className = 'sim-comment active';

    const clockDisplay = $('sim-minute-display');
    const timestamp = clockDisplay ? clockDisplay.textContent : '00:00';
    const currentMin = parseInt(timestamp.split(':')[0], 10) || 0;

    // Detect events and record to timeline array
    if (eventType === 'goal_home' || eventType === 'goal_away') {
      bubble.classList.add('goal');
      if (eventType === 'goal_home') {
        simHomeScore++;
        simulatedPlaybackEvents.push({
          type: 'goal',
          minute: currentMin,
          description: text.replace(/^⚽\s*/, ''),
          player: selectedMatch.home_team
        });
      } else {
        simAwayScore++;
        simulatedPlaybackEvents.push({
          type: 'goal',
          minute: currentMin,
          description: text.replace(/^⚽\s*/, ''),
          player: selectedMatch.away_team
        });
      }
      // Update the live scoreboard
      $('sim-live-score').textContent = `${simHomeScore} - ${simAwayScore}`;
      // Flash the score
      $('sim-live-score').classList.add('score-flash');
      setTimeout(() => $('sim-live-score').classList.remove('score-flash'), 1500);
    } else if (eventType === 'tackle') {
      bubble.classList.add('tackle');
    } else if (eventType === 'injury') {
      bubble.classList.add('injury');
    } else if (text.includes('🟨') || text.includes('yellow') || text.includes('🟥') || text.includes('red')) {
      bubble.classList.add('card');
      const isRed = text.includes('🟥') || text.includes('red');
      simulatedPlaybackEvents.push({
        type: isRed ? 'red_card' : 'yellow_card',
        minute: currentMin,
        description: text.replace(/^[🟨🟥]\s*/, ''),
        player: isRed ? 'Red Card' : 'Yellow Card'
      });
    } else if (eventType === 'subs') {
      bubble.classList.add('subs');
      simulatedPlaybackEvents.push({
        type: 'substitution',
        minute: currentMin,
        description: text.replace(/^🔄\s*/, ''),
        player: 'Substitution'
      });
    }

    bubble.innerHTML = `
      <span class="sim-comment-time">${timestamp}</span>
      <span class="sim-comment-text">${text}</span>
    `;

    container.appendChild(bubble);

    // Keep only last 25 comments visible to form a nice match timeline
    const comments = container.querySelectorAll('.sim-comment');
    if (comments.length > 25) {
      comments[0].remove();
    }

    container.scrollTop = container.scrollHeight;
  }

  function stopSimOverlay() {
    if (simAnimFrameId) {
      cancelAnimationFrame(simAnimFrameId);
      simAnimFrameId = null;
    }
    if (warmupTimerId) {
      clearTimeout(warmupTimerId);
      warmupTimerId = null;
    }
    if (telemetryIntervalId) {
      clearInterval(telemetryIntervalId);
      telemetryIntervalId = null;
    }
    stopCommentaryStream();
    isPaused = false;
    PitchRenderer.stopSimAnimation();
    const overlay = $('sim-overlay');
    overlay.classList.add('hidden');
    overlay.classList.remove('paused');
    $('sim-strategy-editor').classList.add('hidden');
    $('sim-action-card').classList.remove('hidden');
    $('sim-commentary-container').classList.remove('hidden');

    const mic = $('voice-mic-btn');
    if (mic && selectedMatch) mic.classList.remove('hidden');
  }

  // ── Pause Simulation ──
  function pauseSimulation(minuteOverride = null) {
    if (isPaused) return;
    isPaused = true;

    // Cancel the animation frame
    if (simAnimFrameId) {
      cancelAnimationFrame(simAnimFrameId);
      simAnimFrameId = null;
    }

    if (minuteOverride !== null) {
      pausedMinute = minuteOverride;
    } else {
      // Calculate the current simulated minute directly from currentSimSeconds
      pausedMinute = Math.floor(currentSimSeconds / 60);

      // Clamp to valid range
      pausedMinute = Math.max(simStartMinute + 1, Math.min(pausedMinute, 89));
    }

    // Apply paused visual state
    $('sim-overlay').classList.add('paused');
    $('sim-pause-btn').style.display = 'none';

    // Show strategy editor, hide live panels
    $('sim-paused-minute').textContent = pausedMinute;
    $('sim-strategy-editor').classList.remove('hidden');
    $('sim-action-card').classList.add('hidden');
    $('sim-commentary-container').classList.add('hidden');

    // Pre-fill editor with current strategy settings
    $('sim-formation-select').value = $('formation-select').value;

    // Map style slider value to select option
    const styleVal = parseInt($('style-slider').value, 10);
    let styleName = 'balanced';
    if (styleVal <= 12) styleName = 'ultra_defensive';
    else if (styleVal <= 37) styleName = 'defensive';
    else if (styleVal <= 62) styleName = 'balanced';
    else if (styleVal <= 87) styleName = 'attacking';
    else styleName = 'ultra_attacking';
    $('sim-style-select').value = styleName;

    // Reset tactical checkboxes in editor
    editor.querySelectorAll('.sim-tactic-check input[type="checkbox"]').forEach(cb => {
      cb.checked = false;
    });

    // Copy current tactical selections from main board
    document.querySelectorAll('.tactics-grid input:checked').forEach(cb => {
      const editorCb = editor.querySelector(`.sim-tactic-check input[value="${cb.value}"]`);
      if (editorCb) editorCb.checked = true;
    });

    // Populate substitution selects
    populateSimSubSelects();

    // Add commentary about the pause
    addSimComment(`⏸ Manager calls a tactical timeout at ${pausedMinute}'`);

    // Stop pitch animation
    PitchRenderer.stopSimAnimation();
  }

  // ── Populate the in-overlay substitution dropdowns ──
  function populateSimSubSelects() {
    if (!matchState) return;

    const side = selectedTeamSide;
    const onPitch = matchState[`${side}_players_on_pitch`] || [];
    const bench = matchState[`${side}_bench_available`] || [];

    const outSel = $('sim-sub-out');
    const inSel = $('sim-sub-in');

    outSel.innerHTML = '<option value="">-- Select --</option>';
    onPitch.forEach(name => {
      outSel.innerHTML += `<option value="${name}">${name}</option>`;
    });

    inSel.innerHTML = '<option value="">-- Select --</option>';
    bench.forEach(p => {
      const name = p.name || p;
      inSel.innerHTML += `<option value="${name}">${name}</option>`;
    });
  }

  // ── Resume Simulation ──
  async function resumeSimulation() {
    const team = selectedMatch[`${selectedTeamSide}_team`];

    // Gather changes from the overlay strategy editor
    const newFormation = $('sim-formation-select').value;
    const newStyle = $('sim-style-select').value;

    const newInstructions = [];
    $('sim-strategy-editor').querySelectorAll('.sim-tactic-check input:checked').forEach(cb => {
      newInstructions.push(cb.value);
    });

    const newSubs = [];
    const subOut = $('sim-sub-out').value;
    const subIn = $('sim-sub-in').value;
    if (subOut && subIn) {
      newSubs.push({ out: subOut, in: subIn });
    }

    // Check if any changes were made
    if (!newFormation && !newSubs.length && newStyle === 'balanced' && !newInstructions.length) {
      alert('Make at least one tactical change before resuming!');
      return;
    }

    // Also update the main board controls to reflect changes
    $('formation-select').value = newFormation;

    // Show the simulation overlay in loading mode
    startSimOverlay(pausedMinute, true);

    // Fire a new simulation API call from the paused minute
    try {
      currentSimApiPromise = fetch(`${API_BASE}/api/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          match_id: selectedMatch.id,
          minute: pausedMinute,
          team,
          changes: {
            formation: newFormation,
            substitutions: newSubs,
            style: newStyle,
            instructions: newInstructions,
          },
        }),
      });

      const res = await currentSimApiPromise;
      const data = await res.json();

      if (data.success) {
        // Store this segment
        simulationSegments.push({
          fromMinute: pausedMinute,
          data: data,
        });

        // Trigger the actual playback with the simulated score
        const sim = data.simulation?.simulation || data.simulation || {};
        runSimPlayback(pausedMinute, sim.simulated_final_score, true);
      } else {
        if (!isPaused) {
          stopSimOverlay();
          alert('Simulation failed: ' + (data.detail || 'Unknown error'));
        }
      }
    } catch (err) {
      if (!isPaused) {
        stopSimOverlay();
        console.error('Simulation error:', err);
        alert('Simulation failed. Check the console for details.');
      }
    }
  }

  // ── Simulate ──
  async function simulate() {
    const minute = parseInt($('minute-slider').value, 10);
    const team = selectedMatch[`${selectedTeamSide}_team`];
    const changes = gatherChanges();

    if (!changes.formation && !changes.substitutions && !changes.style && !changes.instructions) {
      alert('Make at least one tactical change before simulating!');
      return;
    }

    initialSimulationStartMinute = minute;
    // Reset segments for a fresh simulation
    simulationSegments = [];
    simulatedPlaybackEvents = [];

    // Show simulation overlay in loading mode
    startSimOverlay(minute);

    try {
      currentSimApiPromise = fetch(`${API_BASE}/api/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          match_id: selectedMatch.id,
          minute,
          team,
          changes: {
            formation: changes.formation || selectedMatch[`${selectedTeamSide}_formation`],
            substitutions: changes.substitutions || [],
            style: changes.style || 'balanced',
            instructions: changes.instructions || [],
          },
        }),
      });

      const res = await currentSimApiPromise;
      const data = await res.json();

      if (data.success) {
        // Store as first segment
        simulationSegments.push({
          fromMinute: minute,
          data: data,
        });

        // Trigger the actual playback with the simulated score
        const sim = data.simulation?.simulation || data.simulation || {};
        runSimPlayback(minute, sim.simulated_final_score, false);
      } else {
        if (!isPaused) {
          stopSimOverlay();
          alert('Simulation failed: ' + (data.detail || 'Unknown error'));
        }
      }
    } catch (err) {
      if (!isPaused) {
        stopSimOverlay();
        console.error('Simulation error:', err);
        alert('Simulation failed. Check the console for details.');
      }
    }
  }

  // ── Show results ──
  function showResults(data, minute) {
    switchSection('results-section', ['tactical-board']);

    // Gather and sort all segments
    const sortedSegments = [...simulationSegments].sort((a, b) => a.fromMinute - b.fromMinute);
    const lastSeg = sortedSegments[sortedSegments.length - 1];
    const sim = lastSeg ? (lastSeg.data.simulation?.simulation || lastSeg.data.simulation || {}) : (data.simulation?.simulation || data.simulation || {});

    const realFinal = {
      home: selectedMatch.home_score,
      away: selectedMatch.away_score,
    };
    const simFinal = {
      home: simHomeScore,
      away: simAwayScore
    };

    // Score comparison
    $('reality-score').innerHTML = `
      <div class="score-line">
        <span class="score-teamname">${selectedMatch.home_team}</span>
        <span class="score-num">${realFinal.home}</span>
      </div>
      <div class="score-line">
        <span class="score-teamname">${selectedMatch.away_team}</span>
        <span class="score-num">${realFinal.away}</span>
      </div>
    `;

    $('simulated-score').innerHTML = `
      <div class="score-line">
        <span class="score-teamname">${selectedMatch.home_team}</span>
        <span class="score-num">${simFinal.home}</span>
      </div>
      <div class="score-line">
        <span class="score-teamname">${selectedMatch.away_team}</span>
        <span class="score-num">${simFinal.away}</span>
      </div>
    `;

    // Timeline
    const realEvents = (selectedMatch.events || []).filter(
      (e) => e.minute > minute && ['goal', 'yellow_card', 'red_card', 'substitution'].includes(e.type)
    );

    // Use actual streamed events from play-by-play commentary
    const simEvents = simulatedPlaybackEvents.filter(
      (e) => ['goal', 'yellow_card', 'red_card', 'substitution', 'chance'].includes(e.type)
    );

    TimelineRenderer.init('timeline-wrapper');
    TimelineRenderer.renderTimeline(realEvents, simEvents, minute);

    // Merged Narrative Analysis
    let narrativeHTML = '';
    if (sortedSegments.length > 1) {
      narrativeHTML += `
        <div class="multi-stage-analysis" style="display: flex; flex-direction: column; gap: var(--space-md); width: 100%;">
          <div style="font-weight: 800; font-size: 1.1rem; color: var(--accent-gold); border-bottom: 1px solid var(--glass-border); padding-bottom: 8px; margin-bottom: 8px; display: flex; align-items: center; gap: 8px;">
            <span>📋</span> MULTI-STAGE MANAGER PERFORMANCE REVIEW
          </div>
      `;
      sortedSegments.forEach((seg, idx) => {
        const segSim = seg.data.simulation?.simulation || seg.data.simulation || {};
        const segNarrative = seg.data.narrative || segSim.impact_analysis || '';
        let segText = segNarrative.replace(/```json[\s\S]*?```/g, '').trim();

        const start = seg.fromMinute;
        const end = (idx < sortedSegments.length - 1) ? sortedSegments[idx + 1].fromMinute : 90;

        narrativeHTML += `
          <div class="narrative-segment-card" style="background: rgba(255,255,255,0.02); border-radius: var(--radius-sm); border: 1px solid var(--glass-border); padding: var(--space-md);">
            <div style="font-weight: 800; font-size: 0.9rem; color: var(--accent-green); margin-bottom: var(--space-xs); display: flex; justify-content: space-between; align-items: center;">
              <span>🏟️ Interval ${idx + 1}: Minutes ${start}' to ${end}'</span>
              <span style="color: var(--accent-gold); font-size: 0.8rem;">Rating: ${segSim.tactical_rating ?? 'N/A'}/10</span>
            </div>
            <div style="font-size: 0.82rem; line-height: 1.6; color: var(--text-secondary); margin-bottom: 8px;">
              ${formatMarkdown(segText)}
            </div>
            ${segSim.tactical_rating_explanation ? `
              <div style="font-size: 0.75rem; border-top: 1px dashed rgba(255,255,255,0.05); padding-top: 6px; color: var(--accent-gold); font-style: italic;">
                <strong>Board Feedback:</strong> ${segSim.tactical_rating_explanation}
              </div>
            ` : ''}
          </div>
        `;
      });
      narrativeHTML += `</div>`;
    } else {
      const narrative = data.narrative || sim.impact_analysis || 'No analysis available.';
      let displayText = narrative.replace(/```json[\s\S]*?```/g, '').trim();
      narrativeHTML = formatMarkdown(displayText);
    }

    $('ai-narrative').innerHTML = narrativeHTML;
  }

  // ── Bind events ──
  function bindEvents() {
    $('back-to-matches').addEventListener('click', () => {
      switchSection('competition-section', ['tactical-board', 'results-section']);
      selectedMatch = null;
    });

    // Refresh live data
    $('refresh-live-btn').addEventListener('click', async () => {
      const btn = $('refresh-live-btn');
      btn.classList.add('loading');

      const comp = activeCompetition === 'WC2026' ? 'WC' : activeCompetition;
      try {
        const res = await fetch(`${API_BASE}/api/crawl/${comp}`, { method: 'POST' });
        const data = await res.json();
        console.log('Crawl result:', data);

        // Reload competitions and matches
        await loadLiveCompetitions();
        renderCompetitionPills();

        // If we were on WC2026 and just crawled WC, switch to WC
        if (activeCompetition === 'WC2026' && comp === 'WC') {
          activeCompetition = 'WC';
          renderCompetitionPills();
        }
        await loadMatches();
      } catch (err) {
        console.error('Crawl failed:', err);
        alert('Crawl failed. Check the console for details.');
      }
      btn.classList.remove('loading');
    });

    let minuteDebounce = null;
    $('minute-slider').addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      $('minute-value').textContent = `${val}'`;
      clearTimeout(minuteDebounce);
      minuteDebounce = setTimeout(() => updateMatchState(val), 200);
    });

    $('formation-select').addEventListener('change', () => {
      const formation = $('formation-select').value;
      const lineup = selectedMatch[`${selectedTeamSide}_lineup`];
      const team = selectedMatch[`${selectedTeamSide}_team`];
      const colors = TEAM_COLORS[team] || { primary: '#42a5f5', alt: '#ff9800' };

      PitchRenderer.updateFormation(formation, lineup, colors.primary, colors.alt);
      $('current-formation-badge').textContent = formation;
    });

    $('add-sub-btn').addEventListener('click', addSubstitutionRow);

    $('style-slider').addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      let idx;
      if (val <= 12) idx = 0;
      else if (val <= 37) idx = 1;
      else if (val <= 62) idx = 2;
      else if (val <= 87) idx = 3;
      else idx = 4;
      $('style-value-label').textContent = STYLE_LABELS[idx];
    });

    $('simulate-btn').addEventListener('click', simulate);

    // Pause / Resume simulation buttons
    $('sim-pause-btn').addEventListener('click', () => pauseSimulation());
    $('sim-resume-btn').addEventListener('click', () => resumeSimulation());

    // Speed Controls click listeners
    document.querySelectorAll('.sim-speed-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const speed = parseInt(e.currentTarget.getAttribute('data-speed'), 10);
        simSpeedFactor = speed;
        document.querySelectorAll('.sim-speed-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
      });
    });

    $('try-again-btn').addEventListener('click', () => {
      switchSection('tactical-board', ['results-section']);
    });

    $('new-match-btn').addEventListener('click', () => {
      switchSection('competition-section', ['results-section', 'tactical-board']);
      selectedMatch = null;
    });

    // Wire up Voice Mic click events
    const mainMic = $('voice-mic-btn');
    const simMic = $('sim-voice-mic-btn');

    if (mainMic) {
      mainMic.addEventListener('click', () => {
        VoiceControl.start(mainMic);
      });
    }

    if (simMic) {
      simMic.addEventListener('click', () => {
        VoiceControl.start(simMic);
      });
    }

    // Close player card events
    const closeBtn = $('player-card-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', closePlayerFormCard);
    }
    const formCard = $('player-form-card');
    if (formCard) {
      formCard.addEventListener('click', (e) => {
        if (e.target === formCard) {
          closePlayerFormCard();
        }
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePlayerFormCard();
      }
    });
  }

  // ── Helpers ──
  function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function getEventIcon(type) {
    const icons = {
      goal: '⚽', yellow_card: '🟨', red_card: '🟥',
      substitution: '🔄', chance: '🎯', kickoff: '📣',
      halftime: '⏸️', fulltime: '🏁',
    };
    return icons[type] || '●';
  }

  function formatMarkdown(text) {
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  // ── Particles ──
  function initParticles() {
    const canvas = document.getElementById('particles-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    const particles = [];
    const COUNT = 40;

    for (let i = 0; i < COUNT; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 1.5 + 0.5,
        dx: (Math.random() - 0.5) * 0.3,
        dy: (Math.random() - 0.5) * 0.3,
        alpha: Math.random() * 0.3 + 0.1,
      });
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.dx;
        p.y += p.dy;
        if (p.x < 0) p.x = canvas.width;
        if (p.x > canvas.width) p.x = 0;
        if (p.y < 0) p.y = canvas.height;
        if (p.y > canvas.height) p.y = 0;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 230, 118, ${p.alpha})`;
        ctx.fill();
      });
      requestAnimationFrame(draw);
    }
    draw();
  }

  // ── Voice Control Module ──
  let recognition = null;
  let isListening = false;
  let activeMicBtn = null;

  const VoiceControl = {
    init() {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        console.warn('Speech Recognition not supported in this browser.');
        return;
      }

      recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        isListening = true;
        if (activeMicBtn) {
          activeMicBtn.classList.add('listening');
          activeMicBtn.classList.remove('processing');
        }
        const statusText = $('voice-status-text');
        const subLabel = $('voice-sub-label');
        if (statusText) statusText.textContent = 'LISTENING';
        if (subLabel) subLabel.textContent = 'Speak command...';
        showTranscriptBubble('Listening...');
      };

      recognition.onresult = async (event) => {
        const transcript = event.results[0][0].transcript;
        console.log('Voice recognized transcript:', transcript);
        showTranscriptBubble(`"${transcript}"`);
        
        if (activeMicBtn) {
          activeMicBtn.classList.remove('listening');
          activeMicBtn.classList.add('processing');
        }
        const statusText = $('voice-status-text');
        const subLabel = $('voice-sub-label');
        if (statusText) statusText.textContent = 'THINKING';
        if (subLabel) subLabel.textContent = 'Gemini parsing...';

        await VoiceControl.handleTranscript(transcript);
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        showVoiceFeedback('Error listening', event.error === 'not-allowed' ? 'Microphone permission denied.' : 'Try speaking again.', 'error');
        VoiceControl.stop();
      };

      recognition.onend = () => {
        isListening = false;
        if (activeMicBtn && !activeMicBtn.classList.contains('processing')) {
          activeMicBtn.classList.remove('listening');
        }
        if (activeMicBtn && !activeMicBtn.classList.contains('processing')) {
          hideTranscriptBubble();
          const statusText = $('voice-status-text');
          const subLabel = $('voice-sub-label');
          if (statusText) statusText.textContent = 'VOICE';
          if (subLabel) subLabel.textContent = 'Click to Talk';
        }
      };
    },

    start(btn) {
      if (!recognition) {
        showVoiceFeedback('Not Supported', 'Speech recognition is not supported in this browser.', 'error');
        return;
      }
      if (isListening) {
        VoiceControl.stop();
        return;
      }
      activeMicBtn = btn;
      try {
        recognition.start();
      } catch (err) {
        console.error('Failed to start speech recognition:', err);
      }
    },

    stop() {
      if (recognition && isListening) {
        recognition.stop();
      }
      if (activeMicBtn) {
        activeMicBtn.classList.remove('listening');
        activeMicBtn.classList.remove('processing');
      }
      const statusText = $('voice-status-text');
      const subLabel = $('voice-sub-label');
      if (statusText) statusText.textContent = 'VOICE';
      if (subLabel) subLabel.textContent = 'Click to Talk';
      hideTranscriptBubble();
    },

    async handleTranscript(transcript) {
      try {
        const lowerText = transcript.toLowerCase().trim();
        
        if (!selectedMatch) {
          const parsedMatchId = findMatchFromTranscript(transcript);
          if (parsedMatchId) {
            await selectMatch(parsedMatchId);
            showVoiceFeedback('Match Selected', 'Selected match based on voice command.', 'success');
            VoiceControl.stop();
            return;
          }
          showVoiceFeedback('Select a Match First', 'Please select a match or say a team name (e.g. "Brazil") first.', 'error');
          VoiceControl.stop();
          return;
        }

        if (lowerText === 'pause' || lowerText === 'pause match' || lowerText === 'pause simulation') {
          if (simAnimFrameId && !isPaused) {
            pauseSimulation();
            showVoiceFeedback('Simulation Paused', 'Paused the match via voice command.', 'success');
            VoiceControl.stop();
            return;
          }
        }
        if (lowerText === 'resume' || lowerText === 'resume match' || lowerText === 'play' || lowerText === 'continue') {
          if (isPaused) {
            resumeSimulation();
            showVoiceFeedback('Simulation Resumed', 'Resumed the match via voice command.', 'success');
            VoiceControl.stop();
            return;
          }
        }
        if (lowerText === 'simulate' || lowerText === 'start match' || lowerText === 'start simulation') {
          if ($('tactical-board') && !$('tactical-board').classList.contains('hidden') && !simAnimFrameId) {
            simulate();
            showVoiceFeedback('Starting Simulation', 'Simulating match via voice command.', 'success');
            VoiceControl.stop();
            return;
          }
        }

        const side = selectedTeamSide;
        const pitchPlayers = (matchState ? matchState[`${side}_players_on_pitch`] : []).map(p => typeof p === 'string' ? p : p.name);
        const benchPlayers = (matchState ? matchState[`${side}_bench_available`] : []).map(p => typeof p === 'string' ? p : p.name);

        const currentFormation = $('formation-select').value;
        const currentStyle = $('style-value-label').textContent.toLowerCase().replace(' ', '_');
        const currentInstructions = [];
        document.querySelectorAll('.tactics-grid input:checked').forEach(cb => {
          currentInstructions.push(cb.value);
        });

        const response = await fetch(`${API_BASE}/api/voice/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript,
            players_on_pitch: pitchPlayers,
            bench_players: benchPlayers,
            current_formation: currentFormation,
            current_style: currentStyle,
            current_instructions: currentInstructions
          })
        });

        const data = await response.json();
        if (data.success && data.actions) {
          const actions = data.actions;
          
          if (actions.error) {
            showVoiceFeedback('Unrecognized Command', actions.feedback, 'error');
          } else {
            VoiceControl.applyTacticalActions(actions);
            showVoiceFeedback('Tactics Updated', actions.feedback, 'success');
          }
        } else {
          showVoiceFeedback('Command Failed', 'Could not parse voice commands. Try again.', 'error');
        }
      } catch (err) {
        console.error('Error handling voice command endpoint:', err);
        showVoiceFeedback('Server Error', 'Failed to communicate with the tactical assistant.', 'error');
      } finally {
        VoiceControl.stop();
      }
    },

    applyTacticalActions(actions) {
      console.log('Applying tactical actions:', actions);

      if (actions.formation) {
        const inOverlay = !$('sim-overlay').classList.contains('hidden');
        const targetSelect = inOverlay ? $('sim-formation-select') : $('formation-select');
        
        if (targetSelect) {
          const options = Array.from(targetSelect.options).map(o => o.value);
          if (options.includes(actions.formation)) {
            targetSelect.value = actions.formation;
            targetSelect.dispatchEvent(new Event('change'));
          }
        }
      }

      if (actions.style) {
        const inOverlay = !$('sim-overlay').classList.contains('hidden');
        if (inOverlay) {
          const select = $('sim-style-select');
          if (select) {
            select.value = actions.style;
            select.dispatchEvent(new Event('change'));
          }
        } else {
          const slider = $('style-slider');
          if (slider) {
            let val = 50;
            if (actions.style === 'ultra_defensive') val = 0;
            else if (actions.style === 'defensive') val = 25;
            else if (actions.style === 'balanced') val = 50;
            else if (actions.style === 'attacking') val = 75;
            else if (actions.style === 'ultra_attacking') val = 100;
            
            slider.value = val;
            slider.dispatchEvent(new Event('input'));
          }
        }
      }

      if (actions.instructions_on && Array.isArray(actions.instructions_on)) {
        const inOverlay = !$('sim-overlay').classList.contains('hidden');
        const gridClass = inOverlay ? '.sim-tactics-grid' : '.tactics-grid';
        actions.instructions_on.forEach(val => {
          const cb = document.querySelector(`${gridClass} input[value="${val}"]`);
          if (cb) {
            cb.checked = true;
            cb.dispatchEvent(new Event('change'));
          }
        });
      }

      if (actions.instructions_off && Array.isArray(actions.instructions_off)) {
        const inOverlay = !$('sim-overlay').classList.contains('hidden');
        const gridClass = inOverlay ? '.sim-tactics-grid' : '.tactics-grid';
        actions.instructions_off.forEach(val => {
          const cb = document.querySelector(`${gridClass} input[value="${val}"]`);
          if (cb) {
            cb.checked = false;
            cb.dispatchEvent(new Event('change'));
          }
        });
      }

      if (actions.substitutions && Array.isArray(actions.substitutions) && actions.substitutions.length > 0) {
        const inOverlay = !$('sim-overlay').classList.contains('hidden');
        if (inOverlay) {
          const outSelect = $('sim-sub-out');
          const inSelect = $('sim-sub-in');
          if (outSelect && inSelect) {
            const sub = actions.substitutions[0];
            const outOption = findClosestOption(outSelect, sub.out);
            const inOption = findClosestOption(inSelect, sub.in);
            
            if (outOption) outSelect.value = outOption;
            if (inOption) inSelect.value = inOption;
          }
        } else {
          actions.substitutions.forEach((sub, index) => {
            let rowIdx = index + 1;
            if (rowIdx > subCount) {
              addSubstitutionRow();
            }
            
            const outSelect = $(`sub-out-${rowIdx}`);
            const inSelect = $(`sub-in-${rowIdx}`);
            
            if (outSelect && inSelect) {
              const outOption = findClosestOption(outSelect, sub.out);
              const inOption = findClosestOption(inSelect, sub.in);
              
              if (outOption) outSelect.value = outOption;
              if (inOption) inSelect.value = inOption;
            }
          });
        }
      }
    }
  };

  function findClosestOption(selectElement, name) {
    if (!name || !selectElement) return '';
    const options = Array.from(selectElement.options).map(o => o.value).filter(val => val !== '');
    if (options.length === 0) return '';
    
    const cleanName = name.toLowerCase().trim();
    for (const opt of options) {
      if (opt.toLowerCase().trim() === cleanName) return opt;
    }
    for (const opt of options) {
      if (opt.toLowerCase().includes(cleanName) || cleanName.includes(opt.toLowerCase())) return opt;
    }

    let bestMatch = '';
    let minDistance = 999;
    
    function getLevenshteinDistance(a, b) {
      const matrix = [];
      for (let i = 0; i <= b.length; i++) matrix[i] = [i];
      for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
      for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
          if (b.charAt(i - 1) === a.charAt(j - 1)) {
            matrix[i][j] = matrix[i - 1][j - 1];
          } else {
            matrix[i][j] = Math.min(
              matrix[i - 1][j - 1] + 1,
              matrix[i][j - 1] + 1,
              matrix[i - 1][j] + 1
            );
          }
        }
      }
      return matrix[b.length][a.length];
    }

    for (const opt of options) {
      const dist = getLevenshteinDistance(cleanName, opt.toLowerCase());
      if (dist < minDistance && dist < 5) {
        minDistance = dist;
        bestMatch = opt;
      }
    }
    
    return bestMatch || options[0];
  }

  function findMatchFromTranscript(transcript) {
    if (!matches || matches.length === 0) return null;
    const lowerText = transcript.toLowerCase();
    
    for (const m of matches) {
      const home = m.home_team.toLowerCase();
      const away = m.away_team.toLowerCase();
      
      if (lowerText.includes(home) || lowerText.includes(away)) {
        return m.id;
      }
    }
    return null;
  }

  function startSimulatingTelemetry(isResume = false) {
    const container = $('sim-commentary');
    if (!container) return;

    if (telemetryIntervalId) {
      clearInterval(telemetryIntervalId);
    }

    const home = selectedMatch ? selectedMatch.home_team : 'Home';
    const away = selectedMatch ? selectedMatch.away_team : 'Away';
    
    container.innerHTML = `
      <div class="telemetry-terminal">
        <div class="telemetry-header">
          <span class="telemetry-dot animate-pulse"></span>
          <span class="telemetry-title">${isResume ? 'RECALCULATING SHIFTS' : 'AI TACTICAL DEEP SIMULATOR'}</span>
        </div>
        <div class="telemetry-bar-wrap">
          <div class="telemetry-bar-fill"></div>
        </div>
        <div class="telemetry-logs" id="telemetry-logs"></div>
      </div>
    `;

    const logsEl = $('telemetry-logs');
    if (!logsEl) return;

    const steps = isResume ? [
      `📡 Syncing new parameters...`,
      `📊 Analyzing strategic adjustments...`,
      `🧠 Running new attribute projection models...`,
      `📐 Shifting pitch heatmaps & duels...`,
      `🔥 Activating custom instructions...`,
      `📡 Tactical stream re-established!`,
      `📣 Resuming simulation engine playback...`
    ] : [
      `📡 Connecting to World Cup Tactical MC Feed...`,
      `🗂️ Ingesting squad chemistry & team profiles...`,
      `📊 Comparing ${home} vs ${away} historic trends...`,
      `🧠 Running 10,000 algorithmic gameplay paths...`,
      `📐 Calculating custom manager modifiers...`,
      `🔥 Resolving player dual attributes...`,
      `📡 Seeding commentary stream with target results...`,
      `📣 Deep simulation ready. Let's kickoff!`
    ];

    let currentStep = 0;

    function addLog() {
      if (currentStep >= steps.length) {
        clearInterval(telemetryIntervalId);
        return;
      }
      
      const p = document.createElement('p');
      p.className = 'telemetry-log-item';
      
      const timeStr = ((currentStep * 0.25).toFixed(2)) + 's';
      p.innerHTML = `<span class="telemetry-time">[${timeStr}]</span> <span class="telemetry-text">${steps[currentStep]}</span>`;
      
      logsEl.appendChild(p);
      logsEl.scrollTop = logsEl.scrollHeight;
      
      currentStep++;
    }

    addLog();
    telemetryIntervalId = setInterval(addLog, 250);
  }

  let feedbackTimer = null;
  function showVoiceFeedback(title, text, type = 'success') {
    const feedback = $('voice-feedback');
    if (!feedback) return;

    clearTimeout(feedbackTimer);

    feedback.className = `voice-feedback ${type}`;
    feedback.querySelector('.voice-feedback-icon').textContent = type === 'success' ? '✅' : '⚠️';
    feedback.querySelector('.voice-feedback-text').textContent = title;
    feedback.querySelector('.voice-feedback-sub').textContent = text;

    feedback.classList.remove('hidden');

    feedbackTimer = setTimeout(() => {
      feedback.classList.add('hidden');
    }, 5000);
  }

  function showTranscriptBubble(text) {
    const bubble = $('voice-transcript');
    const bubbleText = $('voice-transcript-text');
    if (!bubble || !bubbleText) return;

    bubbleText.textContent = text;
    bubble.classList.remove('hidden');
  }

  function hideTranscriptBubble() {
    const bubble = $('voice-transcript');
    if (bubble) {
      bubble.classList.add('hidden');
    }
  }

  // ── Player Form Overlay display logic ──
  async function showPlayerFormCard(playerName) {
    if (!selectedMatch) return;
    const teamName = selectedMatch[`${selectedTeamSide}_team`];
    
    try {
      const res = await fetch(`${API_BASE}/api/squads/${teamName}`);
      const data = await res.json();
      if (data.error) {
        console.error("Failed to fetch squad:", data.error);
        return;
      }
      
      const squad = data.data;
      const player = squad.players.find(p => p.name.toLowerCase() === playerName.toLowerCase() || p.name.toLowerCase().includes(playerName.toLowerCase()));
      if (!player) {
        console.error("Player not found in squad roster:", playerName);
        return;
      }
      
      // Populate Card HTML
      $('pcard-name').textContent = player.name;
      $('pcard-pos').textContent = player.position;
      $('pcard-club').textContent = player.club || 'National Team';
      $('pcard-age').textContent = player.age ? `${player.age} years` : 'Unknown';
      
      // Avatar initial
      const initial = player.name ? player.name.charAt(0) : '🏃';
      $('pcard-avatar').textContent = initial;
      
      // Position dot color
      const dot = $('pcard-pos-dot');
      dot.className = 'pcard-pos-dot'; // reset
      const pos = player.position.toUpperCase();
      if (pos === 'GK') {
        dot.style.backgroundColor = '#ff9800'; 
        dot.style.boxShadow = '0 0 8px #ff9800';
      } else if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(pos)) {
        dot.style.backgroundColor = '#ffd54f'; 
        dot.style.boxShadow = '0 0 8px #ffd54f';
      } else if (['CDM', 'CM', 'CAM', 'AM'].includes(pos)) {
        dot.style.backgroundColor = '#00e676'; 
        dot.style.boxShadow = '0 0 8px #00e676';
      } else {
        dot.style.backgroundColor = '#ff5252'; 
        dot.style.boxShadow = '0 0 8px #ff5252';
      }
      
      // Ratings and Modifier
      $('pcard-ovr').textContent = player.overall;
      const formRating = player.recent_form_rating || 7.0;
      $('pcard-form').textContent = formRating.toFixed(1);
      
      const modifier = (formRating - 7.0) * 0.08 * 100.0;
      const modEl = $('pcard-modifier');
      const modBox = modEl.parentNode;
      if (modifier >= 0) {
        modEl.textContent = `+${modifier.toFixed(1)}%`;
        modBox.className = 'pcard-rating-box highlight';
      } else {
        modEl.textContent = `${modifier.toFixed(1)}%`;
        modBox.className = 'pcard-rating-box negative';
      }
      
      // Status Badge
      const statusEl = $('pcard-status');
      statusEl.className = 'pcard-status-badge'; // reset
      if (formRating >= 7.8) {
        statusEl.textContent = '🔥 HOT STREAK';
        statusEl.classList.add('hot');
      } else if (formRating <= 6.2) {
        statusEl.textContent = '❄️ SLUMP';
        statusEl.classList.add('slump');
      } else {
        statusEl.textContent = '⚡ SOLID FORM';
        statusEl.classList.add('solid');
      }
      
      // Build Dynamic Ratings Sparkline/Bars SVG Chart
      const last10 = player.last_10_matches || [];
      const chartWrapper = $('pcard-chart');
      chartWrapper.innerHTML = '';
      
      last10.forEach((m, idx) => {
        const barWrap = document.createElement('div');
        barWrap.className = 'pcard-chart-bar-wrap';
        
        const rating = m.rating || 6.0;
        const heightPct = Math.max(15, Math.min(100, (rating / 10.0) * 100.0));
        
        const bar = document.createElement('div');
        bar.className = 'pcard-chart-bar';
        bar.style.height = `${heightPct}%`;
        
        if (rating >= 7.8) bar.classList.add('hot');
        else if (rating <= 6.2) bar.classList.add('slump');
        else bar.classList.add('solid');
        
        const label = document.createElement('span');
        label.className = 'pcard-chart-lbl';
        label.textContent = `M${idx+1}`;
        
        const tooltip = document.createElement('div');
        tooltip.className = 'pcard-chart-tooltip';
        tooltip.innerHTML = `
          <strong>vs ${m.opponent}</strong><br/>
          <span style="font-size: 8px; opacity: 0.8; color: var(--text-secondary); display: block; margin: 2px 0;">${m.competition || 'Match'}</span>
          Rating: <strong>${rating.toFixed(1)}</strong> &bull; ${m.minutes_played}'
        `;
        
        barWrap.appendChild(tooltip);
        barWrap.appendChild(bar);
        barWrap.appendChild(label);
        chartWrapper.appendChild(barWrap);
      });
      
      // Position-specific Cumulative Stats
      const statsGrid = $('pcard-stats-grid');
      statsGrid.innerHTML = '';
      
      const goals = last10.reduce((acc, m) => acc + (m.goals || 0), 0);
      const assists = last10.reduce((acc, m) => acc + (m.assists || 0), 0);
      const shots = last10.reduce((acc, m) => acc + (m.shots || 0), 0);
      
      const passAtt = last10.reduce((acc, m) => acc + (m.passes_attempted || 0), 0);
      const passComp = last10.reduce((acc, m) => acc + (m.passes_completed || 0), 0);
      const passAccuracy = passAtt > 0 ? ((passComp / passAtt) * 100.0).toFixed(1) : '0.0';
      
      const tackAtt = last10.reduce((acc, m) => acc + (m.tackles_attempted || 0), 0);
      const tackComp = last10.reduce((acc, m) => acc + (m.tackles_completed || 0), 0);
      const tackleSuccess = tackAtt > 0 ? ((tackComp / tackAtt) * 100.0).toFixed(1) : '0.0';
      
      const saves = last10.reduce((acc, m) => acc + (m.saves || 0), 0);
      const cleanSheets = last10.reduce((acc, m) => acc + (m.clean_sheets || 0), 0);
      
      const createStatPill = (name, val) => `
        <div class="pcard-stat-pill">
          <span class="pcard-stat-name">${name}</span>
          <span class="pcard-stat-val">${val}</span>
        </div>
      `;
      
      if (pos === 'GK') {
        statsGrid.innerHTML += createStatPill('Total Saves', saves);
        statsGrid.innerHTML += createStatPill('Clean Sheets', cleanSheets);
        statsGrid.innerHTML += createStatPill('Pass Accuracy', `${passAccuracy}%`);
        statsGrid.innerHTML += createStatPill('Passes Completed', `${passComp}/${passAtt}`);
      } else if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(pos)) {
        statsGrid.innerHTML += createStatPill('Clean Sheets', cleanSheets);
        statsGrid.innerHTML += createStatPill('Tackles Won %', `${tackleSuccess}%`);
        statsGrid.innerHTML += createStatPill('Tackles (Won/Att)', `${tackComp}/${tackAtt}`);
        statsGrid.innerHTML += createStatPill('Pass Accuracy', `${passAccuracy}%`);
      } else if (['CDM', 'CM', 'CAM', 'AM'].includes(pos)) {
        statsGrid.innerHTML += createStatPill('Assists', assists);
        statsGrid.innerHTML += createStatPill('Pass Accuracy', `${passAccuracy}%`);
        statsGrid.innerHTML += createStatPill('Passes (Comp/Att)', `${passComp}/${passAtt}`);
        statsGrid.innerHTML += createStatPill('Tackles (Won/Att)', `${tackComp}/${tackAtt}`);
      } else { // Attackers
        statsGrid.innerHTML += createStatPill('Goals Scored', goals);
        statsGrid.innerHTML += createStatPill('Assists Provided', assists);
        statsGrid.innerHTML += createStatPill('Shots Taken', shots);
        statsGrid.innerHTML += createStatPill('Pass Accuracy', `${passAccuracy}%`);
      }
      
      $('player-form-card').classList.remove('hidden');
      
    } catch (err) {
      console.error("Error loading player form details:", err);
    }
  }

  function closePlayerFormCard() {
    $('player-form-card').classList.add('hidden');
    PitchRenderer.clearSelection();
  }

  // ═══════════════════════════════════════════
  // UI Enhancements — Scroll Reveal, 3D Tilt, Ripple, Section Transitions
  // ═══════════════════════════════════════════

  // ── Scroll Reveal with IntersectionObserver ──
  function initScrollReveal() {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

    function observeElements() {
      document.querySelectorAll('.reveal, .reveal-scale, .reveal-left, .reveal-right').forEach(el => {
        if (!el.classList.contains('visible')) {
          observer.observe(el);
        }
      });
    }

    // Initial observe
    observeElements();

    // Re-observe when sections become visible (MutationObserver)
    const sectionObs = new MutationObserver(() => {
      requestAnimationFrame(observeElements);
    });
    document.querySelectorAll('.section').forEach(section => {
      sectionObs.observe(section, { attributes: true, attributeFilter: ['class'] });
    });

    // Store for external use
    window._revealObserver = { observe: observeElements };
  }

  // ── 3D Card Tilt on Match Cards ──
  function initCardTilt() {
    const grid = $('match-grid');
    if (!grid) return;

    grid.addEventListener('mousemove', (e) => {
      const card = e.target.closest('.match-card');
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      const tiltX = (y - 0.5) * -10; // max 5 degrees
      const tiltY = (x - 0.5) * 10;

      card.style.transform = `perspective(800px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) translateY(-6px) scale(1.02)`;

      // Update shine position
      const shine = card.querySelector('.card-shine');
      if (shine) {
        shine.style.setProperty('--shine-x', `${x * 100}%`);
        shine.style.setProperty('--shine-y', `${y * 100}%`);
      }
    });

    grid.addEventListener('mouseleave', (e) => {
      const card = e.target.closest('.match-card');
      if (card) {
        card.style.transform = '';
      }
    }, true);

    // Also reset on card mouseleave specifically
    grid.addEventListener('mouseout', (e) => {
      if (e.target.classList?.contains('match-card') || e.target.closest?.('.match-card')) {
        const card = e.target.classList?.contains('match-card') ? e.target : e.target.closest('.match-card');
        if (card && !card.contains(e.relatedTarget)) {
          card.style.transform = '';
        }
      }
    });
  }

  // ── Button Ripple Effect ──
  function initButtonRipple() {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.simulate-btn, .btn-secondary, .comp-pill, .btn-refresh');
      if (!btn) return;

      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 1.5;
      const x = e.clientX - rect.left - size / 2;
      const y = e.clientY - rect.top - size / 2;

      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.style.cssText = `width:${size}px;height:${size}px;left:${x}px;top:${y}px;`;
      btn.style.position = btn.style.position || 'relative';
      btn.appendChild(ripple);

      ripple.addEventListener('animationend', () => ripple.remove());
    });
  }

  // ── Smooth Section Transitions ──
  function switchSection(showId, hideIds) {
    const showEl = $(showId);
    const hideEls = hideIds.map(id => $(id)).filter(Boolean);

    // Immediately hide others
    hideEls.forEach(el => {
      el.classList.add('hidden');
      el.classList.remove('section-exit', 'section-enter');
    });

    // Show target with entrance animation
    if (showEl) {
      showEl.classList.remove('hidden');
      showEl.classList.add('section-enter');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          showEl.classList.remove('section-enter');
          showEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          // Trigger reveal observer for newly visible elements
          if (window._revealObserver) window._revealObserver.observe();
        });
      });
    }
  }

  return { init };
})();

document.addEventListener('DOMContentLoaded', App.init);
