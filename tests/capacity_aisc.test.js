import { describe, it, expect } from 'vitest';
import {
  E_MODULUS,
  FY_SM520,
  H_SECTIONS,
  DEFAULT_GEOMETRY,
  DEFAULT_SECTIONS,
  DEFAULT_BRACING,
  DEFAULT_LOADS
} from '../src/config.js';
import { computeMemberCapacity, runFullAnalysis } from '../src/capacity.js';

function makeMember(secName, L_m, group = 'TOP') {
  return {
    code: `${group}-TEST`,
    group,
    L: L_m,
    secName,
    sec: H_SECTIONS[secName]
  };
}

describe('AISC 360-16 LRFD Axial & Buckling Capacity', () => {
  it('กำลังรับแรงดึง (Tension) ตรงตามสูตร 0.90 * Fy * A / 1000', () => {
    const m = makeMember('H-400x400x18x28', 2.75, 'TOP');
    const cap = computeMemberCapacity(m, +300, { topBracePanels: 2, botBracePanels: 2, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 }, 0);
    const expectedPhiPnT = (0.90 * FY_SM520 * H_SECTIONS['H-400x400x18x28'].A) / 1000.0;
    expect(cap.phiPnTension).toBeCloseTo(expectedPhiPnT, 3);
    expect(cap.phiPn).toBeCloseTo(expectedPhiPnT, 3);
  });

  it('แยกการโก่งเดาะช่วง Inelastic (KL/r <= 4.71√(E/Fy)) และ Elastic Euler (KL/r > 4.71√(E/Fy)) ถูกต้อง', () => {
    const sec = H_SECTIONS['H-200x200x8x12'];
    const br = { topBracePanels: 1, botBracePanels: 1, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 };

    // L = 3.0m -> KL/r = 300 / 5.02 = 59.76 <= 112.12 (Inelastic)
    const capInelastic = computeMemberCapacity(makeMember('H-200x200x8x12', 3.0, 'TOP'), -50, br, 0);
    const klr1 = 300.0 / sec.ry;
    const fe1 = (Math.PI * Math.PI * E_MODULUS) / (klr1 * klr1);
    const fcr1 = Math.pow(0.658, FY_SM520 / fe1) * FY_SM520;
    expect(capInelastic.phiPnComp).toBeCloseTo((0.90 * fcr1 * sec.A) / 1000.0, 3);

    // L = 7.0m -> KL/r = 700 / 5.02 = 139.44 > 112.12 (Elastic Euler)
    const capElastic = computeMemberCapacity(makeMember('H-200x200x8x12', 7.0, 'TOP'), -50, br, 0);
    const klr2 = 700.0 / sec.ry;
    const fe2 = (Math.PI * Math.PI * E_MODULUS) / (klr2 * klr2);
    const fcr2 = 0.877 * fe2;
    expect(capElastic.phiPnComp).toBeCloseTo((0.90 * fcr2 * sec.A) / 1000.0, 3);
  });

  it('ใช้ค่า K = 0.85 สำหรับ Web (DIAG/VERT) และ K = 1.00 สำหรับ Chords (TOP/BOT)', () => {
    const br = { topBracePanels: 1, botBracePanels: 1, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 };
    const capChord = computeMemberCapacity(makeMember('H-300x300x10x15', 4.0, 'BOT'), -100, br, 0);
    const capWeb = computeMemberCapacity(makeMember('H-300x300x10x15', 4.0, 'DIAG'), -100, br, 0);

    expect(capWeb.kl_r).toBeCloseTo(capChord.kl_r * 0.85, 5);
    expect(capWeb.phiPnComp).toBeGreaterThan(capChord.phiPnComp);
  });
});

