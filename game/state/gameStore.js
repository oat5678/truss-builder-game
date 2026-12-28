/*************************************************************************
 * game/state/gameStore.js
 * State Store กลางของเกม (Pub-Sub + Undo Stack + Auto FEA Evaluation)
 * เก็บ session แยกตามชื่อผู้เล่นและบันทึกงบถูกสุดต่อด่าน (bestCostByLevel)
 *************************************************************************/

import {
  addDiagonalMember,
  cloneCustomLayout,
  evaluateGameDesign,
  flipDiagonalMember,
  removeWebMember,
  restoreVerticalMember,
  setMemberGrade
} from '../engine/gameFeaBridge.js';
import { LEVELS, cloneDesign, getLevelById } from '../levels/levels.js';
import { getSolutionPresetById } from '../levels/solutionPresets.js';

const SESSION_KEY = 'truss_challenge_session_v2';
const MAX_UNDO_STEPS = 40;

function readSession() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { playerName: '', bestCostByLevel: {} };
  }
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return { playerName: '', bestCostByLevel: {} };
    const parsed = JSON.parse(raw);
    const playerName = typeof parsed.playerName === 'string' ? parsed.playerName.trim().slice(0, 24) : '';
    const bestCostByLevel = (parsed.bestCostByLevel && typeof parsed.bestCostByLevel === 'object')
      ? parsed.bestCostByLevel
      : {};
    return { playerName, bestCostByLevel };
  } catch {
    return { playerName: '', bestCostByLevel: {} };
  }
}

function saveSession(playerName, bestCostByLevel) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ playerName, bestCostByLevel }));
  } catch {
    // ข้ามหาก storage ถูกปิดใช้งาน
  }
}

function deriveCompletedLevels(bestCostByLevel) {
  return Object.keys(bestCostByLevel || {})
    .map((k) => Number(k))
    .filter((id) => Number.isFinite(id) && Number.isFinite(Number(bestCostByLevel[id])))
    .sort((a, b) => a - b);
}

function evaluateForLevel(level, customLayout, memberGrades) {
  return evaluateGameDesign({
    customLayout,
    memberGrades,
    loadOverrides: level.loadOverrides,
    strengthCases: level.strengthCases,
    deflectionCase: level.deflectionCase,
    budgetLimit: level.budgetLimit,
    deflectionLimitMm: level.deflectionLimitMm,
    maxPmmLimit: level.maxPmmLimit
  });
}

function makeIdleTestState() {
  return {
    status: 'idle', // 'idle' | 'running' | 'paused' | 'passed' | 'overbudget' | 'failed'
    loadFactor: 0,
    phaseIndex: 0
  };
}

