import { describe, expect, it } from 'vitest';
import {
  ALLOWABLE_DEFLECTION_MM,
  LOCKED_BRACING,
  LOCKED_GEOMETRY,
  STEEL_GRADES,
  addDiagonalMember,
  evaluateGameDesign,
  flipDiagonalMember,
  formatPmmPercent,
  isOverstressed,
  removeWebMember,
  restoreVerticalMember,
  setMemberGrade
} from '../game/engine/gameFeaBridge.js';
import { LEVELS } from '../game/levels/levels.js';
import { SOLUTION_PRESETS, SOLUTION_UNLOCK_THRESHOLD } from '../game/levels/solutionPresets.js';
import { addLocalEntry, clearLocalLeaderboard, fetchTopLeaderboard } from '../game/services/leaderboardService.js';
import { createGameStore } from '../game/state/gameStore.js';

describe('Game FEA Bridge — Locked Structural Specs', () => {
  it('ล็อกรูปทรง 67m flip_up 0.50m, Support R1-R2-R3 และ Sub-Truss ค้ำทุก 2 ช่อง', () => {
    expect(LOCKED_GEOMETRY.span1).toBe(24.0);
    expect(LOCKED_GEOMETRY.span2).toBe(22.0);
    expect(LOCKED_GEOMETRY.span3).toBe(21.0);
    expect(LOCKED_GEOMETRY.depthTip).toBe(0.50);
    expect(LOCKED_GEOMETRY.tipDetail).toBe('flip_up');
    expect(LOCKED_BRACING.topBracePanels).toBe(2);
    expect(LOCKED_BRACING.botBracePanels).toBe(2);
    expect(ALLOWABLE_DEFLECTION_MM).toBeCloseTo(116.6667, 2);

    const lv2 = LEVELS[1];
    const res = evaluateGameDesign({
      ...lv2.verifiedSolution,
      loadOverrides: lv2.loadOverrides,
      strengthCases: lv2.strengthCases,
      deflectionCase: lv2.deflectionCase,
      budgetLimit: lv2.budgetLimit
    });

    expect(res.geom.totalLength).toBeCloseTo(67.0, 5);
    expect(res.geom.sup1Idx).toBe(0);
    expect(res.geom.sup2Idx).toBe(8);
    expect(res.geom.sup3Idx).toBe(16);
    expect(res.geom.tipIdx).toBe(24);
    expect(res.geom.effectiveTipDepth).toBeCloseTo(0.50, 5);
    expect(res.envelope.members.find((m) => m.code === 'BC-16').Ly_m).toBeCloseTo(
      res.envelope.members.find((m) => m.code === 'BC-16').L * 2,
      4
    );
  });

  it('การเปลี่ยนเกรดเหล็กรายชิ้นส่วนส่งผลต่อน้ำหนัก งบประมาณ Self-Weight และ PMM จริง', () => {
    const lv2 = LEVELS[1];
    const stdRes = evaluateGameDesign({
      customLayout: lv2.verifiedSolution.customLayout,
      memberGrades: {},
      loadOverrides: lv2.loadOverrides,
      strengthCases: lv2.strengthCases,
      deflectionCase: lv2.deflectionCase,
      budgetLimit: lv2.budgetLimit
    });

    const grades = setMemberGrade({}, 'BC-16', 'reinforced');
    const upgradedRes = evaluateGameDesign({
      customLayout: lv2.verifiedSolution.customLayout,
      memberGrades: grades,
      loadOverrides: lv2.loadOverrides,
      strengthCases: lv2.strengthCases,
      deflectionCase: lv2.deflectionCase,
      budgetLimit: lv2.budgetLimit
    });

    expect(upgradedRes.budget.used).toBeGreaterThan(stdRes.budget.used);
    expect(upgradedRes.totalWeightTon).toBeGreaterThan(stdRes.totalWeightTon);
    expect(upgradedRes.lineLoads.swInfo.effectiveSwKsm).toBeGreaterThan(
      stdRes.lineLoads.swInfo.effectiveSwKsm
    );

    const stdBc16 = stdRes.envelope.members.find((m) => m.code === 'BC-16');
    const reinfBc16 = upgradedRes.envelope.members.find((m) => m.code === 'BC-16');
    expect(stdBc16.secName).toBe(STEEL_GRADES.standard.secName);
    expect(reinfBc16.secName).toBe(STEEL_GRADES.reinforced.secName);
    expect(reinfBc16.pmmRatio).toBeLessThan(stdBc16.pmmRatio);
  });

  it('รองรับการเพิ่ม สลับทิศ ลบ กู้คืนเสาตั้ง และป้องกันการลบขื่อ/เสาซัพพอร์ต', () => {
    const lv1 = LEVELS[0];
    const startRes = evaluateGameDesign({
      ...lv1.initialDesign,
      loadOverrides: lv1.loadOverrides,
      strengthCases: lv1.strengthCases,
      deflectionCase: lv1.deflectionCase,
      budgetLimit: lv1.budgetLimit
    });

    // เพิ่มเส้นทแยงช่อง P17 (T16 -> B17)
    const t16 = startRes.geom.nodes.find((n) => n.label === 'T16');
    const b17 = startRes.geom.nodes.find((n) => n.label === 'B17');
    const added = addDiagonalMember(
      lv1.initialDesign.customLayout,
      lv1.initialDesign.memberGrades,
      t16.id,
      b17.id,
      'reinforced'
    );
    expect(added.ok).toBe(true);
    expect(added.memberCode).toBe('D-17');
    expect(added.memberGrades['D-17']).toBe('reinforced');

    // สลับทิศ D-17
    const resAfterAdd = evaluateGameDesign({
      customLayout: added.customLayout,
      memberGrades: added.memberGrades,
      loadOverrides: lv1.loadOverrides
    });
    const d17 = resAfterAdd.envelope.members.find((m) => m.code === 'D-17');
    const flipped = flipDiagonalMember(added.customLayout, added.memberGrades, d17);
    expect(flipped.ok).toBe(true);
    expect(flipped.customLayout.diagonals.find((d) => d.s1 === 16 && d.s2 === 17).c1).toBe('BOT');

    // ลบขื่อและเสา Support / Tip ต้องถูกปฏิเสธ
    const bc1 = resAfterAdd.envelope.members.find((m) => m.code === 'BC-1');
    const v16 = resAfterAdd.envelope.members.find((m) => m.code === 'V-16');
    const v24 = resAfterAdd.envelope.members.find((m) => m.code === 'V-24');
    expect(removeWebMember(added.customLayout, added.memberGrades, bc1).ok).toBe(false);
    expect(removeWebMember(added.customLayout, added.memberGrades, v16).ok).toBe(false);
    expect(removeWebMember(added.customLayout, added.memberGrades, v24).ok).toBe(false);

    // ลบเสาตั้งทั่วไป V-18 แล้วกู้คืน
    const v18 = resAfterAdd.envelope.members.find((m) => m.code === 'V-18');
    const removedV18 = removeWebMember(added.customLayout, added.memberGrades, v18);
    expect(removedV18.ok).toBe(true);
    expect(removedV18.customLayout.removedVerticals).toContain(18);

    const restoredV18 = restoreVerticalMember(removedV18.customLayout, removedV18.memberGrades, 18, 'standard');
    expect(restoredV18.ok).toBe(true);
    expect(restoredV18.customLayout.removedVerticals).not.toContain(18);
  });

  it('รองรับการวาดเส้นทแยงข้ามช่อง (Multi-Panel) และบล็อกการตัดเสาตั้ง/คร่อมเสา Support R3', () => {
    const lv1 = LEVELS[0];
    let layout = lv1.starterTemplate.customLayout;
    let grades = {};
    let res = evaluateGameDesign({
      customLayout: layout,
      memberGrades: grades,
      loadOverrides: lv1.loadOverrides
    });

    const t17 = res.geom.nodes.find((n) => n.label === 'T17');
    const b19 = res.geom.nodes.find((n) => n.label === 'B19');
    expect(addDiagonalMember(layout, grades, t17.id, b19.id, 'standard').ok).toBe(false);

    for (const code of ['D-18', 'D-19', 'V-18']) {
      const m = res.envelope.members.find((x) => x.code === code);
      const rm = removeWebMember(layout, grades, m);
      expect(rm.ok).toBe(true);
      layout = rm.customLayout;
      grades = rm.memberGrades;
      res = evaluateGameDesign({
        customLayout: layout,
        memberGrades: grades,
        loadOverrides: lv1.loadOverrides
      });
    }

    const span2 = addDiagonalMember(layout, grades, t17.id, b19.id, 'reinforced');
    expect(span2.ok).toBe(true);
    expect(span2.memberCode).toBe('D-18_19');

    const resSpan2 = evaluateGameDesign({
      customLayout: span2.customLayout,
      memberGrades: span2.memberGrades,
      loadOverrides: lv1.loadOverrides
    });
    const dSpan2 = resSpan2.envelope.members.find((x) => x.code === 'D-18_19');
    expect(dSpan2.spanPanels).toBe(2);
    expect(dSpan2.secName).toBe(STEEL_GRADES.reinforced.secName);
    expect(flipDiagonalMember(span2.customLayout, span2.memberGrades, dSpan2).ok).toBe(true);

    const t15 = resSpan2.geom.nodes.find((n) => n.label === 'T15');
    const b17 = resSpan2.geom.nodes.find((n) => n.label === 'B17');
    expect(addDiagonalMember(span2.customLayout, span2.memberGrades, t15.id, b17.id, 'standard').ok).toBe(false);
  });
});

