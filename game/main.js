/*************************************************************************
 * game/main.js
 * Entry point — Long-Span Cantilever Truss Challenge (Step 4 Full Loop)
 * เชื่อม gameStore + svgCanvas + loadTestAnimator + แผง 01-04 + คีย์ลัด
 *************************************************************************/

import { createGameStore } from './state/gameStore.js';
import { LEVELS, getLevelById } from './levels/levels.js';
import { createSvgCanvas } from './renderer/svgCanvas.js';
import { createLoadTestAnimator } from './renderer/loadTestAnimator.js';
import { createToolboxPanel } from './ui/toolboxPanel.js';
import { createInstrumentsPanel } from './ui/instrumentsPanel.js';
import { createMissionPanel } from './ui/missionPanel.js';
import { createFieldLogPanel } from './ui/fieldLogPanel.js';
import { createWelcomeLeaderboardModal } from './ui/welcomeLeaderboardModal.js';

const appEl = document.getElementById('app');

appEl.innerHTML = `
  <div class="dashboard-shell">
    <div class="left-column">
      <section class="panel-card canvas-card" id="canvasCardMount">
        <header class="canvas-header">
          <div class="canvas-header-left">
            <span class="eyebrow">LIVE STRUCTURAL MODEL</span>
            <h1 class="panel-title" id="canvasTitle">—</h1>
            <p class="panel-subtitle" id="canvasSubtitle">—</p>
          </div>
          <div class="canvas-header-right">
            <button type="button" class="player-pill-btn" id="btnPlayerProfile" title="เปลี่ยนชื่อผู้เล่น / ดูคำแนะนำเกม">👤 ตั้งชื่อผู้เล่น</button>
            <button type="button" class="player-pill-btn lb-pill-btn" id="btnOpenLeaderboard" title="ดูตารางอันดับ Top 10">🏆 Top 10</button>
            <nav class="level-tabs" id="levelTabs" aria-label="Level selection"></nav>
            <span class="env-badge" id="envBadge">—</span>
          </div>
        </header>
        <div class="canvas-stage">
          <div class="hud-pill hud-top-left" id="hudLivePill">
            <span class="hud-dot" id="hudLiveDot"></span>
            <span id="hudLiveText">READY TO TEST</span>
          </div>
          <div class="hud-pill hud-top-right" id="hudStatusPill">H-300 BUILD</div>
          <svg id="trussSvg" class="truss-svg" aria-label="Interactive cantilever truss canvas"></svg>
        </div>
        <footer class="canvas-legend">
          <div class="legend-items">
            <span class="legend-item"><span class="swatch-line" style="background:#38bdf8"></span>H-300</span>
            <span class="legend-item"><span class="swatch-line" style="background:#a855f7"></span>H-400</span>
            <span class="legend-item"><span class="swatch-subtruss"></span>SUB-TRUSS (2-PANEL)</span>
            <span class="legend-item"><span class="swatch-line" style="background:#22c55e"></span>DCR 0–74%</span>
            <span class="legend-item"><span class="swatch-line" style="background:#fbbf24"></span>DCR 75–99%</span>
            <span class="legend-item"><span class="swatch-line" style="background:#ef4444"></span>OVERSTRESS &gt;100%</span>
          </div>
          <span>67.0m (24+22+21m) · TIP 0.50m · R1/R2 Roller · R3 Pinned</span>
        </footer>
        <div class="scale-notice-box">
          <strong>📐 หมายเหตุสัดส่วนความลึก (Truss Depth):</strong> ภาพแสดงผลถูกขยายสัดส่วนความสูงแนวตั้ง (~2.7 เท่า) เพื่อให้มองเห็นและคลิกจุดต่อได้ง่ายขึ้น โครงสร้างจริงจะแบนกว่านี้มาก (ลึกสุด 4.00 ม. ที่เสา R3 และ 0.50 ม. ที่ปลายยื่น เทียบความยาวรวม 67.00 ม.) โดยระบบ FEA คำนวณจากพิกัดจริง 100%
        </div>
      </section>

      <section class="panel-card toolbox-card" id="toolboxMount"></section>
    </div>

    <aside class="right-column">
      <section class="panel-card side-card" id="instrumentsMount"></section>
      <section class="panel-card side-card" id="missionMount"></section>
      <section class="panel-card side-card" id="fieldLogMount"></section>
    </aside>
  </div>
  <div id="modalMount"></div>
  <footer class="disclaimer-footer">
    หมายเหตุ: เว็บแอปพลิเคชันนี้เป็นเกมและสื่อจำลองเพื่อการเรียนรู้พฤติกรรมโครงสร้างเท่านั้น ห้ามนำไปใช้อ้างอิงเพื่อการออกแบบหรือก่อสร้างจริงโดยไม่ผ่านการตรวจสอบและลงนามโดยวิศวกรโครงสร้างผู้ได้รับใบอนุญาต
  </footer>
`;

