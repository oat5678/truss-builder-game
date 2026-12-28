/*************************************************************************
 * game/levels/levels.js
 * ข้อมูลภารกิจ 4 ด่านหลักของ Long-Span Cantilever Truss Challenge
 * - ใช้รูปทรง 67.00 ม. (24+22+21 ม., ปลายตัด 0.50 ม. flip_up) และ Sub-Truss ค้ำทุก 2 ช่อง
 * - ทุกด่านผ่านการคาลิเบรตด้วย Core FEA 3-DOF + AISC 360-16 LRFD จริง
 *************************************************************************/

import { createCustomLayoutFromDirs } from '../../src/geometry.js';
import { cloneCustomLayout } from '../engine/gameFeaBridge.js';

// ทิศทางเส้นทแยงมาตรฐานแบบ Optimal Pratt สำหรับโครง 24 ช่อง (tipDetail: 'flip_up')
export const PRATT_DIRS = [
  '\\', '\\', '\\', '\\', '/', '/', '/', '/',
  '\\', '\\', '/', '/', '/', '/', '/', '/',
  '\\', '\\', '\\', '\\', '\\', '\\', '\\', '/'
];

// ทิศทางที่กลับเส้นทแยงช่วงยื่นเป็น / (ใช้ในด่าน 3 เพื่อให้เห็นผลต่อแรงลมยกตัว)
const INVERTED_CANT_DIRS = [
  '\\', '\\', '\\', '\\', '/', '/', '/', '/',
  '\\', '\\', '/', '/', '/', '/', '/', '/',
  '/', '/', '/', '/', '/', '/', '/', '/'
];

function makePrattLayout() {
  return createCustomLayoutFromDirs(PRATT_DIRS, 24, false);
}

function makeSmartReinforcedGrades() {
  const grades = {};
  for (let p = 12; p <= 20; p++) {
    grades[`BC-${p}`] = 'reinforced';
    grades[`TC-${p}`] = 'reinforced';
  }
  grades['V-16'] = 'reinforced';
  for (let p = 15; p <= 18; p++) {
    grades[`D-${p}`] = 'reinforced';
  }
  return grades;
}

function makeStarterTemplate() {
  return {
    customLayout: makePrattLayout(),
    memberGrades: {}
  };
}

function makeLevel1Initial() {
  const full = makePrattLayout();
  return {
    customLayout: {
      totalPanels: 24,
      diagonals: full.diagonals.filter((d) => d.s1 < 16),
      removedVerticals: []
    },
    memberGrades: makeSmartReinforcedGrades()
  };
}

function makeLevel2Initial() {
  return {
    customLayout: makePrattLayout(),
    memberGrades: {}
  };
}

function makeLevel3Initial() {
  return {
    customLayout: createCustomLayoutFromDirs(INVERTED_CANT_DIRS, 24, false),
    memberGrades: {}
  };
}

function makeLevel4Initial() {
  const full = makePrattLayout();
  return {
    customLayout: {
      totalPanels: 24,
      diagonals: full.diagonals.filter((d) => ![15, 16, 17].includes(d.s1)),
      removedVerticals: []
    },
    memberGrades: {}
  };
}

function makeVerifiedSolution() {
  return {
    customLayout: makePrattLayout(),
    memberGrades: makeSmartReinforcedGrades()
  };
}

