/* ═══════════════════════════════════════════════════
   FIFAxMage — Football Pitch SVG Renderer
   ═══════════════════════════════════════════════════ */

const PitchRenderer = (() => {
  // Pitch coordinate system: 100 x 65 (width x height)
  const W = 100;
  const H = 65;
  const NS = 'http://www.w3.org/2000/svg';

  // Formation position presets — positions as [x, y]
  // Viewed from left to right: GK at left, attackers at right
  const FORMATIONS = {
    '4-3-3': {
      positions: [
        [5, 32.5],                                    // GK
        [20, 8], [20, 24], [20, 41], [20, 57],        // DEF
        [42, 15], [42, 32.5], [42, 50],               // MID
        [70, 10], [70, 32.5], [70, 55],               // FWD
      ],
      labels: ['GK','RB','CB','CB','LB','CM','CM','CM','RW','ST','LW']
    },
    '4-4-2': {
      positions: [
        [5, 32.5],
        [20, 8], [20, 24], [20, 41], [20, 57],
        [45, 8], [45, 24], [45, 41], [45, 57],
        [70, 22], [70, 43],
      ],
      labels: ['GK','RB','CB','CB','LB','RM','CM','CM','LM','ST','ST']
    },
    '3-5-2': {
      positions: [
        [5, 32.5],
        [20, 14], [20, 32.5], [20, 51],
        [40, 5], [40, 20], [40, 32.5], [40, 45], [40, 60],
        [68, 22], [68, 43],
      ],
      labels: ['GK','CB','CB','CB','RWB','CM','CDM','CM','LWB','ST','ST']
    },
    '4-2-3-1': {
      positions: [
        [5, 32.5],
        [20, 8], [20, 24], [20, 41], [20, 57],
        [38, 22], [38, 43],
        [55, 10], [55, 32.5], [55, 55],
        [72, 32.5],
      ],
      labels: ['GK','RB','CB','CB','LB','CDM','CDM','RAM','CAM','LAM','ST']
    },
    '5-3-2': {
      positions: [
        [5, 32.5],
        [18, 5], [18, 18], [18, 32.5], [18, 47], [18, 60],
        [42, 15], [42, 32.5], [42, 50],
        [68, 22], [68, 43],
      ],
      labels: ['GK','RWB','CB','CB','CB','LWB','CM','CM','CM','ST','ST']
    },
    '3-4-3': {
      positions: [
        [5, 32.5],
        [20, 14], [20, 32.5], [20, 51],
        [42, 8], [42, 25], [42, 40], [42, 57],
        [68, 10], [68, 32.5], [68, 55],
      ],
      labels: ['GK','CB','CB','CB','RM','CM','CM','LM','RW','ST','LW']
    },
    '5-4-1': {
      positions: [
        [5, 32.5],
        [18, 5], [18, 18], [18, 32.5], [18, 47], [18, 60],
        [42, 8], [42, 25], [42, 40], [42, 57],
        [68, 32.5],
      ],
      labels: ['GK','RWB','CB','CB','CB','LWB','RM','CM','CM','LM','ST']
    },
  };

  let svg = null;
  let playerGroup = null;
  let tooltipGroup = null;
  let currentFormation = null;

  // Drag-and-drop state
  let dragTarget = null;        // {marker, circle, num, tooltipG, tooltipBg, tooltipLabel, index}
  let dragOffset = { x: 0, y: 0 };
  let customPositions = {};     // index → {x, y} — user-overridden positions

  /* ── Create SVG element ── */
  function createSVG() {
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.style.width = '100%';
    svg.style.height = 'auto';
    return svg;
  }

  /* ── Draw the pitch ── */
  function drawPitch() {
    // Pitch background
    const defs = document.createElementNS(NS, 'defs');

    // Grass gradient
    const grassGrad = document.createElementNS(NS, 'linearGradient');
    grassGrad.setAttribute('id', 'grassGradient');
    grassGrad.setAttribute('x1', '0');
    grassGrad.setAttribute('y1', '0');
    grassGrad.setAttribute('x2', '0');
    grassGrad.setAttribute('y2', '1');
    const stop1 = document.createElementNS(NS, 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', '#2e7d32');
    const stop2 = document.createElementNS(NS, 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', '#1b5e20');
    grassGrad.append(stop1, stop2);

    // Grass stripe pattern
    const pattern = document.createElementNS(NS, 'pattern');
    pattern.setAttribute('id', 'grassStripes');
    pattern.setAttribute('width', '10');
    pattern.setAttribute('height', H);
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    const stripe1 = document.createElementNS(NS, 'rect');
    stripe1.setAttribute('width', '5');
    stripe1.setAttribute('height', H);
    stripe1.setAttribute('fill', 'rgba(255,255,255,0.02)');
    const stripe2 = document.createElementNS(NS, 'rect');
    stripe2.setAttribute('x', '5');
    stripe2.setAttribute('width', '5');
    stripe2.setAttribute('height', H);
    stripe2.setAttribute('fill', 'rgba(0,0,0,0.02)');
    pattern.append(stripe1, stripe2);

    // Drop shadow for player markers
    const filter = document.createElementNS(NS, 'filter');
    filter.setAttribute('id', 'playerShadow');
    const feDropShadow = document.createElementNS(NS, 'feDropShadow');
    feDropShadow.setAttribute('dx', '0');
    feDropShadow.setAttribute('dy', '0.3');
    feDropShadow.setAttribute('stdDeviation', '0.5');
    feDropShadow.setAttribute('flood-color', 'rgba(0,0,0,0.5)');
    filter.append(feDropShadow);

    defs.append(grassGrad, pattern, filter);
    svg.append(defs);

    const lineColor = 'rgba(255,255,255,0.8)';
    const lineWidth = 0.3;

    // Background
    const bg = rect(0, 0, W, H, 'url(#grassGradient)');
    svg.append(bg);
    const stripes = rect(0, 0, W, H, 'url(#grassStripes)');
    svg.append(stripes);

    // Outer boundary
    svg.append(rectStroke(1, 1, W - 2, H - 2, lineColor, lineWidth));

    // Center line
    svg.append(line(W / 2, 1, W / 2, H - 1, lineColor, lineWidth));

    // Center circle
    svg.append(circle(W / 2, H / 2, 7, lineColor, lineWidth));

    // Center spot
    svg.append(circleFilled(W / 2, H / 2, 0.5, lineColor));

    // Left penalty area
    svg.append(rectStroke(1, (H - 40) / 2, 16, 40, lineColor, lineWidth));

    // Left goal area
    svg.append(rectStroke(1, (H - 18) / 2, 6, 18, lineColor, lineWidth));

    // Right penalty area
    svg.append(rectStroke(W - 17, (H - 40) / 2, 16, 40, lineColor, lineWidth));

    // Right goal area
    svg.append(rectStroke(W - 7, (H - 18) / 2, 6, 18, lineColor, lineWidth));

    // Penalty spots
    svg.append(circleFilled(12, H / 2, 0.4, lineColor));
    svg.append(circleFilled(W - 12, H / 2, 0.4, lineColor));

    // Penalty arcs (partial circles outside penalty area)
    svg.append(arc(12, H / 2, 7, -50, 50, lineColor, lineWidth));
    svg.append(arc(W - 12, H / 2, 7, 130, 230, lineColor, lineWidth));

    // Corner arcs
    svg.append(arc(1, 1, 2, 0, 90, lineColor, lineWidth));
    svg.append(arc(W - 1, 1, 2, 90, 180, lineColor, lineWidth));
    svg.append(arc(1, H - 1, 2, 270, 360, lineColor, lineWidth));
    svg.append(arc(W - 1, H - 1, 2, 180, 270, lineColor, lineWidth));

    // Goals (thin rectangles behind goal lines)
    svg.append(rectFilled(0, (H - 7) / 2, 1, 7, 'rgba(255,255,255,0.15)'));
    svg.append(rectFilled(W - 1, (H - 7) / 2, 1, 7, 'rgba(255,255,255,0.15)'));

    // Player and tooltip groups
    playerGroup = document.createElementNS(NS, 'g');
    playerGroup.setAttribute('class', 'players-group');
    svg.append(playerGroup);

    tooltipGroup = document.createElementNS(NS, 'g');
    tooltipGroup.setAttribute('class', 'tooltips-group');
    svg.append(tooltipGroup);
  }

  /* ── SVG helpers ── */
  function rect(x, y, w, h, fill) {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x); r.setAttribute('y', y);
    r.setAttribute('width', w); r.setAttribute('height', h);
    r.setAttribute('fill', fill);
    return r;
  }

  function rectFilled(x, y, w, h, fill) {
    return rect(x, y, w, h, fill);
  }

  function rectStroke(x, y, w, h, stroke, sw) {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x); r.setAttribute('y', y);
    r.setAttribute('width', w); r.setAttribute('height', h);
    r.setAttribute('fill', 'none');
    r.setAttribute('stroke', stroke);
    r.setAttribute('stroke-width', sw);
    return r;
  }

  function line(x1, y1, x2, y2, stroke, sw) {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1);
    l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    l.setAttribute('stroke', stroke);
    l.setAttribute('stroke-width', sw);
    return l;
  }

  function circle(cx, cy, r, stroke, sw) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', cx); c.setAttribute('cy', cy);
    c.setAttribute('r', r);
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke', stroke);
    c.setAttribute('stroke-width', sw);
    return c;
  }

  function circleFilled(cx, cy, r, fill) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', cx); c.setAttribute('cy', cy);
    c.setAttribute('r', r);
    c.setAttribute('fill', fill);
    return c;
  }

  function arc(cx, cy, r, startAngle, endAngle, stroke, sw) {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
    const d = `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', stroke);
    path.setAttribute('stroke-width', sw);
    return path;
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = (angleDeg - 90) * Math.PI / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  /* ── SVG coordinate helpers for drag ── */
  function screenToSVG(svgEl, clientX, clientY) {
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(svgEl.getScreenCTM().inverse());
    return { x: svgPt.x, y: svgPt.y };
  }

  function onDragStart(e, i, circle, num, tooltipG, tooltipBg, tooltipLabel) {
    e.preventDefault();
    e.stopPropagation();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const svgPt = screenToSVG(svg, clientX, clientY);
    const cx = parseFloat(circle.getAttribute('cx'));
    const cy = parseFloat(circle.getAttribute('cy'));
    dragTarget = { index: i, circle, num, tooltipG, tooltipBg, tooltipLabel };
    dragOffset = { x: svgPt.x - cx, y: svgPt.y - cy };
    tooltipG.style.opacity = '1';
    circle.setAttribute('r', 2.6); // enlarge while dragging
    circle.setAttribute('stroke-width', '0.5');
  }

  function onDragMove(e) {
    if (!dragTarget) return;
    e.preventDefault();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const svgPt = screenToSVG(svg, clientX, clientY);
    let nx = Math.max(2, Math.min(W - 2, svgPt.x - dragOffset.x));
    let ny = Math.max(2, Math.min(H - 2, svgPt.y - dragOffset.y));

    const { circle, num, tooltipBg, tooltipLabel } = dragTarget;
    circle.setAttribute('cx', nx);
    circle.setAttribute('cy', ny);
    num.setAttribute('x', nx);
    num.setAttribute('y', ny + 0.6);

    // Move tooltip
    const tw = parseFloat(tooltipBg.getAttribute('width'));
    tooltipBg.setAttribute('x', nx - tw / 2);
    tooltipBg.setAttribute('y', ny - 5.5);
    tooltipLabel.setAttribute('x', nx);
    tooltipLabel.setAttribute('y', ny - 3.4);
  }

  function onDragEnd() {
    if (!dragTarget) return;
    const { index, circle, tooltipG } = dragTarget;
    const nx = parseFloat(circle.getAttribute('cx'));
    const ny = parseFloat(circle.getAttribute('cy'));
    customPositions[index] = { x: nx, y: ny };
    circle.setAttribute('r', 2.2);
    circle.setAttribute('stroke-width', '0.35');
    tooltipG.style.opacity = '0';
    dragTarget = null;
  }

  /* ── Render Formation ── */
  function renderFormation(formation, players, teamColor, teamColorAlt) {
    const preset = FORMATIONS[formation];
    if (!preset) return;

    currentFormation = formation;

    // Clear existing
    playerGroup.innerHTML = '';
    tooltipGroup.innerHTML = '';

    const positions = preset.positions;
    const labels = preset.labels;

    // Remove old drag listeners from SVG
    if (svg) {
      svg.removeEventListener('mousemove', onDragMove);
      svg.removeEventListener('mouseup', onDragEnd);
      svg.removeEventListener('mouseleave', onDragEnd);
      svg.removeEventListener('touchmove', onDragMove);
      svg.removeEventListener('touchend', onDragEnd);
      // Attach fresh listeners
      svg.addEventListener('mousemove', onDragMove);
      svg.addEventListener('mouseup', onDragEnd);
      svg.addEventListener('mouseleave', onDragEnd);
      svg.addEventListener('touchmove', onDragMove, { passive: false });
      svg.addEventListener('touchend', onDragEnd);
    }

    players.forEach((player, i) => {
      if (i >= positions.length) return;
      // Use custom position if user dragged, otherwise use preset
      const pos = customPositions[i] || { x: positions[i][0], y: positions[i][1] };
      const x = pos.x;
      const y = pos.y;
      const color = i === 0 ? (teamColorAlt || '#ff9800') : (teamColor || '#42a5f5');

      // Player circle
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'player-marker');
      g.setAttribute('data-index', i);
      g.style.cursor = 'grab';

      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', x);
      c.setAttribute('cy', y);
      c.setAttribute('r', 2.2);
      c.setAttribute('fill', color);
      c.setAttribute('stroke', 'rgba(255,255,255,0.9)');
      c.setAttribute('stroke-width', '0.35');
      c.setAttribute('filter', 'url(#playerShadow)');

      // Jersey number
      const num = document.createElementNS(NS, 'text');
      num.setAttribute('x', x);
      num.setAttribute('y', y + 0.6);
      num.setAttribute('text-anchor', 'middle');
      num.setAttribute('font-size', '1.6');
      num.setAttribute('font-weight', '700');
      num.setAttribute('font-family', 'Inter, sans-serif');
      num.setAttribute('fill', '#fff');
      num.setAttribute('pointer-events', 'none');
      num.textContent = player.number || (i + 1);

      g.append(c, num);
      playerGroup.append(g);

      // Tooltip
      const tooltipG = document.createElementNS(NS, 'g');
      tooltipG.setAttribute('class', 'player-tooltip');
      tooltipG.style.opacity = '0';
      tooltipG.style.transition = 'opacity 0.15s ease';

      const tooltipBg = document.createElementNS(NS, 'rect');
      const name = player.name || `Player ${i + 1}`;
      const tooltipText = `${name} (${labels[i]})`;
      const textWidth = tooltipText.length * 0.95 + 2;
      tooltipBg.setAttribute('x', x - textWidth / 2);
      tooltipBg.setAttribute('y', y - 5.5);
      tooltipBg.setAttribute('width', textWidth);
      tooltipBg.setAttribute('height', 3);
      tooltipBg.setAttribute('rx', '0.8');
      tooltipBg.setAttribute('fill', 'rgba(10,14,26,0.9)');

      const tooltipLabel = document.createElementNS(NS, 'text');
      tooltipLabel.setAttribute('x', x);
      tooltipLabel.setAttribute('y', y - 3.4);
      tooltipLabel.setAttribute('text-anchor', 'middle');
      tooltipLabel.setAttribute('font-size', '1.4');
      tooltipLabel.setAttribute('font-weight', '600');
      tooltipLabel.setAttribute('font-family', 'Inter, sans-serif');
      tooltipLabel.setAttribute('fill', '#f0f0f0');
      tooltipLabel.textContent = tooltipText;

      tooltipG.append(tooltipBg, tooltipLabel);
      tooltipGroup.append(tooltipG);

      // Drag events
      g.addEventListener('mousedown', (e) => onDragStart(e, i, c, num, tooltipG, tooltipBg, tooltipLabel));
      g.addEventListener('touchstart', (e) => onDragStart(e, i, c, num, tooltipG, tooltipBg, tooltipLabel), { passive: false });

      // Hover events (only when not dragging)
      g.addEventListener('mouseenter', () => { if (!dragTarget) tooltipG.style.opacity = '1'; });
      g.addEventListener('mouseleave', () => { if (!dragTarget) tooltipG.style.opacity = '0'; });
    });
  }

  /* ── Reset custom positions (when formation changes) ── */
  function resetCustomPositions() {
    customPositions = {};
  }

  /* ── Get custom positions for simulation context ── */
  function getCustomPositions() {
    return { ...customPositions };
  }

  /* ── Update Formation (with animation) ── */
  function updateFormation(newFormation, players, teamColor, teamColorAlt) {
    const preset = FORMATIONS[newFormation];
    if (!preset) return;

    // Reset custom positions when formation changes
    customPositions = {};

    const markers = playerGroup.querySelectorAll('.player-marker');

    if (markers.length === 0 || markers.length !== preset.positions.length) {
      renderFormation(newFormation, players, teamColor, teamColorAlt);
      return;
    }

    currentFormation = newFormation;
    const positions = preset.positions;
    const labels = preset.labels;

    // Animate each player to new position
    markers.forEach((marker, i) => {
      if (i >= positions.length) return;
      const [tx, ty] = positions[i];

      const c = marker.querySelector('circle');
      const num = marker.querySelector('text');

      // Animate using CSS transitions
      const cx = parseFloat(c.getAttribute('cx'));
      const cy = parseFloat(c.getAttribute('cy'));

      animateAttribute(c, 'cx', cx, tx, 500);
      animateAttribute(c, 'cy', cy, ty, 500);
      animateAttribute(num, 'x', cx, tx, 500);
      animateAttribute(num, 'y', cy + 0.6, ty + 0.6, 500);

      // Update tooltip position
      const tooltips = tooltipGroup.querySelectorAll('.player-tooltip');
      if (tooltips[i]) {
        const tBg = tooltips[i].querySelector('rect');
        const tLabel = tooltips[i].querySelector('text');
        const name = players[i]?.name || `Player ${i + 1}`;
        const tooltipText = `${name} (${labels[i]})`;
        const textWidth = tooltipText.length * 0.95 + 2;

        setTimeout(() => {
          tBg.setAttribute('x', tx - textWidth / 2);
          tBg.setAttribute('y', ty - 5.5);
          tLabel.setAttribute('x', tx);
          tLabel.setAttribute('y', ty - 3.4);
          tLabel.textContent = tooltipText;
        }, 500);
      }
    });
  }

  function animateAttribute(el, attr, from, to, duration) {
    const startTime = performance.now();
    function step(time) {
      const elapsed = time - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = from + (to - from) * eased;
      el.setAttribute(attr, val);
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ── Init ── */
  function init(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return null;
    container.innerHTML = '';
    createSVG();
    drawPitch();
    container.appendChild(svg);
    return svg;
  }

  /* ── Get formation names ── */
  function getFormations() {
    return Object.keys(FORMATIONS);
  }

  /* ── Simulation Animation Engine ── */
  let simRunning = false;
  let simAnimFrame = null;
  let simBall = null;
  let simBallGlow = null;
  let simBallTrail = null;
  let simPlayers = [];   // [{circle, num, baseX, baseY, curX, curY, isGK, isOpp, idx}]
  let simStartTime = 0;

  // Possession & passing state
  let possessor = null;       // index into simPlayers of player with ball
  let passTarget = null;      // index into simPlayers of pass destination
  let passStartTime = 0;      // when the current pass started
  let passDuration = 0;       // how long the pass takes (ms)
  let passFromX = 0;
  let passFromY = 0;
  let passToX = 0;
  let passToY = 0;
  let passMidX = 0;           // arc control point
  let passMidY = 0;
  let dwellUntil = 0;         // timestamp: possessor holds ball until this time
  let playPhase = 0;          // 0=buildup, 1=midfield, 2=attack, 3=shot/cross, 4=reset
  let lastEventTime = 0;

  // ── Event-driven animation state (synced with commentary) ──
  let activeEvent = null;       // current event type: 'kickoff','settle','chance','press','intensity','halftime','secondhalf','subs','attack','nerves','stoppage','fulltime'
  let eventStartTime = 0;       // when the event started
  let eventDuration = 0;        // how long the event animation lasts (ms)
  let shotSequenceActive = false;  // true during goal/chance shot animation
  let shotPhase = 0;            // 0=rush, 1=shoot, 2=celebrate/reset
  let shotTargetX = 0;
  let shotTargetY = 0;

  // Trigger a commentary-synced event on the pitch
  function triggerSimEvent(eventType) {
    const now = performance.now();
    activeEvent = eventType;
    eventStartTime = now;

    switch (eventType) {
      case 'kickoff':
        // Ball at center, players at base positions
        eventDuration = 2000;
        playPhase = 0;
        break;

      case 'settle':
        // Calm buildup play
        eventDuration = 3000;
        playPhase = 0;
        break;

      case 'chance':
        // Rush toward goal — trigger a shot sequence
        eventDuration = 3500;
        shotSequenceActive = true;
        shotPhase = 0;
        shotTargetX = W - 3; // opponent goal
        shotTargetY = H / 2 + (Math.random() - 0.5) * 10;
        // Force ball to an attacker
        _forceBallToZone('att', now);
        break;

      case 'press':
        // High press — shift all home players forward
        eventDuration = 3000;
        _shiftFormation(8, 0); // push 8 units right
        playPhase = 1;
        break;

      case 'intensity':
        // Fast passing in midfield
        eventDuration = 3000;
        playPhase = 2;
        // Quick passes
        dwellUntil = 0;
        passTarget = null;
        break;

      case 'halftime':
        // Players drift to center, ball at center spot
        eventDuration = 3000;
        _resetToCenter(now);
        break;

      case 'secondhalf':
        // Fresh energy — players back to positions, faster movement
        eventDuration = 2500;
        _restoreFormation();
        playPhase = 0;
        break;

      case 'subs':
        // Brief pause, then resume
        eventDuration = 2000;
        playPhase = 1;
        break;

      case 'attack':
        // All-out attack — push everyone forward
        eventDuration = 4000;
        _shiftFormation(12, 0);
        playPhase = 2;
        // Trigger a shot attempt mid-event
        setTimeout(() => {
          if (simRunning && activeEvent === 'attack') {
            shotSequenceActive = true;
            shotPhase = 0;
            shotTargetX = W - 3;
            shotTargetY = H / 2 + (Math.random() - 0.5) * 14;
            _forceBallToZone('att', performance.now());
          }
        }, 2000);
        break;

      case 'nerves':
        // Tight play, ball mostly in midfield
        eventDuration = 3000;
        _restoreFormation();
        playPhase = 1;
        break;

      case 'stoppage':
        // Last-gasp drama — one more shot sequence
        eventDuration = 3500;
        shotSequenceActive = true;
        shotPhase = 0;
        shotTargetX = W - 3;
        shotTargetY = H / 2 + (Math.random() - 0.5) * 8;
        _forceBallToZone('att', now);
        break;

      case 'goal_home':
        // Home team scores — shot into opponent goal, then celebrate
        eventDuration = 4500;
        shotSequenceActive = true;
        shotPhase = 0;
        shotTargetX = W - 2;
        shotTargetY = H / 2 + (Math.random() - 0.5) * 6;
        _shiftFormation(10, 0);
        _forceBallToZone('att', now);
        break;

      case 'goal_away':
        // Away team scores — ball goes into home goal
        eventDuration = 4500;
        shotSequenceActive = true;
        shotPhase = 0;
        shotTargetX = 2; // home goal (left side)
        shotTargetY = H / 2 + (Math.random() - 0.5) * 6;
        // Opponents push forward
        simPlayers.forEach(p => {
          if (p.isOpp) { p.shiftX = -8; p.shiftY = 0; }
        });
        break;

      case 'fulltime':
        // Players slow down, ball at center
        eventDuration = 3000;
        _resetToCenter(now);
        break;

      default:
        eventDuration = 2000;
        break;
    }
  }

  // Helper: force ball to a player in a specific zone
  function _forceBallToZone(zone, now) {
    const candidates = simPlayers.filter(p => !p.isOpp && classifyPlayerZone(p.baseX, false) === zone);
    if (candidates.length === 0) return;
    const target = candidates[Math.floor(Math.random() * candidates.length)];

    if (possessor) {
      passFromX = possessor.curX;
      passFromY = possessor.curY;
    } else {
      passFromX = parseFloat(simBall?.getAttribute('cx') || W / 2);
      passFromY = parseFloat(simBall?.getAttribute('cy') || H / 2);
    }

    passTarget = target;
    passToX = target.curX;
    passToY = target.curY;

    const dx = passToX - passFromX;
    const dy = passToY - passFromY;
    const dist = Math.hypot(dx, dy);
    const arcAmount = (Math.random() - 0.5) * Math.min(dist * 0.2, 5);
    passMidX = (passFromX + passToX) / 2 + (dist > 0 ? (-dy / dist) * arcAmount : 0);
    passMidY = (passFromY + passToY) / 2 + (dist > 0 ? (dx / dist) * arcAmount : 0);

    passDuration = Math.max(250, (dist / 50) * 1000);
    passStartTime = now;
    dwellUntil = 0;
  }

  // Helper: shift all home player base positions by dx, dy
  function _shiftFormation(dx, dy) {
    simPlayers.forEach(p => {
      if (!p.isOpp) {
        p.shiftX = dx;
        p.shiftY = dy;
      }
    });
  }

  // Helper: restore original formation positions
  function _restoreFormation() {
    simPlayers.forEach(p => {
      p.shiftX = 0;
      p.shiftY = 0;
    });
  }

  // Helper: move everyone toward center (halftime/fulltime)
  function _resetToCenter(now) {
    dwellUntil = now + 3000;
    possessor = null;
    passTarget = null;
    passStartTime = 0;
    _restoreFormation();
    // Pull players toward center
    simPlayers.forEach(p => {
      p.shiftX = (W / 2 - p.baseX) * 0.3;
      p.shiftY = (H / 2 - p.baseY) * 0.2;
    });
  }

  // Player zone classification for pass sequencing
  function classifyPlayerZone(bx, isOpp) {
    if (isOpp) return 'opp';
    if (bx < 10) return 'gk';
    if (bx < 30) return 'def';
    if (bx < 55) return 'mid';
    return 'att';
  }

  // Get players in a specific zone (home team only)
  function getPlayersInZone(zone) {
    return simPlayers.filter(p =>
      !p.isOpp && classifyPlayerZone(p.baseX, false) === zone
    );
  }

  // Pick a weighted random pass target based on play phase
  function pickPassTarget(fromPlayer) {
    const fromZone = classifyPlayerZone(fromPlayer.baseX, false);
    const homePlayers = simPlayers.filter(p => !p.isOpp && p !== fromPlayer);

    // Build weight map: prefer forward passing, with occasional back-passes
    const weights = homePlayers.map(p => {
      const toZone = classifyPlayerZone(p.baseX, false);
      const dist = Math.hypot(p.curX - fromPlayer.curX, p.curY - fromPlayer.curY);

      // Base weight — prefer medium distances (realistic passes)
      let w = 1;

      // Distance factor — too close or too far are less likely
      if (dist < 8) w *= 0.5;
      else if (dist < 25) w *= 2.0;
      else if (dist < 45) w *= 1.2;
      else w *= 0.3;

      // Phase-based directional preference
      if (playPhase <= 1) {
        // Build-up: prefer forward or lateral
        if (p.baseX > fromPlayer.baseX) w *= 2.5;
        else w *= 0.6; // occasional back pass
      } else if (playPhase === 2) {
        // Attack: strongly prefer attackers
        if (toZone === 'att') w *= 4;
        else if (toZone === 'mid') w *= 1.5;
        else w *= 0.3;
      } else if (playPhase === 3) {
        // Shot/cross: prefer strikers or back to midfield
        if (toZone === 'att') w *= 3;
        else if (toZone === 'mid') w *= 2;
        else w *= 0.5;
      }

      // Don't pass to GK unless in build-up
      if (toZone === 'gk' && playPhase > 0) w *= 0.1;

      return { player: p, weight: Math.max(w, 0.05) };
    });

    // Weighted random selection
    const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
    let r = Math.random() * totalWeight;
    for (const w of weights) {
      r -= w.weight;
      if (r <= 0) return w.player;
    }
    return weights[weights.length - 1].player;
  }

  // Initiate a pass from current possessor to target
  function initiatePass(now) {
    if (!possessor) {
      // Start with a defender or midfielder
      const starters = simPlayers.filter(p => !p.isOpp && !p.isGK);
      possessor = starters[Math.floor(Math.random() * starters.length)];
    }

    const target = pickPassTarget(possessor);
    passTarget = target;

    passFromX = possessor.curX;
    passFromY = possessor.curY;
    passToX = target.curX;
    passToY = target.curY;

    // Pass arc: perpendicular offset for curve
    const dx = passToX - passFromX;
    const dy = passToY - passFromY;
    const dist = Math.hypot(dx, dy);
    const arcAmount = (Math.random() - 0.5) * Math.min(dist * 0.3, 8);
    passMidX = (passFromX + passToX) / 2 + (-dy / dist) * arcAmount;
    passMidY = (passFromY + passToY) / 2 + (dx / dist) * arcAmount;

    // Pass speed: short = slower, long = faster
    const speed = 30 + dist * 1.2 + Math.random() * 10; // units per second
    passDuration = Math.max(300, (dist / speed) * 1000);

    passStartTime = now;

    // Advance play phase
    playPhase = (playPhase + 1) % 5;
    if (playPhase === 4) playPhase = 0; // reset to build-up
  }

  function startSimAnimation(containerId, formation, players, teamColor, teamColorAlt) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    // Create a fresh SVG for sim
    const simSvg = document.createElementNS(NS, 'svg');
    simSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    simSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    simSvg.style.width = '100%';
    simSvg.style.height = 'auto';

    // Reuse pitch drawing on the sim SVG
    const oldSvg = svg;
    const oldPlayerGroup = playerGroup;
    const oldTooltipGroup = tooltipGroup;

    svg = simSvg;
    drawPitch();

    // Add ball glow (underneath ball)
    const defs = simSvg.querySelector('defs');
    const glowFilter = document.createElementNS(NS, 'filter');
    glowFilter.setAttribute('id', 'ballGlow');
    glowFilter.setAttribute('x', '-50%');
    glowFilter.setAttribute('y', '-50%');
    glowFilter.setAttribute('width', '200%');
    glowFilter.setAttribute('height', '200%');
    const feGauss = document.createElementNS(NS, 'feGaussianBlur');
    feGauss.setAttribute('stdDeviation', '0.8');
    feGauss.setAttribute('result', 'glow');
    const feMerge = document.createElementNS(NS, 'feMerge');
    const feMN1 = document.createElementNS(NS, 'feMergeNode');
    feMN1.setAttribute('in', 'glow');
    const feMN2 = document.createElementNS(NS, 'feMergeNode');
    feMN2.setAttribute('in', 'SourceGraphic');
    feMerge.append(feMN1, feMN2);
    glowFilter.append(feGauss, feMerge);
    defs.append(glowFilter);

    // Ball trail (faint circle behind ball)
    simBallTrail = document.createElementNS(NS, 'circle');
    simBallTrail.setAttribute('cx', W / 2);
    simBallTrail.setAttribute('cy', H / 2);
    simBallTrail.setAttribute('r', 1.5);
    simBallTrail.setAttribute('fill', 'rgba(255,255,255,0.15)');
    svg.append(simBallTrail);

    // Ball
    simBall = document.createElementNS(NS, 'circle');
    simBall.setAttribute('cx', W / 2);
    simBall.setAttribute('cy', H / 2);
    simBall.setAttribute('r', 1);
    simBall.setAttribute('fill', '#fff');
    simBall.setAttribute('stroke', '#333');
    simBall.setAttribute('stroke-width', '0.2');
    simBall.setAttribute('class', 'sim-ball');
    simBall.setAttribute('filter', 'url(#ballGlow)');
    svg.append(simBall);

    // Render players
    const preset = FORMATIONS[formation] || FORMATIONS['4-3-3'];
    const positions = preset.positions;
    simPlayers = [];

    // Home team players
    players.forEach((player, i) => {
      if (i >= positions.length) return;
      const [bx, by] = positions[i];
      const color = i === 0 ? (teamColorAlt || '#ff9800') : (teamColor || '#42a5f5');

      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', bx);
      c.setAttribute('cy', by);
      c.setAttribute('r', 2.2);
      c.setAttribute('fill', color);
      c.setAttribute('stroke', 'rgba(255,255,255,0.9)');
      c.setAttribute('stroke-width', '0.35');

      const num = document.createElementNS(NS, 'text');
      num.setAttribute('x', bx);
      num.setAttribute('y', by + 0.6);
      num.setAttribute('text-anchor', 'middle');
      num.setAttribute('font-size', '1.6');
      num.setAttribute('font-weight', '700');
      num.setAttribute('font-family', 'Inter, sans-serif');
      num.setAttribute('fill', '#fff');
      num.setAttribute('pointer-events', 'none');
      num.textContent = player.number || (i + 1);

      playerGroup.append(c, num);
      simPlayers.push({
        circle: c, num, baseX: bx, baseY: by,
        curX: bx, curY: by, isGK: i === 0, isOpp: false, idx: i,
        // Per-player drift parameters (unique rhythm)
        driftPhase: Math.random() * Math.PI * 2,
        driftSpeed: 0.4 + Math.random() * 0.4,
        driftRange: i === 0 ? 1.5 : 2.5 + Math.random() * 1.5,
        shiftX: 0, shiftY: 0,
      });
    });

    // Opponent ghost players (mirrored, muted color)
    const oppFormation = FORMATIONS['4-3-3'].positions; // default opponent
    oppFormation.forEach((pos, i) => {
      const ox = W - pos[0];
      const oy = pos[1];
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', ox);
      c.setAttribute('cy', oy);
      c.setAttribute('r', 2);
      c.setAttribute('fill', 'rgba(239,83,80,0.5)');
      c.setAttribute('stroke', 'rgba(255,255,255,0.3)');
      c.setAttribute('stroke-width', '0.25');
      playerGroup.append(c);
      simPlayers.push({
        circle: c, num: null, baseX: ox, baseY: oy,
        curX: ox, curY: oy, isGK: i === 0, isOpp: true, idx: i,
        driftPhase: Math.random() * Math.PI * 2,
        driftSpeed: 0.3 + Math.random() * 0.3,
        driftRange: i === 0 ? 1.2 : 2 + Math.random() * 1.5,
        shiftX: 0, shiftY: 0,
      });
    });

    container.appendChild(simSvg);

    // Restore references for the tactical board SVG
    svg = oldSvg;
    playerGroup = oldPlayerGroup;
    tooltipGroup = oldTooltipGroup;

    // Reset passing state
    possessor = null;
    passTarget = null;
    playPhase = 0;
    dwellUntil = 0;
    lastEventTime = 0;

    // Start animation loop
    simRunning = true;
    simStartTime = performance.now();
    simAnimLoop();
  }

  function simAnimLoop() {
    if (!simRunning) return;

    const now = performance.now();
    const elapsed = (now - simStartTime) / 1000;

    // ── Event expiry ──
    if (activeEvent && eventStartTime > 0 && (now - eventStartTime) > eventDuration) {
      // Event ended — restore normal state
      if (activeEvent === 'press' || activeEvent === 'attack') {
        _restoreFormation();
      }
      shotSequenceActive = false;
      shotPhase = 0;
      activeEvent = null;
    }

    // ── Drift speed multiplier based on event ──
    let driftMult = 1.0;
    if (activeEvent === 'halftime' || activeEvent === 'fulltime') driftMult = 0.3;
    else if (activeEvent === 'intensity' || activeEvent === 'attack') driftMult = 1.6;
    else if (activeEvent === 'nerves') driftMult = 0.7;
    else if (activeEvent === 'secondhalf') driftMult = 1.3;

    // ── 1. Natural player drift (all players) ──
    simPlayers.forEach((p) => {
      const t = elapsed;
      const speed = p.driftSpeed * driftMult;
      const range = p.driftRange * (activeEvent === 'halftime' || activeEvent === 'fulltime' ? 0.4 : 1.0);

      const dx = Math.sin(t * speed + p.driftPhase) * range;
      const dy = Math.cos(t * speed * 0.7 + p.driftPhase * 1.3) * range * 0.6;

      // Apply formation shift from events
      const shiftX = p.shiftX || 0;
      const shiftY = p.shiftY || 0;

      let targetX = p.baseX + shiftX + dx;
      let targetY = p.baseY + shiftY + dy;

      // Opponent pressing: nearest opponent shifts toward ball
      if (p.isOpp && simBall) {
        const bx = parseFloat(simBall.getAttribute('cx'));
        const by = parseFloat(simBall.getAttribute('cy'));
        const distToBall = Math.hypot(p.baseX - bx, p.baseY - by);

        if (distToBall < 25) {
          const pullStrength = Math.max(0, 1 - distToBall / 25) * 4;
          targetX += (bx - p.baseX) * pullStrength * 0.15;
          targetY += (by - p.baseY) * pullStrength * 0.15;
        }

        // During 'attack' events, opponents drop back
        if (activeEvent === 'attack' || activeEvent === 'stoppage') {
          targetX += 5; // shift toward own goal
        }
      }

      // Possessor: stay near ball
      if (!p.isOpp && possessor === p && dwellUntil > now) {
        targetX = p.curX;
        targetY = p.curY;
      }

      // Smooth interpolation — faster during intense events
      const lerpRate = (activeEvent === 'intensity' || activeEvent === 'attack') ? 0.06 : 0.04;
      p.curX += (targetX - p.curX) * lerpRate;
      p.curY += (targetY - p.curY) * lerpRate;

      // Clamp to pitch
      p.curX = Math.max(2, Math.min(W - 2, p.curX));
      p.curY = Math.max(2, Math.min(H - 2, p.curY));

      p.circle.setAttribute('cx', p.curX);
      p.circle.setAttribute('cy', p.curY);
      if (p.num) {
        p.num.setAttribute('x', p.curX);
        p.num.setAttribute('y', p.curY + 0.6);
      }
    });

    // ── 2. Ball logic ──
    let ballX, ballY;

    // Shot sequence overrides normal passing
    if (shotSequenceActive && possessor) {
      const shotElapsed = now - eventStartTime;

      if (shotPhase === 0) {
        // Phase 0: rush — ball is with attacker, waiting for pass to arrive
        if (!passTarget && dwellUntil < now) {
          // Attacker has the ball — now shoot toward goal!
          shotPhase = 1;
          passFromX = possessor.curX;
          passFromY = possessor.curY;
          passToX = shotTargetX;
          passToY = shotTargetY;
          // Slight curve on shot
          const sdx = passToX - passFromX;
          const sdy = passToY - passFromY;
          const sdist = Math.hypot(sdx, sdy);
          passMidX = (passFromX + passToX) / 2 + (sdist > 0 ? (-sdy / sdist) * (Math.random() * 4 - 2) : 0);
          passMidY = (passFromY + passToY) / 2 + (sdist > 0 ? (sdx / sdist) * (Math.random() * 4 - 2) : 0);
          passDuration = 500 + Math.random() * 300; // fast shot
          passStartTime = now;
          passTarget = { curX: shotTargetX, curY: shotTargetY, isOpp: true }; // dummy target
        }
        // Otherwise ball is being passed to attacker — let normal pass logic handle it
        ballX = null; // fall through to normal logic
      }

      if (shotPhase === 1) {
        // Phase 1: ball flying toward goal
        if (passStartTime > 0) {
          const pt = Math.min((now - passStartTime) / passDuration, 1);
          const eased = pt < 0.5 ? 4 * pt * pt * pt : 1 - Math.pow(-2 * pt + 2, 3) / 2;
          const mt = 1 - eased;
          ballX = mt * mt * passFromX + 2 * mt * eased * passMidX + eased * eased * passToX;
          ballY = mt * mt * passFromY + 2 * mt * eased * passMidY + eased * eased * passToY;

          if (pt >= 1) {
            shotPhase = 2;
            // Ball near goal — brief pause then reset
            dwellUntil = now + 1200;
            passTarget = null;
            passStartTime = 0;
            ballX = shotTargetX;
            ballY = shotTargetY;
          }
        }
      }

      if (shotPhase === 2) {
        // Phase 2: ball at/near goal, pause before reset
        ballX = shotTargetX;
        ballY = shotTargetY;
        if (dwellUntil < now) {
          // Reset: ball back to center, shot sequence over
          shotSequenceActive = false;
          shotPhase = 0;
          possessor = null;
          passTarget = null;
          passStartTime = 0;
          dwellUntil = now + 500;
          if (simBall) {
            simBall.setAttribute('cx', W / 2);
            simBall.setAttribute('cy', H / 2);
          }
          ballX = W / 2;
          ballY = H / 2;
        }
      }
    }

    // Normal passing logic (if not overridden by shot)
    if (ballX == null) {
      if (dwellUntil > now && possessor) {
        ballX = possessor.curX;
        ballY = possessor.curY;

      } else if (passTarget && passStartTime > 0) {
        const passElapsed = now - passStartTime;
        const t = Math.min(passElapsed / passDuration, 1);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const mt = 1 - eased;
        ballX = mt * mt * passFromX + 2 * mt * eased * passMidX + eased * eased * passToX;
        ballY = mt * mt * passFromY + 2 * mt * eased * passMidY + eased * eased * passToY;

        if (t >= 1) {
          possessor = passTarget;
          passTarget = null;
          passStartTime = 0;
          // Dwell time varies by event
          let dwellTime = 400 + Math.random() * 800;
          if (activeEvent === 'intensity') dwellTime = 200 + Math.random() * 300;
          else if (activeEvent === 'halftime' || activeEvent === 'fulltime') dwellTime = 1500 + Math.random() * 1000;
          dwellUntil = now + dwellTime;
          ballX = possessor.curX;
          ballY = possessor.curY;
        }

      } else {
        initiatePass(now);
        ballX = possessor ? possessor.curX : W / 2;
        ballY = possessor ? possessor.curY : H / 2;
      }
    }

    // Clamp ball to pitch
    ballX = Math.max(2, Math.min(W - 2, ballX));
    ballY = Math.max(2, Math.min(H - 2, ballY));

    simBall.setAttribute('cx', ballX);
    simBall.setAttribute('cy', ballY);

    // Ball trail follows with slight lag
    if (simBallTrail) {
      const trailX = parseFloat(simBallTrail.getAttribute('cx'));
      const trailY = parseFloat(simBallTrail.getAttribute('cy'));
      simBallTrail.setAttribute('cx', trailX + (ballX - trailX) * 0.15);
      simBallTrail.setAttribute('cy', trailY + (ballY - trailY) * 0.15);
    }

    simAnimFrame = requestAnimationFrame(simAnimLoop);
  }

  function stopSimAnimation() {
    simRunning = false;
    if (simAnimFrame) {
      cancelAnimationFrame(simAnimFrame);
      simAnimFrame = null;
    }
    possessor = null;
    passTarget = null;
    activeEvent = null;
    shotSequenceActive = false;
    shotPhase = 0;
  }

  return {
    init,
    renderFormation,
    updateFormation,
    getFormations,
    getCustomPositions,
    resetCustomPositions,
    FORMATIONS,
    startSimAnimation,
    stopSimAnimation,
    triggerSimEvent,
  };
})();
