import { describe, it, expect } from 'vitest';
import {
  DEFAULT_GEOMETRY,
  DEFAULT_SECTIONS,
  DEFAULT_BRACING,
  DEFAULT_LOADS
} from '../src/config.js';
import {
  computeLinearMidDepth,
  buildGeometry,
  createCustomLayoutFromDirs,
  validateAndAddCustomDiagonal,
  validateAndRestoreCustomVertical
} from '../src/geometry.js';
import { runFullAnalysis } from '../src/capacity.js';

function makeBaseState(overrides = {}) {
  return {
    topology: overrides.topology || 'pratt',
    loadCase: overrides.loadCase || 'LC1',
    geometry: { ...DEFAULT_GEOMETRY, ...(overrides.geometry || {}) },
    sections: { ...DEFAULT_SECTIONS, ...(overrides.sections || {}) },
    bracing: { ...DEFAULT_BRACING, ...(overrides.bracing || {}) },
    loads: { ...DEFAULT_LOADS, ...(overrides.loads || {}) },
    customLayout: overrides.customLayout || null
  };
}

function buildHybridCustomLayout(state) {
  const ref = runFullAnalysis({ ...state, topology: 'pratt' }, 'pratt');
  const g = ref.geom;
  const dirs = [...g.diagDirs];
  dirs[g.sup3Idx - 1] = '\\';
  dirs[g.sup3Idx] = '/';
  dirs[g.sup3Idx + Math.floor(g.n3 / 2)] = '/';
  return createCustomLayoutFromDirs(dirs, g.totalPanels, g.isMergedTip);
}

