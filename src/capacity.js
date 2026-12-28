/*************************************************************************
 * src/capacity.js
 * ตรวจสอบกำลังรับแรงชิ้นส่วนตามมาตรฐาน AISC 360-16 / มยผ. (LRFD)
 * - รองรับระยะค้ำยัน Top Chord ทั้งแบบจำนวนเต็ม (ค่าเริ่มต้น 2 ช่องตามแนว Sub-Truss) และทศนิยม (แปหลังคา)
 * - ปัดค่า botBracePanels เป็นจำนวนเต็มเสมอ (ป้องกันบั๊กจากไฟล์ .json)
 * - ตรวจสอบกำลังรับโมเมนต์ดัด Φb*Mn รวมผลของ Lateral-Torsional Buckling (AISC F2)
 * - คำนวณอัตราส่วน PMM ตามสมการ AISC 360-16 H1-1a / H1-1b
 *   จากผลรวมโมเมนต์โครงข้อแข็ง (frameM) และโมเมนต์ดัดท้องคานจากแป/รางน้ำ (panelM)
 * - ส่งต่อ state.loads เข้า buildGeometry เพื่อให้ตำแหน่งรางน้ำ 4 จุดตรงกับค่าที่ตั้งไว้เสมอ
 *************************************************************************/

import { E_MODULUS, FY_SM520 } from './config.js';
import { buildGeometry } from './geometry.js';
import { buildBaseNodalLoads, combineLoadVector } from './loads.js';
import { solveDirectStiffness } from './fea.js';

function computeFlexuralCapacityTonM(sec, L_unbraced_cm, isRotated90) {
  if (isRotated90) {
    const Zy = sec.Zy || (sec.Zx * 0.46);
    const Sy = sec.Iy / ((sec.B || 300) / 20.0);
    const Mn_kgcm = Math.min(FY_SM520 * Zy, 1.6 * FY_SM520 * Sy);
    return (0.90 * Mn_kgcm) / 100000.0;
  }

  const H_cm = (sec.H || 300) / 10.0;
  const B_cm = (sec.B || 300) / 10.0;
  const tw_cm = (sec.tw || 10) / 10.0;
  const tf_cm = (sec.tf || 15) / 10.0;
  const Ix = sec.Ix || 20000;
  const Iy = sec.Iy || 6750;
  const Zx = sec.Zx || (Ix / (H_cm / 2.0));
  const ry = sec.ry || Math.sqrt(Iy / sec.A);
  const Sx = Ix / (H_cm / 2.0);

  const Mp = FY_SM520 * Zx; // kg-cm
  const Lp = 1.76 * ry * Math.sqrt(E_MODULUS / FY_SM520); // cm

  let Mn = Mp;
  if (L_unbraced_cm > Lp) {
    const ho = H_cm - tf_cm;
    const J = (2.0 * B_cm * Math.pow(tf_cm, 3) + (H_cm - 2.0 * tf_cm) * Math.pow(tw_cm, 3)) / 3.0;
    const Cw = (Iy * ho * ho) / 4.0;
    const rts = Math.sqrt(Math.sqrt(Iy * Cw) / Sx);
    const term = J / (Sx * ho);
    const ratio07 = (0.7 * FY_SM520) / E_MODULUS;
    const Lr = 1.95 * rts * (1.0 / ratio07) * Math.sqrt(term + Math.sqrt(term * term + 6.76 * ratio07 * ratio07));

    if (L_unbraced_cm <= Lr) {
      Mn = Mp - (Mp - 0.7 * FY_SM520 * Sx) * ((L_unbraced_cm - Lp) / (Lr - Lp));
    } else {
      const slend = L_unbraced_cm / rts;
      const Fcr_ltb = ((Math.PI * Math.PI * E_MODULUS) / (slend * slend)) *
        Math.sqrt(1.0 + 0.078 * term * slend * slend);
      Mn = Fcr_ltb * Sx;
    }
    Mn = Math.min(Mp, Mn);
  }

  return (0.90 * Mn) / 100000.0;
}

