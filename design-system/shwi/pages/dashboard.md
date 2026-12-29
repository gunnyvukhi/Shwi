# Shwi Dashboard Page Design Override (`pages/dashboard.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/dashboard` (`ui/src/pages/dashbroad/Dashbroad.tsx` and `Dashbroad.css`).

---

## 1. Layout, Grid & Breakpoints

- **Shell**: `.dashboard-app-wrapper` (`theme-dark` | `theme-light` + `getThemeStyles(isDarkTheme)`), rendering `Header` (`activeNav="dashboard"`), `<main>`, and `MobileNav` (`activeNav="dashboard"`). Runs single-request hydration (`prefetchFromDashboard()`) on mount.
- **Container**: `<main>` uses `max-width: var(--container-max, 1340px)` with `padding: 5.25rem 1.25rem 2.5rem`; horizontal padding widens to `2rem` at `@media (min-width: 1280px)`.
- **Page Header (`.page-header`)**: Flex row (`justify-content: space-between`) displaying `.greeting-heading` (`--font-display`, `2.15rem → 2.5rem` at `640px`, `--primary` highlight on `.greeting-name`) and right-aligned `.page-date--right` with calendar icon. Collapses into a left-aligned column at `@media (max-width: 639px)`.
- **Top Stats Bento (`.dashboard-stats-grid`)**:
  - Default `< 1024px`: single column (`1fr`). `.stats-grid-side` switches from vertical stack to `repeat(3, 1fr)` between `@media (min-width: 640px) and (max-width: 1023px)` so `HeartRateCard`, `SleepCard`, and `NutritionMiniCard` sit evenly side by side on tablets.
  - Desktop `@media (min-width: 1024px)`: `grid-template-columns: 3fr 2fr`, `min-height: 580px`, gap `1.5rem`. Left column holds `MovementCard`; right column stacks `HeartRateCard`, `SleepCard`, and `NutritionMiniCard`.
- **Main Analytics Grid (`.main-grid`)**:
  - Default `< 1024px`: `1fr`.
  - Desktop `@media (min-width: 1024px)`: `repeat(3, 1fr)` with `align-items: stretch`, where `.charts-col` (`grid-column: span 2 / span 2; height: 100%`) stretches `PRChart` and `WeightCard` equally (`flex: 1 1 0; min-height: 0`, Recharts wrappers positioned inside `position: relative` flex containers) so their combined vertical height matches `.body-schema-panel` (`height: 100%`) edge-to-edge.

---

## 2. Card Hierarchy, Data Sources & Charts

| Region / Card | File(s) | Store / Data Source | Chart / Visual & Behavior |
| :--- | :--- | :--- | :--- |
| Movement | `ui/src/components/ui/card/MovementCard.tsx` + `.css` | `useAuthStore`, `useWorkoutStore`, `computeMovementSummaryLive` | Step progress SVG ring, 6-interval (`6AM..9PM`) HTML step bar chart, estimated kcal + HR zone breakdown, weekly gym Recharts `BarChart` |
| Heart Rate | `ui/src/components/ui/card/HeartRateCard.tsx` + `.css` | `useRealtimeBiometricsStore` (`retainStreams`), `useUiPrefsStore.profileSavedRhr` | Live Firebase RTDB BPM readout + saved/live RHR pill + animated ECG polyline wave |
| Sleep | `ui/src/components/ui/card/SleepCard.tsx` + `.css` | `user.sleep` (`20:00–20:00 UTC` cycle) | Duration (`--h --m` empty fallback), sleep efficiency badge (`Optimal`/`Good`/`Fair`/`Poor`/`No Data`), 4-stage spectrum bar (`Deep`, `REM`, `Light`, `Awake`) |
| Nutrition Summary | `ui/src/components/ui/card/NutritionMiniCard.tsx` + `.css` | `useNutritionStore` (`dailyByDate[todayIso]`, `targets`) | Daily calorie ring/count + 3-col macro summary (`Protein`, `Carbs`, `Fat`) |
| Personal Records | `ui/src/components/ui/chart/PRChart.tsx` + `.css` | `useWorkoutStore.completedWorkouts`, `useUiPrefsStore.dashboardPrExercise` | Recharts `AreaChart` across 4 tracked lifts (`Bench Press`, `Squat`, `Deadlift`, `Lat Pulldown`), PR delta badge, `prNoData` empty state |
| Weight Trend | `ui/src/components/ui/card/WeightCard.tsx` + `.css` | `useAuthStore`, `useNutritionStore`, `useWorkoutStore`, `userService`, `enqueueOfflineMutation` | 6-month (`MM/YY`) Recharts `LineChart` with dashed `--text-muted` goal `ReferenceLine`, SVG goal ring (hidden `< 768px`), Edit modal (`role="dialog"`) |
| Muscle Balance | `ui/src/components/ui/other/FullBodyMuscles/FullBodyMuscles.tsx` + `.css`, `ui/src/components/ui/box/StatusBox/StatusBox.tsx` | `useUiPrefsStore`, `useWorkoutStore`, `workoutService.getMuscleAnalysis` | Fixed `432px` Front/Back interactive SVG anatomy (15 muscle groups) + weekly set status bar (`Weak`/`Normal`/`Optimal`) |

