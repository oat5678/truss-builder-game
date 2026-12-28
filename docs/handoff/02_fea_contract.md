# Role 2 Handoff: Core FEA Engine Contract
> **Owner:** Role 2 — Structural FEA Engineer (`src/` + `tests/`)
> **Input Spec:** `docs/handoff/01_geometry_spec.json`
> **Status:** `LOCKED` (All Core FEA unit tests passing — do not modify `src/`)

---

## 1. Module Inventory (`src/`)
| File | Responsibility | Key Exports |
| :--- | :--- | :--- |
| `src/config.js` | Material constants (SM520), steel section library (`H-300`, `H-400`), default geometry, bracing, and load parameters | `H_SECTIONS`, `DEFAULT_GEOMETRY`, `DEFAULT_BRACING`, `DEFAULT_LOADS`, `DEFAULT_SECTIONS` |
| `src/geometry.js` | Builds 50-node / 97-member 2D truss topology from locked coordinates, custom diagonal layouts, multi-panel diagonals (up to 4 panels), and Sub-Truss `Ly` unbraced lengths | `buildGeometry`, `createCustomLayoutFromDirs`, `validateAndAddCustomDiagonal`, `validateAndRestoreCustomVertical` |
| `src/loads.js` | Computes live Self-Weight (member weight × 1.15 connection factor), Dead/Live roof loads, Monsoon 4-gutter point loads, Typhoon uplift wind, and Seismic `Eh`/`±Ev` nodal vectors | `buildBaseNodalLoads`, `combineLoadVector` |
| `src/fea.js` | 2D 3-DOF Hybrid Frame-Truss Direct Stiffness solver (`[UY, UZ, RX]`) using Gaussian elimination with partial pivoting, pin-ended web releases, and continuous chord moments | `solveDirectStiffness` |
| `src/capacity.js` | AISC 360-16 LRFD member design checks (`φPn` tension/compression with flexural buckling `Lx`/`Ly`, `φMn` bending, and Eq. H1-1a / H1-1b PMM interaction) | `computeMemberCapacity` |

---

## 2. Structural Modeling Assumptions
- **Steel Grade:** SM520 (`Fy = 360 MPa`, `E = 204,000 MPa`).
- **Active Game Sections:**
  - **Standard (`H-300`):** `H-300x300x10x15` (`94.0 kg/m`, `10 cr/m`)
  - **Reinforced (`H-400`):** `H-400x400x18x28` (`232.0 kg/m`, `25 cr/m`)
- **Boundary Conditions:**
  - `R1` at `B0` (`y = 0.00 m`): Roller (`UZ` fixed)
  - `R2` at `B8` (`y = 24.00 m`): Roller (`UZ` fixed)
  - `R3` at `B16` (`y = 46.00 m`): Pinned (`UY`, `UZ` fixed — sole lateral seismic load path)
- **Lateral Bracing (Sub-Truss):** Top & Bottom chords laterally braced every 2 panels (`topBracePanels = 2`, `botBracePanels = 2` → `Ly = 2 × L_panel`).
- **Section Orientation (`Local β`):** Fixed at `β = 0°` (strong-axis bending in the truss plane). Noted explicitly in the game's Engineer Notes as a simplification for educational clarity.

---

## 3. Load Cases & Verification Criteria
| Case | Combination | Used In | Role |
| :--- | :--- | :--- | :--- |
| `LC1` | `1.4 DL + 1.7 LL` | L1, L2 | Ultimate Gravity Strength |
| `LC3` | `0.9 DL + 1.6 WL_uplift` | L3 | Ultimate Typhoon Uplift (Stress Reversal) |
| `LC4` | `0.75(1.4 DL + 1.7 LL) + Eh + Ev` | L4.1 | Ultimate Seismic Downburst (`Eh = 0.55 DL`, `+Ev = 0.25 DL`) |
| `LC5` | `0.9 DL + Eh - Ev` | L4.2 | Ultimate Seismic Uplift Shock (`Eh = 0.70 DL`, `-Ev = 2.00 DL`) |
| `SRV` | `1.0 DL + 1.0 LL` | L1, L2, L4.1 | Serviceability Downward Deflection (`≤ L/180 = 116.7 mm`) |
| `SRV_W_UP` | `1.0 DL + 1.0 WL_uplift` | L3 | Serviceability Uplift Deflection (`≤ 116.7 mm`) |

---

## 4. Bridge Integration Contract (`game/engine/gameFeaBridge.js`)
Role 3 MUST interact with `src/` exclusively through `game/engine/gameFeaBridge.js`:
- `evaluateGameDesign({ customLayout, memberGrades, loadOverrides, strengthCases, deflectionCase, budgetLimit, deflectionLimitMm, maxPmmLimit })`
- Returns: `envelope`, `deflection`, `budget`, `resultsByCase`, `checks`, `passed`, and `geom`.
- Formatting & threshold helpers:
  - `isOverstressed(pmmRatio)` → `Number(pmmRatio) > 1.0 + 1e-6`
  - `formatPmmPercent(pmmRatio)` → 2-decimal string without rounding across the `100.00%` boundary (`99.99` / `100.01`).

---

## 5. Core FEA Unit Test Sign-Off
- `tests/loads_and_bounds.test.js` — **12/12 passed** (Self-Weight, Gutter Point Loads, Uplift, Seismic `Eh`/`±Ev`)
- `tests/capacity_aisc.test.js` — **10/10 passed** (AISC 360-16 `φPn`, `φMn`, `Ly = 2×Lpanel`, H1-1a/H1-1b)
- `tests/fea_and_geometry.test.js` — **11/11 passed** (Global equilibrium `ΣFz = 0`, `ΣFy = 0`, 50-node coordinates, tip `0.50 m`)
- **Gate Result:** `src/` is **LOCKED** for Role 3 & Role 4.