describe('Levels 1–5 (incl. L4.1 / L4.2) Calibration (Real FEA Verification)', () => {
  for (const level of LEVELS) {
    it(`ด่าน ${level.id} (${level.title}): initial FAIL, verifiedSolution PASS, all-reinforced เกินงบ`, () => {
      const initRes = evaluateGameDesign({
        ...level.initialDesign,
        loadOverrides: level.loadOverrides,
        strengthCases: level.strengthCases,
        deflectionCase: level.deflectionCase,
        budgetLimit: level.budgetLimit,
        deflectionLimitMm: level.deflectionLimitMm,
        maxPmmLimit: level.maxPmmLimit
      });
      expect(initRes.checks.allPassed).toBe(false);

      const solRes = evaluateGameDesign({
        ...level.verifiedSolution,
        loadOverrides: level.loadOverrides,
        strengthCases: level.strengthCases,
        deflectionCase: level.deflectionCase,
        budgetLimit: level.budgetLimit,
        deflectionLimitMm: level.deflectionLimitMm,
        maxPmmLimit: level.maxPmmLimit
      });
      expect(solRes.checks.stable).toBe(true);
      expect(solRes.checks.capacityPassed).toBe(true);
      expect(solRes.checks.deflectionPassed).toBe(true);
      expect(solRes.checks.budgetPassed).toBe(true);
      expect(solRes.checks.allPassed).toBe(true);

      const allReinfGrades = Object.fromEntries(
        solRes.geom.members.map((m) => [m.code, 'reinforced'])
      );
      const overBudgetRes = evaluateGameDesign({
        customLayout: level.verifiedSolution.customLayout,
        memberGrades: allReinfGrades,
        loadOverrides: level.loadOverrides,
        strengthCases: level.strengthCases,
        deflectionCase: level.deflectionCase,
        budgetLimit: level.budgetLimit,
        deflectionLimitMm: level.deflectionLimitMm,
        maxPmmLimit: level.maxPmmLimit
      });
      expect(overBudgetRes.budget.passed).toBe(false);
    });
  }
});

