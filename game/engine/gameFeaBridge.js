/*************************************************************************
 * game/engine/gameFeaBridge.js
 * ตัวเชื่อมระหว่าง UI เกมกับ Core FEA Engine ต้นฉบับใน src/ (ห้ามแก้ไฟล์ src/)
 * - ล็อกรูปทรง 67.00 ม. (24+22+21 ม., 8+8+8 ช่อง, ปลายตัด 0.50 ม. tipDetail: 'flip_up')
 * - ล็อก Support: R1 Roller (0m), R2 Roller (24m), R3 Pinned (46m)
 * - ล็อก Sub-Truss ค้ำยันนอกระนาบทุก 2 ช่อง (topBracePanels = 2, botBracePanels = 2)
 *************************************************************************/

import {
  DEFAULT_BRACING,
  DEFAULT_GEOMETRY,
  DEFAULT_LOADS,
  DEFAULT_SECTIONS,
  H_SECTIONS
} from '../../src/config.js';
import {
  buildGeometry,
  validateAndAddCustomDiagonal,
  validateAndRestoreCustomVertical
} from '../../src/geometry.js';
import { buildBaseNodalLoads, combineLoadVector } from '../../src/loads.js';
import { solveDirectStiffness } from '../../src/fea.js';
import { computeMemberCapacity } from '../../src/capacity.js';

export const STEEL_GRADES = {
  standard: {
    id: 'standard',
    secName: 'H-300x300x10x15',
    label: 'Standard Steel',
    shortLabel: 'H-300',
    costPerMeter: 10,
    weightKgPerM: 94.0
  },
  reinforced: {
    id: 'reinforced',
    secName: 'H-400x400x18x28',
    label: 'Reinforced Steel',
    shortLabel: 'H-400',
    costPerMeter: 25,
    weightKgPerM: 232.0
  }
};

export const LOCKED_GEOMETRY = Object.freeze({
  ...DEFAULT_GEOMETRY,
  span1: 24.0,
  span2: 22.0,
  span3: 21.0,
  panels1: 8,
  panels2: 8,
  panels3: 8,
  depthTip: 0.50,
  tipDetail: 'flip_up'
});

export const LOCKED_BRACING = Object.freeze({
  ...DEFAULT_BRACING,
  topBracePanels: 2,
  botBracePanels: 2,
  chordFlexFactor: 1.00
});

export const ALLOWABLE_DEFLECTION_MM = (LOCKED_GEOMETRY.span3 * 1000.0) / 180.0;

export function isOverstressed(pmmRatio) {
  return Number(pmmRatio) > 1.0 + 1e-6;
}

/**
 * แปลงอัตราส่วน PMM เป็นเปอร์เซ็นต์ทศนิยม 2 ตำแหน่ง พร้อมป้องกันการปัดข้ามเส้น 100.00%
 */
export function formatPmmPercent(pmmRatio) {
  const ratio = Number(pmmRatio) || 0;
  const pct = ratio * 100;
  const formatted = pct.toFixed(2);
  if (ratio <= 1.0 + 1e-6 && formatted === '100.00' && ratio < 1.0 - 1e-9) {
    return '99.99';
  }
  if (ratio > 1.0 + 1e-6 && formatted === '100.00') {
    return '100.01';
  }
  return formatted;
}

// เสาตั้งที่ล็อกห้ามลบ: R1 (0), R2 (8), R3 (16) และเสาปลายยื่น (24)
export const LOCKED_VERTICAL_STATIONS = new Set([0, 8, 16, 24]);

const MAX_STABLE_DEFL_MM = 50000;

function makeStandardSectionConfig() {
  const stdSec = STEEL_GRADES.standard.secName;
  return Object.fromEntries(
    Object.keys(DEFAULT_SECTIONS).map((key) => [key, stdSec])
  );
}

export function cloneCustomLayout(layout) {
  return {
    totalPanels: layout?.totalPanels ?? 24,
    diagonals: Array.isArray(layout?.diagonals)
      ? layout.diagonals.map((d) => ({ s1: d.s1, c1: d.c1, s2: d.s2, c2: d.c2 }))
      : [],
    removedVerticals: Array.isArray(layout?.removedVerticals)
      ? [...layout.removedVerticals]
      : []
  };
}

function getDiagonalCode(s1, s2) {
  return (s2 - s1 > 1) ? `D-${s1 + 1}_${s2}` : `D-${s1 + 1}`;
}

/**
 * ประเมินผลโครงสร้างจริงด้วย Core FEA 3-DOF + AISC 360-16
 */
