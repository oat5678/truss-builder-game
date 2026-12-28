/*************************************************************************
 * game/renderer/svgCanvas.js
 * Live Structural Canvas (Interactive SVG) สำหรับ Long-Span Cantilever Truss
 * - แสดงโครงหลังคา 67.00 ม. (24+22+21 ม., ปลายตัด 0.50 ม. flip_up)
 * - เสา R1/R2 Roller และเสาหลัก R3 Pinned
 * - จุดค้ำยัน Sub-Truss ทุก 2 ช่อง (สี่เหลี่ยมสีฟ้าใต้ B2, B4, ..., B24)
 * - เปลี่ยนสีชิ้นส่วนตาม DCR จริง + Deformed Shape + เอฟเฟกต์น้ำฝน/ลม/แผ่นดินไหว
 *************************************************************************/

import { formatPmmPercent, isOverstressed } from '../engine/gameFeaBridge.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_W = 1160;
const VIEW_H = 430;
const ORIGIN_X = 64;
const SPAN_PX = 936;
const TOTAL_LEN_M = 67.0;
const BOT_ELEV_M = 17.0;
const BASE_Y = 278;
const Z_SCALE = 38;
const GROUND_Y = 368;
const VISUAL_DISP_SCALE = 220; // px per meter (soft-clamped beyond 85px)
const MAX_VISUAL_DISP_PX = 92;

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      node.setAttribute(k, String(v));
    }
  }
  if (parent) parent.appendChild(node);
  return node;
}

function softClampPx(px) {
  if (Math.abs(px) <= 1e-6) return 0;
  return MAX_VISUAL_DISP_PX * Math.tanh(px / MAX_VISUAL_DISP_PX);
}

function mapBaseX(yM) {
  return ORIGIN_X + (yM / TOTAL_LEN_M) * SPAN_PX;
}

function mapBaseY(zM) {
  return BASE_Y - (zM - BOT_ELEV_M) * Z_SCALE;
}

function getSkyStops(theme) {
  switch (theme) {
    case 'monsoon':
      return ['#0c1c2e', '#102940', '#16354d'];
    case 'typhoon':
      return ['#131f2e', '#1c2b3c', '#263442'];
    case 'seismic_down':
      return ['#1b1424', '#261829', '#301c2d'];
    case 'seismic_up':
      return ['#17162e', '#231e3d', '#2c2440'];
    case 'seismic':
      return ['#161829', '#201e33', '#2a2234'];
    default:
      return ['#0c1a2a', '#102437', '#142f42'];
  }
}

function getMemberColor(member, isTesting, loadFactor) {
  if (!isTesting && loadFactor <= 0.001) {
    return member.grade === 'reinforced' ? '#a855f7' : '#38bdf8';
  }
  const liveDcr = member.pmmRatio * Math.max(loadFactor, 0);
  if (isOverstressed(liveDcr)) return '#ef4444';
  if (liveDcr >= 0.75) return '#fbbf24';
  return '#22c55e';
}

