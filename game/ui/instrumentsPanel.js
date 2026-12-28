/*************************************************************************
 * game/ui/instrumentsPanel.js
 * 02 / INSTRUMENTS (Design Report) — Budget Bar, KPI 4 ช่อง และคำแนะนำสด
 *************************************************************************/

import { formatPmmPercent, isOverstressed } from '../engine/gameFeaBridge.js';

function buildDynamicNote(state, level) {
  const { analysis, testState } = state;
  const { geom, budget, envelope, deflection, checks } = analysis;

  if (testState.status !== 'passed' && geom.unbracedPanelIndices.length > 0) {
    return `พบช่องแผงที่ยังขาดเส้นทแยง ${geom.unbracedPanelIndices.length} ช่อง (เช่น P${geom.unbracedPanelIndices[0]}) — เติมเส้นทแยงให้ครบก่อนทดสอบ`;
  }
  if (!checks.budgetPassed) {
    return `งบประมาณเกินเพดาน ${(budget.used - budget.limit).toLocaleString()} cr — ลดเกรดเหล็กบางชิ้นกลับเป็น H-300 หรือลบเสาเพื่อวาดข้ามช่อง`;
  }
  if (testState.status === 'idle') {
    return 'กด ▶ Run Load Test (หรือ Space) เพื่อทดสอบรับน้ำหนักจริง 0% → 100% และดูจุดวิกฤต';
  }
  if ((level.id === 4 || level.id === 5) && envelope.maxAbsR3y > 1) {
    return `แรงเฉือนแผ่นดินไหวแนวราบทั้งหมด R3y = ${envelope.maxAbsR3y.toFixed(1)} t ไหลเข้าเสา Pinned R3 ต้นเดียว`;
  }
  if (level.id === 3 && envelope.minR2z < -1) {
    return `แรงลมยกตัวสร้างแรงดึงถอนเสา R2 (${envelope.minR2z.toFixed(1)} t) และสลับขื่อบนเป็นแรงอัด เสี่ยงโก่งเดาะออกข้างที่ Ly = 2 ช่อง`;
  }
  if (!checks.capacityPassed) {
    return `จุดวิกฤตอยู่ที่ ${envelope.maxPmmCode} (${formatPmmPercent(envelope.maxPmm)}%) — คลิกด้วยเครื่องมือ [2] เพื่อเสริมกำลังเป็น H-400`;
  }
  if (!checks.deflectionPassed) {
    return `ระยะแอ่นตัวปลายยื่น (${deflection.absTipDeflMm.toFixed(1)} มม.) เกินเกณฑ์ ${level.deflectionLimitMm.toFixed(1)} มม. — เพิ่มความแข็งเกร็งขื่อโซนโคนยื่น`;
  }
  return `โครงสร้างสมดุลดีเยี่ยม — ผ่านทุกเงื่อนไขภายใต้ Load Case ${envelope.governingCase}`;
}

