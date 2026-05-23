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

    players.forEach((player, i) => {
      if (i >= positions.length) return;
      const [x, y] = positions[i];
      const color = i === 0 ? (teamColorAlt || '#ff9800') : (teamColor || '#42a5f5');

      // Player circle
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'player-marker');
      g.setAttribute('data-index', i);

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

      // Hover events
      g.addEventListener('mouseenter', () => { tooltipG.style.opacity = '1'; });
      g.addEventListener('mouseleave', () => { tooltipG.style.opacity = '0'; });
    });
  }

  /* ── Update Formation (with animation) ── */
  function updateFormation(newFormation, players, teamColor, teamColorAlt) {
    const preset = FORMATIONS[newFormation];
    if (!preset) return;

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
  let simPlayers = [];   // [{circle, num, baseX, baseY}]
  let simStartTime = 0;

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

    // Add ball
    simBall = document.createElementNS(NS, 'circle');
    simBall.setAttribute('cx', W / 2);
    simBall.setAttribute('cy', H / 2);
    simBall.setAttribute('r', 1);
    simBall.setAttribute('fill', '#fff');
    simBall.setAttribute('stroke', '#333');
    simBall.setAttribute('stroke-width', '0.2');
    simBall.setAttribute('class', 'sim-ball');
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
      simPlayers.push({ circle: c, num, baseX: bx, baseY: by, isGK: i === 0 });
    });

    // Opponent ghost players (mirrored, muted color)
    const oppPositions = FORMATIONS['4-3-3'].positions; // default opponent
    oppPositions.forEach((pos, i) => {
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
      simPlayers.push({ circle: c, num: null, baseX: ox, baseY: oy, isGK: i === 0, isOpp: true });
    });

    container.appendChild(simSvg);

    // Restore references for the tactical board SVG
    svg = oldSvg;
    playerGroup = oldPlayerGroup;
    tooltipGroup = oldTooltipGroup;

    // Start animation loop
    simRunning = true;
    simStartTime = performance.now();
    simAnimLoop();
  }

  function simAnimLoop() {
    if (!simRunning) return;

    const elapsed = (performance.now() - simStartTime) / 1000;

    simPlayers.forEach((p, i) => {
      // Each player drifts around their base position
      const speed = p.isGK ? 0.3 : (p.isOpp ? 0.6 : 0.8);
      const range = p.isGK ? 1.5 : (p.isOpp ? 3 : 4);
      const phase = i * 1.37; // offset each player

      const dx = Math.sin(elapsed * speed + phase) * range;
      const dy = Math.cos(elapsed * speed * 0.7 + phase * 0.8) * range * 0.7;

      const nx = Math.max(2, Math.min(W - 2, p.baseX + dx));
      const ny = Math.max(2, Math.min(H - 2, p.baseY + dy));

      p.circle.setAttribute('cx', nx);
      p.circle.setAttribute('cy', ny);
      if (p.num) {
        p.num.setAttribute('x', nx);
        p.num.setAttribute('y', ny + 0.6);
      }
    });

    // Ball movement — follows a more dynamic path
    const ballX = W / 2 + Math.sin(elapsed * 1.2) * 30 + Math.sin(elapsed * 0.5) * 15;
    const ballY = H / 2 + Math.cos(elapsed * 0.9) * 20 + Math.cos(elapsed * 0.4) * 8;
    simBall.setAttribute('cx', Math.max(2, Math.min(W - 2, ballX)));
    simBall.setAttribute('cy', Math.max(2, Math.min(H - 2, ballY)));

    simAnimFrame = requestAnimationFrame(simAnimLoop);
  }

  function stopSimAnimation() {
    simRunning = false;
    if (simAnimFrame) {
      cancelAnimationFrame(simAnimFrame);
      simAnimFrame = null;
    }
  }

  return {
    init,
    renderFormation,
    updateFormation,
    getFormations,
    FORMATIONS,
    startSimAnimation,
    stopSimAnimation,
  };
})();
