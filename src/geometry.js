/*************************************************************************
 * src/geometry.js
 * สร้างพิกัดจุดต่อ (Nodes) และชิ้นส่วนโครงถัก (Members)
 * รองรับ 6 รูปแบบการถัก:
 *   1) 'mono'       : แบบทแยงทิศเดียวตามช่วง [ / , / , \ ]
 *   2) 'sym'        : แบบสมมาตรกึ่งกลางช่วง [ \/ , \/ , \ ]
 *   3) 'pratt'      : แบบ Optimal Pratt (Pre-Analysis ดึงล้วน)
 *   4) 'warren'     : แบบ Warren มาตรฐาน [ \ / \ / ] (จั่วบน)
 *   5) 'warren_inv' : แบบ Warren กลับด้าน [ / \ / \ ] (ค้ำล่าง V-Support)
 *   6) 'custom'     : แบบกำหนดเอง (รองรับวาดข้ามช่อง + ระบบป้องกันซ้อนทับ/ตัดกัน/ตัดผ่านเสาตั้ง)
 * - รองรับตำแหน่งรางน้ำช่วงยื่น 4 จุดวัดจากริมปลายยื่น (2.0 + 5.5 + 5.5 + 5.5 ม.)
 *   และคงความเข้ากันได้กับโหมดรางน้ำ 3 จุดที่ L/4 สำหรับไฟล์เก่าและ Benchmark เดิม
 *************************************************************************/

import { H_SECTIONS } from './config.js';

export function computeLinearMidDepth(span1, span2, depthLeft, depthCol) {
  const s1 = Math.max(1.0, Number(span1) || 24.0);
  const s2 = Math.max(1.0, Number(span2) || 22.0);
  const dL = Number(depthLeft) || 2.50;
  const dC = Number(depthCol) || 4.00;
  return dL + (dC - dL) * (s1 / (s1 + s2));
}

// ทิศทางเส้นทแยงมาตรฐานของรูปแบบที่ 1 ถึง 5
export function getPresetDiagonalDir(topo, p, n1, n2, sup2Idx, sup3Idx, lastPanelIdx, tipDetail) {
  if (p === lastPanelIdx && tipDetail === 'flip_up') {
    return '/';
  }

  const half1 = Math.floor(n1 / 2);
  const half2 = Math.floor(n2 / 2);
  const prattSplit2 = Math.max(1, Math.round(n2 * 0.25));

  if (topo === 'mono' || topo === 'cad_orig') {
    if (p < sup3Idx) return '/';
    return '\\';
  } else if (topo === 'sym' || topo === 'cad') {
    if (p < half1) return '\\';
    if (p < sup2Idx) return '/';
    if (p < sup2Idx + half2) return '\\';
    if (p < sup3Idx) return '/';
    return '\\';
  } else if (topo === 'pratt') {
    if (p < half1) return '\\';
    if (p < sup2Idx) return '/';
    if (p < sup2Idx + prattSplit2) return '\\';
    if (p < sup3Idx) return '/';
    return '\\';
  } else if (topo === 'warren') {
    return (p % 2 === 0) ? '\\' : '/';
  } else if (topo === 'warren_inv') {
    return (p % 2 === 0) ? '/' : '\\';
  }
  return '\\';
}

// สร้างข้อมูลตั้งต้นสำหรับโหมด Custom (คัดลอกจากรูปแบบมาตรฐาน 1-5)
export function createCustomLayoutFromDirs(diagDirs, totalPanels, isMergedTip) {
  const diagonals = [];
  const lastPanelIdx = totalPanels - 1;
  for (let p = 0; p < totalPanels; p++) {
    if (p === lastPanelIdx && isMergedTip) continue;
    const dir = diagDirs[p];
    if (!dir) continue;
    if (dir === '\\') {
      diagonals.push({ s1: p, c1: 'TOP', s2: p + 1, c2: 'BOT' });
    } else if (dir === '/') {
      diagonals.push({ s1: p, c1: 'BOT', s2: p + 1, c2: 'TOP' });
    }
  }
  return {
    totalPanels,
    diagonals,
    removedVerticals: []
  };
}

