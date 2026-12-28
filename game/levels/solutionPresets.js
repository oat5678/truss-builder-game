/*************************************************************************
 * game/levels/solutionPresets.js
 * แนวทางเฉลย 4 รูปแบบโครงถัก (ผ่านการตรวจสอบ FEA จริงครบทุกด่าน L1–L4)
 * ปลดล็อกเมื่อผู้เล่นทดสอบไม่ผ่านครบ 5 ครั้ง หรือผ่านด่านแล้ว
 *************************************************************************/

import { DEFAULT_LOADS, DEFAULT_SECTIONS } from '../../src/config.js';
import { buildGeometry, createCustomLayoutFromDirs } from '../../src/geometry.js';
import { LOCKED_BRACING, LOCKED_GEOMETRY, cloneCustomLayout } from '../engine/gameFeaBridge.js';

export const SOLUTION_UNLOCK_THRESHOLD = 5;

const PRATT_DIRS = [
  '\\', '\\', '\\', '\\', '/', '/', '/', '/',
  '\\', '\\', '/', '/', '/', '/', '/', '/',
  '\\', '\\', '\\', '\\', '\\', '\\', '\\', '/'
];

const WARREN_DIRS = buildGeometry(
  LOCKED_GEOMETRY,
  'warren',
  DEFAULT_SECTIONS,
  LOCKED_BRACING,
  null,
  null,
  DEFAULT_LOADS
).diagDirs;

const WARREN_INV_DIRS = buildGeometry(
  LOCKED_GEOMETRY,
  'warren_inv',
  DEFAULT_SECTIONS,
  LOCKED_BRACING,
  null,
  null,
  DEFAULT_LOADS
).diagDirs;

const HYBRID_V_DIRS = [...PRATT_DIRS];
HYBRID_V_DIRS[15] = '\\';
HYBRID_V_DIRS[16] = '/';

function makeSmartGrades(includeSupportVert = true) {
  const grades = {};
  for (let p = 12; p <= 20; p++) {
    grades[`BC-${p}`] = 'reinforced';
    grades[`TC-${p}`] = 'reinforced';
  }
  if (includeSupportVert) {
    grades['V-16'] = 'reinforced';
  }
  for (let p = 15; p <= 18; p++) {
    grades[`D-${p}`] = 'reinforced';
  }
  return grades;
}

export const SOLUTION_PRESETS = [
  {
    id: 'pratt',
    name: 'Optimal Pratt',
    badge: 'D16 / D17 \\ (จั่วบน T16)',
    summary: 'จัดเส้นทแยงให้รับแรงดึงเป็นหลักภายใต้น้ำหนักกด (LC1)',
    pros: [
      'เส้นทแยงรับแรงดึงเป็นหลัก ลดความเสี่ยงการโก่งเดาะในเส้นทแยง',
      'พฤติกรรมแรงดึง-อัดชัดเจน เข้าใจง่ายที่สุดในการออกแบบ'
    ],
    cons: [
      'แรงดึงคู่ที่ยอด T16 กดเสาตั้ง V-16 หนักเกือบ 200 t (ต้องเสริม H-400)',
      'ขื่อล่าง BC-16 รับแรงอัดสูงกว่าแบบค้ำล่าง V-Support'
    ],
    buildDesign() {
      return {
        customLayout: cloneCustomLayout(createCustomLayoutFromDirs(PRATT_DIRS, 24, false)),
        memberGrades: makeSmartGrades(true)
      };
    }
  },
  {
    id: 'warren',
    name: 'Warren มาตรฐาน',
    badge: 'D16 / D17 \\ (สลับฟันปลา)',
    summary: 'สลับทิศ \\ / \\ / โดยจุดเสา R3 ยังชนยอดจั่วบน T16',
    pros: [
      'เส้นทแยงสลับดึง-อัด ทำให้เสาตั้งกลางช่วงแทบไม่มีแรง (ต่อยอดลดน้ำหนักได้)',
      'ระยะแอ่นปลายยื่นน้อยกว่า Pratt เล็กน้อย'
    ],
    cons: [
      'เหนือเสา R3 เส้นทแยง D-16 / D-17 รับแรงดึงคู่ จึงกดเสาตั้ง V-16 (~195 t) หนักมาก',
      'ขื่อล่าง BC-16 ยังรับแรงอัดสูง ต้องเสริม H-400 ทั้ง V-16 และ BC-16'
    ],
    buildDesign() {
      return {
        customLayout: cloneCustomLayout(createCustomLayoutFromDirs(WARREN_DIRS, 24, false)),
        memberGrades: makeSmartGrades(true)
      };
    }
  },
  {
    id: 'warren_inv',
    name: 'Warren กลับด้าน',
    badge: 'D16 \\ D17 / (ค้ำล่าง V-Support)',
    summary: 'สลับทิศ / \\ / \\ ให้เส้นทแยงพุ่งลงค้ำจุดรองรับ B16 ที่เสา R3 โดยตรง',
    pros: [
      'ลดแรงอัดเสาตั้ง V-16 ลงกว่า 68% (คงเป็น H-300 ได้ ประหยัดงบที่สุด)',
      'ลดแรงอัดขื่อล่าง BC-16 ลง ~20% เมื่อเทียบกับ Pratt/Warren มาตรฐาน'
    ],
    cons: [
      'เส้นทแยงประชิดเสา D-16 / D-17 เปลี่ยนมารับแรงอัดสูง (เสี่ยงโก่งเดาะหากใช้เหล็กเล็ก)',
      'แรงย้ายไปเพิ่มที่ขื่อบน TC-16 (ในด่านลมยก LC3 ขื่อบนรับแรงอัดสูงกว่าแบบ Pratt)'
    ],
    buildDesign() {
      return {
        customLayout: cloneCustomLayout(createCustomLayoutFromDirs(WARREN_INV_DIRS, 24, false)),
        memberGrades: makeSmartGrades(false)
      };
    }
  },
  {
    id: 'hybrid_v',
    name: 'Hybrid (Pratt + V-Support)',
    badge: 'D16 \\ D17 / เฉพาะเสา R3',
    summary: 'ใช้ Pratt ช่วงทั่วไป แต่พลิกเฉพาะ D-16 / D-17 ให้ค้ำล่างเข้าเสา R3',
    pros: [
      'ได้ทั้งข้อดีลดแรงอัดเสาตั้ง V-16 (~59 t) และประหยัดงบ (คง V-16 เป็น H-300)',
      'รับลมยกตัว (L3) และแผ่นดินไหว (L4) ได้สมดุลดีที่สุดใน 4 รูปแบบ'
    ],
    cons: [
      'เส้นทแยง D-16 / D-17 รับแรงอัดแทนแรงดึง (ต้องระวัง Buckling และใช้ H-400)',
      'ขื่อบน TC-16 รับแรงสูงขึ้นกว่า Pratt เล็กน้อย'
    ],
    buildDesign() {
      return {
        customLayout: cloneCustomLayout(createCustomLayoutFromDirs(HYBRID_V_DIRS, 24, false)),
        memberGrades: makeSmartGrades(false)
      };
    }
  }
];

export function getSolutionPresetById(id) {
  return SOLUTION_PRESETS.find((p) => p.id === id) || null;
}
