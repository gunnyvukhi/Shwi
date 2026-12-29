# Shwi Nutrition Page Design Override (`pages/nutrition.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/nutrition` (`ui/src/pages/nutrition/Nutrition.tsx` and `ui/src/pages/nutrition/components/*`).

---

## 1. Visual Hierarchy, Layout & Dual-Theme Tokens

- **Themes**: Fully token-driven via `getThemeStyles(isDarkTheme)` in `ui/src/config/theme.ts` (`theme.dark` / `theme.light`). Zero hardcoded dark/light hex colors in Nutrition stylesheets.
- **Surface Ladder**:
  - Page canvas: `--bg-main` (`#0a0a0c` dark / `#ededf0` light)
  - Primary bento cards (`FoodLoggerCard`, `DailySummaryCard`, `MealTimelineCard`, `WeeklyCalorieTrendCard`): `--bg-card` (`--bg-card-solid` on modals/popovers/hover) with `--border-color` and `--card-shadow`
  - Nested macro wells, meal rows, stat tiles, quick-pick chips: `--bg-elevated` / `--bg-depth-1` (never stack `--bg-card` directly on `--bg-card`)
  - Food autocomplete input, inline edit inputs, target inputs: `--bg-input` with `--border-strong` (`≥ 3:1` contrast)
- **Layout & Responsive Breakpoints**:
  - `main.nutrition-main-content`: `max-width: var(--container-max, 1340px)`, padding `5.25rem 1rem 3rem` (`>= 640px`: `1.25rem` horizontal; `>= 1280px`: `2rem` horizontal).
  - `.nutrition-top-header`: stacks vertically by default, switches to horizontal row (`justify-content: space-between`) at `@media (min-width: 960px)`.
  - `.nutrition-bento-grid`: single column default; switches to `minmax(0, 1.22fr) minmax(0, 1fr)` (`.nutrition-col-primary` left: `FoodLoggerCard` + `MealTimelineCard`; `.nutrition-col-secondary` right: `DailySummaryCard` + `WeeklyCalorieTrendCard`) at `@media (min-width: 1024px)` (`gap: 1.25rem → 1.5rem`).
  - Subcomponent breakpoints:
    - `480px`: `DailySummaryCard` `.summary-macros-grid` expands to 3 columns.
    - `520px`: `FoodLoggerCard` `.preview-macros-grid` & `.manual-macros-grid` expand to 4 columns (`width: auto` CTA); `MealTimelineCard` `.timeline-edit-macros` expands to 4 columns.
    - `540px`: `FoodLoggerCard` `.meal-slot-row` expands to 4 columns.
    - `600px`: `MealTimelineCard` `.timeline-row` switches to horizontal row with right-aligned macros and `2fr 1fr 1fr` `.timeline-edit-top`.
- **Typography**:
  - Display & numeric KPIs: `--font-display` (`'Barlow Condensed', system-ui, sans-serif`) with `font-variant-numeric: tabular-nums` on calorie totals, macro grams, percentages, and timestamps.
  - UI labels, combobox entries, meal names: `--font-body` (`'Barlow', system-ui, sans-serif`).

---

## 2. Semantic Macro & Status Palette

- **Primary Accent Usage (`--primary` / `--primary-tint`)**:
  - Used for the `"Log Meal"` primary CTA, active date state, `.nutrition-title-accent`, `.nutrition-today-pill`, active meal-slot filter pills in `FoodLoggerCard`, active portion-scale buttons (`0.5×..2×`), `.badge-custom`, `WeeklyCalorieTrendCard` header icon & target `ReferenceLine`, Carbs macro identity, `MacroTargetsModal` Save CTA/icon, and keyboard `:focus-visible` outlines.
- **Monochrome Daily Food Log (`MealTimelineCard`)**:
  - Logged meal rows, slot filter tabs, `P:` / `C:` / `F:` macro chips, and edit/delete row actions strictly use monochrome neutral tokens (`--bg-depth-1`, `--bg-elevated`, `--border-color`, `--border-strong`, `--text-main`, `--text-muted`). Inline Save and Delete-Confirm actions use inverted neutral contrast (`--text-main` fill with `--bg-card-solid` text), with zero per-macro or rose color tints inside the list.