// ตรวจสอบและป้องกันการวาดเส้นทแยงซ้อนทับกัน / ตัดกัน / ตัดผ่านเสาตั้ง / คร่อมเสารองรับหลัก
export function validateAndAddCustomDiagonal(customLayout, geom, n1Id, n2Id) {
  const nodeA = geom.nodes[n1Id];
  const nodeB = geom.nodes[n2Id];
  if (!nodeA || !nodeB) {
    return { ok: false, msg: 'ยกเลิกการวาด: ไม่พบจุดต่อที่เลือก' };
  }

  if (nodeA.stationIdx === nodeB.stationIdx) {
    return { ok: false, msg: `ยกเลิกการวาด: จุด ${nodeA.label} และ ${nodeB.label} อยู่ในแนวเสาตั้งเดียวกัน` };
  }

  const leftNode = nodeA.stationIdx < nodeB.stationIdx ? nodeA : nodeB;
  const rightNode = nodeA.stationIdx < nodeB.stationIdx ? nodeB : nodeA;
  const s1 = leftNode.stationIdx;
  const s2 = rightNode.stationIdx;
  const spanPanels = s2 - s1;

  if (leftNode.chord === rightNode.chord) {
    return { ok: false, msg: `ยกเลิกการวาด: ไม่สามารถวาดเส้นทแยงเชื่อมขื่อเดียวกัน (${leftNode.label} → ${rightNode.label})` };
  }

  if (geom.isMergedTip && s2 === geom.totalPanels) {
    return { ok: false, msg: `ยกเลิกการวาด: ช่องปลายสุด P${geom.totalPanels} ถูกรวบปลายแหลมด้วยขื่อบน TC-${geom.totalPanels} แล้ว` };
  }

  if (spanPanels > 4) {
    return { ok: false, msg: `ยกเลิกการวาด: ลากข้าม ${spanPanels} ช่องยาวเกินไป (รองรับการลากข้ามไม่เกิน 4 ช่องแผง)` };
  }

  if ((s1 < geom.sup2Idx && geom.sup2Idx < s2) || (s1 < geom.sup3Idx && geom.sup3Idx < s2)) {
    return { ok: false, msg: 'ยกเลิกการวาด: ไม่สามารถลากเส้นทแยงคร่อมผ่านแนวเสารองรับหลักได้' };
  }

  const prefix = geom.sapPrefix || '';
  const removedVerts = Array.isArray(customLayout.removedVerticals) ? customLayout.removedVerticals : [];
  const blockingVerts = [];
  for (let st = s1 + 1; st < s2; st++) {
    if (!removedVerts.includes(st)) {
      blockingVerts.push(`${prefix}V-${st}`);
    }
  }
  if (blockingVerts.length > 0) {
    return {
      ok: false,
      msg: `⚠️ ยกเลิกการวาด (${leftNode.label}→${rightNode.label}): เส้นทแยงข้ามช่องจะตัดผ่านเสาตั้ง ${blockingVerts.join(', ')} (กรุณาใช้เครื่องมือลบเสาตั้งดังกล่าวออกก่อน)`
    };
  }

  for (const d of customLayout.diagonals) {
    const oldMin = Math.min(d.s1, d.s2);
    const oldMax = Math.max(d.s1, d.s2);
    const overlapStart = Math.max(s1, oldMin);
    const overlapEnd = Math.min(s2, oldMax);

    if (overlapStart < overlapEnd) {
      const oldLabel1 = `${prefix}${d.c1 === 'TOP' ? 'T' : 'B'}${d.s1}`;
      const oldLabel2 = `${prefix}${d.c2 === 'TOP' ? 'T' : 'B'}${d.s2}`;
      let reason = 'ซ้อนทับช่วงช่องแผงเดียวกัน';
      if (s1 === oldMin && s2 === oldMax) {
        reason = (leftNode.chord === d.c1) ? 'วาดซ้ำทับเส้นเดิม' : 'วาดทแยงตัดกัน (X-Crossing)';
      } else if (s1 === oldMin || s2 === oldMax) {
        reason = 'มีจุดเริ่ม/จุดปลายร่วมกันและลากซ้อนทับช่องแผงกัน';
      }
      return {
        ok: false,
        msg: `⚠️ ยกเลิกการวาด (${leftNode.label}→${rightNode.label}): ${reason} กับเส้นทแยงเดิม (${oldLabel1}→${oldLabel2}) ในช่อง P${overlapStart + 1} (หากต้องการเปลี่ยนใหม่ กรุณาใช้เครื่องมือลบเส้นเดิมออกก่อน)`
      };
    }
  }

  customLayout.diagonals.push({
    s1,
    c1: leftNode.chord,
    s2,
    c2: rightNode.chord
  });
  customLayout.diagonals.sort((a, b) => a.s1 - b.s1);

  return {
    ok: true,
    msg: `✅ เพิ่มเส้นทแยง ${leftNode.label} → ${rightNode.label} (${spanPanels} ช่องแผง) สำเร็จ`
  };
}