---

## 3. Tokens, Typography & Guardrails

- **Neutral Card Headings**: `Dashbroad.css` overrides `.card-title .text-primary { color: var(--text-main); }` so panel headers stay calm and neutral. `--primary` highlights `.greeting-name`, calendar icon, active rings/charts, and PR badges.
- **Chart Tokens**: `PRChart` and `WeightCard` bind to `--grid-line`, `--chart-text`, and `--primary`. `MovementCard` binds to `--chart-grid`, `--chart-axis`, `--chart-cursor-fill`, `--chart-bar-primary`, `--chart-bar-secondary`, and `--chart-bar-inactive`.
- **Legacy Exception Guardrails (Do Not Expand)**: `SleepCard.css` stage segment colors (`#387294`, `#707382`, `#3d3f4c` dark / `#5a96b3`, `#8c8f9c`, `#c4c6cf` light), `FullBodyMuscles.css` muscle fills, and fallback chart hexes (`#27272a`, `#38bdf8`) in `MovementCard.tsx` remain in existing code—new code must use `MASTER.md` CSS variables exclusively.
- **Typography**: `--font-display` on `.greeting-heading`, KPI totals, PR values, and weight metrics; `--font-body` for subtitles, card titles, and modal forms.

---

## 4. Accessibility, Motion & Skeletons

- **Interactive Semantics**:
  - `PRChart` implements `role="tablist"` / `role="tab"` with `aria-selected` for the 4 tracked lifts.
  - `WeightCard` modal implements `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` close, initial focus (`weightInputRef`), focus restoration (`updateTriggerRef`), custom goal selector (`aria-haspopup="listbox"`, `role="listbox"`, `role="option"`, `aria-selected`), and `role="alert"` sync error banner.
  - `FullBodyMuscles` prev/next controls expose explicit `aria-label` values.
  - Known gaps to keep on the radar: `MovementCard` hourly step tooltips are hover-only (`onMouseEnter`/`onMouseLeave`), and SVG muscle paths in `FullBodyMuscles` currently use mouse `onClick` without `tabIndex`/`role="button"`.
- **Motion**:
  - `HeartRateCard.css` intentionally preserves `.ecg-sweep-layer` and `.live-dot-ping` animations under `@media (prefers-reduced-motion: reduce)` with `!important` to indicate live biometric streaming.
  - `SleepCard`, `NutritionMiniCard`, `MovementCard`, and `PRChart` ambient hover/glow animations defer to global reduced-motion rules.
- **Skeletons (`ui/src/components/ui/skeleton/DashboardSkeletons.tsx`)**:
  - `DashboardSkeleton` renders when `!user && !criticalSettled`.
  - Targeted inline skeletons (`MovementCardSkeleton`, `PRChartSkeleton`, `FullBodyMusclesSkeleton`) render during initial uncached hydration before `criticalSettled`.
  - Parity note: `WeightCardSkeleton` positions the progress ring left and chart right (`>= 640px`), whereas live `WeightCard` places the chart left and progress ring right (`>= 768px`, ring hidden `< 768px`).
