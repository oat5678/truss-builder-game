/*************************************************************************
 * src/loads.js
 * คำนวณน้ำหนักบรรทุกลงจุดต่อ (Nodal Loads) แยกอิสระ 3 ช่วง (ริมซ้าย / กลาง / ยื่น)
 * - คำนวณน้ำหนักโครงเหล็ก Main Truss จริงจาก BOQ + ค่าเผื่อแยก 2 ช่อง (จุดต่อ % + Sub-Truss/อื่นๆ ksm)
 * - รองรับน้ำหนักรางน้ำฝนช่วงยื่น 4 จุด (0.60×0.40 ม.) ได้ 2 รูปแบบ:
 *     1) 'uniform' (ค่าเริ่มต้น): เกลี่ยน้ำหนักรวม 4 รางเป็น Uniform Load ตลอดช่วงยื่น 21.00 ม.
 *        (DL = 4×0.60/21 = 0.114 t/m, LL = 4×2.88/21 = 0.549 t/m) พร้อมโมเมนต์ท้องคาน w*Lp²/10
 *     2) 'point': ลงแรงเป็น Point Load 4 ตำแหน่ง (จากริมยื่น 2.0 + 5.5 + 5.5 + 5.5 ม.)
 * - คงช่องโหลดพิเศษปลายยื่น (รางน้ำตัวที่ 5 / ป้ายไฟ) และ Catwalk รวมใน Bot SDL / Bot LL
 * - รองรับสมการ Serviceability ครบ 3 เคส: SRV, SRV_W_DOWN, SRV_W_UP
 *************************************************************************/

function numOr(val, fallback) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function nonNegOr(val, fallback) {
  return Math.max(0, numOr(val, fallback));
}

export function computeSelfWeightBreakdown(geom, loadParams) {
  const bay = Math.max(0.1, numOr(loadParams.baySpacing, 12.0));
  const totalLength = (geom && Number.isFinite(geom.totalLength) && geom.totalLength > 0)
    ? geom.totalLength
    : 67.0;
  const areaSqm = totalLength * bay;

  let trussWeightTon = 0.0;
  if (geom && Array.isArray(geom.members)) {
    for (const m of geom.members) {
      trussWeightTon += Number(m.weightTon) || 0.0;
    }
  }

  const actualTrussKsm = areaSqm > 0 ? (trussWeightTon * 1000.0) / areaSqm : 0.0;
  const hasGeomWeight = Boolean(geom && Array.isArray(geom.members) && geom.members.length > 0);
  const swAutoMode = (loadParams.swAutoMode !== false) && hasGeomWeight;

  const swConnPct = nonNegOr(loadParams.swConnPct, 10.0);
  const swExtraKsm = nonNegOr(loadParams.swExtraKsm, 15.0);
  const connKsm = actualTrussKsm * (swConnPct / 100.0);
  const autoTotalKsm = actualTrussKsm + connKsm + swExtraKsm;

  const manualKsm = nonNegOr(loadParams.swKsm, 70.0);
  const effectiveSwKsm = swAutoMode ? autoTotalKsm : manualKsm;
  const isUnderActual = hasGeomWeight && (!swAutoMode) && (manualKsm < actualTrussKsm - 0.05);
  const marginOverActualKsm = effectiveSwKsm - actualTrussKsm;

  return {
    bay,
    totalLength,
    areaSqm,
    trussWeightTon,
    actualTrussKsm,
    swAutoMode,
    swConnPct,
    connKsm,
    swExtraKsm,
    autoTotalKsm,
    manualKsm,
    effectiveSwKsm,
    isUnderActual,
    marginOverActualKsm
  };
}

