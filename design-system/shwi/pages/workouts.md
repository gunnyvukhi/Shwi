# Shwi Workouts Page Design Override (`pages/workouts.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/workouts` (`ui/src/pages/workouts/Workouts.tsx`, `ui/src/components/ui/other/WorkoutPlanner/*`, and `ui/src/pages/workouts/components/NewPlanModal.tsx`).

---

## 1. Layout & Responsive Breakpoints

- **Shell**: `.workouts-app-wrapper` (`theme-dark` | `theme-light` + `getThemeStyles(isDarkTheme)`), containing `Header` (`activeNav="exercise"`), `<main className="workouts-main-content">`, conditional `NewPlanModal`, and `MobileNav` (`activeNav="exercise"`). Consumes and clears router return state (`{ sessionToast?, returnWeekOffset?, returnDayIndex? }`) via `applyRouteReturnState`.
- **Main Container**: `max-width: var(--container-max, 1340px)`, `padding: 5.25rem 1.25rem 3rem`, widening horizontal padding to `2rem` at `@media (min-width: 1280px)`.
- **Top Header (`.planner-top-header`)**: Flex row (`align-items: flex-end; justify-content: space-between`) displaying two-tone `h1.planner-main-title` + `.planner-subtitle` on the left and `.planner-date-pill` (with `Calendar` icon) on the right; stacks into a left-aligned column (`align-items: flex-start`) at `@media (max-width: 639px)` matching Dashboard and Nutrition.
- **Planner Grid (`.planner-main-grid`)**:
  - Desktop `> 1080px`: `grid-template-columns: minmax(252px, 1fr) minmax(0, 4fr)`, `gap: 20px` (left `PlansSidebar`, right `.planner-right-content`).
  - Tablet/Mobile `@media (max-width: 1080px)`: collapses to `1fr`.
- **7-Day Schedule Grid (`.weekly-schedule-grid-7`)**:
  - Default: `repeat(7, minmax(0, 1fr))` (`gap: 10px`).
  - `@media (max-width: 768px)`: wraps dynamically via `repeat(auto-fit, minmax(84px, 1fr))` and reduces `.btn-week-nav` from `32px` to `28px`.
- **Small Viewport Adjustments**:
  - `@media (max-width: 767px)`: `.planner-toast` pins above `MobileNav` (`bottom: calc(5.25rem + env(safe-area-inset-bottom)); left/right: 1rem`).
  - `@media (max-width: 640px)`: `.session-picker-dropdown` constrains to `min-width: 240px; max-width: calc(100vw - 40px)`.
  - `@media (max-width: 639px)` (`NewPlanModal.css`): `.new-plan-modal-footer` stacks vertically (secondary left, primary right).

---

## 2. Component Hierarchy, Actions & Persistence

- **Left Sidebar (`PlansSidebar`)**: Renders `PlanCard` items (with 7-col `PlanMiniDayPills` strip to jump directly to a cycle day), `"Save Week"` control (`.save-week-plan-btn`), and `.add-plan-dashed-card` / `.empty-plans-card` triggers for `NewPlanModal`.
- **Right Planner (`ModernWorkoutPlanner`)**:
  - `PlanSummaryCard`: displays active/inspected plan metadata, week length, and quick controls.
  - `WeeklyScheduleGrid`: 7 `DayColumnCard` buttons showing day label, date, status badge (completed, rest, active/selected), and exercise preview.
  - `DayDetailCard`: pairs the selected day header with `DaySessionPicker` (`SessionOptionButton` to assign `REST` or any plan day), `DayActionsMenu` (`Edit`, `Mark Completed` [disabled on rest/done/future], and `Skip` [disabled `"Coming soon"`]), `DayExercisesList`, `"Start / Resume Today"` CTA (navigates to `/workout-session` with `{ previewDraft }`), and `"Edit Day"` CTA (navigates to `/workout-session` with `{ previewDraft, editDayTarget }`).
  - `ActivatePlanModal` & `NewPlanModal`: `ActivatePlanModal` confirms switching active plan cycles; `NewPlanModal` supports 1–14 day steppers (default 7), day tabs, REST day toggle, per-exercise steppers (`sets` 1–20, `reps` text, `weightKg` 0–500, `restSeconds` 0–600 step 15, default 90s), searchable catalog picker (`ExercisePickerSkeleton`), plus Duplicate and inline 2-step Delete in edit mode.