describe('Geometry Builder, 21m Cantilever (8x2.625m), 4-Gutter Layout & Custom Mode Guards', () => {
  it('computeLinearMidDepth คำนวณความลึกเสากลางให้อยู่แนวเส้นตรงระหว่างซ้ายกับเสาหลักได้แม่นยำ', () => {
    const dMid = computeLinearMidDepth(24.0, 22.0, 2.50, 4.00);
    expect(dMid).toBeCloseTo(2.50 + 1.50 * (24.0 / 46.0), 6);
  });

  it('ค่าเริ่มต้นใหม่สร้างความยาวรวม 67.00 ม. (ช่วงยื่น 21.00 ม. / 8 = 2.625 ม.) และรางน้ำ 4 จุดจากริมยื่น 2+5.5+5.5+5.5 ม.', () => {
    const g = buildGeometry(DEFAULT_GEOMETRY, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING, null, null, DEFAULT_LOADS);
    expect(g.totalLength).toBeCloseTo(67.0, 6);
    expect(g.s3).toBeCloseTo(21.0, 6);
    expect(g.panelY[g.sup3Idx + 1] - g.panelY[g.sup3Idx]).toBeCloseTo(2.625, 6);

    // ตำแหน่งรางน้ำ 4 จุดวัดจากริมยื่น 67.00m: 2.0, 7.5, 13.0, 18.5m -> Y = [48.5, 54.0, 59.5, 65.0]
    expect(g.gutters.length).toBe(4);
    expect(g.gutters.map(gt => Number(gt.y.toFixed(2)))).toEqual([48.5, 54.0, 59.5, 65.0]);
    expect(g.gutters.map(gt => Number(gt.distFromTip.toFixed(2)))).toEqual([18.5, 13.0, 7.5, 2.0]);

    // กรณีปิดรางน้ำ (gutterCount = 0)
    const gZero = buildGeometry(DEFAULT_GEOMETRY, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING, null, null, {
      ...DEFAULT_LOADS,
      gutterCount: 0
    });
    expect(gZero.gutters.length).toBe(0);

    // กรณีช่วงยื่นสั้นเกินระยะ 2+5.5*3 = 18.5m -> ต้องกระจายสม่ำเสมอภายในช่วงยื่นอัตโนมัติ
    const gShort = buildGeometry({ ...DEFAULT_GEOMETRY, span3: 10.0 }, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING, null, null, DEFAULT_LOADS);
    expect(gShort.gutters.length).toBe(4);
    for (const gt of gShort.gutters) {
      expect(gt.y).toBeGreaterThan(gShort.ySup3);
      expect(gt.y).toBeLessThan(gShort.totalLength);
    }

    // กรณีโหมดเก่า (Legacy Quarter L/4 — 3 จุด)
    const gLegacy = buildGeometry({ ...DEFAULT_GEOMETRY, span3: 22.0 }, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING, null, null, {
      gutterCount: 3,
      gutterLayout: 'quarter'
    });
    expect(gLegacy.gutters.map(gt => Number(gt.y.toFixed(2)))).toEqual([51.5, 57.0, 62.5]);
  });

  it('รองรับดีเทลปลายยื่นทั้ง 3 แบบ (merged, flip_up, standard) และตั้งความลึกเสากลางเองได้ (autoDepthMid = false)', () => {
    const gMerged = buildGeometry({ ...DEFAULT_GEOMETRY, tipDetail: 'merged' }, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING);
    const gFlip = buildGeometry({ ...DEFAULT_GEOMETRY, tipDetail: 'flip_up' }, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING);
    const gStd = buildGeometry({ ...DEFAULT_GEOMETRY, tipDetail: 'standard', autoDepthMid: false, depthMid: 3.60 }, 'unknown_topo', DEFAULT_SECTIONS, DEFAULT_BRACING);

    expect(gMerged.nodes[gMerged.tipIdx + gMerged.nStations].inactive).toBe(true);
    expect(gFlip.nodes[gFlip.tipIdx + gFlip.nStations].inactive).toBe(false);
    expect(gMerged.members.length).toBe(gFlip.members.length - 2);
    expect(gFlip.members.length).toBe(gStd.members.length);
    expect(gStd.dMid).toBeCloseTo(3.60, 5);
  });

  it('โหมด Custom ป้องกันการวาดทแยงผิดกฎครบทุกเงื่อนไข (รวม Merged Tip, เกิน 4 ช่อง และคร่อมเสาหลัก) และอนุญาตวาดข้ามช่องที่ว่างได้', () => {
    const geom = buildGeometry(DEFAULT_GEOMETRY, 'pratt', DEFAULT_SECTIONS, DEFAULT_BRACING);
    const layout = createCustomLayoutFromDirs(geom.diagDirs, geom.totalPanels, geom.isMergedTip);
    const nS = geom.nStations;

    expect(validateAndAddCustomDiagonal(layout, geom, 999, 0).ok).toBe(false);
    expect(validateAndAddCustomDiagonal(layout, geom, geom.tipIdx + nS, geom.tipIdx - 1).ok).toBe(false);
    expect(validateAndAddCustomDiagonal(layout, geom, 0, 0 + nS).ok).toBe(false);
    expect(validateAndAddCustomDiagonal(layout, geom, 0, 2).ok).toBe(false);

    const rMergedTip = validateAndAddCustomDiagonal(layout, geom, (geom.totalPanels - 1) + nS, geom.totalPanels);
    expect(rMergedTip.ok).toBe(false);
    expect(rMergedTip.msg).toContain('รวบปลายแหลม');

    const rTooLong = validateAndAddCustomDiagonal(layout, geom, 0 + nS, 5);
    expect(rTooLong.ok).toBe(false);
    expect(rTooLong.msg).toContain('4 ช่องแผง');

    const rCrossSup2 = validateAndAddCustomDiagonal(layout, geom, (geom.sup2Idx - 1) + nS, geom.sup2Idx + 1);
    expect(rCrossSup2.ok).toBe(false);
    expect(rCrossSup2.msg).toContain('เสารองรับหลัก');

    const rCrossSup3 = validateAndAddCustomDiagonal(layout, geom, (geom.sup3Idx - 1) + nS, geom.sup3Idx + 1);
    expect(rCrossSup3.ok).toBe(false);
    expect(rCrossSup3.msg).toContain('เสารองรับหลัก');

    expect(validateAndAddCustomDiagonal(layout, geom, 0 + nS, 1).ok).toBe(false);
    expect(validateAndAddCustomDiagonal(layout, geom, 0, 1 + nS).ok).toBe(false);
    expect(validateAndAddCustomDiagonal(layout, geom, 0 + nS, 3).ok).toBe(false);

    layout.diagonals = layout.diagonals.filter(d => !(d.s1 >= 0 && d.s2 <= 2));
    const rBlockedByVert = validateAndAddCustomDiagonal(layout, geom, 2, 0 + nS);
    expect(rBlockedByVert.ok).toBe(false);
    expect(rBlockedByVert.msg).toContain('V-1');

    layout.removedVerticals.push(1);
    const rSpan2Rev = validateAndAddCustomDiagonal(layout, geom, 2, 0 + nS);
    expect(rSpan2Rev.ok).toBe(true);
    expect(layout.diagonals.some(d => d.s1 === 0 && d.s2 === 2)).toBe(true);

    const rShareStart = validateAndAddCustomDiagonal(layout, geom, 0 + nS, 1);
    expect(rShareStart.ok).toBe(false);
    expect(rShareStart.msg).toContain('มีจุดเริ่ม/จุดปลายร่วมกัน');

    const rRestoreBlocked = validateAndRestoreCustomVertical(layout, geom, 1);
    expect(rRestoreBlocked.ok).toBe(false);
    expect(rRestoreBlocked.msg).toContain('ตัดผ่านเส้นทแยงข้ามช่อง');
    expect(validateAndRestoreCustomVertical(layout, geom, 2).ok).toBe(false);

    layout.diagonals = layout.diagonals.filter(d => !(d.s1 === 2 && d.s2 === 3));
    layout.removedVerticals.push(2);
    expect(validateAndRestoreCustomVertical(layout, geom, 2).ok).toBe(true);
    layout.removedVerticals.push(2);
    const gCustom = buildGeometry(DEFAULT_GEOMETRY, 'custom', DEFAULT_SECTIONS, DEFAULT_BRACING, null, layout);
    expect(gCustom.members.some(m => m.code === 'V-1')).toBe(false);
    expect(gCustom.members.some(m => m.code === 'V-2')).toBe(false);
    expect(gCustom.unbracedPanelIndices).toContain(3);
  });

  it('วิเคราะห์ได้ครบทั้ง 6 รูปแบบการถักโดยไม่มีค่า NaN หรือ Infinity', () => {
    const topologies = ['mono', 'sym', 'pratt', 'warren', 'warren_inv', 'custom'];
    for (const topo of topologies) {
      const state = makeBaseState({ topology: topo });
      if (topo === 'custom') {
        state.customLayout = buildHybridCustomLayout(state);
      }
      const res = runFullAnalysis(state);
      expect(Number.isFinite(res.stats.maxPmm)).toBe(true);
      expect(res.stats.maxPmm).toBeGreaterThan(0);
      expect(Number.isFinite(res.stats.tipDeflSrvMm)).toBe(true);
      expect(Number.isFinite(res.stats.totalWeightTon)).toBe(true);
    }
  });
});

