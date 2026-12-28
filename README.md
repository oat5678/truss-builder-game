# 🏗️ Long-Span Cantilever Truss Challenge

เว็บเกมวิศวกรรมโครงสร้างแบบ Interactive ที่ขับเคลื่อนด้วย **3-DOF Hybrid Frame-Truss Direct Stiffness FEA** และตรวจสอบกำลังเหล็กตามมาตรฐาน **AISC 360-16 (LRFD)** จริงทุกชิ้นส่วน — พัฒนาด้วย **Vite 5 + Vanilla JS (ES Modules) + Interactive SVG Blueprint** พร้อมตารางอันดับ Top 10 ผ่าน **Supabase** (ไม่ต้อง Login)

🌐 **Live Demo:** https://truss-builder-game.vercel.app/

---

## จุดเด่นของเกม (Key Features)

### 1. ฟิสิกส์และวิศวกรรมโครงสร้างจริง 100% (`src/`)
- **รูปทรงโครงถักจากไฟล์ CAD ต้นทาง:** ความยาวรวม `67.00 ม.` (`24 + 22 + 21 ม.`, `24 ช่อง`, ปลายยื่น `21.00 ม.` ตัดปลาย `0.50 ม.` แบบ `flip_up`) ถอดพิกัดจริง 50 จุดต่อ (`B0–B24`, `T0–T24`) จาก `input/Cantilever-Truss-custom-2D-SingleLine.dxf`
- **3-DOF Hybrid Frame-Truss Solver (`src/fea.js`):** จำลองขื่อบน-ล่างเป็นคานต่อเนื่อง (`[UY, UZ, RX]`) และชิ้นส่วนถัก (Verticals / Diagonals) เป็น Pin-Ended พร้อมเช็กสมดุลแรง `ΣFz = 0`, `ΣFy = 0`
- **ตรวจสอบกำลังตาม AISC 360-16 LRFD (`src/capacity.js`):** เหล็ก SM520 (`Fy = 360 MPa`, `E = 204,000 MPa`), แรงดึง-แรงอัด, การโก่งเดาะใน/นอกระนาบ (`Lx / Ly`), LTB และสมการปฏิสัมพันธ์ **PMM (H1-1a / H1-1b)** แสดงผลทศนิยม 2 ตำแหน่งไม่ปัดข้ามเส้น `100.00%`
- **Sub-Truss ค้ำยันนอกระนาบทุก 2 ช่อง:** ล็อก `topBracePanels = 2`, `botBracePanels = 2` (`Ly = 2 × Lpanel`) และซัพพอร์ต `R1 Roller (0m)`, `R2 Roller (24m)`, `R3 Pinned (46m)`
- **คำนวณน้ำหนักเหล็กจริง (Self-Weight) สดทุกครั้งที่แก้แบบ:** เลือกเกรดรายชิ้นส่วนได้ระหว่าง Standard `H-300x300x10x15` (`10 cr/m`) และ Reinforced `H-400x400x18x28` (`25 cr/m`)

### 2. โครงสร้างภารกิจ 5 ด่าน & เครื่องมือออกแบบ (`game/`)
| ด่าน | ชื่อภารกิจ | Load Case (Strength) | เกณฑ์แอ่นตัว (`≤ 116.7 mm`) | งบประมาณสูงสุด |
| :---: | :--- | :--- | :---: | ---: |
| **L1** | The Cantilever | `LC1` (`1.4DL + 1.7LL`) | `SRV` (L/180) | `4,350 cr` |
| **L2** | Monsoon Gutters | `LC1` + รางน้ำฝน 4 แถว (`2.88 t/ราง`) | `SRV` (L/180) | `4,500 cr` |
| **L3** | Typhoon Uplift | `LC3` (`0.9DL + 1.6WL↑`) | `SRV_W_UP` | `4,400 cr` |
| **L4.1** | Seismic Downburst | `LC4` (`Eh + Ev↓`) → เสา Pinned `R3` | `SRV` (L/180) | `4,450 cr` |
| **L4.2** | Seismic Uplift Shock | `LC5` (`Eh - Ev↑`) → เสา Pinned `R3` | `LC5` | `4,450 cr` |

- **เครื่องมือออกแบบครบชุด:** `[1] H-300 (สีฟ้า)`, `[2] H-400 (สีม่วง)`, `[3] Flip Diagonal (\ ↔ /)`, `[4] Remove` (วาดเส้นทแยงข้ามช่องได้สูงสุด 4 ช่องแผง), `Load Default`, `Heavy`, `Undo (Ctrl+Z)` และ `Reset`
- **Live Load Test (0% → 100%):** แสดงสีตาม DCR จริง — เขียว (`0–74%`), เหลือง (`75–99%`), แดง (`>100%`) พร้อมเส้นแอ่นตัว (Deformed Shape) ตรงกับเคส Serviceability ในตารางขวา และแสดงค่า Ultimate เมื่อชี้เมาส์
- **คู่มือวิศวกร & แนวทางเฉลย 4 รูปแบบ:** `Engineer Notes` 8 หัวข้อ (รวมข้อจำกัด `Local β = 0°` และสัดส่วนความลึกภาพ `~2.7×`) + เฉลยเปรียบเทียบ 4 รูปแบบ (`Optimal Pratt`, `Warren`, `Warren กลับด้าน`, `Hybrid V-Support`) ที่ปลดล็อกเมื่อทดสอบไม่ผ่านครบ 5 ครั้งหรือผ่านด่านแล้ว
- **Top 10 Leaderboard (No-Login):** กรอกชื่อผู้เล่นเพื่อเก็บงบประมาณรวมที่ถูกที่สุดครบ 5 ด่าน ตัดชื่อซ้ำอัตโนมัติ (1 ชื่อ = 1 อันดับดีที่สุด) เชื่อมต่อ **Supabase REST API** พร้อมระบบสำรอง `localStorage` เมื่อออฟไลน์