const store = createGameStore(1);
const animator = createLoadTestAnimator({ store, getLevelById });
let hoveredMemberCode = null;
let lastLevelSignature = '';

const canvasTitleEl = document.getElementById('canvasTitle');
const canvasSubtitleEl = document.getElementById('canvasSubtitle');
const levelTabsEl = document.getElementById('levelTabs');
const envBadgeEl = document.getElementById('envBadge');
const btnPlayerProfile = document.getElementById('btnPlayerProfile');
const btnOpenLeaderboard = document.getElementById('btnOpenLeaderboard');
const hudLiveDotEl = document.getElementById('hudLiveDot');
const hudLiveTextEl = document.getElementById('hudLiveText');
const hudStatusPillEl = document.getElementById('hudStatusPill');

// สร้างปุ่มเลือกด่านครั้งเดียว
levelTabsEl.innerHTML = LEVELS.map(
  (lv) => `<button type="button" class="level-tab-btn" data-level-id="${lv.id}">${lv.code}</button>`
).join('');

levelTabsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-level-id]');
  if (!btn) return;
  animator.stop();
  store.loadLevel(Number(btn.getAttribute('data-level-id')));
});

const toolboxPanel = createToolboxPanel({
  containerEl: document.getElementById('toolboxMount'),
  onSelectTool: (tool) => store.setTool(tool),
  onStarterTruss: () => {
    animator.stop();
    store.applyStarterTruss();
  },
  onHeavyTruss: () => {
    animator.stop();
    store.applyHeavyTruss();
  },
  onUndo: () => {
    animator.stop();
    store.undo();
  },
  onReset: () => {
    animator.stop();
    store.resetDesign();
  },
  onToggleTest: () => animator.toggle()
});

const instrumentsPanel = createInstrumentsPanel({
  containerEl: document.getElementById('instrumentsMount')
});

const missionPanel = createMissionPanel({
  containerEl: document.getElementById('missionMount')
});

const fieldLogPanel = createFieldLogPanel({
  containerEl: document.getElementById('fieldLogMount'),
  modalMountEl: document.getElementById('modalMount'),
  onNextLevel: () => {
    const nextId = Math.min(LEVELS.length, store.getState().currentLevelId + 1);
    animator.stop();
    store.loadLevel(nextId);
  },
  onApplySolutionPreset: (presetId) => {
    animator.stop();
    store.applySolutionPreset(presetId);
  }
});

const welcomeLeaderboard = createWelcomeLeaderboardModal({
  modalMountEl: document.getElementById('modalMount'),
  store
});

btnPlayerProfile.addEventListener('click', () => welcomeLeaderboard.openWelcome());
btnOpenLeaderboard.addEventListener('click', () => welcomeLeaderboard.openLeaderboard(''));

const svgCanvas = createSvgCanvas({
  svgEl: document.getElementById('trussSvg'),
  onNodeClick: (nodeId) => {
    animator.stop();
    store.selectNode(nodeId);
  },
  onMemberClick: (code) => {
    animator.stop();
    store.clickMember(code);
  },
  onMemberHover: (code) => {
    hoveredMemberCode = code;
    const state = store.getState();
    toolboxPanel.update(state, getLevelById(state.currentLevelId), hoveredMemberCode);
  }
});