export function createInstrumentsPanel({ containerEl }) {
  containerEl.innerHTML = `
    <div class="side-card-head">
      <div>
        <span class="eyebrow">02 / INSTRUMENTS</span>
        <h2>Design report</h2>
      </div>
      <span class="unit-pill">SI / METRIC</span>
    </div>
    <div class="budget-row">
      <span>Material budget</span>
      <strong data-el="budgetText">—</strong>
    </div>
    <div class="budget-track">
      <div class="budget-fill" data-el="budgetFill" style="width:0%"></div>
    </div>
    <div class="kpi-grid-2x2">
      <div class="kpi-tile" data-el="tileLoad" title="ผลรวมแรงบรรลัยทั้งโครง 67 ม. (น้ำหนักเหล็กจริง + หลังคา/รางน้ำ/ลม/แผ่นดินไหว ตาม Load Case)">
        <span class="kpi-label">Total design load</span>
        <span class="kpi-value"><span data-el="valLoad">—</span><span class="kpi-unit" data-el="unitLoad">kN</span></span>
        <span class="tool-sub" data-el="subLoad">กด Run Load Test เพื่อทดสอบ</span>
      </div>
      <div class="kpi-tile" data-el="tileDefl">
        <span class="kpi-label" data-el="labelDefl">Peak deflection (SRV)</span>
        <span class="kpi-value"><span data-el="valDefl">—</span><span class="kpi-unit" data-el="unitDefl">mm</span></span>
        <span class="tool-sub" data-el="subDefl">กด Run Load Test เพื่อเช็กระยะแอ่น</span>
      </div>
      <div class="kpi-tile" data-el="tileCap">
        <span class="kpi-label">Peak capacity used</span>
        <span class="kpi-value"><span data-el="valCap">—</span><span class="kpi-unit" data-el="unitCap">%</span></span>
        <span class="tool-sub" data-el="subCap">กด Run Load Test เพื่อเช็กกำลัง</span>
      </div>
      <div class="kpi-tile" data-el="tileRem">
        <span class="kpi-label">Available budget</span>
        <span class="kpi-value"><span data-el="valRem">0</span><span class="kpi-unit">cr</span></span>
        <span class="tool-sub" data-el="subRem">—</span>
      </div>
    </div>
    <div class="kpi-note" data-el="noteBox"></div>
  `;

  const budgetText = containerEl.querySelector('[data-el="budgetText"]');
  const budgetFill = containerEl.querySelector('[data-el="budgetFill"]');
  const valLoad = containerEl.querySelector('[data-el="valLoad"]');
  const unitLoad = containerEl.querySelector('[data-el="unitLoad"]');
  const subLoad = containerEl.querySelector('[data-el="subLoad"]');
  const tileDefl = containerEl.querySelector('[data-el="tileDefl"]');
  const labelDefl = containerEl.querySelector('[data-el="labelDefl"]');
  const valDefl = containerEl.querySelector('[data-el="valDefl"]');
  const unitDefl = containerEl.querySelector('[data-el="unitDefl"]');
  const subDefl = containerEl.querySelector('[data-el="subDefl"]');
  const tileCap = containerEl.querySelector('[data-el="tileCap"]');
  const valCap = containerEl.querySelector('[data-el="valCap"]');
  const unitCap = containerEl.querySelector('[data-el="unitCap"]');
  const subCap = containerEl.querySelector('[data-el="subCap"]');
  const tileRem = containerEl.querySelector('[data-el="tileRem"]');
  const valRem = containerEl.querySelector('[data-el="valRem"]');
  const subRem = containerEl.querySelector('[data-el="subRem"]');
  const noteBox = containerEl.querySelector('[data-el="noteBox"]');

  function update(state, level) {
    const { analysis, testState } = state;
    const { budget, envelope, deflection, checks } = analysis;
    const isIdle = testState.status === 'idle';
    const activeAnim = testState.status === 'running' || testState.status === 'paused';
    const scale = activeAnim ? Math.max(0, Math.min(1, testState.loadFactor)) : 1.0;

    // Budget bar (live while editing)
    budgetText.textContent = `${budget.used.toLocaleString()} / ${budget.limit.toLocaleString()} cr`;
    budgetText.classList.toggle('over', !budget.passed);
    const pct = Math.min(100, (budget.used / Math.max(1, budget.limit)) * 100);
    budgetFill.style.width = `${pct.toFixed(1)}%`;
    budgetFill.className = `budget-fill ${!budget.passed ? 'over' : pct > 88 ? 'warn' : ''}`;

    const deflTag = deflection.caseCode === 'LC5' ? 'LC5' : 'SRV';
    labelDefl.textContent = `Peak deflection (${deflTag})`;

    if (isIdle) {
      valLoad.textContent = '—';
      unitLoad.style.display = 'none';
      subLoad.textContent = 'กด Run Load Test เพื่อทดสอบ';

      valDefl.textContent = '—';
      unitDefl.style.display = 'none';
      subDefl.textContent = 'กด Run Load Test เพื่อเช็กระยะแอ่น';
      tileDefl.className = 'kpi-tile';
      tileDefl.title = 'ระยะแอ่นตัวตรวจสอบด้วยเคส Serviceability (ไม่คูณ Load Factor)';

      valCap.textContent = '—';
      unitCap.style.display = 'none';
      subCap.textContent = 'กด Run Load Test เพื่อเช็กกำลัง';
      tileCap.className = 'kpi-tile';
    } else {
      unitLoad.style.display = 'inline';
      unitDefl.style.display = 'inline';
      unitCap.style.display = 'inline';

      // Design load
      const liveKN = envelope.maxDesignLoadKN * scale;
      const liveTon = envelope.maxDesignLoadTon * scale;
      valLoad.textContent = liveKN.toFixed(0);
      subLoad.textContent = `${liveTon.toFixed(1)} t · ${activeAnim ? `${(scale * 100).toFixed(0)}% load` : envelope.governingCase}`;

      // Peak deflection (Service case)
      const liveDeflMm = deflection.absTipDeflMm * scale;
      valDefl.textContent = liveDeflMm.toFixed(1);
      subDefl.textContent = `เกณฑ์ ≤ ${level.deflectionLimitMm.toFixed(1)} mm (${deflection.caseCode})`;
      const ultCaseRes = analysis.resultsByCase[envelope.governingCase];
      const ultDeflMm = ultCaseRes ? ultCaseRes.tipDeflMm * scale : null;
      tileDefl.title = ultDeflMm !== null
        ? `Serviceability (${deflection.caseCode}): ${deflection.tipDeflMm >= 0 ? '+' : ''}${(deflection.tipDeflMm * scale).toFixed(1)} mm (เกณฑ์ L/180) | Ultimate (${envelope.governingCase}): ${ultDeflMm >= 0 ? '+' : ''}${ultDeflMm.toFixed(1)} mm (อ้างอิง P-Δ / Drift)`
        : `Serviceability (${deflection.caseCode}): ${deflection.tipDeflMm >= 0 ? '+' : ''}${(deflection.tipDeflMm * scale).toFixed(1)} mm`;
      tileDefl.className = `kpi-tile ${
        liveDeflMm > level.deflectionLimitMm
          ? 'fail'
          : liveDeflMm > level.deflectionLimitMm * 0.8
            ? 'warn'
            : checks.deflectionPassed ? 'ok' : ''
      }`;

      // Peak capacity (PMM)
      const liveRatio = envelope.maxPmm * scale;
      valCap.textContent = formatPmmPercent(liveRatio);
      subCap.textContent = `วิกฤต: ${envelope.maxPmmCode} (${envelope.governingCase})`;
      tileCap.className = `kpi-tile ${
        isOverstressed(liveRatio) ? 'fail' : liveRatio >= 0.75 ? 'warn' : checks.capacityPassed ? 'ok' : ''
      }`;
    }

    // Available budget
    valRem.textContent = budget.remaining.toLocaleString();
    subRem.textContent = budget.passed ? 'อยู่ภายในงบ' : 'เกินงบประมาณ!';
    tileRem.className = `kpi-tile ${budget.passed ? 'ok' : 'fail'}`;

    noteBox.textContent = buildDynamicNote(state, level);
  }

  return { update };
}