export function evaluateGameDesign({
  customLayout,
  memberGrades = {},
  loadOverrides = {},
  strengthCases = ['LC1'],
  deflectionCase = 'SRV',
  budgetLimit = 4500,
  deflectionLimitMm = 116.7,
  maxPmmLimit = 1.0
}) {
  const baseSections = makeStandardSectionConfig();
  const loads = { ...DEFAULT_LOADS, ...loadOverrides };
  const layoutCopy = cloneCustomLayout(customLayout);

  const geom = buildGeometry(
    LOCKED_GEOMETRY,
    'custom',
    baseSections,
    LOCKED_BRACING,
    null,
    layoutCopy,
    loads
  );

  // ปรับหน้าตัดเหล็ก น้ำหนัก และราคาแบบรายชิ้นส่วน
  let totalCost = 0;
  let totalWeightTon = 0;
  for (const m of geom.members) {
    const gradeId = memberGrades[m.code] === 'reinforced' ? 'reinforced' : 'standard';
    const gradeInfo = STEEL_GRADES[gradeId];
    m.grade = gradeId;
    m.secName = gradeInfo.secName;
    m.sec = H_SECTIONS[gradeInfo.secName];
    m.weightTon = (m.sec.w * m.L) / 1000.0;
    m.cost = m.L * gradeInfo.costPerMeter;
    totalCost += m.cost;
    totalWeightTon += m.weightTon;
  }
  const budgetUsed = Math.round(totalCost);

  // คำนวณน้ำหนักบรรทุกรวม Self-Weight จริงตามหน้าตัดที่ผู้เล่นเลือก
  const { cases: baseCases, line: lineLoads } = buildBaseNodalLoads(geom, loads);

  const casesToSolve = [...new Set([...strengthCases, deflectionCase])];
  const resultsByCase = {};
  let allStable = true;

  for (const code of casesToSolve) {
    const { Fy, Fz, panelMomentTop, panelMomentBot } = combineLoadVector(geom, baseCases, code);
    const res = solveDirectStiffness(geom, Fy, Fz, panelMomentTop, panelMomentBot);

    let finiteU = true;
    for (let i = 0; i < res.U.length; i++) {
      if (!Number.isFinite(res.U[i])) {
        finiteU = false;
        break;
      }
    }

    const tipDeflMm = res.U[2 * geom.tipIdx + 1] * 1000.0;
    const tipHorizMm = res.U[2 * geom.tipIdx] * 1000.0;
    const stable = finiteU && Number.isFinite(tipDeflMm) && Math.abs(tipDeflMm) < MAX_STABLE_DEFL_MM;
    if (!stable) allStable = false;

    let maxPmm = 0;
    let maxPmmCode = '-';
    const enrichedMembers = geom.members.map((m, idx) => {
      const force = res.memberForces[idx];
      const frameM = res.memberMoments ? (res.memberMoments[idx] || 0) : 0;
      let panelM = 0;
      if (m.group === 'TOP' && m.panelIdx !== undefined && res.panelMomentTop) {
        panelM = res.panelMomentTop[m.panelIdx] || 0;
      } else if (m.group === 'BOT' && m.panelIdx !== undefined && res.panelMomentBot) {
        panelM = res.panelMomentBot[m.panelIdx] || 0;
      }
      const extraM = frameM + panelM;
      const cap = computeMemberCapacity(m, force, LOCKED_BRACING, extraM);

      if (cap.pmmRatio > maxPmm) {
        maxPmm = cap.pmmRatio;
        maxPmmCode = m.code;
      }

      return {
        ...m,
        force,
        extraM,
        governingCase: code,
        ...cap
      };
    });

    let sumFz = 0;
    let sumFy = 0;
    for (let i = 0; i < Fz.length; i++) {
      sumFz += Fz[i];
      sumFy += Fy[i];
    }
    const totalVertLoadTon = Math.abs(sumFz);
    const totalHorizLoadTon = Math.abs(sumFy);
    const designLoadTon = Math.hypot(totalVertLoadTon, totalHorizLoadTon);
    const designLoadKN = designLoadTon * 9.80665;

    resultsByCase[code] = {
      code,
      U: res.U,
      nodeRotations: res.nodeRotations,
      reactions: res.reactions,
      Fy,
      Fz,
      panelMomentTop,
      panelMomentBot,
      members: enrichedMembers,
      maxPmm,
      maxPmmCode,
      tipDeflMm,
      tipHorizMm,
      totalVertLoadTon,
      totalHorizLoadTon,
      designLoadTon,
      designLoadKN,
      stable
    };
  }

  // รวมค่าวิกฤต Envelope จากทุก strengthCases
  const envMembers = geom.members.map((_, mIdx) => {
    let worst = null;
    for (const c of strengthCases) {
      const candidate = resultsByCase[c].members[mIdx];
      if (!worst || candidate.pmmRatio > worst.pmmRatio) {
        worst = candidate;
      }
    }
    return worst;
  });

  let envMaxPmm = 0;
  let envMaxPmmCode = '-';
  let envGoverningCase = strengthCases[0] || 'LC1';
  for (const em of envMembers) {
    if (em.pmmRatio > envMaxPmm) {
      envMaxPmm = em.pmmRatio;
      envMaxPmmCode = em.code;
      envGoverningCase = em.governingCase;
    }
  }

  const maxDesignLoadTon = Math.max(...strengthCases.map((c) => resultsByCase[c].designLoadTon));
  const maxDesignLoadKN = maxDesignLoadTon * 9.80665;
  const maxAbsR3y = Math.max(...strengthCases.map((c) => Math.abs(resultsByCase[c].reactions.R3y)));
  const minR2z = Math.min(...strengthCases.map((c) => resultsByCase[c].reactions.R2z));
  const minR3z = Math.min(...strengthCases.map((c) => resultsByCase[c].reactions.R3z));
  const maxR3z = Math.max(...strengthCases.map((c) => resultsByCase[c].reactions.R3z));

  const envelope = {
    members: envMembers,
    maxPmm: envMaxPmm,
    maxPmmCode: envMaxPmmCode,
    governingCase: envGoverningCase,
    maxDesignLoadTon,
    maxDesignLoadKN,
    maxAbsR3y,
    minR2z,
    minR3z,
    maxR3z
  };

  const deflRes = resultsByCase[deflectionCase];
  const tipDeflMm = deflRes.tipDeflMm;
  const absTipDeflMm = Math.abs(tipDeflMm);
  const deflection = {
    caseCode: deflectionCase,
    tipDeflMm,
    absTipDeflMm,
    limitMm: deflectionLimitMm,
    passed: Number.isFinite(absTipDeflMm) && absTipDeflMm <= deflectionLimitMm
  };

  const budget = {
    used: budgetUsed,
    limit: budgetLimit,
    remaining: budgetLimit - budgetUsed,
    passed: budgetUsed <= budgetLimit
  };

  const capacityPassed = allStable && envMaxPmm <= maxPmmLimit + 1e-6;
  const deflectionPassed = allStable && deflection.passed;
  const budgetPassed = budget.passed;

  const checks = {
    stable: allStable,
    capacityPassed,
    deflectionPassed,
    budgetPassed,
    allPassed: allStable && capacityPassed && deflectionPassed && budgetPassed
  };

  return {
    geom,
    loads,
    lineLoads,
    resultsByCase,
    envelope,
    deflection,
    budget,
    checks,
    totalWeightTon
  };
}

