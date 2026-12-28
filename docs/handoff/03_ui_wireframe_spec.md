# Role 3 Handoff: Game Design & UI Specification
> **Owner:** Role 3 — Game Designer & UI Engineer (`game/`, `index.html`, `supabase/`)
> **Upstream Contract:** `docs/handoff/02_fea_contract.md`
> **Stack:** Vite + Vanilla JavaScript (ES Modules) + Interactive SVG Blueprint + Supabase REST

---

## 1. Visual Theme & Color Semantics (Dark Blueprint)
- **Canvas Viewport:** Interactive SVG (`viewBox="0 0 1160 430"`, `ORIGIN_X = 64`, `SPAN_PX = 936`).
- **Build Mode Colors (Before Run Load Test):**
  - Standard `H-300` (`10 cr/m`): Cyan-Blue `#38bdf8`
  - Reinforced `H-400` (`25 cr/m`): Purple `#a855f7`
  - Sub-Truss Lateral Bracing (every 2 panels, Top & Bottom): Teal-Mint dashed ring `#5eead4`
- **Load Test Mode Colors (During/After 0%→100% Animation):**
  - Safe (`DCR 0.00–74.99%`): Green `#22c55e`
  - Caution (`DCR 75.00–99.99%`): Amber `#fbbf24`
  - Overstress (`DCR > 100.00%`): Red `#ef4444`
- **Deformation & Load Visualization:**
  - Deformed shape & tip `Δ ±XX.X mm (SRV|LC5)` always reflect `level.deflectionCase` to match the right-hand Design Report table; Ultimate deflection is provided in member/tip tooltips.
  - Pre-test Design Report masks Peak Capacity, Peak Deflection, and Design Load until **Run Load Test** is executed.
  - Seismic levels (`L4.1`, `L4.2`) render paired horizontal (`Eh`) + vertical (`+Ev ↓` / `-Ev ↑`) red load arrows at 6 evenly spaced stations (`T2, T6, T10, T14, T18, T22`).

---

## 2. Calibrated 5-Level Progression (`game/levels/levels.js`)
| Level | Title | Governing Case | Deflection Case | Budget Limit | Initial State (Fails) | Verified Solution (Passes) |
| :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| **L1** | The Cantilever | `LC1` (Gravity) | `SRV` (`≤ 116.7 mm`) | `4,350 cr` | `PMM 307.93%`, `Δ -2752.7 mm` | `4,127 cr`, `PMM 56.92%`, `Δ -57.6 mm` |
| **L2** | Monsoon Gutters | `LC1` + 4 Gutters (`2.88 t` ea) | `SRV` (`≤ 116.7 mm`) | `4,500 cr` | `PMM 143.26%`, `Δ -139.8 mm` | `4,127 cr`, `PMM 56.04%`, `Δ -73.2 mm` |
| **L3** | Typhoon Uplift | `LC3` (`0.9DL + 1.6WL↑`) | `SRV_W_UP` (`≤ 116.7 mm`) | `4,400 cr` | `PMM 140.38%`, `Δ +118.4 mm` | `4,127 cr`, `PMM 47.84%`, `Δ +57.9 mm` |
| **L4.1** | Seismic Downburst | `LC4` (`Eh + Ev↓`) | `SRV` (`≤ 116.7 mm`) | `4,450 cr` | `PMM 269.70%`, `Δ -162.6 mm` | `4,127 cr`, `PMM 56.81%`, `Δ -72.5 mm` |
| **L4.2** | Seismic Uplift Shock | `LC5` (`Eh - Ev↑`) | `LC5` (`≤ 116.7 mm`) | `4,450 cr` | `PMM 122.08%`, `Δ +91.8 mm` | `4,127 cr`, `PMM 33.34%`, `Δ +43.6 mm` |

---

## 3. Interactive Toolbox & Engineer Guidance
- **Tools (`game/ui/toolboxPanel.js`):** `[1] Standard H-300`, `[2] Reinforced H-400`, `[3] Flip Diagonal`, `[4] Remove` (locked verticals `V-0, V-8, V-16, V-24` protected), plus `Load Default (H-300)`, `Heavy (H-400)`, `Undo (Ctrl+Z)`, and `Reset Design`.
- **Multi-Panel Diagonals:** Players can draw diagonals spanning up to 4 panels (e.g., X-bracing or long-span tension ties).
- **Engineer Notes (`game/ui/fieldLogPanel.js`):** 7 interactive engineering topics including `Sub-Truss (2-Panel)`, `Local β = 0°` orientation disclaimer, `Serviceability vs Ultimate Deflection`, and an educational disclaimer.
- **4-Approach Solution Guide (`game/levels/solutionPresets.js`):** Unlocks after 5 failed/over-budget attempts or upon clearing the level:
  1. **Optimal Pratt** (`4,127 cr`, `PMM 56.92%`, `Δ -57.6 mm`)
  2. **Warren Standard** (`4,110 cr`, `PMM 56.18%`, `Δ -55.4 mm`)
  3. **Warren Inverted / V-Support** (`4,047 cr`, `PMM 52.47%`, `Δ -55.3 mm` — lowest cost, `V-16` stays `H-300`)
  4. **Hybrid Pratt + V-Support** (`4,056 cr`, `PMM 55.64%`, `Δ -55.7 mm`)

---

## 4. Welcome Modal & Top 10 Leaderboard (`supabase/`)
- **No-Login Flow:** Players enter a display name (`1–32` chars) on launch (`game/ui/welcomeLeaderboardModal.js`), stored per session in `localStorage` (`truss_challenge_session_v2`).
- **Scoring:** Lowest sum of passing costs across all 5 levels (`L1 + L2 + L3 + L4.1 + L4.2`) ranks highest on Top 10.
- **Database Schema:** Ready-to-import SQL provided at `supabase/leaderboard_schema.sql` (`public.truss_leaderboard` with RLS policies for public `SELECT`/`INSERT`); automatic `localStorage` fallback when `.env` keys are absent.