describe('AISC 360-16 Flexural (LTB 3 Zones), Local Axis β=90° & Interaction H1-1', () => {
  it('คำนวณกำลังดัด Φb*Mn ครบทั้ง 3 โซน LTB (Plastic, Inelastic LTB, Elastic LTB) ที่ β = 0°', () => {
    const br = { topBracePanels: 1, botBracePanels: 1, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 };

    // H-400x400x18x28: Lp = 4.23m, Lr = 16.88m
    const z1 = computeMemberCapacity(makeMember('H-400x400x18x28', 2.0, 'TOP'), -10, br, 10);
    const z2 = computeMemberCapacity(makeMember('H-400x400x18x28', 6.0, 'TOP'), -10, br, 10);
    const z3 = computeMemberCapacity(makeMember('H-400x400x18x28', 20.0, 'TOP'), -10, br, 10);

    expect(z1.phiMn_in).toBeCloseTo(160.38, 1);
    expect(z2.phiMn_in).toBeCloseTo(151.96, 1);
    expect(z3.phiMn_in).toBeCloseTo(82.94, 1);
    expect(z1.phiMn_in).toBeGreaterThan(z2.phiMn_in);
    expect(z2.phiMn_in).toBeGreaterThan(z3.phiMn_in);
  });

  it('การหมุนแกน Local Axis β = 90° ดัดรอบแกนอ่อน (ไม่ลด LTB) และสลับแกน rx/ry ถูกต้อง', () => {
    const br90 = { topBracePanels: 2, botBracePanels: 2, chordFlexFactor: 1.0, chordBetaDeg: 90, webBetaDeg: 90 };
    const mShort = computeMemberCapacity(makeMember('H-400x400x18x28', 2.0, 'TOP'), -100, br90, 10);
    const mLong = computeMemberCapacity(makeMember('H-400x400x18x28', 10.0, 'TOP'), -100, br90, 10);

    // Minor axis bending (Section F6): 0.90 * Fy * Zy / 1e5 = 73.224 t-m คงที่ไม่ขึ้นกับ Ly
    expect(mShort.phiMn_in).toBeCloseTo(73.224, 2);
    expect(mLong.phiMn_in).toBeCloseTo(73.224, 2);
    expect(mShort.governingAxis).toContain('Major rx');
  });

  it('สมการปฏิสัมพันธ์ AISC H1-1a (Pr/Pc >= 0.2) และ H1-1b (Pr/Pc < 0.2) ถูกต้องแม่นยำ', () => {
    const br = { topBracePanels: 1, botBracePanels: 1, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 };
    const m = makeMember('H-400x400x18x28', 2.75, 'TOP');

    // กรณี H1-1a: Pr/Pc = 300 / 957.096 = 0.3134 >= 0.2
    const capA = computeMemberCapacity(m, +300, br, 20);
    const prPcA = 300 / capA.phiPnTension;
    const mrMcA = 20 / capA.phiMn_in;
    expect(prPcA).toBeGreaterThanOrEqual(0.2);
    expect(capA.pmmRatio).toBeCloseTo(prPcA + (8 / 9) * mrMcA, 6);

    // กรณี H1-1b: Pr/Pc = 100 / 957.096 = 0.1045 < 0.2
    const capB = computeMemberCapacity(m, +100, br, 20);
    const prPcB = 100 / capB.phiPnTension;
    const mrMcB = 20 / capB.phiMn_in;
    expect(prPcB).toBeLessThan(0.2);
    expect(capB.pmmRatio).toBeCloseTo(0.5 * prPcB + mrMcB, 6);
  });

  it('ตรวจจับชิ้นส่วน Zero-Force (|P| < 0.05 && M < 0.05) และกำหนด PMM = 0', () => {
    const br = { topBracePanels: 2, botBracePanels: 2, chordFlexFactor: 1.0, chordBetaDeg: 0, webBetaDeg: 0 };
    const cap = computeMemberCapacity(makeMember('H-250x250x9x14', 2.0, 'VERT'), 0.01, br, 0.0);
    expect(cap.isZeroForce).toBe(true);
    expect(cap.pmmRatio).toBe(0);
  });
});