- **Persistence & Sync (`useWorkoutStore`, `ui/src/utils/workoutStorage.ts`)**:
  - Persists schedules (`max 8 weeks`, retaining current + viewed week), completed workouts (`max 150 logs`), and day-stamped `savedTodayIso` in `sessionStorage['shwi_workout_store_v1']` (user-scoped).
  - Caches the 880-exercise catalog in `localStorage['shwi_exercise_catalog_v2']` (`24h` TTL).
  - All plan/day mutations run optimistically with automatic rollback + 3.4s toast, cross-tab `workout:sync`, offline queue replay, and `flushPendingDaySaves()` on unmount.

---

## 3. Tokens, Accents & Typography

- **Surfaces**: Neutral layered cards (`--bg-card`, `--bg-card-solid` with `backdrop-filter: blur(8px)`, `--bg-elevated`, `--bg-depth-1`, `--bg-input`, `--border-color`, `--border-strong`).
- **Accents**:
  - `--primary` (`#52a8d8` dark / `#1d6f96` light) + `--primary-tint` + `--primary-border` + `--on-primary`: active plan highlight (`1.5px` border), `.active-day-glow`, `.col-current-tag`, and primary planner/modal CTAs. (Existing CSS uses `rgba(82,168,216,0.12)` dark / `rgba(29,111,150,0.10)` light for today-column tint—prefer `--primary-tint` in future updates.)
  - `--accent-emerald`: completed day checkmarks/badges, success toasts, and REST toggle confirmation.
  - `--accent-rose` / `--danger`: plan deletion, validation/sync errors, and crossed-dumbbell SVG rest icon stroke.
- **Typography**: `--font-display` 800 uppercase on `h1.planner-main-title` (`2.15rem → 2.5rem` at `640px`), `.summary-plan-title` (`1.75rem`), `.new-plan-title` (`1.45rem`), and `.mini-pill` (`0.6875rem`). `--font-body` `0.9rem` muted `.planner-subtitle`, `0.825rem` `tabular-nums` `.planner-date-pill`, and 700 `1.35rem` on `.detail-day-title`. Apply `font-variant-numeric: tabular-nums` on `.ex-readonly-metrics` (sets × reps × kg × rest).

---

## 4. Accessibility, Motion & Skeletons

- **Popovers, Menus & Cards**:
  - `PlanCard` implements `role="button"`, `tabIndex={0}`, `aria-pressed`, and `Enter` / `Space` activation; `DayColumnCard` and `PlanMiniDayPills` use native `<button aria-pressed>`.
  - `DaySessionPicker` (`aria-haspopup="listbox"`, `aria-expanded`, `aria-controls` → `role="listbox"` / `role="option"` + `aria-selected`) and `DayActionsMenu` (`aria-haspopup="menu"`, `aria-expanded` → `role="menu"` / `role="menuitem"`, `aria-disabled` on Skip) share `useDismissiblePopover` for outside-click/`Escape` closing and trigger focus restoration.
- **Modals & Toasts**:
  - `ActivatePlanModal` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, `autoFocus` confirm button, `Escape` dismissal) and `NewPlanModal` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` dismissal, focused `role="alert"` error, `role="group"` 2-step delete confirmation). Note: `NewPlanModal` day tabs currently omit `role="tablist"` and modal focus trapping—avoid omitting them on new modals.
  - Status/error toasts use `role="status"` / `role="alert"` with `aria-live="polite"`.
- **Motion**: `WorkoutPlanner.css` disables transitions and keyframes (`day-actions-pop`, `toast-in`, `switch-modal-in`, `plan-skeleton-pulse`) under `@media (prefers-reduced-motion: reduce)`. (`NewPlanModal.css` animations `modal-overlay-fade` and `modal-pop` rely on `global.css` reduced-motion fallback.)
- **Skeletons (`ui/src/components/ui/skeleton/WorkoutsSkeletons.tsx`)**: `WorkoutsPageSkeleton` mirrors the `1080px` sidebar/grid split (`PlansSidebarSkeleton`, `WorkoutPlanCardsSkeleton`, `PlanSummaryCardSkeleton`, `WorkoutWeekSectionSkeleton` / `WorkoutWeekGridSkeleton`, `WorkoutDayDetailSkeleton`), plus `ExercisePickerSkeleton` inside `NewPlanModal`. Note: `WorkoutWeekGridSkeleton` collapses `7 → 4 cols (960px) → 2 cols (560px)` rather than `auto-fit`.