describe('Game Store Lifecycle', () => {
  it('โหลดด่าน แก้ไข Undo Reset และบันทึกความคืบหน้าได้ถูกต้อง', () => {
    const store = createGameStore(1);
    expect(store.getState().currentLevelId).toBe(1);
    expect(store.getState().analysis.checks.allPassed).toBe(false);

    const startBudget = store.getState().analysis.budget.used;
    const t16 = store.getState().analysis.geom.nodes.find((n) => n.label === 'T16');
    const b17 = store.getState().analysis.geom.nodes.find((n) => n.label === 'B17');

    store.setTool('standard');
    store.selectNode(t16.id);
    const addRes = store.selectNode(b17.id);
    expect(addRes.ok).toBe(true);
    expect(store.getState().analysis.budget.used).toBeGreaterThan(startBudget);

    expect(store.undo()).toBe(true);
    expect(store.getState().analysis.budget.used).toBe(startBudget);

    store.applyStarterTruss();
    expect(store.getState().analysis.geom.unbracedPanelIndices.length).toBe(0);

    for (const lv of LEVELS) {
      store.loadLevel(lv.id);
      store.applyHeavyTruss();
      const checks = store.getState().analysis.checks;
      expect(checks.capacityPassed).toBe(true);
      expect(checks.deflectionPassed).toBe(true);
      expect(checks.budgetPassed).toBe(false);
      expect(checks.allPassed).toBe(false);
    }

    store.loadLevel(1);
    store.resetDesign();
    expect(store.getState().analysis.budget.used).toBe(startBudget);

    store.loadLevel(4);
    expect(store.getState().currentLevelId).toBe(4);
    expect(store.getState().analysis.resultsByCase.LC4).toBeDefined();

    store.loadLevel(5);
    expect(store.getState().currentLevelId).toBe(5);
    expect(store.getState().analysis.resultsByCase.LC5).toBeDefined();
    expect(store.getState().analysis.resultsByCase.LC5.tipDeflMm).toBeGreaterThan(0);
    expect(store.getState().analysis.resultsByCase.LC5.reactions.R3y).toBeLessThan(-100);

    store.markLevelPassed(5);
    expect(store.getState().completedLevels).toContain(5);
    expect(store.getState().testState.status).toBe('passed');
  });

  it('บันทึกจำนวนครั้งไม่ผ่านครบ 5 ครั้ง และนำแนวทางเฉลย 4 รูปแบบไปวางได้จริง', () => {
    const store = createGameStore(2);
    for (let i = 1; i <= SOLUTION_UNLOCK_THRESHOLD; i++) {
      expect(store.recordFailedAttempt(2)).toBe(i);
    }
    expect(store.getState().failedAttemptsByLevel[2]).toBe(SOLUTION_UNLOCK_THRESHOLD);

    // ทดสอบ preset ทุกแบบผ่านทุกด่าน L1-L4
    for (const preset of SOLUTION_PRESETS) {
      for (const lv of LEVELS) {
        const res = evaluateGameDesign({
          ...preset.buildDesign(),
          loadOverrides: lv.loadOverrides,
          strengthCases: lv.strengthCases,
          deflectionCase: lv.deflectionCase,
          budgetLimit: lv.budgetLimit,
          deflectionLimitMm: lv.deflectionLimitMm,
          maxPmmLimit: lv.maxPmmLimit
        });
        expect(res.checks.allPassed).toBe(true);
      }
    }

    // ตรวจสอบข้อดี-ข้อเสีย Warren มาตรฐาน vs Warren กลับด้าน บน L2 (LC1)
    const lv2 = LEVELS[1];
    const warren = evaluateGameDesign({
      ...SOLUTION_PRESETS.find((p) => p.id === 'warren').buildDesign(),
      loadOverrides: lv2.loadOverrides,
      strengthCases: lv2.strengthCases,
      deflectionCase: lv2.deflectionCase,
      budgetLimit: lv2.budgetLimit
    });
    const warrenInv = evaluateGameDesign({
      ...SOLUTION_PRESETS.find((p) => p.id === 'warren_inv').buildDesign(),
      loadOverrides: lv2.loadOverrides,
      strengthCases: lv2.strengthCases,
      deflectionCase: lv2.deflectionCase,
      budgetLimit: lv2.budgetLimit
    });

    const wMembers = warren.resultsByCase.LC1.members;
    const wiMembers = warrenInv.resultsByCase.LC1.members;
    const getF = (list, code) => list.find((m) => m.code === code).force;

    expect(getF(wMembers, 'D-16')).toBeGreaterThan(0);
    expect(getF(wMembers, 'D-17')).toBeGreaterThan(0);
    expect(getF(wMembers, 'V-16')).toBeLessThan(-150);

    expect(getF(wiMembers, 'D-16')).toBeLessThan(0);
    expect(getF(wiMembers, 'D-17')).toBeLessThan(0);
    expect(Math.abs(getF(wiMembers, 'V-16'))).toBeLessThan(80);
    expect(Math.abs(getF(wiMembers, 'BC-16'))).toBeLessThan(Math.abs(getF(wMembers, 'BC-16')));
    expect(warrenInv.budget.used).toBeLessThan(warren.budget.used);

    // วาง preset ลง store แล้ว Undo ได้
    const prevBudget = store.getState().analysis.budget.used;
    expect(store.applySolutionPreset('hybrid_v')).toBe(true);
    expect(store.getState().analysis.checks.allPassed).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.getState().analysis.budget.used).toBe(prevBudget);
  });

  it('บันทึกงบถูกสุดแยกตามผู้เล่นและรีเซ็ตเมื่อเปลี่ยนชื่อ รวมถึงจัดอันดับ Top 10 ถูกต้อง', async () => {
    const store = createGameStore(1);
    store.setPlayerName('Alice', { resetProgress: true });
    expect(store.getState().playerName).toBe('Alice');
    expect(store.getState().completedLevels).toEqual([]);

    store.applySolutionPreset('pratt');
    const prattCost = store.getState().analysis.budget.used;
    store.markLevelPassed(1);
    expect(store.getState().bestCostByLevel[1]).toBe(prattCost);

    // ผ่านอีกครั้งด้วยวิธีที่ถูกกว่า (warren_inv) -> ต้องอัปเดตเป็นงบที่ถูกที่สุด
    store.applySolutionPreset('warren_inv');
    const invCost = store.getState().analysis.budget.used;
    store.markLevelPassed(1);
    expect(store.getState().bestCostByLevel[1]).toBe(Math.min(prattCost, invCost));

    // เปลี่ยนผู้เล่นพร้อม resetProgress -> ไม่ควรมีติ๊กถูกค้างจากผู้เล่นเดิม
    store.setPlayerName('Bob', { resetProgress: true });
    expect(store.getState().playerName).toBe('Bob');
    expect(store.getState().completedLevels).toEqual([]);
    expect(store.getState().bestCostByLevel).toEqual({});

    // ทดสอบการจัดเรียงอันดับ Top 10 และตัดชื่อซ้ำโดยเก็บเฉพาะงบที่ถูกที่สุดต่อ 1 ชื่อ
    clearLocalLeaderboard();
    addLocalEntry({ player_name: 'Somchai', total_cost: 16500, created_at: '2026-01-01T00:00:00Z' });
    addLocalEntry({ player_name: 'somchai', total_cost: 15803, created_at: '2026-01-02T00:00:00Z' });
    addLocalEntry({ player_name: 'Somchai', total_cost: 15803, created_at: '2026-01-03T00:00:00Z' });
    addLocalEntry({ player_name: 'OAT', total_cost: 15835, created_at: '2026-01-02T00:00:00Z' });
    const lb = await fetchTopLeaderboard(10);
    expect(Array.isArray(lb.entries)).toBe(true);
    const somchaiRows = lb.entries.filter((r) => r.player_name.toLowerCase() === 'somchai');
    expect(somchaiRows.length).toBeLessThanOrEqual(1);
    if (lb.source === 'local') {
      expect(lb.entries.map((r) => r.player_name.toLowerCase())).toEqual(['somchai', 'oat']);
      expect(lb.entries[0].total_cost).toBe(15803);
    }
  });

  it('แสดงผล PMM ทศนิยม 2 ตำแหน่งไม่ปัดข้าม 100% (ทดสอบเคส L3 เปลี่ยน 5 จุดเป็น H-400)', () => {
    expect(formatPmmPercent(0.99999)).toBe('99.99');
    expect(formatPmmPercent(1.00001)).toBe('100.01');
    expect(isOverstressed(0.999543)).toBe(false);
    expect(isOverstressed(1.00001)).toBe(true);

    const lv3 = LEVELS[2];
    const res = evaluateGameDesign({
      customLayout: lv3.initialDesign.customLayout,
      memberGrades: {
        'TC-16': 'reinforced',
        'TC-17': 'reinforced',
        'TC-18': 'reinforced',
        'TC-19': 'reinforced',
        'BC-16': 'reinforced'
      },
      loadOverrides: lv3.loadOverrides,
      strengthCases: lv3.strengthCases,
      deflectionCase: lv3.deflectionCase,
      budgetLimit: lv3.budgetLimit,
      deflectionLimitMm: lv3.deflectionLimitMm,
      maxPmmLimit: lv3.maxPmmLimit
    });

    expect(res.budget.used).toBe(3237);
    expect(res.envelope.maxPmmCode).toBe('BC-17');
    expect(formatPmmPercent(res.envelope.maxPmm)).toBe('99.95');
    expect(isOverstressed(res.envelope.maxPmm)).toBe(false);
    expect(res.checks.allPassed).toBe(true);
  });
});
