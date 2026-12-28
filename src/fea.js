/*************************************************************************
 * src/fea.js
 * อัลกอริทึม 3-DOF Hybrid Frame-Truss Direct Stiffness Solver (uy, uz, theta)
 * - ขื่อบน (TOP) และขื่อล่าง (BOT): จำลองเป็น 2D Continuous Frame Elements (6x6 Stiffness)
 *   ที่มีทั้งความแกร่งตามแนวแกน (EA/L) และความแกร่งดัดจริง (EI) พร้อมองศาอิสระการหมุน (theta)
 *   แก้ปัญหา Shear Locking จากการใส่ 12EI/L^3 ในระบบ 2-DOF แบบเดิม 100%
 * - เส้นทแยง (DIAG) และเสาตั้ง (VERT): จำลองเป็น Pin-Ended Truss Elements (EA/L เท่านั้น,
 *   ปลดโมเมนต์ปลายทั้งสองข้าง M22=M33=0 ตรงตามโมเดล SAP2000)
 *************************************************************************/

function computeFrameGlobalStiffness6x6(EA, EI, L, c, s) {
  const kAx = EA / L;
  const k12 = (12.0 * EI) / (L * L * L);
  const k6  = (6.0 * EI) / (L * L);
  const k4  = (4.0 * EI) / L;
  const k2  = (2.0 * EI) / L;

  const kLoc = [
    [ kAx,  0.0,  0.0, -kAx,  0.0,  0.0],
    [ 0.0,  k12,   k6,  0.0, -k12,   k6],
    [ 0.0,   k6,   k4,  0.0,  -k6,   k2],
    [-kAx,  0.0,  0.0,  kAx,  0.0,  0.0],
    [ 0.0, -k12,  -k6,  0.0,  k12,  -k6],
    [ 0.0,   k6,   k2,  0.0,  -k6,   k4]
  ];

  const T = [
    [ c,  s, 0.0, 0.0, 0.0, 0.0],
    [-s,  c, 0.0, 0.0, 0.0, 0.0],
    [0.0, 0.0, 1.0, 0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0,  c,   s, 0.0],
    [0.0, 0.0, 0.0, -s,   c, 0.0],
    [0.0, 0.0, 0.0, 0.0, 0.0, 1.0]
  ];

  const temp = Array.from({ length: 6 }, () => new Float64Array(6));
  const kGlob = Array.from({ length: 6 }, () => new Float64Array(6));

  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      let sum = 0.0;
      for (let m = 0; m < 6; m++) {
        sum += kLoc[i][m] * T[m][j];
      }
      temp[i][j] = sum;
    }
  }

  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      let sum = 0.0;
      for (let m = 0; m < 6; m++) {
        sum += T[m][i] * temp[m][j];
      }
      kGlob[i][j] = sum;
    }
  }

  return { kGlob, kLoc, T };
}

