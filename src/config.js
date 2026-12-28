/*************************************************************************
 * src/config.js
 * ฐานข้อมูลหน้าตัดเหล็ก H-Beam (SM520) พร้อมมิติ 3D Extrude และค่าเริ่มต้นโครงการ
 * - อัปเดตช่วงยื่นใหม่ 21.00 ม. แบ่ง 8 ช่อง (2.625 ม./ช่อง) ความยาวรวม 67.00 ม.
 * - รางน้ำฝน 4 จุด (0.60×0.40 ม.) ระยะจากริมตัวยื่น 2.0 + 5.5 + 5.5 + 5.5 ม.
 *   รองรับทั้งโหมด Uniform Load เฉลี่ยตลอดช่วงยื่น (ค่าเริ่มต้น) และ Point Load 4 จุด
 * - คงช่องโหลดปลายยื่น (รางน้ำตัวที่ 5 / ป้ายไฟ) และ Catwalk รวมใน Bot SDL / Bot LL
 * - อัปเดตสเปกเสาหลัก R3 เป็นเสาคอมโพสิต 6 เหลี่ยม HEX-CFT 1.65×1.50 ม. (2×H-900×300 SM520)
 * - รองรับ Hybrid Catalog: เก็บ 6 หน้าตัดหลักเป็น Fallback/Default และผสานหน้าตัด SYS 77 ขนาดจาก Supabase
 *************************************************************************/

export const E_MODULUS = 2040000; // ksc (kg/cm^2)
export const FY_SM520 = 3600;     // ksc

export const DEFAULT_COLUMN_SPEC = 'HEX-CFT 1.65x1.50m (2xH-900x300 SM520)';

// หน้าตัดหลักเริ่มต้น 6 เบอร์ (Offline Fallback & Verified Benchmark)
// มิติ H, B, tw, tf, r หน่วยเป็น มม. (mm) | A (cm^2), Ix/Iy (cm^4), Zx/Zy (cm^3), rx/ry (cm), w (kg/m)
const CORE_H_SECTIONS = {
  'H-200x200x8x12': {
    name: 'H-200x200x8x12',
    H: 200, B: 200, tw: 8, tf: 12, r: 13,
    A: 63.53, Ix: 4720, Iy: 1600, Zx: 513, Zy: 243, Sx: 472, Sy: 160, rx: 8.62, ry: 5.02, w: 49.9,
    nominalSize: '200x200', profileType: 'H-BEAM', isSpecialOrder: false, isValueSeries: false, sortOrder: 120, isCoreDefault: true
  },
  'H-250x250x9x14': {
    name: 'H-250x250x9x14',
    H: 250, B: 250, tw: 9, tf: 14, r: 16,
    A: 92.18, Ix: 10800, Iy: 3650, Zx: 960, Zy: 442, Sx: 867, Sy: 292, rx: 10.80, ry: 6.29, w: 72.4,
    nominalSize: '250x250', profileType: 'H-BEAM', isSpecialOrder: false, isValueSeries: false, sortOrder: 200, isCoreDefault: true
  },
  'H-300x300x10x15': {
    name: 'H-300x300x10x15',
    H: 300, B: 300, tw: 10, tf: 15, r: 18,
    A: 119.80, Ix: 20400, Iy: 6750, Zx: 1500, Zy: 681, Sx: 1360, Sy: 450, rx: 13.10, ry: 7.51, w: 94.0,
    nominalSize: '300x300', profileType: 'H-BEAM', isSpecialOrder: false, isValueSeries: false, sortOrder: 280, isCoreDefault: true
  },
  'H-350x350x12x19': {
    name: 'H-350x350x12x19',
    H: 350, B: 350, tw: 12, tf: 19, r: 20,
    A: 173.90, Ix: 40300, Iy: 13600, Zx: 2550, Zy: 1170, Sx: 2300, Sy: 776, rx: 15.20, ry: 8.84, w: 137.0,
    nominalSize: '350x350', profileType: 'H-BEAM', isSpecialOrder: false, isValueSeries: false, sortOrder: 390, isCoreDefault: true
  },
  'H-400x400x13x21': {
    name: 'H-400x400x13x21',
    H: 400, B: 400, tw: 13, tf: 21, r: 22,
    A: 218.70, Ix: 66600, Iy: 22400, Zx: 3670, Zy: 1690, Sx: 3330, Sy: 1120, rx: 17.50, ry: 10.10, w: 172.0,
    nominalSize: '400x400', profileType: 'H-BEAM', isSpecialOrder: false, isValueSeries: false, sortOrder: 480, isCoreDefault: true
  },
  'H-400x400x18x28': {
    name: 'H-400x400x18x28',
    H: 400, B: 400, tw: 18, tf: 28, r: 22,
    A: 295.40, Ix: 88300, Iy: 29900, Zx: 4950, Zy: 2260, Sx: 4480, Sy: 1530, rx: 17.30, ry: 10.10, w: 232.0,
    nominalSize: '400x400', profileType: 'H-BEAM', isSpecialOrder: false, isValueSeries: true, sortOrder: 500, isCoreDefault: true
  }
};

