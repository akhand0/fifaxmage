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
  let nextAutoPauseMinute = 0;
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

    matches.forEach((m) => {
      const homeFlag = TEAM_FLAGS[m.home_team] || '🏳️';
      const awayFlag = TEAM_FLAGS[m.away_team] || '🏳️';

      const card = document.createElement('div');
      card.className = 'match-card';
      card.dataset.matchId = m.id;
      card.innerHTML = `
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

    $('competition-section').classList.add('hidden');
    $('tactical-board').classList.remove('hidden');
    $('results-section').classList.add('hidden');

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

    // Initialize auto-pause interval
    const autoPauseCheckbox = $('auto-pause-checkbox');
    const autoPauseEnabled = autoPauseCheckbox ? autoPauseCheckbox.checked : true;
    if (autoPauseEnabled) {
      nextAutoPauseMinute = Math.min(90, minute + 15);
    } else {
      nextAutoPauseMinute = 99;
    }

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
      $('sim-commentary').innerHTML = '<p class="sim-comment active">🧠 AI is running tactical deep-simulation... analyzing squad chemistry, player attributes and formations...</p>';
      simulationSegments = [];
      
      // Initialize live score based on starting minute (0-0 for minute 0, or current score at minute M)
      simHomeScore = (minute === 0) ? 0 : ((matchState && matchState.current_score) ? matchState.current_score.home : 0);
      simAwayScore = (minute === 0) ? 0 : ((matchState && matchState.current_score) ? matchState.current_score.away : 0);
      $('sim-live-score').textContent = `${simHomeScore} - ${simAwayScore}`;
    } else {
      $('sim-commentary').innerHTML = '<p class="sim-comment active">🧠 AI is recalculating tactical shifts and projecting new scenarios...</p>';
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

    // Check if we hit the auto-pause boundary (every 15 simulated minutes)
    const autoPauseCheckbox = $('auto-pause-checkbox');
    const autoPauseEnabled = autoPauseCheckbox ? autoPauseCheckbox.checked : true;
    if (autoPauseEnabled && currentMin >= nextAutoPauseMinute && nextAutoPauseMinute < 90) {
      pauseSimulation(nextAutoPauseMinute);
      return;
    }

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

    const clockDisplay = $('sim-minute-display');
    const timestamp = clockDisplay ? clockDisplay.textContent : '00:00';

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
    stopCommentaryStream();
    isPaused = false;
    PitchRenderer.stopSimAnimation();
    const overlay = $('sim-overlay');
    overlay.classList.add('hidden');
    overlay.classList.remove('paused');
    $('sim-strategy-editor').classList.add('hidden');
    $('sim-action-card').classList.remove('hidden');
    $('sim-commentary-container').classList.remove('hidden');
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
    $('tactical-board').classList.add('hidden');
    $('results-section').classList.remove('hidden');
    $('results-section').scrollIntoView({ behavior: 'smooth' });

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
      $('tactical-board').classList.add('hidden');
      $('results-section').classList.add('hidden');
      $('competition-section').classList.remove('hidden');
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
      $('results-section').classList.add('hidden');
      $('tactical-board').classList.remove('hidden');
      $('tactical-board').scrollIntoView({ behavior: 'smooth' });
    });

    $('new-match-btn').addEventListener('click', () => {
      $('results-section').classList.add('hidden');
      $('tactical-board').classList.add('hidden');
      $('competition-section').classList.remove('hidden');
      selectedMatch = null;
      window.scrollTo({ top: 0, behavior: 'smooth' });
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

  return { init };
})();

document.addEventListener('DOMContentLoaded', App.init);
