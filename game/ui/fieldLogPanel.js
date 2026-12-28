/*************************************************************************
 * game/ui/fieldLogPanel.js
 * 04 / FIELD LOG + Modal "Engineer Notes" + Modal "แนวทางเฉลย 4 รูปแบบ"
 * (ปลดล็อกแนวทางเฉลยเมื่อทดสอบไม่ผ่านครบ 5 ครั้ง หรือผ่านด่านแล้ว)
 *************************************************************************/

import { evaluateGameDesign, formatPmmPercent } from '../engine/gameFeaBridge.js';
import { LEVELS } from '../levels/levels.js';
import { SOLUTION_PRESETS, SOLUTION_UNLOCK_THRESHOLD } from '../levels/solutionPresets.js';

const HEADLINES = {
  idle: 'Standing by',
  running: 'Load test running',
  paused: 'Load test paused',
  passed: 'Mission passed',
  overbudget: 'Safe · Over budget',
  failed: 'Structural failure'
};

function formatForceChip(label, member) {
  if (!member) return '';
  const f = member.force;
  const isTension = f >= 0;
  const cls = isTension ? 'tension' : 'comp';
  const sign = isTension ? '+' : '';
  return `<span class="force-chip ${cls}">${label}: ${sign}${f.toFixed(0)}t</span>`;
}