// Mutable Catalog Object ใช้ร่วมกันทั้ง FEA, Capacity, 3D Viewer, Exporter และ Dropdown
export const H_SECTIONS = Object.fromEntries(
  Object.entries(CORE_H_SECTIONS).map(([k, v]) => [k, { ...v }])
);

/**
 * ผสานข้อมูลหน้าตัดเหล็กจากตาราง Supabase (steel_sections_sys) เข้าสู่ H_SECTIONS
 * @param {Array<Object>} rows แถวข้อมูลจาก Supabase
 * @param {{ preserveCore?: boolean }} options preserveCore=true คงค่าตัวเลขของ 6 เบอร์หลักไว้ตรงกับ Benchmark เดิม
 * @returns {number} จำนวนหน้าตัดที่เพิ่ม/อัปเดตสำเร็จ
 */
export function mergeSysSectionsIntoCatalog(rows = [], { preserveCore = true } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  let count = 0;

  for (const row of rows) {
    if (!row || !row.section_code) continue;
    const code = String(row.section_code).trim();
    if (!code) continue;

    const H = Number(row.h_mm);
    const B = Number(row.b_mm);
    const tw = Number(row.tw_mm);
    const tf = Number(row.tf_mm);
    const r = Number(row.r_mm) || 0;
    const A = Number(row.area_cm2);
    const Ix = Number(row.ix_cm4);
    const Iy = Number(row.iy_cm4);
    const rx = Number(row.rx_cm);
    const ry = Number(row.ry_cm);
    const w = Number(row.weight_kg_m);
    const Sx = Number(row.sx_cm3);
    const Sy = Number(row.sy_cm3);
    const Zx = Number(row.zx_plastic_cm3) || (Number.isFinite(Sx) && Sx > 0 ? Number((Sx * 1.12).toFixed(1)) : 0);
    const Zy = Number(row.zy_plastic_cm3) || (Number.isFinite(Sy) && Sy > 0 ? Number((Sy * 1.50).toFixed(1)) : 0);

    if (!Number.isFinite(A) || A <= 0 || !Number.isFinite(Ix) || Ix <= 0) continue;

    const isCore = Object.prototype.hasOwnProperty.call(CORE_H_SECTIONS, code);
    if (isCore && preserveCore) {
      H_SECTIONS[code] = {
        ...CORE_H_SECTIONS[code],
        r: r || CORE_H_SECTIONS[code].r,
        nominalSize: row.nominal_size || CORE_H_SECTIONS[code].nominalSize,
        profileType: row.profile_type || 'H-BEAM',
        isSpecialOrder: Boolean(row.is_special_order),
        isValueSeries: Boolean(row.is_value_series),
        sortOrder: Number(row.sort_order) || CORE_H_SECTIONS[code].sortOrder,
        isCoreDefault: true
      };
    } else {
      H_SECTIONS[code] = {
        name: code,
        H, B, tw, tf, r,
        A, Ix, Iy, Zx, Zy,
        Sx: Number.isFinite(Sx) && Sx > 0 ? Sx : undefined,
        Sy: Number.isFinite(Sy) && Sy > 0 ? Sy : undefined,
        rx, ry, w,
        nominalSize: row.nominal_size || `${Math.round(H)}x${Math.round(B)}`,
        profileType: row.profile_type || 'H-BEAM',
        isSpecialOrder: Boolean(row.is_special_order),
        isValueSeries: Boolean(row.is_value_series),
        sortOrder: Number(row.sort_order) || 999,
        isCoreDefault: isCore
      };
    }
    count++;
  }
  return count;
}