/**
 * เพิ่มเส้นทแยงเชื่อมจุดต่อ n1Id -> n2Id (pure, ไม่แก้ input)
 */
export function addDiagonalMember(customLayout, memberGrades, n1Id, n2Id, grade = 'standard') {
  const baseSections = makeStandardSectionConfig();
  const nextLayout = cloneCustomLayout(customLayout);
  const nextGrades = { ...memberGrades };
  const geom = buildGeometry(LOCKED_GEOMETRY, 'custom', baseSections, LOCKED_BRACING, null, nextLayout, DEFAULT_LOADS);

  const check = validateAndAddCustomDiagonal(nextLayout, geom, n1Id, n2Id);
  if (!check.ok) {
    return {
      ok: false,
      msg: check.msg,
      customLayout,
      memberGrades
    };
  }

  const nodeA = geom.nodes[n1Id];
  const nodeB = geom.nodes[n2Id];
  const s1 = Math.min(nodeA.stationIdx, nodeB.stationIdx);
  const s2 = Math.max(nodeA.stationIdx, nodeB.stationIdx);
  const memberCode = getDiagonalCode(s1, s2);
  nextGrades[memberCode] = grade === 'reinforced' ? 'reinforced' : 'standard';

  return {
    ok: true,
    msg: check.msg,
    customLayout: nextLayout,
    memberGrades: nextGrades,
    memberCode
  };
}

/**
 * สลับทิศทางเส้นทแยง \ <-> / (pure, คงเกรดเหล็กเดิม)
 */