export function createSvgCanvas({ svgEl, onNodeClick, onMemberClick, onMemberHover }) {
  svgEl.setAttribute('viewBox', `0 0 ${VIEW_W} ${VIEW_H}`);

  let lastState = null;
  let lastLevel = null;
  let previewLineEl = null;

  function toSvgPoint(clientX, clientY) {
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    return pt.matrixTransform(ctm.inverse());
  }

  function handleClick(e) {
    const nodeTarget = e.target.closest('[data-node-id]');
    if (nodeTarget && onNodeClick) {
      e.stopPropagation();
      onNodeClick(Number(nodeTarget.getAttribute('data-node-id')));
      return;
    }
    const memberTarget = e.target.closest('[data-member-code]');
    if (memberTarget && onMemberClick) {
      e.stopPropagation();
      onMemberClick(memberTarget.getAttribute('data-member-code'));
    }
  }

  function handlePointerOver(e) {
    const memberTarget = e.target.closest('[data-member-code]');
    if (memberTarget && onMemberHover) {
      onMemberHover(memberTarget.getAttribute('data-member-code'));
    }
  }

  function handlePointerOut(e) {
    const memberTarget = e.target.closest('[data-member-code]');
    if (memberTarget && onMemberHover) {
      onMemberHover(null);
    }
  }

  function handleMouseMove(e) {
    if (!previewLineEl || !lastState || lastState.selectedNodeId === null) return;
    const pt = toSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    previewLineEl.setAttribute('x2', String(pt.x));
    previewLineEl.setAttribute('y2', String(pt.y));
    previewLineEl.style.display = 'inline';
  }

  svgEl.addEventListener('click', handleClick);
  svgEl.addEventListener('pointerover', handlePointerOver);
  svgEl.addEventListener('pointerout', handlePointerOut);
  svgEl.addEventListener('mousemove', handleMouseMove);

  function renderDefs(defs, theme) {
    const [s0, s1, s2] = getSkyStops(theme);
    const sky = el('linearGradient', { id: 'bpSkyGrad', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    el('stop', { offset: '0%', 'stop-color': s0 }, sky);
    el('stop', { offset: '62%', 'stop-color': s1 }, sky);
    el('stop', { offset: '100%', 'stop-color': s2 }, sky);

    const colGrad = el('linearGradient', { id: 'hexColGrad', x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#1e3a5f' }, colGrad);
    el('stop', { offset: '38%', 'stop-color': '#38bdf8', 'stop-opacity': '0.55' }, colGrad);
    el('stop', { offset: '55%', 'stop-color': '#0f2942' }, colGrad);
    el('stop', { offset: '100%', 'stop-color': '#1e3a5f' }, colGrad);

    const gridSmall = el('pattern', {
      id: 'bpGridSmall',
      width: 24,
      height: 24,
      patternUnits: 'userSpaceOnUse'
    }, defs);
    el('path', {
      d: 'M 24 0 L 0 0 0 24',
      fill: 'none',
      stroke: 'rgba(148,163,184,0.06)',
      'stroke-width': 1
    }, gridSmall);

    const gridBig = el('pattern', {
      id: 'bpGridBig',
      width: 96,
      height: 96,
      patternUnits: 'userSpaceOnUse'
    }, defs);
    el('rect', { width: 96, height: 96, fill: 'url(#bpGridSmall)' }, gridBig);
    el('path', {
      d: 'M 96 0 L 0 0 0 96',
      fill: 'none',
      stroke: 'rgba(56,189,248,0.09)',
      'stroke-width': 1
    }, gridBig);
  }

  function renderBackdrop(g, geom, theme) {
    el('rect', { x: 0, y: 0, width: VIEW_W, height: VIEW_H, fill: 'url(#bpSkyGrad)' }, g);
    el('rect', { x: 0, y: 0, width: VIEW_W, height: GROUND_Y, fill: 'url(#bpGridBig)' }, g);

    // Subtle ground horizon slab
    el('rect', { x: 0, y: GROUND_Y, width: VIEW_W, height: VIEW_H - GROUND_Y, fill: '#0a131f' }, g);
    el('line', {
      x1: 0, y1: GROUND_Y, x2: VIEW_W, y2: GROUND_Y,
      stroke: theme === 'seismic_down'
        ? 'rgba(248,113,113,0.55)'
        : theme === 'seismic_up'
          ? 'rgba(251,191,36,0.55)'
          : 'rgba(148,163,184,0.3)',
      'stroke-width': 1.5
    }, g);

    // Subtle translucent structural zone behind the 21m cantilever
    const xR3 = mapBaseX(geom.ySup3);
    const xTip = mapBaseX(geom.totalLength);
    el('rect', {
      x: xR3, y: 58, width: xTip - xR3, height: GROUND_Y - 58,
      fill: theme === 'typhoon'
        ? 'rgba(245,158,11,0.05)'
        : theme === 'monsoon'
          ? 'rgba(56,189,248,0.055)'
          : 'rgba(110,231,183,0.03)'
    }, g);

    // Vertical gridlines & span dimension markers
    const axes = [
      { y: 0, label: 'R1 (0.0m)' },
      { y: geom.ySup2, label: `R2 (${geom.ySup2.toFixed(0)}m)` },
      { y: geom.ySup3, label: `R3 (${geom.ySup3.toFixed(0)}m)` },
      { y: geom.totalLength, label: `TIP (${geom.totalLength.toFixed(0)}m)` }
    ];
    for (const ax of axes) {
      const x = mapBaseX(ax.y);
      el('line', {
        x1: x, y1: 58, x2: x, y2: GROUND_Y,
        stroke: ax.y === geom.ySup3 ? 'rgba(56,189,248,0.35)' : 'rgba(148,163,184,0.2)',
        'stroke-dasharray': '4 5',
        'stroke-width': 1
      }, g);
      const t = el('text', {
        x, y: 52,
        'text-anchor': 'middle',
        fill: ax.y === geom.ySup3 ? '#7dd3fc' : '#64748b',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 10.5,
        'font-weight': 600
      }, g);
      t.textContent = ax.label;
    }

    // Span dimension arrows along top (y = 72)
    const spans = [
      { y1: 0, y2: geom.ySup2, text: `${geom.s1.toFixed(1)} m` },
      { y1: geom.ySup2, y2: geom.ySup3, text: `${geom.s2.toFixed(1)} m` },
      { y1: geom.ySup3, y2: geom.totalLength, text: `${geom.s3.toFixed(1)} m CANTILEVER` }
    ];
    for (const sp of spans) {
      const x1 = mapBaseX(sp.y1);
      const x2 = mapBaseX(sp.y2);
      const xm = 0.5 * (x1 + x2);
      el('line', {
        x1: x1 + 4, y1: 72, x2: x2 - 4, y2: 72,
        stroke: sp.y1 === geom.ySup3 ? 'rgba(110,231,183,0.45)' : 'rgba(148,163,184,0.28)',
        'stroke-width': 1
      }, g);
      const t = el('text', {
        x: xm, y: 67,
        'text-anchor': 'middle',
        fill: sp.y1 === geom.ySup3 ? '#6ee7b7' : '#94a3b8',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 10,
        'font-weight': 600
      }, g);
      t.textContent = sp.text;
    }

    // Bottom chord elevation label
    const elTxt = el('text', {
      x: 16, y: BASE_Y + 4,
      fill: '#64748b',
      'font-family': 'JetBrains Mono, monospace',
      'font-size': 10
    }, g);
    elTxt.textContent = '+17.0m';
  }

  function renderEnvironmentFX(g, geom, theme, loadFactor, phaseCode, activeCaseRes, getNodePt) {
    const lf = Math.max(0, Math.min(1, loadFactor));

    if (theme === 'monsoon') {
      // Falling rain streaks during active load test
      if (lf > 0.02) {
        const rainGroup = el('g', { opacity: String(0.25 + lf * 0.65) }, g);
        const xStart = mapBaseX(0);
        const xEnd = mapBaseX(geom.totalLength);
        for (let i = 0; i < 30; i++) {
          const rx = xStart + ((i * 73) % Math.max(100, xEnd - xStart));
          const ry = 70 + ((i * 59) % 190);
          el('line', {
            x1: rx, y1: ry, x2: rx + 6, y2: ry + 20,
            stroke: '#7dd3fc',
            'stroke-width': 1.2,
            'stroke-linecap': 'round',
            class: 'fx-rain-streak',
            style: `animation-delay:${(i % 7) * 0.11}s`
          }, rainGroup);
        }
      }

      // 4 gutter tanks at exact geom.gutters coordinates
      for (const gt of geom.gutters) {
        const gx = mapBaseX(gt.y);
        const leftPt = getNodePt(gt.topNodeLeft);
        const rightPt = getNodePt(gt.topNodeRight);
        const gy = leftPt.y + (rightPt.y - leftPt.y) * gt.ratioRight;
        const w = 18;
        const h = 14;
        const waterH = h * Math.max(0.12, lf);
        const box = el('g', {}, g);
        el('rect', {
          x: gx - w / 2, y: gy - h - 7, width: w, height: h, rx: 2,
          fill: 'rgba(15,23,42,0.88)',
          stroke: '#38bdf8',
          'stroke-width': 1.3
        }, box);
        el('rect', {
          x: gx - w / 2 + 1.5, y: gy - waterH - 8.5, width: w - 3, height: Math.max(1.5, waterH - 1.5),
          fill: lf > 0.05 ? '#0ea5e9' : 'rgba(56,189,248,0.35)'
        }, box);
        const lbl = el('text', {
          x: gx, y: gy - h - 11,
          'text-anchor': 'middle',
          fill: '#7dd3fc',
          'font-family': 'JetBrains Mono, monospace',
          'font-size': 8.5,
          'font-weight': 600
        }, box);
        lbl.textContent = `G${gt.id}`;
      }
      return;
    }

    if (theme === 'typhoon') {
      const opacity = lf > 0.01 ? 0.35 + lf * 0.65 : 0.25;
      const windGroup = el('g', { opacity: String(opacity) }, g);
      // Upward uplift arrows beneath the 21m cantilever
      for (let i = 17; i <= 24; i++) {
        const pt = getNodePt(i);
        const arrowLen = 22 + lf * 26;
        const yBot = pt.y + 42;
        const yTop = yBot - arrowLen;
        const ag = el('g', {
          class: lf > 0.02 ? 'fx-wind-arrow' : '',
          style: `animation-delay:${(i - 17) * 0.1}s`
        }, windGroup);
        el('line', {
          x1: pt.x, y1: yBot, x2: pt.x, y2: yTop,
          stroke: '#fbbf24', 'stroke-width': 2.2, 'stroke-linecap': 'round'
        }, ag);
        el('polygon', {
          points: `${pt.x},${yTop - 6} ${pt.x - 4.5},${yTop + 2} ${pt.x + 4.5},${yTop + 2}`,
          fill: '#fbbf24'
        }, ag);
      }
      // Subtle upward arrows on interior spans
      for (let i = 2; i <= 14; i += 4) {
        const pt = getNodePt(i);
        const yBot = pt.y + 34;
        const yTop = yBot - (14 + lf * 14);
        el('line', {
          x1: pt.x, y1: yBot, x2: pt.x, y2: yTop,
          stroke: 'rgba(251,191,36,0.55)', 'stroke-width': 1.5
        }, windGroup);
        el('polygon', {
          points: `${pt.x},${yTop - 5} ${pt.x - 3.5},${yTop + 1} ${pt.x + 3.5},${yTop + 1}`,
          fill: 'rgba(251,191,36,0.65)'
        }, windGroup);
      }
      return;
    }

    if (theme === 'seismic_down' || theme === 'seismic_up' || theme === 'seismic') {
      const isUp = theme === 'seismic_up';
      const waveOpacity = lf > 0.02 ? 0.92 : 0.45;
      const waveY = GROUND_Y - 1;

      if (isUp) {
        // Double sinusoidal uplift ground wave (Amber + Violet)
        let d1 = `M 16 ${waveY}`;
        let d2 = `M 16 ${waveY}`;
        for (let x = 16; x <= VIEW_W - 16; x += 28) {
          const amp = lf > 0.02 ? 5.5 + lf * 3.5 : 3.5;
          d1 += ` Q ${x + 7} ${waveY - amp} ${x + 14} ${waveY} T ${x + 28} ${waveY}`;
          d2 += ` Q ${x + 7} ${waveY + amp * 0.75} ${x + 14} ${waveY} T ${x + 28} ${waveY}`;
        }
        el('path', {
          d: d2, fill: 'none',
          stroke: '#c084fc',
          'stroke-width': 1.5,
          opacity: String(waveOpacity * 0.8),
          class: lf > 0.02 ? 'fx-seismic-wave' : ''
        }, g);
        el('path', {
          d: d1, fill: 'none',
          stroke: '#fbbf24',
          'stroke-width': 2.0,
          opacity: String(waveOpacity),
          class: lf > 0.02 ? 'fx-seismic-wave' : ''
        }, g);
      } else {
        // Sharp crimson jagged/sawtooth ground wave
        let d = `M 16 ${waveY}`;
        for (let x = 16; x <= VIEW_W - 16; x += 22) {
          const amp = lf > 0.02 ? 5.5 + lf * 3.5 : 3.2;
          d += ` L ${x + 5.5} ${waveY - amp} L ${x + 16.5} ${waveY + amp * 0.55} L ${x + 22} ${waveY}`;
        }
        el('path', {
          d, fill: 'none',
          stroke: '#f87171',
          'stroke-width': 1.9,
          'stroke-linejoin': 'miter',
          opacity: String(waveOpacity),
          class: lf > 0.02 ? 'fx-seismic-wave' : ''
        }, g);
      }

      // Uniform paired Horizontal Eh + Vertical shock arrows (+Ev ↓ or -Ev ↑)
      if (lf > 0.01) {
        const ehGroup = el('g', { opacity: String(0.42 + lf * 0.58) }, g);
        const hColor = isUp ? '#fbbf24' : '#f87171';
        const seismicStations = [2, 6, 10, 14, 18, 22];

        for (const i of seismicStations) {
          const topPt = getNodePt(i + geom.nStations);
          if (isUp) {
            // L4.2: Horizontal Eh → above top chord
            const x1 = topPt.x - 24 - lf * 10;
            const x2 = topPt.x - 4;
            const ay = topPt.y - 14;
            el('line', {
              x1, y1: ay, x2, y2: ay,
              stroke: hColor, 'stroke-width': 2.1, 'stroke-linecap': 'round'
            }, ehGroup);
            el('polygon', {
              points: `${x2 + 5},${ay} ${x2 - 2},${ay - 4} ${x2 - 2},${ay + 4}`,
              fill: hColor
            }, ehGroup);

            // L4.2: Vertical -Ev ↑ beneath bottom chord
            const botPt = getNodePt(i);
            const yBot = botPt.y + 42;
            const yTop = botPt.y + 22 - lf * 10;
            const ag = el('g', { class: 'fx-wind-arrow', style: `animation-delay:${(i % 8) * 0.09}s` }, ehGroup);
            el('line', {
              x1: botPt.x, y1: yBot, x2: botPt.x, y2: yTop,
              stroke: '#c084fc', 'stroke-width': 2.1, 'stroke-linecap': 'round'
            }, ag);
            el('polygon', {
              points: `${botPt.x},${yTop - 6} ${botPt.x - 4.5},${yTop + 2} ${botPt.x + 4.5},${yTop + 2}`,
              fill: '#c084fc'
            }, ag);
          } else {
            // L4.1: Vertical +Ev ↓ straight down onto top chord node
            const yTop = topPt.y - 34 - lf * 12;
            const yBot = topPt.y - 13;
            el('line', {
              x1: topPt.x, y1: yTop, x2: topPt.x, y2: yBot,
              stroke: '#f87171', 'stroke-width': 2.0, 'stroke-linecap': 'round'
            }, ehGroup);
            el('polygon', {
              points: `${topPt.x},${yBot + 3} ${topPt.x - 4},${yBot - 4} ${topPt.x + 4},${yBot - 4}`,
              fill: '#f87171'
            }, ehGroup);

            // L4.1: Horizontal Eh → cleanly left of vertical arrow shaft
            const hx1 = topPt.x - 28 - lf * 10;
            const hx2 = topPt.x - 10;
            const hy = topPt.y - 16;
            el('line', {
              x1: hx1, y1: hy, x2: hx2, y2: hy,
              stroke: hColor, 'stroke-width': 2.1, 'stroke-linecap': 'round'
            }, ehGroup);
            el('polygon', {
              points: `${hx2 + 4},${hy} ${hx2 - 3},${hy - 4} ${hx2 - 3},${hy + 4}`,
              fill: hColor
            }, ehGroup);
          }
        }

        const ehLbl = el('text', {
          x: mapBaseX(10), y: 94,
          fill: isUp ? '#fde68a' : '#fca5a5',
          'font-family': 'JetBrains Mono, monospace',
          'font-size': 10.5,
          'font-weight': 700
        }, ehGroup);
        ehLbl.textContent = isUp
          ? 'SEISMIC LC5: Eh → / -Ev ↑ (UPLIFT SHOCK)'
          : 'SEISMIC LC4: Eh → / +Ev ↓ (COMPRESSION)';

        if (activeCaseRes && Number.isFinite(activeCaseRes.reactions.R3y)) {
          const xR3 = mapBaseX(geom.ySup3);
          const shearVal = Math.abs(activeCaseRes.reactions.R3y * lf);
          const pill = el('g', {}, ehGroup);
          el('rect', {
            x: xR3 + 30, y: 318, width: 112, height: 22, rx: 5,
            fill: isUp ? 'rgba(120,53,15,0.82)' : 'rgba(127,29,29,0.82)',
            stroke: hColor, 'stroke-width': 1
          }, pill);
          const st = el('text', {
            x: xR3 + 86, y: 333,
            'text-anchor': 'middle',
            fill: isUp ? '#fef3c7' : '#fee2e2',
            'font-family': 'JetBrains Mono, monospace',
            'font-size': 10,
            'font-weight': 700
          }, pill);
          st.textContent = `R3y = ${shearVal.toFixed(1)} t`;
        }
      }
      return;
    }

    // Default gravity load arrows when testing
    if (lf > 0.02) {
      const grav = el('g', { opacity: String(0.28 + lf * 0.62) }, g);
      for (let i = 2; i <= 22; i += 2) {
        const pt = getNodePt(i + geom.nStations);
        const yTop = pt.y - 22 - lf * 16;
        const yBot = pt.y - 9;
        el('line', {
          x1: pt.x, y1: yTop, x2: pt.x, y2: yBot,
          stroke: '#6ee7b7', 'stroke-width': 1.7, 'stroke-linecap': 'round'
        }, grav);
        el('polygon', {
          points: `${pt.x},${yBot + 4} ${pt.x - 3.5},${yBot - 2} ${pt.x + 3.5},${yBot - 2}`,
          fill: '#6ee7b7'
        }, grav);
      }
    }
  }

  function renderSupportsAndBracing(g, geom, activeCaseRes, loadFactor) {
    const lf = Math.max(0, Math.min(1, loadFactor));

    // R1 & R2 Roller supports
    const rollers = [
      { idx: geom.sup1Idx, name: 'R1 ROLLER', val: activeCaseRes ? activeCaseRes.reactions.R1z * lf : 0 },
      { idx: geom.sup2Idx, name: 'R2 ROLLER', val: activeCaseRes ? activeCaseRes.reactions.R2z * lf : 0 }
    ];
    for (const r of rollers) {
      const x = mapBaseX(geom.panelY[r.idx]);
      const sg = el('g', {}, g);
      // Triangle
      el('polygon', {
        points: `${x},${BASE_Y + 2} ${x - 13},${BASE_Y + 22} ${x + 13},${BASE_Y + 22}`,
        fill: '#1e293b',
        stroke: '#cbd5e1',
        'stroke-width': 1.6
      }, sg);
      // Rollers
      el('circle', { cx: x - 7, cy: BASE_Y + 27, r: 4, fill: '#0f172a', stroke: '#94a3b8', 'stroke-width': 1.4 }, sg);
      el('circle', { cx: x + 7, cy: BASE_Y + 27, r: 4, fill: '#0f172a', stroke: '#94a3b8', 'stroke-width': 1.4 }, sg);
      // Pier column down to ground
      el('rect', {
        x: x - 11, y: BASE_Y + 32, width: 22, height: GROUND_Y - (BASE_Y + 32),
        fill: '#1e293b', stroke: 'rgba(148,163,184,0.45)', 'stroke-width': 1.2
      }, sg);
      const lbl = el('text', {
        x, y: GROUND_Y + 18,
        'text-anchor': 'middle',
        fill: '#cbd5e1',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 10,
        'font-weight': 600
      }, sg);
      lbl.textContent = r.name;

      const react = el('text', {
        x, y: GROUND_Y + 33,
        'text-anchor': 'middle',
        fill: r.val < -0.5 ? '#fbbf24' : '#7dd3fc',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 10
      }, sg);
      react.textContent = lf > 0.01 ? `${r.val.toFixed(1)} t` : '—';
    }

    // R3 Pinned main column (graphic retained as-is)
    const x3 = mapBaseX(geom.ySup3);
    const r3z = activeCaseRes ? activeCaseRes.reactions.R3z * lf : 0;
    const g3 = el('g', {}, g);
    // Pin triangle
    el('polygon', {
      points: `${x3},${BASE_Y + 2} ${x3 - 18},${BASE_Y + 24} ${x3 + 18},${BASE_Y + 24}`,
      fill: '#0f2942',
      stroke: '#38bdf8',
      'stroke-width': 2
    }, g3);
    el('circle', { cx: x3, cy: BASE_Y + 4, r: 3.5, fill: '#e0f2fe' }, g3);
    // Wide composite fluted shaft
    el('rect', {
      x: x3 - 20, y: BASE_Y + 25, width: 40, height: GROUND_Y - (BASE_Y + 25), rx: 2,
      fill: 'url(#hexColGrad)',
      stroke: '#38bdf8',
      'stroke-width': 1.5
    }, g3);
    el('line', {
      x1: x3 - 7, y1: BASE_Y + 25, x2: x3 - 7, y2: GROUND_Y,
      stroke: 'rgba(186,230,253,0.4)', 'stroke-width': 1
    }, g3);
    el('line', {
      x1: x3 + 7, y1: BASE_Y + 25, x2: x3 + 7, y2: GROUND_Y,
      stroke: 'rgba(186,230,253,0.4)', 'stroke-width': 1
    }, g3);
    // Footing pad
    el('rect', {
      x: x3 - 28, y: GROUND_Y - 5, width: 56, height: 8, rx: 1.5,
      fill: '#1e3a5f', stroke: '#38bdf8', 'stroke-width': 1
    }, g3);
    const lbl3 = el('text', {
      x: x3, y: GROUND_Y + 18,
      'text-anchor': 'middle',
      fill: '#7dd3fc',
      'font-family': 'JetBrains Mono, monospace',
      'font-size': 10,
      'font-weight': 700
    }, g3);
    lbl3.textContent = 'R3 PINNED';

    const r3Txt = el('text', {
      x: x3, y: GROUND_Y + 33,
      'text-anchor': 'middle',
      fill: r3z < -0.5 ? '#fde68a' : '#6ee7b7',
      'font-family': 'JetBrains Mono, monospace',
      'font-size': 10,
      'font-weight': 600
    }, g3);
    r3Txt.textContent = lf > 0.01 ? `R3z = ${r3z.toFixed(1)} t` : '—';
  }

  function renderGhostReference(
    g,
    geom,
    deflCaseRes,
    activeCaseRes,
    loadFactor,
    tipLimitMm,
    deflectionCaseCode = '',
    activeCaseCode = ''
  ) {
    if (loadFactor <= 0.01 || !deflCaseRes) return;
    for (const m of geom.members) {
      const n1 = geom.nodes[m.n1];
      const n2 = geom.nodes[m.n2];
      el('line', {
        x1: mapBaseX(n1.y), y1: mapBaseY(n1.z),
        x2: mapBaseX(n2.y), y2: mapBaseY(n2.z),
        stroke: 'rgba(148,163,184,0.22)',
        'stroke-width': 1.1,
        'stroke-dasharray': '3 4'
      }, g);
    }

    // Live tip deflection readout (Serviceability case — matches right-hand Instruments table)
    const tipBaseX = mapBaseX(geom.totalLength);
    const tipBaseY = mapBaseY(BOT_ELEV_M);
    const dzM = deflCaseRes.U[2 * geom.tipIdx + 1] * loadFactor;
    const tipDeflMm = dzM * 1000.0;
    const dispPy = softClampPx(-dzM * VISUAL_DISP_SCALE);
    const tipCurY = tipBaseY + dispPy;

    if (Math.abs(dispPy) > 3) {
      el('line', {
        x1: tipBaseX + 18, y1: tipBaseY,
        x2: tipBaseX + 18, y2: tipCurY,
        stroke: Math.abs(tipDeflMm) > tipLimitMm ? '#ef4444' : '#6ee7b7',
        'stroke-width': 1.6,
        'stroke-dasharray': '2 2'
      }, g);
      el('circle', {
        cx: tipBaseX + 18, cy: tipCurY, r: 3,
        fill: Math.abs(tipDeflMm) > tipLimitMm ? '#ef4444' : '#6ee7b7'
      }, g);
    }

    const deflTag = deflectionCaseCode === 'LC5' ? 'LC5' : 'SRV';
    const txt = el('text', {
      x: tipBaseX + 26,
      y: tipCurY + 4,
      fill: Math.abs(tipDeflMm) > tipLimitMm ? '#fca5a5' : '#6ee7b7',
      'font-family': 'JetBrains Mono, monospace',
      'font-size': 9.5,
      'font-weight': 700
    }, g);
    txt.textContent = `Δ ${tipDeflMm >= 0 ? '+' : ''}${tipDeflMm.toFixed(1)}mm (${deflTag})`;
    const ultMm = activeCaseRes ? activeCaseRes.U[2 * geom.tipIdx + 1] * loadFactor * 1000.0 : null;
    const tipTitle = el('title', {}, txt);
    tipTitle.textContent = ultMm !== null
      ? `Serviceability (${deflectionCaseCode}): ${tipDeflMm >= 0 ? '+' : ''}${tipDeflMm.toFixed(1)} mm (เกณฑ์ L/180 = ${tipLimitMm} mm) | Ultimate (${activeCaseCode}): ${ultMm >= 0 ? '+' : ''}${ultMm.toFixed(1)} mm (อ้างอิง P-Δ / Drift)`
      : `Serviceability (${deflectionCaseCode}): ${tipDeflMm >= 0 ? '+' : ''}${tipDeflMm.toFixed(1)} mm (เกณฑ์ L/180 = ${tipLimitMm} mm)`;
  }

  function render(state, level) {
    lastState = state;
    lastLevel = level;

    const { analysis, testState, selectedNodeId, selectedMemberCode } = state;
    const { geom, resultsByCase, envelope } = analysis;
    const lf = Math.max(0, Math.min(1, testState?.loadFactor ?? 0));
    const isTesting = lf > 0.001 || testState?.status === 'running' || testState?.status === 'passed' || testState?.status === 'failed' || testState?.status === 'overbudget';

    const phases = level.animationPhases || [{ caseCode: level.strengthCases[0] || 'LC1', label: 'LC1' }];
    const phaseIdx = Math.min(testState?.phaseIndex ?? 0, phases.length - 1);
    const phaseCode = phases[phaseIdx].caseCode;
    const activeCaseRes = resultsByCase[phaseCode] || resultsByCase[level.strengthCases[0]] || null;
    const deflCaseRes = resultsByCase[level.deflectionCase] || activeCaseRes;
    const membersSource = (lf > 0.001 && activeCaseRes) ? activeCaseRes.members : envelope.members;

    // Clear SVG cleanly
    svgEl.innerHTML = '';

    const defs = el('defs', {}, svgEl);
    renderDefs(defs, level.themeEffect);

    const gBackdrop = el('g', { id: 'layer-backdrop' }, svgEl);
    const gFX = el('g', { id: 'layer-fx' }, svgEl);
    const gSupports = el('g', { id: 'layer-supports' }, svgEl);
    const gGhost = el('g', { id: 'layer-ghost' }, svgEl);
    const gMembers = el('g', { id: 'layer-members' }, svgEl);
    const gJoints = el('g', { id: 'layer-joints' }, svgEl);

    function getNodePt(nodeId) {
      const n = geom.nodes[nodeId];
      let x = mapBaseX(n.y);
      let y = mapBaseY(n.z);
      if (lf > 0.001 && deflCaseRes) {
        const uy = deflCaseRes.U[2 * nodeId] * lf;
        const uz = deflCaseRes.U[2 * nodeId + 1] * lf;
        x += softClampPx(uy * VISUAL_DISP_SCALE * 0.65);
        y += softClampPx(-uz * VISUAL_DISP_SCALE);
      }
      return { x, y };
    }

    renderBackdrop(gBackdrop, geom, level.themeEffect);
    renderEnvironmentFX(gFX, geom, level.themeEffect, lf, phaseCode, activeCaseRes, getNodePt);
    renderSupportsAndBracing(gSupports, geom, activeCaseRes, lf);
    renderGhostReference(gGhost, geom, deflCaseRes, activeCaseRes, lf, level.deflectionLimitMm, level.deflectionCase, phaseCode);

    // Draw members (chords slightly thicker than web)
    for (const m of membersSource) {
      const p1 = getNodePt(m.n1);
      const p2 = getNodePt(m.n2);
      const color = getMemberColor(m, isTesting, lf);
      const isChord = m.group === 'TOP' || m.group === 'BOT';
      const isReinf = m.grade === 'reinforced';
      const strokeW = isChord ? (isReinf ? 7.2 : 4.8) : (isReinf ? 5.6 : 3.4);
      const isSelected = m.code === selectedMemberCode;
      const isOver = isTesting && isOverstressed(m.pmmRatio * lf);

      if (isSelected) {
        el('line', {
          x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
          stroke: '#6ee7b7',
          'stroke-width': strokeW + 6,
          'stroke-linecap': 'round',
          opacity: '0.42'
        }, gMembers);
      }

      // Main bar
      el('line', {
        x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
        stroke: color,
        'stroke-width': strokeW,
        'stroke-linecap': 'round',
        class: isOver ? 'member-overstress' : ''
      }, gMembers);

      // Subtle inner highlight for Reinforced H-400 bars
      if (isReinf) {
        el('line', {
          x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
          stroke: 'rgba(255,255,255,0.28)',
          'stroke-width': 1.2,
          'stroke-linecap': 'round'
        }, gMembers);
      }

      // Wide transparent hit-target
      const hit = el('line', {
        x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
        stroke: 'transparent',
        'stroke-width': 15,
        'stroke-linecap': 'round',
        'data-member-code': m.code,
        class: 'svg-member-hit'
      }, gMembers);
      const title = el('title', {}, hit);
      title.textContent = isTesting
        ? `${m.code} (${isReinf ? 'H-400' : 'H-300'}) • PMM ${formatPmmPercent(m.pmmRatio)}% • P=${m.force.toFixed(1)}t`
        : `${m.code} (${isReinf ? 'H-400' : 'H-300'}) · L=${m.L.toFixed(2)}m`;
    }

    // Rubber-band preview line when user is connecting two joints
    previewLineEl = null;
    if (selectedNodeId !== null && geom.nodes[selectedNodeId]) {
      const origin = getNodePt(selectedNodeId);
      previewLineEl = el('line', {
        x1: origin.x, y1: origin.y, x2: origin.x, y2: origin.y,
        stroke: state.activeTool === 'reinforced' ? '#a855f7' : '#38bdf8',
        'stroke-width': 2.5,
        'stroke-dasharray': '6 5',
        'pointer-events': 'none',
        style: 'display:none'
      }, gJoints);
    }

    // Interactive joints (B0..B24 & T0..T24)
    const keyLabels = new Set(['B0', 'B8', 'B16', 'B24', 'T0', 'T8', 'T16', 'T24']);
    for (const n of geom.nodes) {
      if (n.inactive) continue;
      const pt = getNodePt(n.id);
      const isSel = n.id === selectedNodeId;
      const isSubTrussNode = n.stationIdx % 2 === 0;
      const jg = el('g', { class: 'svg-node-group' }, gJoints);

      // Sub-Truss 2-panel bracing indicator (teal-mint dashed ring on BOTH Top & Bottom chords)
      if (isSubTrussNode) {
        el('circle', {
          cx: pt.x, cy: pt.y, r: 8.5,
          fill: 'none',
          stroke: '#5eead4',
          'stroke-width': 1.6,
          'stroke-dasharray': '3 2.5',
          opacity: '0.92',
          'pointer-events': 'none'
        }, jg);
      }

      if (isSel) {
        el('circle', {
          cx: pt.x, cy: pt.y, r: 9,
          fill: 'none',
          stroke: '#6ee7b7',
          'stroke-width': 2.2,
          class: 'node-selected-ring',
          'pointer-events': 'none'
        }, jg);
      }

      el('circle', {
        cx: pt.x, cy: pt.y, r: 4.5,
        fill: isSel ? '#6ee7b7' : '#0f172a',
        stroke: isSel ? '#ffffff' : '#e2e8f0',
        'stroke-width': 1.7,
        class: 'svg-node-dot',
        'pointer-events': 'none'
      }, jg);

      const hit = el('circle', {
        cx: pt.x, cy: pt.y, r: 10.5,
        fill: 'transparent',
        'data-node-id': n.id,
        class: 'svg-node-hit'
      }, jg);
      const title = el('title', {}, hit);
      title.textContent = isSubTrussNode
        ? `${n.label} (Y=${n.y.toFixed(2)}m) · Sub-Truss Bracing (Ly = 2 panels)`
        : `${n.label} (Y=${n.y.toFixed(2)}m)`;

      if (keyLabels.has(n.label)) {
        const isTop = n.chord === 'TOP';
        const lbl = el('text', {
          x: pt.x,
          y: isTop ? pt.y - 10 : pt.y + 18,
          'text-anchor': 'middle',
          fill: '#cbd5e1',
          'font-family': 'JetBrains Mono, monospace',
          'font-size': 9.5,
          'font-weight': 600,
          'pointer-events': 'none'
        }, gJoints);
        lbl.textContent = n.label;
      }
    }
  }

  function destroy() {
    svgEl.removeEventListener('click', handleClick);
    svgEl.removeEventListener('pointerover', handlePointerOver);
    svgEl.removeEventListener('pointerout', handlePointerOut);
    svgEl.removeEventListener('mousemove', handleMouseMove);
    lastState = null;
    lastLevel = null;
  }

  return { render, destroy };
}