export function solveDirectStiffness(geom, Fy, Fz, panelMomentTop, panelMomentBot = null) {
  const { nNodes, totalPanels, panelY, nodes, members, sup1Idx, sup2Idx, sup3Idx, botElev } = geom;

  const nDOF3 = 3 * nNodes;
  const K = Array.from({ length: nDOF3 }, () => new Float64Array(nDOF3));
  const F = new Float64Array(nDOF3);

  for (let i = 0; i < nNodes; i++) {
    F[3 * i]     = Fy[i];
    F[3 * i + 1] = Fz[i];
    F[3 * i + 2] = 0.0;
  }

  // 1. ประกอบเมทริกซ์ความแกร่ง (3-DOF Continuous Frame สำหรับ Chords + 2-DOF Pinned Truss สำหรับ Web)
  for (const m of members) {
    const EA = 2040.0 * m.sec.A;
    const c = m.cos;
    const s = m.sin;
    const isChord = (m.group === 'TOP' || m.group === 'BOT');

    if (isChord) {
      const isRot90 = Math.abs((m.betaDeg || 0) - 90) < 1e-3;
      const I_cm4 = isRot90 ? (m.sec.Iy || 6000) : (m.sec.Ix || 20000);
      const EI_tm2 = (2040.0 * I_cm4) / 10000.0;

      const { kGlob } = computeFrameGlobalStiffness6x6(EA, EI_tm2, m.L, c, s);
      const d = [
        3 * m.n1, 3 * m.n1 + 1, 3 * m.n1 + 2,
        3 * m.n2, 3 * m.n2 + 1, 3 * m.n2 + 2
      ];

      for (let r = 0; r < 6; r++) {
        for (let col = 0; col < 6; col++) {
          K[d[r]][d[col]] += kGlob[r][col];
        }
      }
    } else {
      const kAx = EA / m.L;
      const cc = kAx * c * c;
      const cs = kAx * c * s;
      const ss = kAx * s * s;

      const d = [3 * m.n1, 3 * m.n1 + 1, 3 * m.n2, 3 * m.n2 + 1];
      const ke = [
        [ cc,  cs, -cc, -cs],
        [ cs,  ss, -cs, -ss],
        [-cc, -cs,  cc,  cs],
        [-cs, -ss,  cs,  ss]
      ];

      for (let r = 0; r < 4; r++) {
        for (let col = 0; col < 4; col++) {
          K[d[r]][d[col]] += ke[r][col];
        }
      }
    }
  }

  for (let i = 0; i < nNodes; i++) {
    const rotDof = 3 * i + 2;
    if (Math.abs(K[rotDof][rotDof]) < 1e-6) {
      K[rotDof][rotDof] = 1.0;
    }
  }

  const dofR1z = 3 * sup1Idx + 1;
  const dofR2z = 3 * sup2Idx + 1;
  const dofR3y = 3 * sup3Idx;
  const dofR3z = 3 * sup3Idx + 1;

  const fixedDOFs = new Set([dofR1z, dofR2z, dofR3y, dofR3z]);

  for (let i = 0; i < nNodes; i++) {
    if (nodes[i].inactive) {
      fixedDOFs.add(3 * i);
      fixedDOFs.add(3 * i + 1);
      fixedDOFs.add(3 * i + 2);
    }
  }

  const freeDOFs = [];
  for (let i = 0; i < nDOF3; i++) {
    if (!fixedDOFs.has(i)) freeDOFs.push(i);
  }

  const mFree = freeDOFs.length;
  const A = Array.from({ length: mFree }, () => new Float64Array(mFree));
  const b = new Float64Array(mFree);

  for (let i = 0; i < mFree; i++) {
    const gi = freeDOFs[i];
    b[i] = F[gi];
    for (let j = 0; j < mFree; j++) {
      A[i][j] = K[gi][freeDOFs[j]];
    }
  }

  // Gaussian Elimination with Partial Pivoting
  for (let k = 0; k < mFree; k++) {
    let maxRow = k;
    let maxVal = Math.abs(A[k][k]);
    for (let i = k + 1; i < mFree; i++) {
      if (Math.abs(A[i][k]) > maxVal) {
        maxVal = Math.abs(A[i][k]);
        maxRow = i;
      }
    }
    if (maxRow !== k) {
      const tmpRow = A[k]; A[k] = A[maxRow]; A[maxRow] = tmpRow;
      const tmpB = b[k]; b[k] = b[maxRow]; b[maxRow] = tmpB;
    }
    const pivot = A[k][k];
    if (Math.abs(pivot) < 1e-12) continue;
    for (let i = k + 1; i < mFree; i++) {
      const factor = A[i][k] / pivot;
      b[i] -= factor * b[k];
      for (let j = k; j < mFree; j++) {
        A[i][j] -= factor * A[k][j];
      }
    }
  }

  const xFree = new Float64Array(mFree);
  for (let i = mFree - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < mFree; j++) {
      sum -= A[i][j] * xFree[j];
    }
    const diagVal = Math.abs(A[i][i]) < 1e-12 ? 1e-12 : A[i][i];
    xFree[i] = sum / diagVal;
  }

  const U3 = new Float64Array(nDOF3);
  for (let i = 0; i < mFree; i++) {
    U3[freeDOFs[i]] = xFree[i];
  }

  for (let i = 0; i < nNodes; i++) {
    if (nodes[i].inactive && nodes[i].stationIdx !== undefined) {
      const bIdx = nodes[i].stationIdx;
      U3[3 * i]     = U3[3 * bIdx];
      U3[3 * i + 1] = U3[3 * bIdx + 1];
      U3[3 * i + 2] = U3[3 * bIdx + 2];
    }
  }

  const U = new Float64Array(2 * nNodes);
  const nodeRotations = new Float64Array(nNodes);
  for (let i = 0; i < nNodes; i++) {
    U[2 * i]         = U3[3 * i];
    U[2 * i + 1]     = U3[3 * i + 1];
    nodeRotations[i] = U3[3 * i + 2];
  }

  function getReaction(dof3) {
    let ku = 0.0;
    for (let j = 0; j < nDOF3; j++) ku += K[dof3][j] * U3[j];
    return ku - F[dof3];
  }

  const reactions = {
    R1z: getReaction(dofR1z),
    R2z: getReaction(dofR2z),
    R3y: getReaction(dofR3y),
    R3z: getReaction(dofR3z)
  };

  const memberForces = new Float64Array(members.length);
  const memberMoments = new Float64Array(members.length);

  for (let idx = 0; idx < members.length; idx++) {
    const m = members[idx];
    const EA = 2040.0 * m.sec.A;
    const kAx = EA / m.L;
    const du = (U3[3 * m.n2] - U3[3 * m.n1]) * m.cos + (U3[3 * m.n2 + 1] - U3[3 * m.n1 + 1]) * m.sin;
    memberForces[idx] = kAx * du;

    if (m.group === 'TOP' || m.group === 'BOT') {
      const isRot90 = Math.abs((m.betaDeg || 0) - 90) < 1e-3;
      const I_cm4 = isRot90 ? (m.sec.Iy || 6000) : (m.sec.Ix || 20000);
      const EI_tm2 = (2040.0 * I_cm4) / 10000.0;
      const { kLoc, T } = computeFrameGlobalStiffness6x6(EA, EI_tm2, m.L, m.cos, m.sin);

      const uGlob = [
        U3[3 * m.n1], U3[3 * m.n1 + 1], U3[3 * m.n1 + 2],
        U3[3 * m.n2], U3[3 * m.n2 + 1], U3[3 * m.n2 + 2]
      ];
      const uLoc = new Float64Array(6);
      for (let r = 0; r < 6; r++) {
        let sVal = 0.0;
        for (let col = 0; col < 6; col++) sVal += T[r][col] * uGlob[col];
        uLoc[r] = sVal;
      }

      let mI = 0.0;
      let mJ = 0.0;
      for (let col = 0; col < 6; col++) {
        mI += kLoc[2][col] * uLoc[col];
        mJ += kLoc[5][col] * uLoc[col];
      }
      memberMoments[idx] = Math.max(Math.abs(mI), Math.abs(mJ));
    }
  }

  const sfd = [];
  const bmd = new Float64Array(totalPanels + 1);

  for (let i = 0; i <= totalPanels; i++) {
    const ySec = panelY[i];
    let M = 0;
    let V_left = 0;
    let V_right = 0;

    for (let n = 0; n < nNodes; n++) {
      if (nodes[n].inactive) continue;
      const yn = nodes[n].y;
      const zn = nodes[n].z;
      let fz = Fz[n];
      let fy = Fy[n];
      if (n === sup1Idx) fz += reactions.R1z;
      if (n === sup2Idx) fz += reactions.R2z;
      if (n === sup3Idx) {
        fz += reactions.R3z;
        fy += reactions.R3y;
      }

      if (yn < ySec - 1e-6) {
        V_left += fz;
        V_right += fz;
        M += fz * (ySec - yn) + fy * (zn - botElev);
      } else if (Math.abs(yn - ySec) <= 1e-6) {
        V_right += fz;
      }
    }
    sfd.push({ y: ySec, vLeft: V_left, vRight: V_right });
    bmd[i] = M;
  }

  return {
    U,
    U3,
    nodeRotations,
    reactions,
    memberForces,
    memberMoments,
    sfd,
    bmd,
    Fy,
    Fz,
    panelMomentTop,
    panelMomentBot
  };
}
