import { describe, it, expect } from 'vitest';
import {
  DEFAULT_GEOMETRY,
  DEFAULT_SECTIONS,
  DEFAULT_BRACING,
  DEFAULT_LOADS
} from '../src/config.js';
import { buildGeometry } from '../src/geometry.js';
import {
  computeSelfWeightBreakdown,
  getDistributedLineLoads,
  buildBaseNodalLoads,
  combineLoadVector
} from '../src/loads.js';

function makeDefaultGeom(geomOverride = {}, loadOverride = null) {
  return buildGeometry(
    { ...DEFAULT_GEOMETRY, ...geomOverride },
    'pratt',
    { ...DEFAULT_SECTIONS },
    { ...DEFAULT_BRACING },
    null,
    null,
    loadOverride ? { ...DEFAULT_LOADS, ...loadOverride } : { ...DEFAULT_LOADS }
  );
}

describe('Self-Weight Breakdown (BOQ Auto + 2 Allowances & Manual Override)', () => {
  it('คำนวณโหมด Auto (Main Truss จริง + % จุดต่อ + เผื่ออื่นๆ ksm) บนโครงยาว 67.00 ม. ถูกต้อง', () => {
    const geom = makeDefaultGeom({ tipDetail: 'flip_up' });
    const sw = computeSelfWeightBreakdown(geom, {
      ...DEFAULT_LOADS,
      baySpacing: 12.0,
      swAutoMode: true,
      swConnPct: 10.0,
      swExtraKsm: 15.0
    });

    const expectedActual = (sw.trussWeightTon * 1000.0) / (67.0 * 12.0);
    expect(sw.totalLength).toBeCloseTo(67.0, 5);
    expect(sw.swAutoMode).toBe(true);
    expect(sw.actualTrussKsm).toBeCloseTo(expectedActual, 5);
    expect(sw.connKsm).toBeCloseTo(expectedActual * 0.10, 5);
    expect(sw.effectiveSwKsm).toBeCloseTo(expectedActual * 1.10 + 15.0, 5);
    expect(sw.isUnderActual).toBe(false);

    // กรณีไม่ส่ง geom เข้ามา ต้องใช้ค่าสำรองความยาวรวม 67.0 ม.
    const swFallback = computeSelfWeightBreakdown(null, { ...DEFAULT_LOADS, swAutoMode: true });
    expect(swFallback.totalLength).toBe(67.0);
    expect(swFallback.swAutoMode).toBe(false);
  });

  it('แจ้งเตือน isUnderActual = true เมื่อกำหนด Manual ต่ำกว่าน้ำหนัก Main Truss จริง', () => {
    const geom = makeDefaultGeom();
    const swLow = computeSelfWeightBreakdown(geom, {
      ...DEFAULT_LOADS,
      baySpacing: 8.0,
      swAutoMode: false,
      swKsm: 50.0
    });

    expect(swLow.swAutoMode).toBe(false);
    expect(swLow.actualTrussKsm).toBeGreaterThan(50.0);
    expect(swLow.isUnderActual).toBe(true);
    expect(swLow.marginOverActualKsm).toBeLessThan(0);

    const swOk = computeSelfWeightBreakdown(geom, {
      ...DEFAULT_LOADS,
      baySpacing: 12.0,
      swAutoMode: false,
      swKsm: 80.0
    });
    expect(swOk.isUnderActual).toBe(false);
    expect(swOk.effectiveSwKsm).toBeCloseTo(80.0, 5);
  });
});