export function computeSpanTributaries(geom, i) {
  const { panelY, totalPanels, ySup2, ySup3, totalLength } = geom;
  const yLeft = (i > 0) ? 0.5 * (panelY[i] + panelY[i - 1]) : panelY[0];
  const yRight = (i < totalPanels) ? 0.5 * (panelY[i + 1] + panelY[i]) : panelY[totalPanels];

  const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  const trib1 = overlap(yLeft, yRight, 0.0, ySup2);
  const trib2 = overlap(yLeft, yRight, ySup2, ySup3);
  const trib3 = overlap(yLeft, yRight, ySup3, totalLength);

  return { trib1, trib2, trib3, total: trib1 + trib2 + trib3 };
}

export function getDistributedLineLoads(loadParams, geom = null) {
  const swInfo = computeSelfWeightBreakdown(geom, loadParams);
  const bay = swInfo.bay;
  const swHalf = 0.5 * swInfo.effectiveSwKsm;
  const toTonPerM = (ksm) => (ksm * bay) / 1000.0;

  const s3 = (geom && Number.isFinite(geom.s3) && geom.s3 > 0) ? geom.s3 : 21.0;
  const gutterLoadMode = (loadParams.gutterLoadMode === 'point') ? 'point' : 'uniform';
  const gutterCount = Math.round(nonNegOr(loadParams.gutterCount, 4));
  const gutterWidth = nonNegOr(loadParams.gutterWidth, 0.60);
  const gutterDepth = nonNegOr(loadParams.gutterDepth, 0.40);
  const gutterDl = nonNegOr(loadParams.gutterDl, 0);
  const gutterLl = nonNegOr(loadParams.gutterLl, 0);

  // คำนวณโหลดรางน้ำแบบเกลี่ยสม่ำเสมอตลอดช่วงยื่น (Uniform Load)
  const totalGutterDl = gutterCount * gutterDl;
  const totalGutterLl = gutterCount * gutterLl;
  const wGutterDl3 = (gutterLoadMode === 'uniform' && s3 > 0) ? (totalGutterDl / s3) : 0.0;
  const wGutterLl3 = (gutterLoadMode === 'uniform' && s3 > 0) ? (totalGutterLl / s3) : 0.0;
  const gutterEqDlKsm = (bay > 0) ? (wGutterDl3 * 1000.0) / bay : 0.0;
  const gutterEqLlKsm = (bay > 0) ? (wGutterLl3 * 1000.0) / bay : 0.0;

  return {
    bay,
    swInfo,
    // น้ำหนักบรรทุกแนวดิ่ง (SDL / LL): บังคับ >= 0 ป้องกันการกลับทิศแรงโน้มถ่วง
    wDlTop1: toTonPerM(nonNegOr(loadParams.s1TopSdl, 0) + swHalf),
    wLlTop1: toTonPerM(nonNegOr(loadParams.s1TopLl, 0)),
    wDlBot1: toTonPerM(nonNegOr(loadParams.s1BotSdl, 0) + swHalf),
    wLlBot1: toTonPerM(nonNegOr(loadParams.s1BotLl, 0)),
    wDlTop2: toTonPerM(nonNegOr(loadParams.s2TopSdl, 0) + swHalf),
    wLlTop2: toTonPerM(nonNegOr(loadParams.s2TopLl, 0)),
    wDlBot2: toTonPerM(nonNegOr(loadParams.s2BotSdl, 0) + swHalf),
    wLlBot2: toTonPerM(nonNegOr(loadParams.s2BotLl, 0)),
    wDlTop3: toTonPerM(nonNegOr(loadParams.s3TopSdl, 0) + swHalf),
    wLlTop3: toTonPerM(nonNegOr(loadParams.s3TopLl, 0)),
    wDlBot3: toTonPerM(nonNegOr(loadParams.s3BotSdl, 0) + swHalf),
    wLlBot3: toTonPerM(nonNegOr(loadParams.s3BotLl, 0)),
    // แรงลมดูดยกตัว (WL_UP): เป็นขนาดแรงยกขึ้นเท่านั้น (>= 0)
    wWlUpIn:   toTonPerM(nonNegOr(loadParams.wlUpInKsm, 135.0)),
    wWlUpOut:  toTonPerM(nonNegOr(loadParams.wlUpOutKsm, 200.0)),
    // แรงลมไม่สมดุล (WL_UNB): อนุญาตค่า +/- เพื่อกำหนดทิศทางยก (+) หรือกด (-)
    wWlUnbIn:  toTonPerM(numOr(loadParams.wlUnbInKsm, 90.0)),
    wWlUnbOut: toTonPerM(numOr(loadParams.wlUnbOutKsm, -60.0)),
    // รางน้ำฝนช่วงยื่น (รองรับทั้ง Uniform และ Point) + โหลดพิเศษปลายยื่น (รางน้ำ #5 / ป้ายไฟ)
    gutterLoadMode,
    gutterCount,
    gutterWidth,
    gutterDepth,
    gutterDl,
    gutterLl,
    totalGutterDl,
    totalGutterLl,
    wGutterDl3,
    wGutterLl3,
    gutterEqDlKsm,
    gutterEqLlKsm,
    tipSignDl: nonNegOr(loadParams.tipSignDl, 0),
    tipSignLl: nonNegOr(loadParams.tipSignLl, 0)
  };
}