/**
 * คืนรายการหน้าตัดทั้งหมดเรียงตามลำดับ Catalog SYS (sortOrder -> น้ำหนัก)
 */
export function getOrderedSectionList() {
  return Object.values(H_SECTIONS).sort((a, b) => {
    const orderDiff = (a.sortOrder || 999) - (b.sortOrder || 999);
    if (orderDiff !== 0) return orderDiff;
    return (a.w || 0) - (b.w || 0);
  });
}

/**
 * รีเซ็ต H_SECTIONS กลับเป็น 6 เบอร์หลัก (สำหรับ Unit Tests)
 */
export function resetSectionsCatalogToDefaults() {
  for (const key of Object.keys(H_SECTIONS)) {
    delete H_SECTIONS[key];
  }
  for (const [k, v] of Object.entries(CORE_H_SECTIONS)) {
    H_SECTIONS[k] = { ...v };
  }
}

export const DEFAULT_GEOMETRY = {
  span1: 24.0,
  span2: 22.0,
  span3: 21.0,           // อัปเดตช่วงยื่นใหม่ 21.00 ม. (21.00 / 8 = 2.625 ม./ช่อง, รวมความยาว 67.00 ม.)
  panels1: 8,
  panels2: 8,
  panels3: 8,
  depthLeft: 2.50,
  depthMid: 3.28,        // ค่าเริ่มต้นลาดเอียงเป็นเส้นตรงระหว่างเสาซ้าย (2.50m) กับเสาหลัก R3 (4.00m)
  autoDepthMid: true,    // คำนวณความลึกเสากลางให้อยู่ในแนวเส้นตรงระหว่างเสาซ้าย-เสาหลักอัตโนมัติ
  depthCol: 4.00,
  depthTip: 0.50,
  botElev: 17.00,
  // รูปแบบปลายยื่น: 'merged' (รวบปลายแหลมเรียงเส้นตรง), 'flip_up' (ค้ำจุดบน /), 'standard' (มาตรฐานเดิม \)
  tipDetail: 'merged'
};

// ชุดหน้าตัดเริ่มต้นแบบแข็งแกร่งสูงสุด (Heavy-Duty) รองรับการรวมโครงสร้าง 3D และแรงแผ่นดินไหวใน SAP2000
export const DEFAULT_SECTIONS = {
  secChord1: 'H-400x400x13x21',
  secChord2: 'H-400x400x18x28',
  secChord3: 'H-350x350x12x19',
  secSupVert: 'H-400x400x13x21',
  secDiagShear: 'H-350x350x12x19',
  secWebTyp: 'H-300x300x10x15',
  secWebTip: 'H-250x250x9x14'
};

export const DEFAULT_BRACING = {
  topBracePanels: 2,     // ระยะค้ำยัน Top Chord (2 = ค้ำทุก 2 ช่องตามแนว Top Member ของ Sub-Truss, หรือกรอกทศนิยมเช่น 0.44 สำหรับแป @1.20m)
  botBracePanels: 2,     // Sub-Truss ค้ำยัน Bottom Chord ช่วงเว้นช่วง (ทุกๆ 2 ช่องแผง)
  chordFlexFactor: 1.00, // ค่าเริ่มต้น 1.00 (เพราะคิดโมเมนต์จริงจาก 3-DOF Frame + แป ตาม AISC H1-1 แล้ว)
  chordBetaDeg: 0,       // มุมหมุน Local Axis ของ Chords (0° = เอวตั้งในระนาบ, 90° = เอวนอน/ปีกขนานระนาบ)
  webBetaDeg: 0          // มุมหมุน Local Axis ของ Web Verticals & Diagonals (0° หรือ 90°)
};

