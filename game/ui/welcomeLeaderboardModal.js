/*************************************************************************
 * game/ui/welcomeLeaderboardModal.js
 * Modal แนะนำเกม + กรอกชื่อผู้เล่น (ไม่ต้อง Login) + ตารางอันดับ Top 10
 * เรียงตามงบประมาณรวมที่ถูกที่สุดเมื่อผ่านครบทั้ง 5 ด่าน (L1–L4.2)
 *************************************************************************/

import { LEVELS } from '../levels/levels.js';
import {
  fetchTopLeaderboard,
  submitLeaderboardEntry
} from '../services/leaderboardService.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createWelcomeLeaderboardModal({ modalMountEl, store }) {
  let activeModal = null; // null | 'welcome' | 'leaderboard'
  let lastSubmittedTotal = null;
  let lastStatusBanner = '';

  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <div class="modal-backdrop" data-el="welcomeBackdrop" style="display:none;" role="dialog" aria-modal="true" aria-label="Welcome">
      <div class="modal-dialog welcome-dialog">
        <div class="modal-head">
          <div>
            <span class="eyebrow">STRUCTURAL ENGINEERING GAME · 3-DOF FEA</span>
            <h3>Long-Span Cantilever Truss Challenge</h3>
          </div>
          <button type="button" class="modal-close" data-el="btnCloseWelcome" style="display:none;">✕ ปิด</button>
        </div>
        <div class="welcome-intro">
          <p>สวมบทบาทวิศวกรโครงสร้างออกแบบโครงถักหลังคายื่นยาว <strong>21.00 ม.</strong> ภายใต้ข้อจำกัดจริงจากมาตรฐาน <strong>AISC 360-16</strong> และ Sub-Truss ค้ำยันทุก 2 ช่อง</p>
          <div class="welcome-rules">
            <div class="rule-item"><strong>1. เป้าหมาย:</strong> ผ่านครบทั้ง <strong>5 ด่าน</strong> (<code>L1 → L4.2</code>) ในงบประมาณที่ <strong>ถูกที่สุด</strong> เพื่อขึ้นอันดับ 1–10 (ไม่ต้อง Login)</div>
            <div class="rule-item"><strong>2. สีตอนออกแบบ:</strong> <span class="dot-inline" style="background:#38bdf8"></span>ฟ้า = <code>H-300</code> • <span class="dot-inline" style="background:#a855f7"></span>ม่วง = <code>H-400</code> • <span class="dot-inline ring"></span>เส้นประมิ้นต์ = Sub-Truss</div>
            <div class="rule-item"><strong>3. สีตอน Run Test:</strong> <span class="dot-inline" style="background:#22c55e"></span>เขียว (0–74%) • <span class="dot-inline" style="background:#fbbf24"></span>เหลือง (75–99%) • <span class="dot-inline" style="background:#ef4444"></span>แดง (&gt;100%)</div>
          </div>
        </div>
        <form class="welcome-form" data-el="welcomeForm">
          <label for="playerNameInput" class="form-label-dark">ชื่อผู้เล่น / วิศวกร (แสดงในตาราง Top 10)</label>
          <input id="playerNameInput" data-el="nameInput" class="text-input-dark" type="text" maxlength="24" placeholder="กรอกชื่อของคุณ เช่น Somchai, BeamMaster..." required>
          <label class="checkbox-inline" data-el="resetWrap" style="display:none;">
            <input type="checkbox" data-el="chkResetProgress"> เริ่มนับสถิติทั้ง 5 ด่านใหม่สำหรับชื่อนี้
          </label>
          <div class="welcome-actions">
            <button type="submit" class="btn-primary-test">▶ เริ่มเล่น (Start Challenge)</button>
            <button type="button" class="btn-secondary" data-el="btnOpenLbFromWelcome">🏆 ดูอันดับ Top 10</button>
          </div>
        </form>
        <p class="welcome-disclaimer">หมายเหตุ: เว็บแอปนี้เป็นเกมจำลองเพื่อการเรียนรู้เท่านั้น ห้ามนำไปใช้อ้างอิงในการออกแบบหรือก่อสร้างจริง</p>
      </div>
    </div>

    <div class="modal-backdrop" data-el="lbBackdrop" style="display:none;" role="dialog" aria-modal="true" aria-label="Top 10 Leaderboard">
      <div class="modal-dialog lb-dialog">
        <div class="modal-head">
          <div>
            <span class="eyebrow">HALL OF FAME · LOWEST TOTAL COST</span>
            <h3>🏆 อันดับผู้ชนะ 1–10 (ผ่านครบ 5 ด่าน)</h3>
          </div>
          <button type="button" class="modal-close" data-el="btnCloseLb">✕ ปิด</button>
        </div>
        <div class="lb-meta-row">
          <span class="lb-player-summary" data-el="lbPlayerSummary">—</span>
          <span class="unit-pill" data-el="lbSourcePill">CHECKING...</span>
        </div>
        <p class="lb-sub-note">แสดงเฉพาะสถิติงบรวมถูกสุด 1 อันดับต่อ 1 ชื่อ (แต่ละด่านบันทึกเฉพาะค่างบที่ถูกที่สุดที่เคยผ่านของชื่อนั้น หากต้องการนับใหม่ให้กดชื่อผู้เล่นแล้วติ๊กเริ่มนับสถิติใหม่)</p>
        <div class="fieldlog-status success" data-el="lbBanner" style="display:none;"></div>
        <div class="lb-table-wrap">
          <table class="lb-table">
            <thead>
              <tr>
                <th>#</th>
                <th>ชื่อผู้เล่น</th>
                <th>งบรวม (cr)</th>
                <th>L1</th>
                <th>L2</th>
                <th>L3</th>
                <th>L4.1</th>
                <th>L4.2</th>
              </tr>
            </thead>
            <tbody data-el="lbBody">
              <tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:18px;">กำลังโหลดตารางอันดับ...</td></tr>
            </tbody>
          </table>
        </div>
        <div class="lb-footer-actions">
          <button type="button" class="btn-secondary" data-el="btnRefreshLb">↻ รีเฟรชอันดับ</button>
          <button type="button" class="btn-primary-test" data-el="btnManualSubmit" style="display:none;padding:7px 14px;font-size:12px;">บันทึกสถิติอีกครั้ง</button>
        </div>
      </div>
    </div>
  `;
  modalMountEl.appendChild(wrapper);

  const welcomeBackdrop = wrapper.querySelector('[data-el="welcomeBackdrop"]');
  const btnCloseWelcome = wrapper.querySelector('[data-el="btnCloseWelcome"]');
  const welcomeForm = wrapper.querySelector('[data-el="welcomeForm"]');
  const nameInput = wrapper.querySelector('[data-el="nameInput"]');
  const resetWrap = wrapper.querySelector('[data-el="resetWrap"]');
  const chkResetProgress = wrapper.querySelector('[data-el="chkResetProgress"]');
  const btnOpenLbFromWelcome = wrapper.querySelector('[data-el="btnOpenLbFromWelcome"]');

  const lbBackdrop = wrapper.querySelector('[data-el="lbBackdrop"]');
  const btnCloseLb = wrapper.querySelector('[data-el="btnCloseLb"]');
  const lbPlayerSummary = wrapper.querySelector('[data-el="lbPlayerSummary"]');
  const lbSourcePill = wrapper.querySelector('[data-el="lbSourcePill"]');
  const lbBanner = wrapper.querySelector('[data-el="lbBanner"]');
  const lbBody = wrapper.querySelector('[data-el="lbBody"]');
  const btnRefreshLb = wrapper.querySelector('[data-el="btnRefreshLb"]');
  const btnManualSubmit = wrapper.querySelector('[data-el="btnManualSubmit"]');

  function syncModals() {
    welcomeBackdrop.style.display = activeModal === 'welcome' ? 'flex' : 'none';
    lbBackdrop.style.display = activeModal === 'leaderboard' ? 'flex' : 'none';
  }

  function openWelcome() {
    const state = store.getState();
    nameInput.value = state.playerName || '';
    const hasPlayer = Boolean(state.playerName);
    btnCloseWelcome.style.display = hasPlayer ? 'inline-block' : 'none';
    resetWrap.style.display = hasPlayer ? 'inline-flex' : 'none';
    chkResetProgress.checked = false;
    activeModal = 'welcome';
    syncModals();
    setTimeout(() => nameInput.focus(), 40);
  }

  function renderPlayerSummary(state) {
    const done = LEVELS.filter((lv) => Number.isFinite(state.bestCostByLevel[lv.id])).length;
    if (done === LEVELS.length) {
      const total = LEVELS.reduce((acc, lv) => acc + state.bestCostByLevel[lv.id], 0);
      lbPlayerSummary.innerHTML = `<strong>${escapeHtml(state.playerName || 'Guest')}</strong> · ผ่านครบ 5/5 ด่าน · รวมถูกสุด <strong>${total.toLocaleString()} cr</strong>`;
      btnManualSubmit.style.display = 'inline-flex';
    } else {
      lbPlayerSummary.innerHTML = `<strong>${escapeHtml(state.playerName || 'Guest')}</strong> · ผ่านแล้ว ${done}/${LEVELS.length} ด่าน (ผ่านครบ 5 ด่านเพื่อบันทึกอันดับ)`;
      btnManualSubmit.style.display = 'none';
    }
  }

  async function refreshLeaderboard() {
    const state = store.getState();
    renderPlayerSummary(state);
    lbBody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:18px;">กำลังโหลดตารางอันดับ...</td></tr>';

    const { entries, source, error } = await fetchTopLeaderboard(10);
    lbSourcePill.textContent = source === 'supabase' ? '☁️ SUPABASE LIVE' : '💾 LOCAL STORAGE';
    lbSourcePill.title = error || '';

    if (lastStatusBanner) {
      lbBanner.textContent = lastStatusBanner;
      lbBanner.style.display = 'block';
    } else if (error) {
      lbBanner.textContent = error;
      lbBanner.className = 'fieldlog-status warn';
      lbBanner.style.display = 'block';
    } else {
      lbBanner.style.display = 'none';
    }

    if (entries.length === 0) {
      lbBody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:18px;">ยังไม่มีสถิติ — เป็นคนแรกที่ผ่านครบ 5 ด่าน!</td></tr>';
      return;
    }

    lbBody.innerHTML = entries.map((row, idx) => {
      const rank = idx + 1;
      const rankCls = rank === 1 ? 'rank-1' : rank === 2 ? 'rank-2' : rank === 3 ? 'rank-3' : '';
      const lc = row.level_costs || {};
      const cell = (k) => (Number.isFinite(Number(lc[k])) ? Number(lc[k]).toLocaleString() : '—');
      return `
        <tr class="${rankCls}">
          <td class="mono rank-cell">${rank}</td>
          <td class="player-cell">${escapeHtml(row.player_name)}</td>
          <td class="mono cost-cell">${Number(row.total_cost).toLocaleString()}</td>
          <td class="mono">${cell('L1')}</td>
          <td class="mono">${cell('L2')}</td>
          <td class="mono">${cell('L3')}</td>
          <td class="mono">${cell('L4.1')}</td>
          <td class="mono">${cell('L4.2')}</td>
        </tr>
      `;
    }).join('');
  }

  function openLeaderboard(bannerText = '') {
    lastStatusBanner = bannerText;
    lbBanner.className = 'fieldlog-status success';
    activeModal = 'leaderboard';
    syncModals();
    refreshLeaderboard();
  }

  function closeModal() {
    if (!activeModal) return false;
    // บังคับกรอกชื่อครั้งแรกก่อนเข้าเล่น
    if (activeModal === 'welcome' && !store.getState().playerName) return false;
    activeModal = null;
    syncModals();
    return true;
  }

  async function submitCurrentBest(state, openAfter = true) {
    const done = LEVELS.every((lv) => Number.isFinite(state.bestCostByLevel[lv.id]));
    if (!done) return;

    const totalCost = LEVELS.reduce((acc, lv) => acc + state.bestCostByLevel[lv.id], 0);
    const levelCosts = Object.fromEntries(
      LEVELS.map((lv) => [lv.code, state.bestCostByLevel[lv.id]])
    );
    const playerName = state.playerName || 'Engineer';

    const res = await submitLeaderboardEntry({ playerName, totalCost, levelCosts });
    lastSubmittedTotal = totalCost;
    const msg = res.error
      ? `🎉 ผ่านครบ 5 ด่าน! งบรวม ${totalCost.toLocaleString()} cr — ${res.error}`
      : res.skippedDuplicate
        ? `ℹ️ ชื่อ ${playerName} มีสถิติถูกกว่าหรือเท่ากันอยู่แล้ว (${Number(res.entry?.total_cost || totalCost).toLocaleString()} cr) — คงอันดับเดิมไว้ไม่สร้างรายชื่อซ้ำ`
        : `🎉 ยินดีด้วย ${playerName}! บันทึกสถิติงบรวมถูกสุด ${totalCost.toLocaleString()} cr เรียบร้อย (${res.source === 'supabase' ? 'Supabase' : 'ในเครื่อง'})`;

    if (openAfter) {
      openLeaderboard(msg);
    }
  }

  function checkAndSubmitIfAllComplete(state) {
    if (state.testState.status !== 'passed') return;
    const done = LEVELS.every((lv) => Number.isFinite(state.bestCostByLevel[lv.id]));
    if (!done) return;
    const totalCost = LEVELS.reduce((acc, lv) => acc + state.bestCostByLevel[lv.id], 0);
    if (lastSubmittedTotal !== null && totalCost >= lastSubmittedTotal) return;
    submitCurrentBest(state, true);
  }

  welcomeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = nameInput.value.trim();
    if (!raw) {
      nameInput.focus();
      return;
    }
    const prevName = store.getState().playerName;
    const resetProgress = chkResetProgress.checked || (prevName && prevName !== raw);
    store.setPlayerName(raw, { resetProgress });
    if (resetProgress) lastSubmittedTotal = null;
    activeModal = null;
    syncModals();
  });

  btnCloseWelcome.addEventListener('click', closeModal);
  btnCloseLb.addEventListener('click', closeModal);
  btnOpenLbFromWelcome.addEventListener('click', () => openLeaderboard(''));
  btnRefreshLb.addEventListener('click', () => {
    lastStatusBanner = '';
    refreshLeaderboard();
  });
  btnManualSubmit.addEventListener('click', () => submitCurrentBest(store.getState(), true));

  welcomeBackdrop.addEventListener('click', (e) => {
    if (e.target === welcomeBackdrop) closeModal();
  });
  lbBackdrop.addEventListener('click', (e) => {
    if (e.target === lbBackdrop) closeModal();
  });

  return {
    openWelcome,
    openLeaderboard,
    closeModal,
    isModalOpen: () => activeModal !== null,
    checkAndSubmitIfAllComplete
  };
}