export function buildBaseNodalLoads(geom, loadParams) {
  const { nNodes, totalPanels, nStations, gutters, nodes, panelY, panelSpanId } = geom;
  const line = getDistributedLineLoads(loadParams, geom);

  const makeVec = () => ({
    Fy: new Float64Array(nNodes),
    Fz: new Float64Array(nNodes),
    panelMomentTop: new Float64Array(totalPanels),
    panelMomentBot: new Float64Array(totalPanels)
  });

  const cases = {
    DL1: makeVec(),
    DL2: makeVec(),
    DL3: makeVec(),
    LL1: makeVec(),
    LL2: makeVec(),
    LL3: makeVec(),
    DL: makeVec(),
    LL: makeVec(),
    WL_UP: makeVec(),
    WL_UNB: makeVec(),
    EQ_H: makeVec(),
    EQ_V: makeVec()
  };

  // 1. แรงกระทำลงจุดต่อ (Nodal Loads Fz) จากน้ำหนักแผ่กระจายทั้ง 3 ช่วง
  for (let i = 0; i <= totalPanels; i++) {
    const { trib1, trib2, trib3 } = computeSpanTributaries(geom, i);
    const botNode = i;
    const rawTopNode = i + nStations;
    const topNode = nodes[rawTopNode].inactive ? botNode : rawTopNode;

    cases.DL1.Fz[topNode] -= trib1 * line.wDlTop1;
    cases.DL1.Fz[botNode] -= trib1 * line.wDlBot1;
    cases.LL1.Fz[topNode] -= trib1 * line.wLlTop1;
    cases.LL1.Fz[botNode] -= trib1 * line.wLlBot1;

    cases.DL2.Fz[topNode] -= trib2 * line.wDlTop2;
    cases.DL2.Fz[botNode] -= trib2 * line.wDlBot2;
    cases.LL2.Fz[topNode] -= trib2 * line.wLlTop2;
    cases.LL2.Fz[botNode] -= trib2 * line.wLlBot2;

    cases.DL3.Fz[topNode] -= trib3 * line.wDlTop3;
    cases.DL3.Fz[botNode] -= trib3 * line.wDlBot3;
    cases.LL3.Fz[topNode] -= trib3 * line.wLlTop3;
    cases.LL3.Fz[botNode] -= trib3 * line.wLlBot3;

    const tribIn = trib1 + trib2;
    const wlUpTopOut = line.wWlUpOut * (2.0 / 3.0);
    const wlUpBotOut = line.wWlUpOut * (1.0 / 3.0);
    cases.WL_UP.Fz[topNode] += tribIn * line.wWlUpIn + trib3 * wlUpTopOut;
    cases.WL_UP.Fz[botNode] += trib3 * wlUpBotOut;

    cases.WL_UNB.Fz[topNode] += tribIn * line.wWlUnbIn + trib3 * line.wWlUnbOut;
  }

  // 2. โมเมนต์ดัดท้องคานระหว่างจุดต่อจากแปหลังคา (@ 1.20m) และโครงเคร่าฝ้าเพดาน/Catwalk (M_local = w * Lp^2 / 10)
  for (let p = 0; p < totalPanels; p++) {
    const Lp = panelY[p + 1] - panelY[p];
    const mUnit = (Lp * Lp) / 10.0;
    const sp = panelSpanId ? panelSpanId[p] : 1;

    if (sp === 1) {
      cases.DL1.panelMomentTop[p] += line.wDlTop1 * mUnit;
      cases.LL1.panelMomentTop[p] += line.wLlTop1 * mUnit;
      cases.DL1.panelMomentBot[p] += line.wDlBot1 * mUnit;
      cases.LL1.panelMomentBot[p] += line.wLlBot1 * mUnit;
      cases.WL_UP.panelMomentTop[p]  -= line.wWlUpIn * mUnit;
      cases.WL_UNB.panelMomentTop[p] -= line.wWlUnbIn * mUnit;
    } else if (sp === 2) {
      cases.DL2.panelMomentTop[p] += line.wDlTop2 * mUnit;
      cases.LL2.panelMomentTop[p] += line.wLlTop2 * mUnit;
      cases.DL2.panelMomentBot[p] += line.wDlBot2 * mUnit;
      cases.LL2.panelMomentBot[p] += line.wLlBot2 * mUnit;
      cases.WL_UP.panelMomentTop[p]  -= line.wWlUpIn * mUnit;
      cases.WL_UNB.panelMomentTop[p] -= line.wWlUnbIn * mUnit;
    } else {
      cases.DL3.panelMomentTop[p] += line.wDlTop3 * mUnit;
      cases.LL3.panelMomentTop[p] += line.wLlTop3 * mUnit;
      cases.DL3.panelMomentBot[p] += line.wDlBot3 * mUnit;
      cases.LL3.panelMomentBot[p] += line.wLlBot3 * mUnit;
      cases.WL_UP.panelMomentTop[p]  -= (line.wWlUpOut * (2.0 / 3.0)) * mUnit;
      cases.WL_UP.panelMomentBot[p]  -= (line.wWlUpOut * (1.0 / 3.0)) * mUnit;
      cases.WL_UNB.panelMomentTop[p] -= line.wWlUnbOut * mUnit;
    }
  }

  // 3. น้ำหนักรางน้ำฝนช่วงยื่น (Uniform Load เฉลี่ยตลอดช่วงยื่น หรือ Point Load ตามจุดรางน้ำจริง)
  if (line.gutterLoadMode === 'uniform') {
    if (line.wGutterDl3 > 0 || line.wGutterLl3 > 0) {
      for (let i = 0; i <= totalPanels; i++) {
        const { trib3 } = computeSpanTributaries(geom, i);
        if (trib3 <= 1e-9) continue;
        const botNode = i;
        const rawTopNode = i + nStations;
        const topNode = nodes[rawTopNode].inactive ? botNode : rawTopNode;
        cases.DL3.Fz[topNode] -= trib3 * line.wGutterDl3;
        cases.LL3.Fz[topNode] -= trib3 * line.wGutterLl3;
      }
      for (let p = 0; p < totalPanels; p++) {
        const sp = panelSpanId ? panelSpanId[p] : 1;
        if (sp !== 3) continue;
        const Lp = panelY[p + 1] - panelY[p];
        const mUnit = (Lp * Lp) / 10.0;
        cases.DL3.panelMomentTop[p] += line.wGutterDl3 * mUnit;
        cases.LL3.panelMomentTop[p] += line.wGutterLl3 * mUnit;
      }
    }
  } else {
    for (const g of gutters) {
      const nL = nodes[g.topNodeLeft].inactive ? (g.topNodeLeft - nStations) : g.topNodeLeft;
      const nR = nodes[g.topNodeRight].inactive ? (g.topNodeRight - nStations) : g.topNodeRight;

      cases.DL3.Fz[nL] -= line.gutterDl * g.ratioLeft;
      cases.DL3.Fz[nR] -= line.gutterDl * g.ratioRight;
      cases.LL3.Fz[nL] -= line.gutterLl * g.ratioLeft;
      cases.LL3.Fz[nR] -= line.gutterLl * g.ratioRight;

      if (!g.isOnNode && g.Lp > 0) {
        const mFactor = (g.a * g.b) / g.Lp;
        cases.DL3.panelMomentTop[g.panelIdx] += line.gutterDl * mFactor;
        cases.LL3.panelMomentTop[g.panelIdx] += line.gutterLl * mFactor;
      }
    }
  }

  // 4. น้ำหนักพิเศษปลายยื่น (รางน้ำตัวที่ 5 / ป้ายไฟปลายยื่น)
  if (line.tipSignDl > 0 || line.tipSignLl > 0) {
    const botTip = totalPanels;
    const rawTopTip = totalPanels + nStations;
    if (nodes[rawTopTip].inactive) {
      cases.DL3.Fz[botTip] -= line.tipSignDl;
      cases.LL3.Fz[botTip] -= line.tipSignLl;
    } else {
      cases.DL3.Fz[rawTopTip] -= 0.5 * line.tipSignDl;
      cases.DL3.Fz[botTip]    -= 0.5 * line.tipSignDl;
      cases.LL3.Fz[rawTopTip] -= 0.5 * line.tipSignLl;
      cases.LL3.Fz[botTip]    -= 0.5 * line.tipSignLl;
    }
  }

  // 5. รวม DL และ LL
  for (let n = 0; n < nNodes; n++) {
    cases.DL.Fz[n] = cases.DL1.Fz[n] + cases.DL2.Fz[n] + cases.DL3.Fz[n];
    cases.LL.Fz[n] = cases.LL1.Fz[n] + cases.LL2.Fz[n] + cases.LL3.Fz[n];
  }
  for (let p = 0; p < totalPanels; p++) {
    cases.DL.panelMomentTop[p] = cases.DL1.panelMomentTop[p] + cases.DL2.panelMomentTop[p] + cases.DL3.panelMomentTop[p];
    cases.LL.panelMomentTop[p] = cases.LL1.panelMomentTop[p] + cases.LL2.panelMomentTop[p] + cases.LL3.panelMomentTop[p];
    cases.DL.panelMomentBot[p] = cases.DL1.panelMomentBot[p] + cases.DL2.panelMomentBot[p] + cases.DL3.panelMomentBot[p];
    cases.LL.panelMomentBot[p] = cases.LL1.panelMomentBot[p] + cases.LL2.panelMomentBot[p] + cases.LL3.panelMomentBot[p];
  }

  // 6. แรงแผ่นดินไหว Eh และ Ev
  const ehRatio = nonNegOr(loadParams.eqEhRatio, 0.35);
  const evRatio = nonNegOr(loadParams.eqEvRatio, 0.16);
  for (let n = 0; n < nNodes; n++) {
    const dlMag = Math.abs(cases.DL.Fz[n]);
    cases.EQ_H.Fy[n] = ehRatio * dlMag;
    cases.EQ_V.Fz[n] = -evRatio * dlMag;
  }
  for (let p = 0; p < totalPanels; p++) {
    cases.EQ_V.panelMomentTop[p] = evRatio * cases.DL.panelMomentTop[p];
    cases.EQ_V.panelMomentBot[p] = evRatio * cases.DL.panelMomentBot[p];
  }

  return { cases, line };
}