describe('3-DOF FEA Global Equilibrium & Boundary Conditions (67.00m Model)', () => {
  const allCases = [
    'LC1', 'LC6', 'LC7', 'LC8', 'LC2', 'LC3', 'LC4', 'LC5',
    'SRV', 'SRV_W_DOWN', 'SRV_W_UP', 'SRV_DL', 'DL', 'LL', 'WL_UP', 'EQ'
  ];

  it('สมดุลแรงรวมทุกทิศทาง (∑Fz = 0, ∑Fy = 0, ∑M_R3 = 0) ผ่านเกณฑ์ < 0.01 ตัน ในทุก Load Case', () => {
    const state = makeBaseState({ topology: 'pratt', loadCase: 'LC1' });
    const analysis = runFullAnalysis(state);
    const { geom, resultsByCase } = analysis;
    const yR3 = geom.ySup3;
    const zR3 = geom.botElev;

    for (const code of allCases) {
      const res = resultsByCase[code];
      const R = res.reactions;
      let sumFz = 0;
      let sumFy = 0;
      let sumMomentAboutR3 = 0;

      for (const n of geom.nodes) {
        if (n.inactive) continue;
        const fy = res.Fy[n.id];
        const fz = res.Fz[n.id];
        sumFy += fy;
        sumFz += fz;
        sumMomentAboutR3 += (n.y - yR3) * fz - (n.z - zR3) * fy;
      }

      sumMomentAboutR3 += (0 - yR3) * R.R1z + (geom.ySup2 - yR3) * R.R2z;

      expect(Math.abs(sumFz + R.R1z + R.R2z + R.R3z)).toBeLessThan(1e-2);
      expect(Math.abs(sumFy + R.R3y)).toBeLessThan(1e-2);
      expect(Math.abs(sumMomentAboutR3)).toBeLessThan(1e-1);
    }
  });

  it('เงื่อนไขขอบเขตที่จุดรองรับ (Boundary Conditions) มีการเคลื่อนตัวเป็น 0 ตามชนิด Support', () => {
    const analysis = runFullAnalysis(makeBaseState({ loadCase: 'LC4' }));
    const { geom, activeRes } = analysis;
    const U = activeRes.U;

    expect(Math.abs(U[2 * geom.sup1Idx + 1])).toBeLessThan(1e-9);
    expect(Math.abs(U[2 * geom.sup2Idx + 1])).toBeLessThan(1e-9);
    expect(Math.abs(U[2 * geom.sup3Idx])).toBeLessThan(1e-9);
    expect(Math.abs(U[2 * geom.sup3Idx + 1])).toBeLessThan(1e-9);
  });

  it('พฤติกรรม Pattern Load (LC6 vs LC8) และ Wind Uplift Stress Reversal (LC3 vs LC1) ถูกต้องตามหลักฟิสิกส์', () => {
    const analysis = runFullAnalysis(makeBaseState());
    const rLc6 = analysis.resultsByCase['LC6'].reactions;
    const rLc8 = analysis.resultsByCase['LC8'].reactions;

    expect(rLc6.R2z).toBeLessThan(rLc8.R2z);

    const tipIdx = analysis.geom.tipIdx;
    expect(analysis.resultsByCase['LC1'].U[2 * tipIdx + 1]).toBeLessThan(0);
    expect(analysis.resultsByCase['LC3'].U[2 * tipIdx + 1]).toBeGreaterThan(0);
  });

  it('Optimal Pratt (2-Pass Pre-Analysis) พลิกเส้นทแยงให้รับแรงดึงเป็นหลักภายใต้ LC1', () => {
    const analysis = runFullAnalysis(makeBaseState({ topology: 'pratt', loadCase: 'LC1' }));
    const diags = analysis.members.filter(m => m.group === 'DIAG');
    const compressedDiags = diags.filter(m => m.force < -1.0);
    expect(compressedDiags.length).toBe(0);
  });
});