export const DEFAULT_LOADS = {
  baySpacing: 12.0,      // ระยะเรียงโครง Bay Spacing (m)
  // ระบบคำนวณน้ำหนักโครงเหล็ก (Self-Weight) จาก BOQ จริง + ค่าเผื่อแยก 2 ช่อง
  swAutoMode: true,      // true = คำนวณอัตโนมัติ (Main Truss จริง + % จุดต่อ + ksm เหล็กประกอบ/อื่นๆ)
  swConnPct: 10.0,       // ช่องที่ 1: เผื่อน้ำหนักจุดต่อ Gusset Plate & Bolts (% ของ Main Truss จริง)
  swExtraKsm: 15.0,      // ช่องที่ 2: เผื่อ Sub-Truss, Bracing & โหลดเหล็กประกอบอื่นๆ ที่มองไม่เห็น (ksm)
  swKsm: 70.0,           // ค่า SW รวมกรณีสลับเป็นโหมดกำหนดเอง (Manual Override, ksm)
  // ช่วงที่ 1: ช่วงริมซ้าย (Span 1)
  s1TopSdl: 80.0,
  s1TopLl: 50.0,
  s1BotSdl: 100.0,
  s1BotLl: 50.0,
  // ช่วงที่ 2: ช่วงกลาง (Span 2)
  s2TopSdl: 80.0,
  s2TopLl: 50.0,
  s2BotSdl: 100.0,
  s2BotLl: 50.0,
  // ช่วงที่ 3: ช่วงยื่นขวา (Span 3 Cantilever — โหลด Catwalk กรอกรวมใน Bot SDL / Bot LL)
  s3TopSdl: 80.0,
  s3TopLl: 50.0,
  s3BotSdl: 50.0,
  s3BotLl: 0.0,
  // รางน้ำฝน 4 จุด กว้าง 0.60 × ลึก 0.40 ม. ตำแหน่งจากริมตัวยื่น 2.0 + 5.5 + 5.5 + 5.5 ม.
  gutterLoadMode: 'uniform', // 'uniform' (เกลี่ยสม่ำเสมอตลอดช่วงยื่น 21 ม.) | 'point' (ลงเป็นจุด 4 ตำแหน่ง)
  gutterCount: 4,            // จำนวนรางน้ำในช่วงยื่น (ค่าเริ่มต้น 4 แถว)
  gutterWidth: 0.60,         // ความกว้างรางน้ำ (ม.)
  gutterDepth: 0.40,         // ความลึกรางน้ำ (ม.)
  gutterTipOffset: 2.00,     // ระยะรางน้ำตัวนอกสุดวัดจากริมปลายยื่น (ม.)
  gutterSpacing: 5.50,       // ระยะห่างระหว่างรางน้ำแต่ละแถว (ม.)
  gutterDl: 0.60,            // น้ำหนักรางน้ำเปล่าต่อจุด (ตัน/ราง @ Bay 12m)
  gutterLl: 2.88,            // น้ำหนักน้ำฝนเต็มรางต่อจุด = 0.60×0.40×1.0×12.0 = 2.88 ตัน/ราง
  // โหลดพิเศษที่ปลายสุดช่วงยื่น (กรณีมีรางน้ำตัวที่ 5 / ป้ายไฟ / Fascia, ตัน/โครง)
  tipSignDl: 0.00,           // น้ำหนักคงที่ปลายยื่น (ตัน/โครง)
  tipSignLl: 0.00,           // น้ำหนักจร/น้ำฝนปลายยื่น (ตัน/โครง)
  // แรงลมและแผ่นดินไหว
  wlUpInKsm: 135.0,          // แรงลมยกตัวช่วงใน (ksm) -> 1.62 t/m @ Bay 12m
  wlUpOutKsm: 200.0,         // แรงลมยกตัวช่วงยื่น (ksm) -> 2.40 t/m @ Bay 12m
  wlUnbInKsm: 90.0,          // แรงลมไม่สมดุลยกช่วงใน (ksm) -> +1.08 t/m
  wlUnbOutKsm: -60.0,        // แรงลมไม่สมดุลกดช่วงยื่น (ksm) -> -0.72 t/m
  eqEhRatio: 0.35,           // สัมประสิทธิ์แรงแผ่นดินไหวแนวราบ Eh (x DL)
  eqEvRatio: 0.16            // สัมประสิทธิ์แรงแผ่นดินไหวแนวดิ่ง Ev = 0.2*SDS (x DL)
};