describe('Input Boundary & Sanitization (ช่องว่าง, ค่า 0 และค่าติดลบ)', () => {
  it('ปล่อยช่องว่าง ("", null, undefined, NaN) ต้องไม่เกิด NaN ในเวกเตอร์โหลด FEA', () => {
    const geom = makeDefaultGeom();
    const dirtyLoads = {
      baySpacing: '',
      swAutoMode: false,
      swConnPct: null,
      swExtraKsm: undefined,
      swKsm: NaN,
      s1TopSdl: '',
      s1TopLl: null,
      s1BotSdl: undefined,
      s1BotLl: NaN,
      s2TopSdl: '',
      s2TopLl: '',
      s2BotSdl: '',
      s2BotLl: '',
      s3TopSdl: '',
      s3TopLl: '',
      s3BotSdl: '',
      s3BotLl: '',
      gutterLoadMode: 'uniform',
      gutterCount: '',
      gutterWidth: null,
      gutterDepth: undefined,
      gutterDl: '',
      gutterLl: null,
      tipSignDl: undefined,
      tipSignLl: NaN,
      wlUpInKsm: '',
      wlUpOutKsm: null,
      wlUnbInKsm: undefined,
      wlUnbOutKsm: NaN,
      eqEhRatio: '',
      eqEvRatio: null
    };

    const { cases, line } = buildBaseNodalLoads(geom, dirtyLoads);
    expect(line.bay).toBe(12.0);
    expect(line.swInfo.effectiveSwKsm).toBe(70.0);
    expect(line.gutterCount).toBe(4);

    for (const key of Object.keys(cases)) {
      for (const v of cases[key].Fy) expect(Number.isFinite(v)).toBe(true);
      for (const v of cases[key].Fz) expect(Number.isFinite(v)).toBe(true);
      for (const v of cases[key].panelMomentTop) expect(Number.isFinite(v)).toBe(true);
      for (const v of cases[key].panelMomentBot) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('ใส่ค่า 0 อย่างตั้งใจต้องได้ 0 จริง (ไม่เผลอเด้งกลับไปใช้ค่า Default)', () => {
    const geom = makeDefaultGeom();
    const zeroLoads = {
      ...DEFAULT_LOADS,
      swAutoMode: false,
      swConnPct: 0,
      swExtraKsm: 0,
      swKsm: 0,
      s1TopSdl: 0, s1TopLl: 0, s1BotSdl: 0, s1BotLl: 0,
      s2TopSdl: 0, s2TopLl: 0, s2BotSdl: 0, s2BotLl: 0,
      s3TopSdl: 0, s3TopLl: 0, s3BotSdl: 0, s3BotLl: 0,
      gutterDl: 0, gutterLl: 0,
      tipSignDl: 0, tipSignLl: 0,
      wlUpInKsm: 0, wlUpOutKsm: 0,
      wlUnbInKsm: 0, wlUnbOutKsm: 0,
      eqEhRatio: 0, eqEvRatio: 0
    };

    const { cases, line } = buildBaseNodalLoads(geom, zeroLoads);
    expect(line.swInfo.effectiveSwKsm).toBe(0);
    expect(line.wGutterDl3).toBe(0);
    expect(line.wGutterLl3).toBe(0);
    expect(Math.max(...Array.from(cases.DL.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.LL.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.WL_UP.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.WL_UNB.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.EQ_H.Fy, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.EQ_V.Fz, Math.abs))).toBe(0);
  });

  it('ค่าติดลบในช่องที่ห้ามติดลบ (baySpacing, SW, SDL/LL, Gutter, Signage, WL_UP, EQ) ต้องถูก Clamp อย่างปลอดภัย', () => {
    const geom = makeDefaultGeom();
    const lineAuto = getDistributedLineLoads({
      ...DEFAULT_LOADS,
      baySpacing: -5,
      swAutoMode: true,
      swConnPct: -20,
      swExtraKsm: -15
    }, geom);

    expect(lineAuto.bay).toBe(0.1);
    expect(lineAuto.swInfo.swConnPct).toBe(0);
    expect(lineAuto.swInfo.swExtraKsm).toBe(0);

    const negNonSigned = {
      ...DEFAULT_LOADS,
      swAutoMode: false,
      swKsm: -100,
      s1TopSdl: -80, s1TopLl: -50, s1BotSdl: -100, s1BotLl: -50,
      s2TopSdl: -80, s2TopLl: -50, s2BotSdl: -100, s2BotLl: -50,
      s3TopSdl: -80, s3TopLl: -50, s3BotSdl: -50,  s3BotLl: -10,
      gutterCount: -4,
      gutterWidth: -0.6,
      gutterDepth: -0.4,
      gutterDl: -0.6, gutterLl: -2.88,
      tipSignDl: -1.5, tipSignLl: -1.0,
      wlUpInKsm: -135, wlUpOutKsm: -200,
      eqEhRatio: -0.35, eqEvRatio: -0.16
    };

    const { cases, line } = buildBaseNodalLoads(geom, negNonSigned);
    expect(line.swInfo.effectiveSwKsm).toBe(0);
    expect(line.wDlTop1).toBe(0);
    expect(line.wLlTop1).toBe(0);
    expect(line.wDlBot3).toBe(0);
    expect(line.wWlUpIn).toBe(0);
    expect(line.wWlUpOut).toBe(0);
    expect(line.gutterCount).toBe(0);
    expect(line.gutterDl).toBe(0);
    expect(line.gutterLl).toBe(0);
    expect(line.tipSignDl).toBe(0);
    expect(line.tipSignLl).toBe(0);

    expect(Math.max(...Array.from(cases.DL.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.LL.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.WL_UP.Fz, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.EQ_H.Fy, Math.abs))).toBe(0);
    expect(Math.max(...Array.from(cases.EQ_V.Fz, Math.abs))).toBe(0);
  });

  it('ค่าติดลบที่อนุญาต (wlUnbOutKsm = -60 ksm) ต้องกดลง (-Fz) ส่วน wlUnbInKsm = +90 ksm ต้องดูดขึ้น (+Fz)', () => {
    const geom = makeDefaultGeom({ tipDetail: 'flip_up' });
    const { cases } = buildBaseNodalLoads(geom, {
      ...DEFAULT_LOADS,
      wlUnbInKsm: 90.0,
      wlUnbOutKsm: -60.0
    });

    const innerTopNode = 4 + geom.nStations;
    expect(cases.WL_UNB.Fz[innerTopNode]).toBeGreaterThan(0);

    const cantTopNode = geom.sup3Idx + 4 + geom.nStations;
    expect(cases.WL_UNB.Fz[cantTopNode]).toBeLessThan(0);
  });
});

describe('Special Loads (4-Gutter Uniform/Point, Tip Load) & Load Combinations', () => {
  it('รางน้ำฝน 4 จุด โหมด Uniform (ค่าเริ่มต้น) เกลี่ยแรงรวม 4 รางตลอดช่วงยื่น 21.00 ม. และเกิดโมเมนต์ w*Lp^2/10 ถูกต้อง', () => {
    const geom = makeDefaultGeom();
    const { cases, line } = buildBaseNodalLoads(geom, {
      ...DEFAULT_LOADS,
      swAutoMode: false,
      swKsm: 0,
      s1TopSdl: 0, s1TopLl: 0, s1BotSdl: 0, s1BotLl: 0,
      s2TopSdl: 0, s2TopLl: 0, s2BotSdl: 0, s2BotLl: 0,
      s3TopSdl: 0, s3TopLl: 0, s3BotSdl: 0, s3BotLl: 0,
      gutterLoadMode: 'uniform',
      gutterCount: 4,
      gutterDl: 0.60,
      gutterLl: 2.88,
      tipSignDl: 0,
      tipSignLl: 0
    });

    const expectedWDl = (4 * 0.60) / 21.0;
    const expectedWLl = (4 * 2.88) / 21.0;
    expect(line.wGutterDl3).toBeCloseTo(expectedWDl, 6);
    expect(line.wGutterLl3).toBeCloseTo(expectedWLl, 6);
    expect(line.totalGutterDl).toBeCloseTo(2.40, 6);
    expect(line.totalGutterLl).toBeCloseTo(11.52, 6);

    // ผลรวมแรงลงจุดต่อทั้งโครงต้องเท่ากับน้ำหนักรวม 4 รางเป๊ะ
    const sumDl = Array.from(cases.DL3.Fz).reduce((a, b) => a + b, 0);
    const sumLl = Array.from(cases.LL3.Fz).reduce((a, b) => a + b, 0);
    expect(sumDl).toBeCloseTo(-2.40, 5);
    expect(sumLl).toBeCloseTo(-11.52, 5);

    // โมเมนต์ท้องคานเฉพาะช่วงยื่น (2.625m) = w * Lp^2 / 10
    const Lp = 21.0 / 8.0;
    expect(cases.LL3.panelMomentTop[geom.sup3Idx]).toBeCloseTo(expectedWLl * (Lp * Lp) / 10.0, 6);
    expect(cases.LL3.panelMomentTop[0]).toBe(0);
  });

  it('รางน้ำฝนโหมด Point Load ที่ไม่ตกตรงจุดต่อ (Off-Node) ต้องแบ่งสัดส่วนแรงรวมเท่ากับ 1 และเกิดโมเมนต์ P*a*b/Lp', () => {
    const geom = makeDefaultGeom();
    const offNodeGutter = geom.gutters.find(g => !g.isOnNode);
    expect(offNodeGutter).toBeDefined();
    expect(offNodeGutter.ratioLeft + offNodeGutter.ratioRight).toBeCloseTo(1.0, 6);

    const { cases } = buildBaseNodalLoads(geom, {
      ...DEFAULT_LOADS,
      swAutoMode: false,
      swKsm: 0,
      s3TopSdl: 0, s3TopLl: 0, s3BotSdl: 0, s3BotLl: 0,
      gutterLoadMode: 'point',
      gutterDl: 1.0,
      gutterLl: 2.0
    });

    const expectedMoment = 2.0 * (offNodeGutter.a * offNodeGutter.b) / offNodeGutter.Lp;
    expect(cases.LL3.panelMomentTop[offNodeGutter.panelIdx]).toBeCloseTo(expectedMoment, 5);
  });

  it('โหลดปลายยื่น (ราง #5 / ป้ายไฟ) ลง Node ถูกต้องทั้งโหมด merged (100% ขื่อล่าง) และ flip_up (50/50 บน-ล่าง)', () => {
    const loads = {
      ...DEFAULT_LOADS,
      swAutoMode: false, swKsm: 0,
      s1TopSdl: 0, s1TopLl: 0, s1BotSdl: 0, s1BotLl: 0,
      s2TopSdl: 0, s2TopLl: 0, s2BotSdl: 0, s2BotLl: 0,
      s3TopSdl: 0, s3TopLl: 0, s3BotSdl: 0, s3BotLl: 0,
      gutterDl: 0, gutterLl: 0,
      tipSignDl: 4.0, tipSignLl: 2.0
    };

    const gMerged = makeDefaultGeom({ tipDetail: 'merged' });
    const cMerged = buildBaseNodalLoads(gMerged, loads).cases;
    expect(cMerged.DL.Fz[gMerged.tipIdx]).toBeCloseTo(-4.0, 5);
    expect(cMerged.LL.Fz[gMerged.tipIdx]).toBeCloseTo(-2.0, 5);

    const gFlip = makeDefaultGeom({ tipDetail: 'flip_up' });
    const cFlip = buildBaseNodalLoads(gFlip, loads).cases;
    expect(cFlip.DL.Fz[gFlip.tipIdx]).toBeCloseTo(-2.0, 5);
    expect(cFlip.DL.Fz[gFlip.tipIdx + gFlip.nStations]).toBeCloseTo(-2.0, 5);
  });

  it('สมการ Serviceability 3 เคส (SRV, SRV_W_DOWN, SRV_W_UP) รวมตัวคูณโหลดได้ถูกต้อง', () => {
    const geom = makeDefaultGeom();
    const { cases } = buildBaseNodalLoads(geom, DEFAULT_LOADS);

    const vGl = combineLoadVector(geom, cases, 'SRV');
    const vWDown = combineLoadVector(geom, cases, 'SRV_W_DOWN');
    const vWUp = combineLoadVector(geom, cases, 'SRV_W_UP');

    for (let i = 0; i < geom.nNodes; i++) {
      expect(vGl.Fz[i]).toBeCloseTo(cases.DL.Fz[i] + cases.LL.Fz[i], 6);
      expect(vWDown.Fz[i]).toBeCloseTo(
        cases.DL.Fz[i] + 0.75 * cases.LL.Fz[i] + 0.75 * cases.WL_UNB.Fz[i],
        6
      );
      expect(vWUp.Fz[i]).toBeCloseTo(cases.DL.Fz[i] + cases.WL_UP.Fz[i], 6);
    }
  });

  it('โมเมนต์ดัดท้องคานใน LC3 (0.9DL + 1.6WL_UP) ต้องหักล้างทิศทางกันก่อนใส่ค่าสัมบูรณ์', () => {
    const geom = makeDefaultGeom();
    const { cases } = buildBaseNodalLoads(geom, DEFAULT_LOADS);
    const vLc3 = combineLoadVector(geom, cases, 'LC3');

    const p = 2;
    const rawSigned = 0.9 * cases.DL.panelMomentTop[p] + 1.6 * cases.WL_UP.panelMomentTop[p];
    expect(vLc3.panelMomentTop[p]).toBeCloseTo(Math.abs(rawSigned), 6);
  });

  it('กรณีรหัส Load Case ไม่รู้จัก ต้องใช้ค่าสำรอง Default (1.4 DL + 1.7 LL เท่ากับ LC1)', () => {
    const geom = makeDefaultGeom();
    const { cases } = buildBaseNodalLoads(geom, DEFAULT_LOADS);

    const vUnknown = combineLoadVector(geom, cases, 'UNKNOWN_COMBO');
    const vLc1 = combineLoadVector(geom, cases, 'LC1');

    for (let i = 0; i < geom.nNodes; i++) {
      expect(vUnknown.Fz[i]).toBeCloseTo(vLc1.Fz[i], 6);
      expect(vUnknown.Fy[i]).toBeCloseTo(vLc1.Fy[i], 6);
    }
  });
});