export function createGameStore(initialLevelId = 1) {
  const listeners = new Set();
  const initialLevel = getLevelById(initialLevelId);
  const initialDesign = cloneDesign(initialLevel.initialDesign);
  const saved = readSession();

  const state = {
    playerName: saved.playerName,
    bestCostByLevel: { ...saved.bestCostByLevel },
    completedLevels: deriveCompletedLevels(saved.bestCostByLevel),
    currentLevelId: initialLevel.id,
    activeTool: 'standard', // 'standard' | 'reinforced' | 'flip' | 'remove'
    selectedNodeId: null,
    selectedMemberCode: null,
    customLayout: initialDesign.customLayout,
    memberGrades: initialDesign.memberGrades,
    undoStack: [],
    failedAttemptsByLevel: {},
    analysis: evaluateForLevel(initialLevel, initialDesign.customLayout, initialDesign.memberGrades),
    testState: makeIdleTestState(),
    fieldLog: {
      message: `พร้อมทดสอบด่าน ${initialLevel.code}: ${initialLevel.title}`,
      severity: 'info'
    }
  };

  function emit() {
    for (const fn of listeners) {
      fn(state);
    }
  }

  function setFieldLog(message, severity = 'info') {
    state.fieldLog = { message, severity };
  }

  function pushUndo() {
    state.undoStack.push({
      customLayout: cloneCustomLayout(state.customLayout),
      memberGrades: { ...state.memberGrades }
    });
    if (state.undoStack.length > MAX_UNDO_STEPS) {
      state.undoStack.shift();
    }
  }

  function recompute(resetTest = true) {
    const level = getLevelById(state.currentLevelId);
    state.analysis = evaluateForLevel(level, state.customLayout, state.memberGrades);
    if (resetTest) {
      state.testState = makeIdleTestState();
    }
  }

  function setPlayerName(name, { resetProgress = false } = {}) {
    const clean = String(name || '').trim().slice(0, 24);
    if (!clean) return false;
    state.playerName = clean;
    if (resetProgress) {
      state.bestCostByLevel = {};
      state.completedLevels = [];
      state.failedAttemptsByLevel = {};
      const lv1 = getLevelById(1);
      const design = cloneDesign(lv1.initialDesign);
      state.currentLevelId = lv1.id;
      state.customLayout = design.customLayout;
      state.memberGrades = design.memberGrades;
      state.selectedNodeId = null;
      state.selectedMemberCode = null;
      state.undoStack = [];
      recompute(true);
    }
    saveSession(state.playerName, state.bestCostByLevel);
    setFieldLog(`ยินดีต้อนรับ ${clean} — ออกแบบให้ผ่านครบ 5 ด่านด้วยงบประมาณที่ถูกที่สุด!`, 'info');
    emit();
    return true;
  }

  function loadLevel(levelId) {
    const level = getLevelById(levelId);
    const design = cloneDesign(level.initialDesign);
    state.currentLevelId = level.id;
    state.customLayout = design.customLayout;
    state.memberGrades = design.memberGrades;
    state.selectedNodeId = null;
    state.selectedMemberCode = null;
    state.undoStack = [];
    recompute(true);
    setFieldLog(`โหลดด่าน ${level.code}: ${level.title} — ${level.subtitle}`, 'info');
    emit();
  }

  function setTool(tool) {
    if (!['standard', 'reinforced', 'flip', 'remove'].includes(tool)) return;
    state.activeTool = tool;
    state.selectedNodeId = null;
    const labels = {
      standard: 'เครื่องมือ [1] Standard Steel (H-300 สีฟ้า) — คลิกจุดต่อ 2 จุดเพื่อเพิ่มทแยง หรือคลิกชิ้นส่วนเพื่อเปลี่ยนเกรด',
      reinforced: 'เครื่องมือ [2] Reinforced Steel (H-400 สีม่วง) — คลิกจุดต่อ 2 จุดเพื่อเพิ่มทแยง หรือคลิกชิ้นส่วนเพื่ออัปเกรด',
      flip: 'เครื่องมือ [3] Flip Diagonal — คลิกเส้นทแยงเพื่อสลับทิศ \\ ↔ /',
      remove: 'เครื่องมือ [4] Remove — คลิกเส้นทแยงหรือเสาตั้งทั่วไปเพื่อลบและคืนงบประมาณ'
    };
    setFieldLog(labels[tool], 'info');
    emit();
  }

  function selectNode(nodeId) {
    const geom = state.analysis.geom;
    const node = geom.nodes[nodeId];
    if (!node || node.inactive) return { ok: false, msg: 'จุดต่อนี้ใช้งานไม่ได้' };

    if (state.activeTool !== 'standard' && state.activeTool !== 'reinforced') {
      state.selectedNodeId = null;
      setFieldLog('เลือกเครื่องมือ [1] หรือ [2] ก่อนคลิกเชื่อมจุดต่อ', 'warn');
      emit();
      return { ok: false, msg: 'กรุณาเลือกเครื่องมือเหล็กก่อน' };
    }

    if (state.selectedNodeId === null) {
      state.selectedNodeId = nodeId;
      setFieldLog(`เลือกจุดต่อ ${node.label} แล้ว — คลิกจุดต่อที่สองเพื่อสร้างชิ้นส่วน`, 'info');
      emit();
      return { ok: true, pending: true };
    }

    if (state.selectedNodeId === nodeId) {
      state.selectedNodeId = null;
      setFieldLog('ยกเลิกการเลือกจุดต่อ', 'info');
      emit();
      return { ok: true, cancelled: true };
    }

    const firstNode = geom.nodes[state.selectedNodeId];
    state.selectedNodeId = null;

    // หากเลือกจุดต่อบน-ล่างที่สถานีเดียวกัน ให้พยายามกู้คืนเสาตั้งภายใน
    if (firstNode && firstNode.stationIdx === node.stationIdx) {
      const res = restoreVerticalMember(
        state.customLayout,
        state.memberGrades,
        node.stationIdx,
        state.activeTool
      );
      if (!res.ok) {
        setFieldLog(res.msg, 'warn');
        emit();
        return res;
      }
      pushUndo();
      state.customLayout = res.customLayout;
      state.memberGrades = res.memberGrades;
      state.selectedMemberCode = res.memberCode;
      recompute(true);
      setFieldLog(res.msg, 'success');
      emit();
      return res;
    }

    const res = addDiagonalMember(
      state.customLayout,
      state.memberGrades,
      firstNode.id,
      node.id,
      state.activeTool
    );
    if (!res.ok) {
      setFieldLog(res.msg, 'warn');
      emit();
      return res;
    }

    pushUndo();
    state.customLayout = res.customLayout;
    state.memberGrades = res.memberGrades;
    state.selectedMemberCode = res.memberCode;
    recompute(true);
    setFieldLog(res.msg, 'success');
    emit();
    return res;
  }

  function clickMember(memberCode) {
    const member = state.analysis.envelope.members.find((m) => m.code === memberCode);
    if (!member) return { ok: false, msg: 'ไม่พบชิ้นส่วน' };

    state.selectedMemberCode = memberCode;
    state.selectedNodeId = null;

    if (state.activeTool === 'flip') {
      const res = flipDiagonalMember(state.customLayout, state.memberGrades, member);
      if (!res.ok) {
        setFieldLog(res.msg, 'warn');
        emit();
        return res;
      }
      pushUndo();
      state.customLayout = res.customLayout;
      state.memberGrades = res.memberGrades;
      recompute(true);
      setFieldLog(res.msg, 'success');
      emit();
      return res;
    }

    if (state.activeTool === 'remove') {
      const res = removeWebMember(state.customLayout, state.memberGrades, member);
      if (!res.ok) {
        setFieldLog(res.msg, 'warn');
        emit();
        return res;
      }
      pushUndo();
      state.customLayout = res.customLayout;
      state.memberGrades = res.memberGrades;
      state.selectedMemberCode = null;
      recompute(true);
      setFieldLog(res.msg, 'success');
      emit();
      return res;
    }

    const targetGrade = state.activeTool;
    if (member.grade === targetGrade) {
      setFieldLog(`เลือกชิ้นส่วน ${member.code} (${targetGrade === 'reinforced' ? 'H-400' : 'H-300'})`, 'info');
      emit();
      return { ok: true, unchanged: true };
    }

    pushUndo();
    state.memberGrades = setMemberGrade(state.memberGrades, memberCode, targetGrade);
    recompute(true);
    setFieldLog(
      `เปลี่ยน ${memberCode} เป็น ${targetGrade === 'reinforced' ? 'Reinforced (H-400 สีม่วง)' : 'Standard (H-300 สีฟ้า)'}`,
      'success'
    );
    emit();
    return { ok: true };
  }

  function applyStarterTruss() {
    const level = getLevelById(state.currentLevelId);
    const starter = cloneDesign(level.starterTemplate);
    pushUndo();
    state.customLayout = starter.customLayout;
    state.memberGrades = starter.memberGrades;
    state.selectedNodeId = null;
    state.selectedMemberCode = null;
    recompute(true);
    setFieldLog('โหลดโครงมาตรฐาน Default (H-300) ครบ 24 ช่องแล้ว — กด Test เพื่อดูจุดวิกฤตที่ต้องเสริมกำลัง', 'info');
    emit();
  }

  function applyHeavyTruss() {
    const level = getLevelById(state.currentLevelId);
    const starter = cloneDesign(level.starterTemplate);
    const preview = evaluateForLevel(level, starter.customLayout, {});
    const allReinforced = Object.fromEntries(
      preview.geom.members.map((m) => [m.code, 'reinforced'])
    );
    pushUndo();
    state.customLayout = starter.customLayout;
    state.memberGrades = allReinforced;
    state.selectedNodeId = null;
    state.selectedMemberCode = null;
    recompute(true);
    setFieldLog('โหลดโครงเสริมกำลัง Heavy (H-400) ทั้งโครงแล้ว — แข็งแรงแต่เกินงบ ลองลดเกรดจุดสีเขียวหรือวาดข้ามช่องเพื่อลดงบ', 'warn');
    emit();
  }

  function resetDesign() {
    const level = getLevelById(state.currentLevelId);
    const design = cloneDesign(level.initialDesign);
    pushUndo();
    state.customLayout = design.customLayout;
    state.memberGrades = design.memberGrades;
    state.selectedNodeId = null;
    state.selectedMemberCode = null;
    recompute(true);
    setFieldLog(`รีเซ็ตด่าน ${level.code} กลับสู่สภาพเริ่มต้น`, 'info');
    emit();
  }

  function undo() {
    if (state.undoStack.length === 0) {
      setFieldLog('ไม่มีประวัติการแก้ไขให้ย้อนกลับ', 'warn');
      emit();
      return false;
    }
    const prev = state.undoStack.pop();
    state.customLayout = prev.customLayout;
    state.memberGrades = prev.memberGrades;
    state.selectedNodeId = null;
    state.selectedMemberCode = null;
    recompute(true);
    setFieldLog('ย้อนกลับการแก้ไขล่าสุด (Undo)', 'info');
    emit();
    return true;
  }

  function selectMember(memberCode) {
    state.selectedMemberCode = memberCode;
    emit();
  }

  function updateTestState(patch) {
    state.testState = { ...state.testState, ...patch };
    if (patch.message) {
      setFieldLog(patch.message, patch.severity || 'info');
    }
    emit();
  }

  function recordFailedAttempt(levelId = state.currentLevelId) {
    const nextCount = (state.failedAttemptsByLevel[levelId] || 0) + 1;
    state.failedAttemptsByLevel = {
      ...state.failedAttemptsByLevel,
      [levelId]: nextCount
    };
    return nextCount;
  }

  function applySolutionPreset(presetId) {
    const preset = getSolutionPresetById(presetId);
    if (!preset) return false;
    const design = preset.buildDesign();
    pushUndo();
    state.customLayout = design.customLayout;
    state.memberGrades = design.memberGrades;
    state.selectedNodeId = null;
    state.selectedMemberCode = null;
    recompute(true);
    setFieldLog(`นำแนวทางเฉลย "${preset.name}" ไปวางบนโครงแล้ว — กด Run Load Test เพื่อดูผลจริง`, 'info');
    emit();
    return true;
  }

  function markLevelPassed(levelId = state.currentLevelId) {
    const usedCost = state.analysis.budget.used;
    const prevBest = state.bestCostByLevel[levelId];
    const nextBest = Number.isFinite(Number(prevBest)) ? Math.min(Number(prevBest), usedCost) : usedCost;

    state.bestCostByLevel = {
      ...state.bestCostByLevel,
      [levelId]: nextBest
    };
    state.completedLevels = deriveCompletedLevels(state.bestCostByLevel);
    saveSession(state.playerName, state.bestCostByLevel);

    const lv = getLevelById(levelId);
    const allDone = LEVELS.every((item) => Number.isFinite(Number(state.bestCostByLevel[item.id])));
    const totalCost = allDone
      ? LEVELS.reduce((acc, item) => acc + Number(state.bestCostByLevel[item.id]), 0)
      : null;

    state.testState = {
      ...state.testState,
      status: 'passed',
      loadFactor: 1.0
    };
    const keptCheaperPrev = Number.isFinite(Number(prevBest)) && usedCost > Number(prevBest);
    setFieldLog(
      allDone
        ? keptCheaperPrev
          ? `ผ่านด่าน ${lv.code} (งบรอบนี้ ${usedCost.toLocaleString()} cr · เก็บสถิติถูกสุดเดิม ${nextBest.toLocaleString()} cr) — ครบ 5 ด่าน งบรวมถูกสุด ${totalCost.toLocaleString()} cr`
          : `ผ่านด่าน ${lv.code} (${usedCost.toLocaleString()} cr) — ครบทั้ง 5 ด่านแล้ว! งบรวมถูกสุด ${totalCost.toLocaleString()} cr`
        : keptCheaperPrev
          ? `ผ่านด่าน ${lv.code} สำเร็จ! (งบรอบนี้ ${usedCost.toLocaleString()} cr · สถิติถูกสุดด่านนี้ยังเป็น ${nextBest.toLocaleString()} cr)`
          : `ผ่านด่าน ${lv.code} สำเร็จ! ใช้งบ ${usedCost.toLocaleString()} cr (สถิติถูกสุดด่านนี้ ${nextBest.toLocaleString()} cr)`,
      'success'
    );
    emit();
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function getState() {
    return state;
  }

  return {
    getState,
    subscribe,
    setPlayerName,
    loadLevel,
    setTool,
    selectNode,
    clickMember,
    applyStarterTruss,
    applyHeavyTruss,
    resetDesign,
    undo,
    selectMember,
    updateTestState,
    recordFailedAttempt,
    applySolutionPreset,
    markLevelPassed
  };
}
