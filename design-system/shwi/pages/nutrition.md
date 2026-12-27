# Shwi Nutrition Page Design Override (`pages/nutrition.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/nutrition` (`ui/src/pages/nutrition/Nutrition.tsx`). Inherits all dual-theme surface, contrast, spacing, and typography foundations from `MASTER.md`.

---

## 1. Visual Hierarchy & Dual-Theme Tokens

- **Themes**: Fully token-driven via `getThemeStyles(isDarkTheme)` in `ui/src/config/theme.ts` (`theme.dark` / `theme.light`). Zero hardcoded dark/light hex colors in Nutrition CSS files.
- **Surface Ladder**:
  - Page canvas: `--bg-main` (`#0a0a0c` dark / `#ededf0` light)
  - Bento panels (Logger, Summary, Timeline, Weekly Trend): `--bg-card` (`--bg-card-solid` on hover/modals/popovers) with `--border-color` and `--card-shadow`
  - Nested macro cards, meal rows, stat wells, quick-pick chips: `--bg-elevated` / `--bg-depth-1` (never stack `--bg-card` directly on `--bg-card`)
  - Food autocomplete input, inline edit inputs, target inputs: `--bg-input` with `--border-strong` (`≥ 3:1` contrast)
- **Typography**:
  - Display & numeric KPIs: `--font-display` (`'Barlow Condensed', system-ui, sans-serif`) with `font-variant-numeric: tabular-nums` on calorie counters, macro grams, percentages, and meal timestamps.
  - UI copy, form labels, meal names: `--font-body` (`'Barlow', system-ui, sans-serif`).
- **Spacing & Radii**: Strict adherence to 4/8px scale (`--space-1` through `--space-8`) and `--radius-sm`..`--radius-xl`.

---

## 2. Semantic Macro & Status Palette

- **90/10 Accent Discipline**: Reserve `--primary` + `--on-primary` exclusively for the primary `"Log Meal"` CTA, active navigation indicator, focused input rings, and active date selection.
- **Monochrome Daily Food Log (`MealTimelineCard`)**: Eaten meal rows, macro chips (`P:` / `C:` / `F:`), filter tabs, and row controls use neutral monochrome tokens (`--bg-depth-1`, `--bg-elevated`, `--border-color`, `--border-strong`, `--text-main`, `--text-muted`) with zero per-macro color tints.
- **Macro Identity Tokens** (used in `DailySummaryCard` & `FoodLoggerCard` preview, always paired with explicit text labels `Protein` / `Carbs` / `Fat`):
  - **Protein**: `--accent-emerald` (`--accent-emerald-bg`, `--accent-emerald-border`)
  - **Carbs**: `--primary` (`--primary-tint`, `--primary-border`)
  - **Fat**: `--accent-amber` (`--accent-amber-bg`, `--accent-amber-border`)
- **Daily Goal Status Indicators** (paired with status icon + localized label):
  - **On Track**: `--accent-emerald`
  - **Near Target / Under Target**: `--primary`
  - **Surplus (moderate)**: `--accent-amber`
  - **Surplus (high)**: `--accent-rose` / `--danger`

---

## 3. Charts & Data Visualization

- **Macro Energy Split Donut** (Recharts `PieChart`) + **7-Day Calorie Trend** (Recharts `BarChart`):
  - Bind chart grids, axes, cursor highlights, and inactive bars to `--chart-grid`, `--chart-axis`, `--chart-cursor-fill`, and `--chart-bar-inactive`.
  - Tooltips must render as custom React components styled with `--bg-card-solid`, `--border-color`, and `--popover-shadow`.
  - **Accessible Fallbacks**:
    - Pair the macro split donut with a visible semantic breakdown list (`Protein XX% · XXg`, `Carbs XX% · XXg`, `Fat XX% · XXg`) so exact percentages and grams are readable without hover or color differentiation.
    - Pair the 7-day bar chart with keyboard-accessible day selector pills underneath to switch `selectedDate` without mouse hovering/clicking on SVG bars.

---

## 4. Accessibility & Interaction Rules

- **Food Input Combobox (ARIA 1.2)**:
  - Input implements `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`, and `aria-autocomplete="list"`.
  - Support `ArrowDown`, `ArrowUp`, `Enter`, and `Escape` keyboard navigation plus outside-click dismissal.
  - Never show a dead-end empty state: if no catalog match exists, offer a selectable `"Auto-estimate macros for \"{query}\""` option.
- **Validation**:
  - Inline on-blur validation on numeric macro fields (`>= 0`) wired via `aria-describedby`.
  - Failed form submissions render and move focus to a `role="alert"` validation summary (`tabIndex={-1}`).
- **Iconography**:
  - `lucide-react` vector icons only (no emojis as structural icons).
  - Decorative icons beside visible text carry `aria-hidden="true"`; icon-only buttons (edit, delete, prev/next day, close) carry descriptive `aria-label` attributes.
- **Motion & Responsive Layout**:
  - Respect `@media (prefers-reduced-motion: reduce)` for progress rings, bars, and modals.
  - Visible focus ring via `:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }`.
  - Responsive layout verified across `375px` (single column, touch-friendly controls), `768px` (tablet), `1024px` (2-column bento `1.22fr / 1fr`), and `1280px+` (`--container-max: 1340px`).