---

## Multi-Agent / Role-Based Workflow (`docs/handoff/`)

โปรเจกต์นี้จัดโครงสร้างการพัฒนาและส่งมอบงานแบบ **4 Roles + Handoff Artifacts** ตามกติกาใน `.agents/rules/workflow.md`:
1. **Role 1 — CAD Geometry Extractor:** ถอดพิกัด 50 Nodes จาก `input/Cantilever-Truss-custom-2D-SingleLine.dxf` → `docs/handoff/01_geometry_spec.json`
2. **Role 2 — Structural FEA Engineer:** พัฒนาและล็อก Core FEA Engine ใน `src/` + Unit Tests → `docs/handoff/02_fea_contract.md`
3. **Role 3 — Game Designer & UI Engineer:** พัฒนาเกม Dark Blueprint, 5 ด่าน, เฉลย 4 แนวทาง และ Leaderboard ใน `game/` → `docs/handoff/03_ui_wireframe_spec.md`
4. **Role 4 — Structural & Browser QA:** ทดสอบ `npm test` (46/46), `npm run build` และตรวจหน้าเว็บจริง → `docs/handoff/04_qa_report.md`

---

## การติดตั้งและใช้งาน (Getting Started)

```bash
npm install
npm run dev            # เปิดเซิร์ฟเวอร์พัฒนาที่ http://localhost:5173/
npm test               # รันชุดทดสอบ Unit Test ทั้งหมด (4 ไฟล์ / 46 tests)
npm run test:coverage  # รันทดสอบพร้อมรายงาน Code Coverage
npm run build          # บิลด์ไฟล์ Production ลงโฟลเดอร์ dist/
```

### ตั้งค่า Supabase Leaderboard (ไม่บังคับ)
หากไม่ตั้งค่า ระบบจะสลับไปเก็บสถิติใน `localStorage` ของเบราว์เซอร์อัตโนมัติ หากต้องการเปิดตารางอันดับออนไลน์:
1. รันไฟล์ SQL [`supabase/leaderboard_schema.sql`](supabase/leaderboard_schema.sql) ใน Supabase SQL Editor (สร้างตาราง `public.truss_leaderboard` พร้อมเปิด RLS)
2. สร้างไฟล์ `.env` ที่ root ของโปรเจกต์ (ไฟล์ `.env` ถูก ignore ไม่ขึ้น Git):
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

---

## โครงสร้างโปรเจกต์ (Project Structure)

```text
truss-builder-game/
├── .agents/rules/workflow.md          # กฎกลางการทำงานแบบ Multi-Agent 4 Roles
├── docs/handoff/                      # เอกสาร Handoff Artifacts (01–04)
│   ├── 01_geometry_spec.json
│   ├── 02_fea_contract.md
│   ├── 03_ui_wireframe_spec.md
│   └── 04_qa_report.md
├── input/
│   ├── Cantilever-Truss-custom-2D-SingleLine.dxf
│   └── README.md
├── src/                               # Core FEA Engine (Locked — 3-DOF + AISC 360-16)
│   ├── config.js
│   ├── geometry.js
│   ├── loads.js
│   ├── fea.js
│   └── capacity.js
├── game/                              # Game Engine Bridge, Levels, Canvas, UI & Leaderboard
│   ├── engine/gameFeaBridge.js
│   ├── levels/
│   │   ├── levels.js
│   │   └── solutionPresets.js
│   ├── renderer/
│   │   ├── svgCanvas.js
│   │   └── loadTestAnimator.js
│   ├── services/leaderboardService.js
│   ├── state/gameStore.js
│   ├── styles/blueprint.css
│   ├── ui/
│   │   ├── fieldLogPanel.js
│   │   ├── instrumentsPanel.js
│   │   ├── missionPanel.js
│   │   ├── toolboxPanel.js
│   │   └── welcomeLeaderboardModal.js
│   └── main.js
├── supabase/
│   └── leaderboard_schema.sql         # SQL Schema + RLS Policies สำหรับ Top 10
├── tests/                             # Vitest Suite (46/46 passing)
│   ├── loads_and_bounds.test.js
│   ├── capacity_aisc.test.js
│   ├── fea_and_geometry.test.js
│   └── game_bridge.test.js
├── index.html
├── package.json
└── vite.config.js
```

---

> ⚠️ **ข้อควรทราบ (Educational Simulation Only):** เว็บแอปพลิเคชันนี้จัดทำขึ้นเป็นเกมและสื่อจำลองเพื่อการเรียนรู้พฤติกรรมโครงสร้างเท่านั้น ค่าคงที่ ราคา สัดส่วนภาพแสดงผล และสมมติฐานการคำนวณบางส่วนถูกปรับให้เหมาะกับการเล่น ห้ามนำไปใช้อ้างอิงเพื่อการออกแบบหรือก่อสร้างจริงโดยไม่ผ่านการตรวจสอบและลงนามโดยวิศวกรโครงสร้างผู้ได้รับใบอนุญาต