export const LEVELS = [
  {
    id: 1,
    code: 'L1',
    title: 'The Cantilever',
    subtitle: 'เติมเส้นทแยงช่วงยื่น 21.00 ม. ให้ครบ Load Path เพื่อหยุดการแอ่นตัว',
    badge: 'LC1 GRAVITY',
    themeEffect: 'gravity',
    missionDesc: 'ช่วงยื่น 21 ม. ไม่มีเส้นทแยง ทำให้โครงรับแรงดัดแบบ Vierendeel Frame และแอ่นตัวเกิน 2.7 ม. — เติมเส้นทแยงให้ครบและคุมงบ',
    strengthCases: ['LC1'],
    deflectionCase: 'SRV',
    animationPhases: [
      { caseCode: 'LC1', label: 'LC1: 1.4 DL + 1.7 LL' }
    ],
    loadOverrides: {
      gutterLl: 0,
      gutterDl: 0
    },
    budgetLimit: 4350,
    deflectionLimitMm: 116.7,
    maxPmmLimit: 1.0,
    criteriaLabels: [
      { label: 'Load Case', value: 'LC1 (1.4 DL + 1.7 LL)' },
      { label: 'Deflection limit (SRV)', value: '116.7 mm (L/180)' },
      { label: 'Peak capacity (PMM)', value: '≤ 100%' },
      { label: 'Supports / Sub-Truss', value: 'R-R-P • ค้ำทุก 2 ช่อง' }
    ],
    engineerHint:
      'เลือกเครื่องมือ [1] Standard หรือ [2] Reinforced แล้วคลิกจุดต่อ 2 จุดที่อยู่คนละขื่อ (บน↔ล่าง) เติมเส้นทแยงช่อง P17–P24 (ปลายช่องสุดท้าย P24 ควรเป็น / เพื่อรับเสาตัด 0.50 ม.) เพราะ Sub-Truss ค้ำทุก 2 ช่อง ทำให้ Ly = 2×Lpanel ระวังขื่อล่างโคนยื่นรับแรงอัดสูง',
    initialDesign: makeLevel1Initial(),
    starterTemplate: makeStarterTemplate(),
    verifiedSolution: makeVerifiedSolution()
  },
  {
    id: 2,
    code: 'L2',
    title: 'Monsoon Gutters',
    subtitle: 'รับน้ำหนักน้ำฝนเต็มรางน้ำ 4 แถว (0.60×0.40 ม.) ภายใต้งบจำกัด',
    badge: 'MONSOON 4-GUTTER',
    themeEffect: 'monsoon',
    missionDesc: 'พายุมรสุมเติมน้ำเต็มรางน้ำฝน 4 แถวบนช่วงยื่น (2.88 ตัน/ราง) — อัปเกรดเฉพาะจุดวิกฤตจาก H-300 เป็น H-400 โดยไม่เกินงบ',
    strengthCases: ['LC1'],
    deflectionCase: 'SRV',
    animationPhases: [
      { caseCode: 'LC1', label: 'LC1 + 4 รางน้ำฝนเต็มพิกัด' }
    ],
    loadOverrides: {
      gutterLoadMode: 'point',
      gutterCount: 4,
      gutterDl: 0.60,
      gutterLl: 2.88
    },
    budgetLimit: 4500,
    deflectionLimitMm: 116.7,
    maxPmmLimit: 1.0,
    criteriaLabels: [
      { label: 'Load Case', value: 'LC1 + Point 4 ราง' },
      { label: 'Gutter water load', value: '2.88 t / ราง (×4)' },
      { label: 'Deflection limit (SRV)', value: '116.7 mm (L/180)' },
      { label: 'Supports / Sub-Truss', value: 'R-R-P • ค้ำทุก 2 ช่อง' }
    ],
    engineerHint:
      'ไม่จำเป็นต้องเปลี่ยนเหล็กเป็น H-400 ทั้งโครง (งบจะพุ่งเกิน 7,600 cr!) ให้สังเกตชิ้นส่วนที่ขึ้นสีเหลือง/แดงแถวโคนยื่นเหนือเสาหลัก R3 (BC-12..20, TC-12..20, V-16 และเส้นทแยงใกล้ R3) แล้วใช้ [2] Reinforced คลิกอัปเกรดเฉพาะจุดวิกฤต',
    initialDesign: makeLevel2Initial(),
    starterTemplate: makeStarterTemplate(),
    verifiedSolution: makeVerifiedSolution()
  },
  {
    id: 3,
    code: 'L3',
    title: 'Typhoon Uplift',
    subtitle: 'รับมือแรงลมดูดยกตัวไต้ฝุ่น (LC3) ที่สลับแรงดึง-อัดทั้งขื่อบนและล่าง',
    badge: 'TYPHOON UPLIFT',
    themeEffect: 'typhoon',
    missionDesc: 'แรงลมยกตัวระดับไต้ฝุ่นทำให้เกิด Stress Reversal: ขื่อบนจากดึงกลายเป็นอัด (เสี่ยงโก่งเดาะออกข้างที่ Ly = 2 ช่อง) และปลายยื่นดีดขึ้นเกิน L/180',
    strengthCases: ['LC3'],
    deflectionCase: 'SRV_W_UP',
    animationPhases: [
      { caseCode: 'LC3', label: 'LC3: 0.9 DL + 1.6 WL_uplift' }
    ],
    loadOverrides: {
      wlUpInKsm: 240,
      wlUpOutKsm: 420
    },
    budgetLimit: 4400,
    deflectionLimitMm: 116.7,
    maxPmmLimit: 1.0,
    criteriaLabels: [
      { label: 'Load Case', value: 'LC3 (0.9DL + 1.6WL↑)' },
      { label: 'Uplift limit (SRV_W_UP)', value: '≤ 116.7 mm (ขึ้น)' },
      { label: 'Peak capacity (PMM)', value: '≤ 100%' },
      { label: 'Key hazard', value: 'ขื่อบนรับแรงอัดโก่งเดาะ' }
    ],
    engineerHint:
      'แรงลมยกตัวดึงขื่อล่างและอัดขื่อบน! ใช้ [3] Flip Diagonal พลิกเส้นทแยงช่วงยื่น P17–P23 กลับเป็น \\ เพื่อลดแรงอัดวิกฤตในเส้นทแยงและปลายยื่น จากนั้นใช้ [2] เสริมกำลังขื่อบน-ล่างโซนโคนยื่นเหนือ R3 และเสาตั้ง V-16 ให้ผ่านทั้งกำลังและระยะยกตัว',
    initialDesign: makeLevel3Initial(),
    starterTemplate: makeStarterTemplate(),
    verifiedSolution: makeVerifiedSolution()
  },
  {
    id: 4,
    code: 'L4.1',
    title: 'Seismic Downburst',
    subtitle: 'แผ่นดินไหวโซน 3 (LC4): แรงเฉือนแนวราบ Eh + แรงกดแนวดิ่ง +Ev ถ่ายลงเสา Pinned R3',
    badge: 'SEISMIC LC4 (+Ev ↓)',
    themeEffect: 'seismic_down',
    missionDesc: 'เสา R1 และ R2 เป็น Roller รับแรงแนวราบไม่ได้ — แรงแผ่นดินไหว Eh (0.55×DL) จึงพุ่งเข้าสู่เสา R3 พร้อมแรงกดแนวดิ่ง +Ev กดทับซ้ำเติมช่วงยื่น',
    strengthCases: ['LC4'],
    deflectionCase: 'SRV',
    animationPhases: [
      { caseCode: 'LC4', label: 'LC4: 0.75(1.4DL+1.7LL) + Eh + Ev (กดลง)' }
    ],
    loadOverrides: {
      eqEhRatio: 0.55,
      eqEvRatio: 0.25
    },
    budgetLimit: 4450,
    deflectionLimitMm: 116.7,
    maxPmmLimit: 1.0,
    criteriaLabels: [
      { label: 'Load Case', value: 'LC4 (+Ev กดลง + Eh)' },
      { label: 'Lateral factor (Eh)', value: '0.55 × DL → เสา R3' },
      { label: 'Deflection limit (SRV)', value: '116.7 mm (L/180)' },
      { label: 'R3 Constraint', value: 'Pinned Support ต้นเดียว' }
    ],
    engineerHint:
      'เส้นทแยง 3 ช่องประชิดเสาหลัก R3 (P16–P18) หายไป ทำให้แรงเฉือนแนวราบ Eh และแรงกด +Ev ถ่ายลงเสา Pinned R3 ไม่ได้! เติมเส้นทแยงกลับเข้าช่อง P16–P18 แล้วเสริม H-400 รอบโคนยื่น (BC/TC 12–20, V-16 และ D-15..18) ภายใต้งบ',
    initialDesign: makeLevel4Initial(),
    starterTemplate: makeStarterTemplate(),
    verifiedSolution: makeVerifiedSolution()
  },
  {
    id: 5,
    code: 'L4.2',
    title: 'Seismic Uplift Shock',
    subtitle: 'แผ่นดินไหวใกล้รอยเลื่อน (LC5): แรงเฉือนแนวราบ Eh + แรงกระแทกดีดขึ้น -Ev',
    badge: 'SEISMIC LC5 (-Ev ↑)',
    themeEffect: 'seismic_up',
    missionDesc: 'แรงแผ่นดินไหวใกล้รอยเลื่อนกระแทกทั้งแนวราบ (Eh = 0.70×DL) และดีดขึ้นแนวดิ่ง (-Ev) จนแรงในขื่อบน-ล่างกลับขั้วและปลายยื่นกระดกขึ้น',
    strengthCases: ['LC5'],
    deflectionCase: 'LC5',
    animationPhases: [
      { caseCode: 'LC5', label: 'LC5: 0.9 DL + Eh - Ev (ดีดขึ้น)' }
    ],
    loadOverrides: {
      eqEhRatio: 0.70,
      eqEvRatio: 2.00
    },
    budgetLimit: 4450,
    deflectionLimitMm: 116.7,
    maxPmmLimit: 1.0,
    criteriaLabels: [
      { label: 'Load Case', value: 'LC5 (-Ev ดีดขึ้น + Eh)' },
      { label: 'Lateral / Vertical', value: 'Eh 0.70 · -Ev 2.00 × DL' },
      { label: 'Uplift limit (LC5)', value: '≤ 116.7 mm (ขึ้น)' },
      { label: 'R3 Constraint', value: 'Pinned Support ต้นเดียว' }
    ],
    engineerHint:
      'แรงกระแทกดีดขึ้น -Ev ร่วมกับแรงเฉือน Eh ทำให้ขื่อบนช่วงยื่นรับแรงอัดกลับขั้ว ขณะที่เส้นทแยงรอบเสาหลัก R3 (P16–P18) ยังขาดอยู่ — เติมเส้นทแยงกลับและเสริม H-400 โซนโคนยื่นเพื่อส่งแรงเฉือน R3y ลงเสา Pinned R3 อย่างปลอดภัย',
    initialDesign: makeLevel4Initial(),
    starterTemplate: makeStarterTemplate(),
    verifiedSolution: makeVerifiedSolution()
  }
];

export function getLevelById(levelId) {
  return LEVELS.find((lv) => lv.id === Number(levelId)) || LEVELS[0];
}

export function cloneDesign(design) {
  return {
    customLayout: cloneCustomLayout(design.customLayout),
    memberGrades: { ...(design.memberGrades || {}) }
  };
}