export function createFieldLogPanel({ containerEl, modalMountEl, onNextLevel, onApplySolutionPreset }) {
  let activeModal = null; // null | 'notes' | 'solutions'
  let latestLevel = null;

  containerEl.innerHTML = `
    <div class="side-card-head">
      <div>
        <span class="eyebrow">04 / FIELD LOG</span>
        <h2 data-el="headline">Standing by</h2>
      </div>
      <span class="unit-pill" data-el="phasePill">0%</span>
    </div>
    <div class="fieldlog-status info" data-el="logBox"></div>
    <div class="fieldlog-actions">
      <button type="button" class="btn-outline-mono" data-el="btnNotes">ENGINEER NOTES</button>
      <button type="button" class="btn-outline-mono" data-el="btnSolutions" disabled>🔒 แนวทางเฉลย (0/${SOLUTION_UNLOCK_THRESHOLD})</button>
      <button type="button" class="btn-primary-test" data-el="btnNext" style="display:none;padding:6px 12px;font-size:12px;">ด่านถัดไป →</button>
    </div>
  `;

  modalMountEl.innerHTML = `
    <div class="modal-backdrop" data-el="notesBackdrop" style="display:none;" role="dialog" aria-modal="true" aria-label="Engineer Notes">
      <div class="modal-dialog">
        <div class="modal-head">
          <div>
            <span class="eyebrow">FIELD REFERENCE · AISC 360-16 / SM520</span>
            <h3>Engineer Notes — คู่มือโครงถักยื่นยาว 67 ม.</h3>
          </div>
          <button type="button" class="modal-close" data-el="btnCloseNotes">✕ ปิด</button>
        </div>
        <div class="notes-grid">
          <div class="note-box">
            <h4>1. แรงดึง (Tension) vs แรงอัดและการโก่งเดาะ (Buckling)</h4>
            <p>เหล็ก SM520 (Fy = 3,600 ksc) รับแรงดึงเต็มหน้าตัด (0.90·Fy·A) แต่เมื่อรับแรงอัดจะเกิดการโก่งเดาะ (Buckling) ตามความชะลูด KL/r (AISC E3) ทำให้กำลังรับแรงอัด ΦPn ต่ำกว่าแรงดึงมาก</p>
          </div>
          <div class="note-box">
            <h4>2. Sub-Truss ค้ำยันนอกระนาบทุก 2 ช่อง (Ly = 2×Lpanel)</h4>
            <p>วงกลมเส้นประสีเขียวมิ้นต์ที่จุดต่อขื่อบนและขื่อล่างทุก 2 ช่องคือแนว Sub-Truss ที่ค้ำยันไม่ให้โครงโก่งออกด้านข้าง ระยะไม่ค้ำยันจึงเท่ากับ 2 ช่องแผง (~5.25–6.00 ม.) ส่งผลทั้งกำลังแรงอัดและ Lateral-Torsional Buckling (LTB) ในขื่อที่รับแรงอัด</p>
          </div>
          <div class="note-box">
            <h4>3. ทิศทางเส้นทแยง (\\ vs /) และ Stress Reversal</h4>
            <p>ภายใต้น้ำหนักกด (LC1) ช่วงยื่นจะดึงขื่อบนและอัดขื่อล่าง แต่เมื่อเจอลมดูดยกตัวไต้ฝุ่น (LC3) แรงจะกลับขั้วทันที — ขื่อบนกลายเป็นรับแรงอัดและเสี่ยงโก่งเดาะ จึงต้องจัดแนวเส้นทแยงและเสริมกำลังโซนโคนยื่นให้สมดุล</p>
          </div>
          <div class="note-box">
            <h4>4. 3-DOF Continuous Chords & อัตราส่วน PMM (H1-1)</h4>
            <p>ระบบคำนวณจริงจำลองขื่อบน-ล่างเป็นคานต่อเนื่องรับทั้งแรงตามแกนและโมเมนต์ดัดจากแปหลังคาและรางน้ำฝน 4 แถว (0.60×0.40 ม.) โดยใช้สมการปฏิสัมพันธ์ AISC H1-1: สีเขียว (0–74%), สีเหลือง (75–99%), สีแดง (&gt;100% เกินกำลัง)</p>
          </div>
          <div class="note-box">
            <h4>5. เกณฑ์ระยะแอ่นตัว L/180 (Serviceability) vs Ultimate & เสา Pinned R3</h4>
            <p>การเช็กกำลัง (<code>PMM</code>) ใช้เคส <strong>Ultimate</strong> (คูณ Load Factor เช่น 1.4/1.7/1.6) แต่การเช็กระยะแอ่นตัว <code>L/180 = 116.7 มม.</code> ใช้เคส <strong>Serviceability</strong> (ไม่คูณ Load Factor) — ชี้เมาส์ที่ป้าย <code>Δ (SRV)</code> หรือช่อง <code>Peak deflection</code> เพื่อดูระยะแอ่น Ultimate ประกอบการเช็ก P-Δ / Drift ได้ ส่วนเสา R1 และ R2 เป็น Roller รับแรงแนวดิ่งเท่านั้น แรงเฉือนแผ่นดินไหวแนวราบ Eh ทั้งหมดจึงถ่ายลงเสา Pinned R3 ต้นเดียว</p>
          </div>
          <div class="note-box">
            <h4>6. การวาดเส้นทแยงข้ามช่อง (Multi-Panel) เพื่อลดงบ</h4>
            <p>ใช้เครื่องมือ [4] Remove ลบเสาตั้งภายในและเส้นทแยงเดิมออกก่อน จากนั้นใช้ [1] หรือ [2] คลิกจุดต่อเชื่อมข้ามช่องได้สูงสุด 4 ช่องแผง (ห้ามคร่อมเสาซัพพอร์ต R2/R3 และเสาปลายยื่น) เพื่อลดความยาวเหล็กและประหยัดงบประมาณ</p>
          </div>
          <div class="note-box">
            <h4>7. มุมหมุนแกนท้องถิ่น (Chords Local β / Web Local β)</h4>
            <p>เกมนี้จำลองค่าเริ่มต้นแบบคงที่ที่ <strong>Chords Local β = 0°</strong> (เอวตั้ง/ปีกนอน) และ <strong>Web Local β = 0°</strong> โดยไม่มีปุ่มให้ปรับหมุน — ในงานวิศวกรรมจริง การหมุนแกนหน้าตัด H-Beam เป็น <code>90°</code> จะสลับค่า <code>Ix ↔ Iy</code> และ <code>rx ↔ ry</code> ซึ่งมีผลโดยตรงต่อการโก่งเดาะใน/นอกระนาบ (KL/r) และกำลังรับโมเมนต์ดัด (LTB)</p>
          </div>
          <div class="note-box">
            <h4>8. สัดส่วนความลึกของโครงถักในภาพแสดงผล (Truss Depth Visual Scale)</h4>
            <p>ภาพโครงถักบนหน้าจอถูกขยายสัดส่วนความสูงแนวตั้ง (~2.7 เท่า) เพื่อให้เลือกจุดต่อและวาดเส้นทแยงได้สะดวก โครงสร้างจริงจะแบนและเพรียวกว่าที่เห็นในภาพมาก (ความลึกจริง <code>2.50 ม.</code> ที่ R1, <code>3.28 ม.</code> ที่ R2, <code>4.00 ม.</code> ที่ R3 และ <code>0.50 ม.</code> ที่ปลายยื่น เทียบความยาวรวม <code>67.00 ม.</code>) ทั้งนี้การคำนวณ FEA และราคาทั้งหมดใช้พิกัดจริง 100%</p>
          </div>
          <div class="note-box" style="border-color:rgba(251,191,36,0.4);background:rgba(69,26,3,0.22);">
            <h4 style="color:#fbbf24;">⚠ ข้อควรทราบ (Educational Simulation Only)</h4>
            <p>เว็บแอปพลิเคชันนี้เป็นเกมและสื่อจำลองเพื่อการเรียนรู้พฤติกรรมโครงสร้างเท่านั้น ค่าคงที่ ราคา และสมมติฐานการคำนวณบางส่วนถูกปรับให้ง่ายต่อการเล่น ห้ามนำไปใช้อ้างอิงเพื่อการออกแบบหรือก่อสร้างจริงโดยไม่ผ่านการตรวจสอบและลงนามโดยวิศวกรโครงสร้างผู้ได้รับใบอนุญาต</p>
          </div>
        </div>
      </div>
    </div>

    <div class="modal-backdrop" data-el="solutionsBackdrop" style="display:none;" role="dialog" aria-modal="true" aria-label="Solution Guide">
      <div class="modal-dialog solution-modal-dialog">
        <div class="modal-head">
          <div>
            <span class="eyebrow" data-el="solEyebrow">TOPOLOGY TRADE-OFF GUIDE</span>
            <h3>แนวทางเฉลย 4 รูปแบบ & ข้อดี-ข้อเสีย (คำนวณ FEA สด)</h3>
          </div>
          <button type="button" class="modal-close" data-el="btnCloseSolutions">✕ ปิด</button>
        </div>
        <p class="panel-subtitle">ไม่มีรูปแบบใด "ดีที่สุดทุกด้าน" — การเลือกทิศทางเส้นทแยงเหนือเสา R3 คือการเลือกว่าจะให้แรงอัดไปตกที่ <strong>เสาตั้ง (V-16)</strong> หรือที่ <strong>เส้นทแยง (D-16 / D-17) และขื่อบน</strong> (<span style="color:#7dd3fc">+ดึง</span> / <span style="color:#fca5a5">-อัด</span>)</p>
        <div class="solution-grid" data-el="solGrid"></div>
      </div>
    </div>
  `;

  const headlineEl = containerEl.querySelector('[data-el="headline"]');
  const phasePillEl = containerEl.querySelector('[data-el="phasePill"]');
  const logBoxEl = containerEl.querySelector('[data-el="logBox"]');
  const btnNotes = containerEl.querySelector('[data-el="btnNotes"]');
  const btnSolutions = containerEl.querySelector('[data-el="btnSolutions"]');
  const btnNext = containerEl.querySelector('[data-el="btnNext"]');

  const notesBackdrop = modalMountEl.querySelector('[data-el="notesBackdrop"]');
  const btnCloseNotes = modalMountEl.querySelector('[data-el="btnCloseNotes"]');
  const solutionsBackdrop = modalMountEl.querySelector('[data-el="solutionsBackdrop"]');
  const btnCloseSolutions = modalMountEl.querySelector('[data-el="btnCloseSolutions"]');
  const solEyebrow = modalMountEl.querySelector('[data-el="solEyebrow"]');
  const solGrid = modalMountEl.querySelector('[data-el="solGrid"]');

  function syncModals() {
    notesBackdrop.style.display = activeModal === 'notes' ? 'flex' : 'none';
    solutionsBackdrop.style.display = activeModal === 'solutions' ? 'flex' : 'none';
  }

  function openNotes() {
    activeModal = 'notes';
    syncModals();
  }

  function renderSolutionCards(level) {
    const primaryCase = level.strengthCases[0] || 'LC1';
    solEyebrow.textContent = `TOPOLOGY TRADE-OFF GUIDE · LEVEL ${level.id} (${primaryCase})`;

    solGrid.innerHTML = SOLUTION_PRESETS.map((preset) => {
      const design = preset.buildDesign();
      const res = evaluateGameDesign({
        ...design,
        loadOverrides: level.loadOverrides,
        strengthCases: level.strengthCases,
        deflectionCase: level.deflectionCase,
        budgetLimit: level.budgetLimit,
        deflectionLimitMm: level.deflectionLimitMm,
        maxPmmLimit: level.maxPmmLimit
      });
      const members = res.resultsByCase[primaryCase]?.members || res.envelope.members;
      const byCode = (c) => members.find((m) => m.code === c);

      return `
        <article class="solution-card">
          <div class="solution-card-head">
            <div>
              <h4>${preset.name}</h4>
              <span class="solution-badge">${preset.badge}</span>
            </div>
            <span class="inspector-pill ${res.checks.allPassed ? 'ok' : 'fail'}">${res.checks.allPassed ? 'PASS' : 'CHECK'}</span>
          </div>
          <p class="solution-summary">${preset.summary}</p>
          <div class="solution-metrics">
            <span>งบ <strong>${res.budget.used.toLocaleString()}</strong> / ${level.budgetLimit.toLocaleString()}</span>
            <span>PMM <strong>${formatPmmPercent(res.envelope.maxPmm)}%</strong></span>
            <span>Δ <strong>${res.deflection.absTipDeflMm.toFixed(1)} mm</strong></span>
          </div>
          <div class="force-chips">
            ${formatForceChip('V-16', byCode('V-16'))}
            ${formatForceChip('D-16', byCode('D-16'))}
            ${formatForceChip('D-17', byCode('D-17'))}
            ${formatForceChip('BC-16', byCode('BC-16'))}
            ${formatForceChip('TC-16', byCode('TC-16'))}
          </div>
          <div class="solution-tradeoffs">
            <div class="pros-box">
              <strong>ข้อดี:</strong>
              <ul>${preset.pros.map((t) => `<li>${t}</li>`).join('')}</ul>
            </div>
            <div class="cons-box">
              <strong>ข้อเสีย / ภาระที่ย้ายไป:</strong>
              <ul>${preset.cons.map((t) => `<li>${t}</li>`).join('')}</ul>
            </div>
          </div>
          <button type="button" class="btn-secondary solution-apply-btn" data-preset-id="${preset.id}">
            นำแนวทางนี้ไปวางบนโครง
          </button>
        </article>
      `;
    }).join('');
  }

  function openSolutions() {
    if (!latestLevel) return;
    renderSolutionCards(latestLevel);
    activeModal = 'solutions';
    syncModals();
  }

  function closeModal() {
    if (!activeModal) return false;
    activeModal = null;
    syncModals();
    return true;
  }

  btnNotes.addEventListener('click', openNotes);
  btnSolutions.addEventListener('click', () => {
    if (!btnSolutions.disabled) openSolutions();
  });
  btnCloseNotes.addEventListener('click', closeModal);
  btnCloseSolutions.addEventListener('click', closeModal);
  notesBackdrop.addEventListener('click', (e) => {
    if (e.target === notesBackdrop) closeModal();
  });
  solutionsBackdrop.addEventListener('click', (e) => {
    if (e.target === solutionsBackdrop) closeModal();
  });
  solGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset-id]');
    if (!btn) return;
    const presetId = btn.getAttribute('data-preset-id');
    closeModal();
    if (onApplySolutionPreset) onApplySolutionPreset(presetId);
  });
  btnNext.addEventListener('click', () => {
    if (onNextLevel) onNextLevel();
  });

  function update(state, level) {
    latestLevel = level;
    const status = state.testState.status;
    headlineEl.textContent = HEADLINES[status] || 'Standing by';

    const pct = Math.round((state.testState.loadFactor || 0) * 100);
    const phases = level.animationPhases || [];
    const curPhase = phases[Math.min(state.testState.phaseIndex, Math.max(0, phases.length - 1))];
    phasePillEl.textContent = status === 'idle'
      ? 'READY'
      : `${curPhase ? curPhase.caseCode : ''} ${pct}%`.trim();

    logBoxEl.textContent = state.fieldLog.message;
    logBoxEl.className = `fieldlog-status ${state.fieldLog.severity || 'info'}`;

    const attempts = state.failedAttemptsByLevel?.[level.id] || 0;
    const isCompleted = state.completedLevels.includes(level.id);
    const unlocked = attempts >= SOLUTION_UNLOCK_THRESHOLD || isCompleted;

    btnSolutions.disabled = !unlocked;
    btnSolutions.classList.toggle('unlocked', unlocked);
    if (unlocked) {
      btnSolutions.textContent = '💡 แนวทางเฉลย (4 แบบ)';
      btnSolutions.title = 'เปิดเปรียบเทียบแนวทางเฉลย 4 รูปแบบพร้อมแรงจริงและข้อดี-ข้อเสีย';
    } else {
      btnSolutions.textContent = `🔒 แนวทางเฉลย (${attempts}/${SOLUTION_UNLOCK_THRESHOLD})`;
      btnSolutions.title = `ทดสอบไม่ผ่านครบ ${SOLUTION_UNLOCK_THRESHOLD} ครั้งเพื่อปลดล็อกแนวทางเฉลย 4 รูปแบบ`;
    }

    const canAdvance = status === 'passed' && level.id < LEVELS.length;
    btnNext.style.display = canAdvance ? 'inline-flex' : 'none';
  }

  return {
    update,
    closeModal,
    isModalOpen: () => activeModal !== null
  };
}