// ตรวจสอบและป้องกันการกู้คืนเสาตั้ง (Vertical) หากมีเส้นทแยงข้ามช่องพาดคร่อมสถานีนั้นอยู่
export function validateAndRestoreCustomVertical(customLayout, geom, stIdx) {
  const prefix = geom.sapPrefix || '';
  const removedVerts = Array.isArray(customLayout.removedVerticals) ? customLayout.removedVerticals : [];
  const remIdx = removedVerts.indexOf(stIdx);
  if (remIdx === -1) {
    return {
      ok: false,
      msg: `⚠️ ยกเลิกการกู้คืน: เสาตั้ง ${prefix}V-${stIdx} มีอยู่ในโครงสร้างแล้ว`
    };
  }

  for (const d of (customLayout.diagonals || [])) {
    const dMin = Math.min(d.s1, d.s2);
    const dMax = Math.max(d.s1, d.s2);
    if (dMin < stIdx && stIdx < dMax) {
      const dLabel1 = `${prefix}${d.c1 === 'TOP' ? 'T' : 'B'}${d.s1}`;
      const dLabel2 = `${prefix}${d.c2 === 'TOP' ? 'T' : 'B'}${d.s2}`;
      return {
        ok: false,
        msg: `⚠️ ยกเลิกการกู้คืนเสาตั้ง ${prefix}V-${stIdx}: จะตัดผ่านเส้นทแยงข้ามช่อง (${dLabel1}→${dLabel2}) (กรุณาลบเส้นทแยงดังกล่าวออกก่อน)`
      };
    }
  }

  removedVerts.splice(remIdx, 1);
  const coordText = geom.isMirrored
    ? `SAP Y=${geom.nodes[stIdx].sapY.toFixed(2)}m`
    : `Y=${geom.panelY[stIdx].toFixed(2)}m`;
  return {
    ok: true,
    msg: `✅ กู้คืนเสาตั้ง ${prefix}V-${stIdx} ที่สถานี ${coordText} กลับมาเรียบร้อยแล้ว`
  };
}

