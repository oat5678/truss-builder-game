/*************************************************************************
 * game/ui/toolboxPanel.js
 * 01 / TOOLBOX — สร้าง DOM ครั้งเดียวและอัปเดตเฉพาะส่วนที่เปลี่ยนเพื่อรองรับ 60fps
 *************************************************************************/

import { formatPmmPercent, isOverstressed } from '../engine/gameFeaBridge.js';

const TOOL_TIPS = {
  standard: 'คลิกจุดต่อ 2 จุดเพื่อเติมเส้นทแยง H-300 หรือคลิกชิ้นส่วนเพื่อเปลี่ยนเกรด',
  reinforced: 'คลิกจุดต่อ 2 จุดเพื่อเติม H-400 หรือคลิกชิ้นส่วนวิกฤตเพื่อเสริมกำลัง',
  flip: 'คลิกเส้นทแยง (Diagonal) เพื่อสลับทิศ \\ ↔ /',
  remove: 'คลิกเส้นทแยงหรือเสาตั้งทั่วไปเพื่อลบและคืนงบประมาณ'
};

export function createToolboxPanel({
  containerEl,
  onSelectTool,
  onStarterTruss,
  onHeavyTruss,
  onUndo,
  onReset,
  onToggleTest
}) {
  containerEl.innerHTML = `
    <div class="toolbox-head">
      <div class="toolbox-title-row">
        <span class="eyebrow">01 / TOOLBOX</span>
        <h2>Build the load path</h2>
      </div>
      <span class="toolbox-tip" data-el="tip"></span>
    </div>
    <div class="tools-grid">
      <button type="button" class="tool-btn" data-tool="standard">
        <span class="tool-keycap">1</span>
        <span class="tool-meta">
          <span class="tool-name">Standard H-300</span>
          <span class="tool-sub">10 cr/m · key 1</span>
        </span>
      </button>
      <button type="button" class="tool-btn" data-tool="reinforced">
        <span class="tool-keycap">2</span>
        <span class="tool-meta">
          <span class="tool-name">Reinforced H-400</span>
          <span class="tool-sub">25 cr/m · key 2</span>
        </span>
      </button>
      <button type="button" class="tool-btn tool-flip" data-tool="flip">
        <span class="tool-keycap">3</span>
        <span class="tool-meta">
          <span class="tool-name">Flip Diagonal</span>
          <span class="tool-sub">\\ ↔ / · key 3</span>
        </span>
      </button>
      <button type="button" class="tool-btn tool-danger" data-tool="remove">
        <span class="tool-keycap">4</span>
        <span class="tool-meta">
          <span class="tool-name">Remove</span>
          <span class="tool-sub">คืนงบ · key 4</span>
        </span>
      </button>
    </div>
    <div class="toolbox-actions">
      <div class="action-group">
        <button type="button" class="btn-secondary" data-el="btnStarter">Load Default (H-300)</button>
        <button type="button" class="btn-secondary" data-el="btnHeavy">Heavy (H-400)</button>
        <button type="button" class="btn-secondary" data-el="btnUndo">Undo (Ctrl+Z)</button>
        <button type="button" class="btn-secondary" data-el="btnReset">Reset Design</button>
      </div>
      <button type="button" class="btn-primary-test" data-el="btnRunTest">▶ Run Load Test</button>
    </div>
    <div class="inspector-bar">
      <div style="display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;">
        <div data-el="inspLine1" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
        <div data-el="inspLine2" style="font-size:10.5px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
      </div>
      <span class="inspector-pill ok" data-el="inspPill" style="display:none;"></span>
    </div>
  `;

  const tipEl = containerEl.querySelector('[data-el="tip"]');
  const toolBtns = [...containerEl.querySelectorAll('[data-tool]')];
  const btnStarter = containerEl.querySelector('[data-el="btnStarter"]');
  const btnHeavy = containerEl.querySelector('[data-el="btnHeavy"]');
  const btnUndo = containerEl.querySelector('[data-el="btnUndo"]');
  const btnReset = containerEl.querySelector('[data-el="btnReset"]');
  const btnRunTest = containerEl.querySelector('[data-el="btnRunTest"]');
  const inspLine1 = containerEl.querySelector('[data-el="inspLine1"]');
  const inspLine2 = containerEl.querySelector('[data-el="inspLine2"]');
  const inspPill = containerEl.querySelector('[data-el="inspPill"]');

  toolBtns.forEach((btn) => {
    btn.addEventListener('click', () => onSelectTool(btn.getAttribute('data-tool')));
  });
  btnStarter.addEventListener('click', onStarterTruss);
  btnHeavy.addEventListener('click', onHeavyTruss);
  btnUndo.addEventListener('click', onUndo);
  btnReset.addEventListener('click', onReset);
  btnRunTest.addEventListener('click', onToggleTest);

  function updateInspector(state, level, hoveredMemberCode) {
    const code = hoveredMemberCode || state.selectedMemberCode;
    if (!code) {
      inspLine1.innerHTML = '<strong>Member Inspector:</strong> เลื่อนเมาส์ชี้หรือคลิกชิ้นส่วนเพื่อดูแรงดึง/อัด, Ly และกำลังต้านทานจริง (AISC 360-16)';
      inspLine2.textContent = 'Sub-Truss ค้ำยันนอกระนาบทุก 2 ช่อง (Ly = 2 × Lpanel) • คีย์ลัด: [1-4] เครื่องมือ, [Space] ทดสอบ, [Ctrl+Z] Undo';
      inspPill.style.display = 'none';
      return;
    }

    const phases = level.animationPhases || [{ caseCode: level.strengthCases[0] || 'LC1' }];
    const phaseIdx = Math.min(state.testState.phaseIndex, phases.length - 1);
    const activeCaseCode = state.testState.loadFactor > 0.001
      ? phases[phaseIdx].caseCode
      : null;
    const membersList = (activeCaseCode && state.analysis.resultsByCase[activeCaseCode])
      ? state.analysis.resultsByCase[activeCaseCode].members
      : state.analysis.envelope.members;

    const m = membersList.find((x) => x.code === code);
    if (!m) {
      inspLine1.innerHTML = '<strong>Member Inspector:</strong> เลื่อนเมาส์ชี้หรือคลิกชิ้นส่วนเพื่อดูแรงดึง/อัด, Ly และกำลังต้านทานจริง (AISC 360-16)';
      inspLine2.textContent = 'Sub-Truss ค้ำยันนอกระนาบทุก 2 ช่อง (Ly = 2 × Lpanel) • คีย์ลัด: [1-4] เครื่องมือ, [Space] ทดสอบ, [Ctrl+Z] Undo';
      inspPill.style.display = 'none';
      return;
    }

    const secTag = m.grade === 'reinforced' ? 'H-400x400x18x28' : 'H-300x300x10x15';
    if (state.testState.status === 'idle') {
      inspLine1.innerHTML = `<strong>${m.code}</strong> · ${secTag} · L=${m.L.toFixed(2)}m · Ly=${m.Ly_m.toFixed(2)}m · ราคา ${Math.round(m.cost)} cr`;
      inspLine2.textContent = 'กด ▶ Run Load Test เพื่อดูแรงดึง/อัด, โมเมนต์, KL/r และค่า PMM %';
      inspPill.style.display = 'none';
      return;
    }

    const isTension = m.force >= 0;
    const forceLabel = Math.abs(m.force) < 0.05
      ? '0.0 t (Zero-Force)'
      : `${isTension ? '+' : ''}${m.force.toFixed(1)} t (${isTension ? 'ดึง' : 'อัด'})`;
    const pct = formatPmmPercent(m.pmmRatio);
    const pillCls = isOverstressed(m.pmmRatio) ? 'fail' : m.pmmRatio >= 0.75 ? 'warn' : 'ok';

    inspLine1.innerHTML = `<strong>${m.code}</strong> · ${secTag} · Case ${m.governingCase} · Axial ${forceLabel} · M=${(m.extraM || 0).toFixed(1)} t-m`;
    inspLine2.textContent = `L=${m.L.toFixed(2)}m | Ly=${m.Ly_m.toFixed(2)}m | KL/r=${m.kl_r.toFixed(1)} | ΦPn=${m.phiPn.toFixed(1)}t | ราคา ${Math.round(m.cost)} cr`;
    inspPill.textContent = `PMM ${pct}%`;
    inspPill.className = `inspector-pill ${pillCls}`;
    inspPill.style.display = 'inline-block';
  }

  function update(state, level, hoveredMemberCode = null) {
    tipEl.textContent = TOOL_TIPS[state.activeTool] || '';
    for (const btn of toolBtns) {
      btn.classList.toggle('active', btn.getAttribute('data-tool') === state.activeTool);
    }
    btnUndo.disabled = state.undoStack.length === 0;

    const status = state.testState.status;
    if (status === 'running') {
      btnRunTest.textContent = '⏸ Pause';
      btnRunTest.classList.add('paused');
    } else if (status === 'paused') {
      btnRunTest.textContent = '▶ Resume';
      btnRunTest.classList.remove('paused');
    } else if (status === 'passed' || status === 'failed' || status === 'overbudget') {
      btnRunTest.textContent = '↻ Run Again';
      btnRunTest.classList.remove('paused');
    } else {
      btnRunTest.textContent = '▶ Run Load Test';
      btnRunTest.classList.remove('paused');
    }

    updateInspector(state, level, hoveredMemberCode);
  }

  return { update };
}