export function flipDiagonalMember(customLayout, memberGrades, member) {
  if (!member || member.group !== 'DIAG') {
    return {
      ok: false,
      msg: 'เลือกสลับทิศได้เฉพาะเส้นทแยง (Diagonal) เท่านั้น',
      customLayout,
      memberGrades
    };
  }

  const nextLayout = cloneCustomLayout(customLayout);
  const target = nextLayout.diagonals.find((d) => d.s1 === member.s1 && d.s2 === member.s2);
  if (!target) {
    return {
      ok: false,
      msg: `ไม่พบเส้นทแยง ${member.code} ในโครงสร้าง`,
      customLayout,
      memberGrades
    };
  }

  target.c1 = target.c1 === 'TOP' ? 'BOT' : 'TOP';
  target.c2 = target.c2 === 'TOP' ? 'BOT' : 'TOP';
  const nextDir = target.c1 === 'TOP' ? '\\' : '/';

  return {
    ok: true,
    msg: `สลับทิศทาง ${member.code} เป็น ${nextDir} เรียบร้อย`,
    customLayout: nextLayout,
    memberGrades: { ...memberGrades }
  };
}

/**
 * ลบชิ้นส่วน Web (เส้นทแยงหรือเสาตั้งทั่วไป) พร้อมป้องกันโครงหลักและเสา Support/Tip
 */
export function removeWebMember(customLayout, memberGrades, member) {
  if (!member) {
    return { ok: false, msg: 'ไม่พบชิ้นส่วนที่เลือก', customLayout, memberGrades };
  }

  if (member.group === 'TOP' || member.group === 'BOT') {
    return {
      ok: false,
      msg: 'ไม่สามารถลบขื่อบนหรือขื่อล่าง (โครงหลักถูกล็อกไว้)',
      customLayout,
      memberGrades
    };
  }

  const nextLayout = cloneCustomLayout(customLayout);
  const nextGrades = { ...memberGrades };

  if (member.group === 'VERT') {
    if (LOCKED_VERTICAL_STATIONS.has(member.stationIdx)) {
      return {
        ok: false,
        msg: 'ไม่สามารถลบเสาตั้งเหนือจุด Support หรือเสาปลายยื่นได้',
        customLayout,
        memberGrades
      };
    }
    if (!nextLayout.removedVerticals.includes(member.stationIdx)) {
      nextLayout.removedVerticals.push(member.stationIdx);
      nextLayout.removedVerticals.sort((a, b) => a - b);
    }
    delete nextGrades[member.code];
    return {
      ok: true,
      msg: `ลบเสาตั้ง ${member.code} และคืนงบประมาณเรียบร้อย`,
      customLayout: nextLayout,
      memberGrades: nextGrades
    };
  }

  if (member.group === 'DIAG') {
    const idx = nextLayout.diagonals.findIndex((d) => d.s1 === member.s1 && d.s2 === member.s2);
    if (idx === -1) {
      return {
        ok: false,
        msg: `ไม่พบเส้นทแยง ${member.code}`,
        customLayout,
        memberGrades
      };
    }
    nextLayout.diagonals.splice(idx, 1);
    delete nextGrades[member.code];
    return {
      ok: true,
      msg: `ลบเส้นทแยง ${member.code} และคืนงบประมาณเรียบร้อย`,
      customLayout: nextLayout,
      memberGrades: nextGrades
    };
  }

  return { ok: false, msg: 'ไม่สามารถลบชิ้นส่วนนี้ได้', customLayout, memberGrades };
}

/**
 * กู้คืนเสาตั้งภายในที่ถูกลบออก (เมื่อผู้เล่นคลิกจุดต่อบน-ล่างในสถานีเดียวกัน)
 */
export function restoreVerticalMember(customLayout, memberGrades, stationIdx, grade = 'standard') {
  const baseSections = makeStandardSectionConfig();
  const nextLayout = cloneCustomLayout(customLayout);
  const nextGrades = { ...memberGrades };
  const geom = buildGeometry(LOCKED_GEOMETRY, 'custom', baseSections, LOCKED_BRACING, null, nextLayout, DEFAULT_LOADS);

  const check = validateAndRestoreCustomVertical(nextLayout, geom, stationIdx);
  if (!check.ok) {
    return { ok: false, msg: check.msg, customLayout, memberGrades };
  }

  const code = `V-${stationIdx}`;
  nextGrades[code] = grade === 'reinforced' ? 'reinforced' : 'standard';

  return {
    ok: true,
    msg: check.msg,
    customLayout: nextLayout,
    memberGrades: nextGrades,
    memberCode: code
  };
}

/**
 * เปลี่ยนเกรดเหล็กรายชิ้นส่วน ('standard' | 'reinforced')
 */
export function setMemberGrade(memberGrades, memberCode, grade) {
  return {
    ...memberGrades,
    [memberCode]: grade === 'reinforced' ? 'reinforced' : 'standard'
  };
}