function buildCantileverGutterPositions(ySup3, s3, totalLength, loadConfig = null) {
  const rawCount = (loadConfig && loadConfig.gutterCount !== undefined && loadConfig.gutterCount !== '' && loadConfig.gutterCount !== null)
    ? Number(loadConfig.gutterCount)
    : 4;
  const gCount = Number.isFinite(rawCount) ? Math.max(0, Math.min(10, Math.round(rawCount))) : 4;
  if (gCount === 0) return [];

  // รองรับโหมดเดิม 3 จุดที่ L/4, 2L/4, 3L/4 (สำหรับไฟล์ .json เก่าและ Benchmark 68m)
  const useLegacyQuarter = Boolean(loadConfig && loadConfig.gutterLayout === 'quarter') ||
    (gCount === 3 && loadConfig && loadConfig.gutterTipOffset === undefined);
  if (useLegacyQuarter) {
    return Array.from({ length: gCount }, (_, idx) => ySup3 + ((idx + 1) / (gCount + 1)) * s3);
  }

  const rawOffset = (loadConfig && loadConfig.gutterTipOffset !== undefined && loadConfig.gutterTipOffset !== '' && loadConfig.gutterTipOffset !== null)
    ? Number(loadConfig.gutterTipOffset)
    : 2.00;
  const rawSpacing = (loadConfig && loadConfig.gutterSpacing !== undefined && loadConfig.gutterSpacing !== '' && loadConfig.gutterSpacing !== null)
    ? Number(loadConfig.gutterSpacing)
    : 5.50;

  const tipOffset = Number.isFinite(rawOffset) ? Math.max(0.0, rawOffset) : 2.00;
  const spacing = Number.isFinite(rawSpacing) ? Math.max(0.5, rawSpacing) : 5.50;

  const maxSpanNeeded = tipOffset + (gCount - 1) * spacing;
  if (maxSpanNeeded <= s3 - 0.1) {
    // วัดระยะจากริมปลายยื่นเข้ามา: 2.0, 7.5, 13.0, 18.5 ม. แล้วเรียงจากซ้าย (R3) ไปขวา (Tip)
    const pts = [];
    for (let k = 0; k < gCount; k++) {
      pts.push(totalLength - (tipOffset + k * spacing));
    }
    return pts.sort((a, b) => a - b);
  }

  // กรณีปรับความยาวช่วงยื่นสั้นลงจนระยะ 2+5.5+... เกินช่วงยื่น ให้กระจายสม่ำเสมอภายในช่วงยื่นแทนอย่างปลอดภัย
  return Array.from({ length: gCount }, (_, idx) => ySup3 + ((idx + 1) / (gCount + 1)) * s3);
}