- **Macro Identity Tokens** (`DailySummaryCard` & `FoodLoggerCard` preview, always paired with `Protein` / `Carbs` / `Fat` text labels):
  - **Protein**: `--accent-emerald` (`--accent-emerald-bg`, `--accent-emerald-border`)
  - **Carbs**: `--primary` (`--primary-tint`, `--primary-border`)
  - **Fat**: `--accent-amber` (`--accent-amber-bg`, `--accent-amber-border`)
- **Daily Calorie Goal Status Indicators (`DailySummaryCard` + `nutritionEstimator.ts`)** (paired with status icon + localized label):
  - **Under Target (`< 50%`)**: neutral muted badge (`.status-under`: `--bg-elevated`, `--border-color`, `--text-muted`; calorie ring stroke uses `--primary`)
  - **On Track**: `--accent-emerald`
  - **Surplus (`> 108%`)**: single surplus state using `--accent-amber` (`.status-surplus`, `.pill-over`, calorie ring stroke); over-target individual macro progress bars use `--accent-orange` (`.bar-over`) paired with `--accent-amber` (`.text-over`)

---

## 3. Charts & Data Visualization

- **Macro Energy Split Donut (`DailySummaryCard`)**:
  - Recharts `PieChart` (`height={128}`, `innerRadius={36}`, `outerRadius={54}`, `isAnimationActive={false}`) paired with SVG calorie progress ring (`calorie-ring-progress`).
- **7-Day Calorie Trend (`WeeklyCalorieTrendCard`)**:
  - Recharts `BarChart` (`isAnimationActive={false}`) binding grids, axes, cursor fills, and bars to `--chart-grid`, `--chart-axis`, `--chart-cursor-fill`, `--chart-bar-inactive`, and `--primary` target `ReferenceLine`.
- **Tooltips & Accessible Fallbacks**:
  - Custom React tooltips styled with `--bg-card-solid`, `--border-color`, and `--popover-shadow`.
  - Pair the macro split donut with a visible semantic breakdown list (`Protein` / `Carbs` / `Fat` left, `{grams}g · {pct}%` right) so exact values remain readable without hovering.
  - Pair the 7-day trend chart with keyboard-accessible day selector pills underneath so users can switch `selectedDate` without mouse hover/click on SVG bars.

---

## 4. Accessibility, Persistence, Motion & Skeletons

- **Food Input Combobox (`FoodLoggerCard`, ARIA 1.2)**:
  - Input implements `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`, and `aria-autocomplete="list"` over the 141-food bilingual catalog (`GET /api/user/foods` + `POST /api/user/meals/estimate`).
  - Supports `ArrowDown`, `ArrowUp`, `Enter`, and `Escape` keyboard navigation plus outside-click dismissal.
  - When no catalog item matches, always offers a selectable `"Auto-estimate macros for \"{query}\""` fallback option.
- **Validation, Modals & Notifications**:
  - `FoodLoggerCard` validates required meal name and optional grams (`1–20000`) inline (`aria-invalid` + `aria-describedby`), focusing a `role="alert"` validation summary (`tabIndex={-1}`) with clickable field `#anchor` links on submit failure.
  - `MacroTargetsModal` renders `role="dialog"` (`aria-modal="true"`, backdrop click + `Escape` close, focus-in and previous-focus restore), validates calorie/macro bounds (`500–10000` kcal, `10–1000g` P, `10–1500g` C, `10–500g` F) with `role="alert"`, and supports resetting to Mifflin–St Jeor auto targets.
  - Mutation feedback uses a fixed top-right toast (`z-index: 130`, `role="alert"` on error or `role="status"` + `aria-live="polite"` on success).
- **Optimistic State & Persistence**: `useNutritionStore` persists daily summaries and 7-day history in `sessionStorage`, queues failed writes in `offlineMutationQueue`, broadcasts same-browser updates (`crossTabSync`), and reconciles via `/api/user/events` SSE.
- **Iconography & Motion**: `lucide-react` SVG icons only (`aria-hidden="true"` when decorative; `aria-label` on icon-only controls). `@media (prefers-reduced-motion: reduce)` disables transitions on `.nutrition-card-panel`, `.calorie-ring-progress`, and `.summary-macro-fill`.
- **Skeletons (`ui/src/components/ui/skeleton/NutritionSkeletons.tsx`)**: `NutritionPageSkeleton` mirrors the `960px` top header and `1024px` `1.22fr / 1fr` bento (`FoodLoggerCardSkeleton`, `NutritionTimelineSkeleton`, `NutritionSummarySkeleton`, `NutritionTrendSkeleton`); per-panel skeletons also render while switching to an uncached date (`loadingDates`).