export function combineLoadVector(geom, baseCases, comboCode) {
  const { nNodes, totalPanels } = geom;
  const Fy = new Float64Array(nNodes);
  const Fz = new Float64Array(nNodes);
  const panelMomentTop = new Float64Array(totalPanels);
  const panelMomentBot = new Float64Array(totalPanels);

  function addScaled(caseObj, scale) {
    for (let i = 0; i < nNodes; i++) {
      Fy[i] += caseObj.Fy[i] * scale;
      Fz[i] += caseObj.Fz[i] * scale;
    }
    for (let p = 0; p < totalPanels; p++) {
      panelMomentTop[p] += caseObj.panelMomentTop[p] * scale;
      panelMomentBot[p] += (caseObj.panelMomentBot ? caseObj.panelMomentBot[p] : 0) * scale;
    }
  }

  switch (comboCode) {
    case 'LC1':
      addScaled(baseCases.DL, 1.4);
      addScaled(baseCases.LL, 1.7);
      break;
    case 'LC6':
      addScaled(baseCases.DL1, 0.9);
      addScaled(baseCases.DL2, 0.9);
      addScaled(baseCases.DL3, 1.4);
      addScaled(baseCases.LL3, 1.7);
      break;
    case 'LC7':
      addScaled(baseCases.DL1, 1.4);
      addScaled(baseCases.LL1, 1.7);
      addScaled(baseCases.DL2, 1.0);
      addScaled(baseCases.DL3, 1.4);
      addScaled(baseCases.LL3, 1.7);
      break;
    case 'LC8':
      addScaled(baseCases.DL1, 1.4);
      addScaled(baseCases.LL1, 1.7);
      addScaled(baseCases.DL2, 1.4);
      addScaled(baseCases.LL2, 1.7);
      addScaled(baseCases.DL3, 0.9);
      break;
    case 'LC2':
      addScaled(baseCases.DL, 1.05);
      addScaled(baseCases.LL, 1.275);
      addScaled(baseCases.WL_UNB, 1.6);
      break;
    case 'LC3':
      addScaled(baseCases.DL, 0.9);
      addScaled(baseCases.WL_UP, 1.6);
      break;
    case 'LC4':
      addScaled(baseCases.DL, 1.05);
      addScaled(baseCases.LL, 1.275);
      addScaled(baseCases.EQ_H, 1.0);
      addScaled(baseCases.EQ_V, 1.0);
      break;
    case 'LC5':
      addScaled(baseCases.DL, 0.9);
      addScaled(baseCases.EQ_H, 1.0);
      addScaled(baseCases.EQ_V, -1.0);
      break;
    case 'SRV':
      addScaled(baseCases.DL, 1.0);
      addScaled(baseCases.LL, 1.0);
      break;
    case 'SRV_W_DOWN':
      addScaled(baseCases.DL, 1.0);
      addScaled(baseCases.LL, 0.75);
      addScaled(baseCases.WL_UNB, 0.75);
      break;
    case 'SRV_W_UP':
      addScaled(baseCases.DL, 1.0);
      addScaled(baseCases.WL_UP, 1.0);
      break;
    case 'SRV_DL':
    case 'DL':
      addScaled(baseCases.DL, 1.0);
      break;
    case 'LL':
      addScaled(baseCases.LL, 1.0);
      break;
    case 'WL_UP':
      addScaled(baseCases.WL_UP, 1.0);
      break;
    case 'EQ':
      addScaled(baseCases.EQ_H, 1.0);
      addScaled(baseCases.EQ_V, 1.0);
      break;
    default:
      addScaled(baseCases.DL, 1.4);
      addScaled(baseCases.LL, 1.7);
  }

  for (let p = 0; p < totalPanels; p++) {
    panelMomentTop[p] = Math.abs(panelMomentTop[p]);
    panelMomentBot[p] = Math.abs(panelMomentBot[p]);
  }

  return { Fy, Fz, panelMomentTop, panelMomentBot };
}
