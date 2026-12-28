/*************************************************************************
 * game/renderer/loadTestAnimator.js
 * อนิเมชัน LIVE LOAD TEST (0% -> 100%) รองรับหลายเฟส (เช่น LC4 -> LC5)
 * และ Play / Pause / Resume / Reset
 *************************************************************************/

import { formatPmmPercent } from '../engine/gameFeaBridge.js';

const PHASE_DURATION_MS = 2200;
const PHASE_HOLD_MS = 450;

export function createLoadTestAnimator({ store, getLevelById }) {
  let rafId = null;
  let lastTimestamp = null;
  let holdElapsedMs = 0;
  let isHolding = false;

  function cancelRaf() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTimestamp = null;
  }

  function stop() {
    cancelRaf();
    holdElapsedMs = 0;
    isHolding = false;
  }

  function buildFailureMessage(analysis, level) {
    const reasons = [];
    if (!analysis.checks.stable) {
      reasons.push('โครงสร้างไม่เสถียร (ขาดเส้นทแยงรับแรงเฉือน)');
    }
    if (!analysis.checks.budgetPassed) {
      const over = analysis.budget.used - analysis.budget.limit;
      reasons.push(`เกินงบประมาณ +${over.toLocaleString()} cr`);
    }
    if (!analysis.checks.capacityPassed) {
      const pct = formatPmmPercent(analysis.envelope.maxPmm);
      reasons.push(`กำลังเกินพิกัดที่ ${analysis.envelope.maxPmmCode} (${pct}% > 100%)`);
    }
    if (!analysis.checks.deflectionPassed) {
      reasons.push(
        `ระยะแอ่นปลายยื่น ${analysis.deflection.absTipDeflMm.toFixed(1)} มม. > ${level.deflectionLimitMm.toFixed(1)} มม.`
      );
    }
    return `ทดสอบไม่ผ่าน: ${reasons.join(' • ')}`;
  }

  function finalizeTest(level) {
    stop();
    const { analysis } = store.getState();
    const lastIdx = Math.max(0, (level.animationPhases?.length || 1) - 1);

    if (analysis.checks.allPassed) {
      store.markLevelPassed(level.id);
      return;
    }

    if (
      analysis.checks.stable &&
      analysis.checks.capacityPassed &&
      analysis.checks.deflectionPassed &&
      !analysis.checks.budgetPassed
    ) {
      const over = analysis.budget.used - analysis.budget.limit;
      store.recordFailedAttempt(level.id);
      store.updateTestState({
        status: 'overbudget',
        loadFactor: 1.0,
        phaseIndex: lastIdx,
        message: `ผ่านโครงสร้าง (แข็งแรงและแอ่นไม่เกินเกณฑ์) แต่ไม่ประหยัด! เกินงบ +${over.toLocaleString()} cr — ลองลดเกรดชิ้นส่วนสีฟ้าเป็น H-300 หรือลบเสาตั้งเพื่อวาดข้ามช่อง`,
        severity: 'warn'
      });
      return;
    }

    store.recordFailedAttempt(level.id);
    store.updateTestState({
      status: 'failed',
      loadFactor: 1.0,
      phaseIndex: lastIdx,
      message: buildFailureMessage(analysis, level),
      severity: 'error'
    });
  }

  function step(now) {
    const state = store.getState();
    if (state.testState.status !== 'running') {
      cancelRaf();
      return;
    }

    const level = getLevelById(state.currentLevelId);
    const phases = level.animationPhases || [{ caseCode: level.strengthCases[0] || 'LC1', label: 'LC1' }];
    const dt = lastTimestamp === null ? 0 : Math.min(80, Math.max(0, now - lastTimestamp));
    lastTimestamp = now;

    if (isHolding) {
      holdElapsedMs += dt;
      if (holdElapsedMs >= PHASE_HOLD_MS) {
        isHolding = false;
        holdElapsedMs = 0;
        const nextPhase = state.testState.phaseIndex + 1;
        if (nextPhase >= phases.length) {
          finalizeTest(level);
          return;
        }
        store.updateTestState({
          status: 'running',
          phaseIndex: nextPhase,
          loadFactor: 0,
          message: `กำลังทดสอบ ${phases[nextPhase].label} (0%)`,
          severity: 'info'
        });
      }
      rafId = requestAnimationFrame(step);
      return;
    }

    const nextFactor = Math.min(1.0, state.testState.loadFactor + dt / PHASE_DURATION_MS);
    const curPhase = phases[Math.min(state.testState.phaseIndex, phases.length - 1)];

    if (nextFactor >= 1.0) {
      const isLastPhase = state.testState.phaseIndex >= phases.length - 1;
      store.updateTestState({
        status: 'running',
        loadFactor: 1.0,
        message: `ทดสอบ ${curPhase.label} ครบ 100% — กำลังประเมินผล...`,
        severity: 'info'
      });
      if (isLastPhase) {
        finalizeTest(level);
        return;
      }
      isHolding = true;
      holdElapsedMs = 0;
      rafId = requestAnimationFrame(step);
      return;
    }

    store.updateTestState({
      status: 'running',
      loadFactor: nextFactor,
      message: `กำลังเพิ่มน้ำหนัก ${curPhase.label}: ${(nextFactor * 100).toFixed(0)}%`,
      severity: 'info'
    });
    rafId = requestAnimationFrame(step);
  }

  function startLoop() {
    cancelRaf();
    rafId = requestAnimationFrame(step);
  }

  function toggle() {
    const state = store.getState();
    const level = getLevelById(state.currentLevelId);
    const phases = level.animationPhases || [{ caseCode: level.strengthCases[0] || 'LC1', label: 'LC1' }];
    const status = state.testState.status;

    if (status === 'running') {
      stop();
      store.updateTestState({
        status: 'paused',
        message: `หยุดชั่วคราวที่ ${(state.testState.loadFactor * 100).toFixed(0)}% — กด Resume หรือ Space เพื่อทดสอบต่อ`,
        severity: 'warn'
      });
      return;
    }

    if (status === 'paused') {
      store.updateTestState({
        status: 'running',
        message: `กำลังทดสอบ ${phases[Math.min(state.testState.phaseIndex, phases.length - 1)].label} ต่อ...`,
        severity: 'info'
      });
      startLoop();
      return;
    }

    // เริ่มทดสอบใหม่ตั้งแต่ 0%
    isHolding = false;
    holdElapsedMs = 0;
    store.updateTestState({
      status: 'running',
      phaseIndex: 0,
      loadFactor: 0,
      message: `เริ่มทดสอบ ${phases[0].label} (0% → 100%)`,
      severity: 'info'
    });
    startLoop();
  }

  return { toggle, stop };
}
