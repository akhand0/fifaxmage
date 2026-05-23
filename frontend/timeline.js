/* ═══════════════════════════════════════════════════
   FIFAxMage — Dual-Track Match Timeline
   ═══════════════════════════════════════════════════ */

const TimelineRenderer = (() => {
  const NS = 'http://www.w3.org/2000/svg';

  // Layout constants
  const PADDING_LEFT = 40;
  const PADDING_RIGHT = 20;
  const TOTAL_WIDTH = 800;
  const TOTAL_HEIGHT = 200;
  const TRACK_Y_REAL = 65;
  const TRACK_Y_SIM = 135;
  const CENTER_Y = 100;
  const TRACK_WIDTH = TOTAL_WIDTH - PADDING_LEFT - PADDING_RIGHT;

  // Event emoji map
  const EVENT_ICONS = {
    goal: '⚽',
    yellow_card: '🟨',
    red_card: '🟥',
    substitution: '🔄',
    tactical_change: '📋',
  };

  const EVENT_COLORS = {
    goal: '#00e676',
    yellow_card: '#ffd700',
    red_card: '#ef5350',
    substitution: '#42a5f5',
    tactical_change: '#ff9800',
  };

  let svg = null;

  function minuteToX(minute) {
    return PADDING_LEFT + (minute / 95) * TRACK_WIDTH;
  }

  function createSVG() {
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${TOTAL_WIDTH} ${TOTAL_HEIGHT}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.style.width = '100%';
    svg.style.height = 'auto';
    svg.style.minWidth = '600px';
    return svg;
  }

  function renderTimeline(realEvents, simulatedEvents, divergenceMinute) {
    svg.innerHTML = '';

    const defs = document.createElementNS(NS, 'defs');

    // Pulse animation for divergence
    const style = document.createElementNS(NS, 'style');
    style.textContent = `
      @keyframes divergePulse {
        0%, 100% { opacity: 0.3; r: 6; }
        50% { opacity: 0.8; r: 10; }
      }
      .diverge-pulse { animation: divergePulse 2s ease-in-out infinite; }
      .event-hover-area { cursor: pointer; }
      .event-hover-area:hover .event-detail { opacity: 1; }
    `;
    defs.append(style);

    // Glow filter
    const glowFilter = document.createElementNS(NS, 'filter');
    glowFilter.setAttribute('id', 'eventGlow');
    const feGaussian = document.createElementNS(NS, 'feGaussianBlur');
    feGaussian.setAttribute('stdDeviation', '2');
    feGaussian.setAttribute('result', 'glow');
    const feMerge = document.createElementNS(NS, 'feMerge');
    const feMergeNode1 = document.createElementNS(NS, 'feMergeNode');
    feMergeNode1.setAttribute('in', 'glow');
    const feMergeNode2 = document.createElementNS(NS, 'feMergeNode');
    feMergeNode2.setAttribute('in', 'SourceGraphic');
    feMerge.append(feMergeNode1, feMergeNode2);
    glowFilter.append(feGaussian, feMerge);
    defs.append(glowFilter);

    svg.append(defs);

    // Background
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', TOTAL_WIDTH);
    bg.setAttribute('height', TOTAL_HEIGHT);
    bg.setAttribute('fill', 'transparent');
    svg.append(bg);

    // Track labels
    const labelReal = createText(10, TRACK_Y_REAL + 1, 'REALITY', 7, '#9ea7c0', '700');
    labelReal.setAttribute('transform', `rotate(-90, 10, ${TRACK_Y_REAL})`);
    labelReal.setAttribute('text-anchor', 'middle');
    svg.append(labelReal);

    const labelSim = createText(10, TRACK_Y_SIM + 1, 'SIMULATED', 7, '#00e676', '700');
    labelSim.setAttribute('transform', `rotate(-90, 10, ${TRACK_Y_SIM})`);
    labelSim.setAttribute('text-anchor', 'middle');
    svg.append(labelSim);

    // Track lines
    svg.append(createLine(PADDING_LEFT, TRACK_Y_REAL, PADDING_LEFT + TRACK_WIDTH, TRACK_Y_REAL, 'rgba(255,255,255,0.15)', 1));
    svg.append(createLine(PADDING_LEFT, TRACK_Y_SIM, PADDING_LEFT + TRACK_WIDTH, TRACK_Y_SIM, 'rgba(0,230,118,0.15)', 1));

    // Minute markers
    for (let m = 0; m <= 90; m += 15) {
      const x = minuteToX(m);
      svg.append(createLine(x, TRACK_Y_REAL - 12, x, TRACK_Y_SIM + 12, 'rgba(255,255,255,0.05)', 0.5));
      svg.append(createText(x, TOTAL_HEIGHT - 5, `${m}'`, 7, '#5a6480', '500', 'middle'));
    }

    // Divergence point
    if (divergenceMinute != null) {
      const dx = minuteToX(divergenceMinute);

      // Vertical divergence line
      svg.append(createLine(dx, TRACK_Y_REAL - 15, dx, TRACK_Y_SIM + 15, 'rgba(255,215,0,0.6)', 1, '3,2'));

      // Pulse circle
      const pulse = document.createElementNS(NS, 'circle');
      pulse.setAttribute('cx', dx);
      pulse.setAttribute('cy', CENTER_Y);
      pulse.setAttribute('r', '6');
      pulse.setAttribute('fill', 'rgba(255,215,0,0.3)');
      pulse.setAttribute('class', 'diverge-pulse');
      svg.append(pulse);

      // Divergence dot
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', dx);
      dot.setAttribute('cy', CENTER_Y);
      dot.setAttribute('r', '3');
      dot.setAttribute('fill', '#ffd700');
      dot.setAttribute('filter', 'url(#eventGlow)');
      svg.append(dot);

      // Label
      svg.append(createText(dx, CENTER_Y - 14, `↓ CHANGE AT ${divergenceMinute}'`, 6, '#ffd700', '700', 'middle'));
    }

    // Render events on each track
    renderEvents(realEvents, TRACK_Y_REAL, false);
    renderEvents(simulatedEvents, TRACK_Y_SIM, true);
  }

  function renderEvents(events, trackY, isSimulated) {
    if (!events || events.length === 0) return;

    events.forEach((event) => {
      const x = minuteToX(event.minute);
      const color = EVENT_COLORS[event.type] || '#fff';
      const icon = EVENT_ICONS[event.type] || '●';

      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'event-hover-area');

      // Event connector line
      const connY = isSimulated ? trackY - 10 : trackY + 10;
      const markerY = isSimulated ? trackY - 18 : trackY + 18;

      g.append(createLine(x, trackY, x, connY, color + '60', 0.8));

      // Event marker circle
      const marker = document.createElementNS(NS, 'circle');
      marker.setAttribute('cx', x);
      marker.setAttribute('cy', markerY);
      marker.setAttribute('r', '5');
      marker.setAttribute('fill', color + '20');
      marker.setAttribute('stroke', color);
      marker.setAttribute('stroke-width', '0.8');
      marker.setAttribute('class', 'timeline-event-marker');
      g.append(marker);

      // Event icon
      const iconText = document.createElementNS(NS, 'text');
      iconText.setAttribute('x', x);
      iconText.setAttribute('y', markerY + 2.5);
      iconText.setAttribute('text-anchor', 'middle');
      iconText.setAttribute('font-size', '6');
      iconText.setAttribute('pointer-events', 'none');
      iconText.textContent = icon;
      g.append(iconText);

      // Hover detail tooltip
      const detailG = document.createElementNS(NS, 'g');
      detailG.setAttribute('class', 'event-detail');
      detailG.style.opacity = '0';
      detailG.style.transition = 'opacity 0.15s ease';
      detailG.style.pointerEvents = 'none';

      const detailY = isSimulated ? markerY + 12 : markerY - 12;
      const desc = event.description || `${event.type} at ${event.minute}'`;
      const detailWidth = desc.length * 3.5 + 6;

      const detailBg = document.createElementNS(NS, 'rect');
      detailBg.setAttribute('x', Math.max(PADDING_LEFT, x - detailWidth / 2));
      detailBg.setAttribute('y', detailY - 5);
      detailBg.setAttribute('width', detailWidth);
      detailBg.setAttribute('height', 10);
      detailBg.setAttribute('rx', '2');
      detailBg.setAttribute('fill', 'rgba(10,14,26,0.95)');
      detailBg.setAttribute('stroke', color + '40');
      detailBg.setAttribute('stroke-width', '0.5');

      const detailText = createText(
        Math.max(PADDING_LEFT + detailWidth / 2, x),
        detailY + 1,
        desc,
        5,
        '#f0f0f0',
        '500',
        'middle'
      );

      detailG.append(detailBg, detailText);
      g.append(detailG);

      // Hover events
      g.addEventListener('mouseenter', () => { detailG.style.opacity = '1'; });
      g.addEventListener('mouseleave', () => { detailG.style.opacity = '0'; });

      svg.append(g);
    });
  }

  /* ── SVG Helpers ── */
  function createLine(x1, y1, x2, y2, stroke, sw, dashArray) {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1);
    l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    l.setAttribute('stroke', stroke);
    l.setAttribute('stroke-width', sw);
    if (dashArray) l.setAttribute('stroke-dasharray', dashArray);
    return l;
  }

  function createText(x, y, content, fontSize, fill, fontWeight, anchor) {
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', x);
    t.setAttribute('y', y);
    t.setAttribute('font-size', fontSize);
    t.setAttribute('font-weight', fontWeight || '400');
    t.setAttribute('font-family', 'Inter, sans-serif');
    t.setAttribute('fill', fill || '#fff');
    if (anchor) t.setAttribute('text-anchor', anchor);
    t.textContent = content;
    return t;
  }

  /* ── Init ── */
  function init(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return null;
    container.innerHTML = '';
    createSVG();
    container.appendChild(svg);
    return svg;
  }

  return {
    init,
    renderTimeline,
  };
})();
