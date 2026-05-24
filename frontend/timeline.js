/* ═══════════════════════════════════════════════════
   FIFAxMage — Enhanced Match Timeline Visualization
   ═══════════════════════════════════════════════════ */

const TimelineRenderer = (() => {
  const NS = 'http://www.w3.org/2000/svg';

  // Layout
  const W = 900;
  const H = 260;
  const PAD_L = 50;
  const PAD_R = 30;
  const BAR_W = W - PAD_L - PAD_R;
  const CENTER_Y = H / 2;
  const BAR_H = 4;
  const TRACK_REAL_Y = CENTER_Y - 40;
  const TRACK_SIM_Y = CENTER_Y + 40;

  const EVENT_ICONS = {
    goal: '⚽',
    yellow_card: '🟨',
    red_card: '🟥',
    substitution: '🔄',
    tactical_change: '📋',
    chance: '🎯',
  };

  const EVENT_COLORS = {
    goal: '#00e676',
    yellow_card: '#ffd700',
    red_card: '#ef5350',
    substitution: '#42a5f5',
    tactical_change: '#ff9800',
    chance: '#ab47bc',
  };

  let svg = null;

  function minuteToX(minute) {
    return PAD_L + (Math.min(minute, 95) / 95) * BAR_W;
  }

  function createSVG() {
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.style.width = '100%';
    svg.style.height = 'auto';
    svg.style.minWidth = '500px';
    return svg;
  }

  function renderTimeline(realEvents, simulatedEvents, divergenceMinute) {
    svg.innerHTML = '';

    const defs = document.createElementNS(NS, 'defs');

    // Styles
    const style = document.createElementNS(NS, 'style');
    style.textContent = `
      @keyframes divergePulse {
        0%, 100% { opacity: 0.3; r: 8; }
        50% { opacity: 0.8; r: 12; }
      }
      .diverge-pulse { animation: divergePulse 2s ease-in-out infinite; }
      .tl-event { cursor: pointer; }
      .tl-event:hover .tl-tooltip { opacity: 1; }
      .tl-event:hover .tl-marker { r: 8; }
    `;
    defs.append(style);

    // Glow filter
    const glowFilter = document.createElementNS(NS, 'filter');
    glowFilter.setAttribute('id', 'tlGlow');
    const feG = document.createElementNS(NS, 'feGaussianBlur');
    feG.setAttribute('stdDeviation', '2');
    feG.setAttribute('result', 'glow');
    const feM = document.createElementNS(NS, 'feMerge');
    const feMN1 = document.createElementNS(NS, 'feMergeNode');
    feMN1.setAttribute('in', 'glow');
    const feMN2 = document.createElementNS(NS, 'feMergeNode');
    feMN2.setAttribute('in', 'SourceGraphic');
    feM.append(feMN1, feMN2);
    glowFilter.append(feG, feM);
    defs.append(glowFilter);

    svg.append(defs);

    // ── Minute grid ──
    for (let m = 0; m <= 90; m += 15) {
      const x = minuteToX(m);
      svg.append(makeLine(x, 30, x, H - 20, 'rgba(255,255,255,0.04)', 0.5));
      svg.append(makeText(x, H - 8, `${m}'`, 9, '#5a6480', '500', 'middle'));
    }

    // ── Track labels ──
    svg.append(makeText(10, TRACK_REAL_Y + 4, 'REALITY', 9, '#9ea7c0', '700'));
    svg.append(makeText(10, TRACK_SIM_Y + 4, 'YOUR', 9, '#00e676', '700'));

    // ── Timeline bars ──
    // Reality bar (full width, muted)
    svg.append(makeRect(PAD_L, TRACK_REAL_Y - BAR_H / 2, BAR_W, BAR_H, 'rgba(255,255,255,0.08)', 2));

    // Simulated bar (full width, green tint)
    svg.append(makeRect(PAD_L, TRACK_SIM_Y - BAR_H / 2, BAR_W, BAR_H, 'rgba(0,230,118,0.08)', 2));

    // ── Center divider line ──
    svg.append(makeLine(PAD_L, CENTER_Y, PAD_L + BAR_W, CENTER_Y, 'rgba(255,255,255,0.03)', 0.5));

    // ── Divergence point ──
    if (divergenceMinute != null) {
      const dx = minuteToX(divergenceMinute);

      // Dashed vertical line
      svg.append(makeLine(dx, TRACK_REAL_Y - 20, dx, TRACK_SIM_Y + 20, 'rgba(255,215,0,0.5)', 1.5, '4,3'));

      // Pulse
      const pulse = document.createElementNS(NS, 'circle');
      pulse.setAttribute('cx', dx);
      pulse.setAttribute('cy', CENTER_Y);
      pulse.setAttribute('r', '8');
      pulse.setAttribute('fill', 'rgba(255,215,0,0.2)');
      pulse.setAttribute('class', 'diverge-pulse');
      svg.append(pulse);

      // Dot
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', dx);
      dot.setAttribute('cy', CENTER_Y);
      dot.setAttribute('r', '4');
      dot.setAttribute('fill', '#ffd700');
      dot.setAttribute('filter', 'url(#tlGlow)');
      svg.append(dot);

      // Label
      svg.append(makeText(dx, CENTER_Y - 18, `TACTICAL CHANGE ${divergenceMinute}'`, 8, '#ffd700', '700', 'middle'));

      // "Before" and "After" zone shading
      svg.append(makeRect(PAD_L, TRACK_SIM_Y - BAR_H / 2, dx - PAD_L, BAR_H, 'rgba(255,255,255,0.03)', 2));
      svg.append(makeRect(dx, TRACK_SIM_Y - BAR_H / 2, PAD_L + BAR_W - dx, BAR_H, 'rgba(0,230,118,0.12)', 2));
    }

    // ── Render events ──
    renderEvents(realEvents, TRACK_REAL_Y, false);
    renderEvents(simulatedEvents, TRACK_SIM_Y, true);

    // ── Legend ──
    let legendX = PAD_L;
    const legendY = 16;
    for (const [type, icon] of Object.entries(EVENT_ICONS)) {
      const color = EVENT_COLORS[type] || '#fff';
      const label = type.replace(/_/g, ' ');

      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', legendX);
      dot.setAttribute('cy', legendY);
      dot.setAttribute('r', '4');
      dot.setAttribute('fill', color + '30');
      dot.setAttribute('stroke', color);
      dot.setAttribute('stroke-width', '0.8');
      svg.append(dot);

      svg.append(makeText(legendX + 7, legendY + 3, `${icon} ${label}`, 7, '#8890a5', '500'));
      legendX += label.length * 5.5 + 30;
    }
  }

  function renderEvents(events, trackY, isSimulated) {
    if (!events || events.length === 0) return;

    // Sort by minute for consistent rendering
    const sorted = [...events].sort((a, b) => a.minute - b.minute);

    // Group events by minute to avoid overlapping
    const stacked = {};
    sorted.forEach(e => {
      const min = e.minute;
      if (!stacked[min]) stacked[min] = [];
      stacked[min].push(e);
    });

    Object.entries(stacked).forEach(([min, evts]) => {
      evts.forEach((event, stackIdx) => {
        const x = minuteToX(event.minute);
        const color = EVENT_COLORS[event.type] || '#fff';
        const icon = EVENT_ICONS[event.type] || '●';
        const yOff = stackIdx * (isSimulated ? 16 : -16);

        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'tl-event');

        // Connector from bar to marker
        const markerY = isSimulated ? trackY + 18 + yOff : trackY - 18 + yOff;
        g.append(makeLine(x, trackY, x, markerY, color + '40', 1));

        // Marker on the bar
        const barDot = document.createElementNS(NS, 'circle');
        barDot.setAttribute('cx', x);
        barDot.setAttribute('cy', trackY);
        barDot.setAttribute('r', '3');
        barDot.setAttribute('fill', color);
        g.append(barDot);

        // Event marker circle
        const marker = document.createElementNS(NS, 'circle');
        marker.setAttribute('cx', x);
        marker.setAttribute('cy', markerY);
        marker.setAttribute('r', '6');
        marker.setAttribute('fill', color + '20');
        marker.setAttribute('stroke', color);
        marker.setAttribute('stroke-width', '1');
        marker.setAttribute('class', 'tl-marker');
        marker.style.transition = 'r 0.15s ease';
        g.append(marker);

        // Goal markers get a glow
        if (event.type === 'goal') {
          marker.setAttribute('filter', 'url(#tlGlow)');
          marker.setAttribute('fill', color + '40');
        }

        // Icon
        const iconText = document.createElementNS(NS, 'text');
        iconText.setAttribute('x', x);
        iconText.setAttribute('y', markerY + 3);
        iconText.setAttribute('text-anchor', 'middle');
        iconText.setAttribute('font-size', '8');
        iconText.setAttribute('pointer-events', 'none');
        iconText.textContent = icon;
        g.append(iconText);

        // Tooltip (hidden, shown on hover)
        const tooltipG = document.createElementNS(NS, 'g');
        tooltipG.setAttribute('class', 'tl-tooltip');
        tooltipG.style.opacity = '0';
        tooltipG.style.transition = 'opacity 0.15s ease';
        tooltipG.style.pointerEvents = 'none';

        const desc = event.description || event.player
          ? `${event.minute}' ${icon} ${event.player || ''} ${event.description || event.type}`
          : `${event.minute}' ${event.type}`;
        const tooltipW = Math.min(desc.length * 4 + 8, 200);
        const tooltipY = isSimulated ? markerY + 12 : markerY - 16;

        const tooltipBg = document.createElementNS(NS, 'rect');
        tooltipBg.setAttribute('x', Math.max(PAD_L, Math.min(W - PAD_R - tooltipW, x - tooltipW / 2)));
        tooltipBg.setAttribute('y', tooltipY);
        tooltipBg.setAttribute('width', tooltipW);
        tooltipBg.setAttribute('height', 14);
        tooltipBg.setAttribute('rx', '3');
        tooltipBg.setAttribute('fill', 'rgba(10,14,26,0.95)');
        tooltipBg.setAttribute('stroke', color + '40');
        tooltipBg.setAttribute('stroke-width', '0.5');

        const tooltipText = makeText(
          Math.max(PAD_L + tooltipW / 2, Math.min(W - PAD_R - tooltipW / 2, x)),
          tooltipY + 9,
          desc,
          6.5,
          '#f0f0f0',
          '500',
          'middle'
        );

        tooltipG.append(tooltipBg, tooltipText);
        g.append(tooltipG);

        svg.append(g);
      });
    });
  }

  /* ── SVG Helpers ── */
  function makeLine(x1, y1, x2, y2, stroke, sw, dashArray) {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1);
    l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    l.setAttribute('stroke', stroke);
    l.setAttribute('stroke-width', sw);
    if (dashArray) l.setAttribute('stroke-dasharray', dashArray);
    return l;
  }

  function makeRect(x, y, w, h, fill, rx) {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x); r.setAttribute('y', y);
    r.setAttribute('width', Math.max(0, w)); r.setAttribute('height', h);
    r.setAttribute('fill', fill);
    if (rx) r.setAttribute('rx', rx);
    return r;
  }

  function makeText(x, y, content, fontSize, fill, fontWeight, anchor) {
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