function updateCanvasHeader(state, level) {
  const bestSummary = Object.entries(state.bestCostByLevel || {})
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
  const sig = `${level.id}:${state.playerName}:${bestSummary}`;
  if (sig !== lastLevelSignature) {
    lastLevelSignature = sig;
    canvasTitleEl.textContent = level.title;
    canvasSubtitleEl.textContent = level.subtitle;
    envBadgeEl.textContent = level.badge;
    envBadgeEl.className = `env-badge ${level.themeEffect}`;
    btnPlayerProfile.textContent = state.playerName ? `👤 ${state.playerName}` : '👤 ตั้งชื่อผู้เล่น';

    levelTabsEl.querySelectorAll('[data-level-id]').forEach((btn) => {
      const id = Number(btn.getAttribute('data-level-id'));
      const best = state.bestCostByLevel?.[id];
      const passed = Number.isFinite(Number(best));
      btn.classList.toggle('active', id === level.id);
      btn.classList.toggle('completed', passed);
      btn.title = passed ? `ผ่านแล้ว · งบถูกสุด ${Number(best).toLocaleString()} cr` : 'ยังไม่ผ่านด่านนี้';
    });
  }

  const status = state.testState.status;
  const pct = (state.testState.loadFactor * 100).toFixed(0);
  hudLiveDotEl.className = `hud-dot ${status}`;
  hudLiveTextEl.textContent = status === 'running'
    ? `LIVE LOAD TEST ${pct}%`
    : status === 'paused'
      ? `PAUSED AT ${pct}%`
      : status === 'passed'
        ? 'TEST PASSED'
        : status === 'overbudget'
          ? 'SAFE · OVER BUDGET'
          : status === 'failed'
            ? 'TEST FAILED'
            : 'READY TO TEST';

  const toolLabels = {
    standard: 'H-300 BUILD',
    reinforced: 'H-400 BUILD',
    flip: 'FLIP MODE',
    remove: 'REMOVE MODE'
  };
  hudStatusPillEl.textContent = toolLabels[state.activeTool] || 'BUILD MODE';
}

function renderAll(state) {
  const level = getLevelById(state.currentLevelId);
  updateCanvasHeader(state, level);
  svgCanvas.render(state, level);
  toolboxPanel.update(state, level, hoveredMemberCode);
  instrumentsPanel.update(state, level);
  missionPanel.update(state, level);
  fieldLogPanel.update(state, level);
  welcomeLeaderboard.checkAndSubmitIfAllComplete(state);
}

// คีย์ลัด: 1-4 เลือกเครื่องมือ, Space เล่น/หยุดทดสอบ, Ctrl+Z Undo, Escape ปิด Modal/ยกเลิกโหนด
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

  if (e.key === 'Escape') {
    if (!welcomeLeaderboard.closeModal() && !fieldLogPanel.closeModal()) {
      const st = store.getState();
      if (st.selectedNodeId !== null) {
        store.selectNode(st.selectedNodeId);
      }
    }
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    animator.stop();
    store.undo();
    return;
  }

  if (fieldLogPanel.isModalOpen() || welcomeLeaderboard.isModalOpen()) return;

  if (e.code === 'Space') {
    e.preventDefault();
    animator.toggle();
    return;
  }

  if (e.key === '1') store.setTool('standard');
  else if (e.key === '2') store.setTool('reinforced');
  else if (e.key === '3') store.setTool('flip');
  else if (e.key === '4') store.setTool('remove');
});

store.subscribe(renderAll);
renderAll(store.getState());

// เปิดหน้าแนะนำเกมและให้กรอกชื่อผู้เล่นเมื่อเข้าเว็บครั้งแรก
if (!store.getState().playerName) {
  welcomeLeaderboard.openWelcome();
}