export function buildGeometry(
  geomConfig,
  topology,
  sectionConfig,
  bracingConfig = {},
  customDiagDirs = null,
  customLayout = null,
  loadConfig = null
) {
  const s1 = Math.max(4.0, Number(geomConfig.span1) || 24.0);
  const s2 = Math.max(4.0, Number(geomConfig.span2) || 22.0);
  const s3 = Math.max(4.0, Number(geomConfig.span3) || 21.0);

  const n1 = Math.max(2, Math.min(20, Math.round(Number(geomConfig.panels1) || 8)));
  const n2 = Math.max(2, Math.min(20, Math.round(Number(geomConfig.panels2) || 8)));
  const n3 = Math.max(2, Math.min(20, Math.round(Number(geomConfig.panels3) || 8)));

  const dLeft = Math.max(0.4, Number(geomConfig.depthLeft) || 2.50);
  const dCol  = Math.max(0.5, Number(geomConfig.depthCol)  || 4.00);
  const autoDepthMid = geomConfig.autoDepthMid !== false;
  const dMidLinear = computeLinearMidDepth(s1, s2, dLeft, dCol);
  const dMid = autoDepthMid
    ? dMidLinear
    : Math.max(0.4, Number(geomConfig.depthMid) || dMidLinear);

  const dTip  = Math.max(0.2, Number(geomConfig.depthTip)  || 0.50);
  const botElev = Number(geomConfig.botElev) || 17.00;
  const tipDetail = geomConfig.tipDetail || 'merged'; // 'merged' | 'flip_up' | 'standard'

  const chordBetaDeg = Number(bracingConfig.chordBetaDeg) || 0;
  const webBetaDeg = Number(bracingConfig.webBetaDeg) || 0;

  const totalPanels = n1 + n2 + n3;
  const lastPanelIdx = totalPanels - 1;
  const nStations = totalPanels + 1;
  const sup1Idx = 0;
  const sup2Idx = n1;
  const sup3Idx = n1 + n2;
  const tipIdx = totalPanels;

  const ySup2 = s1;
  const ySup3 = s1 + s2;
  const totalLength = s1 + s2 + s3;

  const isMergedTip = (tipDetail === 'merged');
  const effectiveTipDepth = isMergedTip ? 0.0 : dTip;

  const panelY = [];
  const panelSpanId = []; // 1, 2, or 3

  for (let i = 0; i <= n1; i++) {
    panelY.push((i / n1) * s1);
    if (i < n1) panelSpanId.push(1);
  }
  for (let i = 1; i <= n2; i++) {
    panelY.push(ySup2 + (i / n2) * s2);
    panelSpanId.push(2);
  }
  for (let i = 1; i <= n3; i++) {
    panelY.push(ySup3 + (i / n3) * s3);
    panelSpanId.push(3);
  }

  function getDepthAtY(y) {
    if (y <= ySup2 + 1e-9) {
      return dLeft + (dMid - dLeft) * (y / s1);
    } else if (y <= ySup3 + 1e-9) {
      return dMid + (dCol - dMid) * ((y - ySup2) / s2);
    } else {
      return dCol - (dCol - effectiveTipDepth) * ((y - ySup3) / s3);
    }
  }

  const nodes = [];
  for (let i = 0; i <= totalPanels; i++) {
    const y = panelY[i];
    nodes.push({
      id: i,
      label: `B${i}`,
      chord: 'BOT',
      stationIdx: i,
      y,
      z: botElev,
      sapX: 0.0,
      sapY: totalLength - y,
      sapZ: botElev,
      inactive: false
    });
  }

  for (let i = 0; i <= totalPanels; i++) {
    const y = panelY[i];
    const isLastTop = (i === totalPanels);
    const depth = getDepthAtY(y);
    nodes.push({
      id: i + nStations,
      label: `T${i}`,
      chord: 'TOP',
      stationIdx: i,
      y,
      z: botElev + depth,
      sapX: 0.0,
      sapY: totalLength - y,
      sapZ: botElev + depth,
      inactive: (isLastTop && isMergedTip)
    });
  }

  const z1Limit = ySup2 + 0.5 * s2;
  const z2Limit = ySup3 + 0.5 * s3;

  const members = [];
  let mId = 1;

  // 1. Bottom Chord
  for (let p = 0; p < totalPanels; p++) {
    const node1 = nodes[p];
    const node2 = nodes[p + 1];
    const yMid = 0.5 * (node1.y + node2.y);
    let secKey = 'secChord1';
    let zoneLabel = `Chords โซน 1 (0–${z1Limit.toFixed(0)}m)`;
    if (yMid > z1Limit && yMid <= z2Limit) {
      secKey = 'secChord2';
      zoneLabel = `Chords โซน 2 โคนยื่น (${z1Limit.toFixed(0)}–${z2Limit.toFixed(0)}m)`;
    } else if (yMid > z2Limit) {
      secKey = 'secChord3';
      zoneLabel = `Chords โซน 3 ปลายยื่น (${z2Limit.toFixed(0)}–${totalLength.toFixed(0)}m)`;
    }
    members.push({
      id: mId++,
      code: `BC-${p + 1}`,
      group: 'BOT',
      panelIdx: p,
      spanId: panelSpanId[p],
      zoneKey: secKey,
      zoneLabel,
      n1: node1.id,
      n2: node2.id,
      yStart: node1.y,
      yEnd: node2.y,
      secName: sectionConfig[secKey],
      betaDeg: chordBetaDeg
    });
  }

  // 2. Top Chord
  for (let p = 0; p < totalPanels; p++) {
    const isLast = (p === lastPanelIdx);
    const node1 = nodes[p + nStations];
    const node2 = (isLast && isMergedTip) ? nodes[p + 1] : nodes[p + 1 + nStations];
    const yMid = 0.5 * (node1.y + node2.y);
    let secKey = 'secChord1';
    let zoneLabel = `Chords โซน 1 (0–${z1Limit.toFixed(0)}m)`;
    if (yMid > z1Limit && yMid <= z2Limit) {
      secKey = 'secChord2';
      zoneLabel = `Chords โซน 2 โคนยื่น (${z1Limit.toFixed(0)}–${z2Limit.toFixed(0)}m)`;
    } else if (yMid > z2Limit) {
      secKey = 'secChord3';
      zoneLabel = `Chords โซน 3 ปลายยื่น (${z2Limit.toFixed(0)}–${totalLength.toFixed(0)}m)`;
    }
    members.push({
      id: mId++,
      code: `TC-${p + 1}`,
      group: 'TOP',
      panelIdx: p,
      spanId: panelSpanId[p],
      zoneKey: secKey,
      zoneLabel,
      n1: node1.id,
      n2: node2.id,
      yStart: node1.y,
      yEnd: node2.y,
      secName: sectionConfig[secKey],
      betaDeg: chordBetaDeg
    });
  }

  // 3. Verticals
  const removedVertSet = new Set(
    (topology === 'custom' && customLayout && Array.isArray(customLayout.removedVerticals))
      ? customLayout.removedVerticals
      : []
  );

  for (let i = 0; i <= totalPanels; i++) {
    if (i === totalPanels && isMergedTip) continue;
    const isSup = (i === sup1Idx || i === sup2Idx || i === sup3Idx);
    if (!isSup && removedVertSet.has(i)) continue;

    const node1 = nodes[i];
    const node2 = nodes[i + nStations];
    let secKey = 'secWebTyp';
    let zoneLabel = 'เสาตั้งทั่วไป';
    if (isSup) {
      secKey = 'secSupVert';
      zoneLabel = `เสาตั้งเหนือซัพพอร์ต (Y=${node1.y.toFixed(1)}m)`;
    } else if (node1.y > z2Limit) {
      secKey = 'secWebTip';
      zoneLabel = 'เสาตั้งโซนปลายยื่น';
    }
    members.push({
      id: mId++,
      code: `V-${i}`,
      group: 'VERT',
      stationIdx: i,
      isSupportVert: isSup,
      zoneKey: secKey,
      zoneLabel,
      n1: node1.id,
      n2: node2.id,
      yStart: node1.y,
      yEnd: node1.y,
      secName: sectionConfig[secKey],
      betaDeg: webBetaDeg
    });
  }

  // 4. Diagonals
  const diagDirs = new Array(totalPanels).fill(null);
  const bridgedPanels = [];

  if (topology === 'custom' && customLayout && Array.isArray(customLayout.diagonals)) {
    for (let idx = 0; idx < customLayout.diagonals.length; idx++) {
      const d = customLayout.diagonals[idx];
      const st1 = Math.max(0, Math.min(totalPanels, d.s1));
      const st2 = Math.max(0, Math.min(totalPanels, d.s2));
      if (st1 >= st2) continue;
      if (isMergedTip && st2 === totalPanels) continue;

      const n1Id = (d.c1 === 'TOP') ? (st1 + nStations) : st1;
      const n2Id = (d.c2 === 'TOP') ? (st2 + nStations) : st2;
      const dir = (d.c1 === 'TOP' && d.c2 === 'BOT') ? '\\' : '/';

      for (let p = st1; p < st2; p++) {
        diagDirs[p] = dir;
      }
      if (st2 - st1 > 1) {
        bridgedPanels.push({ s1: st1, s2: st2, spanM: panelY[st2] - panelY[st1] });
      }

      const yStart = panelY[st1];
      const yEnd = panelY[st2];
      const yMid = 0.5 * (yStart + yEnd);

      const nearSup1 = st1 <= 1;
      const nearSup2 = (st1 <= sup2Idx + 2 && st2 >= sup2Idx - 2);
      const nearSup3 = (st1 <= sup3Idx + 3 && st2 >= sup3Idx - 3);
      const isHighShear = nearSup1 || nearSup2 || nearSup3;

      let secKey = 'secWebTyp';
      let zoneLabel = (st2 - st1 > 1)
        ? `เส้นทแยงข้าม ${st2 - st1} ช่อง (P${st1 + 1}–P${st2})`
        : 'เส้นทแยงทั่วไป';
      if (isHighShear) {
        secKey = 'secDiagShear';
        zoneLabel = (st2 - st1 > 1)
          ? `เส้นทแยงข้าม ${st2 - st1} ช่องใกล้ซัพพอร์ต`
          : 'เส้นทแยงรับแรงเฉือนสูงใกล้ซัพพอร์ต';
      } else if (yMid > z2Limit) {
        secKey = 'secWebTip';
        zoneLabel = (st2 - st1 > 1)
          ? `เส้นทแยงข้าม ${st2 - st1} ช่องโซนปลายยื่น`
          : 'เส้นทแยงโซนปลายยื่น';
      }

      const codeStr = (st2 - st1 > 1) ? `D-${st1 + 1}_${st2}` : `D-${st1 + 1}`;
      members.push({
        id: mId++,
        code: codeStr,
        group: 'DIAG',
        panelIdx: st1,
        endPanelIdx: st2 - 1,
        spanPanels: st2 - st1,
        s1: st1,
        s2: st2,
        c1: d.c1,
        c2: d.c2,
        spanId: panelSpanId[st1],
        dir,
        zoneKey: secKey,
        zoneLabel,
        n1: n1Id,
        n2: n2Id,
        yStart,
        yEnd,
        secName: sectionConfig[secKey],
        betaDeg: webBetaDeg
      });
    }
  } else {
    for (let p = 0; p < totalPanels; p++) {
      if (p === lastPanelIdx && isMergedTip) {
        diagDirs[p] = null;
        continue;
      }

      const dir = (customDiagDirs && customDiagDirs[p])
        ? customDiagDirs[p]
        : getPresetDiagonalDir(topology, p, n1, n2, sup2Idx, sup3Idx, lastPanelIdx, tipDetail);
      diagDirs[p] = dir;

      const n1Id = (dir === '\\') ? (p + nStations) : p;
      const n2Id = (dir === '\\') ? (p + 1) : (p + 1 + nStations);
      const yStart = panelY[p];
      const yEnd = panelY[p + 1];
      const yMid = 0.5 * (yStart + yEnd);

      const nearSup1 = p <= 1;
      const nearSup2 = Math.abs(p - (sup2Idx - 0.5)) <= 2.0;
      const nearSup3 = Math.abs(p - (sup3Idx - 0.5)) <= 3.0;
      const isHighShear = nearSup1 || nearSup2 || nearSup3;

      let secKey = 'secWebTyp';
      let zoneLabel = 'เส้นทแยงทั่วไป';
      if (isHighShear) {
        secKey = 'secDiagShear';
        zoneLabel = 'เส้นทแยงรับแรงเฉือนสูงใกล้ซัพพอร์ต';
      } else if (yMid > z2Limit) {
        secKey = 'secWebTip';
        zoneLabel = 'เส้นทแยงโซนปลายยื่น';
      }

      members.push({
        id: mId++,
        code: `D-${p + 1}`,
        group: 'DIAG',
        panelIdx: p,
        endPanelIdx: p,
        spanPanels: 1,
        s1: p,
        s2: p + 1,
        c1: (dir === '\\') ? 'TOP' : 'BOT',
        c2: (dir === '\\') ? 'BOT' : 'TOP',
        spanId: panelSpanId[p],
        dir,
        zoneKey: secKey,
        zoneLabel,
        n1: n1Id,
        n2: n2Id,
        yStart,
        yEnd,
        secName: sectionConfig[secKey],
        betaDeg: webBetaDeg
      });
    }
  }

  for (const m of members) {
    const node1 = nodes[m.n1];
    const node2 = nodes[m.n2];
    const dy = node2.y - node1.y;
    const dz = node2.z - node1.z;
    const L = Math.hypot(dy, dz);
    m.L = L;
    m.cos = dy / L;
    m.sin = dz / L;
    const sec = H_SECTIONS[m.secName];
    m.sec = sec;
    m.weightTon = (sec.w * L) / 1000.0;
  }

  const unbracedPanelIndices = [];
  for (let p = 0; p < totalPanels; p++) {
    if (p === lastPanelIdx && isMergedTip) continue;
    if (!diagDirs[p]) unbracedPanelIndices.push(p + 1);
  }

  function summarizeSpanDirs(startP, endP) {
    const runs = [];
    for (let p = startP; p < endP; p++) {
      const d = diagDirs[p];
      if (!d) continue;
      if (runs.length > 0 && runs[runs.length - 1].dir === d) {
        runs[runs.length - 1].count++;
      } else {
        runs.push({ dir: d, count: 1 });
      }
    }
    if (runs.length === 0) return 'ไม่มีทแยง';
    if (runs.length === 2 && runs[0].dir !== runs[1].dir) {
      return `${runs[0].count}${runs[0].dir}+${runs[1].count}${runs[1].dir}`;
    }
    if (runs.length > 2) {
      return `สลับ ${runs[0].dir}${runs[1].dir}`;
    }
    return runs.map(r => `${r.count}${r.dir}`).join('+');
  }

  const sum1 = summarizeSpanDirs(0, sup2Idx);
  const sum2 = summarizeSpanDirs(sup2Idx, sup3Idx);
  const sum3 = summarizeSpanDirs(sup3Idx, totalPanels);
  const tipSuffix = isMergedTip
    ? ' (รวบปลายเรียงเส้นตรง)'
    : (tipDetail === 'flip_up' ? ' (ปลายค้ำบน /)' : '');
  const multiSpanSuffix = bridgedPanels.length > 0
    ? ` [มีทแยงข้ามช่อง ${bridgedPanels.length} จุด]`
    : '';
  const bracingSummary = `ช่วงซ้าย ${sum1} • ช่วงกลาง ${sum2} • ช่วงยื่น ${sum3}${tipSuffix}${multiSpanSuffix}`;

  const gutterYList = buildCantileverGutterPositions(ySup3, s3, totalLength, loadConfig);
  const gutters = gutterYList.map((yG, idx) => {
    let pFound = sup3Idx;
    for (let p = sup3Idx; p < totalPanels; p++) {
      if (yG >= panelY[p] - 1e-6 && yG <= panelY[p + 1] + 1e-6) {
        pFound = p;
        break;
      }
    }
    const yL = panelY[pFound];
    const yR = panelY[pFound + 1];
    const Lp = yR - yL;
    const a = Math.max(0, yG - yL);
    const b = Math.max(0, yR - yG);
    const ratioRight = Lp > 0 ? (a / Lp) : 0;
    const ratioLeft = 1.0 - ratioRight;
    const isOnNode = (Math.min(a, b) < 1e-3);

    return {
      id: idx + 1,
      y: yG,
      distFromR3: yG - ySup3,
      distFromTip: totalLength - yG,
      sapY: totalLength - yG,
      z: botElev + getDepthAtY(yG),
      panelIdx: pFound,
      topNodeLeft: pFound + nStations,
      topNodeRight: pFound + 1 + nStations,
      ratioLeft,
      ratioRight,
      a,
      b,
      Lp,
      isOnNode,
      nearestStation: ratioRight >= 0.5 ? (pFound + 1) : pFound
    };
  });

  return {
    s1, s2, s3,
    n1, n2, n3,
    dLeft, dMid, dMidLinear, autoDepthMid, dCol, dTip, effectiveTipDepth, botElev,
    tipDetail,
    isMergedTip,
    chordBetaDeg,
    webBetaDeg,
    totalPanels,
    lastPanelIdx,
    nStations,
    nNodes: nodes.length,
    sup1Idx,
    sup2Idx,
    sup3Idx,
    tipIdx,
    ySup2,
    ySup3,
    totalLength,
    panelY,
    panelSpanId,
    diagDirs,
    bridgedPanels,
    unbracedPanelIndices,
    removedVertSet,
    bracingSummary,
    nodes,
    members,
    gutters,
    getDepthAtY
  };
}
