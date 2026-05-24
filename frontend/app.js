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
  let simulationSegments = [];
  let simStartTime = 0;
  let simTotalDuration = 12000;
  let simStartMinute = 0;
  let currentSimApiPromise = null;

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

  // Competition metadata
  const COMP_META = {
    WC2026: { name: 'World Cup 2026', icon: '🏆', local: true },
    WC:     { name: 'World Cup', icon: '🌍' },
    CL:     { name: 'Champions League', icon: '⭐' },
    PL:     { name: 'Premier League', icon: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
    PD:     { name: 'La Liga', icon: '🇪🇸' },
    BL1:    { name: 'Bundesliga', icon: '🇩🇪' },
    SA:     { name: 'Serie A', icon: '🇮🇹' },
    FL1:    { name: 'Ligue 1', icon: '🇫🇷' },
    EC:     { name: 'Euro Championship', icon: '🇪🇺' },
    BSA:    { name: 'Brasileirão', icon: '🇧🇷' },
    DED:    { name: 'Eredivisie', icon: '🇳🇱' },
    PPL:    { name: 'Primeira Liga', icon: '🇵🇹' },
    ELC:    { name: 'Championship', icon: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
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
      liveCompetitions = data.competitions || [];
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
        <td class="num pos-cell">${s.position}</td>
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
      row.innerHTML = `
        <span class="scorer-rank ${s.rank <= 3 ? 'top-3' : ''}">${s.rank}</span>
        <div class="scorer-info">
          <div class="scorer-name">${s.player_name}</div>
          <div class="scorer-team">${s.team}</div>
        </div>
        <div class="scorer-stats">
          <span class="stat-goals">${s.goals} G</span>
          <span class="stat-assists">${s.assists ?? 0} A</span>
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

      card.innerHTML = `
        <div class="match-card-top">
          <span class="match-status ${statusClass}">${statusLabel}</span>
          <span class="match-date">${matchDate}</span>
        </div>
        <div class="match-teams">
          <div class="team-info">
            <span class="team-name">${m.home_team}</span>
          </div>
          <span class="match-score">${score}</span>
          <div class="team-info">
            <span class="team-name">${m.away_team}</span>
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
      const homeFlag = TEAM_FLAGS[m.home_team] || '';
      const awayFlag = TEAM_FLAGS[m.away_team] || '';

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
            <span class="team-flag">${homeFlag}</span>
            <span class="team-name">${m.home_team}</span>
          </div>
          <span class="match-score">${m.home_score} - ${m.away_score}</span>
          <div class="team-info">
            <span class="team-flag">${awayFlag}</span>
            <span class="team-name">${m.away_team}</span>
          </div>
        </div>
        <div class="match-venue">${m.venue}</div>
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

  // Start AI commentary stream in the background
  function startCommentaryStream(minute, changes) {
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
      home_score: selectedMatch.home_score,
      away_score: selectedMatch.away_score,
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

  // Warmup delay: show commentary for 10s before pitch animation starts
  const SIM_WARMUP_MS = 10000;
  let warmupTimerId = null;
  let preSimCommentTimerId = null;

  function startSimOverlay(minute, isResume = false) {
    const overlay = $('sim-overlay');
    overlay.classList.remove('hidden');
    overlay.classList.remove('paused');
    isPaused = false;

    // Hide strategy editor, show pause button
    $('sim-strategy-editor').classList.add('hidden');
    $('sim-pause-btn').style.display = '';

    // Set team names
    $('sim-home-name').textContent = selectedMatch.home_team;
    $('sim-away-name').textContent = selectedMatch.away_team;
    $('sim-live-score').textContent = `${selectedMatch.home_score} - ${selectedMatch.away_score}`;

    if (!isResume) {
      $('sim-progress-fill').style.width = '0%';
      $('sim-minute-display').textContent = `${minute}'`;
      $('sim-commentary').innerHTML = '<p class="sim-comment active">🧠 AI is analysing your tactics…</p>';
      simulationSegments = [];
      // Initialize live score from match state at this minute
      simHomeScore = selectedMatch.home_score;
      simAwayScore = selectedMatch.away_score;
      $('sim-live-score').textContent = `${simHomeScore} - ${simAwayScore}`;
    } else {
      addSimComment(`🔄 Strategy changed at ${minute}' — simulation resuming…`);
    }

    // Get current formation + lineup
    const formation = isResume ? $('sim-formation-select').value : $('formation-select').value;
    const lineup = selectedMatch[`${selectedTeamSide}_lineup`];
    const teamName = selectedMatch[`${selectedTeamSide}_team`];
    const colors = TEAM_COLORS[teamName] || { primary: '#42a5f5', alt: '#ff9800' };

    // Start AI commentary stream immediately (runs in background, buffering lines)
    const changes = gatherChanges();
    startCommentaryStream(minute, changes);

    // Track which commentary lines we've shown
    let shownCount = 0;
    let usingFallback = false;
    let fallbackIndex = 0;
    while (fallbackIndex < FALLBACK_COMMENTS.length && FALLBACK_COMMENTS[fallbackIndex].min < minute) {
      fallbackIndex++;
    }

    // ── Phase 1: Warmup — show early AI commentary for 10s before pitch starts ──
    let warmupShown = 0;

    function tickWarmup() {
      // Show AI lines as they arrive during warmup (no minute gating)
      if (!usingFallback && warmupShown < commentaryLines.length) {
        const line = commentaryLines[warmupShown];
        addSimComment(line.text, line.event);
        warmupShown++;
        shownCount = warmupShown;
      }
      preSimCommentTimerId = requestAnimationFrame(tickWarmup);
    }
    preSimCommentTimerId = requestAnimationFrame(tickWarmup);

    // Fallback timeout: if no AI lines arrive within warmup period, switch to static
    const fallbackTimeout = setTimeout(() => {
      if (shownCount === 0 && commentaryLines.length === 0) {
        usingFallback = true;
      }
    }, SIM_WARMUP_MS);

    // ── Phase 2: After warmup, start pitch animation + progress bar ──
    warmupTimerId = setTimeout(() => {
      // Stop warmup commentary ticker
      if (preSimCommentTimerId) {
        cancelAnimationFrame(preSimCommentTimerId);
        preSimCommentTimerId = null;
      }

      // Now start the animated pitch
      PitchRenderer.startSimAnimation(
        'sim-pitch-container',
        formation,
        lineup,
        colors.primary,
        colors.alt,
      );

      addSimComment('⚡ Kick-off! The simulation begins…');
      PitchRenderer.triggerSimEvent('kickoff');

      simStartTime = performance.now();
      simStartMinute = minute;
      // Simulation duration: ~28 seconds for full 90 minutes
      const minutesRemaining = 93 - minute;
      simTotalDuration = Math.max(8000, (minutesRemaining / 93) * 28000);

      function tickSim() {
        if (isPaused) return;

        const elapsed = performance.now() - simStartTime;
        const progress = Math.min(elapsed / simTotalDuration, 1);
        const currentMin = Math.floor(minute + (93 - minute) * progress);

        // Update progress bar
        const overallProgress = (currentMin / 93) * 100;
        $('sim-progress-fill').style.width = `${overallProgress}%`;
        $('sim-minute-display').textContent = `${currentMin}'`;

        if (usingFallback) {
          while (fallbackIndex < FALLBACK_COMMENTS.length && FALLBACK_COMMENTS[fallbackIndex].min <= currentMin) {
            const comment = FALLBACK_COMMENTS[fallbackIndex];
            addSimComment(comment.text, comment.event);
            if (comment.event) PitchRenderer.triggerSimEvent(comment.event);
            fallbackIndex++;
          }
        } else {
          // Show remaining AI commentary lines gated by simulated minute
          while (shownCount < commentaryLines.length) {
            const line = commentaryLines[shownCount];
            if (line.min > currentMin) break;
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

        if (progress < 1) {
          simAnimFrameId = requestAnimationFrame(tickSim);
        }
      }

      simAnimFrameId = requestAnimationFrame(tickSim);

    }, isResume ? 0 : SIM_WARMUP_MS); // skip warmup on resume
  }

  function addSimComment(text, eventType) {
    const container = $('sim-commentary');
    const prev = container.querySelector('.sim-comment.active');
    if (prev) prev.classList.remove('active');

    const p = document.createElement('p');
    p.className = 'sim-comment active';

    // Detect goals and update live score
    if (eventType === 'goal_home' || eventType === 'goal_away') {
      p.classList.add('goal');
      if (eventType === 'goal_home') {
        simHomeScore++;
      } else {
        simAwayScore++;
      }
      // Update the live scoreboard
      $('sim-live-score').textContent = `${simHomeScore} - ${simAwayScore}`;
      // Flash the score
      $('sim-live-score').classList.add('score-flash');
      setTimeout(() => $('sim-live-score').classList.remove('score-flash'), 1500);
    } else if (text.includes('🟨') || text.includes('card') || text.includes('🟥')) {
      p.classList.add('card');
    }

    p.textContent = text;
    container.appendChild(p);

    // Keep only last 4 comments visible
    const comments = container.querySelectorAll('.sim-comment');
    if (comments.length > 4) {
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
    if (preSimCommentTimerId) {
      cancelAnimationFrame(preSimCommentTimerId);
      preSimCommentTimerId = null;
    }
    stopCommentaryStream();
    isPaused = false;
    PitchRenderer.stopSimAnimation();
    const overlay = $('sim-overlay');
    overlay.classList.add('hidden');
    overlay.classList.remove('paused');
    $('sim-strategy-editor').classList.add('hidden');
  }

  // ── Pause Simulation ──
  function pauseSimulation() {
    if (isPaused) return;
    isPaused = true;

    // Cancel the animation frame
    if (simAnimFrameId) {
      cancelAnimationFrame(simAnimFrameId);
      simAnimFrameId = null;
    }

    // Calculate the current simulated minute
    const elapsed = performance.now() - simStartTime;
    const progress = Math.min(elapsed / simTotalDuration, 1);
    pausedMinute = Math.floor(simStartMinute + (90 - simStartMinute) * progress);

    // Clamp to valid range
    pausedMinute = Math.max(simStartMinute + 1, Math.min(pausedMinute, 89));

    // Apply paused visual state
    $('sim-overlay').classList.add('paused');
    $('sim-pause-btn').style.display = 'none';

    // Show strategy editor with paused minute
    $('sim-paused-minute').textContent = pausedMinute;
    const editor = $('sim-strategy-editor');
    editor.classList.remove('hidden');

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

    // Restart the overlay animation from the paused minute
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
      }

      // Wait for animation to finish (at least 3 seconds for visual effect)
      const elapsed = performance.now() - simStartTime;
      const remaining = Math.max(0, 3000 - elapsed);
      await new Promise(r => setTimeout(r, remaining));

      // Only show results if we're not paused again
      if (!isPaused) {
        stopSimOverlay();
        if (data.success) {
          showResults(data, pausedMinute);
        } else {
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

    // Reset segments for a fresh simulation
    simulationSegments = [];

    // Show animated simulation overlay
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
      }

      // Keep the animation running for at least 5 seconds for visual effect
      const minDisplayTime = 5000;
      const elapsed = performance.now() - simStartTime;
      const remaining = Math.max(0, minDisplayTime - elapsed);

      await new Promise(r => setTimeout(r, remaining));

      // Only show results if we haven't been paused in the meantime
      if (!isPaused) {
        stopSimOverlay();

        if (data.success) {
          showResults(data, minute);
        } else {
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

    const sim = data.simulation?.simulation || data.simulation || {};
    const realFinal = {
      home: selectedMatch.home_score,
      away: selectedMatch.away_score,
    };
    const simFinal = sim.simulated_final_score || realFinal;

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
    const simEvents = (sim.simulated_events || []).filter(
      (e) => ['goal', 'yellow_card', 'red_card', 'substitution', 'chance'].includes(e.type)
    );

    TimelineRenderer.init('timeline-wrapper');
    TimelineRenderer.renderTimeline(realEvents, simEvents, minute);

    // Narrative
    const narrative = data.narrative || sim.impact_analysis || 'No analysis available.';
    const narrativeEl = $('ai-narrative');

    // Strip JSON blocks for display
    let displayText = narrative.replace(/```json[\s\S]*?```/g, '').trim();
    narrativeEl.innerHTML = formatMarkdown(displayText);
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
    $('sim-pause-btn').addEventListener('click', pauseSimulation);
    $('sim-resume-btn').addEventListener('click', resumeSimulation);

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