describe('Bracing Input Guards & Envelope Verification', () => {
  it('จัดการอินพุต Bracing ผิดปกติ (ว่าง, 0, ติดลบ, ทศนิยม) ได้อย่างปลอดภัย', () => {
    const mTop = makeMember('H-400x400x13x21', 3.0, 'TOP');
    const mBot = makeMember('H-400x400x13x21', 3.0, 'BOT');

    // ปล่อยว่าง / 0 / ติดลบ -> สำรองเป็น 2 ช่อง (Ly = 6.0m) ทั้ง TOP และ BOT
    for (const badVal of ['', null, undefined, 0, -2, NaN]) {
      const cTop = computeMemberCapacity(mTop, -100, { topBracePanels: badVal, botBracePanels: 2, chordBetaDeg: 0, webBetaDeg: 0 }, 0);
      const cBot = computeMemberCapacity(mBot, -100, { topBracePanels: 2, botBracePanels: badVal, chordBetaDeg: 0, webBetaDeg: 0 }, 0);
      expect(cTop.Ly_m).toBeCloseTo(6.0, 5);
      expect(cBot.Ly_m).toBeCloseTo(6.0, 5);
    }

    // TOP อนุญาตทศนิยม (เช่น 0.44 สำหรับแปหลังคา) แต่ไม่ต่ำกว่า 0.1
    const cPurlin = computeMemberCapacity(mTop, -100, { topBracePanels: 0.44, botBracePanels: 2, chordBetaDeg: 0, webBetaDeg: 0 }, 0);
    expect(cPurlin.Ly_m).toBeCloseTo(3.0 * 0.44, 5);

    const cTiny = computeMemberCapacity(mTop, -100, { topBracePanels: 0.01, botBracePanels: 2, chordBetaDeg: 0, webBetaDeg: 0 }, 0);
    expect(cTiny.Ly_m).toBeCloseTo(3.0 * 0.1, 5);

    // BOT บังคับปัดเป็นจำนวนเต็มเสมอ (1.6 -> 2 ช่อง = 6.0m)
    const cBotDec = computeMemberCapacity(mBot, -100, { topBracePanels: 2, botBracePanels: 1.6, chordBetaDeg: 0, webBetaDeg: 0 }, 0);
    expect(cBotDec.Ly_m).toBeCloseTo(6.0, 5);
  });

  it('Envelope (ENV) ต้องให้ค่า PMM มากกว่าหรือเท่ากับทุกกรณี Ultimate (LC1–LC8) ในทุกชิ้นส่วน', () => {
    const baseState = {
      topology: 'pratt',
      loadCase: 'ENV',
      geometry: { ...DEFAULT_GEOMETRY },
      sections: { ...DEFAULT_SECTIONS },
      bracing: { ...DEFAULT_BRACING },
      loads: { ...DEFAULT_LOADS },
      customLayout: null
    };
    const envRes = runFullAnalysis(baseState);
    const ultCodes = ['LC1', 'LC6', 'LC7', 'LC8', 'LC2', 'LC3', 'LC4', 'LC5'];

    for (const lc of ultCodes) {
      const lcRes = runFullAnalysis({ ...baseState, loadCase: lc });
      for (let i = 0; i < envRes.members.length; i++) {
        expect(envRes.members[i].pmmRatio + 1e-9).toBeGreaterThanOrEqual(lcRes.members[i].pmmRatio);
      }
    }
  });

  it('เลือกกรณีแอ่นตัว Serviceability วิกฤตสูงสุด (SRV_W_UP) ได้ถูกต้องเมื่อแรงลมดูดปลายยื่นมีผลมากกว่า GL และ W↓', () => {
    const resWindUp = runFullAnalysis({
      topology: 'pratt',
      loadCase: 'SRV',
      geometry: { ...DEFAULT_GEOMETRY },
      sections: { ...DEFAULT_SECTIONS },
      bracing: { ...DEFAULT_BRACING },
      loads: { ...DEFAULT_LOADS, wlUpInKsm: 0.0, wlUpOutKsm: 600.0 },
      customLayout: null
    });

    expect(Math.abs(resWindUp.stats.tipDeflSrvWUpMm)).toBeGreaterThan(Math.abs(resWindUp.stats.tipDeflSrvWDownMm));
    expect(resWindUp.stats.tipDeflSrvWorstCode).toBe('SRV_W_UP');
    expect(resWindUp.stats.tipDeflSrvWorstLabel).toBe('W_UP');
    expect(resWindUp.stats.tipDeflSrvWorstMm).toBeCloseTo(resWindUp.stats.tipDeflSrvWUpMm, 6);
  });
});