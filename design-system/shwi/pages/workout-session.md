# Shwi Workout Session Page Design Override (`pages/workout-session.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/workout-session` (`ui/src/pages/workoutSession/WorkoutSession.tsx` + `.css`, and `ui/src/components/ui/other/WorkoutSessionBanner/FloatingWorkoutResumeBox.tsx` + `.css`).

---

## 1. Layout, States & Breakpoints

- **Focused Single-Column Stage**: `.workout-session-app-wrapper` renders `Header` (`activeNav="exercise"`), centered `<main className="workout-session-main">` (`max-width: 980px`, `padding: 5.25rem 1.25rem 3rem`), and `MobileNav`. Consumes and clears router state `{ previewDraft?, editDayTarget? }`.
- **5 Exclusive Session Phases**:
  1. **Loading**: `WorkoutSessionPreviewSkeleton` while today's schedule fetches without cache.
  2. **Empty State** (`section.session-empty-card`): shown when no workout is scheduled or selected.
  3. **Preview / Edit-Day**: `.session-header-card`, stacked `.session-preview-row` cards, and `.session-bottom-bar` (launches active session or saves Edit-Day back to `/workouts`).
  4. **Active Live Session**: `.session-header-card.is-active-compact`, conditional `.rest-timer-card`, `section.session-exercise-card` cards containing `.session-sets-table` + `+ Add Set`, and `.session-bottom-bar` (2-step Discard + Finish).
  5. **Completed Summary** (`section.session-summary-card`): 3-column `.session-stats-grid` KPIs, `.performed-ex-list`, and `.plan-sync-choice-card` offering `"Update Plan"` (`applySessionExercisesToPlanOptimistic`) vs `"Keep Original"`.
  - Plus Exercise Picker Dialog (`.session-picker-dialog`) for adding exercises mid-session or in Edit-Day mode.
- **Cross-Route Floating Resume Banner (`FloatingWorkoutResumeBox`)**: Mounted by `ProtectedRoute` on every authenticated page except `/workout-session` while `phase === 'active'`:
  - Desktop `>= 768px`: fixed bottom-right card (`right: 20px; bottom: 20px; width: min(330px, calc(100vw - 32px)); z-index: 9500`).
  - Mobile `@media (max-width: 767px)`: full-width bar pinned above `MobileNav` (`left/right: 12px; bottom: calc(5.25rem + env(safe-area-inset-bottom))`).
- **Responsive Breakpoints (`WorkoutSession.css`)**:
  - `@media (max-width: 767px)`: `main` bottom padding expands to `calc(6.5rem + env(safe-area-inset-bottom))` to clear `MobileNav` + `.session-bottom-bar`.
  - `@media (max-width: 640px)`: `.session-stats-grid` stacks 3 → `1fr`; `.session-sets-head` & `.session-set-row` compact from `52px minmax(72px, 1fr) minmax(72px, 1fr) 62px 34px` (`gap: 10px`) to `40px minmax(56px, 1fr) minmax(56px, 1fr) 50px 28px` (`gap: 6px`).

---

## 2. Live Timing, Sound & Persistence Rules

- **1-Second Session Loop**: `useWorkoutSessionStore` tracks `elapsedSeconds` and active `restTimer` countdown in real time.
- **Rest Timer & Audio Chime**: Checking off a set automatically starts the exercise's rest timer (`restSeconds > 0`), alongside manual Start / `-15s` / `+15s` / Skip controls. Reaching `0` plays a 2-note Web Audio sine chime (`880Hz → 1046.5Hz` via `restTimerSound.ts`) and displays a 5-second completion banner.
- **Local Persistence (`localStorage['shwi_active_workout_session_v1']`)**:
  - Persists active sessions only (`phase === 'active'`), scoped by `ownerUserId` with `24h` staleness expiry (`MAX_ACTIVE_SESSION_AGE_MS`), and clears automatically on Finish, Discard, or Logout. Preview and Edit-Day drafts stay in memory only.
  - Supports inline live weight/reps edits, adding/removing sets (`1–20`), and adding/removing exercises.

---

## 3. Tokens, Accents & Tabular Typography

- **Surface Ladder**: `--bg-card` / `--bg-card-solid` exercise & summary cards paired with `--bg-elevated` preview rows and `--bg-input` set inputs (`.theme-light` provides explicit contrast tuning on inputs and buttons).
- **Functional Accent Encoding**:
  - `--primary` (`#52a8d8` dark / `#1d6f96` light): `"Begin Workout"` primary CTA, `.rest-timer-card` (`1.5px` border), session completion bar fill, and `FloatingWorkoutResumeBox` (`1.5px` border).
  - `--accent-emerald`: completed set rows & check buttons, `.all-sets-done` card border, `"Finish Workout"` primary CTA, finished rest banner, and `floating-pulse` dot.
  - `--accent-rose` / `--danger`: 2-step Discard confirmation and validation/save errors.
- **Typography (`tabular-nums` Mandatory)**:
  - `--font-display` 800 on `.rest-timer-countdown` (`2rem`), `.session-stat-value` (`1.65rem`), empty `h2` (`1.75rem`), and `.plan-sync-choice-card h3` (`1.35rem`); `--font-body` 700 (`1.5rem`) on `.session-main-title`.
  - Apply `font-variant-numeric: tabular-nums` on `.session-clock-pill`, `.session-progress-label`, `.rest-timer-countdown`, `.session-ex-done-pill`, `.session-stat-value`, and `.floating-resume-meta` so ticking timers never cause horizontal jitter.

---

## 4. Accessibility, Motion & Skeletons

- **Semantic Regions & Live Announcements**:
  - Active session provides an accessible `<h1 className="session-sr-only">`.
  - Progress bar implements `role="progressbar"` with `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, and `aria-label`.
  - Rest timer uses `role="status"` + `aria-live="polite"`; errors use `role="alert"`.
  - Set completion toggles expose `aria-pressed`; 2-step Discard confirmation wraps buttons in `role="group"`; `FloatingWorkoutResumeBox` renders as `<aside aria-label>`.
  - Exercise Picker dialog uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `autoFocus` on search input, and `Escape` close.
  - Keyboard `:focus-visible { outline: 2px solid var(--primary); ... }` styling covers interactive session controls.
- **Motion**: Both `WorkoutSession.css` and `FloatingWorkoutResumeBox.css` explicitly suppress transitions and `floating-pulse` animations under `@media (prefers-reduced-motion: reduce)`.
- **Skeletons (`ui/src/components/ui/skeleton/WorkoutSessionSkeletons.tsx`)**: `WorkoutSessionPageSkeleton` inspects `phase` in `useWorkoutSessionStore` to mirror either `WorkoutSessionActiveSkeleton` (5-column `.shwi-skel-set-row` cards + rest bar) or `WorkoutSessionPreviewSkeleton` (`.shwi-skel-session-preview` row stacking `< 820px`), framed inside the `980px` `.shwi-skel-shell-main--session` container; `ExercisePickerSkeleton` fills loading catalog states inside the picker modal.