export function computeMemberCapacity(member, axialForceTon, bracingConfig, extraMomentTonM = 0) {
  const sec = member.sec;
  const A = sec.A; // cm^2
  const L_in_cm = member.L * 100.0;

  let braceMult = 1.0;
  if (member.group === 'TOP') {
    const rawTop = Number(bracingConfig.topBracePanels);
    braceMult = (Number.isFinite(rawTop) && rawTop > 0) ? Math.max(0.1, rawTop) : 2.0;
  } else if (member.group === 'BOT') {
    const rawBot = Number(bracingConfig.botBracePanels);
    braceMult = (Number.isFinite(rawBot) && rawBot > 0) ? Math.max(1, Math.round(rawBot)) : 2;
  }

  const Ly_m = member.L * braceMult;
  const L_out_cm = Ly_m * 100.0;

  const K_eff = (member.group === 'DIAG' || member.group === 'VERT') ? 0.85 : 1.00;

  const isChord = (member.group === 'TOP' || member.group === 'BOT');
  const betaDeg = isChord
    ? (Number(bracingConfig.chordBetaDeg) || 0)
    : (Number(bracingConfig.webBetaDeg) || 0);
  const isRotated90 = Math.abs(betaDeg - 90) < 1e-3;

  const r_in = isRotated90 ? sec.ry : sec.rx;
  const r_out = isRotated90 ? sec.rx : sec.ry;
  const Z_in = isRotated90 ? (sec.Zy || sec.Zx * 0.46) : (sec.Zx || sec.Ix / 15.0);

  const kl_r_in = (K_eff * L_in_cm) / r_in;
  const kl_r_out = (K_eff * L_out_cm) / r_out;
  const kl_r = Math.max(kl_r_in, kl_r_out);
  const governingAxis = (kl_r_out >= kl_r_in)
    ? (isRotated90 ? 'Out-of-plane (Major rx)' : 'Out-of-plane (Minor ry)')
    : (isRotated90 ? 'In-plane (Minor ry)' : 'In-plane (Major rx)');

  const phiPnTension = (0.90 * FY_SM520 * A) / 1000.0;

  const Fe = (Math.PI * Math.PI * E_MODULUS) / (kl_r * kl_r);
  const ratio = FY_SM520 / Fe;
  let Fcr;
  if (kl_r <= 4.71 * Math.sqrt(E_MODULUS / FY_SM520)) {
    Fcr = Math.pow(0.658, ratio) * FY_SM520;
  } else {
    Fcr = 0.877 * Fe;
  }
  const phiPnComp = (0.90 * Fcr * A) / 1000.0;

  const phiMn_in = computeFlexuralCapacityTonM(sec, L_out_cm, isRotated90);

  const absP = Math.abs(axialForceTon);
  const isZeroForce = (absP < 0.05 && extraMomentTonM < 0.05);
  const phiPn = (axialForceTon >= -1e-6) ? phiPnTension : phiPnComp;

  const baseFlex = Number(bracingConfig.chordFlexFactor) || 1.00;
  const effectiveFlex = isChord
    ? (isRotated90 ? (1.0 + (baseFlex - 1.0) * (sec.Zx / Z_in) * 0.45) : baseFlex)
    : 1.00;

  const prPc = phiPn > 0 ? (absP / phiPn) : 0.0;
  const mrMc = (extraMomentTonM > 0 && phiMn_in > 0) ? (extraMomentTonM / phiMn_in) : 0.0;

  let pmmByAiscH1 = 0.0;
  if (prPc >= 0.2) {
    pmmByAiscH1 = (prPc * effectiveFlex) + (8.0 / 9.0) * mrMc;
  } else {
    pmmByAiscH1 = (0.5 * prPc * effectiveFlex) + mrMc;
  }

  const pmmRatio = isZeroForce ? 0.0 : pmmByAiscH1;

  return {
    betaDeg,
    phiPn,
    phiPnTension,
    phiPnComp,
    phiMn_in,
    Lx_m: member.L,
    Ly_m,
    kl_r_in,
    kl_r_out,
    kl_r,
    governingAxis,
    isZeroForce,
    pmmRatio
  };
}

