# Multi-Agent / Role-Based Workflow Rules
> Project: **Long-Span Cantilever Truss Challenge** (`truss-builder-game`)
> Input CAD: `input/Cantilever-Truss-custom-2D-SingleLine.dxf`

## 1. Role Separation & Ownership
All engineering and UI tasks are partitioned into 4 dedicated roles with explicit Handoff Gates stored under `docs/handoff/`:

| Role | Scope / Owned Paths | Output Handoff Artifact |
| :--- | :--- | :--- |
| **Role 1: CAD Geometry Extractor** | `input/*.dxf` (read-only) | `docs/handoff/01_geometry_spec.json` |
| **Role 2: Structural FEA Engineer** | `src/` (`config.js`, `geometry.js`, `loads.js`, `fea.js`, `capacity.js`), `tests/` | `docs/handoff/02_fea_contract.md` |
| **Role 3: Game Designer & UI Engineer** | `game/`, `index.html`, `supabase/leaderboard_schema.sql` | `docs/handoff/03_ui_wireframe_spec.md` |
| **Role 4: Structural & Browser QA** | `tests/game_bridge.test.js`, Vite build, live browser verification | `docs/handoff/04_qa_report.md` |

## 2. Hard Engineering Guardrails
1. **No Coordinate Guessing:** Every node coordinate (`B0–B24`, `T0–T24`), span (`24 + 22 + 21 = 67.00 m`), tip depth (`0.50 m`, `flip_up`), and support restraint (`R1/R2 Roller`, `R3 Pinned`) MUST originate from `docs/handoff/01_geometry_spec.json`.
2. **Immutable Core FEA (`src/` Lock):** Once Role 2's Core FEA Engine passes all unit tests (`npm test`), **NO file in `src/` may be modified by Role 3 or Role 4**. All game logic, level overrides, and per-member steel upgrades must live in `game/engine/gameFeaBridge.js`.
3. **Real Physics Only (Zero Fake Formulas):**
   - Solver: 2D 3-DOF Hybrid Frame-Truss Direct Stiffness (`[UY, UZ, RX]`, continuous chords, pin-ended webs).
   - Code Check: AISC 360-16 LRFD (`PMM` Eq. H1-1a/H1-1b, SM520 `Fy = 360 MPa`, `E = 204,000 MPa`, `Local β = 0°`).
   - Out-of-plane Bracing: Sub-Truss every 2 panels (`topBracePanels = 2`, `botBracePanels = 2` → `Ly = 2 × L_panel`).
   - Self-Weight: Recomputed live whenever the player switches member grades (`H-300` ↔ `H-400`) or adds/removes diagonals.
   - Equilibrium Gate: `ΣFz + R1z + R2z + R3z = 0` and `ΣFy + R3y = 0` within `< 1e-6 t`.
4. **Precision & Visual Clarity Rules:**
   - Display PMM percentage to **2 decimal places** (`99.99%` / `100.01%`) with strict boundary `isOverstressed(pmm) = pmm > 1.0 + 1e-6` so yellow (`75–99%`) and red (`>100%`) never contradict the label.
   - SVG deformed shape & tip `Δ` label must use the exact same Serviceability/Deflection case (`SRV`, `SRV_W_UP`, or `LC5`) as the right-hand Design Report table.
   - Build colors (`#38bdf8` H-300, `#a855f7` H-400) must remain visually distinct from Test DCR colors (`#22c55e` 0–74%, `#fbbf24` 75–99%, `#ef4444` >100%).
   - Keep support labels generic (`R1 ROLLER`, `R2 ROLLER`, `R3 PINNED`) without internal column-type codes.

## 3. Handoff Gate Checklist
- [x] **Gate 1 → 2:** `01_geometry_spec.json` verified (50 nodes, 24 panels, 67.00 m).
- [x] **Gate 2 → 3:** `02_fea_contract.md` signed off + Core FEA unit tests passing → `src/` locked.
- [x] **Gate 3 → 4:** `03_ui_wireframe_spec.md` complete + 5 levels calibrated (`L1–L4.2`) + Supabase SQL ready.
- [x] **Gate 4 (Release):** `04_qa_report.md` confirms 100% unit tests, clean `npm run build`, and 0 browser console errors.