describe('Verified Benchmarks (68m Legacy SAP2000 & 67m New Production Model)', () => {
  it('68m SAP2000 2D Verified Benchmark (Custom Hybrid + Tip flip_up + 3-Gutter Point + SW 70 ksm) ยังคงแม่นยำ 100%', () => {
    const legacyState = makeBaseState({
      topology: 'custom',
      loadCase: 'LC1',
      geometry: { span3: 22.0, tipDetail: 'flip_up' },
      bracing: { topBracePanels: 2, botBracePanels: 2, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 },
      loads: {
        swAutoMode: false,
        swKsm: 70.0,
        gutterLoadMode: 'point',
        gutterCount: 3,
        gutterLayout: 'quarter',
        gutterDl: 0.60,
        gutterLl: 2.40
      }
    });
    legacyState.customLayout = buildHybridCustomLayout(legacyState);

    const analysis = runFullAnalysis(legacyState);
    const { stats, members } = analysis;

    expect(stats.tipDeflSrvMm).toBeCloseTo(-71.63, 1);
    expect(stats.tipDeflSrvWDownMm).toBeCloseTo(-81.40, 1);
    expect(stats.tipDeflSrvWUpMm).toBeCloseTo(1.17, 1);
    expect(stats.tipDeflSrvWorstCode).toBe('SRV_W_DOWN');

    const bc17 = members.find(m => m.code === 'BC-17');
    const tc17 = members.find(m => m.code === 'TC-17');
    expect(bc17).toBeDefined();
    expect(tc17).toBeDefined();
    expect(bc17.Ly_m).toBeCloseTo(5.50, 2);
    expect(tc17.Ly_m).toBeCloseTo(5.57, 2);
    expect(bc17.pmmRatio).toBeCloseTo(0.439, 2);
    expect(tc17.pmmRatio).toBeCloseTo(0.383, 2);
  });

  it('67m New Production Model (21.0m / 8 = 2.625m + 4-Gutter Uniform) ผ่านเกณฑ์ PMM <= 1.0 และ Service L/180', () => {
    const state67 = makeBaseState({ topology: 'custom', loadCase: 'LC1' });
    state67.customLayout = buildHybridCustomLayout(state67);

    const analysis = runFullAnalysis(state67);
    const { stats, members } = analysis;
    const bc17 = members.find(m => m.code === 'BC-17');

    expect(bc17).toBeDefined();
    expect(bc17.Lx_m).toBeCloseTo(2.625, 3);
    expect(bc17.Ly_m).toBeCloseTo(5.250, 3);
    expect(bc17.pmmRatio).toBeLessThan(0.60);
    expect(stats.maxPmm).toBeLessThan(1.0);
    expect(Math.abs(stats.tipDeflSrvWorstMm)).toBeLessThan(stats.allowDeflMm);
  });
});