export const LOAD_CASE_INFO = {
  ENV:        'Envelope: ค่าวิกฤตสูงสุดจากสมการรวมแรง Ultimate ทุกกรณี (Case 1 ถึง Case 8)',
  LC1:        'Case 1: U = 1.4 DL + 1.7 LL (แรงดิ่งเต็มพื้นที่ทุกช่วง + รางน้ำฝนช่วงยื่น 4 แถว)',
  LC6:        'Case 6 (Pattern Uplift R2): ช่วงใน (1&2) = 0.9 DL | ช่วงยื่น (3) = 1.4 DL + 1.7 LL (เช็กแรงดึงถอนเสากลาง R2 สูงสุด)',
  LC7:        'Case 7 (Pattern Span 1&3): ช่วงริมซ้าย & ช่วงยื่น = 1.4 DL + 1.7 LL | ช่วงกลาง = 1.0 DL (เช็กโมเมนต์บวกช่วงริมซ้าย)',
  LC8:        'Case 8 (Pattern Span 1&2): ช่วงใน (1&2) = 1.4 DL + 1.7 LL | ช่วงยื่น = 0.9 DL (เช็กแรงกดเสากลาง R2 & โมเมนต์บวกช่วงกลาง)',
  LC2:        'Case 2: U = 0.75(1.4 DL + 1.7 LL) + 1.6 WL_unbal (ลมไม่สมดุลกดปลายยื่น)',
  LC3:        'Case 3: U = 0.9 DL + 1.6 WL_uplift (แรงลมยกตัวสูงสุด ดัดกลับทิศ Stress Reversal)',
  LC4:        'Case 4: U = 0.75(1.4 DL + 1.7 LL) + 1.0 Eh + Ev (แรงแผ่นดินไหว โซน 3 +Ev กดลง)',
  LC5:        'Case 5: U = 0.9 DL + 1.0 Eh - Ev (แรงแผ่นดินไหว โซน 3 -Ev ดึงขึ้น)',
  SRV:        'Service 1 (GL): 1.0 DL + 1.0 LL (ตรวจสอบระยะแอ่นตัวแนวดิ่งปลายยื่นเทียบเกณฑ์ L/180)',
  SRV_W_DOWN: 'Service 2 (Wind Down): 1.0 DL + 0.75 LL + 0.75 WL_unbal (กลางยก+ลมกดปลาย เช็กระยะแอ่นลงวิกฤตเทียบ L/180)',
  SRV_W_UP:   'Service 3 (Wind Uplift): 1.0 DL + 1.0 WL_uplift (เช็กแรงลมดูดยกตัวปลายยื่นและระยะกระพือ Swing)',
  SRV_DL:     'Service Dead Load: 1.0 DL (สำหรับคำนวณค่าดัดโค้งเผื่อ Pre-Camber)',
  DL:         'Unfactored DL: น้ำหนักบรรทุกคงที่รวม (SW โครงเหล็กจริง+เผื่อ + SDL 3 ช่วง/Catwalk + รางน้ำเปล่า)',
  LL:         'Unfactored LL: น้ำหนักบรรทุกจรรวม (LL 3 ช่วง/Catwalk + น้ำฝนเต็มรางช่วงยื่น)',
  WL_UP:      'Unfactored WL_uplift: แรงลมยกตัวสูงสุดตาม มยผ. 1311-50',
  EQ:         'Unfactored E: แรงแผ่นดินไหว (โซน 3 — พื้นที่เสี่ยงภัยแผ่นดินไหว, SDS = 0.80g, Eh = 0.35 DL, Ev = ±0.16 DL)'
};