export function runFullAnalysis(state, topologyOverride = null) {
  const topo = topologyOverride || state.topology;
  const customLayout = (topo === 'custom') ? state.customLayout : null;

  // Pass 1: สร้างเรขาคณิตเริ่มต้น (ส่ง state.loads เพื่อให้ตำแหน่งรางน้ำ 4 จุดตรงตามตั้งค่า)
  let geom = buildGeometry(state.geometry, topo, state.sections, state.bracing, null, customLayout, state.loads);

  if (topo === 'pratt') {
    const preLoads = buildBaseNodalLoads(geom, state.loads);
    const preVec = combineLoadVector(geom, preLoads.cases, 'LC1');
    const preRes = solveDirectStiffness(geom, preVec.Fy, preVec.Fz, preVec.panelMomentTop, preVec.panelMomentBot);

    const optimizedDirs = [...geom.diagDirs];
    let hasFlipped = false;

    for (let idx = 0; idx < geom.members.length; idx++) {
      const m = geom.members[idx];
      if (m.group !== 'DIAG') continue;
      const p = m.panelIdx;
      if (p === geom.lastPanelIdx && geom.tipDetail === 'flip_up') continue;

      const f = preRes.memberForces[idx];
      if (f < -0.05) {
        optimizedDirs[p] = (m.dir === '\\') ? '/' : '\\';
        hasFlipped = true;
      }
    }

    if (hasFlipped) {
      geom = buildGeometry(state.geometry, topo, state.sections, state.bracing, optimizedDirs, null, state.loads);
    }
  }

  const { cases: baseCases, line: lineLoads } = buildBaseNodalLoads(geom, state.loads);

  const comboCodes = [
    'LC1', 'LC6', 'LC7', 'LC8', 'LC2', 'LC3', 'LC4', 'LC5',
    'SRV', 'SRV_W_DOWN', 'SRV_W_UP', 'SRV_DL', 'DL', 'LL', 'WL_UP', 'EQ'
  ];
  const resultsByCase = {};

  for (const code of comboCodes) {
    const { Fy, Fz, panelMomentTop, panelMomentBot } = combineLoadVector(geom, baseCases, code);
    resultsByCase[code] = solveDirectStiffness(geom, Fy, Fz, panelMomentTop, panelMomentBot);
  }

  const ultCodes = ['LC1', 'LC6', 'LC7', 'LC8', 'LC2', 'LC3', 'LC4', 'LC5'];
  const envForces = new Float64Array(geom.members.length);
  const envMemberMoments = new Float64Array(geom.members.length);
  const envMomentsTop = new Float64Array(geom.totalPanels);
  const envMomentsBot = new Float64Array(geom.totalPanels);
  const envGoverningCase = new Array(geom.members.length);

  const getMemberExtraMoment = (res, m, mIdx) => {
    const frameM = (res.memberMoments && res.memberMoments[mIdx]) ? res.memberMoments[mIdx] : 0.0;
    let panelM = 0.0;
    if (m.group === 'TOP' && m.panelIdx !== undefined && res.panelMomentTop) {
      panelM = res.panelMomentTop[m.panelIdx] || 0.0;
    } else if (m.group === 'BOT' && m.panelIdx !== undefined && res.panelMomentBot) {
      panelM = res.panelMomentBot[m.panelIdx] || 0.0;
    }
    return frameM + panelM;
  };

  for (let mIdx = 0; mIdx < geom.members.length; mIdx++) {
    const m = geom.members[mIdx];
    let maxPmm = -1;
    let govForce = 0;
    let govMoment = 0;
    let govCode = 'LC1';
    for (const c of ultCodes) {
      const resC = resultsByCase[c];
      const f = resC.memberForces[mIdx];
      const extraM = getMemberExtraMoment(resC, m, mIdx);
      const cap = computeMemberCapacity(m, f, state.bracing, extraM);
      if (cap.pmmRatio > maxPmm) {
        maxPmm = cap.pmmRatio;
        govForce = f;
        govMoment = extraM;
        govCode = c;
      }
    }
    envForces[mIdx] = govForce;
    envMemberMoments[mIdx] = govMoment;
    envGoverningCase[mIdx] = govCode;
  }

  for (let p = 0; p < geom.totalPanels; p++) {
    envMomentsTop[p] = Math.max(...ultCodes.map(c => resultsByCase[c].panelMomentTop[p]));
    envMomentsBot[p] = Math.max(...ultCodes.map(c => resultsByCase[c].panelMomentBot ? resultsByCase[c].panelMomentBot[p] : 0));
  }

  const envSfd = [];
  const envBmd = new Float64Array(geom.totalPanels + 1);
  for (let i = 0; i <= geom.totalPanels; i++) {
    let maxV = 0, maxM = 0;
    for (const c of ultCodes) {
      const v = resultsByCase[c].sfd[i].vRight;
      const m = resultsByCase[c].bmd[i];
      if (Math.abs(v) > Math.abs(maxV)) maxV = v;
      if (Math.abs(m) > Math.abs(maxM)) maxM = m;
    }
    envSfd.push({ y: geom.panelY[i], vLeft: maxV, vRight: maxV });
    envBmd[i] = maxM;
  }

  resultsByCase['ENV'] = {
    U: resultsByCase['LC1'].U,
    reactions: {
      R1z: Math.max(...ultCodes.map(c => resultsByCase[c].reactions.R1z)),
      R2z: Math.max(...ultCodes.map(c => resultsByCase[c].reactions.R2z)),
      R2zMin: Math.min(...ultCodes.map(c => resultsByCase[c].reactions.R2z)),
      R3z: Math.max(...ultCodes.map(c => resultsByCase[c].reactions.R3z)),
      R3y: Math.max(...ultCodes.map(c => Math.abs(resultsByCase[c].reactions.R3y)))
    },
    memberForces: envForces,
    memberMoments: envMemberMoments,
    panelMomentTop: envMomentsTop,
    panelMomentBot: envMomentsBot,
    governingCase: envGoverningCase,
    sfd: envSfd,
    bmd: envBmd,
    Fy: resultsByCase['LC1'].Fy,
    Fz: resultsByCase['LC1'].Fz
  };

  const activeRes = resultsByCase[state.loadCase] || resultsByCase['LC1'];
  let maxTension = 0, maxTensionCode = '-';
  let maxComp = 0, maxCompCode = '-';
  let maxPmm = 0, maxPmmCode = '-';
  let totalWeightTon = 0;

  const enrichedMembers = geom.members.map((m, idx) => {
    const force = activeRes.memberForces[idx];
    const extraM = (state.loadCase === 'ENV' && activeRes.memberMoments)
      ? activeRes.memberMoments[idx]
      : getMemberExtraMoment(activeRes, m, idx);
    const cap = computeMemberCapacity(m, force, state.bracing, extraM);

    if (force > maxTension) { maxTension = force; maxTensionCode = m.code; }
    if (force < maxComp) { maxComp = force; maxCompCode = m.code; }
    if (cap.pmmRatio > maxPmm) { maxPmm = cap.pmmRatio; maxPmmCode = m.code; }
    totalWeightTon += m.weightTon;

    return {
      ...m,
      force,
      extraM,
      ...cap
    };
  });

  const tipNode = geom.tipIdx;
  const tipDeflSrvMm = resultsByCase['SRV'].U[2 * tipNode + 1] * 1000.0;
  const tipDeflSrvWDownMm = resultsByCase['SRV_W_DOWN'].U[2 * tipNode + 1] * 1000.0;
  const tipDeflSrvWUpMm = resultsByCase['SRV_W_UP'].U[2 * tipNode + 1] * 1000.0;
  const tipDeflDlMm = resultsByCase['SRV_DL'].U[2 * tipNode + 1] * 1000.0;
  const tipDeflActiveMm = activeRes.U[2 * tipNode + 1] * 1000.0;
  const allowDeflMm = (geom.s3 * 1000.0) / 180.0;

  const srvCandidates = [
    { code: 'SRV',        label: 'GL',     val: tipDeflSrvMm },
    { code: 'SRV_W_DOWN', label: 'W_DOWN', val: tipDeflSrvWDownMm },
    { code: 'SRV_W_UP',   label: 'W_UP',   val: tipDeflSrvWUpMm }
  ];
  let worstSrv = srvCandidates[0];
  for (const sc of srvCandidates) {
    if (Math.abs(sc.val) > Math.abs(worstSrv.val)) {
      worstSrv = sc;
    }
  }
  const tipDeflSrvWorstMm = worstSrv.val;
  const tipDeflSrvWorstCode = worstSrv.code;
  const tipDeflSrvWorstLabel = worstSrv.label;

  const minR2zUlt = Math.min(...ultCodes.map(c => resultsByCase[c].reactions.R2z));

  return {
    topology: topo,
    geom,
    lineLoads,
    members: enrichedMembers,
    resultsByCase,
    activeRes,
    stats: {
      maxTension,
      maxTensionCode,
      maxComp,
      maxCompCode,
      maxPmm,
      maxPmmCode,
      totalWeightTon,
      tipDeflSrvMm,
      tipDeflSrvWDownMm,
      tipDeflSrvWUpMm,
      tipDeflSrvWorstMm,
      tipDeflSrvWorstCode,
      tipDeflSrvWorstLabel,
      tipDeflDlMm,
      tipDeflActiveMm,
      allowDeflMm,
      minR2zUlt
    }
  };
}
