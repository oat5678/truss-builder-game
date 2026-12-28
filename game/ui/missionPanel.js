/*************************************************************************
 * game/ui/missionPanel.js
 * 03 / CURRENT MISSION — แสดงเกณฑ์ผ่านด่านสด และปุ่มขยายคำใบ้ (Hint)
 *************************************************************************/

import { formatPmmPercent } from '../engine/gameFeaBridge.js';
import { LEVELS } from '../levels/levels.js';

export function createMissionPanel({ containerEl }) {
  let renderedLevelId = null;
  let hintOpen = false;

  containerEl.innerHTML = `
    <div class="side-card-head">
      <div>
        <span class="eyebrow">03 / CURRENT MISSION</span>
        <h2 data-el="title">—</h2>
      </div>
      <span class="unit-pill" data-el="code">—</span>
    </div>
    <p class="panel-subtitle" data-el="desc"></p>
    <div class="criteria-list" data-el="staticCriteria"></div>
    <div class="criteria-list" style="border-top:none;">
      <div class="criteria-row">
        <span class="c-label">Strength (PMM ≤ 100%)</span>
        <span class="c-val"><span class="status-dot" data-el="dotCap"></span><span data-el="valCap">—</span></span>
      </div>
      <div class="criteria-row">
        <span class="c-label">Tip Deflection (L/180)</span>
        <span class="c-val"><span class="status-dot" data-el="dotDefl"></span><span data-el="valDefl">—</span></span>
      </div>
      <div class="criteria-row">
        <span class="c-label">Material Budget</span>
        <span class="c-val"><span class="status-dot" data-el="dotBudget"></span><span data-el="valBudget">—</span></span>
      </div>
    </div>
    <button type="button" class="hint-toggle" data-el="hintBtn" aria-expanded="false">
      <span>◇ Field engineer's hint</span>
      <span data-el="hintSign">+</span>
    </button>
    <div class="hint-body" data-el="hintBody" style="display:none;"></div>
  `;

  const titleEl = containerEl.querySelector('[data-el="title"]');
  const codeEl = containerEl.querySelector('[data-el="code"]');
  const descEl = containerEl.querySelector('[data-el="desc"]');
  const staticCriteriaEl = containerEl.querySelector('[data-el="staticCriteria"]');
  const dotCap = containerEl.querySelector('[data-el="dotCap"]');
  const valCap = containerEl.querySelector('[data-el="valCap"]');
  const dotDefl = containerEl.querySelector('[data-el="dotDefl"]');
  const valDefl = containerEl.querySelector('[data-el="valDefl"]');
  const dotBudget = containerEl.querySelector('[data-el="dotBudget"]');
  const valBudget = containerEl.querySelector('[data-el="valBudget"]');
  const hintBtn = containerEl.querySelector('[data-el="hintBtn"]');
  const hintSign = containerEl.querySelector('[data-el="hintSign"]');
  const hintBody = containerEl.querySelector('[data-el="hintBody"]');

  function syncHint() {
    hintBody.style.display = hintOpen ? 'block' : 'none';
    hintSign.textContent = hintOpen ? '−' : '+';
    hintBtn.setAttribute('aria-expanded', String(hintOpen));
  }

  hintBtn.addEventListener('click', () => {
    hintOpen = !hintOpen;
    syncHint();
  });

  function update(state, level) {
    if (renderedLevelId !== level.id) {
      renderedLevelId = level.id;
      hintOpen = false;
      titleEl.textContent = level.title;
      codeEl.textContent = `${level.code} · ${level.id}/${LEVELS.length}`;
      descEl.textContent = level.missionDesc;
      staticCriteriaEl.innerHTML = level.criteriaLabels
        .map(
          (row) => `<div class="criteria-row"><span class="c-label">${row.label}</span><span class="c-val">${row.value}</span></div>`
        )
        .join('');
      hintBody.textContent = level.engineerHint;
      syncHint();
    }

    const { checks, envelope, deflection, budget } = state.analysis;
    const isIdle = state.testState.status === 'idle';
    if (isIdle) {
      dotCap.className = 'status-dot';
      valCap.textContent = 'รอทดสอบ (Run Test)';
      dotDefl.className = 'status-dot';
      valDefl.textContent = 'รอทดสอบ (Run Test)';
    } else {
      dotCap.className = `status-dot ${checks.capacityPassed ? 'pass' : 'fail'}`;
      valCap.textContent = `${formatPmmPercent(envelope.maxPmm)}%`;

      dotDefl.className = `status-dot ${checks.deflectionPassed ? 'pass' : 'fail'}`;
      valDefl.textContent = `${deflection.absTipDeflMm.toFixed(1)} / ${level.deflectionLimitMm.toFixed(1)} mm`;
    }

    dotBudget.className = `status-dot ${checks.budgetPassed ? 'pass' : 'fail'}`;
    valBudget.textContent = `${budget.used.toLocaleString()} / ${budget.limit.toLocaleString()} cr`;
  }

  return { update };
}
